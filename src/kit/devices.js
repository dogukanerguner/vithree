// Aygıtlar: phone, tablet, laptop (kapağı açılır), desktop (monitör) ve browser (yüzen tarayıcı penceresi). Kendi uygulamanın ya da sitenin
// ekran görüntüsünü gösterirler; promo() bunları "demo" sahnelerinde kullanır (bkz. docs/promo.md → Devices and screens).
//
//   const d = await createDevice({ kind: 'laptop', screens: [{ image: '/films/assets/acme/page.webp' }] });
//   scene.add(d.root);
//   d.show({ a: 0, b: 1, mix: 0.4, mode: 'push', scrollA: 0, scrollB: 0.3 });   // iki ekran arasında geçiş
//   d.open(1);                                                                  // dizüstünün kapağı: 0 kapalı, 1 açık
//
// Ölçüler metredir; kökün y = 0'ı zemindir. Ekran koordinatı [u, v]: 0…1, sol üst köşe [0, 0] (görünen ekranın kesri).
// Görüntü koordinatı ("zoom", "highlight", "cursor", "at") ise ekran görüntüsünün kendisinin kesridir; uzun bir sayfada
// d.toView(i, [x, y], scroll) onu o kaydırmadaki ekran yerine çevirir.
// Keskinlik: görüntü tuvale çizilmeden, kendi çözünürlüğünde, mip'li ve anizotropik bir doku olur.
import * as THREE from 'three';
import { pixelScale } from '../core/text.js';
import { loadClip, context2d } from 'vithree';

export const DEVICE_KINDS = ['phone', 'tablet', 'laptop', 'desktop', 'browser'];
export const SCREEN_TRANSITIONS = ['push', 'fade', 'swap']; // 'wipe' yalnız önce/sonra sahnesinindir: silme çizgisi ekranın üstünden geçer
/** Her aygıtın ekran görüntüsü ölçüsü (CSS pikseli) ve piksel oranı: `vithree capture` bunlarla çeker, ekranın oranı da budur. */
export const DEVICE_VIEWPORTS = { phone: [390, 823, 3], tablet: [834, 1112, 2], laptop: [1440, 900, 2], desktop: [1440, 900, 2], browser: [1440, 900, 2] };
/** Telefonda "bar": true → üstte saatin ve çentiğin durduğu bu pay (ekranın kesri) sayfanın üst rengiyle dolar; sayfa altında başlar. */
export const STATUS_BAR = 48 / 823;

const SCREEN_VERT = 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
// Ekran parlak bir yüzeydir: ışıktan etkilenmez. uAces: ışık sahnesinde ton eğrisi (ACES) uygulanır; ekranın renkleri eğrinin tersiyle
// verilir ki arayüz görüntüdeki renklerinde çıksın. Klasik reklamda aygıtlı film ton eğrisi olmadan çizilir (bkz. promo.js).
const COMMON = /* glsl */ `
  varying vec2 vUv; uniform float uAces, uGain;
  float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  vec3 unAces(vec3 c) {
    const mat3 iOut = mat3(0.64303825, 0.05926869, 0.00596190, 0.31118675, 0.93143649, 0.06392902, 0.04577546, 0.00929492, 0.93011838);
    const mat3 iIn = mat3(1.76474097, -0.14702785, -0.03633683, -0.67577768, 1.16025151, -0.16243644, -0.08896329, -0.01322366, 1.19877327);
    vec3 y = clamp(iOut * c, 0.0, 0.95), a = 1.0 - 0.983729 * y, b = 0.4329510 * y - 0.0245786, k = 0.238081 * y + 0.000090537;
    return max(iIn * ((b + sqrt(b * b + 4.0 * a * k)) / (2.0 * a)), 0.0) * 0.6;
  }
  vec3 emit(vec3 c) { return uAces > 0.5 ? unAces(c * uGain) : c * uGain; }`;
const SCREEN_FRAG = /* glsl */ `${COMMON}
  uniform sampler2D tA, tB; uniform vec4 uA, uB; uniform vec2 uWipe; uniform float uMix, uBarA, uBarB, uRadius, uPower, uDim, uBoxR, uSheen, uSheenAt; uniform int uMode; uniform vec2 uSize; uniform vec4 uBox; uniform vec3 uBarColA, uBarColB, uOff;
  // uA.xy: dokunun gösterilen parçasının ölçeği, uA.zw: sol üst köşesi (yukarıdan aşağı).
  vec3 page(sampler2D t, vec4 m, float bar, vec3 barCol, vec2 p) {
    vec2 q = vec2(p.x, (p.y - bar) / (1.0 - bar));
    vec3 c = texture2D(t, vec2(q.x * m.x + m.z, 1.0 - (q.y * m.y + m.w)), -0.4).rgb;
    return p.y < bar ? barCol : c;
  }
  void main() {
    vec2 p = vUv; vec3 col;
    if (uMode == 1) { // push: yeni ekran sağdan girer, eski sola yarım hızla çekilir ve kararır
      vec3 a = page(tA, uA, uBarA, uBarColA, vec2(p.x + 0.35 * uMix, p.y)) * (1.0 - 0.45 * uMix), b = page(tB, uB, uBarB, uBarColB, vec2(p.x - 1.0 + uMix, p.y));
      float e = p.x - 1.0 + uMix; col = e >= 0.0 && uMix > 0.0 ? b : a * (1.0 - 0.35 * uMix * exp(e * 26.0));
    } else if (uMode == 2) { // swap: yenisi hafif büyükten yerine oturur
      vec2 z = (p - 0.5) * (1.0 - 0.07 * (1.0 - uMix)) + 0.5;
      col = mix(page(tA, uA, uBarA, uBarColA, p), page(tB, uB, uBarB, uBarColB, z), smoothstep(0.0, 0.55, uMix));
    } else if (uMode == 3) { // wipe: çizginin (üstteki ve alttaki yeri uWipe) solunda yeni ekran
      col = p.x < mix(uWipe.x, uWipe.y, p.y) ? page(tB, uB, uBarB, uBarColB, p) : page(tA, uA, uBarA, uBarColA, p);
    } else col = mix(page(tA, uA, uBarA, uBarColA, p), page(tB, uB, uBarB, uBarColB, p), uMix);
    vec2 m = (p - 0.5) * uSize;
    if (uDim > 0.0) { // vurgu: kutunun dışı kısılır
      vec2 c = (uBox.xy + uBox.zw) * 0.5 - 0.5, h = (uBox.zw - uBox.xy) * 0.5;
      float d = rbox(m - c * uSize, h * uSize, uBoxR), w = max(fwidth(d), 1e-6);
      col *= 1.0 - uDim * smoothstep(-w, w, d);
    }
    col = mix(uOff, col, uPower);
    // Cam: çapraz, çok hafif bir yansıma; aygıt döndükçe kayar.
    float s = (p.x + (1.0 - p.y) * 0.45 - uSheenAt);
    col += uSheen * (smoothstep(-0.02, 0.0, s) * smoothstep(0.34, 0.30, s) + 0.6 * smoothstep(0.38, 0.40, s) * smoothstep(0.50, 0.48, s)) * (0.35 + 0.65 * (1.0 - p.y));
    float d = rbox(m, uSize * 0.5, uRadius), w = max(fwidth(d), 1e-6), alpha = 1.0 - smoothstep(-w, w * 0.5, d);
    gl_FragColor = vec4(emit(clamp(col, 0.0, 1.0)), alpha);
  }`;
