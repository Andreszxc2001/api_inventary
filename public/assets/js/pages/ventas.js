/**
 * ============================================================
 *  Ventas  (conectado al backend)
 * ============================================================
 *  Entidad: /api/ventas
 *  - Lista real de ventas + detalle
 *  - Metricas calculadas desde la BD
 *  - Nueva venta (crear / confirmar)
 *  - Anular (cancelar, revierte inventario)
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');

    let ventas = [];
    let productos = [];
    let clientes = [];

    function $(id) { return document.getElementById(id); }

    //---------------------------------------------------------//
    // Avisos visibles en #alertas (y toast de la UI compartida)
    //---------------------------------------------------------//
    function aviso(tipo, mensaje, detalle) {
        const contenedor = $('alertas');
        const clase = tipo === 'danger' || tipo === 'warning' || tipo === 'info' ? tipo : 'success';

        if (contenedor) {
            contenedor.innerHTML = '<div class="alert alert-' + clase
                + ' alert-dismissible fade show" role="alert">'
                + esc(mensaje)
                + (detalle ? '<div class="small mt-1">' + esc(detalle) + '</div>' : '')
                + '<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Cerrar"></button>'
                + '</div>';
        }

        UI.alerta(tipo, mensaje, detalle || null);
    }

    function pesos(valor) {
        return '$ ' + nf.format(Number(valor) || 0);
    }

    function soloNumero(texto) {
        return Number(String(texto || '0').replace(/[^\d]/g, '')) || 0;
    }

    function porId(id) {
        return ventas.find(function (v) { return String(v.id_venta) === String(id); }) || null;
    }

    //---------------------------------------------------------//
    // Estado de la venta
    //---------------------------------------------------------//
    function estadoInfo(estado) {
        const valor = String(estado || 'PENDIENTE').toUpperCase();

        switch (valor) {
            case 'CONFIRMADO':
                return { texto: 'Completada', clase: 'bg-success', icono: 'fa-circle-check' };
            case 'CANCELADO':
                return { texto: 'Anulada', clase: 'bg-danger', icono: 'fa-circle-xmark' };
            case 'PREPARANDO':
                return { texto: 'Preparando', clase: 'bg-info text-dark', icono: 'fa-spinner' };
            case 'LISTO':
                return { texto: 'Listo', clase: 'bg-info text-dark', icono: 'fa-bell' };
            case 'ENTREGADO':
                return { texto: 'Entregado', clase: 'bg-success', icono: 'fa-truck' };
            default:
                return { texto: 'Pendiente', clase: 'bg-warning text-dark', icono: 'fa-clock' };
        }
    }

    function badgeEstado(estado) {
        const info = estadoInfo(estado);
        return '<span class="badge ' + info.clase + '"><i class="fas ' + info.icono + ' me-1"></i> ' + info.texto + '</span>';
    }

    function nombreCliente(v) {
        return (v.clientes && v.clientes.nombre_cliente) || 'Consumidor final';
    }

    function resumenProductos(v) {
        const detalles = v.detalles || [];
        if (!detalles.length) return 'Sin detalle';

        return detalles.map(function (d) {
            const nombre = (d.productos && d.productos.nombre_producto) || 'Producto';
            return nombre + ' x' + (Number(d.cantidad) || 0);
        }).join(', ');
    }

    function totalUnidades(v) {
        return (v.detalles || []).reduce(function (acc, d) {
            return acc + (Number(d.cantidad) || 0);
        }, 0);
    }

    //---------------------------------------------------------//
    // Fila de tabla
    //---------------------------------------------------------//
    function filaHtml(v) {
        const id = esc(v.id_venta);
        const estado = String(v.estado_pedido || 'PENDIENTE').toUpperCase();
        const fecha = v.fecha_venta ? UI.fecha(v.fecha_venta) : '—';
        const anulada = estado === 'CANCELADO';

        return '<tr data-id="' + id + '">'
            + '<td class="fw-bold">#' + id + '</td>'
            + '<td class="d-none d-md-table-cell text-muted small text-nowrap">' + esc(fecha) + '</td>'
            + '<td>' + esc(nombreCliente(v)) + '</td>'
            + '<td class="d-none d-lg-table-cell">' + esc(resumenProductos(v)) + '</td>'
            + '<td class="text-center">' + totalUnidades(v) + '</td>'
            + '<td class="fw-semibold text-nowrap">' + pesos(v.total) + '</td>'
            + '<td class="js-estado">' + badgeEstado(estado) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Ver detalle"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-detalle" data-id="' + id + '">'
            + '      <i class="fas fa-eye"></i></button>'
            + '    <button type="button" class="btn btn-outline-success" title="Ver / reimprimir ticket"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-factura" data-id="' + id + '">'
            + '      <i class="fas fa-receipt"></i></button>'
            + (estado === 'PENDIENTE' && Layout.tienePermiso('ventas', 'update')
                ? '    <button type="button" class="btn btn-outline-info" title="Confirmar"'
                    + '            data-accion="confirmar" data-id="' + id + '">'
                    + '      <i class="fas fa-check"></i></button>'
                : '')
            + (!anulada && estado !== 'ENTREGADO' && Layout.tienePermiso('ventas', 'update')
                ? '    <button type="button" class="btn btn-outline-danger" title="Anular"'
                    + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar" data-id="' + id + '">'
                    + '      <i class="fas fa-ban"></i></button>'
                : '')
            + '  </div>'
            + '</td>'
            + '</tr>';
    }

    //---------------------------------------------------------//
    // Render / buscador / contador
    //---------------------------------------------------------//
    function render() {
        const cuerpo = $('tbody-ventas');
        if (!cuerpo) return;

        if (!ventas.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin ventas registradas',
                'Registra la primera venta con el formulario de arriba.',
                'fa-solid fa-receipt'
            );
        } else {
            cuerpo.innerHTML = ventas.map(filaHtml).join('');
        }

        aplicarFiltro();
        actualizarMetricas();
    }

    function aplicarFiltro() {
        const cuerpo = $('tbody-ventas');
        const input = $('input-buscar');
        const contador = $('contador');
        if (!cuerpo) return;

        const termino = input ? input.value.trim().toLowerCase() : '';
        let visibles = 0;

        Array.prototype.forEach.call(cuerpo.rows, function (fila) {
            const coincide = !termino || fila.textContent.toLowerCase().indexOf(termino) >= 0;
            fila.classList.toggle('d-none', !coincide);
            if (coincide) visibles++;
        });

        if (contador) {
            if (!ventas.length) {
                contador.textContent = '0 ventas registradas';
            } else if (termino) {
                contador.textContent = visibles + ' de ' + ventas.length + ' ventas';
            } else {
                contador.textContent = ventas.length + ' ventas registradas';
            }
        }
    }

    function conectarBuscador() {
        const form = $('form-buscar');
        const input = $('input-buscar');
        if (input) input.addEventListener('input', aplicarFiltro);
        if (form) form.addEventListener('submit', function (e) { e.preventDefault(); aplicarFiltro(); });
    }

    //---------------------------------------------------------//
    // Filtros del listado (backend + buscador local)
    //---------------------------------------------------------//
    function filtrosBackend() {
        const query = {};
        const campos = {
            fecha_desde: 'filtro-desde',
            fecha_hasta: 'filtro-hasta',
            estado_pedido: 'filtro-estado',
            tipo_servicio: 'filtro-servicio',
            forma_pago: 'filtro-pago',
            creado_por: 'filtro-cajero'
        };

        Object.keys(campos).forEach(function (clave) {
            const elemento = $(campos[clave]);
            if (elemento && elemento.value && String(elemento.value).trim() !== '') {
                query[clave] = elemento.value;
            }
        });

        return query;
    }

    function conectarFiltros() {
        const form = $('form-filtros');
        if (form) {
            form.addEventListener('submit', async function (e) {
                e.preventDefault();
                await cargar();
            });
        }

        const limpiar = $('btn-limpiar-filtros');
        if (limpiar) {
            limpiar.addEventListener('click', async function () {
                ['filtro-desde', 'filtro-hasta', 'filtro-estado', 'filtro-servicio', 'filtro-pago', 'filtro-cajero']
                    .forEach(function (id) {
                        const elemento = $(id);
                        if (elemento) elemento.value = '';
                    });
                await cargar();
            });
        }
    }

    //---------------------------------------------------------//
    // Metricas
    //---------------------------------------------------------//
    function actualizarMetricas() {
        const hoy = new Date();
        const claveHoy = [hoy.getFullYear(), hoy.getMonth(), hoy.getDate()].join('-');
        const claveMes = [hoy.getFullYear(), hoy.getMonth()].join('-');

        let ventasHoy = 0;
        let ingresosHoy = 0;
        let ventasMes = 0;

        ventas.forEach(function (v) {
            const estado = String(v.estado_pedido || '').toUpperCase();
            if (estado === 'CANCELADO') return;

            const fecha = v.fecha_venta ? new Date(v.fecha_venta) : null;
            if (!fecha || isNaN(fecha.getTime())) return;

            const claveDia = [fecha.getFullYear(), fecha.getMonth(), fecha.getDate()].join('-');
            const claveM = [fecha.getFullYear(), fecha.getMonth()].join('-');

            if (claveDia === claveHoy) {
                ventasHoy++;
                ingresosHoy += Number(v.total) || 0;
            }

            if (claveM === claveMes) ventasMes++;
        });

        pintar('m-ventas-hoy', ventasHoy);
        pintar('m-ingresos-hoy', pesos(ingresosHoy));
        pintar('m-ticket', ventasHoy ? pesos(Math.round(ingresosHoy / ventasHoy)) : pesos(0));
        pintar('m-ventas-mes', ventasMes);
    }

    function pintar(id, valor) {
        const el = $(id);
        if (el) el.textContent = valor;
    }

    //---------------------------------------------------------//
    // Formulario de venta: totales
    //---------------------------------------------------------//
    function productoSeleccionado() {
        const select = $('producto');
        if (!select || !select.value) return null;

        const opcion = select.options[select.selectedIndex];
        return {
            id_producto: select.value,
            nombre: (opcion.dataset.nombre || opcion.text.split(' — ')[0] || '').trim(),
            precio: Number(opcion.dataset.precio || 0)
        };
    }

    function calcularTotal() {
        const producto = productoSeleccionado();
        const cantidad = $('cantidad');
        const descuento = $('descuento');
        const impuesto = $('impuesto');

        const precio = producto ? producto.precio : 0;
        const unidades = Math.max(0, Number(cantidad && cantidad.value ? cantidad.value : 0));
        const descPct = Math.min(100, Math.max(0, Number(descuento && descuento.value ? descuento.value : 0)));
        const ivaPct = Math.min(100, Math.max(0, Number(impuesto && impuesto.value ? impuesto.value : 0)));

        const subtotal = precio * unidades;
        const valorDescuento = subtotal * (descPct / 100);
        const base = subtotal - valorDescuento;
        const valorIva = base * (ivaPct / 100);
        const total = base + valorIva;

        const campos = {
            'precio-unitario': pesos(precio),
            'subtotal': pesos(subtotal),
            'descuento-valor': pesos(valorDescuento),
            'iva-valor': pesos(valorIva),
            'total': pesos(total)
        };

        Object.keys(campos).forEach(function (id) {
            const campo = $(id);
            if (campo) campo.value = campos[id];
        });

        return {
            producto: producto,
            unidades: unidades,
            descPct: descPct,
            ivaPct: ivaPct,
            subtotal: subtotal,
            descuento: valorDescuento,
            iva: valorIva,
            total: total
        };
    }

    function valoresPorDefecto() {
        const form = $('form-venta');
        if (!form) return;

        const cliente = form.elements.cliente;
        if (cliente) cliente.value = 'Consumidor final';
        if (form.elements.documento) form.elements.documento.value = '';
        if (form.elements.telefono) form.elements.telefono.value = '';
        if (form.elements.email) form.elements.email.value = '';
        if (form.elements.producto) form.elements.producto.value = '';
        if (form.elements.cantidad) form.elements.cantidad.value = 1;
        if (form.elements.descuento) form.elements.descuento.value = 0;
        if (form.elements.impuesto) form.elements.impuesto.value = 0;
        if (form.elements.metodo_pago) form.elements.metodo_pago.value = 'Efectivo';
        if (form.elements.estado) form.elements.estado.value = 'Completada';
        if (form.elements.tipo_entrega) form.elements.tipo_entrega.value = 'Mostrador';
        if (form.elements.direccion) form.elements.direccion.value = '';
        if (form.elements.observaciones) form.elements.observaciones.value = '';

        calcularTotal();
    }

    //---------------------------------------------------------//
    // Catalogos del formulario
    //---------------------------------------------------------//
    function llenarProductos() {
        const select = $('producto');
        if (!select) return;

        const disponibles = productos.filter(function (p) {
            return p.activo !== false && p.disponible !== false;
        });

        select.innerHTML = '<option value="" selected disabled>Seleccione...</option>'
            + disponibles.map(function (p) {
                return '<option value="' + esc(p.id_producto) + '"'
                    + ' data-precio="' + (Number(p.precio_venta) || 0) + '"'
                    + ' data-stock="' + (Number(p.stock_actual) || 0) + '"'
                    + ' data-nombre="' + esc(p.nombre_producto) + '">'
                    + esc(p.nombre_producto) + ' — ' + pesos(p.precio_venta)
                    + '</option>';
            }).join('');

        calcularTotal();
    }

    function llenarClientes() {
        const lista = $('lista-clientes');
        if (!lista) return;

        lista.innerHTML = '<option value="Consumidor final"></option>'
            + clientes.map(function (c) {
                return '<option value="' + esc(c.nombre_cliente) + '"></option>';
            }).join('');
    }

    function conectarFormulario() {
        const form = $('form-venta');
        if (!form) return;

        ['producto', 'cantidad', 'descuento', 'impuesto'].forEach(function (campo) {
            if (form.elements[campo]) {
                form.elements[campo].addEventListener('change', calcularTotal);
                form.elements[campo].addEventListener('input', calcularTotal);
            }
        });

        form.addEventListener('reset', function () {
            setTimeout(valoresPorDefecto, 0);
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();
            e.stopPropagation();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const valor = calcularTotal();

            if (!valor.producto) {
                aviso('warning', 'Selecciona un producto.');
                return;
            }

            if (!(valor.unidades > 0)) {
                aviso('warning', 'La cantidad debe ser mayor que cero.');
                return;
            }

            const nombreClienteEscrito = (form.elements.cliente.value || '').trim() || 'Consumidor final';
            const cliente = clientes.find(function (c) {
                return String(c.nombre_cliente || '').trim().toLowerCase() === nombreClienteEscrito.toLowerCase();
            });

            const estado = form.elements.estado.value;
            const entrega = String(form.elements.tipo_entrega.value || '').toLowerCase();

            const datos = {
                action: 'crear',
                id_cliente: cliente ? cliente.id_cliente : null,
                forma_pago: codigoPago(form.elements.metodo_pago.value),
                tipo_servicio: entrega.indexOf('domicilio') >= 0
                    ? 'DOMICILIO'
                    : (entrega.indexOf('recoger') >= 0 ? 'PARA_LLEVAR' : 'MOSTRADOR'),
                direccion_entrega: (form.elements.direccion.value || '').trim() || null,
                observaciones: (form.elements.observaciones.value || '').trim() || null,
                exento_impuesto: false,
                detalles: [{
                    id_producto: valor.producto.id_producto,
                    cantidad: valor.unidades,
                    descuento: Number(valor.descuento.toFixed(2))
                }],
                confirmar: estado !== 'Pendiente'
            };

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Registrando...';
            }

            try {
                const r = await API.post('/api/ventas', datos);

                if (r.data && r.data.confirmada === false) {
                    aviso(
                        'warning',
                        r.message || 'Venta creada, pero el inventario no se aplicó.',
                        r.data.advertencia || null
                    );
                } else {
                    aviso('success', r.message || 'Venta registrada correctamente');
                }

                form.reset();
                form.classList.remove('was-validated');
                await cargar();
            } catch (error) {
                aviso('danger', error.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = htmlOriginal;
                }
            }
        });
    }

    function codigoPago(valor) {
        const codigo = String(valor || '').toUpperCase();
        const permitidos = [
            'EFECTIVO', 'TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA',
            'NEQUI', 'DAVIPLATA', 'BRE_B', 'OTROS'
        ];

        return permitidos.indexOf(codigo) >= 0 ? codigo : 'EFECTIVO';
    }

    //---------------------------------------------------------//
    // Acciones rapidas (confirmar)
    //---------------------------------------------------------//
    function conectarAcciones() {
        const cuerpo = $('tbody-ventas');
        if (!cuerpo) return;

        cuerpo.addEventListener('click', async function (e) {
            const boton = e.target.closest ? e.target.closest('[data-accion="confirmar"]') : null;
            if (!boton) return;

            const id = boton.dataset.id;
            boton.disabled = true;

            try {
                const r = await API.post('/api/ventas', { action: 'confirmar', id_venta: id });
                aviso('success', r.message || 'Venta confirmada correctamente');
                await cargar();
            } catch (error) {
                aviso('danger', error.message);
                boton.disabled = false;
            }
        });
    }

    //---------------------------------------------------------//
    // Modal detalle
    //---------------------------------------------------------//
    function textoPago(v) {
        const pago = Array.isArray(v.pagos) && v.pagos.length ? v.pagos[0] : null;
        return pago ? String(pago.forma_pago || '').replace(/_/g, ' ') : (v.forma_pago || '—');
    }

    function itemsHtml(v) {
        const detalles = v.detalles || [];

        if (!detalles.length) {
            return '<tr><td colspan="2" class="text-muted">Sin detalle</td></tr>';
        }

        return detalles.map(function (d) {
            const nombre = (d.productos && d.productos.nombre_producto) || 'Producto';
            return '<tr>'
                + '<td>' + esc(nombre) + ' x' + (Number(d.cantidad) || 0) + '</td>'
                + '<td class="text-end fw-semibold text-nowrap">' + pesos(d.total) + '</td>'
                + '</tr>';
        }).join('');
    }

    function conectarDetalle() {
        const modal = $('modal-detalle');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const v = porId(boton.dataset.id);
            if (!v) return;

            const cliente = v.clientes || {};
            const info = estadoInfo(v.estado_pedido);

            const campos = {
                'detalle-id': '#' + v.id_venta,
                'detalle-fecha': v.fecha_venta ? UI.fecha(v.fecha_venta) : '—',
                'detalle-estado': info.texto,
                'detalle-vendedor': v.creado_por ? 'Usuario #' + v.creado_por : '—',
                'detalle-cliente': nombreCliente(v),
                'detalle-documento': cliente.numero_documento || '—',
                'detalle-telefono': cliente.telefono || '—',
                'detalle-email': cliente.correo || '—',
                'detalle-pago': textoPago(v),
                'detalle-entrega': v.tipo_servicio || '—',
                'detalle-direccion': v.direccion_entrega || '—',
                'detalle-subtotal': pesos(v.subtotal),
                'detalle-descuento': pesos(v.descuento),
                'detalle-iva': pesos(v.impuesto),
                'detalle-total': pesos(v.total),
                'detalle-observaciones': v.observaciones || '—'
            };

            Object.keys(campos).forEach(function (id) {
                const campo = $(id);
                if (campo) campo.textContent = campos[id];
            });

            const cuerpo = $('detalle-items');
            if (cuerpo) cuerpo.innerHTML = itemsHtml(v);
        });
    }

    //---------------------------------------------------------//
    // Modal factura
    //---------------------------------------------------------//
    function conectarFactura() {
        const modal = $('modal-factura');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', async function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const v = porId(boton.dataset.id) || {};
            let ticket = null;

            try {
                const r = await API.get('/api/ventas', {
                    query: { action: 'ticket', id_venta: boton.dataset.id }
                });
                ticket = r.data;
            } catch (error) {
                aviso('danger', 'No se pudo cargar el ticket: ' + error.message);
            }

            if (!ticket) {
                ticket = {
                    negocio: {},
                    numero_pedido: '#' + boton.dataset.id,
                    fecha_venta: v.fecha_venta,
                    estado_pedido: v.estado_pedido,
                    cliente: v.clientes || {},
                    cajero: {},
                    items: v.detalles || [],
                    pagos: v.pagos || [],
                    forma_pago: v.forma_pago,
                    subtotal: v.subtotal,
                    descuento: v.descuento,
                    impuesto: v.impuesto,
                    total: v.total,
                    tipo_servicio: v.tipo_servicio,
                    direccion_entrega: v.direccion_entrega
                };
            }

            const negocio = ticket.negocio || {};
            const cliente = ticket.cliente || {};
            const campos = {
                'factura-negocio': negocio.nombre || 'Noventra',
                'factura-nit': negocio.nit ? 'NIT ' + negocio.nit : '—',
                'factura-direccion-negocio': negocio.direccion || '—',
                'factura-telefono-negocio': negocio.telefono || '—',
                'factura-numero': ticket.numero_pedido || '—',
                'factura-fecha': ticket.fecha_venta ? UI.fecha(ticket.fecha_venta) : '—',
                'factura-cliente': cliente.nombre_cliente || 'Consumidor final',
                'factura-documento': cliente.numero_documento || '—',
                'factura-telefono-cliente': cliente.telefono || (v.clientes && v.clientes.telefono) || '—',
                'factura-email': cliente.correo || (v.clientes && v.clientes.correo) || '—',
                'factura-pago': textoPago(ticket),
                'factura-vendedor': (ticket.cajero && ticket.cajero.nombre) || (v.creado_por ? 'Usuario #' + v.creado_por : '—'),
                'factura-entrega': ticket.tipo_servicio || '—',
                'factura-direccion': ticket.direccion_entrega || '—',
                'factura-subtotal': pesos(ticket.subtotal),
                'factura-descuento': pesos(ticket.descuento),
                'factura-iva': pesos(ticket.impuesto),
                'factura-total': pesos(ticket.total)
            };

            Object.keys(campos).forEach(function (id) {
                const campo = $(id);
                if (campo) campo.textContent = campos[id];
            });

            const badge = $('factura-estado');
            if (badge) {
                const info = estadoInfo(ticket.estado_pedido);
                badge.textContent = info.texto;
                badge.className = 'badge ' + info.clase;
            }

            const cuerpo = $('factura-items');
            if (cuerpo) {
                cuerpo.innerHTML = Array.isArray(ticket.items) && ticket.items.length && ticket.items[0].nombre
                    ? ticket.items.map(function (linea) {
                        return '<tr>'
                            + '<td>' + esc(linea.nombre) + ' x' + (Number(linea.cantidad) || 0)
                            + (linea.observaciones ? '<div class="small text-muted">' + esc(linea.observaciones) + '</div>' : '')
                            + '</td>'
                            + '<td class="text-end fw-semibold text-nowrap">' + pesos(linea.total) + '</td>'
                            + '</tr>';
                    }).join('')
                    : itemsHtml(v);
            }
        });

        const imprimir = $('btn-imprimir-factura');
        if (imprimir) {
            imprimir.addEventListener('click', function () {
                window.print();
            });
        }

        const enviarDian = $('btn-enviar-dian');
        if (enviarDian) {
            enviarDian.addEventListener('click', function () {
                aviso('info', 'El envío a la DIAN requiere un servicio de facturación electrónica externo.');
            });
        }
    }

    //---------------------------------------------------------//
    // Modal anular (cancelar venta)
    //---------------------------------------------------------//
    function conectarAnular() {
        const modal = $('modal-eliminar');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const id = boton.dataset.id || '';
            const destino = $('venta-a-anular');
            if (destino) destino.textContent = '#' + id;

            const form = $('form-eliminar');
            if (form) form.elements.id_venta.value = id;
        });

        const form = $('form-eliminar');
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const id = form.elements.id_venta.value;
            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Anulando...';
            }

            try {
                const motivo = (form.elements.motivo.value || '').trim() || 'Anulada desde el listado de ventas';
                const r = await API.post('/api/ventas', {
                    action: 'cancelar',
                    id_venta: id,
                    motivo: motivo
                });

                aviso('success', r.message || 'Venta anulada correctamente');
                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();
                await cargar();
            } catch (error) {
                aviso('danger', error.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = htmlOriginal;
                }
            }
        });
    }

    //---------------------------------------------------------//
    // Carga principal
    //---------------------------------------------------------//
    async function cargar() {
        const cuerpo = $('tbody-ventas');
        if (cuerpo) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Cargando ventas...', '', 'fa-solid fa-spinner fa-spin'
            );
        }

        try {
            const resultados = await Promise.all([
                API.get('/api/ventas', { query: filtrosBackend() }),
                API.get('/api/productos').catch(function () { return { data: [] }; }),
                API.get('/api/clientes').catch(function () { return { data: [] }; })
            ]);

            ventas = Array.isArray(resultados[0].data) ? resultados[0].data : [];
            productos = Array.isArray(resultados[1].data) ? resultados[1].data : [];
            clientes = Array.isArray(resultados[2].data) ? resultados[2].data : [];
        } catch (error) {
            ventas = [];
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudieron cargar las ventas', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            actualizarMetricas();
            aviso('danger', 'Error al cargar ventas: ' + error.message);
            return;
        }

        render();
        llenarProductos();
        llenarClientes();
    }

    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        conectarBuscador();
        conectarFiltros();
        conectarFormulario();
        conectarAcciones();
        conectarDetalle();
        conectarFactura();
        conectarAnular();
        await cargar();
    });

})();
