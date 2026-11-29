# @umbral/render-kit-interiors

Lo de muebles e interiores encima de `@umbral/render-kit`. Por ahora es chico a
propósito: no conoce el catálogo de ningún fabricante (recibe ids y devuelve
ids).

- `decorBudget(nivel, total)` y `pickDecor(nivel, piezas)`: cuánta decoración
  se muestra en cada nivel de calidad (`decorDensity` del kit), de la más
  importante a la menos.
- `preloadPlan(nivel, grupos)`: qué texturas precargar cuando la página está
  libre, en orden (terminaciones, telas, decoración y, salvo en el nivel bajo,
  ambientes).
- `planAmbient(entrada)` (`src/ambient.ts`): arma un ambiente (dormitorio,
  living, comedor) alrededor de la caja del mueble: alfombra, planta, cuadro,
  lámpara de pie, banqueta o colgante, cada uno con su caja en mm y su
  prioridad, sin pasar nunca por delante del mueble. `ambientForDensity`
  recorta por `decorDensity` y `blocks` dice si algo queda entre la cámara y
  el mueble.
- `bakeSteps` / `bake` (`src/bake.ts`): hornea la oclusión ambiental de una
  superficie plana (pared, piso) contra cajas, en el procesador y de a filas,
  para usarla como `aoMap`. Probado en `test/bake.test.ts`.
- Tipos de enganche para lo que viene, todavía sin implementación:
  `AmbientHook` (ambientes, fase 2), `DecorHook` (decoración con prioridad,
  fase 2), `WoodFinishHook` y `FabricHook` (maderas y telas, fase 3).

TypeScript sin compilar, como el kit: en Next.js va en `transpilePackages`.
