import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { call, friendly, supabase } from '../lib/supabase';
import { TAGS } from '../lib/shared.js';
import { useTheme } from '../lib/theme';
import { Btn, Chip, Chips, Field, Glow, H, Logo, T, s, toast } from '../ui';

type Mode = 'join' | 'login' | 'forgot' | 'confirm' | 'reset';
const TITLE: Record<Mode, string> = { join: 'Wear it. Post it. Battle it.', login: 'Welcome back', forgot: 'Reset your password', confirm: 'Check your email', reset: 'Set a new password' };
const ok = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(friendly(error.message)); };

// Public-domain (CC0) photos from StockSnap. See the README for where each one came from.
const LOOKS = [require('../../assets/looks/look-1.jpg'), require('../../assets/looks/look-2.jpg'), require('../../assets/looks/look-3.jpg')];

export default function SignIn() {
  const c = useTheme(), { top, bottom } = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('join'), [email, setEmail] = useState(''), [pass, setPass] = useState(''), [username, setUsername] = useState(''), [name, setName] = useState(''), [style, setStyle] = useState<string[]>([]), [code, setCode] = useState('');
  const mail = email.trim().toLowerCase(), go = (m: Mode) => () => { setMode(m); setCode(''); };
  const needMail = () => { if (!/^\S+@\S+\.\S+$/.test(mail)) throw new Error('Enter your email address.'); };
  const needPass = () => { if (pass.length < 8) throw new Error('Use a password of at least 8 characters.'); };

  const resend = async (m: Mode) => {
    ok(m === 'reset' ? await supabase.auth.resetPasswordForEmail(mail) : await supabase.auth.resend({ type: 'signup', email: mail }));
    setCode(''); toast('New code sent. Check your email.');
  };

  const act: Record<Mode, () => Promise<void>> = {
    async join() {
      const u = username.trim().replace(/^@/, '').toLowerCase();
      if (!/^[a-z0-9_.]{3,20}$/.test(u)) throw new Error('Usernames are 3 to 20 letters, numbers, dots or underscores.');
      needMail(); needPass();
      if (!(await call<boolean>('username_free', { username: u }))) throw new Error('That username is taken.');
      const r = await supabase.auth.signUp({ email: mail, password: pass, options: { data: { username: u, name: name.trim(), style } } });
      ok(r);
      if (r.data.session) toast('You’re in. Judge a battle or post your first fit.'); else setMode('confirm');
    },
    async login() {
      needMail();
      const r = await supabase.auth.signInWithPassword({ email: mail, password: pass });
      if (r.error?.code === 'email_not_confirmed') { setCode(''); setMode('confirm'); await resend('confirm'); return; }
      ok(r);
    },
    async forgot() { needMail(); ok(await supabase.auth.resetPasswordForEmail(mail)); setPass(''); setMode('reset'); },
    async confirm() { ok(await supabase.auth.verifyOtp({ email: mail, token: code.trim(), type: 'signup' })); },
    async reset() {
      needPass();
      ok(await supabase.auth.verifyOtp({ email: mail, token: code.trim(), type: 'recovery' }));
      ok(await supabase.auth.updateUser({ password: pass }));
      toast('Password changed.');
    },
  };
  const LABEL: Record<Mode, string> = { join: 'Join Fitcheck', login: 'Log in', forgot: 'Email me a code', confirm: 'Confirm', reset: 'Save and log in' };
  const waiting = mode === 'confirm' || mode === 'reset';
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: top + 10, paddingBottom: bottom + 24 }}>
        <Glow colours={['#c2452c', '#4f7fae', '#e0a526']} h={620} />
        <View style={{ alignItems: 'center', gap: 6 }}><Logo />
          {/* Three outfits, fanned out like a hand of cards. */}
          <View accessible accessibilityLabel="Three outfits" style={{ width: 330, height: mode === 'join' ? 250 : 200 }}>{[0, 2, 1].map(i => <View key={i} style={[s.pic, { position: 'absolute', width: mode === 'join' ? 158 : 122, borderRadius: 28, left: '50%', marginLeft: (mode === 'join' ? -79 : -61) + (i - 1) * (mode === 'join' ? 86 : 72), top: i === 1 ? 16 : 32, transform: [{ rotate: `${(i - 1) * 9}deg` }], borderWidth: 4, borderColor: c.card }]}><Image source={LOOKS[i]} style={{ flex: 1 }} contentFit="cover" /></View>)}</View></View>
        <View style={{ paddingHorizontal: 20, gap: 16, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
          <H size={34}>{TITLE[mode]}</H>
          {mode === 'join' && <><T>A style score that rewards creativity, not follower counts.</T>
            <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username-new" maxLength={21} />
            <Field label="Display name" placeholder="Optional" value={name} onChangeText={setName} maxLength={40} /></>}
          {waiting && <T>We sent a code to {mail}. Enter it here{mode === 'reset' ? ' with your new password' : ''}.</T>}
          {waiting ? <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={10} />
            : <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />}
          {mode !== 'forgot' && mode !== 'confirm' && <Field label={mode === 'reset' ? 'New password' : 'Password'} hint={mode === 'login' ? undefined : 'At least 8 characters'} value={pass} onChangeText={setPass} secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
          {mode === 'join' && <><T bold>Your styles, up to three</T><Chips>{TAGS.map(t => <Chip key={t} label={t} on={style.includes(t)} onPress={() => setStyle(l => (l.includes(t) ? l.filter(x => x !== t) : l.length < 3 ? [...l, t] : l))} />)}</Chips></>}
          <Btn big kind="hot" label={LABEL[mode]} onPress={act[mode]} />
          {waiting && <Btn big kind="ghost" label="Send a new code" onPress={() => resend(mode)} />}
          {mode === 'login' && <Btn big kind="ghost" label="Forgot your password?" onPress={go('forgot')} />}
          <Btn big kind="ghost" label={mode === 'join' ? 'I already have an account' : mode === 'login' ? 'New here? Join' : 'Back to log in'} onPress={go(mode === 'join' ? 'login' : mode === 'login' ? 'join' : 'login')} />
          {(mode === 'join' || mode === 'login') && <T small dim accessibilityRole="link" style={{ textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 10 }} onPress={() => router.push('/claim')}>Photographed at an event? Find or remove your photo</T>}
        </View></ScrollView></KeyboardAvoidingView></View>;
}
