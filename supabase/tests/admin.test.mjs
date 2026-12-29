import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './harness.mjs';
import { THEMES } from '../../src/lib/shared.js';

let h, owner, editor, scout;
const no = (p, re) => assert.rejects(p, re), day = new Date().toISOString().slice(0, 10);
const all = async (q, p) => (await h.db.query(q, p)).rows, val = async (q, p) => Object.values((await all(q, p))[0])[0];
const post = (u, x = {}) => h.rpc(u, 'post_fit', { p_caption: 'x', p_images: [], p_sketch: { top: 'tee' }, p_palette: [], p_tags: [], p_pieces: [], p_brief: false, p_currency: 'NGN', p_day: day, ...x });
const send = (x = {}, by = owner) => h.rpc(by, 'send_broadcast', { p_title: 'Doors open', p_body: 'See you tonight', p_link: '/irl', p_audience: 'all', p_at: null, ...x });
const token = n => `ExponentPushToken[${n.padEnd(22, 'x')}]`;
const answer = (id, code, body) => h.db.query('insert into net._http_response values ($1,$2,$3,null)', [id, code, typeof body === 'string' ? body : JSON.stringify(body)]);
const calls = () => all('select id::int, url, body from net.sent order by id desc');
before(async () => {
  h = await database();
  await h.db.exec(`create schema net; create table net.sent (id bigint generated always as identity primary key, url text, body jsonb); create table net._http_response (id bigint, status_code int, content text, error_msg text);
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql as $$ insert into net.sent (url, body) values (url, body) returning id $$;`);
  [owner, editor, scout] = [await h.signUp('boss'), await h.signUp('edith'), await h.signUp('scouty')];
  await h.db.query("insert into team values ($1,'owner'), ($2,'editor'), ($3,'scout')", [owner, editor, scout]);
});
after(() => h.db.close());

test('the admin site is closed to everyone else', async () => {
  const u = await h.signUp('outsider');
  const editors = [['admin_overview', {}], ['admin_people', {}], ['set_suspended', { p_user: u, p_on: true }], ['give_tick', { p_user: u }], ['admin_content', {}], ['save_brief', { p_day: day, p_title: 'x', p_hint: '' }], ['delete_brief', { p_day: day }], ['save_themes', { p_names: ['x'] }], ['save_banner', { p_title: 'x' }]];
  const owners = [['admin_broadcasts', {}], ['audience_size', { p_audience: 'all' }], ['cancel_broadcast', { p_id: 1 }]];
  for (const [f, a] of [...editors, ...owners]) { await no(h.rpc(u, f, a), /team/); await no(h.rpc(scout, f, a), /team/); await no(h.rpc(null, f, a), /permission denied/); }
  for (const [f, a] of owners) await no(h.rpc(editor, f, a), /team/);
  await no(send({}, editor), /team/); await no(send({}, u), /team/);
  assert.equal(await val('select count(*)::int from broadcasts'), 0);
});

test('a suspended account is locked out and hidden, but can still leave', async () => {
  const u = await h.signUp('rude'), fan = await h.signUp('fan'), { id } = await post(u);
  await h.rpc(u, 'save_device', { p_token: token('rude'), p_platform: 'ios' });
  await h.rpc(editor, 'set_suspended', { p_user: u, p_on: true, p_why: 'Abuse in comments' });
  await no(post(u), /paused/); await no(h.rpc(u, 'feed'), /paused/);
  assert.equal((await h.rpc(u, 'whoami')).suspended, 'Abuse in comments'); assert.equal((await h.rpc(fan, 'whoami')).suspended, null);
  await no(h.rpc(fan, 'get_fit', { p_id: id }), /left the wardrobe/); assert.ok(!(await h.rpc(fan, 'feed', { p_tab: 'new' })).fits.some(f => f.id === id));
  assert.equal(await val('select count(*)::int from devices where user_id=$1', [u]), 0);
  await h.rpc(editor, 'set_suspended', { p_user: u, p_on: false }); assert.ok((await h.rpc(fan, 'get_fit', { p_id: id })).fit);
  await no(h.rpc(editor, 'set_suspended', { p_user: owner, p_on: true }), /off the team/);
  await h.rpc(editor, 'set_suspended', { p_user: u, p_on: true }); assert.equal((await h.rpc(u, 'whoami')).suspended, '');
  assert.deepEqual(await h.rpc(u, 'withdraw_mine'), []); await h.rpc(u, 'delete_me'); assert.equal(await val('select count(*)::int from profiles where id=$1', [u]), 0);
});

