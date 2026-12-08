"use client";

import { CalendarCheck, CalendarDays, Trophy, UserX } from "lucide-react";
import { BOOKING_STATUSES } from "@/lib/booking-api";
import { KNOWN_SOURCES, labelFor } from "@/lib/leads-api";
import type { BookingStats } from "./data";

export function BookingStatsPanel({ stats }: { stats: BookingStats | null }) {
  if (!stats) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]" />
        ))}
      </div>
    );
  }
  const hireRate = stats.completed > 0 ? Math.round((stats.hired / stats.completed) * 1000) / 10 : 0;
  const maxWeek = Math.max(1, ...stats.by_week.map((w) => w.count));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={<CalendarDays className="h-4 w-4" aria-hidden />} label="Próximas" value={String(stats.upcoming)} hint={`${stats.total} reservas en total`} />
        <Kpi
          icon={<CalendarCheck className="h-4 w-4" aria-hidden />}
          label="Tasa de asistencia"
          value={stats.attendance_rate === null ? "—" : `${stats.attendance_rate}%`}
          hint={`${stats.completed} asistieron`}
        />
        <Kpi icon={<UserX className="h-4 w-4" aria-hidden />} label="No asistieron" value={String(stats.no_show)} hint={`${stats.cancelled} canceladas`} />
        <Kpi icon={<Trophy className="h-4 w-4" aria-hidden />} label="Clientes contratados" value={String(stats.hired)} hint={`${hireRate}% de las asistidas`} />
      </div>
      <div className="grid gap-3 lg:grid-cols-4">
        <Card title="Reservas por semana (12)">
          <div className="flex h-32 items-end gap-1" role="img" aria-label={`Reservas por semana: ${stats.by_week.map((w) => `${w.week}: ${w.count}`).join(", ")}`}>
            {stats.by_week.map((w) => (
              <div
                key={w.week}
                className="flex-1 rounded-t bg-gradient-to-t from-[#2563FF] to-[#60A5FA]"
                style={{ height: `${Math.max(w.count > 0 ? 4 : 1, (w.count / maxWeek) * 100)}%`, opacity: w.count > 0 ? 1 : 0.25 }}
                title={`Semana del ${w.week}: ${w.count}`}
              />
            ))}
          </div>
        </Card>
        <Card title="Por estado">
          <Bars rows={stats.by_status.map((s) => ({ label: labelFor(BOOKING_STATUSES, s.status), count: s.count }))} />
        </Card>
        <Card title="Por fuente">
          <Bars rows={stats.by_source.map((s) => ({ label: labelFor(KNOWN_SOURCES, s.source), count: s.count }))} />
        </Card>
        <Card title="Por campaña (utm_campaign)">
          <Bars rows={stats.by_campaign.map((s) => ({ label: s.campaign, count: s.count }))} />
        </Card>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2563FF]/15 text-[#60A5FA]">{icon}</span>
        {label}
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-[#9CA3AF]">{hint}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h3 className="mb-3 text-sm font-semibold text-white">{title}</h3>
      {children}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; count: number }[] }) {
  if (rows.length === 0) return <p className="text-sm text-[#9CA3AF]">Sin datos todavía.</p>;
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between gap-2 text-xs">
            <span className="truncate text-white/90">{r.label}</span>
            <span className="tabular-nums text-[#9CA3AF]">{r.count}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5" aria-hidden>
            <div className="h-full rounded-full bg-gradient-to-r from-[#2563FF] to-[#60A5FA]" style={{ width: `${(r.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
