"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState, type ComponentType } from "react";

import type { Assembly } from "@/lib/assembly";

/**
 * Medición. Con `?debug=1` en la dirección carga r3f-perf (fps, cuadro máximo, draw calls,
 * triángulos, texturas, memoria de GPU). Sin el parámetro no se baja: el import es dinámico y
 * queda en su propio pedazo del bundle.
 *
 * Además deja en `window.__medidaBench` el momento del primer cuadro con el mueble dibujado,
 * que lee el benchmark (scripts/bench.mjs). Es una asignación por cuadro hasta que pasa: no cuesta nada.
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
