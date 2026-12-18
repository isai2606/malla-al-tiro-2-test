import test from 'node:test';
import assert from 'node:assert/strict';
import { clasificarPixel, detectarTarjetas, interpretarTextoTarjeta, construirCursos } from '../js/tarjetas.js';

test('clasifica los colores de las tarjetas', () => {
  assert.equal(clasificarPixel(150, 235, 205), 1); // verde: aprobado
  assert.equal(clasificarPixel(250, 235, 150), 2); // amarillo: pendiente
  assert.equal(clasificarPixel(250, 170, 170), 3); // rojo: reprobado
  assert.equal(clasificarPixel(235, 243, 250), 4); // celeste: cursando
  assert.equal(clasificarPixel(255, 255, 255), 0); // blanco: fondo
});

test('interpreta el texto de una tarjeta', () => {
  const r = interpretarTextoTarjeta('A/C 4,9\nNIVB9010\nHABILIDADES DE\nRAZONAMIENTO LOGICO\nSCT 4\n');
  assert.equal(r.codigo, 'NIVB9010');
  assert.equal(r.nombre, 'HABILIDADES DE RAZONAMIENTO LOGICO');
  assert.equal(r.creditos, 4);
});

test('corrige confusiones típicas del OCR', () => {
  assert.equal(interpretarTextoTarjeta('PPSBO0004\nTALLER\nSCT 4').codigo, 'PPSB0004'); // letra de más
  assert.equal(interpretarTextoTarjeta('INFB6O61\nANALISIS\nSCT6').codigo, 'INFB6061'); // O por 0
  assert.equal(interpretarTextoTarjeta('INFB6040\nLENGUAJES\nSCTE6').creditos, 6); // SCTE6
  assert.equal(interpretarTextoTarjeta('PPSEXXXX\nELECTIVO DE FORMACION\nGENERAL |\nSCT 2').nombre, 'ELECTIVO DE FORMACION GENERAL I');
});

test('entiende los electivos y créditos grandes', () => {
  const r = interpretarTextoTarjeta('INFB900\nPRACTICA PROFESIONAL\nSCT 22');
  assert.equal(r.codigo, 'INFB900');
  assert.equal(r.creditos, 22);
});

function imagenSintetica(colores) {
  const width = 1200;
  const height = 800;
  const data = new Uint8Array(width * height * 4).fill(255);
  const pintar = (x0, y0, w, h, [r, g, b]) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * width + x) * 4;
        data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
      }
    }
  };
  colores.forEach((columna, c) => {
    pintar(40 + c * 280, 30, 250, 30, [235, 243, 250]); // cabecera de semestre (más baja)
    columna.forEach((color, f) => pintar(40 + c * 280, 90 + f * 120, 250, 100, color));
  });
  return { data, width, height };
}

test('detecta una grilla de tarjetas y su estado por color', () => {
  const V = [150, 235, 205];
  const A = [250, 235, 150];
  const R = [250, 170, 170];
  const img = imagenSintetica([[V, V, A], [V, R], [A, A, A]]);
  const t = detectarTarjetas(img);
  assert.equal(t.length, 8);
  assert.deepEqual(t.map((x) => x.col), [1, 1, 1, 2, 2, 3, 3, 3]);
  assert.equal(t.find((x) => x.col === 2 && x.fila === 2).estado, 'reprobado');
  assert.equal(t.find((x) => x.col === 3 && x.fila === 1).estado, 'pendiente');
});

test('una imagen sin tarjetas no se interpreta como malla', () => {
  const data = new Uint8Array(800 * 600 * 4).fill(255);
  assert.deepEqual(detectarTarjetas({ data, width: 800, height: 600 }), []);
});

test('arma los cursos con semestre, estado y créditos', () => {
  const cursos = construirCursos(
    [{ col: 2, fila: 1, estado: 'aprobado' }, { col: 5, fila: 3, estado: 'cursando' }],
    ['MATC8021\nCALCULO DIFERENCIAL\nSCT 6', 'sin codigo legible'],
  );
  assert.equal(cursos[0].semestre, 2);
  assert.equal(cursos[0].estado, 'aprobado');
  assert.equal(cursos[0].creditos, 6);
  assert.equal(cursos[1].codigoAutogenerado, true);
  assert.equal(cursos[1].estado, 'cursando');
});
