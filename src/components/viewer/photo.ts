/**
 * Texturas fotográficas (de Poly Haven, CC0; las prepara scripts/textures.mjs)
 * y la forma de pegarlas sin que se estiren.
 *
 * Cada pieza es una caja de 1 × 1 × 1 escalada a su medida, así que sus
 * coordenadas de textura van de 0 a 1 en cualquier tamaño: un estante de 2 m y
 * uno de 40 cm mostrarían la misma veta, estirada o apretada. Acá la textura
 * se proyecta según la medida real de la pieza (en metros), con la veta a lo
 * largo de su lado más largo, como se corta una placa de verdad.
 */

import * as THREE from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

import manifest from "./textures.json";

export type PhotoId = keyof typeof manifest;
/**
 * `size`: lo que cubre la foto de color, en metros. `relief`: lo que cubre su
 * relieve cuando no es lo mismo (una chapa se arma en una placa de 2 m con
 * hojas de la foto, pero su poro sigue repitiéndose cada metro: ahí no se nota).
 * `rough`: lo que cubre la rugosidad cuando tampoco es lo mismo (en la melamina
 * el poro es de milímetros y las manchas de brillo, de decenas de centímetros).
 */
type Entry = { size: number[]; relief?: number[]; rough?: number[]; maps: string[]; average?: number[] };

export const PHOTOS = manifest as Record<PhotoId, Entry>;

export type PhotoSet = { map?: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture };

const loader = typeof window === "undefined" ? null : new THREE.TextureLoader();
const sets = new Map<PhotoId, Promise<PhotoSet>>();

/**
 * Cuánto se agranda una trama respecto de su medida real. Las telas de
 * tapicería van a escala real: a la distancia de un catálogo un lino se ve
 * casi liso, con la trama apenas adivinada, y agrandada se lee gruesa y
 * ruidosa. Solo la lana de espiga (alfombras, buzos) se agranda, para que su
 * dibujo se alcance a leer. El bouclé se achica: la foto es de un peluche de
 * rulos de un centímetro y el bouclé de tapicería los tiene de 4 a 6 mm.
 */
const READABLE: Partial<Record<PhotoId, number>> = { "tela-lana": 1.8, "tela-boucle": 0.65 };

/** lo que mide la foto de color puesta en el 3D (a lo ancho, en metros) */
export const photoTile = (id: PhotoId) => PHOTOS[id].size[0] * (READABLE[id] ?? 1);

/** cambia cada vez que un material recibe su foto: el modo foto rearma la escena cuando pasa */
let version = 0;
export const photoVersion = () => version;

/**
 * Filtrado anisótropo: una puerta o una tapa vista de costado conserva la veta
 * nítida en vez de lavarse. three.js lo recorta a lo que da la placa de video;
 * en un teléfono se queda en 8, que cuesta menos y en esa pantalla no se nota.
 */
const ANISOTROPY = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? 8 : 16;

function loadImage(url: string, srgb: boolean): Promise<THREE.Texture> {
  return new Promise((resolve, reject) =>
    loader!.load(
      url,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = ANISOTROPY;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        resolve(t);
      },
      undefined,
      reject,
    ),
  );
}

/**
 * Las texturas van en KTX2 (Basis Universal, ver scripts/textures.mjs): llegan
 * comprimidas como las guarda la placa de video y con sus mipmaps hechos. Se
 * transcodifican en un hilo aparte al formato que entiende esa placa (BC7 en
 * una computadora, ASTC o ETC en un teléfono), así que ocupan de 4 a 8 veces
 * menos memoria que un WebP descomprimido y subirlas no traba el cuadro. El
 * transcodificador se sirve desde el propio sitio (/basis/, lo copia el build
 * desde three). Para eso hace falta el renderizador, que avisa al crearse
 * (`bindPhotoRenderer`); si no avisa en unos segundos, o un KTX2 no llega, se
 * baja el WebP de siempre. `?texturas=webp` en la dirección fuerza el WebP
 * (para comparar).
 */
