"use client";

import { Edges, Environment, Lightformer, OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { compileMaterials, CompileGate, detectQuality, fitToBounds, installSoftShadows, parseLevel, QUALITY, QualityContext, RegressProbe, RegressWhileDragging, runWhenIdle, Sleeper, stepLevel, targetDpr, uploadTextures, Warmup, type DetectedQuality, type QualityLevel, type QualitySettings, type QualityState, type WarmupReport } from "@umbral/render-kit";
import { preloadPlan } from "@umbral/render-kit-interiors";

import { aspectReach } from "@/lib/framing";

import { Director, type RecorderHandle } from "./Director";
import { catalog } from "@/lib/catalog";
import { needsWall, type Assembly, type RunAssembly } from "@/lib/assembly";
import { DebugPerf } from "./DebugPerf";
import { ledHex, type WardrobeConfig } from "@/lib/model";

import { clampDt, DRAWER, FIRM, HEAVY, type SceneAnim, SceneAnimContext, SOFT, spring, springFor, SpringVec, step, useSceneAnim } from "./anim";
import { drawerGroupsOf, entranceOf, isCovered, leavesOf, overlaps, sweep } from "@/lib/motion";
import { createKit, disposeKit, frontMaterials, GLASS_OPACITY, type MaterialKit } from "./materials";
import { hiddenFaces } from "@/lib/gaps";
import { usePartBatcher } from "./batching";
import { MM, PartNode, Presence } from "./PartNode";
import type { FloorType } from "./constants";
import { Grounding } from "./Grounding";
import { washMaterial } from "./ledWash";
import { ExposureEffect } from "./grade";
import { createPhotoBus, photoCapable, type PhotoBus, type PhotoStatus } from "./PhotoMode";
import { Refine } from "./Refine";
import { bindPhotoRenderer, photoSet, photosSettled, releasePhotosLater, type PhotoId } from "./photo";
import { backdropColor, Room, type Walls } from "./Room";
import type { AmbientSpec } from "@/lib/ambient";

export type ViewName = "front" | "three" | "side" | "top" | "back";

export type ViewerProps = {
  config: WardrobeConfig;
  assembly: Assembly;
  selection: { run: number; module: number } | null;
  onSelect: (run: number, module: number) => void;
  open: boolean;
  xray: boolean;
  explode: boolean;
  lights: boolean;
  /** "studio": fondo liso; "floor": con piso; "room": piso y paredes */
  environment: { mode: "studio" | "floor" | "room"; wall: string; floor: FloorType };
  /** el ambiente que se arma con "Piso y paredes" (dormitorio si no se dice: el placard) */
  ambient?: AmbientSpec;
  view: { name: ViewName; nonce: number };
  onReady?: () => void;
  /** cuánto corrió el cliente cada hoja corrediza (mm); vacío = cerradas */
  leafOffsets: Record<string, number>;
  onLeaf?: (id: string) => void;
  /** se llena con una función que devuelve una captura del 3D (JPEG, data URL) */
  captureRef?: React.MutableRefObject<(() => Promise<string | null>) | null>;
  /**
   * false: sin vuelo de cámara ni armado escalonado al cargar. La landing lo usa
   * para que el 3D aparezca igual a la imagen fija que había antes.
   */
  intro?: boolean;
  /** cuánto puede mover la cámara la persona: todo, solo girar, o nada */
  orbit?: "full" | "rotate" | "none";
  /** vaivén lento de la cámara mientras nadie la toca */
  sway?: boolean;
  /** deja de dibujar: el visor salió de la pantalla */
  paused?: boolean;
  /** color del fondo liso */
  backdrop?: string;
  /** la cámara no sale de la habitación: no se ve el ambiente desde arriba ni desde atrás de las paredes */
  confine?: boolean;
  /** color del tapizado, para los muebles que lo llevan */
  fabric?: string;
  /** el tipo de tela: lino, pana o bouclé (cambia la trama y el brillo) */
  weave?: string;
  /** tope de resolución del lienzo */
  maxDpr?: number;
  /** encuadre: menos de 1 acerca la cámara (sin barras encima del visor sobra margen) */
  framing?: number;
  /** acercamiento que cambia en vivo: el visor del teléfono se achica al deslizar sin cambiar el tamaño del lienzo */
  zoom?: { current: number };
  /**
   * Qué parte del alto del lienzo se ve (1 = todo): el visor del teléfono,
   * achicado, muestra solo la franja del medio. Con esto el acercamiento en
   * vivo nunca deja un mueble alto cortado arriba y abajo.
   */
  visible?: { current: number };
  /** fija la calidad, como ?calidad= en la dirección; la herramienta de capturas la cambia en vivo */
  quality?: "alta" | "media" | "baja";
  /** cuenta los cuadros dibujados en window.__medidaFrames, para la herramienta de capturas */
  countFrames?: boolean;
  /** modo foto: con la escena quieta, el 3D se recalcula con trazado de rayos */
  photo?: boolean;
  onPhoto?: (status: PhotoStatus) => void;
  /** muestras por píxel y tope de píxeles del modo foto (la herramienta de capturas pide más) */
  photoSamples?: number;
  photoPixels?: number;
  /** el director del video: se llena con lo que hace falta para grabarlo cuadro a cuadro (ver Director.tsx) */
  recorder?: React.MutableRefObject<RecorderHandle | null>;
  /**
   * Mientras se graba el video: la medida del lienzo (px de pantalla), su
   * densidad (los px del video son medida × densidad) y la escala con que se
   * ve achicado dentro del visor.
   */
  recording?: { width: number; height: number; dpr: number; scale: number } | null;
};

/**
 * fondo liso de partida: un gris cálido claro, de la familia del beige de la
 * página. Más oscuro que una melamina blanca, para que un placard blanco se
 * despegue del fondo, y cálido para que la madera no se enfríe
 */
export const STUDIO_BACKDROP = "#e9e4dc";

/**
 * La luz del 3D rápido, como la de un planificador de muebles: mucha luz
 * pareja (la foto del estudio y un relleno de cielo y piso) para que los
 * blancos se lean blancos y los interiores se vean, y una luz principal suave
 * de costado, como de ventana, que da volumen y la sombra. `environment`, la
 * intensidad de la foto del estudio; `sky`, el relleno parejo; `key`, la luz
 * de ventana: la única luz directa y la única que hace sombra (cada luz
 * directa más se paga en cada píxel del mueble). Es la misma con paredes y
 * sobre fondo liso: el mueble no cambia de cara al cambiar de ambiente.
 */
const LIGHT = { environment: 0.72, sky: 1.15, key: 2.2 } as const;
/**
 * La curva de tonos y la exposición del 3D rápido. Neutra (la de Khronos para
 * mostrar productos): los colores salen como son y solo se aprietan los
 * brillos; una melamina blanca se lee blanca, sin quemarse.
 *
 * Se probó AgX (three la trae): con la misma luz, una melamina blanca a plena
 * luz sale gris (201 de 255 contra 239 con la neutra) y, si se sube la
 * exposición hasta que el blanco vuelva (×1,5), las maderas se lavan: un roble
 * pasa de (181, 142, 100) a (193, 171, 148) y un nogal, de (117, 80, 50) a
 * (156, 127, 107), lechoso. AgX está hecha para luces que se pasan mucho
 * (atardeceres, neones), no para mostrar el color de un material. Capturas en
 * la carpeta de la fase 2 (luz).
 */
const TONE = { mode: ToneMappingMode.NEUTRAL, exposure: 1 } as const;
/**
 * Cómo se gira la foto del estudio alrededor del mueble (del lado de la luz
 * principal; del otro, en espejo). Tal como viene, el fondo blanco grande del
 * estudio queda detrás del mueble y los frentes reflejan la parte oscura.
 * Girada, ese fondo queda adelante y del lado de la luz principal (una fuente
 * enorme y suave: el brillo largo y parejo de un laqueado), un softbox queda
 * del costado contrario como relleno y el otro, atrás, marca el contorno de
 * las tapas y los cantos.
 */
const ENV_TURN = 2.44;
/** con los LED prendidos el ambiente baja, como al atardecer: no a oscuras */
const DUSK = 0.5;
/** cuánto brilla el difusor de una tira prendida: lo justo para pasar el umbral del resplandor y dejar un halo suave */
const LENS_GLOW = 4.6;
/** cuánto blanco lleva el difusor prendido, y cuánto la luz que cae sobre las placas */
const LENS_WHITE = 0.45;
const WASH_WHITE = 0.68;

const VIEW_DIRS: Record<ViewName, [number, number, number]> = {
  front: [0, 0.14, 1],
  three: [0.62, 0.34, 1],
  side: [1, 0.18, 0.12],
  top: [0.001, 1, 0.04],
  back: [-0.25, 0.22, -1],
};

/** pone los objetivos de los resortes globales y los avanza un paso por cuadro */
function AnimDriver({ props, kit }: { props: ViewerProps; kit: MaterialKit }) {
  const anim = useSceneAnim();
  const scene = useThree((s) => s.scene);
  const hasDoors = props.config.doors !== "none";
  // con sensor, la luz se prende sola al abrir las puertas
  const lightsOn = props.lights || (props.config.led.sensor && hasDoors && props.open);
  anim.explode.target = props.explode ? 1 : 0;
  anim.xray.target = props.xray ? 1 : 0;
  anim.lights.target = lightsOn ? 1 : 0;
  const mode = props.environment.mode;
  anim.room.target = mode === "room" ? 1 : 0;
  anim.floor.target = mode === "studio" ? 0 : 1;
  // lo colgado no puede quedar en el aire: sobre fondo liso, solo su pared
  anim.wall.target = mode === "room" || needsWall(props.assembly) ? 1 : 0;

  const led = useMemo(() => new THREE.Color(ledHex(props.config)), [props.config]);
  // el difusor encendido se ve casi blanco, con el tono de la tira: así el halo es de luz y no una aureola de color
  const lens = useMemo(() => led.clone().lerp(new THREE.Color("#ffffff"), LENS_WHITE), [led]);
  // la luz que cae sobre una placa es menos teñida que la tira que la da: sobre un blanco se ve blanca cálida, no naranja
  const tint = useMemo(() => led.clone().lerp(new THREE.Color("#ffffff"), WASH_WHITE), [led]);
  const wash = useMemo(() => washMaterial(kit), [kit]);
  useEffect(() => () => wash.dispose(), [wash]);
  const fronts = useMemo(() => frontMaterials(kit), [kit]);
  const backdrop = props.backdrop ?? STUDIO_BACKDROP;
  // la curva de tonos aprieta los claros: el fondo liso entra con la luz justa para salir del color pedido
  const bg = useMemo(() => {
    const studio = backdropColor(backdrop);
    return { studio, room: backdropColor("#ece5d8"), cur: studio.clone() };
  }, [backdrop]);

  const motion = useMemo(
    () => ({ leaves: leavesOf(props.assembly), groups: drawerGroupsOf(props.assembly) }),
    [props.assembly],
  );
  // lo que se pide y lo que está pasando se leen en cada cuadro desde acá
  const wanted = useRef({ open: props.open, offsets: props.leafOffsets, doors: props.config.doors });
  wanted.current = { open: props.open, offsets: props.open ? props.leafOffsets : {}, doors: props.config.doors };

  useFrame((_, dt) => {
    const d = clampDt(dt);
    sequence(anim, motion, wanted.current);
    let moving = step(anim.open, d, HEAVY);
    for (const s of anim.drawers.values()) moving = step(s, d, DRAWER) || moving;
    for (const s of anim.leaves.values()) moving = step(s, d, HEAVY) || moving;
    moving = step(anim.explode, d, FIRM) || moving;
    moving = step(anim.xray, d, SOFT) || moving;
    moving = step(anim.lights, d, SOFT) || moving;
    moving = step(anim.room, d, SOFT) || moving;
    moving = step(anim.floor, d, SOFT) || moving;
    moving = step(anim.wall, d, SOFT) || moving;
    if (moving) anim.activeAt = performance.now();

    const l = anim.lights.v;
    const x = anim.xray.v;
    const e = anim.explode.v;
    // el resorte de las luces rebota apenas: nunca por debajo de apagado
    const on = Math.max(0, l);
    kit.led.emissive.copy(lens);
    kit.led.emissiveIntensity = 0.02 + on * LENS_GLOW;
    // la luz sobre el hueco: su color y cuánto está prendida; despiezado, se apaga con las piezas que se van
    wash.uniforms.tint.value.copy(tint);
    wash.uniforms.strength.value = on * (1 - e) * (1 - e);
    for (const m of fronts) {
      m.opacity = 1 - 0.84 * x;
      m.depthWrite = m.opacity > 0.97;
    }
    kit.glass.opacity = GLASS_OPACITY * (1 - 0.7 * x);
    // con los LED prendidos el ambiente baja un poco, como al atardecer: no a oscuras
    scene.environmentIntensity = LIGHT.environment * (1 - DUSK * l);
    bg.cur.copy(bg.studio).lerp(bg.room, anim.floor.v).multiplyScalar(1 - 0.2 * l);
    scene.background = bg.cur;
  });
  return null;
}

/**
 * El orden real de las cosas, decidido cuadro a cuadro:
 * - al abrir, primero las puertas y después los cajones; al cerrar, al revés;
 * - una hoja corrediza no arranca si en su camino hay un cajón afuera: primero
 *   se cierra el cajón;
 * - un cajón sólo sale si ninguna hoja lo tapa, ni ahora ni donde van a
 *   quedar, y si ninguna puerta le queda delante.
 */
function sequence(
  anim: SceneAnim,
  motion: { leaves: ReturnType<typeof leavesOf>; groups: ReturnType<typeof drawerGroupsOf> },
  want: { open: boolean; offsets: Record<string, number>; doors: WardrobeConfig["doors"] },
) {
  const current: Record<string, number> = {};
  const target: Record<string, number> = {};
  for (const l of motion.leaves) {
    current[l.id] = springFor(anim.leaves, l.id).v;
    target[l.id] = want.offsets[l.id] ?? 0;
  }
  // tramos que barren las hojas que todavía tienen que moverse
  const sweeps = motion.leaves
    .filter((l) => Math.abs(target[l.id] - current[l.id]) > 1)
    .map((l) => ({ leaf: l, span: sweep(l, current[l.id], target[l.id]) }));

  for (const g of motion.groups) {
    const s = springFor(anim.drawers, g.key);
    let out = want.open && !g.blocked;
    if (want.doors === "hinged") out &&= anim.open.v > 0.96;
    if (want.doors === "sliding") {
      out &&= !isCovered(motion.leaves, target, g) && !isCovered(motion.leaves, current, g);
      out &&= !sweeps.some((w) => w.leaf.run === g.run && overlaps(w.span, g));
    }
    s.target = out ? 1 : 0;
  }

  const drawerOut = (pred: (g: (typeof motion.groups)[number]) => boolean = () => true) =>
    motion.groups.some((g) => pred(g) && springFor(anim.drawers, g.key).v > 0.06);

  // batientes: no se cierran mientras quede un cajón afuera
  if (want.open) anim.open.target = 1;
  else if (!drawerOut()) anim.open.target = 0;

  // corredizas: cada hoja arranca cuando su camino está libre. Una hoja que
  // empuja a otra de su riel espera a que la otra arranque: si la empujada
  // está esperando que se cierre un cajón, la que empuja la atravesaría
  const started = (l: (typeof motion.leaves)[number]) => springFor(anim.leaves, l.id).target === target[l.id];
  for (const w of sweeps) {
    if (started(w.leaf)) continue;
    const drawerInWay = drawerOut((g) => g.run === w.leaf.run && overlaps(w.span, g));
    const mateInWay = sweeps.some(
      (o) =>
        o.leaf !== w.leaf &&
        o.leaf.run === w.leaf.run &&
        o.leaf.track === w.leaf.track &&
        !started(o.leaf) &&
        Math.min(w.span[1], o.leaf.home + current[o.leaf.id] + o.leaf.width) - Math.max(w.span[0], o.leaf.home + current[o.leaf.id]) > 1,
    );
    if (!drawerInWay && !mateInWay) springFor(anim.leaves, w.leaf.id).target = target[w.leaf.id];
  }
}

/**
 * El softbox del modo foto: la luz principal del trazado de rayos, con la
 * intensidad con la que se calibró esa foto (no sigue a la luz del 3D rápido).
 */
const SOFTBOX = { room: 3.1 * 7.5, studio: 2.1 * 7.5 };

function KeyLight({ span, shape, rich, mapSize }: { span: number; shape: WardrobeConfig["shape"]; rich: boolean; mapSize: number }) {
  const anim = useSceneAnim();
  const key = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const softbox = useRef<THREE.RectAreaLight>(null);
  // la luz principal entra del lado contrario al de la vista de tres cuartos (que mira desde la
  // derecha): así el frente queda iluminado y el costado que se ve, en una sombra suave, y el
  // mueble tiene volumen; la sombra cae atrás y al costado, donde se ve. En un placard en L
  // entra del lado abierto: la pared del costado la taparía
  const side = shape === "l-left" ? 1 : -1;
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    scene.environmentRotation.set(0, -side * ENV_TURN, 0);
  }, [scene, side]);
  // la ventana: de costado y de frente, a media altura; la luz entra hasta el fondo de un placard abierto
  const keyPos = useMemo(() => new THREE.Vector3(side * 3.9, 5.4, 4.6), [side]);
  const softPos = useMemo(() => new THREE.Vector3(side * 4.5, 4.2, 3.6), [side]);
  useEffect(() => softbox.current?.lookAt(0, 0.6, 0), [softPos]);
  // la resolución de la sombra sigue al nivel de calidad: el mapa se rehace con el tamaño nuevo
  // (la propiedad `shadow-mapSize` cambia el número, pero el mapa ya hecho queda del tamaño viejo)
  const gl = useThree((s) => s.gl);
  const madeSize = useRef(mapSize);
  useEffect(() => {
    const light = key.current;
    if (!light || madeSize.current === mapSize) return;
    madeSize.current = mapSize;
    light.shadow.mapSize.set(mapSize, mapSize);
    light.shadow.map?.dispose();
    light.shadow.map = null;
    gl.shadowMap.needsUpdate = true;
  }, [mapSize, gl]);
  useFrame(() => {
    const night = 1 - DUSK * anim.lights.v;
    if (key.current) key.current.intensity = LIGHT.key * night;
    if (hemi.current) hemi.current.intensity = LIGHT.sky * night;
    if (softbox.current) softbox.current.intensity = (rich ? SOFTBOX.room : SOFTBOX.studio) * night;
  });
  const reach = Math.max(3, span * MM);
  return (
    <>
      {/* relleno: cielo blanco arriba y, más bajo, el rebote cálido del piso; así lo que mira para abajo
          queda más oscuro y las formas se leen. Va inclinado hacia el frente y hacia el lado contrario
          a la ventana: el costado que no mira a la luz no se apaga */}
      <hemisphereLight ref={hemi} args={["#ffffff", "#b4ada3", LIGHT.sky]} position={[-side * 0.45, 1, 0.55]} />
      {/* en la foto la luz principal es un softbox de verdad: sombras que se abren con la distancia */}
      <rectAreaLight ref={softbox} position={softPos} width={2.4} height={2.4} color="#fff3e2" visible={false} userData={{ photoOnly: true }} />
      <directionalLight
        ref={key}
        userData={{ fake: true }}
        position={keyPos}
        intensity={LIGHT.key}
        color="#fff9f1"
        castShadow
        shadow-mapSize={[mapSize, mapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach * 0.4}
        shadow-camera-near={0.5}
        shadow-camera-far={16}
      />
    </>
  );
}

