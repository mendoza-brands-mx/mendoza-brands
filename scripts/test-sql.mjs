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

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migration = readFileSync(join(root, "supabase/migrations/20261208000000_init.sql"), "utf8");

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

const db = await PGlite.create();
await db.exec(STUB);
await db.exec(migration);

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
    return { error: String(error?.message ?? error) };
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

await db.close();
console.log(`\nSQL: ${passed} ok, ${failed} fallidas`);
if (failed > 0) process.exit(1);
