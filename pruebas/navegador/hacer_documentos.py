"""Documentos inventados para probar el motor del móvil: una factura en PDF con
texto, la misma escaneada, y una foto. Todos los datos son falsos."""
import io, sys
from pathlib import Path
import pymupdf
from PIL import Image, ImageDraw, ImageFont

LINEAS = [
    "FACTURA 2026-118",
    "Transportes Pérez Inventado, S.L.     CIF: B12345674",
    "Cliente: Ana Torres Ruiz     DNI: 12345678Z",
    "Teléfono: 612 34 56 78     Email: ana.torres@correo.es",
    "IBAN ES91 2100 0418 4502 0005 1332",
    "Servicio de Transportes Pérez Inventado en noviembre",
    "Palé europeo     12 unidades     150,00 EUR",
    "Total factura     181,50 EUR",
]

def fuente(tam):
    for f in ("C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"):
        try: return ImageFont.truetype(f, tam)
        except OSError: pass
    raise SystemExit("sin fuente")

def pdf_con_texto(destino):
    doc = pymupdf.open(); p = doc.new_page()
    for n, l in enumerate(LINEAS):
        p.insert_text((50, 80 + n * 26), l, fontsize=11, fontname="helv")
    doc.save(destino)

def imagen(lineas=LINEAS, ancho=1240, alto=1754, tam=32):
    img = Image.new("RGB", (ancho, alto), "white"); d = ImageDraw.Draw(img); f = fuente(tam)
    for n, l in enumerate(lineas):
        d.text((80, 140 + n * 80), l, fill="black", font=f)
    return img

def pdf_escaneado(destino):
    buf = io.BytesIO(); imagen().save(buf, "PNG")
    doc = pymupdf.open(); p = doc.new_page(width=595, height=842)
    p.insert_image(p.rect, stream=buf.getvalue()); doc.save(destino)

def foto(destino):
    img = imagen().rotate(0)
    img.save(destino, "JPEG", quality=90)

if __name__ == "__main__":
    carpeta = Path(sys.argv[1]); carpeta.mkdir(parents=True, exist_ok=True)
    pdf_con_texto(carpeta / "factura.pdf"); pdf_escaneado(carpeta / "factura escaneada.pdf"); foto(carpeta / "foto factura.jpg")
