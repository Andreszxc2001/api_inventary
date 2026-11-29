//====================================================
// SISTEMA: NOVENTRA
// MODULO: MAPA DE PERMISOS POR RECURSO
//====================================================
// El catalogo JSON es la unica fuente de verdad: lo consume
// el Worker (aqui), el front (public/assets/js) y el seed SQL.
// No duplicar modulos, opciones ni acciones en este archivo.
//====================================================
import catalogo from '../../../public/assets/js/catalogo_permisos.json';

export const CATALOGO_PERMISOS = catalogo;

//Modulo/opcion que protege cada recurso (derivado del catalogo)
export const RECURSOS = {};

for (const modulo of catalogo.modulos)
{
    for (const opcion of modulo.opciones || [])
    {
        for (const recurso of opcion.recursos || [])
        {
            RECURSOS[recurso] = { modulo: modulo.clave, opcion: opcion.clave };
        }
    }
}

//Acciones del controlador -> clave de permiso
export const ACCIONES = { ...catalogo.acciones };

//Claves de permiso disponibles (create/read/update/delete)
export const CLAVES_PERMISO = catalogo.permisos.map(p => p.clave);

//------------------------------------//
//Obtener permiso requerido (modulo,opcion,permiso)
//------------------------------------//
export function permisoRequerido(entidad, accion)
{
    const recurso = RECURSOS[entidad] || { modulo: 'settings', opcion: 'manage_users' };
    const permiso = ACCIONES[accion] || 'read';

    return {
        modulo: recurso.modulo,
        opcion: recurso.opcion,
        permiso
    };
}