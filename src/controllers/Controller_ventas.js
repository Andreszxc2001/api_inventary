//----------------------------//
// CONTROLADOR VENTAS
//----------------------------//
// Creacion de ventas, confirmacion (aplica inventario),
// cancelacion (revierte inventario) y pagos.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Venta } from "../models/Model_ventas.js";
import { obtenerActor } from "../functions/entrada.js";

export const Controller_ventas =
{
    async process(request, env, context, metadata)
    {
        try
        {
            const method = request.method.toUpperCase();
            const body = method === "GET" ? {} : await leerBody(request);
            const query = leerQuery(request);
            const entrada = { ...body, ...query };
            const action = entrada.action || "obtener";
            const actorId = obtenerActor(metadata);

            const requerido = permisoRequerido("ventas", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Venta(env, metadata.access_token ?? null);

            switch (action)
            {
                case "crear":
                case "insertar":
                    return await crear(entrada, modelo, actorId);

                case "editar":
                case "actualizar":
                    return await editar(entrada, modelo, actorId);

                case "eliminar":
                    return await eliminar(entrada, modelo, actorId);

                case "buscar":
                    return await buscar(entrada, modelo);

                case "confirmar":
                    return await confirmar(entrada, modelo, actorId);

                case "cancelar":
                    return await cancelar(entrada, modelo, actorId);

                case "pago_crear":
                case "pago_insertar":
                    return await crearPago(entrada, modelo, actorId);

                case "pago_obtener":
                case "pago_listar":
                    return await obtenerPagos(entrada, modelo);

                case "obtener":
                case "listar":
                default:
                    return await obtener(entrada, modelo);
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


async function crear(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!Array.isArray(entrada.detalles) || entrada.detalles.length === 0)
    {
        throw new ValidationError("Debes enviar al menos un detalle para la venta");
    }

    const confirmar = entrada.confirmar === true
        || entrada.aplicar_inventario === true
        || entrada.estado_pedido === "CONFIRMADO";

    const id = await modelo.insertar(entrada, entrada.detalles, entrada.pagos, actorId, false);

    if (!id)
    {
        throw new ValidationError("Error al crear la venta");
    }

    if (!confirmar)
    {
        return ok(201, "Venta creada correctamente", { id_venta: id, confirmada: false });
    }

    try
    {
        await modelo.confirmar(id, actorId);
        return ok(201, "Venta creada y confirmada correctamente", { id_venta: id, confirmada: true });
    }
    catch (error)
    {
        return ok(201, "Venta creada, pero el inventario no pudo aplicarse", {
            id_venta: id,
            confirmada: false,
            advertencia: error.message
        });
    }
}


async function editar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const id = await modelo.actualizar(entrada, entrada.detalles, actorId);

    return ok(200, "Venta actualizada correctamente", { id_venta: id });
}


async function eliminar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const id = entrada.id_venta || entrada.id;

    if (!id)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const eliminado = await modelo.eliminar(id, actorId);

    if (!eliminado)
    {
        throw new ValidationError("Error al eliminar la venta");
    }

    return ok(200, "Venta eliminada correctamente");
}


async function buscar(entrada, modelo)
{
    const termino = entrada.termino || entrada.search || "";

    if (!termino)
    {
        throw new ValidationError("El campo termino es obligatorio");
    }

    const data = await modelo.buscar(termino);

    return ok(200, "Busqueda realizada", data);
}


async function confirmar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const resultado = await modelo.confirmar(entrada.id_venta, actorId);

    return ok(200, "Venta confirmada e inventario aplicado", resultado);
}


async function cancelar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const id = await modelo.cancelar(entrada.id_venta, actorId, entrada.motivo ?? null);

    return ok(200, "Venta cancelada correctamente", { id_venta: id });
}


async function crearPago(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const pago = entrada.pago && typeof entrada.pago === "object"
        ? entrada.pago
        : {
            forma_pago: entrada.forma_pago,
            valor: entrada.valor,
            referencia: entrada.referencia,
            id_turno: entrada.id_turno
        };

    const data = await modelo.insertarPago(entrada.id_venta, pago, actorId);

    return ok(201, "Pago registrado correctamente", data);
}


async function obtenerPagos(entrada, modelo)
{
    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const data = await modelo.obtenerPagos(entrada.id_venta);

    return ok(200, "Consulta realizada", data);
}


async function obtener(entrada, modelo)
{
    if (entrada.id_venta)
    {
        const venta = await modelo.obtenerPorId(entrada.id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        return ok(200, "Consulta realizada", venta);
    }

    const filtros = {};

    for (const campo of ["id_cliente", "estado_pedido", "tipo_servicio", "forma_pago"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const data = await modelo.obtener(filtros);

    return ok(200, "Consulta realizada", data);
}
