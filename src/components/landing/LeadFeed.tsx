"use client";

import { useEffect, useState } from "react";
import { BellRing, MapPin } from "lucide-react";
import { demoLeads } from "@/content/copy";

/** Notificaciones de prospectos — DEMOSTRACIÓN con datos ilustrativos. */
export default function LeadFeed({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setTick((t) => t + 1), 2800);
    return () => clearInterval(id);
  }, []);

  const visible = (compact ? [0] : [0, 1, 2]).map((i) => ({ ...demoLeads[(tick + i) % demoLeads.length], key: tick + i, i }));

  return (
    <div className={className}>
      <div className="mb-3 flex items-center justify-between text-[11px]">
        <span className="eyebrow !text-[10px] flex items-center gap-2">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-glow opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-glow" />
          </span>
          Nuevas solicitudes
        </span>
        <span className="rounded-full border border-white/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white/50">
          Demostración
        </span>
      </div>
      <ul className={`relative ${compact ? "h-[92px]" : "h-[244px]"}`} aria-label="Ejemplo de notificaciones de prospectos (demostración)">
        {visible.map((l) => (
          <li
            key={l.key}
            className="absolute inset-x-0 rounded-2xl border border-white/10 bg-[#0e131d]/85 p-4 shadow-[0_20px_50px_-25px_rgba(0,0,0,.9)] backdrop-blur-xl transition-all duration-700 ease-out-expo"
            style={{
              top: `${l.i * 80}px`,
              opacity: l.i === 0 ? 1 : l.i === 1 ? 0.75 : 0.4,
              transform: `scale(${1 - l.i * 0.03})`,
              animation: l.i === 0 ? "leadIn .8s cubic-bezier(.16,1,.3,1)" : undefined,
            }}
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-electric/15 text-glow ring-1 ring-electric/30">
                <BellRing className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold">Solicitud de cotización</p>
                  <span className="shrink-0 font-mono text-[10px] text-white/40">ahora</span>
                </div>
                <p className="truncate text-[13px] text-white/70">
                  {l.name} · {l.job}
                </p>
                <p className="mt-1 flex items-center gap-1 text-[11px] text-white/40">
                  <MapPin className="size-3" aria-hidden /> {l.place} · vía {l.channel}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <style>{`@keyframes leadIn{from{opacity:0;transform:translateY(-18px) scale(.96)}to{opacity:1;transform:none}}@media (prefers-reduced-motion: reduce){@keyframes leadIn{from{opacity:1}to{opacity:1}}}`}</style>
    </div>
  );
}
