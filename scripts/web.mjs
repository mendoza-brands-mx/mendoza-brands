#!/usr/bin/env node
/**
 * Tareas del sitio en un solo comando (sin dependencias). Desde pintores-web/:
 *
 *   node scripts/web.mjs estado               cambios locales, dirección y configuración de Supabase
 *   node scripts/web.mjs probar               tipos + build (y pruebas del backend si cambió)
 *   node scripts/web.mjs publicar "mensaje"   probar + commit + push + esperar a GitHub + verificar
 *   node scripts/web.mjs verificar            comprueba el sitio en vivo, la agenda y los permisos
 *   node scripts/web.mjs direccion            qué cambiaría si el sitio cambió de dirección (no toca nada)
 *   node scripts/web.mjs direccion --si       aplica ese cambio (modifica producción)
 *
 * Opciones: --relanzar (publicar sin cambios) · --dominio https://… (dominio propio en vez de GitHub Pages)
 * Varios mensajes en "publicar" se convierten en párrafos del commit.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT = "kwvxctbztjwfxhecrbuz";
const SUPABASE = `https://${PROJECT}.supabase.co`;
const BOOKING = `${SUPABASE}/functions/v1/booking`;
const LOCAL_ORIGINS = ["http://localhost:3100", "http://localhost:3000"];
// Se conserva para que el enlace anterior a la mudanza siga pudiendo reservar.
const OLD_ORIGINS = ["https://torreszunigajuliocesar-beep.github.io"];

const argv = process.argv.slice(2);
const cmd = argv.shift() ?? "ayuda";
const opts = { si: false, relanzar: false, dominio: "" };
const words = [];
while (argv.length) {
  const a = argv.shift();
  if (a === "--si") opts.si = true;
  else if (a === "--relanzar") opts.relanzar = true;
  else if (a === "--dominio") opts.dominio = argv.shift() ?? "";
  else if (a.startsWith("--")) die(`Opción desconocida: ${a}`);
  else words.push(a);
}

// ---------- utilidades ----------
let failures = 0;
function ok(m) { console.log(`  ✓ ${m}`); }
function warn(m) { console.log(`  ! ${m}`); }
function bad(m) { failures++; console.log(`  ✗ ${m}`); }
function title(m) { console.log(`\n${m}`); }
function die(m) { console.error(`\n✗ ${m}`); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(bin, args, { env } = {}) {
  const r = spawnSync(bin, args, {
    cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...env },
  });
  return { code: r.status ?? 1, out: r.stdout ?? "", err: (r.stderr ?? "") + (r.error ? String(r.error) : "") };
}
const git = (...a) => run("git", a);
/** Supabase CLI a través del npx de Node: evita npx.ps1 (bloqueado en este equipo) y el shell. */
const NPX = path.join(path.dirname(process.execPath), "node_modules/npm/bin/npx-cli.js");
const supabase = (...a) =>
  existsSync(NPX) ? run(process.execPath, [NPX, "--yes", "supabase", ...a]) : run("npx", ["--yes", "supabase", ...a]);
function gitOk(...a) {
  const r = git(...a);
  if (r.code) die(`git ${a[0]} falló:\n${(r.err || r.out).trim()}`);
  return r.out.trim();
}
function step(label, args, env) {
  const t = Date.now();
  const r = run(process.execPath, args, { env });
  if (r.code) die(`${label} falló:\n${(r.out + r.err).trim().split("\n").slice(-25).join("\n")}`);
  ok(`${label} (${Math.round((Date.now() - t) / 1000)} s)`);
}
async function get(url, init = {}) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    return { status: 0, ok: false, text: async () => String(e), json: async () => ({}) };
  }
}

/** Repositorio real (sigue renombres y transferencias) y dirección pública que le corresponde. */
async function target() {
  const remote = gitOk("remote", "get-url", "origin");
  const slug = remote.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1];
  if (!slug) die(`No reconozco el repositorio remoto: ${remote}`);
  const res = await get(`https://api.github.com/repos/${slug}`);
  let full = slug;
  if (res.ok) full = (await res.json()).full_name;
  else warn(`GitHub respondió ${res.status}; uso el remoto local (${slug}) sin comprobar si cambió de nombre`);
  const [owner, repo] = full.split("/");
  const root = repo.endsWith(".github.io");
  let site = root ? `https://${repo.toLowerCase()}` : `https://${owner.toLowerCase()}.github.io/${repo}`;
  let base = root ? "" : `/${repo}`;
  if (opts.dominio) {
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(opts.dominio)) die("--dominio debe ser como https://www.tudominio.com (sin / final)");
    site = opts.dominio;
    base = "";
  }
  return { slug, full, moved: slug !== full, site, base, origin: new URL(site).origin };
}

