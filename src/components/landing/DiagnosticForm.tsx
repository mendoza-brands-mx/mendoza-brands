"use client";

import { useRef, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Lock } from "lucide-react";
import { BUDGET_RANGES, SERVICE_TYPES, submitLead, validateLead, type LeadInput } from "@/lib/leads-api";
import { getAttribution } from "@/lib/attribution";
import { track } from "@/lib/tracking";
import WhatsAppLink from "@/components/ui/WhatsAppLink";
import { withBase } from "@/config/paths";

type Fields = {
  full_name: string;
  company: string;
  email: string;
  phone: string;
  city: string;
  service_type: string;
  budget: string;
  message: string;
};

const empty: Fields = { full_name: "", company: "", email: "", phone: "", city: "", service_type: "", budget: "", message: "" };
const ORDER: (keyof Fields | "consent")[] = ["full_name", "company", "email", "phone", "city", "service_type", "budget", "message", "consent"];

export default function DiagnosticForm() {
  const [f, setF] = useState<Fields>(empty);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "ok" | "error">("idle");
  const [serverMsg, setServerMsg] = useState("");
  const startedAt = useRef<number | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const onStart = () => {
    if (startedAt.current === null) {
      startedAt.current = Date.now();
      track.formStart();
    }
  };

  const set = (k: keyof Fields) => (e: { target: { value: string } }) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    if (errors[k]) setErrors((p) => ({ ...p, [k]: "" }));
  };

  const focusFirstError = (errs: Record<string, string>) => {
    const first = ORDER.find((k) => errs[k]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    const payload: LeadInput = {
      ...f,
      budget: f.budget || undefined,
      message: f.message || undefined,
      consent,
      website: honeypot.current?.value || "",
      started_at: startedAt.current ?? Date.now(),
      attribution: getAttribution(),
    };

    const v = validateLead(payload);
    if (!v.ok) {
      setErrors(v.errors);
      focusFirstError(v.errors);
      return;
    }

    setStatus("sending");
    setServerMsg("");
    const res = await submitLead(payload);
    if (res.ok) {
      setStatus("ok");
      // id vacío = envío descartado por el filtro anti-bot: no cuenta como conversión
      if (res.id) track.lead(res.id, { service_type: f.service_type, budget: f.budget || undefined });
    } else {
      setStatus("error");
      setServerMsg(res.error);
      if (res.errors) {
        setErrors(res.errors);
        focusFirstError(res.errors);
      }
    }
  }

  if (status === "ok") {
    return (
      <div role="status" className="panel flex min-h-[520px] flex-col items-center justify-center p-10 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
          <CheckCircle2 className="size-8" aria-hidden />
        </span>
        <h3 className="mt-6 font-display text-3xl font-bold tracking-tight">¡Solicitud recibida!</h3>
        <p className="mt-3 max-w-sm text-muted">
          Guardamos tus datos correctamente. Te contactaremos en horario laboral para agendar tu diagnóstico gratuito.
        </p>
        <WhatsAppLink location="form_exito" className="btn btn-ghost mt-8">
          ¿Prefieres escribirnos ya?
        </WhatsAppLink>
      </div>
    );
  }

  const field = "w-full rounded-xl border bg-white/[.04] px-4 py-3.5 text-[15px] text-white placeholder:text-white/30 transition-colors focus:border-glow focus:bg-white/[.06] focus:outline-none";
  const cls = (k: string) => `${field} ${errors[k] ? "border-red-400/70" : "border-white/12"}`;
  const Err = ({ k }: { k: string }) =>
    errors[k] ? (
      <p id={`${k}-err`} className="mt-1.5 text-xs text-red-300">
        {errors[k]}
      </p>
    ) : null;
  const aria = (k: string) => ({ "aria-invalid": !!errors[k] || undefined, "aria-describedby": errors[k] ? `${k}-err` : undefined });

  return (
    <form ref={formRef} onSubmit={onSubmit} onFocus={onStart} noValidate className="panel relative p-6 sm:p-8" aria-label="Solicitar diagnóstico gratuito">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="full_name" className="mb-1.5 block text-sm text-white/80">Nombre completo *</label>
          <input id="full_name" name="full_name" autoComplete="name" value={f.full_name} onChange={set("full_name")} className={cls("full_name")} {...aria("full_name")} />
          <Err k="full_name" />
        </div>
        <div>
          <label htmlFor="company" className="mb-1.5 block text-sm text-white/80">Nombre de la empresa *</label>
          <input id="company" name="company" autoComplete="organization" value={f.company} onChange={set("company")} className={cls("company")} {...aria("company")} />
          <Err k="company" />
        </div>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm text-white/80">Correo electrónico *</label>
          <input id="email" name="email" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={set("email")} className={cls("email")} {...aria("email")} />
          <Err k="email" />
        </div>
        <div>
          <label htmlFor="phone" className="mb-1.5 block text-sm text-white/80">Teléfono o WhatsApp *</label>
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="10 dígitos" value={f.phone} onChange={set("phone")} className={cls("phone")} {...aria("phone")} />
          <Err k="phone" />
        </div>
        <div>
          <label htmlFor="city" className="mb-1.5 block text-sm text-white/80">Ciudad *</label>
          <input id="city" name="city" autoComplete="address-level2" value={f.city} onChange={set("city")} className={cls("city")} {...aria("city")} />
          <Err k="city" />
        </div>
        <div>
          <label htmlFor="service_type" className="mb-1.5 block text-sm text-white/80">Tipo de servicio de pintura *</label>
          <select id="service_type" name="service_type" value={f.service_type} onChange={set("service_type")} className={`${cls("service_type")} appearance-none [&>option]:bg-ink`} {...aria("service_type")}>
            <option value="">Selecciona una opción</option>
            {SERVICE_TYPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <Err k="service_type" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="budget" className="mb-1.5 block text-sm text-white/80">
            Presupuesto mensual aproximado para publicidad <span className="text-white/40">(opcional)</span>
          </label>
          <select id="budget" name="budget" value={f.budget} onChange={set("budget")} className={`${cls("budget")} appearance-none [&>option]:bg-ink`} {...aria("budget")}>
            <option value="">Prefiero no decirlo</option>
            {BUDGET_RANGES.map((b) => (
              <option key={b.value} value={b.value}>{b.label}</option>
            ))}
          </select>
          <Err k="budget" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="message" className="mb-1.5 block text-sm text-white/80">
            Mensaje adicional <span className="text-white/40">(opcional)</span>
          </label>
          <textarea id="message" name="message" rows={3} maxLength={1000} value={f.message} onChange={set("message")} placeholder="Cuéntanos qué tipo de trabajos quieres conseguir" className={`${cls("message")} resize-none`} {...aria("message")} />
          <Err k="message" />
        </div>
      </div>

      {/* Trampa anti-spam: invisible para personas */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="website">No llenar este campo</label>
        <input ref={honeypot} id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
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
          He leído y acepto el{" "}
          <a href={withBase("/aviso-de-privacidad/")} target="_blank" className="text-glow underline underline-offset-2">aviso de privacidad</a>{" "}
          y autorizo que me contacten por teléfono, WhatsApp o correo respecto de esta solicitud. *
        </span>
      </label>
      <Err k="consent" />

      {status === "error" && serverMsg && (
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-100">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p>{serverMsg}</p>
            <p className="mt-1 text-red-100/70">Tus datos no se enviaron. También puedes escribirnos por WhatsApp.</p>
          </div>
        </div>
      )}

      <button type="submit" disabled={status === "sending"} className="btn btn-primary mt-6 w-full disabled:cursor-wait disabled:opacity-70">
        {status === "sending" ? (
          <>
            <Loader2 className="size-5 animate-spin" aria-hidden /> Enviando…
          </>
        ) : (
          "Solicitar mi diagnóstico gratuito"
        )}
      </button>
      <p className="mt-4 flex items-center justify-center gap-2 text-xs text-white/40">
        <Lock className="size-3.5" aria-hidden /> Tus datos se guardan de forma segura y nunca se venden.
      </p>
    </form>
  );
}
