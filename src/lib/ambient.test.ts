import assert from "node:assert/strict";
import { test } from "node:test";

import { ambientOf, ambientPlan, contentBoxes, wallSpanOf, ROOM } from "./ambient.ts";
import { buildAssembly } from "./assembly.ts";
import { dressed } from "./decor.ts";
import { SPECS, buildFurniture, defaultFurniture } from "./furniture.ts";
import { DEFAULT_CONFIG } from "./model.ts";
import { overlaps } from "../../packages/render-kit-interiors/src/ambient.ts";

/** cada familia con sus valores de partida y con cada opción de la primera elección */
function cases() {
  const out: { name: string; assembly: ReturnType<typeof buildAssembly>; ambient: ReturnType<typeof ambientOf>; walls: "back" | "none" | "l-left" | "l-right" }[] = [];
  for (const spec of SPECS) {
    const base = defaultFurniture(spec.id);
    const configs = [base];
    for (const f of spec.controls) {
      if (f.type === "choice") for (const o of f.options) configs.push({ ...base, values: { ...base.values, [f.key]: o.id } });
      if (f.type === "toggle") configs.push({ ...base, values: { ...base.values, [f.key]: !base.values[f.key] } });
      if (f.type === "size" || f.type === "count") for (const v of [f.min, f.max]) configs.push({ ...base, values: { ...base.values, [f.key]: v } });
    }
    for (const c of configs) {
      const a = buildFurniture(c).assembly;
      out.push({ name: `${spec.id} ${JSON.stringify(c.values)}`, assembly: a, ambient: ambientOf(spec.id, c.values), walls: a.walls ?? "back" });
    }
  }
  for (const shape of ["straight", "l-left", "l-right"] as const) {
    const cfg = { ...DEFAULT_CONFIG, shape, runs: shape === "straight" ? DEFAULT_CONFIG.runs : [DEFAULT_CONFIG.runs[0], { ...DEFAULT_CONFIG.runs[0], width: 1800 }] };
    const a = dressed(buildAssembly(cfg));
    out.push({ name: `placard ${shape}`, assembly: a, ambient: { id: "dormitorio" }, walls: shape === "straight" ? "back" : shape });
  }
  return out;
}

test("cada familia tiene su ambiente", () => {
  assert.equal(ambientOf("placares").id, "dormitorio");
  assert.equal(ambientOf("camas").id, "dormitorio");
  assert.equal(ambientOf("ratonas", { kind: "luz" }).id, "dormitorio");
  assert.equal(ambientOf("ratonas", { kind: "ratona" }).id, "living");
  assert.equal(ambientOf("sillones").id, "living");
  assert.equal(ambientOf("mesas", { kind: "mesa" }).id, "comedor");
});

test("lo que se agrega al ambiente no se mete en el mueble ni pasa por delante, y queda dentro de la pared", () => {
  for (const c of cases()) {
    const items = ambientPlan(c.assembly, c.ambient, c.walls);
    assert.ok(items.length >= 2, `${c.name}: el ambiente quedó vacío`);
    const room = c.assembly.room ?? c.assembly.bounds;
    const [l, r] = wallSpanOf(room.min, room.max, c.walls, true);
    const { furniture, decor } = contentBoxes(c.assembly);
    for (const it of items) {
      const b = { min: it.position, max: [it.position[0] + it.size[0], it.position[1] + it.size[1], it.position[2] + it.size[2]] as [number, number, number] };
      assert.ok(b.min[0] >= l - 1 && b.max[0] <= r + 1, `${c.name}: ${it.kind} sale de la pared`);
      assert.ok(b.max[1] <= ROOM.wallHeight, `${c.name}: ${it.kind} pasa el techo`);
      assert.ok(b.min[2] >= room.min[2] - 1, `${c.name}: ${it.kind} atraviesa la pared`);
      if (it.kind === "alfombra") continue;
      for (const f of [...furniture, ...decor]) assert.ok(!overlaps(b, f), `${c.name}: ${it.kind} se cruza con el mueble`);
      // nada parado adelante del mueble: lo que comparte su ancho queda arriba de él
      for (const f of furniture) {
        const shareX = b.min[0] < f.max[0] && b.max[0] > f.min[0];
        if (shareX) assert.ok(b.min[1] >= f.max[1] - 1, `${c.name}: ${it.kind} queda delante del mueble`);
      }
    }
    // ninguna cosa con otra
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const [a, b] = [items[i], items[j]];
        if (a.kind === "alfombra" || b.kind === "alfombra") continue;
        const box = (x: typeof a) => ({ min: x.position, max: [x.position[0] + x.size[0], x.position[1] + x.size[1], x.position[2] + x.size[2]] as [number, number, number] });
        assert.ok(!overlaps(box(a), box(b)), `${c.name}: ${a.kind} y ${b.kind} se pisan`);
      }
  }
});

test("el comedor con mesa lleva colgante y no el escritorio", () => {
  const mesa = buildFurniture(defaultFurniture("mesas")).assembly;
  assert.ok(ambientPlan(mesa, ambientOf("mesas", { kind: "mesa" }), "back").some((i) => i.kind === "colgante"));
  assert.ok(!ambientPlan(mesa, ambientOf("mesas", { kind: "escritorio" }), "back").some((i) => i.kind === "colgante"));
});
