//----------------------------------------------------------//
//Impoortaciones
//----------------------------------------------------------//
import { handleRequest } from './config/core/handler.js';


//-------------------------//
//Validacion de peticion
//-------------------------//
export default 
{
    async fetch(request, env, context) 
    {
        return handleRequest(request, env, context);
    }
};