// Lo que no puede romperse sin que nadie se entere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ajustesDe, analizarLinea } from "../js/deteccion.js";
import { pdfDeImagenes } from "../js/pdfsimple.js";

const raiz = new URL("../", import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), "utf-8");
const nuestros = ["index.html", "estilos.css", "sw.js", "manifest.webmanifest",
  ...readdirSync(new URL("js/", raiz)).map((f) => `js/${f}`)];

test("la app no lleva ninguna dirección de internet", () => {
  for (const archivo of nuestros) {
    assert.doesNotMatch(leer(archivo), /https?:\/\//, `${archivo} tiene una dirección de internet`);
  }
});

test("el navegador tiene prohibido conectarse fuera de la propia app", () => {
  const politica = leer("index.html").match(/Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.match(politica, /default-src 'self'/);
  assert.match(politica, /connect-src 'self' blob: data:;/);
  assert.match(politica, /form-action 'none'/);
  assert.doesNotMatch(politica, /\*/);
});

test("el service worker guarda todos los archivos que usa la app", () => {
  const sw = leer("sw.js");
  for (const archivo of [...nuestros.filter((a) => a !== "sw.js"), "vendor/tesseract/lang/spa.traineddata.gz",
    "vendor/tesseract/tesseract-core-simd-lstm.wasm.js", "vendor/pdfjs/pdf.worker.min.mjs"]) {
    assert.ok(sw.includes(`"${archivo}"`), `sw.js no guarda ${archivo}`);
  }
});

test("las casillas: de serie se tacha todo menos médicos y hospitales", () => {
  // El nº de colegiado va en la casilla de médicos: desmarcada, se deja.
  assert.deepEqual([...ajustesDe({})].sort(), ["sin:Colegiado"]);
  assert.deepEqual([...ajustesDe({ telefonos: false })].sort(), ["sin:Colegiado", "sin:Teléfono"]);
  assert.deepEqual([...ajustesDe({ medicos: true })].sort(), ["Personal sanitario"]);
  assert.deepEqual([...ajustesDe({ medicos: false, centros: true })].sort(), ["Centro", "sin:Colegiado"]);
});

test("quitar la casilla del teléfono lo deja visible y el resto no", () => {
  const linea = "Teléfono: 612 34 56 78  DNI: 12345678Z";
  const tipos = analizarLinea(linea, [], [], ajustesDe({ telefonos: false })).map((h) => h.tipo);
  assert.ok(!tipos.some((t) => t.includes("Teléfono")));
  assert.ok(tipos.some((t) => t.includes("DNI")));
});

test("el PDF de imágenes está bien formado", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = new TextDecoder("latin1").decode(pdfDeImagenes([
    { jpeg, anchoPx: 10, altoPx: 20, anchoPt: 595, altoPt: 842 },
    { jpeg, anchoPx: 10, altoPx: 20, anchoPt: 842, altoPt: 595 },
  ]));
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.match(pdf, /\/Count 2/);
  const inicio = Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.ok(pdf.slice(inicio).startsWith("xref"), "la tabla xref está donde dice");
  for (const [, n, pos] of pdf.slice(inicio).matchAll(/^(\d{10}) 00000 n $/gm).map((m, i) => [m, i + 1, Number(m[1])])) {
    assert.ok(pdf.slice(pos).startsWith(`${n} 0 obj`), `el objeto ${n} está donde dice la xref`);
  }
  assert.doesNotMatch(pdf, /\/Info|\/Author|\/Producer/, "sin metadatos");
});

