"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BarChart3, ChevronLeft, ChevronRight, Download, Loader2, RefreshCw } from "lucide-react";
import { BOOKING_STATUSES, GOALS } from "@/lib/booking-api";
import { BUDGET_RANGES, KNOWN_SOURCES, SERVICE_TYPES, labelFor } from "@/lib/leads-api";
import { DEFAULT_SETTINGS, addDays, dateInTz, zonedToUtc } from "../../../../supabase/functions/_shared/booking-core";
import type { BookingSettings, BookingStatus } from "../../../../supabase/functions/_shared/booking-core";
import { toCsv } from "../csv";
import { buttonClass, inputClass } from "../types";
import { DayView, ListView, MonthView, WeekView, rangeFor } from "./CalendarViews";
import type { View } from "./CalendarViews";
import { BookingStatsPanel } from "./BookingStatsPanel";
import { MeetingDetail } from "./MeetingDetail";
import { BOOKING_COLUMNS, SYNC_LABELS, fmtInTz, loadAvailabilityConfig, normalizeBooking } from "./data";
import type { AvailabilityConfig, Booking, BookingStats } from "./data";

type Toast = { kind: "ok" | "error"; text: string } | null;
const VIEWS: { id: View; label: string }[] = [
  { id: "dia", label: "Día" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mes" },
  { id: "lista", label: "Lista" },
];

export function MeetingsPanel({ supabase }: { supabase: SupabaseClient }) {
  const [config, setConfig] = useState<AvailabilityConfig | null>(null);
  const settings: BookingSettings = config?.settings ?? DEFAULT_SETTINGS;
  const tz = settings.admin_timezone;
  const [nowMs] = useState(() => Date.now());
  const today = dateInTz(nowMs, tz);
  const [view, setView] = useState<View>("semana");
  const [anchor, setAnchor] = useState(today);
  const [listTo, setListTo] = useState(addDays(today, 30));
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stats, setStats] = useState<BookingStats | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    loadAvailabilityConfig(supabase)
      .then(setConfig)
      .catch(() => setLoadError("No se pudo leer la configuración de reservas. ¿Ejecutaste la migración 20261209000000_bookings.sql?"));
  }, [supabase, reloadKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const range = useMemo(() => {
    if (view === "lista") return { from: anchor, to: listTo < anchor ? anchor : listTo };
    return rangeFor(view, anchor);
  }, [view, anchor, listTo]);

  const query = useCallback(() => {
    const fromIso = new Date(zonedToUtc(range.from, 0, tz)).toISOString();
    const toIso = new Date(zonedToUtc(addDays(range.to, 1), 0, tz)).toISOString();
    let q = supabase.from("bookings").select(BOOKING_COLUMNS).gte("start_at", fromIso).lt("start_at", toIso);
    if (status) q = q.eq("status", status);
    return q.order("start_at", { ascending: true }).limit(2000);
  }, [supabase, range, tz, status]);

  useEffect(() => {
    const n = ++seq.current;
    setLoading(true);
    query().then(({ data, error }) => {
      if (n !== seq.current) return;
      setLoading(false);
      if (error) {
        setLoadError("No se pudieron cargar las reuniones. Revisa tu conexión o tus permisos.");
        return;
      }
      setLoadError(null);
      setRows((data ?? []).map(normalizeBooking));
    });
  }, [query, reloadKey]);

  const loadStats = useCallback(async () => {
    const { data, error } = await supabase.rpc("booking_stats");
    if (!error) setStats(data as BookingStats);
  }, [supabase]);

  useEffect(() => {
    if (showStats) void loadStats();
  }, [showStats, loadStats, reloadKey]);

  function move(dir: -1 | 1) {
    const step = view === "dia" ? 1 : view === "semana" ? 7 : view === "lista" ? 31 : 0;
    if (view === "mes") {
      const [y, m] = anchor.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchor(d.toISOString().slice(0, 10));
      return;
    }
    setAnchor(addDays(anchor, dir * step));
    if (view === "lista") setListTo(addDays(listTo, dir * step));
  }

  const changeStatus = useCallback(
    async (id: string, next: BookingStatus) => {
      const prev = rows.find((r) => r.id === id)?.status;
      if (!prev || prev === next) return;
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status: next } : r)));
      const { data, error } = await supabase.from("bookings").update({ status: next }).eq("id", id).select("id,status");
      if (error || !data || data.length !== 1) {
        setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status: prev } : r)));
        setToast({
          kind: "error",
          text: error?.code === "23P01" ? "Ese horario ya está ocupado por otra reunión activa." : "No se pudo cambiar el estado. Se restauró el valor anterior.",
        });
        return;
      }
      setToast({ kind: "ok", text: `Estado actualizado: ${labelFor(BOOKING_STATUSES, next)}.` });
    },
    [rows, supabase],
  );

  function exportCsv() {
    const headers = [
      "Fecha (zona admin)",
      "Zona del prospecto",
      "Duración (min)",
      "Estado",
      "Nombre",
      "Empresa",
      "Correo",
      "Teléfono",
      "Ciudad",
      "Servicio",
      "Presupuesto",
      "Objetivo",
      "Negocio",
      "Fuente",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "gclid",
      "fbclid",
      "Referrer",
      "Página de llegada",
      "Enlace reunión",
      "Google",
      "Motivo cancelación",
      "Reservada el",
      "ID",
    ];
    const data = rows.map((b) => [
      fmtInTz(b.start_at, tz, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
      b.timezone,
      Math.round((Date.parse(b.end_at) - Date.parse(b.start_at)) / 60000),
      labelFor(BOOKING_STATUSES, b.status),
      b.lead?.full_name,
      b.lead?.company,
      b.lead?.email,
      b.lead?.phone,
      b.lead?.city,
      labelFor(SERVICE_TYPES, b.lead?.service_type),
      labelFor(BUDGET_RANGES, b.lead?.budget),
      labelFor(GOALS, b.goal),
      b.business_url,
      labelFor(KNOWN_SOURCES, b.source),
      b.utm_source,
      b.utm_medium,
      b.utm_campaign,
      b.utm_term,
      b.utm_content,
      b.gclid,
      b.fbclid,
      b.referrer,
      b.landing_page,
      b.meeting_url,
      SYNC_LABELS[b.google_sync_status] ?? b.google_sync_status,
      b.cancel_reason,
      fmtInTz(b.created_at, tz, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
      b.id,
    ]);
    const blob = new Blob([toCsv(headers, data)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reuniones-${range.from}_${range.to}${status ? `-${status}` : ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast({ kind: "ok", text: `Exportadas ${rows.length} reuniones.` });
  }

  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const noonIso = new Date(zonedToUtc(anchor, 12 * 60, tz)).toISOString();
  const title =
    view === "dia"
      ? fmtInTz(noonIso, tz, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : view === "mes"
        ? fmtInTz(noonIso, tz, { month: "long", year: "numeric" })
        : `${range.from} → ${range.to}`;

  return (
    <div className="w-full py-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Reuniones</h2>
          <p className="text-sm text-[#9CA3AF]">
            Horarios en <strong className="text-white/90">{tz}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setShowStats((v) => !v)} aria-pressed={showStats} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
            <BarChart3 className="h-4 w-4" aria-hidden /> Estadísticas
          </button>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={`${buttonClass} border border-white/10 hover:bg-white/5`} aria-label="Recargar reuniones">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
          </button>
          <button type="button" onClick={exportCsv} disabled={rows.length === 0} className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}>
            <Download className="h-4 w-4" aria-hidden /> Exportar CSV
          </button>
        </div>
      </header>

      {showStats && (
        <section aria-label="Estadísticas de reuniones" className="mt-4">
          <BookingStatsPanel stats={stats} />
        </section>
      )}

      <section aria-label="Controles del calendario" className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        <div role="group" aria-label="Vista" className="flex rounded-lg border border-white/10 p-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
              className={`rounded-md px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${view === v.id ? "bg-[#2563FF] text-white" : "text-[#9CA3AF] hover:text-white"}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => move(-1)} className={`${buttonClass} border border-white/10 hover:bg-white/5`} aria-label="Anterior">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" onClick={() => setAnchor(today)} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
            Hoy
          </button>
          <button type="button" onClick={() => move(1)} className={`${buttonClass} border border-white/10 hover:bg-white/5`} aria-label="Siguiente">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div>
          <label htmlFor="m-from" className="mb-1 block text-xs text-[#9CA3AF]">
            {view === "lista" ? "Desde" : "Ir a fecha"}
          </label>
          <input id="m-from" type="date" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
        </div>
        {view === "lista" && (
          <div>
            <label htmlFor="m-to" className="mb-1 block text-xs text-[#9CA3AF]">
              Hasta
            </label>
            <input id="m-to" type="date" value={listTo} min={anchor} onChange={(e) => e.target.value && setListTo(e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
          </div>
        )}
        <div>
          <label htmlFor="m-status" className="mb-1 block text-xs text-[#9CA3AF]">
            Estado
          </label>
          <select id="m-status" value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
            <option value="">Todos</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <p className="ml-auto text-sm capitalize text-white/90" aria-live="polite">
          {title} · {loading ? <Loader2 className="inline h-3 w-3 animate-spin" aria-label="Cargando" /> : `${rows.length} reunión${rows.length === 1 ? "" : "es"}`}
        </p>
      </section>

      <div className={`mt-4 ${loading ? "opacity-60" : ""}`}>
        {loadError ? (
          <p className="rounded-2xl border border-red-400/30 bg-red-400/5 p-4 text-sm text-red-200" role="alert">
            {loadError}
          </p>
        ) : view === "dia" ? (
          <DayView rows={rows} tz={tz} date={anchor} onSelect={setSelectedId} />
        ) : view === "semana" ? (
          <WeekView rows={rows} tz={tz} anchor={anchor} today={today} onSelect={setSelectedId} />
        ) : view === "mes" ? (
          <MonthView
            rows={rows}
            tz={tz}
            anchor={anchor}
            today={today}
            onSelect={setSelectedId}
            onPickDay={(d) => {
              setAnchor(d);
              setView("dia");
            }}
          />
        ) : (
          <ListView rows={rows} tz={tz} onSelect={setSelectedId} />
        )}
      </div>

      {selected && config && (
        <MeetingDetail
          supabase={supabase}
          booking={selected}
          config={config}
          onClose={() => setSelectedId(null)}
          onStatusChange={(s) => changeStatus(selected.id, s)}
          onChanged={(text) => {
            setToast({ kind: "ok", text });
            setReloadKey((k) => k + 1);
          }}
          onError={(text) => setToast({ kind: "error", text })}
        />
      )}

      {toast && (
        <div
          role={toast.kind === "error" ? "alert" : "status"}
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            toast.kind === "error" ? "border-red-400/30 bg-[#1a0d10] text-red-200" : "border-[#2563FF]/30 bg-[#0d1424] text-[#60A5FA]"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