// Vurgu kartı: ekranın bir bölgesi yerinden kalkar. Aynı dokudan okur; gölgesi analitik bir bulanık dikdörtgendir.
const CARD_FRAG = /* glsl */ `${COMMON}
  uniform sampler2D tA; uniform vec4 uA, uBox; uniform float uBarA, uRadius, uAlpha, uRing; uniform vec2 uSize; uniform vec3 uBarColA, uRingCol;
  void main() {
    vec2 v = mix(uBox.xy, uBox.zw, vUv), q = vec2(v.x, (v.y - uBarA) / (1.0 - uBarA)), m = (vUv - 0.5) * uSize;
    vec3 col = v.y < uBarA ? uBarColA : texture2D(tA, vec2(q.x * uA.x + uA.z, 1.0 - (q.y * uA.y + uA.w)), -0.4).rgb;
    float d = rbox(m, uSize * 0.5, uRadius), w = max(fwidth(d), 1e-6);
    col = mix(col, uRingCol, smoothstep(-w, w, d + uRing) * step(1e-6, uRing));
    gl_FragColor = vec4(emit(col), uAlpha * (1.0 - smoothstep(-w, w * 0.5, d)));
  }`;
const SHADOW_FRAG = /* glsl */ `varying vec2 vUv; uniform vec2 uSize, uBody; uniform float uRadius, uBlur, uAlpha; uniform vec3 uColor;
  void main() { vec2 q = abs((vUv - 0.5) * uSize) - uBody * 0.5 + uRadius; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius; float k = 1.0 - smoothstep(-uBlur, uBlur, d); gl_FragColor = vec4(uColor, uAlpha * k * k); }`;

/** Yuvarlatılmış köşeli, pahlı levha (w × h × d, köşe yarıçapı r). Merkezi başlangıç noktasıdır. */
function slab(w, h, d, r, mat, bevel = Math.min(d * 0.32, 0.0016)) {
  const x = w / 2 - bevel, y = h / 2 - bevel, q = Math.max(1e-5, r - bevel), s = new THREE.Shape();
  s.moveTo(-x + q, -y); s.lineTo(x - q, -y); s.absarc(x - q, -y + q, q, -Math.PI / 2, 0); s.lineTo(x, y - q); s.absarc(x - q, y - q, q, 0, Math.PI / 2);
  s.lineTo(-x + q, y); s.absarc(-x + q, y - q, q, Math.PI / 2, Math.PI); s.lineTo(-x, -y + q); s.absarc(-x + q, -y + q, q, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -(d - 2 * bevel) / 2);
  return new THREE.Mesh(g, mat);
}
/** Bozuk ya da görsel olmayan dosya: tarayıcı yalnız bir "Event" fırlatır; dosyanın adı ve ne yapılacağı söylenir. */
const nameOf = (src) => (src.startsWith('data:') ? 'the picture' : `"${decodeURIComponent(src.split('?')[0].split('/').pop())}"`);
export const loadImage = (src, label = src) => new THREE.ImageLoader().loadAsync(src).catch(() => { throw new Error(`could not read the image ${nameOf(label)}: the file is damaged or is not a picture (PNG, JPEG, WebP and SVG work)`); });

/**
 * Görsel yükler. Ölçüsü yazılmamış SVG'nin (yalnız viewBox) doğal boyu tarayıcıda belirsizdir: viewBox okunur ve görsel `px` genişliğinde bir tuvale basılır.
 */
