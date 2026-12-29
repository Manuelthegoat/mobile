import { useState } from 'react';
import { View } from 'react-native';
import { call } from '../lib/supabase';
import { useSession } from '../lib/session';
import { useData } from '../lib/util';
import { Btn, Chip, Chips, Field, H, Page, Panel, T, Tick, Wait, toast } from '../ui';

type Request = { status: 'new' | 'waiting' | 'approved' | 'declined'; kind: 'person' | 'brand'; link: string; code: string; why: string };
export default function Verify() {
  const { data, error, reload } = useData(() => call<Request>('verification'));
  return data ? <Form key={data.status + data.link} r={data} reload={reload} /> : <Wait error={error} retry={reload} />;
}
function Form({ r, reload }: { r: Request; reload: () => Promise<void> }) {
  const { refreshMe } = useSession(), [kind, setKind] = useState(r.kind), [link, setLink] = useState(r.link), waiting = r.status === 'waiting';
  const send = async () => { await call('request_verification', { kind, link }); toast('Sent. We’ll tell you in Activity.'); await reload(); refreshMe().catch(() => {}); };
  if (r.status === 'approved') return <Page title="Verified"><Panel style={{ alignItems: 'center', gap: 14, padding: 28 }}><Tick size={72} /><T style={{ textAlign: 'center' }}>Your tick shows next to your name. If you change your display name, the team has to check you again.</T></Panel></Page>;
  return <Page title={waiting ? 'Being checked' : 'Get verified'}>
    <T dim>{waiting ? 'Leave the code where it is until you hear from us in Activity.' : 'A tick tells people an account is really you or your brand. It’s free, and it doesn’t affect scores or battles.'}</T>
    {r.status === 'declined' && <Panel style={{ gap: 4 }}><T bold>Not verified this time</T><T>{r.why || 'We couldn’t confirm the account was yours.'} You can send it again.</T></Panel>}
    <Panel style={{ gap: 8 }}><T bold>1. Put this code in the bio of an account you already run</T><H size={34} accessibilityRole="text" selectable>{r.code}</H><T small dim>Instagram, TikTok, X or your own website all work. The page has to be public. Take the code down once you’re verified.</T></Panel>
    <Panel style={{ gap: 14 }}><T bold>2. Tell us where to look</T><Chips><Chip label="I’m a person" on={kind === 'person'} onPress={() => setKind('person')} /><Chip label="We’re a brand" on={kind === 'brand'} onPress={() => setKind('brand')} /></Chips>
      <Field label="Link to that account" placeholder="instagram.com/yourname" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={200} /></Panel>
    <View style={{ gap: 10 }}><Btn big kind="hot" label={waiting ? 'Update my request' : 'Ask for a check'} disabled={!link.trim() || (waiting && link.trim() === r.link && kind === r.kind)} onPress={send} /><T small dim style={{ textAlign: 'center' }}>We never ask for a passport, an ID card or your password.</T></View>
  </Page>;
}
