/**
 * El ambiente armado de cada familia ("Piso y paredes"): un dormitorio para
 * los placares, las camas y las mesas de luz; un living para los muebles de
 * TV, las bibliotecas, los sillones y las ratonas; un comedor para las mesas.
 *
 * Lo que se agrega al ambiente (alfombra, planta, cuadro, lámpara, banqueta,
 * colgante) no es del mueble: no está en el armado ni en el despiece ni en el
 * precio. Lo dibuja el ambiente, como la pared y el piso. Dónde va cada cosa
 * lo decide `planAmbient` (@umbral/render-kit-interiors) con las cajas del
 * mueble que salen de `buildAssembly`.
 */

import type { Assembly, Part, Vec3 } from "./assembly.ts";
import { toWorld } from "./assembly.ts";
import { planAmbient, type AmbientId, type AmbientItem, type Box } from "../../packages/render-kit-interiors/src/ambient.ts";

export type { AmbientId };

/** el ambiente de cada configurador; lo que no está en la lista (el placard) es un dormitorio */
const BY_FAMILY: Record<string, AmbientId> = {
  placares: "dormitorio",
  camas: "dormitorio",
  tv: "living",
  bibliotecas: "living",
  sillones: "living",
  ratonas: "living",
  mesas: "comedor",
};

/** el ambiente que pide un mueble: cuál y, en el comedor, si es una mesa de comer (lleva colgante) */
export type AmbientSpec = { id: AmbientId; dining?: boolean };

/** el ambiente de una familia; la mesa de luz (una ratona de tipo "luz") va al dormitorio y el escritorio no lleva colgante */
export function ambientOf(family: string, values?: Record<string, unknown>): AmbientSpec {
  if (family === "ratonas" && values?.kind === "luz") return { id: "dormitorio" };
  if (family === "mesas") return { id: "comedor", dining: values?.kind !== "escritorio" };
  return { id: BY_FAMILY[family] ?? "dormitorio" };
}

/**
 * La habitación: el alto de las paredes y cuánto sobra el tabique a cada lado
 * (lo mismo que dibuja `Room`). Armada ("Piso y paredes") la pared es más
 * ancha: de tres cuartos no se le ve la punta, y entra lo que se agrega.
 */
export const ROOM = { wallHeight: 2900, margin: 1500, minWall: 5800, furnishedMargin: 3000, furnishedMinWall: 12000 } as const;

export type Walls = "none" | "back" | "l-left" | "l-right";

/** de dónde a dónde va la pared de atrás, a lo ancho (mm); `furnished`, en el ambiente armado */
export function wallSpanOf(min: readonly number[], max: readonly number[], walls: Walls, furnished = false): [number, number] {
  const middle = (min[0] + max[0]) / 2;
  const margin = furnished ? ROOM.furnishedMargin : ROOM.margin;
  const least = furnished ? ROOM.furnishedMinWall : ROOM.minWall;
  return [walls === "l-left" ? min[0] : Math.min(min[0] - margin, middle - least / 2), walls === "l-right" ? max[0] : Math.max(max[0] + margin, middle + least / 2)];
}

/** la caja de una pieza en el ambiente (los tramos de una L van girados) */
function worldBox(run: Assembly["runs"][number], p: Part): Box {
  const a = toWorld(run, p.position);
  const b = toWorld(run, [p.position[0] + p.size[0], p.position[1] + p.size[1], p.position[2] + p.size[2]] as Vec3);
  return { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])] };
}

const union = (boxes: Box[]): Box | null =>
  boxes.length
    ? {
        min: [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k]))) as [number, number, number],
        max: [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k]))) as [number, number, number],
      }
    : null;

/** lo que no ocupa lugar: las luces pintadas y las piezas sin material (huecos, marcas) */
const ghost = (p: Part) => p.kind === "glow" || p.kind === "led" || p.material === "none" && p.geometry !== "model";

/**
 * Las cajas de lo que ya hay: cada tramo del mueble por separado (en una L
 * la caja de todo taparía la esquina vacía) y lo que lo acompaña.
 */
export function contentBoxes(assembly: Assembly): { furniture: Box[]; decor: Box[] } {
  const furniture: Box[] = [];
  const decor: Box[] = [];
  for (const run of assembly.runs) {
    const own: Box[] = [];
    for (const p of run.parts) {
      if (ghost(p)) continue;
      (p.decor ? decor : own).push(worldBox(run, p));
    }
    const u = union(own);
    if (u) furniture.push(u);
  }
  return { furniture, decor };
}

/** el ambiente armado alrededor de un mueble, con todo lo que entra (sin recortar por calidad) */
export function ambientPlan(assembly: Assembly, ambient: AmbientSpec, walls: Walls): AmbientItem[] {
  const { furniture, decor } = contentBoxes(assembly);
  const bounds = union(furniture);
  if (!bounds) return [];
  const content = union([...furniture, ...decor])!;
  const room = assembly.room ?? assembly.bounds;
  const parts = assembly.runs.flatMap((r) => r.parts);
  // el colgante va sobre una mesa de comer a la altura de una mesa
  const dining = ambient.id === "comedor" && !!ambient.dining && bounds.max[1] <= 900;
  return planAmbient({
    ambient: ambient.id,
    bounds,
    content,
    walls,
    wallZ: room.min[2],
    wallSpan: wallSpanOf(room.min, room.max, walls, true),
    wallHeight: ROOM.wallHeight,
    hasRug: parts.some((p) => p.material.startsWith("rug:")),
    dining,
  });
}
