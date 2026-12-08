"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, CircleAlert, Link2, Link2Off, Loader2, RefreshCw } from "lucide-react";
import { buttonClass } from "../types";
import { callFunction } from "./data";

type GoogleStatus = { provider: string; status: string; account_email: string | null; calendar_id: string | null; updated_at: string } | null;

const CHANNELS: { key: string; label: string; secrets: string }[] = [
  { key: "google_oauth", label: "Google Calendar + Meet (OAuth)", secrets: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, OAUTH_STATE_SECRET" },
  { key: "public_site_url", label: "Enlaces “administrar mi reserva”", secrets: "PUBLIC_SITE_URL" },
  { key: "prospect_email", label: "Correo al prospecto (confirmación, cambios, recordatorios)", secrets: "RESEND_API_KEY, BOOKING_EMAIL_FROM (dominio verificado)" },
  { key: "admin_email", label: "Correo al admin", secrets: "RESEND_API_KEY, NOTIFY_EMAIL_TO, NOTIFY_EMAIL_FROM" },
  { key: "admin_telegram", label: "Telegram al admin", secrets: "TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID" },
  { key: "admin_whatsapp", label: "WhatsApp al admin", secrets: "WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_NOTIFY_TO" },
  { key: "cron_secret", label: "Recordatorios automáticos (cron)", secrets: "CRON_SECRET + supabase/cron.sql" },
];

const STATUS_TEXT: Record<string, string> = {
  conectado: "Conectado",
  desconectado: "Desconectado",
  revocado: "Acceso revocado: vuelve a conectar",
  error: "Error",
};

export function IntegrationsPanel({ supabase, googleResult }: { supabase: SupabaseClient; googleResult: { ok: boolean; reason: string | null } | null }) {
  const [google, setGoogle] = useState<GoogleStatus>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [channels, setChannels] = useState<Record<string, boolean> | null>(null);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"connect" | "disconnect" | "retry" | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(
    googleResult ? (googleResult.ok ? { kind: "ok", text: "Google Calendar conectado." } : { kind: "error", text: `No se pudo conectar Google (${googleResult.reason ?? "error"}).` }) : null,
  );

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("integration_status");
    if (error) setGoogleError("No se pudo leer el estado (¿migración de reservas aplicada?).");
    else {
      setGoogleError(null);
      const rows = (data ?? []) as NonNullable<GoogleStatus>[];
      setGoogle(rows.find((r) => r.provider === "google") ?? null);
    }
    const st = await callFunction<{ channels: Record<string, boolean> }>(supabase, "booking", { action: "admin_status" });
    if (st.ok) {
      setChannels(st.data.channels);
      setChannelsError(null);
    } else setChannelsError(st.error);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  async function connect() {
    setBusy("connect");
    const r = await callFunction<{ url: string }>(supabase, "google-oauth", { action: "start" });
    if (!r.ok) {
      setBusy(null);
      return setMsg({ kind: "error", text: r.error });
    }
    window.location.href = r.data.url; // vuelve a /admin/?google=ok|error
  }

  async function disconnect() {
    if (!window.confirm("¿Desconectar Google Calendar? Las nuevas reservas no crearán eventos ni enlaces de Meet.")) return;
    setBusy("disconnect");
    const r = await callFunction(supabase, "google-oauth", { action: "disconnect" });
    setBusy(null);
    setMsg(r.ok ? { kind: "ok", text: "Google desconectado." } : { kind: "error", text: r.error });
    void load();
  }

  async function retryAll() {
    setBusy("retry");
    const r = await callFunction<{ results: { google_sync_status: string }[] }>(supabase, "booking", { action: "retry_sync" });
    setBusy(null);
    if (!r.ok) return setMsg({ kind: "error", text: r.error });
    const ok = r.data.results.filter((x) => x.google_sync_status === "sincronizado").length;
    setMsg({ kind: "ok", text: r.data.results.length ? `Reintentadas ${r.data.results.length}; sincronizadas ${ok}.` : "No hay reservas con sincronización fallida." });
  }

  const connected = google?.status === "conectado";

  return (
    <div className="w-full space-y-6 py-4">
      <header>
        <h2 className="text-lg font-semibold tracking-tight">Integraciones</h2>
        <p className="text-sm text-[#9CA3AF]">Los secretos se guardan en Supabase (Edge Functions → Secrets), nunca en el sitio.</p>
      </header>

      {msg && (
        <p role={msg.kind === "error" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${msg.kind === "error" ? "border-red-400/30 bg-red-400/5 text-red-200" : "border-emerald-400/30 bg-emerald-400/5 text-emerald-200"}`}>
          {msg.text}
        </p>
      )}

      <section aria-labelledby="g-title" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 id="g-title" className="text-sm font-semibold">Google Calendar y Google Meet</h3>
        {googleError ? (
          <p className="mt-2 text-sm text-red-200" role="alert">{googleError}</p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <p className="flex items-center gap-2">
                {connected ? <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden /> : <CircleAlert className="h-4 w-4 text-amber-300" aria-hidden />}
                {google ? STATUS_TEXT[google.status] ?? google.status : "No conectado"}
                {google?.account_email && <span className="text-[#9CA3AF]">· {google.account_email}</span>}
              </p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                Con Google conectado cada reserva crea un evento con enlace de Meet, invita al prospecto y los horarios ocupados de tu calendario se bloquean.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {connected ? (
                <>
                  <button type="button" onClick={retryAll} disabled={busy !== null} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
                    {busy === "retry" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Reintentar sincronizaciones fallidas
                  </button>
                  <button type="button" onClick={disconnect} disabled={busy !== null} className={`${buttonClass} border border-red-400/30 text-red-200 hover:bg-red-400/10`}>
                    {busy === "disconnect" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Link2Off className="h-4 w-4" aria-hidden />} Desconectar
                  </button>
                </>
              ) : (
                <button type="button" onClick={connect} disabled={busy !== null} className={`${buttonClass} bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}>
                  {busy === "connect" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />} Conectar Google Calendar
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="c-title" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h3 id="c-title" className="text-sm font-semibold">Canales y secretos del servidor</h3>
        {channelsError && (
          <p className="mt-2 text-sm text-amber-200" role="alert">
            No se pudo consultar la función <code>booking</code>: {channelsError}
          </p>
        )}
        <ul className="mt-3 divide-y divide-white/5">
          {CHANNELS.map((c) => {
            const ok = channels?.[c.key];
            return (
              <li key={c.key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>{c.label}</span>
                {channels === null ? (
                  <span className="text-xs text-[#9CA3AF]">—</span>
                ) : ok ? (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Configurado
                  </span>
                ) : (
                  <span className="text-xs text-amber-200">Requiere: {c.secrets}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-[#9CA3AF]">Guía paso a paso: docs/BACKEND.md (sección Reservas).</p>
      </section>
    </div>
  );
}
