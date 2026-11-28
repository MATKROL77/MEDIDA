# Fase 1 — Cero tirones

## Qué cambió

**Kit de render** (`packages/render-kit`, `packages/render-kit-interiors`, ver
sus README). Son paquetes del propio repositorio (npm workspaces), en
TypeScript sin compilar; Next los transpila. Los puede usar otro visor de
react-three-fiber (el de sembradoras, con Vite).

- **Tres niveles de calidad.** Detalle en
  `packages/render-kit/src/quality.ts`:

  | Nivel | DPR máx. | Mapa de sombras | Oclusión | Suavizado | Decoración |
  | --- | --- | --- | --- | --- | --- |
  | alta | 2 | 2048 | N8AO completa | MSAA ×2 | 100 % |
  | media | 1,5 | 1024 | N8AO "low" | SMAA | 70 % |
  | baja | 1 | 1024 | sin oclusión (salvo en los ambientes armados) | SMAA | 40 % |

  - El nivel de partida sale de la placa de video (detect-gpu). Su base de
    pruebas se sirve desde `/gpu/` del propio sitio; sin CDN.
  - Después baja o sube solo con el medidor de rendimiento.
  - `?calidad=alta|media|baja` lo fuerza.
- **Precompilado.**
  - Antes de mostrar el 3D se compilan todos los sombreadores, incluidos los
    de abierto, rayos X, LED y decoración (`compileAsync`).
  - Se suben las texturas a la placa y se dibuja un cuadro oculto.
  - Las sombras suaves se instalan una sola vez. Antes, el `SoftShadows` de
    drei vaciaba la lista de programas y three recompilaba cosas ya
    compiladas, como la pestaña Interior, la luz o el cambio a Nogal.
- **Compuerta de sombreadores.**
  - Con `KHR_parallel_shader_compile`, lo nuevo no se dibuja con un
    sombreador a medio compilar.
  - Sin la extensión (como acá) deja pasar todo.
- **Precarga en ratos libres.** Las texturas de los otros materiales del
  selector se bajan y se suben a la placa después del primer cuadro. Cambiar
  de roble a nogal no baja nada en ese momento.
- **Foto mientras carga.** Mientras se prepara el 3D se ve la foto del
  producto (`/img/familia-*.webp`), con un fundido de 300 ms al 3D.
- **Encuadre automático por alto y ancho.**
  - Corrige el sillón de 3,6 m, la mesa de 250 × 250 y la biblioteca de 3,2 m,
    que se cortaban en un teléfono parado dentro de los ambientes.
  - El vuelo de la cámara termina aunque algo lo frene; antes la escena no
    llegaba a dormirse.
- **La resolución baja solo mientras arrastrás la cámara.** Antes también
  bajaba en los vuelos automáticos, y cada cambio rehacía los búferes del
  post-procesado.

**Dibujo en tandas** (`src/components/viewer/batching.ts`).

- Las piezas se dibujan en un `BatchedMesh` por material, en vez de una malla
  por pieza.
- Cada pieza sigue siendo su malla de siempre, como molde en una capa que la
  cámara no dibuja. Conserva sus resortes, puertas, cajones, el clic para
  elegir el módulo, y el trazado de rayos la sigue viendo.
- La ropa de una misma tela va en una sola tanda, con el color de cada prenda
  por instancia. Las luces LED van en una sola.
- Al cambiar una medida, las placas se reescriben sobre la misma geometría.
  Las formas lentas (ropa, almohadones) se arman en cola cuando la medida
  queda quieta.
- `?tandas=0` dibuja como antes, para comparar.

Arreglos al unir las dos partes:

- **"Media"** usaba la oclusión "performance" de N8AO, que tiene 8 muestras y
  granulaba las melaminas lisas. Pasó a "low", de 16 muestras.
- **"Baja"** tenía sombras de 512 y las sombras suaves granulaban los frentes
  claros. Pasó a 1024; el mapa se redibuja solo cuando algo cambia.

## Mediciones

Todo se midió en este entorno, **sin placa de video** (SwiftShader, 1–2 fps).
Lo que vale de acá es lo que no depende de la placa:

- draw calls y triángulos por cuadro, sumando todas las pasadas (sombras,
  oclusión, post-procesado);
- objetos creados;
- tareas largas del hilo principal, que acá son lentas en términos absolutos
  pero sirven para comparar.

Los fps se miden en una PC (ver abajo).

### Placard en L de 10 módulos (7 + 3) con decoración

Archivos: `bench/fase-1-placard-L-antes.json` y `-despues.json`.

