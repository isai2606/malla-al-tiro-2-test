// Modales: edición de ramo, visor del documento original e importador (PDF/foto).

import { icono } from './iconos.js';
import { esc, fmt, plural, toast, abrirModal, cerrarModal, intentarCerrarModal, confirmar, esTactil } from './ui.js';
import {
  ESTADOS, ETIQUETA_ESTADO, normCodigo, prereqsDe, semestreActual, semestreActualEsAuto,
  creaCiclo, buscaCursoPorCodigo,
} from './logica.js';
import { normalizarEstado, normalizarCurso, nuevoId, guardarDocumento, cargarDocumento } from './almacen.js';
import { abrirPdf, renderizarPaginaPdf, analizarArchivo, esPdf } from './extraer.js';

const INFO_ESTADO = {
  aprobado: 'Ya lo pasaste',
  cursando: 'Lo estás tomando ahora',
  pendiente: 'Lo tomarás más adelante',
  reprobado: 'Lo reprobaste',
};

// ---------- Modal de ramo ----------

export function abrirModalCurso(app, cursoId = null, semestreInicial = null) {
  const estado = app.estado;
  const cursos = estado.cursos;
  const existente = cursoId ? cursos.find((c) => c.id === cursoId) : null;
  if (cursoId && !existente) return;
  let seleccionados = existente ? prereqsDe(existente) : [];
  const semDefault = existente?.semestre ?? Math.min(30, Math.max(1, Number(semestreInicial) || semestreActual(estado)));
  const estadoInicial = existente?.estado ?? 'pendiente';
  let filtroPrereq = '';

  const opciones = cursos
    .filter((c) => c.id !== existente?.id)
    .sort((a, b) => a.semestre - b.semestre || String(a.nombre).localeCompare(String(b.nombre), 'es'));

  const entrada = abrirModal({
    clase: 'modal-curso',
    etiqueta: existente ? 'Editar ramo' : 'Agregar ramo',
    // Un toque fuera del modal (o un borde de la pantalla) nunca debe botar lo que se está editando.
    cerrarConFondo: false,
    alIntentarCerrar: () => {
      if (!hayCambiosCurso()) return true;
      return confirmar({
        titulo: existente ? '¿Descartar los cambios?' : '¿Descartar el ramo nuevo?',
        mensaje: existente
          ? 'Lo que cambiaste en este ramo no se guardó.'
          : 'El ramo que estabas agregando no se guardó.',
        textoOk: 'Sí, descartar',
        textoCancelar: 'Seguir editando',
        peligro: true,
      });
    },
    html: `
      <form class="form-curso" id="form-curso" novalidate>
        <header class="modal-cabecera">
          <div>
            <span class="eyebrow">${existente ? 'Editar ramo' : 'Nuevo ramo'}</span>
            <h2 class="modal-titulo">${existente ? 'Edita los datos del ramo' : 'Agrega un ramo a tu malla'}</h2>
          </div>
          <button type="button" class="btn-ico" data-cerrar aria-label="Cerrar">${icono('x', 18)}</button>
        </header>
        <div class="modal-cuerpo form-cuerpo">
          <div class="form-grid">
            <label class="campo campo-ancho">
              <span>Nombre del ramo *</span>
              <input type="text" name="nombre" value="${esc(existente?.nombre || '')}" placeholder="Ej: Cálculo II" maxlength="100" autocomplete="off" data-autofocus>
            </label>
            <label class="campo">
              <span>Código *</span>
              <input type="text" name="codigo" value="${esc(existente?.codigo || '')}" placeholder="Ej: MAT201" maxlength="14" autocomplete="off" class="input-codigo">
            </label>
            <label class="campo">
              <span>Créditos *</span>
              <input type="number" name="creditos" value="${existente?.creditos ?? 4}" min="0" max="30" step="1" inputmode="numeric">
            </label>
            <label class="campo">
              <span>Semestre *</span>
              <input type="number" name="semestre" value="${semDefault}" min="1" max="30" step="1" inputmode="numeric">
            </label>
            <label class="campo">
              <span>Créditos mínimos aprobados <em>(opcional)</em></span>
              <input type="number" name="creditosMin" value="${existente?.creditosMin ?? 0}" min="0" max="400" step="1" inputmode="numeric">
            </label>
          </div>

          <fieldset class="campo-estado">
            <legend>Estado</legend>
            <div class="estado-opciones">
              ${ESTADOS.map((es) => `
                <label class="estado-opcion estado-opcion-${es}">
                  <input type="radio" name="estado" value="${es}" ${estadoInicial === es ? 'checked' : ''}>
                  <span class="estado-dot"></span>
                  <span class="estado-texto"><strong>${ETIQUETA_ESTADO[es]}</strong><small>${INFO_ESTADO[es]}</small></span>
                </label>`).join('')}
            </div>
          </fieldset>

          <div class="campo campo-prereqs">
            <span class="campo-titulo">Prerrequisitos <em>(opcional)</em></span>
            <p class="campo-ayuda">Marca los ramos que debes tener aprobados antes de poder tomar este. En la lista aparecen ordenados por semestre y el buscador te ayuda si son muchos.</p>
            <div class="prereq-chips" id="prereq-chips"></div>
            <div class="prereq-buscador">
              ${icono('buscar', 15)}
              <input type="search" id="prereq-buscar" placeholder="Filtrar ramos por nombre o código…" autocomplete="off" aria-label="Filtrar ramos para agregar como prerrequisito">
            </div>
            <div class="prereq-lista" id="prereq-lista" role="listbox" aria-multiselectable="true"></div>
            <small class="campo-ayuda-2">Los prerrequisitos que no estén en tu malla se muestran en amarillo para que los revises.</small>
          </div>

          <p class="form-error" id="curso-error" role="alert" hidden></p>
        </div>
        <footer class="modal-pie modal-pie-entre">
          <div>${existente ? `<button type="button" class="btn btn-peligro-suave" id="btn-eliminar-curso">${icono('basura', 15)} Eliminar ramo</button>` : ''}</div>
          <div class="modal-pie-der">
            <button type="button" class="btn btn-fantasma" data-cerrar>Cancelar</button>
            <button type="submit" class="btn btn-primario">${icono('check', 16)} ${existente ? 'Guardar cambios' : 'Agregar ramo'}</button>
          </div>
        </footer>
      </form>`,
  });

  const modal = entrada.modal;
  const form = modal.querySelector('#form-curso');
  const errorEl = modal.querySelector('#curso-error');
  const chipsEl = modal.querySelector('#prereq-chips');
  const listaEl = modal.querySelector('#prereq-lista');
  const buscarEl = modal.querySelector('#prereq-buscar');

  function instantaneaCurso() {
    return JSON.stringify([
      form.nombre.value,
      form.codigo.value,
      form.creditos.value,
      form.semestre.value,
      form.creditosMin.value,
      form.estado.value,
      seleccionados.map(normCodigo).sort(),
    ]);
  }
  const instantaneaInicialCurso = instantaneaCurso();
  function hayCambiosCurso() {
    return instantaneaCurso() !== instantaneaInicialCurso;
  }

  const normalizarBusqueda = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function pintarChips() {
    if (!seleccionados.length) {
      chipsEl.innerHTML = `<span class="prereq-vacio">Sin prerrequisitos: podrás tomarlo cuando cumplas los créditos mínimos (si pide alguno).</span>`;
      return;
    }
    chipsEl.innerHTML = seleccionados.map((cod) => {
      const c = buscaCursoPorCodigo(opciones, cod);
      const texto = c ? `${c.codigo} · ${c.nombre}` : `${cod} · no está en tu malla`;
      return `<button type="button" class="chip-prereq ${c ? '' : 'chip-prereq-aviso'}" data-quitar-prereq="${esc(cod)}" title="Quitar prerrequisito">${esc(texto)} ${icono('x', 12)}</button>`;
    }).join('');
  }

  function pintarLista() {
    const q = normalizarBusqueda(filtroPrereq.trim());
    const filtrados = opciones.filter((c) => !q || normalizarBusqueda(`${c.codigo} ${c.nombre}`).includes(q));
    if (!opciones.length) {
      listaEl.innerHTML = `<div class="prereq-sin">Tu malla solo tiene este ramo, así que no hay otros para marcar como prerrequisito.</div>`;
      return;
    }
    if (!filtrados.length) {
      listaEl.innerHTML = `<div class="prereq-sin">No encontré ramos que coincidan con «${esc(filtroPrereq)}».</div>`;
      return;
    }
    const marcados = new Set(seleccionados.map(normCodigo));
    listaEl.innerHTML = filtrados.map((c) => {
      const activo = marcados.has(normCodigo(c.codigo));
      return `
        <button type="button" class="prereq-item ${activo ? 'activo' : ''}" role="option" aria-selected="${activo}" data-toggle-prereq="${esc(c.codigo)}">
          <span class="prereq-check">${activo ? icono('check', 13) : ''}</span>
          <span class="code-chip">${esc(c.codigo)}</span>
          <span class="prereq-nombre">${esc(c.nombre)}</span>
          <span class="prereq-sem">Sem ${c.semestre}${c.estado === 'aprobado' ? ' · aprobado' : ''}</span>
        </button>`;
    }).join('');
  }

  function alternarPrereq(codigo) {
    const k = normCodigo(codigo);
    const i = seleccionados.findIndex((p) => normCodigo(p) === k);
    if (i >= 0) seleccionados.splice(i, 1);
    else {
      const c = buscaCursoPorCodigo(opciones, codigo);
      seleccionados.push(c ? c.codigo : codigo);
    }
    pintarChips();
    pintarLista();
  }

  pintarChips();
  pintarLista();

  buscarEl.addEventListener('input', () => {
    filtroPrereq = buscarEl.value;
    pintarLista();
  });

  modal.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-cerrar]')) { intentarCerrarModal(entrada); return; }
    const quitar = ev.target.closest('[data-quitar-prereq]');
    if (quitar) { alternarPrereq(quitar.dataset.quitarPrereq); return; }
    const toggle = ev.target.closest('[data-toggle-prereq]');
    if (toggle) { alternarPrereq(toggle.dataset.togglePrereq); return; }
    if (ev.target.closest('#btn-eliminar-curso')) { eliminar(); }
  });

  function mostrarError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    errorEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function eliminar() {
    const ok = await confirmar({
      titulo: 'Eliminar ramo',
      mensaje: `¿Eliminar «${existente.codigo} · ${existente.nombre}»? También lo quitaremos de los prerrequisitos de otros ramos.`,
      textoOk: 'Sí, eliminar',
      peligro: true,
    });
    if (!ok) return;
    const i = estado.cursos.findIndex((c) => c.id === existente.id);
    if (i >= 0) estado.cursos.splice(i, 1);
    const k = normCodigo(existente.codigo);
    for (const c of estado.cursos) {
      c.prereqs = (c.prereqs || []).filter((p) => normCodigo(p) !== k);
    }
    estado.seleccion = (estado.seleccion || []).filter((id) => id !== existente.id);
    app.guardar();
    cerrarModal(entrada);
    app.render();
    toast(`Eliminaste «${existente.nombre}».`, 'info');
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const nombre = String(fd.get('nombre') || '').trim().replace(/\s+/g, ' ');
    const codigo = String(fd.get('codigo') || '').trim().toUpperCase().replace(/\s+/g, '');
    const creditos = Number(fd.get('creditos'));
    const semestre = Number(fd.get('semestre'));
    const creditosMin = Number(fd.get('creditosMin') || 0);
    const estadoNuevo = String(fd.get('estado') || 'pendiente');

    if (!nombre) { mostrarError('Ponle un nombre al ramo.'); form.nombre.focus(); return; }
    if (!codigo) { mostrarError('El ramo necesita un código (por ejemplo, MAT201).'); form.codigo.focus(); return; }
    if (!/^[A-Z0-9][A-Z0-9.\-]{1,13}$/.test(codigo)) {
      mostrarError('El código debe tener entre 2 y 14 caracteres: letras, números, guion o punto (sin espacios).');
      form.codigo.focus();
      return;
    }
    const duplicado = estado.cursos.find((c) => c.id !== existente?.id && normCodigo(c.codigo) === normCodigo(codigo));
    if (duplicado) {
      mostrarError(`Ya tienes un ramo con el código ${duplicado.codigo} («${duplicado.nombre}»). Usa otro código.`);
      form.codigo.focus();
      return;
    }
    if (!Number.isFinite(creditos) || !Number.isInteger(creditos) || creditos < 0 || creditos > 30) {
      mostrarError('Los créditos deben ser un número entero entre 0 y 30.');
      form.creditos.focus();
      return;
    }
    if (!Number.isFinite(semestre) || !Number.isInteger(semestre) || semestre < 1 || semestre > 30) {
      mostrarError('El semestre debe ser un número entero entre 1 y 30.');
      form.semestre.focus();
      return;
    }
    if (!Number.isFinite(creditosMin) || !Number.isInteger(creditosMin) || creditosMin < 0 || creditosMin > 400) {
      mostrarError('Los créditos mínimos deben ser un número entero entre 0 y 400.');
      form.creditosMin.focus();
      return;
    }
    const prereqs = seleccionados.filter((p) => normCodigo(p) !== normCodigo(codigo));
    const virtual = { id: existente?.id || '__nuevo__', codigo, prereqs };
    if (creaCiclo(estado.cursos, virtual, prereqs)) {
      mostrarError('Ese prerrequisito crea un círculo vicioso: el ramo se requeriría a sí mismo (directa o indirectamente). Quita uno de los prerrequisitos.');
      return;
    }

    if (existente) {
      const codViejo = normCodigo(existente.codigo);
      const codNuevo = normCodigo(codigo);
      if (codViejo !== codNuevo) {
        for (const c of estado.cursos) {
          if (c.id === existente.id) continue;
          c.prereqs = (c.prereqs || []).map((p) => (normCodigo(p) === codViejo ? codigo : p));
        }
      }
      Object.assign(existente, normalizarCurso({ id: existente.id, codigo, nombre, creditos, semestre, prereqs, creditosMin, estado: estadoNuevo }));
      if (estadoNuevo !== 'pendiente' && estadoNuevo !== 'reprobado') {
        estado.seleccion = (estado.seleccion || []).filter((id) => id !== existente.id);
      }
      app.guardar();
      cerrarModal(entrada);
      app.render();
      toast(`Actualizaste «${nombre}».`, 'exito');
    } else {
      const nuevo = normalizarCurso({ id: nuevoId(), codigo, nombre, creditos, semestre, prereqs, creditosMin, estado: estadoNuevo });
      estado.cursos.push(nuevo);
      app.guardar();
      cerrarModal(entrada);
      app.render();
      toast(`Agregaste «${nombre}» al semestre ${semestre}.`, 'exito');
    }
  });
}

