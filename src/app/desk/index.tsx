import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { call, type Bucket } from '../../lib/supabase';
import { removeFiles } from '../../lib/photo';
import { useTheme } from '../../lib/theme';
import { ago, confirm, plural, useData } from '../../lib/util';
import type { Fit, Look, Occasion, Person, Role } from '../../lib/types';
import { Snap, day } from '../../irl';
import { Btn, Chip, Chips, Empty, Face, Field, Icon, Page, Panel, Picture, T, Tabs, Wait, Who, attempt, s, toast } from '../../ui';

type File = { bucket: Bucket; name: string };
type Report = { kind: 'fit' | 'comment' | 'look'; ref: number; count: number; reasons: string[]; since: string; fit: Fit | null; look: Look | null; comment: { body: string; user: Person; fit: number } | null };
type Desk = { role: Role; events: (Occasion & { waiting: number; approved: number })[]; reports: Report[]; team: (Person & { role: Role; shots: number })[]; trash: File[] };
type Ask = { user: Person; kind: 'person' | 'brand'; link: string; code: string; sent: string };
type Queue = { waiting: Ask[]; verified: Person[] };
type Tab = 'events' | 'reports' | 'verify' | 'team';
const bin = async (l: File[]) => { for (const b of ['fits', 'events'] as Bucket[]) await removeFiles(l.filter(f => f.bucket === b).map(f => f.name), b); };
const ROLES: [Role, string][] = [['scout', 'Scout'], ['editor', 'Editor'], ['owner', 'Owner']];

