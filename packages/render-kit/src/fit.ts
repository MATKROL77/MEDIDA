/**
 * Encuadre automático: a qué distancia va la cámara para que el objeto entre
 * entero, según su tamaño, el campo de visión y la proporción del lienzo.
 *
 * Dos condiciones y gana la más exigente:
 * - la esfera que envuelve al objeto entra en el campo de visión vertical
 *   (con un margen para las barras de arriba y de abajo del visor), alejándose
 *   más en un lienzo más alto que ancho (`reach`);
 * - el ancho que se ve desde esa dirección (el frente de frente, la
 *   profundidad de costado) entra en el campo de visión horizontal: en un
 *   celular parado, la esfera sola dejaba un placard de 4 m cortado a los
 *   costados.
 *
 * Todas las medidas en metros.
 */

export type Vec3 = [number, number, number];

/** cuánto se aleja la cámara según la forma del lienzo: en uno más alto que ancho, más lejos */
export const defaultReach = (aspect: number) => (aspect < 1 ? Math.pow(aspect, -0.85) : 1);

export type FitOptions = {
  /** ancho, alto y profundidad del objeto (m) */
  dims: Vec3;
  /** dirección desde la que se mira (no hace falta normalizarla) */
  dir: Vec3;
  /** campo de visión vertical, en grados */
  fov: number;
  /** ancho / alto del lienzo */
  aspect: number;
  /** menos de 1 acerca (sin barras encima del visor sobra margen) */
  framing?: number;
  /** un objeto chico no se mira con la cámara pegada: radio mínimo de la esfera (m) */
  minRadius?: number;
  /** margen sobre la esfera */
  margin?: number;
  /** margen sobre el ancho */
  sideMargin?: number;
  /** a qué altura del objeto mira la cámara (0 abajo, 1 arriba) */
  aim?: number;
  reach?: (aspect: number) => number;
};

export type Fit = {
  /** distancia de la cámara al punto que mira */
  distance: number;
  /** el punto que mira */
  target: Vec3;
  /** la posición de la cámara */
  position: Vec3;
};

export function fitToBounds(o: FitOptions): Fit {
  const [w, h, d] = o.dims;
  const radius = Math.max(o.minRadius ?? 0, 0.5 * Math.hypot(w, h, d));
  const fov = (o.fov * Math.PI) / 180;
  let distance = (radius / Math.sin(fov / 2)) * (o.margin ?? 1.1) * (o.framing ?? 1);
  distance *= (o.reach ?? defaultReach)(o.aspect);
  const hfov = 2 * Math.atan(Math.tan(fov / 2) * o.aspect);
  const [dx, dy, dz] = o.dir;
  const flat = Math.hypot(dx, dz);
  // el ancho que se ve desde esa dirección: de frente, el ancho; de costado, la profundidad
  const across = Math.max(Math.abs(dx), Math.abs(dz)) > 0 ? (Math.abs(dx) * d + Math.abs(dz) * w) / flat : w;
  const wide = ((0.5 * Math.max(across, w * 0.85)) / Math.tan(hfov / 2)) * (o.sideMargin ?? 1.12) + 0.5 * Math.min(w, d);
  distance = Math.max(distance, wide);
  const len = Math.hypot(dx, dy, dz) || 1;
  const target: Vec3 = [0, h * (o.aim ?? 0.46), 0];
  return { distance, target, position: [target[0] + (dx / len) * distance, target[1] + (dy / len) * distance, target[2] + (dz / len) * distance] };
}
