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

    //------------------------------
    // Kardex con saldo acumulado
    //------------------------------
    async obtenerKardex(filtros = {})
    {
        const limpios = {};

        for (const campo of ['id_articulo', 'id_producto', 'id_lote', 'referencia_tipo', 'referencia_id'])
        {
            if (filtros[campo] !== undefined && filtros[campo] !== null && String(filtros[campo]).trim() !== '')
            {
                limpios[campo] = filtros[campo];
            }
        }

        const orden = { columna: 'fecha_movimiento', ascendente: true };
        const seleccion = '*, articulos(nombre_articulo), productos(nombre_producto)';
        let { data, error } = await this.db.consultar('movimientos_inventario', limpios, orden, 1000, seleccion);

        if (error)
        {
            const reintento = await this.db.consultar('movimientos_inventario', limpios, orden, 1000, '*');

            if (reintento.error)
            {
                console.error('[Model Articulos] Error al consultar kardex:', reintento.error.message);
                return { movimientos: [], saldo_inicial: 0 };
            }

            data = reintento.data || [];
        }

        //Los filtros de fecha y tipo se aplican aqui: Supabase.consultar solo hace eq
        const desde = filtros.desde ? String(filtros.desde).slice(0, 10) : null;
        const hasta = filtros.hasta ? String(filtros.hasta).slice(0, 10) : null;
        const tipos = filtros.tipo
            ? String(filtros.tipo).split(',').map((valor) => valor.trim().toUpperCase()).filter(Boolean)
            : [];

        const movimientos = (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .filter((fila) =>
            {
                const fecha = String(fila.fecha_movimiento || '').slice(0, 10);

                if (desde && fecha < desde) return false;
                if (hasta && fecha > hasta) return false;
                if (tipos.length && !tipos.includes(String(fila.tipo_movimiento).toUpperCase())) return false;

                return true;
            })
            .sort((a, b) =>
            {
                const fechaA = String(a.fecha_movimiento || '');
                const fechaB = String(b.fecha_movimiento || '');

                return fechaA.localeCompare(fechaB) || (Number(a.id_movimiento) - Number(b.id_movimiento));
            });

        //Entradas suman al saldo; el resto de tipos lo descuentan
        const entradas = new Set([
            'COMPRA',
            'AJUSTE_ENTRADA',
            'DEVOLUCION',
            'CANCELACION',
            'TRASLADO_ENTRADA'
        ]);

        let saldo = 0;

        const resultado = movimientos.map((fila) =>
        {
            const cantidad = Number(fila.cantidad) || 0;
            const costoUnitario = Number(fila.costo_unitario) || 0;
            saldo += entradas.has(String(fila.tipo_movimiento).toUpperCase()) ? cantidad : -cantidad;

            const referenciaId = fila.referencia_id ?? fila.id_lote ?? fila.id_movimiento;

            return {
                ...fila,
                saldo_acumulado: Number(saldo.toFixed(4)),
                costo_total: Number((cantidad * costoUnitario).toFixed(4)),
                referencia: `${String(fila.tipo_movimiento || 'MOVIMIENTO').toUpperCase()}#${referenciaId}`
            };
        });

        //El saldo inicial se infiere del stock actual menos el neto del periodo consultado
        let stockActual = 0;

        if (filtros.id_articulo)
        {
            const consulta = await this.db.consultarUno(
                'articulos',
                { id_articulo: filtros.id_articulo },
                'stock_actual'
            );

            stockActual = Number(consulta.data?.stock_actual) || 0;
        }
        else if (filtros.id_producto)
        {
            const consulta = await this.db.consultarUno(
                'productos',
                { id_producto: filtros.id_producto },
                'stock_actual'
            );

            stockActual = Number(consulta.data?.stock_actual) || 0;
        }

        return {
            movimientos: resultado,
            saldo_inicial: Number((stockActual - saldo).toFixed(4))
        };
    }
}
