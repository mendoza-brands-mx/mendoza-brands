"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2, Send, StickyNote } from "lucide-react";
import { formatDateTime } from "../csv";
import { buttonClass, inputClass } from "../types";
import type { LeadNote } from "../types";

const NOTE_MAX = 2000;

/** Notas comerciales del prospecto (tabla lead_notes; autor fijado por la sesión). */
export function LeadNotes({ supabase, leadId }: { supabase: SupabaseClient; leadId: string }) {
  const [notes, setNotes] = useState<LeadNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from("lead_notes")
      .select("id,lead_id,body,author_id,author_email,created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false });
    setLoading(false);
    if (err) {
      setError("No se pudieron cargar las notas.");
      return;
    }
    setError(null);
    setNotes((data ?? []) as LeadNote[]);
  }, [supabase, leadId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    const { data, error: err } = await supabase
      .from("lead_notes")
      .insert({ lead_id: leadId, body })
      .select("id,lead_id,body,author_id,author_email,created_at")
      .single();
    setSaving(false);
    if (err || !data) {
      setError("No se pudo guardar la nota.");
      return;
    }
    setError(null);
    setDraft("");
    setNotes((n) => [data as LeadNote, ...n]);
  }

  return (
    <section aria-labelledby={`notes-${leadId}`}>
      <h3 id={`notes-${leadId}`} className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[#9CA3AF]">
        <StickyNote className="h-4 w-4" aria-hidden /> Notas comerciales
      </h3>
      <form onSubmit={add} className="space-y-2">
        <label htmlFor={`note-${leadId}`} className="sr-only">
          Nueva nota
        </label>
        <textarea
          id={`note-${leadId}`}
          rows={3}
          maxLength={NOTE_MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ej.: Le interesa campaña en Facebook para Zapopan."
          className={`${inputClass} resize-y`}
        />
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#9CA3AF]">
            {draft.length}/{NOTE_MAX}
          </span>
          <button type="submit" disabled={saving || !draft.trim()} className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
            Añadir nota
          </button>
        </div>
      </form>
      {error && (
        <p className="mt-2 text-sm text-red-300" role="alert">
          {error}
        </p>
      )}
      <ul className="mt-4 space-y-3" aria-live="polite" aria-busy={loading}>
        {loading ? (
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
  );
}
