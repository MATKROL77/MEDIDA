/**
 * Las piezas se dibujan juntas: una malla por material (BatchedMesh) en vez de
 * una por pieza.
 *
 * Cada pieza sigue siendo su malla de siempre (PartNode), con sus resortes, sus
 * puertas que giran, sus cajones que salen y el clic para elegir el módulo. Esa
 * malla queda como "molde": vive en una capa que la cámara no dibuja (ni las
 * sombras), pero el clic la sigue tocando y el modo foto (trazado de rayos) la
 * sigue viendo tal cual. Lo que se dibuja es la tanda: antes de cada dibujo se
 * copian a la tanda la posición, la visibilidad y la forma de cada molde. Una
 * tanda junta las piezas con el mismo material, la misma forma de datos y las
 * mismas sombras: un placard de 400 piezas pasa a ser unas decenas de dibujos.
 *
 * Nada de esto crea geometrías ni materiales al cambiar una medida: la tanda
 * copia los vértices nuevos sobre el lugar que ya tenía reservado.
 */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/** la capa de los moldes: ni la cámara ni las sombras la dibujan; el clic sí la mira */
export const PROXY_LAYER = 7;

/**
 * Cómo se agrupa una malla en su tanda. Una pieza puede pedir dibujarse con otro
 * material y un color propio (la ropa: un material por tela, el color de cada
 * prenda va por instancia).
 */
export type BatchAs = { material: THREE.Material; color: THREE.Color };

const sigCache = new WeakMap<THREE.BufferGeometry, string>();

/** marca una geometría como cambiada en el lugar (mismos atributos, datos nuevos) */
export function touch(g: THREE.BufferGeometry) {
  sigCache.delete(g);
  g.userData.rev = ((g.userData.rev as number | undefined) ?? 0) + 1;
}

/** la forma de los datos de una geometría: dos geometrías con la misma pueden ir en la misma tanda */
const rev = (g: THREE.BufferGeometry) =>
  (g.userData.rev as number | undefined) ?? 0;

function signature(g: THREE.BufferGeometry): string {
  let s = sigCache.get(g);
  if (s === undefined) {
    const parts: string[] = [];
    for (const name of Object.keys(g.attributes).sort()) {
      const a = g.attributes[name] as THREE.BufferAttribute;
      parts.push(`${name}${a.itemSize}${a.normalized ? "n" : ""}`);
    }
    s = `${parts.join(",")}${g.index ? "|i" : ""}`;
    sigCache.set(g, s);
  }
  return s;
}

type GeoSlot = {
  id: number;
  refs: number;
  rev: number;
  verts: number;
  indices: number;
};

class Batch {
  readonly mesh: THREE.BatchedMesh;
  readonly geos = new Map<THREE.BufferGeometry, GeoSlot>();
  /** instancias vivas (para saber si la tanda se dibuja) */
  live = 0;
  /** instancias que se ven en este cuadro: sin ninguna, la tanda ni se dibuja */
  shown = 0;
  boundsDirty = false;
  colored = false;

  constructor(
    readonly key: string,
    material: THREE.Material,
    sample: THREE.BufferGeometry,
    opts: { cast: boolean; receive: boolean; order: number },
  ) {
    const verts = Math.max(4096, sample.getAttribute("position").count * 4);
    const indices = sample.index ? Math.max(8192, sample.index.count * 4) : 0;
    this.mesh = new THREE.BatchedMesh(
      64,
      verts,
      indices || undefined,
      material,
    );
    this.mesh.castShadow = opts.cast;
    this.mesh.receiveShadow = opts.receive;
    this.mesh.renderOrder = opts.order;
    // las cajas que envuelven a cada pieza cambian en cada cuadro: el recorte por pieza lo hace la tanda
    this.mesh.frustumCulled = false;
    this.mesh.name = `tanda ${key.slice(0, 40)}`;
  }

  private reserve(g: THREE.BufferGeometry) {
    const m = this.mesh;
    const verts = g.getAttribute("position").count;
    const indices = g.index?.count ?? 0;
    if (
      m.unusedVertexCount >= verts &&
      (!g.index || m.unusedIndexCount >= indices)
    )
      return;
    // primero se compacta lo que quedó libre; si igual no entra, se agranda
    m.optimize();
    if (
      m.unusedVertexCount >= verts &&
      (!g.index || m.unusedIndexCount >= indices)
    )
      return;
    const used = (m as unknown as { _nextVertexStart: number })
      ._nextVertexStart;
    const usedIdx = (m as unknown as { _nextIndexStart: number })
      ._nextIndexStart;
    const maxV = (m as unknown as { _maxVertexCount: number })._maxVertexCount;
    const maxI = (m as unknown as { _maxIndexCount: number })._maxIndexCount;
    m.setGeometrySize(
      Math.max(maxV * 2, used + verts * 2),
      g.index ? Math.max(maxI * 2, usedIdx + indices * 2) : maxI,
    );
  }

