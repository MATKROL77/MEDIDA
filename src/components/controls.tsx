"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { shrinkZoom } from "@/lib/framing";

import { catalog } from "@/lib/catalog";

export function Section({ title, hint, children, phoneTitle = true }: { title: string; hint?: ReactNode; children: ReactNode; phoneTitle?: boolean }) {
  return (
    <section className="space-y-3">
      <div className={`flex items-baseline justify-between gap-3 ${phoneTitle ? "" : "max-lg:hidden"}`}>
        <h2 className="eyebrow">{title}</h2>
        {hint && <span className="text-right text-xs text-ink-2">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, size = "md" }: {
  value: T;
  options: { id: T; label: ReactNode; disabled?: boolean; title?: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className={`segment ${size === "sm" ? "segment-sm" : ""}`}>
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          aria-pressed={o.id === value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange, disabled, hint }: {
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className={`flex items-center justify-between gap-4 text-sm ${disabled ? "opacity-45" : "cursor-pointer"}`}>
      <span>
        {label}
        {hint && <span className="block text-xs text-ink-2">{hint}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-6 w-11 rounded-full bg-line transition-colors duration-300 peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40" />
        <span className="toggle-knob absolute left-0.5 top-0.5 size-5 rounded-full bg-solid shadow-sm peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

/** medida con barra y campo numérico, en centímetros */
export function Dimension({ label, value, min, max, onChange, disabled, unit = "cm", hint }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (mm: number) => void;
  disabled?: boolean;
  unit?: string;
  /** una línea chica debajo del nombre (el mínimo y el máximo) */
  hint?: string;
}) {
  const cm = Math.round(value / 10);
  const [draft, setDraft] = useState(String(cm));
  // cuando lo escrito se pasa del rango y se corrige, se dice por qué cambió
  const [note, setNote] = useState<string | null>(null);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(String(cm));
  }, [cm]);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(id);
  }, [note]);

  // el número se aplica al confirmar: mientras se tipea "2" no tiene que
  // saltar al mínimo
  const commit = () => {
    editing.current = false;
    const n = Number(draft);
    if (!Number.isFinite(n) || n <= 0) {
      setDraft(String(cm));
      return;
    }
    const mm = Math.min(max, Math.max(min, n * 10));
    if (mm !== n * 10) {
      setNote(mm === max ? `Máx. ${fmtCm(max)} cm` : `Mín. ${fmtCm(min)} cm`);
      setDraft(String(Math.round(mm / 10)));
    } else setNote(null);
    onChange(mm);
  };
  const id = `dim-${label.replace(/\s/g, "-")}`;
  const pct = ((value - min) / Math.max(1, max - min)) * 100;

  return (
    <div className={`space-y-2 ${disabled ? "pointer-events-none opacity-45" : ""}`}>
      <div className="flex items-center justify-between text-sm">
        {hint ? (
          <span>
            <label htmlFor={id} className="block text-base">
              {label}
            </label>
            <span className="text-xs text-ink-2">{hint}</span>
          </span>
        ) : (
          <label htmlFor={id}>{label}</label>
        )}
        <span className="flex items-center gap-1.5">
          <input
            id={id}
            inputMode="numeric"
            value={draft}
            onFocus={() => (editing.current = true)}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            className="w-[4.2rem] rounded-lg border border-line bg-paper px-2 py-1 text-right tabular-nums transition-colors focus:border-accent focus:outline-none"
          />
          <span className="w-6 text-ink-2">{unit}</span>
        </span>
      </div>
      {/* justo debajo del campo: si lo escrito se pasó del rango, por qué quedó otro número */}
      <p role="status" aria-live="polite" className={`-mt-1 text-right text-xs font-medium text-accent-strong ${note ? "fade-in" : "sr-only"}`}>
        {note ?? ""}
      </p>
      <input
        type="range"
        aria-label={`${label} en centímetros`}
        min={min / 10}
        max={max / 10}
        value={cm}
        onChange={(e) => {
          setNote(null);
          onChange(Number(e.target.value) * 10);
        }}
        className="range"
        style={{ "--pct": `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}

/** 400 → "400"; 22,5 → "22,5": el límite como se escribe en el campo */
const fmtCm = (mm: number) => (Math.round(mm) % 10 === 0 ? String(Math.round(mm / 10)) : (mm / 10).toLocaleString("es-AR"));

export function Stepper({ label, value, min, max, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const btn =
    "grid size-8 place-items-center rounded-full border border-line text-lg leading-none transition-colors hover:border-ink-2 active:scale-95 disabled:opacity-30";
  return (
    <div className="flex items-center justify-between text-sm">
      <span>{label}</span>
      <span className="flex items-center gap-3">
        <button type="button" className={btn} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Menos ${label.toLowerCase()}`}>
          −
        </button>
        <span key={value} className="pop w-4 text-center tabular-nums">
          {value}
        </span>
        <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`Más ${label.toLowerCase()}`}>
          +
        </button>
      </span>
    </div>
  );
}

export function Swatches({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) {
  const current = catalog.materials.find((m) => m.id === value);
  return (
    <div className="space-y-2.5">
      <p className="text-sm">
        {label}: <span className="text-ink-2">{current?.name}</span>
      </p>
      <div className="flex flex-wrap gap-2.5">
        {catalog.materials.map((m) => (
          <button
            key={m.id}
            type="button"
            title={m.name}
            aria-label={m.name}
            aria-pressed={m.id === value}
            onClick={() => onChange(m.id)}
            className={`swatch size-10 rounded-full border-2 ${m.id === value ? "border-ink" : "border-surface ring-1 ring-line"}`}
            style={{
              background: m.grain
                ? `repeating-linear-gradient(100deg, ${m.color} 0 5px, color-mix(in srgb, ${m.color} 86%, black) 5px 6px, ${m.color} 6px 11px)`
                : m.color,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** tarjeta de opción con dibujito: forma, estilo de frente, layout */
export function OptionCard({ active, disabled, title, onClick, children, label }: {
  active: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: ReactNode;
  label: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={`option-card flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 py-2.5 text-[11px] leading-tight disabled:opacity-30 ${
        active ? "border-accent bg-accent-soft text-accent-strong" : "border-line text-ink-2 hover:border-ink-2"
      }`}
    >
      {children}
      <span className="text-center">{label}</span>
    </button>
  );
}

/** número que llega al valor nuevo deslizándose, en vez de saltar */
export function useAnimatedNumber(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const current = useRef(value);
  useEffect(() => {
    from.current = current.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 520);
      // sale rápido y frena al llegar
      const eased = 1 - Math.pow(1 - t, 4);
      current.current = from.current + (value - from.current) * eased;
      setShown(current.current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

/**
 * Un botón de la barra del visor: el dibujo y, debajo, qué hace en una
 * palabra o dos. Los que se prenden y se apagan (abrir, luces) llevan
 * `pressed`; los que hacen algo una vez (una vista), no.
 */
export function Tool({ icon, label, onClick, pressed, title, className = "", ...rest }: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  title?: string;
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "title" | "className">) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      title={title ?? label}
      className={`tool h-auto min-w-[2.85rem] shrink-0 flex-col justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[0.62rem] leading-none sm:min-w-[3.3rem] sm:px-2 sm:text-[0.68rem] ${className}`}
      {...rest}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export type ViewTool<V extends string> = { id: V; label: string; Icon: (p: { className?: string }) => ReactNode };

/**
 * La barra del visor, igual en todos los configuradores: primero las vistas
 * (cada una con su nombre debajo) y después lo que se prende y se apaga. En
 * el teléfono las vistas van juntas en un botón "Vistas" que las despliega
 * arriba de la barra: así la barra entra entera en una pantalla de 375 px.
 */
export function ViewerToolbar<V extends string>({ views, onView, children }: { views: ViewTool<V>[]; onView: (id: V) => void; children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const [last, setLast] = useState<V | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // tocar afuera o apretar Escape cierra el menú de vistas
  useEffect(() => {
    if (!menu) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const go = (id: V) => {
    setLast(id);
    setMenu(false);
    onView(id);
  };
  const Current = (views.find((v) => v.id === last) ?? views[0]).Icon;
  return (
    <div ref={box} className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-col items-center gap-2 px-3">
      {menu && (
        <div id="vistas" role="group" aria-label="Vistas" className="toolbar pointer-events-auto fade-in max-w-full overflow-x-auto rounded-2xl [scrollbar-width:none] sm:hidden">
          {views.map(({ id, label, Icon }) => (
            <Tool key={id} icon={<Icon />} label={label} title={`Vista ${label.toLowerCase()}`} onClick={() => go(id)} />
          ))}
        </div>
      )}
      <div className="toolbar pointer-events-auto max-w-full overflow-x-auto rounded-2xl [scrollbar-width:none]">
        {views.map(({ id, label, Icon }) => (
          <Tool key={id} icon={<Icon />} label={label} title={`Vista ${label.toLowerCase()}`} onClick={() => go(id)} className="max-sm:hidden" />
        ))}
        <Tool icon={<Current />} label="Vistas" title="Elegir desde dónde mirar" aria-expanded={menu} aria-controls="vistas" pressed={menu} onClick={() => setMenu((m) => !m)} className="sm:hidden" />
        <span className="tool-sep shrink-0" />
        {children}
      </div>
    </div>
  );
}

/**
 * En el teléfono, el 3D ocupa la parte de arriba y los controles van abajo:
 * este botón lo agranda hasta casi toda la pantalla, para mirar el mueble, y
 * lo vuelve a achicar. En la computadora no hace falta.
 */
export function ExpandToggle({ big, onToggle }: { big: boolean; onToggle: () => void }) {
  return (
    <Tool
      onClick={onToggle}
      pressed={big}
      label={big ? "Achicar" : "Agrandar"}
      title={big ? "Achicar el 3D" : "Agrandar el 3D"}
      aria-label={big ? "Achicar el 3D" : "Agrandar el 3D"}
      className="lg:hidden"
      icon={
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {big ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
        </svg>
      }
    />
  );
}

/** la pantalla es la de un teléfono parado (para acercar la cámara y agrandar el 3D) */
export function usePortraitPhone(): boolean {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 1023px) and (orientation: portrait)");
    const update = () => setPortrait(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return portrait;
}

/** "Ajustar altura", "Ajustar largo": el nombre de una medida como la que se ajusta */
function adjustLabel(label: string): string {
  const named: Record<string, string> = { Alto: "altura" };
  return `Ajustar ${named[label] ?? label.charAt(0).toLowerCase() + label.slice(1)}`;
}

/**
 * Las medidas en el teléfono: una tarjeta por medida (Largo, Alto,
 * Profundidad) con su valor; la que se toca queda marcada y abajo aparece su
 * regla, con el mínimo y el máximo. Ocupa la mitad que tres reglas juntas.
 */
export function DimensionCards({ items, onChange }: { items: { key: string; label: string; value: number; min: number; max: number }[]; onChange: (key: string, mm: number) => void }) {
  const [active, setActive] = useState<string | null>(null);
  const current = items.find((i) => i.key === active) ?? items[0];
  if (!current) return null;
  return (
    <div className="space-y-3">
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 3)}, minmax(0, 1fr))` }}>
        {items.map((i) => (
          <button key={i.key} type="button" aria-pressed={i.key === current.key} onClick={() => setActive(i.key)} className="dim-card">
            <span className="block truncate text-xs text-ink-2">{i.label}</span>
            <span className="block font-display text-xl leading-tight tabular-nums">{Math.round(i.value / 10)} cm</span>
          </button>
        ))}
      </div>
      <div className="rounded-2xl bg-paper p-4">
        <Dimension key={current.key} label={adjustLabel(current.label)} hint={`Mín: ${current.min / 10} cm · Máx: ${current.max / 10} cm`} value={current.value} min={current.min} max={current.max} onChange={(mm) => onChange(current.key, mm)} />
      </div>
    </div>
  );
}

/**
 * En el teléfono parado, el 3D arranca grande y se achica de a poco siguiendo
 * el dedo. Mientras se achica, el panel sube entero pegado a su borde (lo que
 * el 3D pierde lo ocupa `spacer`); recién con el 3D chico se desplaza lo de
 * adentro del panel. El lienzo no cambia de tamaño (rehacerlo en cada cuadro
 * traba el teléfono): queda del alto grande, recortado al centro, y la cámara
 * se aleja en la misma medida con `zoom`, así el mueble se ve entero todo el
 * tiempo. `follow` (las solapas del placard) se pega al borde del 3D.
 */
export function useScrollShrink(
  enabled: boolean,
  section: RefObject<HTMLElement | null>,
  spacer: RefObject<HTMLElement | null>,
  canvas: RefObject<HTMLElement | null>,
  follow?: RefObject<HTMLElement | null>,
) {
  const [expanded, setExpanded] = useState(true);
  const [atTop, setAtTop] = useState(true);
  const sizes = useRef({ big: 0, small: 0, width: 0, vh: 0 });
  const zoom = useRef(1);
  // la parte del alto del lienzo que se ve ahora (el visor achicado muestra la franja del medio)
  const visible = useRef(1);
  useEffect(() => {
    // lo que viene después del espacio (el panel) tiene alto mínimo para que siempre se pueda achicar
    const els = () => [section.current, spacer.current, canvas.current, follow?.current, spacer.current?.nextElementSibling as HTMLElement | null | undefined];
    if (!enabled) {
      for (const el of els()) el?.removeAttribute("style");
      zoom.current = 1;
      visible.current = 1;
      return;
    }
    // la barra de direcciones que se esconde al deslizar cambia el alto: solo se recalcula al girar
    // o si el alto cambió de verdad, para que el 3D no salte mientras el dedo se mueve
    const measure = () => {
      const c = sizes.current;
      if (c.width === window.innerWidth && Math.abs(c.vh - window.innerHeight) < window.innerHeight * 0.2) return;
      sizes.current = { ...shrinkSizes(), width: window.innerWidth, vh: window.innerHeight };
    };
    let frame = 0;
    let lastExpanded = true;
    let lastTop = true;
    const apply = () => {
      frame = 0;
      measure();
      const { big, small, vh } = sizes.current;
      const y = Math.max(0, window.scrollY);
      const h = Math.max(small, Math.min(big, big - y));
      const [s, sp, cv, f, panel] = els();
      if (s) s.style.height = `${h}px`;
      if (sp) sp.style.height = `${big - h}px`;
      if (panel) panel.style.minHeight = `${vh - small}px`;
      if (cv) {
        // achicado, la barra de herramientas tapa más parte del visor: el mueble se aleja
        // un poco más y sube, para que la base no quede detrás de la barra
        const t = big > small ? (big - h) / (big - small) : 0;
        cv.style.height = `${big}px`;
        cv.style.top = `${(h - big) / 2 - 16 * t}px`;
        cv.style.bottom = "auto";
        zoom.current = shrinkZoom(cv.clientWidth || window.innerWidth, big, h) * (1 - 0.08 * t);
        visible.current = big > 0 ? h / big : 1;
      }
      if (f) f.style.top = `${h}px`;
      const ex = h > small + 1;
      if (ex !== lastExpanded) setExpanded((lastExpanded = ex));
      const top = y <= 2;
      if (top !== lastTop) setAtTop((lastTop = top));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [enabled, section, spacer, canvas, follow]);
  const expand = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const collapse = () => {
    const { big, small } = sizes.current;
    window.scrollTo({ top: big - small, behavior: "smooth" });
  };
  return { expanded, atTop, expand, collapse, zoom, visible };
}

/** el alto del 3D agrandado y chico, en píxeles de la pantalla de ahora */
function shrinkSizes() {
  const vh = window.innerHeight;
  const big = Math.round(vh * 0.78);
  return { big, small: Math.min(big, Math.round(Math.max(vh * 0.46, 300))) };
}

/**
 * La seña de que hay más abajo: un puntito que sube por la derecha, como un
 * dedo deslizando. Deslizar hacia arriba (o tocarla) achica el 3D y sube las
 * opciones del mueble: eso dice el cartel.
 */
export function SwipeHint({ show }: { show: boolean }) {
  return (
    <button
      type="button"
      aria-label="Ver las opciones: achica el 3D y sube el panel"
      title="Deslizá hacia arriba para ver las opciones"
      onClick={() => window.scrollBy({ top: Math.round(window.innerHeight * 0.4), behavior: "smooth" })}
      className={`swipe-hint glass lg:hidden ${show ? "" : "pointer-events-none opacity-0"}`}
    >
      <span className="swipe-track" aria-hidden="true">
        <span className="swipe-dot" />
      </span>
      <span className="swipe-label">Opciones</span>
    </button>
  );
}

/**
 * Lo que se ve mientras el 3D baja sus texturas y su luz: el fondo del
 * estudio y un aviso chico. El mueble aparece recién cuando está completo,
 * y ahí arranca su armado de entrada.
 */
export function LoadingVeil({ show }: { show: boolean }) {
  return (
    <div
      aria-hidden={!show}
      className={`pointer-events-none absolute inset-0 grid place-items-center bg-[#f0efed] transition-opacity duration-500 ${show ? "opacity-100" : "opacity-0"}`}
    >
      {/* la ruedita se saca apenas el 3D está: una animación que sigue girando escondida cuesta cuadros */}
      {show && (
        <div role="status" className="flex flex-col items-center gap-3 text-sm text-ink-2">
          <span className="size-8 animate-spin rounded-full border-2 border-navy/15 border-t-navy motion-reduce:animate-none" aria-hidden />
          <span>Preparando el 3D…</span>
        </div>
      )}
    </div>
  );
}
