//------------------------------------------------------------//
// PAGINA DE COCINA
//------------------------------------------------------------//
// Tablero kanban con tres columnas: por preparar, en
// preparacion y listos. Consulta /api/cocina cada 7 s y permite
// avanzar el estado sin saltos (CONFIRMADO -> ... -> ENTREGADO).
//------------------------------------------------------------//
(() => {
    'use strict';

    let pedidos = [];
    let puedeCambiar = false;
    let puedeVerMesas = false;
    let temporizador = null;
    let cargando = false;
    let desde = null;
    let polls = 0;

    const ESTADOS = {
        CONFIRMADO: 'col-confirmado',
        PREPARANDO: 'col-preparando',
        LISTO: 'col-listo'
    };

    const SIGUIENTE = {
        CONFIRMADO: { estado: 'PREPARANDO', texto: 'Preparar', icono: 'fa-fire' },
        PREPARANDO: { estado: 'LISTO', texto: 'Listo', icono: 'fa-check' },
        LISTO: { estado: 'ENTREGADO', texto: 'Entregar', icono: 'fa-check-double' }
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
        puedeCambiar = tienePermiso('cocina', 'update');
        puedeVerMesas = tienePermiso('mesas', 'read');

        document.querySelectorAll('.js-mesas').forEach((nodo) => {
            if (!puedeVerMesas) nodo.classList.add('d-none');
        });

        document.getElementById('btn-recargar')?.addEventListener('click', () => cargarPedidos(true));
        document.getElementById('cocina-auto')?.addEventListener('change', alternarAuto);

        Object.values(ESTADOS).forEach((id) => {
            document.getElementById(id)?.addEventListener('click', avanzarPedido);
        });

        cargarPedidos();
        alternarAuto();
    }

    function tienePermiso(recurso, accion) {
        if (!window.Layout || typeof Layout.tienePermiso !== 'function') return true;
        return Layout.tienePermiso(recurso, accion);
    }

    function alternarAuto() {
        if (temporizador) {
            clearInterval(temporizador);
            temporizador = null;
        }

        const activo = document.getElementById('cocina-auto')?.checked;
        if (activo) {
            temporizador = setInterval(() => cargarPedidos(false, true), 7000);
        }
    }

    //---------------------------------------------------------//
    // CONSULTA
    //---------------------------------------------------------//
    async function cargarPedidos(mostrarError, incremental = false) {
        if (cargando) return;
        cargando = true;

        const usarDesde = incremental && desde && (polls % 10) !== 0;

        try {
            const respuesta = await API.get('/api/cocina', usarDesde ? { query: { desde } } : {});
            const lista = respuesta.data || [];

            if (usarDesde) {
                const mapa = new Map(pedidos.map((pedido) => [String(pedido.id_venta), pedido]));
                lista.forEach((pedido) => mapa.set(String(pedido.id_venta), pedido));
                pedidos = Array.from(mapa.values());
            } else {
                pedidos = lista;
            }

            const fecha = mayorFecha(lista);
            if (fecha) desde = fecha;
            polls += 1;

            pintarTablero();
            const ahora = new Date();
            const nodo = document.getElementById('cocina-actualizado');
            if (nodo) nodo.textContent = ahora.toLocaleTimeString();
        } catch (error) {
            if (mostrarError) UI.alerta('danger', 'No se pudo actualizar la cocina: ' + error.message);
        } finally {
            cargando = false;
        }
    }

    function mayorFecha(lista) {
        return (lista || []).reduce((maximo, pedido) => {
            const valor = pedido.fecha_actualizacion || pedido.fecha_venta;
            const tiempo = Date.parse(valor);

            return Number.isFinite(tiempo) && tiempo > Date.parse(maximo || 0) ? valor : maximo;
        }, null);
    }

    function pintarTablero() {
        Object.entries(ESTADOS).forEach(([estado, idColumna]) => {
            const lista = pedidos.filter((pedido) => pedido.estado_pedido === estado);
            const columna = document.getElementById(idColumna);
            const contador = document.getElementById('cant-' + estado.toLowerCase());

            if (contador) contador.textContent = lista.length;
            if (!columna) return;

            columna.innerHTML = lista.length
                ? lista.map(pintarPedido).join('')
                : '<div class="text-muted small text-center py-4">Sin pedidos</div>';
        });

        const total = document.getElementById('cocina-total');
        if (total) total.textContent = pedidos.length;
    }

    function pintarPedido(pedido) {
        const inicio = Date.parse(pedido.fecha_venta);
        const minutos = Number.isFinite(inicio)
            ? Math.max(0, Math.floor((Date.now() - inicio) / 60000))
            : (Number(pedido.minutos_espera) || 0);
        const retrasado = minutos > 15;
        const siguiente = SIGUIENTE[pedido.estado_pedido];
        const etiqueta = pedido.numero_pedido ? '#' + pedido.numero_pedido : '#' + pedido.id_venta;
        const origen = pedido.mesa || pedido.tipo_servicio || 'MOSTRADOR';

        return ''
            + '<div class="card pedido-card mb-2 shadow-sm ' + (retrasado ? 'pedido-retrasado border' : '') + '"'
            + ' data-id-venta="' + UI.esc(pedido.id_venta) + '">'
            + '  <div class="card-body p-2">'
            + '    <div class="d-flex justify-content-between align-items-start">'
            + '      <div>'
            + '        <div class="fw-bold small">Pedido ' + UI.esc(etiqueta) + '</div>'
            + '        <div class="text-muted small"><i class="fa-solid fa-chair me-1"></i>' + UI.esc(origen) + '</div>'
            + '      </div>'
            + '      <span class="badge ' + (retrasado ? 'bg-danger' : 'bg-light text-dark') + '">'
            + '        <i class="fas fa-clock me-1"></i>' + UI.esc(minutos) + ' min'
            + '      </span>'
            + '    </div>'
            + '    <ul class="pedido-items list-unstyled mt-2 mb-2">'
            + (pedido.items || []).map((item) =>
                '<li class="py-1"><strong>' + UI.esc(item.cantidad) + 'x ' + UI.esc(item.nombre) + '</strong>'
                + (item.observaciones ? '<div class="text-muted">' + UI.esc(item.observaciones) + '</div>' : '')
                + '</li>').join('')
            + '    </ul>'
            + (pedido.observaciones
                ? '<div class="alert alert-warning py-1 px-2 mb-2 small"><i class="fas fa-sticky-note me-1"></i>'
                    + UI.esc(pedido.observaciones) + '</div>'
                : '')
            + '    <div class="d-flex justify-content-between align-items-center">'
            + '      <span class="small text-muted">Total: $' + UI.esc(Number(pedido.total || 0).toLocaleString('es-CO')) + '</span>'
            + (siguiente && puedeCambiar
                ? '<button type="button" class="btn btn-sm btn-outline-dark js-avanzar"'
                    + ' data-estado="' + siguiente.estado + '">'
                    + '<i class="fas ' + siguiente.icono + ' me-1"></i>' + siguiente.texto
                    + '</button>'
                : '')
            + '    </div>'
            + '  </div>'
            + '</div>';
    }

    //---------------------------------------------------------//
    // AVANZAR ESTADO
    //---------------------------------------------------------//
    async function avanzarPedido(evento) {
        const boton = evento.target.closest('.js-avanzar');
        if (!boton) return;

        const tarjeta = boton.closest('[data-id-venta]');
        if (!tarjeta) return;

        const idVenta = Number(tarjeta.dataset.idVenta);
        const estado = boton.dataset.estado;

        if (!idVenta || !estado) return;

        UI.limpiarAlertas();
        boton.disabled = true;

        try {
            const respuesta = await API.post('/api/cocina', {
                action: 'cambiar_estado',
                id_venta: idVenta,
                estado
            });
            UI.alerta('success', respuesta.message || 'Estado actualizado');
            await cargarPedidos(false);
        } catch (error) {
            UI.alerta('danger', error.message);
            await cargarPedidos(false);
        }
    }
})();
