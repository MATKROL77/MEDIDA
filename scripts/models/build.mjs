/**
 * Prepara los objetos de ambientación para la web: de los originales de
 * public/models/src/<id>/ (glTF o GLB, ver docs/model-spec.md) arma, en
 * public/models/:
 *
 * - `<id>.glb`: el definitivo (LOD 0). Geometría sin repetidos, soldada y
 *   unida por material, simplificada solo si se pasa del presupuesto de
 *   triángulos, texturas WebP de 512 px y geometría cuantizada y comprimida
 *   con meshopt (el decodificador viaja en el
 *   propio JS del sitio: no se baja nada de otro lado).
 * - `<id>.lod1.glb`: el liviano (LOD 1), lo primero que se baja y lo único en
 *   el nivel de calidad bajo. Simplificado a un octavo o al presupuesto, con
 *   texturas WebP de 128 px.
 * - `manifest.json`: triángulos y bytes de cada uno, para la medición.
 * - src/lib/decor-models.ts: la medida real (mm) de cada objeto, para que el
 *   motor los acomode sin estirarlos. Sale de los originales: si no cambiaron,
 *   no cambia.
 *
 *   npm run models:build            (todos)
 *   npm run models:build -- planta  (uno o más por nombre)
 *
 * No sale a internet. Los originales se bajan con `npm run models:fetch`.
 * KTX2: @gltf-transform lo arma con `toktx` (KTX-Software). Si no está
 * instalado, las texturas quedan en WebP, que el navegador decodifica solo; ver
 * docs/model-spec.md.
 */
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, flatten, getBounds, join, meshopt, prune, simplify, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

import { MODELS } from "./list.mjs";

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const out = path.join(root, "public/models");
const src = path.join(out, "src");

/** presupuesto por objeto (ver docs/model-spec.md) */
export const BUDGET = {
  lod0: { triangles: 30_000, texture: 512 },
  lod1: { triangles: 2_500, ratio: 1 / 8, texture: 128 },
};

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

const exists = (file) =>
  stat(file).then(
    () => true,
    () => false,
  );

function triangles(doc) {
  let n = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const p of mesh.listPrimitives()) {
      const index = p.getIndices();
      n += (index ? index.getCount() : p.getAttribute("POSITION").getCount()) / 3;
    }
  return Math.round(n);
}

/** el original de un objeto: el primer .gltf o .glb de su carpeta */
async function source(id) {
  const dir = path.join(src, id);
  if (!(await exists(dir))) return null;
  const file = (await readdir(dir)).find((f) => /\.(gltf|glb)$/i.test(f));
  return file ? path.join(dir, file) : null;
}

/**
 * Simplifica hasta `target` triángulos sin pasarse de un error visible
 * (relativo al tamaño del objeto). Si ya entra en el presupuesto, solo saca lo
 * que no se ve (un error de una diezmilésima), como hacía `gltf-transform optimize`.
 */
async function reduce(doc, target, maxError) {
  const now = triangles(doc);
  const ratio = now <= target ? 0 : target / now;
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: now <= target ? 0.0001 : maxError }));
}

/**
 * La caja de un glTF como la medía la primera versión del script: las
 * esquinas de la caja de cada malla, llevadas al mundo. Con objetos girados da
 * un poco más que la caja justa, pero es la medida con la que el motor ya
 * acomoda cada objeto: cambiarla movería la ambientación.
 */
