// Servidor local estático, sin dependencias. Sirve Malla al Tiro en http://localhost:4173
// Uso: node server.mjs [--no-open]   (o npm start)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PUERTO_BASE = Number(process.env.PORT) || 4173;
const MAX_INTENTOS = 12;
const NO_ABRIR = process.argv.includes('--no-open') || process.env.NO_OPEN === '1' || Boolean(process.env.VERCEL);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.pfb': 'application/octet-stream',
  '.bcmap': 'application/octet-stream',
  '.bin': 'application/octet-stream',
};

function rutaSegura(urlPath) {
  let decodificada;
  try {
    decodificada = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decodificada.includes('\0')) return null;
  const relativa = decodificada.replace(/^\/+/, '');
  const destino = path.resolve(RAIZ, relativa);
  const raizConSep = RAIZ.endsWith(path.sep) ? RAIZ : RAIZ + path.sep;
  if (destino !== RAIZ && !destino.startsWith(raizConSep)) return null;
  return destino;
}

function paginaError(titulo, detalle) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo} · Malla al Tiro</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F3EEE3;color:#141B34;font-family:system-ui,sans-serif;padding:24px}main{max-width:460px;background:#FFFDF8;border:1px solid rgba(20,27,52,.12);border-radius:20px;padding:28px;box-shadow:0 20px 50px -30px rgba(20,27,52,.5)}h1{font-size:24px;margin:0 0 8px}p{color:#667089;line-height:1.5;margin:0 0 16px}a{display:inline-block;background:#4A3FE0;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:12px}</style></head><body><main><h1>${titulo}</h1><p>${detalle}</p><a href="/">Volver al inicio</a></main></body></html>`;
}

const servidor = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Método no permitido');
    return;
  }
  let urlPath;
  try {
    urlPath = new URL(req.url, 'http://localhost').pathname;
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Solicitud inválida');
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  let destino = rutaSegura(urlPath);
  if (!destino) {
    res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(paginaError('Ruta no permitida', 'Esa dirección no pertenece a la app.'));
    return;
  }
  fs.stat(destino, (err, stats) => {
    if (!err && stats.isDirectory()) {
      const index = path.join(destino, 'index.html');
      if (fs.existsSync(index)) destino = index;
    }
    fs.stat(destino, (err2, stats2) => {
      if (err2 || !stats2.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(paginaError('No encontré esa página', 'Puede que el enlace esté mal escrito o que el archivo ya no exista. Vuelve al inicio para seguir con tu malla.'));
        return;
      }
      const ext = path.extname(destino).toLowerCase();
      const tipo = MIME[ext] || 'application/octet-stream';
      const cabeceras = {
        'Content-Type': tipo,
        'Content-Length': stats2.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      };
      if (ext === '.wasm') cabeceras['Cache-Control'] = 'public, max-age=86400';
      res.writeHead(200, cabeceras);
      if (req.method === 'HEAD') { res.end(); return; }
      const flujo = fs.createReadStream(destino);
      flujo.on('error', () => { try { res.destroy(); } catch { /* nada */ } });
      flujo.pipe(res);
    });
  });
});

function abrirNavegador(url) {
  try {
    let hijo;
    if (process.platform === 'win32') {
      hijo = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
    } else if (process.platform === 'darwin') {
      hijo = spawn('open', [url], { detached: true, stdio: 'ignore' });
    } else {
      hijo = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    }
    // Si el sistema no tiene cómo abrir el navegador, no botamos el servidor.
    hijo.on('error', () => {});
    hijo.unref();
  } catch {
    // Si no se puede abrir solo, el usuario entra manualmente.
  }
}

function escuchar(puerto, intento = 0) {
  servidor.once('error', (error) => {
    if (error && error.code === 'EADDRINUSE' && intento < MAX_INTENTOS) {
      escuchar(puerto + 1, intento + 1);
      return;
    }
    if (error && error.code === 'EADDRINUSE') {
      console.error(`No encontré un puerto libre entre ${PUERTO_BASE} y ${PUERTO_BASE + MAX_INTENTOS}.`);
    } else {
      console.error('No pude iniciar el servidor:', error.message || error);
    }
    process.exitCode = 1;
  });
  servidor.listen(puerto, '127.0.0.1', () => {
    const url = `http://localhost:${puerto}`;
    console.log('');
    console.log('  ⚡ Malla al Tiro está corriendo');
    console.log(`  → Abre ${url} en tu navegador`);
    if (puerto !== PUERTO_BASE) console.log(`  (el puerto ${PUERTO_BASE} estaba ocupado, usé el ${puerto})`);
    console.log('  Para detenerlo: Ctrl + C en esta ventana');
    console.log('');
    if (!NO_ABRIR) abrirNavegador(url);
  });
}

escuchar(PUERTO_BASE);
