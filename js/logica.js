// Reglas académicas de Malla al Tiro.
// Funciones puras: reciben la malla y devuelven cálculos. Sin DOM, sin efectos.

export const ESTADOS = ['aprobado', 'cursando', 'pendiente', 'reprobado'];
export const ETIQUETA_ESTADO = {
  aprobado: 'Aprobado',
  cursando: 'En curso',
  pendiente: 'Pendiente',
  reprobado: 'Reprobado',
};

export function normCodigo(codigo) {
  return String(codigo ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function aNumero(valor, porDefecto = 0) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : porDefecto;
}

export function creditosDe(curso) {
  return Math.max(0, Math.round(aNumero(curso?.creditos, 0)));
}

export function minimoDe(curso) {
  return Math.max(0, Math.round(aNumero(curso?.creditosMin, 0)));
}

/** Mapa código normalizado -> primer curso con ese código. */
export function indexarPorCodigo(cursos) {
  const mapa = new Map();
  for (const c of cursos || []) {
    const k = normCodigo(c.codigo);
    if (k && !mapa.has(k)) mapa.set(k, c);
  }
  return mapa;
}

/** Semestre actual: manual si está fijado; si es "auto" se deduce de los ramos en curso o pendientes. */
export function semestreActual(malla) {
  const cursos = malla?.cursos || [];
  const fijado = malla?.ajustes?.semestreActual;
  if (fijado !== 'auto' && fijado !== undefined && fijado !== null && fijado !== '') {
    const n = aNumero(fijado, NaN);
    if (Number.isFinite(n) && n >= 1) return Math.round(n);
  }
  const cursando = cursos.filter((c) => c.estado === 'cursando');
  if (cursando.length) return Math.min(...cursando.map((c) => Math.max(1, aNumero(c.semestre, 1))));
  const pendientes = cursos.filter((c) => c.estado === 'pendiente' || c.estado === 'reprobado');
  if (pendientes.length) return Math.min(...pendientes.map((c) => Math.max(1, aNumero(c.semestre, 1))));
  return Math.max(1, ...cursos.map((c) => Math.max(1, aNumero(c.semestre, 1))));
}

export function semestreActualEsAuto(malla) {
  return (malla?.ajustes?.semestreActual ?? 'auto') === 'auto';
}

export function topeCreditos(malla) {
  const n = Math.round(aNumero(malla?.ajustes?.topeCreditos, 24));
  return Math.min(60, Math.max(1, n || 24));
}

export function calcularMetricas(malla) {
  const cursos = malla?.cursos || [];
  const conteo = { aprobado: 0, cursando: 0, pendiente: 0, reprobado: 0 };
  let totalCreditos = 0;
  const creditos = { aprobado: 0, cursando: 0, pendiente: 0, reprobado: 0 };
  let maxSemestre = 1;
  for (const c of cursos) {
    const estado = ESTADOS.includes(c.estado) ? c.estado : 'pendiente';
    const cr = creditosDe(c);
    conteo[estado] += 1;
    creditos[estado] += cr;
    totalCreditos += cr;
    maxSemestre = Math.max(maxSemestre, Math.round(aNumero(c.semestre, 1)));
  }
  const restantes = Math.max(0, totalCreditos - creditos.aprobado);
  const porcentaje = totalCreditos > 0 ? Math.min(100, Math.round((creditos.aprobado / totalCreditos) * 100)) : 0;
  return {
    totalCursos: cursos.length,
    totalCreditos,
    creditosAprobados: creditos.aprobado,
    creditosCursando: creditos.cursando,
    creditosPendientes: creditos.pendiente + creditos.reprobado,
    creditosRestantes: restantes,
    porcentaje,
    conteo,
    creditos,
    maxSemestre,
    semestreActual: semestreActual(malla),
    tope: topeCreditos(malla),
  };
}

function prereqsDe(curso) {
  if (!Array.isArray(curso?.prereqs)) return [];
  const vistos = new Set();
  const salida = [];
  for (const p of curso.prereqs) {
    const k = normCodigo(p);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    salida.push(String(p).trim());
  }
  return salida;
}
export { prereqsDe };

/** Requisitos de un ramo frente a un conjunto de códigos aprobados y créditos aprobados. */
export function evaluarRequisitos(curso, aprobadosNorm, creditosAprobados, porCodigo) {
  const prereqs = prereqsDe(curso).map((codigo) => {
    const k = normCodigo(codigo);
    return { codigo, ok: aprobadosNorm.has(k), existe: porCodigo.has(k) };
  });
  const faltanPrereqs = prereqs.filter((p) => !p.ok);
  const minimo = minimoDe(curso);
  const faltanCreditos = Math.max(0, minimo - creditosAprobados);
  return {
    prereqs,
    faltanPrereqs,
    creditosMin: minimo,
    faltanCreditos,
    cumplePrereqs: faltanPrereqs.length === 0,
    cumpleCreditos: faltanCreditos === 0,
    elegible: faltanPrereqs.length === 0 && faltanCreditos === 0,
  };
}

function conjuntoAprobado(cursos) {
  const set = new Set();
  let creditos = 0;
  for (const c of cursos) {
    if (c.estado === 'aprobado') {
      const k = normCodigo(c.codigo);
      if (k) set.add(k);
      creditos += creditosDe(c);
    }
  }
  return { set, creditos };
}

/** ¿Cuántos ramos pendientes dependen (directa o transitivamente) de cada ramo? */
export function calcularInfluencia(cursosPendientes, porCodigo) {
  const dependientes = new Map(); // prereqNorm -> Set(ramos que lo requieren)
  const pendientesNorm = new Set();
  for (const c of cursosPendientes) {
    const k = normCodigo(c.codigo);
    if (!k) continue;
    pendientesNorm.add(k);
    for (const p of prereqsDe(c)) {
      const pk = normCodigo(p);
      if (!dependientes.has(pk)) dependientes.set(pk, new Set());
      dependientes.get(pk).add(k);
    }
  }
  const influencia = new Map();
  for (const k of pendientesNorm) {
    const vistos = new Set();
    const pila = [...(dependientes.get(k) || [])];
    while (pila.length) {
      const x = pila.pop();
      if (vistos.has(x)) continue;
      vistos.add(x);
      for (const y of dependientes.get(x) || []) {
        if (!vistos.has(y)) pila.push(y);
      }
    }
    influencia.set(k, vistos.size);
  }
  return influencia;
}

/**
 * Evalúa cada ramo: requisitos, disponibilidad, cuánto desbloquea y por qué está bloqueado.
 * Devuelve un Map id -> evaluación, más métricas base.
 */
export function evaluarMalla(malla) {
  const cursos = malla?.cursos || [];
  const porCodigo = indexarPorCodigo(cursos);
  const { set: aprobadosNorm, creditos: creditosAprobados } = conjuntoAprobado(cursos);
  const semActual = semestreActual(malla);
  const pendientes = cursos.filter((c) => c.estado === 'pendiente' || c.estado === 'reprobado');
  const influencia = calcularInfluencia(pendientes, porCodigo);

  const evaluaciones = new Map();
  for (const c of cursos) {
    const req = evaluarRequisitos(c, aprobadosNorm, creditosAprobados, porCodigo);
    const activo = c.estado === 'pendiente' || c.estado === 'reprobado';
    evaluaciones.set(c.id, {
      curso: c,
      ...req,
      disponible: activo && req.elegible,
      esAdelantable: activo && req.elegible && aNumero(c.semestre, 1) > semActual,
      esAtrasado: activo && aNumero(c.semestre, 1) < semActual,
      influencia: influencia.get(normCodigo(c.codigo)) || 0,
      desbloqueaDirecto: [],
    });
  }

  // Cuántos ramos quedan disponibles si apruebo este (simulación exacta).
  for (const c of cursos) {
    const ev = evaluaciones.get(c.id);
    if (!ev || !(c.estado === 'pendiente' || c.estado === 'reprobado' || c.estado === 'cursando')) continue;
    const k = normCodigo(c.codigo);
    if (!k) continue;
    const aprobadosSim = new Set(aprobadosNorm);
    aprobadosSim.add(k);
    const creditosSim = creditosAprobados + (c.estado === 'aprobado' ? 0 : creditosDe(c));
    for (const otro of pendientes) {
      if (otro.id === c.id) continue;
      const evOtro = evaluaciones.get(otro.id);
      if (!evOtro || evOtro.elegible) continue;
      const reqSim = evaluarRequisitos(otro, aprobadosSim, creditosSim, porCodigo);
      if (reqSim.elegible) ev.desbloqueaDirecto.push(otro.id);
    }
  }

  return {
    evaluaciones,
    aprobadosNorm,
    creditosAprobados,
    porCodigo,
    semestreActual: semActual,
    influencia,
  };
}

/** Texto corto del motivo por el que un ramo no está disponible. */
export function motivoBloqueo(ev) {
  if (!ev) return '';
  const partes = [];
  if (ev.faltanPrereqs.length) {
    partes.push(`Falta ${ev.faltanPrereqs.map((p) => p.codigo).join(', ')}`);
  }
  if (ev.faltanCreditos > 0) {
    partes.push(`Faltan ${ev.faltanCreditos} cr aprobados`);
  }
  return partes.length ? partes.join(' · ') : 'No cumple los requisitos todavía';
}

/** Busca un curso por código normalizado dentro de una lista. */
export function buscaCursoPorCodigo(cursos, codigo) {
  const k = normCodigo(codigo);
  if (!k) return null;
  for (const c of cursos || []) {
    if (normCodigo(c.codigo) === k) return c;
  }
  return null;
}

/** Cursos disponibles ahora, ordenados para tomar decisiones. */
export function cursosDisponibles(malla, evaluacion = evaluarMalla(malla)) {
  const semActual = evaluacion.semestreActual;
  const lista = [];
  for (const c of malla.cursos) {
    const ev = evaluacion.evaluaciones.get(c.id);
    if (ev?.disponible) lista.push(ev);
  }
  lista.sort((a, b) => {
    const sa = a.curso.semestre, sb = b.curso.semestre;
    const grupoA = sa < semActual ? 0 : sa === semActual ? 1 : 2;
    const grupoB = sb < semActual ? 0 : sb === semActual ? 1 : 2;
    if (grupoA !== grupoB) return grupoA - grupoB;
    if (sa !== sb) return sa - sb;
    if (b.influencia !== a.influencia) return b.influencia - a.influencia;
    if (creditosDe(b.curso) !== creditosDe(a.curso)) return creditosDe(b.curso) - creditosDe(a.curso);
    return String(a.curso.nombre).localeCompare(String(b.curso.nombre), 'es');
  });
  return lista;
}

/** Cupo de créditos que queda considerando lo que ya está en curso. */
export function cupoDisponible(malla) {
  const tope = topeCreditos(malla);
  const enCurso = (malla.cursos || [])
    .filter((c) => c.estado === 'cursando')
    .reduce((s, c) => s + creditosDe(c), 0);
  return { tope, enCurso, cupo: Math.max(0, tope - enCurso) };
}

/** Limpia la selección de ramos: deja solo ids de ramos pendientes/reprobados y disponibles. */
export function seleccionValida(malla, evaluacion = evaluarMalla(malla)) {
  const ids = Array.isArray(malla.seleccion) ? malla.seleccion : [];
  const vistos = new Set();
  const salida = [];
  for (const id of ids) {
    if (vistos.has(id)) continue;
    const ev = evaluacion.evaluaciones.get(id);
    if (ev?.disponible) {
      vistos.add(id);
      salida.push(id);
    }
  }
  return salida;
}

export function creditosSeleccion(malla, ids) {
  const porId = new Map((malla.cursos || []).map((c) => [c.id, c]));
  let total = 0;
  for (const id of ids) total += creditosDe(porId.get(id));
  return total;
}

/** Arma automáticamente un semestre: prioriza ramos de semestres anteriores/actuales y los que más desbloquean. */
export function armarSemestreAutomatico(malla, evaluacion = evaluarMalla(malla)) {
  const { cupo } = cupoDisponible(malla);
  const disponibles = cursosDisponibles(malla, evaluacion);
  const elegidos = [];
  let usado = 0;
  for (const ev of disponibles) {
    const cr = creditosDe(ev.curso);
    if (usado + cr <= cupo) {
      elegidos.push(ev.curso.id);
      usado += cr;
    }
  }
  return elegidos;
}

/** Efecto de aprobar todos los ramos de la selección. */
export function simularSeleccion(malla, idsSeleccion, evaluacion = evaluarMalla(malla)) {
  const seleccion = new Set(idsSeleccion);
  const porId = new Map((malla.cursos || []).map((c) => [c.id, c]));
  const aprobados = new Set(evaluacion.aprobadosNorm);
  let creditos = evaluacion.creditosAprobados;
  for (const id of seleccion) {
    const c = porId.get(id);
    if (!c) continue;
    aprobados.add(normCodigo(c.codigo));
    creditos += creditosDe(c);
  }
  const elegiblesAntes = new Set(
    [...evaluacion.evaluaciones.values()].filter((e) => e.disponible).map((e) => e.curso.id),
  );
  const desbloqueados = [];
  for (const c of malla.cursos) {
    if (seleccion.has(c.id) || elegiblesAntes.has(c.id)) continue;
    if (c.estado !== 'pendiente' && c.estado !== 'reprobado') continue;
    const req = evaluarRequisitos(c, aprobados, creditos, evaluacion.porCodigo);
    if (req.elegible) desbloqueados.push(c);
  }
  return {
    creditosDespues: creditos,
    creditosSeleccion: creditosSeleccion(malla, [...seleccion]),
    desbloqueados,
  };
}

/** ¿Agregar estos prerrequisitos al ramo crea un ciclo? */
export function creaCiclo(cursos, cursoActual, nuevosPrereqs) {
  const actualNorm = normCodigo(cursoActual.codigo);
  if (!actualNorm) return false;
  const prereqsPorCurso = new Map();
  for (const c of cursos) {
    const k = normCodigo(c.codigo);
    if (!k) continue;
    prereqsPorCurso.set(k, c.id === cursoActual.id ? [] : prereqsDe(c).map(normCodigo));
  }
  prereqsPorCurso.set(actualNorm, prereqsDe({ prereqs: nuevosPrereqs }).map(normCodigo));

  const visitados = new Set();
  const pila = [...(prereqsPorCurso.get(actualNorm) || [])];
  while (pila.length) {
    const x = pila.pop();
    if (x === actualNorm) return true;
    if (visitados.has(x)) continue;
    visitados.add(x);
    for (const y of prereqsPorCurso.get(x) || []) pila.push(y);
  }
  return false;
}

/** Prerrequisitos escritos en un ramo que no existen en la malla. */
export function prereqsDesconocidos(malla) {
  const porCodigo = indexarPorCodigo(malla?.cursos || []);
  const problemas = [];
  for (const c of malla?.cursos || []) {
    const faltan = prereqsDe(c).filter((p) => !porCodigo.has(normCodigo(p)));
    if (faltan.length) problemas.push({ curso: c, codigos: faltan });
  }
  return problemas;
}

/** Hitos: ramos que exigen una cantidad mínima de créditos aprobados. */
export function hitosDeCreditos(malla, evaluacion = evaluarMalla(malla)) {
  const hitos = [];
  for (const c of malla?.cursos || []) {
    const minimo = minimoDe(c);
    if (minimo > 0 && (c.estado === 'pendiente' || c.estado === 'reprobado')) {
      const ev = evaluacion.evaluaciones.get(c.id);
      hitos.push({
        curso: c,
        minimo,
        faltan: Math.max(0, minimo - evaluacion.creditosAprobados),
        previosListos: ev?.cumplePrereqs ?? false,
        disponible: ev?.disponible ?? false,
      });
    }
  }
  hitos.sort((a, b) => a.minimo - b.minimo || a.curso.semestre - b.curso.semestre);
  return hitos;
}

/**
 * Simulación de ruta: arma semestres futuros con el tope de créditos.
 * Supuestos: apruebas todo lo que inscribes; los ramos en curso se aprueban al cierre del semestre actual.
 */
export function simularRuta(malla) {
  const cursos = malla?.cursos || [];
  const tope = topeCreditos(malla);
  const porCodigo = indexarPorCodigo(cursos);
  const semActual = semestreActual(malla);
  const cursando = cursos.filter((c) => c.estado === 'cursando');
  const aprobados = cursos.filter((c) => c.estado === 'aprobado');
  const hechos = new Set();
  let creditos = 0;
  for (const c of aprobados) {
    const k = normCodigo(c.codigo);
    if (k) hechos.add(k);
    creditos += creditosDe(c);
  }
  for (const c of cursando) {
    const k = normCodigo(c.codigo);
    if (k) hechos.add(k);
    creditos += creditosDe(c);
  }
  const creditosBase = creditos;
  const totalMalla = cursos.reduce((s, c) => s + creditosDe(c), 0);

  let restantes = cursos.filter((c) => c.estado === 'pendiente' || c.estado === 'reprobado');
  const creditosRestantes = restantes.reduce((s, c) => s + creditosDe(c), 0);
  const influencia = calcularInfluencia(restantes, porCodigo);
  const inicio = cursando.length ? semActual + 1 : semActual;
  const plan = [];
  let guarda = 0;

  while (restantes.length && guarda < 80) {
    guarda += 1;
    const disponibles = restantes.filter(
      (c) => evaluarRequisitos(c, hechos, creditos, porCodigo).elegible,
    );
    if (!disponibles.length) break;
    disponibles.sort((a, b) => {
      const sa = aNumero(a.semestre, 1), sb = aNumero(b.semestre, 1);
      if (sa !== sb) return sa - sb;
      const ia = influencia.get(normCodigo(a.codigo)) || 0;
      const ib = influencia.get(normCodigo(b.codigo)) || 0;
      if (ib !== ia) return ib - ia;
      const ca = creditosDe(a), cb = creditosDe(b);
      if (cb !== ca) return cb - ca;
      return String(a.nombre).localeCompare(String(b.nombre), 'es');
    });
    const elegidos = [];
    let usado = 0;
    for (const c of disponibles) {
      const cr = creditosDe(c);
      if (usado + cr <= tope) {
        elegidos.push(c);
        usado += cr;
      }
    }
    if (!elegidos.length) break;
    const idsElegidos = new Set(elegidos.map((c) => c.id));
    for (const c of elegidos) {
      const k = normCodigo(c.codigo);
      if (k) hechos.add(k);
      creditos += creditosDe(c);
    }
    restantes = restantes.filter((c) => !idsElegidos.has(c.id));
    plan.push({
      numero: inicio + plan.length,
      cursos: elegidos.map((c) => ({
        id: c.id,
        codigo: c.codigo,
        nombre: c.nombre,
        creditos: creditosDe(c),
        semestreMalla: aNumero(c.semestre, 1),
      })),
      creditos: usado,
      creditosAcumulados: creditos,
    });
  }

  const sinPlan = restantes.map((c) => {
    const req = evaluarRequisitos(c, hechos, creditos, porCodigo);
    const razones = [];
    if (req.faltanPrereqs.length) razones.push(`Prerrequisito${req.faltanPrereqs.length > 1 ? 's' : ''} sin resolver: ${req.faltanPrereqs.map((p) => p.codigo).join(', ')}`);
    if (req.faltanCreditos > 0) razones.push(`Faltan ${req.faltanCreditos} créditos aprobados (tiene ${creditos})`);
    const cr = creditosDe(c);
    if (cr > tope) razones.push(`El ramo tiene ${cr} créditos y el tope por semestre es ${tope}`);
    if (!razones.length) razones.push('No se pudo ubicar en el plan (revisa ciclos o datos del ramo)');
    return { curso: c, razones };
  });

  return {
    plan,
    sinPlan,
    tope,
    semestreActual: semActual,
    inicio,
    creditosBase,
    creditosFinales: creditos,
    creditosRestantes,
    creditosSinPlan: restantes.reduce((s, c) => s + creditosDe(c), 0),
    totalMalla,
    semestresEstimados: plan.length,
    cursosEnCurso: cursando.map((c) => ({ codigo: c.codigo, nombre: c.nombre, creditos: creditosDe(c) })),
    creditosEnCurso: cursando.reduce((s, c) => s + creditosDe(c), 0),
    hayCursando: cursando.length > 0,
    completo: restantes.length === 0,
    creditosAprobados: aprobados.reduce((s, c) => s + creditosDe(c), 0),
  };
}
