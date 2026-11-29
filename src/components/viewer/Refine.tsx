"use client";

/**
 * Refinado al quedar quieto. Cuando la escena deja de moverse (la señal de
 * quieto del `Sleeper`, ver @umbral/render-kit `stillness`), la imagen mejora
 * sola, según el nivel de calidad:
 *
 * - alta: el mismo trazado de rayos de "Realismo" (ver PhotoMode.tsx) arranca
 *   solo, con menos pasadas, y la foto aparece con un fundido sobre el 3D.
 * - media: acumulación de cuadros. Se dibujan unos cuadros más del 3D de
 *   siempre, cada uno con la cámara corrida una fracción de píxel, y se
 *   promedian: los cantos quedan sin serrucho y el granulado de las sombras
 *   suaves y de la oclusión se alisa. Cuesta lo que cuestan esos pocos cuadros.
 * - baja: nada.
 *
 * Cualquier toque, giro o cambio corta en el cuadro siguiente y vuelve el 3D de
 * siempre: cortar es soltar una bandera, sin armar ni liberar nada. Con
 * "Realismo" prendido manda el botón, como siempre: el refinado automático no
 * se mete. `?refino=0` en la dirección lo apaga (para comparar),
 * `?refino=<pasadas>` fija las pasadas del trazado y `?refino=traza<pasadas>`
 * usa el trazado en cualquier nivel (para medir en un equipo sin placa, donde
 * el nivel baja solo).
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

import { stillnessOf, type QualityLevel } from "@umbral/render-kit";

import { cameraPrint, fingerprint, photoCapable, type PhotoBus, PhotoMode, type PhotoStatus, setShown } from "./PhotoMode";

/** el trazado automático: menos pasadas que "Realismo", para que la foto llegue en segundos */
const AUTO_TRACE = { samples: 220, mobileSamples: 90, appearAt: 0.6, pixels: 1.2e6, mobilePixels: 4e5 } as const;
/** cuadros que se promedian en el nivel medio */
const ACCUMULATE = { frames: 16, mobileFrames: 8 } as const;
/** después de cortar, lo que hay que esperar para volver a arrancar solo */
const RESTART_MS = 250;

type Props = {
  level: QualityLevel;
  /** "Realismo" prendido: manda el botón */
  photoOn: boolean;
  bus: PhotoBus;
  onPhoto?: (status: PhotoStatus) => void;
  mobile: boolean;
  photoPixels?: number;
  photoSamples?: number;
};

/** ?refino=0 apaga el refinado; ?refino=N fija las pasadas del trazado automático; ?refino=trazaN lo usa en cualquier nivel */
function refineParam(): { samples: number | null; force: boolean } {
  const none = { samples: null, force: false };
  if (typeof window === "undefined") return none;
  const v = (new URLSearchParams(window.location.search).get("refino") ?? "").trim().toLowerCase();
  const force = v.startsWith("traza");
  const rest = force ? v.slice(5) : v;
  if (rest === "") return { samples: null, force };
  const n = Number(rest);
  return Number.isFinite(n) && n >= 0 ? { samples: Math.round(n), force } : none;
}

/**
 * Se lee al cargar el módulo (junto con el visor): el configurador reescribe la
 * dirección con ?c=… antes de que se monte el lienzo, y ahí el parámetro ya no está.
 */
const PARAM = refineParam();

export function Refine({ level, photoOn, bus, onPhoto, mobile, photoPixels, photoSamples }: Props) {
  const gl = useThree((s) => s.gl);
  const [capable] = useState(() => photoCapable(gl));
  const param = PARAM;
  const off = param.samples === 0;
  const traceAuto = !photoOn && !off && capable && (level === "alta" || param.force);
  // al apagar "Realismo" el cartel tiene que enterarse aunque el trazado siga, ahora solo
  const wasOn = useRef(photoOn);
  useEffect(() => {
    if (wasOn.current && !photoOn) onPhoto?.({ state: "off", progress: 0 });
    wasOn.current = photoOn;
  }, [photoOn, onPhoto]);

  const samples = photoOn ? (photoSamples ?? (mobile ? 160 : 420)) : (param.samples ?? (mobile ? AUTO_TRACE.mobileSamples : AUTO_TRACE.samples));
  const pixels = photoOn ? (photoPixels ?? (mobile ? 5e5 : 1.4e6)) : mobile ? AUTO_TRACE.mobilePixels : AUTO_TRACE.pixels;
  return (
    <>
      <PhotoMode
        enabled={photoOn || traceAuto}
        trigger={photoOn ? "self" : "still"}
        appearAt={AUTO_TRACE.appearAt}
        bus={bus}
        onStatus={photoOn ? onPhoto : undefined}
        maxPixels={pixels}
        samples={samples}
      />
      <Accumulate enabled={!photoOn && !off && !traceAuto && level === "media"} bus={bus} frames={mobile ? ACCUMULATE.mobileFrames : ACCUMULATE.frames} />
    </>
  );
}

/** pasa una textura al lienzo (o a otra) tal cual, o mezclada con la acumulada */
function blendMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { frame: { value: null }, acc: { value: null }, weight: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader:
      "uniform sampler2D frame; uniform sampler2D acc; uniform float weight; varying vec2 vUv;\n" +
      "void main() { vec4 f = texture2D(frame, vUv); gl_FragColor = weight >= 1.0 ? f : mix(texture2D(acc, vUv), f, weight); }",
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
}

