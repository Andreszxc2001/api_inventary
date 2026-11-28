//====================================================
// SERVICIO DE INVENTARIO
//====================================================
// Reglas centralizadas para mover stock:
//  - FEFO: consume primero los lotes que vencen antes.
//  - Nunca consume lotes vencidos.
//  - Respeta `permite_stock_negativo`.
//  - Cada cambio de stock deja rastro en
//    `movimientos_inventario`.
//====================================================
import { Supabase } from "./supabase.js";
import { ValidationError } from "../config/config/errors.js";

const HOY = () => new Date().toISOString().slice(0, 10);

export class Inventario
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //--------------------------------------------------
    // Consumir un articulo (insumo)
    //--------------------------------------------------
    async consumirArticulo(datos)
    {
        const {
            id_articulo,
            cantidad,
            tipo_movimiento = "VENTA",
            referencia_tipo = null,
            referencia_id = null,
            observacion = null,
            creado_por
        } = datos;

        if (!id_articulo)
        {
            throw new ValidationError("El id_articulo es obligatorio");
        }

        if (!(cantidad > 0))
        {
            throw new ValidationError("La cantidad a consumir debe ser mayor que cero");
        }

        const articulo = await this.obtenerArticulo(id_articulo);

        if (!articulo)
        {
            throw new ValidationError("El articulo indicado no existe");
        }

        const stockActual = Number(articulo.stock_actual) || 0;

        if (stockActual < cantidad && !articulo.permite_stock_negativo)
        {
            throw new ValidationError(
                `Stock insuficiente de "${articulo.nombre_articulo}". Disponible: ${stockActual}`
            );
        }

        const movimientos = [];
        let pendiente = cantidad;
        const lotes = await this.obtenerLotesDisponibles(id_articulo);
        const hoy = HOY();

        for (const lote of lotes)
        {
            if (pendiente <= 0) break;

            if (lote.fecha_vencimiento && String(lote.fecha_vencimiento).slice(0, 10) < hoy)
            {
                continue;
            }

            const disponible = Number(lote.cantidad_disponible) || 0;

            if (disponible <= 0) continue;

            const consumir = Math.min(pendiente, disponible);
            const nuevoDisponible = disponible - consumir;

            await this.db.actualizar("lotes", "id_lote", lote.id_lote, {
                cantidad_disponible: nuevoDisponible,
                estado: nuevoDisponible <= 0 ? "AGOTADO" : "DISPONIBLE"
            });

            const movimiento = await this.insertarMovimiento({
                id_articulo,
                id_producto: null,
                id_lote: lote.id_lote,
                tipo_movimiento,
                cantidad: consumir,
                costo_unitario: lote.costo_unitario ?? articulo.costo_promedio ?? 0,
                referencia_tipo,
                referencia_id,
                observacion,
                creado_por
            });

            movimientos.push(movimiento);
            pendiente = Number((pendiente - consumir).toFixed(4));
        }

        // La parte que no salio de lotes consume el stock libre del articulo
        if (pendiente > 0)
        {
            const movimiento = await this.insertarMovimiento({
                id_articulo,
                id_producto: null,
                id_lote: null,
                tipo_movimiento,
                cantidad: pendiente,
                costo_unitario: articulo.costo_promedio ?? 0,
                referencia_tipo,
                referencia_id,
                observacion,
                creado_por
            });

            movimientos.push(movimiento);
        }

        const nuevoStock = stockActual - cantidad;
        const actualizado = await this.db.actualizar("articulos", "id_articulo", id_articulo, {
            stock_actual: nuevoStock,
            actualizado_por: creado_por
        });

        if (actualizado.error)
        {
            throw new ValidationError("No se pudo actualizar el stock del articulo");
        }

        return {
            id_articulo,
            nombre_articulo: articulo.nombre_articulo,
            cantidad,
            stock_actual: nuevoStock,
            movimientos
        };
    }

    //--------------------------------------------------
    // Consumir stock de un producto terminado
    //--------------------------------------------------
    async consumirProducto(datos)
    {
        const {
            id_producto,
            cantidad,
            tipo_movimiento = "VENTA",
            referencia_tipo = null,
            referencia_id = null,
            observacion = null,
            creado_por
        } = datos;

        if (!(cantidad > 0))
        {
            throw new ValidationError("La cantidad a consumir debe ser mayor que cero");
        }

        const producto = await this.obtenerProducto(id_producto);

        if (!producto)
        {
            throw new ValidationError("El producto indicado no existe");
        }

        const stockActual = Number(producto.stock_actual) || 0;

        if (stockActual < cantidad)
        {
            throw new ValidationError(
                `Stock insuficiente de "${producto.nombre_producto}". Disponible: ${stockActual}`
            );
        }

        const nuevoStock = stockActual - cantidad;

        const actualizado = await this.db.actualizar("productos", "id_producto", id_producto, {
            stock_actual: nuevoStock,
            actualizado_por: creado_por
        });

        if (actualizado.error)
        {
            throw new ValidationError("No se pudo actualizar el stock del producto");
        }

        const movimiento = await this.insertarMovimiento({
            id_articulo: null,
            id_producto,
            id_lote: null,
            tipo_movimiento,
            cantidad,
            costo_unitario: producto.costo_preparacion ?? 0,
            referencia_tipo,
            referencia_id,
            observacion,
            creado_por
        });

        return {
            id_producto,
            nombre_producto: producto.nombre_producto,
            cantidad,
            stock_actual: nuevoStock,
            movimientos: [movimiento]
        };
    }

    //--------------------------------------------------
    // Aumentar stock de un producto terminado (produccion)
    //--------------------------------------------------
    async ingresarProducto(datos)
    {
        const {
            id_producto,
            cantidad,
            tipo_movimiento = "PRODUCCION",
            costo_unitario = 0,
            referencia_tipo = null,
            referencia_id = null,
            observacion = null,
            creado_por
        } = datos;

        if (!(cantidad > 0))
        {
            throw new ValidationError("La cantidad debe ser mayor que cero");
        }

        const producto = await this.obtenerProducto(id_producto);

        if (!producto)
        {
            throw new ValidationError("El producto indicado no existe");
        }

        const nuevoStock = (Number(producto.stock_actual) || 0) + cantidad;

        await this.db.actualizar("productos", "id_producto", id_producto, {
            stock_actual: nuevoStock,
            actualizado_por: creado_por
        });

        const movimiento = await this.insertarMovimiento({
            id_articulo: null,
            id_producto,
            id_lote: null,
            tipo_movimiento,
            cantidad,
            costo_unitario,
            referencia_tipo,
            referencia_id,
            observacion,
            creado_por
        });

        return { id_producto, stock_actual: nuevoStock, movimiento };
    }

    //--------------------------------------------------
    // Revertir movimientos (cancelacion de venta/produccion)
    //--------------------------------------------------
    async revertirMovimientos(datos)
    {
        const {
            movimientos,
            referencia_tipo = "CANCELACION",
            referencia_id = null,
            creado_por,
            observacion = null
        } = datos;

        const revertidos = [];

        for (const movimiento of movimientos || [])
        {
            const cantidad = Number(movimiento.cantidad) || 0;

            if (cantidad <= 0) continue;

            if (movimiento.id_articulo)
            {
                const articulo = await this.obtenerArticulo(movimiento.id_articulo);

                if (!articulo) continue;

                const nuevoStock = (Number(articulo.stock_actual) || 0) + cantidad;

                await this.db.actualizar("articulos", "id_articulo", movimiento.id_articulo, {
                    stock_actual: nuevoStock,
                    actualizado_por: creado_por
                });

                if (movimiento.id_lote)
                {
                    const lote = await this.obtenerLote(movimiento.id_lote);

                    if (lote)
                    {
                        const nuevoDisponible = (Number(lote.cantidad_disponible) || 0) + cantidad;
                        const vencido = lote.fecha_vencimiento
                            && String(lote.fecha_vencimiento).slice(0, 10) < HOY();

                        await this.db.actualizar("lotes", "id_lote", lote.id_lote, {
                            cantidad_disponible: nuevoDisponible,
                            estado: vencido ? "VENCIDO" : "DISPONIBLE"
                        });
                    }
                }

                revertidos.push(await this.insertarMovimiento({
                    id_articulo: movimiento.id_articulo,
                    id_producto: null,
                    id_lote: movimiento.id_lote,
                    tipo_movimiento: "CANCELACION",
                    cantidad,
                    costo_unitario: movimiento.costo_unitario ?? 0,
                    referencia_tipo,
                    referencia_id,
                    observacion,
                    creado_por
                }));
            }
            else if (movimiento.id_producto)
            {
                const producto = await this.obtenerProducto(movimiento.id_producto);

                if (!producto) continue;

                const nuevoStock = (Number(producto.stock_actual) || 0) + cantidad;

                await this.db.actualizar("productos", "id_producto", movimiento.id_producto, {
                    stock_actual: nuevoStock,
                    actualizado_por: creado_por
                });

                revertidos.push(await this.insertarMovimiento({
                    id_articulo: null,
                    id_producto: movimiento.id_producto,
                    id_lote: null,
                    tipo_movimiento: "CANCELACION",
                    cantidad,
                    costo_unitario: movimiento.costo_unitario ?? 0,
                    referencia_tipo,
                    referencia_id,
                    observacion,
                    creado_por
                }));
            }
        }

        return revertidos;
    }

    //--------------------------------------------------
    // Helpers internos
    //--------------------------------------------------
    async insertarMovimiento(datos)
    {
        const { data, error } = await this.db.insertar("movimientos_inventario", datos);

        if (error)
        {
            throw new ValidationError("No se pudo registrar el movimiento de inventario");
        }

        return data ? data[0] : null;
    }

    async obtenerArticulo(id_articulo)
    {
        const { data } = await this.db.consultarUno(
            "articulos",
            { id_articulo },
            "id_articulo, nombre_articulo, stock_actual, permite_stock_negativo, costo_promedio"
        );

        return data && !data.fecha_eliminacion ? data : null;
    }

    async obtenerProducto(id_producto)
    {
        const { data } = await this.db.consultarUno(
            "productos",
            { id_producto },
            "id_producto, nombre_producto, stock_actual, costo_preparacion"
        );

        return data && !data.fecha_eliminacion ? data : null;
    }

    async obtenerLote(id_lote)
    {
        const { data } = await this.db.consultarUno("lotes", { id_lote }, "*");
        return data && !data.fecha_eliminacion ? data : null;
    }

    async obtenerLotesDisponibles(id_articulo)
    {
        const { data, error } = await this.db.consultar(
            "lotes",
            { id_articulo, estado: "DISPONIBLE" },
            { columna: "fecha_vencimiento", ascendente: true, nullsFirst: false },
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        return (data || []).filter((lote) => !lote.fecha_eliminacion && Number(lote.cantidad_disponible) > 0);
    }
}
