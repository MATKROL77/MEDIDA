# Créditos de assets

## Ambientes (fase 3)

Modelos de [Poly Haven](https://polyhaven.com), licencia CC0 (dominio público),
preparados con `scripts/models.mjs` (glTF de 1k, texturas WebP y geometría
comprimida con meshopt):

| Archivo | Modelo | Autor | Uso |
| --- | --- | --- | --- |
| `public/models/planta-alta.glb` | [Potted Plant 01](https://polyhaven.com/a/potted_plant_01) | Rico Cilliers | planta grande de piso, simplificada al 30 % (53 mil triángulos, texturas de 512 px) |
| `public/models/planta-alta-lod.glb` | [Potted Plant 01](https://polyhaven.com/a/potted_plant_01) | Rico Cilliers | la misma, liviana (14 mil triángulos, texturas de 256 px): calidad baja y de lejos |
| `public/models/lampara-colgante.glb` | [Modern Ceiling Lamp 01](https://polyhaven.com/a/modern_ceiling_lamp_01) | James Ray Cock | colgante del comedor (ya estaba en el proyecto) |

Hechos en el código, sin assets externos: las alfombras (lana con guarda,
rayas, yute), las láminas de los cuadros (composiciones abstractas propias),
los marcos, la lámpara de pie, la banqueta y la oclusión horneada de paredes y
piso (`packages/render-kit-interiors/src/bake.ts`).
