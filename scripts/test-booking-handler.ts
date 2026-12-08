// Pruebas de las Edge Functions de reservas (handlers puros) con mocks:
// booking, booking-reminders y google-oauth.
// Uso: node scripts/test-booking-handler.ts
import { handleBooking, NotFoundError, SlotTakenError, RATE_LIMIT_MAX } from "../supabase/functions/booking/handler.ts";
import type { BookingDeps, BookingRecord, BookingInsert, LeadInsert } from "../supabase/functions/booking/handler.ts";
import { handleReminders } from "../supabase/functions/booking-reminders/handler.ts";
import { handleOAuth } from "../supabase/functions/google-oauth/handler.ts";
import { DEFAULT_RULES, DEFAULT_SETTINGS, googleEventId } from "../supabase/functions/_shared/booking-core.ts";
import type { BookingSettings, WeeklyRule, Block } from "../supabase/functions/_shared/booking-core.ts";
import { sha256Hex } from "../supabase/functions/_shared/http.ts";
import { signState } from "../supabase/functions/_shared/google.ts";
import type { IntegrationRow } from "../supabase/functions/_shared/google.ts";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra: unknown = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}`, extra);
  }
}

const NOW = Date.parse("2026-12-07T15:00:00Z"); // lunes 08:00 Hermosillo
const SLOT = "2026-12-08T16:00:00.000Z"; // martes 09:00 Hermosillo
const SLOT2 = "2026-12-08T17:00:00.000Z"; // martes 10:00
const ORIGIN = "https://www.pintores.mx";
const silent = { info() {}, warn() {}, error() {} };
const BASE = "https://x.supabase.co/functions/v1/booking";

type Stored = BookingRecord & { manage_token_hash: string; notifications: Record<string, unknown>; lead_row: LeadInsert; booking_row: BookingInsert };

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** Google Calendar falso: guarda eventos por id (como Google: id repetido → 409). */
function googleMock(opts: { failEvents?: boolean; failFreeBusy?: boolean; busy?: { start: string; end: string }[] } = {}) {
  const events = new Map<string, Record<string, unknown>>();
  const calls: { method: string; url: string; body: unknown }[] = [];
  const fetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? "GET";
    let body: unknown = init?.body;
    try {
      body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
    } catch {
      /* form */
    }
    calls.push({ method, url, body });
    if (url === "https://oauth2.googleapis.com/token") return jsonRes(200, { access_token: "at-nuevo", expires_in: 3600 });
    if (url.endsWith("/freeBusy")) {
      if (opts.failFreeBusy) return jsonRes(500, { error: "boom" });
      return jsonRes(200, { calendars: { primary: { busy: opts.busy ?? [] } } });
    }
    const m = /\/events(?:\/([^?]+))?\?/.exec(url);
    if (m) {
      if (opts.failEvents) return jsonRes(500, { error: { message: "backendError" } });
      const b = body as Record<string, unknown>;
      if (method === "POST") {
        const id = String(b.id);
        if (events.has(id)) return jsonRes(409, { error: { message: "duplicate" } });
        events.set(id, b);
        return jsonRes(200, { id, hangoutLink: "https://meet.google.com/abc-defg-hij" });
      }
      if (method === "PATCH") {
        const id = decodeURIComponent(m[1]);
        events.set(id, { ...events.get(id), ...b });
        return jsonRes(200, { id, hangoutLink: "https://meet.google.com/abc-defg-hij" });
      }
      if (method === "DELETE") {
        events.delete(decodeURIComponent(m[1]));
        return new Response(null, { status: 204 });
      }
    }
    return jsonRes(599, { error: `inesperado ${url}` });
  };
  return { fetch, events, calls };
}

type World = {
  deps: BookingDeps;
  bookings: Map<string, Stored>;
  events: { id: string; action: string; actor: string; detail: Record<string, unknown> }[];
  submissions: string[];
  integration: IntegrationRow | null;
  google: ReturnType<typeof googleMock>;
  errors: unknown[][];
};

let seq = 0;
function uuid(): string {
  seq++;
  return `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
}

