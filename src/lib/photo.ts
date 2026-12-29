// Shrinks a photo on the phone, which also drops its location data, and finds its main colours.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import jpeg from 'jpeg-js';
import { supabase, type Bucket } from './supabase';

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/^data:[^,]+,/, '')), c => c.charCodeAt(0));
export type Photo = { uri: string; data: Uint8Array; palette: string[] };

async function jpegOf(uri: string, size: { width?: number; height?: number } | null, compress: number) {
  const ctx = ImageManipulator.manipulate(uri);
  if (size) ctx.resize(size);
  const out = await (await ctx.renderAsync()).saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
  if (!out.base64) throw new Error('That picture could not be opened. Try another one.');
  return { uri: out.uri, data: bytes(out.base64) };
}
export async function prepare(uri: string, w: number, h: number, max = 1440): Promise<Photo> {
  const big = await jpegOf(uri, Math.max(w, h) > max ? (w >= h ? { width: max } : { height: max }) : null, 0.84);
  let palette: string[] = [];
  try { palette = colours((await jpegOf(big.uri, { width: 60, height: 80 }, 0.9)).data); } catch { /* the colours are a bonus */ }
  return { ...big, palette };
}
export function colours(data: Uint8Array) {
  const { data: d, width: W, height: H } = jpeg.decode(data, { useTArray: true, formatAsRGBA: true });
  const bins = new Map<number, number[]>();
  // The middle of the frame is where the outfit usually is.
  for (let y = Math.floor(H * 0.12); y < H * 0.92; y++) for (let x = Math.floor(W * 0.2); x < W * 0.8; x++) {
    const i = (y * W + x) * 4, k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5), b = bins.get(k) ?? [0, 0, 0, 0];
    b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2];
    bins.set(k, b);
  }
  const ranked = [...bins.values()].map(([n, r, g, b]) => { const c = [r / n, g / n, b / n]; return { c, w: n * (1 + (Math.max(...c) - Math.min(...c)) / 90) }; }).sort((a, b) => b.w - a.w);
  const out: number[][] = [];
  for (const { c } of ranked) if (out.length < 5 && out.every(o => Math.hypot(...o.map((v, i) => v - c[i])) > 48)) out.push(c);
  return out.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
}
// Event photos are cached for an hour, not a year, so one that is taken down really disappears.
export async function upload(userId: string, p: Photo, bucket: Bucket = 'fits') {
  const path = `${userId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12).padEnd(8, '0')}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(path, p.data.buffer as ArrayBuffer, { contentType: 'image/jpeg', cacheControl: bucket === 'events' ? '3600' : '31536000' });
  if (error) throw new Error('The photo did not upload. Check your connection and try again.');
  return path;
}
export const removeFiles = (paths: string[], bucket: Bucket = 'fits') => (paths.length ? supabase.storage.from(bucket).remove(paths).then(() => {}, () => {}) : Promise.resolve());
