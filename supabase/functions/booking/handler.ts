/**
 * Lógica pura de la Edge Function `booking` (reservas tipo Calendly).
 * Sin APIs de Deno/Supabase: todo lo externo llega en `deps` (probado en Node).
 *
 * Rutas públicas:
 *   GET  ?action=availability&from=YYYY-MM-DD&to=YYYY-MM-DD&tz=IANA
 *   GET  ?action=manage&t=<token>
 *   POST {action:"create", ...BookingInput}
 *   POST {action:"cancel", t, reason?}
 *   POST {action:"reschedule", t, start_at, timezone}
 * Rutas admin (Authorization: Bearer <JWT de un usuario en admin_users>):
 *   POST {action:"admin_cancel", id, reason?}
 *   POST {action:"admin_reschedule", id, start_at, timezone?}
 *   POST {action:"retry_sync", id?}
 *   POST {action:"admin_status"}
 *
 * ANTI-BOT (honeypot `hp` o envío en < 3 s): 200 {ok:true, booking:null} SIN
 * guardar (igual que submit-lead: el bot no se entera). El cliente
 * (booking-api.ts) trata `booking:null` como error genérico, nunca como reserva.
 */

import {
  ACTIVE_STATUSES,
  GOALS,
  MAX_RANGE_DAYS,
  addDays,
  canChange,
  daysBetween,
  generateSlots,
  googleEventId,
  isSlotAvailable,
  isValidDate,
  isValidTimeZone,
  publicSettings,
  validateBooking,
  zonedToUtc,
} from "../_shared/booking-core.ts";
import type { Block, BookingPublic, BookingSettings, BookingStatus, Busy, WeeklyRule } from "../_shared/booking-core.ts";
import { deriveSource, labelFor } from "../_shared/lead-validation.ts";
import { channelReadiness, sendBookingNotifications } from "../_shared/booking-notify.ts";
import type { BookingNotifyKind, NotifyBooking } from "../_shared/booking-notify.ts";
import { deleteEvent, freeBusy, isConnected, upsertEvent } from "../_shared/google.ts";
import type { FetchLike, IntegrationStore } from "../_shared/google.ts";
import { TOKEN_RE, bearer, clientIp, corsFor, hashIp, json, randomToken, sha256Hex, siteUrl } from "../_shared/http.ts";
import type { Logger } from "../_shared/http.ts";

export const MAX_BODY_BYTES = 10 * 1024;
export const RATE_LIMIT_MAX = 5;
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
export const MIN_FILL_MS = 3000;

export type Actor = "visitante" | "admin" | "sistema";

export type BookingRecord = {
  id: string;
  lead_id: string;
  created_at: string;
  start_at: string;
  end_at: string;
  timezone: string;
  status: BookingStatus;
  meeting_url: string | null;
  google_event_id: string | null;
  google_sync_status: string;
  google_sync_error: string | null;
  source: string;
  utm_campaign: string | null;
  goal: string | null;
  business_url: string | null;
  cancel_reason: string | null;
  reminder_24h_sent_at: string | null;
  reminder_1h_sent_at: string | null;
  lead: {
    full_name: string;
    company: string;
    email: string;
    phone: string;
    city: string;
    service_type: string;
    budget: string | null;
  };
};

export type Config = { settings: BookingSettings; rules: WeeklyRule[]; blocks: Block[] };

export type LeadInsert = Record<string, unknown> & { full_name: string; email: string; status: "reunion_agendada" };
export type BookingInsert = Record<string, unknown> & { start_at: string; end_at: string; manage_token_hash: string };

export type BookingPatch = Partial<
  Pick<BookingRecord, "meeting_url" | "google_event_id" | "google_sync_status" | "google_sync_error"> & {
    notifications: Record<string, unknown>;
  }
>;

export class SlotTakenError extends Error {
  constructor() {
    super("slot_taken");
  }
}
export class NotFoundError extends Error {
  constructor() {
    super("not_found");
  }
}

