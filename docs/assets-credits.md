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

Cada parte del trabajo de render agrega su sección. Solo recursos CC0 o CC-BY.

## Materiales

Las texturas de los materiales (maderas, melamina, metal, telas, cuero, pisos,
pared, piedra) están en `public/tex/`, en dos versiones de la misma imagen:
`.ktx2` (Basis Universal, la que usa el 3D) y `.webp` (la de respaldo si el
KTX2 no se puede leer). Las prepara `scripts/textures.mjs`; el detalle de cada
una está también en `public/tex/CREDITOS.md`.

| Uso | Textura | Origen | Autor | Licencia |
| --- | --- | --- | --- | --- |
| Chapa de nogal (`nogal`) | Black Walnut Veneer 01 | [Poly Haven](https://polyhaven.com/a/black_walnut_veneer_01) | Jenelle van Heerden | CC0 |
| Chapa de roble (`roble`) | Oak Veneer 04 | [Poly Haven](https://polyhaven.com/a/oak_veneer_04) | Jenelle van Heerden | CC0 |
| Piso de madera (`piso-madera`) | Laminate Floor 02 | [Poly Haven](https://polyhaven.com/a/laminate_floor_02) | Dario Barresi, Charlotte Baglioni | CC0 |
| Pinotea (`piso-pinotea`) | Wood Floor | [Poly Haven](https://polyhaven.com/a/wood_floor) | Dimitrios Savva | CC0 |
| Cemento (`piso-cemento`) | Concrete Floor Worn 001 | [Poly Haven](https://polyhaven.com/a/concrete_floor_worn_001) | Dimitrios Savva, Rico Cilliers | CC0 |
| Baldosa (`piso-baldosa`) | Floor Tiles 08 | [Poly Haven](https://polyhaven.com/a/floor_tiles_08) | Rob Tuytel | CC0 |
| Pared (`pared`) | Beige Wall 001 | [Poly Haven](https://polyhaven.com/a/beige_wall_001) | Dimitrios Savva, Rico Cilliers | CC0 |
| Lino (`tela-lino`) | Rough Linen | [Poly Haven](https://polyhaven.com/a/rough_linen) | colormass, Rico Cilliers | CC0 |
| Pana (`tela-pana`) | Velour Velvet | [Poly Haven](https://polyhaven.com/a/velour_velvet) | colormass, Rico Cilliers | CC0 |
| Bouclé (`tela-boucle`) | Curly Teddy Natural | [Poly Haven](https://polyhaven.com/a/curly_teddy_natural) | colormass, Rico Cilliers | CC0 |
| Lana (`tela-lana`) | Poly Wool Herringbone | [Poly Haven](https://polyhaven.com/a/poly_wool_herringbone) | colormass, Rico Cilliers | CC0 |
| Cuero (`tela-cuero`) | Brown Leather | [Poly Haven](https://polyhaven.com/a/brown_leather) | Rob Tuytel | CC0 |
| Mármol (`piedra`) | Marble 01 | [Poly Haven](https://polyhaven.com/a/marble_01) | Rob Tuytel | CC0 |
| Melamina (`melamina`) | Calculada con ruido en `scripts/textures.mjs` | Propia | Umbral_exp | — |
| Metal cepillado (`metal-cepillado`) | Calculada con ruido en `scripts/textures.mjs` | Propia | Umbral_exp | — |

Herramientas (no son recursos visibles, pero el sitio sirve una de ellas):

| Qué | Para qué | Licencia |
| --- | --- | --- |
| [ktx2-encoder](https://github.com/gz65555/ktx2-encoder) (codificador Basis Universal en WebAssembly, de Binomial LLC) | Arma los `.ktx2` en `scripts/textures.mjs`; no va al sitio | MIT (Basis Universal: Apache 2.0) |
| Transcodificador de Basis Universal que trae three.js (`basis_transcoder.js/.wasm`) | Lee los `.ktx2` en el navegador; el build lo copia a `public/basis/` | Apache 2.0 |

Cada parte del trabajo de render agrega su sección. Solo recursos CC0 o CC-BY.

## Luz

| Recurso | Archivo | Origen | Autor | Licencia |
| --- | --- | --- | --- | --- |
| Foto HDR del estudio (luz de relleno y reflejos del 3D) | `public/env/studio_small_09-512.hdr` | [Studio Small 09](https://polyhaven.com/a/studio_small_09), Poly Haven | Sergej Majboroda | CC0 |

La versión publicada es la de 1k de Poly Haven reducida a 512 × 256 (promedio
de cada 2 × 2 píxeles en luz lineal, sin recortar los brillos): la misma luz
total y 410 KB en lugar de 1,6 MB.
