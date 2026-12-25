"use client";

/**
 * "Video": arma un MP4 de la configuración para mandárselo al cliente (o
 * subirlo a una red). Arranca en el modelo base y suma, de a una, las cosas
 * elegidas, con la cámara yendo a cada lugar (el guion sale de lib/tour.ts).
 * Se dibuja cuadro a cuadro en el mismo 3D del configurador, así que sale
 * parejo aunque el equipo sea lento: lo lento tarda más en grabarse, nada más.
 * Al terminar se baja solo; en el teléfono, además, se puede compartir.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { Tool } from "@/components/controls";
import { IconVideo } from "@/components/icons";
import type { Assembly } from "@/lib/assembly";
import type { WardrobeConfig } from "@/lib/model";
import { blendShot, changedBox, orbitShot, type Segment, segmentsOf, type Shot, shotFor, stepPhases, type TourPlan, union, wholeBox } from "@/lib/tour";
import type { Overlay } from "@/lib/video/compose";
import type { RecorderHandle } from "@/components/viewer/Director";

/** lo que el 3D muestra en cada momento del video */
export type TourLook = {
  config: WardrobeConfig;
  assembly: Assembly;
  open: boolean;
  lights: boolean;
  leafOffsets: Record<string, number>;
  xray: boolean;
  /** el tapizado, en los muebles que lo llevan */
  fabric?: string;
  weave?: string;
};

type Format = "vertical" | "horizontal";
type Phase = { kind: "idle" } | { kind: "menu" } | { kind: "recording"; progress: number } | { kind: "done"; blob: Blob; canShare: boolean } | { kind: "error"; message: string };

const FPS = 30;
const SIZES: Record<Format, [number, number]> = { vertical: [1080, 1920], horizontal: [1920, 1080] };
/** px del video por px de pantalla del lienzo mientras se graba */
const DPR = 2;
/** antes del primer cuadro: el 3D llega al modelo base sin que se vea el cambio (s de animación) */
const PREROLL = 3;

const ramp = (t: number, from: number, len: number) => Math.min(1, Math.max(0, (t - from) / len));

class Cancelled extends Error {}

