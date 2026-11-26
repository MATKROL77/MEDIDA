/**
 * El producto que se le vende a los talleres. Toma el nombre y la firma de la
 * marca del sitio (src/lib/site.ts): cambiarlos allá los cambia en todo el sitio.
 */
import { defaultContact, site } from "./site.ts";

export const product = {
  name: site.name,
  pitch:
    "Tus clientes arman su placard en 3D, ven el precio al instante y a vos te llega el pedido con el despiece listo para cortar.",
  maker: site.maker,
  makerCity: site.makerCity,
  /** wa.me del que vende el producto, no del taller de la demo */
  whatsapp: defaultContact.whatsapp,
  email: defaultContact.email,
  /** marca de agua, solo si una compilación la activa (catalog.brand.demo): va en el 3D, en la vista del taller y en el PDF */
  watermark: site.name,
  watermarkNote: `${site.name} · ${defaultContact.email}`,
} as const;

export function productWhatsapp(message: string) {
  return `https://wa.me/${product.whatsapp}?text=${encodeURIComponent(message)}`;
}
