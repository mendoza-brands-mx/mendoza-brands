/**
 * Edge Function `booking` (Deno / Supabase Edge Runtime): reservas públicas + rutas admin.
 *
 * Despliegue:  npx supabase functions deploy booking --no-verify-jwt
 * Secretos:    ver supabase/functions/.env.example y docs/BACKEND.md
 *
 * Toda la lógica está en ./handler.ts (probada en Node con mocks).
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { handleBooking, NotFoundError, SlotTakenError } from "./handler.ts";
import type { BookingDeps, BookingRecord } from "./handler.ts";
import { BOOKING_SELECT, integrationStore, listBusy, loadConfig, verifyAdmin } from "../_shared/db.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ALLOWED_ORIGINS",
  "IP_HASH_SALT",
  "PUBLIC_SITE_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REDIRECT_URI",
  "OAUTH_STATE_SECRET",
  "CRON_SECRET",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "RESEND_API_KEY",
  "NOTIFY_EMAIL_TO",
  "NOTIFY_EMAIL_FROM",
  "BOOKING_EMAIL_FROM",
  "BOOKING_REPLY_TO",
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_NOTIFY_TO",
  "WHATSAPP_BOOKING_TEMPLATE",
  "WHATSAPP_TEMPLATE_LANG",
  "WHATSAPP_API_VERSION",
] as const;

const env: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) env[k] = Deno.env.get(k) ?? undefined;

const supabase =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null;
if (!supabase) console.error("[booking] Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");

function db() {
  if (!supabase) throw new Error("Supabase no configurado");
  return supabase;
}

type PgError = { code?: string; message?: string } | null;
function mapRpcError(error: PgError): Error {
  if (error?.code === "23P01" || /slot_taken/.test(error?.message ?? "")) return new SlotTakenError();
  if (error?.code === "P0002" || /not_found/.test(error?.message ?? "")) return new NotFoundError();
  return new Error(error?.message ?? "error de base de datos");
}

function asRecord(row: unknown): BookingRecord | null {
  if (!row) return null;
  const r = row as BookingRecord & { lead: BookingRecord["lead"] | BookingRecord["lead"][] };
  return { ...r, lead: Array.isArray(r.lead) ? r.lead[0] : r.lead } as BookingRecord;
}

const deps: BookingDeps = {
  env,
  now: () => Date.now(),
  waitUntil: typeof EdgeRuntime !== "undefined" && EdgeRuntime ? (p) => EdgeRuntime!.waitUntil(p) : undefined,
  integration: supabase ? integrationStore(supabase) : { get: async () => null, save: async () => {} },

  loadConfig: () => loadConfig(db()),
  listBusy: (from, to, exclude) => listBusy(db(), from, to, exclude),

  async countRecentSubmissions(ipHash, sinceMs) {
    const { count, error } = await db()
      .from("submission_log")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", new Date(sinceMs).toISOString());
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  async logSubmission(ipHash) {
    const { error } = await db().from("submission_log").insert({ ip_hash: ipHash });
    if (error) throw new Error(error.message);
    if (Math.random() < 0.02) await db().rpc("purge_submission_log");
  },

  async createBooking(lead, booking) {
    const { data, error } = await db().rpc("create_booking", { p_lead: lead, p_booking: booking });
    if (error) throw mapRpcError(error);
    return data as { booking_id: string; lead_id: string };
  },
  async rescheduleBooking(id, start, end, timezone, actor) {
    const { error } = await db().rpc("reschedule_booking", { p_id: id, p_start: start, p_end: end, p_timezone: timezone, p_actor: actor });
    if (error) throw mapRpcError(error);
  },
  async cancelBooking(id, reason, actor) {
    const { error } = await db().rpc("cancel_booking", { p_id: id, p_reason: reason, p_actor: actor });
    if (error) throw mapRpcError(error);
  },

  async getBookingByTokenHash(hash) {
    const { data, error } = await db().from("bookings").select(BOOKING_SELECT).eq("manage_token_hash", hash).maybeSingle();
    if (error) throw new Error(error.message);
    return asRecord(data);
  },
  async getBookingById(id) {
    const { data, error } = await db().from("bookings").select(BOOKING_SELECT).eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return asRecord(data);
  },
  async listFailedSync(limit) {
    const { data, error } = await db()
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("google_sync_status", "fallido")
      .order("start_at", { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map(asRecord).filter(Boolean) as BookingRecord[];
  },

  async updateBooking(id, patch) {
    const { notifications, ...rest } = patch;
    const update: Record<string, unknown> = { ...rest };
    if (notifications) {
      // Se combinan con los resultados previos (creada, reprogramada, …).
      const { data } = await db().from("bookings").select("notifications").eq("id", id).maybeSingle();
      update.notifications = { ...((data?.notifications as Record<string, unknown>) ?? {}), ...notifications };
    }
    if (Object.keys(update).length === 0) return;
    const { error } = await db().from("bookings").update(update).eq("id", id);
    if (error) throw new Error(`update bookings: ${error.message}`);
  },
  async logEvent(bookingId, action, actor, detail) {
    const { error } = await db().from("booking_events").insert({ booking_id: bookingId, action, actor, detail });
    if (error) console.error("[booking] booking_events:", error.message);
  },
  verifyAdmin: (jwt) => verifyAdmin(db(), jwt),
};

Deno.serve((req: Request) => handleBooking(req, deps));
