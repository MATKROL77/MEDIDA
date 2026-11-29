/**
 * Los ambientes armados: qué lleva cada uno (dormitorio, living, comedor) y
 * dónde va cada cosa alrededor del mueble. Solo decide; no dibuja.
 *
 * Todo en mm, en el mismo sistema que el mueble: x a lo largo de la pared, y
 * para arriba, z desde la pared de atrás hacia la cámara. Cada cosa tiene su
 * caja (esquina mínima y medida) y una prioridad: con menos calidad se
 * muestran primero las de prioridad más alta (`pickDecor`).
 *
 * La regla que no se rompe: nada de lo que se agrega pasa por delante del
 * mueble ni se le mete adentro. Lo que va al piso queda a los costados, lo
 * colgado queda arriba del mueble o a los costados, la alfombra es chata y el
 * colgante del comedor queda alto sobre la mesa. El 3D, además, esconde lo que
 * quede entre la cámara y el mueble al girar (ver `blocks`).
 *
 * Nada de acá conoce el catálogo de un fabricante: recibe cajas y un tipo de
 * ambiente.
 */

export type AmbientId = "dormitorio" | "living" | "comedor";

export type Box = { min: [number, number, number]; max: [number, number, number] };

/** lo que puede llevar un ambiente: la forma de cada cosa la decide el 3D */
export type AmbientItemKind = "alfombra" | "planta" | "lampara-pie" | "cuadro" | "colgante" | "banqueta";

export type AmbientItem = {
  id: string;
  kind: AmbientItemKind;
  /** 0 es lo primero que se muestra: lo que define el ambiente */
  priority: number;
  /** esquina mínima y medida (mm) */
  position: [number, number, number];
  size: [number, number, number];
  /** dónde se apoya: en el piso, colgado de la pared o del techo */
  mount: "floor" | "wall" | "ceiling";
  /** una variante estable (la lámina del cuadro, el tono de la alfombra) */
  variant: number;
};

export type AmbientInput = {
  ambient: AmbientId;
  /** el mueble solo, sin la decoración */
  bounds: Box;
  /** el mueble con todo lo que lo acompaña (la tele, la alfombra, las mesas de luz) */
  content: Box;
  /** las paredes del ambiente: la de atrás (en z = `wallZ`) y la del costado de un placard en L */
  walls: "none" | "back" | "l-left" | "l-right";
  wallZ: number;
  /** de dónde a dónde llega la pared de atrás */
  wallSpan: [number, number];
  wallHeight: number;
  /** el mueble ya trae alfombra: no se pone otra */
  hasRug: boolean;
  /** una mesa de comedor: lleva colgante arriba */
  dining?: boolean;
};

/** cuánto aire se deja entre el mueble (con lo suyo) y lo que se agrega */
export const CLEARANCE = 220;
/** lo que se agrega no se acerca más que esto a la punta de la pared */
const WALL_END = 250;

const box = (position: [number, number, number], size: [number, number, number]): Box => ({ min: position, max: [position[0] + size[0], position[1] + size[1], position[2] + size[2]] });

/** si dos cajas se cruzan (con un margen) */
export function overlaps(a: Box, b: Box, margin = 0): boolean {
  return [0, 1, 2].every((k) => a.min[k] < b.max[k] + margin && a.max[k] > b.min[k] - margin);
}

/**
 * Qué lleva cada ambiente y en qué orden. Lo que define el ambiente primero
 * (la alfombra, que es lo que más ocupa en el piso, y la planta), después lo
 * que lo termina (el cuadro, la luz).
 */
const RECIPES: Record<AmbientId, { kind: AmbientItemKind; priority: number }[]> = {
  dormitorio: [
    { kind: "alfombra", priority: 0 },
    { kind: "planta", priority: 1 },
    { kind: "cuadro", priority: 2 },
    { kind: "banqueta", priority: 3 },
  ],
  living: [
    { kind: "alfombra", priority: 0 },
    { kind: "planta", priority: 1 },
    { kind: "cuadro", priority: 2 },
    { kind: "lampara-pie", priority: 3 },
  ],
  comedor: [
    { kind: "alfombra", priority: 0 },
    { kind: "colgante", priority: 1 },
    { kind: "planta", priority: 2 },
    { kind: "cuadro", priority: 3 },
  ],
};

