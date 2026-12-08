/**
 * API de reservas (asesoría gratuita) → Edge Function `booking` de Supabase.
 * Solo fetch, sin supabase-js. El navegador nunca escribe en la base de datos.
 *
 * MODO DEMO (sin NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY):
 *   - getAvailability calcula los horarios en el navegador con la configuración
 *     por defecto (MISMO código que el servidor) y devuelve settings.demo = true.
 *   - createBooking / rescheduleBooking / cancelBooking / getManagedBooking
 *     devuelven { ok:false, code:"demo" }. JAMÁS un éxito falso.
 *
 * Timeout 15 s; errores de red → code "server" con mensaje en español.
 */

import {
  DEFAULT_RULES,
  DEFAULT_SETTINGS,
  generateSlots,
  publicSettings,
  validateBooking,
} from "../../supabase/functions/_shared/booking-core";
import type {
  BookingErrorCode,
  BookingInput,
  BookingPublic,
  DaySlots,
  PublicSettings,
} from "../../supabase/functions/_shared/booking-core";

export { SERVICE_TYPES, BUDGET_RANGES } from "../../supabase/functions/_shared/lead-validation";
export { GOALS, BOOKING_STATUSES } from "../../supabase/functions/_shared/booking-core";
export type { Attribution, Option } from "../../supabase/functions/_shared/lead-validation";
export type { BookingInput, BookingPublic, DaySlots, PublicSettings, BookingStatus } from "../../supabase/functions/_shared/booking-core";

export type BookingError = {
  ok: false;
  error: string;
  errors?: Record<string, string>;
  code?: BookingErrorCode;
};

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
const TIMEOUT_MS = 15_000;

export const DEMO_MESSAGE =
  "Modo demostración: la reserva no se guardó. Escríbenos por WhatsApp para agendar mientras activamos el sistema.";

const GENERIC: Record<BookingErrorCode, string> = {
  slot_taken: "Ese horario ya no está disponible. Elige otro, por favor.",
  not_configured: "El sistema de reservas todavía no está conectado. Escríbenos por WhatsApp.",
  demo: DEMO_MESSAGE,
  validation: "Revisa los campos marcados.",
  rate_limited: "Has hecho demasiadas solicitudes en poco tiempo. Espera un momento o escríbenos por WhatsApp.",
  not_found: "No encontramos esa reserva. Revisa el enlace de tu correo.",
  too_late: "Esta reserva ya no se puede cambiar en línea. Escríbenos por WhatsApp.",
  server: "No pudimos completar la operación. Intenta de nuevo en unos minutos o escríbenos por WhatsApp.",
};

export function isBookingConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function bookingEndpoint(): string {
  return `${SUPABASE_URL}/functions/v1/booking`;
}

function demoError(): BookingError {
  return { ok: false, code: "demo", error: DEMO_MESSAGE };
}

type ServerBody = Record<string, unknown> & {
  ok?: boolean;
  error?: string;
  errors?: Record<string, string>;
  code?: BookingErrorCode;
};

async function request(method: "GET" | "POST", query: string, body?: unknown): Promise<{ status: number; data: ServerBody } | BookingError> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${bookingEndpoint()}${query}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      credentials: "omit",
      cache: "no-store",
    });
    let data: ServerBody = {};
    try {
      data = (await res.json()) as ServerBody;
    } catch {
      /* sin JSON */
    }
    return { status: res.status, data };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      code: "server",
      error: aborted
        ? "El servidor tardó demasiado en responder. Revisa tu conexión e intenta de nuevo."
        : "No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.",
    };
  } finally {
    clearTimeout(timer);
  }
}

function toError(status: number, data: ServerBody): BookingError {
  const code: BookingErrorCode =
    data.code && data.code in GENERIC
      ? data.code
      : status === 409
        ? "slot_taken"
        : status === 422
          ? "validation"
          : status === 429
            ? "rate_limited"
            : status === 404
              ? "not_found"
              : "server";
  return {
    ok: false,
    code,
    error: typeof data.error === "string" && data.error ? data.error : GENERIC[code],
    ...(data.errors && typeof data.errors === "object" ? { errors: data.errors } : {}),
  };
}

