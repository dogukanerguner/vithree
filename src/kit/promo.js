// Reklam ve sosyal medya videoları. Bir promo; marka, ürün ve şablondan oluşur:
//
//   promo({ id: 'fizz', template: 'product-launch', format: 'wide',
//           brand: { name: 'FIZZ', colors: { bg: ['#ff7a1a', '#ffc21a'], accent: '#ffffff' } },
//           product: { kind: 'can', label: 'FIZZ' },
//           headline: 'MANGO FIZZ', tagline: 'Sparkling. Real fruit. Zero sugar.',
//           features: [{ title: 'Real mango', body: 'Pressed, not flavoured.' }], cta: { title: 'Try it today', button: 'Shop now' } })
//
// Şablon, içerikten bir "blok" listesi üretir (hero, feature, text, stat, quote, cta, countdown, compare, logo, slide, step,
// unbox, versus, price, detail, splash, spray, reveal).
// "stage": "softbox" → süzülen şekillerin ve desenli fonun yerini fotoğraf stüdyosu (lightstage.js) alır: softbox ışıkları, yansıtan
// zemin, alan derinliği, film rengi; ürünler gerçek cam, sıvı ve metal olur. Yazılar aynı kalır (yazılımsal çizilir, keskin).
// `scenes` ile bloklar elle de yazılabilir.
// Aynı içerik her formatta (wide 16:9, square 1:1, portrait 4:5, reel/story 9:16) yeniden yerleşir.
import { skillOptions, createSkills } from './skills/apply.js';
import { digestSpec } from '../core/cache.js';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
// latin-ext: Türkçe ve diğer Avrupa harfleri (İ, ş, ğ, ı, ő, ł…); yoksa bu harfler sistem yazı tipine düşer.
import interBlackExt from '@fontsource/inter/files/inter-latin-ext-900-normal.woff?url';
import interBoldExt from '@fontsource/inter/files/inter-latin-ext-700-normal.woff?url';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { defineComposition, Stage, loadFont, createOverlay, textLetters, textPlane, inkOf, context2d, loadAudio, spring, clamp, lerp, smoothstep, Easing, mulberry32, beatPulse } from 'vithree';
import { createProduct, PRODUCT_KINDS, PRODUCT_PARTS, PRODUCT_ANY_PART, PRODUCT_SPRAY, PRODUCT_POUR, CAP_METALS } from './products.js';
import { GARNISHES, CITRUS_CUTS, PRINTS } from './drink.js';
import { ENTERS, enterOf, layoutLines, bigLines, prepareEnter, animateEnter, settleTime } from './adtext.js';
import { LOGO_MOVES, createLogoMotion } from './logomotion.js';
import { createLightStage, lightStageQuality, LIGHT_RIGS, LIGHTSTAGE_QUALITY, lensBlur, filmGrade, createSplash, createMist, createMotes } from './lightstage.js';
import { createDevice, loadPicture, DEVICE_KINDS } from './devices.js';
import { isShapeFile } from './shape.js';
import { createDirector, timeDemo, checkScroll, DEVICE_SCENES } from './devicefilm.js';
import { createBand, autoScore, MUSIC_STYLES } from './sound.js';
import { createPattern, patternsReady, PATTERN_FAMILIES } from './patterns.js';
import { BACKDROP_STYLES, backdropStyle } from './shapestyles.js';
import { palette as getPalette, mix, contrast, luma } from './palettes.js';
import { typeface, loadTypeface } from './typefaces.js';
import { seededFace } from './titleface.js';
import { checkFields } from './validate.js';
import SCHEMA from '../../docs/promo.schema.json';

// Glob anahtarlarının öneki takma ada göre değişir (@project, @deps): dosyalar yolun sonuna göre bulunur.
const byTail = (map, tail) => { for (const k in map) if (k.endsWith(tail)) return map[k]; };
const MUSIC_FILES = { ...import.meta.glob('@project/films/music/*.{mp3,wav,m4a,ogg}', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/music/*.{mp3,wav,m4a,ogg}', { eager: true, query: '?url', import: 'default' }) };
// Görseller (logo, afiş, ürün fotoğrafı): films/assets/ altına konur ve dosya adıyla anılır; `vithree capture` klasörle yazar ("acme/page.webp").
const ASSETS = { ...import.meta.glob('@project/films/assets/**/*', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/assets/**/*', { eager: true, query: '?url', import: 'default' }) };
const asset = (name) => { const u = /^(https?:|\/|data:)/.test(name) ? name : byTail(ASSETS, `/films/assets/${name}`); if (!u) throw new Error(`films/assets/${name} not found`); return u; };
// Marka kitleri: films/brands/<ad>.json. "brand": "acme" ile anılır; birkaç reklam aynı markayı paylaşır.
const BRANDS = { ...import.meta.glob('@project/films/brands/*.json', { eager: true, import: 'default' }), ...import.meta.glob('../../films/brands/*.json', { eager: true, import: 'default' }) };
export const FORMATS = { wide: [1920, 1080], square: [1080, 1080], portrait: [1080, 1350], reel: [1080, 1920], story: [1080, 1920] };
const DUR = { quote: 3.6, hero: 3.2, feature: 2.8, text: 2.4, stat: 2.8, cta: 3.4, compare: 5, logo: 3.2, slide: 2.8, step: 3.4, unbox: 4.6, price: 5.6, detail: 1.9, splash: 2.5, spray: 2.5, pour: 3.8, reveal: 2.5, demo: 4, release: 3 };
const SCENE_TYPES = ['hero', 'feature', 'text', 'stat', 'quote', 'cta', 'countdown', 'compare', 'logo', 'slide', 'step', 'unbox', 'versus', 'price', 'detail', 'splash', 'spray', 'pour', 'reveal', 'demo', 'release'];
// ── Işık sahnesi ("stage") ──
// Sahnede çekilebilen sahne türleri; detail, splash, spray, pour ve reveal yalnızca sahnede vardır ve yazılınca sahneyi kendileri getirir.
const STAGE_SCENES = ['reveal', 'hero', 'detail', 'splash', 'spray', 'pour', 'price', 'logo', 'feature', 'stat', 'text', 'quote', 'cta', 'demo', 'release'];
const STAGE_ONLY = ['detail', 'splash', 'spray', 'pour', 'reveal'];
const PHONE_FILM = ['hero', 'feature', 'step', 'compare', 'versus', 'countdown', 'stat', 'text', 'quote', 'cta', 'release']; // telefonlu reklam yalnız bu sahnelerden oluşuyorsa aygıtlı filmdir: telefon büyük durur ve dönmez
const STAGE_WHOLE = ['reveal', 'hero', 'feature', 'stat', 'price', 'cta']; // ürünün tamamını gösteren sahneler: aralarında kamera kesmeden kayar
const MACRO = ['detail', 'splash', 'spray', 'pour']; // yakın çekimler: yazıları özellik düzeniyle dizilir
const STAGE_FLOORS = ['gloss', 'wet', 'seamless'];
const STAGE_KEYS = ['rig', 'floor', 'backdrop', 'glow', 'dof', 'grade', 'dust', 'quality'];
// Film rengi: filmGrade() ayarları. Gölgeler ve parlak bölgeler ayrı ton alır.
const STAGE_GRADES = {
  neutral: { contrast: 1.06, saturation: 1 },
  warm: { contrast: 1.08, saturation: 1.04, shadows: '#eef2ff', highlights: '#fff6ea' },
  cool: { contrast: 1.08, saturation: 0.98, shadows: '#fff4ee', highlights: '#eef5ff' },
  rich: { contrast: 1.15, saturation: 1.14, shadows: '#f1f0ff', highlights: '#fff8ee' },
  mono: { contrast: 1.14, saturation: 0 },
};
// Aydınlık düzen (high-key): three.js ortamında "siyah ışık" olmaz, ama gücü sıfır bir softbox ortam küpünde fonu örten siyah bir
// karttır. Yanlardaki iki kart camın ve beyaz ürünün kenarına koyu bir çizgi düşürür (koyu alan kenar aydınlatması): ürün beyaz fonda erimez.
const HIGH_KEY = { room: 0.1, lights: [
  { at: [-36, 48], dist: 1.6, size: [1.7, 1.7], power: 4.6, color: '#ffffff', soft: 0.5 },
  { at: [52, 26], dist: 1.8, size: [1.4, 1.7], power: 2.2, color: '#f4f8ff', soft: 0.5 },
  { at: [0, 88], dist: 1.4, size: [2.0, 2.0], power: 3.6, color: '#ffffff', soft: 0.5 },
  { at: [-97, 6], dist: 1.0, size: [0.7, 2.6], power: 0, soft: 0.01 },
  { at: [97, 6], dist: 1.0, size: [0.7, 2.6], power: 0, soft: 0.01 },
] };
const GRADE_KEYS = ['exposure', 'contrast', 'saturation', 'shadows', 'highlights', 'lift'];
/** "stage" alanını denetler ve tamamlar: true | düzen adı | { rig, floor, backdrop, glow, dof, grade, dust, quality }. */
function checkStage(v) {
  const at = 'Promo, stage', rigs = Object.keys(LIGHT_RIGS), one = (name, val, known) => { if (!known.includes(val)) throw new Error(`${at}: unknown ${name} ${JSON.stringify(val)} (known: ${known.join(', ')})`); return val; };
  if (v !== true && typeof v !== 'string' && !isObj(v)) throw new Error(`${at}: "stage" must be true, a light rig (${rigs.join(', ')}) or an object like { "rig": "softbox", "floor": "wet" }, got ${JSON.stringify(v)}`);
  const o = isObj(v) ? v : typeof v === 'string' ? { rig: v } : {};
  for (const k of Object.keys(o)) if (!STAGE_KEYS.includes(k)) throw new Error(`${at}: unknown option "${k}" (known: ${STAGE_KEYS.join(', ')})`);
  const rig = one('rig', o.rig ?? 'softbox', rigs), floor = one('floor', o.floor ?? (rig === 'bright' ? 'seamless' : 'gloss'), STAGE_FLOORS), quality = one('quality', o.quality ?? 'auto', ['auto', ...Object.keys(LIGHTSTAGE_QUALITY)]);
  if (Array.isArray(o.backdrop) ? o.backdrop.length !== 2 : o.backdrop != null && typeof o.backdrop !== 'string') throw new Error(`${at}: "backdrop" must be one colour or two like ["#020203", "#14101c"] (top, horizon), got ${JSON.stringify(o.backdrop)}`);
  [].concat(o.backdrop ?? []).forEach((c) => checkColor(c, at, 'backdrop'));
  const glow = isObj(o.glow) ? o.glow : o.glow === false ? { power: 0 } : { color: o.glow };
  if (o.glow === true) glow.color = undefined;
  checkColor(glow.color, at, 'glow');
  if (glow.power != null && !(typeof glow.power === 'number' && glow.power >= 0)) throw new Error(`${at}: "glow.power" must be a number from 0 up (1 is the default strength), got ${JSON.stringify(glow.power)}`);
  if (o.dof != null && typeof o.dof !== 'boolean' && !(typeof o.dof === 'number' && o.dof >= 0 && o.dof <= 3)) throw new Error(`${at}: "dof" must be true, false or a strength from 0 to 3, got ${JSON.stringify(o.dof)}`);
  if (o.dust != null && typeof o.dust !== 'boolean') throw new Error(`${at}: "dust" must be true or false, got ${JSON.stringify(o.dust)}`);
  let grade = o.grade ?? 'neutral';
  if (typeof grade === 'string') grade = STAGE_GRADES[one('grade', grade, Object.keys(STAGE_GRADES))];
  else if (!isObj(grade)) throw new Error(`${at}: "grade" must be a name (${Object.keys(STAGE_GRADES).join(', ')}) or an object like { "contrast": 1.1, "saturation": 0.9 }, got ${JSON.stringify(grade)}`);
  else { for (const k of Object.keys(grade)) if (!GRADE_KEYS.includes(k)) throw new Error(`${at}: unknown grade option "${k}" (known: ${GRADE_KEYS.join(', ')})`); for (const k of ['shadows', 'highlights']) checkColor(grade[k], at, `grade.${k}`); grade = { ...STAGE_GRADES.neutral, ...grade }; }
  return { rig, floor, quality, backdrop: o.backdrop == null ? null : [].concat(o.backdrop), glow, dof: o.dof === false ? 0 : o.dof === true || o.dof == null ? 1 : o.dof, dust: !!o.dust, grade };
}
/**
 * Sahnedeki yerleşim. product: çekilen şeyin (ürün ya da bir yeri) ekrandaki merkezi ve boyu (ekran yüksekliğinin kesri);
 * col: yazı sütunu. Geniş formatta ürün solda, yazı sağda durur; ötekilerde yazı üstte, ürün altta (yansımasıyla birlikte).
 */
function stageLayout(type, a, callout) {
  const tall = a < 0.9, top = (y) => ({ x: 0, align: 'center', maxW: a * 1.72, mode: 'top', y });
  if (type === 'text' || type === 'quote' || type === 'logo') return { product: { sx: 0, sy: -0.1, size: 0.5 }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'center', y: 0 } };
  if (a > 1.25) {
    if (type === 'reveal') return { product: { sx: 0, sy: -0.1, size: 0.58 }, col: top(0.86) };
    if (type === 'hero') return { product: { sx: -0.4 * a, sy: -0.06, size: 0.64 }, col: { x: 0.4 * a, align: 'center', maxW: a * 0.92, mode: 'center', y: 0.03 } };
    if (type === 'detail') return { product: { sx: -0.36 * a, sy: 0, size: 0.56 }, col: { x: 0.14 * a, align: 'left', maxW: a * 0.78, mode: 'center', y: 0, scale: 1.25 } };
    // Dökme: bardağın üstünde akan sıvıya yer kalır.
    if (type === 'pour') return { product: { sx: -0.4 * a, sy: -0.2, size: 0.56 }, col: { x: 0.14 * a, align: 'left', maxW: a * 0.78, mode: 'center', y: 0, scale: 1.25 } };
    if (type === 'splash') return { product: { sx: -0.06 * a, sy: -0.34, size: 0.4 }, col: { x: 0.34 * a, align: 'left', maxW: a * 0.6, mode: 'center', y: 0.26, scale: 1.25 } };
    // Püskürtme: başlık solda yandan görünür, sis sağa doğru açılır; yazı sisin altında durur.
    if (type === 'spray') return { product: { sx: -0.44 * a, sy: 0.24, size: 0.5 }, col: { x: 0.12 * a, align: 'left', maxW: a * 0.8, mode: 'center', y: -0.5, scale: 1.25 } };
    return callout ? { product: { sx: -0.36 * a, sy: -0.05, size: 0.6 }, col: { x: 0.12 * a, align: 'left', maxW: a * 0.8, mode: 'center', y: 0, scale: 1.4 } } : { product: { sx: -0.46 * a, sy: -0.05, size: 0.6 }, col: { x: 0.02 * a, align: 'left', maxW: a * 0.9, mode: 'center', y: 0, scale: 1.4 } };
  }
  if (type === 'reveal') return { product: { sx: 0, sy: tall ? -0.12 : -0.16, size: tall ? 0.5 : 0.52 }, col: top(tall ? 0.8 : 0.86) };
  if (type === 'hero') return { product: { sx: 0, sy: tall ? -0.16 : -0.24, size: tall ? 0.5 : 0.48 }, col: top(tall ? 0.8 : 0.88) };
  if (type === 'detail') return { product: { sx: 0, sy: tall ? -0.2 : -0.24, size: tall ? 0.54 : 0.56 }, col: top(tall ? 0.8 : 0.86) };
  // Dökme: sıvı kadrajın üstünden iner; yazı onun önüne geçmesin diye bardağın altındadır.
  if (type === 'pour') return { product: { sx: 0, sy: tall ? 0.02 : 0.08, size: tall ? 0.34 : 0.38 }, col: { x: 0, align: 'center', maxW: a * 1.72, mode: 'under', y: tall ? -0.46 : -0.52 } };
  if (type === 'splash') return { product: { sx: 0.04 * a, sy: tall ? -0.3 : -0.4, size: tall ? 0.46 : 0.42 }, col: top(tall ? 0.8 : 0.86) };
  if (type === 'spray') return { product: { sx: tall ? -0.5 * a : -0.56 * a, sy: tall ? -0.12 : -0.14, size: tall ? 0.34 : 0.42 }, col: top(tall ? 0.8 : 0.86) };
  if (type === 'cta' && !callout) return { product: { sx: 0, sy: -0.3, size: 0.46 }, col: top(tall ? 0.84 : 0.9) };
  return { product: { sx: callout ? -0.2 * a : 0, sy: tall ? -0.24 : -0.32, size: tall ? 0.44 : 0.4 }, col: top(tall ? 0.82 : 0.88) };
}
// Süs şekilleri: aile → geometri adları, yüzey → malzeme ayarları. Bilinmeyen ad derlemede hata verir.
const FAMILY = { mixed: ['ball', 'ring', 'gem', 'pill', 'knot'], balls: ['ball'], rings: ['ring', 'thin', 'ring'], gems: ['gem', 'octa', 'star'], soft: ['ball', 'pill', 'disc'], blocks: ['cube', 'bar', 'disc'], sharp: ['cone', 'octa', 'bar'], loops: ['thin', 'knot', 'ring'], toys: ['cube', 'ball', 'cone', 'ring'], gradient: null, glass: null, lines: null, paper: null };
// null: çağdaş fon süsleri (shapestyles.js); ötekiler havada süzülen cisimlerdir. Şablonun kendi seçimi; yazılmazsa ve şablonsuz reklamda gradient.
const BACKDROP = { 'product-launch': 'glass', sale: 'paper', reel: 'gradient', testimonial: 'glass', event: 'lines', countdown: 'gradient', 'before-after': 'paper', 'logo-sting': 'lines', carousel: 'lines', 'feature-tour': 'gradient', unboxing: 'paper', comparison: 'lines', 'price-drop': 'glass' };
const styleOf = (v) => (typeof v === 'string' ? { family: v } : v ?? {});
const FINISH = { glossy: { roughness: 0.25, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.15 }, matte: { roughness: 0.9, metalness: 0 }, metal: { roughness: 0.28, metalness: 0.9 }, candy: { roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 0.35, thickness: 0.6 } };
const WIPE = 0.9; // önce/sonra silme çizgisinin ekranı geçme süresi (sn)
// Uygulama rozetleri: genel çizimler, hiçbir mağazanın logosu ya da adı değildir.
const BADGES = { phone: ['Get it on your', 'Phone'], tablet: ['Get it on your', 'Tablet'], desktop: ['Get it on your', 'Computer'], web: ['Open it in your', 'Browser'] };
const SWIPE = 0.5; // karusel sayfasının kayarak değişme süresi (sn)
const CALL = 0.8; // tur adımında etiketin belirmesi: telefon dönüşünü bitirdikten sonra (sn)
// Eksik alanlı sahne: yazılan alanlara uyan en yakın sahne türü önerilir.
const FITS = [['stat', (b) => b.value != null], ['quote', (b) => b.quote], ['text', (b) => b.lines], ['countdown', (b) => b.count], ['price', (b) => b.now ?? b.price], ['versus', (b) => b.rows], ['compare', (b) => b.before && b.after], ['detail', (b) => b.part], ['cta', (b) => b.button], ['feature', (b) => b.title || b.body || b.callout]];
const instead = (b) => { const t = FITS.find(([n, ok]) => n !== b.type && ok(b))?.[0]; return t ? `. The fields of this scene fit "type": "${t}"` : ''; };
const list = (v, name, tpl, min, max, like) => { if (!Array.isArray(v) || v.length < min || v.length > max) throw new Error(`Promo: ${tpl} needs "${name}": a list of ${min} to ${max} entries like ${like}`); return v; };
const io = (u) => Easing.inOutCubic(clamp(u));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// Renkler derlemede denetlenir. Marka ve kutu renkleri karıştırılır ve parlaklığı ölçülür (palettes.js → rgb): yalnızca "#rgb" / "#rrggbb".
// Ürün ve ekran renkleri (css: true) three.js'e ve tuvale olduğu gibi gider: rgb(…), hsl(…) ve CSS renk adları da olur.
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const checkColor = (v, at, name, css = false) => {
  if (v == null || (typeof v === 'string' && (HEX.test(v) || (css && (/^(rgb|hsl)a?\([\d\s.,%/a-z-]+\)$/i.test(v) || v.toLowerCase() in THREE.Color.NAMES))))) return;
  throw new Error(`${at}: "${name}" must be a colour like "#ffd23f"${css ? ', "rgb(255, 210, 63)" or a CSS colour name' : ''}, got ${JSON.stringify(v)}`);
};
// "$1,299.00" → 1299, "79,90 €" → 79.9: son ayraç, ardından bir ya da iki rakam geliyorsa ondalıktır.
const amount = (v) => { const m = String(v).replace(/[^\d.,]/g, '').match(/^(.*?)(?:[.,](\d{1,2}))?$/); return m && /\d/.test(m[0]) ? parseFloat(`${m[1].replace(/[.,]/g, '') || 0}.${m[2] ?? 0}`) : NaN; };
// brand.pattern derlemede denetlenir (kurulumu beklemeden): ad, 'aile:ad', sayı (tohum) ya da { use, … }.
function checkPattern(v) {
  const use = isObj(v) ? v.use ?? v.seed ?? 0 : v, makers = PATTERN_FAMILIES.make;
  if (typeof use === 'number' || (typeof use === 'string' && (/^\d+$/.test(use) || use.startsWith('random')))) return;
  if (typeof use !== 'string' || !use) throw new Error(`Promo: brand.pattern must be a pattern name, a number, false or an object like { "use": "memphis", "amount": 0.2 }, got ${JSON.stringify(v)}`);
  const [family, ...rest] = use.split(':'), name = rest.join(':'), icons = (l) => l.split(',').map((k) => k.trim());
  if (!rest.length) {
    if (!makers.includes(use) && !PATTERN_FAMILIES.hero.includes(use) && !PATTERN_FAMILIES.geo.includes(use) && !icons(use).every((k) => PATTERN_FAMILIES.icon.includes(k))) throw new Error(`Promo: unknown brand.pattern "${use}" (known: ${makers.join(', ')}; or "hero:<name>", "geo:<name>", "icon:<phosphor-icon>", or a number)`);
  } else if (!PATTERN_FAMILIES[family]) throw new Error(`Promo: unknown pattern family "${family}" in brand.pattern "${use}" (known: ${Object.keys(PATTERN_FAMILIES).join(', ')})`);
  else if (family === 'icon') { const bad = icons(name).find((k) => !PATTERN_FAMILIES.icon.includes(k)); if (bad != null) throw new Error(`Promo: unknown icon "${bad}" in brand.pattern "${use}" (any Phosphor icon name, e.g. star, heart, leaf, lightning, paw-print)`); }
  else if (!PATTERN_FAMILIES[family].includes(name)) throw new Error(`Promo: unknown brand.pattern "${use}" (known ${family} patterns: ${PATTERN_FAMILIES[family].join(', ')})`);
}

const BUILT_IN = SCHEMA.properties.template.anyOf[0].enum; // kullanıcının TEMPLATES'e eklediği şablon kendi alanlarını okuyabilir
/** Şablonlar: içerik → blok listesi. */
export const TEMPLATES = {
  // Ürün reklamı: açılış → özellikler → fiyat/çağrı.
  'product-launch': (s) => [
    { type: 'hero', title: s.headline ?? s.brand?.name, tagline: s.tagline },
    ...(s.features ?? []).map((f, i) => ({ type: 'feature', kicker: String(i + 1).padStart(2, '0'), ...f })),
    { type: 'cta', ...s.cta },
  ],
  // Instagram reel: kanca cümlesi → maddeler → takip çağrısı. Ürün gerekmez.
  reel: (s) => [
    { type: 'text', kicker: s.kicker, lines: [].concat(s.hook ?? s.headline) },
    ...(s.points ?? []).map((p, i) => ({ type: 'feature', kicker: `${i + 1} / ${s.points.length}`, ...p })),
    { type: 'cta', ...s.cta },
  ],
  // Uygulama tanıtımı: telefon + ekranlar.
  'app-promo': (s) => [
    { type: 'hero', title: s.headline ?? s.brand?.name, tagline: s.tagline, screen: 0 },
    ...(s.features ?? []).map((f, i) => ({ type: 'feature', kicker: f.kicker ?? 'FEATURE', screen: f.screen ?? i + 1, _auto: f.screen == null, ...f })),
    { type: 'cta', ...s.cta, screen: 0 },
  ],
  // Müşteri yorumları: alıntılar → çağrı.
  testimonial: (s) => [
    ...(s.headline ? [{ type: 'text', kicker: s.kicker, lines: [].concat(s.headline) }] : []),
    ...(s.quotes ?? []).map((q) => ({ type: 'quote', stars: 5, ...q })),
    { type: 'cta', ...s.cta },
  ],
  // Etkinlik daveti: afiş → tarih/yer → çağrı.
  event: (s) => [
    { type: 'hero', title: s.headline, tagline: s.tagline },
    { type: 'stat', value: s.date, label: s.place },
    ...(s.lineup ? [{ type: 'feature', kicker: s.lineupTitle ?? 'Line-up', title: [].concat(s.lineup) }] : []),
    { type: 'cta', ...s.cta },
  ],
  // İndirim duyurusu: büyük rakam → ayrıntı → çağrı.
  sale: (s) => [
    { type: 'stat', value: s.discount, label: s.headline },
    ...(s.lines ? [{ type: 'text', kicker: s.kicker, lines: s.lines }] : []),
    { type: 'cta', ...s.cta },
  ],
  // Geri sayım: büyük rakamlar (3 · 2 · 1) vuruşla değişir → ürün → çağrı.
  countdown: (s) => [
    { type: 'countdown', count: s.count ?? 3, kicker: s.kicker, label: s.label, every: s.every },
    { type: 'hero', title: s.headline ?? s.brand?.name, tagline: s.tagline },
    { type: 'cta', ...s.cta },
  ],
  // Önce / sonra: iki durum, aradan geçen bir silme çizgisiyle karşılaştırılır → çağrı.
  'before-after': (s) => [
    ...(s.headline ? [{ type: 'text', kicker: s.kicker, lines: [].concat(s.headline) }] : []),
    { type: 'compare', before: s.before, after: s.after },
    { type: 'cta', screen: s.after?.screen, ...s.cta }, // telefon "sonra" ekranında kalır
  ],
  // Logo jeneriği: 3–5 saniyelik marka imzası; giriş ya da kapanış olarak kullanılır.
  // Logo görseli varsa marka adı yalnızca `headline` yazıldığında eklenir (logoda ad çoğunlukla zaten vardır).
  'logo-sting': (s) => [{ type: 'logo', title: s.headline ?? (s.brand?.logo ? null : s.brand?.name), tagline: s.tagline, for: s.for }],
  // Karusel: 2–8 öğe (görsel, video, ürün ya da yalnızca yazı) sayfa sayfa kayar; altta sayfa noktaları → çağrı.
  carousel: (s) => [
    ...(s.headline ? [{ type: 'text', kicker: s.kicker, lines: [].concat(s.headline) }] : []),
    ...list(s.items, 'items', 'carousel', 2, 8, '{ "image": "shoe.png", "title": "…", "caption": "…" }').map((it) => ({ type: 'slide', for: s.every, ...it })),
    { type: 'cta', ...s.cta },
  ],
  // Uygulama turu: telefon ekranı her adımda değişir, bir etiket ekrandaki yeri gösterir; altta adım çubuğu → çağrı.
  'feature-tour': (s) => {
    const steps = list(s.steps, 'steps', 'feature-tour', 2, 6, '{ "title": "…", "body": "…", "callout": "…", "screen": 0 }'), two = (n) => String(n).padStart(2, '0');
    return [
      ...(s.headline ? [{ type: 'hero', title: s.headline, tagline: s.tagline, screen: steps[0].screen ?? 0 }] : []),
      ...steps.map((st, i) => ({ type: 'step', kicker: `${s.kicker ?? 'Step'} ${two(i + 1)} / ${two(steps.length)}`, screen: i, for: s.every, _auto: st.screen == null, ...st })),
      { type: 'cta', screen: steps.at(-1).screen ?? steps.length - 1, _auto: steps.at(-1).screen == null && s.cta?.screen == null, ...s.cta },
    ];
  },
  // Kutu açılışı: kutu düşer, kapak açılır, ürün ışık ve konfetiyle çıkar → ürünü gösteren etiketli özellikler → çağrı.
  unboxing: (s) => [
    { type: 'unbox', kicker: s.kicker ?? 'Just landed', title: s.headline ?? s.brand?.name, tagline: s.tagline, box: s.box },
    ...(s.features ?? []).map((f, i) => ({ type: 'feature', kicker: String(i + 1).padStart(2, '0'), ...f })),
    { type: 'cta', ...s.cta },
  ],
  // Karşılaştırma ("biz ve ötekiler"): satırlar vuruşla ✓ / ✕ alır, kazanan sütun öne çıkar → sav → çağrı.
  comparison: (s) => [
    { type: 'versus', kicker: s.kicker, title: s.headline, us: s.us, them: s.them, rows: list(s.rows, 'rows', 'comparison', 2, 6, '{ "label": "Free delivery", "us": true, "them": false }'), claim: s.claim, every: s.every },
    { type: 'cta', ...s.cta },
  ],
  // Fiyat düşüşü: eski fiyatın üstü çizilir, rakamlar yeni fiyata döner ve yerine oturur; rozet ve bitiş etiketi → çağrı.
  'price-drop': (s) => [
    { type: 'price', kicker: s.kicker, title: s.headline, was: s.was, now: s.now ?? s.price, label: s.was == null ? s.label : undefined, badge: s.badge, ends: s.ends, timer: s.timer },
    { type: 'cta', ...s.cta },
  ],
  // Fotoğraf stüdyosunda ürün filmi: ışık ürünün üstünden geçer → ad → yakın çekimler (odak bir yerden ötekine kayar) →
  // özellikler → ağır çekimde damla (splash) ya da püskürtülen parfüm sisi (spray) → çağrı. Işık sahnesini kendisi getirir ("stage" ile ayarlanır).
  premium: (s) => [
    { type: 'reveal', kicker: s.kicker },
    { type: 'hero', title: s.headline ?? s.brand?.name, tagline: s.tagline, for: 2.5 },
    ...(s.details ?? []).map((d) => ({ type: 'detail', ...d })),
    ...(s.features ?? []).map((f, i) => ({ type: 'feature', kicker: String(i + 1).padStart(2, '0'), ...f })),
    ...(s.pour === false || s.pour == null ? [] : [{ type: 'pour', ...(isObj(s.pour) ? s.pour : {}) }]),
    ...(s.splash === false || s.splash == null ? [] : [{ type: 'splash', ...(isObj(s.splash) ? s.splash : {}) }]),
    ...(s.spray === false || s.spray == null ? [] : [{ type: 'spray', ...(isObj(s.spray) ? s.spray : {}) }]),
    { type: 'cta', for: 2.6, ...s.cta },
  ],
  // ── Tanıtım filmleri: ürün, kendi ekran görüntüleriyle bir aygıtta durur (`vithree capture`, `vithree new … --from <adres>`) ──
  // Site tanıtımı: tarayıcı penceresi → sayfa boyunca kayma → yaklaşılan özellikler → adresli çağrı.
  'website-launch': (s) => [
    { type: 'hero', kicker: s.kicker, title: s.headline ?? s.brand?.name, tagline: s.tagline, for: 3.8 },
    ...(s.tour === false ? [] : [{ type: 'demo', scroll: { from: 0, to: 1 }, for: 4, ...(isObj(s.tour) ? s.tour : {}) }]),
    ...(s.features ?? []).map((f, i) => ({ type: 'demo', kicker: String(i + 1).padStart(2, '0'), ...f })),
    { type: 'cta', ...s.cta },
  ],
  // Uygulama anlatımı: dizüstü açılır → 2–5 adım (imleç, yaklaşma, yazı) → bir sayı → çağrı.
  'saas-demo': (s) => [
    { type: 'hero', kicker: s.kicker, title: s.headline ?? s.brand?.name, tagline: s.tagline, for: 3.6 },
    ...list(s.steps, 'steps', 'saas-demo', 1, 6, '{ "title": "…", "screens": [0, 1], "cursor": [0.9, 0.1] }').map((st, i, L) => ({ type: 'demo', kicker: `${s.stepLabel ?? 'Step'} ${i + 1} / ${L.length}`, for: s.every, ...st })),
    ...(s.stat ? [{ type: 'stat', ...s.stat }] : []),
    { type: 'cta', ...s.cta },
  ],
  // Uygulama çıkışı: telefon ve tablet yan yana → özellikler (her biri bir aygıtta) → rozetli çağrı.
  'app-launch': (s) => [
    { type: 'hero', kicker: s.kicker, title: s.headline ?? s.brand?.name, tagline: s.tagline, for: 3.6 },
    ...(s.features ?? []).map((f) => ({ type: 'demo', ...f })),
    { type: 'cta', badges: ['phone', 'tablet'], ...s.cta },
  ],
  // Yenilikler: sürüm rozeti → 1–6 madde, her biri ekranın bir yerinde → çağrı.
  changelog: (s) => [
    { type: 'release', version: s.version, title: s.headline ?? "What's new", date: s.date },
    ...list(s.items, 'items', 'changelog', 1, 6, '{ "tag": "New", "title": "…", "zoom": [0.5, 0.2, 0.4, 0.3] }').map(({ tag, ...it }, i, L) => ({ type: 'demo', kicker: [tag, L.length > 1 ? `${i + 1} / ${L.length}` : null].filter(Boolean).join('  ·  '), for: s.every, ...it })),
    { type: 'cta', ...s.cta },
  ],
};

