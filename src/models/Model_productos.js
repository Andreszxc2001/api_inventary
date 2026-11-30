//---------------------------------
// MODEL PRODUCTOS
//---------------------------------
// CRUD de `productos`, recetas (`detalle_producto`)
// y produccion de productos ELABORADO.
//---------------------------------
import { Supabase } from '../Services/supabase.js';
import { Inventario } from '../Services/inventario.js';
import { Unidades } from '../Services/unidades.js';
import { ValidationError } from '../config/config/errors.js';

const SELECT_PRODUCTO = "*, detalle_producto(*), categorias(*)";

export class Producto
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
        this.inventario = new Inventario(env, token);
        this.unidades = new Unidades(env, token);
    }

    //------------------------------
    // Insertar producto
    //------------------------------
    async insertar(datos)
    {
        const { data, error } = await this.db.insertar("productos", datos);

        if (error)
        {
            console.error("[Model Productos] Error al insertar:", error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_producto : false;
    }

    //------------------------------
    // Listar productos
    //------------------------------
    async obtener(filtros = {})
    {
        const limpios = {};

        for (const [columna, valor] of Object.entries(filtros || {}))
        {
            if (valor !== undefined && valor !== null && String(valor).trim() !== "")
            {
                limpios[columna] = valor;
            }
        }

        const orden = { columna: "nombre_producto", ascendente: true };
        let { data, error } = await this.db.consultar("productos", limpios, orden, null, SELECT_PRODUCTO);

        if (error)
        {
            const reintento = await this.db.consultar("productos", limpios, orden, null, "*");

            if (reintento.error)
            {
                console.error("[Model Productos] Error al consultar:", reintento.error.message);
                return [];
            }

            data = reintento.data || [];
        }

        const productos = (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .map(normalizarProducto);

        return await this.enriquecerStockPreparable(productos);
    }

    async enriquecerStockPreparable(productos)
    {
        const candidatos = (productos || []).filter((p) => !(p.controla_stock_terminado === true || p.tipo_producto === "ELABORADO"));
        if (!candidatos.length) return productos;

        const ids = candidatos.map((p) => p.id_producto);
        const { data, error } = await this.db.db
            .from("detalle_producto")
            .select("id_producto,id_articulo,cantidad_requerida,porcentaje_merma,articulos(stock_actual,activo,fecha_eliminacion)")
            .in("id_producto", ids)
            .is("fecha_eliminacion", null);

        if (error || !data) return productos;

        const porProducto = new Map();
        for (const linea of data)
        {
            if (!porProducto.has(linea.id_producto)) porProducto.set(linea.id_producto, []);
            porProducto.get(linea.id_producto).push(linea);
        }

        return productos.map((p) =>
        {
            if (p.controla_stock_terminado === true || p.tipo_producto === "ELABORADO") return p;
            const receta = porProducto.get(p.id_producto);
            if (!receta || !receta.length) return { ...p, stock_preparable: null };

            let minimo = Infinity;
            for (const linea of receta)
            {
                const art = linea.articulos;
                if (!art || art.fecha_eliminacion || art.activo === false) { minimo = 0; break; }
                const merma = Number(linea.porcentaje_merma) || 0;
                const requerida = (Number(linea.cantidad_requerida) || 0) * (1 + merma / 100);
                if (!(requerida > 0)) { minimo = 0; break; }
                const posible = Math.floor((Number(art.stock_actual) || 0) / requerida);
                if (posible < minimo) minimo = posible;
            }

            return { ...p, stock_preparable: Number.isFinite(minimo) ? Math.max(0, minimo) : 0 };
        });
    }

    //------------------------------
    // Consultar producto por id
    //------------------------------
    async obtenerPorId(id_producto)
    {
        let { data, error } = await this.db.consultar("productos", { id_producto }, null, 1, SELECT_PRODUCTO);

        if (error)
        {
            const reintento = await this.db.consultar("productos", { id_producto }, null, 1, "*");
            data = reintento.data;
            error = reintento.error;
        }

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return normalizarProducto(data[0]);
    }

    //------------------------------
    // Actualizar producto
    //------------------------------
    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar(
            "productos",
            "id_producto",
            datos.id_producto,
            datos
        );

        if (error)
        {
            return false;
        }

        return data && data.length > 0 ? data[0].id_producto : false;
    }

    //------------------------------
    // Eliminado logico (producto + receta)
    //------------------------------
    async eliminar(id_producto, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico(
            "productos",
            "id_producto",
            id_producto,
            eliminado_por
        );

        if (error || !data || data.length === 0)
        {
            return false;
        }

        await this.db.eliminarLogicoVarios("detalle_producto", { id_producto }, eliminado_por);

        return true;
    }

    //------------------------------
    // Buscar productos
    //------------------------------
    async buscar(termino)
    {
        const columnas = ["nombre_producto", "sku", "codigo_barras", "descripcion"];
        let { data, error } = await this.db.buscarenVarias("productos", columnas, termino, 50, SELECT_PRODUCTO);

        if (error)
        {
            const reintento = await this.db.buscarenVarias("productos", columnas, termino, 50, "*");

            if (reintento.error)
            {
                return [];
            }

            data = reintento.data || [];
        }

        return (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .map(normalizarProducto);
    }

    //------------------------------
    // Verificar campo unico
    //------------------------------
    async verificar(columna, valor, idExcluir = null)
    {
        const { data, error } = await this.db.consultar("productos", { [columna]: valor }, null, 1, "id_producto");

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && String(data[0].id_producto) === String(idExcluir))
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Obtener receta de un producto
    //------------------------------
    async obtenerReceta(id_producto)
    {
        const { data, error } = await this.db.consultar(
            "detalle_producto",
            { id_producto },
            { columna: "fecha_creacion", ascendente: true },
            null,
            "*, articulos(*)"
        );

        if (error)
        {
            const reintento = await this.db.consultar(
                "detalle_producto",
                { id_producto },
                { columna: "fecha_creacion", ascendente: true },
                null,
                "*"
            );

            if (reintento.error)
            {
                return [];
            }

            return (reintento.data || []).filter((fila) => !fila.fecha_eliminacion);
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    //------------------------------
    // Guardar (reemplazar) receta
    //------------------------------
    async guardarReceta(id_producto, lineas, actorId)
    {
        const producto = await this.obtenerPorId(id_producto);

        if (!producto)
        {
            throw new ValidationError("El producto indicado no existe");
        }

        if (!Array.isArray(lineas))
        {
            throw new ValidationError("El campo receta debe ser una lista");
        }

        const normalizadas = [];
        const vistos = new Set();

        for (const linea of lineas)
        {
            const idArticulo = linea && (linea.id_articulo ?? linea.id);
            const cantidad = Number(linea && linea.cantidad_requerida);
            const merma = linea && linea.porcentaje_merma !== undefined
                ? Number(linea.porcentaje_merma)
                : 0;

            if (!idArticulo)
            {
                throw new ValidationError("Cada linea de la receta debe tener id_articulo");
            }

            if (!(cantidad > 0))
            {
                throw new ValidationError("La cantidad_requerida debe ser mayor que cero");
            }

            if (!(merma >= 0 && merma < 100))
            {
                throw new ValidationError("El porcentaje_merma debe estar entre 0 y 99.99");
            }

            const clave = String(idArticulo);

            if (vistos.has(clave))
            {
                throw new ValidationError("La receta no puede repetir el mismo articulo");
            }

            vistos.add(clave);

            const articulo = await this.db.consultarUno("articulos", { id_articulo: idArticulo }, "id_articulo");

            if (!articulo.data)
            {
                throw new ValidationError(`El articulo ${idArticulo} no existe`);
            }

            normalizadas.push({
                id_articulo: idArticulo,
                cantidad_requerida: cantidad,
                id_unidad: linea.id_unidad ?? null,
                porcentaje_merma: merma,
                observacion: linea.observacion ?? null
            });
        }

        const existentes = await this.obtenerReceta(id_producto);

        for (const linea of normalizadas)
        {
            const actual = existentes.find((fila) => String(fila.id_articulo) === String(linea.id_articulo));

            if (actual)
            {
                await this.db.actualizar("detalle_producto", "id_detalle_producto", actual.id_detalle_producto, {
                    cantidad_requerida: linea.cantidad_requerida,
                    id_unidad: linea.id_unidad,
                    porcentaje_merma: linea.porcentaje_merma,
                    observacion: linea.observacion,
                    actualizado_por: actorId
                });
            }
            else
            {
                const creado = await this.db.insertar("detalle_producto", {
                    id_producto,
                    ...linea,
                    creado_por: actorId
                });

                if (creado.error)
                {
                    throw new ValidationError("No se pudo guardar una linea de la receta");
                }
            }
        }

        for (const existente of existentes)
        {
            const seMantiene = normalizadas.some(
                (linea) => String(linea.id_articulo) === String(existente.id_articulo)
            );

            if (!seMantiene)
            {
                await this.db.eliminarLogico(
                    "detalle_producto",
                    "id_detalle_producto",
                    existente.id_detalle_producto,
                    actorId
                );
            }
        }

        const receta = await this.obtenerReceta(id_producto);
        await this.recalcularCosto(id_producto, receta, actorId);

        return receta;
    }

    //------------------------------
    // Recalcular costo de preparacion
    //------------------------------
    async recalcularCosto(id_producto, receta, actorId)
    {
        let costo = 0;

        for (const linea of receta || [])
        {
            const idArticulo = linea.id_articulo;
            let consulta = { data: null, error: null };
            let articulo = linea.articulos;

            //Si la receta vino del fallback sin articulos(*), se busca el articulo
            if (!articulo)
            {
                consulta = await this.db.consultarUno(
                    'articulos',
                    { id_articulo: idArticulo },
                    'id_articulo, nombre_articulo, id_unidad, costo_promedio'
                );

                articulo = consulta.data;
            }

            if (consulta.error)
            {
                throw new ValidationError('No se pudo consultar el articulo de la receta');
            }

            const cantidad = Number(linea.cantidad_requerida) || 0;
            const merma = Number(linea.porcentaje_merma) || 0;

            if (!(merma >= 0 && merma < 100))
            {
                throw new ValidationError('El porcentaje_merma debe estar entre 0 y 99.99');
            }

            const idUnidadOrigen = linea.id_unidad ?? articulo?.id_unidad ?? null;
            const idUnidadDestino = articulo?.id_unidad ?? null;
            let cantidadConvertida = cantidad;

            if (idUnidadOrigen && idUnidadDestino && String(idUnidadOrigen) !== String(idUnidadDestino))
            {
                try
                {
                    const conversion = await this.unidades.convertir(cantidad, idUnidadOrigen, idUnidadDestino);
                    cantidadConvertida = conversion.cantidad_convertida;
                }
                catch (error)
                {
                    if (error instanceof ValidationError)
                    {
                        const nombre = articulo?.nombre_articulo ?? idArticulo;
                        throw new ValidationError(`No se pudo convertir la unidad del articulo ${nombre}: ${error.message}`);
                    }

                    throw error;
                }
            }

            const costoUnitario = Number(articulo?.costo_promedio ?? linea.costo_promedio ?? 0);

            //La merma encarece: se divide por (1 - merma/100)
            costo += (cantidadConvertida * costoUnitario) / (1 - merma / 100);
        }

        const costoFinal = Number(costo.toFixed(4));
        const actualizado = await this.db.actualizar('productos', 'id_producto', id_producto, {
            costo_preparacion: costoFinal,
            actualizado_por: actorId
        });

        if (actualizado.error)
        {
            throw new ValidationError('No se pudo actualizar el costo de preparacion');
        }

        return costoFinal;
    }

    //------------------------------
    // Recalcular uno o todos los productos activos
    //------------------------------
    async recalcularCostos(actorId, idProductoOpcional = null)
    {
        const filtros = idProductoOpcional
            ? { id_producto: idProductoOpcional }
            : { activo: true };

        const { data, error } = await this.db.consultar(
            'productos',
            filtros,
            { columna: 'nombre_producto', ascendente: true },
            1000,
            'id_producto, fecha_eliminacion'
        );

        if (error)
        {
            throw new ValidationError('No se pudieron consultar los productos');
        }

        let actualizados = 0;

        for (const fila of data || [])
        {
            if (fila.fecha_eliminacion) continue;

            const receta = await this.obtenerReceta(fila.id_producto);
            await this.recalcularCosto(fila.id_producto, receta, actorId);
            actualizados += 1;
        }

        return { actualizados };
    }

    //------------------------------
    // Producir producto ELABORADO
    // Consume ingredientes y suma stock terminado.
    //------------------------------
    async producir(id_producto, cantidad, actorId, observacion = null)
    {
        if (!(cantidad > 0))
        {
            throw new ValidationError("La cantidad a producir debe ser mayor que cero");
        }

        const producto = await this.obtenerPorId(id_producto);

        if (!producto)
        {
            throw new ValidationError("El producto indicado no existe");
        }

        if (producto.tipo_producto !== "ELABORADO")
        {
            throw new ValidationError("Solo los productos ELABORADO se producen a stock");
        }

        const receta = await this.obtenerReceta(id_producto);

        if (!receta.length)
        {
            throw new ValidationError("El producto no tiene receta configurada");
        }

        const consumos = [];

        for (const linea of receta)
        {
            const merma = Number(linea.porcentaje_merma) || 0;
            const requerida = Number(linea.cantidad_requerida) * cantidad * (1 + merma / 100);

            consumos.push(await this.inventario.consumirArticulo({
                id_articulo: linea.id_articulo,
                cantidad: Number(requerida.toFixed(4)),
                tipo_movimiento: "PRODUCCION",
                referencia_tipo: "PRODUCCION",
                referencia_id: id_producto,
                observacion,
                creado_por: actorId
            }));
        }

        const ingreso = await this.inventario.ingresarProducto({
            id_producto,
            cantidad,
            tipo_movimiento: "PRODUCCION",
            costo_unitario: producto.costo_preparacion ?? 0,
            referencia_tipo: "PRODUCCION",
            referencia_id: id_producto,
            observacion,
            creado_por: actorId
        });

        return { producto: ingreso, consumos };
    }
}

//------------------------------------//
// Normalizar producto + receta activa
//------------------------------------//
function normalizarProducto(fila)
{
    const { detalle_producto, ...producto } = fila;

    return {
        ...producto,
        receta: (detalle_producto || []).filter((linea) => !linea.fecha_eliminacion)
    };
}
