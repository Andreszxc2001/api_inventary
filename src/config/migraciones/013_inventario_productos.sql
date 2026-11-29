-- MIGRACION 013: INVENTARIO, LOTES Y CONTEO FISICO
-- Motor: PostgreSQL / Supabase
-- IMPORTANTE:
-- 1. Idempotente: se puede ejecutar varias veces.
-- 2. No elimina tablas ni columnas; solo anade columnas, indices,
--    politicas y funciones.
-- 3. Requiere db.sql, la migracion de restaurantes y la 011.

BEGIN;

-- =========================================================
-- 1. AUDITORIA
-- =========================================================

ALTER TABLE public.articulos
    ADD COLUMN IF NOT EXISTS fecha_actualizacion TIMESTAMPTZ;

-- =========================================================
-- 2. RLS Y POLITICAS
-- El RBAC fino se aplica en el Worker (permissions.js). Estas
-- politicas solo exigen sesion autenticada.
-- =========================================================

ALTER TABLE public.lotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimientos_inventario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lotes_acceso_autenticados ON public.lotes;
CREATE POLICY lotes_acceso_autenticados ON public.lotes
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS movimientos_inventario_acceso_autenticados ON public.movimientos_inventario;
CREATE POLICY movimientos_inventario_acceso_autenticados ON public.movimientos_inventario
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- =========================================================
-- 3. INDICES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_lotes_vencimiento_estado
ON public.lotes (fecha_vencimiento, estado)
WHERE fecha_eliminacion IS NULL;

-- =========================================================
-- 4. CONTEO FISICO
-- Ajusta stock y deja movimientos trazables en una sola
-- transaccion. SECURITY INVOKER respeta las politicas RLS.
-- =========================================================

CREATE OR REPLACE FUNCTION public.aplicar_conteo_fisico(
    p_items jsonb,
    p_actor int,
    p_observacion text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_item jsonb;
    v_id_articulo bigint;
    v_contada numeric;
    v_articulo public.articulos%ROWTYPE;
    v_actual numeric;
    v_diferencia numeric;
    v_tipo text;
    v_cantidad numeric;
    v_movimiento_id bigint;
    v_ajustes jsonb := '[]'::jsonb;
BEGIN
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'INV_DATO|El conteo debe enviar una lista de items';
    END IF;

    IF jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'INV_DATO|El conteo debe tener al menos una linea';
    END IF;

    IF p_actor IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'INV_ACTOR|No se pudo identificar al usuario';
    END IF;

    IF p_observacion IS NULL OR btrim(p_observacion) = '' THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'INV_OBS|La observacion del conteo es obligatoria';
    END IF;

    FOR v_item IN SELECT item FROM jsonb_array_elements(p_items) AS t(item) LOOP
        v_id_articulo := NULLIF(v_item->>'id_articulo', '')::bigint;
        v_contada := NULLIF(v_item->>'cantidad_contada', '')::numeric;

        IF v_id_articulo IS NULL OR v_contada IS NULL OR v_contada < 0 THEN
            RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'INV_DATO|Cada linea requiere id_articulo y cantidad_contada >= 0';
        END IF;

        SELECT a.*
          INTO v_articulo
          FROM public.articulos a
         WHERE a.id_articulo = v_id_articulo
           AND a.fecha_eliminacion IS NULL
           FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'INV_NO_EXISTE|El articulo indicado no existe';
        END IF;

        v_actual := COALESCE(v_articulo.stock_actual, 0);
        v_diferencia := v_contada - v_actual;

        --Sin diferencia no se escribe nada
        CONTINUE WHEN v_diferencia = 0;

        IF v_diferencia > 0 THEN
            v_tipo := 'AJUSTE_ENTRADA';
            v_cantidad := v_diferencia;
        ELSE
            v_tipo := 'AJUSTE_SALIDA';
            v_cantidad := -v_diferencia;

            IF v_actual + v_diferencia < 0 AND COALESCE(v_articulo.permite_stock_negativo, false) = false THEN
                RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'INV_STOCK|El conteo no puede dejar stock negativo';
            END IF;
        END IF;

        UPDATE public.articulos
           SET stock_actual = v_contada,
               actualizado_por = COALESCE(p_actor, actualizado_por),
               fecha_actualizacion = NOW()
         WHERE id_articulo = v_id_articulo
           AND fecha_eliminacion IS NULL;

        INSERT INTO public.movimientos_inventario (
            id_articulo, id_producto, id_lote, tipo_movimiento, cantidad,
            costo_unitario, referencia_tipo, referencia_id, observacion, creado_por
        ) VALUES (
            v_id_articulo, NULL, NULL, v_tipo, v_cantidad,
            COALESCE(v_articulo.costo_promedio, 0), 'CONTEO', v_id_articulo,
            btrim(p_observacion), p_actor
        )
        RETURNING id_movimiento INTO v_movimiento_id;

        v_ajustes := v_ajustes || jsonb_build_object(
            'id_articulo', v_id_articulo,
            'tipo_movimiento', v_tipo,
            'cantidad', v_cantidad,
            'stock_anterior', v_actual,
            'stock_actual', v_contada,
            'id_movimiento', v_movimiento_id
        );
    END LOOP;

    RETURN jsonb_build_object(
        'ajustes', v_ajustes,
        'total', jsonb_array_length(v_ajustes)
    );
END;
$$;

-- =========================================================
-- 5. PERMISOS DE EJECUCION
-- =========================================================

REVOKE ALL ON FUNCTION public.aplicar_conteo_fisico(jsonb, int, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aplicar_conteo_fisico(jsonb, int, text) TO authenticated, service_role;

COMMIT;

-- NOTAS:
-- A. El conteo no toca lotes: ajusta stock del articulo y deja el
--    movimiento con referencia CONTEO para trazabilidad.
-- B. Las lineas con diferencia cero no generan movimiento.
-- C. `total` es la cantidad de ajustes escritos, no de lineas recibidas.
-- D. Los errores de stock se devuelven con ERRCODE para que el Worker
--    pueda mostrarlos sin exponer detalles internos.
