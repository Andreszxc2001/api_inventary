-- ============================================================
-- 014 COMPRAS, PROVEEDORES Y CLIENTES
-- ============================================================
-- Totales por linea (IVA) y descuento global, clienteV final,
-- recepcion con lote/vencimiento obligatorio y cancelacion que
-- falla cuando el stock recibido ya se consumo.
-- Idempotente: se puede ejecutar mas de una vez.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Columnas nuevas de totales
-- ------------------------------------------------------------
ALTER TABLE public.compras
    ADD COLUMN IF NOT EXISTS descuento_global numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE public.detalle_compra
    ADD COLUMN IF NOT EXISTS tasa_iva numeric(7,4) NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_compras_descuento_global') THEN
        ALTER TABLE public.compras
            ADD CONSTRAINT ck_compras_descuento_global CHECK (descuento_global >= 0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_detalle_compra_tasa_iva') THEN
        ALTER TABLE public.detalle_compra
            ADD CONSTRAINT ck_detalle_compra_tasa_iva CHECK (tasa_iva >= 0 AND tasa_iva <= 1);
    END IF;
END $$;

-- ------------------------------------------------------------
-- 2. Cliente generico "Consumidor final" (imborrable)
-- ------------------------------------------------------------
INSERT INTO public.clientes (nombre_cliente, tipo_documento, numero_documento, creado_por, fecha_creacion)
SELECT 'Consumidor final',
       'OTROS'::public.tipo_documento_enum,
       '222222222222',
       COALESCE((SELECT u.id_usuario FROM public.usuarios u ORDER BY u.id_usuario LIMIT 1), 0),
       NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM public.clientes c WHERE c.numero_documento = '222222222222'
);

CREATE OR REPLACE FUNCTION public.proteger_cliente_consumidor_final()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.numero_documento = '222222222222' THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001',
                MESSAGE = 'INV_CONSUMIDOR_FINAL|El cliente Consumidor final no se puede eliminar';
        END IF;
        RETURN OLD;
    END IF;

    IF OLD.numero_documento = '222222222222'
       AND (NEW.numero_documento <> OLD.numero_documento OR NEW.fecha_eliminacion IS NOT NULL) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
            MESSAGE = 'INV_CONSUMIDOR_FINAL|El cliente Consumidor final no se puede eliminar ni cambiar su documento';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clientes_consumidor_final_update ON public.clientes;
CREATE TRIGGER trg_clientes_consumidor_final_update
    BEFORE UPDATE ON public.clientes
    FOR EACH ROW EXECUTE FUNCTION public.proteger_cliente_consumidor_final();

DROP TRIGGER IF EXISTS trg_clientes_consumidor_final_delete ON public.clientes;
CREATE TRIGGER trg_clientes_consumidor_final_delete
    BEFORE DELETE ON public.clientes
    FOR EACH ROW EXECUTE FUNCTION public.proteger_cliente_consumidor_final();

