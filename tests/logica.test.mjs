import test from 'node:test';
import assert from 'node:assert/strict';
import { crearMallaDemo } from '../js/demo.js';
import {
  calcularMetricas, semestreActual, evaluarMalla, cursosDisponibles, cupoDisponible,
  seleccionValida, creditosSeleccion, armarSemestreAutomatico, simularSeleccion,
  creaCiclo, prereqsDesconocidos, hitosDeCreditos, simularRuta, motivoBloqueo,
  buscaCursoPorCodigo, evaluarRequisitos, normCodigo, indexarPorCodigo,
} from '../js/logica.js';

function mini(cursos, extra = {}) {
  return {
    version: 1,
    meta: { carrera: 'Test', institucion: '', esDemo: false, documento: null },
    ajustes: { topeCreditos: 20, semestreActual: 'auto', ...(extra.ajustes || {}) },
    cursos,
    seleccion: extra.seleccion || [],
  };
}
function c(id, codigo, creditos, semestre, prereqs = [], estado = 'pendiente', creditosMin = 0) {
  return { id, codigo, nombre: `Ramo ${codigo}`, creditos, semestre, prereqs, creditosMin, estado };
}

test('métricas de la malla de ejemplo', () => {
  const m = crearMallaDemo();
  const met = calcularMetricas(m);
  assert.equal(m.cursos.length, 45);
  assert.equal(met.totalCreditos, 195);
  assert.equal(met.creditosAprobados, 66);
  assert.equal(met.creditosCursando, 9);
  assert.equal(met.creditosPendientes, 120);
  assert.equal(met.creditosRestantes, 129);
  assert.equal(met.porcentaje, 34);
  assert.equal(met.semestreActual, 4);
  assert.equal(met.tope, 24);
});

test('semestre actual auto y manual', () => {
  const m = mini([
    c('1', 'A', 4, 1, [], 'aprobado'),
    c('2', 'B', 4, 3, [], 'pendiente'),
    c('3', 'C', 4, 2, [], 'pendiente'),
    c('4', 'D', 4, 5, [], 'cursando'),
  ]);
  assert.equal(semestreActual(m), 5); // manda el ramo en curso
  const m2 = { ...m, ajustes: { ...m.ajustes, semestreActual: 2 } };
  assert.equal(semestreActual(m2), 2);
  const todosAprobados = mini([c('1', 'A', 4, 3, [], 'aprobado')]);
  assert.equal(semestreActual(todosAprobados), 3);
});

test('disponibles, bloqueados y adelantables en la demo', () => {
  const m = crearMallaDemo();
  const ev = evaluarMalla(m);
  const disp = cursosDisponibles(m, ev);
  const codigos = disp.map((e) => e.curso.codigo).sort();
  assert.deepEqual(codigos, ['COM401', 'ICI401', 'ICI502', 'ICI503', 'ICI601', 'ICI703', 'MAT401', 'OPT501', 'OPT701', 'OPT801', 'OPT901', 'OPT902'].sort());
  const adelantables = disp.filter((e) => e.esAdelantable).map((e) => e.curso.codigo).sort();
  assert.deepEqual(adelantables, ['ICI502', 'ICI503', 'ICI601', 'ICI703', 'OPT501', 'OPT701', 'OPT801', 'OPT901', 'OPT902'].sort());

  // Un ramo en curso NO desbloquea PRG501.
  const prg501 = ev.evaluaciones.get('demo-21');
  assert.equal(prg501.disponible, false);
  assert.deepEqual(prg501.faltanPrereqs.map((p) => p.codigo), ['PRG401']);
  assert.match(motivoBloqueo(prg501), /Falta PRG401/);

  // Práctica I: prereqs OK pero faltan créditos (66 de 80).
  const practica = ev.evaluaciones.get('demo-30');
  assert.equal(practica.disponible, false);
  assert.equal(practica.faltanPrereqs.length, 0);
  assert.equal(practica.faltanCreditos, 14);
  assert.match(motivoBloqueo(practica), /Faltan 14 cr aprobados/);

  // Taller de Titulación I: le falta prerrequisito y créditos.
  const taller = ev.evaluaciones.get('demo-34');
  assert.equal(taller.faltanCreditos, 54);
  assert.equal(taller.faltanPrereqs.length, 1);
  assert.match(motivoBloqueo(taller), /Falta PRG501 · Faltan 54 cr aprobados/);
});

