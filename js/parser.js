// Parser de mallas curriculares: recibe páginas con "items" de texto y coordenadas
// (extraídas de un PDF o de OCR) y devuelve ramos candidatos.
// No toca el DOM: se puede probar en Node.

import { normCodigo } from './logica.js';
import { ES_FICHA_UNAB, analizarFichaUNAB } from './parser-ficha-unab.js';
const RE_CODIGO = /^[A-Z]{2,6}[-.]?\d{2,4}(?:[-.]?[A-Z]{1,2})?$/;
const RE_CODIGO_BUSCAR = /[A-Z]{2,6}[-.]?\d{2,4}(?:[-.]?[A-Z]{1,2})?/g;
const RE_ETIQ_PREREQ = /^(?:prerreq(?:uisitos?)?|prereq(?:uisitos?)?|pre-?req(?:uisitos?)?|req(?:uisitos?)?|requisitos?|prerrequisitos?|prerrequisito|requisito)[:.]?$/i;
const RE_ETIQ_CREDITO = /^(?:cr[eé]ditos?|creditos?|sct|cr\.?|crs\.?|cred\.?|créd\.?)[:.]?$/i;
const RE_ETIQ_EXTRA = /^(?:c[oó]d(?:igo)?|horas?|hrs?\.?|n[°º]|total|totales)$/i;

const PALABRAS_PAREJA_PROHIBIDAS = new Set([
  'TOTAL', 'TOTALES', 'SCT', 'CR', 'CRS', 'CREDITO', 'CREDITOS', 'CODIGO', 'SIGLA', 'CLAVE',
  'SEMESTRE', 'SEMESTRES', 'NIVEL', 'CICLO', 'ANIO', 'ANO', 'PAG', 'PAGINA', 'HORAS', 'HRS',
  'MALLA', 'CURRICULAR', 'CARRERA', 'UNIVERSIDAD', 'FACULTAD', 'ESCUELA', 'PLAN', 'VERSION',
  'PERIODO', 'AREA', 'LINEA', 'EJE', 'FORMACION', 'PRERREQUISITO', 'PRERREQUISITOS', 'REQUISITO',
  'REQUISITOS', 'APROBADOS', 'APROBADAS', 'MINIMOS', 'MINIMO', 'ELECTIVO', 'OBLIGATORIO',
  'PRACTICA', 'TALLER', 'RAMOS', 'CURSOS', 'ASIGNATURA', 'ASIGNATURAS', 'NOMBRE', 'TIPO',
]);

const PALABRAS_SEMESTRE = {
  primer: 1, primero: 1, segundo: 2, tercer: 3, tercero: 3, cuarto: 4, quinto: 5, sexto: 6,
  septimo: 7, setimo: 7, octavo: 8, noveno: 9, decimo: 10, undecimo: 11, duodecimo: 12,
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12,
};

