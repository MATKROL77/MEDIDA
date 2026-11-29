# Créditos de los recursos del 3D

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
