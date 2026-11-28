"use client";

/**
 * Calentamiento antes de mostrar: con lo que se va a ver ya montado y sin
 * dejar que avance ningún cuadro (así una animación de entrada no arranca a
 * escondidas), compila todos los programas en paralelo, decodifica y sube las
 * texturas, y dibuja un cuadro fuera de la pantalla (sube las geometrías y
 * arma el mapa de sombras). Después devuelve los cuadros y avisa.
 *
 * `extra`: materiales que no están en la escena pero van a aparecer (otra
 * terminación, la luz prendida); se compilan también.
 */

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type * as THREE from "three";

import { compileMaterials, compileScene, materialsOf, renderOffscreen, texturesOf, uploadTextures } from "./precompile";

export type WarmupReport = { ms: number; materials: number; textures: number };

export function Warmup({ active, extra, onDone, offscreen = true }: { active: boolean; extra?: () => Iterable<THREE.Material>; onDone: (report: WarmupReport) => void; offscreen?: boolean }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  const setFrameloop = useThree((s) => s.setFrameloop);
  const invalidate = useThree((s) => s.invalidate);
  const done = useRef(false);
  const cb = useRef(onDone);
  cb.current = onDone;
  const more = useRef(extra);
  more.current = extra;

  // en el efecto de diseño: corre antes del próximo cuadro, con lo nuevo ya en la escena
  useLayoutEffect(() => {
    if (!active || done.current) return;
    done.current = true;
    const before = get().frameloop;
    setFrameloop("never");
    const t0 = performance.now();
    let alive = true;
    let finished = false;
    const release = () => {
      // lo pudo haber cambiado otro mientras tanto (el visor fuera de la pantalla): solo se devuelve si sigue en pausa
      if (get().frameloop === "never") setFrameloop(before);
      invalidate();
    };
    void (async () => {
      let mats = 0;
      let texs = 0;
      try {
        const extraMaterials = [...(more.current?.() ?? [])];
        await Promise.all([compileScene(gl, scene, camera, scene, { offscreen }), compileMaterials(gl, extraMaterials, camera, scene, { offscreen })]);
        const all = new Set([...materialsOf(scene), ...extraMaterials]);
        mats = all.size;
        texs = await uploadTextures(gl, [...all].flatMap(texturesOf));
        if (!alive) return;
        renderOffscreen(gl, scene, camera);
      } catch {
        // si algo del calentamiento falla, se muestra igual: se compila al dibujar, como siempre
      }
      if (!alive) return;
      finished = true;
      release();
      cb.current({ ms: Math.round(performance.now() - t0), materials: mats, textures: texs });
    })();
    return () => {
      alive = false;
      // desmontado a mitad de camino (o el doble montaje del modo estricto de React): se suelta y se vuelve a empezar
      if (!finished) {
        done.current = false;
        release();
      }
    };
  }, [active, gl, scene, camera, get, setFrameloop, invalidate, offscreen]);
  return null;
}
