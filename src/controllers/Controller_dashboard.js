//----------------------------//
// CONTROLADOR DASHBOARD
//----------------------------//
// GET /api/dashboard?widget=<nombre>&rango=<hoy|ayer|7d|mes|personalizado>
// Los widgets se calculan en PostgreSQL; aqui solo se validan filtros,
// se aplica RBAC y se cachea el resultado por usuario/rol/filtros.
//----------------------------//
import { leerQuery, ok, errorHandler } from "../functions/http.js";
import { exigirPermiso, tienePermiso } from "../functions/rbac.js";
import { permisoRequerido } from "../config/config/permissions.js";
import { ValidationError } from "../config/config/errors.js";
import { Dashboard } from "../models/Model_dashboard.js";
import { obtenerActor } from "../functions/entrada.js";

const WIDGETS = [
    "kpis",
    "serie",
    "productos",
    "servicios",
    "pagos",
    "categorias",
    "cajeros",
    "heatmap",
    "inventario",
    "compras",
    "costos",
    "caja",
    "rentabilidad",
    "ultimas_ventas"
];

//Un cajero sin permiso de reportes solo ve sus ventas/turnos del dia
const WIDGETS_PROPIOS = ["kpis", "serie", "caja", "ultimas_ventas"];

const ESTADOS_PERMITIDOS = ["PENDIENTE", "CONFIRMADO", "PREPARANDO", "LISTO", "ENTREGADO", "CANCELADO"];
const RANGOS = ["hoy", "ayer", "7d", "mes", "personalizado"];
const CACHE_NOMBRE = "dashboard-widgets-v1";
const CACHE_SEGUNDOS = 45;

export const Controller_dashboard =
{
    async process(request, env, context, metadata)
    {
        try
        {
            if (request.method.toUpperCase() !== "GET")
            {
                throw new ValidationError("El panel solo acepta peticiones GET");
            }

            const query = leerQuery(request);
            const widget = String(query.widget || "kpis").toLowerCase();
            const formato = String(query.formato || "json").toLowerCase();

            if (!["json", "csv"].includes(formato))
            {
                throw new ValidationError("El formato debe ser json o csv");
            }

            if (!WIDGETS.includes(widget))
            {
                throw new ValidationError(`Widget ${widget} no existe`);
            }

            const actorId = obtenerActor(metadata);
            const permiso = permisoRequerido("dashboard", widget);
            const filtros = normalizarFiltros(query, actorId, metadata);

            if (filtros.propio)
            {
                //Sin permiso de reportes: solo lectura de ventas propias o caja
                exigirPermiso(
                    metadata,
                    widget === "caja" ? "caja" : "ventas",
                    widget === "caja" ? "manage_cash" : "manage_sales",
                    "read"
                );
            }
            else
            {
                exigirPermiso(metadata, permiso.modulo, permiso.opcion, permiso.permiso);
            }

            const datos = await consultar(env, metadata, widget, filtros);

            if (formato === "csv")
            {
                const csv = aCsv(datos);
                return ok(200, "", csv, { meta: { widget, ...filtros } });
            }

            return ok(200, "", datos, { meta: { widget, ...filtros } });
        }
        catch (error)
        {
            return errorHandler(error, 400);
        }
    }
};


