//====================================================
// SISTEMA: API INVENTARIO
// MODULO: MAPA DE PERMISOS POR RECURSO
//====================================================
// Relaciona cada entidad del API con la CLAVE de
// (modulo, opcion) en la base de datos y la accion
// con la CLAVE del permiso (create/read/update/delete).
//====================================================

//Modulo/opcion que protege cada recurso
export const RECURSOS = {
    usuarios:   { modulo: 'settings',      opcion: 'manage_users'      },
    roles:      { modulo: 'settings',      opcion: 'manage_roles'      },
    permisos:   { modulo: 'settings',      opcion: 'manage_permissions' },
    modulos:    { modulo: 'settings',      opcion: 'manage_modules'    },
    opciones:   { modulo: 'settings',      opcion: 'manage_options'    },
    rpmo:       { modulo: 'settings',      opcion: 'manage_rpmo'       },
    tokens:     { modulo: 'settings',      opcion: 'manage_tokens'     },
    clientes:   { modulo: 'clientes',      opcion: 'manage_clients'      },
    proveedores:{ modulo: 'proveedores',   opcion: 'manage_suppliers'    },
    inventario: { modulo: 'inventario',    opcion: 'manage_items'      },
    ventas:     { modulo: 'ventas',        opcion: 'manage_sales'      },
    reportes:   { modulo: 'reportes',      opcion: 'view_reports'      }
};

//Acciones del controlador -> clave de permiso
export const ACCIONES = {
    crear:     'create',
    insertar:  'create',
    editar:    'update',
    actualizar: 'update',
    eliminar:  'delete',
    buscar:    'read',
    obtener:   'read',
    listar:    'read',
    detalle_crear:      'create',
    detalle_insertar:   'create',
    detalle_editar:     'update',
    detalle_actualizar: 'update',
    detalle_eliminar:   'delete',
    detalle_obtener:    'read',
    detalle_listar:     'read'
};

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