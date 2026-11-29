-- ============================================================
-- MIGRACION 001 -- FUNCIONES DE NEGOCIO (CIMIENTOS)
-- Motor: PostgreSQL / Supabase
-- ============================================================
-- Todas las operaciones que mueven stock o dinero pasan a RPC.
-- Las funciones son SECURITY INVOKER: respetan el JWT del usuario
-- enviado por el Worker (RLS con auth.uid()).
-- Errores de negocio: RAISE EXCEPTION con prefijo INV_XXX para que
-- el Worker los traduzca a ValidationError legible.
-- Idempotente: CREATE OR REPLACE + seeds con ON CONFLICT / NOT EXISTS.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 0. Helper: actor de auditoria
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._cimientos_actor(p_actor integer)
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE(
        p_actor,
        (SELECT u.id_usuario FROM public.usuarios u
          WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
          LIMIT 1)
    );
$$;

-- ------------------------------------------------------------
-- 1. RLS de las tablas de negocio
-- Cualquier perfil autenticado del sistema puede operar sobre las
-- tablas del negocio; las acciones se limitan con RBAC en el Worker.
-- Los datos de usuario/tokens siguen aislados por auth.uid() en db.sql.
-- ------------------------------------------------------------
DO $$
DECLARE
    v_tabla text;