function world(
  opts: {
    settings?: Partial<BookingSettings>;
    rules?: WeeklyRule[];
    blocks?: Block[];
    google?: ReturnType<typeof googleMock>;
    connected?: boolean;
    count?: number;
    env?: Record<string, string>;
    raceSlotTaken?: boolean;
  } = {},
): World {
  const w: World = {
    bookings: new Map(),
    events: [],
    submissions: [],
    integration: opts.connected
      ? { provider: "google", refresh_token: "rt-secreto", access_token: "at-viejo", token_expires_at: new Date(NOW - 1000).toISOString(), calendar_id: "primary", account_email: "agencia@gmail.com", status: "conectado" }
      : null,
    google: opts.google ?? googleMock(),
    errors: [],
    deps: undefined as never,
  };
  const settings: BookingSettings = { ...DEFAULT_SETTINGS, ...opts.settings };
  const active = (b: Stored) => b.status === "confirmada" || b.status === "reprogramada";
  const overlapping = (s: string, e: string, exclude?: string) =>
    [...w.bookings.values()].some((b) => b.id !== exclude && active(b) && Date.parse(b.start_at) < Date.parse(e) && Date.parse(s) < Date.parse(b.end_at));
  w.deps = {
    env: {
      ALLOWED_ORIGINS: ORIGIN,
      IP_HASH_SALT: "sal",
      PUBLIC_SITE_URL: "https://www.pintores.mx/",
      ...(opts.connected ? { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret-largo" } : {}),
      ...opts.env,
    },
    now: () => NOW,
    logger: { info() {}, warn() {}, error: (...a: unknown[]) => w.errors.push(a) },
    fetch: w.google.fetch,
    loadConfig: async () => ({ settings, rules: opts.rules ?? DEFAULT_RULES, blocks: opts.blocks ?? [] }),
    listBusy: async (from, to, exclude) =>
      [...w.bookings.values()]
        .filter((b) => b.id !== exclude && active(b) && Date.parse(b.start_at) < Date.parse(to) && Date.parse(b.end_at) > Date.parse(from))
        .map((b) => ({ start_at: b.start_at, end_at: b.end_at })),
    countRecentSubmissions: async () => opts.count ?? 0,
    logSubmission: async (h) => {
      w.submissions.push(h);
    },
    createBooking: async (lead, booking) => {
      if (opts.raceSlotTaken || overlapping(booking.start_at, booking.end_at)) throw new SlotTakenError();
      const id = uuid();
      const rec: Stored = {
        id,
        lead_id: uuid(),
        created_at: new Date(NOW).toISOString(),
        start_at: booking.start_at,
        end_at: booking.end_at,
        timezone: String(booking.timezone),
        status: "confirmada",
        meeting_url: null,
        google_event_id: null,
        google_sync_status: "pendiente",
        google_sync_error: null,
        source: String(booking.source),
        utm_campaign: (booking.utm_campaign as string) ?? null,
        goal: (booking.goal as string) ?? null,
        business_url: (booking.business_url as string) ?? null,
        cancel_reason: null,
        reminder_24h_sent_at: null,
        reminder_1h_sent_at: null,
        manage_token_hash: booking.manage_token_hash,
        notifications: {},
        lead: { full_name: lead.full_name, company: String(lead.company), email: lead.email, phone: String(lead.phone), city: String(lead.city), service_type: String(lead.service_type), budget: (lead.budget as string) ?? null },
        lead_row: lead,
        booking_row: booking,
      };
      w.bookings.set(id, rec);
      return { booking_id: id, lead_id: rec.lead_id };
    },
    rescheduleBooking: async (id, s, e, tz) => {
      const b = w.bookings.get(id);
      if (!b || !active(b)) throw new NotFoundError();
      if (overlapping(s, e, id)) throw new SlotTakenError();
      Object.assign(b, { start_at: s, end_at: e, timezone: tz, status: "reprogramada" });
    },
    cancelBooking: async (id, reason) => {
      const b = w.bookings.get(id);
      if (!b || !active(b)) throw new NotFoundError();
      Object.assign(b, { status: "cancelada", cancel_reason: reason });
    },
    getBookingByTokenHash: async (h) => [...w.bookings.values()].find((b) => b.manage_token_hash === h) ?? null,
    getBookingById: async (id) => w.bookings.get(id) ?? null,
    listFailedSync: async () => [...w.bookings.values()].filter((b) => b.google_sync_status === "fallido"),
    updateBooking: async (id, patch) => {
      const b = w.bookings.get(id);
      if (!b) return;
      const { notifications, ...rest } = patch;
      Object.assign(b, rest);
      if (notifications) b.notifications = { ...b.notifications, ...notifications };
    },
    logEvent: async (id, action, actor, detail) => {
      w.events.push({ id, action, actor, detail });
    },
    verifyAdmin: async (jwt) => (jwt === "jwt-admin" ? { user_id: "u-admin", email: "admin@x.com" } : null),
    integration: {
      get: async () => w.integration,
      save: async (p) => {
        if (w.integration) Object.assign(w.integration, p);
      },
    },
  };
  return w;
}

const input = {
  action: "create",
  start_at: SLOT,
  timezone: "America/Mexico_City",
  full_name: "María López",
  company: "Pinturas López",
  email: "maria@ejemplo.com",
  phone: "33 1234 5678",
  city: "Guadalajara",
  service_type: "comercial",
  budget: "mas-20000",
  goal: "agenda-llena",
  business_url: "@pinturaslopez",
  consent: true,
  hp: "",
  started_at: NOW - 60_000,
  attribution: { utm_source: "facebook", utm_campaign: "dic-pintores" },
};

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(BASE, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": "201.1.1.1", ...headers },
    body: JSON.stringify(body),
  });
}
function get(qs: string, headers: Record<string, string> = {}): Request {
  return new Request(`${BASE}?${qs}`, { method: "GET", headers: { origin: ORIGIN, ...headers } });
}
async function call(w: World, req: Request) {
  const res = await handleBooking(req, w.deps);
  const text = await res.text();
  let body: Record<string, any> = {};
  try {
    body = JSON.parse(text);
  } catch {
    /* vacío */
  }
  return { status: res.status, body, headers: res.headers };
}

