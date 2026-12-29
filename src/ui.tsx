import { createContext, memo, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeInUp, FadeOutUp, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fitArt } from './lib/fitart.js';
import { REASONS } from './lib/shared.js';
import { call, imageUrl } from './lib/supabase';
import { useSession } from './lib/session';
import { HOT, INK, LILAC, MINT, SHOW, SUN, useTheme } from './lib/theme';
import { ago, back, badgeName, left, plural } from './lib/util';
import type { Battle, Fit, Person, Side, Sketch } from './lib/types';

/* ---------- toasts: drop out of the top of the screen, like the Dynamic Island ---------- */
type Toast = { id: number; text: string; bad?: boolean };
let push: (t: Toast) => void = () => {}, tid = 0;
export const toast = (text: string, bad?: boolean) => push({ id: ++tid, text, bad });
export const badgeToasts = (codes?: string[]) => codes?.forEach(c => toast(`Badge unlocked: ${badgeName(c)}`));
/** Runs something the person asked for, and tells them if it did not work. */
export const attempt = async (fn: () => Promise<unknown>) => { try { await fn(); return true; } catch (e: any) { toast(e.message, true); return false; } };
export function Toasts() {
  const [list, set] = useState<Toast[]>([]), { top } = useSafeAreaInsets();
  useEffect(() => { push = t => { set(l => [...l.slice(-2), t]); setTimeout(() => set(l => l.filter(x => x.id !== t.id)), 4000); }; }, []);
  return <View pointerEvents="none" style={[s.toasts, { top: top + 6 }]}>{list.map(t => <Animated.View key={t.id} entering={FadeInUp.springify()} exiting={FadeOutUp} accessibilityLiveRegion="polite" style={s.toast}><View style={[s.toastDot, { backgroundColor: t.bad ? HOT : MINT }]} /><Text style={s.toastText}>{t.text}</Text></Animated.View>)}</View>;
}

/* ---------- light and glass ---------- */
const LIQUID = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
/** Real Liquid Glass on iOS 26, a blur on older iPhones, and a near-solid panel on Android. */
export function Glass({ children, style, tone }: { children?: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'dark' }) {
  const c = useTheme(), dark = tone === 'dark' || c.dark;
  if (LIQUID) return <GlassView glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} style={style}>{children}</GlassView>;
  const veil = Platform.OS === 'android' ? (dark ? '#1d1d23f2' : '#fffffff2') : dark ? '#1d1d2399' : '#ffffffa6';
  return <View style={[style, { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: dark ? '#ffffff30' : '#ffffffcc' }]}>
    {Platform.OS !== 'android' && <BlurView intensity={45} tint={dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />}<View style={[StyleSheet.absoluteFill, { backgroundColor: veil }]} />{children}</View>;
}
const useSvgId = () => 'g' + useId().replace(/\W/g, '');
/** Washes the top of a screen in the colours of whatever is being worn on it. */
export function Glow({ colours, h = 560 }: { colours: string[]; h?: number }) {
  const c = useTheme(), id = useSvgId(), at = [[12, 14, 78], [92, 4, 80], [55, 52, 48]];
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: h }}><Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
    <Defs>{colours.slice(0, 3).map((x, i) => <RadialGradient key={i} id={id + i} gradientUnits="userSpaceOnUse" cx={at[i][0]} cy={at[i][1]} fx={at[i][0]} fy={at[i][1]} r={Math.min(at[i][2], 100 - at[i][1])}><Stop offset="0" stopColor={x} stopOpacity={c.dark ? 0.62 : 0.55} /><Stop offset="0.5" stopColor={x} stopOpacity={c.dark ? 0.24 : 0.22} /><Stop offset="1" stopColor={x} stopOpacity={0} /></RadialGradient>)}</Defs>
    {colours.slice(0, 3).map((_, i) => <Rect key={i} width="100" height="100" fill={`url(#${id + i})`} />)}</Svg></View>;
}
/** Darkens the bottom of a picture so white text stays readable. */
export function Scrim({ h = '45%' }: { h?: number | `${number}%` }) {
  const id = useSvgId();
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: h }}><Svg width="100%" height="100%"><Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#000" stopOpacity={0} /><Stop offset="1" stopColor="#000" stopOpacity={0.78} /></LinearGradient></Defs><Rect width="100%" height="100%" fill={`url(#${id})`} /></Svg></View>;
}
export function Ring({ value, size = 58, w = 8, color = HOT, children }: { value: number; size?: number; w?: number; color?: string; children?: ReactNode }) {
  const c = useTheme(), r = (size - w) / 2, round = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return <View style={[s.mid, { width: size, height: size }]}><Svg width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}><Circle cx={size / 2} cy={size / 2} r={r} stroke={c.soft} strokeWidth={w} fill="none" />{v > 0 && <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={`${round * v} ${round}`} fill="none" />}</Svg>{children}</View>;
}