/** "brand": "acme" ya da { "kit": "acme", … } → films/brands/acme.json ile birleştirilir; reklamda yazılan alan kazanır. */
function withBrand(spec) {
  const ref = typeof spec.brand === 'string' ? spec.brand : spec.brand?.kit;
  if (ref == null) return spec;
  if (typeof ref !== 'string' || !ref) throw new Error(`Promo: "brand" must be an object or the name of a kit in films/brands/, got ${JSON.stringify(ref)}`);
  const names = Object.keys(BRANDS).map((k) => k.split('/').pop().replace(/\.json$/, '')), name = String(ref).replace(/\.json$/, '');
  const kit = typeof ref === 'string' ? byTail(BRANDS, `/films/brands/${name}.json`) : null;
  if (!kit || typeof kit !== 'object') throw new Error(`Promo: brand kit ${JSON.stringify(ref)} not found: put it in films/brands/${name}.json (known: ${[...new Set(names)].join(', ') || 'none'})`);
  const { music, design, shapeStyle, $schema, ...k } = kit, own = typeof spec.brand === 'object' ? spec.brand : {};
  const brand = { ...k, ...own };
  delete brand.kit;
  if (k.colors || own.colors) brand.colors = { ...k.colors, ...own.colors };
  const out = { ...spec, brand };
  if (spec.music === undefined && music !== undefined) out.music = music;
  if (spec.design === undefined && design !== undefined) out.design = design;
  if (shapeStyle || spec.shapeStyle) out.shapeStyle = { ...styleOf(shapeStyle), ...styleOf(spec.shapeStyle) };
  return out;
}

// Geri sayım değerleri: 3 → ['3', '2', '1']; dizi olduğu gibi kullanılır (['3', '2', '1', 'GO']).
function countValues(count, i) {
  if (Array.isArray(count) && count.length) return count.map(String);
  if (typeof count === 'string' && count) return [count];
  if (Number.isInteger(count) && count >= 1 && count <= 20) return Array.from({ length: count }, (_, k) => String(count - k));
  throw new Error(`Promo, scene ${i + 1}: "count" must be a whole number from 1 to 20 or a list of values, got ${JSON.stringify(count)}`);
}

/**
 * Blok yerleşimi. Ürün: ekrandaki yeri (sx, sy: yarım ekran yüksekliği birim; size: ekran yüksekliğinin kesri).
 * Yazı sütunu (col): öğeler yukarıdan aşağı akar; 'center' sütunu y çevresinde ortalar, 'top' y'den başlatır.
 */
function layout(type, a, has) {
  const tall = a < 0.9, side = a > 1.25 && has;
  if (type === 'hero') return { product: { sx: 0, sy: tall ? -0.02 : -0.08, size: tall ? 0.4 : a > 1.25 ? 0.56 : 0.48 },
    title: { x: 0, y: tall ? 0.6 : 0.62, size: 0.25, align: 'center', maxW: a * 1.76 }, tagline: { x: 0, y: tall ? -0.6 : -0.78, size: tall ? 0.062 : 0.072, align: 'center', maxW: a * 1.7 } };
  // Kutu açılışı: başlık ve slogan üstte, ürün ortada; kutu aşağıda kalır (bkz. buildUnbox).
  if (type === 'unbox') { const ty = tall ? 0.63 : 0.67; return { product: { sx: 0, sy: tall ? -0.02 : -0.1, size: tall ? 0.36 : a > 1.25 ? 0.44 : 0.4 }, title: { x: 0, y: ty, size: 0.2, align: 'center', maxW: a * 1.7 }, tagline: { x: 0, y: ty - 0.135, size: tall ? 0.058 : 0.064, align: 'center', maxW: a * 1.7 } }; }
  // Logo jeneriği: ürün varsa üstte 3B amblem olur, yazılar altına dizilir.
  if (type === 'logo' && has) return { product: { sx: 0, sy: 0.36, size: 0.3 }, col: { x: 0, align: 'center', maxW: a * 1.6, mode: 'top', y: -0.02 } };
  // Tur adımı: telefon büyük durur; dikey formatlarda etikete yer açmak için biraz yana kayar.
  if (type === 'step' && has) {
    if (side) return { product: { sx: -0.46 * a, sy: 0, size: 0.8 }, col: { x: 0.02 * a, align: 'left', maxW: a * 0.9, mode: 'center', y: 0.03, scale: 1.7 } };
    const size = tall ? 0.46 : 0.4, sy = tall ? 0.34 : 0.46;
    return { product: { sx: 0, sy, size }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'top', y: sy - size - 0.08 } };
  }
  // Ürünsüz özellik (reel şablonunun maddeleri): kadrajı yazı doldurur.
  if (type === 'feature' && !has) return { product: { sx: 0, sy: 0, size: 0 }, col: { x: 0, align: 'center', maxW: a * (tall ? 1.66 : 1.5), mode: 'center', y: 0, scale: tall ? 1.8 : 1.5 } };
  if (type === 'text' || type === 'countdown' || !has) return { product: { sx: 0, sy: 0, size: 0 }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'center', y: 0 } };
  if (side) return { product: { sx: -0.48 * a, sy: 0, size: 0.72 }, col: { x: 0, align: 'left', maxW: a * 0.93, mode: 'center', y: 0, scale: 1.65 } };
  if (type === 'stat') return { product: { sx: 0, sy: -0.46, size: 0.36 }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'center', y: 0.42 } };
  const size = tall ? 0.4 : 0.36, sy = tall ? 0.37 : 0.43;
  return { product: { sx: 0, sy, size }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'top', y: sy - size - 0.1 } };
}

function buttonMesh(text, size, bg, ink, align, face = 'Inter', weight = 900) {
  const c = document.createElement('canvas'), g = context2d(c, true), px = 120; // yazılımsal çizim: sayfa yüklemeleri arasında aynı pikseller (issue #10)
  g.font = `${weight} ${px}px "${face}", Inter, system-ui, sans-serif`;
  const tw = g.measureText(text).width, W = Math.ceil(tw + px * 1.5), H = Math.ceil(px * 1.9);
  c.width = W; c.height = H;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, W, H, H / 2); g.fill();
  g.font = `${weight} ${px}px "${face}", Inter, system-ui, sans-serif`; g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, W / 2, H / 2 + px * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const k = (size * 1.9) / H, geo = new THREE.PlaneGeometry(W * k, H * k);
  geo.translate(align === 'left' ? (W * k) / 2 : 0, 0, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  m.userData.width = W * k;
  Object.assign(m.userData, { lint: { kind: 'button' }, text: String(text), em: size, glyphs: () => { const c2 = document.createElement('canvas'), q = context2d(c2, true); c2.width = W; c2.height = H; q.font = g.font; q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(text, W / 2, H / 2 + px * 0.04); return c2; } }); // vithree lint
  m.renderOrder = 1000;
  return m;
}

// Satır sonu (\n) her yazıda korunur; kalanı `max` harfte sarılır.
const wrapRaw = (text, max) => {
  const out = [];
  for (const para of linesOf(text)) {
    let line = '';
    for (const w of String(para).split(' ')) {
      if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
    }
    if (line) out.push(line);
  }
  return out;
};

const linesOf = (v) => [].concat(v ?? []).flatMap((s) => String(s).split(/\r?\n/)).filter((s) => s.trim());
// Aynı satır sayısıyla daralan sarmalardan satırları en eşit olanı (en uzun − en kısa) seçer.
const evenest = (first, w0, cut, len, step) => {
  const rag = (L) => { const n = L.map(len); return Math.max(...n) - Math.min(...n); };
  let best = first;
  for (let w = w0 - step; first.length > 1 && w > w0 * 0.35; w -= step) { const t = cut(w); if (t.length !== first.length) break; if (rag(t) <= rag(best)) best = t; }
  return best;
};
// Dengeli sarma: en çok `lines` satır (sığmıyorsa satırlar uzar), satırlar olabildiğince eşit uzunlukta; tek sözcük son satırda kalmaz.
const balance = (text, max, lines = 9) => {
  let out = wrapRaw(text, max);
  for (let m = max + 1; out.length > lines && m < 240; m++) out = wrapRaw(text, m);
  return evenest(out, Math.max(...out.map((l) => l.length), 0), (k) => wrapRaw(text, k), (l) => l.length, 1);
};
const wrapText = balance;

/** Reklam için tek tohumdan görünüm: renkler, fon deseni, şekil ailesi ve yüzeyi. */
export function promoDesign(seed) {
  const n = typeof seed === 'number' ? seed : [...String(seed)].reduce((h, ch) => Math.imul(h ^ ch.codePointAt(0), 16777619), 2166136261) >>> 0, R = mulberry32(n * 48271 + 11), pick = (l) => l[Math.floor(R() * l.length)];
  let P = null;
  for (let k = 0; k < 6; k++) { const q = getPalette(Math.floor(R() * 1e6)); if (q.colors.length >= 3 && (!P || q.colors.reduce((a, c) => a + contrast(c, q.background), 0) / q.colors.length > P.colors.reduce((a, c) => a + contrast(c, P.background), 0) / P.colors.length)) P = q; }
  // Fon: paletin en doygun koyu/orta rengi; yazı ona göre açık ya da koyu seçilir.
  const all = [P.background, ...P.colors], base = pick(all.filter((c) => luma(c) < 0.5).concat(all).slice(0, 3)), text = contrast('#ffffff', base) >= contrast('#17131f', base) * 0.8 ? '#ffffff' : '#17131f';
  const rest = all.filter((c) => c !== base), best = [...rest].sort((a, b) => contrast(b, base) - contrast(a, base))[0], accent = best && contrast(best, base) >= 2.4 ? best : text;
  return {
    seed: n, palette: P,
    colors: { bg: [mix(base, '#ffffff', 0.1), mix(base, '#000000', 0.22)], accent, text, glow: mix(base, '#ffffff', 0.6), shapes: rest.slice(0, 4), buttonText: contrast(accent, text) > 2.2 ? text : luma(accent) > 0.5 ? '#17131f' : '#ffffff' },
    pattern: R() < 0.8 ? { use: Math.floor(R() * 1e6), color: text, amount: 0.07 + R() * 0.09, tiles: pick([3, 4, 5, 6]) } : null,
    shapes: { family: pick(['mixed', 'balls', 'rings', 'gems', 'soft', 'blocks', 'sharp', 'loops', 'toys']), finish: pick(['glossy', 'glossy', 'matte', 'metal', 'candy']), ...(R() < 0.75 && { family: pick(BACKDROP_STYLES), finish: undefined }) },
  };
}

