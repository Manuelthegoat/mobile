import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { removeFiles } from '../../lib/photo';
import { HOT, INK, SHOW, useTheme } from '../../lib/theme';
import { back, confirm, plural, useData } from '../../lib/util';
import type { Occasion, Person, Role } from '../../lib/types';
import { Snap, award, day, hour, place } from '../../irl';
import { Btn, Chip, Chips, Clock, Empty, Field, H, Icon, Page, Panel, T, Wait, s, toast } from '../../ui';

type Item = { id: number; image: string; note: string; awards: string[]; status: 'pending' | 'approved'; pick: string | null; credit: Person | null; invited: Person | null; named: boolean; consent: { commercial: boolean; code?: string }; votes: Record<string, number> | null };
export default function Manage() {
  const c = useTheme(), { id } = useLocalSearchParams<{ id: string }>(), [chosen, setChosen] = useState<number[]>([]), [open, setOpen] = useState<number | null>(null), [why, setWhy] = useState(''), [hours, setHours] = useState(48);
  const { data: d, error, reload, pull, refreshing } = useData(() => call<{ event: Occasion; door: string; role: Role; looks: Item[] }>('desk_event', { id: Number(id) }), id);
  if (!d) return <Wait error={error} retry={reload} />;
  const e = d.event, editor = d.role !== 'scout', wait = d.looks.filter(l => l.status === 'pending'), live = d.looks.filter(l => l.status === 'approved'), done = e.status === 'done', begun = new Date(e.starts) <= new Date();
  const review = (ids: number[], ok: boolean, awards: string[] | null = null) => async () => { if (!ok && !(await confirm(`Turn down ${plural(ids.length, 'photo')}?`, 'The pictures are deleted.', 'Turn down'))) return; const files = await call<string[]>('review_looks', { ids, ok, awards }); await removeFiles(files, 'events'); setChosen([]); if (!ok) setOpen(null); await reload(); };
  const step = { draft: ['List this event', 'Everyone will see it under Coming up.'], listed: ['Open the gallery and voting', `${plural(live.length, 'photo')} go public and voting runs for ${hours} hours.`], voting: ['Confirm the results', 'Winners go public and get their badges.'], done: null }[e.status];
  const advance = async () => { if (step && (await confirm(`${step[0]}?`, step[1], 'Go'))) { await call('advance_event', { id: e.id, hours }); toast('Done.'); await reload(); } };
  const remove = async () => { if (await confirm('Delete this event?', 'Its photos go too.', 'Delete')) { await call('delete_event', { id: e.id }); await removeFiles(d.looks.map(l => l.image), 'events'); back(); } };
  const send = (l: Item) => { Share.share({ message: `Your photo from ${e.title} is with Fitcheck. Code: ${l.consent.code}. See it, add your name or take it down: ${Linking.createURL('/claim', { queryParams: { code: l.consent.code! } })}` }).catch(() => {}); };
  const tile = (l: Item) => { const on = chosen.includes(l.id) || open === l.id; return <Pressable key={l.id} accessibilityRole={l.status === 'pending' && editor ? 'checkbox' : 'button'} accessibilityState={{ checked: on }} accessibilityLabel={`Photo ${l.id}`} onPress={() => { if (l.status === 'pending' && editor) setChosen(x => (on ? x.filter(i => i !== l.id) : [...x, l.id])); else { setOpen(open === l.id ? null : l.id); setWhy(l.pick ?? ''); } }} style={[s.pic, { width: '31.8%', borderRadius: 14, borderWidth: on ? 4 : 0, borderColor: HOT }]}><Snap path={l.image} label="" />{l.pick !== null && <View style={{ position: 'absolute', left: 6, top: 6, backgroundColor: HOT, borderRadius: 12, padding: 3 }}><Icon name="flash" size={16} color={INK} fill={INK} /></View>}</Pressable>; };
  const sel = d.looks.find(l => l.id === open);
  return <Page title={e.title} onRefresh={pull} refreshing={refreshing}>
    <T dim>{day(e.starts)}, {hour(e.starts)}{place(e) ? `. ${place(e)}` : ''}. {plural(e.going, 'person', 'people')} going.</T>
    <View style={s.row}><Btn kind="ghost" label="See the public page" onPress={() => router.push(`/event/${e.id}`)} />{editor && !done && <Btn kind="ghost" icon="pencil" label="Edit" onPress={() => router.push({ pathname: '/desk/edit', params: { id: e.id } })} />}</View>
    {!done && <Panel style={{ gap: 4 }}><T bold>Door code</T><T selectable style={{ fontFamily: SHOW, fontSize: 34, lineHeight: 42, letterSpacing: 3 }}>{d.door}</T><T small dim>Show it to guests at the event so they can stamp their passport. It works from two hours before the start until a day after.</T></Panel>}
    {editor && step && <Panel style={{ gap: 12 }}><H size={22}>Next step</H><T dim>{step[1]}</T>{e.status === 'listed' && <Chips>{[24, 48, 72].map(h => <Chip key={h} label={`${h} hours`} on={hours === h} onPress={() => setHours(h)} />)}</Chips>}
      {e.status === 'voting' && !e.over ? <View style={{ flexDirection: 'row', gap: 8 }}><T bold>Voting closes in</T><Clock to={e.ends!} /></View> : <Btn big kind="hot" label={step[0]} disabled={e.status === 'listed' && (!begun || live.length < 2)} onPress={advance} />}{e.status === 'listed' && (!begun || live.length < 2) && <T small dim>{begun ? 'Approve at least two photos first.' : 'You can do this once the event has started.'}</T>}</Panel>}
    {!done && <Btn big icon="camera" label="Add photos" onPress={() => router.push({ pathname: '/desk/upload', params: { event: e.id, title: e.title } })} />}
    {wait.length > 0 && <View style={{ gap: 12 }}><H size={22}>{editor ? 'Waiting for you' : 'Waiting for an editor'}</H>{editor && <View style={s.row}><Btn kind="ghost" label={chosen.length === wait.length ? 'Select none' : 'Select all'} onPress={() => setChosen(chosen.length === wait.length ? [] : wait.map(l => l.id))} />{chosen.length > 0 && <><Btn label={`Approve ${chosen.length}`} onPress={review(chosen, true)} /><Btn kind="ghost" label="Turn down" onPress={review(chosen, false)} /></>}</View>}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{wait.map(tile)}</View></View>}
    {sel && <Panel style={{ gap: 12 }}><View style={{ flexDirection: 'row', gap: 14 }}><View style={[s.pic, { width: 120, borderRadius: 16 }]}><Snap path={sel.image} label="Selected photo" /></View><View style={{ flex: 1, gap: 3 }}><T bold>{sel.invited ? `${sel.invited.username}${sel.named ? '' : ' (hasn’t confirmed yet)'}` : 'No name given'}</T>{!!sel.note && <T small>{sel.note}</T>}<T small dim>By {sel.credit?.username ?? 'a former scout'}. Agreed to be featured{sel.consent.commercial ? ' and to brand use' : ', not to brand use'}.</T>{sel.votes && Object.entries(sel.votes).map(([a, n]) => <T key={a} small bold>{award(a)}: {plural(n, 'vote')}</T>)}</View></View>
      {sel.consent.code && <Btn kind="ghost" icon="share" label="Send them their photo code" onPress={() => send(sel)} />}
      {editor && sel.status === 'approved' && !done && <><T bold>Up for</T><Chips>{e.awards.map(a => <Chip key={a} label={award(a)} on={sel.awards.includes(a)} onPress={() => { review([sel.id], true, sel.awards.includes(a) ? sel.awards.filter(x => x !== a) : [...sel.awards, a])().catch((x: Error) => toast(x.message, true)); }} />)}</Chips>
        <Field label="Make it the Fitcheck pick" placeholder="What makes this one special?" value={why} onChangeText={setWhy} maxLength={200} multiline /><Btn label={sel.pick !== null ? 'Update the pick' : 'Make it the pick'} disabled={!why.trim()} onPress={async () => { await call('set_pick', { look: sel.id, why }); toast('That’s the Fitcheck pick.'); await reload(); }} /></>}
      {editor && sel.status === 'approved' && <Btn kind="ghost" label="Remove this photo" onPress={review([sel.id], false)} />}</Panel>}
    {live.length > 0 && <View style={{ gap: 12 }}><H size={22}>{plural(live.length, 'approved photo')}</H><T small dim>Tap one to {editor ? 'set its awards, see its votes or ' : ''}send the person their code.</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, borderColor: c.line }}>{live.map(tile)}</View></View>}
    {!d.looks.length && <Empty text="No photos yet." />}
    {editor && (e.status === 'draft' || e.status === 'listed') && <T small dim accessibilityRole="button" style={{ textDecorationLine: 'underline', paddingVertical: 10 }} onPress={() => remove().catch((x: Error) => toast(x.message, true))}>Delete this event</T>}
  </Page>;
}