export async function loadPicture(src, { stable = true, px = 1024, name = src } = {}) { // name: hata iletisinde görünecek dosya adı (küçük dosyalar data: adresiyle gelir)
  if (!/\.svg(\?|$)|^data:image\/svg/.test(src)) return loadImage(src, name);
  const doc = new DOMParser().parseFromString(await (await fetch(src)).text(), 'image/svg+xml').documentElement, vb = (doc.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number), num = (k) => { const v = doc.getAttribute(k); return v && !v.includes('%') ? parseFloat(v) : 0; };
  const w0 = num('width') || vb[2] || 300, h0 = num('height') || vb[3] || 150, w = Math.round(px), h = Math.max(1, Math.round((px * h0) / w0));
  if (!vb[2]) doc.setAttribute('viewBox', `0 0 ${w0} ${h0}`);
  doc.setAttribute('width', w); doc.setAttribute('height', h);
  const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(doc))}`, name), c = document.createElement('canvas');
  c.width = w; c.height = h; context2d(c, stable).drawImage(img, 0, 0, w, h);
  return c;
}
/* Tuval çizilen boyla sıklaşır (--scale 2, en çok 4096 piksel): ekran ve çerçeve yazıları 4K'da keskin kalır; çizim birimleri aynıdır. */
const canvasTex = (w, h, draw, stable, aniso = 8) => { const c = document.createElement('canvas'), k = Math.max(1, Math.min(pixelScale, 4096 / Math.max(w, h))); c.width = Math.round(w * k); c.height = Math.round(h * k); const g0 = context2d(c, stable); if (k !== 1) g0.scale(c.width / w, c.height / h); draw(g0, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };

/** Telefon ekranı: basit ama gerçekçi bir uygulama arayüzü çizer. screen: { title, value, items: [..], chart } */
export function phoneScreen(s, accent, stable) {
  return canvasTex(720, 1520, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = s.bg ?? '#0f1226'; g.beginPath(); g.roundRect(0, 0, W, H, 86); g.fill();
    g.save(); g.clip();
    const a = s.accent ?? accent;
    const grad = g.createLinearGradient(0, 0, W, 560); grad.addColorStop(0, a); grad.addColorStop(1, s.accent2 ?? '#7b5cff');
    g.fillStyle = grad; g.beginPath(); g.roundRect(40, 150, W - 80, 400, 48); g.fill();
    g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
    g.font = '700 40px Inter, system-ui, sans-serif'; g.globalAlpha = 0.85; g.fillText(s.title ?? 'Overview', 84, 232); g.globalAlpha = 1;
    g.font = '900 112px Inter, system-ui, sans-serif'; g.fillText(s.value ?? '', 84, 370);
    if (s.note) { g.font = '700 36px Inter, system-ui, sans-serif'; g.globalAlpha = 0.85; g.fillText(s.note, 84, 480); g.globalAlpha = 1; }
    g.fillStyle = '#ffffff'; g.font = '900 44px Inter, system-ui, sans-serif'; g.fillText(s.heading ?? 'Recent', 56, 650);
    let y = 730;
    if (s.chart) {
      const n = s.chart.length, bw = (W - 112) / n;
      s.chart.forEach((v, i) => { g.fillStyle = i === n - 1 ? a : 'rgba(255,255,255,0.16)'; g.beginPath(); g.roundRect(56 + i * bw + 10, y + 300 - v * 280, bw - 20, v * 280, 16); g.fill(); });
      y += 360;
    }
    for (const [i, it] of (s.items ?? []).entries()) {
      if (y > H - 190) break;
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.roundRect(40, y, W - 80, 132, 34); g.fill();
      g.fillStyle = [a, '#ffd23f', '#3fcfb4', '#ff7eb6'][i % 4]; g.beginPath(); g.arc(108, y + 66, 34, 0, 7); g.fill();
      g.fillStyle = '#ffffff'; g.font = '700 40px Inter, system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(it[0], 168, y + 66);
      g.textAlign = 'right'; g.globalAlpha = 0.8; g.fillText(it[1] ?? '', W - 76, y + 66); g.globalAlpha = 1; g.textAlign = 'left';
      y += 156;
    }
    g.fillStyle = '#000000'; g.beginPath(); g.roundRect(W / 2 - 110, 34, 220, 58, 29); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.roundRect(W / 2 - 130, H - 42, 260, 12, 6); g.fill();
    g.restore();
  }, stable);
}

/** Masaüstü ekranı için çizilen basit arayüz: ekran görüntüsü yokken { title, value, note, heading, chart, items } gösterir. */
function deskScreen(s, accent, label, stable, aniso) {
  return canvasTex(2880, 1800, (g, W, H) => {
    const a = s.accent ?? accent, F = (w, px) => `${w} ${px}px Inter, system-ui, sans-serif`, box = (x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    g.fillStyle = s.bg ?? '#0f1226'; g.fillRect(0, 0, W, H);
    box(0, 0, 520, H, 0, 'rgba(255,255,255,0.05)'); box(64, 72, 72, 72, 20, a);
    g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.font = F(900, 52); g.fillText(label, 164, 110);
    for (let i = 0; i < 5; i++) { if (!i) box(44, 220, 432, 92, 26, 'rgba(255,255,255,0.1)'); box(84, 252 + i * 112, 28, 28, 9, i ? 'rgba(255,255,255,0.28)' : a); box(140, 256 + i * 112, 230 - (i * 47) % 90, 20, 10, 'rgba(255,255,255,0.3)'); }
    const grad = g.createLinearGradient(600, 100, 2800, 600); grad.addColorStop(0, a); grad.addColorStop(1, s.accent2 ?? '#7b5cff');
    g.fillStyle = grad; g.beginPath(); g.roundRect(600, 90, 2200, 460, 56); g.fill();
    g.fillStyle = '#ffffff'; g.globalAlpha = 0.85; g.font = F(700, 50); g.fillText(s.title ?? 'Overview', 680, 190); g.globalAlpha = 1; g.font = F(900, 170); g.fillText(s.value ?? '', 672, 350);
    if (s.note) { g.globalAlpha = 0.85; g.font = F(700, 46); g.fillText(s.note, 680, 480); g.globalAlpha = 1; }
    g.font = F(900, 60); g.fillText(s.heading ?? 'Recent', 610, 660);
    const n = s.chart?.length ?? 0, split = n && s.items?.length ? 1180 : 2200;
    (s.chart ?? []).forEach((v, i) => { const bw = split / n; box(600 + i * bw + 14, 1680 - v * 900, bw - 28, v * 900, 26, i === n - 1 ? a : 'rgba(255,255,255,0.16)'); });
    (s.items ?? []).slice(0, 6).forEach((it, i) => {
      const x = n ? 1860 : 600, w = 2800 - x, y = 740 + i * 160;
      box(x, y, w, 134, 34, 'rgba(255,255,255,0.07)'); box(x + 36, y + 37, 60, 60, 20, [a, '#ffd23f', '#3fcfb4', '#ff7eb6'][i % 4]);
      g.fillStyle = '#ffffff'; g.font = F(700, 46); g.textAlign = 'left'; g.fillText(it[0], x + 130, y + 68); g.textAlign = 'right'; g.globalAlpha = 0.8; g.fillText(it[1] ?? '', x + w - 44, y + 68); g.globalAlpha = 1; g.textAlign = 'left';
    });
  }, stable, aniso);
}

/** Görüntüyü okur: ortalama rengi (ekranın çevreye vurduğu ışık) ve üst kenarının rengi (telefonun durum çubuğu). */
function sample(img, stable) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 16;
  const g = context2d(c, stable), h = Math.min(img.height, img.width * 2);
  g.drawImage(img, 0, 0, img.width, h, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data, avg = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) avg[k] += d[i + k] / 256;
  g.drawImage(img, 0, 0, img.width, Math.max(1, Math.round(img.width * 0.004)), 0, 0, 16, 16);
  const t = g.getImageData(1, 8, 1, 1).data, rgb = (v) => new THREE.Color().setRGB(v[0] / 255, v[1] / 255, v[2] / 255, THREE.SRGBColorSpace);
  return { avg: rgb(avg), top: rgb(t) };
}

/**
 * Bir aygıt kurar. screens: [{ image | video | title, value, …, scroll, bar, bg }] (image ve video adrestir).
 * Döner: { root, kind, width, height, depth, tilt, screen, touch, corners, clips, view(u, v), toView(i, p, scroll), scrollTo(i, y), show(o), open(k), highlight(o), cursor(o), sheen(at), address(k), average }
 */
export async function createDevice({ kind = 'laptop', screens = [], color, accent = '#ffd23f', label = 'BRAND', url = '', tab = null, icon = null, theme = null, fps = 30, windowRatio = 0.625, stable = true, stage = false, maxTexture = 8192, anisotropy = 16 } = {}) {
  if (!DEVICE_KINDS.includes(kind)) throw new Error(`Unknown device "${kind}" (known: ${DEVICE_KINDS.join(', ')})`);
  const root = new THREE.Group(), face = new THREE.Group(), touch = kind === 'phone' || kind === 'tablet', aces = { value: stage ? 1 : 0 }, gain = { value: stage ? 0.74 : 1 };
  const metal = (c, rough = 0.34, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.92, roughness: rough, clearcoat: 0.25, clearcoatRoughness: 0.4, ...o });
  const shell = metal(color ?? { phone: '#3a3d45', tablet: '#8d9199', laptop: '#a9adb5', desktop: '#a9adb5', browser: '#ffffff' }[kind]), black = new THREE.MeshPhysicalMaterial({ color: '#050507', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.6 });
  const add = (o, x = 0, y = 0, z = 0, to = root) => { o.position.set(x, y, z); to.add(o); return o; };

  // ── Gövde. face: ekranın durduğu grup (ekranın merkezi onun başlangıç noktasıdır, öne +z) ──
  let SW, SH, R, width, height, depth, tilt = 0, open = () => {}, lift = 0; // lift: ekran düzleminin gövdeden öne payı
  const extra = []; // kadraj hesabına giren, yüze bağlı olmayan köşeler
  if (kind === 'phone') {
    [SW, SH, R] = [0.0695, 0.0695 * (823 / 390), 0.0098]; width = SW + 0.0052; height = SH + 0.0052; depth = 0.0078;
    face.position.y = height / 2;
    add(slab(width, height, depth, 0.0122, shell, 0.0018), 0, 0, 0, face); add(slab(width - 0.0016, height - 0.0016, 0.001, 0.0114, black, 0.0003), 0, 0, depth / 2, face); lift = depth / 2 + 0.0007;
    for (const [y, h] of [[0.03, 0.011], [0.012, 0.011]]) add(slab(0.0012, h, 0.0026, 0.0005, shell, 0.0003), -width / 2 - 0.0002, y, 0, face);
    add(slab(0.0012, 0.018, 0.0026, 0.0005, shell, 0.0003), width / 2 + 0.0002, 0.02, 0, face);
    add(slab(0.03, 0.03, 0.002, 0.008, black, 0.0005), 0.016, 0.052, -depth / 2 - 0.0006, face);
  } else if (kind === 'tablet') {
    [SW, SH, R] = [0.159, 0.212, 0.0055]; width = SW + 0.0165; height = SH + 0.0165; depth = 0.0062;
    face.position.y = height / 2;
    add(slab(width, height, depth, 0.0125, shell, 0.0014), 0, 0, 0, face); add(slab(width - 0.0018, height - 0.0018, 0.001, 0.0116, black, 0.0003), 0, 0, depth / 2, face); lift = depth / 2 + 0.0007;
  } else if (kind === 'laptop') {
    [SW, SH, R] = [0.3, 0.1875, 0.0032]; width = 0.316; depth = 0.216; const LH = 0.206, BH = 0.0105, LD = 0.0046, hinge = new THREE.Group();
    // Taban: gövde, klavye yuvası, tuşlar, dokunmatik yüzey; önde kapağı açma çentiği.
    const deck = slab(width, depth, BH, 0.0095, shell, 0.0022); deck.rotation.x = -Math.PI / 2; add(deck, 0, BH / 2 + 0.001, 0);
    const well = slab(0.272, 0.1, 0.0006, 0.004, new THREE.MeshStandardMaterial({ color: '#17181c', roughness: 0.75 }), 0.0002); well.rotation.x = -Math.PI / 2; add(well, 0, BH + 0.001, -0.034);
    const rows = [13, 14, 14, 13, 12, 9], keys = [], KH = 0.0148;
    rows.forEach((n, r) => { const total = 0.264, gap = 0.0026, h = r ? KH : KH * 0.62; let x = -total / 2; const z = -0.0785 + (r ? KH * 0.62 + gap + (r - 1) * (KH + gap) : 0) + h / 2; const unit = (total - gap * (n - 1)) / (r === 5 ? n + 4 : n); for (let i = 0; i < n; i++) { const w = r === 5 && i === 3 ? unit * 5 + 0 : unit; keys.push([x + w / 2, z, w, h]); x += w + gap; } });
    const key = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.0014, 1), new THREE.MeshPhysicalMaterial({ color: '#26282e', roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 }), keys.length), M = new THREE.Object3D();
    keys.forEach(([x, z, w, h], i) => { M.position.set(x, BH + 0.0019, z); M.scale.set(w, 1, h); M.updateMatrix(); key.setMatrixAt(i, M.matrix); });
    root.add(key);
    const pad = slab(0.118, 0.066, 0.0006, 0.004, metal(new THREE.Color(shell.color).multiplyScalar(0.9), 0.5), 0.0002); pad.rotation.x = -Math.PI / 2; add(pad, 0, BH + 0.0009, 0.062);
    // Kapak: arka kenardaki menteşede döner. Ekranın merkezi menteşeden LH/2 yukarıdadır.
    add(hinge, 0, BH + 0.001, -depth / 2 + 0.004); add(face, 0, LH / 2 + 0.002, -LD / 2, hinge);
    add(slab(width, LH, LD, 0.0095, shell, 0.0014), 0, 0, 0, face); add(slab(width - 0.0024, LH - 0.0024, 0.0008, 0.0085, black, 0.0002), 0, 0, LD / 2, face); lift = LD / 2 + 0.0006;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, width * 0.82, 20), new THREE.MeshStandardMaterial({ color: '#1b1c20', roughness: 0.6 })); barrel.rotation.z = Math.PI / 2; add(barrel, 0, BH, -depth / 2 + 0.004);
    tilt = 0.3; open = (k) => { hinge.rotation.x = Math.PI / 2 * (1 - k) - tilt * k; }; open(1);
    height = BH + Math.cos(tilt) * LH;
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) extra.push([x, 0, z]);
  } else if (kind === 'desktop') {
    [SW, SH, R] = [0.56, 0.35, 0.002]; width = SW + 0.018; const H = SH + 0.018, up = 0.095; height = up + H; depth = 0.16;
    face.position.y = up + H / 2;
    add(slab(width, H, 0.014, 0.0105, shell, 0.003), 0, 0, 0, face); add(slab(width - 0.0026, H - 0.0026, 0.001, 0.0094, black, 0.0003), 0, 0, 0.007, face); lift = 0.0079;
    const neck = slab(0.085, 0.2, 0.007, 0.004, shell); neck.rotation.x = 0.16; add(neck, 0, 0.095, -0.028); const foot = slab(0.2, 0.15, 0.006, 0.012, shell); foot.rotation.x = -Math.PI / 2; add(foot, 0, 0.003, -0.02);
    for (const x of [-0.1, 0.1]) for (const z of [-0.09, 0.055]) extra.push([x, 0, z]);
  } else {
    // Pencere: sekme çubuğu + adres çubuğu, altında sayfa. Adres ayrı bir katmandır (harf harf yazılabilir).
    // Dikey reklamda pencere de uzar (windowRatio: boy / en) ama hiçbir ekran görüntüsünün boyunu aşmaz.
    let ratio = windowRatio;
    if (ratio !== 0.625) for (const s of screens) { const m = s.image ? await loadPicture(s.image, { stable }).then((i) => i.height / i.width) : 0.625; ratio = Math.max(0.5, Math.min(ratio, m)); }
    const BAR = 0.0345; [SW, SH, R] = [0.48, 0.48 * ratio, 0.0068]; width = SW; height = SH + BAR; depth = 0.005;
    root.add(face); face.position.y = SH / 2 + 0.006; height += 0.006;
  }
  if (!face.parent) root.add(face);

  // ── Ekranlar: görüntü kendi çözünürlüğünde doku olur; ekranın oranına enine sığar, uzunsa kayar ──
  const viewA = SW / SH, list = screens.length ? screens : [{ title: label, value: '', items: [] }], clips = [], pages = [];
  const imageOf = async (src) => {
    const img = await loadPicture(src, { stable, px: Math.min(2880, maxTexture) }), k = Math.min(1, maxTexture / Math.max(img.width, img.height));
    if (k === 1) return img;
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = context2d(c, stable); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  };
  for (const [i, s] of list.entries()) {
    let tex, ar, info = { avg: new THREE.Color('#8890a0'), top: new THREE.Color(s.bg ?? '#000000') };
    if (s.video) { const clip = await loadClip(s.video, { fps, loop: s.loop ?? true }); clips.push({ clip, screen: i, start: s.start ?? 0 }); tex = clip.texture; ar = clip.aspect; } else if (s.image) {
      const img = await imageOf(s.image); tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = anisotropy; tex.needsUpdate = true; ar = img.width / img.height; info = sample(img, stable);
    } else { tex = touch ? phoneScreen(s, accent, stable) : deskScreen(s, accent, label, stable, anisotropy); tex.anisotropy = anisotropy; ar = tex.image.width / tex.image.height; info = sample(tex.image, stable); }
    const bar = kind === 'phone' && s.bar ? STATUS_BAR : 0, A = viewA / (1 - bar), tall = ar <= A * 1.01;
    // f: görüntünün ekranda görünen yüksekliğinin payı · g: eninin payı (yalnız ekrandan enli görüntüde kırpılır)
    pages.push({ tex, bar, island: s.chrome !== false, f: tall ? Math.min(1, ar / A) : 1, g: tall ? 1 : A / ar, ...info,
      shot: s.image || s.video ? { file: String(s.image ?? s.video).split(/[?#]/)[0].split('/').pop(), size: [tex.image?.width ?? 0, tex.image?.height ?? 0], keep: tall ? 1 : A / ar, want: touch && kind === 'phone' ? [1170, Math.round(1170 / A)] : [2880, Math.round(2880 / A)] } : null }); // vithree lint: ekrandan enli görüntü iki yandan kırpılır
  }
  const scrollMap = (P, scroll, out) => out.set(P.g, P.f, (1 - P.g) / 2, (1 - P.f) * scroll);
  const U = { tA: { value: pages[0].tex }, tB: { value: pages[0].tex }, uA: { value: new THREE.Vector4(1, 1, 0, 0) }, uB: { value: new THREE.Vector4(1, 1, 0, 0) }, uMix: { value: 0 }, uWipe: { value: new THREE.Vector2() }, uMode: { value: 0 }, uBarA: { value: 0 }, uBarB: { value: 0 }, uBarColA: { value: new THREE.Color() }, uBarColB: { value: new THREE.Color() },
    uRadius: { value: R }, uSize: { value: new THREE.Vector2(SW, SH) }, uPower: { value: 1 }, uOff: { value: new THREE.Color('#050507') }, uDim: { value: 0 }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uBoxR: { value: 0.002 }, uSheen: { value: 0.03 }, uSheenAt: { value: 0.4 }, uAces: aces, uGain: gain };
  const glass = add(new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.ShaderMaterial({ uniforms: U, vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG, transparent: true })), 0, 0, lift, face);
  const flatMat = (map, o = {}) => new THREE.ShaderMaterial({ uniforms: { tA: { value: map }, uAces: aces, uGain: gain, uAlpha: { value: 1 }, uClip: { value: 1 } }, vertexShader: SCREEN_VERT, fragmentShader: `${COMMON} uniform sampler2D tA; uniform float uAlpha, uClip; void main() { vec4 c = texture2D(tA, vec2(vUv.x * uClip, 1.0 - vUv.y), -0.3); gl_FragColor = vec4(emit(c.rgb), c.a * uAlpha); }`, transparent: true, depthWrite: false, ...o });

  const lit = (m) => { m.userData.lint = { kind: 'screen' }; return m; }; // kendi ışığını veren yüzey: denetim onu yanmış saymaz
  lit(glass).userData.lint.device = kind;
  let address = () => {};
  if (kind === 'phone') {
    // Çentik ve alt çizgi görüntünün üstünde ayrı bir katmandır.
    const chrome = add(new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), flatMat(canvasTex(1170, 2469, (g, W) => { g.fillStyle = '#000000'; g.beginPath(); g.roundRect(W / 2 - 165, 34, 330, 96, 48); g.fill(); }, stable, anisotropy))), 0, 0, lift + 0.0001, face);
    chrome.renderOrder = 1; chrome.name = 'island'; U.chrome = chrome;
  }
  if (kind === 'browser') {
    const BAR = 0.0345, H = SH + BAR, W = SW, first = pages[0], light = theme ? theme === 'light' : first.top.getHSL({}).l > 0.18, ink = light ? '#3b3f48' : '#d9dce3', soft = light ? '#dfe2e8' : '#1c1e24', panel = light ? '#f6f7f9' : '#2a2d35', pill = light ? '#e8eaef' : '#1c1e24';
    shell.color.set(light ? '#d5d8df' : '#1a1b20'); shell.metalness = 0.1; shell.roughness = 0.5;
    add(slab(W, H, depth, 0.0075, shell, 0.0008), 0, BAR / 2, -depth / 2 - 0.0002, face);
    const img = icon ? await loadPicture(icon, { stable, px: 256 }).catch(() => null) : null, px = 2880 / W, CW = 2880, CH = Math.round(BAR * px), K = CH / 100;
    const name = String(tab ?? label), address0 = String(url).replace(/^https?:\/\//, '').replace(/\/$/, ''), fA = `600 ${27 * K}px Inter, system-ui, sans-serif`, PW = Math.round(CW * 0.46), PX = (CW - PW) / 2;
    const bar = canvasTex(CW, CH + 60, (g) => {
      g.beginPath(); g.roundRect(0, 0, CW, CH + 60, [R * px, R * px, 0, 0]); g.clip();
      g.fillStyle = soft; g.fillRect(0, 0, CW, 46 * K); g.fillStyle = panel; g.fillRect(0, 46 * K, CW, CH);
      [0, 1, 2].forEach((i) => { g.fillStyle = light ? '#b9bec9' : '#4a4e59'; g.beginPath(); g.arc((26 + i * 24) * K, 24 * K, 7 * K, 0, 7); g.fill(); });
      // Sekme
      g.font = `600 ${20 * K}px Inter, system-ui, sans-serif`; const tw = Math.min(g.measureText(name).width, 330 * K), x = 112 * K, w = tw + (img ? 34 * K : 0) + 74 * K;
      g.fillStyle = panel; g.beginPath(); g.roundRect(x, 8 * K, w, 60 * K, 12 * K); g.fill();
      if (img) g.drawImage(img, x + 18 * K, 17 * K, 22 * K, 22 * K);
      g.fillStyle = ink; g.textBaseline = 'middle'; g.save(); g.beginPath(); g.rect(x, 0, w - 44 * K, 60 * K); g.clip(); g.fillText(name, x + 18 * K + (img ? 32 * K : 0), 29 * K); g.restore();
      g.strokeStyle = ink; g.lineWidth = 2.4 * K; g.lineCap = 'round'; g.globalAlpha = 0.55; const cx = x + w - 24 * K, cy = 28 * K, q = 5 * K; g.beginPath(); g.moveTo(cx - q, cy - q); g.lineTo(cx + q, cy + q); g.moveTo(cx + q, cy - q); g.lineTo(cx - q, cy + q); g.stroke();
      // Gezinme okları, adres hapı ve kilit
      const y = 73 * K; g.lineWidth = 3 * K; for (const [x0, s] of [[38, 1], [78, -1]]) { g.beginPath(); g.moveTo((x0 + 5 * s) * K, y - 9 * K); g.lineTo((x0 - 5 * s) * K, y); g.lineTo((x0 + 5 * s) * K, y + 9 * K); g.stroke(); }
      g.beginPath(); g.arc(122 * K, y, 9 * K, 0.6, 5.6); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = pill; g.beginPath(); g.roundRect(PX, y - 20 * K, PW, 40 * K, 20 * K); g.fill();
    }, stable, anisotropy);
    add(lit(new THREE.Mesh(new THREE.PlaneGeometry(W, (CH + 60) / px), flatMat(bar))), 0, SH / 2 + BAR - (CH + 60) / px / 2, 0.0001, face);
    U.uRadius.value = R; glass.renderOrder = 1; U.uOff.value.set(light ? '#ffffff' : '#1c1e24'); // sayfa yüklenene kadar boş sekme
    // Sayfanın üst köşeleri düzdür: ekran levhası yukarı doğru biraz çubuğun altına uzamaz, köşe yarıçapı yalnız altta görünür.
    const corner = new THREE.Mesh(new THREE.PlaneGeometry(W, R * 1.2), new THREE.ShaderMaterial({ uniforms: { ...U, uSize: { value: new THREE.Vector2(W, SH) }, uRadius: { value: 0 } }, vertexShader: `varying vec2 vUv; void main() { vUv = vec2(uv.x, (1.0 - uv.y) * ${((R * 1.2) / SH).toFixed(6)}); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: SCREEN_FRAG }));
    add(lit(corner), 0, SH / 2 - R * 0.6, lift - 0.00005, face);
    // Adres: harf harf açılır; imleç son harfin ardında yanıp söner.
    if (address0) {
      const probe = context2d(document.createElement('canvas'), stable); probe.font = fA;
      let f = 1; const max = PW - 120 * K, full = probe.measureText(address0).width; if (full > max) f = max / full;
      const widths = [...address0].map((_, i) => probe.measureText(address0.slice(0, i + 1)).width * f), tw = widths.at(-1), th = Math.round(40 * K), wT = Math.ceil(tw) + 8, x0 = PX + PW / 2 - tw / 2 + 12 * K;
      const text = add(new THREE.Mesh(new THREE.PlaneGeometry(1, th / px).translate(0.5, 0, 0), flatMat(canvasTex(wT, th, (g) => { g.font = `600 ${27 * K * f}px Inter, system-ui, sans-serif`; g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(address0, 0, th / 2 + K); }, stable, anisotropy))), x0 / px - W / 2, SH / 2 + BAR - (73 * K) / px, 0.0003, face);
      const lock = add(new THREE.Mesh(new THREE.PlaneGeometry(th / px, th / px), flatMat(canvasTex(64, 64, (g) => { g.strokeStyle = g.fillStyle = ink; g.globalAlpha = 0.7; g.lineWidth = 5; g.beginPath(); g.arc(32, 27, 8, Math.PI, 0); g.stroke(); g.beginPath(); g.roundRect(20, 28, 24, 19, 4); g.fill(); }, stable))), (x0 - 24 * K) / px - W / 2, text.position.y, 0.0003, face);
      const caret = add(new THREE.Mesh(new THREE.PlaneGeometry((3 * K) / px, (26 * K) / px), new THREE.MeshBasicMaterial({ color: accent, toneMapped: false })), 0, text.position.y, 0.0004, face);
      for (const m of [text, lock, caret]) m.renderOrder = 3;
      address = (k, blink = false) => { const n = Math.round(clamp01(k) * widths.length), w = n ? (n === widths.length ? wT : widths[n - 1]) : 0; text.visible = n > 0; text.scale.x = Math.max(1e-6, w / px); text.material.uniforms.uClip.value = w / wT; lock.visible = n === widths.length; caret.visible = blink; caret.position.x = text.position.x + (n ? widths[n - 1] : 0) / px + (4 * K) / px; };
      address(1);
    }
  }

  // ── Ekran koordinatları ──
  const M4 = new THREE.Matrix4(), inv = new THREE.Matrix4();
  root.updateMatrixWorld(true); M4.copy(inv.copy(root.matrixWorld).invert()).multiply(face.matrixWorld); // açık duruştaki yüz → kök
  const at3 = (x, y, z = lift) => new THREE.Vector3(x, y, z).applyMatrix4(M4);
  const view = (u, v, z) => at3((u - 0.5) * SW, (0.5 - v) * SH, z);
  const bw = width, top = kind === 'browser' ? SH / 2 + 0.0345 : kind === 'laptop' ? 0.103 : kind === 'desktop' ? (SH + 0.018) / 2 : height / 2, low = kind === 'browser' ? -SH / 2 : -top;
  const corners = [...[-1, 1].flatMap((s) => [low, top].map((y) => at3((s * bw) / 2, y, lift))), ...extra.map((p) => new THREE.Vector3(...p))];
  /** Görüntünün [x, y] noktası, bu kaydırmada ekranın neresinde? */
  const toView = (i, [x, y], scroll = 0) => { const P = pages[i]; return [(x - (1 - P.g) / 2) / P.g, P.bar + (1 - P.bar) * ((y - (1 - P.f) * scroll) / P.f)]; };
  /** Görüntünün y yüksekliği ekranın `want` yerine gelsin diye kaydırma (0…1). */
  const scrollTo = (i, y, want = 0.46) => { const P = pages[i]; return P.f > 0.999 ? 0 : clamp01((y - want * P.f) / (1 - P.f)); };

  // ── Vurgu kartı ve gölgesi, imleç, dokunma halkası ──
  const plane = (frag, uniforms, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms, vertexShader: SCREEN_VERT, fragmentShader: frag, transparent: true, depthWrite: false })); m.renderOrder = order; m.visible = false; face.add(m); return m; };
  const CU = { tA: U.tA, uA: { value: new THREE.Vector4(1, 1, 0, 0) }, uBox: { value: new THREE.Vector4() }, uBarA: U.uBarA, uBarColA: U.uBarColA, uRadius: { value: 0.003 }, uAlpha: { value: 1 }, uRing: { value: 0 }, uRingCol: { value: new THREE.Color(accent) }, uSize: { value: new THREE.Vector2() }, uAces: aces, uGain: gain };
  const SU = { uSize: { value: new THREE.Vector2() }, uBody: { value: new THREE.Vector2() }, uRadius: { value: 0.003 }, uBlur: { value: 0.01 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color('#0a0608') } };
  const under = plane(SHADOW_FRAG, SU, 4), card = lit(plane(CARD_FRAG, CU, 5));
  const pointer = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(touch ? 0 : 0.32, touch ? 0 : -0.4, 0), flatMat(canvasTex(256, 256, (g) => {
    if (touch) { const r = g.createRadialGradient(128, 128, 60, 128, 128, 120); r.addColorStop(0, 'rgba(255,255,255,0.75)'); r.addColorStop(0.72, 'rgba(255,255,255,0.6)'); r.addColorStop(0.8, 'rgba(20,20,30,0.35)'); r.addColorStop(1, 'rgba(20,20,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); return; }
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 16; g.shadowOffsetY = 8; g.lineJoin = 'round'; g.lineWidth = 15; g.strokeStyle = '#ffffff'; g.fillStyle = '#121318';
    const arrow = () => { g.beginPath(); g.moveTo(46, 26); g.lineTo(46, 196); g.lineTo(88, 158); g.lineTo(116, 222); g.lineTo(146, 209); g.lineTo(118, 147); g.lineTo(174, 142); g.closePath(); };
    arrow(); g.stroke(); g.shadowColor = 'transparent'; g.fill();
  }, stable, anisotropy))), 0, 0, 0, face);
  pointer.renderOrder = 8; pointer.visible = false;
  const ripple = add(new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 64), new THREE.MeshBasicMaterial({ color: accent, transparent: true, depthWrite: false, toneMapped: false })), 0, 0, 0, face);
  ripple.renderOrder = 7; ripple.visible = false;

  const api = {
    root, kind, width, height, depth, tilt, touch, screen: { width: SW, height: SH }, corners, clips, pages, view, toView, scrollTo, open, address, shell,
    /** Ekranda ne var: a'dan b'ye `mix` kadar geçilmiş; her birinin kaydırması 0…1. */
    show({ a = 0, b = a, mix = 0, mode = 'push', scrollA = 0, scrollB = 0, power = 1, wipe = null } = {}) {
      const done = mix >= 1, A = pages[done ? b : a], B = pages[b];
      U.tA.value = A.tex; U.tB.value = B.tex; scrollMap(A, done ? scrollB : scrollA, U.uA.value); scrollMap(B, scrollB, U.uB.value); CU.uA.value.copy(U.uA.value);
      glass.userData.lint.shot = (mix > 0.5 ? B : A).shot;
      U.uBarA.value = A.bar; U.uBarB.value = B.bar; U.uBarColA.value.copy(A.top); U.uBarColB.value.copy(B.top);
      U.uMix.value = done ? 0 : mix; U.uMode.value = { fade: 0, push: 1, swap: 2, wipe: 3 }[mode] ?? 1; if (wipe) U.uWipe.value.set(...wipe); U.uPower.value = power;
      if (U.chrome) U.chrome.visible = power > 0.5 && (mix > 0.5 || done ? B : A).island;
      api.average.copy(A.avg).lerp(B.avg, done ? 1 : mix).multiplyScalar(power);
    },
    average: new THREE.Color().copy(pages[0].avg),
    sheen(at, strength = 0.03) { U.uSheenAt.value = at; U.uSheen.value = strength; },
    /** Bölge ([x0, y0, x1, y1], ekran koordinatı) kalkar: k 0…1; geri kalanı kısılır. pad: kartın kenar payı (ekranın kesri). */
    highlight(box, k = 0, { dim = 0.16, grow = 0.07 } = {}) {
      U.uDim.value = box ? dim * clamp01(k) : 0; card.visible = under.visible = !!box && k > 0.002;
      if (!card.visible) return;
      const b = [Math.max(0, box[0]), Math.max(0, box[1]), Math.min(1, box[2]), Math.min(1, box[3])], w = (b[2] - b[0]) * SW, h = (b[3] - b[1]) * SH, s = 1 + grow * k, r = Math.min(0.006 * (SW / 0.3), Math.min(w, h) * 0.12), z = lift + 0.0005 + 0.02 * SW * k;
      U.uBox.value.set(...b); U.uBoxR.value = r; CU.uBox.value.set(...b); CU.uRadius.value = r; CU.uSize.value.set(w, h); CU.uAlpha.value = clamp01(k * 6);
      const x = ((b[0] + b[2]) / 2 - 0.5) * SW, y = (0.5 - (b[1] + b[3]) / 2) * SH, m = SW * 0.09;
      card.position.set(x, y, z); card.scale.set(w * s, h * s, 1);
      SU.uSize.value.set(w * s + m * 2, h * s + m * 2); SU.uBody.value.set(w * s * 0.97, h * s * 0.97); SU.uRadius.value = r; SU.uBlur.value = m * 0.55; SU.uAlpha.value = 0.55 * clamp01(k);
      under.position.set(x, y - m * 0.22, z - 0.0004); under.scale.set(w * s + m * 2, h * s + m * 2, 1);
    },
    /** İmleç (dokunmatik aygıtta parmak izi): ekran koordinatı, boy (m), saydamlık, press 0…1, ring: tıklamadan beri 0…1 (yoksa < 0). */
    cursor(p, { size = 0.02, alpha = 1, press = 0, ring = -1, z = 0.024 * SW } = {}) {
      pointer.visible = !!p && alpha > 0.002; ripple.visible = !!p && ring >= 0 && ring < 1;
      if (!p) return;
      const x = (p[0] - 0.5) * SW, y = (0.5 - p[1]) * SH;
      pointer.position.set(x, y, lift + z + 0.0006); pointer.scale.setScalar(size * (1 - 0.18 * press)); pointer.material.uniforms.uAlpha.value = alpha;
      ripple.position.set(x, y, lift + z + 0.0003); ripple.scale.setScalar(size * (0.4 + 2 * (1 - (1 - Math.max(0, ring)) ** 3))); ripple.material.opacity = 0.9 * (1 - Math.max(0, ring)) * alpha;
    },
  };
  api.show(); api.sheen(0.5);
  return api;
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * Aygıtın kadraja oturtulması. project(pose, p) → [x, y] ekran yeri (yarım ekran yüksekliği birimi); pose = { f, x, y, S, ry, rx }: aygıtın f noktası
 * ekranın (x, y) yerine düşer, S ölçektir. zone: [x0, x1, y0, y1] boş alan. region: ekranda öne çıkarılacak bölgenin köşeleri (yoksa aygıtın tamamı).
 * edge: aygıtın geçemeyeceği kenar, yani yazının durduğu taraf ('left' | 'right' | 'top'); öteki kenarlardan kadrajın dışına taşabilir.
 * roof: aygıtın üst kenarının çıkabileceği en yüksek yer; yakın planda tarayıcının çubuğu kadrajda kalır (yoksa pencere düz bir sayfaya döner).
 */
