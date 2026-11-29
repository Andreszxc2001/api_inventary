-- MIGRACION 012: POS / VENTAS
-- Motor: PostgreSQL / Supabase
-- IMPORTANTE:
-- 1. Idempotente: se puede ejecutar varias veces.
-- 2. No elimina tablas ni columnas; solo anade columnas, indices, funciones y politicas.
-- 3. Requiere db.sql, la migracion de restaurantes y la migracion 011.
-- 4. Decision POS: pagos_venta es la fuente de verdad; ventas.forma_pago es solo
--   un resumen calculado ("MIXTO" cuando hay mas de un metodo confirmado).

BEGIN;

-- =========================================================
-- 1. COLUMNAS E INDICES
-- =========================================================

-- Marca propia del POS para saber si el inventario ya fue reclamado por una
-- confirmacion. No depende del estado de cocina, que puede cambiar despues.
ALTER TABLE public.ventas
    ADD COLUMN IF NOT EXISTS confirmada_inventario BOOLEAN NOT NULL DEFAULT FALSE;

-- Algunos proyectos tienen forma_pago como enum. Se agregan las etiquetas que
-- usa el POS para que los INSERT no fallen con 22P02.
DO $$
DECLARE
    v_tipo regtype;
    v_valor text;
BEGIN
    FOR v_tipo IN
        SELECT DISTINCT a.atttypid::regtype
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('ventas', 'pagos_venta')
          AND a.attname = 'forma_pago'
          AND a.atttypid IN (SELECT oid FROM pg_type WHERE typtype = 'e')
    LOOP
        FOREACH v_valor IN ARRAY ARRAY[
            'EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA',
            'NEQUI', 'DAVIPLATA', 'BRE_B', 'OTROS', 'MIXTO'
        ]
        LOOP
            IF NOT EXISTS (
                SELECT 1
                FROM pg_enum e
                WHERE e.enumtypid = v_tipo::oid
                  AND e.enumlabel = v_valor
            ) THEN
                EXECUTE format('ALTER TYPE %s ADD VALUE %L', v_tipo, v_valor);
            END IF;
        END LOOP;
    END LOOP;
END $$;

-- Se conservan los valores legacy para no romper ventas historicas.
DO $$
DECLARE
    v_restriccion record;
BEGIN
    FOR v_restriccion IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.ventas'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%forma_pago%'
    LOOP
        EXECUTE format('ALTER TABLE public.ventas DROP CONSTRAINT %I', v_restriccion.conname);
    END LOOP;
END $$;

