/**
 * Notificaciones de reservas: admin (Telegram / correo / WhatsApp) y prospecto
 * (correo con .ics adjunto vía Resend). Sin dependencias; `env` y `fetch` inyectados.
 *
 * Resultado por canal:
 *   "enviado" | "desactivado" (faltan credenciales) | "apagado" (toggle en ajustes)
 *   | "fallido: <motivo>"
 * NUNCA se simula un éxito; un fallo no afecta a la reserva ni a otros canales.
 */

import { BUDGET_RANGES, SERVICE_TYPES, labelFor } from "./lead-validation.ts";
import { GOALS, formatInTz } from "./booking-core.ts";
import type { NotificationToggles } from "./booking-core.ts";
import { escapeHtml, escapeWhatsApp } from "./notify.ts";

export type BookingNotifyKind = "creada" | "reprogramada" | "cancelada" | "recordatorio_24h" | "recordatorio_1h";
export type BookingChannelResult = "enviado" | "desactivado" | "apagado" | `fallido: ${string}`;
export type BookingNotifyResults = Record<string, BookingChannelResult | string>;

export type NotifyBooking = {
  id: string;
  start_at: string;
  end_at: string;
  /** Zona del visitante (para el correo del prospecto). */
  timezone: string;
  /** Zona administrativa (para los avisos al admin). */
  admin_timezone: string;
  meeting_mode: string;
  meeting_url: string | null;
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string | null;
  goal: string | null;
  business_url: string | null;
  source: string;
  utm_campaign: string | null;
  /** `${PUBLIC_SITE_URL}/reserva/?t=<token>` o null si no hay token/URL. */
  manage_url: string | null;
  cancel_reason?: string | null;
};

type Env = Record<string, string | undefined>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;

const TITLES: Record<BookingNotifyKind, string> = {
  creada: "Nueva asesoría agendada",
  reprogramada: "Asesoría reprogramada",
  cancelada: "Asesoría cancelada",
  recordatorio_24h: "Recordatorio: asesoría mañana",
  recordatorio_1h: "Recordatorio: asesoría en 1 hora",
};

function redact(text: string, env: Env): string {
  let out = text;
  for (const k of ["TELEGRAM_BOT_TOKEN", "RESEND_API_KEY", "WHATSAPP_TOKEN"]) {
    const s = env[k];
    if (s && s.length > 4) out = out.split(s).join("***");
  }
  return out.replace(/\s+/g, " ").slice(0, 200);
}

