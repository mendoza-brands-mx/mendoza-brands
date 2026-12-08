/**
 * Edge Function `booking-reminders`: la invoca pg_cron (ver supabase/cron.sql)
 * con la cabecera `x-cron-secret`. Lógica en ./handler.ts.
 *
 * Despliegue:  npx supabase functions deploy booking-reminders --no-verify-jwt
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { handleReminders } from "./handler.ts";
import type { ReminderDeps } from "./handler.ts";
import type { BookingRecord } from "../booking/handler.ts";
import { BOOKING_SELECT, loadConfig } from "../_shared/db.ts";

const KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "RESEND_API_KEY",
  "NOTIFY_EMAIL_FROM",
  "BOOKING_EMAIL_FROM",
  "BOOKING_REPLY_TO",
] as const;
const env: Record<string, string | undefined> = {};
for (const k of KEYS) env[k] = Deno.env.get(k) ?? undefined;

const supabase =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

function db() {
  if (!supabase) throw new Error("Supabase no configurado");
  return supabase;
}

const deps: ReminderDeps = {
  env,
  now: () => Date.now(),
  loadSettings: async () => (await loadConfig(db())).settings,
  async listUpcoming(fromIso, toIso) {
    const { data, error } = await db()
      .from("bookings")
      .select(BOOKING_SELECT)
      .in("status", ["confirmada", "reprogramada"])
      .gte("start_at", fromIso)
      .lt("start_at", toIso)
      .order("start_at")
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r: Record<string, unknown>) => ({
      ...r,
      lead: Array.isArray(r.lead) ? r.lead[0] : r.lead,
    })) as BookingRecord[];
  },
  async claimReminder(id, kind) {
    const { data, error } = await db().rpc("claim_reminder", { p_id: id, p_kind: kind });
    if (error) throw new Error(error.message);
    return data === true;
  },
  async updateBooking(id, patch) {
    const { notifications, ...rest } = patch;
    const update: Record<string, unknown> = { ...rest };
    if (notifications) {
      const { data } = await db().from("bookings").select("notifications").eq("id", id).maybeSingle();
      update.notifications = { ...((data?.notifications as Record<string, unknown>) ?? {}), ...notifications };
    }
    const { error } = await db().from("bookings").update(update).eq("id", id);
    if (error) throw new Error(error.message);
  },
  async logEvent(bookingId, action, actor, detail) {
    await db().from("booking_events").insert({ booking_id: bookingId, action, actor, detail });
  },
};

Deno.serve((req: Request) => handleReminders(req, deps));
