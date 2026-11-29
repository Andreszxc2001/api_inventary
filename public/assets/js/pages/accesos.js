/**
 * ============================================================
 *  MATRIZ DE ACCESOS - Roles / Modulos / Opciones / Permisos
 * ============================================================
 *  Pantalla: admin/accesos/matriz.html
 *  API:      GET/POST /api/accesos
 *
 *  El catalogo de modulos/opciones viene del JSON compartido;
 *  aqui solo se elige un rol y se marcan ver/crear/editar/borrar.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const COLUMNAS = [
        { clave: 'read', etiqueta: 'Ver', icono: 'fa-eye' },
        { clave: 'create', etiqueta: 'Crear', icono: 'fa-plus' },
        { clave: 'update', etiqueta: 'Editar', icono: 'fa-pen' },
        { clave: 'delete', etiqueta: 'Borrar', icono: 'fa-trash' }
    ];

    let roles = [];
    let modulos = [];
    let opciones = [];
    let permisos = [];
    let rpmos = [];
    let idRolActual = null;

    function puede(accion) {
        if (window.Layout && typeof Layout.tienePermiso === 'function') {
            return Layout.tienePermiso('accesos', accion);
        }
        return false;
    }

    function selectRol() {
        return document.getElementById('id_rol');
    }

    function cuerpo() {
        return document.getElementById('tbody-matriz');
    }

    //---------------------------------------------------------//
    // Cargar catalogo + roles + asignaciones
    //---------------------------------------------------------//
    async function cargar(idPreseleccionado) {
        const tabla = cuerpo();
        UI.cargando(tabla, true);

        try {
            const r = await API.get('/api/accesos', { query: { action: 'catalogo' } });
            const datos = r.data || {};

            roles = datos.roles || [];
            modulos = datos.modulos || [];
            opciones = datos.opciones || [];
            permisos = datos.permisos || [];
            rpmos = datos.rpmos || [];

            const elegido = idPreseleccionado || idRolActual
                || (roles.length ? roles[0].id_rol : null);

            UI.llenarSelect(
                selectRol(),
                roles.map(function (rol) {
                    return { id: rol.id_rol, texto: rol.nombre_rol };
                }),
                elegido,
                roles.length ? 'Selecciona un rol...' : 'No hay roles creados'
            );

            idRolActual = elegido;
            document.getElementById('btn-guardar').disabled = !idRolActual || !puede('update');
            document.getElementById('btn-crear-rol').disabled = !puede('create');
            document.getElementById('btn-sincronizar').disabled = !puede('update');

            pintar();
        } catch (e) {
            UI.alerta('danger', e.message);
            tabla.innerHTML = UI.estadoTabla(
                e.status === 403 ? 'Sin permiso' : 'No se pudo cargar',
                e.message,
                e.status === 403 ? 'fa-solid fa-lock' : 'fa-solid fa-triangle-exclamation'
            );
        } finally {
            UI.cargando(tabla, false);
        }
    }

    //---------------------------------------------------------//
    // Pintar la matriz del rol seleccionado
    //---------------------------------------------------------//
    function pintar() {
        const tabla = cuerpo();

        if (!idRolActual) {
            tabla.innerHTML = UI.estadoTabla(
                'Sin roles',
                'Crea un rol para poder asignar permisos',
                'fa-solid fa-user-shield'
            );
            return;
        }

        const porClave = new Map(permisos.map(function (p) { return [p.clave, p.id_permiso]; }));
        const porModulo = new Map(modulos.map(function (m) { return [m.id_modulo, m]; }));
        const asignadas = new Set(
            rpmos.filter(function (f) { return String(f.id_rol) === String(idRolActual); })
                .map(function (f) {
                    return [f.id_modulo, f.id_opcion, f.id_permiso].join(':');
                })
        );
        const deshabilitado = puede('update') ? '' : ' disabled';

        const filas = opciones.map(function (opcion) {
            const modulo = porModulo.get(opcion.id_modulo);
            const celdas = COLUMNAS.map(function (columna) {
                const idPermiso = porClave.get(columna.clave);
                if (!idPermiso) {
                    return '<td class="text-center text-muted">&mdash;</td>';
                }

                const marcado = asignadas.has([opcion.id_modulo, opcion.id_opcion, idPermiso].join(':'));
                const checked = marcado ? ' checked' : '';

                return '<td class="text-center">'
                    + '<input class="form-check-input" type="checkbox"'
                    + ' data-id-modulo="' + esc(opcion.id_modulo) + '"'
                    + ' data-id-opcion="' + esc(opcion.id_opcion) + '"'
                    + ' data-id-permiso="' + esc(idPermiso) + '"'
                    + ' title="' + esc(columna.etiqueta) + '"' + checked + deshabilitado + '>'
                    + '</td>';
            }).join('');

            return '<tr>'
                + '<td class="small"><span class="fw-semibold">' + esc(modulo ? modulo.nombre_modulo : 'Módulo #' + opcion.id_modulo) + '</span></td>'
                + '<td class="small">' + esc(opcion.nombre_opcion)
                + '  <span class="text-muted d-none d-lg-inline">(' + esc(opcion.clave) + ')</span></td>'
                + celdas
                + '</tr>';
        });

        tabla.innerHTML = filas.length
            ? filas.join('')
            : UI.estadoTabla(
                'Sin opciones',
                'Ejecuta la sincronización del catálogo para cargar módulos y opciones',
                'fa-solid fa-inbox'
            );
    }

    //---------------------------------------------------------//
    // Guardar matriz (reemplazo atomico en Supabase)
    //---------------------------------------------------------//
    async function guardar() {
        if (!idRolActual || !puede('update')) return;

        const asignaciones = Array.prototype.slice
            .call(document.querySelectorAll('#tbody-matriz input[type="checkbox"]:checked'))
            .map(function (caja) {
                return {
                    id_modulo: Number(caja.dataset.idModulo),
                    id_opcion: Number(caja.dataset.idOpcion),
                    id_permiso: Number(caja.dataset.idPermiso)
                };
            });

        const boton = document.getElementById('btn-guardar');
        const original = boton.innerHTML;
        boton.disabled = true;
        boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';

        try {
            const r = await API.post('/api/accesos', {
                action: 'guardar',
                id_rol: idRolActual,
                asignaciones: asignaciones
            });
            UI.alerta('success', r.message || 'Permisos guardados correctamente');
            await cargar(idRolActual);
        } catch (e) {
            UI.alerta('danger', e.message);
            boton.disabled = false;
            boton.innerHTML = original;
        }
    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        await cargar();

        selectRol().addEventListener('change', function () {
            idRolActual = selectRol().value || null;
            pintar();
        });

        document.getElementById('btn-guardar').addEventListener('click', guardar);

        const formRol = document.getElementById('form-rol');
        formRol.addEventListener('submit', async function (event) {
            event.preventDefault();
            event.stopPropagation();
            UI.limpiarAlertas();

            if (!formRol.checkValidity()) {
                formRol.classList.add('was-validated');
                return;
            }

            const boton = document.getElementById('btn-crear-rol');
            const original = boton.innerHTML;
            boton.disabled = true;
            boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Creando...';

            try {
                const r = await API.post('/api/accesos', {
                    action: 'crear_rol',
                    nombre_rol: document.getElementById('nombre_rol').value,
                    descripcion: document.getElementById('descripcion').value
                });
                UI.alerta('success', r.message || 'Rol creado correctamente');
                formRol.reset();
                formRol.classList.remove('was-validated');
                await cargar(r.data && r.data.id_rol);
            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                boton.disabled = false;
                boton.innerHTML = original;
            }
        });

        document.getElementById('btn-sincronizar').addEventListener('click', async function () {
            if (!window.confirm('¿Volcar el catálogo JSON a Supabase? No se borrarán permisos personalizados.')) return;

            const boton = this;
            const original = boton.innerHTML;
            boton.disabled = true;
            boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Sincronizando...';

            try {
                const r = await API.post('/api/accesos', { action: 'sincronizar' });
                UI.alerta('success', r.message || 'Catálogo sincronizado');
                await cargar(idRolActual);
            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                boton.disabled = false;
                boton.innerHTML = original;
            }
        });
    });

})();
