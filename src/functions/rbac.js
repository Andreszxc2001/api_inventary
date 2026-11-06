//====================================================
// SISTEMA: API INVENTARIO
// MODULO: RBAC (permiso)
//====================================================
// Equivalente a `permiso->tienePermiso($modulo, $opcion, $permiso)`
// de casacloset (credenciales.php):
//  - El rol Administrador tiene acceso total (bypass).
//  - El resto valida sus credenciales por clave en BD.
//====================================================
import { AuthorizationError } from "../config/config/errors.js";
import { esAdministrador } from "./credenciales.js";

//------------------------------------//
//Verificar si el usuario tiene permiso
//------------------------------------//
export function tienePermiso(metadata, modulo, opcion, permiso)
{
    const { credenciales = {}, usuario = null } = metadata;

    //Bypass total para el rol administrador
    if (esAdministrador(usuario))
    {
        return true;
    }

    //Validar credenciales anidadas [modulo][opcion][permiso] = true
    if (!credenciales || typeof credenciales !== "object")
    {
        return false;
    }

    const opciones = credenciales[modulo];

    if (!opciones)
    {
        return false;
    }

    const acciones = opciones[opcion];

    if (!acciones)
    {
        return false;
    }

    return acciones[permiso] === true;
}


//------------------------------------//
//Exigir permiso o lanzar 403
//------------------------------------//
export function exigirPermiso(metadata, modulo, opcion, permiso)
{
    if (!tienePermiso(metadata, modulo, opcion, permiso))
    {
        throw new AuthorizationError(
            `No tienes permiso para acceder a ${modulo}.${opcion}.${permiso}`
        );
    }

    return true;
}