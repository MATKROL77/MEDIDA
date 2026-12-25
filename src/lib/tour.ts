/**
 * El video de la configuración: qué se muestra, en qué orden y dónde mira la
 * cámara. Todo lo de acá es puro (sin navegador): el visor lo recorre cuadro a
 * cuadro y las pruebas lo verifican sin 3D.
 *
 * El video arranca en el modelo base (lo que el configurador muestra al
 * abrirse) y va sumando, de a una, las cosas que se cambiaron, en el orden en
 * que se arma el mueble de verdad: primero el cuerpo y sus medidas, después lo
 * de adentro, la luz, las puertas que lo tapan, los frentes y las manijas. Lo
 * que después queda tapado se muestra antes de taparlo.
 *
 * Cada paso es una configuración entera (la anterior más ese cambio): el 3D
 * pasa de una a la otra con los mismos resortes que cuando se edita a mano, y
 * lo que se ve sale de `buildAssembly`, como siempre.
 */

import type { Assembly, Part, Vec3 } from "./assembly.ts";

/** caja en mm, en coordenadas del mueble ya centrado (como lo dibuja el visor) */
export type Box = { min: Vec3; max: Vec3 };

/** desde dónde se mira un paso; "auto" la elige según dónde está lo que cambió */
export type TourView = "auto" | "three" | "front" | "left" | "right" | "top";

export type TourStep<C> = {
  /** clave estable, para las pruebas y para no repetir pasos */
  id: string;
  /** el rótulo del video: "Más ancho", "Cajones en el módulo 2" */
  title: string;
  /** la línea de abajo: "De 2,40 m a 3,00 m" */
  detail?: string;
  /** la configuración entera después de este paso (la anterior más este cambio) */
  config: C;
  /** con las puertas abiertas, para ver lo de adentro */
  open?: boolean;
  /** con las luces LED prendidas */
  lights?: boolean;
  view?: TourView;
  /** dónde mirar, si no alcanza con lo que cambió entre una configuración y la otra */
  focus?: Box;
  /** mirar el mueble entero aunque el cambio sea chico (un color, un material) */
  whole?: boolean;
};

export type TourPlan<C> = {
  /** lo que se ve al arrancar: el modelo base */
  base: C;
  intro: { title: string; detail?: string };
  steps: TourStep<C>[];
  /** el cierre: el mueble terminado y un resumen de lo elegido */
  outro: { title: string; lines: string[] };
};

/* ---------------------------------------------------------------- textos */

/** 2400 → "2,40 m"; 450 → "45 cm" */
export function meters(mm: number): string {
  if (Math.abs(mm) < 1000) return `${Math.round(mm / 10)} cm`;
  return `${(mm / 1000).toFixed(2).replace(".", ",")} m`;
}

/** "De 2,40 m a 3,00 m" */
export function fromTo(a: number, b: number): string {
  return `De ${meters(a)} a ${meters(b)}`;
}

/* ------------------------------------------------- dónde está cada pieza */

const MM_EPS = 0.5;

/** la caja de una pieza en el mundo del mueble (mm), con el giro y el corrimiento de su tramo */
export function partBox(assembly: Assembly, run: number, part: Part): Box {
  const r = assembly.runs.find((x) => x.index === run);
  const [px, py, pz] = part.position;
  const [sx, sy, sz] = part.size;
  if (!r) return { min: [px, py, pz], max: [px + sx, py + sy, pz + sz] };
  const c = Math.cos(r.rotationY);
  const s = Math.sin(r.rotationY);
  const min: Vec3 = [Infinity, py + r.offset[1], Infinity];
  const max: Vec3 = [-Infinity, py + sy + r.offset[1], -Infinity];
  for (const x of [px, px + sx]) {
    for (const z of [pz, pz + sz]) {
      // giro sobre el eje vertical, como el de three: x' = x cos + z sen; z' = −x sen + z cos
      const wx = x * c + z * s + r.offset[0];
      const wz = -x * s + z * c + r.offset[2];
      min[0] = Math.min(min[0], wx);
      max[0] = Math.max(max[0], wx);
      min[2] = Math.min(min[2], wz);
      max[2] = Math.max(max[2], wz);
    }
  }
  return { min, max };
}