export type BookingDeps = {
  env: Record<string, string | undefined>;
  now: () => number;
  waitUntil?: (p: Promise<unknown>) => void;
  logger?: Logger;
  fetch?: FetchLike;
  loadConfig: () => Promise<Config>;
  /** Reservas activas que se solapan con [fromIso, toIso), opcionalmente excluyendo una. */
  listBusy: (fromIso: string, toIso: string, excludeId?: string) => Promise<Busy[]>;
  countRecentSubmissions: (ipHash: string, sinceMs: number) => Promise<number>;
  logSubmission: (ipHash: string) => Promise<void>;
  /** RPC create_booking (una transacción lead + reserva). Lanza SlotTakenError si choca. */
  createBooking: (lead: LeadInsert, booking: BookingInsert) => Promise<{ booking_id: string; lead_id: string }>;
  /** RPC reschedule_booking. Lanza SlotTakenError / NotFoundError. */
  rescheduleBooking: (id: string, startIso: string, endIso: string, timezone: string, actor: Actor) => Promise<void>;
  /** RPC cancel_booking. Lanza NotFoundError si no está activa. */
  cancelBooking: (id: string, reason: string | null, actor: Actor) => Promise<void>;
  getBookingByTokenHash: (hash: string) => Promise<BookingRecord | null>;
  getBookingById: (id: string) => Promise<BookingRecord | null>;
  listFailedSync: (limit: number) => Promise<BookingRecord[]>;
  updateBooking: (id: string, patch: BookingPatch) => Promise<void>;
  logEvent: (bookingId: string, action: string, actor: Actor, detail: Record<string, unknown>) => Promise<void>;
  verifyAdmin: (jwt: string) => Promise<{ user_id: string; email: string | null } | null>;
  integration: IntegrationStore;
};

const MSG = {
  forbiddenOrigin: "Origen no permitido.",
  method: "Método no permitido.",
  contentType: "El contenido debe ser JSON.",
  tooLarge: "La solicitud es demasiado grande.",
  badJson: "No pudimos leer los datos enviados.",
  badAction: "Acción no reconocida.",
  badRange: "Rango de fechas inválido.",
  rateLimited: "Has hecho demasiadas solicitudes en poco tiempo. Espera un momento o escríbenos por WhatsApp.",
  invalid: "Revisa los campos marcados.",
  slotTaken: "Ese horario ya no está disponible. Elige otro, por favor.",
  notFound: "No encontramos esa reserva. Revisa el enlace de tu correo.",
  tooLateChange: "Esta reserva ya no se puede cambiar en línea. Escríbenos por WhatsApp y con gusto te ayudamos.",
  tooLateCancel: "Esta reserva ya no se puede cancelar en línea. Escríbenos por WhatsApp.",
  server: "No pudimos completar la operación. Intenta de nuevo en unos minutos o escríbenos por WhatsApp.",
  unauthorized: "No autorizado.",
} as const;

type Ctx = { req: Request; deps: BookingDeps; log: Logger; cors: Record<string, string>; now: number; url: URL };

function err(ctx: Ctx, status: number, error: string, code?: string, extra?: Record<string, unknown>, headers?: Record<string, string>) {
  return json(status, { ok: false, error, ...(code ? { code } : {}), ...extra }, ctx.cors, headers);
}

function f(deps: BookingDeps): FetchLike {
  return deps.fetch ?? ((i, init) => fetch(i, init));
}

export function toPublic(b: BookingRecord, s: BookingSettings): BookingPublic {
  return {
    id: b.id,
    start_at: new Date(b.start_at).toISOString(),
    end_at: new Date(b.end_at).toISOString(),
    timezone: b.timezone,
    duration_min: Math.round((Date.parse(b.end_at) - Date.parse(b.start_at)) / 60000),
    status: b.status,
    meeting_mode: s.meeting_mode,
    meeting_url: b.meeting_url,
    full_name: b.lead.full_name,
    google_synced: b.google_sync_status === "sincronizado",
  };
}

function isActive(status: string): boolean {
  return (ACTIVE_STATUSES as readonly string[]).includes(status);
}

