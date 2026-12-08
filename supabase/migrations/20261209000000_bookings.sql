-- =====================================================================
-- Reservas (asesoría gratuita tipo Calendly) — requiere 20261208000000_init.sql
--
-- Modelo de seguridad:
--   * anon NO toca ninguna tabla: todo pasa por la Edge Function `booking`
--     (service role) que llama a create_booking / reschedule_booking /
--     cancel_booking (security definer, ejecutables SOLO por service_role).
--   * Anti-duplicados en la propia BD: restricción de exclusión GiST sobre
--     tstzrange(start_at, end_at) para reservas activas. Dos peticiones
--     simultáneas al mismo horario: la segunda falla (23P01 → 409 slot_taken).
--   * Admin (is_admin()): lee reservas/historial/ajustes/reglas/bloqueos;
--     de `bookings` solo puede cambiar `status`; gestiona reglas, bloqueos y ajustes.
--   * `integrations` (tokens de Google): solo service role. El admin ve el
--     estado con integration_status() (sin secretos).
-- =====================================================================

-- En Supabase las extensiones viven en el esquema `extensions`.
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.booking_status as enum (
  'confirmada',
  'reprogramada',
  'completada',
  'cancelada',
  'no_asistio',
  'cliente_contratado'
);

-- ---------------------------------------------------------------------
-- Ajustes (fila única id = 1)
-- ---------------------------------------------------------------------
create table public.booking_settings (
  id                   smallint primary key default 1 check (id = 1),
  duration_min         integer not null default 30  check (duration_min between 10 and 240),
  buffer_min           integer not null default 0   check (buffer_min between 0 and 120),
  slot_interval_min    integer not null default 30  check (slot_interval_min between 5 and 240),
  min_notice_hours     integer not null default 12  check (min_notice_hours between 0 and 720),
  max_days_ahead       integer not null default 30  check (max_days_ahead between 1 and 365),
  admin_timezone       text    not null default 'America/Hermosillo' check (char_length(admin_timezone) between 1 and 64),
  meeting_mode         text    not null default 'Videollamada (Google Meet)' check (char_length(btrim(meeting_mode)) between 2 and 120),
  meeting_url_fallback text    not null default '' check (meeting_url_fallback = '' or (meeting_url_fallback ~ '^https://[^\s]+$' and char_length(meeting_url_fallback) <= 500)),
  notifications        jsonb   not null default '{"admin_telegram":true,"admin_email":true,"admin_whatsapp":false,"prospect_email":true,"reminder_24h":true,"reminder_1h":true}'::jsonb
                               check (jsonb_typeof(notifications) = 'object'),
  updated_at           timestamptz not null default now()
);

-- Valida la zona horaria (una zona inexistente hace fallar `at time zone`).
create or replace function public.booking_settings_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  probe timestamp;
begin
  probe := now() at time zone new.admin_timezone;
  new.updated_at := now();
  return new;
exception when others then
  raise exception 'Zona horaria inválida: %', new.admin_timezone using errcode = '22023';
end;
$$;

create trigger booking_settings_validate
  before insert or update on public.booking_settings
  for each row execute function public.booking_settings_validate();

-- ---------------------------------------------------------------------
-- Reglas semanales y bloqueos
-- ---------------------------------------------------------------------
create table public.availability_rules (
  id         uuid primary key default gen_random_uuid(),
  weekday    smallint not null check (weekday between 0 and 6),   -- 0 = domingo
  start_time time not null,
  end_time   time not null,
  created_at timestamptz not null default now(),
  check (start_time < end_time)
);
create index availability_rules_weekday_idx on public.availability_rules (weekday, start_time);

