//----------------------------//
// CONTROLADOR VENTAS
//----------------------------//
// Creacion de ventas, confirmacion (aplica inventario),
// cancelacion (revierte inventario) y pagos.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Venta } from "../models/Model_ventas.js";
import { Supabase } from "../Services/supabase.js";
import { obtenerActor } from "../functions/entrada.js";
import { DOCUMENTO_CONSUMIDOR_FINAL } from "../functions/documentos.js";

export const Controller_ventas =
{
    async process(request, env, context, metadata)
    {
        try
        {
            const method = request.method.toUpperCase();
            const tipoContenido = request.headers?.get("Content-Type") || "";
            const esFormData = tipoContenido.includes("multipart/form-data");
            const formData = esFormData ? await request.formData() : null;
            const body = esFormData
                ? Object.fromEntries(Array.from(formData.entries()).filter(([, valor]) => typeof valor === "string"))
                : method === "GET" ? {} : await leerBody(request);
            const query = leerQuery(request);
            const entrada = { ...body, ...query };

            for (const campo of ["detalles", "pagos"])
            {
                if (typeof entrada[campo] === "string" && entrada[campo].trim() !== "")
                {
                    try { entrada[campo] = JSON.parse(entrada[campo]); }
                    catch { throw new ValidationError(`El campo ${campo} no es un JSON valido`); }
                }
            }

            const action = entrada.action || "obtener";
            const actorId = obtenerActor(metadata);

            const requerido = permisoRequerido("ventas", action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Venta(env, metadata.access_token ?? null);

            switch (action)
            {
                case "crear":
                case "insertar":
                    return await crear(entrada, modelo, actorId, metadata);

                case "editar":
                case "actualizar":
                    return await editar(entrada, modelo, actorId);

                case "eliminar":
                    return await eliminar(entrada, modelo, actorId);

                case "buscar":
                    return await buscar(entrada, modelo);

                case "confirmar":
                    return await confirmar(entrada, modelo, actorId);

                case "cancelar":
                    return await cancelar(entrada, modelo, actorId);

                case "pago_crear":
                case "pago_insertar":
                    return await crearPago(entrada, modelo, actorId);

                case "pago_obtener":
                case "pago_listar":
                    return await obtenerPagos(entrada, modelo);

                case "pagar":
                    return await pagar(entrada, modelo, actorId);

                case "marcar_pagada":
                    return await marcarPagada(entrada, modelo, actorId);

                case "reabrir":
                    return await reabrir(entrada, modelo, actorId);

                case "subir_comprobante":
                    return await subirComprobante(entrada, formData, env, metadata, actorId);

                case "ticket":
                    return await ticket(entrada, modelo, metadata);

                case "buscar_productos":
                    return await buscarProductos(entrada, modelo);

                case "turno_actual":
                    return await turnoActual(modelo, actorId);

                case "obtener":
                case "listar":
                default:
                    return await obtener(entrada, modelo);
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


async function crear(entrada, modelo, actorId, metadata)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!Array.isArray(entrada.detalles) || entrada.detalles.length === 0)
    {
        throw new ValidationError("Debes enviar al menos un detalle para la venta");
    }

    const confirmar = entrada.confirmar === true
        || entrada.aplicar_inventario === true
        || entrada.estado_pedido === "CONFIRMADO";

    if (confirmar)
    {
        const permisoConfirmar = permisoRequerido("ventas", "confirmar");
        exigirPermiso(metadata, permisoConfirmar.modulo, permisoConfirmar.opcion, permisoConfirmar.permiso);
    }

    // Las ventas de salón siempre usan el cliente generico de la BD.
    // El id se resuelve por documento porque puede cambiar entre instalaciones.
    if (String(entrada.tipo_servicio || "").toUpperCase() === "MESA")
    {
        entrada.id_cliente = await resolverConsumidorFinal(modelo.db);
    }

    const id = await modelo.insertar(entrada, entrada.detalles, entrada.pagos, actorId, false);

    if (!id)
    {
        throw new ValidationError("Error al crear la venta");
    }

    if (!confirmar)
    {
        return ok(201, "Venta creada correctamente", { id_venta: id, confirmada: false });
    }

    await modelo.confirmar(id, actorId);
    return ok(201, "Venta creada y confirmada correctamente", { id_venta: id, confirmada: true });
}


async function editar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const id = await modelo.actualizar(entrada, entrada.detalles, actorId);

    return ok(200, "Venta actualizada correctamente", { id_venta: id });
}


async function eliminar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const id = entrada.id_venta || entrada.id;

    if (!id)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const eliminado = await modelo.eliminar(id, actorId);

    if (!eliminado)
    {
        throw new ValidationError("Error al eliminar la venta");
    }

    return ok(200, "Venta eliminada correctamente");
}


async function buscar(entrada, modelo)
{
    const termino = entrada.termino || entrada.search || "";

    if (!termino)
    {
        throw new ValidationError("El campo termino es obligatorio");
    }

    const data = await modelo.buscar(termino);

    return ok(200, "Busqueda realizada", data);
}


async function confirmar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const resultado = await modelo.confirmar(entrada.id_venta, actorId);

    return ok(200, "Venta confirmada e inventario aplicado", resultado);
}


