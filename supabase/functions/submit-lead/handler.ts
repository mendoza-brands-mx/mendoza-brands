/**
 * Lógica pura de la Edge Function `submit-lead`.
 *
 * No usa APIs de Deno ni de Supabase: todo lo externo llega en `deps`, así que
 * se prueba en Node con mocks (`node scripts/test-handler.ts`).
 *
 * Flujo:
 *   CORS → método → content-type/tamaño → JSON → honeypot / tiempo de llenado
 *   → límite por IP → Turnstile (opcional) → validación → log → insert
 *   → notificaciones en segundo plano → 201.
 *
 * ANTI-BOT (honeypot y envío demasiado rápido): se responde 200 {ok:true}
 * SIN guardar nada. Es intencional y estándar: si respondiéramos con error,
 * el bot sabría que fue detectado y ajustaría su comportamiento.
 */

import { deriveSource, validateLead } from "../_shared/lead-validation.ts";
import type { CleanLead } from "../_shared/lead-validation.ts";

export const MAX_BODY_BYTES = 10 * 1024;
export const RATE_LIMIT_MAX = 5;
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const MIN_FILL_MS = 3000;

/** Fila que se inserta en `public.leads` (columnas de la migración). */
export type LeadRow = {
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string | null;
  message: string | null;
  status: "nuevo";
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
  consent: true;
  consent_at: string;
  ip_hash: string;
  user_agent: string | null;
  notifications: Record<string, unknown>;
};

export type Logger = Pick<Console, "info" | "warn" | "error">;

export type HandlerDeps = {
  /** Inserta y devuelve la fila creada (al menos `id`), o null si no se insertó. */
  insertLead: (row: LeadRow) => Promise<{ id: string } | null>;
  /** Cuenta envíos de ese ipHash desde `sinceMs` (epoch ms). */
  countRecentSubmissions: (ipHash: string, sinceMs: number) => Promise<number>;
  logSubmission: (ipHash: string) => Promise<void>;
  /** Envía notificaciones y guarda el resultado en leads.notifications. */
  notify: (lead: LeadRow & { id: string }) => Promise<void>;
  env: Record<string, string | undefined>;
  now: () => number;
  /** EdgeRuntime.waitUntil si existe; si no, se espera la promesa. */
  waitUntil?: (p: Promise<unknown>) => void;
  /** Para verificar Turnstile (por defecto el fetch global). */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  logger?: Logger;
};

const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type";

function parseOrigins(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

type CorsDecision = { allowed: boolean; headers: Record<string, string> };

function corsFor(req: Request, deps: HandlerDeps, log: Logger): CorsDecision {
  const origin = req.headers.get("origin");
  const allowed = parseOrigins(deps.env.ALLOWED_ORIGINS);
  const base: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowed.length === 0) {
    log.warn("[submit-lead] ALLOWED_ORIGINS vacío: CORS abierto (*). Solo aceptable en desarrollo.");
    return { allowed: true, headers: { ...base, "Access-Control-Allow-Origin": "*" } };
  }
  // Sin cabecera Origin = petición que no viene de un navegador (curl, servidor).
  // CORS no aplica; el límite por IP y la validación siguen protegiendo.
  if (!origin) return { allowed: true, headers: base };
  if (allowed.includes(origin)) {
    return { allowed: true, headers: { ...base, "Access-Control-Allow-Origin": origin } };
  }
  return { allowed: false, headers: base };
}

function json(status: number, body: unknown, headers: Record<string, string>, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      ...extra,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function clientIp(req: Request): string {
  const h = req.headers;
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return h.get("x-real-ip")?.trim() || "unknown";
}

export async function hashIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyTurnstile(
  token: string,
  ip: string,
  secret: string,
  f: NonNullable<HandlerDeps["fetch"]>,
): Promise<boolean> {
  const form = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "unknown") form.set("remoteip", ip);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await f("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } finally {
    clearTimeout(timer);
  }
}

function buildRow(lead: CleanLead, ipHash: string, userAgent: string | null, nowMs: number): LeadRow {
  const a = lead.attribution;
  return {
    full_name: lead.full_name,
    company: lead.company,
    email: lead.email,
    phone: lead.phone,
    city: lead.city,
    service_type: lead.service_type,
    budget: lead.budget,
    message: lead.message,
    status: "nuevo",
    source: deriveSource(a),
    utm_source: a.utm_source ?? null,
    utm_medium: a.utm_medium ?? null,
    utm_campaign: a.utm_campaign ?? null,
    utm_term: a.utm_term ?? null,
    utm_content: a.utm_content ?? null,
    gclid: a.gclid ?? null,
    fbclid: a.fbclid ?? null,
    referrer: a.referrer ?? null,
    landing_page: a.landing_page ?? null,
    consent: true,
    consent_at: new Date(nowMs).toISOString(),
    ip_hash: ipHash,
    user_agent: userAgent ? userAgent.slice(0, 500) : null,
    notifications: { status: "pending" },
  };
}

