import { Mail, MapPin } from "lucide-react";
import Logo from "@/components/ui/Logo";
import { navLinks, site, whatsappUrl } from "@/config/site";
import { WhatsAppIcon } from "@/components/ui/WhatsAppLink";
import { withBase } from "@/config/paths";

const socialLabels: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
};

function InstagramIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5.2" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Footer() {
  const socials = Object.entries(site.social).filter(([, url]) => url);
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-white/10 bg-[#06080c]">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.3fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
            {site.tagline}. Publicidad digital y generación de prospectos para pintores, contratistas y empresas de pintura.
          </p>
          {socials.length > 0 && (
            <ul className="mt-6 flex flex-wrap gap-2">
              {socials.map(([k, url]) => (
                <li key={k}>
                  <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${socialLabels[k] ?? k} (se abre en otra pestaña)`} className="inline-flex min-h-11 items-center rounded-full border border-white/12 px-4 text-sm text-white/80 transition-colors hover:border-glow hover:text-white">
                    {k === "instagram" ? (
                      <span className="inline-flex items-center gap-2">
                        <InstagramIcon className="size-4 text-glow" /> @{url.replace(/\/+$/, "").split("/").pop()}
                      </span>
                    ) : (
                      socialLabels[k] ?? k
                    )}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label="Pie de página">
          <p className="font-mono text-xs uppercase tracking-wider text-white/40">Navegación</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            {navLinks.map((l) => (
              <li key={l.href}>
                <a href={withBase(`/${l.href}`)} className="text-white/70 hover:text-white">{l.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-white/40">Contacto</p>
          <ul className="mt-4 space-y-3 text-sm text-white/70">
            <li>
              <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" data-wa="footer" className="flex items-center gap-2.5 hover:text-white">
                <WhatsAppIcon className="size-4 text-[#25D366]" /> WhatsApp
                {site.contact.whatsapp && <span className="text-white/40">+{site.contact.whatsapp}</span>}
              </a>
            </li>
            <li>
              <a href={`mailto:${site.contact.email}`} className="flex items-center gap-2.5 hover:text-white">
                <Mail className="size-4 text-glow" aria-hidden /> {site.contact.email}
              </a>
            </li>
            <li className="flex items-center gap-2.5">
              <MapPin className="size-4 text-glow" aria-hidden /> {site.contact.city} · Atención remota
            </li>
            <li className="text-white/40">{site.contact.hours}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/8">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-6 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© {year} {site.name}. Todos los derechos reservados.</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            <li><a href={withBase("/aviso-de-privacidad/")} className="hover:text-white">Aviso de privacidad</a></li>
            <li><a href={withBase("/terminos/")} className="hover:text-white">Términos y condiciones</a></li>
            <li><a href="#" data-open-consent className="hover:text-white">Preferencias de cookies</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