export function normalizarTexto(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function limpiarToken(texto) {
  return String(texto ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/^[\s("'“”‘’\[¿¡]+|[\s)"'“”‘’\],.;:]+$/g, '');
}

function tokensDeItem(item) {
  const texto = String(item.text ?? '').replace(/\u00a0/g, ' ').trim();
  if (!texto) return [];
  const partes = texto.split(/\s+/).filter(Boolean);
  const base = { h: item.h, y: item.y, page: item.page, ocr: Boolean(item.ocr) };
  if (partes.length === 1) {
    return [{ ...base, text: texto, x: item.x, w: Math.max(1, item.w) }];
  }
  const out = [];
  const re = /\S+/g;
  let m;
  const total = texto.length;
  while ((m = re.exec(texto))) {
    const inicio = m.index;
    const len = m[0].length;
    out.push({
      ...base,
      text: m[0],
      x: item.x + (inicio / total) * item.w,
      w: Math.max(1, (len / total) * item.w),
    });
  }
  return out;
}

function normalizarPaginas(paginas) {
  return paginas.map((pg, idx) => {
    const anchoOriginal = pg.ancho || 1000;
    const factor = 1000 / anchoOriginal;
    const items = [];
    for (const it of pg.items || []) {
      const texto = String(it.text ?? '').replace(/\u00a0/g, ' ').trim();
      if (!texto) continue;
      const h = Math.max(2, (it.h || 10) * factor);
      items.push({
        text: texto,
        x: (it.x || 0) * factor,
        y: (it.y || 0) * factor,
        w: Math.max(1, (it.w || texto.length * (it.h || 10) * 0.55) * factor),
        h,
        page: idx,
        ocr: Boolean(it.ocr || pg.ocr),
      });
    }
    return { index: idx, ancho: 1000, alto: (pg.alto || 1414) * factor, items };
  });
}

function construirLineas(pagina) {
  const tokens = [];
  for (const item of pagina.items) tokens.push(...tokensDeItem(item));
  tokens.sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2) || a.x - b.x);
  const lineas = [];
  for (const t of tokens) {
    const cy = t.y + t.h / 2;
    let mejor = null;
    let mejorDist = Infinity;
    for (const l of lineas) {
      const dist = Math.abs(cy - l.cy);
      const tol = Math.max(3.2, 0.55 * Math.max(t.h, l.h));
      if (dist <= tol && dist < mejorDist) {
        mejor = l;
        mejorDist = dist;
      }
    }
    if (mejor) {
      mejor.tokens.push(t);
      mejor.cy = (mejor.cy * mejor.n + cy) / (mejor.n + 1);
      mejor.n += 1;
      mejor.h = Math.max(mejor.h, t.h);
    } else {
      lineas.push({ cy, n: 1, h: t.h, tokens: [t] });
    }
  }
  for (const l of lineas) {
    l.tokens.sort((a, b) => a.x - b.x);
    l.palabras = agruparPalabras(l.tokens);
    l.texto = l.palabras.map((p) => p.text).join(' ');
    l.y = Math.min(...l.palabras.map((p) => p.y));
    l.x0 = Math.min(...l.palabras.map((p) => p.x));
    l.x1 = Math.max(...l.palabras.map((p) => p.x + p.w));
    l.ocr = l.palabras.some((p) => p.ocr);
  }
  lineas.sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
  return lineas;
}

const RE_CODIGO_EXACTO = /^[A-Z]{2,6}[-.]?\d{2,4}(?:[-.]?[A-Z]{1,2})?$/;

function agruparPalabras(tokens) {
  const palabras = [];
  for (const t of tokens) {
    const texto = t.text.trim();
    if (!texto) continue;
    const ult = palabras[palabras.length - 1];
    const h = Math.max(t.h, ult?.h || 0);
    const gap = ult ? t.x - (ult.x + ult.w) : Infinity;
    // En tablas apretadas el código puede quedar pegado al nombre ("MAT101Cálculo I"):
    // si lo anterior es un código exacto y esto empieza con mayúscula, son palabras distintas.
    const pegadoACodigo = Boolean(ult) && RE_CODIGO_EXACTO.test(ult.text) && /^[A-ZÁÉÍÓÚÜÑ]/.test(texto);
    if (ult && !pegadoACodigo && gap <= 0.14 * h) {
      const x1 = Math.max(ult.x + ult.w, t.x + t.w);
      ult.text += texto;
      ult.w = x1 - ult.x;
      ult.h = Math.max(ult.h, t.h);
      ult.ocr = ult.ocr || t.ocr;
    } else {
      palabras.push({
        text: texto, x: t.x, w: Math.max(1, t.w), y: t.y, h: t.h, cy: t.y + t.h / 2,
        page: t.page, ocr: t.ocr,
      });
    }
  }
  return palabras;
}

// ---------- Códigos ----------

function corregirCodigoOcr(token) {
  const t = limpiarToken(token).toUpperCase().replace(/\|/g, 'I');
  if (!t) return null;
  if (RE_CODIGO.test(t)) return t;
  const m = t.match(/^([A-Z]{2,6}[-.]?)([0-9OILSB]{2,4})([A-Z]{0,2})$/);
  if (m && /\d/.test(m[2])) {
    const num = m[2].replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5');
    const cand = m[1] + num + m[3];
    if (RE_CODIGO.test(cand)) return cand;
  }
  // Segundo intento: el OCR confundió letras con números o viceversa (p. ej. "1C1401" = ICI401).
  // Probamos distintos cortes prefijo/número/sufijo y corregimos cada parte.
  const n = t.length;
  for (let p = 2; p <= 6; p++) {
    for (let d = 2; d <= 4; d++) {
      const s = n - p - d;
      if (s < 0 || s > 2) continue;
      const pre = t.slice(0, p);
      const num = t.slice(p, p + d);
      const suf = t.slice(p + d);
      if (!/^[A-Z1|]{2,6}[-.]?$/.test(pre) || !/^[0-9OILSB]+$/.test(num) || !/^[A-Z]{0,2}$/.test(suf)) continue;
      // Exigimos dígitos reales en la parte numérica: si no, palabras como "CREDITOS" o "MALLA"
      // se "corregirían" a códigos falsos (CREDIT05, MA11A).
      if (!/\d/.test(num)) continue;
      const preOk = pre.replace(/[1|]/g, 'I');
      const numOk = num.replace(/O/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
      const cand = preOk + numOk + suf;
      if (RE_CODIGO.test(cand)) return cand;
    }
  }
  return null;
}

export function extraerCodigosDeTexto(texto, esOcr = false) {
  let t = normalizarSimbolos(String(texto ?? '').toUpperCase());
  if (esOcr) t = t.replace(/[|]/g, 'I');
  const salida = [];
  const vistos = new Set();
  let m;
  RE_CODIGO_BUSCAR.lastIndex = 0;
  while ((m = RE_CODIGO_BUSCAR.exec(t))) {
    const antes = m.index > 0 ? t[m.index - 1] : '';
    const fin = m.index + m[0].length;
    const despues = fin < t.length ? t[fin] : '';
    if (/[A-Z0-9]/.test(antes) || /[A-Z0-9]/.test(despues)) continue;
    let cod = m[0];
    if (esOcr && !RE_CODIGO.test(cod)) {
      cod = corregirCodigoOcr(cod) || cod;
    }
    const k = normCodigo(cod);
    if (!vistos.has(k)) {
      vistos.add(k);
      salida.push(cod);
    }
  }
  return salida;
}

function normalizarSimbolos(texto) {
  return String(texto ?? '').replace(/[\u2013\u2014\u2212]/g, '-');
}

/** Busca códigos en una línea. Devuelve ocurrencias {codigo, indice, fin, palabra}. */
function encontrarCodigosEnLinea(linea, esOcr) {
  const palabras = linea.palabras;
  const salida = [];
  let i = 0;
  while (i < palabras.length) {
    const p = palabras[i];
    const token = limpiarToken(p.text);
    const cod = corregirCodigoOcrSi(token, p.ocr || esOcr);
    if (cod) {
      salida.push({ codigo: cod, indice: i, fin: i, palabra: p });
      i += 1;
      continue;
    }
    // Código partido en dos tokens: "MAT 101" (solo si el primero son puras letras)
    const sig = palabras[i + 1];
    if (sig) {
      const a = normalizarTexto(token).toUpperCase();
      const b = limpiarToken(sig.text);
      const gap = sig.x - (p.x + p.w);
      const esPar = /^[A-Z]{2,6}$/.test(a) && !PALABRAS_PAREJA_PROHIBIDAS.has(a)
        && /^\d{2,4}$/.test(b) && gap <= 1.25 * Math.max(p.h, sig.h) && gap >= -0.5 * p.h;
      if (esPar) {
        const codigo = a + b;
        if (RE_CODIGO.test(codigo)) {
          const x1 = Math.max(p.x + p.w, sig.x + sig.w);
          salida.push({
            codigo, indice: i, fin: i + 1,
            palabra: { ...p, text: codigo, w: x1 - p.x, x: p.x, cy: p.cy },
          });
          i += 2;
          continue;
        }
      }
    }
    i += 1;
  }
  return salida;
}

function corregirCodigoOcrSi(token, esOcr) {
  const t = limpiarToken(token).toUpperCase();
  if (!t) return null;
  if (RE_CODIGO.test(t)) return t;
  if (esOcr) return corregirCodigoOcr(t);
  return null;
}

function esEtiquetaPrereq(texto) {
  const t = limpiarToken(texto);
  const sinAcentos = normalizarTexto(t);
  return RE_ETIQ_PREREQ.test(t) || RE_ETIQ_PREREQ.test(sinAcentos);
}

function esContextoPrereq(linea, indice, lineasPagina, indiceLinea) {
  const palabras = linea.palabras;
  const propia = palabras[indice];
  // Etiqueta en la misma línea, hasta 4 palabras antes y pegada al código:
  // en layouts de columnas una etiqueta de la columna vecina no cuenta.
  for (let j = Math.max(0, indice - 4); j < indice; j++) {
    if (!esEtiquetaPrereq(palabras[j].text)) continue;
    const et = palabras[j];
    const separacion = propia.x - (et.x + et.w);
    if (separacion <= 3.5 * Math.max(propia.h, 10)) return true;
  }
  // Etiqueta al final de la línea anterior (misma columna, justo encima)
  if (indice <= 1 && indiceLinea > 0) {
    const prev = lineasPagina[indiceLinea - 1];
    if (prev && prev.palabras.length <= 3 && prev.page === linea.page && linea.y - (prev.y + prev.h) < 2.2 * Math.max(linea.h, prev.h)) {
      const ult = prev.palabras.slice(-2);
      const lab = ult[ult.length - 1];
      if (lab && esEtiquetaPrereq(lab.text) && propia.x - (lab.x + lab.w) <= 4 * Math.max(propia.h, 10)) return true;
    }
  }
  return false;
}

function recolectarOcurrencias(paginas, esOcr) {
  const todas = [];
  for (const pg of paginas) {
    pg.lineas.forEach((ln, li) => {
      for (const c of encontrarCodigosEnLinea(ln, esOcr)) {
        if (esContextoPrereq(ln, c.indice, pg.lineas, li)) continue;
        todas.push({
          codigo: c.codigo,
          x: c.palabra.x,
          y: c.palabra.y,
          cy: c.palabra.cy,
          w: c.palabra.w,
          h: c.palabra.h,
          page: pg.index,
          linea: ln,
          indiceLinea: li,
          indice: c.indice,
          fin: c.fin,
        });
      }
    });
  }
  return todas;
}

function agruparPorX(ocurrencias, tolX) {
  const orden = [...ocurrencias].sort((a, b) => a.x - b.x);
  const clusters = [];
  for (const o of orden) {
    const ult = clusters[clusters.length - 1];
    if (ult && o.x - ult.max <= tolX) {
      ult.items.push(o);
      ult.max = Math.max(ult.max, o.x);
      ult.suma += o.x;
      ult.media = ult.suma / ult.items.length;
    } else {
      clusters.push({ items: [o], min: o.x, max: o.x, suma: o.x, media: o.x });
    }
  }
  return clusters;
}

/** Si un código aparece varias veces (p. ej. como prerrequisito), se elige la ocurrencia que forma columna. */
function deduplicarOcurrencias(ocurrencias, tolX) {
  const clusters = agruparPorX(ocurrencias, tolX);
  const distintos = clusters.map((cl) => new Set(cl.items.map((o) => normCodigo(o.codigo))).size);
  const elegido = new Map();
  clusters.forEach((cl, ci) => {
    for (const o of cl.items) {
      const k = normCodigo(o.codigo);
      const actual = elegido.get(k);
      const puntaje = distintos[ci];
      if (!actual || puntaje > actual.puntaje || (puntaje === actual.puntaje && o.y < actual.o.y - 4)) {
        elegido.set(k, { o, puntaje });
      }
    }
  });
  return [...elegido.values()].map((e) => e.o);
}

// ---------- Análisis de una celda (contenido de un ramo) ----------

function ordenarLectura(tokens) {
  const orden = [...tokens].sort((a, b) => a.cy - b.cy || a.x - b.x);
  const lineas = [];
  for (const t of orden) {
    let colocada = false;
    for (let i = lineas.length - 1; i >= 0; i--) {
      const l = lineas[i];
      if (Math.abs(t.cy - l.cy) <= Math.max(2.5, 0.5 * Math.max(t.h, l.h))) {
        l.items.push(t);
        l.cy = (l.cy * l.n + t.cy) / (l.n + 1);
        l.n += 1;
        colocada = true;
        break;
      }
      if (t.cy - l.cy > 10) break;
    }
    if (!colocada) lineas.push({ cy: t.cy, n: 1, items: [t] });
  }
  lineas.sort((a, b) => a.cy - b.cy);
  const salida = [];
  for (const l of lineas) {
    l.items.sort((a, b) => a.x - b.x);
    salida.push(...l.items);
  }
  return salida;
}

function buscarCreditosEnTexto(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ');
  const patrones = [
    /(?:^|\D)(\d{1,2})\s*(?:sct|cr[eé]ditos?|creditos?|cr\.?|crs\.?|cred\.?)(?=$|[\s.,;:)\]])(?!\s*(?:aprobad|m[ií]n|minim|requer|necesari))/i,
    /(?:sct|cr[eé]ditos?|creditos?|cr\.?|crs?\.?|cred\.?)\s*[:.]?\s*(\d{1,2})(?=$|\D)/i,
  ];
  for (const re of patrones) {
    const m = t.match(re);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 20) return n;
    }
  }
  return null;
}

