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

export const FORMAS_PAGO = [
    "EFECTIVO",
    "TARJETA_DEBITO",
    "TARJETA_CREDITO",
    "TRANSFERENCIA",
    "NEQUI",
    "DAVIPLATA",
    "BRE_B",
    "OTROS"
];

const METODOS_ELECTRONICOS = FORMAS_PAGO.filter((forma) => forma !== "EFECTIVO" && forma !== "OTROS");

export class Venta
{
    constructor(env, token = null)
    {
        this.env = env;
        this.db = new Supabase(env, token);
        this.inventario = new Inventario(env, token);
    }

    //------------------------------
    // Crear venta
    //------------------------------
    async insertar(datos, detalles, pagos, actorId, confirmar = false)
    {
        const normalizados = await this.normalizarDetalles(detalles);
        const totales = calcularTotales(normalizados, datos, this.env);

        const pagosNormalizados = this.normalizarPagos(
            Array.isArray(pagos) && pagos.length ? pagos : null,
            datos.forma_pago
        );

        // pagos_venta es la fuente de verdad; la cabecera solo guarda un resumen.
        const formaPago = resumenFormaPago(pagosNormalizados);
        const turno = pagosNormalizados.length ? await this.obtenerTurnoAbierto(actorId) : null;
        const numeroPedido = await this.generarNumeroPedido();

        const { data, error } = await this.db.insertar("ventas", {
            id_cliente: datos.id_cliente ?? null,
            fecha_venta: datos.fecha_venta ?? new Date().toISOString(),
            forma_pago: formaPago,
            total: totales.total,
            numero_pedido: numeroPedido,
            tipo_servicio: datos.tipo_servicio ?? "MOSTRADOR",
            estado_pedido: "PENDIENTE",
            subtotal: totales.subtotal,
            descuento: totales.descuento,
            impuesto: totales.impuesto,
            observaciones: datos.observaciones ?? null,
            direccion_entrega: datos.direccion_entrega ?? null,
            fecha_entrega: datos.fecha_entrega ?? null,
            id_mesa: datos.id_mesa ?? null,
            id_caja: datos.id_caja ?? null,
            comprobante_url: datos.comprobante_url ?? null,
            creado_por: actorId
        });

        if (error || !data || data.length === 0)
        {
            console.error("[Model Ventas] Error al insertar:", error?.message);

            const mensaje = String(error?.message || "");
            if (mensaje.includes("id_caja") || mensaje.includes("comprobante_url"))
            {
                throw new ValidationError("Falta aplicar la migración 019_ventas_caja_comprobante.sql");
            }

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
            id_turno: turno?.id_turno ?? null,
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
        const desde = filtros.fecha_desde || null;
        const hasta = filtros.fecha_hasta || null;

        for (const [columna, valor] of Object.entries(filtros || {}))
        {
            if (columna === "fecha_desde" || columna === "fecha_hasta")
            {
                continue;
            }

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
            .filter((fila) => enRangoFechas(fila.fecha_venta, desde, hasta))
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
            "id_mesa",
            "id_caja",
            "comprobante_url"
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
            const totales = calcularTotales(normalizados, datos, this.env);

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

        // Ventas creadas antes de la migracion 012 pueden tener movimientos
        // sin la marca; nunca se deben consumir dos veces.
        if (await this.tieneInventarioAplicado(id_venta))
        {
            return { id_venta, aplicados: [], ya_aplicado: true };
        }

        const detalles = (venta.detalles || []).filter((fila) => !fila.fecha_eliminacion);

        if (!detalles.length)
        {
            throw new ValidationError("La venta no tiene detalles");
        }

        const parametros = {
            p_id_venta: this.actorEntero(id_venta, "id_venta"),
            p_actor: this.actorEntero(actorId, "usuario")
        };
        const { data: reclamado, error } = await this.db.rpc("reclamar_confirmacion_venta", parametros);

        if (error)
        {
            throw errorRpc(error, "No se pudo confirmar la venta. Aplica la migración 012_pos_ventas.sql");
        }

        // Otro cajero ya reclamo esta venta: respuesta idempotente.
        if (!reclamado)
        {
            return { id_venta, aplicados: [], ya_aplicado: true };
        }

        const aplicados = [];

        try
        {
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
        }
        catch (error)
        {
            // Solo se devuelve el reclamo si no se escribio ningun movimiento.
            await this.db.rpc("liberar_confirmacion_venta", parametros);
            throw error;
        }

        return { id_venta, aplicados, ya_aplicado: false };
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

        if (venta.estado_pedido === "ENTREGADO")
        {
            throw new ValidationError("No se puede cancelar una venta entregada; solicita autorización");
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

        if (venta.estado_pedido === "CANCELADO" || venta.estado_pedido === "ENTREGADO")
        {
            throw new ValidationError("No se puede agregar un pago a una venta cancelada o entregada");
        }

        const normalizado = this.normalizarPagos([pago], null)[0];
        const turno = await this.obtenerTurnoAbierto(actorId);

        if (!turno)
        {
            throw new ValidationError("No tienes un turno de caja abierto; abre la caja antes de cobrar");
        }

        const { data, error } = await this.db.insertar("pagos_venta", {
            id_venta,
            forma_pago: normalizado.forma_pago,
            valor: normalizado.valor,
            referencia: normalizado.referencia ?? null,
            estado: "CONFIRMADO",
            fecha_pago: new Date().toISOString(),
            id_turno: turno.id_turno,
            creado_por: actorId
        });

        if (error || !data || data.length === 0)
        {
            throw new ValidationError("No se pudo registrar el pago");
        }

        const pagos = await this.obtenerPagos(id_venta);
        await this.db.actualizar("ventas", "id_venta", id_venta, {
            forma_pago: resumenFormaPago(pagos.filter((fila) => fila.estado === "CONFIRMADO")),
            actualizado_por: actorId
        });

        return data[0];
    }

    //------------------------------
    // Cobrar: pagos + estado ENTREGADO en una sola RPC
    //------------------------------
    async pagar(id_venta, pagos, actorId)
    {
        const normalizados = this.normalizarPagos(
            Array.isArray(pagos) && pagos.length ? pagos : null,
            null
        );

        const parametros = {
            p_id_venta: this.actorEntero(id_venta, "id_venta"),
            p_pagos: normalizados.map((pago) => ({
                forma_pago: pago.forma_pago,
                valor: pago.valor,
                referencia: pago.referencia ?? null
            })),
            p_actor: this.actorEntero(actorId, "usuario")
        };

        const { data, error } = await this.db.rpc("pagar_venta", parametros);

        if (error)
        {
            throw errorRpc(error, "No se pudo cobrar la venta. Aplica la migración 012_pos_ventas.sql");
        }

        return data;
    }

    //------------------------------
    // Marcar como pagada / reabrir
    //------------------------------
    async marcarPagada(id_venta, actorId)
    {
        const parametros = {
            p_id_venta: this.actorEntero(id_venta, "id_venta"),
            p_actor: this.actorEntero(actorId, "usuario")
        };

        const { data, error } = await this.db.rpc("marcar_venta_pagada", parametros);

        if (error)
        {
            throw errorRpc(error, "No se pudo marcar la venta como pagada. Aplica la migración 020_ventas_estados.sql");
        }

        return data;
    }

    async reabrir(id_venta, actorId)
    {
        const parametros = {
            p_id_venta: this.actorEntero(id_venta, "id_venta"),
            p_actor: this.actorEntero(actorId, "usuario")
        };

        const { data, error } = await this.db.rpc("reabrir_venta", parametros);

        if (error)
        {
            throw errorRpc(error, "No se pudo reabrir la venta. Aplica la migración 020_ventas_estados.sql");
        }

        return data;
    }

    //------------------------------
    // Datos para imprimir el ticket
    //------------------------------
    async ticket(id_venta, cajero = null)
    {
        const venta = await this.obtenerPorId(id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        const cliente = venta.clientes || {};
        const nombreCajero = cajero
            ? [cajero.nombre, cajero.apellido].filter(Boolean).join(" ") || cajero.email || "—"
            : "—";

        return {
            negocio: {
                nombre: this.env.NEGOCIO_NOMBRE || "Noventra",
                nit: this.env.NEGOCIO_NIT || null,
                direccion: this.env.NEGOCIO_DIRECCION || null,
                telefono: this.env.NEGOCIO_TELEFONO || null
            },
            id_venta: venta.id_venta,
            numero_pedido: venta.numero_pedido || `#${venta.id_venta}`,
            fecha_venta: venta.fecha_venta,
            estado_pedido: venta.estado_pedido,
            tipo_servicio: venta.tipo_servicio,
            id_mesa: venta.id_mesa ?? null,
            id_caja: venta.id_caja ?? null,
            comprobante_url: venta.comprobante_url ?? null,
            cajero: {
                id_usuario: cajero?.id_usuario ?? null,
                nombre: nombreCajero
            },
            cliente: {
                nombre_cliente: cliente.nombre_cliente || "Consumidor final",
                numero_documento: cliente.numero_documento || null
            },
            items: (venta.detalles || []).map((linea) => ({
                nombre: (linea.productos && linea.productos.nombre_producto) || "Producto",
                cantidad: Number(linea.cantidad) || 0,
                precio_unitario: Number(linea.precio_unitario) || 0,
                descuento: Number(linea.descuento) || 0,
                observaciones: linea.observaciones || null,
                total: Number(linea.total) || 0
            })),
            pagos: (venta.pagos || [])
                .filter((pago) => pago.estado === "CONFIRMADO")
                .map((pago) => ({
                    forma_pago: pago.forma_pago,
                    valor: Number(pago.valor) || 0,
                    referencia: pago.referencia || null
                })),
            forma_pago: venta.forma_pago,
            subtotal: Number(venta.subtotal) || 0,
            descuento: Number(venta.descuento) || 0,
            impuesto: Number(venta.impuesto) || 0,
            total: Number(venta.total) || 0
        };
    }

    //------------------------------
    // Catalogo ligero para el POS (nombre / sku / codigo de barras)
    //------------------------------
    async buscarProductos(opciones = {})
    {
        const termino = String(opciones.termino || "").trim();
        const limite = Math.min(50, Math.max(1, Number(opciones.limite) || 24));
        const pagina = Math.max(1, Number(opciones.pagina) || 1);
        const inicio = (pagina - 1) * limite;

        const { data, error } = await this.db.buscarenVarias(
            "productos",
            ["nombre_producto", "sku", "codigo_barras"],
            termino,
            Math.min(100, inicio + limite),
            "id_producto, nombre_producto, sku, codigo_barras, precio_venta, stock_actual, activo, tipo_producto, id_categoria, controla_stock_terminado"
        );

        if (error)
        {
            return { items: [], total: 0, pagina, limite };
        }

        const base = (data || []).filter((fila) => fila.activo !== false && fila.disponible !== false);
        const ids = base.filter((f) => !(f.controla_stock_terminado === true || f.tipo_producto === "ELABORADO")).map((f) => f.id_producto);
        let recetaPorProducto = new Map();
        if (ids.length)
        {
            const { data: recetas } = await this.db.db
                .from("detalle_producto")
                .select("id_producto,id_articulo,cantidad_requerida,porcentaje_merma,articulos(stock_actual,activo,fecha_eliminacion)")
                .in("id_producto", ids)
                .is("fecha_eliminacion", null);
            for (const linea of (recetas || []))
            {
                if (!recetaPorProducto.has(linea.id_producto)) recetaPorProducto.set(linea.id_producto, []);
                recetaPorProducto.get(linea.id_producto).push(linea);
            }
        }

        const productos = base.map((fila) => {
            const controla = fila.controla_stock_terminado === true || fila.tipo_producto === "ELABORADO";
            let stock_preparable = null;
            if (!controla)
            {
                const receta = recetaPorProducto.get(fila.id_producto);
                if (receta && receta.length)
                {
                    let minimo = Infinity;
                    for (const linea of receta)
                    {
                        const art = linea.articulos;
                        if (!art || art.fecha_eliminacion || art.activo === false) { minimo = 0; break; }
                        const merma = Number(linea.porcentaje_merma) || 0;
                        const req = (Number(linea.cantidad_requerida) || 0) * (1 + merma / 100);
                        if (!(req > 0)) { minimo = 0; break; }
                        const posible = Math.floor((Number(art.stock_actual) || 0) / req);
                        if (posible < minimo) minimo = posible;
                    }
                    stock_preparable = Number.isFinite(minimo) ? Math.max(0, minimo) : 0;
                }
            }
            const agotado = controla ? Number(fila.stock_actual) <= 0 : stock_preparable !== null ? stock_preparable <= 0 : false;
            return { ...fila, stock_preparable, agotado };
        });

        return {
            items: productos.slice(inicio, inicio + limite),
            total: productos.length,
            pagina,
            limite
        };
    }

    //------------------------------
    // Helpers de caja, numeracion y RPC
    //------------------------------
    actorEntero(valor, campo)
    {
        const numero = Number(valor);

        if (!Number.isInteger(numero))
        {
            throw new ValidationError(`No se pudo identificar un ${campo} válido`);
        }

        return numero;
    }

    async obtenerTurnoAbierto(actorId)
    {
        const { data, error } = await this.db.rpc("turno_abierto_usuario", {
            p_id_usuario: this.actorEntero(actorId, "cajero")
        });

        if (error)
        {
            throw errorRpc(error, "No se pudo consultar el turno de caja. Aplica la migración 012_pos_ventas.sql");
        }

        return Array.isArray(data) ? data[0] || null : data || null;
    }

    async generarNumeroPedido()
    {
        const { data, error } = await this.db.rpc("siguiente_numero_pedido", {});

        if (error || !data)
        {
            throw errorRpc(error, "No se pudo generar el número de pedido. Aplica la migración 012_pos_ventas.sql");
        }

        return data;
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

            const subTotal = Math.round(cantidad * precio);
            const descuentoLinea = Math.round(descuento);

            if (descuentoLinea > subTotal)
            {
                throw new ValidationError("El descuento no puede superar el subtotal de la linea");
            }

            normalizados.push({
                id_producto: idProducto,
                cantidad,
                precio_unitario: Math.round(precio),
                costo_unitario: Number(producto.costo_preparacion) || 0,
                descuento: descuentoLinea,
                sub_total: subTotal,
                total: subTotal - descuentoLinea,
                observaciones: linea.observaciones ?? null
            });
        }

        return normalizados;
    }

    normalizarPagos(pagos)
    {
        if (!pagos)
        {
            // El cobro se registra en la accion pagar; crear no inventa pagos.
            return [];
        }

        return pagos.map((pago) => {
            const forma = String(pago?.forma_pago || "EFECTIVO").toUpperCase();
            const valor = Number(pago?.valor);
            const referencia = pago?.referencia != null
                ? String(pago.referencia).trim() || null
                : null;

            if (!FORMAS_PAGO.includes(forma))
            {
                throw new ValidationError(`La forma de pago debe ser una de: ${FORMAS_PAGO.join(", ")}`);
            }

            if (!Number.isFinite(valor) || !(valor > 0))
            {
                throw new ValidationError("El valor de cada pago debe ser mayor que cero");
            }

            if (METODOS_ELECTRONICOS.includes(forma) && !referencia)
            {
                throw new ValidationError(`La referencia es obligatoria para ${forma}`);
            }

            return {
                forma_pago: forma,
                valor: Number(valor.toFixed(2)),
                referencia
            };
        });
    }

    async obtenerProducto(id_producto)
    {
        const { data } = await this.db.consultarUno(
            "productos",
            { id_producto },
            "id_producto, nombre_producto, tipo_producto, precio_venta, costo_preparacion, stock_actual, activo"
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
function calcularTotales(detalles, datos = {}, env = {})
{
    const subtotal = detalles.reduce((acc, linea) => acc + linea.sub_total, 0);
    const descuento = detalles.reduce((acc, linea) => acc + linea.descuento, 0);
    const base = subtotal - descuento;

    // El cliente nunca define el impuesto ni el total: se derivan de los
    // detalles y de la tasa configurada en el Worker (IVA_PORCENTAJE).
    const tasa = datos.exento_impuesto === true
        ? 0
        : Math.max(0, Number(env.IVA_PORCENTAJE ?? 19)) / 100;
    const impuesto = Number((base * tasa).toFixed(2));

    return {
        subtotal: Math.round(subtotal),
        descuento: Math.round(descuento),
        impuesto,
        total: Math.round(base + impuesto)
    };
}

//------------------------------------//
// Resumen de pagos (fuente de verdad)
//------------------------------------//
function resumenFormaPago(pagos = [])
{
    const formas = [...new Set((pagos || [])
        .filter((pago) => pago.estado !== "ANULADO")
        .map((pago) => pago.forma_pago)
        .filter(Boolean))];

    if (formas.length > 1) return "MIXTO";
    return formas[0] || "EFECTIVO";
}

//------------------------------------//
// Rango de fechas del listado (YYYY-MM-DD)
//------------------------------------//
function enRangoFechas(fecha, desde, hasta)
{
    if (!desde && !hasta) return true;

    const dia = String(fecha || "").slice(0, 10);

    if (!dia) return false;
    if (desde && dia < String(desde).slice(0, 10)) return false;
    if (hasta && dia > String(hasta).slice(0, 10)) return false;

    return true;
}

//------------------------------------//
// Errores de RPC: se exponen solo mensajes de negocio
//------------------------------------//
function errorRpc(error, mensaje)
{
    const codigo = String(error?.code || "");
    const codigosNegocio = ["23514", "P0002", "22003", "22P02", "23505"];

    if (codigosNegocio.includes(codigo) && error?.message)
    {
        return new ValidationError(error.message);
    }

    return new ValidationError(mensaje);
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
