import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { BADGES } from './shared.js';

const p2 = (n: number) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
export function ago(t: string) {
  const m = Math.floor((Date.now() - Date.parse(t)) / 6e4);
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : m < 43200 ? `${Math.floor(m / 1440)}d ago` : new Date(t).toLocaleDateString();
}
export function left(t: string) {
  const s = Math.max(0, Math.floor((Date.parse(t) - Date.now()) / 1000));
  return s === 0 ? 'Time’s up' : s >= 172800 ? `${Math.floor(s / 86400)} days` : `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`;
}
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export function money(n: number, cur: string) { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n); } catch { return `${cur} ${n}`; } }
export const badgeName = (code: string) => String(BADGES.find((b: any[]) => b[0] === code)?.[1] ?? code);

export const confirm = (title: string, body: string, yes: string) => new Promise<boolean>(done => {
  if (Platform.OS === 'web') return done(window.confirm(`${title}\n${body}`));
  Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel', onPress: () => done(false) }, { text: yes, style: 'destructive', onPress: () => done(true) }], { cancelable: true, onDismiss: () => done(false) });
});

/** Loads data when a screen comes into view, keeps the old data on screen while refreshing. */
export function useData<T>(load: () => Promise<T>, key = '') {
  const [state, set] = useState<{ data?: T; error?: string; key: string }>({ key });
  const [refreshing, setRefreshing] = useState(false);
  const turn = useRef(0), fn = useRef(load), at = useRef(0);
  fn.current = load;
  const reload = useCallback(async () => {
    const mine = ++turn.current;
    at.current = Date.now();
    try { const data = await fn.current(); if (mine === turn.current) set({ data, key }); } catch (e: any) { if (mine === turn.current) set(s => ({ data: s.key === key ? s.data : undefined, error: e.message, key })); }
  }, [key]);
  // Load on mount as well as on focus: after logging back in, the first screen mounts without a focus event.
  useEffect(() => { reload(); }, [reload]);
  useFocusEffect(useCallback(() => { if (Date.now() - at.current > 1000) reload(); }, [reload]));
  const pull = useCallback(async () => { setRefreshing(true); await reload(); setRefreshing(false); }, [reload]);
  const now = state.key === key ? state : { key };
  return { data: now.data, error: now.error, reload, pull, refreshing, put: (f: (d: T) => T) => set(s => (s.data ? { ...s, data: f(s.data) } : s)) };
}

/** Goes back, or to Today when the screen was opened straight from a link. */
export const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
