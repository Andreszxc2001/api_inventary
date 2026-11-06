/**
 * ============================================================
 *  Mi Perfil
 * ============================================================
 *  Lee los datos que layout.js ya trajo de /api/auth/me y
 *  los pinta. No hace peticiones extra.
 * ============================================================
 */
Layout.ready.then(function () {
    'use strict';

    const esc = UI.esc;
    const usuario = Layout.usuario();
    const credenciales = Layout.credenciales() || {};

    if (!usuario) {
        document.getElementById('pf-datos').innerHTML = UI.estadoTabla(
            'Sin datos de perfil',
            'No se pudo leer la informacion del usuario',
            'fa-solid fa-user-slash'
        );
        return;
    }

    //---------------------------------------------------------//
    // Identidad
    //---------------------------------------------------------//
    const nombre = ((usuario.nombre || '') + ' ' + (usuario.apellido || '')).trim()
        || usuario.email || 'Usuario';

    document.getElementById('pf-avatar').textContent = nombre.charAt(0).toUpperCase();
    document.getElementById('pf-nombre').textContent = nombre;
    document.getElementById('pf-email').textContent = usuario.email || '';
    document.getElementById('pf-rol').textContent = Layout.nombreRol() || 'Sin rol';

    //---------------------------------------------------------//
    // Datos
    //---------------------------------------------------------//
    const CAMPOS = [
        { etiqueta: 'Nombre', valor: usuario.nombre, icono: 'fa-solid fa-signature' },
        { etiqueta: 'Apellido', valor: usuario.apellido, icono: 'fa-solid fa-signature' },
        { etiqueta: 'Email', valor: usuario.email, icono: 'fa-solid fa-envelope' },
        { etiqueta: 'Tipo de documento', valor: usuario.tipo_documento, icono: 'fa-solid fa-id-card' },
        { etiqueta: 'Número de documento', valor: usuario.n_documento, icono: 'fa-solid fa-hashtag' },
        { etiqueta: 'Teléfono', valor: usuario.n_telefono, icono: 'fa-solid fa-phone' },
        { etiqueta: 'WhatsApp', valor: usuario.whatsapp, icono: 'fa-brands fa-whatsapp' },
        {
            etiqueta: 'Estado',
            valor: usuario.estado,
            icono: 'fa-solid fa-toggle-on',
            badge: true
        },
        {
            etiqueta: 'Verificación',
            valor: usuario.estado_verificacion,
            icono: 'fa-solid fa-circle-check',
            badge: true
        },
        { etiqueta: 'Creado', valor: UI.fecha(usuario.fecha_creacion), icono: 'fa-solid fa-calendar' },
        { etiqueta: 'Actualizado', valor: UI.fecha(usuario.fecha_actualizacion), icono: 'fa-solid fa-arrows-rotate' }
    ];

    document.getElementById('pf-datos').innerHTML = CAMPOS.map(function (c) {
        const hayValor = c.valor !== null && c.valor !== undefined && c.valor !== '';

        let contenido;
        if (!hayValor) {
            contenido = '<span class="text-muted">&mdash;</span>';
        } else if (c.badge) {
            const ok = !/inactiv|pendient|suspend|vencid/i.test(String(c.valor));
            contenido = '<span class="badge bg-' + (ok ? 'success' : 'warning')
                + (ok ? '' : ' text-dark') + '">' + esc(c.valor) + '</span>';
        } else {
            contenido = '<span class="fw-semibold text-break">' + esc(c.valor) + '</span>';
        }

        return '<div class="col-12 col-md-6">'
            + '<div class="d-flex align-items-start gap-2 p-2 rounded-3" style="background:#f8f9fc;">'
            + '  <i class="' + c.icono + ' mt-1 text-primary"></i>'
            + '  <div>'
            + '    <small class="text-muted d-block">' + esc(c.etiqueta) + '</small>'
            + '    ' + contenido
            + '  </div>'
            + '</div></div>';
    }).join('');

    //---------------------------------------------------------//
    // Permisos
    //---------------------------------------------------------//
    const caja = document.getElementById('pf-permisos');
    const modulos = Object.keys(credenciales);

    if (Layout.esAdmin()) {
        caja.innerHTML = '<div class="alert alert-success mb-0 d-flex gap-2">'
            + '<i class="fa-solid fa-crown mt-1"></i>'
            + '<div><strong>Rol administrador.</strong> Tienes acceso total a todos los módulos.</div>'
            + '</div>';
        return;
    }

    if (!modulos.length) {
        caja.innerHTML = UI.estadoTabla(
            'Sin permisos asignados',
            'Pide a un administrador que te asigne permisos',
            'fa-solid fa-lock'
        );
        return;
    }

    caja.innerHTML = modulos.map(function (nombreModulo) {
        const opciones = credenciales[nombreModulo] || {};

        const chips = Object.keys(opciones).map(function (opcion) {
            const acciones = opciones[opcion] || {};
            const lista = ['create', 'read', 'update', 'delete'].filter(function (a) {
                return acciones[a] === true;
            });

            return '<div class="mb-2">'
                + '  <code class="me-2">' + esc(opcion) + '</code>'
                + (lista.length
                    ? lista.map(function (a) {
                        return '<span class="badge bg-success-lighter text-success me-1">' + esc(a) + '</span>';
                    }).join('')
                    : '<span class="badge bg-secondary-lighter text-secondary">sin acciones</span>')
                + '</div>';
        }).join('');

        return '<div class="card mb-2 border-0" style="background:#f8f9fc;">'
            + '  <div class="card-body py-3">'
            + '    <h6 class="mb-2"><i class="fa-solid fa-cubes me-2 text-primary"></i>' + esc(nombreModulo) + '</h6>'
            + '    ' + chips
            + '  </div>'
            + '</div>';
    }).join('');

});