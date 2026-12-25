/**
 * El guion del video del placard (ver tour.ts): del placard de arranque al
 * que se armó, de a un cambio por vez y en el orden en que se arma uno de
 * verdad. Primero la forma y las medidas del cuerpo, después lo que cambia
 * su estructura (módulos, zócalo, techo inclinado, altillo, terminales
 * curvos) y su color; después lo de adentro, con las puertas abiertas, y la
 * luz; recién al final las puertas que lo tapan, sus frentes y los tiradores.
 */

import { catalog, type HandleType } from "./catalog.ts";
import { DOOR_STYLE_LABELS, LAYOUT_LABELS, LED_COLORS, normalize, type ModuleConfig, type WardrobeConfig } from "./model.ts";
import { quote } from "./quote.ts";
import { changedBox, fromTo, meters, type TourPlan, type TourStep } from "./tour.ts";

const HANDLE_LABELS: Record<HandleType, string> = { bar: "Tiradores de barral", knob: "Tiradores de botón", none: "Sin tiradores" };
const NUMBERS = ["cero", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];

const materialName = (id: string) => catalog.materials.find((m) => m.id === id)?.name ?? id;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const plural = (n: number, one: string, many: string) => `${n === 1 ? "un" : (NUMBERS[n] ?? String(n))} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** lo de adentro de un módulo, sin el ancho ni las luces */
const interiorOf = (m: ModuleConfig) => ({ layout: m.layout, shelves: m.shelves, drawers: m.drawers, trays: m.trays });
const ledOf = (m: ModuleConfig) => ({ ledShelves: m.ledShelves, ledSides: m.ledSides });

/** "Cajones y estantes: tres cajones, dos estantes" */
function describeInterior(m: ModuleConfig): string {
  const bits: string[] = [];
  if (m.drawers > 0) bits.push(plural(m.drawers, "cajón", "cajones"));
  const usesShelves = m.layout === "shelves" || m.layout === "drawers-shelves";
  if (usesShelves && m.shelves > 0) bits.push(plural(m.shelves, "estante", "estantes"));
  if (m.trays > 0) bits.push(plural(m.trays, "bandeja extraíble", "bandejas extraíbles"));
  if (m.layout === "hanging" || m.layout === "drawers-hanging") bits.push("barral para colgar");
  if (m.layout === "double-hanging") bits.push("dos barrales");
  return bits.length ? cap(bits.join(", ")) : LAYOUT_LABELS[m.layout];
}

const sideName = (shape: WardrobeConfig["shape"]) => (shape === "l-left" ? "a la izquierda" : "a la derecha");

/** un paso por cada cosa que cambió; cada uno parte del anterior */
export function planWardrobeTour(baseIn: WardrobeConfig, targetIn: WardrobeConfig): TourPlan<WardrobeConfig> {
  const base = normalize(baseIn);
  const target = normalize(targetIn);
  const steps: TourStep<WardrobeConfig>[] = [];
  let cur = base;
  // el arranque del video: el modelo base, con lo que no se ve ya puesto
  let start = base;
  let built = quote(cur).assembly;

  /**
   * Aplica un cambio. Si después de normalizar no cambió nada, no hay paso; si
   * cambió algo que no se ve (el lado del techo inclinado sin techo inclinado,
   * el color de una luz que no hay), se aplica sin paso.
   */
  const add = (id: string, patch: Partial<WardrobeConfig>, text: { title: string; detail?: string }, extra: Partial<TourStep<WardrobeConfig>> = {}) => {
    const next = normalize({ ...cur, ...patch });
    if (same(next, cur)) return;
    const nextBuilt = quote(next).assembly;
    if (changedBox(built, nextBuilt)) steps.push({ id, ...text, config: next, ...extra });
    else if (steps.length) steps[steps.length - 1] = { ...steps[steps.length - 1], config: next };
    else start = next;
    cur = next;
    built = nextBuilt;
  };

  // 1. la forma: el tramo lateral aparece con su ancho y sus módulos
  if (target.shape !== cur.shape) {
    if (target.shape === "straight") add("forma", { shape: "straight", runs: [cur.runs[0]] }, { title: "Placard recto" });
    else add("forma", { shape: target.shape, runs: [cur.runs[0], target.runs[1]] }, { title: "Placard en L", detail: `Con el lateral ${sideName(target.shape)}` }, { whole: true });
  }

  // 2. las medidas del cuerpo, de a una
  if (target.runs[0].width !== cur.runs[0].width) {
    const wider = target.runs[0].width > cur.runs[0].width;
    add("ancho", { runs: cur.runs.map((r, i) => (i === 0 ? { ...r, width: target.runs[0].width } : r)) }, { title: wider ? "Más ancho" : "Más angosto", detail: fromTo(cur.runs[0].width, target.runs[0].width) }, { whole: true });
  }
  if (target.runs.length > 1 && cur.runs.length > 1 && target.runs[1].width !== cur.runs[1].width) {
    const longer = target.runs[1].width > cur.runs[1].width;
    add("lateral", { runs: cur.runs.map((r, i) => (i === 1 ? { ...r, width: target.runs[1].width } : r)) }, { title: longer ? "Lateral más largo" : "Lateral más corto", detail: fromTo(cur.runs[1].width, target.runs[1].width) }, { whole: true });
  }
  if (target.height !== cur.height) {
    add("alto", { height: target.height }, { title: target.height > cur.height ? "Más alto" : "Más bajo", detail: fromTo(cur.height, target.height) }, { whole: true });
  }
  if (target.depth !== cur.depth) {
    add("profundidad", { depth: target.depth }, { title: target.depth > cur.depth ? "Más profundo" : "Menos profundo", detail: fromTo(cur.depth, target.depth) }, { whole: true, view: "three" });
  }

  // 3. los módulos: cuántos y de qué ancho, con lo de adentro que ya tenían
  if (target.runs.some((r, i) => !same(r.modules.map((m) => m.width), cur.runs[i]?.modules.map((m) => m.width)))) {
    const runs = target.runs.map((tr, i) => {
      const mine = cur.runs[i]?.modules ?? tr.modules;
      return { ...tr, modules: tr.modules.map((tm, k) => ({ ...(mine[k] ?? mine[mine.length - 1]), width: tm.width })) };
    });
    const before = cur.runs[0].modules.length;
    const after = target.runs[0].modules.length;
    const title = after !== before ? `${cap(plural(after, "módulo", "módulos"))}` : "Módulos a medida";
    const detail = `Anchos de ${target.runs[0].modules.map((m) => Math.round(m.width / 10)).join(", ")} cm`;
    add("modulos", { runs }, { title, detail }, { whole: true, view: "front" });
  }

  // 4. lo que cambia la caja: zócalo, techo inclinado, altillo, terminales curvos
  if (target.plinth !== cur.plinth) add("zocalo", { plinth: target.plinth }, { title: target.plinth ? "Con zócalo" : "Sin zócalo", detail: target.plinth ? "Base de 8 cm, separada del piso" : undefined });
  if (!same(target.slope, cur.slope)) {
    add("techo", { slope: target.slope, topBox: target.slope.enabled ? { ...cur.topBox, enabled: false } : cur.topBox }, target.slope.enabled ? { title: "Techo inclinado", detail: `El lado bajo, de ${meters(target.slope.low)}, ${target.slope.side === "left" ? "a la izquierda" : "a la derecha"}` } : { title: "Techo recto" }, { whole: true });
  }
  if (!same(target.topBox, cur.topBox)) {
    add("altillo", { topBox: target.topBox }, target.topBox.enabled ? { title: "Con altillo", detail: `Cuerpo de ${meters(target.topBox.height)} arriba, con sus puertas` } : { title: "Sin altillo" });
  }
  if (!same(target.curved, cur.curved)) {
    const sides = [target.curved.left && "a la izquierda", target.curved.right && "a la derecha"].filter(Boolean).join(" y ");
    add("curvos", { curved: target.curved }, sides ? { title: "Estantes curvos", detail: `En el extremo ${sides}` } : { title: "Sin estantes curvos" });
  }

  // 5. el color del cuerpo
  if (target.bodyMaterial !== cur.bodyMaterial) add("cuerpo", { bodyMaterial: target.bodyMaterial }, { title: `Cuerpo en ${materialName(target.bodyMaterial)}` }, { whole: true });

  // 6. lo de adentro, módulo por módulo, con las puertas abiertas
  const inside: { run: number; index: number }[] = [];
  target.runs.forEach((r, ri) => r.modules.forEach((m, k) => {
    const mine = cur.runs[ri]?.modules[k];
    if (mine && !same(interiorOf(m), interiorOf(mine))) inside.push({ run: ri, index: k });
  }));
  const setInterior = (picks: { run: number; index: number }[]) => ({
    runs: cur.runs.map((r, ri) => ({ ...r, modules: r.modules.map((m, k) => (picks.some((p) => p.run === ri && p.index === k) ? { ...m, ...interiorOf(target.runs[ri].modules[k]) } : m)) })),
  });
  const moduleName = (p: { run: number; index: number }) => (target.runs.length > 1 ? `${p.run === 0 ? "Frente" : "Lateral"}, módulo ${p.index + 1}` : `Módulo ${p.index + 1}`);
  if (inside.length > 4) {
    add("interior", setInterior(inside), { title: "El interior", detail: `${cap(plural(inside.length, "módulo", "módulos"))} con su distribución` }, { open: true, view: "front", whole: true });
  } else {
    for (const p of inside) {
      const m = target.runs[p.run].modules[p.index];
      add(`interior-${p.run}-${p.index}`, setInterior([p]), { title: `${moduleName(p)}: ${LAYOUT_LABELS[m.layout].toLowerCase()}`, detail: describeInterior(m) }, { open: true, view: "front" });
    }
  }

  // 7. la luz: las tiras de cada módulo y su color, prendidas
  const ledChanged = target.runs.some((r, ri) => r.modules.some((m, k) => !same(ledOf(m), ledOf(cur.runs[ri]?.modules[k] ?? m)))) || !same(target.led, cur.led);
  if (ledChanged) {
    const runs = cur.runs.map((r, ri) => ({ ...r, modules: r.modules.map((m, k) => ({ ...m, ...ledOf(target.runs[ri]?.modules[k] ?? m) })) }));
    const lit = target.runs.reduce((s, r) => s + r.modules.filter((m) => m.ledShelves || m.ledSides).length, 0);
    const color = target.led.color === "rgb" ? "de color" : LED_COLORS[target.led.color].label.toLowerCase();
    const any = lit > 0;
    add("led", { runs, led: target.led }, any ? { title: `Luz LED ${color}`, detail: `En ${plural(lit, "módulo", "módulos")}${target.led.sensor ? ", con sensor al abrir" : ""}` } : { title: "Sin luz LED" }, { open: true, lights: any, view: "front", whole: true });
  }

  // 8. las puertas, que tapan lo de adentro
  if (target.doors !== cur.doors) {
    const title = target.doors === "none" ? "Sin puertas" : target.doors === "sliding" ? "Puertas corredizas" : "Puertas batientes";
    add("puertas", { doors: target.doors, doorStyle: target.doorStyle, leaves: undefined }, { title, detail: target.doors === "none" ? "Todo a la vista" : `Frente ${DOOR_STYLE_LABELS[target.doorStyle].toLowerCase()}` }, { whole: true });
  }
  if (target.doorStyle !== cur.doorStyle) add("estilo", { doorStyle: target.doorStyle }, { title: `Frente ${DOOR_STYLE_LABELS[target.doorStyle].toLowerCase()}` }, { whole: true });

  // 9. el color de los frentes y las hojas distintas
  if (target.doorMaterial !== cur.doorMaterial) add("frentes", { doorMaterial: target.doorMaterial }, { title: `Frentes en ${materialName(target.doorMaterial)}` }, { whole: true });
  if (!same(target.leaves, cur.leaves)) {
    const odd = (target.leaves ?? []).filter(Boolean).length;
    add("hojas", { leaves: target.leaves }, { title: odd ? "Hojas combinadas" : "Todas las hojas iguales", detail: odd ? `${cap(plural(odd, "hoja distinta", "hojas distintas"))} del resto` : undefined }, { whole: true, view: "front" });
  }

  // 10. los tiradores, de cerca
  if (target.handle !== cur.handle) add("tiradores", { handle: target.handle }, { title: HANDLE_LABELS[target.handle] });

  // lo que haya quedado (una combinación que el orden no alcanzó a reproducir): un último paso con todo
  if (!same(cur, target)) {
    add("resto", target, { title: "Los últimos detalles" }, { whole: true });
    if (!same(cur, target)) {
      // lo normalizado sobre lo normalizado puede correr una décima un ancho: se queda lo armado
      if (steps.length) steps[steps.length - 1] = { ...steps[steps.length - 1], config: target };
      else start = target;
      cur = target;
    }
  }

  const w = (c: WardrobeConfig) => (c.shape === "straight" ? meters(c.runs[0].width) : `${meters(c.runs[0].width)} + ${meters(c.runs[1].width)}`);
  const modules = target.runs.reduce((s, r) => s + r.modules.length, 0);
  return {
    base: start,
    intro: { title: "Placard: el modelo de partida", detail: `${w(base)} de ancho y ${meters(base.height)} de alto` },
    steps,
    outro: {
      title: "Tu placard",
      lines: [
        `${w(target)} × ${meters(target.height + (target.topBox.enabled ? target.topBox.height : 0))} × ${meters(target.depth)}`,
        `${cap(plural(modules, "módulo", "módulos"))}${target.doors === "none" ? ", sin puertas" : target.doors === "sliding" ? ", puertas corredizas" : ", puertas batientes"}`,
        `Cuerpo ${materialName(target.bodyMaterial).toLowerCase()}${target.doors === "none" ? "" : `, frentes ${materialName(target.doorMaterial).toLowerCase()}`}`,
        ...(target.runs.some((r) => r.modules.some((m) => m.ledShelves || m.ledSides)) ? ["Con luz LED"] : []),
      ],
    },
  };
}
