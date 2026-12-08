import { BadgeCheck, Clock, LineChart, Sparkles, Video } from "lucide-react";
import Split from "@/components/motion/Split";
import BookingWidget from "@/components/booking/BookingWidget";
import WhatsAppLink from "@/components/ui/WhatsAppLink";

const bullets = [
  { icon: Clock, text: "Reunión gratuita de 30 minutos" },
  { icon: LineChart, text: "Análisis inicial de tu negocio" },
  { icon: BadgeCheck, text: "Sin compromiso" },
  { icon: Sparkles, text: "Estrategia personalizada" },
  { icon: Video, text: "Reunión por videollamada" },
];

export default function Booking() {
  return (
    <section id="agenda" className="relative overflow-hidden py-24 sm:py-32" aria-labelledby="agenda-titulo">
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-electric/[.06] to-transparent" />
      <div className="pointer-events-none absolute left-1/2 top-24 -z-10 size-[700px] -translate-x-1/2 rounded-full bg-electric/15 blur-[140px]" />
      <span id="contacto" className="absolute top-0" aria-hidden />
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p data-reveal className="eyebrow justify-center">Asesoría gratuita</p>
          <Split
            id="agenda-titulo"
            text="Agenda una estrategia gratuita para hacer crecer tu *negocio de pintura.*"
            className="display mt-4 text-[clamp(2.1rem,4.2vw,3.7rem)]"
          />
          <p data-reveal className="lede mx-auto mt-6">
            Descubre cómo podemos ayudarte a generar más solicitudes de cotización y nuevas oportunidades de trabajo mediante
            publicidad digital especializada.
          </p>
          <ul data-reveal className="mt-8 flex flex-wrap justify-center gap-2.5">
            {bullets.map(({ icon: Icon, text }) => (
              <li key={text} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-1.5 text-sm text-white/80">
                <Icon className="size-4 text-glow" aria-hidden /> {text}
              </li>
            ))}
          </ul>
        </div>
        <div data-reveal="scale" className="mt-12">
          <BookingWidget />
        </div>
        <div data-reveal className="mt-8 text-center">
          <WhatsAppLink location="agenda">¿Prefieres hablar por WhatsApp?</WhatsAppLink>
        </div>
      </div>
    </section>
  );
}
