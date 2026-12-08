/**
 * Validación de prospectos (leads) — TypeScript puro, SIN dependencias.
 *
 * Se importa desde:
 *   - la Edge Function `submit-lead` (Deno)  → validación definitiva en servidor
 *   - el frontend Next (`src/lib/leads-api.ts`) → listas para los <select> y
 *     validación previa en el navegador (solo UX; el servidor manda).
 *   - las pruebas locales con Node (`node scripts/test-validation.ts`).
 *
 * Reglas: solo sintaxis "borrable" de TypeScript (sin enum, sin namespaces)
 * para que Node pueda ejecutarlo nativamente.
 */

export type Option = { readonly value: string; readonly label: string };

export const SERVICE_TYPES = [
  { value: "residencial", label: "Pintura residencial" },
  { value: "comercial", label: "Pintura comercial" },
  { value: "interiores", label: "Interiores" },
  { value: "exteriores", label: "Exteriores" },
  { value: "remodelacion", label: "Remodelación" },
  { value: "otro", label: "Otro" },
] as const satisfies readonly Option[];

export const BUDGET_RANGES = [
  { value: "menos-5000", label: "Menos de $5,000" },
  { value: "5000-10000", label: "$5,000 – $10,000" },
  { value: "10000-20000", label: "$10,000 – $20,000" },
  { value: "mas-20000", label: "Más de $20,000" },
  { value: "no-se", label: "Aún no lo sé" },
] as const satisfies readonly Option[];

export const LEAD_STATUSES = [
  { value: "nuevo", label: "Nuevo" },
  { value: "contactado", label: "Contactado" },
  { value: "reunion_agendada", label: "Reunión agendada" },
  { value: "cotizacion_enviada", label: "Cotización enviada" },
  { value: "cliente_contratado", label: "Cliente contratado" },
  { value: "no_interesado", label: "No interesado" },
] as const satisfies readonly Option[];

export type ServiceType = (typeof SERVICE_TYPES)[number]["value"];
export type BudgetRange = (typeof BUDGET_RANGES)[number]["value"];
export type LeadStatus = (typeof LEAD_STATUSES)[number]["value"];

export const KNOWN_SOURCES = [
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "google_ads", label: "Google Ads" },
  { value: "google_organico", label: "Google orgánico" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "tiktok", label: "TikTok" },
  { value: "referido", label: "Referido (otro sitio)" },
  { value: "directo", label: "Directo" },
] as const satisfies readonly Option[];

export type LeadSource =
  | "facebook"
  | "instagram"
  | "google_ads"
  | "google_organico"
  | "whatsapp"
  | "tiktok"
  | "directo"
  | "referido"
  | (string & {});

export type Attribution = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  gclid?: string;
  fbclid?: string;
  referrer?: string;
  landing_page?: string;
  /** Pista opcional del frontend (p. ej. "whatsapp" si llegó desde un botón). */
  source?: string;
};

export const ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "fbclid",
  "referrer",
  "landing_page",
  "source",
] as const satisfies readonly (keyof Attribution)[];

/** Lo que envía el formulario. */
export type LeadInput = {
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget?: string;
  message?: string;
  consent: boolean;
  /** Honeypot: campo oculto que una persona nunca llena. Debe venir vacío. */
  website?: string;
  /** Epoch en ms en que el usuario empezó a llenar el formulario. */
  started_at?: number;
  /** Token de Cloudflare Turnstile (solo si el servidor tiene TURNSTILE_SECRET_KEY). */
  turnstile_token?: string;
  attribution?: Attribution;
};

/** Resultado limpio y normalizado listo para insertar. */
export type CleanLead = {
  full_name: string;
  company: string;
  email: string;
  /** Solo dígitos (10–15). */
  phone: string;
  city: string;
  service_type: ServiceType;
  budget: BudgetRange | null;
  message: string | null;
  consent: true;
  attribution: Attribution;
};

