// El motor del móvil: limpia una foto o un PDF dentro del propio teléfono.
//
// Hace lo mismo que la versión del ordenador con los escaneados
// (anonimizador/escaneados.py), y lo hace con todo:
//   1. Saca el texto de cada página con su posición: de dentro del PDF si lo
//      tiene, y si no (foto, escaneado), leyéndolo con el lector (tesseract).
//   2. Busca los datos con el detector (deteccion.js, idéntico al de Python).
//   3. Tapa cada dato con un recuadro negro sólido, que sustituye los píxeles.
//   4. LO VUELVE A LEER y comprueba que no sobrevive nada (comprobar). Si algo
//      sobrevive, no hay copia: una copia a medio limpiar es peor que ninguna.
//   5. La copia es una imagen por página (JPEG, o un PDF de JPEG): sin capa de
//      texto, sin metadatos, sin la ubicación GPS que llevan las fotos.
//
// Nada de esto sale del teléfono: las librerías están en vendor/ y la página
// prohíbe conectarse a ningún sitio (Content-Security-Policy en index.html).

import { analizarLinea, comprobar, nombresDeEmpresa, tiposPorSuForma } from "./deteccion.js";
import { pdfDeImagenes } from "./pdfsimple.js";

const ESCALA_PDF = 2.5;          // 180 ppp: el lector lee bien la letra de una factura
const LADO_MAXIMO = 2600;        // una foto de 12 Mpx se reduce: más no lee mejor y agota la memoria
const CALIDAD_JPEG = 0.86;
const MINIMO_PALABRAS = 3;       // menos que esto en una foto es que no se ha podido leer
const MAXIMO_PAGINAS = 15;       // cada página ocupa memoria hasta el final: un móvil no da para más
const CONFIANZA_MINIMA = 80;     // media de lo que el lector dice estar seguro de cada palabra (0-100)
// Cada página se lee de dos maneras y se tacha lo que encuentre cualquiera de
// las dos (03-12-2026): como documento ordenado (3), que sigue bien los
// renglones de una foto torcida, y buscando todo el texto disperso (11), que
// no se salta la letra pequeña de un pie de página. Cada una se dejaba datos
// que la otra veía.
const MODOS = ["3", "11"];

// ------------------------------------------------------------ las librerías

let pdfjs = null;
async function cargarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  }
  return pdfjs;
}

let lector = null;
async function cargarLector(avisar) {
  if (!lector) {
    avisar?.("Preparando el lector (solo la primera vez)…");
    const base = new URL("../vendor/tesseract/", import.meta.url).href;
    lector = await globalThis.Tesseract.createWorker("spa", 1, {
      workerPath: base + "worker.min.js",
      corePath: base + "tesseract-core-simd-lstm.wasm.js",
      langPath: base + "lang",
      workerBlobURL: false,
      gzip: true,
      cacheMethod: "none",
    });
  }
  return lector;
}

export async function cerrarLector() {
  if (lector) { await lector.terminate(); lector = null; }
}

// ------------------------------------------------- páginas como palabras

/** Una línea: sus palabras con su recuadro, y el texto tal como lo ve el
 *  detector (dos espacios entre columnas, como en el ordenador). */
function armarLinea(palabras) {
  palabras.sort((a, b) => a.x0 - b.x0);
  let texto = "";
  const trozos = [];
  palabras.forEach((p, i) => {
    if (i > 0) {
      const previa = palabras[i - 1];
      const alto = Math.max(p.y1 - p.y0, previa.y1 - previa.y0, 1);
      texto += (p.x0 - previa.x1) > alto * 1.2 ? "  " : " ";
    }
    trozos.push({ inicio: texto.length, fin: texto.length + p.texto.length, palabra: p });
    texto += p.texto;
  });
  return { texto, trozos, palabras };
}