// ---------------------------------------------------------------------------
console.log("básicos (CORS / método / acción)");
{
  const w = world();
  check("OPTIONS → 204", (await handleBooking(new Request(BASE, { method: "OPTIONS", headers: { origin: ORIGIN } }), w.deps)).status === 204);
  check("origen no permitido → 403", (await call(w, get("action=availability", { origin: "https://evil.com" }))).status === 403);
  check("PUT → 405", (await call(w, new Request(BASE, { method: "PUT", headers: { origin: ORIGIN } }))).status === 405);
  check("acción desconocida → 400", (await call(w, post({ action: "hack" }))).status === 400);
  check("JSON roto → 400", (await call(w, new Request(BASE, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: "{" }))).status === 400);
}

console.log("availability");
{
  const w = world();
  const r = await call(w, get("action=availability&from=2026-12-07&to=2026-12-13&tz=America/Mexico_City"));
  check("200 con settings públicos (demo=false)", r.status === 200 && r.body.settings?.demo === false && r.body.settings?.duration_min === 30 && r.body.settings?.admin_timezone === "America/Hermosillo", r.body);
  check("no expone ajustes internos", !("notifications" in (r.body.settings ?? {})) && !("buffer_min" in (r.body.settings ?? {})));
  check("7 días, martes con 10 horarios", r.body.days?.length === 7 && r.body.days[1].slots.length === 10);
  check("Cache-Control no-store", r.headers.get("cache-control") === "no-store");
  check("rango inválido → 400", (await call(w, get("action=availability&from=2026-12-09&to=2026-12-01&tz=America/Mexico_City"))).status === 400);
  check("rango > 62 días → 400", (await call(w, get("action=availability&from=2026-12-01&to=2027-06-01&tz=America/Mexico_City"))).status === 400);
  check("tz inválida → 400", (await call(w, get("action=availability&from=2026-12-07&to=2026-12-08&tz=Nope"))).status === 400);
}
{
  const g = googleMock({ busy: [{ start: "2026-12-08T16:00:00Z", end: "2026-12-08T17:00:00Z" }] });
  const w = world({ connected: true, google: g });
  const r = await call(w, get("action=availability&from=2026-12-08&to=2026-12-08&tz=America/Hermosillo"));
  check("Google conectado: freeBusy quita 09:00 y 09:30", r.body.days?.[0]?.slots.length === 8 && !r.body.days[0].slots.includes(SLOT), r.body.days);
  check("renueva el access token vencido y lo guarda", g.calls[0]?.url === "https://oauth2.googleapis.com/token" && w.integration?.access_token === "at-nuevo");
}
{
  const w = world({ connected: true, google: googleMock({ failFreeBusy: true }) });
  const r = await call(w, get("action=availability&from=2026-12-08&to=2026-12-08&tz=America/Hermosillo"));
  check("Google falla → 200 solo con la BD y se registra el incidente", r.status === 200 && r.body.days[0].slots.length === 10 && w.errors.some((e) => String(e[0]).includes("freeBusy")));
}

