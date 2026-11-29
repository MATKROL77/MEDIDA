import * as THREE from "three";
import type { Part } from "@/lib/assembly";
import { AIR_REACH, END, GATE, HALO_REACH, SOFT, washMesh } from "@/lib/led";

/**
 * La luz de las tiras LED en el 3D rápido: un material que calcula, en cada
 * píxel de las caras de un hueco, cuánta luz le llega desde la tira (la misma
 * cuenta que `irradiance` en `lib/led.ts`) y multiplica lo que hay debajo. Un
 * nogal alumbrado es un nogal más claro y apenas más cálido; una melamina
 * blanca llega a brillar. No hay luces de verdad: no encarece el sombreado del
 * resto del mueble, y son un rectángulo o dos por tira.
 *
 * Es un truco del 3D rápido (`userData.fake`): el trazado de rayos no lo ve,
 * ahí cada tira es una luz de área.
 *
 * Por qué no luces de área (`RectAreaLight`) en el 3D rápido: three escribe la
 * cantidad de luces dentro de cada programa, así que agregar o sacar un módulo
 * con luz (o prenderlas) recompila todos los materiales del mueble, con cuadros
 * de cientos de milisegundos; y cada luz se paga en cada píxel de cada material
 * iluminado (un placard en L lleva decenas de tiras). Sin sombras, además, la
 * luz de una tira pasaría a través de los estantes. El lavado cuesta un dibujo
 * por mueble (todas las tiras van en tanda) y no cambia ningún programa.
 */

const MM = 0.001;

/**
 * cuánto aclara la luz lo que toca, por unidad de luz que llega. Con 0,26 la luz
 * casi no se notaba sobre las maderas oscuras (el nicho de nogal de un respaldo
 * o de un mueble de TV se veía igual prendido que apagado)
 */
const GAIN = 0.35;
/**
 * la cortina: lo que la tira alumbra en el aire del hueco, o sea la ropa y los
 * objetos que se ven por la boca. Con las luces prendidas el ambiente baja a la
 * mitad (`DUSK` en Scene.tsx): con 0,06 la ropa quedaba más oscura que con las
 * luces apagadas, como si la tira no la tocara. Con 0,16, junto a la tira sale
 * más clara que de día y a medio metro, apenas más oscura: la luz cae de arriba
 */
const AIR_GAIN = 0.16;
/** el resplandor del difusor sobre la placa que lleva la tira, pegado al perfil */
const HALO_GAIN = 1.6;
/** tope de cuánto se aclara una placa pegada a la tira: no se quema (la curva neutra aprieta el resto) */
const CEILING = 2;

