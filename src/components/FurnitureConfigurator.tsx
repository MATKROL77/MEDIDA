"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { useVideoTour } from "@/components/VideoTour";
import { planFurnitureTour } from "@/lib/tour-furniture";

import { IconBulb, IconCamera, IconDoor, IconExplode, IconFront, IconThree } from "@/components/icons";
import { OtherConfigurators } from "@/components/OtherConfigurators";
import { SendSheet } from "@/components/SendSheet";
import { ReadyPlaceholder } from "@umbral/render-kit/dom";

import { Dimension, DimensionCards, ExpandToggle, Section, Segmented, Stepper, Swatches, SwipeHint, Toggle, Tool, ViewerToolbar, useAnimatedNumber, usePortraitPhone, useScrollShrink, type ViewTool } from "@/components/controls";
import { SaveSheet, type SaveChoice } from "@/components/designs/SaveSheet";
import { Logo } from "@/components/site/Logo";
import { IconCheck, IconClose, IconDecor, IconHeart } from "@/components/site/icons";
import { FLOORS, WALL_COLORS, type FloorType } from "@/components/viewer/constants";
import { PhotoBadge, usePhotoMode } from "@/components/PhotoControls";
import type { ViewName } from "@/components/viewer/Scene";
import { fromBase64Url, toBase64Url } from "@/lib/base64url";
import { ambientOf } from "@/lib/ambient";
import { needsWall } from "@/lib/assembly";
import { undressed } from "@/lib/decor";
import { addDesign, clearDraft, getDesign, nextName, readDraft, updateDesign, useDesigns, writeDraft } from "@/lib/designStore";
import { fabricStyle } from "@/lib/swatch";
import { FABRICS, buildFurniture, defaultFurniture, fabricById, furniturePrice, hasLed, furnitureSummary, moduleValues, normalizeFurniture, specById, withGlobal, withModule, type FurnitureConfig, type Value } from "@/lib/furniture";
import { DEFAULT_CONFIG, type WardrobeConfig } from "@/lib/model";
import { shrinkImage } from "@/lib/preview";
import { currentQuery, rememberQuery } from "@/lib/query";
import { cutList, money } from "@/lib/quote";
import { site } from "@/lib/site";

const Viewer3D = dynamic(() => import("@/components/viewer/Scene"), { ssr: false, loading: () => null });

const encode = (c: FurnitureConfig) => toBase64Url(JSON.stringify(c));
function decode(value: string | null, family: string): FurnitureConfig | null {
  if (!value) return null;
  try {
    const c = normalizeFurniture(JSON.parse(fromBase64Url(value)));
    return c.family === family ? c : null;
  } catch {
    return null;
  }
}

type Toast = { text: string; href?: string; hrefLabel?: string; action?: { label: string; run: () => void }; ms?: number };

/**
 * Las solapas del panel, como las del placard: lo que define al mueble
 * (modelo, tipo, cantidades), sus medidas, los agregados que se prenden y se
 * apagan, las terminaciones y el ambiente para imaginarlo.
 */
type Tab = "diseno" | "medidas" | "opciones" | "materiales" | "ambiente";
const TABS: { id: Tab; label: string }[] = [
  { id: "diseno", label: "Diseño" },
  { id: "medidas", label: "Medidas" },
  { id: "opciones", label: "Opciones" },
  { id: "materiales", label: "Materiales" },
  { id: "ambiente", label: "Ambiente" },
];

/** las vistas que estos muebles muestran tal cual (contra la pared no se puede ir por detrás): mismos nombres y orden que en el placard */
const VIEWS: ViewTool<ViewName>[] = [
  { id: "front", label: "Frente", Icon: IconFront },
  { id: "three", label: "3/4", Icon: IconThree },
];

/**
 * El configurador de las familias que se arman con parámetros (mesas,
 * ratonas, muebles de TV, bibliotecas, sillones). Los controles salen de la
 * descripción de cada familia; el 3D es el mismo del placard.
 */
