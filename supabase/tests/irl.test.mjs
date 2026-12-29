import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { database } from './harness.mjs';
import { AWARDS } from '../../src/lib/shared.js';

let h, owner, editor, scout;
const no = (p, re) => assert.rejects(p, re), day = new Date().toISOString().slice(0, 10);
const val = async (q, p) => Object.values((await h.db.query(q, p)).rows[0])[0];
const shot = async (u, bucket = 'events') => { const name = `${u}/${randomUUID()}.jpg`; await h.as(u, c => c.query('insert into storage.objects(bucket_id,name) values($1,$2)', [bucket, name])); return name; };
const look = async (x = {}) => ({ image: await shot(scout), palette: ['#112233', 'evil'], yes: true, adult: true, ...x });
const event = (x = {}) => h.rpc(editor, 'save_event', { p_id: null, p_title: 'After Dark', p_city: 'Lagos', p_venue: 'The Yard', p_organiser: '', p_about: '', p_adults: true, p_starts: new Date(Date.now() - 36e5).toISOString(), p_awards: ['overall', 'creative', 'evil'], ...x });
const fit = async u => (await h.rpc(u, 'post_fit', { p_caption: 'x', p_images: [await shot(u, 'fits')], p_sketch: null, p_palette: [], p_tags: [], p_pieces: [], p_brief: false, p_currency: 'NGN', p_day: day })).id;
const closeVoting = id => h.db.query("update events set ends_at = now() - interval '1 second' where id=$1", [id]);

before(async () => {
  h = await database();
  [owner, editor, scout] = [await h.signUp('boss'), await h.signUp('edith'), await h.signUp('scouty')];
  await h.db.query("insert into team values ($1,'owner')", [owner]);
  await h.rpc(owner, 'set_role', { p_username: 'edith', p_role: 'editor' }); await h.rpc(owner, 'set_role', { p_username: 'scouty', p_role: 'scout' });
});
after(() => h.db.close());

test('the desk is closed to everyone but the team, and roles have limits', async () => {
  const u = await h.signUp('outsider'), id = await event();
  for (const [f, a] of [['desk', {}], ['desk_event', { p_id: id }], ['submit_looks', { p_event: id, p_looks: [] }], ['advance_event', { p_id: id }], ['review_looks', { p_ids: [1], p_ok: true }], ['resolve_report', { p_kind: 'fit', p_ref: 1, p_remove: true }], ['set_role', { p_username: 'outsider', p_role: 'owner' }], ['set_fotd', { p_fit: 1 }], ['delete_event', { p_id: id }]]) await no(h.rpc(u, f, a), /for the Fitcheck team/);
  await no(h.rpc(scout, 'advance_event', { p_id: id }), /team/); await no(h.rpc(editor, 'set_role', { p_username: 'outsider', p_role: 'scout' }), /team/);
  await no(h.rpc(owner, 'set_role', { p_username: 'boss', p_role: null }), /own role/);
  await no(h.rpc(u, 'get_event', { p_id: id }), /not here/); await no(shot(u), /row-level security/);
  assert.equal((await h.rpc(u, 'whoami')).role, null); assert.equal((await h.rpc(scout, 'whoami')).role, 'scout');
});

test('no photo without a recorded yes from an adult', async () => {
  const id = await event();
  await no(h.rpc(scout, 'submit_looks', { p_event: id, p_looks: JSON.stringify([await look({ yes: false })]) }), /needs a yes/);
  await no(h.rpc(scout, 'submit_looks', { p_event: id, p_looks: JSON.stringify([await look({ adult: undefined })]) }), /18 or older/);
  await no(h.rpc(scout, 'submit_looks', { p_event: id, p_looks: JSON.stringify([await look({ image: `${editor}/${randomUUID()}.jpg` })]) }), /Upload those/);
  await no(h.rpc(scout, 'submit_looks', { p_event: id, p_looks: JSON.stringify([await look({ who: 'ghost_person' })]) }), /ghost_person/);
  assert.equal(await val('select count(*)::int from looks where event_id=$1', [id]), 0);
});