-- ------------------------------------------------------------
-- 3. Recibir compra: estados permitidos, lote y vencimiento
--    obligatorios cuando el articulo controla vencimiento.
--    Reemplaza a 001_funciones_negocio.sql sin tocar ese archivo.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recibir_compra(
    p_id_compra bigint,
    p_items     jsonb DEFAULT '{}'::jsonb,
    p_actor     integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_compra        record;
    v_detalle       record;
    v_articulo      record;
    v_item          jsonb;
    v_id_lote       bigint;
    v_cantidad      numeric;
    v_pendiente     numeric;
    v_costo_nuevo   numeric;
    v_base          numeric;
    v_recibidas     integer := 0;
    v_pendientes    integer := 0;
    v_estado        varchar(20);
    v_actor         integer := public._cimientos_actor(p_actor);
BEGIN
    IF p_id_compra IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El id de la compra es obligatorio';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'object' THEN
        p_items := '{}'::jsonb;
    END IF;

    SELECT c.id_compra, c.estado, c.numero_factura
      INTO v_compra
      FROM public.compras c
     WHERE c.id_compra = p_id_compra
       AND c.fecha_eliminacion IS NULL
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|La compra indicada no existe';
    END IF;

    IF v_compra.estado NOT IN ('BORRADOR', 'PENDIENTE', 'RECIBIDA_PARCIAL') THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
            MESSAGE = 'INV_ESTADO_COMPRA|Solo se pueden recibir compras en estado BORRADOR, PENDIENTE o RECIBIDA_PARCIAL';
    END IF;

    FOR v_detalle IN
        SELECT dc.id_detalle_compra, dc.id_articulo, dc.cantidad,
               dc.cantidad_recibida, dc.precio_unitario
          FROM public.detalle_compra dc
         WHERE dc.id_compra = p_id_compra
           AND dc.fecha_eliminacion IS NULL
         ORDER BY dc.id_detalle_compra
    LOOP
        v_pendiente := v_detalle.cantidad - COALESCE(v_detalle.cantidad_recibida, 0);
        CONTINUE WHEN v_pendiente <= 0;

        v_item := p_items -> (v_detalle.id_detalle_compra::text);

        IF v_item IS NULL THEN
            v_item := p_items -> (v_detalle.id_articulo::text);
        END IF;

        v_item := COALESCE(v_item, '{}'::jsonb);

        IF jsonb_typeof(v_item) <> 'object' THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|Los items de recepcion no son validos';
        END IF;

        v_cantidad := v_pendiente;

        IF v_item ? 'cantidad' THEN
            v_cantidad := COALESCE((v_item ->> 'cantidad')::numeric, v_pendiente);

            IF v_cantidad <= 0 OR v_cantidad > v_pendiente THEN
                RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_CANTIDAD|La cantidad a recibir no es valida';
            END IF;
        END IF;

        SELECT a.id_articulo, a.nombre_articulo, a.stock_actual, a.costo_promedio,
               COALESCE(a.controla_vencimiento, false) AS controla_vencimiento
          INTO v_articulo
          FROM public.articulos a
         WHERE a.id_articulo = v_detalle.id_articulo
           AND a.fecha_eliminacion IS NULL
           FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|El articulo de la compra no existe';
        END IF;

        IF v_articulo.controla_vencimiento THEN
            IF NULLIF(btrim(COALESCE(v_item ->> 'numero_lote', '')), '') IS NULL
               OR NULLIF(btrim(COALESCE(v_item ->> 'fecha_vencimiento', '')), '') IS NULL THEN
                RAISE EXCEPTION USING ERRCODE = 'P0001',
                    MESSAGE = 'INV_LOTE_VENCIMIENTO|El articulo ' || COALESCE(v_articulo.nombre_articulo, v_detalle.id_articulo::text)
                              || ' requiere numero_lote y fecha_vencimiento';
            END IF;

            IF (v_item ->> 'fecha_vencimiento') !~ '^\d{4}-\d{2}-\d{2}$'
               OR (v_item ->> 'fecha_vencimiento')::date < CURRENT_DATE THEN
                RAISE EXCEPTION USING ERRCODE = 'P0001',
                    MESSAGE = 'INV_LOTE_VENCIMIENTO|La fecha_vencimiento del articulo '
                              || COALESCE(v_articulo.nombre_articulo, v_detalle.id_articulo::text)
                              || ' debe ser valida y no estar vencida';
            END IF;
        END IF;

        INSERT INTO public.lotes (
            id_articulo, id_compra, numero_lote, fecha_ingreso, fecha_vencimiento,
            cantidad_inicial, cantidad_disponible, costo_unitario, estado, creado_por
        ) VALUES (
            v_detalle.id_articulo, p_id_compra,
            COALESCE(NULLIF(btrim(COALESCE(v_item ->> 'numero_lote', '')), ''),
                     'COMPRA-' || p_id_compra::text || '-' || v_detalle.id_detalle_compra::text),
            NOW(),
            CASE WHEN NULLIF(btrim(COALESCE(v_item ->> 'fecha_vencimiento', '')), '') IS NOT NULL
                 THEN (v_item ->> 'fecha_vencimiento')::date ELSE NULL END,
            v_cantidad, v_cantidad,
            COALESCE(v_detalle.precio_unitario, 0), 'DISPONIBLE', v_actor
        )
        RETURNING id_lote INTO v_id_lote;

        v_base := GREATEST(COALESCE(v_articulo.stock_actual, 0), 0) + v_cantidad;
        v_costo_nuevo := CASE
            WHEN v_base > 0 THEN
                (GREATEST(COALESCE(v_articulo.stock_actual, 0), 0) * COALESCE(v_articulo.costo_promedio, 0)
                 + v_cantidad * COALESCE(v_detalle.precio_unitario, 0)) / v_base
            ELSE COALESCE(v_detalle.precio_unitario, 0)
        END;

        UPDATE public.articulos
           SET stock_actual = COALESCE(stock_actual, 0) + v_cantidad,
               costo_promedio = round(v_costo_nuevo, 4),
               actualizado_por = v_actor
         WHERE id_articulo = v_detalle.id_articulo;

        INSERT INTO public.movimientos_inventario (
            id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
            costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
        ) VALUES (
            v_detalle.id_articulo, NULL, v_id_lote, 'COMPRA', v_cantidad,
            COALESCE(v_detalle.precio_unitario, 0),
            'COMPRA', p_id_compra,
            'Recepcion compra ' || COALESCE(v_compra.numero_factura::text, p_id_compra::text),
            v_actor
        );

        UPDATE public.detalle_compra
           SET cantidad_recibida = COALESCE(cantidad_recibida, 0) + v_cantidad,
               id_lote = v_id_lote,
               actualizado_por = v_actor
         WHERE id_detalle_compra = v_detalle.id_detalle_compra;

        v_recibidas := v_recibidas + 1;
    END LOOP;

    IF v_recibidas = 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
            MESSAGE = 'INV_NO_PENDIENTE|La compra no tiene cantidades pendientes por recibir';
    END IF;

    SELECT count(*) INTO v_pendientes
      FROM public.detalle_compra dc
     WHERE dc.id_compra = p_id_compra
       AND dc.fecha_eliminacion IS NULL
       AND COALESCE(dc.cantidad_recibida, 0) < dc.cantidad;

    v_estado := CASE WHEN v_pendientes = 0 THEN 'RECIBIDA' ELSE 'RECIBIDA_PARCIAL' END;

    UPDATE public.compras
       SET estado = v_estado,
           fecha_recepcion = CASE WHEN v_estado = 'RECIBIDA' THEN NOW() ELSE fecha_recepcion END,
           actualizado_por = v_actor
     WHERE id_compra = p_id_compra;

    RETURN jsonb_build_object(
        'id_compra', p_id_compra,
        'estado', v_estado,
        'items', v_recibidas
    );
END;
$$;

-- ------------------------------------------------------------
-- 4. Cancelar compra: valida que todo lo recibido siga en stock
--    antes de revertir; informa cuantas unidades faltan.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancelar_compra(
    p_id_compra bigint,
    p_actor     integer DEFAULT NULL,
    p_motivo    text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_compra         record;
    v_detalle        record;
    v_cantidad       numeric;
    v_disponible     numeric;
    v_stock_actual   numeric;
    v_costo          numeric;
    v_stock          numeric;
    v_vencido        boolean;
    v_faltante       numeric;
    v_nombre         text;
    v_revertidas     integer := 0;
    v_actor          integer := public._cimientos_actor(p_actor);
BEGIN
    IF p_id_compra IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El id de la compra es obligatorio';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    SELECT c.id_compra, c.estado, c.numero_factura, c.observaciones
      INTO v_compra
      FROM public.compras c
     WHERE c.id_compra = p_id_compra
       AND c.fecha_eliminacion IS NULL
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|La compra indicada no existe';
    END IF;

    IF v_compra.estado = 'CANCELADA' THEN
        RETURN jsonb_build_object('id_compra', p_id_compra, 'cancelada', false, 'revertidas', 0);
    END IF;

    -- Primera pasada: confirmar que se puede revertir sin tocar nada.
    FOR v_detalle IN
        SELECT dc.id_detalle_compra, dc.id_articulo, dc.cantidad_recibida, dc.id_lote
          FROM public.detalle_compra dc
         WHERE dc.id_compra = p_id_compra
           AND dc.fecha_eliminacion IS NULL
           AND COALESCE(dc.cantidad_recibida, 0) > 0
         ORDER BY dc.id_detalle_compra
         FOR UPDATE
    LOOP
        v_cantidad := v_detalle.cantidad_recibida;

        SELECT COALESCE(a.nombre_articulo, a.id_articulo::text), COALESCE(a.stock_actual, 0)
          INTO v_nombre, v_stock_actual
          FROM public.articulos a
         WHERE a.id_articulo = v_detalle.id_articulo;

        IF v_stock_actual < v_cantidad THEN
            v_faltante := v_cantidad - v_stock_actual;
            RAISE EXCEPTION USING ERRCODE = 'P0001',
                MESSAGE = 'INV_STOCK_CONSUMIDO|Faltan ' || round(v_faltante, 2)::text
                          || ' unidades del articulo ' || COALESCE(v_nombre, v_detalle.id_articulo::text)
                          || ' para cancelar la compra';
        END IF;

        IF v_detalle.id_lote IS NOT NULL THEN
            SELECT COALESCE(l.cantidad_disponible, 0) INTO v_disponible
              FROM public.lotes l
             WHERE l.id_lote = v_detalle.id_lote
               AND l.fecha_eliminacion IS NULL;

            IF v_disponible < v_cantidad THEN
                v_faltante := v_cantidad - v_disponible;
                RAISE EXCEPTION USING ERRCODE = 'P0001',
                    MESSAGE = 'INV_STOCK_CONSUMIDO|Faltan ' || round(v_faltante, 2)::text
                              || ' unidades del lote ' || v_detalle.id_lote::text
                              || ' del articulo ' || COALESCE(v_nombre, v_detalle.id_articulo::text)
                              || ' para cancelar la compra';
            END IF;
        END IF;
    END LOOP;

    -- Segunda pasada: revertir solo lo recibido.
    FOR v_detalle IN
        SELECT dc.id_detalle_compra, dc.id_articulo, dc.cantidad_recibida, dc.id_lote
          FROM public.detalle_compra dc
         WHERE dc.id_compra = p_id_compra
           AND dc.fecha_eliminacion IS NULL
           AND COALESCE(dc.cantidad_recibida, 0) > 0
         ORDER BY dc.id_detalle_compra
    LOOP
        v_cantidad := v_detalle.cantidad_recibida;

        UPDATE public.articulos
           SET stock_actual = COALESCE(stock_actual, 0) - v_cantidad,
               actualizado_por = v_actor
         WHERE id_articulo = v_detalle.id_articulo;

        IF v_detalle.id_lote IS NOT NULL THEN
            SELECT (l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento < CURRENT_DATE)
              INTO v_vencido
              FROM public.lotes l
             WHERE l.id_lote = v_detalle.id_lote;

            IF FOUND THEN
                UPDATE public.lotes
                   SET cantidad_disponible = cantidad_disponible - v_cantidad,
                       estado = CASE WHEN v_vencido THEN 'VENCIDO' ELSE 'DISPONIBLE' END,
                       actualizado_por = v_actor
                 WHERE id_lote = v_detalle.id_lote;
            END IF;
        END IF;

        INSERT INTO public.movimientos_inventario (
            id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
            costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
        ) VALUES (
            v_detalle.id_articulo, NULL, v_detalle.id_lote, 'CANCELACION', v_cantidad,
            0, 'CANCELACION_COMPRA', p_id_compra,
            COALESCE(p_motivo, 'Cancelacion compra ' || COALESCE(v_compra.numero_factura::text, p_id_compra::text)),
            v_actor
        );

        UPDATE public.detalle_compra
           SET cantidad_recibida = 0,
               id_lote = NULL,
               actualizado_por = v_actor
         WHERE id_detalle_compra = v_detalle.id_detalle_compra;

        SELECT COALESCE(SUM(l.cantidad_disponible * l.costo_unitario) / NULLIF(SUM(l.cantidad_disponible), 0), 0),
               COALESCE((SELECT a.stock_actual FROM public.articulos a WHERE a.id_articulo = v_detalle.id_articulo), 0)
          INTO v_costo, v_stock
          FROM public.lotes l
         WHERE l.id_articulo = v_detalle.id_articulo
           AND l.fecha_eliminacion IS NULL
           AND l.cantidad_disponible > 0;

        IF v_costo > 0 OR v_stock <= 0 THEN
            UPDATE public.articulos
               SET costo_promedio = round(v_costo, 4)
             WHERE id_articulo = v_detalle.id_articulo;
        END IF;

        v_revertidas := v_revertidas + 1;
    END LOOP;

    UPDATE public.compras
       SET estado = 'CANCELADA',
           observaciones = COALESCE(p_motivo, v_compra.observaciones),
           actualizado_por = v_actor
     WHERE id_compra = p_id_compra;

    RETURN jsonb_build_object(
        'id_compra', p_id_compra,
        'cancelada', true,
        'revertidas', v_revertidas
    );
END;
$$;

-- ------------------------------------------------------------
-- 5. Permisos de ejecucion (RLS sigue activo en las tablas)
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.recibir_compra(bigint, jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recibir_compra(bigint, jsonb, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.cancelar_compra(bigint, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancelar_compra(bigint, integer, text) TO authenticated;
