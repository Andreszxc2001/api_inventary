//----------------------------------------------------------//
//Impoortaciones
//----------------------------------------------------------//
import { validatePayload } from '../security/payload.js';
import { createAuth } from '../../auth/auth.js';
import { AppError, AuthenticationError, ValidationError } from '../config/errors.js';
import { createRateLimiter } from '../security/ratelimit.js';
import { Controller_usuarios } from '../../controllers/Controller_usuarios.js';
import { Controller_roles } from '../../controllers/Controller_roles.js';
import { Controller_permisos } from '../../controllers/Controller_permisos.js';
import { Controller_modulos } from '../../controllers/Controller_modulos.js';
import { Controller_opciones } from '../../controllers/Controller_opciones.js';
import { Controller_tokens } from '../../controllers/Controller_tokens.js';
import { Controller_rpmo } from '../../controllers/Controller_rpmo.js';
import { Controller_clientes } from '../../controllers/Controller_clientes.js';
import { Controller_proveedores } from '../../controllers/Controller_proveedores.js';
import { Controller_articulos } from '../../controllers/Controller_articulos.js';
import { Controller_categorias } from '../../controllers/Controller_categorias.js';
import { Controller_unidades } from '../../controllers/Controller_unidades.js';
import { Controller_productos } from '../../controllers/Controller_productos.js';
import { Controller_compras } from '../../controllers/Controller_compras.js';
import { Controller_ventas } from '../../controllers/Controller_ventas.js';
import { Controller_caja } from '../../controllers/Controller_caja.js';
import { Controller_movimientos } from '../../controllers/Controller_movimientos.js';

const routes = new Map();

//Instancia unica del limitador de intentos de login
const loginLimiter = createRateLimiter();


//-------------------------//
//Respuesta de error segura
//-------------------------//
function errorResponse(error, defaultStatus)
{
    if (error instanceof AppError) {
        return {
            status: error.statusCode,
            body: {
                error: error.message
            }
        };
    }

    return {
        status: defaultStatus,
        body: {
            error: 'Ha ocurrido un error interno'
        }
    };
}


//-------------------------//
//Validar metodo
//-------------------------//
export function registerRoute(method, path, handler)
{
    const key = `${method.toUpperCase()}:${path}`;
    routes.set(key, handler);
}


//-------------------------//
//Validacion de request
//-------------------------//
export async function routeRequest(request, env, context, metadata)
{
    const { method, path } = metadata;
    const key = `${method}:${path}`;

    const handler = routes.get(key);

    if (!handler)
    {
        return {
            status: 404,
            body: {
                error: 'Route not found'
            }
        };
    }

    return await handler(request, env, context, metadata);
}

//-------------------------//
//Crear sesion (usuario + credenciales)
//-------------------------//
async function requireAuth(request, env, metadata) {
    const auth = createAuth(env);
    const sesion = await auth.cargar_sesion(request);

    return {
        ...metadata,
        auth_user: sesion.auth_user,
        usuario: sesion.usuario,
        credenciales: sesion.credenciales,
        access_token: sesion.token
    };
}

//-------------------------//
//Validar token y ejecutar controlador
//-------------------------//
async function processPrivateRequest(request, env, context, metadata, controller)
{
    const securedMetadata = await requireAuth(request, env, context, metadata);

    return await controller.process(request, env, context, securedMetadata);
}



//-------------------------//
//Ruta #1: login
//-------------------------//
registerRoute('POST', '/api/auth/login', async (request, env) => {
    try {
        const body = await validatePayload(request);

        if (!body.email || !body.password) {
            throw new ValidationError('Los campos email y password son obligatorios');
        }

        loginLimiter.configure(env);
        loginLimiter.isAllowed(request, body.email);

        const auth = createAuth(env);
        const session = {};
        const loginResult = await auth.login(body.email, body.password, session);

        if (!loginResult.success) {
            loginLimiter.registerFailure(request, body.email);
            throw new AuthenticationError(loginResult.message || 'Credenciales invalidas');
        }

        loginLimiter.registerSuccess(request, body.email);
        loginLimiter.cleanup();

        return {
            status: 200,
            body: {
                success: true,
                user: session.user_data,
                token: session.access_token
            }
        };
    } catch (error) {
        return errorResponse(error, 401);
    }
});


//-------------------------//
//Ruta #2: Obtener usuario autenticado + credenciales
//-------------------------//
registerRoute('GET', '/api/auth/me', async (request, env, context, metadata) => {
    try {
        const sesion = await requireAuth(request, env, metadata);

        return {
            status: 200,
            body: {
                success: true,
                user: sesion.auth_user,
                usuario: sesion.usuario,
                credenciales: sesion.credenciales
            }
        };
    } catch (error) {
        return errorResponse(error, 401);
    }
});


//-------------------------//
//Ruta #3: Cerrar sesion
//-------------------------//
registerRoute('POST', '/api/auth/logout', async (request, env) => {
    try {
        const auth = createAuth(env);
        const token = auth.obtener_token_desde_request(request);
        await auth.cerrar_sesion_por_token(token);

        return {
            status: 200,
            body: {
                success: true,
                message: 'Sesion cerrada correctamente'
            }
        };
    } catch (error) {
        return errorResponse(error, 401);
    }
});


//#####################################################################
//RUTAS CRUD POR ENTIDAD (POST + GET)
//#####################################################################


