import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { call } from '../../lib/supabase';
import { AWARDS } from '../../lib/shared.js';
import { today, useData } from '../../lib/util';
import type { Occasion } from '../../lib/types';
import { Btn, Chip, Chips, Field, Page, T, Wait, toast } from '../../ui';

export default function Edit() {
  const { id } = useLocalSearchParams<{ id?: string }>(), { data, error, reload } = useData(async () => (id ? (await call<{ event: Occasion }>('desk_event', { id: Number(id) })).event : null), id ?? '');
  if (data === undefined) return <Wait error={error} retry={reload} />;
  return <Form e={data} />;
}
const two = (n: number) => String(n).padStart(2, '0');
function Form({ e }: { e: Occasion | null }) {
  const d = e ? new Date(e.starts) : null, [title, setTitle] = useState(e?.title ?? ''), [city, setCity] = useState(e?.city ?? 'Lagos'), [venue, setVenue] = useState(e?.venue ?? ''), [organiser, setOrganiser] = useState(e?.organiser ?? ''), [about, setAbout] = useState(e?.about ?? ''), [adults, setAdults] = useState(e?.adults ?? true);
  const [date, setDate] = useState(d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : today()), [time, setTime] = useState(d ? `${two(d.getHours())}:${two(d.getMinutes())}` : '20:00'), [awards, setAwards] = useState<string[]>(e?.awards ?? ['overall', 'creative']), locked = e?.status === 'voting' || e?.status === 'done';
  const save = async () => {
    const at = new Date(`${date.trim()}T${time.trim().padStart(5, '0')}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim()) || Number.isNaN(at.getTime())) throw new Error('Write the date like 2027-01-31 and the time like 20:00.');
    const id = await call<number>('save_event', { id: e?.id ?? null, title, city, venue, organiser, about, adults, starts: at.toISOString(), awards });
    toast(e ? 'Saved.' : 'Saved as a draft. Only the team can see it.');
    if (e) router.back(); else router.replace(`/desk/${id}`);
  };
  return <Page title={e ? 'Event details' : 'New event'}>
    <Field label="Event name" value={title} onChangeText={setTitle} maxLength={60} placeholder="Lagos After Dark" />
    <View style={{ flexDirection: 'row', gap: 10 }}><View style={{ flex: 1.3 }}><Field label="Date" value={date} onChangeText={setDate} placeholder="2027-01-31" maxLength={10} /></View><View style={{ flex: 1 }}><Field label="Start time" value={time} onChangeText={setTime} placeholder="20:00" maxLength={5} /></View></View>
    <Field label="City" value={city} onChangeText={setCity} maxLength={40} /><Field label="Venue" value={venue} onChangeText={setVenue} maxLength={60} /><Field label="Organiser" value={organiser} onChangeText={setOrganiser} maxLength={60} /><Field label="About" value={about} onChangeText={setAbout} maxLength={600} multiline />
    <T bold>Awards</T>{locked ? <T dim>Awards are fixed once voting opens.</T> : <Chips>{Object.entries(AWARDS as Record<string, string>).filter(([k]) => k !== 'editorial').map(([k, v]) => <Chip key={k} label={v} on={awards.includes(k)} onPress={() => setAwards(l => (l.includes(k) ? l.filter(x => x !== k) : [...l, k]))} />)}</Chips>}
    <T small dim>The Fitcheck pick is extra. You choose that one yourself.</T>
    <T bold>Entry</T><Chips><Chip label="18 and over" on={adults} onPress={() => setAdults(true)} /><Chip label="All ages" on={!adults} onPress={() => setAdults(false)} /></Chips>{!adults && <T small dim>Even at an all-ages event, only people 18 or older can be photographed for Fitcheck.</T>}
    <Btn big kind="hot" label={e ? 'Save changes' : 'Save as draft'} onPress={save} />
  </Page>;
}
