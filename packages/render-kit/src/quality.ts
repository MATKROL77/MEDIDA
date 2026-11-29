/**
 * Niveles de calidad. Tres, nada más: con más se vuelve imposible probar cada
 * uno en un equipo real. Cada técnica cara (resolución, sombras, oclusión,
 * suavizado, decoración) tiene su valor en cada nivel; si una técnica deja un
 * nivel por debajo de lo que tiene que dar, se apaga en ese nivel y queda en
 * los otros.
 *
 * El nivel arranca según la placa de video (ver `detect.ts`), se puede fijar
 * desde la dirección (`?calidad=alta|media|baja`) y baja o sube solo según los
 * cuadros por segundo que se miden con la escena andando.
 */

import { createContext, useContext } from "react";

export type QualityLevel = "alta" | "media" | "baja";

/** de peor a mejor: el orden en que se sube o se baja */
export const LEVELS: readonly QualityLevel[] = ["baja", "media", "alta"];

export type QualitySettings = {
  /** tope de densidad de píxeles del lienzo mientras algo se mueve */
  maxDpr: number;
  /** lado del mapa de sombras de la luz principal, en píxeles */
  shadowMapSize: number;
  /**
   * oclusión ambiental: completa (a toda resolución), la versión rápida (a media
   * resolución, 16 muestras) o ninguna. En los tres niveles: curva de tonos neutra,
   * sin granulado, sin reflejos en pantalla (SSR) ni desenfoque de foco (ver Scene.tsx `Effects`)
   */
  ao: "full" | "fast" | "off";
  /** muestras de suavizado por hardware (MSAA); 0 usa SMAA, que es un pase barato */
  msaa: number;
  /** resplandor de lo que brilla (LED, metal a contraluz) */
  bloom: boolean;
  /**
   * Cuánta decoración se muestra, de 0 a 1: la decoración elige qué dejar
   * (primero lo que define el ambiente, después los detalles).
   */
  decorDensity: number;
  /**
   * Mientras se gira la cámara, la resolución baja un poco (`performance.regress()`
   * de react-three-fiber) y vuelve sola al soltar. En el nivel alto no hace falta.
   */
  regress: boolean;
};

export const QUALITY: Readonly<Record<QualityLevel, Readonly<QualitySettings>>> = {
  alta: { maxDpr: 2, shadowMapSize: 2048, ao: "full", msaa: 2, bloom: true, decorDensity: 1, regress: false },
  media: { maxDpr: 1.5, shadowMapSize: 1024, ao: "fast", msaa: 0, bloom: true, decorDensity: 0.7, regress: true },
  // baja también con 1024: con 512 las sombras suaves (PCSS) granulan las melaminas claras, y el
  // mapa se vuelve a dibujar solo cuando algo cambia (ShadowGate), así que cuesta poco
  baja: { maxDpr: 1, shadowMapSize: 1024, ao: "off", msaa: 0, bloom: true, decorDensity: 0.4, regress: true },
};

/** un nivel más arriba (+1) o más abajo (-1), sin pasarse de los extremos */
export function stepLevel(level: QualityLevel, dir: 1 | -1): QualityLevel {
  const i = LEVELS.indexOf(level) + dir;
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, i))];
}

/** el menor de dos niveles */
export function minLevel(a: QualityLevel, b: QualityLevel): QualityLevel {
  return LEVELS.indexOf(a) <= LEVELS.indexOf(b) ? a : b;
}

/**
 * Lee un nivel escrito por una persona (la dirección, una opción): acepta
 * `alta|media|baja`, el masculino y los nombres en inglés. Cualquier otra cosa
 * devuelve null (= que decida el equipo).
 */
export function parseLevel(value: string | null | undefined): QualityLevel | null {
  switch ((value ?? "").trim().toLowerCase()) {
    case "alta":
    case "alto":
    case "high":
      return "alta";
    case "media":
    case "medio":
    case "medium":
      return "media";
    case "baja":
    case "bajo":
    case "low":
      return "baja";
    default:
      return null;
  }
}

/**
 * El nivel de partida según el escalón de la placa (0 a 3, el de detect-gpu:
 * 3 son 60 cuadros o más en su prueba). En un teléfono se arranca un escalón
 * más abajo: la pantalla tiene muchos más píxeles por centímetro y se calienta;
 * si le sobra, el monitor de rendimiento lo sube.
 */
export function levelFromTier(tier: number, isMobile = false): QualityLevel {
  if (isMobile) return tier >= 3 ? "media" : "baja";
  return tier >= 3 ? "alta" : tier === 2 ? "media" : "baja";
}

export type QualityState = {
  level: QualityLevel;
  settings: QualitySettings;
  /** de dónde salió el nivel: fijado a mano, por la placa, ajustado al andar, o el de partida mientras se detecta */
  source: "override" | "gpu" | "adaptive" | "default";
};

export const QualityContext = createContext<QualityState>({ level: "media", settings: QUALITY.media, source: "default" });

/**
 * El nivel de calidad vigente y sus valores. Lo usa lo que tiene que hacer
 * menos en un equipo chico (la decoración, por ejemplo, con `decorDensity`).
 */
export function useQuality(): QualityState {
  return useContext(QualityContext);
}
