#!/usr/bin/env node
/**
 * Copia la base de pruebas de detect-gpu (un JSON por fabricante de placa,
 * ~700 KB en total; el navegador baja solo el de su placa) a la carpeta
 * pública del sitio, para que `detectQuality({ benchmarksURL })` la lea del
 * propio sitio y no de unpkg. No sale a internet: copia lo que instaló npm.
 *
 *   node packages/render-kit/scripts/copy-gpu-benchmarks.mjs public/gpu
 */
import { cp, mkdir, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "public/gpu");
const require = createRequire(import.meta.url);
// detect-gpu no exporta su package.json: se busca su carpeta a partir del archivo principal
const main = require.resolve("detect-gpu");
let dir = path.dirname(main);
while (!(await readdir(dir)).includes("package.json")) dir = path.dirname(dir);
const from = path.join(dir, "dist", "benchmarks");
await mkdir(out, { recursive: true });
const files = (await readdir(from)).filter((f) => f.endsWith(".json"));
await Promise.all(files.map((f) => cp(path.join(from, f), path.join(out, f))));
console.log(`detect-gpu: ${files.length} archivos de pruebas en ${path.relative(process.cwd(), out) || out}`);