const MSG = {
  forbiddenOrigin: "Origen no permitido.",
  method: "Método no permitido. Usa POST.",
  contentType: "El contenido debe ser JSON.",
  tooLarge: "La solicitud es demasiado grande.",
  badJson: "No pudimos leer los datos enviados.",
  rateLimited:
    "Has enviado demasiadas solicitudes en poco tiempo. Espera un momento o escríbenos por WhatsApp.",
  turnstileMissing: "Completa la verificación anti-spam e intenta de nuevo.",
  turnstileFailed: "No pudimos verificar que eres una persona. Recarga la página e intenta de nuevo.",
  turnstileError: "No pudimos completar la verificación anti-spam. Intenta de nuevo en unos minutos.",
  invalid: "Revisa los campos marcados.",
  saveFailed:
    "No pudimos guardar tu solicitud. Intenta de nuevo en unos minutos o escríbenos por WhatsApp.",
} as const;

export async function handleSubmit(req: Request, deps: HandlerDeps): Promise<Response> {
  const log: Logger = deps.logger ?? console;
  const cors = corsFor(req, deps, log);

  if (!cors.allowed) {
    return json(403, { ok: false, error: MSG.forbiddenOrigin }, cors.headers);
  }
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors.headers });
  }
  if (req.method !== "POST") {
    return json(405, { ok: false, error: MSG.method }, cors.headers, { Allow: "POST, OPTIONS" });
  }

  const ctype = req.headers.get("content-type") ?? "";
  if (!ctype.toLowerCase().includes("application/json")) {
    return json(415, { ok: false, error: MSG.contentType }, cors.headers);
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return json(413, { ok: false, error: MSG.tooLarge }, cors.headers);
  }

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return json(400, { ok: false, error: MSG.badJson }, cors.headers);
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    return json(413, { ok: false, error: MSG.tooLarge }, cors.headers);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { ok: false, error: MSG.badJson }, cors.headers);
  }

  const now = deps.now();

  // --- Anti-bot silencioso (ver comentario al inicio del archivo) ---
  if (typeof body.website === "string" ? body.website.trim() !== "" : body.website != null) {
    log.info("[submit-lead] honeypot activado; se descarta sin guardar.");
    return json(200, { ok: true }, cors.headers);
  }
  if (typeof body.started_at === "number" && Number.isFinite(body.started_at)) {
    const elapsed = now - body.started_at;
    // elapsed < 0 indica reloj del cliente adelantado: no se castiga.
    if (elapsed >= 0 && elapsed < MIN_FILL_MS) {
      log.info(`[submit-lead] envío demasiado rápido (${elapsed} ms); se descarta sin guardar.`);
      return json(200, { ok: true }, cors.headers);
    }
  }

  // --- Límite por IP ---
  const ip = clientIp(req);
  const salt = deps.env.IP_HASH_SALT ?? "";
  if (!salt) log.warn("[submit-lead] IP_HASH_SALT no configurado: el hash de IP es menos privado.");
  const ipHash = await hashIp(ip, salt);
  try {
    const count = await deps.countRecentSubmissions(ipHash, now - RATE_LIMIT_WINDOW_MS);
    if (count >= RATE_LIMIT_MAX) {
      return json(429, { ok: false, error: MSG.rateLimited }, cors.headers, { "Retry-After": "3600" });
    }
  } catch (err) {
    // Se prefiere no perder prospectos reales si falla el conteo (fail-open).
    log.error("[submit-lead] no se pudo consultar el límite de envíos:", err);
  }

  // --- Turnstile (opcional) ---
  const turnstileSecret = deps.env.TURNSTILE_SECRET_KEY;
  if (turnstileSecret) {
    const token = typeof body.turnstile_token === "string" ? body.turnstile_token.trim() : "";
    if (!token || token.length > 2048) {
      return json(400, { ok: false, error: MSG.turnstileMissing }, cors.headers);
    }
    try {
      const ok = await verifyTurnstile(token, ip, turnstileSecret, deps.fetch ?? ((i, init) => fetch(i, init)));
      if (!ok) return json(403, { ok: false, error: MSG.turnstileFailed }, cors.headers);
    } catch (err) {
      log.error("[submit-lead] error verificando Turnstile:", err);
      return json(503, { ok: false, error: MSG.turnstileError }, cors.headers);
    }
  }

  // --- Validación ---
  const result = validateLead(body);
  if (!result.ok) {
    return json(422, { ok: false, error: MSG.invalid, errors: result.errors }, cors.headers);
  }

  // Cuenta el intento para el límite aunque luego falle el insert.
  try {
    await deps.logSubmission(ipHash);
  } catch (err) {
    log.error("[submit-lead] no se pudo registrar el envío:", err);
  }

  // --- Guardado ---
  const row = buildRow(result.data, ipHash, req.headers.get("user-agent"), now);
  let inserted: { id: string } | null = null;
  try {
    inserted = await deps.insertLead(row);
  } catch (err) {
    log.error("[submit-lead] error al insertar:", err);
    inserted = null;
  }
  if (!inserted || typeof inserted.id !== "string" || !inserted.id) {
    return json(500, { ok: false, error: MSG.saveFailed }, cors.headers);
  }

  // --- Notificaciones (nunca bloquean ni invalidan el guardado) ---
  const task = Promise.resolve()
    .then(() => deps.notify({ ...row, id: inserted!.id }))
    .catch((err) => log.error("[submit-lead] error en notificaciones:", err));
  if (deps.waitUntil) deps.waitUntil(task);
  else await task;

  return json(201, { ok: true, id: inserted.id }, cors.headers);
}
