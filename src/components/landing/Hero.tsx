import { ArrowRight, MapPinned, ShieldCheck, Target } from "lucide-react";
import Split from "@/components/motion/Split";
import WhatsAppLink from "@/components/ui/WhatsAppLink";
import VslPlayer from "./VslPlayer";
import { media } from "@/content/media";

/** Portada: etiqueta → titular → aviso del video → video → botones. */
export default function Hero() {
  return (
    <section id="inicio" className="relative isolate overflow-hidden pb-16 pt-28 sm:pb-24">
      <div className="absolute inset-0 -z-10">
        <div className="grid-bg absolute inset-0 opacity-50" />
        <div className="absolute -right-48 -top-40 size-[620px] rounded-full bg-electric/20 blur-[140px]" />
        <div className="absolute left-1/2 top-[38%] h-[520px] w-[min(1100px,100%)] -translate-x-1/2 rounded-full bg-electric/15 blur-[140px]" />
        <div className="grain" />
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-col items-center px-5 text-center sm:px-8">
        <p data-reveal className="inline-flex items-center gap-2.5 text-xs font-medium uppercase tracking-[.14em] text-glow sm:text-[13px]">
          <span className="size-2 shrink-0 rounded-full bg-glow" />
          Solo para negocios de pintura e impermeabilización
        </p>

        <Split
          as="h1"
          now
          text="Tú pintas casas. Nosotros te ayudamos a conseguir *más clientes.*"
          className="display mt-5 max-w-[22ch] text-[clamp(2.1rem,4.7vw,4rem)] !leading-[1.04]"
        />

        <a data-reveal href="#video" className="mt-7 inline-flex min-h-11 items-center gap-2.5 rounded-full border border-electric/50 bg-electric/15 px-5 text-sm font-semibold text-white/90">
          <span className="size-1.5 rounded-full bg-glow" />
          Mira este video antes de agendar · {media.vsl.minutes}
        </a>

        <div id="video" data-reveal="scale" className="mt-6 w-full max-w-5xl scroll-mt-28">
          <VslPlayer />
        </div>

        <div data-reveal className="mt-11 flex w-full flex-col justify-center gap-3 sm:flex-row">
          <a href="#agenda" className="btn btn-primary">
            Agenda tu asesoría gratuita
            <ArrowRight className="size-[18px]" aria-hidden />
          </a>
          <WhatsAppLink location="hero" />
        </div>

        <ul data-reveal className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm text-white/60">
          <li className="flex items-center gap-2"><Target className="size-4 text-glow" aria-hidden /> Especialistas en pintura</li>
          <li className="flex items-center gap-2"><MapPinned className="size-4 text-glow" aria-hidden /> Campañas en tu zona</li>
          <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-glow" aria-hidden /> Reportes transparentes</li>
        </ul>
      </div>
    </section>
  );
}
