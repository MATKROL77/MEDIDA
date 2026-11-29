/**
 * Los objetos de ambientación: de dónde sale cada uno (Poly Haven, CC0) y con
 * qué nombre queda en public/models/. Lo leen fetch.mjs y build.mjs.
 *
 * `error` (opcional): cuánto puede apartarse la simplificación de la forma
 * original, como parte del tamaño del objeto, en cada LOD ({ lod0, lod1 }); si
 * no se dice, el de build.mjs.
 */
export const MODELS = [
  { id: "jarron", slug: "ceramic_vase_01" },
  { id: "jarron-alto", slug: "ceramic_vase_03" },
  { id: "jarron-antiguo", slug: "antique_ceramic_vase_01" },
  { id: "jarron-bronce", slug: "brass_vase_04" },
  { id: "libros", slug: "book_encyclopedia_set_01" },
  { id: "planta", slug: "potted_plant_02" },
  { id: "suculenta", slug: "potted_plant_04" },
  { id: "almohadones", slug: "throw_pillows_01" },
  { id: "cuenco", slug: "wooden_bowl_01" },
  { id: "portarretrato", slug: "standing_picture_frame_01" },
  { id: "lampara-colgante", slug: "modern_ceiling_lamp_01" },
  // la planta grande de piso de los ambientes armados (su versión liviana, planta-alta-lod.glb,
  // se armó aparte con simplificación al 8 % y texturas de 256 px; ver docs/assets-credits.md)
  { id: "planta-alta", slug: "potted_plant_01" },
];
