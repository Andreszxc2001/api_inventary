/**
 * ver_publicaciones.js
 * Lógica de filtros, modales y acciones para ver.php
 *
 * REGLA: todas las funciones son globales (fuera de DOMContentLoaded)
 * para que los onclick del HTML puedan llamarlas.
 * Solo los addEventListener van dentro de DOMContentLoaded.
 */

/* ============================================================
   FILTROS
   ============================================================ */

function aplicarFiltros() {
  const ciudad   = document.getElementById('filtro-ciudad').value.toLowerCase();
  const servicio = document.getElementById('filtro-servicio').value.toLowerCase();
  const estado   = document.getElementById('filtro-estado').value.toLowerCase();

  document.querySelectorAll('.ciudad-seccion').forEach(sec => {
    const ciudadSec = sec.dataset.ciudad.toLowerCase();
    if (ciudad && ciudadSec !== ciudad) { sec.classList.add('d-none'); return; }
    sec.classList.remove('d-none');

    let hayTarjetas = false;
    sec.querySelectorAll('.pub-card').forEach(card => {
      const okServicio = !servicio || card.dataset.servicio.toLowerCase() === servicio;
      const okEstado   = !estado   || card.dataset.estado.toLowerCase()   === estado;
      if (okServicio && okEstado) {
        card.closest('.col').classList.remove('d-none');
        hayTarjetas = true;
      } else {
        card.closest('.col').classList.add('d-none');
      }
    });
    sec.classList.toggle('d-none', !hayTarjetas);
  });

  const hayResultados = document.querySelectorAll('.ciudad-seccion:not(.d-none)').length > 0;
  const msg = document.getElementById('sin-resultados');
  if (msg) msg.classList.toggle('d-none', hayResultados);
}


/* ============================================================
   COPIAR AL PORTAPAPELES
   ============================================================ */

function copiarTexto(texto, btn) {
  navigator.clipboard.writeText(texto).then(() => {
    const original = btn.innerHTML;
    btn.innerHTML  = '<i class="fas fa-check me-1"></i>Copiado';
    btn.classList.replace('btn-outline-secondary', 'btn-success');
    setTimeout(() => {
      btn.innerHTML = original;
      btn.classList.replace('btn-success', 'btn-outline-secondary');
    }, 1800);
  });
}


/* ============================================================
   HELPER: obtener ruta de imagen (Supabase URL o local)
   ============================================================ */

function obtenerRutaImagen(pub) {
  if (pub.imagen && pub.imagen.startsWith('http')) {
    return pub.imagen;
  }
  const enc = s => encodeURIComponent(String(s || ''));
  return `/casacloset/assets/uploads/${enc(pub.tipo_servicio)}/${enc(pub.ubicacion)}/${enc(pub.imagen)}`;
}

function obtenerUrlVideo(pub) {
  const raw = pub.url_video ?? pub.video_url ?? '';
  const valor = String(raw || '').trim();
  if (!valor || valor.toLowerCase() === 'null') return '';
  return valor;
}

function nombreDesdeUrl(url, fallback) {
  try {
    const sinQuery = String(url || '').split('?')[0].split('#')[0];
    const nombre = decodeURIComponent(sinQuery.substring(sinQuery.lastIndexOf('/') + 1));
    return nombre || fallback;
  } catch (_) {
    return fallback;
  }
}

async function descargarArchivo(url, nombreSugerido) {
  if (!url || url === '#') return;

  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = nombreSugerido || 'archivo';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 500);
  } catch (err) {
    console.error('No se pudo descargar el archivo:', err);
    // Fallback: intenta descarga directa por enlace.
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}


/* ============================================================
   MODAL COPIAR
   ============================================================ */

function abrirModalCopiar(pub) {
  const ruta = obtenerRutaImagen(pub);
  const urlVideo = obtenerUrlVideo(pub);
  const btnImg = document.getElementById('btn-descargar-img');
  const btnVideo = document.getElementById('btn-descargar-video');

  document.getElementById('c_titulo_modal').textContent    = pub.titulo || '—';
  document.getElementById('c_preview_img').src             = ruta;
  document.getElementById('c_preview_img').alt             = pub.titulo;

  if (btnImg) {
    btnImg.dataset.url = ruta;
    btnImg.dataset.filename = pub.imagen || nombreDesdeUrl(ruta, 'imagen.webp');
    btnImg.href = ruta;
    btnImg.setAttribute('download', btnImg.dataset.filename);
  }

  if (btnVideo) {
    btnVideo.dataset.url = urlVideo;
    btnVideo.dataset.filename = nombreDesdeUrl(urlVideo, 'video.mp4');
    btnVideo.href = urlVideo || '#';
    btnVideo.setAttribute('download', btnVideo.dataset.filename);
    btnVideo.classList.toggle('disabled', !urlVideo);
    btnVideo.setAttribute('aria-disabled', !urlVideo ? 'true' : 'false');
    btnVideo.title = urlVideo ? 'Descargar video' : 'Esta publicación no tiene URL de video';
  }

  const campos = {
    c_titulo: pub.titulo, c_descripcion: pub.descripcion, c_precio: pub.precio,
    c_categoria: pub.categoria, c_etiquetas: pub.etiquetas, c_sku: pub.sku,
    c_ubicacion: pub.ubicacion, c_disponibilidad: pub.disponibilidad,
  };
  for (const [id, val] of Object.entries(campos)) {
    const el = document.getElementById(id);
    if (el) el.textContent = val || '—';
  }

  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCopiar')).show();
}


