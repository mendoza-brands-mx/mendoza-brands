-- =====================================================================
-- Recordatorios automáticos de reservas (24 h y 1 h antes)
--
-- NO es una migración: ejecútalo UNA vez en el SQL Editor de Supabase
-- después de desplegar la función `booking-reminders` y de definir el
-- secreto CRON_SECRET (npx supabase secrets set CRON_SECRET=...).
--
-- 1) Dashboard > Database > Extensions: habilita `pg_cron` y `pg_net`.
-- 2) Sustituye los dos marcadores:
--      TU_REFERENCE_ID   → Reference ID del proyecto (Project Settings > General)
--      TU_CRON_SECRET    → el MISMO valor que pusiste en CRON_SECRET
--    Recomendado: guarda el secreto en Vault en lugar de escribirlo aquí:
--      select vault.create_secret('TU_CRON_SECRET', 'booking_cron_secret');
--    y usa la variante B.
-- 3) Ejecuta.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Si ya existía, se reemplaza.
select cron.unschedule('booking-reminders')
where exists (select 1 from cron.job where jobname = 'booking-reminders');

-- ---- Variante A: secreto en texto (más simple) ----
select cron.schedule(
  'booking-reminders',
  '*/10 * * * *',
  $$
  select net.http_post(
    url     := 'https://TU_REFERENCE_ID.supabase.co/functions/v1/booking-reminders',
    headers := jsonb_build_object(
                 'Content-Type',  'application/json',
                 'x-cron-secret', 'TU_CRON_SECRET'
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- ---- Variante B: secreto en Vault (recomendado) ----
-- select cron.schedule(
--   'booking-reminders',
--   '*/10 * * * *',
--   $$
--   select net.http_post(
--     url     := 'https://TU_REFERENCE_ID.supabase.co/functions/v1/booking-reminders',
--     headers := jsonb_build_object(
--                  'Content-Type',  'application/json',
--                  'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'booking_cron_secret')
--                ),
--     body    := '{}'::jsonb,
--     timeout_milliseconds := 20000
--   );
--   $$
-- );

-- Comprobar:
--   select jobid, jobname, schedule, active from cron.job;
--   select * from cron.job_run_details order by start_time desc limit 10;
--   select id, status_code, content from net._http_response order by created desc limit 10;
-- Desactivar:
--   select cron.unschedule('booking-reminders');
