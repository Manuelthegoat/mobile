import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './harness.mjs';

let h, owner, editor, scout;
const no = (p, re) => assert.rejects(p, re), day = new Date().toISOString().slice(0, 10);
const ask = (u, link = 'instagram.com/me', kind = 'person') => h.rpc(u, 'request_verification', { p_kind: kind, p_link: link });
const rename = (u, name) => h.rpc(u, 'update_profile', { p_name: name, p_bio: 'hi', p_style: [], p_avatar: null });
const waiting = async u => (await h.rpc(owner, 'verify_queue')).waiting.find(w => w.user.id === u);
const decide = (by, u, ok, sent, why = '') => h.rpc(by, 'decide_verification', { p_user: u, p_ok: ok, p_sent: sent, p_why: why });
const ticked = async u => (await h.rpc(u, 'whoami')).verified;
before(async () => {
  h = await database();
  [owner, editor, scout] = [await h.signUp('boss'), await h.signUp('edith'), await h.signUp('scouty')];
  await h.db.query("insert into team values ($1,'owner'), ($2,'editor'), ($3,'scout')", [owner, editor, scout]);
});
after(() => h.db.close());

test('ask, get checked, get the tick everywhere', async () => {
  const u = await h.signUp('ada'), first = await h.rpc(u, 'verification');
  assert.equal(first.status, 'new'); assert.match(first.code, /^FIT-[0-9A-F]{6}$/);
  assert.equal((await h.rpc(u, 'verification')).code, first.code);
  await ask(u); const w = await waiting(u);
  assert.equal(w.link, 'https://instagram.com/me'); assert.equal(w.code, first.code); assert.equal(await ticked(u), false);
  await decide(editor, u, true, w.sent);
  assert.equal(await ticked(u), true); assert.equal((await h.rpc(scout, 'get_profile', { p_username: 'ada', p_day: day })).user.verified, true);
  const n = (await h.rpc(u, 'inbox'))[0]; assert.equal(n.kind, 'verified'); assert.equal(n.ref, 'ada'); assert.equal(n.actor, null);
  await no(ask(u), /already verified/); await no(decide(editor, u, true, w.sent), /already been handled/);
  await decide(editor, u, false, null, 'Account was sold');
  assert.equal(await ticked(u), false); assert.equal((await h.rpc(u, 'verification')).why, 'Account was sold'); assert.equal((await h.rpc(u, 'inbox'))[0].kind, 'verify-off');
});

test('only editors decide, and never on themselves', async () => {
  const u = await h.signUp('bola'); await ask(u); const w = await waiting(u);
  for (const x of [u, scout]) { await no(h.rpc(x, 'verify_queue'), /team/); await no(decide(x, u, true, w.sent), /team/); }
  await ask(editor); await no(decide(editor, editor, true, (await waiting(editor)).sent), /Someone else/);
  await no(h.rpc(null, 'verification'), /permission denied/);
  const quiet = await h.signUp('quiet'); await no(decide(owner, quiet, true, null), /already been handled/); assert.equal(await ticked(quiet), false);
});

test('a new name loses the tick, and a stale decision does nothing', async () => {
  const u = await h.signUp('chidi'); await ask(u); let w = await waiting(u);
  await rename(u, 'Someone Famous'); await no(decide(editor, u, true, w.sent), /changed their request/); assert.equal(await ticked(u), false);
  w = await waiting(u); await ask(u, 'https://x.com/other'); await no(decide(editor, u, true, w.sent), /changed their request/);
  w = await waiting(u); await decide(editor, u, true, w.sent); assert.equal(await ticked(u), true);
  await rename(u, 'Someone Famous'); assert.equal(await ticked(u), true, 'saving the same name keeps it');
  await rename(u, 'Another Name'); assert.equal(await ticked(u), false); assert.equal((await h.rpc(u, 'verification')).status, 'waiting');
});

test('links have to be ordinary web addresses', async () => {
  const u = await h.signUp('dayo');
  for (const l of ['', 'javascript:alert(1)', 'https://instagram.com@evil.example/x', 'localhost', 'https://a b.com', 'x.com/' + 'a'.repeat(200)]) await no(ask(u, l), /doesn’t look right/);
  await no(ask(u, 'x.com/me', 'king'), /person or brand/);
  await ask(u, 'http://www.my-brand.com.ng/about', 'brand'); assert.equal((await waiting(u)).link, 'https://www.my-brand.com.ng/about');
});
