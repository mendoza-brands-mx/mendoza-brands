"use client";

import { useRef, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, CalendarDays, Clock, Globe2, Loader2, Lock, Video } from "lucide-react";
import { BUDGET_RANGES, GOALS, SERVICE_TYPES } from "@/lib/booking-api";
import { withBase } from "@/config/paths";
import { fmtDateLong, fmtTime, tzLabel } from "./time";

export type FormFields = {
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string;
  goal: string;
  business_url: string;
};
export const emptyForm: FormFields = {
  full_name: "",
  company: "",
  email: "",
  phone: "",
  city: "",
  service_type: "",
  budget: "",
  goal: "",
  business_url: "",
};
const ORDER = ["full_name", "company", "email", "phone", "city", "service_type", "budget", "goal", "business_url", "consent"];

export default function BookingForm({
  slot,
  tz,
  duration,
  mode,
  values,
  setValues,
  consent,
  setConsent,
  errors,
  setErrors,
  sending,
  serverError,
  onBack,
  onSubmit,
  onFirstInput,
  honeypotRef,
}: {
  slot: string;
  tz: string;
  duration: number;
  mode: string;
  values: FormFields;
  setValues: (f: (p: FormFields) => FormFields) => void;
  consent: boolean;
  setConsent: (v: boolean) => void;
  errors: Record<string, string>;
  setErrors: (f: (p: Record<string, string>) => Record<string, string>) => void;
  sending: boolean;
  serverError: string;
  onBack: () => void;
  onSubmit: () => void;
  onFirstInput: () => void;
  honeypotRef: React.RefObject<HTMLInputElement | null>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const set = (k: keyof FormFields) => (e: { target: { value: string } }) => {
    setValues((p) => ({ ...p, [k]: e.target.value }));
    if (errors[k]) setErrors((p) => ({ ...p, [k]: "" }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
    // enfocar el primer error tras validar
    requestAnimationFrame(() => {
      const first = ORDER.find((k) => formRef.current?.querySelector(`[name="${k}"][aria-invalid="true"]`));
      if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    });
  };

  const base =
    "w-full rounded-xl border bg-white/[.04] px-4 py-3 text-[15px] text-white placeholder:text-white/30 transition-colors focus:border-glow focus:bg-white/[.06] focus:outline-none";
  const cls = (k: string) => `${base} ${errors[k] ? "border-red-400/70" : "border-white/12"}`;
  const aria = (k: string) => ({ "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `bk-${k}-err` : undefined });
  const Err = ({ k }: { k: string }) => (errors[k] ? <p id={`bk-${k}-err`} className="mt-1.5 text-xs text-red-300">{errors[k]}</p> : null);
  const L = ({ id, children }: { id: string; children: React.ReactNode }) => (
    <label htmlFor={`bk-${id}`} className="mb-1.5 block text-sm text-white/80">{children}</label>
  );

  return (
    <form ref={formRef} onSubmit={submit} onFocus={onFirstInput} noValidate aria-label="Datos para confirmar tu asesoría">
      <button type="button" onClick={onBack} className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/12 px-3.5 py-2 text-sm text-white/75 transition hover:border-glow/60 hover:text-white">
        <ArrowLeft className="size-4" aria-hidden /> Cambiar fecha u hora
      </button>

      {/* Resumen */}
      <div className="mb-6 grid gap-3 rounded-2xl border border-electric/30 bg-electric/[.08] p-4 sm:grid-cols-2">
        <p className="flex items-center gap-2.5 text-sm"><CalendarDays className="size-4 shrink-0 text-glow" aria-hidden /> {fmtDateLong(slot, tz)}</p>
        <p className="flex items-center gap-2.5 text-sm"><Clock className="size-4 shrink-0 text-glow" aria-hidden /> {fmtTime(slot, tz)} · {duration} min</p>
        <p className="flex items-center gap-2.5 text-sm"><Globe2 className="size-4 shrink-0 text-glow" aria-hidden /> {tzLabel(tz)}</p>
        <p className="flex items-center gap-2.5 text-sm"><Video className="size-4 shrink-0 text-glow" aria-hidden /> {mode}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <L id="full_name">Nombre completo *</L>
          <input id="bk-full_name" name="full_name" autoComplete="name" value={values.full_name} onChange={set("full_name")} className={cls("full_name")} {...aria("full_name")} />
          <Err k="full_name" />
        </div>
        <div>
          <L id="company">Nombre de la empresa *</L>
          <input id="bk-company" name="company" autoComplete="organization" value={values.company} onChange={set("company")} className={cls("company")} {...aria("company")} />
          <Err k="company" />
        </div>
        <div>
          <L id="email">Correo electrónico *</L>
          <input id="bk-email" name="email" type="email" inputMode="email" autoComplete="email" value={values.email} onChange={set("email")} className={cls("email")} {...aria("email")} />
          <Err k="email" />
        </div>
        <div>
          <L id="phone">Número de WhatsApp *</L>
          <input id="bk-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10 dígitos" value={values.phone} onChange={set("phone")} className={cls("phone")} {...aria("phone")} />
          <Err k="phone" />
        </div>
        <div>
          <L id="city">Ciudad o zona donde trabajas *</L>
          <input id="bk-city" name="city" autoComplete="address-level2" value={values.city} onChange={set("city")} className={cls("city")} {...aria("city")} />
          <Err k="city" />
        </div>
        <div>
          <L id="service_type">Tipo de servicios de pintura *</L>
          <select id="bk-service_type" name="service_type" value={values.service_type} onChange={set("service_type")} className={`${cls("service_type")} [&>option]:bg-ink`} {...aria("service_type")}>
            <option value="">Selecciona una opción</option>
            {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <Err k="service_type" />
        </div>
        <div>
          <L id="budget">Presupuesto mensual para publicidad <span className="text-white/40">(opcional)</span></L>
          <select id="bk-budget" name="budget" value={values.budget} onChange={set("budget")} className={`${cls("budget")} [&>option]:bg-ink`} {...aria("budget")}>
            <option value="">Prefiero no decirlo</option>
            {BUDGET_RANGES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
          </select>
          <Err k="budget" />
        </div>
        <div>
          <L id="goal">Tu principal objetivo comercial <span className="text-white/40">(opcional)</span></L>
          <select id="bk-goal" name="goal" value={values.goal} onChange={set("goal")} className={`${cls("goal")} [&>option]:bg-ink`} {...aria("goal")}>
            <option value="">Selecciona una opción</option>
            {GOALS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
          <Err k="goal" />
        </div>
        <div className="sm:col-span-2">
          <L id="business_url">Página web o redes sociales del negocio <span className="text-white/40">(opcional)</span></L>
          <input id="bk-business_url" name="business_url" placeholder="https://… o @tunegocio" value={values.business_url} onChange={set("business_url")} className={cls("business_url")} {...aria("business_url")} />
          <Err k="business_url" />
        </div>
      </div>

      {/* Trampa anti-spam */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="bk-hp">No llenar</label>
        <input ref={honeypotRef} id="bk-hp" name="hp" tabIndex={-1} autoComplete="off" />
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm text-white/70">
        <input
          type="checkbox"
          name="consent"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            if (errors.consent) setErrors((p) => ({ ...p, consent: "" }));
          }}
          className="mt-0.5 size-5 shrink-0 accent-electric"
          {...aria("consent")}
        />
        <span>
          Acepto el <a href={withBase("/aviso-de-privacidad/")} target="_blank" className="text-glow underline underline-offset-2">aviso de privacidad</a> y
          autorizo recibir comunicaciones relacionadas con mi reserva (confirmación y recordatorios por correo o WhatsApp). *
        </span>
      </label>
      <Err k="consent" />

      {serverError && (
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-100">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{serverError}</p>
        </div>
      )}

      <button type="submit" disabled={sending} className="btn btn-primary mt-6 w-full disabled:cursor-wait disabled:opacity-70">
        {sending ? (<><Loader2 className="size-5 animate-spin" aria-hidden /> Confirmando…</>) : "Confirmar mi asesoría gratuita"}
      </button>
      <p className="mt-3 flex items-center justify-center gap-2 text-xs text-white/40">
        <Lock className="size-3.5" aria-hidden /> Tus datos se guardan de forma segura y nunca se venden.
      </p>
    </form>
  );
}
