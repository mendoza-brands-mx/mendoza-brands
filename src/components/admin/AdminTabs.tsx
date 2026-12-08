"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CalendarClock, CalendarDays, LogOut, Plug, Users } from "lucide-react";
import { Dashboard } from "./Dashboard";
import { MeetingsPanel } from "./bookings/MeetingsPanel";
import { AvailabilityPanel } from "./bookings/AvailabilityPanel";
import { IntegrationsPanel } from "./bookings/IntegrationsPanel";
import { buttonClass } from "./types";

type Tab = "prospectos" | "reuniones" | "disponibilidad" | "integraciones";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "prospectos", label: "Prospectos", icon: <Users className="h-4 w-4" aria-hidden /> },
  { id: "reuniones", label: "Reuniones", icon: <CalendarDays className="h-4 w-4" aria-hidden /> },
  { id: "disponibilidad", label: "Disponibilidad", icon: <CalendarClock className="h-4 w-4" aria-hidden /> },
  { id: "integraciones", label: "Integraciones", icon: <Plug className="h-4 w-4" aria-hidden /> },
];

type Props = { supabase: SupabaseClient; email: string; onSignOut: () => void };

export function AdminTabs({ supabase, email, onSignOut }: Props) {
  const [tab, setTab] = useState<Tab>("prospectos");
  const [googleResult, setGoogleResult] = useState<{ ok: boolean; reason: string | null } | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Vuelta desde Google (?google=ok|error): abre Integraciones y limpia la URL.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const g = p.get("google");
    if (g === "ok" || g === "error") {
      setGoogleResult({ ok: g === "ok", reason: p.get("reason") });
      setTab("integraciones");
      p.delete("google");
      p.delete("reason");
      const qs = p.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    }
  }, []);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      setTab(TABS[next].id);
      tabRefs.current[next]?.focus();
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Panel CRM</h1>
          <p className="text-sm text-[#9CA3AF]">Prospectos, reuniones y disponibilidad</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-sm text-[#9CA3AF] sm:inline">{email}</span>
          <button type="button" onClick={onSignOut} className={`${buttonClass} border border-white/10 hover:bg-white/5`}>
            <LogOut className="h-4 w-4" aria-hidden /> Salir
          </button>
        </div>
      </header>

      <div role="tablist" aria-label="Secciones del panel" className="mt-6 flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`${buttonClass} shrink-0 ${tab === t.id ? "bg-[#2563FF] text-white" : "text-[#9CA3AF] hover:bg-white/5 hover:text-white"}`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-2">
        {tab === "prospectos" && <Dashboard supabase={supabase} />}
        {tab === "reuniones" && <MeetingsPanel supabase={supabase} />}
        {tab === "disponibilidad" && <AvailabilityPanel supabase={supabase} />}
        {tab === "integraciones" && <IntegrationsPanel supabase={supabase} googleResult={googleResult} />}
      </div>
    </div>
  );
}