  acquire(g: THREE.BufferGeometry): GeoSlot {
    let slot = this.geos.get(g);
    if (slot) {
      slot.refs++;
      if (slot.rev !== rev(g)) this.refresh(g, slot);
      return slot;
    }
    this.reserve(g);
    const id = this.mesh.addGeometry(g);
    slot = {
      id,
      refs: 1,
      rev: rev(g),
      verts: g.getAttribute("position").count,
      indices: g.index?.count ?? 0,
    };
    this.geos.set(g, slot);
    return slot;
  }

  /** la geometría cambió en el lugar: se copian los datos nuevos sobre lo reservado */
  refresh(g: THREE.BufferGeometry, slot: GeoSlot) {
    const verts = g.getAttribute("position").count;
    const indices = g.index?.count ?? 0;
    slot.rev = rev(g);
    if (verts <= slot.verts && indices <= slot.indices) {
      this.mesh.setGeometryAt(slot.id, g);
    } else {
      // ya no entra en su lugar: se va al final (las instancias que la usan se pasan a la nueva)
      const old = slot.id;
      this.reserve(g);
      const id = this.mesh.addGeometry(g);
      const info = (
        this.mesh as unknown as {
          _instanceInfo: { active: boolean; geometryIndex: number }[];
        }
      )._instanceInfo;
      info.forEach((inst, i) => {
        if (inst.active && inst.geometryIndex === old)
          this.mesh.setGeometryIdAt(i, id);
      });
      this.mesh.deleteGeometry(old);
      slot.id = id;
      slot.verts = verts;
      slot.indices = indices;
    }
    this.boundsDirty = true;
  }

  release(g: THREE.BufferGeometry) {
    const slot = this.geos.get(g);
    if (!slot) return;
    if (--slot.refs > 0) return;
    this.mesh.deleteGeometry(slot.id);
    this.geos.delete(g);
  }

  addInstance(slot: GeoSlot): number {
    const m = this.mesh;
    const info = m as unknown as {
      _instanceInfo: unknown[];
      _availableInstanceIds: unknown[];
    };
    if (
      info._instanceInfo.length >= m.maxInstanceCount &&
      info._availableInstanceIds.length === 0
    )
      m.setInstanceCount(m.maxInstanceCount * 2);
    this.live++;
    return m.addInstance(slot.id);
  }

  removeInstance(id: number) {
    this.mesh.deleteInstance(id);
    this.live--;
  }
}

type Slot = {
  batch: Batch;
  geometry: THREE.BufferGeometry;
  geo: GeoSlot;
  inst: number;
  color: THREE.Color | null;
};

type Entry = {
  mesh: THREE.Mesh;
  key: string;
  active: Slot | null;
  slots: Map<string, Slot>;
  geometry: THREE.BufferGeometry;
  rev: number;
  visible: boolean;
  matrix: Float32Array;
  seen: number;
  /** lo que decide la tanda, la última vez: si nada cambió no se arma la clave de nuevo */
  last: {
    material: THREE.Material | null;
    cast: boolean;
    receive: boolean;
    order: number;
    rev: number;
    as: BatchAs | undefined;
  };
};

/** una malla se puede dibujar en tanda: material único, sin grupos ni deformaciones */
function batchable(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (
    !m.isMesh ||
    (m as THREE.InstancedMesh).isInstancedMesh ||
    (m as THREE.BatchedMesh).isBatchedMesh ||
    (m as THREE.SkinnedMesh).isSkinnedMesh
  )
    return false;
  if (o.userData.fake || o.userData.noBatch) return false;
  const mat = m.material;
  if (!mat || Array.isArray(mat)) return false;
  // un sombreador propio tiene que saber dibujarse en tanda (lo declara él)
  if ((mat as THREE.ShaderMaterial).isShaderMaterial && !mat.userData.batchable)
    return false;
  const g = m.geometry;
  if (!g || g.groups.length > 1 || Object.keys(g.morphAttributes).length)
    return false;
  return !!g.getAttribute("position");
}

