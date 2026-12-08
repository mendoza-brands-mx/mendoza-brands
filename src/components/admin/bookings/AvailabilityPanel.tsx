"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import {
  LIMITS_BOOKING,
  addDays,
  dateInTz,
  generateSlots,
  isValidTimeZone,
  parseHHMM,
  zonedToUtc,
} from "../../../../supabase/functions/_shared/booking-core";
import type { BookingSettings, NotificationToggles } from "../../../../supabase/functions/_shared/booking-core";
import { buttonClass, inputClass } from "../types";
import { WEEKDAYS, WEEKDAYS_SHORT, fmtInTz, fmtTime, loadAvailabilityConfig } from "./data";
import type { AvailabilityConfig } from "./data";

type Msg = { kind: "ok" | "error"; text: string } | null;

const TIMEZONES = [
  "America/Hermosillo",
  "America/Mexico_City",
  "America/Monterrey",
  "America/Tijuana",
  "America/Mazatlan",
  "America/Chihuahua",
  "America/Cancun",
  "America/Merida",
  "America/Bogota",
  "America/Lima",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/New_York",
  "Europe/Madrid",
];

const TOGGLES: { key: keyof NotificationToggles; label: string; hint: string }[] = [
  { key: "admin_telegram", label: "Aviso al admin por Telegram", hint: "TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID" },
  { key: "admin_email", label: "Aviso al admin por correo", hint: "RESEND_API_KEY + NOTIFY_EMAIL_TO/FROM" },
  { key: "admin_whatsapp", label: "Aviso al admin por WhatsApp", hint: "WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_NOTIFY_TO" },
  { key: "prospect_email", label: "Correo de confirmación al prospecto (.ics)", hint: "RESEND_API_KEY + dominio verificado" },
  { key: "reminder_24h", label: "Recordatorio 24 h antes", hint: "Requiere el cron (supabase/cron.sql)" },
  { key: "reminder_1h", label: "Recordatorio 1 h antes", hint: "Requiere el cron (supabase/cron.sql)" },
];

const NUMBERS: { key: "duration_min" | "slot_interval_min" | "buffer_min" | "min_notice_hours" | "max_days_ahead"; label: string; unit: string }[] = [
  { key: "duration_min", label: "Duración de la reunión", unit: "min" },
  { key: "slot_interval_min", label: "Intervalo entre inicios", unit: "min" },
  { key: "buffer_min", label: "Descanso entre reuniones", unit: "min" },
  { key: "min_notice_hours", label: "Anticipación mínima", unit: "horas" },
  { key: "max_days_ahead", label: "Días máximos a futuro", unit: "días" },
];

