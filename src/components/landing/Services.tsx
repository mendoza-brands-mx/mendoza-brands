import { ArrowRight, Check, Clapperboard, KanbanSquare, LayoutTemplate, Magnet, Megaphone, Search } from "lucide-react";
import Split from "@/components/motion/Split";
import { services, type Service } from "@/content/services";
import { withBase } from "@/config/paths";

const iconMap: Record<Service["icon"], typeof Megaphone> = {
  megaphone: Megaphone,
  magnet: Magnet,
  clapperboard: Clapperboard,
  search: Search,
  layout: LayoutTemplate,
  kanban: KanbanSquare,
};

export default function Services() {
  const active = services.filter((s) => s.enabled);
  if (active.length === 0) return null;

  return (
    <section id="servicios" className="relative py-24 sm:py-32" aria-labelledby="servicios-titulo">
      <div className="pointer-events-none absolute left-1/2 top-0 h-px w-2/3 -translate-x-1/2 bg-gradient-to-r from-transparent via-glow/40 to-transparent" />
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-3xl">
          <p data-reveal className="eyebrow">Servicios</p>
          <Split
            id="servicios-titulo"
            text="Todo lo que necesitas para hacer crecer tu *negocio de pintura.*"
            className="display mt-4 text-[clamp(2.3rem,5vw,4.4rem)]"
          />
          <p data-reveal className="lede mt-6 max-w-2xl">
            Un solo equipo que entiende tu oficio: desde el anuncio que alguien ve en su celular hasta el momento en que te
            pide una cotización.
          </p>
        </div>

        <ul className="mt-16 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {active.map((s, i) => {
            const Icon = iconMap[s.icon];
            return (
              <li
                key={s.id}
                data-reveal
                className={`panel spot group flex flex-col p-7 transition-[border-color,transform] duration-500 hover:-translate-y-1 hover:border-electric/40 ${
                  i === 0 ? "lg:row-span-2 lg:justify-between" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-electric to-glow/70 shadow-[0_10px_30px_-10px_var(--c-electric)] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="font-mono text-xs text-white/30">/{String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <h3 className="mt-7 font-display text-2xl font-bold tracking-tight">{s.title}</h3>
                  <p className="mt-3 leading-relaxed text-muted">{s.description}</p>
                </div>
                {i === 0 && <AdMock />}
                <ul className="mt-6 space-y-2 border-t border-white/8 pt-5 text-sm text-white/75">
                  {s.bullets.map((b) => (
                    <li key={b} className="flex items-center gap-2.5">
                      <Check className="size-4 shrink-0 text-glow" aria-hidden />
                      {b}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
        <div data-reveal className="mt-12 text-center">
          <a href="#agenda" className="btn btn-primary">
            Descubre cómo podemos ayudarte <ArrowRight className="size-[18px]" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}

/** Mini maqueta de anuncio social dentro de la tarjeta destacada. */
function AdMock() {
  return (
    <div className="relative mx-auto mt-8 hidden w-full max-w-[260px] lg:block" aria-hidden>
      <div className="rounded-2xl border border-white/10 bg-[#10151f] p-3 shadow-2xl transition-transform duration-700 ease-out-expo group-hover:-translate-y-2 group-hover:rotate-[-1.5deg]">
        <div className="flex items-center gap-2">
          <span className="size-6 rounded-full bg-gradient-to-br from-electric to-glow" />
          <div className="leading-tight">
            <p className="text-[11px] font-semibold">Pinturas Tu Negocio</p>
            <p className="text-[9px] text-white/40">Publicidad · Ejemplo</p>
          </div>
        </div>
        <div className="mt-2.5 grid aspect-[4/3] grid-cols-2 overflow-hidden rounded-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/media/casa-antes.svg")} alt="" className="size-full object-cover" loading="lazy" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/media/casa-despues.svg")} alt="" className="size-full object-cover" loading="lazy" />
        </div>
        <p className="mt-2 text-[11px] font-semibold">¿Tu fachada necesita una renovación?</p>
        <div className="mt-2 flex items-center justify-between rounded-md bg-white/5 px-2 py-1.5">
          <span className="text-[9px] text-white/50">Cotización sin costo</span>
          <span className="rounded bg-electric px-2 py-0.5 text-[9px] font-semibold">Solicitar</span>
        </div>
      </div>
    </div>
  );
}
