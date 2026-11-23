import assert from "node:assert/strict";
import { test } from "node:test";

import { fractalNoise, tileNoise } from "./noise.ts";

test("el ruido sale siempre igual con la misma semilla", () => {
  assert.deepEqual(tileNoise(32, 32, 4, 4, 9), tileNoise(32, 32, 4, 4, 9));
  assert.notDeepEqual(tileNoise(32, 32, 4, 4, 9), tileNoise(32, 32, 4, 4, 10));
});

test("el ruido empalma consigo mismo: de un borde al otro no hay salto", () => {
  const n = 64;
  const img = fractalNoise(n, n, { cellsX: 8, cellsY: 2, octaves: 3, gain: 0.5, seed: 3 });
  // el salto entre la última columna y la primera es como el de dos columnas vecinas cualquiera
  let edge = 0;
  let inner = 0;
  for (let y = 0; y < n; y++) {
    edge += Math.abs(img[y * n + n - 1] - img[y * n]);
    inner += Math.abs(img[y * n + n / 2] - img[y * n + n / 2 - 1]);
  }
  assert.ok(edge < inner * 3, `borde ${edge} contra adentro ${inner}`);
  let edgeY = 0;
  for (let x = 0; x < n; x++) edgeY += Math.abs(img[(n - 1) * n + x] - img[x]);
  assert.ok(edgeY < inner * 3);
});

test("el ruido fractal queda centrado en cero y con desvío uno", () => {
  const img = fractalNoise(64, 64, { cellsX: 8, cellsY: 8, octaves: 4, gain: 0.5, seed: 1 });
  const mean = img.reduce((a, b) => a + b, 0) / img.length;
  const dev = Math.sqrt(img.reduce((a, b) => a + (b - mean) ** 2, 0) / img.length);
  assert.ok(Math.abs(mean) < 1e-4);
  assert.ok(Math.abs(dev - 1) < 1e-4);
});

test("con más celdas a lo ancho que a lo alto queda estirado, como un cepillado", () => {
  const n = 64;
  const img = tileNoise(n, n, 32, 2, 4);
  let across = 0;
  let along = 0;
  for (let y = 1; y < n; y++)
    for (let x = 1; x < n; x++) {
      across += Math.abs(img[y * n + x] - img[y * n + x - 1]);
      along += Math.abs(img[y * n + x] - img[(y - 1) * n + x]);
    }
  assert.ok(across > along * 4);
});
