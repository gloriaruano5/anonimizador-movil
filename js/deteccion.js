// El detector: encuentra los datos personales de una línea de texto.
//
// Es una copia, frase a frase, del de la versión del ordenador
// (anonimizador/nucleo/patrones.py y deteccion.py, 02-12-2026). La prueba
// pruebas/mismo_que_python.test.mjs pasa las mismas líneas por los dos y exige
// que digan lo mismo: si uno cambia y el otro no, se pone roja.
//
// Tres maneras de encontrar un dato:
//   1. Por su forma     -> un DNI parece un DNI en cualquier documento.
//   2. Por su etiqueta  -> «Nombre:», «Proveedor:», «Domicilio:»… y lo de detrás.
//   3. Por ser tuyo     -> las palabras que escribes en «Qué tachar».
//
// Ojo al traducir de Python: allí \w y \b entienden tildes y eñes; en
// JavaScript no. Por eso aquí se escribe P (letra, número o _) a mano.

const P = "\\p{L}\\p{N}_";            // lo que Python llama \w

export const BLOQUE_DE_TACHADO = "█";
export const CONFIRMADO = "confirmado";
export const PROBABLE = "probable";

/** Quita tildes y pasa a minúsculas, para comparar sin sorpresas. */
export function sinTildes(texto) {
  return texto.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
}

const soloDigitos = (t) => t.replace(/\D/g, "");
const LETRAS_DNI = "TRWAGMYFPDXBNJZSQVHLCKE";

/** El NIF intracomunitario es el de siempre con «ES» delante (ESB12345674). */
const sinEs = (texto) => { const t = texto.trim(); return t.slice(0, 2).toUpperCase() === "ES" ? t.slice(2) : t; };

export function dniValido(texto) {
  texto = sinEs(texto);
  const d = soloDigitos(texto), letras = texto.match(/[A-Za-z]/g) || [];
  if (d.length !== 8 || letras.length !== 1) return false;
  return LETRAS_DNI[Number(d) % 23] === letras[0].toUpperCase();
}

export function nieValido(texto) {
  const letras = texto.match(/[A-Za-z]/g) || [];
  if (letras.length !== 2) return false;
  const inicial = letras[0].toUpperCase(), control = letras[1].toUpperCase();
  if (!"XYZ".includes(inicial)) return false;
  const d = soloDigitos(texto);
  if (d.length !== 7) return false;
  return LETRAS_DNI[Number(String("XYZ".indexOf(inicial)) + d) % 23] === control;
}

export function nassValido(texto) {
  const d = soloDigitos(texto);
  if (d.length !== 12) return false;
  const provincia = d.slice(0, 2), numero = d.slice(2, 10), control = d.slice(10);
  const base = Number(numero) < 10_000_000
    ? BigInt(Number(numero) + Number(provincia) * 10_000_000)
    : BigInt(provincia + numero);
  return Number(base % 97n) === Number(control);
}

export function cifValido(texto) {
  const limpio = sinEs(texto).replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  if (limpio.length !== 9 || !/^\d{7}$/.test(limpio.slice(1, 8))) return false;
  const letra = limpio[0], cifras = limpio.slice(1, 8), control = limpio[8];
  let suma = 0;
  for (let i = 1; i < 7; i += 2) suma += Number(cifras[i]);
  for (let i = 0; i < 7; i += 2) { const doble = Number(cifras[i]) * 2; suma += Math.floor(doble / 10) + doble % 10; }
  const digito = (10 - suma % 10) % 10;
  const comoLetra = "JABCDEFGHI"[digito];
  if ("PQRSNW".includes(letra)) return control === comoLetra;
  if ("ABEH".includes(letra)) return control === String(digito);
  return control === String(digito) || control === comoLetra;
}

const SOLO_SI_VALIDA = new Set(["CIF"]);

