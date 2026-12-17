import test from 'node:test';
import assert from 'node:assert/strict';
import { parsearPaginas } from '../js/parser.js';

// Ayudante: construye una página de 1000 x 1414 a partir de items con posición.
function pagina(items, ancho = 1000, alto = 1414) {
  return { ancho, alto, items: items.map((l) => ({ ...l })) };
}

test('layout de columnas (cajas por semestre)', () => {
  const items = [];
  const cols = [60, 390, 720];
  const filasY = [120, 320, 520];
  const semestres = [
    [['MAT101', 'Cálculo I', '6', ''], ['FIS101', 'Física I', '5', ''], ['PRG101', 'Programación I', '4', '']],
    [['MAT201', 'Cálculo II', '6', 'MAT101'], ['FIS201', 'Física II', '5', 'FIS101, MAT101'], ['PRG201', 'Programación II', '4', 'PRG101']],
    [['MAT301', 'Cálculo III', '5', 'MAT201'], ['ICI301', 'Arquitectura', '4', 'PRG301'], ['ICI302', 'Redes', '5', 'ICI301']],
  ];
  semestres.forEach((columna, c) => {
    columna.forEach(([cod, nom, cr, pre], f) => {
      const x = cols[c];
      const y = filasY[f];
      items.push({ text: cod, x, y, w: cod.length * 8, h: 14 });
      items.push({ text: nom, x, y: y + 24, w: nom.length * 7, h: 13 });
      items.push({ text: cr, x: x + 120, y, w: 10, h: 14 });
      if (pre) items.push({ text: `Prerreq: ${pre}`, x, y: y + 50, w: 90, h: 11 });
    });
  });
  const res = parsearPaginas([pagina(items)], { esOcr: false });
  assert.equal(res.layout, 'columnas');
  const porCod = Object.fromEntries(res.cursos.map((c) => [c.codigo, c]));
  assert.equal(res.cursos.length, 9);
  assert.equal(porCod.MAT101.semestre, 1);
  assert.equal(porCod.MAT201.semestre, 2);
  assert.equal(porCod.ICI302.semestre, 3);
  assert.equal(porCod.MAT101.creditos, 6);
  assert.equal(porCod.FIS201.nombre, 'Física II');
  assert.deepEqual(porCod.FIS201.prereqs, ['FIS101', 'MAT101']);
  assert.equal(porCod.MAT101.nombre, 'Cálculo I');
  assert.deepEqual(porCod.MAT101.prereqs, []);
  assert.equal(porCod.ICI301.nombre, 'Arquitectura');
  assert.deepEqual(porCod.ICI301.prereqs, ['PRG301']);
});

test('layout de tabla con cabecera', () => {
  const filas = [
    ['Semestre', 'Código', 'Asignatura', 'Créditos', 'Prerrequisitos'],
    ['1', 'MAT101', 'Cálculo I', '6', ''],
    ['1', 'PRG101', 'Programación I', '4', ''],
    ['2', 'MAT201', 'Cálculo II', '6', 'MAT101'],
    ['2', 'PRG201', 'Programación II', '4', 'PRG101'],
    ['3', 'MAT301', 'Cálculo III', '5', 'MAT201'],
  ];
  const xs = [40, 150, 280, 620, 740];
  const items = [];
  filas.forEach((fila, i) => {
    fila.forEach((txt, j) => {
      if (!txt) return;
      items.push({ text: txt, x: xs[j], y: 100 + i * 30, w: txt.length * 7, h: 13 });
    });
  });
  const res = parsearPaginas([pagina(items)], { esOcr: false });
  assert.equal(res.layout, 'tabla');
  assert.equal(res.cursos.length, 5);
  const porCod = Object.fromEntries(res.cursos.map((c) => [c.codigo, c]));
  assert.equal(porCod.MAT201.semestre, 2);
  assert.equal(porCod.MAT201.creditos, 6);
  assert.deepEqual(porCod.MAT201.prereqs, ['MAT101']);
  assert.equal(porCod.PRG101.nombre, 'Programación I');
  assert.deepEqual(porCod.PRG101.prereqs, []);
  assert.equal(porCod.MAT301.nombre, 'Cálculo III');
});

