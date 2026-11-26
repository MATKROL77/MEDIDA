"use client";

/**
 * Lo que se ve mientras el 3D se prepara: la foto del producto, a pantalla
 * completa del visor, y un aviso chico. Cuando el 3D está listo (el objeto
 * final con sus materiales, sus sombras y sus shaders compilados) la foto se
 * desvanece en `fadeMs` (300 ms) mientras el lienzo aparece debajo; terminado
 * el fundido se desmonta, así no queda una imagen grande escondida ni una
 * animación girando que cueste cuadros.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

export function ReadyPlaceholder({
  show,
  src,
  alt = "",
  fadeMs = 300,
  background = "transparent",
  className,
  imageStyle,
  children,
}: {
  show: boolean;
  /** la foto del producto */
  src?: string;
  alt?: string;
  fadeMs?: number;
  background?: string;
  className?: string;
  imageStyle?: CSSProperties;
  /** encima de la foto (el aviso de que se está preparando) */
  children?: ReactNode;
}) {
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) {
      setMounted(true);
      return;
    }
    const t = setTimeout(() => setMounted(false), fadeMs + 50);
    return () => clearTimeout(t);
  }, [show, fadeMs]);
  if (!mounted) return null;
  return (
    <div
      aria-hidden={!show}
      className={className}
      style={{ position: "absolute", inset: 0, pointerEvents: "none", background, opacity: show ? 1 : 0, transition: `opacity ${fadeMs}ms ease-out` }}
    >
      {src && <img src={src} alt={alt} decoding="async" fetchPriority="high" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...imageStyle }} />}
      {show && children}
    </div>
  );
}
