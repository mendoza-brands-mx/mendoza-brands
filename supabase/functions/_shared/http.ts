/**
 * Utilidades HTTP compartidas por las Edge Functions de reservas (sin dependencias).
 */

export type Logger = Pick<Console, "info" | "warn" | "error">;
export type Env = Record<string, string | undefined>;

const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type, x-cron-secret";

export function parseOrigins(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export type CorsDecision = { allowed: boolean; headers: Record<string, string> };

export function corsFor(req: Request, env: Env, log: Logger, methods: string, tag: string): CorsDecision {
  const origin = req.headers.get("origin");
  const allowed = parseOrigins(env.ALLOWED_ORIGINS);
  const base: Record<string, string> = {
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowed.length === 0) {
    log.warn(`[${tag}] ALLOWED_ORIGINS vacío: CORS abierto (*). Solo aceptable en desarrollo.`);
    return { allowed: true, headers: { ...base, "Access-Control-Allow-Origin": "*" } };
  }
  if (!origin) return { allowed: true, headers: base };
  if (allowed.includes(origin)) return { allowed: true, headers: { ...base, "Access-Control-Allow-Origin": origin } };
  return { allowed: false, headers: base };
}

export function json(status: number, body: unknown, headers: Record<string, string> = {}, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, ...extra, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function clientIp(req: Request): string {
  const h = req.headers;
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const first = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (first) return first;
  return h.get("x-real-ip")?.trim() || "unknown";
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function hashIp(ip: string, salt: string): Promise<string> {
  return sha256Hex(`${salt}:${ip}`);
}

/** Token de gestión: 32 bytes aleatorios en base64url (43 caracteres). */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function bearer(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

export function siteUrl(env: Env): string {
  return (env.PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
}
