"use client";

/**
 * Render a pedido. Con todo quieto el 3D deja de dibujar: un cuadro con
 * sombras suaves, oclusión y resplandor cuesta lo mismo aunque nada cambie, y
 * redibujarlo 60 veces por segundo calienta la compu y traba el teléfono.
 *
 * Se despierta (cuadros sin parar) con: un toque o un arrastre sobre el
 * lienzo, la rueda, el teclado, volver a la pestaña, un cambio de la cámara,
 * cualquier cambio de lo que se muestra (cada vez que el componente que lo
 * monta se vuelve a dibujar) y lo que termina de bajar (texturas, modelos).
 * Se vuelve a dormir (`frameloop="demand"`: solo se dibuja con `invalidate()`)
 * cuando pasó un rato sin nada: `activeAt()` dice cuándo se movió algo por
 * última vez (una puerta, una pieza, la cámara volando).
 *
 * Antes de dormirse pide el cuadro final a toda nitidez (`onStill(true)`):
 * mientras algo se mueve se dibuja con la resolución que el equipo aguanta
 * fluido, y quieto queda con la mejor que la pantalla muestra.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";

import { setQuiet } from "./stillness";

type Controls = THREE.EventDispatcher<{ change: object }> | null;

export function Sleeper({
  keepAwake,
  still,
  onStill,
  activeAt,
  sleepAfterMs = 2200,
  sharpMs = 450,
}: {
  /** mientras es true no se duerme (un video cuadro a cuadro, el trazado de rayos) */
  keepAwake: boolean;
  /** si ya se pidió el cuadro nítido (lo lleva el que monta, para la resolución del lienzo) */
  still: boolean;
  onStill: (still: boolean) => void;
  /** la última vez que algo se movió (performance.now()) */
  activeAt: () => number;
  sleepAfterMs?: number;
  /** cuánto tiempo (y al menos 4 cuadros) se dibuja nítido antes de dormirse */
  sharpMs?: number;
}) {
  const setFrameloop = useThree((s) => s.setFrameloop);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const element = gl.domElement;
  const controls = useThree((s) => s.controls) as Controls;
  const state = useRef({ last: performance.now(), asleep: false, sharpAt: 0, sharpFrames: 0, still, seen: 0, quiet: 0 });
  const wake = useRef(() => {});
  wake.current = () => {
    state.current.last = performance.now();
    // lo que refina la imagen quieta corta acá (ver stillness.ts)
    setQuiet(gl, false);
    if (state.current.sharpAt) {
      state.current.sharpAt = 0;
      onStill(false);
    }
    // "never" lo pone quien precompila o el que pausa el visor: eso no se toca
    if (state.current.asleep && get().frameloop === "demand") {
      state.current.asleep = false;
      setFrameloop("always");
    }
    invalidate();
  };
  // cada vez que cambia algo de la escena (una opción, abrir, rayos X…)
  useEffect(() => {
    // pasar al cuadro nítido (o volver) también redibuja este componente: eso no es un cambio
    if (state.current.still !== still) state.current.still = still;
    else wake.current();
  });
  // el tamaño del visor: la cámara vuela a su nuevo encuadre
  const size = useThree((s) => s.size);
  useEffect(() => wake.current(), [size.width, size.height]);
  useEffect(() => {
    // mover el mouse por encima sin apretar no cambia nada: no despierta
    const on = (e?: Event) => {
      if (e?.type === "pointermove" && !(e as PointerEvent).buttons) return;
      wake.current();
    };
    // los toques llegan al contenedor del lienzo (ahí escuchan la cámara y la selección)
    const host = element.parentElement?.parentElement ?? element;
    const opts = { passive: true } as const;
    const types = ["pointerdown", "pointermove", "wheel", "touchstart"] as const;
    for (const type of types) host.addEventListener(type, on, opts);
    window.addEventListener("scroll", on, opts);
    window.addEventListener("keydown", on);
    // volver a la pestaña o a la ventana: el navegador pudo haber dejado el lienzo a medio dibujar
    const back = () => on();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("pageshow", back);
    const onControls = () => wake.current();
    controls?.addEventListener("change", onControls);
    // lo que termina de bajar (texturas, la foto del estudio, la decoración) también despierta
    const manager = THREE.DefaultLoadingManager;
    const prevLoad = manager.onLoad;
    const prevProgress = manager.onProgress;
    manager.onLoad = () => {
      prevLoad?.();
      on();
    };
    manager.onProgress = (...a) => {
      prevProgress?.(...a);
      on();
    };
    return () => {
      for (const type of types) host.removeEventListener(type, on);
      window.removeEventListener("scroll", on);
      window.removeEventListener("keydown", on);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("pageshow", back);
      controls?.removeEventListener("change", onControls);
      manager.onLoad = prevLoad;
      manager.onProgress = prevProgress;
    };
  }, [element, controls]);
  useEffect(() => {
    if (keepAwake) wake.current();
  }, [keepAwake]);
  useFrame(() => {
    const st = state.current;
    // el lienzo puede volver a "always" desde afuera: se lee el real
    if (get().frameloop !== "always") return;
    st.asleep = false;
    const now = performance.now();
    // además del tiempo, tienen que haber pasado unos cuadros quietos: en un equipo lento
    // dos segundos pueden ser dos cuadros, y las sombras todavía se están acomodando
    const active = activeAt();
    if (active !== st.seen) {
      st.seen = active;
      st.quiet = 0;
    } else st.quiet++;
    if (keepAwake || st.quiet < 8 || now - Math.max(st.last, active) < sleepAfterMs) return;
    if (!st.sharpAt) {
      st.sharpAt = now;
      st.sharpFrames = 0;
      onStill(true);
      return;
    }
    // el cuadro nítido tiene que haberse dibujado de verdad: en un equipo lento (o mientras
    // todavía se decodifican texturas) el tiempo puede no alcanzar para un solo cuadro
    st.sharpFrames++;
    if (now - st.sharpAt < sharpMs || st.sharpFrames < 4) return;
    st.asleep = true;
    setFrameloop("demand");
    setQuiet(gl, true);
    // lo que termina de subir a la placa de video después de dormirse pide unos cuadros más
    for (const ms of [500, 1600, 4000]) {
      setTimeout(() => {
        if (state.current.asleep) invalidate();
      }, ms);
    }
  });
  return null;
}
