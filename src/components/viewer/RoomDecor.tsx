"use client";

/**
 * Lo que arma el ambiente alrededor del mueble ("Piso y paredes"): la
 * alfombra, la planta grande, el cuadro, la lámpara de pie, la banqueta y el
 * colgante del comedor. Dónde va cada cosa lo decide `ambientPlan`
 * (src/lib/ambient.ts); acá se dibuja.
 *
 * No es parte del mueble: no está en el armado ni en el despiece, como la
 * pared y el piso. Cuánto se muestra depende de la calidad (`decorDensity`), y
 * lo que en algún giro de la cámara quede entre ella y el mueble se esconde:
 * el ambiente nunca tapa lo que se está configurando.
 *
 * Formas propias, sin bajar nada (la alfombra, el cuadro, la lámpara, la
 * banqueta), salvo la planta y el colgante, que son modelos de Poly Haven
 * (CC0) de public/models. Ver docs/arte-direccion.md.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { useQuality } from "@umbral/render-kit";
import { ambientForDensity, blocks, type AmbientItem, type Box } from "@umbral/render-kit-interiors";

import { useSceneAnim } from "./anim";
import { loadModel, MM } from "./PartNode";

// ——— materiales: los de docs/arte-direccion.md ———

/** un lienzo dibujado, como textura de color */
function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** ruido estable (sin azar): la misma alfombra cada vez */
const noise = (i: number) => {
  const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Las alfombras: lana cruda con guarda (dormitorio), lana gris topo con
 * rayas finas (living) y yute tejido (comedor). La trama se dibuja punto por
 * punto con un ruido parejo: de cerca se ve el pelo, de lejos un tono liso.
 */
const RUGS = [
  { base: "#ddd5c6", band: "#c3b7a4", stripes: 0 },
  { base: "#d3cbbd", band: "#a89a86", stripes: 0 },
  { base: "#bcb1a1", band: "#9d9080", stripes: 7 },
] as const;
const JUTE = { base: "#c2b08f", dark: "#8f7b5a" };

function rugTexture(variant: number): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    if (variant === 1) {
      // yute: una cestería fina y pareja, que de lejos se lee como un tono liso con textura
      ctx.fillStyle = JUTE.base;
      ctx.fillRect(0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          // hilos de 3 px que se cruzan en damero de 6: apenas más oscuros donde pasa uno por debajo
          const under = ((x / 6) | 0) % 2 === ((y / 6) | 0) % 2;
          const thread = under ? Math.abs((x % 6) - 2.5) : Math.abs((y % 6) - 2.5);
          const n = -thread * 2.2 + (noise(x * 13 + y * 7919) - 0.5) * 10 + (noise((x >> 4) * 31 + (y >> 4) * 977) - 0.5) * 6;
          const i = (y * w + x) * 4;
          img.data[i] += n;
          img.data[i + 1] += n;
          img.data[i + 2] += n * 0.9;
        }
      ctx.putImageData(img, 0, 0);
      // el ribete de algodón, angosto
      ctx.strokeStyle = JUTE.dark;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 5;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.globalAlpha = 1;
      return;
    }
    const r = RUGS[variant] ?? RUGS[0];
    ctx.fillStyle = r.base;
    ctx.fillRect(0, 0, w, h);
    // la guarda: una banda fina a 6 % del borde
    ctx.strokeStyle = r.band;
    ctx.lineWidth = 7;
    ctx.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
    for (let i = 0; i < r.stripes; i++) {
      ctx.fillStyle = r.band;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(w * 0.12, h * (0.2 + i * 0.1), w * 0.76, 2);
    }
    ctx.globalAlpha = 1;
    // el pelo de la lana
    const img = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < w * h; i++) {
      const n = (noise(i) - 0.5) * 16 + (noise(i >> 3) - 0.5) * 6;
      img.data[i * 4] += n;
      img.data[i * 4 + 1] += n;
      img.data[i * 4 + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
  });
}

/**
 * Las láminas de los cuadros: composiciones abstractas en la paleta del
 * ambiente (arcilla, salvia, arena, tinta), con su paspartú blanco. Son
 * nuestras: ninguna copia una obra.
 */
