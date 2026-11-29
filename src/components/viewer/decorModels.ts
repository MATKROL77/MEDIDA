/**
 * La carga de los objetos de ambientación (public/models, ver
 * docs/model-spec.md). Cada objeto viene en dos versiones: `<id>.lod1.glb`,
 * liviano (pocos triángulos y texturas de 128 px), y `<id>.glb`, el definitivo.
 * Primero se baja y se muestra el liviano; después el definitivo, que lo
 * reemplaza en el mismo lugar. Nunca se saca lo que ya se ve hasta tener con
 * qué reemplazarlo: el objeto no parpadea ni desaparece.
 *
 * En el nivel de calidad bajo se queda con el liviano: el definitivo ni se baja.
 *
 * Cada archivo se baja una sola vez por página y cada uso es una copia que
 * comparte geometría y texturas.
 */

import { useEffect, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

import { useQuality } from "@umbral/render-kit";

/** milímetros a metros (lo mismo que `MM` de PartNode) */
const MM = 0.001;

const gltf = typeof window === "undefined" ? null : new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const files = new Map<string, Promise<THREE.Object3D>>();
const ready = new Map<string, THREE.Object3D>();

/** un archivo de public/models: se baja una vez */
export function loadModelFile(name: string): Promise<THREE.Object3D> {
  let p = files.get(name);
  if (!p) {
    p = gltf!.loadAsync(`/models/${name}.glb`).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          // la geometría viene comprimida en enteros (meshopt): el modo foto solo lee números comunes
          for (const [attrName, attr] of Object.entries(m.geometry.attributes)) {
            const a = attr as THREE.BufferAttribute;
            if (a.array instanceof Float32Array && !a.normalized) continue;
            const out = new Float32Array(a.count * a.itemSize);
            for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
            m.geometry.setAttribute(attrName, new THREE.BufferAttribute(out, a.itemSize));
          }
        }
      });
      ready.set(name, g.scene);
      return g.scene;
    });
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return p;
}

/** apoya la copia en la base de su caja y la centra, a su medida real (si la caja es más chica, se achica entera) */
function place(scene: THREE.Object3D, size: number[]): THREE.Object3D {
  const copy = scene.clone(true);
  const box = new THREE.Box3().setFromObject(copy);
  const dims = box.getSize(new THREE.Vector3());
  const k = Math.min((size[0] * MM) / dims.x, (size[1] * MM) / dims.y, (size[2] * MM) / dims.z, 1.0001);
  copy.scale.setScalar(k);
  const fitted = new THREE.Box3().setFromObject(copy);
  const center = fitted.getCenter(new THREE.Vector3());
  copy.position.set(-center.x, -fitted.min.y - (size[1] * MM) / 2, -center.z);
  return copy;
}

/**
 * El objeto `id` listo para montar en una caja de `size` (mm): primero el
 * liviano, después el definitivo. Devuelve null solo hasta que llega el primero.
 */
export function useDecorModel(id: string, size: number[]): THREE.Object3D | null {
  const low = useQuality().level === "baja";
  const [shown, setShown] = useState<{ key: string; lod: 0 | 1; object: THREE.Object3D } | null>(null);
  const key = `${id}:${size.join("x")}`;
  useEffect(() => {
    let alive = true;
    let best: 0 | 1 | null = shown?.key === key ? shown.lod : null;
    const show = (lod: 0 | 1, scene: THREE.Object3D) => {
      // nunca se vuelve a una versión peor de la que ya está
      if (!alive || (best !== null && best <= lod && !(low && lod === 1 && best === 0))) return;
      best = lod;
      setShown({ key, lod, object: place(scene, size) });
    };
    const definitive = () => {
      if (!low) void loadModelFile(id).then((s) => show(0, s), () => {});
    };
    // si el definitivo ya está en memoria (otro uso del mismo objeto), va directo
    const cached = !low && ready.get(id);
    if (cached) show(0, cached);
    else if (best !== 0 || low) {
      // el liviano primero; el definitivo cuando el liviano llegó (o si no existe)
      loadModelFile(`${id}.lod1`).then(
        (s) => {
          show(1, s);
          definitive();
        },
        () => {
          if (low) void loadModelFile(id).then((s) => show(0, s), () => {});
          else definitive();
        },
      );
    }
    return () => {
      alive = false;
    };
    // la versión que ya se ve se lee al cambiar de objeto o de nivel, no la sigue
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, low]);
  return shown?.object ?? null;
}