create table public.blocked_periods (
  id         uuid primary key default gen_random_uuid(),
  start_at   timestamptz not null,
  end_at     timestamptz not null,
  kind       text not null default 'horario' check (kind in ('fecha', 'horario', 'vacaciones')),
  reason     text check (reason is null or char_length(reason) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index blocked_periods_range_idx on public.blocked_periods (start_at, end_at);

-- ---------------------------------------------------------------------
-- Reservas
-- ---------------------------------------------------------------------
create table public.bookings (
  id                   uuid primary key default gen_random_uuid(),
  lead_id              uuid not null references public.leads (id) on delete cascade,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  start_at             timestamptz not null,
  end_at               timestamptz not null,
  timezone             text not null check (char_length(timezone) between 1 and 64),
  status               public.booking_status not null default 'confirmada',
  meeting_url          text check (meeting_url is null or char_length(meeting_url) <= 500),
  google_event_id      text check (google_event_id is null or char_length(google_event_id) <= 1024),
  google_sync_status   text not null default 'pendiente' check (google_sync_status in ('pendiente', 'sincronizado', 'fallido', 'desactivado')),
  google_sync_error    text check (google_sync_error is null or char_length(google_sync_error) <= 500),
  manage_token_hash    text not null unique check (manage_token_hash ~ '^[0-9a-f]{64}$'),   -- SOLO el sha256 del token
  source               text not null default 'directo' check (char_length(source) between 1 and 60),
  utm_source           text check (utm_source   is null or char_length(utm_source)   <= 300),
  utm_medium           text check (utm_medium   is null or char_length(utm_medium)   <= 300),
  utm_campaign         text check (utm_campaign is null or char_length(utm_campaign) <= 300),
  utm_term             text check (utm_term     is null or char_length(utm_term)     <= 300),
  utm_content          text check (utm_content  is null or char_length(utm_content)  <= 300),
  gclid                text check (gclid        is null or char_length(gclid)        <= 300),
  fbclid               text check (fbclid       is null or char_length(fbclid)       <= 300),
  referrer             text check (referrer     is null or char_length(referrer)     <= 300),
  landing_page         text check (landing_page is null or char_length(landing_page) <= 300),
  consent              boolean not null check (consent = true),
  consent_at           timestamptz,
  goal                 text check (goal is null or goal in ('mas-cotizaciones', 'trabajos-grandes', 'agenda-llena', 'nueva-zona', 'otro')),
  business_url         text check (business_url is null or char_length(business_url) <= 300),
  reminder_24h_sent_at timestamptz,
  reminder_1h_sent_at  timestamptz,
  cancel_reason        text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  notifications        jsonb not null default '{}'::jsonb,
  check (end_at > start_at),
  -- ANTI-DUPLICADOS: dos reservas activas nunca se solapan.
  constraint bookings_no_overlap exclude using gist (
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status in ('confirmada', 'reprogramada'))
);

create index bookings_start_at_idx on public.bookings (start_at);
create index bookings_status_idx   on public.bookings (status);
create index bookings_lead_id_idx  on public.bookings (lead_id);

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- Los roles de la API (admin vía PostgREST) solo pueden cambiar `status`.
create or replace function public.bookings_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'Solo se permite cambiar el estado de la reserva'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger bookings_guard_update
  before update on public.bookings
  for each row execute function public.bookings_guard_update();

-- ---------------------------------------------------------------------
-- Historial
-- ---------------------------------------------------------------------
create table public.booking_events (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  action     text not null check (action in (
               'creada', 'reprogramada', 'cancelada', 'estado',
               'google_sync_ok', 'google_sync_fallido',
               'recordatorio_24h', 'recordatorio_1h', 'notificacion')),
  actor      text not null default 'sistema' check (actor in ('visitante', 'admin', 'sistema')),
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index booking_events_booking_idx on public.booking_events (booking_id, created_at desc);

-- Actor de la operación en curso: `app.actor` (lo fijan las funciones RPC);
-- si no, admin cuando hay sesión de usuario, si no sistema.
create or replace function public.current_actor()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('app.actor', true), ''),
    case when auth.uid() is not null then 'admin' else 'sistema' end
  );
$$;

-- Registra creación, cambio de hora y de estado; sincroniza el estado del lead.
create or replace function public.bookings_log_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text := public.current_actor();
begin
  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, action, actor, detail)
    values (new.id, 'creada', v_actor, jsonb_build_object('start_at', new.start_at, 'status', new.status));
    return new;
  end if;

  if new.start_at is distinct from old.start_at then
    insert into public.booking_events (booking_id, action, actor, detail)
    values (new.id, 'reprogramada', v_actor, jsonb_build_object('from', old.start_at, 'to', new.start_at));
  end if;

  if new.status is distinct from old.status
     and not (new.status = 'reprogramada' and new.start_at is distinct from old.start_at) then
    insert into public.booking_events (booking_id, action, actor, detail)
    values (
      new.id,
      case when new.status = 'cancelada' then 'cancelada' else 'estado' end,
      v_actor,
      jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.cancel_reason)
    );
    -- El CRM de prospectos refleja el resultado comercial.
    if new.status = 'cliente_contratado' then
      update public.leads set status = 'cliente_contratado' where id = new.lead_id;
    end if;
  end if;
  return new;
