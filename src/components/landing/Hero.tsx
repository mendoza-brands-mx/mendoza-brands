import { ArrowRight, MapPinned, ShieldCheck, Target } from "lucide-react";
import Split from "@/components/motion/Split";
import WhatsAppLink from "@/components/ui/WhatsAppLink";
import HeroMedia from "./HeroMedia";
import LeadFeed from "./LeadFeed";
import { media } from "@/content/media";

export default function Hero() {
  return (
    <section id="inicio" className="relative isolate flex min-h-[100svh] items-end overflow-hidden pb-14 pt-28 sm:pb-20 lg:items-center lg:pt-24">
      {/* Fondo audiovisual */}
      <div className="absolute inset-0 -z-10">
        <div className="absolute inset-0 scale-105" data-parallax="8">
          <HeroMedia />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/30 max-lg:bg-gradient-to-t max-lg:via-ink/80" />
        <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-ink to-transparent" />
        <div className="absolute -left-40 top-1/4 size-[620px] rounded-full bg-electric/25 blur-[140px]" />
        <div className="grid-bg absolute inset-0 opacity-40" />
        <div className="grain" />
      </div>

      <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.35fr_.65fr]">
        <div>
          <p data-reveal className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3.5 py-1.5 text-xs text-white/75 backdrop-blur">
            <span className="size-1.5 rounded-full bg-glow" />
            Agencia de marketing solo para negocios de pintura
          </p>

          <Split
            as="h1"
            now
            accent="brush"
            text="Tú pintas casas. Nosotros te ayudamos a conseguir *más clientes.*"
            className="display max-w-[15ch] text-[clamp(2.7rem,7.2vw,6.6rem)] uppercase"
          />

          <p data-reveal className="lede mt-7 max-w-xl">
            Somos una agencia de marketing especializada en negocios de pintura. Creamos campañas publicitarias diseñadas
            para conectar tu negocio con personas que buscan servicios como los tuyos.
          </p>

          <div data-reveal className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a href="#diagnostico" className="btn btn-primary">
              Quiero conseguir más clientes
              <ArrowRight className="size-[18px]" aria-hidden />
            </a>
            <WhatsAppLink location="hero" />
          </div>

          <LeadFeed compact className="mt-8 lg:hidden" />

          <ul data-reveal className="mt-8 lg:mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/60">
            <li className="flex items-center gap-2"><Target className="size-4 text-glow" aria-hidden /> Especialistas en pintura</li>
            <li className="flex items-center gap-2"><MapPinned className="size-4 text-glow" aria-hidden /> Campañas en tu zona</li>
            <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-glow" aria-hidden /> Reportes transparentes</li>
          </ul>
        </div>

        <div data-reveal="scale" className="relative hidden lg:block">
          <div className="absolute -inset-6 rounded-[2rem] bg-electric/10 blur-2xl" />
          <div className="relative rounded-[1.75rem] border border-white/10 bg-ink/40 p-5 backdrop-blur-xl">
            <LeadFeed />
            <div className="mt-2 rounded-2xl border border-white/10 bg-white/[.03] p-4">
              <div className="flex items-center justify-between text-xs text-white/50">
                <span>Campaña · Fachadas</span>
                <span className="flex items-center gap-1.5 text-emerald-400"><span className="size-1.5 rounded-full bg-emerald-400" />Activa</span>
              </div>
              <div className="mt-3 flex items-end gap-1.5" aria-hidden>
                {[28, 40, 34, 52, 46, 64, 58, 78, 70, 92].map((h, i) => (
                  <span key={i} className="flex-1 rounded-sm bg-gradient-to-t from-electric/40 to-glow" style={{ height: `${h * 0.5}px` }} />
                ))}
              </div>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-white/35">Ejemplo ilustrativo · no son datos reales</p>
            </div>
          </div>
        </div>
      </div>

      {media.hero.isExample && (
        <p className="absolute bottom-3 right-4 font-mono text-[10px] uppercase tracking-wider text-white/30">
          Antes → después · ilustración de ejemplo
        </p>
      )}
    </section>
  );
}
