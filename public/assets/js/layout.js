/**
 * ============================================================
 *  NOVENTRA - Layout compartido
 * ============================================================
 *  Inyecta el header, el sidebar y el footer en cualquier
 *  pagina. El menu esta DEFINIDO UNA SOLA VEZ aqui, asi que
 *  para agregar o quitar una seccion solo editas MENUS.
 *
 *  Uso en cada pagina:
 *      <body data-pagina="dashboard" data-menu="principal">
 *      ...
 *      <script src="assets/js/config.js"></script>
 *      <script src="assets/js/api.js"></script>
 *      <script src="assets/js/layout.js"></script>
 *      <script src="assets/js/app.js"></script>
 *      <script>Layout.init();</script>
 * ============================================================
 */
(function (global) {
    'use strict';

    const CFG = global.APP_CONFIG;

    //---------------------------------------------------------//
    // Mapa de permisos: se lee del catalogo JSON compartido con
    // el Worker, para no duplicar modulos ni opciones aqui.
    //---------------------------------------------------------//
    let RECURSOS = {};
    let CATALOGO = null;

    //---------------------------------------------------------//
    // MENU: edita solo este bloque para cambiar la navegacion
    //---------------------------------------------------------//
    const MENUS = {

        principal: [
            {
                items: [
                    { id: 'dashboard', icono: 'fas fa-layer-group', texto: 'Inicio', href: 'dashboard.html' },

                    {
                        id: 'clientes', icono: 'fa-solid fa-users', texto: 'Clientes', recurso: 'clientes',
                        children: [
                            { id: 'clientes-crear', texto: 'Crear cliente', href: 'clientes/crear.html' },
                            { id: 'clientes-ver', texto: 'Gestionar clientes', href: 'clientes/view_clientes.html' }
                        ]
                    },
                    {
                        id: 'proveedores', icono: 'fa-solid fa-truck', texto: 'Proveedores', recurso: 'proveedores',
                        children: [
                            { id: 'proveedores-crear', texto: 'Crear proveedor', href: 'proveedores/crear.html' },
                            { id: 'proveedores-ver', texto: 'Gestionar proveedores', href: 'proveedores/view_proveedores.html' }
                        ]
                    },
                    {
                        id: 'compras', icono: 'fa-solid fa-file-invoice-dollar', texto: 'Compras', recurso: 'compras',
                        children: [
                            { id: 'compras-crear', texto: 'Nueva compra', href: 'compras/crear_compra.html' },
                            { id: 'compras-ver', texto: 'Gestionar compras', href: 'compras/view_compras.html' },
                            { id: 'compras-articulos', texto: 'Artículos', href: 'compras/articulos.html' }
                        ]
                    },
                    {
                        id: 'productos', icono: 'fa-solid fa-drumstick-bite', texto: 'Productos', recurso: 'productos',
                        children: [
                            { id: 'productos-crear', texto: 'Nuevo producto', href: 'productos/view_productos.html' },
                            { id: 'productos-lista', texto: 'Gestionar productos', href: 'productos/lista_productos.html' }
                        ]
                    },
                    {
                        id: 'inventario', icono: 'fa-solid fa-boxes-stacked', texto: 'Inventario', recurso: 'inventario',
                        children: [
                            { id: 'inventario', texto: 'Gestionar inventario', href: 'inventario/view_inventario.html' }
                        ]
                    },
                    {
                        id: 'ventas', icono: 'fa-solid fa-cash-register', texto: 'Ventas',
                        children: [
                            { id: 'ventas-crear', texto: 'Nueva venta', href: 'ventas/crear_venta.html', recurso: 'ventas' },
                            { id: 'ventas', texto: 'Gestionar ventas', href: 'ventas/list_venta.html',  recurso: 'ventas' },
                            { id: 'caja', texto: 'Caja', href: 'caja/view_caja.html', recurso: 'caja' }
                        ]
                    },
                    {
                        id: 'mesas', icono: 'fa-solid fa-chair', texto: 'Mesas', recurso: 'mesas',
                        href: 'mesas/view_mesas.html'
                    },
                    {
                        id: 'cocina', icono: 'fa-solid fa-fire-burner', texto: 'Cocina', recurso: 'cocina',
                        href: 'cocina/view_cocina.html'
                    },
                    {
                        id: 'reportes', icono: 'fa-solid fa-chart-pie', texto: 'Reportes', recurso: 'reportes',
                        children: [
                            { id: 'reportes-ver', texto: 'Ver reportes', href: 'reportes/view_reportes.html' }
                        ]
                    }
                ]
            },
            {
                titulo: 'Otras secciones',
                items: [
                    { id: 'perfil', icono: 'fas fa-user-circle', texto: 'Perfil', href: 'admin/users/profile.html' },
                    { id: 'view_config', icono: 'fas fa-cog', texto: 'Configuración', href: 'admin/view_config.html' },
                    { id: 'faq', icono: 'fas fa-question-circle', texto: 'F.A.Q', href: '#' },
                    { id: 'soporte', icono: 'fa-solid fa-phone-volume', texto: 'Soporte técnico', href: '#' },
                    { id: 'info', icono: 'fas fa-info-circle', texto: 'Información del sistema', href: '#' }
                ]
            }
        ],

        config: [
            {
                items: [
                    { id: 'view_config', icono: 'fa-solid fa-gear', texto: 'Configuración', href: 'admin/view_config.html' },
                    {
                        id: 'usuarios', icono: 'fa-solid fa-users', texto: 'Usuarios', recurso: 'usuarios',
                        children: [
                            { id: 'usuarios-crear', texto: 'Crear usuario', href: 'admin/users/create.html' },
                            { id: 'perfil', texto: 'Perfil', href: 'admin/users/profile.html' },
                            { id: 'usuarios-editar', texto: 'Actualizar o eliminar', href: 'admin/users/edit.html' }
                        ]
                    },
                    {
                        id: 'roles', icono: 'fa-solid fa-user-shield', texto: 'Roles', recurso: 'roles',
                        children: [
                            { id: 'roles-crear', texto: 'Gestionar roles', href: 'admin/roles/create.html' }
                        ]
                    },
                    {
                        id: 'modulos', icono: 'fa-solid fa-cubes', texto: 'Módulos', recurso: 'modulos',
                        children: [
                            { id: 'modulos-crear', texto: 'Gestionar módulos', href: 'admin/modules/create.html' }
                        ]
                    },
                    {
                        id: 'opciones', icono: 'fa-solid fa-code-compare', texto: 'Opciones', recurso: 'opciones',
                        children: [
                            { id: 'opciones-crear', texto: 'Gestionar opciones', href: 'admin/options/create.html' }
                        ]
                    },
                    {
                        id: 'permisos', icono: 'fa-solid fa-key', texto: 'Permisos', recurso: 'permisos',
                        children: [
                            { id: 'permisos-crear', texto: 'Gestionar permisos', href: 'admin/permissions/create.html' }
                        ]
                    },
                    {
                        id: 'rpmo', icono: 'fa-solid fa-diagram-project', texto: 'Asignar permisos', recurso: 'rpmo',
                        children: [
                            { id: 'rpmo-crear', texto: 'Asignar por rol', href: 'admin/rpmo/create.html' }
                        ]
                    },
                    {
                        id: 'accesos', icono: 'fa-solid fa-shield-halved', texto: 'Matriz de accesos', recurso: 'accesos',
                        children: [
                            { id: 'accesos-matriz', texto: 'Roles y permisos', href: 'admin/accesos/matriz.html' }
                        ]
                    }
                ]
            },
            {
                titulo: 'Otras secciones',
                items: [
                    { id: 'perfil', icono: 'fas fa-user-circle', texto: 'Perfil', href: 'admin/users/profile.html' },
                    { id: 'dashboard', icono: 'fa-solid fa-house', texto: 'Dashboard', href: 'dashboard.html' },
                    { id: 'faq', icono: 'fas fa-question-circle', texto: 'F.A.Q', href: '#' },
                    { id: 'soporte', icono: 'fa-solid fa-phone-volume', texto: 'Soporte técnico', href: '#' }
                ]
            }
        ]
    };

    //---------------------------------------------------------//
    // Promesa "ready": las paginas la esperan con
    //    Layout.ready.then(() => Crud.init({...}))
    // para no arrancar antes de que existan header, sidebar
    // y los permisos frescos.
    //---------------------------------------------------------//
    let marcarListo;
    const ready = new Promise(function (resolver) { marcarListo = resolver; });

    //---------------------------------------------------------//
    // Estado
    //---------------------------------------------------------//
    let usuarioActual = null;
    let credencialesActuales = {};

    //---------------------------------------------------------//
    // Catalogo: el mismo JSON que usa el Worker. Si falla, el
    // back sigue protegiendo; aqui solo se ocultan opciones.
    //---------------------------------------------------------//
    async function cargarCatalogo() {
        try {
            const respuesta = await fetch(RAIZ + 'assets/js/catalogo_permisos.json', { cache: 'no-cache' });
            if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);

            CATALOGO = await respuesta.json();
            RECURSOS = {};

            (CATALOGO.modulos || []).forEach(function (modulo) {
                (modulo.opciones || []).forEach(function (opcion) {
                    (opcion.recursos || []).forEach(function (recurso) {
                        RECURSOS[recurso] = { modulo: modulo.clave, opcion: opcion.clave };
                    });
                });
            });
        } catch (e) {
            console.warn('[Layout] No se pudo cargar el catalogo de permisos:', e.message);
        }
    }

    //---------------------------------------------------------//
    // Permisos (mismo criterio que functions/rbac.js)
    //---------------------------------------------------------//
    function esAdmin() {
        const rol = usuarioActual && usuarioActual.rol;
        const nombre = (rol && rol.nombre_rol) || (usuarioActual && usuarioActual.nombre_rol) || '';
        return ['admin', 'administrador'].includes(String(nombre).trim().toLowerCase());
    }

    function tienePermiso(recurso, accion) {
        if (esAdmin()) return true;
        if (!recurso) return true;

        const ref = RECURSOS[recurso];
        if (!ref) return false;

        const opciones = credencialesActuales[ref.modulo];
        if (!opciones) return false;

        const acciones = opciones[ref.opcion];
        if (!acciones) return false;

        return acciones[accion || 'read'] === true;
    }

    //---------------------------------------------------------//
    // Indicador de turno en la barra superior. Si no hay
    // permiso de caja (o falla la consulta) se deja "Sin turno"
    // sin interrumpir el resto del layout.
    //---------------------------------------------------------//
    async function actualizarIndicadorCaja() {
        const nodo = document.getElementById('indicador-turno');
        if (!nodo || !API.Sesion.activa() || !tienePermiso('caja', 'read')) return;

        try {
            const respuesta = await API.get('/api/caja', { query: { action: 'resumen' } });
            const lista = Array.isArray(respuesta && respuesta.data) ? respuesta.data : [];
            const turno = lista[0] || null;

            if (!turno) {
                nodo.innerHTML = '<i class="fa-solid fa-circle-xmark text-warning me-1"></i> Sin turno';
                return;
            }

            const fecha = new Date(turno.fecha_apertura);
            const hora = isNaN(fecha.getTime())
                ? ''
                : fecha.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });

            nodo.innerHTML = '<i class="fa-solid fa-circle-check text-success me-1"></i> '
                + UI.esc('Turno abierto desde las ' + hora);
        } catch (e) {
            return;
        }
    }

    //---------------------------------------------------------//
    // Datos del usuario para el header
    //---------------------------------------------------------//
    function nombreCompleto() {
        if (!usuarioActual) return 'Usuario';
        const n = (usuarioActual.nombre || '').trim();
        const a = (usuarioActual.apellido || '').trim();
        const completo = (n + ' ' + a).trim();
        return completo || usuarioActual.email || 'Usuario';
    }

    function nombreRol() {
        if (!usuarioActual) return '';
        const rol = usuarioActual.rol || {};
        return rol.nombre_rol || (usuarioActual.id_rol ? 'Rol #' + usuarioActual.id_rol : 'Sin rol');
    }

    //---------------------------------------------------------//
    // Rutas: las del menu son relativas a la raiz, pero el
    // <body> vive en subcarpetas. Resolvemos con <base> o con
    // la carpeta actual calculada en JS.
    //---------------------------------------------------------//
    function rutaRaiz() {
        // assets/js/layout.js -> ../../
        const scripts = document.getElementsByTagName('script');
        for (let i = 0; i < scripts.length; i++) {
            const src = scripts[i].getAttribute('src') || '';
            const idx = src.indexOf('assets/js/layout.js');
            if (idx >= 0) return src.slice(0, idx);
        }
        return '';
    }

    let RAIZ = '';

    function href(ruta) {
        if (!ruta || ruta === '#') return '#';
        if (/^https?:/i.test(ruta) || ruta.startsWith('/')) return ruta;
        return RAIZ + ruta;
    }

    //---------------------------------------------------------//
    // HEADER
    //---------------------------------------------------------//
    function renderHeader() {
        const esc = UI.esc;
        const R = CFG.RUTAS;

        // El usuario no tiene columna "perfil" en la BD todavia,
        // asi que usamos un avatar SVG embebido. Reemplazalo por
        // <img src="..."> cuando agregues la columna.
        const avatar = '<span class="rounded-circle d-inline-flex align-items-center justify-content-center text-white"'
            + ' style="width:36px;height:36px;background:#095def;font-size:0.85rem;font-weight:700;">'
            + esc(nombreCompleto().charAt(0).toUpperCase()) + '</span>';

        const html =
        '<header id="header" class="header fixed-top d-flex align-items-center justify-content-between px-3">'
        + '  <div class="toggle-wrapper d-flex align-items-center">'
        + '    <i class="fas fa-bars toggle-sidebar-btn me-3" style="cursor:pointer;" title="Menú"></i>'
        + '  </div>'
        + '  <div class="logo-container position-absolute start-50 translate-middle-x">'
        + '    <a href="' + href(R.dashboard) + '" class="logo d-flex align-items-center">'
        + '      <img src="' + href(CFG.LOGO) + '" alt="Logo" style="height:55px;" onerror="this.style.display=\'none\'">'
        + '    </a>'
        + '  </div>'
        + '  <nav class="header-nav ms-auto">'
        + '    <ul class="d-flex align-items-center list-unstyled mb-0">'
        + '      <li class="nav-item d-none d-sm-block me-3">'
        + '        <a class="nav-link nav-profile py-0 small text-muted" id="indicador-turno"'
        + '           href="' + href('caja/view_caja.html') + '" title="Estado de la caja">'
        + '          <i class="fa-solid fa-circle-xmark text-warning me-1"></i> Sin turno</a>'
        + '      </li>'
        + '      <li class="nav-item dropdown pe-0">'
        + '        <a class="nav-link nav-profile d-flex align-items-center" href="#" id="profileDropdown"'
        + '           role="button" data-bs-toggle="dropdown" aria-expanded="false">'
        + '          ' + avatar
        + '          <span class="d-none d-md-block dropdown-toggle ps-2">' + esc(nombreCompleto()) + '</span>'
        + '        </a>'
        + '        <ul class="dropdown-menu dropdown-menu-end dropdown-menu-arrow" aria-labelledby="profileDropdown">'
        + '          <li class="dropdown-header text-center">'
        + '            <h6 class="mb-0" style="font-size:14px;">' + esc(nombreCompleto()) + '</h6>'
        + '            <small class="text-muted"><i class="fa-solid fa-shield-halved"></i> ' + esc(nombreRol()) + '</small>'
        + '          </li>'
        + '          <li><hr class="dropdown-divider"></li>'
        + '          <li><a class="dropdown-item d-flex align-items-center" href="' + href(R.perfil) + '">'
        + '            <i class="fa-solid fa-user"></i> Perfil</a></li>'
        + '          <li><hr class="dropdown-divider"></li>'
        + '          <li><a class="dropdown-item d-flex align-items-center" href="' + href(R.configuracion) + '">'
        + '            <i class="fa-solid fa-gear"></i> Configuración</a></li>'
        + '          <li><hr class="dropdown-divider"></li>'
        + '          <li><button class="dropdown-item d-flex align-items-center w-100 border-0 bg-transparent" id="btn-logout">'
        + '            <i class="fa-solid fa-right-from-bracket"></i> Cerrar sesión</button></li>'
        + '        </ul>'
        + '      </li>'
        + '    </ul>'
        + '  </nav>'
        + '</header>';

        return html;
    }

    //---------------------------------------------------------//
    // SIDEBAR
    //---------------------------------------------------------//
    function itemVisible(item) {
        if (item.recurso) return tienePermiso(item.recurso, 'read');
        return true;
    }

    function renderItem(item, paginaActual) {
        const esc = UI.esc;
        const activo = item.id === paginaActual ? ' active' : '';

        // Item con submenus
        if (item.children && item.children.length) {
            const visibles = item.children.filter(function (f) { return itemVisible(f); });
            if (!visibles.length) return '';

            const hijoActivo = visibles.some(function (f) { return f.id === paginaActual; });
            const collapseId = 'sub-' + item.id;

            const links = visibles.map(function (f) {
                const a = f.id === paginaActual ? ' active' : '';
                return '<li><a href="' + href(f.href) + '" class="' + a.trim() + '">'
                    + '<i class="fa-solid fa-caret-right"></i><span>' + esc(f.texto) + '</span></a></li>';
            }).join('');

            return '<li class="nav-item">'
                + '<a class="nav-link collapsed' + (hijoActivo ? '' : '') + '" data-bs-toggle="collapse"'
                + ' href="#' + collapseId + '" aria-expanded="' + (hijoActivo ? 'true' : 'false') + '">'
                + '<i class="' + item.icono + ' me-2"></i><span>' + esc(item.texto) + '</span>'
                + '<i class="bi bi-chevron-down ms-auto"></i></a>'
                + '<ul id="' + collapseId + '" class="nav-content collapse' + (hijoActivo ? ' show' : '') + '">' + links + '</ul>'
                + '</li>';
        }

        // Item simple
        return '<li class="nav-item">'
            + '<a class="nav-link collapsed' + activo + '" href="' + href(item.href) + '">'
            + '<i class="' + item.icono + ' me-2"></i><span>' + esc(item.texto) + '</span></a></li>';
    }

    function renderSidebar(menu, paginaActual) {
        const grupos = MENUS[menu] || MENUS.principal;
        const lista = grupos.map(function (grupo) {
            const items = (grupo.items || []).filter(itemVisible).map(function (item) {
                return renderItem(item, paginaActual);
            }).join('');

            if (!items) return '';

            const titulo = grupo.titulo
                ? '<li class="nav-heading">' + UI.esc(grupo.titulo) + '</li>'
                : '';

            return titulo + items;
        }).join('');

        return '<aside id="sidebar" class="sidebar">'
            + '<ul class="sidebar-nav" id="sidebar-nav">' + lista + '</ul>'
            + '</aside>';
    }

    //---------------------------------------------------------//
    // FOOTER
    //---------------------------------------------------------//
    function renderFooter() {
        return '<footer class="footer mt-auto py-3 bg-light text-center">'
            + '  <div class="container">'
            + '    <span class="text-muted small d-sm-block">'
            + '      &copy; <span id="currentYear"></span> <strong>' + UI.esc(CFG.EMPRESA) + '</strong> | Todos los derechos reservados.'
            + '    </span>'
            + '  </div>'
            + '</footer>'
            + '<a href="#" class="back-to-top d-flex align-items-center justify-content-center">'
            + '  <i class="bi bi-arrow-up-short"></i></a>';
    }

    //---------------------------------------------------------//
    // Sidebar: en escritorio colapsa el menu, en movil lo
    // muestra encima con overlay. Este es el UNICO lugar que
    // escucha el boton, porque el header se inyecta despues.
    //---------------------------------------------------------//
    function montarSidebar() {
        const sidebar = document.getElementById('sidebar');
        if (!sidebar) return;

        let backdrop = null;

        function abrir() {
            sidebar.classList.add('show');
            if (!backdrop) {
                backdrop = document.createElement('div');
                backdrop.className = 'sidebar-backdrop';
                backdrop.addEventListener('click', cerrar);
                document.body.appendChild(backdrop);
            }
        }

        function cerrar() {
            sidebar.classList.remove('show');
            if (backdrop) {
                backdrop.remove();
                backdrop = null;
            }
        }

        const boton = document.querySelector('.toggle-sidebar-btn');
        if (boton) {
            boton.addEventListener('click', function () {
                if (window.innerWidth >= 992) {
                    document.body.classList.toggle('toggle-sidebar');
                } else if (sidebar.classList.contains('show')) {
                    cerrar();
                } else {
                    abrir();
                }
            });
        }

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') cerrar();
        });

        // Navegar en movil debe cerrar el menu
        sidebar.addEventListener('click', function (e) {
            if (window.innerWidth < 992 && e.target.closest('a')) cerrar();
        });

        // Vuelve a desktop: limpia el estado movil
        window.addEventListener('resize', function () {
            if (window.innerWidth >= 992) cerrar();
        });
    }

    //---------------------------------------------------------//
    // Montaje
    //---------------------------------------------------------//
    function inyectar(html, antesDe) {
        const marca = document.createElement('div');
        marca.innerHTML = html;

        const nodos = Array.prototype.slice.call(marca.children);
        nodos.forEach(function (nodo) {
            if (antesDe && antesDe.parentNode) {
                antesDe.parentNode.insertBefore(nodo, antesDe);
            } else {
                document.body.appendChild(nodo);
            }
        });
    }

    async function cargarPerfil() {
        try {
            const r = await API.me();
            usuarioActual = r.usuario || null;
            credencialesActuales = r.credenciales || {};
            API.Sesion.guardar({ usuario: usuarioActual, credenciales: credencialesActuales });
        } catch (e) {
            // 401 ya limpio la sesion y redirigio
            console.warn('[Layout] No se pudo refrescar el perfil:', e.message);
        }
    }

    //---------------------------------------------------------//
    // Boton de logout (se repinta el header, asi que se
    // conecta por delegacion y no por elemento)
    //---------------------------------------------------------//
    function conectarLogout() {
        const btn = document.getElementById('btn-logout');
        if (!btn || btn.dataset.conectado === '1') return;

        btn.dataset.conectado = '1';
        btn.addEventListener('click', async function () {
            btn.disabled = true;
            try {
                await API.logout();
            } catch (e) {
                // si ya estaba cerrado, seguimos limpiando
            }
            API.Sesion.limpiar();
            window.location.replace(href(CFG.RUTAS.login));
        });
    }

    //---------------------------------------------------------//
    // Tomy: carga el chat centralizado en todas las paginas
    // que usan el layout. Si ya esta cargado, no hace nada.
    //---------------------------------------------------------//
    function cargarTomy() {
        if (global.Tomy || document.getElementById('tomy-script')) return;

        if (!document.getElementById('tomy-contextos-script')) {
            const contextos = document.createElement('script');
            contextos.id = 'tomy-contextos-script';
            contextos.src = RAIZ + 'assets/js/tomy-contextos.js';
            contextos.async = false;
            document.body.appendChild(contextos);
        }

        const script = document.createElement('script');
        script.id = 'tomy-script';
        script.src = RAIZ + 'assets/js/tomy.js';
        script.async = false;
        document.body.appendChild(script);
    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    async function init() {
        const body = document.body;
        const pagina = body.dataset.pagina || '';
        const menu = body.dataset.menu || 'principal';
        const paginaActual = body.dataset.paginaActual || '';

        RAIZ = rutaRaiz();
        await cargarCatalogo();

        // Usa lo cacheado para pintar de inmediato
        usuarioActual = API.Sesion.usuario();
        credencialesActuales = API.Sesion.credenciales() || {};

        // Guarda de sesion
        if (pagina !== 'login' && !API.Sesion.activa()) {
            marcarListo();
            window.location.replace(href(CFG.RUTAS.login) + '?expired=1');
            return;
        }

        const main = document.getElementById('main');

        inyectar(renderHeader() + renderSidebar(menu, paginaActual || pagina), main);
        if (main) inyectar(renderFooter(), main.nextSibling);
        else inyectar(renderFooter(), null);

        montarSidebar();
        conectarLogout();
        cargarTomy();

        // Año del footer
        const anio = document.getElementById('currentYear');
        if (anio) anio.textContent = new Date().getFullYear();

        // Refresca usuario + credenciales (rol, permisos, foto)
        if (pagina !== 'login') {
            await cargarPerfil();

            // Repinta header con datos frescos del servidor
            const headerViejo = document.getElementById('header');
            if (headerViejo && usuarioActual) {
                headerViejo.outerHTML = renderHeader();
                conectarLogout();

                // El header se recreo: el boton del sidebar perdio
                // su listener, hay que volver a enlazarlo.
                montarSidebar();
            }

            // El sidebar tambien depende de los permisos, asi que se
            // repinta: con cache vacio todo salia oculto.
            const sidebarViejo = document.getElementById('sidebar');
            if (sidebarViejo && usuarioActual) {
                sidebarViejo.outerHTML = renderSidebar(menu, paginaActual || pagina);
            }
        }

        // app.js necesita que el header/sidebar ya existan
        if (window.App && typeof App.init === 'function') App.init();

        await actualizarIndicadorCaja();
        marcarListo();
    }

    global.Layout = {
        init: init,
        ready: ready,
        usuario: function () { return usuarioActual; },
        credenciales: function () { return credencialesActuales; },
        tienePermiso: tienePermiso,
        catalogo: function () { return CATALOGO; },
        actualizarIndicadorCaja: actualizarIndicadorCaja,
        esAdmin: esAdmin,
        nombreRol: nombreRol,
        href: href,
        raiz: function () { return RAIZ; }
    };

})(window);
