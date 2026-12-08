import { Heart, MessageCircle, Play, Send } from "lucide-react";
import Split from "@/components/motion/Split";
import BeforeAfter from "./BeforeAfter";
import { media } from "@/content/media";

export default function AdsShowcase() {
  return (
    <section className="relative overflow-hidden py-24 sm:py-32" aria-labelledby="demo-titulo">
      <div className="pointer-events-none absolute -left-40 top-1/3 size-[560px] rounded-full bg-electric/12 blur-[130px]" />
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-3xl">
            <p data-reveal className="eyebrow">Demostración de publicidad</p>
            <Split id="demo-titulo" text="Anuncios que muestran *la calidad de tu trabajo.*" className="display mt-4 text-[clamp(2.3rem,5vw,4.4rem)]" />
          </div>
          <p data-reveal className="lede max-w-md">
            Una transformación bien mostrada vende más que mil palabras. Así se ven las piezas que producimos para negocios de
            pintura.
          </p>
        </div>

        {/* Comparador */}
        <div data-reveal="scale" className="mt-14">
          <BeforeAfter {...media.beforeAfter} />
        </div>

        {/* Anuncios 9:16 + ejemplo de solicitud */}
        <div className="mt-20 grid items-center gap-10 lg:grid-cols-[1.4fr_.9fr]">
          <ul className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 [scrollbar-width:none] sm:justify-center lg:justify-start">
            {media.ads.map((ad, i) => (
              <li
                key={ad.src}
                data-reveal
                className={`w-[220px] shrink-0 snap-center sm:w-[230px] ${i === 1 ? "lg:-translate-y-8" : ""}`}
              >
                <Phone ad={ad} />
              </li>
            ))}
          </ul>

          <div data-reveal className="space-y-5">
            <QuoteRequestCard />
            <div className="grid grid-cols-3 gap-3">
              {media.gallery.map((g) => (
                <figure key={g.src} className="group overflow-hidden rounded-2xl border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.src} alt={g.alt} loading="lazy" className="aspect-square w-full object-cover transition-transform duration-700 ease-out-expo group-hover:scale-110" />
                </figure>
              ))}
            </div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">
              Piezas e imágenes ilustrativas · reemplazables en src/content/media.ts
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Phone({ ad }: { ad: (typeof media.ads)[number] }) {
  return (
    <div className="group relative rounded-[2.2rem] border border-white/15 bg-[#0c1018] p-2 shadow-[0_40px_80px_-40px_rgba(37,99,255,.5)] transition-transform duration-700 ease-out-expo hover:-translate-y-2">
      <div className="relative aspect-[9/16] overflow-hidden rounded-[1.7rem] bg-[#141a26]">
        {ad.type === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ad.src} alt={`${ad.label}: ${ad.caption}`} loading="lazy" className="absolute inset-0 size-full object-cover" />
        ) : (
          <video src={ad.src} muted loop playsInline preload="none" className="absolute inset-0 size-full object-cover" aria-label={`${ad.label}: ${ad.caption}`} />
        )}
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/60 to-transparent p-3">
          <span className="size-6 rounded-full bg-gradient-to-br from-electric to-glow ring-2 ring-white/70" />
          <span className="text-[11px] font-semibold">Tu negocio</span>
          <span className="ml-auto rounded bg-white/15 px-1.5 py-0.5 text-[9px] backdrop-blur">Publicidad</span>
        </div>
        <span className="absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/15 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
          <Play className="size-5 fill-white" aria-hidden />
        </span>
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
          <p className="text-[12px] font-semibold leading-snug">{ad.caption}</p>
          <span className="mt-2 block rounded-md bg-electric py-1.5 text-center text-[11px] font-semibold">Solicitar cotización</span>
        </div>
        <div className="absolute bottom-24 right-2 flex flex-col items-center gap-3 text-white/90" aria-hidden>
          <Heart className="size-5" /> <MessageCircle className="size-5" /> <Send className="size-5" />
        </div>
      </div>
      <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-wider text-white/50">{ad.label}</p>
    </div>
  );
}

function QuoteRequestCard() {
  const rows = [
    ["Tipo de trabajo", "Fachada · casa de 2 pisos"],
    ["Superficie aproximada", "120 m²"],
    ["¿Cuándo lo necesita?", "En las próximas 2 semanas"],
    ["Zona", "Dentro de tu radio de servicio"],
  ];
  return (
    <div className="panel spot p-6">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg font-bold">Nueva solicitud de cotización</p>
        <span className="rounded-full border border-white/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white/50">Ejemplo</span>
      </div>
      <dl className="mt-4 divide-y divide-white/8 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="text-white/50">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex gap-2 text-xs">
        <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-300">Enviado a tu WhatsApp</span>
        <span className="rounded-full bg-electric/15 px-3 py-1 text-glow">Registrado en el CRM</span>
      </div>
    </div>
  );
}
