/**
 * Trabajo para cuando nadie está usando la página: precargar lo que se va a
 * necesitar después (las texturas de las otras terminaciones, la decoración)
 * sin competir con lo que la persona está haciendo.
 *
 * Cada tarea corre en su propio `requestIdleCallback`, una por vez y en orden;
 * si la persona toca algo, la siguiente espera a que el navegador vuelva a
 * estar libre. Donde no hay `requestIdleCallback` (Safari viejo) se usa un
 * temporizador.
 */

type Idle = (cb: (deadline: { timeRemaining: () => number; didTimeout: boolean }) => void, opts?: { timeout?: number }) => number;

function whenIdle(timeout: number): Promise<void> {
  const ric = (globalThis as unknown as { requestIdleCallback?: Idle }).requestIdleCallback;
  return new Promise((resolve) => {
    if (ric) ric(() => resolve(), { timeout });
    else setTimeout(resolve, 60);
  });
}

export type IdleTask = () => Promise<unknown> | unknown;

/**
 * Corre las tareas en orden, cada una cuando el navegador está libre. Devuelve
 * una función que corta lo que falta (al desmontar el visor). `timeout`: lo
 * más que espera una tarea a que haya un hueco (después corre igual).
 */
export function runWhenIdle(tasks: IdleTask[], opts: { timeout?: number; onDone?: () => void } = {}): () => void {
  let alive = true;
  void (async () => {
    for (const task of tasks) {
      await whenIdle(opts.timeout ?? 4000);
      if (!alive) return;
      try {
        await task();
      } catch {
        // una precarga que falla no frena las demás: lo que no se precargó se carga al usarse
      }
      if (!alive) return;
    }
    opts.onDone?.();
  })();
  return () => {
    alive = false;
  };
}