/* ---------- text and controls ---------- */
export function T({ style, dim, bold, small, ...p }: TextProps & { dim?: boolean; bold?: boolean; small?: boolean }) {
  const c = useTheme();
  return <Text {...p} style={[{ fontWeight: bold ? '700' : '400', fontSize: small ? 14 : 16.5, lineHeight: small ? 19 : 23, color: dim ? c.dim : c.ink }, style]} />;
}
export function H({ style, size = 30, ...p }: TextProps & { size?: number }) {
  const c = useTheme();
  return <Text accessibilityRole="header" {...p} style={[{ fontFamily: SHOW, fontSize: size, lineHeight: size * 1.12, letterSpacing: -size * 0.02, color: c.ink }, style]} />;
}
export function Btn({ label, onPress, kind = 'solid', big, box, icon, disabled, style }: { label: string; onPress: () => unknown; kind?: 'solid' | 'hot' | 'ghost' | 'white' | 'danger'; big?: boolean; /** Full width with squared-off corners, for lists of actions. */ box?: boolean; icon?: IconName; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useTheme(), [busy, setBusy] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const bg = kind === 'hot' ? HOT : kind === 'danger' ? '#c9281c' : kind === 'white' ? '#fff' : kind === 'ghost' ? (c.dark ? '#ffffff1f' : '#0e0e1112') : c.ink, fg = kind === 'danger' ? '#fff' : kind === 'hot' || kind === 'white' ? INK : kind === 'ghost' ? c.ink : c.bg;
  const go = async () => { if (busy) return; setBusy(true); try { await onPress(); } catch (e: any) { toast(e.message, true); } finally { if (alive.current) setBusy(false); } };
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy, disabled }} disabled={disabled || busy} onPress={go}
    style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }, (big || box) && { minHeight: 56, alignSelf: 'stretch' }, box && { borderRadius: 14, borderCurve: 'continuous' }, style]}>
    {busy ? <ActivityIndicator color={fg} /> : <>{icon && <Icon name={icon} color={fg} size={20} />}<Text style={{ fontWeight: '600', fontSize: big || box ? 17.5 : 16, color: fg }}>{label}</Text></>}
  </Pressable>;
}
export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?: () => void }) {
  const c = useTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress} hitSlop={3} style={({ pressed }) => [s.chip, { backgroundColor: on ? c.ink : c.dark ? '#ffffff1c' : '#0e0e110f', transform: [{ scale: pressed ? 0.95 : 1 }] }]}><Text style={{ fontWeight: '600', fontSize: 15, color: on ? c.bg : c.ink }}>{label}</Text></Pressable>;
}
export const Chips = ({ children }: { children: ReactNode }) => <View style={s.chips}>{children}</View>;
export function Field({ label, hint, style, onFocus, onBlur, ...p }: TextInputProps & { label?: string; hint?: string }) {
  const c = useTheme(), [on, setOn] = useState(false);
  return <View style={{ gap: 7 }}>{label && <T small style={{ fontWeight: '600', marginLeft: 4 }}>{label}</T>}
    <TextInput accessibilityLabel={label ?? p.placeholder} placeholderTextColor={c.dim} {...p} onFocus={e => { setOn(true); onFocus?.(e); }} onBlur={e => { setOn(false); onBlur?.(e); }} style={[s.input, { borderColor: on ? c.ink : 'transparent', color: c.ink, backgroundColor: c.dark ? '#ffffff17' : '#0e0e110d' }, p.multiline && { minHeight: 88, textAlignVertical: 'top' }, style]} />{hint && <T small dim style={{ marginLeft: 4 }}>{hint}</T>}</View>;
}
export function Tabs<K extends string>({ items, value, onChange }: { items: [K, string][]; value: K; onChange: (k: K) => void }) {
  const c = useTheme();
  return <View style={[s.track, { backgroundColor: c.dark ? '#ffffff17' : '#0e0e110f' }]}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, padding: 4 }}>{items.map(([k, label]) => { const on = k === value; return <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { Haptics.selectionAsync().catch(() => {}); onChange(k); }} style={[s.seg, on && { backgroundColor: c.dark ? '#ffffff2e' : '#fff' }]}><Text style={{ fontWeight: on ? '700' : '500', fontSize: 15, color: on ? c.ink : c.dim }}>{label}</Text></Pressable>; })}</ScrollView></View>;
}

