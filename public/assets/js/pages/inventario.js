/**
 * ============================================================
 *  Inventario  (demo sin backend)
 * ============================================================
 *  Datos hardcodeados en view_inventario.html. Aqui se filtra,
 *  se precarga el modal de movimiento y se ajustan el stock,
 *  los badges y las tarjetas mientras dure la sesion.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;

    //---------------------------------------------------------//
    // Buscador del tbody
    //---------------------------------------------------------//
    function conectarBuscador() {
        const form = document.getElementById('form-buscar');
        const input = document.getElementById('input-buscar');
        const cuerpo = document.getElementById('tbody-inventario');
        if (!form || !input || !cuerpo) return;

        function filtrar() {
            const termino = input.value.trim().toLowerCase();
            let visibles = 0;

            Array.prototype.forEach.call(cuerpo.rows, function (fila) {
                const coincide = fila.textContent.toLowerCase().indexOf(termino) >= 0;
                fila.classList.toggle('d-none', !coincide);
                if (coincide) visibles++;
            });

            const contador = document.getElementById('contador');
            if (contador) {
                contador.textContent = termino
                    ? visibles + ' de ' + cuerpo.rows.length + ' productos'
                    : cuerpo.rows.length + ' productos en inventario';
            }
        }

        input.addEventListener('input', filtrar);
        form.addEventListener('submit', function (e) { e.preventDefault(); filtrar(); });
    }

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
    // Recalcula las 4 tarjetas de metricas
    //---------------------------------------------------------//
    function actualizarMetricas() {
        const cuerpo = document.getElementById('tbody-inventario');
        if (!cuerpo) return;

        let total = 0;
        let ok = 0;
        let bajos = 0;
        let agotados = 0;

        Array.prototype.forEach.call(cuerpo.rows, function (fila) {
            const stock = Number(fila.dataset.stock || 0);
            const minimo = Number(fila.dataset.minimo || 0);
            total++;
            if (stock <= 0) agotados++;
            else if (stock <= minimo) bajos++;
            else ok++;
        });

        const pintar = function (id, valor) {
            const celda = document.getElementById(id);
            if (celda) celda.textContent = valor;
        };

        pintar('m-productos', total);
        pintar('m-stock-ok', ok);
        pintar('m-stock-bajo', bajos);
        pintar('m-agotados', agotados);
    }

    //---------------------------------------------------------//
    // Modal movimiento: precarga producto/tipo desde data-*
    //---------------------------------------------------------//
    function conectarMovimiento() {
        const modal = document.getElementById('modal-movimiento');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const selectProducto = document.getElementById('select-producto');
            const selectTipo = document.getElementById('select-tipo');
            if (selectProducto && boton.dataset.producto) {
                selectProducto.value = boton.dataset.producto;
            }
            if (selectTipo && boton.dataset.tipo) {
                selectTipo.value = boton.dataset.tipo;
            }
        });

        const form = document.getElementById('form-movimiento');
        if (!form) return;

        form.addEventListener('submit', function (e) {
            e.preventDefault();

            const nombreProducto = form.elements.producto.value;
            const tipo = form.elements.tipo.value;
            const cantidad = Number(form.elements.cantidad.value || 0);
            if (!nombreProducto || cantidad <= 0) return;

            const cuerpo = document.getElementById('tbody-inventario');
            let encontrada = false;

            if (cuerpo) {
                Array.prototype.some.call(cuerpo.rows, function (fila) {
                    const celda = fila.querySelector('td .fw-bold');
                    if (!celda || celda.textContent.trim() !== nombreProducto) return false;

                    let stock = Number(fila.dataset.stock || 0);
                    const minimo = Number(fila.dataset.minimo || 0);
                    stock = tipo === 'Entrada' ? stock + cantidad : Math.max(0, stock - cantidad);
                    fila.dataset.stock = stock;

                    const celdaStock = fila.querySelector('td.text-center.fw-semibold');
                    if (celdaStock) celdaStock.textContent = stock;

                    const celdaEstado = fila.cells[fila.cells.length - 2];
                    if (celdaEstado) celdaEstado.innerHTML = badgeEstado(stock, minimo);

                    const celdaFecha = fila.querySelector('td.d-none.d-xl-table-cell');
                    if (celdaFecha && tipo === 'Entrada') {
                        celdaFecha.textContent = new Date().toLocaleDateString('es-CO');
                    }

                    encontrada = true;
                    return true;
                });
            }

            const instancia = bootstrap.Modal.getInstance(modal);
            if (instancia) instancia.hide();

            actualizarMetricas();

            if (encontrada) {
                UI.alerta(
                    tipo === 'Entrada' ? 'success' : 'warning',
                    (tipo === 'Entrada' ? 'Entrada' : 'Salida') + ' de ' + cantidad
                    + ' und. de "' + nombreProducto + '" registrada (demo, sin backend).'
                );
            } else {
                UI.alerta('danger', 'No se encontró el producto en la tabla.');
            }

            form.reset();
        });
    }

    //---------------------------------------------------------//
    // data-* de stock/minimo en cada fila (para las metricas)
    //---------------------------------------------------------//
    function sembrarDatos() {
        const cuerpo = document.getElementById('tbody-inventario');
        if (!cuerpo) return;

        Array.prototype.forEach.call(cuerpo.rows, function (fila) {
            if (fila.dataset.stock) return;
            const stock = Number((fila.cells[2] && fila.cells[2].textContent || '0').trim());
            const minimo = Number((fila.cells[3] && fila.cells[3].textContent || '0').trim());
            fila.dataset.stock = stock;
            fila.dataset.minimo = minimo;
        });

        actualizarMetricas();
    }

    //---------------------------------------------------------//
    Layout.ready.then(function () {
        sembrarDatos();
        conectarBuscador();
        conectarMovimiento();
    });

})();