test('an event from photos to winners', async () => {
  const [ada, bayo, v1, v2] = [await h.signUp('ada1'), await h.signUp('bayo'), await h.signUp('voter1'), await h.signUp('voter2')];
  const id = await event();
  await h.rpc(editor, 'advance_event', { p_id: id });
  await h.rpc(v1, 'set_going', { p_event: id, p_on: true });
  await h.rpc(scout, 'submit_looks', { p_event: id, p_looks: JSON.stringify([await look({ who: '@Ada1' }), await look({ commercial: true }), await look()]) });
  const d = await h.rpc(scout, 'desk_event', { p_id: id }), [c, b, a] = d.looks;
  assert.equal(a.invited.username, 'ada1'); assert.equal(a.named, false); assert.equal(b.consent.commercial, true); assert.equal(a.consent.commercial, false); assert.deepEqual(a.palette, ['#112233']); assert.equal(a.votes, null);
  await no(h.rpc(editor, 'advance_event', { p_id: id }), /at least two/);
  await no(h.rpc(v1, 'get_look', { p_id: a.id }), /not here/);
  assert.equal((await h.rpc(ada, 'inbox')).find(n => n.kind === 'look-tag').ref, String(a.id));
  assert.equal((await h.rpc(ada, 'get_look', { p_id: a.id })).asked, true);

  await h.rpc(editor, 'review_looks', { p_ids: [a.id, b.id], p_ok: true });
  assert.equal((await h.rpc(editor, 'review_looks', { p_ids: [c.id], p_ok: false })).length, 1);
  await h.rpc(editor, 'review_looks', { p_ids: [b.id], p_ok: true, p_awards: ['overall'] });
  await h.rpc(editor, 'advance_event', { p_id: id, p_hours: 24 });
  assert.ok((await h.rpc(v1, 'inbox')).some(n => n.kind === 'event-live'));

  // The scout's word is not enough to put a name on a photo.
  assert.equal((await h.rpc(v1, 'get_event', { p_id: id })).looks.find(l => l.id === a.id).wearer, null);
  await h.rpc(ada, 'accept_look', { p_id: a.id });
  assert.equal((await h.rpc(v1, 'get_event', { p_id: id })).looks.find(l => l.id === a.id).wearer.username, 'ada1');
  await no(h.rpc(v1, 'accept_look', { p_id: b.id }), /not yours/);

  // Blind ballot, one vote per award, and no votes from people with a stake in it.
  const bal = await h.rpc(v1, 'ballot', { p_event: id });
  assert.equal(bal.looks.length, 2); assert.ok(!JSON.stringify(bal).includes('ada1')); assert.ok(!('wearer' in bal.looks[0]));
  const vote = (u, l, award = 'overall') => h.rpc(u, 'cast_vote', { p_look: l, p_award: award });
  await vote(v1, a.id); await no(vote(v1, b.id), /already voted/); await vote(v2, a.id); await vote(ada, b.id);
  await no(vote(ada, a.id, 'creative'), /yourself/); await no(vote(scout, a.id), /took this one/); await no(vote(editor, a.id), /see the count/);
  await no(vote(v1, b.id, 'creative'), /isn’t up/); await no(vote(v1, a.id, 'evil'), /isn’t up/);
  const during = await h.rpc(v2, 'get_event', { p_id: id });
  assert.equal(during.event.votes, 3); assert.ok(!/"votes": ?2/.test(JSON.stringify(during.looks)));
  assert.equal((await h.rpc(editor, 'desk_event', { p_id: id })).looks.find(l => l.id === a.id).votes.overall, 2);

  await no(h.rpc(editor, 'set_pick', { p_look: b.id, p_why: ' ' }), /Say why/);
  await h.rpc(editor, 'set_pick', { p_look: b.id, p_why: 'Cut from curtains' });
  assert.equal((await h.rpc(v2, 'get_event', { p_id: id })).looks.find(l => l.id === b.id).pick, null);
  await no(h.rpc(editor, 'advance_event', { p_id: id }), /still open/);
  await closeVoting(id); await no(vote(bayo, b.id), /closed/);
  await h.rpc(editor, 'advance_event', { p_id: id });
  const done = (await h.rpc(v2, 'get_event', { p_id: id })).looks;
  assert.equal(done[0].id, a.id); assert.deepEqual(done[0].honours, [{ award: 'overall', votes: 2 }]);
  assert.equal(done[1].honours[0].award, 'editorial'); assert.equal(done[1].pick, 'Cut from curtains');
  assert.equal(await val("select sum(amount)::int from points where user_id=$1 and kind in ('featured','honour')", [ada]), 75);

  // Claiming later with the code still pays out, once, and nobody else can take it.
  assert.equal(await h.rpc(bayo, 'claim_by_code', { p_code: b.consent.code.toLowerCase() }), b.id);
  await h.rpc(bayo, 'claim_by_code', { p_code: b.consent.code });
  assert.equal(await val("select sum(amount)::int from points where user_id=$1", [bayo]), 75);
  await no(h.rpc(v1, 'claim_by_code', { p_code: b.consent.code }), /already claimed/);
  const p = await h.rpc(v1, 'passport', { p_username: 'ada1' });
  assert.equal(p.featured, 1); assert.equal(p.honours, 1); assert.equal(p.attended, 0); assert.deepEqual(p.stamps[0].awards, ['overall']);
  assert.equal((await h.rpc(ada, 'passport', { p_username: 'ada1' })).attended, 1);
  assert.ok((await h.rpc(ada, 'get_profile', { p_username: 'ada1', p_day: day })).badges['irl-win']);
});

