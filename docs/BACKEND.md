# Backend: base de datos, formulario y panel CRM (Supabase)

El sitio es estático (Hostinger). Todo lo dinámico vive en **Supabase** (plan gratis):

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

- `scripts/test-validation.ts`: validación, fuente (`deriveSource`) y CSV.
- `scripts/test-handler.ts`: la función con mocks (201, honeypot, rápido, 422, 429, CORS, 405, 500, Turnstile, notificaciones).
- `scripts/test-sql.mjs`: ejecuta la migración en **PGlite** (Postgres en WASM) con un esquema `auth` simulado y verifica RLS y privilegios (anon no lee/inserta, no-admin no ve nada, admin solo cambia `status`, notas, `lead_stats`). Limitación: no hay PostgREST real; cada petición se simula con `SET ROLE` + claim `sub`.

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
