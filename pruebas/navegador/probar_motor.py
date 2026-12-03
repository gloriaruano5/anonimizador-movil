"""Prueba el motor del móvil en un Chromium de verdad, con tamaño de teléfono.

- Sirve la carpeta del proyecto en localhost y apunta TODAS las peticiones que
  hace la página: no puede haber ninguna fuera de localhost.
- Limpia una factura en PDF con texto, la misma escaneada y una foto (datos
  inventados) y relee cada copia con OTRO lector (RapidOCR, el del ordenador)
  para que la comprobación no la haga el mismo que tachó.

Uso:  python pruebas/navegador/probar_motor.py <carpeta con los documentos>
"""
import base64, functools, http.server, io, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
DOCS = Path(sys.argv[1])
TERMINOS = ["Ana Torres", "Ejemplo Ibérica"]
# Lo que no puede leerse en ninguna copia (todo inventado). Los números se
# comparan sin espacios, porque el otro lector a veces los junta.
PROHIBIDOS = ("12345678Z", "Torres", "ana.torres", "ES91", "2100 0418", "B12345674", "Pérez", "Perez",
              "Inventada", "info@ejemplo", "123 4567", "ES60", "0049 1500")

def servir():
    manejador = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(RAIZ))
    manejador.log_message = lambda *a: None  # silencio
    servidor = http.server.ThreadingHTTPServer(("127.0.0.1", 0), manejador)
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    return servidor

def releer(copia: bytes, es_pdf: bool) -> str:
    from rapidocr_onnxruntime import RapidOCR
    import pymupdf
    motor = RapidOCR()
    imagenes = ([p.get_pixmap(dpi=150).tobytes("png") for p in pymupdf.open(stream=copia, filetype="pdf")]
                if es_pdf else [copia])
    textos = []
    for img in imagenes:
        res, _ = motor(img)
        textos.append(" ".join(t for _b, t, _s in (res or [])))
    return "\n".join(textos)

def main():
    servidor = servir()
    base = f"http://127.0.0.1:{servidor.server_port}"
    fuera = []
    fallos = 0
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path="/usr/bin/google-chrome") if Path("/usr/bin/google-chrome").exists() else p.chromium.launch()
        ctx = nav.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pagina = ctx.new_page()
        pagina.on("request", lambda r: fuera.append(r.url) if not r.url.startswith(base) and not r.url.startswith(("blob:", "data:")) else None)
        pagina.on("console", lambda m: print("   consola:", m.text) if m.type == "error" and "Estimating resolution" not in m.text and "favicon" not in m.text and "404" not in m.text else None)
        import os
        pagina.goto(f"{base}/pruebas/navegador/motor.html" + (f"?modo={os.environ['MODO']}" if os.environ.get("MODO") else ""))
        pagina.wait_for_function("window.listo === true")
        nombres = sorted(f.name for f in DOCS.iterdir() if f.suffix in (".pdf", ".jpg") and not f.name.startswith("SALIDA"))
        for nombre, tipo in ((n, "application/pdf" if n.endswith(".pdf") else "image/jpeg") for n in nombres):
            datos = base64.b64encode((DOCS / nombre).read_bytes()).decode()
            r = pagina.evaluate("([d, n, t, ter]) => window.probar(d, n, t, ter)", [datos, nombre, tipo, TERMINOS])
            print(f"\n== {nombre}: limpio={r['limpio']} tachados={len(r['tachados'])} {sorted(set(r['tachados']))} confianza={r.get('confianza')}")
            if r["motivo"]: print("   motivo:", r["motivo"], r["avisos"])
            for lec in r.get("lecturas") or []: print("   LECTURA:", lec.replace("\n", " | "))
            for rel in r.get("relecturas") or []: print("   RELECTURA:", rel.replace("\n", " | "))
            if not r["limpio"]:
                # Sin copia no hay fuga: «Revisar» es la respuesta buena para
                # una foto que no se puede leer bien.
                continue
            copia = base64.b64decode(r["copia"])
            (DOCS / ("SALIDA " + r["nombreCopia"])).write_bytes(copia)
            leido = releer(copia, r["nombreCopia"].endswith(".pdf"))
            print("   releído con otro lector:", leido[:300].replace("\n", " | "))
            for prohibido in PROHIBIDOS:
                if prohibido.lower().replace(" ", "") in leido.lower().replace(" ", ""):
                    print("   !! SIGUE VIÉNDOSE:", prohibido); fallos += 1
            for queda in ("Palé", "150,00", "181,50", "Total"):
                if queda.lower() not in leido.lower():
                    print("   (no se lee lo que debía quedar:", queda, ")")
        pagina.evaluate("window.cerrar()")
        nav.close()
    servidor.shutdown()
    print("\nPeticiones fuera de localhost:", fuera or "ninguna")
    if fuera: fallos += 1
    print("RESULTADO:", "BIEN" if not fallos else f"{fallos} FALLOS")
    sys.exit(1 if fallos else 0)

if __name__ == "__main__":
    main()
