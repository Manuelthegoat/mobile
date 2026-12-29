import { useState } from 'react';
import { Share, View } from 'react-native';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { vivid } from '../../lib/theme';
import { back, confirm, plural, useData } from '../../lib/util';
import type { Collection, Fit } from '../../lib/types';
import { Btn, Empty, Field, Grid, IconBtn, Page, T, Wait, Who, s, toast } from '../../ui';

export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), [name, setName] = useState<string | null>(null);
  const { data: x, error, reload, pull, refreshing } = useData(() => call<Collection & { fits: Fit[] }>('get_collection', { id: Number(id) }), id);
  if (!x) return <Wait error={error} retry={reload} />;
  const save = async (n: string, open: boolean) => { await call('save_collection', { id: x.id, name: n, open }); setName(null); await reload(); };
  const remove = async () => { if (await confirm('Delete this collection?', 'The fits themselves stay where they are.', 'Delete')) { await call('delete_collection', { id: x.id }); toast('Collection deleted.'); back(); } };
  const share = () => { Share.share({ message: `${x.name}, a collection on Fitcheck: ${Linking.createURL(`/collection/${x.id}`)}` }).catch(() => {}); };
  return <Page title={x.name} onRefresh={pull} refreshing={refreshing} glow={x.fits.slice(0, 2).map(f => vivid(f.palette))} right={x.open ? <IconBtn name="share" label="Share this collection" onPress={share} /> : undefined}>
    <View>{!x.mine && <Who p={x.user} />}<T dim>{plural(x.count, 'fit')}{x.mine ? (x.open ? '. Anyone can see this.' : '. Only you can see this.') : ''}</T></View>
    {x.mine && (name === null ? <View style={s.row}><Btn kind="ghost" label={x.open ? 'Make private' : 'Make public'} onPress={() => save(x.name, !x.open)} /><Btn kind="ghost" label="Rename" onPress={() => setName(x.name)} /><Btn kind="ghost" label="Delete" onPress={remove} /></View>
      : <View style={{ gap: 10 }}><Field label="Collection name" value={name} onChangeText={setName} maxLength={40} /><View style={s.row}><Btn label="Save name" disabled={!name.trim()} onPress={() => save(name, x.open)} /><Btn kind="ghost" label="Cancel" onPress={() => setName(null)} /></View></View>)}
    {x.fits.length ? <Grid fits={x.fits} /> : <Empty text="Nothing in here yet." />}
  </Page>;
}