console.log("create");
{
  const w = world({ settings: { meeting_url_fallback: "https://zoom.us/j/123" } });
  const r = await call(w, post(input));
  const stored = [...w.bookings.values()][0];
  check("201 con booking y manage_token", r.status === 201 && r.body.ok === true && typeof r.body.manage_token === "string" && r.body.booking?.id === stored?.id, r.body);
  check("token de 32 bytes base64url (43 caracteres)", /^[A-Za-z0-9_-]{43}$/.test(r.body.manage_token ?? ""));
  check("solo se guarda el sha256 del token", stored?.manage_token_hash === (await sha256Hex(r.body.manage_token)) && !JSON.stringify(stored).includes(r.body.manage_token));
  check("BookingPublic con la forma del contrato", r.body.booking?.start_at === SLOT && r.body.booking.end_at === "2026-12-08T16:30:00.000Z" && r.body.booking.duration_min === 30 && r.body.booking.status === "confirmada" && r.body.booking.full_name === "María López" && r.body.booking.timezone === "America/Mexico_City" && r.body.booking.meeting_mode === DEFAULT_SETTINGS.meeting_mode);
  check("sin Google: google_synced=false, 'desactivado' y enlace por defecto", r.body.booking.google_synced === false && stored.google_sync_status === "desactivado" && r.body.booking.meeting_url === "https://zoom.us/j/123");
  check("lead con estado reunion_agendada y fuente/UTM", stored.lead_row.status === "reunion_agendada" && stored.lead_row.source === "facebook" && stored.booking_row.utm_campaign === "dic-pintores" && stored.lead_row.phone === "3312345678");
  check("goal y business_url guardados", stored.goal === "agenda-llena" && stored.business_url === "@pinturaslopez");
  check("cuenta el envío para el límite", w.submissions.length === 1);
  const n = stored.notifications.creada as Record<string, string>;
  check("notificaciones sin credenciales = 'desactivado' (nunca éxito falso)", n?.admin_telegram === "desactivado" && n.admin_email === "desactivado" && n.prospect_email === "desactivado" && n.admin_whatsapp === "apagado", n);
  check("historial de notificación", w.events.some((e) => e.action === "notificacion" && e.detail.kind === "creada"));
}
{
  const w = world();
  const r1 = await call(w, post({ ...input, hp: "soy un bot" }));
  check("honeypot → 200 {ok:true, booking:null} sin guardar", r1.status === 200 && r1.body.ok === true && r1.body.booking === null && w.bookings.size === 0 && w.submissions.length === 0);
  const r2 = await call(w, post({ ...input, started_at: NOW - 1000 }));
  check("demasiado rápido → 200 booking:null sin guardar", r2.status === 200 && r2.body.booking === null && w.bookings.size === 0);
  const r3 = await call(w, post({ ...input, email: "no", goal: "x" }));
  check("validación → 422 code validation con errores", r3.status === 422 && r3.body.code === "validation" && !!r3.body.errors?.email && !!r3.body.errors?.goal && w.bookings.size === 0);
}
{
  const w = world({ count: RATE_LIMIT_MAX });
  const r = await call(w, post(input));
  check("límite por IP → 429 rate_limited + Retry-After", r.status === 429 && r.body.code === "rate_limited" && r.headers.get("retry-after") === "3600" && w.bookings.size === 0);
}
{
  const w = world();
  await call(w, post(input));
  const r = await call(w, post({ ...input, email: "otro@ejemplo.com" }));
  check("horario ocupado → 409 slot_taken", r.status === 409 && r.body.code === "slot_taken" && w.bookings.size === 1, r.body);
  const sat = await call(w, post({ ...input, start_at: "2026-12-12T16:00:00.000Z" }));
  check("re-verificación: sábado (fuera de reglas) → 409", sat.status === 409 && sat.body.code === "slot_taken" && w.bookings.size === 1);
  const odd = await call(w, post({ ...input, start_at: "2026-12-08T16:10:00.000Z" }));
  check("re-verificación: fuera de la cuadrícula → 409", odd.status === 409);
  const soon = await call(w, post({ ...input, start_at: "2026-12-07T16:00:00.000Z" }));
  check("re-verificación: dentro de la anticipación mínima → 409", soon.status === 409);
}
{
  const w = world({ raceSlotTaken: true });
  const r = await call(w, post(input));
  check("carrera: exclusión de la BD → 409 slot_taken", r.status === 409 && r.body.code === "slot_taken" && w.bookings.size === 0);
}
{
  const w = world();
  w.deps.createBooking = async () => {
    throw new Error("db caída");
  };
  const r = await call(w, post(input));
  check("error de BD → 500 code server (sin éxito falso)", r.status === 500 && r.body.ok === false && r.body.code === "server");
}

