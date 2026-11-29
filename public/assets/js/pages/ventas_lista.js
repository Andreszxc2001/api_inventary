(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');

    let ventas = [];
    let cajas = [];

    function $(id) { return document.getElementById(id); }

    function aviso(tipo, mensaje, detalle) {
        UI.alerta(tipo, mensaje, detalle || null);
    }

    function pesos(valor) {
        return '$ ' + nf.format(Number(valor) || 0);
    }

    function nombreCaja(idCaja) {
        if (!idCaja) return '—';

        const caja = cajas.find(function (fila) {
            return String(fila.id_caja) === String(idCaja);
        });

        return caja ? caja.nombre : ('#' + idCaja);
    }

    function nombreCliente(venta) {
        return (venta.clientes && venta.clientes.nombre_cliente) || 'Consumidor final';
    }

    function resumenProductos(venta) {
        const detalles = venta.detalles || [];
        if (!detalles.length) return 'Sin detalle';

        return detalles.map(function (linea) {
            const nombre = (linea.productos && linea.productos.nombre_producto) || 'Producto';
            return nombre + ' x' + (Number(linea.cantidad) || 0);
        }).join(', ');
    }

    function estadoInfo(estado) {
        const valor = String(estado || 'PENDIENTE').toUpperCase();

        switch (valor) {
            case 'CONFIRMADO': return { texto: 'Completada', clase: 'bg-success' };
            case 'CANCELADO': return { texto: 'Anulada', clase: 'bg-danger' };
            case 'PREPARANDO': return { texto: 'Preparando', clase: 'bg-info text-dark' };
            case 'LISTO': return { texto: 'Listo', clase: 'bg-info text-dark' };
            case 'ENTREGADO': return { texto: 'Pagada', clase: 'bg-success' };
            default: return { texto: 'Pendiente', clase: 'bg-warning text-dark' };
        }
    }

    function filaHtml(venta) {
        const id = esc(venta.id_venta);
        const estado = String(venta.estado_pedido || 'PENDIENTE').toUpperCase();
        const info = estadoInfo(estado);
        const fecha = venta.fecha_venta ? UI.fecha(venta.fecha_venta) : '—';
        const anulada = estado === 'CANCELADO';
        const comprobante = venta.comprobante_url
            ? '<a href="' + esc(venta.comprobante_url) + '" target="_blank" rel="noopener" title="Abrir comprobante"><i class="fa-solid fa-paperclip text-success"></i></a>'
            : '—';

        let acciones = '<a href="detalle_venta.html?id=' + encodeURIComponent(venta.id_venta) + '" class="btn btn-sm btn-outline-primary btn-icon" title="Ver detalle"><i class="fa-solid fa-eye"></i></a>';

        if (estado === 'PENDIENTE' && Layout.tienePermiso('ventas', 'update')) {
            acciones += '<button type="button" class="btn btn-sm btn-outline-info btn-icon" data-accion="confirmar" data-id="' + id + '" title="Confirmar"><i class="fa-solid fa-check"></i></button>';
        }

        if (estado === 'CONFIRMADO' && Layout.tienePermiso('ventas', 'update')) {
            acciones += '<button type="button" class="btn btn-sm btn-outline-success btn-icon" data-accion="marcar-pagada" data-id="' + id + '" title="Marcar como pagada"><i class="fa-solid fa-circle-check"></i></button>';
        }

        if (estado === 'ENTREGADO' && Layout.tienePermiso('ventas', 'update')) {
            acciones += '<button type="button" class="btn btn-sm btn-outline-warning btn-icon" data-accion="reabrir" data-id="' + id + '" title="Reabrir venta"><i class="fa-solid fa-rotate-left"></i></button>';
        }

        if (!anulada && estado !== 'ENTREGADO' && Layout.tienePermiso('ventas', 'update')) {
            acciones += '<button type="button" class="btn btn-sm btn-outline-danger btn-icon" data-bs-toggle="modal" data-bs-target="#modal-anular" data-id="' + id + '" title="Anular"><i class="fa-solid fa-ban"></i></button>';
        }

        return '<tr>'
            + '<td class="fw-bold">#' + id + '</td>'
            + '<td class="d-none d-md-table-cell text-muted small text-nowrap">' + esc(fecha) + '</td>'
            + '<td>' + esc(nombreCliente(venta)) + '</td>'
            + '<td class="d-none d-lg-table-cell small text-muted">' + esc(resumenProductos(venta)) + '</td>'
            + '<td class="text-center small">' + esc(nombreCaja(venta.id_caja)) + '</td>'
            + '<td class="text-end fw-semibold text-nowrap">' + pesos(venta.total) + '</td>'
            + '<td><span class="badge ventas-badge ' + info.clase + '">' + info.texto + '</span></td>'
            + '<td class="text-center">' + comprobante + '</td>'
            + '<td class="text-center"><div class="btn-group btn-group-sm">' + acciones + '</div></td>'
            + '</tr>';
    }

    function visibles() {
        const termino = ($('f-buscar').value || '').trim().toLowerCase();
        const estado = $('f-estado').value;
        const idCaja = $('f-caja').value;
        const desde = $('f-desde').value;
        const hasta = $('f-hasta').value;

        return ventas.filter(function (venta) {
            if (estado && String(venta.estado_pedido || '').toUpperCase() !== estado) return false;
            if (idCaja && String(venta.id_caja || '') !== String(idCaja)) return false;

            const dia = String(venta.fecha_venta || '').slice(0, 10);
            if (desde && dia < desde) return false;
            if (hasta && dia > hasta) return false;

            if (termino) {
                const texto = [
                    venta.numero_pedido,
                    nombreCliente(venta),
                    resumenProductos(venta),
                    venta.id_venta
                ].join(' ').toLowerCase();

                if (texto.indexOf(termino) < 0) return false;
            }

            return true;
        });
    }

    function render() {
        const cuerpo = $('tbody-ventas');
        const filas = visibles();

        if (!filas.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                ventas.length ? 'No hay ventas con esos filtros' : 'Sin ventas registradas',
                '',
                'fa-solid fa-receipt'
            );
        } else {
            cuerpo.innerHTML = filas.map(filaHtml).join('');
        }

        const contador = $('contador-ventas');
        if (contador) {
            contador.textContent = filas.length === ventas.length
                ? ventas.length + ' ventas registradas'
                : filas.length + ' de ' + ventas.length + ' ventas';
        }

        actualizarMetricas();
    }

    function actualizarMetricas() {
        const hoy = new Date().toISOString().slice(0, 10);
        const mes = hoy.slice(0, 7);
        let cantidadHoy = 0;
        let ingresosHoy = 0;
        let cantidadMes = 0;

        ventas.forEach(function (venta) {
            if (String(venta.estado_pedido || '').toUpperCase() === 'CANCELADO') return;

            const dia = String(venta.fecha_venta || '').slice(0, 10);

            if (dia === hoy) {
                cantidadHoy++;
                ingresosHoy += Number(venta.total) || 0;
            }

            if (dia.slice(0, 7) === mes) cantidadMes++;
        });

        if ($('m-ventas-hoy')) $('m-ventas-hoy').textContent = cantidadHoy;
        if ($('m-ingresos-hoy')) $('m-ingresos-hoy').textContent = pesos(ingresosHoy);
        if ($('m-ticket')) $('m-ticket').textContent = pesos(cantidadHoy ? Math.round(ingresosHoy / cantidadHoy) : 0);
        if ($('m-ventas-mes')) $('m-ventas-mes').textContent = cantidadMes;
    }

    function llenarCajas() {
        const select = $('f-caja');
        if (!select) return;

        const opciones = cajas.map(function (caja) {
            return '<option value="' + esc(caja.id_caja) + '">' + esc(caja.nombre) + '</option>';
        });

        select.innerHTML = '<option value="">Todas</option>' + opciones.join('');
    }

    function conectarFiltros() {
        ['f-buscar', 'f-estado', 'f-caja', 'f-desde', 'f-hasta'].forEach(function (id) {
            const campo = $(id);
            if (campo) campo.addEventListener('input', render);
        });

        const limpiar = $('btn-limpiar');
        if (limpiar) {
            limpiar.addEventListener('click', function () {
                ['f-buscar', 'f-estado', 'f-caja', 'f-desde', 'f-hasta'].forEach(function (id) {
                    if ($(id)) $(id).value = '';
                });
                render();
            });
        }
    }

    function conectarAcciones() {
        const cuerpo = $('tbody-ventas');
        if (cuerpo) {
            cuerpo.addEventListener('click', async function (evento) {
                const boton = evento.target.closest ? evento.target.closest('[data-accion]') : null;
                if (!boton) return;

                const acciones = {
                    confirmar: { action: 'confirmar', mensaje: 'Venta confirmada correctamente', error: 'No se pudo confirmar la venta' },
                    'marcar-pagada': { action: 'marcar_pagada', mensaje: 'Venta marcada como pagada', error: 'No se pudo marcar la venta como pagada' },
                    reabrir: { action: 'reabrir', mensaje: 'Venta reabierta correctamente', error: 'No se pudo reabrir la venta' }
                };
                const accion = acciones[boton.dataset.accion];
                if (!accion) return;

                boton.disabled = true;

                try {
                    const respuesta = await API.post('/api/ventas', {
                        action: accion.action,
                        id_venta: boton.dataset.id
                    });
                    aviso('success', respuesta.message || accion.mensaje);
                    await cargar();
                } catch (error) {
                    aviso('danger', accion.error, error.message);
                    boton.disabled = false;
                }
            });
        }

        const modal = $('modal-anular');
        if (modal) {
            modal.addEventListener('show.bs.modal', function (evento) {
                const boton = evento.relatedTarget;
                if (!boton) return;

                const destino = $('venta-a-anular');
                if (destino) destino.textContent = '#' + boton.dataset.id;

                const form = $('form-anular');
                if (form) form.elements.id_venta.value = boton.dataset.id;
            });
        }

        const form = $('form-anular');
        if (!form) return;

        form.addEventListener('submit', async function (evento) {
            evento.preventDefault();

            const boton = form.querySelector('[type="submit"]');
            const htmlOriginal = boton ? boton.innerHTML : '';
            if (boton) boton.disabled = true;

            try {
                const respuesta = await API.post('/api/ventas', {
                    action: 'cancelar',
                    id_venta: form.elements.id_venta.value,
                    motivo: (form.elements.motivo.value || '').trim() || 'Anulada desde el listado'
                });

                aviso('success', respuesta.message || 'Venta anulada correctamente');
                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();
                form.reset();
                await cargar();
            } catch (error) {
                aviso('danger', 'No se pudo anular la venta', error.message);
            } finally {
                if (boton) {
                    boton.disabled = false;
                    boton.innerHTML = htmlOriginal;
                }
            }
        });
    }

    async function cargar() {
        const cuerpo = $('tbody-ventas');
        if (cuerpo) {
            cuerpo.innerHTML = UI.estadoTabla('Cargando ventas...', '', 'fa-solid fa-spinner fa-spin');
        }

        try {
            const resultados = await Promise.all([
                API.get('/api/ventas'),
                API.get('/api/caja').catch(function () { return { data: [] }; })
            ]);

            ventas = Array.isArray(resultados[0].data) ? resultados[0].data : [];
            cajas = Array.isArray(resultados[1].data) ? resultados[1].data : [];
        } catch (error) {
            ventas = [];
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla('No se pudieron cargar las ventas', error.message, 'fa-solid fa-triangle-exclamation');
            }
            aviso('danger', 'Error al cargar ventas', error.message);
            actualizarMetricas();
            return;
        }

        llenarCajas();
        render();
    }

    Layout.ready.then(async function () {
        conectarFiltros();
        conectarAcciones();
        await cargar();
    });
})();
