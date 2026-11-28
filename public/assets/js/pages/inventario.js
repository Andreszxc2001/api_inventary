/**
 * ============================================================
 *  Inventario  (conectado al backend)
 * ============================================================
 *  Entidad: /api/articulos (insumos)
 *  - Lista existencias reales
 *  - Metricas: total, stock OK, stock bajo, agotados
 *  - Buscador en cliente
 *  - Movimiento manual (AJUSTE_ENTRADA / AJUSTE_SALIDA)
 *  - Alta de insumo
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');

    let articulos = [];
    let categorias = [];
    let unidades = [];

    function $(id) { return document.getElementById(id); }

    //---------------------------------------------------------//
    // Badge de estado segun stock vs minimo
    //---------------------------------------------------------//
    function badgeEstado(stock, minimo) {
        if (stock <= 0) {
            return '<span class="badge bg-danger"><i class="fas fa-circle-xmark me-1"></i> Agotado</span>';
        }
        if (stock <= minimo) {
            return '<span class="badge bg-warning text-dark"><i class="fas fa-triangle-exclamation me-1"></i> Stock bajo</span>';
        }
        return '<span class="badge bg-success"><i class="fas fa-circle-check me-1"></i> OK</span>';
    }

    //---------------------------------------------------------//
    // HTML de una fila
    //---------------------------------------------------------//
    function filaHtml(a) {
        const stock = Number(a.stock_actual) || 0;
        const minimo = Number(a.stock_minimo) || 0;
        const categoria = a.categorias ? a.categorias.nombre : 'Sin categoría';
        const unidad = (a.unidades_medida && a.unidades_medida.abreviatura) || a.unidad || '';
        const fecha = a.fecha_actualizacion || a.fecha_creacion;
        const fechaTxt = fecha ? UI.fecha(fecha) : '—';

        return '<tr data-id="' + esc(a.id_articulo) + '" data-stock="' + stock + '" data-minimo="' + minimo + '">'
            + '<td>'
            + '  <span class="fw-bold">' + esc(a.nombre_articulo) + '</span>'
            + '  <small class="d-block text-muted">' + esc(a.descripcion || unidad || 'Insumo') + '</small>'
            + '</td>'
            + '<td class="d-none d-md-table-cell"><span class="badge bg-primary-light text-primary">' + esc(categoria) + '</span></td>'
            + '<td class="text-center fw-semibold">' + nf.format(stock) + (unidad ? ' <small class="text-muted">' + esc(unidad) + '</small>' : '') + '</td>'
            + '<td class="text-center d-none d-lg-table-cell">' + nf.format(minimo) + '</td>'
            + '<td class="text-muted small text-nowrap d-none d-xl-table-cell">' + esc(fechaTxt) + '</td>'
            + '<td>' + badgeEstado(stock, minimo) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Registrar entrada"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-movimiento"'
            + '            data-tipo="Entrada" data-id="' + esc(a.id_articulo) + '">'
            + '      <i class="fas fa-arrow-down"></i></button>'
            + '    <button type="button" class="btn btn-outline-danger" title="Registrar salida"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-movimiento"'
            + '            data-tipo="Salida" data-id="' + esc(a.id_articulo) + '">'
            + '      <i class="fas fa-arrow-up"></i></button>'
            + '  </div>'
            + '</td>'
            + '</tr>';
    }

    //---------------------------------------------------------//
    // Render de la tabla
    //---------------------------------------------------------//
    function render() {
        const cuerpo = $('tbody-inventario');
        if (!cuerpo) return;

        if (!articulos.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin insumos registrados',
                'Crea el primer insumo para empezar a controlar el stock.',
                'fa-solid fa-box-open'
            );
        } else {
            cuerpo.innerHTML = articulos.map(filaHtml).join('');
        }

        aplicarFiltro();
        actualizarMetricas();
    }

    //---------------------------------------------------------//
    // Tarjetas de metricas
    //---------------------------------------------------------//
    function actualizarMetricas() {
        let ok = 0;
        let bajos = 0;
        let agotados = 0;

        articulos.forEach(function (a) {
            const stock = Number(a.stock_actual) || 0;
            const minimo = Number(a.stock_minimo) || 0;

            if (stock <= 0) agotados++;
            else if (stock <= minimo) bajos++;
            else ok++;
        });

        pintar('m-productos', articulos.length);
        pintar('m-stock-ok', ok);
        pintar('m-stock-bajo', bajos);
        pintar('m-agotados', agotados);
    }

    function pintar(id, valor) {
        const el = $(id);
        if (el) el.textContent = valor;
    }

    //---------------------------------------------------------//
    // Contador y buscador
    //---------------------------------------------------------//
    function aplicarFiltro() {
        const cuerpo = $('tbody-inventario');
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
            if (!articulos.length) {
                contador.textContent = '0 insumos en inventario';
            } else if (termino) {
                contador.textContent = visibles + ' de ' + articulos.length + ' insumos';
            } else {
                contador.textContent = articulos.length + ' insumos en inventario';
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
    // Select del modal de movimiento
    //---------------------------------------------------------//
    function llenarSelectMovimiento() {
        const select = $('select-producto');
        if (!select) return;

        const actual = select.value;
        select.innerHTML = articulos.map(function (a) {
            return '<option value="' + esc(a.id_articulo) + '">' + esc(a.nombre_articulo) + '</option>';
        }).join('');

        if (actual && articulos.some(function (a) { return String(a.id_articulo) === String(actual); })) {
            select.value = actual;
        }
    }

    //---------------------------------------------------------//
    // Modal movimiento
    //---------------------------------------------------------//
    function conectarMovimiento() {
        const modal = $('modal-movimiento');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const selectProducto = $('select-producto');
            const selectTipo = $('select-tipo');

            if (selectProducto && boton.dataset.id) selectProducto.value = boton.dataset.id;
            if (selectTipo && boton.dataset.tipo) selectTipo.value = boton.dataset.tipo;
        });

        const form = $('form-movimiento');
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const idArticulo = form.elements.producto.value;
            const tipo = form.elements.tipo.value === 'Salida' ? 'AJUSTE_SALIDA' : 'AJUSTE_ENTRADA';
            const cantidad = Number(form.elements.cantidad.value || 0);
            const observacion = (form.elements.motivo.value || '').trim() || null;

            if (!idArticulo) {
                UI.alerta('warning', 'Selecciona un insumo.');
                return;
            }

            if (!(cantidad > 0)) {
                UI.alerta('warning', 'La cantidad debe ser mayor que cero.');
                return;
            }

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Registrando...';
            }

            try {
                const r = await API.post('/api/articulos', {
                    action: 'ajustar_stock',
                    id_articulo: idArticulo,
                    cantidad: cantidad,
                    tipo_movimiento: tipo,
                    observacion: observacion
                });

                UI.alerta('success', r.message || 'Movimiento registrado correctamente');
                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();
                form.reset();
                await cargar();
            } catch (error) {
                UI.alerta('danger', error.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = htmlOriginal;
                }
            }
        });
    }

    //---------------------------------------------------------//
    // Catalogos para el alta de insumo
    //---------------------------------------------------------//
    async function cargarCatalogos() {
        const resultados = await Promise.all([
            API.get('/api/categorias', { query: { tipo: 'ARTICULO' } }).catch(function () { return { data: [] }; }),
            API.get('/api/categorias', { query: { tipo: 'AMBOS' } }).catch(function () { return { data: [] }; }),
            API.get('/api/unidades').catch(function () { return { data: [] }; })
        ]);

        categorias = (resultados[0].data || []).concat(resultados[1].data || []);
        unidades = resultados[2].data || [];

        const selectCat = $('insumo-categoria');
        if (selectCat) {
            selectCat.innerHTML = '<option value="">Sin categoría</option>'
                + categorias.map(function (c) {
                    return '<option value="' + esc(c.id_categoria) + '">' + esc(c.nombre) + '</option>';
                }).join('');
        }

        const selectUnidad = $('insumo-unidad');
        if (selectUnidad) {
            selectUnidad.innerHTML = unidades.map(function (u) {
                return '<option value="' + esc(u.id_unidad) + '">' + esc(u.nombre + ' (' + u.abreviatura + ')') + '</option>';
            }).join('');

            const unidadBase = unidades.find(function (u) { return u.abreviatura === 'und'; });
            if (unidadBase) selectUnidad.value = String(unidadBase.id_unidad);
        }
    }

    //---------------------------------------------------------//
    // Alta de insumo
    //---------------------------------------------------------//
    function conectarAlta() {
        const form = $('form-insumo');
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();
            e.stopPropagation();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const datos = {
                action: 'crear',
                nombre_articulo: form.elements.nombre_articulo.value.trim(),
                descripcion: form.elements.descripcion.value.trim() || null,
                id_categoria: form.elements.id_categoria.value || null,
                id_unidad: form.elements.id_unidad.value || null,
                precio_articulo: Number(form.elements.precio_articulo.value || 0),
                stock_minimo: Number(form.elements.stock_minimo.value || 0)
            };

            const stockInicial = Number(form.elements.stock_inicial.value || 0);

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
            }

            try {
                const r = await API.post('/api/articulos', datos);
                const id = r.data && r.data.id_articulo;

                if (stockInicial > 0 && id) {
                    await API.post('/api/articulos', {
                        action: 'ajustar_stock',
                        id_articulo: id,
                        cantidad: stockInicial,
                        tipo_movimiento: 'AJUSTE_ENTRADA',
                        observacion: 'Stock inicial'
                    });
                }

                UI.alerta('success', r.message || 'Insumo creado correctamente');
                const instancia = bootstrap.Modal.getInstance($('modal-insumo'));
                if (instancia) instancia.hide();
                form.reset();
                form.classList.remove('was-validated');
                await cargar();
            } catch (error) {
                UI.alerta('danger', error.message);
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
        const cuerpo = $('tbody-inventario');
        if (cuerpo) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Cargando inventario...', '', 'fa-solid fa-spinner fa-spin'
            );
        }

        try {
            const r = await API.get('/api/articulos');
            articulos = Array.isArray(r.data) ? r.data : [];
        } catch (error) {
            articulos = [];
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudo cargar el inventario', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            actualizarMetricas();
            UI.alerta('danger', 'Error al cargar inventario: ' + error.message);
            return;
        }

        render();
        llenarSelectMovimiento();
    }

    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        conectarBuscador();
        conectarMovimiento();
        conectarAlta();
        await cargarCatalogos().catch(function () {});
        await cargar();
    });

})();