function agruparEnLineas(palabras) {
  const ordenadas = [...palabras].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  const lineas = [];
  for (const p of ordenadas) {
    const centro = (p.y0 + p.y1) / 2, alto = p.y1 - p.y0;
    const linea = lineas.find((l) => Math.abs(l.centro - centro) <= Math.max(alto, l.alto) * 0.5);
    if (linea) {
      linea.palabras.push(p);
      linea.centro = (linea.centro * (linea.palabras.length - 1) + centro) / linea.palabras.length;
    } else {
      lineas.push({ centro, alto, palabras: [p] });
    }
  }
  return lineas.sort((a, b) => a.centro - b.centro).map((l) => armarLinea(l.palabras));
}

/** Para saber dónde empieza cada palabra dentro de un trozo de texto del PDF.
 *  pdf.js da el ancho del trozo entero; repartirlo a partes iguales entre las
 *  letras deja asomar la primera letra de un dato (un espacio es mucho más
 *  estrecho que una «M»). Se mide con una letra parecida y se escala al ancho
 *  real del trozo. */
let regla = null;
function anchoRelativo(texto, hasta) {
  if (!regla) regla = document.createElement("canvas").getContext("2d");
  regla.font = "100px Helvetica, Arial, sans-serif";
  const total = regla.measureText(texto).width || 1;
  return regla.measureText(texto.slice(0, hasta)).width / total;
}

/** El texto de un PDF, palabra a palabra, en píxeles del dibujo de la página. */
async function palabrasDelPdf(pagina, viewport) {
  const lib = pdfjs;
  const contenido = await pagina.getTextContent();
  const palabras = [];
  for (const item of contenido.items) {
    if (!item.str || !item.str.trim()) continue;
    const t = lib.Util.transform(viewport.transform, item.transform);
    const alto = Math.hypot(t[2], t[3]) || 10;
    const ancho = item.width * viewport.scale;
    const y0 = t[5] - alto * 0.88, y1 = t[5] + alto * 0.28;
    const porLetra = ancho / item.str.length;
    const expresion = /\S+/g;
    let m;
    while ((m = expresion.exec(item.str)) !== null) {
      palabras.push({
        texto: m[0],
        x0: t[4] + ancho * anchoRelativo(item.str, m.index),
        x1: t[4] + ancho * anchoRelativo(item.str, m.index + m[0].length),
        y0, y1, porLetra, delPdf: true,
      });
    }
  }
  // Un PDF parte a veces una palabra en dos trozos pegados («Sán» + «chez»):
  // si no hay hueco entre ellos, son la misma palabra.
  palabras.sort((a, b) => (Math.round(a.y0) - Math.round(b.y0)) || (a.x0 - b.x0));
  const unidas = [];
  for (const p of palabras) {
    const previa = unidas[unidas.length - 1];
    if (previa && Math.abs(previa.y0 - p.y0) < 2 && p.x0 - previa.x1 < Math.min(previa.porLetra, p.porLetra) * 0.2
        && p.x0 >= previa.x0) {
      previa.texto += p.texto; previa.x1 = p.x1;
    } else {
      unidas.push({ ...p });
    }
  }
  return unidas;
}

/** Una copia de la página solo para LEER: en grises, sin sombras y con
 *  contraste. Se divide cada punto por el fondo que tiene alrededor (una
 *  versión muy borrosa de la propia foto), así una sombra o una luz desigual
 *  dejan de tapar la letra. Los recuadros se ponen sobre la página de verdad,
 *  que tiene el mismo tamaño, así que las posiciones valen para las dos. */
function paraLeer(lienzo) {
  const { width: ancho, height: alto } = lienzo;
  const chico = lienzoDe(Math.max(1, Math.round(ancho / 24)), Math.max(1, Math.round(alto / 24)));
  const cc = chico.getContext("2d");
  cc.imageSmoothingQuality = "high";
  cc.drawImage(lienzo, 0, 0, chico.width, chico.height);
  const fondo = lienzoDe(ancho, alto);
  const fc = fondo.getContext("2d", { willReadFrequently: true });
  fc.filter = "blur(2px)";
  fc.imageSmoothingQuality = "high";
  fc.drawImage(chico, 0, 0, ancho, alto);
  const f = fc.getImageData(0, 0, ancho, alto).data;
  const salida = lienzoDe(ancho, alto);
  const sc = salida.getContext("2d", { willReadFrequently: true });
  const datos = lienzo.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, ancho, alto);
  const d = datos.data;
  for (let i = 0; i < d.length; i += 4) {
    const gris = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const base = Math.max(40, 0.299 * f[i] + 0.587 * f[i + 1] + 0.114 * f[i + 2]);
    // Texto oscuro sobre fondo claro: se estira para que el fondo sea blanco.
    let v = Math.min(255, (gris / base) * 255);
    v = Math.max(0, Math.min(255, (v - 60) * 1.35));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  sc.putImageData(datos, 0, 0);
  return salida;
}

