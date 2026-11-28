# @umbral/render-kit

Lo genérico para que un visor 3D hecho con react-three-fiber ande sin tirones.
Lo usan los configuradores de muebles (este sitio, Next.js) y lo puede usar el
de sembradoras (Vite + R3F): no depende de ninguno de los dos.

Es TypeScript sin compilar. Quien lo usa lo transpila:

- Next.js: `transpilePackages: ["@umbral/render-kit"]` en `next.config`.
- Vite: lo hace solo (el paquete apunta a `src/index.ts`).

Dependencias: `detect-gpu`. Pares: `react`, `three`, `@react-three/fiber`,
`@react-three/drei`.

## Qué trae

| Módulo | Para qué |
| --- | --- |
| `quality` | Tres niveles (`alta`, `media`, `baja`) y lo que cambia en cada uno: tope de DPR (2 / 1,5 / 1), lado del mapa de sombras (2048 / 1024 / 1024: con 512 las sombras suaves granulan), oclusión (completa / rápida / sin), MSAA o SMAA, resplandor y `decorDensity` (1 / 0,7 / 0,4). `QualityContext` + `useQuality()` exponen el nivel vigente a quien lo necesite (la decoración). `parseLevel()` lee `?calidad=`. |
| `detect` | `detectQuality({ benchmarksURL, gl })`: nivel de partida según la placa (detect-gpu). La base de pruebas se sirve desde el propio sitio, no desde unpkg; el resultado queda recordado por placa en `localStorage`. Si tarda más de 3 s o falla, arranca en `media`. |
| `dpr` | `targetDpr()`: resolución del lienzo según el nivel, el tope por cantidad de píxeles y el factor de `performance.regress()` de R3F mientras se gira la cámara; quieto, la densidad de la pantalla. `RegressProbe` lee el factor; `RegressWhileDragging` lo baja solo mientras la persona arrastra (no en los vuelos automáticos de la cámara, que harían rehacer los búferes en cada cambio). |
| `precompile` | `compileScene`, `compileMaterials` (sobre una caja de prueba, para materiales que todavía no están en la escena), `uploadTextures` (`img.decode()` + `renderer.initTexture`, una por tarea), `renderOffscreen` (un cuadro fuera de la pantalla: geometrías y mapa de sombras). Compila contra una textura intermedia de color lineal, que es donde dibuja el post-procesado. |
| `Warmup` | Con lo que se va a ver ya montado y el `frameloop` en `never` (la animación de entrada no avanza a escondidas): compila todo con `compileAsync`, sube texturas, dibuja un cuadro oculto y avisa. |
| `CompileGate` | Lo que aparece después (o cambia de material) no se dibuja con un shader a medio compilar: con `KHR_parallel_shader_compile` espera uno o pocos cuadros con el material anterior, o escondido si es nuevo. Sin la extensión deja pasar todo. |
| `idle` | `runWhenIdle(tareas)`: una tarea por `requestIdleCallback`, en orden; se corta al desmontar. |
| `Sleeper` | Render a pedido: `frameloop="demand"` cuando no hay nada que mover; se despierta con toques, rueda, teclado, cambios de la cámara, cada render del componente que lo monta y lo que termina de bajar. Antes de dormirse pide un cuadro nítido (`onStill`). |
| `fit` | `fitToBounds()`: distancia de cámara para que el objeto entre entero según su tamaño, el campo de visión y la proporción del lienzo (alto y ancho). |
| `counters` | `readCounters(gl, cuadro)`: draw calls y triángulos por cuadro y geometrías, materiales, texturas y programas vivos y creados desde que abrió la página. No depende de la placa: sirve en una máquina sin GPU. |
| `ReadyPlaceholder` (`@umbral/render-kit/dom`) | La foto del producto encima del lienzo hasta que el 3D está listo; fundido de 300 ms y se desmonta. No importa three. |

## La base de detect-gpu

```bash
node packages/render-kit/scripts/copy-gpu-benchmarks.mjs public/gpu
```

Copia los JSON de detect-gpu (desde `node_modules`, sin salir a internet) a la
carpeta pública. En este sitio lo corren `predev` y `prebuild`; `public/gpu/`
está en `.gitignore`. En Vite, la misma línea antes de `vite build`, con la
carpeta `public` de ese proyecto.

## Uso mínimo

```tsx
const [level, setLevel] = useState<QualityLevel>(parseLevel(params.get("calidad")) ?? "media");
<Canvas dpr={targetDpr({ settings: QUALITY[level], maxDpr: 2 })} onCreated={({ gl }) => detectQuality({ benchmarksURL: "/gpu", gl: gl.getContext() }).then((r) => setLevel(r.level))}>
  <PerformanceMonitor onDecline={() => setLevel((l) => stepLevel(l, -1))} onIncline={() => setLevel((l) => stepLevel(l, 1))} />
  <Modelo />
  <Warmup active onDone={() => setListo(true)} />
  <CompileGate enabled={listo} />
  <Sleeper keepAwake={false} still={quieto} onStill={setQuieto} activeAt={() => ultimoMovimiento} />
</Canvas>
<ReadyPlaceholder show={!listo} src="/img/producto.webp" />
```
