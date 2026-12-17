// Vistas principales: devuelven HTML a partir del estado de la malla.

import { icono, LOGO_SVG } from './iconos.js';
import { esc, fmt, plural, estadoVacioHTML } from './ui.js';
import {
  ESTADOS, ETIQUETA_ESTADO, creditosDe, minimoDe, normCodigo, prereqsDe,
  calcularMetricas, evaluarMalla, cursosDisponibles, cupoDisponible, seleccionValida,
  creditosSeleccion, simularSeleccion, simularRuta, hitosDeCreditos, motivoBloqueo,
  semestreActualEsAuto, prereqsDesconocidos, topeCreditos,
} from './logica.js';

export const VISTAS = [
  { id: 'resumen', nombre: 'Resumen', icono: 'resumen' },
  { id: 'malla', nombre: 'Mi malla', icono: 'malla' },
  { id: 'planificador', nombre: 'Planificador', icono: 'planificador' },
  { id: 'ruta', nombre: 'Mi ruta', icono: 'ruta' },
  { id: 'ajustes', nombre: 'Ajustes', icono: 'ajustes' },
];

// ---------- Helpers de marcado ----------

export function pillEstado(estado) {
  return `<span class="pill pill-${estado}">${ETIQUETA_ESTADO[estado] || estado}</span>`;
}

function barra(pct, clase = '') {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div class="barra ${clase}" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p}%"></span></div>`;
}

function codeChip(codigo, clase = '') {
  return `<span class="code-chip ${clase}">${esc(codigo)}</span>`;
}

function botonSeleccion(ev, selSet, cupoLibre) {
  const id = ev.curso.id;
  const cr = creditosDe(ev.curso);
  if (selSet.has(id)) {
    return `<button type="button" class="btn btn-chip btn-chip-activo" data-accion="basket-remove" data-id="${esc(id)}" title="Quitar de tu semestre">${icono('check', 14)} En tu semestre</button>`;
  }
  if (cr > cupoLibre) {
    return `<button type="button" class="btn btn-chip" disabled title="No cabe en tu cupo de créditos">No cabe</button>`;
  }
  return `<button type="button" class="btn btn-chip" data-accion="basket-add" data-id="${esc(id)}" title="Agregar a tu semestre">${icono('mas', 14)} Agregar</button>`;
}

function chipsContexto(ev) {
  const chips = [];
  if (ev.esAdelantable) chips.push(`<span class="tag tag-adelanto">Adelantable · sem. ${ev.curso.semestre}</span>`);
  if (ev.esAtrasado) chips.push(`<span class="tag tag-atraso">Atrasado · sem. ${ev.curso.semestre}</span>`);
  if (ev.creditosMin > 0) chips.push(`<span class="tag tag-credito">Pide ${ev.creditosMin} cr ✓</span>`);
  if (ev.influencia > 0) chips.push(`<span class="tag tag-desbloquea">Desbloquea ${plural(ev.influencia, 'ramo', 'ramos')}</span>`);
  return chips.join('');
}

// ---------- Onboarding ----------

export function vistaOnboarding() {
  return `
  <div class="onboarding">
    <header class="onboarding-top">
      <div class="marca">${LOGO_SVG}<div><strong>Malla al Tiro</strong><span>Tu ruta académica, sin enredos</span></div></div>
    </header>
    <section class="hero">
      <div class="hero-copy">
        <span class="eyebrow">${icono('rayo', 14)} Tu malla curricular, ordenada y al día</span>
        <h1>Sube tu malla.<br><span class="resaltado">Sabe qué puedes tomar.</span></h1>
        <p class="hero-texto">Marca los ramos que ya pasaste y la app calcula solita qué te falta, qué se desbloquea y qué conviene tomar o adelantar según tus prerrequisitos y créditos.</p>
        <ul class="hero-lista">
          <li>${icono('check', 16)} Detecta tus ramos desde un PDF o una foto.</li>
          <li>${icono('check', 16)} Revisa prerrequisitos, créditos mínimos y tu tope por semestre.</li>
          <li>${icono('check', 16)} Arma tu semestre y simula cuánto te queda para titularte.</li>
        </ul>
      </div>
      <div class="hero-panel">
        <div class="dropzone" id="dropzone" role="button" tabindex="0" data-accion="elegir-archivo" aria-label="Subir PDF o foto de tu malla">
          <div class="dropzone-ico">${icono('subir', 28)}</div>
          <h3>Arrastra tu malla acá</h3>
          <p>PDF o foto (JPG, PNG). La leemos por ti, incluso si es una foto o un PDF escaneado.</p>
          <span class="btn btn-primario btn-grande">Elegir PDF o foto</span>
          <small>Se guarda solo en tu computador. Nada se sube a internet.</small>
        </div>
        <div class="hero-acciones">
          <button type="button" class="btn btn-secundario" data-accion="cargar-demo">${icono('estrella', 16)} Probar con malla de ejemplo</button>
          <button type="button" class="btn btn-fantasma" data-accion="crear-vacia">Crear desde cero</button>
        </div>
      </div>
    </section>
    <section class="pasos">
      <div class="paso"><span class="paso-num">1</span><h3>Sube tu malla</h3><p>PDF, foto o captura. La app la lee, detecta los ramos y tú revisas que todo calce.</p></div>
      <div class="paso"><span class="paso-num">2</span><h3>Marca lo que llevas</h3><p>Un clic para aprobar, marcar en curso o pendiente. La malla se pinta sola.</p></div>
      <div class="paso"><span class="paso-num">3</span><h3>Decide qué tomar</h3><p>Mira qué desbloqueaste, cuántos créditos llevas y arma el próximo semestre sin pasarte del tope.</p></div>
    </section>
    <footer class="onboarding-pie">Hecho para armar tu semestre sin volverte loco. Tus datos quedan en este navegador.</footer>
  </div>`;
}

// ---------- Sidebar / topbar / bottom nav ----------

