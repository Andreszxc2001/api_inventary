//----------------------------//
// CONTROLADOR COMPRAS
//----------------------------//
// CRUD de compras, recepcion (lotes + stock)
// y cancelacion.
//----------------------------//
import { leerBody, leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Compra } from "../models/Model_compras.js";
import { Supabase } from "../Services/supabase.js";
import { obtenerActor } from "../functions/entrada.js";

export const Controller_compras =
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

            //Con multipart los arrays llegan como texto JSON
            for (const campo of ["detalles", "lotes"])
            {
                if (typeof entrada[campo] === "string" && entrada[campo].trim() !== "")
                {
                    try { entrada[campo] = JSON.parse(entrada[campo]); }
                    catch { throw new ValidationError(`El campo ${campo} no es un JSON valido`); }
                }
            }

            //PDF opcional adjunto en crear/editar
            const archivoFactura = formData
                ? (formData.get("archivo_factura") || formData.get("archivo") || formData.get("factura"))
                : null;
            const pdf = archivoFactura && typeof archivoFactura !== "string" && archivoFactura.size > 0 ? archivoFactura : null;
            const action = entrada.action || "obtener";
            const actorId = obtenerActor(metadata);

            const requerido = permisoRequerido("compras", action === "borrador" ? "pendiente" : action);
            exigirPermiso(metadata, requerido.modulo, requerido.opcion, requerido.permiso);

            const modelo = new Compra(env, metadata.access_token ?? null);

            switch (action)
            {
                case "crear":
                case "insertar":
                    return await crear(entrada, modelo, actorId, pdf, env);

                case "editar":
                case "actualizar":
                    return await editar(entrada, modelo, actorId, pdf, env);

                case "eliminar":
                    return await eliminar(entrada, modelo, actorId);

                case "buscar":
                    return await buscar(entrada, modelo);

                case "recibir":
                    return await recibir(entrada, modelo, actorId);

                case "pendiente":
                    return await pendiente(entrada, modelo, actorId);

                case "borrador":
                    return ok(200, "Compra devuelta a borrador", {
                        id_compra: await modelo.volverBorrador(entrada.id_compra, actorId),
                        estado: "BORRADOR"
                    });

                case "cancelar":
                    return await cancelar(entrada, modelo, actorId);

                case "sugerir":
                    return await sugerir(entrada, modelo);

                case "historial_precios":
                    return await historialPrecios(entrada, modelo);

                case "alerta_precio":
                    return await alertaPrecio(entrada, modelo);

                case "subir_factura":
                    return await subirFactura(entrada, formData, env, metadata, actorId);

                case "test_storage":
                    return await testStorage(env, metadata);

                case "obtener":
                case "listar":
                    return await obtener(entrada, modelo);

                default:
                    throw new ValidationError(`La accion ${action} no es soportada`);
            }
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


async function crear(entrada, modelo, actorId, pdf, env)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_proveedor)
    {
        throw new ValidationError("El campo id_proveedor es obligatorio");
    }

    if (!Array.isArray(entrada.detalles) || entrada.detalles.length === 0)
    {
        throw new ValidationError("Debes enviar al menos un detalle para la compra");
    }

    const id = await modelo.insertar(entrada, entrada.detalles, actorId);

    if (!id)
    {
        throw new ValidationError("Error al crear la compra");
    }

    //La compra ya existe; si el PDF falla no se pierde, se avisa
    if (pdf)
    {
        try
        {
            const url = await guardarFacturaPdf(pdf, id, modelo, env, actorId);
            return ok(201, "Compra creada correctamente", { id_compra: id, url_factura_pdf: url });
        }
        catch (error)
        {
            return ok(201, "Compra creada, pero la factura PDF no se pudo subir", { id_compra: id, factura_error: error.message });
        }
    }

    return ok(201, "Compra creada correctamente", { id_compra: id });
}


async function editar(entrada, modelo, actorId, pdf, env)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const id = await modelo.actualizar(entrada, entrada.detalles, actorId);

    if (pdf)
    {
        try
        {
            const url = await guardarFacturaPdf(pdf, id, modelo, env, actorId);
            return ok(200, "Compra actualizada correctamente", { id_compra: id, url_factura_pdf: url });
        }
        catch (error)
        {
            return ok(200, "Compra actualizada, pero la factura PDF no se pudo subir", { id_compra: id, factura_error: error.message });
        }
    }

    return ok(200, "Compra actualizada correctamente", { id_compra: id });
}


async function eliminar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    const id = entrada.id_compra || entrada.id;

    if (!id)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const eliminado = await modelo.eliminar(id, actorId);

    if (!eliminado)
    {
        throw new ValidationError("Error al eliminar la compra");
    }

    return ok(200, "Compra eliminada correctamente");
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


async function recibir(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const lotes = entrada.lotes && typeof entrada.lotes === "object" ? entrada.lotes : {};
    const compra = await modelo.recibir(entrada.id_compra, actorId, lotes);

    return ok(200, "Compra recibida correctamente", compra);
}


async function cancelar(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const id = await modelo.cancelar(entrada.id_compra, actorId, entrada.motivo ?? null);

    return ok(200, "Compra cancelada correctamente", { id_compra: id });
}


async function pendiente(entrada, modelo, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!entrada.id_compra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const id = await modelo.marcarPendiente(entrada.id_compra, actorId);

    return ok(200, "Compra enviada a pendiente correctamente", { id_compra: id, estado: "PENDIENTE" });
}