const VERTEX = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
attribute vec3 rel;
attribute vec4 aim;
attribute vec4 edge;
attribute float span;
varying vec3 vRel;
varying vec4 vAim;
varying vec4 vEdge;
varying vec2 vUv;
varying float vSpan;
void main() {
  vRel = rel;
  vAim = aim;
  vEdge = edge;
  vUv = uv;
  vSpan = span;
  // dibujada en tanda con las demás luces (ver batching.ts): cada una con su lugar
  #include <batching_vertex>
  vec4 p = vec4(position, 1.0);
  #ifdef USE_BATCHING
    p = batchingMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 tint;
uniform float strength;
varying vec3 vRel;
varying vec4 vAim;
varying vec4 vEdge;
varying vec2 vUv;
varying float vSpan;

// apaga la luz hacia un borde abierto: f es el ancho del apagado, t la distancia al borde
float fade(float f, float t) {
  return f > 0.0 ? smoothstep(0.0, f, t) : 1.0;
}
void main() {
  // del plano de la tira para atrás no llega luz; el difusor asoma, así que no corta en seco
  float gate = smoothstep(0.0, ${GATE.toFixed(4)}, -vRel.y);
  float u1 = -vRel.x;
  float u2 = vSpan - vRel.x;
  float e;
  if (vAim.w > 1.5) {
    // la placa que lleva la tira: el resplandor del difusor, pegado al perfil
    float r = sqrt(vRel.z * vRel.z + ${(HALO_REACH * HALO_REACH).toFixed(8)});
    e = (atan(u2 / r) - atan(u1 / r)) * ${(HALO_REACH / Math.PI).toFixed(6)} / r * ${HALO_GAIN.toFixed(4)};
  } else if (vAim.w > 0.5) {
    // la cortina: la luz que cruza el aire del hueco
    float r = sqrt(vRel.y * vRel.y + ${(AIR_REACH * AIR_REACH).toFixed(6)});
    e = gate * (atan(u2 / r) - atan(u1 / r)) / r * ${AIR_GAIN.toFixed(4)};
  } else {
    float r2 = vRel.y * vRel.y + vRel.z * vRel.z + ${(SOFT * SOFT).toFixed(6)};
    float a = -(vAim.y * vRel.y + vAim.z * vRel.z);
    float d1 = sqrt(r2 + u1 * u1);
    float d2 = sqrt(r2 + u2 * u2);
    e = gate * (a * (u2 / d2 - u1 / d1) / r2 + ${END.toFixed(3)} * vAim.x * (1.0 / d1 - 1.0 / d2)) * ${GAIN.toFixed(4)};
  }
  e = max(e, 0.0) * fade(vEdge.x, vUv.x) * fade(vEdge.y, 1.0 - vUv.x) * fade(vEdge.z, vUv.y) * fade(vEdge.w, 1.0 - vUv.y);
  // cerca de la tira la luz se aprieta en vez de quemar. Sin grano: la escena se dibuja en
  // un búfer de medio flotante (el del compositor), el degradé no hace escalones antes del final
  float lift = ${CEILING.toFixed(2)} * (1.0 - exp(-e / ${CEILING.toFixed(2)}));
  gl_FragColor = vec4(tint * lift * strength, 1.0);
}
`;

export type WashMaterial = THREE.ShaderMaterial & { uniforms: { tint: { value: THREE.Color }; strength: { value: number } } };

/** el material de la luz: lo que dibuja se multiplica por lo que hay debajo y se le suma */
export function createWashMaterial(): WashMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color("#ffffff") }, strength: { value: 0 } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  }) as WashMaterial;
  m.userData.fake = true;
  // sabe dibujarse en tanda: todas las luces de un mueble van en un solo dibujo
  m.userData.batchable = true;
  return m;
}

const washes = new WeakMap<object, WashMaterial>();
/** un material de luz por juego de materiales: cada escena prende y apaga las suyas */
export function washMaterial(kit: object): WashMaterial {
  let m = washes.get(kit);
  if (!m) {
    m = createWashMaterial();
    washes.set(kit, m);
  }
  return m;
}

/**
 * La malla de la luz de una tira, en metros, centrada en la caja del hueco.
 * Con `g`, escribe sobre esa misma geometría si tiene la misma cantidad de
 * caras (lo normal al cambiar una medida): no crea otra.
 */
export function updateWashGeometry(g: THREE.BufferGeometry | null, part: Part): THREE.BufferGeometry | null {
  if (!part.wash) {
    g?.dispose();
    return null;
  }
  const mesh = washMesh(part.size, part.wash);
  const count = mesh.position.length / 3;
  if (g && (g.getAttribute("position").count !== count || g.index?.count !== mesh.index.length)) {
    g.dispose();
    g = null;
  }
  const data: [string, number[], number, number][] = [
    ["position", mesh.position, 3, MM],
    ["rel", mesh.rel, 3, 1],
    ["aim", mesh.aim, 4, 1],
    ["edge", mesh.edge, 4, 1],
    ["span", mesh.span, 1, 1],
    ["uv", mesh.uv, 2, 1],
  ];
  if (!g) {
    g = new THREE.BufferGeometry();
    for (const [name, values, size, k] of data) g.setAttribute(name, new THREE.Float32BufferAttribute(k === 1 ? values : values.map((v) => v * k), size));
    g.setIndex(mesh.index);
    return g;
  }
  for (const [name, values, , k] of data) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const out = a.array as Float32Array;
    for (let i = 0; i < values.length; i++) out[i] = values[i] * k;
    a.needsUpdate = true;
  }
  const index = g.index!;
  (index.array as Uint16Array | Uint32Array).set(mesh.index);
  index.needsUpdate = true;
  g.boundingBox = null;
  g.boundingSphere = null;
  g.userData.rev = ((g.userData.rev as number | undefined) ?? 0) + 1;
  return g;
}

/** la malla de la luz de una tira, nueva */
export function washGeometry(part: Part): THREE.BufferGeometry | null {
  return updateWashGeometry(null, part);
}

/**
 * El perfil de una tira: un canal de aluminio y, del lado que alumbra, el
 * difusor opalino, que es lo que brilla. Las dos formas ocupan una caja de
 * 1 × 1 × 1 que el 3D estira a la medida de la tira; hay un juego por
 * orientación (acostada a lo ancho, acostada a lo hondo, parada mirando a un
 * lado o al otro), compartido entre todas las tiras.
 */
export type StripShape = { channel: THREE.BufferGeometry; diffuser: THREE.BufferGeometry };
const shapes = new Map<string, StripShape>();
/** qué parte del alto de la tira es el canal de aluminio; el resto es el difusor */
const CHANNEL = 0.24;
/** el difusor es apenas más angosto que el canal: asoma la pestaña de aluminio */
const LENS = 0.84;

export function stripOrientation(part: Part): "x" | "z" | "y+" | "y-" {
  const [sx, sy, sz] = part.size;
  if (sy > sx && sy > sz) return /L$/.test(part.id) ? "y+" : "y-";
  return sx >= sz ? "x" : "z";
}

export function stripShape(orientation: "x" | "z" | "y+" | "y-"): StripShape {
  const cached = shapes.get(orientation);
  if (cached) return cached;
  // de base: la tira corre en x y alumbra hacia abajo
  const channel = new THREE.BoxGeometry(1, CHANNEL, 1);
  channel.translate(0, 0.5 - CHANNEL / 2, 0);
  // medio caño acostado: la parte redonda hacia abajo
  const diffuser = new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1, false, Math.PI / 2, Math.PI);
  diffuser.rotateZ(Math.PI / 2);
  diffuser.rotateX(-Math.PI / 2);
  fit(diffuser);
  diffuser.scale(1, 1 - CHANNEL, LENS);
  diffuser.translate(0, -CHANNEL / 2, 0);
  for (const g of [channel, diffuser]) {
    if (orientation === "z") g.rotateY(Math.PI / 2);
    // parada: el largo en y, la luz hacia +x o hacia −x
    else if (orientation === "y+") g.rotateZ(Math.PI / 2);
    else if (orientation === "y-") g.rotateZ(-Math.PI / 2);
  }
  const shape = { channel, diffuser };
  shapes.set(orientation, shape);
  return shape;
}

/** lleva una geometría a ocupar justo la caja de 1 × 1 × 1 centrada en el origen */
function fit(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const size = b.getSize(new THREE.Vector3());
  const center = b.getCenter(new THREE.Vector3());
  g.translate(-center.x, -center.y, -center.z);
  g.scale(1 / Math.max(size.x, 1e-6), 1 / Math.max(size.y, 1e-6), 1 / Math.max(size.z, 1e-6));
}
