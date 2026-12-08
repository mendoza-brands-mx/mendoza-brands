"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2, Lock } from "lucide-react";
import { buttonClass, inputClass } from "./types";

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login") || m.includes("invalid credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("email not confirmed")) return "Tu correo todavía no está confirmado.";
  if (m.includes("rate limit") || m.includes("too many")) return "Demasiados intentos. Espera unos minutos.";
  if (m.includes("fetch") || m.includes("network")) return "No pudimos conectar con el servidor.";
  return "No pudimos iniciar sesión. Intenta de nuevo.";
}

export function LoginForm({ supabase }: { supabase: SupabaseClient }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (err) setError(translateAuthError(err.message));
    // Si entra, AdminApp recibe SIGNED_IN y verifica permisos.
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-8 shadow-[0_0_80px_-20px_rgba(37,99,255,0.45)]"
        aria-labelledby="login-title"
        noValidate
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563FF]/15">
          <Lock className="h-5 w-5 text-[#60A5FA]" aria-hidden />
        </div>
        <h1 id="login-title" className="mt-4 text-xl font-semibold">
          Panel CRM
        </h1>
        <p className="mt-1 text-sm text-[#9CA3AF]">Acceso solo para administradores.</p>

        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-sm text-[#9CA3AF]">
              Correo
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-sm text-[#9CA3AF]">
              Contraseña
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div aria-live="assertive" className="min-h-[1.5rem]">
          {error && (
            <p className="mt-3 text-sm text-red-300" role="alert">
              {error}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading || !email || !password}
          className={`${buttonClass} mt-3 w-full bg-[#2563FF] text-white hover:bg-[#2563FF]/90`}
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {loading ? "Entrando…" : "Iniciar sesión"}
        </button>
      </form>
    </main>
  );
}
