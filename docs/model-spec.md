# Cómo tiene que venir un modelo 3D

Lo que hay que pedirle a quien hace o consigue un modelo de ambientación
(jarrones, plantas, libros, almohadones, lámparas) para que entre al visor sin
retoques y sin bajarle los cuadros por segundo. Lo prepara
`npm run models:build` (`scripts/models/build.mjs`) y lo carga
`src/components/viewer/decorModels.ts`.

Los muebles **no** son modelos: salen de `buildAssembly` (el despiece) y se
dibujan con geometrías propias. Esta especificación es solo para lo que
acompaña al mueble.

## Formato y entrega

- **glTF 2.0**: `.gltf` con sus `.bin` y texturas al lado, o un `.glb`. Nada de
  FBX, OBJ, Blend ni USDZ: se exportan a glTF antes.
- Una carpeta por objeto: `public/models/src/<id>/`, con el modelo y un
  `fuente.json` (`slug`, `name`, `authors`, `license`, `url`). El `<id>` es el
  nombre en el sitio, en castellano y en minúsculas con guiones
  (`jarron-alto`), y se agrega en `scripts/models/list.mjs`.
- Los originales no se guardan en Git ni se publican (`.gitignore` y
  `public/.assetsignore`). Los de Poly Haven se vuelven a bajar con
  `npm run models:fetch`; uno que no se pueda volver a bajar hay que guardarlo
  en otro lado y anotarlo en su `fuente.json`.

## Unidades, ejes, origen y escala

- **Metros**, una unidad = 1 m, a la medida real del objeto (un jarrón de 40 cm
  mide 0,4). Nada de escalas en los nodos para "arreglar" las unidades.
- **Y hacia arriba**, la cara principal mirando a **+Z** (hacia la cámara en la
  vista de frente), como pide glTF.
- **Origen** en el centro de la base, apoyado en Y = 0. El motor igual lo apoya
  y lo centra en su caja, pero un origen corrido cambia la caja medida.
- Sin animaciones, cámaras, luces ni esqueletos: se descartan.
- La medida que usa el motor para acomodar el objeto (`src/lib/decor-models.ts`,
  ancho × alto × profundidad en mm) la saca `models:build` del original. Si
  cambia el original, cambia la medida: revisar que la ambientación siga
  entrando donde va.

## Nombres

- Nodos y mallas con nombres legibles (`maceta`, `hojas`), sin `Cube.001`.
- Materiales con nombre de lo que son (`ceramica`, `hoja`); dos piezas del
  mismo material comparten **el mismo** material (así `join` las une en una
  sola llamada de dibujo).

## Materiales y texturas

- PBR metal/rugosidad de glTF (`baseColor`, `metallicRoughness`, `normal`;
  `occlusion` opcional). Nada de materiales "unlit" ni de extensiones que el
  visor no lee, salvo `KHR_materials_transmission` para vidrio.
- Un material por superficie distinta, idealmente **uno o dos por objeto**.
- Texturas cuadradas, en potencia de dos, sin transparencias si no hacen falta
  (las hojas de una planta sí: recorte con `alphaMode: MASK`, no `BLEND`).
- Los originales pueden venir en 1k o 2k (JPG o PNG); `models:build` las achica
  y las pasa a WebP.
- **Sin marcas ni logos reales** en las texturas (lomos de libros, etiquetas).

## Presupuesto por objeto

| | LOD 0 (definitivo) | LOD 1 (liviano) |
| --- | --- | --- |
| Triángulos | hasta 30 000 (típico: menos de 15 000) | hasta 2 500, o un octavo del LOD 0 |
| Texturas | WebP, 512 px de lado | WebP, 128 px de lado |
| Peso del archivo | menos de 500 KB | menos de 100 KB |
| Materiales | 1 o 2 | los mismos |

Qué se usa en cada nivel de calidad (`packages/render-kit/src/quality.ts`):

| Nivel | Qué baja | Qué se ve |
| --- | --- | --- |
| alta | LOD 1 y después LOD 0 | LOD 0 |
| media | LOD 1 y después LOD 0 | LOD 0 |
| baja | solo LOD 1 | LOD 1 |

Cuánta decoración se muestra en cada nivel lo decide `decorDensity` (también
en `quality.ts`): este documento solo fija cuánto pesa cada objeto.

Lo que `models:build` midió de cada objeto queda en `public/models/manifest.json`
(triángulos y bytes de cada LOD). Hoy hay uno que se pasa: `libros` (39 300
triángulos en el LOD 0 y 20 800 en el LOD 1). Son muchas cajitas con aristas
vivas y la simplificación no las puede bajar sin deformarlas; para que entre,
hace falta un modelo con menos libros o los lomos resueltos en la textura.

## LOD y carga progresiva

- `models:build` arma `<id>.glb` (LOD 0) y `<id>.lod1.glb` (LOD 1) con
  `@gltf-transform`: `dedup`, `flatten`, `join`, `weld`, `simplify` (con el
  simplificador de meshoptimizer; en el LOD 0 solo si se pasa del presupuesto,
  sin apartarse más de 0,4 % del tamaño del objeto, y en el LOD 1 hasta 2 %),
  `prune`, texturas a WebP con sharp y geometría cuantizada y comprimida con
  meshopt.
- El visor baja primero el LOD 1 y lo muestra; después el LOD 0, que lo
  reemplaza en el mismo lugar. Lo que ya se ve no se saca hasta tener con qué
  reemplazarlo: el objeto nunca desaparece ni parpadea. Si el LOD 1 no existe,
  se baja directo el LOD 0.
- **Decodificador**: meshopt. El decodificador viaja dentro del propio JS del
  sitio (`three/examples/jsm/libs/meshopt_decoder.module.js`): no se pide nada a
  otro servidor. No se usa Draco (necesitaría servir su decodificador WASM
  aparte y comprime peor la geometría cuantizada).
- **KTX2**: no está activado. `@gltf-transform` lo arma con `toktx`
  (KTX-Software), que no es un paquete de npm, y el visor necesitaría
  `KTX2Loader` con el transcodificador Basis servido desde el sitio. Con texturas
  de 512 px, WebP pesa poco y el navegador lo decodifica fuera del hilo
  principal; KTX2 conviene recién si las texturas crecen (ahorra memoria de la
  placa, no bytes).

## Licencias

- Solo **CC0** o **CC-BY**. Poly Haven y ambientCG son CC0.
- CC-BY obliga a nombrar al autor: va en `public/models/CREDITOS.md` (lo escribe
  `models:fetch` para los de Poly Haven) y en `docs/assets-credits.md`.
- Nada comprado con licencia que prohíba redistribuir: el archivo queda
  público en el sitio.
- Nada que reproduzca un producto de una marca real reconocible.

## Para agregar un objeto

1. Dejar el original en `public/models/src/<id>/` con su `fuente.json`, o, si es
   de Poly Haven, sumarlo a `scripts/models/list.mjs` y correr
   `npm run models:fetch`.
2. `npm run models:build -- <id>` (o sin nombre, todos).
3. Mirar la línea que imprime: triángulos y KB de cada LOD contra el
   presupuesto de arriba.
4. Usarlo en la ambientación (`src/lib/staging.ts`) con la medida de
   `src/lib/decor-models.ts`.
