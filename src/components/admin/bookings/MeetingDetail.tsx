"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CalendarX2, History, Loader2, Mail, MessageCircle, Phone, RefreshCw, Repeat, Video, X } from "lucide-react";
import { BOOKING_STATUSES, GOALS } from "@/lib/booking-api";
import { BUDGET_RANGES, KNOWN_SOURCES, SERVICE_TYPES, labelFor } from "@/lib/leads-api";
import { addDays, dateInTz, generateSlots } from "../../../../supabase/functions/_shared/booking-core";
import type { BookingStatus } from "../../../../supabase/functions/_shared/booking-core";
import { formatDateTime } from "../csv";
import { buttonClass, formatPhone, inputClass, waNumber } from "../types";
import { LeadNotes } from "./LeadNotes";
import { BOOKING_STATUS_COLORS, SYNC_LABELS, callFunction, fmtInTz, fmtTime } from "./data";
import type { AvailabilityConfig, Booking, BookingEvent } from "./data";

type Props = {
  supabase: SupabaseClient;
  booking: Booking;
  config: AvailabilityConfig;
  onClose: () => void;
  onStatusChange: (s: BookingStatus) => void;
  onChanged: (message: string) => void;
  onError: (message: string) => void;
};

const ACTIONS: Record<string, string> = {
  creada: "Reserva creada",
  reprogramada: "Reprogramada",
  cancelada: "Cancelada",
  estado: "Cambio de estado",
  google_sync_ok: "Google sincronizado",
  google_sync_fallido: "Google falló",
  recordatorio_24h: "Recordatorio 24 h",
  recordatorio_1h: "Recordatorio 1 h",
  notificacion: "Notificaciones",
};

