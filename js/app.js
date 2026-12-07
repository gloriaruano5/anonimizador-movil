// La app: tres pestañas y el cableado. Lo que limpia de verdad está en
// motor.js (y el detector en deteccion.js, el mismo que en el ordenador).

import { CATEGORIAS, ajustesDe } from "./deteccion.js";
import { cerrarLector, esImagen, esPdf, limpiar } from "./motor.js";
import { borrarCopia, guardarAjustes, guardarCopia, leerAjustes, lineas, todasLasCopias } from "./almacen.js";

const $ = (id) => document.getElementById(id);
const pendientes = [];            // {id, archivo, url}
let ajustes = leerAjustes();
let ultimoResumen = null;

// ---------------------------------------------------------------- pestañas

function mostrar(vista) {
  for (const boton of document.querySelectorAll(".pestanas button")) {
    const activa = boton.dataset.vista === vista;
    boton.setAttribute("aria-selected", String(activa));
    $(`vista-${boton.dataset.vista}`).hidden = !activa;
  }
  window.scrollTo({ top: 0 });
}
for (const boton of document.querySelectorAll(".pestanas button")) {
  boton.addEventListener("click", () => mostrar(boton.dataset.vista));
}

let avisoTiempo = null;
function avisar(texto) {
  const aviso = $("aviso");
  aviso.textContent = texto;
  aviso.hidden = false;
  clearTimeout(avisoTiempo);
  avisoTiempo = setTimeout(() => { aviso.hidden = true; }, 3200);
}

// ------------------------------------------------------------ 1. documentos

function anadir(archivos) {
  let rechazados = 0;
  for (const archivo of archivos) {
    if (!esPdf(archivo) && !esImagen(archivo)) { rechazados++; continue; }
    pendientes.push({ id: crypto.randomUUID(), archivo, url: esImagen(archivo) ? URL.createObjectURL(archivo) : null });
  }
  if (rechazados) avisar(rechazados === 1 ? "Ese archivo no es una foto ni un PDF." : `${rechazados} archivos no son fotos ni PDF.`);
  pintarPendientes();
}

$("camara").addEventListener("change", (e) => { anadir([...e.target.files]); e.target.value = ""; });
$("elegir").addEventListener("change", (e) => { anadir([...e.target.files]); e.target.value = ""; });

function pintarPendientes() {
  const lista = $("lista-documentos");
  lista.replaceChildren(...pendientes.map((p) => {
    const li = document.createElement("li");
    const mini = p.url ? Object.assign(document.createElement("img"), { src: p.url, alt: "", className: "miniatura" })
      : Object.assign(document.createElement("div"), { textContent: "PDF", className: "miniatura" });
    const texto = document.createElement("div");
    texto.innerHTML = `<div class="nombre"></div><div class="detalle"></div>`;
    texto.querySelector(".nombre").textContent = p.archivo.name;
    texto.querySelector(".detalle").textContent = `${esPdf(p.archivo) ? "PDF" : "Foto"} · ${tamano(p.archivo.size)}`;
    const quitar = Object.assign(document.createElement("button"), { className: "quitar", textContent: "×" });
    quitar.setAttribute("aria-label", `Quitar ${p.archivo.name}`);
    quitar.addEventListener("click", () => {
      const i = pendientes.indexOf(p);
      if (p.url) URL.revokeObjectURL(p.url);
      pendientes.splice(i, 1);
      pintarPendientes();
    });
    li.append(mini, texto, quitar);
    return li;
  }));
  const n = pendientes.length;
  $("sin-documentos").hidden = n > 0;
  $("limpiar").disabled = n === 0;
  $("limpiar").textContent = n > 1 ? `Limpiar ${n} documentos` : "Limpiar";
  $("cuenta-documentos").hidden = n === 0;
  $("cuenta-documentos").textContent = n;
}