| | Antes | Después |
| --- | --- | --- |
| Draw calls, cuadro más cargado al girar (todas las pasadas) | 1444 | **153** |
| Draw calls de la pasada principal al girar | 550 | **≤ 79** |
| Draw calls quieto después de girar | 1365 | **98** |
| Draw calls, cuadro más cargado al arrastrar el ancho | 1042 | **166** |
| Geometrías creadas arrastrando el ancho de punta a punta | 5864 | **362** |
| Búferes de la placa creados en ese arrastre | 8296 | **295** |
| Tarea larga máxima arrastrando el ancho | 2599 ms | **811 ms** |
| Draw calls al abrir las puertas | 545 | **105** |
| Tarea larga máxima en la carga | 20,7 s | **3,6 s** |
| Tiempo total en tareas largas durante la carga | 33,3 s | **8,0 s** |
| Tarea larga máxima al girar | 7,2 s | **0,86 s** |
| Programas compilados al girar | 6 | **2** |

Sobre la comparación:

- Acá la versión nueva elige sola el nivel **baja**, porque detecta
  SwiftShader. La anterior tenía un solo nivel alto.
- La comparación justa es la de la **pasada principal**: 550 → ≤ 79.
- El total con el nivel **alta** forzado está en la sección siguiente.

Objetivo de la fase: menos de 150 draw calls con 10 módulos y decoración.

- La pasada principal lo cumple con margen.
- El total del cuadro más cargado (153) queda en el límite.

### Placard en L con `?calidad=alta`

Archivo: `bench/fase-1-placard-L-alta.json`. Es el nivel más caro: oclusión
completa, sombras de 2048 y MSAA. Se compara con lo mismo de antes.

| | Antes | Después, alta |
| --- | --- | --- |
| Draw calls, cuadro más cargado al girar (todas las pasadas) | 1444 | **169** |
| Draw calls de la pasada principal al girar | 550 | **80** |
| Draw calls, cuadro más cargado al arrastrar el ancho | 1042 | **182** |
| Geometrías creadas arrastrando el ancho | 5864 | **362** |
| Draw calls al abrir las puertas | 545 | **123** |

En alta, el total del cuadro más cargado pasa de 150 (169 y 182). Lo que
suma son la pasada de sombras (unos 20) y la de oclusión. La pasada principal
queda en la mitad del objetivo.

Las tareas largas de esta corrida no se comparan: se midió con otros 4
procesos usando los mismos 4 núcleos.

### Carga de cada configurador (capturas, 1440 × 900)

Tiempo hasta que el visor queda quieto, en software:

| | Antes | Después |
| --- | --- | --- |
| Rango de los 7 | 12–22 s | 8–13 s |

## Se ve igual

- Capturas de los 7 configuradores antes y después: en 3/4, abiertos, con
  luces, en despiece y con rayos X. Diferencia media de 0,3 a 3 sobre 255 en
  3/4. Están en `docs/rendimiento/fase-1/`.
- Las diferencias que aparecieron se revisaron una por una:
  - El encuadre cambia un poco: el mueble queda apenas más grande, por el
    encuadre automático nuevo.
  - Al prender las luces, el fondo se oscurece a propósito en las dos
    versiones. Termina en el mismo valor (200,5 contra 200,4); las capturas
    lo habían tomado en distintos momentos de la transición.
  - Los cajones abren igual en las dos.
- El clic sobre un módulo lo sigue eligiendo (`clic-modulo.jpg`).
- "Realismo" sigue viendo las piezas (`realismo.jpg`).
- A 390 px y a 1440 px no hay scroll horizontal (`movil-390.jpg`).
- La prueba del despiece (CSV, PDF y medidas de 10 configuraciones × 7
  configuradores) pasa sin regenerarse.

## Lo que falta medir

Los fps reales y los objetivos (60 fps con GPU media, ≥ 30 fps en celular de
gama media, ningún cuadro > 50 ms) se miden en una PC con placa de video:

```bash
npm run bench -- --headed --gpu
```

El JSON queda en `bench/results-<fecha>.json`.

## Riesgos conocidos

- Al girar, la resolución baja mientras arrastrás. Eso rehace los búferes del
  post-procesado: acá se ven 81 texturas creadas en un giro largo. En una
  placa real es barato, pero conviene mirarlo en la medición de la PC.
- Sin `KHR_parallel_shader_compile` (algunos celulares), la compuerta de
  sombreadores no espera. El precompilado de la carga cubre lo conocido.