const sha = (s) => createHash("sha256").update(s).digest("hex");

/** Supabase devuelve solo huellas SHA-256 de los secretos: sirven para comparar sin ver valores. */
function secrets() {
  const r = supabase("secrets", "list", `--remote=${PROJECT}`, "-o", "json");
  const map = new Map();
  for (const [obj] of r.out.matchAll(/\{[^{}]*\}/g)) {
    const name = obj.match(/"name"\s*:\s*"(\w+)"/)?.[1];
    const value = obj.match(/"value"\s*:\s*"([0-9a-f]{64})"/)?.[1];
    if (name && value) map.set(name, value);
  }
  return map;
}

// ---------- comandos ----------
async function estado() {
  const t = await target();
  title("Código");
  const changes = gitOk("status", "--short");
  console.log(changes ? changes : "  Sin cambios locales");
  git("fetch", "-q");
  const [ahead, behind] = gitOk("rev-list", "--left-right", "--count", "HEAD...@{u}").split(/\s+/);
  console.log(`  Último commit: ${gitOk("log", "-1", "--format=%h %s")} · por subir: ${ahead} · por bajar: ${behind}`);
  title("Dirección");
  console.log(`  Repositorio: ${t.full}${t.moved ? ` (el remoto local aún dice ${t.slug})` : ""}\n  Sitio: ${t.site}/`);
  title("Configuración de Supabase");
  const s = secrets();
  if (!s.size) return bad("No pude leer la lista de secretos (¿sesión de Supabase cerrada? → npx supabase login)");
  const group = (name, keys) => {
    const miss = keys.filter((k) => !s.has(k));
    if (miss.length) warn(`${name}: falta ${miss.join(", ")}`);
    else ok(name);
  };
  group("Reservas", ["ALLOWED_ORIGINS", "PUBLIC_SITE_URL", "IP_HASH_SALT"]);
  group("Google Calendar", ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "OAUTH_STATE_SECRET"]);
  group("Telegram", ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"]);
  group("Correo (Resend)", ["RESEND_API_KEY"]);
  if (s.has("PUBLIC_SITE_URL") && s.get("PUBLIC_SITE_URL") !== sha(t.site))
    warn("PUBLIC_SITE_URL no coincide con la dirección actual → node scripts/web.mjs direccion");
}

/** Corta si algo que se va a subir parece una credencial privada. */
function guardSecrets(files, diff) {
  const stop = (m) => { git("reset", "-q"); die(m); };
  const f = files.find((x) => /(^|\/)\.env(?!\.example$)/.test(x) || /\.(pem|key|p12)$/.test(x));
  if (f) stop(`No subo ${f}: puede contener credenciales.`);
  const added = diff.split("\n").filter((l) => l.startsWith("+")).join("\n");
  const bads = [/sb_secret_[A-Za-z0-9_]{10,}/, /sbp_[a-f0-9]{20,}/, /GOCSPX-[A-Za-z0-9_-]{10,}/, /\bre_[A-Za-z0-9]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY/, /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}/];
  if (bads.some((r) => r.test(added))) stop("Hay una credencial privada en los cambios. No se subió nada.");
  for (const m of added.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)) {
    let role = "";
    try { role = JSON.parse(Buffer.from(m[1], "base64url").toString()).role; } catch { /* no es un JWT */ }
    if (role === "service_role") stop("Hay una clave service_role en los cambios. No se subió nada.");
  }
}

