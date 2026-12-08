"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { motionQuery } from "@/components/motion/query";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Info } from "lucide-react";
import Split from "@/components/motion/Split";
import { site } from "@/config/site";
import { cases, demoReport, type Metric } from "@/content/results";

const fmt = (m: Metric, v: number) =>
  `${m.prefix ?? ""}${v.toLocaleString("es-MX", { maximumFractionDigits: m.decimals ?? 0, minimumFractionDigits: m.decimals ?? 0 })}${m.suffix ?? ""}`;

export default function Results() {
  const ref = useRef<HTMLElement>(null);
  const mode = site.results.mode;
  const isReal = mode === "real" && cases.length > 0;

  useEffect(() => {
    if (!ref.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    mm.add(motionQuery(), () => {
      ref.current!.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
        const target = Number(el.dataset.count);
        const m = JSON.parse(el.dataset.metric || "{}") as Metric;
        const o = { v: 0 };
        el.textContent = fmt(m, 0);
        gsap.to(o, {
          v: target,
          duration: 2,
          ease: "power3.out",
          scrollTrigger: { trigger: el, start: "top 90%", once: true },
          onUpdate: () => (el.textContent = fmt(m, o.v)),
        });
      });
      gsap.fromTo(
        "[data-bar]",
        { scaleY: 0 },
        { scaleY: 1, duration: 1.2, ease: "expo.out", stagger: 0.08, scrollTrigger: { trigger: "[data-chart]", start: "top 85%", once: true } },
      );
      const line = ref.current!.querySelector<SVGSVGElement>("[data-line-svg]");
      if (line) {
        gsap.fromTo(line, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 2, ease: "power2.inOut", scrollTrigger: { trigger: "[data-chart]", start: "top 85%", once: true } });
      }
    });
    return () => mm.revert();
  }, []);

  if (mode === "hidden") return null;

  const metrics = isReal ? cases[0].metrics : demoReport.metrics;
  const weekly = demoReport.weekly;
  const max = Math.max(...weekly);
  const pts = weekly.map((v, i) => `${(i / (weekly.length - 1)) * 100},${100 - (v / max) * 88}`);

  return (
    <section id="resultados" ref={ref} className="relative py-24 sm:py-32" aria-labelledby="resultados-titulo">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-3xl">
            <p data-reveal className="eyebrow">Resultados</p>
            <Split id="resultados-titulo" text="Números claros, *sin promesas infladas.*" className="display mt-4 text-[clamp(2.3rem,5vw,4.4rem)]" />
          </div>
          <p data-reveal className="lede max-w-md">
            Cada mes recibes un reporte con lo que importa: cuánto se invirtió, cuántas personas pidieron cotización y cuánto
            costó cada una.
          </p>
        </div>

        {!isReal && (
          <div data-reveal role="note" className="mt-10 flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[.07] p-4 text-sm text-amber-100/90">
            <Info className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
            <p>
              <strong className="font-semibold">Demostración:</strong> las cifras de esta sección son ficticias y solo ilustran cómo
              se ve el reporte que entregamos. No corresponden a ningún cliente real.
            </p>
          </div>
        )}

        <div className="mt-8 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <ul className="grid grid-cols-2 gap-4">
            {metrics.map((m) => (
              <li key={m.label} data-reveal className="panel spot p-5 sm:p-6">
                <p className="text-xs text-white/50 sm:text-sm">{m.label}</p>
                <p
                  className="mt-3 font-display text-[clamp(1.6rem,3vw,2.6rem)] font-extrabold tracking-tight tabular-nums"
                  data-count={m.value}
                  data-metric={JSON.stringify(m)}
                >
                  {fmt(m, m.value)}
                </p>
              </li>
            ))}
          </ul>

          <div data-reveal="scale" data-chart className="panel relative flex flex-col p-6">
            <div className="flex items-center justify-between">
              <p className="font-semibold">Prospectos por semana</p>
              <span className="font-mono text-[10px] uppercase tracking-wider text-white/40">{isReal ? cases[0].period : "Datos de ejemplo"}</span>
            </div>
            <div className="relative mt-6 flex-1" style={{ minHeight: 240 }}>
              <div className="absolute inset-0 flex items-end gap-3">
                {weekly.map((v, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col justify-end gap-2">
                    <span
                      data-bar
                      className="block origin-bottom rounded-t-lg bg-gradient-to-t from-electric/30 to-electric/80"
                      style={{ height: `${(v / max) * 88}%` }}
                    />
                    <span className="text-center font-mono text-[10px] text-white/40">S{i + 1}</span>
                  </div>
                ))}
              </div>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" data-line-svg className="pointer-events-none absolute inset-x-[4%] bottom-6 top-0 h-[calc(100%-24px)] w-[92%] overflow-visible" aria-hidden>
                <path
                  data-line
                  d={`M${pts.join(" L")}`}
                  fill="none"
                  stroke="var(--c-glow)"
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                  style={{ filter: "drop-shadow(0 0 6px var(--c-glow))" }}
                />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