/** el visor centra el mueble en x y en z: lo mismo acá, para que las cajas coincidan con lo dibujado */
export function centerOf(assembly: Assembly): [number, number] {
  const { min, max } = assembly.bounds;
  return [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
}

export function union(a: Box | null, b: Box | null): Box | null {
  if (!a) return b;
  if (!b) return a;
  return {
    min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
    max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
  };
}

const sameVec = (a: Vec3, b: Vec3) => Math.abs(a[0] - b[0]) < MM_EPS && Math.abs(a[1] - b[1]) < MM_EPS && Math.abs(a[2] - b[2]) < MM_EPS;

/** la decoración (ropa, libros, la tele) acompaña: no es lo que se muestra */
const isDecor = (p: Part) => !!p.decor || !!p.model || p.geometry === "garment" || p.geometry === "model";

/**
 * Qué cambió entre dos armados: la caja que encierra las piezas nuevas, las
 * que se fueron y las que cambiaron de lugar, de medida o de material, ya
 * centrada como la dibuja el visor (con el centro del armado nuevo).
 * null = no cambió nada que se vea.
 */
export function changedBox(prev: Assembly, next: Assembly): Box | null {
  const [ncx, ncz] = centerOf(next);
  const [pcx, pcz] = centerOf(prev);
  const shift = (b: Box, cx: number, cz: number): Box => ({ min: [b.min[0] - cx, b.min[1], b.min[2] - cz], max: [b.max[0] - cx, b.max[1], b.max[2] - cz] });
  const index = new Map<string, { part: Part; run: number }>();
  for (const { part, run } of visibleParts(prev)) index.set(part.id, { part, run });
  let box: Box | null = null;
  const seen = new Set<string>();
  for (const { part: p, run } of visibleParts(next)) {
    seen.add(p.id);
    const before = index.get(p.id);
    const nb = shift(partBox(next, run, p), ncx, ncz);
    if (!before) {
      box = union(box, nb);
      continue;
    }
    const pb = shift(partBox(prev, before.run, before.part), pcx, pcz);
    if (!sameVec(pb.min, nb.min) || !sameVec(pb.max, nb.max) || before.part.material !== p.material || before.part.kind !== p.kind || before.part.geometry !== p.geometry) {
      box = union(box, nb);
    }
  }
  for (const [id, { part, run }] of index) {
    if (seen.has(id)) continue;
    // lo que se fue: donde estaba, con el centro nuevo (el mueble se recentra)
    box = union(box, shift(partBox(prev, run, part), ncx, ncz));
  }
  return box;
}

/** las piezas que se ven, con sus detalles (tiradores, ranuras, marcos) ya en el lugar de la pieza que los lleva */
function visibleParts(a: Assembly): { part: Part; run: number }[] {
  const out: { part: Part; run: number }[] = [];
  for (const r of a.runs) {
    for (const p of r.parts) {
      if (isDecor(p)) continue;
      out.push({ part: p, run: r.index });
      for (const d of p.details ?? []) {
        const position: Vec3 = [p.position[0] + d.position[0], p.position[1] + d.position[1], p.position[2] + d.position[2]];
        out.push({ part: { ...d, position }, run: r.index });
      }
    }
  }
  return out;
}

/** el mueble entero, centrado */
export function wholeBox(assembly: Assembly): Box {
  const [cx, cz] = centerOf(assembly);
  const { min, max } = assembly.bounds;
  return { min: [min[0] - cx, min[1], min[2] - cz], max: [max[0] - cx, max[1], max[2] - cz] };
}

/* ------------------------------------------------------------- la cámara */

export type Shot = {
  /** posición y punto al que mira, en metros, en el mundo del visor */
  position: Vec3;
  target: Vec3;
};

/** direcciones de cámara: de 3/4 por la derecha, de frente, de costado o desde arriba */
const DIRS: Record<Exclude<TourView, "auto">, Vec3> = {
  three: [0.62, 0.34, 1],
  front: [0, 0.16, 1],
  left: [-0.75, 0.3, 1],
  right: [0.75, 0.3, 1],
  top: [0.25, 1.1, 0.9],
};

/**
 * Dónde se pone la cámara para mostrar una caja (mm). Se mira desde adelante
 * y un poco de costado, del lado en que está lo que cambió; lo chico se ve de
 * cerca pero nunca tan cerca que se pierda dónde está en el mueble.
 */
export function shotFor(box: Box, whole: Box, o: { fov: number; aspect: number; view?: TourView; minSize?: number }): Shot {
  const MM = 0.001;
  const minSize = o.minSize ?? 700;
  const size: Vec3 = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]];
  const center: Vec3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
  const wSize: Vec3 = [whole.max[0] - whole.min[0], whole.max[1] - whole.min[1], whole.max[2] - whole.min[2]];
  // lo que se muestra, agrandado hasta un mínimo: de un tirador se ve también el frente que lo lleva
  const dims = size.map((s) => Math.max(s, minSize)) as Vec3;
  let view = o.view ?? "auto";
  if (view === "auto") {
    // del lado en que está lo que cambió; si está en el medio, de 3/4 por la derecha
    const rel = wSize[0] > 1 ? center[0] / (wSize[0] / 2) : 0;
    view = rel < -0.45 ? "left" : rel > 0.45 ? "right" : "three";
    // lo de abajo (un zócalo, unas patas) se mira un poco más bajo; eso lo resuelve la caja misma
  }
  const [dx, dy, dz] = DIRS[view];
  const len = Math.hypot(dx, dy, dz);
  const fov = (o.fov * Math.PI) / 180;
  const vfit = (0.5 * Math.hypot(dims[1], 0.35 * dims[2])) / Math.tan(fov / 2);
  const hfov = 2 * Math.atan(Math.tan(fov / 2) * o.aspect);
  const across = (Math.abs(dx) * dims[2] + Math.abs(dz) * dims[0]) / Math.hypot(dx, dz);
  const hfit = (0.5 * across) / Math.tan(hfov / 2);
  // margen alrededor y la mitad de la profundidad (la cámara mira al centro, lo de adelante está más cerca)
  const distance = (Math.max(vfit, hfit) * 1.32 + 0.5 * dims[2]) * MM;
  const target: Vec3 = [center[0] * MM, center[1] * MM, center[2] * MM];
  const position: Vec3 = [target[0] + (dx / len) * distance, Math.max(0.25, target[1] + (dy / len) * distance), target[2] + (dz / len) * distance];
  return { position, target };
}

