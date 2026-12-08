"use client";

/**
 * Captura de parámetros UTM / clics de anuncios.
 * - first touch: localStorage (90 días)
 * - last touch: sessionStorage
 * Se envía con el formulario para saber de dónde viene cada prospecto.
 */

const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"] as const;
const FIRST = "bd_attr_first";
const LAST = "bd_attr_last";
const TTL = 90 * 24 * 3600 * 1000;

export type Attribution = Partial<Record<(typeof KEYS)[number] | "referrer" | "landing_page", string>>;

function read(store: Storage, key: string): (Attribution & { t?: number }) | null {
  try {
    const v = store.getItem(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function captureAttribution() {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const current: Attribution = {};
  for (const k of KEYS) {
    const v = params.get(k);
    if (v) current[k] = v.slice(0, 300);
  }
  const ref = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : "";
  const hasNew = Object.keys(current).length > 0 || ref;
  const landing = window.location.pathname;

  try {
    if (hasNew || !sessionStorage.getItem(LAST)) {
      sessionStorage.setItem(LAST, JSON.stringify({ ...current, referrer: ref.slice(0, 300), landing_page: landing }));
    }
    const first = read(localStorage, FIRST);
    if (!first || (first.t && Date.now() - first.t > TTL)) {
      localStorage.setItem(FIRST, JSON.stringify({ ...current, referrer: ref.slice(0, 300), landing_page: landing, t: Date.now() }));
    }
  } catch {
    /* almacenamiento bloqueado: se ignora */
  }
}

/** Atribución para el formulario: last touch con respaldo de first touch. */
export function getAttribution(): Attribution {
  if (typeof window === "undefined") return {};
  const last = read(sessionStorage, LAST) || {};
  const first = read(localStorage, FIRST) || {};
  const hasLastCampaign = KEYS.some((k) => last[k]);
  const base = hasLastCampaign ? last : { ...first, ...Object.fromEntries(Object.entries(last).filter(([, v]) => v)) };
  const { t: _t, ...rest } = base as Attribution & { t?: number };
  void _t;
  return rest;
}