/* ---------- icons ---------- */
const ICONS = {
  home: 'M9 4c.5 2 1.500 3 3 3s2.500-1 3-3l5 2.500 1.500 5-3.500 1.500V20H6v-7L2.500 11.500 4 6.500z', battle: 'M4 5h6v14H4zM14 5h6v14h-6z',
  plus: 'M12 5v14M5 12h14', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', you: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.500-6 8-6s8 2 8 6', rank: 'M6 20v-6M12 20V5M18 20v-9',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', save: 'M7 4h10a1 1 0 0 1 1 1v15l-6-4.500L6 20V5a1 1 0 0 1 1-1z', x: 'M6 6l12 12M18 6L6 18', share: 'M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7', check: 'M5 13l5 5L20 7', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  props: 'M7 21V10l5-7c2 0 2.500 1.500 2 3.500L13.500 9H19a1.500 1.500 0 0 1 1.500 2l-2 8c-.3 1.200-1 2-2.500 2zM3 10h4v11H3z', camera: 'M5 7h3l2-3h4l2 3h3a1.500 1.500 0 0 1 1.500 1.500V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V8.500A1.500 1.500 0 0 1 5 7zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', dice: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.500 8.500l.01 0M15.500 15.500l.01 0M15.500 8.500l.01 0M8.500 15.500l.01 0M12 12l.01 0',
  flash: 'M13 2L5 14h6l-1 8 8-12h-6z', stack: 'M4 9h16v11H4zM6.500 5.500h11M9 2.500h6', pass: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 17h6',
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', drag: 'M8 7l-5 5 5 5M16 7l5 5-5 5', pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
};
export type IconName = keyof typeof ICONS;
export const Icon = ({ name, color, size = 23, fill = 'none', w = 2 }: { name: IconName; color: string; size?: number; fill?: string; w?: number }) => <View pointerEvents="none"><Svg width={size} height={size} viewBox="0 0 24 24"><Path d={ICONS[name]} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill={fill} /></Svg></View>;
export function IconBtn({ name, label, onPress, badge }: { name: IconName; label: string; onPress: () => void; badge?: number }) {
  const c = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge} new` : label} onPress={onPress} hitSlop={4} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}><Glass style={s.round}><Icon name={name} color={c.ink} size={21} /></Glass>{!!badge && <View style={s.dot}><Text style={s.dotText}>{badge > 99 ? '99+' : badge}</Text></View>}</Pressable>;
}

/* ---------- screens ---------- */
/** True for the five tab screens, which have the tab bar below them and no back button. */
export const InTabs = createContext(false);
export const Logo = ({ size = 25 }: { size?: number }) => <View accessible accessibilityLabel="Fitcheck" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><H size={size} accessibilityRole="text">Fit</H><View style={{ width: 4, height: size * 0.95, borderRadius: 2, backgroundColor: HOT }} /><H size={size} accessibilityRole="text">check</H></View>;
/** The large title at the top of a tab, with the two buttons that are always within reach. */
export function Top({ title, extra }: { title?: string; extra?: ReactNode }) {
  const { me } = useSession();
  return <View style={s.top}><View style={{ flex: 1 }}>{title ? <H size={32} numberOfLines={1} adjustsFontSizeToFit>{title}</H> : <Logo />}</View>{extra}<IconBtn name="rank" label="Rankings" onPress={() => router.push('/rankings')} /><IconBtn name="bell" label="Activity" badge={me?.unseen} onPress={() => router.push('/inbox')} /></View>;
}
const Nav = ({ right }: { right?: ReactNode }) => { const { top } = useSafeAreaInsets(); return <View pointerEvents="box-none" style={[s.nav, { top: top + 4 }]}><IconBtn name="back" label="Back" onPress={back} /><View pointerEvents="box-none" style={{ flex: 1 }} />{right}</View>; };
export function Page({ children, onRefresh, refreshing = false, pad = true, title, right, glow, bleed }: { children: ReactNode; onRefresh?: () => void; refreshing?: boolean; pad?: boolean; title?: string; right?: ReactNode; glow?: string[]; bleed?: boolean }) {
  const c = useTheme(), tab = useContext(InTabs), { top, bottom } = useSafeAreaInsets();
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ flexGrow: 1, paddingTop: bleed ? 0 : top + (tab ? 6 : 58), paddingBottom: bottom + (tab ? 112 : 36) }} refreshControl={onRefresh && <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.ink} progressViewOffset={top + 40} />}>
      {glow && <Glow colours={glow} />}{title && <H size={34} style={{ paddingHorizontal: 18, paddingTop: 8 }}>{title}</H>}{pad ? <View style={s.pad}>{children}</View> : children}</ScrollView>
    {!tab && <Nav right={right} />}</KeyboardAvoidingView>;
}
export function Wait({ error, retry }: { error?: string; retry: () => void }) {
  const c = useTheme(), tab = useContext(InTabs);
  return <View style={[s.center, { backgroundColor: c.bg }]}>{error ? <><H size={22} style={{ textAlign: 'center' }}>{error}</H><Btn label="Try again" onPress={retry} /></> : <ActivityIndicator size="large" color={c.ink} />}{!tab && <Nav />}</View>;
}
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) { const c = useTheme(); return <View style={[s.panel, { backgroundColor: c.card }, style]}>{children}</View>; }
export function Empty({ text, action, to }: { text: string; action?: string; to?: any }) {
  return <Panel style={{ padding: 28, gap: 16, alignItems: 'center' }}><T style={{ textAlign: 'center' }}>{text}</T>{action && <Btn label={action} onPress={() => router.push(to)} style={{ alignSelf: 'center' }} />}</Panel>;
}

/* ---------- people and fits ---------- */
const HUES = [HOT, LILAC, SUN, MINT, '#8fc7ff', '#ff9ec4'];
export function Face({ p, size = 34, uri }: { p: Person; size?: number; uri?: string }) {
  const src = uri ?? (p.avatar ? imageUrl(p.avatar) : null), st = { width: size, height: size, borderRadius: size / 2 };
  if (src) return <Image source={src} style={st} contentFit="cover" accessibilityIgnoresInvertColors />;
  return <View style={[st, s.mid, { backgroundColor: HUES[parseInt(p.id.slice(-4), 16) % HUES.length] }]}><Text style={{ fontFamily: SHOW, fontSize: size * 0.42, color: INK }}>{(p.name || p.username)[0].toUpperCase()}</Text></View>;
}
/** The seal next to a verified name. */
const SEAL = (() => { const n = 10, at = (i: number, r: number) => { const a = ((i / n) * 2 - 0.5) * Math.PI; return `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`; }; return `M${at(0, 9.6)}${Array.from({ length: n }, (_, i) => `Q${at(i + 0.5, 13.4)} ${at(i + 1, 9.6)}`).join('')}z`; })();
export const Tick = ({ size = 17 }: { size?: number }) => <View accessible accessibilityRole="image" accessibilityLabel="Verified"><Svg width={size} height={size} viewBox="0 0 24 24"><Path d={SEAL} fill={HOT} /><Path d="M7.500 12.300l3.100 3.100 5.900-6.400" stroke={INK} strokeWidth={2.600} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg></View>;
export const Who = ({ p, hideFace, color }: { p: Person; hideFace?: boolean; color?: string }) => <Link href={{ pathname: '/u/[name]', params: { name: p.username } }} asChild><Pressable accessibilityRole="link" accessibilityLabel={p.verified ? `${p.username}, verified` : p.username} style={s.who}>{!hideFace && <Face p={p} />}<T bold numberOfLines={1} style={[{ flexShrink: 1 }, !!color && { color }]}>{p.username}</T>{p.verified && <View style={{ marginLeft: -5 }}><Tick /></View>}</Pressable></Link>;

export const Drawn = memo(function Drawn({ sketch }: { sketch: Sketch }) {
  const xml = useMemo(() => fitArt(sketch).replace(/ class="art"| role="img" aria-label="[^"]*"/g, ''), [sketch]);
  return <SvgXml xml={xml} width="100%" height="100%" />;
});
export const Picture = ({ fit, i = 0 }: { fit: Fit; i?: number }) => <View accessible accessibilityRole="image" accessibilityLabel={`Outfit by ${fit.user.username}. ${fit.caption}`} style={StyleSheet.absoluteFill}>{fit.sketch ? <Drawn sketch={fit.sketch} /> : <Image source={imageUrl(fit.images[i])} style={{ flex: 1 }} contentFit="cover" transition={150} />}</View>;
/** The outfit's colours, as a little stack of overlapping dots. */
export function Swatches({ colours, size = 16 }: { colours: string[]; size?: number }) {
  const c = useTheme();
  return <View accessible accessibilityLabel={`${colours.length} colours in this outfit`} style={{ flexDirection: 'row' }}>{colours.map((x, i) => <View key={i} style={{ width: size, height: size, borderRadius: size / 2, marginLeft: i ? -size * 0.32 : 0, backgroundColor: x, borderWidth: 1.5, borderColor: c.bg }} />)}</View>;
}

export function Taps({ fit, over }: { fit: Fit; over?: boolean }) {
  const c = useTheme(), [st, set] = useState(fit), ink = over ? '#fff' : c.ink, lit = over ? '#ff9a76' : c.on;
  useEffect(() => set(fit), [fit]);
  const tap = (k: 'propped' | 'saved') => attempt(async () => {
    const on = !st[k], next = { ...st, [k]: on, props: st.props + (k === 'propped' ? (on ? 1 : -1) : 0) };
    set(next); Haptics.selectionAsync().catch(() => {});
    try { await call(k === 'propped' ? 'set_props' : 'set_save', { fit: fit.id, on }); if (k === 'saved') toast(on ? 'Saved to your profile.' : 'Removed from saved.'); } catch (e) { set(st); throw e; }
  });
  return <View style={[s.taps, { backgroundColor: over ? '#0e0e11a8' : c.dark ? '#ffffff1c' : '#0e0e110f' }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Give props, ${st.props}`} accessibilityState={{ selected: st.propped }} onPress={() => tap('propped')} style={s.tap}><Icon name="props" size={19} color={st.propped ? lit : ink} fill={st.propped ? lit : 'none'} /><Text style={{ fontWeight: '600', fontSize: 15, color: ink, fontVariant: ['tabular-nums'] }}>{st.props}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Save for inspiration" accessibilityState={{ selected: st.saved }} onPress={() => tap('saved')} style={s.tap}><Icon name="save" size={19} color={st.saved ? lit : ink} fill={st.saved ? lit : 'none'} /></Pressable>
  </View>;
}
/** `low` drops the card a little, so the two columns sit like a lookbook instead of a table. */
export const Card = memo(function Card({ fit, low }: { fit: Fit; low?: boolean }) {
  return <View style={{ paddingHorizontal: 5, marginBottom: 16, transform: [{ translateY: low ? 34 : 0 }] }}>
    <View><Pressable accessibilityRole="link" accessibilityLabel={`Open fit by ${fit.user.username}`} onPress={() => router.push(`/fit/${fit.id}`)} style={({ pressed }) => [s.pic, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}><Picture fit={fit} />{fit.images.length > 1 && <Text style={s.count}>{fit.images.length} photos</Text>}</Pressable>
      <View style={{ position: 'absolute', right: 8, bottom: 8 }}><Taps fit={fit} over /></View></View>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 5 }}><Who p={fit.user} hideFace /><Swatches colours={fit.palette.slice(0, 4)} size={15} /></View>
    {!!fit.caption && <T small dim numberOfLines={2} style={{ paddingHorizontal: 5, marginTop: -6 }}>{fit.caption}</T>}
  </View>;
});
export function Grid({ fits }: { fits: Fit[] }) {
  const cols = [fits.filter((_, i) => i % 2 === 0), fits.filter((_, i) => i % 2 === 1)];
  return <View style={{ marginHorizontal: -5, flexDirection: 'row' }}>{cols.map((l, i) => <View key={i} style={{ flex: 1, paddingTop: i ? 34 : 0 }}>{l.map(f => <Card key={f.id} fit={f} />)}</View>)}</View>;
}

