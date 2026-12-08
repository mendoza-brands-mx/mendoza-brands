import { ClipboardCheck, Map, Radar, Wallet } from "lucide-react";
import Split from "@/components/motion/Split";
import DiagnosticForm from "./DiagnosticForm";
import WhatsAppLink from "@/components/ui/WhatsAppLink";

const includes = [
  { icon: Radar, title: "Revisión de tu presencia digital", body: "Google, Facebook, Instagram y cómo te ve hoy un cliente potencial." },
  { icon: Map, title: "Análisis de tu zona y competencia", body: "Quién se anuncia en tu ciudad y qué oportunidades están libres." },
  { icon: Wallet, title: "Propuesta de inversión prudente", body: "Un presupuesto inicial realista según los trabajos que puedes atender." },
  { icon: ClipboardCheck, title: "Plan de acción claro", body: "Qué haríamos primero y qué puedes mejorar tú mismo, aunque no nos contrates." },
];

export default function Diagnostic() {
  return (
    <section id="diagnostico" className="relative overflow-hidden py-24 sm:py-32" aria-labelledby="diagnostico-titulo">
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-transparent via-electric/[.06] to-transparent" />
      <div className="pointer-events-none absolute left-1/2 top-24 -z-10 size-[700px] -translate-x-1/2 rounded-full bg-electric/15 blur-[140px]" />
      <div id="contacto" className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[.9fr_1.1fr] lg:gap-16">
        <div>
          <p data-reveal className="eyebrow">Diagnóstico gratuito</p>
          <Split
            id="diagnostico-titulo"
            text="Descubre cómo podemos ayudarte a conseguir más clientes para tu *negocio de pintura.*"
            className="display mt-4 text-[clamp(2.1rem,4.2vw,3.7rem)]"
          />
          <p data-reveal className="lede mt-6">
            Una evaluación inicial sin costo ni compromiso. Revisamos tu negocio y te decimos con honestidad si la publicidad
            digital tiene sentido para ti ahora.
          </p>
          <ul className="mt-10 space-y-5">
            {includes.map(({ icon: Icon, title, body }) => (
              <li key={title} data-reveal className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-electric/30 bg-electric/10 text-glow">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
          <div data-reveal className="mt-10">
            <WhatsAppLink location="diagnostico">Prefiero hablar por WhatsApp</WhatsAppLink>
          </div>
        </div>
        <div data-reveal="scale">
          <DiagnosticForm />
        </div>
      </div>
    </section>
  );
}
