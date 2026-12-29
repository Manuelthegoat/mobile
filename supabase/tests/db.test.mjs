import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { database } from './harness.mjs';
import { BADGES, BRIEFS, POINTS, THEMES, briefFor, styleScore, PILLARS } from '../../src/lib/shared.js';

let h, day;
before(async () => { h = await database(); day = new Date().toISOString().slice(0, 10); });
after(() => h.db.close());
const val = async (q, p) => Object.values((await h.db.query(q, p)).rows[0])[0];
const post = async (u, x = {}) => h.rpc(u, 'post_fit', { p_caption: 'x', p_images: [], p_sketch: { top: 'tee' }, p_palette: ['#ffffff', 'evil'], p_tags: [], p_pieces: [], p_brief: false, p_currency: 'USD', p_day: day, ...x });
const no = (p, re) => assert.rejects(p, re);
const points = u => val('select coalesce(sum(amount),0)::int from points where user_id=$1', [u]);

test('tables and private functions are closed; anonymous callers get nothing', async () => {
  const u = await h.signUp('closed');
  const tables = (await h.db.query("select tablename from pg_tables where schemaname='public'")).rows.map(r => r.tablename);
  assert.ok(tables.length >= 13);
  for (const t of tables) for (const who of [u, null]) await no(h.as(who, c => c.query(`select * from public.${t}`)), /permission denied/);
  await no(h.as(u, c => c.query('select private.settle()')), /permission denied/);
  const open = (await h.db.query("select p.oid::regprocedure::text f from pg_proc p where pronamespace='public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')")).rows.map(r => r.f);
  assert.deepEqual(open.sort(), ['can_clean(text,text)', 'photo_by_code(text)', 'remove_by_code(text)', 'username_free(text)']);
  assert.equal(await h.rpc(null, 'username_free', { p_username: 'Closed' }), false);
  assert.equal(await h.rpc(null, 'username_free', { p_username: 'nobody1' }), true);
  await no(h.signUp('CLOSED'), /duplicate/); await no(h.signUp('a'), /3 to 20/);
});

test('storage: people only write to their own folder', async () => {
  const a = await h.signUp('stora'), b = await h.signUp('storb');
  const put = (u, name) => h.as(u, c => c.query("insert into storage.objects(bucket_id,name) values('fits',$1)", [name]));
  await put(a, `${a}/abcdefgh.jpg`);
  await no(put(a, `${b}/abcdefgh.jpg`), /row-level security/);
  await h.as(b, c => c.query('delete from storage.objects'));
  assert.equal(await val('select count(*)::int from storage.objects'), 1);
  await no(post(b, { p_images: [`${a}/abcdefgh.jpg`] }), /Upload those/);
  await no(post(a, { p_images: [`${a}/missing-file.jpg`] }), /Upload those/);
  assert.ok((await post(a, { p_images: [`${a}/abcdefgh.jpg`] })).id);
});

test('posting: daily points once, hostile input cleaned', async () => {
  const a = await h.signUp('poster');
  const r = await post(a, { p_brief: true, p_tags: ['#Street Wear', 'vintage', 'vintage'], p_pieces: [{ name: 'Coat', url: 'javascript:alert(1)', price: '-4', source: 'stolen' }, { brand: 'Zed_', price: '12.5', source: 'thrifted', url: 'https://x.example/a' }, {}] });
  assert.equal(r.earned, POINTS.fit + POINTS.brief); assert.deepEqual(r.badges, ['first-fit']);
  assert.equal((await post(a, { p_brief: true })).earned, 0);
  await no(post(a, { p_sketch: null }), /Add a picture/);
  const { fit } = await h.rpc(a, 'get_fit', { p_id: r.id });
  assert.deepEqual(fit.tags.sort(), ['streetwear', 'vintage']); assert.deepEqual(fit.palette, ['#ffffff']);
  assert.equal(fit.brief, briefFor(day).id); assert.equal(fit.pieces.length, 2);
  assert.equal(fit.pieces[0].url, null); assert.equal(fit.pieces[0].price, null); assert.equal(fit.pieces[0].source, 'new'); assert.equal(fit.pieces[1].price, 12.5);
  assert.equal((await h.rpc(a, 'search', { p_q: 'zed_' })).fits.length, 1); assert.equal((await h.rpc(a, 'search', { p_q: '%' })).fits.length, 0);
});

