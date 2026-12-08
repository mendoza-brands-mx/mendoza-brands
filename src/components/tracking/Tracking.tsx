"use client";

import { useEffect } from "react";
import { captureAttribution } from "@/lib/attribution";
import { applyConsent, CONSENT_EVENT, getConsent, initConsentDefaults, track, type Consent } from "@/lib/tracking";

/** Inicializa consentimiento, UTM y el rastreo de clics en WhatsApp. */
export default function Tracking() {
  useEffect(() => {
    if (window.location.pathname.includes("/admin")) return;
    initConsentDefaults();
    captureAttribution();
    const c = getConsent();
    if (c) applyConsent(c);

    const onConsent = (e: Event) => applyConsent((e as CustomEvent<Consent>).detail);
    // Cualquier enlace con data-wa="<ubicación>" cuenta como clic en WhatsApp.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-wa]");
      if (a) track.whatsappClick(a.dataset.wa || "desconocido");
      const m = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="mailto:"]');
      if (m) track.contact("email");
    };
    window.addEventListener(CONSENT_EVENT, onConsent);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener(CONSENT_EVENT, onConsent);
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
