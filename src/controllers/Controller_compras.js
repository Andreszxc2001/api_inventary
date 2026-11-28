//----------------------------//
// CONTROLADOR COMPRAS
//----------------------------//
// CRUD de compras, recepcion (lotes + stock)
// y cancelacion.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Compra } from "../models/Model_compras.js";
import { obtenerActor } from "../functions/entrada.js";

export const Controller_compras =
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

            const requerido = permisoRequerido("compras", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Compra(env, metadata.access_token ?? null);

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

                case "recibir":
                    return await recibir(entrada, modelo, actorId);

                case "cancelar":
                    return await cancelar(entrada, modelo, actorId);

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

    if (!entrada.id_proveedor)
    {
        throw new ValidationError("El campo id_proveedor es obligatorio");
    }

    if (!Array.isArray(entrada.detalles) || entrada.detalles.length === 0)
    {
        throw new ValidationError("Debes enviar al menos un detalle para la compra");
    }

    const id = await modelo.insertar(entrada, entrada.detalles, actorId);

    if (!id)
    {
        throw new ValidationError("Error al crear la compra");
    }

    return ok(201, "Compra creada correctamente", { id_compra: id });
}


async function editar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const id = await modelo.actualizar(entrada, entrada.detalles, actorId);

    return ok(200, "Compra actualizada correctamente", { id_compra: id });
}


async function eliminar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const id = entrada.id_compra || entrada.id;

    if (!id)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const eliminado = await modelo.eliminar(id, actorId);

    if (!eliminado)
    {
        throw new ValidationError("Error al eliminar la compra");
    }

    return ok(200, "Compra eliminada correctamente");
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


async function recibir(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const lotes = entrada.lotes && typeof entrada.lotes === "object" ? entrada.lotes : {};
    const compra = await modelo.recibir(entrada.id_compra, actorId, lotes);

    return ok(200, "Compra recibida correctamente", compra);
}


async function cancelar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const id = await modelo.cancelar(entrada.id_compra, actorId, entrada.motivo ?? null);

    return ok(200, "Compra cancelada correctamente", { id_compra: id });
}


async function obtener(entrada, modelo)
{
    if (entrada.id_compra)
    {
        const compra = await modelo.obtenerPorId(entrada.id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        return ok(200, "Consulta realizada", compra);
    }

    const filtros = {};

    for (const campo of ["id_proveedor", "estado", "numero_factura"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const data = await modelo.obtener(filtros);

    return ok(200, "Consulta realizada", data);
}
