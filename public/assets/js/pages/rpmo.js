/**
 * ============================================================
 *  RPMO - Rol / Modulo / Opcion / Permiso
 * ============================================================
 *  Entidad: /api/rpmo
 *
 *  No se usa Crud.init porque rpmo tiene llave compuesta
 *  (id_rol, id_modulo, id_opcion, id_permiso): no hay un solo
 *  id por fila. El POST de eliminar recibe los cuatro.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;

    let roles = [];
    let modulos = [];
    let opciones = [];
    let permisos = [];
    let cache = [];

    //---------------------------------------------------------//
    // Catalogos
    //---------------------------------------------------------//
    async function cargarCatalogos() {
        const tareas = [
            ['roles', 'usuarios'], // placeholder, se reemplaza
        ];
        void tareas;

        const resultados = await Promise.allSettled([
            API.listar('roles'),
            API.listar('modulos'),
            API.listar('opciones'),
            API.listar('permisos')
        ]);

        roles = resultados[0].status === 'fulfilled' ? resultados[0].value : [];
        modulos = resultados[1].status === 'fulfilled' ? resultados[1].value : [];
        opciones = resultados[2].status === 'fulfilled' ? resultados[2].value : [];
        permisos = resultados[3].status === 'fulfilled' ? resultados[3].value : [];

        UI.llenarSelect(
            document.getElementById('id_rol'),
            roles.map(function (r) { return { id: r.id_rol, texto: r.nombre_rol }; }),
            null,
            roles.length ? 'Selecciona un rol...' : 'No hay roles creados'
        );

        UI.llenarSelect(
            document.getElementById('id_modulo'),
            modulos.map(function (m) { return { id: m.id_modulo, texto: m.nombre_modulo }; }),
            null,
            modulos.length ? 'Selecciona un módulo...' : 'No hay módulos creados'
        );

        UI.llenarSelect(
            document.getElementById('id_permiso'),
            permisos.map(function (p) { return { id: p.id_permiso, texto: p.nombre_permiso }; }),
            null,
            permisos.length ? 'Selecciona un permiso...' : 'No hay permisos creados'
        );

        // La opción depende del módulo: se recalcula al cambiar
        document.getElementById('id_modulo').addEventListener('change', llenarOpciones);
    }

    function llenarOpciones() {
        const idModulo = document.getElementById('id_modulo').value;
        const sel = document.getElementById('id_opcion');

        if (!idModulo) {
            UI.llenarSelect(sel, [], null, 'Selecciona un módulo primero');
            return;
        }

        const propias = opciones.filter(function (o) {
            return String(o.id_modulo) === String(idModulo);
        });

        UI.llenarSelect(
            sel,
            propias.map(function (o) { return { id: o.id_opcion, texto: o.nombre_opcion }; }),
            null,
            propias.length ? 'Selecciona una opción...' : 'Este módulo no tiene opciones'
        );
    }

    //---------------------------------------------------------//
    // Listado
    //---------------------------------------------------------//
    function pintar(lista) {
        cache = lista || [];
        const cuerpo = document.getElementById('tbody-rpmo');
        const contador = document.getElementById('contador');

        if (contador) {
            contador.textContent = '(' + cache.length + ' asignación'
                + (cache.length === 1 ? '' : 'es') + ')';
        }

        if (!cache.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin asignaciones',
                'Usa el formulario para crear la primera',
                'fa-solid fa-diagram-project'
            );
            return;
        }

        cuerpo.innerHTML = cache.map(function (a) {
            return '<tr>'
                + '<td class="fs-6 text-break"><span class="fw-bold">' + esc(a.nombre_rol || 'Rol #' + a.id_rol) + '</span></td>'
                + '<td class="fs-6 text-break d-none d-lg-table-cell">' + esc(a.nombre_modulo || 'Módulo #' + a.id_modulo) + '</td>'
                + '<td class="fs-6 text-break">' + esc(a.nombre_opcion || 'Opción #' + a.id_opcion) + '</td>'
                + '<td class="fs-6 text-break d-none d-lg-table-cell">'
                + '  <span class="badge bg-primary-light text-primary">'
                + '    ' + esc(a.nombre_permiso || 'Permiso #' + a.id_permiso) + '</span></td>'
                + '<td class="text-center table-actions-nowrap">'
                + (Layout.tienePermiso('rpmo', 'delete')
                    ? '<button class="btn btn-sm btn-danger" title="Quitar asignación" data-quitar="1"'
                      + ' data-rol="' + esc(a.id_rol) + '"'
                      + ' data-modulo="' + esc(a.id_modulo) + '"'
                      + ' data-opcion="' + esc(a.id_opcion) + '"'
                      + ' data-permiso="' + esc(a.id_permiso) + '"'
                      + ' data-nombre="' + esc(a.nombre_rol || '') + '">'
                      + '<i class="fas fa-times"></i></button>'
                    : '<span class="text-muted">&mdash;</span>')
                + '</td>'
                + '</tr>';
        }).join('');
    }

    async function cargar() {
        const cuerpo = document.getElementById('tbody-rpmo');
        UI.cargando(cuerpo, true);
        try {
            pintar(await API.listar('rpmo'));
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
    // INIT
    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        await cargarCatalogos();

        //--------------------------------------------------------//
        // Crear
        //--------------------------------------------------------//
        const form = document.getElementById('form-rpmo');

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            event.stopPropagation();
            UI.limpiarAlertas();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const btn = form.querySelector('[type="submit"]');
            const original = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Asignando...';

            try {
                const r = await API.post('/api/rpmo', {
                    action: 'crear',
                    id_rol: document.getElementById('id_rol').value,
                    id_modulo: document.getElementById('id_modulo').value,
                    id_opcion: document.getElementById('id_opcion').value,
                    id_permiso: document.getElementById('id_permiso').value
                });

                UI.alerta('success', r.message || 'Permiso asignado correctamente');
                form.reset();
                form.classList.remove('was-validated');
                llenarOpciones();
                await cargar();

            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                btn.disabled = false;
                btn.innerHTML = original;
            }
        });

        //--------------------------------------------------------//
        // Quitar (llave compuesta)
        //--------------------------------------------------------//
        document.getElementById('tbody-rpmo').addEventListener('click', async function (event) {
            const btn = event.target.closest('[data-quitar]');
            if (!btn) return;

            const etiqueta = btn.dataset.nombre ? ' del rol ' + btn.dataset.nombre : '';

            if (!window.confirm('¿Quitar esta asignación' + etiqueta + '?')) return;

            btn.disabled = true;
            try {
                const r = await API.post('/api/rpmo', {
                    action: 'eliminar',
                    id_rol: btn.dataset.rol,
                    id_modulo: btn.dataset.modulo,
                    id_opcion: btn.dataset.opcion,
                    id_permiso: btn.dataset.permiso
                });

                UI.alerta('success', r.message || 'Asignación eliminada');
                await cargar();

            } catch (e) {
                UI.alerta('danger', e.message);
                btn.disabled = false;
            }
        });

        //--------------------------------------------------------//
        // Buscador
        //--------------------------------------------------------//
        const formBuscar = document.getElementById('form-buscar');
        const input = document.getElementById('input-buscar');

        function filtrar(termino) {
            const t = termino.trim().toLowerCase();
            if (!t) {
                pintar(cache);
                return;
            }

            const lista = cache.filter(function (a) {
                return ['nombre_rol', 'nombre_modulo', 'nombre_opcion', 'nombre_permiso']
                    .some(function (campo) {
                        return String(a[campo] || '').toLowerCase().includes(t);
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