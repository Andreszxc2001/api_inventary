//---------------------------------
// MODEL COMPRAS
//---------------------------------
// CRUD de compras + recepcion transaccional
// (lotes, stock, costo promedio y movimientos).
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { ValidationError } from "../config/config/errors.js";

const SELECT_COMPRA = "*, proveedores(*), detalle_compra(*, articulos(*))";

export class Compra
{
    constructor(env, token = null)
    {
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Crear compra con detalles
    //------------------------------
    async insertar(datos, detalles, actorId)
    {
        const normalizados = await this.normalizarDetalles(detalles);
        const totales = calcularTotales(normalizados);

        const { data, error } = await this.db.insertar("compras", {
            id_proveedor: datos.id_proveedor,
            numero_factura: datos.numero_factura ?? null,
            fecha_compra: datos.fecha_compra ?? new Date().toISOString(),
            estado: datos.estado ?? "BORRADOR",
            subtotal: totales.subtotal,
            descuento: totales.descuento,
            impuesto: totales.impuesto,
            total: totales.total,
            observaciones: datos.observaciones ?? null,
            creado_por: actorId
        });

        if (error || !data || data.length === 0)
        {
            console.error("[Model Compras] Error al insertar:", error?.message);
            return false;
        }

        const id_compra = data[0].id_compra;

        const filas = normalizados.map((linea) => ({
            id_compra,
            id_articulo: linea.id_articulo,
            cantidad: linea.cantidad,
            precio_unitario: linea.precio_unitario,
            sub_total: linea.sub_total,
            descuento: linea.descuento,
            impuesto: linea.impuesto,
            total: linea.total,
            creado_por: actorId
        }));

        const insertados = filas.length
            ? await this.db.insertarVarios("detalle_compra", filas)
            : { data: [], error: null };

        if (insertados.error)
        {
            await this.db.eliminarLogico("compras", "id_compra", id_compra, actorId);
            throw new ValidationError("No se pudieron guardar los detalles de la compra");
        }

        return id_compra;
    }

    //------------------------------
    // Listar compras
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

        const orden = { columna: "fecha_compra", ascendente: false };
        let { data, error } = await this.db.consultar("compras", limpios, orden, null, SELECT_COMPRA);

        if (error)
        {
            const reintento = await this.db.consultar("compras", limpios, orden, null, "*");

            if (reintento.error)
            {
                return [];
            }

            data = reintento.data || [];
        }

        return (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .map(normalizarCompra);
    }

    //------------------------------
    // Consultar compra por id
    //------------------------------
    async obtenerPorId(id_compra)
    {
        let { data, error } = await this.db.consultar("compras", { id_compra }, null, 1, SELECT_COMPRA);

        if (error)
        {
            const reintento = await this.db.consultar("compras", { id_compra }, null, 1, "*");
            data = reintento.data;
            error = reintento.error;
        }

        if (error || !data || data.length === 0 || data[0].fecha_eliminacion)
        {
            return null;
        }

        return normalizarCompra(data[0]);
    }

    //------------------------------
    // Actualizar compra (solo no recibida)
    //------------------------------
    async actualizar(datos, detalles, actorId)
    {
        const compra = await this.obtenerPorId(datos.id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (!["BORRADOR", "PENDIENTE"].includes(compra.estado))
        {
            throw new ValidationError("Solo se pueden editar compras en estado BORRADOR o PENDIENTE");
        }

        const cambios = {
            actualizado_por: actorId
        };

        for (const campo of ["id_proveedor", "numero_factura", "fecha_compra", "estado", "observaciones"])
        {
            if (datos[campo] !== undefined)
            {
                cambios[campo] = datos[campo];
            }
        }

        if (Array.isArray(detalles))
        {
            const normalizados = await this.normalizarDetalles(detalles);
            const totales = calcularTotales(normalizados);
            const actual = await this.db.actualizar("compras", "id_compra", datos.id_compra, {
                ...cambios,
                subtotal: totales.subtotal,
                descuento: totales.descuento,
                impuesto: totales.impuesto,
                total: totales.total
            });

            if (actual.error)
            {
                throw new ValidationError("No se pudo actualizar la compra");
            }

            await this.db.eliminarLogicoVarios(
                "detalle_compra",
                { id_compra: datos.id_compra },
                actorId
            );

            const filas = normalizados.map((linea) => ({
                id_compra: datos.id_compra,
                id_articulo: linea.id_articulo,
                cantidad: linea.cantidad,
                precio_unitario: linea.precio_unitario,
                sub_total: linea.sub_total,
                descuento: linea.descuento,
                impuesto: linea.impuesto,
                total: linea.total,
                creado_por: actorId
            }));

            if (filas.length)
            {
                const insertados = await this.db.insertarVarios("detalle_compra", filas);

                if (insertados.error)
                {
                    throw new ValidationError("No se pudieron guardar los detalles de la compra");
                }
            }
        }
        else
        {
            const actual = await this.db.actualizar("compras", "id_compra", datos.id_compra, cambios);

            if (actual.error)
            {
                throw new ValidationError("No se pudo actualizar la compra");
            }
        }

        return datos.id_compra;
    }

    //------------------------------
    // Eliminado logico (solo no recibida)
    //------------------------------
    async eliminar(id_compra, actorId)
    {
        const compra = await this.obtenerPorId(id_compra);

        if (!compra)
        {
            return false;
        }

        if (!["BORRADOR", "PENDIENTE", "CANCELADA"].includes(compra.estado))
        {
            throw new ValidationError("No se puede eliminar una compra recibida");
        }

        const { data, error } = await this.db.eliminarLogico(
            "compras",
            "id_compra",
            id_compra,
            actorId
        );

        if (error || !data || data.length === 0)
        {
            return false;
        }

        await this.db.eliminarLogicoVarios("detalle_compra", { id_compra }, actorId);

        return true;
    }

    //------------------------------
    // Buscar compras
    //------------------------------
    async buscar(termino)
    {
        const { data, error } = await this.db.buscarenVarias(
            "compras",
            ["numero_factura", "observaciones"],
            termino,
            50,
            SELECT_COMPRA
        );

        if (error)
        {
            return [];
        }

        return (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .map(normalizarCompra);
    }

    //------------------------------
    // Recibir compra
    // lotesInfo: { [id_detalle_compra]: { numero_lote, fecha_vencimiento } }
    //------------------------------
    async recibir(id_compra, actorId, lotesInfo = {})
    {
        const compra = await this.obtenerPorId(id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (compra.estado === "RECIBIDA")
        {
            throw new ValidationError("La compra ya fue recibida. No se puede recibir dos veces");
        }

        if (compra.estado === "CANCELADA")
        {
            throw new ValidationError("La compra esta cancelada");
        }

        const detalles = (compra.detalles || []).filter((fila) => !fila.fecha_eliminacion);

        if (!detalles.length)
        {
            throw new ValidationError("La compra no tiene detalles para recibir");
        }

        let recibidas = 0;

        for (const detalle of detalles)
        {
            const pendiente = Number(detalle.cantidad) - Number(detalle.cantidad_recibida || 0);

            if (pendiente <= 0)
            {
                continue;
            }

            const articulo = await this.db.consultarUno(
                "articulos",
                { id_articulo: detalle.id_articulo },
                "id_articulo, nombre_articulo, stock_actual, costo_promedio"
            );

            if (!articulo.data)
            {
                throw new ValidationError(`El articulo ${detalle.id_articulo} ya no existe`);
            }

            const info = lotesInfo[detalle.id_detalle_compra] || lotesInfo[String(detalle.id_articulo)] || {};
            const numeroLote = info.numero_lote
                || detalle.numero_lote
                || `COMPRA-${id_compra}-${detalle.id_detalle_compra}`;

            const lote = await this.db.insertar("lotes", {
                id_articulo: detalle.id_articulo,
                id_compra,
                numero_lote: numeroLote,
                fecha_ingreso: new Date().toISOString(),
                fecha_vencimiento: info.fecha_vencimiento ?? null,
                cantidad_inicial: pendiente,
                cantidad_disponible: pendiente,
                costo_unitario: detalle.precio_unitario,
                estado: "DISPONIBLE",
                creado_por: actorId
            });

            if (lote.error || !lote.data || lote.data.length === 0)
            {
                throw new ValidationError("No se pudo crear el lote de la compra");
            }

            const stockActual = Number(articulo.data.stock_actual) || 0;
            const costoActual = Number(articulo.data.costo_promedio) || 0;
            const base = Math.max(stockActual, 0) + pendiente;
            const costoNuevo = base > 0
                ? ((Math.max(stockActual, 0) * costoActual) + (pendiente * Number(detalle.precio_unitario))) / base
                : Number(detalle.precio_unitario);

            const stock = await this.db.actualizar("articulos", "id_articulo", detalle.id_articulo, {
                stock_actual: stockActual + pendiente,
                costo_promedio: Number(costoNuevo.toFixed(4)),
                actualizado_por: actorId
            });

            if (stock.error)
            {
                throw new ValidationError("No se pudo actualizar el stock del articulo");
            }

            const movimiento = await this.db.insertar("movimientos_inventario", {
                id_articulo: detalle.id_articulo,
                id_producto: null,
                id_lote: lote.data[0].id_lote,
                tipo_movimiento: "COMPRA",
                cantidad: pendiente,
                costo_unitario: detalle.precio_unitario,
                referencia_tipo: "COMPRA",
                referencia_id: id_compra,
                observacion: `Recepcion compra ${compra.numero_factura || id_compra}`,
                creado_por: actorId
            });

            if (movimiento.error)
            {
                throw new ValidationError("No se pudo registrar el movimiento de inventario");
            }

            const detalleActualizado = await this.db.actualizar(
                "detalle_compra",
                "id_detalle_compra",
                detalle.id_detalle_compra,
                {
                    cantidad_recibida: Number(detalle.cantidad),
                    id_lote: lote.data[0].id_lote,
                    actualizado_por: actorId
                }
            );

            if (detalleActualizado.error)
            {
                throw new ValidationError("No se pudo actualizar el detalle de la compra");
            }

            recibidas++;
        }

        if (recibidas === 0)
        {
            throw new ValidationError("La compra no tiene cantidades pendientes por recibir");
        }

        await this.db.actualizar("compras", "id_compra", id_compra, {
            estado: "RECIBIDA",
            fecha_recepcion: new Date().toISOString(),
            actualizado_por: actorId
        });

        return await this.obtenerPorId(id_compra);
    }

    //------------------------------
    // Cancelar compra (no recibida)
    //------------------------------
    async cancelar(id_compra, actorId, motivo = null)
    {
        const compra = await this.obtenerPorId(id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (["RECIBIDA", "CANCELADA"].includes(compra.estado))
        {
            throw new ValidationError("La compra ya fue recibida o cancelada");
        }

        const actual = await this.db.actualizar("compras", "id_compra", id_compra, {
            estado: "CANCELADA",
            observaciones: motivo || compra.observaciones,
            actualizado_por: actorId
        });

        if (actual.error)
        {
            throw new ValidationError("No se pudo cancelar la compra");
        }

        return id_compra;
    }

    //------------------------------
    // Normalizar y validar detalles
    //------------------------------
    async normalizarDetalles(detalles)
    {
        if (!Array.isArray(detalles) || detalles.length === 0)
        {
            throw new ValidationError("La compra debe tener al menos un detalle");
        }

        const normalizados = [];
        const vistos = new Set();

        for (const linea of detalles)
        {
            const idArticulo = linea && linea.id_articulo;
            const cantidad = Number(linea && linea.cantidad);
            const precio = Number(linea && linea.precio_unitario);
            const descuento = Number(linea?.descuento ?? 0);
            const impuesto = Number(linea?.impuesto ?? 0);

            if (!idArticulo)
            {
                throw new ValidationError("Cada detalle debe tener id_articulo");
            }

            if (!(cantidad > 0))
            {
                throw new ValidationError("La cantidad de cada detalle debe ser mayor que cero");
            }

            if (!(precio >= 0))
            {
                throw new ValidationError("El precio_unitario no puede ser negativo");
            }

            if (descuento < 0 || impuesto < 0)
            {
                throw new ValidationError("El descuento y el impuesto no pueden ser negativos");
            }

            if (vistos.has(String(idArticulo)))
            {
                throw new ValidationError("La compra no puede repetir el mismo articulo");
            }

            vistos.add(String(idArticulo));

            const articulo = await this.db.consultarUno(
                "articulos",
                { id_articulo: idArticulo },
                "id_articulo"
            );

            if (!articulo.data)
            {
                throw new ValidationError(`El articulo ${idArticulo} no existe`);
            }

            const subTotal = cantidad * precio;

            if (descuento > subTotal)
            {
                throw new ValidationError("El descuento no puede superar el subtotal de la linea");
            }

            normalizados.push({
                id_articulo: idArticulo,
                cantidad,
                precio_unitario: precio,
                descuento,
                impuesto,
                sub_total: Number(subTotal.toFixed(2)),
                total: Number((subTotal - descuento + impuesto).toFixed(2))
            });
        }

        return normalizados;
    }
}

//------------------------------------//
// Totales de la compra
//------------------------------------//
function calcularTotales(detalles)
{
    const totales = detalles.reduce((acc, linea) => ({
        subtotal: acc.subtotal + linea.sub_total,
        descuento: acc.descuento + linea.descuento,
        impuesto: acc.impuesto + linea.impuesto,
        total: acc.total + linea.total
    }), { subtotal: 0, descuento: 0, impuesto: 0, total: 0 });

    return {
        subtotal: Number(totales.subtotal.toFixed(2)),
        descuento: Number(totales.descuento.toFixed(2)),
        impuesto: Number(totales.impuesto.toFixed(2)),
        total: Number(totales.total.toFixed(2))
    };
}

//------------------------------------//
// Normalizar fila de compra
//------------------------------------//
function normalizarCompra(fila)
{
    const { detalle_compra, ...compra } = fila;

    return {
        ...compra,
        detalles: (detalle_compra || []).filter((linea) => !linea.fecha_eliminacion)
    };
}