function isError(r: unknown): r is BookingError {
  return !!r && typeof r === "object" && (r as BookingError).ok === false;
}

function isBooking(v: unknown): v is BookingPublic {
  return !!v && typeof v === "object" && typeof (v as BookingPublic).id === "string" && typeof (v as BookingPublic).start_at === "string";
}

/** Valida con las MISMAS reglas que el servidor (solo UX; el servidor manda). */
export function validateBookingInput(i: unknown): { ok: true } | { ok: false; errors: Record<string, string> } {
  const r = validateBooking(i);
  return r.ok ? { ok: true } : { ok: false, errors: r.errors };
}

export async function getAvailability(p: {
  from: string;
  to: string;
  tz: string;
}): Promise<{ ok: true; settings: PublicSettings; days: DaySlots[] } | BookingError> {
  if (!isBookingConfigured()) {
    const days = generateSlots({
      settings: DEFAULT_SETTINGS,
      rules: DEFAULT_RULES,
      blocks: [],
      busy: [],
      from: p.from,
      to: p.to,
      tz: p.tz,
      now: Date.now(),
    });
    return { ok: true, settings: publicSettings(DEFAULT_SETTINGS, true), days };
  }
  const qs = new URLSearchParams({ action: "availability", from: p.from, to: p.to, tz: p.tz });
  const r = await request("GET", `?${qs.toString()}`);
  if (isError(r)) return r;
  if (r.status === 200 && r.data.ok === true && Array.isArray(r.data.days) && r.data.settings) {
    return { ok: true, settings: r.data.settings as PublicSettings, days: r.data.days as DaySlots[] };
  }
  return toError(r.status, r.data);
}

export async function createBooking(i: BookingInput): Promise<{ ok: true; booking: BookingPublic; manage_token: string } | BookingError> {
  if (!isBookingConfigured()) return demoError();
  const r = await request("POST", "", { ...i, action: "create" });
  if (isError(r)) return r;
  if (r.status === 201 && r.data.ok === true && isBooking(r.data.booking) && typeof r.data.manage_token === "string") {
    return { ok: true, booking: r.data.booking, manage_token: r.data.manage_token };
  }
  // 200 con booking:null = respuesta anti-bot del servidor: NUNCA se confirma.
  if (r.status === 200 && r.data.ok === true) return { ok: false, code: "server", error: GENERIC.server };
  return toError(r.status, r.data);
}

export async function getManagedBooking(token: string): Promise<{ ok: true; booking: BookingPublic; can_change: boolean } | BookingError> {
  if (!isBookingConfigured()) return demoError();
  const r = await request("GET", `?${new URLSearchParams({ action: "manage", t: token }).toString()}`);
  if (isError(r)) return r;
  if (r.status === 200 && r.data.ok === true && isBooking(r.data.booking)) {
    return { ok: true, booking: r.data.booking, can_change: r.data.can_change === true };
  }
  return toError(r.status, r.data);
}

export async function cancelBooking(token: string, reason?: string): Promise<{ ok: true; booking: BookingPublic } | BookingError> {
  if (!isBookingConfigured()) return demoError();
  const r = await request("POST", "", { action: "cancel", t: token, reason });
  if (isError(r)) return r;
  if (r.status === 200 && r.data.ok === true && isBooking(r.data.booking)) return { ok: true, booking: r.data.booking };
  return toError(r.status, r.data);
}

export async function rescheduleBooking(
  token: string,
  start_at: string,
  timezone: string,
): Promise<{ ok: true; booking: BookingPublic; manage_token?: string } | BookingError> {
  if (!isBookingConfigured()) return demoError();
  const r = await request("POST", "", { action: "reschedule", t: token, start_at, timezone });
  if (isError(r)) return r;
  if (r.status === 200 && r.data.ok === true && isBooking(r.data.booking)) {
    return {
      ok: true,
      booking: r.data.booking,
      ...(typeof r.data.manage_token === "string" ? { manage_token: r.data.manage_token } : {}),
    };
  }
  return toError(r.status, r.data);
}