function analizarTokensCelda(tokensCelda, codigoPropio, esOcr) {
  const tokens = ordenarLectura(tokensCelda);
  const propNorm = normCodigo(codigoPropio);
  const info = tokens.map((t) => {
    const crudo = limpiarToken(t.text);
    const texto = normalizarSimbolos(crudo);
    const norm = normalizarTexto(texto);
    const rol = { texto, norm, t, tipo: 'texto', codigos: [] };
    if (!texto || /^[-–—•·|:;,.()\[\]{}]+$/.test(texto)) {
      rol.tipo = 'punct';
      return rol;
    }
    if (esEtiquetaPrereq(texto)) { rol.tipo = 'etiqueta-prereq'; return rol; }
    if (RE_ETIQ_CREDITO.test(norm) || RE_ETIQ_EXTRA.test(norm)) { rol.tipo = 'etiqueta-credito'; return rol; }
    // número + unidad de crédito pegados: "6SCT", "6CR"
    const mCred = norm.match(/^(\d{1,2})(?:sct|cr[eé]ditos?|creditos?|cr|crs|cred)\.?$/i);
    if (mCred) { rol.tipo = 'numero-credito'; rol.valor = Number(mCred[1]); return rol; }
    if (/^\d{1,2}$/.test(texto)) { rol.tipo = 'numero'; rol.valor = Number(texto); return rol; }
    const codUnico = corregirCodigoOcrSi(texto, esOcr || t.ocr);
    if (codUnico) {
      rol.tipo = 'codigo';
      rol.codigos = [codUnico];
      return rol;
    }
    const embebidos = extraerCodigosDeTexto(texto.toUpperCase(), esOcr || t.ocr).filter((c) => normCodigo(c) !== propNorm);
    if (embebidos.length && texto === texto.toUpperCase()) {
      rol.tipo = 'codigo';
      rol.codigos = embebidos;
      return rol;
    }
    return rol;
  });

  // Créditos: primero etiquetados, luego número + unidad, luego número suelto
  let creditos = buscarCreditosEnTexto(info.filter((r) => r.tipo !== 'punct').map((r) => r.texto).join(' '));
  if (creditos == null) {
    const conUnidad = info.find((r) => r.tipo === 'numero-credito' && r.valor >= 1 && r.valor <= 20);
    if (conUnidad) creditos = conUnidad.valor;
  }
  if (creditos == null) {
    for (let i = 0; i < info.length; i++) {
      const r = info[i];
      if (r.tipo !== 'numero' || r.valor < 1 || r.valor > 20) continue;
      const sig = info[i + 1];
      const sigNorm = sig ? sig.norm.toLowerCase() : '';
      if (/^(creditos?|sct|aprobad[oa]s?|minimos?|requeridos?)$/.test(sigNorm)) continue;
      creditos = r.valor;
      break;
    }
  }

  // Prerrequisitos: todos los códigos distintos al propio
  const prereqs = [];
  const prerreqVistos = new Set();
  for (const r of info) {
    if (r.tipo !== 'codigo') continue;
    for (const c of r.codigos) {
      const k = normCodigo(c);
      if (k === propNorm || prerreqVistos.has(k)) continue;
      prerreqVistos.add(k);
      prereqs.push(c.toUpperCase());
    }
  }

  // Nombre: tokens de texto, sin etiquetas, números ni códigos
  const partes = [];
  for (let i = 0; i < info.length; i++) {
    const r = info[i];
    if (r.tipo !== 'texto') continue;
    const low = normalizarTexto(r.texto).toLowerCase();
    if (low === 'sin' || low === 'no') {
      const sig = info.slice(i + 1).find((x) => x.tipo !== 'punct' && x.tipo !== 'numero');
      if (sig && (sig.tipo === 'etiqueta-prereq' || /^(requisito|prerrequisito|req)/.test(normalizarTexto(sig.texto).toLowerCase()))) {
        continue;
      }
      if (low === 'no' && sig && /^(tiene|requiere|posee)$/.test(normalizarTexto(sig.texto).toLowerCase())) continue;
    }
    if (low === 'tiene' || low === 'requiere') {
      const antes = info.slice(0, i).reverse().find((x) => x.tipo !== 'punct');
      if (antes && antes.tipo === 'texto' && normalizarTexto(antes.texto).toLowerCase() === 'no') continue;
    }
    partes.push(r.texto);
  }
  let nombre = partes.join(' ').replace(/\s+/g, ' ').trim();
  nombre = nombre.replace(/^[\s\-–—:;,./|]+|[\s\-–—:;,./|]+$/g, '');
  if (nombre.length > 110) nombre = nombre.slice(0, 110).trim();

  return { creditos, prereqs, nombre, nombreDetectado: Boolean(nombre) };
}

