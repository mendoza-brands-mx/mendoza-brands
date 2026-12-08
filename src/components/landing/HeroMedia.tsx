"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { motionQuery } from "@/components/motion/query";
import { media } from "@/content/media";

/**
 * Fondo del hero.
 * - Si hay video configurado (src/content/media.ts) se reproduce en bucle,
 *   silenciado, solo cuando no hay "movimiento reducido" ni "ahorro de datos".
 * - Si no, muestra la casa ANTES y una pasada de rodillo que revela el DESPUÉS.
 */
export default function HeroMedia() {
  const { videoMp4, videoWebm, videoMp4Mobile, poster, before, after } = media.hero;
  const [useVideo, setUseVideo] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if ((videoMp4 || videoWebm) && !reduce && !saveData) setUseVideo(true);
  }, [videoMp4, videoWebm]);

  useEffect(() => {
    if (useVideo || !wrap.current) return;
    const mm = gsap.matchMedia();
    mm.add(motionQuery(), () => {
      const tl = gsap.timeline({ repeat: -1, repeatDelay: 1.2, defaults: { ease: "power2.inOut" } });
      tl.set("[data-after]", { clipPath: "inset(0 100% 0 0)" })
        .set("[data-roller]", { left: "0%", opacity: 0 })
        .to("[data-roller]", { opacity: 1, duration: 0.3 }, 0.8)
        .to("[data-after]", { clipPath: "inset(0 0% 0 0)", duration: 3.2 }, 0.9)
        .to("[data-roller]", { left: "100%", duration: 3.2 }, 0.9)
        .to("[data-roller]", { opacity: 0, duration: 0.3 })
        .to({}, { duration: 3.5 })
        .to("[data-after]", { opacity: 0, duration: 1 })
        .set("[data-after]", { opacity: 1, clipPath: "inset(0 100% 0 0)" });
      return () => tl.kill();
    });
    return () => mm.revert();
  }, [useVideo]);

  if (useVideo) {
    return (
      <video className="absolute inset-0 size-full object-cover" autoPlay muted loop playsInline preload="metadata" poster={poster} aria-hidden>
        {videoMp4Mobile && <source src={videoMp4Mobile} type="video/mp4" media="(max-width: 767px)" />}
        {videoWebm && <source src={videoWebm} type="video/webm" />}
        {videoMp4 && <source src={videoMp4} type="video/mp4" />}
      </video>
    );
  }

  return (
    <div ref={wrap} className="absolute inset-0" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before} alt="" className="absolute inset-0 size-full object-cover object-[70%_50%]" fetchPriority="high" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img data-after src={after} alt="" className="absolute inset-0 size-full object-cover object-[70%_50%]" />
      <div data-roller className="absolute inset-y-0 w-px opacity-0" style={{ left: "100%" }}>
        <div className="absolute inset-y-0 -left-10 w-20 bg-gradient-to-r from-transparent via-glow/50 to-transparent blur-xl" />
        <div className="absolute inset-y-0 left-0 w-[3px] -translate-x-1/2 bg-white shadow-[0_0_30px_6px_var(--c-glow)]" />
      </div>
    </div>
  );
}
