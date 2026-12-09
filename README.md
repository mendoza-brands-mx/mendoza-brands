# Leadsforcontractors: sitio web de marketing para pintores

Landing de alta conversión con CRM propio para una agencia especializada en pintores, contratistas y empresas de pintura.

- **Frontend:** Next.js 16 (exportación estática), React 19, TypeScript, Tailwind CSS 4, GSAP + ScrollTrigger, Lucide.
- **Backend:** Supabase (Postgres + Auth + Edge Functions). Agendador con anti-doble reserva, Google Calendar + Meet (OAuth), recordatorios con pg_cron y avisos por Telegram, correo o WhatsApp.
- **Hosting:** cualquier hosting estático. Pensado para **Hostinger** (subir la carpeta `out/`); también funciona en Vercel o Netlify.

---

## 1. Ejecutar en tu computadora

```powershell
npm install
copy .env.example .env.local   # y rellena lo que tengas
npm run dev                    # http://localhost:3000
```

- `http://localhost:3000/?estatico` muestra la página sin animaciones (útil para capturas).
- `http://localhost:3000/admin/` es el panel CRM.
- `npm run test:backend` corre las pruebas de validación, de la función y de las políticas SQL.
- `npm run build` genera el sitio final en `out/`.

## 2. Qué editar y dónde

| Quiero cambiar… | Archivo |
|---|---|
| Nombre, dominio, correo, ciudad, redes, colores | `src/config/site.ts` |
| Teléfono de WhatsApp | `NEXT_PUBLIC_WHATSAPP_NUMBER` en `.env.local` |
| Servicios (activar/desactivar con `enabled`) | `src/content/services.ts` |
| Problemas, pasos del sistema, preguntas frecuentes | `src/content/copy.ts` |
| Video del hero, antes/después, anuncios 9:16, galería | `src/content/media.ts` + archivos en `public/media/` |
| Resultados (demo / reales / ocultos) | `site.results.mode` en `site.ts` + `src/content/results.ts` |
| Título y palabras clave SEO | `src/content/seo.ts` |
| Aviso de privacidad / Términos | `src/app/aviso-de-privacidad/page.tsx`, `src/app/terminos/page.tsx` |

**Paleta:** cambia los cinco colores en `palette` (`site.ts`); todo el sitio usa esas variables.

**Video del hero:** copia `casa.mp4` (H.264, sin audio, menos de 4 MB, 8 a 15 s) a `public/media/` y pon `videoMp4: "/media/casa.mp4"` en `media.ts`. No se reproduce con «movimiento reducido» ni con «ahorro de datos»; en esos casos se ve el póster.

### Contenido provisional que debes reemplazar

- `⚠ PROVISIONAL` en `site.ts`: dominio, correo, ciudad y redes sociales.
- El logotipo es tipográfico (`src/components/ui/Logo.tsx` y `public/favicon.svg`).
- Las imágenes de `public/media/*.svg` son **ilustraciones de ejemplo**, generadas con `python scripts/generar-ilustraciones.py`. Reemplázalas por fotos y videos reales.
- **Resultados:** las cifras están en modo `demo` y llevan la etiqueta «Demostración». No hay testimonios ni clientes inventados. Cuando tengas casos verificables, llena `cases` y cambia a `mode: "real"`, o usa `"hidden"` para ocultar la sección.
- Los textos legales son plantillas: complétalos y revísalos con un abogado.

## 3. Agenda de reuniones, base de datos y CRM (Supabase, plan gratis)

La sección **#agenda** de la página es un agendador propio, parecido a Calendly. Tiene 4 pasos: fecha, horario, datos y confirmación. El visitante ve la disponibilidad **antes** de dar sus datos. La página `/reserva/?t=…` (enlace único y seguro) le permite reprogramar o cancelar.

- **Sin Supabase** el agendador funciona en **modo demostración**: muestra horarios de ejemplo con un aviso, y al confirmar indica que la reserva no se guardó. Nunca muestra una confirmación falsa.
- **Con Supabase**, al confirmar el servidor:
  - vuelve a comprobar el horario;
  - guarda la reserva con protección transaccional contra dobles reservas (restricción de exclusión en Postgres);
  - crea el evento de Google Calendar con enlace de Meet, si Google está conectado;
  - envía los avisos.
- Las horas se guardan en UTC. El horario del admin es `America/Hermosillo` y el visitante ve y puede cambiar su propia zona horaria.

Guía completa paso a paso, con todos los comandos: **[docs/BACKEND.md](docs/BACKEND.md)** (sección «Reservas»). En resumen:

1. Crea un proyecto en supabase.com.
2. En el SQL Editor ejecuta, en este orden:
   1. `supabase/migrations/20261208000000_init.sql`
   2. `supabase/migrations/20261209000000_bookings.sql`
3. Despliega las funciones:
   ```powershell
   npx supabase functions deploy booking --no-verify-jwt
   npx supabase functions deploy google-oauth --no-verify-jwt
   npx supabase functions deploy booking-reminders --no-verify-jwt
   ```
4. Configura los secretos:
   - Obligatorios: `ALLOWED_ORIGINS`, `IP_HASH_SALT`, `PUBLIC_SITE_URL`, `CRON_SECRET`.
   - Para Google: `OAUTH_STATE_SECRET`.
   - Lista completa: `supabase/functions/.env.example`.
5. Crea tu usuario en Auth > Users y dalo de alta en `admin_users`.
6. Pon `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local`, o como *Variables* del repositorio si usas GitHub Pages, y vuelve a compilar.
7. Opcional, pero recomendado:
   - Google Calendar + Meet (OAuth, conectar en `/admin` → Integraciones).
   - Resend con dominio verificado, para los correos al prospecto.
   - Telegram.
   - Recordatorios automáticos con `pg_cron` (`supabase/cron.sql`).

