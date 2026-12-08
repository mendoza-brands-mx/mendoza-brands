/**
 * Lógica pura de la Edge Function `google-oauth` (conectar Google Calendar).
 *
 *   POST {action:"start"}       (Authorization: Bearer <JWT admin>) → {ok, url}
 *   GET  ?action=start&token=<JWT admin>                         → 302 a Google
 *   GET  ?code=…&state=…  (o ?error=…)   ← redirección de Google (callback)
 *        → guarda el refresh token en `integrations` y redirige a
 *          `${PUBLIC_SITE_URL}/admin/?google=ok|error`
 *   POST {action:"disconnect"}  (admin) → revoca y borra los tokens
 *
 * state = payload firmado con HMAC-SHA256 (OAUTH_STATE_SECRET), caduca en 10 min.
 * GOOGLE_REDIRECT_URI debe ser exactamente la URL de esta función
 * (https://<ref>.supabase.co/functions/v1/google-oauth) y estar registrada en Google Cloud.
 */

import { authUrl, exchangeCode, revokeToken, signState, verifyState } from "../_shared/google.ts";
import type { FetchLike, IntegrationRow, IntegrationStore } from "../_shared/google.ts";
import { bearer, corsFor, json, siteUrl } from "../_shared/http.ts";
import type { Logger } from "../_shared/http.ts";

export type OAuthDeps = {
  env: Record<string, string | undefined>;
  now: () => number;
  logger?: Logger;
  fetch?: FetchLike;
  verifyAdmin: (jwt: string) => Promise<{ user_id: string; email: string | null } | null>;
  integration: IntegrationStore;
  /** Inserta o reemplaza la fila provider='google'. */
  upsertIntegration: (row: Partial<IntegrationRow> & { provider: "google"; connected_by?: string | null }) => Promise<void>;
};

function configured(env: OAuthDeps["env"]): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI && env.OAUTH_STATE_SECRET);
}

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
}

function back(deps: OAuthDeps, result: "ok" | "error", reason?: string): Response {
  const site = siteUrl(deps.env);
  const qs = `google=${result}${reason ? `&reason=${encodeURIComponent(reason)}` : ""}`;
  if (!site) {
    return new Response(
      result === "ok" ? "Google conectado. Ya puedes cerrar esta pestaña." : `No se pudo conectar Google (${reason ?? "error"}).`,
      { status: result === "ok" ? 200 : 400, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }
  return redirect(`${site}/admin/?${qs}`);
}

async function admin(deps: OAuthDeps, jwt: string | null, log: Logger) {
  if (!jwt) return null;
  try {
    return await deps.verifyAdmin(jwt);
  } catch (e) {
    log.error("[google-oauth] verifyAdmin:", e);
    return null;
  }
}

export async function handleOAuth(req: Request, deps: OAuthDeps): Promise<Response> {
  const log = deps.logger ?? console;
  const cors = corsFor(req, deps.env, log, "GET, POST, OPTIONS", "google-oauth");
  if (!cors.allowed) return json(403, { ok: false, error: "Origen no permitido." }, cors.headers);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors.headers });
  const url = new URL(req.url);
  const now = deps.now();
  const f: FetchLike = deps.fetch ?? ((i, init) => fetch(i, init));

  try {
    if (req.method === "GET") {
      const p = url.searchParams;
      // --- Callback de Google ---
      if (p.has("code") || p.has("error")) {
        if (!configured(deps.env)) return back(deps, "error", "no_configurado");
        if (p.get("error")) return back(deps, "error", p.get("error")!.slice(0, 60));
        const st = await verifyState(deps.env.OAUTH_STATE_SECRET!, p.get("state") ?? "", now);
        if (!st) return back(deps, "error", "state_invalido");
        try {
          const tok = await exchangeCode(deps.env, f, p.get("code") ?? "");
          await deps.upsertIntegration({
            provider: "google",
            refresh_token: tok.refresh_token,
            access_token: tok.access_token,
            token_expires_at: new Date(now + tok.expires_in * 1000).toISOString(),
            account_email: tok.email,
            calendar_id: "primary",
            status: "conectado",
            connected_by: st.userId,
          });
          return back(deps, "ok");
        } catch (e) {
          log.error("[google-oauth] intercambio de código falló:", e instanceof Error ? e.message : e);
          return back(deps, "error", "intercambio");
        }
      }
      // --- Inicio con token en la URL (alternativa al POST) ---
      if (p.get("action") === "start") {
        if (!configured(deps.env)) return back(deps, "error", "no_configurado");
        const a = await admin(deps, p.get("token") ?? bearer(req), log);
        if (!a) return json(401, { ok: false, error: "No autorizado." }, cors.headers);
        return redirect(authUrl(deps.env, await signState(deps.env.OAUTH_STATE_SECRET!, a.user_id, now)));
      }
      return json(400, { ok: false, error: "Acción no reconocida." }, cors.headers);
    }

    if (req.method !== "POST") return json(405, { ok: false, error: "Método no permitido." }, cors.headers);
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return json(400, { ok: false, error: "No pudimos leer los datos enviados." }, cors.headers);
    }
    const a = await admin(deps, bearer(req), log);
    if (!a) return json(401, { ok: false, error: "No autorizado." }, cors.headers);

    if (body.action === "start") {
      if (!configured(deps.env)) {
        return json(503, { ok: false, error: "Faltan GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI u OAUTH_STATE_SECRET en los secretos de la función." }, cors.headers);
      }
      return json(200, { ok: true, url: authUrl(deps.env, await signState(deps.env.OAUTH_STATE_SECRET!, a.user_id, now)) }, cors.headers);
    }
    if (body.action === "disconnect") {
      const row = await deps.integration.get();
      if (row?.refresh_token) await revokeToken(f, row.refresh_token);
      await deps.upsertIntegration({
        provider: "google",
        refresh_token: null,
        access_token: null,
        token_expires_at: null,
        status: "desconectado",
        connected_by: a.user_id,
      });
      return json(200, { ok: true }, cors.headers);
    }
    return json(400, { ok: false, error: "Acción no reconocida." }, cors.headers);
  } catch (e) {
    log.error("[google-oauth] error inesperado:", e);
    return json(500, { ok: false, error: "Error inesperado." }, cors.headers);
  }
}