export function barraLateral(estado, vistaActiva) {
  const m = calcularMetricas(estado);
  const items = VISTAS.map((v) => `
    <button type="button" class="nav-item ${vistaActiva === v.id ? 'activo' : ''}" data-accion="nav" data-vista="${v.id}">
      ${icono(v.icono, 18)}<span>${v.nombre}</span>
    </button>`).join('');
  return `
    <div class="sidebar-marca">${LOGO_SVG}<div><strong>Malla al Tiro</strong><span>Tu ruta académica</span></div></div>
    <div class="sidebar-carrera">
      <span class="sidebar-etiqueta">Carrera</span>
      <h2 id="sidebar-carrera-nombre">${esc(estado.meta.carrera || 'Mi malla curricular')}</h2>
      <p id="sidebar-carrera-inst">${esc(estado.meta.institucion || '')}</p>
    </div>
    <nav class="sidebar-nav" aria-label="Secciones">${items}</nav>
    <div class="sidebar-pie">
      <div class="mini-avance">
        <div class="mini-avance-top"><span>${fmt(m.creditosAprobados)} de ${fmt(m.totalCreditos)} cr</span><strong>${m.porcentaje}%</strong></div>
        ${barra(m.porcentaje)}
      </div>
      <button type="button" class="btn btn-primario btn-bloque" data-accion="elegir-archivo">${icono('subir', 16)} Subir PDF o foto</button>
      ${estado.meta.documento ? `<button type="button" class="btn btn-fantasma btn-bloque" data-accion="ver-documento">${icono('documento', 16)} Ver malla original</button>` : ''}
    </div>`;
}

export function barraMovil(estado, vistaActiva) {
  const items = VISTAS.map((v) => `
    <button type="button" class="movil-item ${vistaActiva === v.id ? 'activo' : ''}" data-accion="nav" data-vista="${v.id}">
      ${icono(v.icono, 20)}<span>${v.nombre.replace('Mi ', '')}</span>
    </button>`).join('');
  return `
    <header class="topbar-movil">
      <div class="marca">${LOGO_SVG}<strong>Malla al Tiro</strong></div>
      <button type="button" class="btn-ico" data-accion="elegir-archivo" aria-label="Subir PDF o foto">${icono('subir', 19)}</button>
    </header>
    <nav class="nav-movil" aria-label="Secciones">${items}</nav>`;
}

// ---------- Resumen ----------

function tituloAnimo(pct) {
  if (pct <= 0) return 'Partamos por el primer ramo';
  if (pct < 34) return 'Ya diste el primer paso';
  if (pct < 67) return 'Vas tomando ritmo';
  if (pct < 100) return 'Ya se ve la meta';
  return '¡Malla completa!';
}

