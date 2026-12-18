// Malla al Tiro — punto de entrada: estado, navegación, eventos y render.

import {
  creditosDe, normCodigo, evaluarMalla, cupoDisponible, seleccionValida, creditosSeleccion,
  armarSemestreAutomatico, topeCreditos, cursosDisponibles,
} from './logica.js';
import {
  cargarEstado, guardarEstado, borrarEstadoGuardado, normalizarEstado, cargarDocumento,
  borrarDocumento,
} from './almacen.js';
import { crearMallaDemo } from './demo.js';
import {
  VISTAS, vistaOnboarding, barraLateral, barraMovil, vistaResumen, vistaMalla,
  vistaPlanificador, vistaRuta, vistaAjustes,
} from './vistas.js';
import {
  abrirModalCurso, abrirVisorDocumento, procesarArchivo,
} from './modales.js';
import {
  fmt, plural, toast, confirmar, descargarArchivo,
} from './ui.js';
import { esPdf, esImagen } from './extraer.js';

const IDS_VISTAS = VISTAS.map((v) => v.id);

const app = {
  estado: null,
  vista: 'resumen',
  ui: { filtroMalla: { busqueda: '', estado: 'todos' } },
  guardar,
  render,
  renderVista,
  irA,
  elegirArchivo,
  cargarDemo,
  crearVacia,
};

const appEl = document.getElementById('app');
const inputArchivo = document.getElementById('input-archivo');
const inputJson = document.getElementById('input-json');

// Estado auxiliar de interfaz (no se guarda).
let dragRamoId = null;
let hoverActual = null;

// ---------- Guardar / render ----------

function guardar(mostrarError = true) {
  if (!app.estado) return false;
  app.estado.meta.editado = new Date().toISOString();
  const ok = guardarEstado(app.estado);
  if (!ok && mostrarError) {
    toast('No pude guardar en este navegador (¿estás en modo incógnito o sin espacio?). Exporta un respaldo en Ajustes.', 'error', 6500);
  }
  return ok;
}

function contenidoVista() {
  switch (app.vista) {
    case 'malla': return vistaMalla(app.estado, app.ui);
    case 'planificador': return vistaPlanificador(app.estado);
    case 'ruta': return vistaRuta(app.estado);
    case 'ajustes': return vistaAjustes(app.estado);
    case 'resumen':
    default: return vistaResumen(app.estado);
  }
}

