import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { useData } from '../../lib/util';
import type { Battle } from '../../lib/types';
import { vivid } from '../../lib/theme';
import { Btn, Duel, Empty, H, IconBtn, Page, Tabs, Top, Wait, s } from '../../ui';

type Tab = 'judge' | 'mine' | 'open' | 'results';
export default function Battles() {
  const q = useLocalSearchParams<{ tab?: Tab }>(), [tab, setTab] = useState<Tab>('judge'), [seen, setSeen] = useState<number[]>([]), [current, setCurrent] = useState<Battle | null>(null);
  const { data, error, reload, pull, refreshing } = useData(() => call<Record<'judge' | 'incoming' | 'mine' | 'open' | 'results', Battle[]>>('list_battles'));
  useEffect(() => { if (q.tab) { setTab(q.tab); router.setParams({ tab: undefined }); } }, [q.tab]);
  if (!data) return <Wait error={error} retry={reload} />;
  // The battle being judged stays put after the vote, so the split can be read before moving on.
  const now = current ?? data.judge.find(b => !seen.includes(b.id));
  const next = () => { if (now) setSeen(l => [...l, now.id]); setCurrent(null); };
  const close = (b: Battle) => async () => { await call('close_battle', { battle: b.id }); await reload(); };
  const wall = (list: Battle[], under?: (b: Battle) => ReactNode) => list.map(b => <View key={b.id} style={{ gap: 10 }}><Duel battle={b} />{under?.(b)}</View>);
  return <Page pad={false} onRefresh={pull} refreshing={refreshing} glow={tab === 'judge' && now?.blue ? [vivid(now.red.palette), vivid(now.blue.palette)] : undefined}>
    <Top title="Battles" extra={<IconBtn name="plus" label="Start a battle" onPress={() => router.push('/corner')} />} /><View style={{ paddingHorizontal: 18, paddingVertical: 14 }}>
      <Tabs<Tab> value={tab} onChange={setTab} items={[['judge', 'Judge'], ['mine', data.incoming.length ? `Yours (${data.incoming.length})` : 'Yours'], ['open', 'Open'], ['results', 'Results']]} /></View>
    {tab === 'judge' ? (now ? <Duel key={now.id} battle={now} title="Who wore it better?" onNext={next} onChange={setCurrent} /> : <View style={{ paddingHorizontal: 18 }}><Empty text="You’ve judged them all. New battles start whenever someone answers a challenge." action="Start a battle" to="/corner" /></View>)
      : <View style={{ paddingHorizontal: 12, gap: 18 }}>
        {tab === 'mine' && <>{data.incoming.length > 0 && <><H size={20} style={{ paddingHorizontal: 6 }}>Challenges for you</H>{wall(data.incoming, b => <View style={s.row}><Btn kind="hot" label="Pick a fit" onPress={() => router.push({ pathname: '/corner', params: { battle: b.id } })} /><Btn kind="ghost" label="Decline" onPress={close(b)} /></View>)}</>}
          <H size={20} style={{ paddingHorizontal: 6 }}>In progress</H>{data.mine.length ? wall(data.mine, b => b.status !== 'live' && <Btn kind="ghost" label="Call it off" onPress={close(b)} />) : <Empty text="You have no battles running." action="Start a battle" to="/corner" />}</>}
        {tab === 'open' && (data.open.length ? wall(data.open) : <Empty text="No open battles right now. Start one and wait for a challenger." action="Start one" to="/corner" />)}
        {tab === 'results' && (data.results.length ? wall(data.results) : <Empty text="No finished battles yet. Voting runs for 24 hours." />)}</View>}
  </Page>;
}
