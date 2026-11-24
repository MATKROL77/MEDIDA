/**
 * Ruido que empalma consigo mismo, para las texturas que no salen de una foto:
 * el poro fino de una melamina, el cepillado de un aluminio. Lo usa
 * scripts/textures.mjs; acá está la cuenta sola, para poder probarla.
 *
 * Es ruido de valores: una grilla de números al azar (con semilla, siempre los
 * mismos) interpolada con suavidad. La grilla da la vuelta en los bordes, así
 * la imagen repetida no muestra costura. Con distinta cantidad de celdas a lo
 * ancho y a lo alto queda estirado: así se arma un cepillado.
 */

import { seeded } from "./texture-layout.ts";

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Una capa de ruido de `width` × `height` píxeles, con `cellsX` × `cellsY`
 * celdas. Valores de 0 a 1; empalma a lo ancho y a lo alto.
 */
export function tileNoise(width: number, height: number, cellsX: number, cellsY: number, seed: number): Float32Array {
  const rand = seeded(seed);
  const grid = Float32Array.from({ length: cellsX * cellsY }, () => rand());
  const at = (x: number, y: number) => grid[(((y % cellsY) + cellsY) % cellsY) * cellsX + (((x % cellsX) + cellsX) % cellsX)];
  const out = new Float32Array(width * height);
  for (let py = 0; py < height; py++) {
    const fy = (py / height) * cellsY;
    const y0 = Math.floor(fy);
    const ty = smooth(fy - y0);
    for (let px = 0; px < width; px++) {
      const fx = (px / width) * cellsX;
      const x0 = Math.floor(fx);
      const tx = smooth(fx - x0);
      const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
      const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      out[py * width + px] = top + (bottom - top) * ty;
    }
  }
  return out;
}

/**
 * Varias capas de ruido, cada una con el doble de celdas y `gain` veces la
 * fuerza de la anterior (ruido fractal). Devuelve valores centrados en 0, con
 * desvío 1: quien lo usa elige cuánto se nota.
 */
export function fractalNoise(width: number, height: number, opts: { cellsX: number; cellsY: number; octaves: number; gain: number; seed: number }): Float32Array {
  const out = new Float32Array(width * height);
  let amp = 1;
  for (let o = 0; o < opts.octaves; o++) {
    const k = 2 ** o;
    const layer = tileNoise(width, height, Math.min(width, opts.cellsX * k), Math.min(height, opts.cellsY * k), opts.seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += (layer[i] - 0.5) * amp;
    amp *= opts.gain;
  }
  let sum = 0;
  for (const v of out) sum += v;
  const mean = sum / out.length;
  let varSum = 0;
  for (const v of out) varSum += (v - mean) ** 2;
  const dev = Math.sqrt(varSum / out.length) || 1;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) / dev;
  return out;
}