console.log("Google Calendar");
{
  const g = googleMock({ failEvents: true });
  const w = world({ connected: true, google: g });
  const r = await call(w, post(input));
  const b = [...w.bookings.values()][0];
  check("Google falla → la reserva SÍ se guarda (201)", r.status === 201 && !!b);
  check("google_synced=false y estado 'fallido' con error", r.body.booking?.google_synced === false && b.google_sync_status === "fallido" && !!b.google_sync_error);
  check("historial google_sync_fallido, sin google_sync_ok", w.events.some((e) => e.action === "google_sync_fallido") && !w.events.some((e) => e.action === "google_sync_ok"));
  check("el error no filtra el client secret", !String(b.google_sync_error).includes("csecret-largo"));

  // Reintento cuando Google vuelve: mismo id determinista, sin duplicar.
  const g2 = googleMock();
  w.google = g2;
  w.deps.fetch = g2.fetch;
  const expectedId = googleEventId(b.id);
  g2.events.set(expectedId, { id: expectedId, summary: "ya existía (creado a medias)" });
  const noAuth = await call(w, post({ action: "retry_sync" }));
  check("retry_sync sin JWT → 401", noAuth.status === 401);
  const rr = await call(w, post({ action: "retry_sync" }, { authorization: "Bearer jwt-admin" }));
  check("retry_sync (admin) → sincronizado", rr.status === 200 && rr.body.results?.[0]?.google_sync_status === "sincronizado" && b.google_sync_status === "sincronizado", rr.body);
  const posts = g2.calls.filter((c) => c.method === "POST" && c.url.includes("/events?"));
  const patches = g2.calls.filter((c) => c.method === "PATCH");
  check("id determinista: POST → 409 → PATCH del mismo evento", posts.length === 1 && (posts[0].body as { id: string }).id === expectedId && patches.length === 1 && patches[0].url.includes(expectedId));
  check("reintento no duplica (1 evento en el calendario)", g2.events.size === 1);
  check("Meet guardado tras el reintento", b.meeting_url === "https://meet.google.com/abc-defg-hij");
}
{
  const g = googleMock();
  const w = world({ connected: true, google: g });
  const r = await call(w, post(input));
  const b = [...w.bookings.values()][0];
  const ev = g.calls.find((c) => c.method === "POST" && c.url.includes("/events?"));
  const evBody = ev?.body as Record<string, any>;
  check("evento con id determinista", evBody?.id === googleEventId(b.id));
  check("conferenceDataVersion=1 y sendUpdates=all", !!ev && ev.url.includes("conferenceDataVersion=1") && ev.url.includes("sendUpdates=all"));
  check("Meet solicitado (conferenceData.createRequest)", evBody?.conferenceData?.createRequest?.conferenceSolutionKey?.type === "hangoutsMeet");
  check("invitado = correo del prospecto", evBody?.attendees?.[0]?.email === "maria@ejemplo.com");
  check("respuesta con google_synced=true y enlace Meet", r.body.booking?.google_synced === true && r.body.booking.meeting_url === "https://meet.google.com/abc-defg-hij");
  check("historial google_sync_ok", w.events.some((e) => e.action === "google_sync_ok"));

  // cancelar con token → borra el evento
  const c = await call(w, post({ action: "cancel", t: r.body.manage_token, reason: "No puedo" }));
  check("cancel con token → 200 cancelada", c.status === 200 && c.body.booking?.status === "cancelada" && b.cancel_reason === "No puedo");
  check("cancel borra el evento de Google", g.calls.some((x) => x.method === "DELETE" && x.url.includes(googleEventId(b.id))) && g.events.size === 0);
  const again = await call(w, post({ action: "cancel", t: r.body.manage_token }));
  check("cancelar dos veces → 409 too_late", again.status === 409 && again.body.code === "too_late");
  const slotFree = await call(w, post({ ...input, email: "nuevo@ejemplo.com" }));
  check("la cancelada libera el horario", slotFree.status === 201);
}

