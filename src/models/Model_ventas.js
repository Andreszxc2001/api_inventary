//---------------------------------
// MODEL VENTAS
//---------------------------------
// Creacion de ventas con detalle y pagos, aplicacion
// de inventario (PREPARADO/DIRECTO/ELABORADO) y
// cancelacion con reposicion de stock.
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { Inventario } from "../Services/inventario.js";
import { ValidationError } from "../config/config/errors.js";

const SELECT_VENTA = "*, clientes(*), detalle_venta(*, productos(*)), pagos_venta(*)";

const FORMAS_PAGO = [
    "EFECTIVO",
    "TARJETA_DEBITO",
    "TARJETA_CREDITO",
    "TRANSFERENCIA",
    "NEQUI",
    "DAVIPLATA",
    "BRE_B",
    "OTROS"
];

const FORMA_LEGACY = {
    EFECTIVO: "EFECTIVO",
    TARJETA_DEBITO: "TARJETA DEBITO",
    TARJETA_CREDITO: "TARJETA CREDITO",
    TRANSFERENCIA: "OTROS",
    NEQUI: "NEQUI",
    DAVIPLATA: "OTROS",
    BRE_B: "OTROS",
    OTROS: "OTROS"
};

export class Venta
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
        this.inventario = new Inventario(env, token);
    }

    //------------------------------
    // Crear venta
    //------------------------------
    async insertar(datos, detalles, pagos, actorId, confirmar = false)
    {
        const normalizados = await this.normalizarDetalles(detalles);
        const totales = calcularTotales(normalizados, datos);

        const pagosNormalizados = this.normalizarPagos(
            Array.isArray(pagos) && pagos.length ? pagos : null,
            datos.forma_pago,
            totales.total
        );

        const formaPago = FORMA_LEGACY[pagosNormalizados[0]?.forma_pago]
            || datos.forma_pago
            || "EFECTIVO";

        const { data, error } = await this.db.insertar("ventas", {
            id_cliente: datos.id_cliente ?? null,
            fecha_venta: datos.fecha_venta ?? new Date().toISOString(),
            forma_pago: formaPago,
            total: totales.total,
            numero_pedido: datos.numero_pedido ?? `V-${Date.now()}`,
            tipo_servicio: datos.tipo_servicio ?? "MOSTRADOR",
            estado_pedido: "PENDIENTE",
            subtotal: totales.subtotal,
            descuento: totales.descuento,
            impuesto: totales.impuesto,
            observaciones: datos.observaciones ?? null,
            direccion_entrega: datos.direccion_entrega ?? null,
            fecha_entrega: datos.fecha_entrega ?? null,
            id_mesa: datos.id_mesa ?? null,
            creado_por: actorId
        });

        if (error || !data || data.length === 0)
        {
            console.error("[Model Ventas] Error al insertar:", error?.message);
            return false;
        }

        const id_venta = data[0].id_venta;

        const filas = normalizados.map((linea) => ({
            id_venta,
            id_producto: linea.id_producto,
            cantidad: linea.cantidad,
            precio_unitario: linea.precio_unitario,
            sub_total: linea.sub_total,
            descuento: linea.descuento,
            total: linea.total,
            costo_unitario: linea.costo_unitario,
            observaciones: linea.observaciones,
            creado_por: actorId
        }));

        const detalleInsertado = filas.length
            ? await this.db.insertarVarios("detalle_venta", filas)
            : { data: [], error: null };

        if (detalleInsertado.error)
        {
            await this.db.eliminarLogico("ventas", "id_venta", id_venta, actorId);
            throw new ValidationError("No se pudieron guardar los detalles de la venta");
        }

        const pagosFilas = pagosNormalizados.map((pago) => ({
            id_venta,
            forma_pago: pago.forma_pago,
            valor: pago.valor,
            referencia: pago.referencia ?? null,
            estado: "CONFIRMADO",
            fecha_pago: new Date().toISOString(),
            id_turno: pago.id_turno ?? null,
            creado_por: actorId
        }));

        if (pagosFilas.length)
        {
            const pagosInsertados = await this.db.insertarVarios("pagos_venta", pagosFilas);

            if (pagosInsertados.error)
            {
                throw new ValidationError("No se pudieron guardar los pagos de la venta");
            }
        }

        if (confirmar || datos.estado_pedido === "CONFIRMADO")
        {
            await this.confirmar(id_venta, actorId);
        }

        return id_venta;
    }

    //------------------------------
    // Listar ventas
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

        const orden = { columna: "fecha_venta", ascendente: false };
        let { data, error } = await this.db.consultar("ventas", limpios, orden, null, SELECT_VENTA);

        if (error)
        {
            const reintento = await this.db.consultar("ventas", limpios, orden, null, "*");

            if (reintento.error)
            {
                return [];
            }

            data = reintento.data || [];
        }

        return (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .map(normalizarVenta);
    }

    //------------------------------
    // Consultar venta por id
    //------------------------------
    async obtenerPorId(id_venta)
    {
        let { data, error } = await this.db.consultar("ventas", { id_venta }, null, 1, SELECT_VENTA);

        if (error)
        {
            const reintento = await this.db.consultar("ventas", { id_venta }, null, 1, "*");
            data = reintento.data;
            error = reintento.error;
        }

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return normalizarVenta(data[0]);
    }

    //------------------------------
    // Actualizar cabecera / detalle pendiente
    //------------------------------
    async actualizar(datos, detalles, actorId)
    {
        const venta = await this.obtenerPorId(datos.id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        if (venta.estado_pedido === "CANCELADO")
        {
            throw new ValidationError("No se puede editar una venta cancelada");
        }

        const cambios = { actualizado_por: actorId };

        for (const campo of [
            "id_cliente",
            "tipo_servicio",
            "observaciones",
            "direccion_entrega",
            "fecha_entrega",
            "id_mesa"
        ])
        {
            if (datos[campo] !== undefined)
            {
                cambios[campo] = datos[campo];
            }
        }

        const inventarioAplicado = await this.tieneInventarioAplicado(datos.id_venta);

        if (Array.isArray(detalles))
        {
            if (inventarioAplicado)
            {
                throw new ValidationError("No se puede cambiar el detalle de una venta con inventario aplicado");
            }

            const normalizados = await this.normalizarDetalles(detalles);
            const totales = calcularTotales(normalizados, datos);

            await this.db.actualizar("ventas", "id_venta", datos.id_venta, {
                ...cambios,
                subtotal: totales.subtotal,
                descuento: totales.descuento,
                impuesto: totales.impuesto,
                total: totales.total
            });

            await this.db.eliminarLogicoVarios("detalle_venta", { id_venta: datos.id_venta }, actorId);

            const filas = normalizados.map((linea) => ({
                id_venta: datos.id_venta,
                id_producto: linea.id_producto,
                cantidad: linea.cantidad,
                precio_unitario: linea.precio_unitario,
                sub_total: linea.sub_total,
                descuento: linea.descuento,
                total: linea.total,
                costo_unitario: linea.costo_unitario,
                observaciones: linea.observaciones,
                creado_por: actorId
            }));

            const insertados = await this.db.insertarVarios("detalle_venta", filas);

            if (insertados.error)
            {
                throw new ValidationError("No se pudieron guardar los detalles de la venta");
            }
        }
        else
        {
            const actual = await this.db.actualizar("ventas", "id_venta", datos.id_venta, cambios);

            if (actual.error)
            {
                throw new ValidationError("No se pudo actualizar la venta");
            }
        }

        return datos.id_venta;
    }

    //------------------------------
    // Eliminado logico (solo sin inventario aplicado)
    //------------------------------
    async eliminar(id_venta, actorId)
    {
        const venta = await this.obtenerPorId(id_venta);

        if (!venta)
        {
            return false;
        }

        if (await this.tieneInventarioAplicado(id_venta))
        {
            throw new ValidationError("No se puede eliminar una venta con inventario aplicado; cancelala");
        }

        const { data, error } = await this.db.eliminarLogico("ventas", "id_venta", id_venta, actorId);

        if (error || !data || data.length === 0)
        {
            return false;
        }

        await this.db.eliminarLogicoVarios("detalle_venta", { id_venta }, actorId);
        await this.db.actualizarVarios("pagos_venta", { id_venta }, { estado: "ANULADO" });

        return true;
    }

    //------------------------------
    // Buscar ventas
    //------------------------------
    async buscar(termino)
    {
        const { data, error } = await this.db.buscarenVarias(
            "ventas",
            ["numero_pedido", "observaciones"],
            termino,
            50,
            SELECT_VENTA
        );

        if (error)
        {
            return [];
        }

        return (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .map(normalizarVenta);
    }

    //------------------------------
    // Confirmar venta y aplicar inventario
    //------------------------------
    async confirmar(id_venta, actorId)
    {
        const venta = await this.obtenerPorId(id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        if (venta.estado_pedido === "CANCELADO")
        {
            throw new ValidationError("No se puede confirmar una venta cancelada");
        }

        if (await this.tieneInventarioAplicado(id_venta))
        {
            throw new ValidationError("El inventario de esta venta ya fue aplicado");
        }

        const detalles = (venta.detalles || []).filter((fila) => !fila.fecha_eliminacion);

        if (!detalles.length)
        {
            throw new ValidationError("La venta no tiene detalles");
        }

        const aplicados = [];

        for (const detalle of detalles)
        {
            const producto = await this.obtenerProducto(detalle.id_producto);

            if (!producto)
            {
                throw new ValidationError(`El producto ${detalle.id_producto} ya no existe`);
            }

            const cantidad = Number(detalle.cantidad);

            if (producto.tipo_producto === "ELABORADO")
            {
                const resultado = await this.inventario.consumirProducto({
                    id_producto: producto.id_producto,
                    cantidad,
                    tipo_movimiento: "VENTA",
                    referencia_tipo: "VENTA",
                    referencia_id: id_venta,
                    observacion: `Venta ${venta.numero_pedido || id_venta}`,
                    creado_por: actorId
                });

                aplicados.push(resultado);
                continue;
            }

            // PREPARADO y DIRECTO consumen su receta de insumos
            const receta = await this.obtenerReceta(producto.id_producto);

            if (!receta.length)
            {
                throw new ValidationError(
                    `El producto "${producto.nombre_producto}" (${producto.tipo_producto}) no tiene receta`
                );
            }

            for (const linea of receta)
            {
                const merma = Number(linea.porcentaje_merma) || 0;
                const requerida = Number(linea.cantidad_requerida) * cantidad * (1 + merma / 100);

                const resultado = await this.inventario.consumirArticulo({
                    id_articulo: linea.id_articulo,
                    cantidad: Number(requerida.toFixed(4)),
                    tipo_movimiento: "VENTA",
                    referencia_tipo: "VENTA",
                    referencia_id: id_venta,
                    observacion: `Venta ${venta.numero_pedido || id_venta}`,
                    creado_por: actorId
                });

                aplicados.push(resultado);
            }
        }

        const actual = await this.db.actualizar("ventas", "id_venta", id_venta, {
            estado_pedido: "CONFIRMADO",
            actualizado_por: actorId
        });

        if (actual.error)
        {
            throw new ValidationError("Inventario aplicado, pero no se pudo confirmar la venta");
        }

        return { id_venta, aplicados };
    }

    //------------------------------
    // Cancelar venta y revertir inventario
    //------------------------------
    async cancelar(id_venta, actorId, motivo = null)
    {
        const venta = await this.obtenerPorId(id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        if (venta.estado_pedido === "CANCELADO")
        {
            throw new ValidationError("La venta ya esta cancelada");
        }

        const movimientos = await this.obtenerMovimientosVenta(id_venta);

        if (movimientos.length)
        {
            await this.inventario.revertirMovimientos({
                movimientos,
                referencia_tipo: "CANCELACION_VENTA",
                referencia_id: id_venta,
                observacion: motivo || `Cancelacion venta ${venta.numero_pedido || id_venta}`,
                creado_por: actorId
            });
        }

        await this.db.actualizar("ventas", "id_venta", id_venta, {
            estado_pedido: "CANCELADO",
            observaciones: motivo || venta.observaciones,
            actualizado_por: actorId
        });

        await this.db.actualizarVarios("pagos_venta", { id_venta }, { estado: "ANULADO" });

        return id_venta;
    }

    //------------------------------
    // Pagos de una venta
    //------------------------------
    async obtenerPagos(id_venta)
    {
        const { data, error } = await this.db.consultar(
            "pagos_venta",
            { id_venta },
            { columna: "fecha_pago", ascendente: true },
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        return data || [];
    }

    //------------------------------
    // Registrar pago adicional
    //------------------------------
    async insertarPago(id_venta, pago, actorId)
    {
        const venta = await this.obtenerPorId(id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        if (venta.estado_pedido === "CANCELADO")
        {
            throw new ValidationError("No se puede pagar una venta cancelada");
        }

        const forma = String(pago.forma_pago || "").toUpperCase();
        const valor = Number(pago.valor);

        if (!FORMAS_PAGO.includes(forma))
        {
            throw new ValidationError(`La forma de pago debe ser una de: ${FORMAS_PAGO.join(", ")}`);
        }

        if (!(valor > 0))
        {
            throw new ValidationError("El valor del pago debe ser mayor que cero");
        }

        const { data, error } = await this.db.insertar("pagos_venta", {
            id_venta,
            forma_pago: forma,
            valor,
            referencia: pago.referencia ?? null,
            estado: "CONFIRMADO",
            fecha_pago: new Date().toISOString(),
            id_turno: pago.id_turno ?? null,
            creado_por: actorId
        });

        if (error || !data || data.length === 0)
        {
            throw new ValidationError("No se pudo registrar el pago");
        }

        return data[0];
    }

    //------------------------------
    // Helpers
    //------------------------------
    async normalizarDetalles(detalles)
    {
        if (!Array.isArray(detalles) || detalles.length === 0)
        {
            throw new ValidationError("La venta debe tener al menos un detalle");
        }

        const normalizados = [];

        for (const linea of detalles)
        {
            const idProducto = linea && linea.id_producto;
            const cantidad = Number(linea && linea.cantidad);

            if (!idProducto)
            {
                throw new ValidationError("Cada detalle debe tener id_producto");
            }

            if (!(cantidad > 0))
            {
                throw new ValidationError("La cantidad de cada detalle debe ser mayor que cero");
            }

            const producto = await this.obtenerProducto(idProducto);

            if (!producto)
            {
                throw new ValidationError(`El producto ${idProducto} no existe`);
            }

            if (producto.activo === false || producto.disponible === false)
            {
                throw new ValidationError(`El producto "${producto.nombre_producto}" no esta disponible`);
            }

            const precio = Number(producto.precio_venta) || 0;
            const descuento = Number(linea?.descuento ?? 0);

            if (descuento < 0)
            {
                throw new ValidationError("El descuento no puede ser negativo");
            }

            const subTotal = cantidad * precio;

            if (descuento > subTotal)
            {
                throw new ValidationError("El descuento no puede superar el subtotal de la linea");
            }

            normalizados.push({
                id_producto: idProducto,
                cantidad,
                precio_unitario: precio,
                costo_unitario: Number(producto.costo_preparacion) || 0,
                descuento,
                sub_total: Number(subTotal.toFixed(2)),
                total: Number((subTotal - descuento).toFixed(2)),
                observaciones: linea.observaciones ?? null
            });
        }

        return normalizados;
    }

    normalizarPagos(pagos, formaPago, total)
    {
        if (!pagos)
        {
            const forma = FORMA_LEGACY[String(formaPago || "").toUpperCase()]
                ? String(formaPago || "").toUpperCase()
                : "EFECTIVO";

            return total > 0 ? [{ forma_pago: forma, valor: Number(total.toFixed(2)) }] : [];
        }

        return pagos.map((pago) => {
            const forma = String(pago.forma_pago || "EFECTIVO").toUpperCase();
            const valor = Number(pago.valor);

            if (!FORMAS_PAGO.includes(forma))
            {
                throw new ValidationError(`La forma de pago debe ser una de: ${FORMAS_PAGO.join(", ")}`);
            }

            if (!(valor > 0))
            {
                throw new ValidationError("El valor de cada pago debe ser mayor que cero");
            }

            return {
                forma_pago: forma,
                valor: Number(valor.toFixed(2)),
                referencia: pago.referencia ?? null,
                id_turno: pago.id_turno ?? null
            };
        });
    }

    async obtenerProducto(id_producto)
    {
        const { data } = await this.db.consultarUno(
            "productos",
            { id_producto },
            "id_producto, nombre_producto, tipo_producto, precio_venta, costo_preparacion, stock_actual, activo, disponible"
        );

        return data && !data.fecha_eliminacion ? data : null;
    }

    async obtenerReceta(id_producto)
    {
        const { data, error } = await this.db.consultar(
            "detalle_producto",
            { id_producto },
            null,
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        return (data || []).filter((fila) => !fila.fecha_eliminacion);
    }

    async tieneInventarioAplicado(id_venta)
    {
        const movimientos = await this.obtenerMovimientosVenta(id_venta);
        return movimientos.length > 0;
    }

    async obtenerMovimientosVenta(id_venta)
    {
        const { data, error } = await this.db.consultar(
            "movimientos_inventario",
            { referencia_tipo: "VENTA", referencia_id: id_venta },
            null,
            null,
            "*"
        );

        if (error)
        {
            return [];
        }

        return data || [];
    }
}

//------------------------------------//
// Totales de la venta
//------------------------------------//
function calcularTotales(detalles, datos = {})
{
    const subtotal = detalles.reduce((acc, linea) => acc + linea.sub_total, 0);
    const descuento = detalles.reduce((acc, linea) => acc + linea.descuento, 0);
    const impuesto = Number(datos.impuesto ?? 0);

    if (impuesto < 0)
    {
        throw new ValidationError("El impuesto no puede ser negativo");
    }

    const total = subtotal - descuento + impuesto;

    return {
        subtotal: Number(subtotal.toFixed(2)),
        descuento: Number(descuento.toFixed(2)),
        impuesto: Number(impuesto.toFixed(2)),
        total: Number(total.toFixed(2))
    };
}

//------------------------------------//
// Normalizar fila de venta
//------------------------------------//
function normalizarVenta(fila)
{
    const { detalle_venta, pagos_venta, ...venta } = fila;

    return {
        ...venta,
        detalles: (detalle_venta || []).filter((linea) => !linea.fecha_eliminacion),
        pagos: pagos_venta || []
    };
}