/** Lo que lee el lector en una imagen: sus RENGLONES, con sus palabras.
 *  Se usan los renglones del propio lector y no se agrupan por altura,
 *  porque el lector sabe seguir un renglón torcido. Agrupando por altura, una
 *  foto torcida partía «Transportes Pérez Inventado, S.L.» en dos renglones y
 *  ni el detector ni la comprobación la reconocían (02-12-2026). */
/** Se lee la página ampliada: la letra pequeña de un pie de página (dirección,
 *  CIF, cuentas del proveedor) mide en una foto 12 o 14 puntos de alto, y a
 *  ese tamaño el lector ni la ve. Lo que no se lee no se tacha ni se comprueba:
 *  una foto así salía como «Listo» con el pie entero a la vista (03-12-2026).
 *  Las posiciones se devuelven en el tamaño de la página de verdad. */
const LADO_LECTURA = 4000;
const AMPLIAR_COMO_MUCHO = 2.2;

function ampliado(lienzo) {
  const factor = Math.min(AMPLIAR_COMO_MUCHO, LADO_LECTURA / Math.max(lienzo.width, lienzo.height));
  if (factor <= 1.05) return { lienzo, factor: 1 };
  const grande = lienzoDe(lienzo.width * factor, lienzo.height * factor);
  const ctx = grande.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(lienzo, 0, 0, grande.width, grande.height);
  return { lienzo: grande, factor: grande.width / lienzo.width };
}

async function leerImagen(lienzo, avisar, modo = MODOS[0]) {
  const motor = await cargarLector(avisar);
  await motor.setParameters({ tessedit_pageseg_mode: modo });
  const { lienzo: grande, factor } = ampliado(paraLeer(lienzo));
  const { data } = await motor.recognize(grande, {}, { blocks: true, text: false });
  grande.width = grande.height = 0;              // devuelve la memoria ya
  const renglones = [];
  for (const bloque of data.blocks || []) {
    for (const parrafo of bloque.paragraphs || []) {
      for (const linea of parrafo.lines || []) {
        const palabras = [];
        for (const w of linea.words || []) {
          if (w.text && w.text.trim() && w.confidence >= 30) {
            palabras.push({ texto: w.text.trim(), x0: w.bbox.x0 / factor, y0: w.bbox.y0 / factor,
              x1: w.bbox.x1 / factor, y1: w.bbox.y1 / factor, confianza: w.confidence });
          }
        }
        if (palabras.length) renglones.push(palabras);
      }
    }
  }
  return renglones;
}

/** La página leída de las dos maneras: {modo: renglones}. */
async function leerDeLasDosManeras(lienzo, avisar) {
  const lecturas = {};
  for (const modo of MODOS) lecturas[modo] = await leerImagen(lienzo, avisar, modo);
  return lecturas;
}

/** Las líneas de las dos lecturas, una lista detrás de otra. Repetidas no
 *  molestan: lo que se tapa es un conjunto de palabras. */
const lineasDeLasDos = (lecturas, recuadros = []) => Object.values(lecturas).flatMap((r) => lineasLeidas(r, recuadros));

/** Renglones del lector -> líneas para el detector. Sin lo que sea uno de
 *  nuestros recuadros (ver esRecuadro). */
const lineasLeidas = (renglones, recuadros = []) => renglones
  .map((palabras) => palabras.filter((w) => !esRecuadro(w, recuadros)))
  .filter((palabras) => palabras.length)
  .map((palabras) => armarLinea(palabras));

// ------------------------------------------------------------- tachar

