import { Share, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { useData } from '../../lib/util';
import type { Battle } from '../../lib/types';
import { vivid } from '../../lib/theme';
import { Btn, Duel, IconBtn, Page, Wait, s } from '../../ui';

export default function BattleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { data: b, error, reload, pull, refreshing } = useData(() => call<Battle>('get_battle', { id: Number(id) }), id);
  if (!b) return <Wait error={error} retry={reload} />;
  const title = b.status === 'done' ? (b.winner === 'draw' ? 'Too close to call' : `${b[b.winner!]!.user.username} takes it`) : b.status === 'live' ? 'Who wore it better?' : 'Waiting for a rival';
  const share = () => { Share.share({ message: `${b.red.user.username} vs ${b.blue?.user.username ?? 'anyone'} on Fitcheck. Who wore it better? ${Linking.createURL(`/battle/${b.id}`)}` }).catch(() => {}); };
  const close = async () => { await call('close_battle', { battle: b.id }); await reload(); }, waiting = b.status === 'open' || b.status === 'pending';
  return <Page pad={false} onRefresh={pull} refreshing={refreshing} glow={[b.red, b.blue].flatMap(f => (f ? [vivid(f.palette)] : []))}
    right={<IconBtn name="share" label="Share this battle" onPress={share} />}><Duel battle={b} title={title} /><View style={s.pad}>
    {b.forMe && b.blue === null && <Btn kind="hot" big label="Pick a fit and accept" onPress={() => router.push({ pathname: '/corner', params: { battle: b.id } })} />}
    {waiting && (b.mine || (b.forMe && b.target)) && <Btn kind="ghost" big label={b.mine ? 'Call it off' : 'Decline'} onPress={close} />}
  </View></Page>;
}
