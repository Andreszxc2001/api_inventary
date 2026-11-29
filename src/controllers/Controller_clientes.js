//----------------------------//
//CONTROLADOR CLIENTES
//----------------------------//
// CRUD de la tabla `clientes` + detalles
// dinamicos de `detalles_cliente`.
// El CRUD principal usa la fabrica de
// controladores (base.js); las acciones
// `detalle_*` y los detalles enviados en
// linea (campo `detalles`) se resuelven aqui.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { crearControlador } from "./base.js";
import { Cliente } from "../models/Model_clientes.js";
import { validarDocumento, normalizarDocumento, DOCUMENTO_CONSUMIDOR_FINAL } from "../functions/documentos.js";

//Valores permitidos de tipo_documento_enum
const TIPOS_DOCUMENTO = ["CC", "NIT", "PT", "TI", "OTROS"];

//Longitud maxima de cada columna (VARCHAR de la BD)
const LONGITUDES = {
    nombre_cliente: 255,
    numero_documento: 255,
    telefono: 50,
    correo: 255
};

//Campos de la tabla clientes
const CAMPOS_CLIENTE = [
    "id_cliente",
    "nombre_cliente",
    "tipo_documento",
    "numero_documento",
    "telefono",
    "correo"
];

//Campos de la tabla detalles_cliente
const CAMPOS_DETALLE = ["id_detalle_cliente", "campo", "valor"];

//Acciones que insertan filas y necesitan creado_por
const ACCIONES_CREAR = ["crear", "insertar", "detalle_crear", "detalle_insertar"];

//------------------------------------//
//Controlador base (fabrica CRUD)
//------------------------------------//
const controladorBase = crearControlador({
    entidad: "clientes",
    Modelo: Cliente,
    idCampo: "id_cliente",
    nombreSingular: "cliente",
    camposInsertar: CAMPOS_CLIENTE.filter((campo) => campo !== "id_cliente"),
    camposActualizar: CAMPOS_CLIENTE,
    obligatorios: ["nombre_cliente", "tipo_documento", "numero_documento"],
    obligatoriosActualizar: [],
    conClave: true,
    campoClave: "numero_documento",
    filtrosObtener: ["id_cliente", "tipo_documento", "numero_documento"]
});

export const Controller_clientes =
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
            const actorId = metadata.usuario?.id_usuario ?? metadata.auth_user?.id ?? null;

            //Acciones sobre los detalles dinamicos
            if (action.startsWith("detalle_"))
            {
                return await procesarDetalle(action, entrada, env, metadata, actorId);
            }

            if (action === "historial")
            {
                return await procesarHistorial(entrada, env, metadata);
            }

            if (["crear", "insertar", "editar", "actualizar", "eliminar"].includes(action))
            {
                await validarGestion(action, entrada, env, metadata);
            }

            if (ACCIONES_CREAR.includes(action) && !actorId)
            {
                throw new ValidationError("No se pudo identificar al usuario autenticado");
            }

            validarCliente(entrada);

            //Detalles enviados junto con el cliente (crear / editar)
            const esGestion = ["crear", "insertar", "editar", "actualizar"].includes(action);
            const detalles = esGestion && entrada.detalles !== undefined && entrada.detalles !== null
                ? validarDetalles(entrada.detalles)
                : null;

            //Se delega el CRUD a la fabrica (reenvia la misma entrada ya leida)
            const resultado = await controladorBase.process(clonarRequest(request, entrada), env, context, metadata);

            //Sincronizar detalles dinamicos tras crear / editar el cliente
            if (detalles && (action === "crear" || action === "insertar") && resultado.status === 201)
            {
                const idCliente = resultado.body?.data?.id_cliente;
                resultado.body.data.detalles = await sincronizarDetalles(env, metadata, idCliente, detalles, actorId);
            }

            if (detalles && (action === "editar" || action === "actualizar") && resultado.status === 200)
            {
                const idCliente = entrada.id_cliente;
                resultado.body.data.detalles = await sincronizarDetalles(env, metadata, idCliente, detalles, actorId);
            }

            return resultado;
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


//------------------------------------//
//Historial de compras del cliente
//------------------------------------//
async function procesarHistorial(entrada, env, metadata)
{
    const idCliente = entrada.id_cliente;

    if (!idCliente)
    {
        throw new ValidationError("El campo id_cliente es obligatorio");
    }

    const modelo = new Cliente(env, metadata.access_token ?? null);
    const cliente = await modelo.obtenerPorId(idCliente);

    if (!cliente)
    {
        throw new ValidationError("El cliente indicado no existe");
    }

    const historial = await modelo.historial(idCliente);

    return ok(200, "Historial del cliente obtenido", { cliente, ...historial });
}