test('withdrawing permission removes the photo, the votes and the file, with or without an account', async () => {
  const me = await h.signUp('shyone'), v = await h.signUp('voter3'), id = await event();
  await h.rpc(editor, 'advance_event', { p_id: id });
  await h.rpc(scout, 'submit_looks', { p_event: id, p_looks: JSON.stringify([await look({ who: 'shyone' }), await look(), await look()]) });
  const l = (await h.rpc(editor, 'desk_event', { p_id: id })).looks, mine = l.find(x => x.invited), other = l.find(x => !x.invited);
  await h.rpc(editor, 'review_looks', { p_ids: l.map(x => x.id), p_ok: true }); await h.rpc(editor, 'advance_event', { p_id: id });
  await h.rpc(v, 'cast_vote', { p_look: mine.id, p_award: 'overall' });
  await no(h.rpc(v, 'withdraw_look', { p_id: mine.id }), /not yours/);
  const clean = (who, name) => h.as(who, c => c.query("delete from storage.objects where bucket_id='events' and name=$1 returning name", [name])).then(r => r.rows.length);
  assert.equal(await clean(scout, mine.image), 0); assert.equal(await clean(null, mine.image), 0);
  assert.equal(await h.rpc(me, 'withdraw_look', { p_id: mine.id }), mine.image);
  assert.equal((await h.rpc(editor, 'desk')).trash.length > 0, true);
  assert.equal(await clean(me, mine.image), 1);
  assert.equal(await val('select count(*)::int from ballots where event_id=$1', [id]), 0);
  assert.ok(await val('select withdrawn_at from consents where look_id=$1', [mine.id]));
  await no(h.rpc(me, 'get_look', { p_id: mine.id }), /not here/);
  assert.equal((await h.rpc(null, 'photo_by_code', { p_code: other.consent.code })).image, other.image);
  assert.equal(await h.rpc(null, 'remove_by_code', { p_code: other.consent.code }), other.image);
  assert.equal(await clean(null, other.image), 1);
  await no(h.rpc(null, 'photo_by_code', { p_code: other.consent.code }), /already be gone/); await no(h.rpc(null, 'photo_by_code', { p_code: '' }), /No photo/);
  assert.equal((await h.rpc(v, 'get_event', { p_id: id })).looks.length, 1);
});

