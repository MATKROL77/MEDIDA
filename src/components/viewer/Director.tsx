"use client";

/**
 * El director del video de la configuración (ver lib/tour.ts). Mientras se
 * graba, el 3D deja de dibujar solo: el director pone la cámara y dibuja un
 * cuadro por vez, con el reloj de las animaciones avanzando 1/30 s por
 * cuadro. Así el video sale parejo aunque el equipo tarde en dibujar cada
 * cuadro, y las piezas crecen, se corren y se abren igual que cuando se
 * edita a mano: son los mismos resortes.
 */

import { advance, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import type { Assembly } from "@/lib/assembly";
import type { Shot } from "@/lib/tour";

import { useSceneAnim } from "./anim";
import { photosSettled } from "./photo";

export type RecorderHandle = {
  /** el lienzo del 3D, para leer cada cuadro recién dibujado */
  canvas: HTMLCanvasElement;
  fov: number;
  /** espera a que el lienzo tenga la medida pedida (px de pantalla) y congela el reloj */
  begin(css: { width: number; height: number }): Promise<void>;
  /** espera a que el 3D muestre ese armado: montado, con sus texturas y sus shaders */
  settle(assembly: Assembly): Promise<void>;
  /** dibuja el cuadro del segundo `t` del video, con la cámara en `shot` */
  frame(t: number, shot: Shot): void;
  /** todo vuelve a como estaba: la cámara, los controles y el dibujo continuo */
  end(): void;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const withCap = <T,>(p: Promise<T>, ms: number) => Promise.race([p, sleep(ms)]);

export function Director({ handle, assembly }: { handle: React.MutableRefObject<RecorderHandle | null>; assembly: Assembly }) {
  const get = useThree((s) => s.get);
  const anim = useSceneAnim();
  // el último armado que llegó a la escena (se actualiza al confirmarse el render)
  const shown = useRef(assembly);
  useLayoutEffect(() => {
    shown.current = assembly;
  }, [assembly]);

  useEffect(() => {
    const saved = { pos: new THREE.Vector3(), target: new THREE.Vector3(), clock: 0, real: 0 };
    let video = 0;
    let running = false;
    const state = () => get();
    const controls = () => state().controls as unknown as OrbitControlsImpl | null;
    handle.current = {
      get canvas() {
        return state().gl.domElement;
      },
      get fov() {
        return (state().camera as THREE.PerspectiveCamera).fov;
      },
      async begin(css) {
        const s = state();
        saved.pos.copy(s.camera.position);
        saved.target.copy(controls()?.target ?? new THREE.Vector3());
        // el lienzo toma la medida del video (lo pide quien monta la escena): se espera a que llegue
        for (let i = 0; i < 200; i++) {
          const size = state().size;
          if (Math.abs(size.width - css.width) < 1 && Math.abs(size.height - css.height) < 1) break;
          await sleep(16);
        }
        await sleep(50);
        s.setFrameloop("never");
        const c = controls();
        if (c) c.enabled = false;
        // el reloj de three se queda quieto: el paso de cada cuadro lo pone el video. (Con el
        // dibujo en "never", react-three-fiber toma el tiempo que se le pasa, pero antes le
        // pregunta al reloj cuánto pasó de verdad y lo sumaba)
        const clock = state().clock as THREE.Clock & { getDelta: () => number };
        clock.getDelta = () => 0;
        saved.clock = clock.elapsedTime;
        saved.real = performance.now();
        video = 0;
        running = true;
        // el reloj de las animaciones pasa a ser el del video
        anim.now = () => saved.real + video * 1000;
      },
      async settle(target) {
        for (let i = 0; i < 300 && shown.current !== target; i++) await sleep(16);
        // las piezas nuevas se montan y piden sus texturas en la vuelta siguiente
        await sleep(60);
        await withCap(photosSettled(), 6000);
        const s = state();
        await withCap(s.gl.compileAsync(s.scene, s.camera), 4000).catch(() => undefined);
        await sleep(30);
      },
      frame(t, shot) {
        if (!running) return;
        const s = state();
        video = t;
        s.camera.position.set(shot.position[0], shot.position[1], shot.position[2]);
        const c = controls();
        if (c) {
          c.target.set(shot.target[0], shot.target[1], shot.target[2]);
          c.update();
        }
        s.camera.lookAt(shot.target[0], shot.target[1], shot.target[2]);
        // algo se mueve en cada cuadro: las sombras y la sombra de apoyo se rehacen siempre
        anim.activeAt = anim.now();
        s.gl.shadowMap.needsUpdate = true;
        advance(saved.clock + t, true, s);
      },
      end() {
        if (!running) return;
        running = false;
        // el reloj sigue desde donde quedó el video: nunca para atrás (si no, lo recién armado
        // creería que todavía no le toca aparecer)
        const offset = Math.max(0, saved.real + video * 1000 - performance.now());
        anim.now = () => performance.now() + offset;
        const s = state();
        // vuelve el getDelta de siempre (el del prototipo) y el reloj cuenta desde ahora
        delete (s.clock as unknown as Record<string, unknown>).getDelta;
        s.clock.oldTime = performance.now();
        const c = controls();
        s.camera.position.copy(saved.pos);
        if (c) {
          c.target.copy(saved.target);
          c.enabled = true;
          c.update();
        }
        s.setFrameloop("always");
      },
    };
    return () => {
      handle.current?.end();
      handle.current = null;
    };
  }, [get, anim, handle]);
  return null;
}