/* ============================================================
   MODAL EDITAR
   ============================================================ */

function abrirModalEditar(pub) {
  const ruta = obtenerRutaImagen(pub);

  document.getElementById('e_id_publicacion').value    = pub.id_publicaciones;
  document.getElementById('e_imagen_actual').value     = pub.imagen;
  document.getElementById('e_tipo_servicio').value     = pub.tipo_servicio;
  document.getElementById('e_sku').value               = pub.sku;
  document.getElementById('e_titulo').value            = pub.titulo;
  document.getElementById('e_precio').value            = pub.precio;
  document.getElementById('e_categoria').value         = pub.categoria;
  document.getElementById('e_estado').value            = pub.estado;
  document.getElementById('e_descripcion').value       = pub.descripcion;
  document.getElementById('e_disponibilidad').value    = pub.disponibilidad;
  document.getElementById('e_etiquetas').value         = pub.etiquetas;
  document.getElementById('e_ubicacion').value         = pub.ubicacion;
  document.getElementById('e_encuentro_publico').value = (pub.encuentro_publico === true || pub.encuentro_publico === 'true' || pub.encuentro_publico == 1) ? '1' : '0';
  document.getElementById('e_preview_img').src         = ruta;

  const selEstado   = document.getElementById('e_estado_publicacion');
  const valorEstado = pub.estado_publicacion || '';
  if (valorEstado && ![...selEstado.options].some(o => o.value === valorEstado)) {
    selEstado.insertBefore(new Option(valorEstado, valorEstado), selEstado.firstChild);
  }
  selEstado.value = valorEstado;

  const btn   = document.getElementById('btn-guardar-editar');
  const texto = document.getElementById('btn-guardar-texto');
  const spin  = document.getElementById('btn-guardar-spinner');
  btn.disabled = false;
  texto.classList.remove('d-none');
  spin.classList.add('d-none');

  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEditar')).show();
}


/* ============================================================
   MODAL ELIMINAR
   ============================================================ */

function abrirModalEliminar(idPublicacion, titulo) {
  const elId    = document.getElementById('el_id_publicaciones');
  const elTitulo = document.getElementById('el_titulo_pub');
  const modalEl  = document.getElementById('modalEliminar');

  if (!elId || !elTitulo || !modalEl) {
    console.error('abrirModalEliminar: no se encontraron los elementos del modal.');
    return;
  }

  elId.value         = idPublicacion;
  elTitulo.textContent = titulo || 'esta publicación';

  // Destruir instancia previa si existe, para evitar estados colgados
  const instanciaPrevia = bootstrap.Modal.getInstance(modalEl);
  if (instanciaPrevia) {
    instanciaPrevia.dispose();
  }

  const modal = new bootstrap.Modal(modalEl);
  modal.show();
}


/* ============================================================
   EVENT LISTENERS — solo después de que el DOM esté listo
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {

  document.getElementById('modalCopiar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-copiar]');
    if (!btn) return;
    copiarTexto(document.getElementById(btn.dataset.copiar)?.textContent || '', btn);
  });

  document.getElementById('btn-descargar-img')?.addEventListener('click', e => {
    e.preventDefault();
    const btn = e.currentTarget;
    descargarArchivo(btn.dataset.url || '', btn.dataset.filename || 'imagen.webp');
  });

  document.getElementById('btn-descargar-video')?.addEventListener('click', e => {
    e.preventDefault();
    const btn = e.currentTarget;
    if (btn.classList.contains('disabled')) {
      alert('Esta publicación no tiene URL de video cargada.');
      return;
    }
    descargarArchivo(btn.dataset.url || '', btn.dataset.filename || 'video.mp4');
  });

  document.getElementById('form-editar')?.addEventListener('submit', () => {
    const btn   = document.getElementById('btn-guardar-editar');
    const texto = document.getElementById('btn-guardar-texto');
    const spin  = document.getElementById('btn-guardar-spinner');
    btn.disabled = true;
    texto.classList.add('d-none');
    spin.classList.remove('d-none');
  });

});