async function probar(t, changed) {
  title("Probando");
  step("Tipos", ["node_modules/typescript/bin/tsc", "--noEmit"]);
  if (changed.some((f) => /^(supabase\/(functions|migrations)|scripts\/test-|src\/lib)\//.test(f) || f.startsWith("scripts/test-")))
    for (const f of ["test-validation.ts", "test-handler.ts", "test-booking-core.ts", "test-booking-handler.ts", "test-sql.mjs"])
      step(`Backend: ${f}`, [`scripts/${f}`]);
  step("Build", ["node_modules/next/dist/bin/next", "build"], { NEXT_PUBLIC_BASE_PATH: t.base, NEXT_PUBLIC_SITE_URL: t.site });
}

const changedFiles = () =>
  gitOk("-c", "core.quotepath=false", "status", "--porcelain", "-uall").split("\n").filter(Boolean)
    .map((l) => l.trim().replace(/^\S+\s+/, "").replace(/^"|"$/g, "").split(" -> ").pop());

async function publicar() {
  const t = await target();
  if (opts.dominio) die("publicar sube a GitHub Pages; --dominio es solo para probar, verificar y direccion.");
  if (gitOk("branch", "--show-current") !== "main") die("No estás en la rama main.");
  const files = changedFiles();
  if (files.length && !words.length) die('Falta el mensaje: node scripts/web.mjs publicar "qué cambió"');
  gitOk("fetch", "-q");
  const [ahead, behind] = gitOk("rev-list", "--left-right", "--count", "HEAD...@{u}").split(/\s+/).map(Number);
  if (behind) die(`GitHub tiene ${behind} commit(s) que no están aquí. Tráelos antes de publicar.`);
  if (!files.length && !ahead && !opts.relanzar) die("No hay nada que publicar (usa --relanzar para publicar de nuevo).");

  if (files.length || ahead) await probar(t, files);

  title("Subiendo");
  if (files.length) {
    gitOk("add", "-A");
    const staged = gitOk("-c", "core.quotepath=false", "diff", "--cached", "--name-only").split("\n").filter(Boolean);
    guardSecrets(staged, git("diff", "--cached").out);
    staged.forEach((f) => console.log(`  · ${f}`));
    gitOk("commit", "-q", ...words.flatMap((w) => ["-m", w]));
  } else if (!ahead && opts.relanzar) {
    gitOk("commit", "-q", "--allow-empty", ...(words.length ? words : ["Volver a publicar el sitio"]).flatMap((w) => ["-m", w]));
  }
  gitOk("push", "-q");
  const head = gitOk("rev-parse", "HEAD");
  ok(`Commit ${head.slice(0, 7)} en ${t.full}`);

  title("Esperando a GitHub");
  const t0 = Date.now();
  let done = null;
  while (Date.now() - t0 < 8 * 60_000) {
    await sleep(12_000);
    const r = await get(`https://api.github.com/repos/${t.full}/actions/runs?head_sha=${head}`);
    if (r.status === 403 || r.status === 429) die("GitHub limitó las consultas. El push ya está hecho; corre 'verificar' en unos minutos.");
    const w = r.ok ? (await r.json()).workflow_runs?.[0] : null;
    if (w?.status === "completed") { done = w; break; }
  }
  if (!done) die("GitHub no terminó en 8 minutos. El push ya está hecho; corre 'verificar' más tarde.");
  if (done.conclusion !== "success") die(`El despliegue terminó en "${done.conclusion}": ${done.html_url}`);
  ok(`Publicado (${Math.round((Date.now() - t0) / 1000)} s)`);
  await verificar(t);
}

async function verificar(given) {
  const t = given ?? (await target());
  title(`Sitio: ${t.site}/`);
  const bust = `?v=${Date.now()}`;
  const [home, reserva, admin] = await Promise.all(["/", "/reserva/", "/admin/"].map((p) => get(t.site + p + bust)));
  for (const [n, r] of [["Inicio", home], ["Mi reserva", reserva], ["Panel", admin]]) {
    if (r.status === 200) ok(`${n} abre`);
    else bad(`${n} responde ${r.status}`);
  }
  const html = await home.text();
  const canon = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]?.replace(/\/$/, "");
  if (canon && canon !== t.site) bad(`El sitio aún se anuncia como ${canon} → node scripts/web.mjs publicar --relanzar`);
  else if (canon) ok("Dirección interna correcta");
  const js = [...new Set([...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css)[^"]*)"/g)].map((m) => new URL(m[1], `${t.site}/`).href))];
  const assets = await Promise.all(js.map(async (u) => ({ u, r: await get(u) })));
  const broken = assets.filter((a) => a.r.status !== 200);
  if (!js.length) bad("No encontré archivos de código en la página");
  else if (broken.length) bad(`${broken.length} archivo(s) no cargan, p. ej. ${broken[0].u}`);
  else ok(`${js.length} archivos de la página cargan`);
  const code = (await Promise.all(assets.filter((a) => a.r.ok).map((a) => a.r.text()))).join("\n");
  if (code.includes(SUPABASE)) ok("Conectado a la base de datos (no es demostración)");
  else bad("El sitio no apunta a Supabase");

  title("Agenda");
  const pre = (o) => get(BOOKING, { method: "OPTIONS", headers: { Origin: o, "Access-Control-Request-Method": "POST" } });
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const [mine, evil, av] = await Promise.all([
    pre(t.origin),
    pre("https://ajeno.example"),
    get(`${BOOKING}?${new URLSearchParams({ action: "availability", from: day(0), to: day(14), tz: "America/Hermosillo" })}`, { headers: { Origin: t.origin } }),
  ]);
  if (mine.status === 204) ok(`Acepta reservas desde ${t.origin}`);
  else bad(`Rechaza las reservas desde ${t.origin} (${mine.status}) → node scripts/web.mjs direccion`);
  if (evil.status === 403) ok("Bloquea sitios ajenos");
  else bad(`No bloquea sitios ajenos (${evil.status})`);
  const body = av.ok ? await av.json() : null;
  const n = Array.isArray(body?.days) ? body.days.reduce((a, d) => a + d.slots.length, 0) : -1;
  if (body?.settings?.demo) bad("El servidor responde en modo demostración");
  if (n > 0) ok(`${n} horarios libres en los próximos 14 días`);
  else if (n === 0) warn("Sin horarios libres en los próximos 14 días");
  else bad(`No pude leer los horarios (${av.status})`);

  const s = secrets();
  if (!s.size) warn("No pude comprobar PUBLIC_SITE_URL (¿sesión de Supabase cerrada?)");
  else if (s.get("PUBLIC_SITE_URL") === sha(t.site)) ok("Los enlaces de reserva apuntan a esta dirección");
  else bad("Los enlaces de reserva apuntan a otra dirección → node scripts/web.mjs direccion");
}

