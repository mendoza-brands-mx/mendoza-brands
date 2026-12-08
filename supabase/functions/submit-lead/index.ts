/**
 * Edge Function pública `submit-lead` (Deno / Supabase Edge Runtime).
 *
 * Despliegue:  npx supabase functions deploy submit-lead --no-verify-jwt
 * Secretos:    ver supabase/functions/.env.example y docs/BACKEND.md
 *
 * Toda la lógica está en ./handler.ts (probada en Node con mocks);
 * aquí solo se conectan Supabase (service role), las notificaciones y Deno.serve.
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { handleSubmit } from "./handler.ts";
import type { HandlerDeps, LeadRow } from "./handler.ts";
import { sendNotifications } from "../_shared/notify.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ALLOWED_ORIGINS",
  "IP_HASH_SALT",
  "TURNSTILE_SECRET_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_CHAT_ID",
  "RESEND_API_KEY",
  "NOTIFY_EMAIL_TO",
  "NOTIFY_EMAIL_FROM",
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_NOTIFY_TO",
  "WHATSAPP_TEMPLATE",
  "WHATSAPP_TEMPLATE_LANG",
  "WHATSAPP_API_VERSION",
] as const;

const env: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) env[k] = Deno.env.get(k) ?? undefined;

const supabaseUrl = env.SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

const supabase =
  supabaseUrl && serviceKey
    ? createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null;

if (!supabase) console.error("[submit-lead] Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");

function requireDb() {
  if (!supabase) throw new Error("Supabase no configurado");
  return supabase;
}

const deps: HandlerDeps = {
  env,
  now: () => Date.now(),
  waitUntil: typeof EdgeRuntime !== "undefined" && EdgeRuntime ? (p) => EdgeRuntime!.waitUntil(p) : undefined,

  async insertLead(row: LeadRow) {
    const { data, error } = await requireDb().from("leads").insert(row).select("id").single();
    if (error) throw new Error(`insert leads: ${error.message}`);
    return data && typeof data.id === "string" ? { id: data.id } : null;
  },

  async countRecentSubmissions(ipHash, sinceMs) {
    const { count, error } = await requireDb()
      .from("submission_log")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", new Date(sinceMs).toISOString());
    if (error) throw new Error(`count submission_log: ${error.message}`);
    return count ?? 0;
  },

  async logSubmission(ipHash) {
    const db = requireDb();
    const { error } = await db.from("submission_log").insert({ ip_hash: ipHash });
    if (error) throw new Error(`insert submission_log: ${error.message}`);
    // Limpieza oportunista (~2 % de las veces) de registros con más de 24 h.
    if (Math.random() < 0.02) {
      const { error: purgeError } = await db.rpc("purge_submission_log");
      if (purgeError) console.warn("[submit-lead] purge_submission_log:", purgeError.message);
    }
  },

  async notify(lead) {
    const results = await sendNotifications(lead, env);
    const { error } = await requireDb().from("leads").update({ notifications: results }).eq("id", lead.id);
    if (error) console.error("[submit-lead] no se pudo guardar el resultado de notificaciones:", error.message);
  },
};

Deno.serve((req: Request) => handleSubmit(req, deps));
