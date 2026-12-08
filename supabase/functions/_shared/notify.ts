/**
 * Notificaciones de prospectos nuevos — Telegram, correo (Resend) y WhatsApp Cloud API.
 *
 * - Sin dependencias ni APIs de Deno: recibe `env` y `fetch` inyectados
 *   (se prueba en Node con mocks).
 * - Un canal sin credenciales queda "disabled"; NUNCA se simula un éxito.
 * - Cada canal tiene timeout y su fallo no afecta a los demás ni al guardado del lead.
 * - Resultado por canal: "sent" | "failed: <motivo>" | "disabled".
 */

import { BUDGET_RANGES, SERVICE_TYPES, labelFor } from "./lead-validation.ts";

export type ChannelResult = "sent" | "disabled" | `failed: ${string}`;

export type NotifyResults = {
  telegram: ChannelResult;
  email: ChannelResult;
  whatsapp: ChannelResult;
  at: string;
};

export type NotifyLead = {
  id: string;
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string | null;
  message: string | null;
  source: string;
  utm_campaign?: string | null;
  created_at?: string;
};

export type Env = Record<string, string | undefined>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;

// ---------------------------------------------------------------------------
// Escapes
// ---------------------------------------------------------------------------

export function escapeHtml(v: string): string {
  return v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * WhatsApp interpreta *negrita*, _cursiva_, ~tachado~ y `código` y no tiene
 * carácter de escape: sustituimos esos símbolos por equivalentes visuales.
 */
export function escapeWhatsApp(v: string): string {
  return v.replace(/\*/g, "∗").replace(/_/g, "ˍ").replace(/~/g, "∼").replace(/`/g, "ʼ");
}

/** Parámetros de plantilla de WhatsApp: sin saltos/tabs ni >4 espacios seguidos. */
function templateParam(v: string): string {
  return escapeWhatsApp(v).replace(/[\n\r\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200) || "-";
}

/** Elimina secretos de cualquier texto de error antes de guardarlo. */
function redact(text: string, env: Env): string {
  let out = text;
  for (const k of ["TELEGRAM_BOT_TOKEN", "RESEND_API_KEY", "WHATSAPP_TOKEN"]) {
    const secret = env[k];
    if (secret && secret.length > 4) out = out.split(secret).join("***");
  }
  return out.replace(/\s+/g, " ").slice(0, 200);
}

async function fetchWithTimeout(fetchImpl: FetchLike, url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function runChannel(env: Env, fn: () => Promise<Response>): Promise<ChannelResult> {
  try {
    const res = await fn();
    if (res.ok) return "sent";
    let body = "";
    try {
      body = await res.text();
    } catch {
      /* ignore */
    }
    return `failed: ${redact(`HTTP ${res.status} ${body}`, env)}`;
  } catch (err) {
    const msg = err instanceof Error ? (err.name === "AbortError" ? "timeout" : err.message) : String(err);
    return `failed: ${redact(msg || "error de red", env)}`;
  }
}

// ---------------------------------------------------------------------------
// Contenido
// ---------------------------------------------------------------------------

function fields(lead: NotifyLead): [string, string][] {
  return [
    ["Nombre", lead.full_name],
    ["Empresa", lead.company],
    ["Teléfono", lead.phone],
    ["Correo", lead.email],
    ["Ciudad", lead.city],
    ["Servicio", labelFor(SERVICE_TYPES, lead.service_type)],
    ["Presupuesto", labelFor(BUDGET_RANGES, lead.budget) || "—"],
    ["Fuente", lead.source + (lead.utm_campaign ? ` (${lead.utm_campaign})` : "")],
  ];
}

export function buildTelegramText(lead: NotifyLead): string {
  const lines = ["<b>🎨 Nuevo prospecto</b>", ""];
  for (const [k, v] of fields(lead)) lines.push(`<b>${escapeHtml(k)}:</b> ${escapeHtml(v)}`);
  if (lead.message) lines.push("", `<b>Mensaje:</b>`, escapeHtml(lead.message.slice(0, 1000)));
  lines.push("", `<code>${escapeHtml(lead.id)}</code>`);
  return lines.join("\n");
}

export function buildEmailHtml(lead: NotifyLead): string {
  const rows = fields(lead)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#555"><strong>${escapeHtml(k)}</strong></td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  const msg = lead.message
    ? `<p style="margin-top:16px"><strong>Mensaje:</strong><br>${escapeHtml(lead.message).replace(/\n/g, "<br>")}</p>`
    : "";
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111"><h2 style="margin:0 0 12px">Nuevo prospecto</h2><table>${rows}</table>${msg}<p style="color:#888;font-size:12px;margin-top:16px">ID: ${escapeHtml(lead.id)}</p></div>`;
}

export function buildPlainText(lead: NotifyLead): string {
  const lines = ["Nuevo prospecto", ""];
  for (const [k, v] of fields(lead)) lines.push(`${k}: ${v}`);
  if (lead.message) lines.push("", "Mensaje:", lead.message);
  lines.push("", `ID: ${lead.id}`);
  return lines.join("\n");
}

function buildWhatsAppText(lead: NotifyLead): string {
  const lines = ["Nuevo prospecto", ""];
  for (const [k, v] of fields(lead)) lines.push(`${k}: ${escapeWhatsApp(v)}`);
  if (lead.message) lines.push("", `Mensaje: ${escapeWhatsApp(lead.message.slice(0, 600))}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Canales
// ---------------------------------------------------------------------------

function sendTelegram(lead: NotifyLead, env: Env, f: FetchLike): Promise<ChannelResult> | ChannelResult {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return "disabled";
  return runChannel(env, () =>
    fetchWithTimeout(f, `https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: buildTelegramText(lead),
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    }),
  );
}

