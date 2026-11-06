/**
 * ============================================================
 *  Permisos
 * ============================================================
 *  Entidad: /api/permisos
 *  nombre_permiso, clave, descripcion_permiso
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    let modulos = [];
    let roles = [];
    let usuarios = [];

    //---------------------------------------------------------//
    // Catalogos auxiliares
    //---------------------------------------------------------//
    function nombreModulo(id) {
        const m = modulos.find(function (x) { return String(x.id_modulo) === String(id); });
        return m ? m.nombre_modulo : 'Módulo #' + id;
    }

    function badgeEstado(m) {
        const activo = String(m.estado || 'activo').toLowerCase() === 'activo';
        return '<span class="badge bg-' + (activo ? 'success' : 'warning') + (activo ? '' : ' text-dark') + '">'
            + '<i class="fas ' + (activo ? 'fa-circle-check' : 'fa-circle-xmark') + ' me-1"></i>'
            + (activo ? 'Activo' : 'Inactivo') + '</span>';
    }

    //---------------------------------------------------------//
    // Contadores (solo si la pagina los necesita)
    //---------------------------------------------------------//
    let conteoUsuarios = {};

    //---------------------------------------------------------//
    // Cargar catalogos que llenan <select>
    //---------------------------------------------------------//
    async function cargarCatalogos() {
        const tareas = [];




        try {
            await Promise.all(tareas);
        } catch (e) {
            console.warn('[permiso] catalogos no cargados:', e.message);
        }

    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    // Layout.ready garantiza header/sidebar inyectados y
    // permisos frescos: sin eso Crud no sabria si puede crear.
    Layout.ready.then(async function () {
        await cargarCatalogos();

        Crud.init({
            entidad: 'permisos',
            idCampo: 'id_permiso',
            etiqueta: 'Permiso',
            recurso: 'permisos',

            formCrear: 'form-permiso',
            modalEditar: 'modal-editar',
            formEditar: 'form-editar',
            modalEliminar: 'modal-eliminar',
            formEliminar: 'form-eliminar',

            campos: {
            nombre_permiso: 'nombre_permiso',
            clave: 'clave',
            descripcion_permiso: 'descripcion_permiso'
            },
            camposEditar: {
            nombre_permiso: 'nombre_permiso',
            descripcion_permiso: 'descripcion_permiso'
            },
            columnas: ['nombre_permiso', 'clave', 'descripcion_permiso'],

            fila: function (m) {
                return '<tr>'
                                + '<td class="fs-6 text-break">'
                + '  <span class="fw-bold">' + esc(m.nombre_permiso) + '</span>'
                + '</td>'
                + '<td class="fs-6 text-break"><code>' + esc(m.clave) + '</code></td>'
                + '<td class="fs-6 text-break d-none d-lg-table-cell">' + esc(m.descripcion_permiso) + '</td>'
                + '<td class="fs-6 text-nowrap d-none d-xl-table-cell">' + esc(UI.fecha(m.fecha_creacion)) + '</td>'
                + '<td class="text-center d-none d-xl-table-cell">' + badgeEstado(m) + '</td>'
                + '<td class="text-center table-actions-nowrap">'
                + '  <div class="btn-group btn-group-sm" role="group">'
                + (Crud.puede('update')
                    ? '<button class="btn btn-primary" title="Editar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-editar" data-id="' + esc(m.id_permiso) + '">'
                      + '<i class="fas fa-edit"></i></button>'
                    : '')
                + (Crud.puede('delete')
                    ? '<button class="btn btn-danger" title="Eliminar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-eliminar" data-id="' + esc(m.id_permiso) + '"'
                      + ' data-nombre="' + esc(m.nombre_permiso) + '">'
                      + '<i class="fas fa-trash"></i></button>'
                    : '')
                + '  </div></td>'
                + '</tr>';
            }
        });
    });

})();
