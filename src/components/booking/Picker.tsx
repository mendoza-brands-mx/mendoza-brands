"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, Globe2, Loader2, RefreshCw } from "lucide-react";
import { getAvailability, type DaySlots, type PublicSettings } from "@/lib/booking-api";
import { WEEKDAYS, addDaysYmd, allTimeZones, fmtTime, fmtYmd, monthCells, monthLabel, monthRange, todayIn, tzLabel } from "./time";

/* ---------------- Disponibilidad ---------------- */

export function useAvailability(tz: string) {
  const [view, setView] = useState<{ y: number; m: number } | null>(null);
  const [days, setDays] = useState<Record<string, string[]>>({});
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const req = useRef(0);

  // Mes inicial = mes actual en la zona del visitante
  useEffect(() => {
    const [y, m] = todayIn(tz).split("-").map(Number);
    setView({ y, m: m - 1 });
  }, [tz]);

  const load = useCallback(async () => {
    if (!view) return;
    const id = ++req.current;
    setLoading(true);
    setError("");
    const { from, to } = monthRange(view.y, view.m);
    const res = await getAvailability({ from, to, tz });
    if (id !== req.current) return; // respuesta vieja
    if (res.ok) {
      setSettings(res.settings);
      const map: Record<string, string[]> = {};
      res.days.forEach((d: DaySlots) => (map[d.date] = d.slots));
      setDays(map);
    } else {
      setError(res.error);
      setDays({});
    }
    setLoading(false);
  }, [view, tz]);

  useEffect(() => {
    load();
  }, [load]);

  return { view, setView, days, settings, loading, error, reload: load };
}

/* ---------------- Calendario ---------------- */

export function Calendar({
  tz,
  view,
  setView,
  days,
  settings,
  loading,
  selected,
  onSelect,
}: {
  tz: string;
  view: { y: number; m: number } | null;
  setView: (v: { y: number; m: number }) => void;
  days: Record<string, string[]>;
  settings: PublicSettings | null;
  loading: boolean;
  selected: string | null;
  onSelect: (day: string) => void;
}) {
  const [dir, setDir] = useState<1 | -1>(1);
  const today = todayIn(tz);
  const maxDay = addDaysYmd(today, settings?.max_days_ahead ?? 60);
  const grid = useRef<HTMLDivElement>(null);

  const cells = useMemo(() => (view ? monthCells(view.y, view.m) : []), [view]);
  if (!view) return <div className="h-[340px]" />;

  const [ty, tm] = today.split("-").map(Number);
  const [my, mm] = maxDay.split("-").map(Number);
  const canPrev = view.y > ty || (view.y === ty && view.m > tm - 1);
  const canNext = view.y < my || (view.y === my && view.m < mm - 1);

  const go = (delta: 1 | -1) => {
    setDir(delta);
    const d = new Date(Date.UTC(view.y, view.m + delta, 1));
    setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  };

  // Navegación con flechas dentro de la cuadrícula
  const onKey = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(e.key in keys)) return;
    const cur = (document.activeElement as HTMLElement)?.dataset.day;
    if (!cur) return;
    e.preventDefault();
    const next = addDaysYmd(cur, keys[e.key]);
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="font-display text-xl font-bold tracking-tight" aria-live="polite">
          {monthLabel(view.y, view.m)}
        </p>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => go(-1)} disabled={!canPrev} aria-label="Mes anterior" className="grid size-10 place-items-center rounded-xl border border-white/10 transition hover:border-glow/60 hover:bg-white/5 disabled:pointer-events-none disabled:opacity-30">
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" onClick={() => go(1)} disabled={!canNext} aria-label="Mes siguiente" className="grid size-10 place-items-center rounded-xl border border-white/10 transition hover:border-glow/60 hover:bg-white/5 disabled:pointer-events-none disabled:opacity-30">
            <ChevronRight className="size-5" />
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-7 gap-1 text-center font-mono text-[11px] uppercase tracking-wider text-white/40" aria-hidden>
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1">{d}</span>
        ))}
      </div>

      <div className="relative">
        <div
          ref={grid}
          key={`${view.y}-${view.m}`}
          role="grid"
          aria-label={`Días disponibles de ${monthLabel(view.y, view.m)}`}
          onKeyDown={onKey}
          className="mt-1 grid grid-cols-7 gap-1"
          style={{ animation: `${dir > 0 ? "calNext" : "calPrev"} .45s cubic-bezier(.16,1,.3,1)` }}
        >
          {cells.map((day, i) => {
            if (!day) return <span key={`e${i}`} />;
            const available = (days[day]?.length ?? 0) > 0;
            const past = day < today;
            const isToday = day === today;
            const isSel = day === selected;
            const d = Number(day.slice(8));
            return (
              <button
                key={day}
                type="button"
                data-day={day}
                disabled={!available || loading}
                onClick={() => onSelect(day)}
                aria-pressed={isSel}
                aria-label={`${fmtYmd(day)}${available ? `, ${days[day].length} horarios disponibles` : ", sin disponibilidad"}`}
                className={`relative grid aspect-square place-items-center rounded-xl text-[15px] transition-all duration-300 ${
                  isSel
                    ? "bg-electric font-bold text-white shadow-[0_0_28px_-4px_var(--c-electric)]"
                    : available
                      ? "bg-electric/[.12] font-semibold text-white ring-1 ring-electric/30 hover:-translate-y-0.5 hover:bg-electric/25 hover:ring-glow"
                      : past
                        ? "text-white/15"
                        : "text-white/30"
                } disabled:cursor-not-allowed`}
              >
                {d}
                {isToday && <span className={`absolute bottom-1.5 size-1 rounded-full ${isSel ? "bg-white" : "bg-glow"}`} aria-hidden />}
              </button>
            );
          })}
        </div>
        {loading && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-ink/40 backdrop-blur-[1px]">
            <Loader2 className="size-6 animate-spin text-glow" aria-label="Cargando disponibilidad" />
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/45">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-electric/30 ring-1 ring-electric/50" /> Disponible</span>
        <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-glow" /> Hoy</span>
      </div>
      <style>{`@keyframes calNext{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}@keyframes calPrev{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion: reduce){@keyframes calNext{from{opacity:1}to{opacity:1}}@keyframes calPrev{from{opacity:1}to{opacity:1}}}`}</style>
    </div>
  );
}

