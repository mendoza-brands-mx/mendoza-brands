/** Utilidades de fecha para el reservador (sin librerías, vía Intl). */

export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Hermosillo";
  } catch {
    return "America/Hermosillo";
  }
}

/** Fecha YYYY-MM-DD de "ahora" en una zona. */
export function todayIn(tz: string, now = new Date()): string {
  return ymdIn(now.toISOString(), tz);
}

/** YYYY-MM-DD de un instante ISO visto en la zona tz. */
export function ymdIn(iso: string, tz: string): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}

export function fmtTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("es-MX", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true })
    .format(new Date(iso))
    .replace(/\s?a\.\s?m\./i, " a. m.")
    .replace(/\s?p\.\s?m\./i, " p. m.");
}

export function fmtDateLong(iso: string, tz: string): string {
  const s = new Intl.DateTimeFormat("es-MX", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "2026-12-10" -> "Jueves 10 de diciembre" (fecha civil, sin zona). */
export function fmtYmd(ymd: string, withYear = false): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const s = new Intl.DateTimeFormat("es-MX", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function monthLabel(year: number, month: number): string {
  const s = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month, 15)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Celdas del mes (semana inicia en lunes). null = hueco. */
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7; // lunes = 0
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array(offset).fill(null);
  for (let d = 1; d <= days; d++) cells.push(ymd(year, month, d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function monthRange(year: number, month: number) {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return { from: ymd(year, month, 1), to: ymd(year, month, last) };
}

export function addDaysYmd(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

/** Etiqueta corta de zona: "GMT-7 · Hermosillo". */
export function tzLabel(tz: string): string {
  try {
    const off =
      new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
        .formatToParts(new Date())
        .find((p) => p.type === "timeZoneName")?.value ?? "";
    const city = tz.split("/").pop()!.replace(/_/g, " ");
    return `${city} (${off})`;
  } catch {
    return tz;
  }
}

export function allTimeZones(): string[] {
  const fallback = [
    "America/Hermosillo",
    "America/Mexico_City",
    "America/Tijuana",
    "America/Monterrey",
    "America/Cancun",
    "America/Mazatlan",
    "America/Chihuahua",
    "America/Los_Angeles",
    "America/Phoenix",
    "America/Denver",
    "America/Chicago",
    "America/New_York",
    "America/Bogota",
    "America/Lima",
    "America/Santiago",
    "America/Argentina/Buenos_Aires",
    "Europe/Madrid",
  ];
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    return list && list.length ? list : fallback;
  } catch {
    return fallback;
  }
}
