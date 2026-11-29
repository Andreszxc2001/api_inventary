/**
 * Editar detalles de compra (modal) + volver a borrador.
 * Va en assets/js/pages/compras_detalles.js (despues de compras.js).
 * No depende de variables internas de compras.js.
 */
(function () {
    'use strict';

    const nf = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const IVA_DEFAULT = Number((window.APP_CONFIG || {}).IVA_PORCENTAJE || 19);
    const TASAS = [0, 0.05, Number((IVA_DEFAULT / 100).toFixed(4))].filter((v, i, a) => a.indexOf(v) === i);

    let compraId = null;
    let lineas = [];
    let catalogo = null;

    const $ = (id) => document.getElementById(id);
    const num = (v) => Number(v) || 0;
    const red = (v, d = 2) => Math.round((num(v) + Number.EPSILON) * 10 ** d) / 10 ** d;
    const pesos = (v) => '$ ' + nf.format(red(v));
    const esc = (t) => (window.UI && UI.esc ? UI.esc(t) : String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    const puede = (a) => !window.Layout || typeof Layout.tienePermiso !== 'function' || Layout.tienePermiso('compras', a);
    const modal = (id) => bootstrap.Modal.getOrCreateInstance($(id));

    function aviso(tipo, texto, destino) {
        const caja = $(destino || 'alertas');
        if (!caja) return;
        caja.innerHTML = '<div class="alert alert-' + tipo + ' alert-dismissible fade show py-2 px-3 small mt-2">'
            + esc(texto) + '<button type="button" class="btn-close" data-bs-dismiss="alert"></button></div>';
    }

    async function traerCompra(id) {
        const r = await API.get('/api/compras', { query: { id_compra: id } });
        return r && r.data && !Array.isArray(r.data) ? r.data : null;
    }

    function descuentoGlobalDe(compra) {
        const enLineas = (compra.detalles || []).reduce((a, l) => a + num(l.descuento), 0);
        return Math.max(0, red(num(compra.descuento) - enLineas));
    }

    //------------------------------------------------------------//
    // Botones del modal de detalle (segun estado)
    //------------------------------------------------------------//
    async function ajustarBotones() {
        const id = ($('detalle-id') || {}).textContent;
        const limpio = String(id || '').replace('#', '').trim();
        const BOTONES = ['detalle-editar-items', 'detalle-borrador', 'detalle-pendiente', 'detalle-recibir', 'detalle-cancelar'];
        BOTONES.forEach((b) => $(b) && $(b).classList.add('d-none'));
        if (!limpio) return;

        try {
            const compra = await traerCompra(limpio);
            if (!compra) return;
            const sinRecibir = !(compra.detalles || []).some((l) => num(l.cantidad_recibida) > 0);
            BOTONES.forEach((b) => { if ($(b)) $(b).dataset.id = limpio; });
            const est = compra.estado;
            const hayPendiente = (compra.detalles || []).some((l) => num(l.cantidad) - num(l.cantidad_recibida) > 0.0001);
            const edita = puede('update');
            $('detalle-pendiente').classList.toggle('d-none', !(est === 'BORRADOR' && edita));
            $('detalle-recibir').classList.toggle('d-none', !(['PENDIENTE', 'RECIBIDA_PARCIAL'].includes(est) && hayPendiente && edita && window.ComprasUI));
            $('detalle-cancelar').classList.toggle('d-none', !(['PENDIENTE', 'RECIBIDA_PARCIAL', 'RECIBIDA'].includes(est) && edita && window.ComprasUI));
            $('detalle-editar-items').classList.toggle('d-none', !(compra.estado === 'BORRADOR' && puede('update')));
            $('detalle-borrador').classList.toggle('d-none', !(compra.estado === 'PENDIENTE' && sinRecibir && puede('update')));
        } catch (e) { /* sin botones si falla */ }
    }

    //------------------------------------------------------------//
    // Modal de edicion de detalles
    //------------------------------------------------------------//
    async function cargarCatalogo() {
        if (catalogo) return;
        const r = await API.get('/api/articulos');
        catalogo = (Array.isArray(r) ? r : (r && r.data) || []).filter((a) => a.activo !== false);
        $('items-lista-articulos').innerHTML = catalogo.map((a) =>
            '<option value="' + esc(a.nombre_articulo + (a.sku ? ' — ' + a.sku : '')) + '"></option>').join('');
    }

    async function abrirItems(id) {
        try {
            const compra = await traerCompra(id);
            if (!compra) return aviso('danger', 'La compra no existe');
            if (compra.estado !== 'BORRADOR') return aviso('warning', 'Solo se editan artículos en compras en BORRADOR. Usa "Volver a borrador" si está pendiente.');

            await cargarCatalogo();
            compraId = compra.id_compra;
            $('items-id').textContent = '#' + compraId;
            $('items-alerta').innerHTML = '';
            $('items-desc-global').value = descuentoGlobalDe(compra);
            lineas = (compra.detalles || []).map((l) => {
                const base = num(l.cantidad) * num(l.precio_unitario) - num(l.descuento);
                return {
                    id_articulo: l.id_articulo,
                    nombre: (l.articulos && l.articulos.nombre_articulo) || ('Artículo #' + l.id_articulo),
                    cantidad: num(l.cantidad),
                    precio_unitario: num(l.precio_unitario),
                    descuento: num(l.descuento),
                    tasa_iva: base > 0 ? red(num(l.impuesto) / base, 4) : 0
                };
            });
            pintar();
            bootstrap.Modal.getOrCreateInstance($('modal-detalle')).hide();
            modal('modal-items').show();
        } catch (e) {
            aviso('danger', 'No se pudo abrir la edición: ' + e.message);
        }
    }

    function totalLinea(l) {
        const bruto = num(l.cantidad) * num(l.precio_unitario);
        const dto = Math.min(num(l.descuento), bruto);
        return (bruto - dto) * (1 + num(l.tasa_iva));
    }

    function totales() {
        let sub = 0, dto = 0, iva = 0;
        lineas.forEach((l) => {
            const bruto = num(l.cantidad) * num(l.precio_unitario);
            const d = Math.min(num(l.descuento), bruto);
            sub += bruto; dto += d; iva += (bruto - d) * num(l.tasa_iva);
        });
        const base = Math.max(0, sub - dto);
        const global = Math.min(Math.max(0, num($('items-desc-global').value)), base);
        return { sub, dto: dto + global, iva, total: base + iva - global, excede: num($('items-desc-global').value) > base };
    }

    function pintarTotales() {
        const t = totales();
        $('items-subtotal').textContent = pesos(t.sub);
        $('items-descuentos').textContent = pesos(t.dto);
        $('items-iva').textContent = pesos(t.iva);
        $('items-total').textContent = pesos(t.total);
        $('items-desc-global').classList.toggle('is-invalid', t.excede);
    }

    function pintar() {
        const cuerpo = $('items-tbody');
        cuerpo.innerHTML = lineas.length ? lineas.map((l, i) =>
            '<tr>'
            + '<td class="fw-semibold">' + esc(l.nombre) + '</td>'
            + '<td><input type="number" class="form-control form-control-sm" data-campo="cantidad" data-i="' + i + '" min="0.01" step="0.01" value="' + l.cantidad + '"></td>'
            + '<td><input type="number" class="form-control form-control-sm" data-campo="precio_unitario" data-i="' + i + '" min="0" step="0.01" value="' + l.precio_unitario + '"></td>'
            + '<td><input type="number" class="form-control form-control-sm" data-campo="descuento" data-i="' + i + '" min="0" step="0.01" value="' + l.descuento + '"></td>'
            + '<td><select class="form-select form-select-sm" data-campo="tasa_iva" data-i="' + i + '">'
            + TASAS.concat(TASAS.includes(l.tasa_iva) ? [] : [l.tasa_iva]).map((t) =>
                '<option value="' + t + '"' + (t === l.tasa_iva ? ' selected' : '') + '>' + red(t * 100, 1) + '%</option>').join('')
            + '</select></td>'
            + '<td class="text-end fw-semibold" data-total="' + i + '">' + pesos(totalLinea(l)) + '</td>'
            + '<td><button type="button" class="btn btn-sm btn-outline-danger" data-quitar="' + i + '"><i class="fas fa-times"></i></button></td>'
            + '</tr>').join('')
            : '<tr><td colspan="7" class="text-center text-muted py-3">Agrega al menos un artículo.</td></tr>';
        pintarTotales();
    }

    function agregar() {
        const texto = $('items-buscar').value.trim().toLowerCase();
        if (!texto) return;
        const a = (catalogo || []).find((x) =>
            [x.nombre_articulo + (x.sku ? ' — ' + x.sku : ''), x.nombre_articulo, x.sku, x.codigo_barras]
                .some((v) => String(v || '').toLowerCase() === texto))
            || (catalogo || []).find((x) => String(x.nombre_articulo).toLowerCase().includes(texto));

        if (!a) return aviso('warning', 'No encontré ese artículo', 'items-alerta');
        if (lineas.some((l) => String(l.id_articulo) === String(a.id_articulo))) return aviso('warning', 'Ese artículo ya está en la compra', 'items-alerta');

        lineas.push({
            id_articulo: a.id_articulo, nombre: a.nombre_articulo, cantidad: 1,
            precio_unitario: num(a.costo_promedio) || num(a.precio_articulo), descuento: 0,
            tasa_iva: Number((IVA_DEFAULT / 100).toFixed(4))
        });
        $('items-buscar').value = '';
        $('items-alerta').innerHTML = '';
        pintar();
    }

    async function guardar() {
        if (!lineas.length) return aviso('warning', 'Agrega al menos un artículo', 'items-alerta');
        for (const l of lineas) {
            if (!(num(l.cantidad) > 0)) return aviso('warning', 'La cantidad de "' + l.nombre + '" debe ser mayor que cero', 'items-alerta');
            if (num(l.precio_unitario) < 0 || num(l.descuento) < 0) return aviso('warning', 'Precio y descuento no pueden ser negativos', 'items-alerta');
            if (num(l.descuento) > num(l.cantidad) * num(l.precio_unitario)) return aviso('warning', 'El descuento de "' + l.nombre + '" supera su subtotal', 'items-alerta');
        }
        const t = totales();
        if (t.excede) return aviso('warning', 'El descuento global supera la base de la compra', 'items-alerta');

        const boton = $('items-guardar');
        boton.disabled = true;
        try {
            await API.post('/api/compras', {
                action: 'editar',
                id_compra: compraId,
                descuento_global: red(num($('items-desc-global').value)),
                detalles: lineas.map((l) => ({
                    id_articulo: l.id_articulo,
                    cantidad: red(l.cantidad, 4),
                    precio_unitario: red(l.precio_unitario),
                    descuento: red(l.descuento),
                    tasa_iva: red(l.tasa_iva, 4)
                }))
            });
            modal('modal-items').hide();
            window.location.reload();
        } catch (e) {
            aviso('danger', 'No se pudo guardar: ' + e.message, 'items-alerta');
            boton.disabled = false;
        }
    }

    async function enviarPendiente(id) {
        if (!window.confirm('¿Enviar la compra #' + id + ' a PENDIENTE? Después no se podrán editar sus artículos (podrás volver a borrador si no has recibido nada).')) return;
        try {
            await API.post('/api/compras', { action: 'pendiente', id_compra: id });
            window.location.reload();
        } catch (e) {
            aviso('danger', 'No se pudo enviar a pendiente: ' + e.message);
        }
    }

    async function volverBorrador(id) {
        if (!window.confirm('¿Devolver la compra #' + id + ' a BORRADOR para poder editarla?')) return;
        try {
            await API.post('/api/compras', { action: 'borrador', id_compra: id });
            window.location.reload();
        } catch (e) {
            aviso('danger', 'No se pudo volver a borrador: ' + e.message);
        }
    }

    //------------------------------------------------------------//
    // Eventos
    //------------------------------------------------------------//
    function conectar() {
        const detalle = $('modal-detalle');
        if (!detalle || !$('modal-items')) return;
        evitarApilado();

        detalle.addEventListener('shown.bs.modal', ajustarBotones);
        $('detalle-editar-items').addEventListener('click', (e) => abrirItems(e.currentTarget.dataset.id));
        $('detalle-borrador').addEventListener('click', (e) => volverBorrador(e.currentTarget.dataset.id));
        $('detalle-pendiente').addEventListener('click', (e) => enviarPendiente(e.currentTarget.dataset.id));

        // Recibir / cancelar usan funciones de compras.js (expuestas en window.ComprasUI)
        $('detalle-recibir').addEventListener('click', (e) => window.ComprasUI && ComprasUI.abrirRecepcion(e.currentTarget.dataset.id));
        $('detalle-cancelar').addEventListener('click', (e) => window.ComprasUI && ComprasUI.abrirCancelar(e.currentTarget.dataset.id));
        if ($('form-recepcion')) $('form-recepcion').addEventListener('submit', (e) => window.ComprasUI && ComprasUI.confirmarRecepcion(e));
        if ($('form-cancelar')) $('form-cancelar').addEventListener('submit', (e) => window.ComprasUI && ComprasUI.confirmarCancelacion(e));

        // Boton opcional en la fila del listado: data-accion="editar-items" data-id="..."
        document.addEventListener('click', (e) => {
            const b = e.target.closest('button[data-accion="editar-items"]');
            if (b) abrirItems(b.dataset.id);
        });

        $('items-agregar').addEventListener('click', agregar);
        $('items-buscar').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
        $('items-desc-global').addEventListener('input', pintarTotales);
        $('items-guardar').addEventListener('click', guardar);

        $('items-tbody').addEventListener('input', (e) => {
            const campo = e.target.dataset.campo;
            if (!campo) return;
            const l = lineas[Number(e.target.dataset.i)];
            l[campo] = campo === 'tasa_iva' ? num(e.target.value) : Math.max(0, num(e.target.value));
            const celda = document.querySelector('[data-total="' + e.target.dataset.i + '"]');
            if (celda) celda.textContent = pesos(totalLinea(l));
            pintarTotales();
        });
        $('items-tbody').addEventListener('click', (e) => {
            const b = e.target.closest('[data-quitar]');
            if (!b) return;
            lineas.splice(Number(b.dataset.quitar), 1);
            pintar();
        });
    }

    //------------------------------------------------------------//
    // Evitar modales apilados: el historial reemplaza al modal que lo abrio
    // y, al cerrarlo, ese modal vuelve a aparecer.
    //------------------------------------------------------------//
    function evitarApilado() {
        const historial = $('modal-historial');
        if (!historial) return;
        let anterior = null;

        historial.addEventListener('show.bs.modal', () => {
            anterior = ['modal-detalle', 'modal-alertas']
                .map($)
                .find((m) => m && m.classList.contains('show')) || null;
            if (anterior) bootstrap.Modal.getOrCreateInstance(anterior).hide();
        });

        historial.addEventListener('hidden.bs.modal', () => {
            if (anterior) {
                const m = anterior;
                anterior = null;
                setTimeout(() => bootstrap.Modal.getOrCreateInstance(m).show(), 150);
            }
        });
    }

    if (window.Layout && Layout.ready) Layout.ready.then(conectar);
    else document.addEventListener('DOMContentLoaded', conectar);
})();