const PATRONES = [
  ["DNI", `(?<![${P}-])(?:ES)?\\d{8}\\s?[-–]?\\s?[A-Za-z](?![${P}-])`, dniValido],
  ["NIE", `(?<![${P}-])[XYZxyz]\\s?[-–]?\\s?\\d{7}\\s?[-–]?\\s?[A-Za-z](?![${P}-])`, nieValido],
  ["Seguridad Social", `(?<!\\d)\\d{2}[ /-]?\\d{8}[ /-]?\\d{2}(?!\\d)`, nassValido],
  ["Email", `[${P}.+-]+@[${P}-]+\\.[${P}.-]+`, null],
  ["Teléfono", `(?<!\\d)(?:\\+34|0034)?[ .-]?[6-9](?:[ .-]?\\d){8}(?!\\d)`, null],
  ["IBAN", `(?<![${P}])ES\\d{2}(?:[ -]?\\d{4}){5}(?!\\d)`, null],
  ["Colegiado", `[Cc][Oo][Ll][Ee][Gg][Ii][Aa][Dd][OoAa]\\s*[nN]?[ºoO°]?\\.?\\s*:?\\s*\\d{5,12}`, null],
  ["CIF", `(?<![${P}-])(?:ES)?[ABCDEFGHJKLMNPQRSUVW][ .-]?\\d{7}[ .-]?[0-9A-J](?![${P}-])`, cifValido],
  ["Web", `(?<![${P}@.-])(?:https?://)?www\\.[${P}-]+(?:\\.[${P}-]+)+(?:/[^\\s|]*)?|https?://[^\\s|]+`, null],
  ["Pasaporte", `(?<![${P}])[A-Z]{2,3}\\d{6}(?![${P}])`, null],
].map(([tipo, fuente, validador]) => [tipo, new RegExp(fuente, "gu"), validador]);

function* coincidencias(expresion, texto) {
  expresion.lastIndex = 0;
  let m;
  while ((m = expresion.exec(texto)) !== null) {
    if (m[0] === "") { expresion.lastIndex++; continue; }
    yield m;
  }
}

const hallazgo = (texto, tipo, certeza, inicio, fin) => ({ texto, tipo, certeza, inicio, fin });

/** Todo lo que tenga forma de identificador. */
export function buscarPorForma(linea) {
  const hallazgos = [];
  for (const [tipo, expresion, validador] of PATRONES) {
    for (const m of coincidencias(expresion, linea)) {
      let certeza = CONFIRMADO;
      if (validador && !validador(m[0])) {
        if (SOLO_SI_VALIDA.has(tipo)) continue;
        certeza = PROBABLE;
      }
      hallazgos.push(hallazgo(m[0], tipo, certeza, m.index, m.index + m[0].length));
    }
  }
  return hallazgos;
}

// ---------------------------------------------------------------- etiquetas

export const ETIQUETAS = {
  "Nombre": ["nombre y apellidos", "nombre del paciente", "apellidos y nombre",
    "nombre", "apellidos", "paciente", "titular", "asegurado"],
  "Identificador": ["n historia clinica", "historia clinica", "n de historia", "nhc",
    "n historia", "num historia", "expediente", "episodio",
    "tarjeta sanitaria", "cip", "sip", "n afiliacion", "afiliacion",
    "dni", "nif", "nie", "documento de identidad", "pasaporte",
    "n de peticion", "peticion", "n de muestra", "muestra",
    "codigo de barras", "n de colegiado", "colegiado",
    "cif", "c i f", "n i f", "codigo cuenta cotizacion", "codigo de cuenta de cotizacion",
    "c c c", "ccc",
    "n documento", "n de documento", "numero de documento", "num documento", "n doc",
    "n referencia", "n de referencia", "numero de referencia",
    "n acta", "n de acta", "numero de acta", "n justificante", "n de justificante", "justificante"],
  "Dirección": ["domicilio", "direccion", "calle", "avenida", "residencia",
    "localidad", "municipio", "poblacion", "codigo postal", "cp"],
  "Teléfono": ["telefono", "tfno", "tlf", "telf", "tel", "movil", "fax"],
  "Email": ["email", "e-mail", "correo electronico", "correo"],
  "Fecha de nacimiento": ["fecha de nacimiento", "f nacimiento", "fec nacimiento",
    "nacimiento", "fecha nac", "edad y fecha"],
  "Personal sanitario": ["medico", "doctor", "doctora", "facultativo", "dr", "dra",
    "medico solicitante", "medico peticionario", "prescriptor"],
  "Centro": ["centro", "hospital", "clinica", "ambulatorio", "centro de salud"],
};

