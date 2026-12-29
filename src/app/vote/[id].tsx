import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { call } from '../../lib/supabase';
import { HOT, INK } from '../../lib/theme';
import { useData } from '../../lib/util';
import type { Occasion } from '../../lib/types';
import { After, Snap, award } from '../../irl';
import { Btn, Empty, Icon, Page, T, Tabs, Wait, s, toast } from '../../ui';

type Entry = { id: number; image: string; awards: string[]; yours: boolean };
export default function Vote() {
  const { id } = useLocalSearchParams<{ id: string }>(), { bottom } = useSafeAreaInsets(), [pick, setPick] = useState<number | null>(null), [tab, setTab] = useState<string | null>(null);
  const { data, error, reload } = useData(() => call<{ event: Occasion; looks: Entry[]; mine: Record<string, number> }>('ballot', { event: Number(id) }), id);
  if (!data) return <After><Wait error={error} retry={reload} /></After>;
  const { event: e, looks, mine } = data, now = tab ?? e.awards.find(a => !mine[a]) ?? e.awards[0], cast = mine[now], list = looks.filter(l => l.awards.includes(now)), next = e.awards.find(a => a !== now && !mine[a]);
  const choose = (a: string) => { setTab(a); setPick(null); };
  const send = async () => {
    await call('cast_vote', { look: pick, award: now }); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    toast(next ? `Vote in. Next: ${award(next).toLowerCase()}.` : 'All your votes are in.'); await reload(); if (next) choose(next); else setPick(null);
  };
  return <After><View style={{ flex: 1 }}><Page title={award(now)}>
    {e.canVote || Object.keys(mine).length > 0 ? <>
      <T dim>{cast ? 'Your vote is in, and it’s final.' : 'Go by the clothes. Names are hidden, and everyone sees a different order.'}</T>
      {e.awards.length > 1 && <Tabs value={now} onChange={choose} items={e.awards.map(a => [a, (mine[a] ? '✓ ' : '') + award(a)])} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginHorizontal: -12, paddingBottom: 90 }}>{list.map((l, i) => { const on = (cast ?? pick) === l.id; return <Pressable key={l.id} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!cast || l.yours }} accessibilityLabel={`Look ${i + 1}${l.yours ? ', you can’t vote for this one' : ''}`} disabled={!!cast || l.yours || !e.canVote} onPress={() => { Haptics.selectionAsync().catch(() => {}); setPick(l.id); }}
        style={{ width: '49%', aspectRatio: 0.7, borderRadius: 14, overflow: 'hidden', backgroundColor: '#222228', borderWidth: on ? 5 : 0, borderColor: HOT, opacity: l.yours ? 0.35 : (cast ?? pick) && !on ? 0.55 : 1 }}><Snap path={l.image} label="" />{on && <View style={[s.mid, { position: 'absolute', right: 10, top: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: HOT }]}><Icon name="check" color={INK} w={3} /></View>}</Pressable>; })}</View>
      {!list.length && <Empty text="No looks are up for this one." />}
    </> : <Empty text="Voting isn’t open for this event." />}
  </Page>
    {(pick || (cast && !next)) && <View style={{ position: 'absolute', left: 14, right: 14, bottom: Math.max(bottom, 14) }}>{pick ? <Btn big kind="hot" label={`Vote for ${award(now).toLowerCase()}`} onPress={send} /> : <Btn big kind="white" label="Back to the event" onPress={() => (router.canGoBack() ? router.back() : router.replace(`/event/${id}`))} />}</View>}</View></After>;
}
