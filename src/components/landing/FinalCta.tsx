import { ArrowRight } from "lucide-react";
import Split from "@/components/motion/Split";
import WhatsAppLink from "@/components/ui/WhatsAppLink";
import PainterScene from "@/components/three/PainterScene";
import { withBase } from "@/config/paths";

export default function FinalCta() {
  return (
    <section className="relative px-3 pb-24 sm:px-5 sm:pb-32" aria-labelledby="cierre-titulo">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] border border-white/10 px-6 py-16 sm:px-12 sm:py-20">
        <div className="absolute inset-0 -z-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/media/casa-despues.svg")} alt="" loading="lazy" className="size-full object-cover opacity-25" data-parallax="-10" />
          <div className="absolute inset-0 bg-gradient-to-b from-ink/70 via-ink/80 to-ink" />
          <div className="absolute left-1/2 top-0 size-[620px] -translate-x-1/2 -translate-y-1/3 rounded-full bg-electric/35 blur-[120px]" />
          <div className="grain" />
        </div>
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-6">
          <div className="text-center lg:text-left">
            <p data-reveal className="eyebrow">Tu siguiente obra empieza aquí</p>
            <Split
              id="cierre-titulo"
              accent="brush"
              text="Dedícate a pintar. Nosotros trabajamos para que *más personas* conozcan tu negocio."
              className="display mx-auto mt-5 max-w-3xl text-[clamp(2.2rem,4.6vw,4.4rem)] lg:mx-0"
            />
            <div data-reveal className="mt-10 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
              <a href="#agenda" className="btn btn-primary">
                Agenda tu asesoría gratuita <ArrowRight className="size-[18px]" aria-hidden />
              </a>
              <WhatsAppLink location="cierre">Contactar por WhatsApp</WhatsAppLink>
            </div>
          </div>
          <PainterScene className="mx-auto aspect-square w-full max-w-[520px]" />
        </div>
      </div>
    </section>
  );
}