test('checking in needs the door code, at the right time', async () => {
  const u = await h.signUp('guest1'), id = await event(), soon = await event({ p_starts: new Date(Date.now() + 864e5).toISOString() });
  for (const e of [id, soon]) await h.rpc(editor, 'advance_event', { p_id: e });
  const door = (await h.rpc(scout, 'desk_event', { p_id: id })).door;
  await no(h.rpc(u, 'check_in', { p_event: id, p_code: 'nope' }), /code/); await no(h.rpc(u, 'check_in', { p_event: soon, p_code: 'x' }), /opens two hours/);
  await h.rpc(u, 'check_in', { p_event: id, p_code: door.toLowerCase() });
  assert.equal((await h.rpc(u, 'passport', { p_username: 'guest1' })).stamps.length, 1);
  assert.equal((await h.rpc(scout, 'passport', { p_username: 'guest1' })).stamps.length, 0);
  await no(h.rpc(scout, 'submit_looks', { p_event: soon, p_looks: JSON.stringify([await look()]) }), /not started/);
});

test('fit of the day, trending and collections', async () => {
  const [a, b] = [await h.signUp('colla'), await h.signUp('collb')], f = await fit(a), g = await fit(b);
  assert.equal((await h.rpc(a, 'front')).fotd, null);
  await h.rpc(b, 'set_props', { p_fit: f, p_on: true });
  assert.equal((await h.rpc(b, 'front')).fotd.id, f); assert.equal((await h.rpc(b, 'trending')).fits[0].id, f);
  await h.rpc(editor, 'set_fotd', { p_fit: g }); assert.equal((await h.rpc(a, 'front')).fotd.id, g);
  const c = await h.rpc(a, 'save_collection', { p_id: null, p_name: ' Lagos  nights ', p_open: false });
  await h.rpc(a, 'set_collected', { p_collection: c, p_fit: g, p_on: true });
  assert.equal((await h.rpc(a, 'collections_of', { p_username: 'colla', p_fit: g }))[0].has, true);
  assert.deepEqual(await h.rpc(b, 'collections_of', { p_username: 'colla' }), []);
  await no(h.rpc(b, 'get_collection', { p_id: c }), /not here/); await no(h.rpc(b, 'set_collected', { p_collection: c, p_fit: f, p_on: true }), /not here/); await no(h.rpc(b, 'delete_collection', { p_id: c }), /not here/);
  await h.rpc(a, 'save_collection', { p_id: c, p_name: 'Lagos nights', p_open: true });
  assert.equal((await h.rpc(b, 'get_collection', { p_id: c })).fits[0].id, g);
});

test('reports reach the desk; removing takes the files, dismissing keeps the fit', async () => {
  const [a, b] = [await h.signUp('repa'), await h.signUp('repb')], f = await fit(a), g = await fit(a);
  await h.rpc(b, 'add_comment', { p_fit: f, p_body: 'rude' });
  const cid = (await h.rpc(a, 'get_fit', { p_id: f })).comments[0].id;
  await h.rpc(a, 'flag', { p_kind: 'comment', p_ref: cid, p_reason: 'mean' });
  for (const x of [f, g]) await h.rpc(b, 'report_fit', { p_fit: x, p_reason: '' });
  assert.equal((await h.rpc(editor, 'desk')).reports.length, 3); assert.equal((await h.rpc(scout, 'desk')).reports.length, 0);
  await h.rpc(editor, 'resolve_report', { p_kind: 'comment', p_ref: cid, p_remove: true });
  await h.rpc(editor, 'resolve_report', { p_kind: 'fit', p_ref: g, p_remove: false });
  const [file] = await h.rpc(editor, 'resolve_report', { p_kind: 'fit', p_ref: f, p_remove: true });
  assert.equal((await h.as(editor, c => c.query("delete from storage.objects where bucket_id='fits' and name=$1 returning 1", [file.name]))).rows.length, 1);
  assert.equal((await h.rpc(editor, 'desk')).reports.length, 0); await no(h.rpc(a, 'get_fit', { p_id: f }), /left/); assert.ok(await h.rpc(a, 'get_fit', { p_id: g }));
});

test('awards match between the app and the database', async () => {
  assert.deepEqual(await val('select private.clean_awards($1)', [Object.keys(AWARDS)]), Object.keys(AWARDS).filter(k => k !== 'editorial'));
});

test('member numbers are unique and start at one', async () => {
  const nos = (await h.db.query('select no::int n from profiles order by created_at, no')).rows.map(r => r.n);
  assert.equal(new Set(nos).size, nos.length); assert.equal(Math.min(...nos), 1);
});
