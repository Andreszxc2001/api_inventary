//----------------------------//
// CONTROLADOR MESAS
//----------------------------//
// CRUD via crearControlador + acciones propias:
// ocupar, liberar, reservar, mapa y cambiar_mesa.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { crearControlador } from "./base.js";
import { obtenerActor, clonarRequest } from "../functions/entrada.js";
import { Mesa } from "../models/Model_mesas.js";

const Crud = crearControlador({
    entidad: "mesas",
    Modelo: Mesa,
    idCampo: "id_mesa",
    nombreSingular: "mesa",
    camposInsertar: ["nombre", "capacidad", "estado", "activo"],
    camposActualizar: ["nombre", "capacidad", "estado", "activo", "id_mesa"],
    obligatorios: ["nombre"],
    obligatoriosActualizar: [],
    conClave: true,
    campoClave: "nombre",
    filtrosObtener: ["id_mesa", "estado", "activo"]
});

export const Controller_mesas =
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

            const requerido = permisoRequerido("mesas", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Mesa(env, metadata.access_token ?? null);
            const actorId = obtenerActor(metadata);

            switch (action)
            {
                case "ocupar":
                    return await cambiarEstado(entrada, modelo, actorId, "OCUPADA");

                case "liberar":
                    return await cambiarEstado(entrada, modelo, actorId, "DISPONIBLE");

                case "reservar":
                    return await cambiarEstado(entrada, modelo, actorId, "RESERVADA");

                case "mapa":
                    return ok(200, "Mapa de mesas consultado", await modelo.mapa());

                case "cambiar_mesa":
                    return await cambiarMesa(entrada, modelo, actorId);

                default:
                    return await Crud.process(clonarRequest(request, entrada), env, context, metadata);
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


async function cambiarEstado(entrada, modelo, actorId, estado)
{
    const id_mesa = idValido(entrada.id_mesa, "id_mesa");
    const mesa = await modelo.cambiarEstado(id_mesa, estado, actorId);

    return ok(200, `Mesa ${estado.toLowerCase()} correctamente`, mesa);
}


async function cambiarMesa(entrada, modelo, actorId)
{
    const id_venta = idValido(entrada.id_venta, "id_venta");
    const id_mesa = idValido(entrada.id_mesa, "id_mesa");
    const resultado = await modelo.moverVenta(id_venta, id_mesa, actorId);

    return ok(200, "Venta movida de mesa correctamente", resultado);
}


function idValido(valor, campo)
{
    const id = Number(valor);

    if (!Number.isInteger(id) || id <= 0)
    {
        throw new ValidationError(`El campo ${campo} es obligatorio`);
    }

    return id;
}