// Palabras corrientes («el cliente», «la empresa»): solo con dos puntos detrás.
export const SOLO_CON_DOS_PUNTOS = {
  "Nombre": ["trabajador", "trabajadora", "empleado", "empleada", "persona de contacto",
    "contacto", "atencion", "a la atencion de", "a/a", "att", "firmado",
    "representante", "solicitante", "comercial"],
  "Empresa": ["razon social", "proveedor", "cliente", "empresa", "destinatario",
    "nombre de la empresa", "denominacion social"],
};

// No son datos de la persona: solo se tachan si se piden.
export const OPCIONALES = new Set(["Personal sanitario", "Centro"]);

const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const comoRegex = (etiqueta) => etiqueta.split(" ").map(escapar).join("[\\s.ºª°*/-]*");

// Letras que el lector confunde («Petici6n», «Domici1io»): solo en etiquetas
// de 5 letras o más, y siempre con sus dos puntos detrás (como en Python).
const PARECIDAS = { o: "o0ó6", i: "i1lí|", l: "l1i|", e: "e3", s: "s5", b: "b8" };
const comoRegexLeida = (etiqueta) => etiqueta.replaceAll(" ", "").length < 5 ? comoRegex(etiqueta)
  : etiqueta.split(" ").map((trozo) => [...trozo].map((c) => PARECIDAS[c] ? `[${escapar(PARECIDAS[c])}]` : escapar(c)).join(""))
    .join("[\\s.ºª°*/-]*");

// De más larga a más corta, como en Python (y con el mismo orden en empates).
const TODAS = [
  ...Object.entries(ETIQUETAS).flatMap(([tipo, lista]) => lista.map((e) => [e, tipo, "\\s*[:.]\\s*"])),
  ...Object.entries(SOLO_CON_DOS_PUNTOS).flatMap(([tipo, lista]) => lista.map((e) => [e, tipo, "\\s*:\\s*"])),
].sort((a, b) => b[0].length - a[0].length)
  .map(([etiqueta, tipo, separador]) =>
    [tipo, new RegExp(`(?<![${P}áéíóúñ])${comoRegexLeida(etiqueta)}${separador}`, "gu")]);

export const DESACTIVADO = "sin:";
export function desactivados(tambienTachar) {
  return new Set([...(tambienTachar || [])].filter((t) => t.startsWith(DESACTIVADO))
    .map((t) => t.slice(DESACTIVADO.length)));
}

const FIN_DE_VALOR = new RegExp(`\\s{2,}|\\s[${P}]+\\s?:`, "u");
const CODIGO = "(?=[A-Za-z0-9/.-]*\\d)[A-Za-z0-9][A-Za-z0-9/.-]{3,19}";
const IDENTIFICADORES_SIN_DOS_PUNTOS = ETIQUETAS["Identificador"].map((etiqueta) =>
  new RegExp(`(?<![${P}áéíóúñ])${comoRegex(etiqueta)}[\\s.ºo°n]*(${CODIGO})(?![${P}])`, "dgu"));

function buscarIdentificadoresSinDosPuntos(linea) {
  const sinAcentos = sinTildes(linea), hallazgos = [];
  for (const expresion of IDENTIFICADORES_SIN_DOS_PUNTOS) {
    for (const m of coincidencias(expresion, sinAcentos)) {
      const [inicio, fin] = m.indices[1];
      hallazgos.push(hallazgo(linea.slice(inicio, fin), "Identificador", CONFIRMADO, inicio, fin));
    }
  }
  return hallazgos;
}

function buscarPorEtiqueta(linea, incluirOpcionales) {
  const sinAcentos = sinTildes(linea), hallazgos = [];
  for (const [tipo, expresion] of TODAS) {
    if (OPCIONALES.has(tipo) && !incluirOpcionales.has(tipo)) continue;
    for (const m of coincidencias(expresion, sinAcentos)) {
      const inicio = m.index + m[0].length;
      const resto = linea.slice(inicio);
      if (!resto.trim()) continue;
      const corte = resto.search(FIN_DE_VALOR);
      const fin = inicio + (corte >= 0 ? corte : resto.length);
      const valor = linea.slice(inicio, fin).trim();
      if (!valor) continue;
      hallazgos.push(hallazgo(valor, tipo, CONFIRMADO, inicio, inicio + valor.length));
    }
  }
  return hallazgos;
}

