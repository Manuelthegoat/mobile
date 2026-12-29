import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { canPush, usePush } from '../lib/push';
import { call } from '../lib/supabase';
import { useSession } from '../lib/session';
import { HOT, INK, useTheme } from '../lib/theme';
import { ago, badgeName, useData } from '../lib/util';
import type { Person } from '../lib/types';
import { Btn, Empty, Face, Icon, Page, Panel, T, Wait, s } from '../ui';

type Note = { id: number; kind: string; ref: string | null; seen: boolean; created: string; actor: Person | null; news?: { title: string; body: string; link: string } | null };
const SAY: Record<string, string> = { follow: 'started following you', props: 'gave your fit props', comment: 'commented on your fit', challenge: 'challenged you to a battle', accepted: 'accepted. Your battle is live', declined: 'passed on your challenge', 'result-win': 'lost to you. You won the battle', 'result-loss': 'won your battle', 'result-draw': 'drew with you', 'look-tag': 'photographed you at an event. Say if we can use your name' };
// Notes from Fitcheck itself: heading, line, and where a tap goes.
const NEWS: Record<string, [string, string, string]> = { 'look-live': ['Your photo is up', 'The gallery is open and people are voting', 'look'], 'event-live': ['The gallery is open', 'See who got photographed, then vote', 'event'], 'event-done': ['The results are in', 'See who won the event you voted on', 'event'], honour: ['You won an award', 'Your look took a prize', 'look'], fotd: ['Fit of the Day', 'It’s you today', 'fit'], verified: ['You’re verified', 'Your tick is live', 'u'], 'verify-no': ['We couldn’t verify you yet', 'See why and try again', 'verify'], 'verify-off': ['Your tick was removed', 'See why', 'verify'] };
export default function Inbox() {
  const c = useTheme(), push = usePush(), { refreshMe } = useSession(), { data, error, reload, pull, refreshing } = useData(() => call<Note[]>('inbox'));
  useEffect(() => { if (data) refreshMe().catch(() => {}); }, [data, refreshMe]);
  if (!data) return <Wait error={error} retry={reload} />;
  const open = (n: Note) => (n.news ? router.navigate(n.news.link as any) : n.kind === 'badge' ? router.navigate('/you') : NEWS[n.kind] ? router.push((n.ref ? `/${NEWS[n.kind][2]}/${n.ref}` : `/${NEWS[n.kind][2]}`) as any) : n.kind === 'look-tag' ? router.push(`/look/${n.ref}` as any) : n.kind === 'follow' ? router.push({ pathname: '/u/[name]', params: { name: n.actor!.username } }) : router.push(`/${n.kind === 'props' || n.kind === 'comment' ? 'fit' : 'battle'}/${n.ref}` as any));
  const rows = data.filter(n => n.news || n.kind === 'badge' || NEWS[n.kind] || (n.actor && SAY[n.kind]));
  return <Page title="Activity" onRefresh={pull} refreshing={refreshing}>{canPush && !push.on && <Panel style={{ gap: 12 }}><T bold>Hear about events first</T><T dim>Get news and event updates from Fitcheck on your phone. You can turn them off in Edit profile.</T><Btn label="Turn on notifications" onPress={push.toggle} /></Panel>}{rows.length ? <Panel style={{ paddingVertical: 6 }}>{rows.map((n, i) => <Pressable key={n.id} accessibilityRole="link" onPress={() => open(n)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
    {n.actor ? <Face p={n.actor} size={40} /> : <View style={[s.mid, { width: 40, height: 40, borderRadius: 20, backgroundColor: HOT }]}><Icon name={n.news ? 'bell' : NEWS[n.kind] ? 'flash' : 'check'} color={INK} w={n.kind === 'badge' ? 3 : 2} /></View>}
    <View style={{ flex: 1 }}><T>{n.news ? <><T bold>{n.news.title}</T>{'\n' + n.news.body}</> : <><T bold>{NEWS[n.kind]?.[0] ?? (n.actor ? n.actor.username : badgeName(n.ref!))}</T>{NEWS[n.kind] ? '. ' + NEWS[n.kind][1] : ' ' + (n.actor ? SAY[n.kind] : 'unlocked')}</>}</T><T small dim>{ago(n.created)}</T></View>{!n.seen && <View accessibilityLabel="New" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: HOT }} />}</Pressable>)}</Panel> : <Empty text="Nothing yet. Post a fit or start a battle and this fills up." />}</Page>;
}
