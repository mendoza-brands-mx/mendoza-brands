/**
 * Google Calendar (OAuth 2.0 + Calendar API v3) — sin dependencias.
 * `fetch` y el almacenamiento de tokens se inyectan (probado en Node con mocks).
 *
 * - Renueva el access token automáticamente con el refresh token.
 * - Eventos con id determinista (googleEventId) → reintentar nunca duplica.
 * - Meet: conferenceData.createRequest + conferenceDataVersion=1.
 * - Nunca finge éxito: cualquier fallo devuelve { ok: false, error }.
 */

import { googleEventId } from "./booking-core.ts";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type Env = Record<string, string | undefined>;

export type IntegrationRow = {
  provider: string;
  refresh_token: string | null;
  access_token: string | null;
  token_expires_at: string | null;
  calendar_id: string | null;
  account_email: string | null;
  status: string;
};

export type IntegrationStore = {
  get: () => Promise<IntegrationRow | null>;
  save: (patch: Partial<IntegrationRow>) => Promise<void>;
};

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy",
];

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3";
const TIMEOUT_MS = 8000;

export class GoogleError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export function redactGoogle(text: string, env: Env, extra: (string | null | undefined)[] = []): string {
  let out = text;
  for (const s of [env.GOOGLE_CLIENT_SECRET, ...extra]) {
    if (s && s.length > 6) out = out.split(s).join("***");
  }
  return out.replace(/\s+/g, " ").slice(0, 300);
}

async function timed(f: FetchLike, url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await f(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    const msg = err instanceof Error ? (err.name === "AbortError" ? "timeout" : err.message) : String(err);
    throw new GoogleError(`red: ${msg}`);
  } finally {
    clearTimeout(timer);
  }
}

export function isGoogleConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/** Integración utilizable: credenciales OAuth + refresh token guardado y estado "conectado". */
export function isConnected(row: IntegrationRow | null, env: Env): row is IntegrationRow {
  return Boolean(isGoogleConfigured(env) && row && row.refresh_token && row.status === "conectado");
}

export async function getAccessToken(store: IntegrationStore, env: Env, f: FetchLike, now: number): Promise<{ token: string; calendarId: string }> {
  const row = await store.get();
  if (!isConnected(row, env)) throw new GoogleError("Google no está conectado");
  const calendarId = row.calendar_id || "primary";
  const exp = row.token_expires_at ? Date.parse(row.token_expires_at) : 0;
  if (row.access_token && exp - now > 60_000) return { token: row.access_token, calendarId };

  const res = await timed(f, TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: row.refresh_token ?? "",
      grant_type: "refresh_token",
    }).toString(),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) {
    // invalid_grant = el usuario revocó el acceso: se marca para reconectar.
    if (data.error === "invalid_grant") await store.save({ status: "revocado", access_token: null });
    throw new GoogleError(`token: HTTP ${res.status} ${data.error ?? ""}`.trim(), res.status);
  }
  await store.save({
    access_token: data.access_token,
    token_expires_at: new Date(now + (data.expires_in ?? 3600) * 1000).toISOString(),
  });
  return { token: data.access_token, calendarId };
}

export async function freeBusy(
  store: IntegrationStore,
  env: Env,
  f: FetchLike,
  now: number,
  timeMin: string,
  timeMax: string,
): Promise<{ start_at: string; end_at: string }[]> {
  const { token, calendarId } = await getAccessToken(store, env, f, now);
  const res = await timed(f, `${API}/freeBusy`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ timeMin, timeMax, items: [{ id: calendarId }] }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    calendars?: Record<string, { busy?: { start: string; end: string }[]; errors?: unknown[] }>;
  };
  if (!res.ok) throw new GoogleError(`freeBusy: HTTP ${res.status}`, res.status);
  const cal = data.calendars?.[calendarId] ?? Object.values(data.calendars ?? {})[0];
  if (!cal || (cal.errors && cal.errors.length)) throw new GoogleError("freeBusy: calendario no disponible");
  return (cal.busy ?? []).map((b) => ({ start_at: b.start, end_at: b.end }));
}

export type EventInput = {
  bookingId: string;
  start_at: string;
  end_at: string;
  summary: string;
  description: string;
  attendeeEmail: string;
  attendeeName: string;
  /** true → pide un enlace de Meet. */
  withMeet: boolean;
  timeZone: string;
};

export type EventResult = { ok: true; eventId: string; meetUrl: string | null } | { ok: false; error: string };

function eventBody(e: EventInput) {
  const id = googleEventId(e.bookingId);
  return {
    id,
    summary: e.summary,
    description: e.description,
    start: { dateTime: e.start_at, timeZone: e.timeZone },
    end: { dateTime: e.end_at, timeZone: e.timeZone },
    attendees: [{ email: e.attendeeEmail, displayName: e.attendeeName }],
    reminders: { useDefault: true },
    ...(e.withMeet
      ? { conferenceData: { createRequest: { requestId: `${id}-meet`, conferenceSolutionKey: { type: "hangoutsMeet" } } } }
      : {}),
  };
}

