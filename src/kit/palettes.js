// Renk paletleri: açık kaynak koleksiyonlardan 1.600'den fazla hazır palet.
//   chromotome (Kjetil Golid, MIT) · nice-color-palettes (Jam3, MIT) ·
//   A Dictionary of Colour Combinations (Sanzo Wada; veri: mattdesl, MIT) · riso-colors (mattdesl, MIT)
// palette('chromotome:saami') · palette('nice:42') · palette('wada:120') · palette('riso:7') · palette(1234) · palette(['#111', '#eee'])
import * as chromotome from 'chromotome/dist/index.esm.js';
import nice from 'nice-color-palettes/1000.json';
import wadaColors from 'dictionary-of-colour-combinations/colors.json';
import riso from 'riso-colors/riso-colors.json';
import { mulberry32 } from 'vithree';

const CHROMO = chromotome.getAll();
// Wada: her renk, içinde yer aldığı kombinasyonların numaralarını taşır.
const WADA = (() => {
  const m = new Map();
  for (const c of wadaColors) for (const id of c.combinations) (m.get(id) ?? m.set(id, []).get(id)).push(c.hex);
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([id, colors]) => ({ id, colors }));
})();

export const PALETTE_SOURCES = { chromotome: CHROMO.length, nice: nice.length, wada: WADA.length, riso: riso.length };
export const PALETTE_COUNT = CHROMO.length + nice.length + WADA.length;

export const rgb = (hex) => {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
/** İki rengin karışımı (sRGB uzayında, t: 0 → a, 1 → b). */
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); };
/** Algısal parlaklık, 0…1. */
export const luma = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const la = luma(a), lb = luma(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
const sat = (c) => { const [r, g, b] = rgb(c); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };

// Ham renk listesinden kullanıma hazır palet: zemin, mürekkep ve zeminden ayrışan renkler.
function finish(id, list, background, stroke) {
  let colors = [...new Set(list.map((c) => c.toLowerCase()))];
  let bg = background?.toLowerCase();
  if (!bg) {
    // Zemin: en açık ya da en koyu renkten hangisi daha "sakin" (az doygun) ise o.
    const byL = [...colors].sort((a, b) => luma(a) - luma(b)), lo = byL[0], hi = byL.at(-1);
    bg = sat(hi) * (1 - luma(hi)) <= sat(lo) * luma(lo) + 0.12 ? hi : lo;
    if (colors.length > 2) colors = colors.filter((c) => c !== bg);
  }
  const all = [...colors, bg, ...(stroke ? [stroke] : [])];
  const ink = stroke?.toLowerCase() ?? [...all].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0];
  // Zeminle neredeyse aynı olan renkler desende kaybolur; sona atılır.
  colors.sort((a, b) => (contrast(b, bg) > 1.25) - (contrast(a, bg) > 1.25));
  return { id, colors, background: bg, ink: contrast(ink, bg) < 2 ? (luma(bg) > 0.4 ? '#1d1b1a' : '#f6f2ea') : ink, dark: luma(bg) < 0.25 };
}

/** Hazır palet. spec: ad ('chromotome:saami', 'nice:42', 'wada:120', 'riso:7', 'saami'), sayı (tohum) ya da renk dizisi. */
export function palette(spec = 0) {
  if (Array.isArray(spec)) return finish('custom', spec.slice(1).length ? spec.slice(1) : spec, spec[0]);
  if (spec && typeof spec === 'object') return spec.colors ? finish(spec.id ?? 'custom', spec.colors, spec.background, spec.ink) : palette(spec.id);
  if (typeof spec === 'number' || /^\d+$/.test(spec)) {
    let i = Math.abs(Math.floor(+spec)) % PALETTE_COUNT;
    if (i < CHROMO.length) return palette(`chromotome:${CHROMO[i].name}`);
    if ((i -= CHROMO.length) < nice.length) return palette(`nice:${i}`);
    return palette(`wada:${WADA[i - nice.length].id}`);
  }
  const [src, ...rest] = String(spec).split(':'), key = rest.join(':');
  if (!rest.length) {
    const p = CHROMO.find((q) => q.name === src);
    if (!p) throw new Error(`Unknown palette "${spec}" (try "chromotome:<name>", "nice:<0-${nice.length - 1}>", "wada:<1-${WADA.at(-1).id}>", "riso:<seed>" or a number)`);
    return finish(`chromotome:${p.name}`, p.colors, p.background, p.stroke);
  }
  if (src === 'chromotome') return palette(key);
  if (src === 'nice') { const i = +key; if (!nice[i]) throw new Error(`Palette "nice:${key}": index must be 0-${nice.length - 1}`); return finish(`nice:${i}`, nice[i]); }
  if (src === 'wada') { const p = WADA.find((q) => q.id === +key); if (!p) throw new Error(`Palette "wada:${key}": unknown combination`); return finish(`wada:${p.id}`, p.colors); }
  if (src === 'riso') {
    // Risograf: kâğıt üstünde iki ya da üç mürekkep.
    const R = mulberry32((+key || 0) * 7919 + 13), inks = riso.filter((c) => luma(c.hex) < 0.75 && c.name !== 'White');
    const n = 2 + (R() < 0.5), picks = [];
    while (picks.length < n) { const c = inks[Math.floor(R() * inks.length)].hex; if (!picks.includes(c)) picks.push(c); }
    return finish(`riso:${+key || 0}`, picks, '#f3ecdf');
  }
  throw new Error(`Unknown palette source "${src}" (known: chromotome, nice, wada, riso)`);
}
export const PALETTE_NAMES = CHROMO.map((p) => p.name);
