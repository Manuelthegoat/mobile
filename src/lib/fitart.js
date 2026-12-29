// Draws an outfit on a shop mannequin from a small description. Pure function: description in, SVG string out.
// Used for "Draw it" posts and for the sample community.

export const PARTS = {
  top: ['tee', 'hoodie', 'bomber', 'puffer', 'shirt', 'knit', 'blazer', 'coat'],
  bottom: ['wide', 'cargo', 'slim', 'shorts', 'pleated', 'maxi'],
  shoes: ['sneaker', 'boot', 'loafer'],
  hat: ['none', 'cap', 'beanie', 'bucket'],
  pattern: ['plain', 'stripe', 'check', 'graphic'],
  scene: ['wall', 'sun', 'shutter', 'tile', 'arch'],
};
export const EXTRAS = ['chain', 'bag', 'shades', 'scarf', 'phones'];
export const COLOURS = ['topColor', 'accent', 'bottomColor', 'shoesColor', 'hatColor', 'bg'];
const DEFAULTS = { topColor: '#e8e4da', accent: '#dd2a17', bottomColor: '#2b3a67', shoesColor: '#f4f4f4', hatColor: '#17161a', bg: '#ffc9dc' };

export function cleanSketch(s) {
  if (!s || typeof s !== 'object') return null;
  const out = {};
  for (const k in PARTS) out[k] = PARTS[k].includes(s[k]) ? s[k] : PARTS[k][0];
  for (const k of COLOURS) out[k] = /^#[0-9a-f]{6}$/i.test(s[k]) ? s[k].toLowerCase() : DEFAULTS[k];
  out.extras = Array.isArray(s.extras) ? EXTRAS.filter(e => s.extras.includes(e)) : [];
  return out;
}

export const sketchPalette = s => [...new Set([s.topColor, s.bottomColor, s.accent, s.shoesColor, s.hat === 'none' ? s.bg : s.hatColor])];

const SETS = [
  ['#dd2a17', '#f3efe6', '#1c1b20', '#ffffff', '#1d3bf5', '#f6b8cd'], ['#24452f', '#e9dcc0', '#8a6a45', '#3a2417', '#d9772b', '#cfe0c3'],
  ['#1c1b20', '#e6e6e6', '#3a3a44', '#1c1b20', '#dd2a17', '#f0a63a'], ['#7fa8e0', '#ffffff', '#22315c', '#dd2a17', '#22315c', '#f4d9c4'],
  ['#efe7d6', '#5a3d2b', '#6d7a55', '#efe7d6', '#5a3d2b', '#e2603c'], ['#5b2a86', '#f2c230', '#1f1d2b', '#f2c230', '#5b2a86', '#a9d6e5'],
];
const pick = a => a[Math.floor(Math.random() * a.length)];
export function randomSketch() {
  const c = pick(SETS), s = {};
  for (const k in PARTS) s[k] = pick(PARTS[k]);
  COLOURS.forEach((k, i) => (s[k] = [c[0], c[1], c[2], c[3], c[4], c[5]][i]));
  s.extras = EXTRAS.filter(() => Math.random() < 0.25);
  return cleanSketch(s);
}