function meetFrom(data: { hangoutLink?: string; conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] } }): string | null {
  if (data.hangoutLink) return data.hangoutLink;
  const ep = data.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video");
  return ep?.uri ?? null;
}

/**
 * Crea el evento (id determinista); si ya existe (409, p. ej. en un reintento)
 * lo actualiza con PATCH. Nunca crea duplicados.
 */
export async function upsertEvent(store: IntegrationStore, env: Env, f: FetchLike, now: number, e: EventInput): Promise<EventResult> {
  try {
    const { token, calendarId } = await getAccessToken(store, env, f, now);
    const body = eventBody(e);
    const base = `${API}/calendars/${encodeURIComponent(calendarId)}/events`;
    const qs = "conferenceDataVersion=1&sendUpdates=all";
    const headers = { "content-type": "application/json", authorization: `Bearer ${token}` };
    let res = await timed(f, `${base}?${qs}`, { method: "POST", headers, body: JSON.stringify(body) });
    if (res.status === 409) {
      const { id: _id, conferenceData: _cd, ...patch } = body as Record<string, unknown>;
      res = await timed(f, `${base}/${body.id}?${qs}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ ...patch, status: "confirmed" }),
      });
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) return { ok: false, error: redactGoogle(`evento: HTTP ${res.status} ${JSON.stringify(data.error ?? "")}`, env, [token]) };
    return { ok: true, eventId: String(data.id ?? body.id), meetUrl: meetFrom(data as never) };
  } catch (err) {
    return { ok: false, error: redactGoogle(err instanceof Error ? err.message : String(err), env) };
  }
}

/** Borra (cancela) el evento. 404/410 cuentan como éxito (ya no existe). */
export async function deleteEvent(store: IntegrationStore, env: Env, f: FetchLike, now: number, eventId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { token, calendarId } = await getAccessToken(store, env, f, now);
    const res = await timed(f, `${API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.ok || res.status === 404 || res.status === 410) return { ok: true };
    return { ok: false, error: `borrar evento: HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: redactGoogle(err instanceof Error ? err.message : String(err), env) };
  }
}

// ---------------------------------------------------------------------------
// OAuth (consentimiento) + state firmado
// ---------------------------------------------------------------------------

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return b64url(new Uint8Array(sig));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const STATE_TTL_MS = 10 * 60 * 1000;

export async function signState(secret: string, userId: string, now: number): Promise<string> {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ u: userId, e: now + STATE_TTL_MS, n: nonce })));
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function verifyState(secret: string, state: string, now: number): Promise<{ userId: string } | null> {
  const [payload, sig] = state.split(".");
  if (!payload || !sig || state.length > 1000) return null;
  if (!timingSafeEqual(await hmac(secret, payload), sig)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { u?: string; e?: number };
    if (typeof data.u !== "string" || typeof data.e !== "number" || data.e < now) return null;
    return { userId: data.u };
  } catch {
    return null;
  }
}

export function authUrl(env: Env, state: string): string {
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: env.GOOGLE_REDIRECT_URI ?? "",
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // garantiza refresh_token aunque ya se hubiera autorizado antes
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p.toString()}`;
}

export async function exchangeCode(
  env: Env,
  f: FetchLike,
  code: string,
): Promise<{ refresh_token: string; access_token: string; expires_in: number; email: string | null; scope: string }> {
  const res = await timed(f, TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: env.GOOGLE_REDIRECT_URI ?? "",
      grant_type: "authorization_code",
    }).toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    refresh_token?: string;
    access_token?: string;
    expires_in?: number;
    id_token?: string;
    scope?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) throw new GoogleError(`intercambio: HTTP ${res.status} ${data.error ?? ""}`.trim(), res.status);
  if (!data.refresh_token) throw new GoogleError("Google no devolvió refresh_token (revoca el acceso en myaccount.google.com y reintenta)");
  let email: string | null = null;
  if (data.id_token) {
    // El id_token llega directo de Google por TLS en esta respuesta: basta decodificarlo.
    try {
      const payload = JSON.parse(new TextDecoder().decode(fromB64url(data.id_token.split(".")[1] ?? ""))) as { email?: string };
      email = typeof payload.email === "string" ? payload.email.slice(0, 254) : null;
    } catch {
      email = null;
    }
  }
  return { refresh_token: data.refresh_token, access_token: data.access_token, expires_in: data.expires_in ?? 3600, email, scope: data.scope ?? "" };
}

export async function revokeToken(f: FetchLike, token: string): Promise<void> {
  try {
    await timed(f, "https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
    });
  } catch {
    /* mejor esfuerzo */
  }
}
