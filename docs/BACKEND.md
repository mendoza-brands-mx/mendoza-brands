# Backend: base de datos, formulario, reservas y panel CRM (Supabase)

> **Reservas tipo Calendly** (asesoría gratuita, Google Calendar/Meet, recordatorios):
> ver la sección [Reservas](#reservas-asesoría-gratuita) más abajo y la tabla final de
> [credenciales pendientes](#credenciales-pendientes).

El sitio es estático (Hostinger / GitHub Pages). Todo lo dinámico vive en **Supabase** (plan gratis):

```
Formulario (navegador) ──POST──▶ Edge Function submit-lead ──service role──▶ Postgres (leads)
                                   │ valida, honeypot, límite por IP,        │
                                   │ Turnstile opcional                       └─ RLS: solo admins leen
                                   └─▶ Telegram / Correo (Resend) / WhatsApp (opcionales)

/admin (navegador) ──anon key + sesión Auth──▶ Postgres (RLS: solo usuarios en admin_users)
```

El navegador **nunca** inserta directamente en la base de datos.

## Estado actual

| Pieza | Estado |
|---|---|
| Migración SQL, Edge Function, panel `/admin`, pruebas | Listos y probados localmente (`npm run test:backend`) |
| Proyecto Supabase | **Pendiente**: hay que crear la cuenta/proyecto |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Pendiente** (sin ellas el formulario muestra “todavía no está conectado” y nunca finge éxito) |
| Secretos de la función (`ALLOWED_ORIGINS`, `IP_HASH_SALT`) | **Pendiente** |
| Telegram / Resend / WhatsApp / Turnstile | **Opcionales, pendientes**: cada canal sin credenciales queda `disabled` |

Archivos:

- `supabase/migrations/20261208000000_init.sql`: tablas, RLS, privilegios, `lead_stats()`.
- `supabase/functions/submit-lead/index.ts` (Deno) + `handler.ts` (lógica pura).
- `supabase/functions/_shared/lead-validation.ts` (validación compartida con el frontend) y `notify.ts`.
- `supabase/config.toml` (`verify_jwt = false` para la función pública).
- `supabase/functions/.env.example`: lista de secretos.
- `src/lib/leads-api.ts` (formulario), `src/lib/supabase-browser.ts`, `src/app/admin/`, `src/components/admin/`.

---

## 1. Crear el proyecto en Supabase (gratis)

1. Entra a <https://supabase.com> → **Start your project** → inicia sesión (GitHub o correo).
2. **New project**: nombre `pintores-crm`, contraseña de base de datos fuerte (guárdala en tu gestor), región **East US (North Virginia)** o la más cercana a México.
3. Espera ~2 minutos a que termine de crearse.
4. Ve a **Project Settings → API** y copia:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY` (es pública por diseño; la protección la da RLS)
   - La **service_role** key **no** se copia a ningún archivo: Supabase la inyecta sola en la función.
   - Anota también el **Reference ID** del proyecto (Project Settings → General), lo pide la CLI.

## 2. Ejecutar la migración

**Opción A (más fácil), SQL Editor:**
Dashboard → **SQL Editor → New query** → pega todo el contenido de
`supabase/migrations/20261208000000_init.sql` → **Run**. Debe terminar sin errores.

**Opción B, CLI (sin instalar nada, con npx):**

```powershell
npx supabase login
npx supabase link --project-ref TU_REFERENCE_ID
npx supabase db push
```

## 3. Desplegar la Edge Function

```powershell
npx supabase login                       # si no lo hiciste
npx supabase link --project-ref TU_REFERENCE_ID
npx supabase functions deploy submit-lead --no-verify-jwt
```

La URL queda en `https://TU_REFERENCE_ID.supabase.co/functions/v1/submit-lead`.
(No hace falta Docker para desplegar; la CLI sube el código y Supabase lo empaqueta.)

## 4. Configurar los secretos

Mínimo recomendado:

```powershell
npx supabase secrets set ALLOWED_ORIGINS="https://www.tudominio.com,https://tudominio.com"
npx supabase secrets set IP_HASH_SALT="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
```

- `ALLOWED_ORIGINS`: dominios exactos del sitio, sin `/` final. Mientras pruebas en local puedes añadir `http://localhost:3000`. Si queda vacío, la función acepta cualquier origen (`*`) y lo advierte en los logs: **no lo dejes así en producción**.
- `IP_HASH_SALT`: cadena aleatoria larga. La IP nunca se guarda en claro, solo su hash.
- Ver todos: `npx supabase secrets list`. También desde Dashboard → **Edge Functions → Secrets**.
- Los secretos opcionales (Telegram, Resend, WhatsApp, Turnstile) se explican abajo. La lista completa está en `supabase/functions/.env.example`.

## 5. Conectar el sitio

Crea `.env.local` en la raíz del proyecto (no se sube a ningún lado):

```
NEXT_PUBLIC_SUPABASE_URL=https://TU_REFERENCE_ID.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
```

Luego `npm run build` y sube la carpeta `out/` a `public_html` en Hostinger.
Las variables se incrustan en el build: si cambian, hay que recompilar y volver a subir.

## 6. Crear el usuario administrador

1. Dashboard → **Authentication → Users → Add user → Create new user**: tu correo + contraseña, marca **Auto Confirm User**.
2. **SQL Editor**, cambiando el correo:

   ```sql
   insert into public.admin_users(user_id,email) select id,email from auth.users where email='TU_CORREO';
   ```

3. Abre `https://tudominio.com/admin/` e inicia sesión.
   - Un usuario autenticado que **no** esté en `admin_users` ve “Sin acceso” y RLS no le devuelve datos.
   - Recomendado: **Authentication → Providers → Email** desactiva “Allow new users to sign up” para que nadie pueda registrarse por su cuenta.
   - Para quitar acceso: `delete from public.admin_users where email='CORREO';`

## 7. Notificaciones (opcionales)

El resultado de cada canal se guarda en `leads.notifications` (`sent`, `failed: <motivo>` o `disabled`) y se ve en el detalle del prospecto. Un fallo de notificación **nunca** impide guardar el lead.

### Telegram

1. En Telegram abre **@BotFather** → `/newbot` → nombre y usuario → copia el **token**.
2. Escríbele cualquier mensaje a tu bot (o agrégalo a un grupo y escribe algo en el grupo).
3. Abre en el navegador `https://api.telegram.org/botTU_TOKEN/getUpdates` y busca `"chat":{"id": ...}`. Ese número es el `chat_id` (en grupos empieza con `-`).
4. ```powershell
   npx supabase secrets set TELEGRAM_BOT_TOKEN="123456:ABC..." TELEGRAM_CHAT_ID="123456789"
   ```

### Correo con Resend

1. Crea cuenta en <https://resend.com> (plan gratis: 3,000 correos/mes).
2. **Domains → Add domain** → agrega los registros DNS que indica en Hostinger (DNS Zone) y espera a que quede *Verified*. (Sin dominio verificado solo puedes enviar desde `onboarding@resend.dev` a tu propio correo, útil para probar.)
3. **API Keys → Create** (permiso *Sending access*).
4. ```powershell
   npx supabase secrets set RESEND_API_KEY="re_..." NOTIFY_EMAIL_TO="tu@correo.com" NOTIFY_EMAIL_FROM="CRM <avisos@tudominio.com>"
   ```
   El correo trae `reply_to` = correo del prospecto: puedes responderle directo.

### WhatsApp Cloud API

1. <https://developers.facebook.com> → **Create app** → tipo *Business* → agrega el producto **WhatsApp**.
2. En **WhatsApp → API Setup** obtienes el **Phone number ID** y un token temporal (24 h). Para producción crea un **usuario del sistema** en Meta Business Settings con permiso `whatsapp_business_messaging` y genera un token permanente.
3. Agrega tu número personal como destinatario de prueba (o usa un número de empresa verificado).
4. **Plantilla recomendada** (WhatsApp Manager → Message templates), categoría *Utility*, idioma *Spanish (MEX)*, cuerpo con 4 variables, por ejemplo:
   `Nuevo prospecto: {{1}} de {{2}}. Tel: {{3}}. {{4}}`
   Sin plantilla se manda texto libre, que Meta solo entrega si tu número escribió al número de empresa en las últimas 24 h.
5. ```powershell
   npx supabase secrets set WHATSAPP_TOKEN="EAAG..." WHATSAPP_PHONE_NUMBER_ID="1234567890" WHATSAPP_NOTIFY_TO="5215512345678" WHATSAPP_TEMPLATE="nuevo_prospecto"
   ```

## 8. Cloudflare Turnstile (anti-bots, opcional)

Ya hay honeypot, tiempo mínimo de llenado (3 s) y límite de 5 envíos por hora por IP. Si llega spam:

1. <https://dash.cloudflare.com> → **Turnstile → Add site** → tu dominio → copia **Site Key** y **Secret Key**.
2. `npx supabase secrets set TURNSTILE_SECRET_KEY="0x..."`
3. En el frontend hay que mostrar el widget con la Site Key y mandar el token en el campo `turnstile_token` de `submitLead`. **Ojo:** en cuanto exista el secreto, los envíos sin token se rechazan (400), así que publica primero el frontend con el widget.

## 9. Probar con curl

PowerShell (usa `curl.exe`, no el alias de PowerShell). Sustituye URL y anon key:

```powershell
$URL  = "https://TU_REFERENCE_ID.supabase.co/functions/v1/submit-lead"
$ANON = "eyJ..."
$now  = [DateTimeOffset]::UtcNow.AddSeconds(-30).ToUnixTimeMilliseconds()
$body = @"
{"full_name":"Prueba Curl","company":"Pinturas Prueba","email":"prueba@ejemplo.com","phone":"55 1234 5678","city":"CDMX","service_type":"residencial","budget":"no-se","message":"Prueba","consent":true,"website":"","started_at":$now,"attribution":{"utm_source":"curl"}}
"@
curl.exe -i -X POST $URL -H "Content-Type: application/json" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H "Origin: https://www.tudominio.com" --data-raw $body
```

Respuestas esperadas:

| Caso | Respuesta |
|---|---|
| Datos válidos | `201 {"ok":true,"id":"..."}`: aparece en `/admin` |
| Campo inválido | `422 {"ok":false,"error":"Revisa los campos marcados.","errors":{"email":"..."}}` |
| Más de 5 envíos/hora misma IP | `429` con mensaje en español y `Retry-After` |
| Origen no listado en `ALLOWED_ORIGINS` | `403` |
| `website` (honeypot) con texto, o enviado en < 3 s | `200 {"ok":true}` **sin guardar** (a propósito: el bot no se entera de que fue detectado) |
| GET / PUT | `405` |
| Error al guardar | `500 {"ok":false,...}`: nunca éxito falso |

Logs: Dashboard → **Edge Functions → submit-lead → Logs**.

## 10. Pruebas locales (sin Docker)

```powershell
npm run test:backend
```

- `scripts/test-booking-core.ts`: generación de horarios (reglas, intervalo, descanso, bloqueos, ocupados, anticipación, máximo a futuro, zonas del visitante CDMX/Madrid/Nueva York con DST, fechas pasadas) y validación de reservas.
- `scripts/test-booking-handler.ts`: funciones `booking`, `booking-reminders` y `google-oauth` con mocks (Google Calendar falso incluido).
- `scripts/test-validation.ts`: validación, fuente (`deriveSource`) y CSV.
- `scripts/test-handler.ts`: la función con mocks (201, honeypot, rápido, 422, 429, CORS, 405, 500, Turnstile, notificaciones).
- `scripts/test-sql.mjs`: ejecuta **las dos migraciones** en **PGlite** (Postgres en WASM, con `btree_gist`) con un esquema `auth` simulado y verifica RLS y privilegios (anon no lee/inserta, no-admin no ve nada, admin solo cambia `status`, notas, `lead_stats`), y para reservas: exclusión anti-duplicados (dos reservas solapadas lanzadas a la vez → la segunda falla con `slot_taken`), transacción sin leads huérfanos, cancelada libera el horario, historial, `integrations` invisible para anon y admin (solo `integration_status()`), `claim_reminder` no repite. Limitación: no hay PostgREST real; cada petición se simula con `SET ROLE` + claim `sub`, y PGlite es una sola conexión (la concurrencia real la garantiza la restricción `EXCLUDE`, que es atómica en Postgres).

## Contrato del formulario (`src/lib/leads-api.ts`)

```ts
submitLead({
  full_name, company, email, phone, city, service_type,   // obligatorios
  budget?, message?,                                       // opcionales (valores de BUDGET_RANGES)
  consent: true,                                           // obligatorio
  website: "",                                             // honeypot oculto
  started_at: Date.now() al empezar a llenar,
  turnstile_token?,                                        // solo si activas Turnstile
  attribution?: { utm_source, utm_medium, utm_campaign, utm_term, utm_content,
                  gclid, fbclid, referrer, landing_page, source },
}) → { ok: true, id } | { ok: false, error, errors? }
```

`SERVICE_TYPES`, `BUDGET_RANGES` y `LEAD_STATUSES` se exportan desde el mismo módulo para los `<select>`.

## Seguridad: resumen

- RLS activado en todas las tablas; `anon` no tiene ningún privilegio sobre ellas.
- Admin: `SELECT` de leads y `UPDATE` **solo de la columna `status`** (privilegio por columna + trigger de protección). Sin `INSERT`/`DELETE` desde la API.
- Notas: el autor se toma de la sesión (no se puede suplantar).
- `submission_log` solo accesible con service role; se purga lo mayor a 24 h.
- La IP se guarda solo como hash SHA-256 con sal secreta.
- La service role key solo existe dentro de Supabase.

---

# Reservas (asesoría gratuita)

El formulario de contacto se sustituye por un agendador tipo Calendly. Todo está listo para desplegar y probado en local (`npm run test:backend`); faltan solo las cuentas/credenciales de la tabla final.

## Arquitectura

```
Visitante (/ y /reserva/?t=…) ──fetch──▶ Edge Function booking ──service role──▶ Postgres
   src/lib/booking-api.ts                 │ availability: reglas + bloqueos +     │ bookings (EXCLUDE gist: sin solapes)
                                          │   reservas activas + freeBusy Google  │ create_booking() = lead + reserva
                                          │ create/cancel/reschedule (token)      │   en UNA transacción
                                          ├─▶ Google Calendar (evento + Meet,     │ booking_events (historial)
                                          │     id determinista, invita al prospecto)
                                          └─▶ Telegram / correo / WhatsApp (admin) + correo .ics (prospecto)

pg_cron (cada 10 min) ──x-cron-secret──▶ booking-reminders ──▶ correos 24 h / 1 h antes
/admin ──sesión──▶ RLS (leer, cambiar estado, reglas, bloqueos, ajustes)
       ──JWT───▶ booking (admin_cancel / admin_reschedule / retry_sync / admin_status)
       ──JWT───▶ google-oauth (conectar / desconectar Google)
```

Piezas:

| Archivo | Qué hace |
|---|---|
| `supabase/migrations/20261209000000_bookings.sql` | `booking_settings` (fila única), `availability_rules`, `blocked_periods`, `bookings` (+ restricción `bookings_no_overlap`), `booking_events`, `integrations` (solo service role), funciones `create_booking`, `reschedule_booking`, `cancel_booking`, `claim_reminder` (solo service role), `integration_status()` y `booking_stats()` (admin), RLS, semilla (L–V 09:00–12:30 y 16:00–17:30). |
| `supabase/functions/_shared/booking-core.ts` | Lógica pura compartida por servidor, navegador y pruebas: tipos, `DEFAULT_SETTINGS`, `DEFAULT_RULES`, `generateSlots`, `isSlotAvailable`, validación, zonas horarias con `Intl`. |
| `supabase/functions/_shared/google.ts` | OAuth (state HMAC), renovación de tokens, freeBusy, crear/actualizar/borrar eventos con Meet. |
| `supabase/functions/_shared/booking-notify.ts` | Avisos al admin y correos al prospecto (con `.ics`). |
| `supabase/functions/booking/` | Función pública + rutas admin (`handler.ts` puro + `index.ts`). |
| `supabase/functions/google-oauth/` | Conectar/desconectar Google desde `/admin`. |
| `supabase/functions/booking-reminders/` | Recordatorios (la llama pg_cron). |
| `supabase/cron.sql` | Job de pg_cron (con marcadores; no es migración). |
| `src/lib/booking-api.ts` | Contrato del frontend (abajo). |
| `src/components/admin/bookings/*` | Pestañas Reuniones, Disponibilidad e Integraciones del panel. |

Decisiones importantes:

- **Anti-duplicados en la base de datos**: `exclude using gist (tstzrange(start_at,end_at,'[)') with &&) where status in ('confirmada','reprogramada')`. Aunque dos personas pulsen “Agendar” en el mismo milisegundo, la segunda recibe `409 slot_taken`. El descanso entre reuniones (`buffer_min`) lo aplica el servidor al re-verificar.
- **El servidor re-verifica siempre**: el horario pedido debe ser exactamente uno de los que genera `generateSlots` con reglas, bloqueos, reservas y Google en ese momento.
- **Token de gestión**: 32 bytes aleatorios (base64url) que solo viajan en la respuesta y en el enlace del correo `${PUBLIC_SITE_URL}/reserva/?t=…`. En la BD solo se guarda su **sha256**. Reprogramar conserva el mismo token.
- **Google nunca bloquea una reserva**: si Google falla, la reserva queda guardada con `google_sync_status='fallido'`, se registra en el historial y se puede reintentar desde `/admin` (botón “Reintentar sincronización”). El id del evento es determinista (`bk` + hex del UUID, base32hex válido), así que reintentar nunca duplica: si ya existe, Google responde 409 y se actualiza con PATCH.
- **Si Google freeBusy falla** al calcular disponibilidad, se usa solo la BD y se registra el incidente en los logs de la función.
- **Anti-bot** (`hp` honeypot o envío en < 3 s): `200 {ok:true, booking:null}` sin guardar. `booking-api.ts` lo trata como error genérico (nunca muestra confirmación).
- **Límite**: 5 reservas por hora por IP (comparte `submission_log` con el formulario).
- **Visitante**: puede cancelar hasta la hora de inicio; reprogramar solo si faltan ≥ `min_notice_hours`. El admin puede reprogramar ignorando la anticipación (pero respetando reglas, bloqueos y choques).
- **Estados**: `confirmada`, `reprogramada`, `completada`, `cancelada`, `no_asistio`, `cliente_contratado`. Pasar a `cliente_contratado` actualiza también el estado del prospecto. Al crear la reserva el prospecto queda en `reunion_agendada`.

## Contrato público (`src/lib/booking-api.ts`)

```ts
isBookingConfigured(): boolean
getAvailability({ from, to, tz })            → { ok:true, settings: PublicSettings, days: DaySlots[] } | BookingError
createBooking(input: BookingInput)           → { ok:true, booking: BookingPublic, manage_token } | BookingError
getManagedBooking(token)                     → { ok:true, booking, can_change } | BookingError
cancelBooking(token, reason?)                → { ok:true, booking } | BookingError
rescheduleBooking(token, start_at, timezone) → { ok:true, booking, manage_token? } | BookingError
validateBookingInput(input)                  → { ok:true } | { ok:false, errors }   // mismas reglas que el servidor
SERVICE_TYPES, BUDGET_RANGES, GOALS, BOOKING_STATUSES
BookingError = { ok:false, error, errors?, code?: "slot_taken"|"not_configured"|"demo"|"validation"|"rate_limited"|"not_found"|"too_late"|"server" }
```

- `days` trae **todos** los días del rango (máx. 62), con `slots: []` si no hay horarios; cada slot es un inicio ISO UTC.
- **Modo demo** (sin `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`): `getAvailability` calcula los horarios en el navegador con la configuración por defecto y `settings.demo = true`; crear/cancelar/reprogramar devuelven `code:"demo"`. Nunca hay éxito falso.
- Timeout 15 s; errores de red → `code:"server"`.

HTTP de la función (`/functions/v1/booking`):

| Petición | Respuestas |
|---|---|
| `GET ?action=availability&from&to&tz` | 200 · 400 (`validation`) |
| `POST {action:"create", …}` | 201 `{booking, manage_token}` · 200 `{booking:null}` (bot) · 409 `slot_taken` · 422 `validation` · 429 `rate_limited` · 500 `server` |
| `GET ?action=manage&t=` | 200 `{booking, can_change}` · 404 `not_found` |
| `POST {action:"cancel", t, reason?}` | 200 · 404 · 409 `too_late` |
| `POST {action:"reschedule", t, start_at, timezone}` | 200 · 404 · 409 `slot_taken`/`too_late` · 422 |
| `POST {action:"admin_cancel"\|"admin_reschedule"\|"retry_sync"\|"admin_status"}` + `Authorization: Bearer <JWT admin>` | 200 · 401 |

## Despliegue

1. **Migración** (SQL Editor → pega `supabase/migrations/20261209000000_bookings.sql` → Run, o `npx supabase db push`). Requiere la migración inicial. Habilita sola `btree_gist` (esquema `extensions`).
2. **Funciones** (no hace falta Docker):

   ```powershell
   npx supabase functions deploy booking --no-verify-jwt
   npx supabase functions deploy google-oauth --no-verify-jwt
   npx supabase functions deploy booking-reminders --no-verify-jwt
   ```

   (`supabase/config.toml` ya marca las tres con `verify_jwt = false`; la autorización se valida dentro.)
3. **Secretos mínimos**:

   ```powershell
   npx supabase secrets set PUBLIC_SITE_URL="https://www.tudominio.com"
   npx supabase secrets set CRON_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
   npx supabase secrets set OAUTH_STATE_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
   ```

   `PUBLIC_SITE_URL` sin `/` final y **con** el basePath si usas GitHub Pages (`https://usuario.github.io/repo`). `ALLOWED_ORIGINS` e `IP_HASH_SALT` (sección 4) aplican también a `booking`. Lista completa: `supabase/functions/.env.example`.
4. Recompila el sitio con `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` (si no, el agendador queda en modo demo).

## Google Calendar + Meet

### Crear el proyecto en Google Cloud (gratis)

1. <https://console.cloud.google.com> → selector de proyectos → **Proyecto nuevo** (`pintores-reservas`).
2. **APIs y servicios → Biblioteca** → busca **Google Calendar API** → **Habilitar**.
3. **APIs y servicios → Pantalla de consentimiento de OAuth** (Google Auth Platform):
   - Tipo de usuario **Externo** (o *Interno* si usas Google Workspace).
   - Nombre de la app, correo de asistencia, dominio autorizado (tu dominio y `supabase.co`), correo del desarrollador.
   - **Permisos (scopes)**: `openid`, `.../auth/userinfo.email`, `.../auth/calendar.events`, `.../auth/calendar.freebusy`.
   - **Usuarios de prueba**: agrega el Gmail cuya agenda vas a conectar. En modo “Prueba” los refresh tokens de Google **caducan a los 7 días**; para producción pulsa **Publicar app** (con scopes sensibles Google puede pedir verificación; mientras tanto basta reconectar desde `/admin` cuando caduque).
4. **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth** → tipo **Aplicación web**:
   - **URI de redireccionamiento autorizados**: `https://TU_REFERENCE_ID.supabase.co/functions/v1/google-oauth` (exacta, sin `/` final ni parámetros).
   - Copia **ID de cliente** y **Secreto del cliente**.
5. Secretos:

   ```powershell
   npx supabase secrets set GOOGLE_CLIENT_ID="xxxx.apps.googleusercontent.com" GOOGLE_CLIENT_SECRET="GOCSPX-..." GOOGLE_REDIRECT_URI="https://TU_REFERENCE_ID.supabase.co/functions/v1/google-oauth"
   ```

### Conectar desde /admin

`/admin` → pestaña **Integraciones** → **Conectar Google Calendar** → elige la cuenta → acepta → vuelves a `/admin/?google=ok`. El refresh token queda en `public.integrations` (solo service role; el panel solo ve estado y correo vía `integration_status()`). **Desconectar** revoca el token en Google y lo borra.

Con Google conectado, cada reserva:
- crea el evento en el calendario `primary` con id determinista, invitado = prospecto y `sendUpdates=all` (Google le manda la invitación);
- pide un enlace de **Meet** (`conferenceData.createRequest`, `conferenceDataVersion=1`) que se guarda en `meeting_url` y se muestra en la confirmación;
- bloquea en la disponibilidad los horarios ocupados de ese calendario (freeBusy).

Sin Google: `google_sync_status='desactivado'` y se usa el **enlace de videollamada por defecto** de Disponibilidad (Zoom/Meet fijo), si lo configuras.

## Correo al prospecto (Resend)

Usa `RESEND_API_KEY` (sección 7). Para escribir a prospectos (no solo a ti) necesitas un **dominio verificado** en Resend (Domains → Add domain → registros DNS en Hostinger → *Verified*).

```powershell
npx supabase secrets set BOOKING_EMAIL_FROM="Agencia <citas@tudominio.com>" BOOKING_REPLY_TO="tu@correo.com"
```

Envía: confirmación (con `asesoria.ics` adjunto y enlace “administrar mi reserva”), reprogramación, cancelación y recordatorios. Sin estos secretos el canal queda `desactivado` (visible en el detalle de la reunión).

## Telegram / correo / WhatsApp al admin

Mismos secretos que el formulario (sección 7). Para WhatsApp con plantilla de reservas: `WHATSAPP_BOOKING_TEMPLATE` con 4 variables (tipo de aviso, nombre · empresa, fecha, teléfono). Cada canal se puede apagar en **Disponibilidad → Notificaciones**. Resultado por canal en `bookings.notifications`: `enviado`, `desactivado` (sin credenciales), `apagado` (toggle) o `fallido: motivo`.

## Recordatorios (pg_cron)

1. Despliega `booking-reminders` y define `CRON_SECRET`.
2. Dashboard → **Database → Extensions**: habilita `pg_cron` y `pg_net`.
3. Abre `supabase/cron.sql`, sustituye `TU_REFERENCE_ID` y `TU_CRON_SECRET` (o usa la variante con Vault) y ejecútalo en el SQL Editor.
4. Comprueba: `select * from cron.job_run_details order by start_time desc limit 5;`

Reglas: 24 h antes (si se reservó con ≥ 24 h) y 1 h antes (si se reservó con ≥ 2 h). `claim_reminder` marca el envío **antes** de mandar, así nunca se repite aunque coincidan dos ejecuciones. Si un correo falla no se reintenta (queda el motivo en el historial).

Prueba manual:

```powershell
curl.exe -i -X POST "https://TU_REFERENCE_ID.supabase.co/functions/v1/booking-reminders" -H "x-cron-secret: TU_CRON_SECRET"
```

## Panel /admin

Pestañas **Prospectos** (lo existente) · **Reuniones** (vistas Día/Semana/Mes/Lista, filtros, detalle con datos del prospecto, UTM, Meet, estado de Google con reintento, cambio de estado, reprogramar con selector de horarios, cancelar, notas, historial, CSV y estadísticas) · **Disponibilidad** (ventanas por día, duración, intervalo, descanso, anticipación, días a futuro, zona horaria, modalidad y enlace por defecto, bloqueos, notificaciones, vista previa) · **Integraciones** (Google y qué secretos faltan por canal).

## Credenciales pendientes

| Servicio / variable | Dónde se configura | Para qué | Obligatorio |
|---|---|---|---|
| Proyecto Supabase + `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `.env.local` / variables del build | Sin esto el agendador está en modo demo | Sí |
| Migraciones `20261208…_init.sql` y `20261209…_bookings.sql` | SQL Editor o `db push` | Tablas y seguridad | Sí |
| Desplegar `booking`, `google-oauth`, `booking-reminders` | `npx supabase functions deploy … --no-verify-jwt` | Lógica del servidor | Sí |
| `ALLOWED_ORIGINS`, `IP_HASH_SALT` | `supabase secrets set` | CORS y límite por IP | Sí |
| `PUBLIC_SITE_URL` | `supabase secrets set` | Enlaces “administrar mi reserva” y vuelta de Google | Sí |
| Usuario admin en `admin_users` | Auth + SQL (sección 6) | Entrar a `/admin` | Sí |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google Cloud + `secrets set` | Calendar, Meet, freeBusy | Recomendado |
| `OAUTH_STATE_SECRET` | `secrets set` (aleatorio) | Firmar el `state` de OAuth | Si usas Google |
| Conectar Google desde `/admin` → Integraciones | Navegador | Guardar el refresh token | Si usas Google |
| `RESEND_API_KEY` + dominio verificado + `BOOKING_EMAIL_FROM` (`BOOKING_REPLY_TO` opcional) | Resend + `secrets set` | Confirmación, cambios y recordatorios al prospecto | Recomendado |
| `NOTIFY_EMAIL_TO`, `NOTIFY_EMAIL_FROM` | `secrets set` | Correo al admin | Opcional |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | @BotFather + `secrets set` | Aviso inmediato al admin | Opcional |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_NOTIFY_TO`, `WHATSAPP_BOOKING_TEMPLATE` | Meta + `secrets set` | Aviso por WhatsApp | Opcional |
| `CRON_SECRET` + `pg_cron`/`pg_net` + `supabase/cron.sql` | `secrets set` + SQL Editor | Recordatorios 24 h / 1 h | Recomendado |
