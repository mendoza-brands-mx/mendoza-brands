"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2, Mail, MessageCircle, Phone, Send, StickyNote, X } from "lucide-react";
import { BUDGET_RANGES, KNOWN_SOURCES, SERVICE_TYPES, labelFor } from "@/lib/leads-api";
import type { LeadStatus } from "@/lib/leads-api";
import { formatDateTime } from "./csv";
import { StatusSelect } from "./Dashboard";
import { buttonClass, formatPhone, inputClass, waNumber } from "./types";
import type { Lead, LeadNote } from "./types";

type Props = {
  supabase: SupabaseClient;
  lead: Lead;
  onClose: () => void;
  onStatusChange: (s: LeadStatus) => void;
};

const NOTE_MAX = 2000;

export function LeadDetail({ supabase, lead, onClose, onStatusChange }: Props) {
  const [notes, setNotes] = useState<LeadNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadNotes = useCallback(async () => {
    setNotesLoading(true);
    const { data, error } = await supabase
      .from("lead_notes")
      .select("id,lead_id,body,author_id,author_email,created_at")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: false });
    setNotesLoading(false);
    if (error) {
      setNotesError("No se pudieron cargar las notas.");
      return;
    }
    setNotesError(null);
    setNotes((data ?? []) as LeadNote[]);
  }, [supabase, lead.id]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  // Foco inicial, Escape para cerrar y foco atrapado dentro del panel.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [onClose]);

  async function addNote(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    const { data, error } = await supabase
      .from("lead_notes")
      .insert({ lead_id: lead.id, body })
      .select("id,lead_id,body,author_id,author_email,created_at")
      .single();
    setSaving(false);
    if (error || !data) {
      setNotesError("No se pudo guardar la nota.");
      return;
    }
    setNotesError(null);
    setDraft("");
    setNotes((n) => [data as LeadNote, ...n]);
  }

  const wa = waNumber(lead.phone);
  const greeting = encodeURIComponent(`Hola ${lead.full_name.split(" ")[0]}, te contacto por tu solicitud sobre marketing para tu negocio de pintura.`);
  const notif = lead.notifications ?? {};
  const notifEntries = (["telegram", "email", "whatsapp"] as const)
    .map((k) => [k, notif[k]] as const)
    .filter(([, v]) => typeof v === "string");

  const tracking: [string, string | null][] = [
    ["utm_source", lead.utm_source],
    ["utm_medium", lead.utm_medium],
    ["utm_campaign", lead.utm_campaign],
    ["utm_term", lead.utm_term],
    ["utm_content", lead.utm_content],
    ["gclid", lead.gclid],
    ["fbclid", lead.fbclid],
    ["Referrer", lead.referrer],
    ["Página de llegada", lead.landing_page],
  ];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-detail-title"
        className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-white/10 bg-[#0B0E15] shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-white/10 bg-[#0B0E15]/95 px-6 py-4 backdrop-blur">
          <div className="min-w-0">
            <h2 id="lead-detail-title" className="truncate text-lg font-semibold">
              {lead.full_name}
            </h2>
            <p className="truncate text-sm text-[#9CA3AF]">{lead.company}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className={`${buttonClass} border border-white/10 hover:bg-white/5`}
            aria-label="Cerrar detalle"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-6 px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusSelect id="detail-status" value={lead.status} onChange={onStatusChange} label="Estado del prospecto" />
            <a href={`mailto:${lead.email}`} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
              <Mail className="h-4 w-4" aria-hidden /> Correo
            </a>
            <a href={`tel:+${wa}`} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
              <Phone className="h-4 w-4" aria-hidden /> Llamar
            </a>
            <a
              href={`https://wa.me/${wa}?text=${greeting}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}
            >
              <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
            </a>
          </div>

          <Section title="Datos">
            <Field label="Correo" value={lead.email} />
            <Field label="Teléfono" value={formatPhone(lead.phone)} />
            <Field label="Ciudad" value={lead.city} />
            <Field label="Servicio" value={labelFor(SERVICE_TYPES, lead.service_type)} />
            <Field label="Presupuesto" value={labelFor(BUDGET_RANGES, lead.budget) || "—"} />
            <Field label="Fuente" value={labelFor(KNOWN_SOURCES, lead.source)} />
            <Field label="Recibido" value={formatDateTime(lead.created_at)} />
            <Field label="Consentimiento" value={lead.consent ? `Sí · ${formatDateTime(lead.consent_at)}` : "No"} />
          </Section>

          {lead.message && (
            <Section title="Mensaje">
              <p className="col-span-2 whitespace-pre-wrap break-words text-sm text-white/90">{lead.message}</p>
            </Section>
          )}

          <Section title="Seguimiento de campaña">
            {tracking.some(([, v]) => v) ? (
              tracking.filter(([, v]) => v).map(([k, v]) => <Field key={k} label={k} value={v ?? ""} mono />)
            ) : (
              <p className="col-span-2 text-sm text-[#9CA3AF]">Sin parámetros UTM ni referrer (visita directa).</p>
            )}
          </Section>

          {notifEntries.length > 0 && (
            <Section title="Notificaciones">
              {notifEntries.map(([k, v]) => (
                <Field key={k} label={k} value={String(v)} mono />
              ))}
            </Section>
          )}

          <section aria-labelledby="notes-title">
            <h3 id="notes-title" className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#9CA3AF]">
              <StickyNote className="h-4 w-4" aria-hidden /> Notas comerciales
            </h3>
            <form onSubmit={addNote} className="space-y-2">
              <label htmlFor="note-body" className="sr-only">
                Nueva nota
              </label>
              <textarea
                id="note-body"
                rows={3}
                maxLength={NOTE_MAX}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ej.: Llamé, pidió cotización para el lunes."
                className={`${inputClass} resize-y`}
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#9CA3AF]">
                  {draft.length}/{NOTE_MAX}
                </span>
                <button
                  type="submit"
                  disabled={saving || !draft.trim()}
                  className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                  Añadir nota
                </button>
              </div>
            </form>
            {notesError && (
              <p className="mt-2 text-sm text-red-300" role="alert">
                {notesError}
              </p>
            )}
            <ul className="mt-4 space-y-3" aria-live="polite" aria-busy={notesLoading}>
              {notesLoading ? (
                <li className="text-sm text-[#9CA3AF]">Cargando notas…</li>
              ) : notes.length === 0 ? (
                <li className="text-sm text-[#9CA3AF]">Sin notas todavía.</li>
              ) : (
                notes.map((n) => (
                  <li key={n.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <p className="whitespace-pre-wrap break-words text-sm text-white/90">{n.body}</p>
                    <p className="mt-2 text-xs text-[#9CA3AF]">
                      {n.author_email ?? "Administrador"} · {formatDateTime(n.created_at)}
                    </p>
                  </li>
                ))
              )}
            </ul>
          </section>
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