async function direccion() {
  const t = await target();
  const origins = [...new Set([t.origin, ...OLD_ORIGINS, ...LOCAL_ORIGINS])].join(",");
  title("Cambio de dirección");
  console.log(`  Sitio:            ${t.site}/`);
  if (t.moved && !opts.dominio) console.log(`  Remoto git:       ${t.slug} → ${t.full}`);
  console.log(`  ALLOWED_ORIGINS:  ${origins}\n  PUBLIC_SITE_URL:  ${t.site}`);
  if (!opts.si) return console.log("\n  Nada modificado. Agrega --si para aplicarlo en producción.");
  if (t.moved) gitOk("remote", "set-url", "origin", `https://github.com/${t.full}.git`);
  const r = supabase("secrets", "set", "--yes", `--remote=${PROJECT}`, `ALLOWED_ORIGINS=${origins}`, `PUBLIC_SITE_URL=${t.site}`);
  if (r.code) die(`Supabase no aceptó el cambio:\n${(r.out + r.err).trim().split("\n").slice(-4).join("\n")}`);
  ok("Aplicado");
  await sleep(5000);
  await verificar(t);
}

// ---------- inicio ----------
if (!existsSync(path.join(ROOT, "node_modules"))) die("Faltan dependencias: corre npm install en pintores-web.");
const commands = { estado, publicar, verificar: () => verificar(), direccion, probar: async () => probar(await target(), changedFiles()) };
if (!commands[cmd]) {
  console.log("Uso: node scripts/web.mjs estado | probar | publicar \"mensaje\" | verificar | direccion [--si]");
  process.exit(cmd === "ayuda" ? 0 : 1);
}
await commands[cmd]();
console.log(failures ? `\n✗ ${failures} problema(s)` : "\n✓ Todo bien");
process.exitCode = failures ? 1 : 0;