export function promo(spec) {
  checkFields(spec, SCHEMA, 'promo', { js: true, own: !!spec?.template && !BUILT_IN.includes(spec.template) }); // yazım yanlışı olan alan sessizce atlanmaz (JavaScript'ten yazılan reklam da)
  spec = withBrand(spec);
  if (spec.format && !FORMATS[spec.format] && !spec.size) throw new Error(`Promo: unknown format "${spec.format}" (known: ${Object.keys(FORMATS).join(', ')})`);
  const [width, height] = spec.size ?? FORMATS[spec.format ?? 'wide'] ?? FORMATS.wide, fps = spec.fps ?? 30, aspect = width / height;
  const make = spec.scenes ? () => spec.scenes : TEMPLATES[spec.template ?? 'product-launch'];
  if (!make) throw new Error(`Promo: unknown template "${spec.template}" (known: ${Object.keys(TEMPLATES).join(', ')})`);
  if (spec.brand != null && !isObj(spec.brand)) throw new Error(`Promo: "brand" must be an object or the name of a kit in films/brands/, got ${JSON.stringify(spec.brand)}`);
  if (spec.brand?.pattern != null && spec.brand.pattern !== false) checkPattern(spec.brand.pattern);
  if (spec.brand?.colors != null && !isObj(spec.brand.colors)) throw new Error(`Promo: brand.colors must be an object like { "bg": ["#1b1140", "#3b1d8f"], "accent": "#ffd23f" }, got ${JSON.stringify(spec.brand.colors)}`);
  if (spec.brand?.colors) {
    const bc = spec.brand.colors, at = 'Promo, brand';
    if (Array.isArray(bc.bg) ? bc.bg.length !== 2 : bc.bg != null && typeof bc.bg !== 'string') throw new Error(`${at}: "colors.bg" must be one colour or two like ["#1b1140", "#3b1d8f"] (top, bottom), got ${JSON.stringify(bc.bg)}`);
    [].concat(bc.bg ?? []).forEach((c) => checkColor(c, at, 'colors.bg'));
    for (const k of ['accent', 'text', 'glow', 'buttonText']) checkColor(bc[k], at, `colors.${k}`);
    if (bc.shapes != null && (!Array.isArray(bc.shapes) || !bc.shapes.length)) throw new Error(`${at}: "colors.shapes" must be a list of colours like ["#ffb561", "#6f8cff"], got ${JSON.stringify(bc.shapes)}`);
    (bc.shapes ?? []).forEach((c) => checkColor(c, at, 'colors.shapes'));
  }
  if (isObj(spec.brand?.pattern)) checkColor(spec.brand.pattern.color, 'Promo, brand', 'pattern.color', true);
  const skills = skillOptions(spec.skills, { names: ['product', 'ground', 'sculpture', 'model'] });
  const music = spec.music === false ? null : typeof spec.music === 'string' ? { style: spec.music } : spec.music ?? { style: 'upbeat' };
  // Müzik erkenden denetlenir: bilinmeyen tarz sessizce varsayılana düşmesin, eksik dosya render'ı beklemesin.
  if (music?.file != null) { if (typeof music.file !== 'string' || !byTail(MUSIC_FILES, `/films/music/${music.file}`)) throw new Error(`Promo: films/music/${music.file} not found`); }
  else if (music?.style != null && !MUSIC_STYLES.includes(music.style)) throw new Error(`Promo: unknown music style ${JSON.stringify(music.style)} (known: ${MUSIC_STYLES.join(', ')}; or false for silence, or { "file": "<track in films/music/>" })`);
  const bpm = music?.bpm ?? 118, beat = 60 / bpm;
  // Blok süreleri vuruşa yuvarlanır: kesmeler müziğe oturur.
  let t = 0, slides = 0, steps = 0;
  // Ürün tanımı erkenden denetlenir: tür ve dosyalar (kurulum beklenmeden, sahne numarasıyla).
  const fileOf = (name, at, what) => { if (typeof name !== 'string' || !name) throw new Error(`${at}: "${what}" must be a file name in films/assets/, got ${JSON.stringify(name)}`); if (!/^(https?:|\/|data:)/.test(name) && !byTail(ASSETS, `/films/assets/${name}`)) throw new Error(`${at}: films/assets/${name} not found`); };
  const checkScreen = (s, at) => { if (!s || typeof s !== 'object') throw new Error(`${at}: a screen must be an object like { "title": "…", "value": "…" }, { "image": "…" } or { "video": "…" }`); if (s.video != null) fileOf(s.video, at, 'video'); else if (s.image != null) fileOf(s.image, at, 'image'); for (const k of ['bg', 'accent', 'accent2']) checkColor(s[k], at, k, true); if (s.scroll != null) checkScroll(s.scroll, at); return s; };
  const checkProduct = (p0, at) => {
    let p = p0;
    const kind = p.kind ?? (p.video ? 'video' : p.image ? 'image' : 'can');
    if (!PRODUCT_KINDS.includes(kind)) throw new Error(`${at}: unknown product kind "${kind}" (known: ${PRODUCT_KINDS.join(', ')})`);
    if (kind === 'video' && p.video == null) throw new Error(`${at}: a "video" product needs "video": a file in films/assets/`);
    if (kind === 'model' && p.shape != null) { if (typeof p.shape !== 'string' || !p.shape.trim()) throw new Error(`${at}: "shape" must be a Sculta script like "body = cyl(0.03, 0.1)", or a .sculta file in films/assets/, got ${JSON.stringify(p.shape)}`); if (p.url != null) throw new Error(`${at}: a "model" product takes "url" (a .glb file) or "shape" (a script), not both`); if (isShapeFile(p.shape)) fileOf(p.shape.trim(), at, 'shape'); }
    else if (kind === 'model' && (typeof p.url !== 'string' || !p.url.trim())) throw new Error(`${at}: a "model" product needs "url": the address of a .glb or .gltf file, like "/models/shoe.glb" (a file in public/models/), or "shape": a script that builds it, got ${JSON.stringify(p.url)}`);
    for (const k of ['color', 'accent', 'ink', 'liquid', 'shade']) checkColor(p[k], at, k, true);
    if (typeof p.glow !== 'boolean') checkColor(p.glow, at, 'glow', true);
    // Gerçek malzemeli ürünlerin seçenekleri: cam rengi, kapak metali, buğu, kabarcık, buz, doluluk.
    if (typeof p.glass !== 'boolean') checkColor(p.glass, at, 'glass', true);
    if (p.cap != null && !(p.cap in CAP_METALS)) { try { checkColor(p.cap, at, 'cap', true); } catch { throw new Error(`${at}: "cap" must be a metal (${Object.keys(CAP_METALS).join(', ')}) or a colour like "#d8c08a", got ${JSON.stringify(p.cap)}`); } }
    for (const k of ['condensation', 'bubbles', 'steam']) if (p[k] != null && typeof p[k] !== 'boolean') throw new Error(`${at}: "${k}" must be true or false, got ${JSON.stringify(p[k])}`);
    if (p.ice != null && typeof p.ice !== 'boolean' && !(Number.isInteger(p.ice) && p.ice >= 0 && p.ice <= 5)) throw new Error(`${at}: "ice" must be true, false or a number of cubes from 0 to 5, got ${JSON.stringify(p.ice)}`);
    if (p.garnish != null) {
      const known = GARNISHES.join(', ');
      p = { ...p, garnish: p.garnish === false ? [] : [].concat(p.garnish).map((g) => { const o = isObj(g) ? g : { kind: g }; if (!GARNISHES.includes(o.kind) || Object.keys(o).some((k) => k !== 'kind' && k !== 'cut')) throw new Error(`${at}: "garnish" must be one or more of ${known}, or { "kind": "orange", "cut": "slice" }, got ${JSON.stringify(g)}`); if (o.cut != null && !CITRUS_CUTS.includes(o.cut)) throw new Error(`${at}: "garnish.cut" must be ${CITRUS_CUTS.map((c) => `"${c}"`).join(' or ')}, got ${JSON.stringify(o.cut)}`); return { kind: o.kind, cut: o.cut ?? 'wheel' }; }) };
      if (p.garnish.length > 3) throw new Error(`${at}: "garnish" takes at most 3 pieces, got ${p.garnish.length}`);
    }
    if (p.print != null && !(p.print in PRINTS)) { try { checkColor(p.print, at, 'print', true); } catch { throw new Error(`${at}: "print" must be ${Object.keys(PRINTS).map((k) => `"${k}"`).join(', ')} or a colour like "#ffffff", got ${JSON.stringify(p.print)}`); } }
    if ((p.garnish?.length || p.print != null) && kind !== 'tumbler') throw new Error(`${at}: "${p.print != null ? 'print' : 'garnish'}" is for a "tumbler", not a "${kind}"${p.print != null ? ' (a printed name on other products is "label")' : ''}`);
    if (p.fill != null && !(typeof p.fill === 'number' && p.fill >= 0 && p.fill <= 1)) throw new Error(`${at}: "fill" must be a number from 0 (empty) to 1 (full), got ${JSON.stringify(p.fill)}`);
    // twist: rujun ne kadar çıktığı · open: kulaklık kutusunun kapağı
    for (const [k, lo, hi] of [['twist', 'in', 'fully out'], ['open', 'closed', 'wide open']]) if (p[k] != null && !(typeof p[k] === 'number' && p[k] >= 0 && p[k] <= 1)) throw new Error(`${at}: "${k}" must be a number from 0 (${lo}) to 1 (${hi}), got ${JSON.stringify(p[k])}`);
    if (p.video != null) fileOf(p.video, at, 'video');
    if (p.image != null) fileOf(p.image, at, 'image');
    if (p.screens != null && !Array.isArray(p.screens)) throw new Error(`${at}: "screens" must be a list`);
    (p.screens ?? []).forEach((s, j) => checkScreen(s, `${at}, screen ${j + 1}`));
    // Telefonda ürünün kendi "video" / "image" alanı tek ekran demektir.
    // Yandaki ikinci aygıt: "beside": { "kind": "tablet", "screens": […] }.
    if (p.beside != null) {
      if (!DEVICE_KINDS.includes(kind) || !isObj(p.beside) || !DEVICE_KINDS.includes(p.beside.kind) || p.beside.kind === kind) throw new Error(`${at}: "beside" is a second, different device next to a ${DEVICE_KINDS.join(', ')}, like { "kind": "tablet", "screens": [{ "image": "…" }] }, got ${JSON.stringify(p.beside)}`);
      p = { ...p, beside: checkProduct(p.beside, `${at}, beside`) };
    }
    if (p.theme != null && p.theme !== 'light' && p.theme !== 'dark') throw new Error(`${at}: "theme" must be "light" or "dark", got ${JSON.stringify(p.theme)}`);
    if (DEVICE_KINDS.includes(kind) && !p.screens?.length && (p.video != null || p.image != null)) return { ...p, kind, screens: [{ video: p.video, image: p.image, loop: p.loop }] };
    return { ...p, kind };
  };
  // Logo: dosya adı ya da { file, animate }. Buradan sonra brand.logo hep dosya adıdır; canlandırma ayrı durur.
  const logoOf = (v, at) => { if (!isObj(v)) return { file: v, move: null }; if (v.animate != null && !LOGO_MOVES.includes(v.animate)) throw new Error(`${at}: unknown "logo.animate" ${JSON.stringify(v.animate)} (known: ${LOGO_MOVES.join(', ')})`); return { file: v.file ?? null, move: v.animate ?? null }; }, brandLogo = logoOf(spec.brand?.logo, 'Promo, brand');
  if (isObj(spec.brand?.logo)) { if (!brandLogo.file) throw new Error('Promo, brand: "logo" needs "file": an image in films/assets/, like { "file": "logo.svg", "animate": "draw" }'); spec = { ...spec, brand: { ...spec.brand, logo: brandLogo.file } }; }
  if (spec.brand?.logo != null) fileOf(spec.brand.logo, 'Promo, brand', 'logo');
  if (spec.enter != null && !ENTERS.includes(spec.enter)) throw new Error(`Promo: unknown enter ${JSON.stringify(spec.enter)} (known: ${ENTERS.join(', ')})`);
  const blocks = make(spec).filter(Boolean).map((b, i) => {
    // Tür burada denetlenir: elle yazılan sahneler ve TEMPLATES'e sonradan eklenen şablonlar için de.
    if (!SCENE_TYPES.includes(b.type)) throw new Error(`Promo, scene ${i + 1}: unknown type "${b.type}" (known: ${SCENE_TYPES.join(', ')})`);
    let secs = b.for ?? DUR[b.type] ?? 2.6;
    const extra = {}, at = `Promo, scene ${i + 1}`, beats = (v, min = 1) => Math.max(min, Math.round(v / beat)) * beat;
    if (b.type === 'countdown') {
      // Her rakam tam vuruş sürer; blok, rakam sayısı kadar uzar.
      extra.values = countValues(b.count ?? 3, i);
      extra.per = Math.max(1, Math.round((b.every ?? (b.for != null ? b.for / extra.values.length : 1)) / beat)) * beat;
      secs = extra.values.length * extra.per;
    }
    if (b.type === 'compare') {
      for (const k of ['before', 'after']) if (!b[k] || typeof b[k] !== 'object') throw new Error(`Promo, scene ${i + 1}: compare needs "before" and "after", each like { "title": "…", "body": "…" }${instead(b)}`);
      if (!b.before.image !== !b.after.image) throw new Error(`Promo, scene ${i + 1}: compare needs an image on both sides: "${b.before.image ? 'after' : 'before'}.image" is missing`);
      for (const k of ['before', 'after']) if (b[k].image) fileOf(b[k].image, at, `${k}.image`);
    }
    if (b.type === 'logo' && b.logo != null) { const L = logoOf(b.logo, at); if (L.file) fileOf(L.file, at, 'logo'); else if (!spec.brand?.logo) throw new Error(`${at}: "logo.animate" needs an image: write "logo": { "file": "logo.svg", "animate": … } or brand.logo`); b = { ...b, logo: L.file ?? undefined, move: L.move }; }
    if (b.enter != null && !ENTERS.includes(b.enter)) throw new Error(`${at}: unknown enter ${JSON.stringify(b.enter)} (known: ${ENTERS.join(', ')})`);
    if (b.type === 'unbox') {
      if (b.box != null && !isObj(b.box)) throw new Error(`${at}: "box" must be an object like { "color": "#f5f2ec", "label": "…" }, got ${JSON.stringify(b.box)}`);
      for (const k of ['color', 'accent', 'lid', 'ink']) checkColor(b.box?.[k], at, `box.${k}`);
      // Kapak bir vuruşta açılır; sonrasında ürünün yerine oturması için en az 2,4 sn kalır.
      extra.open = beats(1.5, 2);
      secs = Math.max(secs, extra.open + 2.4);
    }
    if (b.type === 'versus') {
      if (!Array.isArray(b.rows) || b.rows.length < 2 || b.rows.length > 6) throw new Error(`${at}: versus needs "rows": a list of 2 to 6 entries like { "label": "Free delivery", "us": true, "them": false }${instead(b)}`);
      const cell = (v, j, k) => { if (typeof v !== 'boolean' && (typeof v !== 'string' || !v)) throw new Error(`${at}, row ${j + 1}: "${k}" must be true, false or a short text like "2 days", got ${JSON.stringify(v)}`); return v; };
      extra.rows = b.rows.map((r, j) => { if (!isObj(r) || typeof r.label !== 'string' || !r.label) throw new Error(`${at}, row ${j + 1}: a row needs a "label", like { "label": "Free delivery", "us": true, "them": false }`); return { label: r.label, us: cell(r.us ?? true, j, 'us'), them: cell(r.them ?? false, j, 'them') }; });
      const side = (k, d) => { const v = b[k]; if (v != null && typeof v !== 'string' && !isObj(v)) throw new Error(`${at}: "${k}" must be a name or an object like { "name": "…" }, got ${JSON.stringify(v)}`); return String((isObj(v) ? v.name : v) ?? d); };
      extra.usName = side('us', spec.brand?.name ?? 'Us'); extra.themName = side('them', 'Others');
      // Her satır `every` saniye (varsayılan iki vuruş): ilk vuruşta bizim işaret, ikincide ötekinin. Sonra kazanan öne çıkar.
      extra.per = beats(b.every ?? 2 * beat); extra.lead = 2 * beat; extra.win = extra.lead + extra.rows.length * extra.per;
      secs = Math.max(b.for ?? 0, extra.win + (b.for != null ? 2 : 4) * beat);
    }
    if (b.type === 'price') {
      // Yalın fiyat: "price" ya da "was" olmadan "now".
      if (b.price != null && b.now == null) b = { ...b, now: b.price };
      const money = (v) => (typeof v === 'string' || typeof v === 'number') && /\d/.test(String(v));
      if (!money(b.now)) throw new Error(`${at}: price needs "price", like "$4.50" (or "was" and "now" for a price that drops), got ${JSON.stringify(b.now ?? null)}${instead(b)}`);
      if (b.was != null && !money(b.was)) throw new Error(`${at}: "was" must be the old price, like "$129", got ${JSON.stringify(b.was)}`);
      if (b.timer != null && (typeof b.timer !== 'string' || !/^\d{1,2}(:[0-5]\d){1,2}$/.test(b.timer))) throw new Error(`${at}: "timer" must be a clock like "11:59:59" or "09:59", got ${JSON.stringify(b.timer)}`);
      if (b.badge != null && b.badge !== false && typeof b.badge !== 'string') throw new Error(`${at}: "badge" must be a short text like "-40%" or false, got ${JSON.stringify(b.badge)}`);
      extra.was = b.was == null ? null : String(b.was); extra.now = String(b.now); if (b.was == null) extra.label = b.label ?? b.body;
      // Rozet yazılmamışsa iki fiyattan hesaplanır.
      const w = b.was == null ? 0 : amount(b.was), n = amount(b.now);
      extra.badge = b.badge === false ? null : b.badge ?? (w > n && n >= 0 ? `-${Math.round((1 - n / w) * 100)}%` : null);
      // Çizgi, dönüşün başı ve rakamın yerine oturması vuruşlara denk gelir.
      extra.strike = beats(1); extra.roll = extra.strike + beats(0.5); extra.land = extra.roll + beats(1.5, 2);
      if (b.was == null) { extra.strike = extra.roll = 0; extra.land = beats(0.5); secs = b.for ?? 3.2; }
      secs = Math.max(secs, extra.land + 2);
    }
    if (b.type === 'slide') {
      // Sayfanın görseli: image / video / product; hiçbiri yoksa yalnızca yazı.
      const media = b.product ?? (b.video ? { kind: 'video', video: b.video, loop: b.loop } : b.image ? { kind: 'image', image: b.image, cutout: b.cutout, shadow: b.shadow, glow: b.glow } : null);
      if (media != null && typeof media !== 'object') throw new Error(`${at}: "product" must be an object like { "kind": "can", "label": "…" }`);
      if (!media && !b.title && !(b.caption ?? b.body)) throw new Error(`${at}: slide needs at least one of "image", "video", "product", "title", "caption"`);
      if (media) extra.media = checkProduct(media, at);
      extra.body = b.caption ?? b.body;
    }
    if (b.type === 'release' && (b.version == null || b.version === '')) throw new Error(`${at}: release needs a "version", like "v2.0"`);
    if (b.type === 'cta' && b.badges != null) { if (!Array.isArray(b.badges) || !b.badges.length || b.badges.length > 3 || !b.badges.every((v) => BADGES[isObj(v) ? v.icon : v])) throw new Error(`${at}: "badges" must be a list of 1 to 3 of ${Object.keys(BADGES).map((k) => `"${k}"`).join(', ')}, or { "icon": "phone", "small": "Get it on your", "label": "Phone" }, got ${JSON.stringify(b.badges)}`); }
    if (b.type === 'step' && !b.title && !b.callout) throw new Error(`${at}: step needs a "title" or a "callout"`);
    if (b.type === 'detail') {
      for (const k of ['part', 'from']) if ((k === 'part' || b[k] != null) && (typeof b[k] !== 'string' || !b[k])) throw new Error(`${at}: detail needs "part": the place on the product to look at, like "cap" or "label"${k === 'from' ? '; "from" is the place the focus starts on' : ''}, got ${JSON.stringify(b[k])}`);
      extra.body = b.body ?? b.caption;
    }
    // Damla, sahnenin ilk vuruşlarından birinde zemine değer; sonrasında tacın yükselip çözülmesi için en az 1,7 sn kalır.
    if (b.type === 'pour') {
      if (!PRODUCT_POUR.includes(spec.product?.kind)) throw new Error(`${at}: a "pour" scene fills a glass: it needs "product": { "kind": "tumbler" }, got ${JSON.stringify(spec.product?.kind ?? null)}`);
      if (spec.product.fill === 0) throw new Error(`${at}: a "pour" scene fills the glass up to "fill"; 0 leaves it empty`);
      extra.hit = beats(0.6); secs = Math.max(secs, extra.hit + 2.4); extra.body = b.body ?? b.caption;
    }
    if (b.type === 'splash') { extra.hit = beats(0.6); secs = Math.max(secs, extra.hit + 1.7); }
    // Başlığa bir vuruşta basılır; sisin açılıp seyrelmesi için sonrasında en az 1,6 sn kalır.
    if (b.type === 'spray') { extra.hit = beats(0.5); secs = Math.max(secs, extra.hit + 1.6); }
    if (b.type === 'step' || (['feature', 'demo'].includes(b.type) && b.callout != null)) {
      // Etiketin hedefi: [x, y] ya da (ışık sahnesinde) ürünün adlandırılmış bir yeri; adın kendisi ürün belli olunca denetlenir.
      if (b.at != null && !(b.type === 'feature' && typeof b.at === 'string' && b.at) && !(Array.isArray(b.at) && b.at.length === 2 && b.at.every((v) => typeof v === 'number' && v >= 0 && v <= 1))) throw new Error(`${at}: "at" must be [x, y] on the screen, each from 0 to 1 (0, 0 is the top-left corner), got ${JSON.stringify(b.at)}`);
      if (b.side != null && b.side !== 'left' && b.side !== 'right') throw new Error(`${at}: "side" must be "left" or "right", got ${JSON.stringify(b.side)}`);
      // Adımın ekranı doğrudan yazılabilir: "video" / "image" ya da "screen": { … }.
      if (b.type === 'step' && (b.video || b.image)) extra.screen = { video: b.video, image: b.image, loop: b.loop };
      extra.at = b.at ?? (b.type === 'demo' && b.zoom ? [b.zoom[0] + b.zoom[2] / 2, b.zoom[1] + b.zoom[3] / 2] : b.type !== 'step' ? [0.5, 0.36] : [[0.5, 0.23], [0.5, 0.47], [0.5, 0.66]][steps % 3]);
      if (b.type === 'step') extra.index = steps++;
    }
    if (b.type === 'slide') extra.index = slides++;
    // Marka kitindeki adres, kendi "handle"ı olmayan çağrı sahnesine yazılır.
    if (b.type === 'cta' && b.handle === undefined && (spec.brand?.handle ?? spec.brand?.url)) extra.handle = spec.brand.handle ?? spec.brand.url;
    const n = Math.max(2, Math.round(secs / beat)), dur = n * beat, blk = { ...b, ...extra, t0: t, t1: t + dur };
    if (b.type === 'demo') Object.assign(blk, timeDemo(b, { at, t0: t, dur, beat, count: b.screens?.length ?? 1 }));
    // Silme çizgisi bloğun ortasındaki vuruşta başlar.
    if (b.type === 'compare') blk.tw = t + clamp(Math.round(n * (b.at ?? 0.5)), 1, n - 1) * beat;
    t += dur;
    return blk;
  });
  const duration = t + 0.4, durationInFrames = Math.ceil(duration * fps);
  // Ürün: tur adımları ürün verilmemişse bir telefon getirir. Telefonda sahnelerin içine yazılan ekranlar
  // ("screen": { … }) ve ürünün kendi "video" / "image" alanı ekran listesine eklenir.
  let prod = spec.product ? checkProduct(spec.product, 'Promo, product') : steps ? { kind: 'phone' } : null;
  // Aygıtlı film (DV): dizüstü, tablet, monitör, tarayıcı ya da "demo" sahnesi olan telefon. Aygıt dönmez; kamera ekranın yerlerine gider.
  const demoAt = blocks.findIndex((b) => b.type === 'demo'), DV = !!prod && DEVICE_KINDS.includes(prod.kind) && (prod.kind !== 'phone' || !!prod.beside || demoAt >= 0 || blocks.every((b) => PHONE_FILM.includes(b.type)));
  if (demoAt >= 0 && !DV) throw new Error(`Promo, scene ${demoAt + 1}: a "demo" scene shows your product on a device: add "product": { "kind": "browser", "screens": [{ "image": "…" }] } (devices: ${DEVICE_KINDS.join(', ')})${prod ? `; this ad has a "${prod.kind}"` : ''}`);
  if (DV) {
    const kinds = [prod.kind, prod.beside?.kind].filter(Boolean), lists = new Map(kinds.map((k, j) => [k, [...((j ? prod.beside : prod).screens ?? [])]]));
    blocks.forEach((b, i) => {
      const at = `Promo, scene ${i + 1}`;
      if (!DEVICE_SCENES.includes(b.type)) throw new Error(`${at}: a "${b.type}" scene cannot be shown with a ${prod.kind} (scenes for devices: ${DEVICE_SCENES.join(', ')})`);
      if (b.device != null && !kinds.includes(b.device)) throw new Error(`${at}: "device" is ${JSON.stringify(b.device)}, but this ad shows ${kinds.join(' and ')}`);
      const L = lists.get(b.device ?? prod.kind), index = (v, name) => {
        if (isObj(v)) { L.push(checkScreen(v, at)); return L.length - 1; }
        const n = Math.max(1, L.length); if (!Number.isInteger(v) || v < 0 || v >= n) throw new Error(`${at}: "${name}" is ${JSON.stringify(v)}, but the ${b.device ?? prod.kind} has ${n} screen${n > 1 ? 's' : ''} (${n > 1 ? `0 to ${n - 1}` : 'only 0'}; the first is 0)`);
        return v;
      };
      if (b._auto && typeof b.screen === 'number') b.screen = clamp(b.screen, 0, Math.max(0, L.length - 1));
      if (b.type === 'compare') for (const k of ['before', 'after']) if (b[k].screen != null) b[k].screen = index(b[k].screen, `${k}.screen`);
      if (b.screens != null) { if (!Array.isArray(b.screens) || !b.screens.length) throw new Error(`${at}: "screens" must be a list of screens, like [0, 1]`); b.shown = b.screens.map((v) => index(v, 'screens')); } else if (b.screen != null) b.screen = index(b.screen, 'screen');
    });
    prod = { ...prod, screens: lists.get(prod.kind), ...(prod.beside ? { beside: { ...prod.beside, screens: lists.get(prod.beside.kind) } } : {}) };
  } else if (prod && prod.kind === 'phone') {
    const screens = [...(prod.screens ?? [])];
    blocks.forEach((b, i) => { if (b.screen && typeof b.screen === 'object') { screens.push(checkScreen(b.screen, `Promo, scene ${i + 1}`)); b.screen = screens.length - 1; } });
    prod = { ...prod, screens };
    // Ekran numarası: şablonun kendi verdiği numara (_auto) ekran sayısına sığdırılır; elle yazılan, olmayan bir ekranı gösteriyorsa hatadır.
    const ns = Math.max(1, screens.length), range = ns > 1 ? `0 to ${ns - 1}` : 'only 0';
    const checkIndex = (v, i, name) => { if (v != null && typeof v !== 'object' && (!Number.isInteger(v) || v < 0 || v >= ns)) throw new Error(`Promo, scene ${i + 1}: "${name}" is ${JSON.stringify(v)}, but the phone has ${ns} screen${ns > 1 ? 's' : ''} (${range}; the first is 0)`); };
    blocks.forEach((b, i) => {
      if (b._auto && typeof b.screen === 'number') b.screen = clamp(b.screen, 0, ns - 1);
      checkIndex(b.screen, i, 'screen');
      if (b.type === 'compare') for (const k of ['before', 'after']) checkIndex(b[k].screen, i, `${k}.screen`);
    });
  } else blocks.forEach((b, i) => { if (b.type === 'step' && b.screen && typeof b.screen === 'object') throw new Error(`Promo, scene ${i + 1}: a step with its own screen ("video", "image" or "screen": { … }) needs a phone product, got "${prod.kind}"`); });
  for (const b of blocks) delete b._auto;
  blocks.forEach((b, i) => { if (b.type === 'feature' && b.callout != null && !prod) throw new Error(`Promo, scene ${i + 1}: a "callout" points at the product, and this ad has none: add a "product" or remove the callout`); });
  blocks.forEach((b, i) => { if (b.type === 'unbox' && !prod) throw new Error(`Promo, scene ${i + 1}: unbox needs a "product" to take out of the box, like "product": { "kind": "watch" }`); });
  // Işık sahnesi: "stage" ile açılır; detail, splash, spray ve reveal sahneleri de onu getirir ("stage": false ile birlikte yazılamazlar).
  const stageOnly = blocks.findIndex((b) => STAGE_ONLY.includes(b.type));
  if (spec.stage === false && stageOnly >= 0) throw new Error(`Promo, scene ${stageOnly + 1}: a "${blocks[stageOnly].type}" scene is shot on the stage, and this ad has "stage": false`);
  const ST = spec.stage != null && spec.stage !== false ? checkStage(spec.stage) : stageOnly >= 0 ? checkStage(true) : null;
  // Saydam fon: reklam başka bir görüntünün üstüne konur (alt bant, logo, ürün). Fon düzlemi ve içine çizilen süsler yoktur; yüzen şekiller kalır.
  if (spec.background != null && spec.background !== 'transparent') throw new Error(`Promo: "background" is ${JSON.stringify(spec.background)}; the only value is "transparent" (the ad is rendered with a see-through background, as webm or mov). Colours of the background are "brand": { "colors": { "bg": … } }`);
  const clear = spec.background === 'transparent';
  if (clear && ST) throw new Error(`Promo${stageOnly >= 0 ? `, scene ${stageOnly + 1}` : ''}: a light stage has a floor and a backdrop, so it cannot be "background": "transparent"; leave one of the two out`);
  if (ST) {
    if (!prod) throw new Error(`Promo${stageOnly >= 0 ? `, scene ${stageOnly + 1}` : ''}: the stage needs a "product" to light, like "product": { "kind": "perfume" }`);
    const parts = [...(PRODUCT_PARTS[prod.kind] ?? []), ...PRODUCT_ANY_PART];
    blocks.forEach((b, i) => {
      if (!STAGE_SCENES.includes(b.type)) throw new Error(`Promo, scene ${i + 1}: a "${b.type}" scene cannot be shot on the stage (scenes for the stage: ${STAGE_SCENES.join(', ')}); change the scene or remove "stage"`);
      if (b.type === 'spray' && !PRODUCT_SPRAY.includes(prod.kind)) throw new Error(`Promo, scene ${i + 1}: a "spray" scene needs a product with an atomiser (${PRODUCT_SPRAY.join(', ')}), got "${prod.kind}"; use "splash" for a drop of liquid`);
      for (const k of b.type === 'detail' ? ['part', 'from'] : typeof b.at === 'string' ? ['at'] : []) if (b[k] != null && !parts.includes(b[k])) throw new Error(`Promo, scene ${i + 1}: unknown ${k === 'at' ? 'place' : k} "${b[k]}" on a ${prod.kind} (known: ${parts.join(', ')})`);
    });
    if (DV) blocks.forEach((b, i) => { if (STAGE_ONLY.includes(b.type)) throw new Error(`Promo, scene ${i + 1}: a "${b.type}" scene is for objects, not for a ${prod.kind}; use "demo" to move in on a part of the screen`); });
  } else blocks.forEach((b, i) => { if (typeof b.at === 'string') throw new Error(`Promo, scene ${i + 1}: "at": "${b.at}" names a place on the product, which needs the stage: add "stage": "softbox", or write [x, y]`); });
  // Kayma: karusel sayfaları ve onlardan sonra gelen blok sağdan girer; sayfalar sola çıkar.
  blocks.forEach((b, i) => {
    const prev = blocks[i - 1];
    b.swipeIn = i > 0 && (b.type === 'slide' || prev.type === 'slide') && !['compare', 'countdown', 'logo'].includes(b.type);
    b.swipeOut = b.type === 'slide' && i < blocks.length - 1 && !['compare', 'countdown', 'logo'].includes(blocks[i + 1].type);
  });
  // "design": tek tohumdan marka görünümü: palet, fon deseni, yazı karakteri, süs şekillerinin ailesi ve yüzeyi.
  // brand.colors, brand.pattern, brand.typeface ve shapeStyle ile elle yazılan her şey tasarımı ezer.
  const PD = spec.design != null && spec.design !== false ? promoDesign(spec.design) : null;
  const C = { bg: ['#1b1140', '#3b1d8f'], accent: '#ffd23f', text: '#ffffff', shapes: null, ...PD?.colors, ...(spec.brand?.colors ?? {}) };
  const brandPattern = spec.brand?.pattern ?? PD?.pattern, shapeStyle = { ...PD?.shapes, ...styleOf(spec.shapeStyle) };
  // Sayı ("shapes": 8) ya da yalnız bir yüzey yazan, süzülen cisimleri ister.
  shapeStyle.family ??= typeof spec.shapes === 'number' || shapeStyle.finish ? 'mixed' : !spec.scenes && BACKDROP[spec.template ?? 'product-launch'] || 'gradient';
  if (typeof spec.shapes === 'number' && BACKDROP_STYLES.includes(shapeStyle.family) && !styleOf(spec.shapeStyle).family) shapeStyle.family = 'mixed';
  if (!(shapeStyle.family in FAMILY)) throw new Error(`Promo: unknown shape family "${shapeStyle.family}" (known: ${Object.keys(FAMILY).join(', ')})`);
  if (shapeStyle.finish != null && !FINISH[shapeStyle.finish]) throw new Error(`Promo: unknown shape finish "${shapeStyle.finish}" (known: ${Object.keys(FINISH).join(', ')})`);
  // Tohumun seçtiği el yazısı karakter büyük harfli başlıkta okunmaz: o zaman sıradaki tohum denenir (titleface.js).
  const face = spec.brand?.typeface != null ? typeface(spec.brand.typeface) : PD ? seededFace(PD.seed, blocks.flatMap((b) => linesOf(b.type === 'text' ? b.lines : b.title))) : null;
  if (typeof C.bg === 'string') C.bg = [C.bg, C.bg];
  const has = !!prod;

  // Vurgu rengi fonda okunmayacak kadar solukça küçük üst satır (kicker) yazı renginde çıkar; vurgunun kendisi değiştirilmez.
  const kickInk = C.accent && Math.min(...C.bg.map((q) => contrast(C.accent, q))) < 1.8 ? C.text : C.accent;
  const live = { flat: false, spot: null };
  return defineComposition({
    id: spec.id, width, height, fps, bpm, durationInFrames, ...(clear && { alpha: true }), cacheKey: digestSpec(spec), peak: spec.peak ?? 0.75, promo: { blocks, duration, live }, // live: denetimin (lint-ads.js) kancası: detay parçasının ekrandaki yeri, merceği kapatma

    async audio(ctx) {
      const band = createBand(ctx);
      band.buses.sfx.gain.value = spec.sfxLevel ?? 0.4;
      if (music?.file) {
        const url = byTail(MUSIC_FILES, `/films/music/${music.file}`);
        if (!url) throw new Error(`films/music/${music.file} not found`);
        const src = ctx.createBufferSource(), g = ctx.createGain(), level = music.level ?? 0.8;
        src.buffer = await loadAudio(ctx, url);
        src.loop = true;
        g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(level, 0.25);
        g.gain.setValueAtTime(level, Math.max(0.3, duration - 1.2)); g.gain.linearRampToValueAtTime(0, duration - 0.05);
        src.connect(g).connect(band.buses.musicLevel);
        src.start(0, music.offset ?? 0);
      } else if (music) autoScore(band, { style: music.style ?? 'upbeat', bpm, duration, level: music.level ?? 0.8 });
      // Aygıtlı film: imleç tıklamaları, ekran geçişleri ve bölgenin kalkışı.
      if (DV) for (const b of blocks) {
        for (const m of b.moves ?? []) if (m.click) { band.sfx.pop(m.t, 1500, 0.5); band.sfx.pop(m.t + 0.07, 1100, 0.3); }
        for (const w of b.shows ?? []) band.sfx.whoosh(w.t, w.t + 0.35, 0.1, 900, 5200);
        if (b.box) band.sfx.pop(b.t0 + 0.85, 760, 0.35);
        if (b.type === 'release') { band.sfx.impact(b.t0 + 0.12, 0.45); band.sfx.sparkle(b.t0 + 0.3, 8, 0.6); }
      }
      // Işık sahnesi: tok vuruşlar yerine yumuşak geçişler, çanlar ve damlanın sesi.
      if (ST) for (const [i, b] of blocks.entries()) {
        if (i) band.sfx.whoosh(b.t0 - 0.3, b.t0 + 0.12, 0.1, 300, 3600);
        if (b.type === 'reveal') band.sfx.whoosh(b.t0 + 0.2, b.t0 + (b.t1 - b.t0) * 0.85, 0.09, 500, 3800);
        if (b.type === 'hero') band.sfx.sparkle(b.t0 + 0.35, 7, 0.9);
        if (b.type === 'detail') band.bell(b.t0 + 0.04, [74, 77, 81][i % 3], 0.3);
        if (b.type === 'splash') { const hit = b.t0 + b.hit; band.sfx.slide(hit - 0.5, hit, 1500, 420, 0.05); band.sfx.impact(hit, 0.8); band.sfx.pop(hit, 520, 1.1); band.sfx.pop(hit + 0.07, 880, 0.6); band.bell(hit + 0.02, 62, 0.8); band.bell(hit + 0.5, 69, 0.4); }
        if (b.type === 'spray') { const hit = b.t0 + b.hit; band.sfx.pop(hit - 0.04, 300, 0.4); band.sfx.whoosh(hit - 0.02, hit + 0.75, 0.3, 7600, 3200); band.sfx.sparkle(hit + 0.2, 8, 0.5); band.bell(hit + 0.02, 74, 0.35); }
        if (b.type === 'cta' || b.type === 'stat') band.sfx.sparkle(b.t0 + 0.3, 6, 0.5);
        if (b.type === 'feature' && b.callout) band.sfx.pop(b.t0 + CALL, 940, 0.35);
      }
      else for (const [i, b] of blocks.entries()) {
        if (i) band.sfx.whoosh(b.t0 - 0.22, b.t0 + 0.08, 0.22, 500, 6000);
        band.sfx.pop(b.t0 + 0.12, 620 + (i % 3) * 90, 0.7);
        if (b.type === 'cta' || b.type === 'stat') band.sfx.sparkle(b.t0 + 0.3, 6, 0.5);
        if (b.type === 'countdown') b.values.forEach((_, j) => { const tj = b.t0 + j * b.per; band.sfx.thud(tj, 0.9); if (j) band.sfx.pop(tj + 0.02, 520 + j * 70, 0.8); });
        if (b.type === 'compare') { band.sfx.whoosh(b.tw - 0.05, b.tw + WIPE, 0.25, 600, 7000); band.sfx.sparkle(b.tw + WIPE * 0.6, 5, 0.4); }
        if ((b.type === 'step' || b.type === 'feature') && b.callout) band.sfx.pop(b.t0 + CALL, 940, 0.5);
        if (b.type === 'unbox') {
          const o = b.t0 + b.open;
          band.sfx.whoosh(b.t0, b.t0 + 0.4, 0.22, 2400, 300); band.sfx.impact(b.t0 + 0.42, 0.6);
          for (const d of [0.62, 0.4, 0.2]) band.sfx.step(o - d, 0.7);
          band.sfx.pop(o, 520, 1); band.sfx.whoosh(o, o + 0.5, 0.28, 500, 8000); band.sfx.sparkle(o + 0.08, 12, 1.2);
        }
        if (b.type === 'versus') {
          b.rows.forEach((r, j) => { const tj = b.t0 + b.lead + j * b.per; band.sfx.pop(tj, r.us === false ? 360 : 820 + j * 40, 0.8); if (r.them === false) band.sfx.thud(tj + b.per / 2, 0.6); else band.sfx.pop(tj + b.per / 2, 520, 0.5); });
          band.sfx.impact(b.t0 + b.win, 0.45); band.sfx.sparkle(b.t0 + b.win + 0.08, 10, 0.9);
        }
        if (b.type === 'price') {
          band.sfx.whoosh(b.t0 + b.strike - 0.04, b.t0 + b.strike + 0.2, 0.25, 1800, 5200);
          band.sfx.slide(b.t0 + b.roll, b.t0 + b.land, 1100, 240, 0.1);
          band.sfx.impact(b.t0 + b.land, 0.7); band.sfx.sparkle(b.t0 + b.land + 0.05, 8, 0.7);
          if (b.badge) band.sfx.pop(b.t0 + b.land + 0.18, 760, 0.8);
        }
        if (b.type === 'logo') { band.sfx.impact(b.t0 + 0.1, 0.5); band.sfx.sparkle(b.t0 + 0.35, 8, 0.7); }
      }
    },

    async setup({ renderer, width: RW = width, height: RH = height }) { // RW, RH: çizilen boyut (`--scale`); yerleşim filmin kendi boyutunda kalır
      await loadFont('Inter', interBlack, { weight: '900' });
      await loadFont('Inter', interBold, { weight: '700' });
      await loadFont('Inter', interBlackExt, { weight: '900', unicodeRange: 'U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' });
      await loadFont('Inter', interBoldExt, { weight: '700', unicodeRange: 'U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' });
      if (face) await loadTypeface(face);
      const rand = mulberry32(spec.seed ?? 21);
      const scene = new THREE.Scene();
      // Işık sahnesinde (ST) ortamı, zemini ve fonu createLightStage kurar (aşağıda); ölçü metredir ve mercek uzundur.
      if (!ST) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
        scene.environmentIntensity = 0.55;
      }
      const FOV = ST ? 22 : 30, DIST = 10, HALF = DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const camera = new THREE.PerspectiveCamera(FOV, aspect, ST ? 0.01 : 0.1, ST ? 90 : 200);
      const key = new THREE.DirectionalLight('#ffffff', 1.5);
      key.position.set(4, 6, 8);
      const rim = new THREE.DirectionalLight(C.accent, 0.7);
      rim.position.set(-6, 2, -4);
      if (!ST) scene.add(key, rim, new THREE.AmbientLight('#ffffff', 0.15));

      // Fon deseni: brand.pattern → degradenin üstüne tek renk baskı (maske olarak çizilir, yavaşça kayar).
      let bgPat = null;
      if (brandPattern != null && brandPattern !== false) {
        const p = typeof brandPattern === 'object' ? brandPattern : { use: brandPattern };
        const pat = createPattern({ ...p, colors: ['#000000', '#ffffff'], contrast: undefined, palette: undefined });
        bgPat = { texture: pat.texture, aspect: pat.aspect, color: p.color ?? C.accent, amount: p.amount ?? 0.16, tiles: p.tiles ?? 4 };
      }
      // Fon: marka renklerinde yumuşak degrade + ürünün arkasında ışık.
      // Aygıt gösteren reklamda süs yalnız istenirse ya da şablon kendisi seçmişse vardır: ekran öne çıksın.
      const modern = BACKDROP_STYLES.includes(shapeStyle.family), wanted = spec.shapes === true || typeof spec.shapes === 'number' || (modern && (!!styleOf(spec.shapeStyle).family || (!spec.scenes && spec.template in BACKDROP)));
      const decor = !ST && modern && spec.shapes !== false && (!DV || wanted) ? backdropStyle(shapeStyle.family, { colors: C.shapes ?? [C.accent, '#ffffff', C.bg[0]], bg: C.bg, text: C.text, seed: spec.seed ?? 21 }) : null;
      const bgMat = new THREE.ShaderMaterial({
        depthWrite: false, depthTest: false,
        uniforms: { ...decor?.uniforms, uKeep: { value: new THREE.Vector4() }, uKeepOn: { value: 0 }, /* köşedeki logonun yeri: çizgi süsleri orada silinir */ uPat: { value: bgPat?.texture ?? null }, uPatColor: { value: new THREE.Color(bgPat?.color ?? '#ffffff') }, uPatAmt: { value: bgPat?.amount ?? 0 }, uPatScale: { value: new THREE.Vector2(bgPat?.tiles ?? 1, (bgPat?.tiles ?? 1) * (bgPat?.aspect ?? 1) / aspect) }, uA: { value: new THREE.Color(C.bg[0]) }, uB: { value: new THREE.Color(C.bg[1]) }, uGlow: { value: new THREE.Color(C.glow ?? '#ffffff') }, uPos: { value: new THREE.Vector2(0.5, 0.5) }, uAmt: { value: 0.3 }, uTime: { value: 0 }, uAspect: { value: aspect } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 1.0, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform vec4 uKeep; uniform float uKeepOn; uniform vec3 uA, uB, uGlow, uPatColor; uniform vec2 uPos, uPatScale; uniform float uAmt, uTime, uAspect, uPatAmt; uniform sampler2D uPat;
          ${decor?.glsl ?? ''}
          void main(){
            float k = vUv.y + 0.07 * sin(vUv.x * 3.0 + uTime * 0.35) + 0.05 * sin(vUv.x * 7.0 - uTime * 0.22);
            vec3 col = mix(uB, uA, smoothstep(0.0, 1.0, k));
            if (uPatAmt > 0.0) col = mix(col, uPatColor, uPatAmt * texture2D(uPat, (vUv - 0.5) * uPatScale + vec2(uTime * 0.012, uTime * 0.007)).r);
            ${decor ? `vec2 dq = (vUv - 0.5) * 2.0 * vec2(uAspect, 1.0); vec3 dc = deco(dq, uAspect, uTime, col);
            ${shapeStyle.family === 'lines' ? 'vec2 kd = max(abs(dq - uKeep.xy) - uKeep.zw, 0.0); dc = mix(dc, col, uKeepOn * (1.0 - smoothstep(0.03, 0.12, length(kd))));' : ''} col = dc;` : ''}
            vec2 d = (vUv - uPos) * vec2(uAspect, 1.0);
            col += uGlow * uAmt * exp(-dot(d, d) * 5.0);
            gl_FragColor = vec4(col, 1.0);
          }`,
      });
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bgMat);
      bg.frustumCulled = false;
      bg.renderOrder = -1000;
      if (!ST && !clear) scene.add(bg);

      // Süzülen şekiller: kenarlarda, ürünün arkasında.
      const shapes = new THREE.Group(); shapes.userData.adFloats = true; // vithree lint
      scene.add(shapes);
      const palette = (C.shapes ?? [C.accent, '#ffffff', C.bg[0]]).map((c) => new THREE.MeshPhysicalMaterial({ color: c, ...FINISH[shapeStyle.finish ?? 'glossy'] }));
      const GEO = { ball: () => new THREE.SphereGeometry(0.5, 40, 28), ring: () => new THREE.TorusGeometry(0.42, 0.17, 20, 56), gem: () => new THREE.IcosahedronGeometry(0.52, 0), pill: () => new THREE.CapsuleGeometry(0.26, 0.5, 8, 24), knot: () => new THREE.TorusKnotGeometry(0.34, 0.12, 90, 14),
        cube: () => new RoundedBoxGeometry(0.8, 0.8, 0.8, 4, 0.14), cone: () => new THREE.ConeGeometry(0.46, 0.9, 32), octa: () => new THREE.OctahedronGeometry(0.56, 0), disc: () => new THREE.CylinderGeometry(0.5, 0.5, 0.16, 40), thin: () => new THREE.TorusGeometry(0.46, 0.05, 12, 64), star: () => new THREE.DodecahedronGeometry(0.5, 0), bar: () => new RoundedBoxGeometry(0.22, 1.0, 0.22, 3, 0.1) };
      const geos = (FAMILY[shapeStyle.family] ?? []).map((k) => GEO[k]());
      const N = ST || modern || spec.shapes === false || (DV && spec.shapes !== true && typeof spec.shapes !== 'number') ? 0 : typeof spec.shapes === 'number' ? spec.shapes : has ? 8 : 11;
      for (let i = 0; i < N; i++) {
        const m = new THREE.Mesh(geos[i % geos.length], palette[i % palette.length]);
        const ang = (i / N) * Math.PI * 2 + rand() * 0.5, r = 0.88 + rand() * 0.36; // kenarlarda: yazıların ve ürünün arkasına girmesinler
        m.userData = { x: Math.cos(ang) * r * aspect * HALF * 1.05, y: Math.sin(ang) * r * HALF * 1.05, z: -1.5 - rand() * 5, ph: rand() * 6.28, sp: 0.3 + rand() * 0.5, s: 0.3 + rand() * 0.55 };
        shapes.add(m);
      }

      await patternsReady();
      // Ürünü kurar: dosya adları adrese çevrilir, etiket ve vurgu rengi markadan gelir.
      // Gerçek malzemeli ürünlerin yaldız yazısı reklamın yazı karakteriyle basılır; ışık sahnesinde ürün metre ölçüsünde kurulur.
      // Işık sahnesinin fonu: marka renginin koyusu (aydınlık düzende rengin kendisi) → [tepe, ufuk].
      const one = ST?.backdrop?.length === 1 ? ST.backdrop[0] : null, back = !ST ? null : one ? [ST.rig !== 'bright' ? mix(one, '#000000', 0.7) : one, one] : ST.backdrop ?? (ST.rig !== 'bright' ? [mix(C.bg[0], '#000000', 0.94), mix(C.bg[1], '#000000', 0.84)] : [C.bg[0], C.bg[1]]);
      const Q = ST ? lightStageQuality(renderer, ST.quality) : null, real = { stage: !!ST, bright: ST?.rig === 'bright', seen: ST ? { softbox: 1, strips: 0.74, bright: 0.8 }[ST.rig] : 0, detail: Q?.detail ?? 1, font: face ? face.title : (px) => `900 ${px}px Inter`, font2: face ? face.text : (px) => `700 ${px}px Inter` };
      const build = (p) => createProduct({ ...p, ...real, stable: true, fps, ...(p.shape != null && { shape: isShapeFile(p.shape) ? { file: asset(p.shape.trim()), name: `films/assets/${p.shape.trim()}` } : p.shape }), url: p.kind === 'video' ? asset(p.video) : p.image ? asset(p.image) : p.url, screens: (p.screens ?? []).map((s) => ({ ...s, image: s.image ? asset(s.image) : undefined, video: s.video ? asset(s.video) : undefined })), label: p.label ?? spec.brand?.name, name: p.kind === 'tumbler' ? p.label ?? (p.print != null ? spec.brand?.name : null) : undefined, logo: spec.brand?.logo ? asset(spec.brand.logo) : null, accent: p.accent ?? C.accent, glow: p.glow === true ? C.accent : p.glow });
      // Sahne ışığı mat bir etiketi kendi renginden bir basamak koyu gösterir: basılı yüzeyin yansıtması o kadar yükseltilir ki ışık alan yeri dosyadaki renk olsun.
      const PRINTED = ['can', 'bottle', 'box', 'jar', 'serum', 'wine', 'coffee'];
      const trueLabels = (product) => { if (ST && PRINTED.includes(product.kind)) product.root.traverse((m) => { for (const q of [m.material ?? []].flat()) if (q.map && !q.transmission && !q.userData.printed && q.isMeshStandardMaterial) { q.userData.printed = true; q.color.multiplyScalar(1.42); } }); };
      const mount = (product) => { trueLabels(product); const pivot = new THREE.Group(); product.root.userData.lint = { kind: 'product', name: product.kind, ...(ST && product.real?.parts && { places: product.real.parts }) }; /* vithree lint */ pivot.add(product.root); scene.add(pivot); if (product.ground) scene.add(product.ground); return pivot; };
      const product = has && !DV ? await build(prod) : null;
      const pivot = product ? mount(product) : new THREE.Group();
      // Aygıtlar: ekran görüntüleri kendi çözünürlüğünde doku olur; simge ve sekme adı markadan gelir.
      const gadgets = [];
      if (DV) for (const p of [prod, prod.beside].filter(Boolean)) {
        const d = await createDevice({ ...p, stage: !!ST, stable: true, fps, windowRatio: aspect < 0.7 ? 1.1 : aspect < 0.9 ? 0.86 : aspect < 1.25 ? 0.7 : 0.625, label: p.label ?? spec.brand?.name ?? 'Your app', accent: p.accent ?? C.accent, url: p.url ?? spec.brand?.url ?? spec.brand?.handle ?? '', icon: p.icon ? asset(p.icon) : spec.brand?.logo ? asset(spec.brand.logo) : null,
          maxTexture: renderer.capabilities.maxTextureSize, anisotropy: renderer.capabilities.getMaxAnisotropy(), screens: (p.screens ?? []).map((s) => ({ ...s, image: s.image ? asset(s.image) : undefined, video: s.video ? asset(s.video) : undefined })) });
        d.specs = p.screens ?? []; gadgets.push(d); d.root.userData.lint = { kind: 'product', name: d.kind }; // vithree lint
      }
      // Karusel sayfalarının kendi görselleri: her biri ayrı bir ürün, sayfasıyla birlikte kayar.
      const medias = [];
      for (const b of blocks) if (b.media) { const p = await build(b.media); medias.push({ b, product: p, pivot: mount(p) }); }
      // Karusel ürünsüz bir çağrıyla bitiyorsa sayfaların görselleri orada yan yana dizilir: kapanış boş bir kadraj olmasın. (Video dizilmez: akışı kendi sayfasına bağlıdır.)
      const finale = blocks.at(-1), still = medias.filter((m) => m.product.kind !== 'video'), lineN = Math.min(aspect < 0.9 || aspect > 1.25 ? 3 : 4, still.length);
      if (!has && !DV && !ST && finale.type === 'cta' && !finale.media && lineN > 1) finale.line = Array.from({ length: lineN }, (_, j) => still[Math.round((j * (still.length - 1)) / (lineN - 1))]);
      // Video klipleri: at(time) → klibin o andaki saniyesi; görünmüyorsa null (aranmaz).
      const clips = [];
      for (const m of medias) for (const c of m.product.clips) clips.push({ clip: c.clip, at: (time) => (time >= m.b.t0 && (m.b === blocks.at(-1) || time < m.b.t1 + SWIPE) ? time - m.b.t0 : null) });

      // Yazılar: her blok kendi öğelerini kurar; görünürlük ve hareket zamandan hesaplanır.
      // stable: reklamın bütün yazıları yazılımsal çizilir; aynı kare her sayfa yüklemesinde aynı pikselleri verir (issue #10).
      const overlay = createOverlay(aspect), hud = { depthTest: false, hud: true, stable: true }, items = [];
      const fit = (obj, maxW) => { const w = obj.userData.width ?? 1; if (w > maxW) obj.scale.setScalar(maxW / w); return obj; };
      // extra: { t0, t1 } öğeye bloğun içinde kendi penceresini verir (geri sayım rakamı, önce/sonra yazısı);
      // box: ortalanmış öğenin (rakam, logo) yüksekliği.
      const put = (b, obj, slot, y, delay, kind, extra = {}) => {
        if (extra.scale) obj.scale.setScalar(extra.scale); else fit(obj, slot.maxW);
        obj.position.set(slot.x, y, 0);
        overlay.add(obj, null);
        if (obj.userData.ink && !extra.box) { const [up, dn] = obj.userData.ink, k = obj.scale.x, W = (obj.userData.width ?? 0) * k, a = slot.align === 'left' ? 0 : -W / 2; obj.userData.adLine = [a, a + W, -dn * k, up * k]; } // vithree lint (lint-ads.js)
        const item = { b, obj, kind, delay, x: slot.x, y, s: obj.scale.x, align: slot.align, ...extra };
        items.push(item);
        // Yazının ekrandaki kutusu: süs şekilleri buradan uzak durur (bkz. clearOf).
        const w = (obj.userData.width ?? 0.5) * obj.scale.x, x0 = slot.align === 'left' && !extra.box ? slot.x : slot.x - w / 2;
        (b.rects ??= []).push(extra.box ? [x0, x0 + w, y - extra.box / 2, y + extra.box / 2] : obj.userData.ink ? [x0, x0 + w, y - obj.userData.ink[1] * obj.scale.x - 0.02, y + obj.userData.ink[0] * obj.scale.x + 0.02] : [x0, x0 + w, y - 0.05, y + 0.14]);
        return item;
      };
      const flat = (w, h, color, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = order; return m; };
      // Görseller (logo, önce/sonra fotoğrafları) önceden yüklenir: bloklar eşzamanlı kurulur.
      const picture = async (src, name = src) => { const t = new THREE.Texture(await loadPicture(src, { name })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; }, textures = new Map();
      for (const name of blocks.flatMap((b) => (b.type === 'logo' ? [b.logo ?? spec.brand?.logo] : b.type === 'compare' ? [b.before.image, b.after.image] : [])).filter(Boolean)) {
        if (textures.has(name)) continue;
        const tex = await picture(asset(name), name);
        textures.set(name, tex);
      }
      // Bir ekran noktasının (yarıçapı r) bloğun yazılarından uzaklığı → 0 (üstünde) … 1 (uzakta).
      const clearOf = (b, x, y, r) => {
        let d = 9;
        for (const [x0, x1, y0, y1] of b.rects ?? []) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)) - r);
        return smoothstep(-0.02, 0.14, d);
      };
      // Dik kadrajda (Reels, TikTok, Shorts) yazıların kaldığı bant: altta ve üstte platform kendi düğmelerini çizer (denetim: text-under-ui).
      const BAND = aspect < 0.7 ? [-0.77, 0.84] : null;
      const pagerY = aspect < 0.7 ? -0.8 : -0.89;
      const F9 = face ? face.title : (px) => `900 ${px}px Inter`, F7 = face ? face.text : (px) => `700 ${px}px Inter`;
      const ruler = context2d(document.createElement('canvas'), true);
      const widthOf = (str, font, size, ls = 0) => { ruler.font = font; ruler.letterSpacing = '0px'; const px = +font.match(/([\d.]+)px/)[1]; return (ruler.measureText(str).width / px + ls * str.length) * size; };
      /** Ölçerek sarma: satırlar maxW'ye sığar ve olabildiğince eşit uzunluktadır. */
      const wrapTo = (text, font, size, maxW) => {
        const cut = (w) => { const out = []; for (const para of linesOf(text)) { let line = ''; for (const q of String(para).split(' ')) { const t = line ? `${line} ${q}` : q; if (line && widthOf(t, font, size) > w) { out.push(line); line = q; } else line = t; } if (line) out.push(line); } return out; };
        return evenest(cut(maxW), maxW, cut, (l) => widthOf(l, font, size), maxW * 0.02);
      };
      // Ürün önceki sahnedeki yerinden ayrılırken yazının başlaması gereken gecikme: çekilen ürün yolu boşaltsın, tur atan ürün yüzünü dönmüş olsun.
      const waitOf = (b) => { const i = blocks.indexOf(b); if (ST && !DV) return i > 0 && STAGE_WHOLE.includes(b.type) && STAGE_WHOLE.includes(blocks[i - 1].type) ? 0.14 : 0; /* kamera kayarken ürün yazının yerinden çekilir */ if (DV) return !i ? 0 : blocks[i - 1].near && blocks[i - 1].near !== b.near ? (b.near ? 0.3 : 0.55) : blocks[i - 1].edge && blocks[i - 1].edge !== b.edge ? 0.16 : blocks[i - 1].edge === 'top' ? 0.12 : 0.03; const A = i > 0 && product && !ST ? blocks[i - 1].layout?.product : null, B = b.layout?.product; return !(A?.size || (A && B?.size)) ? 0 : 0.12; };
      // Yazıların girişi: sahneninki, yoksa reklamınki. Aygıtlı filmlerde yazılmadıkça sözcükler kendi sırasıyla yükselir (kind: words).
      const enterFor = (b) => { const n = b.enter ?? (DV && !spec.enter ? null : enterOf(spec)); return n === 'wave' ? null : n; };
      // Öğeleri alt alta dizer; sütun sonunda ortalanır ya da üstten başlatılır.
      const stack = (b, els, col, extra) => {
        const total = layoutLines(els, col.maxW);
        // Tur adımında altta adım çubuğu vardır: uzun yazı ona değmesin diye ürün küçülür, sütun yukarı kayar.
        if (b.type === 'step' && b.layout?.product.size && col.mode === 'top' && steps > 1 && spec.pager !== false) { const d = total - (col.y - pagerY - 0.09); if (d > 0) { const P = b.layout.product; b.layout = { ...b.layout, product: { ...P, size: P.size - d / 2, sy: P.sy + d / 2 } }; col = { ...col, y: col.y + d }; } }
        let y = col.mode === 'top' || col.mode === 'under' ? col.y : col.y + total / 2;
        // Dik kadraj: sütun platform düğmelerinin altına inmez. Taşan pay kadar yukarı çıkar; üstünde ürün varsa ürün küçülüp yer açar.
        if (BAND) {
          const d = BAND[0] - (y - total), P = b.layout?.product;
          if (d > 0) { y += d; if (P?.size && P.sy > y - d - total / 2) { const k = Math.min(d / 2, P.size * 0.5); b.layout = { ...b.layout, product: { ...P, size: P.size - k, sy: P.sy + k } }; } }
          y = Math.min(y, BAND[1]);
        }
        // Başlık yerine oturmadan altındaki satır gelmez: harfler uçarken gövde yazısının üstünden geçmesin. Ürün çekilirken yazı bekler.
        const w0 = extra?.t0 == null ? waitOf(b) : 0, bigs = els.filter((e) => e.kind === 'letters' || e.kind === 'words'), name = enterFor(b), dur = (extra?.t1 ?? b.t1) - (extra?.t0 ?? b.t0);
        const count = (e) => (e.kind === 'letters' ? { l: e.obj.userData.count, w: String(e.obj.userData.text ?? '').split(' ').filter(Boolean).length } : { l: e.obj.children.length, w: e.obj.children.length }), group = bigs.reduce((g, e) => { const c = count(e); return { letters: g.letters + c.l, words: g.words + c.w }; }, { letters: 0, words: 0 });
        const settled = !bigs.length ? 0 : bigs[0].kind === 'words' && !name ? Math.min(0.9, ((bigs.at(-1).obj.children.at(-1)?.userData.i ?? 0) * bigs[0].obj.userData.step) + 0.14) : settleTime(name ?? 'wave', { ...group, lines: bigs.length, beat, dur });
        let lo = 0, wo = 0, nb = 0, after = 0, master = null;
        for (const e of els) {
          const big = bigs.includes(e), first = bigs.length ? els.indexOf(bigs[0]) : 0, delay = w0 + (big ? (['type', 'kinetic', 'scale-pop'].includes(name) ? 0 : nb * (name ? 0.07 : 0.1)) : els.indexOf(e) < first ? 0 : bigs.length ? settled * 0.75 + after++ * 0.09 : after++ * 0.09);
          const it = put(b, e.obj, col, y + e.y, delay, e.kind, { ...extra, ...e.extra, ...(e.k && !e.box ? { scale: e.k } : {}), ...(e.box ? { box: e.size } : {}) });
          if (name && ['letters', 'words', 'plane'].includes(e.kind)) {
            prepareEnter(it, name, { line: big ? nb : after, lo, wo, group: big ? group : null, accent: C.accent });
            if (it.caret) { overlay.add(it.caret, null); master = it; } if (big) { it.master = master; it.last = nb === bigs.length - 1; }
          }
          if (big) { const c = count(e); lo += c.l; wo += c.w; nb++; }
        }
        return y - total;
      };
      // Akış: bir içeriğin (c) yazıları sırayla alt alta dizilir. Önce/sonra bloğu iki içerik dizer, her biri kendi penceresinde (extra).
      const flow = (b, c, type, col, extra, kickerColor = C.accent) => {
        const narrow = Math.min(1, col.maxW / 1.5) * (col.scale ?? 1), els = [], K = col.scale ?? 1;
        const add = (obj, size, kind, gap = 0.36) => els.push({ obj, size, kind, gap });
        const sT = type === 'text' ? 0.22 : (type === 'cta' ? 0.15 : 0.145) * Math.max(0.8, narrow), sB = 0.064 * Math.max(0.9, narrow);
        const chars = (size, k) => Math.max(7, Math.floor(col.maxW / (size * k)));
        const statSize = Math.min(0.46, (col.maxW / Math.max(2, String(c.value ?? '').length)) * 1.55);
        if (c.kicker) add(textPlane(String(c.kicker).toUpperCase(), { font: F9(90), size: 0.056 * K, color: kickerColor, align: col.align, letterSpacing: 0.12, ...hud }), 0.056 * K, 'plane', 0.7);
        if (type === 'stat') {
          add(textLetters(String(c.value ?? ''), { font: F9(260), size: statSize, color: C.accent, align: col.align, letterSpacing: -0.03, ...hud }), statSize, 'letters', 0.2);
          if (c.label) add(textPlane(String(c.label).toUpperCase(), { font: F9(110), size: 0.075, color: C.text, align: col.align, letterSpacing: 0.04, ...hud }), 0.075, 'plane');
        }
        // Dizi olarak verilen satırlar bölünmez (yalnızca genişliğe sığdırılır); düz metin sarılır.
        if (type === 'quote') {
          if (c.stars) add(textPlane('★'.repeat(c.stars), { font: F9(120), size: 0.085 * K, color: C.accent, align: col.align, letterSpacing: 0.08, ...hud }), 0.085 * K, 'plane', 0.6);
          const sQ = 0.105 * Math.max(0.82, narrow), ql = wrapText(`“${c.quote}”`, chars(sQ, 0.54)).slice(0, 5);
          ql.forEach((ln, i) => add(textLetters(ln, { font: F9(200), size: sQ, color: C.text, align: col.align, letterSpacing: -0.01, ...hud }), sQ, 'letters', i === ql.length - 1 ? 0.6 : 0.2));
          if (c.author) add(textPlane(c.author, { font: F9(100), size: 0.06 * K, color: C.accent, align: col.align, ...hud }), 0.06 * K, 'plane', 0.3);
          if (c.role) add(textPlane(c.role, { font: F7(90), size: 0.046 * K, color: C.text, align: col.align, ...hud }), 0.046 * K, 'plane');
        }
        if (type === 'text' && c.big) {
          const F = F9(420), L = bigLines(linesOf(c.lines ?? c.title), { width: (t) => widthOf(t, F, 1, -0.02), ink: (t) => inkOf(t, F, 1), W: aspect * (BAND ? 1.8 : 1.86), H: (BAND ? 1.56 : 1.84) - (c.kicker ? 0.16 : 0) });
          L.L.forEach(({ text, size }, i) => { add(textLetters(text, { font: F, size, color: i % 2 ? C.accent : C.text, align: 'center', letterSpacing: -0.02, ...hud }), size, 'letters', 0.02); els.at(-1).tight = L.gap; els.at(-1).obj.userData.lint = { kind: 'big' }; }); // vithree lint: kenara kadar gelmesi istenir
          return stack(b, els, { ...col, x: 0, align: 'center', maxW: aspect * 1.92, mode: 'center', y: BAND ? 0.03 : 0 }, extra);
        }
        const titleLines = type === 'text' ? linesOf(c.lines ?? c.title) : Array.isArray(c.title) ? linesOf(c.title) : c.title ? balance(c.title, chars(sT, 0.58)) : [];
        titleLines.forEach((ln, i) => add(textLetters(ln, { font: F9(220), size: sT, color: type === 'text' && i % 2 ? C.accent : C.text, align: col.align, letterSpacing: -0.01, ...hud }), sT, 'letters', i === titleLines.length - 1 ? 0.5 : 0.12));
        wrapText(c.body, chars(sB, 0.5)).slice(0, 4).forEach((ln) => add(textPlane(ln, { font: F7(90), size: sB, color: C.text, align: col.align, ...hud }), sB, 'plane', 0.45));
        if (c.button) { if (els.length) els.at(-1).gap += 0.5; add(buttonMesh(c.button, 0.078 * K, C.accent, C.buttonText ?? C.bg[1], col.align, face?.display.family, face?.display.weight), 0.078 * 1.9 * K, 'button', 0.5); }
        if (type === 'cta' && c.badges) badgeRow(c.badges, 0.13 * K, col, els);
        if (c.handle) add(textPlane(c.handle, { font: F7(90), size: 0.05 * K, color: C.text, align: col.align, ...hud }), 0.05 * K, 'plane');
        stack(b, els, col, extra);
      };
      // ── Kutu açılışı, karşılaştırma ve fiyat sahnelerinin ortak parçaları ──
      // Her sahne kendi "donanımını" kurar: update(time) her karede çağrılır, pose(time, P) ürünün duruşunu değiştirir.
      // Hepsi zamanın saf işlevidir; tuvaller yazılımsal çizilir (stable), bu yüzden kareler yüklemeden yüklemeye aynıdır.
      const rigs = new Map(), lastBlock = blocks.at(-1);
      let boost = 0, shake = 0; // donanımların o karedeki pozlama vuruşu ve kamera sarsıntısı (bkz. update)
      const glowC = C.glow ?? mix(C.accent, '#ffffff', 0.5), darkBg = (luma(C.bg[0]) + luma(C.bg[1])) / 2 < 0.3, onAccent = C.buttonText ?? C.bg[1];
      const tex2d = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(context2d(c, true), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
      const blobTex = tex2d(256, 256, (g, W) => { const r = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.32)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, W, W); });
      // Işık: koyu fonda toplamalı (ışık gibi parlar); açık fonda sıcak, açık sarı bir örtü olarak harmanlanır (beyaz örtü açık fonda görünmez).
      const warm = luma(C.accent) > 0.3 ? mix(C.accent, '#ffe27a', 0.66) : '#ffdc78';
      const lightMat = (map, color = glowC) => new THREE.MeshBasicMaterial({ map, color: darkBg ? color : warm, transparent: true, depthWrite: false, toneMapped: false, blending: darkBg ? THREE.AdditiveBlending : THREE.NormalBlending });
      const plate = (w, h, r, color, order) => { const m = flat(w, h, color, order); m.material.map = tex2d(Math.max(8, Math.round((w / h) * 128)), 128, (g, W, H) => { g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(0, 0, W, H, r * H); g.fill(); }); return m; };
      // Konfeti: tek InstancedMesh. Her parçanın yolu kapalı biçimde (sürtünmeli atış + süzülme) patlamadan beri geçen süreden hesaplanır.
      const confetti = (n, seed) => {
        const R = mulberry32(seed), colors = [C.accent, ...(C.shapes ?? ['#ffffff', glowC])], P = [], d = new THREE.Object3D(), c = new THREE.Color();
        const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.55), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 }), n);
        for (let i = 0; i < n; i++) { const a = (R() - 0.5) * 1.5, v = 2.4 + R() * 4.4; P.push({ vx: Math.sin(a) * v, vy: Math.cos(a) * v, vz: (R() - 0.5) * 2.6, s: 0.085 + R() * 0.11, ph: R() * 6.28, sp: 3 + R() * 7, ax: R() * 6.28 }); mesh.setColorAt(i, c.set(colors[i % colors.length])); }
        mesh.frustumCulled = false; mesh.visible = false;
        scene.add(mesh);
        // u: patlamadan beri saniye · (x0, y0): çıkış noktası (dünya birimi) · k: patlamanın büyüklüğü
        // left: sahnenin bitmesine kalan süre. Parçalar kesmeden önce sırayla küçülüp kaybolur: sonraki sahnenin yazısına düşmezler.
        return (u, x0, y0, k = 1, left = 9) => {
          mesh.visible = u > 0 && u < 7 && left > 0.02;
          if (!mesh.visible) return;
          const K = 1.7, G = 2.5, e = (1 - Math.exp(-K * u)) / K;
          for (let i = 0; i < n; i++) {
            const p = P[i], life = clamp(u * 14) * smoothstep(0, 0.6, 6.6 - u - p.ph * 0.15) * smoothstep(0.04, 0.42, left - p.ph * 0.045);
            d.position.set(x0 + p.vx * e * k + 0.12 * Math.sin(u * 2.2 + p.ph), y0 + (p.vy * k + G / K) * e - (G * u) / K, p.vz * e * k);
            d.rotation.set(p.ax + u * p.sp, p.ph + u * p.sp * 0.7, p.ph);
            d.scale.setScalar(Math.max(1e-4, p.s * (0.6 + 0.4 * k) * life));
            d.updateMatrix();
            mesh.setMatrixAt(i, d.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        };
      };
      // Rakam şeridi: 0–9 alt alta, eş genişlikte hücrelerde. Bir hane şeridin tek hücresini gösterir; doku kaydırılınca rakam döner.
      const strips = new Map();
      const strip = (font) => {
        if (strips.has(font)) return strips.get(font);
        const px = +font.match(/(\d+)px/)[1], probe = context2d(document.createElement('canvas'), true);
        probe.font = font;
        const adv = Math.max(...'0123456789'.split('').map((ch) => probe.measureText(ch).width)), cw = Math.ceil(adv + px * 0.16), ch = Math.round(px * 1.3), base = Math.round(px * 1.03);
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch * 10;
        const g = context2d(c, true);
        g.font = font; g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        for (let d = 0; d < 10; d++) g.fillText(String(d), cw / 2, d * ch + base);
        const s = { canvas: c, px, adv, cw, ch, base };
        strips.set(font, s);
        return s;
      };
      /** Dönen rakamlı yazı ("$79", "11:59:59"): rakamlar şeritten, öteki karakterler düz yazı. set(i, v): i. hane v değerini (kesirli) gösterir. */
      const odometer = (str, { font, size, color, align = 'center' }) => {
        const st = strip(font), k = size / st.px, inner = new THREE.Group(), g = new THREE.Group(), digits = [];
        let x = 0;
        for (const ch of String(str)) {
          if (ch === ' ') { x += size * 0.26; continue; }
          if (/\d/.test(ch)) {
            const tex = new THREE.CanvasTexture(st.canvas);
            tex.colorSpace = THREE.SRGBColorSpace; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 0.1); tex.anisotropy = 8;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(st.cw * k, st.ch * k), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
            m.position.set(x + (st.adv * k) / 2, (st.base - st.ch / 2) * k, 0);
            m.renderOrder = 1000;
            digits.push({ tex, d: +ch });
            inner.add(m);
            x += st.adv * k;
          } else { const m = textPlane(ch, { font, size, color, align: 'left', ...hud }); m.position.x = x; inner.add(m); x += m.userData.width; }
        }
        inner.position.x = align === 'left' ? 0 : -x / 2;
        g.add(inner);
        g.userData = { width: x, digits, mats: inner.children.map((m) => m.material), set: (i, v) => { digits[i].tex.offset.y = 1 - ((((v % 10) + 10) % 10) + 1) / 10; } };
        digits.forEach((_, i) => g.userData.set(i, digits[i].d));
        return g;
      };

      // Kutu açılışı: kutu yukarıdan düşer, titrer, kapak vuruşla savrulur; içeriden ışık ve konfeti çıkar, ürün yükselir.
      const buildUnbox = (b) => {
        const L = b.layout, bx = b.box ?? {}, tall = aspect < 0.9, final = b === lastBlock;
        // Renkler: gövde kırık beyaz, kapak marka vurgusunda (iki renkli kutu fonda daha iyi seçilir); hepsi "box" ile değişir.
        const pick = (c) => (luma(c) > 0.4 ? '#1c1a24' : '#ffffff'), col = bx.color ?? '#e9e5dc', acc = bx.accent ?? C.accent, lidCol = bx.lid ?? acc, ink = bx.ink ?? pick(col), lidInk = bx.ink ?? (bx.lid ? pick(lidCol) : C.buttonText ?? pick(lidCol));
        const W = 1, D = 0.8, H = 0.56, LH = 0.17, G = 0.012, bw = Math.min(0.74, aspect * 1.12), S = bw * HALF, yRest = -0.2, yLow = tall ? -0.78 : -0.99, TILT = 0.4, TD = 0.42;
        const rig = new THREE.Group(), spin = new THREE.Group(), lid = new THREE.Group(), floor = new THREE.Group(), rays = new THREE.Group();
        const paper = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.72, clearcoat: 0.12, clearcoatRoughness: 0.6, ...o });
        const card = paper({ color: col }), lidCard = paper({ color: lidCol });
        const liner = new THREE.MeshStandardMaterial({ color: mix(col, '#000000', 0.55), roughness: 0.9, emissive: glowC, emissiveIntensity: 0, side: THREE.BackSide });
        const under = new THREE.MeshStandardMaterial({ color: mix(col, '#000000', 0.4), roughness: 0.9, side: THREE.BackSide }), none = new THREE.MeshBasicMaterial({ visible: false });
        const inside = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, H - 0.02, D - 0.04), [liner, liner, none, liner, liner, liner]);
        inside.position.y = 0.011;
        const rs = new THREE.Shape().moveTo(-W / 2, -D / 2).lineTo(W / 2, -D / 2).lineTo(W / 2, D / 2).lineTo(-W / 2, D / 2).closePath();
        rs.holes.push(new THREE.Path().moveTo(-W / 2 + 0.02, -D / 2 + 0.02).lineTo(-W / 2 + 0.02, D / 2 - 0.02).lineTo(W / 2 - 0.02, D / 2 - 0.02).lineTo(W / 2 - 0.02, -D / 2 + 0.02).closePath());
        const rim = new THREE.Mesh(new THREE.ShapeGeometry(rs), card);
        rim.rotation.x = -Math.PI / 2; rim.position.y = H / 2;
        // Kapak: üstünde marka adı; alt kenarında vurgu renginde bir bant (açılmadan önce ışıması artar).
        const label = String(bx.label ?? spec.brand?.name ?? '');
        const name = (g, cx, cy, maxW, px, color) => { g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = F9(px); const w = g.measureText(label).width; if (w > maxW) { px *= maxW / w; g.font = F9(px); } g.fillText(label, cx, cy); return px; };
        const topTex = tex2d(1024, 820, (g, TW, TH) => {
          g.fillStyle = lidCol; g.fillRect(0, 0, TW, TH);
          g.strokeStyle = lidInk; g.globalAlpha = 0.22; g.lineWidth = 5; g.strokeRect(50, 50, TW - 100, TH - 100); g.globalAlpha = 1;
          name(g, TW / 2, TH * (bx.sub ? 0.45 : 0.5), TW * 0.74, 250, lidInk);
          if (bx.sub) { g.globalAlpha = 0.75; g.font = F7(46); g.fillText(String(bx.sub).toUpperCase(), TW / 2, TH * 0.7); g.globalAlpha = 1; }
        });
        // Gövdenin ön yüzü: küçük marka adı ve vurgu renginde bir çizgi.
        const frontTex = tex2d(1024, 574, (g, TW, TH) => {
          g.fillStyle = col; g.fillRect(0, 0, TW, TH);
          const px = name(g, TW / 2, TH * 0.56, TW * 0.4, 84, ink);
          g.fillStyle = acc; g.beginPath(); g.roundRect(TW / 2 - 44, TH * 0.56 + px * 0.78, 88, 10, 5); g.fill();
        });
        const lg = new THREE.BoxGeometry(W + 2 * G, LH, D + 2 * G), band = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * G + 0.004, 0.014, D + 2 * G + 0.004), new THREE.MeshStandardMaterial({ color: mix(lidCol, '#ffffff', 0.5), roughness: 0.4, emissive: glowC, emissiveIntensity: 0 }));
        band.position.y = -LH / 2 + 0.007;
        lid.add(new THREE.Mesh(lg, [lidCard, lidCard, paper({ map: topTex }), none, lidCard, lidCard]), new THREE.Mesh(lg, [under, under, under, none, under, under]), band);
        const lidY = H / 2 - LH / 2 + 0.014, lamp = new THREE.PointLight(glowC, 0, 0, 2);
        lamp.position.y = 0.08;
        spin.add(new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [card, card, none, card, paper({ map: frontTex }), card]), inside, rim, lid, lamp);
        rig.add(spin);
        // Zemin gölgesi: kutu düşerken yerde bekler, kutu yaklaştıkça koyulaşır.
        const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.1, D * 2.3), new THREE.MeshBasicMaterial({ map: blobTex, color: '#000000', transparent: true, depthWrite: false, toneMapped: false }));
        shadow.rotation.x = -Math.PI / 2; shadow.position.y = -H / 2 - 0.004;
        floor.add(shadow);
        floor.rotation.x = TILT;
        // Işık huzmesi: iki katman, aşağıda dar yukarıda geniş; çizgileri tohumdan gelir.
        const rayTex = (seed) => tex2d(256, 512, (g, TW, TH) => {
          const R = mulberry32(seed), grad = g.createLinearGradient(0, TH, 0, 0);
          grad.addColorStop(0, 'rgba(255,255,255,0.95)'); grad.addColorStop(0.4, 'rgba(255,255,255,0.36)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
          g.filter = 'blur(5px)'; g.fillStyle = grad;
          const beam = (x0, w0, x1, w1, a) => { g.globalAlpha = a; g.beginPath(); g.moveTo(x0 - w0, TH); g.lineTo(x0 + w0, TH); g.lineTo(x1 + w1, 0); g.lineTo(x1 - w1, 0); g.closePath(); g.fill(); };
          beam(TW / 2, TW * 0.2, TW / 2, TW * 0.44, 0.4);
          for (let j = 0; j < 9; j++) { const u = R() - 0.5; beam(TW / 2 + u * TW * 0.36, TW * (0.012 + R() * 0.02), TW / 2 + u * TW * 0.84, TW * (0.03 + R() * 0.05), 0.22 + R() * 0.4); }
        });
        const ray = (seed) => { const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0); const m = new THREE.Mesh(geo, lightMat(rayTex(seed))); m.renderOrder = 5; rays.add(m); return m; };
        const rayA = ray(11), rayB = ray(29), halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lightMat(blobTex));
        halo.renderOrder = 5;
        rays.add(halo);
        // Açık fonda ışık fondan daha parlak olamaz: huzme yanarken çevre kısılır (ortası açık bir perde, kutunun arkasında),
        // böylece beyaz huzme karşıtlıkla okunur. Koyu fonda perde yoktur; ışık toplamalı harmanla zaten parlar.
        const bgL = (luma(C.bg[0]) + luma(C.bg[1])) / 2, dusk = darkBg ? null : new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: mix(C.bg[1], '#000000', 0.5), transparent: true, depthWrite: false, toneMapped: false, opacity: 0,
          map: tex2d(256, 256, (g, TW) => { const r = g.createRadialGradient(TW / 2, TW * 0.46, 0, TW / 2, TW * 0.46, TW * 0.62); r.addColorStop(0, 'rgba(255,255,255,0.3)'); r.addColorStop(0.3, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = r; g.fillRect(0, 0, TW, TW); }) }));
        if (dusk) { dusk.position.z = -1.4; dusk.scale.set(aspect * HALF * 2.9, HALF * 2.9, 1); dusk.renderOrder = -900; dusk.visible = false; scene.add(dusk); }
        const duskAmt = lerp(0.46, 0.64, smoothstep(0.3, 0.8, bgL));
        scene.add(floor, rig, rays);
        (b.rects ??= []).push([-bw * 0.62, bw * 0.62, yRest - bw * 0.42, yRest + bw * 0.42], [-L.product.size * 0.6, L.product.size * 0.6, L.product.sy - L.product.size, L.product.sy + L.product.size]);
        const burst = confetti(110, (spec.seed ?? 21) + 77), rw = (bw * 0.8 * HALF) / 0.4, rh = (tall ? 1.25 : 1.5) * HALF;
        // Yazılar: açılıştan önce küçük başlık; kapak açılınca ürün adı ve slogan.
        const tOpen = b.t0 + b.open;
        if (b.kicker) put(b, textLetters(String(b.kicker).toUpperCase(), { font: F9(160), size: 0.13, color: C.text, align: 'center', letterSpacing: 0.04, ...hud }), L.title, L.title.y - 0.02, 0.12, 'letters', { t1: tOpen + 0.04, fade: 0.14 });
        if (b.title) put(b, textLetters(String(b.title), { font: F9(220), size: L.title.size, color: C.text, align: 'center', letterSpacing: -0.01, ...hud }), L.title, L.title.y, 0, 'letters', { t0: tOpen + 0.3 });
        wrapText(b.tagline, Math.max(22, Math.round(aspect * 26))).forEach((ln, j) => put(b, textPlane(ln, { font: F7(90), size: L.tagline.size, color: C.text, align: 'center', ...hud }), L.tagline, L.tagline.y - j * L.tagline.size * 1.35, j * 0.1, 'plane', { t0: tOpen + 0.7 }));
        // Kutunun durduğu yükseklik (ekran birimi): açılınca aşağı çekilir, sonraki sahnede kadrajdan çıkar.
        const yBase = (time) => { const u = time - tOpen; let y = u > 0 ? lerp(yRest, yLow, io((u - 0.12) / 0.85)) : yRest; if (!final && time > b.t1) y -= io((time - b.t1) / 0.5) * 1.1; return y; };
        const fall = (l) => (l < TD ? 2.3 * (1 - (l / TD) ** 2) : 0.09 * Math.abs(Math.sin((l - TD) * 10.5)) * Math.exp(-(l - TD) * 6));
        rigs.set(b, {
          pose(time) {
            const u = time - tOpen, P = L.product;
            if (u <= 0) return { sx: P.sx, sy: yRest, size: 0 };
            const p = spring({ frame: u * fps, fps, stiffness: 55, damping: 11 });
            return { sx: P.sx, sy: lerp(yBase(time) + 0.03, P.sy, p), size: P.size * lerp(0.3, 1, Math.min(p, 1.04)) };
          },
          update(time) {
            const l = time - b.t0, u = time - tOpen, on = l >= 0 && (final || time < b.t1 + 0.55);
            burst(u, 0, (yRest + bw * H * 0.35) * HALF, 1, final ? 9 : b.t1 - time);
            rig.visible = floor.visible = on;
            rays.visible = on && u > 0;
            if (dusk) dusk.visible = rays.visible;
            if (!on) return;
            const h = fall(l), yb = yBase(time), pre = u < 0 ? clamp((l - (b.open - 0.8)) / 0.8) : 0; // pre: açılmadan önceki titreme
            const sq = l > TD ? 0.16 * Math.exp(-(l - TD) * 13) * Math.cos((l - TD) * 20) : 0;
            rig.position.set(0, (yb + h) * HALF, 0);
            rig.scale.set(S * (1 + sq * 0.5), S * (1 - sq), S * (1 + sq * 0.5));
            rig.rotation.set(TILT, 0, 0.05 * pre * pre * Math.sin(l * 41));
            spin.rotation.y = -0.5 + 0.2 * Math.sin(time * 0.55) - (l < TD ? (1 - l / TD) * 0.9 : 0);
            floor.position.set(0, yb * HALF, 0); floor.scale.setScalar(S);
            shadow.material.opacity = 0.42 * (1 - clamp(h / 1.4)); shadow.scale.setScalar(1 + h * 0.6);
            lid.visible = u < 1.1;
            lid.position.set(u > 0 ? -0.5 * u : 0, lidY + (u > 0 ? 4.6 * u : 0.022 * pre * Math.abs(Math.sin(l * 33))), u > 0 ? -2.2 * u : 0);
            lid.rotation.set(u > 0 ? -3.4 * u : 0, 0, u > 0 ? 1.3 * u : 0);
            band.material.emissiveIntensity = u > 0 ? 1.4 : 1.4 * pre * pre;
            liner.emissiveIntensity = u > 0 ? 0.8 + 0.6 * Math.exp(-u * 2) : 0;
            lamp.intensity = u > 0 ? (1.5 + 4 * Math.exp(-u * 2.5)) * clamp(u / 0.08) : 0;
            if (u > 0) {
              const ra = clamp(u / 0.1) * (0.5 + 0.4 * Math.exp(-u * 1.2)) * (final || time < b.t1 ? 1 : 1 - io((time - b.t1) / 0.4)), grow = Easing.outCubic(clamp(u / 0.35));
              rays.position.set(0, (yb + bw * H * 0.3) * HALF, 0);
              rayA.scale.set(rw * (1 + 0.05 * Math.sin(time * 1.7)), rh * grow, 1); rayA.material.opacity = ra * (0.75 + 0.25 * Math.sin(time * 2.3));
              rayB.scale.set(rw * (1.1 + 0.06 * Math.sin(time * 1.1 + 2)), rh * 0.84 * grow, 1); rayB.material.opacity = ra * (0.7 + 0.3 * Math.sin(time * 1.9 + 1));
              halo.scale.setScalar(S * (1.5 + 0.6 * Math.exp(-u * 3))); halo.material.opacity = ra * 0.85;
              if (dusk) { dusk.material.opacity = duskAmt * Math.min(1, ra / 0.6); rayA.material.opacity = Math.min(1, rayA.material.opacity * 2.6); rayB.material.opacity = Math.min(1, rayB.material.opacity * 2.6); halo.material.opacity *= 0.55; }
              boost = Math.max(boost, 0.16 * Math.exp(-u * 7));
            }
            if (l > TD) shake += 0.06 * Math.exp(-(l - TD) * 11) * Math.sin((l - TD) * 70);
            // Fon ışığı açılıştan önce kutunun arkasındadır; sonra ürünü izler (bkz. update).
            if (u <= 0.3) { bgMat.uniforms.uPos.value.set(0.5, 0.5 + (yb + 0.05) * 0.5); bgMat.uniforms.uAmt.value = Math.max(bgMat.uniforms.uAmt.value, 0.13 * clamp(l / 0.5) * (1 - clamp(u / 0.3))); }
          },
        });
      };

      // Karşılaştırma tablosu: solda satır adları, yanında "biz" ve "ötekiler" sütunları (3B levhalar). İşaretler vuruşla belirir;
      // sonunda bizim sütun öne çıkar, öteki geri çekilip solar. Başlık o anda sava (claim) dönüşür.
      const buildVersus = (b) => {
        // T: geniş formatta tablo ve yazıları büyür (kadrajın sağ yarısını doldurur; son sütunun yazıları salınırken de güvenli alanda kalır); başlık da solda büyük durur.
        const n = b.rows.length, wide = aspect > 1.25, final = b === lastBlock, tWin = b.t0 + b.win, T = wide ? 1.28 : 1;
        const col = wide ? { x: -aspect * 0.9, align: 'left', maxW: aspect * 0.64, mode: 'center', y: 0.02, scale: 1.6 } : { x: 0, align: 'center', maxW: aspect * 1.7, mode: 'top', y: aspect < 0.7 ? 0.8 : 0.9 };
        const head = { kicker: b.kicker ?? `${b.usName} vs ${b.themName}`, title: b.title, balanced: true };
        if (b.claim) { flow(b, head, 'feature', col, { t1: tWin + 0.05, fade: 0.2 }); flow(b, { kicker: b.usName, title: b.claim, balanced: true }, 'feature', col, { t0: tWin + 0.2 }); } else flow(b, head, 'feature', col);
        // Tablo: geniş formatta sağda, ötekilerde başlığın altında (başlığın bittiği yerden alt kenara kadar).
        // Üstteki boşluk: kazanan sütun öne çıkınca büyür ve konfeti saçar; sav yazısına değmesin.
        const Wt = wide ? Math.min(aspect * 1.09, 2.02) : Math.min(aspect * 1.8, 1.7), cx = wide ? aspect - 0.17 - Wt / 2 : 0, hh = 0.16 * T, low = aspect < 0.7 ? -0.76 : -0.86;
        const topY = wide ? null : Math.min(...b.rects.map((r) => r[2])) - 0.17, rh = wide ? Math.min(0.26, 1.4 / n) : Math.min(0.21, (topY - low - hh) / n), Ht = hh + n * rh, yc = wide ? -0.02 : topY - Ht / 2 - (topY - low - Ht) * 0.35; // az satırlı tablo boşluğun ortasına yakın durur
        const cw = clamp(Wt * 0.2, 0.19, 0.3 * T), gap = 0.028 * T, lw = Wt - 2 * cw - 2 * gap, xl = -Wt / 2, xu = xl + lw + gap + cw / 2, xt = xu + cw + gap, yRow = (j) => Ht / 2 - hh - (j + 0.5) * rh;
        const tbl = new THREE.Group(), usG = new THREE.Group(), themG = new THREE.Group(), themCol = mix(C.bg[1], C.text, 0.16), fade = [];
        const usMat = new THREE.MeshPhysicalMaterial({ color: mix(C.accent, '#000000', 0.06), roughness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.6, envMapIntensity: 0.5 }), themMat = new THREE.MeshPhysicalMaterial({ color: themCol, roughness: 0.75, transparent: true });
        const usSlab = new THREE.Mesh(new RoundedBoxGeometry(cw, Ht + 0.07, 0.05, 4, 0.025), usMat), themSlab = new THREE.Mesh(new RoundedBoxGeometry(cw, Ht, 0.05, 4, 0.025), themMat);
        usG.position.x = xu; themG.position.x = xt;
        usG.add(usSlab); themG.add(themSlab);
        // Sütun adı: sığmıyorsa iki satıra bölünür.
        const heading = (str, color, g) => {
          const one = textPlane(str.toUpperCase(), { font: F9(90), size: 0.046 * T, color, align: 'center', letterSpacing: 0.06, ...hud }), two = one.userData.width > cw * 1.1 && str.includes(' ');
          const ms = two ? balance(str.toUpperCase(), Math.ceil(str.length / 2), 2).map((ln) => textPlane(ln, { font: F9(90), size: 0.038 * T, color, align: 'center', letterSpacing: 0.05, ...hud })) : [one], k = Math.min(1, (cw * 0.84) / Math.max(...ms.map((m) => m.userData.width)));
          ms.forEach((m, q) => { m.scale.setScalar(k); m.position.set(0, Ht / 2 - hh * 0.64 + (two ? (0.5 - q) * 0.046 * T : 0), 0.03); g.add(m); });
          return ms.map((m) => m.material);
        };
        const usHead = heading(b.usName, onAccent, usG), themHead = heading(b.themName, C.text, themG);
        // İşaretler gerçek 3B: iki kapsülden ✓ ya da ✕. Kısa metin ("2 days") düz yazıdır.
        const bar = (x0, y0, x1, y1, mat) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, Math.hypot(x1 - x0, y1 - y0), 6, 14), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); m.rotation.z = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2; return m; };
        // Yarı mat: ayna gibi parlak işaret, tablo salınırken ortam ışığını yansıtıp solgun görünür.
        const gloss = (color, transparent = false) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.35, transparent });
        const usInk = gloss(onAccent), themNo = gloss('#ff5a52', true), themYes = gloss(C.text, true), si = Math.min(cw, rh) * 0.5, sv = Math.min(0.062 * T, rh * 0.36);
        const cell = (v, ours, j) => {
          let o;
          if (typeof v === 'string') { o = fit(textPlane(v, { font: F9(120), size: sv, color: ours ? onAccent : C.text, align: 'center', ...hud }), cw * 0.72); o.position.set(0, yRow(j) - sv * 0.36, 0.04); o.userData.s = o.scale.x; if (!ours) fade.push(o.material); } else {
            const mat = ours ? usInk : v ? themYes : themNo;
            o = new THREE.Group();
            if (v) o.add(bar(-0.4, 0.02, -0.12, -0.28, mat), bar(-0.12, -0.28, 0.42, 0.32, mat)); else o.add(bar(-0.3, -0.3, 0.3, 0.3, mat), bar(-0.3, 0.3, 0.3, -0.3, mat));
            o.position.set(0, yRow(j), 0.06); o.userData.s = si; o.userData.mark = true;
          }
          (ours ? usG : themG).add(o);
          return o;
        };
        const sL = clamp(rh * 0.34, 0.05, 0.066 * T), rows = b.rows.map((r, j) => {
          const pl = plate(lw, rh - 0.026, 0.22, C.text, 900), room = lw - 0.09 * T, lines = balance(r.label, Math.max(8, Math.floor(room / (sL * 0.5))), 2), s = lines.length > 1 ? Math.min(sL, rh * 0.3) : sL;
          pl.position.set(xl + lw / 2, yRow(j), 0);
          const labels = lines.map((ln, q) => { const m = fit(textPlane(ln, { font: F7(90), size: s, color: C.text, align: 'left', ...hud }), room); m.position.set(xl + 0.045 * T, yRow(j) - s * 0.36 + (lines.length > 1 ? (0.5 - q) * s * 1.2 : 0), 0.01); return m; });
          tbl.add(pl, ...labels);
          return { pl, labels, us: cell(r.us, true, j), them: cell(r.them, false, j) };
        });
        fade.push(themMat, themNo, themYes, ...themHead);
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(cw * 3.4, Ht * 1.6), lightMat(blobTex));
        halo.position.set(xu, 0, -0.08); halo.renderOrder = -5;
        tbl.add(halo, themG, usG);
        scene.add(tbl);
        (b.rects ??= []).push([cx - Wt / 2, cx + Wt / 2, yc - Ht / 2 - 0.04, yc + Ht / 2 + 0.04]);
        const burst = confetti(60, (spec.seed ?? 21) + 131);
        rigs.set(b, {
          update(time) {
            // Çıkış kesmeden önce biter: tablo kayarak çıkar, soluk sütun çağrı sahnesine sarkmaz.
            const l = time - b.t0, on = l >= 0 && (final || time < b.t1);
            burst(time - tWin, (cx + xu) * HALF, (yc + Ht / 2) * HALF, 0.62 * T, final ? 9 : b.t1 - time);
            tbl.visible = on;
            if (!on) return;
            const inn = spring({ frame: l * fps - 2, fps, stiffness: 120, damping: 16 }), w = spring({ frame: (time - tWin) * fps, fps, stiffness: 70, damping: 13 }), exit = final ? 0 : io((time - b.t1 + 0.3) / 0.3);
            tbl.position.set((cx + exit * (wide ? aspect - cx + Wt * 0.62 : -(aspect + Wt))) * HALF, (yc - (1 - inn) * 0.12) * HALF, 0);
            tbl.rotation.set(0.035 * Math.sin(time * 0.5 + 1), 0.06 * Math.sin(time * 0.62) + 0.05 * w, 0);
            tbl.scale.setScalar(HALF * (0.88 + 0.12 * inn));
            // Sütunlar sırayla yükselir; satırlar kendi vuruşlarında gelir.
            usSlab.scale.y = Math.max(1e-3, spring({ frame: (l - 0.1) * fps, fps, stiffness: 130, damping: 15 }));
            themSlab.scale.y = Math.max(1e-3, spring({ frame: (l - 0.22) * fps, fps, stiffness: 130, damping: 15 }));
            for (const m of usHead) m.opacity = clamp((l - 0.35) / 0.2);
            let tick = 0; // son işaretten beri: bizim sütun her işarette hafifçe öne atar
            rows.forEach((r, j) => {
              const tj = b.lead + j * b.per, a = clamp((l - tj + 0.22) / 0.25);
              r.pl.material.opacity = 0.085 * a;
              for (const m of r.labels) { m.material.opacity = a; m.position.x = xl + 0.045 * T - (1 - Easing.outCubic(a)) * 0.07; }
              for (const [o, t, ours] of [[r.us, tj, true], [r.them, tj + b.per / 2, false]]) {
                const s = spring({ frame: (l - t) * fps, fps, stiffness: 240, damping: 13 }), hop = ours ? 0.22 * Math.exp(-Math.max(0, time - tWin - 0.1 - j * 0.07) * 7) * (time > tWin + 0.1 + j * 0.07 ? 1 : 0) : 0;
                o.visible = l >= t;
                o.scale.setScalar(Math.max(1e-4, o.userData.s * s * (1 + hop)));
                if (o.userData.mark) o.rotation.y = (1 - Math.min(1, s)) * -2.4;
                if (ours && l >= tj) tick = Math.exp(-(l - tj) * 9);
              }
            });
            usG.position.set(xu - 0.012 * w, 0, 0.02 + 0.03 * tick + 0.15 * w); usG.scale.setScalar(1 + 0.03 * w);
            themG.position.set(xt + 0.03 * w, 0, -0.14 * w);
            const dim = (1 - 0.5 * clamp(w)) * clamp((l - 0.4) / 0.2) * (1 - exit);
            for (const m of fade) m.opacity = m === themMat ? (1 - 0.5 * clamp(w)) * (1 - exit) : dim;
            halo.material.opacity = 0.26 * clamp(w) * (1 - exit); // güçlü ışık parlama (bloom) eşiğini aşıp işaretleri soldurur
            bgMat.uniforms.uPos.value.set(0.5 + ((cx + xu) / aspect) * 0.5, 0.5 + yc * 0.5);
            bgMat.uniforms.uAmt.value = 0.06 + 0.12 * clamp(w) * (1 - exit);
            if (time > tWin) boost = Math.max(boost, 0.07 * Math.exp(-(time - tWin) * 8));
          },
        });
      };

      // Fiyat düşüşü: eski fiyatın üstü çizilir; yeni fiyatın rakamları aşağı doğru dönerek yerine oturur (vuruşla),
      // ardından indirim rozeti ve bitiş etiketi (ya da geri sayan saat) gelir.
      const buildPrice = (b) => {
        const final = b === lastBlock, stacked = has && b.layout.col.mode === 'top', left = b.layout.col.align === 'left', K = b.layout.col.scale ?? 1, ink = luma(C.text) >= 0.5 ? '#16141f' : '#ffffff';
        const sK = 0.056 * K, sW = (left ? 0.08 : 0.09) * K, sN0 = left ? 0.5 : 0.34, sP = 0.048 * (left ? 1.3 : 1), fits = Math.max(7, Math.floor(b.layout.col.maxW / ((left ? 0.1 : 0.105) * K * 0.58)));
        // Başlık: alt alta dizilişte biraz uzun başlık küçülerek tek satırda kalır; daha uzunu en çok üç satıra bölünür (ürün yer açar).
        const one = stacked && typeof b.title === 'string' && b.title.length > fits && b.title.length <= fits / 0.78, sT = (left ? 0.1 : 0.105) * K * (one ? fits / b.title.length : 1);
        const tl = Array.isArray(b.title) ? b.title : b.title ? (one ? [b.title] : balance(b.title, fits, stacked ? 3 : 9)) : [];
        const now = odometer(b.now, { font: F9(400), size: sN0, color: C.accent, align: b.layout.col.align }), fitN = Math.min(1, (b.layout.col.maxW * (left ? 0.92 : 0.9)) / now.userData.width), sN = sN0 * fitN;
        const hasEnd = b.timer != null || b.ends != null, els = [];
        if (b.kicker) els.push({ k: 'kicker', size: sK, gap: 0.7 });
        tl.forEach((ln, j) => els.push({ k: 'title', ln, size: sT, gap: j === tl.length - 1 ? 0.62 : 0.12 }));
        const plain = b.was == null, sL = 0.066 * K, ll = plain && b.label ? balance(b.label, Math.max(12, Math.floor(b.layout.col.maxW / (sL * 0.52))), 3) : [];
        if (!plain) els.push({ k: 'was', size: sW, gap: 0.34 });
        els.push({ k: 'now', size: sN, gap: ll.length ? 0.22 : hasEnd ? 0.3 : 0 });
        ll.forEach((ln, j) => els.push({ k: 'label', ln, size: sL, gap: j < ll.length - 1 ? 0.3 : hasEnd ? 0.7 : 0 }));
        if (hasEnd) els.push({ k: 'end', size: sP * 1.9, gap: 0, box: true });
        const total = els.reduce((h, e) => h + e.size * (1 + e.gap), 0);
        // Alt alta diziliş: sütunun yüksekliği içeriğe göre değişir (iki satırlık başlık, saat). Ürün kalan yeri doldurur:
        // kısa sütunda büyür, uzun sütunda küçülür; ikisi birlikte kadrajı üstten alta kaplar.
        if (stacked) {
          const top = 0.88, low = BAND ? BAND[0] : -0.82, gap = product?.ground ? 0.145 : 0.1, room = top - low - gap - total, size = clamp(room / 2, 0.2, Math.min(0.36, aspect * 0.6)), slack = Math.max(0, room - 2 * size);
          const sy = top - slack * 0.4 - size;
          b.layout = { ...b.layout, product: { sx: 0, sy, size }, col: { ...b.layout.col, y: sy - size - gap - slack * 0.15 } };
        }
        const L = b.layout, col = L.col, P = L.product;
        let y = col.mode === 'top' ? col.y : col.y + total / 2;
        for (const e of els) { e.y = e.box ? y - e.size / 2 : y - e.size * 0.86; y -= e.size * (1 + e.gap); }
        // Uzun harfli karakterlerde başlık üstündeki satıra değmesin: gerçek harf sınırları ölçülür, eksik pay kadar yukarısı kayar.
        for (let j = els.length - 2; j >= 0; j--) { const e = els[j], f = els[j + 1]; if (f.box || !(e.ln || e.k === 'kicker')) continue; const lowE = e.y - inkOf(e.ln ?? String(b.kicker).toUpperCase(), F9(100), e.size)[1], topF = f.y + (f.ln ? inkOf(f.ln, F9(100), f.size)[0] : f.size * 0.74), d = (e.k === f.k ? 0.07 * e.size : 0.3 * Math.min(e.size, f.size)) - (lowE - topF); if (d > 0) for (let q = 0; q <= j; q++) els[q].y += d; }
        const at = (k) => els.find((e) => e.k === k), tLand = b.t0 + b.land, own = [];
        const add = (obj, x, yy) => { obj.position.set(x, yy, 0); overlay.add(obj, null); own.push(obj); return obj; };
        els.forEach((e, j) => {
          if (e.k === 'kicker') put(b, textPlane(String(b.kicker).toUpperCase(), { font: F9(90), size: sK, color: kickInk, align: col.align, letterSpacing: 0.12, ...hud }), col, e.y, 0, 'plane');
          if (e.k === 'title') put(b, textLetters(e.ln, { font: F9(220), size: sT, color: C.text, align: col.align, letterSpacing: -0.01, ...hud }), col, e.y, j * 0.06, 'letters');
          if (e.k === 'label') put(b, textPlane(e.ln, { font: F7(110), size: sL, color: C.text, align: col.align, ...hud }), col, e.y, b.land * 0.6 + 0.08 * j, 'plane');
        });
        // Eski fiyat ve üstünü çizen çizgi.
        const wasT = fit(textPlane(b.was ?? '', { font: F9(200), size: sW * 1.25, color: C.text, align: col.align, ...hud }), col.maxW), ww = wasT.userData.width * wasT.scale.x;
        const line = flat(1, sW * 0.11, C.accent, 1001), wasG = add(new THREE.Group(), col.x, at('was')?.y ?? 0);
        line.geometry.translate(0.5, 0, 0);
        line.position.set((left ? 0 : -ww / 2) - ww * 0.08, sW * 0.4, 0); line.rotation.z = -0.07;
        wasG.add(wasT, line);
        // Yeni fiyat: haneler eski fiyatın rakamlarından başlar, soldan sağa sırayla durur; sonuncusu vuruşta oturur.
        const nowG = add(new THREE.Group(), col.x, at('now').y), D = now.userData.digits, wd = (b.was ?? b.now).replace(/\D/g, '');
        now.scale.setScalar(fitN);
        nowG.add(now);
        const ring = add(new THREE.Mesh(new THREE.RingGeometry(0.47, 0.5, 96), new THREE.MeshBasicMaterial({ color: C.accent, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })), col.x + (left ? (now.userData.width * fitN) / 2 : 0), at('now').y + sN * 0.36);
        ring.renderOrder = 990;
        const nx0 = left ? col.x : col.x - (now.userData.width * fitN) / 2;
        (b.rects ??= []).push([nx0, nx0 + now.userData.width * fitN, at('now').y - 0.05, plain ? at('now').y + sN * 0.78 : at('was').y + sW + 0.04]);
        // Rozet: tırtıklı bir çıkartma; ürünün sağ üstünde (ürün yoksa fiyatın yanında).
        let badge = null;
        if (b.badge) {
          const r = left ? 0.2 : Math.min(0.17, aspect * 0.24), bl = String(b.badge).length > 6 ? balance(String(b.badge), Math.ceil(String(b.badge).length / 2), 2) : [String(b.badge)];
          const m = flat(2 * r, 2 * r, '#ffffff', 1002);
          m.material.map = tex2d(512, 512, (g, W) => {
            g.translate(W / 2, W / 2);
            g.fillStyle = C.accent; g.beginPath();
            for (let q = 0; q <= 360; q++) { const th = (q / 360) * Math.PI * 2, rr = W * 0.46 * (1 + 0.035 * Math.cos(th * 20)); q ? g.lineTo(Math.cos(th) * rr, Math.sin(th) * rr) : g.moveTo(rr, 0); }
            g.fill();
            g.strokeStyle = onAccent; g.globalAlpha = 0.3; g.lineWidth = 5; g.setLineDash([3, 13]); g.beginPath(); g.arc(0, 0, W * 0.385, 0, 7); g.stroke(); g.globalAlpha = 1;
            g.fillStyle = onAccent; g.textAlign = 'center'; g.textBaseline = 'middle';
            let px = bl.length > 1 ? 120 : 170; g.font = F9(px);
            const w = Math.max(...bl.map((t) => g.measureText(t).width));
            if (w > W * 0.62) { px *= (W * 0.62) / w; g.font = F9(px); }
            bl.forEach((t, q) => g.fillText(t, 0, (q - (bl.length - 1) / 2) * px * 1.02 + px * 0.04));
          });
          // Ürün yoksa yeni fiyatın sağında durur; oraya sığmıyorsa sütunun üstüne çıkar.
          const lim = aspect - r - 0.05, beside = nx0 + now.userData.width * fitN + r * 1.15, top = els[0].y + els[0].size + r + 0.05;
          const bx = P.size ? clamp(P.sx + P.size * (left ? 0.62 : 0.74), -lim, lim) : beside <= lim ? beside : left ? col.x + r : col.x, by = P.size ? P.sy + P.size * 0.62 : beside <= lim ? at('now').y + sN * 0.5 : top;
          badge = add(m, bx, by);
          b.rects.push([bx - r, bx + r, by - r, by + r]);
        }
        // Bitiş: düz etiket ("ENDS SUNDAY") ya da geri sayan saat ("ENDS IN 11:59:42").
        let clock = null;
        const tEnd = tLand + 0.5, e = at('end');
        if (b.timer != null) {
          const Fi = `900 120px Inter`, lab = textPlane(String(b.ends ?? 'Ends in').toUpperCase(), { font: Fi, size: sP, color: ink, align: 'left', letterSpacing: 0.04, ...hud }), odo = odometer(b.timer, { font: Fi, size: sP, color: ink, align: 'left' });
          const pad = sP * 0.8, gp = sP * 0.45, Wp = lab.userData.width + gp + odo.userData.width + 2 * pad, x0 = left ? pad : -Wp / 2 + pad, bgp = plate(Wp, sP * 1.9, 0.5, C.text, 998), g = add(new THREE.Group(), col.x, e.y);
          bgp.position.x = left ? Wp / 2 : 0; lab.position.set(x0, -sP * 0.36, 0); odo.position.set(x0 + lab.userData.width + gp, -sP * 0.36, 0);
          g.add(bgp, lab, odo);
          const parts = b.timer.split(':').map(Number), T0 = parts.reduce((s, v) => s * 60 + v, 0), widths = b.timer.split(':').map((p) => p.length);
          const digitsAt = (T) => { const out = []; let rest = Math.max(0, T); for (let q = parts.length - 1; q >= 0; q--) { const v = q ? rest % 60 : rest; rest = Math.floor(rest / 60); out.unshift(String(v).padStart(widths[q], '0').slice(-widths[q])); } return out.join(''); };
          clock = { g, odo, digitsAt, T0, mats: [bgp.material, lab.material, ...odo.userData.mats] };
          b.rects.push([left ? col.x : col.x - Wp / 2, (left ? col.x : col.x - Wp / 2) + Wp, e.y - e.size / 2, e.y + e.size / 2]);
        } else if (b.ends != null) put(b, buttonMesh(String(b.ends).toUpperCase(), sP, C.text, ink, col.align), col, e.y, 0, 'button', { t0: tEnd });
        const nd = D.length, settle = D.map((_, q) => b.roll + (b.land - b.roll) * (nd > 1 ? 0.5 + (0.5 * q) / (nd - 1) : 1)), start = D.map((d, q) => +(wd[wd.length - nd + q] ?? 9));
        rigs.set(b, {
          // Rakam yerine oturunca ürün de hafifçe zıplar.
          pose(time, p) { const x = time - tLand; return x > 0 && p.size ? { ...p, size: p.size * (1 + 0.09 * Math.exp(-x * 7) * Math.cos(x * 15)) } : p; },
          update(time) {
            const l = time - b.t0, x = time - tLand, on = l >= 0 && (final || time < b.t1), out = final ? 1 : smoothstep(0, 0.28, b.t1 - time);
            for (const o of own) o.visible = on;
            if (!on) return;
            // Eski fiyat
            const a = clamp((l - 0.3) / 0.25), st = Easing.outCubic(clamp((l - b.strike) / 0.22));
            wasT.material.opacity = a * (1 - 0.28 * st) * out; if (!plain) wasG.position.y = at('was').y - (1 - Easing.outCubic(a)) * 0.05; else wasG.visible = false;
            line.visible = st > 0; line.scale.x = Math.max(1e-4, ww * 1.16 * st); line.material.opacity = out;
            // Yeni fiyat
            nowG.visible = l >= b.roll - 0.02;
            const na = clamp((l - b.roll) / 0.14) * out, punch = x > 0 ? 0.2 * Math.exp(-x * 8) * Math.cos(x * 17) : 0;
            for (const m of now.userData.mats) m.opacity = na;
            nowG.scale.setScalar((0.86 + 0.14 * clamp((l - b.roll) / 0.2)) * (1 + punch) * (1 + (x > 0 ? 0.02 * beatPulse((time * bpm) / 60, 5) : 0)));
            D.forEach((d, q) => {
              const u = clamp((l - b.roll) / (settle[q] - b.roll)), xs = l - settle[q], travel = 10 * (1 + q) + ((start[q] - d.d + 10) % 10);
              if (plain) return now.userData.set(q, d.d);
              now.userData.set(q, d.d + travel * (1 - Easing.outCubic(u)) + (xs > 0 ? 0.2 * Math.exp(-xs * 10) * Math.sin(xs * 26) : 0));
            });
            const ru = clamp(x / 0.7);
            ring.visible = x > 0 && ru < 1; ring.scale.setScalar(sN * (1.6 + 2.4 * (1 - (1 - ru) ** 3))); ring.material.opacity = 0.5 * (1 - ru) * out;
            if (badge) {
              const s = spring({ frame: (x - 0.18) * fps, fps, stiffness: 260, damping: 12 });
              badge.visible = x > 0.18; badge.scale.setScalar(Math.max(1e-4, s)); badge.rotation.z = 0.2 - (1 - Math.min(1, s)) * 1.3 + 0.04 * Math.sin(time * 2.4); badge.material.opacity = out;
            }
            if (clock) {
              const lt = time - tEnd, s = spring({ frame: lt * fps, fps, stiffness: 170, damping: 15 }), sec = Math.max(0, Math.floor(lt)), cur = clock.digitsAt(clock.T0 - sec), prev = clock.digitsAt(clock.T0 - sec + 1), f = 1 - io((lt - sec) / 0.22);
              clock.g.visible = lt > 0; clock.g.scale.setScalar(Math.max(1e-4, 0.7 + 0.3 * s));
              for (const m of clock.mats) m.opacity = clamp(s * 1.5) * out;
              for (let q = 0; q < cur.length; q++) clock.odo.userData.set(q, +cur[q] + (sec && cur[q] !== prev[q] ? f : 0));
            }
            if (x > 0) { boost = Math.max(boost, 0.11 * Math.exp(-x * 8)); shake += 0.035 * Math.exp(-x * 10) * Math.sin(x * 64); }
          },
        });
      };

      // Etiket: ürünün üstündeki bir noktaya değen halka + nokta, oradan etikete giden çizgi. Yeri her karede ürünün
      // o anki duruşundan hesaplanır (bkz. animate), bu yüzden burada yalnızca parçalar kurulur.
      const addCallout = (b) => {
        const g = new THREE.Group(), K = (aspect > 1.25 ? 1.2 : 1) * (b.type === 'feature' ? 1.25 : 1), ink = luma(C.text) >= 0.5 ? '#16141f' : '#ffffff';
        const disc = (r, color, order) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = order; return m; };
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.021, 0.026, 48), new THREE.MeshBasicMaterial({ color: C.text, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        ring.renderOrder = 995;
        const line = flat(1, 0.006, C.text, 996);
        line.geometry.translate(0.5, 0, 0);
        // Klasik reklamda her tasarımda okunaklı kalsın diye hep Inter; ışık sahnesinde markanın yazı karakteri.
        const label = ST && face ? buttonMesh(String(b.callout), 0.04 * K, C.text, ink, 'center', face.display.family, face.display.weight) : buttonMesh(String(b.callout), 0.04 * K, C.text, ink, 'center');
        label.renderOrder = 999;
        g.add(ring, line, disc(0.017, C.text, 997), disc(0.011, C.accent, 998), label);
        overlay.add(g, null);
        items.push({ b, obj: g, kind: 'callout', delay: CALL, y: 0, s: 1, w: label.userData.width, h: 0.04 * K * 1.9, side: b.side ? (b.side === 'left' ? -1 : 1) : DV ? (b.edge === 'right' ? -1 : 1) : b.type === 'feature' && aspect > 1.25 ? -1 : 1 });
      };
      // Işık sahnesinde yazılar: ürünün üstüne değil, yanındaki ya da üstündeki koyu boşluğa dizilir (bkz. stageLayout).
      // Işık sahnesinde fiyat: (eski fiyat üstü çizili) → büyük fiyat → altındaki satır; vuruşla yerine oturur.
      const stagePrice = (b) => {
        const col = b.layout.col, K = col.scale ?? 1, els = [], L = col.align === 'left', s = Math.min(L ? 0.4 : 0.3, col.maxW / (widthOf(b.now, F9(300), 1, -0.02) || 1)), sK = 0.056 * K, sG = 0.066 * K;
        if (b.kicker) els.push({ obj: textPlane(String(b.kicker).toUpperCase(), { font: F9(110), size: sK, color: kickInk, align: col.align, letterSpacing: 0.12, ...hud }), size: sK, kind: 'plane', gap: 0.7 });
        const T = 0.115 * K; (b.title ? (Array.isArray(b.title) ? linesOf(b.title) : wrapTo(b.title, F9(220), T, col.maxW)) : []).forEach((ln, i, A) => els.push({ obj: textLetters(ln, { font: F9(220), size: T, color: C.text, align: col.align, letterSpacing: -0.01, ...hud }), size: T, kind: 'letters', gap: i === A.length - 1 ? 0.3 : 0.1 }));
        if (b.was != null) { const o = 0.09 * K, g = new THREE.Group(), t = textPlane(b.was, { font: F9(200), size: o, color: C.text, align: col.align, ...hud }), w = t.userData.width, line = flat(w * 1.14, o * 0.1, C.accent, 1001); line.position.set(L ? w / 2 : 0, o * 0.33, 0); line.rotation.z = -0.06; g.add(t, line); t.material.opacity = 0.75; g.userData.width = w; g.userData.ink = t.userData.ink; els.push({ obj: g, size: o, kind: 'was', gap: 0.2 }); }
        els.push({ obj: textLetters(b.now, { font: F9(400), size: s, color: C.accent, align: col.align, letterSpacing: -0.02, ...hud }), size: s, kind: 'letters', gap: 0.12 });
        for (const ln of b.label ?? b.body ? wrapTo(b.label ?? b.body, F7(110), sG, col.maxW) : []) els.push({ obj: textPlane(ln, { font: F7(120), size: sG, color: C.text, align: col.align, ...hud }), size: sG, kind: 'plane', gap: 0.35 });
        const pill = [b.badge, b.ends].filter(Boolean).join('  ·  ');
        if (pill) { els.at(-1).gap += 0.5; els.push({ obj: buttonMesh(pill.toUpperCase(), 0.05 * K, C.text, luma(C.text) >= 0.5 ? '#16141f' : '#ffffff', col.align, face?.display.family, face?.display.weight), size: 0.05 * 1.9 * K, kind: 'button', gap: 0.3 }); }
        stack(b, els, col); return stageFit(b);
      };
      const stageText = (b) => {
        const L = (b.layout = stageLayout(b.type, aspect, !!b.callout)); if (prod.garnish && aspect < 0.9 && !MACRO.includes(b.type)) L.product.sx = -0.1 * aspect; /* kenardaki dilim kadrajdan taşmasın */ const col = L.col, tall = aspect < 0.9, wide = aspect > 1.25;
        if (b.type === 'price') return stagePrice(b);
        if (b.type !== 'hero' && b.type !== 'reveal') { if (b.type === 'feature' && b.callout) addCallout(b); flow(b, { ...b, balanced: true }, MACRO.includes(b.type) ? 'feature' : b.type, col); return stageFit(b); }
        // Açılış ve ad: aralıklı küçük başlık, büyük ad, ince çizgi, slogan.
        const els = [], hero = b.type === 'hero', sK = wide ? 0.05 : 0.046, sT = hero ? (wide ? 0.27 : tall ? 0.2 : 0.23) : 0.1, sG = wide ? 0.066 : tall ? 0.056 : 0.06, tl = wrapText(b.tagline, Math.max(18, Math.round(col.maxW / (sG * 0.5))));
        if (b.kicker) els.push({ obj: textPlane(String(b.kicker).toUpperCase(), { font: F9(90), size: sK, color: kickInk, align: 'center', letterSpacing: 0.34, ...hud }), size: sK, kind: 'plane', gap: hero ? 1 : 0.6 });
        const nl = linesOf(b.title), lines = nl.length === 1 && widthOf(nl[0], F9(220), sT, 0.05) > col.maxW * 1.5 ? wrapTo(nl[0], F9(220), sT * 0.72, col.maxW) : nl, sL = lines.length > 1 ? sT * 0.72 : sT;
        lines.forEach((ln, j) => els.push({ obj: textLetters(ln, { font: F9(220), size: sL, color: C.text, align: 'center', letterSpacing: 0.05, ...hud }), size: sL, kind: 'letters', gap: j === lines.length - 1 ? 0.3 : 0.08 }));
        if (b.title && tl.length) { const bar = flat(0.3, 0.008, C.accent, 1000); bar.userData.width = 0.3; els.push({ obj: bar, size: 0.008, kind: 'bar', gap: 6 }); }
        tl.forEach((ln) => els.push({ obj: textPlane(ln, { font: F7(90), size: sG, color: C.text, align: 'center', ...hud }), size: sG, kind: 'plane', gap: 0.42 }));
        stack(b, els, col);
        stageFit(b);
      };
      // Yakın çekimde (detail, splash, spray) kadrajı dolduran ürün perdenin altında bütünüyle kaybolur.
      // Yazı üstteyse (geniş olmayan formatlar): ürün, yazının bittiği yerle alt kenar arasındaki boşluğu doldurur (uzun yazıda küçülür,
      // kısa yazıda büyür) ve yazının arkasına fon renginde yumuşak bir perde iner: yazı hiçbir zaman parlak bir yüzeyin üstünde kalmaz.
      const stageFit = (b) => {
        const L = b.layout, texts = (b.rects ?? []).filter((r) => r[3] - r[2] < 0.6);
        // Geniş makroda komşu parça (kadeh, kapak) yazı sütununa taşabilir: yazının ardına fon renginde, soldan yumuşayan bir perde iner
        // (aydınlık düzende inmez: koyu yazı zaten okunur, beyaz perde ürünü siler).
        if (b.type === 'detail' && L.col.mode === 'center' && texts.length && ST.rig !== 'bright') {
          const x0 = L.col.x - 0.85, w = aspect - x0, veil = flat(w, 2, back[0], 800);
          veil.material.map = tex2d(256, 4, (g, W, Hh) => { const gr = g.createLinearGradient(0, 0, W, 0), k = 0.75 / w; for (let j = 0; j <= 12; j++) { const u = j / 12; gr.addColorStop(u * k, `rgba(255,255,255,${(u * u * (3 - 2 * u)).toFixed(3)})`); } gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, W, Hh); });
          veil.position.set(x0 + w / 2, 0, 0); veil.userData.lint = { kind: 'shade', solid: [0.75 / w, 0, 1, 1] }; // vithree lint: bu yerde perde bütünüyle örter
          overlay.add(veil, null);
          items.push({ b, obj: veil, kind: 'shade', delay: 0, y: 0, s: 1, cut: true });
        }
        if (L.col.mode !== 'top' || !texts.length) return;
        const low = Math.min(...texts.map((r) => r[2])), tall = aspect < 0.9, whole = ![...MACRO, 'text', 'quote', 'logo'].includes(b.type);
        if (whole) { const top = low - (b.callout ? 0.16 : 0.09), floor = b.type === 'cta' ? -0.88 : tall ? -0.78 : -0.8, size = clamp((top - floor) / 2, 0.2, 0.56); b.layout = { ...L, product: { ...L.product, size, sy: top - size } }; }
        // Yakın çekim: bakılan yer yazıyla alt kenar arasındaki boşluğa sığar ve orada ortalanır.
        const macro = MACRO.includes(b.type), P = b.layout.product, space = low - 0.08 + 0.94;
        if (b.type === 'detail') { const size = Math.min(P.size, (space / 2) * 0.96); b.layout = { ...b.layout, product: { ...P, size, sy: Math.min(P.sy, low - 0.08 - size) } }; }
        const h = 1 - low + 0.42, solid = (1 - low + 0.02) / h, veil = flat(aspect * 2, h, back[0], 800);
        veil.material.map = tex2d(4, 128, (g, W, Hh) => { const gr = g.createLinearGradient(0, 0, 0, Hh); if (macro) { const k = solid; for (let j = 0; j <= 10; j++) { const u = j / 10; gr.addColorStop(k + (1 - k) * u, `rgba(255,255,255,${(1 - u * u * (3 - 2 * u)).toFixed(3)})`); } } else { gr.addColorStop(0, 'rgba(255,255,255,0.94)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); } g.fillStyle = gr; g.fillRect(0, 0, W, Hh); });
        veil.position.set(0, 1 - h / 2, 0); if (macro) veil.userData.lint = { kind: 'shade', solid: [0, 1 - solid, 1, 1] };
        overlay.add(veil, null);
        items.push({ b, obj: veil, kind: 'shade', delay: 0, y: veil.position.y, s: 1, cut: macro });
      };
      // ── Aygıtlı film: yönetmen, yazı düzeni ve duruşlar ──
      // Klasik reklamda aygıt hareket eder (kamera sabit), ışık sahnesinde kamera aygıtın çevresinde gezer. İkisi de aynı duruşu kullanır:
      // project() o duruşta bir noktanın ekrandaki yerini verir, kadraj buna göre hesaplanır.
      const probe = new THREE.PerspectiveCamera(FOV, aspect, 0.001, 200), pv = new THREE.Vector3(), eul = new THREE.Euler(), TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const orbit = (cam, p) => { // ışık sahnesi: kamera f'nin çevresinde; f ekranın (x, y) yerine düşsün diye çevrilir
        const d = 1 / (p.S * TAN), ce = Math.cos(p.rx), x = -Math.sin(p.ry) * ce, y = Math.sin(p.rx), z = Math.cos(p.ry) * ce;
        cam.position.set(p.f.x + x * d, Math.max(0.006, p.f.y + y * d), p.f.z + z * d); cam.lookAt(p.f); cam.updateMatrixWorld();
        const e = cam.matrixWorld.elements, u = -p.x * d * TAN, v = -p.y * d * TAN;
        cam.lookAt(p.f.x + e[0] * u + e[4] * v, p.f.y + e[1] * u + e[5] * v, p.f.z + e[2] * u + e[6] * v); cam.updateMatrixWorld();
      };
      const project = ST ? (p, q) => { orbit(probe, p); pv.copy(q).project(probe); return [pv.x * aspect, pv.y]; }
        : (p, q) => { pv.copy(q).sub(p.f).multiplyScalar(p.S * HALF).applyEuler(eul.set(p.rx, p.ry, 0)); const w = DIST / (DIST - pv.z); return [((pv.x / HALF) + p.x) * w, ((pv.y / HALF) + p.y) * w]; };
      const director = DV ? createDirector({ blocks, devices: gadgets, aspect, fps, project, stage: !!ST, wipe: (b, time) => -aspect + 2 * aspect * io((time - b.tw) / WIPE) }) : null;
      const logoTex = (DV || blocks.some((b) => b.type === 'release')) && spec.brand?.logo ? await picture(asset(spec.brand.logo), spec.brand.logo) : null;
      /** Sözcük sözcük beliren satır: her sözcük kendi düzlemidir; i0 satırın ilk sözcüğünün sırasıdır. */
      const words = (line, { font, size, color, align, i0 = 0, n = 1 }) => {
        const g = new THREE.Group(), total = widthOf(line, font, size), x0 = align === 'left' ? 0 : -total / 2, W = line.split(' ');
        W.forEach((w, i) => { const m = textPlane(w, { font, size, color, align: 'left', ...hud }); m.position.x = x0 + widthOf(W.slice(0, i).join(' ') + (i ? ' ' : ''), font, size); m.userData.i = i0 + i; g.add(m); });
        g.userData.text = W.join(' '); g.userData.em = size; g.userData.ink = inkOf(W.join(' '), font, size); W.forEach((w, i) => { g.children[i].userData.width ??= widthOf(w, font, size); }); g.userData.width = total; g.userData.step = Math.min(beat / 4, 0.9 / n); return g;
      };
      const badgeMesh = (v, size) => {
        const icon = isObj(v) ? v.icon : v, [small, label] = isObj(v) ? [v.small ?? BADGES[icon][0], v.label ?? BADGES[icon][1]] : BADGES[icon], ink = contrast(C.text, C.bg[1]) >= 4 ? C.text : onAccent, on = luma(ink) > 0.5 ? '#121318' : '#ffffff', q = 200;
        ruler.font = F9(66); const wl = ruler.measureText(label).width; ruler.font = F7(36); const W = Math.ceil(Math.max(wl, ruler.measureText(small).width) + 196 + 44), m = flat((W / q) * size, size, '#ffffff', 1000);
        m.material.map = tex2d(W, q, (g) => {
          g.fillStyle = ink; g.beginPath(); g.roundRect(0, 0, W, q, 44); g.fill();
          g.strokeStyle = g.fillStyle = on; g.lineWidth = 9; g.lineJoin = 'round'; const R = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); };
          if (icon === 'phone') { R(74, 42, 62, 116, 14); g.fillRect(94, 138, 22, 7); } else if (icon === 'tablet') { R(58, 46, 94, 108, 13); g.fillRect(92, 134, 26, 7); } else if (icon === 'desktop') { R(48, 50, 114, 78, 11); g.fillRect(80, 146, 50, 9); } else { R(48, 52, 114, 96, 13); g.fillRect(48, 78, 114, 8); }
          g.textBaseline = 'middle'; g.font = F7(36); g.globalAlpha = 0.8; g.fillText(small, 188, 64); g.globalAlpha = 1; g.font = F9(66); g.fillText(label, 186, 126);
        });
        m.userData.width = (W / q) * size; m.userData.lint = { kind: 'badge' }; /* vithree lint */ return m;
      };
      /** Rozetler yan yana tek satırdır (h: boyu); hem aygıtlı hem ürünlü çağrı sahnesinde düğmenin altına dizilir. */
      const badgeRow = (badges, h, col, els) => {
        if (els.length) els.at(-1).gap += 0.35;
        const g = badges.map((v) => badgeMesh(v, h)), gap = h * 0.18, total = g.reduce((w, m) => w + m.userData.width, 0) + gap * (g.length - 1), k = Math.min(1, col.maxW / total);
        let x = col.align === 'left' ? 0 : (-total * k) / 2;
        g.forEach((m, i) => { m.geometry.scale(k, k, 1); m.geometry.translate(x + (m.userData.width * k) / 2, i < g.length - 1 ? (-h * k) / 2 : 0, 0); x += (m.userData.width + gap) * k; els.push({ obj: m, size: i < g.length - 1 ? 0 : h * k, kind: 'button', gap: 0.4 }); });
      };
      /** Yazı sütunu: { x, align, maxW, mode, y } → öğeleri dizer. Büyüklükler biçime göredir (T: başlık, G: gövde). */
      const caption = (b, col, { T, G, K }, c = b, extra) => { // c: yazıların içeriği (önce/sonra sahnesinde iki ayrı içerik)
        const els = [], add = (obj, size, kind, gap) => els.push({ obj, size, kind, gap }), big = b.type === 'hero' || b.type === 'release';
        if (logoTex && (big || b.type === 'cta')) { const ar = logoTex.image.width / logoTex.image.height || 1, h = T * (big ? 0.62 : 0.8), m = flat(ar * h, h, '#ffffff', 1000); m.material.map = logoTex; m.userData.width = ar * h; m.userData.lint = { kind: 'logo' }; m.geometry.translate(col.align === 'left' ? (ar * h) / 2 : 0, 0, 0); add(m, h, 'bar', 0.3); }
        if (c.kicker) add(textPlane(String(c.kicker).toUpperCase(), { font: F9(110), size: K, color: ST || c.first ? C.text : C.accent, /* sahnede vurgu rengi ışık lekesinin üstünde erir */ align: col.align, letterSpacing: 0.14, ...hud }), K, 'plane', 0.72);
        if (b.type === 'release') add(buttonMesh(String(b.version), T * 1.15, C.accent, C.buttonText ?? C.bg[1], col.align, face?.display.family, face?.display.weight), T * 1.15 * 1.9, 'button', 0.2);
        if (b.type === 'stat') { const s = Math.min(0.42, (col.maxW / Math.max(2, String(b.value ?? '').length)) * 1.5); add(textLetters(String(b.value ?? ''), { font: F9(300), size: s, color: C.accent, align: col.align, letterSpacing: -0.03, ...hud }), s, 'letters', 0.16); if (b.label) wrapTo(b.label, F9(120), T * 0.62, col.maxW).forEach((ln, i, L) => add(textPlane(ln, { font: F9(160), size: T * 0.62, color: C.text, align: col.align, ...hud }), T * 0.62, 'plane', i === L.length - 1 ? 0.6 : 0.16)); }
        // Başlık üç satıra taşıyorsa ve biraz küçülünce ikiye iniyorsa küçülür.
        if (typeof c.title === 'string') { const at = (s) => wrapTo(c.title, F9(220), s, col.maxW).length; if (at(T) > 2 && at(T * 0.82) < at(T)) T *= 0.82; }
        const lines = Array.isArray(c.title) ? linesOf(c.title) : c.title ? wrapTo(c.title, F9(220), T, col.maxW) : [], n = lines.join(' ').split(' ').length;
        let i0 = 0; lines.forEach((ln, i) => { add(words(ln, { font: F9(260), size: T, color: C.text, align: col.align, i0, n }), T, 'words', i === lines.length - 1 ? 0.5 : 0.1); i0 += ln.split(' ').length; });
        const under = c.tagline ?? c.body ?? c.date;
        if (under) wrapTo(under, F7(110), G, col.maxW).slice(0, 4).forEach((ln) => add(textPlane(ln, { font: F7(120), size: G, color: C.text, align: col.align, ...hud }), G, 'plane', 0.4));
        if (b.button) { if (els.length) els.at(-1).gap += 0.5; add(buttonMesh(b.button, G * 1.15, C.accent, C.buttonText ?? C.bg[1], col.align, face?.display.family, face?.display.weight), G * 1.15 * 1.9, 'button', 0.42); }
        if (b.badges) badgeRow(b.badges, G * 2.4, col, els);
        if (b.handle) add(textPlane(b.handle, { font: F9(120), size: G * 1.05, color: C.text, align: col.align, ...hud }), G * 1.05, 'plane', 0.3);
        stack(b, els, col, extra);
        return Math.min(...(b.rects ?? []).map((r) => r[2]), col.y);
      };
      const deviceText = (b) => {
        const wide = aspect > 1.25, tall = aspect < 0.9, reel = aspect < 0.7, m = wide ? 0.16 : aspect * 0.1, D = director, both = D && D.duo(b), dev = D?.deviceOf(b), kind = dev?.kind, slim = kind === 'phone' || kind === 'tablet', off = !D || D.hidden(b);
        const bars = b.type === 'step' && steps > 1 && spec.pager !== false, top = (reel ? 0.74 : tall ? 0.85 : 0.87) - (bars && !wide ? 0.045 : 0) /* adım çubuğu yazının üstünde durur (bkz. pagers) */, size = wide ? { T: 0.155, G: 0.066, K: 0.046 } : reel ? { T: 0.108, G: 0.052, K: 0.036 } : tall ? { T: 0.115, G: 0.056, K: 0.038 } : { T: 0.122, G: 0.058, K: 0.04 };
        const large = (k) => ({ ...size, T: size.T * k }), center = { x: 0, align: 'center', maxW: aspect * (wide ? 1.5 : 1.74), mode: 'top', y: top };
        b.edge = null;
        if (off) { if (b.type === 'text' || b.type === 'quote') flow(b, b, b.type, { ...center, maxW: aspect * 1.7, mode: 'center', y: 0 }); else caption(b, { ...center, maxW: aspect * 1.6, mode: 'center', y: reel ? 0.06 : 0.02 }, large(b.type === 'release' ? 1.35 : 1)); return; }
        // Önce/sonra: iki içerik aynı sütunda, silme çizgisi geçerken yer değiştirir.
        const cmp = b.type === 'compare', say = (col, sz) => (cmp ? Math.min(caption(b, col, sz, { ...b.before, kicker: b.before.label ?? 'Before', first: true }, { t1: b.tw + WIPE * 0.42, fade: 0.2 }), caption(b, col, sz, { ...b.after, kicker: b.after.label ?? 'After' }, { t0: b.tw + WIPE * 0.5 })) : caption(b, col, sz));
        // Ekranda gösterilen en alt yer (0 üst, 1 alt): telefon alttan taşarken orası kadrajda kalmalı.
        const shown = [...(b.moves ?? []).map((m) => m.at[1]), ...(b.box ? [b.box[1] + b.box[3]] : []), ...(b.callout && Array.isArray(b.at) ? [b.at[1]] : [])].map((y) => dev.toView(b.last, [0.5, y], b.scrollEnd)[1]), room = shown.length ? clamp(1 / (Math.max(...shown) + 0.12) - 1, 0, 9) : 9;
        const bleedSide = 0.3, named = cmp || b.kicker || b.title || b.body || b.type === 'stat' || b.type === 'cta' || b.type === 'hero';
        if (!named) { D.frame(b, slim || !wide ? [-aspect * 0.93, aspect * 0.93, reel ? -0.78 : -0.92, reel ? 0.8 : 0.92] : [-aspect + 0.12, aspect - 0.12, -0.93, 0.93], null, { ry: [0.07, -0.05], rx: [0.07, 0.02] }); if (b.callout) addCallout(b); return; }
        if (!wide || (b.type === 'hero' && !slim)) {
          // Yazı üstte, aygıt altta: alttan (gerekirse) taşar.
          b.edge = 'top';
          const low = say(center, b.type === 'hero' ? { ...large(wide ? 1.4 : 1.32), G: size.G * (wide ? 1.3 : 1.12) } : b.type === 'cta' ? large(1.14) : size), y1 = low - (wide ? 0.05 : 0.075), y0 = reel ? -0.8 : -0.92;
          const flush = b.type === 'hero' || b.type === 'cta' || b.type === 'stat' || cmp || (slim && !b.region) /* yalnız ekran gösteren sahne: telefon alttan taşıp kadrajı doldurur */, still = b.type === 'step' || b.type === 'demo', bleed = !flush ? 0 : kind === 'laptop' || kind === 'desktop' ? (wide ? 1.15 : 0) : slim ? Math.min(room, b.type === 'feature' || still ? 0.55 : 0.4) : wide ? 1.5 : b.type === 'hero' ? 0.45 : 0.15;
          D.frame(b, [-aspect * (wide ? 0.8 : 0.93), aspect * (wide ? 0.8 : 0.93), y0, y1], 'top', { bleed, ...(flush && !still ? { ry: b.type === 'cta' ? [-0.2, -0.1] : [0.16, 0.05], rx: [0.16, 0.06] } : { ry: [0.1, 0.03], rx: [0.06, 0.03] }) });
        } else {
          // Geniş biçim: yazı bir yanda, aygıt öbür yanda. Yan, bölgenin daha büyük görüneceği taraftır (eşitse önceki sahneninki).
          // Işık sahnesinde bilgisayara yaklaşma: ekran kadrajı doldurur, yazı sahne renginde bir perdenin üstünde kalır. (Aygıt yazının yanında bütünüyle
          // durmak zorunda kalsaydı ortadaki bir bölgeye hiç yaklaşılamaz, kadrajın yarısı boş kalırdı.)
          const near = ST && b.region && (kind === 'laptop' || kind === 'desktop');
          const w = b.type === 'cta' || b.type === 'hero' ? 1.42 : b.type === 'stat' ? 1.3 : slim ? 1.42 : 1.16, gap = 0.12, points = [...(b.moves ?? []).map((m) => m.at[0]), ...(b.box ? [b.box[0] + b.box[2]] : []), ...(b.callout && Array.isArray(b.at) ? [b.at[0]] : [])], // gösterilen yer kadrajda kalmalı
            over = both ? 0.12 : slim ? -0.1 : near ? 0 : b.region ? -0.08 : ST && !b.region && kind === 'laptop' && points.every((x) => x < 0.95) ? 0.2 : kind === 'browser' && points.every((x) => x < 0.72) ? (b.type === 'cta' ? 0.72 : 0.52) : b.type === 'cta' ? bleedSide : !ST && ((kind === 'laptop' && points.every((x) => x < 0.95)) || (kind === 'desktop' && points.every((x) => x < 0.8))) ? 0.34 /* yandan taşan yalnız gövdedir; ışık sahnesinde kamera zaten yaklaşır, düğme kesilirdi */ : 0.12, bleed = slim && !b.region ? Math.min(room, both ? 0.12 : 0.42) : ST && !b.region && kind === 'laptop' && !both ? 0.34 /* klavye alttan taşar: ekran büyür */ : 0, /* geniş kadrajda bütünüyle görünen telefon küçücük kalır: alttan taşar */ yz = slim && !b.region && bleed < 0.2 && !both ? 0.95 : 0.88 /* bütünüyle görünmesi gereken telefon kadrajı boydan boya kaplar */, L = [-aspect + m + w + gap, aspect + over, -yz, yz], R = [-aspect - over, aspect - m - w - gap, -yz, yz];
          const turn = b.type === 'cta' || b.type === 'hero' ? [0.34, 0.24] : b.type === 'stat' ? [0.3, 0.2] : slim ? [0.24, 0.13] : [0.15, 0.06], opt = (s) => ({ ry: turn.map((v) => -s * v), rx: [0.07, 0.035], bleed });
          let side = near && b.region[0] + b.region[2] / 2 < 0.4 ? 'right' : 'left';
          if (b.region && !near) { const l = D.solve(b, L, 'left', opt(1)).b.S, r = D.solve(b, R, 'right', opt(-1)).b.S, i = blocks.indexOf(b), was = blocks[i - 1]?.edge; side = Math.abs(l / r - 1) < 0.08 ? (was === 'right' ? 'right' : 'left') : l > r ? 'left' : 'right'; }
          const s = side === 'left' ? 1 : -1; D.frame(b, s > 0 ? L : R, near ? null : side, near ? { ...opt(s), maxZoom: 3.6 } : opt(s)); b.edge = side;
          if (near) {
            const W2 = m + w + 0.5, k = (m + w - 0.06) / W2, veil = flat(W2, 2, back[0], 800);
            veil.material.map = tex2d(256, 4, (g, W, Hh) => { const gr = s > 0 ? g.createLinearGradient(0, 0, W, 0) : g.createLinearGradient(W, 0, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); for (let j = 0; j <= 10; j++) { const u = j / 10; gr.addColorStop(k + (1 - k) * u, `rgba(255,255,255,${(1 - u * u * (3 - 2 * u)).toFixed(3)})`); } g.fillStyle = gr; g.fillRect(0, 0, W, Hh); });
            veil.position.set(s * (-aspect + W2 / 2), 0, 0); veil.userData.lint = { kind: 'shade', solid: s > 0 ? [0, 0, k, 1] : [1 - k, 0, 1, 1] };
            overlay.add(veil, null); b.near = side; items.push({ b, obj: veil, kind: 'shade', delay: 0, y: 0, s: 1, near: side });
          }
          say({ x: s > 0 ? -aspect + m : aspect - m - w, align: 'left', maxW: w, mode: 'center', y: 0 }, b.type === 'hero' ? { ...large(1.5), G: size.G * 1.2 } : b.type === 'cta' ? { ...large(1.3), G: size.G * 1.1 } : slim && !b.region ? { T: size.T * 1.3, G: size.G * 1.12, K: size.K * 1.1 } : size);
        }
        if (b.callout) addCallout(b);
      };
      // Önce/sonra: "önce" hâlini örten soluk perde ve silme çizgisi (fotoğraf kartında çizgi kartın kendisindedir).
      const curtain = (b, img) => {
        const veil = flat(aspect * 2, 2, luma(C.text) >= 0.5 ? '#14141b' : '#ecebf1', 900);
        overlay.add(veil, null);
        items.push({ b, obj: veil, kind: 'veil', delay: 0, y: 0, s: 1, card: img });
        if (img) return;
        const line = flat(0.014, 2, C.text, 990);
        overlay.add(line, null);
        items.push({ b, obj: line, kind: 'wipe', delay: 0, y: 0, s: 1 });
      };
      const buildLogo = (b, Lb, mark) => {
          // Amblem (görsel ya da 3B ürün) → marka adı → çizgi → slogan; arkadan bir halka açılır.
          const col = (Lb ?? b.layout).col, els = [], K = aspect > 1.25 ? 1.35 : 1, sN = 0.24 * K, sT = 0.066 * K, tl = wrapText(b.tagline, Math.max(22, Math.round(aspect * 26)));
          if (mark) {
            const ar = mark.image.width / mark.image.height || 1, h = Math.min(0.56 * K, (col.maxW * 0.8) / ar), motion = createLogoMotion(mark.image, { h, move: b.move ?? brandLogo.move ?? 'pop', accent: C.accent, fps });
            els.push({ obj: motion.mesh, size: h, kind: 'logo', gap: 0.3, box: true, extra: { motion } });
          }
          const nl = linesOf(b.title), sL = sN * (nl.length > 1 ? 0.78 : 1), lines = nl.length === 1 && widthOf(nl[0], F9(220), sL) > col.maxW * 1.35 ? wrapTo(nl[0], F9(220), sL * 0.8, col.maxW) : nl;
          lines.forEach((ln, j) => els.push({ obj: textLetters(ln, { font: F9(220), size: sL, color: C.text, align: 'center', letterSpacing: -0.01, ...hud }), size: sL, kind: 'letters', gap: j === lines.length - 1 ? 0.25 : 0.08 }));
          if (els.length && tl.length) { const bar = flat(0.44 * K, 0.016, C.accent, 1000); bar.userData.width = 0.44 * K; els.push({ obj: bar, size: 0.016, kind: 'bar', gap: 3.5 }); }
          tl.forEach((ln) => els.push({ obj: textPlane(ln, { font: F7(90), size: sT, color: C.text, align: 'center', ...hud }), size: sT, kind: 'plane', gap: 0.4 }));
          stack(b, els, col);
          const r0 = b.rects?.[0], ring = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.5, 96), new THREE.MeshBasicMaterial({ color: C.accent, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
          ring.renderOrder = 990;
          const Lp = ST ? { size: 0 } : Lb.product; ring.position.set(Lp.size ? Lb.product.sx : col.x, Lp.size ? Lb.product.sy : r0 ? (r0[2] + r0[3]) / 2 : 0, 0);
          overlay.add(ring, null);
          items.push({ b, obj: ring, kind: 'ring', delay: 0.1, y: ring.position.y, s: 1 });
      };
      blocks.forEach((b) => {
        const own = b.type === 'versus' || b.type === 'countdown' || (b.type === 'compare' && !!b.before.image); // aygıtın görünmediği, kendi düzeni olan sahneler
        if (DV && b.type === 'compare' && !own) curtain(b, false);
        if ((DV && !own) || b.type === 'release') return deviceText(b);
        b.edge = null;
        if (ST) return b.type === 'logo' ? ((b.layout = stageLayout('logo', aspect, false)), buildLogo(b, b.layout, textures.get(b.logo ?? spec.brand?.logo))) : stageText(b);
        const img = b.type === 'compare' && !!b.before.image, mark = b.type === 'logo' ? textures.get(b.logo ?? spec.brand?.logo) : null;
        const Lb = b.type === 'hero' && aspect > 1.25 && product?.kind === 'phone' ? { product: { sx: 0.5 * aspect, sy: 0, size: 0.82 }, side: { x: -0.88 * aspect, align: 'left', maxW: aspect * 1.05, mode: 'center', y: 0 } } : layout(b.type === 'compare' || b.type === 'slide' || b.type === 'price' ? 'feature' : b.type, aspect, b.type === 'logo' ? has && !mark : (has || img || !!b.media || !!b.line) && b.type !== 'versus');
        // Fotoğraflı karşılaştırmada ürünün yerini kart alır: ürün bu blokta küçülüp kaybolur. Karusel sayfasının kendi görseli de öyle.
        b.layout = img || b.media ? { ...Lb, product: { ...Lb.product, size: 0 }, media: Lb.product } : Lb;
        // Kapanıştaki dizi: hepsi aynı çizgide durur, genişliğe sığar.
        if (b.line) {
          const n = b.line.length, L = Lb.product, sx = L.sx && -0.47 * aspect, w = L.sx ? aspect * 0.86 : aspect * 1.72, slot = w / n, s = Math.min(L.size, slot * (aspect < 0.9 ? 0.86 : 0.78)), base = L.sx ? -s : Lb.col.y + 0.12;
          b.layout = { ...Lb, product: { ...L, size: 0 }, col: L.sx ? { ...Lb.col, x: 0.12 * aspect, maxW: aspect * 0.8 } : { ...Lb.col, y: Lb.col.y - 0.03 } };
          b.places = b.line.map((_, j) => ({ sx: sx + (j - (n - 1) / 2) * slot, sy: base + s, size: s }));
          (b.rects ??= []).push([sx - w / 2, sx + w / 2, base, base + 2 * s]);
        }
        // Sayfanın görseli de süs şekillerini uzak tutar.
        // Dekupe görselin gölgesi yazının üstüne düşmesin: alt alta dizilişte sütun biraz aşağı iner.
        if (b.media && Lb.col.mode === 'top' && medias.find((m) => m.b === b)?.product.ground) b.layout = { ...b.layout, col: { ...Lb.col, y: Lb.col.y - 0.045 } };
        else if (!b.media && product?.ground && Lb.col?.mode === 'top' && Lb.product.size) b.layout = { ...Lb, col: { ...Lb.col, y: Lb.col.y - 0.045 } };
        if (b.media) (b.rects ??= []).push([Lb.product.sx - Lb.product.size * 0.7, Lb.product.sx + Lb.product.size * 0.7, Lb.product.sy - Lb.product.size, Lb.product.sy + Lb.product.size]);
        // Etiketli özellik (geniş format): etiket ürünün soluna gelir; ürün ve yazı ona yer açar.
        // Öteki formatlarda ürün biraz sola kayar, etiket sağında durur.
        if (b.type === 'feature' && b.callout && has) b.layout = Lb.col.align === 'left' ? { ...b.layout, product: { ...b.layout.product, sx: -0.34 * aspect }, col: { ...b.layout.col, x: 0.1 * aspect, maxW: aspect * 0.84 } } : { ...b.layout, product: { ...b.layout.product, sx: -0.3 * aspect } };
        if (b.type === 'unbox') return buildUnbox(b);
        if (b.type === 'versus') return buildVersus(b);
        if (b.type === 'price') return buildPrice(b);
        if (b.type === 'hero' && !has && !b.media) {
          // Ürünsüz açılış: başlık, çizgi ve slogan tek bir blok olarak ortada durur (kadrajın iki ucunda değil).
          const wide = aspect > 1.25, nl = linesOf(b.title), maxW = aspect * (wide ? 1.5 : 1.7); let sH = wide ? 0.34 : 0.27, lines = nl; if (nl.length === 1 && widthOf(nl[0], F9(220), sH) > maxW * 1.12) { lines = wrapTo(nl[0], F9(220), sH, maxW); while (lines.length > (wide ? 3 : 4) && sH > 0.12) { sH *= 0.9; lines = wrapTo(nl[0], F9(220), sH, maxW); } }
          const sS = wide ? 0.085 : 0.068, els = [];
          if (b.kicker) els.push({ obj: textPlane(String(b.kicker).toUpperCase(), { font: F9(110), size: 0.062, color: kickInk, align: 'center', letterSpacing: 0.12, ...hud }), size: 0.062, kind: 'plane', gap: 0.8 });
          lines.forEach((ln, j) => els.push({ obj: textLetters(ln, { font: F9(260), size: sH, color: C.text, align: 'center', letterSpacing: -0.01, ...hud }), size: sH, kind: 'letters', gap: j === lines.length - 1 ? 0.3 : 0.06 }));
          const under = b.tagline ? wrapTo(b.tagline, F7(110), sS, maxW * 0.86) : [];
          if (under.length) { const bar = flat(0.4, 0.014, C.accent, 1000); bar.userData.width = 0.4; els.push({ obj: bar, size: 0.014, kind: 'bar', gap: 4.5 }); }
          under.forEach((ln) => els.push({ obj: textPlane(ln, { font: F7(120), size: sS, color: C.text, align: 'center', ...hud }), size: sS, kind: 'plane', gap: 0.35 }));
          b.layout = { product: { sx: 0, sy: 0, size: 0 }, col: { x: 0, align: 'center', maxW, mode: 'center', y: BAND ? 0.04 : 0 } };
          return stack(b, els, b.layout.col);
        }
        if (b.type === 'hero') {
          const w0 = waitOf(b), one = linesOf(b.title), wide1 = one.length === 1 && Lb.title ? widthOf(one[0], F9(220), Lb.title.size) / Lb.title.maxW : 1, tl = one.length === 1 && wide1 > 1.5 ? balance(one[0], Math.ceil(one[0].length / 2) + 2) : one;
          if (Lb.side) return stack(b, [...(b.kicker ? [{ obj: textPlane(String(b.kicker).toUpperCase(), { font: F9(110), size: 0.056, color: kickInk, align: 'left', letterSpacing: 0.12, ...hud }), size: 0.056, kind: 'plane', gap: 0.7 }] : []), ...wrapTo(b.title, F9(220), 0.26, Lb.side.maxW).map((ln, j, L) => ({ obj: textLetters(ln, { font: F9(260), size: 0.26, color: C.text, align: 'left', letterSpacing: -0.01, ...hud }), size: 0.26, kind: 'letters', gap: j === L.length - 1 ? 0.42 : 0.1 })), ...wrapTo(b.tagline, F7(110), 0.088, Lb.side.maxW).map((ln) => ({ obj: textPlane(ln, { font: F7(120), size: 0.088, color: C.text, align: 'left', ...hud }), size: 0.088, kind: 'plane', gap: 0.4 }))], Lb.side);
          // Birden çok satır: başlık bandına sığacak kadar küçülür, satırlar yukarıdan aşağı dizilir.
          const sH = tl.length > 1 ? Math.min(Lb.title.size, 0.36 / tl.length) : Lb.title.size, up = (tl.length > 1 ? (tl.length - 1) * sH * 1.08 - 0.02 : 0), y0 = Lb.title.y + up - (BAND ? Math.max(0, Lb.title.y + up + sH * 0.78 - BAND[1] + 0.03) : 0);
          tl.forEach((ln, j) => put(b, textLetters(ln, { font: F9(220), size: sH, color: C.text, align: 'center', letterSpacing: -0.01, ...hud }), Lb.title, y0 - j * sH * 1.08, w0 + 0.1 + j * 0.12, 'letters'));
          wrapText(b.tagline, Math.max(22, Math.round(aspect * 26))).forEach((ln, i) => put(b, textPlane(ln, { font: F7(90), size: Lb.tagline.size, color: C.text, align: 'center', ...hud }), Lb.tagline, Lb.tagline.y - i * Lb.tagline.size * 1.35, w0 + 0.55 + i * 0.1, 'plane'));
          return;
        }
        if (b.type === 'countdown') {
          // Rakamlar aynı yerde, her biri kendi vuruş penceresinde; ortasından ölçeklensin diye bir gruba sarılır.
          const col = Lb.col, S = Math.min(1.15, col.maxW / (Math.max(1, ...b.values.map((v) => v.length)) * 0.66)), yc = 0.02, last = b.values.length - 1;
          if (b.kicker) put(b, textPlane(String(b.kicker).toUpperCase(), { font: F9(90), size: 0.07, color: C.text, align: 'center', letterSpacing: 0.12, ...hud }), col, yc + S * 0.365 + 0.13, 0.05, 'plane');
          b.values.forEach((v, j) => {
            const m = textPlane(v, { font: F9(560), size: S, color: C.accent, align: 'center', letterSpacing: -0.03, ...hud }), g = new THREE.Group();
            m.position.y = -S * 0.365;
            g.add(m);
            g.userData.width = m.userData.width;
            put(b, g, col, yc, 0, 'count', { t0: b.t0 + j * b.per, t1: j === last ? b.t1 : b.t0 + (j + 1) * b.per, fade: 0.1, box: S * 0.8 });
          });
          if (b.label) put(b, textPlane(String(b.label).toUpperCase(), { font: F9(110), size: 0.09, color: C.text, align: 'center', letterSpacing: 0.04, ...hud }), col, yc - S * 0.365 - 0.2, 0.2, 'plane');
          return;
        }
        if (b.type === 'logo') return buildLogo(b, Lb, mark);
        if (b.type === 'compare') {
          // "Önce" hâli soluk bir perdeyle örtülür; perde vuruşla birlikte soldan sağa silinir ve "sonra" hâli ortaya çıkar.
          curtain(b, img);
          if (img) {
            // Fotoğraf kartı: "sonra" görseli "önce"nin üstünde, silme çizgisine kadar kırpılarak açılır.
            const tb = textures.get(b.before.image), ta = textures.get(b.after.image).clone(), slot = Lb.product;
            ta.needsUpdate = true;
            const ar = tb.image.width / tb.image.height || 1, ch = Math.min(slot.size * 2, (aspect > 1.25 ? aspect * 0.78 : aspect * 1.6) / ar), cw = ch * ar, card = new THREE.Group();
            const mb = flat(cw, ch, '#ffffff', 941), ma = flat(cw, ch, '#ffffff', 942);
            mb.material.map = tb; ma.material.map = ta;
            card.add(flat(cw + 0.03, ch + 0.03, C.text, 940), mb, ma, flat(0.014, ch + 0.03, C.text, 943));
            card.position.set(slot.sx, slot.sy, 0);
            overlay.add(card, null);
            items.push({ b, obj: card, kind: 'card', delay: 0, y: slot.sy, s: 1, cw, tex: ta });
          }
          flow(b, { kicker: b.before.label ?? 'Before', ...b.before }, 'feature', b.layout.col, { t1: b.tw + WIPE * 0.42, fade: 0.2 }, C.text);
          flow(b, { kicker: b.after.label ?? 'After', ...b.after }, 'feature', b.layout.col, { t0: b.tw + WIPE * 0.5 });
          return;
        }
        if ((b.type === 'step' || b.type === 'feature') && b.callout && has) addCallout(b);
        flow(b, b, b.type === 'slide' || b.type === 'step' ? 'feature' : b.type, b.layout.col);
      });

      // Sayfa göstergesi: karuselde noktalar (etkin sayfa bir hap), turda dolan adım çubukları.
      const pill = (w, h, color, order) => {
        const c = document.createElement('canvas'), q = 96;
        c.width = Math.round((w / h) * q); c.height = q;
        const g = context2d(c, true);
        g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(0, 0, c.width, q, q / 2); g.fill();
        const m = flat(w, h, color, order);
        m.material.map = new THREE.CanvasTexture(c);
        return m;
      };
      const pagers = [];
      for (const [type, count] of [['slide', slides], ['step', steps]]) {
        if (count < 2 || spec.pager === false) continue;
        const own = blocks.filter((b) => b.type === type), g = new THREE.Group(), y = !DV ? pagerY : aspect > 1.25 ? -0.8 : aspect < 0.7 ? 0.775 : aspect < 0.9 ? 0.885 : 0.9; // aygıtlı turda çubuk yazının üstündedir: altta büyük telefon durur
        const dots = type === 'slide', d = 0.032, gap = dots ? 0.078 : Math.min(0.2, (aspect * 1.5) / count), sw = gap - 0.022, x = (j) => (j - (count - 1) / 2) * gap;
        const marks = own.map((_, j) => { const m = dots ? pill(d, d, C.text, 990) : pill(sw, 0.014, C.text, 990); m.position.x = x(j); g.add(m); return m; });
        const fills = dots ? [pill(d * 2.3, d, C.accent, 991)] : own.map((_, j) => { const m = flat(sw, 0.014, C.accent, 991); m.geometry.translate(sw / 2, 0, 0); m.position.x = x(j) - sw / 2; return m; });
        g.add(...fills);
        const gx = DV && aspect > 1.25 ? -aspect + 0.16 - x(0) + sw / 2 : 0;
        g.position.set(gx, y, 0);
        overlay.add(g, null);
        pagers.push({ g, own, dots, marks, fills, x });
        g.userData.lint = { kind: dots ? 'page dots' : 'progress bar' }; // vithree lint
        // Gösterge de bir "yazı"dır: süs şekilleri üstüne gelmesin.
        for (const b of own) (b.rects ??= []).push([gx + x(0) - gap, gx + x(count - 1) + gap, y - 0.03, y + 0.03]);
      }

      // Logo: ilk sahneden sonra köşede küçük, son sahnede büyük.
      let logo = null;
      if (spec.brand?.logo && !DV) {
        const tex = await picture(asset(spec.brand.logo), spec.brand.logo);
        const ar = tex.image.width / tex.image.height;
        logo = new THREE.Mesh(new THREE.PlaneGeometry(ar, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        logo.renderOrder = 1001; logo.userData.lint = { kind: 'logo' }; // vithree lint
        logo.userData.adLogo = true; overlay.add(logo, null);
        // Köşedeki logonun yeri de yazı gibi boş tutulur: süs şekilleri üstüne gelmez.
        const h = aspect > 1.25 ? 0.16 : 0.13, m = 0.07; for (const b of blocks.slice(1)) if (b.type !== 'logo') (b.rects ??= []).push([-aspect + m, -aspect + m + h * ar, 1 - m - h, 1 - m]);
      }

      // Etiketin hedefi: ürünün üzerindeki nokta (telefonda ekranın [u, v] yeri) o anki duruşuyla ekrana izdüşürülür → [x, y, kenar x].
      const spotOnPivot = (it) => {
        if (DV) { // etiket ekran görüntüsünün bir noktasına değer; aygıt büyükse etiket yanı başında durur
          const p = director.spot(it.b, it.b.at, it.time).applyMatrix4(director.rig.matrixWorld).project(camera);
          return [p.x * aspect, p.y, p.x * aspect + it.side * 0.1];
        }
        const [u, v] = it.b.at, W = product?.kind === 'phone' ? 0.455 : 0.5, H = product?.kind === 'phone' ? 0.96 : 0.9, side = it.side;
        // Kendi ekseninde dönen ürünlerde (kutu, şişe, hoparlör) hedef dönmez: ürünün duruşundan yalnızca yeri ve ölçeği alınır.
        const still = product && !product.sway && !product.flat;
        const pt = (x, y) => { const q = (still ? new THREE.Vector3(pivot.position.x + x * pivot.scale.x, pivot.position.y + y * pivot.scale.y, 0) : pivot.localToWorld(new THREE.Vector3(x, y, product?.front ?? 0))).project(camera); return [q.x * aspect, q.y]; };
        const [tx, ty] = pt((u - 0.5) * W, (0.5 - v) * H), [ex] = pt(side * (W / 2 + 0.02), (0.5 - v) * H);
        return [tx, ty, ex];
      };
      // Yazıların, sayfa göstergesinin ve logonun o karedeki hâli. b: ekrandaki blok. Klasik sahne de ışık sahnesi de bunu çağırır.
      const animate = (time, frame, b, spot) => {
        for (const it of items) {
          // Öğenin penceresi: kendi t0/t1'i yoksa bloğunki. Son bloğun sonuna kadar süren öğe kapanışta ekranda kalır.
          const t0 = it.t0 ?? it.b.t0, t1 = it.t1 ?? it.b.t1, l = time - t0 - it.delay, left = t1 - time, hold = it.b === blocks.at(-1) && t1 >= it.b.t1;
          const on = time >= t0 && time < t1 + (hold ? 9 : it.b.swipeOut ? SWIPE : 0);
          it.obj.visible = on && l > -0.05;
          if (!it.obj.visible) { if (it.caret) it.caret.visible = false; continue; }
          const out = hold || it.b.swipeOut ? 1 : smoothstep(0, it.fade ?? (DV ? 0.16 : 0.24), left);
          if ((it.b.swipeIn || it.b.swipeOut) && it.x != null) it.obj.position.x = it.x + swipeX(it.b, time);
          if (it.kind === 'callout') {
            // Hedef: ürünün üzerindeki nokta (telefonda ekranın [u, v] yeri) o anki duruşuyla ekrana izdüşürülür.
            it.time = time;
            const side = it.side, [tx, ty, ex] = spot(it);
            const [ring, line, halo, dot, label] = it.obj.children, m = 0.05;
            // Etiket telefonun dışında, kenarına yakın durur; çerçeveye sığmıyorsa içeri (telefonun üstüne) kayar.
            const lx = clamp(ex + side * (0.06 + it.w / 2), -aspect + m + it.w / 2, aspect - m - it.w / 2), ly = clamp(ty + 0.1, -1 + m + it.h, 1 - m - it.h), ax = lx - side * it.w * 0.32;
            const s1 = spring({ frame: l * fps, fps, stiffness: 200, damping: 14 }), s2 = clamp((l - 0.08) / 0.22), s3 = spring({ frame: (l - 0.22) * fps, fps, stiffness: 170, damping: 15 });
            const pulse = (((time - t0 - it.delay) * bpm) / 60 / 2) % 1;
            halo.position.set(tx, ty, 0); dot.position.set(tx, ty, 0); ring.position.set(tx, ty, 0);
            halo.scale.setScalar(Math.max(1e-4, s1)); dot.scale.setScalar(Math.max(1e-4, s1));
            halo.material.opacity = dot.material.opacity = clamp(s1 * 1.5) * out;
            ring.scale.setScalar(0.8 + 1.5 * pulse); ring.material.opacity = 0.8 * (1 - pulse) * clamp(s1) * out;
            line.position.set(tx, ty, 0); line.rotation.z = Math.atan2(ly - ty, ax - tx);
            line.scale.x = Math.max(1e-4, Math.hypot(ax - tx, ly - ty) * Easing.outCubic(s2)); line.material.opacity = out * (s2 > 0 ? 1 : 0);
            label.position.set(lx, ly, 0); label.scale.setScalar(Math.max(1e-4, 0.6 + 0.4 * s3)); label.material.opacity = clamp(s3 * 1.6) * out; label.visible = l > 0.22;
            continue;
          }
          if (it.kind === 'logo') { it.motion.update(l, out); it.obj.scale.multiplyScalar(it.s); continue; }
          if (it.master?.caret) it.master.caret.visible = it === it.master ? false : it.master.caret.visible;
          if (it.enter && animateEnter(it, l, out, { fps, beat, frame, dur: t1 - t0, shift: (it.b.swipeIn || it.b.swipeOut) && it.x != null ? swipeX(it.b, time) : 0 })) continue;
          if (it.kind === 'letters') {
            for (const m of it.obj.children) {
              const s = it.b.swipeIn && it.b.type === 'slide' ? 1 : spring({ frame: (l + 0.05 - m.userData.i * 0.028) * fps, fps, stiffness: 190, damping: 13 });
              m.position.y = (1 - s) * -0.16;
              m.scale.setScalar(0.55 + 0.45 * s);
              m.material.opacity = clamp(s * 1.6) * out;
            }
            it.obj.position.y = it.y + (1 - out) * 0.06;
          } else if (it.kind === 'words') {
            // Sözcükler sekizlik notalarla sırayla yükselir.
            for (const m of it.obj.children) {
              const x = l - m.userData.i * it.obj.userData.step, s = spring({ frame: x * fps, fps, stiffness: 120, damping: 17 });
              m.position.y = (1 - s) * -0.07; m.material.opacity = clamp(x / 0.18) * out;
            }
            it.obj.position.y = it.y + (1 - out) * 0.05;
          } else if (it.kind === 'was') {
            const s = Easing.outCubic(clamp(l / 0.3)), [t, line] = it.obj.children, k = Easing.outCubic(clamp((l - 0.45) / 0.25));
            t.material.opacity = s * 0.75 * out; line.visible = k > 0; line.material.opacity = out; line.scale.x = Math.max(1e-4, k); it.obj.position.y = it.y - (1 - s) * 0.05;
          } else if (it.kind === 'count') {
            // Geri sayım rakamı: büyükten yerine oturur, vuruşla hafifçe atar.
            const s = spring({ frame: l * fps, fps, stiffness: 230, damping: 15 });
            const more = clamp((1.86 * aspect) / Math.max(0.1, (it.obj.children[0].userData.width ?? it.obj.userData.width ?? 1) * it.s) - 1, 0, 0.55); // geniş bir sözcük ilk anda kadrajdan taşmaz
            it.obj.scale.setScalar(it.s * (1 + more * (1 - s)) * (1 + 0.03 * beatPulse((time * bpm) / 60, 5)));
            it.obj.children[0].material.opacity = clamp(s * 2.2) * out;
          } else if (it.kind === 'shade') {
            if (it.near) { const i = blocks.indexOf(it.b); it.obj.material.opacity = (blocks[i - 1]?.near === it.near ? 1 : smoothstep(0, 0.4, time - t0)) * (blocks[i + 1]?.near === it.near ? 1 : out); continue; } // art arda iki yakın planda perde yerinde kalır
            it.obj.material.opacity = it.cut ? 1 : smoothstep(0, 0.4, time - t0) * out; // cut: makro kesmeyle girip çıkar, perde de öyle
          } else if (it.kind === 'bar') {
            const s = spring({ frame: l * fps, fps, stiffness: 150, damping: 18 });
            it.obj.scale.set(it.s * Math.max(1e-4, s), it.s, 1);
            it.obj.material.opacity = clamp(s * 2) * out;
          } else if (it.kind === 'ring') {
            const u = clamp(l / 0.9), e = 1 - (1 - u) ** 3;
            it.obj.visible = u > 0 && u < 1;
            it.obj.scale.setScalar(0.25 + 1.9 * e);
            it.obj.material.opacity = 0.85 * (1 - u);
          } else if (it.kind === 'veil' || it.kind === 'wipe' || it.kind === 'card') {
            const w = io((time - it.b.tw) / WIPE);
            if (it.kind === 'veil') {
              it.obj.visible = w < 1;
              it.obj.scale.x = it.card ? 1 : Math.max(1e-4, 1 - w);
              it.obj.position.x = it.card ? 0 : aspect * w;
              it.obj.material.opacity = 0.6 * smoothstep(0, 0.3, time - t0) * (it.card ? 1 - w : 1);
            } else if (it.kind === 'wipe') {
              it.obj.visible = w > 0 && w < 1;
              it.obj.position.x = -aspect + 2 * aspect * w;
            } else {
              const s = spring({ frame: l * fps, fps, stiffness: 150, damping: 15 }), [, , after, line] = it.obj.children;
              it.obj.scale.setScalar(0.85 + 0.15 * s);
              for (const m of it.obj.children) m.material.opacity = clamp(s * 1.5) * out;
              after.scale.x = Math.max(1e-4, w);
              after.position.x = -it.cw / 2 + (w * it.cw) / 2;
              it.tex.repeat.x = Math.max(1e-4, w);
              line.position.x = -it.cw / 2 + w * it.cw;
              line.visible = w > 0.001 && w < 0.999;
            }
          } else {
            const s = it.b.swipeIn && it.b.type === 'slide' ? 1 : spring({ frame: l * fps, fps, stiffness: 150, damping: 15 });
            it.obj.material.opacity = clamp(s * 1.4) * out;
            it.obj.position.y = it.y - (1 - s) * 0.07 + (1 - out) * 0.05;
            if (it.kind === 'button') it.obj.scale.setScalar(it.s * (0.7 + 0.3 * s) * (1 + 0.035 * beatPulse((time * bpm) / 60, 5)));
          }
        }
        // Sayfa göstergesi: kendi blokları boyunca görünür; hap etkin noktaya kayar, çubuklar adım ilerledikçe dolar.
        for (const pg of pagers) {
          const first = pg.own[0], lastB = pg.own.at(-1), end = lastB === blocks.at(-1) ? 1 : smoothstep(0, 0.3, lastB.t1 - time);
          const a = smoothstep(0, 0.3, time - first.t0 - (first.swipeIn ? 0.15 : 0.3)) * end;
          pg.g.visible = a > 0;
          if (!pg.g.visible) continue;
          let j = pg.own.findIndex((o) => time < o.t1);
          if (j < 0) j = pg.own.length - 1;
          for (const m of pg.marks) m.material.opacity = (pg.dots ? 0.42 : 0.3) * a;
          if (pg.dots) {
            pg.fills[0].material.opacity = a;
            pg.fills[0].position.x = j ? lerp(pg.x(j - 1), pg.x(j), io((time - pg.own[j].t0) / SWIPE)) : pg.x(0);
          } else pg.fills.forEach((m, n) => { const o = pg.own[n], f = clamp((time - o.t0) / (o.t1 - o.t0)); m.visible = f > 0; m.scale.x = Math.max(1e-4, f); m.material.opacity = a; });
        }
        if (logo) {
          const h = aspect > 1.25 ? 0.16 : 0.13, m = 0.07, show = spring({ frame: (time - blocks[0].t1) * fps, fps, stiffness: 140, damping: 16 });
          logo.visible = time >= blocks[0].t1 && b.type !== 'logo' && !b.big; // logo jeneriğinde logo zaten ortada
          logo.scale.setScalar(h * (0.6 + 0.4 * show));
          logo.material.opacity = clamp(show * 1.5);
          logo.position.set(-aspect + m + (h * logo.geometry.parameters.width) / 2, 1 - m - h / 2, 0);
          bgMat.uniforms.uKeep.value.set(logo.position.x, logo.position.y, (h * logo.geometry.parameters.width) / 2, h / 2); bgMat.uniforms.uKeepOn.value = logo.visible ? clamp(show) : 0;
        }
      };
      // Aygıtın çevresi (klasik): altında ya da ardında yumuşak gölge, arkasında ekranın renginde bir ışıma, klavyeye düşen ekran ışığı.
      const deviceAir = () => {
        const parts = gadgets.map((d) => {
          const flatOn = d.kind === 'laptop' || d.kind === 'desktop', w = d.width * (flatOn ? 1.35 : 1.5), h = flatOn ? d.depth * 2 : d.height * 1.42;
          const shade = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex2d(512, 512, (g, W) => { const px = flatOn ? 0.17 : 0.2; g.filter = `blur(${Math.round(W * (flatOn ? 0.05 : 0.055))}px)`; g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(W * px, W * px, W * (1 - 2 * px), W * (1 - 2 * px), W * 0.05); g.fill(); }), color: mix(C.bg[1], '#000000', darkBg ? 0.9 : 0.72), transparent: true, opacity: darkBg ? 0.75 : flatOn ? 0.5 : 0.36, depthWrite: false, toneMapped: false }));
          if (flatOn) { shade.rotation.x = -Math.PI / 2; shade.position.y = -0.003; } else shade.position.set(0, d.height / 2 - d.height * 0.07, -d.depth - 0.03);
          shade.renderOrder = -20; d.root.add(shade);
          const halo = new THREE.Mesh(new THREE.PlaneGeometry(d.width * 2.4, d.height * 2.4), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
          halo.position.set(0, d.height / 2, -d.depth / 2 - 0.09); halo.renderOrder = -30; halo.visible = darkBg; d.root.add(halo);
          const lamp = flatOn ? new THREE.PointLight('#ffffff', 0, 0, 0) : null; if (lamp) { lamp.position.set(0, d.height * 0.8, d.depth * 0.7); d.root.add(lamp); }
          return { d, halo, lamp };
        });
        return () => { for (const { d, halo, lamp } of parts) { halo.material.color.copy(d.average).lerp(new THREE.Color(glowC), 0.35); halo.material.opacity = 0.34; if (lamp) { lamp.color.copy(d.average); lamp.intensity = 0.7; } } };
      };
      // ── Işık sahnesi: fotoğraf stüdyosunda çekim ──
      // Ürün yerinde durur, kamera gezer. Her sahnenin bir "çekimi" vardır: neye bakıldığı (ürünün tamamı, bir yeri ya da damlanın
      // düştüğü yer), kameranın açısı ve yaklaşması, odağın nerede başlayıp nerede bittiği, ışığın dönüşü. Ürünün tamamını gösteren
      // ardışık çekimler arasında kamera kayarak geçer; ötekiler vuruşta keser. Hepsi kare numarasının saf işlevidir.
      // Görüntü becerileri (docs/skills.md): filmin kendi güncellemesinden sonra yazılır.
      const skilled = async (stage, entry) => {
        if (!skills) return entry;
        const s = await createSkills(skills, { renderer, stage, width: RW, height: RH }).attach({ scene: entry.scene, targets: product?.root ? { product: product.root } : {} });
        if (product?.root) product.root.userData.skillProp = true;
        return { ...entry, update: (ctx) => { entry.update(ctx); s.update(ctx.globalFrame / fps, entry.camera); }, ...(s.screen && { screen: s.screen }) };
      };
      const stageFilm = async () => {
        const R = product?.real ?? { height: Math.max(...gadgets.map((d) => d.height)), width: Math.max(...gadgets.map((d) => d.width)) * (gadgets.length > 1 ? 1.5 : 1), depth: Math.max(...gadgets.map((d) => d.depth)) }, H = R.height, big = Math.max(H, R.width), tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), RAD = Math.PI / 180, dark = ST.rig !== 'bright', tall = aspect < 0.9;
        const stage = new Stage({ renderer, width: RW, height: RH, base: { width, height }, bloom: { strength: 0.2, radius: 0.7, threshold: 1.0 } });
        const lens = lensBlur(stage, { taps: Q.name === 'draft' ? 32 : 96 }), grade = filmGrade(stage, { tone: ['perfume', 'flacon'].includes(prod.kind) ? 'film' : 'true', vignette: 0.55, rolloff: dark ? [0.8, 2.1] : [1.1, 2.6], ...ST.grade }), hard = ST.rig === 'strips', exposure = (ST.grade.exposure ?? 1) * (hard ? 0.74 : dark ? 1 : 0.8), BL = hard ? 0.3 : dark ? 1 : 0.15; // aydınlık düzende parlama (bloom) beyaz ürünü fona eritir // aydınlık düzende açık renkli ürün yanmasın
        const glowPower = (ST.glow.power ?? 1) * (hard ? 0.5 : dark ? 0.62 : 0.12), glowSize = [tall ? 5.6 : 8.5, tall ? 3.4 : 4.6];
        const studio = createLightStage({
          renderer, width: RW, height: RH, scene, rig: dark ? ST.rig : HIGH_KEY, quality: Q, floor: { kind: ST.floor, puddle: 0.46, ...(dark ? {} : ST.floor === 'seamless' ? { color: back[1], reflect: 1, rough: 0.5, f0: 0.04, fade: [big * 4, big * 16] } : { color: back[1], reflect: 0.5 }) },
          backdrop: { top: back[0], horizon: back[1], glow: ST.glow.color ?? C.glow ?? mix(C.accent, '#ffffff', 0.25), glowPower }, shadow: { size: Math.max(0.16, big * 1.6), height: Math.min(0.06, H * 0.6) },
        });
        const UP = new THREE.Vector3(0, 1, 0), V = (a) => new THREE.Vector3(a[0], a[1], a[2]), whole = V([0, H / 2, 0]), front = V([0, H * 0.52, R.depth / 2]);
        const dirOf = (az, el) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));
        const SP = V([R.width * 0.5 + 0.026, 0, R.depth / 2 + 0.062]); // damlanın düştüğü yer: ürünün önünde, sağında (ürün kadrajın solunda, bulanık kalır)
        // Silindir gövdeli ürün (şişe, kutu, kavanoz) kamerayla birlikte döner: basılı etiketi hep merceğe bakar, kenarda kesilmez.
        // Küçük bir pay kalır: kamera gezerken etiket hafifçe kayar, ürün levha gibi durmaz.
        const FOLLOW = product?.real?.round ? 0.86 : 0, turned = (v, az) => (FOLLOW ? v.clone().applyAxisAngle(UP, az * FOLLOW * RAD) : v);
        let turn = 0;
        const shots = blocks.map((b, i) => {
          if (DV) return { b, whole: true, env: [i % 2 ? -14 : 14, i % 2 ? 6 : -6], exp: i ? [1, 1] : [0.35, 1], glow: [1, 1] };
          const P = b.layout.product, size = Math.min(P.size, ((aspect > 1.25 ? 0.33 : 0.84) * aspect * H) / R.width); // enli ürün kendi sütununa sığsın
          const base = { b, sx: P.sx, sy: P.sy, c: whole, h: H, f0: front, f1: front, near: [1, 1], range: H * 1.3, blur: 5, exp: [1, 1], glow: [1, 1], env: [0, 0], bloom: 0.13, whole: true };
          if (b.type === 'reveal') return { ...base, az: [-26, -12], el: [2.5, 3], size: [size * 0.9, size], env: [70, 8], exp: [0.03, 1], glow: [0, 1], strip: [112, 8, 3.2] };
          if (b.type === 'hero') return { ...base, az: [-12, 2], el: [3, 3.4], size: [size * 0.97, size], env: [8, -10] };
          if (b.type === 'cta') return { ...base, az: [8, -5], el: [3.5, 3], size: [size, size * 1.03], env: [-14, 6] };
          if (b.type === 'feature' || b.type === 'stat' || b.type === 'price') { const s = turn++ % 2 ? -1 : 1; return { ...base, az: [18 * s, 8 * s], el: [4, 3.2], size: [size, size * 1.03], env: [-20 * s, 0] }; }
          // Yalnızca yazı: ürün iyice bulanık ve kısık, yazının ardında ışık lekeleri olarak kalır.
          if (b.type === 'text' || b.type === 'quote' || b.type === 'logo') return { ...base, az: [-8, 8], el: [3, 3], size: [size, size], near: [0.3, 0.3], range: H * 0.3, blur: 26, exp: [0.42, 0.42], whole: false };
          if (b.type === 'detail') {
            // Makro: kadraj ürünün bir yerini doldurur; odak "from" yerinden (yoksa öndeki boşluktan) oraya kayar, şerit ışık üstünden geçer.
            const part = R.parts[b.part], from = b.from ? R.parts[b.from] : null, c = V(part.at), s = turn++ % 2 ? -1 : 1;
            return { ...base, c, h: part.r * 2, az: [part.az - 5 * s, part.az + 5 * s], el: [part.el + 1, part.el], size: [P.size * 0.94, P.size], f0: from ? V(from.at) : c, f1: c, near: from ? [1, 1] : [0.78, 1], range: part.r * 2.4, blur: 16, env: part.env ?? [-16 * s, 14 * s], exp: Array(2).fill(dark ? part.exp ?? (part.el > 12 ? 0.4 : 0.82) : 0.9), bloom: part.el > 12 || part.exp < 0.6 ? 0.04 : 0.08, whole: false, rack: true, strip: [part.az + 70 * s, part.az - 30 * s, part.strip ?? (part.el > 12 ? 0.15 : 0.8)] };
          }
          if (b.type === 'spray') {
            // Püskürtme: başlık yandan (ağız ekranın sağına bakar), sis arkadaki ışığın önünde açılır.
            const c = V(R.spray.at);
            return { ...base, c, h: 0.1, az: [-70, -60], el: [3, 2], size: [P.size * 0.94, P.size], f0: c, f1: c, range: 0.09, blur: 4, env: [-30, 6], exp: dark ? [0.78, 0.78] : [1, 1], glow: [1.25, 1.25], bloom: 0.08, whole: false, spray: true };
          }
          // Dökme: bardağın tamamı, üstünde akan sütuna yer; kamera hafifçe yukarıdan iner.
          if (b.type === 'pour') return { ...base, h: R.mouth ?? H, c: V([0, (R.mouth ?? H) / 2, 0]), az: [16, -4], el: [9, 4], size: [P.size * 0.95, P.size], env: [-18, 8], range: H * 1.1, whole: false };
          // Damla: zemin hizasında, kamera tacın çevresinde döner; ürün arkada bulanık kalır.
          const c = SP.clone().setY(0.008);
          return { ...base, c, h: 0.046, az: [30, -4], el: [7, 5], size: [P.size * 0.9, P.size], f0: c, f1: c, range: 0.07, blur: 12, env: [-36, -4], whole: false, splash: true };
        });
        const poseOf = (S, time) => {
          const u = clamp((time - S.b.t0) / (S.b.t1 - S.b.t0)), k = 1 - (1 - u) ** 1.5, rk = S.rack ? io((u - 0.06) / 0.3) : k, L = (p, q = k) => lerp(p[0], p[1], q);
          const az = L(S.az), own = !S.splash && !S.spray;
          return { c: own ? turned(S.c, az) : S.c, f: own ? turned(S.f0.clone().lerp(S.f1, rk), az) : S.f0.clone().lerp(S.f1, rk), near: L(S.near, rk), h: S.h, size: L(S.size), sx: S.sx, sy: S.sy, az: L(S.az), el: L(S.el), env: L(S.env), range: S.range, blur: S.blur, exp: L(S.exp, smoothstep(0.05, 0.8, u)), glow: L(S.glow, smoothstep(0.15, 0.9, u)), bloom: S.bloom };
        };
        // Kamerayı duruşa göre yerleştirir. Bakılan şey kadrajın ortasından (sx, sy) kadar öteye düşsün diye kamera çevrilir. (Mercek
        // kaydırma daha temiz olurdu, ama zemin aynasının kamerası simetrik bir kadraj bekler.)
        const aim = new THREE.Vector3(), ax = new THREE.Vector3();
        const aimAt = (cam, p) => {
          const d = p.h / (2 * p.size * tanH);
          cam.position.copy(p.c).addScaledVector(dirOf(p.az, p.el), d);
          cam.position.y = Math.max(0.006, cam.position.y);
          cam.lookAt(p.c); cam.updateMatrixWorld();
          aim.copy(p.c).addScaledVector(ax.setFromMatrixColumn(cam.matrixWorld, 0), -p.sx * d * tanH).addScaledVector(ax.setFromMatrixColumn(cam.matrixWorld, 1), -p.sy * d * tanH);
          cam.lookAt(aim); cam.updateMatrixWorld();
        };
        // Makro çekim etiketi yarıda kesmemeli: kadrajın kenarına denk gelen etiket ya bütünüyle içeri alınır ya dışarıda bırakılır.
        // Yazılan çekimden en az ayrılan çözüm seçilir: önce biraz kaydırma, sonra geri çekilme, sonra açı.
        let plate = null;
        product?.root.updateWorldMatrix(true, true); product?.root.traverse((o) => { const L = o.userData.lint; if (L?.kind === 'label' && L.half > 0) plate = [-1, 1].map((s) => new THREE.Vector3(L.at[0] + (L.flat ? s * L.half : Math.sin(s * L.half) * L.at[2]), L.at[1], L.flat ? L.at[2] : Math.cos(L.half) * L.at[2]).applyMatrix4(o.matrixWorld)); });
        if (plate) for (const S of shots) {
          if (S.b.type !== 'detail') continue;
          const cam = camera.clone(), own = S.b.part === 'label';
          const split = (T) => [0.05, 0.5, 1].some((u) => {
            const p = poseOf(T, S.b.t0 + (S.b.t1 - S.b.t0) * u); aimAt(cam, p);
            const e = plate.map((v) => { const q = turned(v, p.az).clone().project(cam); return [q.x, q.y]; }), x0 = Math.min(e[0][0], e[1][0]), x1 = Math.max(e[0][0], e[1][0]), y = (e[0][1] + e[1][1]) / 2;
            const inside = x0 > -0.88 && x1 < 0.88 && Math.abs(y) < 0.95, outside = x1 < -1.02 || x0 > 1.02 || Math.abs(y) > 1.08;
            return !(inside || (outside && !own));
          });
          if (!split(S)) continue;
          let best = null;
          for (const turnBy of [0, 0.25, 0.5, 0.75]) for (const k of [1, 0.94, 0.88, 0.82, 0.76, 0.7]) for (const dx of [0, 0.05, -0.05, 0.1, -0.1, 0.16, -0.16, 0.22, -0.22]) {
            const cost = Math.abs(dx) * 1.5 + (1 - k) * 1.6 + turnBy * 0.7;
            if (best && cost >= best.cost) continue;
            const T = { ...S, sx: S.sx + dx * aspect, size: S.size.map((v) => v * k), az: S.az.map((a) => a * (1 - turnBy)) };
            if (!split(T)) best = { cost, T };
          }
          if (best) Object.assign(S, best.T);
        }
        const blend = (A, B, k) => { const o = {}; for (const key in B) o[key] = B[key].isVector3 ? A[key].clone().lerp(B[key], k) : lerp(A[key], B[key], k); return o; };
        // Kesmeler: ürünün tamamını gösteren iki çekim arasında kamera kayar; öteki sınırlar kesmedir (çevresinde kısa bir kararma).
        const glides = shots.map((S, i) => i > 0 && S.whole && shots[i - 1].whole), cuts = blocks.map((b, i) => (i && !glides[i] ? Math.round(b.t0 * fps) : null)).filter((f) => f != null);
        // Şerit ışık (yalnızca kullanan çekim varsa): açılışta ve makroda yüzeyin üstünden geçen parlama.
        const strip = shots.some((S) => S.strip) ? studio.strip({ size: [0.03 * (H / 0.11), 0.42 * (H / 0.11)], color: '#ffeedd', power: 0 }) : null;
        // Damla: tek bir sıçrama, her "splash" sahnesinde yeniden oynar. Zaman eğrisi: düşüş ağır çekimde, taç tepedeyken neredeyse
        // durur, sahnenin sonunda çözülür (eğri ±3 karelik pencereyle yumuşatılır; yine de yalnız kare numarasına bağlıdır).
        const splash = shots.some((S) => S.splash) ? createSplash({ seed: 8, radius: 0.019, height: 0.0115, lobes: 14, body: 1, irregular: 0.85, spray: 44 }) : null;
        if (splash) { splash.group.position.copy(SP); scene.add(splash.group); }
        // Sis: başlıktan çıkar; başlığa basıldığı andan beri geçen süreye bağlıdır.
        // Aydınlık fonda beyaz sis görünmez: orada sıvının renginde ve gölgelidir.
        const mist = shots.some((S) => S.spray) && R.spray ? createMist({ seed: 4, origin: R.spray.at, dir: R.spray.dir, duration: 0.72, ...(dark ? { color: mix(ST.glow.color ?? C.glow ?? C.accent, '#ffffff', 0.7) } : { color: mix(HEX.test(R.liquid) ? R.liquid : C.accent, '#8a909c', 0.4), cover: 1 }), puffs: Math.round(110 * Math.max(0.6, Q.detail)), drops: Math.round(2600 * Math.max(0.6, Q.detail)), height: RH }) : null;
        if (mist) { scene.add(mist.group); studio.exclude(mist.group); }
        const tauAt = (b, l) => {
          const D = b.t1 - b.t0, h = b.hit, keys = [[0, -0.03], [h, 0], [h + 0.45, 0.019], [h + 0.7, 0.0255], [D - 0.5, 0.0305], [D - 0.15, 0.05], [D + 0.5, 0.12]];
          const lin = (x) => { let i = 0; while (i < keys.length - 2 && x > keys[i + 1][0]) i++; const [a, va] = keys[i], [q, vq] = keys[i + 1]; return va + (vq - va) * clamp((x - a) / (q - a)); };
          let sum = 0;
          for (let n = -3; n <= 3; n++) sum += lin(l + n / fps);
          return sum / 7;
        };
        // Dökme: sütun `hit` anında dibe değer, düzey sahne boyunca yükselir, akış kesilince köpük söner. Önceki sahnelerde bardak boştur
        // (buzları ve süsüyle bekler), sonrakilerde doludur. Yalnızca zamanın işlevi.
        const PB = blocks.find((b) => b.type === 'pour'), pourAt = (time) => {
          const l = time - PB.t0, D = PB.t1 - PB.t0, h = PB.hit, end = Math.max(h + 1.4, D - 1.0), fall = 0.24, up = clamp((l - h) / (end - h)), level = up * (1.32 - 0.32 * up), over = l - end - fall;
          if (over > 2.6) return null;
          return { level: clamp(level), head: l < h ? 0.17 * (1 - clamp((l - h + fall) / fall) ** 2) : 0, tail: 0.17 * (1 - clamp((l - end) / fall) ** 2), flow: l < h - fall ? 0 : 1, foam: smoothstep(0, 0.35, up) * (1 - Easing.outCubic(clamp(over / 2.6))) * 0.98 };
        };
        const motes = ST.dust ? createMotes({ count: Math.round(420 * Q.detail), seed: 5, bounds: [[-3 * big, 0, -2.4 * big], [3 * big, 3 * H, 3 * big]], beam: { from: [-5 * big, 5 * H, 4 * big], to: [0.4 * big, 0.2 * H, -0.4 * big], radius: big }, height: RH, color: '#ffe9cf' }) : null;
        if (motes) { scene.add(motes); studio.exclude(motes); }
        if (DV) scene.add(director.rig);
        const caustic = R.liquid && HEX.test(R.liquid) ? { at: [0.002, R.depth / 2 + 0.016], radius: big * 0.3, power: 0.03, color: R.liquid } : null;
        // Etiketin hedefi: ürünün adlandırılmış bir yeri ya da ön yüzünde [x, y].
        live.spot = (name) => { const P = R.parts[name], q = pivot.localToWorld(new THREE.Vector3(P.at[0], P.at[1], P.at[2] ?? 0)).project(camera); return [q.x * aspect, q.y, 0.24]; };
        const spot = (it) => {
          const at = it.b.at, P = typeof at === 'string' ? R.parts[at] : null, p = P ? (P.pin != null ? [P.at[0] + it.side * P.pin, P.at[1], 0] : P.at) : [(at[0] - 0.5) * R.width, (1 - at[1]) * R.height, R.depth / 2];
          const q = pivot.localToWorld(new THREE.Vector3(p[0], p[1], p[2])).project(camera), e = new THREE.Vector3(it.side * (R.width / 2 + big * 0.03), p[1], 0).project(camera);
          return [q.x * aspect, q.y, e.x * aspect];
        };
        const update = ({ frame }) => {
          const time = frame / fps;
          let i = blocks.findIndex((b) => time < b.t1);
          if (i < 0) i = blocks.length - 1;
          const b = blocks[i], S = shots[i], local = time - b.t0, u = clamp(local / (b.t1 - b.t0));
          let p;
          if (DV) {
            const { pose } = director.apply(time), k = 1 - (1 - u) ** 1.5, prev = shots[Math.max(0, i - 1)];
            director.rig.updateMatrixWorld(true);
            orbit(camera, pose);
            p = { c: pose.f, f: pose.f, near: 1, range: 4.5 / pose.S, blur: 5, env: lerp(prev.env[1], lerp(S.env[0], S.env[1], k), i ? io(local / 0.9) : 1), exp: lerp(S.exp[0], S.exp[1], smoothstep(0, 0.35, u)), glow: 1, az: -pose.ry / RAD, bloom: 0.006 };
          } else p = glides[i] ? blend(poseOf(shots[i - 1], time), poseOf(S, time), io(local / 0.9)) : poseOf(S, time);
          if (!DV) {
          pivot.rotation.y = p.az * FOLLOW * RAD; pivot.updateMatrixWorld(true);
          aimAt(camera, p);
          }
          const focus = camera.position.distanceTo(p.f) * p.near;
          lens.set(camera, { focus, range: p.range, max: live.flat ? 0 : p.blur * ST.dof });
          if (strip) {
            const on = S.strip ? Math.sin(Math.PI * clamp((u - 0.03) / 0.94)) : 0;
            if (S.strip) { const a = lerp(S.strip[0], S.strip[1], io((u - 0.05) / 0.85)) * RAD, r = 0.3 * (H / 0.11); strip.position.set(Math.sin(a) * r, S.c.y + 0.1 * H, Math.cos(a) * r); strip.lookAt(0, S.c.y, 0); }
            strip.intensity = S.strip ? S.strip[2] * on * (PB && (pourAt(time)?.level ?? 1) < 0.5 ? 0.12 : 1) : 0; // boş bardağın düz dibi şeridi ayna gibi yansıtır
          }
          const tau = S.splash ? tauAt(b, local) : -1;
          if (splash) { splash.group.visible = !!S.splash; if (S.splash) splash.update(tau); }
          if (mist) { const t = S.spray ? local - b.hit : -1; mist.update(t, { gain: dark ? 0.8 * p.exp : 1 }); product?.press?.(S.spray ? smoothstep(-0.1, 0, t) * (1 - smoothstep(0.5, 0.75, t)) : 0); }
          if (PB) product.pour?.(pourAt(time));
          product?.update?.(time);
          motes?.update(time, camera, { focus, range: p.range * 1.5, bokeh: p.blur * ST.dof, gain: 0.7 * p.exp });
          studio.update(camera, { time, envRotation: p.env, glow: { at: [180 + p.az, 1.8], size: glowSize, power: glowPower * p.glow }, ripples: S.splash && tau > 0 && tau < 0.19 ? [splash.ripple(tau, 1.1)] : [], ...(caustic ? { caustic } : {}) });
          grade.set({ exposure: exposure * p.exp });
          for (const it of items) if (it.kind === 'shade') it.obj.material.color.copy(grade.toned(back[0], exposure * p.exp)); // perde, fonun o karedeki rengindedir
          stage.fx.bloom = p.bloom * BL;
          animate(time, frame, b, DV ? spotOnPivot : spot);
        };
        stage.add(await skilled(stage, { scene, camera, update }), { from: 0, duration: durationInFrames });
        stage.overlay = overlay;
        return {
          ...(gadgets.some((d) => d.clips.length) ? { prepare: seekClips } : {}),
          render(ctx) {
            const f = ctx.frame;
            let cut = 1;
            for (const c of cuts) cut *= 0.3 + 0.7 * smoothstep(0, 3, Math.abs(f - c + 0.5));
            stage.fx.aberration = 0; stage.fx.vignette = 0; /* vinyet film rengindedir: köşedeki yazı kararmasın */ stage.fx.grain = 0.012; stage.fx.flash = 0;
            stage.fx.fade = Math.min(1, f / (fps * 0.4)) * cut; // sonda kararma yok: son kare, kapanışın tam hâlidir (döngü ve küçük resim için)
            stage.render(ctx);
          },
        };
      };
      const seekClips = async (ctx) => { const time = ctx.frame / fps; await Promise.all(gadgets.flatMap((d) => d.clips.map((c) => { const at = director.clipTime(d, c.screen, c.start, time); return at == null ? null : c.clip.seek(at); }))); };
      if (ST) return stageFilm();
      const stage = new Stage({ renderer, width: RW, height: RH, base: { width, height }, bloom: { strength: 0.07, radius: 0.5, threshold: 1.1 } });
      const around = DV ? deviceAir() : null;
      // Klasik reklam ton eğrisiz çizilir: fon, yazı, logo ve ekran görüntüsü dosyadaki renkleriyle çıkar (ışık sahnesinin kendi eğrisi kalır).
      renderer.toneMapping = THREE.NoToneMapping;
      if (DV) scene.add(director.rig);
      const poseAt = (i) => blocks[Math.max(0, i)].layout?.product ?? { sx: 0, sy: 0, size: 0 };
      // Önce/sonra bloğunda telefon ekranı silme çizgisiyle birlikte değişir.
      const screenOf = (blk, time) => (blk.type === 'compare' ? (time >= blk.tw + WIPE * 0.5 ? blk.after.screen : blk.before.screen) : null) ?? blk.screen ?? 0;
      // Ekranda hangi bloğun ekranı var: geçişin ilk yarısında hâlâ önceki bloğunki (telefon dönerken değişir).
      const shownAt = (time) => { let i = blocks.findIndex((b) => time < b.t1); if (i < 0) i = blocks.length - 1; return i && io((time - blocks[i].t0) / 0.6) <= 0.5 ? i - 1 : i; };
      // Telefon ekranındaki video, ekran göründüğü andan başlar: aynı ekranı gösteren ardışık bloklar boyunca sürer.
      const nScreens = Math.max(1, prod?.screens?.length ?? 1), scr = (blk, time) => clamp(Math.round(screenOf(blk, time)) || 0, 0, nScreens - 1);
      const since = (j, time) => {
        const blk = blocks[j], idx = scr(blk, time);
        if (blk.type === 'compare' && time >= blk.tw + WIPE * 0.5 && scr(blk, blk.t0) !== idx) return blk.tw + WIPE * 0.5;
        let k = j;
        while (k > 0 && scr(blocks[k - 1], blocks[k - 1].t1) === idx) k--;
        return k ? blocks[k].t0 + 0.3 : 0;
      };
      for (const c of product?.clips ?? []) clips.push({ clip: c.clip, at: c.screen == null ? (time) => time : (time) => { const j = shownAt(time); return scr(blocks[j], time) === c.screen ? Math.max(0, time - since(j, time)) + c.start : null; } });
      // Kaymanın yatay ötelemesi (ekran birimi): sağdan girer, sola çıkar.
      const swipeX = (blk, time) => ((blk.swipeIn ? 1 - io((time - blk.t0) / SWIPE) : 0) - (blk.swipeOut ? io((time - blk.t1) / SWIPE) : 0)) * (2 * aspect + 0.3);
      // Ürünü yerine koyar. Dekupe görsel dönmez: hafifçe süzülür ve eğilir, gölgesi zeminde kalır.
      const place = (p, pv, sx, sy, size, time, turn, amp) => {
        const S = Math.max(1e-4, size * 2 * HALF);
        pv.scale.setScalar(S);
        pv.visible = size > 0.002;
        if (p.flat) {
          const lift = 0.5 + 0.5 * Math.sin(time * 1.6);
          pv.position.set(sx * HALF, sy * HALF + (0.01 + 0.025 * lift) * S, 0);
          pv.rotation.set(0.05 * Math.sin(time * 0.7), 0.22 * Math.sin(time * 0.9), 0.025 * Math.sin(time * 0.6 + 1));
          if (p.ground) { p.ground.visible = pv.visible; p.ground.position.set(sx * HALF, sy * HALF, 0); p.ground.scale.setScalar(S); p.setLift(lift); }
          return;
        }
        pv.position.set(sx * HALF, sy * HALF + 0.05 * Math.sin(time * 1.6), 0);
        pv.rotation.set(0.1 + 0.04 * Math.sin(time * 0.9), p.sway ? amp * Math.sin(time * 0.9) + turn : time * 0.55 + turn, p.sway ? 0.05 * Math.sin(time * 0.7) : -0.12);
      };
      const swayOf = (blk) => (blk.type === 'step' || (blk.type === 'feature' && blk.callout) ? 0.16 : 0.42); // tur adımında telefon daha sakin: etiket okunur kalsın
      const updateDevices = (time, b, local) => {
        const { pose } = director.apply(time), rig = director.rig;
        rig.rotation.set(pose.rx, pose.ry, 0); rig.scale.setScalar(pose.S * HALF);
        rig.position.copy(pose.f).multiplyScalar(-pose.S * HALF).applyEuler(rig.rotation); rig.position.x += pose.x * HALF; rig.position.y += pose.y * HALF;
        around(pose, time);
        rig.updateMatrixWorld(true);
        bgMat.uniforms.uPos.value.set(0.5 + clamp(pose.x / aspect, -1, 1) * 0.4, 0.5 + clamp(pose.y, -1, 1) * 0.4); bgMat.uniforms.uAmt.value = darkBg ? 0.2 : 0.12;
      };
      const update = ({ frame }) => {
        const time = frame / fps;
        let i = blocks.findIndex((b) => time < b.t1);
        if (i < 0) i = blocks.length - 1;
        const b = blocks[i], local = time - b.t0, A = DV ? null : poseAt(i - 1), B = DV ? null : poseAt(i), k = i ? io(local / (A?.size && !B.size ? 0.42 : 0.6)) : 1; // yazı sahnesine geçerken ürün daha çabuk çekilir
        const enter = spring({ frame: frame - 2, fps, stiffness: 90, damping: 13 });

        camera.position.set(0, 0, DIST - 0.35 * clamp(local / (b.t1 - b.t0)) + 0.12 * beatPulse((time * bpm) / 60, 7));
        camera.lookAt(0, 0, 0);
        bgMat.uniforms.uTime.value = time;
        boost = shake = 0;
        if (DV) { camera.position.set(0, 0, DIST); updateDevices(time, b, local); }
        if (product) {
          let sx = lerp(A.sx, B.sx, k), sy = lerp(A.sy, B.sy, k), size = lerp(A.size, B.size, k) * (i ? 1 : enter);
          const rg = rigs.get(b);
          if (rg?.pose) ({ sx, sy, size } = rg.pose(time, { sx, sy, size }));
          // Sürekli dönüş + her blok geçişinde bir tur: geçiş, ürünün hareketiyle bağlanır.
          const turn = (i + (i ? k : enter)) * Math.PI * 2;
          place(product, pivot, sx, sy, size, time, turn, i ? lerp(swayOf(blocks[i - 1]), swayOf(b), k) : swayOf(b));
          product.update?.(time); // gerçek malzemeli ürünler: kabarcıklar, süzülen damlalar
          product.setScreen?.(screenOf(k > 0.5 ? b : blocks[Math.max(0, i - 1)], time));
          bgMat.uniforms.uPos.value.set(0.5 + (sx / aspect) * 0.5, 0.5 + sy * 0.5);
          bgMat.uniforms.uAmt.value = 0.16 * Math.min(1, size * 2.2);
        } else if (!DV) bgMat.uniforms.uAmt.value = 0.08;
        // Karusel görselleri: sayfasıyla birlikte kayar; ışık, ekrandaki görselin arkasına geçer.
        for (const m of medias) {
          const P = m.b.layout.media, last = m.b === blocks.at(-1), on = time >= m.b.t0 && (last || time < m.b.t1 + (m.b.swipeOut ? SWIPE : 0));
          const dx = swipeX(m.b, time), pop = m.b.swipeIn ? 1 : spring({ frame: (time - m.b.t0) * fps - 2, fps, stiffness: 90, damping: 13 }), gone = m.b.swipeOut || last ? 1 : smoothstep(0, 0.28, m.b.t1 - time);
          place(m.product, m.pivot, P.sx + dx, P.sy, on ? P.size * pop * gone : 0, time, 0, 0.3);
          const j = !on && finale.line && time >= finale.t0 ? finale.line.indexOf(m) : -1, q = j < 0 ? null : finale.places[j];
          if (q) { place(m.product, m.pivot, q.sx, q.sy, q.size * spring({ frame: (time - finale.t0 - 0.3 - j * 0.09) * fps, fps, stiffness: 120, damping: 13 }), time, 0, 0.12); continue; }
          if (m.product.ground && !on) m.product.ground.visible = false;
          if (on && Math.abs(dx) < aspect) { bgMat.uniforms.uPos.value.set(0.5 + ((P.sx + dx) / aspect) * 0.5, 0.5 + P.sy * 0.5); bgMat.uniforms.uAmt.value = 0.16 * Math.min(1, P.size * 2.2); }
        }
        // Sahne donanımları (kutu, tablo, fiyat): kendi parçalarını zamana göre yerleştirir; sarsıntı kamerayı kaydırır.
        for (const r of rigs.values()) r.update(time);
        camera.position.y += shake;
        pivot.updateMatrixWorld(true);

        const drift = (i + k) * 0.5, F = 1 / Math.tan((camera.fov * Math.PI) / 360);
        camera.updateMatrixWorld();
        for (const m of shapes.children) {
          const u = m.userData;
          m.position.set(u.x + Math.sin(time * u.sp + u.ph + drift) * 0.3, u.y + Math.cos(time * u.sp * 0.8 + u.ph + drift * 1.3) * 0.3, u.z);
          m.rotation.set(time * u.sp * 0.7 + u.ph, time * u.sp * 0.5 + drift, u.ph);
          // Yazının arkasına denk gelen şekil küçülür: açık renkli şekil üstünde yazı okunmaz.
          const pr = m.position.clone().project(camera), sr = (u.s * 0.55 * F) / (camera.position.z - u.z);
          const px = pr.x * aspect, py = pr.y;
          const clear = lerp(i ? clearOf(blocks[i - 1], px, py, sr) : 1, clearOf(b, px, py, sr), i ? io(clamp(local / 0.45)) : 1);
          m.scale.setScalar(Math.max(1e-4, u.s * clear * (0.6 + 0.4 * spring({ frame: frame - 4 - u.ph * 3, fps, stiffness: 80, damping: 12 }))));
        }

        animate(time, frame, b, spotOnPivot);
        // Blok başlarında kısa bir pozlama vuruşu.
        let flash = i && !DV ? 0.05 * Math.exp(-local * 9) : 0;
        if (b.type === 'countdown' && local >= b.per) flash = Math.max(flash, 0.05 * Math.exp(-(local % b.per) * 9));
        if (b.type === 'compare' && time >= b.tw) flash = Math.max(flash, 0.06 * Math.exp(-(time - b.tw) * 9));
        stage.fx.flash = Math.max(flash, boost);
      };
      stage.add(await skilled(stage, { scene, camera, update }), { from: 0, duration: durationInFrames });
      stage.overlay = overlay;

      const api = {
        render(ctx) {
          stage.fx.aberration = 0; // ekran görüntüsündeki ince yazıda renk saçağı olmasın
          stage.fx.vignette = 0.1;
          stage.fx.grain = DV ? 0 : 0.004;
          stage.fx.fade = Math.min(1, ctx.frame / (fps * 0.25)); // son kare kapanışın tam hâlidir
          stage.render(ctx);
        },
      };
      // Video varsa: her kareden önce görünen kliplerin tam o kareye karşılık gelen görüntüsü aranır (oynatma yok).
      if (gadgets.some((d) => d.clips.length)) api.prepare = seekClips;
      if (clips.length) api.prepare = async (ctx) => { const time = ctx.frame / fps; await Promise.all(clips.map((c) => { const at = c.at(time); return at == null ? null : c.clip.seek(at); })); };
      return api;
    },
  });
}
