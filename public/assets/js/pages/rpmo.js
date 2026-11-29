/**
 * ============================================================
 *  RPMO - Permisos por rol (vista por roles)
 * ============================================================
 *  Entidad: /api/rpmo
 *  La tabla muestra ROLES; cada rol abre un modal con su matriz
 *  Módulo -> Opción -> Permiso. El guardado usa `asignaciones`
 *  (array), que es el contrato real del controlador y de la RPC.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;

    let roles = [];
    let modulos = [];
    let opciones = [];
    let permisos = [];
    let asignaciones = [];
    let rolActivo = null;

    function modalPermisos() {
        return bootstrap.Modal.getOrCreateInstance(document.getElementById('modal-permisos'));
    }

    //---------------------------------------------------------//
    // Catalogos
    //---------------------------------------------------------//
    async function cargarCatalogos() {
        try {
            const [r, m, o, p] = await Promise.all([
                API.listar('roles'),
                API.listar('modulos'),
                API.listar('opciones'),
                API.listar('permisos')
            ]);

            roles = Array.isArray(r) ? r : [];
            modulos = Array.isArray(m) ? m : [];
            opciones = Array.isArray(o) ? o : [];
            permisos = Array.isArray(p) ? p : [];
        } catch (e) {
            UI.alerta('danger', 'No se pudieron cargar los catálogos: ' + e.message);
        }
    }

    function esAdminRol(nombre) {
        return ['admin', 'administrador'].includes(String(nombre || '').trim().toLowerCase());
    }

    function totalPermisos(idRol, rol) {
        if (esAdminRol(rol?.nombre_rol)) {
            return opciones.length * permisos.length;
        }

        return asignaciones.filter(function (a) {
            return String(a.id_rol) === String(idRol);
        }).length;
    }

    function tieneAsignacion(idRol, idModulo, idOpcion, idPermiso) {
        //Administrador tiene bypass en el Worker: se muestra todo marcado
        if (rolActivo?.esAdmin) return true;

        return asignaciones.some(function (a) {
            return String(a.id_rol) === String(idRol)
                && String(a.id_modulo) === String(idModulo)
                && String(a.id_opcion) === String(idOpcion)
                && String(a.id_permiso) === String(idPermiso);
        });
    }

    //---------------------------------------------------------//
    // Listado de roles
    //---------------------------------------------------------//
    function pintar(lista) {
        const cuerpo = document.getElementById('tbody-rpmo');
        const contador = document.getElementById('contador');

        if (contador) {
            contador.textContent = '(' + lista.length + ' rol' + (lista.length === 1 ? '' : 'es') + ')';
        }

        if (!lista.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'No hay roles',
                'Crea los roles en Gestión de roles',
                'fa-solid fa-user-shield'
            );
            return;
        }

        const puedeEditar = Layout.tienePermiso('rpmo', 'create');
        const puedeRevocar = Layout.tienePermiso('rpmo', 'delete');

        cuerpo.innerHTML = lista.map(function (rol) {
            const total = totalPermisos(rol.id_rol, rol);
            const nombre = rol.nombre_rol || 'Rol #' + rol.id_rol;
            const acciones = [];

            if (puedeEditar) {
                acciones.push('<button class="btn btn-sm btn-primary" title="Editar permisos"'
                    + ' data-editar="1" data-rol="' + esc(rol.id_rol) + '"'
                    + ' data-nombre="' + esc(nombre) + '"><i class="fas fa-key me-1"></i>Editar</button>');
            }

            if (puedeRevocar) {
                acciones.push('<button class="btn btn-sm btn-outline-danger" title="Revocar todos los permisos"'
                    + ' data-revocar="1" data-rol="' + esc(rol.id_rol) + '"'
                    + ' data-nombre="' + esc(nombre) + '"><i class="fas fa-trash me-1"></i>Revocar</button>');
            }

            if (!acciones.length) {
                acciones.push('<span class="text-muted">&mdash;</span>');
            }

            return '<tr>'
                + '<td class="fs-6 text-break"><span class="fw-bold">' + esc(nombre) + '</span></td>'
                + '<td class="fs-6 text-break d-none d-lg-table-cell">' + esc(rol.descripcion || '—') + '</td>'
                + '<td class="text-center"><span class="badge bg-primary-light text-primary">' + total + '</span></td>'
                + '<td class="text-center table-actions-nowrap"><div class="btn-group btn-group-sm" role="group">'
                + acciones.join('')
                + '</div></td>'
                + '</tr>';
        }).join('');
    }

    async function cargar() {
        const cuerpo = document.getElementById('tbody-rpmo');
        UI.cargando(cuerpo, true);

        try {
            asignaciones = await API.listar('rpmo');
            pintar(roles);
        } catch (e) {
            UI.alerta('danger', e.message);
            cuerpo.innerHTML = UI.estadoTabla(
                e.status === 403 ? 'Sin permiso' : 'No se pudo cargar',
                e.message,
                e.status === 403 ? 'fa-solid fa-lock' : 'fa-solid fa-triangle-exclamation'
            );
        } finally {
            UI.cargando(cuerpo, false);
        }
    }

    //---------------------------------------------------------//
    // Modal con la matriz del rol
    //---------------------------------------------------------//
    function construirMatriz() {
        const contenedor = document.getElementById('modal-matriz');

        if (!modulos.length || !opciones.length || !permisos.length) {
            contenedor.innerHTML = UI.estadoTabla(
                'Catálogo vacío',
                'Ejecuta la migración 022 para sembrar módulos, opciones y permisos',
                'fa-solid fa-triangle-exclamation'
            );
            return;
        }

        contenedor.innerHTML = modulos.map(function (modulo) {
            const propias = opciones.filter(function (o) {
                return String(o.id_modulo) === String(modulo.id_modulo);
            });

            if (!propias.length) return '';

            const filas = propias.map(function (opcion) {
                const casillas = permisos.map(function (permiso) {
                    const id = 'chk-' + modulo.id_modulo + '-' + opcion.id_opcion + '-' + permiso.id_permiso;
                    const marcado = tieneAsignacion(
                        rolActivo.id_rol, modulo.id_modulo, opcion.id_opcion, permiso.id_permiso
                    );

                    const estado = marcado
                        ? '<span class="badge bg-success ms-1">Actual</span>'
                        : '<span class="badge bg-secondary ms-1">Falta</span>';

                    return '<div class="form-check form-check-inline '
                        + (marcado ? 'text-success' : 'text-muted') + '"'
                        + ' title="' + (marcado ? 'Acceso actual del rol' : 'Acceso disponible para agregar') + '">'
                        + '<input class="form-check-input" type="checkbox" id="' + esc(id) + '"'
                        + ' data-id-modulo="' + esc(modulo.id_modulo) + '"'
                        + ' data-id-opcion="' + esc(opcion.id_opcion) + '"'
                        + ' data-id-permiso="' + esc(permiso.id_permiso) + '"'
                        + (marcado ? ' checked' : '') + '>'
                        + '<label class="form-check-label" for="' + esc(id) + '">'
                        + esc(permiso.nombre_permiso) + estado
                        + '</label>'
                        + '</div>';
                }).join('');

                return '<tr>'
                    + '<td class="fw-semibold">' + esc(opcion.nombre_opcion) + '</td>'
                    + '<td>' + casillas + '</td>'
                    + '</tr>';
            }).join('');

            return '<div class="card mb-3">'
                + '<div class="card-header fw-bold"><i class="fa-solid fa-cubes me-2"></i>' + esc(modulo.nombre_modulo) + '</div>'
                + '<div class="card-body p-0"><div class="table-responsive"><table class="table table-sm mb-0 align-middle">'
                + '<tbody>' + filas + '</tbody></table></div></div>'
                + '</div>';
        }).join('');
    }

    function abrirModal(boton) {
        const nombre = boton.dataset.nombre || ('Rol #' + boton.dataset.rol);
        rolActivo = {
            id_rol: boton.dataset.rol,
            nombre: nombre,
            esAdmin: esAdminRol(nombre)
        };
        document.getElementById('modal-rol').textContent = rolActivo.nombre;
        construirMatriz();
        modalPermisos().show();
    }

    async function guardarPermisos() {
        if (!rolActivo) return;

        const boton = document.getElementById('btn-guardar-permisos');
        const original = boton.innerHTML;
        const asignacionesMarcadas = Array.from(
            document.querySelectorAll('#modal-matriz input[type="checkbox"]:checked'),
            function (casilla) {
                return {
                    id_modulo: Number(casilla.dataset.idModulo),
                    id_opcion: Number(casilla.dataset.idOpcion),
                    id_permiso: Number(casilla.dataset.idPermiso)
                };
            }
        );

        boton.disabled = true;
        boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';

        try {
            const respuesta = await API.post('/api/rpmo', {
                action: 'asignar',
                id_rol: rolActivo.id_rol,
                asignaciones: asignacionesMarcadas
            });

            UI.alerta('success', respuesta.message || 'Permisos del rol actualizados');
            modalPermisos().hide();
            await cargar();
        } catch (e) {
            UI.alerta('danger', e.message);
        } finally {
            boton.disabled = false;
            boton.innerHTML = original;
        }
    }

    async function revocarPermisos(boton) {
        const nombre = boton.dataset.nombre || ('Rol #' + boton.dataset.rol);

        if (!window.confirm('¿Revocar todos los permisos del rol ' + nombre + '?')) return;

        boton.disabled = true;

        try {
            const respuesta = await API.post('/api/rpmo', {
                action: 'eliminar',
                id_rol: boton.dataset.rol
            });

            UI.alerta('success', respuesta.message || 'Permisos revocados');
            await cargar();
        } catch (e) {
            UI.alerta('danger', e.message);
            boton.disabled = false;
        }
    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        await cargarCatalogos();

        document.getElementById('tbody-rpmo').addEventListener('click', function (event) {
            const editar = event.target.closest('[data-editar]');
            const revocar = event.target.closest('[data-revocar]');

            if (editar) {
                abrirModal(editar);
                return;
            }

            if (revocar) {
                void revocarPermisos(revocar);
            }
        });

        document.getElementById('btn-guardar-permisos').addEventListener('click', function () {
            void guardarPermisos();
        });

        const formBuscar = document.getElementById('form-buscar');
        const input = document.getElementById('input-buscar');

        function filtrar(termino) {
            const t = termino.trim().toLowerCase();

            if (!t) {
                pintar(roles);
                return;
            }

            const lista = roles.filter(function (rol) {
                return ['nombre_rol', 'descripcion']
                    .some(function (campo) {
                        return String(rol[campo] || '').toLowerCase().includes(t);
                    });
            });

            if (!lista.length) {
                document.getElementById('tbody-rpmo').innerHTML = UI.estadoTabla(
                    'Sin coincidencias',
                    'No encontramos "' + termino + '"',
                    'fa-solid fa-magnifying-glass'
                );
                return;
            }

            pintar(lista);
        }

        formBuscar.addEventListener('submit', function (e) {
            e.preventDefault();
            filtrar(input.value);
        });

        input.addEventListener('input', function () {
            filtrar(input.value);
        });

        await cargar();
    });

})();
