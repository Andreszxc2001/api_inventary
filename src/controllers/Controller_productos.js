//----------------------------//
// CONTROLADOR PRODUCTOS
//----------------------------//
// CRUD de `productos`, gestion de recetas y
// produccion de productos ELABORADO.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { crearControlador } from "./base.js";
import { Producto } from "../models/Model_productos.js";
import { obtenerActor, booleano } from "../functions/entrada.js";

const TIPOS_PRODUCTO = ["PREPARADO", "DIRECTO", "ELABORADO"];

const CAMPOS = [
    "nombre_producto",
    "precio_venta",
    "descripcion",
    "disponible",
    "sku",
    "codigo_barras",
    "id_categoria",
    "tipo_producto",
    "controla_stock_terminado",
    "stock_minimo",
    "activo"
];

const controladorBase = crearControlador({
    entidad: "productos",
    Modelo: Producto,
    idCampo: "id_producto",
    nombreSingular: "producto",
    camposInsertar: CAMPOS,
    camposActualizar: CAMPOS,
    obligatorios: ["nombre_producto", "precio_venta"],
    conClave: false,
    filtrosObtener: ["id_categoria", "tipo_producto", "disponible", "activo"]
});

export const Controller_productos =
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

            if (action === "receta_obtener" || action === "receta_listar")
            {
                return await obtenerReceta(entrada, env, metadata);
            }

            if (action === "receta_guardar" || action === "receta_crear" || action === "receta_editar")
            {
                return await guardarReceta(entrada, env, metadata, actorId);
            }

            if (action === "receta_eliminar")
            {
                return await eliminarLineaReceta(entrada, env, metadata, actorId);
            }

            if (action === "producir")
            {
                return await producir(entrada, env, metadata, actorId);
            }

            if (["crear", "insertar", "editar", "actualizar"].includes(action))
            {
                await validarProducto(entrada, env, metadata, action);
            }

            return await controladorBase.process(requestConEntrada(request, entrada), env, context, metadata);
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


//------------------------------------//
// Obtener receta
//------------------------------------//
async function obtenerReceta(entrada, env, metadata)
{
    const requerido = permisoRequerido("recetas", "receta_obtener");
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!entrada.id_producto)
    {
        throw new ValidationError("El campo id_producto es obligatorio");
    }

    const modelo = new Producto(env, metadata.access_token ?? null);
    const data = await modelo.obtenerReceta(entrada.id_producto);

    return ok(200, "Consulta realizada", data);
}


//------------------------------------//
// Guardar receta completa
//------------------------------------//
async function guardarReceta(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido("recetas", "receta_guardar");
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_producto)
    {
        throw new ValidationError("El campo id_producto es obligatorio");
    }

    const lineas = entrada.receta ?? entrada.detalles ?? entrada.lineas;

    if (!Array.isArray(lineas))
    {
        throw new ValidationError("Debes enviar la receta como una lista");
    }

    const modelo = new Producto(env, metadata.access_token ?? null);
    const receta = await modelo.guardarReceta(entrada.id_producto, lineas, actorId);

    return ok(200, "Receta guardada correctamente", receta);
}


//------------------------------------//
// Eliminar una linea de la receta
//------------------------------------//
async function eliminarLineaReceta(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido("recetas", "receta_eliminar");
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    const idLinea = entrada.id_detalle_producto || entrada.id;

    if (!idLinea)
    {
        throw new ValidationError("El campo id_detalle_producto es obligatorio");
    }

    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const modelo = new Producto(env, metadata.access_token ?? null);
    const { data } = await modelo.db.consultarUno(
        "detalle_producto",
        { id_detalle_producto: idLinea },
        "id_detalle_producto, id_producto"
    );

    if (!data || data.fecha_eliminacion)
    {
        throw new ValidationError("La linea de receta indicada no existe");
    }

    const eliminado = await modelo.db.eliminarLogico(
        "detalle_producto",
        "id_detalle_producto",
        idLinea,
        actorId
    );

    if (eliminado.error)
    {
        throw new ValidationError("No se pudo eliminar la linea de la receta");
    }

    const receta = await modelo.obtenerReceta(data.id_producto);
    await modelo.recalcularCosto(data.id_producto, receta, actorId);

    return ok(200, "Linea de receta eliminada correctamente", receta);
}


//------------------------------------//
// Producir producto ELABORADO
//------------------------------------//
async function producir(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido("productos", "confirmar");
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_producto)
    {
        throw new ValidationError("El campo id_producto es obligatorio");
    }

    const cantidad = Number(entrada.cantidad);

    if (!(cantidad > 0))
    {
        throw new ValidationError("La cantidad a producir debe ser mayor que cero");
    }

    const modelo = new Producto(env, metadata.access_token ?? null);
    const resultado = await modelo.producir(
        entrada.id_producto,
        cantidad,
        actorId,
        entrada.observacion ?? null
    );

    return ok(200, "Produccion registrada correctamente", resultado);
}


//------------------------------------//
// Validaciones del producto
//------------------------------------//
async function validarProducto(entrada, env, metadata, action)
{
    if (!obtenerActor(metadata))
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (entrada.tipo_producto !== undefined)
    {
        const tipo = String(entrada.tipo_producto).trim().toUpperCase();

        if (!TIPOS_PRODUCTO.includes(tipo))
        {
            throw new ValidationError(`El tipo_producto debe ser uno de: ${TIPOS_PRODUCTO.join(", ")}`);
        }

        entrada.tipo_producto = tipo;
    }

    for (const campo of ["precio_venta", "stock_minimo", "costo_preparacion"])
    {
        if (entrada[campo] !== undefined && Number(entrada[campo]) < 0)
        {
            throw new ValidationError(`El campo ${campo} no puede ser negativo`);
        }
    }

    for (const campo of ["disponible", "controla_stock_terminado", "activo"])
    {
        if (entrada[campo] !== undefined)
        {
            entrada[campo] = booleano(entrada[campo]);
        }
    }

    for (const campo of ["sku", "codigo_barras"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== null && String(entrada[campo]).trim() !== "")
        {
            const modelo = new Producto(env, metadata.access_token ?? null);
            const idExcluir = action === "editar" || action === "actualizar" ? entrada.id_producto : null;
            const existente = await modelo.verificar(campo, String(entrada[campo]).trim(), idExcluir);

            if (existente)
            {
                throw new ValidationError(`El campo ${campo} ya esta registrado en otro producto`);
            }
        }
    }
}


function requestConEntrada(request, entrada)
{
    return {
        method: request.method,
        url: request.url,
        headers: request.headers,
        json: async () => entrada
    };
}
