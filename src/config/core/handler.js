//----------------------------------------------------------//
//Impoortaciones
//----------------------------------------------------------//
import { routeRequest } from './router.js';
import { buildResponse } from './response.js';
import { logRequest } from '../logging/logger.js';
import { startTimer, endTimer } from '../logging/timer.js';
import { generateRequestId } from '../utils/uuid.js';
import { AppError } from '../config/errors.js';
import { validateMethod } from '../security/method.js';
import { validateDomain } from '../security/domain.js';
import { validateCors, buildCorsHeaders } from '../security/cors.js';
import { validateApiKey } from '../security/apikey.js';

//Metodos aceptados por la API
const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'];


//-------------------------//
//Convertir valor de env a lista
//-------------------------//
function parseList(value)
{
    if (!value) return [];

    if (Array.isArray(value)) {
        return value.map((item) => String(item).trim()).filter(Boolean);
    }

    return String(value)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

//-------------------------//
//Headers de seguridad de la respuesta
//-------------------------//
function buildSecurityHeaders(env)
{
    const origins = parseList(env.ALLOWED_ORIGINS);

    return {
        ...buildCorsHeaders(origins),
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
        'Cache-Control': 'no-store'
    };
}

//-------------------------//
//Middleware de seguridad
//-------------------------//
function runSecurityMiddleware(request, env)
{
    validateMethod(request, ALLOWED_METHODS);

    const domains = parseList(env.ALLOWED_DOMAINS);
    if (domains.length > 0) {
        validateDomain(request, domains);
    }

    const origins = parseList(env.ALLOWED_ORIGINS);
    if (origins.length > 0) {
        validateCors(request, origins);
    }

    const apiKeys = parseList(env.API_KEYS);
    if (apiKeys.length > 0) {
        validateApiKey(request, apiKeys);
    }
}

//-------------------------//
//Validacion de peticion
//-------------------------//
export async function handleRequest(request, env, context)
{
    //variables
    const requestId = generateRequestId();
    const timer = startTimer();

    try
        {
                const url = new URL(request.url);
                const method = request.method;
                const path = url.pathname;

                //Respuesta preflight
                if (method === 'OPTIONS') {
                    const duration = endTimer(timer);

                    logRequest({
                        requestId,
                        method,
                        path,
                        status: 204,
                        duration
                    });

                    return buildResponse({
                        status: 204,
                        body: null,
                        headers: buildSecurityHeaders(env)
                    });
                }

                //Middleware de seguridad
                runSecurityMiddleware(request, env);

                const result = await routeRequest(request, env, context, {
                    requestId,
                    method,
                    path,
                    url
                });

                const duration = endTimer(timer);

                logRequest({
                    requestId,
                    method,
                    path,
                    status: result.status,
                    duration
                });

                return buildResponse({
                    ...result,
                    headers: buildSecurityHeaders(env)
                });
            }
    catch (error)
            {
                console.error('[Handler] Error al procesar la solicitud');
                const duration = endTimer(timer);

                logRequest({
                    requestId,
                    method: request.method,
                    path: new URL(request.url).pathname,
                    status: error.statusCode || 500,
                    duration,
                    error: error.message
                });

                const status = error instanceof AppError ? error.statusCode : 500;
                const body = error instanceof AppError
                    ? { error: error.message }
                    : { error: 'Internal server error' };

                return buildResponse({
                    status,
                    body,
                    headers: buildSecurityHeaders(env)
                });
            }
}