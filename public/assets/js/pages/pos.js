(function () {
    'use strict';

    //---------------------------------------------------------//
    // POS - Ventas rapidas con pagos mixtos y turno de caja
    //---------------------------------------------------------//
    const IVA = Number((window.APP_CONFIG || {}).IVA_PORCENTAJE || 19);
    const FORMAS = [
        { valor: 'EFECTIVO', texto: 'Efectivo' },
        { valor: 'TARJETA_DEBITO', texto: 'Tarjeta débito' },
        { valor: 'TARJETA_CREDITO', texto: 'Tarjeta crédito' },
        { valor: 'TRANSFERENCIA', texto: 'Transferencia' },
        { valor: 'NEQUI', texto: 'Nequi' },
        { valor: 'DAVIPLATA', texto: 'Daviplata' },
        { valor: 'BRE_B', texto: 'BRE-B' },
        { valor: 'OTROS', texto: 'Otros' }
    ];
    const ELECTRONICAS = ['TARJETA_DEBITO', 'TARJETA_CREDITO', 'TRANSFERENCIA', 'NEQUI', 'DAVIPLATA', 'BRE_B'];

    const estado = {
        productos: [],
        clientes: [],
        mesas: [],
        carrito: new Map(),
        pagos: [],
        turno: null,
        categoria: '',
        busquedaRemota: null,
        guardando: false
    };

    //---------------------------------------------------------//
    // Utilidades
    //---------------------------------------------------------//
    function $(id) { return document.getElementById(id); }

    function esc(valor) { return UI.esc(valor); }

    function entero(valor) { return Math.round(Number(valor) || 0); }

    function pesos(valor) { return '$ ' + entero(valor).toLocaleString('es-CO'); }

    function lista(respuesta) {
        if (Array.isArray(respuesta)) return respuesta;
        if (Array.isArray(respuesta && respuesta.data)) return respuesta.data;
        if (Array.isArray(respuesta && respuesta.data && respuesta.data.data)) return respuesta.data.data;
        return [];
    }

    function dato(respuesta) {
        if (respuesta && respuesta.data && !Array.isArray(respuesta.data)) return respuesta.data;
        return respuesta && respuesta.data && Array.isArray(respuesta.data) ? respuesta.data[0] : null;
    }

    function puede(recurso, accion) {
        if (!window.Layout || typeof Layout.tienePermiso !== 'function') return true;
        return Layout.tienePermiso(recurso, accion);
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
        UI.alerta(tipo, mensaje, detalle);
    }

    function abrirModal(id) {
        const elemento = $(id);
        if (elemento && window.bootstrap) bootstrap.Modal.getOrCreateInstance(elemento).show();
    }

    function cerrarModal(id) {
        const elemento = $(id);
        if (elemento && window.bootstrap) bootstrap.Modal.getOrCreateInstance(elemento).hide();
    }

    function totales() {
        let subtotal = 0;
        let descuento = 0;

        estado.carrito.forEach(function (fila) {
            const bruto = entero(fila.precio) * entero(fila.cantidad);
            const dto = Math.min(entero(fila.descuento), bruto);
            subtotal += bruto;
            descuento += dto;
        });

        const base = Math.max(0, subtotal - descuento);
        return {
            subtotal: subtotal,
            descuento: descuento,
            impuesto: Math.round(base * IVA) / 100,
            total: entero(base * (1 + IVA / 100))
        };
    }

    //---------------------------------------------------------//
    // Carga inicial
    //---------------------------------------------------------//
    async function cargarDatos() {
        await Promise.all([cargarProductos(), cargarClientes(), cargarMesas(), cargarTurno()]);
    }

    async function cargarProductos() {
        try {
            const respuesta = await API.get('/api/productos');
            estado.productos = lista(respuesta).filter(function (producto) { return producto.activo !== false; });
            renderCategorias();
            renderProductos();
        } catch (error) {
            aviso('danger', 'No se pudo cargar el catálogo', error.message);
        }
    }

    async function cargarClientes() {
        try {
            const respuesta = await API.get('/api/clientes');
            estado.clientes = lista(respuesta);
            renderClientes();
        } catch (error) {
            aviso('warning', 'No se pudo cargar la lista de clientes', error.message);
        }
    }

    async function cargarMesas() {
        try {
            const respuesta = await API.get('/api/mesas');
            estado.mesas = lista(respuesta);
            renderMesas();
        } catch (error) {
            aviso('warning', 'No se pudo cargar la lista de mesas', error.message);
        }
    }

    async function cargarTurno() {
        const elemento = $('estado-turno');
        if (elemento) elemento.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-2"></i> Consultando turno de caja...';

        try {
            const respuesta = await API.get('/api/ventas', { query: { action: 'turno_actual' } });
            estado.turno = dato(respuesta);
        } catch (error) {
            estado.turno = null;
            aviso('warning', 'No se pudo consultar el turno de caja', error.message);
        }
        renderTurno();
    }

    //---------------------------------------------------------//
    // Catalogo
    //---------------------------------------------------------//
    function renderCategorias() {
        const contenedor = $('categorias');
        if (!contenedor) return;

        const categorias = new Map();
        estado.productos.forEach(function (producto) {
            const id = producto.categoria_id || producto.id_categoria || '';
            if (id === '' || id === null || id === undefined) return;
            const nombre = producto.categoria_nombre || producto.categoria || ('Categoría ' + id);
            if (!categorias.has(String(id))) categorias.set(String(id), nombre);
        });

        let html = '<button type="button" class="btn btn-sm pos-chip '
            + (estado.categoria === '' ? 'btn-primary' : 'btn-outline-primary')
            + '" data-categoria=""><i class="fa-solid fa-border-all me-1"></i> Todos</button>';

        categorias.forEach(function (nombre, id) {
            html += '<button type="button" class="btn btn-sm pos-chip '
                + (estado.categoria === id ? 'btn-primary' : 'btn-outline-primary')
                + '" data-categoria="' + esc(id) + '">' + esc(nombre) + '</button>';
        });

        contenedor.innerHTML = html;
    }

    function productosFiltrados() {
        const termino = ($('buscar-producto') && $('buscar-producto').value || '').trim().toLowerCase();
        const origen = termino && estado.busquedaRemota !== null ? estado.busquedaRemota : estado.productos;

        return origen.filter(function (producto) {
            const categoria = String(producto.categoria_id || producto.id_categoria || '');
            if (estado.categoria && categoria !== estado.categoria) return false;
            if (!termino) return true;

            const campos = [producto.nombre_producto, producto.sku || producto.sku_producto, producto.codigo_barras];
            return campos.some(function (valor) {
                return String(valor || '').toLowerCase().indexOf(termino) >= 0;
            });
        });
    }

    function renderProductos() {
        const contenedor = $('productos');
        if (!contenedor) return;

        const productos = productosFiltrados();
        const contador = $('contador-productos');
        if (contador) contador.textContent = productos.length + ' producto(s)';

        if (!productos.length) {
            contenedor.innerHTML = '<div class="col-12"><div class="text-center text-muted py-4">'
                + '<i class="fa-solid fa-magnifying-glass fa-2x mb-2 d-block"></i>Sin productos para este filtro</div></div>';
            return;
        }

        contenedor.innerHTML = productos.map(function (producto) {
            const stock = producto.stock_actual === null || producto.stock_actual === undefined
                ? null : entero(producto.stock_actual);
            const agotado = stock !== null && stock <= 0;
            const datos = [
                (producto.sku || producto.sku_producto) ? esc(producto.sku || producto.sku_producto) : '',
                producto.codigo_barras ? esc(producto.codigo_barras) : ''
            ].filter(Boolean).join(' · ');

            return '<div class="col">'
                + '<button type="button" class="btn btn-light border w-100 text-start pos-producto'
                + (agotado ? ' agotado' : '') + '" data-id-producto="' + esc(producto.id_producto) + '"'
                + (agotado ? ' disabled' : '') + '>'
                + '<div class="fw-semibold small text-truncate">' + esc(producto.nombre_producto || 'Producto') + '</div>'
                + '<div class="text-primary fw-bold fs-5">' + pesos(producto.precio_venta) + '</div>'
                + '<div class="small text-muted text-truncate">'
                + (datos ? datos + ' · ' : '')
                + (agotado ? 'Agotado' : stock !== null ? 'Stock ' + stock : 'Disponible')
                + '</div></button></div>';
        }).join('');
    }

    async function buscarProductosRemoto(termino) {
        try {
            const respuesta = await API.get('/api/ventas', {
                query: { action: 'buscar_productos', termino: termino, limite: 50, pagina: 1 }
            });
            const datos = dato(respuesta) || {};
            estado.busquedaRemota = Array.isArray(datos.items) ? datos.items : lista(datos);
        } catch (error) {
            estado.busquedaRemota = null;
        }
        renderProductos();
    }

    function agregarProducto(id) {
        const producto = estado.productos.find(function (item) { return String(item.id_producto) === String(id); });
        if (!producto) return;

        const stock = producto.stock_actual === null || producto.stock_actual === undefined
            ? null : entero(producto.stock_actual);
        if (stock !== null && stock <= 0) {
            aviso('warning', 'Producto agotado', producto.nombre_producto);
            return;
        }

        const clave = String(producto.id_producto);
        if (estado.carrito.has(clave)) {
            const fila = estado.carrito.get(clave);
            if (stock !== null && fila.cantidad >= stock) {
                aviso('warning', 'No hay más stock disponible', producto.nombre_producto);
                return;
            }
            fila.cantidad += 1;
        } else {
            estado.carrito.set(clave, {
                id_producto: producto.id_producto,
                nombre: producto.nombre_producto,
                precio: entero(producto.precio_venta),
                cantidad: 1,
                descuento: 0,
                stock: stock,
                observaciones: ''
            });
        }

        renderCarrito();
    }

    function agregarPorCodigo() {
        const campo = $('codigo-barras');
        if (!campo) return;
        const codigo = campo.value.trim();
        if (!codigo) return;

        const producto = estado.productos.find(function (item) {
            return String(item.codigo_barras || '').toLowerCase() === codigo.toLowerCase()
                || String((item.sku || item.sku_producto) || '').toLowerCase() === codigo.toLowerCase();
        });

        if (!producto) {
            aviso('danger', 'No se encontró un producto con ese código', codigo);
            return;
        }

        agregarProducto(producto.id_producto);
        campo.value = '';
        campo.focus();
    }

    //---------------------------------------------------------//
    // Carrito
    //---------------------------------------------------------//
    function renderCarrito() {
        const cuerpo = $('carrito-items');
        const vacio = $('carrito-vacio');
        const items = Array.from(estado.carrito.values());

        if (vacio) vacio.classList.toggle('d-none', items.length > 0);
        if (!cuerpo) { actualizarTotales(); return; }

        if (!items.length) {
            cuerpo.innerHTML = '';
            actualizarTotales();
            return;
        }

        const permiteDescuento = puede('articulos', 'desbloquear') || puede('productos', 'editar');

        cuerpo.innerHTML = items.map(function (fila) {
            const clave = String(fila.id_producto);
            const descuento = permiteDescuento
                ? '<div class="input-group input-group-sm mt-1" style="max-width: 130px;">'
                    + '<span class="input-group-text">Dto</span>'
                    + '<input type="number" min="0" max="' + entero(fila.precio * fila.cantidad)
                    + '" step="1" class="form-control form-control-sm" data-descuento="' + esc(clave)
                    + '" value="' + entero(fila.descuento) + '"></div>'
                : '<input type="hidden" data-descuento="' + esc(clave) + '" value="0">';

            return '<tr>'
                + '<td><div class="fw-semibold small">' + esc(fila.nombre) + '</div>'
                + '<div class="small text-muted">' + pesos(fila.precio) + ' c/u</div>' + descuento + '</td>'
                + '<td class="text-center"><div class="btn-group btn-group-sm" role="group">'
                + '<button type="button" class="btn btn-outline-secondary" data-carrito="dec" data-id="' + esc(clave) + '">−</button>'
                + '<span class="btn btn-light disabled fw-bold">' + entero(fila.cantidad) + '</span>'
                + '<button type="button" class="btn btn-outline-secondary" data-carrito="inc" data-id="' + esc(clave) + '">+</button>'
                + '</div><button type="button" class="btn btn-link btn-sm text-danger p-0 mt-1" data-carrito="del" data-id="'
                + esc(clave) + '"><i class="fa-solid fa-trash"></i></button></td>'
                + '<td class="text-end fw-semibold text-nowrap">'
                + pesos(entero(fila.precio * fila.cantidad) - entero(fila.descuento)) + '</td>'
                + '</tr>';
        }).join('');

        actualizarTotales();
    }

    function actualizarTotales() {
        const t = totales();
        [['subtotal', t.subtotal], ['descuento', t.descuento], ['impuesto', t.impuesto], ['total', t.total]]
            .forEach(function (par) {
                const elemento = $(par[0]);
                if (elemento) elemento.textContent = pesos(par[1]);
            });
        const totalCobro = $('total-cobro');
        if (totalCobro) totalCobro.textContent = pesos(t.total);
        calcularCambio();
    }

    function limpiarCarrito() {
        estado.carrito.clear();
        renderCarrito();
        const observaciones = $('observaciones');
        if (observaciones) observaciones.value = '';
    }

    //---------------------------------------------------------//
    // Datos de la venta: cliente, mesa, servicio
    //---------------------------------------------------------//
    function renderClientes() {
        const datalist = $('lista-clientes');
        if (!datalist) return;
        datalist.innerHTML = '<option value="Consumidor final"></option>'
            + estado.clientes.map(function (cliente) {
                return '<option value="' + esc(cliente.nombre_cliente) + '"></option>';
            }).join('');
    }

    function renderMesas() {
        const select = $('id-mesa');
        if (!select) return;
        const actual = select.value;
        select.innerHTML = '<option value="">Seleccione...</option>'
            + estado.mesas.map(function (mesa) {
                return '<option value="' + esc(mesa.id_mesa) + '">'
                    + esc(mesa.nombre || ('Mesa ' + mesa.id_mesa))
                    + '</option>';
            }).join('');
        if (actual) select.value = actual;
    }

    function conectarServicios() {
        const tipo = $('tipo-servicio');
        if (tipo) tipo.addEventListener('change', function () {
            const filaMesa = $('fila-mesa');
            const filaDireccion = $('fila-direccion');
            if (filaMesa) filaMesa.classList.toggle('d-none', tipo.value !== 'MESA');
            if (filaDireccion) filaDireccion.classList.toggle('d-none', tipo.value !== 'DOMICILIO');
        });

        const botonCliente = $('btn-cliente-rapido');
        if (botonCliente) {
            botonCliente.addEventListener('click', function () {
                if (!puede('clientes', 'create')) {
                    aviso('warning', 'No tienes permiso para crear clientes');
                    return;
                }
                abrirModal('modal-cliente');
            });
        }

        const form = $('form-cliente');
        if (form) form.addEventListener('submit', async function (evento) {
            evento.preventDefault();
            const nombre = ($('cliente-nombre').value || '').trim();
            if (!nombre) return;

            const documento = ($('cliente-documento').value || '').trim() || ('POS-' + Date.now());
            try {
                const respuesta = await API.post('/api/clientes', {
                    action: 'crear',
                    nombre_cliente: nombre,
                    tipo_documento: 'OTROS',
                    numero_documento: documento,
                    telefono: ($('cliente-telefono').value || '').trim() || null
                });
                const cliente = dato(respuesta) || { id_cliente: null, nombre_cliente: nombre };
                estado.clientes.push(cliente);
                renderClientes();
                const campo = $('cliente');
                if (campo) campo.value = nombre;
                cerrarModal('modal-cliente');
                form.reset();
                aviso('success', 'Cliente creado correctamente', nombre);
            } catch (error) {
                aviso('danger', 'No se pudo crear el cliente', error.message);
            }
        });
    }

    function clienteSeleccionado() {
        const campo = $('cliente');
        const nombre = campo && campo.value ? campo.value.trim() : '';
        if (!nombre || nombre === 'Consumidor final') return null;

        const cliente = estado.clientes.find(function (item) {
            return String(item.nombre_cliente || '').toLowerCase() === nombre.toLowerCase();
        });

        if (!cliente) {
            aviso('warning', 'Selecciona un cliente de la lista o crea uno rápido', nombre);
            return undefined;
        }

        return cliente;
    }

    async function crearVenta(confirmarInventario) {
        if (estado.guardando) return null;
        if (!estado.carrito.size) {
            aviso('warning', 'Agrega al menos un producto al carrito');
            return null;
        }
        if (tipoServicio() === 'DOMICILIO' && !($('direccion').value || '').trim()) {
            aviso('warning', 'La dirección de entrega es obligatoria para domicilios');
            return null;
        }
        if (tipoServicio() === 'MESA' && !$('id-mesa').value) {
            aviso('warning', 'Selecciona la mesa');
            return null;
        }

        const cliente = clienteSeleccionado();
        if (cliente === undefined) return null;

        estado.guardando = true;
        try {
            const respuesta = await API.post('/api/ventas', {
                action: 'crear',
                fecha_venta: new Date().toISOString(),
                id_cliente: cliente ? cliente.id_cliente : null,
                tipo_servicio: tipoServicio(),
                id_mesa: tipoServicio() === 'MESA' ? Number($('id-mesa').value) : null,
                direccion_entrega: tipoServicio() === 'DOMICILIO' ? $('direccion').value.trim() : null,
                observaciones: ($('observaciones').value || '').trim() || null,
                exento_impuesto: false,
                confirmar: confirmarInventario === true,
                detalles: Array.from(estado.carrito.values()).map(function (fila) {
                    return {
                        id_producto: Number(fila.id_producto),
                        cantidad: entero(fila.cantidad),
                        precio_unitario: entero(fila.precio),
                        descuento: entero(fila.descuento),
                        observaciones: fila.observaciones || null
                    };
                })
            });

            const venta = dato(respuesta);
            return venta && venta.id_venta ? venta : null;
        } catch (error) {
            aviso('danger', 'No se pudo crear la venta', error.message);
            return null;
        } finally {
            estado.guardando = false;
        }
    }

    function tipoServicio() {
        const campo = $('tipo-servicio');
        return campo ? campo.value : 'MOSTRADOR';
    }

    //---------------------------------------------------------//
    // Turno de caja
    //---------------------------------------------------------//
    function renderTurno() {
        const elemento = $('estado-turno');
        if (elemento) {
            if (estado.turno) {
                const caja = estado.turno.cajas || {};
                elemento.className = 'alert alert-success py-2 px-3 small';
                elemento.innerHTML = '<i class="fa-solid fa-circle-check me-2"></i>'
                    + '<strong>Turno abierto</strong>'
                    + (caja.nombre_caja ? ' · ' + esc(caja.nombre_caja) : '')
                    + ' · Inicio ' + esc(UI.fecha(estado.turno.fecha_apertura));
            } else {
                elemento.className = 'alert alert-warning py-2 px-3 small';
                elemento.innerHTML = '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2">'
                    + '<span><i class="fa-solid fa-triangle-exclamation me-2"></i>No tienes un turno de caja abierto. No se puede cobrar.</span>'
                    + '<button type="button" class="btn btn-sm btn-outline-dark" id="btn-abrir-turno">'
                    + '<i class="fa-solid fa-cash-register me-1"></i> Abrir turno</button></div>';
                const boton = $('btn-abrir-turno');
                if (boton) boton.addEventListener('click', abrirTurno);
            }
        }

        const cobro = $('turno-cobro');
        if (cobro) {
            cobro.textContent = estado.turno
                ? 'Turno abierto · ' + (estado.turno.id_turno ? '#' + estado.turno.id_turno : 'activo')
                : 'No tienes turno abierto. Abre un turno antes de cobrar.';
            cobro.className = 'alert small py-2 px-3 alert-' + (estado.turno ? 'success' : 'warning');
        }
    }

    async function abrirTurno() {
        if (!puede('caja', 'turno_abrir')) {
            aviso('warning', 'No tienes permiso para abrir un turno de caja');
            return;
        }

        try {
            const respuesta = await API.get('/api/caja');
            const cajas = lista(respuesta).filter(function (caja) { return caja.activa !== false; });
            if (!cajas.length) {
                aviso('danger', 'No hay cajas activas. Crea una caja antes de abrir el turno.');
                return;
            }
            const caja = cajas[0];
            await API.post('/api/caja', {
                action: 'turno_abrir',
                id_caja: caja.id_caja,
                saldo_inicial: 0
            });
            aviso('success', 'Turno de caja abierto correctamente');
            await cargarTurno();
        } catch (error) {
            aviso('danger', 'No se pudo abrir el turno de caja', error.message);
        }
    }

    //---------------------------------------------------------//
    // Cobro con pagos mixtos
    //---------------------------------------------------------//
    function opcionesForma() {
        return FORMAS.map(function (forma) {
            return '<option value="' + forma.valor + '">' + forma.texto + '</option>';
        }).join('');
    }

    function renderPagos() {
        const contenedor = $('pagos-lista');
        if (!contenedor) return;

        contenedor.innerHTML = estado.pagos.map(function (pago, indice) {
            const electronico = ELECTRONICAS.indexOf(pago.forma_pago) >= 0;
            return '<div class="pos-pago mb-2" data-fila-pago="' + indice + '">'
                + '<div class="row g-2 align-items-end">'
                + '<div class="col-12 col-md-4"><label class="small text-muted">Método</label>'
                + '<select class="form-select form-select-sm" data-pago="forma_pago" data-indice="' + indice + '">'
                + opcionesForma().replace('value="' + pago.forma_pago + '"', 'value="' + pago.forma_pago + '" selected')
                + '</select></div>'
                + '<div class="col-8 col-md-3"><label class="small text-muted">Valor</label>'
                + '<input type="number" min="0" step="1" class="form-control form-control-sm"'
                + ' data-pago="valor" data-indice="' + indice + '" value="' + esc(pago.valor) + '"></div>'
                + '<div class="col-4 col-md-3"><label class="small text-muted">Ref.</label>'
                + '<input type="text" class="form-control form-control-sm" data-pago="referencia" data-indice="'
                + indice + '" value="' + esc(pago.referencia || '') + '"' + (electronico ? '' : ' disabled') + '></div>'
                + '<div class="col-12 col-md-2"><button type="button" class="btn btn-sm btn-outline-danger w-100"'
                + ' data-pago-eliminar="' + indice + '"><i class="fa-solid fa-trash"></i></button></div>'
                + '</div></div>';
        }).join('');

        calcularCambio();
    }

    function abrirCobro() {
        if (!estado.carrito.size) {
            aviso('warning', 'Agrega productos antes de cobrar');
            return;
        }
        if (!puede('ventas', 'pagar')) {
            aviso('warning', 'No tienes permiso para cobrar ventas');
            return;
        }
        if (!estado.turno) {
            aviso('warning', 'Abre un turno de caja antes de cobrar');
            return;
        }

        estado.pagos = [{ forma_pago: 'EFECTIVO', valor: String(totales().total), referencia: '' }];
        const recibido = $('recibido');
        if (recibido) recibido.value = String(totales().total);
        renderPagos();
        abrirModal('modal-cobro');
    }

    function pagosValidos() {
        const t = totales();
        const pagos = estado.pagos.map(function (pago) {
            return {
                forma_pago: pago.forma_pago,
                valor: entero(pago.valor),
                referencia: ELECTRONICAS.indexOf(pago.forma_pago) >= 0
                    ? (pago.referencia || '').trim() || null
                    : null
            };
        }).filter(function (pago) { return pago.valor > 0; });

        if (!pagos.length) {
            aviso('danger', 'Ingresa al menos un pago');
            return null;
        }

        const suma = pagos.reduce(function (acc, pago) { return acc + pago.valor; }, 0);
        if (suma !== t.total) {
            aviso('danger', 'La suma de los pagos debe igualar el total', 'Pagos: ' + pesos(suma) + ' · Total: ' + pesos(t.total));
            return null;
        }

        return pagos;
    }

    function calcularCambio() {
        const campo = $('cambio');
        if (!campo) return;
        const recibido = entero(($('recibido') && $('recibido').value) || 0);
        const efectivo = estado.pagos.reduce(function (acc, pago) {
            return acc + (pago.forma_pago === 'EFECTIVO' ? entero(pago.valor) : 0);
        }, 0);
        campo.value = pesos(Math.max(0, recibido - efectivo));
    }

    async function confirmarCobro() {
        if (estado.guardando) return;

        const pagos = pagosValidos();
        if (!pagos) return;

        if (!puede('ventas', 'confirmar')) {
            aviso('warning', 'No tienes permiso para confirmar el inventario de la venta');
            return;
        }

        const venta = await crearVenta(true);
        if (!venta) return;

        try {
            await API.post('/api/ventas', {
                action: 'pagar',
                id_venta: venta.id_venta,
                pagos: pagos
            });
            cerrarModal('modal-cobro');
            aviso('success', 'Venta cobrada y entregada correctamente', venta.numero_pedido || ('#' + venta.id_venta));
            await mostrarTicket(venta.id_venta);
            limpiarCarrito();
            await cargarProductos();
            await cargarTurno();
        } catch (error) {
            aviso('danger', 'La venta quedó creada y confirmada, pero el cobro falló. Revísala en el listado.', error.message);
        }
    }

    async function enviarCocina() {
        if (!puede('ventas', 'create')) {
            aviso('warning', 'No tienes permiso para crear ventas');
            return;
        }
        if (!puede('ventas', 'confirmar')) {
            aviso('warning', 'No tienes permiso para confirmar el inventario de la venta');
            return;
        }
        const venta = await crearVenta(true);
        if (!venta) return;
        aviso('success', 'Pedido confirmado y enviado a cocina sin cobrar', venta.numero_pedido || ('#' + venta.id_venta));
        limpiarCarrito();
        await cargarProductos();
    }

    async function mostrarTicket(idVenta) {
        try {
            const respuesta = await API.get('/api/ventas', {
                query: { action: 'ticket', id_venta: idVenta }
            });
            const ticket = dato(respuesta);
            if (!ticket) return;

            const negocio = ticket.negocio || {};
            $('ticket-negocio').textContent = negocio.nombre || 'Noventra';
            $('ticket-numero').textContent = ticket.numero_pedido || ('#' + ticket.id_venta);
            $('ticket-fecha').textContent = ticket.fecha_venta ? UI.fecha(ticket.fecha_venta) : '';
            $('ticket-items').innerHTML = (ticket.items || []).map(function (linea) {
                return '<div class="d-flex justify-content-between">'
                    + '<span>' + esc(linea.nombre) + ' x' + entero(linea.cantidad) + '</span>'
                    + '<span>' + pesos(linea.total) + '</span></div>';
            }).join('');
            $('ticket-pagos').innerHTML = (ticket.pagos || []).map(function (pago) {
                return '<div class="d-flex justify-content-between text-muted">'
                    + '<span>' + esc(pago.forma_pago.replace(/_/g, ' ')) + '</span>'
                    + '<span>' + pesos(pago.valor) + '</span></div>';
            }).join('');
            $('ticket-total').textContent = pesos(ticket.total);
            abrirModal('modal-ticket');
        } catch (error) {
            aviso('warning', 'No se pudo generar el ticket', error.message);
        }
    }

    //---------------------------------------------------------//
    // Eventos
    //---------------------------------------------------------//
    function conectarEventos() {
        const busqueda = $('buscar-producto');
        if (busqueda) {
            let temporizador = null;
            busqueda.addEventListener('input', function () {
                const termino = busqueda.value.trim();
                if (!termino) estado.busquedaRemota = null;
                renderProductos();
                if (temporizador) clearTimeout(temporizador);
                if (termino) temporizador = setTimeout(function () { buscarProductosRemoto(termino); }, 250);
            });
        }

        const catalogo = $('productos');
        if (catalogo) catalogo.addEventListener('click', function (evento) {
            const boton = evento.target.closest('[data-id-producto]');
            if (boton) agregarProducto(boton.dataset.idProducto);
        });

        const categorias = $('categorias');
        if (categorias) categorias.addEventListener('click', function (evento) {
            const boton = evento.target.closest('[data-categoria]');
            if (!boton) return;
            estado.categoria = boton.dataset.categoria || '';
            renderCategorias();
            renderProductos();
        });

        const barras = $('codigo-barras');
        if (barras) barras.addEventListener('keydown', function (evento) {
            if (evento.key === 'Enter') {
                evento.preventDefault();
                agregarPorCodigo();
            }
        });

        const carrito = $('carrito-items');
        if (carrito) {
            carrito.addEventListener('click', function (evento) {
                const boton = evento.target.closest('[data-carrito]');
                if (!boton) return;
                const fila = estado.carrito.get(boton.dataset.id);
                if (!fila) return;

                if (boton.dataset.carrito === 'inc') {
                    if (fila.stock !== null && fila.cantidad >= fila.stock) {
                        aviso('warning', 'No hay más stock disponible', fila.nombre);
                        return;
                    }
                    fila.cantidad += 1;
                    renderCarrito();
                } else if (boton.dataset.carrito === 'dec') {
                    fila.cantidad -= 1;
                    if (fila.cantidad <= 0) estado.carrito.delete(boton.dataset.id);
                    renderCarrito();
                } else if (boton.dataset.carrito === 'del') {
                    estado.carrito.delete(boton.dataset.id);
                    renderCarrito();
                }
            });

            carrito.addEventListener('change', function (evento) {
                const campo = evento.target.closest('[data-descuento]');
                if (!campo) return;
                const fila = estado.carrito.get(campo.dataset.descuento);
                if (!fila) return;
                fila.descuento = Math.min(entero(campo.value), entero(fila.precio) * entero(fila.cantidad));
                renderCarrito();
            });
        }

        const limpiar = $('btn-limpiar');
        if (limpiar) limpiar.addEventListener('click', function () {
            if (estado.carrito.size && !window.confirm('¿Vaciar el carrito?')) return;
            limpiarCarrito();
        });

        const cobrar = $('btn-cobrar');
        if (cobrar) cobrar.addEventListener('click', abrirCobro);

        const cocina = $('btn-cocina');
        if (cocina) cocina.addEventListener('click', enviarCocina);

        const agregarPago = $('btn-agregar-pago');
        if (agregarPago) agregarPago.addEventListener('click', function () {
            estado.pagos.push({ forma_pago: 'EFECTIVO', valor: '0', referencia: '' });
            renderPagos();
        });

        const pagos = $('pagos-lista');
        if (pagos) {
            pagos.addEventListener('input', function (evento) {
                const campo = evento.target.closest('[data-pago]');
                if (!campo) return;
                const fila = estado.pagos[Number(campo.dataset.indice)];
                if (!fila) return;
                fila[campo.dataset.pago] = campo.value;
                if (campo.dataset.pago === 'valor' || campo.dataset.pago === 'forma_pago') calcularCambio();
            });

            pagos.addEventListener('change', function (evento) {
                const campo = evento.target.closest('[data-pago="forma_pago"]');
                if (campo) renderPagos();
            });

            pagos.addEventListener('click', function (evento) {
                const boton = evento.target.closest('[data-pago-eliminar]');
                if (!boton || estado.pagos.length <= 1) return;
                estado.pagos.splice(Number(boton.dataset.pagoEliminar), 1);
                renderPagos();
            });
        }

        const recibido = $('recibido');
        if (recibido) recibido.addEventListener('input', calcularCambio);

        const confirmar = $('btn-confirmar-cobro');
        if (confirmar) confirmar.addEventListener('click', confirmarCobro);

        const imprimir = $('btn-imprimir-ticket');
        if (imprimir) imprimir.addEventListener('click', function () { window.print(); });

        document.addEventListener('keydown', function (evento) {
            if (evento.key === 'F2') {
                evento.preventDefault();
                if ($('buscar-producto')) $('buscar-producto').focus();
            } else if (evento.key === 'F4') {
                evento.preventDefault();
                if ($('codigo-barras')) $('codigo-barras').focus();
            } else if (evento.ctrlKey && evento.key === 'Enter') {
                evento.preventDefault();
                if ($('modal-cobro') && $('modal-cobro').classList.contains('show')) confirmarCobro();
                else abrirCobro();
            }
        });
    }

    async function init() {
        conectarEventos();
        conectarServicios();
        renderCarrito();
        renderTurno();
        await cargarDatos();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