const INKS = ["#b7836a", "#8f9c86", "#d7c3a3", "#4c5560", "#c9a77c", "#e9e1d3"];
function printTexture(variant: number, w: number, h: number): THREE.CanvasTexture {
  const W = 512;
  const H = Math.round((W * h) / w);
  return canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(0, 0, W, H);
    const m = Math.min(W, H) * 0.13;
    const x0 = m;
    const y0 = m;
    const iw = W - 2 * m;
    const ih = H - 2 * m;
    ctx.fillStyle = "#efe9de";
    ctx.fillRect(x0, y0, iw, ih);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, iw, ih);
    ctx.clip();
    const c = (k: number) => INKS[(variant * 2 + k) % INKS.length];
    if (variant % 4 === 0) {
      // un arco y un sol
      ctx.fillStyle = c(0);
      ctx.beginPath();
      ctx.arc(x0 + iw * 0.5, y0 + ih, iw * 0.42, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = c(3);
      ctx.beginPath();
      ctx.arc(x0 + iw * 0.7, y0 + ih * 0.32, iw * 0.1, 0, 2 * Math.PI);
      ctx.fill();
    } else if (variant % 4 === 1) {
      // horizonte: dos campos y una línea
      ctx.fillStyle = c(1);
      ctx.fillRect(x0, y0 + ih * 0.58, iw, ih * 0.42);
      ctx.fillStyle = c(2);
      ctx.fillRect(x0, y0 + ih * 0.46, iw, ih * 0.12);
      ctx.strokeStyle = c(3);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0 + iw * 0.1, y0 + ih * 0.3);
      ctx.bezierCurveTo(x0 + iw * 0.4, y0 + ih * 0.1, x0 + iw * 0.6, y0 + ih * 0.5, x0 + iw * 0.9, y0 + ih * 0.28);
      ctx.stroke();
    } else if (variant % 4 === 2) {
      // formas recortadas, como un collage
      ctx.fillStyle = c(0);
      ctx.beginPath();
      ctx.ellipse(x0 + iw * 0.36, y0 + ih * 0.55, iw * 0.26, ih * 0.3, -0.3, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = c(1);
      ctx.fillRect(x0 + iw * 0.5, y0 + ih * 0.18, iw * 0.3, ih * 0.5);
      ctx.fillStyle = c(3);
      ctx.fillRect(x0 + iw * 0.18, y0 + ih * 0.82, iw * 0.64, 3);
    } else {
      // líneas verticales de tinta, como un grabado
      ctx.strokeStyle = c(3);
      for (let i = 0; i < 9; i++) {
        ctx.lineWidth = 1.5 + noise(i) * 3;
        ctx.beginPath();
        const x = x0 + iw * (0.14 + i * 0.09);
        ctx.moveTo(x, y0 + ih * (0.2 + noise(i + 3) * 0.2));
        ctx.lineTo(x + (noise(i + 7) - 0.5) * 14, y0 + ih * (0.7 + noise(i + 11) * 0.15));
        ctx.stroke();
      }
      ctx.fillStyle = c(0);
      ctx.beginPath();
      ctx.arc(x0 + iw * 0.3, y0 + ih * 0.25, iw * 0.08, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
    // el papel: un grano muy suave
    const img = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < W * H; i++) {
      const n = (noise(i * 3) - 0.5) * 7;
      img.data[i * 4] += n;
      img.data[i * 4 + 1] += n;
      img.data[i * 4 + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
  });
}

const FRAMES = ["#a98557", "#2a2a2b", "#efece6", "#8b6a45"];

/**
 * Las texturas dibujadas, una vez por variante: dibujar una alfombra lleva
 * unos milisegundos y no se repite al cambiar una medida del mueble.
 */
const drawn = new Map<string, THREE.CanvasTexture>();
function cached(key: string, make: () => THREE.CanvasTexture) {
  let t = drawn.get(key);
  if (!t) drawn.set(key, (t = make()));
  return t;
}

/** una caja (m) como geometría ya movida a su lugar: para unir varias en una sola malla */
const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** el marco del cuadro: cuatro varillas en una sola geometría (un solo dibujo) */
function frameGeometry(w: number, h: number, d: number, bar: number) {
  return mergeGeometries([boxAt(w, bar, d, 0, h / 2 - bar / 2, 0), boxAt(w, bar, d, 0, -h / 2 + bar / 2, 0), boxAt(bar, h - 2 * bar, d, -w / 2 + bar / 2, 0, 0), boxAt(bar, h - 2 * bar, d, w / 2 - bar / 2, 0, 0)])!;
}

/** la alfombra: una placa de esquinas redondeadas, apenas alta, con la textura a su medida */
function rugGeometry(w: number, d: number, t: number) {
  const r = Math.min(0.06, w / 4, d / 4);
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -d / 2);
  s.lineTo(w / 2 - r, -d / 2);
  s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
  s.lineTo(w / 2, d / 2 - r);
  s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
  s.lineTo(-w / 2 + r, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
  s.lineTo(-w / 2, -d / 2 + r);
  s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 4 });
  // de la forma (en metros) a 0..1: la textura entra entera
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w + 0.5, uv.getY(i) / d + 0.5);
  // acostada, con la cara de arriba mirando arriba
  g.rotateX(-Math.PI / 2);
  return g;
}

