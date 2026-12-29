import 'expo-sqlite/localStorage/install';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = !!url && !!key;

export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Only refresh the login while the app is on screen.
if (Platform.OS !== 'web' && configured) AppState.addEventListener('change', s => (s === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh()));

/** Calls a database function: call('vote', { battle: 3, side: 'red' }) */
export async function call<T = any>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, Object.fromEntries(Object.entries(args).map(([k, v]) => ['p_' + k, v])));
  if (error) throw new Error(friendly(error.message));
  return data as T;
}
export const friendly = (m: string) => (/could not find the function/i.test(m) ? 'The database is missing the latest update. Run the newest file in supabase/migrations.' : /fetch|network/i.test(m) ? 'No connection. Check your network and try again.' : m || 'Something went wrong. Try again.');
export type Bucket = 'fits' | 'events';
export const imageUrl = (path: string, bucket: Bucket = 'fits') => supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
