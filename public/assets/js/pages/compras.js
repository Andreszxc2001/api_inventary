/**
 * ============================================================
 *  Compras (conectado al backend)
 * ============================================================
 *  - Listado con filtros de estado, proveedor y fecha
 *  - Detalle con recepcion por linea (lote/vencimiento)
 *  - PENDIENTE, cancelacion y eliminacion logica
 *  - Sugerencias por stock bajo y alertas de precio
 *  - Formulario de alta/edicion con totales en vivo
 *
 *  Los botones de estado del modal de detalle (pendiente,
 *  recibir, cancelar, volver a borrador, editar articulos)
 *  los conecta compras_detalles.js usando window.ComprasUI.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    const IVA_DEFAULT = Number((window.APP_CONFIG || {}).IVA_PORCENTAJE || 19);
    const SUGERENCIA_KEY = 'compras_sugerencia';
    const AVISO_KEY = 'compras_aviso';

    let compras = [];
    let proveedores = [];
    let articulos = [];
    let indiceArticulos = {};
    let detalles = [];
    let compraActual = null;
    let editandoId = null;
    let sugerenciaActual = null;

    //---------------------------------------------------------//
    // Utilidades
    //---------------------------------------------------------//
    function $(id) { return document.getElementById(id); }

    function numero(valor) { return Number(valor) || 0; }

    function redondear(valor, decimales) {
        const factor = 10 ** (decimales || 2);
        return Math.round((numero(valor) + Number.EPSILON) * factor) / factor;
    }

    function pesos(valor) { return '$ ' + nf.format(redondear(valor, 2)); }

    function hoyISO() {
        const hoy = new Date();
        return [hoy.getFullYear(), String(hoy.getMonth() + 1).padStart(2, '0'), String(hoy.getDate()).padStart(2, '0')].join('-');
    }

    function lista(respuesta) {
        if (Array.isArray(respuesta)) return respuesta;
        if (Array.isArray(respuesta && respuesta.data)) return respuesta.data;
        if (Array.isArray(respuesta && respuesta.data && respuesta.data.data)) return respuesta.data.data;
        return [];
    }

    function dato(respuesta) {
        if (respuesta && respuesta.data && !Array.isArray(respuesta.data)) return respuesta.data;
        if (respuesta && Array.isArray(respuesta.data) && respuesta.data.length) return respuesta.data[0];
        return null;
    }

    function puede(accion) {
        if (!window.Layout || typeof Layout.tienePermiso !== 'function') return true;
        return Layout.tienePermiso('compras', accion);
    }

    function aviso(tipo, mensaje, detalle) {
        const caja = $('alertas');
        if (caja) {
            caja.insertAdjacentHTML(
                'afterbegin',
                '<div class="alert alert-' + esc(tipo) + ' alert-dismissible fade show py-2 px-3 small mt-2" role="alert">'
                + '<i class="fas ' + (UI.iconos[tipo] || UI.iconos.info) + ' me-2"></i>'
                + esc(mensaje)
                + (detalle ? '<div class="small mt-1">' + esc(detalle) + '</div>' : '')
                + '<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Cerrar"></button>'
                + '</div>'
            );
        }
    }

    function abrirModal(id) {
        const elemento = $(id);
        if (elemento && window.bootstrap) bootstrap.Modal.getOrCreateInstance(elemento).show();
    }

    function cerrarModal(id) {
        const elemento = $(id);
        if (elemento && window.bootstrap) bootstrap.Modal.getOrCreateInstance(elemento).hide();
    }

    function alternar(id, visible) {
        const elemento = $(id);
        if (elemento) elemento.classList.toggle('d-none', !visible);
    }

    function leerSesion(clave) {
        try {
            const bruto = sessionStorage.getItem(clave);
            return bruto ? JSON.parse(bruto) : null;
        } catch (e) {
            return null;
        }
    }

    function guardarSesion(clave, valor) {
        try {
            if (valor === null) sessionStorage.removeItem(clave);
            else sessionStorage.setItem(clave, JSON.stringify(valor));
        } catch (e) {
            return;
        }
    }

    //---------------------------------------------------------//
    // Calculos derivados (la BD no guarda tasa_iva ni descuento_global)
    //---------------------------------------------------------//

    // El descuento global se guarda sumado al descuento total de la compra
    function descuentoGlobalDe(compra) {
        const enLineas = (compra.detalles || []).reduce(function (acc, linea) { return acc + numero(linea.descuento); }, 0);
        return Math.max(0, redondear(numero(compra.descuento) - enLineas, 2));
    }

    // Tasa de IVA de una linea a partir del impuesto guardado
    function tasaDe(linea) {
        const base = numero(linea.cantidad) * numero(linea.precio_unitario) - numero(linea.descuento);
        if (base > 0) return redondear(numero(linea.impuesto) / base, 4);
        return numero(linea.tasa_iva);
    }

    //---------------------------------------------------------//
    // Estado, proveedor y articulos
    //---------------------------------------------------------//
    function estadoInfo(estado) {
        const valor = String(estado || 'BORRADOR').toUpperCase();

        switch (valor) {
            case 'PENDIENTE':
                return { texto: 'Pendiente', clase: 'bg-warning text-dark', icono: 'fa-clock' };
            case 'RECIBIDA_PARCIAL':
                return { texto: 'Recibida parcial', clase: 'bg-info text-dark', icono: 'fa-truck-ramp-box' };
            case 'RECIBIDA':
                return { texto: 'Recibida', clase: 'bg-success', icono: 'fa-circle-check' };
            case 'CANCELADA':
                return { texto: 'Cancelada', clase: 'bg-danger', icono: 'fa-ban' };
            default:
                return { texto: 'Borrador', clase: 'bg-secondary', icono: 'fa-pen' };
        }
    }

    function badgeEstado(estado) {
        const info = estadoInfo(estado);
        return '<span class="badge ' + info.clase + '"><i class="fas ' + info.icono + ' me-1"></i> ' + info.texto + '</span>';
    }

    function nombreProveedor(compra) {
        return (compra.proveedores && compra.proveedores.nombre_proveedor) || ('Proveedor #' + compra.id_proveedor);
    }

    function nombreArticulo(linea) {
        return (linea.articulos && linea.articulos.nombre_articulo) || ('Artículo #' + linea.id_articulo);
    }

    function pendienteLinea(linea) {
        return Math.max(0, numero(linea.cantidad) - numero(linea.cantidad_recibida));
    }

    function resumenArticulos(compra) {
        const detallesCompra = compra.detalles || [];
        if (!detallesCompra.length) return 'Sin detalle';

        return detallesCompra.map(function (linea) {
            return nombreArticulo(linea) + ' x' + numero(linea.cantidad);
        }).join(', ');
    }

    function articuloPorId(idArticulo) {
        return articulos.find(function (a) { return String(a.id_articulo) === String(idArticulo); }) || null;
    }

    function nombreArticuloConocido(idArticulo) {
        for (const compra of compras) {
            const linea = (compra.detalles || []).find(function (d) { return String(d.id_articulo) === String(idArticulo); });
            if (linea) return nombreArticulo(linea);
        }

        const articulo = articuloPorId(idArticulo);
        return articulo ? articulo.nombre_articulo : ('Artículo #' + idArticulo);
    }

    //---------------------------------------------------------//
    // Factura PDF
    //---------------------------------------------------------//
    // Devuelve null si todo salio bien, o el mensaje de error
    async function subirFacturaPDF(idCompra, archivo) {
        if (!archivo.name.toLowerCase().endsWith('.pdf')) return 'La factura debe ser un archivo PDF';
        if (archivo.size > 10 * 1024 * 1024) return 'La factura PDF supera los 10 MB';

        const formData = new FormData();
        formData.append('action', 'subir_factura');
        formData.append('id_compra', idCompra);
        formData.append('archivo', archivo);

        try {
            await API.post('/api/compras', formData);
            return null;
        } catch (error) {
            return error.message || 'Error desconocido al subir el PDF';
        }
    }

    //---------------------------------------------------------//
    // MODO LISTADO
    //---------------------------------------------------------//
    function filtrosBackend() {
        const campos = {
            fecha_desde: 'filtro-desde',
            fecha_hasta: 'filtro-hasta',
            estado: 'filtro-estado',
            id_proveedor: 'filtro-proveedor'
        };
        const query = {};

        Object.keys(campos).forEach(function (clave) {
            const elemento = $(campos[clave]);
            if (elemento && String(elemento.value).trim() !== '') query[clave] = elemento.value;
        });

        return query;
    }

    async function cargar() {
        const cuerpo = $('tbody-compras');
        if (cuerpo) UI.cargando(cuerpo, true);

        try {
            const respuesta = await API.get('/api/compras', { query: filtrosBackend() });
            compras = lista(respuesta);
            render();
        } catch (error) {
            compras = [];
            aviso('danger', 'No se pudieron cargar las compras', error.message);
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla('No se pudo cargar', error.message, 'fa-solid fa-triangle-exclamation');
            }
        } finally {
            if (cuerpo) UI.cargando(cuerpo, false);
        }
    }

    function render(aplicarFiltroLocal = true) {
        const cuerpo = $('tbody-compras');
        if (!cuerpo) return;

        const contador = $('contador');
        if (contador) contador.textContent = '(' + compras.length + ' registro' + (compras.length === 1 ? '' : 's') + ')';

        if (!compras.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin compras registradas',
                'Registra la primera compra con el botón Nueva compra.',
                'fa-solid fa-file-invoice-dollar'
            );
            return;
        }

        cuerpo.innerHTML = compras.map(filaCompra).join('');

        if (aplicarFiltroLocal) aplicarFiltro();
    }

    function filaCompra(compra) {
        const id = esc(compra.id_compra);
        const estado = String(compra.estado || 'BORRADOR').toUpperCase();
        const puedeEditar = estado !== 'CANCELADA' && puede('update');
        const puedeItems = estado === 'BORRADOR' && puede('update');
        const puedeEliminar = ['BORRADOR', 'CANCELADA'].includes(estado) && puede('delete');

        return '<tr data-id="' + id + '">'
            + '<td class="fw-bold">#' + id + '</td>'
            + '<td class="d-none d-md-table-cell text-muted small text-nowrap">' + esc(UI.fecha(compra.fecha_compra)) + '</td>'
            + '<td>' + esc(nombreProveedor(compra)) + '</td>'
            + '<td>' + badgeEstado(estado) + '</td>'
            + '<td class="d-none d-lg-table-cell small text-muted">' + esc(resumenArticulos(compra)) + '</td>'
            + '<td class="fw-semibold text-nowrap">' + pesos(compra.total) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Ver detalle"'
            + '            data-accion="detalle" data-id="' + id + '"><i class="fas fa-eye"></i></button>'
            + (puedeEditar
                ? '    <button type="button" class="btn btn-outline-secondary" title="Editar datos y PDF"'
                  + '            data-accion="editar" data-id="' + id + '"><i class="fas fa-edit"></i></button>'
                : '')
            + (puedeItems
                ? '    <button type="button" class="btn btn-outline-success" title="Editar artículos y precios"'
                  + '            data-accion="editar-items" data-id="' + id + '"><i class="fas fa-list-check"></i></button>'
                : '')
            + (puedeEliminar
                ? '    <button type="button" class="btn btn-danger" title="Eliminar"'
                  + '            data-accion="eliminar" data-id="' + id + '"><i class="fas fa-trash"></i></button>'
                : '')
            + '  </div></td>'
            + '</tr>';
    }

    function aplicarFiltro() {
        const cuerpo = $('tbody-compras');
        const input = $('input-buscar');
        if (!cuerpo) return;

        const termino = input ? input.value.trim().toLowerCase() : '';
        Array.prototype.forEach.call(cuerpo.rows, function (fila) {
            fila.classList.toggle('d-none', Boolean(termino) && fila.textContent.toLowerCase().indexOf(termino) < 0);
        });
    }

    async function buscarCompras() {
        const input = $('input-buscar');
        const termino = input ? input.value.trim() : '';

        if (!termino) {
            await cargar();
            return;
        }

        try {
            const respuesta = await API.post('/api/compras', { action: 'buscar', termino: termino });
            compras = lista(respuesta);
            render(false);
        } catch (error) {
            aviso('danger', 'No se pudo buscar una compra', error.message);
        }
    }

    function conectarBuscador() {
        const form = $('form-buscar');
        const input = $('input-buscar');
        let timeout = null;

        if (input) {
            input.addEventListener('input', function () {
                clearTimeout(timeout);
                timeout = setTimeout(function () {
                    if (input.value.trim().length < 2) {
                        aplicarFiltro();
                        return;
                    }
                    buscarCompras();
                }, 300);
            });
        }

        if (form) {
            form.addEventListener('submit', function (evento) {
                evento.preventDefault();
                clearTimeout(timeout);
                buscarCompras();
            });
        }
    }

    function conectarFiltros() {
        const form = $('form-filtros');
        if (form) form.addEventListener('submit', function (evento) { evento.preventDefault(); cargar(); });

        const limpiar = $('btn-limpiar-filtros');
        if (limpiar) {
            limpiar.addEventListener('click', function () {
                ['filtro-desde', 'filtro-hasta', 'filtro-estado', 'filtro-proveedor'].forEach(function (id) {
                    const elemento = $(id);
                    if (elemento) elemento.value = '';
                });
                cargar();
            });
        }
    }

    //---------------------------------------------------------//
    // Editar datos generales + PDF (modal)
    //---------------------------------------------------------//
    function abrirEditar(id) {
        const compra = compraPorId(id);
        if (!compra) return;

        const estado = String(compra.estado || 'BORRADOR').toUpperCase();

        $('editar-compra').value = compra.id_compra;
        $('editar-titulo').textContent = '#' + compra.id_compra;
        $('editar-numero-factura').value = compra.numero_factura || '';
        $('editar-fecha').value = String(compra.fecha_compra || hoyISO()).slice(0, 10);
        $('editar-descuento').value = descuentoGlobalDe(compra);
        $('editar-descuento').disabled = estado !== 'BORRADOR';
        $('editar-observaciones').value = compra.observaciones || '';

        const campoPdf = $('editar-pdf');
        if (campoPdf) campoPdf.value = '';
        const pdfActual = $('editar-pdf-actual');
        if (pdfActual) {
            pdfActual.innerHTML = compra.url_factura_pdf
                ? '· <a href="' + esc(compra.url_factura_pdf) + '" target="_blank" rel="noopener">ver actual</a>'
                : '';
        }

        const irDetalles = $('editar-ir-detalles');
        if (irDetalles) {
            irDetalles.classList.toggle('d-none', estado !== 'BORRADOR');
            irDetalles.href = 'crear_compra.html?editar=' + encodeURIComponent(compra.id_compra);
        }

        const select = $('editar-proveedor');
        if (select) {
            select.innerHTML = '<option value="">Selecciona proveedor</option>' + proveedores.map(function (p) {
                return '<option value="' + esc(p.id_proveedor) + '">' + esc(p.nombre_proveedor) + '</option>';
            }).join('');
            select.value = compra.id_proveedor;
        }

        cerrarModal('modal-detalle');
        abrirModal('modal-editar');
    }

    async function guardarEdicion(evento) {
        evento.preventDefault();

        const idCompra = $('editar-compra').value;
        const compra = compraPorId(idCompra);
        const estado = String((compra && compra.estado) || 'BORRADOR').toUpperCase();

        const datos = {
            action: 'editar',
            id_compra: idCompra,
            id_proveedor: $('editar-proveedor').value,
            numero_factura: $('editar-numero-factura').value.trim() || null,
            fecha_compra: $('editar-fecha').value,
            observaciones: $('editar-observaciones').value.trim() || null
        };

        // El descuento solo se toca en BORRADOR; en otros estados cambiaria los totales
        if (estado === 'BORRADOR') datos.descuento_global = numero($('editar-descuento').value);

        const boton = $('btn-guardar-edicion');
        if (boton) boton.disabled = true;

        try {
            await API.post('/api/compras', datos);

            const campoPdf = $('editar-pdf');
            const pdf = campoPdf && campoPdf.files[0];
            const errorPdf = pdf ? await subirFacturaPDF(idCompra, pdf) : null;

            cerrarModal('modal-editar');
            aviso('success', 'Compra actualizada correctamente');
            if (errorPdf) aviso('warning', 'Los datos se guardaron, pero no se pudo subir el PDF', errorPdf);
            else if (pdf) aviso('success', 'Factura PDF subida correctamente');

            await cargar();
        } catch (error) {
            aviso('danger', 'No se pudo actualizar la compra', error.message);
        } finally {
            if (boton) boton.disabled = false;
        }
    }

    async function llenarFiltroProveedores() {
        const select = $('filtro-proveedor');
        if (!select) return;

        try {
            proveedores = lista(await API.get('/api/proveedores'));
            const seleccionado = select.value;
            select.innerHTML = '<option value="">Todos</option>' + proveedores.map(function (p) {
                return '<option value="' + esc(p.id_proveedor) + '">' + esc(p.nombre_proveedor) + '</option>';
            }).join('');
            select.value = seleccionado;
        } catch (error) {
            aviso('warning', 'No se pudo cargar el filtro de proveedores', error.message);
        }
    }

    function conectarAcciones() {
        const cuerpo = $('tbody-compras');
        if (!cuerpo) return;

        cuerpo.addEventListener('click', async function (evento) {
            const boton = evento.target.closest('button[data-accion]');
            if (!boton) return;

            const id = boton.dataset.id;

            switch (boton.dataset.accion) {
                case 'detalle':
                    abrirDetalle(id);
                    break;
                case 'editar':
                    abrirEditar(id);
                    break;
                case 'pendiente':
                    await marcarPendiente(id);
                    break;
                case 'recibir':
                    abrirRecepcion(id);
                    break;
                case 'cancelar':
                    abrirCancelar(id);
                    break;
                case 'eliminar':
                    await eliminarCompra(id);
                    break;
                // 'editar-items' lo atiende compras_detalles.js
            }
        });
    }

    //---------------------------------------------------------//
    // Detalle y acciones de compra
    //---------------------------------------------------------//
    function compraPorId(id) {
        return compras.find(function (c) { return String(c.id_compra) === String(id); }) || null;
    }

    function abrirDetalle(id) {
        const compra = compraPorId(id);
        if (!compra) return;

        compraActual = compra;
        const estado = String(compra.estado || 'BORRADOR').toUpperCase();

        $('detalle-id').textContent = '#' + compra.id_compra;
        $('detalle-fecha').textContent = UI.fecha(compra.fecha_compra);
        $('detalle-factura').textContent = compra.numero_factura || '—';
        $('detalle-proveedor').textContent = nombreProveedor(compra);
        $('detalle-estado').innerHTML = badgeEstado(estado);

        const pdfContainer = $('detalle-factura-pdf-container');
        const pdfLink = $('detalle-factura-pdf');
        if (compra.url_factura_pdf) {
            if (pdfContainer) pdfContainer.classList.remove('d-none');
            if (pdfLink) {
                pdfLink.href = compra.url_factura_pdf;
                pdfLink.classList.remove('d-none');
            }
        } else if (pdfContainer) {
            pdfContainer.classList.add('d-none');
        }
        $('detalle-observaciones').textContent = compra.observaciones || '—';

        const cuerpo = $('detalle-items');
        cuerpo.innerHTML = (compra.detalles || []).length
            ? compra.detalles.map(function (linea) {
                const recibido = numero(linea.cantidad_recibida);
                const tasa = tasaDe(linea);
                const base = numero(linea.cantidad) * numero(linea.precio_unitario) - numero(linea.descuento);

                return '<tr>'
                    + '<td class="fw-semibold">' + esc(nombreArticulo(linea))
                    + (linea.articulos && linea.articulos.controla_vencimiento
                        ? '<small class="d-block text-muted">Controla vencimiento</small>' : '')
                    + '</td>'
                    + '<td class="text-center">' + numero(linea.cantidad) + '</td>'
                    + '<td class="text-center"><span class="badge bg-' + (recibido > 0 ? 'success' : 'secondary') + '">'
                    + recibido + ' / ' + numero(linea.cantidad) + '</span></td>'
                    + '<td class="text-end">' + pesos(linea.precio_unitario) + '</td>'
                    + '<td class="text-end">' + pesos(linea.descuento) + '</td>'
                    + '<td class="text-end"><small class="d-block text-muted">' + redondear(tasa * 100, 1) + '%</small>'
                    + pesos(base * tasa) + '</td>'
                    + '<td class="text-end fw-semibold">' + pesos(linea.total) + '</td>'
                    + '<td class="text-center"><button type="button" class="btn btn-sm btn-outline-primary"'
                    + ' title="Historial de precios" data-historial="' + esc(linea.id_articulo) + '">'
                    + '<i class="fas fa-chart-line"></i></button></td>'
                    + '</tr>';
            }).join('')
            : UI.estadoTabla('Sin detalle', 'Esta compra no tiene líneas guardadas.', 'fa-solid fa-inbox');

        $('detalle-subtotal').textContent = pesos(compra.subtotal);
        $('detalle-descuento').textContent = pesos(compra.descuento);
        $('detalle-iva').textContent = pesos(compra.impuesto);
        $('detalle-total').textContent = pesos(compra.total);

        alternar('detalle-editar', estado !== 'CANCELADA' && puede('update'));
        alternar('detalle-eliminar', ['BORRADOR', 'CANCELADA'].includes(estado) && puede('delete'));

        abrirModal('modal-detalle');
    }

    async function marcarPendiente(id) {
        try {
            const respuesta = await API.post('/api/compras', { action: 'pendiente', id_compra: id });
            aviso('success', respuesta.message || 'Compra enviada a pendiente');
            cerrarModal('modal-detalle');
            await cargar();
        } catch (error) {
            aviso('danger', 'No se pudo enviar la compra a pendiente', error.message);
        }
    }

    function abrirRecepcion(id) {
        const compra = compraPorId(id);
        if (!compra) return;

        const pendientes = (compra.detalles || []).filter(function (linea) { return pendienteLinea(linea) > 0; });
        if (!pendientes.length) {
            aviso('warning', 'La compra no tiene cantidades pendientes por recibir');
            return;
        }

        $('recepcion-id').textContent = '#' + compra.id_compra;
        $('recepcion-compra').value = compra.id_compra;
        const minimo = hoyISO();

        $('recepcion-items').innerHTML = pendientes.map(function (linea) {
            const idDetalle = esc(linea.id_detalle_compra);
            const restante = pendienteLinea(linea);
            const vencimiento = Boolean(linea.articulos && linea.articulos.controla_vencimiento);

            return '<div class="card mb-2" data-linea="' + idDetalle + '" data-pendiente="' + restante + '"'
                + ' data-vencimiento="' + (vencimiento ? '1' : '0') + '">'
                + '  <div class="card-body py-2">'
                + '    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">'
                + '      <strong>' + esc(nombreArticulo(linea)) + '</strong>'
                + '      <span class="badge bg-warning text-dark">Pendiente: ' + restante + '</span>'
                + '    </div>'
                + '    <div class="row g-2">'
                + '      <div class="col-6 col-md-3">'
                + '        <label class="form-label small text-muted mb-1">Cantidad a recibir</label>'
                + '        <input type="number" class="form-control form-control-sm recepcion-cantidad"'
                + '               min="0.01" max="' + restante + '" step="0.01" value="' + restante + '" required>'
                + '      </div>'
                + '      <div class="col-6 col-md-4">'
                + '        <label class="form-label small text-muted mb-1">Número de lote' + (vencimiento ? ' *' : '') + '</label>'
                + '        <input type="text" class="form-control form-control-sm recepcion-lote"'
                + '               maxlength="100" placeholder="Opcional"' + (vencimiento ? ' required' : '') + '>'
                + '      </div>'
                + '      <div class="col-12 col-md-5">'
                + '        <label class="form-label small text-muted mb-1">Fecha de vencimiento' + (vencimiento ? ' *' : '') + '</label>'
                + '        <input type="date" class="form-control form-control-sm recepcion-vencimiento"'
                + '               min="' + minimo + '"' + (vencimiento ? ' required' : '') + '>'
                + '      </div>'
                + '    </div>'
                + '  </div>'
                + '</div>';
        }).join('');

        cerrarModal('modal-detalle');
        abrirModal('modal-recepcion');
    }

    async function confirmarRecepcion(evento) {
        evento.preventDefault();
        const form = $('form-recepcion');
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const idCompra = $('recepcion-compra').value;
        const lotes = {};

        try {
            Array.prototype.forEach.call(document.querySelectorAll('#recepcion-items [data-linea]'), function (tarjeta) {
                const idDetalle = tarjeta.dataset.linea;
                const pendiente = numero(tarjeta.dataset.pendiente);
                const cantidad = numero(tarjeta.querySelector('.recepcion-cantidad').value);
                const lote = tarjeta.querySelector('.recepcion-lote').value.trim();
                const vencimiento = tarjeta.querySelector('.recepcion-vencimiento').value;

                if (!(cantidad > 0) || cantidad > pendiente) {
                    throw new Error('La cantidad a recibir debe estar entre 0.01 y ' + pendiente);
                }

                if (tarjeta.dataset.vencimiento === '1' && (!lote || !vencimiento || vencimiento < hoyISO())) {
                    throw new Error('El lote y la fecha de vencimiento son obligatorios y la fecha no puede estar vencida');
                }

                lotes[idDetalle] = { cantidad: redondear(cantidad, 4) };
                if (lote) lotes[idDetalle].numero_lote = lote;
                if (vencimiento) lotes[idDetalle].fecha_vencimiento = vencimiento;
            });
        } catch (error) {
            aviso('warning', 'Revisa los datos de recepción', error.message);
            return;
        }

        if (!Object.keys(lotes).length) {
            aviso('warning', 'No hay líneas para recibir');
            return;
        }

        const boton = $('btn-confirmar-recepcion');
        if (boton) boton.disabled = true;

        try {
            const respuesta = await API.post('/api/compras', {
                action: 'recibir',
                id_compra: idCompra,
                lotes: lotes
            });
            aviso('success', respuesta.message || 'Compra recibida correctamente');
            cerrarModal('modal-recepcion');
            await cargar();
        } catch (error) {
            aviso('danger', 'No se pudo recibir la compra', error.message);
        } finally {
            if (boton) boton.disabled = false;
        }
    }

    function abrirCancelar(id) {
        const compra = compraPorId(id);
        if (!compra) return;

        $('cancelar-compra').value = compra.id_compra;
        $('cancelar-id').textContent = '#' + compra.id_compra;
        $('cancelar-motivo').value = '';
        cerrarModal('modal-detalle');
        abrirModal('modal-cancelar');
    }

    async function confirmarCancelacion(evento) {
        evento.preventDefault();
        const idCompra = $('cancelar-compra').value;
        const motivo = $('cancelar-motivo').value.trim();

        if (!motivo) return;

        try {
            const respuesta = await API.post('/api/compras', {
                action: 'cancelar',
                id_compra: idCompra,
                motivo: motivo
            });
            aviso('success', respuesta.message || 'Compra cancelada correctamente');
            cerrarModal('modal-cancelar');
            await cargar();
        } catch (error) {
            aviso('danger', 'No se pudo cancelar la compra', error.message);
        }
    }

    async function eliminarCompra(id) {
        if (!window.confirm('¿Eliminar la compra #' + id + '? Se marcará como eliminada, no se borrará de la base.')) return;

        try {
            const respuesta = await API.post('/api/compras', { action: 'eliminar', id_compra: id });
            aviso('success', respuesta.message || 'Compra eliminada correctamente');
            cerrarModal('modal-detalle');
            await cargar();
        } catch (error) {
            aviso('danger', 'No se pudo eliminar la compra', error.message);
        }
    }

    //---------------------------------------------------------//
    // Sugerencias por stock bajo
    //---------------------------------------------------------//
    async function cargarSugerencias() {
        const resumen = $('sugerencia-resumen');
        const grupos = $('sugerencia-grupos');
        if (resumen) resumen.textContent = 'Calculando sugerencias...';
        if (grupos) grupos.innerHTML = '<div class="table-state"><span class="spinner-border spinner-border-sm"></span></div>';

        const campoFactor = $('sugerencia-factor');
        const factor = Math.min(10, Math.max(1, numero(campoFactor ? campoFactor.value : 2) || 2));

        try {
            const respuesta = await API.post('/api/compras', { action: 'sugerir', factor: factor });
            sugerenciaActual = dato(respuesta) || { factor: factor, grupos: [] };
            renderSugerencias(sugerenciaActual);
        } catch (error) {
            if (resumen) resumen.textContent = 'No se pudieron calcular las sugerencias.';
            aviso('danger', 'No se pudo generar la sugerencia', error.message);
        }
    }

    function renderSugerencias(data) {
        const resumen = $('sugerencia-resumen');
        const grupos = $('sugerencia-grupos');
        if (!resumen || !grupos) return;

        const listaGrupos = data.grupos || [];
        resumen.innerHTML = '<i class="fas fa-circle-info me-2"></i> '
            + esc(data.total_articulos || 0) + ' artículos por debajo del stock mínimo · estimado '
            + pesos(data.total_estimado) + ' · factor ×' + esc(data.factor);

        if (!listaGrupos.length) {
            grupos.innerHTML = '<div class="alert alert-light mb-0">No hay artículos para sugerir compra.</div>';
            return;
        }

        grupos.innerHTML = listaGrupos.map(function (grupo, indice) {
            const articulosHtml = (grupo.articulos || []).map(function (articulo) {
                return '<li>' + esc(articulo.nombre_articulo)
                    + ' <span class="text-muted">· stock ' + esc(articulo.stock_actual)
                    + ' / mínimo ' + esc(articulo.stock_minimo) + '</span>'
                    + ' <strong>· comprar ' + esc(articulo.cantidad_sugerida) + '</strong>'
                    + ' <span class="text-muted">· ' + pesos(articulo.ultimo_precio) + '</span></li>';
            }).join('');

            return '<div class="card mb-2">'
                + '  <div class="card-body py-2">'
                + '    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">'
                + '      <strong>' + esc(grupo.nombre_proveedor) + '</strong>'
                + '      <span class="small text-muted">' + pesos(grupo.total_estimado) + '</span>'
                + '      <button type="button" class="btn btn-sm btn-outline-primary" data-grupo="' + indice + '">'
                + '        <i class="fas fa-file-plus me-1"></i> Crear compra'
                + '      </button>'
                + '    </div>'
                + '    <ul class="small mb-0 mt-2">' + articulosHtml + '</ul>'
                + '  </div>'
                + '</div>';
        }).join('');
    }

    function prepararDetallesSugeridos(grupo) {
        return (grupo.articulos || []).map(function (articulo) {
            return {
                id_articulo: articulo.id_articulo,
                nombre_articulo: articulo.nombre_articulo,
                cantidad: numero(articulo.cantidad_sugerida),
                precio_unitario: numero(articulo.ultimo_precio),
                descuento: 0,
                tasa_iva: redondear(IVA_DEFAULT / 100, 4)
            };
        });
    }

    async function crearCompraSugerida(indice) {
        const grupo = sugerenciaActual && sugerenciaActual.grupos && sugerenciaActual.grupos[indice];
        if (!grupo) return;

        if (!grupo.id_proveedor) {
            aviso('warning', 'Este grupo no tiene proveedor asignado', 'Prepara el borrador manual y elige un proveedor.');
            return;
        }

        if (!puede('create')) {
            aviso('warning', 'No tienes permiso para crear compras');
            return;
        }

        const detallesSugeridos = prepararDetallesSugeridos(grupo);
        if (!detallesSugeridos.length) {
            aviso('warning', 'El grupo no tiene artículos sugeridos');
            return;
        }

        try {
            const respuesta = await API.post('/api/compras', {
                action: 'crear',
                id_proveedor: grupo.id_proveedor,
                numero_factura: null,
                fecha_compra: hoyISO(),
                descuento_global: 0,
                observaciones: 'Compra sugerida por stock bajo (factor ×' + sugerenciaActual.factor + ')',
                detalles: detallesSugeridos.map(function (linea) {
                    return {
                        id_articulo: linea.id_articulo,
                        cantidad: linea.cantidad,
                        precio_unitario: linea.precio_unitario,
                        descuento: 0,
                        tasa_iva: linea.tasa_iva
                    };
                })
            });
            aviso('success', respuesta.message || 'Compra sugerida creada en BORRADOR');
            cerrarModal('modal-sugerir');
            await cargar();
        } catch (error) {
            aviso('danger', 'No se pudo crear la compra sugerida', error.message);
        }
    }

    function prepararBorradorManual() {
        const grupos = (sugerenciaActual && sugerenciaActual.grupos) || [];
        if (!grupos.length) {
            aviso('warning', 'No hay sugerencias para preparar');
            return;
        }

        const grupo = grupos.find(function (g) { return g.id_proveedor; }) || grupos[0];
        guardarSesion(SUGERENCIA_KEY, {
            id_proveedor: grupo.id_proveedor || null,
            detalles: prepararDetallesSugeridos(grupo)
        });

        cerrarModal('modal-sugerir');
        window.location.href = 'crear_compra.html?sugerencia=1';
    }

    //---------------------------------------------------------//
    // Alertas e historial de precios
    //---------------------------------------------------------//
    async function cargarAlertasPrecio() {
        const caja = $('alertas-precio-lista');
        if (!caja) return;

        caja.innerHTML = '<div class="table-state"><span class="spinner-border spinner-border-sm"></span></div>';
        const umbral = Math.max(0, numero($('umbral-alerta') && $('umbral-alerta').value));

        try {
            const respuesta = await API.post('/api/compras', { action: 'alerta_precio', umbral: umbral, limite: 50 });
            const datos = dato(respuesta) || { alertas: [] };
            const alertas = datos.alertas || [];

            if (!alertas.length) {
                caja.innerHTML = '<div class="alert alert-light mb-0">No hay aumentos por encima del ' + umbral + '%.</div>';
                return;
            }

            caja.innerHTML = '<div class="list-group">' + alertas.map(function (alerta) {
                return '<div class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">'
                    + '  <div><strong>' + esc(alerta.nombre_articulo) + '</strong>'
                    + '    <div class="small text-muted">De ' + pesos(alerta.precio_anterior)
                    + ' a ' + pesos(alerta.precio_actual) + '</div>'
                    + '  </div>'
                    + '  <div class="d-flex align-items-center gap-2">'
                    + '    <span class="badge bg-danger">+' + esc(alerta.variacion_porcentual) + '%</span>'
                    + '    <button type="button" class="btn btn-sm btn-outline-primary"'
                    + '            data-historial="' + esc(alerta.id_articulo) + '">Ver historial</button>'
                    + '  </div>'
                    + '</div>';
            }).join('') + '</div>';
        } catch (error) {
            caja.innerHTML = '<div class="alert alert-danger mb-0">' + esc(error.message) + '</div>';
        }
    }

    async function verHistorial(idArticulo) {
        const cuerpo = $('tbody-historial');
        const umbral = Math.max(0, numero($('umbral-alerta') && $('umbral-alerta').value) || 10);
        if (cuerpo) cuerpo.innerHTML = '<tr><td colspan="4" class="table-state"><span class="spinner-border spinner-border-sm"></span></td></tr>';
        $('historial-articulo').textContent = nombreArticuloConocido(idArticulo);

        try {
            const respuesta = await API.post('/api/compras', {
                action: 'historial_precios',
                id_articulo: idArticulo,
                limite: 12,
                umbral: umbral
            });
            const datos = dato(respuesta) || { historial: [] };
            const historial = datos.historial || [];

            cuerpo.innerHTML = historial.length
                ? historial.map(function (fila) {
                    const variacion = fila.variacion_porcentual;
                    const cls = fila.alerta ? 'bg-danger' : (numero(variacion) > 0 ? 'bg-warning text-dark' : 'bg-secondary');
                    return '<tr>'
                        + '<td class="small text-nowrap">' + esc(UI.fecha(fila.fecha_compra)) + '</td>'
                        + '<td>' + esc(fila.numero_factura || ('Compra #' + fila.id_compra)) + '</td>'
                        + '<td class="text-end fw-semibold">' + pesos(fila.precio_unitario) + '</td>'
                        + '<td class="text-end"><span class="badge ' + cls + '">'
                        + (variacion === null ? '—' : (numero(variacion) > 0 ? '+' : '') + variacion + '%') + '</span></td>'
                        + '</tr>';
                }).join('')
                : UI.estadoTabla('Sin historial', 'Aún no hay compras de este artículo.', 'fa-solid fa-chart-line');
        } catch (error) {
            cuerpo.innerHTML = UI.estadoTabla('No se pudo cargar', error.message, 'fa-solid fa-triangle-exclamation');
        }

        abrirModal('modal-historial');
    }

    function conectarListado() {
        conectarBuscador();
        conectarFiltros();
        conectarAcciones();
        llenarFiltroProveedores();

        const pendienteAviso = leerSesion(AVISO_KEY);
        if (pendienteAviso) {
            aviso(pendienteAviso.tipo || 'info', pendienteAviso.mensaje, pendienteAviso.detalle);
            guardarSesion(AVISO_KEY, null);
        }

        const btnCrear = $('btn-crear-compra');
        if (btnCrear && !puede('create')) btnCrear.classList.add('d-none');
        const btnSugerir = $('btn-sugerir');
        if (btnSugerir && !puede('read')) btnSugerir.classList.add('d-none');
        const btnAlertas = $('btn-alertas-precio');
        if (btnAlertas && !puede('read')) btnAlertas.classList.add('d-none');

        const detalleEditar = $('detalle-editar');
        if (detalleEditar) {
            detalleEditar.addEventListener('click', function () {
                if (compraActual) abrirEditar(compraActual.id_compra);
            });
        }

        const detalleEliminar = $('detalle-eliminar');
        if (detalleEliminar) {
            detalleEliminar.addEventListener('click', function () {
                if (compraActual) eliminarCompra(compraActual.id_compra);
            });
        }

        const formEditar = $('form-editar');
        if (formEditar) formEditar.addEventListener('submit', guardarEdicion);

        if (btnSugerir) btnSugerir.addEventListener('click', function () {
            abrirModal('modal-sugerir');
            cargarSugerencias();
        });
        const btnActualizarSugerencias = $('btn-actualizar-sugerencias');
        if (btnActualizarSugerencias) btnActualizarSugerencias.addEventListener('click', cargarSugerencias);
        const btnPreparar = $('btn-sugerir-crear');
        if (btnPreparar) btnPreparar.addEventListener('click', prepararBorradorManual);

        const gruposSugerencia = $('sugerencia-grupos');
        if (gruposSugerencia) gruposSugerencia.addEventListener('click', function (evento) {
            const boton = evento.target.closest('button[data-grupo]');
            if (boton) crearCompraSugerida(Number(boton.dataset.grupo));
        });

        if (btnAlertas) btnAlertas.addEventListener('click', function () {
            abrirModal('modal-alertas');
            cargarAlertasPrecio();
        });
        const btnActualizarAlertas = $('btn-actualizar-alertas');
        if (btnActualizarAlertas) btnActualizarAlertas.addEventListener('click', cargarAlertasPrecio);

        document.addEventListener('click', function (evento) {
            const boton = evento.target.closest('button[data-historial]');
            if (boton) verHistorial(boton.dataset.historial);
        });

        cargar();
    }

    //---------------------------------------------------------//
    // MODO CREAR / EDITAR (formulario completo)
    //---------------------------------------------------------//
    function etiquetaArticulo(articulo) {
        const referencia = articulo.sku || articulo.codigo_barras || '';
        return referencia ? (articulo.nombre_articulo + ' — ' + referencia) : articulo.nombre_articulo;
    }

    async function llenarProveedores() {
        proveedores = lista(await API.get('/api/proveedores'));
    }

    function conectarBuscadorArticulo() {
        const input = $('buscar-articulo');
        const resultados = $('resultados-articulo');

        if (!input || !resultados) return;

        let timeout = null;

        input.addEventListener('input', function () {
            clearTimeout(timeout);
            const termino = input.value.trim().toLowerCase();

            if (termino.length < 2) {
                resultados.style.display = 'none';
                resultados.innerHTML = '';
                return;
            }

            timeout = setTimeout(function () {
                const encontrados = articulos.filter(function (a) {
                    return a.nombre_articulo.toLowerCase().indexOf(termino) >= 0
                        || (a.sku && String(a.sku).toLowerCase().indexOf(termino) >= 0)
                        || (a.codigo_barras && String(a.codigo_barras).toLowerCase().indexOf(termino) >= 0);
                }).slice(0, 10);

                if (!encontrados.length) {
                    resultados.innerHTML = '<div class="list-group-item text-muted small">No se encontraron artículos</div>';
                } else {
                    resultados.innerHTML = encontrados.map(function (a) {
                        const referencia = a.sku || a.codigo_barras || '';
                        const stock = numero(a.stock_actual);
                        const stockMin = numero(a.stock_minimo);
                        const stockBajo = stock <= stockMin && stockMin > 0;
                        const stockClass = stockBajo ? 'text-danger' : 'text-success';

                        return '<button type="button" class="list-group-item list-group-item-action" data-id="' + esc(a.id_articulo) + '">'
                            + '<div class="d-flex justify-content-between align-items-center">'
                            + '<div>'
                            + '<strong>' + esc(a.nombre_articulo) + '</strong>'
                            + (referencia ? '<small class="d-block text-muted">SKU: ' + esc(referencia) + '</small>' : '')
                            + '</div>'
                            + '<span class="badge ' + stockClass + '">Stock: ' + stock + '</span>'
                            + '</div>'
                            + '</button>';
                    }).join('');
                }
                resultados.style.display = 'block';
            }, 200);
        });

        resultados.addEventListener('click', function (evento) {
            const boton = evento.target.closest('button[data-id]');
            if (!boton) return;

            const id = boton.dataset.id;
            const articulo = articulos.find(function (a) { return String(a.id_articulo) === String(id); });

            if (articulo) {
                input.value = articulo.nombre_articulo;
                resultados.style.display = 'none';
                resultados.innerHTML = '';
                agregarArticulo();
            }
        });

        document.addEventListener('click', function (evento) {
            if (!input.contains(evento.target) && !resultados.contains(evento.target)) {
                resultados.style.display = 'none';
            }
        });
    }

    function conectarBuscadorProveedor() {
        const input = $('buscar-proveedor');
        const hidden = $('id_proveedor');
        const resultados = $('resultados-proveedor');
        const btnLimpiar = $('btn-limpiar-proveedor');

        if (!input || !resultados) return;

        let timeout = null;

        input.addEventListener('input', function () {
            clearTimeout(timeout);
            const termino = input.value.trim().toLowerCase();

            // Si el usuario edita el texto, el proveedor elegido deja de ser valido
            hidden.value = '';

            if (termino.length < 2) {
                resultados.style.display = 'none';
                resultados.innerHTML = '';
                return;
            }

            timeout = setTimeout(function () {
                const encontrados = proveedores.filter(function (p) {
                    return p.nombre_proveedor.toLowerCase().indexOf(termino) >= 0
                        || (p.numero_documento && String(p.numero_documento).toLowerCase().indexOf(termino) >= 0);
                });

                if (!encontrados.length) {
                    resultados.innerHTML = '<div class="list-group-item text-muted small">No se encontraron proveedores</div>';
                } else {
                    resultados.innerHTML = encontrados.map(function (p) {
                        return '<button type="button" class="list-group-item list-group-item-action" data-id="' + esc(p.id_proveedor) + '">'
                            + '<strong>' + esc(p.nombre_proveedor) + '</strong>'
                            + (p.numero_documento ? '<small class="d-block text-muted">' + esc(p.numero_documento) + '</small>' : '')
                            + '</button>';
                    }).join('');
                }
                resultados.style.display = 'block';
            }, 200);
        });

        resultados.addEventListener('click', function (evento) {
            const boton = evento.target.closest('button[data-id]');
            if (!boton) return;

            const id = boton.dataset.id;
            const proveedor = proveedores.find(function (p) { return String(p.id_proveedor) === String(id); });

            if (proveedor) {
                input.value = proveedor.nombre_proveedor;
                hidden.value = proveedor.id_proveedor;
                resultados.style.display = 'none';
                resultados.innerHTML = '';
            }
        });

        if (btnLimpiar) {
            btnLimpiar.addEventListener('click', function () {
                input.value = '';
                hidden.value = '';
                resultados.style.display = 'none';
                resultados.innerHTML = '';
                input.focus();
            });
        }

        document.addEventListener('click', function (evento) {
            if (!input.contains(evento.target) && !resultados.contains(evento.target)) {
                resultados.style.display = 'none';
            }
        });
    }

    async function llenarArticulos() {
        articulos = lista(await API.get('/api/articulos')).filter(function (a) { return a.activo !== false; });
        indiceArticulos = {};

        const datalist = $('lista-articulos');
        if (datalist) {
            datalist.innerHTML = articulos.map(function (articulo) {
                const etiqueta = etiquetaArticulo(articulo);
                indiceArticulos[etiqueta.toLowerCase()] = articulo;
                return '<option value="' + esc(etiqueta) + '"></option>';
            }).join('');
        }

        const contador = $('contador-articulos');
        if (contador) contador.textContent = articulos.length + ' artículos activos';
    }

    function buscarArticulo(termino) {
        const texto = String(termino || '').trim().toLowerCase();
        if (!texto) return null;

        if (indiceArticulos[texto]) return indiceArticulos[texto];

        const exacto = articulos.find(function (articulo) {
            return [articulo.nombre_articulo, articulo.sku, articulo.codigo_barras]
                .some(function (valor) { return String(valor || '').trim().toLowerCase() === texto; });
        });
        if (exacto) return exacto;

        return articulos.find(function (articulo) {
            return etiquetaArticulo(articulo).toLowerCase().indexOf(texto) >= 0;
        }) || null;
    }

    function lineaDesdeArticulo(articulo) {
        return {
            id_articulo: articulo.id_articulo,
            nombre_articulo: articulo.nombre_articulo,
            cantidad: 1,
            precio_unitario: numero(articulo.costo_promedio) || numero(articulo.precio_articulo),
            descuento: 0,
            tasa_iva: redondear(IVA_DEFAULT / 100, 4)
        };
    }

    function agregarArticulo() {
        const campo = $('buscar-articulo');
        const articulo = buscarArticulo(campo && campo.value);

        if (!articulo) {
            aviso('warning', 'No encontramos ese artículo', 'Prueba con el nombre, SKU o código de barras exacto.');
            return;
        }

        if (detalles.some(function (linea) { return String(linea.id_articulo) === String(articulo.id_articulo); })) {
            aviso('warning', 'Ese artículo ya está en la compra');
            return;
        }

        detalles.push(lineaDesdeArticulo(articulo));
        campo.value = '';
        renderDetalles();
        campo.focus();
    }

    function totalLinea(linea) {
        const bruto = numero(linea.cantidad) * numero(linea.precio_unitario);
        const descuento = Math.min(numero(linea.descuento), bruto);
        return Math.max(0, bruto - descuento) * (1 + numero(linea.tasa_iva));
    }

    function calcularTotales() {
        let subtotal = 0;
        let descuentos = 0;
        let impuesto = 0;

        detalles.forEach(function (linea) {
            const bruto = numero(linea.cantidad) * numero(linea.precio_unitario);
            const descuento = Math.min(numero(linea.descuento), bruto);
            subtotal += bruto;
            descuentos += descuento;
            impuesto += Math.max(0, bruto - descuento) * numero(linea.tasa_iva);
        });

        const base = Math.max(0, subtotal - descuentos);
        const globalInput = numero($('descuento_global') && $('descuento_global').value);
        const descuentoGlobal = Math.min(Math.max(0, globalInput), base);

        return {
            subtotal: redondear(subtotal, 2),
            descuentos: redondear(descuentos, 2),
            descuentoGlobal: redondear(descuentoGlobal, 2),
            impuesto: redondear(impuesto, 2),
            base: redondear(base, 2),
            total: redondear(base + impuesto - descuentoGlobal, 2),
            excede: globalInput > base
        };
    }

    function actualizarTotales() {
        const totales = calcularTotales();
        const campos = {
            'crear-subtotal': totales.subtotal,
            'crear-descuento': totales.descuentos,
            'crear-descuento-global': totales.descuentoGlobal,
            'crear-iva': totales.impuesto,
            'crear-total': totales.total
        };

        Object.keys(campos).forEach(function (id) {
            const elemento = $(id);
            if (elemento) elemento.textContent = pesos(campos[id]);
        });

        const descuentoInput = $('descuento_global');
        if (descuentoInput) descuentoInput.classList.toggle('is-invalid', totales.excede);
    }

    function renderDetalles() {
        const cuerpo = $('tbody-detalles');
        if (!cuerpo) return;

        if (!detalles.length) {
            cuerpo.innerHTML = '<tr><td colspan="7" class="table-state">Agrega al menos un artículo.</td></tr>';
            actualizarTotales();
            return;
        }

        const tasasBase = [0, 0.05, redondear(IVA_DEFAULT / 100, 4)];

        cuerpo.innerHTML = detalles.map(function (linea, indice) {
            // Si la linea trae una tasa distinta (calculada de la BD) tambien se ofrece
            const tasas = tasasBase.concat(tasasBase.indexOf(numero(linea.tasa_iva)) < 0 ? [numero(linea.tasa_iva)] : [])
                .filter(function (valor, i, arreglo) { return arreglo.indexOf(valor) === i; });

            const opcionesIva = tasas.map(function (tasa) {
                return '<option value="' + tasa + '"' + (numero(linea.tasa_iva) === tasa ? ' selected' : '') + '>'
                    + redondear(tasa * 100, 1) + '%</option>';
            }).join('');

            return '<tr data-indice="' + indice + '">'
                + '<td class="fw-semibold">' + esc(linea.nombre_articulo || nombreArticuloConocido(linea.id_articulo)) + '</td>'
                + '<td><input type="number" class="form-control form-control-sm linea-cantidad" data-indice="' + indice + '"'
                + ' min="0.01" step="0.01" value="' + numero(linea.cantidad) + '" required></td>'
                + '<td><input type="number" class="form-control form-control-sm linea-precio" data-indice="' + indice + '"'
                + ' min="0" step="0.01" value="' + numero(linea.precio_unitario) + '" required></td>'
                + '<td><input type="number" class="form-control form-control-sm linea-descuento" data-indice="' + indice + '"'
                + ' min="0" step="0.01" value="' + numero(linea.descuento) + '"></td>'
                + '<td><select class="form-select form-select-sm linea-iva" data-indice="' + indice + '">'
                + opcionesIva + '</select></td>'
                + '<td class="text-end fw-semibold" data-total="' + indice + '">' + pesos(totalLinea(linea)) + '</td>'
                + '<td class="text-center"><button type="button" class="btn btn-sm btn-outline-danger btn-quitar-linea"'
                + ' data-indice="' + indice + '" title="Quitar línea"><i class="fas fa-times"></i></button></td>'
                + '</tr>';
        }).join('');

        actualizarTotales();
    }

    function actualizarLinea(input) {
        const indice = Number(input.dataset.indice);
        const linea = detalles[indice];
        if (!linea) return;

        if (input.classList.contains('linea-cantidad')) linea.cantidad = Math.max(0, numero(input.value));
        if (input.classList.contains('linea-precio')) linea.precio_unitario = Math.max(0, numero(input.value));
        if (input.classList.contains('linea-descuento')) linea.descuento = Math.max(0, numero(input.value));
        if (input.classList.contains('linea-iva')) linea.tasa_iva = numero(input.value);

        const celda = document.querySelector('[data-total="' + indice + '"]');
        if (celda) celda.textContent = pesos(totalLinea(linea));
        actualizarTotales();
    }

    function conectarDetalles() {
        const cuerpo = $('tbody-detalles');
        if (!cuerpo) return;

        cuerpo.addEventListener('input', function (evento) {
            if (evento.target.matches('.linea-cantidad, .linea-precio, .linea-descuento')) actualizarLinea(evento.target);
        });
        cuerpo.addEventListener('change', function (evento) {
            if (evento.target.matches('.linea-iva')) actualizarLinea(evento.target);
        });
        cuerpo.addEventListener('click', function (evento) {
            const boton = evento.target.closest('.btn-quitar-linea');
            if (!boton) return;
            detalles.splice(Number(boton.dataset.indice), 1);
            renderDetalles();
        });
    }

    async function cargarParaEditar(id) {
        const respuesta = await API.get('/api/compras', { query: { id_compra: id } });
        const compra = dato(respuesta);

        if (!compra) {
            aviso('danger', 'La compra indicada no existe');
            return;
        }

        if (compra.estado !== 'BORRADOR') {
            aviso('warning', 'Solo se pueden editar los artículos de compras en BORRADOR', 'La compra está en estado ' + compra.estado + '.');
            const boton = $('btn-guardar-compra');
            if (boton) boton.disabled = true;
        }

        $('compra-id').value = compra.id_compra;
        $('id_proveedor').value = compra.id_proveedor;

        const proveedor = proveedores.find(function (p) { return String(p.id_proveedor) === String(compra.id_proveedor); });
        if (proveedor && $('buscar-proveedor')) {
            $('buscar-proveedor').value = proveedor.nombre_proveedor;
        }

        $('numero_factura').value = compra.numero_factura || '';
        $('fecha_compra').value = String(compra.fecha_compra || '').slice(0, 10);
        $('descuento_global').value = descuentoGlobalDe(compra);
        $('observaciones').value = compra.observaciones || '';

        detalles = (compra.detalles || []).map(function (linea) {
            return {
                id_articulo: linea.id_articulo,
                nombre_articulo: nombreArticulo(linea),
                cantidad: numero(linea.cantidad),
                precio_unitario: numero(linea.precio_unitario),
                descuento: numero(linea.descuento),
                tasa_iva: tasaDe(linea)
            };
        });
    }

    function aplicarSugerenciaGuardada() {
        const borrador = leerSesion(SUGERENCIA_KEY);
        if (!borrador) return;

        if (borrador.id_proveedor) {
            $('id_proveedor').value = borrador.id_proveedor;
            const proveedor = proveedores.find(function (p) { return String(p.id_proveedor) === String(borrador.id_proveedor); });
            if (proveedor && $('buscar-proveedor')) {
                $('buscar-proveedor').value = proveedor.nombre_proveedor;
            }
        }
        $('descuento_global').value = 0;
        $('observaciones').value = 'Compra sugerida por stock bajo';

        detalles = (borrador.detalles || []).map(function (linea) {
            const articulo = articuloPorId(linea.id_articulo);
            return {
                id_articulo: linea.id_articulo,
                nombre_articulo: linea.nombre_articulo || (articulo && articulo.nombre_articulo) || nombreArticuloConocido(linea.id_articulo),
                cantidad: numero(linea.cantidad),
                precio_unitario: numero(linea.precio_unitario),
                descuento: numero(linea.descuento),
                tasa_iva: numero(linea.tasa_iva) || redondear(IVA_DEFAULT / 100, 4)
            };
        });

        guardarSesion(SUGERENCIA_KEY, null);
    }

    async function cargarCategorias() {
        const select = $('art-categoria');
        if (!select) return;

        try {
            const respuesta = await API.get('/api/categorias');
            const categorias = lista(respuesta).filter(function (c) {
                return c.estado !== false && !c.fecha_eliminacion
                    && (!c.tipo || ['ARTICULO', 'AMBOS'].indexOf(c.tipo) >= 0);
            });
            select.innerHTML = '<option value="">Sin categoría</option>' + categorias.map(function (c) {
                return '<option value="' + esc(c.id_categoria) + '">' + esc(c.nombre || c.nombre_categoria) + '</option>';
            }).join('');
            const grupo = $('grupo-categoria');
            if (grupo) grupo.classList.toggle('d-none', categorias.length === 0);
        } catch (error) {
            const grupo = $('grupo-categoria');
            if (grupo) grupo.classList.add('d-none');
        }
    }

    async function cargarUnidades() {
        const select = $('art-unidad');
        if (!select) return;

        try {
            const unidades = lista(await API.get('/api/unidades')).filter(function (u) {
                return u.estado !== false && !u.fecha_eliminacion;
            });

            select.innerHTML = '<option value="">Seleccione una unidad</option>' + unidades.map(function (u) {
                const texto = u.abreviatura || u.nombre;
                return '<option value="' + esc(u.id_unidad) + '" data-texto="' + esc(texto) + '">'
                    + esc(u.nombre) + ' (' + esc(texto) + ')</option>';
            }).join('');
        } catch (error) {
            console.error('Error al cargar unidades:', error);
        }
    }

    function sincronizarUnidad() {
        const select = $('art-unidad');
        const oculto = $('art-unidad-texto');
        if (!select || !oculto) return;

        const opcion = select.options[select.selectedIndex];
        oculto.value = opcion && opcion.dataset.texto ? opcion.dataset.texto : '';
    }

    function conectarNa(inputId, checkId) {
        const input = $(inputId);
        const check = $(checkId);
        if (!input || !check) return;

        input.addEventListener('input', function () {
            if (check.checked) {
                check.checked = false;
                input.readOnly = false;
            }
        });

        check.addEventListener('change', function () {
            if (check.checked) {
                input.dataset.valor = input.value;
                input.value = 'N/A';
                input.readOnly = true;
            } else {
                input.value = input.dataset.valor || '';
                input.readOnly = false;
            }
        });
    }

    function aplicarNa(inputId, checkId) {
        const input = $(inputId);
        const check = $(checkId);
        if (!input || !check) return;

        check.checked = false;
        input.readOnly = false;
        input.dataset.valor = '';
        input.value = '';
    }

    function valorNa(inputId, checkId) {
        const input = $(inputId);
        const check = $(checkId);
        if (check && check.checked) return null;
        const texto = input ? input.value.trim() : '';
        return texto && texto.toUpperCase() !== 'N/A' ? texto : null;
    }

    function abrirModalArticulo() {
        const form = $('form-articulo');
        if (form) {
            form.reset();
            form.classList.remove('was-validated');
        }
        sincronizarUnidad();
        aplicarNa('art-sku', 'sku-na');
        aplicarNa('art-codigo-barras', 'codigo-na');
        abrirModal('modal-articulo');
    }

    async function guardarArticulo(evento) {
        evento.preventDefault();
        evento.stopPropagation();

        const form = $('form-articulo');
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const nombre = $('art-nombre').value.trim();
        const unidad = $('art-unidad-texto').value.trim();
        const nuevo = {
            nombre_articulo: nombre,
            unidad: unidad,
            id_unidad: $('art-unidad').value || null,
            sku: valorNa('art-sku', 'sku-na'),
            codigo_barras: valorNa('art-codigo-barras', 'codigo-na'),
            id_categoria: $('art-categoria').value || null,
            precio_articulo: numero($('art-precio').value) || 0,
            stock_minimo: numero($('art-stock-min').value) || 0,
            descripcion: $('art-descripcion').value.trim() || null,
            controla_vencimiento: $('art-controla-vencimiento').checked,
            permite_stock_negativo: $('art-stock-negativo').checked,
            activo: true
        };

        const repetido = detalles.some(function (linea) {
            const otro = linea.nuevo_articulo || linea;
            return String(otro.nombre_articulo || '').trim().toLowerCase() === nombre.toLowerCase();
        });

        if (repetido) {
            aviso('warning', 'Ese artículo ya está en la compra');
            return;
        }

        detalles.push({
            nombre_articulo: nombre,
            nuevo_articulo: nuevo,
            cantidad: 1,
            precio_unitario: numero(nuevo.precio_articulo),
            descuento: 0,
            tasa_iva: redondear(IVA_DEFAULT / 100, 4)
        });

        cerrarModal('modal-articulo');
        renderDetalles();
        aviso('success', 'Artículo agregado a la compra', 'Se creará en el inventario al guardar la compra.');
    }

    async function guardarCompra(evento) {
        evento.preventDefault();
        evento.stopPropagation();
        if (window.UI && typeof UI.limpiarAlertas === 'function') UI.limpiarAlertas();

        const form = $('form-compra');
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const idProveedor = $('id_proveedor').value;
        if (!idProveedor) {
            aviso('warning', 'Selecciona un proveedor de la lista');
            return;
        }

        if (!detalles.length) {
            aviso('warning', 'Agrega al menos un artículo');
            return;
        }

        const vistos = new Set();
        for (const linea of detalles) {
            if (!(numero(linea.cantidad) > 0)) {
                aviso('warning', 'La cantidad de cada línea debe ser mayor que cero');
                return;
            }
            if (numero(linea.precio_unitario) < 0 || numero(linea.descuento) < 0) {
                aviso('warning', 'Precio y descuento no pueden ser negativos');
                return;
            }
            if (numero(linea.descuento) > numero(linea.cantidad) * numero(linea.precio_unitario)) {
                aviso('warning', 'El descuento no puede superar el subtotal de la línea');
                return;
            }
            if (!linea.id_articulo && !linea.nuevo_articulo) {
                aviso('warning', 'Cada línea debe tener un artículo existente o uno nuevo');
                return;
            }
            if (linea.nuevo_articulo
                && (!String(linea.nuevo_articulo.nombre_articulo || '').trim()
                    || !String(linea.nuevo_articulo.unidad || '').trim())) {
                aviso('warning', 'El nombre y la unidad del artículo nuevo son obligatorios');
                return;
            }

            const clave = linea.id_articulo
                ? String(linea.id_articulo)
                : 'nuevo:' + String(linea.nuevo_articulo.nombre_articulo).trim().toLowerCase();

            if (vistos.has(clave)) {
                aviso('warning', 'La compra no puede repetir el mismo artículo');
                return;
            }
            vistos.add(clave);
        }

        const totales = calcularTotales();
        if (totales.excede) {
            aviso('warning', 'El descuento global no puede superar el subtotal menos los descuentos por línea');
            return;
        }

        const datos = {
            action: editandoId ? 'editar' : 'crear',
            id_proveedor: idProveedor,
            numero_factura: $('numero_factura').value.trim() || null,
            fecha_compra: $('fecha_compra').value,
            observaciones: $('observaciones').value.trim() || null,
            descuento_global: totales.descuentoGlobal,
            detalles: detalles.map(function (linea) {
                const detalle = {
                    id_articulo: linea.id_articulo,
                    cantidad: redondear(numero(linea.cantidad), 4),
                    precio_unitario: redondear(numero(linea.precio_unitario), 2),
                    descuento: redondear(numero(linea.descuento), 2),
                    tasa_iva: redondear(numero(linea.tasa_iva), 4)
                };

                if (linea.nuevo_articulo) detalle.nuevo_articulo = linea.nuevo_articulo;

                return detalle;
            })
        };

        if (editandoId) datos.id_compra = editandoId;

        const boton = $('btn-guardar-compra');
        const htmlOriginal = boton ? boton.innerHTML : '';
        if (boton) {
            boton.disabled = true;
            boton.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
        }

        try {
            const respuesta = await API.post('/api/compras', datos);
            const dataRespuesta = dato(respuesta) || {};
            const idCompra = dataRespuesta.id_compra || editandoId;

            const archivoInput = $('archivo_factura');
            const archivo = archivoInput && archivoInput.files[0];

            // El PDF es un paso aparte: si falla, la compra ya esta guardada y se avisa en el listado
            if (idCompra && archivo) {
                const errorPdf = await subirFacturaPDF(idCompra, archivo);
                guardarSesion(AVISO_KEY, errorPdf
                    ? { tipo: 'warning', mensaje: 'Compra #' + idCompra + ' guardada, pero no se pudo subir la factura PDF', detalle: errorPdf }
                    : { tipo: 'success', mensaje: 'Compra #' + idCompra + ' guardada con su factura PDF' });
            } else {
                guardarSesion(AVISO_KEY, { tipo: 'success', mensaje: respuesta.message || 'Compra guardada correctamente' });
            }

            window.location.href = 'view_compras.html';
        } catch (error) {
            aviso('danger', 'No se pudo guardar la compra', error.message);
            if (boton) {
                boton.disabled = false;
                boton.innerHTML = htmlOriginal;
            }
        }
    }

    async function conectarCreacion() {
        const form = $('form-compra');
        if (!form) return;

        const parametros = new URLSearchParams(window.location.search);
        editandoId = parametros.get('editar') || null;

        if (!puede(editandoId ? 'update' : 'create')) {
            const tarjeta = form.closest('.card');
            if (tarjeta) tarjeta.classList.add('d-none');
            aviso('warning', editandoId ? 'No tienes permiso para editar compras' : 'No tienes permiso para crear compras');
            return;
        }

        $('modo-titulo').textContent = editandoId ? 'Editar compra' : 'Nueva compra';
        $('modo-migas').textContent = editandoId ? 'Editar' : 'Crear';
        $('btn-guardar-texto').textContent = editandoId ? 'Guardar cambios' : 'Guardar compra';
        $('fecha_compra').value = hoyISO();

        try {
            await Promise.all([llenarProveedores(), llenarArticulos(), cargarCategorias(), cargarUnidades()]);
        } catch (error) {
            aviso('warning', 'No se pudieron cargar los catálogos', error.message);
        }

        conectarBuscadorProveedor();

        const idProveedorUrl = parametros.get('id_proveedor');
        if (idProveedorUrl) {
            $('id_proveedor').value = idProveedorUrl;
            const proveedor = proveedores.find(function (p) { return String(p.id_proveedor) === String(idProveedorUrl); });
            if (proveedor && $('buscar-proveedor')) {
                $('buscar-proveedor').value = proveedor.nombre_proveedor;
            }
        }

        try {
            if (editandoId) await cargarParaEditar(editandoId);
            if (parametros.get('sugerencia')) aplicarSugerenciaGuardada();
        } catch (error) {
            aviso('danger', 'No se pudo cargar la compra', error.message);
        }

        renderDetalles();
        conectarDetalles();
        conectarBuscadorArticulo();

        form.addEventListener('submit', guardarCompra);
        form.addEventListener('reset', function () {
            setTimeout(function () {
                editandoId = null;
                $('compra-id').value = '';
                $('fecha_compra').value = hoyISO();
                $('descuento_global').value = 0;
                detalles = [];
                renderDetalles();
                form.classList.remove('was-validated');
                if ($('buscar-proveedor')) {
                    $('buscar-proveedor').value = '';
                    $('id_proveedor').value = '';
                }
            }, 0);
        });

        const buscador = $('buscar-articulo');
        if (buscador) {
            buscador.addEventListener('keydown', function (evento) {
                if (evento.key === 'Enter') {
                    evento.preventDefault();
                    agregarArticulo();
                }
            });
        }
        const botonAgregar = $('btn-agregar-articulo');
        if (botonAgregar) botonAgregar.addEventListener('click', agregarArticulo);

        const btnCrearArticulo = $('btn-crear-articulo');
        if (btnCrearArticulo) btnCrearArticulo.addEventListener('click', abrirModalArticulo);

        const formArticulo = $('form-articulo');
        if (formArticulo) formArticulo.addEventListener('submit', guardarArticulo);
        if ($('art-unidad')) $('art-unidad').addEventListener('change', sincronizarUnidad);
        conectarNa('art-sku', 'sku-na');
        conectarNa('art-codigo-barras', 'codigo-na');

        const descuentoInput = $('descuento_global');
        if (descuentoInput) descuentoInput.addEventListener('input', actualizarTotales);

        actualizarTotales();
    }

    //---------------------------------------------------------//
    // Funciones expuestas para compras_detalles.js
    //---------------------------------------------------------//
    window.ComprasUI = {
        abrirRecepcion: abrirRecepcion,
        abrirCancelar: abrirCancelar,
        confirmarRecepcion: confirmarRecepcion,
        confirmarCancelacion: confirmarCancelacion
    };

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    Layout.ready.then(function () {
        if ($('tbody-compras')) conectarListado();
        if ($('form-compra')) conectarCreacion();
    });

})();