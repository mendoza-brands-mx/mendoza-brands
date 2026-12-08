"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { BUDGET_RANGES, KNOWN_SOURCES, LEAD_STATUSES, SERVICE_TYPES, labelFor } from "@/lib/leads-api";
import type { LeadStatus } from "@/lib/leads-api";
import { formatDateTime, toCsv } from "./csv";
import { LeadDetail } from "./LeadDetail";
import { StatsPanel } from "./StatsPanel";
import {
  EMPTY_FILTERS,
  LEAD_COLUMNS,
  PAGE_SIZE,
  STATUS_COLORS,
  buttonClass,
  formatPhone,
  inputClass,
  sanitizeSearch,
} from "./types";
import type { Lead, LeadFilters, LeadStats } from "./types";

type Props = { supabase: SupabaseClient; email: string; onSignOut: () => void };
type Toast = { kind: "ok" | "error"; text: string } | null;

const EXPORT_BATCH = 1000;
const EXPORT_MAX = 20000;

function sourceLabel(v: string): string {
  return labelFor(KNOWN_SOURCES, v);
}

export function Dashboard({ supabase, email, onSignOut }: Props) {
  const [filters, setFilters] = useState<LeadFilters>(EMPTY_FILTERS);
  const [searchDraft, setSearchDraft] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Lead[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stats, setStats] = useState<LeadStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [showStats, setShowStats] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestSeq = useRef(0);

  // Búsqueda con retardo (debounce) para no consultar en cada tecla.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((f) => (f.q === searchDraft ? f : { ...f, q: searchDraft }));
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [searchDraft]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  /**
   * Consulta de `leads` con los filtros activos y el orden elegido
   * (la misma para la tabla y la exportación CSV).
   */
  const filteredQuery = useCallback(
    (withCount: boolean) => {
      let q = supabase.from("leads").select(LEAD_COLUMNS, withCount ? { count: "exact" } : undefined);
      if (filters.status) q = q.eq("status", filters.status);
      if (filters.source) q = q.eq("source", filters.source);
      if (filters.service) q = q.eq("service_type", filters.service);
      if (filters.from) q = q.gte("created_at", new Date(`${filters.from}T00:00:00`).toISOString());
      if (filters.to) q = q.lte("created_at", new Date(`${filters.to}T23:59:59.999`).toISOString());
      const s = sanitizeSearch(filters.q);
      if (s) {
        const parts = ["full_name", "company", "email", "city"].map((c) => `${c}.ilike.%${s}%`);
        const digits = s.replace(/\D/g, "");
        if (digits.length >= 3) parts.push(`phone.ilike.%${digits}%`);
        q = q.or(parts.join(","));
      }
      return q.order("created_at", { ascending: filters.sort === "asc" });
    },
    [supabase, filters],
  );

  const loadStats = useCallback(async () => {
    const { data, error } = await supabase.rpc("lead_stats");
    if (error) {
      setStatsError("No se pudieron cargar las estadísticas.");
      return;
    }
    setStatsError(null);
    setStats(data as LeadStats);
  }, [supabase]);

  useEffect(() => {
    void loadStats();
  }, [loadStats, reloadKey]);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setLoadError(null);
    const from = page * PAGE_SIZE;
    const query = filteredQuery(true)
      .range(from, from + PAGE_SIZE - 1);
    query.then(({ data, error, count: total }) => {
      if (seq !== requestSeq.current) return; // respuesta vieja
      setLoading(false);
      if (error) {
        setLoadError("No se pudieron cargar los prospectos. Revisa tu conexión o tus permisos.");
        return;
      }
      setRows((data ?? []) as unknown as Lead[]);
      setCount(total ?? 0);
    });
  }, [filteredQuery, page, reloadKey]);

  const setFilter = <K extends keyof LeadFilters>(key: K, value: LeadFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(0);
  };

  const clearFilters = () => {
    setSearchDraft("");
    setFilters(EMPTY_FILTERS);
    setPage(0);
  };

  const hasFilters =
    !!(filters.q || filters.status || filters.source || filters.service || filters.from || filters.to);

  const sourceOptions = useMemo(() => {
    const set = new Map<string, string>(KNOWN_SOURCES.map((s) => [s.value, s.label]));
    for (const s of stats?.by_source ?? []) if (!set.has(s.source)) set.set(s.source, s.source);
    return Array.from(set, ([value, label]) => ({ value, label }));
  }, [stats]);

  /** Cambio de estado con actualización optimista y rollback si falla. */
  const changeStatus = useCallback(
    async (id: string, status: LeadStatus) => {
      const prev = rows.find((r) => r.id === id)?.status;
      if (!prev || prev === status) return;
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
      const { data, error } = await supabase.from("leads").update({ status }).eq("id", id).select("id,status");
      if (error || !data || data.length !== 1) {
        setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status: prev } : r)));
        setToast({ kind: "error", text: "No se pudo cambiar el estado. Se restauró el valor anterior." });
        return;
      }
      setToast({ kind: "ok", text: `Estado actualizado: ${labelFor(LEAD_STATUSES, status)}.` });
      void loadStats();
    },
    [rows, supabase, loadStats],
  );

  async function exportCsv() {
    setExporting(true);
    try {
      const all: Lead[] = [];
      for (let from = 0; from < EXPORT_MAX; from += EXPORT_BATCH) {
        const { data, error } = await filteredQuery(false)
          .range(from, from + EXPORT_BATCH - 1);
        if (error) throw error;
        const batch = (data ?? []) as unknown as Lead[];
        all.push(...batch);
        if (batch.length < EXPORT_BATCH) break;
      }
      const headers = [
        "Fecha",
        "Nombre",
        "Empresa",
        "Correo",
        "Teléfono",
        "Ciudad",
        "Servicio",
        "Presupuesto",
        "Estado",
        "Fuente",
        "Mensaje",
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_term",
        "utm_content",
        "gclid",
        "fbclid",
        "Referrer",
        "Página de llegada",
        "Consentimiento",
        "Fecha consentimiento",
        "ID",
      ];
      const data = all.map((l) => [
        formatDateTime(l.created_at),
        l.full_name,
        l.company,
        l.email,
        l.phone,
        l.city,
        labelFor(SERVICE_TYPES, l.service_type),
        labelFor(BUDGET_RANGES, l.budget),
        labelFor(LEAD_STATUSES, l.status),
        sourceLabel(l.source),
        l.message ?? "",
        l.utm_source,
        l.utm_medium,
        l.utm_campaign,
        l.utm_term,
        l.utm_content,
        l.gclid,
        l.fbclid,
        l.referrer,
        l.landing_page,
        l.consent ? "Sí" : "No",
        formatDateTime(l.consent_at),
        l.id,
      ]);
      const blob = new Blob([toCsv(headers, data)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `prospectos-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast({
        kind: "ok",
        text: `Exportados ${all.length} prospectos${all.length >= EXPORT_MAX ? ` (límite de ${EXPORT_MAX})` : ""}.`,
      });
    } catch {
      setToast({ kind: "error", text: "No se pudo exportar el CSV." });
    } finally {
      setExporting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Panel CRM</h1>
          <p className="text-sm text-[#9CA3AF]">Prospectos del formulario de contacto</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-sm text-[#9CA3AF] sm:inline">{email}</span>
          <button
            type="button"
            onClick={() => setShowStats((v) => !v)}
            aria-pressed={showStats}
            className={`${buttonClass} border border-white/10 hover:bg-white/5`}
          >
            <BarChart3 className="h-4 w-4" aria-hidden /> Estadísticas
          </button>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className={`${buttonClass} border border-white/10 hover:bg-white/5`}
            aria-label="Recargar datos"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
          </button>
          <button type="button" onClick={onSignOut} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
            <LogOut className="h-4 w-4" aria-hidden /> Salir
          </button>
        </div>
      </header>

      {showStats && (
        <section aria-label="Estadísticas" className="mt-6">
          {statsError ? (
            <p className="rounded-xl border border-red-400/30 bg-red-400/5 p-4 text-sm text-red-200" role="alert">
              {statsError}
            </p>
          ) : (
            <StatsPanel stats={stats} />
          )}
        </section>
      )}

      {/* Filtros */}
      <section aria-label="Filtros" className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2">
            <label htmlFor="f-q" className="mb-1 block text-xs text-[#9CA3AF]">
              Buscar
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" aria-hidden />
              <input
                id="f-q"
                type="search"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder="Nombre, empresa, correo, teléfono, ciudad"
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>
          <FilterSelect id="f-status" label="Estado" value={filters.status} onChange={(v) => setFilter("status", v)} options={LEAD_STATUSES} />
          <FilterSelect id="f-source" label="Fuente" value={filters.source} onChange={(v) => setFilter("source", v)} options={sourceOptions} />
          <FilterSelect id="f-service" label="Servicio" value={filters.service} onChange={(v) => setFilter("service", v)} options={SERVICE_TYPES} />
          <div>
            <label htmlFor="f-sort" className="mb-1 block text-xs text-[#9CA3AF]">
              Orden
            </label>
            <select
              id="f-sort"
              value={filters.sort}
              onChange={(e) => setFilter("sort", e.target.value as LeadFilters["sort"])}
              className={inputClass}
            >
              <option value="desc">Más recientes primero</option>
              <option value="asc">Más antiguos primero</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-from" className="mb-1 block text-xs text-[#9CA3AF]">
              Desde
            </label>
            <input id="f-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter("from", e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
          </div>
          <div>
            <label htmlFor="f-to" className="mb-1 block text-xs text-[#9CA3AF]">
              Hasta
            </label>
            <input id="f-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter("to", e.target.value)} className={`${inputClass} [color-scheme:dark]`} />
          </div>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4 lg:justify-end">
            {hasFilters && (
              <button type="button" onClick={clearFilters} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                <X className="h-4 w-4" aria-hidden /> Limpiar filtros
              </button>
            )}
            <button
              type="button"
              onClick={exportCsv}
              disabled={exporting || count === 0}
              className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
              Exportar CSV{hasFilters ? " (filtrado)" : ""}
            </button>
          </div>
        </div>
      </section>

      {/* Tabla */}
      <section aria-label="Prospectos" className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-sm text-[#9CA3AF]">
          <span aria-live="polite">
            {loading ? "Cargando…" : `${count} prospecto${count === 1 ? "" : "s"}`}
          </span>
          <span>
            Página {page + 1} de {totalPages}
          </span>
        </div>

        {loadError ? (
          <p className="p-6 text-sm text-red-200" role="alert">
            {loadError}
          </p>
        ) : !loading && rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-[#9CA3AF]">
            {hasFilters ? "Ningún prospecto coincide con los filtros." : "Todavía no hay prospectos."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <caption className="sr-only">Lista de prospectos</caption>
              <thead className="text-xs uppercase tracking-wide text-[#9CA3AF]">
                <tr className="border-b border-white/10">
                  <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
                  <th scope="col" className="px-4 py-3 font-medium">Prospecto</th>
                  <th scope="col" className="px-4 py-3 font-medium">Contacto</th>
                  <th scope="col" className="px-4 py-3 font-medium">Ciudad</th>
                  <th scope="col" className="px-4 py-3 font-medium">Servicio</th>
                  <th scope="col" className="px-4 py-3 font-medium">Fuente</th>
                  <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className={loading ? "opacity-60" : undefined}>
                {rows.map((l) => (
                  <tr key={l.id} className={`border-b border-white/5 transition hover:bg-white/[0.03] ${selectedId === l.id ? "bg-[#2563FF]/10" : ""}`}>
                    <td className="whitespace-nowrap px-4 py-3 text-[#9CA3AF]">{formatDateTime(l.created_at)}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedId(l.id)}
                        className="rounded text-left font-medium text-white outline-none hover:text-[#60A5FA] focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
                      >
                        {l.full_name}
                      </button>
                      <div className="text-xs text-[#9CA3AF]">{l.company}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-white/90">{formatPhone(l.phone)}</div>
                      <div className="max-w-[220px] truncate text-xs text-[#9CA3AF]">{l.email}</div>
                    </td>
                    <td className="px-4 py-3 text-white/90">{l.city}</td>
                    <td className="px-4 py-3 text-white/90">{labelFor(SERVICE_TYPES, l.service_type)}</td>
                    <td className="px-4 py-3 text-white/90">{sourceLabel(l.source)}</td>
                    <td className="px-4 py-3">
                      <StatusSelect id={`st-${l.id}`} value={l.status} onChange={(s) => changeStatus(l.id, s)} label={`Estado de ${l.full_name}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <nav className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3" aria-label="Paginación">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0 || loading}
            className={`${buttonClass} border border-white/10 hover:bg-white/5`}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden /> Anterior
          </button>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1 || loading}
            className={`${buttonClass} border border-white/10 hover:bg-white/5`}
          >
            Siguiente <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </nav>
      </section>

      {selected && (
        <LeadDetail
          supabase={supabase}
          lead={selected}
          onClose={() => setSelectedId(null)}
          onStatusChange={(s) => changeStatus(selected.id, s)}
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

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs text-[#9CA3AF]">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        <option value="">Todos</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function StatusSelect({
  id,
  value,
  onChange,
  label,
}: {
  id: string;
  value: LeadStatus;
  onChange: (s: LeadStatus) => void;
  label: string;
}) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as LeadStatus)}
        className={`rounded-full border px-3 py-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${STATUS_COLORS[value] ?? ""}`}
      >
        {LEAD_STATUSES.map((s) => (
          <option key={s.value} value={s.value} className="bg-[#080A0F] text-white">
            {s.label}
          </option>
        ))}
      </select>
    </>
  );
}
