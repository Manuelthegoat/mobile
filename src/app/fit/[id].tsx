import { useState } from 'react';
import { Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { removeFiles } from '../../lib/photo';
import { SOURCES } from '../../lib/shared.js';
import { HOT, useTheme } from '../../lib/theme';
import { useSession } from '../../lib/session';
import { ago, back, confirm, money, plural, useData } from '../../lib/util';
import type { Fit, Person } from '../../lib/types';
import { Btn, Chip, Chips, Face, Field, H, Icon, IconBtn, Page, Panel, Picture, Swatches, T, Taps, Tick, Wait, Who, attempt, badgeToasts, s, toast } from '../../ui';

type Data = { fit: Fit; battle: { id: number; status: string; theme: string } | null; comments: { id: number; body: string; created: string; user: Person; mine: boolean }[] };
export default function FitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), c = useTheme(), { me } = useSession(), { width } = useWindowDimensions(), [say, setSay] = useState(''), [page, setPage] = useState(0);
  const { data, error, reload, pull, refreshing } = useData(() => call<Data>('get_fit', { id: Number(id) }), id);
  if (!data) return <Wait error={error} retry={reload} />;
  const { fit: f, comments, battle: b } = data, priced = f.pieces.filter(p => p.price !== null), look = (q: string) => router.navigate({ pathname: '/discover', params: { q } });
  const send = async () => { badgeToasts(await call<string[]>('add_comment', { fit: f.id, body: say })); setSay(''); await reload(); };
  const remove = async () => { if (await confirm('Delete this fit?', 'Its photos, comments and finished battles go with it. This can’t be undone.', 'Delete')) { const files = await call<string[]>('delete_fit', { id: f.id }); await removeFiles(files); toast('Fit deleted.'); back(); } };
  const report = async () => { if (await confirm('Report this fit?', 'It gets logged for review and disappears from your feed.', 'Report')) { await call('report_fit', { fit: f.id }); toast('Reported. You won’t see it in your feed.'); back(); } };
  const share = () => attempt(() => Share.share({ message: `${f.user.username}’s fit on Fitcheck: ${Linking.createURL(`/fit/${f.id}`)}` }));
  const flag = async (ref: number) => { if (await confirm('Report this comment?', 'The Fitcheck team will look at it.', 'Report')) { await call('flag', { kind: 'comment', ref }); toast('Reported. Thank you.'); } };
  const crown = async () => { if (await confirm('Make this Fit of the Day?', 'It replaces today’s and shows on everyone’s home screen.', 'Make it')) { await call('set_fotd', { fit: f.id }); toast('It’s today’s Fit of the Day.'); } };
  const shots = f.sketch ? [0] : f.images.map((_, i) => i);
  return <Page pad={false} bleed onRefresh={pull} refreshing={refreshing} right={<IconBtn name="share" label="Share" onPress={share} />}>
    <View style={{ backgroundColor: c.soft }}><ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={e => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>{shots.map(i => <View key={i} style={{ width, aspectRatio: 0.7 }}><Picture fit={f} i={i} /></View>)}</ScrollView>
      {shots.length > 1 && <View accessible accessibilityLabel={`Photo ${page + 1} of ${shots.length}`} style={{ position: 'absolute', bottom: 52, alignSelf: 'center', flexDirection: 'row', gap: 6, padding: 8, borderRadius: 12, backgroundColor: '#0e0e1180' }}>{shots.map(i => <View key={i} style={{ width: i === page ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === page ? '#fff' : '#ffffff80' }} />)}</View>}</View>
    <View style={[s.pad, { marginTop: -36, borderTopLeftRadius: 36, borderTopRightRadius: 36, borderCurve: 'continuous', backgroundColor: c.bg }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><Who p={f.user} /><Taps fit={f} /></View>
      <View style={{ gap: 10 }}><H size={28}>{f.caption || `${f.user.username}’s fit`}</H><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Swatches colours={f.palette} size={28} /><T small dim>{ago(f.created)}</T></View></View>
      <Btn kind="hot" big label={f.mine ? 'Battle with this' : `Challenge ${f.user.username}`} onPress={() => router.push({ pathname: '/corner', params: f.mine ? { fit: f.id } : { vs: f.user.username } })} />
      <View style={s.row}><Btn kind="ghost" icon="stack" label="Add to collection" onPress={() => router.push(`/collect/${f.id}`)} />{(me?.role === 'owner' || me?.role === 'editor') && f.images.length > 0 && <Btn kind="ghost" icon="flash" label="Fit of the Day" onPress={crown} />}</View>
      {b && <Pressable accessibilityRole="link" accessibilityLabel={`Open battle: ${b.theme}`} onPress={() => router.push(`/battle/${b.id}`)}><Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: b.status === 'live' ? HOT : c.dim }} /><View style={{ flex: 1 }}><T bold>{b.status === 'live' ? 'In a live battle now' : 'Fought in a battle'}</T><T small dim>{b.theme}</T></View><Icon name="next" color={c.dim} size={20} /></Panel></Pressable>}
      {f.tags.length > 0 && <Chips>{f.tags.map(t => <Chip key={t} label={t} onPress={() => look(t)} />)}</Chips>}
      {f.pieces.length > 0 && <Panel><H size={20} style={{ marginBottom: 6 }}>What’s in it</H>{f.pieces.map((p, i) => <View key={i} style={{ flexDirection: 'row', gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: c.line }}><View style={{ flex: 1 }}><T bold>{p.name}</T><T small dim>{!!p.brand && <T small accessibilityRole="link" style={{ color: c.on }} onPress={() => look(p.brand)}>{p.brand}, </T>}{(SOURCES as any)[p.source].toLowerCase()}</T>{p.url && <T small accessibilityRole="link" style={{ color: c.on, fontWeight: '600', paddingVertical: 4 }} onPress={() => attempt(() => Linking.openURL(p.url!))}>Shop link</T>}</View>{p.price !== null && <T>{money(p.price, f.currency)}</T>}</View>)}
        {priced.length > 1 && <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderColor: c.line, paddingTop: 12 }}><T bold>Whole fit</T><T bold>{money(priced.reduce((a, p) => a + Number(p.price), 0), f.currency)}</T></View>}</Panel>}
      <H size={20}>{comments.length ? plural(comments.length, 'comment') : 'No comments yet'}</H>
      {comments.map(m => <View key={m.id} style={{ flexDirection: 'row', gap: 10 }}><Pressable accessibilityRole="link" accessibilityLabel={m.user.username} onPress={() => router.push({ pathname: '/u/[name]', params: { name: m.user.username } })}><Face p={m.user} /></Pressable><View style={{ flex: 1 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><T bold numberOfLines={1} style={{ flexShrink: 1 }}>{m.user.username}</T>{m.user.verified && <Tick size={15} />}<T small dim>{ago(m.created)}</T></View><T>{m.body}</T></View>{!m.mine && <T small dim accessibilityRole="button" accessibilityLabel="Report comment" style={{ padding: 8, textDecorationLine: 'underline' }} onPress={() => attempt(() => flag(m.id))}>Report</T>}{m.mine && <T small dim accessibilityRole="button" accessibilityLabel="Delete comment" style={{ padding: 8, textDecorationLine: 'underline' }} onPress={() => attempt(async () => { await call('delete_comment', { id: m.id }); await reload(); })}>Delete</T>}</View>)}
      <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Field accessibilityLabel="Comment" placeholder="Say something useful" value={say} onChangeText={setSay} maxLength={300} /></View><Btn label="Post" disabled={!say.trim()} onPress={send} style={{ minHeight: 52 }} /></View>
      <T small dim accessibilityRole="button" style={{ textDecorationLine: 'underline', paddingVertical: 10 }} onPress={() => attempt(f.mine ? remove : report)}>{f.mine ? 'Delete this fit' : 'Report this fit'}</T>
    </View></Page>;
}
