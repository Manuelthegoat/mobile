import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { call } from '../../lib/supabase';
import { content } from '../../lib/content';
import { POINTS, VOTE_GOAL } from '../../lib/shared.js';
import { HOT, INK, LILAC, SHOW, vivid, useTheme } from '../../lib/theme';
import { midnight, plural, today, useData } from '../../lib/util';
import type { Battle, Fit, Occasion } from '../../lib/types';
import { EventCard } from '../../irl';
import { Btn, Duel, Empty, Grid, H, Icon, Page, Panel, Picture, Ring, Scrim, T, Taps, Top, Wait, s } from '../../ui';

type Today = { event: Battle | null; posted: boolean; votes: number; results: number; incoming: number; rank: number | null; streak: { current: number; laundry: boolean }; week: { day: string; on: boolean }[] };
/** A square like the ones on an iPhone home screen: something to look at on top, what to do underneath. */
function Widget({ to, title, sub, bg, children }: { to: any; title: string; sub: string; bg?: string; children: ReactNode }) {
  const c = useTheme(), ink = bg ? INK : c.ink;
  return <Pressable accessibilityRole="link" accessibilityLabel={`${title}. ${sub}`} onPress={() => router.push(to)} style={({ pressed }) => [st.widget, { backgroundColor: bg ?? c.card, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>{children}<View><T bold style={{ fontSize: 17, color: ink }}>{title}</T><T small style={{ color: bg ? INK : c.dim }}>{sub}</T></View></Pressable>;
}
export default function Home() {
  const c = useTheme(), [closed, setClosed] = useState(() => { try { return localStorage.getItem('banner'); } catch { return null; } });
  const { data, error, reload, pull, refreshing, put } = useData(() => Promise.all([call<Today>('today', { day: today(), midnight: midnight() }), call<{ fits: Fit[] }>('feed', { tab: '', page: 0 }), call<{ fotd: Fit | null; event: Occasion | null }>('front').catch(() => null), content()]));
  if (!data) return <Wait error={error} retry={reload} />;
  const [t, feed, front, { brief, banner }] = data, star = front?.fotd, e = t.event;
  return <Page pad={false} onRefresh={pull} refreshing={refreshing} glow={e?.blue ? [vivid(e.red.palette), vivid(e.blue.palette)] : [HOT, LILAC]}>
    <Top />
    <View style={{ paddingTop: 14 }}>{e ? <Duel battle={e} title="Who wore it better?" onChange={b => put(([x, f, n, m]) => [{ ...x, event: b, votes: x.votes + (x.event?.canVote ? 1 : 0) }, f, n, m])} /> : <View style={{ paddingHorizontal: 12 }}><Empty text="No battles yet. Post a fit, then start the first one." action="Post a fit" to="/post" /></View>}</View>
    <View style={{ paddingHorizontal: 12, paddingTop: 26, gap: 12 }}>
      {banner && banner.at !== closed && <Panel style={{ flexDirection: 'row', gap: 8, backgroundColor: LILAC }}><Pressable accessibilityRole={banner.link ? 'link' : 'text'} disabled={!banner.link} onPress={() => router.push(banner.link as any)} style={{ flex: 1, gap: 2 }}><T bold style={{ color: INK }}>{banner.title}</T>{!!banner.body && <T style={{ color: INK }}>{banner.body}</T>}</Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Close this message" hitSlop={12} onPress={() => { setClosed(banner.at); try { localStorage.setItem('banner', banner.at); } catch { /* it just shows again */ } }}><Icon name="x" color={INK} size={20} /></Pressable></Panel>}
      {front?.event && <EventCard e={front.event} />}
      {star && <Pressable accessibilityRole="link" accessibilityLabel={`Fit of the Day by ${star.user.username}`} onPress={() => router.push(`/fit/${star.id}`)} style={({ pressed }) => [st.star, { transform: [{ scale: pressed ? 0.98 : 1 }] }]}><Picture fit={star} /><Scrim h="60%" />
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: 20, gap: 4 }}><H size={44} style={{ color: '#fff' }}>Fit of the Day</H><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ flex: 1 }}><T bold style={{ color: '#fff' }}>{star.user.username}</T>{!!star.caption && <T small numberOfLines={2} style={{ color: '#ffffffd9' }}>{star.caption}</T>}</View><Taps fit={star} over /></View></View></Pressable>}
      <Panel style={{ gap: 14 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><T style={{ fontFamily: SHOW, fontSize: 52, lineHeight: 58, letterSpacing: -2 }}>{t.streak.current}</T><View style={{ flex: 1 }}><T bold>day streak</T><T small dim>{t.streak.laundry ? 'Yesterday was your laundry day, so post today' : t.posted ? 'Today is in the bag' : 'Post today to keep it moving'}</T></View></View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{t.week.map((d, i) => <View key={d.day} accessible accessibilityLabel={`${d.day}, ${d.on ? 'posted' : 'no fit'}`} style={[s.mid, st.day, { backgroundColor: d.on ? HOT : c.soft }, i === t.week.length - 1 && !d.on && { borderWidth: 2, borderColor: c.ink }]}><T bold style={{ fontSize: 14, lineHeight: 18, color: d.on ? INK : c.dim }}>{'SMTWTFS'[new Date(d.day + 'T12:00').getDay()]}</T></View>)}</View></Panel>
      <View style={st.pair}>
        <Widget to="/post" bg={t.posted ? undefined : LILAC} title={t.posted ? 'Fit posted' : 'Post today’s fit'} sub={t.posted ? 'Add another any time' : `Worth ${POINTS.fit} points`}><View style={[s.mid, st.badge, { backgroundColor: t.posted ? HOT : INK }]}><Icon name={t.posted ? 'check' : 'camera'} color={t.posted ? INK : '#fff'} size={27} w={2.3} /></View></Widget>
        <Widget to="/battles" title={t.votes >= VOTE_GOAL ? 'Judging done' : `Judge ${VOTE_GOAL - t.votes} more`} sub={`${plural(t.votes, 'battle')} judged today`}><Ring value={t.votes / VOTE_GOAL}><T bold>{Math.min(t.votes, 99)}</T></Ring></Widget>
      </View>
      <View style={st.pair}>
        <Widget to={t.incoming ? { pathname: '/battles', params: { tab: 'mine' } } : '/inbox'} bg={t.incoming || t.results ? HOT : undefined} title={t.incoming ? `${plural(t.incoming, 'challenge')} waiting` : t.results ? `${plural(t.results, 'result')} in` : 'All caught up'} sub={t.incoming ? 'Answer in time' : t.results ? 'See how you did' : 'No new results'}><View style={[s.mid, st.badge, { backgroundColor: t.incoming || t.results ? INK : c.soft }]}><Icon name="bell" color={t.incoming || t.results ? '#fff' : c.ink} size={26} /></View></Widget>
        <Widget to="/rankings" title={t.rank ? 'This week’s rank' : 'Not ranked yet'} sub={t.rank ? 'Resets on Monday' : 'Finish a battle'}>{t.rank ? <T style={{ fontFamily: SHOW, fontSize: 48, lineHeight: 58, letterSpacing: -2 }}>{t.rank}</T> : <View style={[s.mid, st.badge, { backgroundColor: c.soft }]}><Icon name="rank" color={c.ink} size={27} w={2.6} /></View>}</Widget>
      </View>
      <View style={st.brief}><View pointerEvents="none" style={{ position: 'absolute', right: -52, top: -30, opacity: 0.16, transform: [{ rotate: '14deg' }] }}><Icon name="home" color={INK} size={250} w={1.4} /></View>
        <T bold style={{ color: INK }}>Today’s brief</T><H size={34} style={{ color: INK }}>{brief.title}</H><T style={{ color: INK }}>{brief.hint}</T><Btn label="Answer the brief" kind="white" style={{ marginTop: 10 }} onPress={() => router.push({ pathname: '/post', params: { brief: '1' } })} /><T small style={{ color: INK }}>{POINTS.fit + POINTS.brief} points, and it feeds your creativity score</T></View>
    </View>
    <View style={{ paddingHorizontal: 12, paddingTop: 34, gap: 16 }}><H size={26} style={{ paddingHorizontal: 6 }}>Picked for you</H>{feed.fits.length ? <Grid fits={feed.fits.slice(0, 8)} /> : <Empty text="No fits yet. Yours could be the first." />}<Btn kind="ghost" big label="See more fits" onPress={() => router.push('/discover')} /></View>
  </Page>;
}
const st = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 12 }, widget: { flex: 1, minHeight: 164, borderRadius: 32, borderCurve: 'continuous', padding: 18, justifyContent: 'space-between', gap: 14 }, badge: { width: 58, height: 58, borderRadius: 29 }, day: { width: 38, height: 38, borderRadius: 19 },
  star: { aspectRatio: 0.78, borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#8883' }, brief: { backgroundColor: HOT, borderRadius: 32, borderCurve: 'continuous', padding: 22, gap: 8, overflow: 'hidden' },
});