test('briefs, themes and the banner reach the app', async () => {
  const u = await h.signUp('reader'), c = () => h.rpc(u, 'content', { p_day: day });
  assert.equal((await c()).brief, null); assert.deepEqual((await c()).themes, THEMES); assert.equal((await c()).banner, null);
  await h.rpc(editor, 'save_brief', { p_day: day, p_title: 'Agbada Friday', p_hint: 'Big sleeves' });
  assert.deepEqual((await c()).brief, { title: 'Agbada Friday', hint: 'Big sleeves' });
  const { id } = await post(u, { p_brief: true }); assert.ok((await h.rpc(u, 'get_fit', { p_id: id })).fit.brief >= 1000);
  assert.equal((await h.rpc(editor, 'admin_content')).briefs[0].answers, 1);
  await no(h.rpc(editor, 'save_brief', { p_day: '2020-01-01', p_title: 'x', p_hint: '' }), /later day/);
  await h.rpc(editor, 'save_themes', { p_names: ['Owambe', ' Owambe ', '', 'All black'] }); assert.deepEqual((await c()).themes, ['Anything goes', 'Owambe', 'All black']);
  for (const [t, want] of [['Owambe', 'Owambe'], ['Layers', 'Anything goes']]) { const f = await post(u), b = await h.rpc(u, 'start_battle', { p_fit: f.id, p_opponent: '', p_theme: t }); assert.equal((await h.rpc(u, 'get_battle', { p_id: b })).theme, want); }
  await h.rpc(editor, 'save_banner', { p_title: 'Tickets are out', p_body: '', p_link: '/irl' }); assert.equal((await c()).banner.link, '/irl');
  await no(h.rpc(editor, 'save_banner', { p_title: 'x', p_link: 'https://evil.example' }), /screen in the app/); assert.equal((await c()).banner.title, 'Tickets are out');
  await h.rpc(editor, 'save_banner', { p_title: '' }); assert.equal((await c()).banner, null);
});

test('sending: Activity, phones, tickets, receipts and dead phones', async () => {
  const a = await h.signUp('ada'), b = await h.signUp('bola');
  await no(h.rpc(a, 'save_device', { p_token: 'https://evil', p_platform: 'ios' }), /can’t get/);
  for (const [u, n] of [[a, 'ada'], [b, 'bola']]) await h.rpc(u, 'save_device', { p_token: token(n), p_platform: 'ios' });
  const id = await send(), size = await h.rpc(owner, 'audience_size', { p_audience: 'all' }); assert.equal(size.phones, 2);
  await no(send(), /moment ago/);
  const n = (await h.rpc(a, 'inbox'))[0]; assert.equal(n.kind, 'news'); assert.deepEqual(n.news, { title: 'Doors open', body: 'See you tonight', link: '/irl' });
  const [req] = await calls(); assert.equal((await calls()).length, 1); assert.equal(req.body.length, 2); assert.deepEqual(req.body.map(m => m.to).sort(), [token('ada'), token('bola')]); assert.equal(req.body[0].data.url, '/irl');
  await answer(req.id, 200, { data: req.body.map(m => (m.to === token('ada') ? { status: 'ok', id: 'T-ada' } : { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } })) });
  await h.db.query('select private.deliver()'); assert.deepEqual((await all('select token from devices')).map(r => r.token), [token('ada')]); assert.equal((await calls()).length, 1, 'receipts wait 15 minutes');
  await h.db.query("update private.tickets set at = now() - interval '20 minutes'"); await h.db.query('select private.deliver()');
  const [rec] = await calls(); assert.match(rec.url, /getReceipts/); assert.deepEqual(rec.body, { ids: ['T-ada'] });
  await answer(rec.id, 200, { data: { 'T-ada': { status: 'ok' } } });
  const row = (await h.rpc(owner, 'admin_broadcasts')).list.find(x => x.id === id);
  assert.deepEqual([row.status, row.phones, row.arrived, row.failed, row.problem], ['sent', 2, 1, 1, '']);
});