function actualizarHash() {
  if (!app.estado) {
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  const destino = `#/${app.vista}`;
  if (location.hash !== destino) history.replaceState(null, '', destino);
}

// La malla horizontal y la barra lateral viven dentro del HTML que se vuelve a
// pintar en cada cambio: guardamos su posición para que la pantalla no se corra sola.
function leerScroll() {
  return {
    y: window.scrollY || window.pageYOffset || 0,
    malla: document.querySelector('.malla-scroll')?.scrollLeft ?? 0,
    sidebar: document.querySelector('.sidebar')?.scrollTop ?? 0,
  };
}

function aplicarScroll(previo) {
  if (!previo) return;
  const malla = document.querySelector('.malla-scroll');
  if (malla && previo.malla) malla.scrollLeft = previo.malla;
  const sidebar = document.querySelector('.sidebar');
  if (sidebar && previo.sidebar) sidebar.scrollTop = previo.sidebar;
  if (previo.y && Math.abs((window.scrollY || 0) - previo.y) > 0.5) {
    window.scrollTo(0, previo.y);
  }
}

function render() {
  hoverActual = null;
  if (!app.estado) {
    document.body.classList.add('sin-malla');
    appEl.innerHTML = vistaOnboarding();
    actualizarHash();
    return;
  }
  document.body.classList.remove('sin-malla');
  if (!IDS_VISTAS.includes(app.vista)) app.vista = 'resumen';
  const scrollPrevio = leerScroll();
  appEl.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" aria-label="Navegación principal">${barraLateral(app.estado, app.vista)}</aside>
      <div class="app-main">
        ${barraMovil(app.estado, app.vista)}
        <main class="vista" id="vista" tabindex="-1">${contenidoVista()}</main>
      </div>
    </div>`;
  aplicarScroll(scrollPrevio);
  actualizarHash();
}

function renderVista() {
  if (!app.estado) { render(); return; }
  const cont = document.getElementById('vista');
  if (!cont) { render(); return; }
  hoverActual = null;
  const scrollPrevio = leerScroll();
  cont.innerHTML = contenidoVista();
  aplicarScroll(scrollPrevio);
}

function irA(vista) {
  if (!IDS_VISTAS.includes(vista)) return;
  app.vista = vista;
  render();
  const main = document.getElementById('vista');
  if (main) main.scrollTop = 0;
  window.scrollTo({ top: 0 });
}

// ---------- Acciones de alto nivel ----------

function elegirArchivo() {
  if (inputArchivo) {
    inputArchivo.value = '';
    inputArchivo.click();
  }
}

function cargarDemo() {
  app.estado = normalizarEstado(crearMallaDemo());
  app.vista = 'resumen';
  app.ui.filtroMalla = { busqueda: '', estado: 'todos' };
  delete app.ui.maxSem;
  guardar(false);
  render();
  window.scrollTo(0, 0);
  toast('Cargamos una malla de ejemplo para que juegues: ya tiene ramos aprobados y en curso.', 'exito', 5200);
}

function crearVacia() {
  app.estado = normalizarEstado({
    meta: { carrera: 'Mi malla curricular', institucion: '', esDemo: false, documento: null },
    ajustes: { topeCreditos: 24, semestreActual: 'auto' },
    cursos: [],
    seleccion: [],
  });
  app.vista = 'malla';
  app.ui.filtroMalla = { busqueda: '', estado: 'todos' };
  delete app.ui.maxSem;
  guardar(false);
  render();
  window.scrollTo(0, 0);
  abrirModalCurso(app, null, 1);
}

function exportarRespaldo() {
  if (!app.estado) return;
  const slug = (app.estado.meta.carrera || 'mi-malla')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mi-malla';
  const fecha = new Date().toISOString().slice(0, 10);
  const paquete = {
    formato: 'malla-al-tiro',
    version: 1,
    exportado: new Date().toISOString(),
    estado: app.estado,
  };
  descargarArchivo(`malla-al-tiro-${slug}-${fecha}.json`, JSON.stringify(paquete, null, 2));
  toast('Respaldo descargado. Guárdalo donde no lo pierdas.', 'exito');
}

async function importarRespaldo(archivo) {
  try {
    const texto = await archivo.text();
    let datos;
    try { datos = JSON.parse(texto); } catch { throw new Error('El archivo no es un JSON válido.'); }
    const crudo = datos && typeof datos === 'object' && datos.estado ? datos.estado : datos;
    const nuevo = normalizarEstado(crudo);
    if (!nuevo) throw new Error('El JSON no tiene una malla de Malla al Tiro.');
    if (nuevo.meta.documento) {
      const doc = await cargarDocumento();
      if (!doc || doc.nombre !== nuevo.meta.documento.nombre) nuevo.meta.documento = null;
    }
    app.estado = nuevo;
    app.vista = 'resumen';
    app.ui.filtroMalla = { busqueda: '', estado: 'todos' };
    delete app.ui.maxSem;
    guardar();
    render();
    toast(`Respaldo importado: ${plural(nuevo.cursos.length, 'ramo', 'ramos')} en «${nuevo.meta.carrera}».`, 'exito', 5000);
  } catch (error) {
    console.warn(error);
    toast(error?.message || 'No pude importar ese respaldo.', 'error', 6000);
  }
}

// ---------- Acciones sobre ramos ----------

function alternarAprobado(id) {
  const c = app.estado?.cursos.find((x) => x.id === id);
  if (!c) return;
  const antes = evaluarMalla(app.estado);
  const disponiblesAntes = new Set(cursosDisponibles(app.estado, antes).map((e) => e.curso.id));
  const nuevo = c.estado === 'aprobado' ? 'pendiente' : 'aprobado';
  c.estado = nuevo;
  if (nuevo === 'aprobado') {
    app.estado.seleccion = (app.estado.seleccion || []).filter((x) => x !== id);
  }
  const despues = evaluarMalla(app.estado);
  const recien = cursosDisponibles(app.estado, despues).filter((e) => !disponiblesAntes.has(e.curso.id) && e.curso.id !== id);
  guardar();
  render();
  if (nuevo === 'aprobado') {
    const extra = recien.length
      ? ` Se desbloquea${recien.length > 1 ? 'n' : ''}: ${recien.slice(0, 3).map((e) => e.curso.codigo).join(', ')}${recien.length > 3 ? ` y ${recien.length - 3} más` : ''}.`
      : '';
    toast(`Aprobaste «${c.nombre}».${extra}`, 'exito', recien.length ? 5000 : 2800);
  } else {
    toast(`«${c.nombre}» volvió a quedar como pendiente.`, 'info', 2800);
  }
}

function agregarAlSemestre(id) {
  const ev = evaluarMalla(app.estado);
  const e = ev.evaluaciones.get(id);
  if (!e?.disponible) {
    toast('Ese ramo ya no está disponible. Revisa tus prerrequisitos y créditos.', 'aviso');
    render();
    return;
  }
  const sel = seleccionValida(app.estado, ev);
  const { tope, cupo } = cupoDisponible(app.estado);
  const usados = creditosSeleccion(app.estado, sel);
  const c = e.curso;
  if (usados + creditosDe(c) > cupo) {
    const libre = Math.max(0, cupo - usados);
    toast(`«${c.nombre}» (${creditosDe(c)} cr) no cabe en tu cupo: te quedan ${fmt(libre)} de ${fmt(tope)} créditos este semestre.`, 'aviso', 5200);
    return;
  }
  app.estado.seleccion = [...sel, id];
  guardar();
  render();
  toast(`Agregaste «${c.nombre}» a tu semestre.`, 'exito', 2400);
}

function quitarDelSemestre(id) {
  const c = app.estado?.cursos.find((x) => x.id === id);
  app.estado.seleccion = (app.estado.seleccion || []).filter((x) => x !== id);
  guardar();
  render();
  if (c) toast(`Quitaste «${c.nombre}» de tu semestre.`, 'info', 2200);
}

function armarAutomatico() {
  const ev = evaluarMalla(app.estado);
  const elegidos = armarSemestreAutomatico(app.estado, ev);
  if (!elegidos.length) {
    toast('No hay ramos disponibles que quepan en tu cupo. Revisa tus ramos bloqueados o sube tu tope en Ajustes.', 'aviso', 5200);
    return;
  }
  app.estado.seleccion = elegidos;
  guardar();
  render();
  const cr = creditosSeleccion(app.estado, elegidos);
  toast(`Armé tu semestre con ${plural(elegidos.length, 'ramo', 'ramos')} (${fmt(cr)} créditos). Puedes ajustarlo a mano.`, 'exito', 4800);
}

function vaciarSeleccion() {
  app.estado.seleccion = [];
  guardar();
  render();
}

async function quitarDocumento() {
  const ok = await confirmar({
    titulo: 'Quitar documento original',
    mensaje: 'Se borrará la copia guardada de tu PDF o foto. Tus ramos y estados quedan intactos.',
    textoOk: 'Sí, quitar',
    peligro: true,
  });
  if (!ok) return;
  await borrarDocumento();
  app.estado.meta.documento = null;
  guardar();
  render();
  toast('Quité el documento original guardado.', 'info');
}

async function borrarTodo() {
  const ok = await confirmar({
    titulo: 'Borrar todos mis datos',
    mensaje: 'Se eliminarán tu malla, tus estados, tu selección, tus ajustes y el documento original guardado en este navegador. Esto no se puede deshacer.',
    textoOk: 'Sí, borrar todo',
    peligro: true,
  });
  if (!ok) return;
  borrarEstadoGuardado();
  await borrarDocumento();
  app.estado = null;
  app.vista = 'resumen';
  app.ui.filtroMalla = { busqueda: '', estado: 'todos' };
  render();
  toast('Listo, borré todo. Cuando quieras partimos de nuevo.', 'info');
}

async function borrarConConfirmacion() {
  const total = app.estado?.cursos.length || 0;
  const ok = await confirmar({
    titulo: total ? '¿Reemplazar tu malla actual?' : '¿Cargar la malla de ejemplo?',
    mensaje: total
      ? `Tienes ${plural(total, 'ramo', 'ramos')} en «${app.estado.meta.carrera}». Si cargas la malla de ejemplo, se reemplazará lo que tienes ahora (tu documento original se mantiene).`
      : 'Se cargará una malla de ejemplo de Ingeniería Civil Informática con ramos ya aprobados para que pruebes la app.',
    textoOk: 'Sí, cargar ejemplo',
  });
  if (!ok) return;
  cargarDemo();
}

// ---------- Eventos: clic ----------

appEl.addEventListener('click', (ev) => {
  const toggle = ev.target.closest('[data-accion="toggle-aprobado"]');
  if (toggle) {
    ev.stopPropagation();
    alternarAprobado(toggle.dataset.id);
    return;
  }
  const accionEl = ev.target.closest('[data-accion]');
  if (!accionEl) return;
  const accion = accionEl.dataset.accion;
  switch (accion) {
    case 'nav': irA(accionEl.dataset.vista); break;
    case 'elegir-archivo': elegirArchivo(); break;
    case 'cargar-demo': {
      // Si todavía no hay malla, no hay nada que perder: cargamos el ejemplo al tiro.
      const sinNada = !app.estado || !app.estado.cursos.length;
      if (sinNada) cargarDemo(); else borrarConConfirmacion();
      break;
    }
    case 'crear-vacia': crearVacia(); break;
    case 'abrir-curso': abrirModalCurso(app, accionEl.dataset.id); break;
    case 'nuevo-curso': {
      if (!app.estado) { crearVacia(); break; }
      const sem = Number(accionEl.dataset.semestre);
      abrirModalCurso(app, null, Number.isFinite(sem) && sem > 0 ? sem : null);
      break;
    }
    case 'basket-add': agregarAlSemestre(accionEl.dataset.id); break;
    case 'basket-remove': quitarDelSemestre(accionEl.dataset.id); break;
    case 'armar-auto': armarAutomatico(); break;
    case 'vaciar-seleccion': vaciarSeleccion(); break;
    case 'filtro-estado':
      app.ui.filtroMalla.estado = accionEl.dataset.estado || 'todos';
      renderVista();
      break;
    case 'limpiar-filtros':
      app.ui.filtroMalla = { busqueda: '', estado: 'todos' };
      renderVista();
      break;
    case 'exportar-json': exportarRespaldo(); break;
    case 'importar-json': inputJson.value = ''; inputJson.click(); break;
    case 'ver-documento': abrirVisorDocumento(app); break;
    case 'quitar-documento': quitarDocumento(); break;
    case 'borrar-todo': borrarTodo(); break;
    default: break;
  }
});

// ---------- Eventos: inputs ----------

appEl.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.id === 'busqueda-malla') {
    app.ui.filtroMalla.busqueda = t.value;
    if (app.vista !== 'malla') return;
    renderVista();
    const nuevo = document.getElementById('busqueda-malla');
    if (nuevo) {
      try { nuevo.focus({ preventScroll: true }); } catch { nuevo.focus(); }
      const n = nuevo.value.length;
      try { nuevo.setSelectionRange(n, n); } catch { /* type=search no siempre lo permite */ }
    }
  }
});

// En Mac el trackpad manda un poquito de desplazamiento horizontal junto al
// vertical: sobre la malla (que se desliza de lado) eso hacía que la grilla se
// corriera sola mientras bajabas. Si el gesto es vertical, movemos la página a
// mano y dejamos quieta la malla; los gestos horizontales de verdad siguen
// deslizando la grilla como siempre.
let gestoRuedaMalla = { modo: null, fin: 0 };

document.addEventListener('wheel', (ev) => {
  if (ev.ctrlKey || ev.shiftKey) return;
  const sc = ev.target && ev.target.closest ? ev.target.closest('.malla-scroll') : null;
  if (!sc || sc.scrollWidth <= sc.clientWidth + 1) return;
  const dx = Number(ev.deltaX) || 0;
  const dy = Number(ev.deltaY) || 0;
  if (!dx && !dy) return;
  const ahora = performance.now();
  if (ahora - gestoRuedaMalla.fin > 180) gestoRuedaMalla.modo = null;
  if (!gestoRuedaMalla.modo) {
    gestoRuedaMalla.modo = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'horizontal' : 'vertical';
  }
  gestoRuedaMalla.fin = ahora;
  if (gestoRuedaMalla.modo === 'horizontal') return;
  ev.preventDefault();
  let delta = dy;
  if (ev.deltaMode === 1) delta *= 16;
  else if (ev.deltaMode === 2) delta *= window.innerHeight || 800;
  if (delta) window.scrollBy(0, delta);
}, { passive: false });

appEl.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset?.ajuste && app.estado) {
    aplicarAjuste(t.dataset.ajuste, t.value);
  }
});

function aplicarAjuste(campo, valor) {
  if (!app.estado) return;
  if (campo === 'carrera') {
    app.estado.meta.carrera = String(valor || '').trim().slice(0, 90) || 'Mi malla curricular';
    guardar();
    render();
  } else if (campo === 'institucion') {
    app.estado.meta.institucion = String(valor || '').trim().slice(0, 90);
    guardar();
    render();
  } else if (campo === 'topeCreditos') {
    const n = Math.round(Number(valor));
    const nuevo = Number.isFinite(n) ? Math.min(60, Math.max(1, n)) : 24;
    const cambio = nuevo !== topeCreditos(app.estado);
    app.estado.ajustes.topeCreditos = nuevo;
    // Si la selección ya no cabe, recorta los últimos ramos elegidos.
    const ev = evaluarMalla(app.estado);
    const sel = seleccionValida(app.estado, ev);
    const { cupo } = cupoDisponible(app.estado);
    const final = [];
    let usado = 0;
    for (const id of sel) {
      const c = app.estado.cursos.find((x) => x.id === id);
      const cr = creditosDe(c);
      if (usado + cr <= cupo) { final.push(id); usado += cr; }
    }
    const recortados = sel.length - final.length;
    app.estado.seleccion = final;
    guardar();
    render();
    if (cambio) {
      toast(recortados
        ? `Tope actualizado a ${fmt(nuevo)} cr. Saqué ${plural(recortados, 'ramo', 'ramos')} de tu semestre porque ya no cabían.`
        : `Tope actualizado a ${fmt(nuevo)} créditos por semestre.`, 'exito', 4200);
    }
  } else if (campo === 'semestreActual') {
    app.estado.ajustes.semestreActual = valor === 'auto' ? 'auto' : Math.max(1, Math.round(Number(valor) || 1));
    guardar();
    render();
    toast(valor === 'auto' ? 'Semestre actual en automático.' : `Semestre actual fijado en ${valor}°.`, 'info', 2600);
  }
}

// ---------- Eventos: archivos ----------

inputArchivo.addEventListener('change', () => {
  const archivo = inputArchivo.files && inputArchivo.files[0];
  inputArchivo.value = '';
  if (archivo) procesarArchivo(app, archivo);
});

inputJson.addEventListener('change', () => {
  const archivo = inputJson.files && inputJson.files[0];
  inputJson.value = '';
  if (archivo) importarRespaldo(archivo);
});

function esArchivoMalla(archivo) {
  return esPdf(archivo) || esImagen(archivo);
}

document.addEventListener('dragover', (ev) => {
  const dt = ev.dataTransfer;
  if (!dt || !Array.from(dt.types || []).includes('Files')) return;
  if (dragRamoId) return;
  ev.preventDefault();
  dt.dropEffect = 'copy';
  document.body.classList.add('arrastrando-archivo');
});

document.addEventListener('dragleave', (ev) => {
  if (ev.relatedTarget === null) document.body.classList.remove('arrastrando-archivo');
});

document.addEventListener('drop', (ev) => {
  document.body.classList.remove('arrastrando-archivo');
  const dt = ev.dataTransfer;
  if (!dt || dragRamoId) return;
  const archivos = Array.from(dt.files || []);
  if (!archivos.length) return;
  ev.preventDefault();
  const archivo = archivos.find(esArchivoMalla);
  if (!archivo) {
    toast('Suéltame un PDF o una foto (JPG, PNG, WEBP) de tu malla, no otra cosa.', 'aviso', 4200);
    return;
  }
  // Evita que el navegador navegue al archivo si se suelta fuera de una zona.
  procesarArchivo(app, archivo);
});

// ---------- Eventos: arrastrar ramos entre semestres ----------

function limpiarDrag() {
  dragRamoId = null;
  document.body.classList.remove('drag-ramo');
  document.querySelectorAll('.ramo.arrastrando').forEach((el) => el.classList.remove('arrastrando'));
  document.querySelectorAll('.columna.drop-activa').forEach((el) => el.classList.remove('drop-activa'));
}

document.addEventListener('dragstart', (ev) => {
  const ramo = ev.target.closest && ev.target.closest('.ramo[data-id]');
  if (!ramo || !app.estado || app.vista !== 'malla') return;
  dragRamoId = ramo.dataset.id;
  ramo.classList.add('arrastrando');
  document.body.classList.add('drag-ramo');
  try {
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', dragRamoId);
  } catch { /* algunos navegadores antiguos */ }
});

document.addEventListener('dragend', limpiarDrag);

document.addEventListener('dragover', (ev) => {
  if (!dragRamoId) return;
  const columna = ev.target.closest && ev.target.closest('.columna[data-semestre]');
  if (!columna) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.columna.drop-activa').forEach((el) => { if (el !== columna) el.classList.remove('drop-activa'); });
  columna.classList.add('drop-activa');
});

document.addEventListener('drop', (ev) => {
  if (!dragRamoId) return;
  const columna = ev.target.closest && ev.target.closest('.columna[data-semestre]');
  if (!columna) { limpiarDrag(); return; }
  ev.preventDefault();
  ev.stopPropagation();
  const id = dragRamoId;
  const destino = Number(columna.dataset.semestre);
  limpiarDrag();
  moverRamo(id, destino);
});

function moverRamo(id, destino) {
  if (!app.estado || !Number.isFinite(destino) || destino < 1) return;
  const c = app.estado.cursos.find((x) => x.id === id);
  if (!c) return;
  if (c.semestre === destino) return;
  const anterior = c.semestre;
  c.semestre = destino;
  guardar();
  render();
  toast(`Moviste «${c.nombre}» del semestre ${anterior} al ${destino}.`, 'exito', 2800);
}

// ---------- Eventos: teclado ----------

appEl.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' && ev.key !== ' ') return;
  const t = ev.target;
  if (t.matches?.('.ramo[data-accion="abrir-curso"]')) {
    ev.preventDefault();
    abrirModalCurso(app, t.dataset.id);
  } else if (t.id === 'dropzone') {
    ev.preventDefault();
    elegirArchivo();
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (document.querySelector('.modal-fondo')) return;
    if (dragRamoId) limpiarDrag();
  }
});

// ---------- Eventos: resaltar prerrequisitos al pasar el mouse ----------

function aplicarHover(ramo) {
  document.querySelectorAll('.ramo.hover-prereq, .ramo.hover-depende, .ramo.hover-foco').forEach((el) => {
    el.classList.remove('hover-prereq', 'hover-depende', 'hover-foco');
  });
  if (!ramo) return;
  const codigo = ramo.dataset.codigo;
  const reqs = new Set(String(ramo.dataset.prereqs || '').split(',').filter(Boolean));
  ramo.classList.add('hover-foco');
  document.querySelectorAll('.ramo[data-id]').forEach((otro) => {
    if (otro === ramo) return;
    if (reqs.has(otro.dataset.codigo)) otro.classList.add('hover-prereq');
    const reqsOtro = String(otro.dataset.prereqs || '').split(',');
    if (codigo && reqsOtro.includes(codigo)) otro.classList.add('hover-depende');
  });
}

appEl.addEventListener('pointerover', (ev) => {
  if (app.vista !== 'malla' || dragRamoId) return;
  const ramo = ev.target.closest?.('.ramo[data-id]') || null;
  if (ramo === hoverActual) return;
  hoverActual = ramo;
  aplicarHover(ramo);
});

appEl.addEventListener('pointerleave', () => {
  if (!hoverActual) return;
  hoverActual = null;
  aplicarHover(null);
});

// ---------- Inicio ----------

function iniciar() {
  const guardado = cargarEstado();
  if (guardado) {
    app.estado = guardado;
    const hash = (location.hash || '').replace(/^#\/?/, '');
    app.vista = IDS_VISTAS.includes(hash) ? hash : 'resumen';
  } else {
    app.estado = null;
    app.vista = 'resumen';
  }
  render();
}

window.addEventListener('hashchange', () => {
  const hash = (location.hash || '').replace(/^#\/?/, '');
  if (app.estado && IDS_VISTAS.includes(hash) && hash !== app.vista) {
    app.vista = hash;
    render();
  }
});

// Cierre de modales con Escape lo maneja ui.js; aquí solo arrancamos.
iniciar();

// Exponer la app para depuración y pruebas automatizadas.
window.__mallaAlTiro = app;

// Evita que un archivo soltado fuera de zona haga que el navegador lo abra.
window.addEventListener('dragover', (ev) => {
  if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files') && !dragRamoId) ev.preventDefault();
});
window.addEventListener('drop', (ev) => {
  if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files') && !dragRamoId) ev.preventDefault();
});
