-- MIGRACION 011: MESAS Y COCINA
-- Motor: PostgreSQL / Supabase
-- IMPORTANTE:
-- 1. Idempotente: se puede ejecutar varias veces.
-- 2. No elimina tablas ni columnas; solo anade indices, politicas y funciones.
-- 3. La numeracion 001 queda reservada para el Agente 00 (funciones de negocio).
-- 4. Requiere que db.sql y la migracion de restaurantes ya esten aplicadas.

BEGIN;

-- =========================================================
-- 1. COLUMNA Y TRIGGER DE ACTUALIZACION DE VENTAS
-- La cocina necesita fecha_actualizacion para el parametro ?desde.
-- =========================================================

ALTER TABLE public.ventas
    ADD COLUMN IF NOT EXISTS fecha_actualizacion TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.marcar_fecha_actualizacion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.fecha_actualizacion = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ventas_fecha_actualizacion ON public.ventas;
CREATE TRIGGER trg_ventas_fecha_actualizacion
    BEFORE UPDATE ON public.ventas
    FOR EACH ROW EXECUTE FUNCTION public.marcar_fecha_actualizacion();

-- =========================================================
-- 2. INDICES
-- =========================================================

CREATE UNIQUE INDEX IF NOT EXISTS uq_mesas_nombre_activa
ON public.mesas (LOWER(nombre))
WHERE fecha_eliminacion IS NULL;

CREATE INDEX IF NOT EXISTS idx_ventas_mesa_estado
ON public.ventas (id_mesa, estado_pedido)
WHERE id_mesa IS NOT NULL AND fecha_eliminacion IS NULL;

CREATE INDEX IF NOT EXISTS idx_ventas_cocina
ON public.ventas (estado_pedido, fecha_venta)
WHERE fecha_eliminacion IS NULL;

CREATE INDEX IF NOT EXISTS idx_pagos_venta_estado
ON public.pagos_venta (id_venta, estado);

-- =========================================================
-- 3. RLS Y POLITICAS
-- El RBAC fino se aplica en el Worker (permissions.js). Estas
-- politicas solo exigen sesion autenticada, como el resto del
-- esquema actual. Ajustar cuando el Agente 00 siembre los roles.
-- =========================================================

ALTER TABLE public.mesas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detalle_venta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos_venta ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mesas_acceso_autenticados ON public.mesas;
CREATE POLICY mesas_acceso_autenticados ON public.mesas
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS ventas_acceso_autenticados ON public.ventas;
CREATE POLICY ventas_acceso_autenticados ON public.ventas
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS detalle_venta_acceso_autenticados ON public.detalle_venta;
CREATE POLICY detalle_venta_acceso_autenticados ON public.detalle_venta
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS pagos_venta_acceso_autenticados ON public.pagos_venta;
CREATE POLICY pagos_venta_acceso_autenticados ON public.pagos_venta
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- =========================================================
-- 4. FUNCIONES AUXILIARES
-- SECURITY DEFINER para que las reglas de mesa se cumplan
-- incluso cuando la escritura viene de una RPC o de un trigger.
-- =========================================================

CREATE OR REPLACE FUNCTION public.mesa_tiene_venta_abierta(
    p_id_mesa bigint,
    p_excluir_venta bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.ventas v
        WHERE v.id_mesa = p_id_mesa
          AND v.fecha_eliminacion IS NULL
          AND v.estado_pedido NOT IN ('ENTREGADO', 'CANCELADO')
          AND (p_excluir_venta IS NULL OR v.id_venta <> p_excluir_venta)
    );
$$;

CREATE OR REPLACE FUNCTION public.venta_esta_pagada(p_id_venta bigint)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.ventas v
        WHERE v.id_venta = p_id_venta AND v.fecha_eliminacion IS NULL
    )
    AND COALESCE((
        SELECT SUM(p.valor)
        FROM public.pagos_venta p
        WHERE p.id_venta = p_id_venta AND p.estado = 'CONFIRMADO'
    ), 0) >= COALESCE((
        SELECT v.total FROM public.ventas v WHERE v.id_venta = p_id_venta
    ), 0);
$$;

-- =========================================================
-- 5. TRIGGERS DE INTEGRACION CON VENTAS
-- Una mesa solo tiene una venta abierta. Se ocupa al crear la
-- venta y se libera al entregarla pagada, cancelarla, borrarla
-- logicamente o mover la venta a otra mesa.
-- =========================================================

CREATE OR REPLACE FUNCTION public.trg_ventas_mesa_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_id_anterior bigint;
    v_estado_mesa text;
    v_activo boolean;
    v_liberar boolean := false;