// ---------- Cabeceras y semestres ----------

const CLAVES_ANCLA = {
  codigo: ['codigo', 'sigla', 'clave'],
  nombre: ['asignatura', 'asignaturas', 'nombre', 'curso', 'ramo', 'materia', 'actividad'],
  creditos: ['creditos', 'credito', 'sct', 'cr', 'crs', 'cred', 'creditos sct'],
  semestre: ['semestre', 'nivel', 'ciclo', 'periodo', 'sem'],
  prereq: ['prerrequisito', 'prerrequisitos', 'prerequisito', 'prerequisitos', 'requisito', 'requisitos', 'req'],
};

function clasificarAncla(palabra) {
  const t = normalizarTexto(limpiarToken(palabra)).toLowerCase().replace(/\s+/g, ' ');
  if (!t) return null;
  if (CLAVES_ANCLA.codigo.includes(t)) return 'codigo';
  if (CLAVES_ANCLA.nombre.includes(t)) return 'nombre';
  if (CLAVES_ANCLA.creditos.includes(t)) return 'creditos';
  if (CLAVES_ANCLA.semestre.includes(t)) return 'semestre';
  if (CLAVES_ANCLA.prereq.includes(t)) return 'prereq';
  return null;
}

function anclasDeCabecera(linea) {
  const palabras = linea.palabras || [];
  const grupos = [];
  for (const p of palabras) {
    const tipo = clasificarAncla(p.text);
    if (!tipo) continue;
    const cx = p.x + p.w / 2;
    const ult = grupos[grupos.length - 1];
    if (ult && ult.tipo === tipo) {
      ult.xs.push(cx);
      ult.x = (ult.x * ult.n + cx) / (ult.n + 1);
      ult.n += 1;
    } else {
      grupos.push({ tipo, x: cx, xs: [cx], n: 1 });
    }
  }
  const porTipo = [];
  const vistos = new Set();
  for (const g of grupos) {
    if (vistos.has(g.tipo)) continue;
    vistos.add(g.tipo);
    porTipo.push(g);
  }
  const tipos = new Set(porTipo.map((g) => g.tipo));
  if (!tipos.has('creditos')) return null;
  if (porTipo.length < 3) return null;
  porTipo.sort((a, b) => a.x - b.x);
  const limites = [];
  for (let i = 0; i < porTipo.length - 1; i++) {
    limites.push((porTipo[i].x + porTipo[i + 1].x) / 2);
  }
  return { anclas: porTipo, limites };
}