export function vistaResumen(estado) {
  const m = calcularMetricas(estado);
  const ev = evaluarMalla(estado);
  const disponibles = cursosDisponibles(estado, ev);
  const seleccion = seleccionValida(estado, ev);
  const selSet = new Set(seleccion);
  const { tope, enCurso, cupo } = cupoDisponible(estado);
  const usados = creditosSeleccion(estado, seleccion);
  const cupoLibre = Math.max(0, cupo - usados);
  const hitos = hitosDeCreditos(estado, ev);
  const desconocidos = prereqsDesconocidos(estado);

  // Casi desbloqueados: a un solo requisito de estar disponibles
  const casi = [];
  for (const c of estado.cursos) {
    if (c.estado !== 'pendiente' && c.estado !== 'reprobado') continue;
    const e = ev.evaluaciones.get(c.id);
    if (!e || e.disponible) continue;
    if (e.faltanPrereqs.length === 0 && e.faltanCreditos > 0) casi.push({ curso: c, ev: e, tipo: 'creditos' });
    else if (e.faltanPrereqs.length === 1 && e.faltanCreditos === 0) casi.push({ curso: c, ev: e, tipo: 'prereq' });
  }
  casi.sort((a, b) => a.curso.semestre - b.curso.semestre);

  const radio = 52;
  const circunferencia = 2 * Math.PI * radio;
  const guion = (m.porcentaje / 100) * circunferencia;
  const semAuto = semestreActualEsAuto(estado);

  const listaDisponibles = disponibles.slice(0, 6).map((e) => {
    const c = e.curso;
    const req = prereqsDe(c);
    return `
      <div class="fila-ramo">
        <div class="fila-ramo-info">
          <div class="fila-ramo-top">${codeChip(c.codigo)}${chipsContexto(e)}</div>
          <h4>${esc(c.nombre)}</h4>
          <p>${plural(creditosDe(c), 'crédito', 'créditos')} · Semestre ${c.semestre}${req.length ? ` · Req: ${esc(req.join(', '))}` : ' · Sin prerrequisitos'}</p>
        </div>
        ${botonSeleccion(e, selSet, cupoLibre)}
      </div>`;
  }).join('');

  const listaCasi = casi.slice(0, 5).map(({ curso: c, ev: e, tipo }) => {
    let falta;
    if (tipo === 'creditos') {
      falta = `Te faltan <strong>${fmt(e.faltanCreditos)} créditos aprobados</strong> (pide ${e.creditosMin}).`;
    } else {
      const p = e.faltanPrereqs[0];
      const pc = ev.porCodigo.get(normCodigo(p.codigo));
      falta = pc
        ? `Te falta aprobar <strong>${esc(pc.codigo)} · ${esc(pc.nombre)}</strong>.`
        : `Te falta un prerrequisito que no está en tu malla: <strong>${esc(p.codigo)}</strong>.`;
    }
    return `
      <div class="fila-casi">
        <div class="fila-casi-top">${codeChip(c.codigo)}<span class="muted">Semestre ${c.semestre} · ${creditosDe(c)} cr</span></div>
        <h4>${esc(c.nombre)}</h4>
        <p>${falta}</p>
      </div>`;
  }).join('');

  const listaHitos = hitos.slice(0, 5).map((h) => {
    const pct = h.minimo > 0 ? Math.min(100, (ev.creditosAprobados / h.minimo) * 100) : 100;
    return `
      <div class="hito ${h.faltan === 0 ? 'hito-ok' : ''}">
        <div class="hito-top">
          <div><strong>${esc(h.curso.nombre)}</strong><span>${esc(h.curso.codigo)} · pide ${fmt(h.minimo)} cr</span></div>
          <span class="hito-estado">${h.faltan === 0 ? `${icono('check', 14)} Cumples` : `Faltan ${fmt(h.faltan)} cr`}</span>
        </div>
        ${barra(pct)}
        ${h.faltan === 0 && !h.previosListos ? `<p class="hito-nota">Créditos OK, pero aún te faltan prerrequisitos del ramo.</p>` : ''}
      </div>`;
  }).join('');

  let alertas = '';
  if (desconocidos.length) {
    alertas += `
      <div class="aviso-card aviso-ambar">
        <div class="aviso-ico">${icono('alerta', 18)}</div>
        <div><strong>Hay prerrequisitos que no calzan</strong><p>${desconocidos.slice(0, 3).map((d) => `${esc(d.curso.codigo)} pide ${esc(d.codigos.join(', '))}`).join(' · ')}${desconocidos.length > 3 ? ` y ${desconocidos.length - 3} más` : ''}. Revísalos en Mi malla.</p></div>
        <button type="button" class="btn btn-fantasma btn-chico" data-accion="nav" data-vista="malla">Revisar</button>
      </div>`;
  }

  return `
    <header class="vista-cabecera">
      <div>
        <span class="eyebrow">Resumen</span>
        <h1>${m.totalCursos === 0 ? 'Tu malla está vacía' : 'Así vas en tu malla'}</h1>
        <p>${m.totalCursos === 0 ? 'Agrega tus ramos o vuelve a subir tu malla para empezar.' : 'Un vistazo rápido a tus créditos, lo que puedes tomar y lo que viene.'}</p>
      </div>
      <div class="vista-acciones">
        <button type="button" class="btn btn-secundario" data-accion="nav" data-vista="malla">${icono('malla', 16)} Ver malla</button>
        <button type="button" class="btn btn-primario" data-accion="nav" data-vista="planificador">${icono('planificador', 16)} Planificar semestre</button>
      </div>
    </header>

    ${alertas}

    <section class="card hero-resumen">
      <div class="anillo-wrap">
        <svg class="anillo" viewBox="0 0 120 120" aria-hidden="true">
          <circle class="anillo-fondo" cx="60" cy="60" r="${radio}"></circle>
          <circle class="anillo-valor" cx="60" cy="60" r="${radio}" stroke-dasharray="${circunferencia.toFixed(1)}" stroke-dashoffset="${(circunferencia - guion).toFixed(1)}"></circle>
        </svg>
        <div class="anillo-centro"><strong>${m.porcentaje}%</strong><span>aprobado</span></div>
      </div>
      <div class="hero-resumen-info">
        <span class="eyebrow">${semAuto ? `Semestre actual estimado: ${m.semestreActual}°` : `Semestre actual: ${m.semestreActual}°`}</span>
        <h2>${tituloAnimo(m.porcentaje)}</h2>
        <p class="hero-resumen-texto">Llevas <strong>${fmt(m.creditosAprobados)} de ${fmt(m.totalCreditos)} créditos</strong> aprobados${m.creditosCursando ? ` y ${fmt(m.creditosCursando)} en curso` : ''}. ${m.creditosRestantes === 0 && m.totalCreditos > 0 ? 'No te queda nada pendiente: ¡felicitaciones!' : `Te faltan ${fmt(m.creditosRestantes)} créditos para completar tu malla.`}</p>
        <div class="stat-grid">
          <div class="stat"><span class="stat-ico verde">${icono('check', 16)}</span><div><strong>${fmt(m.creditosAprobados)} cr</strong><span>${plural(m.conteo.aprobado, 'ramo aprobado', 'ramos aprobados')}</span></div></div>
          <div class="stat"><span class="stat-ico azul">${icono('reloj', 16)}</span><div><strong>${fmt(m.creditosCursando)} cr</strong><span>${plural(m.conteo.cursando, 'ramo en curso', 'ramos en curso')}</span></div></div>
          <div class="stat"><span class="stat-ico gris">${icono('libro', 16)}</span><div><strong>${plural(m.conteo.pendiente + m.conteo.reprobado, 'ramo', 'ramos')}</strong><span>por tomar · ${fmt(m.creditosPendientes)} cr</span></div></div>
        </div>
      </div>
    </section>

    ${m.totalCursos === 0 ? `<section class="card">${estadoVacioHTML({
      icono: 'malla', titulo: 'Aún no hay ramos en tu malla',
      texto: 'Sube el PDF o la foto de tu malla, o agrega tus ramos a mano para empezar a planificar.',
      accion: `<div class="vacio-acciones"><button type="button" class="btn btn-primario" data-accion="elegir-archivo">${icono('subir', 16)} Subir PDF o foto</button><button type="button" class="btn btn-secundario" data-accion="nuevo-curso">${icono('mas', 16)} Agregar ramo</button></div>`,
    })}</section>` : `
    <div class="resumen-grid">
      <div class="resumen-col">
        <section class="card">
          <div class="card-cabecera">
            <div>
              <h3>${icono('desbloquear', 18)} Puedes tomar ahora</h3>
              <p>Ramos pendientes que ya cumplen prerrequisitos y créditos mínimos.</p>
            </div>
            <button type="button" class="btn btn-fantasma btn-chico" data-accion="nav" data-vista="planificador">Armar semestre ${icono('flecha-der', 15)}</button>
          </div>
          ${disponibles.length ? `<div class="lista-ramas">${listaDisponibles}</div>
            ${disponibles.length > 6 ? `<p class="nota-pie">Y ${disponibles.length - 6} ramo${disponibles.length - 6 > 1 ? 's' : ''} más en el Planificador.</p>` : ''}
            <div class="cupo-mini">${icono('info', 14)} Cupo de este semestre: <strong>${fmt(cupo)} cr</strong> libres de ${fmt(tope)} (${fmt(enCurso)} en curso)${usados ? ` · has elegido ${fmt(usados)} cr` : ''}.</div>`
            : `<div class="mini-vacio">${icono('candado', 20)}<div><strong>No hay ramos disponibles todavía.</strong><p>${m.conteo.pendiente > 0 ? 'Marca como aprobados los ramos que ya pasaste para ir desbloqueando los siguientes.' : 'Cuando agregues ramos pendientes, acá verás cuáles puedes tomar.'}</p></div></div>`}
        </section>

        ${casi.length ? `
        <section class="card">
          <div class="card-cabecera">
            <div>
              <h3>${icono('reloj', 18)} Casi listos</h3>
              <p>A estos ramos les falta solo un paso para que puedas tomarlos.</p>
            </div>
          </div>
          <div class="lista-casi">${listaCasi}</div>
        </section>` : ''}
      </div>

      <div class="resumen-col">
        ${hitos.length ? `
        <section class="card">
          <div class="card-cabecera">
            <div>
              <h3>${icono('trofeo', 18)} Hitos de créditos</h3>
              <p>Ramos que te piden cierta cantidad de créditos aprobados.</p>
            </div>
          </div>
          <div class="lista-hitos">${listaHitos}</div>
        </section>` : ''}

        <section class="card card-tip">
          <div class="card-cabecera">
            <div><h3>${icono('estrella', 18)} Cómo funciona</h3></div>
          </div>
          <ul class="lista-tips">
            <li>Un prerrequisito cuenta como cumplido solo si el ramo está <strong>aprobado</strong>.</li>
            <li>Los <strong>créditos mínimos</strong> también se calculan solo con ramos aprobados.</li>
            <li>Lo que está <strong>en curso</strong> ocupa cupo de este semestre, pero todavía no desbloquea nada.</li>
            <li>Haz clic en cualquier ramo de <button type="button" class="link-inline" data-accion="nav" data-vista="malla">Mi malla</button> para editar sus datos.</li>
          </ul>
        </section>
      </div>
    </div>`}`;
}