// ---------- Visor del documento original ----------

export async function abrirVisorDocumento(app) {
  const doc = await cargarDocumento();
  if (!doc || !doc.blob) {
    toast('No encontré el documento original guardado. Vuelve a subir tu malla si quieres conservarlo.', 'aviso');
    return;
  }
  const esPdfDoc = doc.tipo === 'application/pdf' || /\.pdf$/i.test(doc.nombre || '');
  let urlImagen = null;
  let pdfDoc = null;
  let pagina = 1;
  let totalPaginas = 1;
  let zoom = esPdfDoc ? 1 : 1;
  let renderToken = 0;

  const entrada = abrirModal({
    clase: 'modal-visor',
    etiqueta: 'Malla original',
    alCerrar: () => {
      if (urlImagen) URL.revokeObjectURL(urlImagen);
      if (pdfDoc && pdfDoc.destroy) { try { pdfDoc.destroy(); } catch { /* nada */ } }
    },
    html: `
      <header class="modal-cabecera visor-cabecera">
        <div>
          <span class="eyebrow">Documento original</span>
          <h2 class="modal-titulo">${esc(doc.nombre || 'Malla original')}</h2>
        </div>
        <div class="visor-controles">
          <button type="button" class="btn-ico" data-visor="menos" title="Alejar" aria-label="Alejar">${icono('zoom-out', 18)}</button>
          <span class="visor-zoom" id="visor-zoom">100%</span>
          <button type="button" class="btn-ico" data-visor="mas" title="Acercar" aria-label="Acercar">${icono('zoom-in', 18)}</button>
          <button type="button" class="btn-ico" data-cerrar title="Cerrar" aria-label="Cerrar">${icono('x', 18)}</button>
        </div>
      </header>
      <div class="visor-barra" id="visor-barra" hidden>
        <button type="button" class="btn btn-fantasma btn-chico" data-visor="anterior">${icono('flecha-izq', 15)} Anterior</button>
        <span id="visor-pagina">Página 1 de 1</span>
        <button type="button" class="btn btn-fantasma btn-chico" data-visor="siguiente">Siguiente ${icono('flecha-der', 15)}</button>
      </div>
      <div class="visor-contenido" id="visor-contenido"><div class="visor-cargando">Cargando documento…</div></div>`,
  });

  const modal = entrada.modal;
  const contenido = modal.querySelector('#visor-contenido');
  const zoomEl = modal.querySelector('#visor-zoom');
  const barraEl = modal.querySelector('#visor-barra');
  const paginaEl = modal.querySelector('#visor-pagina');

  async function pintar() {
    zoomEl.textContent = `${Math.round(zoom * 100)}%`;
    if (!esPdfDoc) {
      contenido.innerHTML = `<div class="visor-pagina"><img class="visor-img" src="${urlImagen}" alt="Malla curricular original" style="width:${Math.round(zoom * 100)}%"></div>`;
      return;
    }
    if (!pdfDoc) return;
    const token = ++renderToken;
    barraEl.hidden = totalPaginas <= 1;
    paginaEl.textContent = `Página ${pagina} de ${totalPaginas}`;
    contenido.innerHTML = `<div class="visor-pagina"><canvas id="visor-canvas" aria-label="Página ${pagina} de la malla"></canvas></div>`;
    const canvas = contenido.querySelector('#visor-canvas');
    try {
      await renderizarPaginaPdf(pdfDoc, pagina, canvas, 1.15 * zoom);
      if (token !== renderToken) return;
    } catch (error) {
      console.warn(error);
      if (token === renderToken) contenido.innerHTML = `<div class="visor-cargando">No pude mostrar esta página del PDF.</div>`;
    }
  }

  modal.addEventListener('click', async (ev) => {
    if (ev.target.closest('[data-cerrar]')) { cerrarModal(entrada); return; }
    const btn = ev.target.closest('[data-visor]');
    if (!btn) return;
    const accion = btn.dataset.visor;
    if (accion === 'mas') zoom = Math.min(3, Math.round((zoom + 0.2) * 100) / 100);
    else if (accion === 'menos') zoom = Math.max(0.5, Math.round((zoom - 0.2) * 100) / 100);
    else if (accion === 'anterior') pagina = Math.max(1, pagina - 1);
    else if (accion === 'siguiente') pagina = Math.min(totalPaginas, pagina + 1);
    await pintar();
  });

  contenido.addEventListener('wheel', (ev) => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    zoom = ev.deltaY < 0 ? Math.min(3, zoom + 0.1) : Math.max(0.5, zoom - 0.1);
    pintar();
  }, { passive: false });

  try {
    if (esPdfDoc) {
      pdfDoc = await abrirPdf(new Uint8Array(await doc.blob.arrayBuffer()));
      totalPaginas = pdfDoc.numPages;
    } else {
      urlImagen = URL.createObjectURL(doc.blob);
    }
    await pintar();
  } catch (error) {
    console.warn(error);
    contenido.innerHTML = `<div class="visor-cargando">No pude abrir el documento guardado.</div>`;
  }
}

