/**
 * ============================================================
 *  Caja (conectado al backend)
 * ============================================================
 *  Entidad: /api/caja
 *  - Apertura/cierre de turnos con desglose COP
 *  - Movimientos manuales (INGRESO/EGRESO/RETIRO)
 *  - Arqueo parcial, resumen e historial por rango de fechas
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const nf = new Intl.NumberFormat('es-CO');
    const DENOMINACIONES = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];

    let cajas = [];
    let turno = null;
    let resumen = null;
    let movimientos = [];
    let reporte = { turnos: [], por_cajero: [], total_diferencia: 0, total_cierres: 0 };

    function $(id) { return document.getElementById(id); }

    function aviso(tipo, mensaje, detalle) {
        UI.alerta(tipo, mensaje, detalle || null);
    }

    function pesos(valor) {
        return '$ ' + nf.format(Math.round(Number(valor) || 0));
    }

    function lista(respuesta) {
        const datos = respuesta && respuesta.data;
        return Array.isArray(datos) ? datos : [];
    }

    function puede(accion) {
        if (!window.Layout || typeof Layout.tienePermiso !== 'function') return true;
        return Layout.tienePermiso('caja', accion);
    }

    function hora(valor) {
        if (!valor) return '';
        const fecha = new Date(valor);
        if (isNaN(fecha.getTime())) return '';
        return fecha.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    }

    function nombreCaja(id) {
        const caja = cajas.find((item) => String(item.id_caja) === String(id));
        return (caja && caja.nombre) || 'Caja #' + (id || '?');
    }

    async function crearCaja(evento) {
        evento.preventDefault();

        if (!puede('create')) {
            aviso('warning', 'No tienes permiso para crear cajas');
            return;
        }

        const form = evento.currentTarget;
        form.classList.add('was-validated');

        if (!form.checkValidity()) return;

        const boton = $('btn-guardar-caja');
        if (boton) boton.disabled = true;

        try {
            const respuesta = await API.post('/api/caja', {
                action: 'crear',
                nombre: ($('caja-nombre').value || '').trim(),
                descripcion: ($('caja-descripcion').value || '').trim() || null,
                activa: $('caja-activa').checked
            });

            const idCaja = respuesta && respuesta.data && respuesta.data.id_caja;

            aviso('success', 'Caja creada correctamente', idCaja ? 'ID #' + idCaja : null);

            const modal = $('modal-nueva-caja');
            if (modal && window.bootstrap) {
                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();
            }

            form.reset();
            form.classList.remove('was-validated');

            await cargar(false);

            if (idCaja) {
                if ($('caja-seleccion')) $('caja-seleccion').value = String(idCaja);
                if ($('filtro-caja')) $('filtro-caja').value = String(idCaja);
            }
        } catch (error) {
            aviso('danger', 'No se pudo crear la caja', error.message);
        } finally {
            if (boton) boton.disabled = false;
        }
    }

    async function refrescarIndicador() {
        if (window.Layout && typeof Layout.actualizarIndicadorCaja === 'function') {
            await Layout.actualizarIndicadorCaja();
        }
    }

    //---------------------------------------------------------//
    // Carga
    //---------------------------------------------------------//
    async function cargar(mostrarError) {
        try {
            const [respCajas, respAbiertos] = await Promise.all([
                API.get('/api/caja'),
                API.get('/api/caja', { query: { action: 'resumen' } })
            ]);

            cajas = lista(respCajas).filter((caja) => caja.activa !== false);
            turno = lista(respAbiertos)[0] || null;
            resumen = null;
            movimientos = [];

            if (turno) {
                const [respResumen, respMovimientos] = await Promise.all([
                    API.get('/api/caja', { query: { action: 'resumen', id_turno: turno.id_turno } }),
                    API.get('/api/caja', { query: { action: 'movimiento_listar', id_turno: turno.id_turno } })
                ]);

                const datos = respResumen && respResumen.data;
                resumen = datos && !Array.isArray(datos) ? datos : null;
                movimientos = lista(respMovimientos);
            }

            render();
        } catch (error) {
            if (mostrarError) aviso('danger', 'No se pudo cargar la caja', error.message);
        }
    }

    async function cargarReporte() {
        const query = { action: 'reporte' };
        const desde = $('filtro-desde') ? $('filtro-desde').value : '';
        const hasta = $('filtro-hasta') ? $('filtro-hasta').value : '';
        const idCaja = $('filtro-caja') ? $('filtro-caja').value : '';

        if (desde) query.fecha_desde = desde;
        if (hasta) query.fecha_hasta = hasta;
        if (idCaja) query.id_caja = idCaja;

        try {
            const respuesta = await API.get('/api/caja', { query: query });
            reporte = respuesta && respuesta.data && !Array.isArray(respuesta.data)
                ? respuesta.data
                : reporte;
            renderHistorial();
        } catch (error) {
            aviso('danger', 'No se pudo generar el reporte', error.message);
        }
    }

    //---------------------------------------------------------//
    // Render
    //---------------------------------------------------------//
    function render() {
        renderPermisos();
        renderSelects();
        renderTurno();
        renderMovimientos();
    }

    function renderPermisos() {
        const nueva = $('btn-nueva-caja');
        if (nueva) nueva.disabled = !puede('create');

        const abrir = $('btn-abrir-turno');
        if (abrir) abrir.disabled = !puede('create');

        const movimiento = $('btn-nuevo-movimiento');
        if (movimiento) movimiento.disabled = !puede('create');

        const cerrar = $('btn-cerrar-turno');
        if (cerrar) cerrar.disabled = !puede('update');
    }

    function renderSelects() {
        const items = cajas.map((caja) => ({ id: caja.id_caja, texto: caja.nombre }));
        const actual = $('caja-seleccion') ? $('caja-seleccion').value : '';
        const filtro = $('filtro-caja') ? $('filtro-caja').value : '';

        UI.llenarSelect($('caja-seleccion'), items, actual, 'Selecciona una caja');
        UI.llenarSelect($('filtro-caja'), items, filtro, 'Todas');
    }

    function renderTurno() {
        const sin = $('panel-sin-turno');
        const con = $('panel-con-turno');

        if (sin) sin.classList.toggle('d-none', Boolean(turno));
        if (con) con.classList.toggle('d-none', !turno);

        if (!turno) return;

        const estado = $('estado-turno');
        if (estado) {
            estado.innerHTML = '<i class="fa-solid fa-circle-check me-2"></i>'
                + '<strong>Turno #' + esc(turno.id_turno) + '</strong> · '
                + esc(nombreCaja(turno.id_caja))
                + ' · Abierto desde las ' + esc(hora(turno.fecha_apertura));
        }

        const datos = resumen || {};
        if ($('stat-efectivo')) $('stat-efectivo').textContent = pesos(datos.efectivo_esperado);
        if ($('stat-ventas')) $('stat-ventas').textContent = pesos(datos.ventas_totales);
        if ($('stat-egresos')) $('stat-egresos').textContent = pesos(datos.egresos);
        if ($('stat-retiros')) $('stat-retiros').textContent = pesos(datos.retiros);

        const resumenVentas = $('resumen-ventas');
        if (resumenVentas) {
            const formas = datos.ventas_por_forma_pago || {};
            const detalle = Object.keys(formas).map((forma) => forma + ': ' + pesos(formas[forma]));
            resumenVentas.textContent = detalle.length
                ? 'Ventas: ' + detalle.join(' · ') + ' · Cantidad: ' + Number(datos.cantidad_ventas || 0)
                : 'Sin ventas registradas en el turno';
        }
    }

    function renderMovimientos() {
        const cuerpo = $('tbody-movimientos');
        if (!cuerpo) return;

        if (!movimientos.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin movimientos',
                'Registra ingresos, egresos o retiros con el boton Nuevo movimiento.',
                'fa-solid fa-money-bill'
            );
            return;
        }

        cuerpo.innerHTML = movimientos.map(function (movimiento) {
            const clase = movimiento.tipo === 'INGRESO' ? 'bg-success' : 'bg-warning text-dark';
            return '<tr>'
                + '<td class="text-nowrap small">' + esc(UI.fecha(movimiento.fecha_movimiento)) + '</td>'
                + '<td><span class="badge ' + clase + '">' + esc(movimiento.tipo) + '</span></td>'
                + '<td>' + esc(movimiento.concepto) + '</td>'
                + '<td class="small text-muted">' + esc(movimiento.forma_pago) + '</td>'
                + '<td class="text-end fw-semibold">' + pesos(movimiento.valor) + '</td>'
                + '</tr>';
        }).join('');
    }

    function renderHistorial() {
        const cuerpo = $('tbody-historial');
        const resumenCajeros = $('resumen-cajeros');
        const turnos = reporte.turnos || [];

        if (resumenCajeros) {
            const cajeros = reporte.por_cajero || [];
            resumenCajeros.innerHTML = cajeros.length
                ? '<strong>Diferencias acumuladas:</strong> ' + cajeros.map(function (item) {
                    return esc(item.cajero || ('Cajero #' + item.id_usuario)) + ': '
                        + pesos(item.diferencia_acumulada) + ' (' + item.cierres + ' cierres)';
                }).join(' · ')
                : 'Sin cierres en el rango seleccionado';
        }

        if (!cuerpo) return;

        if (!turnos.length) {
            cuerpo.innerHTML = UI.estadoTabla(
                'Sin cierres registrados',
                'Ajusta el rango de fechas para consultar el historial.',
                'fa-solid fa-clock-rotate-left'
            );
            return;
        }

        cuerpo.innerHTML = turnos.map(function (item) {
            const diferencia = Number(item.diferencia) || 0;
            const clase = diferencia === 0 ? 'text-success' : 'text-danger';
            return '<tr>'
                + '<td class="text-nowrap small">' + esc(UI.fecha(item.fecha_cierre)) + '</td>'
                + '<td>' + esc(item.nombre_caja || ('#' + item.id_caja)) + '</td>'
                + '<td>' + esc(item.cajero || ('#' + item.id_usuario)) + '</td>'
                + '<td class="text-end">' + pesos(item.saldo_esperado) + '</td>'
                + '<td class="text-end">' + pesos(item.saldo_contado) + '</td>'
                + '<td class="text-end fw-bold ' + clase + '">' + pesos(item.diferencia) + '</td>'
                + '<td class="text-end">'
                + '  <button type="button" class="btn btn-sm btn-outline-primary" data-detalle="'
                + esc(item.id_turno) + '" title="Ver cierre Z"><i class="fas fa-eye"></i></button>'
                + '</td>'
                + '</tr>';
        }).join('');
    }

    //---------------------------------------------------------//
    // Acciones
    //---------------------------------------------------------//
    async function abrirTurno(evento) {
        evento.preventDefault();

        if (!puede('create')) {
            aviso('warning', 'No tienes permiso para abrir un turno');
            return;
        }

        const idCaja = $('caja-seleccion') ? $('caja-seleccion').value : '';

        if (!idCaja) {
            aviso('warning', 'Selecciona una caja');
            return;
        }

        const boton = $('btn-abrir-turno');
        if (boton) boton.disabled = true;

        try {
            await API.post('/api/caja', {
                action: 'turno_abrir',
                id_caja: idCaja,
                saldo_inicial: $('saldo-inicial') ? $('saldo-inicial').value : 0,
                observaciones: $('observaciones-apertura') ? $('observaciones-apertura').value : ''
            });

            aviso('success', 'Turno abierto correctamente');
            await cargar(false);
            await refrescarIndicador();
        } catch (error) {
            aviso('danger', 'No se pudo abrir el turno', error.message);
        } finally {
            renderPermisos();
        }
    }

    async function registrarMovimiento(evento) {
        evento.preventDefault();

        if (!turno || !puede('create')) return;

        const boton = $('btn-guardar-movimiento');
        if (boton) boton.disabled = true;

        try {
            await API.post('/api/caja', {
                action: 'movimiento_crear',
                id_turno: turno.id_turno,
                tipo: $('mov-tipo') ? $('mov-tipo').value : 'INGRESO',
                valor: $('mov-valor') ? $('mov-valor').value : 0,
                concepto: $('mov-concepto') ? $('mov-concepto').value : '',
                forma_pago: $('mov-forma-pago') ? $('mov-forma-pago').value : 'EFECTIVO'
            });

            aviso('success', 'Movimiento registrado');
            if ($('mov-valor')) $('mov-valor').value = '';
            if ($('mov-concepto')) $('mov-concepto').value = '';
            await cargar(false);
        } catch (error) {
            aviso('danger', 'No se pudo registrar el movimiento', error.message);
        } finally {
            if (boton) boton.disabled = false;
        }
    }

    async function mostrarArqueo() {
        if (!turno) return;

        try {
            const respuesta = await API.get('/api/caja', {
                query: { action: 'arqueo', id_turno: turno.id_turno }
            });

            const datos = respuesta && respuesta.data;
            resumen = datos && !Array.isArray(datos) ? datos : resumen;
            renderTurno();

            aviso('info', 'Arqueo parcial realizado',
                'Efectivo esperado en caja: ' + pesos((resumen || {}).efectivo_esperado));
        } catch (error) {
            aviso('danger', 'No se pudo realizar el arqueo', error.message);
        }
    }

    function renderDesglose() {
        const contenedor = $('desglose-lista');
        if (!contenedor) return;

        contenedor.innerHTML = DENOMINACIONES.map(function (denominacion) {
            const esBillete = denominacion >= 2000;
            return '<div class="col-6 col-md-3">'
                + '<label class="form-label small text-muted">'
                + (esBillete ? 'Billete' : 'Moneda') + ' ' + nf.format(denominacion)
                + '</label>'
                + '<input type="number" class="form-control denominacion-input" min="0" step="1" value="0"'
                + ' data-denominacion="' + denominacion + '" aria-label="Cantidad de '
                + (esBillete ? 'billetes' : 'monedas') + ' de ' + nf.format(denominacion) + '">'
                + '</div>';
        }).join('');

        Array.prototype.forEach.call(contenedor.querySelectorAll('[data-denominacion]'), function (input) {
            input.addEventListener('input', actualizarConteo);
        });
    }

    function desgloseActual() {
        const desglose = {};
        let total = 0;

        Array.prototype.forEach.call(
            document.querySelectorAll('#desglose-lista [data-denominacion]'),
            function (input) {
                const denominacion = Number(input.getAttribute('data-denominacion'));
                const cantidad = Math.max(0, Math.floor(Number(input.value) || 0));
                desglose[String(denominacion)] = cantidad;
                total += denominacion * cantidad;
            }
        );

        return { desglose: desglose, total: total };
    }

    function actualizarConteo() {
        const conteo = desgloseActual();
        const esperado = Number((resumen || {}).efectivo_esperado) || 0;
        const diferencia = conteo.total - esperado;

        if ($('cierre-contado')) $('cierre-contado').textContent = pesos(conteo.total);
        if ($('cierre-esperado')) $('cierre-esperado').textContent = pesos(esperado);

        const nodo = $('cierre-diferencia');
        if (nodo) {
            nodo.textContent = pesos(diferencia);
            nodo.className = 'fw-bold ' + (diferencia === 0 ? 'text-success' : 'text-danger');
        }
    }

    async function abrirModalCierre() {
        if (!turno || !puede('update')) return;

        try {
            const respuesta = await API.get('/api/caja', {
                query: { action: 'arqueo', id_turno: turno.id_turno }
            });

            const datos = respuesta && respuesta.data;
            if (datos && !Array.isArray(datos)) resumen = datos;

            renderDesglose();
            actualizarConteo();

            if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
                const modal = bootstrap.Modal.getOrCreateInstance($('modal-cierre'));
                modal.show();
            }
        } catch (error) {
            aviso('danger', 'No se pudo preparar el cierre', error.message);
        }
    }

    async function confirmarCierre(evento) {
        evento.preventDefault();

        if (!turno || !puede('update')) return;

        const conteo = desgloseActual();
        const observaciones = $('cierre-observaciones') ? $('cierre-observaciones').value.trim() : '';
        const esperado = Number((resumen || {}).efectivo_esperado) || 0;

        if (conteo.total !== esperado && !observaciones) {
            aviso('warning', 'La observacion es obligatoria cuando hay diferencia');
            if ($('cierre-observaciones')) $('cierre-observaciones').focus();
            return;
        }

        const boton = $('btn-confirmar-cierre');
        if (boton) boton.disabled = true;

        try {
            await API.post('/api/caja', {
                action: 'turno_cerrar',
                id_turno: turno.id_turno,
                desglose: conteo.desglose,
                observaciones: observaciones
            });

            if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
                bootstrap.Modal.getOrCreateInstance($('modal-cierre')).hide();
            }

            aviso('success', 'Turno cerrado correctamente');
            await cargar(false);
            await cargarReporte();
            await refrescarIndicador();
        } catch (error) {
            aviso('danger', 'No se pudo cerrar el turno', error.message);
        } finally {
            if (boton) boton.disabled = false;
        }
    }

    //---------------------------------------------------------//
    // Detalle imprimible (cierre Z)
    //---------------------------------------------------------//
    async function abrirDetalle(id) {
        const item = (reporte.turnos || []).find((turnoReporte) => String(turnoReporte.id_turno) === String(id));

        if (!item) return;

        try {
            const respuesta = await API.get('/api/caja', {
                query: { action: 'resumen', id_turno: id }
            });

            const datos = respuesta && respuesta.data && !Array.isArray(respuesta.data)
                ? respuesta.data
                : {};
            const desglose = datos.desglose_contado || {};

            const filasDesglose = Object.keys(desglose).map(function (denominacion) {
                return '<div>' + nf.format(Number(denominacion)) + ' x '
                    + Number(desglose[denominacion]) + ' = '
                    + pesos(Number(denominacion) * Number(desglose[denominacion])) + '</div>';
            }).join('');

            const cierreZ = '<div class="text-center mb-3">'
                + '<div class="fw-bold">' + esc(APP_CONFIG.EMPRESA) + '</div>'
                + '<div>CIERRE Z · TURNO #' + esc(item.id_turno) + '</div>'
                + '<div>' + esc(UI.fecha(item.fecha_cierre)) + '</div>'
                + '</div><hr>'
                + '<div>Cajero: ' + esc(item.cajero || ('#' + item.id_usuario)) + '</div>'
                + '<div>Caja: ' + esc(item.nombre_caja || ('#' + item.id_caja)) + '</div>'
                + '<div>Apertura: ' + esc(UI.fecha(item.fecha_apertura)) + '</div><hr>'
                + '<div>Saldo inicial: ' + pesos(datos.saldo_inicial) + '</div>'
                + '<div>Ventas: ' + pesos(datos.ventas_totales) + ' (' + Number(datos.cantidad_ventas || 0) + ')</div>'
                + '<div>Ventas canceladas: ' + Number(datos.ventas_canceladas || 0) + '</div>'
                + '<div>Ingresos: ' + pesos(datos.ingresos) + '</div>'
                + '<div>Egresos: ' + pesos(datos.egresos) + '</div>'
                + '<div>Retiros: ' + pesos(datos.retiros) + '</div><hr>'
                + '<div class="fw-bold">Esperado: ' + pesos(datos.saldo_esperado) + '</div>'
                + '<div class="fw-bold">Contado: ' + pesos(datos.saldo_contado) + '</div>'
                + '<div class="fw-bold">Diferencia: ' + pesos(datos.diferencia) + '</div>'
                + (filasDesglose ? '<hr><div class="small">' + filasDesglose + '</div>' : '')
                + (datos.observaciones ? '<hr><div class="small">Observaciones: ' + esc(datos.observaciones) + '</div>' : '');

            const destino = $('detalle-cierre');
            if (destino) destino.innerHTML = cierreZ;

            if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
                bootstrap.Modal.getOrCreateInstance($('modal-detalle')).show();
            }
        } catch (error) {
            aviso('danger', 'No se pudo consultar el detalle', error.message);
        }
    }

    //---------------------------------------------------------//
    // Eventos
    //---------------------------------------------------------//
    function conectar() {
        const nuevaCaja = $('form-nueva-caja');
        if (nuevaCaja) nuevaCaja.addEventListener('submit', crearCaja);

        if ($('btn-nueva-caja')) {
            $('btn-nueva-caja').addEventListener('click', function () {
                const modal = $('modal-nueva-caja');
                if (!modal || !window.bootstrap) return;

                const form = $('form-nueva-caja');
                if (form) {
                    form.reset();
                    form.classList.remove('was-validated');
                }

                bootstrap.Modal.getOrCreateInstance(modal).show();
            });
        }

        const abrir = $('form-abrir-turno');
        if (abrir) abrir.addEventListener('submit', abrirTurno);

        const movimiento = $('form-movimiento');
        if (movimiento) movimiento.addEventListener('submit', registrarMovimiento);

        const cierre = $('form-cierre');
        if (cierre) cierre.addEventListener('submit', confirmarCierre);

        if ($('btn-recargar')) {
            $('btn-recargar').addEventListener('click', async function () {
                await cargar(true);
                await cargarReporte();
            });
        }

        if ($('btn-arqueo')) $('btn-arqueo').addEventListener('click', mostrarArqueo);

        if ($('btn-nuevo-movimiento')) {
            $('btn-nuevo-movimiento').addEventListener('click', function () {
                const panel = $('panel-movimiento');
                if (panel) panel.classList.toggle('d-none');
            });
        }

        if ($('btn-cerrar-turno')) $('btn-cerrar-turno').addEventListener('click', abrirModalCierre);

        if ($('form-reporte')) {
            $('form-reporte').addEventListener('submit', function (evento) {
                evento.preventDefault();
                cargarReporte();
            });
        }

        if ($('tbody-historial')) {
            $('tbody-historial').addEventListener('click', function (evento) {
                const boton = evento.target.closest('[data-detalle]');
                if (boton) abrirDetalle(boton.getAttribute('data-detalle'));
            });
        }

        if ($('btn-imprimir-detalle')) {
            $('btn-imprimir-detalle').addEventListener('click', function () { window.print(); });
        }
    }

    if (window.Layout && Layout.ready) {
        Layout.ready.then(async function () {
            conectar();
            await cargar(true);
            await cargarReporte();
        }).catch(function () {
            conectar();
            cargar(true);
            cargarReporte();
        });
    } else {
        conectar();
        cargar(true);
        cargarReporte();
    }
})();
