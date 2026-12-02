// El detector del móvil tiene que decir exactamente lo mismo que el del
// ordenador. esperado_python.json se genera con generar_esperado.py desde el
// proyecto de Python; si se cambia allí, se regenera y esta prueba lo vigila.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analizarLinea, nombresDeEmpresa, comprobar } from "../js/deteccion.js";

const aqui = new URL(".", import.meta.url);
const lineas = readFileSync(new URL("corpus.txt", aqui), "utf-8").split("\n").filter((l, i, a) => i < a.length - 1 || l);
const esperado = JSON.parse(readFileSync(new URL("esperado_python.json", aqui), "utf-8"));

for (const [nombre, [terminos, nunca, ajustes]] of Object.entries(esperado.ajustes)) {
  test(`analizarLinea igual que Python (${nombre})`, () => {
    lineas.forEach((linea, i) => {
      const js = analizarLinea(linea, terminos, nunca, new Set(ajustes)).map((h) => [h.texto, h.tipo, h.certeza, h.inicio, h.fin]);
      assert.deepEqual(js, esperado.analizar[nombre][i], `línea ${i + 1}: ${linea}`);
    });
  });
  test(`comprobar igual que Python (${nombre})`, () => {
    const js = comprobar(lineas.join("\n"), ["MARTA SÁNCHEZ", "Ana"], new Set(["DNI", "Teléfono"]), terminos, nunca, new Set(ajustes));
    assert.deepEqual(js, esperado.comprobar[nombre]);
  });
}

test("nombresDeEmpresa igual que Python", () => {
  assert.deepEqual(nombresDeEmpresa(lineas.join("\n")), esperado.empresas);
});
