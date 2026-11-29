/**
 * @umbral/render-kit: lo genérico para que un visor 3D con react-three-fiber
 * ande sin tirones. Lo usan los configuradores de muebles (Next.js) y el de
 * sembradoras (Vite): no depende de ninguno de los dos.
 *
 * - `quality`: tres niveles (alta, media, baja) y lo que cambia en cada uno.
 * - `detect`: el nivel de partida según la placa de video (detect-gpu, servido local).
 * - `dpr`: la resolución del lienzo según el nivel, el movimiento y el cuadro quieto.
 * - `precompile` / `Warmup` / `CompileGate`: ningún shader se compila en el cuadro que lo dibuja.
 * - `idle`: precargas cuando la página está libre.
 * - `Sleeper`: render a pedido cuando no hay nada que mover.
 * - `stillness`: la señal de "quieto" que da el `Sleeper`, para refinar la imagen.
 * - `fit`: encuadre automático según el tamaño del objeto y la pantalla.
 * - `counters`: medición que no depende de la placa (draw calls, lo creado).
 * - `softShadows`: sombras suaves (PCSS) instaladas una vez, sin recompilar la escena.
 * - `ReadyPlaceholder` (también en `@umbral/render-kit/dom`): la foto hasta que el 3D está listo.
 *
 * Es código fuente TypeScript sin compilar: quien lo usa lo transpila
 * (Next: `transpilePackages`; Vite lo hace solo).
 */
export * from "./quality";
export * from "./detect";
export * from "./dpr";
export * from "./precompile";
export * from "./Warmup";
export * from "./CompileGate";
export * from "./idle";
export * from "./Sleeper";
export * from "./stillness";
export * from "./fit";
export * from "./counters";
export * from "./softShadows";
export { ReadyPlaceholder } from "./ReadyPlaceholder";
