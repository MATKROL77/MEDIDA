/**
 * Codificación MP4 (H.264) en el navegador, cuadro por cuadro.
 *
 * Usa WebCodecs para codificar y mediabunny para armar el MP4. mediabunny se
 * carga con import() recién al crear el escritor: este módulo se puede
 * importar desde cualquier lado sin sumar la librería al bundle inicial.
 *
 * El MP4 sale con el moov adelante (fast start) para que WhatsApp, Instagram
 * y iOS lo reproduzcan sin descargarlo entero.
 */

import type { EncodedVideoPacketSource } from "mediabunny";

export type VideoSupport = { ok: true } | { ok: false; reason: string };

export type Mp4WriterOptions = {
  width: number;
  height: number;
  fps: number;
  /** bits por segundo; si falta, ~8 Mbps para 1080×1920 a 30 fps, escalado por píxeles y fps */
  bitrate?: number;
};

export type Mp4Writer = {
  /** tamaño real del video (par, como pide H.264) */
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  /** codec elegido, p. ej. "avc1.640028" */
  readonly codec: string;
  /**
   * Codifica un cuadro. `index` es el número de cuadro (0, 1, 2…, creciente):
   * de ahí sale la marca de tiempo. Esperá la promesa antes de dibujar el
   * siguiente: así se respeta la cola del codificador.
   */
  addFrame(source: CanvasImageSource, index: number): Promise<void>;
  /** termina la codificación y devuelve el MP4 */
  finish(): Promise<Blob>;
  /** corta todo y libera el codificador; addFrame y finish fallan después con AbortError */
  cancel(): void;
};

const NO_VIDEO = "Tu navegador no puede grabar video. Probá con Chrome, Edge o Safari actualizados.";
const NO_SECURE = "Para grabar video, la página tiene que abrirse con https.";

/** cuadros en la cola del codificador antes de esperar: acota la memoria en videos largos */
const MAX_ENCODE_QUEUE = 4;
/** paquetes pendientes de entrar al MP4 antes de esperar */
const MAX_PENDING_PACKETS = 16;

/** redondea hacia abajo a par (mínimo 2) */
export function evenSize(n: number): number {
  return Math.max(2, Math.floor(n / 2) * 2);
}

/** bitrate por defecto: 8 Mbps para 1080×1920 a 30 fps, proporcional a píxeles y fps */
export function defaultBitrate(width: number, height: number, fps: number): number {
  const scaled = 8_000_000 * ((width * height) / (1080 * 1920)) * (fps / 30);
  return Math.round(Math.min(24_000_000, Math.max(1_000_000, scaled)));
}

// niveles H.264: [level_idc, máx. macrobloques por cuadro, máx. macrobloques por segundo]
const AVC_LEVELS: [number, number, number][] = [
  [30, 1620, 40500],
  [31, 3600, 108000],
  [32, 5120, 216000],
  [40, 8192, 245760],
  [41, 8192, 245760],
  [42, 8704, 522240],
  [50, 22080, 589824],
  [51, 36864, 983040],
  [52, 36864, 2073600],
];

// profile_idc + constraint flags: High, Main, Constrained Baseline
const AVC_PROFILES = ["6400", "4D40", "42E0"];

/** niveles que alcanzan para el tamaño y los fps, del más bajo al más alto (hasta tres) */
function levelsFor(width: number, height: number, fps: number): number[] {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  // H.264 además limita cada lado a sqrt(8 × MaxFS) macrobloques
  const side = Math.max(Math.ceil(width / 16), Math.ceil(height / 16));
  const ok = AVC_LEVELS.filter(([, fs, mbps]) => mbs <= fs && mbs * fps <= mbps && side * side <= 8 * fs).map(([l]) => l);
  return ok.length ? ok.slice(0, 3) : [52];
}

function codecString(profile: string, level: number): string {
  return `avc1.${profile}${level.toString(16).toUpperCase().padStart(2, "0")}`;
}

/** busca una configuración H.264 que el navegador acepte: High → Main → Baseline */
async function findConfig(width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoEncoder.isConfigSupported !== "function") return null;
  const levels = levelsFor(width, height, fps);
  for (const hardwareAcceleration of ["no-preference", "prefer-software"] as const) {
    for (const profile of AVC_PROFILES) {
      for (const level of levels) {
        const config: VideoEncoderConfig = {
          codec: codecString(profile, level),
          width,
          height,
          bitrate,
          framerate: fps,
          latencyMode: "quality",
          hardwareAcceleration,
          avc: { format: "avc" },
        };
        try {
          const res = await VideoEncoder.isConfigSupported(config);
          if (res.supported) return { ...config, ...res.config, avc: { format: "avc" } };
        } catch {
          // configuración inválida para este navegador: probamos la siguiente
        }
      }
    }
  }
  return null;
}

/**
 * ¿Se puede grabar video acá? Revisa WebCodecs y que haya algún H.264
 * disponible. Por defecto prueba 1080×1920 a 30 fps.
 */
export async function videoSupport(o: { width?: number; height?: number; fps?: number } = {}): Promise<VideoSupport> {
  if (typeof window === "undefined") return { ok: false, reason: NO_VIDEO };
  if (!window.isSecureContext) return { ok: false, reason: NO_SECURE };
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return { ok: false, reason: NO_VIDEO };
  const width = evenSize(o.width ?? 1080);
  const height = evenSize(o.height ?? 1920);
  const fps = o.fps ?? 30;
  const config = await findConfig(width, height, fps, defaultBitrate(width, height, fps));
  return config ? { ok: true } : { ok: false, reason: NO_VIDEO };
}

