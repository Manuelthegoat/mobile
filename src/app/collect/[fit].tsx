import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { plural, useData } from '../../lib/util';
import type { Collection } from '../../lib/types';
import { Btn, Field, Icon, Page, Panel, T, Wait, attempt, s, toast } from '../../ui';

export default function Collect() {
  const { me } = useSession(), { fit } = useLocalSearchParams<{ fit: string }>();
  return me ? <Pick username={me.username} fit={Number(fit)} /> : <Wait retry={() => {}} />;
}
function Pick({ username, fit }: { username: string; fit: number }) {
  const c = useTheme(), [name, setName] = useState(''), { data, error, reload } = useData(() => call<Collection[]>('collections_of', { username, fit }));
  if (!data) return <Wait error={error} retry={reload} />;
  const set = (x: { id: number; name: string }, on: boolean) => attempt(async () => { await call('set_collected', { collection: x.id, fit, on }); toast(on ? `Added to ${x.name}.` : `Removed from ${x.name}.`); await reload(); });
  const make = async () => { const id = await call<number>('save_collection', { id: null, name, open: false }); await set({ id, name: name.trim() }, true); setName(''); };
  return <Page title="Add to a collection">
    {data.length > 0 && <Panel style={{ paddingVertical: 6 }}>{data.map((x, i) => <Pressable key={x.id} accessibilityRole="checkbox" accessibilityLabel={x.name} accessibilityState={{ checked: !!x.has }} onPress={() => set(x, !x.has)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, borderTopWidth: i ? 1 : 0, borderColor: c.line }}><View style={{ flex: 1 }}><T bold>{x.name}</T><T small dim>{plural(x.count, 'fit')}</T></View><View style={[s.mid, { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: x.has ? c.ink : c.dim, backgroundColor: x.has ? c.ink : 'transparent' }]}>{x.has && <Icon name="check" color={c.bg} size={16} w={3.4} />}</View></Pressable>)}</Panel>}
    <Field label="New collection" placeholder="Lagos party outfits" value={name} onChangeText={setName} maxLength={40} hint="Private until you make it public" /><Btn big label="Create and add" disabled={!name.trim()} onPress={make} />
  </Page>;
}
