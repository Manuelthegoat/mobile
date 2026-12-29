import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HOT, INK, LILAC, MINT, SUN, useTheme, vivid } from '../../lib/theme';
import { plural, useData } from '../../lib/util';
import type { Fit, Person } from '../../lib/types';
import { IrlDoor } from '../../irl';
import { Btn, Card, Chip, Empty, Field, Glow, H, T, Tabs, Top, Who, attempt } from '../../ui';

type Tab = '' | 'trending' | 'following' | 'new';
type Trends = { tags: { tag: string; now: number; was: number }[]; brands: string[] };
const TILES = [LILAC, HOT, SUN, MINT, '#8fc7ff', '#ff9ec4'];
export default function Discover() {
  const { top, bottom } = useSafeAreaInsets();
  const c = useTheme(), q = useLocalSearchParams<{ q?: string }>().q ?? '', [text, setText] = useState(q), [tab, setTab] = useState<Tab>(''), [more, setMore] = useState<Fit[]>([]), [end, setEnd] = useState(false), page = useRef(0), loading = useRef(false), key = `${tab}|${q}`;
  const look = (t: string) => router.setParams({ q: t.trim() });
  useEffect(() => setText(q), [q]);
  const { data, error, reload, pull, refreshing } = useData(async () => {
    if (q) return { ...(await call<{ people: Person[]; fits: Fit[] }>('search', { q })), more: false, trends: null };
    const [f, trends] = await Promise.all([tab === 'trending' ? call<{ fits: Fit[]; more: boolean }>('trending') : call<{ fits: Fit[]; more: boolean }>('feed', { tab, page: 0 }), call<Trends>('trends')]);
    return { ...f, people: [] as Person[], trends };
  }, key);
  useEffect(() => { page.current = 0; setMore([]); setEnd(!data?.more); }, [data]);
  const nextPage = () => attempt(async () => {
    if (loading.current || end || !data) return;
    loading.current = true;
    try { const from = data, r = await call<{ fits: Fit[]; more: boolean }>('feed', { tab, page: ++page.current }); if (from === data) { setMore(l => [...l, ...r.fits]); setEnd(!r.more); } } catch (e) { page.current--; setEnd(true); throw e; } finally { loading.current = false; }
  });
  const all = data ? [...data.fits, ...more.filter(m => !data.fits.some(f => f.id === m.id))] : [], fits = all.filter((f, i) => all.findIndex(x => x.id === f.id) === i);
  const head = <View style={{ gap: 20, paddingBottom: 16, marginHorizontal: -9 }}>
    <View style={{ gap: 12 }}><Top title={q || 'Discover'} /><View style={{ paddingHorizontal: 18, gap: 12 }}><Field accessibilityLabel="Search" placeholder="Brands, styles, pieces, people" value={text} onChangeText={setText} returnKeyType="search" autoCorrect={false} onSubmitEditing={() => look(text)} />{!!q && <Btn kind="ghost" label="Clear search" onPress={() => look('')} />}</View></View>
    {!q && <View style={{ paddingHorizontal: 12 }}><IrlDoor /></View>}
    {!!data?.trends?.tags.length && <View style={{ gap: 12 }}><H size={20} style={{ paddingHorizontal: 18 }}>Styles this week</H>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 10 }}>{data.trends.tags.slice(0, 8).map((t, i) => <Pressable key={t.tag} accessibilityRole="link" accessibilityLabel={`${t.tag}, ${plural(t.now, 'fit')}`} onPress={() => look(t.tag)} style={({ pressed }) => ({ width: 164, height: 124, borderRadius: 30, borderCurve: 'continuous', padding: 16, justifyContent: 'space-between', backgroundColor: TILES[i % TILES.length], transform: [{ scale: pressed ? 0.96 : 1 }] })}><H size={21} accessibilityRole="text" numberOfLines={1} adjustsFontSizeToFit style={{ color: INK }}>{t.tag}</H><View><T bold style={{ color: INK }}>{plural(t.now, 'fit')}</T><T small style={{ color: INK }}>{t.was > 0 && t.was !== t.now ? `${t.now > t.was ? 'Up' : 'Down'} from ${t.was}` : 'This week'}</T></View></Pressable>)}</ScrollView>
      {data.trends.brands.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 8 }}>{data.trends.brands.map(b => <Chip key={b} label={b} onPress={() => look(b)} />)}</ScrollView>}</View>}
    <View style={{ paddingHorizontal: 14, gap: 10 }}>{q ? <>{data?.people.map(p => <Who key={p.id} p={p} />)}{data && <T bold>{plural(fits.length, 'fit')}</T>}</> : <Tabs<Tab> value={tab} onChange={setTab} items={[['', 'For you'], ['trending', 'Trending'], ['following', 'Following'], ['new', 'Newest']]} />}</View></View>;
  return <View style={{ flex: 1, backgroundColor: c.bg }}><FlatList contentInsetAdjustmentBehavior="never" contentContainerStyle={{ paddingHorizontal: 9, paddingTop: top + 6, paddingBottom: bottom + 150 }} data={fits} numColumns={2} keyExtractor={f => String(f.id)} renderItem={({ item, index }) => <View style={{ width: '50%' }}><Card fit={item} low={index % 2 === 1} /></View>} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<>{fits.length > 1 && <View style={{ position: 'absolute', left: -9, right: -9, top: -top - 6 }}><Glow colours={[vivid(fits[0].palette), vivid(fits[1].palette)]} h={420} /></View>}{head}</>} onEndReached={q ? undefined : nextPage} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.ink} progressViewOffset={top + 40} />} initialNumToRender={6} windowSize={7}
    ListEmptyComponent={!data ? (error ? <View style={{ gap: 12 }}><T>{error}</T><Btn label="Try again" onPress={reload} /></View> : <ActivityIndicator color={c.ink} />) : <Empty text={q ? 'Nothing matches. Try a brand, or a piece like “boots”.' : tab === 'trending' ? 'Nothing is trending this week. Give some fits props to get it going.' : tab === 'following' ? 'Follow some people and their fits land here.' : 'Nothing here yet.'} />} /></View>;
}
