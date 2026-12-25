import assert from "node:assert/strict";
import { test } from "node:test";

import { catalog } from "./catalog.ts";
import { FABRICS, SPECS, buildFurniture, defaultFurniture, normalizeFurniture, specById, withGlobal, withModule, type FurnitureConfig, type Value } from "./furniture.ts";
import { MAX_FURNITURE_STEPS, planFurnitureTour, sameFurniture } from "./tour-furniture.ts";
import { changedBox, type TourPlan } from "./tour.ts";

/** un generador con semilla: las pruebas salen siempre iguales */
function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** una configuración al azar, armada como en el configurador: control por control y módulo por módulo */
function randomConfig(family: string, rnd: () => number, moves = 10): FurnitureConfig {
  const spec = specById(family)!;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  let c = normalizeFurniture(defaultFurniture(family));
  for (let k = 0; k < moves; k++) {
    const r = rnd();
    if (spec.modules && r < 0.25) {
      const ctl = pick(spec.modules.controls);
      const index = Math.floor(rnd() * 5);
      const value: Value = ctl.type === "choice" ? pick(ctl.options).id : ctl.type === "toggle" ? rnd() < 0.5 : Math.round(ctl.min + rnd() * (ctl.max - ctl.min));
      c = withModule(c, index, ctl.key, value);
      continue;
    }
    if (r < 0.35) {
      const which = pick(["body", "front", ...(spec.upholstered ? ["fabric"] : [])] as const);
      const id = which === "fabric" ? pick(FABRICS).id : pick(catalog.materials).id;
      c = normalizeFurniture({ ...c, [which]: id });
      continue;
    }
    const ctl = pick(spec.controls);
    const value: Value = ctl.type === "choice" ? pick(ctl.options).id : ctl.type === "toggle" ? rnd() < 0.5 : Math.round(ctl.min + rnd() * (ctl.max - ctl.min));
    c = withGlobal(c, ctl.key, value);
  }
  return c;
}

/** algunos destinos elegidos a mano por familia, de los que más se piden */
function handPicked(family: string): FurnitureConfig[] {
  const d = () => normalizeFurniture(defaultFurniture(family));
  const set = (c: FurnitureConfig, ...pairs: [string, Value][]) => pairs.reduce((x, [k, v]) => withGlobal(x, k, v), c);
  switch (family) {
    case "mesas":
      return [
        set(d(), ["width", 2400]),
        set(d(), ["kind", "escritorio"], ["legs", "pedestal"], ["width", 1600], ["depth", 700]),
        set(d(), ["shape", "redonda"], ["width", 1200], ["depth", 1200], ["top", "vidrio"], ["led", true]),
        { ...set(d(), ["legs", "hierro"]), body: "grafito", front: "roble" },
      ];
    case "ratonas":
      return [
        set(d(), ["drawers", 1], ["led", true]),
        set(d(), ["kind", "luz"], ["style", "clasica"], ["drawers", 2], ["doors", "madera"], ["floating", true]),
        set(d(), ["style", "clasica"], ["wheels", true], ["doors", "vidrio"], ["drawers", 3]),
        set(d(), ["style", "losa"], ["drawers", 3]),
      ];
    case "tv":
      return [
        set(d(), ["fronts", "puertas"], ["grip", "barra"]),
        withModule(withModule(set(d(), ["width", 2400], ["fronts", "mixto"]), 1, "kind", "cajones"), 1, "drawers", 3),
        { ...set(d(), ["base", "flotante"], ["curved", true], ["led", false]), front: "blanco" },
      ];
    case "bibliotecas":
      return [
        set(d(), ["shelves", 6], ["doors", "vidrio"]),
        withModule(withModule(set(d(), ["width", 2600], ["led", true]), 1, "shelves", 3), 2, "doors", "no"),
        set(d(), ["structure", "hierro"], ["back", false]),
      ];
    case "sillones":
      return [
        set(d(), ["seats", 4], ["chaise", "derecha"]),
        { ...set(d(), ["style", "curvo"], ["bow", 700]), fabric: "ocre" },
        { ...set(d(), ["style", "burbujas"], ["arms", false], ["ottoman", true]), fabric: "cuero-negro", body: "roble" },
      ];
    case "camas":
      return [
        set(d(), ["upholstered", true], ["head", "tapizado"]),
        set(d(), ["width", 1000], ["sides", "derecha"], ["foot", "cajones"]),
        set(d(), ["lid", true], ["headDoors", true]),
        { ...set(d(), ["base", "patas"], ["head", "madera"]), body: "roble", fabric: "gris" },
      ];
    default:
      return [];
  }
}