async function run(env: Env, f: FetchLike, url: string, init: RequestInit): Promise<BookingChannelResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await f(url, { ...init, signal: ctrl.signal });
    if (res.ok) return "enviado";
    const body = await res.text().catch(() => "");
    return `fallido: ${redact(`HTTP ${res.status} ${body}`, env)}`;
  } catch (err) {
    const msg = err instanceof Error ? (err.name === "AbortError" ? "timeout" : err.message) : String(err);
    return `fallido: ${redact(msg || "error de red", env)}`;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Contenido
// ---------------------------------------------------------------------------

function adminFields(b: NotifyBooking): [string, string][] {
  return [
    ["Fecha", formatInTz(b.start_at, b.admin_timezone)],
    ["Nombre", b.full_name],
    ["Empresa", b.company],
    ["Teléfono", b.phone],
    ["Correo", b.email],
    ["Ciudad", b.city],
    ["Servicio", labelFor(SERVICE_TYPES, b.service_type)],
    ["Presupuesto", labelFor(BUDGET_RANGES, b.budget) || "—"],
    ["Objetivo", labelFor(GOALS, b.goal) || "—"],
    ["Negocio", b.business_url || "—"],
    ["Fuente", b.source + (b.utm_campaign ? ` (${b.utm_campaign})` : "")],
    ["Enlace", b.meeting_url || "—"],
  ];
}

export function buildAdminTelegram(kind: BookingNotifyKind, b: NotifyBooking): string {
  const lines = [`<b>📅 ${escapeHtml(TITLES[kind])}</b>`, ""];
  for (const [k, v] of adminFields(b)) lines.push(`<b>${escapeHtml(k)}:</b> ${escapeHtml(v)}`);
  if (kind === "cancelada" && b.cancel_reason) lines.push("", `<b>Motivo:</b> ${escapeHtml(b.cancel_reason)}`);
  lines.push("", `<code>${escapeHtml(b.id)}</code>`);
  return lines.join("\n");
}

function adminText(kind: BookingNotifyKind, b: NotifyBooking): string {
  const lines = [TITLES[kind], ""];
  for (const [k, v] of adminFields(b)) lines.push(`${k}: ${v}`);
  if (kind === "cancelada" && b.cancel_reason) lines.push("", `Motivo: ${b.cancel_reason}`);
  lines.push("", `ID: ${b.id}`);
  return lines.join("\n");
}

function adminHtml(kind: BookingNotifyKind, b: NotifyBooking): string {
  const rows = adminFields(b)
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#555"><strong>${escapeHtml(k)}</strong></td><td>${escapeHtml(v)}</td></tr>`)
    .join("");
  const reason = kind === "cancelada" && b.cancel_reason ? `<p><strong>Motivo:</strong> ${escapeHtml(b.cancel_reason)}</p>` : "";
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111"><h2 style="margin:0 0 12px">${escapeHtml(TITLES[kind])}</h2><table>${rows}</table>${reason}<p style="color:#888;font-size:12px">ID: ${escapeHtml(b.id)}</p></div>`;
}

const PROSPECT_INTRO: Record<BookingNotifyKind, string> = {
  creada: "Tu asesoría gratuita quedó agendada.",
  reprogramada: "Tu asesoría gratuita se reprogramó. Este es el nuevo horario.",
  cancelada: "Tu asesoría fue cancelada. Si quieres, puedes agendar otro horario cuando gustes.",
  recordatorio_24h: "Te recordamos tu asesoría gratuita de mañana.",
  recordatorio_1h: "Tu asesoría gratuita empieza en 1 hora.",
};

export function buildProspectEmail(kind: BookingNotifyKind, b: NotifyBooking): { subject: string; html: string; text: string } {
  const when = formatInTz(b.start_at, b.timezone);
  const first = b.full_name.split(" ")[0] ?? b.full_name;
  const subject = `${TITLES[kind].replace("Nueva asesoría agendada", "Asesoría confirmada")}: ${when}`.replace(/[\r\n]+/g, " ").slice(0, 150);
  const meet = kind !== "cancelada" && b.meeting_url;
  const html = [
    `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">`,
    `<p>Hola ${escapeHtml(first)},</p>`,
    `<p>${escapeHtml(PROSPECT_INTRO[kind])}</p>`,
    `<p><strong>Fecha:</strong> ${escapeHtml(when)} (${escapeHtml(b.timezone)})<br><strong>Modalidad:</strong> ${escapeHtml(b.meeting_mode)}</p>`,
    meet ? `<p><a href="${escapeHtml(b.meeting_url!)}" style="background:#2563FF;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Entrar a la videollamada</a></p>` : "",
    kind !== "cancelada" && b.manage_url
      ? `<p style="font-size:13px;color:#555">¿Necesitas cambiar el horario o cancelar? <a href="${escapeHtml(b.manage_url)}">Administra tu reserva aquí</a>.</p>`
      : "",
    `</div>`,
  ].join("");
  const text = [
    `Hola ${first},`,
    "",
    PROSPECT_INTRO[kind],
    "",
    `Fecha: ${when} (${b.timezone})`,
    `Modalidad: ${b.meeting_mode}`,
    meet ? `Enlace: ${b.meeting_url}` : "",
    kind !== "cancelada" && b.manage_url ? `Cambiar o cancelar: ${b.manage_url}` : "",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
  return { subject, html, text };
}

function icsDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsEscape(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Archivo .ics (iCalendar) para "Agregar a mi calendario". */
export function buildIcs(b: NotifyBooking, nowIso: string, summary = "Asesoría gratuita de marketing"): string {
  const desc = [b.meeting_mode, b.meeting_url ? `Enlace: ${b.meeting_url}` : "", b.manage_url ? `Cambiar o cancelar: ${b.manage_url}` : ""]
    .filter(Boolean)
    .join("\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//pintores-web//reservas//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${b.id}@pintores-web`,
    `DTSTAMP:${icsDate(nowIso)}`,
    `DTSTART:${icsDate(b.start_at)}`,
    `DTEND:${icsDate(b.end_at)}`,
    `SUMMARY:${icsEscape(summary)}`,
    `DESCRIPTION:${icsEscape(desc)}`,
    b.meeting_url ? `LOCATION:${icsEscape(b.meeting_url)}` : "",
    b.meeting_url ? `URL:${icsEscape(b.meeting_url)}` : "",
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n") + "\r\n";
}

function base64Utf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// ---------------------------------------------------------------------------
// Canales
// ---------------------------------------------------------------------------

function telegram(text: string, env: Env, f: FetchLike): Promise<BookingChannelResult> | BookingChannelResult {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return "desactivado";
  return run(env, f, `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
}

function resend(env: Env, f: FetchLike, payload: Record<string, unknown>): Promise<BookingChannelResult> {
  return run(env, f, "https://api.resend.com/emails", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.RESEND_API_KEY}` },
    body: JSON.stringify(payload),
  });
}

function adminEmail(kind: BookingNotifyKind, b: NotifyBooking, env: Env, f: FetchLike) {
  const to = (env.NOTIFY_EMAIL_TO ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL_FROM || to.length === 0) return "desactivado" as const;
  return resend(env, f, {
    from: env.NOTIFY_EMAIL_FROM,
    to,
    subject: `${TITLES[kind]}: ${b.full_name} (${b.company})`.replace(/[\r\n]+/g, " ").slice(0, 150),
    html: adminHtml(kind, b),
    text: adminText(kind, b),
    reply_to: b.email,
  });
}

function adminWhatsApp(kind: BookingNotifyKind, b: NotifyBooking, env: Env, f: FetchLike) {
  const to = (env.WHATSAPP_NOTIFY_TO ?? "").replace(/\D/g, "");
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID || !to) return "desactivado" as const;
  const version = env.WHATSAPP_API_VERSION || "v21.0";
  const template = env.WHATSAPP_BOOKING_TEMPLATE;
  const when = formatInTz(b.start_at, b.admin_timezone);
  const param = (v: string) => ({ type: "text", text: escapeWhatsApp(v).replace(/[\n\r\t]+/g, " ").replace(/ {2,}/g, " ").slice(0, 200) || "-" });
  const payload = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: env.WHATSAPP_TEMPLATE_LANG || "es_MX" },
          // {{1}} tipo de aviso, {{2}} nombre · empresa, {{3}} fecha, {{4}} teléfono
          components: [{ type: "body", parameters: [TITLES[kind], `${b.full_name} · ${b.company}`, when, b.phone].map(param) }],
        },
      }
    : {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { preview_url: false, body: adminText(kind, b).split("\n").map(escapeWhatsApp).join("\n") },
      };
  return run(env, f, `https://graph.facebook.com/${version}/${encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
    body: JSON.stringify(payload),
  });
}

function prospectEmail(kind: BookingNotifyKind, b: NotifyBooking, env: Env, f: FetchLike, nowIso: string) {
  const from = env.BOOKING_EMAIL_FROM || env.NOTIFY_EMAIL_FROM;
  if (!env.RESEND_API_KEY || !from) return "desactivado" as const;
  const { subject, html, text } = buildProspectEmail(kind, b);
  const attach = kind === "creada" || kind === "reprogramada";
  return resend(env, f, {
    from,
    to: [b.email],
    subject,
    html,
    text,
    ...(env.BOOKING_REPLY_TO ? { reply_to: env.BOOKING_REPLY_TO } : {}),
    ...(attach ? { attachments: [{ filename: "asesoria.ics", content: base64Utf8(buildIcs(b, nowIso)) }] } : {}),
  });
}

/**
 * Envía los avisos correspondientes a `kind`, respetando los toggles de ajustes.
 * - creada / reprogramada / cancelada: admin (telegram, email, whatsapp) + prospecto (email).
 * - recordatorio_24h / recordatorio_1h: prospecto (email) + admin (telegram).
 * Nunca lanza.
 */
export async function sendBookingNotifications(
  kind: BookingNotifyKind,
  b: NotifyBooking,
  toggles: NotificationToggles,
  env: Env,
  fetchImpl: FetchLike = (i, init) => fetch(i, init),
  nowIso: string = new Date().toISOString(),
): Promise<BookingNotifyResults> {
  const safe = async (on: boolean, fn: () => Promise<BookingChannelResult> | BookingChannelResult): Promise<BookingChannelResult> => {
    if (!on) return "apagado";
    try {
      return await fn();
    } catch (err) {
      return `fallido: ${redact(err instanceof Error ? err.message : String(err), env)}`;
    }
  };
  const reminder = kind === "recordatorio_24h" || kind === "recordatorio_1h";
  const reminderOn = kind === "recordatorio_24h" ? toggles.reminder_24h : kind === "recordatorio_1h" ? toggles.reminder_1h : true;

  if (reminder) {
    const [prospect_email, admin_telegram] = await Promise.all([
      safe(reminderOn && toggles.prospect_email, () => prospectEmail(kind, b, env, fetchImpl, nowIso)),
      safe(reminderOn && toggles.admin_telegram, () => telegram(buildAdminTelegram(kind, b), env, fetchImpl)),
    ]);
    return { prospect_email, admin_telegram, at: nowIso };
  }

  const [admin_telegram, admin_email, admin_whatsapp, prospect_email] = await Promise.all([
    safe(toggles.admin_telegram, () => telegram(buildAdminTelegram(kind, b), env, fetchImpl)),
    safe(toggles.admin_email, () => adminEmail(kind, b, env, fetchImpl)),
    safe(toggles.admin_whatsapp, () => adminWhatsApp(kind, b, env, fetchImpl)),
    safe(toggles.prospect_email, () => prospectEmail(kind, b, env, fetchImpl, nowIso)),
  ]);
  return { admin_telegram, admin_email, admin_whatsapp, prospect_email, at: nowIso };
}

/** Qué canales tienen credenciales (sin revelar valores). */
export function channelReadiness(env: Env): Record<string, boolean> {
  return {
    admin_telegram: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
    admin_email: Boolean(env.RESEND_API_KEY && env.NOTIFY_EMAIL_FROM && env.NOTIFY_EMAIL_TO),
    admin_whatsapp: Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_NOTIFY_TO),
    prospect_email: Boolean(env.RESEND_API_KEY && (env.BOOKING_EMAIL_FROM || env.NOTIFY_EMAIL_FROM)),
    google_oauth: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI && env.OAUTH_STATE_SECRET),
    public_site_url: Boolean(env.PUBLIC_SITE_URL),
    cron_secret: Boolean(env.CRON_SECRET),
  };
}