export class PartBatcher {
  /** donde cuelgan las tandas: en el origen de la escena (las matrices son las del mundo) */
  readonly root = new THREE.Group();
  private readonly batches = new Map<string, Batch>();
  private readonly entries = new Map<THREE.Mesh, Entry>();
  private stamp = 0;
  /** hay que volver a copiar antes del próximo dibujo */
  dirty = true;
  /** desde dónde se buscan los moldes */
  source: THREE.Object3D | null = null;
  /** contadores para medir (window.__medidaBench.batch) */
  readonly stats = {
    geometriesAdded: 0,
    geometriesRefreshed: 0,
    batches: 0,
    instances: 0,
    syncs: 0,
  };

  constructor() {
    this.root.name = "tandas";
    // el modo foto (trazado de rayos) no las ve: ahí van los moldes, que son mallas comunes
    this.root.userData.fake = true;
    // la sombra de apoyo sí: es un dibujo rápido como cualquier otro
    this.root.userData.batched = true;
  }

  private batchFor(
    key: string,
    material: THREE.Material,
    g: THREE.BufferGeometry,
    mesh: THREE.Mesh,
  ): Batch {
    let b = this.batches.get(key);
    if (!b) {
      b = new Batch(key, material, g, {
        cast: mesh.castShadow,
        receive: mesh.receiveShadow,
        order: mesh.renderOrder,
      });
      this.batches.set(key, b);
      this.root.add(b.mesh);
      this.stats.batches = this.batches.size;
    }
    return b;
  }

  private open(
    e: Entry,
    key: string,
    material: THREE.Material,
    color: THREE.Color | null,
  ): Slot {
    let slot = e.slots.get(key);
    if (slot && slot.geometry !== e.mesh.geometry) {
      this.close(slot);
      e.slots.delete(key);
      slot = undefined;
    }
    if (!slot) {
      const batch = this.batchFor(key, material, e.mesh.geometry, e.mesh);
      const before = batch.geos.size;
      const geo = batch.acquire(e.mesh.geometry);
      if (batch.geos.size > before) this.stats.geometriesAdded++;
      const inst = batch.addInstance(geo);
      slot = { batch, geometry: e.mesh.geometry, geo, inst, color: null };
      e.slots.set(key, slot);
    }
    if (color && (!slot.color || !slot.color.equals(color))) {
      slot.batch.mesh.setColorAt(slot.inst, color);
      slot.color = color.clone();
    }
    return slot;
  }

  private close(slot: Slot) {
    slot.batch.removeInstance(slot.inst);
    slot.batch.release(slot.geometry);
    slot.batch.boundsDirty = true;
  }

  private visit(mesh: THREE.Mesh, visible: boolean) {
    let e = this.entries.get(mesh);
    if (!e) {
      e = {
        mesh,
        key: "",
        active: null,
        slots: new Map(),
        geometry: mesh.geometry,
        rev: rev(mesh.geometry),
        visible: false,
        matrix: new Float32Array(16).fill(NaN),
        seen: 0,
        last: {
          material: null,
          cast: false,
          receive: false,
          order: 0,
          rev: -1,
          as: undefined,
        },
      };
      this.entries.set(mesh, e);
      mesh.layers.set(PROXY_LAYER);
    }
    e.seen = this.stamp;
    // la geometría cambió: otra (se reemplaza en las tandas) o la misma con datos nuevos (se copia)
    if (mesh.geometry !== e.geometry) {
      for (const [k, slot] of e.slots) {
        this.close(slot);
        e.slots.delete(k);
      }
      e.active = null;
      e.key = "";
      e.geometry = mesh.geometry;
      e.rev = rev(mesh.geometry);
    } else if (rev(mesh.geometry) !== e.rev) {
      e.rev = rev(mesh.geometry);
      for (const slot of e.slots.values()) {
        if (slot.geo.rev !== e.rev) {
          slot.batch.refresh(mesh.geometry, slot.geo);
          this.stats.geometriesRefreshed++;
        }
      }
    }
    const own = mesh.material as THREE.Material;
    const as = own.userData.batchAs as BatchAs | undefined;
    const l = e.last;
    if (
      l.material !== own ||
      l.cast !== mesh.castShadow ||
      l.receive !== mesh.receiveShadow ||
      l.order !== mesh.renderOrder ||
      l.rev !== e.rev ||
      l.as !== as ||
      !e.active
    ) {
      l.material = own;
      l.cast = mesh.castShadow;
      l.receive = mesh.receiveShadow;
      l.order = mesh.renderOrder;
      l.rev = e.rev;
      l.as = as;
      const material = as ? as.material : own;
      const key = `${material.uuid}|${signature(mesh.geometry)}|${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}`;
      if (key !== e.key) {
        if (e.active && e.visible)
          e.active.batch.mesh.setVisibleAt(e.active.inst, false);
        e.active = this.open(e, key, material, as ? as.color : null);
        e.key = key;
        e.matrix[0] = NaN;
        e.active.batch.mesh.setVisibleAt(e.active.inst, visible);
        e.visible = visible;
      }
    }
    if (
      as &&
      e.active &&
      (!e.active.color || !e.active.color.equals(as.color))
    ) {
      e.active.batch.mesh.setColorAt(e.active.inst, as.color);
      e.active.color = as.color.clone();
    }
    const slot = e.active!;
    if (visible !== e.visible) {
      slot.batch.mesh.setVisibleAt(slot.inst, visible);
      e.visible = visible;
      slot.batch.boundsDirty = true;
    }
    if (!visible) return;
    const m = mesh.matrixWorld.elements;
    const last = e.matrix;
    let same = true;
    for (let i = 0; i < 16; i++)
      if (last[i] !== m[i]) {
        same = false;
        break;
      }
    if (same) return;
    last.set(m);
    slot.batch.mesh.setMatrixAt(slot.inst, mesh.matrixWorld);
    slot.batch.boundsDirty = true;
  }

