/**
 * Nivel de partida según la placa de video, con detect-gpu.
 *
 * detect-gpu compara el nombre de la placa con una base de pruebas de
 * rendimiento. Por defecto la baja de un CDN ajeno (unpkg) cada vez: acá se le
 * pasa la dirección donde la sirve el propio sitio (`benchmarksURL`), así la
 * página no depende de nadie más y el build no sale a internet. La copia a la
 * carpeta pública la hace `scripts/copy-gpu-benchmarks.mjs`.
 *
 * El resultado se recuerda en el navegador por placa: la segunda visita no
 * vuelve a bajar nada. Si algo falla o tarda, arranca en "media" y el monitor
 * de rendimiento ajusta.
 */

import { levelFromTier, type QualityLevel } from "./quality";

export type DetectedQuality = {
  level: QualityLevel;
  /** escalón de detect-gpu (0 a 3); null si no se pudo medir */
  tier: number | null;
  gpu?: string;
  isMobile?: boolean;
  /** de dónde salió: la base de pruebas, lo recordado, o el valor de partida porque falló o tardó */
  from: "benchmark" | "cache" | "fallback";
};

type GL = WebGLRenderingContext | WebGL2RenderingContext;

const CACHE_KEY = "umbral.render-kit.gpu";

function rendererName(gl?: GL): string | null {
  if (!gl) return null;
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    return null;
  }
}

export async function detectQuality(opts: {
  /** carpeta donde el sitio sirve los JSON de detect-gpu (por ejemplo "/gpu") */
  benchmarksURL: string;
  /** el contexto del lienzo: así detect-gpu no abre otro */
  gl?: GL;
  /** lo más que se espera; después se arranca en "media" */
  timeoutMs?: number;
  /** cambiarlo invalida lo recordado (por ejemplo, al cambiar la tabla de niveles) */
  version?: string;
}): Promise<DetectedQuality> {
  const name = rendererName(opts.gl);
  const version = opts.version ?? "1";
  if (name) {
    try {
      const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as { name: string; version: string; tier: number; isMobile: boolean; gpu?: string } | null;
      if (saved && saved.name === name && saved.version === version) {
        return { level: levelFromTier(saved.tier, saved.isMobile), tier: saved.tier, gpu: saved.gpu, isMobile: saved.isMobile, from: "cache" };
      }
    } catch {
      // sin almacenamiento (ventana privada, bloqueado): se detecta de nuevo
    }
  }
  const fallback: DetectedQuality = { level: "media", tier: null, from: "fallback" };
  try {
    const run = (async () => {
      const { getGPUTier } = await import("detect-gpu");
      const r = await getGPUTier({ benchmarksURL: opts.benchmarksURL.replace(/\/+$/, ""), glContext: opts.gl });
      const isMobile = !!r.isMobile;
      const out: DetectedQuality = { level: levelFromTier(r.tier, isMobile), tier: r.tier, gpu: r.gpu, isMobile, from: "benchmark" };
      if (name) {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ name, version, tier: r.tier, isMobile, gpu: r.gpu }));
        } catch {
          // no se pudo recordar: la próxima vez se detecta de nuevo
        }
      }
      return out;
    })();
    const timeout = new Promise<DetectedQuality>((resolve) => setTimeout(() => resolve(fallback), opts.timeoutMs ?? 3000));
    return await Promise.race([run, timeout]);
  } catch {
    return fallback;
  }
}
