//------------------------------------------------------------//
// PAGINA DE MESAS
//------------------------------------------------------------//
// Mapa visual por estado, ABM basica, apertura de pedido
// ( tipo_servicio = MESA ), traslado de venta y acciones
// ocupar / liberar / reservar.
//------------------------------------------------------------//
(() => {
    'use strict';

    let mesas = [];
    let itemsPedido = [];
    let resultadosPedido = [];
    let productoPedidoSeleccionado = null;
    let temporizadorPedido = null;
    let contadorBusquedaPedido = 0;
    let puedeCrear = false;
    let puedeEditar = false;
    let puedeEliminar = false;
    let puedeCrearVenta = false;
    let puedeConfirmarVenta = false;
    let puedeVerCocina = false;
    let puedeVerVoucher = false;
    let filtroTexto = '';
    let filtroEstado = '';

    const COLORES = {
        DISPONIBLE: 'bg-success',
        OCUPADA: 'bg-danger',
        RESERVADA: 'bg-warning',
        INACTIVA: 'bg-secondary'
    };

    const ETIQUETAS = {
        DISPONIBLE: 'Disponible',
        OCUPADA: 'Ocupada',
        RESERVADA: 'Reservada',
        INACTIVA: 'Inactiva'
    };

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    if (window.Layout) {
        Layout.ready.then(iniciar).catch(() => iniciar());
    } else {
        document.addEventListener('DOMContentLoaded', iniciar);
    }

    function iniciar() {
        puedeCrear = tienePermiso('mesas', 'create');
        puedeEditar = tienePermiso('mesas', 'update');
        puedeEliminar = tienePermiso('mesas', 'delete');
        puedeCrearVenta = tienePermiso('ventas', 'create');
        puedeConfirmarVenta = tienePermiso('ventas', 'confirmar');
        puedeVerCocina = tienePermiso('cocina', 'read');
        puedeVerVoucher = tienePermiso('ventas', 'read');

        document.querySelectorAll('.js-solo-gestion').forEach((nodo) => {
            if (!puedeCrear && !puedeEditar && !puedeEliminar) nodo.classList.add('d-none');
        });
        document.querySelectorAll('.js-cocina').forEach((nodo) => {
            if (!puedeVerCocina) nodo.classList.add('d-none');
        });

        document.getElementById('btn-recargar')?.addEventListener('click', cargarMapa);
        document.getElementById('btn-nueva-mesa')?.addEventListener('click', abrirNuevaMesa);
        document.getElementById('form-mesa')?.addEventListener('submit', guardarMesa);
        document.getElementById('form-pedido')?.addEventListener('submit', crearPedido);
        document.getElementById('pedido-buscar-producto')?.addEventListener('input', alBuscarProductoPedido);
        document.getElementById('pedido-buscar-producto')?.addEventListener('keydown', function (evento) {
            if (evento.key === 'Escape') ocultarResultadosPedido();
            if (evento.key === 'Enter' && resultadosPedido.length) {
                evento.preventDefault();
                seleccionarProductoPedido(resultadosPedido[0]);
            }
        });
        document.getElementById('pedido-resultados-producto')?.addEventListener('click', alClicarResultadoPedido);
        document.getElementById('pedido-agregar-item')?.addEventListener('click', agregarItemPedido);
        document.getElementById('pedido-items')?.addEventListener('click', alQuitarItemPedido);
        document.addEventListener('click', function (evento) {
            if (!evento.target.closest || !evento.target.closest('.pedido-busqueda')) {
                ocultarResultadosPedido();
            }
        });
        document.getElementById('form-mover')?.addEventListener('submit', moverVenta);
        document.getElementById('form-eliminar')?.addEventListener('submit', eliminarMesa);
        document.getElementById('grid-mesas')?.addEventListener('click', alClicarMesa);
        document.getElementById('f-buscar-mesa')?.addEventListener('input', filtrarMapa);
        document.getElementById('f-estado-mesa')?.addEventListener('change', filtrarMapa);

        cargarMapa();
    }

    function tienePermiso(recurso, accion) {
        if (!window.Layout || typeof Layout.tienePermiso !== 'function') return true;
        return Layout.tienePermiso(recurso, accion);
    }

    //---------------------------------------------------------//
    // MAPA
    //---------------------------------------------------------//
    async function cargarMapa() {
        const grid = document.getElementById('grid-mesas');
        if (!grid) return;

        try {
            mesas = await API.get('/api/mesas', { query: { action: 'mapa' } })
                .then((r) => r.data || []);
            filtroTexto = (document.getElementById('f-buscar-mesa')?.value || '').trim().toLowerCase();
            filtroEstado = document.getElementById('f-estado-mesa')?.value || '';
            pintarResumen();
            pintarMapa();
        } catch (error) {
            grid.innerHTML = '<div class="col-12"><div class="alert alert-danger mb-0">'
                + UI.esc(error.message) + '</div></div>';
        }
    }

    function filtrarMapa() {
        filtroTexto = (document.getElementById('f-buscar-mesa')?.value || '').trim().toLowerCase();
        filtroEstado = document.getElementById('f-estado-mesa')?.value || '';
        pintarMapa();
    }

    function mesasFiltradas() {
        return mesas.filter((mesa) => {
            if (filtroEstado && mesa.estado !== filtroEstado) return false;
            if (!filtroTexto) return true;

            const buscable = String(mesa.nombre || '').toLowerCase() + ' ' + String(mesa.id_venta || '');
            return buscable.includes(filtroTexto);
        });
    }

    function pintarResumen() {
        const ocupadas = mesas.filter((mesa) => mesa.id_venta || mesa.estado === 'OCUPADA').length;
        const facturado = mesas.reduce((suma, mesa) => suma + (mesa.id_venta ? (Number(mesa.total) || 0) : 0), 0);

        asignarTexto('m-total-mesas', String(mesas.length));
        asignarTexto('m-disponibles', String(mesas.filter((mesa) => mesa.estado === 'DISPONIBLE' && !mesa.id_venta).length));
        asignarTexto('m-ocupadas', String(ocupadas));
        asignarTexto('m-facturado', '$' + facturado.toLocaleString('es-CO'));
    }

    function asignarTexto(id, valor) {
        const nodo = document.getElementById(id);
        if (nodo) nodo.textContent = valor;
    }

    function pintarMapa() {
        const grid = document.getElementById('grid-mesas');
        if (!grid) return;

        const lista = mesasFiltradas();

        if (!lista.length) {
            const mensaje = mesas.length
                ? 'No hay mesas que coincidan con los filtros.'
                : 'No hay mesas registradas. Crea la primera mesa para empezar.';

            grid.innerHTML = '<div class="col-12"><div class="card"><div class="card-body mesas-empty">'
                + '<i class="fa-solid fa-magnifying-glass fa-2x mb-3 d-block"></i>' + mensaje
                + '</div></div></div>';
            return;
        }

        grid.innerHTML = lista.map(pintarMesa).join('');
    }

    function pintarMesa(mesa) {
        const estado = mesa.estado || 'INACTIVA';
        const color = COLORES[estado] || 'bg-secondary';
        const conVenta = Boolean(mesa.id_venta);
        const minutos = Number(mesa.minutos_abiertos) || 0;
        const retrasado = conVenta && minutos > 15;
        const claseEstado = conVenta || estado === 'OCUPADA'
            ? ' mesa-ocupada'
            : (estado === 'RESERVADA' ? ' mesa-reservada' : (estado === 'INACTIVA' ? ' mesa-inactiva' : ''));

        const pedido = conVenta
            ? '<div class="mesa-pedido">'
                + '<div class="d-flex justify-content-between align-items-center">'
                + '  <strong><i class="fas fa-receipt me-1"></i> Pedido #' + UI.esc(mesa.id_venta) + '</strong>'
                + '  <span class="badge ' + (retrasado ? 'bg-danger' : 'bg-light text-dark') + '">'
                + UI.esc(minutos) + ' min</span>'
                + '</div>'
                + '<div class="small text-muted mt-1">'
                + UI.esc(estadoVenta(mesa.estado_venta))
                + ' · $' + UI.esc(Number(mesa.total || 0).toLocaleString('es-CO'))
                + '</div>'
                + '</div>'
            : '<div class="mesa-vacia"><i class="fa-solid fa-circle-info me-2"></i>Sin pedido abierto</div>';

        return ''
            + '<div class="col-6 col-md-4 col-xl-3">'
            + '  <div class="card h-100 mesa-card' + claseEstado + '" data-id-mesa="' + UI.esc(mesa.id_mesa) + '">'
            + '    <div class="mesa-card-top">'
            + '      <div>'
            + '        <div class="mesa-numero">' + UI.esc(mesa.nombre) + '</div>'
            + '        <div class="mesa-sub">Capacidad ' + UI.esc(mesa.capacidad ?? '—') + ' personas</div>'
            + '      </div>'
            + '      <span class="badge ' + color + ' mesa-badge">' + (ETIQUETAS[estado] || estado) + '</span>'
            + '    </div>'
            + '    <div class="mesa-card-body">'
            + pedido
            + '      <div class="mesa-extra">'
            + (mesa.activo === false
                ? '<span class="badge bg-secondary"><i class="fa-solid fa-chair me-1"></i>Dada de baja</span>'
                : '<span class="badge bg-light text-muted"><i class="fa-solid fa-chair me-1"></i>Mesa activa</span>')
            + '      </div>'
            + '    </div>'
            + '    <div class="mesa-actions">'
            + botonesMesa(mesa, conVenta)
            + '    </div>'
            + '  </div>'
            + '</div>';
    }

    function estadoVenta(estado) {
        const etiquetas = {
            PENDIENTE: 'Pendiente',
            CONFIRMADO: 'Confirmado',
            PREPARANDO: 'Preparando',
            LISTO: 'Listo',
            ENTREGADO: 'Entregado',
            CANCELADO: 'Cancelado'
        };

        return etiquetas[estado] || estado || 'Activo';
    }

    function botonesMesa(mesa, conVenta) {
        let html = '';

        if (puedeCrearVenta && !conVenta && mesa.activo !== false && mesa.estado === 'DISPONIBLE') {
            html += boton('btn-abrir-pedido', 'success', 'utensils', 'Pedido', true);
        }
        if (conVenta && puedeVerVoucher) {
            html += boton('btn-ver-voucher', 'outline-primary', 'receipt', 'Ver voucher');
        }
        if (conVenta && puedeVerCocina) {
            html += boton('btn-ver-pedido', 'dark', 'eye', 'Ver en cocina');
        }
        if (conVenta && puedeEditar) {
            html += boton('btn-mover', 'info', 'arrows-alt', 'Mover pedido');
        }
        if (puedeEditar && mesa.estado === 'OCUPADA' && !conVenta) {
            html += boton('btn-liberar', 'outline-success', 'lock-open', 'Liberar mesa');
        }
        if (puedeEditar && mesa.estado === 'RESERVADA') {
            html += boton('btn-liberar', 'outline-success', 'lock-open', 'Disponer mesa');
        }
        if (puedeEditar && mesa.estado === 'DISPONIBLE') {
            html += boton('btn-reservar', 'outline-warning', 'calendar-check', 'Reservar mesa');
        }
        if (puedeEditar) {
            html += boton('btn-editar', 'outline-primary', 'pen', 'Editar mesa');
        }
        if (puedeEliminar) {
            html += boton('btn-eliminar', 'outline-danger', 'trash', 'Dar de baja');
        }

        return html || '<span class="text-muted small">Solo lectura</span>';
    }

    function boton(clase, color, icono, texto, principal = false) {
        const rotulo = UI.esc(texto);

        return '<button type="button" class="btn btn-sm btn-' + color + ' ' + (principal ? '' : 'btn-icon ') + clase + '"'
            + ' title="' + rotulo + '" aria-label="' + rotulo + '">'
            + '<i class="fas fa-' + icono + '"></i>'
            + (principal ? '<span class="ms-1">' + rotulo + '</span>' : '')
            + '</button>';
    }

    //---------------------------------------------------------//
    // ACCIONES SOBRE EL MAPA (delegacion de eventos)
    //---------------------------------------------------------//
    function alClicarMesa(evento) {
        const botonClicado = evento.target.closest('button');
        if (!botonClicado) return;

        const tarjeta = botonClicado.closest('[data-id-mesa]');
        if (!tarjeta) return;

        const id = Number(tarjeta.dataset.idMesa);
        const mesa = mesas.find((item) => Number(item.id_mesa) === id);
        if (!mesa) return;

        if (botonClicado.classList.contains('btn-abrir-pedido')) abrirPedido(mesa);
        else if (botonClicado.classList.contains('btn-ver-voucher')) window.location.href = '../ventas/detalle_venta.html?id_venta=' + encodeURIComponent(mesa.id_venta) + '&ver=voucher';
        else if (botonClicado.classList.contains('btn-ver-pedido')) window.location.href = '../cocina/view_cocina.html';
        else if (botonClicado.classList.contains('btn-mover')) abrirMover(mesa);
        else if (botonClicado.classList.contains('btn-liberar')) cambiarEstado(id, 'DISPONIBLE', 'liberar');
        else if (botonClicado.classList.contains('btn-reservar')) cambiarEstado(id, 'RESERVADA', 'reservar');
        else if (botonClicado.classList.contains('btn-editar')) abrirEditar(mesa);
        else if (botonClicado.classList.contains('btn-eliminar')) abrirEliminar(mesa);
    }

    async function cambiarEstado(id, estado, action) {
        UI.limpiarAlertas();

        try {
            const respuesta = await API.post('/api/mesas', { action, id_mesa: id });
            UI.alerta('success', respuesta.message || 'Estado actualizado');
            await cargarMapa();
        } catch (error) {
            UI.alerta('danger', error.message);
        }
    }

    async function moverVenta(evento) {
        evento.preventDefault();
        evento.stopPropagation();
        UI.limpiarAlertas();

        const idVenta = Number(document.getElementById('mover-id-venta').value);
        const idDestino = Number(document.getElementById('mover-destino').value);
        const boton = document.querySelector('#form-mover [type="submit"]');
        const html = boton ? boton.innerHTML : '';

        if (!idVenta || !idDestino) {
            UI.alerta('warning', 'Selecciona una mesa destino.');
            return;
        }

        if (boton) boton.disabled = true;

        try {
            const respuesta = await API.post('/api/mesas', {
                action: 'cambiar_mesa',
                id_venta: idVenta,
                id_mesa: idDestino
            });
            cerrarModal('modal-mover');
            UI.alerta('success', respuesta.message || 'Pedido movido correctamente');
            await cargarMapa();
        } catch (error) {
            UI.alerta('danger', error.message);
        } finally {
            if (boton) {
                boton.disabled = false;
                boton.innerHTML = html;
            }
        }
    }

    //---------------------------------------------------------//
    // ABM DE MESAS
    //---------------------------------------------------------//
    function abrirNuevaMesa() {
        if (!puedeCrear) {
            UI.alerta('warning', 'No tienes permiso para crear mesas.');
            return;
        }

        document.getElementById('form-mesa').reset();
        document.getElementById('mesa-id').value = '';
        document.getElementById('mesa-estado').value = 'DISPONIBLE';
        document.getElementById('mesa-activo').checked = true;
        document.getElementById('titulo-modal-mesa').innerHTML = '<i class="fas fa-chair me-2"></i>Nueva mesa';
        abrirModal('modal-mesa');
    }

    function abrirEditar(mesa) {
        document.getElementById('form-mesa').reset();
        document.getElementById('mesa-id').value = mesa.id_mesa;
        document.getElementById('mesa-nombre').value = mesa.nombre || '';
        document.getElementById('mesa-capacidad').value = mesa.capacidad ?? 1;
        document.getElementById('mesa-estado').value = mesa.estado || 'DISPONIBLE';
        document.getElementById('mesa-activo').checked = mesa.activo !== false;
        document.getElementById('titulo-modal-mesa').innerHTML = '<i class="fas fa-pen me-2"></i>Editar mesa';
        abrirModal('modal-mesa');
    }

    async function guardarMesa(evento) {
        evento.preventDefault();
        evento.stopPropagation();
        UI.limpiarAlertas();

        const form = document.getElementById('form-mesa');
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const id = document.getElementById('mesa-id').value;
        const datos = {
            nombre: document.getElementById('mesa-nombre').value.trim(),
            capacidad: Number(document.getElementById('mesa-capacidad').value),
            estado: document.getElementById('mesa-estado').value,
            activo: document.getElementById('mesa-activo').checked
        };

        const boton = form.querySelector('[type="submit"]');
        const html = boton ? boton.innerHTML : '';
        if (boton) boton.disabled = true;

        try {
            const respuesta = id
                ? await API.editar('mesas', { id_mesa: Number(id), ...datos })
                : await API.crear('mesas', datos);

            cerrarModal('modal-mesa');
            form.classList.remove('was-validated');
            UI.alerta('success', respuesta.message || 'Mesa guardada correctamente');
            await cargarMapa();
        } catch (error) {
            UI.alerta('danger', error.message);
        } finally {
            if (boton) {
                boton.disabled = false;
                boton.innerHTML = html;
            }
        }
    }

    function abrirEliminar(mesa) {
        document.getElementById('eliminar-id-mesa').value = mesa.id_mesa;
        document.getElementById('eliminar-nombre').textContent = mesa.nombre;
        abrirModal('modal-eliminar');
    }

    async function eliminarMesa(evento) {
        evento.preventDefault();
        evento.stopPropagation();
        UI.limpiarAlertas();

        const id = Number(document.getElementById('eliminar-id-mesa').value);
        try {
            const respuesta = await API.eliminar('mesas', id, 'id_mesa');
            cerrarModal('modal-eliminar');
            UI.alerta('success', respuesta.message || 'Mesa dada de baja');
            await cargarMapa();
        } catch (error) {
            UI.alerta('danger', error.message);
        }
    }

    //---------------------------------------------------------//
    // ABRIR PEDIDO DE MESA (multi-producto + busqueda AJAX)
    //---------------------------------------------------------//
    function pesos(valor) {
        return '$ ' + Number(valor || 0).toLocaleString('es-CO');
    }

    function ocultarResultadosPedido() {
        const contenedor = document.getElementById('pedido-resultados-producto');
        if (!contenedor) return;
        contenedor.classList.add('d-none');
        contenedor.innerHTML = '';
    }

    function mostrarMensajeProductoPedido(mensaje) {
        const contenedor = document.getElementById('pedido-resultados-producto');
        if (!contenedor) return;
        contenedor.innerHTML = '<div class="list-group-item small text-muted">' + UI.esc(mensaje) + '</div>';
        contenedor.classList.remove('d-none');
    }

    async function buscarProductosPedido(termino) {
        const solicitud = ++contadorBusquedaPedido;
        const contenedor = document.getElementById('pedido-resultados-producto');
        if (!contenedor) return;

        mostrarMensajeProductoPedido('Buscando productos...');

        try {
            const respuesta = await API.get('/api/ventas', {
                query: { action: 'buscar_productos', termino, limite: 12 }
            });

            if (solicitud !== contadorBusquedaPedido) return;

            const filas = respuesta.data && Array.isArray(respuesta.data.items) ? respuesta.data.items : [];
            resultadosPedido = filas;

            if (!filas.length) {
                mostrarMensajeProductoPedido('No se encontraron productos con ese texto.');
                return;
            }

            contenedor.innerHTML = filas.map(function (producto, indice) {
                const nombre = producto.nombre_producto || ('Producto ' + producto.id_producto);
                const detalle = producto.agotado
                    ? '<span class="badge bg-danger">Agotado</span>'
                    : '<span class="fw-semibold">' + pesos(producto.precio_venta) + '</span>';
                const sku = producto.sku ? ' · ' + UI.esc(producto.sku) : '';

                return '<button type="button" class="list-group-item list-group-item-action" data-resultado="' + indice + '">'
                    + '<span class="fw-semibold">' + UI.esc(nombre) + '</span>' + sku
                    + '<span class="d-block small text-muted">' + detalle + '</span>'
                    + '</button>';
            }).join('');
            contenedor.classList.remove('d-none');
        } catch (error) {
            if (solicitud !== contadorBusquedaPedido) return;
            resultadosPedido = [];
            mostrarMensajeProductoPedido('No se pudo buscar: ' + error.message);
        }
    }

    function alBuscarProductoPedido(evento) {
        const termino = evento.target.value.trim();

        productoPedidoSeleccionado = null;
        document.getElementById('pedido-producto-seleccionado').textContent = 'Busca y selecciona un producto.';

        window.clearTimeout(temporizadorPedido);
        contadorBusquedaPedido++;

        if (termino.length < 2) {
            resultadosPedido = [];
            ocultarResultadosPedido();
            return;
        }

        temporizadorPedido = window.setTimeout(function () {
            void buscarProductosPedido(termino);
        }, 250);
    }

    function alClicarResultadoPedido(evento) {
        const boton = evento.target.closest ? evento.target.closest('[data-resultado]') : null;
        if (!boton) return;

        seleccionarProductoPedido(resultadosPedido[Number(boton.dataset.resultado)]);
    }

    function seleccionarProductoPedido(producto) {
        if (!producto) return;

        if (producto.agotado) {
            UI.alerta('warning', 'El producto está agotado; no se puede agregar al pedido.');
            return;
        }

        productoPedidoSeleccionado = producto;
        document.getElementById('pedido-buscar-producto').value = producto.nombre_producto || '';
        document.getElementById('pedido-producto-seleccionado').textContent = 'Seleccionado: '
            + (producto.nombre_producto || ('Producto ' + producto.id_producto))
            + ' · ' + pesos(producto.precio_venta);

        resultadosPedido = [];
        ocultarResultadosPedido();
        document.getElementById('pedido-cantidad')?.focus();
    }

    function pintarItemsPedido() {
        const cuerpo = document.getElementById('pedido-items');
        if (!cuerpo) return;

        if (!itemsPedido.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin productos', 'Busca y agrega al menos uno.', 'fa-solid fa-basket-shopping'
            );
            return;
        }

        cuerpo.innerHTML = itemsPedido.map(function (item, indice) {
            return '<tr>'
                + '<td class="fs-6 fw-semibold">' + UI.esc(item.nombre) + '</td>'
                + '<td class="text-center fw-bold">' + item.cantidad + '</td>'
                + '<td class="small text-muted">' + (item.observaciones ? UI.esc(item.observaciones) : '—') + '</td>'
                + '<td class="text-center"><button type="button" class="btn btn-sm btn-outline-danger"'
                + ' data-quitar="' + indice + '" title="Quitar producto"><i class="fas fa-trash"></i></button></td>'
                + '</tr>';
        }).join('');
    }

    function agregarItemPedido() {
        if (!productoPedidoSeleccionado) {
            UI.alerta('warning', 'Busca y selecciona un producto antes de agregarlo.');
            return;
        }

        const cantidad = Number(document.getElementById('pedido-cantidad').value);
        if (!Number.isInteger(cantidad) || cantidad <= 0) {
            UI.alerta('warning', 'La cantidad debe ser mayor que cero.');
            return;
        }

        const nota = document.getElementById('pedido-item-observaciones').value.trim();
        const idProducto = Number(productoPedidoSeleccionado.id_producto);
        const nombre = productoPedidoSeleccionado.nombre_producto || ('Producto ' + idProducto);
        const existente = itemsPedido.find(function (item) { return Number(item.id_producto) === idProducto; });

        if (existente) {
            existente.cantidad += cantidad;
            if (nota) {
                existente.observaciones = [existente.observaciones, nota].filter(Boolean).join(' | ');
            }
        } else {
            itemsPedido.push({
                id_producto: idProducto,
                nombre: nombre,
                cantidad: cantidad,
                observaciones: nota || null
            });
        }

        pintarItemsPedido();

        productoPedidoSeleccionado = null;
        document.getElementById('pedido-buscar-producto').value = '';
        document.getElementById('pedido-producto-seleccionado').textContent = 'Busca y selecciona un producto.';
        document.getElementById('pedido-cantidad').value = 1;
        document.getElementById('pedido-item-observaciones').value = '';
    }

    function alQuitarItemPedido(evento) {
        const boton = evento.target.closest ? evento.target.closest('[data-quitar]') : null;
        if (!boton) return;

        itemsPedido.splice(Number(boton.dataset.quitar), 1);
        pintarItemsPedido();
    }

    function abrirPedido(mesa) {
        UI.limpiarAlertas();

        itemsPedido = [];
        resultadosPedido = [];
        productoPedidoSeleccionado = null;
        window.clearTimeout(temporizadorPedido);
        contadorBusquedaPedido++;

        document.getElementById('pedido-id-mesa').value = mesa.id_mesa;
        document.getElementById('pedido-mesa-nombre').textContent = mesa.nombre;
        document.getElementById('pedido-buscar-producto').value = '';
        document.getElementById('pedido-producto-seleccionado').textContent = 'Busca y selecciona un producto.';
        document.getElementById('pedido-cantidad').value = 1;
        document.getElementById('pedido-item-observaciones').value = '';
        document.getElementById('pedido-observaciones').value = '';
        document.getElementById('pedido-confirmar').checked = true;

        ocultarResultadosPedido();
        pintarItemsPedido();
        abrirModal('modal-pedido');
    }

    async function crearPedido(evento) {
        evento.preventDefault();
        evento.stopPropagation();
        UI.limpiarAlertas();

        const idMesa = Number(document.getElementById('pedido-id-mesa').value);

        if (!idMesa) {
            UI.alerta('warning', 'No se identificó la mesa del pedido.');
            return;
        }

        if (!itemsPedido.length) {
            UI.alerta('warning', 'Agrega al menos un producto al pedido.');
            return;
        }

        const form = document.getElementById('form-pedido');
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const confirmar = document.getElementById('pedido-confirmar').checked;
        if (confirmar && !puedeConfirmarVenta) {
            UI.alerta('warning', 'No tienes permiso para confirmar el inventario de la venta');
            return;
        }

        const boton = form.querySelector('[type="submit"]');
        const html = boton ? boton.innerHTML : '';
        if (boton) boton.disabled = true;

        try {
            const respuesta = await API.post('/api/ventas', {
                action: 'crear',
                tipo_servicio: 'MESA',
                id_mesa: idMesa,
                observaciones: document.getElementById('pedido-observaciones').value.trim() || null,
                confirmar,
                detalles: itemsPedido.map(function (item) {
                    return {
                        id_producto: item.id_producto,
                        cantidad: item.cantidad,
                        observaciones: item.observaciones || null
                    };
                })
            });

            cerrarModal('modal-pedido');
            form.classList.remove('was-validated');
            UI.alerta(
                'success',
                confirmar
                    ? (respuesta.message || 'Pedido confirmado y enviado a cocina')
                    : 'Pedido creado en estado pendiente; no fue enviado a cocina'
            );
            await cargarMapa();
        } catch (error) {
            UI.alerta('danger', error.message);
        } finally {
            if (boton) {
                boton.disabled = false;
                boton.innerHTML = html;
            }
        }
    }

    function abrirMover(mesa) {
        const destinos = mesas.filter((m) => m.estado === 'DISPONIBLE' && !m.id_venta && Number(m.id_mesa) !== Number(mesa.id_mesa));

        if (!destinos.length) {
            UI.alerta('warning', 'No hay mesas disponibles para mover el pedido.');
            return;
        }

        document.getElementById('mover-id-venta').value = mesa.id_venta;
        document.getElementById('mover-destino').innerHTML = destinos.map((m) =>
            '<option value="' + UI.esc(m.id_mesa) + '">' + UI.esc(m.nombre) + '</option>'
        ).join('');
        abrirModal('modal-mover');
    }

    //---------------------------------------------------------//
    // MODALES
    //---------------------------------------------------------//
    function abrirModal(id) {
        const nodo = document.getElementById(id);
        if (nodo && window.bootstrap) bootstrap.Modal.getOrCreateInstance(nodo).show();
    }

    function cerrarModal(id) {
        const nodo = document.getElementById(id);
        if (nodo && window.bootstrap) bootstrap.Modal.getOrCreateInstance(nodo).hide();
    }
})();
