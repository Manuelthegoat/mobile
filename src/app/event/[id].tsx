import { useState } from 'react';
import { Share, View } from 'react-native';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { HOT, LILAC } from '../../lib/theme';
import { plural, useData } from '../../lib/util';
import type { Look, Occasion } from '../../lib/types';
import { After, Podium, Prints, Snap, award, day, hour, place } from '../../irl';
import { Btn, Chip, Chips, Clock, Field, H, IconBtn, Page, Panel, Scrim, T, Wait, badgeToasts, s, toast } from '../../ui';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), [code, setCode] = useState('');
  const { data, error, reload, pull, refreshing } = useData(() => call<{ event: Occasion; looks: Look[] }>('get_event', { id: Number(id) }), id);
  if (!data) return <After><Wait error={error} retry={reload} /></After>;
  const { event: e, looks } = data, open = e.status === 'voting' && !e.over, left = e.awards.length - e.voted, winners = looks.some(l => l.honours.length);
  const share = () => { Share.share({ message: `${e.title}${e.city ? `, ${e.city}` : ''} on Fitcheck IRL. ${open ? 'Vote for the best dressed' : 'See the fits'}: ${Linking.createURL(`/event/${e.id}`)}` }).catch(() => {}); };
  const go = async () => { await call('set_going', { event: e.id, on: !e.imGoing }); await reload(); };
  const checkIn = async () => { badgeToasts(await call<string[]>('check_in', { event: e.id, code })); toast('You’re in. It’s stamped in your passport.'); setCode(''); await reload(); };
  const facts = <View style={{ gap: 6 }}><H size={46} style={{ color: '#fff' }}>{e.title}</H><T bold style={{ color: '#fff', fontSize: 18, lineHeight: 25 }}>{day(e.starts)}, {hour(e.starts)}</T><T style={{ color: '#ffffffd9' }}>{[place(e), e.organiser && `with ${e.organiser}`, e.adults && '18 and over'].filter(Boolean).join('. ')}</T></View>;
  return <After><Page pad={false} bleed={!!e.cover} onRefresh={pull} refreshing={refreshing} glow={e.cover ? undefined : [HOT, LILAC]} right={<IconBtn name="share" label="Share this event" onPress={share} />}>
    {e.cover ? <View style={{ aspectRatio: 0.72, justifyContent: 'flex-end', padding: 18 }}><Snap path={e.cover} label="" /><Scrim h="70%" />{facts}</View> : <View style={{ paddingHorizontal: 18, paddingTop: 30 }}>{facts}</View>}
    <View style={[s.pad, { gap: 22 }]}>
      {!!e.about && <T style={{ fontSize: 18, lineHeight: 26 }}>{e.about}</T>}
      {open && <Panel style={{ gap: 14, backgroundColor: HOT }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><H size={26} style={{ color: '#0e0e11' }}>Best dressed</H><Clock to={e.ends!} style={{ color: '#0e0e11' }} /></View>
        <T style={{ color: '#0e0e11' }}>{plural(e.votes, 'vote')} in so far. Results stay sealed until voting closes, and the ballot hides names.</T>{e.canVote && <Btn big kind="white" label={left === e.awards.length ? 'Vote now' : left > 0 ? `${plural(left, 'award')} left to vote on` : 'See your votes'} onPress={() => router.push(`/vote/${e.id}`)} />}{!e.canVote && <T bold style={{ color: '#0e0e11' }}>You’re on the team that sees the count, so you can’t vote.</T>}</Panel>}
      {e.over && <Panel style={{ gap: 6 }}><H size={24}>Voting has closed</H><T dim>The team is checking the count. Results land here soon.</T></Panel>}
      {e.status === 'listed' && <Btn big kind={e.imGoing ? 'ghost' : 'hot'} icon={e.imGoing ? 'check' : undefined} label={e.imGoing ? 'You’re going' : 'I’m going'} onPress={go} />}
      {e.status === 'listed' && <T small dim>{e.going ? `${plural(e.going, 'person', 'people')} going. ` : ''}We’ll tell you when the gallery opens. Nobody else can see that you’re going.</T>}
      {e.stamped ? <T bold>You were here. It’s in your passport.</T> : e.doorOpen && e.status !== 'done' && <Panel style={{ gap: 12 }}><H size={22}>Are you here?</H><T dim>Get tonight’s code from the Fitcheck team to stamp your passport.</T><View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Field accessibilityLabel="Door code" placeholder="Door code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={10} /></View><Btn label="Check in" disabled={!code.trim()} onPress={checkIn} style={{ minHeight: 52 }} /></View></Panel>}
      {e.status === 'listed' && <View style={{ gap: 12 }}><H size={22}>Up for grabs</H><Chips>{e.awards.map(a => <Chip key={a} label={award(a)} />)}</Chips><T small dim>Our scouts always ask before taking your picture, and you can have it taken down at any time.</T></View>}
    </View>
    {winners && <View style={{ paddingHorizontal: 6, gap: 14, paddingBottom: 30 }}><H size={30} style={{ paddingHorizontal: 12 }}>Winners</H><Podium looks={looks} /></View>}
    {looks.length > 0 && <View style={{ paddingHorizontal: 6, gap: 14 }}><H size={30} style={{ paddingHorizontal: 12 }}>{plural(looks.length, 'fit')}</H><Prints looks={looks} /></View>}
  </Page></After>;
}
