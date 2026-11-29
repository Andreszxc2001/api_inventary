/**
 * ============================================================
 *  NOVENTRA - Cliente HTTP
 * ============================================================
 *  Centraliza todo lo que el front necesita para hablar con el
 *  Worker: la API Key, el token de sesion, el parseo de JSON y
 *  el manejo de errores. Las paginas NO usan fetch() directo,
 *  usan API.get() / API.post().
 * ============================================================
 */
(function (global) {
    'use strict';

    const CFG = global.APP_CONFIG;
    const URL_BASE = (CFG.API_BASE || '').replace(/\/+$/, '');
    const STORAGE = CFG.STORAGE;

    //---------------------------------------------------------//
    // Sesion
    //---------------------------------------------------------//
    const Sesion = {

        token() {
            return localStorage.getItem(STORAGE.token) || '';
        },

        usuario() {
            return leerJson(STORAGE.usuario, null);
        },

        credenciales() {
            return leerJson(STORAGE.credenciales, null);
        },

        guardar({ token, usuario, credenciales }) {
            if (token) localStorage.setItem(STORAGE.token, token);
            if (usuario) localStorage.setItem(STORAGE.usuario, JSON.stringify(usuario));
            if (credenciales) localStorage.setItem(STORAGE.credenciales, JSON.stringify(credenciales));
        },

        limpiar() {
            localStorage.removeItem(STORAGE.token);
            localStorage.removeItem(STORAGE.usuario);
            localStorage.removeItem(STORAGE.credenciales);
        },

        activa() {
            return Boolean(this.token());
        }
    };

    function leerJson(clave, porDefecto) {
        try {
            const bruto = localStorage.getItem(clave);
            return bruto ? JSON.parse(bruto) : porDefecto;
        } catch (e) {
            return porDefecto;
        }
    }

//---------------------------------------------------------//
    // Arma la URL final, convirtiendo {query} en querystring
    //---------------------------------------------------------//
    function construirUrl(ruta, query) {
        let url = URL_BASE + (ruta.startsWith('/') ? ruta : '/' + ruta);

        if (!query || typeof query !== 'object') return url;

        const params = new URLSearchParams();
        Object.keys(query).forEach(function (clave) {
            const valor = query[clave];
            if (valor === undefined || valor === null || valor === '') return;
            params.append(clave, valor);
        });

        const qs = params.toString();
        if (!qs) return url;

        return url + (url.indexOf('?') >= 0 ? '&' : '?') + qs;
    }

    //---------------------------------------------------------//
    // Carpeta raiz del front.
    // api.js se carga antes que layout.js, asi que no puede usar
    // Layout.raiz(). Se deduce de donde se cargo config.js:
    //   assets/js/config.js -> "../../" desde admin/modulos/crear.html
    //---------------------------------------------------------//
    function raiz() {
        const scripts = document.getElementsByTagName('script');
        for (let i = 0; i < scripts.length; i++) {
            const src = scripts[i].getAttribute('src') || '';
            const idx = src.indexOf('assets/js/config.js');
            if (idx >= 0) return src.slice(0, idx);
        }
        return '';
    }

    //---------------------------------------------------------//
    // Error de API: conserva status para poder reaccionar
    //---------------------------------------------------------//
    class ApiError extends Error {
        constructor(mensaje, status, cuerpo) {
            super(mensaje);
            this.name = 'ApiError';
            this.status = status;
            this.cuerpo = cuerpo || null;
        }
    }

    //---------------------------------------------------------//
    // Peticion base
    //---------------------------------------------------------//
    async function peticion(ruta, opciones = {}) {
        const metodo = (opciones.method || 'GET').toUpperCase();
        const url = construirUrl(ruta, opciones.query);

        const headers = Object.assign({}, opciones.headers || {});

        // El Worker exige la API Key en todas las peticiones
        if (CFG.API_KEY) headers['X-API-Key'] = CFG.API_KEY;

        // Token de sesion (lo requiere todo /api/* privado)
        const token = opciones.sinToken ? '' : Sesion.token();
        if (token) headers['Authorization'] = 'Bearer ' + token;

        // El Worker solo parsea el body si es application/json
        // FormData maneja su propio Content-Type con boundary
        let body;
        if (opciones.body && metodo !== 'GET' && metodo !== 'HEAD') {
            if (opciones.esFormData) {
                body = opciones.body;
            } else {
                headers['Content-Type'] = 'application/json';
                body = JSON.stringify(opciones.body);
            }
        }

        const usarCarga = opciones.cargando === true && !opciones.sinCarga;
        if (usarCarga) UI.iniciarCarga();

        try {
            let respuesta;
            try {
                respuesta = await fetch(url, {
                    method: metodo,
                    headers: headers,
                    body: body,
                    credentials: 'same-origin'
                });
            } catch (e) {
                throw new ApiError('No se pudo conectar con el servidor. Verifica que el Worker este corriendo.', 0, null);
            }

            const texto = await respuesta.text();
            let cuerpo = null;
            if (texto) {
                try {
                    cuerpo = JSON.parse(texto);
                } catch (e) {
                    cuerpo = { error: texto };
                }
            }

            if (!respuesta.ok) {
                const mensaje = (cuerpo && (cuerpo.error || cuerpo.message))
                    || 'Error ' + respuesta.status;

                if (respuesta.status === 401 && !opciones.sinToken) {
                    Sesion.limpiar();
                    redirigirLogin();
                }

                throw new ApiError(mensaje, respuesta.status, cuerpo);
            }

            return cuerpo;
        } finally {
            if (usarCarga) UI.finalizarCarga();
        }
    }

    function redirigirLogin() {
        if (document.body && document.body.dataset.pagina === 'login') return;
        if (!CFG.RUTAS.login) return;

        // raiz() es obligatorio: desde admin/modulos/crear.html un
        // "index.html" plano llevaria a admin/modules/index.html
        window.location.replace(raiz() + CFG.RUTAS.login + '?expired=1');
    }

    //---------------------------------------------------------//
    // API publica
    //---------------------------------------------------------//
    const API = {

        Sesion: Sesion,
        ApiError: ApiError,

        get(ruta, opciones) {
            return peticion(ruta, Object.assign({}, opciones, { method: 'GET' }));
        },

        post(ruta, body, opciones) {
            const esFormData = body instanceof FormData;
            return peticion(ruta, Object.assign({}, opciones, { 
                method: 'POST', 
                body: body || {},
                esFormData: esFormData
            }));
        },

        //--------------------------------------------------//
        // Auth
        //--------------------------------------------------//

        // El login NO lleva token, pero si lleva API Key
        login(email, password) {
            return peticion('/api/auth/login', {
                method: 'POST',
                body: { email: email, password: password },
                sinToken: true
            });
        },

        // /api/auth/me -> { user, usuario, credenciales }
        me() {
            return peticion('/api/auth/me', { method: 'GET' });
        },

        logout() {
            return peticion('/api/auth/logout', { method: 'POST' });
        },

        //--------------------------------------------------//
        // Helpers CRUD de las entidades con controlador
        //--------------------------------------------------//

        listar(entidad, query) {
            return this.get('/api/' + entidad, { query: query }).then((r) => {
                const datos = r && r.data;
                if (Array.isArray(datos)) return datos;
                if (datos && Array.isArray(datos.data)) return datos.data;
                return [];
            });
        },

        crear(entidad, datos) {
            return this.post('/api/' + entidad, Object.assign({ action: 'crear' }, datos))
                .then((r) => r.data);
        },

        editar(entidad, datos) {
            return this.post('/api/' + entidad, Object.assign({ action: 'editar' }, datos))
                .then((r) => r.data);
        },

        // Cada controlador espera su propio id (id_modulo, id_rol, ...),
        // por eso el campo es parametrizable.
        eliminar(entidad, id, campoId) {
            const cuerpo = { action: 'eliminar' };
            cuerpo[campoId || 'id'] = id;
            return this.post('/api/' + entidad, cuerpo);
        },

        buscar(entidad, termino) {
            return this.post('/api/' + entidad, { action: 'buscar', termino: termino })
                .then((r) => r.data || []);
        }
    };

    //---------------------------------------------------------//
    // Utilidades de UI compartidas
    //---------------------------------------------------------//
    const UI = {

        // Escapa texto antes de meterlo en innerHTML
        esc(valor) {
            if (valor === null || valor === undefined || valor === '') return '';
            return String(valor)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        },

        // Iconos centralizados por tipo de mensaje. Si hay que
        // cambiar el look, se toca aqui (JS) y app.css (estilos),
        // en NINGUN modulo.
        iconos: {
            success: 'fa-solid fa-circle-check',
            danger: 'fa-solid fa-circle-exclamation',
            warning: 'fa-solid fa-triangle-exclamation',
            info: 'fa-solid fa-circle-info'
        },

        // Contenedor unico de toasts (se crea una sola vez)
        _contenedorToasts() {
            let cont = document.getElementById('ui-toast-container');
            if (!cont) {
                cont = document.createElement('div');
                cont.id = 'ui-toast-container';
                cont.className = 'toast-container ui-toast-container';
                document.body.appendChild(cont);
            }
            return cont;
        },

        _carga: { activas: 0, temporizador: null, ocultarTemporizador: null, visible: false },

        _contenedorCarga() {
            let caja = document.getElementById('ui-loader');
            if (!caja) {
                caja = document.createElement('div');
                caja.id = 'ui-loader';
                caja.className = 'ui-loader d-none';
                caja.setAttribute('role', 'status');
                caja.setAttribute('aria-live', 'polite');
                caja.setAttribute('aria-hidden', 'true');
                caja.innerHTML =
                    '<div class="ui-loader-card">'
                    + '  <div class="ui-loader-spinner"><i class="fa-solid fa-circle-notch fa-spin"></i></div>'
                    + '  <div class="ui-loader-copy">'
                    + '    <strong data-ui-loader-texto>Cargando…</strong>'
                    + '    <span>Por favor espera</span>'
                    + '  </div>'
                    + '</div>';
                document.body.appendChild(caja);
            }
            return caja;
        },

        mostrarCargando(texto) {
            const caja = this._contenedorCarga();
            const etiqueta = caja.querySelector('[data-ui-loader-texto]');
            if (etiqueta) etiqueta.textContent = texto || 'Cargando…';
            caja.classList.remove('d-none');
            caja.setAttribute('aria-hidden', 'false');
            this._carga.visible = true;
        },

        ocultarCargando() {
            const caja = document.getElementById('ui-loader');
            if (caja) {
                caja.classList.add('d-none');
                caja.setAttribute('aria-hidden', 'true');
            }
            this._carga.visible = false;
        },

        iniciarCarga(texto) {
            this._carga.activas += 1;
            clearTimeout(this._carga.ocultarTemporizador);
            clearTimeout(this._carga.temporizador);
            const mensaje = texto || 'Cargando…';

            if (this._carga.visible) {
                this.mostrarCargando(mensaje);
                return;
            }

            this._carga.temporizador = setTimeout(() => {
                if (this._carga.activas > 0) this.mostrarCargando(mensaje);
            }, 220);
        },

        finalizarCarga() {
            this._carga.activas = Math.max(0, this._carga.activas - 1);
            if (this._carga.activas > 0) return;

            clearTimeout(this._carga.temporizador);
            this._carga.ocultarTemporizador = setTimeout(() => {
                if (this._carga.activas === 0) this.ocultarCargando();
            }, 400);
        },

        // --------------------------------------------------//
        // Toast centralizado: mensaje en la esquina superior
        // derecha. TODOS los modulos usan este mismo diseno
        // (espejo del toast del backend PHP).
        //
        //   UI.toast('success', 'Guardado correctamente');
        //   UI.toast('danger', 'No se pudo guardar', ['Detalle 1', 'Detalle 2']);
        //
        // Con detalles NO se oculta solo (autohide off), igual
        // que en la version PHP.
        // --------------------------------------------------//
        toast(tipo, texto, detalles) {
            const esc = this.esc;
            const tiposValidos = ['success', 'danger', 'warning', 'info'];
            const t = tiposValidos.indexOf(tipo) >= 0 ? tipo : 'info';
            const icono = this.iconos[t] || this.iconos.info;
            const cont = this._contenedorToasts();

            // Bloque de detalles: lista (array) o texto (string)
            let htmlDetalles = '';
            if (detalles) {
                if (Array.isArray(detalles)) {
                    htmlDetalles = '<div class="mt-2 small detalles-mensaje"><ul>'
                        + detalles.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('')
                        + '</ul></div>';
                } else {
                    htmlDetalles = '<div class="mt-2 small detalles-mensaje">' + esc(detalles) + '</div>';
                }
            }

            const el = document.createElement('div');
            el.id = 'messageToast_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
            el.className = 'toast align-items-center border-0 overflow-hidden ui-toast';
            el.setAttribute('role', 'alert');
            el.setAttribute('aria-live', 'assertive');
            el.setAttribute('aria-atomic', 'true');
            el.innerHTML =
                '<div class="d-flex">'
                + '  <div class="toast-body bg-' + t + ' text-white w-100">'
                + '    <div class="d-flex align-items-center">'
                + '      <i class="' + icono + ' me-2"></i>'
                + '      <span>' + esc(texto) + '</span>'
                + '    </div>'
                + '    ' + htmlDetalles
                + '  </div>'
                + '  <button type="button" class="btn-close btn-close-white m-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button>'
                + '</div>';

            cont.appendChild(el);

            // Sin Bootstrap no hay animacion de cierre
            if (typeof bootstrap === 'undefined' || !bootstrap.Toast) {
                console.error('Bootstrap no disponible para toasts');
                return el;
            }

            const toast = new bootstrap.Toast(el, {
                autohide: !detalles,
                delay: detalles ? 0 : 3000
            });

            // Limpia el DOM al terminar la animacion de cierre
            el.addEventListener('hidden.bs.toast', function () {
                setTimeout(function () {
                    const caja = el.closest('.ui-toast-container');
                    el.remove();
                    if (caja && !caja.children.length) caja.remove();
                }, 300);
            });

            toast.show();
            return el;
        },

        // Mensaje para los modulos. Alias del toast: cualquier
        // pagina/module nuevo solo necesita UI.alerta(tipo, msg).
        alerta(tipo, texto, detalles) {
            return this.toast(tipo, texto, detalles);
        },

        // Cierra los mensajes pendientes (misma semantica que
        // antes: limpiar mensajes previos antes de una accion)
        limpiarAlertas() {
            const caja = document.getElementById('alertas');
            if (caja) caja.innerHTML = '';

            Array.prototype.forEach.call(
                document.querySelectorAll('.ui-toast'),
                function (el) { el.remove(); }
            );

            const cont = document.getElementById('ui-toast-container');
            if (cont && !cont.children.length) cont.remove();
        },

        // Contenido estandar para el <tbody> de una tabla
        estadoTabla(mensaje, texto, icono) {
            if (/cargando/i.test(String(mensaje || ''))) {
                return '<tr><td colspan="100" class="table-state table-state-loading">' +
                    '<span class="skeleton-line"></span>' +
                    '<span class="skeleton-line short"></span>' +
                    '<span class="skeleton-line"></span>' +
                    '</td></tr>';
            }

            return '<tr><td colspan="100" class="table-state">' +
                '<i class="' + (icono || 'fa-solid fa-inbox') + '"></i>' +
                '<span class="table-state-title">' + this.esc(mensaje) + '</span>' +
                (texto ? '<span class="table-state-text">' + this.esc(texto) + '</span>' : '') +
                '</td></tr>';
        },

        // Formato de fecha de la BD
        fecha(valor) {
            if (!valor) return '';
            const d = new Date(valor);
            if (isNaN(d.getTime())) return String(valor);
            return d.toLocaleString('es-CO', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        },

        // Activa / desactiva la carga de un contenedor
        cargando(elemento, activo) {
            if (!elemento) return;
            elemento.classList.toggle('is-loading', Boolean(activo));
        },

        // Rellena un <select> con items [{id, texto}]
        llenarSelect(select, items, valorSeleccionado, textoVacio) {
            if (!select) return;
            const opciones = [];

            if (textoVacio !== undefined) {
                opciones.push('<option value="">' + this.esc(textoVacio) + '</option>');
            }

            items.forEach((item) => {
                const id = item.id !== undefined ? item.id : item.value;
                const texto = item.texto !== undefined ? item.texto : item.label;
                const selected = String(id) === String(valorSeleccionado) ? ' selected' : '';
                opciones.push('<option value="' + this.esc(id) + '"' + selected + '>' + this.esc(texto) + '</option>');
            });

            select.innerHTML = opciones.join('');
        }
    };

    global.API = API;
    global.UI = UI;

})(window);
