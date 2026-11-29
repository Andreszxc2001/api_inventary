/**
 * ============================================================
 *  API INVENTARIO - Dashboard y reportes con datos reales
 * ============================================================
 *  Todos los numeros vienen de GET /api/dashboard. Cada widget
 *  se carga por separado: si uno falla, los demas siguen visibles.
 * ============================================================
 */
(function (global) {
    'use strict';

    const ZONA = 'America/Bogota';
    const ESTADO_POR_DEFECTO = 'ENTREGADO';
    const estadoVacio = 'Sin datos para el periodo seleccionado';
    const graficos = {};
    const tablas = {};
    let perfil = null;
    let iniciado = false;
    let filtros = {
        rango: 'hoy',
        desde: '',
        hasta: '',
        granularidad: 'dia',
        estados: [ESTADO_POR_DEFECTO]
    };

    //---------------------------------------------------------//
    // Fechas en hora de Bogota (no UTC)
    //---------------------------------------------------------//
    function fechaBogota(fecha) {
        const partes = new Intl.DateTimeFormat('en-CA', {
            timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit'
        }).formatToParts(fecha || new Date());
        const valor = (tipo) => (partes.find((p) => p.type === tipo) || {}).value || '';
        return valor('year') + '-' + valor('month') + '-' + valor('day');
    }

    function sumarDias(fecha, dias) {
        const d = new Date(fecha + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + dias);
        return d.toISOString().slice(0, 10);
    }

    function actualizarFiltros() {
        const selector = document.getElementById('rango-tipo');
        const tipo = selector ? selector.value : 'hoy';
        const hoy = fechaBogota();
        let desde = hoy;
        let hasta = hoy;

        if (tipo === 'ayer') {
            desde = sumarDias(hoy, -1);
            hasta = desde;
        } else if (tipo === '7d') {
            desde = sumarDias(hoy, -6);
        } else if (tipo === 'mes') {
            desde = hoy.slice(0, 7) + '-01';
        } else if (tipo === 'personalizado') {
            desde = (document.getElementById('rango-desde') || {}).value || hoy;
            hasta = (document.getElementById('rango-hasta') || {}).value || hoy;
        }

        const granularidad = (document.getElementById('rango-granularidad') || {}).value || 'dia';
        const estadosSelector = document.getElementById('rango-estados');
        const estados = estadosSelector && estadosSelector.value === 'entregados-confirmados'
            ? ['CONFIRMADO', 'ENTREGADO']
            : [ESTADO_POR_DEFECTO];

        filtros = { rango: tipo, desde, hasta, granularidad, estados };
        actualizarEtiqueta();
        alternarFechasPersonalizadas(tipo);
    }

    function actualizarEtiqueta() {
        const etiqueta = document.getElementById('rango-etiqueta');
        if (!etiqueta) return;
        etiqueta.textContent = filtros.desde === filtros.hasta
            ? filtros.desde
            : filtros.desde + ' al ' + filtros.hasta;
    }

    function alternarFechasPersonalizadas(tipo) {
        const caja = document.getElementById('rango-personalizado');
        if (caja) caja.classList.toggle('d-none', tipo !== 'personalizado');
    }

    //---------------------------------------------------------//
    // Formato de montos en COP
    //---------------------------------------------------------//
    const formatoCOP = new Intl.NumberFormat('es-CO', {
        style: 'currency', currency: 'COP', maximumFractionDigits: 0
    });
    const formatoEntero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

    function dinero(valor) {
        const numero = Number(valor);
        return Number.isFinite(numero) ? formatoCOP.format(numero) : '—';
    }

    function entero(valor) {
        const numero = Number(valor);
        return Number.isFinite(numero) ? formatoEntero.format(numero) : '—';
    }

    function porcentaje(valor) {
        const numero = Number(valor);
        return Number.isFinite(numero) ? formatoEntero.format(numero) + ' %' : '—';
    }

    function texto(valor, defecto) {
        return valor === null || valor === undefined || valor === '' ? (defecto || '—') : String(valor);
    }

    function fechaCorta(valor) {
        if (!valor) return '—';
        return String(valor).replace('T', ' ').slice(0, 16);
    }

    function mensajeError(error) {
        return UI.esc(error && error.message ? error.message : 'No se pudo cargar la información');
    }

    function errorTabla(destino, error) {
        if (destino) {
            destino.innerHTML = UI.estadoTabla('Error al cargar', mensajeError(error), 'fa-solid fa-circle-exclamation');
        }
    }

    function estadoClase(estado) {
        return {
            ENTREGADO: 'bg-success', CONFIRMADO: 'bg-primary', PREPARANDO: 'bg-info text-dark',
            LISTO: 'bg-info text-dark', PENDIENTE: 'bg-warning text-dark', CANCELADO: 'bg-danger'
        }[estado] || 'bg-secondary';
    }

    function escaparCsv(valor) {
        if (valor === null || valor === undefined) return '""';
        const contenido = typeof valor === 'object' ? JSON.stringify(valor) : String(valor);
        return '"' + contenido.replace(/"/g, '""') + '"';
    }

    function guardarArchivo(nombre, contenido, tipo) {
        const mime = tipo || 'text/csv;charset=utf-8;';
        const url = URL.createObjectURL(new Blob(['\ufeff' + contenido], { type: mime }));
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = nombre;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    //---------------------------------------------------------//
    // Perfil y visibilidad de widgets
    //---------------------------------------------------------//
    function cargarPerfil() {
        if (!global.API || !API.me) return Promise.resolve(null);
        return API.me().then((respuesta) => {
            perfil = respuesta || {};
            return perfil;
        }).catch(() => {
            perfil = null;
            return null;
        });
    }

    function puedeVerReportes() {
        if (!perfil) return true;
        const credenciales = perfil.credenciales || {};
        const read = (((credenciales.reportes || {}).view_reports || {}).read) === true;
        const rol = String((perfil.usuario || {}).rol?.nombre_rol || (perfil.usuario || {}).nombre_rol || '').toLowerCase();
        return read || rol === 'admin' || rol === 'administrador';
    }

    function aplicarVisibilidad() {
        if (puedeVerReportes()) return;
        Array.prototype.forEach.call(
            document.querySelectorAll('[data-requiere-reportes]'),
            (elemento) => elemento.classList.add('d-none')
        );
    }

    //---------------------------------------------------------//
    // Peticion de un widget
    //---------------------------------------------------------//
    function consultar(widget, opciones) {
        const query = Object.assign({}, filtros, opciones || {}, { widget });
        return API.get('/api/dashboard', { query }).then((respuesta) => respuesta.data);
    }

    function colorVariacion(valor, elemento) {
        if (!elemento) return;
        const numero = Number(valor);
        elemento.classList.remove('text-success', 'text-danger', 'text-muted');
        if (!Number.isFinite(numero)) {
            elemento.textContent = '—';
            elemento.classList.add('text-muted');
            return;
        }
        const signo = numero > 0 ? '+' : '';
        elemento.textContent = signo + formatoEntero.format(numero) + ' %';
        elemento.classList.add(numero >= 0 ? 'text-success' : 'text-danger');
    }

    function asignar(id, valor) {
        const elemento = document.getElementById(id);
        if (elemento) elemento.textContent = valor;
    }

    //---------------------------------------------------------//
    // Carga independiente por widget con estados de carga/vacio/error
    //---------------------------------------------------------//
    function cargar(widget, contenedorId, pintar) {
        const destino = document.getElementById(contenedorId);
        if (!destino) return Promise.resolve();

        if (graficos[contenedorId]) {
            try { graficos[contenedorId].destroy(); } catch (e) { void e; }
            delete graficos[contenedorId];
        }

        const esTabla = destino.tagName === 'TBODY';
        if (esTabla) destino = reiniciarTabla(destino);
        destino.innerHTML = esTabla
            ? UI.estadoTabla('Cargando…', '', 'fa-solid fa-circle-notch')
            : '<div class="table-state"><i class="fas fa-circle-notch fa-spin"></i>'
              + '<span class="table-state-title">Cargando…</span></div>';

        return consultar(widget).then((datos) => {
            const filas = extraerFilas(datos);
            if (!filas.length && pintar.vacio !== false) {
                destino.innerHTML = esTabla
                    ? UI.estadoTabla(estadoVacio, '', 'fa-solid fa-inbox')
                    : '<div class="table-state"><i class="fas fa-inbox"></i>'
                      + '<span class="table-state-title">' + estadoVacio + '</span></div>';
                return;
            }
            destino.innerHTML = '';
            pintar(datos || {}, destino);
        }).catch((error) => {
            const mensaje = UI.esc(error && error.message ? error.message : 'No se pudo cargar el widget');
            destino.innerHTML = esTabla
                ? UI.estadoTabla('Error al cargar', mensaje, 'fa-solid fa-circle-exclamation')
                : '<div class="table-state"><i class="fas fa-circle-exclamation"></i>'
                  + '<span class="table-state-title">Error al cargar</span>'
                  + '<span class="table-state-text">' + mensaje + '</span>'
                  + '<button type="button" class="btn btn-sm btn-outline-primary mt-2" data-reintentar="'
                  + UI.esc(widget) + '" data-contenedor="' + UI.esc(contenedorId)
                  + '">Reintentar</button></div>';
        });
    }

    function extraerFilas(datos) {
        if (Array.isArray(datos)) return datos;
        if (!datos || typeof datos !== 'object') return [];
        for (const valor of Object.values(datos)) {
            if (Array.isArray(valor) && valor.length) return valor;
            if (valor && typeof valor === 'object' && extraerFilas(valor).length) return [valor];
        }
        return [];
    }

    function reiniciarTabla(destino) {
        if (tablas[destino.id] && tablas[destino.id].destroy) {
            try { tablas[destino.id].destroy(); } catch (e) { void e; }
            delete tablas[destino.id];
            return document.getElementById(destino.id) || destino;
        }
        return destino;
    }

    function renderTabla(destino, columnas, datos, mensajeVacio) {
        if (!destino) return;
        if (!datos || !datos.length) {
            destino.innerHTML = UI.estadoTabla(mensajeVacio || estadoVacio, '', 'fa-solid fa-inbox');
            return;
        }

        if (destino.hasAttribute && destino.hasAttribute('data-columnas-dinamicas')) {
            const tabla = destino.closest && destino.closest('table');
            const filaCabecera = tabla && tabla.tHead && tabla.tHead.rows[0];
            if (filaCabecera) {
                filaCabecera.innerHTML = columnas.map((columna) =>
                    '<th>' + UI.esc(columna.titulo || columna.clave) + '</th>'
                ).join('');
            }
        }

        destino = reiniciarTabla(destino);

        const tabla = destino.closest ? destino.closest('table') : null;
        if (tabla) delete tabla.dataset.dtInit;

        if (tabla && !tabla.querySelector('thead')) {
            const thead = document.createElement('thead');
            thead.innerHTML = '<tr>' + columnas.map((columna) => '<th>' + UI.esc(columna.titulo || columna.clave) + '</th>').join('') + '</tr>';
            tabla.insertBefore(thead, destino);
        }

        destino.innerHTML = datos.map((fila) => '<tr>' + columnas.map((columna) => {
            const valor = fila[columna.clave];
            let contenido = UI.esc(texto(valor, '—'));
            if (columna.tipo === 'dinero') contenido = UI.esc(dinero(valor));
            if (columna.tipo === 'entero') contenido = UI.esc(entero(valor));
            if (columna.tipo === 'porcentaje') contenido = UI.esc(porcentaje(valor));
            const clase = columna.clase || (columna.tipo === 'dinero' ? 'text-end fw-semibold text-nowrap' : '');
            return '<td class="' + clase + '">' + contenido + '</td>';
        }).join('') + '</tr>').join('');

        iniciarTabla(destino);
    }

    function iniciarTabla(tbody) {
        const tabla = tbody && tbody.closest ? tbody.closest('table') : null;
        if (!tabla || !global.simpleDatatables || tabla.dataset.dtInit) return;
        try {
            tablas[tbody.id] = new simpleDatatables.DataTable(tabla, { perPageSelect: [5, 10, 15, ['All', -1]] });
            tabla.dataset.dtInit = '1';
        } catch (e) {
            console.warn('[dashboard] simple-datatables no se pudo inicializar:', e.message);
        }
    }

    function renderGrafico(id, opciones) {
        const caja = document.getElementById(id);
        if (!caja || !global.ApexCharts) return;
        if (graficos[id]) {
            try { graficos[id].destroy(); } catch (e) { void e; }
        }
        graficos[id] = new ApexCharts(caja, opciones);
        graficos[id].render();
    }

    //---------------------------------------------------------//
    // Pintado de widgets del panel principal
    //---------------------------------------------------------//
    function pintarKpis(datos) {
        const actual = datos.actual || {};
        const variacion = datos.variacion || {};
        const cancelaciones = datos.cancelaciones || {};
        asignar('kpi-ingreso', dinero(actual.ingreso));
        asignar('kpi-pedidos', entero(actual.pedidos));
        asignar('kpi-ticket', dinero(actual.ticket_promedio));
        asignar('kpi-margen', dinero(actual.margen));
        asignar('kpi-margen-porcentaje', porcentaje(actual.margen_porcentaje));
        asignar('kpi-cancelaciones', entero(cancelaciones.pedidos));
        colorVariacion(variacion.ingreso, document.getElementById('kpi-ingreso-var'));
        colorVariacion(variacion.pedidos, document.getElementById('kpi-pedidos-var'));
        colorVariacion(variacion.ticket_promedio, document.getElementById('kpi-ticket-var'));
        colorVariacion(variacion.margen, document.getElementById('kpi-margen-var'));
    }
    pintarKpis.vacio = false;

    function pintarKpisReportes(datos) {
        const actual = datos.actual || {};
        const cancelaciones = datos.cancelaciones || {};
        asignar('rep-kpi-ingreso', dinero(actual.ingreso));
        asignar('rep-kpi-pedidos', entero(actual.pedidos));
        asignar('rep-kpi-ticket', dinero(actual.ticket_promedio));
        asignar('rep-kpi-margen', dinero(actual.margen));
        asignar('rep-kpi-margen-porcentaje', porcentaje(actual.margen_porcentaje));
        asignar('rep-kpi-cancelaciones', entero(cancelaciones.pedidos));
    }
    pintarKpisReportes.vacio = false;

    function pintarSerieEn(id, datos) {
        const actual = datos.actual || [];
        const anterior = datos.anterior || [];
        const anteriorPorFecha = new Map(anterior.map((fila) => [fila.periodo, fila.ingreso]));
        renderGrafico(id, {
            chart: {
                type: 'bar', height: 320, toolbar: { show: false }, fontFamily: 'Open Sans, sans-serif'
            },
            series: [
                { name: 'Periodo actual', data: actual.map((fila) => Number(fila.ingreso) || 0) },
                { name: 'Periodo anterior', data: actual.map((fila) => Number(anteriorPorFecha.get(fila.periodo)) || 0) }
            ],
            colors: ['#095def', '#b8c9e6'],
            plotOptions: { bar: { borderRadius: 6, columnWidth: '55%' } },
            dataLabels: { enabled: false },
            xaxis: { categories: actual.map((fila) => fila.periodo) },
            legend: { position: 'top' },
            tooltip: { y: { formatter: (valor) => dinero(valor) } }
        });
    }

    function pintarSerie(datos) {
        pintarSerieEn('chart-ventas', datos);
    }

    function pintarSerieReportes(datos) {
        pintarSerieEn('chart-ventas-reportes', datos);
    }

    pintarSerie.vacio = false;
    pintarSerieReportes.vacio = false;

    function pintarProductos(datos, destino) {
        renderTabla(destino, [
            { titulo: 'Producto', clave: 'producto' },
            { titulo: 'Unidades', clave: 'cantidad', tipo: 'entero', clase: 'text-center' },
            { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' },
            { titulo: 'Margen', clave: 'margen', tipo: 'dinero' }
        ], datos.top || []);
    }

    function pintarUltimas(datos, destino) {
        destino = reiniciarTabla(destino);
        const claseEstado = {
            ENTREGADO: 'bg-success', CONFIRMADO: 'bg-primary', PREPARANDO: 'bg-info text-dark',
            LISTO: 'bg-info text-dark', PENDIENTE: 'bg-warning text-dark', CANCELADO: 'bg-danger'
        };
        destino.innerHTML = (datos.datos || []).map((fila) => '<tr>'
            + '<td class="fw-bold">' + UI.esc(texto(fila.pedido)) + '</td>'
            + '<td class="text-muted small text-nowrap d-none d-md-table-cell">' + UI.esc(texto(fila.fecha)) + '</td>'
            + '<td>' + UI.esc(texto(fila.cliente, 'Consumidor final')) + '</td>'
            + '<td class="d-none d-lg-table-cell text-break">' + UI.esc(texto(fila.productos, '—')) + '</td>'
            + '<td class="text-end fw-semibold text-nowrap">' + UI.esc(dinero(fila.total)) + '</td>'
            + '<td class="text-center"><span class="badge ' + (claseEstado[fila.estado] || 'bg-secondary')
            + '">' + UI.esc(texto(fila.estado)) + '</span></td>'
            + '</tr>').join('');
        iniciarTabla(destino);
    }

    function pintarHeatmapEn(id, datos) {
        const filas = datos.datos || [];
        const nombres = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
        const series = nombres.map((nombre, indice) => {
            const dia = indice + 1;
            return {
                name: nombre,
                data: Array.from({ length: 24 }, (_, hora) => {
                    const fila = filas.find((item) => Number(item.dia) === dia && Number(item.hora) === hora);
                    return { x: String(hora).padStart(2, '0') + 'h', y: fila ? Number(fila.pedidos) : 0 };
                })
            };
        });
        renderGrafico(id, {
            chart: { type: 'heatmap', height: 320, toolbar: { show: false }, fontFamily: 'Open Sans, sans-serif' },
            series,
            dataLabels: { enabled: false },
            colors: ['#095def'],
            plotOptions: { heatmap: { radius: 2, enableShades: true } },
            xaxis: { type: 'category' },
            legend: { show: false }
        });
    }

    function pintarHeatmap(datos) {
        pintarHeatmapEn('chart-calor', datos);
    }

    function pintarHeatmapReportes(datos) {
        pintarHeatmapEn('chart-calor-reportes', datos);
    }

    pintarHeatmap.vacio = false;
    pintarHeatmapReportes.vacio = false;

    function pintarInventario(datos, destino) {
        const bajo = datos.bajo_minimo || [];
        const lotes = datos.lotes_por_vencer || [];
        asignar('inv-valor-total', dinero(datos.valor_total));
        asignar('inv-bajo-minimo', entero(bajo.length));
        asignar('inv-lotes-vencer', entero(lotes.length));
        asignar('inv-mermas', dinero((datos.mermas || {}).costo));
        asignar('sys-inventario', entero(bajo.length) + ' alertas');
        renderTabla(destino, [
            { titulo: 'Artículo', clave: 'articulo' },
            { titulo: 'Stock', clave: 'stock', tipo: 'entero', clase: 'text-end' },
            { titulo: 'Mínimo', clave: 'minimo', tipo: 'entero', clase: 'text-end' }
        ], bajo);
    }
    pintarInventario.vacio = false;

    function pintarCaja(datos, destino) {
        asignar('caja-efectivo', dinero(datos.efectivo_esperado));
        asignar('caja-diferencia', dinero(datos.diferencia_total));
        asignar('caja-abiertos', entero(datos.turnos_abiertos));
        const turnosAbiertos = Number(datos.turnos_abiertos) || 0;
        asignar('sys-caja', turnosAbiertos > 0 ? 'Abierta · ' + entero(turnosAbiertos) : 'Cerrada');
        renderTabla(destino, [
            { titulo: 'Turno', clave: 'id_turno' },
            { titulo: 'Cajero', clave: 'cajero' },
            { titulo: 'Apertura', clave: 'apertura' },
            { titulo: 'Esperado', clave: 'saldo_esperado', tipo: 'dinero' },
            { titulo: 'Contado', clave: 'saldo_contado', tipo: 'dinero' },
            { titulo: 'Diferencia', clave: 'diferencia', tipo: 'dinero' },
            { titulo: 'Estado', clave: 'estado' }
        ], datos.turnos || []);
    }
    pintarCaja.vacio = false;

    //---------------------------------------------------------//
    // Reportes detallados
    //---------------------------------------------------------//
    const REPORTES_TABLAS = [
        {
            widget: 'productos', destino: 'rep-productos', dato: 'top',
            columnas: [
                { titulo: 'Producto', clave: 'producto' },
                { titulo: 'Unidades', clave: 'cantidad', tipo: 'entero', clase: 'text-center' },
                { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' },
                { titulo: 'Margen', clave: 'margen', tipo: 'dinero' }
            ]
        },
        {
            widget: 'servicios', destino: 'rep-servicios', dato: 'datos',
            columnas: [
                { titulo: 'Servicio', clave: 'valor' },
                { titulo: 'Pedidos', clave: 'pedidos', tipo: 'entero', clase: 'text-center' },
                { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' }
            ]
        },
        {
            widget: 'pagos', destino: 'rep-pagos', dato: 'datos',
            columnas: [
                { titulo: 'Forma de pago', clave: 'valor' },
                { titulo: 'Pagos', clave: 'pagos', tipo: 'entero', clase: 'text-center' },
                { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' }
            ]
        },
        {
            widget: 'categorias', destino: 'rep-categorias', dato: 'datos',
            columnas: [
                { titulo: 'Categoría', clave: 'valor' },
                { titulo: 'Unidades', clave: 'cantidad', tipo: 'entero', clase: 'text-center' },
                { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' }
            ]
        },
        {
            widget: 'cajeros', destino: 'rep-cajeros', dato: 'datos',
            columnas: [
                { titulo: 'Cajero', clave: 'valor' },
                { titulo: 'Pedidos', clave: 'pedidos', tipo: 'entero', clase: 'text-center' },
                { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' }
            ]
        },
        {
            widget: 'costos', destino: 'rep-costos', dato: 'datos',
            columnas: [
                { titulo: 'Insumo', clave: 'articulo' },
                { titulo: 'Cantidad', clave: 'cantidad_actual', tipo: 'entero', clase: 'text-end' },
                { titulo: 'Precio actual', clave: 'precio_actual', tipo: 'dinero' },
                { titulo: 'Precio anterior', clave: 'precio_anterior', tipo: 'dinero' }
            ]
        },
        {
            widget: 'rentabilidad', destino: 'rep-rentabilidad', dato: 'datos',
            columnas: [
                { titulo: 'Producto', clave: 'producto' },
                { titulo: 'Precio', clave: 'precio', tipo: 'dinero' },
                { titulo: 'Costo receta', clave: 'costo_receta', tipo: 'dinero' },
                { titulo: 'Margen %', clave: 'margen_porcentaje', tipo: 'porcentaje' },
                { titulo: 'Unidades', clave: 'unidades_vendidas', tipo: 'entero', clase: 'text-end' },
                { titulo: 'Margen real', clave: 'margen_real', tipo: 'dinero' }
            ]
        },
        {
            widget: 'caja', destino: 'rep-caja', dato: 'turnos',
            columnas: [
                { titulo: 'Turno', clave: 'id_turno' },
                { titulo: 'Cajero', clave: 'cajero' },
                { titulo: 'Apertura', clave: 'apertura' },
                { titulo: 'Esperado', clave: 'saldo_esperado', tipo: 'dinero' },
                { titulo: 'Contado', clave: 'saldo_contado', tipo: 'dinero' },
                { titulo: 'Diferencia', clave: 'diferencia', tipo: 'dinero' },
                { titulo: 'Estado', clave: 'estado' }
            ]
        },
        {
            widget: 'ultimas_ventas', destino: 'rep-ultimas-ventas', dato: 'datos',
            columnas: [
                { titulo: 'Pedido', clave: 'pedido' },
                { titulo: 'Fecha', clave: 'fecha' },
                { titulo: 'Cliente', clave: 'cliente' },
                { titulo: 'Productos', clave: 'productos' },
                { titulo: 'Total', clave: 'total', tipo: 'dinero' },
                { titulo: 'Estado', clave: 'estado' }
            ]
        }
    ];

    const WIDGETS_EXPORTAR = [
        'kpis', 'serie', 'productos', 'servicios', 'pagos', 'categorias', 'cajeros',
        'heatmap', 'inventario', 'compras', 'costos', 'caja', 'rentabilidad', 'ultimas_ventas'
    ];

    function aplanar(datos) {
        if (Array.isArray(datos)) return datos;
        const filas = [];
        Object.entries(datos || {}).forEach(([clave, valor]) => {
            if (Array.isArray(valor)) {
                valor.forEach((fila) => filas.push(Object.assign({ seccion: clave }, fila)));
            } else if (valor && typeof valor === 'object') {
                filas.push(Object.assign({ seccion: clave }, valor));
            } else {
                filas.push({ seccion: clave, indicador: clave, valor });
            }
        });
        return filas;
    }

    function columnasDe(filas) {
        const claves = [];
        filas.forEach((fila) => Object.keys(fila).forEach((clave) => {
            if (!claves.includes(clave)) claves.push(clave);
        }));
        return claves.slice(0, 10).map((clave) => ({
            titulo: clave.replace(/_/g, ' '),
            clave
        }));
    }

    function aCsvPlano(seccion, datos) {
        const filas = aplanar(datos);
        const columnas = columnasDe(filas);
        const cabecera = ['seccion'].concat(columnas.map((columna) => columna.titulo));
        const lineas = filas.map((fila) => ['seccion'].concat(columnas.map((columna) => fila[columna.clave])));
        return [cabecera, ...lineas].map((fila) => fila.map(escaparCsv).join(',')).join('\n');
    }

    function cargarKpisReportes() {
        const ids = [
            'rep-kpi-ingreso', 'rep-kpi-pedidos', 'rep-kpi-ticket',
            'rep-kpi-margen', 'rep-kpi-margen-porcentaje', 'rep-kpi-cancelaciones'
        ];
        ids.forEach((id) => asignar(id, '—'));
        return consultar('kpis').then((datos) => {
            pintarKpisReportes(datos);
            consultar('caja').then((valores) => {
                asignar('rep-kpi-efectivo', dinero(valores.efectivo_esperado));
            }).catch(() => asignar('rep-kpi-efectivo', '—'));
        }).catch((error) => {
            ids.forEach((id) => asignar(id, '—'));
            UI.alerta('danger', 'No se pudieron cargar los indicadores: ' + mensajeError(error));
        });
    }

    function pintarComprasReportes(datos) {
        const proveedores = document.getElementById('rep-compras');
        const periodos = document.getElementById('rep-compras-periodo');
        renderTabla(proveedores, [
            { titulo: 'Proveedor', clave: 'proveedor' },
            { titulo: 'Compras', clave: 'compras', tipo: 'entero', clase: 'text-center' },
            { titulo: 'Gasto', clave: 'gasto', tipo: 'dinero' }
        ], datos.por_proveedor || []);
        renderTabla(periodos, [
            { titulo: 'Periodo', clave: 'periodo' },
            { titulo: 'Gasto', clave: 'gasto', tipo: 'dinero' }
        ], datos.por_periodo || []);
        const filas = datos.por_periodo || [];
        renderGrafico('chart-compras-reportes', {
            chart: { type: 'area', height: 220, toolbar: { show: false }, fontFamily: 'Open Sans, sans-serif' },
            series: [{ name: 'Gasto', data: filas.map((fila) => Number(fila.gasto) || 0) }],
            colors: ['#2f9bd6'],
            stroke: { curve: 'smooth', width: 2 },
            fill: { type: 'gradient', gradient: { opacityFrom: 0.35, opacityTo: 0.05 } },
            dataLabels: { enabled: false },
            xaxis: { categories: filas.map((fila) => fila.periodo) },
            tooltip: { y: { formatter: (valor) => dinero(valor) } }
        });
    }

    function cargarComprasReportes() {
        const destinos = ['rep-compras', 'rep-compras-periodo'];
        destinos.forEach((id) => {
            const destino = document.getElementById(id);
            if (destino) destino.innerHTML = UI.estadoTabla('Cargando…', '', 'fa-solid fa-circle-notch');
        });
        return consultar('compras').then((datos) => pintarComprasReportes(datos)).catch((error) => {
            destinos.forEach((id) => errorTabla(document.getElementById(id), error));
        });
    }

    function pintarInventarioReportes(datos) {
        asignar('rep-inv-valor', dinero(datos.valor_total));
        asignar('rep-inv-bajo', entero((datos.bajo_minimo || []).length));
        asignar('rep-inv-lotes', entero((datos.lotes_por_vencer || []).length));
        asignar('rep-inv-mermas', dinero((datos.mermas || {}).costo));
        renderTabla(document.getElementById('rep-inventario-bajo'), [
            { titulo: 'Artículo', clave: 'articulo' },
            { titulo: 'Stock', clave: 'stock', tipo: 'entero', clase: 'text-end' },
            { titulo: 'Mínimo', clave: 'minimo', tipo: 'entero', clase: 'text-end' }
        ], datos.bajo_minimo || []);
        renderTabla(document.getElementById('rep-inventario-lotes'), [
            { titulo: 'Artículo', clave: 'articulo' },
            { titulo: 'Lote', clave: 'lote' },
            { titulo: 'Vencimiento', clave: 'vencimiento' },
            { titulo: 'Disponible', clave: 'disponible', tipo: 'entero', clase: 'text-end' }
        ], datos.lotes_por_vencer || []);
    }

    function cargarInventarioReportes() {
        const resumen = ['rep-inv-valor', 'rep-inv-bajo', 'rep-inv-lotes', 'rep-inv-mermas'];
        const tablas = ['rep-inventario-bajo', 'rep-inventario-lotes'];
        resumen.forEach((id) => asignar(id, '—'));
        tablas.forEach((id) => {
            const destino = document.getElementById(id);
            if (destino) destino.innerHTML = UI.estadoTabla('Cargando…', '', 'fa-solid fa-circle-notch');
        });
        return consultar('inventario').then((datos) => pintarInventarioReportes(datos)).catch((error) => {
            tablas.forEach((id) => errorTabla(document.getElementById(id), error));
        });
    }

    function filasDetalleVentas(ventas) {
        return (ventas || []).map((venta) => {
            const detalles = venta.detalles || [];
            const productos = detalles.map((linea) => {
                const nombre = (linea.productos && linea.productos.nombre_producto) || linea.nombre_producto || 'Producto';
                return nombre + ' x' + (Number(linea.cantidad) || 0);
            }).join(', ');
            const cliente = (venta.clientes && venta.clientes.nombre_cliente)
                || (venta.cliente && venta.cliente.nombre_cliente)
                || 'Consumidor final';
            return {
                pedido: texto(venta.numero_pedido, venta.id_venta),
                fecha: fechaCorta(venta.fecha_venta),
                cliente,
                tipo_servicio: texto(venta.tipo_servicio),
                productos: productos || '—',
                subtotal: Number(venta.subtotal) || 0,
                descuento: Number(venta.descuento) || 0,
                impuesto: Number(venta.impuesto) || 0,
                total: Number(venta.total) || 0,
                estado: texto(venta.estado_pedido),
                id_venta: venta.id_venta
            };
        });
    }

    function filtrarDetalleVentas(ventas) {
        const estados = filtros.estados.map((estado) => String(estado).toUpperCase());
        return filasDetalleVentas(ventas)
            .filter((fila) => estados.includes(String(fila.estado).toUpperCase()))
            .slice(0, 200);
    }

    function consultarDetalleVentas() {
        return API.get('/api/ventas', {
            query: { fecha_desde: filtros.desde, fecha_hasta: filtros.hasta }
        }).then((respuesta) => (Array.isArray(respuesta.data) ? respuesta.data : []));
    }

    function pintarDetalleVentas(filas, destino) {
        if (!destino) return;
        if (!filas.length) {
            destino.innerHTML = UI.estadoTabla(estadoVacio, '', 'fa-solid fa-inbox');
            return;
        }
        destino.innerHTML = filas.map((fila) => '<tr>'
            + '<td class="fw-bold">' + UI.esc(fila.pedido) + '</td>'
            + '<td class="text-muted small text-nowrap">' + UI.esc(fila.fecha) + '</td>'
            + '<td>' + UI.esc(fila.cliente) + '</td>'
            + '<td class="d-none d-lg-table-cell text-break">' + UI.esc(fila.productos) + '</td>'
            + '<td class="d-none d-xl-table-cell">' + UI.esc(fila.tipo_servicio) + '</td>'
            + '<td class="text-end">' + UI.esc(dinero(fila.total)) + '</td>'
            + '<td class="text-center"><span class="badge ' + estadoClase(fila.estado) + '">'
            + UI.esc(fila.estado) + '</span></td>'
            + '<td class="text-end"><a class="btn btn-sm btn-outline-primary reportes-btn-csv" title="Abrir venta" '
            + 'href="../ventas/detalle_venta.html?id_venta=' + encodeURIComponent(fila.id_venta) + '">'
            + '<i class="fa-solid fa-arrow-up-right-from-square"></i></a></td>'
            + '</tr>').join('');
        const tabla = destino.closest ? destino.closest('table') : null;
        if (tabla && tabla.tHead && tabla.tHead.rows[0]) {
            tabla.tHead.rows[0].innerHTML = [
                'Pedido', 'Fecha', 'Cliente', 'Productos', 'Servicio', 'Total', 'Estado', ''
            ].map((titulo) => '<th>' + UI.esc(titulo) + '</th>').join('');
        }
        iniciarTabla(destino);
    }

    function cargarDetalleVentas(destino) {
        if (!destino) return Promise.resolve();
        destino.innerHTML = UI.estadoTabla('Cargando…', '', 'fa-solid fa-circle-notch');
        return consultarDetalleVentas().then((ventas) => {
            pintarDetalleVentas(filtrarDetalleVentas(ventas), destino);
        }).catch((error) => errorTabla(destino, error));
    }

    function descargarCsv(widget) {
        const query = Object.assign({}, filtros, { widget, formato: 'csv' });
        return API.get('/api/dashboard', { query }).then((respuesta) => {
            const csv = typeof respuesta.data === 'string' ? respuesta.data : '';
            if (!csv) {
                UI.alerta('info', 'No hay datos para exportar en este periodo');
                return;
            }
            guardarArchivo(widget + '_' + filtros.desde + '_' + filtros.hasta + '.csv', csv);
        }).catch((error) => UI.alerta('danger', 'No se pudo exportar: ' + mensajeError(error)));
    }

    function descargarDetalleCsv() {
        return consultarDetalleVentas().then((ventas) => {
            const csv = aCsvPlano('detalle_ventas', filtrarDetalleVentas(ventas));
            guardarArchivo('detalle_ventas_' + filtros.desde + '_' + filtros.hasta + '.csv', csv);
        }).catch((error) => UI.alerta('danger', 'No se pudo exportar: ' + mensajeError(error)));
    }

    function descargarTodoCsv() {
        const nombre = 'reportes_' + filtros.desde + '_' + filtros.hasta + '.csv';
        return Promise.all(WIDGETS_EXPORTAR.map((widget) =>
            consultar(widget)
                .then((datos) => aCsvPlano(widget, datos))
                .catch(() => '')
        )).then((bloques) => {
            consultarDetalleVentas().then((ventas) => {
                const bloqueDetalle = aCsvPlano('detalle_ventas', filtrarDetalleVentas(ventas));
                guardarArchivo(nombre, bloques.concat(bloqueDetalle).filter(Boolean).join('\n\n'));
            }).catch(() => guardarArchivo(nombre, bloques.filter(Boolean).join('\n\n')));
        }).catch((error) => UI.alerta('danger', 'No se pudo exportar: ' + mensajeError(error)));
    }

    function excelColumnas(cantidad) {
        const anchos = [26, 20, 20, 18, 18, 16, 16, 15, 15, 14];
        return '<colgroup>' + Array.from({ length: cantidad }, (_, indice) =>
            '<col style="width:' + (anchos[indice] || 14) + 'mm">'
        ).join('') + '</colgroup>';
    }

    function excelCabecera(titulo, subtitulo) {
        return '<tr><td colspan="10" class="titulo-principal">' + UI.esc(titulo) + '</td></tr>'
            + '<tr><td colspan="10" class="subtitulo">'
            + UI.esc(subtitulo + ' · Generado ' + new Date().toLocaleString('es-CO', { timeZone: ZONA }))
            + '</td></tr>';
    }

    function excelCelda(fila, columna) {
        let clase = '';
        if (columna.tipo === 'dinero') clase = 'money';
        if (columna.tipo === 'entero') clase = 'numero';
        if (columna.tipo === 'porcentaje') clase = 'porcentaje';
        if (columna.clave === 'estado') clase = 'estado';
        const valor = columna.tipo === 'dinero' || columna.tipo === 'entero' || columna.tipo === 'porcentaje'
            ? (Number(fila[columna.clave]) || 0)
            : texto(fila[columna.clave], '');
        return '<td class="' + clase + '">' + UI.esc(valor) + '</td>';
    }

    function excelTabla(titulo, columnas, datos) {
        let html = '<tr><td colspan="' + columnas.length + '" class="titulo-seccion">' + UI.esc(titulo) + '</td></tr>'
            + '<tr>' + columnas.map((columna) => '<th>' + UI.esc(columna.titulo) + '</th>').join('') + '</tr>';
        if (!datos || !datos.length) {
            html += '<tr><td colspan="' + columnas.length + '" class="vacio">Sin datos para el periodo seleccionado</td></tr>';
            return html;
        }
        datos.forEach((fila) => {
            html += '<tr>' + columnas.map((columna) => excelCelda(fila, columna)).join('') + '</tr>';
        });
        return html;
    }

    function excelHoja(nombre, contenido) {
        return { nombre, html: excelColumnas(10) + contenido };
    }

    function construirHojasExcel(datos, detalle) {
        const kpis = datos.kpis || {};
        const serie = datos.serie || {};
        const compras = datos.compras || {};
        const inventario = datos.inventario || {};
        const costos = datos.costos || {};
        const caja = datos.caja || {};
        const rentabilidad = datos.rentabilidad || {};
        const actual = kpis.actual || {};
        const cancelaciones = kpis.cancelaciones || {};
        const mermas = inventario.mermas || {};
        const rango = filtros.desde === filtros.hasta ? filtros.desde : filtros.desde + ' al ' + filtros.hasta;
        const config = (widget) => REPORTES_TABLAS.find((item) => item.widget === widget);
        const filasDe = (widget) => {
            const item = config(widget);
            if (!item || !datos[widget]) return [];
            return (datos[widget][item.dato]) || [];
        };

        const columnasDetalle = [
            { titulo: 'Pedido', clave: 'pedido' },
            { titulo: 'Fecha', clave: 'fecha' },
            { titulo: 'Cliente', clave: 'cliente' },
            { titulo: 'Servicio', clave: 'tipo_servicio' },
            { titulo: 'Productos', clave: 'productos' },
            { titulo: 'Subtotal', clave: 'subtotal', tipo: 'dinero' },
            { titulo: 'Descuento', clave: 'descuento', tipo: 'dinero' },
            { titulo: 'Impuesto', clave: 'impuesto', tipo: 'dinero' },
            { titulo: 'Total', clave: 'total', tipo: 'dinero' },
            { titulo: 'Estado', clave: 'estado' }
        ];

        return [
            excelHoja('Resumen', excelCabecera('Noventra · Reportes ejecutivos', rango)
                + excelTabla('Indicadores del periodo', [
                    { titulo: 'Indicador', clave: 'indicador' }, { titulo: 'Valor', clave: 'valor' }
                ], [
                    { indicador: 'Ingresos', valor: dinero(actual.ingreso) },
                    { indicador: 'Pedidos', valor: entero(actual.pedidos) },
                    { indicador: 'Ticket promedio', valor: dinero(actual.ticket_promedio) },
                    { indicador: 'Margen', valor: dinero(actual.margen) },
                    { indicador: 'Margen %', valor: porcentaje(actual.margen_porcentaje) },
                    { indicador: 'Cancelaciones', valor: entero(cancelaciones.pedidos) },
                    { indicador: 'Efectivo esperado', valor: dinero(caja.efectivo_esperado) }
                ])
                + excelTabla('Ventas por periodo', [
                    { titulo: 'Periodo', clave: 'periodo' },
                    { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' },
                    { titulo: 'Pedidos', clave: 'pedidos', tipo: 'entero' }
                ], serie.actual || [])
                + excelTabla('Compras por periodo', [
                    { titulo: 'Periodo', clave: 'periodo' },
                    { titulo: 'Gasto', clave: 'gasto', tipo: 'dinero' }
                ], compras.por_periodo || [])),
            excelHoja('Ventas', excelCabecera('Ventas', rango)
                + ['productos', 'servicios', 'pagos', 'categorias', 'cajeros'].map((widget) => {
                    const item = config(widget);
                    return excelTabla(item.columnas[0].titulo + ' · ' + widget, item.columnas, filasDe(widget));
                }).join('')
                + excelTabla('Mapa de calor día/hora', [
                    { titulo: 'Día', clave: 'dia', tipo: 'entero' },
                    { titulo: 'Hora', clave: 'hora', tipo: 'entero' },
                    { titulo: 'Pedidos', clave: 'pedidos', tipo: 'entero' },
                    { titulo: 'Ingreso', clave: 'ingreso', tipo: 'dinero' }
                ], (datos.heatmap || {}).datos || [])),
            excelHoja('Compras', excelCabecera('Compras', rango)
                + excelTabla('Compras por proveedor', [
                    { titulo: 'Proveedor', clave: 'proveedor' },
                    { titulo: 'Compras', clave: 'compras', tipo: 'entero' },
                    { titulo: 'Gasto', clave: 'gasto', tipo: 'dinero' }
                ], compras.por_proveedor || [])
                + excelTabla('Compras por periodo', [
                    { titulo: 'Periodo', clave: 'periodo' },
                    { titulo: 'Gasto', clave: 'gasto', tipo: 'dinero' }
                ], compras.por_periodo || [])
                + excelTabla('Evolución de costos', [
                    { titulo: 'Insumo', clave: 'articulo' },
                    { titulo: 'Cantidad', clave: 'cantidad_actual', tipo: 'entero' },
                    { titulo: 'Precio actual', clave: 'precio_actual', tipo: 'dinero' },
                    { titulo: 'Precio anterior', clave: 'precio_anterior', tipo: 'dinero' }
                ], costos.datos || [])),
            excelHoja('Inventario', excelCabecera('Inventario', rango)
                + excelTabla('Resumen', [
                    { titulo: 'Indicador', clave: 'indicador' }, { titulo: 'Valor', clave: 'valor' }
                ], [
                    { indicador: 'Valor del inventario', valor: dinero(inventario.valor_total) },
                    { indicador: 'Artículos bajo mínimo', valor: entero((inventario.bajo_minimo || []).length) },
                    { indicador: 'Lotes por vencer', valor: entero((inventario.lotes_por_vencer || []).length) },
                    { indicador: 'Mermas', valor: dinero(mermas.costo) }
                ])
                + excelTabla('Stock bajo', [
                    { titulo: 'Artículo', clave: 'articulo' },
                    { titulo: 'Stock', clave: 'stock', tipo: 'entero' },
                    { titulo: 'Mínimo', clave: 'minimo', tipo: 'entero' }
                ], inventario.bajo_minimo || [])
                + excelTabla('Lotes por vencer', [
                    { titulo: 'Artículo', clave: 'articulo' },
                    { titulo: 'Lote', clave: 'lote' },
                    { titulo: 'Vencimiento', clave: 'vencimiento' },
                    { titulo: 'Disponible', clave: 'disponible', tipo: 'entero' }
                ], inventario.lotes_por_vencer || [])
                + excelTabla('Rentabilidad por producto', config('rentabilidad').columnas, rentabilidad.datos || [])),
            excelHoja('Detalle', excelCabecera('Reporte detallado de ventas', rango)
                + excelTabla('Ventas del periodo', columnasDetalle, detalle)),
            excelHoja('Operacion', excelCabecera('Operación y caja', rango)
                + excelTabla('Turnos de caja', config('caja').columnas, caja.turnos || [])
                + excelTabla('Últimas ventas', config('ultimas_ventas').columnas, (datos.ultimas_ventas || {}).datos || []))
        ];
    }

    function guardarExcelHtml(nombre, hojas) {
        const hojasXml = hojas.map((hoja) =>
            '<x:ExcelWorksheet><x:Name>' + UI.esc(hoja.nombre) + '</x:Name>'
            + '<x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet>'
        ).join('');
        const css = [
            'table{border-collapse:collapse;width:100%;font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#243b53;}',
            '.titulo-principal{background:#0b3d91;color:#fff;font-size:18pt;font-weight:700;padding:12px;}',
            '.subtitulo{background:#eaf3ff;color:#2f7bd6;font-size:10pt;font-weight:700;padding:6px 12px;}',
            '.titulo-seccion{background:#2f7bd6;color:#fff;font-size:12pt;font-weight:700;padding:8px 10px;}',
            'th{background:#f0f5fc;color:#5b7195;text-align:left;padding:7px 9px;border:1px solid #dfe8f4;font-weight:700;}',
            'td{padding:6px 9px;border:1px solid #e7edf6;vertical-align:top;}',
            '.money{mso-number-format:"$#,##0";text-align:right;font-weight:600;}',
            '.numero{mso-number-format:"#,##0";text-align:right;}',
            '.porcentaje{mso-number-format:"0.00";text-align:right;}',
            '.estado{font-weight:700;}',
            '.vacio{font-style:italic;color:#899bbd;text-align:center;}'
        ].join('');
        const html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" '
            + 'xmlns:x="urn:schemas-microsoft-com:office:excel" '
            + 'xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8">'
            + '<title>' + UI.esc(nombre) + '</title>'
            + '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets>'
            + hojasXml
            + '</x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->'
            + '<style>' + css + '</style></head><body>'
            + hojas.map((hoja) => '<table>' + hoja.html + '</table>').join('')
            + '</body></html>';
        guardarArchivo(nombre, html, 'application/vnd.ms-excel;charset=utf-8;');
    }

    function descargarExcel() {
        const nombre = 'Noventra_Reportes_' + filtros.desde + '_' + filtros.hasta + '.xls';
        return Promise.all(WIDGETS_EXPORTAR.map((widget) =>
            consultar(widget).then((datos) => ({ widget, datos })).catch(() => ({ widget, datos: null }))
        )).then((respuestas) => {
            const datos = {};
            respuestas.forEach((respuesta) => { datos[respuesta.widget] = respuesta.datos; });
            consultarDetalleVentas().then((ventas) => {
                guardarExcelHtml(nombre, construirHojasExcel(datos, filtrarDetalleVentas(ventas)));
            }).catch(() => guardarExcelHtml(nombre, construirHojasExcel(datos, [])));
        }).catch((error) => UI.alerta('danger', 'No se pudo exportar el Excel: ' + mensajeError(error)));
    }

    function cargarReportes() {
        cargarKpisReportes();
        cargar('serie', 'chart-ventas-reportes', pintarSerieReportes);
        cargar('heatmap', 'chart-calor-reportes', pintarHeatmapReportes);
        REPORTES_TABLAS.forEach((config) => {
            const destino = document.getElementById(config.destino);
            if (!destino) return;
            destino.innerHTML = UI.estadoTabla('Cargando…', '', 'fa-solid fa-circle-notch');
            consultar(config.widget).then((datos) => {
                const filas = (config.dato && datos[config.dato]) || [];
                renderTabla(destino, config.columnas, filas);
            }).catch((error) => errorTabla(destino, error));
        });
        cargarComprasReportes();
        cargarInventarioReportes();
        cargarDetalleVentas(document.getElementById('rep-detalle-ventas'));
    }

    //---------------------------------------------------------//
    // Arranque
    //---------------------------------------------------------//
    function pintarEstadoSistemaBase() {
        const usuario = API.Sesion.usuario() || {};
        const nombre = usuario.nombre_usuario || usuario.nombre || usuario.email || 'Sesión activa';
        asignar('sys-usuario', nombre);
        asignar('sys-actualizado', new Date().toLocaleString('es-CO', { timeZone: ZONA }));
    }

    function cargarDashboard() {
        pintarEstadoSistemaBase();
        Promise.all([
            cargar('kpis', 'kpis-estado', pintarKpis),
            cargar('serie', 'chart-ventas', pintarSerie),
            cargar('productos', 'tb-productos', pintarProductos),
            cargar('ultimas_ventas', 'tb-ultimas', pintarUltimas),
            cargar('inventario', 'tb-inventario', pintarInventario),
            cargar('caja', 'tb-caja', pintarCaja)
        ]);
    }

    function recargar() {
        if (document.body.dataset.pagina === 'dashboard') cargarDashboard();
        else cargarReportes();
    }

    function conectarControles() {
        const aplicar = document.getElementById('rango-aplicar');
        if (aplicar) aplicar.addEventListener('click', recargar);

        const selector = document.getElementById('rango-tipo');
        if (selector) {
            selector.addEventListener('change', () => {
                actualizarFiltros();
                if (selector.value !== 'personalizado') recargar();
            });
        }

        document.addEventListener('click', (evento) => {
            const reintentar = evento.target.closest && evento.target.closest('[data-reintentar]');
            if (reintentar) {
                const widget = reintentar.dataset.reintentar;
                const destino = reintentar.closest('.table-state');
                if (destino) {
                    const id = reintentar.dataset.contenedor;
                    if (id) {
                        if (id === 'rep-detalle-ventas') {
                            cargarDetalleVentas(document.getElementById(id));
                        } else if (id === 'rep-compras' || id === 'rep-compras-periodo') {
                            cargarComprasReportes();
                        } else if (id === 'rep-inventario-bajo' || id === 'rep-inventario-lotes') {
                            cargarInventarioReportes();
                        } else {
                            const pintores = {
                                kpis: pintarKpis,
                                serie: id === 'chart-ventas-reportes' ? pintarSerieReportes : pintarSerie,
                                productos: pintarProductos,
                                ultimas_ventas: pintarUltimas,
                                heatmap: id === 'chart-calor-reportes' ? pintarHeatmapReportes : pintarHeatmap,
                                inventario: pintarInventario,
                                caja: pintarCaja
                            };
                            const pintar = pintores[widget];
                            if (pintar) cargar(widget, id, pintar);
                        }
                    }
                }
                return;
            }
            const exportar = evento.target.closest && evento.target.closest('[data-exportar]');
            if (exportar) {
                const tipo = exportar.dataset.exportar;
                if (tipo === 'excel') descargarExcel();
                else if (tipo === 'todo') descargarTodoCsv();
                else if (tipo === 'detalle') descargarDetalleCsv();
                else descargarCsv(tipo);
            }
        });
    }

    function iniciar() {
        if (iniciado) return;
        iniciado = true;
        actualizarFiltros();
        conectarControles();
        cargarPerfil().then(aplicarVisibilidad);
        recargar();
    }

    global.Dashboard = {
        init: iniciar,
        recargar,
        descargarCsv,
        consultar,
        dinero,
        fechaBogota
    };

    const arranque = () => {
        const pagina = document.body && document.body.dataset.pagina;
        if (pagina === 'dashboard' || pagina === 'reportes') iniciar();
    };

    if (global.Layout && Layout.ready) {
        Layout.ready.then(arranque).catch(arranque);
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', arranque);
    } else {
        arranque();
    }
})(window);