/** la lámpara de pie: base y vara de bronce en una malla, la pantalla de lino en otra */
function floorLampGeometry(h: number, segments: number) {
  const base = new THREE.CylinderGeometry(0.15, 0.16, 0.022, segments).translate(0, 0.011, 0);
  const rod = new THREE.CylinderGeometry(0.009, 0.009, h - 0.3, Math.max(8, segments / 3)).translate(0, (h - 0.3) / 2 + 0.02, 0);
  const metal = mergeGeometries([base.toNonIndexed(), rod.toNonIndexed()])!;
  const shade = new THREE.CylinderGeometry(0.17, 0.21, 0.32, segments, 1, true).translate(0, h - 0.16, 0);
  return { metal, shade };
}

/** la banqueta: un almohadón tapizado sobre cuatro patas de roble */
function benchGeometry(w: number, h: number, d: number, segments: number) {
  const seat = new RoundedBoxGeometry(w, 0.13, d, Math.max(1, segments / 8), 0.035).translate(0, h - 0.065, 0);
  const legH = h - 0.13;
  const legs = mergeGeometries(
    [-1, 1].flatMap((sx) => [-1, 1].map((sz) => new THREE.CylinderGeometry(0.018, 0.013, legH, 12).translate(sx * (w / 2 - 0.07), legH / 2, sz * (d / 2 - 0.06)).toNonIndexed())),
  )!;
  return { seat, legs };
}

type Mats = ReturnType<typeof makeMaterials>;
function makeMaterials() {
  return {
    brass: new THREE.MeshStandardMaterial({ color: "#b08d57", metalness: 1, roughness: 0.38 }),
    linen: new THREE.MeshStandardMaterial({ color: "#ece4d6", roughness: 0.95, side: THREE.DoubleSide }),
    boucle: new THREE.MeshStandardMaterial({ color: "#dcd2c2", roughness: 1 }),
    oak: new THREE.MeshStandardMaterial({ color: "#a98257", roughness: 0.6 }),
    cord: new THREE.MeshStandardMaterial({ color: "#1d1d1d", roughness: 0.7 }),
  };
}