/** lo que el configurador apaga solo: ningún paso lo muestra prendido */
function violations(c: FurnitureConfig): string[] {
  const spec = specById(c.family)!;
  const locked = spec.locks?.(c.values) ?? {};
  const out: string[] = [];
  for (const ctl of spec.controls) {
    if (ctl.type === "toggle" && locked[ctl.key] && c.values[ctl.key] === true) out.push(ctl.key);
    if (ctl.type === "choice" && locked[`${ctl.key}:${c.values[ctl.key]}`]) out.push(`${ctl.key}:${c.values[ctl.key]}`);
  }
  return out;
}

const isDecor = (p: { decor?: boolean; model?: unknown; geometry?: string }) => !!p.decor || !!p.model || p.geometry === "garment" || p.geometry === "model";
const decorOf = (c: FurnitureConfig) =>
  JSON.stringify(
    buildFurniture(c)
      .assembly.runs.flatMap((r) => r.parts)
      .filter(isDecor)
      .map((p) => [p.id, p.position, p.size, p.material]),
  );

const phases = (id: string) => id.split("+").map((g) => g.split(":")[0]);

/** todo lo que tiene que cumplir un guion */
function check(plan: TourPlan<FurnitureConfig>, base: FurnitureConfig, target: FurnitureConfig, label: string) {
  const want = normalizeFurniture(target);
  const last = plan.steps.at(-1)?.config ?? plan.base;
  assert.deepEqual(last, want, `${label}: el último paso no es lo configurado`);
  assert.ok(plan.steps.length <= MAX_FURNITURE_STEPS, `${label}: ${plan.steps.length} pasos`);
  assert.deepEqual(plan.base, normalizeFurniture(base));
  assert.ok(plan.intro.title.length > 0 && plan.outro.title.startsWith("Tu "));
  assert.ok(plan.outro.lines.length >= 2 && plan.outro.lines.length <= 5, `${label}: ${plan.outro.lines.length} líneas de cierre`);
  assert.ok(plan.outro.lines.every((l) => !/\$|precio/i.test(l)), `${label}: el cierre no lleva precios`);
  const ids = new Set<string>();
  let prev = plan.base;
  plan.steps.forEach((s, i) => {
    const where = `${label}, paso ${i + 1} (${s.id})`;
    assert.ok(!ids.has(s.id), `${where}: id repetido`);
    ids.add(s.id);
    assert.ok(s.title.trim().length > 0 && s.title.length <= 60, `${where}: rótulo "${s.title}"`);
    assert.ok(!sameFurniture(prev, s.config), `${where}: no cambia nada`);
    assert.deepEqual(s.config, normalizeFurniture(s.config), `${where}: no es una configuración válida`);
    assert.deepEqual(violations(s.config), [], `${where}: muestra algo que el configurador no deja`);
    const box = changedBox(buildFurniture(prev).assembly, buildFurniture(s.config).assembly);
    if (!box) {
      // sin piezas que cambien solo puede ser el tapizado, la ambientación o un único paso
      const fabric = prev.fabric !== s.config.fabric;
      const decor = decorOf(prev) !== decorOf(s.config);
      assert.ok(s.whole, `${where}: sin cambio en las piezas y sin mirar el mueble entero`);
      assert.ok(fabric || decor || plan.steps.length === 1, `${where}: no se ve nada`);
    }
    if (s.lights) assert.equal(s.config.values.led, true, `${where}: luces sin LED`);
    prev = s.config;
  });
  // lo de adentro, antes de lo que lo tapa (de los pasos que dejan puertas o frentes puestos)
  const doorsOf = (c: FurnitureConfig) => buildFurniture(c).doors;
  const firstCover = plan.steps.findIndex((s, i) => phases(s.id).includes("cover") && doorsOf(s.config) > 0 && doorsOf(s.config) >= doorsOf(i ? plan.steps[i - 1].config : plan.base));
  const lastInterior = plan.steps.findLastIndex((s) => phases(s.id).includes("interior"));
  if (firstCover >= 0 && lastInterior >= 0) assert.ok(lastInterior <= firstCover, `${label}: lo de adentro después de lo que lo tapa (${plan.steps.map((s) => s.id).join(" | ")})`);
  // y las terminaciones (maderas, frentes, tela) al final
  const material = (id: string) => id.split("+").every((g) => /^finish:(body|front|fabric)$/.test(g));
  const firstFinish = plan.steps.findIndex((s) => material(s.id));
  if (firstFinish >= 0) assert.ok(plan.steps.slice(firstFinish).every((s) => phases(s.id).includes("finish")), `${label}: algo después de las terminaciones (${plan.steps.map((s) => s.id).join(" | ")})`);
}