ALTER TABLE public.ventas
    ADD CONSTRAINT ck_ventas_forma_pago CHECK (
        forma_pago::text IN (
            'EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA',
            'NEQUI', 'DAVIPLATA', 'BRE_B', 'OTROS', 'MIXTO',
            'TARJETA DEBITO', 'TARJETA CREDITO'
        )
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_ventas_numero_pedido
    ON public.ventas (numero_pedido)
    WHERE numero_pedido IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pagos_venta_turno
    ON public.pagos_venta (id_turno)
    WHERE id_turno IS NOT NULL;

-- =========================================================
-- 2. NUMERACION CORRELATIVA POR DIA
-- Fila por dia bloqueada con FOR UPDATE: dos cajeros concurrentes
-- nunca reciben el mismo consecutivo.
-- =========================================================

CREATE TABLE IF NOT EXISTS public.ventas_numeracion (
    fecha  DATE PRIMARY KEY,
    ultimo BIGINT NOT NULL DEFAULT 0 CHECK (ultimo >= 0)
);

ALTER TABLE public.ventas_numeracion ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ventas_numeracion_service ON public.ventas_numeracion;
CREATE POLICY ventas_numeracion_service ON public.ventas_numeracion
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- =========================================================
-- 3. FUNCIONES AUXILIARES
-- =========================================================

-- Resumen derivado de pagos_venta. Nunca se fia del valor enviado por el cliente.
CREATE OR REPLACE FUNCTION public.resumen_forma_pago_venta(p_id_venta bigint)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH formas AS (
        SELECT DISTINCT p.forma_pago
        FROM public.pagos_venta p
        WHERE p.id_venta = p_id_venta
          AND p.estado = 'CONFIRMADO'
    )
    SELECT CASE
        WHEN (SELECT COUNT(*) FROM formas) > 1 THEN 'MIXTO'
        WHEN (SELECT COUNT(*) FROM formas) = 1 THEN (SELECT forma_pago FROM formas LIMIT 1)
        ELSE 'EFECTIVO'
    END;
$$;

CREATE OR REPLACE FUNCTION public.actualizar_resumen_pago_venta(
    p_id_venta bigint,
    p_actor int DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_forma text;
BEGIN
    UPDATE public.ventas
       SET forma_pago = public.resumen_forma_pago_venta(p_id_venta),
           actualizado_por = COALESCE(p_actor, actualizado_por)
     WHERE id_venta = p_id_venta
    RETURNING forma_pago INTO v_forma;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La venta indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    RETURN v_forma;
END;
$$;

-- Turno ABIERTO del cajero autenticado. Se usa para cobrar y para avisar
-- en el POS cuando no hay turno. Los id_turno del cliente se ignoran.
CREATE OR REPLACE FUNCTION public.turno_abierto_usuario(p_id_usuario int)
RETURNS public.turnos_caja
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT t.*
    FROM public.turnos_caja t
    WHERE t.id_usuario = p_id_usuario
      AND t.estado = 'ABIERTO'
      AND t.fecha_cierre IS NULL
    ORDER BY t.fecha_apertura DESC
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.siguiente_numero_pedido()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_ultimo bigint;
BEGIN
    INSERT INTO public.ventas_numeracion (fecha, ultimo)
    VALUES (CURRENT_DATE, 0)
    ON CONFLICT (fecha) DO NOTHING;

    SELECT ultimo INTO v_ultimo
    FROM public.ventas_numeracion
    WHERE fecha = CURRENT_DATE
    FOR UPDATE;

    v_ultimo := COALESCE(v_ultimo, 0) + 1;

    UPDATE public.ventas_numeracion
       SET ultimo = v_ultimo
     WHERE fecha = CURRENT_DATE;

    RETURN to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || lpad(v_ultimo::text, 4, '0');
END;
$$;

-- =========================================================
-- 4. CONFIRMACION IDEMPOTENTE (doble clic = un solo descuento)
-- La RPC reclama la venta con FOR UPDATE. El Worker solo aplica el
-- inventario cuando recibe TRUE. Si falla el inventario, libera el reclamo
-- siempre que no se haya escrito ningun movimiento.
-- =========================================================

CREATE OR REPLACE FUNCTION public.reclamar_confirmacion_venta(
    p_id_venta bigint,
    p_actor int DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_confirmada boolean;
    v_estado text;
BEGIN
    SELECT confirmada_inventario, estado_pedido
      INTO v_confirmada, v_estado
      FROM public.ventas
     WHERE id_venta = p_id_venta
       AND fecha_eliminacion IS NULL
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La venta indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    IF v_estado = 'CANCELADO' THEN
        RAISE EXCEPTION 'No se puede confirmar una venta cancelada' USING ERRCODE = '23514';
    END IF;

    IF v_confirmada THEN
        RETURN FALSE;
    END IF;

    UPDATE public.ventas
       SET confirmada_inventario = TRUE,
           estado_pedido = 'CONFIRMADO',
           actualizado_por = COALESCE(p_actor, actualizado_por)
     WHERE id_venta = p_id_venta;

    RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.liberar_confirmacion_venta(
    p_id_venta bigint,
    p_actor int DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_confirmada boolean;
    v_hay_movimientos boolean;
BEGIN
    SELECT confirmada_inventario
      INTO v_confirmada
      FROM public.ventas
     WHERE id_venta = p_id_venta
       AND fecha_eliminacion IS NULL
     FOR UPDATE;

    IF NOT FOUND OR v_confirmada IS DISTINCT FROM TRUE THEN
        RETURN FALSE;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.movimientos_inventario m
        WHERE m.referencia_tipo = 'VENTA'
          AND m.referencia_id = p_id_venta
    ) INTO v_hay_movimientos;

    -- Si ya hay movimientos, no se libera: repetir consumiria dos veces.
    IF v_hay_movimientos THEN
        RETURN FALSE;
    END IF;

    UPDATE public.ventas
       SET confirmada_inventario = FALSE,
           estado_pedido = 'PENDIENTE',
           actualizado_por = COALESCE(p_actor, actualizado_por)
     WHERE id_venta = p_id_venta;

    RETURN TRUE;
END;
$$;

-- =========================================================
-- 5. COBRO ATOMICO
-- Inserta los pagos, valida el turno del usuario, exige que la suma
-- confirmada sea exactamente el total y cierra la venta como ENTREGADO.
-- El cambio en efectivo es solo de pantalla: NO se guarda como pago.
-- =========================================================

CREATE OR REPLACE FUNCTION public.pagar_venta(
    p_id_venta bigint,
    p_pagos jsonb,
    p_actor int
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta public.ventas;
    v_id_turno bigint;
    v_pago jsonb;
    v_forma text;
    v_valor numeric(14,2);
    v_referencia text;
    v_pagado numeric(14,2);
BEGIN
    SELECT * INTO v_venta
    FROM public.ventas
    WHERE id_venta = p_id_venta
      AND fecha_eliminacion IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La venta indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    IF v_venta.estado_pedido IN ('CANCELADO', 'ENTREGADO') THEN
        RAISE EXCEPTION 'La venta ya esta cancelada o entregada' USING ERRCODE = '23514';
    END IF;

    IF v_venta.estado_pedido = 'PENDIENTE' THEN
        RAISE EXCEPTION 'Confirma la venta antes de cobrar' USING ERRCODE = '23514';
    END IF;

    SELECT t.id_turno INTO v_id_turno
    FROM public.turnos_caja t
    WHERE t.id_usuario = p_actor
      AND t.estado = 'ABIERTO'
      AND t.fecha_cierre IS NULL
    ORDER BY t.fecha_apertura DESC
    LIMIT 1
    FOR UPDATE OF t;

    IF v_id_turno IS NULL THEN
        RAISE EXCEPTION 'No tienes un turno de caja abierto; abre la caja antes de cobrar'
            USING ERRCODE = '23514';
    END IF;

    IF COALESCE(jsonb_typeof(p_pagos), '') <> 'array' THEN
        RAISE EXCEPTION 'La lista de pagos no es valida' USING ERRCODE = '23514';
    END IF;

    FOR v_pago IN SELECT valor FROM jsonb_array_elements(p_pagos) AS valor LOOP
        v_forma := UPPER(COALESCE(v_pago->>'forma_pago', ''));

        IF v_forma NOT IN (
            'EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA',
            'NEQUI', 'DAVIPLATA', 'BRE_B', 'OTROS'
        ) THEN
            RAISE EXCEPTION 'Forma de pago no valida: %', v_forma USING ERRCODE = '23514';
        END IF;

        v_valor := NULLIF(v_pago->>'valor', '')::numeric;

        IF v_valor IS NULL OR v_valor <= 0 THEN
            RAISE EXCEPTION 'Cada pago debe tener un valor mayor que cero' USING ERRCODE = '23514';
        END IF;

        v_referencia := NULLIF(BTRIM(COALESCE(v_pago->>'referencia', '')), '');

        IF v_forma <> 'EFECTIVO' AND v_referencia IS NULL THEN
            RAISE EXCEPTION 'La referencia es obligatoria para %', v_forma USING ERRCODE = '23514';
        END IF;

        INSERT INTO public.pagos_venta (
            id_venta, forma_pago, valor, referencia, estado, fecha_pago, id_turno, creado_por
        )
        VALUES (
            p_id_venta, v_forma, round(v_valor, 2), v_referencia,
            'CONFIRMADO', NOW(), v_id_turno, p_actor
        );
    END LOOP;

    SELECT COALESCE(SUM(valor), 0)
      INTO v_pagado
      FROM public.pagos_venta
     WHERE id_venta = p_id_venta
       AND estado = 'CONFIRMADO';

    IF v_pagado <> v_venta.total THEN
        RAISE EXCEPTION 'Los pagos suman % y el total de la venta es %', v_pagado, v_venta.total
            USING ERRCODE = '23514';
    END IF;

    UPDATE public.pagos_venta
       SET id_turno = v_id_turno
     WHERE id_venta = p_id_venta
       AND estado = 'CONFIRMADO'
       AND id_turno IS NULL;

    UPDATE public.ventas
       SET forma_pago = public.resumen_forma_pago_venta(p_id_venta),
           estado_pedido = 'ENTREGADO',
           fecha_entrega = COALESCE(fecha_entrega, NOW()),
           actualizado_por = p_actor
     WHERE id_venta = p_id_venta
    RETURNING * INTO v_venta;

    RETURN jsonb_build_object(
        'id_venta', v_venta.id_venta,
        'numero_pedido', v_venta.numero_pedido,
        'estado_pedido', v_venta.estado_pedido,
        'forma_pago', v_venta.forma_pago,
        'subtotal', v_venta.subtotal,
        'descuento', v_venta.descuento,
        'impuesto', v_venta.impuesto,
        'total', v_venta.total,
        'pagado', v_pagado,
        'id_turno', v_id_turno
    );
END;
$$;

-- =========================================================
-- 6. PERMISOS DE EJECUCION
-- =========================================================

REVOKE ALL ON FUNCTION public.resumen_forma_pago_venta(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.actualizar_resumen_pago_venta(bigint, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.turno_abierto_usuario(int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.siguiente_numero_pedido() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reclamar_confirmacion_venta(bigint, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.liberar_confirmacion_venta(bigint, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pagar_venta(bigint, jsonb, int) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.resumen_forma_pago_venta(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.actualizar_resumen_pago_venta(bigint, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.turno_abierto_usuario(int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.siguiente_numero_pedido() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reclamar_confirmacion_venta(bigint, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.liberar_confirmacion_venta(bigint, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pagar_venta(bigint, jsonb, int) TO authenticated, service_role;

COMMIT;

-- NOTAS:
-- A. La aplicacion de esta migracion es obligatoria antes de usar el POS:
--    las acciones pagar/confirmar fallan con mensaje claro si faltan las RPC.
-- B. No se crea movimiento de caja aqui para no duplicar lo que hace el
--    modulo de caja; queda registrado en docs/PENDIENTES.md.
-- C. Los valores historicos de ventas.forma_pago se conservan en el CHECK.
