import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from './harness.mjs';

const day = new Date().toISOString().slice(0, 10);
test('the sample community loads and every screen can read it', async () => {
  const s = await database({ seed: true }), u = await s.signUp('visitor', { style: ['vintage', 'nonsense'] });
  const t = await s.rpc(u, 'today', { p_day: day, p_midnight: new Date().toISOString() });
  assert.equal(t.event.status, 'live'); assert.equal(t.week.length, 7);
  const one = await s.rpc(u, 'feed', { p_tab: '', p_page: 0 }), two = await s.rpc(u, 'feed', { p_tab: '', p_page: 1 });
  assert.equal(one.fits.length, 20); assert.ok(one.fits[0].tags.includes('vintage')); assert.ok(!one.fits[5].tags.includes('vintage'));
  assert.equal(new Set([...one.fits, ...two.fits].map(f => f.id)).size, one.fits.length + two.fits.length);
  const b = await s.rpc(u, 'list_battles'); assert.equal(b.judge.length, 5); assert.equal(b.open.length, 3); assert.equal(b.results.length, 6);
  assert.ok((await s.rpc(u, 'trends')).brands.length > 3); assert.ok((await s.rpc(u, 'rankings')).rows.length > 0);
  await s.db.close();
});

test('the IRL update keeps everything on a project that is already running', async () => {
  const s = await database({ upgrade: true }), nos = (await s.db.query('select no::int n from public.profiles order by no')).rows.map(r => r.n);
  assert.deepEqual(nos, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const u = await s.signUp('latecomer', {}); assert.equal((await s.rpc(u, 'passport', { p_username: 'latecomer' })).no, 11);
  assert.equal((await s.rpc(u, 'list_battles')).judge.length, 5); assert.equal((await s.rpc(u, 'irl')).live.length, 0);
  await s.db.close();
});

test('removing the sample community leaves real people and their fits alone', async () => {
  const s = await database({ seed: true }), u = await s.signUp('visitor', {});
  const first = await s.rpc(u, 'list_battles');
  await s.rpc(u, 'vote', { p_battle: first.judge[0].id, p_side: 'red' });
  await s.rpc(u, 'set_follow', { p_username: 'mina_layers', p_on: true });
  const id = (await s.rpc(u, 'post_fit', { p_caption: 'mine', p_images: [], p_sketch: { top: 'tee' }, p_palette: ['#112233'], p_tags: [], p_pieces: [], p_brief: false, p_currency: 'USD', p_day: day })).id;
  await s.rpc(u, 'accept_battle', { p_battle: first.open[0].id, p_fit: id });
  await s.db.exec("delete from auth.users where email like '%@sample.invalid'");
  assert.equal((await s.db.query('select count(*)::int n from public.profiles')).rows[0].n, 1);
  const mine = await s.rpc(u, 'get_profile', { p_username: 'visitor', p_day: day }), b = await s.rpc(u, 'list_battles');
  assert.deepEqual(mine.fits.map(f => f.id), [id]); assert.equal(mine.followingCount, 0);
  assert.equal(b.judge.length + b.mine.length + b.open.length + b.results.length, 0);
  assert.equal((await s.rpc(u, 'today', { p_day: day, p_midnight: new Date().toISOString() })).event, null);
  await s.db.close();
});
