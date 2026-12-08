// Pruebas del núcleo de reservas (generación de horarios, zonas, validación).
// Uso: node scripts/test-booking-core.ts
import {
  DEFAULT_RULES,
  DEFAULT_SETTINGS,
  MAX_RANGE_DAYS,
  canChange,
  dateInTz,
  generateSlots,
  googleEventId,
  isSlotAvailable,
  normalizeSettings,
  validateBooking,
  zonedToUtc,
} from "../supabase/functions/_shared/booking-core.ts";
import type { BookingSettings, DaySlots } from "../supabase/functions/_shared/booking-core.ts";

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

const H = "America/Hermosillo"; // UTC-7 todo el año
// Lunes 2026-12-07 08:00 en Hermosillo.
const NOW = Date.parse("2026-12-07T15:00:00Z");
const S = (over: Partial<BookingSettings> = {}): BookingSettings => ({ ...DEFAULT_SETTINGS, ...over });
const day = (days: DaySlots[], date: string) => days.find((d) => d.date === date)?.slots ?? [];
const base = { rules: DEFAULT_RULES, blocks: [], busy: [], now: NOW };

console.log("generación básica (zona administrativa)");
{
  const days = generateSlots({ ...base, settings: S(), from: "2026-12-07", to: "2026-12-13", tz: H });
  check("devuelve los 7 días del rango", days.length === 7 && days[0].date === "2026-12-07" && days[6].date === "2026-12-13");
  check("lunes sin horarios (anticipación mínima 12 h)", day(days, "2026-12-07").length === 0, day(days, "2026-12-07"));
  const tue = day(days, "2026-12-08");
  check("martes: 7 de mañana + 3 de tarde", tue.length === 10, tue);
  check("primer horario 09:00 Hermosillo = 16:00Z", tue[0] === "2026-12-08T16:00:00.000Z", tue[0]);
  check("último de la mañana 12:00 (12:00+30 ≤ 12:30)", tue.includes("2026-12-08T19:00:00.000Z") && !tue.includes("2026-12-08T19:30:00.000Z"));
  check("tarde 16:00…17:00 local (23:00Z…00:00Z del día siguiente)", tue.slice(7).join() === "2026-12-08T23:00:00.000Z,2026-12-08T23:30:00.000Z,2026-12-09T00:00:00.000Z", tue.slice(7));
  check("sábado y domingo vacíos", day(days, "2026-12-12").length === 0 && day(days, "2026-12-13").length === 0);
  check("orden ascendente", tue.every((s, i) => i === 0 || s > tue[i - 1]));
}

console.log("zona del visitante");
{
  const mx = generateSlots({ ...base, settings: S(), from: "2026-12-08", to: "2026-12-08", tz: "America/Mexico_City" });
  check("CDMX: mismo día y mismos 10 instantes", mx.length === 1 && mx[0].slots.length === 10 && mx[0].slots[0] === "2026-12-08T16:00:00.000Z");
  const md = generateSlots({ ...base, settings: S(), from: "2026-12-08", to: "2026-12-09", tz: "Europe/Madrid" });
  check("Madrid 08-dic: solo la mañana de Hermosillo (7)", day(md, "2026-12-08").length === 7, day(md, "2026-12-08"));
  const wed = day(md, "2026-12-09");
  check("Madrid 09-dic: tarde del martes (3) + mañana del miércoles (7)", wed.length === 10, wed);
  check("Madrid 09-dic empieza con 16:00 Hermosillo del martes", wed[0] === "2026-12-08T23:00:00.000Z");
  const onlyMd = generateSlots({ ...base, settings: S(), from: "2026-12-09", to: "2026-12-09", tz: "Europe/Madrid" });
  check("rango de un día en Madrid toma horarios del día anterior en Hermosillo", onlyMd[0].slots.length === 10);
  const bad = generateSlots({ ...base, settings: S(), from: "2026-12-08", to: "2026-12-08", tz: "Marte/Olympus" });
  check("tz inválida → se usa la administrativa", bad[0].slots.length === 10);
}

console.log("DST del visitante (Nueva York, 14-mar-2027)");
{
  const now = Date.parse("2027-03-01T15:00:00Z");
  const ny = generateSlots({ ...base, now, settings: S({ max_days_ahead: 60 }), from: "2027-03-12", to: "2027-03-15", tz: "America/New_York" });
  check("viernes 12 (EST): 09:00 Hermosillo = 11:00 NY = 16:00Z", day(ny, "2027-03-12")[0] === "2027-03-12T16:00:00.000Z");
  check("lunes 15 (EDT): 09:00 Hermosillo = 12:00 NY = 16:00Z", day(ny, "2027-03-15")[0] === "2027-03-15T16:00:00.000Z");
  check("dateInTz respeta el cambio de hora", dateInTz(Date.parse("2027-03-15T03:30:00Z"), "America/New_York") === "2027-03-14");
  const gap = zonedToUtc("2027-03-14", 150, "America/New_York"); // 02:30 no existe
  check("hora inexistente (salto DST) no revienta", Number.isFinite(gap));
  check("zonedToUtc Madrid invierno", zonedToUtc("2026-12-08", 17 * 60, "Europe/Madrid") === Date.parse("2026-12-08T16:00:00Z"));
  check("zonedToUtc Madrid verano", zonedToUtc("2027-07-08", 17 * 60, "Europe/Madrid") === Date.parse("2027-07-08T15:00:00Z"));
}

