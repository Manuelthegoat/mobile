import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { prepare, removeFiles, upload, type Photo } from '../../lib/photo';
import { useSession } from '../../lib/session';
import { SOURCES, TAGS } from '../../lib/shared.js';
import { INK, LILAC, useTheme, vivid } from '../../lib/theme';
import { builtIn, content } from '../../lib/content';
import { today, useData } from '../../lib/util';
import type { Piece } from '../../lib/types';
import { Btn, Chip, Chips, Field, H, Icon, Page, Swatches, T, Top, badgeToasts, s, toast } from '../../ui';

type Row = { name: string; brand: string; price: string; source: Piece['source']; url: string };
const MONEY = ['USD', 'EUR', 'GBP', 'NGN', 'GHS', 'KES', 'ZAR', 'INR', 'JPY', 'BRL', 'CAD', 'AUD'];
const row = (): Row => ({ name: '', brand: '', price: '', source: 'new', url: '' });
const price = (t: string) => t.replace(/[^\d.,]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');

export default function Post() {
  const c = useTheme(), q = useLocalSearchParams<{ brief?: string }>(), { me, refreshMe } = useSession(), { brief } = useData(content).data ?? builtIn();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [caption, setCaption] = useState(''), [tags, setTags] = useState<string[]>([]), [own, setOwn] = useState(''), [pieces, setPieces] = useState<Row[]>([row()]), [onBrief, setOnBrief] = useState(false), [cur, setCur] = useState(() => { try { return localStorage.getItem('currency') || 'USD'; } catch { return 'USD'; } });
  useEffect(() => { if (q.brief) { setOnBrief(true); router.setParams({ brief: undefined }); } }, [q.brief]);

  const take = async (r: ImagePicker.ImagePickerResult) => { if (!r.canceled) for (const a of r.assets.slice(0, 4 - photos.length)) { const p = await prepare(a.uri, a.width, a.height); setPhotos(l => [...l, p].slice(0, 4)); } };
  const library = async () => take(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 4 - photos.length, quality: 1 }));
  const camera = async () => { if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('Allow camera access in your phone’s settings, or choose from your photos.'); await take(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })); };
  const colours: string[] = photos[0]?.palette ?? [];
  const edit = (i: number, k: keyof Row, v: string) => setPieces(l => l.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  const send = async () => {
    const all = [...tags, ...own.split(',').map(t => t.trim()).filter(Boolean)];
    if (!me) throw new Error('Still connecting. Try again in a moment.');
    if (all.length > 5) throw new Error('Pick five tags at most.');
    if (!photos.length) throw new Error('Add a photo first.');
    const images: string[] = [];
    try {
      for (const p of photos) images.push(await upload(me.id, p));
      const r = await call<{ id: number; earned: number; badges: string[] }>('post_fit', { caption, images, sketch: null, palette: photos[0].palette, tags: all, pieces: pieces.map(p => ({ ...p, price: price(p.price), url: p.url.trim() && !/^https?:/i.test(p.url.trim()) ? 'https://' + p.url.trim() : p.url.trim() })), brief: onBrief, currency: cur, day: today() });
      try { localStorage.setItem('currency', cur); } catch { /* only a convenience */ }
      toast(r.earned ? `Posted. You earned ${r.earned} points.` : 'Posted. Points are for the first fit of the day.'); badgeToasts(r.badges); refreshMe().catch(() => {});
      setPhotos([]); setCaption(''); setTags([]); setOwn(''); setPieces([row()]); setOnBrief(false);
      router.push(`/fit/${r.id}`);
    } catch (e) { await removeFiles(images); throw e; }
  };
  return <Page pad={false} glow={[vivid(colours), colours[1] ?? LILAC]}><Top title="Today’s fit" /><View style={s.pad}>
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{photos.map((p, i) => <View key={p.uri} style={{ width: i ? '48%' : '100%' }}><Image source={p.uri} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: i ? 24 : 32 }} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} /><View style={{ position: 'absolute', left: 14, bottom: 14 }}><Swatches colours={p.palette} size={i ? 20 : 30} /></View><Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => setPhotos(l => l.filter(x => x !== p))} style={st.x}><Icon name="x" color="#fff" /></Pressable></View>)}</View>
      {photos.length < 4 && <View style={[st.drop, { backgroundColor: c.card }, !photos.length && { aspectRatio: 0.95 }]}>{!photos.length && <><View style={[s.mid, { width: 84, height: 84, borderRadius: 42, backgroundColor: LILAC }]}><Icon name="camera" color={INK} size={36} /></View><H size={24} style={{ textAlign: 'center' }}>What are you wearing?</H></>}<Btn label={photos.length ? 'Add another' : 'Choose photos'} onPress={library} style={{ alignSelf: 'center' }} /><Btn kind="ghost" label="Use the camera" onPress={camera} style={{ alignSelf: 'center' }} /><T small dim style={{ textAlign: 'center' }}>Up to 4. We pull the colours out for you and strip location data.</T></View>}</View>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: onBrief }} onPress={() => setOnBrief(!onBrief)} style={{ flexDirection: 'row', gap: 14, padding: 18, borderRadius: 28, alignItems: 'center', backgroundColor: LILAC }}><View style={[s.mid, { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: INK, backgroundColor: onBrief ? INK : 'transparent' }]}>{onBrief && <Icon name="check" color="#fff" size={16} w={3.5} />}</View><View style={{ flex: 1 }}><T bold style={{ color: INK }}>This answers today’s brief: {brief.title.toLowerCase()}</T><T small style={{ color: INK }}>{brief.hint}</T></View></Pressable>
    <Field label="Caption" placeholder="What’s the story?" value={caption} onChangeText={setCaption} maxLength={280} multiline />
    <T bold>Style tags, up to five</T><Chips>{TAGS.map(t => <Chip key={t} label={t} on={tags.includes(t)} onPress={() => setTags(l => (l.includes(t) ? l.filter(x => x !== t) : l.length < 5 ? [...l, t] : l))} />)}</Chips><Field accessibilityLabel="Your own tags" placeholder="Add your own, separated by commas" value={own} onChangeText={setOwn} maxLength={80} autoCapitalize="none" />
    <View><T bold>What’s in it</T><T small dim>All optional. Thrifted, handmade and handed-down pieces raise your creativity score.</T></View>
    {pieces.map((p, i) => <View key={i} style={{ gap: 8, paddingBottom: 14, borderBottomWidth: 1, borderColor: c.line }}><Field placeholder="Piece, e.g. cargo trousers" value={p.name} onChangeText={v => edit(i, 'name', v)} maxLength={60} /><View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1.4 }}><Field placeholder="Brand" value={p.brand} onChangeText={v => edit(i, 'brand', v)} maxLength={40} /></View><View style={{ flex: 1 }}><Field placeholder={`Price (${cur})`} value={p.price} onChangeText={v => edit(i, 'price', v)} keyboardType="decimal-pad" maxLength={12} /></View></View>
      <Chips>{Object.entries(SOURCES as Record<string, string>).map(([k, v]) => <Chip key={k} label={v} on={p.source === k} onPress={() => edit(i, 'source', k)} />)}</Chips><Field placeholder="Shop link (optional)" value={p.url} onChangeText={v => edit(i, 'url', v)} keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={490} />{pieces.length > 1 && <T small dim accessibilityRole="button" style={{ textDecorationLine: 'underline', paddingVertical: 8 }} onPress={() => setPieces(l => l.filter((_, j) => j !== i))}>Remove this piece</T>}</View>)}
    {pieces.length < 12 && <Btn kind="ghost" icon="plus" label="Add a piece" onPress={() => setPieces(l => [...l, row()])} />}
    <View style={{ gap: 6 }}><T bold>Prices in</T><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{MONEY.map(m => <Chip key={m} label={m} on={cur === m} onPress={() => setCur(m)} />)}</ScrollView></View>
    <Btn big kind="hot" label="Post it" onPress={send} />
  </View></Page>;
}
const st = StyleSheet.create({ drop: { padding: 26, gap: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 34, borderCurve: 'continuous' }, x: { position: 'absolute', top: 10, right: 10, width: 44, height: 44, backgroundColor: '#0e0e11b8', borderRadius: 22, alignItems: 'center', justifyContent: 'center' } });
