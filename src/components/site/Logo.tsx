import { site } from "@/lib/site";

/**
 * La marca Umbral_exp, igual que en el configurador de semirremolques: tres
 * barras inclinadas, el nombre en Inter 800 y la firma en gris. En pantallas
 * chicas (o con `compact`) va sin la firma, para no empujar el menú.
 */
export function Logo({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-navy ${className}`}>
      <svg viewBox="0 0 64 40" width="30" height="19" aria-hidden>
        <g fill="currentColor">
          <path d="M14 2h9L11 38H2z" />
          <path d="M33 2h9L30 38h-9z" />
          <path d="M52 2h9L49 38h-9z" opacity=".55" />
        </g>
      </svg>
      <span className="flex items-baseline gap-2.5">
        <span className="font-sans text-base font-extrabold tracking-[-0.01em]">{site.name}</span>
        {!compact && <span className="font-sans text-[13px] font-normal text-[#6e6a62] max-sm:hidden">By {site.maker}</span>}
      </span>
    </span>
  );
}