/** una cosa del ambiente con su forma */
function Item({ item, mats, segments, lowPoly }: { item: AmbientItem; mats: Mats; segments: number; lowPoly: boolean }) {
  const [w, h, d] = item.size.map((v) => v * MM);
  const y0 = item.position[1];
  const built = useMemo(() => {
    const dispose: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (dispose.push(x), x);
    let node: React.ReactNode = null;
    if (item.kind === "alfombra") {
      const map = cached(`rug:${item.variant}`, () => rugTexture(item.variant));
      const mat = keep(new THREE.MeshStandardMaterial({ map, roughness: 1 }));
      node = <mesh geometry={keep(rugGeometry(w, d, h))} material={mat} receiveShadow />;
    } else if (item.kind === "cuadro") {
      const bar = Math.min(w, h) * 0.035 + 0.012;
      const frame = keep(new THREE.MeshStandardMaterial({ color: FRAMES[item.variant % FRAMES.length], roughness: 0.55 }));
      const pw = w - 2 * bar;
      const ph = h - 2 * bar;
      const print = keep(new THREE.MeshStandardMaterial({ map: cached(`print:${item.variant}:${(pw / ph).toFixed(2)}`, () => printTexture(item.variant, pw, ph)), roughness: 0.85 }));
      node = (
        <group position={[0, h / 2, d / 2]}>
          <mesh geometry={keep(frameGeometry(w, h, d, bar))} material={frame} castShadow receiveShadow />
          <mesh geometry={keep(new THREE.PlaneGeometry(w - 2 * bar, h - 2 * bar))} material={print} position={[0, 0, d / 2 - 0.008]} receiveShadow />
        </group>
      );
    } else if (item.kind === "lampara-pie") {
      const g = floorLampGeometry(h, segments);
      keep(g.metal);
      keep(g.shade);
      node = (
        <>
          <mesh geometry={g.metal} material={mats.brass} castShadow receiveShadow />
          <mesh geometry={g.shade} material={mats.linen} castShadow receiveShadow />
        </>
      );
    } else if (item.kind === "banqueta") {
      const g = benchGeometry(w, h, d, segments);
      keep(g.seat);
      keep(g.legs);
      node = (
        <>
          <mesh geometry={g.seat} material={mats.boucle} castShadow receiveShadow />
          <mesh geometry={g.legs} material={mats.oak} castShadow receiveShadow />
        </>
      );
    } else if (item.kind === "colgante") {
      // el cable sube hasta el techo (2,9 m), desde la tapa de la lámpara
      const top = 2.9 - (y0 * MM + h);
      node = (
        <>
          <Model id="lampara-colgante" size={[w / MM, h / MM, d / MM]} />
          {top > 0 && <mesh geometry={keep(new THREE.CylinderGeometry(0.0025, 0.0025, top, 6).translate(0, h + top / 2, 0))} material={mats.cord} />}
        </>
      );
    } else if (item.kind === "planta") {
      node = <Model id={lowPoly ? "planta-alta-lod" : "planta-alta"} lod={lowPoly ? undefined : "planta-alta-lod"} size={[w / MM, h / MM, d / MM]} />;
    }
    return { node, dispose };
    // solo lo que cambia la forma: moverse de lugar no rehace nada
  }, [item.kind, item.variant, w, h, d, y0, mats, segments, lowPoly]);
  useEffect(() => () => built.dispose.forEach((x) => x.dispose()), [built]);
  return <>{built.node}</>;
}

/**
 * Un modelo de public/models apoyado en la base de su caja, a su medida real
 * (se achica entero si no entra). Con `lod`, de lejos pasa al modelo liviano.
 */
function Model({ id, lod, size }: { id: string; lod?: string; size: readonly number[] }) {
  const [object, setObject] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    const fitIn = (scene: THREE.Object3D) => {
      const copy = scene.clone(true);
      const box = new THREE.Box3().setFromObject(copy);
      const dims = box.getSize(new THREE.Vector3());
      const k = Math.min((size[0] * MM) / dims.x, (size[1] * MM) / dims.y, (size[2] * MM) / dims.z, 1.0001);
      copy.scale.setScalar(k);
      const fitted = new THREE.Box3().setFromObject(copy);
      const center = fitted.getCenter(new THREE.Vector3());
      copy.position.set(-center.x, -fitted.min.y, -center.z);
      const holder = new THREE.Group();
      holder.add(copy);
      return holder;
    };
    Promise.all([loadModel(id), lod ? loadModel(lod) : null])
      .then(([near, far]) => {
        if (!alive) return;
        if (!far) return setObject(fitIn(near));
        // de cerca la completa; desde 7 m, la liviana (de ahí no se distinguen)
        const l = new THREE.LOD();
        l.addLevel(fitIn(near), 0);
        l.addLevel(fitIn(far), 7);
        setObject(l);
      })
      .catch(() => {
        // sin el modelo no se dibuja: es ambientación
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, lod, size[0], size[1], size[2]]);
  return object ? <primitive object={object} /> : null;
}

/** el centro y las esquinas de una caja (m): adonde mira la cámara cuando mira el mueble */
function targetsOf(b: Box): THREE.Vector3[] {
  const out = [new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2)];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1] + 0.02, b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push(new THREE.Vector3(x, y, z));
  return out;
}

/**
 * El ambiente armado. `items`: todo lo planeado (en mm); `furniture`: las
 * cajas del mueble (mm), para no taparlo nunca.
 */
