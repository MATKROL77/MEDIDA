/**
 * Lo que sale del cálculo del despiece, en una forma comparable: el CSV de la orden de taller,
 * lo que imprime el PDF (resumen por pieza, placas del plano de corte, herrajes, costos, precio) y
 * las medidas exteriores y la posición de cada pieza de los 7 configuradores, para 10
 * configuraciones de cada uno. La prueba `despiece-golden.test.ts` compara esto con lo guardado en
 * `__golden__/despiece.json`: el 3D puede mejorar todo lo que quiera, pero el despiece no cambia.
 *
 * Para regenerar lo guardado (solo cuando el cambio del despiece es a propósito):
 *   node --experimental-strip-types src/lib/despiece-golden.ts > src/lib/__golden__/despiece.json
 */
import type { Part } from "./assembly.ts";
import { SPECS, buildFurniture, defaultFurniture, furniturePrice, normalizeFurniture, type FurnitureConfig } from "./furniture.ts";
import { DEFAULT_CONFIG, normalize, type Layout, type ModuleConfig, type WardrobeConfig } from "./model.ts";
import { quote, summaryByTitle } from "./quote.ts";

const mm = (v: number) => Math.round(v * 100) / 100;
/** solo lo que se fabrica: la decoración, la luz calculada y lo que no se dibuja no son piezas */
const pieces = (parts: Part[]) =>
  parts
    .filter((p) => !p.decor && p.kind !== "glow")
    .map((p) => ({ id: p.id, kind: p.kind, position: p.position.map(mm), size: p.size.map(mm), cut: p.cut ?? null }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** exactamente las filas del CSV que baja la orden de taller (Workshop.tsx) */
const csvRows = (q: ReturnType<typeof quote>) => q.rows.map((r) => [r.qty, r.title, r.materialName, r.length, r.width, r.thickness, r.edges, r.note]);

const mod = (layout: Layout, extra: Partial<ModuleConfig> = {}): ModuleConfig => ({ layout, width: 0, shelves: 3, drawers: 2, trays: 0, ledShelves: false, ledSides: false, ...extra });
const straight = (width: number, modules: ModuleConfig[], extra: Partial<WardrobeConfig> = {}) => normalize({ ...DEFAULT_CONFIG, runs: [{ width, modules }], ...extra } as WardrobeConfig);

/** diez placares distintos: forma, puertas, interiores, luces, altillo, techo inclinado, curvos y hojas */
export const WARDROBES: Record<string, WardrobeConfig> = {
  base: DEFAULT_CONFIG,
  angosto: straight(900, [mod("hanging")]),
  ancho: straight(4000, [mod("shelves"), mod("drawers-shelves", { trays: 1 }), mod("double-hanging"), mod("drawers-hanging")]),
  corredizas: straight(2400, [mod("hanging"), mod("shelves", { shelves: 4, trays: 2 }), mod("drawers-hanging")], { doors: "sliding", doorStyle: "flat", leaves: [null, { style: "mirror" }, null] }),
  sinPuertas: straight(1800, [mod("shelves"), mod("drawers-shelves")], { doors: "none" }),
  luces: straight(2400, [mod("shelves", { ledShelves: true }), mod("hanging", { ledSides: true }), mod("drawers-shelves", { ledShelves: true })], { led: { ...DEFAULT_CONFIG.led, color: "neutral", sensor: true } }),
  altillo: straight(2400, [mod("hanging"), mod("shelves"), mod("double-hanging")], { topBox: { enabled: true, height: 450 } }),
  inclinado: straight(2400, [mod("hanging"), mod("shelves"), mod("double-hanging")], { slope: { enabled: true, low: 1800, side: "right" } }),
  curvos: straight(2400, [mod("hanging"), mod("shelves"), mod("drawers-shelves")], { curved: { left: true, right: true } } as Partial<WardrobeConfig>),
  enL: normalize({ ...DEFAULT_CONFIG, shape: "l-left", runs: [{ width: 2400, modules: [] }, { width: 1800, modules: [] }] } as unknown as WardrobeConfig),
};

/** diez variantes por familia: la de arranque y, en cada una de las siguientes, cada opción y medida movida a otro valor */
export function furnitureVariants(family: string): FurnitureConfig[] {
  const spec = SPECS.find((s) => s.id === family)!;
  const base = defaultFurniture(family);
  const out: FurnitureConfig[] = [base];
  for (let i = 1; out.length < 10; i++) {
    const values = { ...base.values };
    spec.controls.forEach((c, k) => {
      if (c.type === "choice") values[c.key] = c.options[(i + k) % c.options.length].id;
      else if (c.type === "toggle") values[c.key] = (i + k) % 2 === 0;
      else if (c.type === "size" || c.type === "count") values[c.key] = Math.round(c.min + ((c.max - c.min) * ((i * 3 + k) % 7)) / 6);
    });
    out.push(normalizeFurniture({ ...base, values }));
    if (i > 40) break;
  }
  return out;
}

export function despiece() {
  const placares = Object.fromEntries(
    Object.entries(WARDROBES).map(([name, config]) => {
      const q = quote(config);
      return [
        name,
        {
          csv: csvRows(q),
          pdf: { resumen: summaryByTitle(q.rows), placas: q.boards, herrajes: q.assembly.hardware.filter((h) => h.qty > 0), costos: q.costs, costo: q.cost, precio: q.price },
          piezas: pieces(q.parts),
        },
      ];
    }),
  );
  const familias = Object.fromEntries(
    SPECS.map((s) => [
      s.id,
      furnitureVariants(s.id).map((config) => {
        const build = buildFurniture(config);
        return { valores: config.values, precio: furniturePrice(config, build), piezas: pieces(build.parts) };
      }),
    ]),
  );
  return { placares, familias };
}

if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(JSON.stringify(despiece(), null, 1) + "\n");