/** Lo que se quitó y se sigue leyendo, aunque sea suelto. Además de lo que
 *  mira comprobar() (igual que en el ordenador), aquí se mira cada palabra
 *  quitada por separado: en una foto, un dato puede releerse partido en dos
 *  renglones («Transportes» | «Pérez Inventado») y entero no aparece. Cuentan
 *  las palabras de 5 letras o más y los números de 4 cifras o más: lo más
 *  corto coincide por casualidad con cualquier cosa. */
function restosDe(quitado, lineas) {
  const leidas = new Set(lineas.flatMap((l) => l.palabras.map((p) => plano(p.texto).replace(/[^\p{L}\p{N}]/gu, ""))));
  const restos = new Set();
  for (const trozo of quitado) {
    for (const palabra of trozo.split(/\s+/)) {
      const limpia = plano(palabra).replace(/[^\p{L}\p{N}]/gu, "");
      const cuenta = /^\d+$/.test(limpia) ? limpia.length >= 4 : limpia.length >= 5;
      if (cuenta && leidas.has(limpia)) restos.add(limpia);
    }
  }
  return [...restos].map(() => "se sigue leyendo una palabra de lo que se quitó");
}

const plano = (t) => t.replace(/\s+/g, "").toLowerCase();
const MINIMO_PARA_COMPARAR = 5;

/** El lector pone a veces minúscula donde había mayúscula («Pérez
 *  inventado, S.L.») y entonces el nombre ya no parece una empresa. Se mira
 *  también la línea con cada palabra en mayúscula inicial (misma longitud,
 *  mismas posiciones), y de ahí solo se toman las empresas. */
const conIniciales = (texto) => texto.replace(/(^|\s)(\p{Ll})/gu, (_, espacio, letra) => espacio + letra.toUpperCase());

function hallazgosDe(linea, terminos, nunca, ajustes, leida) {
  const hallazgos = analizarLinea(linea.texto, terminos, nunca, ajustes);
  if (leida) {
    for (const h of analizarLinea(conIniciales(linea.texto), [], nunca, ajustes)) {
      if (h.tipo.includes("Empresa") && !hallazgos.some((o) => o.inicio < h.fin && h.inicio < o.fin && o.fin >= h.fin)) {
        hallazgos.push(h);
      }
    }
  }
  return hallazgos;
}

/** Qué palabras hay que tapar en una página, y lo que se ha quitado. */
function decidir(lineas, terminos, nunca, ajustes, leida = false) {
  const tapar = new Set(), quitado = [], tachados = [];
  for (const linea of lineas) {
    for (const h of hallazgosDe(linea, terminos, nunca, ajustes, leida)) {
      const afectadas = linea.trozos.filter((t) => t.inicio < h.fin && h.inicio < t.fin).map((t) => t.palabra);
      if (!afectadas.length) continue;
      afectadas.forEach((p) => tapar.add(p));
      quitado.push(afectadas.map((p) => p.texto).join(" "));
      tachados.push(h.tipo);
    }
  }
  // Lo que se quita en un sitio se quita en toda la página: el membrete no
  // lleva etiqueta delante (escaneados.py hace lo mismo).
  const repetidos = new Set(quitado.flatMap((t) => t.split(/\s+/)).map(plano)
    .filter((t) => t.length >= MINIMO_PARA_COMPARAR));
  for (const linea of lineas) {
    for (const p of linea.palabras) {
      if (!tapar.has(p) && [...repetidos].some((r) => plano(p.texto).includes(r))) tapar.add(p);
    }
  }
  return { tapar: [...tapar], quitado, tachados };
}

/** Tapa las palabras y devuelve los recuadros puestos (con su margen). */
function taparEn(lienzo, palabras) {
  const ctx = lienzo.getContext("2d");
  ctx.fillStyle = "#000";
  const recuadros = [];
  for (const p of palabras) {
    const alto = p.y1 - p.y0;
    const margen = Math.max(2, alto * 0.18);
    // En un PDF con texto la posición de cada letra es una estimación: se tapa
    // con más holgura a los lados. Tachar un pelo de más es el lado seguro.
    const lado = p.delPdf ? Math.max(margen, alto * 0.45) : margen;
    const r = { x0: p.x0 - lado, y0: p.y0 - margen, x1: p.x1 + lado, y1: p.y1 + margen };
    ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    recuadros.push(r);
  }
  return recuadros;
}

