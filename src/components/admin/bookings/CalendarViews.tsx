"use client";

import { BOOKING_STATUSES } from "@/lib/booking-api";
import { labelFor } from "@/lib/leads-api";
import { addDays, dateInTz, minutesInTz, weekdayOf } from "../../../../supabase/functions/_shared/booking-core";
import { BOOKING_STATUS_COLORS, WEEKDAYS_SHORT, fmtTime } from "./data";
import type { Booking } from "./data";

export type View = "dia" | "semana" | "mes" | "lista";

/** Lunes de la semana de `date`. */
export function weekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export function monthGrid(anchor: string): { from: string; to: string; month: string } {
  const first = `${anchor.slice(0, 7)}-01`;
  const nextMonth = addDays(first, 32).slice(0, 7) + "-01";
  const last = addDays(nextMonth, -1);
  return { from: weekStart(first), to: addDays(weekStart(last), 6), month: anchor.slice(0, 7) };
}

export function rangeFor(view: View, anchor: string): { from: string; to: string } {
  if (view === "dia") return { from: anchor, to: anchor };
  if (view === "semana") {
    const s = weekStart(anchor);
    return { from: s, to: addDays(s, 6) };
  }
  if (view === "mes") {
    const g = monthGrid(anchor);
    return { from: g.from, to: g.to };
  }
  return { from: anchor, to: addDays(anchor, 30) };
}

function groupByDay(rows: Booking[], tz: string): Map<string, Booking[]> {
  const m = new Map<string, Booking[]>();
  for (const b of rows) {
    const k = dateInTz(Date.parse(b.start_at), tz);
    const list = m.get(k) ?? [];
    list.push(b);
    m.set(k, list);
  }
  return m;
}

function Chip({ b, tz, onSelect, compact }: { b: Booking; tz: string; onSelect: (id: string) => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(b.id)}
      className={`block w-full truncate rounded-md border px-2 py-1 text-left text-xs outline-none transition hover:brightness-125 focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${BOOKING_STATUS_COLORS[b.status] ?? ""}`}
      title={`${fmtTime(b.start_at, tz)} · ${b.lead?.full_name ?? ""} · ${labelFor(BOOKING_STATUSES, b.status)}`}
    >
      <span className="font-semibold tabular-nums">{fmtTime(b.start_at, tz)}</span>{" "}
      {compact ? (b.lead?.full_name.split(" ")[0] ?? "") : (b.lead?.full_name ?? "Prospecto")}
      {!compact && b.lead?.company && <span className="block truncate text-[11px] opacity-80">{b.lead.company}</span>}
    </button>
  );
}

function dayLabel(date: string): string {
  return `${WEEKDAYS_SHORT[weekdayOf(date)]} ${Number(date.slice(8, 10))}`;
}

