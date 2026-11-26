# Fase 0 — Medición

## Qué hay

- **`?debug=1`**: agrega r3f-perf al visor (fps, cuadro máximo, draw calls,
  triángulos, texturas, memoria de GPU). Se carga con un import dinámico
  (`src/components/viewer/DebugPerf.tsx`): queda en su propio pedazo del bundle
  y la página no lo baja sin el parámetro (verificado en `out/`: el HTML de
  `/demo/` no lo referencia).
- **`window.__medidaBench.firstFrame`**: el visor marca el primer cuadro con el
  mueble dibujado. Lo lee el benchmark.
- **`npm run bench`** (`scripts/bench.mjs`): Playwright sobre los 7
  configuradores, perfiles compu (1440×900) y celular (375×812, táctil,
  procesador frenado 4× por CDP). Mide:
  - tiempo hasta el primer cuadro con el mueble y megabytes transferidos hasta
    ese momento;
  - arrastre continuo de cada deslizador de medidas, mínimo → máximo → mínimo;
  - en placares: módulos, interior de 3 módulos, frentes, color y luz;
  - "Con decoración", "Abrir", "Ver adentro", "Explotar", "Realismo", ida y
    vuelta;
  - giro de 360° y las 5 vistas;
  - por acción: fps promedio, fps del percentil 1 y cuadro más largo, con
    `requestAnimationFrame` en la página. Guarda `bench/results-<fecha>.json`.

## Cómo correrlo para que los números valgan

Necesita una PC con placa de video y con ventana:

```bash
npm i -g playwright && npx playwright install chromium
npm run bench -- --headed --gpu
```

Opciones: `--base <url>` (por defecto el sitio publicado), `--only
placares,tv`, `--profile desktop|mobile|both`.

**En este entorno no hay placa de video**: Chromium dibuja por software
(SwiftShader) y el script lo avisa. Los fps de acá (1–2) no representan un
equipo real; sirven para comparar entre corridas en la misma máquina y para
probar que el script recorre todas las acciones sin fallar. Los objetivos (60
fps con GPU media, ≥ 30 fps en celular, ningún cuadro > 50 ms) se tienen que
medir en una PC.

## Medición base en este entorno (software)

`bench/results-2026-11-26-20-16.json`, placares, compu, sitio local:

- primer cuadro con el mueble: 1,65 s, con **2,94 MB** transferidos (5,04 MB
  en total al terminar de cargar);
- todas las acciones se ejecutaron;
- cuadro más largo: arrastre del ancho, 3,9 s (dibujo por software).

Lo que no depende de la placa sí vale desde acá. Placard por defecto, quieto:
**501 draw calls y 141 k triángulos** por cuadro (contando todas las pasadas
del post-procesado y de las sombras). El objetivo de la fase 1 es menos de 150
con 10 módulos y decoración.

La corrida completa (7 configuradores × 2 perfiles) queda en
`bench/results-*.json`.

## Problemas conocidos: causa de cada uno

1. **Al cargar `/demo/` se ve 1–2 s un placard plano con un volumen fantasma
   translúcido al costado.** Es el `Poster` (`src/components/Poster.tsx`), un
   dibujo SVG de frente que se muestra mientras carga el 3D. Cuando el 3D está
   listo, el lienzo aparece encima con un fundido. Pero el 3D arranca vacío y
   arma el mueble pieza por pieza (animación de entrada), así que durante el
   fundido se ve el dibujo plano desvaneciéndose sobre un lienzo casi vacío,
   con las primeras piezas entrando. Verificado cuadro a cuadro cada 0,2 s.
   Arreglo (fase 1): mostrar la foto del producto hasta que el mueble final,
   sus materiales y sus sombras estén listos, y recién ahí el fundido.
2. **En celular, con 400 cm, el placard quedaba cortado a la derecha.** La
   cámara encuadraba con la esfera que envuelve al mueble y un encuadre
   cercano fijo para pantallas paradas (0,82), sin mirar el ancho.
   **Ya arreglado** (commit 5b3caac, `fit` en `Scene.tsx` asegura el ancho
   con el campo de visión horizontal). Verificado a 375×812 con 400 cm.
3. **El placard baja mucho y varias texturas pesan 180–365 KB.** Medido: 2,94
   MB hasta el primer cuadro. Lo más pesado: `piso-madera.webp` 365 KB (solo
   se usa con piso), `nogal.webp` 264 KB, `tela-lino.webp` 259 KB,
   `roble-nor.webp` 219 KB, `tela-lino-nor.webp` 207 KB, `tela-cuero*.webp`
   ~190 KB c/u, y la foto HDR del estudio, 1,6 MB (`studio_small_09-1k.hdr`).
   Son WebP: la placa los recibe descomprimidos (RGBA de 2048² ≈ 21 MB con
   mipmaps cada uno). Arreglo (fase 2): KTX2 (UASTC para relieve, ETC1S para
   color) y bajar solo el material elegido; el HDR a un formato comprimido.
4. **Advertencias de shaders de sombras (`f_getShadow_float4` sin
   inicializar).** Vienen de `SoftShadows` de drei (PCSS): reemplaza la función
   `getShadow` de three por una propia y deja un camino sin valor inicial que el
   compilador de shaders de Windows (ANGLE sobre D3D) marca como variable sin
   inicializar. En este entorno (SwiftShader) no aparece. Es inofensiva para la
   imagen pero suma tiempo de compilación. Arreglo (fase 1): sombras suaves con
   un chunk propio que inicializa el valor, compilado por adelantado.

Otros avisos medidos: "GPU stall due to ReadPixels" (la sombra de apoyo lee
píxeles de la placa: pasa a hacerse sin leer en la fase 1) y un recurso con
404 (ya estaba).
