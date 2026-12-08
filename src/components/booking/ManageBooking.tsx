"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CalendarDays, Clock, Globe2, Loader2, RefreshCcw, Video, XCircle } from "lucide-react";
import { BOOKING_STATUSES, cancelBooking, getManagedBooking, rescheduleBooking, type BookingPublic } from "@/lib/booking-api";
import { withBase } from "@/config/paths";
import WhatsAppLink from "@/components/ui/WhatsAppLink";
import { Calendar, SlotList, TimezoneSelect, useAvailability } from "./Picker";
import Confirmation from "./Confirmation";
import { browserTimeZone, fmtDateLong, fmtTime, tzLabel } from "./time";

const STATUS: Record<string, string> = Object.fromEntries(BOOKING_STATUSES.map((s) => [s.value, s.label]));

type View = "loading" | "invalid" | "view" | "confirm-cancel" | "reschedule" | "cancelled" | "rescheduled";

export default function ManageBooking() {
  const [token, setToken] = useState("");
  const [state, setState] = useState<View>("loading");
  const [booking, setBooking] = useState<BookingPublic | null>(null);
  const [canChange, setCanChange] = useState(false);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t") || "";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(t);
    if (!t) {
      setMessage("Este enlace no es válido. Usa el enlace que recibiste al confirmar tu reunión.");
      setState("invalid");
      return;
    }
    getManagedBooking(t).then((res) => {
      if (res.ok && res.booking) {
        setBooking(res.booking);
        setCanChange(Boolean(res.can_change));
        setState("view");
      } else {
        setMessage(!res.ok && res.code === "demo" ? "El sistema de reservas en línea todavía no está activo. Escríbenos por WhatsApp." : !res.ok ? res.error : "No encontramos tu reunión.");
        setState("invalid");
      }
    });
  }, []);

  const doCancel = async () => {
    setBusy(true);
    setMessage("");
    const res = await cancelBooking(token, reason.trim() || undefined);
    setBusy(false);
    if (res.ok) setState("cancelled");
    else setMessage(res.error);
  };

  if (state === "loading") {
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-white/60" role="status">
        <Loader2 className="size-5 animate-spin" aria-hidden /> Cargando tu reunión…
      </p>
    );
  }

  if (state === "invalid") {
    return (
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <AlertTriangle className="mx-auto size-10 text-amber-300" aria-hidden />
        <h1 className="mt-4 font-display text-2xl font-bold">No pudimos abrir tu reunión</h1>
        <p className="mt-3 text-muted">{message}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <a href={withBase("/#agenda")} className="btn btn-primary">Agendar una nueva reunión</a>
          <WhatsAppLink location="reserva_invalida" className="btn btn-ghost" />
        </div>
      </div>
    );
  }

  if (state === "cancelled") {
    return (
      <div className="panel mx-auto max-w-lg p-8 text-center" role="status">
        <XCircle className="mx-auto size-12 text-white/60" aria-hidden />
        <h1 className="mt-4 font-display text-3xl font-bold">Tu reunión fue cancelada</h1>
        <p className="mt-3 text-muted">Si cambias de opinión, puedes agendar otra cuando quieras.</p>
        <a href={withBase("/#agenda")} className="btn btn-primary mt-6">Agendar otra reunión</a>
      </div>
    );
  }

  if (state === "rescheduled" && booking) {
    return (
      <div className="panel p-6 sm:p-10">
        <Confirmation booking={booking} token={token} />
      </div>
    );
  }

  if (!booking) return null;
  const tz = booking.timezone;

  if (state === "reschedule") {
    return (
      <Reschedule
        current={booking}
        onCancel={() => setState("view")}
        onDone={(b, newToken) => {
          setBooking(b);
          if (newToken) {
            setToken(newToken);
            window.history.replaceState(null, "", `?t=${encodeURIComponent(newToken)}`);
          }
          setState("rescheduled");
        }}
        token={token}
      />
    );
  }

  const active = booking.status === "confirmada" || booking.status === "reprogramada";

  return (
    <div className="panel mx-auto max-w-2xl p-6 sm:p-10">
      <p className="eyebrow">Tu asesoría gratuita</p>
      <h1 className="mt-3 font-display text-3xl font-bold tracking-tight">Hola, {booking.full_name.split(" ")[0]}</h1>
      <dl className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2">
        {[
          { icon: CalendarDays, label: "Fecha", value: fmtDateLong(booking.start_at, tz) },
          { icon: Clock, label: "Hora", value: `${fmtTime(booking.start_at, tz)} (${booking.duration_min} min)` },
          { icon: Globe2, label: "Zona horaria", value: tzLabel(tz) },
          { icon: Video, label: "Estado", value: STATUS[booking.status] ?? booking.status },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-start gap-3 bg-[#0d1119] p-4">
            <Icon className="mt-0.5 size-4 shrink-0 text-glow" aria-hidden />
            <div>
              <dt className="text-xs text-white/45">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          </div>
        ))}
      </dl>
      {booking.meeting_url && active && (
        <a href={booking.meeting_url} target="_blank" rel="noopener noreferrer" className="btn btn-primary mt-6 w-full">
          <Video className="size-[18px]" aria-hidden /> Entrar a la videollamada
        </a>
      )}

      {message && <p role="alert" className="mt-5 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-100">{message}</p>}

      {!active ? (
        <p className="mt-6 text-sm text-white/55">Esta reunión ya no se puede modificar.</p>
      ) : !canChange ? (
        <p className="mt-6 text-sm text-white/55">
          Falta muy poco para tu reunión y ya no es posible cambiarla en línea. Escríbenos por WhatsApp si necesitas ayuda.
        </p>
      ) : state === "confirm-cancel" ? (
        <div className="mt-6 rounded-2xl border border-red-400/25 bg-red-400/[.05] p-5">
          <p className="font-semibold">¿Seguro que quieres cancelar tu reunión?</p>
          <label htmlFor="cancel-reason" className="mt-4 block text-sm text-white/70">Motivo (opcional)</label>
          <textarea
            id="cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 500))}
            rows={3}
            className="mt-1.5 w-full rounded-xl border border-white/12 bg-white/[.04] px-4 py-3 text-[15px] text-white placeholder:text-white/30 focus:border-glow focus:outline-none"
            placeholder="Nos ayuda a mejorar"
          />
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={doCancel} disabled={busy} className="btn bg-red-500 text-white hover:bg-red-400">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <XCircle className="size-4" aria-hidden />} Sí, cancelar
            </button>
            <button type="button" onClick={() => setState("view")} disabled={busy} className="btn btn-ghost">No, conservarla</button>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={() => setState("reschedule")} className="btn btn-ghost">
            <RefreshCcw className="size-4" aria-hidden /> Reprogramar
          </button>
          <button type="button" onClick={() => setState("confirm-cancel")} className="btn btn-ghost text-red-200">
            <XCircle className="size-4" aria-hidden /> Cancelar reunión
          </button>
        </div>
      )}
      <div className="mt-6 text-center">
        <WhatsAppLink location="reserva_gestion">¿Dudas? Escríbenos por WhatsApp</WhatsAppLink>
      </div>
    </div>
  );
}

