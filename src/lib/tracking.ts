"use client";

/**
 * Analítica y conversiones (Meta Pixel, GA4, Google Tag Manager).
 *
 * Reglas:
 *  - Nada se carga sin consentimiento (Consent Mode v2: todo "denied" por defecto).
 *  - Si hay GTM configurado, SOLO se empuja al dataLayer y GTM decide qué
 *    etiquetas disparar (evita conversiones duplicadas). Sin GTM se usan
 *    gtag.js y fbq directamente.
 *  - Nunca se envían correos, teléfonos ni nombres como parámetros.
 *  - El evento Lead lleva event_id = id del registro en la base de datos,
 *    y se deduplica por sesión.
 */

type Dict = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean };
    _fbq?: unknown;
  }
}

export const ids = {
  gtm: process.env.NEXT_PUBLIC_GTM_ID || "",
  ga4: process.env.NEXT_PUBLIC_GA4_ID || "",
  pixel: process.env.NEXT_PUBLIC_META_PIXEL_ID || "",
};

export type Consent = { analytics: boolean; marketing: boolean; t: number };
const CONSENT_KEY = "bd_consent_v1";
export const CONSENT_EVENT = "bd:consent";

export function getConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v ? (JSON.parse(v) as Consent) : null;
  } catch {
    return null;
  }
}

export function setConsent(c: Omit<Consent, "t">) {
  const value: Consent = { ...c, t: Date.now() };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
  } catch {}
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
}

let loaded = { gtm: false, ga4: false, pixel: false };

function inject(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function gtagStub() {
  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer.push(arguments);
    };
  }
}

/** Llamar una vez al cargar: fija consentimiento por defecto. */
export function initConsentDefaults() {
  gtagStub();
  window.gtag!("consent", "default", {
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: "denied",
    wait_for_update: 500,
  });
}

/** Aplica el consentimiento y carga los scripts permitidos. */
export function applyConsent(c: Consent) {
  gtagStub();
  window.gtag!("consent", "update", {
    analytics_storage: c.analytics ? "granted" : "denied",
    ad_storage: c.marketing ? "granted" : "denied",
    ad_user_data: c.marketing ? "granted" : "denied",
    ad_personalization: c.marketing ? "granted" : "denied",
  });

  if (ids.gtm) {
    if ((c.analytics || c.marketing) && !loaded.gtm) {
      loaded.gtm = true;
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      inject(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(ids.gtm)}`);
    }
    return; // con GTM, GA4 y Pixel se configuran dentro de GTM
  }

  if (ids.ga4 && c.analytics && !loaded.ga4) {
    loaded.ga4 = true;
    inject(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.ga4)}`);
    window.gtag!("js", new Date());
    window.gtag!("config", ids.ga4, { anonymize_ip: true });
  }

  if (ids.pixel && c.marketing && !loaded.pixel) {
    loaded.pixel = true;
    const f = window as Window;
    if (!f.fbq) {
      const n = function (...args: unknown[]) {
        // @ts-expect-error cola estándar del snippet de Meta
        n.callMethod ? n.callMethod(...args) : n.queue.push(args);
      } as NonNullable<Window["fbq"]>;
      n.queue = [];
      n.loaded = true;
      f.fbq = n;
      f._fbq = n;
      inject("https://connect.facebook.net/en_US/fbevents.js");
    }
    f.fbq!("init", ids.pixel);
    f.fbq!("track", "PageView");
  }
}

function hasMarketing() {
  return !!getConsent()?.marketing;
}
function hasAnalytics() {
  return !!getConsent()?.analytics;
}

/** true la primera vez en la sesión (evita eventos duplicados). */
function onceInSession(key: string) {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {}
  return true;
}

/** Evento genérico (sin datos personales). */
function emit(gaName: string, params: Dict = {}, pixel?: { name: string; params?: Dict; eventID?: string }) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: gaName, ...params });
  if (ids.gtm) return; // GTM se encarga
  if (ids.ga4 && hasAnalytics() && window.gtag) window.gtag("event", gaName, params);
  if (pixel && ids.pixel && hasMarketing() && window.fbq) {
    window.fbq("track", pixel.name, pixel.params || {}, pixel.eventID ? { eventID: pixel.eventID } : undefined);
  }
}

export const track = {
  whatsappClick(location: string) {
    emit("whatsapp_click", { location }, { name: "Contact", params: { content_name: `whatsapp_${location}` } });
  },
  contact(method: string) {
    emit("contact", { method }, { name: "Contact" });
  },
  formStart() {
    try {
      if (sessionStorage.getItem("bd_form_started")) return;
      sessionStorage.setItem("bd_form_started", "1");
    } catch {}
    emit("form_start", { form_id: "diagnostico" });
  },
  /* ---------- Reservador ---------- */
  calendarView() {
    if (onceInSession("bd_cal_view")) emit("calendar_view", { form_id: "reserva" }, { name: "ViewContent", params: { content_name: "calendario_reservas" } });
  },
  dateSelect() {
    if (onceInSession("bd_cal_date")) emit("date_select", { form_id: "reserva" });
  },
  timeSelect() {
    if (onceInSession("bd_cal_time")) emit("time_select", { form_id: "reserva" });
  },
  bookingFormStart() {
    if (onceInSession("bd_cal_form")) emit("form_start", { form_id: "reserva" });
  },
  /** Conversión principal: solo cuando el servidor guardó la reserva. Sin datos personales. */
  bookingConfirmed(bookingId: string, meta: { service_type?: string; budget?: string } = {}) {
    if (!bookingId || !onceInSession(`bd_booking_${bookingId}`)) return;
    const params = { form_id: "reserva", event_id: bookingId, service_type: meta.service_type, budget_range: meta.budget };
    emit("generate_lead", params, { name: "Lead", params: { content_name: "asesoria_gratuita" }, eventID: `lead_${bookingId}` });
    emit("booking_confirmed", params, { name: "Schedule", params: { content_name: "asesoria_gratuita" }, eventID: `schedule_${bookingId}` });
  },

  /** Solo después de que el servidor confirmó el guardado. */
  lead(leadId: string, meta: { service_type?: string; budget?: string } = {}) {
    try {
      const key = "bd_leads_sent";
      const sent: string[] = JSON.parse(sessionStorage.getItem(key) || "[]");
      if (sent.includes(leadId)) return;
      sessionStorage.setItem(key, JSON.stringify([...sent, leadId]));
    } catch {}
    const params = { form_id: "diagnostico", event_id: leadId, service_type: meta.service_type, budget_range: meta.budget };
    emit("form_submit", params);
    emit("generate_lead", params, { name: "Lead", params: { content_name: "diagnostico_gratuito" }, eventID: leadId });
  },
};
