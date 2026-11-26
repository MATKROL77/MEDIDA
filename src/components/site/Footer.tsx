"use client";

import Link from "next/link";

import { openCookiePreferences } from "@/lib/consent";
import { FAMILIES } from "@/lib/families";
import { SERVICES } from "@/lib/services";
import { formatWhatsapp, site } from "@/lib/site";

import { ContactLink } from "./ContactLink";
import { Logo } from "./Logo";
import { useSite } from "./SiteProvider";

/** cada enlace del pie con un área de toque de 40 px de alto, aunque el texto sea chico */
const LINK = "inline-flex min-h-10 items-center hover:text-ink";

export function Footer() {
  const { contact } = useSite();
  const demos = FAMILIES.filter((f) => f.status === "demo");
  return (
    <footer className="border-t border-line bg-paper">
      <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" aria-label={`${site.name}, inicio`} className="-ml-1 inline-flex min-h-10 items-center rounded-md px-1">
            <Logo />
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-2">{site.tagline}. Tus clientes configuran el producto y te llega la consulta completa.</p>
        </div>

        <nav aria-label="Producto" className="text-sm">
          <h2 className="font-semibold">Producto</h2>
          <ul className="mt-2 text-ink-2">
            <li>
              <Link href="/configuradores/" className={LINK}>
                Configuradores
              </Link>
            </li>
            {demos.map((f) => (
              <li key={f.id}>
                <Link href={f.href!} className={LINK}>
                  Demo de {f.name.toLowerCase()}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/mis-disenos/" className={LINK}>
                Mis diseños
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Para empresas" className="text-sm">
          <h2 className="font-semibold">Para empresas</h2>
          <ul className="mt-2 text-ink-2">
            {SERVICES.map((s) => (
              <li key={s.slug}>
                <Link href={`/servicios/${s.slug}/`} className={LINK}>
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="text-sm">
          <h2 className="font-semibold">Contacto</h2>
          <ul className="mt-2 text-ink-2">
            <li>
              <ContactLink channel="whatsapp" interest="general" placement="footer" className={`${LINK} whitespace-nowrap`}>
                WhatsApp {formatWhatsapp(contact.whatsapp)}
              </ContactLink>
            </li>
            <li>
              {/* la dirección cruda se partía en dos renglones; el enlace sigue siendo mailto */}
              <ContactLink channel="email" interest="general" placement="footer" className={`${LINK} whitespace-nowrap`}>
                Escribime por email
              </ContactLink>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="wrap flex flex-col gap-3 py-6 text-xs text-ink-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            {site.name} · hecho por {site.maker} en {site.makerCity.split(",")[0]}
          </p>
          <ul className="-my-2 flex flex-wrap gap-x-5">
            <li>
              <Link href="/privacidad/" className={LINK}>
                Privacidad
              </Link>
            </li>
            <li>
              <Link href="/cookies/" className={LINK}>
                Cookies
              </Link>
            </li>
            <li>
              <Link href="/terminos/" className={LINK}>
                Términos
              </Link>
            </li>
            <li>
              <button type="button" onClick={openCookiePreferences} className={`${LINK} text-left`}>
                Preferencias de cookies
              </button>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