// ------------------------------------------------------ centros y empresas

/** «hospital» -> [hH][oO]…: en JavaScript no se puede poner (?i:…) a un trozo. */
const sinMayusculas = (patron) => patron.replace(/\p{L}/gu, (l) =>
  l.toLowerCase() === l.toUpperCase() ? l : `[${l.toLowerCase()}${l.toUpperCase()}]`);

const CENTRO = new RegExp(
  `(?:${sinMayusculas("hospital")}(?:${sinMayusculas("es")})?|${sinMayusculas("cl")}[iíIÍ]${sinMayusculas("nicas")}?`
  + `|${sinMayusculas("centro de salud")}|${sinMayusculas("ambulatorio")}|${sinMayusculas("consultorio")}`
  + `|${sinMayusculas("polic")}[lLíÍ]${sinMayusculas("nica")}|${sinMayusculas("fundaci")}[óoÓO]${sinMayusculas("n")})`
  + `(?:\\s+(?:de|del|la|las|el|los|y)(?![${P}])|\\s+[A-ZÁÉÍÓÚÑ][${P}áéíóúñ]*){1,5}`, "gu");

function buscarCentros(linea) {
  return [...coincidencias(CENTRO, linea)].map((m) =>
    hallazgo(m[0].trim(), "Centro", CONFIRMADO, m.index, m.index + m[0].length));
}

const PALABRA = `[A-ZÁÉÍÓÚÜÑ0-9][${P}áéíóúüñÁÉÍÓÚÜÑ&'’.-]*`;
const UNION = "(?:y|e|de|del|la|las|los|el|en|&)";
const FORMA_JURIDICA =
  "(?:S\\.?\\s?L\\.?\\s?[UP]\\.?|S\\.?\\s?A\\.?\\s?[UL]\\.?|S\\.?\\s?L\\.?\\s?L\\.?|S\\.?\\s?L\\.?"
  + "|S\\.?\\s?A\\.?|S\\.?\\s?Coop\\.?(?:\\s?And\\.?|\\s?V\\.?)?|C\\.?\\s?B\\.?|S\\.?\\s?C\\.?\\s?P\\.?)";
const EMPRESA = new RegExp(
  `(?<nombre>${PALABRA}(?:\\s+(?:${UNION}\\s+)?${PALABRA}){0,7}?)\\s*,?\\s*${FORMA_JURIDICA}(?![${P}áéíóúñ])`, "gu");

function buscarEmpresas(linea) {
  return [...coincidencias(EMPRESA, linea)].map((m) =>
    hallazgo(m[0], "Empresa", CONFIRMADO, m.index, m.index + m[0].length));
}

// Direcciones sin etiqueta, por su forma (igual que en Python, 03-12-2026).
const MAYUS = `[A-ZÁÉÍÓÚÜÑ][${P}áéíóúüñÁÉÍÓÚÜÑ'’.-]*`;
const CONECTOR = "(?:de|del|la|las|los|el|y|i|d')";
const TIPO_VIA = "(?:C/|Calle|Avda\\.?|Av\\.|Avenida|Plaza|Pza\\.?|Paseo|Pº|Ctra\\.?|Carretera|Camino|Ronda"
  + "|Travesía|Urb\\.?|Urbanización|Pol\\.?\\s?[Ii]nd\\.?|Polígono(?:\\s+[Ii]ndustrial)?|P\\.\\s?I\\.)";
const VIA = new RegExp(
  `(?<![${P}áéíóúñ])${TIPO_VIA}\\s*[${P}áéíóúüñÁÉÍÓÚÜÑ'’.-]+`
  + `(?:\\s+(?:${CONECTOR}\\s+)*${MAYUS}){0,4}`
  + "(?:\\s*,?\\s*(?:n[ºo°]\\.?\\s*)?\\d{1,4}[A-Za-z]?(?![\\d])(?:\\s*[-–]\\s*\\d{1,3}(?!\\d))?"
  + "(?:\\s*,?\\s*\\d+\\s*[ºª]\\s*[A-Za-z]?)?)?"
  + `(?![${P}áéíóúñ])`, "gu");
