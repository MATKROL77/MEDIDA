"use client";

/**
 * Modo foto: cuando la escena se queda quieta, el mismo 3D se recalcula con
 * trazado de rayos (three-gpu-pathtracer). La luz rebota de verdad: la madera
 * tiñe el piso, los LED iluminan lo que tienen cerca y las sombras se abren
 * con la distancia, como en una foto. Se refina de a poco, sin trabar la
 * página, y apenas algo se mueve vuelve el 3D rápido.
 *
 * Lo que en el 3D rápido es un truco (la mancha de luz pintada bajo un LED, la
 * sombra de contacto, la caja de selección) lleva `userData.fake` y el trazado
 * no lo ve. Lo que solo existe para el trazado (las luces de área de los LED y
 * el softbox) lleva `userData.photoOnly` y el 3D rápido no lo dibuja.
 *
 * Anda de dos maneras (`trigger`):
 * - "self": el botón "Realismo". Mira solo si la escena se quedó quieta (una
 *   huella de lo que se ve, cuadro a cuadro) y mantiene el lienzo despierto.
 * - "still": el refinado automático del nivel alto (ver Refine.tsx). Arranca con
 *   la señal de quieto del `Sleeper` (ver @umbral/render-kit `stillness`), con
 *   el lienzo ya dormido: pide sus propios cuadros mientras calcula y deja de
 *   pedirlos al terminar. Mientras calcula el compositor de efectos no dibuja
 *   (la placa queda para el trazado): en pantalla queda el último cuadro del 3D,
 *   copiado, y sobre esa copia aparece la foto con un fundido. Un toque, un giro
 *   o un cambio lo corta en el cuadro siguiente.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { BVHWorker, DenoiseMaterial, WebGLPathTracer } from "three-gpu-pathtracer";

import { stillnessOf } from "@umbral/render-kit";

import { photoVersion } from "./photo";

export type PhotoStatus = {
  /** off: apagado; waiting: hay movimiento; rendering: refinando; done: terminado */
  state: "off" | "waiting" | "rendering" | "done";
  /** de 0 a 1 */
  progress: number;
};

/** avisa al compositor de efectos cuándo la foto tapa todo el lienzo: ahí deja de dibujar */
export type PhotoBus = {
  shown: boolean;
  /** alguien va a leer el lienzo en este cuadro (una captura): hay que dibujarlo */
  draw: boolean;
  /** el trazado está calculando: el medidor de rendimiento no tiene que leer esos cuadros */
  busy: boolean;
  listeners: Set<() => void>;
};

export function createPhotoBus(): PhotoBus {
  return { shown: false, draw: false, busy: false, listeners: new Set() };
}

export function setShown(bus: PhotoBus, shown: boolean) {
  if (bus.shown === shown) return;
  bus.shown = shown;
  bus.listeners.forEach((l) => l());
}

/** el equipo puede con el trazado: WebGL 2 con texturas de punto flotante */
export function photoCapable(gl: THREE.WebGLRenderer): boolean {
  const ctx = gl.getContext();
  return typeof WebGL2RenderingContext !== "undefined" && ctx instanceof WebGL2RenderingContext && !!ctx.getExtension("EXT_color_buffer_float");
}

/** cuánto tiene que estar quieta la escena (ms) antes de empezar */
const SCENE_QUIET = 500;
const CAMERA_QUIET = 220;
/**
 * En la foto, el relleno del ambiente baja y manda el softbox: así hay sombra
 * de apoyo y volumen, como en una foto de catálogo.
 */
const PHOTO_ENVIRONMENT = 0.7;

/**
 * Una huella numérica de todo lo que se ve: posiciones, medidas, opacidades,
 * colores e intensidades. Si cambia, algo se movió. Es entera (redondeada a
 * décimas de milímetro) para que un resorte que ya llegó no la siga moviendo.
 */
