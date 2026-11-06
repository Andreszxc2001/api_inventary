/**
 * ============================================================
 *  Opciones
 * ============================================================
 *  Entidad: /api/opciones
 *  id_modulo, nombre_opcion, clave, descripcion_opcion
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

        tareas.push(API.listar('modulos').then(function (r) { modulos = r; }));


        try {
            await Promise.all(tareas);
        } catch (e) {
            console.warn('[opcion] catalogos no cargados:', e.message);
        }

        // Llena los select de modulo (formulario y modal)
        const items = modulos.map(function (m) {
            return { id: m.id_modulo, texto: m.nombre_modulo };
        });

        UI.llenarSelect(document.getElementById('id_modulo'), items, null, 'Selecciona un módulo...');

        document.querySelectorAll('#modal-editar select[name="id_modulo"]').forEach(function (sel) {
            UI.llenarSelect(sel, items, null, 'Selecciona un módulo...');
        });

    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    // Layout.ready garantiza header/sidebar inyectados y
    // permisos frescos: sin eso Crud no sabria si puede crear.
    Layout.ready.then(async function () {
        await cargarCatalogos();

        Crud.init({
            entidad: 'opciones',
            idCampo: 'id_opcion',
            etiqueta: 'Opción',
            recurso: 'opciones',

            formCrear: 'form-opcion',
            modalEditar: 'modal-editar',
            formEditar: 'form-editar',
            modalEliminar: 'modal-eliminar',
            formEliminar: 'form-eliminar',

            campos: {
            id_modulo: 'id_modulo',
            nombre_opcion: 'nombre_opcion',
            clave: 'clave',
            descripcion_opcion: 'descripcion_opcion'
            },
            camposEditar: {
            id_modulo: 'id_modulo',
            nombre_opcion: 'nombre_opcion',
            descripcion_opcion: 'descripcion_opcion'
            },
            columnas: ['nombre_opcion', 'clave', 'descripcion_opcion'],

            fila: function (m) {
                return '<tr>'
                                + '<td class="fs-6 text-break">'
                + '  <span class="fw-bold">' + esc(m.nombre_opcion) + '</span>'
                + '</td>'
                + '<td class="fs-6 d-none d-md-table-cell">'
                + '  <span class="badge bg-primary-light text-primary">' + esc(nombreModulo(m.id_modulo)) + '</span></td>'
                + '<td class="fs-6 text-break"><code>' + esc(m.clave) + '</code></td>'
                + '<td class="fs-6 text-nowrap d-none d-xl-table-cell">' + esc(UI.fecha(m.fecha_creacion)) + '</td>'
                + '<td class="text-center d-none d-xl-table-cell">' + badgeEstado(m) + '</td>'
                + '<td class="text-center table-actions-nowrap">'
                + '  <div class="btn-group btn-group-sm" role="group">'
                + (Crud.puede('update')
                    ? '<button class="btn btn-primary" title="Editar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-editar" data-id="' + esc(m.id_opcion) + '">'
                      + '<i class="fas fa-edit"></i></button>'
                    : '')
                + (Crud.puede('delete')
                    ? '<button class="btn btn-danger" title="Eliminar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-eliminar" data-id="' + esc(m.id_opcion) + '"'
                      + ' data-nombre="' + esc(m.nombre_opcion) + '">'
                      + '<i class="fas fa-trash"></i></button>'
                    : '')
                + '  </div></td>'
                + '</tr>';
            }
        });
    });

})();
