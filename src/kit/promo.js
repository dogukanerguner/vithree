// Reklam ve sosyal medya videoları. Bir promo; marka, ürün ve şablondan oluşur:
//
//   promo({ id: 'fizz', template: 'product-launch', format: 'wide',
//           brand: { name: 'FIZZ', colors: { bg: ['#ff7a1a', '#ffc21a'], accent: '#ffffff' } },
//           product: { kind: 'can', label: 'FIZZ' },
//           headline: 'MANGO FIZZ', tagline: 'Sparkling. Real fruit. Zero sugar.',
//           features: [{ title: 'Real mango', body: 'Pressed, not flavoured.' }], cta: { title: 'Try it today', button: 'Shop now' } })
//
// Şablon, içerikten bir "blok" listesi üretir (hero, feature, text, stat, quote, cta, countdown, compare, logo).
// `scenes` ile bloklar elle de yazılabilir.
// Aynı içerik her formatta (wide 16:9, square 1:1, portrait 4:5, reel/story 9:16) yeniden yerleşir.
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { defineComposition, Stage, loadFont, createOverlay, textLetters, textPlane, loadAudio, spring, clamp, lerp, smoothstep, Easing, mulberry32, beatPulse } from 'vithree';
import { createProduct } from './products.js';
import { createBand, autoScore } from './sound.js';
import { createPattern, patternsReady } from './patterns.js';
import { palette as getPalette, mix, contrast, luma } from './palettes.js';
import { typeface, loadTypeface } from './typefaces.js';