console.log("manage / reschedule");
{
  const w = world();
  const r = await call(w, post(input));
  const t: string = r.body.manage_token;
  const m = await call(w, get(`action=manage&t=${t}`));
  check("manage con token válido → 200 can_change", m.status === 200 && m.body.booking?.id === r.body.booking.id && m.body.can_change === true);
  check("manage con token mal formado → 404 not_found", (await call(w, get("action=manage&t=abc"))).body.code === "not_found");
  check("manage con token desconocido → 404", (await call(w, get(`action=manage&t=${"A".repeat(43)}`))).status === 404);

  // ocupa SLOT2 con otra reserva y prueba reprogramar hacia allí
  await call(w, post({ ...input, start_at: SLOT2, email: "b@ejemplo.com" }));
  const taken = await call(w, post({ action: "reschedule", t, start_at: SLOT2, timezone: "America/Mexico_City" }));
  check("reprogramar a horario ocupado → 409 slot_taken", taken.status === 409 && taken.body.code === "slot_taken");
  const outside = await call(w, post({ action: "reschedule", t, start_at: "2026-12-12T16:00:00.000Z", timezone: "America/Mexico_City" }));
  check("reprogramar fuera de reglas → 409", outside.status === 409);
  const ok = await call(w, post({ action: "reschedule", t, start_at: "2026-12-09T16:00:00.000Z", timezone: "Europe/Madrid" }));
  check("reprogramar con token → 200 reprogramada", ok.status === 200 && ok.body.booking?.status === "reprogramada" && ok.body.booking.start_at === "2026-12-09T16:00:00.000Z" && ok.body.booking.timezone === "Europe/Madrid", ok.body);
  const freed = await call(w, post({ ...input, email: "c@ejemplo.com" }));
  check("el horario anterior queda libre", freed.status === 201);
  check("reprogramar con token inválido → 404", (await call(w, post({ action: "reschedule", t: "x".repeat(43), start_at: SLOT, timezone: "America/Mexico_City" }))).status === 404);
  check("reprogramar sin tz → 422", (await call(w, post({ action: "reschedule", t, start_at: SLOT2 }))).status === 422);
  const n = [...w.bookings.values()].find((b) => b.id === r.body.booking.id)!.notifications;
  check("notificación de reprogramación", typeof n.reprogramada === "object");
}
{
  // reunión pasada / dentro de la anticipación
  const w = world();
  const r = await call(w, post(input));
  const t: string = r.body.manage_token;
  const b = [...w.bookings.values()][0];
  b.start_at = "2026-12-07T18:00:00.000Z"; // en 3 h (< 12 h)
  b.end_at = "2026-12-07T18:30:00.000Z";
  const m = await call(w, get(`action=manage&t=${t}`));
  check("dentro de la anticipación: can_change=false", m.status === 200 && m.body.can_change === false);
  const rs = await call(w, post({ action: "reschedule", t, start_at: "2026-12-09T16:00:00.000Z", timezone: "America/Mexico_City" }));
  check("reprogramar con < min_notice → 409 too_late", rs.status === 409 && rs.body.code === "too_late");
  b.start_at = "2026-12-07T10:00:00.000Z"; // ya pasó
  b.end_at = "2026-12-07T10:30:00.000Z";
  const c = await call(w, post({ action: "cancel", t }));
  check("cancelar reunión pasada → 409 too_late", c.status === 409 && c.body.code === "too_late");
}

console.log("rutas admin");
{
  const w = world();
  const r = await call(w, post(input));
  const id = r.body.booking.id;
  check("admin_cancel sin JWT → 401", (await call(w, post({ action: "admin_cancel", id }))).status === 401);
  check("admin_cancel con JWT no-admin → 401", (await call(w, post({ action: "admin_cancel", id }, { authorization: "Bearer jwt-usuario" }))).status === 401);
  check("admin_reschedule no-admin → 401", (await call(w, post({ action: "admin_reschedule", id, start_at: SLOT2 }, { authorization: "Bearer otro" }))).status === 401);
  check("admin_status no-admin → 401", (await call(w, post({ action: "admin_status" }))).status === 401);
  const st = await call(w, post({ action: "admin_status" }, { authorization: "Bearer jwt-admin" }));
  check("admin_status: booleanos, sin secretos", st.status === 200 && st.body.channels?.admin_telegram === false && st.body.channels?.public_site_url === true && !JSON.stringify(st.body).includes("sal"));
  // admin puede reprogramar dentro de la anticipación mínima (lunes 9:00, en 1 h)
  const ar = await call(w, post({ action: "admin_reschedule", id, start_at: "2026-12-07T16:00:00.000Z" }, { authorization: "Bearer jwt-admin" }));
  check("admin_reschedule ignora la anticipación y conserva la tz", ar.status === 200 && ar.body.booking?.start_at === "2026-12-07T16:00:00.000Z" && ar.body.booking.timezone === "America/Mexico_City", ar.body);
  const bad = await call(w, post({ action: "admin_reschedule", id, start_at: "2026-12-12T16:00:00.000Z" }, { authorization: "Bearer jwt-admin" }));
  check("admin_reschedule respeta reglas → 409", bad.status === 409);
  const ac = await call(w, post({ action: "admin_cancel", id, reason: "Duplicada" }, { authorization: "Bearer jwt-admin" }));
  check("admin_cancel → 200 cancelada", ac.status === 200 && ac.body.booking?.status === "cancelada");
  check("admin_cancel id inválido → 422", (await call(w, post({ action: "admin_cancel", id: "1; drop" }, { authorization: "Bearer jwt-admin" }))).status === 422);
}