/** de un encuadre al otro, con arranque y llegada suaves (t de 0 a 1) */
export function blendShot(a: Shot, b: Shot, t: number): Shot {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const mix = (x: Vec3, y: Vec3): Vec3 => [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
  return { position: mix(a.position, b.position), target: mix(a.target, b.target) };
}

/** gira un encuadre alrededor de su punto de mira (radianes): el vaivén lento mientras se espera */
export function orbitShot(s: Shot, angle: number): Shot {
  const [tx, , tz] = s.target;
  const x = s.position[0] - tx;
  const z = s.position[2] - tz;
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  return { position: [tx + x * c + z * sn, s.position[1], tz - x * sn + z * c], target: s.target };
}

/* ------------------------------------------------------------ el guion */

/** cuánto dura cada parte (segundos) */
export const TIMING = {
  fps: 30,
  intro: 2.6,
  /** la cámara va hasta lo que va a cambiar */
  travel: 1.1,
  /** el cambio: los resortes del 3D lo llevan en poco más de un segundo */
  change: 1.9,
  /** se queda mirando el resultado */
  hold: 0.9,
  outro: 4.2,
} as const;

/** el guion completo, en segundos: dónde empieza cada paso */
export type Segment<C> =
  | { kind: "intro"; start: number; end: number }
  | { kind: "step"; start: number; end: number; step: TourStep<C>; index: number }
  | { kind: "outro"; start: number; end: number };

/**
 * Arma los tramos del video. Con muchos pasos se acorta cada uno, para que el
 * video no pase de lo que alguien mira entero en un celular (unos 45 s).
 */
export function segmentsOf<C>(plan: TourPlan<C>, maxSeconds = 45): Segment<C>[] {
  const per = TIMING.travel + TIMING.change + TIMING.hold;
  const fixed = TIMING.intro + TIMING.outro;
  const n = plan.steps.length;
  const scale = n > 0 ? Math.min(1, Math.max(0.6, (maxSeconds - fixed) / (n * per))) : 1;
  const out: Segment<C>[] = [];
  let t = 0;
  out.push({ kind: "intro", start: t, end: (t += TIMING.intro) });
  plan.steps.forEach((step, index) => {
    const len = per * scale;
    out.push({ kind: "step", start: t, end: (t += len), step, index });
  });
  out.push({ kind: "outro", start: t, end: (t += TIMING.outro) });
  return out;
}

/** dentro de un paso: cuándo llega la cámara y cuándo se aplica el cambio (fracciones del paso) */
export function stepPhases(): { arrive: number; apply: number } {
  const per = TIMING.travel + TIMING.change + TIMING.hold;
  return { arrive: TIMING.travel / per, apply: TIMING.travel / per };
}
