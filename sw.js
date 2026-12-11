// Guarda la app entera en el teléfono para que funcione sin conexión.
// Lo escribe herramientas/hacer_sw.py: no lo toques a mano.
// No guarda ni ve documentos: solo los archivos de la propia app.
const VERSION = "224aa4dac7d3";
const ARCHIVOS = [
  "./",
  "estilos.css",
  "fuentes/atkinson-hyperlegible-latin-400-normal.woff2",
  "fuentes/atkinson-hyperlegible-latin-700-normal.woff2",
  "iconos/icono-192-maskable.png",
  "iconos/icono-192.png",
  "iconos/icono-512-maskable.png",
  "iconos/icono-512.png",
  "index.html",
  "js/almacen.js",
  "js/app.js",
  "js/deteccion.js",
  "js/motor.js",
  "js/pdfsimple.js",
  "manifest.webmanifest",
  "vendor/pdfjs/pdf.min.mjs",
  "vendor/pdfjs/pdf.worker.min.mjs",
  "vendor/pdfjs/standard_fonts/FoxitDingbats.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixed.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerif.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb",
  "vendor/pdfjs/standard_fonts/FoxitSymbol.pfb",
  "vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf",
  "vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf",
  "vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf",
  "vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf",
  "vendor/pdfjs/wasm/openjpeg.wasm",
  "vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js",
  "vendor/pdfjs/wasm/qcms_bg.wasm",
  "vendor/tesseract/lang/spa.traineddata.gz",
  "vendor/tesseract/tesseract-core-simd-lstm.wasm.js",
  "vendor/tesseract/tesseract.min.js",
  "vendor/tesseract/worker.min.js"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Primero lo guardado: así abre igual con o sin conexión. Nunca se pide nada
// que no sea de la propia app.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