BEGIN
    v_id_anterior := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.id_mesa END;

    -- Ocupar la mesa destino cuando entra una venta de mesa o se mueve.
    IF NEW.tipo_servicio = 'MESA' AND NEW.id_mesa IS NOT NULL THEN
        SELECT estado, activo INTO v_estado_mesa, v_activo
        FROM public.mesas
        WHERE id_mesa = NEW.id_mesa AND fecha_eliminacion IS NULL;

        IF NOT FOUND OR v_activo IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'La mesa indicada no existe o no esta activa' USING ERRCODE = '23514';
        END IF;

        IF public.mesa_tiene_venta_abierta(NEW.id_mesa, NEW.id_venta) THEN
            RAISE EXCEPTION 'La mesa ya tiene una venta abierta' USING ERRCODE = '23514';
        END IF;

        IF v_id_anterior IS DISTINCT FROM NEW.id_mesa THEN
            IF v_estado_mesa <> 'DISPONIBLE' THEN
                RAISE EXCEPTION 'La mesa no esta disponible' USING ERRCODE = '23514';
            END IF;

            UPDATE public.mesas
               SET estado = 'OCUPADA',
                   actualizado_por = COALESCE(NEW.actualizado_por, NEW.creado_por),
                   fecha_actualizacion = NOW()
             WHERE id_mesa = NEW.id_mesa;
        END IF;
    END IF;

    -- Liberar la mesa anterior al cerrar, cancelar, borrar o mover la venta.
    IF TG_OP = 'UPDATE' AND v_id_anterior IS NOT NULL THEN
        v_liberar := (
            NEW.fecha_eliminacion IS NOT NULL
            OR NEW.estado_pedido = 'CANCELADO'
            OR (NEW.estado_pedido = 'ENTREGADO' AND public.venta_esta_pagada(NEW.id_venta))
            OR NEW.id_mesa IS DISTINCT FROM v_id_anterior
            OR NEW.tipo_servicio IS DISTINCT FROM 'MESA'
        );

        IF v_liberar
           AND NOT public.mesa_tiene_venta_abierta(v_id_anterior, NEW.id_venta)
        THEN
            UPDATE public.mesas
               SET estado = 'DISPONIBLE',
                   actualizado_por = COALESCE(NEW.actualizado_por, NEW.creado_por),
                   fecha_actualizacion = NOW()
             WHERE id_mesa = v_id_anterior
               AND estado <> 'INACTIVA';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ventas_mesa_sync ON public.ventas;
CREATE TRIGGER trg_ventas_mesa_sync
    BEFORE INSERT OR UPDATE OF id_mesa, tipo_servicio, estado_pedido, fecha_eliminacion, total
    ON public.ventas
    FOR EACH ROW EXECUTE FUNCTION public.trg_ventas_mesa_sync();

-- Una venta ENTREGADO sin pagar completa sigue ocupando la mesa;
-- cuando se completa el pago, este trigger la libera.
CREATE OR REPLACE FUNCTION public.trg_pagos_venta_mesa_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_id_mesa bigint;
    v_estado_venta text;
BEGIN
    SELECT id_mesa, estado_pedido INTO v_id_mesa, v_estado_venta
    FROM public.ventas
    WHERE id_venta = NEW.id_venta;

    IF v_id_mesa IS NOT NULL
       AND v_estado_venta = 'ENTREGADO'
       AND public.venta_esta_pagada(NEW.id_venta)
    THEN
        UPDATE public.mesas
           SET estado = 'DISPONIBLE',
               actualizado_por = COALESCE(NEW.creado_por, actualizado_por),
               fecha_actualizacion = NOW()
         WHERE id_mesa = v_id_mesa
           AND estado <> 'INACTIVA';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pagos_venta_mesa_sync ON public.pagos_venta;
CREATE TRIGGER trg_pagos_venta_mesa_sync
    AFTER INSERT OR UPDATE OF valor, estado
    ON public.pagos_venta
    FOR EACH ROW EXECUTE FUNCTION public.trg_pagos_venta_mesa_sync();

-- =========================================================
-- 6. RPCs LLAMADAS DESDE EL WORKER
-- =========================================================

CREATE OR REPLACE FUNCTION public.cambiar_estado_mesa(
    p_id_mesa bigint,
    p_estado text,
    p_actor int DEFAULT NULL
)
RETURNS public.mesas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_mesa public.mesas;
    v_actual text;
BEGIN
    IF p_estado NOT IN ('DISPONIBLE', 'OCUPADA', 'RESERVADA', 'INACTIVA') THEN
        RAISE EXCEPTION 'Estado de mesa no valido' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_mesa
    FROM public.mesas
    WHERE id_mesa = p_id_mesa AND fecha_eliminacion IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La mesa indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    v_actual := v_mesa.estado;

    IF public.mesa_tiene_venta_abierta(p_id_mesa, NULL) THEN
        RAISE EXCEPTION 'La mesa tiene una venta abierta' USING ERRCODE = '23514';
    END IF;

    IF p_estado = 'OCUPADA' AND v_actual <> 'DISPONIBLE' THEN
        RAISE EXCEPTION 'Solo se puede ocupar una mesa disponible' USING ERRCODE = '23514';
    END IF;

    IF p_estado = 'RESERVADA' AND v_actual NOT IN ('DISPONIBLE', 'RESERVADA') THEN
        RAISE EXCEPTION 'Solo se puede reservar una mesa disponible' USING ERRCODE = '23514';
    END IF;

    IF p_estado <> v_actual THEN
        UPDATE public.mesas
           SET estado = p_estado,
               actualizado_por = COALESCE(p_actor, actualizado_por),
               fecha_actualizacion = NOW()
         WHERE id_mesa = p_id_mesa
        RETURNING * INTO v_mesa;
    END IF;

    RETURN v_mesa;
