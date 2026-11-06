/**
 * ============================================================
 *  Roles
 * ============================================================
 *  Entidad: /api/roles
 *  nombre_rol, descripcion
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

    async function cargarUsuarios() {
        try {
            usuarios = await API.listar('usuarios');
            conteoUsuarios = usuarios.reduce(function (mapa, u) {
                const nombre = (roles.find(function (r) { return r.id_rol === u.id_rol; }) || {}).nombre_rol || 'Sin rol';
                mapa[nombre] = (mapa[nombre] || 0) + 1;
                return mapa;
            }, {});
        } catch (e) {
            console.warn('[rol] sin conteo de usuarios:', e.message);
        }
    }

    //---------------------------------------------------------//
    // Cargar catalogos que llenan <select>
    //---------------------------------------------------------//
    async function cargarCatalogos() {
        const tareas = [];


        tareas.push(API.listar('roles').then(function (r) { roles = r; }));

        try {
            await Promise.all(tareas);
        } catch (e) {
            console.warn('[rol] catalogos no cargados:', e.message);
        }

    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    // Layout.ready garantiza header/sidebar inyectados y
    // permisos frescos: sin eso Crud no sabria si puede crear.
    Layout.ready.then(async function () {
        await cargarCatalogos();
        await cargarUsuarios();

        Crud.init({
            entidad: 'roles',
            idCampo: 'id_rol',
            etiqueta: 'Rol',
            recurso: 'roles',

            formCrear: 'form-rol',
            modalEditar: 'modal-editar',
            formEditar: 'form-editar',
            modalEliminar: 'modal-eliminar',
            formEliminar: 'form-eliminar',

            campos: {
            nombre_rol: 'nombre_rol',
            descripcion: 'descripcion'
            },
            camposEditar: {
            nombre_rol: 'nombre_rol',
            descripcion: 'descripcion'
            },
            columnas: ['nombre_rol', 'descripcion'],

            fila: function (m) {
                return '<tr>'
                                + '<td class="fs-6 text-break">'
                + '  <span class="fw-bold">' + esc(m.nombre_rol) + '</span>'
                + '</td>'
                + '<td class="fs-6 text-break d-none d-lg-table-cell">' + esc(m.descripcion) + '</td>'
                + '<td class="fs-6 text-nowrap d-none d-xl-table-cell">' + esc(UI.fecha(m.fecha_creacion)) + '</td>'
                + '<td class="text-center fs-6 d-none d-md-table-cell">' + (conteoUsuarios[m.nombre_rol] || 0) + '</td>'
                + '<td class="text-center table-actions-nowrap">'
                + '  <div class="btn-group btn-group-sm" role="group">'
                + (Crud.puede('update')
                    ? '<button class="btn btn-primary" title="Editar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-editar" data-id="' + esc(m.id_rol) + '">'
                      + '<i class="fas fa-edit"></i></button>'
                    : '')
                + (Crud.puede('delete')
                    ? '<button class="btn btn-danger" title="Eliminar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-eliminar" data-id="' + esc(m.id_rol) + '"'
                      + ' data-nombre="' + esc(m.nombre_rol) + '">'
                      + '<i class="fas fa-trash"></i></button>'
                    : '')
                + '  </div></td>'
                + '</tr>';
            }
        });
    });

})();
