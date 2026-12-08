/**
 * Tipos y acceso a datos de reservas para el panel /admin.
 * Lecturas/escrituras directas con la sesión del admin (RLS) y acciones que
 * tocan Google/notificaciones vía la Edge Function `booking` (rutas admin).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase-browser";
import { normalizeSettings } from "../../../../supabase/functions/_shared/booking-core";
import type { Block, BookingSettings, BookingStatus, WeeklyRule } from "../../../../supabase/functions/_shared/booking-core";

export type BookingLead = {
  id: string;
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string | null;
  status: string;
};

export type Booking = {
  id: string;
  lead_id: string;
  created_at: string;
  start_at: string;
  end_at: string;
  timezone: string;
  status: BookingStatus;
  meeting_url: string | null;
  google_event_id: string | null;
  google_sync_status: "pendiente" | "sincronizado" | "fallido" | "desactivado";
  google_sync_error: string | null;
  source: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;
  gclid: string | null;
  fbclid: string | null;
  referrer: string | null;
  landing_page: string | null;
  consent_at: string | null;
  goal: string | null;
  business_url: string | null;
  cancel_reason: string | null;
  reminder_24h_sent_at: string | null;
  reminder_1h_sent_at: string | null;
  notifications: Record<string, unknown> | null;
  lead: BookingLead | null;
};

export type BookingEvent = {
  id: string;
  booking_id: string;
  action: string;
  actor: string;
  detail: Record<string, unknown>;
  created_at: string;
};

export type BookingStats = {
  total: number;
  upcoming: number;
  completed: number;
  no_show: number;
  cancelled: number;
  hired: number;
  attendance_rate: number | null;
  by_status: { status: string; count: number }[];
  by_source: { source: string; count: number }[];
  by_campaign: { campaign: string; count: number }[];
  by_week: { week: string; count: number }[];
};

export type RuleRow = WeeklyRule & { id: string };
export type BlockRow = Block & { id: string; kind: "fecha" | "horario" | "vacaciones"; reason: string | null };

export const BOOKING_COLUMNS =
  "id,lead_id,created_at,start_at,end_at,timezone,status,meeting_url,google_event_id,google_sync_status,google_sync_error,source,utm_source,utm_medium,utm_campaign,utm_term,utm_content,gclid,fbclid,referrer,landing_page,consent_at,goal,business_url,cancel_reason,reminder_24h_sent_at,reminder_1h_sent_at,notifications,lead:leads(id,full_name,company,email,phone,city,service_type,budget,status)";

export const BOOKING_STATUS_COLORS: Record<string, string> = {
  confirmada: "bg-[#2563FF]/15 text-[#60A5FA] border-[#2563FF]/30",
  reprogramada: "bg-violet-400/10 text-violet-300 border-violet-400/30",
  completada: "bg-cyan-400/10 text-cyan-300 border-cyan-400/30",
  cancelada: "bg-white/5 text-[#9CA3AF] border-white/10 line-through",
  no_asistio: "bg-amber-400/10 text-amber-300 border-amber-400/30",
  cliente_contratado: "bg-emerald-400/10 text-emerald-300 border-emerald-400/30",
};

export const SYNC_LABELS: Record<string, string> = {
  pendiente: "Pendiente",
  sincronizado: "Sincronizado con Google",
  fallido: "Falló la sincronización",
  desactivado: "Google no conectado",
};

export const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export const WEEKDAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export function normalizeBooking(row: unknown): Booking {
  const r = row as Booking & { lead: BookingLead | BookingLead[] | null };
  return { ...r, lead: Array.isArray(r.lead) ? (r.lead[0] ?? null) : r.lead };
}

export type AvailabilityConfig = { settings: BookingSettings; rules: RuleRow[]; blocks: BlockRow[] };

export async function loadAvailabilityConfig(supabase: SupabaseClient): Promise<AvailabilityConfig> {
  const [s, r, b] = await Promise.all([
    supabase.from("booking_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("availability_rules").select("id,weekday,start_time,end_time").order("weekday").order("start_time"),
    supabase
      .from("blocked_periods")
      .select("id,start_at,end_at,kind,reason")
      .gte("end_at", new Date(Date.now() - 86_400_000).toISOString())
      .order("start_at"),
  ]);
  if (s.error || r.error || b.error) throw new Error(s.error?.message ?? r.error?.message ?? b.error?.message);
  return {
    settings: normalizeSettings(s.data ?? {}),
    rules: (r.data ?? []).map((x: { id: string; weekday: number; start_time: string; end_time: string }) => ({
      id: x.id,
      weekday: x.weekday,
      start: x.start_time.slice(0, 5),
      end: x.end_time.slice(0, 5),
    })),
    blocks: (b.data ?? []) as BlockRow[],
  };
}

/** Llama a una Edge Function con el token de la sesión del admin. Nunca lanza. */
export async function callFunction<T = Record<string, unknown>>(
  supabase: SupabaseClient,
  name: "booking" | "google-oauth",
  body: Record<string, unknown>,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: "Tu sesión expiró. Vuelve a iniciar sesión." };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      /* sin JSON */
    }
    if (res.ok && json.ok === true) return { ok: true, data: json as T };
    if (res.status === 404 && !json.error) {
      return { ok: false, error: `La función "${name}" no está desplegada en Supabase (ver docs/BACKEND.md).` };
    }
    return { ok: false, error: typeof json.error === "string" ? json.error : `Error ${res.status}` };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof DOMException && e.name === "AbortError" ? "La función tardó demasiado en responder." : "No se pudo conectar con la función.",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Fecha y hora en la zona dada: "mar 08 dic, 09:00". */
export function fmtInTz(iso: string, tz: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }): string {
  try {
    return new Intl.DateTimeFormat("es-MX", { timeZone: tz, ...opts }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function fmtTime(iso: string, tz: string): string {
  return fmtInTz(iso, tz, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
