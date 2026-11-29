-- ============================================================
-- MIGRACION 016 -- DASHBOARD Y REPORTES (DATOS REALES)
-- Motor: PostgreSQL / Supabase
-- ============================================================
-- Idempotente: se puede ejecutar varias veces. No elimina tablas
-- ni columnas. Todas las agregaciones viven en la RPC
-- public.dashboard_widget, que es SECURITY INVOKER para que RLS
-- siga aplicando el JWT del usuario enviado por el Worker.
-- Requiere: db.sql, migracion de restaurantes, 001, 012, 013,
-- 014 y 015.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. INDICES PARA LAS AGREGACIONES
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_dashboard_ventas_fecha_estado
    ON public.ventas (fecha_venta, estado_pedido)
    WHERE fecha_eliminacion IS NULL;

CREATE INDEX IF NOT EXISTS idx_dashboard_detalle_venta_producto
    ON public.detalle_venta (id_producto)
    WHERE fecha_eliminacion IS NULL;

CREATE INDEX IF NOT EXISTS idx_dashboard_mov_inv_fecha
    ON public.movimientos_inventario (fecha_movimiento);

CREATE INDEX IF NOT EXISTS idx_dashboard_pagos_fecha_forma
    ON public.pagos_venta (fecha_pago, forma_pago);

CREATE INDEX IF NOT EXISTS idx_dashboard_compras_fecha_estado
    ON public.compras (fecha_compra, estado)
    WHERE fecha_eliminacion IS NULL;

-- ------------------------------------------------------------
-- 2. RLS Y POLITICAS DE LECTURA
-- El RBAC fino se aplica en el Worker (permissions.js). Estas
-- politicas exigen sesion autenticada del sistema y usuario dado
-- de alta; se agregan como politicas permissivas adicionales.
-- ------------------------------------------------------------
DO $$
DECLARE
    v_tabla text;