test('layout de lista con encabezados de semestre', () => {
  const items = [];
  const lineas = [
    ['PRIMER SEMESTRE', 60, 80],
    ['MAT101  Cálculo I  6', 60, 110],
    ['PRG101  Programación I  4', 60, 140],
    ['SEGUNDO SEMESTRE', 60, 190],
    ['MAT201  Cálculo II  6  Prerreq: MAT101', 60, 220],
    ['PRG201  Programación II  4  Requisito: PRG101', 60, 250],
  ];
  for (const [t, x, y] of lineas) items.push({ text: t, x, y, w: t.length * 7, h: 13 });
  const res = parsearPaginas([pagina(items)], { esOcr: false });
  assert.equal(res.layout, 'lista');
  const porCod = Object.fromEntries(res.cursos.map((c) => [c.codigo, c]));
  assert.equal(res.cursos.length, 4);
  assert.equal(porCod.MAT101.semestre, 1);
  assert.equal(porCod.MAT201.semestre, 2);
  assert.equal(porCod.MAT201.creditos, 6);
  assert.deepEqual(porCod.MAT201.prereqs, ['MAT101']);
  assert.deepEqual(porCod.PRG201.prereqs, ['PRG101']);
});

test('código pegado al nombre en columnas apretadas no pierde el nombre', () => {
  const items = [];
  const cols = [40, 370, 700];
  const semestres = [
    [['MAT101', 'Cálculo I', 6, ''], ['PRG101', 'Programación I', 4, '']],
    [['MAT201', 'Cálculo II', 6, 'MAT101'], ['FIS201', 'Física II', 5, 'FIS101']],
    [['MAT301', 'Cálculo III', 6, 'MAT201'], ['ICI301', 'Redes', 4, 'PRG201']],
  ];
  semestres.forEach((columna, c) => {
    columna.forEach(([cod, nom, cr, pre], f) => {
      const x = cols[c];
      const y = 120 + f * 170;
      // El código mide exactamente lo mismo que el ancho que lo separa del nombre: quedan pegados.
      items.push({ text: cod, x, y, w: 58, h: 12 });
      items.push({ text: nom, x: x + 58, y: y + 1, w: nom.length * 7.5, h: 11 });
      items.push({ text: `${cr} créditos`, x: x + 58, y: y + 18, w: 50, h: 9 });
      if (pre) items.push({ text: `Prerrequisito: ${pre}`, x: x + 58, y: y + 32, w: 95, h: 9 });
    });
  });
  const res = parsearPaginas([pagina(items)], { esOcr: false });
  assert.equal(res.layout, 'columnas');
  assert.equal(res.cursos.length, 6);
  const porCod = Object.fromEntries(res.cursos.map((c) => [c.codigo, c]));
  assert.equal(porCod.MAT101.nombre, 'Cálculo I');
  assert.equal(porCod.MAT201.nombre, 'Cálculo II');
  assert.equal(porCod.PRG101.nombre, 'Programación I');
  assert.equal(porCod.MAT201.semestre, 2);
  assert.equal(porCod.MAT201.creditos, 6);
  assert.deepEqual(porCod.MAT201.prereqs, ['MAT101']);
  assert.deepEqual(porCod.MAT101.prereqs, []);
});

test('texto corrido sin códigos (fallback) no explota', () => {
  const items = [
    { text: 'Malla curricular', x: 60, y: 60, w: 150, h: 20 },
    { text: 'Cálculo I', x: 80, y: 200, w: 80, h: 13 },
    { text: '6', x: 840, y: 200, w: 10, h: 13 },
  ];
  const res = parsearPaginas([pagina(items)], { esOcr: false });
  assert.ok(Array.isArray(res.cursos));
});
