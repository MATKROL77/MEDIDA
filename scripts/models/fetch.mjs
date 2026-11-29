/**
 * Baja los originales de los objetos de ambientación (Poly Haven, CC0, glTF
 * con texturas de 1k) a public/models/src/<id>/. No se guardan en Git (están
 * en .gitignore) ni se publican (public/.assetsignore): son la materia prima de
 * `npm run models:build`, que arma lo que sí se publica. Escribe además
 * public/models/CREDITOS.md con el autor de cada uno.
 *
 *   npm run models:fetch
 *
 * Necesita salida a api.polyhaven.com y dl.polyhaven.org (a veces responde
 * 521: se reintenta).
 */
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { MODELS } from "./list.mjs";

const root = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const out = path.join(root, "public/models");
const src = path.join(out, "src");

const exists = (file) =>
  stat(file).then(
    () => true,
    () => false,
  );

async function get(url) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { "user-agent": "umbral-models" } });
    if (res.ok) return res;
    if (i >= 4 || res.status < 500) throw new Error(`${url} respondió ${res.status}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
}

async function download(url, file) {
  if (await exists(file)) return;
  const res = await get(url);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
}

const credits = [];
for (const m of MODELS) {
  const [files, info] = await Promise.all([get(`https://api.polyhaven.com/files/${m.slug}`).then((r) => r.json()), get(`https://api.polyhaven.com/info/${m.slug}`).then((r) => r.json())]);
  const g = files.gltf?.["1k"]?.gltf;
  if (!g) throw new Error(`${m.slug} no tiene glTF de 1k`);
  const dir = path.join(src, m.id);
  await download(g.url, path.join(dir, "model.gltf"));
  for (const [rel, f] of Object.entries(g.include ?? {})) await download(f.url, path.join(dir, rel));
  await writeFile(path.join(dir, "fuente.json"), JSON.stringify({ slug: m.slug, name: info.name, authors: Object.keys(info.authors ?? {}), license: "CC0", url: `https://polyhaven.com/a/${m.slug}` }, null, 2) + "\n");
  credits.push(`| ${m.id} | [${info.name}](https://polyhaven.com/a/${m.slug}) | ${Object.keys(info.authors ?? {}).join(", ")} |`);
  console.log(`${m.id}: bajado`);
}

await writeFile(
  path.join(out, "CREDITOS.md"),
  [
    "# Objetos de ambientación",
    "",
    "Todos son de [Poly Haven](https://polyhaven.com), con licencia CC0 (dominio público).",
    "Los baja `scripts/models/fetch.mjs` y los prepara `scripts/models/build.mjs` (ver docs/model-spec.md).",
    "",
    "| Archivo | Modelo | Autor |",
    "| --- | --- | --- |",
    ...credits,
    "",
  ].join("\n"),
);
console.log("listo");
