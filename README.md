# ⚡ Malla al Tiro

Tu malla curricular ordenada, al día y sin vueltas: sube el PDF o una foto de tu malla, marca qué ramos aprobaste, cuáles estás cursando y cuáles te faltan, y la app te dice **qué puedes tomar ahora, qué se desbloquea, qué puedes adelantar y cuánto te queda para titularte**.

Funciona **100% en tu computador**: tu malla y el documento original no se suben a ningún servidor. Todo queda guardado en tu navegador (estado en `localStorage`, PDF/foto en `IndexedDB`).

---

## Cómo partir

1. Ten instalado [Node.js](https://nodejs.org) (versión 18 o superior; el botón "LTS" sirve).
2. Haz **doble clic en `iniciar.bat`** (Windows).
   - Se abre una ventanita negra con el servidor local y, si todo va bien, tu navegador se abre solo en `http://localhost:4173`.
   - Si el puerto 4173 está ocupado, la app busca el siguiente libre y te avisa en la ventanita.
   - Para apagarla: cierra la ventanita o presiona `Ctrl + C` en ella.
3. También puedes partir a mano desde la carpeta del proyecto:

   ```bash
   npm start            # o: node server.mjs
   node server.mjs --no-open   # sin abrir el navegador automáticamente
   ```

> No hay que instalar dependencias ni compilar nada: el proyecto es HTML + CSS + JavaScript "puro" y las librerías (lector de PDF, OCR y fuentes) ya vienen incluidas en `vendor/`.
> Si abres `index.html` con doble clic (sin el servidor) puede que algunas cosas no funcionen por las restricciones de `file://`; usa `iniciar.bat` / `npm start`.

### Primera vez

- **Subir PDF o foto**: arrastra tu malla (PDF, JPG, PNG o WEBP) al recuadro, o haz clic para elegirla. La app lee el texto del PDF; si es una foto o un PDF escaneado, usa OCR local (español + inglés) para reconocer los ramos.
- **Revisar antes de guardar**: siempre te muestra una tabla editable con lo que encontró (semestre, código, nombre, créditos, prerrequisitos y estado). Ahí corriges, quitas o agregas filas antes de confirmar. El documento original queda guardado para que lo puedas ver después en Ajustes.
- **Probar con malla de ejemplo**: carga una malla de Ingeniería Civil Informática (45 ramos, 10 semestres) con ramos ya aprobados y en curso para que juegues con la app sin subir nada.
- **Crear desde cero**: crea tu malla a mano, ramo por ramo.

---

## Qué puedes hacer

| Vista | Para qué sirve |
|---|---|
| **Resumen** | Cuántos créditos llevas aprobados / en curso / pendientes, tu porcentaje de avance, los ramos que **puedes tomar ahora**, los que puedes **adelantar** (de semestres más adelante) y los hitos de créditos que vienen. |
| **Mi malla** | Todas tus columnas por semestre. Haz clic en un ramo para editarlo; usa el **✓** para marcarlo como aprobado al tiro (te avisa qué se desbloquea); arrastra ramos entre semestres; busca y filtra por estado. Al pasar el mouse por un ramo se resaltan sus prerrequisitos y los ramos que dependen de él. |
| **Planificador** | Elige los ramos que quieres tomar este semestre respetando tu **tope de créditos** y el cupo que ocupan los ramos en curso. Puedes armarlo automáticamente y ver la simulación: créditos que tendrías y ramos que se desbloquearían. |
| **Mi ruta** | Simulación de los semestres que te faltan hasta terminar, respetando prerrequisitos, créditos mínimos y tope por semestre. Te dice cuántos semestres te faltarían y cuáles ramos quedan fuera del plan (y por qué). |
| **Ajustes** | Nombre de la carrera e institución, tope de créditos por semestre, semestre actual (automático o manual), documento original (verlo o quitarlo), respaldo JSON (exportar / importar) y opciones para restaurar el ejemplo o borrar todo. |

### Reglas que usa la app

- Un **prerrequisito** cuenta como cumplido solo si el ramo está **aprobado**.
- Los **créditos mínimos aprobados** que pide un ramo (por ejemplo, una práctica que exige 80 créditos) también se calculan solo con ramos aprobados.
- Un ramo **en curso** ocupa cupo del semestre actual, pero no desbloquea otros ramos hasta que lo apruebes.
- **Semestre actual automático**: el semestre más bajo con ramos en curso; si no hay, el más bajo con ramos pendientes o reprobados. Lo puedes fijar a mano en Ajustes.
- **Adelantable**: un ramo pendiente de un semestre posterior al actual cuyos prerrequisitos y créditos mínimos ya cumples.
- La **simulación de ruta** asume que apruebas todo lo que inscribes y que los ramos en curso se aprueban al cierre del semestre actual.

### Estados de un ramo

- **Aprobado** (verde) · **En curso** (azul) · **Pendiente** (gris) · **Reprobado** (rojo).
- En cada ramo puedes guardar además: código, nombre, créditos, semestre, prerrequisitos (con búsqueda y validación de círculos viciosos) y créditos mínimos aprobados.

---

## Publicar en Vercel (opcional)

La app es 100% estática, así que se puede publicar gratis en Vercel y usarla desde el celular o cualquier compu. El repo ya viene configurado (`vercel.json` + `scripts/build-vercel.mjs`):

- El comando de build `node scripts/build-vercel.mjs` copia solo lo necesario (`index.html`, `css/`, `js/`, `vendor/`) a `dist/`.
- Vercel publica `dist/` como sitio estático. **No** se usa `server.mjs` en Vercel: ese archivo es solo el lanzador local para tu computador.
- Funciona igual que en local: cada persona guarda su malla en su propio navegador (localStorage + IndexedDB), nada se envía a un servidor.

Formas de desplegar:

1. **Desde la web de Vercel**: importa el repo/carpeta del proyecto (no hace falta cambiar nada en la configuración; `vercel.json` manda). Si lo subes a mano, sube la carpeta del proyecto con `vercel.json` y `scripts/` incluidos.
2. **Con la CLI** (desde la carpeta del proyecto):

   ```bash
   npx vercel        # prueba
   npx vercel --prod # producción
   ```

Si quieres probar el resultado localmente antes de publicar:

```bash
node scripts/build-vercel.mjs   # genera dist/
```

> Nota: si alguna vez ves en el log de Vercel el mensaje *"Using server.mjs as the root entrypoint"*, significa que tomó `server.mjs` como servidor en vez de usar `vercel.json`; revisa que `vercel.json` y `scripts/build-vercel.mjs` estén en la raíz del proyecto que estás desplegando.

---

## Tus datos y respaldos

- Todo se guarda **solo en este navegador y en este computador**. Si cambias de navegador, de equipo o borras los datos del sitio, parte de cero (o importa un respaldo).
- En **Ajustes → Descargar respaldo (.json)** guardas tu malla, estados, selección y ajustes en un archivo. El documento original (PDF/foto) **no** va dentro del JSON: se queda en el navegador.
- **Importar respaldo (.json)** acepta tanto el archivo que exporta la app como un JSON con la pura malla.
- Si quieres empezar de nuevo, **Ajustes → Borrar todos mis datos** limpia el estado y el documento guardado (pide confirmación).

---

## Consejos para que la lectura de tu malla salga mejor

- **PDF con texto real** (el que descargas del portal de tu universidad): es el mejor caso, la app lee los códigos, nombres, créditos y prerrequisitos directo del texto.
- **PDF escaneado o foto**: la app activa OCR local (tarda unos segundos y la primera vez carga el idioma). Mientras más nítida y derecha la foto, mejor. Revisa con calma la tabla de importación: el OCR puede confundir letras con números (por ejemplo `I` con `1`), así que corrige lo que haga falta ahí mismo.
- La app lee hasta las primeras 8 páginas de un PDF.
- Formato de código esperado: 2 a 6 letras + 2 a 4 dígitos (por ejemplo `MAT101`, `ICI401`); también acepta códigos con guion o punto (`FIS-201`).
- Si tu malla no usa códigos, la app te avisa y te ofrece códigos provisorios (`RAMO01`, `RAMO02`…) para que los edites.

---

## Estructura del proyecto

```
malla-al-tiro/
├─ iniciar.bat          Lanzador para Windows (doble clic)
├─ server.mjs           Servidor estático local sin dependencias (Node)
├─ vercel.json          Configuración de despliegue estático en Vercel
├─ scripts/
│  └─ build-vercel.mjs  Arma dist/ con los archivos estáticos para Vercel
├─ index.html           Página única de la app
├─ css/styles.css       Estilos (tema tinta/papel, responsive)
├─ js/
│  ├─ app.js            Punto de entrada, eventos y navegación
│  ├─ vistas.js         HTML de cada vista (Resumen, Mi malla, Planificador, Mi ruta, Ajustes)
│  ├─ modales.js        Modal de ramo, visor del documento e importador
│  ├─ logica.js         Reglas: elegibilidad, cupo, adelantables, simulación de ruta
│  ├─ parser.js         Interpretación de texto/OCR de una malla (sin DOM)
│  ├─ extraer.js        Lectura de PDF (pdf.js) y OCR local (Tesseract.js)
│  ├─ almacen.js        Persistencia en localStorage e IndexedDB
│  ├─ demo.js           Malla de ejemplo
│  ├─ ui.js / iconos.js Ayudantes de interfaz e íconos SVG
├─ vendor/              pdf.js, Tesseract.js (worker + core + idiomas), fuentes
└─ tests/               Pruebas automáticas (node --test)
```

### Pruebas

```bash
npm test        # o: node --test tests/
```

Cubren las reglas de negocio (métricas, disponibles, adelantables, cupo, armado automático, simulación de créditos y de ruta) y el parser de mallas (columnas, tabla, lista, códigos pegados y fallback).

---

## Créditos y licencias

- [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) para leer y mostrar PDFs.
- [Tesseract.js](https://tesseract.projectnaptha.com/) (Apache 2.0) para OCR local.
- Fuentes Bricolage Grotesque y Plus Jakarta Sans (SIL Open Font License), incluidas en `vendor/fonts/`.
- Las licencias originales están en `vendor/`.

Hecho con cariño y rabia en Chile 🇨🇱. Ponte matón con tu malla.
