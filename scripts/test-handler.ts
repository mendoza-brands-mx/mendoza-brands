// Pruebas de la Edge Function submit-lead (handler puro) con mocks.
// Uso: node scripts/test-handler.ts
import { handleSubmit, RATE_LIMIT_MAX } from "../supabase/functions/submit-lead/handler.ts";
import type { HandlerDeps, LeadRow } from "../supabase/functions/submit-lead/handler.ts";
import { sendNotifications, buildTelegramText } from "../supabase/functions/_shared/notify.ts";
import type { NotifyResults } from "../supabase/functions/_shared/notify.ts";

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

const NOW = 1_800_000_000_000;
const ORIGIN = "https://www.pintores.mx";
const silent = { info() {}, warn() {}, error() {} };

type Mock = {
  deps: HandlerDeps;
  inserted: LeadRow[];
  logged: string[];
  notified: (LeadRow & { id: string })[];
  notifyResults: NotifyResults[];
  fetchCalls: string[];
};

function mock(over: Partial<HandlerDeps> = {}, opts: { count?: number } = {}): Mock {
  const m: Mock = { inserted: [], logged: [], notified: [], notifyResults: [], fetchCalls: [], deps: undefined as never };
  const fakeFetch = async (url: string) => {
    m.fetchCalls.push(url);
    throw new Error("fetch no debía llamarse");
  };
  m.deps = {
    env: { ALLOWED_ORIGINS: `${ORIGIN}, https://pintores.mx`, IP_HASH_SALT: "sal-de-prueba" },
    now: () => NOW,
    insertLead: async (row) => {
      m.inserted.push(row);
      return { id: "11111111-1111-4111-8111-111111111111" };
    },
    countRecentSubmissions: async () => opts.count ?? 0,
    logSubmission: async (h) => {
      m.logged.push(h);
    },
    notify: async (lead) => {
      m.notified.push(lead);
      // Igual que index.ts: sin credenciales todos los canales quedan "disabled".
      m.notifyResults.push(await sendNotifications(lead, m.deps.env, fakeFetch));
    },
    fetch: fakeFetch,
    logger: silent,
    ...over,
  };
  return m;
}

const validBody = {
  full_name: "María López",
  company: "Pinturas López",
  email: "maria@ejemplo.com",
  phone: "33 1234 5678",
  city: "Guadalajara",
  service_type: "comercial",
  budget: "mas-20000",
  message: "Quiero <b>más</b> clientes & *ventas*",
  consent: true,
  website: "",
  started_at: NOW - 30_000,
  attribution: { utm_source: "google", utm_medium: "cpc", utm_campaign: "pintores-gdl", gclid: "abc" },
};