export default function FurnitureConfigurator({ family }: { family: string }) {
  const spec = specById(family)!;
  const [config, setConfig] = useState<FurnitureConfig>(() => defaultFurniture(family));
  const [open, setOpen] = useState(false);
  const [explode, setExplode] = useState(false);
  const [lights, setLights] = useState(false);
  const photo = usePhotoMode();
  // la alfombra, la tele, las lámparas: se pueden sacar para ver el mueble solo
  const [deco, setDeco] = useState(true);
  const [view, setView] = useState<{ name: ViewName; nonce: number }>({ name: "three", nonce: 0 });
  const [tab, setTab] = useState<Tab>("diseno");
  // arranca en fondo liso: el mueble solo; el piso y las paredes se suman a pedido
  const [environment, setEnvironment] = useState<{ mode: "studio" | "floor" | "room"; wall: string; floor: FloorType }>({ mode: "studio", wall: WALL_COLORS[0].hex, floor: "madera" });
  const [ready, setReady] = useState(false);
  // el módulo tocado en el 3D, para cambiarlo solo (en las familias que lo permiten)
  const [picked, setPicked] = useState<number | null>(null);
  // la seña de "tocá un módulo" se va la primera vez que se toca uno
  const [pickedOnce, setPickedOnce] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  // en el teléfono: el 3D agrandado y la cámara más cerca
  const portrait = usePortraitPhone();
  // en el teléfono el 3D arranca agrandado y se achica de a poco siguiendo el dedo
  const sectionRef = useRef<HTMLElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const shrink = useScrollShrink(portrait, sectionRef, spacerRef, canvasRef, tabsRef);
  const [designId, setDesignId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const captureRef = useRef<(() => Promise<string | null>) | null>(null);
  const designs = useDesigns().designs;
  const saved = designs.find((d) => d.id === designId) ?? null;

  useEffect(() => {
    const q = new URLSearchParams(currentQuery());
    const stored = getDesign(q.get("id") ?? "");
    const fromUrl = decode(q.get("c"), family);
    if (stored && stored.type === family) {
      setConfig(normalizeFurniture(stored.config));
      setDesignId(stored.id);
    } else if (fromUrl) setConfig(fromUrl);
    else if (q.get("nuevo") !== "1") {
      const draft = readDraft<FurnitureConfig>(family);
      const restored = draft ? normalizeFurniture(draft.config) : null;
      if (restored && restored.family === family && JSON.stringify(restored) !== JSON.stringify(defaultFurniture(family))) {
        setConfig(restored);
        setToast({ text: "Recuperamos el diseño que estabas armando.", ms: 4000, action: { label: "Empezar de cero", run: () => (clearDraft(family), setConfig(defaultFurniture(family))) } });
      }
    }
    setLoaded(true);
  }, [family]);

  const build = useMemo(() => buildFurniture(config), [config]);
  const price = useMemo(() => furniturePrice(config, build), [config, build]);
  const summary = useMemo(() => furnitureSummary(config, build), [config, build]);
  const shownPrice = useAnimatedNumber(price);
  // lo que no se puede elegir con lo que ya está elegido, y por qué
  const locked = useMemo(() => spec.locks?.(config.values) ?? {}, [spec, config.values]);
  const shown = useMemo(() => (deco ? build.assembly : undressed(build.assembly)), [deco, build.assembly]);
  const hangs = needsWall(shown);
  // "Piso y paredes" arma el ambiente del mueble: dormitorio, living o comedor
  const ambient = useMemo(() => ambientOf(family, config.values), [family, config.values]);
  const movable = build.doors + build.drawers > 0;

  // el 3D del placard pide una configuración de placard: se le pasa lo que mira (terminaciones y si hay puertas)
  const look = useMemo<WardrobeConfig>(
    () => ({ ...DEFAULT_CONFIG, doors: build.doors ? "hinged" : "none", bodyMaterial: config.body, doorMaterial: config.front, led: { ...DEFAULT_CONFIG.led, sensor: false } }),
    [build.doors, config.body, config.front],
  );

  // el video de la configuración: del modelo de arranque al armado, paso por paso
  const video = useVideoTour<FurnitureConfig>({
    plan: () => planFurnitureTour(defaultFurniture(family), config),
    look: (c, f) => {
      const b = buildFurniture(c);
      return {
        config: { ...DEFAULT_CONFIG, doors: b.doors ? "hinged" : "none", bodyMaterial: c.body, doorMaterial: c.front, led: { ...DEFAULT_CONFIG.led, sensor: false } },
        assembly: deco ? b.assembly : undressed(b.assembly),
        open: f.open && b.doors + b.drawers > 0,
        lights: f.lights && hasLed(c),
        leafOffsets: {},
        xray: false,
        fabric: fabricById(c.fabric).color,
        weave: fabricById(c.fabric).weave,
      };
    },
    shape: (c) => buildFurniture(c).assembly,
    name: spec.label.toLowerCase(),
    container: sectionRef,
  });
  const tour = video.override;

  const capturePreview = async (wait = 1500) => {
    const shot = captureRef.current ? await Promise.race([captureRef.current(), new Promise<null>((r) => setTimeout(() => r(null), wait))]) : null;
    return shot ? shrinkImage(shot) : null;
  };

  // guardado automático: dirección, borrador y, si se edita un diseño guardado, el diseño
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => {
      rememberQuery(`?${designId ? `id=${designId}&` : ""}c=${encode(config)}`);
      writeDraft(family, config);
      const current = designId ? getDesign(designId) : null;
      if (current && JSON.stringify(current.config) !== JSON.stringify(config)) updateDesign(current.id, { config, summary, price });
    }, 350);
    return () => clearTimeout(id);
    // summary y price salen de config
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, designId, loaded, family]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.ms ?? 7000);
    return () => clearTimeout(id);
  }, [toast]);

  const set = (key: string, value: Value) => {
    // cambiar algo para todo el mueble pisa lo que cada módulo tenía propio en eso
    setConfig((c) => withGlobal(c, key, value));
    // al sumar la luz, se prende: así se ve lo que se acaba de agregar
    if (key === "led") setLights(value === true);
  };
  const goView = (name: ViewName) => setView((v) => ({ name, nonce: v.nonce + 1 }));

  const save = async ({ name, favorite, cart }: SaveChoice) => {
    const preview = await capturePreview(4000);
    const data = { name, favorite, cart, config, summary, price };
    if (saved) updateDesign(saved.id, { ...data, preview: preview ?? saved.preview });
    else setDesignId(addDesign({ type: family, ...data, preview }).id);
    setSaveOpen(false);
    setToast({ text: cart ? "Agregado a tu carrito de consulta." : "Guardado en tus favoritos.", href: "/mis-disenos/", hrefLabel: "Ver mis diseños" });
  };

  // al tocar un módulo, sus opciones quedan a la vista: en el teléfono el 3D se achica y el
  // panel sube; en la compu el panel vuelve arriba, donde están
  const collapse = shrink.collapse;
  useEffect(() => {
    if (picked === null) return;
    setPickedOnce(true);
    if (portrait) collapse();
    else panelRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    // solo al cambiar de módulo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/demo/${family}/?c=${encode(config)}`;
  const message = [`Hola, armé este mueble a medida en la web:`, "", `${spec.label} · ${summary.dimensions}`, ...summary.lines, `Precio estimado: ${money(price)}`, "Valores orientativos de muestra; el fabricante debe validar medidas y costos.", "", `Mi diseño: ${link}`].join("\n");

  // un control del mueble, según su tipo
  const control = (c: (typeof spec.controls)[number]) => {
    const v = config.values[c.key];
    const why = locked[c.key];
    // un número que no aplica con lo elegido (los cajones de una losa) no se muestra
    if (c.type === "count") return why ? null : <Stepper key={c.key} label={c.label} value={v as number} min={c.min} max={c.max} onChange={(n) => set(c.key, n)} />;
    if (c.type === "toggle") return <Toggle key={c.key} label={c.label} hint={why ?? c.hint} disabled={!!why} checked={v as boolean} onChange={(on) => set(c.key, on)} />;
    if (c.type !== "choice") return null;
    const reasons = [...new Set(c.options.map((o) => locked[`${c.key}:${o.id}`]).filter(Boolean))];
    return (
      <div key={c.key} className="space-y-2">
        <p className="text-sm">{c.label}</p>
        <Segmented
          value={v as string}
          options={c.options.map((o) => ({ ...o, disabled: !!locked[`${c.key}:${o.id}`], title: locked[`${c.key}:${o.id}`] }))}
          onChange={(id) => set(c.key, id)}
          size={c.options.length > 3 ? "sm" : "md"}
        />
        {reasons.length > 0 && <p className="text-xs text-ink-2">{reasons.join(". ")}.</p>}
      </div>
    );
  };
  // las medidas que aplican con lo elegido (la curvatura, solo en el curvo)
  const sizes = spec.controls.filter((x): x is Extract<typeof x, { type: "size" }> => x.type === "size" && !locked[x.key]);

  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_440px]">
      <section ref={sectionRef} className={`sticky top-0 z-20 overflow-hidden bg-[#f0efed] max-lg:rounded-b-[1.75rem] lg:relative lg:z-auto lg:h-full ${portrait ? "h-[78dvh]" : "h-[max(46dvh,300px)]"}`}>
        <h1 className="sr-only">Configurador de {spec.title.toLowerCase()}</h1>
        {/* hasta que el 3D está listo (el mueble con sus materiales, sus sombras y sus shaders
            compilados) se ve la foto del producto; después, un fundido de 300 ms al 3D */}
        <ReadyPlaceholder show={!ready} src={`/img/familia-${family}.webp`} background="#f0efed">
          <div className="absolute inset-x-0 bottom-[5.25rem] flex justify-center">
            <div role="status" className="glass flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-ink">
              <span className="size-3.5 animate-spin rounded-full border-2 border-navy/20 border-t-navy motion-reduce:animate-none" aria-hidden />
              <span>Preparando el 3D…</span>
            </div>
          </div>
        </ReadyPlaceholder>
        <div ref={canvasRef} className={`absolute inset-0 transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}>
          <Viewer3D
            config={tour?.config ?? look}
            assembly={tour?.assembly ?? shown}
            selection={spec.modules && picked !== null && !tour ? { run: 0, module: picked } : null}
            onSelect={spec.modules ? (_run: number, m: number) => setPicked((p) => (p === m ? null : m)) : () => {}}
            open={tour?.open ?? open}
            leafOffsets={{}}
            xray={false}
            explode={tour ? false : explode}
            lights={tour?.lights ?? (lights && hasLed(config))}
            recorder={video.recorder}
            recording={video.recording}
            environment={environment}
            ambient={ambient}
            view={view}
            fabric={tour?.fabric ?? fabricById(config.fabric).color}
            weave={tour?.weave ?? fabricById(config.fabric).weave}
            confine
            onReady={() => setReady(true)}
            captureRef={captureRef}
            zoom={tour ? undefined : shrink.zoom}
            visible={tour ? undefined : shrink.visible}
            framing={portrait ? 0.8 : undefined}
            photo={photo.on && !tour}
            onPhoto={photo.onStatus}
          />
        </div>
        {video.panel}
        <PhotoBadge status={photo.status} />
        <SwipeHint show={portrait && shrink.atTop} />
        {/* cada módulo se edita solo: se avisa sobre el 3D, que es donde se toca (y solo ahí) */}
        {spec.modules && (
          <p aria-hidden={picked !== null || pickedOnce} className={`glass pointer-events-none absolute bottom-[7.4rem] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium text-ink transition-opacity duration-500 lg:bottom-[4.7rem] ${ready && picked === null && !pickedOnce ? "opacity-100" : "opacity-0"}`}>
            {touch(spec.modules.label)} para {fem(spec.modules.label) ? "editarla" : "editarlo"}
          </p>
        )}

        {/* abajo a la izquierda, encima de la barra y a la altura del aviso de la foto realista */}
        <button
          type="button"
          aria-pressed={deco}
          onClick={() => setDeco((d) => !d)}
          className="glass absolute bottom-[4.6rem] left-3 z-10 flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium lg:left-[0.85rem]"
          title={deco ? "Sacar la decoración" : "Mostrar la decoración"}
        >
          <IconDecor width={15} height={15} />
          {deco ? "Con decoración" : "Sin decoración"}
        </button>

        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-3 p-3 sm:p-4">
          {/* la salida al inicio: sin ella, quien entra directo a la demo queda encerrado */}
          <Link href="/" aria-label={`${site.name}, inicio`} className="glass pointer-events-auto flex h-10 items-center rounded-full px-3.5 transition-colors hover:bg-surface/80">
            <Logo compact />
          </Link>
          <Link href="/mis-disenos/" aria-label="Mis diseños" className="glass pointer-events-auto flex h-10 items-center gap-2 rounded-full px-3.5 text-sm font-medium">
            <IconHeart width={17} height={17} />
            <span className="hidden sm:inline">Mis diseños</span>
            {designs.length > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-ink px-1.5 text-[0.68rem] font-semibold leading-5 text-on-dark">{designs.length}</span>}
          </Link>
        </header>

        <ViewerToolbar views={VIEWS} onView={goView}>
          {movable && <Tool icon={<IconDoor />} label={open ? "Cerrar" : "Abrir"} pressed={open} onClick={() => setOpen((o) => !o)} title={open ? "Cerrar puertas y cajones" : "Abrir puertas y cajones"} />}
          {hasLed(config) && <Tool icon={<IconBulb />} label="Luces" pressed={lights} onClick={() => setLights((l) => !l)} title="Encender las luces" />}
          <Tool icon={<IconCamera />} label="Realismo" pressed={photo.on} onClick={photo.toggle} title={photo.on ? "Volver al 3D rápido" : "Realismo: la luz calculada con trazado de rayos"} />
          {video.tool}
          <Tool icon={<IconExplode />} label="Ver despiece" pressed={explode} onClick={() => setExplode((x) => !x)} title="Separar las piezas" className="max-lg:hidden" />
          <ExpandToggle big={portrait && shrink.expanded} onToggle={() => (shrink.expanded ? shrink.collapse() : shrink.expand())} />
        </ViewerToolbar>
      </section>
      {/* lo que el 3D se achica lo ocupa este espacio: el panel queda pegado a su borde */}
      {portrait && <div ref={spacerRef} aria-hidden="true" className="lg:hidden" />}

      <aside className="flex flex-col border-line bg-surface lg:min-h-0 lg:border-l">
        {/* las solapas quedan pegadas justo debajo del 3D, que en el teléfono cambia de alto */}
        <nav ref={tabsRef} className={`sticky z-20 flex justify-between gap-1 border-b border-line bg-surface/95 px-5 backdrop-blur lg:top-0 ${portrait ? "" : "top-[max(46dvh,300px)]"}`} role="tablist" aria-label={`Opciones de ${spec.label.toLowerCase()}`}>
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="tab" onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div ref={panelRef} key={tab} className="fade-in flex-1 space-y-8 overflow-y-auto px-5 pb-28 pt-6 lg:pb-8">
          {spec.modules && picked !== null && (
            <ModulePanel
              label={spec.modules.label}
              picked={picked}
              controls={spec.modules.controls}
              values={moduleValues(config, picked)}
              changed={!!config.modules?.[String(picked)]}
              onChange={(key, value) => setConfig((c) => withModule(c, picked, key, value))}
              onReset={() => setConfig((c) => withModule(c, picked, null))}
              onDone={() => setPicked(null)}
            />
          )}

          {tab === "diseno" && (
            <Section title={spec.title} hint={summary.dimensions}>
              {spec.controls.filter((c) => c.type === "choice" || c.type === "count").map(control)}
            </Section>
          )}

          {tab === "medidas" && (
            <Section title="Medidas" hint={summary.dimensions}>
              {/* en el teléfono van juntas, en tarjetas con una sola regla; en la computadora, las reglas */}
              <div className="lg:hidden">
                <DimensionCards items={sizes.map((x) => ({ key: x.key, label: x.label, value: config.values[x.key] as number, min: x.min, max: x.max }))} onChange={(key, mm) => set(key, mm)} />
              </div>
              <div className="space-y-3 max-lg:hidden">
                {sizes.map((c) => (
                  <Dimension key={c.key} label={c.label} value={config.values[c.key] as number} min={c.min} max={c.max} onChange={(mm) => set(c.key, mm)} />
                ))}
              </div>
            </Section>
          )}

          {tab === "opciones" && <Section title="Opciones">{spec.controls.filter((c) => c.type === "toggle").map(control)}</Section>}

          {tab === "materiales" && (
            <Section title="Terminaciones">
              {spec.upholstered && (
                <div className="space-y-2.5">
                  <p className="text-sm">
                    Tapizado: <span className="text-ink-2">{fabricById(config.fabric).name}</span>
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {FABRICS.map((f) => (
                      <button key={f.id} type="button" title={f.name} aria-label={`Tapizado ${f.name}`} aria-pressed={config.fabric === f.id} onClick={() => setConfig((c) => ({ ...c, fabric: f.id }))} className={`swatch size-10 rounded-full border-2 ${config.fabric === f.id ? "border-navy" : "border-surface ring-1 ring-line"}`} style={fabricStyle(f)} />
                    ))}
                  </div>
                </div>
              )}
              <Swatches label={spec.bodyLabel} value={config.body} onChange={(body) => setConfig((c) => ({ ...c, body }))} />
              {spec.frontLabel && <Swatches label={spec.frontLabel} value={config.front} onChange={(front) => setConfig((c) => ({ ...c, front }))} />}
            </Section>
          )}

          {tab === "ambiente" && (
            <Section title="Tu ambiente" hint="Solo para imaginarlo: no cambia el precio">
              <Segmented
                value={environment.mode}
                options={[
                  { id: "studio", label: "Fondo liso" },
                  { id: "floor", label: "Con piso" },
                  { id: "room", label: "Piso y paredes" },
                ]}
                onChange={(mode) => setEnvironment((e) => ({ ...e, mode }))}
              />
              {/* lo que va colgado muestra su pared aun sobre fondo liso: su color también se elige */}
              {(environment.mode !== "studio" || hangs) && (
                <div className="fade-in flex flex-wrap gap-2.5">
                  {(environment.mode === "room" || hangs) && WALL_COLORS.map((w) => (
                    <button key={w.id} type="button" title={w.name} aria-label={`Pared ${w.name.toLowerCase()}`} aria-pressed={environment.wall === w.hex} onClick={() => setEnvironment((e) => ({ ...e, wall: w.hex }))} className={`swatch size-9 rounded-full border-2 ${environment.wall === w.hex ? "border-ink" : "border-surface ring-1 ring-line"}`} style={{ background: w.hex }} />
                  ))}
                  {environment.mode !== "studio" && FLOORS.map((f) => (
                    <button key={f.id} type="button" title={f.name} aria-label={`Piso ${f.name.toLowerCase()}`} aria-pressed={environment.floor === f.id} onClick={() => setEnvironment((e) => ({ ...e, floor: f.id }))} className={`swatch size-9 rounded-lg border-2 ${environment.floor === f.id ? "border-ink" : "border-surface ring-1 ring-line"}`} style={{ background: f.swatch }} />
                  ))}
                </div>
              )}
            </Section>
          )}

          <OtherConfigurators current={family} />
        </div>

        <div className="price-bar fixed inset-x-0 bottom-0 z-30 px-4 py-2.5 lg:static">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-ink-2">Precio estimado</p>
              <p className="font-display text-lg leading-tight tabular-nums">{money(Math.round(shownPrice / 1000) * 1000)}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setSaveOpen(true)} className={`btn btn-sm h-9 px-3 text-[0.8rem] ${saved ? "btn-secondary" : "btn-ghost"}`} aria-label={saved ? "Diseño guardado: cambiar nombre o dónde está" : "Guardar este diseño"}>
                {saved ? <IconCheck /> : <IconHeart />}
                <span className="hidden min-[420px]:inline">{saved ? "Guardado" : "Guardar"}</span>
              </button>
              <button type="button" onClick={() => setSendOpen(true)} className="btn btn-primary btn-sm h-9 px-3.5 text-[0.8rem]">
                Pedir cotización
              </button>
            </div>
          </div>
          <p className="mt-1 text-[10px] leading-snug text-ink-2">Valores orientativos de muestra. El fabricante debe confirmar medidas y costos antes de cotizar.</p>
        </div>
      </aside>

      {sendOpen && (
        <SendSheet workshop={null} title={`${spec.label} a medida`} noPdf summary={summary} price={price} pdf={null} failed={false} rows={cutList(build.parts)} message={message} designLink={link} workshopHref="" onClose={() => setSendOpen(false)} />
      )}
      {saveOpen && <SaveSheet saved={saved} suggestedName={nextName(spec.label)} onSave={save} onClose={() => setSaveOpen(false)} />}
      {toast && (
        // en el teléfono, arriba sobre el 3D (debajo del logo), para no tapar las solapas ni el precio
        <div role="status" className="toast fixed inset-x-3 top-[4.1rem] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-on-dark shadow-xl lg:bottom-6 lg:left-6 lg:right-auto lg:top-auto lg:mx-0">
          <span className="flex-1">{toast.text}</span>
          {toast.href && (
            <Link href={toast.href} className="shrink-0 font-semibold underline underline-offset-4">
              {toast.hrefLabel}
            </Link>
          )}
          {toast.action && (
            <button type="button" className="shrink-0 font-semibold underline underline-offset-4" onClick={() => (toast.action!.run(), setToast(null))}>
              {toast.action.label}
            </button>
          )}
          <button type="button" aria-label="Cerrar el aviso" className="-mr-1 grid size-7 shrink-0 place-items-center rounded-full hover:bg-white/15" onClick={() => setToast(null)}>
            <IconClose width={15} height={15} />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Lo de un módulo solo: aparece al tocar un módulo en el 3D (queda marcado),
 * con sus controles; lo demás del mueble no cambia. La pista de que se puede
 * tocar va solo sobre el 3D.
 */
/** "Columna" va en femenino y "Módulo" en masculino: el cartel concuerda con la palabra */
const fem = (label: string) => label.toLowerCase().endsWith("a");
const touch = (label: string) => `Tocá ${fem(label) ? "una" : "un"} ${label.toLowerCase()}`;

function ModulePanel({ label, picked, controls, values, changed, onChange, onReset, onDone }: {
  label: string;
  picked: number;
  controls: NonNullable<ReturnType<typeof specById>>["controls"];
  values: Record<string, Value>;
  changed: boolean;
  onChange: (key: string, value: Value) => void;
  onReset: () => void;
  onDone: () => void;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-navy/30 bg-paper/60 p-4" aria-label={`${label} ${picked + 1}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="eyebrow">
          {label} {picked + 1}
        </h2>
        <button type="button" className="text-xs font-medium underline-offset-2 hover:underline" onClick={onDone}>
          Listo
        </button>
      </div>
      {controls.map((c) => {
        const v = values[c.key];
        // la cantidad de cajones solo cuenta cuando el módulo es de cajones
        if (c.key === "drawers" && values.kind !== undefined && values.kind !== "cajones") return null;
        if (c.type === "count") return <Stepper key={c.key} label={c.label} value={v as number} min={c.min} max={c.max} onChange={(n) => onChange(c.key, n)} />;
        if (c.type === "choice")
          return (
            <div key={c.key} className="space-y-2">
              <p className="text-sm">{c.label}</p>
              <Segmented value={v as string} options={c.options} onChange={(id) => onChange(c.key, id)} size={c.options.length > 3 ? "sm" : "md"} />
            </div>
          );
        return null;
      })}
      {changed && (
        <button type="button" className="text-xs text-ink-2 underline underline-offset-2" onClick={onReset}>
          Igual que el resto
        </button>
      )}
    </section>
  );
}