//------------------------------
// Consulta con cache por rol y filtros
//------------------------------
async function consultar(env, metadata, widget, filtros)
{
    const clave = await claveCache(metadata, widget, filtros);
    const cache = abrirCache();

    if (cache)
    {
        try
        {
            const guardado = await cache.match(clave);

            if (guardado)
            {
                const envelope = await guardado.json();

                if (envelope.ts && Date.now() - envelope.ts < CACHE_SEGUNDOS * 1000)
                {
                    return envelope.data;
                }
            }
        }
        catch
        {
            // Cache API no disponible: se consulta la BD directamente
        }
    }

    const modelo = new Dashboard(env, metadata.access_token ?? null);
    const datos = await modelo.widget(widget, filtros);

    if (cache)
    {
        try
        {
            await cache.put(clave, new Response(JSON.stringify({ ts: Date.now(), data: datos }), {
                headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SEGUNDOS}` }
            }));
        }
        catch
        {
            //No tumbar el widget si la cache esta llena o deshabilitada
        }
    }

    return datos;
}


function abrirCache()
{
    try
    {
        return typeof caches !== "undefined" ? caches.open(CACHE_NOMBRE) : null;
    }
    catch
    {
        return null;
    }
}


async function claveCache(metadata, widget, filtros)
{
    //La clave incluye usuario, rol, permisos y token: nunca se comparte
    //cache entre perfiles con privilegios distintos.
    const credenciales = metadata.credenciales?.reportes ?? {};
    const base = [
        metadata.usuario?.id_usuario ?? 0,
        metadata.usuario?.id_rol ?? 0,
        JSON.stringify(credenciales),
        filtros.usuario ?? 0,
        filtros.propio ? 1 : 0,
        widget,
        filtros.desde,
        filtros.hasta,
        filtros.granularidad,
        filtros.estados.join(","),
        await huella(metadata.access_token ?? "")
    ].join("|");

    const id = await huella(base);
    return new Request(`https://dashboard.invalid/widget?k=${id}`);
}


async function huella(texto)
{
    if (globalThis.crypto?.subtle)
    {
        const bytes = new TextEncoder().encode(texto);
        const resumen = await globalThis.crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(resumen)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
    }

    let hash = 2166136261;
    for (let i = 0; i < texto.length; i++)
    {
        hash ^= texto.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
}


//------------------------------
// Filtros de fecha (America/Bogota)
//------------------------------
function normalizarFiltros(query, actorId, metadata)
{
    const hoy = fechaBogota(new Date());
    const rango = String(query.rango || "hoy").toLowerCase();

    if (!RANGOS.includes(rango))
    {
        throw new ValidationError(`El rango debe ser uno de: ${RANGOS.join(", ")}`);
    }

    let desde = hoy;
    let hasta = hoy;
    const conFechas = (query.desde !== undefined && query.desde !== "") || (query.hasta !== undefined && query.hasta !== "");

    if (conFechas || rango === "personalizado")
    {
        desde = validarFecha(query.desde || hoy, "desde");
        hasta = validarFecha(query.hasta || desde, "hasta");
    }
    else if (rango === "ayer")
    {
        desde = sumarDias(hoy, -1);
        hasta = desde;
    }
    else if (rango === "7d")
    {
        desde = sumarDias(hoy, -6);
    }
    else if (rango === "mes")
    {
        desde = `${hoy.slice(0, 7)}-01`;
    }

    const dias = diasEntre(desde, hasta);

    if (dias < 1 || dias > 366)
    {
        throw new ValidationError("El rango maximo es de 366 dias");
    }

    const granularidad = String(query.granularidad || "dia").toLowerCase();

    if (!["dia", "hora"].includes(granularidad))
    {
        throw new ValidationError("La granularidad debe ser dia u hora");
    }

    const estados = query.estados
        ? String(query.estados).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
        : ["ENTREGADO"];

    if (!estados.length || estados.some((e) => !ESTADOS_PERMITIDOS.includes(e)))
    {
        throw new ValidationError(`Los estados permitidos son: ${ESTADOS_PERMITIDOS.join(", ")}`);
    }

    const puedeVerReportes = tienePermiso(
        metadata,
        "reportes",
        "view_reports",
        "read"
    );
    const widget = String(query.widget || "kpis").toLowerCase();
    const propio = !puedeVerReportes && WIDGETS_PROPIOS.includes(widget);

    if (propio)
    {
        //El cajero ve unicamente su turno y sus ventas del dia
        desde = hoy;
        hasta = hoy;
    }

    return {
        rango,
        desde,
        hasta,
        granularidad,
        estados,
        usuario: propio ? actorId : null,
        propio
    };
}


function fechaBogota(fecha)
{
    const partes = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Bogota",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(fecha);

    const valor = (tipo) => partes.find((p) => p.type === tipo)?.value ?? "";
    return `${valor("year")}-${valor("month")}-${valor("day")}`;
}


function validarFecha(valor, nombre)
{
    const texto = String(valor || "");

    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto))
    {
        throw new ValidationError(`El campo ${nombre} debe tener formato YYYY-MM-DD`);
    }

    const fecha = new Date(`${texto}T00:00:00Z`);

    if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== texto)
    {
        throw new ValidationError(`El campo ${nombre} no es una fecha valida`);
    }

    return texto;
}


function sumarDias(fecha, dias)
{
    const d = new Date(`${fecha}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
}


function diasEntre(desde, hasta)
{
    const a = new Date(`${desde}T00:00:00Z`).getTime();
    const b = new Date(`${hasta}T00:00:00Z`).getTime();
    return Math.round((b - a) / 86400000) + 1;
}


//------------------------------
// CSV generico para cualquier widget
//------------------------------
function aCsv(datos)
{
    const filas = convertirFilas(datos);

    if (!filas.length)
    {
        return "";
    }

    const columnas = [];
    filas.forEach((fila) => {
        Object.keys(fila).forEach((columna) => {
            if (!columnas.includes(columna)) columnas.push(columna);
        });
    });

    return [columnas.join(",")]
        .concat(filas.map((fila) => columnas.map((c) => celda(fila[c])).join(",")))
        .join("\r\n");
}


function convertirFilas(datos)
{
    if (Array.isArray(datos))
    {
        return datos.filter((fila) => fila && typeof fila === "object").map((fila) => aplanar(fila));
    }

    if (!datos || typeof datos !== "object")
    {
        return [];
    }

    const filas = [];

    for (const [clave, valor] of Object.entries(datos))
    {
        if (Array.isArray(valor))
        {
            valor.forEach((fila) => filas.push(aplanar(fila, clave)));
        }
        else if (valor && typeof valor === "object")
        {
            filas.push(aplanar(valor, clave));
        }
        else
        {
            filas.push({ seccion: clave, indicador: clave, valor });
        }
    }

    return filas;
}


function aplanar(fila, seccion = "")
{
    const resultado = seccion ? { seccion } : {};

    for (const [clave, valor] of Object.entries(fila || {}))
    {
        if (valor && typeof valor === "object" && !Array.isArray(valor))
        {
            for (const [subclave, subvalor] of Object.entries(valor))
            {
                resultado[`${clave}_${subclave}`] = subvalor;
            }
        }
        else
        {
            resultado[clave] = valor;
        }
    }

    return resultado;
}


function celda(valor)
{
    if (valor === null || valor === undefined) return "";
    const texto = String(valor).replace(/"/g, '""');
    return /[",\r\n]/.test(texto) ? `"${texto}"` : texto;
}
