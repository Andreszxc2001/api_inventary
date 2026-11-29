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
import { Articulo } from '../models/Model_articulos.js';
import { Lote } from '../models/Model_lotes.js';
import { Producto } from '../models/Model_productos.js';
import { obtenerActor, booleano, limpiarCampos } from '../functions/entrada.js';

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
    camposActualizar: [...CAMPOS, "id_articulo"],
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

            if (action === "alertas")
            {
                return await obtenerAlertas(entrada, env, metadata);
            }

            if (action === "conteo")
            {
                return await aplicarConteo(entrada, env, metadata, actorId);
            }

            if (action === "importar")
            {
                return await importarArticulos(entrada, env, metadata, actorId);
            }

            if (["crear", "insertar", "editar", "actualizar"].includes(action))
            {
                await validarArticulo(entrada, env, metadata, action);
            }

            const respuesta = await controladorBase.process(requestConEntrada(request, entrada), env, context, metadata);

            return respuesta;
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
// Alertas de inventario
//------------------------------------//
async function obtenerAlertas(entrada, env, metadata)
{
    const requerido = permisoRequerido('articulos', 'alertas');
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    const dias = entrada.dias === undefined || entrada.dias === '' ? 7 : Number(entrada.dias);

    if (!Number.isFinite(dias) || dias < 0)
    {
        throw new ValidationError('El campo dias debe ser un numero mayor o igual a cero');
    }

    const token = metadata.access_token ?? null;
    const modeloArticulo = new Articulo(env, token);
    const modeloLote = new Lote(env, token);
    const modeloProducto = new Producto(env, token);

    const [articulos, lotes, productos] = await Promise.all([
        modeloArticulo.obtener({}),
        modeloLote.obtener({ vence_en_dias: dias }),
        modeloProducto.obtener({})
    ]);

    const articulosBajos = articulos.filter((fila) =>
        !fila.fecha_eliminacion
        && (Number(fila.stock_actual) || 0) <= (Number(fila.stock_minimo) || 0)
    );

    const lotesPorVencer = lotes.filter((fila) =>
        !fila.fecha_eliminacion
        && ['DISPONIBLE', 'AGOTADO'].includes(fila.estado)
    );

    const productosAgotados = productos.filter((fila) =>
        !fila.fecha_eliminacion
        && fila.controla_stock_terminado === true
        && (Number(fila.stock_actual) || 0) <= 0
    );

    return ok(200, 'Alertas calculadas', {
        articulos_bajos: articulosBajos,
        lotes_por_vencer: lotesPorVencer,
        productos_agotados: productosAgotados
    });
}


//------------------------------------//
// Conteo fisico (RPC transaccional)
//------------------------------------//
async function aplicarConteo(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido('articulos', 'conteo');
    exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

    if (!actorId)
    {
        throw new ValidationError('No se pudo identificar al usuario autenticado');
    }

    const observacion = String(entrada.observacion ?? '').trim();

    if (!observacion)
    {
        throw new ValidationError('La observacion del conteo es obligatoria');
    }

    const lineas = entrada.lineas;

    if (!Array.isArray(lineas) || lineas.length === 0)
    {
        throw new ValidationError('El campo lineas debe ser una lista no vacia');
    }

    const vistos = new Set();
    const items = [];

    for (let indice = 0; indice < lineas.length; indice += 1)
    {
        const linea = lineas[indice];

        if (!linea || typeof linea !== 'object' || Array.isArray(linea))
        {
            throw new ValidationError(`La linea ${indice + 1} del conteo no es valida`);
        }

        if (!linea.id_articulo)
        {
            throw new ValidationError(`La linea ${indice + 1} debe tener id_articulo`);
        }

        if (vistos.has(String(linea.id_articulo)))
        {
            throw new ValidationError('El conteo no puede repetir el mismo articulo');
        }

        vistos.add(String(linea.id_articulo));

        const cantidad = Number(linea.cantidad_contada ?? linea.cantidad);

        if (!Number.isFinite(cantidad) || cantidad < 0)
        {
            throw new ValidationError(`La cantidad_contada de la linea ${indice + 1} debe ser mayor o igual a cero`);
        }

        items.push({ id_articulo: linea.id_articulo, cantidad_contada: cantidad });
    }

    const modelo = new Articulo(env, metadata.access_token ?? null);
    const { data, error } = await modelo.db.rpc('aplicar_conteo_fisico', {
        p_items: items,
        p_actor: actorId,
        p_observacion: observacion
    });

    if (error)
    {
        throw new ValidationError('No se pudo aplicar el conteo fisico');
    }

    return ok(200, 'Conteo aplicado correctamente', data);
}


//------------------------------------//
// Importacion masiva (toda o nada)
//------------------------------------//
async function importarArticulos(entrada, env, metadata, actorId)
{
    const requerido = permisoRequerido('articulos', 'importar');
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
    const modelo = new Articulo(env, metadata.access_token ?? null);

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
        const nombre = String(datos.nombre_articulo ?? '').trim();

        if (!nombre)
        {
            errores.push(`Fila ${numeroFila}: nombre_articulo es obligatorio`);
        }
        else
        {
            datos.nombre_articulo = nombre;
        }

        for (const campo of ['precio_articulo', 'stock_actual', 'stock_minimo', 'costo_promedio'])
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

        for (const campo of ['controla_vencimiento', 'permite_stock_negativo', 'activo'])
        {
            if (datos[campo] !== undefined) datos[campo] = booleano(datos[campo]);
        }

        const idUnidad = datos.id_unidad;
        let unidad = String(datos.unidad ?? '').trim();

        if (idUnidad !== undefined && idUnidad !== null && String(idUnidad).trim() !== '')
        {
            const consulta = await modelo.db.consultarUno(
                'unidades_medida',
                { id_unidad: idUnidad },
                'nombre, abreviatura'
            );

            if (consulta.error || !consulta.data)
            {
                errores.push(`Fila ${numeroFila}: la unidad de medida indicada no existe`);
            }
            else if (!unidad)
            {
                unidad = consulta.data.nombre;
            }
        }

        if (!unidad)
        {
            errores.push(`Fila ${numeroFila}: debe indicar unidad o id_unidad`);
        }
        else
        {
            datos.unidad = unidad;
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
                errores.push(`Fila ${numeroFila}: codigo duplicado en el archivo (${codigo})`);
            }
            else
            {
                vistosCodigo.add(codigo);
                datos.codigo_barras = codigo;
            }
        }

        if (errores.length === erroresAntes)
        {
            normalizadas.push(limpiarCampos(datos, [...CAMPOS, 'stock_actual']));
        }
    }

    lanzarErroresImportacion(errores);

    const registros = normalizadas.map((fila) => ({ ...fila, creado_por: actorId }));
    const insertados = await modelo.db.insertarVarios('articulos', registros);

    if (insertados.error)
    {
        throw new ValidationError('No se pudieron importar los articulos');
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