export function fingerprint(scene: THREE.Scene): number {
  let sum = 0;
  let i = 0;
  const add = (v: number) => {
    sum += Math.round(v * 1e4) * (1 + (i++ % 13));
  };
  scene.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    const light = o as THREE.Light;
    if (!mesh.isMesh && !light.isLight) return;
    const e = o.matrixWorld.elements;
    for (let k = 0; k < 15; k++) if (k % 4 !== 3) add(e[k]);
    if (light.isLight) {
      add(light.intensity);
      return;
    }
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (!m || Array.isArray(m)) return;
    add(m.opacity);
    add(m.visible ? 1 : 0);
    if (m.color) add(m.color.r + m.color.g * 3 + m.color.b * 7);
    if (m.emissiveIntensity !== undefined) add(m.emissiveIntensity);
  });
  add(scene.environmentIntensity);
  if (scene.background instanceof THREE.Color) add(scene.background.r + scene.background.g * 3 + scene.background.b * 7);
  return sum + photoVersion() * 1e9;
}

export function cameraPrint(camera: THREE.Camera): number {
  let sum = 0;
  camera.matrixWorld.elements.forEach((v, k) => (sum += Math.round(v * 1e4) * (k + 1)));
  const p = camera as THREE.PerspectiveCamera;
  return sum + Math.round((p.fov ?? 0) * 100) + Math.round((p.aspect ?? 0) * 1e4) * 31 + Math.round((p.zoom ?? 1) * 1e4) * 17;
}

type Props = {
  enabled: boolean;
  /** "self": el botón "Realismo"; "still": el refinado automático (arranca y corta con la señal de quieto) */
  trigger?: "self" | "still";
  /** en "still": desde qué parte de las muestras la foto empieza a tapar el 3D (0 a 1) */
  appearAt?: number;
  bus: PhotoBus;
  onStatus?: (s: PhotoStatus) => void;
  /** tope de píxeles calculados: en un teléfono, menos */
  maxPixels: number;
  /** muestras por píxel para dar la foto por terminada */
  samples: number;
};

/**
 * El trazado de rayos pesa varios cientos de KB: se baja recién la primera vez
 * que alguien prende "Realismo", no con cada configurador.
 */
let tracerLib: typeof import("three-gpu-pathtracer") | null = null;
let tracerLoad: Promise<void> | null = null;
function loadTracer(onFail: (err: unknown) => void) {
  tracerLoad ??= import("three-gpu-pathtracer").then((m) => {
    tracerLib = m;
  });
  tracerLoad.catch((err) => {
    tracerLoad = null;
    onFail(err);
  });
}

