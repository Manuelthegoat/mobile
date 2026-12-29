import { View } from 'react-native';
import { router } from 'expo-router';
import { call } from '../lib/supabase';
import { HOT, LILAC } from '../lib/theme';
import { useData } from '../lib/util';
import type { Occasion } from '../lib/types';
import { After, EventCard, IrlLogo } from '../irl';
import { Btn, Empty, H, Page, T, Wait } from '../ui';

export default function Irl() {
  const { data, error, reload, pull, refreshing } = useData(() => call<Record<'live' | 'next' | 'past', Occasion[]>>('irl'));
  if (!data) return <After><Wait error={error} retry={reload} /></After>;
  const none = !data.live.length && !data.next.length && !data.past.length;
  const part = (title: string, list: Occasion[], wide?: boolean) => list.length > 0 && <View style={{ gap: 12 }}><H size={22} style={{ paddingHorizontal: 6 }}>{title}</H>{list.map(e => <EventCard key={e.id} e={e} wide={wide} />)}</View>;
  return <After><Page pad={false} onRefresh={pull} refreshing={refreshing} glow={[HOT, LILAC]}>
    <View style={{ paddingHorizontal: 18, paddingTop: 10, gap: 10 }}><IrlLogo size={38} /><T style={{ fontSize: 18, lineHeight: 25 }}>We go to the party, photograph the best fits with permission, and you decide who wore it best.</T></View>
    <View style={{ paddingHorizontal: 12, paddingTop: 26, gap: 30 }}>
      {none && <Empty text="No events yet. The first one will show up here." />}{part('Vote now', data.live, true)}{part('Coming up', data.next)}{part('Past events', data.past)}
      <View style={{ gap: 10, paddingHorizontal: 6 }}><H size={22}>Were you photographed?</H><T dim>Use the code our scout sent you to add your name, or to take the photo down.</T><Btn kind="ghost" label="Enter your photo code" onPress={() => router.push('/claim')} /></View>
    </View></Page></After>;
}