function esLineaCabeceraRepetida(linea) {
  if (anclasDeCabecera(linea)) return true;
  const t = normalizarTexto(linea.texto).toLowerCase();
  const tiene = ['credito', 'semestre', 'asignatura', 'codigo', 'sigla', 'prerreq', 'requisito', 'nombre'].filter((k) => t.includes(k));
  return tiene.length >= 3 && linea.palabras.length <= 12;
}

function esLineaParada(linea) {
  const t = normalizarTexto(linea.texto).toLowerCase();
  if (/\btotales?\b/.test(t) && /\bcredit/.test(t)) return true;
  if (/^(pagina|page|pag\.?)\s*\d+/i.test(t) && linea.palabras.length <= 5) return true;
  if (/^\s*(nota|notas|observacion|observaciones|leyenda|abreviaturas)\b/.test(t)) return true;
  return false;
}

const RE_ROMANO = /^(x{0,3})(ix|iv|v?i{0,3})$/;

export function detectarSemestreEnLinea(texto) {
  const t = normalizarTexto(texto).toLowerCase();
  if (t.length > 70) return null;
  if (/\b(total|totales|creditos?|aprobad[oa]s?|requisitos?|prerrequisitos?|cantidad|horas?)\b/.test(t)) return null;
  if (!/\b(semestre|ciclo|nivel|ano|grado|periodo|sem)\b/.test(t)) return null;
  const palabras = t.split(/[^a-z0-9]+/).filter(Boolean);
  for (const w of palabras) {
    if (/^\d{1,2}$/.test(w)) {
      const n = Number(w);
      if (n >= 1 && n <= 16) return n;
      continue;
    }
    const mOrd = w.match(/^(\d{1,2})(?:er|ro|do|to|mo|vo|no|st|nd|rd|th|º|°)$/);
    if (mOrd) {
      const n = Number(mOrd[1]);
      if (n >= 1 && n <= 16) return n;
      continue;
    }
    if (PALABRAS_SEMESTRE[w] && !['i', 'v', 'x'].includes(w)) return PALABRAS_SEMESTRE[w];
    if (w.length >= 2 && w.length <= 5 && RE_ROMANO.test(w) && PALABRAS_SEMESTRE[w]) return PALABRAS_SEMESTRE[w];
    if (['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'].includes(w)) return PALABRAS_SEMESTRE[w];
  }
  return null;
}

// ---------- Layout: tabla con cabecera ----------

function filaACurso(fila, ctx) {
  const { cabecera, esOcr } = ctx;
  const tipoDe = (p) => {
    const cx = p.x + p.w / 2;
    for (let i = 0; i < cabecera.limites.length; i++) {
      if (cx < cabecera.limites[i]) return cabecera.anclas[i].tipo;
    }
    return cabecera.anclas[cabecera.anclas.length - 1].tipo;
  };
  const tokens = [];
  for (const { ln, occ } of fila.lineas) {
    for (const p of ln.palabras) {
      if (occ && p.page === occ.page && solapa(p, occ)) continue;
      tokens.push({ ...p, tipo: tipoDe(p) });
    }
  }
  const hayNombre = cabecera.anclas.some((a) => a.tipo === 'nombre');
  const hayPrereq = cabecera.anclas.some((a) => a.tipo === 'prereq');
  const haySemestre = cabecera.anclas.some((a) => a.tipo === 'semestre');

  let tokensNombre = hayNombre ? tokens.filter((t) => t.tipo === 'nombre') : tokens.filter((t) => !['codigo', 'creditos', 'semestre', 'prereq'].includes(t.tipo));
  if (!tokensNombre.length) tokensNombre = tokens.filter((t) => !['codigo', 'creditos', 'semestre', 'prereq'].includes(t.tipo));

  // Si el código viene dentro de la columna nombre, el análisis de nombre ya lo excluye por código.
  const analisisNombre = analizarTokensCelda(tokensNombre, fila.codigo, esOcr);

  let creditos = null;
  const tokensCred = tokens.filter((t) => t.tipo === 'creditos');
  if (tokensCred.length) {
    creditos = buscarCreditosEnTexto(tokensCred.map((t) => t.text).join(' '));
    if (creditos == null) {
      const num = tokensCred.find((t) => /^\d{1,2}$/.test(limpiarToken(t.text)) && Number(limpiarToken(t.text)) >= 1 && Number(limpiarToken(t.text)) <= 20);
      if (num) creditos = Number(limpiarToken(num.text));
    }
  }
  if (creditos == null) creditos = analisisNombre.creditos;

  let semestre = null;
  let semestreDetectado = false;
  if (haySemestre) {
    const tokensSem = tokens.filter((t) => t.tipo === 'semestre');
    for (const t of ordenarLectura(tokensSem)) {
      const m = limpiarToken(t.text).match(/^(\d{1,2})(?:[°º]|er|ro|do|to|mo|vo|no)?$/);
      if (m) {
        const n = Number(m[1]);
        if (n >= 1 && n <= 16) { semestre = n; semestreDetectado = true; break; }
      }
    }
  }
  if (semestre == null && fila.semestreSeccion) {
    semestre = fila.semestreSeccion;
    semestreDetectado = true;
  }

  const tokensPrereq = tokens.filter((t) => t.tipo === 'prereq' || t.tipo === 'otro');
  const prereqs = [];
  const vistos = new Set([normCodigo(fila.codigo)]);
  const textosPrereq = [...tokensPrereq.map((t) => t.text), ...(hayPrereq ? [] : tokensNombre.map((t) => t.text))];
  for (const txt of textosPrereq) {
    for (const cod of extraerCodigosDeTexto(String(txt).toUpperCase(), esOcr || Boolean(txt.ocr))) {
      const k = normCodigo(cod);
      if (vistos.has(k)) continue;
      vistos.add(k);
      prereqs.push(cod);
    }
  }
  // Códigos que quedaron en el nombre (p. ej. "Cálculo II (MAT201)") también son prerrequisitos
  for (const t of tokensNombre) {
    if (t.tipo === 'codigo') continue;
    for (const cod of extraerCodigosDeTexto(limpiarToken(t.text).toUpperCase(), esOcr || t.ocr)) {
      const k = normCodigo(cod);
      if (vistos.has(k)) continue;
      vistos.add(k);
      prereqs.push(cod);
    }
  }

  return construirCurso({
    codigo: fila.codigo, nombre: analisisNombre.nombre, nombreDetectado: analisisNombre.nombreDetectado,
    creditos, prereqs, semestre, semestreDetectado, origen: 'tabla',
  });
}

