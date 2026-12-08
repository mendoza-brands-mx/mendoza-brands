/**
 * Lógica pura de la Edge Function `booking-reminders` (la llama pg_cron cada 10 min).
 *
 * Protección: cabecera `x-cron-secret` = CRON_SECRET (sin secreto configurado → 503).
 * Reglas:
 *   - 24 h: faltan ≤ 24 h y > 1 h, y la reserva se hizo con ≥ 24 h de anticipación.
 *   - 1 h:  faltan ≤ 60 min y > 0, y la reserva se hizo con ≥ 2 h de anticipación.
 *   - Antes de enviar se "reclama" el recordatorio (claim_reminder: UPDATE … WHERE
 *     *_sent_at IS NULL) → nunca se envía dos veces aunque coincidan ejecuciones.
 *   - Respeta los toggles reminder_24h / reminder_1h de booking_settings.
 */

import type { BookingSettings } from "../_shared/booking-core.ts";
import { sendBookingNotifications } from "../_shared/booking-notify.ts";
import type { BookingNotifyKind } from "../_shared/booking-notify.ts";
import { timingSafeEqual } from "../_shared/google.ts";
import { json } from "../_shared/http.ts";
import type { Logger } from "../_shared/http.ts";
import { notifyPayload } from "../booking/handler.ts";
import type { BookingPatch, BookingRecord } from "../booking/handler.ts";

export type ReminderDeps = {
  env: Record<string, string | undefined>;
  now: () => number;
  logger?: Logger;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  loadSettings: () => Promise<BookingSettings>;
  /** Reservas ACTIVAS que empiezan en [fromIso, toIso). */
  listUpcoming: (fromIso: string, toIso: string) => Promise<BookingRecord[]>;
  /** true si este proceso marcó el recordatorio (antes estaba sin enviar). */
  claimReminder: (id: string, kind: "24h" | "1h") => Promise<boolean>;
  updateBooking: (id: string, patch: BookingPatch) => Promise<void>;
  logEvent: (bookingId: string, action: string, actor: "sistema", detail: Record<string, unknown>) => Promise<void>;
};

const H = 3_600_000;

export async function handleReminders(req: Request, deps: ReminderDeps): Promise<Response> {
  const log = deps.logger ?? console;
  if (req.method !== "POST" && req.method !== "GET") return json(405, { ok: false, error: "Método no permitido." });

  const secret = deps.env.CRON_SECRET ?? "";
  if (!secret) {
    log.error("[booking-reminders] CRON_SECRET no configurado: se rechaza.");
    return json(503, { ok: false, error: "CRON_SECRET no configurado." });
  }
  const given = req.headers.get("x-cron-secret") ?? "";
  if (!timingSafeEqual(given, secret)) return json(401, { ok: false, error: "No autorizado." });

  const now = deps.now();
  let settings: BookingSettings;
  let list: BookingRecord[];
  try {
    settings = await deps.loadSettings();
    list = await deps.listUpcoming(new Date(now).toISOString(), new Date(now + 24 * H + 15 * 60_000).toISOString());
  } catch (e) {
    log.error("[booking-reminders] error leyendo la base de datos:", e);
    return json(500, { ok: false, error: "Error de base de datos." });
  }

  const sent: { id: string; kind: string; results: Record<string, string> }[] = [];
  for (const b of list) {
    if (b.status !== "confirmada" && b.status !== "reprogramada") continue;
    const start = Date.parse(b.start_at);
    const delta = start - now;
    const advance = start - Date.parse(b.created_at);
    let kind: "24h" | "1h" | null = null;
    if (delta > 0 && delta <= H && !b.reminder_1h_sent_at && advance >= 2 * H && settings.notifications.reminder_1h) kind = "1h";
    else if (delta > H && delta <= 24 * H && !b.reminder_24h_sent_at && advance >= 24 * H && settings.notifications.reminder_24h) kind = "24h";
    if (!kind) continue;

    try {
      if (!(await deps.claimReminder(b.id, kind))) continue; // otra ejecución ya lo envió
      const action: BookingNotifyKind = kind === "24h" ? "recordatorio_24h" : "recordatorio_1h";
      const results = await sendBookingNotifications(
        action,
        notifyPayload(b, settings, null),
        settings.notifications,
        deps.env,
        deps.fetch ?? ((i, init) => fetch(i, init)),
        new Date(now).toISOString(),
      );
      await deps.updateBooking(b.id, { notifications: { [action]: results } }).catch(() => {});
      await deps.logEvent(b.id, action, "sistema", { results }).catch(() => {});
      sent.push({ id: b.id, kind, results: results as Record<string, string> });
    } catch (e) {
      log.error(`[booking-reminders] error con ${b.id}:`, e);
    }
  }
  return json(200, { ok: true, checked: list.length, sent });
}
