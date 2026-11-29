//====================================================
// SISTEMA: NOVENTRA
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
    articulos:  { modulo: 'inventario',    opcion: 'manage_items'      },
    categorias: { modulo: 'inventario',    opcion: 'manage_categories' },
    lotes:      { modulo: 'inventario',    opcion: 'manage_items'      },
    unidades:   { modulo: 'inventario',    opcion: 'manage_units'      },
    productos:  { modulo: 'inventario',    opcion: 'manage_products'   },
    recetas:    { modulo: 'inventario',    opcion: 'manage_recipes'    },
    movimientos:{ modulo: 'inventario',    opcion: 'manage_movements'  },
    movimientos_inventario: { modulo: 'inventario', opcion: 'manage_movements' },
    compras:    { modulo: 'compras',       opcion: 'manage_purchases'  },
    caja:       { modulo: 'caja',          opcion: 'manage_cash'       },
    ventas:     { modulo: 'ventas',        opcion: 'manage_sales'      },
    mesas:      { modulo: 'mesas',         opcion: 'manage_tables'     },
    cocina:     { modulo: 'cocina',        opcion: 'view_kitchen'      },
    reportes:   { modulo: 'reportes',      opcion: 'view_reports'      },
    dashboard:  { modulo: 'reportes',      opcion: 'view_reports'      }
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
    detalle_listar:     'read',
    ajustar_stock:      'update',
    receta_obtener:     'read',
    receta_listar:      'read',
    receta_guardar:     'update',
    receta_crear:       'create',
    receta_editar:      'update',
    receta_eliminar:    'delete',
    recibir:            'update',
    pendiente:          'update',
    confirmar:          'update',
    cancelar:           'update',
    pago_crear:         'create',
    pago_insertar:      'create',
    pago_obtener:       'read',
    pago_listar:        'read',
    pagar:              'update',
    marcar_pagada:      'update',
    reabrir:            'update',
    ticket:             'read',
    buscar_productos:   'read',
    turno_actual:       'read',
    turno_abrir:        'create',
    turno_cerrar:       'update',
    turno_obtener:      'read',
    turno_listar:       'read',
    movimiento_crear:   'create',
    movimiento_obtener: 'read',
    movimiento_listar:  'read',
    resumen:            'read',
    arqueo:             'read',
    reporte:            'read',
    ocupar:             'update',
    liberar:            'update',
    reservar:           'update',
    mapa:               'read',
    cambiar_mesa:       'update',
    cambiar_estado:     'update',
    consultar:          'read',
    verificar:          'read',
    marcarUsado:        'update',
    asignar:            'create',
    eliminarRol:        'delete',
    eliminarUno:        'delete',
    movimientos:        'read',
    historial:          'read',
    producir:           'update',
    movimiento_insertar: 'create',
    bloquear:           'update',
    desbloquear:        'update',
    marcar_vencidos:    'update',
    convertir:          'read',
    recalcular_costos:  'update',
    alertas:            'read',
    sugerir:            'read',
    historial_precios:  'read',
    alerta_precio:      'read',
    subir_factura:      'update',
    subir_comprobante:  'update',
    test_storage:       'update',
    conteo:             'update',
    importar:           'create',
    kpis:               'read',
    serie:              'read',
    productos:          'read',
    servicios:          'read',
    pagos:              'read',
    categorias:         'read',
    cajeros:            'read',
    heatmap:            'read',
    inventario:         'read',
    compras:            'read',
    costos:             'read',
    caja:               'read',
    rentabilidad:       'read',
    ultimas_ventas:     'read'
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