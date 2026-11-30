(function () {
	'use strict';

	const esc = UI.esc;
	const nf = new Intl.NumberFormat('es-CO');

	let productos = [];
	let porId = {};
	let categorias = [];
	let articulos = [];
	let unidades = [];
	let porArticulo = {};
	let receta = [];

	function $(id) { return document.getElementById(id); }

	function lista(respuesta) {
		if (Array.isArray(respuesta)) return respuesta;
		if (respuesta && Array.isArray(respuesta.data)) return respuesta.data;
		return [];
	}

	function pesos(valor) {
		return '$ ' + nf.format(Number(valor) || 0);
	}

	function boolTexto(valor) {
		return valor === false || valor === 0 || valor === 'false' ? 'false' : 'true';
	}

	function puede(accion) {
		return window.Layout ? Layout.tienePermiso('productos', accion) : true;
	}

	function aplicarPermisos() {
		document.querySelectorAll('[data-permiso]').forEach(function (el) {
			el.classList.toggle('d-none', !puede(el.dataset.permiso));
		});
	}

	function esConReceta(tipo) {
		return tipo === 'PREPARADO' || tipo === 'ELABORADO';
	}

	function controlaStock(p) {
		return p.controla_stock_terminado === true || p.tipo_producto === 'ELABORADO';
	}

	function stockMostrado(p) {
		if (controlaStock(p)) return Number(p.stock_actual) || 0;
		if (p.stock_preparable === null || p.stock_preparable === undefined) return null;
		return Number(p.stock_preparable) || 0;
	}

	function estadoProducto(p) {
		if (p.activo === false || p.disponible === false) return 'inactivo';
		const stock = stockMostrado(p);
		if (stock === null) return 'activo';
		const minimo = Number(p.stock_minimo) || 0;
		if (stock <= 0) return 'agotado';
		if (controlaStock(p) && stock <= minimo) return 'stock_bajo';
		return 'activo';
	}

	function badgeEstado(p) {
		const estado = estadoProducto(p);
		const estilos = {
			inactivo: ['bg-secondary', 'Inactivo'],
			agotado: ['bg-danger', 'Agotado'],
			stock_bajo: ['bg-warning text-dark', 'Stock bajo'],
			activo: ['bg-success', 'Activo']
		};
		const actual = estilos[estado] || estilos.activo;
		return '<span class="badge ' + actual[0] + '">' + actual[1] + '</span>';
	}

	function nombreCategoria(p) {
		const encontrada = categorias.find(function (c) {
			return String(c.id_categoria) === String(p.id_categoria);
		});
		return encontrada ? encontrada.nombre : 'Sin categoría';
	}

	function nombreArticulo(linea) {
		const a = porArticulo[String(linea.id_articulo)];
		if (a) return a.nombre_articulo || ('Insumo #' + linea.id_articulo);
		if (linea.articulos && linea.articulos.nombre_articulo) return linea.articulos.nombre_articulo;
		return 'Insumo #' + (linea.id_articulo || '?');
	}

	function unidadPorId(idUnidad) {
		return unidades.find(function (u) { return String(u.id_unidad) === String(idUnidad); });
	}

	function factorUnidad(idUnidad) {
		const u = unidadPorId(idUnidad);
		return Number(u && u.factor_a_base) || 1;
	}

	function costoLinea(linea) {
		const articulo = porArticulo[String(linea.id_articulo)];
		const costoArticulo = articulo
			? articulo.costo_promedio
			: (linea.articulos && linea.articulos.costo_promedio);
		const cantidad = Number(linea.cantidad_requerida) || 0;
		const merma = Number(linea.porcentaje_merma) || 0;

		if (merma >= 100) return 0;
		return (cantidad * factorUnidad(linea.id_unidad) * (Number(costoArticulo) || 0)) / (1 - merma / 100);
	}

	function normalizarLinea(linea) {
		return {
			id_articulo: linea.id_articulo,
			cantidad_requerida: Number(linea.cantidad_requerida) || 0,
			id_unidad: linea.id_unidad || '',
			porcentaje_merma: Number(linea.porcentaje_merma) || 0,
			articulos: linea.articulos || null
		};
	}

	function llenarIngredientes(valor) {
		const select = $('receta-ingrediente');
		if (!select) return;

		select.innerHTML = '<option value="">Selecciona un insumo</option>'
			+ articulos.map(function (a) {
				const selected = String(a.id_articulo) === String(valor) ? ' selected' : '';
				return '<option value="' + esc(a.id_articulo) + '"' + selected + '>'
					+ esc(a.nombre_articulo) + '</option>';
			}).join('');

		if (valor) select.value = String(valor);
	}

	function llenarUnidades(valor) {
		const select = $('receta-unidad');
		if (!select) return;

		select.innerHTML = unidades.map(function (u) {
			const selected = String(u.id_unidad) === String(valor) ? ' selected' : '';
			return '<option value="' + esc(u.id_unidad) + '"' + selected + '>'
				+ esc(u.abreviatura || u.nombre) + '</option>';
		}).join('');

		if (valor) select.value = String(valor);
	}

	function actualizarCostoModal() {
		const total = receta.reduce(function (suma, linea) { return suma + costoLinea(linea); }, 0);
		const destino = $('receta-costo-total');
		if (destino) destino.textContent = pesos(total);

		receta.forEach(function (linea, indice) {
			const celda = document.querySelector('#tbody-receta-modal [data-costo-modal="' + indice + '"]');
			if (celda) celda.textContent = pesos(costoLinea(linea));
		});
	}

	function renderRecetaModal() {
		const cuerpo = $('tbody-receta-modal');
		if (!cuerpo) return;

		if (!receta.length) {
			cuerpo.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">Sin ingredientes en la receta.</td></tr>';
		} else {
			cuerpo.innerHTML = receta.map(function (linea, indice) {
				const unidad = unidadPorId(linea.id_unidad);
				const opcionesUnidad = unidades.map(function (u) {
					const selected = String(u.id_unidad) === String(linea.id_unidad) ? ' selected' : '';
					return '<option value="' + esc(u.id_unidad) + '"' + selected + '>'
						+ esc(u.abreviatura || u.nombre) + '</option>';
				}).join('');

				return '<tr data-indice="' + indice + '">'
					+ '<td class="fw-semibold">' + esc(nombreArticulo(linea))
					+ (unidad ? '<small class="d-block text-muted">' + esc(unidad.nombre) + '</small>' : '') + '</td>'
					+ '<td><input type="number" class="form-control form-control-sm text-center linea-cantidad-modal"'
					+ ' data-indice="' + indice + '" min="0" step="0.01" value="' + esc(linea.cantidad_requerida) + '"></td>'
					+ '<td><select class="form-select form-select-sm linea-unidad-modal" data-indice="' + indice + '">'
					+ opcionesUnidad + '</select></td>'
					+ '<td><input type="number" class="form-control form-control-sm text-center linea-merma-modal"'
					+ ' data-indice="' + indice + '" min="0" max="99" step="0.1" value="' + esc(linea.porcentaje_merma) + '"></td>'
					+ '<td class="text-end fw-semibold" data-costo-modal="' + indice + '">' + pesos(costoLinea(linea)) + '</td>'
					+ '<td class="text-center"><button type="button" class="btn btn-sm btn-outline-danger"'
					+ ' data-quitar-receta="' + indice + '" title="Quitar línea" data-permiso="update">'
					+ '<i class="fas fa-trash"></i></button></td>'
					+ '</tr>';
			}).join('');

			aplicarPermisos();
		}

		actualizarCostoModal();
	}

	function filaHtml(p) {
		const id = esc(p.id_producto);
		const nombre = esc(p.nombre_producto);
		const tipo = esc(p.tipo_producto || 'PREPARADO');
		const descripcion = esc(p.descripcion || '');
		const precioVenta = Number(p.precio_venta) || 0;
		const stock = stockMostrado(p);
		const costo = Number(p.costo_preparacion) || 0;
		const fecha = p.fecha_actualizacion || p.fecha_creacion;
		const fechaTxt = fecha
			? '<small class="d-block text-muted"><i class="fa-regular fa-clock me-1"></i>' + esc(UI.fecha(fecha)) + '</small>'
			: '';

		return '<tr data-id="' + id + '" data-estado="' + estadoProducto(p) + '" data-categoria="' + esc(p.id_categoria || '') + '">'
			+ '<td>'
			+ '  <span class="fw-bold">' + nombre + '</span>'
			+ '  <small class="d-block text-muted">' + (descripcion || tipo) + '</small>'
			+ fechaTxt
			+ '</td>'
			+ '<td><span class="badge bg-primary-light text-primary">' + esc(nombreCategoria(p)) + '</span></td>'
			+ '<td class="d-none d-lg-table-cell text-nowrap">' + pesos(costo) + '</td>'
			+ '<td class="fw-semibold text-nowrap">' + pesos(precioVenta) + '</td>'
			+ '<td class="d-none d-xl-table-cell text-center">' + (stockMostrado(p) === null ? '—' : nf.format(stockMostrado(p))) + '</td>'
			+ '<td>' + badgeEstado(p) + '</td>'
			+ '<td class="text-center table-actions-nowrap">'
			+ '  <div class="btn-group btn-group-sm" role="group">'
			+ '    <button type="button" class="btn btn-outline-primary" title="Editar producto"'
			+ '            data-accion="editar" data-id="' + id + '"'
			+ '            data-permiso="update"><i class="fas fa-edit"></i></button>'
			+ '    <button type="button" class="btn btn-outline-info" title="Editar receta"'
			+ '            data-accion="receta" data-id="' + id + '"'
			+ '            data-permiso="update"><i class="fas fa-list-check"></i></button>'
			+ '    <button type="button" class="btn btn-outline-danger" title="Eliminar producto"'
			+ '            data-bs-toggle="modal" data-bs-target="#modal-eliminar" data-id="' + id + '"'
			+ '            data-permiso="delete"><i class="fas fa-trash"></i></button>'
			+ '  </div>'
			+ '</td>'
			+ '</tr>';
	}

	function actualizarResumen() {
		const pintar = function (id, valor) {
			const destino = $(id);
			if (destino) destino.textContent = valor;
		};

		const estados = productos.map(estadoProducto);
		pintar('resumen-productos', productos.length);
		pintar('resumen-activos', estados.filter(function (estado) { return estado === 'activo'; }).length);
		pintar('resumen-recetas', productos.filter(function (p) { return esConReceta(p.tipo_producto); }).length);
		pintar('resumen-stock-bajo', estados.filter(function (estado) {
			return estado === 'stock_bajo' || estado === 'agotado';
		}).length);
	}

	function aplicarFiltro() {
		const cuerpo = $('tbody-productos');
		const input = $('input-buscar');
		const contador = $('contador');
		if (!cuerpo) return;

		const termino = input ? input.value.trim().toLowerCase() : '';
		const filtroEstado = $('filtro-estado-productos');
		const filtroCategoria = $('filtro-categoria-productos');
		const estado = filtroEstado ? filtroEstado.value : '';
		const categoria = filtroCategoria ? filtroCategoria.value : '';
		let visibles = 0;

		Array.prototype.forEach.call(cuerpo.rows, function (fila) {
			const coincideNombre = !termino || fila.textContent.toLowerCase().indexOf(termino) >= 0;
			const coincideEstado = !estado || fila.dataset.estado === estado;
			const coincideCategoria = !categoria || fila.dataset.categoria === categoria;
			const coincide = coincideNombre && coincideEstado && coincideCategoria;
			fila.classList.toggle('d-none', !coincide);
			if (coincide) visibles++;
		});

		if (contador) {
			if (!productos.length) {
				contador.textContent = '0 productos registrados';
			} else if (termino || estado || categoria) {
				contador.textContent = visibles + ' de ' + productos.length + ' productos';
			} else {
				contador.textContent = productos.length + ' productos registrados';
			}
		}
	}

	function render() {
		const cuerpo = $('tbody-productos');
		if (!cuerpo) return;

		actualizarResumen();
		cuerpo.innerHTML = productos.length
			? productos.map(filaHtml).join('')
			: UI.estadoTabla(
				'Sin productos registrados',
				'Crea el primero desde el botón Nuevo producto.',
				'fa-solid fa-box-open'
			);

		aplicarPermisos();
		aplicarFiltro();
	}

	function llenarCategorias(select, valor) {
		if (!select) return;

		select.innerHTML = '<option value="">Sin categoría</option>'
			+ categorias.map(function (c) {
				const selected = String(c.id_categoria) === String(valor) ? ' selected' : '';
				return '<option value="' + esc(c.id_categoria) + '"' + selected + '>' + esc(c.nombre) + '</option>';
			}).join('');

		if (valor) select.value = String(valor);
	}

	function cargarEdicion(id) {
		const p = porId[String(id)];
		const form = $('form-editar');
		if (!p || !form) return;

		form.elements.id_producto.value = p.id_producto || '';
		form.elements.nombre_producto.value = p.nombre_producto || '';
		form.elements.sku.value = p.sku || '';
		form.elements.precio_venta.value = p.precio_venta || 0;
		form.elements.stock_minimo.value = p.stock_minimo || 0;
		form.elements.disponible.value = boolTexto(p.disponible);
		form.elements.controla_stock_terminado.value = boolTexto(p.controla_stock_terminado);
		form.elements.descripcion.value = p.descripcion || '';
		form.elements.tipo_producto.value = p.tipo_producto || 'PREPARADO';
		llenarCategorias(form.elements.id_categoria, p.id_categoria || '');
		form.classList.remove('was-validated');

		const modal = $('modal-editar');
		if (modal) bootstrap.Modal.getOrCreateInstance(modal).show();
	}

	function conectarBuscador() {
		const input = $('input-buscar');
		const estado = $('filtro-estado-productos');
		const categoria = $('filtro-categoria-productos');
		const form = $('form-buscar');

		if (input) input.addEventListener('input', aplicarFiltro);
		if (estado) estado.addEventListener('change', aplicarFiltro);
		if (categoria) categoria.addEventListener('change', aplicarFiltro);
		if (form) form.addEventListener('submit', function (e) { e.preventDefault(); aplicarFiltro(); });
	}

	function conectarTabla() {
		const cuerpo = $('tbody-productos');
		if (cuerpo) {
			cuerpo.addEventListener('click', async function (e) {
				const botonEditar = e.target.closest('button[data-accion="editar"]');
				if (botonEditar && botonEditar.dataset.id) {
					cargarEdicion(botonEditar.dataset.id);
					return;
				}

				const botonReceta = e.target.closest('button[data-accion="receta"]');
				if (botonReceta && botonReceta.dataset.id) {
					await abrirRecetaModal(botonReceta.dataset.id);
				}
			});
		}

		const modalEliminar = $('modal-eliminar');
		if (modalEliminar) {
			modalEliminar.addEventListener('show.bs.modal', function (evento) {
				const boton = evento.relatedTarget;
				if (!boton || !boton.dataset.id) return;

				const p = porId[String(boton.dataset.id)];
				const destino = $('delete-nombre');
				if (destino) destino.textContent = p ? (p.nombre_producto || '') : '';
				const oculto = $('delete-id');
				if (oculto) oculto.value = boton.dataset.id;
			});
		}
	}

	function conectarFormularios() {
		const formEditar = $('form-editar');
		if (formEditar) {
			formEditar.addEventListener('submit', async function (e) {
				e.preventDefault();
				UI.limpiarAlertas();

				if (!formEditar.checkValidity()) {
					formEditar.classList.add('was-validated');
					return;
				}

				const datos = {
					action: 'editar',
					id_producto: formEditar.elements.id_producto.value,
					nombre_producto: formEditar.elements.nombre_producto.value.trim(),
					sku: (formEditar.elements.sku.value || '').trim() || null,
					precio_venta: Number(formEditar.elements.precio_venta.value || 0),
					stock_minimo: Number(formEditar.elements.stock_minimo.value || 0),
					descripcion: (formEditar.elements.descripcion.value || '').trim() || null,
					id_categoria: formEditar.elements.id_categoria.value || null,
					tipo_producto: formEditar.elements.tipo_producto.value,
					disponible: formEditar.elements.disponible.value === 'true',
					controla_stock_terminado: formEditar.elements.controla_stock_terminado.value === 'true'
				};

				const btn = $('btn-guardar-editar');
				const htmlOriginal = btn ? btn.innerHTML : '';
				if (btn) {
					btn.disabled = true;
					btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
				}

				try {
					const r = await API.post('/api/productos', datos);
					UI.alerta('success', r.message || 'Producto actualizado correctamente');
					const modal = $('modal-editar');
					if (modal) bootstrap.Modal.getInstance(modal).hide();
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

		const formEliminar = $('form-eliminar');
		if (formEliminar) {
			formEliminar.addEventListener('submit', async function (e) {
				e.preventDefault();
				UI.limpiarAlertas();

				const id = formEliminar.elements.id_producto.value;
				if (!id) return;

				const btn = formEliminar.querySelector('[type="submit"]');
				const htmlOriginal = btn ? btn.innerHTML : '';
				if (btn) {
					btn.disabled = true;
					btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Eliminando...';
				}

				try {
					const r = await API.post('/api/productos', { action: 'eliminar', id_producto: id });
					UI.alerta('success', r.message || 'Producto eliminado correctamente');
					const modal = $('modal-eliminar');
					if (modal) bootstrap.Modal.getInstance(modal).hide();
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
	}

	async function abrirRecetaModal(id) {
		const p = porId[String(id)];
		if (!p) return;

		const oculto = $('receta-id-producto');
		if (oculto) oculto.value = String(p.id_producto);

		const destino = $('receta-producto');
		if (destino) destino.textContent = p.nombre_producto || ('Producto #' + p.id_producto);

		const cuerpo = $('tbody-receta-modal');
		if (cuerpo) {
			cuerpo.innerHTML = UI.estadoTabla(
				'Cargando receta...', '', 'fa-solid fa-spinner fa-spin'
			);
		}

		try {
			if (Array.isArray(p.receta)) {
				receta = p.receta.map(normalizarLinea);
			} else {
				const r = await API.post('/api/productos', {
					action: 'receta_obtener',
					id_producto: p.id_producto
				});
				let lineas = lista(r);
				if (!lineas.length && r && Array.isArray(r.receta)) lineas = r.receta;
				receta = lineas.map(normalizarLinea);
			}
		} catch (error) {
			receta = [];
			UI.alerta('danger', 'No se pudo cargar la receta: ' + error.message);
		}

		renderRecetaModal();

		const modal = $('modal-receta');
		if (modal) bootstrap.Modal.getOrCreateInstance(modal).show();
	}

	async function guardarRecetaModal() {
		const id = $('receta-id-producto');
		if (!id || !id.value) return;

		for (let i = 0; i < receta.length; i++) {
			const linea = receta[i];
			if (!(Number(linea.cantidad_requerida) > 0)) {
				UI.alerta('warning', 'La cantidad de cada insumo debe ser mayor que cero.');
				return;
			}
			const merma = Number(linea.porcentaje_merma) || 0;
			if (!isFinite(merma) || merma < 0 || merma >= 100) {
				UI.alerta('warning', 'La merma debe estar entre 0 y 99 %.');
				return;
			}
		}

		const lineas = receta.map(function (linea) {
			return {
				id_articulo: linea.id_articulo,
				cantidad_requerida: Number(linea.cantidad_requerida),
				id_unidad: linea.id_unidad || null,
				porcentaje_merma: Number(linea.porcentaje_merma) || 0
			};
		});

		const btn = $('btn-receta-guardar');
		const htmlOriginal = btn ? btn.innerHTML : '';
		if (btn) {
			btn.disabled = true;
			btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
		}

		try {
			const r = await API.post('/api/productos', {
				action: 'receta_guardar',
				id_producto: id.value,
				receta: lineas
			});
			UI.alerta('success', r.message || 'Receta guardada correctamente');
			const modal = $('modal-receta');
			if (modal) bootstrap.Modal.getInstance(modal).hide();
			await cargar();
		} catch (error) {
			UI.alerta('danger', error.message);
		} finally {
			if (btn) {
				btn.disabled = false;
				btn.innerHTML = htmlOriginal;
			}
		}
	}

	function conectarRecetaModal() {
		const selectInsumo = $('receta-ingrediente');
		if (selectInsumo) {
			selectInsumo.addEventListener('change', function () {
				const articulo = porArticulo[String(selectInsumo.value)];
				if (articulo && articulo.id_unidad) llenarUnidades(articulo.id_unidad);
			});
		}

		const botonAgregar = $('btn-receta-agregar');
		if (botonAgregar) {
			botonAgregar.addEventListener('click', function () {
				const idArticulo = selectInsumo ? selectInsumo.value : '';
				const campoCantidad = $('receta-cantidad');
				const campoMerma = $('receta-merma');
				const cantidad = Number(campoCantidad && campoCantidad.value);
				const merma = Number(campoMerma && campoMerma.value);

				if (!idArticulo) {
					UI.alerta('warning', 'Selecciona un insumo para la receta.');
					return;
				}
				if (!(cantidad > 0)) {
					UI.alerta('warning', 'La cantidad debe ser mayor que cero.');
					return;
				}
				if (!isFinite(merma) || merma < 0 || merma >= 100) {
					UI.alerta('warning', 'La merma debe estar entre 0 y 99 %.');
					return;
				}
				if (receta.some(function (linea) { return String(linea.id_articulo) === String(idArticulo); })) {
					UI.alerta('warning', 'Ese insumo ya está en la receta.');
					return;
				}

				const articulo = porArticulo[String(idArticulo)];
				const selectUnidad = $('receta-unidad');
				receta.push({
					id_articulo: idArticulo,
					cantidad_requerida: cantidad,
					id_unidad: (selectUnidad && selectUnidad.value) || (articulo && articulo.id_unidad) || '',
					porcentaje_merma: merma,
					articulos: articulo || null
				});

				if (campoCantidad) campoCantidad.value = '1';
				if (campoMerma) campoMerma.value = '0';
				renderRecetaModal();
			});
		}

		const cuerpo = $('tbody-receta-modal');
		if (cuerpo) {
			function editarLinea(e) {
				const destino = e.target;
				const indice = Number(destino.dataset.indice);
				if (!destino.dataset.indice || !receta[indice]) return;

				if (destino.classList.contains('linea-cantidad-modal')) {
					receta[indice].cantidad_requerida = Number(destino.value) || 0;
				} else if (destino.classList.contains('linea-merma-modal')) {
					receta[indice].porcentaje_merma = Number(destino.value) || 0;
				} else if (destino.classList.contains('linea-unidad-modal')) {
					receta[indice].id_unidad = destino.value;
				} else {
					return;
				}
				actualizarCostoModal();
			}

			cuerpo.addEventListener('input', editarLinea);
			cuerpo.addEventListener('change', editarLinea);

			cuerpo.addEventListener('click', function (e) {
				const boton = e.target.closest('[data-quitar-receta]');
				if (!boton) return;
				const indice = Number(boton.dataset.quitarReceta);
				if (!isFinite(indice) || !receta[indice]) return;
				receta.splice(indice, 1);
				renderRecetaModal();
			});
		}

		const botonGuardar = $('btn-receta-guardar');
		if (botonGuardar) botonGuardar.addEventListener('click', guardarRecetaModal);
	}

	async function cargarCatalogos() {
		const resultados = await Promise.all([
			API.get('/api/categorias', { query: { tipo: 'PRODUCTO' } }).catch(function () { return []; }),
			API.get('/api/categorias', { query: { tipo: 'AMBOS' } }).catch(function () { return []; }),
			API.get('/api/articulos').catch(function () { return []; }),
			API.get('/api/unidades').catch(function () { return []; })
		]);

		categorias = lista(resultados[0]).concat(lista(resultados[1]));
		articulos = lista(resultados[2]);
		unidades = lista(resultados[3]);

		porArticulo = {};
		articulos.forEach(function (a) { porArticulo[String(a.id_articulo)] = a; });

		llenarCategorias($('filtro-categoria-productos'), '');
		const filtro = $('filtro-categoria-productos');
		if (filtro) filtro.innerHTML = '<option value="">Todas las categorías</option>'
			+ categorias.map(function (c) {
				return '<option value="' + esc(c.id_categoria) + '">' + esc(c.nombre) + '</option>';
			}).join('');

		llenarIngredientes('');
		llenarUnidades('');
	}

	async function cargar() {
		const cuerpo = $('tbody-productos');
		if (cuerpo) {
			cuerpo.innerHTML = UI.estadoTabla(
				'Cargando productos...', '', 'fa-solid fa-spinner fa-spin'
			);
		}

		try {
			const r = await API.get('/api/productos');
			productos = lista(r);
		} catch (error) {
			productos = [];
			porId = {};
			actualizarResumen();
			if (cuerpo) {
				cuerpo.innerHTML = UI.estadoTabla(
					'No se pudieron cargar los productos', error.message, 'fa-solid fa-triangle-exclamation'
				);
			}
			UI.alerta('danger', 'Error al cargar productos: ' + error.message);
			return;
		}

		porId = {};
		productos.forEach(function (p) { porId[String(p.id_producto)] = p; });
		render();
	}

	Layout.ready.then(async function () {
		aplicarPermisos();
		conectarBuscador();
		conectarTabla();
		conectarFormularios();
		conectarRecetaModal();
		renderRecetaModal();

		await cargarCatalogos().catch(function () {});
		renderRecetaModal();
		await cargar();
	});
})();
