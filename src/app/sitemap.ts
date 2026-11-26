import type { MetadataRoute } from "next";

import { FAMILIES } from "@/lib/families";
import { SERVICES } from "@/lib/services";
import { site } from "@/lib/site";

export const dynamic = "force-static";

/** las páginas públicas y todos los configuradores que se pueden probar (no las de cuenta, panel ni administración) */
export default function sitemap(): MetadataRoute.Sitemap {
  const demos = FAMILIES.filter((f) => f.status === "demo" && f.href).map((f) => f.href!);
  const pages: [string, number][] = [
    ["/", 1],
    ["/configuradores/", 0.9],
    ...demos.map((path): [string, number] => [path, 0.9]),
    ["/demo/taller/", 0.7],
    ["/servicios/", 0.8],
    ...SERVICES.map((s): [string, number] => [`/servicios/${s.slug}/`, 0.7]),
    ["/privacidad/", 0.3],
    ["/cookies/", 0.3],
    ["/terminos/", 0.3],
  ];
  return pages.map(([path, priority]) => ({ url: `${site.url}${path}`, changeFrequency: "monthly", priority }));
}
