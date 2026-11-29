"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import type { Assembly } from "@/lib/assembly";
import { ambientPlan, contentBoxes, ROOM, wallSpanOf, type AmbientSpec } from "@/lib/ambient";
import { useQuality } from "@umbral/render-kit";
import { ambientForDensity, type AmbientItem, type Box } from "@umbral/render-kit-interiors";

import { clampDt, SOFT, SpringVec, useSceneAnim } from "./anim";
export { WALL_COLORS } from "./constants";
import type { FloorType } from "./constants";
import { concreteTexture, parquetTexture, pinoteaTexture, tileTexture } from "./materials";
import { MM } from "./PartNode";
import { neutralInverse } from "@/lib/tone";

import { dressWith, photoColor, photoSet, PHOTOS, type PhotoId } from "./photo";
import { RoomDecor } from "./RoomDecor";
import { blankAO, useRoomBake } from "./roomBake";

export type Walls = "none" | "back" | "l-left" | "l-right";

type Props = {
  /** caja del mueble en coordenadas de mundo (mm) */
  min: [number, number, number];
  max: [number, number, number];
  /** qué paredes necesita: ninguna, una atrás, o dos para un placard en L */
  walls: Walls;
  wall: string;
  floor: FloorType;
  /** el color del fondo liso: la pared del estudio sale de ese tono */
  tone: string;
  /** el mueble: de ahí salen el ambiente armado y lo que oscurece las paredes */
  assembly?: Assembly;
  /** qué ambiente se arma con "Piso y paredes" (dormitorio, living, comedor) */
  ambient?: AmbientSpec;
  /** true con "Piso y paredes": el ambiente va armado */
  furnished?: boolean;
  /** si ya se puede bajar la foto del piso: con piso o ambiente enseguida; sobre fondo liso, después de que el mueble se ve */
  floored?: boolean;
};

/** un color de fondo, con la luz que tiene que traer para salir de ese color después de la curva de tonos */
export function backdropColor(hex: string, shade = 1): THREE.Color {
  const c = new THREE.Color(hex);
  c.multiplyScalar(shade);
  const [r, g, b] = neutralInverse([c.r, c.g, c.b]);
  return c.setRGB(r, g, b);
}

/**
 * La pared del estudio, para lo que va colgado: un plano del tono del fondo,
 * apenas más oscuro, que se funde en él por los costados y por arriba y que
 * abajo baja al piso en una curva suave, como el papel de un estudio de
 * fotografía. No tiene zócalo ni bordes: no se ve dónde termina.
 */
/** cuánto sobra a cada lado del mueble (mm), y el ancho mínimo */
const STUDIO_WALL_MARGIN = 2600;
const STUDIO_WALL_MIN = 9000;
/** la pared, apenas más oscura que el piso: se lee como un plano parado sin marcar una línea */
const STUDIO_WALL_SHADE = 0.94;
/** dónde se funde (m): a los costados, arriba, y la curva de abajo */
const STUDIO_FADE = { side: 2.0, top: 1.3, bottom: 0.34 };
/** el ancho de lo que recibe la sombra de la luz principal sobre fondo liso (m) */
const CATCHER = 14;

/**
 * Lo que recibe la sombra de la luz principal sobre fondo liso: el piso y, si
 * hay pared del estudio, la pared, en una sola malla que dobla en el rincón.
 * Si fueran dos planos, en el rincón los dos pintarían la misma fila de
 * píxeles y quedaría una raya oscura; así comparten los dos puntos del rincón.
 */
