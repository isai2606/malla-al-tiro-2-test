// Extracción desde PDF o imagen: texto de PDF, OCR local (Tesseract.js) y render para el visor.

import * as pdfjsLib from '../vendor/pdfjs/pdf.min.mjs';
import { parsearPaginas } from './parser.js';

const URL_PDF_WORKER = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
const URL_CMAPS = new URL('../vendor/pdfjs/cmaps/', import.meta.url).href;
const URL_FUENTES = new URL('../vendor/pdfjs/standard_fonts/', import.meta.url).href;
const URL_WASM = new URL('../vendor/pdfjs/wasm/', import.meta.url).href;

pdfjsLib.GlobalWorkerOptions.workerSrc = URL_PDF_WORKER;

export async function abrirPdf(datos) {
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  const tarea = pdfjsLib.getDocument({
    data: bytes,
    cMapUrl: URL_CMAPS,
    cMapPacked: true,
    standardFontDataUrl: URL_FUENTES,
    wasmUrl: URL_WASM,
  });
  return tarea.promise;
}

/** Renderiza una página del PDF dentro de un canvas existente. Escala = píxeles CSS por punto. */
export async function renderizarPaginaPdf(pdf, numeroPagina, canvas, escala = 1.3) {
  const page = await pdf.getPage(numeroPagina);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const viewport = page.getViewport({ scale: escala * dpr });
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
  canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return { ancho: viewport.width / dpr, alto: viewport.height / dpr };
}

async function renderizarPaginaAOcr(page) {
  const base = page.getViewport({ scale: 1 });
  let escala = Math.max(1.3, Math.min(2.6, 1900 / base.width));
  if (base.height * escala > 3100) escala = 3100 / base.height;
  const viewport = page.getViewport({ scale: escala });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

// ---------- OCR ----------

let workerPromesa = null;
let oyenteOcr = null;

async function obtenerWorkerOcr(oyente) {
  oyenteOcr = oyente;
  if (!workerPromesa) {
    workerPromesa = (async () => {
      if (!window.Tesseract) throw new Error('El motor de lectura (OCR) no está disponible.');
      const base = new URL('../vendor/tesseract/', import.meta.url).href.replace(/\/$/, '');
      return window.Tesseract.createWorker('spa+eng', 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: `${base}/core`,
        langPath: `${base}/lang`,
        logger: (m) => { if (oyenteOcr) oyenteOcr(m); },
        errorHandler: (e) => console.warn('OCR:', e),
      });
    })().catch((error) => {
      workerPromesa = null;
      throw error;
    });
  }
  return workerPromesa;
}

async function itemsDesdeCanvasOcr(canvas, onProgreso, ctxPagina = {}) {
  const etiquetaPagina = ctxPagina.pagina ? ` de la página ${ctxPagina.pagina}` : '';
  onProgreso({ fase: 'ocr', mensaje: `Activando lectura óptica (OCR)${etiquetaPagina}…`, porcentaje: 0.14 });
  const worker = await obtenerWorkerOcr((m) => {
    if (m.status === 'recognizing text') {
      const p = Math.round((m.progress || 0) * 100);
      onProgreso({
        fase: 'ocr',
        mensaje: `Leyendo${etiquetaPagina} con OCR… ${p}%`,
        porcentaje: 0.2 + 0.35 * (m.progress || 0),
      });
    } else if (/loading|initializing|initialized/i.test(m.status || '')) {
      onProgreso({ fase: 'ocr', mensaje: 'Cargando el lector de texto (solo la primera vez)…', porcentaje: 0.12 });
    }
  });
  let data;
  try {
    ({ data } = await worker.recognize(canvas, {}, { blocks: true, text: true }));
  } catch (error) {
    console.error('OCR falló:', error);
    throw new Error('La lectura óptica falló. Intenta con una foto más nítida o crea la malla desde cero.');
  }
  const items = [];
  for (const bloque of data.blocks || []) {
    for (const parrafo of bloque.paragraphs || []) {
      for (const linea of parrafo.lines || []) {
        // Todas las palabras de una misma línea comparten la caja vertical de la línea:
        // así quedan alineadas aunque el OCR varíe un poco el alto de cada palabra.
        const lb = linea.bbox;
        const hLinea = lb ? lb.y1 - lb.y0 : 0;
        for (const palabra of linea.words || []) {
          const texto = (palabra.text || '').trim();
          if (!texto) continue;
          if (typeof palabra.confidence === 'number' && palabra.confidence < 18) continue;
          const bb = palabra.bbox;
          if (!bb) continue;
          const h = hLinea > 0 ? hLinea : bb.y1 - bb.y0;
          if (h < 4) continue;
          items.push({
            text: texto,
            x: bb.x0,
            y: lb && hLinea > 0 ? lb.y0 : bb.y0,
            w: Math.max(1, bb.x1 - bb.x0),
            h,
            ocr: true,
          });
        }
      }
    }
  }
  return items;
}