export default function DeskScreen() {
  const c = useTheme(), [tab, setTab] = useState<Tab>('events'), [who, setWho] = useState(''), [role, setRole] = useState<Role>('scout');
  const { data: d, error, reload, pull, refreshing } = useData(async () => { const desk = await call<Desk>('desk'); return { ...desk, queue: desk.role === 'scout' ? { waiting: [], verified: [] } : await call<Queue>('verify_queue') }; });
  // Finishes deleting any withdrawn photo whose phone lost its connection halfway.
  useEffect(() => { if (d?.trash.length) bin(d.trash).catch(() => {}); }, [d]);
  if (!d) return <Wait error={error} retry={reload} />;
  const editor = d.role !== 'scout';
  const settle = (r: Report, remove: boolean) => async () => { if (remove && !(await confirm('Remove this for everyone?', 'It’s deleted for good.', 'Remove'))) return; await bin(await call<File[]>('resolve_report', { kind: r.kind, ref: r.ref, remove })); toast(remove ? 'Removed.' : 'Kept, and the report is closed.'); await reload(); };
  const hire = async () => { await call('set_role', { username: who, role }); toast(`${who.trim()} is on the team.`); setWho(''); await reload(); };
  const untick = (p: Person) => attempt(async () => { if (await confirm(`Remove the tick from ${p.username}?`, 'They’ll get a note, and can ask again.', 'Remove')) { await call('decide_verification', { user: p.id, ok: false }); await reload(); } });
  const drop = (p: Person) => attempt(async () => { if (await confirm(`Take ${p.username} off the team?`, 'Their photos stay in the galleries.', 'Remove')) { await call('set_role', { username: p.username, role: null }); await reload(); } });
  return <Page title="Team desk" onRefresh={pull} refreshing={refreshing}>
    <Tabs<Tab> value={tab} onChange={setTab} items={[['events', 'Events'], ...(editor ? [['reports', d.reports.length ? `Reports (${d.reports.length})` : 'Reports'], ['verify', d.queue.waiting.length ? `Verify (${d.queue.waiting.length})` : 'Verify']] as [Tab, string][] : []), ['team', 'Team']]} />
    {tab === 'events' && <>{editor && <Btn big kind="hot" icon="plus" label="New event" onPress={() => router.push('/desk/edit')} />}
      {d.events.length ? <Panel style={{ paddingVertical: 6 }}>{d.events.map((e, i) => <Pressable key={e.id} accessibilityRole="link" accessibilityLabel={`Manage ${e.title}`} onPress={() => router.push(`/desk/${e.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, borderTopWidth: i ? 1 : 0, borderColor: c.line }}><View style={{ flex: 1 }}><T bold>{e.title}</T><T small dim>{day(e.starts)}. {{ draft: 'Draft', listed: 'Listed', voting: e.over ? 'Ready to confirm' : 'Voting', done: 'Finished' }[e.status]}. {plural(e.approved, 'photo')}{e.waiting ? `, ${e.waiting} waiting` : ''}</T></View><Icon name="next" color={c.dim} size={20} /></Pressable>)}</Panel> : <Empty text="No events yet." />}</>}
    {tab === 'reports' && (d.reports.length ? d.reports.map(r => <Panel key={r.kind + r.ref} style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 14 }}>{(r.fit || r.look) && <Pressable accessibilityRole="link" accessibilityLabel={`Open the reported ${r.kind}`} onPress={() => router.push(r.fit ? `/fit/${r.ref}` : `/desk/${r.look!.event}`)} style={[s.pic, { width: 90, borderRadius: 16 }]}>{r.fit ? <Picture fit={r.fit} /> : <Snap path={r.look!.image} label="" />}</Pressable>}
        <View style={{ flex: 1, gap: 4 }}><T bold>{r.kind === 'fit' ? `Fit by ${r.fit!.user.username}` : r.kind === 'comment' ? `Comment by ${r.comment!.user.username}` : 'Event photo'}</T><T>{r.comment?.body ?? r.fit?.caption ?? ''}</T><T small dim>{plural(r.count, 'report')}, first {ago(r.since)}</T>{r.reasons.map(x => <T key={x} small>{x}</T>)}</View></View>
      <View style={s.row}><Btn label="Remove it" onPress={settle(r, true)} /><Btn kind="ghost" label="Keep it" onPress={settle(r, false)} /></View></Panel>) : <Empty text="No open reports." />)}
    {tab === 'verify' && <>{d.queue.waiting.length ? d.queue.waiting.map(a => <Check key={a.user.id + a.sent} a={a} reload={reload} />) : <Empty text="Nobody is waiting to be checked." />}
      {d.queue.verified.length > 0 && <Panel style={{ gap: 4 }}><T bold>Verified accounts</T>{d.queue.verified.map(p => <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 }}><Who p={p} /><Btn kind="ghost" label="Remove tick" style={{ alignSelf: 'center' }} onPress={() => untick(p)} /></View>)}</Panel>}</>}
    {tab === 'team' && <><Panel style={{ paddingVertical: 6 }}>{d.team.map((p, i) => <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderTopWidth: i ? 1 : 0, borderColor: c.line }}><Face p={p} size={40} /><View style={{ flex: 1 }}><T bold>{p.username}</T><T small dim>{p.role[0].toUpperCase() + p.role.slice(1)}{p.shots ? `, ${plural(p.shots, 'photo')} published` : ''}</T></View>{d.role === 'owner' && p.role !== 'owner' && <Btn kind="ghost" label="Remove" style={{ alignSelf: 'center' }} onPress={() => drop(p)} />}</View>)}</Panel>
      {d.role === 'owner' && <View style={{ gap: 12 }}><Field label="Add someone" placeholder="Username" value={who} onChangeText={setWho} autoCapitalize="none" autoCorrect={false} /><Chips>{ROLES.map(([k, v]) => <Chip key={k} label={v} on={role === k} onPress={() => setRole(k)} />)}</Chips><T small dim>{{ scout: 'Scouts add photos and see only their own.', editor: 'Editors run events, choose photos and handle reports.', owner: 'Owners can do everything, including changing the team.' }[role]}</T><Btn big label="Add to the team" disabled={!who.trim()} onPress={hire} /></View>}</>}
  </Page>;
}

/** One request: open their page, look for the code, then say yes or no. */
function Check({ a, reload }: { a: Ask; reload: () => Promise<void> }) {
  const c = useTheme(), [why, setWhy] = useState(''), [saying, setSaying] = useState(false);
  const decide = (ok: boolean) => async () => { await call('decide_verification', { user: a.user.id, ok, sent: a.sent, why }); toast(ok ? `${a.user.username} is verified.` : 'Declined. They’ll see your reason.'); await reload(); };
  return <Panel style={{ gap: 14 }}><View style={{ gap: 2 }}><Who p={a.user} /><T>{a.user.name}</T><T small dim>{a.kind === 'brand' ? 'Brand' : 'Person'}, asked {ago(a.sent)}</T></View>
    <View style={{ gap: 4 }}><T small dim>Look for this code on their page</T><T bold selectable style={{ fontSize: 22, lineHeight: 28 }}>{a.code}</T><T accessibilityRole="link" style={{ color: c.on, fontWeight: '600', paddingVertical: 6 }} onPress={() => attempt(() => Linking.openURL(a.link))}>{a.link.replace('https://', '')}</T></View>
    {saying ? <><Field label="Tell them why" placeholder="We couldn’t find the code" value={why} onChangeText={setWhy} maxLength={200} /><View style={s.row}><Btn label="Decline" onPress={decide(false)} /><Btn kind="ghost" label="Go back" onPress={() => setSaying(false)} /></View></>
      : <View style={s.row}><Btn label="Verify" onPress={decide(true)} /><Btn kind="ghost" label="Decline" onPress={() => setSaying(true)} /></View>}</Panel>;
}