/** el tramo entero se desliza o gira con resorte cuando cambia la forma o el largo */
function RunGroup({ run, children }: { run: RunAssembly; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const target = [run.offset[0], run.offset[2], run.rotationY];
  const sv = useRef<SpringVec | null>(null);
  if (!sv.current) sv.current = new SpringVec(target);
  sv.current.set(target);
  useFrame((_, dt) => {
    sv.current!.step(clampDt(dt), FIRM);
    const [x, z, r] = sv.current!.v;
    if (ref.current) {
      ref.current.position.set(x * MM, 0, z * MM);
      ref.current.rotation.set(0, r, 0);
    }
  });
  return <group ref={ref}>{children}</group>;
}

/** recuadro del módulo elegido mientras se edita el interior */
function SelectionBox({ run, module }: { run: RunAssembly; module: number }) {
  const inner = run.parts.filter((p) => p.module === module && p.kind !== "glow" && p.kind !== "led" && !p.front && p.kind !== "door");
  // un módulo que es solo una puerta (un cuerpo del mueble de TV): se marca la puerta
  const parts = inner.length ? inner : run.parts.filter((p) => p.module === module && p.kind !== "glow" && p.kind !== "led");
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p.position[k]);
      max[k] = Math.max(max[k], p.position[k] + p.size[k]);
    }
  }
  const target = parts.length ? [min[0], min[1], min[2], max[0] - min[0], max[1] - min[1], max[2] - min[2]] : [0, 0, 0, 0, 0, 0];
  const sv = useRef<SpringVec | null>(null);
  if (!sv.current) sv.current = new SpringVec(target);
  sv.current.set(target);
  const ref = useRef<THREE.Mesh>(null);
  const anim = useSceneAnim();
  useFrame((_, dt) => {
    sv.current!.step(clampDt(dt), FIRM);
    const [x, y, z, w, h, d] = sv.current!.v;
    const e = anim.explode.v;
    if (ref.current) {
      ref.current.position.set((x + w / 2) * MM, (y + h / 2) * MM, (z + d / 2) * MM);
      ref.current.scale.set(Math.max(w, 1) * MM * 1.01, Math.max(h, 1) * MM * 1.004, Math.max(d, 1) * MM * 1.01);
      ref.current.visible = e < 0.2;
    }
  });
  return (
    <mesh ref={ref} raycast={() => null} userData={{ fake: true }}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      <Edges color="#c06a26" lineWidth={1.8} renderOrder={5} transparent opacity={0.9} />
    </mesh>
  );
}