export function frameDevice({ project, corners, region = null, zone, edge = null, frame, ry = 0, rx = 0, bleed = 0, maxZoom = 3, roof = null }) {
  const [x0, x1, y0, y1] = zone, zw = x1 - x0, zh = y1 - y0, pts = region ?? corners, f = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const box = (pose, list) => { let a = [9, -9, 9, -9]; for (const p of list) { const [x, y] = project(pose, p); a = [Math.min(a[0], x), Math.max(a[1], x), Math.min(a[2], y), Math.max(a[3], y)]; } return a; };
  const pose = { f, x: (x0 + x1) / 2, y: (y0 + y1) / 2, S: 1, ry, rx };
  const settle = (fx, fy) => { for (let i = 0; i < 3; i++) { const b = box(pose, pts); pose.x += fx - (b[0] + b[1]) / 2; pose.y += fy - (b[2] + b[3]) / 2; } };
  // Tamamı: alana sığan en büyük ölçek (bleed: alttan taşabilecek payı).
  const whole = () => { for (let i = 0; i < 6; i++) { const b = box(pose, corners); pose.S *= Math.min(zw / (b[1] - b[0]), (zh * (1 + bleed)) / (b[3] - b[2])); } };
  whole();
  if (!region) { settle((x0 + x1) / 2, (y0 + y1) / 2); const b = box(pose, corners); if (bleed) pose.y += y1 - b[3]; return pose; }
  const fit = pose.S;
  for (let i = 0; i < 6; i++) { const b = box(pose, region); pose.S *= Math.min((0.94 * zw) / (b[1] - b[0]), (0.88 * zh) / (b[3] - b[2])); }
  pose.S = Math.min(pose.S, fit * maxZoom);
  for (let i = 0; i < 12; i++) {
    settle((x0 + x1) / 2, (y0 + y1) / 2);
    const d = box(pose, corners), r = box(pose, region);
    // Aygıt kadrajdan büyükse kadrajı doldurur: boş kenar kalmaz.
    let dx = 0, dy = 0;
    if (edge !== 'left' && edge !== 'right' && d[1] - d[0] > 2 * frame) dx = Math.min(0, -frame - d[0]) + Math.max(0, frame - d[1]);
    let k = 1;
    if (edge === 'left') { dx = Math.max(0, x0 - d[0]); if (r[1] + dx > x1) k = (x1 - x0) / (r[1] - d[0]); }
    if (edge === 'right') { dx = Math.min(0, x1 - d[1]); if (r[0] + dx < x0) k = (x1 - x0) / (d[1] - r[0]); }
    if (edge === 'top') { dy = Math.min(0, y1 - d[3]); if (r[2] + dy < y0) k = Math.min(k, (y1 - y0) / (d[3] - r[2])); }
    if (roof != null && d[3] + dy > roof) { dy = roof - d[3]; if (r[2] + dy < y0) k = Math.min(k, (roof - y0) / (d[3] - r[2])); }
    pose.x += dx; pose.y += dy;
    if (k > 0.999) break;
    pose.S *= k;
  }
  return pose;
}
