import { useEffect } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { SpecialGothicExpandedOne_400Regular } from '@expo-google-fonts/special-gothic-expanded-one/400Regular';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { configured } from '../lib/supabase';
import { SessionProvider, useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { deleteAccount } from '../lib/account';
import { PushTaps, logOut } from '../lib/push';
import { Btn, H, Logo, T, Toasts } from '../ui';

SplashScreen.preventAutoHideAsync();

export default function Root() { return <SessionProvider><App /></SessionProvider>; }

function App() {
  const c = useTheme(), { session, ready, me } = useSession();
  const [fonts, failed] = useFonts({ Show: SpecialGothicExpandedOne_400Regular });
  const go = ready && (fonts || !!failed);
  useEffect(() => { if (go) SplashScreen.hideAsync(); }, [go]);
  if (!go) return null;
  if (!configured) return <View style={{ flex: 1, justifyContent: 'center', gap: 16, padding: 24, backgroundColor: c.bg }}><Logo /><H>Connect Supabase</H><T>Copy .env.example to .env, paste in your project’s URL and publishable key, then restart the app. The README walks through it.</T></View>;
  if (me?.suspended != null) return <View style={{ flex: 1, justifyContent: 'center', gap: 16, padding: 24, backgroundColor: c.bg }}><StatusBar style="auto" /><Logo /><H>Your account is paused</H><T>{me.suspended ? `The Fitcheck team paused it. Their reason: ${me.suspended}` : 'The Fitcheck team paused it.'}</T><T dim>Your fits are hidden while it’s paused.</T><View style={{ gap: 10, marginTop: 10 }}><Btn box label="Log out" onPress={logOut} /><Btn box kind="danger" label="Delete account" onPress={() => deleteAccount(me.id)} /></View><Toasts /></View>;
  const title = (t: string) => ({ title: t });
  return <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
    <StatusBar style="auto" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      {/* Logging in or out swaps the screen in the same step, so there is never a moment with nothing to show. */}
      <Stack.Protected guard={!!session} redirectTo="sign-in">
        <Stack.Screen name="(tabs)" options={title('Fitcheck')} />
        <Stack.Screen name="fit/[id]" options={title('Fit')} />
        <Stack.Screen name="battle/[id]" options={title('Battle')} />
        <Stack.Screen name="u/[name]" options={title('Profile')} />
        <Stack.Screen name="people/[list]" options={title('People')} />
        <Stack.Screen name="corner" options={title('Your corner')} />
        <Stack.Screen name="rankings" options={title('Rankings')} />
        <Stack.Screen name="inbox" options={title('Activity')} />
        <Stack.Screen name="settings" options={title('Edit profile')} />
        <Stack.Screen name="verify" options={title('Get verified')} />
        <Stack.Screen name="irl" options={title('Fitcheck IRL')} />
        <Stack.Screen name="event/[id]" options={title('Event')} />
        <Stack.Screen name="vote/[id]" options={title('Vote')} />
        <Stack.Screen name="look/[id]" options={title('Look')} />
        <Stack.Screen name="passport/[name]" options={title('Passport')} />
        <Stack.Screen name="collection/[id]" options={title('Collection')} />
        <Stack.Screen name="collect/[fit]" options={title('Add to a collection')} />
        <Stack.Screen name="desk/index" options={title('Team desk')} />
        <Stack.Screen name="desk/edit" options={title('Event details')} />
        <Stack.Screen name="desk/upload" options={title('Add photos')} />
        <Stack.Screen name="desk/[id]" options={title('Manage event')} />
      </Stack.Protected>
      <Stack.Protected guard={!session} redirectTo="(tabs)"><Stack.Screen name="sign-in" options={title('Join')} /></Stack.Protected>
      <Stack.Screen name="claim" options={title('Find your photo')} />
    </Stack>
    {!!session && <PushTaps />}<Toasts />
  </GestureHandlerRootView>;
}