test('battle: sealed votes, one vote each, payout exactly once', async () => {
  const [red, blue, v1, v2] = [await h.signUp('red1'), await h.signUp('blue1'), await h.signUp('vee1'), await h.signUp('vee2')];
  const rf = (await post(red)).id, bf = (await post(blue)).id, vf = (await post(v1)).id;
  const id = await h.rpc(red, 'start_battle', { p_fit: rf, p_opponent: '@Blue1', p_theme: THEMES[4] });
  await no(h.rpc(red, 'start_battle', { p_fit: rf, p_opponent: '', p_theme: '' }), /already in a battle/);
  await no(h.rpc(red, 'accept_battle', { p_battle: id, p_fit: rf }), /someone else/);
  await no(h.rpc(v1, 'accept_battle', { p_battle: id, p_fit: vf }), /someone else/);
  await no(h.rpc(blue, 'accept_battle', { p_battle: id, p_fit: rf }), /own fits/);
  await h.rpc(blue, 'accept_battle', { p_battle: id, p_fit: bf });
  await no(h.rpc(blue, 'accept_battle', { p_battle: id, p_fit: bf }), /already answered/);
  await no(h.rpc(red, 'delete_fit', { p_id: rf }), /in a battle/);
  await no(h.rpc(red, 'vote', { p_battle: id, p_side: 'red' }), /your own/);
  assert.equal((await h.rpc(v1, 'list_battles')).judge.length, 1);
  assert.deepEqual((await h.rpc(v1, 'vote', { p_battle: id, p_side: 'red' })).battle.split, { red: 1, blue: 0 });
  await h.rpc(v1, 'vote', { p_battle: id, p_side: 'blue', p_reason: 'colour' });
  const again = (await h.rpc(v1, 'vote', { p_battle: id, p_reason: 'original' })).battle;
  assert.equal(again.vote, 'red'); assert.equal(again.reason, 'original'); assert.equal(again.total, 1);
  for (const u of [red, blue, v2]) { const b = await h.rpc(u, 'get_battle', { p_id: id }); assert.equal(b.split, null); assert.equal(b.total, 1); }
  const was = [await points(red), await points(blue)];
  await h.db.query("update battles set ends_at = now() - interval '1 second' where id=$1", [id]);
  await no(h.rpc(v2, 'vote', { p_battle: id, p_side: 'blue' }), /bell/);
  await h.db.exec('select private.settle(); select private.settle()');
  assert.deepEqual([await points(red) - was[0], await points(blue) - was[1]], [POINTS.win, POINTS.loss]);
  const p = await h.rpc(v2, 'get_profile', { p_username: 'red1', p_day: day });
  assert.equal(p.stats.wins, 1); assert.equal(p.reasons[0].reason, 'original'); assert.ok(p.badges['win-1']); assert.equal(p.saved, null);
  assert.equal((await h.rpc(red, 'rankings')).you.points, POINTS.win);
  assert.ok((await h.rpc(red, 'inbox')).some(n => n.kind === 'result-win'));
  assert.equal((await h.rpc(red, 'whoami')).unseen, 0);
});

test('open ring, no-vote draw, expiry', async () => {
  const a = await h.signUp('ora'), b = await h.signUp('orb');
  const id = await h.rpc(a, 'start_battle', { p_fit: (await post(a)).id, p_opponent: '', p_theme: 'x' });
  assert.equal((await h.rpc(b, 'list_battles')).open.length, 1);
  await h.rpc(b, 'accept_battle', { p_battle: id, p_fit: (await post(b)).id });
  await h.db.query('update battles set ends_at = now() where id=$1', [id]);
  assert.equal((await h.rpc(a, 'get_battle', { p_id: id })).winner, 'draw');
  const late = await h.rpc(a, 'start_battle', { p_fit: (await post(a)).id, p_opponent: '', p_theme: '' });
  await h.db.query("update battles set created_at = now() - interval '3 days' where id=$1", [late]);
  await no(h.rpc(b, 'accept_battle', { p_battle: late, p_fit: (await post(b)).id }), /ran out of time/);
});

