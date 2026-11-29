#!/usr/bin/env node
/**
 * Copia el transcodificador de Basis Universal de three (el que lee las
 * texturas .ktx2 de public/tex) a public/basis/, para que el sitio lo sirva
 * desde sí mismo y no desde un CDN. Es el de la misma versión de three que usa
 * el visor: no sale a internet, copia lo que instaló npm.
 *
 *   node scripts/copy-basis.mjs [public/basis]
 */
import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "public/basis");
const require = createRequire(import.meta.url);
// three no exporta su package.json: se busca la carpeta del transcodificador a partir de un archivo que sí exporta
const from = path.dirname(require.resolve("three/examples/jsm/libs/basis/basis_transcoder.js"));
await mkdir(out, { recursive: true });
for (const f of ["basis_transcoder.js", "basis_transcoder.wasm"]) await cp(path.join(from, f), path.join(out, f));
console.log(`basis: transcodificador en ${path.relative(process.cwd(), out) || out}`);
