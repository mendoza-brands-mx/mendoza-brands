import { site } from "@/config/site";

/** ⚠ PROVISIONAL — logotipo tipográfico. Sustitúyelo por tu SVG cuando lo tengas. */
export default function Logo({ className = "" }: { className?: string }) {
  const [first, ...rest] = site.name.split(" ");
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <defs>
          <linearGradient id="lg-logo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--c-glow)" />
            <stop offset="1" stopColor="var(--c-electric)" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#lg-logo)" />
        {/* rodillo de pintura */}
        <rect x="7" y="8" width="15" height="6" rx="2.2" fill="#fff" />
        <path d="M22 11h2.5a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 1-1.5 1.5H16v3" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <rect x="14" y="20" width="4" height="6" rx="1.4" fill="#fff" />
      </svg>
      <span className="font-display text-[1.15rem] font-extrabold tracking-tight">
        {first}
        {rest.length > 0 && <span className="text-glow"> {rest.join(" ")}</span>}
      </span>
    </span>
  );
}