export function MeetingDetail({ supabase, booking: b, config, onClose, onStatusChange, onChanged, onError }: Props) {
  const tz = config.settings.admin_timezone;
  const active = b.status === "confirmada" || b.status === "reprogramada";
  const [events, setEvents] = useState<BookingEvent[]>([]);
  const [busy, setBusy] = useState<"sync" | "reschedule" | "cancel" | null>(null);
  const [mode, setMode] = useState<"none" | "reschedule" | "cancel">("none");
  const [date, setDate] = useState(dateInTz(Date.parse(b.start_at), tz));
  const [slots, setSlots] = useState<string[] | null>(null);
  const [slot, setSlot] = useState("");
  const [reason, setReason] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadEvents = useCallback(async () => {
    const { data } = await supabase
      .from("booking_events")
      .select("id,booking_id,action,actor,detail,created_at")
      .eq("booking_id", b.id)
      .order("created_at", { ascending: false })
      .limit(50);
    setEvents((data ?? []) as BookingEvent[]);
  }, [supabase, b.id]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !panelRef.current) return;
      const f = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  // Horarios disponibles para reprogramar (misma generación que el servidor;
  // el servidor vuelve a verificar, incluido Google Calendar).
  useEffect(() => {
    if (mode !== "reschedule" || !date) return;
    let alive = true;
    setSlots(null);
    setSlot("");
    const from = new Date(Date.parse(`${date}T00:00:00Z`) - 2 * 86_400_000).toISOString();
    const to = new Date(Date.parse(`${addDays(date, 1)}T00:00:00Z`) + 2 * 86_400_000).toISOString();
    supabase
      .from("bookings")
      .select("id,start_at,end_at")
      .in("status", ["confirmada", "reprogramada"])
      .lt("start_at", to)
      .gt("end_at", from)
      .neq("id", b.id)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setSlots([]);
          return;
        }
        const days = generateSlots({
          settings: config.settings,
          rules: config.rules,
          blocks: config.blocks,
          busy: (data ?? []) as { start_at: string; end_at: string }[],
          from: date,
          to: date,
          tz,
          now: Date.now(),
          ignoreNotice: true,
        });
        setSlots(days[0]?.slots ?? []);
      });
    return () => {
      alive = false;
    };
  }, [mode, date, supabase, b.id, config, tz]);

  async function retrySync() {
    setBusy("sync");
    const r = await callFunction<{ results: { google_sync_status: string; error?: string }[] }>(supabase, "booking", { action: "retry_sync", id: b.id });
    setBusy(null);
    if (!r.ok) return onError(r.error);
    const st = r.data.results?.[0]?.google_sync_status;
    if (st === "sincronizado") onChanged("Sincronizado con Google Calendar.");
    else onError(`No se pudo sincronizar: ${r.data.results?.[0]?.error ?? SYNC_LABELS[st ?? ""] ?? st}`);
  }

  async function doReschedule() {
    if (!slot) return;
    setBusy("reschedule");
    const r = await callFunction(supabase, "booking", { action: "admin_reschedule", id: b.id, start_at: slot });
    setBusy(null);
    if (!r.ok) return onError(r.error);
    onChanged(`Reprogramada para ${fmtInTz(slot, tz)}. Se notificó al prospecto.`);
    onClose();
  }

  async function doCancel() {
    setBusy("cancel");
    const r = await callFunction(supabase, "booking", { action: "admin_cancel", id: b.id, reason: reason.trim() || undefined });
    setBusy(null);
    if (!r.ok) return onError(r.error);
    onChanged("Reunión cancelada. Se notificó al prospecto.");
    onClose();
  }

  const lead = b.lead;
  const wa = lead ? waNumber(lead.phone) : "";
  const tracking: [string, string | null][] = [
    ["utm_source", b.utm_source],
    ["utm_medium", b.utm_medium],
    ["utm_campaign", b.utm_campaign],
    ["utm_term", b.utm_term],
    ["utm_content", b.utm_content],
    ["gclid", b.gclid],
    ["fbclid", b.fbclid],
    ["Referrer", b.referrer],
    ["Página de llegada", b.landing_page],
  ];
  const notif = (b.notifications ?? {}) as Record<string, Record<string, string>>;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="meeting-title"
        className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-white/10 bg-[#0B0E15] shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/10 bg-[#0B0E15]/95 px-6 py-4 backdrop-blur">
          <div className="min-w-0">
            <h2 id="meeting-title" className="truncate text-lg font-semibold">
              {lead?.full_name ?? "Reunión"}
            </h2>
            <p className="truncate text-sm capitalize text-[#9CA3AF]">
              {fmtInTz(b.start_at, tz, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} – {fmtTime(b.end_at, tz)}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className={`${buttonClass} border border-white/10 hover:bg-white/5`} aria-label="Cerrar detalle">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-6 px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="meeting-status" className="sr-only">
              Estado de la reunión
            </label>
            <select
              id="meeting-status"
              value={b.status}
              onChange={(e) => {
                const v = e.target.value as BookingStatus;
                if (v === "cancelada") setMode("cancel");
                else onStatusChange(v);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${BOOKING_STATUS_COLORS[b.status] ?? ""}`}
            >
              {BOOKING_STATUSES.map((s) => (
                <option key={s.value} value={s.value} className="bg-[#080A0F] text-white">
                  {s.label}
                </option>
              ))}
            </select>
            {b.meeting_url && (
              <a href={b.meeting_url} target="_blank" rel="noopener noreferrer" className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}>
                <Video className="h-4 w-4" aria-hidden /> Entrar a la reunión
              </a>
            )}
            {lead && (
              <>
                <a href={`mailto:${lead.email}`} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                  <Mail className="h-4 w-4" aria-hidden /> Correo
                </a>
                <a href={`tel:+${wa}`} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                  <Phone className="h-4 w-4" aria-hidden /> Llamar
                </a>
                <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                  <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
                </a>
              </>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="text-[#9CA3AF]">Google Calendar: </span>
                <span className={b.google_sync_status === "fallido" ? "text-red-300" : b.google_sync_status === "sincronizado" ? "text-emerald-300" : "text-white/90"}>
                  {SYNC_LABELS[b.google_sync_status] ?? b.google_sync_status}
                </span>
              </span>
              {(b.google_sync_status === "fallido" || b.google_sync_status === "pendiente") && (
                <button type="button" onClick={retrySync} disabled={busy !== null} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                  {busy === "sync" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
                  Reintentar sincronización
                </button>
              )}
            </p>
            {b.google_sync_error && <p className="mt-2 break-words font-mono text-xs text-red-200/80">{b.google_sync_error}</p>}
            <p className="mt-2 text-xs text-[#9CA3AF]">
              Zona del prospecto: {b.timezone} ({fmtInTz(b.start_at, b.timezone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} para él)
            </p>
          </div>

          {active && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setMode(mode === "reschedule" ? "none" : "reschedule")} aria-expanded={mode === "reschedule"} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                <Repeat className="h-4 w-4" aria-hidden /> Reprogramar
              </button>
              <button type="button" onClick={() => setMode(mode === "cancel" ? "none" : "cancel")} aria-expanded={mode === "cancel"} className={`${buttonClass} border border-red-400/30 text-red-200 hover:bg-red-400/10`}>
                <CalendarX2 className="h-4 w-4" aria-hidden /> Cancelar reunión
              </button>
            </div>
          )}

          {active && mode === "reschedule" && (
            <section aria-labelledby="resched-title" className="space-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <h3 id="resched-title" className="text-sm font-semibold">Elegir nuevo horario ({tz})</h3>
              <div>
                <label htmlFor="resched-date" className="mb-1 block text-xs text-[#9CA3AF]">Fecha</label>
                <input id="resched-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
              </div>
              {slots === null ? (
                <p className="text-sm text-[#9CA3AF]" role="status">Calculando horarios…</p>
              ) : slots.length === 0 ? (
                <p className="text-sm text-[#9CA3AF]">No hay horarios libres ese día.</p>
              ) : (
                <div role="radiogroup" aria-label="Horarios disponibles" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {slots.map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={slot === s}
                      onClick={() => setSlot(s)}
                      className={`rounded-lg border px-2 py-1.5 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${slot === s ? "border-[#2563FF] bg-[#2563FF] text-white" : "border-white/10 hover:bg-white/5"}`}
                    >
                      {fmtTime(s, tz)}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-[#9CA3AF]">Como administrador puedes ignorar la anticipación mínima. Se avisará al prospecto y se actualizará Google Calendar.</p>
              <button type="button" onClick={doReschedule} disabled={!slot || busy !== null} className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}>
                {busy === "reschedule" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Confirmar nuevo horario
              </button>
            </section>
          )}

          {active && mode === "cancel" && (
            <section aria-labelledby="cancel-title" className="space-y-3 rounded-xl border border-red-400/30 bg-red-400/5 p-4">
              <h3 id="cancel-title" className="text-sm font-semibold">Cancelar la reunión</h3>
              <label htmlFor="cancel-reason" className="block text-xs text-[#9CA3AF]">Motivo (opcional, se guarda en el historial)</label>
              <textarea id="cancel-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />
              <p className="text-xs text-[#9CA3AF]">Se borrará el evento de Google Calendar y se avisará al prospecto por correo.</p>
              <button type="button" onClick={doCancel} disabled={busy !== null} className={`${buttonClass} bg-red-500/80 text-white hover:bg-red-500`}>
                {busy === "cancel" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Sí, cancelar reunión
              </button>
            </section>
          )}

          {lead && (
            <Section title="Prospecto">
              <Field label="Empresa" value={lead.company} />
              <Field label="Correo" value={lead.email} />
              <Field label="Teléfono" value={formatPhone(lead.phone)} />
              <Field label="Ciudad" value={lead.city} />
              <Field label="Servicio" value={labelFor(SERVICE_TYPES, lead.service_type)} />
              <Field label="Presupuesto" value={labelFor(BUDGET_RANGES, lead.budget) || "—"} />
              <Field label="Objetivo" value={labelFor(GOALS, b.goal) || "—"} />
              <Field label="Negocio" value={b.business_url ?? "—"} />
              <Field label="Fuente" value={labelFor(KNOWN_SOURCES, b.source)} />
              <Field label="Reservó el" value={formatDateTime(b.created_at)} />
              {b.cancel_reason && <Field label="Motivo de cancelación" value={b.cancel_reason} />}
            </Section>
          )}

          <Section title="Seguimiento de campaña">
            {tracking.some(([, v]) => v) ? (
              tracking.filter(([, v]) => v).map(([k, v]) => <Field key={k} label={k} value={v ?? ""} mono />)
            ) : (
              <p className="col-span-2 text-sm text-[#9CA3AF]">Sin parámetros UTM ni referrer.</p>
            )}
          </Section>

          {Object.keys(notif).length > 0 && (
            <Section title="Notificaciones">
              {Object.entries(notif).map(([kind, res]) => (
                <Field
                  key={kind}
                  label={kind}
                  value={Object.entries(res ?? {})
                    .filter(([k]) => k !== "at")
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ")}
                  mono
                />
              ))}
            </Section>
          )}

          <section aria-labelledby="history-title">
            <h3 id="history-title" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#9CA3AF]">
              <History className="h-4 w-4" aria-hidden /> Historial
            </h3>
            <ol className="space-y-2 border-l border-white/10 pl-4">
              {events.length === 0 ? (
                <li className="text-sm text-[#9CA3AF]">Sin eventos.</li>
              ) : (
                events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <span className="text-white/90">{ACTIONS[e.action] ?? e.action}</span>
                    <span className="text-[#9CA3AF]"> · {e.actor} · {formatDateTime(e.created_at)}</span>
                    {e.action === "estado" && typeof e.detail.to === "string" && (
                      <span className="text-[#9CA3AF]"> → {labelFor(BOOKING_STATUSES, e.detail.to)}</span>
                    )}
                    {e.action === "reprogramada" && typeof e.detail.to === "string" && <span className="text-[#9CA3AF]"> → {fmtInTz(e.detail.to, tz)}</span>}
                  </li>
                ))
              )}
            </ol>
          </section>

          {lead && <LeadNotes supabase={supabase} leadId={lead.id} />}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#9CA3AF]">{title}</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">{children}</dl>
    </section>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[#9CA3AF]">{label}</dt>
      <dd className={`break-words text-sm text-white/90 ${mono ? "font-mono text-xs" : ""}`}>{value || "—"}</dd>
    </div>
  );
}
