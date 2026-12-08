"use client";

import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import { getConsent, ids, setConsent } from "@/lib/tracking";
import { withBase } from "@/config/paths";

/**
 * Banner de cookies. Solo aparece si hay alguna herramienta de analítica
 * o publicidad configurada. Rechazar es tan fácil como aceptar.
 * Cualquier enlace con data-open-consent lo vuelve a abrir.
 */
export default function ConsentBanner() {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const enabled = !!(ids.gtm || ids.ga4 || ids.pixel);

  useEffect(() => {
    if (!enabled || window.location.pathname.includes("/admin")) return;
    const c = getConsent();
    if (!c) setOpen(true);
    else {
      setAnalytics(c.analytics);
      setMarketing(c.marketing);
    }
    const reopen = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-open-consent]")) {
        e.preventDefault();
        setCustom(true);
        setOpen(true);
      }
    };
    document.addEventListener("click", reopen);
    return () => document.removeEventListener("click", reopen);
  }, [enabled]);

  if (!enabled || !open) return null;

  const save = (a: boolean, m: boolean) => {
    setConsent({ analytics: a, marketing: m });
    setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Preferencias de cookies"
      className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#0d1017]/95 p-5 text-sm shadow-2xl backdrop-blur-xl sm:bottom-5"
    >
      <div className="flex items-start gap-3">
        <Cookie className="mt-0.5 size-5 shrink-0 text-glow" aria-hidden />
        <div className="space-y-3">
          <p className="text-white/80">
            Usamos cookies de medición y publicidad (Google y Meta) solo si nos das permiso. Nos ayudan a saber qué
            anuncios funcionan. Consulta el{" "}
            <a href={withBase("/aviso-de-privacidad/")} className="text-glow underline underline-offset-2">
              aviso de privacidad
            </a>
            .
          </p>
          {custom && (
            <div className="space-y-2 rounded-xl border border-white/10 p-3">
              <label className="flex items-center justify-between gap-3">
                <span>Analítica (Google Analytics)</span>
                <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="size-4 accent-electric" />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>Publicidad (Meta Pixel, Google Ads)</span>
                <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="size-4 accent-electric" />
              </label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button onClick={() => save(true, true)} className="rounded-full bg-electric px-4 py-2 font-semibold text-white">
              Aceptar
            </button>
            <button onClick={() => save(false, false)} className="rounded-full border border-white/15 px-4 py-2 font-semibold">
              Rechazar
            </button>
            {custom ? (
              <button onClick={() => save(analytics, marketing)} className="rounded-full px-3 py-2 text-glow">
                Guardar selección
              </button>
            ) : (
              <button onClick={() => setCustom(true)} className="rounded-full px-3 py-2 text-white/60 hover:text-white">
                Personalizar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