test("el modelo base sin cambios no tiene pasos", () => {
  for (const spec of SPECS) {
    const plan = planFurnitureTour(defaultFurniture(spec.id), defaultFurniture(spec.id));
    assert.equal(plan.steps.length, 0, spec.id);
    assert.deepEqual(plan.base, normalizeFurniture(defaultFurniture(spec.id)));
    assert.match(plan.intro.title, /: el modelo base$/);
    assert.match(plan.intro.detail ?? "", /^\d,\d\d × \d,\d\d m$/);
  }
});

test("cada familia tiene destinos elegidos a mano", () => {
  for (const spec of SPECS) assert.ok(handPicked(spec.id).length > 0, `faltan destinos para ${spec.id}`);
});

test("los destinos elegidos a mano: un guion válido en el orden del armado", () => {
  for (const spec of SPECS) {
    for (const [k, target] of handPicked(spec.id).entries()) {
      const base = defaultFurniture(spec.id);
      check(planFurnitureTour(base, target), base, target, `${spec.id} #${k}`);
      // y al revés: de lo configurado al modelo base
      check(planFurnitureTour(target, base), target, base, `${spec.id} #${k} al revés`);
    }
  }
});

test("destinos al azar desde el modelo base y entre dos configuraciones cualquiera", () => {
  const rnd = prng(20261225);
  for (const spec of SPECS) {
    for (let k = 0; k < 40; k++) {
      const target = randomConfig(spec.id, rnd, 2 + Math.floor(rnd() * 14));
      const base = k % 4 === 3 ? randomConfig(spec.id, rnd, 6) : defaultFurniture(spec.id);
      check(planFurnitureTour(base, target), base, target, `${spec.id} al azar #${k}`);
    }
  }
});

test("la cajonera del escritorio llega después de pasar a escritorio", () => {
  const target = withGlobal(withGlobal(defaultFurniture("mesas"), "kind", "escritorio"), "legs", "pedestal");
  const plan = planFurnitureTour(defaultFurniture("mesas"), target);
  const kind = plan.steps.findIndex((s) => s.config.values.kind === "escritorio");
  const pedestal = plan.steps.findIndex((s) => s.config.values.legs === "pedestal");
  assert.ok(kind >= 0 && kind <= pedestal);
  assert.equal(plan.steps[pedestal].title, "Con cajonera");
  // y de vuelta: sacar la cajonera no deja una mesa con patas que no son las del destino
  const back = planFurnitureTour(target, defaultFurniture("mesas"));
  check(back, target, defaultFurniture("mesas"), "mesas de escritorio a mesa");
  for (const s of back.steps) assert.ok(["pedestal", "conicas"].includes(s.config.values.legs as string), `patas de paso: ${s.config.values.legs}`);
});