/* ---------- battles ---------- */
export function Clock({ to, style }: { to: string; style?: any }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);
  return <T bold style={[{ fontVariant: ['tabular-nums'] }, style]}>{left(to)}</T>;
}
const GAP = 6, KNOB = 58, SPRING = { damping: 17, stiffness: 150 };
/**
 * A battle is two pictures with a seam between them. While voting is open, dragging the seam gives one side
 * more room and letting go past the line casts the vote. Afterwards the seam rests on the real split.
 */
export function Duel({ battle, title, onNext, onChange }: { battle: Battle; title?: string; onNext?: () => void; onChange?: (b: Battle) => void }) {
  const c = useTheme(), { height } = useWindowDimensions(), { refreshMe } = useSession(), [b, set] = useState(battle), [W, setW] = useState(0), sending = useRef(false), past = useRef(false);
  useEffect(() => set(battle), [battle]);
  const H0 = title ? Math.max(380, Math.min(520, height * 0.55)) : 330;
  const seam = useSharedValue(0.5), goal = b.split && b.total ? Math.min(0.78, Math.max(0.22, b.split.red / b.total)) : 0.5;
  useEffect(() => { seam.set(withSpring(goal, SPRING)); }, [goal, b.vote, seam]);
  const send = async (args: object) => {
    if (sending.current) return true;
    sending.current = true;
    const ok = await attempt(async () => { const r = await call<{ battle: Battle; badges: string[] }>('vote', { battle: b.id, ...args }); set(r.battle); onChange?.(r.battle); badgeToasts(r.badges); if (r.badges.length) refreshMe().catch(() => {}); });
    sending.current = false;
    return ok;
  };
  const vote = async (side: Side) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    seam.set(withSpring(side === 'red' ? 0.78 : 0.22, SPRING));
    if (!(await send({ side }))) seam.set(withSpring(0.5, SPRING));
  };
  // The refs below are only read while a finger is moving, never while drawing.
  /* eslint-disable react-hooks/refs */
  const pan = Gesture.Pan().runOnJS(true).enabled(b.canVote && W > 0).activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onUpdate(e => {
      const v = Math.max(0.14, Math.min(0.86, 0.5 + e.translationX / W)), over = Math.abs(v - 0.5) > 0.16;
      seam.set(v);
      if (over !== past.current) { past.current = over; Haptics.selectionAsync().catch(() => {}); }
    })
    .onFinalize((e, ok) => { const v = 0.5 + e.translationX / W; past.current = false; if (sending.current || !b.canVote) return; if (ok && Math.abs(v - 0.5) > 0.16) vote(v > 0.5 ? 'red' : 'blue'); else seam.set(withSpring(0.5, SPRING)); });
  /* eslint-enable react-hooks/refs */
  const leftBox = useAnimatedStyle(() => ({ width: seam.get() * (W - GAP) })), rightBox = useAnimatedStyle(() => ({ width: (1 - seam.get()) * (W - GAP) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: seam.get() * (W - GAP) + GAP / 2 - KNOB / 2 }] }));
  const live = b.canVote, leftDim = useAnimatedStyle(() => ({ opacity: live ? Math.max(0, 0.5 - seam.get()) * 1.5 : 0 })), rightDim = useAnimatedStyle(() => ({ opacity: live ? Math.max(0, seam.get() - 0.5) * 1.5 : 0 }));
  const redPct = b.split && b.total ? Math.round((b.split.red / b.total) * 100) : 0, pct = (x: Side) => (!b.total ? 0 : x === 'red' ? redPct : 100 - redPct);
  const half = (side: Side) => {
    const f = b[side], isLeft = side === 'red', won = b.status === 'done' && b.winner === side, lost = b.status === 'done' && b.winner !== 'draw' && !won, n = pct(side), slim = !!b.split && b.total > 0 && n < 38;
    const box = [s.half, isLeft ? { left: 0 } : { right: 0 }, isLeft ? leftBox : rightBox];
    if (!f) return <Animated.View style={[box, s.mid, { backgroundColor: c.soft, padding: 14, gap: 14 }]}><H size={64} accessibilityRole="text" style={{ color: c.dim }}>?</H>{b.mine ? <T bold style={{ textAlign: 'center' }}>Waiting for {b.target?.username ?? 'a challenger'}</T> : <Btn kind="hot" label="Step in" style={{ alignSelf: 'center' }} onPress={() => router.push({ pathname: '/corner', params: { battle: b.id } })} />}</Animated.View>;
    return <Animated.View style={box}>
      <Pressable accessibilityRole="button" accessibilityLabel={b.canVote ? `Vote for ${f.user.username}` : `Open fit by ${f.user.username}`} onPress={() => (b.canVote ? vote(side) : router.push(`/fit/${f.id}`))} style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ width: Math.max(H0 * 0.75, W * 0.78), height: H0 }}><Picture fit={f} /></View><Scrim />
        {lost && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0b0b0e80' }]} />}<Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#0b0b0e' }, isLeft ? leftDim : rightDim]} />
        <View pointerEvents="box-none" style={[s.plate, !isLeft && { alignItems: 'flex-end' }]}>
          {b.split && <Text style={{ fontFamily: SHOW, fontSize: slim ? 22 : 42, lineHeight: slim ? 27 : 48, letterSpacing: -1, color: '#fff' }}>{n}%</Text>}
          <Text numberOfLines={1} accessibilityRole={b.canVote ? undefined : 'link'} onPress={b.canVote ? undefined : () => router.push({ pathname: '/u/[name]', params: { name: f.user.username } })} style={s.name}>{f.user.username}</Text>
          {title && !!f.caption && !slim && <Text style={[s.say, !isLeft && { textAlign: 'right' }]} numberOfLines={2}>{f.caption}</Text>}
        </View>
        {(won || b.vote === side) && <View pointerEvents="none" style={[s.flag, isLeft ? { left: 12 } : { right: 12 }, won && { backgroundColor: HOT }]}>{b.vote === side && <Icon name="check" size={15} w={3} color={won ? INK : '#fff'} />}{(won || !slim) && <Text style={{ fontWeight: '700', fontSize: 14, color: won ? INK : '#fff' }}>{won ? 'Winner' : 'Your vote'}</Text>}</View>}
      </Pressable></Animated.View>;
  };
  const words: Record<string, string> = { open: 'Open to anyone', pending: 'Waiting for an answer', declined: 'Called off', expired: 'Ran out of time' };
  const terms = <Pressable accessibilityRole="link" accessibilityLabel={`Battle: ${b.theme}`} onPress={() => router.push(`/battle/${b.id}`)} style={s.terms}><T bold>{b.theme}</T>{b.status === 'live' ? <View style={[s.time, { backgroundColor: c.dark ? '#ffffff1f' : '#0e0e1112' }]}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: HOT }} /><Clock to={b.ends!} style={{ fontSize: 14, lineHeight: 19 }} /></View> : <T small dim>{b.status === 'done' ? `${b.winner === 'draw' ? 'Draw' : 'Finished'} ${ago(b.ends!)}` : words[b.status]}</T>}</Pressable>;
  return <View style={title ? { paddingHorizontal: 12, gap: 10 } : [s.panel, { backgroundColor: c.card, padding: 8, gap: 8 }]}>
    {title && <View style={{ paddingHorizontal: 6, gap: 6 }}><H size={28}>{title}</H>{terms}</View>}
    <GestureDetector gesture={pan}><View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ height: H0 }}>{W > 0 && <>{half('red')}{half('blue')}
      <Animated.View pointerEvents="none" style={[s.knob, { top: H0 * 0.44 - KNOB / 2 }, knob]}><Glass style={s.knobIn}>{b.canVote ? <Icon name="drag" color={c.ink} w={2.4} /> : <Text style={{ fontFamily: SHOW, fontSize: 17, color: c.ink }}>vs</Text>}</Glass></Animated.View></>}</View></GestureDetector>
    <View style={{ paddingHorizontal: title ? 6 : 10, paddingBottom: title ? 0 : 8, gap: 8 }}>
      {!title && terms}
      {b.canVote && <T small dim>Give your pick more room: drag the seam, or tap the fit. The score stays sealed until you do.</T>}
      {!!b.vote && b.status === 'live' && <><T bold>What won it for you?</T><Chips>{Object.entries(REASONS as Record<string, string>).map(([k, v]) => <Chip key={k} label={v} on={b.reason === k} onPress={() => { set({ ...b, reason: k }); send({ reason: k }); }} />)}</Chips></>}
      {!!b.mine && b.status === 'live' && <T small dim>Your battle. {plural(b.total, 'vote')} in so far, and the score is sealed until time runs out.</T>}
      {b.status === 'done' && <T small dim>{plural(b.total, 'vote')}{b.talk ? `. Judges mostly talked about ${(REASONS as any)[b.talk].toLowerCase()}.` : '.'}</T>}
      {onNext && !b.canVote && <Btn big label="Next battle" onPress={onNext} style={{ marginTop: 6 }} />}
    </View></View>;
}