  private walk(node: THREE.Object3D, visible: boolean) {
    const kids = node.children;
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      const v = visible && c.visible;
      if (batchable(c)) this.visit(c, v);
      if (c.children.length) this.walk(c, v);
    }
  }

  /** copia los moldes a las tandas; se llama justo antes de dibujar (con las matrices ya al día) */
  sync() {
    if (!this.dirty || !this.source) return;
    this.dirty = false;
    this.stamp++;
    this.stats.syncs++;
    this.walk(this.source, this.source.visible);
    // lo que ya no está: se saca de su tanda
    for (const [mesh, e] of this.entries) {
      if (e.seen === this.stamp) continue;
      for (const slot of e.slots.values()) this.close(slot);
      this.entries.delete(mesh);
      mesh.layers.set(0);
    }
    for (const b of this.batches.values()) b.shown = 0;
    for (const e of this.entries.values())
      if (e.active && e.visible) e.active.batch.shown++;
    let instances = 0;
    for (const b of this.batches.values()) {
      b.mesh.visible = b.shown > 0;
      instances += b.live;
      if (b.boundsDirty) {
        // las tandas transparentes se ordenan por su centro: se recalcula en el próximo dibujo
        b.mesh.boundingSphere = null;
        b.mesh.boundingBox = null;
        b.boundsDirty = false;
      }
    }
    this.stats.instances = instances;
  }

  dispose() {
    for (const e of this.entries.values()) e.mesh.layers.set(0);
    this.entries.clear();
    for (const b of this.batches.values()) {
      b.mesh.dispose();
      this.root.remove(b.mesh);
    }
    this.batches.clear();
  }
}

/** ?tandas=0 dibuja como antes, una malla por pieza (para comparar) */
function batchingWanted(): boolean {
  if (typeof window === "undefined") return true;
  return new URLSearchParams(window.location.search).get("tandas") !== "0";
}

/**
 * Dibuja en tandas todo lo que cuelga del grupo que devuelve (las piezas del
 * mueble). Las tandas se ponen al día una vez por cuadro, en el primer dibujo
 * con la cámara de la escena: con las matrices ya calculadas y antes de las
 * sombras. Otros dibujos del mismo cuadro (la sombra de apoyo, que mira desde
 * abajo) usan lo que quedó.
 */
export function usePartBatcher() {
  const source = useRef<THREE.Group>(null);
  const scene = useThree((s) => s.scene);
  const raycaster = useThree((s) => s.raycaster);
  const get = useThree((s) => s.get);
  const batcher = useMemo(
    () => (batchingWanted() ? new PartBatcher() : null),
    [],
  );
  useEffect(() => {
    if (!batcher) return;
    batcher.source = source.current;
    scene.add(batcher.root);
    // los moldes están en su capa: el clic tiene que mirarla
    raycaster.layers.enable(PROXY_LAYER);
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) {
      prev.apply(this, args);
      if (args[2] === get().camera) batcher.sync();
    };
    const w = window as unknown as { __medidaBench?: Record<string, unknown> };
    w.__medidaBench = { ...(w.__medidaBench ?? {}), batch: batcher.stats };
    return () => {
      scene.onBeforeRender = prev;
      scene.remove(batcher.root);
      raycaster.layers.disable(PROXY_LAYER);
      batcher.dispose();
    };
  }, [batcher, scene, raycaster, get]);
  // cada cuadro hay que volver a mirar: algo pudo moverse
  useFrame(() => {
    if (batcher) batcher.dirty = true;
  });
  return source;
}