const UNIDADES = "(?:EUR|EUROS?|Euros?|euros?|USD|Uds?\\.?|uds?\\.?|Unidades|unidades|Kg|KG|kg|Km|km|PI|Pl|Ptas)";
const CODIGO_POSTAL = new RegExp(
  "(?<![\\d,.])(?:0[1-9]|[1-4]\\d|5[0-2])\\d{3}(?![\\d,.])\\s+"
  + `(?!${UNIDADES}(?![${P}áéíóúñ]))[A-ZÁÉÍÓÚÜÑ][${P}áéíóúüñÁÉÍÓÚÜÑ'’-]+`
  + `(?:\\s+(?:${CONECTOR}\\s+)*[A-ZÁÉÍÓÚÜÑ][${P}áéíóúüñÁÉÍÓÚÜÑ'’-]+){0,3}`
  + "(?:\\s*\\([^)\\n|]{2,30}\\))?", "gu");
const REGISTRO = new RegExp(
  `(?<![${P}])tomo\\s*[:.]?\\s*\\d+[^|\\n]{0,60}?(?<![${P}])hoja\\s*[:.]?\\s*[a-z]{0,2}\\s?-?\\s?\\d+`
  + "(?:\\s*,?\\s*(?:inscripci[oó]n|inscr|insc|incp|ins)\\.?\\s*\\d+\\s*[ªa]?)?", "giu");

// Código Seguro de Verificación (igual que en Python, 11-12-2026): con él se
// descarga el original sin tachar de la sede electrónica. Se busca en el texto
// sin tildes ni mayúsculas (mismas posiciones).
const CODIGO_VERIFICACION = new RegExp(
  `(?<![${P}])(?:c[o0]digo\\s+seguro\\s+(?:de\\s+)?verificaci[o0ó6]n|c[o0]d(?:igo)?\\.?\\s*(?:de\\s+)?verificaci[o0ó6]n|csv)`
  + `\\s*(?:\\(\\s*csv\\s*\\))?\\s*[:.]?\\s*((?=[a-z0-9-]*\\d)[a-z0-9][a-z0-9-]{9,60})(?![${P}])`, "dgu");

function buscarCodigosVerificacion(linea) {
  return [...coincidencias(CODIGO_VERIFICACION, sinTildes(linea))].map((m) => {
    const [inicio, fin] = m.indices[1];
    return hallazgo(linea.slice(inicio, fin), "Código de verificación", CONFIRMADO, inicio, fin);
  });
}

// Al lado del NIF (igual que en Python, 11-12-2026): el número del documento
// del pie de un acta. En una línea con NIF, DNI o CIF, cualquier código de 8
// caracteres o más con 6 cifras como mínimo; ni fechas ni importes.
const CODIGO_LARGO = new RegExp(`(?<![${P}.,/-])[A-Za-z0-9][A-Za-z0-9/-]{7,39}(?![${P}.,/-])`, "gu");
const FECHA = /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/;
const DE_UNA_PERSONA_O_EMPRESA = new Set(["DNI", "NIE", "CIF"]);

function codigosJuntoAlNif(linea, hallazgos) {
  if (!hallazgos.some((h) => h.tipo.split(" + ").some((t) => DE_UNA_PERSONA_O_EMPRESA.has(t)))) return [];
  return [...coincidencias(CODIGO_LARGO, linea)]
    .filter((m) => (m[0].match(/\d/g) || []).length >= 6 && !FECHA.test(m[0])
      && !hallazgos.some((h) => h.inicio < m.index + m[0].length && m.index < h.fin))
    .map((m) => hallazgo(m[0], "Identificador", PROBABLE, m.index, m.index + m[0].length));
}

function buscarDirecciones(linea) {
  const hallazgos = [];
  for (const [expresion, tipo] of [[VIA, "Dirección"], [CODIGO_POSTAL, "Dirección"], [REGISTRO, "Registro Mercantil"]]) {
    for (const m of coincidencias(expresion, linea)) hallazgos.push(hallazgo(m[0], tipo, CONFIRMADO, m.index, m.index + m[0].length));
  }
  return hallazgos;
}