/** centra el placard en el origen, con resorte, para que la cámara gire alrededor */
function Centered({ assembly, children }: { assembly: Assembly; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const { min, max } = assembly.bounds;
  const target = [-(min[0] + max[0]) / 2, -(min[2] + max[2]) / 2];
  const sv = useRef<SpringVec | null>(null);
  if (!sv.current) sv.current = new SpringVec(target);
  sv.current.set(target);
  const anim = useSceneAnim();
  useFrame((_, dt) => {
    // mientras se recentra, la escena está viva: el visor no se duerme a mitad de camino
    // (dejaba el mueble corrido a un costado y las sombras viejas pegadas en la pared)
    if (sv.current!.step(clampDt(dt), FIRM)) anim.activeAt = performance.now();
    ref.current?.position.set(sv.current!.v[0] * MM, 0, sv.current!.v[1] * MM);
  });
  return <group ref={ref}>{children}</group>;
}

/**
 * Cámara: vuela suave a cada vista y se reencuadra cuando cambia el tamaño.
 * Si la persona agarra la cámara, el vuelo se corta y manda ella.
 */
/** el último encuadre calculado: a qué distancia quedó la cámara y cuánto mide de alto el mueble (m) */
type FitInfo = { dist: number; height: number; near: number };

function CameraRig({ assembly, view, intro, sway, frozen, framing, minRadius, fitInfo, onFit }: { assembly: Assembly; view: ViewerProps["view"]; intro: boolean; sway: boolean; frozen: boolean; framing: number; minRadius: number; fitInfo: { current: FitInfo }; onFit: (distance: number) => void }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const size = useThree((s) => s.size);
  const anim = useSceneAnim();
  // `t`: cuánto lleva volando (s). Si algo frena la cámara antes de llegar (un tope de los
  // controles), el vuelo se termina igual: si no, la escena nunca se quedaba quieta y no se dormía
  const flight = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; snap?: boolean; t?: number } | null>(null);
  const first = useRef(true);
  // vaivén: desde qué ángulo oscila, desde cuándo, y si la persona tiene la cámara
  const swing = useRef({ base: 0, since: 0, held: false, releasedAt: -Infinity, flying: true });
  const { min, max } = assembly.bounds;
  const dims = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const key = dims.map((d) => Math.round(d / 50)).join("x");

  // encuadre automático (@umbral/render-kit): entra entero según su tamaño y la forma del lienzo
  const fit = (dir: THREE.Vector3) => {
    const f = fitToBounds({
      dims: [dims[0] * MM, dims[1] * MM, dims[2] * MM],
      dir: [dir.x, dir.y, dir.z],
      fov: camera.fov,
      aspect: size.width / size.height,
      framing,
      minRadius,
      reach: aspectReach,
    });
    // lo más cerca de la cámara (el canto de adelante) se ve más alto que el centro
    fitInfo.current = { dist: f.distance, height: dims[1] * MM, near: 0.5 * Math.max(dims[0], dims[2]) * MM };
    // la distancia máxima de los controles tiene que dejar llegar al encuadre (un sillón de 3,6 m en
    // un teléfono parado pide más de los 9 m del ambiente armado y quedaba cortado a los costados)
    onFit(f.distance);
    return { pos: new THREE.Vector3(...f.position), target: new THREE.Vector3(...f.target) };
  };

  // vista pedida desde la barra
  useEffect(() => {
    if (first.current) return;
    flight.current = fit(new THREE.Vector3(...VIEW_DIRS[view.name]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.nonce]);

  // cambio de tamaño: mismo ángulo, nueva distancia
  useEffect(() => {
    if (first.current) {
      const f = fit(new THREE.Vector3(...VIEW_DIRS[view.name]));
      if (intro) {
        // entrada: arranca lejos y alto y llega volando
        camera.position.copy(f.pos.clone().multiplyScalar(1.9).add(new THREE.Vector3(1.5, 1.2, 0)));
        flight.current = f;
      } else {
        // sin entrada: la cámara ya está en su lugar desde el primer cuadro
        camera.position.copy(f.pos);
        camera.lookAt(f.target);
        flight.current = { ...f, snap: true };
      }
      first.current = false;
      return;
    }
    const dir = camera.position.clone().sub(controls?.target ?? new THREE.Vector3());
    flight.current = fit(dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size.width, size.height]);

  useEffect(() => {
    if (!controls) return;
    const stop = () => {
      flight.current = null;
      swing.current.held = true;
    };
    const release = () => {
      swing.current.held = false;
      swing.current.releasedAt = performance.now();
    };
    controls.addEventListener("start", stop);
    controls.addEventListener("end", release);
    return () => {
      controls.removeEventListener("start", stop);
      controls.removeEventListener("end", release);
    };
  }, [controls]);

  useFrame((state, dt) => {
    // grabando un video, la cámara la pone el director
    if (!controls || frozen) return;
    const f = flight.current;
    const w = swing.current;
    if (f) {
      anim.activeAt = performance.now();
      w.flying = true;
      if (f.snap) {
        camera.position.copy(f.pos);
        controls.target.copy(f.target);
        controls.update();
        flight.current = null;
        return;
      }
      const d = clampDt(dt);
      const k = 1 - Math.exp(-d * 3.2);
      camera.position.lerp(f.pos, k);
      controls.target.lerp(f.target, k);
      controls.update();
      f.t = (f.t ?? 0) + d;
      // a los 3 s de vuelo ya llegó (queda menos de una diezmilésima del camino) o algo la frenó
      if ((camera.position.distanceTo(f.pos) < 0.003 && controls.target.distanceTo(f.target) < 0.003) || f.t > 3) flight.current = null;
      return;
    }
    if (!sway) return;
    // después de que la persona suelta la cámara, espera un rato antes de volver a moverla
    const idle = !w.held && performance.now() - w.releasedAt > 3500;
    if (!idle) {
      w.flying = true;
      return;
    }
    // reloj de la página: el de three vuelve a cero al despertar el visor y el vaivén saltaba
    const t = performance.now() / 1000;
    void state;
    if (w.flying) {
      // retoma desde donde quedó la cámara, sin salto
      w.base = controls.getAzimuthalAngle();
      w.since = t;
      w.flying = false;
    }
    controls.setAzimuthalAngle(w.base + Math.sin((t - w.since) * 0.32) * 0.26);
    controls.update();
  });
  return null;
}

/**
 * Captura del 3D para la tapa del PDF. Se lee justo después de que el
 * compositor dibuja el cuadro, antes de que el navegador limpie el lienzo.
 */
function Capturer({ captureRef, countFrames, bus }: { captureRef?: ViewerProps["captureRef"]; countFrames?: boolean; bus: PhotoBus }) {
  const gl = useThree((s) => s.gl);
  const pending = useRef<((url: string | null) => void)[]>([]);
  useEffect(() => {
    if (!captureRef) return;
    captureRef.current = () =>
      new Promise((resolve) => {
        // el modo foto no redibuja si no cambió nada: para leer el lienzo hay que pedírselo
        bus.draw = true;
        pending.current.push(resolve);
      });
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, bus]);
  useFrame(() => {
    if (countFrames) {
      const w = window as unknown as { __medidaFrames?: number };
      w.__medidaFrames = (w.__medidaFrames ?? 0) + 1;
    }
    if (!pending.current.length) return;
    // este cuadro lo dibujó el modo foto sin el pedido: se lee en el próximo
    if (bus.busy && bus.draw) return;
    let url: string | null = null;
    try {
      url = gl.domElement.toDataURL("image/jpeg", 0.92);
    } catch {
      url = null;
    }
    pending.current.splice(0).forEach((resolve) => resolve(url));
  }, 3);
  return null;
}

function useShown(bus: PhotoBus) {
  return useSyncExternalStore(
    (cb) => {
      bus.listeners.add(cb);
      return () => bus.listeners.delete(cb);
    },
    () => bus.shown,
    () => false,
  );
}

/**
 * El post-procesado de cada nivel de calidad (`QUALITY` de @umbral/render-kit):
 * - alta: oclusión completa a toda resolución, suavizado por hardware (MSAA ×2);
 * - media: la oclusión rápida y SMAA (un pase barato en lugar del MSAA);
 * - baja: sin oclusión (es lo más caro) salvo en los ambientes armados, donde
 *   sin ella un tapizado parece plástico, y SMAA.
 * El resplandor de los LED queda en los tres. En ninguno: granulado (el ruido
 * de película ensucia las melaminas lisas), reflejos en pantalla (SSR: en un
 * mueble mate casi no se ven, cuestan un pase entero y titilan al girar) ni
 * desenfoque de foco (deja borrosa justo la parte del mueble que se mira).
 */
function Effects({ settings, rich, bus }: { settings: QualitySettings; rich: boolean; bus: PhotoBus }) {
  // mientras la foto tapa todo, el compositor no dibuja: la placa de video queda para el trazado
  const enabled = !useShown(bus);
  const exposure = useMemo(() => new ExposureEffect(TONE.exposure), []);
  // el resplandor es solo de los LED y de algún brillo del metal: ni el fondo liso ni un blanco a plena luz llegan
  const threshold = 1.45;
  // la oclusión marca los rincones y el apoyo, sin tapar los huecos: corta y suave, en un marrón oscuro
  const ao = { aoRadius: 0.3, distanceFalloff: 1, color: "#22160d", halfRes: true } as const;
  const bloom = settings.bloom ? <Bloom mipmapBlur intensity={0.7} luminanceThreshold={threshold} luminanceSmoothing={0.3} radius={0.7} /> : <></>;
  // composiciones fijas, una por nivel: el compositor no admite hijos que aparecen y desaparecen
  if (settings.ao === "full")
    return (
      <EffectComposer key={`full-${settings.msaa}`} enabled={enabled} multisampling={settings.msaa} enableNormalPass={false}>
        {/* a toda resolución: la línea del rincón y del apoyo sale nítida, sin el borde del sobremuestreo */}
        <N8AO {...ao} halfRes={false} intensity={rich ? 2.2 : 1.8} quality="medium" />
        {bloom}
        <Vignette offset={0.3} darkness={0.2} />
        <primitive object={exposure} />
        <ToneMapping mode={TONE.mode} />
        {settings.msaa ? <></> : <SMAA />}
      </EffectComposer>
    );
  const fast = settings.ao === "fast" || rich;
  // en media, el juego "low" de N8AO (16 muestras): el "performance" (8) granula las melaminas lisas;
  // el de 8 queda para baja, donde la oclusión solo está en los ambientes armados
  const aoQuality = settings.ao === "fast" ? "low" : "performance";
  return (
    // cada combinación es otro compositor (la clave lo rearma), no el mismo con un hijo menos
    <EffectComposer key={`${fast ? `fast-${aoQuality}` : "off"}-${settings.msaa}`} enabled={enabled} multisampling={settings.msaa} enableNormalPass={false}>
      {fast ? <N8AO {...ao} intensity={rich ? 2 : 1.6} quality={aoQuality} /> : <></>}
      {bloom}
      <Vignette offset={0.3} darkness={0.2} />
      <primitive object={exposure} />
      <ToneMapping mode={TONE.mode} />
      {settings.msaa ? <></> : <SMAA />}
    </EffectComposer>
  );
}

/** qué paredes necesita lo que se muestra: el placard siempre va contra la pared, recto o en L */
export function wallsOf(props: Pick<ViewerProps, "assembly" | "config">): Walls {
  return props.assembly.walls ?? (props.config.shape === "straight" ? "back" : props.config.shape);
}

const DORMITORIO: AmbientSpec = { id: "dormitorio" };

function Wardrobe({ props, kit, hq, revealed }: { props: ViewerProps; kit: MaterialKit; hq: boolean; revealed: boolean }) {
  const anim = useSceneAnim();
  const walls = wallsOf(props);
  // las caras metidas en ranuras (entre frentes, detrás de ellos): van en sombra
  const hidden = useMemo(() => new Map(props.assembly.runs.map((r) => [r.index, hiddenFaces(r.parts)])), [props.assembly]);
  // la caja de cada tramo: de ahí sale de qué lado llega cada pieza al armarse
  const boxes = useMemo(() => {
    const map = new Map<number, { min: [number, number, number]; max: [number, number, number] }>();
    for (const r of props.assembly.runs) {
      const min: [number, number, number] = [Infinity, Infinity, Infinity];
      const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (const p of r.parts) {
        if (p.decor || p.kind === "glow") continue;
        for (let i = 0; i < 3; i++) {
          min[i] = Math.min(min[i], p.position[i]);
          max[i] = Math.max(max[i], p.position[i] + p.size[i]);
        }
      }
      map.set(r.index, { min, max });
    }
    return map;
  }, [props.assembly]);
  // qué módulo hay en cada posición a lo ancho: tocar el fondo o un estante corrido elige el módulo de ese lugar
  const moduleAt = useMemo(() => {
    const map = new Map<number, (x: number) => number | null>();
    for (const r of props.assembly.runs) {
      const spans = new Map<number, [number, number]>();
      for (const p of r.parts) {
        if (p.module === null || p.decor || p.kind === "glow" || p.kind === "led") continue;
        const s = spans.get(p.module);
        spans.set(p.module, s ? [Math.min(s[0], p.position[0]), Math.max(s[1], p.position[0] + p.size[0])] : [p.position[0], p.position[0] + p.size[0]]);
      }
      map.set(r.index, (x: number) => {
        let best: number | null = null;
        let gap = 40;
        for (const [m, [a, b]] of spans) {
          const d = x < a ? a - x : x > b ? x - b : 0;
          // adentro de dos a la vez (un divisor compartido): el de centro más cercano
          const off = d + Math.abs(x - (a + b) / 2) * 1e-3;
          if (off < gap) {
            gap = off;
            best = m;
          }
        }
        return best;
      });
    }
    return map;
  }, [props.assembly]);
  // cómo entra cada pieza: se decide una vez, cuando aparece
  const entrances = useRef(new Map<string, { delay: number; from: [number, number, number] | null }>());
  // las piezas se dibujan en tandas, una por material (ver batching.ts)
  const parts = usePartBatcher();
  return (
    <Centered assembly={props.assembly}>
      <Room
        min={(props.assembly.room ?? props.assembly.bounds).min}
        max={(props.assembly.room ?? props.assembly.bounds).max}
        // fuera de la habitación, la única pared posible es la de atrás de lo colgado; en la
        // habitación, lo que va en el medio (una mesa, un sillón) también tiene su pared atrás
        walls={props.environment.mode === "room" ? (walls === "none" ? "back" : walls) : walls === "none" ? "none" : "back"}
        wall={props.environment.wall}
        floor={props.environment.floor}
        tone={props.backdrop ?? STUDIO_BACKDROP}
        assembly={props.assembly}
        ambient={props.ambient ?? DORMITORIO}
        furnished={props.environment.mode === "room"}
        // sobre fondo liso, la foto del piso baja después de que el mueble se ve
        floored={props.environment.mode !== "studio" || revealed}
      />
      {/* sombra de apoyo: lo que hace que el mueble pise el piso en vez de flotar */}
      <Grounding assembly={props.assembly} hq={hq} strength={props.environment.mode === "studio" ? 1 : 0.7} />
      {/* lo colgado, sobre fondo liso: la misma sombra en la pared que lo sostiene */}
      {needsWall(props.assembly) && <Grounding assembly={props.assembly} hq={hq} strength={1} plane="wall" />}
      <group ref={parts}>
        {props.assembly.runs.map((run) => (
          <RunGroup key={run.index} run={run}>
            <Presence parts={run.parts}>
              {(p, gone) => {
                const key = `${run.index}:${p.id}`;
                let entrance = entrances.current.get(key);
                if (gone) entrances.current.delete(key);
                else if (!entrance) {
                  // al cargar, el mueble se arma pieza por pieza, en orden de taller; después,
                  // lo que se agrega (un módulo, un estante, un cajón) llega enseguida
                  const age = typeof performance === "undefined" ? 0 : (anim.now() - anim.bornAt) / 1000;
                  const e = entranceOf(p, boxes.get(run.index)!, walls);
                  const first = props.intro !== false && age < 1.2;
                  // solo el armado de entrada llega volando desde afuera. Una pieza que aparece por un
                  // cambio (una medida, un módulo, un estante) crece en su lugar enseguida: el mueble
                  // que se está editando nunca se va de la pantalla ni queda a medio armar
                  entrance = first ? { delay: 0.25 + e.order * 1.45 + run.index * 0.15, from: e.from } : { delay: 0, from: null };
                  entrances.current.set(key, entrance);
                }
                return <PartNode key={p.id} part={p} exiting={gone} kit={kit} delay={entrance?.delay ?? 0} from={entrance?.from} moduleAt={moduleAt.get(run.index)} onSelect={props.onSelect} onLeaf={props.onLeaf} hidden={hidden.get(run.index)?.get(p.id)} />;
              }}
            </Presence>
            {props.selection && props.selection.run === run.index && <SelectionBox run={run} module={props.selection.module} />}
          </RunGroup>
        ))}
      </group>
    </Centered>
  );
}

/** mientras baja la foto del estudio: una habitación clara armada con paneles de luz */
function StudioFallback() {
  return (
    <Environment resolution={256} frames={1}>
      <color attach="background" args={["#d8d2c8"]} />
      <Lightformer form="rect" intensity={0.55} color="#9a7350" position={[0, -2.5, 0]} rotation-x={-Math.PI / 2} scale={[30, 30, 1]} />
      <Lightformer form="rect" intensity={1.6} position={[0, 6, 1]} rotation-x={Math.PI / 2} scale={[12, 8, 1]} />
      <Lightformer form="rect" intensity={2.6} color="#fff1df" position={[6, 2.2, 2.5]} rotation-y={-Math.PI / 2} scale={[3, 2.4, 1]} />
      <Lightformer form="rect" intensity={0.7} color="#e8eef5" position={[-6, 2, 2]} rotation-y={Math.PI / 2} scale={[6, 3, 1]} />
      <Lightformer form="rect" intensity={0.9} position={[0, 1.8, 7]} scale={[8, 3, 1]} />
    </Environment>
  );
}

// el render a pedido (dormir cuando no hay nada que mover) vive en @umbral/render-kit: `Sleeper`

/**
 * Girar la cámara no cambia las sombras: el mapa de sombras solo se vuelve a
 * dibujar mientras algo del mueble se mueve (una medida, una puerta, una pieza
 * que llega) o termina de bajar un modelo. Dar vueltas alrededor del mueble,
 * que es lo que más se hace, cuesta así un dibujo de la escena en vez de dos.
 */
function ShadowGate() {
  const anim = useSceneAnim();
  const gl = useThree((s) => s.gl);
  const dirtyUntil = useRef(0);
  // cuadros que faltan rehacer: se cuenta en cuadros además de en tiempo, así en un equipo
  // lento la sombra no queda como estaba a mitad de un movimiento
  const pending = useRef({ frames: 6, seen: 0 });
  // cada vez que cambia lo que se muestra, y un rato después por si algo se acomoda
  useEffect(() => {
    dirtyUntil.current = performance.now() + 400;
    pending.current.frames = Math.max(pending.current.frames, 4);
  });
  useEffect(() => {
    const manager = THREE.DefaultLoadingManager;
    const prev = manager.onLoad;
    manager.onLoad = () => {
      prev?.();
      dirtyUntil.current = performance.now() + 400;
      pending.current.frames = Math.max(pending.current.frames, 4);
    };
    return () => {
      manager.onLoad = prev;
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  useFrame(() => {
    const now = performance.now();
    gl.shadowMap.autoUpdate = false;
    const p = pending.current;
    if (anim.activeAt !== p.seen) {
      p.seen = anim.activeAt;
      p.frames = Math.max(p.frames, 4);
    }
    if (p.frames > 0 || now < dirtyUntil.current || now - anim.activeAt < 300) {
      gl.shadowMap.needsUpdate = true;
      if (p.frames > 0) p.frames--;
    }
  }, -1);
  return null;
}

/**
 * Del alto que se ve, lo que puede ocupar el mueble con el visor achicado: el
 * resto es para el logo arriba y la barra abajo. Un mueble que agrandado ya
 * ocupa más (hasta el tope) conserva esa proporción, así el visor no salta.
 */
const TALL_SHARE = [0.62, 0.66] as const;

/**
 * El acercamiento en vivo del visor del teléfono (ver `useScrollShrink`).
 * Achicado, el visor muestra solo la franja del medio del lienzo: si el
 * mueble es alto y angosto (un placard de 60 cm), con el acercamiento pedido
 * quedaba cortado arriba y abajo. Se acerca lo pedido, pero nunca tanto que
 * el alto del mueble (según el encuadre, no el pellizco de la persona) se
 * pase de la franja que se ve.
 */
function ViewZoom({ zoom, visible, fitInfo }: { zoom?: { current: number }; visible?: { current: number }; fitInfo: { current: FitInfo } }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useFrame(() => {
    let z = zoom?.current ?? 1;
    const { dist, height, near } = fitInfo.current;
    if (visible && dist > near && height > 0) {
      // cuánto del alto del lienzo ocupa el mueble sin acercar
      const share = height / (2 * (dist - near) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      const limit = Math.min(TALL_SHARE[1], Math.max(TALL_SHARE[0], share));
      z = Math.min(z, (visible.current * limit) / share);
    }
    if (Math.abs(camera.zoom - z) < 1e-4) return;
    camera.zoom = z;
    camera.updateProjectionMatrix();
  });
  return null;
}

/** foto HDR de un estudio fotográfico real (Poly Haven, CC0): reflejos y luz de relleno creíbles */
export const STUDIO_HDRI = "/env/studio_small_09-512.hdr";

/** se monta recién cuando la foto del estudio terminó de bajar (adentro del mismo Suspense) */
function Mounted({ onMount }: { onMount: () => void }) {
  useEffect(() => onMount(), [onMount]);
  return null;
}

/** lo más que se espera a las texturas antes de mostrar el mueble igual (con sus colores lisos) */
const TEXTURE_WAIT_MS = 9000;

/**
 * El mueble se monta recién con sus texturas, la luz del estudio y el nivel de
 * calidad ya decididos: nunca se ve un primer momento en colores lisos que
 * después cambia, ni un cambio de calidad que recompila todo. Recién ahí
 * arranca el armado de entrada (y el vuelo de la cámara), con el reloj de la
 * escena puesto en ese momento.
 */
function useTextureGate(anim: SceneAnim, intro: boolean, qualityReady: boolean) {
  const [envReady, setEnvReady] = useState(false);
  const [open, setOpen] = useState(false);
  const onEnv = useCallback(() => setEnvReady(true), []);
  useEffect(() => {
    if (open) return;
    let alive = true;
    const go = () => {
      if (!alive) return;
      alive = false;
      const now = performance.now();
      anim.bornAt = now;
      // sin entrada: lo que se monta en el primer momento aparece ya armado
      if (!intro) anim.settledUntil = now + 500;
      anim.activeAt = now;
      setOpen(true);
    };
    const cap = setTimeout(go, TEXTURE_WAIT_MS);
    // las fotos del juego de materiales ya se pidieron al armarlo: se espera a que lleguen
    if (envReady && qualityReady) void photosSettled().then(go);
    return () => {
      alive = false;
      clearTimeout(cap);
    };
    // anim es el mismo durante toda la vida de la escena
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envReady, qualityReady, open]);
  return { open, onEnv };
}

/** todos los materiales de un juego (las superficies vienen de a dos, una por sentido de la veta) */
function kitMaterials(kit: MaterialKit): THREE.Material[] {
  const out: THREE.Material[] = [];
  const add = (v: unknown) => {
    if (v instanceof THREE.Material) out.push(v);
    else if (v instanceof Map) v.forEach(add);
    else if (v && typeof v === "object") Object.values(v).forEach(add);
  };
  // los materiales que se arman recién cuando una pieza los usa (el tapizado: `get fabric`) no
  // se tocan: leerlos los armaría y bajaría su textura antes de que se vea el mueble. Si una
  // pieza los usa, ya están en la escena y se compilan con ella
  for (const [key, d] of Object.entries(Object.getOwnPropertyDescriptors(kit))) {
    if (d.get) continue;
    add((kit as Record<string, unknown>)[key]);
  }
  return out;
}

let plain: THREE.Material[] | null = null;
/**
 * Los materiales lisos de la ambientación (`tint:`, `gloss:` y `paint:` en
 * PartNode): sin fotos, opacos, con o sin color por vértice. Su programa no
 * depende del color ni del brillo, así que con uno de cada clase compilado (y
 * vivo, para que el programa no se libere) cualquier objeto de decoración liso
 * que aparezca después (al cambiar de terminación, de módulo o de medida) ya
 * lo tiene hecho.
 */
function plainArchetypes(): THREE.Material[] {
  plain ??= [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ vertexColors: true })];
  return plain;
}

/** las texturas de cada parte del selector (ids de photo.ts), para precargarlas */
const PRELOAD = {
  // maderas y melaminas de todos los configuradores, y los metales de herrajes y patas
  finishes: ["melamina", "metal-cepillado", "nogal", "roble"],
  fabrics: ["tela-lino", "tela-pana", "tela-boucle", "tela-cuero"],
  // ropa, alfombras, mármol y los muebles de la ambientación
  decor: ["tela-lino", "tela-lana", "piedra", "nogal"],
  ambient: ["pared", "piso-madera", "piso-pinotea", "piso-cemento", "piso-baldosa"],
} satisfies Record<string, PhotoId[]>;
const WEAVE_IDS = ["lino", "pana", "boucle", "cuero"];

/**
 * Juegos de materiales de las otras terminaciones, ya compilados. Se quedan
 * vivos a propósito: un programa de shader se libera cuando se libera el
 * último material que lo usa, y estos lo sostienen para cuando la persona
 * elija esa terminación. Son materiales sin texturas propias (las fotos se
 * comparten): pesan nada.
 */
const warmKits = new Map<string, MaterialKit>();

/**
 * Después de que el mueble se ve, cuando la página está libre: baja las
 * texturas de las otras terminaciones, de las telas, de la decoración y (si
 * el nivel lo permite) de los ambientes, las sube a la placa, y compila los
 * materiales de cada terminación del selector. Pasar de roble a nogal después
 * no baja nada ni compila nada en ese momento.
 */
function IdlePreload({ active, level, fabric, weave, body, door }: { active: boolean; level: QualityLevel; fabric?: string; weave?: string; body: string; door: string }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  // lo de la primera vez: los cambios de nivel o de terminación no rearman la cola
  const first = useRef({ level, fabric, weave, body, door });
  useEffect(() => {
    if (!active) return;
    const f = first.current;
    const photos = preloadPlan(f.level, { finishes: PRELOAD.finishes, fabrics: f.fabric ? PRELOAD.fabrics : [], decor: PRELOAD.decor, ambient: PRELOAD.ambient }) as PhotoId[];
    const upload = (id: PhotoId) => async () => {
      const set = await photoSet(id);
      await uploadTextures(gl, [set.map, set.normalMap, set.roughnessMap].filter((t): t is THREE.Texture => !!t));
    };
    const warm = (b: string, d: string, weaveId?: string) => async () => {
      const key = `${b}|${d}|${f.fabric ?? ""}|${weaveId ?? f.weave ?? ""}`;
      if (warmKits.has(key)) return;
      const kit = createKit(b, d, f.fabric, weaveId ?? f.weave);
      warmKits.set(key, kit);
      // los mapas se ponen cuando se cumple la promesa de la foto (ya bajada): un turno después
      await new Promise((r) => setTimeout(r, 0));
      // con la luz de las tiras: cada juego tiene la suya y al cambiar de terminación la del juego
      // anterior se libera; la de este juego guardado sostiene el programa
      await compileMaterials(gl, [...kitMaterials(kit), washMaterial(kit)], camera, scene);
    };
    const tasks = [
      ...photos.map(upload),
      // cada terminación del catálogo, en el cuerpo y en los frentes
      ...catalog.materials.map((m) => warm(m.id, m.id)),
      // las combinaciones con lo que ya está elegido: cambiar solo el cuerpo o solo los frentes
      ...catalog.materials.flatMap((m) => [warm(m.id, f.door), warm(f.body, m.id)]),
      // con tapizado, cada tipo de tela
      ...(f.fabric ? WEAVE_IDS.map((w) => warm(f.body, f.door, w)) : []),
    ];
    const t0 = performance.now();
    return runWhenIdle(tasks, {
      // para la medición: cuándo terminó de precargar todo
      onDone: () => {
        const w = window as unknown as { __medidaBench?: Record<string, unknown> };
        w.__medidaBench = { ...(w.__medidaBench ?? {}), preload: { tasks: tasks.length, ms: Math.round(performance.now() - t0), at: performance.now() } };
      },
    });
  }, [active, gl, scene, camera]);
  return null;
}

/**
 * El recuadro del módulo elegido (`SelectionBox`), invisible y siempre montado:
 * así su material y el de sus aristas se compilan con todo lo demás al cargar
 * y su programa sigue vivo cuando el recuadro real se desmonta. Sin esto, la
 * primera vez que se abría la pestaña Interior se compilaban dos shaders en
 * ese cuadro. No se dibuja (invisible no suma draw calls) ni es una pieza.
 */
function SelectionWarm() {
  return (
    <mesh visible={false} raycast={() => null} userData={{ fake: true }}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      <Edges color="#c06a26" lineWidth={1.8} renderOrder={5} transparent opacity={0.9} />
    </mesh>
  );
}

/** avisa afuera cuando el mueble ya se dibujó al menos un par de cuadros, y lo marca para la medición */
function Ready({ onReady }: { onReady?: () => void }) {
  const frames = useRef(0);
  const done = useRef(false);
  useFrame(() => {
    if (done.current || ++frames.current < 2) return;
    done.current = true;
    const w = window as unknown as { __medidaBench?: Record<string, unknown> };
    w.__medidaBench = { ...(w.__medidaBench ?? {}), readyAt: performance.now() };
    releasePhotosLater();
    onReady?.();
  });
  return null;
}

type ContentsProps = ViewerProps & {
  qualityState: QualityState;
  qualityReady: boolean;
  bus: PhotoBus;
  photoOn: boolean;
  mobile: boolean;
  awake: boolean;
  still: boolean;
  onStill: (still: boolean) => void;
  onRevealed: () => void;
  revealed: boolean;
};

function SceneContents(props: ContentsProps) {
  // las terminaciones propias de alguna hoja, en una clave estable: el juego de materiales solo cambia si cambian ellas
  const leafKey = [...new Set((props.config.leaves ?? []).map((l) => l?.material).filter((id): id is string => !!id))].sort().join(",");
  const kit = useMemo(
    () => createKit(props.config.bodyMaterial, props.config.doorMaterial, props.fabric, props.weave, leafKey ? leafKey.split(",") : []),
    [props.config.bodyMaterial, props.config.doorMaterial, props.fabric, props.weave, leafKey],
  );
  useEffect(() => () => disposeKit(kit), [kit]);
  const { min, max } = props.assembly.bounds;
  const span = Math.max(max[0] - min[0], max[2] - min[2], max[1]);
  const anim = useSceneAnim();
  const gate = useTextureGate(anim, props.intro !== false, props.qualityReady);
  const fitInfo = useRef<FitInfo>({ dist: 0, height: 0, near: 0 });
  // la distancia del último encuadre: los controles dejan alejarse al menos un poco más que eso
  const [fitDist, setFitDist] = useState(0);
  const onFit = useCallback((d: number) => setFitDist((prev) => (Math.abs(prev - d) < 0.01 ? prev : d)), []);
  const settings = props.qualityState.settings;
  // la sombra de apoyo nítida en los niveles alto y medio
  const hq = props.qualityState.level !== "baja";
  // precompilado: el mueble montado, sin que avance un cuadro, hasta tener todo compilado y subido
  const [warm, setWarm] = useState(false);
  // además de lo que ya está en la escena: todas las terminaciones del juego y la luz de las tiras
  // (prender los LED de un mueble que no los tenía monta piezas con ese shader)
  const extra = useCallback(() => [...kitMaterials(kit), washMaterial(kit), ...plainArchetypes()], [kit]);
  const onWarm = useCallback((r: WarmupReport) => {
    setWarm(true);
    const w = window as unknown as { __medidaBench?: Record<string, unknown> };
    w.__medidaBench = { ...(w.__medidaBench ?? {}), warmup: r };
  }, []);
  const { onReady, onRevealed } = props;
  const ready = useCallback(() => {
    onRevealed();
    onReady?.();
  }, [onReady, onRevealed]);

  return (
    <>
      <AnimDriver props={props} kit={kit} />
      {/* reflejos y luz de relleno: la foto HDR de un estudio, para que el espejo,
          el metal y el laqueado reflejen ventanas y paneles de luz de verdad */}
      <Suspense fallback={<StudioFallback />}>
        <Environment files={STUDIO_HDRI} />
        <Mounted onMount={gate.onEnv} />
      </Suspense>
      <KeyLight span={span} shape={props.config.shape} rich={!!props.confine} mapSize={settings.shadowMapSize} />
      {gate.open && <Wardrobe props={props} kit={kit} hq={hq} revealed={props.revealed} />}
      <Warmup active={gate.open} extra={extra} onDone={onWarm} />
      <SelectionWarm />
      {warm && <Ready onReady={ready} />}
      {/* lo que aparece después (la decoración, una tira de luz, un modelo que bajó) espera a su shader */}
      <CompileGate enabled={warm && !props.photoOn} />
      <IdlePreload active={props.revealed && !props.photoOn} level={props.qualityState.level} fabric={props.fabric} weave={props.weave} body={props.config.bodyMaterial} door={props.config.doorMaterial} />
      <ViewZoom zoom={props.zoom} visible={props.visible} fitInfo={fitInfo} />
      <ShadowGate />
      {/* el trazado de rayos, las capturas y la calidad fija necesitan cuadros sin parar */}
      <Sleeper keepAwake={props.photoOn || props.awake || !!props.countFrames || !!props.sway} still={props.still} onStill={props.onStill} activeAt={() => anim.activeAt} />
      {gate.open && <CameraRig assembly={props.assembly} view={props.view} intro={props.intro !== false} sway={!!props.sway && !props.photoOn && !props.recording} frozen={!!props.recording} framing={props.framing ?? 1} minRadius={props.confine ? 1.05 : 0} fitInfo={fitInfo} onFit={onFit} />}
      {props.recorder && <Director handle={props.recorder} assembly={props.assembly} />}
      {/* en los niveles que lo piden, la resolución baja un poco mientras la persona gira (ver `targetDpr`) */}
      <RegressWhileDragging enabled={settings.regress} />
      <OrbitControls
        makeDefault
        enabled={props.orbit !== "none"}
        enableZoom={!props.orbit || props.orbit === "full"}
        enablePan={!props.orbit || props.orbit === "full"}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.75}
        zoomSpeed={0.8}
        minDistance={0.6}
        maxDistance={Math.max(props.confine ? 9 : 18, fitDist * 1.15)}
        minPolarAngle={props.confine ? 0.5 : 0}
        maxPolarAngle={props.confine ? 1.52 : Math.PI}
        // contra una pared no se puede ir por detrás; lo suelto se rodea entero
        minAzimuthAngle={props.confine && wallsOf(props) !== "none" ? -1.05 : -Infinity}
        maxAzimuthAngle={props.confine && wallsOf(props) !== "none" ? 1.05 : Infinity}
      />
      <Effects settings={settings} rich={!!props.confine} bus={props.bus} />
      {/* grabando, la imagen no se refina sola: cada cuadro es un cuadro del 3D de siempre */}
      <Refine level={props.recording ? "baja" : props.qualityState.level} photoOn={props.photoOn} bus={props.bus} onPhoto={props.onPhoto} mobile={props.mobile} photoPixels={props.photoPixels} photoSamples={props.photoSamples} />
      <Capturer captureRef={props.captureRef} countFrames={props.countFrames} bus={props.bus} />
      <DebugPerf assembly={props.assembly} />
    </>
  );
}

/** la base de pruebas de detect-gpu, servida por el propio sitio (la copia el build a public/gpu) */
const GPU_BENCHMARKS = "/gpu";
/** cambia si cambia la tabla de niveles: lo recordado en el navegador deja de valer */
const QUALITY_VERSION = "1";

/** sombras de borde difuso, que se abren con la distancia, como bajo el softbox grande de un estudio */
const SOFT_SHADOWS = { size: 25, samples: 8, focus: 0.55 };

export default function Scene(props: ViewerProps) {
  // antes de que el lienzo compile su primer programa (ver @umbral/render-kit `installSoftShadows`)
  useState(() => installSoftShadows(SOFT_SHADOWS));
  // ?calidad=alta|media|baja fija el nivel: baja para equipos muy viejos, alta para grabar
  // videos cuadro a cuadro (con la densidad de la pantalla y sin dormirse)
  const [fromUrl] = useState(() => (typeof window === "undefined" ? null : parseLevel(new URLSearchParams(window.location.search).get("calidad"))));
  const override = parseLevel(props.quality) ?? fromUrl;
  const forcedLow = override === "baja";
  const forcedHigh = override === "alta";
  const overrideRef = useRef(override);
  overrideRef.current = override;
  // mientras se detecta la placa, "media"; el mueble no se monta hasta saberlo (ver useTextureGate)
  const [auto, setAuto] = useState<{ level: QualityLevel; source: QualityState["source"]; detected: boolean }>({ level: "media", source: "default", detected: false });
  const level = override ?? auto.level;
  const quality = useMemo<QualityState>(() => ({ level, settings: QUALITY[level], source: override ? "override" : auto.source }), [level, override, auto.source]);
  const qualityReady = !!override || auto.detected;
  const maxDpr = props.maxDpr ?? 2;
  // la calidad fija alta es para grabar: usa la densidad de la pantalla que la pide
  const fixedDpr = forcedHigh && typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : null;
  const intro = props.intro !== false;
  // quieto, el último cuadro se dibuja con la mejor nitidez que la pantalla muestra
  const [still, setStill] = useState(false);
  const stillRef = useRef(false);
  stillRef.current = still;
  // mientras se gira la cámara (performance.regress de react-three-fiber)
  const [factor, setFactor] = useState(1);
  const rec = props.recording ?? null;
  const dpr = rec ? rec.dpr : targetDpr({ settings: quality.settings, maxDpr, factor, still: still && !forcedLow && !forcedHigh, fixed: forcedLow ? 1 : fixedDpr });
  // el 3D ya se ve: recién ahí mide el monitor de rendimiento (la carga y el precompilado no cuentan)
  const [revealed, setRevealed] = useState(false);
  const onRevealed = useCallback(() => setRevealed(true), []);
  const anim = useMemo<SceneAnim>(
    () => ({
      open: spring(),
      drawers: new Map(),
      leaves: new Map(),
      explode: spring(),
      xray: spring(),
      lights: spring(),
      room: spring(props.environment.mode === "room" ? 1 : 0),
      floor: spring(props.environment.mode === "studio" ? 0 : 1),
      wall: spring(props.environment.mode === "room" || needsWall(props.assembly) ? 1 : 0),
      bornAt: typeof performance === "undefined" ? 0 : performance.now(),
      // sin entrada: lo que se monta en el primer momento aparece ya armado
      settledUntil: intro || typeof performance === "undefined" ? 0 : performance.now() + 500,
      activeAt: 0,
      now: () => performance.now(),
    }),
    // el estado de la escena se crea una sola vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const bus = useMemo(createPhotoBus, []);
  const [capable, setCapable] = useState(false);
  const [mobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  const photoOn = !!props.photo && capable && !forcedLow;
  // al grabar un video, el guion lee el estado de puertas, cajones y luces
  // cuadro a cuadro para poner los sonidos donde de verdad se mueven las cosas
  useEffect(() => {
    if (forcedHigh) (window as unknown as { __medidaAnim?: SceneAnim }).__medidaAnim = anim;
  }, [forcedHigh, anim]);
  // la medición lee el nivel vigente
  const detail = useRef<DetectedQuality | null>(null);
  useEffect(() => {
    const w = window as unknown as { __medidaBench?: Record<string, unknown> };
    w.__medidaBench = { ...(w.__medidaBench ?? {}), quality: () => ({ level, source: quality.source, tier: detail.current?.tier ?? null, gpu: detail.current?.gpu ?? null, dpr }) };
  }, [level, quality.source, dpr]);

  const adapt = (dir: 1 | -1) => {
    if (overrideRef.current || bus.busy) return;
    // el cuadro final a toda nitidez es lento a propósito: esos cuadros no cuentan para bajar
    if (dir < 0 && stillRef.current) return;
    setAuto((a) => ({ ...a, level: stepLevel(a.level, dir), source: "adaptive" }));
  };

  return (
    <SceneAnimContext.Provider value={anim}>
      <QualityContext.Provider value={quality}>
        <Canvas
          shadows="soft"
          flat
          dpr={dpr}
          frameloop={props.paused || rec ? "never" : "always"}
          // grabando, el lienzo toma la medida del video y se ve achicado en el centro del visor
          style={rec ? { position: "absolute", left: "50%", top: "50%", width: rec.width, height: rec.height, transform: `translate(-50%, -50%) scale(${rec.scale})`, transformOrigin: "50% 50%" } : undefined}
          gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}
          camera={{ position: [4, 3, 7], fov: 34, near: 0.05, far: 80 }}
          performance={{ min: 0.6 }}
          // onReady llega desde adentro, cuando el mueble ya se dibujó con todo compilado (ver Warmup)
          onCreated={({ gl }) => {
            bindPhotoRenderer(gl);
            setCapable(photoCapable(gl));
            if (overrideRef.current) return;
            void detectQuality({ benchmarksURL: GPU_BENCHMARKS, gl: gl.getContext(), version: QUALITY_VERSION }).then((r) => {
              detail.current = r;
              setAuto((a) => (a.detected ? a : { level: r.level, source: r.from === "fallback" ? "default" : "gpu", detected: true }));
            });
          }}
        >
          {/* la calidad sube o baja sola según los cuadros por segundo, ya con el mueble a la vista */}
          {revealed && !override && !rec && <PerformanceMonitor onIncline={() => adapt(1)} onDecline={() => adapt(-1)} flipflops={3} onFallback={() => adapt(-1)} />}
          <RegressProbe onChange={setFactor} />
          <SceneAnimContext.Provider value={anim}>
            <QualityContext.Provider value={quality}>
              <SceneContents {...props} qualityState={quality} qualityReady={qualityReady} bus={bus} photoOn={photoOn} mobile={mobile} awake={forcedHigh} still={still} onStill={setStill} revealed={revealed} onRevealed={onRevealed} />
            </QualityContext.Provider>
          </SceneAnimContext.Provider>
        </Canvas>
      </QualityContext.Provider>
    </SceneAnimContext.Provider>
  );
}