function shadowCatcher() {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(8 * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  // el piso mira para arriba y la pared hacia adelante
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
  // el piso y la pared con su material cada uno: la pared no escribe profundidad, o la oclusión
  // de pantalla vería un rincón y lo oscurecería
  geometry.addGroup(0, 6, 0);
  geometry.addGroup(6, 6, 1);
  const y = 0.0005;
  let last = "";
  /** el centro a lo ancho, el borde de adelante, el fondo y el alto de la pared (0: sin pared) */
  const place = (x: number, front: number, back: number, height: number) => {
    const backEdge = height > 0 ? back : front - CATCHER;
    const key = `${x}:${front}:${backEdge}:${height}`;
    if (key === last) return;
    last = key;
    const x0 = x - CATCHER / 2;
    const x1 = x + CATCHER / 2;
    // el rincón es el mismo par de puntos en el piso y en la pared: sin rendija ni doble pasada
    position.array.set([x0, y, front, x1, y, front, x0, y, backEdge, x1, y, backEdge, x0, y, backEdge, x1, y, backEdge, x0, y + height, backEdge, x1, y + height, backEdge]);
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
  return { geometry, place };
}

const STUDIO_WALL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const STUDIO_WALL_FRAGMENT = /* glsl */ `
uniform vec3 color;
uniform vec2 size;
uniform vec3 fade;
uniform float opacity;
varying vec2 vUv;
void main() {
  vec2 p = vUv * size;
  float side = smoothstep(0.0, fade.x, min(p.x, size.x - p.x));
  float top = smoothstep(0.0, fade.y, size.y - p.y);
  // abajo baja al tono del piso en una curva corta, sin marcar el rincón
  float bottom = smoothstep(0.0, fade.z, p.y);
  gl_FragColor = vec4(color, side * top * bottom * opacity);
  #include <colorspace_fragment>
}`;

/**
 * Con piso, el fondo es un ciclorama: un piso redondo que se curva y sube en
 * una pared sin esquinas, como el fondo infinito de un estudio de fotografía.
 * No tiene horizonte ni bordes, y el trazado de rayos lo ve igual que el 3D
 * rápido.
 */
/** hasta dónde el piso es plano; de ahí sube en una curva amplia (un cuarto de elipse) */
const COVE_FLAT = 6.5;
const COVE_RADIUS = 12.5;
const COVE_HEIGHT = 9;
/** el ciclorama, apenas más abajo que el piso con foto: así no pelean por el mismo plano */
const COVE_DROP = 0.004;
/** el beige de la página: el mueble queda apoyado en el mismo color que lo rodea */
const COVE_COLOR = "#e3dbce";
/** el piso con foto alrededor del mueble; hacia afuera se funde en el del ciclorama */
const FLOOR_SIZE = 14;
const FADE_FROM = 3.6;
const FADE_TO = 6.7;

function coveGeometry(): THREE.BufferGeometry {
  // del centro hacia afuera; la curva arranca sin quiebre y termina vertical
  const pts = [new THREE.Vector2(0.01, 0), new THREE.Vector2(COVE_FLAT, 0)];
  const a = COVE_RADIUS - COVE_FLAT;
  for (let i = 1; i <= 32; i++) {
    const t = i / 32;
    const angle = t * (Math.PI / 2);
    pts.push(new THREE.Vector2(COVE_FLAT + Math.sin(angle) * a, COVE_HEIGHT * (1 - Math.cos(angle))));
  }
  // sin colores por vértice: el trazado de rayos los lee con una transparencia que no tienen y
  // el ciclorama desaparece. La caída de luz hacia el fondo la da la luz misma
  return new THREE.LatheGeometry(pts, 128);
}
const WALL_HEIGHT = ROOM.wallHeight;
const WALL_THICK = 110;
/** cuánto sobra el tabique a cada lado del mueble */
const WALL_MARGIN = ROOM.margin;
/** el zócalo: una tabla pintada al pie de la pared, que es lo que la hace pared y no un panel */
const SKIRT_HEIGHT = 80;
const SKIRT_THICK = 14;

/** lo que aparece y desaparece con el ambiente */
const FADING = ["floor", "wall", "wallLeft", "wallRight", "skirt", "cove"] as const;

/**
 * Pintura mate sobre revoque: no devuelve brillo (el mapa de la foto promedia
 * 0,62: con 1,45 queda en ~0,9) y el relieve del rodillo apenas se adivina
 * cuando la luz pega de costado. Arranca con un mapa de oclusión blanco: el
 * horneado (ver roomBake.ts) lo cambia sin recompilar el shader.
 */
function wallMaterial(color: string) {
  return dressWith(new THREE.MeshStandardMaterial({ color, roughness: 0.95, transparent: true, aoMap: blankAO() }), "pared", { normalScale: 0.5, roughness: 1.45, project: true });
}



type FloorLook = { map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null; roughness: number; relief: number; color: THREE.Color };

/**
 * Cada piso, con su foto y cómo se ve terminado: el plastificado brilla, el
 * cemento no. `roughness` multiplica el mapa de la foto: la madera clara queda
 * en ~0,55, mate como un roble al aceite; la pinotea plastificada, en ~0,42.
 * Más brillante, a contraluz y de lejos el piso chispea. Las fotos ya vienen
 * en su tono y, las de madera, armadas tabla por tabla para que no se repitan
 * a la vista (scripts/textures.mjs).
 */
type PhotoFloor = Exclude<FloorType, "estudio">;
const FLOOR_PHOTOS: Record<PhotoFloor, { id: PhotoId; roughness: number; relief: number }> = {
  madera: { id: "piso-madera", roughness: 1.45, relief: 0.8 },
  pinotea: { id: "piso-pinotea", roughness: 0.9, relief: 0.6 },
  cemento: { id: "piso-cemento", roughness: 1.15, relief: 0.45 },
  baldosa: { id: "piso-baldosa", roughness: 0.75, relief: 0.45 },
};

/**
 * El borde del piso: opaco alrededor del mueble y cada vez más transparente
 * hacia el fondo, hasta desaparecer en el color de la sala. Hace lo que hacía
 * la niebla, pero lo ven igual el 3D rápido y el modo foto.
 */
function fadeTexture(): THREE.Texture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const r0 = (FADE_FROM / (FLOOR_SIZE / 2)) * (size / 2);
  const r1 = (FADE_TO / (FLOOR_SIZE / 2)) * (size / 2);
  const g = ctx.createRadialGradient(size / 2, size / 2, r0, size / 2, size / 2, r1);
  // curva suave: sin escalón donde arranca ni donde termina
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const v = Math.round(255 * (1 - t * t * (3 - 2 * t)));
    g.addColorStop(t, `rgb(${v},${v},${v})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** el piso con su foto, repetida a su medida real */
async function photoFloor(type: PhotoFloor): Promise<FloorLook> {
  const spec = FLOOR_PHOTOS[type];
  const set = await photoSet(spec.id);
  const size = PHOTOS[spec.id].size;
  // copias: la foto compartida queda con su repetición en metros
  const fit = (t?: THREE.Texture) => {
    if (!t) return null;
    const c = t.clone();
    c.repeat.set(FLOOR_SIZE / size[0], FLOOR_SIZE / size[1]);
    c.needsUpdate = true;
    return c;
  };
  return { map: fit(set.map), normalMap: fit(set.normalMap), roughnessMap: fit(set.roughnessMap), roughness: spec.roughness, relief: spec.relief, color: new THREE.Color("#ffffff") };
}

/** el piso de un color parejo, el promedio de su foto: lo que se ve hasta que la foto baja */
function plainFloor(type: PhotoFloor): FloorLook {
  return { map: null, normalMap: null, roughnessMap: null, roughness: 0.6, relief: 0, color: photoColor(FLOOR_PHOTOS[type].id, "#cfcbc4") };
}

/** el piso dibujado, para el primer cuadro y por si la foto no llega */
function drawnFloor(type: PhotoFloor): FloorLook {
  const make = (t: THREE.Texture, repeat: number) => {
    const c = t.clone();
    c.needsUpdate = true;
    c.repeat.set(repeat, repeat);
    return c;
  };
  const looks: Record<PhotoFloor, () => { map: THREE.Texture; roughness: number }> = {
    madera: () => ({ map: make(parquetTexture(), FLOOR_SIZE), roughness: 0.62 }),
    pinotea: () => ({ map: make(pinoteaTexture(), FLOOR_SIZE), roughness: 0.5 }),
    cemento: () => ({ map: make(concreteTexture(), FLOOR_SIZE / 3.5), roughness: 0.82 }),
    baldosa: () => ({ map: make(tileTexture(), FLOOR_SIZE / 1.2), roughness: 0.38 }),
  };
  const look = looks[type]();
  return { map: look.map, normalMap: null, roughnessMap: null, roughness: look.roughness, relief: 0, color: new THREE.Color("#ffffff") };
}

function applyFloor(m: THREE.MeshStandardMaterial, look: FloorLook) {
  m.map = look.map;
  m.normalMap = look.normalMap;
  m.roughnessMap = look.roughnessMap;
  m.roughness = look.roughness;
  // relieve suave: marcado, a contraluz y de lejos el piso chispea
  m.normalScale.setScalar(look.relief);
  m.userData.relief = look.relief;
  m.color.copy(look.color);
  m.needsUpdate = true;
}

/**
 * El ambiente del mueble. Sobre fondo liso no hay piso ni horizonte: solo la
 * sombra de la luz principal (y la de apoyo, en `Grounding`) sobre el fondo, y
 * lo colgado con la pared del estudio detrás. Con piso, un piso con foto que
 * se pierde en el ciclorama, y lo colgado con su pared de verdad y su zócalo;
 * con piso y paredes, la habitación (un tabique detrás, y un segundo si el
 * placard es en L).
 */
export function Room({ min, max, walls, wall, floor, tone, assembly, ambient, furnished, floored = true }: Props) {
  const anim = useSceneAnim();
  const camera = useThree((s) => s.camera);
  const camPos = useMemo(() => new THREE.Vector3(), []);

  const back = walls !== "none";
  const left = walls === "l-left";
  const right = walls === "l-right";
  // con un mueble chico (una mesa de luz) el tabique no puede quedar angosto: se le ve el borde
  // (y en el ambiente armado, más ancho todavía: ver `wallSpanOf`)
  const target = [...wallSpanOf(min, max, walls, !!furnished), min[2], max[2] + WALL_MARGIN];
  const sv = useRef(new SpringVec(target));
  sv.current.set(target);

  const backWall = useRef<THREE.Mesh>(null);
  const leftWall = useRef<THREE.Mesh>(null);
  const rightWall = useRef<THREE.Mesh>(null);
  const backSkirt = useRef<THREE.Mesh>(null);
  const leftSkirt = useRef<THREE.Mesh>(null);
  const rightSkirt = useRef<THREE.Mesh>(null);
  const studioWall = useRef<THREE.Mesh>(null);

  const mats = useMemo(() => {
    // arranca del color del piso elegido: cuando llega la foto, entra sobre su mismo tono
    const plain = plainFloor(floor === "estudio" ? "madera" : floor);
    const first = { map: plain.map, roughness: plain.roughness, color: plain.color };
    const fade = fadeTexture();
    return {
      floor: new THREE.MeshStandardMaterial({ ...first, alphaMap: fade, transparent: true, aoMap: blankAO() }),
      /** el piso nuevo entra con un fundido encima del anterior */
      floorNext: new THREE.MeshStandardMaterial({ ...first, alphaMap: fade, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, aoMap: blankAO() }),
      wall: wallMaterial(wall),
      /** cada pared con su material: cada una lleva su oclusión horneada */
      wallLeft: wallMaterial(wall),
      wallRight: wallMaterial(wall),
      // esmalte satinado, apenas más claro que la pared
      skirt: new THREE.MeshStandardMaterial({ color: "#f3f0ea", roughness: 0.5, transparent: true }),
      // sobre fondo liso, la sombra de la luz principal: un marrón muy oscuro, como la del contacto
      shadow: new THREE.ShadowMaterial({ color: "#2a1d13", opacity: 0.16, transparent: true }),
      wallShadow: new THREE.ShadowMaterial({ color: "#2a1d13", opacity: 0.16, transparent: true, depthWrite: false }),
      studioWall: new THREE.ShaderMaterial({
        vertexShader: STUDIO_WALL_VERTEX,
        fragmentShader: STUDIO_WALL_FRAGMENT,
        uniforms: {
          color: { value: new THREE.Color() },
          size: { value: new THREE.Vector2(1, 1) },
          fade: { value: new THREE.Vector3(STUDIO_FADE.side, STUDIO_FADE.top, STUDIO_FADE.bottom) },
          opacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),

      // pintura mate del ciclorama: del tono del cemento, para que el piso se funda sin costura
      // en el modo foto no hace sombra: la luz del ambiente entra como en un estudio abierto
      cove: Object.assign(new THREE.MeshStandardMaterial({ color: COVE_COLOR, roughness: 0.94, side: THREE.DoubleSide, transparent: true }), { castShadow: false }),
    };
    // el color de pared se anima aparte; no rehace los materiales
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  // el ambiente armado: qué va y dónde, y las cajas del mueble (para no taparlo y para la oclusión)
  const content = useMemo(() => (assembly ? contentBoxes(assembly) : { furniture: [] as Box[], decor: [] as Box[] }), [assembly]);
  const planned = useMemo<AmbientItem[]>(() => (assembly && ambient && furnished ? ambientPlan(assembly, ambient, walls) : []), [assembly, ambient, furnished, walls]);
  // lo que se muestra según la calidad: lo mismo se dibuja y se hornea (lo que no está no oscurece)
  const density = useQuality().settings.decorDensity;
  const items = useMemo(() => ambientForDensity(planned, density), [planned, density]);
  const target0 = target.join(":");
  const bakeAO = useRoomBake({ mats, target, key: target0, walls, content, items, ready: walls !== "none", floorSize: FLOOR_SIZE });

  const wallColor = useRef(new THREE.Color(wall));
  useEffect(() => {
    wallColor.current.set(wall);
  }, [wall]);
  useEffect(() => {
    mats.studioWall.uniforms.color.value.copy(backdropColor(tone, STUDIO_WALL_SHADE));
  }, [tone, mats]);

  const root = useRef<THREE.Group>(null);
  const ground = useRef<THREE.Group>(null);
  const fade = useRef({ v: 1, active: false });
  const next = useRef<THREE.Mesh>(null);
  const base = useRef<THREE.Mesh>(null);
  useEffect(() => {
    let alive = true;
    // en el estudio liso no hay piso propio: el mueble apoya en el fondo
    if (floor === "estudio") return;
    // sobre fondo liso el piso no se ve: su foto (lo más pesado de la carga) espera a que el
    // mueble ya esté a la vista, para no demorarlo
    if (!floored) return;
    photoFloor(floor)
      .catch(() => drawnFloor(floor))
      .then((look) => {
        if (!alive) return;
        applyFloor(mats.floorNext, look);
        fade.current = { v: 0, active: true };
      });
    return () => {
      alive = false;
    };
  }, [floor, mats, floored]);

  useFrame((_, dt) => {
    const d = clampDt(dt);
    if (sv.current.step(d, SOFT)) anim.activeAt = performance.now();
    const [l, r, zb, zf] = sv.current.v;
    // cada parte del ambiente con su resorte: el piso, la pared y el zócalo (que solo va con los dos)
    const floorOn = anim.floor.v;
    const wallOn = anim.wall.v;
    // la pared de verdad (con su pintura y su zócalo) va con el piso; sobre fondo liso, la del estudio
    const roomWall = wallOn * floorOn;
    const plainWall = back ? wallOn * (1 - floorOn) : 0;
    const amount = { floor: floorOn, cove: floorOn, wall: roomWall, wallLeft: roomWall, wallRight: roomWall, skirt: roomWall };
    // el piso y el fondo quedan quietos bajo la cámara: el mueble se centra corriéndose (ver
    // `Centered`) y el piso deshace ese corrimiento. Así el borde donde el piso se pierde
    // queda igual de lejos para todos lados, también con un sillón en el medio del ambiente,
    // y la veta no se desliza cuando cambia una medida
    const shift = root.current?.parent?.position;
    if (shift && ground.current) ground.current.position.set(-shift.x, 0, -shift.z);
    for (const m of [mats.wall, mats.wallLeft, mats.wallRight]) m.color.lerp(wallColor.current, 1 - Math.exp(-d * 6));
    // el piso no se mueve con el mueble (ver arriba): la oclusión horneada sí, se corre con él
    if (ground.current) bakeAO.place(ground.current.position);
    // una pared que queda entre la cámara y el mueble (al girar alrededor de una mesa) no se dibuja
    const cam = root.current ? root.current.worldToLocal(camPos.copy(camera.position)) : null;
    const behind = (axis: "x" | "z", at: number, sign: 1 | -1) => !!cam && (cam[axis] - at * MM) * sign < 0;
    for (const m of FADING) {
      const material = mats[m];
      const k = amount[m];
      material.opacity = k;
      material.depthWrite = k > 0.98;
      material.visible = k > 0.01;
    }
    // fundido del piso: cuando el nuevo tapa al viejo, pasa a ser el de abajo
    const f = fade.current;
    const plain = floor === "estudio";
    if (next.current) next.current.visible = f.active && !plain;
    if (base.current) base.current.visible = !plain;
    if (f.active) {
      f.v = Math.min(1, f.v + d * 2.2);
      mats.floorNext.opacity = f.v * floorOn;
      mats.floorNext.visible = floorOn > 0.01;
      if (f.v >= 1) {
        applyFloor(mats.floor, {
          map: mats.floorNext.map,
          normalMap: mats.floorNext.normalMap,
          roughnessMap: mats.floorNext.roughnessMap,
          roughness: mats.floorNext.roughness,
          relief: mats.floorNext.userData.relief ?? 0,
          color: mats.floorNext.color,
        });
        mats.floorNext.opacity = 0;
        f.active = false;
      }
    }
    // sobre fondo liso no hay piso: la sombra de la luz principal se pinta sola
    mats.shadow.opacity = 0.28 * (1 - floorOn);
    mats.shadow.visible = floorOn < 0.99;
    mats.wallShadow.opacity = mats.shadow.opacity;
    mats.wallShadow.visible = mats.shadow.visible;
    mats.studioWall.uniforms.opacity.value = plainWall;
    mats.studioWall.visible = plainWall > 0.01;
    const top = Math.max(3.0, max[1] * MM + 1.1);
    const width = Math.max(STUDIO_WALL_MIN, r - l + 2 * STUDIO_WALL_MARGIN) * MM;
    if (studioWall.current) {
      studioWall.current.position.set(((l + r) / 2) * MM, top / 2, zb * MM);
      studioWall.current.scale.set(width, top, 1);
      mats.studioWall.uniforms.size.value.set(width, top);
    }
    // sobre fondo liso, la sombra de la luz principal en el piso y, con la pared del estudio, también
    // en ella: es lo que muestra que lo colgado está colgado y no flotando
    catcher.place(((l + r) / 2) * MM, ((zb + zf) / 2) * MM + 7, zb * MM, plainWall > 0.5 ? top - STUDIO_FADE.top : 0);
    const h = WALL_HEIGHT * MM;
    const t = WALL_THICK * MM;
    const backOn = back && !behind("z", zb, 1);
    const leftOn = left && !behind("x", l, 1);
    const rightOn = right && !behind("x", r, -1);
    if (backWall.current) {
      backWall.current.visible = backOn;
      backWall.current.position.set(((l + r) / 2) * MM, h / 2, zb * MM - t / 2);
      backWall.current.scale.set((r - l + (left || right ? WALL_THICK : 0)) * MM, h, t);
      if (left) backWall.current.position.x -= t / 2;
      if (right) backWall.current.position.x += t / 2;
    }
    if (leftWall.current) {
      leftWall.current.visible = leftOn;
      leftWall.current.position.set(l * MM - t / 2, h / 2, ((zb + zf) / 2) * MM);
      leftWall.current.scale.set(t, h, (zf - zb) * MM);
    }
    if (rightWall.current) {
      rightWall.current.visible = rightOn;
      rightWall.current.position.set(r * MM + t / 2, h / 2, ((zb + zf) / 2) * MM);
      rightWall.current.scale.set(t, h, (zf - zb) * MM);
    }
    // el zócalo corre al pie de cada pared, por la cara que da al ambiente
    const sh = SKIRT_HEIGHT * MM;
    const st = SKIRT_THICK * MM;
    if (backSkirt.current) {
      backSkirt.current.visible = backOn;
      backSkirt.current.position.set(((l + r) / 2) * MM, sh / 2, zb * MM + st / 2);
      backSkirt.current.scale.set((r - l) * MM, sh, st);
    }
    if (leftSkirt.current) {
      leftSkirt.current.visible = leftOn;
      leftSkirt.current.position.set(l * MM + st / 2, sh / 2, ((zb + zf) / 2) * MM + st / 2);
      leftSkirt.current.scale.set(st, sh, (zf - zb) * MM - st);
    }
    if (rightSkirt.current) {
      rightSkirt.current.visible = rightOn;
      rightSkirt.current.position.set(r * MM - st / 2, sh / 2, ((zb + zf) / 2) * MM + st / 2);
      rightSkirt.current.scale.set(st, sh, (zf - zb) * MM - st);
    }
  });

  const cove = useMemo(coveGeometry, []);
  useEffect(() => () => cove.dispose(), [cove]);
  const catcher = useMemo(shadowCatcher, []);
  useEffect(() => () => catcher.geometry.dispose(), [catcher]);

  return (
    <group ref={root} userData={{ noContact: true }}>
      <group ref={ground}>
      <mesh geometry={cove} material={mats.cove} position={[0, -COVE_DROP, 0]} receiveShadow />
      {/* piso: en el showroom se pierde en el fondo; en estudio solo queda la sombra */}
      <mesh ref={base} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow material={mats.floor}>
        <planeGeometry args={[FLOOR_SIZE, FLOOR_SIZE]} />
      </mesh>
      <mesh ref={next} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0002, 0]} receiveShadow material={mats.floorNext}>
        <planeGeometry args={[FLOOR_SIZE, FLOOR_SIZE]} />
      </mesh>
      </group>
      <mesh geometry={catcher.geometry} receiveShadow material={[mats.shadow, mats.wallShadow]} userData={{ fake: true }} raycast={() => null} />
      {/* la pared del estudio: no hace sombra ni la ve el trazado */}
      <mesh ref={studioWall} material={mats.studioWall} userData={{ fake: true }} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
      </mesh>

      <mesh ref={backWall} material={mats.wall} receiveShadow castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh ref={leftWall} material={mats.wallLeft} receiveShadow castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh ref={rightWall} material={mats.wallRight} receiveShadow castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh ref={backSkirt} material={mats.skirt} receiveShadow castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh ref={leftSkirt} material={mats.skirt} receiveShadow castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      <mesh ref={rightSkirt} material={mats.skirt} receiveShadow castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      {items.length > 0 && <RoomDecor items={items} planned={planned.length} furniture={content.furniture} />}
    </group>
  );
}
