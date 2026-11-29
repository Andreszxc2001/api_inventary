/**
 * ============================================================
 *  Inventario  (conectado al backend)
 * ============================================================
 *  Entidad: /api/articulos, /api/categorias, /api/unidades,
 *           /api/lotes, /api/movimientos-inventario
 *  - Articulos, categorias y unidades (alta / edicion / baja)
 *  - Ajustes de stock con motivo obligatorio
 *  - Lotes, kardex, alertas y conteo fisico
 *  - Importacion Excel/CSV validada en cliente con plantilla descargable
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');
    const nfDec = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 });

    let articulos = [];
    let categorias = [];
    let categoriasArticulo = [];
    let unidades = [];
    let lotes = [];
    let movimientos = [];
    let alertas = { articulos_bajos: [], lotes_por_vencer: [], productos_agotados: [] };
    let filasImportar = [];
    let erroresImportar = [];
    let advertenciasImportar = [];
    let permisos = { create: false, update: false };
    let stockOriginal = 0;

    function $(id) { return document.getElementById(id); }

    function val(id) {
        const el = $(id);
        return el ? String(el.value || '').trim() : '';
    }

    function texto(valor) {
        return valor === null || valor === undefined ? '' : String(valor);
    }

    function num(valor) {
        const n = Number(valor);
        return isFinite(n) ? n : 0;
    }

    function esVerdadero(valor) {
        return valor === true || valor === 1 ||
            ['true', '1', 'activo', 't', 'si', 'sí'].indexOf(texto(valor).trim().toLowerCase()) >= 0;
    }

    function esFalso(valor) {
        return valor === false || valor === 0 ||
            ['false', '0', 'inactivo', 'f', 'no'].indexOf(texto(valor).trim().toLowerCase()) >= 0;
    }

//---------------------------------------------------------//
    // Utilidades de render
    //---------------------------------------------------------//
    function cargando(id, mensaje) {
        const cuerpo = $(id);
        if (cuerpo) {
            cuerpo.innerHTML = UI.estadoTabla(mensaje, '', 'fa-solid fa-spinner fa-spin');
        }
    }

    function pintar(id, valor) {
        const el = $(id);
        if (el) el.textContent = valor;
    }

    function unirPorId(lista, campo) {
        const vistos = {};
        return lista.filter(function (item) {
            const clave = String(item[campo]);
            if (!clave || vistos[clave]) return false;
            vistos[clave] = true;
            return true;
        });
    }

    function nombreArticulo(id, alterno) {
        const a = articulos.find(function (item) { return String(item.id_articulo) === String(id); });
        return a ? a.nombre_articulo : (alterno || 'Artículo #' + texto(id));
    }

    function nombreCategoria(a) {
        if (a.categorias && a.categorias.nombre) return a.categorias.nombre;
        const c = categorias.find(function (item) { return String(item.id_categoria) === String(a.id_categoria); });
        return c ? c.nombre : 'Sin categoría';
    }

    function nombreUnidad(a) {
        if (a.unidades_medida) {
            return a.unidades_medida.abreviatura || a.unidades_medida.nombre || '';
        }
        if (a.unidad) return a.unidad;
        const u = unidades.find(function (item) { return String(item.id_unidad) === String(a.id_unidad); });
        return u ? u.abreviatura : '';
    }

    function badgeStock(stock, minimo) {
        if (stock <= 0) {
            return '<span class="badge bg-danger"><i class="fas fa-circle-xmark me-1"></i> Agotado</span>';
        }
        if (stock <= minimo) {
            return '<span class="badge bg-warning text-dark"><i class="fas fa-triangle-exclamation me-1"></i> Stock bajo</span>';
        }
        return '<span class="badge bg-success"><i class="fas fa-circle-check me-1"></i> OK</span>';
    }

    function badgeActivo(valor) {
        if (esFalso(valor)) return '<span class="badge bg-secondary">Inactivo</span>';
        return '<span class="badge bg-success">Activo</span>';
    }

    function badgeLote(estado) {
        const e = texto(estado).toUpperCase();
        if (e === 'BLOQUEADO') return '<span class="badge bg-secondary">Bloqueado</span>';
        if (e === 'VENCIDO') return '<span class="badge bg-danger">Vencido</span>';
        if (e === 'AGOTADO') return '<span class="badge bg-warning text-dark">Agotado</span>';
        return '<span class="badge bg-success">Disponible</span>';
    }

    function aplicarPermisos() {
        permisos.create = Layout.tienePermiso('inventario', 'create');
        permisos.update = Layout.tienePermiso('inventario', 'update');

        Array.prototype.forEach.call(document.querySelectorAll('[data-permiso]'), function (el) {
            const permitido = permisos[el.dataset.permiso] === true;
            el.classList.toggle('d-none', !permitido);
            if (!permitido) el.disabled = true;
        });
    }

    async function conBoton(btn, etiqueta, tarea) {
        if (!btn) return await tarea();
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>' + etiqueta;
        try {
            return await tarea();
        } finally {
            btn.disabled = false;
            btn.innerHTML = html;
        }
    }

    function cerrarModal(id) {
        if (typeof bootstrap === 'undefined') return;
        const instancia = bootstrap.Modal.getInstance($(id));
        if (instancia) instancia.hide();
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

    function aplicarNa(inputId, checkId, valor) {
        const input = $(inputId);
        const check = $(checkId);
        if (!input || !check) return;

        const valorTexto = texto(valor);
        const na = !valorTexto || valorTexto.toUpperCase() === 'N/A';
        check.checked = na;
        input.readOnly = na;
        input.dataset.valor = na ? '' : valorTexto;
        input.value = na ? 'N/A' : valorTexto;
    }

    function valorNa(inputId, checkId) {
        const input = $(inputId);
        const check = $(checkId);
        if (check && check.checked) return null;
        const valor = input ? String(input.value || '').trim() : '';
        return valor && valor.toUpperCase() !== 'N/A' ? valor : null;
    }

//---------------------------------------------------------//
    // Catalogos compartidos
    //---------------------------------------------------------//
    function llenarSelectArticulos(select, valor, conVacio) {
        if (!select) return;
        UI.llenarSelect(
            select,
            articulos.map(function (a) { return { id: a.id_articulo, texto: a.nombre_articulo }; }),
            valor,
            conVacio ? 'Todos los artículos' : undefined
        );
    }

    function llenarSelectCategorias(select, valor, conVacio, textoVacio, lista) {
        if (!select) return;
        UI.llenarSelect(
            select,
            (lista || categorias).map(function (c) { return { id: c.id_categoria, texto: c.nombre }; }),
            valor,
            conVacio ? (textoVacio || 'Sin categoría') : undefined
        );
    }

    function llenarSelectUnidades(select, valor, conVacio, textoVacio) {
        if (!select) return;
        UI.llenarSelect(
            select,
            unidades.map(function (u) {
                return { id: u.id_unidad, texto: texto(u.nombre) + ' (' + texto(u.abreviatura) + ')' };
            }),
            valor,
            conVacio ? (textoVacio || 'Sin unidad') : undefined
        );
    }

    function llenarSelectsConversor() {
        const origen = $('conv-origen');
        const destino = $('conv-destino');
        llenarSelectUnidades(origen, '', false);
        llenarSelectUnidades(destino, '', false);

        const und = unidades.find(function (u) { return texto(u.abreviatura).toLowerCase() === 'und'; });
        const kg = unidades.find(function (u) { return texto(u.abreviatura).toLowerCase() === 'kg'; });
        if (origen && und) origen.value = String(und.id_unidad);
        if (destino && kg) destino.value = String(kg.id_unidad);
        else if (destino && und) destino.value = String(und.id_unidad);
    }

    async function cargarCatalogos() {
        const respuestas = await Promise.all([
            API.get('/api/categorias', { query: { tipo: 'ARTICULO' } }).catch(function () { return { data: [] }; }),
            API.get('/api/categorias', { query: { tipo: 'PRODUCTO' } }).catch(function () { return { data: [] }; }),
            API.get('/api/categorias', { query: { tipo: 'AMBOS' } }).catch(function () { return { data: [] }; }),
            API.get('/api/unidades').catch(function () { return { data: [] }; })
        ]);

        categorias = unirPorId(
            [].concat(respuestas[0].data || [], respuestas[1].data || [], respuestas[2].data || []),
            'id_categoria'
        );
        categoriasArticulo = categorias.filter(function (c) {
            return ['ARTICULO', 'AMBOS'].indexOf(texto(c.tipo).toUpperCase()) >= 0;
        });
        unidades = unirPorId(respuestas[3].data || [], 'id_unidad');
    }

//---------------------------------------------------------//
    // Pestaña: Articulos
    //---------------------------------------------------------//
    function filaArticulo(a) {
        const id = esc(a.id_articulo);
        const stock = num(a.stock_actual);
        const minimo = num(a.stock_minimo);
        const unidad = nombreUnidad(a);
        const detalle = texto(a.descripcion) || texto(a.sku) || 'Artículo';

        return '<tr data-id="' + id + '" data-categoria="' + esc(a.id_categoria || '') + '">'
            + '<td>'
            + '  <span class="fw-bold">' + esc(a.nombre_articulo) + '</span>'
            + '  <small class="d-block text-muted">' + esc(detalle) + '</small>'
            + '</td>'
            + '<td><span class="badge bg-primary-light text-primary">' + esc(nombreCategoria(a)) + '</span></td>'
            + '<td class="text-center fw-semibold">' + nf.format(stock)
            + (unidad ? ' <small class="text-muted">' + esc(unidad) + '</small>' : '') + '</td>'
            + '<td class="text-center d-none d-lg-table-cell">' + nf.format(minimo) + '</td>'
            + '<td class="d-none d-xl-table-cell text-end text-nowrap">'
            + '  <span class="fw-semibold">$ ' + nf.format(num(a.precio_articulo)) + '</span>'
            + '</td>'
            + '<td>' + badgeStock(stock, minimo) + ' ' + badgeActivo(a.activo) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Editar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-articulo"'
            + '            data-id="' + id + '" data-permiso="update"><i class="fas fa-edit"></i></button>'
            + '    <button type="button" class="btn btn-outline-info" title="Ajustar stock"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-ajuste"'
            + '            data-id="' + id + '" data-permiso="update"><i class="fas fa-right-left"></i></button>'
            + '    <button type="button" class="btn btn-outline-danger" title="Eliminar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar"'
            + '            data-id="' + id + '" data-recurso="articulos"'
            + '            data-nombre="' + esc(a.nombre_articulo) + '" data-permiso="update">'
            + '      <i class="fas fa-trash"></i></button>'
            + '  </div>'
            + '</td>'
            + '</tr>';
    }

    function aplicarFiltroArticulos() {
        const cuerpo = $('tbody-articulos');
        if (!cuerpo) return;

        const termino = val('input-buscar-articulos').toLowerCase();
        const categoria = val('filtro-categoria-articulos');
        let visibles = 0;

        Array.prototype.forEach.call(cuerpo.rows, function (fila) {
            if (!fila.dataset.id) return;
            const coincide = (!termino || fila.textContent.toLowerCase().indexOf(termino) >= 0)
                && (!categoria || fila.dataset.categoria === categoria);
            fila.classList.toggle('d-none', !coincide);
            if (coincide) visibles++;
        });

        if (!articulos.length) pintar('contador-articulos', '0 artículos registrados');
        else if (termino || categoria) pintar('contador-articulos', visibles + ' de ' + articulos.length + ' artículos');
        else pintar('contador-articulos', articulos.length + ' artículos en inventario');
    }

    function actualizarMetricas() {
        let ok = 0;
        let bajos = 0;
        let agotados = 0;

        articulos.forEach(function (a) {
            const stock = num(a.stock_actual);
            const minimo = num(a.stock_minimo);
            if (stock <= 0) agotados++;
            else if (stock <= minimo) bajos++;
            else ok++;
        });

        pintar('m-productos', articulos.length);
        pintar('m-stock-ok', ok);
        pintar('m-stock-bajo', bajos);
        pintar('m-agotados', agotados);
    }

    function renderArticulos() {
        const cuerpo = $('tbody-articulos');
        if (!cuerpo) return;

        if (!articulos.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin artículos registrados',
                'Crea el primer artículo para empezar a controlar el stock.',
                'fa-solid fa-box-open'
            );
        } else {
            cuerpo.innerHTML = articulos.map(filaArticulo).join('');
        }

        llenarSelectArticulos($('filtro-lote-articulo'), '', true);
        llenarSelectArticulos($('filtro-kardex-articulo'), '', true);
        prepararConteo();
        aplicarFiltroArticulos();
        aplicarPermisos();
        actualizarMetricas();
    }

    async function cargarArticulos() {
        cargando('tbody-articulos', 'Cargando artículos...');

        try {
            const r = await API.get('/api/articulos');
            articulos = Array.isArray(r.data) ? r.data : [];
        } catch (error) {
            articulos = [];
            const cuerpo = $('tbody-articulos');
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudo cargar el inventario', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            actualizarMetricas();
            UI.alerta('danger', error.message);
            return;
        }

        renderArticulos();
    }

    function conectarArticulo() {
        const modal = $('modal-articulo');
        const form = $('form-articulo');
        if (!modal || !form) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            const id = boton && boton.dataset.id ? boton.dataset.id : '';
            const actual = articulos.find(function (a) { return String(a.id_articulo) === String(id); });

            form.reset();
            form.classList.remove('was-validated');
            form.elements.id_articulo.value = id;
            $('titulo-modal-articulo').innerHTML = '<i class="fas fa-'
                + (actual ? 'edit' : 'plus') + ' me-2"></i> ' + (actual ? 'Editar artículo' : 'Nuevo artículo');
            $('btn-guardar-articulo').innerHTML = '<i class="fas fa-save me-1"></i> '
                + (actual ? 'Actualizar' : 'Guardar');

            form.elements.nombre_articulo.value = actual ? texto(actual.nombre_articulo) : '';
            aplicarNa('art-sku', 'sku-na', actual && actual.sku);
            aplicarNa('art-codigo', 'codigo-na', actual && actual.codigo_barras);
            form.elements.descripcion.value = actual ? texto(actual.descripcion) : '';
            stockOriginal = actual ? num(actual.stock_actual) : 0;
            $('art-stock').value = stockOriginal;
            form.elements.stock_minimo.value = actual ? num(actual.stock_minimo) : 0;
            form.elements.precio_articulo.value = actual ? num(actual.precio_articulo) : 0;
            form.elements.activo.value = actual && esFalso(actual.activo) ? 'false' : 'true';
            form.elements.controla_vencimiento.value = actual && esVerdadero(actual.controla_vencimiento) ? 'true' : 'false';
            $('art-negativo').checked = Boolean(actual && esVerdadero(actual.permite_stock_negativo));

            $('art-categoria-fijo').value = actual ? texto(actual.id_categoria) : '';
            llenarSelectCategorias(form.elements.id_categoria, actual ? actual.id_categoria : '', true, 'Sin categoría', categoriasArticulo);
            llenarSelectUnidades(form.elements.id_unidad, actual ? actual.id_unidad : '', true, 'Sin unidad');
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const id = form.elements.id_articulo.value;
            const datos = {
                action: id ? 'editar' : 'crear',
                nombre_articulo: form.elements.nombre_articulo.value.trim(),
                sku: valorNa('art-sku', 'sku-na'),
                codigo_barras: valorNa('art-codigo', 'codigo-na'),
                descripcion: form.elements.descripcion.value.trim() || null,
                id_categoria: form.elements.id_categoria.value || $('art-categoria-fijo').value || null,
                id_unidad: form.elements.id_unidad.value || null,
                stock_minimo: num(form.elements.stock_minimo.value),
                precio_articulo: num(form.elements.precio_articulo.value),
                activo: form.elements.activo.value === 'true',
                controla_vencimiento: form.elements.controla_vencimiento.value === 'true',
                permite_stock_negativo: $('art-negativo').checked
            };
            if (id) datos.id_articulo = id;

            try {
                const btn = form.querySelector('[type="submit"]');
                const r = await conBoton(btn, 'Guardando...', function () {
                    return API.post('/api/articulos', datos);
                });

                const cantidadStock = num($('art-stock').value);
                const idFinal = id || (r.data && r.data.id_articulo);
                const diferencia = id
                    ? Math.round((cantidadStock - stockOriginal) * 100000000) / 100000000
                    : cantidadStock;

                if (idFinal && diferencia !== 0) {
                    try {
                        await API.post('/api/articulos', {
                            action: 'ajustar_stock',
                            id_articulo: idFinal,
                            cantidad: Math.abs(diferencia),
                            tipo_movimiento: diferencia > 0 ? 'AJUSTE_ENTRADA' : 'AJUSTE_SALIDA',
                            observacion: id ? 'Ajuste desde edición de artículo' : 'Stock inicial del artículo'
                        });
                    } catch (errorAjuste) {
                        UI.alerta('warning', 'Artículo guardado, pero no se pudo ajustar el stock: ' + errorAjuste.message);
                    }
                }

                UI.alerta('success', r.message || 'Artículo guardado correctamente');
                cerrarModal('modal-articulo');
                await cargarArticulos();
                await cargarAlertas();
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

    function conectarMovimiento() {
        const modal = $('modal-movimiento');
        const form = $('form-movimiento');
        if (!modal || !form) return;

        modal.addEventListener('show.bs.modal', function () {
            form.reset();
            form.classList.remove('was-validated');
            UI.llenarSelect(
                $('mov-articulo'),
                articulos.map(function (a) { return { id: a.id_articulo, texto: a.nombre_articulo }; }),
                '',
                'Selecciona un artículo'
            );
            $('mov-tipo').value = 'AJUSTE_ENTRADA';
            $('mov-cantidad').value = '1';
            $('mov-costo').value = '0';
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const cantidad = num(val('mov-cantidad'));
            if (!(cantidad > 0)) {
                UI.alerta('warning', 'La cantidad debe ser mayor que cero.');
                return;
            }

            const datos = {
                action: 'ajustar_stock',
                id_articulo: val('mov-articulo'),
                tipo_movimiento: val('mov-tipo'),
                cantidad: cantidad,
                costo_unitario: num(val('mov-costo')),
                observacion: val('mov-observacion')
            };

            try {
                const btn = $('btn-guardar-movimiento');
                const r = await conBoton(btn, 'Registrando...', function () {
                    return API.post('/api/articulos', datos);
                });
                UI.alerta('success', r.message || 'Movimiento registrado correctamente');
                cerrarModal('modal-movimiento');
                await cargarArticulos();
                await cargarKardex();
                await cargarAlertas();
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

    function conectarAjuste() {
        const modal = $('modal-ajuste');
        const form = $('form-ajuste');
        if (!modal || !form) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            const id = boton && boton.dataset.id ? boton.dataset.id : '';

            form.reset();
            form.classList.remove('was-validated');
            form.elements.id_articulo.value = id;
            form.elements.tipo_movimiento.value = 'AJUSTE_ENTRADA';
            form.elements.cantidad.value = 1;
            $('ajuste-articulo').textContent = id ? nombreArticulo(id) : '—';
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const motivo = (form.elements.observacion.value || '').trim();
            const cantidad = num(form.elements.cantidad.value);

            if (!form.checkValidity() || !motivo || !(cantidad > 0)) {
                form.classList.add('was-validated');
                UI.alerta('warning', 'La cantidad y el motivo del ajuste son obligatorios.');
                return;
            }

            try {
                const btn = form.querySelector('[type="submit"]');
                const r = await conBoton(btn, 'Registrando...', function () {
                    return API.post('/api/articulos', {
                        action: 'ajustar_stock',
                        id_articulo: form.elements.id_articulo.value,
                        cantidad: cantidad,
                        tipo_movimiento: form.elements.tipo_movimiento.value,
                        observacion: motivo
                    });
                });
                UI.alerta('success', r.message || 'Ajuste registrado correctamente');
                cerrarModal('modal-ajuste');
                await cargarArticulos();
                await cargarAlertas();
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

//---------------------------------------------------------//
    // Pestaña: Categorias
    //---------------------------------------------------------//
    function filaCategoria(c) {
        const id = esc(c.id_categoria);
        return '<tr data-id="' + id + '">'
            + '<td class="fw-bold">' + esc(c.nombre) + '</td>'
            + '<td><span class="badge bg-primary-light text-primary">' + esc(texto(c.tipo) || '—') + '</span></td>'
            + '<td class="text-muted small">' + esc(c.descripcion || '—') + '</td>'
            + '<td>' + badgeActivo(c.estado) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Editar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-categoria"'
            + '            data-id="' + id + '" data-permiso="update"><i class="fas fa-edit"></i></button>'
            + '    <button type="button" class="btn btn-outline-danger" title="Eliminar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar"'
            + '            data-id="' + id + '" data-recurso="categorias"'
            + '            data-nombre="' + esc(c.nombre) + '" data-permiso="update">'
            + '      <i class="fas fa-trash"></i></button>'
            + '  </div>'
            + '</td>'
            + '</tr>';
    }

    function renderCategorias() {
        const cuerpo = $('tbody-categorias');
        if (!cuerpo) return;

        if (!categorias.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin categorías registradas', '', 'fa-solid fa-tags');
        } else {
            cuerpo.innerHTML = categorias.map(filaCategoria).join('');
        }
        llenarSelectCategorias($('filtro-categoria-articulos'), '', true, 'Todas las categorías', categoriasArticulo);
        aplicarPermisos();
    }

    async function recargarCatalogos() {
        cargando('tbody-categorias', 'Cargando categorías...');
        await cargarCatalogos();
        renderCategorias();
        llenarSelectCategorias($('art-categoria'), $('art-categoria').value, true, 'Sin categoría', categoriasArticulo);
    }

    function conectarCategoria() {
        const modal = $('modal-categoria');
        const form = $('form-categoria');
        if (!modal || !form) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            const id = boton && boton.dataset.id ? boton.dataset.id : '';
            const actual = categorias.find(function (c) { return String(c.id_categoria) === String(id); });

            form.reset();
            form.classList.remove('was-validated');
            form.elements.id_categoria.value = id;
            $('titulo-modal-categoria').innerHTML = '<i class="fas fa-'
                + (actual ? 'edit' : 'plus') + ' me-2"></i> ' + (actual ? 'Editar categoría' : 'Nueva categoría');

            form.elements.nombre.value = actual ? texto(actual.nombre) : '';
            form.elements.tipo.value = actual ? texto(actual.tipo).toUpperCase() : 'ARTICULO';
            form.elements.descripcion.value = actual ? texto(actual.descripcion) : '';
            form.elements.estado.value = actual && esFalso(actual.estado) ? 'false' : 'true';
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const id = form.elements.id_categoria.value;
            const datos = {
                action: id ? 'editar' : 'crear',
                nombre: form.elements.nombre.value.trim(),
                tipo: form.elements.tipo.value,
                descripcion: form.elements.descripcion.value.trim() || null,
                estado: form.elements.estado.value === 'true'
            };
            if (id) datos.id_categoria = id;

            try {
                const btn = form.querySelector('[type="submit"]');
                const r = await conBoton(btn, 'Guardando...', function () {
                    return API.post('/api/categorias', datos);
                });
                UI.alerta('success', r.message || 'Categoría guardada correctamente');
                cerrarModal('modal-categoria');
                await recargarCatalogos();
                await cargarArticulos();
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

//---------------------------------------------------------//
    // Pestaña: Unidades y conversor
    //---------------------------------------------------------//
    function filaUnidad(u) {
        const id = esc(u.id_unidad);
        return '<tr data-id="' + id + '">'
            + '<td class="fw-bold">' + esc(u.nombre) + '</td>'
            + '<td><span class="badge bg-secondary">' + esc(u.abreviatura || '—') + '</span></td>'
            + '<td>' + esc(texto(u.tipo) || '—') + '</td>'
            + '<td class="text-end">' + nfDec.format(num(u.factor_a_base)) + '</td>'
            + '<td>' + badgeActivo(u.estado) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <div class="btn-group btn-group-sm" role="group">'
            + '    <button type="button" class="btn btn-outline-primary" title="Editar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-unidad"'
            + '            data-id="' + id + '" data-permiso="update"><i class="fas fa-edit"></i></button>'
            + '    <button type="button" class="btn btn-outline-danger" title="Eliminar"'
            + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar"'
            + '            data-id="' + id + '" data-recurso="unidades"'
            + '            data-nombre="' + esc(u.nombre) + '" data-permiso="update">'
            + '      <i class="fas fa-trash"></i></button>'
            + '  </div>'
            + '</td>'
            + '</tr>';
    }

    function renderUnidades() {
        const cuerpo = $('tbody-unidades');
        if (!cuerpo) return;

        if (!unidades.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin unidades registradas', '', 'fa-solid fa-ruler-combined');
        } else {
            cuerpo.innerHTML = unidades.map(filaUnidad).join('');
        }
        llenarSelectUnidades($('art-unidad'), $('art-unidad').value, true, 'Sin unidad');
        llenarSelectsConversor();
        aplicarPermisos();
    }

    async function cargarUnidadesTab() {
        cargando('tbody-unidades', 'Cargando unidades...');

        try {
            const r = await API.get('/api/unidades');
            unidades = unirPorId(Array.isArray(r.data) ? r.data : [], 'id_unidad');
        } catch (error) {
            const cuerpo = $('tbody-unidades');
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudieron cargar las unidades', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            UI.alerta('danger', error.message);
            return;
        }

        renderUnidades();
    }

    function conectarUnidad() {
        const modal = $('modal-unidad');
        const form = $('form-unidad');
        if (!modal || !form) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            const id = boton && boton.dataset.id ? boton.dataset.id : '';
            const actual = unidades.find(function (u) { return String(u.id_unidad) === String(id); });

            form.reset();
            form.classList.remove('was-validated');
            form.elements.id_unidad.value = id;
            $('titulo-modal-unidad').innerHTML = '<i class="fas fa-'
                + (actual ? 'edit' : 'plus') + ' me-2"></i> ' + (actual ? 'Editar unidad' : 'Nueva unidad');

            form.elements.nombre.value = actual ? texto(actual.nombre) : '';
            form.elements.abreviatura.value = actual ? texto(actual.abreviatura) : '';
            form.elements.tipo.value = actual ? texto(actual.tipo).toUpperCase() : 'UNIDAD';
            form.elements.factor_a_base.value = actual ? num(actual.factor_a_base) : 1;
            form.elements.estado.value = actual && esFalso(actual.estado) ? 'false' : 'true';
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const id = form.elements.id_unidad.value;
            const datos = {
                action: id ? 'editar' : 'crear',
                nombre: form.elements.nombre.value.trim(),
                abreviatura: form.elements.abreviatura.value.trim(),
                tipo: form.elements.tipo.value,
                factor_a_base: num(form.elements.factor_a_base.value),
                estado: form.elements.estado.value === 'true'
            };
            if (id) datos.id_unidad = id;

            try {
                const btn = form.querySelector('[type="submit"]');
                const r = await conBoton(btn, 'Guardando...', function () {
                    return API.post('/api/unidades', datos);
                });
                UI.alerta('success', r.message || 'Unidad guardada correctamente');
                cerrarModal('modal-unidad');
                await cargarUnidadesTab();
                await cargarArticulos();
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

    function conectarConversor() {
        const btn = $('btn-convertir');
        if (!btn) return;

        btn.addEventListener('click', async function () {
            const salida = $('conv-resultado');
            const bruto = val('conv-cantidad');
            const origen = val('conv-origen');
            const destino = val('conv-destino');

            if (bruto === '' || !origen || !destino) {
                if (salida) salida.textContent = '—';
                UI.alerta('warning', 'Ingresa una cantidad y selecciona las unidades a convertir.');
                return;
            }

            try {
                const r = await conBoton(btn, 'Convirtiendo...', function () {
                    return API.post('/api/unidades', {
                        action: 'convertir',
                        cantidad: num(bruto),
                        id_unidad_origen: origen,
                        id_unidad_destino: destino
                    });
                });
                const datos = r.data || {};
                const convertida = datos.cantidad_convertida !== undefined ? datos.cantidad_convertida : datos.cantidad;
                const unidad = unidades.find(function (u) { return String(u.id_unidad) === String(destino); });

                if (salida) {
                    salida.textContent = nfDec.format(num(convertida)) + ' ' + texto(unidad && unidad.abreviatura)
                        + (datos.factor !== undefined ? ' (factor ' + nfDec.format(num(datos.factor)) + ')' : '');
                }
            } catch (error) {
                if (salida) salida.textContent = '—';
                UI.alerta('danger', error.message);
            }
        });
    }

//---------------------------------------------------------//
    // Pestaña: Lotes
    //---------------------------------------------------------//
    function filaLote(l) {
        const id = esc(l.id_lote);
        const nombre = (l.articulos && l.articulos.nombre_articulo) || l.nombre_articulo
            || nombreArticulo(l.id_articulo);
        const accion = texto(l.estado).toUpperCase() === 'BLOQUEADO' ? 'desbloquear' : 'bloquear';
        const icono = accion === 'bloquear' ? 'fa-lock' : 'fa-lock-open';

        return '<tr data-id="' + id + '">'
            + '<td>' + esc(nombre) + '</td>'
            + '<td>' + esc(l.numero_lote || '—') + '</td>'
            + '<td class="text-nowrap">' + (l.fecha_vencimiento ? esc(UI.fecha(l.fecha_vencimiento)) : '—') + '</td>'
            + '<td class="text-end">' + nf.format(num(l.cantidad_disponible)) + '</td>'
            + '<td>' + badgeLote(l.estado) + '</td>'
            + '<td class="text-center table-actions-nowrap">'
            + '  <button type="button" class="btn btn-sm btn-outline-secondary" title="' + (accion === 'bloquear' ? 'Bloquear' : 'Desbloquear') + '"'
            + '          data-accion="' + accion + '" data-id="' + id + '" data-permiso="update">'
            + '    <i class="fas ' + icono + '"></i> ' + (accion === 'bloquear' ? 'Bloquear' : 'Desbloquear')
            + '  </button>'
            + '</td>'
            + '</tr>';
    }

    function renderLotes() {
        const cuerpo = $('tbody-lotes');
        if (!cuerpo) return;

        if (!lotes.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin lotes para los filtros', '', 'fa-solid fa-layer-group');
        } else {
            cuerpo.innerHTML = lotes.map(filaLote).join('');
        }
        aplicarPermisos();
    }

    async function cargarLotes() {
        cargando('tbody-lotes', 'Cargando lotes...');

        try {
            const r = await API.get('/api/lotes', {
                query: {
                    id_articulo: val('filtro-lote-articulo'),
                    estado: val('filtro-lote-estado'),
                    vence_en_dias: val('filtro-lote-dias')
                }
            });
            lotes = Array.isArray(r.data) ? r.data : [];
        } catch (error) {
            lotes = [];
            const cuerpo = $('tbody-lotes');
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudieron cargar los lotes', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            UI.alerta('danger', error.message);
            return;
        }

        renderLotes();
    }

    async function cambiarEstadoLote(accion, id, btn) {
        try {
            const r = await conBoton(btn, 'Procesando...', function () {
                return API.post('/api/lotes', { action: accion, id_lote: id });
            });
            UI.alerta('success', r.message || 'Estado del lote actualizado');
            await cargarLotes();
            await cargarAlertas();
        } catch (error) {
            UI.alerta('danger', error.message);
        }
    }

    function conectarLotes() {
        const cuerpo = $('tbody-lotes');
        if (cuerpo) {
            cuerpo.addEventListener('click', function (e) {
                const btn = e.target.closest('button[data-accion]');
                if (!btn) return;
                cambiarEstadoLote(btn.dataset.accion, btn.dataset.id, btn);
            });
        }

        const marcar = $('btn-marcar-vencidos');
        if (marcar) {
            marcar.addEventListener('click', async function () {
                try {
                    const r = await conBoton(marcar, 'Procesando...', function () {
                        return API.post('/api/lotes', { action: 'marcar_vencidos' });
                    });
                    UI.alerta('success', r.message || 'Lotes vencidos actualizados');
                    await cargarLotes();
                    await cargarAlertas();
                } catch (error) {
                    UI.alerta('danger', error.message);
                }
            });
        }
    }

//---------------------------------------------------------//
    // Pestaña: Kardex
    //---------------------------------------------------------//
    function filaMovimiento(m) {
        return '<tr>'
            + '<td class="text-nowrap">' + (m.fecha_movimiento ? esc(UI.fecha(m.fecha_movimiento)) : '—') + '</td>'
            + '<td><span class="badge bg-light text-dark">' + esc(texto(m.tipo_movimiento) || '—') + '</span></td>'
            + '<td class="text-end">' + nf.format(num(m.cantidad)) + '</td>'
            + '<td class="text-end d-none d-md-table-cell">' + nf.format(num(m.costo_unitario)) + '</td>'
            + '<td class="text-end fw-semibold">' + nf.format(num(m.saldo_acumulado)) + '</td>'
            + '<td class="text-end d-none d-lg-table-cell">' + nf.format(num(m.costo_total)) + '</td>'
            + '<td>' + esc(m.referencia || '—') + '</td>'
            + '<td class="text-muted small">' + esc(m.observacion || '—') + '</td>'
            + '</tr>';
    }

    function renderKardex() {
        const cuerpo = $('tbody-kardex');
        if (!cuerpo) return;

        if (!movimientos.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin movimientos para los filtros', '', 'fa-solid fa-right-left');
        } else {
            cuerpo.innerHTML = movimientos.map(filaMovimiento).join('');
        }
    }

    async function cargarKardex() {
        cargando('tbody-kardex', 'Cargando kardex...');

        try {
            const r = await API.get('/api/movimientos-inventario', {
                query: {
                    id_articulo: val('filtro-kardex-articulo'),
                    desde: val('filtro-kardex-desde'),
                    hasta: val('filtro-kardex-hasta'),
                    tipo: val('filtro-kardex-tipo')
                }
            });
            movimientos = Array.isArray(r.data) ? r.data : [];
        } catch (error) {
            movimientos = [];
            const cuerpo = $('tbody-kardex');
            if (cuerpo) {
                cuerpo.innerHTML = UI.estadoTabla(
                    'No se pudo cargar el kardex', error.message, 'fa-solid fa-triangle-exclamation'
                );
            }
            UI.alerta('danger', error.message);
            return;
        }

        renderKardex();
    }

//---------------------------------------------------------//
    // Pestaña: Alertas
    //---------------------------------------------------------//
    function filaAlertaArticulo(a) {
        return '<tr>'
            + '<td>' + esc(a.nombre_articulo || nombreArticulo(a.id_articulo)) + '</td>'
            + '<td class="text-end">' + nf.format(num(a.stock_actual)) + '</td>'
            + '<td class="text-end">' + nf.format(num(a.stock_minimo)) + '</td>'
            + '</tr>';
    }

    function filaAlertaLote(l) {
        const nombre = (l.articulos && l.articulos.nombre_articulo) || l.nombre_articulo
            || nombreArticulo(l.id_articulo);
        return '<tr>'
            + '<td>' + esc(nombre) + (l.numero_lote ? ' <small class="text-muted">' + esc(l.numero_lote) + '</small>' : '') + '</td>'
            + '<td class="text-nowrap">' + (l.fecha_vencimiento ? esc(UI.fecha(l.fecha_vencimiento)) : '—') + '</td>'
            + '<td class="text-end">' + nf.format(num(l.cantidad_disponible)) + '</td>'
            + '</tr>';
    }

    function renderAlertas() {
        const bajo = $('tbody-alertas-stock');
        const vencer = $('tbody-alertas-vencen');
        const agotados = $('tbody-alertas-agotados');

        if (bajo) {
            bajo.innerHTML = alertas.articulos_bajos.length
                ? alertas.articulos_bajos.map(filaAlertaArticulo).join('')
                : UI.estadoTabla('Sin alertas', '', 'fa-solid fa-circle-check');
        }
        if (vencer) {
            vencer.innerHTML = alertas.lotes_por_vencer.length
                ? alertas.lotes_por_vencer.map(filaAlertaLote).join('')
                : UI.estadoTabla('Sin lotes por vencer', '', 'fa-solid fa-circle-check');
        }
        if (agotados) {
            agotados.innerHTML = alertas.productos_agotados.length
                ? alertas.productos_agotados.map(filaAlertaArticulo).join('')
                : UI.estadoTabla('Sin artículos agotados', '', 'fa-solid fa-circle-check');
        }
    }

    async function cargarAlertas() {
        ['tbody-alertas-stock', 'tbody-alertas-vencen', 'tbody-alertas-agotados'].forEach(function (id) {
            cargando(id, 'Cargando alertas...');
        });

        try {
            const r = await API.post('/api/articulos', {
                action: 'alertas',
                dias: num(val('alertas-dias')) || 7
            });
            const datos = r.data || {};
            alertas = {
                articulos_bajos: Array.isArray(datos.articulos_bajos) ? datos.articulos_bajos : [],
                lotes_por_vencer: Array.isArray(datos.lotes_por_vencer) ? datos.lotes_por_vencer : [],
                productos_agotados: Array.isArray(datos.productos_agotados) ? datos.productos_agotados : []
            };
        } catch (error) {
            alertas = { articulos_bajos: [], lotes_por_vencer: [], productos_agotados: [] };
            ['tbody-alertas-stock', 'tbody-alertas-vencen', 'tbody-alertas-agotados'].forEach(function (id) {
                const cuerpo = $(id);
                if (cuerpo) {
                    cuerpo.innerHTML = UI.estadoTabla(
                        'No se pudieron cargar las alertas', error.message, 'fa-solid fa-triangle-exclamation'
                    );
                }
            });
            return;
        }

        renderAlertas();
    }

//---------------------------------------------------------//
    // Pestaña: Conteo fisico
    //---------------------------------------------------------//
    function prepararConteo() {
        const cuerpo = $('tbody-conteo');
        if (!cuerpo) return;

        const anteriores = {};
        Array.prototype.forEach.call(cuerpo.querySelectorAll('.input-conteo'), function (input) {
            if (input.value) anteriores[input.dataset.id] = input.value;
        });

        if (!articulos.length) {
            cuerpo.innerHTML = UI.estadoTabla('Sin artículos para contar', '', 'fa-solid fa-clipboard-check');
        } else {
            cuerpo.innerHTML = articulos.map(function (a) {
                const id = esc(a.id_articulo);
                return '<tr data-id="' + id + '">'
                    + '<td class="fw-bold">' + esc(a.nombre_articulo) + '</td>'
                    + '<td class="text-end">' + nf.format(num(a.stock_actual)) + '</td>'
                    + '<td><input type="number" class="form-control form-control-sm input-conteo"'
                    + '        data-id="' + id + '" min="0" step="any" placeholder="0"'
                    + '        value="' + esc(anteriores[id] || '') + '"></td>'
                    + '</tr>';
            }).join('');
        }

        pintar('contador-conteo', articulos.length + ' artículos listos para conteo');
    }

    function mostrarResumen(datos) {
        const caja = $('resumen-conteo');
        if (!caja) return;
        caja.innerHTML = datos
            ? '<pre class="bg-light p-3 rounded small mb-0">' + esc(JSON.stringify(datos, null, 2)) + '</pre>'
            : '';
    }

    async function enviarConteo() {
        const observacion = val('conteo-observacion');
        const cuerpo = $('tbody-conteo');
        if (!cuerpo) return;

        if (!observacion) {
            UI.alerta('warning', 'La observación del conteo es obligatoria.');
            return;
        }

        const lineas = [];
        const invalidas = [];

        Array.prototype.forEach.call(cuerpo.querySelectorAll('.input-conteo'), function (input) {
            const bruto = String(input.value || '').trim();
            if (!bruto) return;
            const cantidad = Number(bruto);
            if (!isFinite(cantidad) || cantidad < 0) {
                invalidas.push(nombreArticulo(input.dataset.id));
                return;
            }
            lineas.push({ id_articulo: input.dataset.id, cantidad: cantidad });
        });

        if (invalidas.length) {
            UI.alerta('danger', 'Cantidades no válidas: ' + invalidas.join(', '));
            return;
        }
        if (!lineas.length) {
            UI.alerta('warning', 'Ingresa al menos una cantidad contada.');
            return;
        }

        try {
            const btn = $('btn-enviar-conteo');
            const r = await conBoton(btn, 'Enviando...', function () {
                return API.post('/api/articulos', {
                    action: 'conteo',
                    lineas: lineas,
                    observacion: observacion
                });
            });
            UI.alerta('success', r.message || 'Conteo registrado correctamente');
            mostrarResumen(r.data);
            await cargarArticulos();
            Array.prototype.forEach.call(document.querySelectorAll('.input-conteo'), function (input) {
                input.value = '';
            });
        } catch (error) {
            UI.alerta('danger', error.message);
        }
    }

    function conectarConteo() {
        const cargar = $('btn-cargar-conteo');
        if (cargar) cargar.addEventListener('click', prepararConteo);

        const enviar = $('btn-enviar-conteo');
        if (enviar) enviar.addEventListener('click', enviarConteo);
    }

//---------------------------------------------------------//
    // Importacion Excel/CSV
    //---------------------------------------------------------//
    function normalizarEncabezado(valor) {
        return texto(valor).trim().toLowerCase().replace(/\s+/g, '_')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function numeroImportado(valor, errores, etiqueta) {
        if (valor === '' || valor === null || valor === undefined) return 0;
        const n = Number(String(valor).replace(',', '.'));
        if (!isFinite(n)) {
            errores.push(etiqueta + ': número no válido (' + valor + ').');
            return 0;
        }
        return n;
    }

    function boolImportado(valor, porDefecto) {
        if (valor === '' || valor === null || valor === undefined) return porDefecto;
        if (esFalso(valor)) return false;
        if (esVerdadero(valor)) return true;
        return porDefecto;
    }

    function resolverCategoria(valor, advertencias) {
        if (!valor) return null;
        const encontrada = categorias.find(function (c) {
            return String(c.id_categoria) === String(valor)
                || texto(c.nombre).trim().toLowerCase() === texto(valor).trim().toLowerCase();
        });
        if (encontrada) return encontrada.id_categoria;
        advertencias.push('Categoría "' + valor + '" no encontrada; se deja sin categoría.');
        return null;
    }

    function resolverUnidad(valor, advertencias) {
        if (!valor) return null;
        const encontrada = unidades.find(function (u) {
            return String(u.id_unidad) === String(valor)
                || texto(u.abreviatura).trim().toLowerCase() === texto(valor).trim().toLowerCase()
                || texto(u.nombre).trim().toLowerCase() === texto(valor).trim().toLowerCase();
        });
        if (encontrada) return encontrada.id_unidad;
        advertencias.push('Unidad "' + valor + '" no encontrada; se deja sin unidad.');
        return null;
    }

    function mostrarReporteImportar() {
        const caja = $('reporte-importar');
        const btn = $('btn-enviar-importar');
        if (!caja) return;

        const lineas = [];
        lineas.push('Filas válidas: ' + filasImportar.length);
        lineas.push('Errores críticos: ' + erroresImportar.length);

        if (erroresImportar.length) {
            lineas.push('');
            erroresImportar.forEach(function (error) { lineas.push('  - ' + error); });
        }
        if (advertenciasImportar.length) {
            lineas.push('');
            lineas.push('Advertencias:');
            advertenciasImportar.forEach(function (aviso) { lineas.push('  - ' + aviso); });
        }
        if (!erroresImportar.length && filasImportar.length) {
            lineas.push('');
            lineas.push('Validación correcta. Listo para importar.');
        }

        caja.textContent = lineas.join('\n');
        if (btn) btn.disabled = Boolean(erroresImportar.length) || !filasImportar.length;
    }

    function leerArchivoImportar(archivo) {
        filasImportar = [];
        erroresImportar = [];
        advertenciasImportar = [];

        if (!archivo) {
            cajaReporte('Selecciona un archivo para validarlo.');
            mostrarReporteImportar();
            return;
        }
        if (typeof XLSX === 'undefined') {
            UI.alerta('danger', 'No se pudo cargar la librería de Excel.');
            cajaReporte('No se pudo cargar la librería de Excel.');
            mostrarReporteImportar();
            return;
        }

        const lector = new FileReader();
        lector.onload = function () {
            try {
                const libro = XLSX.read(new Uint8Array(lector.result), { type: 'array' });
                if (!libro.SheetNames.length) throw new Error('El archivo no tiene hojas.');
                const hoja = libro.Sheets[libro.SheetNames[0]];
                const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: '', blankrows: false });
                procesarFilas(filas);
            } catch (error) {
                filasImportar = [];
                erroresImportar = ['No se pudo leer el archivo: ' + error.message];
                advertenciasImportar = [];
                cajaReporte(erroresImportar[0]);
                mostrarReporteImportar();
            }
        };
        lector.onerror = function () {
            UI.alerta('danger', 'No se pudo leer el archivo seleccionado.');
        };
        lector.readAsArrayBuffer(archivo);
    }

    function descargarPlantilla() {
        if (typeof XLSX === 'undefined') {
            UI.alerta('danger', 'No se pudo cargar la librería de Excel.');
            return;
        }

        const cabecera = [
            'nombre_articulo', 'sku', 'codigo_barras', 'descripcion', 'categoria', 'unidad',
            'stock_actual', 'stock_minimo', 'precio_articulo', 'activo',
            'controla_vencimiento', 'permite_stock_negativo'
        ];
        const ejemplo = [
            'Ejemplo: Harina', 'HAR-001', '', 'Insumo de ejemplo', '', '',
            10, 2, 1200, 'SI', 'NO', 'NO'
        ];

        const hoja = XLSX.utils.aoa_to_sheet([cabecera, ejemplo]);
        hoja['!cols'] = cabecera.map(function () { return { wch: 20 }; });
        const libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Articulos');
        XLSX.writeFile(libro, 'plantilla_articulos.xlsx');
    }

    function procesarFilas(filas) {
        filasImportar = [];
        erroresImportar = [];
        advertenciasImportar = [];

        if (!Array.isArray(filas)) filas = [];
        if (filas.length < 2) {
            erroresImportar.push('El CSV debe tener cabecera y al menos una fila de datos.');
            mostrarReporteImportar();
            return;
        }

        const cabecera = filas[0].map(normalizarEncabezado);
        if (cabecera.indexOf('nombre_articulo') < 0
            && cabecera.indexOf('nombre') < 0
            && cabecera.indexOf('articulo') < 0) {
            erroresImportar.push('Falta la columna de nombre del artículo.');
            mostrarReporteImportar();
            return;
        }

        for (let i = 1; i < filas.length; i++) {
            const fila = {};
            cabecera.forEach(function (columna, indice) {
                fila[columna] = texto(filas[i][indice]).trim();
            });

            const erroresFila = [];
            const advertenciasFila = [];
            const etiqueta = 'Fila ' + (i + 1);
            const nombre = fila.nombre_articulo || fila.nombre || fila.articulo;

            if (!nombre) erroresFila.push('falta el nombre del artículo');

            const datos = {
                nombre_articulo: nombre,
                sku: fila.sku || null,
                codigo_barras: fila.codigo_barras || fila.codigo || null,
                descripcion: fila.descripcion || null,
                id_categoria: resolverCategoria(fila.id_categoria || fila.categoria, advertenciasFila),
                id_unidad: resolverUnidad(fila.id_unidad || fila.unidad, advertenciasFila),
                stock_actual: numeroImportado(fila.stock_actual || fila.stock || fila.cantidad, erroresFila, etiqueta),
                stock_minimo: numeroImportado(fila.stock_minimo || fila.minimo, erroresFila, etiqueta),
                precio_articulo: numeroImportado(fila.precio_articulo || fila.precio, erroresFila, etiqueta),
                activo: boolImportado(fila.activo || fila.estado, true),
                controla_vencimiento: boolImportado(fila.controla_vencimiento, false),
                permite_stock_negativo: boolImportado(fila.permite_stock_negativo, false)
            };

            if (erroresFila.length) {
                erroresFila.forEach(function (error) { erroresImportar.push(etiqueta + ': ' + error); });
                continue;
            }

            advertenciasFila.forEach(function (aviso) { advertenciasImportar.push(etiqueta + ': ' + aviso); });
            filasImportar.push(datos);
        }

        mostrarReporteImportar();
    }

    function conectarImportar() {
        const archivo = $('archivo-csv');
        if (archivo) {
            archivo.addEventListener('change', function () {
                leerArchivoImportar(archivo.files && archivo.files[0]);
            });
        }

        const plantilla = $('btn-plantilla-importar');
        if (plantilla) plantilla.addEventListener('click', descargarPlantilla);

        const form = $('form-importar');
        if (!form) return;

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            if (erroresImportar.length || !filasImportar.length) {
                UI.alerta('warning', 'Corrige los errores del archivo antes de importar.');
                return;
            }

            try {
                const btn = $('btn-enviar-importar');
                const r = await conBoton(btn, 'Importando...', function () {
                    return API.post('/api/articulos', { action: 'importar', filas: filasImportar });
                });
                const datos = r.data || {};
                const erroresServidor = Array.isArray(datos.errores) ? datos.errores : [];
                const lineas = [r.message || 'Importación finalizada'];
                lineas.push('Importados: ' + (datos.importados !== undefined ? datos.importados : '—'));
                if (erroresServidor.length) {
                    lineas.push('Errores del servidor:');
                    erroresServidor.forEach(function (error) { lineas.push('  - ' + texto(error)); });
                }
                cajaReporte(lineas.join('\n'));
                UI.alerta(erroresServidor.length ? 'warning' : 'success', 'Importación procesada');
                await cargarArticulos();
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

    function cajaReporte(mensaje) {
        const caja = $('reporte-importar');
        if (caja) caja.textContent = mensaje;
    }

//---------------------------------------------------------//
    // Eliminacion logica (articulos, categorias, unidades)
    //---------------------------------------------------------//
    function conectarEliminar() {
        const modal = $('modal-eliminar');
        const form = $('form-eliminar');
        if (!modal || !form) return;

        const recursos = {
            articulos: { ruta: '/api/articulos', id: 'id_articulo' },
            categorias: { ruta: '/api/categorias', id: 'id_categoria' },
            unidades: { ruta: '/api/unidades', id: 'id_unidad' }
        };

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;
            $('eliminar-id').value = boton.dataset.id || '';
            $('eliminar-recurso').value = boton.dataset.recurso || '';
            $('eliminar-nombre').textContent = boton.dataset.nombre || '';
        });

        form.addEventListener('submit', async function (e) {
            e.preventDefault();

            const recurso = form.elements.recurso.value;
            const destino = recursos[recurso];
            if (!destino) {
                UI.alerta('danger', 'Recurso no válido para eliminar.');
                return;
            }

            const cuerpo = { action: 'eliminar' };
            cuerpo[destino.id] = form.elements.id.value;

            try {
                const btn = form.querySelector('[type="submit"]');
                const r = await conBoton(btn, 'Eliminando...', function () {
                    return API.post(destino.ruta, cuerpo);
                });
                UI.alerta('success', r.message || 'Registro eliminado correctamente');
                cerrarModal('modal-eliminar');

                if (recurso === 'categorias') {
                    await recargarCatalogos();
                    await cargarArticulos();
                } else if (recurso === 'unidades') {
                    await cargarUnidadesTab();
                    await cargarArticulos();
                } else {
                    await cargarArticulos();
                    await cargarAlertas();
                }
            } catch (error) {
                UI.alerta('danger', error.message);
            }
        });
    }

//---------------------------------------------------------//
    // Filtros generales
    //---------------------------------------------------------//
    function conectarFiltros() {
        const buscar = $('input-buscar-articulos');
        if (buscar) buscar.addEventListener('input', aplicarFiltroArticulos);

        const categoria = $('filtro-categoria-articulos');
        if (categoria) categoria.addEventListener('change', aplicarFiltroArticulos);

        const buscarLotes = $('btn-buscar-lotes');
        if (buscarLotes) buscarLotes.addEventListener('click', cargarLotes);

        const buscarKardex = $('btn-buscar-kardex');
        if (buscarKardex) buscarKardex.addEventListener('click', cargarKardex);

        const recargarAlertas = $('btn-recargar-alertas');
        if (recargarAlertas) recargarAlertas.addEventListener('click', cargarAlertas);

        const diasAlertas = $('alertas-dias');
        if (diasAlertas) diasAlertas.addEventListener('change', cargarAlertas);


    }

//---------------------------------------------------------//
    Layout.ready.then(async function () {
        aplicarPermisos();

        conectarFiltros();
        conectarNa('art-sku', 'sku-na');
        conectarNa('art-codigo', 'codigo-na');
        conectarArticulo();
        conectarMovimiento();
        conectarAjuste();
        conectarCategoria();
        conectarUnidad();
        conectarConversor();
        conectarLotes();
        conectarEliminar();
        conectarImportar();
        conectarConteo();

        await cargarCatalogos();
        renderCategorias();
        renderUnidades();

        await cargarArticulos();
        await cargarLotes();
        await cargarKardex();
        await cargarAlertas();
    });

})();
