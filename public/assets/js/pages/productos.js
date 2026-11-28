/**
 * ============================================================
 *  Productos  (conectado al backend)
 * ============================================================
 *  Entidad: /api/productos
 *  - Lista real de productos
 *  - Crear / editar / eliminar (logico)
 *  - Buscador en cliente
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');

    let productos = [];
    let categorias = [];

    function $(id) { return document.getElementById(id); }

    function pesos(valor) {
        return '$ ' + nf.format(Number(valor) || 0);
    }

    //---------------------------------------------------------//
    // Badge de estado (stock + activo)
    //---------------------------------------------------------//
    function controlaStock(p) {
        return p.controla_stock_terminado === true || p.tipo_producto === 'ELABORADO';
    }

    function badgeEstado(p) {
        if (p.activo === false || p.disponible === false) {
            return '<span class="badge bg-secondary"><i class="fas fa-circle-xmark me-1"></i> Inactivo</span>';
        }

        if (!controlaStock(p)) {
            return '<span class="badge bg-success"><i class="fas fa-circle-check me-1"></i> Disponible</span>';
        }

        const stock = Number(p.stock_actual) || 0;
        const minimo = Number(p.stock_minimo) || 0;

        if (stock <= 0) {
            return '<span class="badge bg-danger"><i class="fas fa-circle-xmark me-1"></i> Agotado</span>';
        }
        if (stock <= minimo) {
            return '<span class="badge bg-warning text-dark"><i class="fas fa-triangle-exclamation me-1"></i> Stock bajo</span>';
        }
        return '<span class="badge bg-success"><i class="fas fa-circle-check me-1"></i> Activo</span>';
    }

    function nombreCategoria(p) {
        if (p.categorias && p.categorias.nombre) return p.categorias.nombre;
        const c = categorias.find(function (item) {
            return String(item.id_categoria) === String(p.id_categoria);
        });
        return c ? c.nombre : 'Sin categoría';
    }

    //---------------------------------------------------------//
    // Fila de tabla
    //---------------------------------------------------------//
    function filaHtml(p) {
        const id = esc(p.id_producto);
        const nombre = esc(p.nombre_producto);
        const categoria = esc(p.id_categoria || '');
        const tipo = esc(p.tipo_producto || 'PREPARADO');
        const disponible = p.disponible === false ? 'false' : 'true';
        const descripcion = esc(p.descripcion || '');
        const precioVenta = Number(p.precio_venta) || 0;
        const stockMinimo = Number(p.stock_minimo) || 0;
        const stock = Number(p.stock_actual) || 0;
        const costo = Number(p.costo_preparacion) || 0;

        return '<tr data-id="' + id + '">'
            + '<td>'
            + '  <span class="fw-bold">' + nombre + '</span>'
            + '  <small class="d-block text-muted">' + (descripcion || tipo) + '</small>'
            + '</td>'
            + '<td class="d-none d-md-table-cell"><span class="badge bg-primary-light text-primary">' + esc(nombreCategoria(p)) + '</span></td>'
            + '<td class="d-none d-lg-table-cell text-nowrap">' + pesos(costo) + '</td>'
            + '<td class="fw-semibold text-nowrap">' + pesos(precioVenta) + '</td>'
            + '<td class="d-none d-xl-table-cell text-center">' + (controlaStock(p) ? nf.format(stock) : '—') + '</td>'
            + '<td>' + badgeEstado(p) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Editar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-editar"'
            + '            data-id="' + id + '" data-nombre="' + nombre + '" data-categoria="' + categoria + '"'
            + '            data-precio-venta="' + precioVenta + '" data-stock-minimo="' + stockMinimo + '"'
            + '            data-tipo-producto="' + tipo + '" data-disponible="' + disponible + '"'
            + '            data-descripcion="' + descripcion + '">'
            + '      <i class="fas fa-edit"></i></button>'
            + '    <button type="button" class="btn btn-outline-danger" title="Eliminar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar"'
            + '            data-id="' + id + '" data-nombre="' + nombre + '">'
            + '      <i class="fas fa-trash"></i></button>'
            + '  </div>'
            + '</td>'
            + '</tr>';
    }

    //---------------------------------------------------------//
    // Render / buscador / contador
    //---------------------------------------------------------//
    function render() {
        const cuerpo = $('tbody-productos');
        if (!cuerpo) return;

        if (!productos.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin productos registrados',
                'Usa el formulario de arriba para registrar el primero.',
                'fa-solid fa-box-open'
            );
        } else {
            cuerpo.innerHTML = productos.map(filaHtml).join('');
        }

        aplicarFiltro();
    }

    function aplicarFiltro() {
        const cuerpo = $('tbody-productos');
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
            if (!productos.length) {
                contador.textContent = '0 productos registrados';
            } else if (termino) {
                contador.textContent = visibles + ' de ' + productos.length + ' productos';
            } else {
                contador.textContent = productos.length + ' productos registrados';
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
    // Categorias en selects
    //---------------------------------------------------------//
    function llenarCategorias(select, valor) {
        if (!select) return;

        select.innerHTML = '<option value="">Sin categoría</option>'
            + categorias.map(function (c) {
                const selected = String(c.id_categoria) === String(valor) ? ' selected' : '';
                return '<option value="' + esc(c.id_categoria) + '"' + selected + '>' + esc(c.nombre) + '</option>';
            }).join('');

        if (valor) select.value = String(valor);
    }

    async function cargarCategorias() {
        const resultados = await Promise.all([
            API.get('/api/categorias', { query: { tipo: 'PRODUCTO' } }).catch(function () { return { data: [] }; }),
            API.get('/api/categorias', { query: { tipo: 'AMBOS' } }).catch(function () { return { data: [] }; })
        ]);

        categorias = (resultados[0].data || []).concat(resultados[1].data || []);

        const form = $('form-producto');
        if (form && form.elements.categoria) llenarCategorias(form.elements.categoria, '');
    }

    //---------------------------------------------------------//
    // Altas
    //---------------------------------------------------------//
    function conectarFormulario() {
        const form = $('form-producto');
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
                nombre_producto: form.elements.nombre_producto.value.trim(),
                precio_venta: Number(form.elements.precio_venta.value || 0),
                stock_minimo: Number(form.elements.stock_minimo.value || 0),
                descripcion: (form.elements.descripcion_producto.value || '').trim() || null,
                id_categoria: form.elements.categoria.value || null,
                tipo_producto: form.elements.tipo_producto.value,
                disponible: form.elements.disponible.value
            };

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
            }

            try {
                const r = await API.post('/api/productos', datos);
                UI.alerta('success', r.message || 'Producto creado correctamente');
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
    // Editar
    //---------------------------------------------------------//
    function conectarEditar() {
        const modal = $('modal-editar');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            const form = $('form-editar');
            if (!boton || !form) return;

            const datos = boton.dataset;
            form.elements.id_producto.value = datos.id || '';
            form.elements.nombre_producto.value = datos.nombre || '';
            llenarCategorias(form.elements.categoria, datos.categoria || '');
            form.elements.precio_venta.value = datos.precioVenta || '';
            form.elements.stock_minimo.value = datos.stockMinimo || '';
            form.elements.tipo_producto.value = datos.tipoProducto || 'PREPARADO';
            form.elements.disponible.value = datos.disponible === 'false' ? 'false' : 'true';
            form.elements.descripcion.value = datos.descripcion || '';
        });

        const form = $('form-editar');
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const datos = {
                action: 'editar',
                id_producto: form.elements.id_producto.value,
                nombre_producto: form.elements.nombre_producto.value.trim(),
                precio_venta: Number(form.elements.precio_venta.value || 0),
                stock_minimo: Number(form.elements.stock_minimo.value || 0),
                descripcion: (form.elements.descripcion.value || '').trim() || null,
                id_categoria: form.elements.categoria.value || null,
                tipo_producto: form.elements.tipo_producto.value,
                disponible: form.elements.disponible.value
            };

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
            }

            try {
                const r = await API.post('/api/productos', datos);
                UI.alerta('success', r.message || 'Producto actualizado correctamente');
                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();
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
    // Eliminar
    //---------------------------------------------------------//
    function conectarEliminar() {
        const modal = $('modal-eliminar');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const destino = $('nombre-a-eliminar');
            if (destino) destino.textContent = boton.dataset.nombre || '';

            const form = $('form-eliminar');
            if (form) form.elements.id_producto.value = boton.dataset.id || '';
        });

        const form = $('form-eliminar');
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const id = form.elements.id_producto.value;
            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Eliminando...';
            }

            try {
                const r = await API.post('/api/productos', {
                    action: 'eliminar',
                    id_producto: id
                });

                UI.alerta('success', r.message || 'Producto eliminado correctamente');
                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();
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
        const cuerpo = $('tbody-productos');
        if (cuerpo) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Cargando productos...', '', 'fa-solid fa-spinner fa-spin'
            );
        }

        try {
            const r = await API.get('/api/productos');
            productos = Array.isArray(r.data) ? r.data : [];
        } catch (error) {
            productos = [];
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudieron cargar los productos', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            UI.alerta('danger', 'Error al cargar productos: ' + error.message);
            return;
        }

        render();
    }

    //---------------------------------------------------------//
    Layout.ready.then(async function () {
        conectarBuscador();
        conectarFormulario();
        conectarEditar();
        conectarEliminar();
        await cargarCategorias().catch(function () {});
        await cargar();
    });

})();
