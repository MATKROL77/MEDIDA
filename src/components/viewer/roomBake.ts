"use client";

/**
 * La luz horneada del ambiente: la oclusión de las paredes y del piso (el
 * rincón donde se juntan, el halo detrás del mueble, la sombra de contacto de
 * lo que agrega el ambiente) se calcula en el procesador cuando el mueble
 * deja de cambiar, de a pedazos de pocos milisegundos, y se pone como
 * `aoMap` de cada superficie. El shader ya viene con un mapa blanco, así que
 * cambiarlo no recompila nada.
 *
 * El piso del mueble (lo que está debajo y alrededor de lo que apoya) lo
 * oscurece `Grounding`: acá el piso solo cuenta las paredes y lo agregado.
 */

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { bakeSteps, resolution, toBytes, type AABB, type AmbientItem, type BakeSurface, type Box } from "@umbral/render-kit-interiors";

import { useSceneAnim } from "./anim";

const MM = 0.001;
const H = 2.9;
const THICK = 0.11;
/** cuánto espera a que el mueble deje de cambiar antes de hornear (ms) */
const SETTLE = 350;
/** cuánto puede tardar cada pedazo de horneado (ms): muy por debajo de un cuadro */
const SLICE = 4;

type Mats = { wall: THREE.MeshStandardMaterial; wallLeft: THREE.MeshStandardMaterial; wallRight: THREE.MeshStandardMaterial; floor: THREE.MeshStandardMaterial; floorNext: THREE.MeshStandardMaterial };

const meters = (b: Box): AABB => ({ min: [b.min[0] * MM, b.min[1] * MM, b.min[2] * MM], max: [b.max[0] * MM, b.max[1] * MM, b.max[2] * MM] });

/** lo que tapa de cada cosa agregada: de la planta, la maceta; de la lámpara, el pie y la pantalla */
function itemOccluders(it: AmbientItem): AABB[] {
  const [x, , z] = it.position.map((v) => v * MM);
  const [w, h, d] = it.size.map((v) => v * MM);
  const cx = x + w / 2;
  const cz = z + d / 2;
  const at = (bw: number, y0: number, y1: number, bd = bw): AABB => ({ min: [cx - bw / 2, y0, cz - bd / 2], max: [cx + bw / 2, y1, cz + bd / 2] });
  switch (it.kind) {
    case "planta":
      return [at(w * 0.45, 0, h * 0.3, d * 0.45), at(w * 0.8, h * 0.4, h * 0.85, d * 0.8)];
    case "lampara-pie":
      return [at(0.3, 0, 0.025), at(0.4, h - 0.32, h)];
    case "banqueta":
      return [at(w, h - 0.13, h, d)];
    // el cuadro (3 cm contra la pared) y el colgante (lejos de todo) no oscurecen: la sombra
    // del cuadro la da la luz principal
    default:
      return [];
  }
}

let blank: THREE.DataTexture | null = null;
/** el mapa de oclusión de partida: blanco (no oscurece nada), compartido */
export function blankAO(): THREE.DataTexture {
  if (!blank) {
    blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.needsUpdate = true;
  }
  return blank;
}

const tex = (map: Float32Array, nu: number, nv: number) => {
  const t = new THREE.DataTexture(toBytes(map), nu, nv);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
};

/**
 * Hornea la oclusión de las paredes y del piso de la habitación. `target`: l,
 * r, fondo y frente (mm) de la habitación, como los arma `Room`. Devuelve
 * `place`, que corre el mapa del piso cuando el piso se corre bajo el mueble.
 */
