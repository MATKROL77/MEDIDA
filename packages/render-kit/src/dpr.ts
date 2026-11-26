/**
 * Resolución del lienzo. Mientras algo se mueve: el tope del nivel de calidad,
 * nunca más píxeles que los que aguanta una notebook (`pixelCap`), y un poco
 * menos mientras se gira la cámara en los niveles que lo piden. Quieto: la
 * mejor que la pantalla muestra, un solo cuadro.
 *
 * Por qué no `<AdaptiveDpr>` de drei: multiplica la resolución *inicial* del
 * lienzo por el factor de rendimiento, y acá la resolución cambia con el nivel
 * de calidad y con el cuadro nítido; las dos cosas se pisaban. Se usa el mismo
 * mecanismo (`performance.current` de react-three-fiber, que baja con
 * `regress()` y vuelve solo) leído con `RegressProbe`.
 */

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

import type { QualitySettings } from "./quality";

/**
 * Tope por cantidad de píxeles: en una pantalla Retina grande el doble de
 * densidad son cuatro veces los píxeles, y la oclusión y las sombras suaves se
 * calculan en cada uno. Con ~2,4 millones el objeto se ve nítido y el 3D anda
 * fluido en una notebook.
 */
export function pixelCap(maxDpr: number, megapixels = 2.4): number {
  if (typeof window === "undefined") return 1;
  const area = Math.max(1, window.innerWidth * window.innerHeight);
  return Math.max(1, Math.min(maxDpr, Math.sqrt((megapixels * 1e6) / area)));
}

export function targetDpr(o: {
  settings: Pick<QualitySettings, "maxDpr" | "regress">;
  /** tope que pone quien monta el visor */
  maxDpr: number;
  /** factor de rendimiento (1 normal; menos mientras se gira la cámara) */
  factor?: number;
  /** el cuadro final, quieto: la densidad de la pantalla */
  still?: boolean;
  /** densidad fija (grabar video): ignora todo lo demás */
  fixed?: number | null;
}): number {
  if (o.fixed) return o.fixed;
  const cap = Math.min(o.settings.maxDpr, o.maxDpr, pixelCap(o.maxDpr));
  const moving = o.settings.regress ? Math.max(0.7, cap * Math.min(1, o.factor ?? 1)) : cap;
  if (!o.still || typeof window === "undefined") return round(moving);
  return round(Math.max(moving, Math.min(o.maxDpr, window.devicePixelRatio || 1, pixelCap(o.maxDpr))));
}

// en pasos de un cuarto: un cambio chico de resolución rehace todos los búferes igual que uno grande
const round = (v: number) => Math.max(0.5, Math.round(v * 4) / 4);

/** avisa cada vez que cambia el factor de rendimiento de react-three-fiber (va adentro del lienzo) */
export function RegressProbe({ onChange }: { onChange: (factor: number) => void }) {
  const current = useThree((s) => s.performance.current);
  useEffect(() => onChange(current), [current, onChange]);
  return null;
}

type DragControls = { addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void };

/**
 * Baja un poco la resolución mientras la persona gira la cámara
 * (`performance.regress()` de react-three-fiber; vuelve sola al soltar).
 *
 * Por qué no la opción `regress` de los controles de drei: esa se dispara con
 * cualquier cambio de la cámara, también con los vuelos automáticos (el
 * encuadre al cambiar una medida). Cada vez la resolución bajaba y volvía, y
 * cada cambio de resolución rehace todos los búferes del post-procesado: dos
 * cuadros caros justo cuando la persona cambia algo. Acá solo cuenta el
 * arrastre (entre `start` y `end` de los controles).
 */
export function RegressWhileDragging({ enabled }: { enabled: boolean }) {
  const controls = useThree((s) => s.controls) as unknown as DragControls | null;
  const regress = useThree((s) => s.performance.regress);
  useEffect(() => {
    if (!enabled || !controls) return;
    let held = false;
    const start = () => {
      held = true;
    };
    const end = () => {
      held = false;
    };
    const change = () => {
      if (held) regress();
    };
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    controls.addEventListener("change", change);
    return () => {
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", end);
      controls.removeEventListener("change", change);
    };
  }, [enabled, controls, regress]);
  return null;
}