export type ValidationResult =
  | { ok: true; data: CleanLead }
  | { ok: false; errors: Record<string, string> };

export const LIMITS = {
  full_name: { min: 2, max: 120 },
  company: { min: 2, max: 120 },
  email: { max: 254 },
  city: { min: 2, max: 100 },
  phone: { minDigits: 10, maxDigits: 15, maxRaw: 25 },
  message: { max: 1000 },
  attribution: { max: 300 },
} as const;

// Caracteres de control (excepto \n y \t, que tratamos aparte).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g;

/** Texto de una línea: quita controles, colapsa espacios, recorta. */
function cleanLine(v: unknown): string {
  if (typeof v !== "string") return "";
  return v.replace(CONTROL_CHARS, "").replace(/\s+/g, " ").trim();
}

/** Texto multilínea: conserva saltos de línea (máx. 2 seguidos). */
function cleanMultiline(v: unknown): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(/\t/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

export function isValidEmail(email: string): boolean {
  if (email.length > LIMITS.email.max) return false;
  if (!EMAIL_RE.test(email)) return false;
  const [local] = email.split("@");
  return local.length <= 64 && !local.startsWith(".") && !local.endsWith(".") && !local.includes("..");
}

/** Devuelve el teléfono solo con dígitos, o null si el formato no es aceptable. */
export function normalizePhone(raw: string): string | null {
  if (raw.length > LIMITS.phone.maxRaw) return null;
  // Se aceptan dígitos, espacios, guiones, puntos, paréntesis y un "+" inicial.
  if (!/^\+?[\d\s\-.()]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < LIMITS.phone.minDigits || digits.length > LIMITS.phone.maxDigits) return null;
  return digits;
}

function inList(list: readonly Option[], value: string): boolean {
  return list.some((o) => o.value === value);
}

export function labelFor(list: readonly Option[], value: string | null | undefined): string {
  if (!value) return "";
  return list.find((o) => o.value === value)?.label ?? value;
}

/** Limpia la atribución: solo claves conocidas, strings recortados ≤ 300. */
export function cleanAttribution(input: unknown): Attribution {
  const out: Attribution = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  const src = input as Record<string, unknown>;
  for (const key of ATTRIBUTION_KEYS) {
    const v = cleanLine(src[key]);
    if (v) out[key] = v.slice(0, LIMITS.attribution.max);
  }
  return out;
}

function lengthError(label: string, value: string, min: number, max: number): string | null {
  if (!value) return `${label} es ${label.startsWith("La ") ? "obligatoria" : "obligatorio"}.`;
  if (value.length < min) return `${label} debe tener al menos ${min} caracteres.`;
  if (value.length > max) return `${label} no puede pasar de ${max} caracteres.`;
  return null;
}

export function validateLead(input: unknown): ValidationResult {
  const errors: Record<string, string> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: { form: "Datos inválidos." } };
  }
  const src = input as Record<string, unknown>;

  const full_name = cleanLine(src.full_name);
  const company = cleanLine(src.company);
  const email = cleanLine(src.email).toLowerCase();
  const phoneRaw = cleanLine(src.phone);
  const city = cleanLine(src.city);
  const service_type = cleanLine(src.service_type);
  const budgetRaw = cleanLine(src.budget);
  const messageRaw = cleanMultiline(src.message);

  const e1 = lengthError("El nombre", full_name, LIMITS.full_name.min, LIMITS.full_name.max);
  if (e1) errors.full_name = e1;
  else if (!/\p{L}/u.test(full_name)) errors.full_name = "Escribe un nombre válido.";

  const e2 = lengthError("El nombre de la empresa o negocio", company, LIMITS.company.min, LIMITS.company.max);
  if (e2) errors.company = e2;

  if (!email) errors.email = "El correo electrónico es obligatorio.";
  else if (!isValidEmail(email)) errors.email = "Escribe un correo electrónico válido.";

  let phone: string | null = null;
  if (!phoneRaw) errors.phone = "El teléfono es obligatorio.";
  else {
    phone = normalizePhone(phoneRaw);
    if (!phone) errors.phone = "Escribe un teléfono válido de 10 a 15 dígitos (puedes usar espacios, guiones o +).";
  }

  const e3 = lengthError("La ciudad", city, LIMITS.city.min, LIMITS.city.max);
  if (e3) errors.city = e3;

  if (!service_type) errors.service_type = "Selecciona el tipo de servicio.";
  else if (!inList(SERVICE_TYPES, service_type)) errors.service_type = "Selecciona un tipo de servicio de la lista.";

  if (budgetRaw && !inList(BUDGET_RANGES, budgetRaw)) errors.budget = "Selecciona un presupuesto de la lista.";

  if (messageRaw.length > LIMITS.message.max) {
    errors.message = `El mensaje no puede pasar de ${LIMITS.message.max} caracteres.`;
  }

  if (src.consent !== true) {
    errors.consent = "Debes aceptar el aviso de privacidad para enviar el formulario.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    data: {
      full_name,
      company,
      email,
      phone: phone as string,
      city,
      service_type: service_type as ServiceType,
      budget: budgetRaw ? (budgetRaw as BudgetRange) : null,
      message: messageRaw ? messageRaw : null,
      consent: true,
      attribution: cleanAttribution(src.attribution),
    },
  };
}