export function DayView({ rows, tz, date, onSelect }: { rows: Booking[]; tz: string; date: string; onSelect: (id: string) => void }) {
  const list = (groupByDay(rows, tz).get(date) ?? []).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const hoursWith = list.map((b) => Math.floor(minutesInTz(Date.parse(b.start_at), tz) / 60));
  const first = Math.min(8, ...hoursWith);
  const last = Math.max(18, ...hoursWith);
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return (
    <ol className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/[0.02]" aria-label={`Reuniones del ${date}`}>
      {hours.map((h) => {
        const inHour = list.filter((b) => Math.floor(minutesInTz(Date.parse(b.start_at), tz) / 60) === h);
        return (
          <li key={h} className="flex min-h-12 gap-3 px-3 py-2">
            <span className="w-12 shrink-0 pt-1 text-xs tabular-nums text-[#9CA3AF]">{String(h).padStart(2, "0")}:00</span>
            <div className="grid flex-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {inHour.map((b) => (
                <Chip key={b.id} b={b} tz={tz} onSelect={onSelect} />
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function WeekView({ rows, tz, anchor, today, onSelect }: { rows: Booking[]; tz: string; anchor: string; today: string; onSelect: (id: string) => void }) {
  const start = weekStart(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const byDay = groupByDay(rows, tz);
  return (
    <div className="grid gap-2 md:grid-cols-7">
      {days.map((d) => {
        const list = (byDay.get(d) ?? []).sort((a, b) => a.start_at.localeCompare(b.start_at));
        return (
          <section
            key={d}
            aria-label={`${dayLabel(d)}: ${list.length} reuniones`}
            className={`min-h-32 rounded-xl border p-2 ${d === today ? "border-[#2563FF]/60 bg-[#2563FF]/5" : "border-white/10 bg-white/[0.02]"}`}
          >
            <h3 className={`mb-2 text-xs font-semibold ${d === today ? "text-[#60A5FA]" : "text-[#9CA3AF]"}`}>{dayLabel(d)}</h3>
            <div className="space-y-1">
              {list.length === 0 ? <p className="text-[11px] text-white/30">—</p> : list.map((b) => <Chip key={b.id} b={b} tz={tz} onSelect={onSelect} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function MonthView({
  rows,
  tz,
  anchor,
  today,
  onSelect,
  onPickDay,
}: {
  rows: Booking[];
  tz: string;
  anchor: string;
  today: string;
  onSelect: (id: string) => void;
  onPickDay: (date: string) => void;
}) {
  const g = monthGrid(anchor);
  const days: string[] = [];
  for (let d = g.from; d <= g.to; d = addDays(d, 1)) days.push(d);
  const byDay = groupByDay(rows, tz);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px] grid-cols-7 gap-1" role="grid" aria-label={`Mes ${g.month}`}>
        {[1, 2, 3, 4, 5, 6, 0].map((w) => (
          <div key={w} role="columnheader" className="px-1 pb-1 text-center text-xs font-medium text-[#9CA3AF]">
            {WEEKDAYS_SHORT[w]}
          </div>
        ))}
        {days.map((d) => {
          const list = (byDay.get(d) ?? []).sort((a, b) => a.start_at.localeCompare(b.start_at));
          const inMonth = d.startsWith(g.month);
          return (
            <div
              key={d}
              role="gridcell"
              className={`min-h-24 rounded-lg border p-1 ${d === today ? "border-[#2563FF]/60" : "border-white/10"} ${inMonth ? "bg-white/[0.02]" : "bg-transparent opacity-50"}`}
            >
              <button
                type="button"
                onClick={() => onPickDay(d)}
                className="mb-1 rounded px-1 text-xs font-semibold text-[#9CA3AF] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
                aria-label={`Ver día ${d} (${list.length} reuniones)`}
              >
                {Number(d.slice(8, 10))}
              </button>
              <div className="space-y-0.5">
                {list.slice(0, 3).map((b) => (
                  <Chip key={b.id} b={b} tz={tz} onSelect={onSelect} compact />
                ))}
                {list.length > 3 && (
                  <button type="button" onClick={() => onPickDay(d)} className="w-full text-left text-[11px] text-[#60A5FA] hover:underline">
                    +{list.length - 3} más
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ListView({ rows, tz, onSelect }: { rows: Booking[]; tz: string; onSelect: (id: string) => void }) {
  if (rows.length === 0) return <p className="rounded-2xl border border-white/10 p-8 text-center text-sm text-[#9CA3AF]">No hay reuniones en este rango.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
      <table className="w-full min-w-[760px] text-left text-sm">
        <caption className="sr-only">Lista de reuniones</caption>
        <thead className="text-xs uppercase tracking-wide text-[#9CA3AF]">
          <tr className="border-b border-white/10">
            <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
            <th scope="col" className="px-4 py-3 font-medium">Prospecto</th>
            <th scope="col" className="px-4 py-3 font-medium">Fuente</th>
            <th scope="col" className="px-4 py-3 font-medium">Google</th>
            <th scope="col" className="px-4 py-3 font-medium">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id} className="border-b border-white/5 hover:bg-white/[0.03]">
              <td className="whitespace-nowrap px-4 py-3 text-[#9CA3AF]">
                {new Intl.DateTimeFormat("es-MX", { timeZone: tz, weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(b.start_at))}
              </td>
              <td className="px-4 py-3">
                <button type="button" onClick={() => onSelect(b.id)} className="rounded text-left font-medium text-white outline-none hover:text-[#60A5FA] focus-visible:ring-2 focus-visible:ring-[#60A5FA]">
                  {b.lead?.full_name ?? "Prospecto"}
                </button>
                <div className="text-xs text-[#9CA3AF]">{b.lead?.company}</div>
              </td>
              <td className="px-4 py-3 text-white/90">
                {b.source}
                {b.utm_campaign && <div className="text-xs text-[#9CA3AF]">{b.utm_campaign}</div>}
              </td>
              <td className="px-4 py-3 text-xs text-[#9CA3AF]">{b.google_sync_status}</td>
              <td className="px-4 py-3">
                <span className={`rounded-full border px-2 py-0.5 text-xs ${BOOKING_STATUS_COLORS[b.status] ?? ""}`}>{labelFor(BOOKING_STATUSES, b.status)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
