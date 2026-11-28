/**
 * Precompilado de shaders y subida de texturas por adelantado.
 *
 * La primera vez que la placa dibuja un material, three.js compila su
 * programa de shader, y la primera vez que dibuja una textura, la sube. Las
 * dos cosas traban el hilo principal decenas o cientos de milisegundos: es el
 * tirón de "la primera vez que abro la puerta", "la primera vez que prendo la
 * luz", "la primera vez que paso a nogal". Acá se hace antes, cuando nadie
 * está mirando.
 *
 * Un detalle que no se ve: el programa depende de dónde se dibuja. Con
 * post-procesado la escena se dibuja en una textura intermedia (en espacio de
 * color lineal) y no en la pantalla (sRGB): precompilar contra la pantalla
 * compila otra variante, que después no se usa. Por eso `offscreen` (el valor
 * por defecto) compila contra una textura de 1×1.
 */

import * as THREE from "three";

let target: THREE.WebGLRenderTarget | null = null;
function offscreenTarget(): THREE.WebGLRenderTarget {
  if (!target) target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
  return target;
}

type CompileOptions = {
  /** true: como se dibuja con post-procesado (textura intermedia, color lineal); false: directo a la pantalla */
  offscreen?: boolean;
};

/**
 * Compila los programas de todo lo que cuelga de `root` (visible o no) con la
 * luz y el ambiente de `scene`, en paralelo si la placa lo permite
 * (KHR_parallel_shader_compile). Se cumple cuando se pueden usar sin esperar.
 */
export function compileScene(gl: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, opts: CompileOptions = {}): Promise<void> {
  const prev = gl.getRenderTarget();
  if (opts.offscreen !== false) gl.setRenderTarget(offscreenTarget());
  let wait: Promise<unknown>;
  try {
    wait = gl.compileAsync(root, camera, root === scene ? null : scene);
  } finally {
    gl.setRenderTarget(prev);
  }
  return wait.then(() => undefined);
}

let probe: THREE.BufferGeometry | null = null;

/**
 * Compila materiales que todavía no están en la escena (otra terminación del
 * selector, otra tela), cada uno sobre una caja de prueba que no se agrega a
 * nada. Sirve para lo que se va a mostrar después: cuando aparezca, su
 * programa ya está hecho.
 *
 * Ojo: un programa se libera cuando se liberan todos los materiales que lo
 * usan. El que llama tiene que mantener vivos estos materiales (o alguno igual)
 * para que el trabajo no se pierda.
 */
export function compileMaterials(gl: THREE.WebGLRenderer, materials: Iterable<THREE.Material>, camera: THREE.Camera, scene: THREE.Scene, opts: CompileOptions = {}): Promise<void> {
  // la caja de las piezas: posición, normal y coordenadas de textura (de eso también depende el programa)
  if (!probe) probe = new THREE.BoxGeometry(1, 1, 1);
  const group = new THREE.Group();
  for (const m of materials) group.add(new THREE.Mesh(probe, m));
  if (!group.children.length) return Promise.resolve();
  return compileScene(gl, group, camera, scene, opts);
}

/** las texturas comunes de un material (mapas de color, relieve, brillo...): no las de ambiente, que se preparan aparte */
export function texturesOf(material: THREE.Material): THREE.Texture[] {
  const out: THREE.Texture[] = [];
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    const t = value as THREE.Texture | null;
    if (t && t.isTexture && !(t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture && t.mapping === THREE.UVMapping) out.push(t);
  }
  return out;
}

/** los materiales que cuelgan de `root` */
export function materialsOf(root: THREE.Object3D): Set<THREE.Material> {
  const set = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) set.add(x);
  });
  return set;
}

const uploaded = new WeakSet<THREE.Texture>();

/**
 * Sube texturas a la placa (`renderer.initTexture`) antes de que se usen. La
 * imagen se decodifica primero fuera del hilo principal (`img.decode()`): si
 * no, la decodificación también cae en el cuadro que la usa.
 *
 * `budgetMs`: entre una y otra se cede el hilo (una tarea por textura), así
 * un toque de la persona no espera a que suban todas.
 */
export async function uploadTextures(gl: THREE.WebGLRenderer, textures: Iterable<THREE.Texture>, opts: { yieldBetween?: boolean } = {}): Promise<number> {
  let n = 0;
  for (const t of textures) {
    if (uploaded.has(t)) continue;
    const img = t.image as (HTMLImageElement & { decode?: () => Promise<void> }) | undefined;
    if (!img) continue;
    if (typeof HTMLImageElement !== "undefined" && img instanceof HTMLImageElement && img.decode) {
      try {
        await img.decode();
      } catch {
        // si no se puede decodificar aparte, se decodifica al subir
      }
    }
    gl.initTexture(t);
    uploaded.add(t);
    n++;
    if (opts.yieldBetween !== false) await new Promise((r) => setTimeout(r, 0));
  }
  return n;
}

/**
 * Un cuadro completo fuera de la pantalla: termina de subir a la placa las
 * geometrías y arma el mapa de sombras (sus programas incluidos) sin que nada
 * se vea. Sin llamar a los `useFrame`: lo que anima no avanza.
 */
export function renderOffscreen(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const prev = gl.getRenderTarget();
  const shadows = gl.shadowMap.needsUpdate;
  gl.setRenderTarget(offscreenTarget());
  gl.shadowMap.needsUpdate = true;
  try {
    gl.render(scene, camera);
  } finally {
    gl.setRenderTarget(prev);
    gl.shadowMap.needsUpdate = shadows;
  }
}
