import { site } from "@/config/site";
import { withBase } from "@/config/paths";

export default function Logo({ className = "" }: { className?: string }) {
  // El nombre es una sola palabra: se destaca la última parte con el azul de la marca.
  const cut = site.name.indexOf("contractors");
  const [a, b] = cut > 0 ? [site.name.slice(0, cut), site.name.slice(cut)] : [site.name, ""];
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img src={withBase("/favicon.png")} alt="" width={44} height={44} className="size-11 shrink-0" />
      <span className="font-display text-[1.05rem] font-extrabold tracking-tight sm:text-[1.15rem]">
        {a}
        {b && <span className="text-glow">{b}</span>}
      </span>
    </span>
  );
}
