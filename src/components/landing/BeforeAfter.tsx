"use client";

import { useCallback, useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

/** Comparador antes/después: arrastra la barra, toca o usa las flechas del teclado. */
export default function BeforeAfter({
  before,
  after,
  alt,
  isExample,
}: {
  before: string;
  after: string;
  alt: string;
  isExample?: boolean;
}) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const fromClientX = useCallback((x: number) => {
    const r = box.current!.getBoundingClientRect();
    setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)));
  }, []);

  return (
    <figure className="relative">
      <div
        ref={box}
        className="relative aspect-[4/3] cursor-ew-resize touch-pan-y select-none overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0e131d] sm:aspect-[16/10]"
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          fromClientX(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && fromClientX(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={after} alt={`${alt} — después`} className="absolute inset-0 size-full object-cover" loading="lazy" draggable={false} />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={before} alt={`${alt} — antes`} className="absolute inset-0 size-full object-cover" loading="lazy" draggable={false} />
        </div>

        <span className="absolute left-4 top-4 rounded-full bg-ink/70 px-3 py-1 font-mono text-[11px] uppercase tracking-wider backdrop-blur">Antes</span>
        <span className="absolute right-4 top-4 rounded-full bg-electric px-3 py-1 font-mono text-[11px] uppercase tracking-wider">Después</span>

        <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pos}%` }}>
          <div className="absolute inset-y-0 -translate-x-1/2 border-l-2 border-white shadow-[0_0_24px_2px_var(--c-glow)]" />
          <div className="absolute top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-electric shadow-[0_0_30px_var(--c-electric)]">
            <MoveHorizontal className="size-5" aria-hidden />
          </div>
        </div>

        {/* Control accesible por teclado / lector de pantalla */}
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(pos)}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="Deslizar para comparar antes y después"
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
          onPointerDown={(e) => e.preventDefault()}
        />
      </div>
      <figcaption className="mt-3 flex items-center justify-between text-xs text-white/40">
        <span>Arrastra la barra para comparar</span>
        {isExample && <span className="font-mono uppercase tracking-wider">Ilustración de ejemplo</span>}
      </figcaption>
    </figure>
  );
}