let ktx2: KTX2Loader | null = null;
let bindKtx2: ((l: KTX2Loader | null) => void) | null = null;
const bound: Promise<KTX2Loader | null> = typeof window === "undefined" ? Promise.resolve(null) : new Promise((r) => (bindKtx2 = r));
/** la espera arranca con el primer pedido de textura, no al cargar la página */
let ready: Promise<KTX2Loader | null> | null = null;
const ktx2Ready = () => (ready ??= Promise.race([bound, new Promise<null>((r) => setTimeout(() => r(null), 4000))]));
const WEBP_ONLY = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("texturas") === "webp";

/** el renderizador del 3D, para saber qué formatos comprimidos acepta su placa */
export function bindPhotoRenderer(gl: THREE.WebGLRenderer) {
  if (ktx2 || !bindKtx2 || WEBP_ONLY) return;
  try {
    ktx2 = new KTX2Loader().setTranscoderPath("/basis/").setWorkerLimit(2).detectSupport(gl);
  } catch {
    ktx2 = null;
  }
  bindKtx2(ktx2);
}

async function load(name: string, srgb: boolean): Promise<THREE.Texture> {
  const k = WEBP_ONLY ? null : await ktx2Ready();
  if (k) {
    try {
      const t = await k.loadAsync(`/tex/${name}.ktx2`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = ANISOTROPY;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    } catch {
      // sin el KTX2 (o sin transcodificador) queda el WebP
    }
  }
  return loadImage(`/tex/${name}.webp`, srgb);
}

/** los mapas de una textura; se bajan una sola vez y se comparten */
export function photoSet(id: PhotoId): Promise<PhotoSet> {
  let p = sets.get(id);
  if (!p) {
    const e = PHOTOS[id];
    p = Promise.all([
      e.maps.includes("color") ? load(id, true) : undefined,
      e.maps.includes("normal") ? load(`${id}-nor`, false) : undefined,
      e.maps.includes("roughness") ? load(`${id}-rough`, false) : undefined,
    ]).then(([map, normalMap, roughnessMap]) => {
      // las coordenadas de las piezas están en metros: la repetición lleva la foto a su medida real
      const k = READABLE[id] ?? 1;
      const relief = e.relief ?? e.size;
      map?.repeat.set(1 / (e.size[0] * k), 1 / (e.size[1] * k));
      normalMap?.repeat.set(1 / (relief[0] * k), 1 / (relief[1] * k));
      const rough = e.rough ?? relief;
      roughnessMap?.repeat.set(1 / (rough[0] * k), 1 / (rough[1] * k));
      return { map, normalMap, roughnessMap };
    });
    // si una textura no llega, el material se queda con su color liso: nunca negro
    p.catch(() => sets.delete(id));
    sets.set(id, p);
  }
  return p;
}

/**
 * Se cumple cuando terminaron de bajar (o fallaron) todas las fotos pedidas
 * hasta ahora: el visor espera esto para mostrar el mueble ya vestido, sin
 * un primer momento en colores lisos.
 */
export function photosSettled(): Promise<void> {
  const done = Promise.allSettled([...sets.values()]).then(() => undefined);
  // lo que se pidió para después (la decoración) arranca cuando el mueble ya está a la vista
  void done.then(() => setTimeout(releaseLater, LATER_DELAY_MS));
  return done;
}

/**
 * Las texturas de la decoración (la ropa del placard, la ropa de cama, los
 * almohadones de adorno, las alfombras) no hacen falta para ver el mueble:
 * se piden recién cuando el mueble ya apareció (cuando se cumple el primer
 * `photosSettled`, más un respiro), y mientras tanto esas piezas se ven con su
 * color liso. Así lo que baja hasta que aparece el mueble es solo lo del
 * mueble. Si nadie espera las fotos (otra pantalla), arrancan igual a los
 * pocos segundos del primer pedido.
 */
const LATER_DELAY_MS = 600;
const LATER_FALLBACK_MS = 8000;
let releaseLater: () => void = () => {};
let laterFallback = false;
const later: Promise<void> = typeof window === "undefined" ? Promise.resolve() : new Promise((r) => (releaseLater = r));

/** como `photoSet`, pero para lo que puede esperar a que el mueble ya se vea */
export function photoSetLater(id: PhotoId): Promise<PhotoSet> {
  if (!laterFallback && typeof window !== "undefined") {
    laterFallback = true;
    setTimeout(releaseLater, LATER_FALLBACK_MS);
  }
  return sets.has(id) ? photoSet(id) : later.then(() => photoSet(id));
}

/**
 * El color por el que hay que multiplicar la foto para que su promedio quede
 * en el color pedido: así la chapa de nogal se ve del tono del catálogo.
 */
export function tintFor(id: PhotoId, target: string): THREE.Color {
  const avg = PHOTOS[id].average;
  const want = new THREE.Color(target);
  if (!avg) return want;
  const base = new THREE.Color().setRGB(avg[0] / 255, avg[1] / 255, avg[2] / 255, THREE.SRGBColorSpace);
  const clamp = (v: number) => Math.min(2.2, Math.max(0.05, v));
  return new THREE.Color(clamp(want.r / base.r), clamp(want.g / base.g), clamp(want.b / base.b));
}

/** el color promedio de una foto: lo que se ve mientras baja, y de lejos */
export function photoColor(id: PhotoId, fallback: string): THREE.Color {
  const avg = PHOTOS[id].average;
  return avg ? new THREE.Color().setRGB(avg[0] / 255, avg[1] / 255, avg[2] / 255, THREE.SRGBColorSpace) : new THREE.Color(fallback);
}

/** un número estable a partir de un texto: de dónde arranca la foto en cada pieza */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/**
 * Coordenadas de textura en metros, a la medida real de la pieza, con la veta
 * (la V) a lo largo de su lado más largo. Se escriben en la geometría, así
 * valen igual para el 3D rápido y para el modo foto.
 */
export function meterUvs(geometry: THREE.BufferGeometry, size: number[], key: string, origin?: number[]) {
  // va triángulo por triángulo: la geometría tiene que venir sin índice
  if (geometry.index) throw new Error("meterUvs necesita una geometría sin índice");
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const nor = geometry.getAttribute("normal") as THREE.BufferAttribute;
  if (!pos || !nor) return;
  const g = size[0] >= size[1] && size[0] >= size[2] ? 0 : size[1] >= size[2] ? 1 : 2;
  // con origen, la foto se toma de la posición en el mueble: frentes vecinos comparten la veta,
  // como si salieran de la misma placa. Sin origen, cada pieza arranca en un lugar distinto
  const ox = origin ? 0 : hash(key) * 3;
  const oy = origin ? 0 : hash(`${key}:y`) * 3;
  // y además puede salir de la placa dada vuelta: dos estantes iguales no muestran el mismo dibujo
  const mx = !origin && hash(`${key}:mx`) < 0.5 ? -1 : 1;
  const my = !origin && hash(`${key}:my`) < 0.5 ? -1 : 1;
  // se escribe sobre la que ya tiene si es de la misma medida: cambiar una medida no crea otra
  const prev = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  const reuse = !!prev && prev.count === pos.count && prev.itemSize === 2 && prev.array instanceof Float32Array;
  const uv = reuse ? (prev!.array as Float32Array) : new Float32Array(pos.count * 2);
  // la cara se elige por triángulo, no por vértice: en un canto redondeado un
  // triángulo con vértices proyectados en caras distintas estira la foto
  // entera en un hilo y el canto se ve con una costura clara punteada
  for (let t = 0; t + 2 < pos.count; t += 3) {
    const n = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      n[0] += nor.getX(t + k);
      n[1] += nor.getY(t + k);
      n[2] += nor.getZ(t + k);
    }
    const a = n.map(Math.abs);
    const face = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2;
    // los dos ejes de la cara; el que va con la veta queda en V
    const axes = [0, 1, 2].filter((x) => x !== face);
    const along = axes.includes(g) ? g : axes[1];
    const across = axes.find((x) => x !== along)!;
    for (let i = t; i < t + 3; i++) {
      const p = origin ? [pos.getX(i) + origin[0], pos.getY(i) + origin[1], pos.getZ(i) + origin[2]] : [pos.getX(i), pos.getY(i), pos.getZ(i)];
      uv[i * 2] = mx * p[across] + ox;
      uv[i * 2 + 1] = my * p[along] + oy;
    }
  }
  if (reuse) prev!.needsUpdate = true;
  else geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/**
 * Para lo que no tiene geometría propia (las paredes y la tarima, que son una
 * caja escalada): las coordenadas en metros se calculan en el shader.
 */
export function boxMapped<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      {
        vec3 sc = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
        vec3 p = position * sc;
        vec3 an = abs(normal);
        vec2 bu = (an.x >= an.y && an.x >= an.z) ? p.zy : (an.y >= an.z ? p.xz : p.xy);
        #ifdef USE_MAP
          vMapUv = (mapTransform * vec3(bu, 1.0)).xy;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = (normalMapTransform * vec3(bu, 1.0)).xy;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = (roughnessMapTransform * vec3(bu, 1.0)).xy;
        #endif
      }`,
    );
  };
  material.customProgramCacheKey = () => "box-meters";
  return material;
}

/**
 * Texturas de un píxel que no cambian nada (blanco, relieve plano, rugosidad
 * entera): las lleva un material que espera su foto para después, así su
 * programa ya se compila con los mapas puestos y cambiar el píxel por la foto
 * no compila nada en el momento en que llega.
 */
const blanks: Partial<Record<"map" | "normalMap" | "roughnessMap", THREE.DataTexture>> = {};
function blank(slot: "map" | "normalMap" | "roughnessMap"): THREE.DataTexture {
  let t = blanks[slot];
  if (!t) {
    const px = slot === "normalMap" ? [128, 128, 255, 255] : [255, 255, 255, 255];
    t = blanks[slot] = new THREE.DataTexture(new Uint8Array(px), 1, 1);
    if (slot === "map") t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
  }
  return t;
}

/**
 * Le pone a un material los mapas de una foto cuando terminan de bajar. Hasta
 * entonces se ve con su color liso, que ya es el del catálogo.
 *
 * `later`: la foto puede esperar a que el mueble ya se vea (ver
 * `photoSetLater`); mientras tanto el material lleva los píxeles neutros de
 * `blank`. `noMap`: solo el relieve y la rugosidad, sin el color de la foto
 * (una camisa lisa: de lejos el grano del color se ve como motas).
 */
export function dressWith<T extends THREE.MeshStandardMaterial>(material: T, id: PhotoId, opts: { tint?: THREE.Color; normalScale?: number; roughness?: number; project?: boolean; later?: boolean; noMap?: boolean } = {}): T {
  if (opts.project) boxMapped(material);
  if (opts.later && !sets.has(id)) {
    const maps = PHOTOS[id].maps;
    if (maps.includes("color") && !opts.noMap) material.map = blank("map");
    if (maps.includes("normal")) material.normalMap = blank("normalMap");
    if (maps.includes("roughness")) material.roughnessMap = blank("roughnessMap");
  }
  (opts.later ? photoSetLater(id) : photoSet(id))
    .then((set) => {
      if (set.map && !opts.noMap) material.map = set.map;
      if (set.normalMap) {
        material.normalMap = set.normalMap;
        material.normalScale.setScalar(opts.normalScale ?? 1);
      }
      if (set.roughnessMap) material.roughnessMap = set.roughnessMap;
      if (opts.roughness !== undefined) material.roughness = opts.roughness;
      if (opts.tint) material.color.copy(opts.tint);
      material.needsUpdate = true;
      version++;
    })
    .catch(() => {
      // sin la foto queda el color liso (con los píxeles neutros, que no cambian nada)
    });
  return material;
}
