/**
 * Núcleo del sistema de reservas — TypeScript puro, SIN dependencias.
 *
 * Se importa desde:
 *   - las Edge Functions `booking` / `booking-reminders` (Deno) → verdad del servidor
 *   - el frontend Next (`src/lib/booking-api.ts`, panel /admin) → modo demo,
 *     selector de horarios del admin y validación previa (solo UX)
 *   - las pruebas con Node (`node scripts/test-booking-core.ts`)
 *
 * Zonas horarias con Intl (sin librerías). Las reglas de disponibilidad se
 * interpretan en la zona ADMINISTRATIVA; los días se agrupan en la zona del
 * visitante. Correcto con DST (Hermosillo no tiene, el visitante sí puede).
 *
 * Solo sintaxis "borrable" de TypeScript (sin enum/namespaces) para Node nativo.
 */

import { BUDGET_RANGES, SERVICE_TYPES, validateLead } from "./lead-validation.ts";
import type { Attribution, CleanLead, Option } from "./lead-validation.ts";

export { BUDGET_RANGES, SERVICE_TYPES };

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type NotificationToggles = {
  admin_telegram: boolean;
  admin_email: boolean;
  admin_whatsapp: boolean;
  prospect_email: boolean;
  reminder_24h: boolean;
  reminder_1h: boolean;
};

export type BookingSettings = {
  duration_min: number;
  buffer_min: number;
  slot_interval_min: number;
  min_notice_hours: number;
  max_days_ahead: number;
  admin_timezone: string;
  meeting_mode: string;
  meeting_url_fallback: string;
  notifications: NotificationToggles;
};

/** weekday 0-6 (0 = domingo); start/end "HH:MM" (se acepta "HH:MM:SS" de Postgres). */
export type WeeklyRule = { weekday: number; start: string; end: string };
export type Block = { start_at: string; end_at: string };
export type Busy = { start_at: string; end_at: string };

export type PublicSettings = {
  duration_min: number;
  meeting_mode: string;
  admin_timezone: string;
  min_notice_hours: number;
  max_days_ahead: number;
  demo: boolean;
};

export type DaySlots = { date: string; slots: string[] };

export const BOOKING_STATUSES = [
  { value: "confirmada", label: "Confirmada" },
  { value: "reprogramada", label: "Reprogramada" },
  { value: "completada", label: "Completada" },
  { value: "cancelada", label: "Cancelada" },
  { value: "no_asistio", label: "No asistió" },
  { value: "cliente_contratado", label: "Cliente contratado" },
] as const satisfies readonly Option[];

export type BookingStatus = (typeof BOOKING_STATUSES)[number]["value"];

/** Estados que ocupan el horario (y que la restricción de exclusión vigila). */
export const ACTIVE_STATUSES: readonly BookingStatus[] = ["confirmada", "reprogramada"];

export type BookingPublic = {
  id: string;
  start_at: string;
  end_at: string;
  timezone: string;
  duration_min: number;
  status: BookingStatus;
  meeting_mode: string;
  meeting_url: string | null;
  full_name: string;
  google_synced: boolean;
};

export type BookingInput = {
  start_at: string;
  timezone: string;
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget?: string;
  goal?: string;
  business_url?: string;
  consent: boolean;
  hp?: string;
  started_at?: number;
  attribution?: Attribution;
};

export type BookingErrorCode =
  | "slot_taken"
  | "not_configured"
  | "demo"
  | "validation"
  | "rate_limited"
  | "not_found"
  | "too_late"
  | "server";

export const GOALS = [
  { value: "mas-cotizaciones", label: "Recibir más solicitudes de cotización" },
  { value: "trabajos-grandes", label: "Conseguir trabajos más grandes / comerciales" },
  { value: "agenda-llena", label: "Tener la agenda llena todo el año" },
  { value: "nueva-zona", label: "Expandirme a una nueva zona" },
  { value: "otro", label: "Otro" },
] as const satisfies readonly Option[];

// ---------------------------------------------------------------------------
// Configuración por defecto
// ---------------------------------------------------------------------------

export const DEFAULT_SETTINGS: BookingSettings = {
  duration_min: 30,
  buffer_min: 0,
  slot_interval_min: 30,
  min_notice_hours: 12,
  max_days_ahead: 30,
  admin_timezone: "America/Hermosillo",
  meeting_mode: "Videollamada (Google Meet)",
  meeting_url_fallback: "",
  notifications: {
    admin_telegram: true,
    admin_email: true,
    admin_whatsapp: false,
    prospect_email: true,
    reminder_24h: true,
    reminder_1h: true,
  },
};

