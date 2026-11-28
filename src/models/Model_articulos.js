//---------------------------------
// MODEL ARTICULOS (INSUMOS)
//---------------------------------
// CRUD de la tabla `articulos` y registro de
// movimientos manuales de inventario en
// `movimientos_inventario`.
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

const SELECT_ARTICULO = "*, categorias(*), unidades_medida(*)";

export class Articulo
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Insertar articulo
    //------------------------------
    async insertar(datos)
    {
        const { data, error } = await this.db.insertar("articulos", datos);

        if (error)
        {
            console.error("[Model Articulos] Error al insertar:", error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_articulo : false;
    }

    //------------------------------
    // Listar articulos activos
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

        const orden = { columna: "nombre_articulo", ascendente: true };
        let { data, error } = await this.db.consultar("articulos", limpios, orden, null, SELECT_ARTICULO);

        if (error)
        {
            const reintento = await this.db.consultar("articulos", limpios, orden, null, "*");

            if (reintento.error)
            {
                console.error("[Model Articulos] Error al consultar:", reintento.error.message);
                return [];
            }

            data = reintento.data || [];
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    //------------------------------
    // Consultar articulo por id
    //------------------------------
    async obtenerPorId(id_articulo)
    {
        let { data, error } = await this.db.consultar("articulos", { id_articulo }, null, 1, SELECT_ARTICULO);

        if (error)
        {
            const reintento = await this.db.consultar("articulos", { id_articulo }, null, 1, "*");
            data = reintento.data;
            error = reintento.error;
        }

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Actualizar articulo
    //------------------------------
    async actualizar(datos)
    {
        const { data, error } = await this.db.actualizar(
            "articulos",
            "id_articulo",
            datos.id_articulo,
            datos
        );

        if (error)
        {
            console.error("[Model Articulos] Error al actualizar:", error.message);
            return false;
        }

        return data && data.length > 0 ? data[0].id_articulo : false;
    }

    //------------------------------
    // Eliminado logico
    //------------------------------
    async eliminar(id_articulo, eliminado_por)
    {
        const { data, error } = await this.db.eliminarLogico(
            "articulos",
            "id_articulo",
            id_articulo,
            eliminado_por
        );

        if (error || !data || data.length === 0)
        {
            return false;
        }

        return true;
    }

    //------------------------------
    // Buscar articulos
    //------------------------------
    async buscar(termino)
    {
        const columnas = ["nombre_articulo", "sku", "codigo_barras", "descripcion"];
        let { data, error } = await this.db.buscarenVarias("articulos", columnas, termino, 50, SELECT_ARTICULO);

        if (error)
        {
            const reintento = await this.db.buscarenVarias("articulos", columnas, termino, 50, "*");

            if (reintento.error)
            {
                return [];
            }

            data = reintento.data || [];
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    //------------------------------
    // Verificar campo unico (sku / codigo_barras / nombre)
    //------------------------------
    async verificar(columna, valor, idExcluir = null)
    {
        const { data, error } = await this.db.consultar("articulos", { [columna]: valor }, null, 1, "id_articulo");

        if (error || !data || data.length === 0)
        {
            return null;
        }

        if (idExcluir && String(data[0].id_articulo) === String(idExcluir))
        {
            return null;
        }

        return data[0];
    }

    //------------------------------
    // Ajustar stock manualmente
    // tipo: AJUSTE_ENTRADA | AJUSTE_SALIDA | MERMA
    //------------------------------
    async ajustarStock(datos)
    {
        const {
            id_articulo,
            cantidad,
            tipo_movimiento,
            observacion = null,
            costo_unitario = 0,
            creado_por
        } = datos;

        const articulo = await this.obtenerPorId(id_articulo);

        if (!articulo)
        {
            throw new ValidationError("El articulo indicado no existe");
        }

        const entrada = tipo_movimiento === "AJUSTE_ENTRADA";
        const stockActual = Number(articulo.stock_actual) || 0;
        const nuevoStock = entrada ? stockActual + cantidad : stockActual - cantidad;

        if (nuevoStock < 0 && !articulo.permite_stock_negativo)
        {
            throw new ValidationError("El stock no puede quedar negativo para este articulo");
        }

        const actualizado = await this.db.actualizar("articulos", "id_articulo", id_articulo, {
            stock_actual: nuevoStock,
            actualizado_por: creado_por
        });

        if (actualizado.error)
        {
            throw new ValidationError("No se pudo actualizar el stock del articulo");
        }

        const movimiento = await this.db.insertar("movimientos_inventario", {
            id_articulo,
            id_producto: null,
            tipo_movimiento,
            cantidad,
            costo_unitario,
            referencia_tipo: "AJUSTE",
            referencia_id: id_articulo,
            observacion,
            creado_por
        });

        if (movimiento.error)
        {
            throw new ValidationError("Stock actualizado, pero no se pudo registrar el movimiento");
        }

        return {
            id_articulo,
            stock_anterior: stockActual,
            stock_actual: nuevoStock,
            movimiento: movimiento.data ? movimiento.data[0] : null
        };
    }

    //------------------------------
    // Historial de movimientos
    //------------------------------
    async obtenerMovimientos(filtros = {})
    {
        const limpios = {};

        for (const [columna, valor] of Object.entries(filtros || {}))
        {
            if (valor !== undefined && valor !== null && String(valor).trim() !== "")
            {
                limpios[columna] = valor;
            }
        }

        const { data, error } = await this.db.consultar(
            "movimientos_inventario",
            limpios,
            { columna: "fecha_movimiento", ascendente: false },
            200,
            "*, articulos(nombre_articulo), productos(nombre_producto)"
        );

        if (error)
        {
            const reintento = await this.db.consultar(
                "movimientos_inventario",
                limpios,
                { columna: "fecha_movimiento", ascendente: false },
                200,
                "*"
            );

            if (reintento.error)
            {
                return [];
            }

            return reintento.data || [];
        }

        return data || [];
    }
}