test('influencia: cuántos ramos desbloquea un ramo', () => {
  const m = crearMallaDemo();
  const ev = evaluarMalla(m);
  // PRG501 desbloquea ICI602, ICI704, ICI803, ICI902, ICI801, ICI901 e ICI1001 (directa o transitivamente).
  assert.equal(ev.influencia.get('PRG501'), 7);
  assert.equal(ev.influencia.get('ICI601'), 1);
  assert.equal(ev.influencia.get('MAT401'), 0);
  // La influencia se calcula sobre ramos pendientes; un ramo aprobado no aparece en el mapa.
  assert.equal(ev.influencia.get('MAT101'), undefined);
});

test('cupo, selección válida y armar automático respetan el tope', () => {
  const m = crearMallaDemo();
  const { tope, enCurso, cupo } = cupoDisponible(m);
  assert.equal(tope, 24);
  assert.equal(enCurso, 9);
  assert.equal(cupo, 15);
  const ev = evaluarMalla(m);
  const arma = armarSemestreAutomatico(m, ev);
  assert.ok(arma.length > 0);
  const usados = creditosSeleccion(m, arma);
  assert.ok(usados <= cupo, `usados ${usados} <= cupo ${cupo}`);
  for (const id of arma) assert.ok(ev.evaluaciones.get(id).disponible);

  // Selección con basura: se filtran ids inválidos, aprobados, en curso, bloqueados y duplicados.
  const conBasura = { ...m, seleccion: ['demo-16', 'demo-16', 'demo-01', 'demo-17', 'demo-21', 'no-existe'] };
  const valida = seleccionValida(conBasura, ev);
  assert.deepEqual(valida, ['demo-16']);
});

test('simularSelección: créditos y ramos desbloqueados', () => {
  const m = mini([
    c('1', 'A', 5, 1, [], 'aprobado'),
    c('2', 'B', 4, 2, ['A']),
    c('3', 'C', 4, 2, ['A']),
    c('4', 'D', 4, 3, ['B'], 'pendiente', 13),
    c('5', 'E', 4, 3, ['B']),
  ], { ajustes: { topeCreditos: 20 } });
  const ev = evaluarMalla(m);
  const disp = cursosDisponibles(m, ev).map((e) => e.curso.id).sort();
  assert.deepEqual(disp, ['2', '3']);
  // Aprobando solo B: 9 créditos. Se desbloquea E (solo pide B); D aún no (pide 13 cr).
  const sim = simularSeleccion(m, ['2'], ev);
  assert.equal(sim.creditosDespues, 9);
  assert.deepEqual(sim.desbloqueados.map((x) => x.id), ['5']);
  // Aprobando B y C: 13 créditos y se desbloquean D y E.
  const sim2 = simularSeleccion(m, ['2', '3'], ev);
  assert.equal(sim2.creditosDespues, 13);
  assert.deepEqual(sim2.desbloqueados.map((x) => x.id).sort(), ['4', '5']);
  assert.equal(sim2.creditosSeleccion, 8);
});

test('créditos mínimos solo cuentan aprobados', () => {
  const m = mini([
    c('1', 'A', 6, 1, [], 'aprobado'),
    c('2', 'B', 6, 1, [], 'cursando'),
    c('3', 'C', 4, 2, [], 'pendiente', 10),
  ]);
  const ev = evaluarMalla(m);
  const evC = ev.evaluaciones.get('3');
  assert.equal(evC.faltanCreditos, 4);
  assert.equal(evC.disponible, false);
  const aprob = evaluarRequisitos(m.cursos[2], new Set(['B']), 12, indexarPorCodigo(m.cursos));
  assert.equal(aprob.elegible, true);
});

test('creaCiclo detecta ciclos directos e indirectos', () => {
  const cursos = [
    c('1', 'A', 4, 1, []),
    c('2', 'B', 4, 2, ['A']),
    c('3', 'C', 4, 3, ['B']),
  ];
  assert.equal(creaCiclo(cursos, cursos[0], ['C']), true);
  assert.equal(creaCiclo(cursos, cursos[0], ['B']), true);
  assert.equal(creaCiclo(cursos, cursos[0], ['A']), true);
  assert.equal(creaCiclo(cursos, cursos[2], ['A', 'B']), false);
  assert.equal(creaCiclo(cursos, cursos[1], ['A']), false);
  // Editar un ramo manteniendo sus propios prerequisitos no es ciclo.
  assert.equal(creaCiclo(cursos, cursos[1], ['A']), false);
});