/** Lunes a viernes 09:00–12:30 y 16:00–17:30 (con 30 min: 09:00…12:00 y 16:00…17:00). */
export const DEFAULT_RULES: WeeklyRule[] = [1, 2, 3, 4, 5].flatMap((weekday) => [
  { weekday, start: "09:00", end: "12:30" },
  { weekday, start: "16:00", end: "17:30" },
]);

export const MAX_RANGE_DAYS = 62;

export const LIMITS_BOOKING = {
  duration_min: { min: 10, max: 240 },
  buffer_min: { min: 0, max: 120 },
  slot_interval_min: { min: 5, max: 240 },
  min_notice_hours: { min: 0, max: 720 },
  max_days_ahead: { min: 1, max: 365 },
  business_url: { max: 300 },
} as const;

function clampInt(v: unknown, min: number, max: number, def: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Combina una fila de BD (parcial) con los valores por defecto y los acota. */
export function normalizeSettings(raw: unknown): BookingSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const L = LIMITS_BOOKING;
  const D = DEFAULT_SETTINGS;
  const n = r.notifications && typeof r.notifications === "object" ? (r.notifications as Record<string, unknown>) : {};
  const toggles = { ...D.notifications };
  for (const k of Object.keys(toggles) as (keyof NotificationToggles)[]) {
    if (typeof n[k] === "boolean") toggles[k] = n[k] as boolean;
  }
  const tz = typeof r.admin_timezone === "string" && isValidTimeZone(r.admin_timezone) ? r.admin_timezone : D.admin_timezone;
  return {
    duration_min: clampInt(r.duration_min, L.duration_min.min, L.duration_min.max, D.duration_min),
    buffer_min: clampInt(r.buffer_min, L.buffer_min.min, L.buffer_min.max, D.buffer_min),
    slot_interval_min: clampInt(r.slot_interval_min, L.slot_interval_min.min, L.slot_interval_min.max, D.slot_interval_min),
    min_notice_hours: clampInt(r.min_notice_hours, L.min_notice_hours.min, L.min_notice_hours.max, D.min_notice_hours),
    max_days_ahead: clampInt(r.max_days_ahead, L.max_days_ahead.min, L.max_days_ahead.max, D.max_days_ahead),
    admin_timezone: tz,
    meeting_mode: typeof r.meeting_mode === "string" && r.meeting_mode.trim() ? r.meeting_mode.trim().slice(0, 120) : D.meeting_mode,
    meeting_url_fallback:
      typeof r.meeting_url_fallback === "string" && /^https:\/\/\S+$/.test(r.meeting_url_fallback.trim())
        ? r.meeting_url_fallback.trim().slice(0, 500)
        : "",
    notifications: toggles,
  };
}

export function publicSettings(s: BookingSettings, demo: boolean): PublicSettings {
  return {
    duration_min: s.duration_min,
    meeting_mode: s.meeting_mode,
    admin_timezone: s.admin_timezone,
    min_notice_hours: s.min_notice_hours,
    max_days_ahead: s.max_days_ahead,
    demo,
  };
}

// ---------------------------------------------------------------------------
// Zonas horarias (Intl)
// ---------------------------------------------------------------------------

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const dtfCache = new Map<string, Intl.DateTimeFormat>();

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function dtf(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    dtfCache.set(tz, f);
  }
  return f;
}

export type ZonedParts = { y: number; m: number; d: number; h: number; mi: number; s: number };

export function zonedParts(ms: number, tz: string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of dtf(tz).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return { y: out.year, m: out.month, d: out.day, h: out.hour === 24 ? 0 : out.hour, mi: out.minute, s: out.second };
}

/** Desfase (ms) de la zona respecto a UTC en ese instante: local = utc + offset. */
export function tzOffsetMs(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return asUtc - (ms - (((ms % 1000) + 1000) % 1000));
}

function parseDate(date: string): [number, number, number] | null {
  const m = DATE_RE.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return [y, mo, d];
}

export function isValidDate(date: unknown): date is string {
  return typeof date === "string" && parseDate(date) !== null;
}

/** Instante UTC (ms) de la hora de pared `date` + `minutes` en la zona `tz`. */
export function zonedToUtc(date: string, minutes: number, tz: string): number {
  const p = parseDate(date);
  if (!p) return NaN;
  const wall = Date.UTC(p[0], p[1] - 1, p[2], 0, minutes);
  const off1 = tzOffsetMs(wall, tz);
  let utc = wall - off1;
  const off2 = tzOffsetMs(utc, tz);
  if (off2 !== off1) utc = wall - off2;
  return utc;
}

