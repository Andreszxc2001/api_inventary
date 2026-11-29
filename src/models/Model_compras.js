//---------------------------------
// MODEL COMPRAS
//---------------------------------
// CRUD de compras + recepcion transaccional
// (lotes, stock, costo promedio y movimientos).
//---------------------------------
import { Supabase } from "../Services/supabase.js";
import { Articulo } from "./Model_articulos.js";
import { ValidationError } from "../config/config/errors.js";
import { llamarRpc } from "../functions/rpc.js";

const SELECT_COMPRA = "*, proveedores(*), detalle_compra(*, articulos(*))";
const ESTADOS_EDITABLES = ["BORRADOR"];
const CAMPOS_ARTICULO_NUEVO = [
    "nombre_articulo",
    "unidad",
    "sku",
    "codigo_barras",
    "id_categoria",
    "id_unidad",
    "precio_articulo",
    "stock_minimo",
    "descripcion",
    "controla_vencimiento",
    "permite_stock_negativo",
    "activo"
];

export class Compra
{
    constructor(env, token = null)
    {
        this.env = env;
        this.token = token;
        this.db = new Supabase(env, token);
    }

    //------------------------------
    // Crear compra con detalles
    //------------------------------
    async insertar(datos, detalles, actorId)
    {
        this.articulosCreados = [];

        try
        {
            const id = await this._insertar(datos, detalles, actorId);
            if (!id) await this.revertirArticulos(actorId);
            return id;
        }
        catch (error)
        {
            await this.revertirArticulos(actorId);
            throw error;
        }
    }

