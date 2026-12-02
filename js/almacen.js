// Lo que se guarda en el teléfono, y solo en él.
//
// - Las casillas y las listas de palabras: en localStorage (son poca cosa).
// - Las copias limpias: en IndexedDB, para que sigan en «Limpios» al volver a
//   abrir la app. Los ORIGINALES no se guardan nunca: se leen, se limpian y se
//   olvidan.
// Si el navegador no deja guardar (modo incógnito, poco espacio), la app
// funciona igual: solo que lo de esta vez se pierde al cerrarla.

const CLAVE = "anonimizador.ajustes";

export function leerAjustes() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE) || "{}");
    return { casillas: datos.casillas || {}, palabras: datos.palabras || [], nunca: datos.nunca || [] };
  } catch {
    return { casillas: {}, palabras: [], nunca: [] };
  }
}

export function guardarAjustes(ajustes) {
  try { localStorage.setItem(CLAVE, JSON.stringify(ajustes)); return true; } catch { return false; }
}

/** «Ana Torres\n\n ana torres \nPérez» -> ["Ana Torres", "Pérez"]: sin vacías ni repetidas. */
export function lineas(texto) {
  const vistas = new Set(), salida = [];
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim().replace(/^[,;"']+|[,;"']+$/g, "").trim();
    if (limpia && !vistas.has(limpia.toLowerCase())) { vistas.add(limpia.toLowerCase()); salida.push(limpia); }
  }
  return salida;
}

// ---------------------------------------------------------------- copias

let base = null;
const memoria = new Map();          // si IndexedDB no está, al menos durante esta visita

function abrir() {
  if (base) return base;
  base = new Promise((ok) => {
    try {
      const peticion = indexedDB.open("anonimizador", 1);
      peticion.onupgradeneeded = () => peticion.result.createObjectStore("limpios", { keyPath: "id" });
      peticion.onsuccess = () => ok(peticion.result);
      peticion.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
  return base;
}

function operar(modo, accion) {
  return abrir().then((db) => new Promise((ok, mal) => {
    if (!db) { ok(null); return; }
    const almacen = db.transaction("limpios", modo).objectStore("limpios");
    const peticion = accion(almacen);
    peticion.onsuccess = () => ok(peticion.result);
    peticion.onerror = () => mal(peticion.error);
  }));
}

export async function guardarCopia(registro) {
  memoria.set(registro.id, registro);
  try { await operar("readwrite", (a) => a.put(registro)); } catch { /* se queda en memoria */ }
}

export async function todasLasCopias() {
  let guardadas = [];
  try { guardadas = (await operar("readonly", (a) => a.getAll())) || []; } catch { guardadas = []; }
  const porId = new Map(guardadas.map((r) => [r.id, r]));
  for (const [id, r] of memoria) if (!porId.has(id)) porId.set(id, r);
  return [...porId.values()].sort((a, b) => b.fecha - a.fecha);
}

export async function borrarCopia(id) {
  memoria.delete(id);
  try { await operar("readwrite", (a) => a.delete(id)); } catch { /* nada */ }
}
