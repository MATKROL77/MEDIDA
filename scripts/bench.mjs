#!/usr/bin/env node
/**
 * Benchmark de los 7 configuradores (fase 0 del plan de rendimiento).
 *
 *   node scripts/bench.mjs [--base URL] [--headed] [--gpu] [--only placares,tv] [--profile desktop|mobile|both]
 *
 * Por defecto mide el sitio publicado, sin ventana y con los dos perfiles:
 * - desktop: 1440×900, sin limitar el procesador;
 * - mobile: 375×812, táctil, con el procesador frenado 4× (CDP), como un celular de gama media.
 *
 * Para que los números valgan hay que correrlo en una PC con placa de video y con ventana:
 *   node scripts/bench.mjs --headed --gpu
 * En una máquina sin placa (un contenedor, un servidor) el navegador dibuja por software y los
 * cuadros por segundo no se parecen a los de un equipo real: sirven solo para comparar entre sí.
 *
 * En cada configurador:
 * - tiempo hasta el primer cuadro con el mueble dibujado (lo marca el visor en window.__medidaBench)
 *   y los bytes que bajaron hasta ese momento;
 * - arrastre continuo de cada deslizador de medidas del mínimo al máximo;
 * - en placares: módulos, interior de 3 módulos, frentes, color y luz;
 * - "Con decoración", "Abrir", "Ver adentro", "Explotar"/"Ver despiece" y "Realismo", ida y vuelta;
 * - un giro de 360° de la cámara y las 5 vistas.
 * De cada acción guarda fps promedio, fps del percentil 1 (el 1 % de cuadros más lentos) y el
 * cuadro más largo, medidos con requestAnimationFrame en la página. Resultado en
 * bench/results-<fecha>.json.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createRequire } from "node:module";

// Playwright no es dependencia del proyecto: en tu PC, una vez, `npm i -g playwright && npx playwright install chromium`
const { chromium } = createRequire(import.meta.url)("playwright");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const BASE = option("base", "https://medida.matiascolimodio.workers.dev").replace(/\/+$/, "");
const HEADED = flag("headed");
const GPU = flag("gpu");
const ONLY = option("only", "").split(",").filter(Boolean);
const PROFILE = option("profile", "both");

const FAMILIES = [
  { id: "placares", path: "/demo/" },
  { id: "mesas", path: "/demo/mesas/" },
  { id: "ratonas", path: "/demo/ratonas/" },
  { id: "tv", path: "/demo/tv/" },
  { id: "bibliotecas", path: "/demo/bibliotecas/" },
  { id: "sillones", path: "/demo/sillones/" },
  { id: "camas", path: "/demo/camas/" },
].filter((f) => !ONLY.length || ONLY.includes(f.id));

const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, cpu: 1 },
  mobile: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, cpu: 4 },
};

/** lo que corre en la página: cuenta cuadros entre `start` y `stop` */
const FRAME_PROBE = () => {
  const s = { on: false, last: 0, deltas: [] };
  const tick = (t) => {
    if (s.on) {
      if (s.last) s.deltas.push(t - s.last);
      s.last = t;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.__bench = {
    start() {
      s.on = true;
      s.last = 0;
      s.deltas = [];
    },
    stop() {
      s.on = false;
      return s.deltas;
    },
  };
};

function summarize(deltas) {
  if (!deltas.length) return { frames: 0, fpsAvg: null, fpsP1: null, maxFrameMs: null, over50: 0 };
  const sorted = [...deltas].sort((a, b) => a - b);
  const total = deltas.reduce((a, b) => a + b, 0);
  const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
  return {
    frames: deltas.length,
    fpsAvg: +(1000 / (total / deltas.length)).toFixed(1),
    fpsP1: +(1000 / p99).toFixed(1),
    maxFrameMs: +sorted[sorted.length - 1].toFixed(1),
    over50: deltas.filter((d) => d > 50).length,
  };
}

/** aprieta el primer botón visible cuyo texto, título o aria-label coincida con alguno */
async function press(page, names) {
  return page.evaluate((names) => {
    const label = (e) => [e.getAttribute("aria-label"), e.getAttribute("title"), e.textContent].filter(Boolean).map((t) => t.trim());
    const visible = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    for (const name of names) {
      const e = [...document.querySelectorAll("button, [role=tab], [role=radio], label")].find((e) => visible(e) && label(e).some((t) => t === name || t.startsWith(name)));
      if (e) {
        e.scrollIntoView({ block: "center" });
        e.click();
        return name;
      }
    }
    return null;
  }, names);
}

/** arrastra un deslizador de punta a punta, en pasos chicos (arrastre continuo, no saltos) */
async function dragSlider(page, index, { steps = 60 } = {}) {
  const box = await page.evaluate((index) => {
    const sliders = [...document.querySelectorAll("input[type=range]")].filter((e) => e.getBoundingClientRect().width > 0);
    const e = sliders[index];
    if (!e) return null;
    e.scrollIntoView({ block: "center" });
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y + r.height / 2, w: r.width, label: e.getAttribute("aria-label") || e.closest("label,div")?.textContent?.trim().slice(0, 30) || `deslizador ${index}` };
  }, index);
  if (!box) return null;
  const from = box.x + 6;
  const to = box.x + box.w - 6;
  await page.mouse.move(from, box.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from + ((to - from) * i) / steps, box.y);
    await page.waitForTimeout(16);
  }
  for (let i = steps; i >= 0; i--) {
    await page.mouse.move(from + ((to - from) * i) / steps, box.y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  return box.label;
}

async function measure(page, name, fn, results, settle = 600) {
  await page.evaluate(() => window.__bench.start());
  let note = null;
  try {
    note = await fn();
  } catch (e) {
    note = `error: ${e.message.split("\n")[0]}`;
  }
  await page.waitForTimeout(settle);
  const deltas = await page.evaluate(() => window.__bench.stop());
  const info = await page.evaluate(() => window.__medidaBench?.info?.() ?? null);
  const row = { action: name, ...(note && note !== true ? { note } : {}), ...summarize(deltas), ...(info ? { drawCalls: info.calls, triangles: info.triangles, geometries: info.geometries, textures: info.textures, programs: info.programs } : {}) };
  results.push(row);
  console.log(`  ${name.padEnd(34)} ${String(row.fpsAvg ?? "-").padStart(6)} fps  p1 ${String(row.fpsP1 ?? "-").padStart(6)}  máx ${String(row.maxFrameMs ?? "-").padStart(7)} ms${info ? `  ${info.calls} draw calls, ${Math.round(info.triangles / 1000)} k triáng.` : ""}${note && note !== true ? `  (${note})` : ""}`);
}

async function runFamily(browser, family, profileName) {
  const profile = PROFILES[profileName];
  const context = await browser.newContext({ viewport: profile.viewport, isMobile: profile.isMobile, hasTouch: profile.hasTouch, deviceScaleFactor: profile.deviceScaleFactor ?? 1 });
  await context.addInitScript(FRAME_PROBE);
  // sin el aviso de cookies encima
  await context.addInitScript(() => {
    try {
      localStorage.setItem("medida.consent", JSON.stringify({ id: "bench", version: "2026-11", at: Date.now(), analytics: false, marketing: false }));
    } catch {}
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (profile.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  await cdp.send("Network.enable");
  let bytes = 0;
  let bytesAtFirstFrame = null;
  cdp.on("Network.loadingFinished", (e) => {
    bytes += e.encodedDataLength;
  });
  const consoleWarnings = [];
  page.on("console", (m) => {
    if (m.type() === "warning" || m.type() === "error") consoleWarnings.push(m.text().slice(0, 300));
  });

  const results = [];
  const t0 = Date.now();
  await page.goto(BASE + family.path, { waitUntil: "load", timeout: 180000 });
  let firstFrameMs = null;
  for (let i = 0; i < 600; i++) {
    const f = await page.evaluate(() => window.__medidaBench?.firstFrame ?? null);
    if (f !== null) {
      firstFrameMs = Math.round(f);
      bytesAtFirstFrame = bytes;
      break;
    }
    await page.waitForTimeout(100);
  }
  console.log(`\n${family.id} · ${profileName}: primer cuadro con el mueble ${firstFrameMs ?? "—"} ms, ${bytesAtFirstFrame !== null ? (bytesAtFirstFrame / 1e6).toFixed(2) : "—"} MB transferidos`);
  // que termine de armarse y de bajar lo que falta antes de medir
  await page.waitForTimeout(8000);

  await measure(page, "quieto (3 s)", async () => {
    await page.waitForTimeout(3000);
    return true;
  }, results, 0);

  if (family.id === "placares") await press(page, ["Forma"]);
  const sliders = await page.evaluate(() => [...document.querySelectorAll("input[type=range]")].filter((e) => e.getBoundingClientRect().width > 0).length);
  for (let i = 0; i < Math.min(3, sliders); i++) await measure(page, `medida ${i + 1}: mín → máx → mín`, () => dragSlider(page, i), results);

  if (family.id === "placares") {
    await measure(page, "interior: pestaña", () => press(page, ["Interior"]), results);
    for (const n of ["4", "5", "6"]) await measure(page, `módulos → ${n}`, () => press(page, [n]), results);
    for (const [i, layout] of [[1, "Cajones y estantes"], [2, "Doble barral"], [3, "Estantes"]]) {
      await measure(page, `módulo ${i}: ${layout}`, async () => (await press(page, [`${i}`])) && press(page, [layout]), results);
    }
    await measure(page, "frentes", async () => (await press(page, ["Frentes"])) && press(page, ["Ranurado", "Espejo"]), results);
    await measure(page, "color", async () => (await press(page, ["Color"])) && press(page, ["Nogal", "Roble natural"]), results);
    await measure(page, "luz LED", async () => (await press(page, ["Luz"])) && press(page, ["Luces", "Encender las luces"]), results);
  }

  for (const [label, names] of [
    ["decoración", ["Con decoración", "Sin decoración"]],
    ["abrir", ["Abrir", "Cerrar"]],
    ["ver adentro", ["Ver adentro", "Ver adentro sin abrir"]],
    ["explotar / despiece", ["Explotar", "Ver despiece", "Separar las piezas"]],
  ]) {
    await measure(page, `${label}: sí`, () => press(page, names), results, 1500);
    await measure(page, `${label}: no`, () => press(page, names), results, 1500);
  }
  await measure(page, "realismo: sí (4 s)", () => press(page, ["Realismo"]), results, 4000);
  await measure(page, "realismo: no", () => press(page, ["Realismo", "Volver al 3D rápido"]), results, 1500);

  // giro de 360°: arrastre horizontal sobre el visor
  await measure(
    page,
    "giro de cámara 360°",
    async () => {
      const c = await page.evaluate(() => {
        const r = document.querySelector("canvas").getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + Math.min(r.height, innerHeight - r.y) / 2, w: r.width };
      });
      await page.mouse.move(c.x - c.w * 0.3, c.y);
      await page.mouse.down();
      for (let i = 0; i <= 90; i++) {
        await page.mouse.move(c.x - c.w * 0.3 + (c.w * 0.6 * i) / 90, c.y);
        await page.waitForTimeout(16);
      }
      await page.mouse.up();
      return true;
    },
    results,
  );
  for (const v of ["Vista frente", "Vista 3/4", "Vista costado", "Vista arriba", "Vista atrás"]) {
    await measure(page, v.toLowerCase(), () => press(page, [v, v.replace("Vista ", "")]), results, 1400);
  }

  await context.close();
  return {
    family: family.id,
    profile: profileName,
    firstFrameMs,
    mbToFirstFrame: bytesAtFirstFrame !== null ? +(bytesAtFirstFrame / 1e6).toFixed(2) : null,
    mbTotal: +(bytes / 1e6).toFixed(2),
    seconds: Math.round((Date.now() - t0) / 1000),
    worstFrameMs: Math.max(...results.map((r) => r.maxFrameMs ?? 0)),
    actions: results,
    consoleWarnings: [...new Set(consoleWarnings)].slice(0, 20),
  };
}

const browser = await chromium.launch({
  headless: !HEADED,
  args: GPU ? ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] : [],
});
const gpu = await (async () => {
  const p = await browser.newPage();
  const info = await p.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? gl.getParameter(gl.RENDERER) : "sin WebGL2";
  });
  await p.close();
  return info;
})();
console.log(`placa de video: ${gpu}${/swiftshader|llvmpipe|software/i.test(gpu) ? "  ← dibujo por software: los fps NO representan un equipo real" : ""}`);

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const date = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
await mkdir(path.join(root, "bench"), { recursive: true });
const file = path.join(root, "bench", `results-${date}.json`);
const runs = [];
// se guarda después de cada configurador: si la corrida se corta, lo medido queda
const save = () => writeFile(file, JSON.stringify({ base: BASE, date: new Date().toISOString(), gpu, software: /swiftshader|llvmpipe|software/i.test(gpu), headed: HEADED, runs }, null, 2));
for (const family of FAMILIES) {
  for (const profileName of PROFILE === "both" ? ["desktop", "mobile"] : [PROFILE]) {
    runs.push(await runFamily(browser, family, profileName));
    await save();
  }
}
await browser.close();
console.log(`\nresultados: ${path.relative(root, file)}`);
