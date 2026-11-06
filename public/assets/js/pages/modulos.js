/**
 * ============================================================
 *  Módulos
 * ============================================================
 *  Entidad: /api/modulos
 *  Campos:  nombre_modulo, descripcion_modulo, clave
 * ============================================================
 */
// Espera a que layout.js inyecte header/sidebar y refresque los
// permisos; si no, Crud no sabria si puede crear o eliminar.
Layout.ready.then(function () {

    Crud.init({
        entidad: 'modulos',
        idCampo: 'id_modulo',
        etiqueta: 'Módulo',
        recurso: 'modulos',

        formCrear: 'form-modulo',
        modalEditar: 'modal-editar',
        formEditar: 'form-editar',
        modalEliminar: 'modal-eliminar',
        formEliminar: 'form-eliminar',

        // El id no se manda al crear, la clave si
        campos: {
            nombre_modulo: 'nombre_modulo',
            descripcion_modulo: 'descripcion_modulo',
            clave: 'clave'
        },

        // Editar no cambia la clave (el Worker la excluye del update)
        camposEditar: {
            nombre_modulo: 'nombre_modulo',
            descripcion_modulo: 'descripcion_modulo'
        },

        columnas: ['nombre_modulo', 'clave', 'descripcion_modulo'],

        fila: function (m) {
            const esc = UI.esc;
            const activo = String(m.estado || 'activo').toLowerCase() === 'activo';

            return '<tr>'
                + '<td class="fs-6 text-break">'
                + '  <span class="fw-bold">' + esc(m.nombre_modulo) + '</span>'
                + '  <small class="text-muted d-md-none d-block">' + esc(m.clave) + '</small>'
                + '</td>'
                + '<td class="fs-6 text-break d-none d-lg-table-cell">' + esc(m.descripcion_modulo) + '</td>'
                + '<td class="fs-6 text-break d-none d-md-table-cell"><code>' + esc(m.clave) + '</code></td>'
                + '<td class="fs-6 text-nowrap d-none d-xl-table-cell">' + esc(UI.fecha(m.fecha_creacion)) + '</td>'
                + '<td class="text-center d-none d-xl-table-cell">'
                + '  <span class="badge bg-' + (activo ? 'success' : 'warning') + (activo ? '' : ' text-dark') + '">'
                + '    <i class="fas ' + (activo ? 'fa-circle-check' : 'fa-circle-xmark') + ' me-1"></i>'
                + '    ' + (activo ? 'Activo' : 'Inactivo') + '</span></td>'
                + '<td class="text-center table-actions-nowrap">'
                + '  <div class="btn-group btn-group-sm" role="group">'
                + (Crud.puede('update')
                    ? '<button class="btn btn-primary" title="Editar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-editar" data-id="' + esc(m.id_modulo) + '">'
                      + '<i class="fas fa-edit"></i></button>'
                    : '')
                + (Crud.puede('delete')
                    ? '<button class="btn btn-danger" title="Eliminar" data-bs-toggle="modal"'
                      + ' data-bs-target="#modal-eliminar" data-id="' + esc(m.id_modulo) + '"'
                      + ' data-nombre="' + esc(m.nombre_modulo) + '">'
                      + '<i class="fas fa-trash"></i></button>'
                    : '')
                + '  </div></td>'
                + '</tr>';
        }
    });

});
