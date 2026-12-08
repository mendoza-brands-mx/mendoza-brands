const items = [
  "Fachadas",
  "Interiores",
  "Impermeabilización",
  "Locales comerciales",
  "Departamentos",
  "Bodegas y naves",
  "Remodelación",
  "Acabados especiales",
  "Oficinas",
  "Condominios",
];

export default function Marquee() {
  const row = [...items, ...items];
  return (
    <div className="relative border-y border-white/8 bg-[#0a0d14] py-5" aria-label="Tipos de negocio de pintura con los que trabajamos">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-[#0a0d14] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-[#0a0d14] to-transparent" />
      <div className="overflow-hidden">
        <ul className="marquee-track flex w-max items-center gap-10 whitespace-nowrap">
          {row.map((t, i) => (
            <li key={i} className="flex items-center gap-10 font-display text-2xl font-bold tracking-tight text-white/80 sm:text-3xl" aria-hidden={i >= items.length}>
              {t}
              <svg viewBox="0 0 24 24" className="size-5 text-electric" aria-hidden>
                <path fill="currentColor" d="M12 2c1 4.5 3.5 7 8 8-4.5 1-7 3.5-8 8-1-4.5-3.5-7-8-8 4.5-1 7-3.5 8-8Z" />
              </svg>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
