/**
 * ============================================================
 *  Proveedores
 * ============================================================
 *  Este script atiende dos paginas:
 *
 *   - proveedores/crear.html          -> solo el formulario de alta
 *   - proveedores/view_proveedores.html -> lista + ver/editar/eliminar
 *
 *  El modo se detecta por los elementos del DOM, asi que el
 *  mismo archivo sirve para ambas.
 *
 *  Entidad: /api/proveedores
 *  Campos:  nombre_proveedor, responsabilidad_tributaria,
 *           tipo_documento, numero_documento, descripcion
 *           + detalles dinamicos (campo/valor)
 * ============================================================
 */
(function () {
    'use strict';

    const esc = UI.esc;
    const CAMPOS_FORM = [
        'nombre_proveedor',
        'responsabilidad_tributaria',
        'tipo_documento',
        'numero_documento',
        'descripcion'
    ];

    // Responsabilidad tributaria: codigo -> etiqueta visible
    const RESPONSABILIDADES = {
        'Persona Natural': 'Persona Natural',
        'Persona Jurídica': 'Persona Jurídica'
    };

    // Proveedores de la ultima carga, por id (modal de solo lectura)
    const porId = {};

    //---------------------------------------------------------//
    // Editor de detalles dinamicos (campo + valor)
    //---------------------------------------------------------//
    function agregarFila(contenedor, campo, valor) {
        if (!contenedor) return;

        const fila = document.createElement('div');
        fila.className = 'input-group mb-2 fila-detalle';
        fila.innerHTML =
            '<input type="text" class="form-control detalle-campo" list="campos-detalle"'
            + ' placeholder="Campo (ej: dias_credito)" maxlength="100" value="' + esc(campo || '') + '">'
            + '<input type="text" class="form-control detalle-valor"'
            + ' placeholder="Valor (ej: 30 dias)" value="' + esc(valor || '') + '">'
            + '<button type="button" class="btn btn-outline-danger btn-quitar-detalle" title="Quitar detalle">'
            + '<i class="fas fa-times"></i></button>';

        contenedor.appendChild(fila);
    }

    function leerDetalles(contenedor) {
        const detalles = [];
        if (!contenedor) return detalles;

        Array.prototype.forEach.call(contenedor.querySelectorAll('.fila-detalle'), function (fila) {
            const campoInput = fila.querySelector('.detalle-campo');
            const valorInput = fila.querySelector('.detalle-valor');
            const campo = campoInput ? campoInput.value.trim() : '';
            const valor = valorInput ? valorInput.value.trim() : '';

            // Filas totalmente vacias se ignoran; si solo falta
            // una mitad, la API responde 400 con el motivo.
            if (!campo && !valor) return;

            detalles.push({ campo: campo, valor: valor });
        });

        return detalles;
    }

    function limpiarFilas(contenedor) {
        if (contenedor) contenedor.innerHTML = '';
    }

    function conectarEditor(idContenedor, idBoton) {
        const contenedor = document.getElementById(idContenedor);
        const boton = document.getElementById(idBoton);
        if (!contenedor) return;

        if (boton) {
            boton.addEventListener('click', function () {
                agregarFila(contenedor, '', '');
                const ultima = contenedor.lastElementChild;
                if (ultima) {
                    const campo = ultima.querySelector('.detalle-campo');
                    if (campo) campo.focus();
                }
            });
        }

        // Quitar una fila (el boton esta dentro del contenedor)
        contenedor.addEventListener('click', function (e) {
            const quitar = e.target.closest ? e.target.closest('.btn-quitar-detalle') : null;
            if (!quitar) return;

            const fila = quitar.closest('.fila-detalle');
            if (fila) fila.remove();
        });
    }

    //---------------------------------------------------------//
    // MODO CREAR  (crear.html)
    //---------------------------------------------------------//
    function initCrear() {
        const form = document.getElementById('form-proveedor');
        if (!form) return;

        // Sin permiso de creacion el formulario no tiene caso
        if (window.Layout && !Layout.tienePermiso('proveedores', 'create')) {
            const tarjeta = form.closest('.card');
            if (tarjeta) tarjeta.classList.add('d-none');
            UI.alerta('warning', 'No tienes permiso para crear proveedores.');
            return;
        }

        conectarEditor('detalles-crear', 'btn-detalle-crear');

        // "Limpiar" / form.reset() deja las filas de detalles en cero
        form.addEventListener('reset', function () {
            limpiarFilas(document.getElementById('detalles-crear'));
        });

        form.addEventListener('submit', async function (evento) {
            evento.preventDefault();
            evento.stopPropagation();
            UI.limpiarAlertas();

            if (!form.checkValidity()) {
                form.classList.add('was-validated');
                return;
            }

            const btn = form.querySelector('[type="submit"]');
            const htmlOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Guardando...';
            }

            try {
                const datos = { action: 'crear' };
                CAMPOS_FORM.forEach(function (nombre) {
                    const input = form.querySelector('[name="' + nombre + '"]');
                    if (input) datos[nombre] = input.value;
                });
                datos.detalles = leerDetalles(document.getElementById('detalles-crear'));

                const r = await API.post('/api/proveedores', datos);
                UI.alerta('success', r.message || 'Proveedor registrado correctamente');

                form.reset();
                form.classList.remove('was-validated');
            } catch (e) {
                UI.alerta('danger', e.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = htmlOriginal;
                }
            }
        });
    }

    //---------------------------------------------------------//
    // MODO LISTADO  (view_proveedores.html)
    //---------------------------------------------------------//
    function conectarModalVer() {
        const modalEl = document.getElementById('modal-ver');
        const nombre = document.getElementById('ver-nombre');
        const contacto = document.getElementById('ver-contacto');
        const caja = document.getElementById('ver-detalles');
        if (!modalEl || !caja) return;

        modalEl.addEventListener('show.bs.modal', function (event) {
            const boton = event.relatedTarget;
            if (!boton) return;

            const item = porId[String(boton.dataset.id)];
            if (!item) return;

            if (nombre) nombre.textContent = item.nombre_proveedor || '';
            if (contacto) {
                contacto.textContent = item.descripcion || 'Sin descripcion';
            }

            const detalles = item.detalles || [];

            if (!detalles.length) {
                caja.innerHTML =
                    '<div class="text-center text-muted py-4">'
                    + '<i class="fa-solid fa-clipboard-list d-block fa-2x mb-2"></i>'
                    + '<span>Este proveedor no tiene detalles registrados.</span>'
                    + '</div>';
                return;
            }

            caja.innerHTML =
                '<div class="table-responsive">'
                + '<table class="table table-striped align-middle mb-0">'
                + '<thead><tr><th scope="col">Campo</th><th scope="col">Valor</th></tr></thead><tbody>'
                + detalles.map(function (d) {
                    return '<tr>'
                        + '<td class="fw-semibold text-break">' + esc(d.campo) + '</td>'
                        + '<td class="text-break">' + esc(d.valor) + '</td>'
                        + '</tr>';
                }).join('')
                + '</tbody></table></div>';
        });
    }

    function initListado() {
        const cuerpo = document.getElementById('tbody-proveedores');
        if (!cuerpo) return;

        // Boton de alta solo si hay permiso de creacion
        const btnCrear = document.getElementById('btn-crear-proveedor');
        if (btnCrear && window.Layout && !Layout.tienePermiso('proveedores', 'create')) {
            btnCrear.classList.add('d-none');
        }

        conectarEditor('detalles-editar', 'btn-detalle-editar');
        conectarModalVer();

        Crud.init({
            entidad: 'proveedores',
            idCampo: 'id_proveedor',
            etiqueta: 'Proveedor',
            recurso: 'proveedores',
            tbody: 'tbody-proveedores',

            modalEditar: 'modal-editar',
            formEditar: 'form-editar',
            modalEliminar: 'modal-eliminar',
            formEliminar: 'form-eliminar',

            campos: {
                nombre_proveedor: 'nombre_proveedor',
                responsabilidad_tributaria: 'responsabilidad_tributaria',
                tipo_documento: 'tipo_documento',
                numero_documento: 'numero_documento',
                descripcion: 'descripcion'
            },

            camposEditar: {
                nombre_proveedor: 'nombre_proveedor',
                responsabilidad_tributaria: 'responsabilidad_tributaria',
                tipo_documento: 'tipo_documento',
                numero_documento: 'numero_documento',
                descripcion: 'descripcion'
            },

            columnas: ['nombre_proveedor', 'numero_documento', 'responsabilidad_tributaria', 'descripcion'],

            // El modal de editar precarga los detalles actuales
            abrirEditar: function (item) {
                const contenedor = document.getElementById('detalles-editar');
                limpiarFilas(contenedor);
                (item.detalles || []).forEach(function (d) {
                    agregarFila(contenedor, d.campo, d.valor);
                });
            },

            // La lista enviada reemplaza los detalles del proveedor
            antesEditar: function (datos) {
                datos.detalles = leerDetalles(document.getElementById('detalles-editar'));
            },

            fila: function (p) {
                porId[String(p.id_proveedor)] = p;

                const detalles = p.detalles || [];
                const resumen = detalles.length
                    ? detalles.map(function (d) { return d.campo + ': ' + d.valor; }).join('\n')
                    : 'Sin detalles registrados';

                const codigoRt = String(p.responsabilidad_tributaria || '');
                const etiquetaRt = RESPONSABILIDADES[codigoRt] || codigoRt || '—';
                const badgeClase = codigoRt === 'Persona Jurídica'
                    ? 'primary' : 'secondary';

                return '<tr>'
                    + '<td class="fs-6 text-break">'
                    + '  <span class="fw-bold">' + esc(p.nombre_proveedor) + '</span>'
                    + '  <small class="text-muted d-block">'
                    +     esc(p.tipo_documento) + ' · ' + esc(p.numero_documento)
                    + '  </small>'
                    + '</td>'
                    + '<td class="fs-6 text-break d-none d-md-table-cell">'
                    + '  <span class="badge bg-' + badgeClase + '">' + esc(etiquetaRt) + '</span>'
                    + (p.descripcion
                        ? '<small class="text-muted d-block mt-1 text-truncate" style="max-width: 240px;" title="'
                          + esc(p.descripcion) + '">' + esc(p.descripcion) + '</small>'
                        : '')
                    + '</td>'
                    + '<td class="text-center">'
                    + '  <span class="badge bg-' + (detalles.length ? 'info' : 'secondary') + '" title="'
                    +     esc(resumen) + '">' + detalles.length + '</span>'
                    + '  <button class="btn btn-sm btn-outline-secondary ms-1" title="Ver detalles"'
                    + '    data-bs-toggle="modal" data-bs-target="#modal-ver"'
                    + '    data-id="' + esc(p.id_proveedor) + '">'
                    + '    <i class="fas fa-clipboard-list"></i></button>'
                    + '</td>'
                    + '<td class="fs-6 text-nowrap d-none d-xl-table-cell">' + esc(UI.fecha(p.fecha_creacion)) + '</td>'
                    + '<td class="text-center table-actions-nowrap">'
                    + '  <div class="btn-group btn-group-sm" role="group">'
                    + (Crud.puede('update')
                        ? '<button class="btn btn-primary" title="Editar" data-bs-toggle="modal"'
                          + ' data-bs-target="#modal-editar" data-id="' + esc(p.id_proveedor) + '">'
                          + '<i class="fas fa-edit"></i></button>'
                        : '')
                    + (Crud.puede('delete')
                        ? '<button class="btn btn-danger" title="Eliminar" data-bs-toggle="modal"'
                          + ' data-bs-target="#modal-eliminar" data-id="' + esc(p.id_proveedor) + '"'
                          + ' data-nombre="' + esc(p.nombre_proveedor) + '">'
                          + '<i class="fas fa-trash"></i></button>'
                        : '')
                    + '  </div></td>'
                    + '</tr>';
            }
        });
    }

    //---------------------------------------------------------//
    // INIT
    //---------------------------------------------------------//
    // Layout.ready garantiza header/sidebar inyectados y
    // permisos frescos: sin eso no se puede evaluar permisos.
    Layout.ready.then(function () {
        initCrear();
        initListado();
    });

})();
