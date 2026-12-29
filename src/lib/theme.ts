import { createContext, use } from 'react';
import { useColorScheme } from 'react-native';

// The chrome is neutral on purpose: most of the colour on screen comes from the clothes.
export const INK = '#0e0e11', HOT = '#ff5c28', LILAC = '#c7b8ff', SUN = '#ffc93d', MINT = '#4fc3a1';
export const PILLAR_COLOURS = [HOT, LILAC, SUN, MINT];
const light = { dark: false, bg: '#f4f3f6', card: '#ffffff', soft: '#e7e5ec', ink: INK, dim: '#625f6b', line: '#0e0e1116', on: '#b8390d' };
const dark: typeof light = { dark: true, bg: '#0b0b0e', card: '#19191e', soft: '#28282f', ink: '#f7f6fa', dim: '#a7a4b0', line: '#ffffff1a', on: '#ff8d66' };
/** Fitcheck IRL is always dark, like the parties it covers. */
export const Night = createContext(false);
export const useTheme = () => { const night = use(Night), scheme = useColorScheme(); return night || scheme === 'dark' ? dark : light; };
/** Titles only. Everything else uses the phone's own font: San Francisco on iPhone, Roboto on Android. */
export const SHOW = 'Show';

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = (h: string) => { const [r, g, b] = rgb(h); return 0.299 * r + 0.587 * g + 0.114 * b; };
/** The liveliest colour in an outfit. */
export const vivid = (palette: string[]) => {
  const score = (h: string) => { const v = rgb(h); return (Math.max(...v) - Math.min(...v)) * (1 - Math.abs(lum(h) - 140) / 200); };
  return palette.length ? [...palette].sort((a, b) => score(b) - score(a))[0] : LILAC;
};
export const inkOn = (h: string) => (lum(h) > 135 ? INK : '#ffffff');