console.log("duración, intervalo, descanso");
{
  const d60 = generateSlots({ ...base, settings: S({ duration_min: 60 }), from: "2026-12-08", to: "2026-12-08", tz: H });
  check("60 min / paso 30: 6 de mañana + 2 de tarde", d60[0].slots.length === 8, d60[0].slots);
  const i60 = generateSlots({ ...base, settings: S({ slot_interval_min: 60 }), from: "2026-12-08", to: "2026-12-08", tz: H });
  check("paso 60: 09,10,11,12 + 16,17", i60[0].slots.length === 6, i60[0].slots);
  const busy = [{ start_at: "2026-12-08T17:00:00Z", end_at: "2026-12-08T17:30:00Z" }]; // 10:00–10:30 local
  const b0 = generateSlots({ ...base, busy, settings: S(), from: "2026-12-08", to: "2026-12-08", tz: H })[0].slots;
  check("reserva ocupada quita solo su horario", b0.length === 9 && !b0.includes("2026-12-08T17:00:00.000Z"));
  const b15 = generateSlots({ ...base, busy, settings: S({ buffer_min: 15 }), from: "2026-12-08", to: "2026-12-08", tz: H })[0].slots;
  check("descanso 15 min quita 09:30, 10:00 y 10:30", b15.length === 7 && !b15.includes("2026-12-08T16:30:00.000Z") && !b15.includes("2026-12-08T17:30:00.000Z") && b15.includes("2026-12-08T18:00:00.000Z"), b15);
  const dup = generateSlots({ ...base, rules: [...DEFAULT_RULES, { weekday: 2, start: "09:00:00", end: "10:00:00" }], settings: S(), from: "2026-12-08", to: "2026-12-08", tz: H });
  check("reglas solapadas no duplican horarios (acepta HH:MM:SS)", dup[0].slots.length === 10);
}

console.log("bloqueos");
{
  const full = [{ start_at: "2026-12-08T07:00:00Z", end_at: "2026-12-09T07:00:00Z" }]; // martes completo local
  const f = generateSlots({ ...base, blocks: full, settings: S(), from: "2026-12-08", to: "2026-12-09", tz: H });
  check("bloqueo de fecha completa", day(f, "2026-12-08").length === 0 && day(f, "2026-12-09").length === 10);
  const part = [{ start_at: "2026-12-08T23:00:00Z", end_at: "2026-12-09T00:00:00Z" }]; // 16:00–17:00 local
  const p = generateSlots({ ...base, blocks: part, settings: S(), from: "2026-12-08", to: "2026-12-08", tz: H })[0].slots;
  check("bloqueo de horario puntual (16:00–17:00 quita 16:00 y 16:30, deja 17:00)", p.length === 8 && p.includes("2026-12-09T00:00:00.000Z"), p);
  const vac = [{ start_at: "2026-12-08T07:00:00Z", end_at: "2026-12-12T07:00:00Z" }];
  const v = generateSlots({ ...base, blocks: vac, settings: S(), from: "2026-12-07", to: "2026-12-13", tz: H });
  check("vacaciones (martes a viernes)", v.every((d) => d.slots.length === 0));
}

console.log("anticipación mínima, pasado y máximo a futuro");
{
  const n0 = generateSlots({ ...base, settings: S({ min_notice_hours: 0 }), from: "2026-12-07", to: "2026-12-07", tz: H });
  check("sin anticipación: lunes 9:00 en adelante (ahora 08:00)", n0[0].slots.length === 10 && n0[0].slots[0] === "2026-12-07T16:00:00.000Z");
  const late = Date.parse("2026-12-07T17:15:00Z"); // 10:15 local
  const p = generateSlots({ ...base, now: late, settings: S({ min_notice_hours: 0 }), from: "2026-12-07", to: "2026-12-07", tz: H })[0].slots;
  check("horarios pasados se excluyen (primero 10:30)", p[0] === "2026-12-07T17:30:00.000Z", p[0]);
  const past = generateSlots({ ...base, settings: S(), from: "2026-11-01", to: "2026-11-07", tz: H });
  check("fechas pasadas: días vacíos", past.length === 7 && past.every((d) => d.slots.length === 0));
  const m3 = generateSlots({ ...base, settings: S({ max_days_ahead: 3 }), from: "2026-12-07", to: "2026-12-13", tz: H });
  check("máximo 3 días: miércoles sí, jueves no", day(m3, "2026-12-09").length === 10 && day(m3, "2026-12-10").length === 0);
  const ig = generateSlots({ ...base, ignoreNotice: true, settings: S(), from: "2026-12-07", to: "2026-12-07", tz: H });
  check("ignoreNotice (admin) ignora la anticipación", ig[0].slots.length === 10);
}

