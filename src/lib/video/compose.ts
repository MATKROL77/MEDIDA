/**
 * Compositor del video: pinta el cuadro 3D y encima los textos (zócalo con el
 * paso y tarjeta final con el resumen). Todo se mide en proporción al cuadro,
 * así se ve igual en 1080×1920, 1920×1080 y 1080×1080.
 */

export type Overlay = {
  /** zócalo: título del paso, detalle y contador "2 / 5"; alpha 0→1 lo hace entrar */
  caption?: { title: string; detail?: string; alpha: number; step?: number; total?: number };
  /** tarjeta final sobre el cuadro atenuado */
  card?: { title: string; lines: string[]; alpha: number };
};

export type Compositor = {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly width: number;
  readonly height: number;
  draw(src: CanvasImageSource, overlay: Overlay): void;
};

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// paleta del sitio (src/app/globals.css)
const BEIGE = "#ece5d8";
const SOLID = "#f8f5ef";
const INK = "#14213d";
const INK_2 = "#4a5369";
const INK_3 = "#7c8191";
const LINE = "rgba(20, 33, 61, 0.13)";
const FALLBACK_FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** separación extra entre ítems de la tarjeta final, en unidades */
const ITEM_GAP = 1.1;

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

function pageFont(): string {
  if (typeof document === "undefined" || !document.body) return FALLBACK_FONT;
  const family = getComputedStyle(document.body).fontFamily.trim();
  return family ? `${family}, ${FALLBACK_FONT}` : FALLBACK_FONT;
}

/** espera a que la tipografía esté cargada en los pesos que se usan */
async function loadFonts(family: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  try {
    await Promise.all(["400", "600", "700"].map((w) => document.fonts.load(`${w} 40px ${family}`, "Aá Ññ 0123 / ·")));
    await document.fonts.ready;
  } catch {
    // sin la tipografía se dibuja con la de respaldo
  }
}

