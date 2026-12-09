import type { ElementType, ReactNode } from "react";

/**
 * Título que se anima palabra por palabra.
 * Marca las palabras destacadas con asteriscos: "Más *clientes*".
 * `accent="brush"` pinta una pincelada azul detrás; `accent="glow"` las colorea.
 */
export default function Split({
  as: Tag = "h2",
  text,
  className = "",
  accent = "glow",
  now = false,
  id,
}: {
  as?: ElementType;
  text: string;
  className?: string;
  accent?: "glow" | "brush";
  now?: boolean;
  id?: string;
}) {
  const parts = text.split("*");
  const nodes: ReactNode[] = [];
  parts.forEach((part, pi) => {
    const isAccent = pi % 2 === 1;
    const words = part.split(/\s+/).filter(Boolean);
    const rendered = words.map((w, wi) => (
      <span key={`${pi}-${wi}`} className="w inline-block overflow-hidden pb-[0.1em] pt-[0.18em] align-bottom -mb-[0.1em] -mt-[0.18em]">
        <span className={`inline-block ${isAccent && accent === "glow" ? "text-glow" : ""}`}>{w}</span>
      </span>
    ));
    const withSpaces = rendered.flatMap((n, i) => (i < rendered.length - 1 ? [n, " "] : [n]));
    if (isAccent && accent === "brush") {
      nodes.push(
        <span key={`b${pi}`} className="brush">
          {withSpaces}
        </span>,
      );
    } else nodes.push(...withSpaces);
    if (pi < parts.length - 1) nodes.push(" ");
  });

  return (
    <Tag id={id} className={className} data-split="" {...(now ? { "data-split-now": "" } : {})} aria-label={text.replace(/\*/g, "")}>
      <span aria-hidden>{nodes}</span>
    </Tag>
  );
}