console.log("booking-reminders");
{
  const created = new Date(NOW - 3 * 86_400_000).toISOString();
  const mk = (id: string, start: string, createdAt = created): BookingRecord => ({
    id,
    lead_id: "l",
    created_at: createdAt,
    start_at: start,
    end_at: new Date(Date.parse(start) + 1_800_000).toISOString(),
    timezone: "America/Mexico_City",
    status: "confirmada",
    meeting_url: "https://meet.google.com/x",
    google_event_id: null,
    google_sync_status: "sincronizado",
    google_sync_error: null,
    source: "facebook",
    utm_campaign: null,
    goal: null,
    business_url: null,
    cancel_reason: null,
    reminder_24h_sent_at: null,
    reminder_1h_sent_at: null,
    lead: { full_name: "Ana", company: "Pinturas Ana", email: "ana@x.com", phone: "5512345678", city: "CDMX", service_type: "residencial", budget: null },
  });
  const list = [
    mk("b-24h", new Date(NOW + 20 * 3_600_000).toISOString()),
    mk("b-1h", new Date(NOW + 40 * 60_000).toISOString()),
    mk("b-reciente", new Date(NOW + 20 * 3_600_000).toISOString(), new Date(NOW - 30 * 60_000).toISOString()),
  ];
  const claimed = new Set<string>();
  const sentEmails: string[] = [];
  const evs: string[] = [];
  const env: Record<string, string> = { CRON_SECRET: "cron-secreto", RESEND_API_KEY: "re_x", BOOKING_EMAIL_FROM: "Agencia <hola@agencia.mx>" };
  const deps = {
    env,
    now: () => NOW,
    logger: silent,
    fetch: async (url: string, init?: RequestInit) => {
      if (url === "https://api.resend.com/emails") sentEmails.push(String(init?.body));
      return jsonRes(200, { id: "e" });
    },
    loadSettings: async () => DEFAULT_SETTINGS,
    listUpcoming: async () => list,
    claimReminder: async (id: string, kind: "24h" | "1h") => {
      const k = `${id}:${kind}`;
      if (claimed.has(k)) return false;
      claimed.add(k);
      return true;
    },
    updateBooking: async () => {},
    logEvent: async (id: string, action: string) => {
      evs.push(`${id}:${action}`);
    },
  };
  const req = (secret?: string) => new Request("https://x/functions/v1/booking-reminders", { method: "POST", headers: secret ? { "x-cron-secret": secret } : {} });
  check("sin cabecera → 401", (await handleReminders(req(), deps)).status === 401);
  check("secreto incorrecto → 401", (await handleReminders(req("otro"), deps)).status === 401);
  check("sin CRON_SECRET configurado → 503", (await handleReminders(req("x"), { ...deps, env: {} })).status === 503);
  const r1 = await handleReminders(req("cron-secreto"), deps);
  const b1 = (await r1.json()) as { sent: { id: string; kind: string }[] };
  check("envía 24 h y 1 h", r1.status === 200 && b1.sent.some((s) => s.id === "b-24h" && s.kind === "24h") && b1.sent.some((s) => s.id === "b-1h" && s.kind === "1h"), b1);
  check("no manda 24 h a reservas hechas hace 30 min", !b1.sent.some((s) => s.id === "b-reciente"));
  check("correo con el enlace de la reunión", sentEmails.length === 2 && sentEmails[0].includes("meet.google.com"));
  check("historial recordatorio_24h / recordatorio_1h", evs.includes("b-24h:recordatorio_24h") && evs.includes("b-1h:recordatorio_1h"));
  const r2 = await handleReminders(req("cron-secreto"), deps);
  const b2 = (await r2.json()) as { sent: unknown[] };
  check("segunda ejecución no repite envíos", b2.sent.length === 0 && sentEmails.length === 2);
  const off = await handleReminders(req("cron-secreto"), { ...deps, loadSettings: async () => ({ ...DEFAULT_SETTINGS, notifications: { ...DEFAULT_SETTINGS.notifications, reminder_24h: false, reminder_1h: false } }), claimReminder: async () => true });
  check("toggles apagados → no envía", ((await off.json()) as { sent: unknown[] }).sent.length === 0);
}