async function paginaDesdeImagen(archivo) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(archivo);
  } catch (error) {
    throw new Error('No pude abrir la imagen. Prueba con un JPG, PNG o PDF.');
  }
  const w = bitmap.width;
  const h = bitmap.height;
  let escala = 1;
  const maxLado = 2400;
  const minAncho = 1800;
  if (Math.max(w, h) > maxLado) escala = maxLado / Math.max(w, h);
  else if (w < minAncho) escala = Math.min(2.2, minAncho / w);
  if (h * escala > 3100) escala = 3100 / h;
  const ancho = Math.max(1, Math.round(w * escala));
  const alto = Math.max(1, Math.round(h * escala));
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ancho, alto);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, ancho, alto);
  if (bitmap.close) bitmap.close();
  return { canvas, ancho, alto };
}

// ---------- API principal ----------

export function esPdf(archivo) {
  return archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name || '');
}

export function esImagen(archivo) {
  return (archivo.type || '').startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(archivo.name || '');
}

/**
 * Analiza un PDF o imagen y devuelve { cursos, layout, avisos, metodo, paginas, documento }.
 */
export async function analizarArchivo(archivo, { onProgreso = () => {} } = {}) {
  const nombre = archivo.name || 'archivo';
  const tipo = (archivo.type || '').toLowerCase();
  const pdf = esPdf(archivo);
  const imagen = esImagen(archivo);
  if (!pdf && !imagen) {
    throw new Error('Formato no soportado. Sube un PDF o una imagen (JPG, PNG o WEBP).');
  }

  if (imagen) {
    onProgreso({ fase: 'preparando', mensaje: 'Preparando la imagen…', porcentaje: 0.04 });
    const pagina = await paginaDesdeImagen(archivo);
    const items = await itemsDesdeCanvasOcr(pagina.canvas, onProgreso);
    pagina.canvas.width = 0;
    pagina.canvas.height = 0;
    onProgreso({ fase: 'analizando', mensaje: 'Ordenando los ramos que encontré…', porcentaje: 0.9 });
    const resultado = parsearPaginas([{ ancho: pagina.ancho, alto: pagina.alto, items }], { esOcr: true });
    return {
      ...resultado,
      metodo: 'ocr',
      paginas: 1,
      documento: { nombre, tipo: tipo || 'image/*', paginas: 1, clase: 'imagen' },
    };
  }

  onProgreso({ fase: 'leyendo', mensaje: 'Abriendo tu PDF…', porcentaje: 0.05 });
  const datos = new Uint8Array(await archivo.arrayBuffer());
  let documentoPdf;
  try {
    documentoPdf = await abrirPdf(datos);
  } catch (error) {
    console.error(error);
    throw new Error('No pude abrir el PDF. Puede estar protegido con contraseña o dañado.');
  }
  const totalPaginas = documentoPdf.numPages;
  const maxPaginas = Math.min(totalPaginas, 8);
  const paginas = [];
  let paginasOcr = 0;
  let metodo = 'pdf-texto';

  for (let n = 1; n <= maxPaginas; n++) {
    onProgreso({
      fase: 'leyendo',
      mensaje: `Leyendo la página ${n} de ${maxPaginas}…`,
      porcentaje: 0.08 + 0.2 * ((n - 1) / maxPaginas),
    });
    const page = await documentoPdf.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    let items = [];
    try {
      const contenido = await page.getTextContent();
      for (const it of contenido.items) {
        const texto = String(it.str ?? '').replace(/\u00a0/g, ' ').trim();
        if (!texto) continue;
        const tr = it.transform;
        const fuente = Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || 10;
        const x = tr[4];
        const yTop = viewport.height - tr[5] - fuente * 0.8;
        items.push({
          text: texto,
          x,
          y: yTop,
          w: it.width || Math.max(fuente, texto.length * fuente * 0.5),
          h: fuente,
          ocr: false,
        });
      }
    } catch (error) {
      console.warn('No se pudo leer texto de la página', n, error);
    }
    const caracteres = items.reduce((s, it) => s + it.text.replace(/\s/g, '').length, 0);
    if (caracteres < 25 && paginasOcr < 3) {
      onProgreso({
        fase: 'ocr',
        mensaje: `La página ${n} es una imagen: activando OCR…`,
        porcentaje: 0.2,
      });
      const canvas = await renderizarPaginaAOcr(page);
      items = await itemsDesdeCanvasOcr(canvas, onProgreso, { pagina: n });
      const anchoPx = canvas.width;
      const altoPx = canvas.height;
      canvas.width = 0;
      canvas.height = 0;
      paginas.push({ ancho: anchoPx, alto: altoPx, items });
      paginasOcr += 1;
      metodo = metodo === 'pdf-texto' ? 'ocr' : 'mixto';
    } else {
      paginas.push({ ancho: viewport.width, alto: viewport.height, items });
    }
  }

  onProgreso({ fase: 'analizando', mensaje: 'Ordenando los ramos que encontré…', porcentaje: 0.9 });
  const resultado = parsearPaginas(paginas, { esOcr: paginasOcr > 0 });
  if (totalPaginas > maxPaginas) {
    resultado.avisos.push(`Tu PDF tiene ${totalPaginas} páginas y solo revisé las primeras ${maxPaginas}.`);
  }
  if (metodo !== 'pdf-texto') {
    resultado.avisos.unshift('Este PDF venía como imagen (escaneado): lo leí con OCR. Revisa bien nombres y códigos.');
  }
  return {
    ...resultado,
    metodo,
    paginas: totalPaginas,
    documento: { nombre, tipo: tipo || 'application/pdf', paginas: totalPaginas, clase: 'pdf' },
  };
}
