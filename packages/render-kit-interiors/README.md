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
- Tipos de enganche para lo que viene, todavía sin implementación:
  `AmbientHook` (ambientes, fase 2), `DecorHook` (decoración con prioridad,
  fase 2), `WoodFinishHook` y `FabricHook` (maderas y telas, fase 3).

TypeScript sin compilar, como el kit: en Next.js va en `transpilePackages`.
