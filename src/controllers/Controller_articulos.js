//----------------------------//
// CONTROLADOR ARTICULOS (INSUMOS)
//----------------------------//
// CRUD de `articulos` + ajustes de stock y
// consulta del historial de movimientos.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { crearControlador } from "./base.js";
import { Articulo } from "../models/Model_articulos.js";
import { obtenerActor, booleano } from "../functions/entrada.js";

const TIPOS_AJUSTE = ["AJUSTE_ENTRADA", "AJUSTE_SALIDA", "MERMA"];

const CAMPOS = [
    "nombre_articulo",
    "unidad",
    "precio_articulo",
    "descripcion",
    "sku",
    "codigo_barras",
    "id_categoria",
    "id_unidad",
    "stock_minimo",
    "costo_promedio",
    "controla_vencimiento",
    "permite_stock_negativo",
    "activo"
];

const controladorBase = crearControlador({
    entidad: "articulos",
    Modelo: Articulo,
    idCampo: "id_articulo",
    nombreSingular: "articulo",
    camposInsertar: CAMPOS,
    camposActualizar: CAMPOS,
    obligatorios: ["nombre_articulo"],
    conClave: false,
    filtrosObtener: ["id_categoria", "id_unidad", "activo", "controla_vencimiento"]
});

export const Controller_articulos =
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

            if (action === "ajustar_stock")
            {
                return await ajustarStock(entrada, env, metadata, actorId);
            }

            if (action === "movimientos" || action === "historial")
            {
                return await consultarMovimientos(entrada, env, metadata);
            }

            if (["crear", "insertar", "editar", "actualizar"].includes(action))
            {
                await validarArticulo(entrada, env, metadata, action);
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
// Ajuste manual de stock
//------------------------------------//
async function ajustarStock(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido("articulos", "ajustar_stock");
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const idArticulo = entrada.id_articulo;
    const cantidad = Number(entrada.cantidad);
    const tipo = String(entrada.tipo_movimiento || "").trim().toUpperCase();

    if (!idArticulo)
    {
        throw new ValidationError("El campo id_articulo es obligatorio");
    }

    if (!(cantidad > 0))
    {
        throw new ValidationError("La cantidad debe ser mayor que cero");
    }

    if (!TIPOS_AJUSTE.includes(tipo))
    {
        throw new ValidationError(`El tipo_movimiento debe ser uno de: ${TIPOS_AJUSTE.join(", ")}`);
    }

    const modelo = new Articulo(env, metadata.access_token ?? null);

    const resultado = await modelo.ajustarStock({
        id_articulo: idArticulo,
        cantidad,
        tipo_movimiento: tipo,
        observacion: entrada.observacion ?? null,
        costo_unitario: Number(entrada.costo_unitario ?? 0),
        creado_por: actorId
    });

    return ok(200, "Stock ajustado correctamente", resultado);
}


//------------------------------------//
// Historial de movimientos
//------------------------------------//
async function consultarMovimientos(entrada, env, metadata)
{
    const requerido = permisoRequerido("movimientos", "obtener");
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    const filtros = {};

    for (const campo of ["id_articulo", "id_producto", "tipo_movimiento", "referencia_tipo", "referencia_id"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const modelo = new Articulo(env, metadata.access_token ?? null);
    const data = await modelo.obtenerMovimientos(filtros);

    return ok(200, "Consulta realizada", data);
}


//------------------------------------//
// Validaciones del articulo
//------------------------------------//
async function validarArticulo(entrada, env, metadata, action)
{
    if (!obtenerActor(metadata))
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    for (const campo of ["precio_articulo", "stock_minimo", "costo_promedio"])
    {
        if (entrada[campo] !== undefined && Number(entrada[campo]) < 0)
        {
            throw new ValidationError(`El campo ${campo} no puede ser negativo`);
        }
    }

    for (const campo of ["controla_vencimiento", "permite_stock_negativo", "activo"])
    {
        if (entrada[campo] !== undefined)
        {
            entrada[campo] = booleano(entrada[campo]);
        }
    }

    //La columna legacy `unidad` es obligatoria: se completa desde id_unidad
    if (entrada.id_unidad !== undefined && String(entrada.unidad ?? "").trim() === "")
    {
        const modelo = new Articulo(env, metadata.access_token ?? null);
        const { data } = await modelo.db.consultarUno(
            "unidades_medida",
            { id_unidad: entrada.id_unidad },
            "nombre, abreviatura"
        );

        if (!data)
        {
            throw new ValidationError("La unidad de medida indicada no existe");
        }

        entrada.unidad = data.nombre;
    }

    if (
        (action === "crear" || action === "insertar")
        && String(entrada.unidad ?? "").trim() === ""
    )
    {
        throw new ValidationError("Debe indicar la unidad o el id_unidad del articulo");
    }

    if (entrada.sku !== undefined && entrada.sku !== null && String(entrada.sku).trim() !== "")
    {
        const modelo = new Articulo(env, metadata.access_token ?? null);
        const idExcluir = action === "editar" || action === "actualizar" ? entrada.id_articulo : null;
        const existente = await modelo.verificar("sku", String(entrada.sku).trim(), idExcluir);

        if (existente)
        {
            throw new ValidationError("El SKU ya esta registrado en otro articulo");
        }
    }

    if (entrada.codigo_barras !== undefined && entrada.codigo_barras !== null && String(entrada.codigo_barras).trim() !== "")
    {
        const modelo = new Articulo(env, metadata.access_token ?? null);
        const idExcluir = action === "editar" || action === "actualizar" ? entrada.id_articulo : null;
        const existente = await modelo.verificar("codigo_barras", String(entrada.codigo_barras).trim(), idExcluir);

        if (existente)
        {
            throw new ValidationError("El codigo de barras ya esta registrado en otro articulo");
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
