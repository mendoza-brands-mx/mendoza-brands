"use client";

import { useEffect } from "react";
import { gsap } from "gsap";
import { motionQuery } from "@/components/motion/query";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * Orquestador global de animaciones (GSAP + ScrollTrigger).
 *  [data-reveal]            aparece al entrar en pantalla (fade + subida)
 *  [data-reveal="scale"]    aparece escalando
 *  [data-split]             títulos palabra por palabra (ver <Split/>)
 *  [data-parallax="-12"]    parallax suave (yPercent)
 *  .brush                   la pincelada se "pinta" al entrar
 *  .spot / .btn-primary     foco de luz que sigue al cursor
 * Con prefers-reduced-motion todo queda visible y estático.
 */
export default function Motion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    (window as unknown as { __motion: boolean }).__motion = true;
    const root = document.documentElement;
    const mm = gsap.matchMedia();

    mm.add(motionQuery(), () => {
      root.classList.add("js-anim");

      ScrollTrigger.batch("[data-reveal]:not([data-reveal='scale'])", {
        start: "top 90%",
        once: true,
        onEnter: (els) =>
          gsap.fromTo(els, { opacity: 0, y: 42 }, { opacity: 1, y: 0, duration: 1.1, ease: "expo.out", stagger: 0.09, overwrite: true }),
      });
      ScrollTrigger.batch("[data-reveal='scale']", {
        start: "top 90%",
        once: true,
        onEnter: (els) =>
          gsap.fromTo(els, { opacity: 0, scale: 0.94, y: 24 }, { opacity: 1, scale: 1, y: 0, duration: 1.2, ease: "expo.out", stagger: 0.1, overwrite: true }),
      });

      gsap.utils.toArray<HTMLElement>("[data-split]").forEach((el) => {
        const words = el.querySelectorAll(".w > span");
        gsap.set(el, { opacity: 1 });
        gsap.fromTo(
          words,
          { yPercent: 115, rotate: 4 },
          {
            yPercent: 0,
            rotate: 0,
            duration: 1.15,
            ease: "expo.out",
            stagger: 0.045,
            scrollTrigger: el.hasAttribute("data-split-now") ? undefined : { trigger: el, start: "top 88%", once: true },
            delay: el.hasAttribute("data-split-now") ? 0.15 : 0,
          },
        );
      });

      gsap.utils.toArray<HTMLElement>(".brush").forEach((el) => {
        el.style.setProperty("--brush", "0");
        ScrollTrigger.create({
          trigger: el,
          start: "top 85%",
          once: true,
          onEnter: () => setTimeout(() => el.style.setProperty("--brush", "1"), 450),
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-parallax]").forEach((el) => {
        gsap.to(el, {
          yPercent: Number(el.dataset.parallax) || -10,
          ease: "none",
          scrollTrigger: { trigger: el.parentElement || el, start: "top bottom", end: "bottom top", scrub: true },
        });
      });

      return () => root.classList.remove("js-anim");
    });

    // Foco de luz que sigue al cursor (solo punteros finos)
    const fine = window.matchMedia("(pointer: fine)").matches;
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".spot, .btn-primary");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    if (fine) document.addEventListener("pointermove", onMove, { passive: true });

    // Recalcular cuando cargan fuentes/imágenes
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", refresh);
    document.fonts?.ready.then(refresh);

    return () => {
      mm.revert();
      document.removeEventListener("pointermove", onMove);
      window.removeEventListener("load", refresh);
    };
  }, []);

  return null;
}
