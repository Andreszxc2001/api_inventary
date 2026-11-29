//----------------------------------------------------------//
//Impoortaciones
//----------------------------------------------------------//
import { CONTENT_TYPE, HEADERS } from '../config/constants.js';


//-------------------------//
//Validacion de respuesta
//-------------------------//
export function buildResponse({ status = 200, body = null, headers = {} }) 
{
    const responseHeaders = new Headers();
    const sinCuerpo = status === 204 || status === 205 || status === 304;

    if (!sinCuerpo)
    {
        responseHeaders.set(HEADERS.CONTENT_TYPE, CONTENT_TYPE.JSON);
    }

    for (const [key, value] of Object.entries(headers)) 
    {
        responseHeaders.set(key, value);
    }

    return new Response(sinCuerpo ? null : JSON.stringify(body), {
        status,
        headers: responseHeaders
    });
}
