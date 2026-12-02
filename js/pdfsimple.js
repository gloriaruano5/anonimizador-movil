// Un PDF hecho de fotos JPEG, una por página. Nada más.
//
// La copia limpia de un PDF se rehace así a propósito: cada página es una
// imagen con los recuadros negros ya «quemados», sin capa de texto, sin
// metadatos y sin nada escondido debajo. Debajo de un recuadro no queda nada
// que copiar y pegar. A cambio, el texto de la copia no se puede seleccionar.
//
// Se escribe a mano (unas decenas de líneas) en vez de cargar una librería:
// así se sabe exactamente lo que lleva el archivo.

const codificar = (texto) => new TextEncoder().encode(texto);

/**
 * @param {{jpeg: Uint8Array, anchoPx: number, altoPx: number, anchoPt: number, altoPt: number}[]} paginas
 * @returns {Uint8Array}
 */
export function pdfDeImagenes(paginas) {
  const trozos = [];
  const posiciones = [];
  let largo = 0;
  const poner = (dato) => {
    const bytes = typeof dato === "string" ? codificar(dato) : dato;
    trozos.push(bytes);
    largo += bytes.length;
  };
  const objeto = (numero, cuerpo, flujo) => {
    posiciones[numero] = largo;
    poner(`${numero} 0 obj\n${cuerpo}\n`);
    if (flujo) { poner("stream\n"); poner(flujo); poner("\nendstream\n"); }
    poner("endobj\n");
  };

  // 1 catálogo, 2 árbol de páginas, y por página: página, imagen, contenido.
  const total = 2 + paginas.length * 3;
  poner("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  objeto(1, "<< /Type /Catalog /Pages 2 0 R >>");
  const hijos = paginas.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  objeto(2, `<< /Type /Pages /Kids [${hijos}] /Count ${paginas.length} >>`);
  paginas.forEach((p, i) => {
    const pagina = 3 + i * 3, imagen = pagina + 1, contenido = pagina + 2;
    const ancho = p.anchoPt.toFixed(2), alto = p.altoPt.toFixed(2);
    objeto(pagina, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ancho} ${alto}] `
      + `/Resources << /XObject << /Im0 ${imagen} 0 R >> >> /Contents ${contenido} 0 R >>`);
    objeto(imagen, `<< /Type /XObject /Subtype /Image /Width ${p.anchoPx} /Height ${p.altoPx} `
      + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
    const dibujo = codificar(`q ${ancho} 0 0 ${alto} 0 0 cm /Im0 Do Q`);
    objeto(contenido, `<< /Length ${dibujo.length} >>`, dibujo);
  });

  const inicioXref = largo;
  let xref = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= total; n++) xref += `${String(posiciones[n]).padStart(10, "0")} 00000 n \n`;
  poner(xref);
  poner(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);

  const salida = new Uint8Array(largo);
  let desde = 0;
  for (const t of trozos) { salida.set(t, desde); desde += t.length; }
  return salida;
}
