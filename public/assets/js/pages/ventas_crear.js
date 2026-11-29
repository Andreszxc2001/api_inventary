(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');

    let items = [];
    let resultadosCliente = [];
    let resultadosProducto = [];
    let resultadosCaja = [];
    let productoSeleccionado = null;
    let contadorCliente = 0;
    let contadorProducto = 0;
    let contadorCaja = 0;
    let temporizadorCliente = null;
    let temporizadorProducto = null;
    let temporizadorCaja = null;

    function $(id) { return document.getElementById(id); }

    function aviso(tipo, mensaje, detalle) {
        UI.alerta(tipo, mensaje, detalle || null);
    }

    function pesos(valor) {
        return '$ ' + nf.format(Number(valor) || 0);
    }

    function ocultarResultadosCliente() {
        const contenedor = $('venta-cliente-resultados');
        if (!contenedor) return;

        contenedor.classList.add('d-none');
        contenedor.innerHTML = '';
    }

    function mostrarMensajeCliente(mensaje) {
        const contenedor = $('venta-cliente-resultados');
        if (!contenedor) return;

        contenedor.innerHTML = '<div class="list-group-item small text-muted">' + esc(mensaje) + '</div>';
        contenedor.classList.remove('d-none');
    }

    function seleccionarCliente(cliente) {
        if (!cliente) return;

        const buscador = $('venta-cliente-buscar');
        const seleccionado = $('venta-cliente-seleccionado');

        $('venta-cliente').value = cliente.id_cliente;
        buscador.value = cliente.nombre_cliente || '';
        buscador.setCustomValidity('');

        if (seleccionado) {
            const documento = cliente.numero_documento ? ' · ' + cliente.numero_documento : '';
            seleccionado.textContent = 'Seleccionado: ' + (cliente.nombre_cliente || ('#' + cliente.id_cliente)) + documento;
        }

        resultadosCliente = [];
        ocultarResultadosCliente();
    }

    function renderResultadosCliente(filas) {
        const contenedor = $('venta-cliente-resultados');
        if (!contenedor) return;

        resultadosCliente = filas;

        if (!filas.length) {
            mostrarMensajeCliente('No se encontraron clientes con ese texto.');
            return;
        }

        contenedor.innerHTML = filas.map(function (cliente, indice) {
            const documento = cliente.numero_documento ? ' · ' + cliente.numero_documento : '';
            const telefono = cliente.telefono ? ' · ' + cliente.telefono : '';

            return '<button type="button" class="list-group-item list-group-item-action" data-cliente="' + indice + '">'
                + '<span class="fw-semibold">' + esc(cliente.nombre_cliente || ('#' + cliente.id_cliente)) + '</span>'
                + '<span class="d-block small text-muted">' + esc(documento + telefono || 'Sin documento ni teléfono') + '</span>'
                + '</button>';
        }).join('');

        contenedor.classList.remove('d-none');
    }

    async function buscarClientes(termino) {
        const solicitud = ++contadorCliente;

        mostrarMensajeCliente('Buscando clientes...');

        try {
            const respuesta = await API.get('/api/clientes', {
                query: { action: 'buscar', termino: termino }
            });

            if (solicitud !== contadorCliente) return;

            renderResultadosCliente(Array.isArray(respuesta.data) ? respuesta.data : []);
        } catch (error) {
            if (solicitud !== contadorCliente) return;
            mostrarMensajeCliente('No se pudo buscar clientes: ' + error.message);
        }
    }

    function conectarBuscadorCliente() {
        const buscador = $('venta-cliente-buscar');
        const contenedor = $('venta-cliente-resultados');
        if (!buscador || !contenedor) return;

        buscador.addEventListener('input', function () {
            const termino = buscador.value.trim();

            $('venta-cliente').value = '';
            buscador.setCustomValidity('');

            const seleccionado = $('venta-cliente-seleccionado');
            if (seleccionado) seleccionado.textContent = 'Busca y selecciona un cliente.';

            window.clearTimeout(temporizadorCliente);
            contadorCliente++;

            if (termino.length < 2) {
                resultadosCliente = [];
                ocultarResultadosCliente();
                return;
            }

            temporizadorCliente = window.setTimeout(function () {
                buscarClientes(termino);
            }, 250);
        });

        buscador.addEventListener('focus', function () {
            const termino = buscador.value.trim();
            if (termino.length >= 2 && !resultadosCliente.length) {
                buscarClientes(termino);
            }
        });

        buscador.addEventListener('keydown', function (evento) {
            if (evento.key === 'Escape') {
                ocultarResultadosCliente();
                return;
            }

            if (evento.key === 'Enter' && resultadosCliente.length && !contenedor.classList.contains('d-none')) {
                evento.preventDefault();
                seleccionarCliente(resultadosCliente[0]);
            }
        });

        contenedor.addEventListener('click', function (evento) {
            const boton = evento.target.closest ? evento.target.closest('[data-cliente]') : null;
            if (!boton) return;

            seleccionarCliente(resultadosCliente[Number(boton.dataset.cliente)]);
        });

        document.addEventListener('click', function (evento) {
            if (!evento.target.closest || !evento.target.closest('.cliente-busqueda')) {
                ocultarResultadosCliente();
            }
        });
    }

    function ocultarResultadosProducto() {
        const contenedor = $('venta-producto-resultados');
        if (!contenedor) return;

        contenedor.classList.add('d-none');
        contenedor.innerHTML = '';
    }

    function mostrarMensajeProducto(mensaje) {
        const contenedor = $('venta-producto-resultados');
        if (!contenedor) return;

        contenedor.innerHTML = '<div class="list-group-item small text-muted">' + esc(mensaje) + '</div>';
        contenedor.classList.remove('d-none');
    }

    function seleccionarProducto(producto) {
        if (!producto) return;

        const buscador = $('venta-producto-buscar');
        const seleccionado = $('venta-producto-seleccionado');

        productoSeleccionado = producto;
        $('venta-producto').value = producto.id_producto;
        buscador.value = producto.nombre_producto || '';

        if (seleccionado) {
            seleccionado.textContent = 'Seleccionado: ' + (producto.nombre_producto || ('#' + producto.id_producto))
                + ' · ' + pesos(producto.precio_venta);
        }

        resultadosProducto = [];
        ocultarResultadosProducto();
    }

    function renderResultadosProducto(filas) {
        const contenedor = $('venta-producto-resultados');
        if (!contenedor) return;

        resultadosProducto = filas;

        if (!filas.length) {
            mostrarMensajeProducto('No se encontraron productos con ese texto.');
            return;
        }

        contenedor.innerHTML = filas.map(function (producto, indice) {
            const sku = producto.sku ? ' · ' + producto.sku : '';
            const detalle = producto.agotado
                ? '<span class="badge bg-danger">Agotado</span>'
                : '<span class="fw-semibold">' + pesos(producto.precio_venta) + '</span>';

            return '<button type="button" class="list-group-item list-group-item-action" data-producto="' + indice + '">'
                + '<span class="fw-semibold">' + esc(producto.nombre_producto || ('#' + producto.id_producto)) + '</span>' + esc(sku)
                + '<span class="d-block small text-muted">' + detalle + '</span>'
                + '</button>';
        }).join('');

        contenedor.classList.remove('d-none');
    }

    async function buscarProductos(termino) {
        const solicitud = ++contadorProducto;

        mostrarMensajeProducto('Buscando productos...');

        try {
            const respuesta = await API.get('/api/ventas', {
                query: {
                    action: 'buscar_productos',
                    termino: termino,
                    limite: 20
                }
            });

            if (solicitud !== contadorProducto) return;

            const filas = respuesta.data && Array.isArray(respuesta.data.items)
                ? respuesta.data.items
                : [];

            renderResultadosProducto(filas);
        } catch (error) {
            if (solicitud !== contadorProducto) return;
            mostrarMensajeProducto('No se pudo buscar productos: ' + error.message);
        }
    }

    function conectarBuscadorProducto() {
        const buscador = $('venta-producto-buscar');
        const contenedor = $('venta-producto-resultados');
        if (!buscador || !contenedor) return;

        buscador.addEventListener('input', function () {
            const termino = buscador.value.trim();

            productoSeleccionado = null;
            $('venta-producto').value = '';

            const seleccionado = $('venta-producto-seleccionado');
            if (seleccionado) seleccionado.textContent = 'Busca y selecciona un producto.';

            window.clearTimeout(temporizadorProducto);
            contadorProducto++;

            if (termino.length < 2) {
                resultadosProducto = [];
                ocultarResultadosProducto();
                return;
            }

            temporizadorProducto = window.setTimeout(function () {
                buscarProductos(termino);
            }, 250);
        });

        buscador.addEventListener('focus', function () {
            const termino = buscador.value.trim();
            if (termino.length >= 2 && !resultadosProducto.length) {
                buscarProductos(termino);
            }
        });

        buscador.addEventListener('keydown', function (evento) {
            if (evento.key === 'Escape') {
                ocultarResultadosProducto();
                return;
            }

            if (evento.key === 'Enter' && resultadosProducto.length && !contenedor.classList.contains('d-none')) {
                evento.preventDefault();
                seleccionarProducto(resultadosProducto[0]);
            }
        });

        contenedor.addEventListener('click', function (evento) {
            const boton = evento.target.closest ? evento.target.closest('[data-producto]') : null;
            if (!boton) return;

            seleccionarProducto(resultadosProducto[Number(boton.dataset.producto)]);
        });

        document.addEventListener('click', function (evento) {
            if (!evento.target.closest || !evento.target.closest('.producto-busqueda')) {
                ocultarResultadosProducto();
            }
        });
    }

    function ocultarResultadosCaja() {
        const contenedor = $('venta-caja-resultados');
        if (!contenedor) return;

        contenedor.classList.add('d-none');
        contenedor.innerHTML = '';
    }

    function mostrarMensajeCaja(mensaje) {
        const contenedor = $('venta-caja-resultados');
        if (!contenedor) return;

        contenedor.innerHTML = '<div class="list-group-item small text-muted">' + esc(mensaje) + '</div>';
        contenedor.classList.remove('d-none');
    }

    function seleccionarCaja(caja) {
        if (!caja) return;

        const buscador = $('venta-caja-buscar');
        const seleccionado = $('venta-caja-seleccionada');

        $('venta-caja').value = caja.id_caja;
        buscador.value = caja.nombre || '';
        buscador.setCustomValidity('');

        if (seleccionado) {
            seleccionado.textContent = 'Seleccionada: ' + (caja.nombre || ('#' + caja.id_caja));
        }

        resultadosCaja = [];
        ocultarResultadosCaja();
    }

    function renderResultadosCaja(filas) {
        const contenedor = $('venta-caja-resultados');
        if (!contenedor) return;

        resultadosCaja = filas;

        if (!filas.length) {
            mostrarMensajeCaja('No se encontraron cajas con ese texto.');
            return;
        }

        contenedor.innerHTML = filas.map(function (caja, indice) {
            const descripcion = caja.descripcion ? esc(caja.descripcion) : 'Sin descripción';

            return '<button type="button" class="list-group-item list-group-item-action" data-caja="' + indice + '">'
                + '<span class="fw-semibold">' + esc(caja.nombre || ('#' + caja.id_caja)) + '</span>'
                + '<span class="d-block small text-muted">' + descripcion + '</span>'
                + '</button>';
        }).join('');

        contenedor.classList.remove('d-none');
    }

    async function buscarCajas(termino) {
        const solicitud = ++contadorCaja;
        const opciones = termino
            ? { query: { action: 'buscar', termino: termino } }
            : {};

        mostrarMensajeCaja('Buscando cajas...');

        try {
            const respuesta = await API.get('/api/caja', opciones);

            if (solicitud !== contadorCaja) return;

            renderResultadosCaja(Array.isArray(respuesta.data) ? respuesta.data : []);
        } catch (error) {
            if (solicitud !== contadorCaja) return;
            mostrarMensajeCaja('No se pudo buscar cajas: ' + error.message);
        }
    }

    function conectarBuscadorCaja() {
        const buscador = $('venta-caja-buscar');
        const contenedor = $('venta-caja-resultados');
        if (!buscador || !contenedor) return;

        buscador.addEventListener('input', function () {
            const termino = buscador.value.trim();

            $('venta-caja').value = '';
            buscador.setCustomValidity('');

            const seleccionado = $('venta-caja-seleccionada');
            if (seleccionado) seleccionado.textContent = 'Busca y selecciona una caja.';

            window.clearTimeout(temporizadorCaja);
            contadorCaja++;

            if (!termino) {
                resultadosCaja = [];
                ocultarResultadosCaja();
                return;
            }

            if (termino.length < 2) {
                resultadosCaja = [];
                ocultarResultadosCaja();
                return;
            }

            temporizadorCaja = window.setTimeout(function () {
                buscarCajas(termino);
            }, 250);
        });

        buscador.addEventListener('focus', function () {
            if (!resultadosCaja.length) {
                buscarCajas(buscador.value.trim());
            }
        });

        buscador.addEventListener('keydown', function (evento) {
            if (evento.key === 'Escape') {
                ocultarResultadosCaja();
                return;
            }

            if (evento.key === 'Enter' && resultadosCaja.length && !contenedor.classList.contains('d-none')) {
                evento.preventDefault();
                seleccionarCaja(resultadosCaja[0]);
            }
        });

        contenedor.addEventListener('click', function (evento) {
            const boton = evento.target.closest ? evento.target.closest('[data-caja]') : null;
            if (!boton) return;

            seleccionarCaja(resultadosCaja[Number(boton.dataset.caja)]);
        });

        document.addEventListener('click', function (evento) {
            if (!evento.target.closest || !evento.target.closest('.caja-busqueda')) {
                ocultarResultadosCaja();
            }
        });
    }

    function totales() {
        let subtotal = 0;
        let descuento = 0;

        items.forEach(function (item) {
            const bruto = Number(item.precio_unitario) * Number(item.cantidad);
            subtotal += bruto;
            descuento += Number(item.descuento);
        });

        descuento = Math.min(descuento, subtotal);
        return { subtotal: subtotal, descuento: descuento, total: subtotal - descuento };
    }

    function renderItems() {
        const cuerpo = $('venta-items');
        if (!cuerpo) return;

        if (!items.length) {
            cuerpo.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">Agrega al menos un producto.</td></tr>';
        } else {
            cuerpo.innerHTML = items.map(function (item, indice) {
                const bruto = Number(item.precio_unitario) * Number(item.cantidad);
                const total = bruto - Number(item.descuento);

                return '<tr>'
                    + '<td>' + esc(item.nombre) + '</td>'
                    + '<td class="text-center">' + Number(item.cantidad) + '</td>'
                    + '<td class="text-end">' + pesos(item.precio_unitario) + '</td>'
                    + '<td class="text-end">' + pesos(item.descuento) + '</td>'
                    + '<td class="text-end fw-semibold">' + pesos(total) + '</td>'
                    + '<td class="text-end"><button type="button" class="btn btn-sm btn-outline-danger" data-quitar="' + indice + '" title="Quitar"><i class="fa-solid fa-trash"></i></button></td>'
                    + '</tr>';
            }).join('');
        }

        const valores = totales();
        if ($('venta-subtotal')) $('venta-subtotal').textContent = pesos(valores.subtotal);
        if ($('venta-descuento-total')) $('venta-descuento-total').textContent = pesos(valores.descuento);
        if ($('venta-total')) $('venta-total').textContent = pesos(valores.total);
    }

    function agregarItem() {
        const producto = productoSeleccionado;

        if (!producto || !$('venta-producto').value) {
            aviso('warning', 'Busca y selecciona un producto.');
            return;
        }

        const cantidad = Number($('venta-cantidad').value);
        const descuentoSolicitado = Number($('venta-descuento').value || 0);

        if (!(cantidad > 0)) {
            aviso('warning', 'La cantidad debe ser mayor que cero.');
            return;
        }

        const bruto = Number(producto.precio_venta || 0) * cantidad;
        const descuento = Math.min(Math.max(descuentoSolicitado, 0), bruto);

        items.push({
            id_producto: producto.id_producto,
            nombre: producto.nombre_producto,
            precio_unitario: Number(producto.precio_venta || 0),
            cantidad: cantidad,
            descuento: descuento
        });

        renderItems();

        productoSeleccionado = null;
        $('venta-producto').value = '';
        $('venta-producto-buscar').value = '';

        const seleccionado = $('venta-producto-seleccionado');
        if (seleccionado) seleccionado.textContent = 'Busca y selecciona un producto.';

        $('venta-cantidad').value = '1';
        $('venta-descuento').value = '0';
    }

    async function subirComprobante(idVenta, archivo) {
        const formData = new FormData();
        formData.append('action', 'subir_comprobante');
        formData.append('id_venta', idVenta);
        formData.append('archivo_comprobante', archivo);

        await API.post('/api/ventas', formData);
    }

    function validarArchivo(archivo) {
        if (!archivo) return null;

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

    function conectarFormulario() {
        const botonAgregar = $('btn-agregar-producto');
        if (botonAgregar) botonAgregar.addEventListener('click', agregarItem);

        const cuerpo = $('venta-items');
        if (cuerpo) {
            cuerpo.addEventListener('click', function (evento) {
                const boton = evento.target.closest ? evento.target.closest('[data-quitar]') : null;
                if (!boton) return;

                items.splice(Number(boton.dataset.quitar), 1);
                renderItems();
            });
        }

        const form = $('form-nueva-venta');
        if (!form) return;

        form.addEventListener('submit', async function (evento) {
            evento.preventDefault();
            evento.stopPropagation();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            if (!items.length) {
                aviso('warning', 'Agrega al menos un producto.');
                return;
            }

            const idCliente = $('venta-cliente').value;

            if (!idCliente) {
                const buscador = $('venta-cliente-buscar');
                buscador.setCustomValidity('Selecciona un cliente de los resultados.');
                buscador.reportValidity();
                aviso('warning', 'Selecciona un cliente de los resultados de la búsqueda.');
                return;
            }

            const idCaja = $('venta-caja').value;

            if (!idCaja) {
                const buscador = $('venta-caja-buscar');
                buscador.setCustomValidity('Selecciona una caja de los resultados.');
                buscador.reportValidity();
                aviso('warning', 'Selecciona una caja de los resultados de la búsqueda.');
                return;
            }

            const archivo = $('venta-comprobante').files.length ? $('venta-comprobante').files[0] : null;
            const errorArchivo = validarArchivo(archivo);

            if (errorArchivo) {
                aviso('warning', errorArchivo);
                return;
            }

            const valores = totales();
            const boton = form.querySelector('[type="submit"]');
            const htmlOriginal = boton ? boton.innerHTML : '';

            if (boton) {
                boton.disabled = true;
                boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Registrando...';
            }

            try {
                const datos = {
                    action: 'crear',
                    id_cliente: idCliente,
                    id_caja: idCaja,
                    confirmar: true,
                    forma_pago: $('venta-pago').value,
                    tipo_servicio: $('venta-servicio').value,
                    direccion_entrega: ($('venta-direccion').value || '').trim() || null,
                    observaciones: ($('venta-observaciones').value || '').trim() || null,
                    detalles: items.map(function (item) {
                        return {
                            id_producto: item.id_producto,
                            cantidad: item.cantidad,
                            descuento: Number(item.descuento.toFixed(2))
                        };
                    }),
                    pagos: [{
                        forma_pago: $('venta-pago').value,
                        valor: Number(valores.total.toFixed(2)),
                        referencia: ($('venta-referencia').value || '').trim() || null
                    }]
                };

                const respuesta = await API.post('/api/ventas', datos);
                const idVenta = respuesta.data && (respuesta.data.id_venta || respuesta.data.id);

                if (!idVenta) {
                    throw new Error('El servidor no devolvio el id de la venta.');
                }

                let problemaComprobante = null;

                if (archivo) {
                    try {
                        await subirComprobante(idVenta, archivo);
                    } catch (error) {
                        problemaComprobante = error.message;
                    }
                }

                const destino = 'detalle_venta.html?id=' + encodeURIComponent(idVenta);

                if (problemaComprobante) {
                    aviso('warning', 'Venta registrada, pero el comprobante no se pudo subir. Puedes cargarlo desde el detalle.', problemaComprobante);
                    setTimeout(function () { window.location.assign(destino); }, 2500);
                    return;
                }

                window.location.assign(destino);
            } catch (error) {
                aviso('danger', 'No se pudo registrar la venta', error.message);
            } finally {
                if (boton) {
                    boton.disabled = false;
                    boton.innerHTML = htmlOriginal;
                }
            }
        });
    }

    Layout.ready.then(function () {
        renderItems();
        conectarBuscadorCliente();
        conectarBuscadorProducto();
        conectarBuscadorCaja();
        conectarFormulario();
    });
})();
