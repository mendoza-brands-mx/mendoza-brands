import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Logo from "@/components/ui/Logo";
import { withBase } from "@/config/paths";
import ManageBooking from "@/components/booking/ManageBooking";

export const metadata: Metadata = {
  title: "Gestionar mi reunión",
  description: "Reprograma o cancela tu asesoría gratuita.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/10">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <a href={withBase("/")} aria-label="Volver al inicio"><Logo /></a>
          <a href={withBase("/")} className="flex items-center gap-2 text-sm text-white/60 hover:text-white">
            <ArrowLeft className="size-4" aria-hidden /> Volver al sitio
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-12 sm:py-16">
        <ManageBooking />
      </main>
    </div>
  );
}
