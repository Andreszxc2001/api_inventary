/**
 * ============================================================
 *  Dashboard
 * ============================================================
 *  Cuenta los registros de las entidades que ya tienen
 *  controlador en el Worker. Si el usuario no tiene permiso
 *  para ver una de ellas, el contador queda en "—" en vez de
 *  romper la pagina.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    let grafico = null;
    let roles = [];

    //---------------------------------------------------------//
    // Contar una entidad tolerando 403
    //---------------------------------------------------------//
    async function contar(entidad, idElemento) {
        const celda = document.getElementById(idElemento);
        try {
            const filas = await API.listar(entidad);
            if (celda) celda.textContent = filas.length;
            return filas;
        } catch (e) {
            if (celda) {
                celda.innerHTML = '<small class="text-muted" title="'
                    + esc(e.message) + '">sin acceso</small>';
            }
            return null;
        }
    }

    //---------------------------------------------------------//
    // Cargar todo en paralelo, una llamada por entidad
    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        const [usuarios, listaRoles, modulos, permisos, opciones, rpmos] = await Promise.all([
            contar('usuarios', 'm-usuarios'),
            contar('roles', 'm-roles'),
            contar('modulos', 'm-modulos'),
            contar('permisos', 'm-permisos'),
            contar('opciones', 'm-opciones'),
            contar('rpmo', 'm-rpmo')
        ]);

        roles = listaRoles || [];

        // Los modulos alimentan el contador y la tabla lateral
        if (modulos) {
            pintarModulos(modulos, opciones);
        } else {
            const cuerpo = document.getElementById('tb-modulos');
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'Sin acceso a módulos',
                    'Tu rol no tiene permiso de lectura',
                    'fa-solid fa-lock'
                );
            }
        }

        if (usuarios) pintarUsuarios(usuarios);
        if (listaRoles) pintarGrafico(usuarios || [], listaRoles);

        // Totales de permisos y rpmos no tienen tabla: solo contadores
        void permisos; void rpmos;
    });

    //---------------------------------------------------------//
    // Tabla: modulos con conteo de opciones
    //---------------------------------------------------------//
    function pintarModulos(listaModulos, listaOpciones) {
        const cuerpo = document.getElementById('tb-modulos');

        if (!listaModulos.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin módulos', 'Crea el primero en Configuración', 'fa-solid fa-cubes');
            return;
        }

        // id_modulo -> cuantas opciones tiene
        const conteo = {};
        (listaOpciones || []).forEach(function (o) {
            conteo[o.id_modulo] = (conteo[o.id_modulo] || 0) + 1;
        });

        cuerpo.innerHTML = listaModulos.map(function (m) {
            return '<tr>'
                + '<td class="fs-6 text-break">'
                + '  <span class="fw-bold">' + esc(m.nombre_modulo) + '</span>'
                + '  <small class="d-block text-muted">' + esc(m.clave) + '</small>'
                + '</td>'
                + '<td class="text-center fs-6">' + (conteo[m.id_modulo] || 0) + '</td>'
                + '</tr>';
        }).join('');
    }

    //---------------------------------------------------------//
    // Tabla: ultimos usuarios
    //---------------------------------------------------------//
    function pintarUsuarios(lista) {
        const cuerpo = document.getElementById('tb-usuarios');

        if (!lista.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin usuarios', 'Crea el primero en Configuración', 'fa-solid fa-user-plus');
            return;
        }

        // El API no trae orden, asi que ordenamos por id descendente
        const ultimos = lista.slice().sort(function (a, b) {
            return (b.id_usuario || 0) - (a.id_usuario || 0);
        }).slice(0, 5);

        const nombreRoles = (roles || []).reduce(function (mapa, r) {
            mapa[r.id_rol] = r.nombre_rol;
            return mapa;
        }, {});

        cuerpo.innerHTML = ultimos.map(function (u) {
            const nombre = ((u.nombre || '') + ' ' + (u.apellido || '')).trim() || u.email;
            const inicial = nombre.charAt(0).toUpperCase();
            const activo = String(u.estado || 'Activo').toLowerCase() === 'activo';

            return '<tr>'
                + '<td>'
                + '  <div class="d-flex align-items-center gap-2">'
                + '    <span class="rounded-circle d-inline-flex align-items-center justify-content-center text-white"'
                + '          style="width:36px;height:36px;background:#095def;font-size:0.8rem;font-weight:700;flex-shrink:0;">'
                + '      ' + esc(inicial) + '</span>'
                + '    <div>'
                + '      <span class="fw-semibold text-dark d-block">' + esc(nombre) + '</span>'
                + '      <small class="text-muted d-md-none">' + esc(u.email) + '</small>'
                + '    </div>'
                + '  </div>'
                + '</td>'
                + '<td class="text-muted small d-none d-md-table-cell">' + esc(u.email) + '</td>'
                + '<td class="fs-6 d-none d-lg-table-cell">'
                + '  <span class="badge bg-primary-light text-primary">'
                + '    ' + esc(nombreRoles[u.id_rol] || 'Sin rol') + '</span></td>'
                + '<td class="text-muted small text-nowrap d-none d-xl-table-cell">' + esc(UI.fecha(u.fecha_creacion)) + '</td>'
                + '<td class="text-center">'
                + '  <span class="badge bg-' + (activo ? 'success' : 'danger') + '">'
                + '    <i class="fas ' + (activo ? 'fa-circle-check' : 'fa-circle-xmark') + ' me-1"></i>'
                + '    ' + (activo ? 'Activo' : esc(u.estado)) + '</span>'
                + '</td>'
                + '</tr>';
        }).join('');
    }

    //---------------------------------------------------------//
    // Grafico: usuarios agrupados por rol
    //---------------------------------------------------------//
    function pintarGrafico(listaUsuarios, listaRoles) {
        const caja = document.getElementById('chart-roles');
        if (!caja || !window.ApexCharts) return;

        // Agrupar
        const porRol = {};
        listaUsuarios.forEach(function (u) {
            const clave = u.id_rol || 0;
            porRol[clave] = (porRol[clave] || 0) + 1;
        });

        const etiquetas = listaRoles
            .map(function (r) { return r.nombre_rol; })
            .filter(function (nombre) { return nombre; });

        // Un registro por rol que exista + uno para "sin rol"
        const series = etiquetas.map(function (nombre) {
            const rol = listaRoles.find(function (r) { return r.nombre_rol === nombre; });
            return { x: nombre, y: porRol[rol.id_rol] || 0 };
        });

        if (porRol[0]) {
            series.push({ x: 'Sin rol', y: porRol[0] });
        }

        if (!series.length) {
            caja.innerHTML = '<div class="table-state h-100 d-flex flex-column justify-content-center">'
                + '<i class="fas fa-chart-pie"></i>'
                + '<span class="table-state-title">Sin datos para graficar</span></div>';
            return;
        }

        grafico = new ApexCharts(caja, {
            chart: {
                type: 'bar',
                height: 320,
                toolbar: { show: false },
                fontFamily: 'Open Sans, sans-serif'
            },
            series: [{ name: 'Usuarios', data: series }],
            plotOptions: {
                bar: { borderRadius: 6, columnWidth: '45%' }
            },
            dataLabels: { enabled: true },
            colors: ['#095def'],
            xaxis: { categories: series.map(function (s) { return s.x; }) },
            legend: { show: false }
        });

        grafico.render();
    }

})();