async function cancelar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const id = await modelo.cancelar(entrada.id_venta, actorId, entrada.motivo ?? null);

    return ok(200, "Venta cancelada correctamente", { id_venta: id });
}


async function marcarPagada(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const resultado = await modelo.marcarPagada(entrada.id_venta, actorId);

    return ok(200, "Venta marcada como pagada correctamente", resultado);
}


async function reabrir(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const resultado = await modelo.reabrir(entrada.id_venta, actorId);

    return ok(200, "Venta reabierta correctamente", resultado);
}


async function crearPago(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const pago = entrada.pago && typeof entrada.pago === "object"
        ? entrada.pago
        : {
            forma_pago: entrada.forma_pago,
            valor: entrada.valor,
            referencia: entrada.referencia,
            id_turno: entrada.id_turno
        };

    const data = await modelo.insertarPago(entrada.id_venta, pago, actorId);

    return ok(201, "Pago registrado correctamente", data);
}


async function obtenerPagos(entrada, modelo)
{
    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const data = await modelo.obtenerPagos(entrada.id_venta);

    return ok(200, "Consulta realizada", data);
}


async function pagar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const pagos = entrada.pagos;

    if (pagos !== undefined && !Array.isArray(pagos))
    {
        throw new ValidationError("El campo pagos debe ser una lista");
    }

    const data = await modelo.pagar(entrada.id_venta, pagos || [], actorId);

    return ok(200, "Venta cobrada y entregada correctamente", data);
}


function limpiarNombreArchivo(nombre)
{
    const limpio = String(nombre || "comprobante")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "_")
        .replace(/^_+|_+$/g, "");

    return limpio || "comprobante";
}


function contentTypeComprobante(archivo, nombre)
{
    const mime = String(archivo.type || "").toLowerCase();

    if (mime) return mime;

    const extension = String(nombre || "").toLowerCase().split(".").pop();

    if (extension === "pdf") return "application/pdf";
    if (extension === "png") return "image/png";
    if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
    if (extension === "webp") return "image/webp";

    return "application/octet-stream";
}