console.log("rango y entradas inválidas");
{
  const big = generateSlots({ ...base, settings: S({ max_days_ahead: 365 }), from: "2026-12-07", to: "2027-12-07", tz: H });
  check(`rango acotado a ${MAX_RANGE_DAYS} días`, big.length === MAX_RANGE_DAYS);
  check("fecha inválida → []", generateSlots({ ...base, settings: S(), from: "2026-13-01", to: "2026-12-07", tz: H }).length === 0);
  check("to < from → []", generateSlots({ ...base, settings: S(), from: "2026-12-09", to: "2026-12-08", tz: H }).length === 0);
}

console.log("isSlotAvailable");
{
  const p = { settings: S(), rules: DEFAULT_RULES, blocks: [], busy: [], now: NOW };
  check("horario válido", isSlotAvailable({ ...p, start_at: "2026-12-08T16:00:00.000Z" }));
  check("acepta ISO sin milisegundos", isSlotAvailable({ ...p, start_at: "2026-12-08T16:00:00Z" }));
  check("fuera de la cuadrícula (16:15Z)", !isSlotAvailable({ ...p, start_at: "2026-12-08T16:15:00Z" }));
  check("fuera de reglas (sábado)", !isSlotAvailable({ ...p, start_at: "2026-12-12T16:00:00Z" }));
  check("ocupado", !isSlotAvailable({ ...p, busy: [{ start_at: "2026-12-08T16:00:00Z", end_at: "2026-12-08T16:30:00Z" }], start_at: "2026-12-08T16:00:00Z" }));
  check("basura", !isSlotAvailable({ ...p, start_at: "mañana" }));
}

console.log("validación");
{
  const ok = {
    start_at: "2026-12-08T16:00:00.000Z",
    timezone: "America/Mexico_City",
    full_name: "María López",
    company: "Pinturas López",
    email: "MARIA@ejemplo.com",
    phone: "33 1234 5678",
    city: "Guadalajara",
    service_type: "comercial",
    budget: "mas-20000",
    goal: "agenda-llena",
    business_url: "https://facebook.com/pinturaslopez",
    consent: true,
    hp: "",
    attribution: { utm_source: "facebook", utm_campaign: "dic" },
  };
  const r = validateBooking(ok);
  check("entrada válida", r.ok, r);
  check("normaliza correo y teléfono", r.ok && r.data.lead.email === "maria@ejemplo.com" && r.data.lead.phone === "3312345678");
  check("conserva atribución", r.ok && r.data.lead.attribution.utm_campaign === "dic");
  check("@usuario como negocio", validateBooking({ ...ok, business_url: "@pinturas.lopez" }).ok);
  const bad = validateBooking({ ...ok, goal: "hackear", business_url: "javascript:alert(1)", timezone: "Nada/Nada", start_at: "" });
  check("errores: goal, business_url, timezone, start_at", !bad.ok && !!bad.errors.goal && !!bad.errors.business_url && !!bad.errors.timezone && !!bad.errors.start_at, bad);
  const long = validateBooking({ ...ok, business_url: "https://x.com/" + "a".repeat(300) });
  check("business_url > 300", !long.ok && !!long.errors.business_url);
  const c = validateBooking({ ...ok, consent: false });
  check("consentimiento obligatorio", !c.ok && /agendar/.test(c.errors.consent ?? ""));
  check("honeypot lleno → inválido", !validateBooking({ ...ok, hp: "spam" }).ok);
  check("campos comunes (correo inválido)", !validateBooking({ ...ok, email: "no" }).ok);
  check("no-objeto", !validateBooking(null).ok);
}

console.log("utilidades");
{
  const id = "3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";
  const e = googleEventId(id);
  check("id de Google en base32hex", /^[a-v0-9]{5,1024}$/.test(e), e);
  check("id de Google determinista", e === googleEventId(id.toUpperCase()));
  check("canChange: activa y con anticipación", canChange("confirmada", "2026-12-09T16:00:00Z", NOW, 12));
  check("canChange: faltan menos horas", !canChange("confirmada", "2026-12-07T20:00:00Z", NOW, 12));
  check("canChange: cancelada", !canChange("cancelada", "2026-12-20T16:00:00Z", NOW, 12));
  const n = normalizeSettings({ duration_min: 9999, admin_timezone: "X/Y", notifications: { reminder_1h: false } });
  check("normalizeSettings acota y combina", n.duration_min === 240 && n.admin_timezone === H && n.notifications.reminder_1h === false && n.notifications.reminder_24h === true);
  check("normalizeSettings rechaza URL no https", normalizeSettings({ meeting_url_fallback: "http://zoom.us/x" }).meeting_url_fallback === "");
}

console.log(`\nbooking-core: ${passed} ok, ${failed} fallidas`);
if (failed > 0) process.exit(1);
