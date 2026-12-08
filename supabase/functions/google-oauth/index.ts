/**
 * Edge Function `google-oauth`: conecta/desconecta Google Calendar desde /admin.
 * Lógica en ./handler.ts.
 *
 * Despliegue:  npx supabase functions deploy google-oauth --no-verify-jwt
 * (Google redirige al navegador SIN cabecera Authorization: por eso verify_jwt=false;
 *  la autorización se valida dentro con el JWT del admin y el state firmado).
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { handleOAuth } from "./handler.ts";
import type { OAuthDeps } from "./handler.ts";
import { integrationStore, verifyAdmin } from "../_shared/db.ts";

const KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ALLOWED_ORIGINS",
  "PUBLIC_SITE_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REDIRECT_URI",
  "OAUTH_STATE_SECRET",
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

const deps: OAuthDeps = {
  env,
  now: () => Date.now(),
  integration: supabase ? integrationStore(supabase) : { get: async () => null, save: async () => {} },
  verifyAdmin: (jwt) => verifyAdmin(db(), jwt),
  async upsertIntegration(row) {
    const { error } = await db().from("integrations").upsert(row, { onConflict: "provider" });
    if (error) throw new Error(`integrations upsert: ${error.message}`);
  },
};

Deno.serve((req: Request) => handleOAuth(req, deps));