// ---------------------------------------------------------------------------
// Busy (BD + Google)
// ---------------------------------------------------------------------------

async function collectBusy(ctx: Ctx, fromMs: number, toMs: number, exclude?: BookingRecord): Promise<Busy[]> {
  const fromIso = new Date(fromMs).toISOString();
  const toIso = new Date(toMs).toISOString();
  const busy = await ctx.deps.listBusy(fromIso, toIso, exclude?.id);
  try {
    const row = await ctx.deps.integration.get();
    if (isConnected(row, ctx.deps.env)) {
      let g = await freeBusy(ctx.deps.integration, ctx.deps.env, f(ctx.deps), ctx.now, fromIso, toIso);
      if (exclude) {
        // El evento propio de la reserva que se reprograma no debe bloquearse a sí mismo.
        const s = Date.parse(exclude.start_at);
        const e = Date.parse(exclude.end_at);
        g = g.filter((b) => !(Date.parse(b.start_at) === s && Date.parse(b.end_at) === e));
      }
      busy.push(...g);
    }
  } catch (e) {
    // Sin fingir: se usa solo la BD y se registra el incidente.
    ctx.log.error("[booking] Google freeBusy falló; se usa solo la base de datos:", e instanceof Error ? e.message : e);
  }
  return busy;
}

// ---------------------------------------------------------------------------
// Google + notificaciones
// ---------------------------------------------------------------------------

function eventDescription(b: BookingRecord): string {
  return [
    "Asesoría gratuita de marketing para tu negocio de pintura.",
    "",
    `Nombre: ${b.lead.full_name}`,
    `Empresa: ${b.lead.company}`,
    `Teléfono: ${b.lead.phone}`,
    `Ciudad: ${b.lead.city}`,
    b.goal ? `Objetivo: ${labelFor(GOALS, b.goal)}` : "",
    b.business_url ? `Negocio: ${b.business_url}` : "",
  ]
    .filter((l, i) => l !== "" || i === 1)
    .join("\n");
}

/** Crea/actualiza el evento de Google y guarda el resultado. Devuelve la reserva actualizada. */
async function syncUpsert(ctx: Ctx, b: BookingRecord, s: BookingSettings, actor: Actor): Promise<BookingRecord> {
  const { deps } = ctx;
  const fallback = s.meeting_url_fallback || null;
  let row = null;
  try {
    row = await deps.integration.get();
  } catch (e) {
    ctx.log.error("[booking] no se pudo leer la integración de Google:", e);
  }
  if (!isConnected(row, deps.env)) {
    const patch: BookingPatch = { google_sync_status: "desactivado", google_sync_error: null, meeting_url: b.meeting_url ?? fallback };
    await deps.updateBooking(b.id, patch).catch((e) => ctx.log.error("[booking] updateBooking:", e));
    return { ...b, ...patch } as BookingRecord;
  }
  const res = await upsertEvent(deps.integration, deps.env, f(deps), ctx.now, {
    bookingId: b.id,
    start_at: new Date(b.start_at).toISOString(),
    end_at: new Date(b.end_at).toISOString(),
    summary: `Asesoría: ${b.lead.full_name} (${b.lead.company})`.slice(0, 200),
    description: eventDescription(b),
    attendeeEmail: b.lead.email,
    attendeeName: b.lead.full_name,
    withMeet: !fallback || /meet/i.test(s.meeting_mode),
    timeZone: s.admin_timezone,
  });
  let patch: BookingPatch;
  if (res.ok) {
    patch = {
      google_event_id: res.eventId,
      google_sync_status: "sincronizado",
      google_sync_error: null,
      meeting_url: res.meetUrl ?? b.meeting_url ?? fallback,
    };
    await deps.logEvent(b.id, "google_sync_ok", actor, { event_id: res.eventId }).catch(() => {});
  } else {
    patch = { google_sync_status: "fallido", google_sync_error: res.error, meeting_url: b.meeting_url ?? fallback };
    await deps.logEvent(b.id, "google_sync_fallido", actor, { error: res.error }).catch(() => {});
    ctx.log.error(`[booking] sincronización con Google falló (${b.id}): ${res.error}`);
  }
  await deps.updateBooking(b.id, patch).catch((e) => ctx.log.error("[booking] updateBooking:", e));
  return { ...b, ...patch } as BookingRecord;
}

