"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import Split from "@/components/motion/Split";
import { faqs } from "@/content/copy";
import WhatsAppLink from "@/components/ui/WhatsAppLink";

export default function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="relative py-24 sm:py-32" aria-labelledby="faq-titulo">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[.8fr_1.2fr]">
        <div className="lg:sticky lg:top-28 lg:h-fit">
          <p data-reveal className="eyebrow">Preguntas frecuentes</p>
          <Split id="faq-titulo" text="Respuestas *claras.*" className="display mt-4 text-[clamp(2.3rem,5vw,4.4rem)]" />
          <p data-reveal className="lede mt-6 max-w-sm">
            Sin letras pequeñas. Si tu duda no está aquí, escríbenos y te respondemos personalmente.
          </p>
          <div data-reveal className="mt-8">
            <WhatsAppLink location="faq">Hacer una pregunta</WhatsAppLink>
          </div>
        </div>

        <ul className="divide-y divide-white/10 border-y border-white/10">
          {faqs.map((f, i) => {
            const isOpen = open === i;
            return (
              <li key={f.q} data-reveal>
                <h3>
                  <button
                    type="button"
                    id={`faq-btn-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="group flex w-full items-center justify-between gap-6 py-6 text-left"
                  >
                    <span className={`font-display text-lg font-semibold tracking-tight transition-colors sm:text-xl ${isOpen ? "text-white" : "text-white/80 group-hover:text-white"}`}>
                      {f.q}
                    </span>
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full border transition-all duration-500 ${
                        isOpen ? "rotate-45 border-electric bg-electric" : "border-white/15 group-hover:border-white/40"
                      }`}
                    >
                      <Plus className="size-4" aria-hidden />
                    </span>
                  </button>
                </h3>
                <div
                  id={`faq-panel-${i}`}
                  role="region"
                  aria-labelledby={`faq-btn-${i}`}
                  className={`grid transition-[grid-template-rows] duration-500 ease-out-expo ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                >
                  <div className="overflow-hidden">
                    <p className="max-w-2xl pb-6 leading-relaxed text-muted">{f.a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