/** ¿Esta palabra leída es, sobre todo, uno de nuestros recuadros negros? El
 *  lector «lee» letras inventadas en un rectángulo negro («MMMM», «NINE»);
 *  eso no es un dato que sobreviva, es el propio recuadro. Lo que asoma
 *  fuera de un recuadro sí cuenta: por eso se pide que la palabra esté
 *  dentro en más de la mitad. */
function esRecuadro(palabra, recuadros) {
  const area = Math.max(1, (palabra.x1 - palabra.x0) * (palabra.y1 - palabra.y0));
  let dentro = 0;
  for (const r of recuadros) {
    const ancho = Math.min(palabra.x1, r.x1) - Math.max(palabra.x0, r.x0);
    const alto = Math.min(palabra.y1, r.y1) - Math.max(palabra.y0, r.y0);
    if (ancho > 0 && alto > 0) dentro += ancho * alto;
  }
  return dentro / area > 0.5;
}

// ------------------------------------------------------------- páginas

function lienzoDe(ancho, alto) {
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(ancho); lienzo.height = Math.round(alto);
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

async function* paginasDePdf(bytes) {
  const lib = await cargarPdfjs();
  const base = new URL("../vendor/pdfjs/", import.meta.url).href;
  const documento = await lib.getDocument({
    // Sin las tablas de caracteres chinos, japoneses y coreanos (cmaps): son
    // 170 archivos que un documento en español no usa.
    data: bytes, isEvalSupported: false,
    standardFontDataUrl: base + "standard_fonts/", wasmUrl: base + "wasm/",
  }).promise;
  try {
    if (documento.numPages > MAXIMO_PAGINAS) {
      throw new Error(`tiene ${documento.numPages} páginas y en el teléfono se limpian como mucho ${MAXIMO_PAGINAS}; `
        + "pásalo por partes o límpialo en el ordenador");
    }
    for (let n = 1; n <= documento.numPages; n++) {
      const pagina = await documento.getPage(n);
      const viewport = pagina.getViewport({ scale: ESCALA_PDF });
      const lienzo = lienzoDe(viewport.width, viewport.height);
      await pagina.render({ canvasContext: lienzo.getContext("2d"), viewport }).promise;
      const palabras = await palabrasDelPdf(pagina, viewport);
      const puntos = pagina.getViewport({ scale: 1 });
      yield { numero: n, total: documento.numPages, lienzo, palabras, conTexto: palabras.length > 0,
        anchoPt: puntos.width, altoPt: puntos.height };
      pagina.cleanup();
    }
  } finally {
    await documento.destroy();
  }
}

async function paginaDeFoto(archivo) {
  const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height));
  const lienzo = lienzoDe(imagen.width * escala, imagen.height * escala);
  lienzo.getContext("2d").drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close?.();
  return { numero: 1, total: 1, lienzo, palabras: null, conTexto: false };
}

