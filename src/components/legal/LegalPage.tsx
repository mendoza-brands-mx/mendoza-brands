import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import Logo from "@/components/ui/Logo";
import { withBase } from "@/config/paths";

export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/10">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <a href={withBase("/")} aria-label="Volver al inicio"><Logo /></a>
          <a href={withBase("/")} className="flex items-center gap-2 text-sm text-white/60 hover:text-white">
            <ArrowLeft className="size-4" aria-hidden /> Volver
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-16">
        <div role="note" className="mb-10 rounded-xl border border-amber-400/30 bg-amber-400/[.07] p-4 text-sm text-amber-100/90">
          ⚠ Documento provisional. Complétalo con los datos legales de tu empresa y revísalo con un abogado antes de publicar.
        </div>
        <h1 className="display text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-white/40">Última actualización: {updated}</p>
        <div className="mt-10 space-y-6 leading-relaxed text-white/75 [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">
          {children}
        </div>
      </main>
    </div>
  );
}