    async _insertar(datos, detalles, actorId)
    {
        const normalizados = await this.normalizarDetalles(detalles, actorId);
        const descuentoGlobal = validarDescuentoGlobal(datos.descuento_global, normalizados);
        const totales = calcularTotales(normalizados, descuentoGlobal);

        if (datos.estado && datos.estado !== "BORRADOR")
        {
            throw new ValidationError("Las compras se crean en BORRADOR; usa la accion pendiente para enviarla");
        }

        const { data, error } = await this.db.insertar("compras", {
            id_proveedor: datos.id_proveedor,
            numero_factura: datos.numero_factura ?? null,
            fecha_compra: datos.fecha_compra ?? new Date().toISOString(),
            estado: "BORRADOR",
            subtotal: totales.subtotal,
            descuento: totales.descuento,
            impuesto: totales.impuesto,
            total: totales.total,
            observaciones: datos.observaciones ?? null,
            url_factura_pdf: datos.url_factura_pdf ?? null,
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

        const rangos = [];

        if (limpios.fecha_desde)
        {
            rangos.push({ columna: "fecha_compra", operador: "gte", valor: limpios.fecha_desde });
            delete limpios.fecha_desde;
        }

        if (limpios.fecha_hasta)
        {
            rangos.push({ columna: "fecha_compra", operador: "lte", valor: limpios.fecha_hasta });
            delete limpios.fecha_hasta;
        }

        const orden = { columna: "fecha_compra", ascendente: false };
        let { data, error } = await this.db.consultar("compras", limpios, orden, null, SELECT_COMPRA, rangos);

        if (error)
        {
            const reintento = await this.db.consultar("compras", limpios, orden, null, "*", rangos);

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
        this.articulosCreados = [];

        try
        {
            return await this._actualizar(datos, detalles, actorId);
        }
        catch (error)
        {
            await this.revertirArticulos(actorId);
            throw error;
        }
    }

    //Si la compra falla, los articulos nuevos creados en el camino se eliminan para no dejar basura ni duplicados
    async revertirArticulos(actorId)
    {
        for (const id of this.articulosCreados || [])
        {
            await this.db.eliminarLogico("articulos", "id_articulo", id, actorId);
        }

        this.articulosCreados = [];
    }

    async _actualizar(datos, detalles, actorId)
    {
        const compra = await this.obtenerPorId(datos.id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        //Detalles y totales solo en BORRADOR; datos generales (factura, PDF, notas) hasta antes de cancelar
        const soloDatosGenerales = !Array.isArray(detalles) && datos.descuento_global === undefined;

        if (compra.estado === "CANCELADA")
        {
            throw new ValidationError("No se puede editar una compra cancelada");
        }

        if (!soloDatosGenerales && !ESTADOS_EDITABLES.includes(compra.estado))
        {
            throw new ValidationError("Solo se pueden editar los detalles de compras en estado BORRADOR");
        }

        if (datos.estado !== undefined && datos.estado !== compra.estado)
        {
            throw new ValidationError("Para cambiar el estado usa las acciones pendiente, recibir o cancelar");
        }

        const cambios = {
            actualizado_por: actorId
        };

        for (const campo of ["id_proveedor", "numero_factura", "fecha_compra", "observaciones", "url_factura_pdf"])
        {
            if (datos[campo] !== undefined)
            {
                cambios[campo] = datos[campo];
            }
        }

        if (Array.isArray(detalles))
        {
            const normalizados = await this.normalizarDetalles(detalles, actorId);
            const descuentoGlobal = validarDescuentoGlobal(datos.descuento_global, normalizados);
            const totales = calcularTotales(normalizados, descuentoGlobal);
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
            if (datos.descuento_global !== undefined)
            {
                const normalizados = await this.normalizarDetalles(compra.detalles || [], actorId);
                const descuentoGlobal = validarDescuentoGlobal(datos.descuento_global, normalizados);
                const totales = calcularTotales(normalizados, descuentoGlobal);

                Object.assign(cambios, {
                    subtotal: totales.subtotal,
                    descuento: totales.descuento,
                            impuesto: totales.impuesto,
                    total: totales.total
                });
            }

            const actual = await this.db.actualizar("compras", "id_compra", datos.id_compra, cambios);

            if (actual.error)
            {
                throw new ValidationError("No se pudo actualizar la compra");
            }
        }

        return datos.id_compra;
    }

    //------------------------------
    // Pasar de BORRADOR a PENDIENTE
    //------------------------------
    async marcarPendiente(id_compra, actorId)
    {
        const compra = await this.obtenerPorId(id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (compra.estado !== "BORRADOR")
        {
            throw new ValidationError("Solo se puede enviar a pendiente una compra en BORRADOR");
        }

        if (!Array.isArray(compra.detalles) || compra.detalles.length === 0)
        {
            throw new ValidationError("La compra debe tener al menos un detalle");
        }

        const { error } = await this.db.actualizar("compras", "id_compra", compra.id_compra, {
            estado: "PENDIENTE",
            actualizado_por: actorId
        });

        if (error)
        {
            throw new ValidationError("No se pudo cambiar el estado de la compra");
        }

        return compra.id_compra;
    }

    //------------------------------
    // Volver de PENDIENTE a BORRADOR (solo si nada fue recibido)
    //------------------------------
    async volverBorrador(id_compra, actorId)
    {
        const compra = await this.obtenerPorId(id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (compra.estado !== "PENDIENTE")
        {
            throw new ValidationError("Solo una compra PENDIENTE puede volver a BORRADOR");
        }

        if ((compra.detalles || []).some((linea) => Number(linea.cantidad_recibida || 0) > 0))
        {
            throw new ValidationError("La compra ya tiene mercancia recibida; no puede volver a BORRADOR");
        }

        const { error } = await this.db.actualizar("compras", "id_compra", compra.id_compra, {
            estado: "BORRADOR",
            actualizado_por: actorId
        });

        if (error)
        {
            throw new ValidationError("No se pudo devolver la compra a BORRADOR");
        }

        return compra.id_compra;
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

        if (!["BORRADOR", "CANCELADA"].includes(compra.estado))
        {
            throw new ValidationError("Solo se pueden eliminar compras en BORRADOR o CANCELADA");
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
        const texto = String(termino ?? "").trim().toLowerCase();

        if (!texto)
        {
            return [];
        }

        const orden = { columna: "fecha_compra", ascendente: false };
        let { data, error } = await this.db.consultar("compras", {}, orden, 200, SELECT_COMPRA);

        if (error)
        {
            const reintento = await this.db.consultar("compras", {}, orden, 200, "*");

            if (reintento.error)
            {
                return [];
            }

            data = reintento.data || [];
        }

        return (data || [])
            .filter((fila) => !fila.fecha_eliminacion)
            .filter((fila) =>
            {
                const proveedor = fila.proveedores || {};
                const valores = [
                    fila.id_compra,
                    fila.numero_factura,
                    fila.estado,
                    fila.observaciones,
                    proveedor.nombre_proveedor,
                    proveedor.numero_documento,
                    ...(fila.detalle_compra || []).map((linea) => linea.articulos?.nombre_articulo)
                ];

                return valores.some((valor) => String(valor ?? "").toLowerCase().includes(texto));
            })
            .map(normalizarCompra);
    }

    //------------------------------
    // Recibir compra
    // lotesInfo: { [id_detalle_compra]: { numero_lote, fecha_vencimiento } }
    //------------------------------
    async recibir(id_compra, actorId, lotesInfo = {})
    {
        const id = Number(id_compra);

        if (!Number.isInteger(id) || id <= 0)
        {
            throw new ValidationError("El campo id_compra no es valido");
        }

        try
        {
            await llamarRpc(this.db, "recibir_compra", {
                p_id_compra: id,
                p_items: lotesInfo && typeof lotesInfo === "object" ? lotesInfo : {},
                p_actor: actorId ?? null
            });
        }
        catch (error)
        {
            if (error?.codigoSql !== "PGRST202") throw error;
            return await this.recibirDirecto(id, actorId, lotesInfo);
        }

        return await this.obtenerPorId(id);
    }

    async recibirDirecto(id, actorId, lotesInfo = {})
    {
        const compra = await this.obtenerPorId(id);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (!["PENDIENTE", "RECIBIDA_PARCIAL"].includes(compra.estado))
        {
            throw new ValidationError("La operacion no es permitida en el estado actual de la compra");
        }

        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        const entradas = [];

        for (const [clave, info] of Object.entries(lotesInfo || {}))
        {
            const detalle = (compra.detalles || []).find((linea) => String(linea.id_detalle_compra) === String(clave));

            if (!detalle)
            {
                throw new ValidationError("El detalle indicado no existe en la compra");
            }

            const pendiente = Number(detalle.cantidad || 0) - Number(detalle.cantidad_recibida || 0);
            const cantidad = Number(info && info.cantidad);

            if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > pendiente + 0.0001)
            {
                throw new ValidationError("La cantidad a recibir debe estar entre 0.01 y " + pendiente);
            }

            const numeroLote = String(info?.numero_lote || "").trim();
            const fechaVencimiento = info?.fecha_vencimiento || null;
            const controlaVencimiento = Boolean(detalle.articulos && detalle.articulos.controla_vencimiento);

            if (controlaVencimiento && (!numeroLote || !fechaVencimiento || new Date(fechaVencimiento) < hoy))
            {
                throw new ValidationError("Los articulos con control de vencimiento requieren lote y fecha futura");
            }

            entradas.push({
                detalle,
                cantidad: redondear(cantidad, 4),
                numeroLote,
                fechaVencimiento
            });
        }

        if (!entradas.length)
        {
            throw new ValidationError("No hay cantidades pendientes por recibir");
        }

        for (const entrada of entradas)
        {
            const detalle = entrada.detalle;
            let idLote = detalle.id_lote || null;

            if (entrada.numeroLote || entrada.fechaVencimiento)
            {
                const lote = await this.db.insertar("lotes", {
                    id_articulo: detalle.id_articulo,
                    id_compra: id,
                    numero_lote: entrada.numeroLote || null,
                    fecha_vencimiento: entrada.fechaVencimiento || null,
                    cantidad_inicial: entrada.cantidad,
                    cantidad_disponible: entrada.cantidad,
                    costo_unitario: Number(detalle.precio_unitario || 0),
                    creado_por: actorId ?? null
                });

                if (lote.error || !lote.data || lote.data.length === 0)
                {
                    throw new ValidationError("No se pudo registrar el lote");
                }

                idLote = lote.data[0].id_lote;
            }

            const recibido = Number(detalle.cantidad_recibida || 0) + entrada.cantidad;
            const actualizado = await this.db.actualizar("detalle_compra", "id_detalle_compra", detalle.id_detalle_compra, {
                cantidad_recibida: recibido,
                id_lote: idLote,
                actualizado_por: actorId ?? null
            });

            if (actualizado.error)
            {
                throw new ValidationError("No se pudo actualizar el detalle de la compra");
            }

            const articulo = await this.db.consultarUno("articulos", { id_articulo: detalle.id_articulo }, "stock_actual");

            if (articulo.error || !articulo.data)
            {
                throw new ValidationError("El articulo de la compra no existe");
            }

            const stock = Number(articulo.data.stock_actual || 0) + entrada.cantidad;
            const actualizaStock = await this.db.actualizar("articulos", "id_articulo", detalle.id_articulo, {
                stock_actual: stock,
                actualizado_por: actorId ?? null
            });

            if (actualizaStock.error)
            {
                throw new ValidationError("No se pudo actualizar el stock");
            }

            const movimiento = await this.db.insertar("movimientos_inventario", {
                id_articulo: detalle.id_articulo,
                id_lote: idLote,
                tipo_movimiento: "COMPRA",
                cantidad: entrada.cantidad,
                costo_unitario: Number(detalle.precio_unitario || 0),
                referencia_tipo: "compra",
                referencia_id: id,
                creado_por: actorId
            });

            if (movimiento.error)
            {
                throw new ValidationError("No se pudo registrar el movimiento de inventario");
            }
        }

        const actualizada = await this.obtenerPorId(id);
        const restante = (actualizada.detalles || []).some((linea) => Number(linea.cantidad || 0) - Number(linea.cantidad_recibida || 0) > 0.0001);
        const cambios = {
            estado: restante ? "RECIBIDA_PARCIAL" : "RECIBIDA",
            actualizado_por: actorId ?? null
        };

        if (!restante)
        {
            cambios.fecha_recepcion = new Date().toISOString();
        }

        const cierra = await this.db.actualizar("compras", "id_compra", id, cambios);

        if (cierra.error)
        {
            throw new ValidationError("No se pudo actualizar el estado de la compra");
        }

        return await this.obtenerPorId(id);
    }

    //------------------------------
    // Cancelar compra (no recibida)
    //------------------------------
    async cancelar(id_compra, actorId, motivo = null)
    {
        const id = Number(id_compra);

        if (!Number.isInteger(id) || id <= 0)
        {
            throw new ValidationError("El campo id_compra no es valido");
        }

        try
        {
            await llamarRpc(this.db, "cancelar_compra", {
                p_id_compra: id,
                p_actor: actorId ?? null,
                p_motivo: motivo ?? null
            });
        }
        catch (error)
        {
            if (error?.codigoSql !== "PGRST202") throw error;
            return await this.cancelarDirecto(id, actorId, motivo);
        }

        return id;
    }

    async cancelarDirecto(id, actorId, motivo = null)
    {
        const compra = await this.obtenerPorId(id);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        if (compra.estado === "CANCELADA")
        {
            throw new ValidationError("La operacion ya fue aplicada anteriormente");
        }

        for (const detalle of compra.detalles || [])
        {
            const recibido = Number(detalle.cantidad_recibida || 0);

            if (recibido <= 0) continue;

            const articulo = await this.db.consultarUno("articulos", { id_articulo: detalle.id_articulo }, "stock_actual");

            if (articulo.data)
            {
                const stock = Math.max(0, Number(articulo.data.stock_actual || 0) - recibido);
                const actualizaStock = await this.db.actualizar("articulos", "id_articulo", detalle.id_articulo, {
                    stock_actual: stock,
                    actualizado_por: actorId ?? null
                });

                if (actualizaStock.error)
                {
                    throw new ValidationError("No se pudo revertir el stock");
                }
            }

            const actualizado = await this.db.actualizar("detalle_compra", "id_detalle_compra", detalle.id_detalle_compra, {
                cantidad_recibida: 0,
                actualizado_por: actorId ?? null
            });

            if (actualizado.error)
            {
                throw new ValidationError("No se pudo revertir el detalle de la compra");
            }

            const movimiento = await this.db.insertar("movimientos_inventario", {
                id_articulo: detalle.id_articulo,
                tipo_movimiento: "CANCELACION",
                cantidad: recibido,
                costo_unitario: Number(detalle.precio_unitario || 0),
                referencia_tipo: "compra",
                referencia_id: id,
                observacion: motivo || null,
                creado_por: actorId
            });

            if (movimiento.error)
            {
                throw new ValidationError("No se pudo registrar la cancelacion");
            }
        }

        const observaciones = [compra.observaciones, motivo ? "Cancelacion: " + motivo : null].filter(Boolean).join(" | ") || null;
        const cancelada = await this.db.actualizar("compras", "id_compra", id, {
            estado: "CANCELADA",
            observaciones,
            actualizado_por: actorId ?? null
        });

        if (cancelada.error)
        {
            throw new ValidationError("No se pudo cancelar la compra");
        }

        return id;
    }

    async crearArticulo(datos, actorId)
    {
        const valores = {};

        for (const campo of CAMPOS_ARTICULO_NUEVO)
        {
            if (datos[campo] !== undefined && datos[campo] !== null && String(datos[campo]).trim() !== "")
            {
                valores[campo] = datos[campo];
            }
        }

        const nombre = String(valores.nombre_articulo ?? "").trim();
        const unidad = String(valores.unidad ?? "").trim();

        if (!nombre)
        {
            throw new ValidationError("El nombre del articulo nuevo es obligatorio");
        }

        if (!unidad)
        {
            throw new ValidationError("La unidad del articulo nuevo es obligatoria");
        }

        valores.nombre_articulo = nombre;
        valores.unidad = unidad;

        const modeloArticulo = new Articulo(this.env, this.token);

        for (const [columna, etiqueta] of [["nombre_articulo", "ese nombre"], ["sku", "ese SKU"], ["codigo_barras", "ese codigo de barras"]])
        {
            if (valores[columna] && await modeloArticulo.verificar(columna, valores[columna]))
            {
                throw new ValidationError(`Ya existe un articulo con ${etiqueta}: ${valores[columna]}`);
            }
        }

        for (const campo of ["precio_articulo", "costo_promedio", "stock_minimo"])
        {
            if (valores[campo] === undefined) continue;

            const numero = Number(valores[campo]);

            if (!Number.isFinite(numero) || numero < 0)
            {
                throw new ValidationError(`El campo ${campo} del articulo nuevo no puede ser negativo`);
            }

            valores[campo] = numero;
        }

        for (const campo of ["controla_vencimiento", "permite_stock_negativo", "activo"])
        {
            if (valores[campo] === undefined) continue;

            valores[campo] = [true, 1, "1", "true"].includes(valores[campo]);
        }

        valores.creado_por = actorId ?? null;

        const id = await modeloArticulo.insertar(valores);

        if (!id)
        {
            throw new ValidationError("No se pudo crear el articulo nuevo");
        }

        (this.articulosCreados = this.articulosCreados || []).push(id);

        return id;
    }

    //------------------------------
    // Normalizar y validar detalles
    //------------------------------
    async normalizarDetalles(detalles, actorId)
    {
        if (!Array.isArray(detalles) || detalles.length === 0)
        {
            throw new ValidationError("La compra debe tener al menos un detalle");
        }

        const normalizados = [];
        const vistos = new Set();
        const nombresNuevos = new Set();

        for (const linea of detalles)
        {
            let idArticulo = linea && linea.id_articulo;
            const cantidad = Number(linea && linea.cantidad);
            const precio = Number(linea && linea.precio_unitario);
            const descuento = Number(linea?.descuento ?? 0);
            const tasaIva = Number(linea?.tasa_iva ?? 0);
            const impuesto = Number(linea?.impuesto ?? 0);

            if (!idArticulo && linea?.nuevo_articulo && typeof linea.nuevo_articulo === "object")
            {
                const nombreNuevo = String(linea.nuevo_articulo.nombre_articulo ?? "").trim().toLowerCase();

                if (nombresNuevos.has(nombreNuevo))
                {
                    throw new ValidationError("La compra no puede repetir el mismo articulo nuevo");
                }

                nombresNuevos.add(nombreNuevo);
                idArticulo = await this.crearArticulo(linea.nuevo_articulo, actorId);
            }

            if (!idArticulo)
            {
                throw new ValidationError("Cada detalle debe tener id_articulo o un articulo nuevo");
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

            if (!Number.isFinite(tasaIva) || tasaIva < 0 || tasaIva > 1)
            {
                throw new ValidationError("La tasa_iva debe estar entre 0 y 1 (por ejemplo 0.19)");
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

            // El IVA se calcula en el servidor a partir de la tasa de la linea.
            const ivaLinea = tasaIva > 0
                ? Number(((subTotal - descuento) * tasaIva).toFixed(2))
                : impuesto;

            normalizados.push({
                id_articulo: idArticulo,
                cantidad,
                precio_unitario: precio,
                descuento,
                tasa_iva: tasaIva,
                impuesto: ivaLinea,
                sub_total: Number(subTotal.toFixed(2)),
                total: Number((subTotal - descuento + ivaLinea).toFixed(2))
            });
        }

        return normalizados;
    }

    //------------------------------
    // Sugerencia de compra por stock bajo
    //------------------------------
    async sugerir(parametros = {})
    {
        const factor = Number(parametros.factor ?? 2);

        if (!Number.isFinite(factor) || factor < 1 || factor > 10)
        {
            throw new ValidationError("El factor de sugerencia debe estar entre 1 y 10");
        }

        const { data: articulos, error } = await this.db.consultar(
            "articulos",
            {},
            { columna: "stock_minimo", ascendente: false },
            200,
            "id_articulo,nombre_articulo,stock_actual,stock_minimo,costo_promedio,activo"
        );

        if (error)
        {
            throw new ValidationError("No se pudo consultar el inventario");
        }

        const bajos = (articulos || []).filter((articulo) =>
            articulo.activo !== false
            && Number(articulo.stock_minimo) > 0
            && Number(articulo.stock_actual ?? 0) <= Number(articulo.stock_minimo)
        );

        const { data: proveedores } = await this.db.consultar(
            "proveedores",
            {},
            { columna: "nombre_proveedor", ascendente: true },
            200,
            "id_proveedor,nombre_proveedor"
        );

        const nombresProveedor = new Map((proveedores || []).map((fila) => [String(fila.id_proveedor), fila.nombre_proveedor]));
        const grupos = new Map();

        for (const articulo of bajos)
        {
            const cantidad = redondear(Math.max(0, Number(articulo.stock_minimo) * factor - Number(articulo.stock_actual ?? 0)), 4);

            if (cantidad <= 0)
            {
                continue;
            }

            const ultimo = await this.ultimoProveedor(articulo.id_articulo, nombresProveedor);
            const clave = ultimo?.id_proveedor ? String(ultimo.id_proveedor) : "sin-proveedor";
            const grupo = grupos.get(clave) || {
                id_proveedor: ultimo?.id_proveedor ?? null,
                nombre_proveedor: ultimo?.nombre_proveedor ?? "Sin proveedor asignado",
                articulos: [],
                total_estimado: 0
            };

            const ultimoPrecio = Number(ultimo?.precio_unitario ?? articulo.costo_promedio ?? 0);
            grupo.articulos.push({
                id_articulo: articulo.id_articulo,
                nombre_articulo: articulo.nombre_articulo,
                stock_actual: Number(articulo.stock_actual ?? 0),
                stock_minimo: Number(articulo.stock_minimo),
                cantidad_sugerida: cantidad,
                ultimo_precio: ultimoPrecio
            });
            grupo.total_estimado = redondear(grupo.total_estimado + cantidad * ultimoPrecio, 2);
            grupos.set(clave, grupo);
        }

        const lista = Array.from(grupos.values());

        return {
            factor,
            total_articulos: lista.reduce((acc, grupo) => acc + grupo.articulos.length, 0),
            total_estimado: redondear(lista.reduce((acc, grupo) => acc + grupo.total_estimado, 0), 2),
            grupos: lista
        };
    }

    //------------------------------
    // Ultimo proveedor de un articulo
    //------------------------------
    async ultimoProveedor(id_articulo, nombresProveedor = new Map())
    {
        const { data: detalles } = await this.db.consultar(
            "detalle_compra",
            { id_articulo },
            { columna: "fecha_creacion", ascendente: false },
            20,
            "id_compra,precio_unitario,fecha_creacion"
        );

        const vistos = new Set();

        for (const detalle of detalles || [])
        {
            if (detalle.fecha_eliminacion || vistos.has(detalle.id_compra))
            {
                continue;
            }

            vistos.add(detalle.id_compra);

            const { data: compra } = await this.db.consultarUno(
                "compras",
                { id_compra: detalle.id_compra },
                "id_compra,id_proveedor,fecha_compra,estado"
            );

            if (compra && !compra.fecha_eliminacion && compra.estado !== "CANCELADA" && compra.id_proveedor)
            {
                return {
                    id_proveedor: compra.id_proveedor,
                    nombre_proveedor: nombresProveedor.get(String(compra.id_proveedor)) || null,
                    precio_unitario: detalle.precio_unitario,
                    fecha_compra: compra.fecha_compra
                };
            }
        }

        return null;
    }

    //------------------------------
    // Historial de precios de un articulo
    //------------------------------
    async historialPrecios(parametros = {})
    {
        const idArticulo = Number(parametros.id_articulo);

        if (!Number.isInteger(idArticulo) || idArticulo <= 0)
        {
            throw new ValidationError("El campo id_articulo no es valido");
        }

        const limite = Math.min(Math.max(Number(parametros.limite ?? 12), 1), 50);
        const umbral = Number(parametros.umbral ?? 10);

        if (!Number.isFinite(umbral) || umbral < 0)
        {
            throw new ValidationError("El umbral de alerta no es valido");
        }

        const { data: lineas, error } = await this.db.consultar(
            "detalle_compra",
            { id_articulo: idArticulo },
            { columna: "fecha_creacion", ascendente: false },
            limite * 2,
            "id_compra,id_articulo,precio_unitario,cantidad,fecha_creacion"
        );

        if (error)
        {
            throw new ValidationError("No se pudo consultar el historial de precios");
        }

        const compras = new Map();
        const filas = [];

        for (const linea of lineas || [])
        {
            if (linea.fecha_eliminacion)
            {
                continue;
            }

            let compra = compras.get(linea.id_compra);

            if (compra === undefined)
            {
                const consulta = await this.db.consultarUno(
                    "compras",
                    { id_compra: linea.id_compra },
                    "id_compra,id_proveedor,numero_factura,fecha_compra,estado"
                );
                compra = consulta.data;
                compras.set(linea.id_compra, compra);
            }

            if (!compra || compra.fecha_eliminacion || compra.estado === "CANCELADA")
            {
                continue;
            }

            filas.push({
                id_compra: compra.id_compra,
                id_proveedor: compra.id_proveedor,
                numero_factura: compra.numero_factura,
                fecha_compra: compra.fecha_compra ?? linea.fecha_creacion,
                precio_unitario: Number(linea.precio_unitario ?? 0),
                cantidad: Number(linea.cantidad ?? 0)
            });
        }

        filas.sort((a, b) => String(b.fecha_compra).localeCompare(String(a.fecha_compra)));
        const historial = filas.slice(0, limite).map((fila, indice) =>
        {
            const anterior = filas[indice + 1];
            const variacion = anterior && anterior.precio_unitario > 0
                ? redondear(((fila.precio_unitario - anterior.precio_unitario) / anterior.precio_unitario) * 100, 2)
                : null;

            return {
                ...fila,
                variacion_porcentual: variacion,
                alerta: variacion !== null && variacion > umbral
            };
        });

        return { id_articulo: idArticulo, umbral, historial };
    }

    //------------------------------
    // Articulos cuyo ultimo precio subio mas del umbral
    //------------------------------
    async alertasPrecio(parametros = {})
    {
        const umbral = Number(parametros.umbral ?? 10);
        const limite = Math.min(Math.max(Number(parametros.limite ?? 50), 1), 100);

        const { data: articulos, error } = await this.db.consultar(
            "articulos",
            {},
            { columna: "nombre_articulo", ascendente: true },
            limite * 2,
            "id_articulo,nombre_articulo,activo"
        );

        if (error)
        {
            throw new ValidationError("No se pudo consultar los articulos");
        }

        const alertas = [];

        for (const articulo of (articulos || []).filter((fila) => fila.activo !== false).slice(0, limite))
        {
            const historial = await this.historialPrecios({
                id_articulo: articulo.id_articulo,
                limite: 2,
                umbral
            });
            const [actual] = historial.historial;

            if (actual && actual.alerta)
            {
                alertas.push({
                    id_articulo: articulo.id_articulo,
                    nombre_articulo: articulo.nombre_articulo,
                    precio_actual: actual.precio_unitario,
                    precio_anterior: historial.historial[1]?.precio_unitario ?? null,
                    variacion_porcentual: actual.variacion_porcentual,
                    id_proveedor: actual.id_proveedor,
                    fecha_compra: actual.fecha_compra
                });
            }
        }

        return { umbral, alertas };
    }
}

//------------------------------------//
// Utilidades de totales
//------------------------------------//
function redondear(valor, decimales)
{
    const factor = 10 ** decimales;
    return Number((Math.round((Number(valor) || 0) * factor) / factor).toFixed(decimales));
}

function validarDescuentoGlobal(valor, detalles)
{
    const descuento = Number(valor ?? 0);

    if (!Number.isFinite(descuento) || descuento < 0)
    {
        throw new ValidationError("El descuento_global no puede ser negativo");
    }

    const base = redondear(
        detalles.reduce((acc, linea) => acc + linea.sub_total - linea.descuento, 0),
        2
    );

    if (descuento > base)
    {
        throw new ValidationError("El descuento_global no puede superar el subtotal menos los descuentos por linea");
    }

    return redondear(descuento, 2);
}

function calcularTotales(detalles, descuentoGlobal = 0)
{
    const totales = detalles.reduce((acc, linea) => ({
        subtotal: acc.subtotal + linea.sub_total,
        descuento: acc.descuento + linea.descuento,
        impuesto: acc.impuesto + linea.impuesto,
        total: acc.total + linea.total
    }), { subtotal: 0, descuento: 0, impuesto: 0, total: 0 });

    return {
        subtotal: redondear(totales.subtotal, 2),
        descuento: redondear(totales.descuento + descuentoGlobal, 2),
        impuesto: redondear(totales.impuesto, 2),
        total: redondear(totales.total - descuentoGlobal, 2)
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