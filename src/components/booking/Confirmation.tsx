"use client";

import { CalendarDays, CalendarPlus, Clock, Globe2, Link2, RefreshCcw, User, Video, XCircle } from "lucide-react";
import type { BookingPublic } from "@/lib/booking-api";
import { withBase } from "@/config/paths";
import WhatsAppLink from "@/components/ui/WhatsAppLink";
import { downloadIcs, googleCalendarUrl } from "./calendar-links";
import { fmtDateLong, fmtTime, tzLabel } from "./time";

export function manageUrl(token: string) {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}${withBase("/reserva/")}?t=${encodeURIComponent(token)}`;
}

export function SuccessMark() {
  return (
    <svg viewBox="0 0 80 80" className="size-20" aria-hidden>
      <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(52,211,153,.2)" strokeWidth="4" />
      <circle cx="40" cy="40" r="36" fill="none" stroke="#34d399" strokeWidth="4" strokeLinecap="round" pathLength={1} strokeDasharray="1" className="[animation:draw_.9s_cubic-bezier(.16,1,.3,1)_both] motion-reduce:[animation:none]" style={{ transform: "rotate(-90deg)", transformOrigin: "center" }} />
      <path d="M25 41 l10 10 l20 -22" fill="none" stroke="#34d399" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" className="[animation:draw_.6s_.6s_cubic-bezier(.16,1,.3,1)_both] motion-reduce:[animation:none]" />
      <style>{`@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}`}</style>
    </svg>
  );
}

export default function Confirmation({ booking, token }: { booking: BookingPublic; token: string }) {
  const tz = booking.timezone;
  const url = manageUrl(token);
  const rows = [
    { icon: User, label: "Nombre", value: booking.full_name },
    { icon: CalendarDays, label: "Fecha", value: fmtDateLong(booking.start_at, tz) },
    { icon: Clock, label: "Hora", value: fmtTime(booking.start_at, tz) },
    { icon: Globe2, label: "Zona horaria", value: tzLabel(tz) },
    { icon: Clock, label: "Duración", value: `${booking.duration_min} minutos` },
    { icon: Video, label: "Modalidad", value: booking.meeting_mode },
  ];

  return (
    <div role="status" className="text-center" style={{ animation: "stepIn .7s cubic-bezier(.16,1,.3,1)" }}>
      <div className="relative mx-auto grid w-fit place-items-center">
        <span className="absolute inset-0 -z-10 rounded-full bg-emerald-400/20 blur-2xl" />
        <SuccessMark />
      </div>
      <h3 className="mt-6 font-display text-3xl font-bold tracking-tight sm:text-4xl">¡Tu asesoría está confirmada!</h3>
      <p className="mx-auto mt-3 max-w-md text-muted">Guarda la cita en tu calendario. Con los enlaces de abajo puedes reprogramarla o cancelarla cuando lo necesites.</p>

      <dl className="mx-auto mt-8 grid max-w-2xl gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 text-left sm:grid-cols-2">
        {rows.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-start gap-3 bg-[#0d1119] p-4">
            <Icon className="mt-0.5 size-4 shrink-0 text-glow" aria-hidden />
            <div className="min-w-0">
              <dt className="text-xs text-white/45">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          </div>
        ))}
        <div className="flex items-start gap-3 bg-[#0d1119] p-4 sm:col-span-2">
          <Link2 className="mt-0.5 size-4 shrink-0 text-glow" aria-hidden />
          <div className="min-w-0">
            <dt className="text-xs text-white/45">Enlace de videollamada</dt>
            <dd className="truncate font-medium">
              {booking.meeting_url ? (
                <a href={booking.meeting_url} target="_blank" rel="noopener noreferrer" className="text-glow underline underline-offset-2">{booking.meeting_url}</a>
              ) : (
                <span className="text-white/60">Te contactaremos para compartirte el enlace antes de la reunión.</span>
              )}
            </dd>
          </div>
        </div>
      </dl>

      <div className="mx-auto mt-8 grid max-w-2xl gap-3 sm:grid-cols-2">
        <a href={googleCalendarUrl(booking, url)} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
          <CalendarPlus className="size-[18px]" aria-hidden /> Agregar a Google Calendar
        </a>
        <button type="button" onClick={() => downloadIcs(booking, url)} className="btn btn-ghost">
          <CalendarDays className="size-[18px]" aria-hidden /> Agregar a mi calendario
        </button>
        <WhatsAppLink location="reserva_confirmada" className="btn btn-ghost sm:col-span-2" message={`Hola, acabo de agendar una asesoría gratuita para el ${fmtDateLong(booking.start_at, tz)} a las ${fmtTime(booking.start_at, tz)}.`}>
          Contactar por WhatsApp
        </WhatsAppLink>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
        <a href={url} className="inline-flex items-center gap-1.5 text-white/60 hover:text-white"><RefreshCcw className="size-4" aria-hidden /> Reprogramar reunión</a>
        <a href={url} className="inline-flex items-center gap-1.5 text-white/60 hover:text-white"><XCircle className="size-4" aria-hidden /> Cancelar reunión</a>
      </div>
    </div>
  );
}
