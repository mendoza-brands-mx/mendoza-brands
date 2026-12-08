import { site } from "@/config/site";

type Ev = { start_at: string; end_at: string; meeting_url: string | null; meeting_mode: string };

const title = () => `Asesoría gratuita · ${site.name}`;
const details = (e: Ev, manageUrl?: string) =>
  [
    `Reunión para revisar la estrategia de publicidad de tu negocio de pintura.`,
    `Modalidad: ${e.meeting_mode}`,
    e.meeting_url ? `Enlace: ${e.meeting_url}` : "",
    manageUrl ? `Reprogramar o cancelar: ${manageUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");

const compact = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function googleCalendarUrl(e: Ev, manageUrl?: string) {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: title(),
    dates: `${compact(e.start_at)}/${compact(e.end_at)}`,
    details: details(e, manageUrl),
    ...(e.meeting_url ? { location: e.meeting_url } : {}),
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Archivo .ics (Apple Calendar, Outlook, etc.). */
export function icsContent(e: Ev & { id: string }, manageUrl?: string) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${site.name}//Reservas//ES`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@${site.name.replace(/\s+/g, "").toLowerCase()}`,
    `DTSTAMP:${compact(new Date().toISOString())}`,
    `DTSTART:${compact(e.start_at)}`,
    `DTEND:${compact(e.end_at)}`,
    `SUMMARY:${esc(title())}`,
    `DESCRIPTION:${esc(details(e, manageUrl))}`,
    e.meeting_url ? `LOCATION:${esc(e.meeting_url)}` : "",
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(title())}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
}

export function downloadIcs(e: Ev & { id: string }, manageUrl?: string) {
  const blob = new Blob([icsContent(e, manageUrl)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "asesoria.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