test("textos: medidas, cantidades, terminaciones y tapizado con sus nombres reales", () => {
  const mesa = planFurnitureTour(defaultFurniture("mesas"), { ...withGlobal(defaultFurniture("mesas"), "width", 2400), front: "roble" });
  assert.deepEqual(
    mesa.steps.map((s) => [s.title, s.detail]),
    [
      ["Más larga", "De 2,00 m a 2,40 m"],
      ["Tapa en roble natural", undefined],
    ],
  );
  assert.equal(mesa.intro.title, "Mesa: el modelo base");
  assert.equal(mesa.intro.detail, "2,00 × 0,95 m");
  assert.equal(mesa.outro.title, "Tu mesa");
  assert.ok(mesa.steps[1].whole);

  const ratona = planFurnitureTour(defaultFurniture("ratonas"), withGlobal(withGlobal(defaultFurniture("ratonas"), "drawers", 1), "led", true));
  assert.deepEqual(
    ratona.steps.map((s) => s.title),
    ["Un cajón", "Luz LED"],
  );
  assert.ok(ratona.steps[1].lights && ratona.steps[1].open);

  const sofa = planFurnitureTour(defaultFurniture("sillones"), { ...defaultFurniture("sillones"), fabric: "ocre" });
  assert.equal(sofa.steps.length, 1);
  assert.equal(sofa.steps[0].title, "Tapizado en pana ocre");
  assert.ok(sofa.steps[0].whole);
  assert.equal(sofa.outro.title, "Tu sillón");

  const tv = planFurnitureTour(defaultFurniture("tv"), withModule(withModule(defaultFurniture("tv"), 1, "kind", "cajones"), 1, "drawers", 3));
  assert.deepEqual(
    tv.steps.map((s) => s.title),
    ["Módulo 2: tres cajones"],
  );
  assert.equal(tv.outro.title, "Tu mueble para TV");
});

test("lo de adentro de la biblioteca se ve antes que las puertas, con ellas abiertas", () => {
  const target = withGlobal(withGlobal(withGlobal(defaultFurniture("bibliotecas"), "shelves", 6), "led", true), "doors", "vidrio");
  const plan = planFurnitureTour(defaultFurniture("bibliotecas"), target);
  assert.deepEqual(
    plan.steps.map((s) => s.id),
    ["interior:shelves", "led:led", "cover:doors"],
  );
  assert.ok(plan.steps[0].open, "los estantes, con las puertas abiertas");
  assert.ok(plan.steps[1].lights);
  assert.ok(!plan.steps[2].open, "las puertas nuevas se muestran cerradas");
});

test("lo que no se ve no gasta un paso, y si es lo único, se mira el mueble entero", () => {
  // los cajones de una losa no existen: van con el paso que la hace losa
  const losa = withGlobal(withGlobal(defaultFurniture("ratonas"), "style", "losa"), "drawers", 3);
  const plan = planFurnitureTour(defaultFurniture("ratonas"), losa);
  assert.equal(plan.steps.length, 1);
  assert.equal(plan.steps[0].title, "Losa");
  // una tela en una mesa no se ve en ningún lado
  const mesa = planFurnitureTour(defaultFurniture("mesas"), { ...defaultFurniture("mesas"), fabric: "ocre" });
  assert.equal(mesa.steps.length, 1);
  assert.ok(mesa.steps[0].whole);
  assert.deepEqual(mesa.steps[0].config, normalizeFurniture({ ...defaultFurniture("mesas"), fabric: "ocre" }));
});

test("con muchos cambios se juntan pasos y no pasa de doce", () => {
  let c = defaultFurniture("tv");
  c = withGlobal(c, "width", 2500);
  c = withGlobal(c, "height", 600);
  c = withGlobal(c, "depth", 500);
  c = withGlobal(c, "base", "hierro");
  c = withGlobal(c, "curved", true);
  c = withGlobal(c, "fronts", "abierto");
  for (let i = 0; i < 4; i++) c = withModule(withModule(c, i, "kind", "cajones"), i, "drawers", 1 + (i % 3));
  c = withGlobal(c, "grip", "unero");
  c = withGlobal(c, "led", false);
  c = { ...c, body: "blanco", front: "roble" };
  const plan = planFurnitureTour(defaultFurniture("tv"), c);
  check(plan, defaultFurniture("tv"), c, "tv con todo");
  assert.ok(plan.steps.length <= MAX_FURNITURE_STEPS);
  assert.ok(plan.steps.some((s) => s.title === "Nuevas medidas"), plan.steps.map((s) => s.title).join(" | "));
});