function solapa(palabra, occ) {
  if (Math.abs(palabra.cy - occ.cy) > Math.max(3, 0.7 * Math.max(palabra.h, occ.h))) return false;
  const cruce = Math.min(palabra.x + palabra.w, occ.x + occ.w) - Math.max(palabra.x, occ.x);
  // Solo cuenta como la misma palabra si se superponen de verdad (no si una apenas roza a la otra).
  return cruce > 0.5 * Math.min(palabra.w, occ.w);
}

function construirCurso(datos) {
  const { codigo, nombre, creditos, prereqs, semestre, origen } = datos;
  const creditosDetectados = creditos != null && creditos >= 1 && creditos <= 20;
  const semestreDetectado = Boolean(datos.semestreDetectado) && semestre != null;
  return {
    codigo: String(codigo || '').toUpperCase(),
    nombre: nombre || '',
    nombreDetectado: Boolean(datos.nombreDetectado && nombre),
    creditos: creditosDetectados ? creditos : 4,
    creditosDetectados,
    semestre: semestreDetectado ? semestre : 1,
    semestreDetectado,
    prereqs: prereqs || [],
    codigoAutogenerado: false,
    origen,
  };
}

function parsearTabla(paginas, cabecera, esOcr) {
  const filas = [];
  let actual = null;
  let semestreSeccion = null;
  const anclasTipo = new Map(cabecera.anclas.map((a) => [a.tipo, a]));

  for (const pg of paginas) {
    for (let li = 0; li < pg.lineas.length; li++) {
      const ln = pg.lineas[li];
      if (esLineaCabeceraRepetida(ln)) { actual = null; continue; }
      if (esLineaParada(ln)) { actual = null; continue; }
      const codigosLinea = encontrarCodigosEnLinea(ln, esOcr);
      const s = detectarSemestreEnLinea(ln.texto);

      let occPrincipal = null;
      const noCodigos = codigosLinea.filter((c) => !esContextoPrereq(ln, c.indice, pg.lineas, li));
      if (anclasTipo.has('codigo')) {
        const a = anclasTipo.get('codigo');
        const idx = cabecera.anclas.indexOf(a);
        const xDer = idx < cabecera.limites.length ? cabecera.limites[idx] : 1001;
        const xIzq = idx > 0 ? cabecera.limites[idx - 1] : -1;
        occPrincipal = noCodigos.find((c) => {
          const cx = c.palabra.x + c.palabra.w / 2;
          return cx >= xIzq && cx < xDer;
        }) || null;
      } else {
        occPrincipal = noCodigos.find((c) => {
          const p = c.palabra;
          const cx = p.x + p.w / 2;
          let tipo = cabecera.anclas[cabecera.anclas.length - 1].tipo;
          for (let i = 0; i < cabecera.limites.length; i++) {
            if (cx < cabecera.limites[i]) { tipo = cabecera.anclas[i].tipo; break; }
          }
          return !['prereq', 'creditos', 'semestre'].includes(tipo);
        }) || null;
        // Si no hay columna de código y el código está en la columna nombre, podría venir después de la etiqueta
        if (!occPrincipal && noCodigos.length) {
          occPrincipal = noCodigos.find((c) => !codigosLinea.some((otro) => otro !== c && otro.indice < c.indice && esContextoPrereq(ln, c.indice, pg.lineas, li))) || noCodigos[0];
        }
      }

      if (occPrincipal) {
        const occ = {
          codigo: occPrincipal.codigo, x: occPrincipal.palabra.x, y: occPrincipal.palabra.y, cy: occPrincipal.palabra.cy,
          w: occPrincipal.palabra.w, h: occPrincipal.palabra.h, page: occPrincipal.palabra.page,
        };
        actual = { codigo: occ.codigo, lineas: [{ ln, occ }], semestreSeccion, page: pg.index, ultY: ln.cy };
        filas.push(actual);
        continue;
      }

      if (s != null && ln.palabras.length <= 8) {
        semestreSeccion = s;
        actual = null;
        continue;
      }

      if (actual) {
        if (ln.cy - actual.ultY > 75) { actual = null; continue; }
        actual.lineas.push({ ln, occ: null });
        actual.ultY = ln.cy;
      } else if (s != null && ln.palabras.length <= 8) {
        semestreSeccion = s;
      }
    }
    actual = null;
  }

  const cursos = filas.map((f) => filaACurso(f, { cabecera, esOcr }));
  return cursos;
}

// ---------- Layout: columnas (cajas por semestre) ----------

function detectarColumnasCentradas(paginas, cols, primarias) {
  const resultado = [];
  for (const col of cols) {
    const xLinea = col.media - 12;
    let cruces = 0;
    const filas = col.items.length;
    for (const pg of paginas) {
      const codigosPag = col.items.filter((o) => o.page === pg.index);
      if (!codigosPag.length) continue;
      for (const ln of pg.lineas) {
        for (const p of ln.palabras) {
          if (p.x < xLinea - 15 || p.x >= xLinea) continue;
          if (p.x + p.w <= xLinea + 2 || p.x + p.w > col.media + 65) continue;
          const cerca = codigosPag.some((o) => Math.abs(p.cy - o.cy) <= 42 || (p.cy > o.cy && p.cy < o.cy + 55));
          if (!cerca) continue;
          if (primarias.some((o) => o.page === p.page && solapa(p, o))) continue;
          cruces += 1;
        }
      }
    }
    resultado.push({ ...col, centrado: cruces >= 2 && cruces >= 0.5 * filas });
  }
  return resultado;
}