export function useVideoTour<C>(o: {
  plan: () => TourPlan<C>;
  look: (config: C, flags: { open: boolean; lights: boolean }) => TourLook;
  /** el armado sin decoración, para saber qué cambió y adónde mirar */
  shape: (config: C) => Assembly;
  /** "placard", "mesa": para el nombre del archivo */
  name: string;
  container: React.RefObject<HTMLElement | null>;
}) {
  const recorder = useRef<RecorderHandle | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [format, setFormat] = useState<Format>("vertical");
  const [override, setOverride] = useState<TourLook | null>(null);
  const [recording, setRecording] = useState<{ width: number; height: number; dpr: number; scale: number } | null>(null);
  const cancel = useRef(false);
  const opts = useRef(o);
  opts.current = o;
  const filename = `video-${o.name.replace(/\s+/g, "-")}.mp4`;

  const record = useCallback(async () => {
    const { plan: makePlan, look, shape, container } = opts.current;
    cancel.current = false;
    // ?video=chico: a media resolución, para probarlo en equipos sin placa de video
    const small = new URLSearchParams(window.location.search).get("video") === "chico";
    const [vw, vh] = SIZES[format].map((n) => (small ? n / 2 : n)) as [number, number];
    const { videoSupport, createMp4Writer } = await import("@/lib/video/mp4");
    const support = await videoSupport({ width: vw, height: vh, fps: FPS });
    if (!support.ok) {
      setPhase({ kind: "error", message: support.reason });
      return;
    }
    setPhase({ kind: "recording", progress: 0 });
    let writer: Awaited<ReturnType<typeof createMp4Writer>> | null = null;
    let began = false;
    try {
      const plan = makePlan();
      const segs = segmentsOf(plan);
      const total = segs[segs.length - 1].end;
      const frames = Math.ceil(total * FPS);

      // lo que se ve en cada tramo, armado de antemano: el director reconoce cada armado por identidad
      const baseLook = look(plan.base, { open: false, lights: false });
      const stepLooks = plan.steps.map((s) => look(s.config, { open: !!s.open, lights: !!s.lights }));
      const finalConfig = plan.steps.length ? plan.steps[plan.steps.length - 1].config : plan.base;
      const outroLook = look(finalConfig, { open: false, lights: false });

      // el lienzo con la forma del video, achicado para que entre en el visor
      const css = { width: vw / DPR, height: vh / DPR };
      const box = container.current?.getBoundingClientRect();
      const scale = box ? Math.min(box.width / css.width, box.height / css.height) : 0.5;
      setOverride(baseLook);
      setRecording({ ...css, dpr: DPR, scale });
      for (let i = 0; i < 200 && !recorder.current; i++) await new Promise((r) => setTimeout(r, 16));
      const director = recorder.current;
      if (!director) throw new Error("El 3D no está listo todavía.");
      await director.begin(css);
      began = true;
      await director.settle(baseLook.assembly);

      // la cámara de cada tramo
      const view = { fov: director.fov, aspect: vw / vh };
      const shapes = [plan.base, ...plan.steps.map((s) => s.config)].map(shape);
      const wholeShot = (a: Assembly) => shotFor(wholeBox(a), wholeBox(a), { ...view, view: "three", minSize: 0 });
      const introShot = wholeShot(shapes[0]);
      const stepShots = plan.steps.map((s, i) => {
        const prev = shapes[i];
        const next = shapes[i + 1];
        const whole = union(wholeBox(prev), wholeBox(next))!;
        let focus = s.focus ?? (s.whole ? whole : (changedBox(prev, next) ?? whole));
        const wide = (b: typeof focus, k: number) => b.max[k] - b.min[k];
        // casi todo el mueble: se lo mira entero
        if (wide(focus, 0) > 0.7 * wide(whole, 0) && wide(focus, 1) > 0.7 * wide(whole, 1)) focus = whole;
        return shotFor(focus, whole, { ...view, view: s.view ?? (focus === whole ? "three" : "auto") });
      });
      const outroShot = wholeShot(shapes[shapes.length - 1]);
      const { arrive } = stepPhases();
      const drift = (i: number) => (i % 2 ? -0.07 : 0.07);
      const ends: Shot[] = [];
      let last = orbitShot(introShot, 0.09);
      for (let i = 0; i < stepShots.length; i++) {
        last = orbitShot(stepShots[i], drift(i));
        ends.push(last);
      }

      const cameraAt = (seg: Segment<C>, t: number): Shot => {
        const len = seg.end - seg.start;
        const u = (t - seg.start) / len;
        if (seg.kind === "intro") return orbitShot(introShot, -0.09 + 0.18 * u);
        if (seg.kind === "step") {
          const from = seg.index === 0 ? orbitShot(introShot, 0.09) : ends[seg.index - 1];
          if (u < arrive) return blendShot(from, stepShots[seg.index], u / arrive);
          return orbitShot(stepShots[seg.index], (drift(seg.index) * (u - arrive)) / (1 - arrive));
        }
        const from = ends.length ? ends[ends.length - 1] : orbitShot(introShot, 0.09);
        const settle = Math.min(1.3, len * 0.35);
        if (t - seg.start < settle) return blendShot(from, outroShot, (t - seg.start) / settle);
        return orbitShot(outroShot, (0.22 * (t - seg.start - settle)) / Math.max(0.1, len - settle));
      };

      const overlayAt = (seg: Segment<C>, t: number): Overlay => {
        if (seg.kind === "intro") return { caption: { ...plan.intro, alpha: ramp(t, 0.35, 0.5) * (1 - ramp(t, seg.end - 0.4, 0.4)) } };
        if (seg.kind === "step") {
          const len = seg.end - seg.start;
          const at = seg.start + arrive * len;
          return { caption: { title: seg.step.title, detail: seg.step.detail, step: seg.index + 1, total: plan.steps.length, alpha: ramp(t, at - 0.2, 0.35) * (1 - ramp(t, seg.end - 0.25, 0.25)) } };
        }
        return { card: { ...plan.outro, alpha: ramp(t, seg.start + 1.4, 0.6) } };
      };

      const { createCompositor } = await import("@/lib/video/compose");
      writer = await createMp4Writer({ width: vw, height: vh, fps: FPS });
      const comp = await createCompositor(writer.width, writer.height);

      // el 3D llega al modelo base (si se estaba mirando otra cosa) antes de empezar a grabar
      for (let k = 0; k < PREROLL * 10; k++) director.frame(k / 10, introShot);

      let applied = -1;
      let outro = false;
      let shownAt = 0;
      for (let i = 0; i < frames; i++) {
        if (cancel.current) throw new Cancelled();
        const t = i / FPS;
        const seg = segs.find((s) => t < s.end) ?? segs[segs.length - 1];
        // cada cambio se aplica cuando la cámara ya llegó a mirarlo
        if (seg.kind === "step" && seg.index > applied && t >= seg.start + arrive * (seg.end - seg.start)) {
          applied = seg.index;
          setOverride(stepLooks[seg.index]);
          await director.settle(stepLooks[seg.index].assembly);
        }
        if (seg.kind === "outro" && !outro) {
          outro = true;
          setOverride(outroLook);
          await director.settle(outroLook.assembly);
        }
        director.frame(PREROLL + t, cameraAt(seg, t));
        comp.draw(director.canvas, overlayAt(seg, t));
        await writer.addFrame(comp.canvas, i);
        const now = performance.now();
        if (now - shownAt > 250) {
          shownAt = now;
          setPhase({ kind: "recording", progress: i / frames });
        }
      }
      const blob = await writer.finish();
      writer = null;
      const { downloadBlob } = await import("@/lib/video/share");
      downloadBlob(blob, filename);
      const file = typeof File === "undefined" ? null : new File([blob], filename, { type: "video/mp4" });
      setPhase({ kind: "done", blob, canShare: !!file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }) });
    } catch (e) {
      writer?.cancel();
      if (e instanceof Cancelled || (e instanceof DOMException && e.name === "AbortError")) setPhase({ kind: "idle" });
      else setPhase({ kind: "error", message: e instanceof Error && e.message ? `No se pudo grabar el video: ${e.message}` : "No se pudo grabar el video." });
    } finally {
      if (began) recorder.current?.end();
      setOverride(null);
      setRecording(null);
    }
  }, [format, filename]);

  // si se cierra la página a mitad de camino, se corta
  useEffect(() => () => void (cancel.current = true), []);

  const share = async () => {
    if (phase.kind !== "done") return;
    const { shareVideo, downloadBlob } = await import("@/lib/video/share");
    const r = await shareVideo(phase.blob, filename);
    if (r === "unsupported") downloadBlob(phase.blob, filename);
  };

  const busy = phase.kind === "recording";
  const tool = <Tool icon={<IconVideo />} label="Video" pressed={phase.kind !== "idle"} onClick={() => setPhase((p) => (p.kind === "idle" ? { kind: "menu" } : p.kind === "recording" ? p : { kind: "idle" }))} title="Grabar un video de la configuración para mandar" />;

  const panel =
    phase.kind === "idle" ? null : (
      <div className={`absolute inset-0 z-30 flex items-end justify-center p-3 sm:p-4 ${busy ? "bg-[#f0efed]/35" : "pointer-events-none pb-[5.4rem] sm:pb-[5.6rem]"}`}>
        <div role="dialog" aria-label="Video de la configuración" className="glass-strong pointer-events-auto w-full max-w-sm rounded-2xl p-4 text-ink shadow-lg">
          {phase.kind === "menu" && (
            <>
              <p className="text-sm font-semibold">Video de la configuración</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">Arranca en el modelo base y muestra cada cosa elegida, en el orden en que se arma, con la cámara en cada lugar. Se baja como MP4 para mandarlo.</p>
              <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Formato">
                {(["vertical", "horizontal"] as Format[]).map((f) => (
                  <button key={f} type="button" role="radio" aria-checked={format === f} onClick={() => setFormat(f)} className={`min-h-11 rounded-xl border px-3 py-2 text-left text-xs ${format === f ? "border-navy bg-surface font-semibold" : "border-line"}`}>
                    {f === "vertical" ? "Vertical" : "Horizontal"}
                    <span className="block font-normal text-ink-3">{f === "vertical" ? "Celular, estados, reels" : "Computadora, YouTube"}</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" className="btn btn-primary flex-1" onClick={() => void record()}>
                  Grabar video
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPhase({ kind: "idle" })}>
                  Cancelar
                </button>
              </div>
            </>
          )}
          {phase.kind === "recording" && (
            <>
              <p className="text-sm font-semibold" aria-live="polite">
                Grabando el video… {Math.round(phase.progress * 100)} %
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
                <div className="h-full rounded-full bg-navy transition-[width] duration-200" style={{ width: `${phase.progress * 100}%` }} />
              </div>
              <p className="mt-2 text-xs text-ink-2">Se dibuja cuadro por cuadro: en un equipo lento tarda más, pero el video sale igual de parejo.</p>
              <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => (cancel.current = true)}>
                Cancelar
              </button>
            </>
          )}
          {phase.kind === "done" && (
            <>
              <p className="text-sm font-semibold">Listo: se bajó el video</p>
              <p className="mt-1 text-xs text-ink-2">{filename}, {(phase.blob.size / 1e6).toFixed(1).replace(".", ",")} MB</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {phase.canShare && (
                  <button type="button" className="btn btn-primary flex-1" onClick={() => void share()}>
                    Compartir
                  </button>
                )}
                <button type="button" className={`btn ${phase.canShare ? "btn-secondary" : "btn-primary"} flex-1`} onClick={() => void import("@/lib/video/share").then((m) => m.downloadBlob(phase.blob, filename))}>
                  Bajar otra vez
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPhase({ kind: "idle" })}>
                  Cerrar
                </button>
              </div>
            </>
          )}
          {phase.kind === "error" && (
            <>
              <p className="text-sm font-semibold">No se pudo grabar</p>
              <p className="mt-1 text-xs text-ink-2">{phase.message}</p>
              <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setPhase({ kind: "idle" })}>
                Cerrar
              </button>
            </>
          )}
        </div>
      </div>
    );

  return { recorder, recording, override, tool, panel, busy };
}
