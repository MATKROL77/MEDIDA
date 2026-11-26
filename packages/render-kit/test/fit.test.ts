import assert from "node:assert/strict";
import { test } from "node:test";

import * as THREE from "three";

import { defaultReach, fitToBounds, type Vec3 } from "../src/fit.ts";
import { levelFromTier, parseLevel, stepLevel } from "../src/quality.ts";

/** las ocho esquinas de la caja (centrada a lo ancho y a lo hondo, apoyada en el piso), proyectadas: todas adentro del cuadro */
function inside(dims: Vec3, dir: Vec3, width: number, height: number, fov = 34): { ok: boolean; worst: number } {
  const aspect = width / height;
  const f = fitToBounds({ dims, dir, fov, aspect, reach: defaultReach });
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.05, 80);
  cam.position.set(...f.position);
  cam.lookAt(new THREE.Vector3(...f.target));
  cam.updateMatrixWorld();
  let worst = 0;
  for (const x of [-0.5, 0.5])
    for (const y of [0, 1])
      for (const z of [-0.5, 0.5]) {
        const p = new THREE.Vector3(x * dims[0], y * dims[1], z * dims[2]).project(cam);
        worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y));
      }
  return { ok: worst <= 1, worst };
}

// las direcciones de las vistas del visor (Scene.tsx)
const VIEWS: Record<string, Vec3> = { frente: [0, 0.14, 1], "3/4": [0.62, 0.34, 1], costado: [1, 0.18, 0.12] };
// el visor: en un teléfono de 375×812 ocupa el 78 % del alto; en la compu, 1000×900 (el panel va al costado)
const SCREENS: Record<string, [number, number]> = { "375×812": [375, 0.78 * 812], "390×844": [390, 0.78 * 844], "1440×900": [1000, 900] };
// extremos de cada familia (m): el placard de 4 m, una mesa de luz chica, un sillón largo, una cama, un mueble de TV largo y bajo
const BOXES: Record<string, Vec3> = {
  "placard 400×240×60": [4, 2.4, 0.6],
  "placard 60×260×60": [0.6, 2.6, 0.6],
  "mesa de luz 40×45×35": [0.4, 0.45, 0.35],
  "sillón 320×85×95": [3.2, 0.85, 0.95],
  "cama 200×110×220": [2, 1.1, 2.2],
  "tv 300×50×45": [3, 0.5, 0.45],
  "biblioteca 240×240×35": [2.4, 2.4, 0.35],
};

test("el encuadre automático deja entero cada extremo en cada pantalla y vista", () => {
  for (const [box, dims] of Object.entries(BOXES))
    for (const [screen, [w, h]] of Object.entries(SCREENS))
      for (const [view, dir] of Object.entries(VIEWS)) {
        const r = inside(dims, dir, w, h);
        assert.ok(r.ok, `${box} en ${screen}, vista ${view}: se sale del cuadro (${r.worst.toFixed(2)})`);
      }
});

test("el encuadre no deja el objeto chiquito: el placard de 4 m en el teléfono ocupa más de la mitad del ancho", () => {
  const r = inside([4, 2.4, 0.6], VIEWS.frente, 375, 0.78 * 812);
  assert.ok(r.worst > 0.5, `ocupa ${r.worst.toFixed(2)}`);
});

test("niveles de calidad: ?calidad=, la placa y los pasos", () => {
  assert.equal(parseLevel("alta"), "alta");
  assert.equal(parseLevel(" Media "), "media");
  assert.equal(parseLevel("low"), "baja");
  assert.equal(parseLevel("ultra"), null);
  assert.equal(parseLevel(null), null);
  assert.equal(levelFromTier(3), "alta");
  assert.equal(levelFromTier(2), "media");
  assert.equal(levelFromTier(1), "baja");
  assert.equal(levelFromTier(3, true), "media");
  assert.equal(stepLevel("alta", 1), "alta");
  assert.equal(stepLevel("media", -1), "baja");
});
