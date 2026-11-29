# Créditos de los recursos

Cada parte del trabajo de render agrega acá su sección.

## Fases 4 y 5: refinado y canal de modelos

No suma recursos nuevos. Vuelve a preparar, con `npm run models:build`, los
once objetos de ambientación que ya estaban, todos de
[Poly Haven](https://polyhaven.com) con licencia **CC0** (dominio público; no
obliga a citar, se cita igual). El detalle por archivo está en
`public/models/CREDITOS.md`.

| Archivo | Modelo | Autor |
| --- | --- | --- |
| jarron | [Ceramic Vase 01](https://polyhaven.com/a/ceramic_vase_01) | James Ray Cock |
| jarron-alto | [Ceramic Vase 03](https://polyhaven.com/a/ceramic_vase_03) | James Ray Cock |
| jarron-antiguo | [Antique Ceramic Vase 01](https://polyhaven.com/a/antique_ceramic_vase_01) | James Ray Cock |
| jarron-bronce | [Brass Vase 04](https://polyhaven.com/a/brass_vase_04) | Rico Cilliers |
| libros | [Book Encyclopedia Set 01](https://polyhaven.com/a/book_encyclopedia_set_01) | John Malcolm |
| planta | [Potted Plant 02](https://polyhaven.com/a/potted_plant_02) | Rico Cilliers |
| suculenta | [Potted Plant 04](https://polyhaven.com/a/potted_plant_04) | James Ray Cock |
| almohadones | [Throw Pillows 01](https://polyhaven.com/a/throw_pillows_01) | Serhii Khromov |
| cuenco | [Wooden Bowl 01](https://polyhaven.com/a/wooden_bowl_01) | Oliver Harries |
| portarretrato | [Standing Picture Frame 01](https://polyhaven.com/a/standing_picture_frame_01) | James Ray Cock |
| lampara-colgante | [Modern Ceiling Lamp 01](https://polyhaven.com/a/modern_ceiling_lamp_01) | James Ray Cock |

## Ambientes (fase 3)

Modelos de [Poly Haven](https://polyhaven.com), licencia CC0 (dominio público),
preparados con el canal de modelos (`scripts/models/`) (glTF de 1k, texturas WebP y geometría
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