function sendEmail(lead: NotifyLead, env: Env, f: FetchLike): Promise<ChannelResult> | ChannelResult {
  const key = env.RESEND_API_KEY;
  const to = (env.NOTIFY_EMAIL_TO ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const from = env.NOTIFY_EMAIL_FROM;
  if (!key || !from || to.length === 0) return "disabled";
  const subject = `Nuevo prospecto: ${lead.full_name} (${lead.company})`.replace(/[\r\n]+/g, " ").slice(0, 150);
  return runChannel(env, () =>
    fetchWithTimeout(f, "https://api.resend.com/emails", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        from,
        to,
        subject,
        html: buildEmailHtml(lead),
        text: buildPlainText(lead),
        reply_to: lead.email,
      }),
    }),
  );
}

function sendWhatsApp(lead: NotifyLead, env: Env, f: FetchLike): Promise<ChannelResult> | ChannelResult {
  const token = env.WHATSAPP_TOKEN;
  const phoneId = env.WHATSAPP_PHONE_NUMBER_ID;
  const to = (env.WHATSAPP_NOTIFY_TO ?? "").replace(/\D/g, "");
  if (!token || !phoneId || !to) return "disabled";
  const version = env.WHATSAPP_API_VERSION || "v21.0";
  const template = env.WHATSAPP_TEMPLATE;

  // Con plantilla aprobada (recomendado): 4 variables en el cuerpo:
  // {{1}} nombre, {{2}} empresa, {{3}} teléfono, {{4}} ciudad · servicio.
  // Sin plantilla: mensaje de texto libre (Meta solo lo entrega si el número
  // destino escribió al número de empresa en las últimas 24 h).
  const payload = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: env.WHATSAPP_TEMPLATE_LANG || "es_MX" },
          components: [
            {
              type: "body",
              parameters: [
                lead.full_name,
                lead.company,
                lead.phone,
                `${lead.city} · ${labelFor(SERVICE_TYPES, lead.service_type)}`,
              ].map((text) => ({ type: "text", text: templateParam(text) })),
            },
          ],
        },
      }
    : {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { preview_url: false, body: buildWhatsAppText(lead) },
      };

  return runChannel(env, () =>
    fetchWithTimeout(f, `https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),
  );
}

/** Envía por todos los canales configurados, en paralelo. Nunca lanza. */
export async function sendNotifications(
  lead: NotifyLead,
  env: Env,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<NotifyResults> {
  const safe = async (fn: () => Promise<ChannelResult> | ChannelResult): Promise<ChannelResult> => {
    try {
      return await fn();
    } catch (err) {
      return `failed: ${redact(err instanceof Error ? err.message : String(err), env)}`;
    }
  };
  const [telegram, email, whatsapp] = await Promise.all([
    safe(() => sendTelegram(lead, env, fetchImpl)),
    safe(() => sendEmail(lead, env, fetchImpl)),
    safe(() => sendWhatsApp(lead, env, fetchImpl)),
  ]);
  return { telegram, email, whatsapp, at: new Date().toISOString() };
}
