//------------------------------
// MODEL COCINA
//------------------------------
// Consulta ligera de pedidos en cocina y cambios de estado
// con transiciones validadas por la funcion SQL.
//------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

const ESTADOS_COCINA = ["CONFIRMADO", "PREPARANDO", "LISTO"];
const SELECT_COCINA =
    "id_venta,id_mesa,numero_pedido,tipo_servicio,estado_pedido,observaciones,total,fecha_venta,fecha_actualizacion," +
    "mesas(nombre),detalle_venta(id_producto,cantidad,observaciones,productos(nombre_producto))";
const SELECT_PLANO =
    "id_venta,id_mesa,numero_pedido,tipo_servicio,estado_pedido,observaciones,total,fecha_venta,fecha_actualizacion";
const CODIGOS_RPC = ["23514", "23505", "P0002", "42501"];

export class Cocina
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Pedidos activos (mas antiguos primero)
    //------------------------------
    async obtener(desde = null)
    {
        const fechaDesde = this.normalizarDesde(desde);

        let respuesta = await this.consultar(SELECT_COCINA, fechaDesde);

        if (respuesta.error)
        {
            // Si no hay relaciones embebidas disponibles, al menos el tablero
            // sigue funcionando con la cabecera del pedido.
            respuesta = await this.consultar(SELECT_PLANO, fechaDesde);
        }

        if (respuesta.error)
        {
            throw new ValidationError("No se pudo consultar la cocina");
        }

        return (respuesta.data || []).map(normalizarPedido);
    }

    //------------------------------
    // Avanzar estado (RPC atomica)
    //------------------------------
    async cambiarEstado(id_venta, estado, actorId, forzar = false)
    {
        const { data, error } = await this.db.rpc("cambiar_estado_cocina", {
            p_id_venta: Number(id_venta),
            p_estado: estado,
            p_actor: actorId ?? null,
            p_forzar: forzar === true
        });

        if (error)
        {
            if (CODIGOS_RPC.includes(error.code) && error.message)
            {
                throw new ValidationError(error.message);
            }

            throw new ValidationError("No se pudo cambiar el estado del pedido");
        }

        return normalizarPedido(data || {});
    }

    //------------------------------
    // Helpers
    //------------------------------
    consultar(columnas, fechaDesde)
    {
        let consulta = this.db.db
            .from("ventas")
            .select(columnas)
            .in("estado_pedido", ESTADOS_COCINA)
            .is("fecha_eliminacion", null);

        if (fechaDesde)
        {
            consulta = consulta.or(
                `fecha_actualizacion.gte.${fechaDesde},fecha_venta.gte.${fechaDesde}`
            );
        }

        return consulta
            .order("fecha_venta", { ascending: true })
            .limit(100);
    }

    normalizarDesde(desde)
    {
        if (desde === undefined || desde === null || desde === "") return null;

        const fecha = Date.parse(String(desde));

        if (!Number.isFinite(fecha))
        {
            throw new ValidationError("El filtro desde debe ser una fecha valida");
        }

        return new Date(fecha).toISOString();
    }
}

//------------------------------------//
// Normalizar pedido para el front
//------------------------------------//
function normalizarPedido(fila)
{
    const inicio = Date.parse(fila.fecha_venta);

    return {
        id_venta: fila.id_venta,
        id_mesa: fila.id_mesa ?? null,
        numero_pedido: fila.numero_pedido ?? null,
        tipo_servicio: fila.tipo_servicio ?? "MOSTRADOR",
        estado_pedido: fila.estado_pedido ?? null,
        observaciones: fila.observaciones ?? null,
        total: fila.total ?? 0,
        fecha_venta: fila.fecha_venta ?? null,
        fecha_actualizacion: fila.fecha_actualizacion ?? null,
        mesa: fila.mesas?.nombre ?? null,
        items: (fila.detalle_venta || []).map((linea) => ({
            id_producto: linea.id_producto ?? null,
            nombre: linea.productos?.nombre_producto ?? "Producto",
            cantidad: Number(linea.cantidad) || 0,
            observaciones: linea.observaciones ?? null
        })),
        minutos_espera: Number.isFinite(inicio)
            ? Math.max(0, Math.floor((Date.now() - inicio) / 60000))
            : 0
    };
}
