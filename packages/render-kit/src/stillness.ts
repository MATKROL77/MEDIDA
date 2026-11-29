/**
 * "Quieto": la señal que da `Sleeper` cuando la escena dejó de moverse y ya se
 * dibujó el cuadro nítido. Lo que refina la imagen con la escena quieta (el
 * trazado de rayos, la acumulación de cuadros) arranca con ella y corta apenas
 * se apaga: un toque, un giro, un cambio.
 *
 * Es una por lienzo (la clave es el renderer), sin estado de React: cambiarla
 * no vuelve a dibujar ningún componente, y eso importa porque volver a dibujar
 * la escena despierta al `Sleeper`.
 */

export type Stillness = {
  /** la escena está quieta y el lienzo dejó de dibujar solo */
  quiet: boolean;
  /** cuándo cambió por última vez (performance.now()) */
  at: number;
  listeners: Set<(quiet: boolean) => void>;
};

const signals = new WeakMap<object, Stillness>();

/** la señal de un lienzo (se crea la primera vez que alguien la pide) */
export function stillnessOf(key: object): Stillness {
  let s = signals.get(key);
  if (!s) {
    s = { quiet: false, at: 0, listeners: new Set() };
    signals.set(key, s);
  }
  return s;
}

export function setQuiet(key: object, quiet: boolean): void {
  const s = stillnessOf(key);
  if (s.quiet === quiet) return;
  s.quiet = quiet;
  s.at = typeof performance === "undefined" ? 0 : performance.now();
  s.listeners.forEach((l) => l(quiet));
}
