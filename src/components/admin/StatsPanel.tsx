"use client";

import { CalendarDays, TrendingUp, Trophy, Users } from "lucide-react";
import { KNOWN_SOURCES, LEAD_STATUSES, labelFor } from "@/lib/leads-api";
import type { LeadStats } from "./types";

export function StatsPanel({ stats }: { stats: LeadStats | null }) {
  if (!stats) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]" />
        ))}
      </div>
    );
  }

  const won = stats.by_status.find((s) => s.status === "cliente_contratado")?.count ?? 0;
  const conversion = stats.total > 0 ? Math.round((won / stats.total) * 1000) / 10 : 0;
  const statusRows = LEAD_STATUSES.map((s) => ({
    label: s.label,
    count: stats.by_status.find((b) => b.status === s.value)?.count ?? 0,
  }));
  const sourceRows = stats.by_source.map((s) => ({ label: labelFor(KNOWN_SOURCES, s.source), count: s.count }));
  const maxWeek = Math.max(1, ...stats.by_week.map((w) => w.count));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={<Users className="h-4 w-4" aria-hidden />} label="Total de prospectos" value={stats.total} />
        <Kpi icon={<CalendarDays className="h-4 w-4" aria-hidden />} label="Nuevos esta semana" value={stats.this_week} />
        <Kpi icon={<TrendingUp className="h-4 w-4" aria-hidden />} label="Últimos 7 días" value={stats.last_7_days} />
        <Kpi icon={<Trophy className="h-4 w-4" aria-hidden />} label="Clientes contratados" value={won} hint={`${conversion}% de conversión`} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card title="Por estado">
          <Bars rows={statusRows} />
        </Card>
        <Card title="Por fuente">
          {sourceRows.length ? <Bars rows={sourceRows} /> : <Empty />}
        </Card>
        <Card title="Por semana (últimas 12)">
          <div className="flex h-40 items-end gap-1.5" role="img" aria-label={`Prospectos por semana: ${stats.by_week.map((w) => `${w.week}: ${w.count}`).join(", ")}`}>
            {stats.by_week.map((w) => (
              <div key={w.week} className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] text-[#9CA3AF] opacity-0 transition group-hover:opacity-100">{w.count}</span>
                <div
                  className="w-full rounded-t bg-gradient-to-t from-[#2563FF] to-[#60A5FA]"
                  style={{ height: `${Math.max(w.count > 0 ? 4 : 1, (w.count / maxWeek) * 100)}%`, opacity: w.count > 0 ? 1 : 0.25 }}
                  title={`Semana del ${w.week}: ${w.count}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-[#9CA3AF]" aria-hidden>
            <span>{stats.by_week[0]?.week.slice(5)}</span>
            <span>{stats.by_week[stats.by_week.length - 1]?.week.slice(5)}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2563FF]/15 text-[#60A5FA]">{icon}</span>
        {label}
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value.toLocaleString("es-MX")}</p>
      {hint && <p className="text-xs text-[#9CA3AF]">{hint}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h2 className="mb-3 text-sm font-semibold text-white">{title}</h2>
      {children}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between text-xs">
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

function Empty() {
  return <p className="text-sm text-[#9CA3AF]">Sin datos todavía.</p>;
}