export function RoomDecor({ items, furniture }: { items: AmbientItem[]; furniture: Box[] }) {
  const anim = useSceneAnim();
  const quality = useQuality();
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const shown = useMemo(() => ambientForDensity(items, quality.settings.decorDensity), [items, quality.settings.decorDensity]);
  const segments = quality.level === "alta" ? 48 : quality.level === "media" ? 32 : 20;
  const lowPoly = quality.level === "baja";
  // para la herramienta de mediciones: con qué nivel y cuánto del ambiente se muestra
  useEffect(() => {
    const w = window as unknown as { __medidaBench?: Record<string, unknown> };
    w.__medidaBench = { ...(w.__medidaBench ?? {}), ambient: { level: quality.level, planned: items.length, shown: shown.map((i) => i.kind) } };
  }, [quality.level, items.length, shown]);
  const mats = useMemo(makeMaterials, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const root = useRef<THREE.Group>(null);
  const nodes = useRef(new Map<string, THREE.Group>());
  // las cajas en metros, un poco achicadas: rozar el borde de una hoja no es tapar
  const boxes = useMemo(
    () =>
      shown.map((it) => {
        // (un cuadro mide 3 cm de espesor: se achica cada lado como mucho un cuarto)
        const s = it.size.map((v) => Math.min(0.04, (v * MM) / 4));
        return { id: it.id, flat: it.kind === "alfombra", box: { min: [0, 1, 2].map((k) => it.position[k] * MM + s[k]), max: [0, 1, 2].map((k) => (it.position[k] + it.size[k]) * MM - s[k]) } as Box };
      }),
    [shown],
  );
  const targets = useMemo(() => furniture.flatMap((b) => targetsOf({ min: [b.min[0] * MM, b.min[1] * MM, b.min[2] * MM], max: [b.max[0] * MM, b.max[1] * MM, b.max[2] * MM] })), [furniture]);
  const hidden = useRef(new Map<string, number>());
  const local = useMemo(() => new THREE.Vector3(), []);
  const inverse = useMemo(() => new THREE.Matrix4(), []);
  const tick = useRef(0);

  useFrame(() => {
    const g = root.current;
    if (!g) return;
    const on = anim.room.v;
    g.visible = on > 0.02;
    if (!g.visible) return;
    // crece en su lugar con el ambiente
    const k = 0.6 + 0.4 * Math.min(1, on);
    // lo que se interpone entre la cámara y el mueble, afuera (cada pocos cuadros alcanza)
    if (tick.current++ % 3 === 0) {
      inverse.copy(g.matrixWorld).invert();
      local.copy(camera.position).applyMatrix4(inverse);
      const cam = [local.x, local.y, local.z];
      let changed = false;
      for (const { id, flat, box } of boxes) {
        if (flat) continue;
        const blocked = targets.some((t) => blocks(box, cam, [t.x, t.y, t.z]));
        const was = hidden.current.get(id) ?? 0;
        // se esconde enseguida; vuelve recién cuando deja de tapar un rato
        const next = blocked ? 6 : Math.max(0, was - 1);
        if ((was > 0) !== (next > 0)) changed = true;
        hidden.current.set(id, next);
      }
      // la sombra está hecha con lo que había: se rehace
      if (changed) gl.shadowMap.needsUpdate = true;
    }
    for (const it of shown) {
      const n = nodes.current.get(it.id);
      if (!n) continue;
      n.visible = (hidden.current.get(it.id) ?? 0) === 0;
      n.scale.setScalar(it.kind === "alfombra" ? 1 : k);
    }
  });

  return (
    <group ref={root} userData={{ noContact: true, ambient: true }}>
      {shown.map((it) => (
        <group
          key={it.id}
          ref={(n) => {
            if (n) nodes.current.set(it.id, n);
            else nodes.current.delete(it.id);
          }}
          // el punto de apoyo de cada cosa: abajo y al centro de su caja
          position={[(it.position[0] + it.size[0] / 2) * MM, it.position[1] * MM, (it.position[2] + (it.kind === "cuadro" ? 0 : it.size[2] / 2)) * MM]}
        >
          <Item item={it} mats={mats} segments={segments} lowPoly={lowPoly} />
        </group>
      ))}
    </group>
  );
}
