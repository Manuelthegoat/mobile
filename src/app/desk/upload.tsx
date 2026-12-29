import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { prepare, removeFiles, upload, type Photo } from '../../lib/photo';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { back, plural } from '../../lib/util';
import { Btn, Empty, Field, Icon, Page, Panel, T, s, toast } from '../../ui';

type Row = { key: number; photo: Photo; yes: boolean; adult: boolean; commercial: boolean; who: string; note: string };
const MAX = 50;
let key = 0;
function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useTheme();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}><View style={[s.mid, { width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: on ? c.ink : c.dim, backgroundColor: on ? c.ink : 'transparent' }]}>{on && <Icon name="check" color={c.bg} size={15} w={3.5} />}</View><T style={{ flex: 1 }}>{label}</T></Pressable>;
}
export default function Upload() {
  const { event, title } = useLocalSearchParams<{ event: string; title?: string }>(), { me } = useSession(), [rows, setRows] = useState<Row[]>([]), [busy, setBusy] = useState('');
  const edit = (k: number, x: Partial<Row>) => setRows(l => l.map(r => (r.key === k ? { ...r, ...x } : r)));
  const take = async (r: ImagePicker.ImagePickerResult) => {
    if (r.canceled) return;
    const list = r.assets.slice(0, MAX - rows.length);
    try { for (const [i, a] of list.entries()) { setBusy(`Preparing ${i + 1} of ${list.length}`); const photo = await prepare(a.uri, a.width, a.height); setRows(l => [...l, { key: ++key, photo, yes: false, adult: false, commercial: false, who: '', note: '' }]); } } finally { setBusy(''); }
  };
  const library = async () => take(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX - rows.length, quality: 1 }));
  const camera = async () => { if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('Allow camera access in your phone’s settings, or choose from your photos.'); await take(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })); };
  const ready = rows.length > 0 && rows.every(r => r.yes && r.adult);
  const send = async () => {
    if (!me) throw new Error('Still connecting. Try again in a moment.');
    const sent: string[] = [], looks: object[] = new Array(rows.length);
    try {
      // Four at a time: quick on good signal, and not too much for a venue's Wi-Fi.
      let at = 0, n = 0, stop = false;
      await Promise.all(Array.from({ length: 4 }, async () => { while (at < rows.length && !stop) { const i = at++, r = rows[i]; try { const image = await upload(me.id, r.photo, 'events'); sent.push(image); looks[i] = { image, palette: r.photo.palette, yes: r.yes, adult: r.adult, commercial: r.commercial, who: r.who, note: r.note }; setBusy(`Sent ${++n} of ${rows.length}`); } catch (e) { stop = true; throw e; } } }));
      await call('submit_looks', { event: Number(event), looks });
      toast(`${plural(rows.length, 'photo')} sent to the editors.`); back();
    } catch (e) { await removeFiles(sent, 'events'); throw e; } finally { setBusy(''); }
  };
  return <Page title="Add photos">
    {!!title && <T dim>For {title}. Up to {MAX} at a time.</T>}
    <Panel style={{ gap: 6 }}><T bold>Ask first, every time</T><T>Tell them the photo goes on Fitcheck, that people will vote on the outfit, and that they can have it taken down whenever they like. If they hesitate, that’s a no.</T></Panel>
    {rows.map((r, i) => <Panel key={r.key} style={{ gap: 6 }}><View style={{ flexDirection: 'row', gap: 14 }}><Image source={r.photo.uri} style={{ width: 104, height: 140, borderRadius: 16 }} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} /><View style={{ flex: 1 }}><Check label="They said yes to Fitcheck" on={r.yes} onPress={() => edit(r.key, { yes: !r.yes })} /><Check label="They’re 18 or older" on={r.adult} onPress={() => edit(r.key, { adult: !r.adult })} /><Check label="Brands can use it too (optional)" on={r.commercial} onPress={() => edit(r.key, { commercial: !r.commercial })} /></View></View>
      <Field accessibilityLabel={`Username for photo ${i + 1}`} placeholder="Their Fitcheck username, if they have one" value={r.who} onChangeText={who => edit(r.key, { who })} autoCapitalize="none" autoCorrect={false} maxLength={21} /><Field accessibilityLabel={`Note for photo ${i + 1}`} placeholder="About the outfit (optional)" value={r.note} onChangeText={note => edit(r.key, { note })} maxLength={140} />
      <T small dim accessibilityRole="button" style={{ textDecorationLine: 'underline', paddingVertical: 8 }} onPress={() => setRows(l => l.filter(x => x.key !== r.key))}>Remove photo {i + 1}</T></Panel>)}
    {!rows.length && <Empty text="Choose tonight’s photos, or take one now." />}
    {rows.length < MAX && <View style={s.row}><Btn kind={rows.length ? 'ghost' : 'solid'} label={rows.length ? 'Add more' : 'Choose photos'} onPress={library} /><Btn kind="ghost" icon="camera" label="Use the camera" onPress={camera} /></View>}
    {!!busy && <T bold accessibilityLiveRegion="polite">{busy}</T>}
    {rows.length > 0 && <><Btn big kind="hot" label={`Send ${plural(rows.length, 'photo')}`} disabled={!ready} onPress={send} />{!ready && <T small dim>Tick the first two boxes on every photo, or remove the ones without permission.</T>}</>}
  </Page>;
}
