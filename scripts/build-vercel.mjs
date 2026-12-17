// Arma la carpeta dist/ con SOLO los archivos estáticos que necesita la app.
// Vercel la usa como salida estática (ver vercel.json); no incluye server.mjs ni tests.
// Uso local: node scripts/build-vercel.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = path.join(RAIZ, 'dist');
const COPIAR = ['index.html', 'favicon.svg', 'css', 'js', 'vendor'];

fs.rmSync(DESTINO, { recursive: true, force: true });
fs.mkdirSync(DESTINO, { recursive: true });

for (const nombre of COPIAR) {
  const origen = path.join(RAIZ, nombre);
  if (!fs.existsSync(origen)) throw new Error(`Falta "${nombre}" en el proyecto`);
  fs.cpSync(origen, path.join(DESTINO, nombre), { recursive: true });
}

let archivos = 0;
let bytes = 0;
(function contar(dir) {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) contar(ruta);
    else {
      archivos += 1;
      bytes += fs.statSync(ruta).size;
    }
  }
})(DESTINO);

console.log(`dist/ listo: ${archivos} archivos, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
