//-----------------------------//
//CONTROLADOR ACCESOS (matriz de permisos)
//-----------------------------//
// Crea roles, sirve el catalogo comun y guarda la matriz
// rol -> modulo -> opcion -> ver/crear/editar/borrar.
// Cada accion exige su propio permiso de settings.manage_access.
//-----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido, CATALOGO_PERMISOS } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Accesos } from "../models/Model_accesos.js";
import { Rol } from "../models/Model_roles.js";

//------------------------------------//
//Validar un id entero positivo
//------------------------------------//
function idValido(valor)
{
    if (valor === undefined || valor === null || valor === "")
    {
        return null;
    }

    const texto = String(valor).trim();

    if (!/^\d+$/.test(texto))
    {
        return null;
    }

    const numero = Number(texto);
    return numero > 0 ? numero : null;
}

export const Controller_accesos =
{
    async process(request, env, context, metadata)
    {
        try
        {
            const method = request.method.toUpperCase();
            const body = method === "GET" ? {} : await leerBody(request);
            const query = leerQuery(request);
            const entrada = { ...body, ...query };

            const action = entrada.action || "catalogo";

            //Guard de permiso por accion: catalogo=read, crear_rol=create,
            //guardar/sincronizar=update. 403 antes de tocar la BD.
            const requerido = permisoRequerido("accesos", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Accesos(env, metadata.access_token ?? null);
            const actorId = metadata.usuario?.id_usuario ?? null;

            switch (action)
            {
                case "crear_rol":
                {
                    const nombre = typeof entrada.nombre_rol === "string" ? entrada.nombre_rol.trim() : "";

                    if (!nombre)
                    {
                        throw new ValidationError("El campo nombre_rol es obligatorio");
                    }

                    if (nombre.length > 100)
                    {
                        throw new ValidationError("El nombre del rol no puede superar 100 caracteres");
                    }

                    const actuales = await modelo.catalogo();
                    const repetido = actuales.roles.some(r =>
                        String(r.nombre_rol).trim().toLowerCase() === nombre.toLowerCase()
                    );

                    if (repetido)
                    {
                        throw new ValidationError("Ya existe un rol con ese nombre");
                    }

                    const rol = new Rol(env, metadata.access_token ?? null);
                    const idRol = await rol.insertar({
                        nombre_rol: nombre,
                        descripcion: typeof entrada.descripcion === "string" ? entrada.descripcion.trim() : null,
                        creado_por: actorId
                    });

                    if (!idRol)
                    {
                        throw new ValidationError("No se pudo crear el rol");
                    }

                    return ok(201, "Rol creado correctamente", { id_rol: idRol });
                }

                case "guardar":
                {
                    const idRol = idValido(entrada.id_rol);

                    if (!idRol)
                    {
                        throw new ValidationError("El campo id_rol es obligatorio");
                    }

                    const lista = entrada.asignaciones;

                    if (!Array.isArray(lista))
                    {
                        throw new ValidationError("El campo asignaciones debe ser un array");
                    }

                    const vistos = new Set();
                    const asignaciones = [];

                    for (const fila of lista)
                    {
                        const idModulo = idValido(fila?.id_modulo);
                        const idOpcion = idValido(fila?.id_opcion);
                        const idPermiso = idValido(fila?.id_permiso);

                        if (!idModulo || !idOpcion || !idPermiso)
                        {
                            throw new ValidationError(
                                "Cada asignacion requiere id_modulo, id_opcion e id_permiso validos"
                            );
                        }

                        const clave = `${idRol}:${idModulo}:${idOpcion}:${idPermiso}`;

                        if (vistos.has(clave))
                        {
                            continue;
                        }

                        vistos.add(clave);
                        asignaciones.push({
                            id_modulo: idModulo,
                            id_opcion: idOpcion,
                            id_permiso: idPermiso
                        });
                    }

                    const actuales = await modelo.catalogo();
                    const idsRoles = new Set(actuales.roles.map(r => r.id_rol));
                    const idsModulos = new Set(actuales.modulos.map(m => m.id_modulo));
                    const idsOpciones = new Set(actuales.opciones.map(o => o.id_opcion));
                    const idsPermisos = new Set(actuales.permisos.map(p => p.id_permiso));

                    if (!idsRoles.has(idRol))
                    {
                        throw new ValidationError("El rol indicado no existe");
                    }

                    for (const fila of asignaciones)
                    {
                        if (!idsModulos.has(fila.id_modulo) || !idsOpciones.has(fila.id_opcion)
                            || !idsPermisos.has(fila.id_permiso))
                        {
                            throw new ValidationError("Hay asignaciones que no existen en el catalogo");
                        }
                    }

                    const total = await modelo.guardarMatriz(idRol, asignaciones, actorId);

                    return ok(200, "Permisos del rol actualizados correctamente", {
                        id_rol: idRol,
                        asignaciones: total ?? asignaciones.length
                    });
                }

                case "sincronizar":
                {
                    //El catalogo se toma del JSON del Worker, nunca del cliente.
                    const resultado = await modelo.sincronizar(CATALOGO_PERMISOS, actorId);

                    return ok(200, "Catalogo sincronizado con Supabase", resultado);
                }

                case "catalogo":
                default:
                {
                    const actuales = await modelo.catalogo();

                    return ok(200, "Catalogo obtenido", {
                        version: CATALOGO_PERMISOS.version,
                        catalogo: CATALOGO_PERMISOS,
                        ...actuales
                    });
                }
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};
