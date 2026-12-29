import { useEffect, useState, type ComponentProps } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HOT, INK, useTheme } from '../../lib/theme';
import { Glass, Icon, InTabs, type IconName } from '../../ui';

const TABS: Record<string, [string, IconName]> = { index: ['Today', 'home'], battles: ['Battles', 'battle'], post: ['Post a fit', 'plus'], discover: ['Discover', 'search'], you: ['You', 'you'] };
/** A capsule of glass that floats over the page, with the post button set into the middle of it. */
function Dock({ state, emitter, navigateToTab }: Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]) {
  const c = useTheme(), { bottom } = useSafeAreaInsets(), [typing, setTyping] = useState(false);
  useEffect(() => { if (Platform.OS !== 'android') return; const a = Keyboard.addListener('keyboardDidShow', () => setTyping(true)), b = Keyboard.addListener('keyboardDidHide', () => setTyping(false)); return () => { a.remove(); b.remove(); }; }, []);
  if (typing) return null;
  return <View pointerEvents="box-none" style={[st.wrap, { bottom: Math.max(bottom - 6, 14) }]}><Glass style={st.dock}>{state.routes.map((r, i) => {
    const [label, icon] = TABS[r.name], on = state.index === i, color = on ? c.ink : c.dim;
    const go = () => { Haptics.selectionAsync().catch(() => {}); const e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true }); if (!on && !e.defaultPrevented) navigateToTab(r.key); };
    return <Pressable key={r.key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={go} style={({ pressed }) => [st.tab, { transform: [{ scale: pressed ? 0.9 : 1 }] }]}>
      {r.name === 'post' ? <View style={st.add}><Icon name="plus" color={INK} size={26} w={2.8} /></View>
        : <View style={[st.cell, on && { backgroundColor: c.dark ? '#ffffff24' : '#0e0e1112' }]}><Icon name={icon} color={color} fill={on && icon !== 'search' ? color : 'none'} size={22} /><Text style={{ fontSize: 11, fontWeight: '600', color }} maxFontSizeMultiplier={1.2}>{label}</Text></View>}
    </Pressable>;
  })}</Glass></View>;
}
export default function TabLayout() {
  const c = useTheme();
  return <InTabs.Provider value><Tabs tabBar={p => <Dock {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>{Object.entries(TABS).map(([name, [title]]) => <Tabs.Screen key={name} name={name} options={{ title }} />)}</Tabs></InTabs.Provider>;
}
const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 14, right: 14, alignItems: 'center' }, dock: { flexDirection: 'row', width: '100%', maxWidth: 440, height: 70, borderRadius: 35, paddingHorizontal: 6, alignItems: 'center' },
  tab: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center' }, cell: { width: '96%', height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 2 }, add: { width: 54, height: 54, borderRadius: 27, backgroundColor: HOT, alignItems: 'center', justifyContent: 'center' },
});
