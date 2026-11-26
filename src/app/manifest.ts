import type { MetadataRoute } from "next";

import { site } from "@/lib/site";

export const dynamic = "force-static";

/** permite instalar el sitio como aplicación; en iPhone es lo que habilita las notificaciones */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${site.name} · ${site.tagline}`,
    short_name: site.name,
    description: site.description,
    lang: "es-AR",
    start_url: "/",
    display: "standalone",
    // el beige de la web: la barra del navegador no queda blanca
    background_color: "#ece4d8",
    theme_color: "#ece4d8",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