// ---------- Mi malla ----------

function normalizarBusqueda(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function vistaMalla(estado, ui = {}) {
  const ev = evaluarMalla(estado);
  const m = calcularMetricas(estado);
  const filtro = ui.filtroMalla || { busqueda: '', estado: 'todos' };
  const q = normalizarBusqueda(filtro.busqueda.trim());
  // Las columnas no desaparecen si vacías el último semestre: así puedes volver a soltar ramos ahí.
  const maxActual = Math.max(1, ...estado.cursos.map((c) => Math.max(1, Number(c.semestre) || 1)));
  const maxSem = Math.max(maxActual, Number(ui.maxSem) || 1);
  ui.maxSem = maxSem;
  const filtros = [['todos', 'Todos'], ...ESTADOS.map((e) => [e, ETIQUETA_ESTADO[e]])];

  const coincide = (c) => {
    if (filtro.estado !== 'todos' && c.estado !== filtro.estado) return false;
    if (!q) return true;
    const texto = normalizarBusqueda(`${c.codigo} ${c.nombre} ${(c.prereqs || []).join(' ')}`);
    return q.split(/\s+/).every((parte) => texto.includes(parte));
  };

  const visibles = estado.cursos.filter(coincide);
  const hayFiltro = filtro.estado !== 'todos' || q.length > 0;

  const columnas = [];
  for (let s = 1; s <= maxSem; s++) {
    const todos = estado.cursos.filter((c) => Math.max(1, Number(c.semestre) || 1) === s);
    const cursos = todos.filter(coincide);
    const cr = todos.reduce((sum, c) => sum + creditosDe(c), 0);
    const aprob = todos.filter((c) => c.estado === 'aprobado').length;
    const pct = todos.length ? (aprob / todos.length) * 100 : 0;
    const tarjetas = cursos.map((c) => tarjetaRamo(c, ev)).join('');
    const vacio = todos.length === 0
      ? `<div class="columna-vacia">Arrastra un ramo acá o usa el + para agregar uno.</div>`
      : (!cursos.length ? `<div class="columna-vacia">Sin ramos que coincidan con el filtro.</div>` : '');
    columnas.push(`
      <section class="columna" data-semestre="${s}" aria-label="Semestre ${s}">
        <header class="columna-cabecera">
          <div>
            <span class="columna-num">Semestre ${s}</span>
            <span class="columna-meta">${fmt(cr)} cr · ${aprob}/${todos.length} aprobados</span>
          </div>
          <button type="button" class="btn-ico" data-accion="nuevo-curso" data-semestre="${s}" title="Agregar ramo al semestre ${s}" aria-label="Agregar ramo al semestre ${s}">${icono('mas', 17)}</button>
        </header>
        ${barra(pct, 'barra-fina')}
        <div class="columna-cuerpo" data-semestre="${s}">
          ${tarjetas}${vacio}
        </div>
      </section>`);
  }

  return `
    <header class="vista-cabecera">
      <div>
        <span class="eyebrow">Mi malla</span>
        <h1>${esc(estado.meta.carrera || 'Mi malla curricular')}</h1>
        <p>${plural(estado.cursos.length, 'ramo', 'ramos')} · ${fmt(m.totalCreditos)} créditos · ${maxSem} semestres. Haz clic en un ramo para editarlo o usa el ✓ para aprobarlo al tiro.</p>
      </div>
      <div class="vista-acciones">
        <button type="button" class="btn btn-primario" data-accion="nuevo-curso">${icono('mas', 16)} Agregar ramo</button>
      </div>
    </header>

    <div class="malla-toolbar card">
      <div class="buscador">
        ${icono('buscar', 17)}
        <input type="search" id="busqueda-malla" placeholder="Buscar por nombre, código o prerrequisito…" value="${esc(filtro.busqueda)}" aria-label="Buscar ramos">
      </div>
      <div class="filtros-estado" role="group" aria-label="Filtrar por estado">
        ${filtros.map(([id, nombre]) => `<button type="button" class="filtro ${filtro.estado === id ? 'activo' : ''}" data-accion="filtro-estado" data-estado="${id}">${nombre}</button>`).join('')}
      </div>
      ${hayFiltro ? `<div class="filtro-resumen"><span>${visibles.length} de ${estado.cursos.length} ramos</span><button type="button" class="link-inline" data-accion="limpiar-filtros">Limpiar filtros</button></div>` : ''}
    </div>

    ${estado.cursos.length === 0 ? `<section class="card">${estadoVacioHTML({
      icono: 'malla', titulo: 'Tu malla aún no tiene ramos',
      texto: 'Sube el PDF o la foto de tu malla y la leemos por ti, o agrega el primer ramo a mano.',
      accion: `<div class="vacio-acciones"><button type="button" class="btn btn-primario" data-accion="elegir-archivo">${icono('subir', 16)} Subir PDF o foto</button><button type="button" class="btn btn-secundario" data-accion="nuevo-curso">${icono('mas', 16)} Agregar ramo</button></div>`,
    })}</section>` : `
    <div class="leyenda">
      <span><i class="punto punto-aprobado"></i> Aprobado</span>
      <span><i class="punto punto-cursando"></i> En curso</span>
      <span><i class="punto punto-pendiente"></i> Pendiente</span>
      <span><i class="punto punto-reprobado"></i> Reprobado</span>
      <span class="leyenda-tip leyenda-tip-escritorio">${icono('intercambio', 14)} Arrastra un ramo a otra columna para cambiarle el semestre.</span>
      <span class="leyenda-tip leyenda-tip-tactil">${icono('intercambio', 14)} Toca un ramo para editar o cambiarle el semestre.</span>
    </div>
    <div class="malla-scroll">
      <div class="malla-grid">${columnas.join('')}</div>
    </div>`}`;
}

function tarjetaRamo(c, ev) {
  const e = ev.evaluaciones.get(c.id);
  const req = prereqsDe(c);
  const activo = c.estado === 'pendiente' || c.estado === 'reprobado';
  let mensaje = '';
  if (activo && e) {
    if (e.disponible) {
      mensaje = `<div class="ramo-msg msg-ok">${icono('desbloquear', 13)}<span>Disponible${e.esAdelantable ? ' · adelantable' : ''}</span></div>`;
    } else {
      const motivo = motivoBloqueo(e, ev.porCodigo);
      mensaje = `<div class="ramo-msg msg-bloqueo">${icono('candado', 13)}<span>${esc(motivo)}</span></div>`;
    }
  }
  const min = minimoDe(c);
  const clases = [
    'ramo', `estado-${c.estado}`,
    activo && e?.disponible ? 'es-disponible' : '',
  ].filter(Boolean).join(' ');
  const etiquetaCheck = c.estado === 'aprobado' ? 'Marcar como pendiente' : 'Marcar como aprobado';
  return `
    <article class="${clases}" data-id="${esc(c.id)}" data-codigo="${esc(normCodigo(c.codigo))}" data-prereqs="${esc((c.prereqs || []).map(normCodigo).join(','))}" data-accion="abrir-curso" role="button" tabindex="0" draggable="true" aria-label="${esc(`${c.codigo}: ${c.nombre}. ${ETIQUETA_ESTADO[c.estado]}. Abrir para editar`)}">
      <div class="ramo-top">
        <span class="ramo-codigo">${esc(c.codigo)}</span>
        <button type="button" class="ramo-check ${c.estado === 'aprobado' ? 'activo' : ''}" data-accion="toggle-aprobado" data-id="${esc(c.id)}" title="${etiquetaCheck}" aria-label="${etiquetaCheck}" aria-pressed="${c.estado === 'aprobado'}">${icono('check', 13)}</button>
      </div>
      <h3 class="ramo-nombre">${esc(c.nombre)}</h3>
      <div class="ramo-meta">
        <span class="ramo-cred">${creditosDe(c)} cr</span>
        ${pillEstado(c.estado)}
      </div>
      ${mensaje}
      ${min > 0 ? `<div class="ramo-extra">${icono('trofeo', 12)}<span>Pide ${fmt(min)} cr${e && !e.cumpleCreditos ? ` · faltan ${fmt(e.faltanCreditos)}` : ''}</span></div>` : ''}
      ${req.length ? `<div class="ramo-extra ramo-req" title="Prerrequisitos: ${esc(req.join(', '))}">${icono('libro', 12)}<span>Req: ${esc(req.join(', '))}</span></div>` : ''}
    </article>`;
}

// ---------- Planificador ----------

export function vistaPlanificador(estado) {
  const m = calcularMetricas(estado);
  const ev = evaluarMalla(estado);
  const disponibles = cursosDisponibles(estado, ev);
  const seleccion = seleccionValida(estado, ev);
  const selSet = new Set(seleccion);
  const { tope, enCurso, cupo } = cupoDisponible(estado);
  const usados = creditosSeleccion(estado, seleccion);
  const cupoLibre = Math.max(0, cupo - usados);
  const totalSemestre = enCurso + usados;
  const sim = simularSeleccion(estado, seleccion, ev);
  const pctEnCurso = Math.min(100, (enCurso / tope) * 100);
  const pctSel = Math.min(100 - pctEnCurso, (usados / tope) * 100);
  const semAuto = semestreActualEsAuto(estado);

  const bloqueados = [];
  for (const c of estado.cursos) {
    if (c.estado !== 'pendiente' && c.estado !== 'reprobado') continue;
    const e = ev.evaluaciones.get(c.id);
    if (e && !e.disponible) bloqueados.push(e);
  }
  bloqueados.sort((a, b) => a.curso.semestre - b.curso.semestre || String(a.curso.nombre).localeCompare(String(b.curso.nombre), 'es'));

  const filasDisponibles = disponibles.map((e) => {
    const c = e.curso;
    const req = prereqsDe(c);
    return `
      <div class="plan-ramo ${selSet.has(c.id) ? 'elegido' : ''}">
        <div class="plan-ramo-info">
          <div class="plan-ramo-top">${codeChip(c.codigo)}<span class="muted">Semestre ${c.semestre}</span>${chipsContexto(e)}</div>
          <h4>${esc(c.nombre)}</h4>
          <p>${plural(creditosDe(c), 'crédito', 'créditos')}${req.length ? ` · Prerreq: ${esc(req.join(', '))}` : ' · Sin prerrequisitos'}${e.creditosMin ? ` · Mín. ${e.creditosMin} cr` : ''}</p>
        </div>
        ${botonSeleccion(e, selSet, cupoLibre)}
      </div>`;
  }).join('');

  const filasBloqueados = bloqueados.map((e) => {
    const c = e.curso;
    return `
      <div class="fila-bloq">
        <div class="fila-bloq-info">
          <div class="fila-bloq-top">${codeChip(c.codigo)}<span class="muted">Semestre ${c.semestre} · ${creditosDe(c)} cr</span></div>
          <strong>${esc(c.nombre)}</strong>
          <p>${esc(motivoBloqueo(e, ev.porCodigo))}</p>
        </div>
      </div>`;
  }).join('');

  const itemsSeleccion = seleccion.map((id) => {
    const e = ev.evaluaciones.get(id);
    if (!e) return '';
    const c = e.curso;
    return `
      <li class="seleccion-item">
        <div>${codeChip(c.codigo)}<strong>${esc(c.nombre)}</strong></div>
        <span class="seleccion-cred">${creditosDe(c)} cr</span>
        <button type="button" class="btn-ico btn-ico-chico" data-accion="basket-remove" data-id="${esc(id)}" title="Quitar del semestre" aria-label="Quitar ${esc(c.nombre)} del semestre">${icono('x', 15)}</button>
      </li>`;
  }).join('');

  let simulacion = '';
  if (seleccion.length) {
    const desb = sim.desbloqueados;
    simulacion = `
      <div class="simulacion">
        <h5>${icono('rayo', 15)} Si apruebas todo esto…</h5>
        <ul>
          <li>Quedarías con <strong>${fmt(sim.creditosDespues)} créditos aprobados</strong> (${fmt(m.creditosAprobados)} + ${fmt(sim.creditosSeleccion)}).</li>
          <li>${desb.length ? `Se te desbloquean <strong>${plural(desb.length, 'ramo', 'ramos')}</strong>: ${desb.slice(0, 4).map((c) => esc(c.codigo)).join(', ')}${desb.length > 4 ? '…' : ''}.` : 'Todavía no se desbloquean ramos nuevos con esta selección.'}</li>
        </ul>
      </div>`;
  }

  return `
    <header class="vista-cabecera">
      <div>
        <span class="eyebrow">Planificador</span>
        <h1>¿Qué tomamos este semestre?</h1>
        <p>Elige entre los ramos que ya puedes tomar. La app controla que no te pases del tope de créditos y te muestra qué desbloqueas.</p>
      </div>
      <div class="vista-acciones">
        <button type="button" class="btn btn-fantasma" data-accion="nav" data-vista="ajustes">${icono('ajustes', 16)} Tope: ${fmt(tope)} cr · editar</button>
      </div>
    </header>

    <div class="plan-stats">
      <div class="card mini-stat"><span class="stat-ico verde">${icono('check', 16)}</span><div><strong>${fmt(m.creditosAprobados)} cr</strong><span>aprobados</span></div></div>
      <div class="card mini-stat"><span class="stat-ico azul">${icono('reloj', 16)}</span><div><strong>${fmt(enCurso)} cr</strong><span>en curso</span></div></div>
      <div class="card mini-stat"><span class="stat-ico lima">${icono('rayo', 16)}</span><div><strong>${fmt(cupoLibre)} cr</strong><span>de cupo libre (tope ${fmt(tope)})</span></div></div>
      <div class="card mini-stat"><span class="stat-ico gris">${icono('libro', 16)}</span><div><strong>Semestre ${m.semestreActual}°</strong><span>${semAuto ? 'estimado automáticamente' : 'fijado en Ajustes'}</span></div></div>
    </div>

    <div class="plan-grid">
      <div class="plan-col">
        <section class="card">
          <div class="card-cabecera">
            <div>
              <h3>${icono('desbloquear', 18)} Disponibles ahora <span class="contador">${disponibles.length}</span></h3>
              <p>Ramos pendientes con prerrequisitos aprobados y créditos mínimos cumplidos.</p>
            </div>
          </div>
          ${disponibles.length ? `<div class="plan-lista">${filasDisponibles}</div>` : `<div class="mini-vacio">${icono('candado', 20)}<div><strong>No hay ramos disponibles con tu avance actual.</strong><p>Marca como aprobados los ramos que ya pasaste en Mi malla, o revisa los prerrequisitos de los ramos bloqueados.</p></div></div>`}
        </section>

        ${bloqueados.length ? `
        <details class="card bloqueados">
          <summary>
            <div><h3>${icono('candado', 18)} Todavía no puedes <span class="contador">${bloqueados.length}</span></h3><p>Te falta algún prerrequisito o créditos aprobados. Toca para ver por qué.</p></div>
            <span class="chevron">${icono('flecha-der', 18)}</span>
          </summary>
          <div class="bloqueados-lista">${filasBloqueados}</div>
        </details>` : ''}
      </div>

      <div class="plan-col plan-lado">
        <section class="card mi-semestre">
          <div class="card-cabecera">
            <div>
              <h3>${icono('planificador', 18)} Tu semestre</h3>
              <p>Lo que estás armando para el próximo período.</p>
            </div>
          </div>

          <div class="medidor">
            <div class="medidor-top"><span>En curso + elegidos</span><strong>${fmt(totalSemestre)} / ${fmt(tope)} cr</strong></div>
            <div class="medidor-barra" role="img" aria-label="${fmt(totalSemestre)} de ${fmt(tope)} créditos usados">
              <span class="seg-encurso" style="width:${pctEnCurso}%"></span>
              <span class="seg-sel" style="width:${pctSel}%"></span>
            </div>
            <div class="medidor-leyenda">
              <span><i class="punto punto-cursando"></i> En curso: ${fmt(enCurso)} cr</span>
              <span><i class="punto punto-sel"></i> Elegidos: ${fmt(usados)} cr</span>
              <span>Libre: <strong>${fmt(Math.max(0, tope - totalSemestre))} cr</strong></span>
            </div>
          </div>

          ${seleccion.length ? `<ul class="seleccion-lista">${itemsSeleccion}</ul>` : `
            <div class="mini-vacio mini-vacio-suave">${icono('mas', 20)}<div><strong>Tu semestre está vacío.</strong><p>Agrega ramos de la lista o pulsa «Armar automático» para llenarlo según tu malla.</p></div></div>`}

          ${simulacion}

          <div class="mi-semestre-acciones">
            <button type="button" class="btn btn-primario" data-accion="armar-auto" ${cupo <= 0 ? 'disabled title="No tienes cupo libre"' : ''}>${icono('rayo', 16)} Armar automático</button>
            <button type="button" class="btn btn-fantasma" data-accion="vaciar-seleccion" ${seleccion.length ? '' : 'disabled'}>${icono('refrescar', 16)} Vaciar</button>
          </div>
          <p class="nota-pie">«Armar automático» prioriza los ramos de tu semestre actual y los que más desbloquean, sin pasarse del tope.</p>
        </section>
      </div>
    </div>`;
}

// ---------- Mi ruta ----------

export function vistaRuta(estado) {
  const sim = simularRuta(estado);
  const m = calcularMetricas(estado);
  const ultimoNumero = sim.plan.length ? sim.plan[sim.plan.length - 1].numero : null;

  const timeline = sim.plan.map((p) => {
    const cursos = p.cursos.map((c) => {
      let marca = '';
      if (c.semestreMalla > p.numero) marca = `<span class="tag tag-adelanto">Adelantado</span>`;
      else if (c.semestreMalla < p.numero) marca = `<span class="tag tag-atraso">De semestre anterior</span>`;
      return `
        <li class="ruta-curso">
          ${codeChip(c.codigo)}
          <span class="ruta-curso-nombre">${esc(c.nombre)}</span>
          ${marca}
          <span class="ruta-curso-cred">${c.creditos} cr</span>
        </li>`;
    }).join('');
    return `
      <section class="card ruta-semestre">
        <header class="ruta-cabecera">
          <div>
            <span class="ruta-num">Semestre ${p.numero}</span>
            <span class="ruta-meta">${plural(p.cursos.length, 'ramo', 'ramos')} · ${fmt(p.creditos)} cr</span>
          </div>
          <span class="ruta-acum">Acumulado: ${fmt(p.creditosAcumulados)} cr</span>
        </header>
        <ul class="ruta-cursos">${cursos}</ul>
      </section>`;
  }).join('');

  const sinPlan = sim.sinPlan.length ? `
    <section class="card aviso-card aviso-rojo">
      <div class="aviso-ico">${icono('alerta', 18)}</div>
      <div>
        <strong>Estos ramos quedaron fuera del plan</strong>
        <ul class="lista-sin-plan">
          ${sim.sinPlan.map((x) => `<li><strong>${esc(x.curso.codigo)} · ${esc(x.curso.nombre)}</strong>: ${esc(x.razones.join(' · '))}</li>`).join('')}
        </ul>
      </div>
    </section>` : '';

  let contenido;
  if (!estado.cursos.length) {
    contenido = `<section class="card">${estadoVacioHTML({ icono: 'ruta', titulo: 'No hay nada que simular todavía', texto: 'Agrega o importa tus ramos para que armemos tu ruta estimada hasta el final.' })}</section>`;
  } else if (sim.completo && sim.plan.length === 0) {
    contenido = `
      <section class="card celebracion">
        <div class="celebracion-ico">${icono('trofeo', 34)}</div>
        <h2>¡Malla completa! ${m.porcentaje === 100 ? 'Nada pendiente.' : ''}</h2>
        <p>${sim.creditosAprobados >= sim.totalMalla ? `Tienes los ${fmt(sim.totalMalla)} créditos aprobados. ¡Felicitaciones!` : 'No te quedan ramos pendientes por planificar.'}</p>
      </section>`;
  } else {
    contenido = `
      <section class="card hero-ruta">
        <div>
          <span class="eyebrow">Simulación automática</span>
          <h2>${sim.sinPlan.length ? `Te faltarían al menos ${plural(sim.semestresEstimados, 'semestre', 'semestres')}` : `Te faltarían ${plural(sim.semestresEstimados, 'semestre', 'semestres')} para terminar`}</h2>
          <p>${ultimoNumero ? `Con el tope de ${fmt(sim.tope)} créditos por semestre, terminarías alrededor del <strong>semestre ${ultimoNumero}</strong>.` : ''} Asume que apruebas todo lo que inscribes y que los ramos en curso se aprueban al cierre de este semestre.</p>
          ${sim.hayCursando ? `<p class="hero-ruta-nota">${icono('reloj', 14)} En curso ahora: ${sim.cursosEnCurso.map((c) => `${esc(c.codigo)} (${c.creditos} cr)`).join(', ')}. Los contamos como aprobados para el próximo semestre.</p>` : ''}
        </div>
        <div class="ruta-stats">
          <div class="ruta-stat"><span>Créditos restantes</span><strong>${fmt(sim.creditosRestantes)} cr</strong></div>
          <div class="ruta-stat"><span>Semestres estimados</span><strong>${sim.semestresEstimados}</strong></div>
          <div class="ruta-stat"><span>Créditos al terminar</span><strong>${fmt(sim.totalMalla)} cr</strong></div>
        </div>
      </section>
      ${sinPlan}
      <div class="ruta-timeline">${timeline}</div>
      <p class="nota-pie nota-ruta">${icono('info', 14)} Es una estimación: tu universidad puede ofrecer ramos solo en ciertos semestres o tener reglas adicionales. Úsala como brújula, no como contrato.</p>`;
  }

  return `
    <header class="vista-cabecera">
      <div>
        <span class="eyebrow">Mi ruta</span>
        <h1>¿Cuánto me queda?</h1>
        <p>Simulamos los próximos semestres respetando prerrequisitos, créditos mínimos y tu tope por semestre.</p>
      </div>
      <div class="vista-acciones">
        <button type="button" class="btn btn-fantasma" data-accion="nav" data-vista="ajustes">${icono('ajustes', 16)} Cambiar tope (${fmt(sim.tope)} cr)</button>
      </div>
    </header>
    ${contenido}`;
}

// ---------- Ajustes ----------

export function vistaAjustes(estado) {
  const m = calcularMetricas(estado);
  const maxSem = Math.max(12, ...estado.cursos.map((c) => Number(c.semestre) || 1));
  const semSel = estado.ajustes.semestreActual;
  const opcionesSem = Array.from({ length: maxSem }, (_, i) => i + 1)
    .map((n) => `<option value="${n}" ${semSel === n ? 'selected' : ''}>${n}° semestre</option>`).join('');
  const doc = estado.meta.documento;
  const ultimaEdicion = new Date(estado.meta.editado || Date.now());

  return `
    <header class="vista-cabecera">
      <div>
        <span class="eyebrow">Ajustes</span>
        <h1>Configura tu malla</h1>
        <p>Datos de tu carrera, reglas de créditos, documento original y respaldos.</p>
      </div>
    </header>

    <div class="ajustes-grid">
      <section class="card">
        <div class="card-cabecera"><div><h3>${icono('libro', 18)} Datos de la carrera</h3><p>Aparecen en el resumen y en el encabezado.</p></div></div>
        <label class="campo">
          <span>Nombre de la carrera</span>
          <input type="text" data-ajuste="carrera" value="${esc(estado.meta.carrera || '')}" placeholder="Ej: Ingeniería Civil Informática" maxlength="90">
        </label>
        <label class="campo">
          <span>Universidad o institución <em>(opcional)</em></span>
          <input type="text" data-ajuste="institucion" value="${esc(estado.meta.institucion || '')}" placeholder="Ej: Universidad de Chile" maxlength="90">
        </label>
        <div class="datos-malla">
          <div><strong>${plural(estado.cursos.length, 'ramo', 'ramos')}</strong><span>en tu malla</span></div>
          <div><strong>${fmt(m.totalCreditos)} cr</strong><span>créditos totales</span></div>
          <div><strong>${m.porcentaje}%</strong><span>aprobado</span></div>
        </div>
        <p class="nota-pie">Última edición: ${esc(ultimaEdicion.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }))}.</p>
      </section>

      <section class="card">
        <div class="card-cabecera"><div><h3>${icono('ajustes', 18)} Reglas de tu malla</h3><p>Con esto calculamos tu cupo y tu semestre actual.</p></div></div>
        <label class="campo">
          <span>Tope de créditos por semestre</span>
          <div class="campo-con-unidad">
            <input type="number" data-ajuste="topeCreditos" value="${estado.ajustes.topeCreditos}" min="1" max="60" step="1" inputmode="numeric">
            <span>créditos</span>
          </div>
          <small>Máximo que puedes inscribir en un semestre. Los ramos en curso ocupan cupo.</small>
        </label>
        <label class="campo">
          <span>Semestre actual</span>
          <select data-ajuste="semestreActual">
            <option value="auto" ${semSel === 'auto' ? 'selected' : ''}>Automático (según mis ramos)</option>
            ${opcionesSem}
          </select>
          <small>En automático: el semestre más bajo con ramos en curso; si no hay, el más bajo con pendientes. Hoy sería <strong>${m.semestreActual}°</strong>.</small>
        </label>
        <div class="formula">
          <span>${icono('info', 14)}</span>
          <p>Los <strong>prerrequisitos</strong> y los <strong>créditos mínimos</strong> solo cuentan ramos <strong>aprobados</strong>. Un ramo <strong>en curso</strong> ocupa cupo, pero no desbloquea otros hasta que lo apruebes.</p>
        </div>
      </section>

      <section class="card">
        <div class="card-cabecera"><div><h3>${icono('documento', 18)} Documento original</h3><p>La foto o PDF de tu malla, guardada solo en este navegador.</p></div></div>
        ${doc ? `
          <div class="doc-card">
            <div class="doc-ico">${icono('documento', 22)}</div>
            <div class="doc-info"><strong>${esc(doc.nombre || 'Malla original')}</strong><span>${doc.tipo === 'application/pdf' || doc.clase === 'pdf' ? 'PDF' : 'Imagen'} · ${plural(doc.paginas || 1, 'página', 'páginas')}</span></div>
            <button type="button" class="btn btn-secundario btn-chico" data-accion="ver-documento">${icono('buscar', 15)} Ver</button>
          </div>
          <div class="acciones-fila">
            <button type="button" class="btn btn-fantasma btn-chico" data-accion="quitar-documento">${icono('basura', 15)} Quitar documento</button>
          </div>`
        : `<div class="mini-vacio mini-vacio-suave">${icono('documento', 20)}<div><strong>No tienes un documento guardado.</strong><p>Puedes subir el PDF o una foto cuando quieras; también sirve para rehacer tu malla.</p></div></div>
           <button type="button" class="btn btn-secundario" data-accion="elegir-archivo">${icono('subir', 16)} Subir PDF o foto</button>`}
      </section>

      <section class="card">
        <div class="card-cabecera"><div><h3>${icono('intercambio', 18)} Importar y respaldar</h3><p>Sube una malla nueva o guarda tu avance para no perderlo.</p></div></div>
        <div class="acciones-apiladas">
          <button type="button" class="btn btn-primario" data-accion="elegir-archivo">${icono('subir', 16)} Subir nueva malla (PDF o foto)</button>
          <button type="button" class="btn btn-secundario" data-accion="exportar-json">${icono('descargar', 16)} Descargar respaldo (.json)</button>
          <button type="button" class="btn btn-secundario" data-accion="importar-json">${icono('carpeta', 16)} Importar respaldo (.json)</button>
        </div>
        <p class="nota-pie">El respaldo incluye tus ramos, estados, selección y ajustes. El documento original no va en el JSON.</p>
      </section>

      <section class="card card-peligro">
        <div class="card-cabecera"><div><h3>${icono('alerta', 18)} Zona de riesgo</h3><p>Estas acciones reemplazan o borran tu malla actual.</p></div></div>
        <div class="acciones-apiladas">
          <button type="button" class="btn btn-fantasma" data-accion="cargar-demo">${icono('estrella', 16)} Restaurar malla de ejemplo</button>
          <button type="button" class="btn btn-peligro-suave" data-accion="borrar-todo">${icono('basura', 16)} Borrar todos mis datos</button>
        </div>
      </section>
    </div>`;
}
