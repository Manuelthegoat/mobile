import { Share, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { removeFiles } from '../../lib/photo';
import { HOT } from '../../lib/theme';
import { back, confirm, plural, useData } from '../../lib/util';
import type { Look } from '../../lib/types';
import { After, Snap, award } from '../../irl';
import { Btn, H, IconBtn, Page, Panel, Swatches, T, Wait, Who, attempt, toast } from '../../ui';

type Data = Look & { title: string; city: string; published: boolean; yours: boolean; asked: boolean; commercial: boolean | null };
export default function LookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { data: l, error, reload, pull, refreshing } = useData(() => call<Data>('get_look', { id: Number(id) }), id);
  if (!l) return <After><Wait error={error} retry={reload} /></After>;
  const accept = async () => { await call('accept_look', { id: l.id }); toast('Your name is on it.'); await reload(); };
  const down = async () => { if (await confirm('Take this photo down?', 'It leaves the gallery along with its votes, and the picture is deleted. This can’t be undone.', 'Take it down')) { await removeFiles([await call<string>('withdraw_look', { id: l.id })], 'events'); toast('It’s gone.'); back(); } };
  const brands = async () => { await call('set_commercial', { id: l.id, on: !l.commercial }); await reload(); };
  const report = async () => { if (await confirm('Report this photo?', 'You won’t see it again, and the Fitcheck team will look at it.', 'Report')) { await call('flag', { kind: 'look', ref: l.id }); toast('Reported. Thank you.'); back(); } };
  const share = () => { Share.share({ message: `${l.wearer ? `${l.wearer.username} at ` : 'A look from '}${l.title} on Fitcheck IRL: ${Linking.createURL(`/look/${l.id}`)}` }).catch(() => {}); };
  return <After><Page pad={false} bleed onRefresh={pull} refreshing={refreshing} right={l.published ? <IconBtn name="share" label="Share this look" onPress={share} /> : undefined}>
    <View style={{ aspectRatio: 0.7, backgroundColor: '#222228' }}><Snap path={l.image} label={l.wearer ? `Outfit worn by ${l.wearer.username}` : 'Outfit photographed at the event'} /></View>
    <View style={{ padding: 18, gap: 20 }}>
      {l.honours.map(h => <View key={h.award}><H size={34} style={{ color: HOT }}>{award(h.award)}</H>{h.votes != null && <T dim>{plural(h.votes, 'vote')}</T>}{h.award === 'editorial' && !!l.pick && <T style={{ fontSize: 18, lineHeight: 26 }}>{l.pick}</T>}</View>)}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>{l.wearer ? <Who p={l.wearer} /> : <T bold style={{ flex: 1 }}>Name not shared</T>}<Swatches colours={l.palette} size={26} /></View>
      {!!l.note && <T style={{ fontSize: 18, lineHeight: 26 }}>{l.note}</T>}
      {l.asked ? <Panel style={{ gap: 12 }}><H size={24}>Is this you?</H><T dim>{l.credit?.username ?? 'Our scout'} says you agreed to this photo. Your name stays off it until you say so.</T><Btn big kind="hot" label="Yes, add my name" onPress={accept} /><Btn big kind="ghost" label="Take it down" onPress={down} /></Panel>
        : l.yours && <Panel style={{ gap: 12 }}><H size={24}>This is your photo</H>{!l.published && <T dim>It isn’t public yet. The team is still choosing.</T>}<T dim>{l.commercial ? 'Brands and organisers can use it in their own promotion.' : 'Only Fitcheck can show it. Brands can’t use it.'}</T><Btn big kind="ghost" label={l.commercial ? 'Stop brands using it' : 'Let brands use it too'} onPress={brands} /><Btn big kind="ghost" label="Take it down" onPress={down} /></Panel>}
      <View style={{ gap: 4 }}><T accessibilityRole="link" bold onPress={() => router.navigate(`/event/${l.event}`)} style={{ paddingVertical: 6 }}>{[l.title, l.city].filter(Boolean).join(', ')}</T>{l.credit && <T small dim accessibilityRole="link" onPress={() => router.push({ pathname: '/u/[name]', params: { name: l.credit!.username } })}>Photo by {l.credit.username}</T>}</View>
      {!l.yours && <T small dim accessibilityRole="button" style={{ textDecorationLine: 'underline', paddingVertical: 10 }} onPress={() => attempt(report)}>Report this photo</T>}
    </View></Page></After>;
}