function parsearColumnas(paginas, primarias, cols, esOcr) {
  cols = detectarColumnasCentradas(paginas, cols, primarias);
  const bounds = [];
  let x0 = 10;
  for (let i = 0; i < cols.length; i++) {
    let x1;
    if (i === cols.length - 1) x1 = 990;
    else if (cols[i].centrado) x1 = (cols[i].media + cols[i + 1].media) / 2;
    else x1 = cols[i + 1].media - 7;
    bounds.push({ x0, x1 });
    x0 = x1;
  }

  const cursos = [];
  for (let ci = 0; ci < cols.length; ci++) {
    const col = cols[ci];
    const occs = [...col.items].sort((a, b) => a.page - b.page || a.cy - b.cy || a.x - b.x);
    const pageCache = new Map();
    const palabrasDePagina = (pageIdx) => {
      if (!pageCache.has(pageIdx)) {
        const pg = paginas[pageIdx];
        const arr = [];
        for (const ln of pg.lineas) for (const p of ln.palabras) arr.push(p);
        pageCache.set(pageIdx, arr);
      }
      return pageCache.get(pageIdx);
    };
    for (let k = 0; k < occs.length; k++) {
      const occ = occs[k];
      const pg = paginas[occ.page];
      const sig = occs.slice(k + 1).find((o) => o.page === occ.page);
      const top = occ.y - 2;
      const bottom = sig ? sig.y - 2 : Math.min(pg.alto - 8, occ.y + 130);
      const xIzq = bounds[ci].x0;
      const xDer = bounds[ci].x1;
      const tokens = [];
      for (const p of palabrasDePagina(occ.page)) {
        if (p.cy < top || p.cy > bottom) continue;
        if (p.x + p.w / 2 < xIzq || p.x + p.w / 2 > xDer) continue;
        if (solapa(p, occ)) continue;
        tokens.push(p);
      }
      const analisis = analizarTokensCelda(tokens, occ.codigo, esOcr);
      cursos.push(construirCurso({
        codigo: occ.codigo,
        nombre: analisis.nombre,
        nombreDetectado: analisis.nombreDetectado,
        creditos: analisis.creditos,
        prereqs: analisis.prereqs,
        semestre: ci + 1,
        semestreDetectado: true,
        origen: 'columnas',
      }));
    }
  }
  return cursos;
}

// ---------- Layout: lista genérica ----------

function parsearLista(paginas, primarias, esOcr) {
  const porPagina = new Map();
  for (const pg of paginas) porPagina.set(pg.index, []);
  for (const o of primarias) porPagina.get(o.page)?.push(o);
  for (const arr of porPagina.values()) arr.sort((a, b) => a.indiceLinea - b.indiceLinea || a.x - b.x);

  const cursos = [];
  // Semestre por sección: recorremos todas las líneas en orden
  let semestreSeccion = null;
  let huboSemestre = false;
  for (const pg of paginas) {
    const occsPag = porPagina.get(pg.index) || [];
    const lineasConCodigo = new Map();
    for (const o of occsPag) {
      if (!lineasConCodigo.has(o.indiceLinea)) lineasConCodigo.set(o.indiceLinea, []);
      lineasConCodigo.get(o.indiceLinea).push(o);
    }
    for (const o of occsPag) {
      // actualizar semestre según encabezados anteriores a esta línea
      for (let li = 0; li < o.indiceLinea; li++) {
        // (se recalcula abajo de forma acumulativa)
      }
    }
    let ultimaLineaProcesada = -1;
    for (let li = 0; li < pg.lineas.length; li++) {
      const ln = pg.lineas[li];
      const occsLinea = (lineasConCodigo.get(li) || []).slice().sort((a, b) => a.x - b.x);
      if (!occsLinea.length) {
        if (esLineaParada(ln)) { semestreSeccion = semestreSeccion; continue; }
        const s = detectarSemestreEnLinea(ln.texto);
        if (s != null) { semestreSeccion = s; huboSemestre = true; }
        continue;
      }
      for (let j = 0; j < occsLinea.length; j++) {
        const occ = occsLinea[j];
        const izq = occ.x - 12;
        const der = j + 1 < occsLinea.length ? occsLinea[j + 1].x - 8 : 990;
        const tokens = [];
        // misma línea: tokens a la derecha del código propio (o a la izquierda dentro de la banda)
        for (const p of ln.palabras) {
          if (solapa(p, occ)) continue;
          const cx = p.x + p.w / 2;
          if (cx >= izq && cx <= der) tokens.push(p);
        }
        // líneas siguientes hasta el próximo código
        const maxY = occ.y + 150;
        for (let lj = li + 1; lj < pg.lineas.length; lj++) {
          const ln2 = pg.lineas[lj];
          if (ln2.y > maxY) break;
          if (lineasConCodigo.has(lj)) break;
          if (esLineaParada(ln2)) break;
          if (detectarSemestreEnLinea(ln2.texto) != null && ln2.palabras.length <= 8) break;
          for (const p of ln2.palabras) {
            const cx = p.x + p.w / 2;
            if (cx >= izq && cx <= der) tokens.push(p);
          }
        }
        const analisis = analizarTokensCelda(tokens, occ.codigo, esOcr);
        cursos.push(construirCurso({
          codigo: occ.codigo,
          nombre: analisis.nombre,
          nombreDetectado: analisis.nombreDetectado,
          creditos: analisis.creditos,
          prereqs: analisis.prereqs,
          semestre: semestreSeccion,
          semestreDetectado: semestreSeccion != null,
          origen: 'lista',
        }));
      }
      ultimaLineaProcesada = li;
    }
  }
  return { cursos, huboSemestre };
}

// ---------- Fallback sin códigos ----------

const RE_SIN_CODIGO = /^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s,.\-()/&]{3,}?)\s*[(\-–—:]?\s*(\d{1,2})\s*(?:sct|cr[eé]ditos?|creditos?|cr\.?)?\s*[)]?$/;