function Reschedule({
  current,
  token,
  onCancel,
  onDone,
}: {
  current: BookingPublic;
  token: string;
  onCancel: () => void;
  onDone: (b: BookingPublic, token?: string) => void;
}) {
  const [tz, setTz] = useState(current.timezone || "America/Hermosillo");
  const { view, setView, days, settings, loading, error, reload } = useAvailability(tz);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!current.timezone) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTz(browserTimeZone());
    }
  }, [current.timezone]);

  const confirm = async () => {
    if (!slot) return;
    setBusy(true);
    setMsg("");
    const res = await rescheduleBooking(token, slot, tz);
    setBusy(false);
    if (res.ok && res.booking) {
      onDone(res.booking, res.manage_token);
      return;
    }
    if (!res.ok && res.code === "slot_taken") {
      setSlot(null);
      reload();
    }
    setMsg(!res.ok ? res.error : "No pudimos reprogramar tu reunión.");
  };

  return (
    <div className="panel p-5 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Reprogramar</p>
          <h1 className="mt-2 font-display text-2xl font-bold">Elige una nueva fecha y hora</h1>
          <p className="mt-1 text-sm text-white/55">
            Actual: {fmtDateLong(current.start_at, tz)}, {fmtTime(current.start_at, tz)}
          </p>
        </div>
        <button type="button" onClick={onCancel} className="text-sm text-white/60 hover:text-white">Volver</button>
      </div>
      {settings?.demo && (
        <p role="note" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/[.07] p-3 text-xs text-amber-100/90">
          Modo demostración: horarios de ejemplo.
        </p>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:gap-8">
        <div>
          <Calendar tz={tz} view={view} setView={setView} days={days} settings={settings} loading={loading} selected={day} onSelect={(d) => { setDay(d); setSlot(null); }} />
          <div className="mt-4 border-t border-white/8 pt-4">
            <TimezoneSelect tz={tz} onChange={(z) => { setTz(z); setDay(null); setSlot(null); }} />
          </div>
        </div>
        <div>
          <SlotList tz={tz} day={day} slots={day ? days[day] ?? [] : []} selected={slot} onSelect={setSlot} loading={loading} error={error} onRetry={reload} />
          {msg && <p role="alert" className="mt-4 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-100">{msg}</p>}
          {slot && (
            <button type="button" onClick={confirm} disabled={busy} className="btn btn-primary mt-5 w-full" style={{ animation: "stepIn .4s ease-out" }}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CalendarDays className="size-4" aria-hidden />}
              Confirmar {fmtTime(slot, tz)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