console.log("google-oauth");
{
  const env = {
    ALLOWED_ORIGINS: ORIGIN,
    PUBLIC_SITE_URL: "https://www.pintores.mx",
    GOOGLE_CLIENT_ID: "cid",
    GOOGLE_CLIENT_SECRET: "csecret",
    GOOGLE_REDIRECT_URI: "https://x.supabase.co/functions/v1/google-oauth",
    OAUTH_STATE_SECRET: "state-secret-largo",
  };
  let saved: Record<string, unknown> | null = null;
  const tokenCalls: string[] = [];
  const idToken = `x.${Buffer.from(JSON.stringify({ email: "agencia@gmail.com" })).toString("base64url")}.y`;
  const deps = {
    env,
    now: () => NOW,
    logger: silent,
    fetch: async (url: string, init?: RequestInit) => {
      tokenCalls.push(url + " " + String(init?.body ?? ""));
      if (url.includes("/token")) return jsonRes(200, { access_token: "at", refresh_token: "rt", expires_in: 3600, id_token: idToken });
      return jsonRes(200, {});
    },
    verifyAdmin: async (jwt: string) => (jwt === "jwt-admin" ? { user_id: "u-admin", email: "a@x.com" } : null),
    integration: { get: async () => (saved as IntegrationRow | null), save: async () => {} },
    upsertIntegration: async (row: Record<string, unknown>) => {
      saved = { ...(saved ?? {}), ...row };
    },
  };
  const P = "https://x.supabase.co/functions/v1/google-oauth";
  const noAdmin = await handleOAuth(new Request(P, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ action: "start" }) }), deps);
  check("start sin JWT → 401", noAdmin.status === 401);
  const st = await handleOAuth(new Request(P, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, authorization: "Bearer jwt-admin" }, body: JSON.stringify({ action: "start" }) }), deps);
  const stBody = (await st.json()) as { url: string };
  const au = new URL(stBody.url);
  check("start (admin) → URL de Google con scopes y offline", au.host === "accounts.google.com" && au.searchParams.get("access_type") === "offline" && (au.searchParams.get("scope") ?? "").includes("calendar.events") && (au.searchParams.get("scope") ?? "").includes("calendar.freebusy") && au.searchParams.get("redirect_uri") === env.GOOGLE_REDIRECT_URI);
  const gs = await handleOAuth(new Request(`${P}?action=start&token=jwt-admin`), deps);
  check("GET start con token → 302 a Google", gs.status === 302 && (gs.headers.get("location") ?? "").startsWith("https://accounts.google.com/"));
  const bad = await handleOAuth(new Request(`${P}?code=abc&state=falso.firma`), deps);
  check("callback con state inválido → /admin/?google=error", bad.status === 302 && (bad.headers.get("location") ?? "").includes("google=error") && saved === null);
  const expired = await signState(env.OAUTH_STATE_SECRET, "u-admin", NOW - 20 * 60_000);
  check("state caducado → error", ((await handleOAuth(new Request(`${P}?code=abc&state=${expired}`), deps)).headers.get("location") ?? "").includes("google=error"));
  const state = au.searchParams.get("state") ?? "";
  const cb = await handleOAuth(new Request(`${P}?code=abc&state=${encodeURIComponent(state)}`), deps);
  check("callback válido → guarda refresh token y redirige a /admin/?google=ok", cb.status === 302 && cb.headers.get("location") === "https://www.pintores.mx/admin/?google=ok" && (saved as Record<string, unknown> | null)?.refresh_token === "rt" && (saved as Record<string, unknown> | null)?.status === "conectado" && (saved as Record<string, unknown> | null)?.account_email === "agencia@gmail.com");
  const denied = await handleOAuth(new Request(`${P}?error=access_denied&state=x`), deps);
  check("usuario rechaza el consentimiento → error", (denied.headers.get("location") ?? "").includes("google=error&reason=access_denied"));
  const dc = await handleOAuth(new Request(P, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, authorization: "Bearer jwt-admin" }, body: JSON.stringify({ action: "disconnect" }) }), deps);
  check("disconnect (admin) → revoca y borra tokens", dc.status === 200 && (saved as Record<string, unknown> | null)?.refresh_token === null && (saved as Record<string, unknown> | null)?.status === "desconectado" && tokenCalls.some((c) => c.includes("/revoke")));
  const nc = await handleOAuth(new Request(P, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, authorization: "Bearer jwt-admin" }, body: JSON.stringify({ action: "start" }) }), { ...deps, env: { ...env, GOOGLE_CLIENT_ID: "" } });
  check("sin credenciales OAuth → 503 con mensaje", nc.status === 503);
}

console.log(`\nbooking-handler: ${passed} ok, ${failed} fallidas`);
if (failed > 0) process.exit(1);