async function sugerir(entrada, modelo)
{
    const datos = await modelo.sugerir({ factor: entrada.factor });

    return ok(200, "Sugerencia generada", datos);
}


async function historialPrecios(entrada, modelo)
{
    const datos = await modelo.historialPrecios({
        id_articulo: entrada.id_articulo,
        limite: entrada.limite,
        umbral: entrada.umbral
    });

    return ok(200, "Historial de precios obtenido", datos);
}


async function alertaPrecio(entrada, modelo)
{
    const datos = await modelo.alertasPrecio({ umbral: entrada.umbral, limite: entrada.limite });

    return ok(200, "Alertas de precio obtenidas", datos);
}


//------------------------------------//
// Facturas PDF (Supabase Storage)
//------------------------------------//
function limpiarNombre(nombre)
{
    const limpio = String(nombre || "factura.pdf")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "_")
        .replace(/^_+|_+$/g, "");

    return limpio || "factura.pdf";
}

async function guardarFacturaPdf(archivo, idCompra, modelo, env, actorId)
{
    const nombreArchivo = String(archivo.name || "factura.pdf");

    if (!nombreArchivo.toLowerCase().endsWith(".pdf"))
    {
        throw new ValidationError("El archivo debe ser un PDF");
    }

    if (archivo.size > 10 * 1024 * 1024)
    {
        throw new ValidationError("La factura PDF no puede superar los 10 MB");
    }

    const bucket = (env.SUPABASE_STORAGE_BUCKET_FACTURAS || "facturas").trim();

    //Cliente con service key: Storage tiene RLS propio y el JWT del usuario no puede escribir ahi
    const storage = new Supabase(env, null, true);
    const ruta = `compras/${idCompra}/${Date.now()}_${limpiarNombre(nombreArchivo)}`;
    const contenido = await archivo.arrayBuffer();

    const { error } = await storage.subirArchivo(bucket, ruta, contenido, {
        contentType: "application/pdf"
    });

    if (error)
    {
        console.error("[Compras] Error Storage:", bucket, ruta, error.message);
        throw new ValidationError(`No se pudo subir el PDF al bucket "${bucket}": ${error.message}`);
    }

    const url = storage.obtenerUrlPublica(bucket, ruta);

    if (!url)
    {
        throw new ValidationError("No se pudo obtener la URL de la factura");
    }

    const { error: errorBD } = await modelo.db.actualizar("compras", "id_compra", idCompra, {
        url_factura_pdf: url,
        actualizado_por: actorId
    });

    if (errorBD)
    {
        console.error("[Compras] Error guardando url_factura_pdf:", errorBD.message);
        throw new ValidationError(`El PDF se subio pero no se pudo guardar la URL: ${errorBD.message}`);
    }

    return url;
}


async function subirFactura(entrada, formData, env, metadata, actorId)
{
    if (!actorId)
    {
        throw new ValidationError("No se pudo identificar al usuario autenticado");
    }

    if (!formData)
    {
        throw new ValidationError("Envia el PDF como multipart/form-data");
    }

    const archivo = formData.get("archivo_factura") || formData.get("archivo") || formData.get("factura");

    if (!archivo || typeof archivo === "string")
    {
        throw new ValidationError("No se envio ningun archivo");
    }

    const idCompra = entrada.id_compra;

    if (!idCompra)
    {
        throw new ValidationError("El campo id_compra es obligatorio");
    }

    const modelo = new Compra(env, metadata.access_token ?? null);
    const compra = await modelo.obtenerPorId(idCompra);

    if (!compra)
    {
        throw new ValidationError("La compra indicada no existe");
    }

    const url = await guardarFacturaPdf(archivo, idCompra, modelo, env, actorId);

    return ok(200, "Factura subida correctamente", { url_factura_pdf: url });
}


async function testStorage(env, metadata)
{
    const bucket = (env.SUPABASE_STORAGE_BUCKET_FACTURAS || "facturas").trim();
    const storage = new Supabase(env, null, true);
    const ruta = `test/${Date.now()}_test.txt`;

    const { error } = await storage.subirArchivo(bucket, ruta, "prueba " + new Date().toISOString(), {
        contentType: "text/plain"
    });

    if (error)
    {
        return ok(500, "Error al subir archivo de prueba", {
            bucket,
            tiene_service_key: Boolean(env.SUPABASE_SERVICE_KEY),
            error: error.message
        });
    }

    return ok(200, "Storage funciona correctamente", { bucket, archivo: ruta, url: storage.obtenerUrlPublica(bucket, ruta) });
}


async function obtener(entrada, modelo)
{
    if (entrada.id_compra)
    {
        const compra = await modelo.obtenerPorId(entrada.id_compra);

        if (!compra)
        {
            throw new ValidationError("La compra indicada no existe");
        }

        return ok(200, "Consulta realizada", compra);
    }

    const filtros = {};

    for (const campo of ["id_proveedor", "estado", "numero_factura", "fecha_desde", "fecha_hasta"])
    {
        if (entrada[campo] !== undefined && entrada[campo] !== "")
        {
            filtros[campo] = entrada[campo];
        }
    }

    const data = await modelo.obtener(filtros);

    return ok(200, "Consulta realizada", data);
}