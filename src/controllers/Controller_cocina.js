//----------------------------//
// CONTROLADOR COCINA
//----------------------------//
// GET /api/cocina -> pedidos activos (?desde=<timestamp> opcional)
// POST /api/cocina { action: cambiar_estado } -> avance validado.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { obtenerActor } from "../functions/entrada.js";
import { esAdministrador } from "../functions/credenciales.js";
import { Cocina } from "../models/Model_cocina.js";

const ESTADOS = ["CONFIRMADO", "PREPARANDO", "LISTO", "ENTREGADO"];

export const Controller_cocina =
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

            const requerido = permisoRequerido("cocina", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Cocina(env, metadata.access_token ?? null);
            const actorId = obtenerActor(metadata);

            switch (action)
            {
                case "cambiar_estado":
                    return await cambiarEstado(entrada, modelo, actorId, metadata);

                case "obtener":
                case "listar":
                    return ok(200, "Pedidos de cocina consultados", await modelo.obtener(entrada.desde));

                default:
                    throw new ValidationError("Accion no valida para cocina");
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


async function cambiarEstado(entrada, modelo, actorId, metadata)
{
    const id_venta = Number(entrada.id_venta);

    if (!Number.isInteger(id_venta) || id_venta <= 0)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const estado = String(entrada.estado || "").toUpperCase();

    if (!ESTADOS.includes(estado))
    {
        throw new ValidationError(`El estado debe ser una de: ${ESTADOS.join(", ")}`);
    }

    const pedido = await modelo.cambiarEstado(
        id_venta,
        estado,
        actorId,
        esAdministrador(metadata.usuario)
    );

    return ok(200, "Estado del pedido actualizado", pedido);
}
