import { View } from 'react-native';
import { router } from 'expo-router';
import { call } from '../lib/supabase';
import { useSession } from '../lib/session';
import { HOT, INK, LILAC, SHOW, SUN, useTheme } from '../lib/theme';
import { useData } from '../lib/util';
import type { Person } from '../lib/types';
import { Btn, Clock, Face, Page, Panel, T, Wait, Who, s } from '../ui';

type Row = { rank: number; person: Person; points: number; wins: number; losses: number; draws: number };
const STEP = [{ h: 128, bg: SUN }, { h: 92, bg: LILAC }, { h: 70, bg: HOT }];
export default function Rankings() {
  const c = useTheme(), { me } = useSession(), { data: r, error, reload, pull, refreshing } = useData(() => call<{ ends: string; rows: Row[]; you: Row | null; champion: Person | null }>('rankings'));
  if (!r) return <Wait error={error} retry={reload} />;
  const top = r.rows.slice(0, 3), rest = r.rows.slice(3);
  const step = (i: number) => { const x = top[i]; return x ? <View style={{ flex: 1, alignItems: 'center', gap: 8 }}><Face p={x.person} size={i ? 58 : 76} /><T bold small numberOfLines={1} accessibilityRole="link" onPress={() => router.push({ pathname: '/u/[name]', params: { name: x.person.username } })}>{x.person.username}</T>
    <View accessible accessibilityLabel={`Rank ${x.rank}, ${x.points} points`} style={[s.mid, { alignSelf: 'stretch', height: STEP[i].h, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderCurve: 'continuous', backgroundColor: STEP[i].bg }]}><T style={{ fontFamily: SHOW, fontSize: i ? 28 : 42, lineHeight: i ? 34 : 50, color: INK }}>{x.rank}</T><T small bold style={{ color: INK }}>{x.points} points</T></View></View> : <View style={{ flex: 1 }} />; };
  return <Page title="This week" onRefresh={pull} refreshing={refreshing} glow={[SUN, LILAC]}>
    <T dim>Points from finished battles only. The table clears in <Clock to={r.ends} />.{r.champion ? ` Last week’s winner was ${r.champion.username}.` : ''}</T>
    {top.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>{step(1)}{step(0)}{step(2)}</View>}
    {r.you && <Panel style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><T bold>You’re ranked {r.you.rank}</T><T bold>{r.you.points} points</T></Panel>}
    {rest.length > 0 && <Panel style={{ paddingVertical: 6 }}>{rest.map((x, i) => <View key={x.person.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: i ? 1 : 0, borderColor: c.line, paddingVertical: 8 }}><T style={{ width: 34, fontFamily: SHOW, fontSize: 18, color: x.person.id === me?.id ? c.on : c.ink }}>{x.rank}</T><Who p={x.person} /><T small dim>{x.wins}–{x.losses}{x.draws ? `–${x.draws}` : ''}</T><T bold style={{ width: 46, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{x.points}</T></View>)}</Panel>}
    {!r.rows.length && <T>No battles have finished since Monday, so the top spot is empty.</T>}
    <Btn big kind="hot" label="Start a battle" onPress={() => router.push('/corner')} /></Page>;
}
