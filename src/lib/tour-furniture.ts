/**
 * El guion del video para los otros muebles (mesas, ratonas, muebles de TV,
 * bibliotecas, sillones, camas): del modelo base a lo que se configuró, un
 * cambio por paso, en el orden en que se arma el mueble de verdad.
 *
 * Cada familia tiene su orden: primero el tipo y el estilo, después las
 * medidas, el apoyo y la estructura, lo de adentro (estantes, cajones, lo
 * cambiado en cada módulo), la luz, lo que lo tapa (puertas, frentes,
 * tiradores) y al final las terminaciones. Cada paso pasa por
 * `withGlobal` / `withModule` / `normalizeFurniture`: ninguno muestra algo que
 * el configurador no dejaría elegir. Si un cambio necesita otro antes (la
 * cajonera es de escritorio), se reordena o se juntan en un paso.
 *
 * Lo que no se ve (cambiar los cajones de una losa, que no lleva) no gasta un
 * paso: va junto con el siguiente.
 */

import type { Assembly, Part } from "./assembly.ts";
import { catalog, materialById } from "./catalog.ts";
import { familyById } from "./families.ts";
import {
  buildFurniture,
  fabricById,
  furnitureSummary,
  moduleValues,
  normalizeFurniture,
  specById,
  withGlobal,
  withModule,
  type Control,
  type FurnitureConfig,
  type FurnitureSpec,
  type Value,
} from "./furniture.ts";
import { changedBox, fromTo, meters, type TourPlan, type TourStep } from "./tour.ts";

/** hasta cuántos pasos: más, y el video se hace largo para mirarlo entero en un celular */
export const MAX_FURNITURE_STEPS = 12;

/**
 * En qué parte del armado va cada cambio. Las pruebas leen la fase del id de
 * cada paso ("interior:shelves", "cover:m1:doors"): lo de adentro va antes de
 * lo que lo tapa.
 */
export type Phase = "type" | "size" | "base" | "interior" | "front" | "led" | "cover" | "finish";

type Finish = "body" | "front" | "fabric";

type Group = {
  id: string;
  phase: Phase;
  /** controles de todo el mueble que cambia este paso */
  keys?: string[];
  /** un control de un módulo solo */
  module?: { index: number; key: string };
  finish?: Finish;
};

type Part_ = { group: Group; title: string; detail?: string };

type Draft = {
  groups: Group[];
  before: FurnitureConfig;
  after: FurnitureConfig;
  parts: Part_[];
  /** el primer cambio arrastró a los otros (el sillón curvo, que va al piso y sin apoyabrazos): se nombra ese */
  lead?: boolean;
};

/* ------------------------------------------------------------ el orden */

type Entry = { phase: Phase; keys: string[] } | { phase: Phase; modules: string };

const g = (phase: Phase, ...keys: string[]): Entry => ({ phase, keys });
const m = (phase: Phase, key: string): Entry => ({ phase, modules: key });

/** cómo se arma cada familia, en orden */
const ORDER: Record<string, Entry[]> = {
  mesas: [g("type", "kind"), g("type", "shape"), g("type", "top"), g("size", "width"), g("size", "depth"), g("size", "height"), g("base", "legs"), g("led", "led")],
  ratonas: [
    g("type", "kind"),
    g("type", "style"),
    g("size", "width"),
    g("size", "depth"),
    g("size", "height"),
    // colgada o con rueditas: una excluye a la otra, van juntas
    g("base", "floating", "wheels"),
    g("interior", "drawers"),
    g("led", "led"),
    g("cover", "doors"),
  ],
  tv: [
    g("type", "curved"),
    g("type", "thick"),
    g("size", "width"),
    g("size", "height"),
    g("size", "depth"),
    g("base", "base"),
    // los frentes deciden también lo de adentro (estante o cajones): van juntos, módulo por módulo
    g("front", "fronts"),
    m("front", "kind"),
    m("front", "drawers"),
    // la luz, después de los frentes que la ubican, con todo abierto para verla
    g("led", "led"),
    g("cover", "grip"),
  ],
  bibliotecas: [
    g("type", "structure"),
    g("size", "width"),
    g("size", "height"),
    g("size", "depth"),
    g("base", "back"),
    g("interior", "shelves"),
    m("interior", "shelves"),
    g("led", "led"),
    g("cover", "doors"),
    m("cover", "doors"),
  ],
  sillones: [
    g("type", "style"),
    g("size", "seats"),
    g("size", "seatWidth"),
    g("size", "depth"),
    g("size", "bow"),
    g("base", "base"),
    g("base", "chaise"),
    g("base", "arms"),
    g("base", "table"),
    g("base", "ottoman"),
  ],
  camas: [
    g("size", "width"),
    g("size", "length"),
    g("size", "height"),
    g("base", "base"),
    g("interior", "lid"),
    g("interior", "sides"),
    g("interior", "foot"),
    g("base", "head"),
    g("led", "led"),
    g("cover", "headDoors"),
    g("finish", "upholstered"),
  ],
};

