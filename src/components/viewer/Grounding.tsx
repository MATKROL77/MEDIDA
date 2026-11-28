"use client";

/**
 * Sombra de apoyo: lo que hace que el mueble pise el piso en vez de flotar.
 *
 * Es la sombra que deja la luz pareja del ambiente debajo y alrededor de lo
 * que está cerca del piso, como en una foto de catálogo: una línea oscura y
 * corta justo donde el mueble toca (bajo cada pata, el zócalo o la base) y,
 * alrededor, una penumbra amplia y suave que se aclara con la altura. Se saca
 * mirando el mueble desde abajo (una cámara a ras del piso que apunta para
 * arriba y guarda qué tan cerca está cada cosa), se desenfoca dos veces, una
 * fina para el contacto y otra amplia para la penumbra, y se pinta sobre el piso.
 *
 * Es un truco del 3D rápido (`userData.fake`): en el modo foto la sombra de
 * verdad la calcula el trazado.
 *
 * Costo: mientras algo se mueve, un dibujo más del mueble por cuadro en un
 * mapa chico (512 px en calidad alta, 256 en la liviana) y seis pasadas de
 * desenfoque, cuatro de ellas sobre un mapa de la mitad. Con todo quieto se
 * refresca cada tanto y nada más.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

import type { Assembly } from "@/lib/assembly";

import { type SceneAnim, useSceneAnim } from "./anim";

const MM = 0.001;
/** hasta qué altura (m) algo oscurece el piso que tiene debajo: entra la tapa de una mesa */
const REACH = 0.9;
/** hasta qué distancia (m) algo oscurece la pared que tiene detrás: la tele, el mueble colgado */
const REACH_WALL = 0.45;
/** cuánto sobra el mapa alrededor del mueble (m): entran las puertas abiertas y el desenfoque */
const MARGIN = 0.95;
/** la cámara va apenas bajo el piso: lo que apoya justo en el piso no queda cortado */
const DROP = 0.01;
/** el desenfoque del contacto, en metros: corto, para que la línea bajo cada pata quede marcada */
const BLUR_CORE = [0.006, 0.014];
/** el de la penumbra, en metros, sobre el mapa de la mitad: amplia y sin bordes */
const BLUR_WIDE = [0.05, 0.1];
/**
 * cuánto oscurecen el contacto y la penumbra (antes de la intensidad general). En la pared la
 * penumbra pesa más: lo colgado no la toca, y es esa sombra la que lo despega del fondo
 */
const WEIGHTS = { floor: [0.92, 0.6], wall: [0.85, 0.85] } as const;
/** después de un cambio, la sombra se recalcula en cada cuadro durante este tiempo (ms) */
const ACTIVE_MS = 3200;
/** con todo quieto, cada cuántos cuadros se refresca (por lo que termina de bajar tarde) */
const IDLE_EVERY = 24;

