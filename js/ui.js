// Utilidades de interfaz: escape, formatos, toasts, modales y confirmaciones.

import { icono } from './iconos.js';

export { icono };

export function esc(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmt(n) {
  const v = Number(n) || 0;
  return new Intl.NumberFormat('es-CL').format(v);
}

export function plural(n, singular, pluralTexto) {
  return `${fmt(n)} ${n === 1 ? singular : pluralTexto}`;
}

export function porcentaje(parte, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((parte / total) * 100)));
}

// ---------- Toasts ----------

export function toast(mensaje, tipo = 'info', duracion = 4200) {
  const raiz = document.getElementById('toasts');
  if (!raiz) return;
  const iconos = { exito: 'check', error: 'alerta', aviso: 'alerta', info: 'info' };
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="toast-ico">${icono(iconos[tipo] || 'info', 17)}</span><span class="toast-txt">${esc(mensaje)}</span>`;
  raiz.appendChild(el);
  // Como máximo 3 avisos a la vez: los más viejos se van solos.
  while (raiz.children.length > 3) raiz.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.add('visible'));
  const cerrar = () => {
    el.classList.remove('visible');
    setTimeout(() => el.remove(), 260);
  };
  setTimeout(cerrar, duracion);
}

// ---------- Modales ----------

const pilaModales = [];

// En pantallas táctiles no conviene enfocar campos solos: abre el teclado,
// encoge la pantalla y empuja el modal justo cuando la persona está leyendo.
export function esTactil() {
  try {
    return Boolean(globalThis.matchMedia && globalThis.matchMedia('(pointer: coarse)').matches);
  } catch {
    return false;
  }
}

export function abrirModal({ html = '', clase = '', etiqueta = '', alCerrar = null, alIntentarCerrar = null, cerrarConFondo = true } = {}) {
  const raiz = document.getElementById('modal-root');
  const overlay = document.createElement('div');
  overlay.className = 'modal-fondo';
  overlay.innerHTML = `<div class="modal ${clase}" role="dialog" aria-modal="true" aria-label="${esc(etiqueta)}">${html}</div>`;
  raiz.appendChild(overlay);
  document.body.classList.add('con-modal');
  const entrada = {
    overlay,
    modal: overlay.firstElementChild,
    alCerrar,
    alIntentarCerrar,
    cerrarConFondo,
    cerrada: false,
    cerrando: false,
  };
  pilaModales.push(entrada);
  overlay.addEventListener('mousedown', (ev) => {
    // Solo cierra si el clic partió y terminó en el fondo (no al soltar un texto seleccionado).
    if (ev.target === overlay && entrada.cerrarConFondo) intentarCerrarModal(entrada);
  });
  requestAnimationFrame(() => overlay.classList.add('visible'));
  setTimeout(() => {
    if (entrada.cerrada || esTactil()) return;
    const primero = entrada.modal.querySelector('[data-autofocus]') || entrada.modal.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
    if (primero) {
      try { primero.focus({ preventScroll: true }); } catch { primero.focus(); }
    }
  }, 60);
  return entrada;
}

// Cierre "amable": si el modal registró alIntentarCerrar (por ejemplo, para
// preguntar antes de descartar cambios), se le da la pasada; si responde
// false o una promesa que resuelve false, el modal sigue abierto.
export function intentarCerrarModal(entrada) {
  if (!entrada || entrada.cerrada || entrada.cerrando) return;
  if (typeof entrada.alIntentarCerrar !== 'function') {
    cerrarModal(entrada);
    return;
  }
  let resultado;
  try { resultado = entrada.alIntentarCerrar(); } catch (error) { console.warn(error); resultado = true; }
  if (resultado === false) return;
  if (resultado && typeof resultado.then === 'function') {
    entrada.cerrando = true;
    resultado.then((permitir) => {
      entrada.cerrando = false;
      if (permitir !== false) cerrarModal(entrada);
    }, (error) => {
      entrada.cerrando = false;
      console.warn(error);
    });
    return;
  }
  cerrarModal(entrada);
}

export function cerrarModal(entrada) {
  if (!entrada || entrada.cerrada) return;
  entrada.cerrada = true;
  const idx = pilaModales.indexOf(entrada);
  if (idx >= 0) pilaModales.splice(idx, 1);
  entrada.overlay.classList.remove('visible');
  const quitar = () => entrada.overlay.remove();
  setTimeout(quitar, 180);
  if (!pilaModales.length) document.body.classList.remove('con-modal');
  if (typeof entrada.alCerrar === 'function') {
    try { entrada.alCerrar(); } catch (error) { console.warn(error); }
  }
}

export function cerrarModalSuperior() {
  if (pilaModales.length) intentarCerrarModal(pilaModales[pilaModales.length - 1]);
}

document.addEventListener('keydown', (ev) => {
  if (!pilaModales.length) return;
  if (ev.key === 'Escape') {
    ev.preventDefault();
    cerrarModalSuperior();
    return;
  }
  if (ev.key === 'Tab') {
    const top = pilaModales[pilaModales.length - 1];
    const focos = [...top.modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!focos.length) return;
    const primero = focos[0];
    const ultimo = focos[focos.length - 1];
    if (ev.shiftKey && document.activeElement === primero) {
      ev.preventDefault();
      ultimo.focus();
    } else if (!ev.shiftKey && document.activeElement === ultimo) {
      ev.preventDefault();
      primero.focus();
    }
  }
});

export function confirmar({ titulo = '¿Seguro?', mensaje = '', textoOk = 'Confirmar', textoCancelar = 'Cancelar', peligro = false } = {}) {
  return new Promise((resolve) => {
    let respondido = false;
    const entrada = abrirModal({
      clase: 'modal-chico',
      etiqueta: titulo,
      alCerrar: () => { if (!respondido) resolve(false); },
      html: `
        <div class="modal-cuerpo">
          <div class="confirm-ico ${peligro ? 'peligro' : ''}">${icono(peligro ? 'alerta' : 'ayuda', 24)}</div>
          <h3 class="modal-titulo">${esc(titulo)}</h3>
          <p class="modal-texto">${esc(mensaje)}</p>
        </div>
        <div class="modal-pie">
          <button type="button" class="btn btn-fantasma" data-conf="no">${esc(textoCancelar)}</button>
          <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-conf="si" data-autofocus>${esc(textoOk)}</button>
        </div>`,
    });
    entrada.modal.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-conf]');
      if (!b) return;
      respondido = true;
      cerrarModal(entrada);
      resolve(b.dataset.conf === 'si');
    });
  });
}

export function descargarArchivo(nombre, contenido, tipo = 'application/json') {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function fechaCorta(iso) {
  try {
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function estadoVacioHTML({ icono: nombreIcono = 'info', titulo, texto, accion = '' }) {
  return `
    <div class="vacio">
      <div class="vacio-ico">${icono(nombreIcono, 26)}</div>
      <h3>${esc(titulo)}</h3>
      <p>${esc(texto)}</p>
      ${accion}
    </div>`;
}
