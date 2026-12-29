import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../lib/supabase';
import { removeFiles } from '../lib/photo';
import { useSession } from '../lib/session';
import { HOT, LILAC } from '../lib/theme';
import { back, confirm } from '../lib/util';
import { After, Snap } from '../irl';
import { Btn, Field, H, Page, T, toast } from '../ui';

type Found = { id: number; image: string; title: string; city: string; taken: boolean };
/** Works signed out too: nobody should need an account to have their picture removed. */
export default function Claim() {
  const q = useLocalSearchParams<{ code?: string }>(), { session } = useSession(), [code, setCode] = useState(q.code ?? ''), [found, setFound] = useState<Found | null>(null);
  const look = async () => setFound(await call<Found>('photo_by_code', { code }));
  const claim = async () => { const id = await call<number>('claim_by_code', { code }); toast('Your name is on it.'); router.replace(`/look/${id}`); };
  const down = async () => { if (await confirm('Take this photo down?', 'It leaves the gallery along with its votes, and the picture is deleted. This can’t be undone.', 'Take it down')) { await removeFiles([await call<string>('remove_by_code', { code })], 'events'); toast('It’s gone.'); back(); } };
  return <After><Page title={found ? 'Is this you?' : 'Find your photo'} glow={[HOT, LILAC]}>
    {found ? <><View style={{ aspectRatio: 0.75, borderRadius: 28, overflow: 'hidden', backgroundColor: '#222228' }}><Snap path={found.image} label="The photo with your code" /></View><H size={22}>{[found.title, found.city].filter(Boolean).join(', ')}</H>
      {found.taken ? <T dim>Someone has already put their name on this one. You can still take it down.</T> : session ? <Btn big kind="hot" label="Yes, add my name" onPress={claim} /> : <T dim>Join or log in first if you want your name on it. You don’t need an account to take it down.</T>}
      <Btn big kind="ghost" label="Take it down" onPress={down} /></>
      : <><T dim>If a Fitcheck scout photographed you, they sent you a code. Use it to see the photo, add your name, or take it down.</T><Field label="Photo code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={14} placeholder="10 letters and numbers" /><Btn big kind="hot" label="Find it" disabled={!code.trim()} onPress={look} /></>}
  </Page></After>;
}
