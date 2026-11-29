/**
 * ============================================================
 *  Productos  (conectado al backend)
 * ============================================================
 *  Entidad: /api/productos
 *  - Alta / edicion / eliminacion logica
 *  - Editor de receta con costo y margen en vivo
 *  - Recalcular costos y filtros de estado
 * ============================================================
 */
(function () {
	'use strict';

	const esc = UI.esc;
	const nf = new Intl.NumberFormat('es-CO');
	const MARGEN_MINIMO = 30;

	let productos = [];
	let porId = {};
	let porArticulo = {};
	let categorias = [];
	let articulos = [];
	let unidades = [];
	let receta = [];
	let idRecetaProducto = '';
	let editandoId = '';

	function $(id) { return document.getElementById(id); }

	//---------------------------------------------------------//
	// Utilidades
	//---------------------------------------------------------//
	function pesos(valor) {
		return '$ ' + nf.format(Number(valor) || 0);
	}

	function lista(respuesta) {
		if (Array.isArray(respuesta)) return respuesta;
		if (respuesta && Array.isArray(respuesta.data)) return respuesta.data;
		return [];
	}

	function puede(accion) {
		return window.Layout ? Layout.tienePermiso('productos', accion) : true;
	}

	function esConReceta(tipo) {
		return tipo === 'PREPARADO' || tipo === 'ELABORADO';
	}

	function boolTexto(valor) {
		return valor === false || valor === 0 || valor === 'false' ? 'false' : 'true';
	}

	function aplicarPermisos() {
		document.querySelectorAll('[data-permiso]').forEach(function (el) {
			el.classList.toggle('d-none', !puede(el.dataset.permiso));
		});
	}

	//---------------------------------------------------------//
	// Catalogos: categorias, articulos y unidades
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

	function llenarIngredientes(valor) {
		const select = $('receta-ingrediente');
		if (!select) return;

		select.innerHTML = '<option value="">Seleccione un insumo</option>'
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

		const formAlta = $('form-producto');
		llenarCategorias(formAlta && formAlta.elements.categoria, '');
		llenarIngredientes('');
		llenarUnidades('');
	}

	//---------------------------------------------------------//
	// Mostrar / ocultar campos segun el tipo de producto
	//---------------------------------------------------------//
	function aplicarTipo(form, tipo) {
		if (!form) return;

		form.querySelectorAll('[data-grupo="receta"]').forEach(function (el) {
			el.classList.toggle('d-none', !esConReceta(tipo));
		});
		form.querySelectorAll('[data-grupo="directo"]').forEach(function (el) {
			el.classList.toggle('d-none', tipo !== 'DIRECTO');
		});
	}

	function sincronizarSeccion() {
		const form = $('form-producto');
		const tipo = form && form.elements.tipo_producto ? form.elements.tipo_producto.value : '';
		const tarjeta = $('tarjeta-receta');
		if (tarjeta) tarjeta.classList.toggle('d-none', !esConReceta(tipo) && !idRecetaProducto);

		const btnGuardar = $('btn-receta-guardar');
		if (btnGuardar) btnGuardar.disabled = !idRecetaProducto || !puede('update');
	}

	function sincronizarPrecioReceta() {
		const form = $('form-producto');
		const destino = $('receta-precio');
		if (!form || !destino || !form.elements.precio_venta) return;

		destino.value = form.elements.precio_venta.value || 0;
		actualizarCostos();
	}

	function actualizarBotonGuardar() {
		const btn = $('btn-guardar');
		const titulo = $('titulo-formulario');
		const texto = $('texto-guardar');
		const cancelar = $('btn-cancelar-editar');

		if (btn) btn.disabled = !(editandoId ? puede('update') : puede('create'));
		if (titulo) titulo.innerHTML = editandoId
			? '<i class="fa-solid fa-edit me-2"></i> Editar Producto'
			: '<i class="fa-solid fa-plus me-2"></i> Registro de Producto';
		if (texto) texto.textContent = editandoId ? 'Actualizar Producto' : 'Registrar Producto';
		if (cancelar) cancelar.classList.toggle('d-none', !editandoId);
	}

	function cancelarEdicion() {
		editandoId = '';
		idRecetaProducto = '';
		receta = [];

		const form = $('form-producto');
		if (form) {
			form.reset();
			form.classList.remove('was-validated');
		}

		const oculto = $('receta-id-producto');
		if (oculto) oculto.value = '';
		const destino = $('receta-producto');
		if (destino) destino.textContent = 'Producto nuevo';

		aplicarTipo(form, form && form.elements.tipo_producto ? form.elements.tipo_producto.value : 'PREPARADO');
		renderReceta();
		sincronizarSeccion();
		sincronizarPrecioReceta();
		actualizarBotonGuardar();
	}

	async function cargarEdicion(id, destino) {
		const p = porId[String(id)];
		const form = $('form-producto');
		if (!p || !form) return;

		editandoId = String(p.id_producto || id);
		form.elements.id_producto.value = editandoId;
		form.elements.nombre_producto.value = p.nombre_producto || '';
		form.elements.sku.value = p.sku || '';
		llenarCategorias(form.elements.categoria, p.id_categoria || '');
		form.elements.tipo_producto.value = p.tipo_producto || 'PREPARADO';
		form.elements.precio_venta.value = p.precio_venta || 0;
		form.elements.stock_minimo.value = p.stock_minimo || 0;
		form.elements.disponible.value = boolTexto(p.disponible);
		form.elements.controla_stock_terminado.value = boolTexto(p.controla_stock_terminado);
		form.elements.descripcion_producto.value = p.descripcion || '';
		form.classList.remove('was-validated');
		aplicarTipo(form, form.elements.tipo_producto.value);
		sincronizarPrecioReceta();
		actualizarBotonGuardar();

		await abrirReceta(editandoId, destino !== 'receta');

		if (destino !== 'receta') {
			const tarjeta = $('tarjeta-formulario');
			if (tarjeta && tarjeta.scrollIntoView) {
				tarjeta.scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
		}
	}

	//---------------------------------------------------------//
	// Alta y edicion en un solo formulario
	//---------------------------------------------------------//
	function conectarFormulario() {
		const form = $('form-producto');
		if (!form) return;

		const tipo = form.elements.tipo_producto;
		if (tipo) {
			tipo.addEventListener('change', function () {
				aplicarTipo(form, tipo.value);
				sincronizarSeccion();
			});
		}

		if (form.elements.precio_venta) {
			form.elements.precio_venta.addEventListener('input', sincronizarPrecioReceta);
		}

		const limpiar = $('btn-limpiar');
		if (limpiar) limpiar.addEventListener('click', cancelarEdicion);
		const cancelar = $('btn-cancelar-editar');
		if (cancelar) cancelar.addEventListener('click', cancelarEdicion);

		form.addEventListener('submit', async function (e) {
			e.preventDefault();
			e.stopPropagation();
			UI.limpiarAlertas();

			if (!form.checkValidity()) {
				form.classList.add('was-validated');
				return;
			}

			const id = editandoId || form.elements.id_producto.value;
			const datos = {
				action: id ? 'editar' : 'crear',
				nombre_producto: form.elements.nombre_producto.value.trim(),
				sku: (form.elements.sku.value || '').trim() || null,
				precio_venta: Number(form.elements.precio_venta.value || 0),
				stock_minimo: Number(form.elements.stock_minimo.value || 0),
				descripcion: (form.elements.descripcion_producto.value || '').trim() || null,
				id_categoria: form.elements.categoria.value || null,
				tipo_producto: form.elements.tipo_producto.value,
				disponible: form.elements.disponible.value === 'true',
				controla_stock_terminado: form.elements.controla_stock_terminado.value === 'true'
			};
			if (id) datos.id_producto = id;

			const btn = form.querySelector('[type="submit"]');
			const htmlOriginal = btn ? btn.innerHTML : '';
			if (btn) {
				btn.disabled = true;
				btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
			}

			try {
				const r = await API.post('/api/productos', datos);
				const idFinal = id || (r && r.data && r.data.id_producto) || (r && r.id_producto);
				const guardarRecetaLineas = id
					? String(idRecetaProducto) === String(id)
					: esConReceta(datos.tipo_producto) && receta.length > 0;

				if (idFinal && guardarRecetaLineas) {
					try {
						await guardarReceta(idFinal);
					} catch (errorReceta) {
						UI.alerta('warning', 'Producto guardado, pero no se pudo guardar la receta: ' + errorReceta.message);
					}
				}

				UI.alerta('success', r.message || (id ? 'Producto actualizado correctamente' : 'Producto creado correctamente'));
				cancelarEdicion();
				await cargar();
			} catch (error) {
				UI.alerta('danger', error.message);
			} finally {
				if (btn) {
					btn.innerHTML = '<i class="fas fa-save me-2"></i>'
						+ '<span class="d-none d-sm-inline" id="texto-guardar">Registrar Producto</span>';
				}
				actualizarBotonGuardar();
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
			if (!boton || !boton.dataset.id) return;

			const p = porId[String(boton.dataset.id)];
			const destino = $('nombre-a-eliminar');
			if (destino) destino.textContent = p ? (p.nombre_producto || '') : '';

			const form = $('form-eliminar');
			if (form) form.elements.id_producto.value = boton.dataset.id;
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
	// Receta: costos en vivo con factor de unidades y merma
	//---------------------------------------------------------//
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
		const costo = Number(costoArticulo) || 0;
		const cantidad = Number(linea.cantidad_requerida) || 0;
		const merma = Number(linea.porcentaje_merma) || 0;

		if (merma >= 100) return 0;
		return (cantidad * factorUnidad(linea.id_unidad) * costo) / (1 - merma / 100);
	}

	function costoReceta() {
		return receta.reduce(function (total, linea) { return total + costoLinea(linea); }, 0);
	}

	function actualizarCostos() {
		const campoPrecio = $('receta-precio');
		const precio = Number(campoPrecio && campoPrecio.value) || 0;
		const costo = costoReceta();
		const margen = precio - costo;
		const porcentaje = precio > 0 ? (margen / precio) * 100 : 0;

		const elCosto = $('costo-total');
		const elMargen = $('margen-total');
		const elPct = $('margen-pct');
		const aviso = $('aviso-margen');
		const limite = $('limite-margen');

		if (limite) limite.textContent = MARGEN_MINIMO + ' %';
		if (elCosto) elCosto.textContent = pesos(costo);
		if (elMargen) elMargen.textContent = pesos(margen);
		if (elPct) elPct.textContent = nf.format(Math.round(porcentaje * 10) / 10) + ' %';
		if (aviso) aviso.classList.toggle('d-none', !(precio > 0 && porcentaje < MARGEN_MINIMO));

		receta.forEach(function (linea, indice) {
			const celda = document.querySelector('#tbody-receta [data-costo="' + indice + '"]');
			if (celda) celda.textContent = pesos(costoLinea(linea));
		});
	}

	function normalizarLinea(linea) {
		const idArticulo = linea.id_articulo;
		const articulo = porArticulo[String(idArticulo)];
		return {
			id_detalle_producto: linea.id_detalle_producto || null,
			id_articulo: idArticulo,
			cantidad_requerida: Number(linea.cantidad_requerida) || 0,
			id_unidad: linea.id_unidad || (articulo && articulo.id_unidad) || '',
			porcentaje_merma: Number(linea.porcentaje_merma) || 0,
			articulos: linea.articulos || null
		};
	}

	function renderReceta() {
		const cuerpo = $('tbody-receta');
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
					+ '<td><input type="number" class="form-control form-control-sm text-center linea-cantidad"'
					+ ' data-indice="' + indice + '" min="0" step="0.01" value="' + esc(linea.cantidad_requerida) + '"></td>'
					+ '<td><select class="form-select form-select-sm linea-unidad" data-indice="' + indice + '">'
					+ opcionesUnidad + '</select></td>'
					+ '<td><input type="number" class="form-control form-control-sm text-center linea-merma"'
					+ ' data-indice="' + indice + '" min="0" max="99" step="0.1" value="' + esc(linea.porcentaje_merma) + '"></td>'
					+ '<td class="text-end fw-semibold" data-costo="' + indice + '">' + pesos(costoLinea(linea)) + '</td>'
					+ '<td class="text-center"><button type="button" class="btn btn-sm btn-outline-danger"'
					+ ' data-quitar="' + indice + '" title="Quitar línea" data-permiso="update">'
					+ '<i class="fas fa-trash"></i></button></td>'
					+ '</tr>';
			}).join('');

			aplicarPermisos();
		}

		actualizarCostos();
	}

	function agregarLinea() {
		const selectInsumo = $('receta-ingrediente');
		const campoCantidad = $('receta-cantidad');
		const selectUnidad = $('receta-unidad');
		const campoMerma = $('receta-merma');
		if (!selectInsumo || !campoCantidad || !selectUnidad || !campoMerma) return;

		const idArticulo = selectInsumo.value;
		const cantidad = Number(campoCantidad.value);
		const merma = Number(campoMerma.value);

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

		const articulo = porArticulo[String(idArticulo)];
		receta.push({
			id_articulo: idArticulo,
			cantidad_requerida: cantidad,
			id_unidad: selectUnidad.value || (articulo && articulo.id_unidad) || '',
			porcentaje_merma: merma
		});

		campoCantidad.value = '1';
		renderReceta();
	}

	async function abrirReceta(id, desplazar) {
		const p = porId[String(id)] || null;
		idRecetaProducto = String(id);

		const oculto = $('receta-id-producto');
		if (oculto) oculto.value = idRecetaProducto;

		const destino = $('receta-producto');
		if (destino) destino.textContent = p ? (p.nombre_producto || ('Producto #' + id)) : ('Producto #' + id);

		sincronizarPrecioReceta();

		const form = $('form-producto');
		if (form && p && p.tipo_producto) {
			form.elements.tipo_producto.value = p.tipo_producto;
			aplicarTipo(form, p.tipo_producto);
		}
		sincronizarSeccion();

		try {
			if (p && Array.isArray(p.receta)) {
				receta = p.receta.map(normalizarLinea);
			} else {
				const r = await API.post('/api/productos', {
					action: 'receta_obtener',
					id_producto: id
				});
				let lineas = lista(r);
				if (!lineas.length && r && Array.isArray(r.receta)) lineas = r.receta;
				receta = lineas.map(normalizarLinea);
			}
		} catch (error) {
			receta = [];
			UI.alerta('danger', 'No se pudo cargar la receta: ' + error.message);
		}

		renderReceta();

		if (desplazar !== false) {
			const tarjeta = $('tarjeta-receta');
			if (tarjeta && tarjeta.scrollIntoView) {
				tarjeta.scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
		}
	}

	function guardarReceta(id) {
		const lineas = receta.map(function (linea) {
			return {
				id_articulo: linea.id_articulo,
				cantidad_requerida: Number(linea.cantidad_requerida) || 0,
				id_unidad: linea.id_unidad || null,
				porcentaje_merma: Number(linea.porcentaje_merma) || 0
			};
		});

		return API.post('/api/productos', {
			action: 'receta_guardar',
			id_producto: id,
			receta: lineas
		});
	}

	async function recalcularCostos() {
		const btn = $('btn-recalcular');
		const htmlOriginal = btn ? btn.innerHTML : '';
		if (btn) {
			btn.disabled = true;
			btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Recalculando...';
		}

		try {
			const r = await API.post('/api/productos', { action: 'recalcular_costos' });
			const resultado = r && r.data ? r.data : r;
			const actualizados = resultado && resultado.actualizados !== undefined ? resultado.actualizados : null;
			UI.alerta('success', 'Costos recalculados'
				+ (actualizados !== null ? ': ' + actualizados + ' productos actualizados.' : '.'));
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

	function conectarReceta() {
		const selectInsumo = $('receta-ingrediente');
		if (selectInsumo) {
			selectInsumo.addEventListener('change', function () {
				const articulo = porArticulo[String(selectInsumo.value)];
				if (articulo && articulo.id_unidad) llenarUnidades(articulo.id_unidad);
			});
		}

		const botonAgregar = $('btn-receta-agregar');
		if (botonAgregar) botonAgregar.addEventListener('click', agregarLinea);

		const campoPrecio = $('receta-precio');
		if (campoPrecio) campoPrecio.addEventListener('input', actualizarCostos);

		const cuerpo = $('tbody-receta');
		if (cuerpo) {
			function editarLinea(e) {
				const destino = e.target;
				const indice = Number(destino.dataset.indice);
				if (!destino.dataset.indice || !receta[indice]) return;

				if (destino.classList.contains('linea-cantidad')) {
					receta[indice].cantidad_requerida = Number(destino.value) || 0;
				} else if (destino.classList.contains('linea-merma')) {
					receta[indice].porcentaje_merma = Number(destino.value) || 0;
				} else if (destino.classList.contains('linea-unidad')) {
					receta[indice].id_unidad = destino.value;
				} else {
					return;
				}
				actualizarCostos();
			}

			cuerpo.addEventListener('input', editarLinea);
			cuerpo.addEventListener('change', editarLinea);

			cuerpo.addEventListener('click', function (e) {
				const boton = e.target.closest('[data-quitar]');
				if (!boton) return;
				const indice = Number(boton.dataset.quitar);
				if (!isFinite(indice) || !receta[indice]) return;
				receta.splice(indice, 1);
				renderReceta();
			});
		}

		const botonGuardar = $('btn-receta-guardar');
		if (botonGuardar) {
			botonGuardar.addEventListener('click', async function () {
				if (!idRecetaProducto) {
					UI.alerta('warning', 'Primero registra el producto para guardar su receta.');
					return;
				}

				const htmlOriginal = botonGuardar.innerHTML;
				botonGuardar.disabled = true;
				botonGuardar.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';

				try {
					const r = await guardarReceta(idRecetaProducto);
					UI.alerta('success', r.message || 'Receta guardada correctamente');
					await cargar();
				} catch (error) {
					UI.alerta('danger', error.message);
				} finally {
					botonGuardar.disabled = false;
					botonGuardar.innerHTML = htmlOriginal;
					sincronizarSeccion();
				}
			});
		}

		const botonRecalcular = $('btn-recalcular');
		if (botonRecalcular) botonRecalcular.addEventListener('click', recalcularCostos);
	}

	//---------------------------------------------------------//
	// Carga principal
	//---------------------------------------------------------//
	async function cargar() {
		try {
			const r = await API.get('/api/productos');
			productos = lista(r);
		} catch (error) {
			productos = [];
			porId = {};
			UI.alerta('danger', 'Error al cargar productos: ' + error.message);
			return;
		}

		porId = {};
		productos.forEach(function (p) { porId[String(p.id_producto)] = p; });
	}

	//---------------------------------------------------------//
	Layout.ready.then(async function () {
		aplicarPermisos();

		const form = $('form-producto');
		aplicarTipo(form, form && form.elements.tipo_producto ? form.elements.tipo_producto.value : 'PREPARADO');

		conectarFormulario();
		conectarEliminar();
		conectarReceta();

		actualizarBotonGuardar();
		sincronizarSeccion();
		sincronizarPrecioReceta();
		renderReceta();

		await cargarCatalogos().catch(function () {});
		renderReceta();
		await cargar();

		const parametros = new URLSearchParams(window.location.search);
		const idEditar = parametros.get('editar');
		const destino = parametros.get('destino') || 'formulario';
		if (idEditar) {
			await cargarEdicion(idEditar, destino);
		} else if (destino === 'receta') {
			const tarjeta = $('tarjeta-receta');
			if (tarjeta && tarjeta.scrollIntoView) {
				tarjeta.scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
		}
	});

})();
