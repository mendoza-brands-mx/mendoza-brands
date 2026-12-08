"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Database, Loader2, LogOut, ShieldAlert } from "lucide-react";
import { getSupabaseBrowser, missingSupabaseEnv } from "@/lib/supabase-browser";
import { LoginForm } from "./LoginForm";
import { AdminTabs } from "./AdminTabs";
import { buttonClass } from "./types";

type Phase = "loading" | "signed-out" | "checking" | "admin" | "no-access" | "error";

export function AdminApp() {
  const supabase = getSupabaseBrowser();
  const [phase, setPhase] = useState<Phase>(supabase ? "loading" : "error");
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkAdmin = useCallback(
    async (s: Session | null) => {
      setSession(s);
      if (!supabase || !s) {
        setPhase("signed-out");
        return;
      }
      setPhase("checking");
      const { data, error: err } = await supabase
        .from("admin_users")
        .select("user_id")
        .eq("user_id", s.user.id)
        .maybeSingle();
      if (err) {
        setError("No pudimos verificar tus permisos. ¿Ejecutaste la migración SQL?");
        setPhase("error");
        return;
      }
      setPhase(data ? "admin" : "no-access");
    },
    [supabase],
  );

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) void checkAdmin(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (!active) return;
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void checkAdmin(s);
      else if (s) setSession(s);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, checkAdmin]);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    setSession(null);
    setPhase("signed-out");
  }, [supabase]);

  return (
    <div className="min-h-screen bg-[#080A0F] text-white antialiased">
      {!supabase ? (
        <NotConfigured />
      ) : phase === "loading" || phase === "checking" ? (
        <Centered>
          <Loader2 className="h-6 w-6 animate-spin text-[#60A5FA]" aria-hidden />
          <p className="mt-3 text-sm text-[#9CA3AF]" role="status">
            Cargando panel…
          </p>
        </Centered>
      ) : phase === "signed-out" ? (
        <LoginForm supabase={supabase} />
      ) : phase === "no-access" ? (
        <Centered>
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-amber-300" aria-hidden />
            <h1 className="mt-4 text-xl font-semibold">Sin acceso</h1>
            <p className="mt-2 text-sm text-[#9CA3AF]">
              La cuenta <strong className="text-white">{session?.user.email}</strong> no tiene permisos de
              administrador. Pide que la agreguen a la tabla <code>admin_users</code>.
            </p>
            <button type="button" onClick={signOut} className={`${buttonClass} mt-6 border border-white/10 hover:bg-white/5`}>
              <LogOut className="h-4 w-4" aria-hidden /> Cerrar sesión
            </button>
          </div>
        </Centered>
      ) : phase === "error" ? (
        <Centered>
          <div className="w-full max-w-md rounded-2xl border border-red-400/30 bg-red-400/5 p-8 text-center" role="alert">
            <h1 className="text-lg font-semibold">Error</h1>
            <p className="mt-2 text-sm text-[#9CA3AF]">{error}</p>
            <button type="button" onClick={signOut} className={`${buttonClass} mt-6 border border-white/10 hover:bg-white/5`}>
              Volver a iniciar sesión
            </button>
          </div>
        </Centered>
      ) : (
        <AdminTabs supabase={supabase} email={session?.user.email ?? ""} onSignOut={signOut} />
      )}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">{children}</main>;
}

function NotConfigured() {
  const missing = missingSupabaseEnv();
  return (
    <Centered>
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/[0.03] p-8">
        <Database className="h-10 w-10 text-[#60A5FA]" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">El panel todavía no está conectado a Supabase</h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">
          Faltan estas variables de entorno al compilar el sitio (archivo <code>.env.local</code> o variables del
          hosting de build):
        </p>
        <ul className="mt-4 space-y-2">
          {missing.map((m) => (
            <li key={m} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-sm text-[#60A5FA]">
              {m}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-[#9CA3AF]">
          Las encuentras en Supabase → Project Settings → API. Después vuelve a ejecutar <code>npm run build</code> y
          sube la carpeta <code>out/</code>. Guía completa: <code>docs/BACKEND.md</code>.
        </p>
      </div>
    </Centered>
  );
}
