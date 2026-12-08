"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import Logo from "@/components/ui/Logo";
import { navLinks } from "@/config/site";
import WhatsAppLink from "@/components/ui/WhatsAppLink";

export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("#inicio");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    // Resalta la sección visible
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(`#${e.target.id}`)),
      { rootMargin: "-45% 0px -50% 0px" },
    );
    navLinks.forEach((l) => {
      const el = document.querySelector(l.href);
      if (el) io.observe(el);
    });
    return () => {
      window.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded-lg focus:bg-electric focus:px-4 focus:py-2">
        Saltar al contenido
      </a>
      <nav
        aria-label="Principal"
        className={`mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 rounded-2xl px-4 transition-all duration-500 sm:px-5 ${
          scrolled ? "border border-white/10 bg-[#0b0e15]/75 shadow-[0_10px_40px_-20px_rgba(0,0,0,.8)] backdrop-blur-xl" : "border border-transparent"
        }`}
      >
        <a href="#inicio" aria-label="Ir al inicio" className="shrink-0">
          <Logo />
        </a>

        <ul className="hidden items-center gap-0.5 xl:flex">
          {navLinks.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                aria-current={active === l.href ? "true" : undefined}
                className={`relative whitespace-nowrap rounded-full px-3 py-2 text-sm transition-colors ${
                  active === l.href ? "text-white" : "text-white/60 hover:text-white"
                }`}
              >
                {l.label}
                {active === l.href && <span className="absolute inset-x-3.5 -bottom-0.5 h-px bg-gradient-to-r from-transparent via-glow to-transparent" />}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <a href="#diagnostico" className="btn btn-primary hidden !min-h-11 !px-5 whitespace-nowrap text-sm sm:inline-flex">
            Solicitar diagnóstico gratuito
            <ArrowRight className="size-4" aria-hidden />
          </a>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="grid size-11 place-items-center rounded-xl border border-white/10 bg-white/5 xl:hidden"
            aria-label="Abrir menú"
            aria-expanded={open}
            aria-controls="menu-movil"
          >
            <Menu className="size-5" />
          </button>
        </div>
      </nav>

      {/* Menú móvil */}
      <div
        id="menu-movil"
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        className={`fixed inset-0 z-[60] flex flex-col bg-ink/97 px-6 pb-8 pt-6 backdrop-blur-xl transition-all duration-500 xl:hidden ${
          open ? "visible opacity-100" : "invisible opacity-0"
        }`}
      >
        <div className="flex items-center justify-between">
          <Logo />
          <button type="button" onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-xl border border-white/10" aria-label="Cerrar menú">
            <X className="size-5" />
          </button>
        </div>
        <ul className="mt-12 space-y-1">
          {navLinks.map((l, i) => (
            <li
              key={l.href}
              style={{ transitionDelay: open ? `${80 + i * 50}ms` : "0ms" }}
              className={`transition-all duration-500 ${open ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`}
            >
              <a href={l.href} onClick={() => setOpen(false)} className="display block py-2.5 text-4xl">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-auto grid gap-3">
          <a href="#diagnostico" onClick={() => setOpen(false)} className="btn btn-primary w-full">
            Solicitar diagnóstico gratuito
          </a>
          <WhatsAppLink location="menu_movil" className="btn btn-ghost w-full" />
        </div>
      </div>
    </header>
  );
}