//-------------------------//
//Usuarios
//-------------------------//
registerRoute('POST', '/api/usuarios', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_usuarios);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/usuarios', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_usuarios);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Roles
//-------------------------//
registerRoute('POST', '/api/roles', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_roles);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/roles', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_roles);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Permisos
//-------------------------//
registerRoute('POST', '/api/permisos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_permisos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/permisos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_permisos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Modulos
//-------------------------//
registerRoute('POST', '/api/modulos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_modulos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/modulos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_modulos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Opciones
//-------------------------//
registerRoute('POST', '/api/opciones', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_opciones);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/opciones', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_opciones);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Tokens
//-------------------------//
registerRoute('POST', '/api/tokens', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_tokens);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/tokens', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_tokens);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//RPMO (Asignacion de permisos por rol)
//-------------------------//
registerRoute('POST', '/api/rpmo', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_rpmo);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/rpmo', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_rpmo);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Clientes (CRUD + detalles)
//-------------------------//
registerRoute('POST', '/api/clientes', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_clientes);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/clientes', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_clientes);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Proveedores (CRUD + detalles)
//-------------------------//
registerRoute('POST', '/api/proveedores', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_proveedores);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/proveedores', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_proveedores);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Articulos / Inventario
//-------------------------//
registerRoute('POST', '/api/articulos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_articulos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/articulos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_articulos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});

//Alias usado por algunos clientes que llaman al modulo completo
registerRoute('POST', '/api/inventario', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_articulos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/inventario', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_articulos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Categorias
//-------------------------//
registerRoute('POST', '/api/categorias', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_categorias);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/categorias', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_categorias);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Unidades de medida
//-------------------------//
registerRoute('POST', '/api/unidades', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_unidades);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/unidades', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_unidades);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Productos + recetas + produccion
//-------------------------//
registerRoute('POST', '/api/productos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_productos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/productos', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_productos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Compras + recepcion
//-------------------------//
registerRoute('POST', '/api/compras', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_compras);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/compras', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_compras);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Ventas + pagos + confirmacion
//-------------------------//
registerRoute('POST', '/api/ventas', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_ventas);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/ventas', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_ventas);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Caja + turnos + movimientos
//-------------------------//
registerRoute('POST', '/api/caja', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_caja);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/caja', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_caja);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Movimientos de inventario
//-------------------------//
registerRoute('POST', '/api/movimientos-inventario', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_movimientos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});
registerRoute('GET', '/api/movimientos-inventario', async (request, env, context, metadata) => {
    try {
        return await processPrivateRequest(request, env, context, metadata, Controller_movimientos);
    } catch (error) {
        return errorResponse(error, 400);
    }
});


//-------------------------//
//Tomy: chat con Mistral (solo prompt de sistema, sin datos)
//-------------------------//
const TOMY_SYSTEM_DEFAULT = [
    'Eres "Tomy", el asistente virtual de Noventra.',
    'Respondes en español, de forma breve, cercana y natural, como una persona real.',
    'No tienes acceso a la base de datos ni a datos reales: nunca inventes cifras, stock, ventas ni clientes.',
    'Solo respondes con el contexto del prompt de sistema y orientas al usuario sobre cómo usar la plataforma.',
    'Si te piden datos reales, indica en qué sección del sistema puede consultarlos.',
    'FORMATO: escribe en texto plano, sin Markdown. No uses asteriscos (*), negritas, cursivas, backticks ni encabezados.',
    'Si necesitas enumerar, usa 1., 2., 3. en líneas separadas. Habla de forma humana, sin sonar robótico.'
].join('\n');

//---------------------------------------------------------//
// Quita el formato Markdown de la respuesta de Mistral para
// que Tomy responda en texto plano y con tono humano.
//---------------------------------------------------------//
function limpiarFormato(texto)
{
    return String(texto || '')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/^\s*[-*]\s+/gm, '• ')
        .replace(/\*\*/g, '')
        .replace(/__/g, '')
        .replace(/\*/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function normalizarMensajes(mensajes)
{
    if (!Array.isArray(mensajes)) return [];

    return mensajes
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-12)
        .map((m) => ({
            role: m.role,
            content: m.content.slice(0, 2000)
        }));
}

registerRoute('POST', '/api/tomy', async (request, env) => {
    try {
        const body = await validatePayload(request, 256 * 1024);
        const mensajes = normalizarMensajes(body.messages);

        if (!mensajes.length) {
            throw new ValidationError('Debes enviar al menos un mensaje');
        }

        if (!env.MISTRAL_KEY) {
            throw new AppError('Falta configurar MISTRAL_KEY en .dev.vars', 500);
        }

        const system = typeof body.system === 'string' && body.system.trim()
            ? body.system.slice(0, 6000)
            : TOMY_SYSTEM_DEFAULT;

        const url = env.MISTRAL_URL || 'https://api.mistral.ai/v1/chat/completions';
        const respuesta = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + env.MISTRAL_KEY
            },
            body: JSON.stringify({
                model: env.MISTRAL_MODEL || 'open-mistral-7b',
                messages: [{ role: 'system', content: system }, ...mensajes],
                temperature: 0.3,
                max_tokens: 600
            })
        });

        if (!respuesta.ok) {
            const detalle = await respuesta.text();
            console.error('Mistral error:', respuesta.status, detalle);
            throw new AppError('Mistral no respondió correctamente. Revisa MISTRAL_KEY.', 502);
        }

        const data = await respuesta.json();
        const reply = data
            && data.choices
            && data.choices[0]
            && data.choices[0].message
            && data.choices[0].message.content;

        if (!reply) {
            throw new AppError('Mistral devolvió una respuesta vacía', 502);
        }

        const respuestaFinal = limpiarFormato(reply);

        if (!respuestaFinal) {
            throw new AppError('Mistral devolvió una respuesta vacía', 502);
        }

        return {
            status: 200,
            body: {
                success: true,
                reply: respuestaFinal
            }
        };
    } catch (error) {
        return errorResponse(error, 502);
    }
});