// Glob anahtarlarının öneki takma ada göre değişir (@project, @deps): dosyalar yolun sonuna göre bulunur.
const byTail = (map, tail) => { for (const k in map) if (k.endsWith(tail)) return map[k]; };
const MUSIC_FILES = { ...import.meta.glob('@project/films/music/*.{mp3,wav,m4a,ogg}', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/music/*.{mp3,wav,m4a,ogg}', { eager: true, query: '?url', import: 'default' }) };
// Görseller (logo, afiş, ürün fotoğrafı): films/assets/ altına konur ve dosya adıyla anılır.
const ASSETS = { ...import.meta.glob('@project/films/assets/*', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/assets/*', { eager: true, query: '?url', import: 'default' }) };
const asset = (name) => { const u = /^(https?:|\/|data:)/.test(name) ? name : byTail(ASSETS, `/films/assets/${name}`); if (!u) throw new Error(`films/assets/${name} not found`); return u; };
export const FORMATS = { wide: [1920, 1080], square: [1080, 1080], portrait: [1080, 1350], reel: [1080, 1920], story: [1080, 1920] };
const DUR = { quote: 3.6, hero: 3.2, feature: 2.8, text: 2.4, stat: 2.8, cta: 3.4, compare: 5, logo: 3.2 };
const SCENE_TYPES = ['hero', 'feature', 'text', 'stat', 'quote', 'cta', 'countdown', 'compare', 'logo'];
const WIPE = 0.9; // önce/sonra silme çizgisinin ekranı geçme süresi (sn)
const io = (u) => Easing.inOutCubic(clamp(u));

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
    ...(s.features ?? []).map((f, i) => ({ type: 'feature', kicker: f.kicker ?? 'FEATURE', screen: f.screen ?? i + 1, ...f })),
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
};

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
  // Logo jeneriği: ürün varsa üstte 3B amblem olur, yazılar altına dizilir.
  if (type === 'logo' && has) return { product: { sx: 0, sy: 0.36, size: 0.3 }, col: { x: 0, align: 'center', maxW: a * 1.6, mode: 'top', y: -0.02 } };
  if (type === 'text' || type === 'countdown' || !has) return { product: { sx: 0, sy: 0, size: 0 }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'center', y: 0 } };
  if (side) return { product: { sx: -0.5 * a, sy: 0, size: 0.6 }, col: { x: 0.02 * a, align: 'left', maxW: a * 0.9, mode: 'center', y: 0, scale: 1.4 } };
  if (type === 'stat') return { product: { sx: 0, sy: -0.46, size: 0.36 }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'center', y: 0.42 } };
  const size = tall ? 0.36 : 0.38, sy = tall ? 0.4 : 0.42;
  return { product: { sx: 0, sy, size }, col: { x: 0, align: 'center', maxW: a * 1.7, mode: 'top', y: sy - size - 0.05 } };
}

function buttonMesh(text, size, bg, ink, align, face = 'Inter', weight = 900) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), px = 120;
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
  m.renderOrder = 1000;
  return m;
}

const wrapText = (text, max) => {
  const out = [];
  for (const para of [].concat(text ?? [])) {
    let line = '';
    for (const w of String(para).split(' ')) {
      if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
    }
    if (line) out.push(line);
  }
  return out;
};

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
    shapes: { family: pick(['mixed', 'balls', 'rings', 'gems', 'soft', 'blocks', 'sharp', 'loops', 'toys']), finish: pick(['glossy', 'glossy', 'matte', 'metal', 'candy']) },
  };
}

export function promo(spec) {
  if (spec.format && !FORMATS[spec.format] && !spec.size) throw new Error(`Promo: unknown format "${spec.format}" (known: ${Object.keys(FORMATS).join(', ')})`);
  const [width, height] = spec.size ?? FORMATS[spec.format ?? 'wide'] ?? FORMATS.wide, fps = spec.fps ?? 30, aspect = width / height;
  const make = spec.scenes ? () => spec.scenes : TEMPLATES[spec.template ?? 'product-launch'];
  if (!make) throw new Error(`Promo: unknown template "${spec.template}" (known: ${Object.keys(TEMPLATES).join(', ')})`);
  (spec.scenes ?? []).forEach((sc, i) => { if (!SCENE_TYPES.includes(sc.type)) throw new Error(`Promo, scene ${i + 1}: unknown type "${sc.type}" (known: ${SCENE_TYPES.join(', ')})`); });
  const music = spec.music === false ? null : typeof spec.music === 'string' ? { style: spec.music } : spec.music ?? { style: 'upbeat' };
  const bpm = music?.bpm ?? 118, beat = 60 / bpm;
  // Blok süreleri vuruşa yuvarlanır: kesmeler müziğe oturur.
  let t = 0;
  const blocks = make(spec).filter(Boolean).map((b, i) => {
    let secs = b.for ?? DUR[b.type] ?? 2.6;
    const extra = {};
    if (b.type === 'countdown') {
      // Her rakam tam vuruş sürer; blok, rakam sayısı kadar uzar.
      extra.values = countValues(b.count ?? 3, i);
      extra.per = Math.max(1, Math.round((b.every ?? (b.for != null ? b.for / extra.values.length : 1)) / beat)) * beat;
      secs = extra.values.length * extra.per;
    }
    if (b.type === 'compare') {
      for (const k of ['before', 'after']) if (!b[k] || typeof b[k] !== 'object') throw new Error(`Promo, scene ${i + 1}: compare needs "before" and "after", each like { "title": "…", "body": "…" }`);
      if (!b.before.image !== !b.after.image) throw new Error(`Promo, scene ${i + 1}: compare needs an image on both sides: "${b.before.image ? 'after' : 'before'}.image" is missing`);
    }
    const n = Math.max(2, Math.round(secs / beat)), dur = n * beat, blk = { ...b, ...extra, t0: t, t1: t + dur };
    // Silme çizgisi bloğun ortasındaki vuruşta başlar.
    if (b.type === 'compare') blk.tw = t + clamp(Math.round(n * (b.at ?? 0.5)), 1, n - 1) * beat;
    t += dur;
    return blk;
  });
  const duration = t + 0.4, durationInFrames = Math.ceil(duration * fps);
  // "design": tek tohumdan marka görünümü: palet, fon deseni, yazı karakteri, süs şekillerinin ailesi ve yüzeyi.
  // brand.colors, brand.pattern, brand.typeface ve shapeStyle ile elle yazılan her şey tasarımı ezer.
  const PD = spec.design != null && spec.design !== false ? promoDesign(spec.design) : null;
  const C = { bg: ['#1b1140', '#3b1d8f'], accent: '#ffd23f', text: '#ffffff', shapes: null, ...PD?.colors, ...(spec.brand?.colors ?? {}) };
  const brandPattern = spec.brand?.pattern ?? PD?.pattern, shapeStyle = { ...PD?.shapes, ...spec.shapeStyle };
  const face = spec.brand?.typeface != null || PD ? typeface(spec.brand?.typeface ?? PD.seed) : null;
  if (typeof C.bg === 'string') C.bg = [C.bg, C.bg];
  const has = !!spec.product;

  return defineComposition({
    id: spec.id, width, height, fps, bpm, durationInFrames, peak: spec.peak ?? 0.75, promo: { blocks, duration },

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
      for (const [i, b] of blocks.entries()) {
        if (i) band.sfx.whoosh(b.t0 - 0.22, b.t0 + 0.08, 0.22, 500, 6000);
        band.sfx.pop(b.t0 + 0.12, 620 + (i % 3) * 90, 0.7);
        if (b.type === 'cta' || b.type === 'stat') band.sfx.sparkle(b.t0 + 0.3, 6, 0.5);
        if (b.type === 'countdown') b.values.forEach((_, j) => { const tj = b.t0 + j * b.per; band.sfx.thud(tj, 0.9); if (j) band.sfx.pop(tj + 0.02, 520 + j * 70, 0.8); });
        if (b.type === 'compare') { band.sfx.whoosh(b.tw - 0.05, b.tw + WIPE, 0.25, 600, 7000); band.sfx.sparkle(b.tw + WIPE * 0.6, 5, 0.4); }
        if (b.type === 'logo') { band.sfx.impact(b.t0 + 0.1, 0.5); band.sfx.sparkle(b.t0 + 0.35, 8, 0.7); }
      }
    },

    async setup({ renderer }) {
      await loadFont('Inter', interBlack, { weight: '900' });
      await loadFont('Inter', interBold, { weight: '700' });
      if (face) await loadTypeface(face);
      const rand = mulberry32(spec.seed ?? 21);
      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
      scene.environmentIntensity = 0.55;
      const FOV = 30, DIST = 10, HALF = DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 200);
      const key = new THREE.DirectionalLight('#ffffff', 1.5);
      key.position.set(4, 6, 8);
      const rim = new THREE.DirectionalLight(C.accent, 0.7);
      rim.position.set(-6, 2, -4);
      scene.add(key, rim, new THREE.AmbientLight('#ffffff', 0.15));

      // Fon deseni: brand.pattern → degradenin üstüne tek renk baskı (maske olarak çizilir, yavaşça kayar).
      let bgPat = null;
      if (brandPattern != null && brandPattern !== false) {
        const p = typeof brandPattern === 'object' ? brandPattern : { use: brandPattern };
        const pat = createPattern({ ...p, colors: ['#000000', '#ffffff'], contrast: undefined, palette: undefined });
        bgPat = { texture: pat.texture, aspect: pat.aspect, color: p.color ?? C.accent, amount: p.amount ?? 0.16, tiles: p.tiles ?? 4 };
      }
      // Fon: marka renklerinde yumuşak degrade + ürünün arkasında ışık.
      const bgMat = new THREE.ShaderMaterial({
        depthWrite: false, depthTest: false,
        uniforms: { uPat: { value: bgPat?.texture ?? null }, uPatColor: { value: new THREE.Color(bgPat?.color ?? '#ffffff') }, uPatAmt: { value: bgPat?.amount ?? 0 }, uPatScale: { value: new THREE.Vector2(bgPat?.tiles ?? 1, (bgPat?.tiles ?? 1) * (bgPat?.aspect ?? 1) / aspect) }, uA: { value: new THREE.Color(C.bg[0]) }, uB: { value: new THREE.Color(C.bg[1]) }, uGlow: { value: new THREE.Color(C.glow ?? '#ffffff') }, uPos: { value: new THREE.Vector2(0.5, 0.5) }, uAmt: { value: 0.3 }, uTime: { value: 0 }, uAspect: { value: aspect } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 1.0, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform vec3 uA, uB, uGlow, uPatColor; uniform vec2 uPos, uPatScale; uniform float uAmt, uTime, uAspect, uPatAmt; uniform sampler2D uPat;
          void main(){
            float k = vUv.y + 0.07 * sin(vUv.x * 3.0 + uTime * 0.35) + 0.05 * sin(vUv.x * 7.0 - uTime * 0.22);
            vec3 col = mix(uB, uA, smoothstep(0.0, 1.0, k));
            if (uPatAmt > 0.0) col = mix(col, uPatColor, uPatAmt * texture2D(uPat, (vUv - 0.5) * uPatScale + vec2(uTime * 0.012, uTime * 0.007)).r);
            vec2 d = (vUv - uPos) * vec2(uAspect, 1.0);
            col += uGlow * uAmt * exp(-dot(d, d) * 5.0);
            gl_FragColor = vec4(col, 1.0);
          }`,
      });
      const bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bgMat);
      bg.frustumCulled = false;
      bg.renderOrder = -1000;
      scene.add(bg);

      // Süzülen şekiller: kenarlarda, ürünün arkasında.
      const shapes = new THREE.Group();
      scene.add(shapes);
      const FINISH = { glossy: { roughness: 0.25, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.15 }, matte: { roughness: 0.9, metalness: 0 }, metal: { roughness: 0.28, metalness: 0.9 }, candy: { roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transmission: 0.35, thickness: 0.6 } };
      const palette = (C.shapes ?? [C.accent, '#ffffff', C.bg[0]]).map((c) => new THREE.MeshPhysicalMaterial({ color: c, ...(FINISH[shapeStyle.finish] ?? FINISH.glossy) }));
      const GEO = { ball: () => new THREE.SphereGeometry(0.5, 40, 28), ring: () => new THREE.TorusGeometry(0.42, 0.17, 20, 56), gem: () => new THREE.IcosahedronGeometry(0.52, 0), pill: () => new THREE.CapsuleGeometry(0.26, 0.5, 8, 24), knot: () => new THREE.TorusKnotGeometry(0.34, 0.12, 90, 14),
        cube: () => new RoundedBoxGeometry(0.8, 0.8, 0.8, 4, 0.14), cone: () => new THREE.ConeGeometry(0.46, 0.9, 32), octa: () => new THREE.OctahedronGeometry(0.56, 0), disc: () => new THREE.CylinderGeometry(0.5, 0.5, 0.16, 40), thin: () => new THREE.TorusGeometry(0.46, 0.05, 12, 64), star: () => new THREE.DodecahedronGeometry(0.5, 0), bar: () => new RoundedBoxGeometry(0.22, 1.0, 0.22, 3, 0.1) };
      const FAMILY = { mixed: ['ball', 'ring', 'gem', 'pill', 'knot'], balls: ['ball'], rings: ['ring', 'thin', 'ring'], gems: ['gem', 'octa', 'star'], soft: ['ball', 'pill', 'disc'], blocks: ['cube', 'bar', 'disc'], sharp: ['cone', 'octa', 'bar'], loops: ['thin', 'knot', 'ring'], toys: ['cube', 'ball', 'cone', 'ring'] };
      if (shapeStyle.family && !FAMILY[shapeStyle.family]) throw new Error(`Promo: unknown shape family "${shapeStyle.family}" (known: ${Object.keys(FAMILY).join(', ')})`);
      const geos = (FAMILY[shapeStyle.family] ?? FAMILY.mixed).map((k) => GEO[k]());
      const N = spec.shapes === false ? 0 : typeof spec.shapes === 'number' ? spec.shapes : has ? 8 : 11;
      for (let i = 0; i < N; i++) {
        const m = new THREE.Mesh(geos[i % geos.length], palette[i % palette.length]);
        const ang = (i / N) * Math.PI * 2 + rand() * 0.5, r = 0.88 + rand() * 0.36; // kenarlarda: yazıların ve ürünün arkasına girmesinler
        m.userData = { x: Math.cos(ang) * r * aspect * HALF * 1.05, y: Math.sin(ang) * r * HALF * 1.05, z: -1.5 - rand() * 5, ph: rand() * 6.28, sp: 0.3 + rand() * 0.5, s: 0.3 + rand() * 0.55 };
        shapes.add(m);
      }

      await patternsReady();
      const product = has ? await createProduct({ ...spec.product, url: spec.product.image ? asset(spec.product.image) : spec.product.url, kind: spec.product.kind ?? (spec.product.image ? 'image' : 'can'), label: spec.product.label ?? spec.brand?.name, accent: spec.product.accent ?? C.accent }) : null;
      const pivot = new THREE.Group();
      if (product) { pivot.add(product.root); scene.add(pivot); }

      // Yazılar: her blok kendi öğelerini kurar; görünürlük ve hareket zamandan hesaplanır.
      const overlay = createOverlay(aspect), hud = { depthTest: false, hud: true }, items = [];
      const fit = (obj, maxW) => { const w = obj.userData.width ?? 1; if (w > maxW) obj.scale.setScalar(maxW / w); return obj; };
      // extra: { t0, t1 } öğeye bloğun içinde kendi penceresini verir (geri sayım rakamı, önce/sonra yazısı);
      // box: ortalanmış öğenin (rakam, logo) yüksekliği.
      const put = (b, obj, slot, y, delay, kind, extra = {}) => {
        fit(obj, slot.maxW);
        obj.position.set(slot.x, y, 0);
        overlay.add(obj, null);
        items.push({ b, obj, kind, delay, y, s: obj.scale.x, ...extra });
        // Yazının ekrandaki kutusu: süs şekilleri buradan uzak durur (bkz. clearOf).
        const w = (obj.userData.width ?? 0.5) * obj.scale.x, x0 = slot.align === 'left' && !extra.box ? slot.x : slot.x - w / 2;
        (b.rects ??= []).push(extra.box ? [x0, x0 + w, y - extra.box / 2, y + extra.box / 2] : [x0, x0 + w, y - 0.05, y + 0.14]);
      };
      const flat = (w, h, color, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = order; return m; };
      // Görseller (logo, önce/sonra fotoğrafları) önceden yüklenir: bloklar eşzamanlı kurulur.
      const textures = new Map();
      for (const name of blocks.flatMap((b) => (b.type === 'logo' ? [b.logo ?? spec.brand?.logo] : b.type === 'compare' ? [b.before.image, b.after.image] : [])).filter(Boolean)) {
        if (textures.has(name)) continue;
        const tex = await new THREE.TextureLoader().loadAsync(asset(name));
        tex.colorSpace = THREE.SRGBColorSpace;
        textures.set(name, tex);
      }
      // Bir ekran noktasının (yarıçapı r) bloğun yazılarından uzaklığı → 0 (üstünde) … 1 (uzakta).
      const clearOf = (b, x, y, r) => {
        let d = 9;
        for (const [x0, x1, y0, y1] of b.rects ?? []) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)) - r);
        return smoothstep(-0.02, 0.14, d);
      };
      const F9 = face ? face.title : (px) => `900 ${px}px Inter`, F7 = face ? face.text : (px) => `700 ${px}px Inter`;
      // Öğeleri alt alta dizer; sütun sonunda ortalanır ya da üstten başlatılır.
      const stack = (b, els, col, extra) => {
        const total = els.reduce((h, e) => h + e.size * (1 + e.gap), 0) - (els.at(-1)?.size ?? 0) * (els.at(-1)?.gap ?? 0);
        let y = col.mode === 'top' ? col.y : col.y + total / 2;
        els.forEach((e, i) => {
          const base = e.kind === 'button' || e.kind === 'bar' ? y - e.size / 2 : y - e.size * 0.86;
          put(b, e.obj, col, base, 0.06 + i * 0.11, e.kind, e.box ? { ...extra, box: e.size } : extra);
          y -= e.size * (1 + e.gap);
        });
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
        const titleLines = type === 'text' ? [].concat(c.lines ?? []) : Array.isArray(c.title) ? c.title : c.title ? wrapText(c.title, chars(sT, 0.58)) : [];
        titleLines.forEach((ln, i) => add(textLetters(ln, { font: F9(220), size: sT, color: type === 'text' && i % 2 ? C.accent : C.text, align: col.align, letterSpacing: -0.01, ...hud }), sT, 'letters', i === titleLines.length - 1 ? 0.5 : 0.12));
        wrapText(c.body, chars(sB, 0.5)).slice(0, 4).forEach((ln) => add(textPlane(ln, { font: F7(90), size: sB, color: C.text, align: col.align, ...hud }), sB, 'plane', 0.45));
        if (c.button) { if (els.length) els.at(-1).gap += 0.5; add(buttonMesh(c.button, 0.078 * K, C.accent, C.buttonText ?? C.bg[1], col.align, face?.display.family, face?.display.weight), 0.078 * 1.9 * K, 'button', 0.5); }
        if (c.handle) add(textPlane(c.handle, { font: F7(90), size: 0.05 * K, color: C.text, align: col.align, ...hud }), 0.05 * K, 'plane');
        stack(b, els, col, extra);
      };
      blocks.forEach((b) => {
        const img = b.type === 'compare' && !!b.before.image, mark = b.type === 'logo' ? textures.get(b.logo ?? spec.brand?.logo) : null;
        const Lb = layout(b.type === 'compare' ? 'feature' : b.type, aspect, b.type === 'logo' ? has && !mark : has || img);
        // Fotoğraflı karşılaştırmada ürünün yerini kart alır: ürün bu blokta küçülüp kaybolur.
        b.layout = img ? { ...Lb, product: { ...Lb.product, size: 0 } } : Lb;
        if (b.type === 'hero') {
          if (b.title) put(b, textLetters(b.title, { font: F9(220), size: Lb.title.size, color: C.text, align: 'center', letterSpacing: -0.01, ...hud }), Lb.title, Lb.title.y, 0.1, 'letters');
          wrapText(b.tagline, Math.max(22, Math.round(aspect * 26))).forEach((ln, i) => put(b, textPlane(ln, { font: F7(90), size: Lb.tagline.size, color: C.text, align: 'center', ...hud }), Lb.tagline, Lb.tagline.y - i * Lb.tagline.size * 1.35, 0.55 + i * 0.1, 'plane'));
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
        if (b.type === 'logo') {
          // Amblem (görsel ya da 3B ürün) → marka adı → çizgi → slogan; arkadan bir halka açılır.
          const col = Lb.col, els = [], K = aspect > 1.25 ? 1.35 : 1, sN = 0.24 * K, sT = 0.066 * K, tl = wrapText(b.tagline, Math.max(22, Math.round(aspect * 26)));
          if (mark) {
            const ar = mark.image.width / mark.image.height || 1, h = Math.min(0.56 * K, (col.maxW * 0.8) / ar), m = flat(ar * h, h, '#ffffff', 1000);
            m.material.map = mark;
            m.userData.width = ar * h;
            els.push({ obj: m, size: h, kind: 'button', gap: 0.3, box: true });
          }
          if (b.title) els.push({ obj: textLetters(String(b.title), { font: F9(220), size: sN, color: C.text, align: 'center', letterSpacing: -0.01, ...hud }), size: sN, kind: 'letters', gap: 0.25 });
          if (els.length && tl.length) { const bar = flat(0.44 * K, 0.016, C.accent, 1000); bar.userData.width = 0.44 * K; els.push({ obj: bar, size: 0.016, kind: 'bar', gap: 3.5 }); }
          tl.forEach((ln) => els.push({ obj: textPlane(ln, { font: F7(90), size: sT, color: C.text, align: 'center', ...hud }), size: sT, kind: 'plane', gap: 0.4 }));
          stack(b, els, col);
          const r0 = b.rects?.[0], ring = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.5, 96), new THREE.MeshBasicMaterial({ color: C.accent, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
          ring.renderOrder = 990;
          ring.position.set(Lb.product.size ? Lb.product.sx : col.x, Lb.product.size ? Lb.product.sy : r0 ? (r0[2] + r0[3]) / 2 : 0, 0);
          overlay.add(ring, null);
          items.push({ b, obj: ring, kind: 'ring', delay: 0.1, y: ring.position.y, s: 1 });
          return;
        }
        if (b.type === 'compare') {
          // "Önce" hâli soluk bir perdeyle örtülür; perde vuruşla birlikte soldan sağa silinir ve "sonra" hâli ortaya çıkar.
          const veil = flat(aspect * 2, 2, luma(C.text) >= 0.5 ? '#14141b' : '#ecebf1', 900);
          overlay.add(veil, null);
          items.push({ b, obj: veil, kind: 'veil', delay: 0, y: 0, s: 1, card: img });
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
          } else {
            const line = flat(0.014, 2, C.text, 990);
            overlay.add(line, null);
            items.push({ b, obj: line, kind: 'wipe', delay: 0, y: 0, s: 1 });
          }
          flow(b, { kicker: b.before.label ?? 'Before', ...b.before }, 'feature', Lb.col, { t1: b.tw + WIPE * 0.42, fade: 0.2 }, C.text);
          flow(b, { kicker: b.after.label ?? 'After', ...b.after }, 'feature', Lb.col, { t0: b.tw + WIPE * 0.5 });
          return;
        }
        flow(b, b, b.type, Lb.col);
      });

      // Logo: ilk sahneden sonra köşede küçük, son sahnede büyük.
      let logo = null;
      if (spec.brand?.logo) {
        const tex = await new THREE.TextureLoader().loadAsync(asset(spec.brand.logo));
        tex.colorSpace = THREE.SRGBColorSpace;
        const ar = tex.image.width / tex.image.height;
        logo = new THREE.Mesh(new THREE.PlaneGeometry(ar, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        logo.renderOrder = 1001;
        overlay.add(logo, null);
      }

      const stage = new Stage({ renderer, width, height, bloom: { strength: 0.07, radius: 0.5, threshold: 1.1 } });
      const poseAt = (i) => blocks[Math.max(0, i)].layout.product;
      // Önce/sonra bloğunda telefon ekranı silme çizgisiyle birlikte değişir.
      const screenOf = (blk, time) => (blk.type === 'compare' ? (time >= blk.tw + WIPE * 0.5 ? blk.after.screen : blk.before.screen) : null) ?? blk.screen ?? 0;
      const update = ({ frame }) => {
        const time = frame / fps;
        let i = blocks.findIndex((b) => time < b.t1);
        if (i < 0) i = blocks.length - 1;
        const b = blocks[i], local = time - b.t0, k = i ? io(local / 0.7) : 1;
        const A = poseAt(i - 1), B = poseAt(i);
        const enter = spring({ frame: frame - 2, fps, stiffness: 90, damping: 13 });

        camera.position.set(0, 0, DIST - 0.35 * clamp(local / (b.t1 - b.t0)) + 0.12 * beatPulse((time * bpm) / 60, 7));
        camera.lookAt(0, 0, 0);
        bgMat.uniforms.uTime.value = time;
        if (product) {
          const sx = lerp(A.sx, B.sx, k), sy = lerp(A.sy, B.sy, k), size = lerp(A.size, B.size, k) * (i ? 1 : enter);
          pivot.position.set(sx * HALF, sy * HALF + 0.05 * Math.sin(time * 1.6), 0);
          pivot.scale.setScalar(Math.max(1e-4, size * 2 * HALF));
          pivot.visible = size > 0.002;
          // Sürekli dönüş + her blok geçişinde bir tur: geçiş, ürünün hareketiyle bağlanır.
          const turn = (i + (i ? k : enter)) * Math.PI * 2;
          pivot.rotation.set(0.1 + 0.04 * Math.sin(time * 0.9), product.sway ? 0.42 * Math.sin(time * 0.9) + turn : time * 0.55 + turn, product.sway ? 0.05 * Math.sin(time * 0.7) : -0.12);
          product.setScreen?.(screenOf(k > 0.5 ? b : blocks[Math.max(0, i - 1)], time));
          bgMat.uniforms.uPos.value.set(0.5 + (sx / aspect) * 0.5, 0.5 + sy * 0.5);
          bgMat.uniforms.uAmt.value = 0.16 * Math.min(1, size * 2.2);
        } else bgMat.uniforms.uAmt.value = 0.08;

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

        for (const it of items) {
          // Öğenin penceresi: kendi t0/t1'i yoksa bloğunki. Son bloğun sonuna kadar süren öğe kapanışta ekranda kalır.
          const t0 = it.t0 ?? it.b.t0, t1 = it.t1 ?? it.b.t1, l = time - t0 - it.delay, left = t1 - time, hold = it.b === blocks.at(-1) && t1 >= it.b.t1;
          const on = time >= t0 && time < t1 + (hold ? 9 : 0);
          it.obj.visible = on && l > -0.02;
          if (!it.obj.visible) continue;
          const out = hold ? 1 : smoothstep(0, it.fade ?? 0.28, left);
          if (it.kind === 'letters') {
            for (const m of it.obj.children) {
              const s = spring({ frame: (l - m.userData.i * 0.028) * fps, fps, stiffness: 190, damping: 13 });
              m.position.y = (1 - s) * -0.16;
              m.scale.setScalar(0.55 + 0.45 * s);
              m.material.opacity = clamp(s * 1.6) * out;
            }
            it.obj.position.y = it.y + (1 - out) * 0.06;
          } else if (it.kind === 'count') {
            // Geri sayım rakamı: büyükten yerine oturur, vuruşla hafifçe atar.
            const s = spring({ frame: l * fps, fps, stiffness: 230, damping: 15 });
            it.obj.scale.setScalar(it.s * (1.55 - 0.55 * s) * (1 + 0.03 * beatPulse((time * bpm) / 60, 5)));
            it.obj.children[0].material.opacity = clamp(s * 2.2) * out;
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
            const s = spring({ frame: l * fps, fps, stiffness: 150, damping: 15 });
            it.obj.material.opacity = clamp(s * 1.4) * out;
            it.obj.position.y = it.y - (1 - s) * 0.07 + (1 - out) * 0.05;
            if (it.kind === 'button') it.obj.scale.setScalar(it.s * (0.7 + 0.3 * s) * (1 + 0.035 * beatPulse((time * bpm) / 60, 5)));
          }
        }
        if (logo) {
          const h = 0.11, m = 0.07, show = spring({ frame: (time - blocks[0].t1) * fps, fps, stiffness: 140, damping: 16 });
          logo.visible = time >= blocks[0].t1 && b.type !== 'logo'; // logo jeneriğinde logo zaten ortada
          logo.scale.setScalar(h * (0.6 + 0.4 * show));
          logo.material.opacity = clamp(show * 1.5);
          logo.position.set(-aspect + m + (h * logo.geometry.parameters.width) / 2, 1 - m - h / 2, 0);
        }
        // Blok başlarında kısa bir pozlama vuruşu.
        let flash = i ? 0.05 * Math.exp(-local * 9) : 0;
        if (b.type === 'countdown' && local >= b.per) flash = Math.max(flash, 0.05 * Math.exp(-(local % b.per) * 9));
        if (b.type === 'compare' && time >= b.tw) flash = Math.max(flash, 0.06 * Math.exp(-(time - b.tw) * 9));
        stage.fx.flash = flash;
      };
      stage.add({ scene, camera, update }, { from: 0, duration: durationInFrames });
      stage.overlay = overlay;

      return {
        render(ctx) {
          stage.fx.aberration = 0.0005;
          stage.fx.vignette = 0.35;
          stage.fx.grain = 0.004;
          stage.fx.fade = Math.min(1, ctx.frame / (fps * 0.25)) * clamp((durationInFrames - 1 - ctx.frame) / (fps * 0.35));
          stage.render(ctx);
        },
      };
    },
  });
}