function mix(hex, to, t) {
  const n = i => parseInt(hex.slice(i, i + 2), 16), m = i => parseInt(to.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map(i => Math.round(n(i) + (m(i) - n(i)) * t).toString(16).padStart(2, '0')).join('');
}
const lum = h => (parseInt(h.slice(1, 3), 16) * 3 + parseInt(h.slice(3, 5), 16) * 6 + parseInt(h.slice(5, 7), 16)) / 2550;
// Shadow and highlight that stay visible on very dark or very light cloth.
const dark = (h, t = 0.2) => (lum(h) < 0.16 ? mix(h, '#000000', t * 1.6) : mix(h, '#14102a', t));
const line = h => (lum(h) < 0.3 ? mix(h, '#ffffff', 0.28) : mix(h, '#14102a', 0.38));

// Left-half outline ("x y | x y | x1 y1 x2 y2 x y"), mirrored around x=150 and closed.
function sym(d) {
  const segs = d.split('|').map(s => s.trim().split(/\s+/).map(Number));
  let p = segs[0].slice(-2), out = `M${p}`;
  const back = [];
  for (const s of segs.slice(1)) {
    out += (s.length === 2 ? 'L' : 'C') + s;
    back.unshift(s.length === 2 ? `L${300 - p[0]},${p[1]}` : `C${[300 - s[2], s[3], 300 - s[0], s[1], 300 - p[0], p[1]]}`);
    p = s.slice(-2);
  }
  return out + `L${300 - p[0]},${p[1]}` + back.join('') + 'Z';
}
const P = (d, fill, x = '') => `<path d="${d}" fill="${fill}" ${x}/>`;
const S = (d, c, w = 1.6, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const pair = f => f(false) + `<g transform="matrix(-1 0 0 1 300 0)">${f(true)}</g>`;

let uid = 0;

const TORSO = '150 109|143 109 138 103 136 95|121 100 113 102 107 107|103 128 108 150 107 176|106 224|120 228 135 229 150 229';
const BOXY = '150 109|143 109 138 102 135 93|120 97 110 100 101 106|98 130 103 160 102 190|101 230|118 234 135 235 150 235';

function sleeve(c, len, fat = 0, cuff) {
  return pair(r => {
    const f = r ? dark(c, 0.26) : c;
    if (len === 'short') return P(`M${108 - fat / 2},105 C92,109 86,134 ${80 - fat},166 L104,172 L112,134Z`, f) + S(`M${81 - fat},161 L104,167`, line(c), 1.2);
    return P(`M${109 - fat / 2},105 C88,111 ${84 - fat},158 ${77 - fat},217 C${83 - fat},223 93,224 99,221 C103,190 110,160 113,134Z`, f)
      + P(`M${77 - fat},211 C${84 - fat},216 93,217 99.500,214 L98.500,225 C91,228 82,227 ${76 - fat},222Z`, cuff || dark(c, 0.22));
  });
}

function cloth(d, c, id, over = '') {
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>` + P(d, c) + `<g clip-path="url(#${id})">${over}<path d="M163 80 C170 150 158 230 168 330 H230 V80Z" fill="${dark('#808080', 1)}" opacity=".16"/></g>`;
}

function print(kind, a, base) {
  if (kind === 'stripe') return Array.from({ length: 14 }, (_, i) => `<rect x="80" y="${112 + i * 15}" width="140" height="6" fill="${a}"/>`).join('');
  if (kind === 'check') return Array.from({ length: 8 }, (_, i) => `<rect x="${88 + i * 17}" y="90" width="7" height="230" fill="${a}" opacity=".6"/>`).join('')
    + Array.from({ length: 14 }, (_, i) => `<rect x="80" y="${100 + i * 17}" width="140" height="7" fill="${a}" opacity=".6"/>`).join('');
  if (kind === 'graphic') return `<circle cx="150" cy="150" r="21" fill="${a}"/><path d="M137 157l9-19 5 11 4-6 9 14z" fill="${base}"/><rect x="131" y="177" width="38" height="4" fill="${a}"/>`;
  return '';
}

function drawTop(s, id) {
  const c = s.topColor, a = s.accent, l = line(c), d = dark(c, 0.22);
  const pr = print(s.pattern, a, c);
  const collar = f => P(sym('150 113|142 113 135 105 133 94|137 92|140 102 144 108 150 108'), f);
  const inner = P(sym(TORSO), a) + collar(dark(a, 0.25));
  // Open-front garments show the accent colour underneath.
  const open = (edge, hem, extra) => inner + pair(r => {
    const f = r ? dark(c, 0.2) : c, k = id + (r ? 'r' : 'l');
    return `<clipPath id="${k}"><path d="${edge}"/></clipPath>` + P(edge, f) + `<g clip-path="url(#${k})">${s.pattern === 'graphic' ? '' : pr}${extra || ''}</g>` + (hem || '');
  });
  switch (s.top) {
    case 'tee': return sleeve(c, 'short', 3) + cloth(sym(BOXY), c, id, pr) + collar(d);
    case 'knit': return sleeve(c, 'long', 2) + cloth(sym(BOXY), c, id, pr + S('M112 110V222M122 110V222M178 110V222M188 110V222', l, 1.4, 'stroke-dasharray="3 3"') + `<rect x="90" y="222" width="120" height="16" fill="${d}"/>`) + P(sym('150 104|142 104 138 98 137 86|150 84'), c) + S('M138 96C144 100 156 100 162 96', l, 1.3);
    case 'hoodie': return P(sym('150 78|128 76 118 92 128 110|150 118'), d) + sleeve(c, 'long', 5) + cloth(sym(BOXY), c, id, pr + `<rect x="90" y="224" width="120" height="14" fill="${d}"/>`)
      + P(sym('150 188|131 188|120 214|150 214'), d) + P(sym('150 117|138 114 128 104 127 92|134 88|136 100 143 107 150 108'), mix(c, '#ffffff', 0.1))
      + S('M142 113V138M158 113V134', lum(c) > 0.7 ? '#17161a' : '#ffffff', 2);
    case 'shirt': return sleeve(c, 'long', 1) + cloth(sym(TORSO), c, id, pr) + S('M150 112V228', l, 1.4) + [128, 146, 164, 182, 200, 217].map(y => `<circle cx="153.500" cy="${y}" r="1.700" fill="${l}"/>`).join('')
      + pair(() => P('M150 113L133 96L129 100L138 119Z', mix(c, '#ffffff', 0.25))) + `<path d="M165 138h18v18l-9 4-9-4z" fill="none" stroke="${l}" stroke-width="1.300"/>`;
    case 'bomber': return sleeve(c, 'long', 5, a) + open('M137 93C120 97 110 100 101 106C98 130 103 160 102 222L141 226L139 120Z', P('M102 216L141 220V232L104 229Z', a), S('M112 178L124 196', l, 2)) + pair(() => P('M137 93L131 91L135 113L141 124Z', a));
    case 'puffer': {
      const q = [124, 146, 168, 190, 212];
      const e = 'M136 90C116 94 104 98 97 108C93 118 98 124 97 128C92 138 98 146 96 150C92 160 98 168 96 172C92 182 98 190 97 194C93 206 97 220 99 230L145 232V112Z';
      return pair(r => { const f = r ? dark(c, 0.24) : c; return P('M106 103C84 108 78 124 80 134C74 142 76 154 77 158C70 166 73 178 74 182C68 190 70 206 74 217C82 224 92 224 98 220C102 190 112 160 113 134Z', f) + S('M80 136C90 142 102 142 111 140M76 160C86 166 98 166 107 163M73 184C82 190 94 190 102 187', l, 1.4) + P('M74 214C82 220 92 220 98 216L97 226C90 229 80 228 75 224Z', a); })
        + open(e, '', q.map(y => `<path d="M90 ${y}C110 ${y + 6} 130 ${y + 6} 150 ${y}" fill="none" stroke="${l}" stroke-width="1.600"/>`).join('')) + P(sym('150 112|140 110 131 104 130 84|139 88|142 100 146 104 150 104'), c) + S('M145 114V231', a, 2.4);
    }
    case 'blazer': return sleeve(c, 'long', 2) + open('M137 93C120 97 110 100 102 106C99 130 105 160 103 246L146 250V186L138 120Z', '', S('M112 206H130', l, 2)) + pair(r => P('M137 92L128 98L122 126L130 130L127 137L146 186L141 124Z', r ? dark(c, 0.34) : dark(c, 0.14))) + `<circle cx="147" cy="196" r="2.500" fill="${l}"/>`;
    case 'coat': return sleeve(c, 'long', 4) + open('M136 92C120 96 110 99 101 106C98 150 98 210 90 310L142 316L139 120Z', '', S('M106 222L126 226', l, 2)) + pair(r => P('M136 91L126 97L118 122L128 130L141 150L140 122Z', r ? dark(c, 0.34) : dark(c, 0.16)));
  }
}

function drawBottom(s, id) {
  const c = s.bottomColor, l = line(c);
  const leg = d => pair(r => P(d, r ? dark(c, 0.22) : c));
  const fly = S('M150 216V240', l, 1.4) + pair(() => S('M112 222C116 232 121 235 128 236', l, 1.3));
  switch (s.bottom) {
    case 'wide': return leg('M109 208H150.500V240L146 358C130 363 110 362 97 358C100 300 104 250 109 208Z') + pair(() => S('M122 244C118 290 116 320 114 356', l, 1.1, 'opacity=".6"')) + fly;
    case 'cargo': return leg('M109 208H150.500V240L144 350C132 358 114 358 101 351C102 300 104 250 109 208Z') + pair(r => P('M102 262L124 264L123 298L100 296Z', dark(c, r ? 0.36 : 0.16)) + S('M101 272L124 274', l, 1.6) + S('M102 346C114 351 132 351 144 345', l, 1.6)) + fly;
    case 'slim': return leg('M110 208H150.500V238L141 352H113C109 300 107 250 110 208Z') + fly;
    case 'shorts': return leg('M109 208H150.500V238L149 288C132 292 112 291 100 287C102 256 105 230 109 208Z') + pair(() => S('M101 281C113 285 134 286 149 282', l, 1.2)) + fly;
    case 'pleated': { const d = sym('150 206|110 206|104 240 98 262 92 284|110 292 130 294 150 294'); return cloth(d, c, id + 'b', [100, 116, 133, 150, 167, 184, 200].map((x, i) => `<path d="M${150 + (x - 150) * 0.72} 206L${x} 296L${x + 8} 296Z" fill="${dark(c, 0.3)}"/>`).join('')); }
    case 'maxi': { const d = sym('150 206|110 206|104 260 98 310 92 350|112 358 132 360 150 360'); return cloth(d, c, id + 'b', S('M128 230C122 280 120 320 118 360M172 230C178 280 180 320 182 360', l, 1.3)); }
  }
}

function drawShoes(s) {
  const c = s.shoesColor, l = line(c);
  return pair(r => {
    const f = r ? dark(c, 0.16) : c;
    if (s.shoes === 'boot') return P('M112 326H142V366C142 374 140 376 136 376H98C90 376 90 366 96 362C104 358 112 354 112 346Z', f) + P('M91 372H142V380H92Z', dark(c, 0.5)) + S('M114 340L128 342M113 349L128 351M110 357L125 360', l, 1.8);
    if (s.shoes === 'loafer') return P('M114 350H142V376H97C89 376 90 366 98 362C106 359 112 356 114 350Z', f) + P('M92 374H142V379H93Z', dark(c, 0.5)) + S('M107 360L126 366', l, 3);
    return P('M113 346H143V372H94C86 372 87 362 95 358C104 355 111 353 113 346Z', f) + P('M89 369H143V379H95C89 379 87 374 89 369Z', lum(c) > 0.8 ? dark(c, 0.14) : '#f4f4f4') + S('M108 356L118 361M113 351L124 355', l, 1.8) + P('M126 362L142 356V362L128 368Z', s.accent);
  });
}

function drawHat(s) {
  const c = s.hatColor, d = dark(c, 0.3), l = line(c);
  if (s.hat === 'cap') return P('M128 56C126 30 138 24 150 24C162 24 174 30 172 56C158 50 142 50 128 56Z', c) + P('M126 55C140 47 160 47 174 55C178 61 176 64 172 64C158 57 142 57 128 64C124 64 122 61 126 55Z', d) + S('M150 25V48', l, 1.1) + `<circle cx="150" cy="24" r="2" fill="${l}"/><circle cx="150" cy="42" r="4.500" fill="${s.accent}"/>`;
  if (s.hat === 'beanie') return P('M128 54C124 26 136 19 150 19C164 19 176 26 172 54Z', c) + P('M126 46C140 42 160 42 174 46V59C160 55 140 55 126 59Z', d) + S('M134 45V56M142 44V55M150 43V54M158 44V55M166 45V56', l, 1.1);
  if (s.hat === 'bucket') return P('M132 46L136 25C144 21 156 21 164 25L168 46Z', c) + P('M131 44C142 40 158 40 169 44L182 63C164 54 136 54 118 63Z', d) + S('M124 57C140 49 160 49 176 57', l, 1.1);
  return '';
}

function drawScene(s) {
  const b = s.bg, d = dark(b, 0.13), dd = dark(b, 0.24), lt = mix(b, '#ffffff', 0.35);
  const floor = `<rect y="338" width="300" height="62" fill="${dd}"/>`;
  const base = `<rect width="300" height="400" fill="${b}"/>`;
  if (s.scene === 'sun') return base + `<circle cx="196" cy="150" r="122" fill="${lt}"/>` + floor;
  if (s.scene === 'shutter') return base + Array.from({ length: 17 }, (_, i) => `<rect y="${i * 20}" width="300" height="7" fill="${d}"/>`).join('') + `<rect width="20" height="338" fill="${dd}"/><rect x="280" width="20" height="338" fill="${dd}"/>` + floor;
  if (s.scene === 'tile') return base + S([0, 1, 2, 3, 4, 5, 6].map(i => `M0 ${i * 50 + 38}H300M${i * 50} 0V338`).join(''), lt, 3) + floor;
  if (s.scene === 'arch') return base + P('M52 338V150C52 90 96 50 150 50C204 50 248 90 248 150V338Z', d) + P('M66 338V152C66 98 102 64 150 64C158 64 166 65 173 67C130 76 104 110 104 160V338Z', dd) + floor;
  return base + `<path d="M0 0H120L220 338H0Z" fill="${lt}" opacity=".6"/>` + floor;
}

export function fitArt(sketch, label = 'Drawn outfit') {
  const s = cleanSketch(sketch), id = 'fa' + ++uid;
  const skin = mix('#6d6775', s.bg, 0.1), sk2 = mix('#524d5b', s.bg, 0.08);
  const body = pair(r => { const f = r ? sk2 : skin; return P('M108 106C96 112 92 150 82 214C78 226 80 240 86 242C93 242 95 230 97 218C104 190 110 160 114 134Z', f) + P('M112 208H149L141 366H116Z', f); })
    + P('M141 72H159V98L172 104H128L141 98Z', sk2) + P('M150 30C165 30 170 42 169 56C168 74 160 86 150 86C140 86 132 74 131 56C130 42 135 30 150 30Z', skin);
  const has = e => s.extras.includes(e);
  const long = s.top === 'coat';
  return `<svg class="art" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label.replace(/[&<>"]/g, '')}">${drawScene(s)}
<ellipse cx="164" cy="378" rx="104" ry="9" fill="#14102a" opacity=".28"/>
<g transform="translate(150 0) scale(1.22 1) translate(-150 0)">${body}${drawShoes(s)}${drawBottom(s, id)}${drawTop(s, id)}
${has('scarf') ? P(sym('150 112|134 112 124 102 128 88|136 84|140 92 145 94 150 94'), s.accent) + P('M152 104L168 102L172 176L155 178Z', dark(s.accent, 0.18)) + S('M157 178V186M163 177V186M169 176V185', s.accent, 2) : ''}
${has('chain') ? S('M134 100C136 126 143 134 150 135C157 134 164 126 166 100', '#e9e9ee', 2.6, 'stroke-dasharray="3.500 2.500"') + '<rect x="146" y="133" width="8" height="11" rx="1.500" fill="#e9e9ee"/>' : ''}
${has('bag') ? S(`M176 98L112 ${long ? 236 : 206}`, dark(s.accent, 0.4), 4) + P('M90 200H130C133 200 134 202 134 205V234C134 238 132 240 128 240H92C88 240 86 238 86 234V205C86 202 87 200 90 200Z', s.accent) + P('M86 205H134V217H86Z', dark(s.accent, 0.25)) + '<rect x="106" y="213" width="8" height="7" fill="#e9e9ee"/>' : ''}
${drawHat(s)}${has('shades') ? P('M130 58H170V62C170 70 154 71 152 62H148C146 71 130 70 130 62Z', '#0f0e14') + S('M134 61L139 61M155 61L160 61', '#ffffff', 1.4) : ''}
${has('phones') ? S('M127 62C120 22 180 22 173 62', s.accent, 4.5) + `<rect x="121" y="52" width="11" height="22" rx="5" fill="${s.accent}"/><rect x="168" y="52" width="11" height="22" rx="5" fill="${dark(s.accent, 0.25)}"/>` : ''}
</g></svg>`;
}