async function syncDelete(ctx: Ctx, b: BookingRecord, actor: Actor): Promise<void> {
  const { deps } = ctx;
  if (b.google_sync_status === "desactivado" && !b.google_event_id) return;
  try {
    const row = await deps.integration.get();
    if (!isConnected(row, deps.env)) return;
  } catch {
    return;
  }
  const r = await deleteEvent(deps.integration, deps.env, f(deps), ctx.now, b.google_event_id || googleEventId(b.id));
  if (r.ok) {
    await deps.logEvent(b.id, "google_sync_ok", actor, { deleted: true }).catch(() => {});
  } else {
    await deps.updateBooking(b.id, { google_sync_status: "fallido", google_sync_error: r.error ?? "error" }).catch(() => {});
    await deps.logEvent(b.id, "google_sync_fallido", actor, { error: r.error, deleted: false }).catch(() => {});
  }
}

export function notifyPayload(b: BookingRecord, s: BookingSettings, manageUrl: string | null): NotifyBooking {
  return {
    id: b.id,
    start_at: new Date(b.start_at).toISOString(),
    end_at: new Date(b.end_at).toISOString(),
    timezone: b.timezone,
    admin_timezone: s.admin_timezone,
    meeting_mode: s.meeting_mode,
    meeting_url: b.meeting_url,
    full_name: b.lead.full_name,
    company: b.lead.company,
    email: b.lead.email,
    phone: b.lead.phone,
    city: b.lead.city,
    service_type: b.lead.service_type,
    budget: b.lead.budget,
    goal: b.goal,
    business_url: b.business_url,
    source: b.source,
    utm_campaign: b.utm_campaign,
    manage_url: manageUrl,
    cancel_reason: b.cancel_reason,
  };
}

function manageUrlFor(ctx: Ctx, token: string | null): string | null {
  const site = siteUrl(ctx.deps.env);
  return site && token ? `${site}/reserva/?t=${token}` : null;
}

