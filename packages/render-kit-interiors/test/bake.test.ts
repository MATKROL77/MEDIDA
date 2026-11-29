import assert from "node:assert/strict";
import { test } from "node:test";

import { bake, resolution, type AABB } from "../src/bake.ts";
import { ambientForDensity, blocks, planAmbient } from "../src/ambient.ts";

// una pared de 4 × 2,9 m en z = 0, mirando hacia +z; el piso, debajo
const wall = { origin: [0, 0, 0] as const, u: [4, 0, 0] as const, v: [0, 2.9, 0] as const, normal: [0, 0, 1] as const, res: [32, 24] as [number, number] };
const floor: AABB = { min: [-5, -1, -5], max: [9, 0, 5] };

test("el rincón con el piso queda más oscuro que el medio de la pared", () => {
  const m = bake(wall, [floor], { rays: 32 });
  const at = (i: number, j: number) => m[j * 32 + i];
  assert.ok(at(16, 0) < at(16, 12) - 0.1, `abajo ${at(16, 0)} y en el medio ${at(16, 12)}`);
  assert.ok(at(16, 12) > 0.97);
});

test("un mueble contra la pared la oscurece a su alrededor y lejos no", () => {
  const furniture: AABB = { min: [1.5, 0, 0], max: [2.5, 2, 0.6] };
  const m = bake(wall, [floor, furniture], { rays: 32 });
  const at = (x: number, y: number) => m[Math.floor((y / 2.9) * 24) * 32 + Math.floor((x / 4) * 32)];
  assert.ok(at(2.65, 1.2) < 0.85, `al lado ${at(2.65, 1.2)}`);
  assert.ok(at(3.9, 1.2) > 0.97, `lejos ${at(3.9, 1.2)}`);
});

test("la resolución sigue al tamaño, con topes", () => {
  assert.deepEqual(resolution(4, 2.9, 10), [40, 29]);
  assert.deepEqual(resolution(40, 0.1, 10), [160, 8]);
});

test("con menos calidad, menos decoración, lo importante primero", () => {
  const items = planAmbient({ ambient: "living", bounds: { min: [0, 0, 0], max: [2000, 600, 450] }, content: { min: [0, 0, 0], max: [2000, 600, 450] }, walls: "back", wallZ: 0, wallSpan: [-1900, 3900], wallHeight: 2900, hasRug: false });
  assert.equal(items.length, 4);
  assert.equal(ambientForDensity(items, 1).length, 4);
  assert.deepEqual(ambientForDensity(items, 0.4).map((i) => i.kind), ["alfombra", "planta"]);
});

test("un segmento que atraviesa una caja la tapa", () => {
  const b = { min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number] };
  assert.ok(blocks(b, [-1, 0.5, 0.5], [2, 0.5, 0.5]));
  assert.ok(!blocks(b, [-1, 2, 0.5], [2, 2, 0.5]));
});