// ---------- Importador: analizar archivo y revisar resultados ----------

const RE_CODIGO = /^[A-Z0-9][A-Z0-9.\-]{1,13}$/;

function nombreBonitoArchivo(nombre) {
  return String(nombre || '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsearPrereqsTexto(texto) {
  const vistos = new Set();
  const salida = [];
  for (const parte of String(texto || '').split(/[\s,;/|]+/)) {
    const cod = parte.trim().toUpperCase();
    if (!cod) continue;
    const k = normCodigo(cod);
    if (vistos.has(k)) continue;
    vistos.add(k);
    salida.push(cod);
  }
  return salida;
}

function descripcionLayout(layout) {
  switch (layout) {
    case 'tabla': return 'Los leí de una tabla con columnas.';
    case 'columnas': return 'Los ordené por columnas de semestre.';
    case 'lista': return 'Los leí de una lista con encabezados de semestre.';
    case 'sin-codigos': return 'No encontré códigos claros: te generé códigos provisionales para que los revises.';
    default: return '';
  }
}

/**
 * Pide un archivo, lo analiza con barra de progreso y abre el asistente de revisión.
 */
export async function procesarArchivo(app, archivo) {
  if (!archivo) return;
  const modalProgreso = abrirModal({
    clase: 'modal-chico modal-progreso',
    etiqueta: 'Analizando tu malla',
    cerrarConFondo: false,
    html: `
      <div class="modal-cuerpo progreso-cuerpo">
        <div class="progreso-anim" aria-hidden="true">
          <span class="progreso-doc">${icono('documento', 30)}</span>
          <span class="progreso-rayo">${icono('rayo', 22)}</span>
        </div>
        <h3 class="modal-titulo" id="prog-titulo">Abriendo tu archivo…</h3>
        <p class="modal-texto" id="prog-mensaje">${esc(archivo.name || 'archivo')}</p>
        <div class="progreso-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span id="prog-fill" style="width:4%"></span></div>
        <small class="progreso-nota">Todo pasa en tu computador: tu malla no se sube a ningún servidor.</small>
        <button type="button" class="btn btn-fantasma btn-chico" id="prog-cancelar">Cancelar</button>
      </div>`,
  });
  const modalP = modalProgreso.modal;
  const msgEl = modalP.querySelector('#prog-mensaje');
  const fillEl = modalP.querySelector('#prog-fill');
  const barraEl = modalP.querySelector('.progreso-barra');
  modalP.querySelector('#prog-cancelar').addEventListener('click', () => cerrarModal(modalProgreso));

  const pintarProgreso = ({ mensaje, porcentaje }) => {
    if (modalProgreso.cerrada) return;
    if (mensaje) msgEl.textContent = mensaje;
    const pct = Math.round(Math.max(4, Math.min(100, (Number(porcentaje) || 0) * 100)));
    fillEl.style.width = `${pct}%`;
    barraEl.setAttribute('aria-valuenow', String(pct));
  };

  let resultado;
  try {
    resultado = await analizarArchivo(archivo, { onProgreso: pintarProgreso });
  } catch (error) {
    console.error(error);
    if (modalProgreso.cerrada) return;
    modalP.innerHTML = `
      <div class="modal-cuerpo progreso-cuerpo">
        <div class="confirm-ico peligro">${icono('alerta', 24)}</div>
        <h3 class="modal-titulo">No pude leer tu malla</h3>
        <p class="modal-texto">${esc(error?.message || 'Algo salió mal al procesar el archivo.')}</p>
        <div class="progreso-acciones">
          <button type="button" class="btn btn-primario" id="err-reintentar">${icono('subir', 16)} Probar con otro archivo</button>
          <button type="button" class="btn btn-secundario" id="err-manual">${icono('mas', 16)} Crear malla a mano</button>
          <button type="button" class="btn btn-fantasma" id="err-cerrar">Cerrar</button>
        </div>
      </div>`;
    modalP.querySelector('#err-reintentar').addEventListener('click', () => { cerrarModal(modalProgreso); app.elegirArchivo(); });
    modalP.querySelector('#err-manual').addEventListener('click', () => {
      cerrarModal(modalProgreso);
      if (!app.estado) { app.crearVacia(); }
      app.irA('malla');
    });
    modalP.querySelector('#err-cerrar').addEventListener('click', () => cerrarModal(modalProgreso));
    return;
  }
  cerrarModal(modalProgreso);
  abrirRevisionImportacion(app, archivo, resultado);
}

function abrirRevisionImportacion(app, archivo, resultado) {
  const estadoPrevio = app.estado;
  const hayPrevios = Boolean(estadoPrevio && estadoPrevio.cursos.length > 0 && !estadoPrevio.meta.esDemo);
  const detectados = Array.isArray(resultado.cursos) ? resultado.cursos : [];
  const avisos = Array.isArray(resultado.avisos) ? resultado.avisos : [];

  const filas = detectados.map((c) => ({
    incluir: true,
    semestre: Math.max(1, Math.round(Number(c.semestre) || 1)),
    codigo: normCodigo(c.codigo),
    nombre: String(c.nombre || '').trim(),
    creditos: Math.max(0, Math.round(Number(c.creditos) || 0)),
    prereqsTexto: (c.prereqs || []).map(normCodigo).join(', '),
    estado: ESTADOS.includes(c.estado) ? c.estado : 'pendiente',
    flags: {
      creditos: Boolean(c.creditosDetectados),
      semestre: Boolean(c.semestreDetectado),
      nombre: Boolean(c.nombreDetectado),
      codigoAuto: Boolean(c.codigoAutogenerado),
    },
  }));

  const maxSem = Math.max(10, ...filas.map((f) => f.semestre), ...(estadoPrevio?.cursos || []).map((c) => Number(c.semestre) || 1));
  const carreraPrevia = estadoPrevio && !estadoPrevio.meta.esDemo && estadoPrevio.meta.carrera && estadoPrevio.meta.carrera !== 'Mi malla curricular'
    ? estadoPrevio.meta.carrera : '';
  const institucionPrevia = estadoPrevio && !estadoPrevio.meta.esDemo ? (estadoPrevio.meta.institucion || '') : '';
  const nombreSugerido = String(resultado.carrera || '').trim() || nombreBonitoArchivo(archivo.name);
  const metodoTxt = resultado.metodo === 'ocr' ? 'Lectura óptica (OCR)' : resultado.metodo === 'mixto' ? 'PDF con OCR en algunas páginas' : 'Texto del PDF';

  let modo = 'reemplazar';
  let errorMsg = '';
  let instantaneaInicial = null;

  function instantaneaImport() {
    sincronizarDesdeDOM();
    return JSON.stringify({
      carrera: carreraEl.value,
      institucion: modal.querySelector('#imp-institucion').value,
      modo,
      filas,
    });
  }

  function hayCambiosImport() {
    if (instantaneaInicial === null) return false;
    return instantaneaImport() !== instantaneaInicial;
  }

  const entrada = abrirModal({
    clase: 'modal-import',
    etiqueta: 'Revisar malla importada',
    // Tocar el fondo (o el borde de la pantalla) jamás descarta la importación.
    cerrarConFondo: false,
    alIntentarCerrar: () => {
      if (!hayCambiosImport()) return true;
      return confirmar({
        titulo: '¿Descartar la importación?',
        mensaje: `Se perderán los ${plural(filas.filter((f) => f.incluir).length, 'ramo', 'ramos')} que ibas a importar y cualquier cambio que hayas hecho en la lista. Tu malla actual queda igual.`,
        textoOk: 'Sí, descartar',
        textoCancelar: 'Seguir revisando',
        peligro: true,
      });
    },
    html: `
      <header class="modal-cabecera">
        <div>
          <span class="eyebrow">${icono('documento', 13)} Revisa antes de guardar</span>
          <h2 class="modal-titulo">Encontré ${plural(filas.length, 'ramo', 'ramos')} en tu malla</h2>
          <p class="modal-sub">${esc(descripcionLayout(resultado.layout))}${resultado.layout !== 'sin-codigos' ? ` Método: ${esc(metodoTxt)}.` : ''} Revisa que nombres, códigos, créditos y prerrequisitos estén bien; puedes corregir cualquier celda acá mismo.</p>
        </div>
        <button type="button" class="btn-ico" data-cerrar aria-label="Cerrar">${icono('x', 18)}</button>
      </header>

      ${avisos.length ? `<div class="import-avisos">${avisos.map((a) => `<div class="import-aviso">${icono('info', 15)}<span>${esc(a)}</span></div>`).join('')}</div>` : ''}

      <div class="import-datos">
        <label class="campo">
          <span>Nombre de la carrera</span>
          <input type="text" id="imp-carrera" value="${esc(carreraPrevia || nombreSugerido)}" placeholder="Ej: Ingeniería Civil Informática" maxlength="90">
        </label>
        <label class="campo">
          <span>Universidad o institución <em>(opcional)</em></span>
          <input type="text" id="imp-institucion" value="${esc(institucionPrevia)}" placeholder="Ej: Universidad de Chile" maxlength="90">
        </label>
        <div class="import-resumen">
          <div><strong id="imp-conteo">${filas.length}</strong><span>marcados para importar</span></div>
          <div><strong id="imp-creditos">0</strong><span>créditos en total</span></div>
          <div><strong id="imp-semestres">0</strong><span>semestres</span></div>
        </div>
      </div>

      <div class="import-tabla-scroll">
        <div class="import-tabla" id="imp-tabla">
          <div class="import-fila import-cabecera" aria-hidden="true">
            <span></span><span>Sem.</span><span>Código</span><span>Nombre del ramo</span><span>Créd.</span><span>Prerrequisitos</span><span>Estado</span><span></span>
          </div>
          <div id="imp-filas"></div>
        </div>
      </div>
      <div class="import-add-fila">
        <button type="button" class="btn btn-fantasma btn-chico" id="imp-add">${icono('mas', 15)} Agregar otro ramo</button>
        <span class="nota-pie">Prerrequisitos separados por coma, por ejemplo: <code>MAT101, FIS101</code></span>
      </div>

      ${hayPrevios ? `
      <div class="import-modo">
        <span class="campo-titulo">¿Qué hago con los ${plural(estadoPrevio.cursos.length, 'ramo', 'ramos')} que ya tienes?</span>
        <label class="modo-opcion"><input type="radio" name="imp-modo" value="reemplazar" checked><span><strong>Reemplazar mi malla actual</strong><small>Se cambian tus ramos y estados por lo que importes ahora. Tus ajustes se mantienen.</small></span></label>
        <label class="modo-opcion"><input type="radio" name="imp-modo" value="agregar"><span><strong>Agregar a mi malla actual</strong><small>Suma estos ramos a los que ya tienes. Si un código se repite, se omite el nuevo.</small></span></label>
      </div>` : ''}

      <p class="form-error import-error" id="imp-error" role="alert" hidden></p>

      <footer class="modal-pie modal-pie-entre">
        <span class="nota-pie">${icono('candado', 14)} El archivo original también se guarda solo en este navegador.</span>
        <div class="modal-pie-der">
          <button type="button" class="btn btn-fantasma" data-cerrar>Cancelar</button>
          <button type="button" class="btn btn-primario" id="imp-guardar">${icono('check', 16)} Usar estos ramos</button>
        </div>
      </footer>`,
    alCerrar: () => {},
  });

  const modal = entrada.modal;
  const filasEl = modal.querySelector('#imp-filas');
  const errorEl = modal.querySelector('#imp-error');
  const conteoEl = modal.querySelector('#imp-conteo');
  const creditosEl = modal.querySelector('#imp-creditos');
  const semestresEl = modal.querySelector('#imp-semestres');
  const carreraEl = modal.querySelector('#imp-carrera');

  function actualizarResumen() {
    const incluidas = filas.filter((f) => f.incluir);
    const cr = incluidas.reduce((s, f) => s + (Number(f.creditos) || 0), 0);
    const sems = new Set(incluidas.map((f) => Number(f.semestre) || 1));
    conteoEl.textContent = String(incluidas.length);
    creditosEl.textContent = fmt(cr);
    semestresEl.textContent = String(sems.size);
  }

  function etiquetasFila(f) {
    const tags = [];
    if (!f.flags.creditos) tags.push('<span class="tag tag-revisar" title="No detecté créditos: te puse 4 por defecto">Créditos por revisar</span>');
    if (!f.flags.semestre) tags.push('<span class="tag tag-revisar" title="No detecté el semestre: te puse 1 por defecto">Semestre por revisar</span>');
    if (f.flags.codigoAuto) tags.push('<span class="tag tag-revisar" title="Generé este código porque no encontré uno en tu malla">Código generado</span>');
    if (!f.flags.nombre) tags.push('<span class="tag tag-revisar" title="No encontré un nombre claro para este ramo">Nombre por revisar</span>');
    return tags.join('');
  }

  function filaHTML(f, i) {
    const opcionesEstado = ESTADOS.map((es) => `<option value="${es}" ${f.estado === es ? 'selected' : ''}>${ETIQUETA_ESTADO[es]}</option>`).join('');
    const numero = String(i + 1).padStart(2, '0');
    return `
      <div class="import-fila ${f.incluir ? '' : 'fila-excluida'}" data-fila="${i}">
        <label class="imp-check" title="Incluir este ramo">
          <input type="checkbox" data-campo="incluir" ${f.incluir ? 'checked' : ''} aria-label="Incluir ${esc(f.nombre || 'ramo ' + numero)}">
          <span class="imp-num">${numero}</span>
        </label>
        <input type="number" data-campo="semestre" value="${f.semestre}" min="1" max="${maxSem}" step="1" inputmode="numeric" aria-label="Semestre del ramo ${numero}">
        <input type="text" data-campo="codigo" value="${esc(f.codigo)}" maxlength="14" autocomplete="off" spellcheck="false" class="input-codigo" aria-label="Código del ramo ${numero}">
        <div class="imp-nombre-wrap">
          <input type="text" data-campo="nombre" value="${esc(f.nombre)}" maxlength="100" autocomplete="off" aria-label="Nombre del ramo ${numero}">
          <div class="imp-tags">${etiquetasFila(f)}</div>
        </div>
        <input type="number" data-campo="creditos" value="${f.creditos}" min="0" max="30" step="1" inputmode="numeric" aria-label="Créditos del ramo ${numero}">
        <input type="text" data-campo="prereqs" value="${esc(f.prereqsTexto)}" maxlength="120" autocomplete="off" spellcheck="false" placeholder="Ninguno" aria-label="Prerrequisitos del ramo ${numero}">
        <select data-campo="estado" aria-label="Estado del ramo ${numero}">${opcionesEstado}</select>
        <button type="button" class="btn-ico btn-ico-chico" data-quitar-fila="${i}" title="Quitar de la lista" aria-label="Quitar ramo ${numero}">${icono('basura', 15)}</button>
      </div>`;
  }

  function pintarFilas() {
    if (!filas.length) {
      filasEl.innerHTML = `<div class="import-vacia">No quedan ramos en la lista. Usa «Agregar otro ramo» o cancela y crea tu malla a mano.</div>`;
    } else {
      filasEl.innerHTML = filas.map(filaHTML).join('');
    }
    actualizarResumen();
  }

  function sincronizarDesdeDOM() {
    for (const filaEl of filasEl.querySelectorAll('[data-fila]')) {
      const i = Number(filaEl.dataset.fila);
      const f = filas[i];
      if (!f) continue;
      for (const input of filaEl.querySelectorAll('[data-campo]')) {
        const campo = input.dataset.campo;
        if (campo === 'incluir') f.incluir = input.checked;
        else if (campo === 'semestre' || campo === 'creditos') f[campo] = input.value === '' ? 0 : Number(input.value);
        else if (campo === 'codigo') f.codigo = input.value;
        else f[campo === 'prereqs' ? 'prereqsTexto' : campo] = input.value;
      }
    }
  }

  filasEl.addEventListener('input', (ev) => {
    const filaEl = ev.target.closest('[data-fila]');
    if (!filaEl) return;
    const f = filas[Number(filaEl.dataset.fila)];
    if (!f) return;
    const campo = ev.target.dataset.campo;
    if (campo === 'incluir') {
      f.incluir = ev.target.checked;
      filaEl.classList.toggle('fila-excluida', !f.incluir);
    } else if (campo === 'creditos' || campo === 'semestre') {
      f[campo] = Number(ev.target.value) || 0;
    } else if (campo === 'codigo') {
      f.codigo = ev.target.value;
    } else if (campo === 'prereqs') {
      f.prereqsTexto = ev.target.value;
    } else if (campo === 'nombre') {
      f.nombre = ev.target.value;
    } else if (campo === 'estado') {
      f.estado = ev.target.value;
    }
    actualizarResumen();
  });

  filasEl.addEventListener('change', (ev) => {
    if (ev.target.dataset.campo === 'estado') {
      const filaEl = ev.target.closest('[data-fila]');
      const f = filas[Number(filaEl?.dataset.fila)];
      if (f) f.estado = ev.target.value;
    }
  });

  filasEl.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-quitar-fila]');
    if (!btn) return;
    sincronizarDesdeDOM();
    filas.splice(Number(btn.dataset.quitarFila), 1);
    pintarFilas();
  });

  modal.querySelector('#imp-add').addEventListener('click', () => {
    sincronizarDesdeDOM();
    const ultima = filas[filas.length - 1];
    const semNuevo = ultima ? Number(ultima.semestre) || 1 : 1;
    filas.push({
      incluir: true,
      semestre: Math.min(30, Math.max(1, semNuevo)),
      codigo: '',
      nombre: '',
      creditos: 4,
      prereqsTexto: '',
      estado: 'pendiente',
      flags: { creditos: true, semestre: true, nombre: true, codigoAuto: false },
    });
    pintarFilas();
    const ultimaFila = filasEl.querySelector(`[data-fila="${filas.length - 1}"] input[data-campo="nombre"]`);
    if (ultimaFila) ultimaFila.focus();
  });

  modal.addEventListener('change', (ev) => {
    if (ev.target.name === 'imp-modo') modo = ev.target.value;
  });

  modal.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-cerrar]')) intentarCerrarModal(entrada);
  });

  function mostrarError(msg) {
    errorMsg = msg;
    errorEl.textContent = msg;
    errorEl.hidden = false;
    errorEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function guardar() {
    sincronizarDesdeDOM();
    const problemas = [];
    const vistos = new Map();
    const nuevos = [];
    filas.forEach((f, i) => {
      if (!f.incluir) return;
      const n = i + 1;
      const codigo = normCodigo(f.codigo);
      const nombre = String(f.nombre || '').trim().replace(/\s+/g, ' ');
      const creditos = Number(f.creditos);
      const semestre = Number(f.semestre);
      if (!nombre) { problemas.push(`Fila ${n}: falta el nombre del ramo.`); return; }
      if (!codigo || !RE_CODIGO.test(codigo)) { problemas.push(`Fila ${n}: el código «${codigo || '(vacío)'}» no es válido (2 a 14 caracteres: letras, números, guion o punto).`); return; }
      if (!Number.isInteger(creditos) || creditos < 0 || creditos > 30) { problemas.push(`Fila ${n} (${codigo}): los créditos deben ser un entero entre 0 y 30.`); return; }
      if (!Number.isInteger(semestre) || semestre < 1 || semestre > 30) { problemas.push(`Fila ${n} (${codigo}): el semestre debe ser un entero entre 1 y 30.`); return; }
      if (vistos.has(codigo)) { problemas.push(`Fila ${n}: el código ${codigo} está repetido (también en la fila ${vistos.get(codigo)}). Cambia uno o desmarca la fila.`); return; }
      vistos.set(codigo, n);
      nuevos.push({
        codigo,
        nombre,
        creditos,
        semestre,
        prereqs: parsearPrereqsTexto(f.prereqsTexto).filter((p) => normCodigo(p) !== codigo),
        creditosMin: 0,
        estado: ESTADOS.includes(f.estado) ? f.estado : 'pendiente',
      });
    });
    if (problemas.length) { mostrarError(problemas[0]); return; }
    if (!nuevos.length) { mostrarError('Marca al menos un ramo para importar, o cancela y crea tu malla a mano.'); return; }

    let cursos;
    if (modo === 'agregar' && hayPrevios) {
      const existentes = new Set(estadoPrevio.cursos.map((c) => normCodigo(c.codigo)));
      cursos = [...estadoPrevio.cursos];
      let repetidos = 0;
      for (const c of nuevos) {
        const k = normCodigo(c.codigo);
        if (existentes.has(k)) { repetidos += 1; continue; }
        existentes.add(k);
        cursos.push(normalizarCurso(c));
      }
      if (repetidos) toast(`Omití ${plural(repetidos, 'ramo repetido', 'ramos repetidos')} que ya estaban en tu malla.`, 'aviso');
    } else {
      cursos = nuevos.map((c) => normalizarCurso(c));
    }

    const carreraTxt = String(carreraEl.value || '').trim() || nombreSugerido || 'Mi malla curricular';
    const institucionTxt = String(modal.querySelector('#imp-institucion').value || '').trim();
    const paginasDoc = Math.max(1, Number(resultado.documento?.paginas) || 1);
    const claseDoc = resultado.documento?.clase === 'pdf' ? 'pdf' : 'imagen';
    const tipoDoc = resultado.documento?.tipo || archivo.type || (claseDoc === 'pdf' ? 'application/pdf' : 'image/*');
    const docMeta = { nombre: archivo.name || 'Malla original', tipo: tipoDoc, paginas: paginasDoc, clase: claseDoc };

    const base = modo === 'agregar' && hayPrevios ? estadoPrevio : null;
    const nuevoEstado = {
      version: 1,
      meta: {
        carrera: carreraTxt,
        institucion: institucionTxt,
        creado: base?.meta?.creado || new Date().toISOString(),
        editado: new Date().toISOString(),
        esDemo: false,
        documento: docMeta,
      },
      ajustes: {
        topeCreditos: base?.ajustes?.topeCreditos ?? 24,
        semestreActual: base?.ajustes?.semestreActual ?? 'auto',
      },
      cursos,
      seleccion: base ? (base.seleccion || []) : [],
    };
    // Re-normaliza para garantizar forma consistente e ids únicos.
    const estadoFinal = normalizarEstado(nuevoEstado);

    const boton = modal.querySelector('#imp-guardar');
    boton.disabled = true;
    boton.innerHTML = `${icono('reloj', 16)} Guardando…`;

    const guardadoDoc = await guardarDocumento({
      nombre: docMeta.nombre,
      tipo: docMeta.tipo,
      paginas: docMeta.paginas,
      clase: docMeta.clase,
      blob: archivo,
      guardado: new Date().toISOString(),
    });

    app.estado = estadoFinal;
    if (app.ui) {
      app.ui.filtroMalla = { busqueda: '', estado: 'todos' };
      delete app.ui.maxSem;
    }
    app.guardar();
    cerrarModal(entrada);
    app.irA('malla');
    if (guardadoDoc) toast(`¡Listo! Importé ${plural(estadoFinal.cursos.length, 'ramo', 'ramos')} a tu malla. Ahora marca los que ya aprobaste.`, 'exito', 6000);
    else toast(`Importé ${plural(estadoFinal.cursos.length, 'ramo', 'ramos')}, pero no pude guardar el documento original (puede ser muy pesado).`, 'aviso', 6000);
  }

  modal.querySelector('#imp-guardar').addEventListener('click', guardar);

  pintarFilas();
  instantaneaInicial = instantaneaImport();
  if (!esTactil()) {
    requestAnimationFrame(() => {
      try { carreraEl.focus({ preventScroll: true }); carreraEl.select(); } catch { /* nada */ }
    });
  }
}

