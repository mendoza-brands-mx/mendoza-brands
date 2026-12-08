-- =====================================================================
-- CRM de prospectos — esquema inicial
-- Ejecutar en Supabase: SQL Editor (pegar y "Run") o `npx supabase db push`.
--
-- Modelo de seguridad:
--   * El navegador NUNCA inserta: la Edge Function `submit-lead` inserta con
--     service role (que omite RLS).
--   * El panel /admin usa la anon key + sesión de Supabase Auth; RLS solo deja
--     ver/editar a usuarios listados en public.admin_users.
--   * Un administrador solo puede cambiar `status` de un lead (privilegio por
--     columna + trigger de protección) y añadir notas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
create type public.lead_status as enum (
  'nuevo',
  'contactado',
  'reunion_agendada',
  'cotizacion_enviada',
  'cliente_contratado',
  'no_interesado'
);

-- ---------------------------------------------------------------------
-- Administradores
-- ---------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);

-- ¿El usuario autenticado actual es administrador?
-- security definer: lee admin_users sin depender de sus políticas RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users a where a.user_id = (select auth.uid())
  );
$$;

-- ---------------------------------------------------------------------
-- Prospectos
-- ---------------------------------------------------------------------
create table public.leads (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  full_name     text not null check (char_length(full_name) between 2 and 120),
  company       text not null check (char_length(company) between 2 and 120),
  email         text not null check (char_length(email) between 3 and 254 and position('@' in email) > 1),
  phone         text not null check (phone ~ '^[0-9]{10,15}$'),
  city          text not null check (char_length(city) between 2 and 100),
  service_type  text not null check (service_type in ('residencial','comercial','interiores','exteriores','remodelacion','otro')),
  budget        text check (budget is null or budget in ('menos-5000','5000-10000','10000-20000','mas-20000','no-se')),
  message       text check (message is null or char_length(message) <= 1000),

  status        public.lead_status not null default 'nuevo',
  source        text not null default 'directo' check (char_length(source) between 1 and 60),

  utm_source    text check (utm_source   is null or char_length(utm_source)   <= 300),
  utm_medium    text check (utm_medium   is null or char_length(utm_medium)   <= 300),
  utm_campaign  text check (utm_campaign is null or char_length(utm_campaign) <= 300),
  utm_term      text check (utm_term     is null or char_length(utm_term)     <= 300),
  utm_content   text check (utm_content  is null or char_length(utm_content)  <= 300),
  gclid         text check (gclid        is null or char_length(gclid)        <= 300),
  fbclid        text check (fbclid       is null or char_length(fbclid)       <= 300),
  referrer      text check (referrer     is null or char_length(referrer)     <= 300),
  landing_page  text check (landing_page is null or char_length(landing_page) <= 300),

  consent       boolean not null check (consent = true),
  consent_at    timestamptz,
  ip_hash       text check (ip_hash is null or char_length(ip_hash) <= 128),
  user_agent    text check (user_agent is null or char_length(user_agent) <= 500),
  notifications jsonb not null default '{}'::jsonb
);

create index leads_created_at_idx on public.leads (created_at desc);
create index leads_status_idx     on public.leads (status);
create index leads_source_idx     on public.leads (source);

-- updated_at automático
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- Defensa adicional al privilegio por columna: los roles de la API
-- (anon / authenticated) solo pueden modificar `status`.
create or replace function public.leads_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'Solo se permite cambiar el estado del prospecto'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger leads_guard_update
  before update on public.leads
  for each row execute function public.leads_guard_update();

-- ---------------------------------------------------------------------
-- Notas comerciales
-- ---------------------------------------------------------------------
create table public.lead_notes (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads (id) on delete cascade,
  body         text not null check (char_length(btrim(body)) between 1 and 2000),
  author_id    uuid default auth.uid(),
  author_email text,
  created_at   timestamptz not null default now()
);

create index lead_notes_lead_id_idx on public.lead_notes (lead_id, created_at desc);

-- Fija autor y correo desde la sesión (no se puede suplantar desde el cliente).
create or replace function public.lead_notes_set_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ojo: dentro de una función security definer current_user es el dueño,
  -- por eso se decide con auth.uid(): si hay sesión de usuario, manda la sesión.
  if auth.uid() is not null then
    new.author_id := auth.uid();
    new.author_email := (select u.email from auth.users u where u.id = new.author_id);
  elsif new.author_email is null and new.author_id is not null then
    new.author_email := (select u.email from auth.users u where u.id = new.author_id);
  end if;
  new.body := btrim(new.body);
  return new;
end;
$$;

create trigger lead_notes_set_author
  before insert on public.lead_notes
  for each row execute function public.lead_notes_set_author();

