"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { OPEN_PREFERENCES_EVENT, readConsent, writeConsent, type ConsentChoice } from "@/lib/consent";

import { Sheet } from "./Sheet";

/** rutas que se muestran dentro de la página de otro (o para capturas): no llevan aviso */
const SILENT = ["/embed", "/render"];
/** rutas con una barra fija abajo: el aviso va arriba para no taparla */
const TOP = ["/demo"];

/**
 * Aviso de cookies: una barra finita, sin tapar la página ni frenar la
 * navegación. Aceptar y rechazar tienen el mismo tamaño y están a la par; lo
 * opcional arranca apagado. Personalizar está en la barra en la computadora y,
 * siempre, en "Preferencias de cookies" del pie.
 */
export function CookieConsent() {
  const pathname = usePathname() ?? "/";
  // null: todavía no se sabe (primer dibujo); así no parpadea para quien ya eligió
  const [pending, setPending] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState(false);
  const [choice, setChoice] = useState<ConsentChoice>({ analytics: false, marketing: false });

  useEffect(() => {
    const current = readConsent();
    setPending(current === null);
    if (current) setChoice({ analytics: current.analytics, marketing: current.marketing });
    const open = () => {
      const c = readConsent();
      if (c) setChoice({ analytics: c.analytics, marketing: c.marketing });
      setPrefs(true);
    };
    window.addEventListener(OPEN_PREFERENCES_EVENT, open);
    return () => window.removeEventListener(OPEN_PREFERENCES_EVENT, open);
  }, []);

  const save = (next: ConsentChoice) => {
    const consent = writeConsent(next);
    setChoice(next);
    setPending(false);
    setPrefs(false);
    // constancia de la elección: sin datos de la persona, solo el registro
    void api("/api/consent", { body: { id: consent.id, version: consent.version, analytics: consent.analytics, marketing: consent.marketing }, keepalive: true }).catch(() => {});
  };

  // dentro de la ventana del configurador ya está el aviso de la página de atrás
  const [framed, setFramed] = useState(false);
  useEffect(() => setFramed(window.self !== window.top), []);
  if (framed || SILENT.some((p) => pathname.startsWith(p))) return null;
  const top = TOP.some((p) => pathname.startsWith(p));

  return (
    <>
      {pending && !prefs && (
        // una barra finita de lado a lado: no tapa la página ni frena la navegación
        <section
          aria-label="Aviso de cookies"
          className={`toast fixed inset-x-0 z-[45] border-line bg-solid shadow-[0_-6px_24px_rgb(20_33_61/0.08)] ${
            top ? "top-0 border-b" : "bottom-0 border-t pb-[env(safe-area-inset-bottom)]"
          }`}
        >
          <div className="mx-auto flex max-w-[90rem] flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
            <p className="flex-1 text-[0.8rem] leading-snug text-ink-2 sm:text-sm">
              <span className="font-semibold text-ink">Cookies.</span> Este sitio guarda en tu dispositivo lo necesario para funcionar y, si aceptás, mide de forma
              anónima qué botones de contacto se usan.{" "}
              <Link href="/cookies/" className="whitespace-nowrap underline underline-offset-2 hover:text-ink">
                Más información
              </Link>
            </p>
            <div className="flex shrink-0 gap-2">
              {/* en el teléfono, solo las dos respuestas: "Preferencias de cookies" está en el pie */}
              <button type="button" className="btn btn-ghost btn-sm hidden border-transparent sm:inline-flex" onClick={() => setPrefs(true)}>
                Personalizar
              </button>
              <button type="button" className="btn btn-ghost btn-sm flex-1 sm:flex-none" onClick={() => save({ analytics: false, marketing: false })}>
                Rechazar
              </button>
              <button type="button" className="btn btn-primary btn-sm flex-1 sm:flex-none" onClick={() => save({ analytics: true, marketing: true })}>
                Aceptar
              </button>
            </div>
          </div>
        </section>
      )}

      {prefs && (
        <Sheet title="Preferencias de cookies" onClose={() => setPrefs(false)}>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Elegí qué puede guardar este sitio en tu dispositivo. Podés cambiarlo cuando quieras desde el pie de cualquier página.
          </p>
          <ul className="mt-5 divide-y divide-line border-y border-line">
            <Row
              title="Necesarias"
              body="Mantienen tu sesión iniciada, guardan tus diseños en este dispositivo y recuerdan esta elección. Sin esto el sitio no funciona."
              checked
              locked
            />
            <Row
              title="Medición"
              body="Cuenta de forma anónima cuántas veces se toca cada botón de contacto, para saber qué parte del sitio sirve. No te identifica ni sigue tu navegación."
              checked={choice.analytics}
              onChange={(analytics) => setChoice((c) => ({ ...c, analytics }))}
            />
            <Row
              title="Publicidad"
              body="Hoy este sitio no usa cookies publicitarias. Guardamos tu elección para respetarla si en el futuro se suman."
              checked={choice.marketing}
              onChange={(marketing) => setChoice((c) => ({ ...c, marketing }))}
            />
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => save(choice)}>
              Guardar preferencias
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => save({ analytics: false, marketing: false })}>
              Rechazar opcionales
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Row({ title, body, checked, locked, onChange }: { title: string; body: string; checked: boolean; locked?: boolean; onChange?: (v: boolean) => void }) {
  return (
    <li>
      <label className={`flex items-start justify-between gap-5 py-4 ${locked ? "" : "cursor-pointer"}`}>
        <span>
          <span className="block text-sm font-semibold">{title}</span>
          <span className="mt-1 block text-sm leading-relaxed text-ink-2">{body}</span>
        </span>
        <span className="relative mt-0.5 inline-flex shrink-0">
          <input type="checkbox" className="peer sr-only" checked={checked} disabled={locked} onChange={(e) => onChange?.(e.target.checked)} />
          <span className={`h-6 w-11 rounded-full bg-line transition-colors duration-300 peer-checked:bg-ink peer-focus-visible:ring-2 peer-focus-visible:ring-accent/50 ${locked ? "opacity-50" : ""}`} />
          <span className="toggle-knob absolute left-0.5 top-0.5 size-5 rounded-full bg-solid shadow-sm peer-checked:translate-x-5" />
        </span>
      </label>
    </li>
  );
}
