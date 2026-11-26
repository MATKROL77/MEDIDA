import Link from "next/link";

/**
 * Cierra la grilla de configuradores: para quien fabrica algo que no está en
 * la lista. No promete un configurador hecho: lleva al contacto para hablarlo.
 */
export function OtherProductCard({ href = "#contacto" }: { href?: string }) {
  return (
    <Link
      href={href}
      className="group flex h-full flex-col justify-between gap-8 overflow-hidden rounded-[var(--radius-tile)] bg-ink p-6 text-on-dark transition-shadow duration-500 hover:shadow-[0_20px_60px_rgb(17_18_20/0.18)] sm:p-7"
    >
      <svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="text-white/60" aria-hidden>
        {/* una caja en perspectiva: un producto cualquiera, todavía sin forma */}
        <path d="M32 6 56 18v28L32 58 8 46V18z" />
        <path d="M8 18l24 12 24-12M32 30v28" />
      </svg>
      <div>
        <p className="text-sm font-medium text-white/60">¿Fabricás otra cosa?</p>
        <h3 className="mt-2 font-display text-2xl font-bold tracking-tight">Tu producto, en 3D.</h3>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-white/70">Contame qué vendés a medida y vemos cómo armar su configurador.</p>
        <span className="link-arrow mt-5 !text-on-dark">Hablemos</span>
      </div>
    </Link>
  );
}