/** la secuencia de Halton: puntos repartidos parejo dentro del píxel, sin amontonarse */
function halton(i: number, base: number) {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/**
 * Nivel medio: promedia unos cuadros del 3D de siempre, con la cámara corrida
 * una fracción de píxel en cada uno. El primero no se corre: es el mismo cuadro
 * que ya estaba en pantalla, así que no hay salto; después la imagen se va
 * alisando sola, que es su fundido.
 */
function Accumulate({ enabled, bus, frames }: { enabled: boolean; bus: PhotoBus; frames: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const st = useRef({ active: false, n: 0, done: false, sig: NaN, cam: NaN, size: "", poked: false, restartAt: 0, startedAt: 0, jittered: false });
  const gpu = useMemo(() => {
    const quad = new FullScreenQuad(blendMaterial());
    return { quad, frame: null as THREE.FramebufferTexture | null, acc: [] as THREE.WebGLRenderTarget[], flip: 0 };
  }, []);
  useEffect(
    () => () => {
      gpu.quad.dispose();
      (gpu.quad.material as THREE.Material).dispose();
      gpu.frame?.dispose();
      gpu.acc.forEach((t) => t.dispose());
    },
    [gpu],
  );

  useEffect(() => {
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
  }, [gl, invalidate]);

  const unjitter = () => {
    const s = st.current;
    if (!s.jittered) return;
    s.jittered = false;
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.clearViewOffset) cam.clearViewOffset();
  };

  const stop = () => {
    const s = st.current;
    s.poked = false;
    unjitter();
    if (!s.active) return;
    s.active = false;
    s.done = false;
    bus.busy = false;
    setShown(bus, false);
  };
  useEffect(() => {
    if (!enabled) stop();
  });
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const size = () => gl.getDrawingBufferSize(new THREE.Vector2());

  // antes del compositor: corre la cámara para el cuadro que viene
  useFrame(() => {
    const s = st.current;
    if (!enabled || !s.active || s.done) return;
    const cam = camera as THREE.PerspectiveCamera;
    if (!cam.setViewOffset) return;
    const buf = size();
    // el primero sin correr: es el cuadro que ya estaba en pantalla
    const jx = s.n === 0 ? 0 : halton(s.n, 2) - 0.5;
    const jy = s.n === 0 ? 0 : halton(s.n, 3) - 0.5;
    cam.setViewOffset(buf.x, buf.y, jx, jy, buf.x, buf.y);
    s.jittered = true;
  }, 0.5);

  // después del compositor: suma el cuadro a la acumulada y la pasa a pantalla
  useFrame(() => {
    const s = st.current;
    if (!enabled) return;
    const now = performance.now();
    const buf = size();
    if (s.active) {
      // la huella de la cámara no ve el corrimiento (es de la proyección, no de la posición)
      if (s.poked || cameraPrint(camera) !== s.cam || `${buf.x}x${buf.y}` !== s.size || fingerprint(scene) !== s.sig) {
        stop();
        s.restartAt = now + RESTART_MS;
        status({ state: "off", progress: 0, cancelledAt: now });
        invalidate();
        return;
      }
      if (!s.done) {
        // el cuadro que el compositor acaba de dibujar, a la acumulada
        const prev = gl.getRenderTarget();
        gl.setRenderTarget(null);
        gl.copyFramebufferToTexture(gpu.frame!);
        const m = gpu.quad.material as THREE.ShaderMaterial;
        const from = gpu.acc[gpu.flip];
        const to = gpu.acc[1 - gpu.flip];
        m.uniforms.frame.value = gpu.frame;
        m.uniforms.acc.value = from.texture;
        m.uniforms.weight.value = 1 / (s.n + 1);
        gl.setRenderTarget(to);
        gpu.quad.render(gl);
        gpu.flip = 1 - gpu.flip;
        gl.setRenderTarget(prev);
        s.n++;
        if (s.n >= frames) {
          s.done = true;
          unjitter();
          // lo que queda en pantalla es la acumulada: el compositor ya no hace falta
          setShown(bus, true);
        }
      }
      present();
      status({ state: s.done ? "done" : "rendering", progress: s.n / frames, shownAt: s.done ? now : undefined });
      if (!s.done) invalidate();
      return;
    }
    if (!stillnessOf(gl).quiet) return;
    if (now < s.restartAt) {
      invalidate();
      return;
    }
    // arranca: el cuadro de este momento (sin correr) es el primero de la acumulada
    s.sig = fingerprint(scene);
    s.cam = cameraPrint(camera);
    s.size = `${buf.x}x${buf.y}`;
    if (!gpu.frame || gpu.frame.image.width !== buf.x || gpu.frame.image.height !== buf.y) {
      gpu.frame?.dispose();
      gpu.acc.forEach((t) => t.dispose());
      gpu.frame = new THREE.FramebufferTexture(buf.x, buf.y);
      // en media precisión: con 8 bits por canal, promediar deja escalones en los degradés
      gpu.acc = [0, 1].map(() => new THREE.WebGLRenderTarget(buf.x, buf.y, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    }
    s.active = true;
    s.done = false;
    s.n = 0;
    s.poked = false;
    s.startedAt = now;
    bus.busy = true;
    status({ state: "rendering", progress: 0, startedAt: now });
    invalidate();
  }, 2);

  /** la acumulada, al lienzo */
  const present = () => {
    const m = gpu.quad.material as THREE.ShaderMaterial;
    m.uniforms.frame.value = gpu.acc[gpu.flip].texture;
    m.uniforms.weight.value = 1;
    const prev = gl.getRenderTarget();
    const autoClear = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(null);
    gpu.quad.render(gl);
    gl.setRenderTarget(prev);
    gl.autoClear = autoClear;
    bus.draw = false;
  };

  return null;
}

type Status = { state: PhotoStatus["state"]; progress: number; startedAt?: number; shownAt?: number; cancelledAt?: number };
function status(r: Status) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { __medidaRefine?: Status & { mode?: string } };
  w.__medidaRefine = { ...(w.__medidaRefine ?? {}), mode: "accumulate", ...r };
}