/** Los nombres de empresa de un documento, sin su forma jurídica, para
 *  buscarlos luego en todo él (también donde salen sin el S.L.). */
export function nombresDeEmpresa(texto, tambienTachar) {
  if (desactivados(tambienTachar).has("Empresa")) return [];
  const encontrados = [];
  for (const linea of texto.split(/\r\n|\r|\n/)) {
    for (const m of coincidencias(EMPRESA, linea)) {
      const palabras = m.groups.nombre.split(/\s+/).filter(Boolean);
      const candidatos = [];
      for (let i = 0; i < palabras.length - 1; i++) {
        if (!new RegExp(`^${UNION}$`, "i").test(palabras[i])) candidatos.push(palabras.slice(i).join(" "));
      }
      if (palabras.length === 1 && palabras[0].length >= 4) candidatos.push(palabras[0]);
      for (let candidato of candidatos) {
        candidato = candidato.replace(/^[ ,.]+|[ ,.]+$/g, "");
        if (candidato.length >= 4 && !encontrados.includes(candidato)) encontrados.push(candidato);
      }
    }
  }
  return encontrados;
}

function buscarTerminosPropios(linea, terminos) {
  const sinAcentos = sinTildes(linea), hallazgos = [];
  for (const termino of terminos) {
    const aguja = sinTildes(termino.trim());
    if (!aguja) continue;
    const expresion = new RegExp(`(?<![${P}áéíóúñ])${escapar(aguja)}(?![${P}áéíóúñ])`, "gu");
    for (const m of coincidencias(expresion, sinAcentos)) {
      hallazgos.push(hallazgo(linea.slice(m.index, m.index + m[0].length), "Dato tuyo",
        CONFIRMADO, m.index, m.index + m[0].length));
    }
  }
  return hallazgos;
}

// ------------------------------------------------------------ todo junto

function unirTipos(uno, otro) {
  const partes = [];
  for (const tipo of [...uno.split(" + "), ...otro.split(" + ")]) if (!partes.includes(tipo)) partes.push(tipo);
  return partes.join(" + ");
}

function fusionar(hallazgos) {
  const ordenados = [...hallazgos].sort((a, b) => a.inicio - b.inicio || b.fin - a.fin);
  const resultado = [];
  for (const h of ordenados) {
    const previo = resultado[resultado.length - 1];
    if (previo && previo.inicio < h.fin && h.inicio < previo.fin) {
      resultado[resultado.length - 1] = hallazgo(previo.texto, unirTipos(previo.tipo, h.tipo), previo.certeza,
        Math.min(previo.inicio, h.inicio), Math.max(previo.fin, h.fin));
    } else {
      resultado.push(h);
    }
  }
  return resultado;
}

const yaEstaTachado = (texto) => [...texto.trim()].every((c) => c === BLOQUE_DE_TACHADO);

/** Todo lo que hay que tachar en una línea, ya sin solapes.
 *  `tambienTachar`: lo opcional que se pide («Centro»…) y lo desactivado («sin:Teléfono»). */
export function analizarLinea(linea, terminosPropios = [], nuncaTocar = [], tambienTachar = new Set()) {
  const ajustes = new Set(tambienTachar || []);
  let hallazgos = [
    ...buscarPorForma(linea),
    ...buscarPorEtiqueta(linea, ajustes),
    ...buscarIdentificadoresSinDosPuntos(linea),
    ...buscarEmpresas(linea),
    ...buscarDirecciones(linea),
    ...buscarCodigosVerificacion(linea),
    ...(ajustes.has("Centro") ? buscarCentros(linea) : []),
  ];
  const apagados = desactivados(ajustes);
  hallazgos = hallazgos.filter((h) => !apagados.has(h.tipo));
  if (!apagados.has("Identificador")) hallazgos.push(...codigosJuntoAlNif(linea, hallazgos));
  hallazgos.push(...buscarTerminosPropios(linea, terminosPropios || []));

  const recortados = hallazgos.map((h) => {
    const izquierda = h.texto.length - h.texto.trimStart().length;
    const derecha = h.texto.length - h.texto.trimEnd().length;
    return hallazgo(h.texto.trim(), h.tipo, h.certeza, h.inicio + izquierda, h.fin - derecha);
  });
  const protegidos = (nuncaTocar || []).map(sinTildes);
  return fusionar(recortados.filter((h) =>
    h.texto && !protegidos.includes(sinTildes(h.texto)) && !yaEstaTachado(h.texto)));
}

