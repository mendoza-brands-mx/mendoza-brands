import type { LeadStatus } from "@/lib/leads-api";

export type Lead = {
  id: string;
  created_at: string;
  updated_at: string;
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string | null;
  message: string | null;
  status: LeadStatus;
  source: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;
  gclid: string | null;
  fbclid: string | null;
  referrer: string | null;
  landing_page: string | null;
  consent: boolean;
  consent_at: string | null;
  notifications: Record<string, unknown> | null;
};

export type LeadNote = {
  id: string;
  lead_id: string;
  body: string;
  author_id: string | null;
  author_email: string | null;
  created_at: string;
};

export type LeadStats = {
  total: number;
  this_week: number;
  last_7_days: number;
  by_status: { status: string; count: number }[];
  by_source: { source: string; count: number }[];
  by_week: { week: string; count: number }[];
};

export type LeadFilters = {
  q: string;
  status: string;
  source: string;
  service: string;
  from: string; // yyyy-mm-dd
  to: string; // yyyy-mm-dd
  sort: "desc" | "asc";
};

export const EMPTY_FILTERS: LeadFilters = {
  q: "",
  status: "",
  source: "",
  service: "",
  from: "",
  to: "",
  sort: "desc",
};

export const PAGE_SIZE = 50;

/** Columnas que trae la tabla (sin ip_hash ni user_agent). */
export const LEAD_COLUMNS: string =
  "id,created_at,updated_at,full_name,company,email,phone,city,service_type,budget,message,status,source,utm_source,utm_medium,utm_campaign,utm_term,utm_content,gclid,fbclid,referrer,landing_page,consent,consent_at,notifications";

export const inputClass =
  "w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-[#9CA3AF]/60 outline-none transition focus-visible:border-[#60A5FA] focus-visible:ring-2 focus-visible:ring-[#2563FF]/50";

export const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080A0F] disabled:cursor-not-allowed disabled:opacity-50";

export const STATUS_COLORS: Record<string, string> = {
  nuevo: "bg-[#2563FF]/15 text-[#60A5FA] border-[#2563FF]/30",
  contactado: "bg-amber-400/10 text-amber-300 border-amber-400/30",
  reunion_agendada: "bg-violet-400/10 text-violet-300 border-violet-400/30",
  cotizacion_enviada: "bg-cyan-400/10 text-cyan-300 border-cyan-400/30",
  cliente_contratado: "bg-emerald-400/10 text-emerald-300 border-emerald-400/30",
  no_interesado: "bg-white/5 text-[#9CA3AF] border-white/10",
};

/** Teléfono para wa.me: si son 10 dígitos se asume México (52). */
export function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 10 ? `52${d}` : d;
}

export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  if (d.length === 10) return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (d.length === 12 && d.startsWith("52")) return `+52 ${d.slice(2, 4)} ${d.slice(4, 8)} ${d.slice(8)}`;
  return d;
}

/** Quita caracteres con significado en la sintaxis `or=(...)` de PostgREST. */
export function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}
