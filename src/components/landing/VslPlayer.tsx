"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { media } from "@/content/media";

/** Video de ventas: no descarga nada hasta que la persona le da play. */
export default function VslPlayer() {
  const ref = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const start = () => {
    const v = ref.current;
    if (!v) return;
    v.src = window.matchMedia("(max-width: 767px)").matches ? media.vsl.mp4Mobile : media.vsl.mp4;
    v.controls = true;
    setStarted(true);
    v.focus();
    v.play().catch(() => {});
  };

  return (
    <div className="relative rounded-[1.4rem] border border-electric/60 bg-ink p-0 shadow-[0_0_0_7px_rgba(37,99,255,.12),0_0_110px_-10px_rgba(37,99,255,.55)] sm:rounded-[1.75rem]">
      <div className="relative aspect-video overflow-hidden rounded-[1.4rem] sm:rounded-[1.75rem]">
        <video ref={ref} className="size-full bg-black" poster={media.vsl.poster} preload="none" playsInline aria-label={media.vsl.title} />
        {!started && (
          <button type="button" onClick={start} aria-label={`Reproducir: ${media.vsl.title}`} className="group absolute inset-0 grid cursor-pointer place-items-center">
            <span className="grid size-16 place-items-center rounded-full bg-electric shadow-[0_10px_60px_-6px_rgba(37,99,255,.9)] transition-transform duration-300 group-hover:scale-110 sm:size-24">
              <Play className="size-7 translate-x-0.5 fill-white text-white sm:size-10" aria-hidden />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