BEGIN
    FOREACH v_tabla IN ARRAY ARRAY[
        'ventas', 'detalle_venta', 'pagos_venta', 'compras',
        'detalle_compra', 'articulos', 'productos', 'categorias',
        'clientes', 'proveedores', 'lotes', 'movimientos_inventario',
        'cajas', 'turnos_caja'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tabla);

        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = v_tabla
               AND policyname = 'dashboard_lectura_autenticados'
        ) THEN
            EXECUTE format(
                'CREATE POLICY dashboard_lectura_autenticados ON public.%I '
                || 'FOR SELECT TO authenticated USING ('
                || 'public.is_admin() OR EXISTS ('
                || 'SELECT 1 FROM public.usuarios u '
                || 'WHERE u.auth_id = auth.uid() AND u.fecha_eliminacion IS NULL))',
                v_tabla
            );
        END IF;
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- 3. RPC UNICA DE WIDGETS
-- p_desde / p_hasta son fechas CALENDARIO de America/Bogota.
-- El periodo anterior es el inmediatamente anterior de igual
-- longitud. p_usuario restringe a un cajero (ventas por
-- creado_por y turnos por id_usuario).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dashboard_widget(
    p_widget text,
    p_desde date,
    p_hasta date,
    p_granularidad text DEFAULT 'dia',
    p_usuario integer DEFAULT NULL,
    p_estados text[] DEFAULT ARRAY['ENTREGADO']::text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_desde timestamptz;
    v_hasta timestamptz;
    v_ant_desde timestamptz;
    v_ant_hasta timestamptz;
    v_dias integer;
    v_estados text[] := COALESCE(p_estados, ARRAY['ENTREGADO']::text[]);
    v_tramo text := CASE WHEN p_granularidad = 'hora' THEN 'hour' ELSE 'day' END;
    v_formato text := CASE WHEN p_granularidad = 'hora' THEN 'YYYY-MM-DD HH24:00' ELSE 'YYYY-MM-DD' END;
    v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
    v_resultado jsonb := '{}'::jsonb;
    v_pedidos bigint;
    v_ingreso numeric;
    v_margen numeric;
    v_ant_pedidos bigint;
    v_ant_ingreso numeric;
    v_ant_margen numeric;
    v_can_pedidos bigint;
    v_can_total numeric;
    v_num numeric;
    v_arreglo jsonb;
BEGIN
    IF p_widget IS NULL OR p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde THEN
        RAISE EXCEPTION USING ERRCODE = '22008',
            MESSAGE = 'INV_RANGO|El rango de fechas del panel no es valido';
    END IF;

    v_desde := p_desde::timestamp AT TIME ZONE 'America/Bogota';
    v_hasta := (p_hasta + 1)::timestamp AT TIME ZONE 'America/Bogota';
    v_dias := (p_hasta - p_desde) + 1;
    v_ant_desde := (p_desde - v_dias)::timestamp AT TIME ZONE 'America/Bogota';
    v_ant_hasta := p_desde::timestamp AT TIME ZONE 'America/Bogota';

    -- --------------------------------------------------------
    -- 1. KPIs con comparacion contra el periodo anterior
    -- --------------------------------------------------------
    IF p_widget = 'kpis' THEN
        SELECT count(*), COALESCE(sum(v.total), 0)
          INTO v_pedidos, v_ingreso
          FROM public.ventas v
         WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
           AND v.fecha_eliminacion IS NULL
           AND v.estado_pedido = ANY(v_estados)
           AND (p_usuario IS NULL OR v.creado_por = p_usuario);

        SELECT COALESCE(sum(COALESCE(dv.total, 0) - COALESCE(dv.costo_unitario, 0) * dv.cantidad), 0)
          INTO v_margen
          FROM public.detalle_venta dv
          JOIN public.ventas v ON v.id_venta = dv.id_venta
         WHERE dv.fecha_eliminacion IS NULL
           AND v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
           AND v.fecha_eliminacion IS NULL
           AND v.estado_pedido = ANY(v_estados)
           AND (p_usuario IS NULL OR v.creado_por = p_usuario);

        SELECT count(*), COALESCE(sum(v.total), 0)
          INTO v_ant_pedidos, v_ant_ingreso
          FROM public.ventas v
         WHERE v.fecha_venta >= v_ant_desde AND v.fecha_venta < v_ant_hasta
           AND v.fecha_eliminacion IS NULL
           AND v.estado_pedido = ANY(v_estados)
           AND (p_usuario IS NULL OR v.creado_por = p_usuario);

        SELECT COALESCE(sum(COALESCE(dv.total, 0) - COALESCE(dv.costo_unitario, 0) * dv.cantidad), 0)
          INTO v_ant_margen
          FROM public.detalle_venta dv
          JOIN public.ventas v ON v.id_venta = dv.id_venta
         WHERE dv.fecha_eliminacion IS NULL
           AND v.fecha_venta >= v_ant_desde AND v.fecha_venta < v_ant_hasta
           AND v.fecha_eliminacion IS NULL
           AND v.estado_pedido = ANY(v_estados)
           AND (p_usuario IS NULL OR v.creado_por = p_usuario);

        SELECT count(*), COALESCE(sum(v.total), 0)
          INTO v_can_pedidos, v_can_total
          FROM public.ventas v
         WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
           AND v.fecha_eliminacion IS NULL
           AND v.estado_pedido = 'CANCELADO'
           AND (p_usuario IS NULL OR v.creado_por = p_usuario);

        v_resultado := jsonb_build_object(
            'periodo', jsonb_build_object('desde', p_desde, 'hasta', p_hasta),
            'actual', jsonb_build_object(
                'ingreso', round(v_ingreso, 2),
                'pedidos', v_pedidos,
                'ticket_promedio', CASE WHEN v_pedidos > 0 THEN round(v_ingreso / v_pedidos, 2) ELSE 0 END,
                'margen', round(v_margen, 2),
                'margen_porcentaje', CASE WHEN v_ingreso > 0 THEN round(v_margen * 100 / v_ingreso, 2) ELSE 0 END
            ),
            'anterior', jsonb_build_object(
                'ingreso', round(v_ant_ingreso, 2),
                'pedidos', v_ant_pedidos,
                'ticket_promedio', CASE WHEN v_ant_pedidos > 0 THEN round(v_ant_ingreso / v_ant_pedidos, 2) ELSE 0 END,
                'margen', round(v_ant_margen, 2),
                'margen_porcentaje', CASE WHEN v_ant_ingreso > 0 THEN round(v_ant_margen * 100 / v_ant_ingreso, 2) ELSE 0 END
            ),
            'variacion', jsonb_build_object(
                'ingreso', CASE WHEN v_ant_ingreso > 0 THEN round((v_ingreso - v_ant_ingreso) * 100 / v_ant_ingreso, 2) ELSE NULL END,
                'pedidos', CASE WHEN v_ant_pedidos > 0 THEN round((v_pedidos - v_ant_pedidos)::numeric * 100 / v_ant_pedidos, 2) ELSE NULL END,
                'ticket_promedio', CASE WHEN v_ant_pedidos > 0 AND v_ant_ingreso > 0 AND v_pedidos > 0
                    THEN round(((v_ingreso / v_pedidos) - (v_ant_ingreso / v_ant_pedidos)) * 100 / (v_ant_ingreso / v_ant_pedidos), 2)
                    ELSE NULL END,
                'margen', CASE WHEN v_ant_margen > 0 THEN round((v_margen - v_ant_margen) * 100 / v_ant_margen, 2) ELSE NULL END
            ),
            'cancelaciones', jsonb_build_object('pedidos', v_can_pedidos, 'total', round(v_can_total, 2))
        );

    -- --------------------------------------------------------
    -- 2. Serie de ventas por dia u hora
    -- --------------------------------------------------------
    ELSIF p_widget = 'serie' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'periodo', to_char(s.tramo, v_formato),
                    'pedidos', s.pedidos,
                    'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.tramo), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT date_trunc(v_tramo, v.fecha_venta AT TIME ZONE 'America/Bogota') AS tramo,
                   count(*) AS pedidos, COALESCE(sum(v.total), 0) AS ingreso
              FROM public.ventas v
             WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY tramo
          ) s;

        v_resultado := jsonb_build_object('granularidad', v_tramo, 'actual', v_arreglo);

        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'periodo', to_char(s.tramo, v_formato),
                    'pedidos', s.pedidos,
                    'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.tramo), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT date_trunc(v_tramo, v.fecha_venta AT TIME ZONE 'America/Bogota') AS tramo,
                   count(*) AS pedidos, COALESCE(sum(v.total), 0) AS ingreso
              FROM public.ventas v
             WHERE v.fecha_venta >= v_ant_desde AND v.fecha_venta < v_ant_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY tramo
          ) s;

        v_resultado := v_resultado || jsonb_build_object('anterior', v_arreglo);

    -- --------------------------------------------------------
    -- 3. Top productos y peores por margen
    -- --------------------------------------------------------
    ELSIF p_widget = 'productos' THEN
        SELECT COALESCE((
            SELECT jsonb_agg(to_jsonb(t) ORDER BY t.ingreso DESC)
              FROM (
                SELECT p.nombre_producto AS producto,
                       sum(dv.cantidad) AS cantidad,
                       round(sum(COALESCE(dv.total, 0)), 2) AS ingreso,
                       round(sum(COALESCE(dv.total, 0) - COALESCE(dv.costo_unitario, 0) * dv.cantidad), 2) AS margen
                  FROM public.detalle_venta dv
                  JOIN public.ventas v ON v.id_venta = dv.id_venta
                  JOIN public.productos p ON p.id_producto = dv.id_producto
                 WHERE dv.fecha_eliminacion IS NULL
                   AND v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
                   AND v.fecha_eliminacion IS NULL
                   AND v.estado_pedido = ANY(v_estados)
                   AND (p_usuario IS NULL OR v.creado_por = p_usuario)
                 GROUP BY p.nombre_producto
                 ORDER BY ingreso DESC
                 LIMIT 10
              ) t
        ), '[]'::jsonb) INTO v_arreglo;

        v_resultado := jsonb_build_object('top', v_arreglo);

        SELECT COALESCE((
            SELECT jsonb_agg(to_jsonb(t) ORDER BY t.margen ASC)
              FROM (
                SELECT p.nombre_producto AS producto,
                       sum(dv.cantidad) AS cantidad,
                       round(sum(COALESCE(dv.total, 0)), 2) AS ingreso,
                       round(sum(COALESCE(dv.total, 0) - COALESCE(dv.costo_unitario, 0) * dv.cantidad), 2) AS margen
                  FROM public.detalle_venta dv
                  JOIN public.ventas v ON v.id_venta = dv.id_venta
                  JOIN public.productos p ON p.id_producto = dv.id_producto
                 WHERE dv.fecha_eliminacion IS NULL
                   AND v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
                   AND v.fecha_eliminacion IS NULL
                   AND v.estado_pedido = ANY(v_estados)
                   AND (p_usuario IS NULL OR v.creado_por = p_usuario)
                 GROUP BY p.nombre_producto
                 ORDER BY margen ASC
                 LIMIT 10
              ) t
        ), '[]'::jsonb) INTO v_arreglo;

        v_resultado := v_resultado || jsonb_build_object('peores', v_arreglo);

    -- --------------------------------------------------------
    -- 4. Distribucion: tipo de servicio
    -- --------------------------------------------------------
    ELSIF p_widget = 'servicios' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'valor', s.valor, 'pedidos', s.pedidos, 'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.ingreso DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT v.tipo_servicio AS valor, count(*) AS pedidos, COALESCE(sum(v.total), 0) AS ingreso
              FROM public.ventas v
             WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY v.tipo_servicio
          ) s;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 5. Distribucion: forma de pago (pagos confirmados)
    -- --------------------------------------------------------
    ELSIF p_widget = 'pagos' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'valor', s.valor, 'pagos', s.pedidos, 'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.ingreso DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT pv.forma_pago AS valor, count(*) AS pedidos, COALESCE(sum(pv.valor), 0) AS ingreso
              FROM public.pagos_venta pv
              JOIN public.ventas v ON v.id_venta = pv.id_venta
             WHERE pv.fecha_pago >= v_desde AND pv.fecha_pago < v_hasta
               AND pv.estado = 'CONFIRMADO'
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY pv.forma_pago
          ) s;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 6. Distribucion: categoria del producto vendido
    -- --------------------------------------------------------
    ELSIF p_widget = 'categorias' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'valor', s.valor, 'cantidad', s.pedidos, 'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.ingreso DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT COALESCE(c.nombre, 'Sin categoria') AS valor,
                   sum(dv.cantidad) AS pedidos,
                   COALESCE(sum(dv.total), 0) AS ingreso
              FROM public.detalle_venta dv
              JOIN public.ventas v ON v.id_venta = dv.id_venta
              LEFT JOIN public.productos p ON p.id_producto = dv.id_producto
              LEFT JOIN public.categorias c ON c.id_categoria = p.id_categoria
             WHERE dv.fecha_eliminacion IS NULL
               AND v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY COALESCE(c.nombre, 'Sin categoria')
          ) s;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 7. Distribucion: cajero que registro la venta
    -- --------------------------------------------------------
    ELSIF p_widget = 'cajeros' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'valor', s.valor, 'pedidos', s.pedidos, 'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.ingreso DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT COALESCE(NULLIF(trim(u.nombre || ' ' || COALESCE(u.apellido, '')), ''), 'Sin cajero') AS valor,
                   count(*) AS pedidos, COALESCE(sum(v.total), 0) AS ingreso
              FROM public.ventas v
              LEFT JOIN public.usuarios u ON u.id_usuario = v.creado_por
             WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY COALESCE(NULLIF(trim(u.nombre || ' ' || COALESCE(u.apellido, '')), ''), 'Sin cajero')
          ) s;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 8. Mapa de calor dia de semana x hora (hora de Bogota)
    -- --------------------------------------------------------
    ELSIF p_widget = 'heatmap' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'dia', s.dia, 'hora', s.hora, 'pedidos', s.pedidos,
                    'ingreso', round(s.ingreso, 2)
                ) ORDER BY s.dia, s.hora), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT extract(isodow FROM v.fecha_venta AT TIME ZONE 'America/Bogota')::int AS dia,
                   extract(hour FROM v.fecha_venta AT TIME ZONE 'America/Bogota')::int AS hora,
                   count(*) AS pedidos, COALESCE(sum(v.total), 0) AS ingreso
              FROM public.ventas v
             WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             GROUP BY dia, hora
          ) s;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 9. Inventario valorizado, minimos, vencimientos y mermas
    -- --------------------------------------------------------
    ELSIF p_widget = 'inventario' THEN
        SELECT COALESCE(sum(COALESCE(a.stock_actual, 0) * COALESCE(a.costo_promedio, 0)), 0)
          INTO v_num
          FROM public.articulos a
         WHERE a.fecha_eliminacion IS NULL;

        v_resultado := jsonb_build_object('valor_total', round(v_num, 2));

        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'articulo', s.nombre, 'stock', s.stock, 'minimo', s.minimo
                ) ORDER BY s.stock - s.minimo), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT a.nombre_articulo AS nombre, a.stock_actual AS stock, a.stock_minimo AS minimo
              FROM public.articulos a
             WHERE a.fecha_eliminacion IS NULL
               AND COALESCE(a.stock_minimo, 0) > 0
               AND COALESCE(a.stock_actual, 0) < a.stock_minimo
             ORDER BY a.stock_actual - a.stock_minimo
             LIMIT 20
          ) s;
        v_resultado := v_resultado || jsonb_build_object('bajo_minimo', v_arreglo);

        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'articulo', s.nombre, 'lote', s.numero_lote,
                    'vencimiento', s.vencimiento, 'disponible', s.disponible
                ) ORDER BY s.vencimiento), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT a.nombre_articulo AS nombre, l.numero_lote, l.fecha_vencimiento AS vencimiento,
                   l.cantidad_disponible AS disponible
              FROM public.lotes l
              JOIN public.articulos a ON a.id_articulo = l.id_articulo
             WHERE l.fecha_eliminacion IS NULL
               AND l.fecha_vencimiento BETWEEN v_hoy AND (v_hoy + 30)
               AND COALESCE(l.cantidad_disponible, 0) > 0
             ORDER BY l.fecha_vencimiento
             LIMIT 20
          ) s;
        v_resultado := v_resultado || jsonb_build_object('lotes_por_vencer', v_arreglo);

        SELECT count(*), COALESCE(sum(mi.cantidad * COALESCE(mi.costo_unitario, 0)), 0)
          INTO v_pedidos, v_num
          FROM public.movimientos_inventario mi
         WHERE mi.tipo_movimiento = 'MERMA'
           AND mi.fecha_movimiento >= v_desde AND mi.fecha_movimiento < v_hasta;

        v_resultado := v_resultado || jsonb_build_object(
            'mermas', jsonb_build_object('movimientos', v_pedidos, 'costo', round(v_num, 2))
        );

    -- --------------------------------------------------------
    -- 10. Compras: gasto por proveedor y evolucion diaria
    -- --------------------------------------------------------
    ELSIF p_widget = 'compras' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'proveedor', s.proveedor, 'compras', s.compras, 'gasto', round(s.gasto, 2)
                ) ORDER BY s.gasto DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT COALESCE(pr.nombre_proveedor, 'Sin proveedor') AS proveedor,
                   count(*) AS compras,
                   COALESCE(sum(COALESCE(c.total, c.subtotal - c.descuento + c.impuesto)), 0) AS gasto
              FROM public.compras c
              LEFT JOIN public.proveedores pr ON pr.id_proveedor = c.id_proveedor
             WHERE c.fecha_compra >= v_desde AND c.fecha_compra < v_hasta
               AND c.fecha_eliminacion IS NULL
               AND c.estado <> 'CANCELADA'
             GROUP BY COALESCE(pr.nombre_proveedor, 'Sin proveedor')
          ) s;
        v_resultado := jsonb_build_object('por_proveedor', v_arreglo);

        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'periodo', to_char(s.tramo, 'YYYY-MM-DD'), 'gasto', round(s.gasto, 2)
                ) ORDER BY s.tramo), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT date_trunc('day', c.fecha_compra AT TIME ZONE 'America/Bogota') AS tramo,
                   COALESCE(sum(COALESCE(c.total, c.subtotal - c.descuento + c.impuesto)), 0) AS gasto
              FROM public.compras c
             WHERE c.fecha_compra >= v_desde AND c.fecha_compra < v_hasta
               AND c.fecha_eliminacion IS NULL
               AND c.estado <> 'CANCELADA'
             GROUP BY tramo
          ) s;
        v_resultado := v_resultado || jsonb_build_object('por_periodo', v_arreglo);

    -- --------------------------------------------------------
    -- 11. Evolucion de costos de los 10 insumos mas usados
    -- --------------------------------------------------------
    ELSIF p_widget = 'costos' THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.cantidad_actual DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT a.nombre_articulo AS articulo,
                   sum(CASE WHEN c.fecha_compra >= v_desde AND c.fecha_compra < v_hasta
                            THEN dc.cantidad ELSE 0 END) AS cantidad_actual,
                   round(avg(CASE WHEN c.fecha_compra >= v_desde AND c.fecha_compra < v_hasta
                                  THEN dc.precio_unitario END), 2) AS precio_actual,
                   round(avg(CASE WHEN c.fecha_compra >= v_ant_desde AND c.fecha_compra < v_ant_hasta
                                  THEN dc.precio_unitario END), 2) AS precio_anterior
              FROM public.detalle_compra dc
              JOIN public.compras c ON c.id_compra = dc.id_compra
              JOIN public.articulos a ON a.id_articulo = dc.id_articulo
             WHERE dc.fecha_eliminacion IS NULL
               AND c.fecha_eliminacion IS NULL
               AND c.estado <> 'CANCELADA'
               AND (c.fecha_compra >= v_desde AND c.fecha_compra < v_hasta
                    OR c.fecha_compra >= v_ant_desde AND c.fecha_compra < v_ant_hasta)
             GROUP BY a.id_articulo, a.nombre_articulo
             ORDER BY cantidad_actual DESC
             LIMIT 10
          ) t;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 12. Caja: turnos del periodo, diferencias y efectivo
    -- --------------------------------------------------------
    ELSIF p_widget = 'caja' THEN
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
                    'id_turno', s.id_turno, 'caja', s.caja, 'cajero', s.cajero,
                    'apertura', s.apertura, 'cierre', s.cierre,
                    'saldo_inicial', s.saldo_inicial, 'saldo_esperado', s.saldo_esperado,
                    'saldo_contado', s.saldo_contado, 'diferencia', s.diferencia,
                    'estado', s.estado
                ) ORDER BY s.apertura DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT t.id_turno, c.nombre AS caja,
                   COALESCE(NULLIF(trim(u.nombre || ' ' || COALESCE(u.apellido, '')), ''), 'Sin cajero') AS cajero,
                   to_char(t.fecha_apertura AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS apertura,
                   to_char(t.fecha_cierre AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS cierre,
                   t.saldo_inicial, t.saldo_esperado, t.saldo_contado, t.diferencia, t.estado
              FROM public.turnos_caja t
              LEFT JOIN public.cajas c ON c.id_caja = t.id_caja
              LEFT JOIN public.usuarios u ON u.id_usuario = t.id_usuario
             WHERE t.fecha_apertura >= v_desde AND t.fecha_apertura < v_hasta
               AND t.fecha_eliminacion IS NULL
               AND (p_usuario IS NULL OR t.id_usuario = p_usuario)
             ORDER BY t.fecha_apertura DESC
          ) s;
        v_resultado := jsonb_build_object('turnos', v_arreglo);

        SELECT COALESCE(sum(COALESCE(t.diferencia, 0)), 0),
               count(*) FILTER (WHERE t.estado = 'ABIERTO')
          INTO v_num, v_pedidos
          FROM public.turnos_caja t
         WHERE t.fecha_apertura >= v_desde AND t.fecha_apertura < v_hasta
           AND t.fecha_eliminacion IS NULL
           AND (p_usuario IS NULL OR t.id_usuario = p_usuario);

        v_resultado := v_resultado || jsonb_build_object(
            'diferencia_total', round(v_num, 2), 'turnos_abiertos', v_pedidos
        );

        SELECT COALESCE(sum(pv.valor), 0)
          INTO v_num
          FROM public.pagos_venta pv
         WHERE pv.forma_pago = 'EFECTIVO'
           AND pv.estado = 'CONFIRMADO'
           AND pv.fecha_pago >= v_desde AND pv.fecha_pago < v_hasta
           AND (p_usuario IS NULL OR pv.id_turno IN (
                SELECT t.id_turno FROM public.turnos_caja t
                 WHERE t.id_usuario = p_usuario AND t.fecha_eliminacion IS NULL
           ));
        v_resultado := v_resultado || jsonb_build_object('efectivo_esperado', round(v_num, 2));

    -- --------------------------------------------------------
    -- 13. Rentabilidad por producto (precio vs costo de receta)
    -- --------------------------------------------------------
    ELSIF p_widget = 'rentabilidad' THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.margen_unitario ASC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT p.nombre_producto AS producto,
                   round(COALESCE(p.precio_venta, 0), 2) AS precio,
                   round(COALESCE(p.costo_preparacion, 0), 2) AS costo_receta,
                   round(COALESCE(p.precio_venta, 0) - COALESCE(p.costo_preparacion, 0), 2) AS margen_unitario,
                   CASE WHEN COALESCE(p.precio_venta, 0) > 0
                        THEN round((COALESCE(p.precio_venta, 0) - COALESCE(p.costo_preparacion, 0))
                                   * 100 / p.precio_venta, 2)
                        ELSE 0 END AS margen_porcentaje,
                   COALESCE(sum(dv.cantidad), 0) AS unidades_vendidas,
                   round(COALESCE(sum(COALESCE(dv.total, 0)
                         - COALESCE(dv.costo_unitario, 0) * dv.cantidad), 0), 2) AS margen_real
              FROM public.productos p
              LEFT JOIN public.detalle_venta dv ON dv.id_producto = p.id_producto
                   AND dv.fecha_eliminacion IS NULL
              LEFT JOIN public.ventas v ON v.id_venta = dv.id_venta
                   AND v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
                   AND v.fecha_eliminacion IS NULL
                   AND v.estado_pedido = ANY(v_estados)
                   AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             WHERE p.fecha_eliminacion IS NULL
               AND COALESCE(p.activo, true)
             GROUP BY p.id_producto, p.nombre_producto, p.precio_venta, p.costo_preparacion
             ORDER BY margen_unitario ASC
             LIMIT 20
          ) t;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    -- --------------------------------------------------------
    -- 14. Ultimas ventas del periodo
    -- --------------------------------------------------------
    ELSIF p_widget = 'ultimas_ventas' THEN
        SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.fecha DESC), '[]'::jsonb)
          INTO v_arreglo
          FROM (
            SELECT v.numero_pedido AS pedido,
                   to_char(v.fecha_venta AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD HH24:MI') AS fecha,
                   COALESCE(cl.nombre_cliente, 'Consumidor final') AS cliente,
                   COALESCE(d.detalle, '') AS productos,
                   round(COALESCE(v.total, 0), 2) AS total,
                   v.estado_pedido AS estado
              FROM public.ventas v
              LEFT JOIN public.clientes cl ON cl.id_cliente = v.id_cliente
              LEFT JOIN (
                SELECT dv.id_venta,
                       string_agg(p.nombre_producto || ' x' || dv.cantidad::text, ', ') AS detalle
                  FROM public.detalle_venta dv
                  JOIN public.productos p ON p.id_producto = dv.id_producto
                 WHERE dv.fecha_eliminacion IS NULL
                 GROUP BY dv.id_venta
              ) d ON d.id_venta = v.id_venta
             WHERE v.fecha_venta >= v_desde AND v.fecha_venta < v_hasta
               AND v.fecha_eliminacion IS NULL
               AND v.estado_pedido = ANY(v_estados)
               AND (p_usuario IS NULL OR v.creado_por = p_usuario)
             ORDER BY v.fecha_venta DESC
             LIMIT 10
          ) t;
        v_resultado := jsonb_build_object('datos', v_arreglo);

    ELSE
        RAISE EXCEPTION USING ERRCODE = '22023',
            MESSAGE = 'INV_DATO|El widget solicitado no existe';
    END IF;

    RETURN v_resultado;
END;
$$;

GRANT EXECUTE ON FUNCTION public.dashboard_widget(
    text, date, date, text, integer, text[]
) TO authenticated;

COMMIT;

-- NOTAS DE IMPLEMENTACION:
-- 1. Ingreso = ventas ENTREGADO por defecto; el Worker puede enviar
--    otros estados con ?estados=... (cancelaciones se reportan aparte).
-- 2. Margen = SUM(total_linea - costo_unitario * cantidad) usando el
--    snapshot de detalle_venta, no el costo actual del producto.
-- 3. Todo se agrupa en SQL: el Worker nunca recibe filas de detalle.
-- 4. Sin transacciones de negocio aqui: esta RPC solo lee datos.
