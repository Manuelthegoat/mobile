import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, router } from 'expo-router';
import { call } from '../../lib/supabase';
import { HOT, INK, LILAC, MINT, Night, SHOW, SUN, useTheme } from '../../lib/theme';
import { useData } from '../../lib/util';
import type { Person } from '../../lib/types';
import { award, day } from '../../irl';
import { Empty, Face, H, IconBtn, Logo, Page, T, Wait } from '../../ui';

type Stamp = { event: number; title: string; city: string; date: string; look: number | null; awards: string[] };
type Data = { user: Person; no: number; since: string; mine: boolean; attended: number; featured: number; wins: number; honours: number; fotd: number; briefs: number; stamps: Stamp[] };
const INKS = ['#b8390d', '#4d35b5', '#0c6b4e', '#8a5a00'];
export default function Passport() {
  const c = useTheme(), { name } = useLocalSearchParams<{ name: string }>(), { data: p, error, reload, pull, refreshing } = useData(() => call<Data>('passport', { username: name }), name);
  if (!p) return <Wait error={error} retry={reload} />;
  const no = String(p.no).padStart(6, '0');
  const num = (n: number, label: string) => <View accessible accessibilityLabel={`${n} ${label}`} style={{ width: '33.3%', paddingVertical: 8 }}><Text style={st.num}>{n}</Text><T small style={{ color: INK }}>{label}</T></View>;
  const share = () => { Share.share({ message: `${p.user.username}’s Fitcheck passport, member ${no}: ${Linking.createURL(`/passport/${p.user.username}`)}` }).catch(() => {}); };
  return <Page pad={false} onRefresh={pull} refreshing={refreshing} glow={[LILAC, HOT, MINT]} right={<IconBtn name="share" label="Share this passport" onPress={share} />}>
    <View style={{ padding: 12, gap: 26 }}>
      <View style={st.book}>
        <View style={{ padding: 22, gap: 20 }}><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Night.Provider value><View style={st.brand}><Logo size={18} /></View></Night.Provider>{p.no <= 100 && <View style={st.founder}><Text style={{ fontWeight: '700', fontSize: 13, color: '#fff' }}>Founding member</Text></View>}</View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}><View style={{ borderWidth: 3, borderColor: INK, borderRadius: 50 }}><Face p={p.user} size={88} /></View><View style={{ flex: 1 }}><H size={26} numberOfLines={2} style={{ color: INK }}>{p.user.name}</H><T style={{ color: INK }}>@{p.user.username}{p.user.verified ? ', verified' : ''}</T></View></View>
          <View><Text accessibilityLabel={`Member number ${p.no}`} style={st.no}>{no}</Text><T small style={{ color: INK }}>Member since {new Date(p.since).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</T></View></View>
        <View style={st.fold}><View style={[st.notch, { left: -13, backgroundColor: c.bg }]} /><View style={st.dash} /><View style={[st.notch, { right: -13, backgroundColor: c.bg }]} /></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 22, paddingTop: 10 }}>{num(p.attended, 'events')}{num(p.featured, 'features')}{num(p.honours, 'awards')}{num(p.wins, 'battle wins')}{num(p.fotd, 'Fit of the Day')}{num(p.briefs, 'briefs')}</View>
      </View>
      <View style={{ gap: 14 }}><H size={26} style={{ paddingHorizontal: 6 }}>Stamps</H>{p.stamps.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>{p.stamps.map((x, i) => { const ink = INKS[x.event % INKS.length], words = x.awards.length ? award(x.awards[0]) : x.look ? 'Featured' : 'Was there';
        return <Pressable key={x.event} accessibilityRole="link" accessibilityLabel={`${x.title}, ${words}`} onPress={() => router.push(x.look ? `/look/${x.look}` : `/event/${x.event}`)} style={[st.page, { transform: [{ rotate: `${[-3, 2, 1.5, -2][i % 4]}deg` }] }]}><View style={[st.stamp, { borderColor: ink, borderRadius: x.event % 2 ? 80 : 18 }]}><Text numberOfLines={2} adjustsFontSizeToFit style={{ fontFamily: SHOW, fontSize: 17, lineHeight: 20, textAlign: 'center', color: ink }}>{x.title}</Text><Text style={[st.small, { color: ink }]}>{[x.city, day(x.date)].filter(Boolean).join(', ')}</Text><Text style={[st.small, { color: ink, fontWeight: '800' }]}>{words}</Text></View></Pressable>; })}</View>
        : <Empty text={p.mine ? 'Your first stamp comes from a Fitcheck IRL event. Check in at the door, or get photographed.' : 'No stamps yet.'} action={p.mine ? 'See events' : undefined} to="/irl" />}
        {p.mine && p.stamps.length > 0 && <T small dim style={{ paddingHorizontal: 6 }}>Other people only see events where you were featured.</T>}</View>
    </View></Page>;
}
const st = StyleSheet.create({
  book: { backgroundColor: SUN, borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden' }, brand: { backgroundColor: INK, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 }, founder: { backgroundColor: INK, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  no: { fontFamily: SHOW, fontSize: 46, lineHeight: 52, letterSpacing: 1, color: INK, fontVariant: ['tabular-nums'] }, num: { fontFamily: SHOW, fontSize: 26, lineHeight: 32, color: INK },
  fold: { height: 26, justifyContent: 'center' }, dash: { borderTopWidth: 2, borderStyle: 'dashed', borderColor: '#0e0e1155', marginHorizontal: 22 }, notch: { position: 'absolute', width: 26, height: 26, borderRadius: 13 },
  page: { width: 160, height: 160, backgroundColor: '#fbf6ea', borderRadius: 18, padding: 10 }, stamp: { flex: 1, borderWidth: 3, alignItems: 'center', justifyContent: 'center', padding: 12, gap: 4 }, small: { fontSize: 12, lineHeight: 15, textAlign: 'center', fontWeight: '600' },
});
