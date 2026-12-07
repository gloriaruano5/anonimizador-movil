"""La app entera en un Chromium con tamaño de móvil (390x844).

Abre la app, elige una factura en PDF y una foto (inventadas), las limpia,
comprueba la pestaña «Limpios» y descarga una copia; después corta la
conexión, vuelve a abrir la app y comprueba que sigue funcionando (la ha
guardado el service worker). Apunta cualquier petición fuera de localhost.
Hace capturas en la carpeta que se le diga.

Uso:  python pruebas/navegador/probar_app.py <documentos> <capturas>
"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
DOCS, FOTOS = Path(sys.argv[1]), Path(sys.argv[2])
FOTOS.mkdir(parents=True, exist_ok=True)

def servir():
    manejador = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(RAIZ))
    manejador.log_message = lambda *a: None
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), manejador)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

fallos = []
def comprobar(condicion, texto):
    print(("   bien: " if condicion else "   MAL:  ") + texto)
    if not condicion: fallos.append(texto)

servidor = servir()
base = f"http://127.0.0.1:{servidor.server_port}"
fuera, errores = [], []
with sync_playwright() as p:
    ejecutable = "/usr/bin/google-chrome" if Path("/usr/bin/google-chrome").exists() else None
    nav = p.chromium.launch(executable_path=ejecutable)
    ctx = nav.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True,
                          has_touch=True, accept_downloads=True, locale="es-ES")
    pag = ctx.new_page()
    pag.on("request", lambda r: fuera.append(r.url) if not r.url.startswith((base, "blob:", "data:")) else None)
    pag.on("pageerror", lambda e: errores.append(str(e)))
    # «Estimating resolution» es el lector contando lo que hace, no un error.
    pag.on("console", lambda m: errores.append(m.text) if m.type == "error" and "Estimating resolution" not in m.text else None)

    pag.goto(base + "/")
    pag.wait_for_selector("#casillas .casilla", state="attached")
    pag.evaluate("navigator.serviceWorker.ready")
    pag.screenshot(path=str(FOTOS / "m1_inicio.png"))

    pag.click("#pestana-ajustes")
    pag.fill("#palabras", "Ana Torres")
    pag.locator("#palabras").blur()
    pag.screenshot(path=str(FOTOS / "m2_que_tachar.png"), full_page=True)
    comprobar("Ana Torres" in pag.evaluate("localStorage.getItem('anonimizador.ajustes')"), "las palabras se guardan solas")

    tipos = pag.evaluate("""async () => (await import('./js/app.js')).queSobrevive([
        'página 1: al releer, el detector encuentra: Teléfono + Dato tuyo', 'vuelve a reconocerse: Teléfono',
        'se sigue leyendo una palabra de lo que se quitó', 'al releer se reconoce una empresa'])""")
    comprobar(tipos == ["Teléfono", "una de tus palabras", "algo que ya se había tachado", "Empresa"],
              f"«Revisar» dice el tipo de dato que sobrevive: {tipos}")

    pag.click("#pestana-documentos")
    pag.set_input_files("#elegir", [str(DOCS / "factura.pdf"), str(DOCS / "foto factura.jpg")])
    comprobar(pag.locator("#lista-documentos li").count() == 2, "los dos documentos entran en la lista")
    comprobar(pag.inner_text("#limpiar") == "Limpiar 2 documentos", "el botón dice cuántos")
    pag.screenshot(path=str(FOTOS / "m3_documentos.png"))

    pag.click("#limpiar")
    pag.wait_for_selector("#trabajando:not([hidden])")
    pag.wait_for_timeout(1500)
    pag.screenshot(path=str(FOTOS / "m4_limpiando.png"))
    pag.wait_for_selector("#vista-limpios:not([hidden])", timeout=600_000)
    pag.wait_for_timeout(400)
    pag.screenshot(path=str(FOTOS / "m5_limpios.png"), full_page=True)
    comprobar("limpios y comprobados" in pag.inner_text("#resumen"), "resumen: " + pag.inner_text("#resumen"))
    comprobar(pag.locator("#lista-limpios .estado.listo").count() == 2, "dos copias «Listo»")

    pag.locator("#lista-limpios li").first.get_by_role("button", name="Ver").click()
    pag.wait_for_timeout(500)
    pag.screenshot(path=str(FOTOS / "m6_ver.png"))
    pag.click("#visor-cerrar")

    with pag.expect_download() as descarga:
        pag.locator("#lista-limpios li").first.get_by_role("button", name="Guardar").click()
    d = descarga.value
    comprobar(d.suggested_filename.endswith("(limpio).jpg") or d.suggested_filename.endswith("(limpio).pdf"),
              "se descarga con nombre: " + d.suggested_filename)

    # Sin conexión: la app tiene que abrir igual, con sus copias.
    ctx.set_offline(True)
    pag.reload()
    pag.wait_for_selector("#casillas .casilla", state="attached", timeout=20_000)
    pag.click("#pestana-limpios")
    pag.wait_for_timeout(500)
    comprobar(pag.locator("#lista-limpios li").count() == 2, "sin conexión abre y conserva las copias")
    pag.set_input_files("#elegir", [str(DOCS / "foto factura.jpg")])
    pag.click("#pestana-documentos")
    pag.click("#limpiar")
    pag.wait_for_selector("#vista-limpios:not([hidden])", timeout=600_000)
    comprobar(pag.locator("#lista-limpios .estado.listo").count() == 3, "sin conexión también limpia (lector incluido)")
    nav.close()

servidor.shutdown()
comprobar(not fuera, f"ninguna petición fuera del teléfono {fuera[:3]}")
comprobar(not errores, f"sin errores en la consola {errores[:3]}")
print("RESULTADO:", "BIEN" if not fallos else f"{len(fallos)} FALLOS")
sys.exit(1 if fallos else 0)
