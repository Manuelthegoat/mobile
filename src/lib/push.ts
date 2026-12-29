import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { router } from 'expo-router';
import { call, supabase } from './supabase';

// Expo Go and the web can't get notifications from a server, and on Android even loading the package there
// complains, so it is only loaded in a real build of the app.
const N = Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient ? null : (require('expo-notifications') as typeof import('expo-notifications')); // eslint-disable-line @typescript-eslint/no-require-imports
const KEY = 'pushToken', saved = () => localStorage.getItem(KEY);
export const canPush = !!N;

N?.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });

async function register() {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('Notifications aren’t set up for this build yet.');
  const token = (await N!.getExpoPushTokenAsync({ projectId })).data;
  await call('save_device', { token, platform: Platform.OS });
  localStorage.setItem(KEY, token);
}
async function turnOn() {
  if (!N) return;
  // Android only shows its question once a channel exists.
  if (Platform.OS === 'android') await N.setNotificationChannelAsync('news', { name: 'News from Fitcheck', importance: N.AndroidImportance.DEFAULT });
  const ok = (await N.getPermissionsAsync()).granted || (await N.requestPermissionsAsync()).granted;
  if (!ok) throw new Error('Allow notifications for Fitcheck in your phone’s settings, then try again.');
  await register();
}
async function turnOff() { const token = saved(); if (token) await call('drop_device', { token }); localStorage.removeItem(KEY); }

export function usePush() {
  const [on, set] = useState(() => canPush && !!saved());
  const toggle = useCallback(async () => { await (on ? turnOff() : turnOn()); set(!on); }, [on]);
  return { on, toggle };
}
/** Logs out, and stops this phone getting messages meant for the person who just left. */
export async function logOut() {
  await turnOff().catch(() => localStorage.removeItem(KEY));
  await supabase.auth.signOut({ scope: 'local' });
}
/** While someone is logged in: keeps this phone's address current, and opens the right screen when a notification is tapped. */
export function PushTaps() {
  useEffect(() => {
    if (!N) return;
    if (saved()) register().catch(() => {});
    const open = (n: import('expo-notifications').Notification) => { const url = n.request.content.data?.url; if (typeof url === 'string' && /^\/(?!\/)/.test(url)) router.push(url as any); N.clearLastNotificationResponse(); };
    const last = N.getLastNotificationResponse();
    if (last) open(last.notification);
    const sub = N.addNotificationResponseReceivedListener(r => open(r.notification));
    return () => sub.remove();
  }, []);
  return null;
}