END;
$$;

CREATE OR REPLACE FUNCTION public.mover_venta_mesa(
    p_id_venta bigint,
    p_id_mesa bigint,
    p_actor int DEFAULT NULL
)
RETURNS public.ventas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta public.ventas;
    v_mesa public.mesas;
BEGIN
    SELECT * INTO v_venta
    FROM public.ventas
    WHERE id_venta = p_id_venta AND fecha_eliminacion IS NULL
    FOR UPDATE;

    IF NOT FOUND
       OR v_venta.tipo_servicio <> 'MESA'
       OR v_venta.estado_pedido IN ('ENTREGADO', 'CANCELADO')
    THEN
        RAISE EXCEPTION 'La venta indicada no tiene una mesa abierta' USING ERRCODE = '23514';
    END IF;

    IF v_venta.id_mesa = p_id_mesa THEN
        RETURN v_venta;
    END IF;

    SELECT * INTO v_mesa
    FROM public.mesas
    WHERE id_mesa = p_id_mesa AND fecha_eliminacion IS NULL
    FOR UPDATE;

    IF NOT FOUND
       OR v_mesa.activo IS DISTINCT FROM true
       OR v_mesa.estado <> 'DISPONIBLE'
       OR public.mesa_tiene_venta_abierta(p_id_mesa, NULL)
    THEN
        RAISE EXCEPTION 'La mesa destino no esta disponible' USING ERRCODE = '23514';
    END IF;

    UPDATE public.ventas
       SET id_mesa = p_id_mesa,
           actualizado_por = COALESCE(p_actor, actualizado_por),
           fecha_actualizacion = NOW()
     WHERE id_venta = p_id_venta
    RETURNING * INTO v_venta;

    RETURN v_venta;
END;
$$;

CREATE OR REPLACE FUNCTION public.cambiar_estado_cocina(
    p_id_venta bigint,
    p_estado text,
    p_actor int DEFAULT NULL,
    p_forzar boolean DEFAULT false
)
RETURNS public.ventas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta public.ventas;
    v_actual text;
BEGIN
    IF p_estado NOT IN ('CONFIRMADO', 'PREPARANDO', 'LISTO', 'ENTREGADO') THEN
        RAISE EXCEPTION 'Estado de cocina no valido' USING ERRCODE = '23514';
    END IF;

    IF p_forzar AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Solo un administrador puede forzar el estado' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_venta
    FROM public.ventas
    WHERE id_venta = p_id_venta AND fecha_eliminacion IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La venta indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    v_actual := v_venta.estado_pedido;

    IF v_actual NOT IN ('CONFIRMADO', 'PREPARANDO', 'LISTO', 'ENTREGADO') THEN
        RAISE EXCEPTION 'La venta no esta en cocina' USING ERRCODE = '23514';
    END IF;

    -- Repetir el estado es idempotente (util para reintentos del polling).
    IF p_estado = v_actual THEN
        RETURN v_venta;
    END IF;

    IF NOT p_forzar AND NOT (
        (v_actual = 'CONFIRMADO' AND p_estado = 'PREPARANDO')
        OR (v_actual = 'PREPARANDO' AND p_estado = 'LISTO')
        OR (v_actual = 'LISTO' AND p_estado = 'ENTREGADO')
    ) THEN
        RAISE EXCEPTION 'Transicion de estado no permitida' USING ERRCODE = '23514';
    END IF;

    UPDATE public.ventas
       SET estado_pedido = p_estado,
           actualizado_por = COALESCE(p_actor, actualizado_por),
           fecha_actualizacion = NOW()
     WHERE id_venta = p_id_venta
    RETURNING * INTO v_venta;

    RETURN v_venta;
END;
$$;

-- =========================================================
-- 7. PERMISOS DE EJECUCION
-- =========================================================

REVOKE ALL ON FUNCTION public.mesa_tiene_venta_abierta(bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.venta_esta_pagada(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cambiar_estado_mesa(bigint, text, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mover_venta_mesa(bigint, bigint, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cambiar_estado_cocina(bigint, text, int, boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.mesa_tiene_venta_abierta(bigint, bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.venta_esta_pagada(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cambiar_estado_mesa(bigint, text, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mover_venta_mesa(bigint, bigint, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cambiar_estado_cocina(bigint, text, int, boolean) TO authenticated, service_role;

COMMIT;

-- NOTAS:
-- A. Las funciones de mesa/cocina son SECURITY DEFINER porque conservan
--    invariantes (una sola venta abierta por mesa) aunque RLS cambie.
-- B. "Juntar cuentas" queda fuera: mover totales/pagos entre ventas afecta
--    dinero y debe disenarse con el Agente 02 y el Agente 00.
-- C. Los triggers de ventas son el punto de integracion: NO hace falta
--    tocar Controller_ventas.js ni Model_ventas.js.