test('blocking hides both ways and ends follows and challenges; reports hide', async () => {
  const a = await h.signUp('blka'), b = await h.signUp('blkb'), f = (await post(b)).id, g = (await post(a)).id;
  await h.rpc(a, 'set_follow', { p_username: 'blkb', p_on: true });
  await h.rpc(a, 'start_battle', { p_fit: g, p_opponent: 'blkb', p_theme: '' });
  await h.rpc(b, 'set_block', { p_username: 'blka', p_on: true });
  await no(h.rpc(a, 'get_fit', { p_id: f }), /left the wardrobe/); await no(h.rpc(b, 'get_fit', { p_id: g }), /left the wardrobe/);
  await no(h.rpc(a, 'get_profile', { p_username: 'blkb', p_day: day }), /Nobody/);
  await no(h.rpc(a, 'add_comment', { p_fit: f, p_body: 'hi' }), /left/);
  assert.equal((await h.rpc(b, 'list_battles')).incoming.length, 0);
  assert.equal(await val('select count(*)::int from follows where user_id=$1', [a]), 0);
  assert.equal((await h.rpc(b, 'get_profile', { p_username: 'blka', p_day: day })).blocked, true);
  assert.equal((await h.rpc(b, 'people', { p_username: '', p_list: 'blocked' })).length, 1);
  await h.rpc(b, 'set_block', { p_username: 'blka', p_on: false });
  await h.rpc(a, 'get_fit', { p_id: f });
  await h.rpc(a, 'report_fit', { p_fit: f });
  assert.ok(!(await h.rpc(a, 'feed', { p_tab: 'new', p_page: 0 })).fits.some(x => x.id === f));
});

test('taps are idempotent; only owners delete; accounts delete completely', async () => {
  const a = await h.signUp('own1'), b = await h.signUp('own2'), f = (await post(a)).id;
  for (const on of [true, true]) await h.rpc(b, 'set_props', { p_fit: f, p_on: on });
  await h.rpc(b, 'set_save', { p_fit: f, p_on: true }); await h.rpc(b, 'add_comment', { p_fit: f, p_body: '  nice   one ' });
  const g = await h.rpc(b, 'get_fit', { p_id: f });
  assert.equal(g.fit.props, 1); assert.equal(g.fit.saved, true); assert.equal(g.comments[0].body, 'nice one');
  await no(h.rpc(b, 'delete_fit', { p_id: f }), /already gone/);
  await h.rpc(a, 'delete_comment', { p_id: g.comments[0].id });
  await h.rpc(a, 'delete_me');
  await no(h.rpc(a, 'inbox'), /Log in/); await no(h.rpc(b, 'get_fit', { p_id: f }), /left/);
});

test('streaks forgive one laundry day a week', async () => {
  const s = async (days, today) => {
    const u = await h.signUp('st' + Math.random().toString(36).slice(2, 10));
    for (const d of days) await h.db.query("insert into fits(user_id,sketch,day) values($1,'{}',$2)", [u, '2026-01-0' + d]);
    return val('select private.streak($1,$2)', [u, '2026-01-0' + today]);
  };
  assert.deepEqual(await s([1, 2, 3], 3), { current: 3, best: 3, laundry: false });
  assert.equal((await s([1, 2, 4], 4)).current, 3); assert.equal((await s([1, 3, 5], 5)).current, 1);
  assert.equal((await s([1, 2], 4)).laundry, true); assert.equal((await s([1, 2], 5)).current, 0); assert.equal((await s([], 5)).best, 0);
});

test('the app and the database agree on the rules', async () => {
  const rules = (await h.db.query('select code, stat, need from private.badge_rules order by code')).rows;
  assert.deepEqual(rules, BADGES.map(b => ({ code: b[0], stat: b[3], need: b[4] })).sort((x, y) => (x.code < y.code ? -1 : 1)));
  assert.equal(BRIEFS.length, 14);
  const u = await h.signUp('fresh1'), p = await h.rpc(u, 'get_profile', { p_username: 'fresh1', p_day: day });
  for (const l of Object.values(PILLARS).flat()) assert.equal(typeof p.stats[l[1]], 'number', l[1]);
  assert.equal(styleScore(p.stats).total, 0);
});