async function legacyBounds(gltfFile) {
  const gltf = JSON.parse(await readFile(gltfFile, "utf8"));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const mul = (a, b) => {
    const r = new Array(16).fill(0);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
    return r;
  };
  const local = (n) => {
    if (n.matrix) return n.matrix;
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale ?? [1, 1, 1];
    const [tx, ty, tz] = n.translation ?? [0, 0, 0];
    return [
      (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1,
    ];
  };
  const visit = (index, parent) => {
    const n = gltf.nodes[index];
    const m = mul(parent, local(n));
    if (n.mesh !== undefined) {
      for (const prim of gltf.meshes[n.mesh].primitives) {
        const acc = gltf.accessors[prim.attributes.POSITION];
        for (const cx of [acc.min[0], acc.max[0]])
          for (const cy of [acc.min[1], acc.max[1]])
            for (const cz of [acc.min[2], acc.max[2]]) {
              const p = [0, 1, 2].map((k) => m[k] * cx + m[4 + k] * cy + m[8 + k] * cz + m[12 + k]);
              for (let k = 0; k < 3; k++) {
                min[k] = Math.min(min[k], p[k]);
                max[k] = Math.max(max[k], p[k]);
              }
            }
      }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const n of gltf.scenes[gltf.scene ?? 0].nodes) visit(n, identity);
  return max.map((v, k) => Math.round((v - min[k]) * 1000));
}

async function finish(doc, size) {
  await doc.transform(
    prune(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [size, size], quality: 82 }),
    // "high": además de comprimir, cuantiza (posiciones y normales en enteros); el visor las vuelve a pasar a decimales
    meshopt({ encoder: MeshoptEncoder, level: "high" }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
}

const only = process.argv.slice(2);
const manifestFile = path.join(out, "manifest.json");
const manifest = (await exists(manifestFile)) ? JSON.parse(await readFile(manifestFile, "utf8")) : { models: {} };
const sizes = {};
for (const m of MODELS) {
  const file = await source(m.id);
  if (!file) {
    console.warn(`${m.id}: falta el original en public/models/src/${m.id}/ (npm run models:fetch)`);
    continue;
  }
  const base = await io.read(file);
  // la medida sale del original, antes de tocar nada
  if (/\.gltf$/i.test(file)) sizes[m.id] = await legacyBounds(file);
  else {
    const box = getBounds(base.getRoot().getDefaultScene() ?? base.getRoot().listScenes()[0]);
    sizes[m.id] = box.max.map((v, k) => Math.round((v - box.min[k]) * 1000));
  }
  if (only.length && !only.includes(m.id)) continue;
  const original = triangles(base);
  // sin repetidos, sin jerarquía y con las mallas del mismo material juntas: menos llamadas de dibujo
  await base.transform(dedup(), flatten(), join(), weld());

  // LOD 1: se arma de una copia antes de comprimir el definitivo
  const low = await io.readJSON(await io.writeJSON(base));
  await reduce(low, Math.min(BUDGET.lod1.triangles, Math.max(64, Math.round(triangles(low) * BUDGET.lod1.ratio))), m.error?.lod1 ?? 0.02);
  await finish(low, BUDGET.lod1.texture);

  await reduce(base, BUDGET.lod0.triangles, m.error?.lod0 ?? 0.004);
  await finish(base, BUDGET.lod0.texture);

  const hi = path.join(out, `${m.id}.glb`);
  const lo = path.join(out, `${m.id}.lod1.glb`);
  await io.write(hi, base);
  await io.write(lo, low);
  const entry = {
    original,
    lod0: { triangles: triangles(base), bytes: (await stat(hi)).size },
    lod1: { triangles: triangles(low), bytes: (await stat(lo)).size },
  };
  manifest.models[m.id] = entry;
  console.log(`${m.id}: ${sizes[m.id].join(" × ")} mm · original ${original} tri · LOD0 ${entry.lod0.triangles} tri ${Math.round(entry.lod0.bytes / 1024)} KB · LOD1 ${entry.lod1.triangles} tri ${Math.round(entry.lod1.bytes / 1024)} KB`);
}
manifest.budget = BUDGET;
await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");

// la medida de cada objeto, solo si están todos; las de objetos que no arma este script
// (si alguno se suma a mano) se conservan
if (Object.keys(sizes).length === MODELS.length) {
  const target = path.join(root, "src/lib/decor-models.ts");
  const current = await readFile(target, "utf8").catch(() => "");
  try {
    const kept = JSON.parse(current.match(/DECOR_MODELS = (\{[\s\S]*?\}) as const/)?.[1] ?? "{}");
    for (const [id, size] of Object.entries(kept)) if (!(id in sizes)) sizes[id] = size;
  } catch {
    // si no se puede leer, quedan las de este script
  }
  const ts = `/**
 * Medida real (ancho, alto, profundidad, en mm) de cada objeto de ambientación
 * de public/models/. Lo escribe scripts/models/build.mjs: no editar a mano.
 */
export const DECOR_MODELS = ${JSON.stringify(sizes, null, 2)} as const;

export type DecorModel = keyof typeof DECOR_MODELS;
`;
  if (current !== ts) {
    await writeFile(target, ts);
    console.log("src/lib/decor-models.ts actualizado");
  }
}
console.log("listo");