/** "YYYY-MM-DD" del instante en la zona dada. */
export function dateInTz(ms: number, tz: string): string {
  const p = zonedParts(ms, tz);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Minutos desde medianoche del instante en la zona dada. */
export function minutesInTz(ms: number, tz: string): number {
  const p = zonedParts(ms, tz);
  return p.h * 60 + p.mi;
}

export function addDays(date: string, n: number): string {
  const p = parseDate(date);
  if (!p) return date;
  const t = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return t.toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado. */
export function weekdayOf(date: string): number {
  const p = parseDate(date);
  if (!p) return -1;
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

export function daysBetween(from: string, to: string): number {
  const a = parseDate(from);
  const b = parseDate(to);
  if (!a || !b) return NaN;
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86_400_000);
}

/** "09:30" o "09:30:00" → 570. null si no es válido. "24:00" se acepta como fin de día. */
export function parseHHMM(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(v ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (mi > 59 || h > 24 || (h === 24 && mi !== 0)) return null;
  return h * 60 + mi;
}

export function formatHHMM(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Generación de horarios
// ---------------------------------------------------------------------------

export type GenerateParams = {
  settings: BookingSettings;
  rules: WeeklyRule[];
  blocks?: Block[];
  busy?: Busy[];
  /** "YYYY-MM-DD" en la zona `tz` (inclusive). */
  from: string;
  to: string;
  /** Zona IANA del visitante (agrupación por día). Si es inválida se usa la administrativa. */
  tz: string;
  now: number;
  /** Solo admin: ignora la anticipación mínima. */
  ignoreNotice?: boolean;
};

type Interval = [number, number];

function toIntervals(list: { start_at: string; end_at: string }[] | undefined): Interval[] {
  const out: Interval[] = [];
  for (const it of list ?? []) {
    const s = Date.parse(it.start_at);
    const e = Date.parse(it.end_at);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) out.push([s, e]);
  }
  return out;
}

function overlaps(list: Interval[], s: number, e: number): boolean {
  for (const [a, b] of list) if (a < e && s < b) return true;
  return false;
}

/**
 * Horarios disponibles agrupados por día (zona del visitante).
 * Devuelve TODOS los días del rango (con `slots: []` si no hay horarios),
 * ordenados; cada slot es un inicio ISO UTC ("2026-12-10T16:00:00.000Z").
 * Rango máximo: MAX_RANGE_DAYS días.
 */
export function generateSlots(p: GenerateParams): DaySlots[] {
  if (!isValidDate(p.from) || !isValidDate(p.to)) return [];
  let to = p.to;
  if (to < p.from) return [];
  if (daysBetween(p.from, to) >= MAX_RANGE_DAYS) to = addDays(p.from, MAX_RANGE_DAYS - 1);

  const s = p.settings;
  const adminTz = isValidTimeZone(s.admin_timezone) ? s.admin_timezone : DEFAULT_SETTINGS.admin_timezone;
  const tz = isValidTimeZone(p.tz) ? p.tz : adminTz;

  const rangeStart = zonedToUtc(p.from, 0, tz);
  const rangeEnd = zonedToUtc(addDays(to, 1), 0, tz);
  const minStart = p.now + (p.ignoreNotice ? 0 : s.min_notice_hours * 3_600_000);
  const maxStart = p.now + s.max_days_ahead * 86_400_000;
  const dur = s.duration_min * 60_000;
  const buf = s.buffer_min * 60_000;
  const step = Math.max(5, s.slot_interval_min);
  const blocks = toIntervals(p.blocks);
  const busy = toIntervals(p.busy);

  const days = new Map<string, Set<number>>();
  for (let d = p.from; d <= to; d = addDays(d, 1)) days.set(d, new Set());

  const adEnd = dateInTz(rangeEnd + 86_400_000, adminTz);
  for (let ad = dateInTz(rangeStart - 86_400_000, adminTz); ad <= adEnd; ad = addDays(ad, 1)) {
    const wd = weekdayOf(ad);
    for (const r of p.rules) {
      if (r.weekday !== wd) continue;
      const ws = parseHHMM(r.start);
      const we = parseHHMM(r.end);
      if (ws === null || we === null || we <= ws) continue;
      for (let t = ws; t + s.duration_min <= we; t += step) {
        const start = zonedToUtc(ad, t, adminTz);
        const end = start + dur;
        if (!Number.isFinite(start) || start < rangeStart || start >= rangeEnd) continue;
        if (start < minStart || start > maxStart) continue;
        if (overlaps(blocks, start, end)) continue;
        if (overlaps(busy, start - buf, end + buf)) continue;
        days.get(dateInTz(start, tz))?.add(start);
      }
    }
  }

  return Array.from(days, ([date, set]) => ({
    date,
    slots: Array.from(set)
      .sort((a, b) => a - b)
      .map((ms) => new Date(ms).toISOString()),
  }));
}

/** Re-verificación en servidor: ¿`start_at` es exactamente un horario disponible? */
export function isSlotAvailable(p: Omit<GenerateParams, "from" | "to" | "tz"> & { start_at: string }): boolean {
  const ms = Date.parse(p.start_at);
  if (!Number.isFinite(ms)) return false;
  const adminTz = isValidTimeZone(p.settings.admin_timezone) ? p.settings.admin_timezone : DEFAULT_SETTINGS.admin_timezone;
  const date = dateInTz(ms, adminTz);
  const iso = new Date(ms).toISOString();
  return generateSlots({ ...p, from: date, to: date, tz: adminTz }).some((d) => d.slots.includes(iso));
}

// ---------------------------------------------------------------------------
// Validación de la reserva
// ---------------------------------------------------------------------------

export type CleanBooking = {
  lead: CleanLead;
  /** ISO UTC normalizado. */
  start_at: string;
  timezone: string;
  goal: string | null;
  business_url: string | null;
};

export type BookingValidation = { ok: true; data: CleanBooking } | { ok: false; errors: Record<string, string> };

const URL_RE = /^https?:\/\/[^\s/$.?#][^\s]*$/i;
const HANDLE_RE = /^@[A-Za-z0-9._]{1,60}$/;

export function validateBooking(input: unknown): BookingValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: { form: "Datos inválidos." } };
  }
  const src = input as Record<string, unknown>;
  const errors: Record<string, string> = {};

  // Campos comunes con las mismas reglas que el formulario de prospectos.
  const lead = validateLead({ ...src, message: undefined });
  if (!lead.ok) Object.assign(errors, lead.errors);
  if (!lead.ok && lead.errors.consent) {
    errors.consent = "Debes aceptar el aviso de privacidad para agendar.";
  }

  const startRaw = typeof src.start_at === "string" ? src.start_at.trim() : "";
  const startMs = startRaw.length <= 40 ? Date.parse(startRaw) : NaN;
  if (!startRaw) errors.start_at = "Elige un día y horario.";
  else if (!Number.isFinite(startMs) || !/^\d{4}-\d{2}-\d{2}T/.test(startRaw)) errors.start_at = "Horario inválido.";

  const tz = typeof src.timezone === "string" ? src.timezone.trim() : "";
  if (!isValidTimeZone(tz)) errors.timezone = "Zona horaria inválida.";

  const goal = typeof src.goal === "string" ? src.goal.trim() : "";
  if (goal && !GOALS.some((g) => g.value === goal)) errors.goal = "Selecciona un objetivo de la lista.";

  const url = typeof src.business_url === "string" ? src.business_url.trim() : "";
  if (url) {
    if (url.length > LIMITS_BOOKING.business_url.max) {
      errors.business_url = `El enlace no puede pasar de ${LIMITS_BOOKING.business_url.max} caracteres.`;
    } else if (!URL_RE.test(url) && !HANDLE_RE.test(url)) {
      errors.business_url = "Escribe un enlace que empiece con http(s):// o un usuario tipo @tunegocio.";
    }
  }

  if (typeof src.hp === "string" ? src.hp.trim() !== "" : src.hp != null) {
    errors.form = "Datos inválidos.";
  }

  if (Object.keys(errors).length > 0 || !lead.ok) return { ok: false, errors };

  return {
    ok: true,
    data: {
      lead: lead.data,
      start_at: new Date(startMs).toISOString(),
      timezone: tz,
      goal: goal || null,
      business_url: url || null,
    },
  };
}

// ---------------------------------------------------------------------------
// Utilidades compartidas
// ---------------------------------------------------------------------------

/**
 * ID determinista del evento de Google Calendar a partir del id de la reserva.
 * Google exige base32hex (a-v, 0-9), 5–1024 caracteres: el hex del UUID ya
 * cumple. Reintentar con el mismo id nunca duplica el evento (409 → se actualiza).
 */
export function googleEventId(bookingId: string): string {
  return `bk${bookingId.toLowerCase().replace(/[^0-9a-f]/g, "")}`;
}

/** ¿Se puede reprogramar/cancelar por el visitante? */
export function canChange(status: string, startIso: string, now: number, minNoticeHours: number): boolean {
  if (!(ACTIVE_STATUSES as readonly string[]).includes(status)) return false;
  const s = Date.parse(startIso);
  return Number.isFinite(s) && s - now >= minNoticeHours * 3_600_000;
}

/** Fecha y hora legible en español para una zona: "jueves 10 de diciembre de 2026, 9:00 a. m.". */
export function formatInTz(iso: string, tz: string, opts: Intl.DateTimeFormatOptions = {}): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: isValidTimeZone(tz) ? tz : DEFAULT_SETTINGS.admin_timezone,
      dateStyle: "full",
      timeStyle: "short",
      ...opts,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}
