/**
 * ============================================================
 *  Usuarios - Crear
 * ============================================================
 *  Entidad: /api/usuarios
 *  El password NO se guarda en public.usuarios: el Worker lo
 *  usa para crear el login en Supabase Auth. La tabla solo
 *  recibe los campos de CAMPOS_USUARIO del controlador.
 * ============================================================
 */
(function () {
    'use strict';

    let roles = [];

    //---------------------------------------------------------//
    // Catalogos
    //---------------------------------------------------------//
    async function cargarRoles() {
        try {
            roles = await API.listar('roles');
            if (!Array.isArray(roles)) roles = [];
        } catch (e) {
            roles = [];
            UI.alerta('danger', 'No se pudieron cargar los roles: ' + e.message);
        }

        const items = roles.map(function (r) {
            return { id: r.id_rol, texto: r.nombre_rol };
        });

        UI.llenarSelect(
            document.getElementById('id_rol'),
            items,
            null,
            roles.length ? 'Selecciona un rol...' : 'No hay roles creados'
        );
    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        await cargarRoles();

        Crud.init({
            entidad: 'usuarios',
            idCampo: 'id_usuario',
            etiqueta: 'Usuario',
            recurso: 'usuarios',

            formCrear: 'form-usuario',
            modalEditar: 'modal-editar',
            formEditar: 'form-editar',
            modalEliminar: 'modal-eliminar',
            formEliminar: 'form-eliminar',

            // password se lee aparte en antesCrear
            campos: {
                nombre: 'nombre',
                apellido: 'apellido',
                email: 'email',
                n_telefono: 'n_telefono',
                whatsapp: 'whatsapp',
                tipo_documento: 'tipo_documento',
                n_documento: 'n_documento',
                id_rol: 'id_rol'
            },
            camposEditar: {
                nombre: 'nombre',
                apellido: 'apellido',
                email: 'email',
                n_telefono: 'n_telefono',
                whatsapp: 'whatsapp',
                tipo_documento: 'tipo_documento',
                n_documento: 'n_documento',
                id_rol: 'id_rol'
            },
            columnas: ['nombre', 'apellido', 'email'],

            // El password nunca se manda al listado ni al editar
            antesCrear: function (datos, form) {
                const pass = form.querySelector('[name="password"]');
                const pass2 = form.querySelector('[name="password2"]');

                datos.password = pass ? pass.value : '';
                delete datos.password2;

                if (!datos.password) {
                    throw new Error('La contraseña es obligatoria');
                }
                if (datos.password.length < 6) {
                    throw new Error('La contraseña debe tener al menos 6 caracteres');
                }
                if (datos.password !== (pass2 ? pass2.value : '')) {
                    throw new Error('Las contraseñas no coinciden');
                }
                void pass2;
            },

            fila: function (m) {
                const esc = UI.esc;
                const nombre = ((m.nombre || '') + ' ' + (m.apellido || '')).trim() || m.email;
                const inicial = nombre.charAt(0).toUpperCase();
                const activo = String(m.estado || 'Activo').toLowerCase() === 'activo';
                const rol = roles.find(function (r) { return String(r.id_rol) === String(m.id_rol); });

                return '<tr>'
                    + '<td class="fs-6 text-break">'
                    + '  <div class="d-flex align-items-center gap-2">'
                    + '    <span class="rounded-circle d-inline-flex align-items-center justify-content-center text-white"'
                    + '          style="width:36px;height:36px;background:#095def;font-size:0.8rem;font-weight:700;flex-shrink:0;">'
                    + '      ' + esc(inicial) + '</span>'
                    + '    <div>'
                    + '      <span class="fw-semibold text-dark d-block">' + esc(nombre) + '</span>'
                    + '      <small class="text-muted d-md-none">' + esc(m.email) + '</small>'
                    + '    </div>'
                    + '  </div>'
                    + '</td>'
                    + '<td class="fs-6 text-break d-none d-lg-table-cell">' + esc(m.email) + '</td>'
                    + '<td class="fs-6 d-none d-lg-table-cell">'
                    + '  <span class="badge bg-primary-light text-primary">'
                    + '    ' + esc(rol ? rol.nombre_rol : 'Sin rol') + '</span></td>'
                    + '<td class="fs-6 text-nowrap d-none d-xl-table-cell">' + esc(m.n_documento || '—') + '</td>'
                    + '<td class="text-center d-none d-xl-table-cell">'
                    + '  <span class="badge bg-' + (activo ? 'success' : 'danger') + '">'
                    + '    <i class="fas ' + (activo ? 'fa-circle-check' : 'fa-circle-xmark') + ' me-1"></i>'
                    + '    ' + (activo ? 'Activo' : esc(m.estado || 'Inactivo')) + '</span></td>'
                    + '<td class="fs-6 text-nowrap d-none d-xxl-table-cell">' + esc(UI.fecha(m.fecha_creacion)) + '</td>'
                    + '<td class="text-center table-actions-nowrap">'
                    + '  <div class="btn-group btn-group-sm" role="group">'
                    + (Crud.puede('update')
                        ? '<button class="btn btn-primary" title="Editar" data-bs-toggle="modal"'
                          + ' data-bs-target="#modal-editar" data-id="' + esc(m.id_usuario) + '">'
                          + '<i class="fas fa-edit"></i></button>'
                        : '')
                    + (Crud.puede('delete')
                        ? '<button class="btn btn-danger" title="Eliminar" data-bs-toggle="modal"'
                          + ' data-bs-target="#modal-eliminar" data-id="' + esc(m.id_usuario) + '"'
                          + ' data-nombre="' + esc(nombre) + '">'
                          + '<i class="fas fa-trash"></i></button>'
                        : '')
                    + '  </div></td>'
                    + '</tr>';
            },

            // Al abrir el modal de editar hay que rellenar el rol
            abrirEditar: function (item, form) {
                const sel = form.querySelector('[name="id_rol"]');
                if (sel && item.id_rol) sel.value = item.id_rol;
            }
        });

        // En el modal de editar tambien hace falta el catalogo de roles
        const selModal = document.querySelector('#modal-editar select[name="id_rol"]');
        if (selModal) {
            UI.llenarSelect(
                selModal,
                roles.map(function (r) { return { id: r.id_rol, texto: r.nombre_rol }; }),
                null,
                'Selecciona un rol...'
            );
        }
    });

})();