/** la medida de cada cosa (mm): la planta es la escaneada; lo demás, de catálogo de interiorismo */
export const ITEM_SIZE = {
  planta: [587, 1350, 634],
  "lampara-pie": [420, 1560, 420],
  banqueta: [1000, 440, 380],
  colgante: [432, 952, 432],
} as const satisfies Partial<Record<AmbientItemKind, readonly [number, number, number]>>;

/**
 * Arma el ambiente alrededor del mueble. Devuelve todo lo que entra, ordenado
 * por prioridad; el nivel de calidad recorta después.
 */
export function planAmbient(input: AmbientInput): AmbientItem[] {
  const { bounds, content, walls, wallZ, wallSpan, wallHeight } = input;
  const out: AmbientItem[] = [];
  // lo que no se toca: el mueble con lo suyo y un poco de aire alrededor
  const keep: Box = {
    min: [content.min[0] - CLEARANCE, 0, content.min[2]],
    max: [content.max[0] + CLEARANCE, content.max[1] + CLEARANCE, content.max[2] + CLEARANCE],
  };
  // los costados libres: la pared del costado de una L tapa el suyo
  const left: [number, number] = [wallSpan[0] + WALL_END, keep.min[0]];
  const right: [number, number] = [keep.max[0], wallSpan[1] - WALL_END];
  const sides: { side: "left" | "right"; span: [number, number] }[] = [];
  if (walls !== "l-left") sides.push({ side: "left", span: left });
  if (walls !== "l-right") sides.push({ side: "right", span: right });
  const width = bounds.max[0] - bounds.min[0];
  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  // el mueble contra la pared o en el medio del ambiente (una mesa, una ratona)
  const againstWall = bounds.min[2] - wallZ < 300;
  /** lo que ya se puso en el piso o en la pared, para no encimar */
  const taken: Box[] = [];
  const free = (b: Box) => !overlaps(b, keep) && taken.every((t) => !overlaps(b, t, 60));
  /** el primer lugar libre contra la pared para algo de este ancho, del lado pedido */
  const besideWall = (w: number, d: number, h: number, prefer: "left" | "right", gap: number): [number, number, number] | null => {
    const order = [...sides].sort((a, b) => (a.side === prefer ? -1 : b.side === prefer ? 1 : 0));
    for (const s of order) {
      const [a, b] = s.span;
      if (b - a < w + gap) continue;
      // pegado al mueble (con su aire), no a la punta de la pared: se lee como parte del ambiente
      const x = s.side === "left" ? b - gap - w : a + gap;
      const p: [number, number, number] = [x, 0, wallZ + 70];
      if (free(box(p, [w, h, d]))) return p;
      // si ya hay algo, un poco más allá
      const x2 = s.side === "left" ? x - w - 260 : x + w + 260;
      if (x2 >= a && x2 + w <= b) {
        const p2: [number, number, number] = [x2, 0, wallZ + 70];
        if (free(box(p2, [w, h, d]))) return p2;
      }
    }
    return null;
  };

  const add = (kind: AmbientItemKind, priority: number, position: [number, number, number], size: [number, number, number], mount: AmbientItem["mount"], variant = 0) => {
    const item: AmbientItem = { id: `amb:${kind}`, kind, priority, position, size, mount, variant };
    out.push(item);
    taken.push(box(position, size));
  };

  for (const { kind, priority } of RECIPES[input.ambient]) {
    if (kind === "alfombra") {
      if (input.hasRug) continue;
      if (input.ambient === "comedor") {
        // debajo de la mesa, con lugar para correr las sillas
        const m = input.dining ? 620 : 320;
        const w = Math.min(4000, width + 2 * m);
        const d = Math.min(3200, bounds.max[2] - bounds.min[2] + 2 * m);
        add(kind, priority, [cx - w / 2, 0, (bounds.min[2] + bounds.max[2]) / 2 - d / 2], [w, 9, d], "floor", 1);
      } else {
        // adelante del mueble, donde se pisa: nunca debajo de un placard ni de una cama
        const w = Math.round(Math.min(3000, Math.max(1600, width * 0.8)) / 10) * 10;
        const d = input.ambient === "dormitorio" ? 1400 : 1700;
        const z = content.max[2] + (input.ambient === "dormitorio" ? 260 : 420);
        add(kind, priority, [cx - w / 2, 0, z], [w, 9, d], "floor", input.ambient === "dormitorio" ? 0 : 2);
      }
      continue;
    }
    if (kind === "planta") {
      const [w, h, d] = ITEM_SIZE.planta;
      // del lado de la luz: las hojas a contraluz se ven mejor y la sombra cae hacia el mueble
      const p = besideWall(w, d, h, "left", 160);
      if (p) add(kind, priority, p, [w, h, d], "floor");
      continue;
    }
    if (kind === "lampara-pie" || kind === "banqueta") {
      const [w, h, d] = ITEM_SIZE[kind];
      const p = besideWall(w, d, h, "right", kind === "banqueta" ? 200 : 260);
      if (p) add(kind, priority, kind === "lampara-pie" ? [p[0], 0, wallZ + 160] : p, [w, h, d], "floor");
      continue;
    }
    if (kind === "colgante") {
      if (!input.dining) continue;
      const [w, h, d] = ITEM_SIZE.colgante;
      // 75 cm sobre la tapa, como se cuelga sobre una mesa
      const y = bounds.max[1] + 750;
      if (y + h > wallHeight - 60) continue;
      add(kind, priority, [cx - w / 2, y, (bounds.min[2] + bounds.max[2]) / 2 - d / 2], [w, h, d], "ceiling");
      continue;
    }
    if (kind === "cuadro") {
      // arriba del mueble si queda pared, o al costado a la altura de la vista
      const over = againstWall ? content.max[1] + 260 : 0;
      const eye = 1500;
      const landscape = width >= 1400;
      const w = landscape ? Math.min(1200, Math.max(800, Math.round((width * 0.45) / 10) * 10)) : 600;
      const h = landscape ? Math.round((w * 0.68) / 10) * 10 : 800;
      const y = Math.max(over, eye - h / 2);
      if (y + h <= wallHeight - 300 && (againstWall || content.max[1] < y)) {
        const p: [number, number, number] = [cx - w / 2, y, wallZ];
        add(kind, priority, p, [w, h, 30], "wall", Math.abs(Math.round(width / 10)) % 4);
        continue;
      }
      // al costado, sobre la pared libre: el de la banqueta o la lámpara si ya están
      for (const s of [...sides].reverse()) {
        const [a, b] = s.span;
        const cw = 560;
        const ch = 760;
        if (b - a < cw + 200) continue;
        const x = s.side === "left" ? b - 200 - cw : a + 200;
        const p: [number, number, number] = [x, eye - ch / 2 + 50, wallZ];
        const bx = box(p, [cw, ch, 30]);
        // al costado sí puede quedar encima de una banqueta, que es baja
        if (!overlaps(bx, keep) && taken.every((t) => !overlaps(bx, t, 60) || t.max[1] < p[1] - 150)) {
          out.push({ id: `amb:${kind}`, kind, priority, position: p, size: [cw, ch, 30], mount: "wall", variant: 3 });
          taken.push(bx);
          break;
        }
      }
    }
  }
  return out.sort((a, b) => a.priority - b.priority);
}

/**
 * Cuánto de lo planeado se muestra según la densidad del nivel de calidad
 * (`QUALITY[nivel].decorDensity`: 1, 0,7 o 0,4): lo de más prioridad primero.
 * (Como `decorBudget`, pero sin depender del kit: así se prueba solo.)
 */
export function ambientForDensity(items: AmbientItem[], density: number): AmbientItem[] {
  if (!items.length) return [];
  const keep = Math.max(1, Math.round(items.length * density));
  return [...items].sort((a, b) => a.priority - b.priority).slice(0, keep);
}

/**
 * Si un segmento (de la cámara a un punto del mueble) atraviesa una caja: lo
 * usa el 3D para esconder lo que quede delante del mueble al girar la cámara.
 * `from` y `to` en las mismas unidades que la caja.
 */
export function blocks(b: Box, from: readonly number[], to: readonly number[]): boolean {
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = to[k] - from[k];
    if (Math.abs(d) < 1e-9) {
      if (from[k] < b.min[k] || from[k] > b.max[k]) return false;
      continue;
    }
    let a = (b.min[k] - from[k]) / d;
    let c = (b.max[k] - from[k]) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
    if (t0 > t1) return false;
  }
  return true;
}