// ---------------------------------------------------------------------------
// Fuente del prospecto
// ---------------------------------------------------------------------------

const PAID_MEDIUMS = /^(cpc|ppc|paid|paid[_-]?search|paid[_-]?social|ads?|sem|display|cpm|pmax|retargeting)$/;

function hostOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function slug(v: string): string {
  return v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

function fromName(name: string, medium: string): LeadSource | null {
  const s = slug(name);
  if (!s) return null;
  if (/^(ig|instagram)/.test(s) || s.includes("instagram")) return "instagram";
  if (/^(fb|facebook|meta)/.test(s) || s.includes("facebook")) return "facebook";
  if (/^(wa|whatsapp)$/.test(s) || s.includes("whatsapp")) return "whatsapp";
  if (s.includes("tiktok")) return "tiktok";
  if (s === "google_ads" || s === "adwords" || s === "googleads") return "google_ads";
  if (s === "google_organico" || s === "organic") return "google_organico";
  if (s.includes("google")) return PAID_MEDIUMS.test(slug(medium)) ? "google_ads" : "google_organico";
  if (s === "directo" || s === "direct") return "directo";
  if (s === "referido" || s === "referral") return "referido";
  return s;
}

/**
 * Determina la fuente del prospecto.
 * Prioridad: utm_source → gclid → fbclid → pista `source` → referrer → "directo".
 */
export function deriveSource(attribution: Attribution | null | undefined): LeadSource {
  const a = attribution ?? {};
  const medium = a.utm_medium ?? "";
  const refHost = hostOf(a.referrer);

  if (a.utm_source) {
    const s = fromName(a.utm_source, medium);
    if (s) return s;
  }
  if (a.gclid) return "google_ads";
  if (a.fbclid) return /instagram\.com$/.test(refHost) ? "instagram" : "facebook";
  if (a.source) {
    const s = fromName(a.source, medium);
    if (s) return s;
  }
  if (refHost) {
    const landingHost = hostOf(a.landing_page);
    if (landingHost && refHost === landingHost) return "directo";
    if (/(^|\.)google\.[a-z.]+$/.test(refHost)) return "google_organico";
    if (/(^|\.)instagram\.com$/.test(refHost)) return "instagram";
    if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(refHost)) return "facebook";
    if (/(^|\.)(wa\.me|whatsapp\.com)$/.test(refHost)) return "whatsapp";
    if (/(^|\.)tiktok\.com$/.test(refHost)) return "tiktok";
    return "referido";
  }
  return "directo";
}
