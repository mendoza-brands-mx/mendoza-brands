import { CalendarX2, HandCoins, MessageCircleOff, PhoneOff, TrendingDown, Users } from "lucide-react";
import Split from "@/components/motion/Split";
import { problems } from "@/content/copy";

const icons = [Users, CalendarX2, MessageCircleOff, TrendingDown, HandCoins, PhoneOff];

/** Sección clara ("pared recién pintada") para contraste editorial. */
export default function Problems() {
  return (
    <section className="relative overflow-hidden bg-[#F3F1EC] py-24 text-ink sm:py-32" aria-labelledby="problemas-titulo">
      <div className="pointer-events-none absolute -right-32 -top-32 size-[480px] rounded-full bg-electric/10 blur-3xl" />
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-end">
          <div>
            <p data-reveal className="eyebrow !text-electric">El problema</p>
            <Split
              id="problemas-titulo"
              text="¿Tu trabajo es excelente, pero no tienes *suficientes clientes?*"
              accent="glow"
              className="display mt-4 text-[clamp(2.3rem,5vw,4.4rem)] [&_.text-glow]:!text-electric"
            />
          </div>
          <p data-reveal className="max-w-lg text-lg leading-relaxed text-ink/65 lg:justify-self-end">
            La mayoría de los pintores que conocemos hacen un trabajo impecable. El problema casi nunca es la brocha: es que
            no existe un sistema constante para que nuevas personas los encuentren.
          </p>
        </div>

        <ul className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {problems.map((p, i) => {
            const Icon = icons[i];
            return (
              <li
                key={p.title}
                data-reveal
                className="group relative overflow-hidden rounded-3xl border border-ink/10 bg-white p-7 shadow-[0_1px_0_rgba(8,10,15,.04)] transition-all duration-500 ease-out-expo hover:-translate-y-1.5 hover:shadow-[0_30px_60px_-30px_rgba(8,10,15,.35)]"
              >
                <span className="absolute right-6 top-5 font-mono text-xs text-ink/30">0{i + 1}</span>
                <span className="grid size-12 place-items-center rounded-2xl bg-ink text-white transition-colors duration-500 group-hover:bg-electric">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-6 font-display text-xl font-bold tracking-tight">{p.title}</h3>
                <p className="mt-2 leading-relaxed text-ink/60">{p.body}</p>
                <span className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-electric transition-transform duration-700 ease-out-expo group-hover:scale-x-100" />
              </li>
            );
          })}
        </ul>

        <div data-reveal className="relative mt-16 overflow-hidden rounded-[2rem] bg-ink p-8 text-white sm:p-12">
          <div className="absolute -right-20 -top-20 size-72 rounded-full bg-electric/40 blur-3xl" />
          <p className="relative max-w-4xl font-display text-[clamp(1.6rem,3.2vw,2.6rem)] font-bold leading-[1.1] tracking-tight">
            No necesitas depender únicamente de las recomendaciones.{" "}
            <span className="text-glow">Necesitas un sistema para atraer nuevas oportunidades de trabajo.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
