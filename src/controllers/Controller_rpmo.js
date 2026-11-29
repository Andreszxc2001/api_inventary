//-----------------------------//
//CONTROLADOR RPMO (Rol - Modulo - Opcion - Permiso)
//-----------------------------//
// Equivalente a la asignacion de permisos por cargo
// de casacloset (CARGO_MODULO_OPCION_PERMISO)
//-----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Rpmo } from "../models/Model_rpmo.js";

export const Controller_rpmo =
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

            const requerido = permisoRequerido("rpmo", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Rpmo(env, metadata.access_token ?? null);
            const actorId = metadata.usuario?.id_usuario ?? metadata.auth_user?.id ?? null;

            switch (action)
            {
                case "crear":
                case "insertar":
                case "asignar":
                {
                    const idRol = entrada.id_rol || entrada.rol;
                    let asignaciones = entrada.asignaciones || entrada.rpmos || entrada.permisos;

                    if (!idRol)
                    {
                        throw new ValidationError("El campo id_rol es obligatorio");
                    }

                    //Compatibilidad con el formulario legacy: cuatro campos sueltos
                    if (!asignaciones && (entrada.id_modulo || entrada.id_opcion || entrada.id_permiso))
                    {
                        asignaciones = [{
                            id_modulo: entrada.id_modulo,
                            id_opcion: entrada.id_opcion,
                            id_permiso: entrada.id_permiso
                        }];
                    }

                    if (!Array.isArray(asignaciones))
                    {
                        throw new ValidationError("El campo asignaciones debe ser un array");
                    }

                    //Array vacio es valido: revoca todas las asignaciones del rol.

                    for (const asig of asignaciones)
                    {
                        if (!asig.id_modulo || !asig.id_opcion || !asig.id_permiso)
                        {
                            throw new ValidationError(
                                "Cada asignacion requiere id_modulo, id_opcion e id_permiso"
                            );
                        }
                    }

                    const resultado = await modelo.asignarArol(idRol, asignaciones, actorId);

                    if (!resultado)
                    {
                        throw new ValidationError("Error al asignar permisos al rol");
                    }

                    return ok(200, "Permisos asignados correctamente");
                }

                case "eliminarRol":
                case "eliminar":
                {
                    const idRol = entrada.id_rol || entrada.rol;

                    if (!idRol)
                    {
                        throw new ValidationError("El campo id_rol es obligatorio");
                    }

                    const resultado = await modelo.eliminarPermisosRol(idRol, actorId);

                    if (!resultado)
                    {
                        throw new ValidationError("Error al eliminar los permisos del rol");
                    }

                    return ok(200, "Permisos del rol eliminados");
                }

                case "eliminarUno":
                {
                    const fila = {
                        id_rol: entrada.id_rol,
                        id_modulo: entrada.id_modulo,
                        id_opcion: entrada.id_opcion,
                        id_permiso: entrada.id_permiso
                    };

                    if (!fila.id_rol || !fila.id_modulo || !fila.id_opcion || !fila.id_permiso)
                    {
                        throw new ValidationError(
                            "Se requieren id_rol, id_modulo, id_opcion e id_permiso"
                        );
                    }

                    const resultado = await modelo.eliminarUno(fila, actorId);

                    if (!resultado)
                    {
                        throw new ValidationError("Error al eliminar la asignacion");
                    }

                    return ok(200, "Asignacion eliminada");
                }

                case "buscar":
                {
                    const idRol = entrada.id_rol || entrada.rol || entrada.termino;

                    if (!idRol)
                    {
                        throw new ValidationError("El campo id_rol es obligatorio");
                    }

                    const data = await modelo.obtenerPorRol(idRol);

                    return ok(200, "Consulta realizada", data);
                }

                case "obtener":
                default:
                {
                    const data = await modelo.consultar();

                    return ok(200, "Consulta realizada", data);
                }
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};