test('prereqs desconocidos e hitos', () => {
  const m = mini([
    c('1', 'A', 6, 1, [], 'aprobado'),
    c('2', 'B', 4, 2, ['A', 'ZZ9']),
    c('3', 'C', 4, 2, ['A'], 'pendiente', 10),
    c('4', 'D', 4, 2, ['A'], 'pendiente', 6),
  ]);
  const desc = prereqsDesconocidos(m);
  assert.equal(desc.length, 1);
  assert.equal(desc[0].curso.codigo, 'B');
  assert.deepEqual(desc[0].codigos, ['ZZ9']);
  const ev = evaluarMalla(m);
  const hitos = hitosDeCreditos(m, ev);
  assert.deepEqual(hitos.map((h) => [h.curso.codigo, h.minimo, h.faltan, h.disponible]), [
    ['D', 6, 0, true],
    ['C', 10, 4, false],
  ]);
});

test('simularRuta en la demo termina toda la malla', () => {
  const m = crearMallaDemo();
  const r = simularRuta(m);
  assert.equal(r.completo, true);
  assert.equal(r.sinPlan.length, 0);
  assert.equal(r.inicio, 5); // hay ramos en curso: parte el semestre siguiente
  assert.equal(r.creditosBase, 75);
  assert.equal(r.creditosFinales, 195);
  assert.equal(r.totalMalla, 195);
  const enPlan = r.plan.flatMap((p) => p.cursos.map((x) => x.codigo));
  assert.equal(enPlan.length, 28); // 45 - 15 aprobados - 2 en curso
  assert.equal(new Set(enPlan).size, enPlan.length);
  for (const p of r.plan) assert.ok(p.creditos <= r.tope, `semestre ${p.numero} usa ${p.creditos}`);
  // Ningún ramo antes de sus prerrequisitos.
  const pos = new Map();
  r.plan.forEach((p, i) => p.cursos.forEach((x) => pos.set(x.codigo, i)));
  for (const c0 of m.cursos) {
    for (const pre of c0.prereqs) {
      if (pos.has(c0.codigo) && pos.has(pre)) assert.ok(pos.get(pre) < pos.get(c0.codigo), `${pre} antes que ${c0.codigo}`);
    }
  }
  assert.equal(pos.has('EST401'), false); // en curso, no se planifica
  assert.equal(pos.has('PRG401'), false);
});

test('simularRuta: sin en curso parte en el semestre actual; detecta ramos imposibles', () => {
  const m = mini([
    c('1', 'A', 4, 1, [], 'aprobado'),
    c('2', 'B', 4, 1, [], 'pendiente'),
    c('3', 'C', 4, 2, ['B']),
    c('4', 'D', 4, 2, ['X9']), // prerrequisito inexistente: queda fuera
    c('5', 'E', 30, 2, []), // pesa más que el tope (20): queda fuera
  ], { ajustes: { topeCreditos: 20 } });
  const r = simularRuta(m);
  assert.equal(r.completo, false);
  assert.equal(r.inicio, 1);
  assert.equal(r.plan.length, 2);
  assert.deepEqual(r.plan[0].cursos.map((x) => x.codigo), ['B']);
  assert.equal(r.creditosRestantes, 42); // todo lo pendiente: B(4)+C(4)+D(4)+E(30)
  assert.equal(r.creditosSinPlan, 34); // D y E quedaron fuera del plan
  const sin = Object.fromEntries(r.sinPlan.map((x) => [x.curso.codigo, x.razones.join(' ')]));
  assert.match(sin.D, /X9/);
  assert.match(sin.E, /tope/);
});

test('buscaCursoPorCodigo y normalización', () => {
  const cursos = [c('1', 'mat101', 4, 1), c('2', 'FIS-201', 4, 2)];
  assert.equal(buscaCursoPorCodigo(cursos, ' MAT101 ').id, '1');
  assert.equal(buscaCursoPorCodigo(cursos, 'fis-201').id, '2');
  assert.equal(buscaCursoPorCodigo(cursos, 'NOPE'), null);
  assert.equal(normCodigo('  ab 12 '), 'AB12');
});