function sourceSize(src: CanvasImageSource): { w: number; h: number } {
  if (typeof VideoFrame !== "undefined" && src instanceof VideoFrame) return { w: src.displayWidth, h: src.displayHeight };
  if (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight };
  if (typeof SVGImageElement !== "undefined" && src instanceof SVGImageElement) return { w: src.width.baseVal.value, h: src.height.baseVal.value };
  const s = src as { width: number; height: number };
  return { w: s.width, h: s.height };
}

function abortError(): DOMException {
  return new DOMException("Se canceló la grabación.", "AbortError");
}

/**
 * Crea el escritor MP4. Falla (con un mensaje para mostrar) si el navegador
 * no tiene un H.264 que sirva para ese tamaño.
 *
 * Si el cuadro viene de un canvas WebGL, llamá a addFrame justo después de
 * renderizar (o usá preserveDrawingBuffer): si no, el cuadro sale vacío.
 */
export async function createMp4Writer(o: Mp4WriterOptions): Promise<Mp4Writer> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") throw new Error(NO_VIDEO);
  if (!(o.fps > 0)) throw new Error("fps tiene que ser mayor que cero");
  const width = evenSize(o.width);
  const height = evenSize(o.height);
  const fps = o.fps;
  const bitrate = Math.round(o.bitrate ?? defaultBitrate(width, height, fps));
  const config = await findConfig(width, height, fps, bitrate);
  if (!config) throw new Error(NO_VIDEO);

  const mb = await import("mediabunny");
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const source: EncodedVideoPacketSource = new mb.EncodedVideoPacketSource("avc");
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();

  let failure: unknown = null;
  let aborted = false;
  let finished = false;
  let chain: Promise<void> = Promise.resolve();
  let pending = 0;
  let lastIndex = -1;
  let lastKey = -Infinity;
  let frames = 0;
  const gop = Math.max(1, Math.round(fps * 2)); // un cuadro clave cada 2 s

  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const packet = mb.EncodedPacket.fromEncodedChunk(chunk);
      pending++;
      chain = chain
        .then(() => (failure || aborted ? undefined : source.add(packet, meta)))
        .catch((e) => {
          failure ??= e;
        })
        .finally(() => {
          pending--;
        });
    },
    error(e) {
      failure ??= e;
    },
  });
  encoder.configure(config);

  // si una imagen no tiene justo el tamaño del video, se pasa por este canvas
  let staging: OffscreenCanvas | HTMLCanvasElement | null = null;
  const fit = (src: CanvasImageSource): CanvasImageSource => {
    const { w, h } = sourceSize(src);
    if (w === width && h === height) return src;
    if (!staging) {
      staging = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height });
    }
    const ctx = staging.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error(NO_VIDEO);
    ctx.drawImage(src, 0, 0, width, height);
    return staging;
  };

  const check = () => {
    if (aborted) throw abortError();
    if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
    if (!finished && encoder.state === "closed") throw new Error("El codificador de video se cerró.");
  };

  const waitDequeue = () =>
    new Promise<void>((resolve) => {
      // no todos los navegadores emiten "dequeue": también salimos por tiempo
      const done = () => {
        clearTimeout(timer);
        encoder.removeEventListener("dequeue", done);
        resolve();
      };
      const timer = setTimeout(done, 8);
      encoder.addEventListener("dequeue", done);
    });

  return {
    width,
    height,
    fps,
    codec: config.codec,

    async addFrame(src, index) {
      if (finished) throw new Error("El video ya se terminó.");
      check();
      if (!Number.isInteger(index) || index <= lastIndex) throw new Error(`Índice de cuadro inválido: ${index}`);
      while (encoder.encodeQueueSize >= MAX_ENCODE_QUEUE) {
        await waitDequeue();
        check();
      }
      if (pending >= MAX_PENDING_PACKETS) {
        await chain;
        check();
      }
      const timestamp = Math.round((index * 1e6) / fps);
      const duration = Math.round(((index + 1) * 1e6) / fps) - timestamp;
      const keyFrame = frames === 0 || index - lastKey >= gop;
      const frame = new VideoFrame(fit(src), { timestamp, duration, alpha: "discard" });
      try {
        encoder.encode(frame, { keyFrame });
      } finally {
        frame.close();
      }
      if (keyFrame) lastKey = index;
      lastIndex = index;
      frames++;
    },

    async finish() {
      if (finished) throw new Error("El video ya se terminó.");
      check();
      if (frames === 0) throw new Error("No hay cuadros para el video.");
      finished = true;
      await encoder.flush();
      encoder.close();
      await chain;
      check();
      source.close();
      await output.finalize();
      if (!target.buffer) throw new Error("No se pudo armar el MP4.");
      return new Blob([target.buffer], { type: "video/mp4" });
    },

    cancel() {
      if (aborted) return;
      aborted = true;
      try {
        if (encoder.state !== "closed") encoder.close();
      } catch {
        // ya estaba cerrado
      }
      void output.cancel().catch(() => {});
    },
  };
}