function sourceSize(src: CanvasImageSource): { w: number; h: number } {
  if (typeof VideoFrame !== "undefined" && src instanceof VideoFrame) return { w: src.displayWidth, h: src.displayHeight };
  if (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight };
  if (typeof SVGImageElement !== "undefined" && src instanceof SVGImageElement) return { w: src.width.baseVal.value, h: src.height.baseVal.value };
  const s = src as { width: number; height: number };
  return { w: s.width, h: s.height };
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** parte el texto en hasta maxLines líneas de ancho maxWidth (con el ctx.font actual); la última lleva "…" si no entra */
function wrap(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  const fits = (s: string) => ctx.measureText(s).width <= maxWidth;
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    // una palabra sola más larga que el renglón se corta por letras
    while (!fits(word) && word.length > 1) {
      if (line) {
        lines.push(line);
        line = "";
        if (lines.length === maxLines) return ellipsize(ctx, lines, maxWidth, true);
      }
      let cut = word.length - 1;
      while (cut > 1 && !fits(word.slice(0, cut))) cut--;
      lines.push(word.slice(0, cut));
      if (lines.length === maxLines) return ellipsize(ctx, lines, maxWidth, true);
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
    } else {
      lines.push(line);
      if (lines.length === maxLines) return ellipsize(ctx, lines, maxWidth, true);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function ellipsize(ctx: Ctx, lines: string[], maxWidth: number, truncated: boolean): string[] {
  if (!truncated || !lines.length) return lines;
  let last = lines[lines.length - 1].replace(/[\s.,;:·-]+$/, "");
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1).trimEnd();
  lines[lines.length - 1] = `${last}…`;
  return lines;
}

/**
 * Crea el compositor. Espera a que la tipografía de la página (o la que se
 * pase en fontFamily) esté cargada, para que el primer cuadro ya salga bien.
 */
export async function createCompositor(width: number, height: number, opts: { fontFamily?: string } = {}): Promise<Compositor> {
  const W = Math.max(2, Math.round(width));
  const H = Math.max(2, Math.round(height));
  const canvas: HTMLCanvasElement | OffscreenCanvas =
    typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width: W, height: H }) : new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { alpha: false }) as Ctx | null;
  if (!ctx) throw new Error("No se pudo preparar el lienzo del video.");

  const family = opts.fontFamily ? `${opts.fontFamily}, ${FALLBACK_FONT}` : pageFont();
  await loadFonts(family);
  const font = (weight: number, px: number) => `${weight} ${Math.round(px)}px ${family}`;

  const u = Math.min(W, H) / 100; // unidad: 1 % del lado corto
  const portrait = H > W * 1.2;
  const landscape = W > H * 1.2;

  function drawCover(src: CanvasImageSource) {
    ctx!.fillStyle = BEIGE;
    ctx!.fillRect(0, 0, W, H);
    const { w: sw, h: sh } = sourceSize(src);
    if (!sw || !sh) return;
    const k = Math.max(W / sw, H / sh);
    const dw = sw * k;
    const dh = sh * k;
    ctx!.imageSmoothingEnabled = true;
    ctx!.imageSmoothingQuality = "high";
    ctx!.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }

  function drawCaption(c: NonNullable<Overlay["caption"]>) {
    const a = clamp01(c.alpha);
    if (a <= 0 || !c.title.trim()) return;
    const e = easeOut(a);
    const side = (landscape ? 5 : 6) * u;
    const bottom = portrait ? H * 0.13 : landscape ? 6 * u : 7 * u; // en vertical queda fuera de la interfaz de Reels/Estados
    const cardW = landscape ? Math.min(W * 0.5, W - 2 * side) : W - 2 * side;
    const pad = 4 * u;
    const innerW = cardW - 2 * pad;

    const titlePx = 4.6 * u;
    const detailPx = 3.1 * u;
    const stepPx = 2.3 * u;
    const hasStep = c.step != null && c.total != null && c.total > 0;

    ctx!.font = font(700, titlePx);
    const titleLines = wrap(ctx!, c.title, innerW, 2);
    ctx!.font = font(400, detailPx);
    const detailLines = c.detail?.trim() ? wrap(ctx!, c.detail, innerW, 2) : [];

    const titleLH = titlePx * 1.18;
    const detailLH = detailPx * 1.4;
    const stepH = hasStep ? stepPx * 1.2 + 1.6 * u : 0;
    const barH = hasStep ? 0.7 * u : 0;
    const contentH = stepH + titleLines.length * titleLH + (detailLines.length ? 1.2 * u + detailLines.length * detailLH : 0);
    const cardH = Math.min(contentH + 2 * pad + barH, H - 2 * side);

    const x = side;
    const y = H - bottom - cardH + (1 - e) * 4 * u;
    const radius = 2.4 * u;

    ctx!.save();
    ctx!.globalAlpha = a;
    ctx!.shadowColor = "rgba(20, 33, 61, 0.22)";
    ctx!.shadowBlur = 5 * u;
    ctx!.shadowOffsetY = 1.2 * u;
    roundRect(ctx!, x, y, cardW, cardH, radius);
    ctx!.fillStyle = SOLID;
    ctx!.fill();
    ctx!.shadowColor = "transparent";

    ctx!.save();
    roundRect(ctx!, x, y, cardW, cardH, radius);
    ctx!.clip();
    ctx!.textBaseline = "alphabetic";
    ctx!.textAlign = "left";
    let ty = y + pad;

    if (hasStep) {
      const step = Math.max(1, Math.min(c.total!, Math.round(c.step!)));
      ctx!.font = font(600, stepPx);
      ctx!.fillStyle = INK_3;
      ctx!.fillText(`${step} / ${c.total}`, x + pad, ty + stepPx * 0.95);
      ty += stepH;
      // barra de avance al pie del zócalo
      ctx!.fillStyle = "rgba(20, 33, 61, 0.08)";
      ctx!.fillRect(x, y + cardH - barH, cardW, barH);
      ctx!.fillStyle = INK;
      ctx!.fillRect(x, y + cardH - barH, (cardW * step) / c.total!, barH);
    }

    ctx!.font = font(700, titlePx);
    ctx!.fillStyle = INK;
    for (const line of titleLines) {
      ctx!.fillText(line, x + pad, ty + titlePx * 0.95);
      ty += titleLH;
    }
    if (detailLines.length) {
      ty += 1.2 * u;
      ctx!.font = font(400, detailPx);
      ctx!.fillStyle = INK_2;
      for (const line of detailLines) {
        ctx!.fillText(line, x + pad, ty + detailPx * 1.05);
        ty += detailLH;
      }
    }
    ctx!.restore();
    // borde fino al final, por encima de la barra de avance
    roundRect(ctx!, x, y, cardW, cardH, radius);
    ctx!.lineWidth = Math.max(1, 0.15 * u);
    ctx!.strokeStyle = LINE;
    ctx!.stroke();
    ctx!.restore();
  }

  function drawCard(c: NonNullable<Overlay["card"]>) {
    const a = clamp01(c.alpha);
    if (a <= 0) return;
    const e = easeOut(a);

    // atenuado suave del cuadro, un poco más oscuro en los bordes
    ctx!.save();
    ctx!.globalAlpha = a;
    ctx!.fillStyle = "rgba(20, 33, 61, 0.3)";
    ctx!.fillRect(0, 0, W, H);
    const g = ctx!.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, "rgba(20, 33, 61, 0)");
    g.addColorStop(1, "rgba(20, 33, 61, 0.24)");
    ctx!.fillStyle = g;
    ctx!.fillRect(0, 0, W, H);
    ctx!.restore();

    const margin = (landscape ? 8 : portrait ? 8 : 10) * u;
    const cardW = landscape ? Math.min(W * 0.5, W - 2 * margin) : W - 2 * margin;
    const pad = (portrait ? 6 : 5.5) * u;
    const innerW = cardW - 2 * pad;
    const maxH = H - 2 * margin;

    const titlePx = 5.6 * u;
    const linePx = 3.3 * u;
    const titleLH = titlePx * 1.16;
    const lineLH = linePx * 1.42;
    const ruleGap = 3.2 * u;

    ctx!.font = font(700, titlePx);
    const titleLines = c.title.trim() ? wrap(ctx!, c.title, innerW, 2) : [];
    const titleH = titleLines.length * titleLH;

    ctx!.font = font(400, linePx);
    const body: string[] = [];
    let bodyH = 0;
    const room = maxH - 2 * pad - titleH - (titleLines.length ? 2 * ruleGap : 0);
    let cut = false;
    for (const raw of c.lines) {
      if (!raw.trim()) continue;
      const wrapped = wrap(ctx!, raw, innerW, 2);
      const extra = wrapped.length * lineLH + (body.length ? ITEM_GAP * u : 0);
      if (bodyH + extra > room) {
        cut = true;
        break;
      }
      if (body.length) body.push(""); // separación entre ítems
      body.push(...wrapped);
      bodyH += extra;
    }
    if (cut && body.length) ellipsize(ctx!, body, innerW, true);

    const cardH = Math.min(maxH, 2 * pad + titleH + (titleLines.length && body.length ? 2 * ruleGap : 0) + bodyH);
    const scale = 0.96 + 0.04 * e;
    const cx = W / 2;
    const cy = H / 2 + (1 - e) * 2.5 * u;

    ctx!.save();
    ctx!.globalAlpha = a;
    ctx!.translate(cx, cy);
    ctx!.scale(scale, scale);
    ctx!.translate(-cardW / 2, -cardH / 2);

    ctx!.shadowColor = "rgba(10, 18, 38, 0.35)";
    ctx!.shadowBlur = 7 * u;
    ctx!.shadowOffsetY = 1.6 * u;
    roundRect(ctx!, 0, 0, cardW, cardH, 3 * u);
    ctx!.fillStyle = SOLID;
    ctx!.fill();
    ctx!.shadowColor = "transparent";

    ctx!.textAlign = "center";
    ctx!.textBaseline = "alphabetic";
    let ty = pad;
    ctx!.font = font(700, titlePx);
    ctx!.fillStyle = INK;
    for (const line of titleLines) {
      ctx!.fillText(line, cardW / 2, ty + titlePx * 0.95);
      ty += titleLH;
    }
    if (titleLines.length && body.length) {
      ty += ruleGap;
      ctx!.fillStyle = INK;
      const rw = 9 * u;
      roundRect(ctx!, (cardW - rw) / 2, ty - 0.25 * u, rw, 0.5 * u, 0.25 * u);
      ctx!.fill();
      ty += ruleGap;
    }
    ctx!.font = font(400, linePx);
    ctx!.fillStyle = INK_2;
    for (const line of body) {
      if (!line) {
        ty += ITEM_GAP * u;
        continue;
      }
      ctx!.fillText(line, cardW / 2, ty + linePx * 1.02);
      ty += lineLH;
    }
    ctx!.restore();
  }

  return {
    canvas,
    width: W,
    height: H,
    draw(src, overlay) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      drawCover(src);
      if (overlay.caption) drawCaption(overlay.caption);
      if (overlay.card) drawCard(overlay.card);
      ctx.restore();
    },
  };
}
