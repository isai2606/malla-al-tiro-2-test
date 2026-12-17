// Persistencia local: estado en localStorage y documento original en IndexedDB.

import { ESTADOS, normCodigo, aNumero, prereqsDe } from './logica.js';

const CLAVE_ESTADO = 'mallaAlTiro.estado.v1';
const DB_NOMBRE = 'mallaAlTiro';
const DB_VERSION = 1;
const STORE_DOCS = 'documentos';
const CLAVE_DOC = 'original';

export function nuevoId() {
  if (globalThis.crypto?.randomUUID) return `c-${crypto.randomUUID()}`;
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizarCurso(crudo) {
  const c = crudo || {};
  const semestre = Math.min(30, Math.max(1, Math.round(aNumero(c.semestre, 1)) || 1));
  const creditos = Math.min(60, Math.max(0, Math.round(aNumero(c.creditos, 4))));
  const creditosMin = Math.min(400, Math.max(0, Math.round(aNumero(c.creditosMin, 0))));
  return {
    id: typeof c.id === 'string' && c.id ? c.id : nuevoId(),
    codigo: String(c.codigo ?? '').trim().toUpperCase() || 'RAMO',
    nombre: String(c.nombre ?? '').trim() || 'Ramo sin nombre',
    creditos,
    semestre,
    prereqs: prereqsDe({ prereqs: c.prereqs }),
    creditosMin,
    estado: ESTADOS.includes(c.estado) ? c.estado : 'pendiente',
  };
}

export function normalizarEstado(crudo) {
  if (!crudo || typeof crudo !== 'object' || !Array.isArray(crudo.cursos)) return null;
  const vistos = new Set();
  const cursos = [];
  for (const item of crudo.cursos) {
    const c = normalizarCurso(item);
    if (vistos.has(c.id)) c.id = nuevoId();
    vistos.add(c.id);
    cursos.push(c);
  }
  const ajustes = crudo.ajustes || {};
  let semestreActual = ajustes.semestreActual ?? 'auto';
  if (semestreActual !== 'auto') {
    const n = Math.round(aNumero(semestreActual, NaN));
    semestreActual = Number.isFinite(n) && n >= 1 ? n : 'auto';
  }
  const tope = Math.min(60, Math.max(1, Math.round(aNumero(ajustes.topeCreditos, 24)) || 24));
  const meta = crudo.meta || {};
  const ahora = new Date().toISOString();
  const seleccion = Array.isArray(crudo.seleccion) ? crudo.seleccion.filter((x) => typeof x === 'string') : [];
  return {
    version: 1,
    meta: {
      carrera: String(meta.carrera ?? 'Mi malla curricular').trim() || 'Mi malla curricular',
      institucion: String(meta.institucion ?? '').trim(),
      creado: typeof meta.creado === 'string' ? meta.creado : ahora,
      editado: typeof meta.editado === 'string' ? meta.editado : ahora,
      esDemo: Boolean(meta.esDemo),
      documento: meta.documento && typeof meta.documento === 'object'
        ? {
            nombre: String(meta.documento.nombre || ''),
            tipo: String(meta.documento.tipo || ''),
            paginas: Math.max(1, Math.round(aNumero(meta.documento.paginas, 1))),
            clase: meta.documento.clase === 'pdf' || meta.documento.clase === 'imagen'
              ? meta.documento.clase
              : (/pdf/i.test(String(meta.documento.tipo || '')) ? 'pdf' : 'imagen'),
          }
        : null,
    },
    ajustes: { topeCreditos: tope, semestreActual },
    cursos,
    seleccion,
  };
}

export function cargarEstado() {
  try {
    const texto = localStorage.getItem(CLAVE_ESTADO);
    if (!texto) return null;
    return normalizarEstado(JSON.parse(texto));
  } catch (error) {
    console.warn('No se pudo leer el estado guardado:', error);
    return null;
  }
}

export function guardarEstado(estado) {
  try {
    localStorage.setItem(CLAVE_ESTADO, JSON.stringify(estado));
    return true;
  } catch (error) {
    console.warn('No se pudo guardar el estado:', error);
    return false;
  }
}

export function borrarEstadoGuardado() {
  try {
    localStorage.removeItem(CLAVE_ESTADO);
  } catch (error) {
    console.warn('No se pudo borrar el estado:', error);
  }
}

// ---------- IndexedDB para el documento original ----------

function abrirDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const solicitud = indexedDB.open(DB_NOMBRE, DB_VERSION);
    solicitud.onupgradeneeded = () => {
      const db = solicitud.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) db.createObjectStore(STORE_DOCS);
    };
    solicitud.onsuccess = () => resolve(solicitud.result);
    solicitud.onerror = () => reject(solicitud.error || new Error('No se pudo abrir IndexedDB'));
  });
}

export async function guardarDocumento(documento) {
  try {
    const db = await abrirDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS, 'readwrite');
      tx.objectStore(STORE_DOCS).put(documento, CLAVE_DOC);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch (error) {
    console.warn('No se pudo guardar el documento original:', error);
    return false;
  }
}

export async function cargarDocumento() {
  try {
    const db = await abrirDB();
    const doc = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS, 'readonly');
      const req = tx.objectStore(STORE_DOCS).get(CLAVE_DOC);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return doc;
  } catch (error) {
    console.warn('No se pudo cargar el documento original:', error);
    return null;
  }
}

export async function borrarDocumento() {
  try {
    const db = await abrirDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCS, 'readwrite');
      tx.objectStore(STORE_DOCS).delete(CLAVE_DOC);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (error) {
    console.warn('No se pudo borrar el documento original:', error);
  }
}

export function nombreNormCodigo(codigo) {
  return normCodigo(codigo);
}