test('sending: a busy service is retried, a refusal is shown, nothing goes twice', async () => {
  const id = await send({ p_title: 'Retry me' }); let [req] = await calls(); const count = (await calls()).length;
  await answer(req.id, 503, 'nope'); await h.db.query('select private.deliver()'); assert.equal((await calls()).length, count, 'waits before trying again');
  await h.db.query('update private.outbox set after = now()'); await h.db.query('select private.deliver()'); [req] = await calls(); assert.equal((await calls()).length, count + 1);
  await answer(req.id, 400, { errors: [{ message: 'Bad project' }] }); await h.db.query('select private.deliver()'); await h.db.query('select private.deliver()');
  assert.equal((await calls()).length, count + 1); const row = (await h.rpc(owner, 'admin_broadcasts')).list.find(x => x.id === id); assert.equal(row.problem, 'Bad project'); assert.equal(row.failed, 1);
  assert.equal(await val("select count(*)::int from notes n where kind='news' and ref=$1 and user_id=$2", [String(id), owner]), 1);
});

test('scheduling, audiences and logging out', async () => {
  const ada = await val("select id from profiles where username='ada'"), later = new Date(Date.now() + 36e5).toISOString();
  const id = await send({ p_title: 'Later', p_at: later }); assert.equal(await val('select count(*)::int from notes where ref=$1 and kind=$2', [String(id), 'news']), 0);
  await h.rpc(owner, 'cancel_broadcast', { p_id: id }); await h.db.query("update broadcasts set send_at = now() where id=$1", [id]); await h.db.query('select private.deliver()');
  assert.equal(await val('select count(*)::int from notes where ref=$1 and kind=$2', [String(id), 'news']), 0); await no(h.rpc(owner, 'cancel_broadcast', { p_id: id }), /already gone/);
  await no(send({ p_audience: 'everyone; drop' }), /Choose who/); await no(send({ p_title: 'Bad link', p_link: '//evil.example' }), /screen in the app/); await no(send({ p_title: ' ' }), /title and a message/);
  const ev = await h.rpc(editor, 'save_event', { p_id: null, p_title: 'After Dark', p_city: '', p_venue: '', p_organiser: '', p_about: '', p_adults: true, p_starts: later, p_awards: ['overall'] }); await h.rpc(editor, 'advance_event', { p_id: ev });
  await h.rpc(ada, 'set_going', { p_event: ev, p_on: true }); assert.equal((await h.rpc(owner, 'audience_size', { p_audience: 'event:' + ev })).people, 1);
  assert.equal((await h.rpc(owner, 'audience_size', { p_audience: 'me' })).people, 1); assert.equal((await h.rpc(owner, 'audience_size', { p_audience: 'team' })).people, 3); assert.equal((await h.rpc(owner, 'audience_size', { p_audience: 'nobody' })).people, 0);
  await h.rpc(owner, 'drop_device', { p_token: token('ada') }); assert.equal(await val('select count(*)::int from devices'), 1, 'only your own phone');
  await h.rpc(owner, 'save_device', { p_token: token('ada'), p_platform: 'ios' }); assert.equal(await val('select user_id from devices'), owner, 'a phone follows the person logged in');
  await h.rpc(owner, 'drop_device', { p_token: token('ada') }); assert.equal(await val('select count(*)::int from devices'), 0);
});

test('people list, ticks and the overview', async () => {
  const p = await h.rpc(editor, 'admin_people', { p_q: '@ADA' }); assert.equal(p.rows.length, 1); assert.equal(p.more, false); assert.ok(!('email' in p.rows[0]));
  await h.rpc(editor, 'give_tick', { p_user: p.rows[0].id }); assert.equal((await h.rpc(editor, 'admin_people', { p_filter: 'verified' })).rows[0].username, 'ada'); await no(h.rpc(editor, 'give_tick', { p_user: p.rows[0].id }), /already/);
  await no(h.rpc(editor, 'give_tick', { p_user: editor }), /Someone else/);
  for (let i = 0; i < 26; i++) await h.signUp('crowd_' + i);
  const one = await h.rpc(editor, 'admin_people', { p_q: 'crowd_' }), two = await h.rpc(editor, 'admin_people', { p_q: 'crowd_', p_page: 1 }); assert.deepEqual([one.rows.length, one.more, two.rows.length, two.more], [25, true, 1, false]);
  const o = await h.rpc(editor, 'admin_overview'); assert.ok(o.people > 26); assert.equal(o.log[0].action, 'verified'); assert.equal(o.log[0].ref, 'ada');
});
