// Lector de mallas en formato "tarjetas" (p. ej. el "Avance de Malla" de la UTEM):
// una grilla de tarjetas de colores, una columna por semestre. Cada tarjeta trae
// código, nombre y créditos (SCT). El color indica el estado del ramo.
// Este módulo no depende del navegador: trabaja sobre datos de píxeles (RGBA).

export const ESTADO_POR_COLOR = { 1: 'aprobado', 2: 'pendiente', 3: 'reprobado', 4: 'cursando' };

/** 1 = verde (aprobado), 2 = amarillo (pendiente), 3 = rojo (reprobado), 4 = celeste (cursando), 0 = otro. */
export function clasificarPixel(r, g, b) {
  if (g >= 200 && g - r >= 50 && g - b >= 10) return 1;
  if (r >= 230 && g >= 215 && b <= 185 && r - b >= 55) return 2;
  if (r >= 235 && g <= 200 && r - g >= 45 && r - b >= 45) return 3;
  if (b >= 244 && g >= 225 && r >= 205 && b - r >= 8 && b - r <= 45) return 4;
  return 0;
}

function correrRuns(valores, umbral, minLargo, holgura = 1) {
  const runs = [];
  let inicio = -1;
  let ultimoAlto = -1;
  for (let i = 0; i <= valores.length; i++) {
    const alto = i < valores.length && valores[i] > umbral;
    if (alto) {
      if (inicio < 0) inicio = i;
      ultimoAlto = i;
    } else if (inicio >= 0 && (i >= valores.length || i - ultimoAlto > holgura)) {
      if (ultimoAlto - inicio + 1 >= minLargo) runs.push([inicio, ultimoAlto]);
      inicio = -1;
    }
  }
  return runs;
}

/**
 * Busca la grilla de tarjetas de colores en una imagen.
 * Devuelve [] si no parece una malla de tarjetas.
 * @param {{data: Uint8ClampedArray|Uint8Array, width: number, height: number}} img
 * @returns {{col:number, fila:number, x:number, y:number, w:number, h:number, estado:string}[]}
 */
export function detectarTarjetas(img) {
  const { data, width, height } = img;
  if (!data || width < 300 || height < 200) return [];
  const paso = Math.max(1, Math.round(Math.max(width, height) / 1600));
  const mw = Math.floor(width / paso);
  const mh = Math.floor(height / paso);
  const mascara = new Uint8Array(mw * mh);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const i = ((y * paso) * width + (x * paso)) * 4;
      mascara[y * mw + x] = clasificarPixel(data[i], data[i + 1], data[i + 2]);
    }
  }

  const porColumna = new Array(mw).fill(0);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) if (mascara[y * mw + x]) porColumna[x] += 1;
  }
  const maxCol = Math.max(...porColumna);
  if (maxCol < mh * 0.12) return [];
  const columnas = correrRuns(porColumna, maxCol * 0.03, Math.max(6, Math.round(mw * 0.04)), 1);
  if (columnas.length < 3 || columnas.length > 16) return [];

  const candidatas = [];
  columnas.forEach(([cx0, cx1], idx) => {
    const ancho = cx1 - cx0 + 1;
    const porFila = new Array(mh).fill(0);
    for (let y = 0; y < mh; y++) {
      let n = 0;
      for (let x = cx0; x <= cx1; x++) if (mascara[y * mw + x]) n += 1;
      porFila[y] = n;
    }
    const filas = correrRuns(porFila, ancho * 0.2, 4, 2);
    for (const [fy0, fy1] of filas) candidatas.push({ idx, cx0, cx1, fy0, fy1 });
  });
  if (candidatas.length < 6) return [];

  // Las cabeceras de semestre son más bajas que las tarjetas: se descartan.
  const altos = candidatas.map((c) => c.fy1 - c.fy0 + 1).sort((a, b) => a - b);
  const mediana = altos[Math.floor(altos.length / 2)];
  const tarjetas = candidatas.filter((c) => (c.fy1 - c.fy0 + 1) >= mediana * 0.6);
  if (tarjetas.length < 6) return [];

  const salida = [];
  const contadorPorColumna = new Map();
  tarjetas.sort((a, b) => a.idx - b.idx || a.fy0 - b.fy0);
  for (const t of tarjetas) {
    const w = t.cx1 - t.cx0 + 1;
    const h = t.fy1 - t.fy0 + 1;
    const conteo = [0, 0, 0, 0, 0];
    const mx = Math.round(w * 0.15);
    const my = Math.round(h * 0.15);
    for (let y = t.fy0 + my; y <= t.fy1 - my; y++) {
      for (let x = t.cx0 + mx; x <= t.cx1 - mx; x++) conteo[mascara[y * mw + x]] += 1;
    }
    let mejor = 1;
    for (let k = 2; k <= 4; k++) if (conteo[k] > conteo[mejor]) mejor = k;
    const fila = (contadorPorColumna.get(t.idx) || 0) + 1;
    contadorPorColumna.set(t.idx, fila);
    salida.push({
      col: t.idx + 1,
      fila,
      x: t.cx0 * paso,
      y: t.fy0 * paso,
      w: w * paso,
      h: h * paso,
      estado: ESTADO_POR_COLOR[mejor],
    });
  }
  return salida;
}

