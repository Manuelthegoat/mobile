// Pieces shared by the Fitcheck IRL screens: events, photos taken at them, and awards.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AWARDS } from './lib/shared.js';
import { imageUrl } from './lib/supabase';
import { HOT, INK, Night, SHOW } from './lib/theme';
import { plural } from './lib/util';
import type { Look, Occasion } from './lib/types';
import { Clock, H, Icon, Scrim, T, s } from './ui';

export const award = (k: string): string => (AWARDS as Record<string, string>)[k] ?? k;
export const day = (t: string) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export const hour = (t: string) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export const place = (e: { city: string; venue?: string }) => [e.venue, e.city].filter(Boolean).join(', ');
/** Wraps a screen so it stays dark whatever the phone is set to. */
export const After = ({ children }: { children: ReactNode }) => <Night.Provider value><StatusBar style="light" />{children}</Night.Provider>;
export const IrlLogo = ({ size = 25 }: { size?: number }) => <View accessible accessibilityLabel="Fitcheck IRL" style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.28 }}><H size={size} accessibilityRole="text" style={{ color: '#fff' }}>Fitcheck</H><View style={{ backgroundColor: HOT, borderRadius: size * 0.3, paddingHorizontal: size * 0.32 }}><H size={size} accessibilityRole="text" style={{ color: INK }}>IRL</H></View></View>;

export const Snap = ({ path, label }: { path: string; label: string }) => <Image source={imageUrl(path, 'events')} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessible accessibilityLabel={label} />;
const state = (e: Occasion) => e.status === 'voting' ? (e.over ? 'Counting the votes' : 'Voting is open') : e.status === 'done' ? 'Results are in' : e.status === 'draft' ? 'Draft' : day(e.starts);
export function EventCard({ e, wide = true, to }: { e: Occasion; wide?: boolean; to?: any }) {
  const live = e.status === 'voting' && !e.over;
  return <Night.Provider value><Pressable accessibilityRole="link" accessibilityLabel={`Event: ${e.title}. ${state(e)}`} onPress={() => router.push(to ?? `/event/${e.id}`)} style={({ pressed }) => [st.card, { minHeight: wide ? (e.cover ? 380 : 236) : 200, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
    {e.cover ? <><Snap path={e.cover} label="" /><Scrim h="75%" /></> : <View pointerEvents="none" style={{ position: 'absolute', right: -50, top: -40, opacity: 0.9, transform: [{ rotate: '12deg' }] }}><Icon name="flash" color={HOT} fill={HOT} size={210} /></View>}
    <View style={{ flexDirection: 'row' }}><View style={[st.state, live && { backgroundColor: HOT }]}><Text style={{ fontWeight: '700', fontSize: 14, color: live ? INK : '#fff' }}>{state(e)}</Text>{live && <Clock to={e.ends!} style={{ fontSize: 14, lineHeight: 18, color: INK }} />}</View></View>
    <View style={{ flex: 1, minHeight: 40 }} /><H size={wide ? 38 : 28} style={{ color: '#fff' }}>{e.title}</H><T style={{ color: '#ffffffd9' }}>{[place(e), e.looks ? plural(e.looks, 'fit') : e.going ? `${e.going} going` : ''].filter(Boolean).join(', ')}</T></Pressable></Night.Provider>;
}
/** The way in to Fitcheck IRL from Discover. */
export const IrlDoor = () => <Pressable accessibilityRole="link" accessibilityLabel="Open Fitcheck IRL" onPress={() => router.push('/irl')} style={({ pressed }) => [st.door, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}><View style={{ flex: 1, gap: 4 }}><IrlLogo size={23} /><T small style={{ color: '#ffffffc0' }}>Best dressed at real events, picked by you</T></View><Icon name="next" color="#fff" /></Pressable>;

/** Photos in two uneven columns, like prints laid out on a table. */
export function Prints({ looks, render }: { looks: Look[]; render?: (l: Look) => ReactNode }) {
  const cols = [looks.filter((_, i) => i % 2 === 0), looks.filter((_, i) => i % 2 === 1)];
  return <View style={{ flexDirection: 'row', gap: 6 }}>{cols.map((l, i) => <View key={i} style={{ flex: 1, gap: 6 }}>{l.map((x, j) => <View key={x.id}>{render ? render(x) : <Print l={x} tall={(i + j) % 2 === 0} />}</View>)}</View>)}</View>;
}
function Print({ l, tall }: { l: Look; tall: boolean }) {
  return <Pressable accessibilityRole="link" accessibilityLabel={`Open look${l.wearer ? ` worn by ${l.wearer.username}` : ''}${l.honours.length ? `, ${l.honours.map(h => award(h.award)).join(', ')}` : ''}`} onPress={() => router.push(`/look/${l.id}`)} style={({ pressed }) => [st.print, { aspectRatio: tall ? 0.68 : 0.85, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
    <Snap path={l.image} label="" /><Scrim h="35%" />{l.honours.length > 0 && <View style={st.won}><Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 13, color: INK }}>{award(l.honours[0].award)}</Text></View>}
    {l.wearer && <Text numberOfLines={1} style={[s.name, { position: 'absolute', left: 12, right: 12, bottom: 10 }]}>{l.wearer.username}</Text>}</Pressable>;
}
/** The winners, biggest first. */
export function Podium({ looks }: { looks: Look[] }) {
  const rows = looks.flatMap(l => l.honours.map(h => ({ l, h }))), order = Object.keys(AWARDS);
  rows.sort((a, b) => order.indexOf(a.h.award) - order.indexOf(b.h.award));
  return <View style={{ gap: 6 }}>{rows.map(({ l, h }, i) => <Pressable key={h.award + l.id} accessibilityRole="link" accessibilityLabel={`${award(h.award)}: ${l.wearer?.username ?? 'open look'}`} onPress={() => router.push(`/look/${l.id}`)} style={[st.print, { aspectRatio: i ? 1.05 : 0.86 }]}><Snap path={l.image} label="" /><Scrim h="70%" />
    <View style={{ position: 'absolute', left: 18, right: 18, bottom: 16 }}><Text style={{ fontFamily: SHOW, color: '#fff', fontSize: i ? 26 : 42, lineHeight: i ? 30 : 47, letterSpacing: -0.8 }}>{award(h.award)}</Text><T bold style={{ color: '#fff' }}>{l.wearer?.username ?? 'Name not shared'}{h.votes != null ? `, ${plural(h.votes, 'vote')}` : ''}</T>{h.award === 'editorial' && !!l.pick && <T small style={{ color: '#ffffffd9' }}>{l.pick}</T>}</View></Pressable>)}</View>;
}
const st = StyleSheet.create({
  card: { borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#17171b', padding: 20 }, state: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 32, paddingHorizontal: 13, borderRadius: 16, backgroundColor: '#0e0e11c0' },
  door: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0e0e11', borderRadius: 28, borderCurve: 'continuous', padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff30' },
  print: { borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#222228' }, won: { position: 'absolute', top: 10, left: 10, maxWidth: '88%', backgroundColor: HOT, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
});
