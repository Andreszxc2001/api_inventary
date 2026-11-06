/**
 * ============================================================
 *  Ventas  (demo sin backend)
 * ============================================================
 *  Datos hardcodeados en list_venta.html. Aqui se calcula el
 *  total de la venta, se agrega la fila, se actualizan las
 *  tarjetas y se llenan los modales de detalle y anulacion.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const formato = new Intl.NumberFormat('es-CO');

    function pesos(valor) {
        return '$ ' + formato.format(valor);
    }

    function soloNumero(texto) {
        return Number(String(texto || '0').replace(/[^\d]/g, '')) || 0;
    }

    //---------------------------------------------------------//
    // Valores de la venta en curso (subtotal, descuento, IVA, total)
    //---------------------------------------------------------//
    function calcularTotal() {
        const select = document.getElementById('producto');
        const cantidad = document.getElementById('cantidad');
        const descuento = document.getElementById('descuento');
        const impuesto = document.getElementById('impuesto');

        const precio = Number(select && select.value ? select.value : 0);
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
            const campo = document.getElementById(id);
            if (campo) campo.value = campos[id];
        });

        return {
            precio: precio,
            unidades: unidades,
            descPct: descPct,
            ivaPct: ivaPct,
            subtotal: subtotal,
            descuento: valorDescuento,
            iva: valorIva,
            total: total
        };
    }

    function valoresPorDefecto(form) {
        form.elements.cliente.value = 'Consumidor final';
        form.elements.documento.value = '';
        form.elements.telefono.value = '';
        form.elements.email.value = '';
        form.elements.cantidad.value = 1;
        form.elements.descuento.value = 0;
        form.elements.impuesto.value = 0;
        if (form.elements.metodo_pago) form.elements.metodo_pago.value = 'Efectivo';
        if (form.elements.estado) form.elements.estado.value = 'Completada';
        if (form.elements.vendedor) form.elements.vendedor.value = 'Ana Torres';
        if (form.elements.tipo_entrega) form.elements.tipo_entrega.value = 'Mostrador';
        form.elements.direccion.value = '';
        form.elements.observaciones.value = '';
        calcularTotal();
    }

    function conectarFormulario() {
        const form = document.getElementById('form-venta');
        if (!form) return;

        ['producto', 'cantidad', 'descuento', 'impuesto'].forEach(function (campo) {
            if (form.elements[campo]) {
                form.elements[campo].addEventListener('change', calcularTotal);
                form.elements[campo].addEventListener('input', calcularTotal);
            }
        });

        form.addEventListener('reset', function () {
            setTimeout(function () { valoresPorDefecto(form); }, 0);
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            e.stopPropagation();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const cuerpo = document.getElementById('tbody-ventas');
            if (!cuerpo) return;

            const valor = calcularTotal();
            const cliente = form.elements.cliente.value.trim() || 'Consumidor final';
            const documento = form.elements.documento.value.trim();
            const telefono = form.elements.telefono.value.trim();
            const email = form.elements.email.value.trim();
            const opcion = form.elements.producto.options[form.elements.producto.selectedIndex];
            const nombreProducto = opcion.text.split(' — ')[0];
            const metodoPago = form.elements.metodo_pago.value;
            const estado = form.elements.estado.value;
            const vendedor = form.elements.vendedor.value;
            const tipoEntrega = form.elements.tipo_entrega.value;
            const direccion = form.elements.direccion.value.trim();
            const observaciones = form.elements.observaciones.value.trim();
            const id = siguienteId();
            const fecha = new Date().toLocaleString('es-CO', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            });

            const badgeEstado = estado === 'Pendiente'
                ? '<span class="badge bg-warning text-dark"><i class="fas fa-clock me-1"></i> Pendiente</span>'
                : '<span class="badge bg-success"><i class="fas fa-circle-check me-1"></i> Completada</span>';

            const datosDetalle =
                ' data-id="' + id + '"'
                + ' data-fecha="' + esc(fecha) + '"'
                + ' data-cliente="' + esc(cliente) + '"'
                + ' data-documento="' + esc(documento) + '"'
                + ' data-telefono="' + esc(telefono) + '"'
                + ' data-email="' + esc(email) + '"'
                + ' data-pago="' + esc(metodoPago) + '"'
                + ' data-vendedor="' + esc(vendedor) + '"'
                + ' data-entrega="' + esc(tipoEntrega) + '"'
                + ' data-direccion="' + esc(direccion) + '"'
                + ' data-observaciones="' + esc(observaciones) + '"'
                + ' data-estado="' + esc(estado) + '"'
                + ' data-subtotal="' + pesos(valor.subtotal) + '"'
                + ' data-descuento="' + pesos(valor.descuento) + '"'
                + ' data-iva="' + pesos(valor.iva) + '"'
                + ' data-total="' + pesos(valor.total) + '"'
                + ' data-items="' + esc(nombreProducto) + ' x' + valor.unidades + '|' + pesos(valor.total) + '"';

            const fila = document.createElement('tr');
            fila.innerHTML =
                '<td class="fw-bold">#' + id + '</td>'
                + '<td class="d-none d-md-table-cell text-muted small text-nowrap">' + esc(fecha) + '</td>'
                + '<td>' + esc(cliente)
                + (documento ? '<small class="d-block text-muted">' + esc(documento) + '</small>' : '')
                + '</td>'
                + '<td class="d-none d-lg-table-cell">' + esc(nombreProducto) + ' x' + valor.unidades + '</td>'
                + '<td class="text-center">' + valor.unidades + '</td>'
                + '<td class="fw-semibold text-nowrap">' + pesos(valor.total) + '</td>'
                + '<td class="js-estado">' + badgeEstado + '</td>'
                + '<td class="text-center table-actions-nowrap">'
                + '  <div class="btn-group btn-group-sm" role="group">'
                + '    <button type="button" class="btn btn-outline-primary" title="Ver detalle"'
                + '            data-bs-toggle="modal" data-bs-target="#modal-detalle"' + datosDetalle + '>'
                + '      <i class="fas fa-eye"></i></button>'
                + '    <button type="button" class="btn btn-outline-success" title="Facturar"'
                + '            data-bs-toggle="modal" data-bs-target="#modal-factura"'
                + '            data-id="' + id + '">'
                + '      <i class="fas fa-file-invoice-dollar"></i></button>'
                + '    <button type="button" class="btn btn-outline-danger" title="Anular"'
                + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar"'
                + '            data-id="' + id + '">'
                + '      <i class="fas fa-ban"></i></button>'
                + '  </div>'
                + '</td>';

            cuerpo.insertBefore(fila, cuerpo.firstChild);

            form.reset();
            form.classList.remove('was-validated');

            actualizarMetricas(1, valor.total);
            actualizarContador();
            UI.alerta('success', 'Venta #' + id + ' por ' + pesos(valor.total) + ' registrada (demo, sin backend).');
        });
    }

    //---------------------------------------------------------//
    // Siguiente numero de venta (#1006 -> #1007)
    //---------------------------------------------------------//
    function siguienteId() {
        const cuerpo = document.getElementById('tbody-ventas');
        let mayor = 1000;

        if (cuerpo) {
            Array.prototype.forEach.call(cuerpo.rows, function (fila) {
                const celda = fila.querySelector('td .fw-bold');
                const numero = soloNumero(celda ? celda.textContent : '');
                if (numero > mayor) mayor = numero;
            });
        }

        return mayor + 1;
    }

    //---------------------------------------------------------//
    // Tarjetas: ventas hoy, ingresos, ticket promedio, mes
    //---------------------------------------------------------//
    function actualizarMetricas(deltaVentas, deltaIngresos) {
        const hoy = document.getElementById('m-ventas-hoy');
        const ingresos = document.getElementById('m-ingresos-hoy');
        const ticket = document.getElementById('m-ticket');
        const mes = document.getElementById('m-ventas-mes');

        const ventasHoy = soloNumero(hoy ? hoy.textContent : '0') + deltaVentas;
        const ingresosHoy = soloNumero(ingresos ? ingresos.textContent : '0') + deltaIngresos;
        const ventasMes = soloNumero(mes ? mes.textContent : '0') + deltaVentas;

        if (hoy) hoy.textContent = ventasHoy;
        if (ingresos) ingresos.textContent = pesos(ingresosHoy);
        if (mes) mes.textContent = ventasMes;
        if (ticket && ventasHoy > 0) ticket.textContent = pesos(Math.round(ingresosHoy / ventasHoy));
    }

    function actualizarContador() {
        const contador = document.getElementById('contador');
        const cuerpo = document.getElementById('tbody-ventas');
        if (contador && cuerpo) {
            contador.textContent = cuerpo.rows.length + ' ventas registradas';
        }
    }

    //---------------------------------------------------------//
    // Buscador del tbody
    //---------------------------------------------------------//
    function conectarBuscador() {
        const form = document.getElementById('form-buscar');
        const input = document.getElementById('input-buscar');
        const cuerpo = document.getElementById('tbody-ventas');
        if (!form || !input || !cuerpo) return;

        function filtrar() {
            const termino = input.value.trim().toLowerCase();
            let visibles = 0;

            Array.prototype.forEach.call(cuerpo.rows, function (fila) {
                const coincide = fila.textContent.toLowerCase().indexOf(termino) >= 0;
                fila.classList.toggle('d-none', !coincide);
                if (coincide) visibles++;
            });

            const contador = document.getElementById('contador');
            if (contador) {
                contador.textContent = termino
                    ? visibles + ' de ' + cuerpo.rows.length + ' ventas'
                    : cuerpo.rows.length + ' ventas registradas';
            }
        }

        input.addEventListener('input', filtrar);
        form.addEventListener('submit', function (e) { e.preventDefault(); filtrar(); });
    }

    //---------------------------------------------------------//
    // Datos de ejemplo para las ventas que ya vienen en el HTML
    //---------------------------------------------------------//
    const DEMO_DETALLES = {
        '1006': { documento: '—', telefono: '—', email: '—', pago: 'Efectivo', vendedor: 'Ana Torres', entrega: 'Mostrador', direccion: '', observaciones: '', subtotal: '$ 57.000', descuento: '$ 0', iva: '$ 0', estado: 'Completada' },
        '1005': { documento: 'CC 52.456.789', telefono: '310 555 2020', email: 'maria.gomez@correo.com', pago: 'Tarjeta débito', vendedor: 'Luis Pérez', entrega: 'Domicilio', direccion: 'Calle 45 #12-30', observaciones: 'Sin salsa', subtotal: '$ 19.000', descuento: '$ 0', iva: '$ 0', estado: 'Completada' },
        '1004': { documento: 'CC 1.020.333.444', telefono: '301 555 3030', email: 'carlos.ramirez@correo.com', pago: 'Nequi / Daviplata', vendedor: 'Sandra Ríos', entrega: 'Domicilio', direccion: 'Cra 8 #22-11', observaciones: 'Llamar al llegar', subtotal: '$ 27.000', descuento: '$ 0', iva: '$ 0', estado: 'Pendiente' },
        '1003': { documento: 'CC 43.222.111', telefono: '315 555 4040', email: 'luisa.fernandez@correo.com', pago: 'Efectivo', vendedor: 'Ana Torres', entrega: 'Mostrador', direccion: '', observaciones: '', subtotal: '$ 31.000', descuento: '$ 0', iva: '$ 0', estado: 'Completada' },
        '1002': { documento: '—', telefono: '—', email: '—', pago: 'Efectivo', vendedor: 'Jorge Medina', entrega: 'Mostrador', direccion: '', observaciones: '', subtotal: '$ 17.000', descuento: '$ 0', iva: '$ 0', estado: 'Anulada' },
        '1001': { documento: 'CC 79.888.777', telefono: '300 555 0101', email: 'pedro.ortiz@correo.com', pago: 'Transferencia', vendedor: 'Luis Pérez', entrega: 'Domicilio', direccion: 'Av. 68 #34-20', observaciones: 'Entregar en portería', subtotal: '$ 33.500', descuento: '$ 0', iva: '$ 0', estado: 'Completada' }
    };

    function enriquecerDemo() {
        const botones = document.querySelectorAll('#tbody-ventas [data-bs-target="#modal-detalle"]');
        Array.prototype.forEach.call(botones, function (boton) {
            if (boton.dataset.estado) return;
            const datos = DEMO_DETALLES[boton.dataset.id] || {};
            Object.keys(datos).forEach(function (clave) {
                if (!boton.dataset[clave]) boton.dataset[clave] = datos[clave];
            });
        });
    }

    //---------------------------------------------------------//
    // Boton "Facturar" en las filas que ya vienen en el HTML
    //---------------------------------------------------------//
    function inyectarBotonesFactura() {
        const filas = document.querySelectorAll('#tbody-ventas tr');
        Array.prototype.forEach.call(filas, function (fila) {
            if (fila.querySelector('[data-bs-target="#modal-factura"]')) return;

            const detalle = fila.querySelector('[data-bs-target="#modal-detalle"]');
            const anular = fila.querySelector('[data-bs-target="#modal-eliminar"]');
            if (!detalle || !anular) return;

            const boton = document.createElement('button');
            boton.type = 'button';
            boton.className = 'btn btn-outline-success';
            boton.title = 'Facturar';
            boton.setAttribute('data-bs-toggle', 'modal');
            boton.setAttribute('data-bs-target', '#modal-factura');
            boton.dataset.id = detalle.dataset.id || anular.dataset.id || '';
            boton.innerHTML = '<i class="fas fa-file-invoice-dollar"></i>';

            anular.parentNode.insertBefore(boton, anular);
        });
    }

    //---------------------------------------------------------//
    // Modal detalle
    //---------------------------------------------------------//
    function conectarDetalle() {
        const modal = document.getElementById('modal-detalle');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const datos = boton.dataset;
            const campos = {
                'detalle-id': '#' + (datos.id || '—'),
                'detalle-fecha': datos.fecha || '—',
                'detalle-estado': datos.estado || '—',
                'detalle-vendedor': datos.vendedor || '—',
                'detalle-cliente': datos.cliente || '—',
                'detalle-documento': datos.documento || '—',
                'detalle-telefono': datos.telefono || '—',
                'detalle-email': datos.email || '—',
                'detalle-pago': datos.pago || '—',
                'detalle-entrega': datos.entrega || '—',
                'detalle-direccion': datos.direccion || '—',
                'detalle-subtotal': datos.subtotal || '—',
                'detalle-descuento': datos.descuento || '—',
                'detalle-iva': datos.iva || '—',
                'detalle-total': datos.total || '—',
                'detalle-observaciones': datos.observaciones || '—'
            };

            Object.keys(campos).forEach(function (id) {
                const campo = document.getElementById(id);
                if (campo) campo.textContent = campos[id];
            });

            const cuerpo = document.getElementById('detalle-items');
            if (!cuerpo) return;

            const items = String(datos.items || '').split(';').filter(Boolean);
            if (!items.length) {
                cuerpo.innerHTML = UI.estadoTabla('Sin productos', 'Venta sin detalle', 'fa-solid fa-receipt');
                return;
            }

            cuerpo.innerHTML = items.map(function (item) {
                const partes = item.split('|');
                return '<tr>'
                    + '<td>' + esc(partes[0]) + '</td>'
                    + '<td class="text-end fw-semibold text-nowrap">' + esc(partes[1] || '$ 0') + '</td>'
                    + '</tr>';
            }).join('');
        });
    }

    //---------------------------------------------------------//
    // Modal factura (demo imprimible)
    //---------------------------------------------------------//
    function conectarFactura() {
        const modal = document.getElementById('modal-factura');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const fila = boton.closest('tr');
            const detalle = fila ? fila.querySelector('[data-bs-target="#modal-detalle"]') : null;
            const datos = detalle ? detalle.dataset : boton.dataset;
            const estado = datos.estado || 'Completada';

            const campos = {
                'factura-numero': 'FAC-' + (datos.id || '—'),
                'factura-fecha': datos.fecha || '—',
                'factura-cliente': datos.cliente || '—',
                'factura-documento': datos.documento || '—',
                'factura-telefono': datos.telefono || '—',
                'factura-email': datos.email || '—',
                'factura-pago': datos.pago || '—',
                'factura-vendedor': datos.vendedor || '—',
                'factura-entrega': datos.entrega || '—',
                'factura-direccion': datos.direccion || '—',
                'factura-subtotal': datos.subtotal || '—',
                'factura-descuento': datos.descuento || '—',
                'factura-iva': datos.iva || '—',
                'factura-total': datos.total || '—'
            };

            Object.keys(campos).forEach(function (id) {
                const campo = document.getElementById(id);
                if (campo) campo.textContent = campos[id];
            });

            const badge = document.getElementById('factura-estado');
            if (badge) {
                badge.textContent = estado;
                badge.className = 'badge ' + (
                    estado === 'Anulada'
                        ? 'bg-danger'
                        : (estado === 'Pendiente' ? 'bg-warning text-dark' : 'bg-success')
                );
            }

            const cuerpo = document.getElementById('factura-items');
            if (!cuerpo) return;

            const items = String(datos.items || '').split(';').filter(Boolean);
            cuerpo.innerHTML = items.length
                ? items.map(function (item) {
                    const partes = item.split('|');
                    return '<tr>'
                        + '<td>' + esc(partes[0]) + '</td>'
                        + '<td class="text-end fw-semibold text-nowrap">' + esc(partes[1] || '$ 0') + '</td>'
                        + '</tr>';
                }).join('')
                : '<tr><td colspan="2" class="text-muted">Sin detalle</td></tr>';
        });

        const imprimir = document.getElementById('btn-imprimir-factura');
        if (imprimir) {
            imprimir.addEventListener('click', function () {
                window.print();
            });
        }

        const enviarDian = document.getElementById('btn-enviar-dian');
        if (enviarDian) {
            enviarDian.addEventListener('click', function () {
                UI.alerta('info', 'Envío a la DIAN: requiere un backend de facturación electrónica. Este botón es solo demostración.');
            });
        }
    }

    //---------------------------------------------------------//
    // Modal anular
    //---------------------------------------------------------//
    function conectarAnular() {
        const modal = document.getElementById('modal-eliminar');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const id = boton.dataset.id || '';
            document.getElementById('venta-a-anular').textContent = '#' + id;
            document.getElementById('form-eliminar').elements.id_venta.value = id;
        });

        const form = document.getElementById('form-eliminar');
        if (!form) return;

        form.addEventListener('submit', function (e) {
            e.preventDefault();

            const id = form.elements.id_venta.value;
            const cuerpo = document.getElementById('tbody-ventas');
            let anulada = false;

            if (cuerpo) {
                Array.prototype.forEach.call(cuerpo.rows, function (fila) {
                    const celda = fila.querySelector('td .fw-bold');
                    if (!celda || celda.textContent.trim() !== '#' + id) return;

                    const celdaEstado = fila.cells[6];
                    if (celdaEstado) {
                        celdaEstado.innerHTML = '<span class="badge bg-danger">'
                            + '<i class="fas fa-circle-xmark me-1"></i> Anulada</span>';
                    }

                    const botonAnular = fila.querySelector('[data-bs-target="#modal-eliminar"]');
                    if (botonAnular) botonAnular.remove();

                    anulada = true;
                });
            }

            const instancia = bootstrap.Modal.getInstance(modal);
            if (instancia) instancia.hide();

            if (anulada) {
                UI.alerta('warning', 'Venta #' + id + ' anulada (demo, sin backend).');
            } else {
                UI.alerta('danger', 'No se encontró la venta #' + id + '.');
            }
        });
    }

    //---------------------------------------------------------//
    Layout.ready.then(function () {
        calcularTotal();
        enriquecerDemo();
        inyectarBotonesFactura();
        conectarFormulario();
        conectarBuscador();
        conectarDetalle();
        conectarFactura();
        conectarAnular();
        actualizarContador();
    });

})();
