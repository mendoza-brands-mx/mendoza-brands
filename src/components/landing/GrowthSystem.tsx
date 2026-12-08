"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { motionQuery } from "@/components/motion/query";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, BarChart3, Inbox, Megaphone, Palette, ScanSearch, Smartphone } from "lucide-react";
import Split from "@/components/motion/Split";
import { steps } from "@/content/copy";

const icons = [ScanSearch, Palette, Megaphone, Inbox, Smartphone, BarChart3];
// Posiciones de los nodos en el tablero (en %), recorrido en "S"
const nodes = [
  { x: 18, y: 11 },
  { x: 50, y: 11 },
  { x: 82, y: 11 },
  { x: 82, y: 39 },
  { x: 50, y: 39 },
  { x: 18, y: 39 },
];
const pathD = "M18 11 L82 11 Q94 11 94 20 L94 30 Q94 39 82 39 L18 39";

export default function GrowthSystem() {
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const items = gsap.utils.toArray<HTMLElement>("[data-step]", listRef.current);
    const triggers = items.map((el, i) =>
      ScrollTrigger.create({
        trigger: el,
        start: "top 62%",
        end: "bottom 62%",
        onToggle: (self) => self.isActive && setActive(i),
      }),
    );
    const mm = gsap.matchMedia();
    mm.add(motionQuery(), () => {
      gsap.fromTo(
        lineRef.current,
        { scaleY: 0 },
        { scaleY: 1, ease: "none", scrollTrigger: { trigger: listRef.current, start: "top 62%", end: "bottom 62%", scrub: 0.4 } },
      );
    });
    return () => {
      triggers.forEach((t) => t.kill());
      mm.revert();
    };
  }, []);

  const progress = (active + 1) / steps.length;
  const ActiveIcon = icons[active];

  return (
    <section id="como-funciona" className="relative py-24 sm:py-32" aria-labelledby="sistema-titulo">
      <div className="pointer-events-none absolute right-0 top-40 size-[520px] rounded-full bg-electric/10 blur-[120px]" />
      <div className="mx-auto grid max-w-7xl gap-14 px-5 sm:px-8 lg:grid-cols-[1fr_1fr] lg:gap-20">
        {/* Columna fija con el tablero */}
        <div className="lg:sticky lg:top-28 lg:h-fit">
          <p data-reveal className="eyebrow">Cómo funciona</p>
          <Split id="sistema-titulo" text="Nuestro sistema de *crecimiento.*" className="display mt-4 text-[clamp(2.3rem,5vw,4.4rem)]" />
          <p data-reveal className="lede mt-6 max-w-lg">
            Seis pasos claros, medibles y repetibles. Sin promesas mágicas: un proceso que se ajusta cada semana con datos reales
            de tus campañas.
          </p>

          <div data-reveal="scale" className="panel relative mt-10 hidden overflow-hidden p-6 sm:block" aria-hidden>
            <div className="grid-bg absolute inset-0 opacity-60" />
            <div className="relative flex items-center justify-between text-xs">
              <span className="font-mono uppercase tracking-wider text-white/40">Sistema de captación</span>
              <span className="rounded-full bg-electric/15 px-2.5 py-1 font-mono text-glow ring-1 ring-electric/30">
                Paso {active + 1}/6
              </span>
            </div>
            <div className="relative mt-4 aspect-[16/8]">
              <svg viewBox="0 0 100 50" className="absolute inset-0 size-full overflow-visible">
                <path d={pathD} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth=".35" strokeDasharray="1.2 1.2" />
                <path
                  d={pathD}
                  fill="none"
                  stroke="var(--c-glow)"
                  strokeWidth=".7"
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={1 - Math.max(0, (active) / (steps.length - 1))}
                  style={{ transition: "stroke-dashoffset .9s cubic-bezier(.16,1,.3,1)", filter: "drop-shadow(0 0 1.5px var(--c-glow))" }}
                />
              </svg>
              {nodes.map((n, i) => {
                const Icon = icons[i];
                const on = i <= active;
                return (
                  <span
                    key={i}
                    className={`absolute grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl border transition-all duration-700 ease-out-expo ${
                      i === active
                        ? "scale-115 border-glow bg-electric text-white shadow-[0_0_40px_-4px_var(--c-electric)]"
                        : on
                          ? "border-electric/50 bg-electric/20 text-glow"
                          : "border-white/10 bg-[#0e131d] text-white/35"
                    }`}
                    style={{ left: `${n.x}%`, top: `${(n.y / 50) * 100}%` }}
                  >
                    <Icon className="size-5" />
                  </span>
                );
              })}
            </div>
            <div className="relative mt-2 flex items-center gap-4 rounded-2xl border border-white/10 bg-ink/60 p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-electric/15 text-glow">
                <ActiveIcon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-wider text-glow">{steps[active].tag}</p>
                <p className="truncate font-semibold">{steps[active].title}</p>
              </div>
            </div>
            <div className="relative mt-4 h-1 overflow-hidden rounded-full bg-white/10">
              <span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-electric to-glow transition-[width] duration-700" style={{ width: `${progress * 100}%` }} />
            </div>
          </div>
        </div>

        {/* Lista de pasos */}
        <ol ref={listRef} className="relative space-y-4 lg:pt-6">
          <span className="absolute bottom-6 left-[27px] top-6 w-px bg-white/10" aria-hidden />
          <span ref={lineRef} className="absolute bottom-6 left-[27px] top-6 w-px origin-top bg-gradient-to-b from-glow to-electric" aria-hidden />
          {steps.map((s, i) => {
            const Icon = icons[i];
            const on = i === active;
            return (
              <li
                key={s.title}
                data-step
                className={`relative flex gap-6 rounded-3xl border p-5 pr-6 transition-all duration-500 sm:p-6 ${
                  on ? "border-electric/40 bg-electric/[.07]" : "border-transparent"
                }`}
              >
                <span
                  className={`relative z-10 grid size-14 shrink-0 place-items-center rounded-2xl border transition-all duration-500 ${
                    on ? "border-glow bg-electric text-white shadow-[0_0_30px_-6px_var(--c-electric)]" : "border-white/10 bg-[#0e131d] text-white/50"
                  }`}
                >
                  <Icon className="size-6" aria-hidden />
                </span>
                <div className="pt-1">
                  <p className="font-mono text-xs uppercase tracking-wider text-glow">Paso {i + 1}</p>
                  <h3 className="mt-1.5 font-display text-2xl font-bold tracking-tight">{s.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{s.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-14 text-center">
          <a href="#agenda" className="btn btn-primary">
            Reserva tu reunión <ArrowRight className="size-[18px]" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
