CREATE OR REPLACE FUNCTION public.marcar_venta_pagada(
    p_id_venta bigint,
    p_actor int DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta public.ventas;
    v_pagado numeric(14,2);
BEGIN
    SELECT *
      INTO v_venta
      FROM public.ventas
     WHERE id_venta = p_id_venta
       AND fecha_eliminacion IS NULL
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La venta indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    IF v_venta.estado_pedido = 'CANCELADO' THEN
        RAISE EXCEPTION 'No se puede marcar como pagada una venta cancelada' USING ERRCODE = '23514';
    END IF;

    IF v_venta.estado_pedido = 'ENTREGADO' THEN
        RETURN jsonb_build_object(
            'id_venta', v_venta.id_venta,
            'numero_pedido', v_venta.numero_pedido,
            'estado_pedido', v_venta.estado_pedido,
            'pagado', v_venta.total,
            'ya_pagada', true
        );
    END IF;

    IF v_venta.estado_pedido = 'PENDIENTE' THEN
        RAISE EXCEPTION 'Confirma la venta antes de marcarla como pagada' USING ERRCODE = '23514';
    END IF;

    SELECT COALESCE(SUM(valor), 0)
      INTO v_pagado
      FROM public.pagos_venta
     WHERE id_venta = p_id_venta
       AND estado = 'CONFIRMADO';

    IF v_pagado <> v_venta.total THEN
        RAISE EXCEPTION 'Los pagos suman % y el total de la venta es %', v_pagado, v_venta.total
            USING ERRCODE = '23514';
    END IF;

    UPDATE public.ventas
       SET forma_pago = public.resumen_forma_pago_venta(p_id_venta),
           estado_pedido = 'ENTREGADO',
           fecha_entrega = COALESCE(fecha_entrega, NOW()),
           actualizado_por = COALESCE(p_actor, actualizado_por)
     WHERE id_venta = p_id_venta
    RETURNING * INTO v_venta;

    RETURN jsonb_build_object(
        'id_venta', v_venta.id_venta,
        'numero_pedido', v_venta.numero_pedido,
        'estado_pedido', v_venta.estado_pedido,
        'forma_pago', v_venta.forma_pago,
        'pagado', v_pagado,
        'ya_pagada', false
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.reabrir_venta(
    p_id_venta bigint,
    p_actor int DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_venta public.ventas;
BEGIN
    SELECT *
      INTO v_venta
      FROM public.ventas
     WHERE id_venta = p_id_venta
       AND fecha_eliminacion IS NULL
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La venta indicada no existe' USING ERRCODE = 'P0002';
    END IF;

    IF v_venta.estado_pedido = 'CANCELADO' THEN
        RAISE EXCEPTION 'No se puede reabrir una venta cancelada; crea una nueva venta' USING ERRCODE = '23514';
    END IF;

    IF v_venta.estado_pedido <> 'ENTREGADO' THEN
        RETURN jsonb_build_object(
            'id_venta', v_venta.id_venta,
            'numero_pedido', v_venta.numero_pedido,
            'estado_pedido', v_venta.estado_pedido,
            'ya_abierta', true
        );
    END IF;

    UPDATE public.ventas
       SET estado_pedido = 'CONFIRMADO',
           fecha_entrega = NULL,
           actualizado_por = COALESCE(p_actor, actualizado_por)
     WHERE id_venta = p_id_venta
    RETURNING * INTO v_venta;

    RETURN jsonb_build_object(
        'id_venta', v_venta.id_venta,
        'numero_pedido', v_venta.numero_pedido,
        'estado_pedido', v_venta.estado_pedido,
        'ya_abierta', false
    );
END;
$$;

REVOKE ALL ON FUNCTION public.marcar_venta_pagada(bigint, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reabrir_venta(bigint, integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.marcar_venta_pagada(bigint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_venta_pagada(bigint, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.reabrir_venta(bigint, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reabrir_venta(bigint, integer) TO service_role;