//------------------------------------//
//Validaciones previas al CRUD (documento y cliente generico)
//------------------------------------//
async function validarGestion(action, entrada, env, metadata)
{
    const modelo = new Cliente(env, metadata.access_token ?? null);

    if (action === "eliminar")
    {
        const id = entrada.id_cliente || entrada.id;
        const actual = id ? await modelo.obtenerPorId(id) : null;

        if (actual?.numero_documento === DOCUMENTO_CONSUMIDOR_FINAL)
        {
            throw new ValidationError("El cliente Consumidor final no se puede eliminar");
        }

        return;
    }

    if (entrada.numero_documento !== undefined && entrada.numero_documento !== null)
    {
        entrada.numero_documento = normalizarDocumento(entrada.numero_documento);
    }

    if (entrada.tipo_documento !== undefined && entrada.numero_documento)
    {
        const problema = validarDocumento(entrada.tipo_documento, entrada.numero_documento);

        if (problema)
        {
            throw new ValidationError(problema);
        }
    }

    if (entrada.numero_documento)
    {
        const existe = await modelo.verificar(entrada.numero_documento, entrada.id_cliente);

        if (existe)
        {
            throw new ValidationError(`El documento ${entrada.numero_documento} ya esta registrado para otro cliente`);
        }
    }

    if (entrada.id_cliente)
    {
        const actual = await modelo.obtenerPorId(entrada.id_cliente);

        if (actual?.numero_documento === DOCUMENTO_CONSUMIDOR_FINAL
            && entrada.numero_documento !== undefined
            && entrada.numero_documento !== DOCUMENTO_CONSUMIDOR_FINAL)
        {
            throw new ValidationError("El documento del cliente Consumidor final no se puede cambiar");
        }
    }
}


//------------------------------------//
//Acciones sobre detalles dinamicos
//------------------------------------//
async function procesarDetalle(action, entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido("clientes", action);
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    const modelo = new Cliente(env, metadata.access_token ?? null);

    switch (action)
    {
        case "detalle_crear":
        case "detalle_insertar":
        {
            if (!actorId)
            {
                throw new ValidationError("No se pudo identificar al usuario autenticado");
            }

            const datos = limpiar(entrada, ["id_cliente", "campo", "valor"]);
            validarObligatorios(datos, ["id_cliente", "campo", "valor"]);

            const cliente = await modelo.obtenerPorId(datos.id_cliente);

            if (!cliente)
            {
                throw new ValidationError("El cliente indicado no existe");
            }

            const [detalle] = validarDetalles([{ campo: datos.campo, valor: datos.valor }]);
            const existentes = await modelo.obtenerDetalles(datos.id_cliente);

            if (existentes.some((fila) => fila.campo.toLowerCase() === detalle.campo.toLowerCase()))
            {
                throw new ValidationError(`El campo ${detalle.campo} ya existe para este cliente`);
            }

            datos.campo = detalle.campo;
            datos.valor = detalle.valor;
            datos.creado_por = actorId;

            const id = await modelo.insertarDetalle(datos);

            if (!id)
            {
                throw new ValidationError("Error al crear el detalle del cliente");
            }

            return ok(201, "Detalle creado correctamente", { id_detalle_cliente: id });
        }

        case "detalle_editar":
        case "detalle_actualizar":
        {
            const datos = limpiar(entrada, CAMPOS_DETALLE);
            validarObligatorios(datos, ["id_detalle_cliente"]);

            if (datos.campo === undefined && datos.valor === undefined)
            {
                throw new ValidationError("Debe indicar el campo o el valor a actualizar");
            }

            const detalle = await modelo.obtenerDetalle(datos.id_detalle_cliente);

            if (!detalle)
            {
                throw new ValidationError("El detalle indicado no existe");
            }

            if (datos.campo !== undefined)
            {
                const [normalizado] = validarDetalles([{ campo: datos.campo, valor: datos.valor ?? detalle.valor }]);

                if (normalizado.campo.toLowerCase() !== detalle.campo.toLowerCase())
                {
                    const existentes = await modelo.obtenerDetalles(detalle.id_cliente);

                    if (existentes.some((fila) => fila.campo.toLowerCase() === normalizado.campo.toLowerCase()))
                    {
                        throw new ValidationError(`El campo ${normalizado.campo} ya existe para este cliente`);
                    }
                }

                datos.campo = normalizado.campo;
            }

            if (datos.valor !== undefined)
            {
                datos.valor = String(datos.valor).trim();

                if (!datos.valor)
                {
                    throw new ValidationError("El campo valor no puede estar vacio");
                }
            }

            datos.actualizado_por = actorId;

            const id = await modelo.actualizarDetalle(datos);

            if (!id)
            {
                throw new ValidationError("Error al actualizar el detalle del cliente");
            }

            return ok(200, "Detalle actualizado correctamente", { id_detalle_cliente: id });
        }

        case "detalle_eliminar":
        {
            const id = entrada.id_detalle_cliente || entrada.id;

            if (!id)
            {
                throw new ValidationError("El campo id_detalle_cliente es obligatorio");
            }

            const detalle = await modelo.obtenerDetalle(id);

            if (!detalle)
            {
                throw new ValidationError("El detalle indicado no existe");
            }

            const eliminado = await modelo.eliminarDetalle(id, actorId);

            if (!eliminado)
            {
                throw new ValidationError("Error al eliminar el detalle del cliente");
            }

            return ok(200, "Detalle eliminado correctamente");
        }

        case "detalle_obtener":
        case "detalle_listar":
        {
            const idCliente = entrada.id_cliente;

            if (!idCliente)
            {
                throw new ValidationError("El campo id_cliente es obligatorio");
            }

            const cliente = await modelo.obtenerPorId(idCliente);

            if (!cliente)
            {
                throw new ValidationError("El cliente indicado no existe");
            }

            const detalles = await modelo.obtenerDetalles(idCliente);

            return ok(200, "Consulta realizada", detalles);
        }

        default:
        {
            throw new ValidationError(`La accion ${action} no es soportada`);
        }
    }
}