// -------------------------------------------------------- las casillas

// Igual que CATEGORIAS en configuracion.py: (clave, texto, tipos, opcional).
export const CATEGORIAS = [
  ["telefonos", "Teléfonos y faxes", ["Teléfono"], false],
  ["emails", "Correos electrónicos y webs", ["Email", "Web"], false],
  ["cuentas", "Cuentas bancarias (IBAN)", ["IBAN"], false],
  ["documentos", "DNI, NIE, pasaportes y códigos de verificación (CSV)",
    ["DNI", "NIE", "Pasaporte", "Código de verificación"], false],
  ["seguridad_social", "Números de la Seguridad Social", ["Seguridad Social"], false],
  ["cif", "CIF y Registro Mercantil", ["CIF", "Registro Mercantil"], false],
  ["empresas", "Empresas (S.L., S.A., «Proveedor:», «Cliente:»…)", ["Empresa"], false],
  ["direcciones", "Direcciones y códigos postales", ["Dirección"], false],
  ["etiquetas", "Lo que va detrás de «Nombre:», «NIF:», «Trabajador:»…",
    ["Nombre", "Identificador", "Fecha de nacimiento"], false],
  ["medicos", "Médicos (Dr., Dra., nº de colegiado)", ["Personal sanitario", "Colegiado"], true],
  ["centros", "Hospitales y clínicas", ["Centro"], true],
];
const OPCIONAL_DE = { medicos: "Personal sanitario", centros: "Centro" };

/** De las casillas ({clave: true/false}) a lo que entiende analizarLinea. */
export function ajustesDe(casillas) {
  const resultado = new Set();
  for (const [clave, , tipos, opcional] of CATEGORIAS) {
    const marcada = clave in casillas ? Boolean(casillas[clave]) : !opcional;
    if (OPCIONAL_DE[clave]) {
      if (marcada) resultado.add(OPCIONAL_DE[clave]);
    }
    if (!marcada) for (const tipo of tipos) if (!Object.values(OPCIONAL_DE).includes(tipo)) resultado.add(DESACTIVADO + tipo);
  }
  return resultado;
}

// ---------------------------------------------- comprobar una página leída

const plano = (t) => t.replace(/\s+/g, "").toLowerCase();

function porSuForma(texto, ajustes) {
  const apagados = desactivados(ajustes);
  return buscarPorForma(texto).filter((h) => !apagados.has(h.tipo));
}

export const tiposPorSuForma = (texto, ajustes) => new Set(porSuForma(texto, ajustes).map((h) => h.tipo));

/** Qué sobrevive en una página tachada al volver a leerla (escaneados.comprobar):
 *  1. ¿se sigue leyendo algo de lo que se quitó?
 *  2. ¿vuelve a reconocerse por su forma un tipo que la página traía antes?
 *  3. ¿el detector entero encuentra algo que no sea solo «por su forma»? */
export function comprobar(relectura, quitado, tiposPrevios, terminosPropios = [], nuncaTocar = [], ajustes = new Set()) {
  const legible = plano(relectura);
  const supervivientes = quitado
    .filter((t) => plano(t).length >= 4 && legible.includes(plano(t)))
    .map(() => "sigue leyéndose algo que se había quitado");
  for (const h of porSuForma(relectura, ajustes)) {
    if (tiposPrevios.has(h.tipo)) supervivientes.push(`vuelve a reconocerse: ${h.tipo}`);
  }
  for (const fila of relectura.split("\n")) {
    const porForma = tiposPorSuForma(fila, ajustes);
    for (const h of analizarLinea(fila, terminosPropios, nuncaTocar, ajustes)) {
      if (!h.tipo.split(" + ").every((t) => porForma.has(t))) supervivientes.push(`al releer, el detector encuentra: ${h.tipo}`);
    }
  }
  return supervivientes;
}
