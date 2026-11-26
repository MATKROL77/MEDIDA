import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { despiece } from "./despiece-golden.ts";

/**
 * El despiece no cambia con las mejoras del 3D: CSV de la orden de taller, lo que imprime el PDF
 * y la medida exterior de cada pieza, en 10 configuraciones de cada uno de los 7 configuradores,
 * tienen que dar exactamente lo guardado. Si un cambio del despiece es a propósito, se regenera
 * (ver despiece-golden.ts) y se explica en el commit.
 */
const golden = JSON.parse(readFileSync(new URL("./__golden__/despiece.json", import.meta.url), "utf8"));
const now = JSON.parse(JSON.stringify(despiece()));

for (const name of Object.keys(golden.placares)) {
  test(`placares · ${name}: el CSV, el PDF y las piezas dan lo mismo`, () => {
    assert.deepEqual(now.placares[name].csv, golden.placares[name].csv, "CSV");
    assert.deepEqual(now.placares[name].pdf, golden.placares[name].pdf, "PDF");
    assert.deepEqual(now.placares[name].piezas, golden.placares[name].piezas, "medidas de las piezas");
  });
}

for (const family of Object.keys(golden.familias)) {
  test(`${family}: las 10 configuraciones dan las mismas piezas y el mismo precio`, () => {
    assert.equal(now.familias[family].length, golden.familias[family].length);
    golden.familias[family].forEach((g: { valores: unknown; precio: number; piezas: unknown }, i: number) => {
      const n = now.familias[family][i];
      assert.deepEqual(n.valores, g.valores, `${family} #${i}: configuración`);
      assert.equal(n.precio, g.precio, `${family} #${i}: precio`);
      assert.deepEqual(n.piezas, g.piezas, `${family} #${i}: piezas`);
    });
  });
}