end;
$$;

create trigger bookings_log_changes
  after insert or update on public.bookings
  for each row execute function public.bookings_log_changes();

-- ---------------------------------------------------------------------
-- Integraciones (tokens de Google) — SOLO service role
-- ---------------------------------------------------------------------
create table public.integrations (
  provider         text primary key check (provider in ('google')),
  refresh_token    text,
  access_token     text,
  token_expires_at timestamptz,
  calendar_id      text not null default 'primary' check (char_length(calendar_id) between 1 and 255),
  account_email    text check (account_email is null or char_length(account_email) <= 254),
  status           text not null default 'desconectado' check (status in ('conectado', 'desconectado', 'revocado', 'error')),
  connected_by     uuid,
  updated_at       timestamptz not null default now()
);

create trigger integrations_set_updated_at
  before update on public.integrations
  for each row execute function public.set_updated_at();

-- Estado visible para el admin, SIN tokens.
create or replace function public.integration_status()
returns table (provider text, status text, account_email text, calendar_id text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
    select i.provider, i.status, i.account_email, i.calendar_id, i.updated_at
    from public.integrations i;
end;
$$;

-- ---------------------------------------------------------------------
-- Operaciones atómicas (solo service role, vía Edge Function)
-- ---------------------------------------------------------------------

-- Inserta prospecto + reserva en UNA transacción. Si el horario choca con
-- otra reserva activa lanza 'slot_taken' (SQLSTATE 23P01) y no queda nada.
create or replace function public.create_booking(p_lead jsonb, p_booking jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead_id uuid;
  v_booking_id uuid;
begin
  perform set_config('app.actor', 'visitante', true);

  insert into public.leads (
    full_name, company, email, phone, city, service_type, budget, message, status, source,
    utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid, referrer, landing_page,
    consent, consent_at, ip_hash, user_agent
  ) values (
    p_lead->>'full_name', p_lead->>'company', p_lead->>'email', p_lead->>'phone', p_lead->>'city',
    p_lead->>'service_type', nullif(p_lead->>'budget', ''), nullif(p_lead->>'message', ''),
    'reunion_agendada', coalesce(nullif(p_lead->>'source', ''), 'directo'),
    p_lead->>'utm_source', p_lead->>'utm_medium', p_lead->>'utm_campaign', p_lead->>'utm_term', p_lead->>'utm_content',
    p_lead->>'gclid', p_lead->>'fbclid', p_lead->>'referrer', p_lead->>'landing_page',
    coalesce((p_lead->>'consent')::boolean, false), (p_lead->>'consent_at')::timestamptz,
    p_lead->>'ip_hash', p_lead->>'user_agent'
  ) returning id into v_lead_id;

  insert into public.bookings (
    lead_id, start_at, end_at, timezone, status, manage_token_hash, source,
    utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid, referrer, landing_page,
    consent, consent_at, goal, business_url, google_sync_status, meeting_url
  ) values (
    v_lead_id, (p_booking->>'start_at')::timestamptz, (p_booking->>'end_at')::timestamptz,
    p_booking->>'timezone', 'confirmada', p_booking->>'manage_token_hash',
    coalesce(nullif(p_booking->>'source', ''), 'directo'),
    p_booking->>'utm_source', p_booking->>'utm_medium', p_booking->>'utm_campaign', p_booking->>'utm_term', p_booking->>'utm_content',
    p_booking->>'gclid', p_booking->>'fbclid', p_booking->>'referrer', p_booking->>'landing_page',
    coalesce((p_booking->>'consent')::boolean, false), (p_booking->>'consent_at')::timestamptz,
    nullif(p_booking->>'goal', ''), nullif(p_booking->>'business_url', ''),
    coalesce(nullif(p_booking->>'google_sync_status', ''), 'pendiente'), nullif(p_booking->>'meeting_url', '')
  ) returning id into v_booking_id;

  return jsonb_build_object('booking_id', v_booking_id, 'lead_id', v_lead_id);
exception
  when exclusion_violation then
    raise exception 'slot_taken' using errcode = '23P01', hint = 'El horario ya está reservado';
end;
$$;

create or replace function public.reschedule_booking(
  p_id uuid, p_start timestamptz, p_end timestamptz, p_timezone text, p_actor text default 'visitante'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor', coalesce(p_actor, 'sistema'), true);
  update public.bookings
     set start_at = p_start,
         end_at = p_end,
         timezone = coalesce(nullif(p_timezone, ''), timezone),
         status = 'reprogramada',
         reminder_24h_sent_at = null,
         reminder_1h_sent_at = null
   where id = p_id and status in ('confirmada', 'reprogramada');
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
exception
  when exclusion_violation then
    raise exception 'slot_taken' using errcode = '23P01', hint = 'El horario ya está reservado';
end;
$$;

create or replace function public.cancel_booking(p_id uuid, p_reason text default null, p_actor text default 'visitante')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor', coalesce(p_actor, 'sistema'), true);
  update public.bookings
     set status = 'cancelada',
         cancel_reason = left(nullif(btrim(p_reason), ''), 500)
   where id = p_id and status in ('confirmada', 'reprogramada');
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Marca un recordatorio como enviado SOLO si no lo estaba (evita duplicados
-- aunque dos ejecuciones del cron coincidan). Devuelve true si "lo ganó".
create or replace function public.claim_reminder(p_id uuid, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if p_kind = '24h' then
    update public.bookings set reminder_24h_sent_at = now()
     where id = p_id and reminder_24h_sent_at is null and status in ('confirmada', 'reprogramada');
  elsif p_kind = '1h' then
    update public.bookings set reminder_1h_sent_at = now()
     where id = p_id and reminder_1h_sent_at is null and status in ('confirmada', 'reprogramada');
  else
    raise exception 'tipo de recordatorio inválido' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

-- ---------------------------------------------------------------------
-- Estadísticas de reuniones (solo administradores)
-- ---------------------------------------------------------------------
create or replace function public.booking_stats()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total', (select count(*) from public.bookings),
    'upcoming', (select count(*) from public.bookings where status in ('confirmada','reprogramada') and start_at >= now()),
    'completed', (select count(*) from public.bookings where status in ('completada','cliente_contratado')),
    'no_show', (select count(*) from public.bookings where status = 'no_asistio'),
    'cancelled', (select count(*) from public.bookings where status = 'cancelada'),
    'hired', (select count(*) from public.bookings where status = 'cliente_contratado'),
    'attendance_rate', (
      select case when count(*) filter (where status in ('completada','cliente_contratado','no_asistio')) = 0 then null
        else round(100.0 * count(*) filter (where status in ('completada','cliente_contratado'))
                   / count(*) filter (where status in ('completada','cliente_contratado','no_asistio')), 1) end
      from public.bookings
    ),
    'by_status', coalesce((
      select jsonb_agg(jsonb_build_object('status', s.status, 'count', s.n) order by s.n desc)
      from (select status::text as status, count(*) as n from public.bookings group by status) s
    ), '[]'::jsonb),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('source', s.source, 'count', s.n) order by s.n desc)
      from (select source, count(*) as n from public.bookings group by source) s
    ), '[]'::jsonb),
    'by_campaign', coalesce((
      select jsonb_agg(jsonb_build_object('campaign', s.c, 'count', s.n) order by s.n desc)
      from (select coalesce(utm_campaign, '(sin campaña)') as c, count(*) as n from public.bookings group by 1 limit 20) s
    ), '[]'::jsonb),
    'by_week', coalesce((
      select jsonb_agg(jsonb_build_object('week', to_char(w.week, 'YYYY-MM-DD'), 'count', coalesce(c.n, 0)) order by w.week)
      from generate_series(
        date_trunc('week', now()) - interval '11 weeks',
        date_trunc('week', now()),
        interval '1 week'
      ) as w(week)
      left join (
        select date_trunc('week', created_at) as week, count(*) as n
        from public.bookings
        where created_at >= date_trunc('week', now()) - interval '11 weeks'
        group by 1
      ) c on c.week = w.week
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.booking_settings   enable row level security;
alter table public.availability_rules enable row level security;
alter table public.blocked_periods    enable row level security;
alter table public.bookings           enable row level security;
alter table public.booking_events     enable row level security;
alter table public.integrations       enable row level security;   -- sin políticas: solo service role

create policy "booking_settings_select_admin" on public.booking_settings
  for select to authenticated using ((select public.is_admin()));
create policy "booking_settings_update_admin" on public.booking_settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "availability_rules_select_admin" on public.availability_rules
  for select to authenticated using ((select public.is_admin()));
create policy "availability_rules_insert_admin" on public.availability_rules
  for insert to authenticated with check ((select public.is_admin()));
create policy "availability_rules_update_admin" on public.availability_rules
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "availability_rules_delete_admin" on public.availability_rules
  for delete to authenticated using ((select public.is_admin()));

create policy "blocked_periods_select_admin" on public.blocked_periods
  for select to authenticated using ((select public.is_admin()));
create policy "blocked_periods_insert_admin" on public.blocked_periods
  for insert to authenticated with check ((select public.is_admin()));
create policy "blocked_periods_update_admin" on public.blocked_periods
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "blocked_periods_delete_admin" on public.blocked_periods
  for delete to authenticated using ((select public.is_admin()));

create policy "bookings_select_admin" on public.bookings
  for select to authenticated using ((select public.is_admin()));
create policy "bookings_update_admin" on public.bookings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "booking_events_select_admin" on public.booking_events
  for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------
revoke all on table public.booking_settings, public.availability_rules, public.blocked_periods,
                    public.bookings, public.booking_events, public.integrations
  from anon, authenticated, public;

grant select, update on table public.booking_settings to authenticated;
grant select, insert, update, delete on table public.availability_rules to authenticated;
grant select, insert, update, delete on table public.blocked_periods to authenticated;
grant select on table public.bookings to authenticated;
grant update (status) on table public.bookings to authenticated;   -- solo la columna status
grant select on table public.booking_events to authenticated;

grant all on table public.booking_settings, public.availability_rules, public.blocked_periods,
                   public.bookings, public.booking_events, public.integrations
  to service_role;

revoke execute on function public.create_booking(jsonb, jsonb)                                  from public, anon, authenticated;
revoke execute on function public.reschedule_booking(uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
revoke execute on function public.cancel_booking(uuid, text, text)                              from public, anon, authenticated;
revoke execute on function public.claim_reminder(uuid, text)                                    from public, anon, authenticated;
revoke execute on function public.integration_status()                                          from public, anon;
revoke execute on function public.booking_stats()                                               from public, anon;
revoke execute on function public.bookings_log_changes()                                        from public, anon, authenticated;
revoke execute on function public.bookings_guard_update()                                       from public, anon;
revoke execute on function public.booking_settings_validate()                                   from public, anon;
revoke execute on function public.current_actor()                                               from public, anon;

grant execute on function public.create_booking(jsonb, jsonb)                                  to service_role;
grant execute on function public.reschedule_booking(uuid, timestamptz, timestamptz, text, text) to service_role;
grant execute on function public.cancel_booking(uuid, text, text)                              to service_role;
grant execute on function public.claim_reminder(uuid, text)                                    to service_role;
grant execute on function public.integration_status()                                          to authenticated, service_role;
grant execute on function public.booking_stats()                                               to authenticated, service_role;
grant execute on function public.current_actor()                                               to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Semilla: ajustes por defecto + lunes a viernes 09:00–12:30 y 16:00–17:30
-- (mismos valores que DEFAULT_SETTINGS / DEFAULT_RULES de booking-core.ts)
-- ---------------------------------------------------------------------
insert into public.booking_settings (id) values (1) on conflict (id) do nothing;

insert into public.availability_rules (weekday, start_time, end_time)
select d, t.s, t.e
from generate_series(1, 5) as d
cross join (values ('09:00'::time, '12:30'::time), ('16:00'::time, '17:30'::time)) as t(s, e);

-- Recordatorios automáticos: ver supabase/cron.sql (pg_cron + pg_net).