async function notifyLater(ctx: Ctx, kind: BookingNotifyKind, b: BookingRecord, s: BookingSettings, manageUrl: string | null, actor: Actor): Promise<void> {
  const { deps } = ctx;
  const task = Promise.resolve()
    .then(async () => {
      const results = await sendBookingNotifications(kind, notifyPayload(b, s, manageUrl), s.notifications, deps.env, f(deps), new Date(ctx.now).toISOString());
      await deps.updateBooking(b.id, { notifications: { [kind]: results } });
      await deps.logEvent(b.id, "notificacion", actor, { kind, results });
    })
    .catch((e) => ctx.log.error("[booking] error en notificaciones:", e));
  if (deps.waitUntil) deps.waitUntil(task);
  else await task;
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

async function availability(ctx: Ctx): Promise<Response> {
  const p = ctx.url.searchParams;
  const from = p.get("from") ?? "";
  const to = p.get("to") ?? "";
  const tz = p.get("tz") ?? "";
  if (!isValidDate(from) || !isValidDate(to) || to < from || daysBetween(from, to) >= MAX_RANGE_DAYS) {
    return err(ctx, 400, MSG.badRange, "validation");
  }
  if (!isValidTimeZone(tz)) return err(ctx, 400, "Zona horaria inválida.", "validation");
  const cfg = await ctx.deps.loadConfig();
  const fromMs = zonedToUtc(from, 0, tz) - 86_400_000;
  const toMs = zonedToUtc(addDays(to, 1), 0, tz) + 86_400_000;
  const busy = await collectBusy(ctx, fromMs, toMs);
  const days = generateSlots({ ...cfg, busy, from, to, tz, now: ctx.now });
  return json(200, { ok: true, settings: publicSettings(cfg.settings, false), days }, ctx.cors);
}

async function slotIsFree(ctx: Ctx, cfg: Config, startIso: string, exclude?: BookingRecord, ignoreNotice = false): Promise<boolean> {
  const ms = Date.parse(startIso);
  // Primero sin consultar busy: descarta horarios fuera de reglas sin tocar Google.
  if (!isSlotAvailable({ ...cfg, now: ctx.now, start_at: startIso, ignoreNotice })) return false;
  const pad = (cfg.settings.duration_min + cfg.settings.buffer_min + 1) * 60_000;
  const busy = await collectBusy(ctx, ms - pad, ms + pad, exclude);
  return isSlotAvailable({ ...cfg, busy, now: ctx.now, start_at: startIso, ignoreNotice });
}

async function create(ctx: Ctx, body: Record<string, unknown>): Promise<Response> {
  const { deps, log, now } = ctx;

  if (typeof body.hp === "string" ? body.hp.trim() !== "" : body.hp != null) {
    log.info("[booking] honeypot activado; se descarta sin guardar.");
    return json(200, { ok: true, booking: null }, ctx.cors);
  }
  if (typeof body.started_at === "number" && Number.isFinite(body.started_at)) {
    const elapsed = now - body.started_at;
    if (elapsed >= 0 && elapsed < MIN_FILL_MS) {
      log.info(`[booking] envío demasiado rápido (${elapsed} ms); se descarta sin guardar.`);
      return json(200, { ok: true, booking: null }, ctx.cors);
    }
  }

  const ip = clientIp(ctx.req);
  const salt = deps.env.IP_HASH_SALT ?? "";
  if (!salt) log.warn("[booking] IP_HASH_SALT no configurado.");
  const ipHash = await hashIp(ip, salt);
  try {
    if ((await deps.countRecentSubmissions(ipHash, now - RATE_LIMIT_WINDOW_MS)) >= RATE_LIMIT_MAX) {
      return err(ctx, 429, MSG.rateLimited, "rate_limited", undefined, { "Retry-After": "3600" });
    }
  } catch (e) {
    log.error("[booking] no se pudo consultar el límite:", e);
  }

  const v = validateBooking(body);
  if (!v.ok) return err(ctx, 422, MSG.invalid, "validation", { errors: v.errors });
  const data = v.data;

  try {
    await deps.logSubmission(ipHash);
  } catch (e) {
    log.error("[booking] no se pudo registrar el envío:", e);
  }

  const cfg = await deps.loadConfig();
  const s = cfg.settings;
  if (!(await slotIsFree(ctx, cfg, data.start_at))) return err(ctx, 409, MSG.slotTaken, "slot_taken");

  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const a = data.lead.attribution;
  const startMs = Date.parse(data.start_at);
  const endIso = new Date(startMs + s.duration_min * 60_000).toISOString();
  const source = deriveSource(a);
  const attr = {
    utm_source: a.utm_source ?? null,
    utm_medium: a.utm_medium ?? null,
    utm_campaign: a.utm_campaign ?? null,
    utm_term: a.utm_term ?? null,
    utm_content: a.utm_content ?? null,
    gclid: a.gclid ?? null,
    fbclid: a.fbclid ?? null,
    referrer: a.referrer ?? null,
    landing_page: a.landing_page ?? null,
  };
  const consentAt = new Date(now).toISOString();
  const message = [
    "Asesoría agendada desde el sitio.",
    data.goal ? `Objetivo: ${labelFor(GOALS, data.goal)}` : "",
    data.business_url ? `Negocio: ${data.business_url}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 1000);
  const ua = ctx.req.headers.get("user-agent");

  const leadRow: LeadInsert = {
    full_name: data.lead.full_name,
    company: data.lead.company,
    email: data.lead.email,
    phone: data.lead.phone,
    city: data.lead.city,
    service_type: data.lead.service_type,
    budget: data.lead.budget,
    message,
    status: "reunion_agendada",
    source,
    ...attr,
    consent: true,
    consent_at: consentAt,
    ip_hash: ipHash,
    user_agent: ua ? ua.slice(0, 500) : null,
  };
  const bookingRow: BookingInsert = {
    start_at: data.start_at,
    end_at: endIso,
    timezone: data.timezone,
    manage_token_hash: tokenHash,
    source,
    ...attr,
    consent: true,
    consent_at: consentAt,
    goal: data.goal,
    business_url: data.business_url,
    google_sync_status: "pendiente",
  };

  let ids: { booking_id: string; lead_id: string };
  try {
    ids = await deps.createBooking(leadRow, bookingRow);
  } catch (e) {
    if (e instanceof SlotTakenError) return err(ctx, 409, MSG.slotTaken, "slot_taken");
    log.error("[booking] error al guardar la reserva:", e);
    return err(ctx, 500, MSG.server, "server");
  }
  if (!ids || typeof ids.booking_id !== "string" || !ids.booking_id) return err(ctx, 500, MSG.server, "server");

  let record: BookingRecord = {
    id: ids.booking_id,
    lead_id: ids.lead_id,
    created_at: consentAt,
    start_at: data.start_at,
    end_at: endIso,
    timezone: data.timezone,
    status: "confirmada",
    meeting_url: null,
    google_event_id: null,
    google_sync_status: "pendiente",
    google_sync_error: null,
    source,
    utm_campaign: attr.utm_campaign,
    goal: data.goal,
    business_url: data.business_url,
    cancel_reason: null,
    reminder_24h_sent_at: null,
    reminder_1h_sent_at: null,
    lead: {
      full_name: data.lead.full_name,
      company: data.lead.company,
      email: data.lead.email,
      phone: data.lead.phone,
      city: data.lead.city,
      service_type: data.lead.service_type,
      budget: data.lead.budget,
    },
  };

  // La reserva YA está guardada: un fallo de Google solo queda registrado.
  try {
    record = await syncUpsert(ctx, record, s, "sistema");
  } catch (e) {
    log.error("[booking] sync Google:", e);
  }

  await notifyLater(ctx, "creada", record, s, manageUrlFor(ctx, token), "sistema");
  return json(201, { ok: true, booking: toPublic(record, s), manage_token: token }, ctx.cors);
}

async function byToken(ctx: Ctx, t: unknown): Promise<BookingRecord | null> {
  if (typeof t !== "string" || !TOKEN_RE.test(t)) return null;
  return ctx.deps.getBookingByTokenHash(await sha256Hex(t));
}

async function manage(ctx: Ctx): Promise<Response> {
  const b = await byToken(ctx, ctx.url.searchParams.get("t"));
  if (!b) return err(ctx, 404, MSG.notFound, "not_found");
  const { settings } = await ctx.deps.loadConfig();
  return json(200, { ok: true, booking: toPublic(b, settings), can_change: canChange(b.status, b.start_at, ctx.now, settings.min_notice_hours) }, ctx.cors);
}

function cleanReason(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const r = v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);
  return r || null;
}

async function doCancel(ctx: Ctx, b: BookingRecord, reason: string | null, actor: Actor, manageUrl: string | null): Promise<Response> {
  const { settings } = await ctx.deps.loadConfig();
  try {
    await ctx.deps.cancelBooking(b.id, reason, actor);
  } catch (e) {
    if (e instanceof NotFoundError) return err(ctx, 409, MSG.tooLateCancel, "too_late");
    ctx.log.error("[booking] cancelar:", e);
    return err(ctx, 500, MSG.server, "server");
  }
  const updated: BookingRecord = { ...b, status: "cancelada", cancel_reason: reason };
  await syncDelete(ctx, updated, actor);
  await notifyLater(ctx, "cancelada", updated, settings, manageUrl, actor);
  return json(200, { ok: true, booking: toPublic(updated, settings) }, ctx.cors);
}

async function cancel(ctx: Ctx, body: Record<string, unknown>): Promise<Response> {
  const b = await byToken(ctx, body.t);
  if (!b) return err(ctx, 404, MSG.notFound, "not_found");
  if (!isActive(b.status) || Date.parse(b.start_at) <= ctx.now) return err(ctx, 409, MSG.tooLateCancel, "too_late");
  return doCancel(ctx, b, cleanReason(body.reason), "visitante", null);
}

async function doReschedule(
  ctx: Ctx,
  b: BookingRecord,
  startRaw: unknown,
  tzRaw: unknown,
  actor: Actor,
  manageUrl: string | null,
): Promise<Response> {
  const startMs = typeof startRaw === "string" && startRaw.length <= 40 ? Date.parse(startRaw) : NaN;
  const tz = typeof tzRaw === "string" && isValidTimeZone(tzRaw) ? tzRaw : actor === "admin" ? b.timezone : "";
  const errors: Record<string, string> = {};
  if (!Number.isFinite(startMs)) errors.start_at = "Elige un horario válido.";
  if (!tz) errors.timezone = "Zona horaria inválida.";
  if (Object.keys(errors).length) return err(ctx, 422, MSG.invalid, "validation", { errors });

  const cfg = await ctx.deps.loadConfig();
  const s = cfg.settings;
  const startIso = new Date(startMs).toISOString();
  if (startMs === Date.parse(b.start_at)) {
    return json(200, { ok: true, booking: toPublic(b, s) }, ctx.cors);
  }
  if (!(await slotIsFree(ctx, cfg, startIso, b, actor === "admin"))) return err(ctx, 409, MSG.slotTaken, "slot_taken");
  const endIso = new Date(startMs + s.duration_min * 60_000).toISOString();
  try {
    await ctx.deps.rescheduleBooking(b.id, startIso, endIso, tz, actor);
  } catch (e) {
    if (e instanceof SlotTakenError) return err(ctx, 409, MSG.slotTaken, "slot_taken");
    if (e instanceof NotFoundError) return err(ctx, 409, MSG.tooLateChange, "too_late");
    ctx.log.error("[booking] reprogramar:", e);
    return err(ctx, 500, MSG.server, "server");
  }
  let updated: BookingRecord = {
    ...b,
    start_at: startIso,
    end_at: endIso,
    timezone: tz,
    status: "reprogramada",
    reminder_1h_sent_at: null,
    reminder_24h_sent_at: null,
  };
  try {
    updated = await syncUpsert(ctx, updated, s, actor);
  } catch (e) {
    ctx.log.error("[booking] sync Google:", e);
  }
  await notifyLater(ctx, "reprogramada", updated, s, manageUrl, actor);
  return json(200, { ok: true, booking: toPublic(updated, s) }, ctx.cors);
}

async function reschedule(ctx: Ctx, body: Record<string, unknown>): Promise<Response> {
  const b = await byToken(ctx, body.t);
  if (!b) return err(ctx, 404, MSG.notFound, "not_found");
  const { settings } = await ctx.deps.loadConfig();
  if (!canChange(b.status, b.start_at, ctx.now, settings.min_notice_hours)) return err(ctx, 409, MSG.tooLateChange, "too_late");
  return doReschedule(ctx, b, body.start_at, body.timezone, "visitante", manageUrlFor(ctx, String(body.t)));
}

// --- Admin -----------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireAdmin(ctx: Ctx): Promise<{ user_id: string; email: string | null } | null> {
  const jwt = bearer(ctx.req);
  if (!jwt) return null;
  try {
    return await ctx.deps.verifyAdmin(jwt);
  } catch (e) {
    ctx.log.error("[booking] verifyAdmin:", e);
    return null;
  }
}

async function adminRoute(ctx: Ctx, action: string, body: Record<string, unknown>): Promise<Response> {
  const admin = await requireAdmin(ctx);
  if (!admin) return err(ctx, 401, MSG.unauthorized);

  if (action === "admin_status") {
    return json(200, { ok: true, channels: channelReadiness(ctx.deps.env) }, ctx.cors);
  }

  if (action === "retry_sync") {
    const { settings } = await ctx.deps.loadConfig();
    let list: BookingRecord[];
    if (body.id !== undefined) {
      if (typeof body.id !== "string" || !UUID_RE.test(body.id)) return err(ctx, 422, MSG.invalid, "validation");
      const one = await ctx.deps.getBookingById(body.id);
      if (!one) return err(ctx, 404, MSG.notFound, "not_found");
      list = [one];
    } else {
      list = await ctx.deps.listFailedSync(20);
    }
    const results: { id: string; google_sync_status: string; error?: string | null }[] = [];
    for (const b of list) {
      if (isActive(b.status)) {
        const u = await syncUpsert(ctx, b, settings, "admin");
        results.push({ id: b.id, google_sync_status: u.google_sync_status, error: u.google_sync_error });
      } else if (b.status === "cancelada") {
        await syncDelete(ctx, b, "admin");
        results.push({ id: b.id, google_sync_status: "cancelada" });
      } else {
        results.push({ id: b.id, google_sync_status: b.google_sync_status });
      }
    }
    return json(200, { ok: true, results }, ctx.cors);
  }

  if (typeof body.id !== "string" || !UUID_RE.test(body.id)) return err(ctx, 422, MSG.invalid, "validation", { errors: { id: "ID inválido." } });
  const b = await ctx.deps.getBookingById(body.id);
  if (!b) return err(ctx, 404, MSG.notFound, "not_found");

  if (action === "admin_cancel") {
    if (!isActive(b.status)) return err(ctx, 409, "La reserva ya no está activa.", "too_late");
    return doCancel(ctx, b, cleanReason(body.reason), "admin", null);
  }
  // admin_reschedule: ignora la anticipación mínima, respeta reglas, bloqueos y choques.
  if (!isActive(b.status)) return err(ctx, 409, "La reserva ya no está activa.", "too_late");
  return doReschedule(ctx, b, body.start_at, body.timezone, "admin", null);
}

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------

const ADMIN_ACTIONS = new Set(["admin_cancel", "admin_reschedule", "retry_sync", "admin_status"]);

export async function handleBooking(req: Request, deps: BookingDeps): Promise<Response> {
  const log: Logger = deps.logger ?? console;
  const cors = corsFor(req, deps.env, log, "GET, POST, OPTIONS", "booking");
  const ctx: Ctx = { req, deps, log, cors: cors.headers, now: deps.now(), url: new URL(req.url) };

  if (!cors.allowed) return err(ctx, 403, MSG.forbiddenOrigin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors.headers });

  try {
    if (req.method === "GET") {
      const action = ctx.url.searchParams.get("action");
      if (action === "availability") return await availability(ctx);
      if (action === "manage") return await manage(ctx);
      return err(ctx, 400, MSG.badAction);
    }
    if (req.method !== "POST") return err(ctx, 405, MSG.method, undefined, undefined, { Allow: "GET, POST, OPTIONS" });

    const ctype = req.headers.get("content-type") ?? "";
    if (!ctype.toLowerCase().includes("application/json")) return err(ctx, 415, MSG.contentType);
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return err(ctx, 413, MSG.tooLarge);
    const raw = await req.text().catch(() => null);
    if (raw === null) return err(ctx, 400, MSG.badJson);
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return err(ctx, 413, MSG.tooLarge);
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("no es objeto");
      body = parsed as Record<string, unknown>;
    } catch {
      return err(ctx, 400, MSG.badJson);
    }

    const action = typeof body.action === "string" ? body.action : "";
    if (action === "create") return await create(ctx, body);
    if (action === "cancel") return await cancel(ctx, body);
    if (action === "reschedule") return await reschedule(ctx, body);
    if (ADMIN_ACTIONS.has(action)) return await adminRoute(ctx, action, body);
    return err(ctx, 400, MSG.badAction);
  } catch (e) {
    log.error("[booking] error inesperado:", e);
    return err(ctx, 500, MSG.server, "server");
  }
}