-- ---------------------------------------------------------------------
-- Registro de envíos (límite por IP) — solo service role
-- ---------------------------------------------------------------------
create table public.submission_log (
  id         bigserial primary key,
  ip_hash    text not null check (char_length(ip_hash) <= 128),
  created_at timestamptz not null default now()
);

create index submission_log_ip_created_idx on public.submission_log (ip_hash, created_at desc);
create index submission_log_created_idx    on public.submission_log (created_at);

create or replace function public.purge_submission_log()
returns integer
language sql
security definer
set search_path = ''
as $$
  with d as (
    delete from public.submission_log where created_at < now() - interval '24 hours' returning 1
  )
  select count(*)::integer from d;
$$;

-- ---------------------------------------------------------------------
-- Estadísticas (solo administradores)
-- ---------------------------------------------------------------------
create or replace function public.lead_stats()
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
    'total', (select count(*) from public.leads),
    'this_week', (select count(*) from public.leads where created_at >= date_trunc('week', now())),
    'last_7_days', (select count(*) from public.leads where created_at >= now() - interval '7 days'),
    'by_status', coalesce((
      select jsonb_agg(jsonb_build_object('status', s.status, 'count', s.n) order by s.n desc)
      from (select status::text as status, count(*) as n from public.leads group by status) s
    ), '[]'::jsonb),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('source', s.source, 'count', s.n) order by s.n desc)
      from (select source, count(*) as n from public.leads group by source) s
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
        from public.leads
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
alter table public.leads          enable row level security;
alter table public.lead_notes     enable row level security;
alter table public.admin_users    enable row level security;
alter table public.submission_log enable row level security;

-- leads: lectura y actualización solo para administradores.
-- Sin políticas de INSERT/DELETE: solo service role (omite RLS).
create policy "leads_select_admin" on public.leads
  for select to authenticated
  using ((select public.is_admin()));

create policy "leads_update_admin" on public.leads
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- lead_notes: administradores leen y crean (no editan ni borran).
create policy "lead_notes_select_admin" on public.lead_notes
  for select to authenticated
  using ((select public.is_admin()));

create policy "lead_notes_insert_admin" on public.lead_notes
  for insert to authenticated
  with check ((select public.is_admin()) and author_id = (select auth.uid()));

-- admin_users: cada usuario solo ve su propia fila (para que el panel sepa si es admin).
create policy "admin_users_select_self" on public.admin_users
  for select to authenticated
  using (user_id = (select auth.uid()));

-- submission_log: sin políticas → inaccesible salvo service role.

-- ---------------------------------------------------------------------
-- Privilegios (Supabase concede todo por defecto a anon/authenticated:
-- se revoca y se concede lo mínimo).
-- ---------------------------------------------------------------------
revoke all on table public.leads, public.lead_notes, public.admin_users, public.submission_log from anon, authenticated, public;
revoke all on sequence public.submission_log_id_seq from anon, authenticated, public;

grant select on table public.leads to authenticated;
grant update (status) on table public.leads to authenticated;   -- solo la columna status
grant select on table public.lead_notes to authenticated;
grant insert (lead_id, body) on table public.lead_notes to authenticated;
grant select on table public.admin_users to authenticated;

grant all on table public.leads, public.lead_notes, public.admin_users, public.submission_log to service_role;
grant usage, select on sequence public.submission_log_id_seq to service_role;

revoke execute on function public.is_admin()             from public, anon;
revoke execute on function public.lead_stats()           from public, anon;
revoke execute on function public.purge_submission_log() from public, anon, authenticated;
revoke execute on function public.leads_guard_update()   from public, anon;
revoke execute on function public.lead_notes_set_author() from public, anon;
revoke execute on function public.set_updated_at()       from public, anon;

grant execute on function public.is_admin()             to authenticated, service_role;
grant execute on function public.lead_stats()           to authenticated, service_role;
grant execute on function public.purge_submission_log() to service_role;

-- ---------------------------------------------------------------------
-- (Opcional) Purga automática diaria con pg_cron
-- (Dashboard > Database > Extensions > habilita pg_cron y ejecuta):
--   select cron.schedule('purge-submission-log', '0 4 * * *', 'select public.purge_submission_log()');
-- La función submit-lead también purga de forma oportunista.
-- ---------------------------------------------------------------------

-- =====================================================================
-- DAR DE ALTA UN ADMINISTRADOR
-- 1) Authentication > Users > "Add user" (correo + contraseña, marca "Auto Confirm User").
-- 2) Ejecuta en el SQL Editor, cambiando el correo:
--
--   insert into public.admin_users(user_id,email) select id,email from auth.users where email='TU_CORREO';
--
-- Para quitar acceso:
--   delete from public.admin_users where email = 'TU_CORREO';
-- =====================================================================
