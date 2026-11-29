-- ============================================================
-- MIGRACION 015 -- CAJA: TURNOS UNICOS, ARQUEO Y REPORTES
-- Motor: PostgreSQL / Supabase
-- ============================================================
-- Idempotente: se puede ejecutar varias veces. No elimina tablas
-- ni columnas. Todas las RPC son SECURITY INVOKER para que RLS
-- siga usando el JWT del usuario enviado por el Worker.
-- Requiere: db.sql, migracion de restaurantes, 001, 012 y 014.
-- Errores de negocio: RAISE con prefijo INV_XXX (ver functions/rpc.js).
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. AUDITORIA DE TURNOS
-- id_usuario identifica al cajero; creado_por registra quien
-- abrio el turno (puede ser un supervisor).
-- ------------------------------------------------------------
ALTER TABLE public.turnos_caja
    ADD COLUMN IF NOT EXISTS creado_por integer,
    ADD COLUMN IF NOT EXISTS fecha_creacion timestamptz NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS actualizado_por integer,
    ADD COLUMN IF NOT EXISTS fecha_actualizacion timestamptz,
    ADD COLUMN IF NOT EXISTS eliminado_por integer,
    ADD COLUMN IF NOT EXISTS fecha_eliminacion timestamptz,
    ADD COLUMN IF NOT EXISTS desglose_contado jsonb;

UPDATE public.turnos_caja
   SET creado_por = COALESCE(creado_por, id_usuario),
       fecha_creacion = COALESCE(fecha_creacion, fecha_apertura)
 WHERE creado_por IS NULL OR fecha_creacion IS NULL;

-- ------------------------------------------------------------
-- 2. RLS Y POLITICAS
-- El RBAC fino se aplica en el Worker. Aqui solo se exige
-- sesion autenticada del sistema (mismo criterio de la 001).
-- ------------------------------------------------------------
ALTER TABLE public.turnos_caja ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
         WHERE schemaname = 'public'
           AND tablename = 'turnos_caja'
           AND policyname = 'caja_turnos_acceso_autenticados'
    ) THEN
        CREATE POLICY caja_turnos_acceso_autenticados ON public.turnos_caja
            FOR ALL TO authenticated
            USING (public.is_admin() OR EXISTS (
                SELECT 1 FROM public.usuarios u
                 WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
            ))
            WITH CHECK (public.is_admin() OR EXISTS (
                SELECT 1 FROM public.usuarios u
                 WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL
            ));
    END IF;
END $$;

-- ------------------------------------------------------------
-- 3. UNICIDAD EN BASE DE DATOS
-- La 001 ya tiene el indice por caja; aqui se agrega el del
-- cajero. El indice parcial es la garantia real contra dos
-- peticiones paralelas: el INSERT perdedor falla con 23505.
-- ------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_turno_caja_abierto
    ON public.turnos_caja(id_caja)
    WHERE estado = 'ABIERTO';

CREATE UNIQUE INDEX IF NOT EXISTS uq_turno_usuario_abierto
    ON public.turnos_caja(id_usuario)
    WHERE estado = 'ABIERTO' AND fecha_cierre IS NULL;

CREATE INDEX IF NOT EXISTS idx_turnos_caja_fecha_cierre
    ON public.turnos_caja(fecha_cierre)
    WHERE fecha_cierre IS NOT NULL;

-- ------------------------------------------------------------
-- 4. INMUTABILIDAD DEL TURNO CERRADO
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._caja_turno_inmutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF OLD.estado = 'CERRADO' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
            MESSAGE = 'INV_ESTADO_INVALIDO|El turno cerrado es inmutable';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_caja_turno_inmutable ON public.turnos_caja;
CREATE TRIGGER trg_caja_turno_inmutable
    BEFORE UPDATE ON public.turnos_caja
    FOR EACH ROW EXECUTE FUNCTION public._caja_turno_inmutable();