async function guardarComprobante(archivo, idVenta, modelo, env, actorId)
{
    const nombreArchivo = String(archivo.name || "comprobante.pdf");
    const extension = nombreArchivo.toLowerCase().split(".").pop();
    const mime = String(archivo.type || "").toLowerCase();
    const extensiones = ["pdf", "png", "jpg", "jpeg", "webp"];
    const mimes = ["application/pdf", "image/png", "image/jpeg", "image/jpg", "image/webp"];

    if (!extensiones.includes(extension) && !mimes.includes(mime))
    {
        throw new ValidationError("El comprobante debe ser un PDF o una imagen PNG, JPG o WEBP");
    }

    if (archivo.size > 10 * 1024 * 1024)
    {
        throw new ValidationError("El comprobante no puede superar los 10 MB");
    }

    const bucket = (env.SUPABASE_STORAGE_BUCKET_FACTURAS || "facturas").trim();
    const storage = new Supabase(env, null, true);
    const ruta = `ventas/${idVenta}/comprobantes/${Date.now()}_${limpiarNombreArchivo(nombreArchivo)}`;
    const contenido = await archivo.arrayBuffer();

    const { error } = await storage.subirArchivo(bucket, ruta, contenido, {
        contentType: contentTypeComprobante(archivo, nombreArchivo)
    });

    if (error)
    {
        console.error("[Ventas] Error Storage:", bucket, ruta, error.message);
        throw new ValidationError(`No se pudo subir el comprobante al bucket "${bucket}": ${error.message}`);
    }

    const url = storage.obtenerUrlPublica(bucket, ruta);

    if (!url)
    {
        throw new ValidationError("No se pudo obtener la URL del comprobante");
    }

    const { error: errorBD } = await modelo.db.actualizar("ventas", "id_venta", idVenta, {
        comprobante_url: url,
        actualizado_por: actorId
    });

    if (errorBD)
    {
        console.error("[Ventas] Error guardando comprobante_url:", errorBD.message);
        throw new ValidationError(`El comprobante se subio pero no se pudo guardar la URL: ${errorBD.message}`);
    }

    return url;
}


async function subirComprobante(entrada, formData, env, metadata, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!formData)
    {
        throw new ValidationError("Envia el comprobante como multipart/form-data");
    }

    const archivo = formData.get("archivo_comprobante")
        || formData.get("archivo")
        || formData.get("comprobante");

    if (!archivo || typeof archivo === "string" || archivo.size === 0)
    {
        throw new ValidationError("No se envio ningun comprobante");
    }

    const idVenta = entrada.id_venta;

    if (!idVenta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const modelo = new Venta(env, metadata.access_token ?? null);
    const venta = await modelo.obtenerPorId(idVenta);

    if (!venta)
    {
        throw new ValidationError("La venta indicada no existe");
    }

    const url = await guardarComprobante(archivo, idVenta, modelo, env, actorId);

    return ok(200, "Comprobante subido correctamente", { comprobante_url: url });
}


async function resolverConsumidorFinal(db)
{
    const { data, error } = await db.consultar(
        "clientes",
        { numero_documento: DOCUMENTO_CONSUMIDOR_FINAL, fecha_eliminacion: null },
        null,
        1,
        "id_cliente"
    );

    if (error || !data || data.length === 0)
    {
        throw new ValidationError("No se encontro el cliente Consumidor Final en la base de datos");
    }

    return data[0].id_cliente;
}


async function ticket(entrada, modelo, metadata)
{
    if (!entrada.id_venta)
    {
        throw new ValidationError("El campo id_venta es obligatorio");
    }

    const data = await modelo.ticket(entrada.id_venta, metadata.usuario || null);

    return ok(200, "Ticket generado", data);
}


async function buscarProductos(entrada, modelo)
{
    const data = await modelo.buscarProductos({
        termino: entrada.termino || entrada.search || "",
        limite: entrada.limite,
        pagina: entrada.pagina
    });

    return ok(200, "Busqueda realizada", data);
}


async function turnoActual(modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const turno = await modelo.obtenerTurnoAbierto(actorId);

    return ok(200, turno ? "Turno abierto" : "No tienes un turno de caja abierto", turno);
}


async function obtener(entrada, modelo)
{
    if (entrada.id_venta)
    {
        const venta = await modelo.obtenerPorId(entrada.id_venta);

        if (!venta)
        {
            throw new ValidationError("La venta indicada no existe");
        }

        return ok(200, "Consulta realizada", venta);
    }

    const filtros = {};

    for (const campo of [
        "id_cliente", "id_caja", "estado_pedido", "tipo_servicio", "forma_pago",
        "creado_por", "numero_pedido", "fecha_desde", "fecha_hasta"
    ])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const data = await modelo.obtener(filtros);

    return ok(200, "Consulta realizada", data);
}