/** Horizontal bars for style mix and verdicts. */
export function Bars({ rows }: { rows: { label: string; n: number; note: string }[] }) {
  const c = useTheme(), max = Math.max(1, ...rows.map(r => r.n));
  return <View style={{ gap: 13 }}>{rows.map((r, i) => <View key={r.label} accessible accessibilityLabel={`${r.label}, ${r.note}`} style={{ gap: 6 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T style={{ fontWeight: '600' }}>{r.label}</T><T small dim>{r.note}</T></View><View style={{ height: 10, borderRadius: 5, backgroundColor: c.soft }}><View style={{ height: 10, borderRadius: 5, width: `${(r.n / max) * 100}%`, backgroundColor: HUES[i % HUES.length] }} /></View></View>)}</View>;
}

export const s = StyleSheet.create({
  pad: { padding: 18, gap: 18 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }, mid: { alignItems: 'center', justifyContent: 'center' }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  panel: { borderRadius: 32, borderCurve: 'continuous', padding: 18 }, top: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 18, minHeight: 52 }, nav: { position: 'absolute', left: 14, right: 14, flexDirection: 'row', gap: 9 },
  btn: { flexDirection: 'row', gap: 8, minHeight: 48, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { minHeight: 40, paddingHorizontal: 15, borderRadius: 20, justifyContent: 'center' }, input: { minHeight: 52, borderWidth: 1.5, borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 13, fontSize: 16.5 },
  track: { borderRadius: 24, overflow: 'hidden' }, seg: { flexGrow: 1, minHeight: 40, paddingHorizontal: 15, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  toasts: { position: 'absolute', left: 16, right: 16, gap: 8, alignItems: 'center' }, toast: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#000', borderRadius: 26, borderCurve: 'continuous', paddingLeft: 16, paddingRight: 20, paddingVertical: 13, borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff40' }, toastDot: { width: 9, height: 9, borderRadius: 5 }, toastText: { color: '#fff', fontWeight: '600', fontSize: 15.5, flexShrink: 1 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }, dot: { position: 'absolute', top: -3, right: -3, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: HOT, alignItems: 'center' }, dotText: { color: INK, fontWeight: '700', fontSize: 12, lineHeight: 20 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }, taps: { flexDirection: 'row', borderRadius: 22, paddingHorizontal: 4 }, tap: { minWidth: 40, minHeight: 42, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' },
  pic: { aspectRatio: 3 / 4, overflow: 'hidden', borderRadius: 26, borderCurve: 'continuous', backgroundColor: '#8883' }, count: { position: 'absolute', top: 10, left: 10, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0e0e11a8', color: '#fff', fontWeight: '600', fontSize: 13, paddingHorizontal: 9, paddingVertical: 4 },
  half: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden', borderRadius: 30, borderCurve: 'continuous' }, knob: { position: 'absolute', left: 0, width: KNOB, height: KNOB }, knobIn: { width: KNOB, height: KNOB, borderRadius: KNOB / 2, alignItems: 'center', justifyContent: 'center' },
  plate: { position: 'absolute', left: 14, right: 14, bottom: 14 }, name: { fontWeight: '700', fontSize: 16, lineHeight: 21, color: '#fff' }, say: { fontSize: 14, lineHeight: 18, color: '#ffffffd9' },
  flag: { position: 'absolute', top: 12, flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: '#0e0e11b8' },
  terms: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 34 }, time: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
});
