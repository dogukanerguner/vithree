// Yazı karakterleri: Fontsource üzerinden gelen açık lisanslı (SIL OFL) yazı tiplerinden başlık + metin eşleşmeleri.
//   typeface('bebas') · typeface(42) (tohum) → { id, title(px), text(px), spacing }   ·   await loadTypeface(t)
// Dosyalar tembel yüklenir: yalnızca kullanılan yazı tipi indirilir. Latin ve Latin Extended (Türkçe dahil) birlikte gelir.
import { loadFont, mulberry32 } from 'vithree';

const FILES = import.meta.glob('@deps/@fontsource/*/files/*-{latin,latin-ext}-{400,500,600,700,800,900}-{normal,italic}.woff', { query: '?url', import: 'default' });
const RANGE = {
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext': 'U+0100-02AF,U+0304,U+0308,U+0329,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
};
// [paket, aile, kalınlık, stil]
const F = (pkg, family, weight, style = 'normal') => ({ pkg, family, weight, style });
const DM = F('dm-sans', 'DM Sans', 700), SG = F('space-grotesk', 'Space Grotesk', 700), RB = F('rubik', 'Rubik', 700), FR = F('fredoka', 'Fredoka', 600);
const TABLE = {
  inter: [F('inter', 'Inter', 900), F('inter', 'Inter', 700), 0.03],
  bebas: [F('bebas-neue', 'Bebas Neue', 400), DM, 0.05],
  anton: [F('anton', 'Anton', 400), DM, 0.02],
  archivo: [F('archivo-black', 'Archivo Black', 400), SG, 0],
  'dm-serif': [F('dm-serif-display', 'DM Serif Display', 400), DM, 0.01],
  abril: [F('abril-fatface', 'Abril Fatface', 400), DM, 0.01],
  righteous: [F('righteous', 'Righteous', 400), RB, 0.02],
  fredoka: [F('fredoka', 'Fredoka', 700), FR, 0.01],
  baloo: [F('baloo-2', 'Baloo 2', 800), F('baloo-2', 'Baloo 2', 600), 0],
  grotesk: [SG, F('space-grotesk', 'Space Grotesk', 500), -0.01],
  syne: [F('syne', 'Syne', 800), DM, 0],
  unbounded: [F('unbounded', 'Unbounded', 900), SG, -0.01],
  bungee: [F('bungee', 'Bungee', 400), RB, 0.01],
  pacifico: [F('pacifico', 'Pacifico', 400), FR, 0],
  lilita: [F('lilita-one', 'Lilita One', 400), FR, 0.02],
  rubik: [F('rubik', 'Rubik', 900), RB, 0],
  oswald: [F('oswald', 'Oswald', 700), DM, 0.03],
  caveat: [F('caveat', 'Caveat', 700), F('caveat', 'Caveat', 600), 0.01],
  pixel: [F('press-start-2p', 'Press Start 2P', 400), SG, 0],
  slab: [F('alfa-slab-one', 'Alfa Slab One', 400), DM, 0.01],
  playfair: [F('playfair-display', 'Playfair Display', 900), DM, 0.01],
  fraunces: [F('fraunces', 'Fraunces', 900), F('fraunces', 'Fraunces', 700), 0.01],
  cinzel: [F('cinzel', 'Cinzel', 900), F('cinzel', 'Cinzel', 700), 0.06],
  cormorant: [F('cormorant-garamond', 'Cormorant Garamond', 700, 'italic'), F('cormorant-garamond', 'Cormorant Garamond', 700), 0],
  zen: [F('zen-antique', 'Zen Antique', 400), DM, 0.05],
};
export const TYPEFACE_NAMES = Object.keys(TABLE);
const css = (f, px) => `${f.style === 'italic' ? 'italic ' : ''}${f.weight} ${px}px "${f.family}"`;
const strSeed = (v) => { let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

/** Yazı karakteri. spec: ad ('bebas', 'pacifico', …) ya da tohum (sayı / sözcük). */
export function typeface(spec = 'inter') {
  let id = spec;
  if (!TABLE[id]) {
    if (typeof spec === 'string' && !/^\d+$/.test(spec) && spec.length < 14 && /^[a-z-]+$/.test(spec) && TYPEFACE_NAMES.some((n) => n.startsWith(spec))) id = TYPEFACE_NAMES.find((n) => n.startsWith(spec));
    else id = TYPEFACE_NAMES[Math.floor(mulberry32((typeof spec === 'number' ? spec : strSeed(spec)) * 2246822519 + 41)() * TYPEFACE_NAMES.length)];
  }
  const [display, text, spacing] = TABLE[id];
  return { id, display, body: text, spacing, title: (px) => css(display, px), text: (px) => css(text, px) };
}

const INDEX = new Map(Object.keys(FILES).map((k) => [k.slice(k.lastIndexOf('/@fontsource/')), k])); // anahtarın öneki takma ada bağlıdır
const loaded = new Map();
/** Yazı karakterinin dosyalarını yükler (bir kez). */
export function loadTypeface(t) {
  const jobs = [];
  for (const f of [t.display, t.body]) for (const sub of ['latin', 'latin-ext']) {
    const key = INDEX.get(`/@fontsource/${f.pkg}/files/${f.pkg}-${sub}-${f.weight}-${f.style}.woff`);
    if (!key) { if (sub === 'latin') throw new Error(`Typeface "${t.id}": ${f.pkg} ${f.weight} ${f.style} is not installed`); continue; }
    if (!loaded.has(key)) loaded.set(key, FILES[key]().then((url) => loadFont(f.family, url, { weight: String(f.weight), style: f.style, unicodeRange: RANGE[sub] })));
    jobs.push(loaded.get(key));
  }
  return Promise.all(jobs);
}
