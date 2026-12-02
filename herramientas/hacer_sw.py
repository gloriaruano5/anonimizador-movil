"""Escribe sw.js con la lista de TODOS los archivos de la app y una versión
que cambia cuando cambia cualquiera de ellos. Hay que ejecutarlo antes de
subir una versión nueva:  python herramientas/hacer_sw.py
(Así el teléfono sabe que hay algo nuevo y lo vuelve a guardar entero.)"""
import hashlib, json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FUERA = {"sw.js"}
CARPETAS_FUERA = {"pruebas", "herramientas", ".git", "node_modules"}

archivos = sorted(
    p.relative_to(RAIZ).as_posix() for p in RAIZ.rglob("*")
    if p.is_file() and p.name not in FUERA and not (set(p.relative_to(RAIZ).parts) & CARPETAS_FUERA)
    and not p.name.startswith(".") and p.suffix.lower() not in {".md", ".txt"} and "LICENSE" not in p.name
)
huella = hashlib.sha256()
for a in archivos:
    huella.update(a.encode()); huella.update((RAIZ / a).read_bytes())
version = huella.hexdigest()[:12]

(RAIZ / "sw.js").write_text(f"""// Guarda la app entera en el teléfono para que funcione sin conexión.
// Lo escribe herramientas/hacer_sw.py: no lo toques a mano.
// No guarda ni ve documentos: solo los archivos de la propia app.
const VERSION = "{version}";
const ARCHIVOS = {json.dumps(["./"] + archivos, indent=2, ensure_ascii=False)};

self.addEventListener("install", (e) => {{
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
}});

self.addEventListener("activate", (e) => {{
  e.waitUntil(caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
}});

// Primero lo guardado: así abre igual con o sin conexión. Nunca se pide nada
// que no sea de la propia app.
self.addEventListener("fetch", (e) => {{
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, {{ ignoreSearch: true }}).then((r) => r || fetch(e.request)));
}});
""", encoding="utf-8")
print(f"sw.js: {len(archivos)} archivos, versión {version}")
