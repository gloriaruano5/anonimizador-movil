"""Un presupuesto inventado fotografiado con el móvil, con el pie de página en
letra muy pequeña (como el de un proveedor real). Todos los datos son falsos.
Uso: python hacer_pie.py <carpeta>"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageFont

def fuente(tam, negrita=False):
    nombre = "LiberationSans-Bold.ttf" if negrita else "LiberationSans-Regular.ttf"
    return ImageFont.truetype(f"/usr/share/fonts/truetype/liberation/{nombre}", tam)

ancho, alto = 1449, 2576
img = Image.new("RGB", (ancho, alto), (236, 236, 240))
d = ImageDraw.Draw(img)
d.text((950, 190), "EJEMPLO GROUP", fill="black", font=fuente(48, True))
d.text((60, 455), "Num. Presupuesto 100012345, Nº Cliente 1234567", fill="black", font=fuente(24, True))
cuerpo = [("Posición  Nº Artículo / Descripción", 600), ("10   1619XX0000 / Bomba de prueba +100L", 610),
          ("Importe de la mercancía     5.685,09 EUR", 780), ("I.V.A.  21,0 % / 1.193,87 EUR", 880),
          ("Importe total     6.878,96 EUR", 930), ("Condiciones de pago y envío", 1045),
          ("Condiciones de entrega   DAP Villaejemplo", 1097), ("Plazo de entrega: 8-10 semanas laborables", 1360)]
for texto, y in cuerpo:
    d.text((80, y), texto, fill="black", font=fuente(19))
pie = fuente(13)
d.text((100, 2060), "Ejemplo Ibérica S.A. | Pol. Ind. El Olmo | Calle Inventada, 6 - 8 | 08400 Villaejemplo (Barcelona) | +34 93 123 4567 | info@ejemplo.es | www.ejemplo.com", fill=(40, 40, 40), font=pie)
d.text((100, 2110), "Registro mercantil de Barcelona", fill=(40, 40, 40), font=pie)
d.text((100, 2128), "Tomo 1234 Libro 5678 Sec 2ª Folio 18 Hoja 12345 Incp. 1ª", fill=(40, 40, 40), font=pie)
d.text((100, 2146), "C.I.F: ESB12345674", fill=(40, 40, 40), font=pie)
d.text((560, 2100), "Banco Ejemplo, S.A.", fill=(40, 40, 40), font=pie)
d.text((560, 2118), "SWIFT: BEXAESMM", fill=(40, 40, 40), font=pie)
d.text((560, 2136), "IBAN: ES91 2100 0418 4502 0005 1332", fill=(40, 40, 40), font=pie)
d.text((920, 2100), "Banco Inventado, S.A.", fill=(40, 40, 40), font=pie)
d.text((920, 2136), "IBAN: ES60 0049 1500 0512 3456 7892", fill=(40, 40, 40), font=pie)
img = img.rotate(-0.4, fillcolor=(236, 236, 240)).filter(ImageFilter.GaussianBlur(0.6))
sombra = Image.linear_gradient("L").resize(img.size)
img = Image.composite(img, ImageEnhance.Brightness(img).enhance(0.85), sombra.point(lambda v: 255 - v // 4))
carpeta = Path(sys.argv[1]); carpeta.mkdir(parents=True, exist_ok=True)
img.save(carpeta / "presupuesto foto.jpg", quality=85)
