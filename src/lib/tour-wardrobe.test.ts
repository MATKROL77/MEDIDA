import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CONFIG, normalize, withModuleCount, type WardrobeConfig } from "./model.ts";
import { quote } from "./quote.ts";
import { changedBox, segmentsOf, shotFor, wholeBox } from "./tour.ts";
import { planWardrobeTour } from "./tour-wardrobe.ts";

/** generador con semilla: las mismas configuraciones en cada corrida */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

function randomConfig(r: () => number): WardrobeConfig {
  const shape = pick(r, ["straight", "straight", "l-left", "l-right"] as const);
  let c = normalize({
    ...DEFAULT_CONFIG,
    shape,
    runs: shape === "straight" ? [{ ...DEFAULT_CONFIG.runs[0], width: 1200 + Math.round(r() * 2600) }] : [{ ...DEFAULT_CONFIG.runs[0], width: 1800 + Math.round(r() * 2000) }, { width: 1600 + Math.round(r() * 1800), modules: DEFAULT_CONFIG.runs[0].modules.slice(0, 2) }],
    height: 1900 + Math.round(r() * 600),
    depth: 450 + Math.round(r() * 200),
    plinth: r() > 0.3,
    topBox: { enabled: r() > 0.6, height: 300 + Math.round(r() * 300) },
    slope: { enabled: r() > 0.8, low: 1500 + Math.round(r() * 300), side: r() > 0.5 ? "left" : "right" },
    curved: { left: r() > 0.8, right: r() > 0.8 },
    doors: pick(r, ["hinged", "sliding", "none"] as const),
    doorStyle: pick(r, ["flat", "grooved", "mirror", "glass"] as const),
    handle: pick(r, ["bar", "knob", "none"] as const),
    bodyMaterial: pick(r, ["blanco", "grafito", "roble", "nogal"]),
    doorMaterial: pick(r, ["blanco", "salvia", "roble", "nogal"]),
    led: { color: pick(r, ["warm", "neutral", "cool"] as const), rgb: "#7c5cff", sensor: r() > 0.5 },
  });
  // cantidad de módulos y lo de adentro de cada uno
  const counts = [2, 3, 4, 5];
  c = withModuleCount(c, 0, pick(r, counts));
  return normalize({
    ...c,
    runs: c.runs.map((run) => ({
      ...run,
      modules: run.modules.map((m) => ({
        ...m,
        layout: pick(r, ["shelves", "hanging", "double-hanging", "drawers-shelves", "drawers-hanging"] as const),
        shelves: Math.floor(r() * 5),
        drawers: Math.floor(r() * 4),
        trays: Math.floor(r() * 3),
        ledShelves: r() > 0.5,
        ledSides: r() > 0.7,
      })),
    })),
  });
}

test("sin cambios no hay pasos: arranca en el modelo base y termina", () => {
  const plan = planWardrobeTour(DEFAULT_CONFIG, DEFAULT_CONFIG);
  assert.equal(plan.steps.length, 0);
  assert.deepEqual(plan.base, DEFAULT_CONFIG);
  const segs = segmentsOf(plan);
  assert.equal(segs[0].kind, "intro");
  assert.equal(segs.at(-1)!.kind, "outro");
});

test("un cambio de ancho es un paso, con el antes y el después", () => {
  const target = normalize({ ...DEFAULT_CONFIG, runs: [{ ...DEFAULT_CONFIG.runs[0], width: 3000 }] });
  const plan = planWardrobeTour(DEFAULT_CONFIG, target);
  assert.equal(plan.steps[0].id, "ancho");
  assert.equal(plan.steps[0].detail, "De 2,40 m a 3,00 m");
  assert.deepEqual(plan.steps.at(-1)!.config, target);
});

test("lo de adentro se muestra antes que las puertas que lo tapan, y con las puertas abiertas", () => {
  const target = normalize({
    ...DEFAULT_CONFIG,
    doors: "sliding",
    doorStyle: "mirror",
    runs: [{ ...DEFAULT_CONFIG.runs[0], modules: DEFAULT_CONFIG.runs[0].modules.map((m, i) => (i === 0 ? { ...m, layout: "drawers-hanging" as const, drawers: 2 } : m)) }],
  });
  const plan = planWardrobeTour(DEFAULT_CONFIG, target);
  const ids = plan.steps.map((s) => s.id);
  assert.ok(ids.indexOf("interior-0-0") >= 0);
  assert.ok(ids.indexOf("interior-0-0") < ids.indexOf("puertas"));
  assert.equal(plan.steps.find((s) => s.id === "interior-0-0")!.open, true);
});

test("configuraciones al azar: cada paso cambia algo, el último es lo armado y el orden es el de armado", () => {
  const order = ["forma", "ancho", "lateral", "alto", "profundidad", "modulos", "zocalo", "techo", "altillo", "curvos", "cuerpo", "interior", "led", "puertas", "estilo", "frentes", "hojas", "tiradores", "resto"];
  const r = rng(7);
  let rest = 0;
  for (let n = 0; n < 160; n++) {
    const base = n % 4 === 0 ? randomConfig(r) : DEFAULT_CONFIG;
    const target = randomConfig(r);
    const plan = planWardrobeTour(base, target);
    const last = plan.steps.length ? plan.steps.at(-1)!.config : plan.base;
    assert.deepEqual(last, normalize(target));
    let prev = plan.base;
    let rank = -1;
    for (const s of plan.steps) {
      assert.notDeepEqual(s.config, prev, `el paso ${s.id} no cambia nada`);
      const k = order.indexOf(s.id.replace(/-\d+-\d+$/, ""));
      assert.ok(k >= rank, `${s.id} viene después de algo que va más tarde`);
      rank = k;
      // lo que cambia se ve: hay una caja para mirar (un color también cuenta)
      assert.ok(changedBox(quote(prev).assembly, quote(s.config).assembly), `el paso ${s.id} no cambia nada a la vista`);
      prev = s.config;
    }
    if (plan.steps.some((s) => s.id === "resto")) rest++;
    assert.ok(plan.steps.length <= 16);
  }
  // el paso de rescate es la excepción, no la regla
  assert.ok(rest <= 8, `"Los últimos detalles" apareció ${rest} veces`);
});

test("la cámara encuadra lo que cambió y no se mete adentro del mueble", () => {
  const target = normalize({ ...DEFAULT_CONFIG, handle: "knob" });
  const prev = quote(DEFAULT_CONFIG).assembly;
  const next = quote(target).assembly;
  const box = changedBox(prev, next)!;
  assert.ok(box);
  const whole = wholeBox(next);
  const shot = shotFor(box, whole, { fov: 34, aspect: 9 / 16 });
  // delante del frente del placard
  assert.ok(shot.position[2] * 1000 > whole.max[2] + 300);
  assert.ok(shot.position[1] > 0);
});