function parsearSinCodigos(paginas, esOcr) {
  const cursos = [];
  let semestreSeccion = null;
  let algunSemestre = false;
  const prohibidas = /\b(malla|curricular|carrera|universidad|facultad|escuela|creditos?|total|totales|semestre|semestral|prerrequisitos?|requisitos?|aprobad|pagina|plan|estudio|version|admision|perfil|egreso|objetivo|descripcion|presentacion)\b/i;
  let n = 0;
  for (const pg of paginas) {
    for (const ln of pg.lineas) {
      const texto = ln.texto.replace(/\s+/g, ' ').trim();
      if (!texto || esLineaParada(ln)) continue;
      const s = detectarSemestreEnLinea(texto);
      if (s != null && ln.palabras.length <= 8) { semestreSeccion = s; algunSemestre = true; continue; }
      const norm = normalizarTexto(texto);
      if (prohibidas.test(norm)) continue;
      if (ln.palabras.length < 2 || ln.palabras.length > 14) continue;
      const m = texto.match(RE_SIN_CODIGO);
      if (!m) continue;
      let nombre = m[1].trim().replace(/[\s\-–—:,/]+$/g, '');
      const cr = Number(m[2]);
      if (!nombre || nombre.length < 4 || cr < 1 || cr > 16) continue;
      if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,}/.test(nombre)) continue;
      n += 1;
      cursos.push(construirCurso({
        codigo: `RAMO${String(n).padStart(2, '0')}`,
        nombre, nombreDetectado: true, creditos: cr, prereqs: [],
        semestre: semestreSeccion, semestreDetectado: semestreSeccion != null, origen: 'sin-codigos',
      }));
      cursos[cursos.length - 1].codigoAutogenerado = true;
    }
  }
  return { cursos, huboSemestre: algunSemestre };
}

// ---------- Entrada principal ----------

export function parsearPaginas(paginasCrudas, opciones = {}) {
  const esOcr = Boolean(opciones.esOcr);
  const paginas = normalizarPaginas(paginasCrudas).map((pg) => ({ ...pg, lineas: construirLineas(pg) }));
  const avisos = [];
  const maxCursos = 140;
  const textoFicha = paginas.map((pg) => pg.items.map((it) => it.text).join(' ')).join('\n');
  if (!esOcr && ES_FICHA_UNAB(textoFicha)) {
    const ficha = analizarFichaUNAB(textoFicha);
    if (ficha.cursos.length) return ficha;
  }
  // 1) Tabla con cabecera explícita
  let cabecera = null;
  for (const pg of paginas) {
    for (const ln of pg.lineas) {
      const c = anclasDeCabecera(ln);
      if (c) { cabecera = c; break; }
    }
    if (cabecera) break;
  }

  let cursos = [];
  let layout = 'ninguno';
  if (cabecera) {
    const deTabla = parsearTabla(paginas, cabecera, esOcr);
    if (deTabla.length >= 2) {
      layout = 'tabla';
      cursos = deTabla;
    } else {
      cabecera = null;
    }
  }
  if (!cabecera) {
    const ocurrencias = recolectarOcurrencias(paginas, esOcr);
    const primarias = deduplicarOcurrencias(ocurrencias, esOcr ? 34 : 20);

    if (primarias.length >= 3) {
      const tolX = esOcr ? 34 : 22;
      const clusters = agruparPorX(primarias, tolX);
      const centros = clusters.map((c) => c.media);
      let gapsOk = clusters.length >= 2;
      for (let i = 1; i < centros.length; i++) {
        if (centros[i] - centros[i - 1] < 45) { gapsOk = false; break; }
      }
      const conDosOMas = clusters.filter((c) => new Set(c.items.map((o) => normCodigo(o.codigo))).size >= 1).length;
      const esColumnas = clusters.length >= 3 && clusters.length <= 16 && gapsOk && primarias.length >= 4 && conDosOMas === clusters.length
        && (primarias.length >= 2 * clusters.length || clusters.length <= 6);
      if (esColumnas) {
        layout = 'columnas';
        cursos = parsearColumnas(paginas, primarias, clusters, esOcr);
      } else {
        layout = 'lista';
        const res = parsearLista(paginas, primarias, esOcr);
        cursos = res.cursos;
        if (!res.huboSemestre) {
          avisos.push('No encontré encabezados de semestre en la lista: asigna el semestre de cada ramo en la revisión.');
        }
      }
    } else {
      const res = parsearSinCodigos(paginas, esOcr);
      cursos = res.cursos;
      layout = 'sin-codigos';
      if (cursos.length) avisos.push('No encontré códigos de ramos. Generé códigos provisorios (RAMO01, RAMO02…): revísalos y cámbialos si quieres.');
    }
  }

  // Deduplicar por código y limpiar
  const vistos = new Set();
  const salida = [];
  for (const c of cursos) {
    const k = normCodigo(c.codigo);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    salida.push(c);
    if (salida.length >= maxCursos) break;
  }

  // Ordenar por semestre (estable)
  salida.sort((a, b) => a.semestre - b.semestre);

  const sinCreditos = salida.filter((c) => !c.creditosDetectados).length;
  if (sinCreditos) avisos.push(`No pude leer los créditos de ${sinCreditos} ramo${sinCreditos > 1 ? 's' : ''}: los dejé en 4 y están marcados para que los revises.`);
  if (layout === 'columnas') {
    const maxSem = Math.max(1, ...salida.map((c) => c.semestre));
    avisos.push(`Interpreté ${maxSem} columnas como semestres (de izquierda a derecha). Revisa que calcen.`);
  }
  const semestreIncierto = salida.filter((c) => !c.semestreDetectado).length;
  if (layout === 'tabla' && semestreIncierto) {
    avisos.push(`No pude leer el semestre de ${semestreIncierto} ramo${semestreIncierto > 1 ? 's' : ''}: asígnelos en la revisión.`);
  }
  if (layout === 'ninguno' || !salida.length) {
    avisos.push('No logré detectar ramos automáticamente. Puedes crearlos a mano en la revisión o probar con una imagen más nítida.');
  }

  return { cursos: salida, layout, avisos, totalDetectados: salida.length };
}

export const _internos = {
  agruparPorX, deduplicarOcurrencias, analizarTokensCelda, anclasDeCabecera,
  construirLineas, normalizarPaginas, buscarCreditosEnTexto, encontrarCodigosEnLinea,
  parsearTabla, parsearColumnas, parsearLista, recolectarOcurrencias, esContextoPrereq,
};
