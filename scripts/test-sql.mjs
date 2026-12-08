// Prueba la migración SQL con PGlite (Postgres en WASM, sin Docker).
// Uso: node scripts/test-sql.mjs
//
// Se crea un stub mínimo de Supabase: esquema `auth` (auth.users, auth.uid()),
// roles anon / authenticated / service_role (este con BYPASSRLS) y los
// privilegios por defecto que Supabase concede en `public`, para comprobar que
// la migración los revoca correctamente.
//
// Limitaciones conocidas del stub (no afectan a lo que se verifica):
//   * auth.uid() lee `request.jwt.claim.sub`; en Supabase real también acepta
//     `request.jwt.claims` (JSON). La lógica RLS es idéntica.
//   * No hay PostgREST: se simula cada petición con SET LOCAL ROLE + el claim.
//   * PGlite corre como superusuario `postgres`; las pruebas cambian de rol
//     dentro de una transacción para que RLS y privilegios se apliquen.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(join(root, "supabase/migrations/20261208000000_init.sql"), "utf8");
const bookingsMigration = readFileSync(join(root, "supabase/migrations/20261209000000_bookings.sql"), "utf8");

const STUB = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- Igual que Supabase: todo concedido por defecto en public.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

let passed = 0;
let failed = 0;
function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${extra}`);
  }
}

const db = await PGlite.create({ extensions: { btree_gist } });
await db.exec(STUB);
await db.exec(migration);
await db.exec(bookingsMigration);

/** Ejecuta una consulta como un rol y usuario dados. Devuelve {rows, affected} o {error}. */
async function as(role, sub, sql, params = []) {
  try {
    return await db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub ?? ""]);
      const r = await tx.query(sql, params);
      return { rows: r.rows, affected: r.affectedRows ?? 0 };
    });
  } catch (error) {
    return { error: String(error?.message ?? error), code: error?.code };
  }
}
const denied = (r) => !!r.error && /permission denied|row-level security|Solo se permite|No autorizado/i.test(r.error);

// --- Datos base (como superusuario, equivalente al SQL Editor) ---
const users = await db.query(
  `insert into auth.users(email) values ('admin@x.com'),('user@x.com'),('admin2@x.com') returning id, email`,
);
const ADMIN = users.rows[0].id;
const USER = users.rows[1].id;
const ADMIN2 = users.rows[2].id;
await db.query(`insert into public.admin_users(user_id,email) select id,email from auth.users where email in ('admin@x.com','admin2@x.com')`);

const LEAD_SQL = `insert into public.leads(full_name,company,email,phone,city,service_type,budget,source,consent,consent_at)
  values ('Ana Pérez','Pinturas Ana','ana@x.com','5512345678','CDMX','residencial','5000-10000','facebook',true,now()) returning id`;

console.log("service_role");
const ins = await as("service_role", null, LEAD_SQL);
check("service_role inserta lead", !ins.error && ins.rows.length === 1, ins.error);
const LEAD = ins.rows?.[0]?.id;
const r2 = await as("service_role", null, `insert into public.submission_log(ip_hash) values ('abc') returning id`);
check("service_role inserta submission_log", !r2.error, r2.error);
const r3 = await as("service_role", null, `select public.purge_submission_log() as n`);
check("service_role ejecuta purge_submission_log", !r3.error && r3.rows[0].n === 0, r3.error);
const bad = await as("service_role", null, LEAD_SQL.replace("'residencial'", "'pirata'"));
check("CHECK rechaza service_type inválido", !!bad.error);
const bad2 = await as("service_role", null, LEAD_SQL.replace("'5512345678'", "'55-1234'"));
check("CHECK rechaza teléfono no normalizado", !!bad2.error);
const bad3 = await as("service_role", null, LEAD_SQL.replace("true,now()", "false,now()"));
check("CHECK exige consent = true", !!bad3.error);

console.log("anon");
check("anon NO lee leads", denied(await as("anon", null, `select * from public.leads`)));
check("anon NO inserta leads", denied(await as("anon", null, LEAD_SQL)));
check("anon NO lee submission_log", denied(await as("anon", null, `select * from public.submission_log`)));
check("anon NO inserta submission_log", denied(await as("anon", null, `insert into public.submission_log(ip_hash) values ('x')`)));
check("anon NO lee lead_notes", denied(await as("anon", null, `select * from public.lead_notes`)));
check("anon NO ejecuta lead_stats", denied(await as("anon", null, `select public.lead_stats()`)));

console.log("authenticated sin admin");
const u1 = await as("authenticated", USER, `select * from public.leads`);
check("no-admin ve 0 leads", !u1.error && u1.rows.length === 0, u1.error);
check("no-admin NO inserta leads", denied(await as("authenticated", USER, LEAD_SQL)));
const u2 = await as("authenticated", USER, `update public.leads set status='contactado' where id=$1`, [LEAD]);
check("no-admin no actualiza (0 filas)", !u2.error && u2.affected === 0, JSON.stringify(u2));
check("no-admin NO borra leads", denied(await as("authenticated", USER, `delete from public.leads`)));
check(
  "no-admin NO crea notas",
  denied(await as("authenticated", USER, `insert into public.lead_notes(lead_id, body) values ($1,'hola')`, [LEAD])),
);
const u3 = await as("authenticated", USER, `select * from public.admin_users`);
check("no-admin ve 0 filas de admin_users", !u3.error && u3.rows.length === 0, u3.error);
check("no-admin NO ejecuta lead_stats", denied(await as("authenticated", USER, `select public.lead_stats()`)));
check("authenticated NO lee submission_log", denied(await as("authenticated", USER, `select * from public.submission_log`)));
check("authenticated NO ejecuta purge", denied(await as("authenticated", ADMIN, `select public.purge_submission_log()`)));

console.log("authenticated admin");
const a1 = await as("authenticated", ADMIN, `select * from public.leads`);
check("admin lee leads", !a1.error && a1.rows.length === 1, a1.error);
const before = a1.rows?.[0]?.updated_at;
const a2 = await as("authenticated", ADMIN, `update public.leads set status='contactado' where id=$1 returning status, updated_at`, [LEAD]);
check("admin cambia status", !a2.error && a2.rows[0]?.status === "contactado", a2.error);
check("updated_at se actualiza", !a2.error && new Date(a2.rows[0].updated_at) >= new Date(before));
check("admin NO cambia full_name", denied(await as("authenticated", ADMIN, `update public.leads set full_name='X Y' where id=$1`, [LEAD])));
check("admin NO cambia notifications", denied(await as("authenticated", ADMIN, `update public.leads set notifications='{}' where id=$1`, [LEAD])));
check("admin NO borra leads", denied(await as("authenticated", ADMIN, `delete from public.leads where id=$1`, [LEAD])));
check("admin NO inserta leads", denied(await as("authenticated", ADMIN, LEAD_SQL)));
const a3 = await as(
  "authenticated",
  ADMIN,
  `insert into public.lead_notes(lead_id, body) values ($1,'  Llamar el lunes  ') returning author_id, author_email, body`,
  [LEAD],
);
check("admin crea nota", !a3.error && a3.rows.length === 1, a3.error);
check("nota con autor de la sesión", a3.rows?.[0]?.author_id === ADMIN && a3.rows?.[0]?.author_email === "admin@x.com");
check("nota recortada", a3.rows?.[0]?.body === "Llamar el lunes");
check(
  "admin NO suplanta autor de nota",
  denied(await as("authenticated", ADMIN, `insert into public.lead_notes(lead_id, body, author_id) values ($1,'x',$2)`, [LEAD, USER])),
);
check(
  "nota vacía rechazada",
  !!(await as("authenticated", ADMIN, `insert into public.lead_notes(lead_id, body) values ($1,'   ')`, [LEAD])).error,
);
const a4 = await as("authenticated", ADMIN2, `select * from public.lead_notes where lead_id=$1`, [LEAD]);
check("otro admin lee notas", !a4.error && a4.rows.length === 1, a4.error);
const u4 = await as("authenticated", USER, `select * from public.lead_notes`);
check("no-admin ve 0 notas", !u4.error && u4.rows.length === 0, u4.error);
const a5 = await as("authenticated", ADMIN, `select * from public.admin_users`);
check("admin ve solo su fila en admin_users", !a5.error && a5.rows.length === 1 && a5.rows[0].user_id === ADMIN, a5.error);
check("admin NO se auto-inserta otros admins", denied(await as("authenticated", ADMIN, `insert into public.admin_users(user_id) values ($1)`, [USER])));
const a6 = await as("authenticated", ADMIN, `select public.lead_stats() as s`);
const s = a6.rows?.[0]?.s;
check("admin ejecuta lead_stats", !a6.error && s?.total === 1, a6.error);
check("lead_stats tiene 12 semanas", Array.isArray(s?.by_week) && s.by_week.length === 12);
check("lead_stats por estado", s?.by_status?.[0]?.status === "contactado" && s.by_status[0].count === 1);
check("lead_stats por fuente", s?.by_source?.[0]?.source === "facebook");

const del = await db.query(`delete from public.leads where id=$1`, [LEAD]);
const left = await db.query(`select count(*)::int n from public.lead_notes`);
check("borrar lead borra sus notas (cascade)", del.affectedRows === 1 && left.rows[0].n === 0);

// =====================================================================
// RESERVAS (20261209000000_bookings.sql)
// =====================================================================
console.log("reservas: semilla");
const seedS = await db.query(`select * from public.booking_settings`);
check("fila única de ajustes con valores por defecto", seedS.rows.length === 1 && seedS.rows[0].duration_min === 30 && seedS.rows[0].admin_timezone === "America/Hermosillo");
const seedR = await db.query(`select weekday, start_time::text s, end_time::text e from public.availability_rules order by weekday, start_time`);
check("10 reglas lun–vie 09:00–12:30 y 16:00–17:30", seedR.rows.length === 10 && seedR.rows[0].s === "09:00:00" && seedR.rows[1].e === "17:30:00");
check("btree_gist instalado", (await db.query(`select 1 from pg_extension where extname='btree_gist'`)).rows.length === 1);

const hash = (n) => n.toString(16).padStart(64, "0");
const leadJson = (email) =>
  JSON.stringify({ full_name: "Ana Pérez", company: "Pinturas Ana", email, phone: "5512345678", city: "CDMX", service_type: "residencial", consent: true, consent_at: new Date().toISOString(), source: "facebook", utm_campaign: "dic" });
const bookingJson = (start, end, n) =>
  JSON.stringify({ start_at: start, end_at: end, timezone: "America/Mexico_City", manage_token_hash: hash(n), source: "facebook", utm_campaign: "dic", consent: true, consent_at: new Date().toISOString(), goal: "agenda-llena" });
const create = (email, start, end, n) =>
  as("service_role", null, `select public.create_booking($1::jsonb, $2::jsonb) as r`, [leadJson(email), bookingJson(start, end, n)]);

console.log("reservas: create_booking y exclusión");
const T0 = "2027-01-12T16:00:00Z";
const T1 = "2027-01-12T16:30:00Z";
const leadsBefore = (await db.query(`select count(*)::int n from public.leads`)).rows[0].n;
const c1 = await create("a@x.com", T0, T1, 1);
check("service_role crea reserva (lead + booking)", !c1.error && !!c1.rows[0].r.booking_id && !!c1.rows[0].r.lead_id, c1.error);
const B1 = c1.rows?.[0]?.r?.booking_id;
const L1 = c1.rows?.[0]?.r?.lead_id;
const l1 = await db.query(`select status from public.leads where id=$1`, [L1]);
check("lead creado con estado reunion_agendada", l1.rows[0]?.status === "reunion_agendada");
const ev1 = await db.query(`select action, actor from public.booking_events where booking_id=$1`, [B1]);
check("historial 'creada' por visitante", ev1.rows.length === 1 && ev1.rows[0].action === "creada" && ev1.rows[0].actor === "visitante");

// Dos reservas solapadas lanzadas a la vez (PGlite serializa, la garantía la da la restricción).
const [ca, cb] = await Promise.all([
  create("b@x.com", "2027-01-12T17:00:00Z", "2027-01-12T17:30:00Z", 2),
  create("c@x.com", "2027-01-12T17:15:00Z", "2027-01-12T17:45:00Z", 3),
]);
const okOne = [ca, cb].filter((r) => !r.error).length === 1;
const loser = [ca, cb].find((r) => r.error);
check("dos solapadas concurrentes: solo una gana", okOne, [ca.error, cb.error]);
check("la perdedora falla con slot_taken (23P01)", !!loser && /slot_taken/.test(loser.error) && loser.code === "23P01", loser);
const dupSame = await create("d@x.com", T0, T1, 4);
check("mismo horario exacto → slot_taken", !!dupSame.error && dupSame.code === "23P01");
const leadsAfter = (await db.query(`select count(*)::int n from public.leads`)).rows[0].n;
check("la transacción fallida no deja leads huérfanos", leadsAfter === leadsBefore + 2, { leadsBefore, leadsAfter });
const adj = await create("e@x.com", T1, "2027-01-12T17:00:00Z", 5);
check("horario contiguo [) se permite", !adj.error, adj.error);
const B_ADJ = adj.rows?.[0]?.r?.booking_id;
const badHash = await as("service_role", null, `select public.create_booking($1::jsonb, $2::jsonb)`, [leadJson("f@x.com"), bookingJson("2027-02-01T16:00:00Z", "2027-02-01T16:30:00Z", 6).replace(hash(6), "token-en-claro")]);
check("manage_token_hash debe ser sha256 hex (nunca el token)", !!badHash.error);

console.log("reservas: cancelar / reprogramar");
const cx = await as("service_role", null, `select public.cancel_booking($1, 'No puedo', 'visitante')`, [B1]);
check("cancel_booking", !cx.error, cx.error);
const evc = await db.query(`select action, actor, detail from public.booking_events where booking_id=$1 order by created_at`, [B1]);
check("historial 'cancelada' con actor y motivo", evc.rows.some((e) => e.action === "cancelada" && e.actor === "visitante" && e.detail.reason === "No puedo"));
const reuse = await create("g@x.com", T0, T1, 7);
check("la cancelada libera el horario", !reuse.error, reuse.error);
const B2 = reuse.rows?.[0]?.r?.booking_id;
const cx2 = await as("service_role", null, `select public.cancel_booking($1, null, 'visitante')`, [B1]);
check("cancelar una ya cancelada → not_found (P0002)", cx2.code === "P0002");
const rsBad = await as("service_role", null, `select public.reschedule_booking($1, $2, $3, 'Europe/Madrid', 'visitante')`, [B2, T1, "2027-01-12T17:00:00Z"]);
check("reprogramar a horario ocupado → slot_taken", rsBad.code === "23P01");
const rsOk = await as("service_role", null, `select public.reschedule_booking($1, $2, $3, 'Europe/Madrid', 'admin')`, [B2, "2027-01-13T16:00:00Z", "2027-01-13T16:30:00Z"]);
check("reprogramar a horario libre", !rsOk.error, rsOk.error);
const b2 = await db.query(`select status, timezone from public.bookings where id=$1`, [B2]);
check("queda 'reprogramada' con nueva tz", b2.rows[0].status === "reprogramada" && b2.rows[0].timezone === "Europe/Madrid");
const evr = await db.query(`select action, actor from public.booking_events where booking_id=$1`, [B2]);
check("historial 'reprogramada' (sin 'estado' duplicado)", evr.rows.filter((e) => e.action === "reprogramada").length === 1 && !evr.rows.some((e) => e.action === "estado") && evr.rows.find((e) => e.action === "reprogramada").actor === "admin");
const cl1 = await as("service_role", null, `select public.claim_reminder($1, '24h') as ok`, [B2]);
const cl2 = await as("service_role", null, `select public.claim_reminder($1, '24h') as ok`, [B2]);
check("claim_reminder: primera vez true, segunda false", cl1.rows?.[0]?.ok === true && cl2.rows?.[0]?.ok === false, [cl1, cl2]);

await db.query(
  `insert into public.integrations(provider, refresh_token, access_token, account_email, status) values ('google','rt-secreto','at-secreto','agencia@gmail.com','conectado')`,
);

console.log("reservas: anon");
check("anon NO lee bookings", denied(await as("anon", null, `select * from public.bookings`)));
check("anon NO lee integrations", denied(await as("anon", null, `select * from public.integrations`)));
check("anon NO lee booking_settings", denied(await as("anon", null, `select * from public.booking_settings`)));
check("anon NO lee availability_rules", denied(await as("anon", null, `select * from public.availability_rules`)));
check("anon NO lee booking_events", denied(await as("anon", null, `select * from public.booking_events`)));
check("anon NO ejecuta create_booking", denied(await as("anon", null, `select public.create_booking('{}'::jsonb,'{}'::jsonb)`)));
check("anon NO ejecuta integration_status", denied(await as("anon", null, `select * from public.integration_status()`)));
check("anon NO ejecuta claim_reminder", denied(await as("anon", null, `select public.claim_reminder($1,'1h')`, [B2])));

console.log("reservas: authenticated sin admin");
const nb = await as("authenticated", USER, `select * from public.bookings`);
check("no-admin ve 0 reservas", !nb.error && nb.rows.length === 0, nb.error);
check("no-admin NO lee integrations", denied(await as("authenticated", USER, `select * from public.integrations`)));
check("no-admin NO ejecuta integration_status", denied(await as("authenticated", USER, `select * from public.integration_status()`)));
check("no-admin NO ejecuta booking_stats", denied(await as("authenticated", USER, `select public.booking_stats()`)));
check("no-admin NO crea reglas", denied(await as("authenticated", USER, `insert into public.availability_rules(weekday,start_time,end_time) values (6,'10:00','11:00')`)));
const nu = await as("authenticated", USER, `update public.booking_settings set duration_min=60`);
check("no-admin no cambia ajustes (0 filas)", !nu.error && nu.affected === 0, nu);
check("authenticated NO ejecuta reschedule_booking", denied(await as("authenticated", ADMIN, `select public.reschedule_booking($1, now(), now() + interval '30 min', 'UTC', 'admin')`, [B2])));
check("authenticated NO ejecuta cancel_booking", denied(await as("authenticated", ADMIN, `select public.cancel_booking($1)`, [B2])));

console.log("reservas: admin");
const ab = await as("authenticated", ADMIN, `select b.id, l.full_name from public.bookings b join public.leads l on l.id = b.lead_id`);
check("admin lee reservas con su prospecto", !ab.error && ab.rows.length >= 3, ab.error);
check("admin NO lee integrations directamente", denied(await as("authenticated", ADMIN, `select * from public.integrations`)));
const is = await as("authenticated", ADMIN, `select * from public.integration_status()`);
check("admin ve integration_status sin tokens", !is.error && is.rows[0]?.status === "conectado" && is.rows[0]?.account_email === "agencia@gmail.com" && !JSON.stringify(is.rows).includes("secreto"), is);
const st1 = await as("authenticated", ADMIN, `update public.bookings set status='completada' where id=$1 returning status`, [B2]);
check("admin cambia status", !st1.error && st1.rows[0]?.status === "completada", st1.error);
const evs = await db.query(`select action, actor, detail from public.booking_events where booking_id=$1 and action='estado'`, [B2]);
check("historial 'estado' por admin", evs.rows.length === 1 && evs.rows[0].actor === "admin" && evs.rows[0].detail.to === "completada");
const st2 = await as("authenticated", ADMIN, `update public.bookings set status='cliente_contratado' where id=$1`, [B2]);
const lead2 = await db.query(`select l.status from public.leads l join public.bookings b on b.lead_id=l.id where b.id=$1`, [B2]);
check("cliente_contratado se refleja en el lead", !st2.error && lead2.rows[0]?.status === "cliente_contratado", st2.error);
check("admin NO cambia start_at", denied(await as("authenticated", ADMIN, `update public.bookings set start_at=now() where id=$1`, [B2])));
check("admin NO cambia meeting_url", denied(await as("authenticated", ADMIN, `update public.bookings set meeting_url='https://evil' where id=$1`, [B2])));
check("admin NO cambia manage_token_hash", denied(await as("authenticated", ADMIN, `update public.bookings set manage_token_hash=$2 where id=$1`, [B2, hash(99)])));
check("admin NO borra reservas", denied(await as("authenticated", ADMIN, `delete from public.bookings where id=$1`, [B2])));
check("admin NO inserta reservas", denied(await as("authenticated", ADMIN, `insert into public.bookings(lead_id,start_at,end_at,timezone,manage_token_hash,consent) values ($1, now(), now()+interval '1h','UTC',$2,true)`, [L1, hash(50)])));
check("admin NO inserta historial", denied(await as("authenticated", ADMIN, `insert into public.booking_events(booking_id, action) values ($1,'creada')`, [B2])));
const occupy = await create("h@x.com", T0, T1, 8); // vuelve a ocupar el horario de B1 (cancelada)
check("se ocupa de nuevo el horario de la cancelada", !occupy.error, occupy.error);
const reactivate = await as("authenticated", ADMIN, `update public.bookings set status='confirmada' where id=$1`, [B1]);
check("exclusión también vigila al admin (reactivar cancelada sobre horario ocupado)", !!reactivate.error && reactivate.code === "23P01", reactivate);
const ar = await as("authenticated", ADMIN, `insert into public.availability_rules(weekday,start_time,end_time) values (6,'10:00','12:00') returning id`);
check("admin crea regla", !ar.error && ar.rows.length === 1, ar.error);
check("regla con inicio >= fin rechazada", !!(await as("authenticated", ADMIN, `insert into public.availability_rules(weekday,start_time,end_time) values (6,'12:00','10:00')`)).error);
const ad = await as("authenticated", ADMIN, `delete from public.availability_rules where id=$1`, [ar.rows?.[0]?.id]);
check("admin borra regla", !ad.error && ad.affected === 1, ad);
const bp = await as("authenticated", ADMIN, `insert into public.blocked_periods(start_at,end_at,kind,reason) values ('2027-01-20T07:00Z','2027-01-21T07:00Z','fecha','Feriado') returning created_by`);
check("admin crea bloqueo (autor = sesión)", !bp.error && bp.rows[0]?.created_by === ADMIN, bp.error);
check("bloqueo con fin <= inicio rechazado", !!(await as("authenticated", ADMIN, `insert into public.blocked_periods(start_at,end_at,kind) values ('2027-01-21T07:00Z','2027-01-20T07:00Z','fecha')`)).error);
check("tipo de bloqueo inválido rechazado", !!(await as("authenticated", ADMIN, `insert into public.blocked_periods(start_at,end_at,kind) values ('2027-01-20T07:00Z','2027-01-21T07:00Z','otro')`)).error);
const su = await as("authenticated", ADMIN, `update public.booking_settings set duration_min=45, buffer_min=10, notifications = notifications || '{"reminder_1h":false}' returning duration_min, notifications`);
check("admin actualiza ajustes", !su.error && su.rows[0]?.duration_min === 45 && su.rows[0]?.notifications?.reminder_1h === false, su.error);
check("zona horaria inválida rechazada", !!(await as("authenticated", ADMIN, `update public.booking_settings set admin_timezone='Marte/Base'`)).error);
check("duración fuera de rango rechazada", !!(await as("authenticated", ADMIN, `update public.booking_settings set duration_min=5`)).error);
check("enlace de videollamada no https rechazado", !!(await as("authenticated", ADMIN, `update public.booking_settings set meeting_url_fallback='http://zoom.us/x'`)).error);
check("admin NO inserta otra fila de ajustes", denied(await as("authenticated", ADMIN, `insert into public.booking_settings(id) values (2)`)));
const bs = await as("authenticated", ADMIN, `select public.booking_stats() as s`);
const bst = bs.rows?.[0]?.s;
check("admin ejecuta booking_stats", !bs.error && bst?.total >= 3 && bst.hired === 1 && Array.isArray(bst.by_week) && bst.by_week.length === 12, bs.error ?? bst);
check("booking_stats: tasa de asistencia y por campaña", bst?.attendance_rate === 100 && bst.by_campaign?.[0]?.campaign === "dic");
const evAll = await as("authenticated", ADMIN, `select count(*)::int n from public.booking_events`);
check("admin lee historial", !evAll.error && evAll.rows[0].n > 5);
void B_ADJ;

await db.close();
console.log(`\nSQL: ${passed} ok, ${failed} fallidas`);
if (failed > 0) process.exit(1);