const aJpeg = (lienzo) => new Promise((ok, mal) =>
  lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se ha podido guardar la imagen"))), "image/jpeg", CALIDAD_JPEG));

async function miniatura(lienzo, lado = 160) {
  const escala = Math.min(1, lado / Math.max(lienzo.width, lienzo.height));
  const chico = lienzoDe(lienzo.width * escala, lienzo.height * escala);
  chico.getContext("2d").drawImage(lienzo, 0, 0, chico.width, chico.height);
  return aJpeg(chico);
}

// ------------------------------------------------------------- todo junto

export const esPdf = (archivo) => archivo.type === "application/pdf" || /\.pdf$/i.test(archivo.name);
export const esImagen = (archivo) => /^image\/(jpeg|png|webp|bmp)$/.test(archivo.type)
  || /\.(jpe?g|png|webp|bmp)$/i.test(archivo.name);

/**
 * Limpia un archivo. Devuelve {limpio, motivo, tachados, copia (Blob o null),
 * nombreCopia, miniatura, paginas, avisos}.
 * @param {File} archivo
 * @param {{terminos: string[], nunca: string[], ajustes: Set<string>}} ajustes
 * @param {(texto: string) => void} avisar
 */
export async function limpiar(archivo, { terminos, nunca, ajustes }, avisar = () => {}) {
  const resultado = { limpio: false, motivo: "", tachados: [], copia: null, nombreCopia: "",
    miniatura: null, vista: null, paginas: 0, avisos: [] };
  if (!esPdf(archivo) && !esImagen(archivo)) {
    resultado.motivo = "No sé limpiar este tipo de archivo. Sé limpiar fotos (JPG, PNG) y PDF.";
    return resultado;
  }

  // 1. Leer todas las páginas, con su texto y su posición.
  const paginas = [];
  if (esPdf(archivo)) {
    for await (const p of paginasDePdf(new Uint8Array(await archivo.arrayBuffer()))) {
      avisar(`Leyendo la página ${p.numero} de ${p.total}…`);
      if (!p.conTexto) p.lecturas = await leerDeLasDosManeras(p.lienzo, avisar);   // escaneado
      paginas.push(p);
    }
  } else {
    const p = await paginaDeFoto(archivo);
    avisar("Leyendo la foto…");
    p.lecturas = await leerDeLasDosManeras(p.lienzo, avisar);
    paginas.push(p);
  }
  resultado.paginas = paginas.length;
  for (const p of paginas) p.lineas = p.lecturas ? lineasDeLasDos(p.lecturas) : agruparEnLineas(p.palabras);

  const leidas = paginas.reduce((n, p) => n + p.lineas.reduce((m, l) => m + l.palabras.length, 0), 0);
  // La confianza se mide en cada una de las dos lecturas y vale la peor: si
  // una de ellas no saca nada o va a tientas, la foto no se da por buena
  // (03-12-2026: una foto mala daba una lectura vacía, la medida se quedaba sin
  // valor y la foto pasaba como «Listo»).
  for (const p of paginas.filter((pag) => pag.lecturas)) {
    for (const renglones of Object.values(p.lecturas)) {
      const palabras = renglones.flat();
      const media = palabras.length >= MINIMO_PALABRAS
        ? palabras.reduce((n, w) => n + w.confianza, 0) / palabras.length : 0;
      resultado.confianza = Math.min(resultado.confianza ?? 100, media);
    }
  }

  // Lo que no se puede leer bien no se da por limpio: si el lector va a
  // tientas, se le escapará justo lo que no ve, y al releer tampoco lo verá.
  if (resultado.confianza !== undefined && resultado.confianza < CONFIANZA_MINIMA) {
    resultado.motivo = "La foto se lee mal (borrosa, con sombras o torcida) y se podría escapar algún dato "
      + "sin que se note. No se ha hecho copia: hazla otra vez de frente, con buena luz y sin sombras.";
    return resultado;
  }

  if (globalThis.__bancoDePruebas) resultado.lecturas = paginas.map((p) => p.lineas.map((l) => l.texto).join("\n"));

  // 2. Los nombres de empresa se buscan en todo el documento (como en el ordenador).
  const todo = paginas.map((p) => p.lineas.map((l) => l.texto).join("\n")).join("\n");
  const terminosDoc = [...terminos];
  const nuncaMin = nunca.map((n) => n.toLowerCase());
  const todoLeido = paginas.filter((p) => p.lecturas).map((p) => p.lineas.map((l) => conIniciales(l.texto)).join("\n")).join("\n");
  for (const nombre of [...nombresDeEmpresa(todo, ajustes), ...nombresDeEmpresa(todoLeido, ajustes)]) {
    if (!terminosDoc.includes(nombre) && !nuncaMin.includes(nombre.toLowerCase())) terminosDoc.push(nombre);
  }

  // 3 y 4. Tachar y volver a leer cada página tachada. Si al releer aparece
  // algo que la primera lectura no vio (el lector lee distinto cada vez: una
  // @ por una Q), se tacha también y se vuelve a leer, hasta tres vueltas. La
  // copia solo sale si la última lectura no encuentra nada.
  const VUELTAS = 3;
  const supervivientes = [];
  for (const p of paginas) {
    const leida = Boolean(p.lecturas);
    let { tapar, quitado, tachados } = decidir(p.lineas, terminosDoc, nunca, ajustes, leida);
    resultado.tachados.push(...tachados);
    if (!tapar.length) continue;
    const antes = tiposPorSuForma(p.lineas.map((l) => l.texto).join("\n"), ajustes);
    const recuadros = [];
    let quedan = [];
    for (let vuelta = 1; vuelta <= VUELTAS; vuelta++) {
      recuadros.push(...taparEn(p.lienzo, tapar));
      avisar(paginas.length > 1 ? `Comprobando la página ${p.numero} de ${paginas.length}…` : "Comprobando que no quede nada…");
      const lineas = lineasDeLasDos(await leerDeLasDosManeras(p.lienzo, avisar), recuadros);
      const relectura = lineas.map((l) => l.texto).join("\n");
      if (globalThis.__bancoDePruebas) resultado.relecturas = [...(resultado.relecturas || []), relectura];
      quedan = [...comprobar(relectura, quitado, antes, terminosDoc, nunca, ajustes), ...restosDe(quitado, lineas),
        ...lineas.flatMap((l) => hallazgosDe(l, [], nunca, ajustes, true).filter((h) => h.tipo.includes("Empresa"))
          .map(() => "al releer se reconoce una empresa"))];
      if (!quedan.length || vuelta === VUELTAS) break;
      const otra = decidir(lineas, terminosDoc, nunca, ajustes, true);
      const nuevas = [...otra.quitado];
      // Lo que se quitó y aún se lee: se tapa donde se lea ahora.
      const restos = new Set(quitado.flatMap((q) => q.split(/\s+/))
        .map((w) => plano(w).replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => w.length >= 4));
      for (const linea of lineas) {
        for (const w of linea.palabras) {
          if (restos.has(plano(w.texto).replace(/[^\p{L}\p{N}]/gu, ""))) otra.tapar.push(w);
        }
      }
      if (!otra.tapar.length) break;          // sobrevive algo que no sé dónde está: a revisión
      tapar = otra.tapar;
      quitado = [...quitado, ...nuevas];
      resultado.tachados.push(...otra.tachados);
    }
    for (const motivo of quedan) supervivientes.push(paginas.length > 1 ? `página ${p.numero}: ${motivo}` : motivo);
  }
  if (supervivientes.length) {
    resultado.motivo = "Al releer la copia tachada todavía se reconoce algo. No se ha hecho copia: "
      + "revísalo tú o añade lo que falte en «Palabras que se tachan siempre».";
    resultado.avisos = supervivientes;
    return resultado;
  }

  // 5. La copia: imágenes sin texto ni metadatos.
  avisar("Guardando la copia…");
  const base = archivo.name.replace(/\.[^.]+$/, "");
  if (esPdf(archivo)) {
    const hojas = [];
    for (const p of paginas) {
      hojas.push({ jpeg: new Uint8Array(await (await aJpeg(p.lienzo)).arrayBuffer()),
        anchoPx: p.lienzo.width, altoPx: p.lienzo.height, anchoPt: p.anchoPt, altoPt: p.altoPt });
    }
    resultado.copia = new Blob([pdfDeImagenes(hojas)], { type: "application/pdf" });
    resultado.nombreCopia = `${base} (limpio).pdf`;
  } else {
    resultado.copia = await aJpeg(paginas[0].lienzo);
    resultado.nombreCopia = `${base} (limpio).jpg`;
  }
  resultado.miniatura = await miniatura(paginas[0].lienzo);
  resultado.vista = await miniatura(paginas[0].lienzo, 1400);     // para «Ver» en el propio teléfono
  resultado.limpio = true;
  if (!resultado.tachados.length) {
    resultado.avisos.push("No se ha encontrado nada que tachar. Revísalo: que no se encuentre no siempre es que no haya.");
  }
  return resultado;
}
