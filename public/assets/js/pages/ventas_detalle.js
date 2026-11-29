(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');

    let venta = null;
    let cajas = [];
    let idVenta = null;
    let urlFactura = null;

    function $(id) { return document.getElementById(id); }

    function aviso(tipo, mensaje, detalle) {
        UI.alerta(tipo, mensaje, detalle || null);
    }

    function pesos(valor) {
        return '$ ' + nf.format(Number(valor) || 0);
    }

    function textoPago(forma) {
        const valor = String(forma || '').replace(/_/g, ' ').toLowerCase();
        return valor.replace(/\b\w/g, function (letra) { return letra.toUpperCase(); }) || '—';
    }

    function nombreCaja() {
        if (!venta || !venta.id_caja) return '—';

        const caja = cajas.find(function (fila) {
            return String(fila.id_caja) === String(venta.id_caja);
        });

        return caja ? caja.nombre : ('#' + venta.id_caja);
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

    function poner(id, valor) {
        const campo = $(id);
        if (campo) campo.textContent = valor || '—';
    }

    function urlComprobante() {
        return venta && venta.comprobante_url ? String(venta.comprobante_url) : '';
    }

    function extensionComprobante(url) {
        const limpio = String(url || '').split(/[?#]/)[0];
        const nombre = limpio.substring(limpio.lastIndexOf('/') + 1);
        const punto = nombre.lastIndexOf('.');
        return punto < 0 ? '' : nombre.substring(punto + 1).toLowerCase();
    }

    function esImagenComprobante(url) {
        return ['png', 'jpg', 'jpeg', 'webp'].indexOf(extensionComprobante(url)) >= 0;
    }

    function renderComprobante() {
        const destino = $('detalle-comprobante-actual');
        if (!destino) return;

        destino.innerHTML = '';

        const url = urlComprobante();
        if (!url) {
            destino.innerHTML = '<div class="alert alert-light border mb-0 small">Sin comprobante cargado.</div>';
            return;
        }

        const esImagen = esImagenComprobante(url);

        if (esImagen) {
            const miniatura = document.createElement('img');
            miniatura.src = url;
            miniatura.alt = 'Comprobante de pago';
            miniatura.className = 'comprobante-miniatura';
            miniatura.loading = 'lazy';
            miniatura.addEventListener('click', verComprobante);
            destino.appendChild(miniatura);
        }

        const botonVer = document.createElement('button');
        botonVer.type = 'button';
        botonVer.className = 'btn btn-sm btn-outline-primary w-100' + (esImagen ? ' mt-2' : '');
        botonVer.innerHTML = esImagen
            ? '<i class="fa-solid fa-image me-2"></i> Ver imagen del comprobante'
            : '<i class="fa-solid fa-file-pdf me-2"></i> Ver comprobante PDF';
        botonVer.addEventListener('click', verComprobante);
        destino.appendChild(botonVer);

        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.target = '_blank';
        enlace.rel = 'noopener';
        enlace.className = 'btn btn-sm btn-light border w-100 mt-2';
        enlace.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square me-2"></i> Abrir en pestaña';
        destino.appendChild(enlace);
    }

    function verComprobante() {
        const url = urlComprobante();
        if (!url) {
            aviso('warning', 'Esta venta no tiene comprobante cargado.');
            return;
        }

        const esImagen = esImagenComprobante(url);
        const imagen = $('visor-comprobante-imagen');
        const marco = $('visor-comprobante-pdf');

        if (imagen) {
            imagen.classList.toggle('d-none', !esImagen);
            if (esImagen) imagen.src = url;
            else imagen.removeAttribute('src');
        }

        if (marco) {
            marco.classList.toggle('d-none', esImagen);
            marco.src = esImagen ? 'about:blank' : url;
        }

        const icono = $('modal-comprobante-icono');
        if (icono) icono.className = 'fa-solid ' + (esImagen ? 'fa-image' : 'fa-file-pdf') + ' me-2';

        const numero = $('modal-comprobante-numero');
        if (numero) numero.textContent = venta.numero_pedido || ('#' + venta.id_venta);

        const modal = $('modal-comprobante');
        if (modal && window.bootstrap) {
            bootstrap.Modal.getOrCreateInstance(modal).show();
        }
    }

    function abrirComprobante() {
        const url = urlComprobante();
        if (!url) {
            aviso('warning', 'Esta venta no tiene comprobante cargado.');
            return;
        }
        window.open(url, '_blank', 'noopener');
    }

    function totalPagado() {
        const pagos = Array.isArray(venta && venta.pagos) ? venta.pagos : [];
        return pagos.reduce(function (suma, pago) {
            return String(pago.estado || '').toUpperCase() === 'CONFIRMADO'
                ? suma + (Number(pago.valor) || 0)
                : suma;
        }, 0);
    }

    function actualizarBotonesEstado() {
        const estado = String((venta && venta.estado_pedido) || 'PENDIENTE').toUpperCase();
        const puedeEditar = window.Layout && Layout.tienePermiso('ventas', 'update');
        const botonPagar = $('btn-marcar-pagada');
        const botonReabrir = $('btn-reabrir-venta');
        const ayuda = $('detalle-estado-ayuda');

        if (botonPagar) botonPagar.classList.toggle('d-none', !puedeEditar || estado !== 'CONFIRMADO');
        if (botonReabrir) botonReabrir.classList.toggle('d-none', !puedeEditar || estado !== 'ENTREGADO');

        if (ayuda) {
            if (estado === 'CONFIRMADO') {
                ayuda.textContent = 'Abonos registrados: ' + pesos(totalPagado()) + ' de ' + pesos(venta && venta.total);
            } else if (estado === 'CANCELADO') {
                ayuda.textContent = 'Esta venta fue anulada y no se puede reabrir.';
            } else {
                ayuda.textContent = '';
            }
        }
    }

    async function ejecutarAccion(accion, boton, mensaje, tituloError) {
        if (!boton) return;

        const htmlOriginal = boton.innerHTML;
        boton.disabled = true;
        boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></i>Procesando…';

        try {
            const respuesta = await API.post('/api/ventas', {
                action: accion,
                id_venta: idVenta
            });
            aviso('success', respuesta.message || mensaje);
            await cargar();
        } catch (error) {
            aviso('danger', tituloError, error.message);
            boton.disabled = false;
            boton.innerHTML = htmlOriginal;
        }
    }

    function render() {
        if (!venta) return;

        const numero = venta.numero_pedido || ('Venta #' + venta.id_venta);
        const cliente = venta.cliente || {};
        const negocio = venta.negocio || {};
        const estado = estadoInfo(venta.estado_pedido);
        const pagos = Array.isArray(venta.pagos) ? venta.pagos : [];

        poner('detalle-numero', numero);
        poner('detalle-fecha', venta.fecha_venta ? UI.fecha(venta.fecha_venta) : '—');
        poner('detalle-cliente', cliente.nombre_cliente || 'Consumidor final');
        poner('detalle-documento', cliente.numero_documento || '—');
        poner('detalle-caja', nombreCaja());
        poner('detalle-pago', textoPago(venta.forma_pago));
        poner('detalle-servicio', textoPago(venta.tipo_servicio));
        poner('detalle-vendedor', (venta.cajero && venta.cajero.nombre) || '—');
        poner('detalle-subtotal', pesos(venta.subtotal));
        poner('detalle-descuento', pesos(venta.descuento));
        poner('detalle-impuesto', pesos(venta.impuesto));
        poner('detalle-total', pesos(venta.total));

        const badge = $('detalle-estado');
        if (badge) {
            badge.textContent = estado.texto;
            badge.className = 'badge ventas-badge ' + estado.clase;
        }

        actualizarBotonesEstado();

        const observaciones = $('detalle-observaciones');
        const observacionesWrap = $('detalle-observaciones-wrap');
        if (observaciones && observacionesWrap) {
            observacionesWrap.classList.toggle('d-none', !venta.observaciones);
            observaciones.textContent = venta.observaciones || '';
        }

        const cuerpoItems = $('detalle-items');
        if (cuerpoItems) {
            const items = Array.isArray(venta.items) ? venta.items : [];
            cuerpoItems.innerHTML = items.length
                ? items.map(function (linea) {
                    return '<tr>'
                        + '<td>' + esc(linea.nombre || 'Producto')
                        + (linea.observaciones ? '<div class="small text-muted">' + esc(linea.observaciones) + '</div>' : '')
                        + '</td>'
                        + '<td class="text-center">' + Number(linea.cantidad || 0) + '</td>'
                        + '<td class="text-end">' + pesos(linea.precio_unitario) + '</td>'
                        + '<td class="text-end">' + pesos(linea.descuento) + '</td>'
                        + '<td class="text-end fw-semibold">' + pesos(linea.total) + '</td>'
                        + '</tr>';
                }).join('')
                : '<tr><td colspan="5" class="text-center text-muted py-3">Sin detalle</td></tr>';
        }

        const cuerpoPagos = $('detalle-pagos');
        if (cuerpoPagos) {
            cuerpoPagos.innerHTML = pagos.length
                ? pagos.map(function (pago) {
                    return '<div class="d-flex justify-content-between border-bottom py-1">'
                        + '<span>' + esc(textoPago(pago.forma_pago)) + '</span>'
                        + '<span class="fw-semibold">' + pesos(pago.valor) + '</span>'
                        + '</div>'
                        + (pago.referencia ? '<div class="text-muted small">Ref. ' + esc(pago.referencia) + '</div>' : '');
                }).join('')
                : '<div class="text-muted">Sin pagos registrados.</div>';
        }

        const form = $('form-comprobante');
        if (form) form.elements.id_venta.value = idVenta;

        venta.negocio = negocio;
        renderComprobante();
    }

    async function cargar() {
        const parametros = new URLSearchParams(window.location.search);
        idVenta = parametros.get('id') || parametros.get('id_venta');

        if (!idVenta) {
            aviso('danger', 'No se indico la venta a consultar.');
            return;
        }

        try {
            const resultados = await Promise.all([
                API.get('/api/ventas', { query: { action: 'ticket', id_venta: idVenta } }),
                API.get('/api/caja').catch(function () { return { data: [] }; })
            ]);

            venta = resultados[0].data;
            cajas = Array.isArray(resultados[1].data) ? resultados[1].data : [];
            render();
        } catch (error) {
            aviso('danger', 'No se pudo cargar el detalle de la venta', error.message);
        }
    }

    function validarArchivo(archivo) {
        if (!archivo) return 'Selecciona un archivo.';

        const extension = archivo.name.toLowerCase().split('.').pop();
        const permitidos = ['pdf', 'png', 'jpg', 'jpeg', 'webp'];

        if (permitidos.indexOf(extension) < 0) {
            return 'El comprobante debe ser PDF, PNG, JPG o WEBP.';
        }

        if (archivo.size > 10 * 1024 * 1024) {
            return 'El comprobante no puede superar los 10 MB.';
        }

        return null;
    }

    async function cargarLogo() {
        try {
            const respuesta = await fetch('../assets/img/logo.png');
            if (!respuesta.ok) return null;

            const blob = await respuesta.blob();
            const dataUrl = await new Promise(function (resolver) {
                const lector = new FileReader();
                lector.onload = function () { resolver(lector.result); };
                lector.onerror = function () { resolver(null); };
                lector.readAsDataURL(blob);
            });

            if (!dataUrl) return null;

            const imagen = new Image();
            imagen.src = dataUrl;

            if (imagen.decode) {
                await imagen.decode();
            } else {
                await new Promise(function (resolver) {
                    imagen.onload = resolver;
                    imagen.onerror = resolver;
                });
            }

            return {
                data: dataUrl,
                formato: dataUrl.indexOf('data:image/jpeg') === 0 ? 'JPEG' : 'PNG',
                ancho: imagen.naturalWidth || 240,
                alto: imagen.naturalHeight || 80
            };
        } catch (error) {
            return null;
        }
    }

    function valor(texto, limite) {
        const cadena = String(texto === null || texto === undefined || texto === '' ? '—' : texto);
        return limite ? cadena.slice(0, limite) : cadena;
    }

    function dibujarTarjeta(doc, x, y, ancho, alto, titulo, lineas) {
        doc.setFillColor(246, 249, 253);
        doc.setDrawColor(226, 234, 246);
        doc.roundedRect(x, y, ancho, alto, 3, 3, 'FD');
        doc.setFillColor(11, 61, 145);
        doc.rect(x, y, ancho, 0.8, 'F');
        doc.setTextColor(11, 61, 145);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(titulo, x + 4, y + 6);
        doc.setTextColor(55, 70, 95);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        lineas.forEach(function (linea, indice) {
            doc.text(linea, x + 4, y + 12 + indice * 5);
        });
    }

    function cabeceraTabla(doc, y) {
        doc.setFillColor(11, 61, 145);
        doc.roundedRect(14, y, 182, 8, 2, 2, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text('PRODUCTO', 17, y + 5.3);
        doc.text('CANT.', 114, y + 5.3, { align: 'right' });
        doc.text('PRECIO', 143, y + 5.3, { align: 'right' });
        doc.text('DESC.', 164, y + 5.3, { align: 'right' });
        doc.text('TOTAL', 193, y + 5.3, { align: 'right' });
        return y + 8;
    }

    function piePagina(doc) {
        const total = doc.getNumberOfPages();

        for (let pagina = 1; pagina <= total; pagina++) {
            doc.setPage(pagina);
            doc.setDrawColor(226, 232, 240);
            doc.line(14, 279, 196, 279);
            doc.setTextColor(110, 125, 145);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.text('Noventra · Voucher interno · No reemplaza factura electronica', 14, 284);
            doc.text('Página ' + pagina + ' de ' + total, 196, 284, { align: 'right' });
        }
    }

// =====================================================================
// REEMPLAZAR en tu archivo: dibujarVoucher(...) y generarDocumento(...)
// Todo lo demas queda exactamente igual.
// =====================================================================

    // Patrones Code 39 (n = angosto, w = ancho). Barra/espacio alternados, empieza en barra.
    const CODE39 = {
        '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
        '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
        'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
        'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
        'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
        'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
        'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
        'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn'
    };

    function dibujarCodigoBarras(doc, texto, centroX, y, alto, anchoMax) {
        const limpio = String(texto || '').toUpperCase().replace(/[^0-9A-Z\-. ]/g, '');
        if (!limpio) return y;

        const codigo = '*' + limpio + '*';
        const RATIO = 2.5;
        const modulosPorCaracter = 6 + 3 * RATIO + 1;
        const modulo = Math.min(0.5, anchoMax / (modulosPorCaracter * codigo.length));
        const anchoTotal = modulosPorCaracter * codigo.length * modulo - modulo;

        let x = centroX - anchoTotal / 2;
        doc.setFillColor(74, 74, 74);

        codigo.split('').forEach(function (caracter) {
            const patron = CODE39[caracter];
            for (let i = 0; i < 9; i++) {
                const ancho = (patron.charAt(i) === 'w' ? RATIO : 1) * modulo;
                if (i % 2 === 0) doc.rect(x, y, ancho, alto, 'F');
                x += ancho;
            }
            x += modulo;
        });

        return y + alto;
    }

    function dibujarVoucher(doc, logo) {
        const negocio = venta.negocio || {};
        const cliente = venta.cliente || {};
        const numero = venta.numero_pedido || ('Venta #' + venta.id_venta);
        const estado = estadoInfo(venta.estado_pedido);

        const ANCHO = 80;
        const MARGEN = 6;
        const CW = ANCHO - MARGEN * 2;
        const CENTRO = ANCHO / 2;
        const DERECHA = ANCHO - MARGEN;
        let y = 12;

        function color(r, g, b) { doc.setTextColor(r, g, b); }

        function centrar(texto, tam, estilo, salto) {
            doc.setFont('helvetica', estilo);
            doc.setFontSize(tam);
            doc.splitTextToSize(String(texto), CW).forEach(function (linea) {
                doc.text(linea, CENTRO, y, { align: 'center' });
                y += salto;
            });
        }

        function estrellas() {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            color(74, 74, 74);
            let cadena = '*';
            while (doc.getTextWidth(cadena + ' *') <= CW) cadena += ' *';
            y += 1;
            doc.text(cadena, CENTRO, y, { align: 'center' });
            y += 5;
        }

        function fila(izquierda, derecha, tam, estilo, salto) {
            doc.setFont('helvetica', estilo);
            doc.setFontSize(tam);
            const anchoDerecha = doc.getTextWidth(derecha);
            const partes = doc.splitTextToSize(String(izquierda), CW - anchoDerecha - 3);
            doc.text(partes[0], MARGEN, y);
            doc.text(derecha, DERECHA, y, { align: 'right' });
            for (let i = 1; i < partes.length; i++) {
                y += salto;
                doc.text(partes[i], MARGEN, y);
            }
            y += salto;
        }

        function detalle(texto) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            color(120, 120, 120);
            doc.splitTextToSize(String(texto), CW).forEach(function (linea) {
                doc.text(linea, MARGEN, y);
                y += 3.5;
            });
            color(74, 74, 74);
        }

        // ---- Encabezado ----
        color(74, 74, 74);
        centrar(String(negocio.nombre || 'Noventra').toUpperCase(), 14, 'bold', 6);
        color(90, 90, 90);
        if (negocio.direccion) centrar('Dirección: ' + negocio.direccion, 8, 'normal', 4);
        if (negocio.nit) centrar('NIT: ' + negocio.nit, 8, 'normal', 4);
        if (negocio.telefono) centrar('Telp. ' + negocio.telefono, 8, 'normal', 4);

        estrellas();
        color(74, 74, 74);
        centrar('VOUCHER DE VENTA', 11, 'normal', 5);
        estrellas();

        // ---- Datos de la venta ----
        color(90, 90, 90);
        fila('Pedido', valor(numero, 24), 8, 'normal', 4);
        fila('Fecha', valor(venta.fecha_venta ? UI.fecha(venta.fecha_venta) : '—', 26), 8, 'normal', 4);
        fila('Cliente', valor(cliente.nombre_cliente || 'Consumidor final', 26), 8, 'normal', 4);
        if (cliente.numero_documento) fila('Documento', valor(cliente.numero_documento, 24), 8, 'normal', 4);
        fila('Caja', valor(nombreCaja(), 24), 8, 'normal', 4);
        fila('Vendedor', valor((venta.cajero && venta.cajero.nombre) || '—', 24), 8, 'normal', 4);
        y += 1;

        // ---- Items ----
        color(74, 74, 74);
        fila('Descripción', 'Precio', 9, 'bold', 5);
        y += 0.5;

        const items = Array.isArray(venta.items) ? venta.items : [];
        items.forEach(function (linea) {
            color(74, 74, 74);
            fila(linea.nombre || 'Producto', pesos(linea.total), 8.5, 'normal', 4.2);
            let texto = (Number(linea.cantidad) || 0) + ' x ' + pesos(linea.precio_unitario);
            if (Number(linea.descuento) > 0) texto += '   Desc. -' + pesos(linea.descuento);
            detalle(texto);
            if (linea.observaciones) detalle(linea.observaciones);
            y += 1.5;
        });

        estrellas();

        // ---- Totales ----
        const baseImponible = Math.max(0, Number(venta.subtotal || 0) - Number(venta.descuento || 0));
        const porcentajeImpuesto = baseImponible > 0
            ? Math.round((Number(venta.impuesto || 0) / baseImponible) * 100)
            : 0;
        const etiquetaImpuesto = porcentajeImpuesto > 0 ? 'IVA (' + porcentajeImpuesto + '%)' : 'IVA';

        color(90, 90, 90);
        fila('Subtotal', pesos(venta.subtotal), 8.5, 'normal', 4.2);
        fila('Descuento', pesos(venta.descuento), 8.5, 'normal', 4.2);
        fila(etiquetaImpuesto, pesos(venta.impuesto), 8.5, 'normal', 4.2);
        y += 2;
        color(74, 74, 74);
        fila('Total', pesos(venta.total), 15, 'bold', 7);
        y += 0.5;
        color(90, 90, 90);
        fila('Abonos', pesos(totalPagado()), 8.5, 'normal', 4.2);

        estrellas();

        // ---- Pago ----
        color(90, 90, 90);
        fila('Forma de pago', valor(textoPago(venta.forma_pago), 22), 8.5, 'normal', 4.5);
        fila('Servicio', valor(textoPago(venta.tipo_servicio), 22), 8.5, 'normal', 4.5);
        fila('Estado', estado.texto, 8.5, 'normal', 4.5);
        fila('Comprobante', venta.comprobante_url ? 'Adjunto' : 'No adjunto', 8.5, 'normal', 4.5);

        if (venta.observaciones) {
            y += 1;
            detalle('Observaciones: ' + venta.observaciones);
        }

        estrellas();

        // ---- Cierre ----
        y += 2;
        color(74, 74, 74);
        centrar('¡GRACIAS!', 11, 'bold', 6);
        y += 3;
        y = dibujarCodigoBarras(doc, numero, CENTRO, y, 14, CW - 8);
        y += 4;
        color(110, 110, 110);
        centrar('Voucher interno · No reemplaza factura electrónica', 6.5, 'normal', 3.5);

        return y;
    }

    function nombreArchivo() {
        const nombre = String(venta.numero_pedido || ('venta_' + idVenta))
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9_-]+/g, '_');
        return 'Voucher_' + nombre + '.pdf';
    }

    async function generarDocumento() {
        const jsPDF = window.jspdf && window.jspdf.jsPDF;
        if (!jsPDF) throw new Error('La libreria PDF no esta disponible.');

        const logo = await cargarLogo();

        // Primera pasada: medir el alto real del ticket en una hoja alta
        const medida = new jsPDF({ unit: 'mm', format: [80, 5000] });
        const alto = dibujarVoucher(medida, logo);

        // Segunda pasada: hoja del tamano exacto
        const doc = new jsPDF({ unit: 'mm', format: [80, Math.max(100, alto + 8)] });
        dibujarVoucher(doc, logo);
        return doc;
    }

    async function descargarPdf() {
        if (!venta) {
            aviso('warning', 'Carga el detalle de la venta antes de generar el PDF.');
            return;
        }

        const botones = [$('btn-descargar-pdf'), $('btn-descargar-pdf-modal')].filter(Boolean);
        const originales = botones.map(function (boton) { return { boton: boton, html: boton.innerHTML }; });
        botones.forEach(function (boton) {
            boton.disabled = true;
            boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Generando…';
        });

        try {
            const doc = await generarDocumento();
            doc.save(nombreArchivo());
        } catch (error) {
            aviso('danger', 'No se pudo generar el voucher PDF', error.message);
        } finally {
            originales.forEach(function (estado) {
                estado.boton.disabled = false;
                estado.boton.innerHTML = estado.html;
            });
        }
    }

    async function verPdf() {
        if (!venta) {
            aviso('warning', 'Carga el detalle de la venta antes de ver el voucher.');
            return;
        }

        const boton = $('btn-ver-pdf');
        const htmlOriginal = boton ? boton.innerHTML : '';
        if (boton) {
            boton.disabled = true;
            boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Preparando…';
        }

        try {
            const doc = await generarDocumento();
            const blob = doc.output('blob');

            if (urlFactura) URL.revokeObjectURL(urlFactura);
            urlFactura = URL.createObjectURL(blob);

            const visor = $('visor-factura-pdf');
            if (visor) visor.src = urlFactura;

            const numero = $('modal-factura-numero');
            if (numero) numero.textContent = venta.numero_pedido || ('#' + venta.id_venta);

            const modal = $('modal-factura');
            if (modal && window.bootstrap) {
                bootstrap.Modal.getOrCreateInstance(modal).show();
            }
        } catch (error) {
            aviso('danger', 'No se pudo mostrar el voucher PDF', error.message);
        } finally {
            if (boton) {
                boton.disabled = false;
                boton.innerHTML = htmlOriginal;
            }
        }
    }

    function abrirPdf() {
        if (!urlFactura) {
            aviso('warning', 'Primero abre la vista previa del voucher.');
            return;
        }
        window.open(urlFactura, '_blank', 'noopener');
    }

    function conectar() {
        const botonPdf = $('btn-descargar-pdf');
        if (botonPdf) botonPdf.addEventListener('click', descargarPdf);

        const botonVerPdf = $('btn-ver-pdf');
        if (botonVerPdf) botonVerPdf.addEventListener('click', verPdf);

        const botonPdfModal = $('btn-descargar-pdf-modal');
        if (botonPdfModal) botonPdfModal.addEventListener('click', descargarPdf);

        const botonAbrirPdf = $('btn-abrir-pdf');
        if (botonAbrirPdf) botonAbrirPdf.addEventListener('click', abrirPdf);

        const modalFactura = $('modal-factura');
        if (modalFactura) {
            modalFactura.addEventListener('hidden.bs.modal', function () {
                if (urlFactura) URL.revokeObjectURL(urlFactura);
                urlFactura = null;
                const visor = $('visor-factura-pdf');
                if (visor) visor.src = 'about:blank';
            });
        }

        const botonPagar = $('btn-marcar-pagada');
        if (botonPagar) {
            botonPagar.addEventListener('click', function () {
                ejecutarAccion('marcar_pagada', botonPagar, 'Venta marcada como pagada', 'No se pudo marcar la venta como pagada');
            });
        }

        const botonReabrir = $('btn-reabrir-venta');
        if (botonReabrir) {
            botonReabrir.addEventListener('click', function () {
                ejecutarAccion('reabrir', botonReabrir, 'Venta reabierta correctamente', 'No se pudo reabrir la venta');
            });
        }

        const botonAbrirComprobante = $('btn-abrir-comprobante');
        if (botonAbrirComprobante) botonAbrirComprobante.addEventListener('click', abrirComprobante);

        const modalComprobante = $('modal-comprobante');
        if (modalComprobante) {
            modalComprobante.addEventListener('hidden.bs.modal', function () {
                const imagen = $('visor-comprobante-imagen');
                if (imagen) imagen.removeAttribute('src');
                const marco = $('visor-comprobante-pdf');
                if (marco) marco.src = 'about:blank';
            });
        }

        const form = $('form-comprobante');
        if (!form) return;

        form.addEventListener('submit', async function (evento) {
            evento.preventDefault();

            const archivo = form.elements.archivo_comprobante.files.length
                ? form.elements.archivo_comprobante.files[0]
                : null;
            const error = validarArchivo(archivo);

            if (error) {
                aviso('warning', error);
                return;
            }

            const boton = form.querySelector('[type="submit"]');
            const htmlOriginal = boton ? boton.innerHTML : '';
            if (boton) boton.disabled = true;

            try {
                const formData = new FormData();
                formData.append('action', 'subir_comprobante');
                formData.append('id_venta', idVenta);
                formData.append('archivo_comprobante', archivo);

                const respuesta = await API.post('/api/ventas', formData);
                venta.comprobante_url = respuesta.data.comprobante_url;
                renderComprobante();
                aviso('success', respuesta.message || 'Comprobante cargado correctamente');
            } catch (error) {
                aviso('danger', 'No se pudo cargar el comprobante', error.message);
            } finally {
                if (boton) {
                    boton.disabled = false;
                    boton.innerHTML = htmlOriginal;
                }
            }
        });
    }

    Layout.ready.then(async function () {
        conectar();
        await cargar();

        if (new URLSearchParams(window.location.search).get('ver') === 'voucher') {
            await verPdf();
        }
    });
})();
