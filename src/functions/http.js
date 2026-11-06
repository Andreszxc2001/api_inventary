//====================================================
// SISTEMA: API INVENTARIO
// MODULO: HTTP helpers
//====================================================
import { AppError } from "../config/config/errors.js";
import { HTTP_STATUS } from "../config/config/constants.js";

//------------------------------------//
//Leer body JSON de la request (seguro)
//------------------------------------//
export async function leerBody(request)
{
    const contentType = request?.headers?.get("Content-Type") || "";

    if (!contentType.includes("application/json"))
    {
        return {};
    }

    try
    {
        const body = await request.json();
        return body && typeof body === "object" ? body : {};
    }
    catch
    {
        return {};
    }
}


//------------------------------------//
//Leer params de la query string
//------------------------------------//
export function leerQuery(request)
{
    const url = new URL(request.url);
    const params = new URLSearchParams(url.search);
    const result = {};

    for (const [key, value] of params.entries())
    {
        result[key] = value;
    }

    return result;
}


//------------------------------------//
//Respuesta exitosa JSON
//------------------------------------//
export function ok(status = HTTP_STATUS.OK, message = "", data = null, extra = {})
{
    return {
        status,
        body: {
            success: true,
            message,
            data,
            ...extra
        }
    };
}


//------------------------------------//
//Manejo central de errores
//------------------------------------//
export function errorHandler(error, defaultStatus = HTTP_STATUS.INTERNAL_SERVER_ERROR)
{
    console.error("[Controller] Error:", error.message);

    if (error instanceof AppError)
    {
        return {
            status: error.statusCode,
            body: {
                success: false,
                error: error.message
            }
        };
    }

    return {
        status: defaultStatus,
        body: {
            success: false,
            error: error.message || "Ha ocurrido un error interno"
        }
    };
}