/** el orden de una familia que no está en la tabla: por el tipo de control */
function fallbackOrder(spec: FurnitureSpec): Entry[] {
  const out: Entry[] = [];
  for (const c of spec.controls) {
    if (c.key === "led") continue;
    out.push(g(c.type === "size" ? "size" : c.type === "count" ? "interior" : "base", c.key));
  }
  if (spec.controls.some((c) => c.key === "led")) out.push(g("led", "led"));
  if (spec.modules) for (const c of spec.modules.controls) out.push(m("interior", c.key));
  return out;
}

function groupsFor(spec: FurnitureSpec, indices: number[]): Group[] {
  const order = ORDER[spec.id] ?? fallbackOrder(spec);
  const known = new Set(order.flatMap((e) => ("keys" in e ? e.keys : [])));
  const out: Group[] = [];
  for (const e of order) {
    if ("keys" in e) {
      const keys = e.keys.filter((k) => spec.controls.some((c) => c.key === k));
      if (keys.length) out.push({ id: `${e.phase}:${keys.join("+")}`, phase: e.phase, keys });
    } else if (spec.modules?.controls.some((c) => c.key === e.modules)) {
      for (const index of indices) out.push({ id: `${e.phase}:m${index}:${e.modules}`, phase: e.phase, module: { index, key: e.modules } });
    }
  }
  // un control nuevo que la tabla todavía no tiene: antes de las terminaciones, para no perderlo
  for (const c of spec.controls) if (!known.has(c.key) && ORDER[spec.id]) out.push({ id: `base:${c.key}`, phase: "base", keys: [c.key] });
  const finishes: Finish[] = ["body", "front", "fabric"];
  for (const f of finishes) out.push({ id: `finish:${f}`, phase: "finish", finish: f });
  return out;
}

/* ------------------------------------------------------------ comparar */

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export const sameFurniture = (a: FurnitureConfig, b: FurnitureConfig) => stable(a) === stable(b);

const own = (c: FurnitureConfig, index: number, key: string): Value | undefined => c.modules?.[String(index)]?.[key];

/** lo que vale cada cosa que toca un grupo, para compararlo */
function read(c: FurnitureConfig, gr: Group): string {
  if (gr.keys) return stable(gr.keys.map((k) => c.values[k]));
  if (gr.module) return stable(own(c, gr.module.index, gr.module.key) ?? null);
  return String(c[gr.finish!]);
}

const differs = (a: FurnitureConfig, b: FurnitureConfig, gr: Group) => read(a, gr) !== read(b, gr);

/** cambia un control de un módulo; sin valor, el módulo vuelve a lo de todo el mueble en ese control */
function setModuleKey(c: FurnitureConfig, index: number, key: string, value: Value | undefined): FurnitureConfig {
  if (value !== undefined) return withModule(c, index, key, value);
  const over = { ...(c.modules?.[String(index)] ?? {}) };
  delete over[key];
  if (!Object.keys(over).length) return withModule(c, index, null);
  return normalizeFurniture({ ...c, modules: { ...(c.modules ?? {}), [String(index)]: over } });
}

/** lleva a `cur` los valores de `target` en esos grupos, como lo haría el configurador */
function applyGroups(cur: FurnitureConfig, groups: Group[], target: FurnitureConfig): FurnitureConfig {
  let c = cur;
  const vals: Record<string, Value> = {};
  for (const gr of groups) {
    for (const k of gr.keys ?? []) {
      vals[k] = target.values[k];
      // al cambiar un control de todo el mueble, lo propio de cada módulo en ese control se olvida
      if (c.values[k] !== target.values[k]) c = withGlobal(c, k, target.values[k]);
    }
  }
  // todos juntos: uno solo podía haber quedado trabado por otro del mismo grupo
  if (Object.keys(vals).length) c = normalizeFurniture({ ...c, values: { ...c.values, ...vals } });
  for (const gr of groups) if (gr.module) c = setModuleKey(c, gr.module.index, gr.module.key, own(target, gr.module.index, gr.module.key));
  for (const gr of groups) if (gr.finish) c = normalizeFurniture({ ...c, [gr.finish]: target[gr.finish] });
  return c;
}

type Attempt = { next: FurnitureConfig; ok: boolean; side: Group[] };