//------------------------------------//
//Sincronizar detalles (crear / editar)
//------------------------------------//
async function sincronizarDetalles(env, metadata, idCliente, detalles, actorId)
{
    const modelo = new Cliente(env, metadata.access_token ?? null);
    const existentes = await modelo.obtenerDetalles(idCliente);

    for (const detalle of detalles)
    {
        const actual = existentes.find((fila) => fila.campo.toLowerCase() === detalle.campo.toLowerCase());

        if (actual)
        {
            if (String(actual.valor) !== detalle.valor)
            {
                const actualizado = await modelo.actualizarDetalle({
                    id_detalle_cliente: actual.id_detalle_cliente,
                    valor: detalle.valor,
                    actualizado_por: actorId
                });

                if (!actualizado)
                {
                    throw new ValidationError(`Error al actualizar el detalle ${detalle.campo}`);
                }
            }
        }
        else
        {
            const id = await modelo.insertarDetalle({
                id_cliente: idCliente,
                campo: detalle.campo,
                valor: detalle.valor,
                creado_por: actorId
            });

            if (!id)
            {
                throw new ValidationError(`Error al crear el detalle ${detalle.campo}`);
            }
        }
    }

    //Los detalles que ya no vienen en la lista se dan de baja
    for (const existente of existentes)
    {
        const seMantiene = detalles.some((detalle) => detalle.campo.toLowerCase() === existente.campo.toLowerCase());

        if (!seMantiene)
        {
            const eliminado = await modelo.eliminarDetalle(existente.id_detalle_cliente, actorId);

            if (!eliminado)
            {
                throw new ValidationError(`Error al eliminar el detalle ${existente.campo}`);
            }
        }
    }

    return await modelo.obtenerDetalles(idCliente);
}


//------------------------------------//
//Validaciones del cliente
//------------------------------------//
function validarCliente(entrada)
{
    if (entrada.tipo_documento !== undefined && entrada.tipo_documento !== null && entrada.tipo_documento !== "")
    {
        if (!TIPOS_DOCUMENTO.includes(String(entrada.tipo_documento).trim()))
        {
            throw new ValidationError(`El tipo de documento debe ser uno de: ${TIPOS_DOCUMENTO.join(", ")}`);
        }
    }

    const problemaDocumento = validarDocumento(entrada.tipo_documento, entrada.numero_documento);

    if (problemaDocumento)
    {
        throw new ValidationError(problemaDocumento);
    }

    if (entrada.correo !== undefined && entrada.correo !== null && String(entrada.correo).trim() !== "")
    {
        const correo = String(entrada.correo).trim();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))
        {
            throw new ValidationError("El campo correo no tiene un formato valido");
        }
    }

    for (const [campo, maximo] of Object.entries(LONGITUDES))
    {
        const valor = entrada[campo];

        if (typeof valor === "string" && valor.trim().length > maximo)
        {
            throw new ValidationError(`El campo ${campo} no puede superar ${maximo} caracteres`);
        }
    }
}


//------------------------------------//
//Validar lista de detalles dinamicos
//------------------------------------//
function validarDetalles(detalles)
{
    if (!Array.isArray(detalles))
    {
        throw new ValidationError("El campo detalles debe ser una lista");
    }

    const normalizados = [];
    const vistos = new Set();

    for (const item of detalles)
    {
        const campo = item && item.campo !== undefined && item.campo !== null ? String(item.campo).trim() : "";
        const valor = item && item.valor !== undefined && item.valor !== null ? String(item.valor).trim() : "";

        if (!campo || !valor)
        {
            throw new ValidationError("Cada detalle debe tener campo y valor");
        }

        if (campo.length > 100)
        {
            throw new ValidationError("El campo del detalle no puede superar 100 caracteres");
        }

        const clave = campo.toLowerCase();

        if (vistos.has(clave))
        {
            throw new ValidationError(`El detalle ${campo} esta repetido`);
        }

        vistos.add(clave);
        normalizados.push({ campo, valor });
    }

    return normalizados;
}


//------------------------------------//
//Reenviar la request con la entrada ya leida
//------------------------------------//
function clonarRequest(request, entrada)
{
    return {
        method: request.method,
        url: request.url,
        headers: request.headers,
        json: async () => entrada
    };
}


//------------------------------------//
//Limpiar datos: solo campos permitidos
//------------------------------------//
function limpiar(body, campos)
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
function validarObligatorios(datos, campos)
{
    for (const campo of campos)
    {
        const valor = datos[campo];

        if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === ""))
        {
            throw new ValidationError(`El campo ${campo} es obligatorio`);
        }
    }
}
