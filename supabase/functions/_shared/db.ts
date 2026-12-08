/**
 * Adaptadores Supabase (service role) compartidos por las Edge Functions de
 * reservas. Solo se usa desde Deno (index.ts); los handlers reciben estas
 * funciones como dependencias y se prueban con mocks.
 */

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { normalizeSettings } from "./booking-core.ts";
import type { Block, Busy, WeeklyRule } from "./booking-core.ts";
import type { IntegrationRow, IntegrationStore } from "./google.ts";

export const BOOKING_SELECT =
  "id,lead_id,created_at,start_at,end_at,timezone,status,meeting_url,google_event_id,google_sync_status,google_sync_error,source,utm_campaign,goal,business_url,cancel_reason,reminder_24h_sent_at,reminder_1h_sent_at,lead:leads(full_name,company,email,phone,city,service_type,budget)";

export async function loadConfig(db: SupabaseClient) {
  const [s, r, b] = await Promise.all([
    db.from("booking_settings").select("*").eq("id", 1).maybeSingle(),
    db.from("availability_rules").select("weekday,start_time,end_time"),
    db
      .from("blocked_periods")
      .select("start_at,end_at")
      .gte("end_at", new Date(Date.now() - 2 * 86_400_000).toISOString()),
  ]);
  if (s.error) throw new Error(`booking_settings: ${s.error.message}`);
  if (r.error) throw new Error(`availability_rules: ${r.error.message}`);
  if (b.error) throw new Error(`blocked_periods: ${b.error.message}`);
  const rules: WeeklyRule[] = (r.data ?? []).map((x: { weekday: number; start_time: string; end_time: string }) => ({
    weekday: x.weekday,
    start: x.start_time,
    end: x.end_time,
  }));
  return { settings: normalizeSettings(s.data ?? {}), rules, blocks: (b.data ?? []) as Block[] };
}

export async function listBusy(db: SupabaseClient, fromIso: string, toIso: string, excludeId?: string): Promise<Busy[]> {
  let q = db
    .from("bookings")
    .select("id,start_at,end_at")
    .in("status", ["confirmada", "reprogramada"])
    .lt("start_at", toIso)
    .gt("end_at", fromIso);
  if (excludeId) q = q.neq("id", excludeId);
  const { data, error } = await q;
  if (error) throw new Error(`bookings busy: ${error.message}`);
  return (data ?? []).map((x: { start_at: string; end_at: string }) => ({ start_at: x.start_at, end_at: x.end_at }));
}

export function integrationStore(db: SupabaseClient): IntegrationStore {
  return {
    async get() {
      const { data, error } = await db.from("integrations").select("*").eq("provider", "google").maybeSingle();
      if (error) throw new Error(`integrations: ${error.message}`);
      return (data as IntegrationRow | null) ?? null;
    },
    async save(patch) {
      const { error } = await db.from("integrations").update(patch).eq("provider", "google");
      if (error) throw new Error(`integrations save: ${error.message}`);
    },
  };
}

/** Verifica el JWT de un usuario y que esté en admin_users. */
export async function verifyAdmin(db: SupabaseClient, jwt: string): Promise<{ user_id: string; email: string | null } | null> {
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const { data: row, error: e2 } = await db.from("admin_users").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (e2 || !row) return null;
  return { user_id: data.user.id, email: data.user.email ?? null };
}
