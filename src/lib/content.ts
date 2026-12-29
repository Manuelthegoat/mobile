import { THEMES, briefFor } from './shared.js';
import { call } from './supabase';
import { today } from './util';

export type Content = { brief: { title: string; hint: string }; themes: string[]; banner: { title: string; body: string; link: string; at: string } | null };
/** What the team has set on the admin site, or what is built into the app when there is nothing newer. */
export const builtIn = (): Content => ({ brief: briefFor(today()), themes: THEMES, banner: null });
export async function content(): Promise<Content> {
  const c = await call<Partial<Content> | null>('content', { day: today() }).catch(() => null), base = builtIn();
  return { brief: c?.brief ?? base.brief, themes: c?.themes ?? base.themes, banner: c?.banner ?? null };
}