BEGIN
    FOREACH v_tabla IN ARRAY ARRAY[
        'articulos', 'categorias', 'unidades_medida',
        'productos', 'detalle_producto', 'lotes',
        'movimientos_inventario', 'compras', 'detalle_compra',
        'ventas', 'detalle_venta', 'pagos_venta',
        'cajas', 'turnos_caja', 'movimientos_caja', 'mesas'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tabla);
        EXECUTE format('DROP POLICY IF EXISTS cimientos_acceso_autenticados ON public.%I', v_tabla);
        EXECUTE format(
            'CREATE POLICY cimientos_acceso_autenticados ON public.%I FOR ALL TO authenticated '
            || 'USING (public.is_admin() OR EXISTS ('
            || 'SELECT 1 FROM public.usuarios u '
            || 'WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL)) '
            || 'WITH CHECK (public.is_admin() OR EXISTS ('
            || 'SELECT 1 FROM public.usuarios u '
            || 'WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL))',
            v_tabla
        );
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- 2. Consumo FEFO de un articulo (helper interno)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._cimientos_consumir_articulo(
    p_id_articulo     bigint,
    p_cantidad        numeric,
    p_referencia_tipo varchar,
    p_referencia_id   bigint,
    p_observacion     text,
    p_actor           integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_articulo    record;
    v_lote        record;
    v_movimientos jsonb := '[]'::jsonb;
    v_movimiento  record;
    v_pendiente   numeric;
    v_consumir    numeric;
    v_costo_total numeric := 0;
    v_actor       integer := public._cimientos_actor(p_actor);
BEGIN
    IF p_id_articulo IS NULL OR p_cantidad IS NULL OR p_cantidad <= 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|Cantidad de consumo invalida';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    SELECT a.id_articulo, a.nombre_articulo, a.stock_actual, a.costo_promedio,
           a.controla_vencimiento, a.permite_stock_negativo
      INTO v_articulo
      FROM public.articulos a
     WHERE a.id_articulo = p_id_articulo
       AND a.fecha_eliminacion IS NULL
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|El articulo indicado no existe';
    END IF;

    IF v_articulo.stock_actual < p_cantidad AND NOT v_articulo.permite_stock_negativo THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_STOCK_INSUFICIENTE|Stock insuficiente';
    END IF;

    v_pendiente := p_cantidad;

    -- FEFO: vencimiento, luego fecha de ingreso, luego id para determinismo.
    FOR v_lote IN
        SELECT l.id_lote, l.cantidad_disponible, l.costo_unitario
          FROM public.lotes l
         WHERE l.id_articulo = p_id_articulo
           AND l.estado = 'DISPONIBLE'
           AND l.fecha_eliminacion IS NULL
           AND l.cantidad_disponible > 0
           AND (
               NOT COALESCE(v_articulo.controla_vencimiento, false)
               OR l.fecha_vencimiento IS NULL
               OR l.fecha_vencimiento >= CURRENT_DATE
           )
         ORDER BY l.fecha_vencimiento ASC NULLS LAST, l.fecha_ingreso ASC, l.id_lote ASC
         FOR UPDATE
    LOOP
        EXIT WHEN v_pendiente <= 0;

        v_consumir := LEAST(v_pendiente, v_lote.cantidad_disponible);

        UPDATE public.lotes
           SET cantidad_disponible = cantidad_disponible - v_consumir,
               estado = CASE WHEN cantidad_disponible - v_consumir <= 0 THEN 'AGOTADO' ELSE 'DISPONIBLE' END,
               actualizado_por = v_actor
         WHERE id_lote = v_lote.id_lote;

        INSERT INTO public.movimientos_inventario (
            id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
            costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
        ) VALUES (
            p_id_articulo, NULL, v_lote.id_lote, 'VENTA', v_consumir,
            COALESCE(v_lote.costo_unitario, v_articulo.costo_promedio, 0),
            p_referencia_tipo, p_referencia_id, p_observacion, v_actor
        )
        RETURNING id_movimiento INTO v_movimiento;

        v_movimientos := v_movimientos || jsonb_build_object(
            'id_movimiento', v_movimiento.id_movimiento,
            'id_lote', v_lote.id_lote,
            'cantidad', v_consumir
        );
        v_costo_total := v_costo_total
            + v_consumir * COALESCE(v_lote.costo_unitario, v_articulo.costo_promedio, 0);
        v_pendiente := v_pendiente - v_consumir;
    END LOOP;

    -- El resto sale del stock libre del articulo (sin lote).
    IF v_pendiente > 0 THEN
        IF COALESCE(v_articulo.controla_vencimiento, false)
           AND NOT COALESCE(v_articulo.permite_stock_negativo, false) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001',
                MESSAGE = 'INV_SIN_LOTE|No hay lotes vigentes suficientes';
        END IF;

        INSERT INTO public.movimientos_inventario (
            id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
            costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
        ) VALUES (
            p_id_articulo, NULL, NULL, 'VENTA', v_pendiente,
            COALESCE(v_articulo.costo_promedio, 0),
            p_referencia_tipo, p_referencia_id, p_observacion, v_actor
        )
        RETURNING id_movimiento INTO v_movimiento;

        v_movimientos := v_movimientos || jsonb_build_object(
            'id_movimiento', v_movimiento.id_movimiento,
            'id_lote', NULL,
            'cantidad', v_pendiente
        );
        v_costo_total := v_costo_total + v_pendiente * COALESCE(v_articulo.costo_promedio, 0);
    END IF;

    UPDATE public.articulos
       SET stock_actual = stock_actual - p_cantidad,
           actualizado_por = v_actor
     WHERE id_articulo = p_id_articulo;

    RETURN jsonb_build_object(
        'id_articulo', p_id_articulo,
        'cantidad', p_cantidad,
        'costo_total', round(v_costo_total, 4),
        'movimientos', v_movimientos
    );
END;
$$;

-- ------------------------------------------------------------
-- 3. Confirmar venta (stock + costo + estado en una transaccion)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirmar_venta(
    p_id_venta bigint,
    p_actor    integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta         record;
    v_detalle       record;
    v_producto      record;
    v_receta        record;
    v_articulo_id   bigint;
    v_movimiento    record;
    v_movimientos   jsonb := '[]'::jsonb;
    v_resultado     jsonb;
    v_costo_total   numeric;
    v_costo_unidad  numeric;
    v_cantidad      numeric;
    v_stock         numeric;
    v_costo         numeric;
    v_tiene_receta  boolean;
    v_aplicadas     integer := 0;
    v_actor         integer := public._cimientos_actor(p_actor);
    v_observacion   text;
BEGIN
    IF p_id_venta IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El id de la venta es obligatorio';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    -- La fila de la venta serializa confirmaciones concurrentes.
    SELECT v.id_venta, v.estado_pedido, v.numero_pedido
      INTO v_venta
      FROM public.ventas v
     WHERE v.id_venta = p_id_venta
       AND v.fecha_eliminacion IS NULL
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|La venta indicada no existe';
    END IF;

    IF v_venta.estado_pedido = 'CANCELADO' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ESTADO_INVALIDO|No se puede confirmar una venta cancelada';
    END IF;

    -- Idempotencia: si ya hay movimientos de venta, no vuelve a descontar.
    IF EXISTS (
        SELECT 1 FROM public.movimientos_inventario mi
         WHERE mi.referencia_tipo = 'VENTA' AND mi.referencia_id = p_id_venta
    ) THEN
        RETURN jsonb_build_object(
            'id_venta', p_id_venta,
            'aplicado', false,
            'estado', v_venta.estado_pedido,
            'movimientos', '[]'::jsonb
        );
    END IF;

    v_observacion := 'Venta ' || COALESCE(v_venta.numero_pedido::text, p_id_venta::text);

    FOR v_detalle IN
        SELECT dv.id_detalle_venta, dv.id_producto, dv.cantidad
          FROM public.detalle_venta dv
         WHERE dv.id_venta = p_id_venta
           AND dv.fecha_eliminacion IS NULL
         ORDER BY dv.id_detalle_venta
    LOOP
        SELECT p.id_producto, p.nombre_producto, p.tipo_producto,
               p.controla_stock_terminado, p.stock_actual,
               p.costo_preparacion, p.sku, p.codigo_barras
          INTO v_producto
          FROM public.productos p
         WHERE p.id_producto = v_detalle.id_producto
           AND p.fecha_eliminacion IS NULL;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|El producto de la venta no existe';
        END IF;

        IF v_detalle.cantidad IS NULL OR v_detalle.cantidad <= 0 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|La cantidad del detalle no es valida';
        END IF;

        v_costo_total := 0;

        IF v_producto.tipo_producto = 'ELABORADO' THEN
            IF COALESCE(v_producto.controla_stock_terminado, false) THEN
                SELECT p.stock_actual, p.costo_preparacion
                  INTO v_stock, v_costo
                  FROM public.productos p
                 WHERE p.id_producto = v_producto.id_producto
                   FOR UPDATE;

                IF v_stock < v_detalle.cantidad THEN
                    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_STOCK_INSUFICIENTE|Stock insuficiente del producto terminado';
                END IF;

                UPDATE public.productos
                   SET stock_actual = stock_actual - v_detalle.cantidad,
                       actualizado_por = v_actor
                 WHERE id_producto = v_producto.id_producto;

                INSERT INTO public.movimientos_inventario (
                    id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
                    costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
                ) VALUES (
                    NULL, v_producto.id_producto, NULL, 'VENTA', v_detalle.cantidad,
                    COALESCE(v_costo, 0),
                    'VENTA', p_id_venta, v_observacion, v_actor
                )
                RETURNING id_movimiento INTO v_movimiento;

                v_movimientos := v_movimientos || jsonb_build_object(
                    'id_movimiento', v_movimiento.id_movimiento,
                    'id_producto', v_producto.id_producto,
                    'cantidad', v_detalle.cantidad
                );
                v_costo_total := v_detalle.cantidad * COALESCE(v_costo, 0);
            END IF;
        ELSE
            SELECT count(*) > 0 INTO v_tiene_receta
              FROM public.detalle_producto dp
             WHERE dp.id_producto = v_producto.id_producto
               AND dp.fecha_eliminacion IS NULL;

            IF v_producto.tipo_producto = 'PREPARADO' THEN
                IF NOT v_tiene_receta THEN
                    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_SIN_RECETA|El producto no tiene receta configurada';
                END IF;

                FOR v_receta IN
                    SELECT dp.id_articulo, dp.cantidad_requerida, dp.porcentaje_merma
                      FROM public.detalle_producto dp
                     WHERE dp.id_producto = v_producto.id_producto
                       AND dp.fecha_eliminacion IS NULL
                     ORDER BY dp.id_articulo
                LOOP
                    v_cantidad := round(
                        v_receta.cantidad_requerida * v_detalle.cantidad
                        * (1 + COALESCE(v_receta.porcentaje_merma, 0) / 100),
                        4
                    );

                    v_resultado := public._cimientos_consumir_articulo(
                        v_receta.id_articulo, v_cantidad, 'VENTA', p_id_venta,
                        v_observacion, v_actor
                    );
                    v_costo_total := v_costo_total + (v_resultado ->> 'costo_total')::numeric;
                    v_movimientos := v_movimientos || (v_resultado -> 'movimientos');
                END LOOP;
            ELSIF v_producto.tipo_producto = 'DIRECTO' THEN
                -- Equivalencia: unico insumo de detalle_producto (sin merma);
                -- si no hay, se busca por sku/codigo de barras.
                SELECT dp.id_articulo, dp.cantidad_requerida
                  INTO v_receta
                  FROM public.detalle_producto dp
                 WHERE dp.id_producto = v_producto.id_producto
                   AND dp.fecha_eliminacion IS NULL
                 ORDER BY dp.id_articulo
                 LIMIT 1;

                IF FOUND THEN
                    v_cantidad := round(v_receta.cantidad_requerida * v_detalle.cantidad, 4);
                    v_articulo_id := v_receta.id_articulo;
                ELSE
                    SELECT a.id_articulo INTO v_articulo_id
                      FROM public.articulos a
                     WHERE a.fecha_eliminacion IS NULL
                       AND (
                           (v_producto.sku IS NOT NULL AND a.sku = v_producto.sku)
                           OR (v_producto.codigo_barras IS NOT NULL AND a.codigo_barras = v_producto.codigo_barras)
                       )
                     ORDER BY a.id_articulo
                     LIMIT 1;

                    IF NOT FOUND THEN
                        RAISE EXCEPTION USING ERRCODE = 'P0001',
                            MESSAGE = 'INV_SIN_ARTICULO_EQUIVALENTE|El producto directo no tiene articulo equivalente';
                    END IF;

                    v_cantidad := v_detalle.cantidad;
                END IF;

                v_resultado := public._cimientos_consumir_articulo(
                    v_articulo_id, v_cantidad, 'VENTA', p_id_venta,
                    v_observacion, v_actor
                );
                v_costo_total := v_costo_total + (v_resultado ->> 'costo_total')::numeric;
                v_movimientos := v_movimientos || (v_resultado -> 'movimientos');
            ELSE
                RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_TIPO_PRODUCTO|Tipo de producto no soportado';
            END IF;
        END IF;

        v_costo_unidad := CASE
            WHEN v_detalle.cantidad > 0 THEN round(v_costo_total / v_detalle.cantidad, 4)
            ELSE 0
        END;

        UPDATE public.detalle_venta
           SET costo_unitario = v_costo_unidad,
               actualizado_por = v_actor
         WHERE id_detalle_venta = v_detalle.id_detalle_venta;

        v_aplicadas := v_aplicadas + 1;
    END LOOP;

    IF v_aplicadas = 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|La venta no tiene detalles';
    END IF;

    UPDATE public.ventas
       SET estado_pedido = 'CONFIRMADO',
           actualizado_por = v_actor
     WHERE id_venta = p_id_venta;

    RETURN jsonb_build_object(
        'id_venta', p_id_venta,
        'aplicado', true,
        'estado', 'CONFIRMADO',
        'detalles', v_aplicadas,
        'movimientos', v_movimientos
    );
END;
$$;

-- ------------------------------------------------------------
-- 4. Cancelar venta (reposicion + anulacion de pagos)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancelar_venta(
    p_id_venta bigint,
    p_actor    integer DEFAULT NULL,
    p_motivo   text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta       record;
    v_movimiento  record;
    v_revertidas  integer := 0;
    v_actor       integer := public._cimientos_actor(p_actor);
    v_vencido     boolean;
BEGIN
    IF p_id_venta IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El id de la venta es obligatorio';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    SELECT v.id_venta, v.estado_pedido, v.numero_pedido, v.observaciones
      INTO v_venta
      FROM public.ventas v
     WHERE v.id_venta = p_id_venta
       AND v.fecha_eliminacion IS NULL
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|La venta indicada no existe';
    END IF;

    IF v_venta.estado_pedido = 'CANCELADO' THEN
        RETURN jsonb_build_object('id_venta', p_id_venta, 'cancelada', false, 'revertidas', 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.movimientos_inventario mi
         WHERE mi.referencia_tipo = 'CANCELACION_VENTA' AND mi.referencia_id = p_id_venta
    ) THEN
        FOR v_movimiento IN
            SELECT mi.id_movimiento, mi.id_articulo, mi.id_producto, mi.id_lote,
                   mi.cantidad, mi.costo_unitario
              FROM public.movimientos_inventario mi
             WHERE mi.referencia_tipo = 'VENTA' AND mi.referencia_id = p_id_venta
        LOOP
            IF v_movimiento.id_articulo IS NOT NULL THEN
                UPDATE public.articulos
                   SET stock_actual = stock_actual + v_movimiento.cantidad,
                       actualizado_por = v_actor
                 WHERE id_articulo = v_movimiento.id_articulo;

                IF v_movimiento.id_lote IS NOT NULL THEN
                    SELECT (l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento < CURRENT_DATE)
                      INTO v_vencido
                      FROM public.lotes l
                     WHERE l.id_lote = v_movimiento.id_lote;

                    IF FOUND THEN
                        UPDATE public.lotes
                           SET cantidad_disponible = cantidad_disponible + v_movimiento.cantidad,
                               estado = CASE WHEN v_vencido THEN 'VENCIDO' ELSE 'DISPONIBLE' END,
                               actualizado_por = v_actor
                         WHERE id_lote = v_movimiento.id_lote;
                    END IF;
                END IF;
            ELSIF v_movimiento.id_producto IS NOT NULL THEN
                UPDATE public.productos
                   SET stock_actual = stock_actual + v_movimiento.cantidad,
                       actualizado_por = v_actor
                 WHERE id_producto = v_movimiento.id_producto;
            END IF;

            INSERT INTO public.movimientos_inventario (
                id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
                costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
            ) VALUES (
                v_movimiento.id_articulo, v_movimiento.id_producto, v_movimiento.id_lote,
                'CANCELACION', v_movimiento.cantidad, v_movimiento.costo_unitario,
                'CANCELACION_VENTA', p_id_venta,
                COALESCE(p_motivo, 'Cancelacion venta ' || COALESCE(v_venta.numero_pedido::text, p_id_venta::text)),
                v_actor
            );

            v_revertidas := v_revertidas + 1;
        END LOOP;
    END IF;

    UPDATE public.ventas
       SET estado_pedido = 'CANCELADO',
           observaciones = COALESCE(p_motivo, v_venta.observaciones),
           actualizado_por = v_actor
     WHERE id_venta = p_id_venta;

    UPDATE public.pagos_venta
       SET estado = 'ANULADO'
     WHERE id_venta = p_id_venta
       AND estado <> 'ANULADO';

    RETURN jsonb_build_object(
        'id_venta', p_id_venta,
        'cancelada', true,
        'revertidas', v_revertidas
    );
END;
$$;

-- ------------------------------------------------------------
-- 5. Recibir compra (lotes + stock + costo ponderado)
-- p_items: { "<id_detalle_compra>": { "cantidad": 5,
--            "numero_lote": "L1", "fecha_vencimiento": "2027-01-31" } }
-- Las claves tambien pueden ser id_articulo. Sin cantidad se recibe el pendiente.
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

    IF v_compra.estado = 'RECIBIDA' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_YA_APLICADO|La compra ya fue recibida';
    END IF;

    IF v_compra.estado = 'CANCELADA' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ESTADO_INVALIDO|La compra esta cancelada';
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

        IF v_item IS NOT NULL AND jsonb_typeof(v_item) <> 'object' THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|Los items de recepcion no son validos';
        END IF;

        v_cantidad := v_pendiente;

        IF v_item ? 'cantidad' THEN
            v_cantidad := COALESCE((v_item ->> 'cantidad')::numeric, v_pendiente);

            IF v_cantidad <= 0 OR v_cantidad > v_pendiente THEN
                RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_CANTIDAD|La cantidad a recibir no es valida';
            END IF;
        END IF;

        SELECT a.id_articulo, a.nombre_articulo, a.stock_actual, a.costo_promedio
          INTO v_articulo
          FROM public.articulos a
         WHERE a.id_articulo = v_detalle.id_articulo
           AND a.fecha_eliminacion IS NULL
           FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|El articulo de la compra no existe';
        END IF;

        INSERT INTO public.lotes (
            id_articulo, id_compra, numero_lote, fecha_ingreso, fecha_vencimiento,
            cantidad_inicial, cantidad_disponible, costo_unitario, estado, creado_por
        ) VALUES (
            v_detalle.id_articulo, p_id_compra,
            COALESCE(v_item ->> 'numero_lote',
                     'COMPRA-' || p_id_compra::text || '-' || v_detalle.id_detalle_compra::text),
            NOW(),
            CASE WHEN v_item ? 'fecha_vencimiento' AND (v_item ->> 'fecha_vencimiento') <> ''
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
-- 6. Cancelar compra (revierte lo recibido)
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
    v_compra      record;
    v_detalle     record;
    v_cantidad    numeric;
    v_costo       numeric;
    v_stock       numeric;
    v_vencido     boolean;
    v_revertidas  integer := 0;
    v_actor       integer := public._cimientos_actor(p_actor);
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
           SET stock_actual = GREATEST(COALESCE(stock_actual, 0) - v_cantidad, 0),
               actualizado_por = v_actor
         WHERE id_articulo = v_detalle.id_articulo;

        IF v_detalle.id_lote IS NOT NULL THEN
            SELECT (l.fecha_vencimiento IS NOT NULL AND l.fecha_vencimiento < CURRENT_DATE)
              INTO v_vencido
              FROM public.lotes l
             WHERE l.id_lote = v_detalle.id_lote;

            IF FOUND THEN
                UPDATE public.lotes
                   SET cantidad_disponible = GREATEST(cantidad_disponible - v_cantidad, 0),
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

        -- Recalcular costo ponderado con los lotes que quedan vigentes.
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
-- 7. Cerrar turno de caja (saldo esperado + diferencia)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cerrar_turno(
    p_id_turno      bigint,
    p_saldo_contado numeric DEFAULT NULL,
    p_actor         integer DEFAULT NULL,
    p_observaciones text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_turno    record;
    v_pagos    numeric := 0;
    v_ingresos numeric := 0;
    v_egresos  numeric := 0;
    v_esperado numeric;
    v_contado  numeric;
    v_actor    integer := public._cimientos_actor(p_actor);
BEGIN
    IF p_id_turno IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El id del turno es obligatorio';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    SELECT t.id_turno, t.saldo_inicial, t.estado, t.observaciones
      INTO v_turno
      FROM public.turnos_caja t
     WHERE t.id_turno = p_id_turno
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|El turno indicado no existe';
    END IF;

    IF v_turno.estado <> 'ABIERTO' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ESTADO_INVALIDO|El turno ya esta cerrado';
    END IF;

    SELECT COALESCE(SUM(p.valor), 0) INTO v_pagos
      FROM public.pagos_venta p
     WHERE p.id_turno = p_id_turno
       AND p.forma_pago = 'EFECTIVO'
       AND p.estado = 'CONFIRMADO';

    SELECT
        COALESCE(SUM(mc.valor) FILTER (WHERE mc.tipo = 'INGRESO'), 0),
        COALESCE(SUM(mc.valor) FILTER (WHERE mc.tipo IN ('EGRESO', 'RETIRO')), 0)
      INTO v_ingresos, v_egresos
      FROM public.movimientos_caja mc
     WHERE mc.id_turno = p_id_turno
       AND mc.forma_pago = 'EFECTIVO';

    v_esperado := round(
        COALESCE(v_turno.saldo_inicial, 0) + v_pagos + v_ingresos - v_egresos, 2
    );
    v_contado := round(COALESCE(p_saldo_contado, v_esperado), 2);

    UPDATE public.turnos_caja
       SET fecha_cierre = NOW(),
           saldo_esperado = v_esperado,
           saldo_contado = v_contado,
           diferencia = round(v_contado - v_esperado, 2),
           estado = 'CERRADO',
           observaciones = COALESCE(p_observaciones, v_turno.observaciones)
     WHERE id_turno = p_id_turno;

    RETURN jsonb_build_object(
        'id_turno', p_id_turno,
        'saldo_inicial', COALESCE(v_turno.saldo_inicial, 0),
        'pagos_efectivo', v_pagos,
        'ingresos', v_ingresos,
        'egresos', v_egresos,
        'saldo_esperado', v_esperado,
        'saldo_contado', v_contado,
        'diferencia', round(v_contado - v_esperado, 2),
        'estado', 'CERRADO'
    );
END;
$$;

-- ------------------------------------------------------------
-- 8. Permisos de ejecucion (solo usuarios autenticados)
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.confirmar_venta(bigint, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancelar_venta(bigint, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.recibir_compra(bigint, jsonb, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancelar_compra(bigint, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cerrar_turno(bigint, numeric, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._cimientos_consumir_articulo(bigint, numeric, varchar, bigint, text, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.confirmar_venta(bigint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_venta(bigint, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recibir_compra(bigint, jsonb, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_compra(bigint, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cerrar_turno(bigint, numeric, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public._cimientos_consumir_articulo(bigint, numeric, varchar, bigint, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public._cimientos_actor(integer) TO authenticated;

-- ------------------------------------------------------------
-- 9. RBAC: modulos, opciones, permisos y roles de ejemplo
-- ------------------------------------------------------------
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Compras', 'Gestion de compras', 'compras') ON CONFLICT (clave) DO NOTHING;
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Caja', 'Gestion de caja y turnos', 'caja') ON CONFLICT (clave) DO NOTHING;
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Mesas', 'Gestion de mesas', 'mesas') ON CONFLICT (clave) DO NOTHING;
INSERT INTO public.modulos (nombre_modulo, descripcion_modulo, clave)
VALUES ('Cocina', 'Gestion de cocina', 'cocina') ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Inventario', 'Articulos del inventario', 'manage_items'
  FROM public.modulos m WHERE m.clave = 'inventario'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Categorias', 'Categorias', 'manage_categories'
  FROM public.modulos m WHERE m.clave = 'inventario'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Unidades', 'Unidades de medida', 'manage_units'
  FROM public.modulos m WHERE m.clave = 'inventario'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Productos', 'Productos de venta', 'manage_products'
  FROM public.modulos m WHERE m.clave = 'inventario'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Recetas', 'Recetas de preparacion', 'manage_recipes'
  FROM public.modulos m WHERE m.clave = 'inventario'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Movimientos', 'Movimientos de inventario', 'manage_movements'
  FROM public.modulos m WHERE m.clave = 'inventario'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Compras', 'Compras y recepciones', 'manage_purchases'
  FROM public.modulos m WHERE m.clave = 'compras'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Caja', 'Cajas, turnos y movimientos', 'manage_cash'
  FROM public.modulos m WHERE m.clave = 'caja'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Ventas', 'Ventas y pagos', 'manage_sales'
  FROM public.modulos m WHERE m.clave = 'ventas'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Gestion de Mesas', 'Mesas del restaurante', 'manage_tables'
  FROM public.modulos m WHERE m.clave = 'mesas'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Ver Cocina', 'Cola de preparacion', 'view_kitchen'
  FROM public.modulos m WHERE m.clave = 'cocina'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.opciones (id_modulo, nombre_opcion, descripcion_opcion, clave)
SELECT m.id_modulo, 'Ver Reportes', 'Reportes del sistema', 'view_reports'
  FROM public.modulos m WHERE m.clave = 'reportes'
ON CONFLICT (id_modulo, clave) DO NOTHING;

INSERT INTO public.permisos (nombre_permiso, descripcion_permiso, clave)
VALUES ('Crear', 'Permitido crear registros', 'create'),
       ('Leer', 'Permitido leer registros', 'read'),
       ('Actualizar', 'Permitido editar registros', 'update'),
       ('Eliminar', 'Permitido eliminar registros', 'delete')
ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.roles (nombre_rol, descripcion)
VALUES ('Cajero', 'Ventas, caja, clientes y mesas'),
       ('Cocina', 'Preparacion de pedidos'),
       ('Inventarista', 'Inventario, compras y proveedores'),
       ('Gerente', 'Todo excepto configuracion del sistema')
ON CONFLICT (nombre_rol) DO NOTHING;

-- Administrador: todos los modulos/opciones/permisos (incluidos los nuevos).
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE LOWER(r.nombre_rol) = 'administrador'
   AND NOT EXISTS (
       SELECT 1 FROM public.rpmos rpm
        WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
          AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

-- Gerente: todo excepto settings.
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE r.nombre_rol = 'Gerente'
   AND m.clave <> 'settings'
   AND NOT EXISTS (
       SELECT 1 FROM public.rpmos rpm
        WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
          AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

-- Cajero: ventas, caja, clientes y mesas.
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE r.nombre_rol = 'Cajero'
   AND (
       (m.clave = 'ventas' AND o.clave = 'manage_sales')
       OR (m.clave = 'caja' AND o.clave = 'manage_cash')
       OR (m.clave = 'clientes' AND o.clave = 'manage_clients')
       OR (m.clave = 'mesas' AND o.clave = 'manage_tables')
   )
   AND NOT EXISTS (
       SELECT 1 FROM public.rpmos rpm
        WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
          AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

-- Cocina: leer ventas, ver/cambiar cocina y consultar mesas.
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE r.nombre_rol = 'Cocina'
   AND (
       (m.clave = 'cocina' AND o.clave = 'view_kitchen' AND p.clave IN ('read', 'update'))
       OR (m.clave = 'ventas' AND o.clave = 'manage_sales' AND p.clave = 'read')
       OR (m.clave = 'mesas' AND o.clave = 'manage_tables' AND p.clave = 'read')
   )
   AND NOT EXISTS (
       SELECT 1 FROM public.rpmos rpm
        WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
          AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

-- Inventarista: inventario, compras y proveedores.
INSERT INTO public.rpmos (id_rol, id_modulo, id_opcion, id_permiso)
SELECT r.id_rol, m.id_modulo, o.id_opcion, p.id_permiso
  FROM public.roles r
 CROSS JOIN public.modulos m
 CROSS JOIN public.opciones o
 CROSS JOIN public.permisos p
 WHERE r.nombre_rol = 'Inventarista'
   AND (
       (m.clave = 'inventario' AND o.clave IN (
           'manage_items', 'manage_categories', 'manage_units',
           'manage_products', 'manage_recipes', 'manage_movements'))
       OR (m.clave = 'compras' AND o.clave = 'manage_purchases')
       OR (m.clave = 'proveedores' AND o.clave = 'manage_suppliers')
   )
   AND NOT EXISTS (
       SELECT 1 FROM public.rpmos rpm
        WHERE rpm.id_rol = r.id_rol AND rpm.id_modulo = m.id_modulo
          AND rpm.id_opcion = o.id_opcion AND rpm.id_permiso = p.id_permiso
   )
ON CONFLICT DO NOTHING;

COMMIT;

-- NOTAS:
-- 1. `confirmar_venta` y `cancelar_venta` bloquean la venta y los articulos:
--    dos confirmaciones simultaneas no dejan stock negativo ni duplican movimientos.
-- 2. DIRECTO usa el primer insumo de `detalle_producto` como articulo equivalente
--    (o busca por sku/codigo de barras). No existe columna dedicada en el esquema.
-- 3. `cancelar_compra` recalcula el costo ponderado desde los lotes vigentes;
--    si no quedan lotes pero queda stock libre, conserva el costo anterior.
-- 4. Ejecutar DESPUES de `db.sql`, `migracion_restaurantes_comidas_rapidas.sql`
--    y `011_mesas_cocina.sql` (esta ultima crea/asegura mesas y cocina).