export function useRoomBake({ mats, target, key, walls, content, items, ready, floorSize }: { mats: Mats; target: number[]; key: string; walls: string; content: { furniture: Box[]; decor: Box[] }; items: AmbientItem[]; ready: boolean; floorSize: number }) {
  const anim = useSceneAnim();
  const invalidate = useThree((s) => s.invalidate);
  const floorRegion = useRef({ x0: 0, z1: 0, w: 1, d: 1 });
  const made = useRef<THREE.Texture[]>([]);
  const latest = useRef({ target, walls, content, items });
  latest.current = { target, walls, content, items };
  // lo que cambia el horneado: la habitación, el mueble y lo agregado (redondeado a 2 cm)
  const signature = useMemo(() => {
    const r = (v: number) => Math.round(v / 20);
    const boxes = [...content.furniture, ...content.decor].map((b) => [...b.min, ...b.max].map(r).join(",")).join(";");
    return `${key}|${walls}|${boxes}|${items.map((i) => `${i.kind}:${i.position.map(r)}`).join(";")}`;
  }, [key, walls, content, items]);

  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const start = () => {
      const { target, walls, content, items } = latest.current;
      const [l, r, zb, zf] = target.map((v) => v * MM);
      const left = walls === "l-left";
      const right = walls === "l-right";
      const added = items.flatMap(itemOccluders);
      const room: AABB[] = [
        { min: [-60, -1, -60], max: [60, 0, 60] },
        { min: [-60, H, -60], max: [60, H + 1, 60] },
        { min: [l - 0.2, 0, zb - THICK], max: [r + 0.2, H, zb] },
        ...(left ? [{ min: [l - THICK, 0, zb], max: [l, H, zf] } as AABB] : []),
        ...(right ? [{ min: [r, 0, zb], max: [r + THICK, H, zf] } as AABB] : []),
      ];
      // en las paredes cuenta todo; las cajas del mueble, apenas despegadas de la pared (si no, el
      // fondo del placard tapa del todo los texels de su borde y queda una línea negra)
      const furniture = [...content.furniture, ...content.decor.filter((b) => (b.max[1] - b.min[1]) * (b.max[0] - b.min[0]) > 0.04e6)].map(meters);
      const forWalls = [...room, ...furniture, ...added];
      const forFloor = [...room, ...added];
      // el piso, de punta a punta de la pared y hasta 4 m hacia adelante (o hasta el frente de una L)
      const x0 = l - 0.6;
      const x1 = r + 0.6;
      const z1 = Math.max(zf, zb + 4);
      floorRegion.current = { x0, z1, w: x1 - x0, d: z1 - zb };
      const jobs: { surface: BakeSurface; occ: AABB[]; apply: (t: THREE.Texture) => void }[] = [];
      const wallRes = (len: number) => resolution(len, H, 10, 128);
      jobs.push({
        surface: { origin: [l, 0, zb], u: [r - l, 0, 0], v: [0, H, 0], normal: [0, 0, 1], res: wallRes(r - l) },
        occ: forWalls,
        apply: (t) => {
          // la pared de atrás de una L es más larga (llega al fondo de la del costado): se corrige
          const span = r - l;
          t.repeat.set((span + (left || right ? THICK : 0)) / span, 1);
          t.offset.set(left ? -THICK / span : 0, 0);
          mats.wall.aoMap = t;
        },
      });
      if (left) jobs.push({ surface: { origin: [l, 0, zf], u: [0, 0, zb - zf], v: [0, H, 0], normal: [1, 0, 0], res: wallRes(zf - zb) }, occ: forWalls, apply: (t) => (mats.wallLeft.aoMap = t) });
      if (right) jobs.push({ surface: { origin: [r, 0, zb], u: [0, 0, zf - zb], v: [0, H, 0], normal: [-1, 0, 0], res: wallRes(zf - zb) }, occ: forWalls, apply: (t) => (mats.wallRight.aoMap = t) });
      jobs.push({
        surface: { origin: [x0, 0, z1], u: [x1 - x0, 0, 0], v: [0, 0, zb - z1], normal: [0, 1, 0], res: resolution(x1 - x0, z1 - zb, 8, 128) },
        occ: forFloor,
        apply: (t) => {
          mats.floor.aoMap = t;
          mats.floorNext.aoMap = t;
        },
      });
      const done: { t: THREE.Texture; apply: (t: THREE.Texture) => void }[] = [];
      let j = 0;
      let gen = bakeSteps(jobs[0].surface, jobs[0].occ);
      const t0 = performance.now();
      const step = () => {
        if (cancelled) return;
        const until = performance.now() + SLICE;
        while (performance.now() < until) {
          const res = gen.next();
          if (!res.done) continue;
          const [nu, nv] = jobs[j].surface.res;
          done.push({ t: tex(res.value, nu, nv), apply: jobs[j].apply });
          j++;
          if (j >= jobs.length) {
            // todo junto, en el mismo cuadro: no se ve una pared horneada y la otra no
            const old = made.current;
            made.current = done.map((x) => x.t);
            for (const x of done) x.apply(x.t);
            for (const t of old) t.dispose();
            const w = window as unknown as { __medidaBench?: Record<string, unknown> };
            w.__medidaBench = { ...(w.__medidaBench ?? {}), bake: { ms: Math.round(performance.now() - t0), texels: jobs.reduce((a, x) => a + x.surface.res[0] * x.surface.res[1], 0), surfaces: jobs.length } };
            anim.activeAt = performance.now();
            invalidate();
            return;
          }
          gen = bakeSteps(jobs[j].surface, jobs[j].occ);
        }
        timer = setTimeout(step, 0);
      };
      step();
    };
    timer = setTimeout(start, SETTLE);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // la firma resume todo lo que cambia el resultado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, ready, mats]);

  // sin paredes no hay oclusión que hornear: vuelve al mapa blanco
  useEffect(() => {
    if (ready) return;
    for (const m of [mats.wall, mats.wallLeft, mats.wallRight, mats.floor, mats.floorNext]) m.aoMap = blankAO();
    for (const t of made.current) t.dispose();
    made.current = [];
  }, [ready, mats]);

  useEffect(
    () => () => {
      for (const t of made.current) t.dispose();
    },
    [],
  );

  return {
    /** corre el mapa del piso para que quede fijo en la habitación aunque el piso se mueva */
    place(ground: THREE.Vector3) {
      const t = mats.floor.aoMap;
      if (!t || t === blank) return;
      const f = floorRegion.current;
      t.repeat.set(floorSize / f.w, floorSize / f.d);
      t.offset.set((ground.x - f.x0 - floorSize / 2) / f.w, (f.z1 - ground.z - floorSize / 2) / f.d);
    },
  };
}
