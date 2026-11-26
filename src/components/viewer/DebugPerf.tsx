"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, type ComponentType } from "react";

import { gateStats, readCounters } from "@umbral/render-kit";

import type { Assembly } from "@/lib/assembly";

/**
 * Medición. Con `?debug=1` en la dirección carga r3f-perf (fps, cuadro máximo, draw calls,
 * triángulos, texturas, memoria de GPU). Sin el parámetro no se baja: el import es dinámico y
 * queda en su propio pedazo del bundle.
 *
 * Además deja en `window.__medidaBench` el momento del primer cuadro con el mueble dibujado,
 * que lee el benchmark (scripts/bench.mjs). Es una asignación por cuadro hasta que pasa: no cuesta nada.
 * `info()` suma cuántas geometrías, materiales, texturas y programas se crearon desde que abrió
 * la página (contadores de three, ver @umbral/render-kit `readCounters`) y lo que hizo la compuerta
 * de compilación (`gate`: piezas que esperaron a su shader). `frames` cuenta los cuadros que dibujó
 * el visor: con todo quieto (render a pedido) no tiene que moverse.
 */
export function DebugPerf({ assembly }: { assembly: Assembly }) {
  const [Perf, setPerf] = useState<ComponentType<Record<string, unknown>> | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
    let alive = true;
    import("r3f-perf").then((m) => {
      if (alive) setPerf(() => m.Perf as unknown as ComponentType<Record<string, unknown>>);
    });
    return () => {
      alive = false;
    };
  }, []);

  // lo que no depende de la placa de video y se puede medir en cualquier equipo: draw calls,
  // triángulos, geometrías y texturas vivas, programas de shader
  // (con el post-procesado hay varias pasadas por cuadro: se suman todas, no solo la última)
  const gl = useThree((s) => s.gl);
  const frame = useRef({ calls: 0, triangles: 0 });
  // cuadros que dibujó el visor (con el render a pedido, quieto no tiene que sumar)
  const drawn = useRef(0);
  useEffect(() => {
    gl.info.autoReset = false;
    const w = window as unknown as { __medidaBench?: Record<string, unknown> };
    w.__medidaBench = {
      ...(w.__medidaBench ?? {}),
      info: () => ({ ...readCounters(gl, frame.current), frames: drawn.current, gate: { ...gateStats } }),
    };
    return () => {
      gl.info.autoReset = true;
    };
  }, [gl]);
  // antes que todo lo demás del cuadro: guarda lo del cuadro anterior y vuelve a cero
  useFrame(() => {
    drawn.current++;
    if (gl.info.render.calls) frame.current = { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
    gl.info.reset();
  }, -1000);

  const seen = useRef(false);
  useFrame(() => {
    if (seen.current) return;
    const parts = assembly.runs.reduce((n, r) => n + r.parts.filter((p) => !p.decor).length, 0);
    if (!parts) return;
    seen.current = true;
    const w = window as unknown as { __medidaBench?: { firstFrame: number } };
    w.__medidaBench = { ...(w.__medidaBench ?? {}), firstFrame: performance.now() };
  });

  return Perf ? <Perf position="top-left" deepAnalyze matrixUpdate overClock /> : null;
}
