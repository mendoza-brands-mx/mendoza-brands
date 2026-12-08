"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarCheck2, Check, Clock, Info, MessagesSquare, Sparkles, Target, Video } from "lucide-react";
import { createBooking, validateBookingInput, type BookingPublic } from "@/lib/booking-api";
import { getAttribution } from "@/lib/attribution";
import { track } from "@/lib/tracking";
import { Calendar, SlotList, TimezoneSelect, useAvailability } from "./Picker";
import BookingForm, { emptyForm, type FormFields } from "./BookingForm";
import Confirmation from "./Confirmation";
import { browserTimeZone } from "./time";

const STEPS = ["Fecha", "Horario", "Tus datos", "Confirmación"];

export default function BookingWidget() {
  const [tz, setTz] = useState("America/Hermosillo");
  const { view, setView, days, settings, loading, error, reload } = useAvailability(tz);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [stage, setStage] = useState<"pick" | "form" | "done">("pick");
  const [values, setValues] = useState<FormFields>(emptyForm);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState("");
  const [pickNotice, setPickNotice] = useState("");
  const [result, setResult] = useState<{ booking: BookingPublic; token: string } | null>(null);
  const startedAt = useRef<number | null>(null);
  const hp = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const autoAdvanced = useRef(false);

  // Zona del visitante (después de montar para no romper la hidratación)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTz(browserTimeZone());
  }, []);

  // Evento: el calendario se vio
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (track.calendarView(), io.disconnect()), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Al cargar un mes: conservar el día elegido si sigue disponible; si no, preseleccionar el primero disponible
  useEffect(() => {
    if (loading || stage !== "pick") return;
    const avail = Object.keys(days).filter((d) => days[d].length).sort();
    if (day && days[day]?.length) {
      if (slot && !days[day].includes(slot)) setSlot(null);
      return;
    }
    if (avail.length) {
      setDay(avail[0]);
      setSlot(null);
    } else {
      setDay(null);
      // Si el mes actual ya no tiene huecos, avanzar una vez al siguiente
      if (view && !autoAdvanced.current && !error) {
        autoAdvanced.current = true;
        const d = new Date(Date.UTC(view.y, view.m + 1, 1));
        setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, loading]);

  const step = stage === "done" ? 3 : stage === "form" ? 2 : slot ? 2 : day ? 1 : 0;
  const duration = settings?.duration_min ?? 30;
  const mode = settings?.meeting_mode ?? "Videollamada";

  const chooseDay = (d: string) => {
    setDay(d);
    setSlot(null);
    setPickNotice("");
    track.dateSelect();
    // En móvil, llevar a los horarios
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setTimeout(() => document.getElementById("bk-slots")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  const chooseSlot = (iso: string) => {
    setSlot(iso);
    track.timeSelect();
    setServerError("");
    setStage("form");
    setTimeout(() => root.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  const onFirstInput = () => {
    if (startedAt.current === null) {
      startedAt.current = Date.now();
      track.bookingFormStart();
    }
  };

  const submit = async () => {
    if (!slot || sending) return;
    const input = {
      start_at: slot,
      timezone: tz,
      ...values,
      budget: values.budget || undefined,
      goal: values.goal || undefined,
      business_url: values.business_url || undefined,
      consent,
      hp: hp.current?.value || "",
      started_at: startedAt.current ?? Date.now(),
      attribution: getAttribution(),
    };
    const v = validateBookingInput(input);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setSending(true);
    setServerError("");
    const res = await createBooking(input);
    setSending(false);
    if (res.ok && res.booking && res.manage_token) {
      setResult({ booking: res.booking, token: res.manage_token });
      setStage("done");
      track.bookingConfirmed(res.booking.id, { service_type: values.service_type, budget: values.budget || undefined });
      setTimeout(() => root.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      return;
    }
    if (!res.ok && res.code === "slot_taken") {
      // Otro visitante tomó el horario: volver al calendario conservando los datos
      setSlot(null);
      setStage("pick");
      setPickNotice("Ese horario se acaba de ocupar. Elige otro; tus datos se conservan.");
      reload();
      return;
    }
    if (!res.ok) {
      if (res.errors) setErrors(res.errors);
      setServerError(res.error);
    } else {
      setServerError("No pudimos confirmar tu reserva. Inténtalo de nuevo o escríbenos por WhatsApp.");
    }
  };

  return (
    <div ref={root} className="panel relative overflow-hidden p-4 sm:p-6 lg:p-8" style={{ scrollMarginTop: 96 }}>
      <div className="pointer-events-none absolute -top-40 left-1/3 size-96 rounded-full bg-electric/15 blur-[100px]" />

      {/* Progreso */}
      <ol className="relative mb-6 flex items-center gap-2 sm:gap-3" aria-label="Progreso de la reserva">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === step ? "step" : undefined}>
            <span
              className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-all duration-500 ${
                i < step ? "bg-electric text-white" : i === step ? "bg-white text-ink shadow-[0_0_20px_-2px_var(--c-glow)]" : "border border-white/15 text-white/40"
              }`}
            >
              {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className={`hidden text-xs sm:inline ${i <= step ? "text-white" : "text-white/40"}`}>{s}</span>
            {i < STEPS.length - 1 && (
              <span className="relative h-px flex-1 overflow-hidden bg-white/10">
                <span className="absolute inset-y-0 left-0 bg-electric transition-[width] duration-700" style={{ width: i < step ? "100%" : "0%" }} />
              </span>
            )}
          </li>
        ))}
      </ol>

      {settings?.demo && stage !== "done" && (
        <p role="note" className="relative mb-5 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/[.07] p-3 text-xs text-amber-100/90">
          <Info className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
          Modo demostración: estos horarios son de ejemplo y las reservas no se guardan hasta conectar la base de datos.
        </p>
      )}

      {stage === "done" && result ? (
        <Confirmation booking={result.booking} token={result.token} />
      ) : (
        <div className="relative grid gap-6 lg:grid-cols-[0.9fr_1.25fr_0.85fr] lg:gap-0 lg:divide-x lg:divide-white/10">
          {/* Izquierda: información */}
          <aside className="hidden lg:block lg:pr-7">
            <p className="eyebrow">Asesoría estratégica</p>
            <h3 className="mt-3 font-display text-2xl font-bold leading-tight tracking-tight">Estrategia gratuita para tu negocio de pintura</h3>
            <ul className="mt-5 space-y-3 text-sm text-white/75">
              <li className="flex items-center gap-3"><Clock className="size-4 shrink-0 text-glow" aria-hidden /> Reunión gratuita de {duration} minutos</li>
              <li className="flex items-center gap-3"><Video className="size-4 shrink-0 text-glow" aria-hidden /> {mode}</li>
              <li className="flex items-center gap-3"><Target className="size-4 shrink-0 text-glow" aria-hidden /> Análisis inicial de tu negocio</li>
              <li className="flex items-center gap-3"><Sparkles className="size-4 shrink-0 text-glow" aria-hidden /> Estrategia personalizada de publicidad</li>
              <li className="flex items-center gap-3"><MessagesSquare className="size-4 shrink-0 text-glow" aria-hidden /> Sin compromiso de contratación</li>
            </ul>
            <div className="mt-6 hidden rounded-2xl border border-white/10 bg-white/[.03] p-4 text-xs leading-relaxed text-white/55 lg:block">
              <CalendarCheck2 className="mb-2 size-5 text-glow" aria-hidden />
              Primero elige el día y la hora. Solo después te pediremos tus datos.
            </div>
          </aside>

          {stage === "form" && slot ? (
            <div className="lg:col-span-2 lg:pl-7" style={{ animation: "stepIn .6s cubic-bezier(.16,1,.3,1)" }}>
              <BookingForm
                slot={slot}
                tz={tz}
                duration={duration}
                mode={mode}
                values={values}
                setValues={setValues}
                consent={consent}
                setConsent={setConsent}
                errors={errors}
                setErrors={setErrors}
                sending={sending}
                serverError={serverError}
                onBack={() => {
                  setStage("pick");
                  setServerError("");
                }}
                onSubmit={submit}
                onFirstInput={onFirstInput}
                honeypotRef={hp}
              />
            </div>
          ) : (
            <>
              {/* Centro: calendario */}
              <div className="lg:px-7" style={{ animation: "stepIn .5s cubic-bezier(.16,1,.3,1)" }}>
                <p className="mb-4 text-sm font-semibold text-white/85">1. Selecciona una fecha</p>
                <Calendar tz={tz} view={view} setView={setView} days={days} settings={settings} loading={loading} selected={day} onSelect={chooseDay} />
                <div className="mt-4 border-t border-white/8 pt-4">
                  <TimezoneSelect tz={tz} onChange={(z) => { setTz(z); setDay(null); setSlot(null); autoAdvanced.current = false; }} />
                </div>
              </div>
              {/* Derecha: horarios */}
              <div id="bk-slots" className="lg:pl-7" style={{ scrollMarginTop: 96 }}>
                <p className="mb-4 text-sm font-semibold text-white/85">2. Elige un horario</p>
                {pickNotice && <p role="alert" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2.5 text-xs text-amber-100">{pickNotice}</p>}
                {!loading && !error && Object.keys(days).length === 0 ? (
                  <p className="text-sm text-white/50">No hay horarios disponibles este mes. Prueba el mes siguiente o escríbenos por WhatsApp.</p>
                ) : (
                  <SlotList tz={tz} day={day} slots={day ? days[day] ?? [] : []} selected={slot} onSelect={chooseSlot} loading={loading} error={error} onRetry={reload} />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
