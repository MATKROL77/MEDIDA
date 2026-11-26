"use client";

/**
 * La compuerta de compilación: nada se dibuja con un shader que no terminó de
 * compilar.
 *
 * Cuando aparece algo nuevo en la escena (la decoración, una tira de luz, un
 * modelo que terminó de bajar) o cambia el material de algo (otra
 * terminación), three.js compila el programa en el mismo cuadro en que lo
 * dibuja y ese cuadro tarda lo que tarde la compilación. Acá, justo antes de
 * dibujar, se mira qué cambió:
 * - si su programa ya está (la terminación ya se usó o se precompiló), pasa;
 * - si no, se manda a compilar en paralelo (KHR_parallel_shader_compile) y,
 *   mientras tanto, lo nuevo no se dibuja y lo que cambió de material se sigue
 *   dibujando con el anterior. Cuando el programa está, entra.
 *
 * Es una demora de uno o pocos cuadros en lugar de un cuadro trabado. Si la
 * placa no permite compilar en paralelo, no hay cómo saber si terminó: la
 * compuerta deja pasar todo y se compila como siempre.
 */

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import * as THREE from "three";

type Program = { isReady: () => boolean };
type Renderable = THREE.Object3D & { material: THREE.Material | THREE.Material[]; isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
type Watch = {
  /** el material que se está dibujando */
  shown: THREE.Material | THREE.Material[] | null;
  /** el que se pidió y todavía no está listo */
  pending: THREE.Material | THREE.Material[] | null;
  /** la máscara de capas original mientras está escondido */
  layers: number | null;
};

export type GateStats = { held: number; hidden: number; compiles: number; passed: number };

/** lo que hace la compuerta, para la medición (`window.__…Bench`) */
export const gateStats: GateStats = { held: 0, hidden: 0, compiles: 0, passed: 0 };

export function CompileGate({ enabled = true }: { enabled?: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (!enabled) return;
    const parallel = gl.extensions.has("KHR_parallel_shader_compile");
    const watched = new WeakMap<THREE.Object3D, Watch>();
    const waiting = new Set<THREE.Object3D>();
    const props = (gl as unknown as { properties: { get: (m: THREE.Material) => { currentProgram?: Program } } }).properties;

    const programOf = (m: THREE.Material) => props.get(m).currentProgram;
    const ready = (m: THREE.Material | THREE.Material[] | null): boolean => {
      if (!m) return true;
      for (const x of Array.isArray(m) ? m : [m]) {
        const p = programOf(x);
        if (!p || !p.isReady()) return false;
      }
      return true;
    };
    // uno ya usado y no liberado: tiene programa, aunque se esté terminando de compilar otro
    const usable = (m: THREE.Material | THREE.Material[] | null) => !!m && ready(m);

    const hide = (o: THREE.Object3D, w: Watch) => {
      if (w.layers === null) {
        w.layers = o.layers.mask;
        o.layers.mask = 0;
      }
    };
    const unhide = (o: THREE.Object3D, w: Watch) => {
      if (w.layers !== null) {
        o.layers.mask = w.layers;
        w.layers = null;
      }
    };

    let frame = -1;
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) {
      prev.apply(this, args);
      const [renderer, , camera] = args;
      // una sola revisión por cuadro aunque la escena se dibuje varias veces
      const now = gl.info.render.frame;
      if (now === frame) return;
      frame = now;

      // lo que estaba esperando: entra si ya está
      for (const o of waiting) {
        const w = watched.get(o)!;
        const r = o as Renderable;
        if (!o.parent) {
          waiting.delete(o);
          continue;
        }
        // alguien le puso otro material mientras esperaba (el que anima, cuadro a cuadro): ese es el pedido
        if (r.material !== w.shown && r.material !== w.pending) w.pending = r.material;
        if (ready(w.pending)) {
          r.material = w.pending!;
          w.shown = w.pending;
          w.pending = null;
          unhide(o, w);
          waiting.delete(o);
          invalidate();
        } else if (w.layers === null && usable(w.shown)) {
          // sigue con el anterior
          r.material = w.shown!;
        } else hide(o, w);
      }

      // lo nuevo y lo que cambió de material
      const fresh: [THREE.Object3D, Watch][] = [];
      scene.traverse((o) => {
        const r = o as Renderable;
        if (!(r.isMesh || r.isPoints || r.isLine || r.isSprite) || !r.material || waiting.has(o)) return;
        const w = watched.get(o);
        if (w && w.shown === r.material) return;
        if (ready(r.material)) {
          if (w) w.shown = r.material;
          else watched.set(o, { shown: r.material, pending: null, layers: null });
          gateStats.passed++;
          return;
        }
        const next = w ?? { shown: null, pending: null, layers: null };
        next.pending = r.material;
        watched.set(o, next);
        fresh.push([o, next]);
      });
      if (!fresh.length) return;
      if (!parallel) {
        // sin compilación en paralelo no hay forma de esperar sin trabar: pasa como siempre
        for (const [, w] of fresh) {
          w.shown = w.pending;
          w.pending = null;
        }
        return;
      }
      // a compilar (dentro del mismo dibujo: con el destino, la luz y el ambiente de verdad)
      // cada objeto con su material pedido (el programa depende también del objeto: instancias,
      // colores por vértice). Pocos, uno por uno; muchos (la decoración entera), la escena de una vez
      if (fresh.length <= 8) for (const [o] of fresh) renderer.compile(o, camera, scene);
      else renderer.compile(scene, camera);
      gateStats.compiles++;
      for (const [o, w] of fresh) {
        const r = o as Renderable;
        if (ready(w.pending)) {
          w.shown = w.pending;
          w.pending = null;
          gateStats.passed++;
          continue;
        }
        waiting.add(o);
        if (usable(w.shown)) {
          r.material = w.shown!;
          gateStats.held++;
        } else {
          hide(o, w);
          gateStats.hidden++;
        }
      }
      // mientras haya algo esperando, se sigue mirando aunque la escena esté quieta
      invalidate();
    };
    // mientras algo espera, la escena sigue pidiendo cuadros (también con el render a pedido)
    const timer = setInterval(() => {
      if (waiting.size) invalidate();
    }, 50);
    return () => {
      clearInterval(timer);
      scene.onBeforeRender = prev;
      for (const o of waiting) {
        const w = watched.get(o)!;
        unhide(o, w);
        if (w.pending) (o as Renderable).material = w.pending;
      }
      waiting.clear();
    };
  }, [enabled, gl, scene, invalidate]);
  return null;
}
