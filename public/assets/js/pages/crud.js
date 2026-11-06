/**
 * ============================================================
 *  CRUD generico
 * ============================================================
 *  Reutiliza la misma logica (listar, crear, editar, eliminar,
 *  buscar) para modulos, opciones, permisos, roles, usuarios,
 *  etc. Cada pagina solo declara su configuracion.
 *
 *  Uso:
 *      Crud.init({
 *          entidad: 'modulos',
 *          idCampo: 'id_modulo',
 *          etiqueta: 'módulo',
 *          recurso: 'modulos',
 *          fila: (item) => '<tr>...</tr>',
 *          abrirEditar: (item) => { ... },
 *          campos: { nombre_modulo: 'nombre_modulo', ... }
 *      });
 * ============================================================
 */
window.Crud = (function () {
    'use strict';

    const esc = UI.esc;

    let cfg = null;
    let cache = [];

    //---------------------------------------------------------//
    // Helpers de permisos
    //---------------------------------------------------------//
    function puede(accion) {
        if (!cfg.recurso) return true;
        if (window.Layout && typeof Layout.tienePermiso === 'function') {
            return Layout.tienePermiso(cfg.recurso, accion);
        }
        return true;
    }

    //---------------------------------------------------------//
    // Pintar filas
    //---------------------------------------------------------//
    function pintar(lista) {
        cache = lista || [];
        const cuerpo = document.getElementById(cfg.tbody || 'tbody-modulos');
        if (!cuerpo) return;

        const contador = document.getElementById(cfg.contador || 'contador');
        if (contador) {
            contador.textContent = '(' + cache.length + ' registro' + (cache.length === 1 ? '' : 's') + ')';
        }

        if (!cache.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin registros',
                'Usa el formulario de arriba para crear el primero',
                'fa-solid fa-inbox'
            );
            return;
        }

        cuerpo.innerHTML = cache.map(cfg.fila).join('');
    }

    function filtrar(termino) {
        const t = termino.trim().toLowerCase();
        if (!t) {
            pintar(cache);
            return;
        }
        const lista = cache.filter(function (item) {
            return cfg.columnas.some(function (campo) {
                return String(item[campo] || '').toLowerCase().includes(t);
            });
        });

        if (!lista.length) {
            document.getElementById(cfg.tbody || 'tbody-modulos').innerHTML =
                UI.estadoTabla('Sin coincidencias', 'No encontramos "' + termino + '"', 'fa-solid fa-magnifying-glass');
            return;
        }
        pintar(lista);
    }

    //---------------------------------------------------------//
    // Cargar listado
    //---------------------------------------------------------//
    async function cargar() {
        const cuerpo = document.getElementById(cfg.tbody || 'tbody-modulos');
        UI.cargando(cuerpo, true);
        try {
            const lista = await API.listar(cfg.entidad);
            pintar(lista);
        } catch (e) {
            UI.alerta('danger', e.message);
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    e.status === 403 ? 'Sin permiso' : 'No se pudo cargar',
                    e.message,
                    e.status === 403 ? 'fa-solid fa-lock' : 'fa-solid fa-triangle-exclamation'
                );
            }
        } finally {
            UI.cargando(cuerpo, false);
        }
    }

    //---------------------------------------------------------//
    // Crear
    //---------------------------------------------------------//
    function conectarFormulario() {
        const form = document.getElementById(cfg.formCrear);
        if (!form) return;

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            event.stopPropagation();
            UI.limpiarAlertas();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
            }

            try {
                const datos = Object.assign({}, cfg.campos, leerCampos(form));
                if (cfg.antesCrear) cfg.antesCrear(datos, form);

                const r = await API.post('/api/' + cfg.entidad, Object.assign({ action: 'crear' }, datos));
                UI.alerta('success', r.message || (cfg.etiqueta + ' creado correctamente'));

                form.reset();
                form.classList.remove('was-validated');
                await cargar();

            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = htmlOriginal;
                }
            }
        });
    }

    //---------------------------------------------------------//
    // Editar
    //---------------------------------------------------------//
    function conectarModalEditar() {
        const modalEl = document.getElementById(cfg.modalEditar);
        const form = document.getElementById(cfg.formEditar);
        if (!modalEl || !form) return;

        modalEl.addEventListener('show.bs.modal', function (event) {
            const boton = event.relatedTarget;
            if (!boton) return;
            const id = boton.dataset.id;
            const item = cache.find(function (x) {
                return String(x[cfg.idCampo]) === String(id);
            });
            if (!item) return;

            form.querySelector('[name="' + cfg.idCampo + '"]').value = item[cfg.idCampo] || '';
            if (cfg.abrirEditar) cfg.abrirEditar(item, form);

            Object.keys(cfg.camposEditar || {}).forEach(function (nameInput) {
                const input = form.querySelector('[name="' + nameInput + '"]');
                if (input) input.value = item[cfg.camposEditar[nameInput]] || '';
            });
        });

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            UI.limpiarAlertas();

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
            }

            try {
                const datos = { };
                datos[cfg.idCampo] = form.querySelector('[name="' + cfg.idCampo + '"]').value;

                // Solo los campos declarados para editar
                Object.keys(cfg.camposEditar || {}).forEach(function (nameInput) {
                    const input = form.querySelector('[name="' + nameInput + '"]');
                    if (input) datos[cfg.camposEditar[nameInput]] = input.value;
                });

                if (cfg.antesEditar) cfg.antesEditar(datos, form);

                const r = await API.post('/api/' + cfg.entidad, Object.assign({ action: 'editar' }, datos));
                UI.alerta('success', r.message || (cfg.etiqueta + ' actualizado correctamente'));

                bootstrap.Modal.getInstance(modalEl).hide();
                await cargar();

            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = htmlOriginal;
                }
            }
        });
    }

    //---------------------------------------------------------//
    // Eliminar
    //---------------------------------------------------------//
    function conectarModalEliminar() {
        const modalEl = document.getElementById(cfg.modalEliminar);
        const form = document.getElementById(cfg.formEliminar);
        if (!modalEl || !form) return;

        const texto = document.getElementById(cfg.nombreEliminar || 'nombre-a-eliminar');

        modalEl.addEventListener('show.bs.modal', function (event) {
            const boton = event.relatedTarget;
            if (!boton) return;
            form.querySelector('[name="' + cfg.idCampo + '"]').value = boton.dataset.id;
            if (texto) texto.textContent = boton.dataset.nombre || '';
        });

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            UI.limpiarAlertas();

            const btn = form.querySelector('[type="submit"]');
            if (btn) btn.disabled = true;

            try {
                const id = form.querySelector('[name="' + cfg.idCampo + '"]').value;

                // El controlador espera su campo propio (id_modulo,
                // id_rol, id_usuario...). Enviar "id" generico fallaba.
                const cuerpo = { action: 'eliminar' };
                cuerpo[cfg.idCampo] = id;

                const r = await API.post('/api/' + cfg.entidad, cuerpo);
                UI.alerta('success', r.message || (cfg.etiqueta + ' eliminado correctamente'));

                bootstrap.Modal.getInstance(modalEl).hide();
                await cargar();

            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                if (btn) btn.disabled = false;
            }
        });
    }

    //---------------------------------------------------------//
    // Buscador
    //---------------------------------------------------------//
    function conectarBuscador() {
        const form = document.getElementById('form-buscar');
        const input = document.getElementById('input-buscar');
        if (!form || !input) return;

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            filtrar(input.value);
        });

        input.addEventListener('input', function () {
            if (!input.value.trim()) pintar(cache);
            else filtrar(input.value);
        });
    }

    //---------------------------------------------------------//
    // Leer campos del form segun config
    //---------------------------------------------------------//
    function leerCampos(form) {
        const datos = {};
        Object.keys(cfg.campos || {}).forEach(function (nameInput) {
            const input = form.querySelector('[name="' + nameInput + '"]');
            if (!input) return;
            datos[cfg.campos[nameInput]] = input.type === 'checkbox' ? input.checked : input.value;
        });
        return datos;
    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    function init(config) {
        cfg = Object.assign({
            entidad: '',
            idCampo: 'id',
            etiqueta: 'registro',
            recurso: null,
            tbody: 'tbody-modulos',
            campos: {},
            camposEditar: {},
            columna: null
        }, config);

        // Campos por los que se busca
        if (!cfg.columnas) {
            cfg.columnas = Object.keys(cfg.campos).map(function (k) { return cfg.campos[k]; });
        }

        // Oculta el formulario de crear si no tiene permiso
        const formCrear = document.getElementById(cfg.formCrear);
        if (formCrear && !puede('create')) {
            const tarjeta = formCrear.closest('.card');
            if (tarjeta) tarjeta.classList.add('d-none');
        }

        conectarFormulario();
        conectarModalEditar();
        conectarModalEliminar();
        conectarBuscador();

        cargar();
    }

    return {
        init: init,
        recargar: cargar,
        refrescar: pintar,
        puede: puede
    };

})();