export function AvailabilityPanel({ supabase }: { supabase: SupabaseClient }) {
  const [config, setConfig] = useState<AvailabilityConfig | null>(null);
  const [draft, setDraft] = useState<BookingSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    try {
      const c = await loadAvailabilityConfig(supabase);
      setConfig(c);
      setDraft(c.settings);
      setError(null);
    } catch {
      setError("No se pudo leer la configuración. ¿Ejecutaste la migración 20261209000000_bookings.sql?");
    }
  }, [supabase]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 4500);
    return () => clearTimeout(t);
  }, [msg]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!isValidTimeZone(draft.admin_timezone)) return setMsg({ kind: "error", text: "Zona horaria inválida." });
    if (draft.meeting_url_fallback && !/^https:\/\/\S+$/.test(draft.meeting_url_fallback)) {
      return setMsg({ kind: "error", text: "El enlace de videollamada debe empezar con https://" });
    }
    setSaving(true);
    const { error: err } = await supabase
      .from("booking_settings")
      .update({
        duration_min: draft.duration_min,
        slot_interval_min: draft.slot_interval_min,
        buffer_min: draft.buffer_min,
        min_notice_hours: draft.min_notice_hours,
        max_days_ahead: draft.max_days_ahead,
        admin_timezone: draft.admin_timezone,
        meeting_mode: draft.meeting_mode.trim(),
        meeting_url_fallback: draft.meeting_url_fallback.trim(),
        notifications: draft.notifications,
      })
      .eq("id", 1);
    setSaving(false);
    if (err) return setMsg({ kind: "error", text: `No se pudo guardar: ${err.message}` });
    setMsg({ kind: "ok", text: "Ajustes guardados." });
    void reload();
  }

  async function addRule(weekday: number, start: string, end: string) {
    const s = parseHHMM(start);
    const en = parseHHMM(end);
    if (s === null || en === null || en <= s) return setMsg({ kind: "error", text: "La hora de fin debe ser posterior al inicio." });
    const { error: err } = await supabase.from("availability_rules").insert({ weekday, start_time: start, end_time: end });
    if (err) return setMsg({ kind: "error", text: "No se pudo añadir la ventana." });
    void reload();
  }

  async function removeRule(id: string) {
    const { error: err } = await supabase.from("availability_rules").delete().eq("id", id);
    if (err) return setMsg({ kind: "error", text: "No se pudo quitar la ventana." });
    void reload();
  }

  async function addBlock(b: { start_at: string; end_at: string; kind: string; reason: string }) {
    const { error: err } = await supabase.from("blocked_periods").insert({ ...b, reason: b.reason.trim() || null });
    if (err) return setMsg({ kind: "error", text: "No se pudo crear el bloqueo (revisa que el fin sea posterior al inicio)." });
    setMsg({ kind: "ok", text: "Bloqueo creado." });
    void reload();
  }

  async function removeBlock(id: string) {
    const { error: err } = await supabase.from("blocked_periods").delete().eq("id", id);
    if (err) return setMsg({ kind: "error", text: "No se pudo quitar el bloqueo." });
    void reload();
  }

  const [nowMs] = useState(() => Date.now());
  const preview = useMemo(() => {
    if (!config || !draft || !isValidTimeZone(draft.admin_timezone)) return [];
    const tz = draft.admin_timezone;
    const from = dateInTz(nowMs, tz);
    return generateSlots({ settings: draft, rules: config.rules, blocks: config.blocks, busy: [], from, to: addDays(from, 6), tz, now: nowMs });
  }, [config, draft, nowMs]);

  if (error) {
    return (
      <p className="mt-4 rounded-2xl border border-red-400/30 bg-red-400/5 p-4 text-sm text-red-200" role="alert">
        {error}
      </p>
    );
  }
  if (!config || !draft) {
    return (
      <p className="mt-6 flex items-center gap-2 text-sm text-[#9CA3AF]" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando disponibilidad…
      </p>
    );
  }
  // Zona guardada (la del borrador puede estar a medio escribir).
  const tz = config.settings.admin_timezone;

  return (
    <div className="w-full space-y-6 py-4">
      <header>
        <h2 className="text-lg font-semibold tracking-tight">Disponibilidad</h2>
        <p className="text-sm text-[#9CA3AF]">Lo que configures aquí define los horarios que ven los visitantes en el sitio.</p>
      </header>

      {/* Días y ventanas */}
      <section aria-labelledby="rules-title" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 id="rules-title" className="text-sm font-semibold">Días laborales y ventanas ({tz})</h3>
        <ul className="mt-3 divide-y divide-white/5">
          {[1, 2, 3, 4, 5, 6, 0].map((wd) => (
            <RuleRowEditor key={wd} weekday={wd} rules={config.rules.filter((r) => r.weekday === wd)} onAdd={addRule} onRemove={removeRule} />
          ))}
        </ul>
      </section>

      {/* Ajustes */}
      <form onSubmit={saveSettings} aria-labelledby="settings-title" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 id="settings-title" className="text-sm font-semibold">Reglas de agendamiento</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {NUMBERS.map((n) => {
            const lim = LIMITS_BOOKING[n.key];
            return (
              <div key={n.key}>
                <label htmlFor={`s-${n.key}`} className="mb-1 block text-xs text-[#9CA3AF]">
                  {n.label} ({n.unit})
                </label>
                <input
                  id={`s-${n.key}`}
                  type="number"
                  min={lim.min}
                  max={lim.max}
                  required
                  value={draft[n.key]}
                  onChange={(e) => setDraft({ ...draft, [n.key]: Math.round(Number(e.target.value)) })}
                  className={inputClass}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="s-tz" className="mb-1 block text-xs text-[#9CA3AF]">Zona horaria administrativa</label>
            <input id="s-tz" list="tz-list" value={draft.admin_timezone} onChange={(e) => setDraft({ ...draft, admin_timezone: e.target.value.trim() })} className={inputClass} />
            <datalist id="tz-list">
              {TIMEZONES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="s-mode" className="mb-1 block text-xs text-[#9CA3AF]">Modalidad (texto que ve el visitante)</label>
            <input id="s-mode" maxLength={120} required value={draft.meeting_mode} onChange={(e) => setDraft({ ...draft, meeting_mode: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label htmlFor="s-url" className="mb-1 block text-xs text-[#9CA3AF]">Enlace de videollamada por defecto (si no hay Google)</label>
            <input id="s-url" type="url" placeholder="https://zoom.us/j/…" value={draft.meeting_url_fallback} onChange={(e) => setDraft({ ...draft, meeting_url_fallback: e.target.value })} className={inputClass} />
          </div>
        </div>
        <fieldset className="mt-4">
          <legend className="text-xs font-semibold uppercase tracking-wide text-[#9CA3AF]">Notificaciones</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {TOGGLES.map((t) => (
              <label key={t.key} className="flex items-start gap-2 rounded-lg border border-white/10 p-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.notifications[t.key]}
                  onChange={(e) => setDraft({ ...draft, notifications: { ...draft.notifications, [t.key]: e.target.checked } })}
                  className="mt-0.5 h-4 w-4 accent-[#2563FF]"
                />
                <span>
                  {t.label}
                  <span className="block text-xs text-[#9CA3AF]">{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" disabled={saving} className={`${buttonClass} mt-4 bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Guardar ajustes
        </button>
      </form>

      {/* Bloqueos */}
      <section aria-labelledby="blocks-title" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 id="blocks-title" className="text-sm font-semibold">Bloqueos (días libres, horarios puntuales, vacaciones)</h3>
        <BlockForm tz={tz} onAdd={addBlock} />
        <ul className="mt-4 space-y-2">
          {config.blocks.length === 0 ? (
            <li className="text-sm text-[#9CA3AF]">Sin bloqueos próximos.</li>
          ) : (
            config.blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm">
                <span>
                  <span className="mr-2 rounded-full border border-white/10 px-2 py-0.5 text-xs text-[#9CA3AF]">{b.kind}</span>
                  {fmtInTz(b.start_at, tz)} → {fmtInTz(b.end_at, tz)}
                  {b.reason && <span className="text-[#9CA3AF]"> · {b.reason}</span>}
                </span>
                <button type="button" onClick={() => removeBlock(b.id)} className={`${buttonClass} border border-white/10 hover:bg-white/5`} aria-label={`Quitar bloqueo ${b.reason ?? ""}`}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))
          )}
        </ul>
      </section>

      {/* Vista previa */}
      <section aria-labelledby="preview-title" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 id="preview-title" className="text-sm font-semibold">Vista previa: próximos 7 días (sin contar reuniones ya agendadas)</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {preview.map((d) => (
            <div key={d.date} className="rounded-lg border border-white/10 p-2">
              <p className="text-xs font-semibold text-[#9CA3AF]">
                {WEEKDAYS_SHORT[new Date(`${d.date}T12:00:00Z`).getUTCDay()]} {d.date.slice(8)}
              </p>
              <p className="mt-1 text-xs text-white/80">{d.slots.length ? d.slots.map((s) => fmtTime(s, draft.admin_timezone)).join(" · ") : "—"}</p>
            </div>
          ))}
        </div>
      </section>

      {msg && (
        <div
          role={msg.kind === "error" ? "alert" : "status"}
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            msg.kind === "error" ? "border-red-400/30 bg-[#1a0d10] text-red-200" : "border-[#2563FF]/30 bg-[#0d1424] text-[#60A5FA]"
          }`}
        >
          {msg.text}
        </div>
      )}
    </div>
  );
}

function RuleRowEditor({
  weekday,
  rules,
  onAdd,
  onRemove,
}: {
  weekday: number;
  rules: { id: string; start: string; end: string }[];
  onAdd: (weekday: number, start: string, end: string) => void;
  onRemove: (id: string) => void;
}) {
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("13:00");
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span className={`w-24 text-sm font-medium ${rules.length ? "text-white" : "text-[#9CA3AF]"}`}>{WEEKDAYS[weekday]}</span>
      <div className="flex flex-1 flex-wrap gap-2">
        {rules.length === 0 && <span className="text-xs text-[#9CA3AF]">No laborable</span>}
        {rules.map((r) => (
          <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-[#2563FF]/30 bg-[#2563FF]/10 py-0.5 pl-3 pr-1 text-xs text-[#60A5FA]">
            {r.start}–{r.end}
            <button type="button" onClick={() => onRemove(r.id)} className="rounded-full p-1 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#60A5FA]" aria-label={`Quitar ${WEEKDAYS[weekday]} ${r.start}–${r.end}`}>
              <Trash2 className="h-3 w-3" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          onAdd(weekday, start, end);
        }}
      >
        <label className="sr-only" htmlFor={`rs-${weekday}`}>Inicio {WEEKDAYS[weekday]}</label>
        <input id={`rs-${weekday}`} type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} className={`${inputClass} w-28 [color-scheme:dark]`} />
        <span className="text-[#9CA3AF]">–</span>
        <label className="sr-only" htmlFor={`re-${weekday}`}>Fin {WEEKDAYS[weekday]}</label>
        <input id={`re-${weekday}`} type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} className={`${inputClass} w-28 [color-scheme:dark]`} />
        <button type="submit" className={`${buttonClass} border border-white/10 hover:bg-white/5`} aria-label={`Añadir ventana el ${WEEKDAYS[weekday]}`}>
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </form>
    </li>
  );
}

function BlockForm({ tz, onAdd }: { tz: string; onAdd: (b: { start_at: string; end_at: string; kind: string; reason: string }) => void }) {
  const [kind, setKind] = useState<"fecha" | "horario" | "vacaciones">("fecha");
  const [date, setDate] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("12:00");
  const [reason, setReason] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date) return;
    let s: number;
    let en: number;
    if (kind === "fecha") {
      s = zonedToUtc(date, 0, tz);
      en = zonedToUtc(addDays(date, 1), 0, tz);
    } else if (kind === "vacaciones") {
      const last = dateTo && dateTo >= date ? dateTo : date;
      s = zonedToUtc(date, 0, tz);
      en = zonedToUtc(addDays(last, 1), 0, tz);
    } else {
      const a = parseHHMM(from);
      const b = parseHHMM(to);
      if (a === null || b === null || b <= a) return;
      s = zonedToUtc(date, a, tz);
      en = zonedToUtc(date, b, tz);
    }
    onAdd({ start_at: new Date(s).toISOString(), end_at: new Date(en).toISOString(), kind, reason });
    setReason("");
  }

  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      <div>
        <label htmlFor="b-kind" className="mb-1 block text-xs text-[#9CA3AF]">Tipo</label>
        <select id="b-kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={inputClass}>
          <option value="fecha">Fecha completa</option>
          <option value="horario">Horario puntual</option>
          <option value="vacaciones">Vacaciones (rango)</option>
        </select>
      </div>
      <div>
        <label htmlFor="b-date" className="mb-1 block text-xs text-[#9CA3AF]">{kind === "vacaciones" ? "Desde" : "Fecha"}</label>
        <input id="b-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
      </div>
      {kind === "vacaciones" && (
        <div>
          <label htmlFor="b-date-to" className="mb-1 block text-xs text-[#9CA3AF]">Hasta (incluido)</label>
          <input id="b-date-to" type="date" required min={date} value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
        </div>
      )}
      {kind === "horario" && (
        <>
          <div>
            <label htmlFor="b-from" className="mb-1 block text-xs text-[#9CA3AF]">De</label>
            <input id="b-from" type="time" required value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
          </div>
          <div>
            <label htmlFor="b-to" className="mb-1 block text-xs text-[#9CA3AF]">A</label>
            <input id="b-to" type="time" required value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
          </div>
        </>
      )}
      <div className="lg:col-span-2">
        <label htmlFor="b-reason" className="mb-1 block text-xs text-[#9CA3AF]">Motivo (opcional)</label>
        <input id="b-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Feriado, viaje, junta…" className={inputClass} />
      </div>
      <div className="flex items-end">
        <button type="submit" className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
          <Plus className="h-4 w-4" aria-hidden /> Bloquear
        </button>
      </div>
    </form>
  );
}
