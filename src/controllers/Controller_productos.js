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
import { obtenerActor, booleano, limpiarCampos } from '../functions/entrada.js';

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
    camposActualizar: [...CAMPOS, "id_producto"],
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

            if (action === "recalcular_costos")
            {
                return await recalcularCostos(entrada, env, metadata, actorId);
            }

            if (action === "importar")
            {
                return await importarProductos(entrada, env, metadata, actorId);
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
// Recalcular costos de receta
//------------------------------------//
async function recalcularCostos(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido('productos', 'recalcular_costos');
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!actorId)
    {
        throw new ValidationError('No se pudo identificar al usuario autenticado');
    }

    const modelo = new Producto(env, metadata.access_token ?? null);
    const resultado = await modelo.recalcularCostos(actorId, entrada.id_producto ?? null);

    return ok(200, 'Costos recalculados correctamente', resultado);
}


//------------------------------------//
// Importacion masiva (toda o nada)
//------------------------------------//
async function importarProductos(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido('productos', 'importar');
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!actorId)
    {
        throw new ValidationError('No se pudo identificar al usuario autenticado');
    }

    const filas = entrada.filas;

    if (!Array.isArray(filas) || filas.length === 0)
    {
        throw new ValidationError('El campo filas debe ser una lista no vacia');
    }

    const errores = [];
    const normalizadas = [];
    const vistosSku = new Set();
    const vistosCodigo = new Set();

    for (let indice = 0; indice < filas.length; indice += 1)
    {
        const fila = filas[indice];
        const numeroFila = indice + 1;

        if (!fila || typeof fila !== 'object' || Array.isArray(fila))
        {
            errores.push(`Fila ${numeroFila}: la fila no es valida`);
            continue;
        }

        const erroresAntes = errores.length;
        const datos = { ...fila };
        const nombre = String(datos.nombre_producto ?? '').trim();

        if (!nombre)
        {
            errores.push(`Fila ${numeroFila}: nombre_producto es obligatorio`);
        }
        else
        {
            datos.nombre_producto = nombre;
        }

        const precio = Number(datos.precio_venta);

        if (datos.precio_venta === undefined || datos.precio_venta === null || String(datos.precio_venta).trim() === '')
        {
            errores.push(`Fila ${numeroFila}: precio_venta es obligatorio`);
        }
        else if (!Number.isFinite(precio) || precio < 0)
        {
            errores.push(`Fila ${numeroFila}: precio_venta debe ser mayor o igual a cero`);
        }
        else
        {
            datos.precio_venta = precio;
        }

        const tipo = datos.tipo_producto !== undefined && String(datos.tipo_producto).trim() !== ''
            ? String(datos.tipo_producto).trim().toUpperCase()
            : 'PREPARADO';

        if (!TIPOS_PRODUCTO.includes(tipo))
        {
            errores.push(`Fila ${numeroFila}: tipo_producto debe ser uno de ${TIPOS_PRODUCTO.join(', ')}`);
        }
        else
        {
            datos.tipo_producto = tipo;
        }

        for (const campo of ['stock_minimo', 'costo_preparacion'])
        {
            if (datos[campo] === undefined || datos[campo] === null || String(datos[campo]).trim() === '') continue;

            const valor = Number(datos[campo]);

            if (!Number.isFinite(valor) || valor < 0)
            {
                errores.push(`Fila ${numeroFila}: ${campo} debe ser mayor o igual a cero`);
            }
            else
            {
                datos[campo] = valor;
            }
        }

        for (const campo of ['disponible', 'controla_stock_terminado', 'activo'])
        {
            if (datos[campo] !== undefined) datos[campo] = booleano(datos[campo]);
        }

        const sku = String(datos.sku ?? datos.suk ?? '').trim();
        const codigo = String(datos.codigo_barras ?? datos.codigo ?? '').trim();

        if (sku)
        {
            if (vistosSku.has(sku))
            {
                errores.push(`Fila ${numeroFila}: sku duplicado en el archivo (${sku})`);
            }
            else
            {
                vistosSku.add(sku);
                datos.sku = sku;
            }
        }

        if (codigo)
        {
            if (vistosCodigo.has(codigo))
            {
                errores.push(`Fila ${numeroFila}: codigo_barras duplicado en el archivo (${codigo})`);
            }
            else
            {
                vistosCodigo.add(codigo);
                datos.codigo_barras = codigo;
            }
        }

        if (errores.length === erroresAntes)
        {
            normalizadas.push(limpiarCampos(datos, CAMPOS));
        }
    }

    lanzarErroresImportacion(errores);

    const registros = normalizadas.map((fila) => ({ ...fila, creado_por: actorId }));
    const modelo = new Producto(env, metadata.access_token ?? null);
    const insertados = await modelo.db.insertarVarios('productos', registros);

    if (insertados.error)
    {
        throw new ValidationError('No se pudieron importar los productos');
    }

    return ok(200, 'Importacion realizada', {
        importados: insertados.data ? insertados.data.length : registros.length,
        errores: []
    });
}


//------------------------------------//
// Resumir errores de importacion
//------------------------------------//
function lanzarErroresImportacion(errores)
{
    if (!errores.length) return;

    const detalle = errores.slice(0, 5).join(' | ');
    const resto = errores.length > 5 ? ` ... y ${errores.length - 5} mas` : '';
    const error = new ValidationError(`Errores de importacion (${errores.length}): ${detalle}${resto}`);

    error.extra = { errores };

    throw error;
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