function req(body: unknown, init: { method?: string; origin?: string | null; headers?: Record<string, string> } = {}): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-forwarded-for": "201.100.1.2, 10.0.0.1",
    "user-agent": "Mozilla/5.0 prueba",
    ...init.headers,
  };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  const method = init.method ?? "POST";
  return new Request("https://x.supabase.co/functions/v1/submit-lead", {
    method,
    headers,
    body: method === "GET" || method === "OPTIONS" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function run(r: Request, m: Mock) {
  const res = await handleSubmit(r, m.deps);
  const text = await res.text();
  return { res, body: text ? JSON.parse(text) : null };
}

console.log("éxito");
{
  const m = mock();
  const { res, body } = await run(req(validBody), m);
  check("201 con id", res.status === 201 && body.ok === true && body.id === "11111111-1111-4111-8111-111111111111", body);
  check("CORS refleja origen permitido", res.headers.get("access-control-allow-origin") === ORIGIN);
  check("insertó 1 fila", m.inserted.length === 1);
  const row = m.inserted[0];
  check("fila normalizada", row.phone === "3312345678" && row.status === "nuevo" && row.consent === true);
  check("fuente google_ads", row.source === "google_ads");
  check("utm guardados", row.utm_campaign === "pintores-gdl" && row.gclid === "abc" && row.utm_term === null);
  check("consent_at = now", row.consent_at === new Date(NOW).toISOString());
  check("ip_hash sha256 (64 hex), sin IP en claro", /^[0-9a-f]{64}$/.test(row.ip_hash) && !JSON.stringify(row).includes("201.100.1.2"));
  check("user_agent guardado", row.user_agent === "Mozilla/5.0 prueba");
  check("submission registrado", m.logged.length === 1 && m.logged[0] === row.ip_hash);
  check("notify llamado con id", m.notified.length === 1 && m.notified[0].id === body.id);
  const n = m.notifyResults[0];
  check("notificaciones disabled sin credenciales", n.telegram === "disabled" && n.email === "disabled" && n.whatsapp === "disabled", n);
  check("sin credenciales no se llama a ninguna API", m.fetchCalls.length === 0);
  check("respuesta no-store", res.headers.get("cache-control") === "no-store");
}
{
  // Misma IP + misma sal → mismo hash; otra sal → otro hash.
  const a = mock();
  const b = mock();
  b.deps.env = { ...b.deps.env, IP_HASH_SALT: "otra" };
  await run(req(validBody), a);
  await run(req(validBody), b);
  check("hash depende de la sal", a.inserted[0].ip_hash !== b.inserted[0].ip_hash);
  const c = mock();
  await run(req(validBody, { headers: { "cf-connecting-ip": "9.9.9.9" } }), c);
  check("prioriza cf-connecting-ip", c.inserted[0].ip_hash !== a.inserted[0].ip_hash);
}
{
  let waited: Promise<unknown> | null = null;
  const m = mock({ waitUntil: (p) => (waited = p) });
  const { res } = await run(req(validBody), m);
  check("usa waitUntil si existe", res.status === 201 && waited !== null);
  await waited;
}

console.log("anti-bot");
{
  const m = mock();
  const { res, body } = await run(req({ ...validBody, website: "http://spam.com" }), m);
  check("honeypot → 200 ok falso", res.status === 200 && body.ok === true && !("id" in body));
  check("honeypot no guarda ni notifica", m.inserted.length === 0 && m.notified.length === 0 && m.logged.length === 0);
}
{
  const m = mock();
  const { res, body } = await run(req({ ...validBody, started_at: NOW - 1500 }), m);
  check("demasiado rápido → 200 sin guardar", res.status === 200 && body.ok === true && m.inserted.length === 0);
}
{
  const m = mock();
  const { res } = await run(req({ ...validBody, started_at: NOW + 60_000 }), m);
  check("reloj del cliente adelantado no se castiga", res.status === 201);
}

console.log("validación");
{
  const m = mock();
  const { res, body } = await run(req({ ...validBody, email: "malo", phone: "123", consent: false }), m);
  check("422 con errores por campo", res.status === 422 && body.ok === false && "email" in body.errors && "phone" in body.errors && "consent" in body.errors, body);
  check("422 no guarda", m.inserted.length === 0);
}
{
  const m = mock();
  const { res } = await run(req("{no es json"), m);
  check("JSON inválido → 400", res.status === 400);
  const r2 = await run(req("[1,2]"), m);
  check("JSON no-objeto → 400", r2.res.status === 400);
}

console.log("límite de envíos");
{
  const m = mock({}, { count: RATE_LIMIT_MAX });
  const { res, body } = await run(req(validBody), m);
  check("429 al llegar al límite", res.status === 429 && body.ok === false && /demasiadas/i.test(body.error), body);
  check("429 trae Retry-After", res.headers.get("retry-after") === "3600");
  check("429 no guarda", m.inserted.length === 0);
}
{
  let since = 0;
  const m = mock({ countRecentSubmissions: async (_h, s) => ((since = s), RATE_LIMIT_MAX - 1) });
  const { res } = await run(req(validBody), m);
  check("por debajo del límite pasa", res.status === 201);
  check("ventana de 1 hora", since === NOW - 3600_000);
}
{
  const m = mock({ countRecentSubmissions: async () => { throw new Error("db caída"); } });
  const { res } = await run(req(validBody), m);
  check("fallo del conteo no pierde el lead (fail-open)", res.status === 201);
}

console.log("CORS y método");
{
  const m = mock();
  const { res, body } = await run(req(validBody, { origin: "https://malo.com" }), m);
  check("origen no permitido → 403", res.status === 403 && body.ok === false && !res.headers.get("access-control-allow-origin"));
  check("403 no guarda", m.inserted.length === 0);
}
{
  const m = mock();
  const res = await handleSubmit(req(null, { method: "OPTIONS" }), m.deps);
  check("OPTIONS → 204 con cabeceras", res.status === 204 && res.headers.get("access-control-allow-origin") === ORIGIN && /POST/.test(res.headers.get("access-control-allow-methods") ?? ""));
  const bad = await handleSubmit(req(null, { method: "OPTIONS", origin: "https://malo.com" }), m.deps);
  check("OPTIONS de origen no permitido → 403", bad.status === 403);
}
{
  const m = mock();
  const { res } = await run(req(null, { method: "GET" }), m);
  check("GET → 405", res.status === 405 && res.headers.get("allow") === "POST, OPTIONS");
  const put = await run(req(validBody, { method: "PUT" }), m);
  check("PUT → 405", put.res.status === 405);
}
{
  const m = mock();
  m.deps.env = { IP_HASH_SALT: "s" };
  const warnings: string[] = [];
  m.deps.logger = { ...silent, warn: (msg: string) => warnings.push(msg) };
  const { res } = await run(req(validBody, { origin: "https://cualquiera.com" }), m);
  check("ALLOWED_ORIGINS vacío → * con advertencia", res.status === 201 && res.headers.get("access-control-allow-origin") === "*" && warnings.some((w) => w.includes("ALLOWED_ORIGINS")));
}
{
  const m = mock();
  const { res } = await run(req(validBody, { origin: null }), m);
  check("sin Origin (curl) se procesa", res.status === 201);
}
{
  const m = mock();
  const { res } = await run(req(validBody, { headers: { "content-type": "text/plain" } }), m);
  check("content-type no JSON → 415", res.status === 415);
  const big = await run(req({ ...validBody, message: "x".repeat(11_000) }), m);
  check("cuerpo > 10 KB → 413", big.res.status === 413);
  check("413/415 no guardan", m.inserted.length === 0);
}

console.log("fallos de guardado");
{
  const m = mock({ insertLead: async () => { throw new Error("violates check constraint"); } });
  const { res, body } = await run(req(validBody), m);
  check("insert lanza → 500 sin éxito falso", res.status === 500 && body.ok === false && !("id" in body), body);
  check("500 no notifica", m.notified.length === 0);
  check("error interno no se filtra al cliente", !JSON.stringify(body).includes("constraint"));
}
{
  const m = mock({ insertLead: async () => null });
  const { res, body } = await run(req(validBody), m);
  check("insert sin fila → 500", res.status === 500 && body.ok === false);
}
{
  const m = mock({ notify: async () => { throw new Error("telegram caído"); } });
  const { res } = await run(req(validBody), m);
  check("fallo de notificación no impide 201", res.status === 201);
}
{
  const m = mock({ logSubmission: async () => { throw new Error("x"); } });
  const { res } = await run(req(validBody), m);
  check("fallo de logSubmission no impide guardar", res.status === 201 && m.inserted.length === 1);
}

console.log("Turnstile");
{
  const m = mock();
  m.deps.env = { ...m.deps.env, TURNSTILE_SECRET_KEY: "secreto" };
  const { res } = await run(req(validBody), m);
  check("con secreto y sin token → 400", res.status === 400 && m.inserted.length === 0);
}
{
  const calls: { url: string; body: string }[] = [];
  const mk = (success: boolean) =>
    mock({
      fetch: async (url, init) => {
        calls.push({ url, body: String(init?.body) });
        return new Response(JSON.stringify({ success }), { status: 200 });
      },
    });
  const ok = mk(true);
  ok.deps.env = { ...ok.deps.env, TURNSTILE_SECRET_KEY: "secreto" };
  const r1 = await run(req({ ...validBody, turnstile_token: "tok" }), ok);
  check("token válido → 201", r1.res.status === 201);
  check("verifica en siteverify con secret+response", calls[0]?.url.includes("siteverify") && calls[0].body.includes("secret=secreto") && calls[0].body.includes("response=tok"));
  const no = mk(false);
  no.deps.env = { ...no.deps.env, TURNSTILE_SECRET_KEY: "secreto" };
  const r2 = await run(req({ ...validBody, turnstile_token: "tok" }), no);
  check("token inválido → 403", r2.res.status === 403 && no.inserted.length === 0);
}

console.log("notificaciones con credenciales (fetch simulado)");
{
  const calls: { url: string; init?: RequestInit }[] = [];
  const env = {
    TELEGRAM_BOT_TOKEN: "123456:SECRETO-TELEGRAM",
    TELEGRAM_CHAT_ID: "-100",
    RESEND_API_KEY: "re_secreto",
    NOTIFY_EMAIL_TO: "a@x.com, b@x.com",
    NOTIFY_EMAIL_FROM: "CRM <crm@x.com>",
    WHATSAPP_TOKEN: "EAAG-secreto",
    WHATSAPP_PHONE_NUMBER_ID: "999",
    WHATSAPP_NOTIFY_TO: "+52 55 1111 2222",
    WHATSAPP_TEMPLATE: "nuevo_prospecto",
  };
  const sample = {
    id: "abc",
    full_name: "Ana <script>",
    company: "A & B",
    email: "ana@x.com",
    phone: "5512345678",
    city: "CDMX",
    service_type: "interiores",
    budget: null,
    message: "*hola*\n_mundo_",
    source: "facebook",
  };
  const res = await sendNotifications(sample, env, async (url, init) => {
    calls.push({ url, init });
    if (url.includes("telegram")) return new Response("ok", { status: 200 });
    if (url.includes("resend")) return new Response("Unauthorized re_secreto", { status: 401 });
    throw new Error("network down");
  });
  check("telegram sent", res.telegram === "sent", res);
  check("email failed con motivo y secreto ocultado", res.email.startsWith("failed: HTTP 401") && !res.email.includes("re_secreto"), res.email);
  check("whatsapp failed por red", res.whatsapp === "failed: network down", res.whatsapp);
  const wa = calls.find((c) => c.url.includes("graph.facebook.com"));
  const waBody = JSON.parse(String(wa?.init?.body));
  check("whatsapp usa plantilla y número normalizado", waBody.type === "template" && waBody.to === "525511112222" && waBody.template.components[0].parameters.length === 4);
  const em = JSON.parse(String(calls.find((c) => c.url.includes("resend"))?.init?.body));
  check("resend con 2 destinatarios y reply_to", em.to.length === 2 && em.reply_to === "ana@x.com");
  check("HTML del correo escapado", !em.html.includes("<script>") && em.html.includes("&lt;script&gt;"));
  const tg = buildTelegramText(sample);
  check("Telegram escapa HTML", tg.includes("Ana &lt;script&gt;") && tg.includes("A &amp; B"));
}

console.log(`\nHandler: ${passed} ok, ${failed} fallidas`);
if (failed > 0) process.exit(1);
