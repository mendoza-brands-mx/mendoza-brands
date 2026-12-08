"use client";

import { useEffect, useState } from "react";
import { whatsappUrl } from "@/config/site";
import { WhatsAppIcon } from "@/components/ui/WhatsAppLink";

/** Botón flotante de WhatsApp. Aparece tras el primer scroll y no tapa el formulario en móvil. */
export default function WhatsAppFloat() {
  const [show, setShow] = useState(false);
  const [hideOverForm, setHideOverForm] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 400);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const form = document.querySelector("#diagnostico form");
    const io = form && window.matchMedia("(max-width: 767px)").matches
      ? new IntersectionObserver(([e]) => setHideOverForm(e.isIntersecting), { threshold: 0.1 })
      : null;
    if (io && form) io.observe(form);
    return () => {
      window.removeEventListener("scroll", onScroll);
      io?.disconnect();
    };
  }, []);

  const visible = show && !hideOverForm;

  return (
    <a
      href={whatsappUrl()}
      target="_blank"
      rel="noopener noreferrer"
      data-wa="flotante"
      aria-label="Escríbenos por WhatsApp"
      tabIndex={visible ? 0 : -1}
      className={`group fixed bottom-5 right-5 z-40 flex items-center gap-3 rounded-full bg-[#25D366] p-3.5 text-white shadow-[0_12px_40px_-8px_rgba(37,211,102,.6)] transition-all duration-500 ease-out-expo hover:scale-105 sm:bottom-7 sm:right-7 ${
        visible ? "pulse-ring translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"
      }`}
    >
      <WhatsAppIcon className="size-7" />
      <span className="hidden max-w-0 overflow-hidden whitespace-nowrap pr-0 text-sm font-semibold transition-all duration-500 group-hover:max-w-[160px] group-hover:pr-2 sm:inline">
        ¿Hablamos?
      </span>
    </a>
  );
}