export function PhotoMode({ enabled, trigger = "self", appearAt = 0.85, bus, onStatus, maxPixels, samples }: Props) {
  const auto = trigger === "still";
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const st = useRef({
    pt: null as WebGLPathTracer | null,
    denoise: null as FullScreenQuad | null,
    failed: false,
    active: false,
    built: false,
    sceneDirty: true,
    camDirty: true,
    sceneSig: NaN,
    camSig: NaN,
    sceneAt: 0,
    camAt: 0,
    perFrame: 1,
    slow: 0,
    fast: 0,
    opacity: 0,
    reported: "",
    /** cuántas pasadas había la última vez que se pasó la foto a pantalla */
    drawn: -1,
    // del refinado automático ("still")
    /** la huella de la escena y de la cámara con que se armó el trazado */
    builtSig: NaN,
    builtCam: NaN,
    /** el tamaño del lienzo con que arrancó: si cambia, se corta */
    size: "",
    /** alguien tocó el lienzo o el teclado: se corta en el próximo cuadro */
    poked: false,
    /** después de cortar, no se vuelve a arrancar antes de esto (performance.now()) */
    restartAt: 0,
    /** se está armando la escena del trazado en segundo plano */
    building: false,
    /** la copia del último cuadro del 3D, para el fundido */
    snap: null as THREE.FramebufferTexture | null,
    /** el fundido es sobre la copia (solo en el refinado automático: con "Realismo" dibuja el compositor) */
    useSnap: false,
    snapQuad: null as FullScreenQuad | null,
    /** muestras pedidas a este armado (el de "Realismo" y el automático piden distinto) */
    want: samples,
    startedAt: 0,
    shownAt: 0,
  });
  const status = useRef(onStatus);
  status.current = onStatus;

  const report = (s: PhotoStatus) => {
    const key = `${s.state}:${Math.round(s.progress * 40)}`;
    if (st.current.reported === key) return;
    st.current.reported = key;
    status.current?.(s);
  };

  useEffect(
    () => () => {
      st.current.pt?.dispose();
      st.current.pt = null;
      st.current.snap?.dispose();
      st.current.snap = null;
      st.current.snapQuad?.dispose();
      (st.current.snapQuad?.material as THREE.Material | undefined)?.dispose();
      st.current.snapQuad = null;
      st.current.denoise?.dispose();
      (st.current.denoise?.material as THREE.Material | undefined)?.dispose();
      st.current.denoise = null;
      setShown(bus, false);
    },
    [bus],
  );

  // al pasar de "Realismo" al refinado automático (o al revés) se arranca de cero
  const stopRef = useRef(() => {});
  useEffect(() => {
    stopRef.current();
    st.current.restartAt = 0;
  }, [trigger]);

  // en el refinado automático, cualquier toque, rueda o tecla corta en el cuadro siguiente,
  // sin esperar a que se mueva la cámara
  useEffect(() => {
    if (!auto) return;
    const host = gl.domElement.parentElement?.parentElement ?? gl.domElement;
    const poke = () => {
      if (!st.current.active) return;
      st.current.poked = true;
      invalidate();
    };
    const opts = { passive: true } as const;
    const types = ["pointerdown", "wheel", "touchstart"] as const;
    for (const type of types) host.addEventListener(type, poke, opts);
    window.addEventListener("keydown", poke);
    return () => {
      for (const type of types) host.removeEventListener(type, poke);
      window.removeEventListener("keydown", poke);
    };
  }, [auto, gl, invalidate]);

  const stop = () => {
    const s = st.current;
    s.poked = false;
    s.useSnap = false;
    if (!s.active) return;
    s.active = false;
    s.drawn = -1;
    bus.busy = false;
    s.opacity = 0;
    s.pt?.reset();
    setShown(bus, false);
  };

  stopRef.current = stop;

  /** arma la escena del trazado: sin los trucos del 3D rápido y con las luces que solo existen para la foto */
  const build = (pt: WebGLPathTracer) => photoScene(() => pt.setScene(scene, camera));
  /** pone la escena como la ve el trazado mientras corre `fn` (y la deja como estaba) */
  const photoScene = <T,>(fn: () => T): T => {
    const hidden: THREE.Object3D[] = [];
    const shown: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (o.visible && (o.userData.fake || (mat && !Array.isArray(mat) && mat.userData.fake))) hidden.push(o);
      if (o.userData.photoOnly && !o.visible) shown.push(o);
    });
    hidden.forEach((o) => (o.visible = false));
    shown.forEach((o) => (o.visible = true));
    const environment = scene.environmentIntensity;
    scene.environmentIntensity = environment * PHOTO_ENVIRONMENT;
    try {
      return fn();
    } finally {
      hidden.forEach((o) => (o.visible = true));
      shown.forEach((o) => (o.visible = false));
      scene.environmentIntensity = environment;
    }
  };

  /** el trazado, armado una sola vez por lienzo (sirve para "Realismo" y para el refinado automático) */
  const ensureTracer = (): WebGLPathTracer | null => {
    const s = st.current;
    if (s.pt) return s.pt;
    if (!tracerLib) {
      // mientras baja, se ve el 3D de siempre
      loadTracer((err) => {
        console.warn("Modo foto no disponible", err);
      });
      return null;
    }
    const { WebGLPathTracer, DenoiseMaterial } = tracerLib;
    const pt = new WebGLPathTracer(gl);
    pt.rasterizeScene = false;
    pt.fadeDuration = 650;
    pt.renderDelay = 0;
    pt.bounces = 6;
    pt.filterGlossyFactor = 0.5;
    pt.tiles.set(2, 2);
    // al pasar a pantalla, un filtro que alisa el grano sin borronear los cantos:
    // fuerte en las primeras pasadas, casi nada cuando la foto ya está limpia
    const denoise = new FullScreenQuad(new DenoiseMaterial({ transparent: true, premultipliedAlpha: gl.getContextAttributes().premultipliedAlpha }));
    s.denoise = denoise;
    pt.renderToCanvasCallback = (target, renderer, quad) => {
      const opacity = (quad.material as THREE.ShaderMaterial & { opacity: number }).opacity;
      s.opacity = opacity;
      const m = denoise.material as DenoiseMaterial;
      const progress = Math.min(1, pt.samples / s.want);
      m.uniforms.map.value = target.texture;
      m.uniforms.opacity.value = opacity;
      m.uniforms.sigma.value = 1.2 + 3.3 * (1 - progress) ** 2;
      m.uniforms.kSigma.value = 1.2;
      m.uniforms.threshold.value = 0.06 - 0.03 * progress;
      m.blending = opacity < 1 ? THREE.NormalBlending : THREE.NoBlending;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      // en el refinado automático el compositor no dibuja: el fundido es sobre la copia del último cuadro
      if (opacity < 1 && s.useSnap) drawSnap(renderer);
      denoise.render(renderer);
      renderer.autoClear = autoClear;
    };
    s.pt = pt;
    return pt;
  };

  const drawSnap = (renderer: THREE.WebGLRenderer) => {
    const s = st.current;
    if (!s.snap || !s.snapQuad) return;
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    s.snapQuad.render(renderer);
    renderer.toneMapping = tone;
  };

  /** copia lo que hay en el lienzo (el cuadro que el compositor acaba de dibujar) */
  const takeSnap = () => {
    const s = st.current;
    const buf = gl.getDrawingBufferSize(new THREE.Vector2());
    if (!s.snap || s.snap.image.width !== buf.x || s.snap.image.height !== buf.y) {
      s.snap?.dispose();
      s.snap = new THREE.FramebufferTexture(buf.x, buf.y);
      s.snapQuad ??= new FullScreenQuad(copyMaterial());
      (s.snapQuad.material as THREE.ShaderMaterial).uniforms.map.value = s.snap;
    }
    const prev = gl.getRenderTarget();
    gl.setRenderTarget(null);
    gl.copyFramebufferToTexture(s.snap);
    gl.setRenderTarget(prev);
  };

  /** cuántas pasadas por cuadro: más si el equipo va holgado, menos si se traba */
  const pace = (dt: number) => {
    const s = st.current;
    if (dt < 1 / 50) s.fast++;
    else if (dt > 1 / 28) s.slow++;
    if (s.fast > 20) {
      s.perFrame = Math.min(4, s.perFrame + 1);
      s.fast = 0;
    }
    if (s.slow > 4) {
      s.perFrame = Math.max(1, s.perFrame - 1);
      s.slow = 0;
    }
  };

  /** calcula las pasadas de este cuadro y pasa la foto a pantalla cuando hace falta; devuelve si terminó */
  const trace = (pt: WebGLPathTracer, dt: number): boolean => {
    const s = st.current;
    // resolución: la del lienzo, con un tope de píxeles
    const buf = gl.getDrawingBufferSize(new THREE.Vector2());
    pt.renderScale = Math.min(1, Math.sqrt(maxPixels / Math.max(1, buf.x * buf.y)));
    pace(dt);
    const done = pt.samples >= s.want;
    pt.pausePathTracing = done;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    try {
      for (let k = 0; k < (done ? 1 : s.perFrame); k++) {
        // a pantalla solo cuando hay una pasada entera nueva, durante el fundido, o si
        // alguien lee el lienzo: lo dibujado queda en pantalla hasta el próximo cuadro
        const last = k === (done ? 0 : s.perFrame - 1);
        const fresh = Math.floor(pt.samples) !== s.drawn;
        pt.renderToCanvas = last && (fresh || s.opacity < 1 || !bus.shown || bus.draw);
        // antes de que aparezca la foto no se dibuja nada: queda el último cuadro del 3D
        if (auto && s.opacity <= 0 && pt.samples < pt.minSamples) {
          if (last && bus.draw) drawSnap(gl);
          pt.renderToCanvas = false;
        }
        pt.renderSample();
        if (pt.renderToCanvas) s.drawn = Math.floor(pt.samples);
      }
    } finally {
      gl.toneMapping = THREE.NoToneMapping;
      pt.renderToCanvas = true;
      bus.draw = false;
    }
    return done;
  };

  useFrame((_, dt) => {
    const s = st.current;
    if (!enabled || s.failed) {
      stop();
      report({ state: "off", progress: 0 });
      return;
    }
    if (auto) {
      autoFrame(dt);
      return;
    }
    // con el compositor apagado nadie más actualiza las matrices
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    const now = performance.now();
    const sig = fingerprint(scene);
    const cam = cameraPrint(camera);
    if (sig !== s.sceneSig) {
      s.sceneSig = sig;
      s.sceneAt = now;
      s.sceneDirty = true;
    }
    if (cam !== s.camSig) {
      s.camSig = cam;
      s.camAt = now;
      s.camDirty = true;
    }
    if (now - s.sceneAt < SCENE_QUIET || now - s.camAt < CAMERA_QUIET) {
      stop();
      report({ state: "waiting", progress: 0 });
      return;
    }

    if (!s.active) {
      try {
        const pt = ensureTracer();
        if (!pt || s.building) {
          report({ state: "waiting", progress: 0 });
          return;
        }
        // sin grano: la foto tapa el 3D recién cuando tiene casi todas sus pasadas;
        // hasta ahí se ve el 3D de siempre con el porcentaje calculado
        s.want = samples;
        pt.minSamples = Math.max(6, Math.floor(samples * 0.85));
        if (s.sceneDirty || !s.built) {
          build(pt);
          s.built = true;
          s.builtSig = s.sceneSig;
        } else if (s.camDirty) pt.updateCamera();
        else pt.reset();
        s.builtCam = s.camSig;
        s.sceneDirty = false;
        s.camDirty = false;
        pt.pausePathTracing = false;
        s.active = true;
        bus.busy = true;
      } catch (err) {
        // si el equipo no puede, queda el 3D rápido y no se vuelve a intentar
        console.warn("Modo foto no disponible", err);
        s.failed = true;
        stop();
        return;
      }
    }

    const pt = s.pt!;
    const done = trace(pt, dt);
    if (s.opacity >= 1) setShown(bus, true);
    report({ state: done ? "done" : "rendering", progress: Math.min(1, pt.samples / samples) });
  }, 2);

  /** el refinado automático: arranca con la señal de quieto y corta con cualquier cambio */
  const autoFrame = (dt: number) => {
    const s = st.current;
    const quiet = stillnessOf(gl).quiet;
    const now = performance.now();
    if (s.active) {
      // ¿cambió algo? un toque, la cámara, lo que se ve o el tamaño del lienzo
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      const buf = gl.getDrawingBufferSize(new THREE.Vector2());
      if (s.poked || cameraPrint(camera) !== s.builtCam || `${buf.x}x${buf.y}` !== s.size || fingerprint(scene) !== s.builtSig) {
        stop();
        s.restartAt = now + RESTART_MS;
        refineStatus({ state: "off", progress: 0, cancelledAt: now });
        // el compositor vuelve en el cuadro siguiente; hasta ahí queda lo que había en pantalla
        invalidate();
        return;
      }
      const pt = s.pt!;
      const done = trace(pt, dt);
      if (s.opacity >= 1 && !s.shownAt) {
        s.shownAt = now;
      }
      const progress = Math.min(1, pt.samples / s.want);
      refineStatus({ state: done ? "done" : "rendering", progress, shownAt: s.shownAt || undefined });
      // dormido, el lienzo solo dibuja si alguien lo pide: mientras falten pasadas, se piden
      if (!done || s.opacity < 1) invalidate();
      return;
    }
    if (!quiet) return;
    if (s.building) return;
    if (now < s.restartAt) {
      invalidate();
      return;
    }
    try {
      const pt = ensureTracer();
      if (!pt) {
        // cuando termine de bajar, un cuadro para arrancar
        void tracerLoad?.then(() => invalidate());
        return;
      }
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      const sig = fingerprint(scene);
      const cam = cameraPrint(camera);
      const buf = gl.getDrawingBufferSize(new THREE.Vector2());
      s.want = samples;
      // nunca más que las pasadas pedidas: con pocas (para medir) la foto tiene que llegar a aparecer
      pt.minSamples = Math.min(samples, Math.max(4, Math.floor(samples * appearAt)));
      s.startedAt = now;
      s.shownAt = 0;
      if (sig !== s.builtSig || !s.built) {
        s.building = true;
        refineStatus({ state: "waiting", progress: 0, startedAt: now });
        const ready = () => {
          s.building = false;
          s.built = true;
          s.builtSig = sig;
          s.builtCam = cam;
          // si mientras se armaba algo cambió, se arranca de nuevo con la señal siguiente
          invalidate();
        };
        buildAsync(pt).then(ready, (err) => {
          s.building = false;
          console.warn("Modo foto no disponible", err);
          s.failed = true;
        });
        return;
      }
      if (cam !== s.builtCam) {
        pt.updateCamera();
        s.builtCam = cam;
      } else pt.reset();
      takeSnap();
      s.useSnap = true;
      s.size = `${buf.x}x${buf.y}`;
      s.poked = false;
      pt.pausePathTracing = false;
      s.active = true;
      bus.busy = true;
      s.opacity = 0;
      // la placa queda para el trazado: el compositor no dibuja y en pantalla queda la copia
      setShown(bus, true);
      refineStatus({ state: "rendering", progress: 0, startedAt: now });
      invalidate();
    } catch (err) {
      console.warn("Modo foto no disponible", err);
      s.failed = true;
      stop();
    }
  };

  /**
   * Arma la escena del trazado sin trabar la página: el árbol de búsqueda de
   * rayos (BVH) se calcula en otro hilo. Si el navegador no puede, se arma acá.
   */
  const buildAsync = async (pt: WebGLPathTracer) => {
    const worker = await bvhWorker();
    if (!worker) {
      build(pt);
      return;
    }
    pt.setBVHWorker(worker);
    const pending = photoScene(() => pt.setSceneAsync(scene, camera));
    await pending;
    // las luces y el ambiente se leen al terminar: se vuelven a leer como los ve la foto
    photoScene(() => {
      pt.updateEnvironment();
      pt.updateLights();
    });
  };

  return null;
}

/** después de cortar, lo que hay que esperar para volver a arrancar solo */
const RESTART_MS = 250;

type RefineStatus = { state: PhotoStatus["state"]; progress: number; startedAt?: number; shownAt?: number; cancelledAt?: number };
/** para medir: cómo va el refinado automático (no se muestra en la interfaz) */
export function refineStatus(r: RefineStatus) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __medidaRefine?: RefineStatus & { mode?: string } };
  w.__medidaRefine = { ...(w.__medidaRefine ?? {}), mode: "trace", ...r };
}

/** el hilo que arma el BVH: uno para toda la página, y solo si hace falta */
let worker: Promise<BVHWorker | null> | null = null;
function bvhWorker() {
  worker ??= (
    // three-mesh-bvh no publica los tipos del hilo
    import(/* webpackChunkName: "bvh-worker" */ "three-mesh-bvh/src/workers/GenerateMeshBVHWorker.js" as string) as Promise<{ GenerateMeshBVHWorker: new () => BVHWorker }>
  )
    .then((m) => new m.GenerateMeshBVHWorker())
    .catch(() => null);
  return worker;
}

/** pasa una textura tal cual al lienzo: sin curva de tonos ni conversión de color */
function copyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: null } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: "uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }",
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
}