const DEPTH_VERTEX = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
void main() {
  #include <batching_vertex>
  #include <begin_vertex>
  #include <project_vertex>
}`;
// la profundidad de una cámara sin perspectiva es la altura sobre el piso, de 0 a 1. Se guardan
// dos pesos: el del contacto (rojo), que solo cuenta a pocos centímetros del piso, y el de la
// penumbra (alfa), que se apaga despacio con la altura
const DEPTH_FRAGMENT = /* glsl */ `
void main() {
  float near = clamp(1.0 - gl_FragCoord.z, 0.0, 1.0);
  float n2 = near * near;
  float n4 = n2 * n2;
  gl_FragColor = vec4(n4 * n4 * n4, 0.0, 0.0, pow(near, 1.3));
}`;
const BLUR_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
// campana de 9 muestras en 5 lecturas, sobre los dos pesos a la vez
const BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform vec2 stride;
varying vec2 vUv;
void main() {
  vec4 a = texture2D(map, vUv) * 0.2270270270;
  a += (texture2D(map, vUv + stride * 1.3846153846) + texture2D(map, vUv - stride * 1.3846153846)) * 0.3162162162;
  a += (texture2D(map, vUv + stride * 3.2307692308) + texture2D(map, vUv - stride * 3.2307692308)) * 0.0702702703;
  gl_FragColor = a;
}`;
const SHADOW_VERTEX = /* glsl */ `
uniform vec2 flip;
varying vec2 vUv;
varying vec2 vPlane;
void main() {
  vPlane = uv;
  // el mapa se saca desde atrás del plano (desde abajo del piso, desde detrás de la pared):
  // una de sus coordenadas corre al revés que la del plano
  vUv = mix(uv, 1.0 - uv, flip);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
// el contacto y la penumbra se suman como dos sombras, y se apagan antes del borde del mapa
const SHADOW_FRAGMENT = /* glsl */ `
uniform sampler2D core;
uniform sampler2D wide;
uniform vec3 color;
uniform float opacity;
uniform vec2 weights;
uniform float clipV;
varying vec2 vUv;
varying vec2 vPlane;
void main() {
  // detrás de la pared del estudio no hay piso: la sombra no pasa al otro lado
  if (vPlane.y > clipV) discard;
  // el contacto se refuerza: bajo una pata fina el desenfoque lo diluye, y es justo lo que
  // tiene que quedar oscuro
  float c = (1.0 - pow(1.0 - texture2D(core, vUv).r, 4.0)) * weights.x;
  float w = texture2D(wide, vUv).a * weights.y;
  vec2 border = smoothstep(vec2(0.0), vec2(0.1), min(vUv, 1.0 - vUv));
  float a = (1.0 - (1.0 - c) * (1.0 - w)) * border.x * border.y * opacity;
  gl_FragColor = vec4(color, a);
  #include <colorspace_fragment>
}`;

/** algo se está moviendo: puertas, cajones, hojas o la vista explotada */
function moving(anim: SceneAnim): boolean {
  if (anim.open.v !== anim.open.target || anim.explode.v !== anim.explode.target) return true;
  for (const s of anim.drawers.values()) if (s.v !== s.target) return true;
  for (const s of anim.leaves.values()) if (s.v !== s.target) return true;
  return false;
}

type Props = {
  assembly: Assembly;
  /** calidad alta: mapa de 512 px; liviana, 256 */
  hq: boolean;
  /** qué tan oscura es la sombra bajo lo que toca el piso */
  strength: number;
  /**
   * dónde se pinta: en el piso, o en la pared del estudio detrás de lo colgado (la tele, un
   * mueble flotante), que sin esa sombra parecen pegados a un fondo y no colgados de una pared
   */
  plane?: "floor" | "wall";
};

export function Grounding({ assembly, hq, strength, plane = "floor" }: Props) {
  const wall = plane === "wall";
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const anim = useSceneAnim();
  const size = hq ? 512 : 256;

  const kit = useMemo(() => {
    const options = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, stencilBuffer: false };
    // el contacto, a toda resolución; la penumbra, en un mapa de la mitad (es borrosa: no hace falta más)
    const a = new THREE.WebGLRenderTarget(size, size, { ...options, depthBuffer: true });
    const b = new THREE.WebGLRenderTarget(size, size, { ...options, depthBuffer: false });
    const c = new THREE.WebGLRenderTarget(size / 2, size / 2, { ...options, depthBuffer: false });
    const d = new THREE.WebGLRenderTarget(size / 2, size / 2, { ...options, depthBuffer: false });
    const depth = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERTEX, fragmentShader: DEPTH_FRAGMENT, side: THREE.DoubleSide, blending: THREE.NoBlending });
    const blur = new THREE.ShaderMaterial({
      vertexShader: BLUR_VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      uniforms: { map: { value: null as THREE.Texture | null }, stride: { value: new THREE.Vector2() } },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    const quad = new FullScreenQuad(blur);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, (wall ? REACH_WALL : REACH) + DROP);
    // en el piso mira para arriba (lo de arriba de la imagen es el frente del mueble); en la
    // pared, desde atrás hacia el frente
    if (wall) camera.rotation.set(0, Math.PI, 0);
    else camera.rotation.set(Math.PI / 2, 0, 0);
    const shadow = new THREE.ShaderMaterial({
      vertexShader: SHADOW_VERTEX,
      fragmentShader: SHADOW_FRAGMENT,
      uniforms: {
        core: { value: a.texture },
        wide: { value: d.texture },
        // un marrón muy oscuro: sobre el beige, una sombra negra se ve sucia
        color: { value: new THREE.Color("#2a1d13") },
        opacity: { value: 0 },
        flip: { value: wall ? new THREE.Vector2(1, 0) : new THREE.Vector2(0, 1) },
        weights: { value: new THREE.Vector2(...WEIGHTS[plane]) },
        clipV: { value: 2 },
      },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    return { a, b, c, d, depth, blur, quad, camera, shadow, hidden: [] as THREE.Object3D[], clear: new THREE.Color() };
  }, [size, wall, plane]);
  useEffect(
    () => () => {
      kit.a.dispose();
      kit.b.dispose();
      kit.c.dispose();
      kit.d.dispose();
      kit.depth.dispose();
      kit.blur.dispose();
      kit.quad.dispose();
      kit.shadow.dispose();
    },
    [kit],
  );

  // el rectángulo que se mira: el mueble, lo que lo acompaña y un margen. `w` y `d` son el
  // ancho y el largo del plano (en la pared, el ancho y el alto); `at`, dónde va el plano
  const box = useMemo(() => {
    const { min, max } = assembly.bounds;
    const room = assembly.room ?? assembly.bounds;
    const x0 = Math.min(min[0], room.min[0]) * MM - MARGIN;
    const x1 = Math.max(max[0], room.max[0]) * MM + MARGIN;
    if (wall) {
      // la pared va donde la pone el ambiente: en el fondo de lo que tiene que entrar
      const y1 = Math.max(max[1], room.max[1]) * MM + MARGIN;
      return { x: (x0 + x1) / 2, z: y1 / 2, w: x1 - x0, d: y1, at: room.min[2] * MM, wallAt: room.min[2] * MM };
    }
    const z0 = Math.min(min[2], room.min[2]) * MM - MARGIN;
    const z1 = Math.max(max[2], room.max[2]) * MM + MARGIN;
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, at: 0, wallAt: room.min[2] * MM };
  }, [assembly, wall]);

  // lo que no hace sombra de apoyo: el ambiente, los trucos de luz, el vidrio
  const hide = useMemo(
    () => (o: THREE.Object3D) => {
      if (!o.visible || (o as THREE.Light).isLight) return;
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      const flags = material && !Array.isArray(material) ? material.userData : null;
      // las tandas (ver batching.ts) son un truco del 3D rápido, pero lo que dibujan sí apoya
      if ((o.userData.fake && !o.userData.batched) || o.userData.noContact || flags?.fake || flags?.noContact) {
        o.visible = false;
        kit.hidden.push(o);
      }
    },
    [kit],
  );

  const state = useRef({ last: 0, frame: 0, seen: 0, settle: 0 });
  const mesh = useRef<THREE.Mesh>(null);
  // cualquier cambio de la escena (una medida, abrir, despiezar) la deja activa un rato
  useEffect(() => {
    state.current.last = performance.now();
  });

  const camera = kit.camera;
  useEffect(() => {
    camera.left = -box.w / 2;
    camera.right = box.w / 2;
    camera.top = box.d / 2;
    camera.bottom = -box.d / 2;
    camera.updateProjectionMatrix();
    state.current.last = performance.now();
  }, [camera, box]);

  useFrame(() => {
    const st = state.current;
    st.frame++;
    // en la vista explotada las piezas vuelan: la sombra de apoyo se afloja
    // la de la pared va con la pared del estudio: con piso, la pared de verdad hace su sombra
    const on = wall ? anim.wall.v * (1 - anim.floor.v) : 1;
    kit.shadow.uniforms.opacity.value = strength * on * (1 - 0.6 * anim.explode.v);
    if (mesh.current) mesh.current.visible = on > 0.01;
    // en el piso, con la pared del estudio detrás: el plano corre hacia el fondo con la V
    // (girado para quedar acostado), así que la pared cae en V = 0,5 + (centro - pared) / largo
    if (!wall) kit.shadow.uniforms.clipV.value = anim.wall.v * (1 - anim.floor.v) > 0.5 ? 0.5 + (box.z - box.wallAt) / box.d : 2;
    // sin pared no se gasta un dibujo
    if (on < 0.01) return;
    // algo se movió desde el cuadro anterior (una pieza que llega, una medida): se cuenta en
    // cuadros y no en tiempo, así en un equipo lento la sombra no queda a mitad de camino
    if (anim.activeAt !== st.seen) {
      st.seen = anim.activeAt;
      st.settle = 4;
    }
    const active = performance.now() - st.last < ACTIVE_MS || moving(anim) || st.settle-- > 0;
    if (!active && st.frame % IDLE_EVERY !== 0) return;

    const target = gl.getRenderTarget();
    const alpha = gl.getClearAlpha();
    gl.getClearColor(kit.clear);
    const background = scene.background;
    const override = scene.overrideMaterial;
    const shadows = gl.shadowMap.autoUpdate;
    // este dibujo no tiene que gastar el pedido de rehacer los mapas de sombra: con piezas
    // escondidas saldrían mal, y el dibujo de verdad ya no los rehacería
    const pending = gl.shadowMap.needsUpdate;
    const autoClear = gl.autoClear;

    kit.hidden.length = 0;
    scene.traverse(hide);
    scene.background = null;
    scene.overrideMaterial = kit.depth;
    // los mapas de sombra de las luces no cambian por mirar desde abajo
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = false;
    gl.autoClear = true;
    gl.setClearColor(0x000000, 0);
    try {
      gl.setRenderTarget(kit.a);
      gl.render(scene, camera);
    } finally {
      scene.overrideMaterial = override;
      scene.background = background;
      gl.shadowMap.autoUpdate = shadows;
      gl.shadowMap.needsUpdate = pending;
      for (const o of kit.hidden) o.visible = true;
      kit.hidden.length = 0;
    }

    const u = kit.blur.uniforms;
    const pass = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
      u.map.value = from.texture;
      u.stride.value.set(x / box.w, y / box.d);
      gl.setRenderTarget(to);
      kit.quad.render(gl);
    };
    // el contacto: queda en `a`
    for (const r of BLUR_CORE) {
      pass(kit.a, kit.b, r, 0);
      pass(kit.b, kit.a, 0, r);
    }
    // la penumbra: del contacto pasa al mapa chico y se abre ahí; queda en `d`
    let from = kit.a;
    for (const r of BLUR_WIDE) {
      pass(from, kit.c, r, 0);
      pass(kit.c, kit.d, 0, r);
      from = kit.d;
    }

    gl.setRenderTarget(target);
    gl.setClearColor(kit.clear, alpha);
    gl.autoClear = autoClear;
  });

  if (wall)
    return (
      <group userData={{ fake: true }}>
        <primitive object={camera} position={[box.x, box.z, box.at - DROP]} />
        <mesh position={[box.x, box.z, box.at + 0.0012]} scale={[box.w, box.d, 1]} ref={mesh} material={kit.shadow} visible={false} renderOrder={1} raycast={() => null}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      </group>
    );
  return (
    <group userData={{ fake: true }}>
      <primitive object={camera} position={[box.x, -DROP, box.z]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[box.x, 0.0012, box.z]} scale={[box.w, box.d, 1]} material={kit.shadow} renderOrder={1} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}