// ---------- Texto de una tarjeta ----------

const A_DIGITO = { O: '0', Q: '0', D: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6' };

// Los códigos terminan en dígitos (o X en electivos). Si el OCR confunde una letra con un
// dígito en esa parte, se corrige: PPSBODO4 -> PPSB0004.
function corregirCodigo(token) {
  const chars = token.split('');
  const desde = chars.length >= 8 ? chars.length - 4 : chars.length - 3;
  for (let i = desde; i < chars.length; i++) {
    if (A_DIGITO[chars[i]]) chars[i] = A_DIGITO[chars[i]];
  }
  return chars.join('');
}

// A veces el OCR agrega un carácter de más dentro del código (PPSBO0004 en vez de PPSB0004).
function quitarSobrante(token) {
  if (token.length !== 9) return token;
  for (let i = 4; i <= 5; i++) {
    if (A_DIGITO[token[i]] || token[i] === '0') return token.slice(0, i) + token.slice(i + 1);
  }
  return token;
}

function pareceCodigo(token) {
  if (token.length < 7 || token.length > 8) return false;
  if (!/^[A-Z]{3,5}[A-Z0-9]{3,5}$/.test(token)) return false;
  const cola = token.slice(-3);
  return /^[0-9XOQDILSBZG]{3}$/.test(cola) && /[0-9X]/.test(cola);
}

const INSIGNIAS = /^(A\/C|AC|A|R|I|RAP|C|Q|1|\|)$/i;
const RUIDO = /^Q[A-Za-z]?$/i; // ícono de lupa que el OCR lee como Q, Qa
const NOTA = /^[1-7][.,][0-9]$/;

/**
 * Interpreta el texto leído (OCR) de una sola tarjeta.
 * @returns {{codigo:string, nombre:string, creditos:number|null, codigoDetectado:boolean}}
 */
export function interpretarTextoTarjeta(texto) {
  const lineas = String(texto || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[“”"_]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  let creditos = null;
  let idxSct = -1;
  for (let i = lineas.length - 1; i >= 0; i--) {
    const m = lineas[i].match(/s\s*c\s*[tf]\s*[A-Za-z:.]?\s*([0-9]{1,2})(?![0-9])/i)
      || lineas[i].match(/s\s*c\s*[tf]\s*([éèÉÈ])/i)
      || lineas[i].match(/\bs[cer]{1,2}[tfr]\s*([0-9]{1,2}|[éèÉÈ])/i);
    if (m) {
      const v = /[éèÉÈ]/.test(m[1]) ? 6 : Number(m[1]);
      if (v >= 1 && v <= 30) { creditos = v; idxSct = i; break; }
    }
  }

  let codigo = '';
  let idxCodigo = -1;
  for (let i = 0; i < lineas.length && !codigo; i++) {
    for (const crudo of lineas[i].split(' ')) {
      const token = quitarSobrante(crudo.toUpperCase().replace(/[^A-Z0-9]/g, ''));
      if (pareceCodigo(token)) { codigo = corregirCodigo(token); idxCodigo = i; break; }
    }
  }

  const desde = idxCodigo >= 0 ? idxCodigo + 1 : 0;
  const hasta = idxSct >= 0 ? idxSct : lineas.length;
  const partes = [];
  for (let i = desde; i < hasta; i++) {
    const filtro = idxCodigo >= 0 ? RUIDO : INSIGNIAS;
    const tokens = lineas[i].split(' ').filter((t) => t && !filtro.test(t) && !NOTA.test(t));
    // El número romano al final (I, II) suele leerse como una o dos barras: «GENERAL |».
    while (tokens.length && /^\|+$/.test(tokens[0])) tokens.shift();
    if (tokens.length > 1 && /^\|{1,3}$/.test(tokens[tokens.length - 1])) {
      tokens[tokens.length - 1] = 'I'.repeat(tokens[tokens.length - 1].length);
    }
    const limpia = tokens.join(' ').replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9 .'-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (limpia.replace(/[^A-Za-zÁÉÍÓÚÑ]/g, '').length >= 2) partes.push(limpia);
  }
  const nombre = partes.join(' ').replace(/\s+/g, ' ').trim();

  return { codigo, nombre, creditos, codigoDetectado: Boolean(codigo) };
}

/** Arma los cursos finales a partir de las tarjetas detectadas y el texto leído de cada una. */
export function construirCursos(tarjetas, textos) {
  const cursos = [];
  let auto = 0;
  tarjetas.forEach((t, i) => {
    const r = interpretarTextoTarjeta(textos[i] || '');
    let codigo = r.codigo;
    let autogenerado = false;
    if (!codigo) {
      auto += 1;
      codigo = `RAMO${String(auto).padStart(2, '0')}`;
      autogenerado = true;
    }
    cursos.push({
      codigo,
      nombre: r.nombre,
      nombreDetectado: Boolean(r.nombre),
      creditos: r.creditos ?? 4,
      creditosDetectados: r.creditos != null,
      semestre: t.col,
      semestreDetectado: true,
      prereqs: [],
      estado: t.estado,
      codigoAutogenerado: autogenerado,
      origen: 'tarjetas',
    });
  });
  return cursos;
}
