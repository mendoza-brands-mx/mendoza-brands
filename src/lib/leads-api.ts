/**
 * API del formulario de contacto → Edge Function `submit-lead` de Supabase.
 *
 * El navegador NUNCA escribe en la base de datos: solo llama a la función,
 * que valida, aplica anti-spam/límite y guarda con service role.
 * Sin dependencias (no carga supabase-js en la landing).
 *
 * Contrato:
 *   submitLead(input: LeadInput)
 *     → { ok: true; id: string }
 *     | { ok: false; error: string; errors?: Record<string, string> }
 *   Jamás devuelve éxito si el backend no está configurado o no confirmó el guardado.
 */

import type { LeadInput } from "../../supabase/functions/_shared/lead-validation";

export {
  SERVICE_TYPES,
  BUDGET_RANGES,
  LEAD_STATUSES,
  KNOWN_SOURCES,
  LIMITS,
  validateLead,
  deriveSource,
  labelFor,
} from "../../supabase/functions/_shared/lead-validation";
export type {
  LeadInput,
  CleanLead,
  Attribution,
  ServiceType,
  BudgetRange,
  LeadStatus,
  LeadSource,
  Option,
  ValidationResult,
} from "../../supabase/functions/_shared/lead-validation";

export type SubmitLeadResult =
  | { ok: true; id: string }
  | { ok: false; error: string; errors?: Record<string, string> };

// Referencias literales: Next las sustituye en el build estático.
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
const TIMEOUT_MS = 15_000;

export const NOT_CONFIGURED_MESSAGE =
  "El formulario todavía no está conectado a la base de datos. Escríbenos por WhatsApp o correo mientras lo activamos.";

export function isBackendConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function submitLeadEndpoint(): string {
  return `${SUPABASE_URL}/functions/v1/submit-lead`;
}

type ServerBody = { ok?: boolean; id?: string; error?: string; errors?: Record<string, string> };

export async function submitLead(input: LeadInput): Promise<SubmitLeadResult> {
  if (!isBackendConfigured()) {
    return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(submitLeadEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify(input),
      signal: ctrl.signal,
      credentials: "omit",
      cache: "no-store",
    });
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      error: aborted
        ? "El servidor tardó demasiado en responder. Revisa tu conexión e intenta de nuevo."
        : "No pudimos conectar con el servidor. Revisa tu conexión e intenta de nuevo.",
    };
  } finally {
    clearTimeout(timer);
  }

  let data: ServerBody = {};
  try {
    data = (await res.json()) as ServerBody;
  } catch {
    /* respuesta sin JSON */
  }

  if (res.ok && data.ok === true) {
    // 201 = guardado (trae id). Un 200 sin id es la respuesta anti-bot del servidor.
    return { ok: true, id: typeof data.id === "string" ? data.id : "" };
  }

  if (res.status === 422 && data.errors) {
    return { ok: false, error: data.error || "Revisa los campos marcados.", errors: data.errors };
  }
  if (res.status === 429) {
    return {
      ok: false,
      error: data.error || "Has enviado demasiadas solicitudes. Espera un momento o escríbenos por WhatsApp.",
    };
  }
  return {
    ok: false,
    error: data.error || "No pudimos enviar tu solicitud. Intenta de nuevo o escríbenos por WhatsApp.",
  };
}
