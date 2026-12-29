import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from './lib/theme';
import { plural } from './lib/util';
import type { Collection } from './lib/types';
import { Empty, Picture, T, s } from './ui';

/** Collections as tiles, each showing its last few fits. */
export function Shelf({ list, mine }: { list: Collection[]; mine: boolean }) {
  const c = useTheme();
  if (!list.length) return <Empty text={mine ? 'No collections yet. Open a fit you like and tap “Add to collection”.' : 'No public collections yet.'} />;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{list.map(x => <Pressable key={x.id} accessibilityRole="link" accessibilityLabel={`Collection: ${x.name}, ${plural(x.count, 'fit')}`} onPress={() => router.push(`/collection/${x.id}`)} style={{ width: '48%', gap: 8 }}>
    <View style={[s.pic, { aspectRatio: 1, flexDirection: 'row', gap: 3, backgroundColor: c.soft }]}>{x.covers.length > 0 && <><View style={{ flex: 1.6 }}><Picture fit={x.covers[0]} /></View>{x.covers.length > 1 && <View style={{ flex: 1, gap: 3 }}>{x.covers.slice(1, 3).map(f => <View key={f.id} style={{ flex: 1, overflow: 'hidden' }}><Picture fit={f} /></View>)}</View>}</>}</View>
    <View style={{ paddingHorizontal: 4 }}><T bold numberOfLines={1}>{x.name}</T><T small dim>{plural(x.count, 'fit')}{x.mine && !x.open ? ', only you' : ''}</T></View></Pressable>)}</View>;
}