const tamano = (bytes) => bytes > 1e6 ? `${(bytes / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;

$("limpiar").addEventListener("click", async () => {
  if (!pendientes.length) return;
  guardarTextos();
  const lote = pendientes.splice(0);
  pintarPendientes();
  const capa = $("trabajando");
  capa.hidden = false;
  $("trabajando-barra").value = 0;
  let limpios = 0, revisar = 0;
  const opciones = { terminos: ajustes.palabras, nunca: ajustes.nunca, ajustes: ajustesDe(ajustes.casillas) };
  for (const [i, p] of lote.entries()) {
    $("trabajando-titulo").textContent = lote.length > 1 ? `Limpiando ${i + 1} de ${lote.length}` : "Limpiando…";
    $("trabajando-paso").textContent = p.archivo.name;
    let r;
    try {
      r = await limpiar(p.archivo, opciones, (paso) => { $("trabajando-paso").textContent = paso; });
    } catch (error) {
      r = { limpio: false, motivo: `No se ha podido leer este archivo (${error.message || error}). No se ha hecho copia.`,
        tachados: [], avisos: [] };
    }
    await guardarCopia({
      id: p.id, fecha: Date.now(), original: p.archivo.name, limpio: r.limpio, motivo: r.motivo,
      avisos: r.avisos || [], tachados: r.tachados.length, paginas: r.paginas || 0,
      nombreCopia: r.nombreCopia, copia: r.copia, miniatura: r.miniatura, vista: r.vista,
    });
    if (p.url) URL.revokeObjectURL(p.url);
    r.limpio ? limpios++ : revisar++;
    $("trabajando-barra").value = (i + 1) / lote.length;
  }
  await cerrarLector();          // libera la memoria del lector hasta la próxima vez
  capa.hidden = true;
  ultimoResumen = { limpios, revisar };
  await pintarLimpios();
  mostrar("limpios");
});

// ------------------------------------------------------------ 2. qué tachar

function pintarCasillas() {
  $("casillas").replaceChildren(...CATEGORIAS.map(([clave, texto, , opcional]) => {
    const etiqueta = document.createElement("label");
    etiqueta.className = "casilla";
    const marcada = clave in ajustes.casillas ? ajustes.casillas[clave] : !opcional;
    etiqueta.innerHTML = `<span></span><input type="checkbox"><span class="interruptor" aria-hidden="true"></span>`;
    etiqueta.firstChild.textContent = texto;
    const input = etiqueta.querySelector("input");
    input.checked = marcada;
    input.addEventListener("change", () => {
      ajustes.casillas[clave] = input.checked;
      guardar();
    });
    return etiqueta;
  }));
  $("palabras").value = ajustes.palabras.join("\n");
  $("nunca").value = ajustes.nunca.join("\n");
}

let guardadoTiempo = null;
function guardar() {
  const ok = guardarAjustes(ajustes);
  $("guardado").textContent = ok ? "Guardado" : "No se ha podido guardar en este teléfono";
  clearTimeout(guardadoTiempo);
  guardadoTiempo = setTimeout(() => { $("guardado").textContent = ""; }, 1800);
}

function guardarTextos() {
  const palabras = lineas($("palabras").value), nunca = lineas($("nunca").value);
  if (JSON.stringify(palabras) !== JSON.stringify(ajustes.palabras) || JSON.stringify(nunca) !== JSON.stringify(ajustes.nunca)) {
    ajustes = { ...ajustes, palabras, nunca };
    guardar();
  }
}
let escribiendo = null;
for (const id of ["palabras", "nunca"]) {
  $(id).addEventListener("input", () => { clearTimeout(escribiendo); escribiendo = setTimeout(guardarTextos, 700); });
  $(id).addEventListener("blur", guardarTextos);
}

// ------------------------------------------------------------- 3. limpios

async function pintarLimpios() {
  const copias = await todasLasCopias();
  $("sin-limpios").hidden = copias.length > 0;
  $("recordatorio").hidden = !copias.some((c) => c.limpio);
  const listos = copias.filter((c) => c.limpio).length;
  $("cuenta-limpios").hidden = listos === 0;
  $("cuenta-limpios").textContent = listos;

  const resumen = $("resumen");
  if (ultimoResumen) {
    const { limpios, revisar } = ultimoResumen;
    resumen.hidden = false;
    resumen.className = `resumen ${revisar ? "mal" : "bien"}`;
    resumen.textContent = revisar
      ? `${limpios} ${limpios === 1 ? "limpio y comprobado" : "limpios y comprobados"}. ${revisar} ${revisar === 1 ? "necesita" : "necesitan"} que lo revises.`
      : limpios === 1 ? "Limpio y comprobado." : `Los ${limpios} están limpios y comprobados.`;
  }

  $("lista-limpios").replaceChildren(...copias.map((c) => {
    const li = document.createElement("li");
    const mini = c.miniatura
      ? Object.assign(document.createElement("img"), { src: URL.createObjectURL(c.miniatura), alt: "", className: "miniatura" })
      : Object.assign(document.createElement("div"), { textContent: "—", className: "miniatura" });
    const texto = document.createElement("div");
    texto.innerHTML = `<div class="nombre"></div><div class="detalle"><span class="estado"></span><span class="cuantos"></span></div>`;
    texto.querySelector(".nombre").textContent = c.limpio ? c.nombreCopia : c.original;
    const estado = texto.querySelector(".estado");
    estado.textContent = c.limpio ? "Listo" : "Revisar";
    estado.classList.add(c.limpio ? "listo" : "revisar");
    texto.querySelector(".cuantos").textContent = c.limpio
      ? (c.tachados ? `${c.tachados} ${c.tachados === 1 ? "dato tachado" : "datos tachados"}` : "No se ha encontrado nada que tachar: revísalo")
      : "";
    if (!c.limpio) {
      const motivo = Object.assign(document.createElement("div"), { className: "motivo", textContent: c.motivo });
      texto.append(motivo);
      const tipos = queSobrevive(c.avisos || []);
      if (tipos.length) {
        texto.append(Object.assign(document.createElement("div"), {
          className: "motivo", textContent: `Se sigue reconociendo: ${tipos.join(", ")}.`,
        }));
      }
    }
    const acciones = document.createElement("div");
    acciones.className = "acciones";
    if (c.limpio) {
      acciones.append(
        boton("Ver", () => ver(c)),
        boton("Compartir", () => compartir(c), "principal"),
        boton("Guardar", () => descargar(c)),
      );
    }
    acciones.append(boton("Borrar", async () => { await borrarCopia(c.id); ultimoResumen = null; pintarLimpios(); }, "borrar"));
    li.append(mini, texto, document.createElement("span"), acciones);
    return li;
  }));
}

/** De los motivos de la comprobación («página 2: al releer, el detector
 *  encuentra: Teléfono + Dato tuyo») a una lista de tipos que se entienda.
 *  Solo el TIPO de dato, nunca el dato: la pantalla no enseña lo que no se ha
 *  podido tapar. */
export function queSobrevive(avisos) {
  const nombres = {
    "Dato tuyo": "una de tus palabras", "Identificador": "un número detrás de una etiqueta",
    "Nombre": "un nombre detrás de una etiqueta", "Email": "correo", "Web": "web",
  };
  const tipos = new Set();
  for (const aviso of avisos) {
    const sinPagina = aviso.replace(/^página \d+: /, "");
    const dosPuntos = sinPagina.match(/: (.+)$/);
    if (dosPuntos) {
      for (const tipo of dosPuntos[1].split(" + ")) tipos.add(nombres[tipo] || tipo);
    } else if (/empresa/.test(sinPagina)) {
      tipos.add("Empresa");
    } else {
      tipos.add("algo que ya se había tachado");
    }
  }
  return [...tipos];
}

function boton(texto, accion, clase = "") {
  const b = Object.assign(document.createElement("button"), { textContent: texto, className: clase });
  b.addEventListener("click", accion);
  return b;
}

const comoArchivo = (c) => new File([c.copia], c.nombreCopia, { type: c.copia.type });

async function compartir(c) {
  const archivo = comoArchivo(c);
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: c.nombreCopia }); } catch { /* cancelado */ }
  } else {
    descargar(c);
    avisar("Este navegador no deja compartir: se ha guardado en Descargas.");
  }
}

function descargar(c) {
  const url = URL.createObjectURL(c.copia);
  const a = Object.assign(document.createElement("a"), { href: url, download: c.nombreCopia });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function ver(c) {
  $("visor-nombre").textContent = c.nombreCopia;
  $("visor-imagen").src = URL.createObjectURL(c.vista || c.miniatura);
  $("visor-nota").textContent = c.paginas > 1
    ? `Primera página de ${c.paginas}. Para verlas todas, «Guardar» y ábrelo.`
    : "Así queda la copia que vas a mandar.";
  $("visor").hidden = false;
  $("visor-cerrar").focus();
}
$("visor-cerrar").addEventListener("click", () => {
  URL.revokeObjectURL($("visor-imagen").src);
  $("visor").hidden = true;
});

// --------------------------------------------------- instalar y sin conexión

let invitacion = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invitacion = e; $("instalar").hidden = false; });
$("instalar").addEventListener("click", async () => {
  if (!invitacion) return;
  invitacion.prompt();
  await invitacion.userChoice;
  invitacion = null;
  $("instalar").hidden = true;
});
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => { /* sin conexión no se podrá abrir, pero funciona */ });
}

pintarCasillas();
pintarPendientes();
pintarLimpios();
