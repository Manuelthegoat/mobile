import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../lib/supabase';
import { content } from '../lib/content';
import { POINTS } from '../lib/shared.js';
import { useTheme, vivid } from '../lib/theme';
import { useData } from '../lib/util';
import type { Battle, Fit, Person } from '../lib/types';
import { Btn, Chip, Chips, Empty, Field, Page, Picture, T, Wait, badgeToasts, s, toast } from '../ui';

export default function Corner() {
  const theme_ = useTheme();
  const q = useLocalSearchParams<{ battle?: string; vs?: string; fit?: string }>(), [vs, setVs] = useState(q.vs ?? ''), [theme, setTheme] = useState('Anything goes'), [chosen, setChosen] = useState<number | null>(q.fit ? Number(q.fit) : null);
  const { data, error, reload } = useData(() => Promise.all([call<{ fits: Fit[]; friends: Person[] }>('corner'), q.battle ? call<Battle>('get_battle', { id: Number(q.battle) }) : null, content()]));
  if (!data) return <Wait error={error} retry={reload} />;
  const [c, b, { themes }] = data;
  if (!c.fits.length) return <Page title="You need a fit first"><Empty text="Every fit you own is already fighting, or you haven’t posted one yet." action="Post a fit" to="/post" /></Page>;
  const fit = c.fits.find(f => f.id === chosen)?.id ?? c.fits[0].id;
  const picked = c.fits.find(f => f.id === fit)!;
  const send = async () => {
    if (b) { badgeToasts(await call<string[]>('accept_battle', { battle: b.id, fit })); toast('It’s on. 24 hours on the clock.'); return router.replace(`/battle/${b.id}`); }
    const id = await call<number>('start_battle', { fit, opponent: vs, theme });
    toast(vs.trim() ? 'Challenge sent.' : 'Your battle is open to anyone.'); router.replace(`/battle/${id}`);
  };
  return <Page title={b ? `Answer ${b.red.user.username}` : 'Start a battle'} glow={b ? [vivid(b.red.palette), vivid(picked.palette)] : [vivid(picked.palette)]}>
    {b ? <><T>The theme is <T bold>{b.theme.toLowerCase()}</T>. Voting opens as soon as you accept and runs for 24 hours.</T><View style={[s.pic, { width: 160 }]}><Picture fit={b.red} /></View></> : <>
      <Field label="Opponent" hint="Leave it empty and anyone can take you on" value={vs} onChangeText={setVs} placeholder="Username" autoCapitalize="none" autoCorrect={false} />
      {c.friends.length > 0 && <Chips>{c.friends.slice(0, 12).map(f => <Chip key={f.id} label={f.username} on={vs === f.username} onPress={() => setVs(vs === f.username ? '' : f.username)} />)}</Chips>}
      <T bold>Theme</T><Chips>{themes.map(t => <Chip key={t} label={t} on={t === theme} onPress={() => setTheme(t)} />)}</Chips></>}
    <T bold>Pick your fit</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{c.fits.map(f => <Pressable key={f.id} accessibilityRole="radio" accessibilityLabel={f.caption || 'Fit'} accessibilityState={{ checked: f.id === fit }} onPress={() => setChosen(f.id)} style={[s.pic, { width: '31%', borderRadius: 22, borderWidth: f.id === fit ? 4 : 0, borderColor: theme_.ink, opacity: f.id === fit ? 1 : 0.72 }]}><Picture fit={f} /></Pressable>)}</View>
    <Btn kind="hot" big label={b ? 'Accept and start the clock' : vs.trim() ? 'Send the challenge' : 'Open it to anyone'} onPress={send} />
    {!b && <T small dim>Challenges last 48 hours. The winner gets {POINTS.win} points, a draw is worth {POINTS.draw}, and showing up is worth {POINTS.loss}.</T>}
  </Page>;
}
