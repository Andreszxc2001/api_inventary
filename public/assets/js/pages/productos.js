/**
 * ============================================================
 *  Productos  (demo sin backend)
 * ============================================================
 *  Los datos viven hardcodeados en view_productos.html.
 *  Aqui solo la interaccion: buscar, precargar los modales
 *  y dar de alta filas en la tabla mientras dure la sesion.
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;

    //---------------------------------------------------------//
    // Buscador: filtra las filas del tbody en el cliente
    //---------------------------------------------------------//
    function conectarBuscador() {
        const form = document.getElementById('form-buscar');
        const input = document.getElementById('input-buscar');
        const cuerpo = document.getElementById('tbody-productos');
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
                    : cuerpo.rows.length + ' productos registrados';
            }
        }

        input.addEventListener('input', filtrar);
        form.addEventListener('submit', function (e) { e.preventDefault(); filtrar(); });
    }

    //---------------------------------------------------------//
    // Contador de filas
    //---------------------------------------------------------//
    function actualizarContador() {
        const contador = document.getElementById('contador');
        const cuerpo = document.getElementById('tbody-productos');
        if (contador && cuerpo) {
            contador.textContent = cuerpo.rows.length + ' productos registrados';
        }
    }

    //---------------------------------------------------------//
    // Modal editar: precarga desde data-*
    //---------------------------------------------------------//
    function conectarEditar() {
        const modal = document.getElementById('modal-editar');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            const form = document.getElementById('form-editar');
            if (!boton || !form) return;

            const datos = boton.dataset;
            form.elements.id_producto.value = datos.id || '';
            form.elements.nombre_producto.value = datos.nombre || '';
            form.elements.categoria.value = datos.categoria || 'Aves';
            form.elements.precio_compra.value = datos.precioCompra || '';
            form.elements.precio_venta.value = datos.precioVenta || '';
            form.elements.stock_minimo.value = datos.stockMinimo || '';
            form.elements.unidad.value = datos.unidad || 'Unidad';
            form.elements.descripcion.value = datos.descripcion || '';
        });

        const form = document.getElementById('form-editar');
        if (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                const nombre = form.elements.nombre_producto.value.trim();
                if (!nombre) return;

                const modal = bootstrap.Modal.getInstance(document.getElementById('modal-editar'));
                if (modal) modal.hide();

                UI.alerta('success', 'Producto "' + nombre + '" actualizado (demo, sin backend).');
            });
        }
    }

    //---------------------------------------------------------//
    // Modal eliminar
    //---------------------------------------------------------//
    function conectarEliminar() {
        const modal = document.getElementById('modal-eliminar');
        if (!modal) return;

        modal.addEventListener('show.bs.modal', function (evento) {
            const boton = evento.relatedTarget;
            if (!boton) return;

            const destino = document.getElementById('nombre-a-eliminar');
            if (destino) destino.textContent = boton.dataset.nombre || '';

            const form = document.getElementById('form-eliminar');
            if (form) form.elements.id_producto.value = boton.dataset.id || '';
        });

        const form = document.getElementById('form-eliminar');
        if (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                const id = form.elements.id_producto.value;
                const cuerpo = document.getElementById('tbody-productos');
                let nombre = '';

                if (cuerpo) {
                    Array.prototype.some.call(cuerpo.rows, function (fila) {
                        const boton = fila.querySelector('[data-bs-target="#modal-eliminar"]');
                        if (boton && boton.dataset.id === id) {
                            nombre = boton.dataset.nombre || '';
                            fila.remove();
                            return true;
                        }
                        return false;
                    });
                }

                const instancia = bootstrap.Modal.getInstance(modal);
                if (instancia) instancia.hide();

                actualizarContador();
                UI.alerta('warning', 'Producto "' + nombre + '" eliminado (demo, sin backend).');
            });
        }
    }

    //---------------------------------------------------------//
    // Formulario de registro: agrega la fila a la tabla
    //---------------------------------------------------------//
    function conectarFormulario() {
        const form = document.getElementById('form-producto');
        if (!form) return;

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            e.stopPropagation();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const cuerpo = document.getElementById('tbody-productos');
            if (!cuerpo) return;

            const nombre = form.elements.nombre_producto.value.trim();
            const categoria = form.elements.categoria.value;
            const compra = Number(form.elements.precio_compra.value || 0);
            const venta = Number(form.elements.precio_venta.value || 0);
            const stockMinimo = Number(form.elements.stock_minimo.value || 0);
            const unidad = form.elements.unidad.value;
            const descripcion = form.elements.descripcion_producto.value.trim();
            const id = String(Date.now());
            const formato = new Intl.NumberFormat('es-CO');

            const fila = document.createElement('tr');
            fila.innerHTML =
                '<td>'
                + '  <span class="fw-bold">' + esc(nombre) + '</span>'
                + '  <small class="d-block text-muted">' + esc(descripcion || unidad) + '</small>'
                + '</td>'
                + '<td class="d-none d-md-table-cell"><span class="badge bg-primary-light text-primary">' + esc(categoria) + '</span></td>'
                + '<td class="d-none d-lg-table-cell text-nowrap">$ ' + formato.format(compra) + '</td>'
                + '<td class="fw-semibold text-nowrap">$ ' + formato.format(venta) + '</td>'
                + '<td class="d-none d-xl-table-cell text-center">0</td>'
                + '<td><span class="badge bg-danger"><i class="fas fa-circle-xmark me-1"></i> Agotado</span></td>'
                + '<td class="text-center table-actions-nowrap">'
                + '  <div class="btn-group btn-group-sm" role="group">'
                + '    <button type="button" class="btn btn-outline-primary" title="Editar"'
                + '            data-bs-toggle="modal" data-bs-target="#modal-editar"'
                + '            data-id="' + id + '" data-nombre="' + esc(nombre) + '"'
                + '            data-categoria="' + esc(categoria) + '"'
                + '            data-precio-compra="' + compra + '" data-precio-venta="' + venta + '"'
                + '            data-stock-minimo="' + stockMinimo + '" data-unidad="' + esc(unidad) + '"'
                + '            data-descripcion="' + esc(descripcion) + '">'
                + '      <i class="fas fa-edit"></i></button>'
                + '    <button type="button" class="btn btn-outline-danger" title="Eliminar"'
                + '            data-bs-toggle="modal" data-bs-target="#modal-eliminar"'
                + '            data-id="' + id + '" data-nombre="' + esc(nombre) + '">'
                + '      <i class="fas fa-trash"></i></button>'
                + '  </div>'
                + '</td>';

            cuerpo.insertBefore(fila, cuerpo.firstChild);

            form.reset();
            form.classList.remove('was-validated');

            actualizarContador();
            UI.alerta('success', 'Producto "' + nombre + '" registrado (demo, sin backend).');
        });
    }

    //---------------------------------------------------------//
    Layout.ready.then(function () {
        conectarBuscador();
        conectarEditar();
        conectarEliminar();
        conectarFormulario();
        actualizarContador();
    });

})();