-- ------------------------------------------------------------
-- 5. ABRIR TURNO (atomico)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.abrir_turno_caja(
    p_id_caja         bigint,
    p_saldo_inicial   numeric DEFAULT 0,
    p_observaciones   text DEFAULT NULL,
    p_actor           integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor integer := public._cimientos_actor(p_actor);
    v_saldo numeric;
    v_turno public.turnos_caja;
BEGIN
    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    IF p_id_caja IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El id de la caja es obligatorio';
    END IF;

    v_saldo := round(COALESCE(p_saldo_inicial, 0), 2);

    IF v_saldo < 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El saldo inicial no puede ser negativo';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.cajas c
         WHERE c.id_caja = p_id_caja
           AND c.activa = true
           AND c.fecha_eliminacion IS NULL
    ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|La caja no existe o esta inactiva';
    END IF;

    BEGIN
        INSERT INTO public.turnos_caja (
            id_caja, id_usuario, saldo_inicial, estado, observaciones,
            creado_por, fecha_creacion
        )
        VALUES (
            p_id_caja, v_actor, v_saldo, 'ABIERTO', NULLIF(BTRIM(p_observaciones), ''),
            v_actor, NOW()
        )
        RETURNING * INTO v_turno;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
            MESSAGE = 'INV_YA_APLICADO|Ya hay un turno abierto para la caja o el cajero';
    END;

    RETURN to_jsonb(v_turno);
END;
$$;

-- ------------------------------------------------------------
-- 6. CERRAR TURNO
-- Misma firma de la 001 (el Worker ya la usa). Agrega la
-- observacion obligatoria cuando hay diferencia y la auditoria.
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
    v_turno     record;
    v_pagos     numeric := 0;
    v_ingresos  numeric := 0;
    v_egresos   numeric := 0;
    v_esperado  numeric;
    v_contado   numeric;
    v_diferencia numeric;
    v_actor     integer := public._cimientos_actor(p_actor);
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

    v_esperado := round(COALESCE(v_turno.saldo_inicial, 0) + v_pagos + v_ingresos - v_egresos, 2);
    v_contado := round(COALESCE(p_saldo_contado, v_esperado), 2);
    v_diferencia := round(v_contado - v_esperado, 2);

    IF v_diferencia <> 0 AND (p_observaciones IS NULL OR BTRIM(p_observaciones) = '') THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
            MESSAGE = 'INV_OBS|La observacion es obligatoria cuando hay diferencia';
    END IF;

    UPDATE public.turnos_caja
       SET fecha_cierre = NOW(),
           saldo_esperado = v_esperado,
           saldo_contado = v_contado,
           diferencia = v_diferencia,
           estado = 'CERRADO',
           observaciones = COALESCE(NULLIF(BTRIM(p_observaciones), ''), v_turno.observaciones),
           actualizado_por = v_actor,
           fecha_actualizacion = NOW()
     WHERE id_turno = p_id_turno;

    RETURN jsonb_build_object(
        'id_turno', p_id_turno,
        'saldo_inicial', COALESCE(v_turno.saldo_inicial, 0),
        'pagos_efectivo', v_pagos,
        'ingresos', v_ingresos,
        'egresos', v_egresos,
        'saldo_esperado', v_esperado,
        'saldo_contado', v_contado,
        'diferencia', v_diferencia,
        'estado', 'CERRADO'
    );
END;
$$;

-- ------------------------------------------------------------
-- 7. CIERRE CON DESGLOSE DE DENOMINACIONES COP
-- El desglose se graba antes de cerrar (mientras el turno esta
-- ABIERTO) para no chocar con el trigger de inmutabilidad.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cerrar_turno_con_desglose(
    p_id_turno      bigint,
    p_desglose      jsonb,
    p_actor         integer DEFAULT NULL,
    p_observaciones text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_clave     text;
    v_cantidad  numeric;
    v_total     numeric := 0;
    v_actor     integer := public._cimientos_actor(p_actor);
    v_resultado jsonb;
BEGIN
    IF COALESCE(jsonb_typeof(p_desglose), '') <> 'object' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|El desglose de denominaciones no es valido';
    END IF;

    IF v_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    FOR v_clave, v_cantidad IN
        SELECT key,
               CASE WHEN jsonb_typeof(value) = 'number' THEN value::text::numeric ELSE NULL END
          FROM jsonb_each(p_desglose)
    LOOP
        IF v_clave NOT IN (
            '100000', '50000', '20000', '10000', '5000', '2000',
            '1000', '500', '200', '100', '50'
        ) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|Denominacion no permitida en el desglose';
        END IF;

        IF v_cantidad IS NULL OR v_cantidad < 0 OR v_cantidad <> trunc(v_cantidad) THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_DATO|Las cantidades del desglose deben ser enteros';
        END IF;

        v_total := v_total + (v_clave::numeric * v_cantidad);
    END LOOP;

    UPDATE public.turnos_caja
       SET desglose_contado = p_desglose,
           actualizado_por = v_actor,
           fecha_actualizacion = NOW()
     WHERE id_turno = p_id_turno
       AND estado = 'ABIERTO';

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_ESTADO_INVALIDO|El turno no existe o ya esta cerrado';
    END IF;

    v_resultado := public.cerrar_turno(p_id_turno, round(v_total, 2), p_actor, p_observaciones);

    RETURN v_resultado || jsonb_build_object('desglose', p_desglose);
END;
$$;

-- ------------------------------------------------------------
-- 8. ARQUEO PARCIAL Y RESUMEN DEL TURNO
-- Las ventas se asocian al turno por pagos_venta.id_turno,
-- tal como lo graba pagar_venta (012_pos_ventas.sql).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.arqueo_turno(p_id_turno bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_turno          public.turnos_caja;
    v_formas         jsonb;
    v_ventas_totales numeric := 0;
    v_pagos_efectivo numeric := 0;
    v_ingresos       numeric := 0;
    v_egresos        numeric := 0;
    v_retiros        numeric := 0;
    v_cantidad       bigint := 0;
    v_canceladas     bigint := 0;
BEGIN
    SELECT * INTO v_turno
      FROM public.turnos_caja
     WHERE id_turno = p_id_turno;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INV_NO_EXISTE|El turno indicado no existe';
    END IF;

    SELECT COALESCE(jsonb_object_agg(forma_pago, total), '{}'::jsonb), COALESCE(SUM(total), 0)
      INTO v_formas, v_ventas_totales
      FROM (
          SELECT p.forma_pago, round(SUM(p.valor), 2) AS total
            FROM public.pagos_venta p
           WHERE p.id_turno = p_id_turno
             AND p.estado = 'CONFIRMADO'
           GROUP BY p.forma_pago
      ) agrupado;

    SELECT COALESCE(SUM(p.valor), 0) INTO v_pagos_efectivo
      FROM public.pagos_venta p
     WHERE p.id_turno = p_id_turno
       AND p.forma_pago = 'EFECTIVO'
       AND p.estado = 'CONFIRMADO';

    SELECT
        COALESCE(SUM(mc.valor) FILTER (WHERE mc.tipo = 'INGRESO'), 0),
        COALESCE(SUM(mc.valor) FILTER (WHERE mc.tipo = 'EGRESO'), 0),
        COALESCE(SUM(mc.valor) FILTER (WHERE mc.tipo = 'RETIRO'), 0)
      INTO v_ingresos, v_egresos, v_retiros
      FROM public.movimientos_caja mc
     WHERE mc.id_turno = p_id_turno
       AND mc.forma_pago = 'EFECTIVO';

    SELECT COUNT(DISTINCT p.id_venta) INTO v_cantidad
      FROM public.pagos_venta p
      JOIN public.ventas v ON v.id_venta = p.id_venta
     WHERE p.id_turno = p_id_turno
       AND p.estado = 'CONFIRMADO'
       AND v.fecha_eliminacion IS NULL;

    SELECT COUNT(DISTINCT p.id_venta) INTO v_canceladas
      FROM public.pagos_venta p
      JOIN public.ventas v ON v.id_venta = p.id_venta
     WHERE p.id_turno = p_id_turno
       AND v.estado_pedido = 'CANCELADO'
       AND v.fecha_eliminacion IS NULL;

    RETURN jsonb_build_object(
        'id_turno', v_turno.id_turno,
        'id_caja', v_turno.id_caja,
        'id_usuario', v_turno.id_usuario,
        'estado', v_turno.estado,
        'fecha_apertura', v_turno.fecha_apertura,
        'fecha_cierre', v_turno.fecha_cierre,
        'saldo_inicial', round(COALESCE(v_turno.saldo_inicial, 0), 2),
        'ventas_por_forma_pago', v_formas,
        'ventas_totales', round(v_ventas_totales, 2),
        'pagos_efectivo', round(v_pagos_efectivo, 2),
        'ingresos', round(v_ingresos, 2),
        'egresos', round(v_egresos, 2),
        'retiros', round(v_retiros, 2),
        'efectivo_esperado', round(
            COALESCE(v_turno.saldo_inicial, 0) + v_pagos_efectivo
            + v_ingresos - v_egresos - v_retiros, 2
        ),
        'cantidad_ventas', v_cantidad,
        'ventas_canceladas', v_canceladas,
        'saldo_esperado', v_turno.saldo_esperado,
        'saldo_contado', v_turno.saldo_contado,
        'diferencia', v_turno.diferencia,
        'desglose_contado', v_turno.desglose_contado
    );
END;
$$;

-- ------------------------------------------------------------
-- 9. REPORTE POR RANGO DE FECHAS
-- p_fecha_desde / p_fecha_hasta son fechas (YYYY-MM-DD); el
-- limite superior incluye todo el dia indicado.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reporte_caja(
    p_fecha_desde date DEFAULT NULL,
    p_fecha_hasta date DEFAULT NULL,
    p_id_caja bigint DEFAULT NULL,
    p_id_usuario integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_resultado jsonb;
BEGIN
    WITH cierres AS (
        SELECT t.id_turno,
               t.id_caja,
               t.id_usuario,
               c.nombre AS nombre_caja,
               TRIM(COALESCE(u.nombre, '') || ' ' || COALESCE(u.apellido, '')) AS cajero,
               t.fecha_apertura,
               t.fecha_cierre,
               t.saldo_inicial,
               t.saldo_esperado,
               t.saldo_contado,
               COALESCE(t.diferencia, 0) AS diferencia
          FROM public.turnos_caja t
          LEFT JOIN public.cajas c ON c.id_caja = t.id_caja
          LEFT JOIN public.usuarios u ON u.id_usuario = t.id_usuario
         WHERE t.estado = 'CERRADO'
           AND t.fecha_cierre IS NOT NULL
           AND (p_fecha_desde IS NULL OR t.fecha_cierre >= p_fecha_desde::timestamp)
           AND (p_fecha_hasta IS NULL OR t.fecha_cierre < (p_fecha_hasta + 1)::timestamp)
           AND (p_id_caja IS NULL OR t.id_caja = p_id_caja)
           AND (p_id_usuario IS NULL OR t.id_usuario = p_id_usuario)
    ),
    por_cajero AS (
        SELECT id_usuario,
               MAX(cajero) AS cajero,
               COUNT(*) AS cierres,
               COALESCE(SUM(saldo_esperado), 0) AS total_esperado,
               COALESCE(SUM(saldo_contado), 0) AS total_contado,
               COALESCE(SUM(diferencia), 0) AS diferencia_acumulada
          FROM cierres
         GROUP BY id_usuario
    )
    SELECT jsonb_build_object(
        'turnos', COALESCE(
            (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.fecha_cierre DESC) FROM cierres x),
            '[]'::jsonb
        ),
        'por_cajero', COALESCE(
            (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.cajero, x.id_usuario) FROM por_cajero x),
            '[]'::jsonb
        ),
        'total_diferencia', COALESCE((SELECT SUM(diferencia) FROM cierres), 0),
        'total_cierres', (SELECT COUNT(*) FROM cierres)
    ) INTO v_resultado;

    RETURN v_resultado;
END;
$$;

-- ------------------------------------------------------------
-- 10. PERMISOS DE EJECUCION
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.abrir_turno_caja(bigint, numeric, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cerrar_turno_con_desglose(bigint, jsonb, integer, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.arqueo_turno(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reporte_caja(date, date, bigint, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.abrir_turno_caja(bigint, numeric, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cerrar_turno_con_desglose(bigint, jsonb, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arqueo_turno(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reporte_caja(date, date, bigint, integer) TO authenticated;

COMMIT;