/* ---------------- Zona horaria ---------------- */

export function TimezoneSelect({ tz, onChange }: { tz: string; onChange: (tz: string) => void }) {
  const zones = useMemo(() => {
    const all = allTimeZones();
    return all.includes(tz) ? all : [tz, ...all];
  }, [tz]);
  return (
    <label className="flex items-center gap-2 text-xs text-white/55">
      <Globe2 className="size-4 shrink-0 text-glow" aria-hidden />
      <span className="sr-only">Zona horaria</span>
      <select
        value={tz}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 max-w-full flex-1 cursor-pointer truncate rounded-lg border border-white/10 bg-white/[.04] px-2 py-1.5 text-xs text-white/80 focus:border-glow focus:outline-none [&>option]:bg-ink"
      >
        {zones.map((z) => (
          <option key={z} value={z}>{tzLabel(z)}</option>
        ))}
      </select>
    </label>
  );
}

/* ---------------- Horarios ---------------- */

export function SlotList({
  tz,
  day,
  slots,
  selected,
  onSelect,
  loading,
  error,
  onRetry,
}: {
  tz: string;
  day: string | null;
  slots: string[];
  selected: string | null;
  onSelect: (iso: string) => void;
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <div role="alert" className="grid h-full min-h-[200px] place-items-center text-center">
        <div>
          <p className="text-sm text-red-200">{error}</p>
          <button type="button" onClick={onRetry} className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm hover:bg-white/5">
            <RefreshCw className="size-4" /> Reintentar
          </button>
        </div>
      </div>
    );
  }
  if (!day) {
    return (
      <div className="grid h-full min-h-[200px] place-items-center text-center text-sm text-white/45">
        {loading ? <Loader2 className="size-6 animate-spin text-glow" /> : "Elige un día disponible en el calendario."}
      </div>
    );
  }
  return (
    <div>
      <p className="font-semibold">{fmtYmd(day)}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/45">
        <Clock className="size-3.5" aria-hidden /> {slots.length} horarios disponibles
      </p>
      <ul className="mt-4 grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto pr-1 [scrollbar-width:thin] lg:grid-cols-1" key={day}>
        {slots.map((iso, i) => {
          const on = iso === selected;
          return (
            <li key={iso} style={{ animation: `slotIn .5s ${i * 35}ms both cubic-bezier(.16,1,.3,1)` }}>
              <button
                type="button"
                onClick={() => onSelect(iso)}
                aria-pressed={on}
                className={`group flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-3 text-[15px] font-semibold tabular-nums transition-all duration-300 ${
                  on
                    ? "border-glow bg-electric text-white shadow-[0_0_30px_-6px_var(--c-electric)]"
                    : "border-white/12 bg-white/[.03] hover:border-glow/70 hover:bg-electric/10"
                }`}
              >
                {fmtTime(iso, tz)}
              </button>
            </li>
          );
        })}
      </ul>
      <style>{`@keyframes slotIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion: reduce){@keyframes slotIn{from{opacity:1}to{opacity:1}}}`}</style>
    </div>
  );
}
