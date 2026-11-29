/**
 * @umbral/render-kit-interiors: lo de muebles e interiores encima de
 * @umbral/render-kit. Por ahora chico: cuánta decoración mostrar según la
 * calidad, qué texturas precargar en cada nivel y los puntos de enganche
 * (tipos) para lo que viene en las fases 2 y 3: ambientes, decoración y
 * materiales de madera y tela.
 *
 * Nada de acá conoce el catálogo de un fabricante: recibe ids y devuelve ids.
 */

import { QUALITY, type QualityLevel } from "@umbral/render-kit";

/**
 * Cuántas piezas de decoración se muestran de `total` en un nivel. La
 * decoración ordena sus piezas de la más importante a la menos (la que define
 * el ambiente primero) y corta en este número. Nunca menos de una si había.
 */
export function decorBudget(level: QualityLevel, total: number): number {
  if (total <= 0) return 0;
  return Math.max(1, Math.round(total * QUALITY[level].decorDensity));
}

/** grupos de texturas para precargar, de lo más probable a lo menos */
export type PreloadGroups = {
  /** las terminaciones del selector de materiales (maderas, melaminas, metales) */
  finishes: string[];
  /** las telas del selector, si el mueble lleva tapizado */
  fabrics?: string[];
  /** la decoración (ropa, alfombras, piedra, objetos) */
  decor?: string[];
  /** los ambientes (pisos, paredes): pesados y se usan menos */
  ambient?: string[];
};

/**
 * Qué texturas precargar en cada nivel, en orden. En el nivel bajo (un
 * teléfono chico) se precarga solo lo del selector y la decoración: cada foto
 * de 2048 px ocupa ~22 MB en la placa y un ambiente que capaz nunca se abre no
 * los vale. Sin repetidos.
 */
export function preloadPlan(level: QualityLevel, groups: PreloadGroups): string[] {
  const order = [groups.finishes, groups.fabrics ?? [], groups.decor ?? [], level === "baja" ? [] : (groups.ambient ?? [])];
  return [...new Set(order.flat())];
}

// ——— puntos de enganche para las fases 2 y 3 (todavía sin implementación) ———

/**
 * Un ambiente armado alrededor del mueble (living, dormitorio): sus
 * superficies y lo que tiene que estar precargado antes de mostrarlo. Fase 2.
 */
export type AmbientHook = {
  id: string;
  /** texturas de pisos y paredes que usa */
  textures: string[];
  /** cuánto pesa (para decidir si se precarga en cada nivel) */
  weight: "liviano" | "pesado";
};

/**
 * Una pieza de decoración con su prioridad: con poca calidad se muestran
 * primero las de prioridad más alta (ver `decorBudget`). Fase 2.
 */
export type DecorHook = {
  id: string;
  /** 0 es lo primero que se muestra */
  priority: number;
  textures?: string[];
};

/** una terminación de madera (chapa o melamina con veta) con sus mapas. Fase 3 */
export type WoodFinishHook = { id: string; maps: ("color" | "normal" | "roughness")[]; tile: [number, number] };

/** una tela de tapizado con su trama. Fase 3 */
export type FabricHook = { id: string; weave: string; maps: ("color" | "normal" | "roughness")[]; tile: [number, number] };

/** ordena decoración por prioridad y corta según el nivel */
export function pickDecor<T extends DecorHook>(level: QualityLevel, items: T[]): T[] {
  return [...items].sort((a, b) => a.priority - b.priority).slice(0, decorBudget(level, items.length));
}

// ——— ambientes armados (fase 3) ———
export { planAmbient, ambientForDensity, blocks, overlaps, CLEARANCE, ITEM_SIZE, type AmbientId, type AmbientInput, type AmbientItem, type AmbientItemKind, type Box } from "./ambient.ts";
export { bake, bakeSteps, resolution, toBytes, type AABB, type BakeOptions, type BakeSurface } from "./bake.ts";
