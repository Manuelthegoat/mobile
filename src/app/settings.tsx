import { useState } from 'react';
import { View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { deleteAccount } from '../lib/account';
import { canPush, logOut, usePush } from '../lib/push';
import { call } from '../lib/supabase';
import { prepare, removeFiles, upload, type Photo } from '../lib/photo';
import { useSession } from '../lib/session';
import { TAGS } from '../lib/shared.js';
import type { Me } from '../lib/types';
import { back } from '../lib/util';
import { Btn, Chip, Chips, Face, Field, Page, T, Wait, s, toast } from '../ui';

export default function Settings() { const { me, refreshMe } = useSession(); return me ? <Form me={me} /> : <Wait retry={() => refreshMe().catch(() => {})} />; }
function Form({ me }: { me: Me }) {
  const { refreshMe } = useSession(), push = usePush(), [name, setName] = useState(me.name), [bio, setBio] = useState(me.bio), [style, setStyle] = useState(me.style), [photo, setPhoto] = useState<Photo | null>(null);
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    if (!r.canceled) setPhoto(await prepare(r.assets[0].uri, r.assets[0].width, r.assets[0].height, 480));
  };
  const save = async () => {
    const avatar = photo ? await upload(me.id, photo) : me.avatar;
    await call('update_profile', { name, bio, style, avatar });
    if (photo && me.avatar) await removeFiles([me.avatar]);
    await refreshMe(); toast('Saved.'); back();
  };
  return <Page title="Edit profile">
    <View style={s.row}><Face p={me} size={88} uri={photo?.uri} /><Btn kind="ghost" icon="camera" label="Change picture" onPress={pick} style={{ alignSelf: 'center' }} /></View>
    <Field label="Display name" value={name} onChangeText={setName} maxLength={40} hint={me.verified ? 'Changing this removes your tick until the team checks you again.' : undefined} /><Field label="Bio" value={bio} onChangeText={setBio} maxLength={160} multiline />
    <T bold>Your styles, up to three</T><Chips>{TAGS.map(t => <Chip key={t} label={t} on={style.includes(t)} onPress={() => setStyle(l => (l.includes(t) ? l.filter(x => x !== t) : l.length < 3 ? [...l, t] : l))} />)}</Chips>
    <Btn box kind="hot" label="Save changes" onPress={save} />
    <View style={{ gap: 10, marginTop: 14 }}>
      <Btn box kind="ghost" label={me.verified ? 'You’re verified' : 'Get verified'} onPress={() => router.push('/verify')} />
      {canPush && <Btn box kind="ghost" label={push.on ? 'Turn off notifications' : 'Turn on notifications'} onPress={push.toggle} />}
      <Btn box kind="ghost" label="Blocked people" onPress={() => router.push('/people/blocked')} />
      <Btn box kind="ghost" label="Log out" onPress={logOut} />
      <Btn box kind="danger" label="Delete account" onPress={() => deleteAccount(me.id)} />
    </View>
  </Page>;
}