/**
 * Prueba un paso: vale si todo lo que se pidió quedó como en el destino y no
 * cambió nada más (salvo lo propio de un módulo que se olvida al cambiar ese
 * control para todo el mueble: eso es lo que hace el configurador).
 */
function attempt(cur: FurnitureConfig, take: Group[], target: FurnitureConfig, all: Group[]): Attempt {
  const next = applyGroups(cur, take, target);
  const bad = take.some((gr) => read(next, gr) !== read(target, gr));
  const side = all.filter((gr) => !take.includes(gr) && differs(cur, next, gr) && !gr.module);
  return { next, ok: !bad && side.length === 0, side };
}

/* ------------------------------------------------------------ textos */

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const NUM = ["Sin", "Un", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"];
const count = (n: number, one: string, many: string) => (n === 0 ? `Sin ${many}` : `${NUM[n] ?? n} ${n === 1 ? one : many}`);

/** femenino o masculino, para "más larga" o "más largo" */
const FEMININE: Record<string, boolean> = { mesas: true, ratonas: true, tv: false, bibliotecas: true, sillones: false, camas: true };

function sizeTitle(family: string, c: Control, a: number, b: number): string {
  const up = b > a;
  const o = FEMININE[family] === false ? "o" : "a";
  if (c.key === "seatWidth") return `Cuerpos más ${up ? "anchos" : "angostos"}`;
  if (c.key === "bow") return up ? "Más curvo" : "Menos curvo";
  if (family === "camas" && c.key === "height") return `Base más ${up ? "alta" : "baja"}`;
  const word = c.label.split(" ")[0];
  if (word === "Profundidad") return `${up ? "Más" : "Menos"} profund${o}`;
  const pair: Record<string, [string, string]> = { Largo: ["larg", "cort"], Ancho: ["anch", "angost"], Alto: ["alt", "baj"] };
  const p = pair[word];
  if (!p) return `${c.label}: ${up ? "más" : "menos"}`;
  return `Más ${up ? p[0] : p[1]}${o}`;
}

/** cómo se nombra cada opción en el video, cuando la etiqueta del panel sola no alcanza */
const CHOICE: Record<string, Record<string, string>> = {
  "mesas.shape": { recta: "Forma recta", redondeada: "Esquinas redondeadas" },
  "mesas.top": { madera: "Tapa de madera", vidrio: "Tapa de vidrio" },
  "ratonas.doors": { no: "Sin puerta", madera: "Puerta de madera", vidrio: "Puerta de vidrio" },
  "tv.fronts": { "nicho-cajon": "Cajones y nicho", mixto: "Frentes combinados", puertas: "Puertas", cajones: "Cajones", vidrio: "Puertas de vidrio", abierto: "Nichos abiertos" },
  "tv.grip": { push: "Sin tirador", unero: "Con uñero", barra: "Con tirador" },
  "bibliotecas.structure": { madera: "Estructura de madera", hierro: "Estructura de hierro" },
  "bibliotecas.doors": { no: "Sin puertas", madera: "Puertas abajo, de madera", vidrio: "Puertas de vidrio" },
  "sillones.style": { recto: "Modelo recto", burbujas: "Modelo burbujas", curvo: "Modelo curvo" },
  "sillones.chaise": { no: "Sin chaise", izquierda: "Chaise a la izquierda", derecha: "Chaise a la derecha" },
  "sillones.table": { no: "Sin mesita", izquierda: "Mesita a la izquierda", derecha: "Mesita a la derecha" },
  "camas.base": { caja: "Base al piso", patas: "Base con patas", flotante: "Base flotante" },
  "camas.head": { biblioteca: "Respaldo con estantes", tapizado: "Respaldo tapizado", madera: "Respaldo de madera", no: "Sin respaldo" },
  "camas.foot": { liso: "Piecera lisa", puertas: "Puertas a los pies", cajones: "Cajones a los pies" },
  "camas.sides": { no: "Sin cajones al costado", izquierda: "Cajones a la izquierda", derecha: "Cajones a la derecha", ambos: "Cajones a los dos lados" },
};

/** lo que dice un interruptor al apagarse, cuando "Sin …" no se entiende */
const OFF: Record<string, string> = {
  "ratonas.floating": "Apoyada en el piso",
  "tv.thick": "Tapa común",
  "tv.curved": "Esquinas rectas",
  "camas.headDoors": "Respaldo sin puertas",
  "camas.upholstered": "Base de madera",
  "sillones.ottoman": "Sin puff",
};

/** la ayuda del control, si dice algo del mueble (no del precio): la primera frase */
function hintOf(c: Control): string | undefined {
  if (c.type !== "toggle" || !c.hint) return undefined;
  // sin lo que va entre paréntesis y, si es larga, hasta una coma: entra en una línea del video
  let first = c.hint.split(/[.:]\s/)[0].replace(/\s*\(.*?\)/g, "").trim();
  while (first.length > 48 && first.includes(",")) first = first.slice(0, first.lastIndexOf(","));
  return /precio/i.test(first) ? undefined : first;
}

function choiceTitle(spec: FurnitureSpec, c: Extract<Control, { type: "choice" }>, id: string, after: FurnitureConfig): { title: string; detail?: string } {
  const label = c.options.find((o) => o.id === id)?.label ?? id;
  let title = CHOICE[`${spec.id}.${c.key}`]?.[id];
  if (spec.id === "mesas" && c.key === "shape" && id === "redonda") title = after.values.width === after.values.depth ? "Redonda" : "Ovalada";
  title ??= label;
  // el detalle, solo si dice algo que el rótulo no dice
  return title.toLowerCase().includes(label.toLowerCase()) ? { title } : { title, detail: `${c.label}: ${label}` };
}

function globalPart(spec: FurnitureSpec, key: string, before: FurnitureConfig, after: FurnitureConfig, look: Look): { title: string; detail?: string } | null {
  const c = spec.controls.find((x) => x.key === key);
  const a = before.values[key];
  const b = after.values[key];
  if (!c || a === b) return null;
  if (c.type === "size") return { title: sizeTitle(spec.id, c, a as number, b as number), detail: fromTo(a as number, b as number) };
  if (c.type === "count") {
    const n = b as number;
    // los que entran de verdad: con poca altura el mueble pone menos de los pedidos
    if (key === "drawers") return { title: count(look.drawers, "cajón", "cajones") };
    if (key === "shelves") return { title: `${count(n, "estante", "estantes")} por columna` };
    if (key === "seats") return { title: count(n, "cuerpo", "cuerpos") };
    return { title: `${c.label}: ${n}`, detail: `De ${a} a ${n}` };
  }
  if (c.type === "choice") return choiceTitle(spec, c, b as string, after);
  if (b === true) return { title: c.label, detail: hintOf(c) };
  return { title: OFF[`${spec.id}.${key}`] ?? (c.label.startsWith("Con ") ? `Sin ${c.label.slice(4)}` : `Sin ${lower(c.label)}`) };
}

const MODULE_KIND: Record<string, string> = { "nicho-cajon": "cajón y nicho", puertas: "puerta", vidrio: "puerta de vidrio", cajones: "cajones", abierto: "nicho abierto" };
const COLUMN_DOORS: Record<string, string> = { no: "sin puertas", madera: "puertas abajo, de madera", vidrio: "puertas de vidrio" };

function modulePart(spec: FurnitureSpec, index: number, key: string, before: FurnitureConfig, after: FurnitureConfig, look: Look): { title: string; detail?: string } | null {
  if (own(before, index, key) === own(after, index, key)) return null;
  const name = `${spec.modules?.label ?? "Módulo"} ${index + 1}`;
  const v = moduleValues(after, index)[key];
  const c = spec.modules?.controls.find((x) => x.key === key);
  if (key === "kind" && v === "cajones") return { title: `${name}: ${lower(count(look.moduleDrawers(index), "cajón", "cajones"))}` };
  if (key === "kind") return { title: `${name}: ${MODULE_KIND[v as string] ?? v}` };
  if (key === "doors") return { title: `${name}: ${COLUMN_DOORS[v as string] ?? v}` };
  if (key === "drawers") return { title: `${name}: ${lower(count(look.moduleDrawers(index), "cajón", "cajones"))}` };
  if (key === "shelves") return { title: `${name}: ${lower(count(v as number, "estante", "estantes"))}` };
  if (c?.type === "choice") return { title: `${name}: ${lower(c.options.find((o) => o.id === v)?.label ?? String(v))}` };
  return { title: `${name}: ${c?.label.toLowerCase() ?? key} ${String(v)}` };
}

function finishName(f: Finish, id: string) {
  return f === "fabric" ? fabricById(id).name : materialById(id).name;
}

function finishPart(spec: FurnitureSpec, f: Finish, before: FurnitureConfig, after: FurnitureConfig): { title: string; detail?: string } | null {
  if (before[f] === after[f]) return null;
  const name = lower(finishName(f, after[f]));
  if (f === "fabric") return { title: `Tapizado en ${name}` };
  const label = f === "body" ? spec.bodyLabel : (spec.frontLabel ?? "Frentes");
  if (label === "Madera") return { title: `Terminación ${name}` };
  return { title: `${label} en ${name}` };
}

function partsOf(spec: FurnitureSpec, groups: Group[], before: FurnitureConfig, after: FurnitureConfig, cache: Map<string, Look>): Part_[] {
  const out: Part_[] = [];
  const look = lookOf(after, cache);
  for (const gr of groups) {
    if (gr.keys) {
      // de dos cosas que se excluyen (colgada o con rueditas), se nombra la que se prende
      const on = gr.keys.filter((k) => after.values[k] === true && before.values[k] !== true);
      for (const k of gr.keys) {
        if (on.length && after.values[k] === false && before.values[k] === true) continue;
        const p = globalPart(spec, k, before, after, look);
        if (p) out.push({ group: gr, ...p });
      }
    } else if (gr.module) {
      const p = modulePart(spec, gr.module.index, gr.module.key, before, after, look);
      if (p) out.push({ group: gr, ...p });
    } else if (gr.finish) {
      const p = finishPart(spec, gr.finish, before, after);
      if (p) out.push({ group: gr, ...p });
    }
  }
  return out;
}

const PHASE_TITLE: Record<Phase, string> = {
  type: "Modelo",
  size: "Nuevas medidas",
  base: "Apoyo y estructura",
  interior: "Lo de adentro",
  front: "Frentes",
  led: "Luz LED",
  cover: "Puertas y frentes",
  finish: "Terminaciones",
};

/** el rótulo de un paso que junta varias cosas */
function titleOf(spec: FurnitureSpec, d: Draft): { title: string; detail?: string } {
  const parts = d.parts;
  if (!parts.length) {
    // nada que nombrar por separado (no debería pasar): lo que dice el primer grupo
    return { title: PHASE_TITLE[d.groups[0]?.phase ?? "base"] };
  }
  if (parts.length === 1) return { title: parts[0].title, detail: parts[0].detail };
  // lo que arrastra un cambio va abajo, como detalle
  if (d.lead) return { title: parts[0].title, detail: parts.slice(1).map((p, i) => (i ? lower(p.title) : p.title)).join(" · ") };
  // lo de un mismo módulo: "Módulo 2: tres cajones"
  const mods = parts.map((p) => p.group.module?.index);
  if (mods.every((i) => i !== undefined && i === mods[0])) {
    const name = parts[0].title.split(": ")[0];
    // "dos cajones" (al pasar a cajones) y después "tres cajones": con lo último alcanza
    const drawersToo = parts.some((p) => p.group.module?.key === "drawers");
    const said = parts.filter((p) => !(drawersToo && p.group.module?.key === "kind" && moduleValues(d.after, p.group.module.index).kind === "cajones")).map((p) => p.title.split(": ").slice(1).join(": "));
    return { title: `${name}: ${said.join(" y ")}` };
  }
  // la base y la tapa en la misma terminación: se dice una vez
  if (parts.every((p) => p.group.finish === "body" || p.group.finish === "front") && parts.length === 2 && d.after.body === d.after.front) {
    const fl = lower(spec.frontLabel ?? "frentes");
    return { title: `${spec.bodyLabel}${fl.includes(" y ") ? "," : " y"} ${fl} en ${lower(materialById(d.after.body).name)}` };
  }
  // varias medidas: cuáles quedaron
  if (parts.every((p) => p.group.phase === "size" && p.group.keys)) {
    const detail = parts
      .map((p) => {
        const k = p.group.keys![0];
        const c = spec.controls.find((x) => x.key === k)!;
        return `${c.label} ${meters(d.after.values[k] as number)}`;
      })
      .join(" · ");
    return { title: "Nuevas medidas", detail };
  }
  if (parts.length === 2) return { title: `${parts[0].title} y ${lower(parts[1].title)}`, detail: parts.map((p) => p.detail).filter(Boolean).join(" · ") || undefined };
  const phases = new Set(parts.map((p) => p.group.phase));
  const title = phases.size === 1 ? PHASE_TITLE[parts[0].group.phase] : `${parts[0].title} y más`;
  return { title, detail: parts.map((p, i) => (i ? lower(p.title) : p.title)).join(" · ") };
}

/* ------------------------------------------------------------ lo que se ve */

type Look = {
  assembly: Assembly;
  decor: string;
  fabric: boolean;
  moving: number;
  /** los cajones que quedan de verdad (el mueble pone los que entran), en todo el mueble y por módulo */
  drawers: number;
  moduleDrawers: (index: number) => number;
};

const isDecor = (p: Part) => !!p.decor || !!p.model || p.geometry === "garment" || p.geometry === "model";

function lookOf(c: FurnitureConfig, cache: Map<string, Look>): Look {
  const key = stable(c);
  let l = cache.get(key);
  if (!l) {
    const build = buildFurniture(c);
    const parts = build.assembly.runs.flatMap((r) => r.parts);
    l = {
      assembly: build.assembly,
      decor: stable(parts.filter(isDecor).map((p) => [p.id, p.position, p.size, p.material])),
      fabric: parts.some((p) => !isDecor(p) && p.material === "fabric"),
      moving: build.doors + build.drawers,
      drawers: build.drawers,
      moduleDrawers: (index) => parts.filter((p) => p.kind === "drawer-front" && p.module === index && !isDecor(p)).length,
    };
    cache.set(key, l);
  }
  return l;
}

/**
 * Cómo se ve un paso. "box": cambió algo del mueble (una pieza, una medida, un
 * material). "whole": no cambió ninguna pieza pero sí algo que se ve en el
 * mueble entero (el color del tapizado, la ambientación de una mesa que pasa a
 * escritorio). "none": no se ve nada.
 */
function visibility(before: FurnitureConfig, after: FurnitureConfig, cache: Map<string, Look>): "box" | "whole" | "none" {
  const a = lookOf(before, cache);
  const b = lookOf(after, cache);
  if (changedBox(a.assembly, b.assembly)) return "box";
  if (a.decor !== b.decor) return "whole";
  if (before.fabric !== after.fabric && b.fabric) return "whole";
  return "none";
}

/* ------------------------------------------------------------ el plan */

export function planFurnitureTour(baseInput: FurnitureConfig, targetInput: FurnitureConfig): TourPlan<FurnitureConfig> {
  const base = normalizeFurniture(baseInput);
  const spec = specById(base.family)!;
  // el destino es de la misma familia que el modelo base
  const target = normalizeFurniture({ ...targetInput, family: base.family });
  const indices = [...new Set([...Object.keys(base.modules ?? {}), ...Object.keys(target.modules ?? {})].map(Number))].sort((a, b) => a - b);
  const all = groupsFor(spec, indices);
  const cache = new Map<string, Look>();

  /* 1. los pasos, en el orden del armado, sin trabarse con lo que no se puede elegir */
  const drafts: Draft[] = [];
  let cur = base;
  for (let guard = 0; guard < 4 * all.length + 4 && !sameFurniture(cur, target); guard++) {
    const pending = all.filter((gr) => differs(cur, target, gr));
    if (!pending.length) break;
    const first = pending[0];
    let pick: { take: Group[]; next: FurnitureConfig } | null = null;
    let lead = false;
    const tryTake = (take: Group[]) => {
      const a = attempt(cur, take, target, all);
      if (a.ok) pick = { take, next: a.next };
      return a;
    };
    const alone = tryTake([first]);
    // lo que este cambio arrastra (la cajonera que se va con la mesa redonda): en el mismo paso
    if (!pick && alone.side.length) {
      let take = [first];
      let side = alone.side;
      for (let k = 0; k < all.length && side.length && !pick; k++) {
        take = [...take, ...side.filter((gr) => !take.includes(gr))];
        side = tryTake(take).side;
      }
      lead = !!pick;
    }
    // lo que lo destraba (otro cambio de más adelante que se pueda hacer solo): primero eso
    if (!pick) {
      for (const gr of pending.slice(1)) {
        const a = attempt(cur, [gr], target, all);
        if (a.ok && attempt(a.next, [first], target, all).ok) {
          pick = { take: [gr], next: a.next };
          break;
        }
      }
    }
    // si no, se van sumando los que siguen hasta que el paso se pueda
    if (!pick) {
      const take = [first];
      for (const gr of pending.slice(1)) {
        take.push(gr);
        if (tryTake([...take]).ok) break;
      }
    }
    const { take: chosen, next } = (pick as { take: Group[]; next: FurnitureConfig } | null) ?? { take: pending, next: applyGroups(cur, pending, target) };
    if (sameFurniture(next, cur)) break;
    drafts.push({ groups: chosen, before: cur, after: next, parts: partsOf(spec, chosen, cur, next, cache), lead });
    cur = next;
  }
  // por las dudas: el último paso termina siempre en lo configurado
  if (!sameFurniture(cur, target)) {
    const rest = all.filter((gr) => differs(cur, target, gr));
    drafts.push({ groups: rest, before: cur, after: target, parts: partsOf(spec, rest, cur, target, cache) });
    cur = target;
  }

  /* 2. lo que no se ve no gasta un paso: va con el siguiente (o con el anterior, si es el último) */
  for (let i = 0; i < drafts.length; ) {
    const d = drafts[i];
    if (visibility(d.before, d.after, cache) !== "none" || drafts.length === 1) {
      i++;
      continue;
    }
    if (i + 1 < drafts.length) {
      const n = drafts[i + 1];
      // si en el paso siguiente sí se nota (los cajones de una mesa que deja de ser losa), se nombra
      const without = applyGroups(n.after, d.groups, d.before);
      const shows = visibility(without, n.after, cache) !== "none";
      drafts[i + 1] = { groups: [...d.groups, ...n.groups], before: d.before, after: n.after, parts: shows ? [...d.parts, ...n.parts] : n.parts };
    } else {
      const p = drafts[i - 1];
      drafts[i - 1] = { ...p, groups: [...p.groups, ...d.groups], after: d.after };
    }
    drafts.splice(i, 1);
  }

  /* 3. la base y la tapa en la misma madera: un paso */
  for (let i = 0; i + 1 < drafts.length; i++) {
    const a = drafts[i];
    const b = drafts[i + 1];
    if (a.groups.every((x) => x.finish === "body") && b.groups.every((x) => x.finish === "front") && b.after.body === b.after.front && a.parts.length && b.parts.length) {
      drafts.splice(i, 2, { groups: [...a.groups, ...b.groups], before: a.before, after: b.after, parts: [...a.parts, ...b.parts] });
    }
  }

  /* 3b. lo de un mismo módulo, uno detrás del otro y en la misma parte del armado: un paso */
  for (let i = 0; i + 1 < drafts.length; i++) {
    const a = drafts[i];
    const b = drafts[i + 1];
    const idx = (d: Draft) => (d.groups.every((x) => x.module) ? new Set(d.groups.map((x) => `${x.phase}:${x.module!.index}`)) : null);
    const ia = idx(a);
    const ib = idx(b);
    if (ia && ib && ia.size === 1 && ib.size === 1 && [...ia][0] === [...ib][0] && a.parts.length && b.parts.length) {
      drafts.splice(i, 2, { groups: [...a.groups, ...b.groups], before: a.before, after: b.after, parts: [...a.parts, ...b.parts] });
      i--;
    }
  }

  /* 4. no más de doce: se juntan los pasos vecinos de la misma parte del armado (las medidas primero) */
  const PRIORITY: Phase[] = ["size", "finish", "front", "cover", "interior", "base", "type", "led"];
  const phaseOf = (d: Draft) => d.groups[0]?.phase ?? "base";
  while (drafts.length > MAX_FURNITURE_STEPS) {
    let at = -1;
    for (const ph of PRIORITY) {
      at = drafts.findIndex((d, i) => i + 1 < drafts.length && phaseOf(d) === ph && phaseOf(drafts[i + 1]) === ph);
      if (at >= 0) break;
    }
    if (at < 0) {
      // ninguno de la misma parte: el par vecino que menos cosas junta
      let best = Infinity;
      for (let i = 0; i + 1 < drafts.length; i++) {
        const n = drafts[i].parts.length + drafts[i + 1].parts.length;
        if (n < best) [best, at] = [n, i];
      }
    }
    const a = drafts[at];
    const b = drafts[at + 1];
    drafts.splice(at, 2, { groups: [...a.groups, ...b.groups], before: a.before, after: b.after, parts: [...a.parts, ...b.parts] });
  }

  /* 5. los pasos, con sus textos y cómo se muestran */
  const steps: TourStep<FurnitureConfig>[] = drafts.map((d) => {
    const { title, detail } = titleOf(spec, d);
    const seen = visibility(d.before, d.after, cache);
    const phases = new Set(d.groups.map((x) => x.phase));
    const ledOn = d.groups.some((x) => x.keys?.includes("led")) && d.after.values.led === true && d.before.values.led !== true;
    const moving = lookOf(d.after, cache).moving;
    // lo de adentro y la luz, con las puertas y los cajones abiertos para verlos (si los hay)
    const inside = phases.has("interior") || ledOn;
    const step: TourStep<FurnitureConfig> = { id: d.groups.map((x) => x.id).join("+"), title, config: d.after };
    if (detail) step.detail = detail;
    // (al sacar puertas o cajones no: se ve mejor cerrado cómo queda)
    if (inside && moving > 0 && moving >= lookOf(d.before, cache).moving) step.open = true;
    if (ledOn) step.lights = true;
    if (seen !== "box" || [...phases].every((p) => p === "finish")) step.whole = true;
    return step;
  });

  return { base, intro: introOf(spec, base, cache), steps, outro: outroOf(spec, steps.at(-1)?.config ?? base, cache) };
}

/* ------------------------------------------------------------ arranque y cierre */

/** "2,00 × 0,95 m" */
function dims(a: number, b: number): string {
  const f = (x: number) => (x / 1000).toFixed(2).replace(".", ",");
  return `${f(a)} × ${f(b)} m`;
}

/** las dos medidas que identifican a cada mueble */
const MAIN: Record<string, [string, string]> = {
  mesas: ["width", "depth"],
  ratonas: ["width", "depth"],
  tv: ["width", "height"],
  bibliotecas: ["width", "height"],
  camas: ["width", "length"],
};

function introOf(spec: FurnitureSpec, base: FurnitureConfig, cache: Map<string, Look>): TourPlan<FurnitureConfig>["intro"] {
  const keys = MAIN[spec.id];
  let detail: string;
  if (keys && keys.every((k) => typeof base.values[k] === "number")) detail = dims(base.values[keys[0]] as number, base.values[keys[1]] as number);
  else {
    // el sillón: lo que ocupa entero
    const { min, max } = lookOf(base, cache).assembly.bounds;
    detail = dims(max[0] - min[0], max[2] - min[2]);
  }
  return { title: `${spec.label}: el modelo base`, detail };
}

/** lo que se cuenta al final de cada familia, además de las medidas y las terminaciones */
const SUMMARY: Record<string, string[]> = {
  mesas: ["kind", "shape", "top", "legs"],
  ratonas: ["kind", "style", "drawers", "doors"],
  tv: ["fronts", "base", "grip"],
  bibliotecas: ["structure", "shelves", "doors"],
  sillones: ["style", "seats", "base", "chaise", "table"],
  camas: ["base", "head", "foot", "sides"],
};

function outroOf(spec: FurnitureSpec, c: FurnitureConfig, cache: Map<string, Look>): TourPlan<FurnitureConfig>["outro"] {
  const build = buildFurniture(c);
  const summary = furnitureSummary(c, build);
  const locked = spec.locks?.(c.values) ?? {};
  const noun = familyById(spec.id)?.noun ?? lower(spec.label);
  const items: string[] = [];
  for (const key of SUMMARY[spec.id] ?? spec.controls.filter((x) => x.type === "choice").map((x) => x.key)) {
    const ctl = spec.controls.find((x) => x.key === key);
    const v = c.values[key];
    if (!ctl || locked[key] || locked[`${key}:${v}`]) continue;
    // lo que no está en el mueble no se cuenta: "sin chaise", o puertas que la estructura de hierro no lleva
    if (v === "no" || v === 0) continue;
    if (key === "doors" && build.doors === 0) continue;
    if (key === "drawers" && build.drawers === 0) continue;
    if (ctl.type === "choice") items.push(`${ctl.label}: ${lower(ctl.options.find((o) => o.id === v)?.label ?? String(v))}`);
    else if (ctl.type === "count") items.push(`${ctl.label}: ${v}`);
  }
  const toggles = spec.controls
    // con esquinas curvas la tapa es la común, aunque la gruesa siga marcada
    .filter((x) => x.type === "toggle" && c.values[x.key] === true && !locked[x.key] && !(spec.id === "tv" && x.key === "thick" && c.values.curved === true))
    .map((x) => x.label);
  const lines = [`Medidas: ${summary.dimensions}`];
  const middle: string[] = [];
  for (let i = 0; i < items.length; i += 2) middle.push(items.slice(i, i + 2).join(" · "));
  const changed = Object.keys(c.modules ?? {}).length;
  if (changed && spec.modules) middle.push(`${changed} ${lower(spec.modules.label)}${changed === 1 ? "" : "s"} con cambios propios`);
  if (toggles.length) middle.push(toggles.join(" · "));
  // las terminaciones que se ven: una madera que el mueble no lleva (las puertas de una biblioteca sin puertas) no se cuenta
  const shows = (f: "body" | "front") => {
    const other = catalog.materials.find((x) => x.id !== c[f])?.id;
    return !!other && !!changedBox(build.assembly, buildFurniture(normalizeFurniture({ ...c, [f]: other })).assembly);
  };
  const finishes: string[] = [];
  if (spec.upholstered && lookOf(c, cache).fabric) finishes.push(`Tapizado en ${lower(fabricById(c.fabric).name)}`);
  const woods: string[] = [];
  if (shows("body")) woods.push(`${spec.bodyLabel === "Madera" ? "Terminación" : spec.bodyLabel} ${lower(materialById(c.body).name)}`);
  if (shows("front")) woods.push(`${spec.frontLabel ?? "Frentes"} ${lower(materialById(c.front).name)}`);
  if (woods.length) finishes.push(woods.map((x, i) => (i ? lower(x) : x)).join(" · "));
  lines.push(...middle.slice(0, 4 - finishes.length), ...finishes);
  return { title: `Tu ${noun}`, lines };
}
