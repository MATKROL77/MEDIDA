/**
 * Bajar o compartir el video terminado.
 *
 * navigator.share pide un gesto reciente del usuario: llamá a shareVideo
 * desde el click de un botón "Compartir" que aparece cuando el video ya está
 * listo, no al final de la grabación (para entonces el gesto ya venció y el
 * navegador lo rechaza; eso vuelve como "unsupported").
 */

export type ShareResult = "shared" | "cancelled" | "unsupported";

/** baja el archivo con un link temporal */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari y algunos Android leen el blob después del click: lo soltamos más tarde
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Abre la hoja de compartir del sistema (WhatsApp, Instagram, etc.) con el
 * video. "unsupported" si el navegador no comparte archivos: ahí conviene
 * ofrecer downloadBlob.
 */
export async function shareVideo(blob: Blob, filename: string, text?: string): Promise<ShareResult> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
    return "unsupported";
  }
  const file = new File([blob], filename, { type: blob.type || "video/mp4", lastModified: Date.now() });
  const candidates: ShareData[] = text ? [{ files: [file], text }, { files: [file] }] : [{ files: [file] }];
  // algunos navegadores no aceptan texto junto con archivos: probamos sin texto
  const data = candidates.find((d) => {
    try {
      return navigator.canShare(d);
    } catch {
      return false;
    }
  });
  if (!data) return "unsupported";
  try {
    await navigator.share(data);
    return "shared";
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    return "unsupported";
  }
}
