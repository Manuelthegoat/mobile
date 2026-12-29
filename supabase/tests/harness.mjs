// Runs the real migration in an in-memory Postgres, with small stand-ins for the parts Supabase provides.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const dir = new URL('../migrations/', import.meta.url);
export async function database({ seed = false, upgrade = false } = {}) {
  const db = await PGlite.create();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text, email text unique, encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique (bucket_id, name));
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    grant usage on schema public, auth, storage to anon, authenticated; grant execute on function auth.uid(), storage.foldername(text) to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  // "upgrade" loads people in after the first file, like a project that was already running.
  for (const [i, f] of files.entries()) { await db.exec(readFileSync(new URL(f, dir), 'utf8')); if (upgrade && i === 0) await db.exec(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8')); }
  if (seed) await db.exec(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8'));

  const types = new Map((await db.query(`select p.proname, a.name, format_type(a.t, null) type from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(p.proargnames, p.proargtypes::oid[]) a(name, t) where n.nspname = 'public'`)).rows.map(r => [r.proname + '.' + r.name, r.type]));
  // Calls a function the way the phone app does: as a signed-in (or anonymous) person.
  const as = (uid, fn) => db.transaction(async t => {
    await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid || '']);
    await t.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return fn(t);
  });
  const rpc = (uid, name, args = {}) => as(uid, async t => {
    if (!/^[a-z_]+$/.test(name)) throw new Error('bad name');
    const keys = Object.keys(args);
    const list = keys.map((k, i) => { const type = types.get(name + '.' + k); if (!type) throw new Error(`${name} has no argument ${k}`); return `${k} => $${i + 1}::${type}`; });
    return (await t.query(`select public.${name}(${list}) r`, keys.map(k => args[k]))).rows[0].r;
  });
  const signUp = async (username, extra = {}) => {
    const id = randomUUID();
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, `${username}@test.invalid`, { username, ...extra }]);
    return id;
  };
  return { db, as, rpc, signUp };
}
