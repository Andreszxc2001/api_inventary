//====================================================
// SISTEMA: API INVENTARIO
// MODULO: FABRICA DE CONTROLADORES CRUD
//====================================================
// Patron de casacloset: un controlador por entidad,
// una accion por request (crear/editar/eliminar/buscar/obtener)
// y validacion de permiso por CLAVE de la BD.
//====================================================
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";

//------------------------------------//
//Limpiar datos: solo campos permitidos
//------------------------------------//
function limpiarCampos(body, campos)
{
    const datos = {};

    for (const campo of campos)
    {
        if (body[campo] !== undefined)
        {
            datos[campo] = typeof body[campo] === "string" ? body[campo].trim() : body[campo];
        }
    }

    return datos;
}

//------------------------------------//
//Validar campos obligatorios
//------------------------------------//
function validarObligatorios(datos, obligatorios)
{
    for (const campo of obligatorios)
    {
        const valor = datos[campo];

        if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === ""))
        {
            throw new ValidationError(`El campo ${campo} es obligatorio`);
        }
    }
}

//------------------------------------//
//Capitalizar primera letra
//------------------------------------//
function capitalize(str)
{
    return str.charAt(0).toUpperCase() + str.slice(1);
}

//------------------------------------//
//Fabrica de controlador CRUD
//------------------------------------//
export function crearControlador(config)
{
    const {
        entidad,
        Modelo,
        idCampo,
        nombreSingular,
        camposInsertar = [],
        camposActualizar = [],
        obligatorios = [],
        obligatoriosActualizar = [],
        conClave = false,
        campoClave = "clave",
        filtrosObtener = []
    } = config;

    return {
        async process(request, env, context, metadata)
        {
            try
            {
                const method = request.method.toUpperCase();
                const body = method === "GET" ? {} : await leerBody(request);
                const query = leerQuery(request);
                const entrada = { ...body, ...query };

                const action = entrada.action || "obtener";

                //Guard de permiso por clave (modulo, opcion, permiso)
                const requerido = permisoRequerido(entidad, action);
                exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

                //Instancia del modelo con el token del usuario (RLS)
                const modelo = new Modelo(env, metadata.access_token ?? null);

                //Id del usuario que ejecuta la accion
                const actorId = metadata.usuario?.id_usuario ?? metadata.auth_user?.id ?? null;

                return await dispatch(modelo, action, entrada, {
                    idCampo,
                    nombreSingular,
                    camposInsertar,
                    camposActualizar,
                    obligatorios,
                    obligatoriosActualizar,
                    conClave,
                    campoClave,
                    filtrosObtener,
                    actorId
                });
            }
            catch (error)
            {
                return errorHandler(error);
            }
        }
    };
}


//------------------------------------//
//Despacho de acciones
//------------------------------------//
async function dispatch(modelo, action, entrada, opciones)
{
    const {
        idCampo,
        nombreSingular,
        camposInsertar,
        camposActualizar,
        obligatorios,
        obligatoriosActualizar,
        conClave,
        campoClave,
        filtrosObtener,
        actorId
    } = opciones;

    switch (action)
    {
        case "crear":
        case "insertar":
        {
            const datos = limpiarCampos(entrada, camposInsertar);
            validarObligatorios(datos, obligatorios);

            //Validar clave unica en BD (como casacloset)
            if (conClave && typeof modelo.verificar === "function" && datos[campoClave])
            {
                const existe = await modelo.verificar(datos[campoClave]);

                if (existe)
                {
                    throw new ValidationError("La clave ingresada ya existe, por favor use otra");
                }
            }

            datos.creado_por = actorId;
            const id = await modelo.insertar(datos);

            if (!id)
            {
                throw new ValidationError(`Error al crear el ${nombreSingular}`);
            }

            return ok(201, `${capitalize(nombreSingular)} creado correctamente`, { [idCampo]: id });
        }

        case "editar":
        case "actualizar":
        {
            const datos = limpiarCampos(entrada, camposActualizar);
            validarObligatorios(datos, [...obligatoriosActualizar, idCampo]);

            if (conClave && typeof modelo.verificar === "function" && datos[campoClave])
            {
                const existe = await modelo.verificar(datos[campoClave], datos[idCampo]);

                if (existe)
                {
                    throw new ValidationError("La clave ingresada ya existe, por favor use otra");
                }
            }

            datos.actualizado_por = actorId;
            const id = await modelo.actualizar(datos);

            if (!id)
            {
                throw new ValidationError(`Error al actualizar el ${nombreSingular}`);
            }

            return ok(200, `${capitalize(nombreSingular)} actualizado correctamente`, { [idCampo]: id });
        }

        case "eliminar":
        {
            const id = entrada[idCampo] || entrada.id;

            if (!id)
            {
                throw new ValidationError(`El campo ${idCampo} es obligatorio`);
            }

            const resultado = await modelo.eliminar(id, actorId);

            if (!resultado)
            {
                throw new ValidationError(`Error al eliminar el ${nombreSingular}`);
            }

            return ok(200, `${capitalize(nombreSingular)} eliminado correctamente`);
        }

        case "buscar":
        {
            const termino = entrada.termino || entrada.search || "";

            if (!termino)
            {
                throw new ValidationError("El campo termino es obligatorio");
            }

            const data = await modelo.buscar(termino);

            return ok(200, "Busqueda realizada", data);
        }

        case "obtener":
        case "listar":
        default:
        {
            //Filtros opcionales para la consulta
            const filtros = {};

            for (const campo of filtrosObtener)
            {
                if (entrada[campo] !== undefined && entrada[campo] !== "")
                {
                    filtros[campo] = entrada[campo];
                }
            }

            const data = await modelo.obtener(filtros);

            return ok(200, "Consulta realizada", data);
        }
    }
}