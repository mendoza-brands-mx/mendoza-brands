/**
 * CSV compatible con Excel (es-MX): UTF-8 con BOM, separador coma, CRLF,
 * comillas escapadas y neutralización de inyección de fórmulas.
 * TS puro (se prueba con `node scripts/test-validation.ts`).
 */

const BOM = String.fromCharCode(0xfeff); // marca UTF-8 para que Excel detecte acentos
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = typeof value === "string" ? value : String(value);
  // Excel/Sheets ejecutan celdas que empiezan con = + - @ (o tab/CR): se prefija '.
  if (FORMULA_START.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s) || s !== s.trim()) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(",")];
  for (const r of rows) lines.push(r.map(csvCell).join(","));
  return BOM + lines.join("\r\n") + "\r\n";
}

/** Fecha legible en hora local: "2026-12-08 14:05". */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
