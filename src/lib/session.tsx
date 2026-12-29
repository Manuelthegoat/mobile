import { createContext, use, useCallback, useEffect, useState, type PropsWithChildren } from 'react';
import type { Session } from '@supabase/supabase-js';
import { call, configured, supabase } from './supabase';
import type { Me } from './types';

type Value = { session: Session | null; me: Me | null; ready: boolean; refreshMe: () => Promise<void> };
const Ctx = createContext<Value>({ session: null, me: null, ready: false, refreshMe: async () => {} });
export const useSession = () => use(Ctx);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null), [me, setMe] = useState<Me | null>(null), [ready, setReady] = useState(!configured);
  const uid = session?.user.id;
  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); }, () => setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const refreshMe = useCallback(async () => {
    const m = await call<Me | null>('whoami');
    if (m) setMe(m); else await supabase.auth.signOut({ scope: 'local' }); // the account was deleted elsewhere
  }, []);
  useEffect(() => {
    setMe(null);
    if (!uid) return;
    refreshMe().catch(() => {});
    const t = setInterval(() => refreshMe().catch(() => {}), 60000);
    return () => clearInterval(t);
  }, [uid, refreshMe]);
  return <Ctx value={{ session, me, ready, refreshMe }}>{children}</Ctx>;
}
