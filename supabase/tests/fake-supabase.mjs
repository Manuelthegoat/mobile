// A stand-in for Supabase, for trying the app without an account: the real migration in an in-memory
// Postgres, behind the same web addresses. Everything is lost when it stops. Never use it for real people.
//   node supabase/tests/fake-supabase.mjs 54399
// Set OWNER=some_username to make that person the team owner when they join, and post to
// /test/close-voting to run out the clock on every open event vote.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { database } from './harness.mjs';

const h = await database({ seed: true }), files = new Map(), people = new Map(), port = Number(process.argv[2] || 54399);
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = p => { const exp = Math.floor(Date.now() / 1000) + 36000; return { access_token: `${b64({ alg: 'none' })}.${b64({ sub: p.id, exp, role: 'authenticated' })}.x`, token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: randomUUID(), user: user(p) }; };
const user = p => ({ id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: {}, user_metadata: {}, identities: [], created_at: new Date().toISOString() });
http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, apikey, content-type, x-client-info, x-upsert, cache-control, content-profile, accept-profile, x-supabase-api-version', 'Access-Control-Allow-Methods': '*, DELETE, PUT' };
  const send = (code, body) => res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }).end(body === undefined ? '' : JSON.stringify(body ?? null));
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks), url = new URL(req.url, 'http://x'), path = decodeURIComponent(url.pathname), json = () => (raw.length ? JSON.parse(raw) : {});
  let uid = null; try { uid = JSON.parse(Buffer.from((req.headers.authorization || '').split('.')[1], 'base64url')).sub; } catch { /* signed out */ }
  try {
    if (path === '/auth/v1/signup') {
      const b = json(), id = randomUUID();
      if (people.has(b.email)) return send(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
      await h.db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)', [id, b.email, b.data]);
      if (process.env.OWNER && b.data?.username === process.env.OWNER) await h.db.query("insert into public.team values ($1, 'owner')", [id]);
      people.set(b.email, { id, email: b.email, password: b.password });
      return send(200, session(people.get(b.email)));
    }
    if (path === '/auth/v1/token') { const b = json(), p = people.get(b.email); return p && p.password === b.password ? send(200, session(p)) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }); }
    if (path === '/auth/v1/user') { const p = [...people.values()].find(x => x.id === uid); return p ? send(200, user(p)) : send(401, { msg: 'no' }); }
    if (path === '/test/close-voting') { await h.db.query("update public.events set ends_at = now() where status = 'voting'"); return send(200, null); }
    if (path === '/auth/v1/logout') return send(204);
    if (path.startsWith('/rest/v1/rpc/')) return send(200, (await h.rpc(uid, path.slice(13), json())) ?? null);
    const inBucket = path.match(/^\/storage\/v1\/object\/(public\/|list\/)?(fits|events)(?:\/(.+))?$/), [, how, bucket, file] = inBucket ?? [];
    if (how === 'public/') { const f = files.get(bucket + '/' + file); return f ? res.writeHead(200, { ...cors, 'Content-Type': 'image/jpeg' }).end(f) : send(404, { message: 'missing' }); }
    if (how === 'list/') { const b = json(), rows = await h.as(uid, t => t.query("select name from storage.objects where bucket_id=$2 and name like $1", [b.prefix + '/%', bucket])); return send(200, rows.rows.map(r => ({ name: r.name.split('/')[1], id: r.name }))); }
    if (bucket && !file && req.method === 'DELETE') { const out = []; for (const n of json().prefixes) { const r = await h.as(uid, t => t.query("delete from storage.objects where bucket_id=$2 and name=$1 returning name", [n, bucket])); if (r.rows.length) { files.delete(bucket + '/' + n); out.push(r.rows[0]); } } return send(200, out); }
    if (bucket && file) { const name = file; if (raw[0] !== 0xff || raw[1] !== 0xd8) return send(415, { message: 'not a jpeg' }); await h.as(uid, t => t.query("insert into storage.objects (bucket_id, name) values ($2, $1)", [name, bucket])); files.set(bucket + '/' + name, raw); return send(200, { Key: bucket + '/' + name, Id: randomUUID() }); }
    send(404, { message: 'Not in the stand-in: ' + path });
  } catch (e) { send(400, { code: 'P0001', message: e.message }); }
}).listen(port, () => console.log(`Stand-in Supabase on http://localhost:${port}`));