**Panel `/admin/`** tiene cuatro pestañas:
- **Prospectos.**
- **Reuniones:** vistas Día, Semana, Mes y Lista; reprogramar, cancelar, notas, historial, estado de Google con reintento, CSV y estadísticas.
- **Disponibilidad:** días y horarios, duración, intervalo, descanso, anticipación mínima, bloqueos y vacaciones, modalidad, y qué notificaciones están activas.
- **Integraciones.**

**Estados de reunión:** Confirmada, Reprogramada, Completada, Cancelada, Cliente no asistió y Cliente contratado.

**Seguridad:**
- El navegador nunca escribe directo en la base de datos y los secretos (Google, Resend, Telegram) solo viven en Supabase.
- RLS: solo los administradores leen.
- Campo trampa anti-bots y tiempo mínimo de llenado.
- Límite de reservas por IP; las IP se guardan cifradas con hash.
- CORS restringido a tu dominio.
- La sincronización con Google usa un id determinista, así que un reintento nunca duplica el evento.

**Notificaciones:**
- **Al admin:** Telegram, correo y WhatsApp.
- **Al prospecto:** confirmación con `.ics`, invitación de Google, recordatorios 24 h y 1 h antes, y avisos de reprogramación o cancelación.
- Un canal sin credenciales queda **desactivado** y nunca simula un envío. Cada canal se puede apagar desde el panel.

> El formulario anterior (función `submit-lead`) ya no está en la página. La función sigue en el repositorio por si la quieres reutilizar, pero no es necesario desplegarla.

## 4. Analítica y conversiones

Configura en `.env.local` **una** de estas opciones:
- **GTM:** solo `NEXT_PUBLIC_GTM_ID`, y dentro de GTM configuras GA4 y Meta Pixel.
- **Directo:** `NEXT_PUBLIC_GA4_ID` y/o `NEXT_PUBLIC_META_PIXEL_ID`.

| Momento | dataLayer / GA4 | Meta Pixel |
|---|---|---|
| Carga de página | page_view (automático) | PageView |
| El calendario entra en pantalla | `calendar_view` | ViewContent |
| Elige una fecha | `date_select` | — |
| Elige un horario | `time_select` | — |
| Primer campo del formulario | `form_start` | — |
| Clic en cualquier botón de WhatsApp | `whatsapp_click` {location} | Contact |
| **Reserva guardada por el servidor** | `generate_lead` + `booking_confirmed` {event_id} | Lead + Schedule (eventID = id de la reserva) |

- La conversión principal **solo** se dispara cuando el servidor guardó la reserva, una sola vez por reserva (deduplicada por sesión y por `eventID`).
- No se envían nombres, correos ni teléfonos a ninguna plataforma.
- Nada se carga sin consentimiento: hay un banner de cookies con Consent Mode v2, que solo aparece si configuraste algún ID.
- Los parámetros UTM, `gclid`, `fbclid` y el referrer se guardan con cada reserva.

## 5. Publicar en Hostinger

1. Rellena `.env.local` con los valores definitivos (dominio, WhatsApp, Supabase y analítica).
2. Ejecuta `npm run build`. Se crea la carpeta `out/`.
3. En hPanel, entra a **Archivos > Administrador de archivos > `public_html`**, borra el contenido por defecto y sube **el contenido** de `out/`, no la carpeta.
   - Activa «mostrar archivos ocultos» para comprobar que subió `.htaccess`. Ese archivo fuerza HTTPS, gestiona el caché, la página 404 y las cabeceras de seguridad.
4. Activa el SSL gratuito del dominio en hPanel.
5. En Supabase, verifica que `ALLOWED_ORIGINS` incluya tu dominio, con y sin `www`.
6. Prueba el formulario en producción. El prospecto debe aparecer en `/admin/`.

Cada vez que cambies textos o variables, repite `npm run build` y vuelve a subir `out/`.

**Demo en GitHub Pages:** el flujo `.github/workflows/deploy-pages.yml` compila y publica el sitio en cada push a `main` o `master`. La dirección será `https://<usuario>.github.io/<repositorio>/`.
- La primera vez, en el repositorio ve a **Settings → Pages → Source: GitHub Actions**.
- El número de WhatsApp y las claves públicas se ponen en **Settings → Secrets and variables → Actions → Variables**, con los mismos nombres que en `.env.example`.
- La ruta base `/<repositorio>` se calcula sola.

**Alternativa Vercel:** importa el repositorio, añade las mismas variables `NEXT_PUBLIC_*` y despliega. En Hostinger solo apuntas el DNS del dominio a Vercel.

## 6. Estructura

```
src/
  app/            page.tsx (landing), admin/, aviso-de-privacidad/, terminos/, sitemap, robots, OG
  components/
    landing/      Nav, Hero, Problems, Services, GrowthSystem, AdsShowcase, BeforeAfter, Results,
                  Diagnostic(Form), Faq, FinalCta, Footer, WhatsAppFloat
    motion/       Motion (GSAP global), Split (títulos), query (movimiento reducido / ?estatico)
    tracking/     Tracking, ConsentBanner
    admin/        Panel CRM
  config/site.ts  Configuración central
  content/        Textos, servicios, medios, resultados, SEO
  lib/            leads-api, supabase-browser, tracking, attribution
supabase/         migración SQL, Edge Function submit-lead, notificaciones
scripts/          pruebas del backend y generador de ilustraciones
public/           media/, favicon.svg, .htaccess
```
