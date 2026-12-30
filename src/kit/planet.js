// GEZEGEN — yörüngeden görülen, tohumdan türetilmiş bir dünya: kıtalar ve okyanus, enlem/yükseklik/nem ile seçilen bitki kuşakları,
// buz örtüleri, gölge düşüren hacimsel bulutlar, atmosfer saçılması (Rayleigh + Mie + ozon; gün batımı kuşağı kendiliğinden çıkar),
// gece yüzünde şehir ışıkları ve kutup ışıkları, kraterli ay, halka, yıldızlar, Samanyolu, güneş parlaması.
//   const planet = createPlanet({ renderer, width, height, seed: 7 });      // sahne + her şey; planet.scene
//   planet.update(time, camera, { sun: [1, 0.2, 0.4], exposure: planet.exposure(camera) });   // her karede, kamerayı yerleştirdikten sonra
// Hiçbir dış dosya yoktur. Kurulumda üç şey pişirilir: yüzey küp haritası (yükseklik, nem, sıcaklık, yerleşim), bulut küp haritası
// (alçak bulut, sirüs) ve döşenebilir 3B ayrıntı gürültüsü. Kare başına tek bir tam ekran gölgelendirici bunları ışın izleyerek çizer;
// küp haritasının bittiği yerde ayrıntı oktavları piksel ayak izine göre devreye girer (tam küreden alçak yörüngeye kadar).
// Gürültü küre üzerinde 3B konumdan hesaplanır: dikiş yok, kutup büzülmesi yok. Durum tutulmaz: her şey verilen zamandan ve kameradan türer.
import * as THREE from 'three';
import { outputDensity } from '../core/text.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mulberry32 } from 'vithree';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const seedInt = (s) => { if (typeof s === 'number') return Math.floor(s) | 0; let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h | 0; };
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ─────────────────────────────────────────── Gürültü: JS ve GLSL'de aynı tamsayı karması ───────────────────────────────────────────
// Kafes gradyanları 32 bit tamsayı karmasından gelir (sin() yok): gölgelendiricide de JS'te de aynı kıtalar çıkar.

const HK = 1103515245, _g = new Float64Array(3);
function grad3(ix, iy, iz) {
  let x = ix | 0, y = iy | 0, z = iz | 0;
  for (let i = 0; i < 3; i++) { const a = Math.imul((x >>> 8) ^ y, HK), b = Math.imul((y >>> 8) ^ z, HK), c = Math.imul((z >>> 8) ^ x, HK); x = a; y = b; z = c; }
  _g[0] = (x >>> 0) / 4294967295 * 2 - 1; _g[1] = (y >>> 0) / 4294967295 * 2 - 1; _g[2] = (z >>> 0) / 4294967295 * 2 - 1;
}
function gnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10), uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const v = (dx, dy, dz) => { grad3(ix + dx, iy + dy, iz + dz); return _g[0] * (fx - dx) + _g[1] * (fy - dy) + _g[2] * (fz - dz); };
  const va = v(0, 0, 0), vb = v(1, 0, 0), vc = v(0, 1, 0), vd = v(1, 1, 0), ve = v(0, 0, 1), vf = v(1, 0, 1), vg = v(0, 1, 1), vh = v(1, 1, 1);
  return va + ux * (vb - va) + uy * (vc - va) + uz * (ve - va) + ux * uy * (va - vb - vc + vd) + uy * uz * (va - vc - ve + vg) + uz * ux * (va - vb - ve + vf) + (-va + vb + vc - vd + ve - vf - vg + vh) * ux * uy * uz;
}
function fbm3(x, y, z, oct, gain) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * gnoise(x, y, z); x = x * 2.02 + 13.7; y = y * 2.02 + 7.1; z = z * 2.02 + 3.3; a *= gain; } return s; }
function ridged3(x, y, z, oct) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { const n = 1 - Math.min(1, Math.abs(gnoise(x, y, z)) * 1.8); s += a * n * n; x = x * 2.02 + 13.7; y = y * 2.02 + 7.1; z = z * 2.02 + 3.3; a *= 0.5; } return s; }
// Deniz düzeyi çıkarılmamış ham yükseklik. GLSL eşi: SURFACE_BAKE içindeki rawHeight.
function rawHeight(dx, dy, dz, T) {
  const px = dx * T.freq + T.offset[0], py = dy * T.freq + T.offset[1], pz = dz * T.freq + T.offset[2];
  const qx = px + T.warp * fbm3(px + 11.3, py + 4.7, pz + 8.1, 3, 0.5), qy = py + T.warp * fbm3(px + 31.7, py + 5.1, pz + 17.9, 3, 0.5), qz = pz + T.warp * fbm3(px + 7.7, py + 23.1, pz + 41.3, 3, 0.5);
  const c = fbm3(qx, qy, qz, 7, T.gain);
  const r = ridged3(qx * 1.7 + 5.2, qy * 1.7 + 1.3, qz * 1.7 + 9.4, 5);
  const belt = 1 - sstep(0, 0.4, Math.abs(gnoise(qx * 0.85 + 19.1, qy * 0.85 + 3.7, qz * 0.85 + 27.3)));
  return c + T.mountains * r * belt * sstep(-0.12, 0.18, c);
}

const NOISE = /* glsl */ `
#define rstep(a, b, x) (1.0 - smoothstep(a, b, x))
float sq(float x) { return x * x; }
vec3 ph3(ivec3 p) { uvec3 x = uvec3(p); const uint k = 1103515245U; x = ((x >> 8U) ^ x.yzx) * k; x = ((x >> 8U) ^ x.yzx) * k; x = ((x >> 8U) ^ x.yzx) * k; return vec3(x) * (1.0 / 4294967295.0); }
vec4 gnoised(vec3 x) {
  ivec3 i = ivec3(floor(x)); vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec3 ga = ph3(i) * 2.0 - 1.0, gb = ph3(i + ivec3(1, 0, 0)) * 2.0 - 1.0, gc = ph3(i + ivec3(0, 1, 0)) * 2.0 - 1.0, gd = ph3(i + ivec3(1, 1, 0)) * 2.0 - 1.0;
  vec3 ge = ph3(i + ivec3(0, 0, 1)) * 2.0 - 1.0, gf = ph3(i + ivec3(1, 0, 1)) * 2.0 - 1.0, gg = ph3(i + ivec3(0, 1, 1)) * 2.0 - 1.0, gh = ph3(i + ivec3(1, 1, 1)) * 2.0 - 1.0;
  float va = dot(ga, f), vb = dot(gb, f - vec3(1.0, 0.0, 0.0)), vc = dot(gc, f - vec3(0.0, 1.0, 0.0)), vd = dot(gd, f - vec3(1.0, 1.0, 0.0));
  float ve = dot(ge, f - vec3(0.0, 0.0, 1.0)), vf = dot(gf, f - vec3(1.0, 0.0, 1.0)), vg = dot(gg, f - vec3(0.0, 1.0, 1.0)), vh = dot(gh, f - vec3(1.0, 1.0, 1.0));
  float kk = -va + vb + vc - vd + ve - vf - vg + vh;
  return vec4(va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * (va - vb - vc + vd) + u.y * u.z * (va - vc - ve + vg) + u.z * u.x * (va - vb - ve + vf) + kk * u.x * u.y * u.z,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + (-ga + gb + gc - gd + ge - gf - gg + gh) * u.x * u.y * u.z
    + du * (vec3(vb, vc, ve) - va + u.yzx * vec3(va - vb - vc + vd, va - vc - ve + vg, va - vb - ve + vf) + u.zxy * vec3(va - vb - ve + vf, va - vb - vc + vd, va - vc - ve + vg) + u.yzx * u.zxy * kk));
}
float gnoise(vec3 x) {
  ivec3 i = ivec3(floor(x)); vec3 f = fract(x), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float va = dot(ph3(i) * 2.0 - 1.0, f), vb = dot(ph3(i + ivec3(1, 0, 0)) * 2.0 - 1.0, f - vec3(1.0, 0.0, 0.0)), vc = dot(ph3(i + ivec3(0, 1, 0)) * 2.0 - 1.0, f - vec3(0.0, 1.0, 0.0)), vd = dot(ph3(i + ivec3(1, 1, 0)) * 2.0 - 1.0, f - vec3(1.0, 1.0, 0.0));
  float ve = dot(ph3(i + ivec3(0, 0, 1)) * 2.0 - 1.0, f - vec3(0.0, 0.0, 1.0)), vf = dot(ph3(i + ivec3(1, 0, 1)) * 2.0 - 1.0, f - vec3(1.0, 0.0, 1.0)), vg = dot(ph3(i + ivec3(0, 1, 1)) * 2.0 - 1.0, f - vec3(0.0, 1.0, 1.0)), vh = dot(ph3(i + ivec3(1, 1, 1)) * 2.0 - 1.0, f - vec3(1.0, 1.0, 1.0));
  return va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * (va - vb - vc + vd) + u.y * u.z * (va - vc - ve + vg) + u.z * u.x * (va - vb - ve + vf) + (-va + vb + vc - vd + ve - vf - vg + vh) * u.x * u.y * u.z;
}
float fbm(vec3 p, int oct, float gain) { float a = 0.5, s = 0.0; for (int i = 0; i < oct; i++) { s += a * gnoise(p); p = p * 2.02 + vec3(13.7, 7.1, 3.3); a *= gain; } return s; }
float ridged(vec3 p, int oct) { float a = 0.5, s = 0.0; for (int i = 0; i < oct; i++) { float n = 1.0 - min(1.0, abs(gnoise(p)) * 1.8); s += a * n * n; p = p * 2.02 + vec3(13.7, 7.1, 3.3); a *= 0.5; } return s; }
float worley(vec3 x) {
  ivec3 i = ivec3(floor(x)); vec3 f = fract(x); float d = 9.0;
  for (int c = 0; c < 27; c++) { ivec3 o = ivec3(c % 3, (c / 3) % 3, c / 9) - 1; vec3 r = vec3(o) + ph3(i + o) - f; d = min(d, dot(r, r)); }
  return sqrt(d);
}
vec3 rotAxis(vec3 p, vec3 a, float ang) { float c = cos(ang), s = sin(ang); return p * c + cross(a, p) * s + a * dot(a, p) * (1.0 - c); }
`;

// ─────────────────────────────────────────── Tarif: tohumdan gezegenin bütün sayıları (saf) ───────────────────────────────────────────

/**
 * Hazır dünya türleri. land: kara oranı · temperature / moisture: iklim kayması · clouds: örtü 0…1 · cities, aurora: 0…1 ·
 * atmosphere: { height (ölçek yüksekliği çarpanı), rayleigh / mie / ozone (yerde düşey optik derinlik), mieG, mieColor } ·
 * palette: yüzey renkleri (deep, shallow, desert, savanna, jungle, steppe, grass, forest, taiga, tundra, rock, snow, ice).
 */
export const PLANET_TYPES = {
  terran: {
    land: 0.31, temperature: 0, moisture: 0, mountains: 0.5, clouds: 0.5, cities: 1, aurora: 1, rings: false, moons: 1,
    atmosphere: { height: 1, rayleigh: [0.046, 0.108, 0.265], mie: 0.022, mieG: 0.76, mieColor: [1, 1, 1], ozone: [0.004, 0.012, 0.0007] },
    palette: { deep: '#06163a', shallow: '#15506a', desert: '#a88d68', savanna: '#86773f', jungle: '#1c3a19', steppe: '#787245', grass: '#46582a', forest: '#1a3117', taiga: '#202e1e', tundra: '#6c6756', rock: '#675f57', snow: '#f1f4f8', ice: '#dce8f1' },
  },
  desert: {
    land: 0.94, temperature: 0.27, moisture: -0.42, mountains: 0.65, clouds: 0.1, cities: 0, aurora: 0.3, rings: false, moons: 2,
    atmosphere: { height: 1.3, rayleigh: [0.02, 0.035, 0.06], mie: 0.11, mieG: 0.7, mieColor: [1, 0.72, 0.45], ozone: [0, 0, 0] },
    palette: { deep: '#0f2b33', shallow: '#3b6f6a', desert: '#c58653', savanna: '#ad6a3b', jungle: '#77482b', steppe: '#a56d47', grass: '#8c5839', forest: '#6b442f', taiga: '#583e33', tundra: '#876753', rock: '#573d31', snow: '#efe8e1', ice: '#e8ddd2' },
  },
  ice: {
    land: 0.42, temperature: -0.5, moisture: 0.1, mountains: 0.55, clouds: 0.32, cities: 0, aurora: 1.4, rings: false, moons: 1,
    atmosphere: { height: 1, rayleigh: [0.035, 0.085, 0.2], mie: 0.012, mieG: 0.76, mieColor: [1, 1, 1], ozone: [0.003, 0.009, 0.0005] },
    palette: { deep: '#0a2136', shallow: '#2b6a88', desert: '#8a8f93', savanna: '#7a8388', jungle: '#56666f', steppe: '#7b858a', grass: '#66757c', forest: '#4b5c66', taiga: '#44535c', tundra: '#7d8990', rock: '#5c666e', snow: '#f0f5fa', ice: '#cfe3f2' },
  },
  gas: {
    land: 0, temperature: 0, moisture: 0, mountains: 0, clouds: 0, cities: 0, aurora: 0.8, rings: true, moons: 2,
    atmosphere: { height: 3, rayleigh: [0.03, 0.06, 0.13], mie: 0.012, mieG: 0.7, mieColor: [1, 0.95, 0.85], ozone: [0, 0, 0] },
    palette: { deep: '#000000', shallow: '#000000', desert: '#000000', savanna: '#000000', jungle: '#000000', steppe: '#000000', grass: '#000000', forest: '#000000', taiga: '#000000', tundra: '#000000', rock: '#000000', snow: '#ffffff', ice: '#ffffff' },
  },
};
const PAL_KEYS = ['deep', 'shallow', 'desert', 'savanna', 'jungle', 'steppe', 'grass', 'forest', 'taiga', 'tundra', 'rock', 'snow', 'ice'];

/**
 * Nitelik düzeyleri. cube: yüzey ve bulut küp haritalarının kenarı · noise: 3B ayrıntı gürültüsünün kenarı · atmo: görüş ışını
 * boyunca saçılma örneği · clouds: bulut katmanındaki adım · aurora: kutup ışığı perdesi sayısı (en çok 3) · detail: küp haritasının üstüne binen
 * arazi oktavı · stars: yıldız sayısı · moon: ay küp haritası · milky: Samanyolu oktavı.
 */
export const PLANET_QUALITY = {
  draft: { cube: 256, noise: 32, atmo: 6, clouds: 2, aurora: 1, detail: 3, stars: 3500, moon: 128, milky: 2 },
  standard: { cube: 512, noise: 48, atmo: 10, clouds: 6, aurora: 2, detail: 5, stars: 9000, moon: 256, milky: 4 },
  high: { cube: 1024, noise: 64, atmo: 16, clouds: 14, aurora: 3, detail: 7, stars: 16000, moon: 512, milky: 5 },
};

/** 'auto': GPU'da 'high', yazılımsal GL'de (SwiftShader, llvmpipe: CI) 'draft'. Bir ad ya da hazır bir nesne de verilebilir. */
export function planetQuality(renderer, quality = 'auto') {
  if (quality && typeof quality === 'object') return { name: 'custom', ...PLANET_QUALITY.standard, ...quality };
  if (quality !== 'auto') {
    if (!PLANET_QUALITY[quality]) throw new Error(`Planet: unknown quality "${quality}" (known: auto, ${Object.keys(PLANET_QUALITY).join(', ')})`);
    return { name: quality, ...PLANET_QUALITY[quality] };
  }
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = /swiftshader|llvmpipe|software/i.test(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '') ? 'draft' : 'high';
  return { name, ...PLANET_QUALITY[name] };
}

const fibonacci = (i, n) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const onSphere = (rng) => { const y = rng() * 2 - 1, a = rng() * TAU, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const latLon = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), Math.sin(lat * RAD), c * Math.sin(lon * RAD)]; };
function hueShift([r, g, b], deg) {
  if (!deg) return [r, g, b];
  const c = new THREE.Color(r, g, b), h = {}; c.getHSL(h, THREE.LinearSRGBColorSpace); c.setHSL((h.h + deg / 360 + 1) % 1, h.s, h.l, THREE.LinearSRGBColorSpace);
  return [c.r, c.g, c.b];
}

/**
 * Bir gezegenin tarifi: tohumdan ve türden türeyen bütün sayılar (arazi, deniz düzeyi, iklim, renkler, fırtınalar, halka, aylar).
 * Saf: aynı seçenekler her zaman aynı tarifi verir. `type: 'any'` türü de tohumdan seçer. createPlanet bunu kendisi çağırır;
 * ayrı çağırmak, kurmadan önce gezegene bakmak içindir (ör. `planetHeight` ile kıyı aramak).
 */
export function planetRecipe({ seed = 1, type = 'terran', land = null, temperature = null, moisture = null, mountains = null, hue = null, palette = {}, atmosphere = {}, clouds = null, cities = null, aurora = null, ice = 0, rings = null, moons = null, storms = null, magneticPole = null } = {}) {
  const si = seedInt(seed), rng = mulberry32(si ^ 0x9e3779b9);
  for (let i = 0; i < 4; i++) rng();
  if (type === 'any') type = ['terran', 'terran', 'desert', 'ice', 'gas'][Math.floor(rng() * 5)]; else rng();
  const base = PLANET_TYPES[type];
  if (!base) throw new Error(`Planet: unknown type "${type}" (known: any, ${Object.keys(PLANET_TYPES).join(', ')})`);
  const off = () => [rng() * 48, rng() * 48, rng() * 48];
  const terrain = { freq: 1.15 + 0.3 * rng(), offset: off(), warp: 0.5 + 0.25 * rng(), gain: 0.56 + 0.04 * rng(), mountains: mountains ?? base.mountains, land: clamp(land ?? base.land, 0, 0.995), sea: 0 };
  // Deniz düzeyi: yükseklik dağılımının (1 − kara oranı) yüzdeliği. Küreye eşit yayılmış örneklerden.
  const N = 3000, hs = new Float64Array(N);
  for (let i = 0; i < N; i++) { const d = fibonacci(i, N); hs[i] = rawHeight(d[0], d[1], d[2], terrain); }
  hs.sort();
  terrain.sea = terrain.land <= 0 ? hs[N - 1] + 1 : hs[Math.min(N - 1, Math.floor((1 - terrain.land) * N))];
  const hueDeg = hue ?? 0;
  const pal = {}; for (const k of PAL_KEYS) pal[k] = hueShift(lin(palette[k] ?? base.palette[k]), k === 'snow' || k === 'ice' ? 0 : hueDeg);
  const A = { ...base.atmosphere, ...(atmosphere || {}) };
  // Fırtınalar: orta enlem siklonları (virgül biçimli, geniş) ve birkaç tropik kasırga (küçük, gözlü, iki kollu).
  const stormList = [], cover = clouds === false ? 0 : (typeof clouds === 'number' ? clouds : clouds?.cover ?? base.clouds);
  const nStorm = storms ?? (type === 'gas' ? 7 : 12);
  const stormGain = type === 'gas' ? 1 : clamp((cover - 0.12) / 0.28, 0, 1);   // kuru dünyada fırtına sistemi yoktur
  for (let i = 0; i < nStorm; i++) {
    const tropical = type !== 'gas' && i % 4 === 3, south = rng() < 0.5 ? -1 : 1;
    const lat = type === 'gas' ? (8 + 62 * rng()) * south : (tropical ? 9 + 14 * rng() : 34 + 28 * rng()) * south, lon = rng() * 360;
    const radius = type === 'gas' ? 0.022 + 0.045 * rng() * rng() : tropical ? 0.035 + 0.03 * rng() : 0.11 + 0.11 * rng();
    // Gaz devinde ilk leke büyük fırtınadır: tropik bir enlemde, ötekilerden kat kat geniş.
    if (type === 'gas' && i === 0) { const la = south * (19 + 0.12 * Math.abs(lat)); stormList.push({ at: latLon(la, lon), lat: la, lon, radius: 0.17, twist: south * 2.2, arms: 1, density: 1, eye: 0 }); continue; }
    stormList.push({ at: latLon(lat, lon), lat, lon, radius, twist: south * (tropical ? 2.4 : 1.5 + rng()), arms: tropical ? 2 : 1, density: (type === 'gas' ? 0.4 + 0.5 * rng() : tropical ? 1.1 : 0.55 + 0.4 * rng()) * stormGain, eye: tropical ? 0.1 : 0 });
  }
  const hasRing = rings ?? base.rings, R = typeof hasRing === 'object' && hasRing ? hasRing : {};
  const moonCount = Array.isArray(moons) ? moons.length : moons === false ? 0 : (moons ?? base.moons);
  const moonList = [];
  for (let i = 0; i < Math.min(2, moonCount); i++) {
    const m = Array.isArray(moons) ? moons[i] : {}, r0 = rng(), r1 = rng(), r2 = rng(), r3 = rng();
    moonList.push({ radius: 0.16 + 0.12 * r0, distance: 7 + 5 * i + 3 * r1, inclination: -12 + 24 * r2, phase: 360 * r3, period: 0, seed: (si + 101 * (i + 1)) | 0, color: i ? '#b9a48f' : '#a8a39b', relief: 1, ...m });
  }
  // Gaz devi: enlem kuşakları. Açık "zone" ile koyu "belt" dönüşümlü; jet akımları kuşak sınırlarında yön değiştirir.
  const gasHue = rng(), bands = [];
  // Geniş kuşakların her biri, kendi üreticisiyle, iki ya da üç dar kuşağa bölünür.
  { const br = mulberry32(si ^ 0x3c6ef372); let v = 0, i = 0;
    while (v < 1) { const w = 0.03 + 0.09 * rng(), tn = rng(), jt = 0.4 + 0.6 * rng(), n = w > 0.075 ? 3 : 2; let u = 0;
      for (let k = 0; k < n; k++, i++) { const f = k === n - 1 ? 1 - u : (1 / n) * (0.6 + 0.8 * br()); bands.push({ v: v + (u + f / 2) * w, w: f * w, belt: i % 2, tone: (tn + br()) / 2, jet: (i % 2 ? -1 : 1) * jt }); u += f; } v += w; } }
  return {
    seed: si, type, terrain, palette: pal, hue: hueDeg,
    climate: { temperature: temperature ?? base.temperature, moisture: moisture ?? base.moisture, snow: 0.2 + ice * 0.2, lapse: 0.9 },
    atmosphere: atmosphere === false ? null : A,
    clouds: { cover, offset: off(), storms: stormList, height: (typeof clouds === 'object' && clouds?.height) || 1, speed: (typeof clouds === 'object' && clouds?.speed) ?? 0.004, shear: 0.35, density: (typeof clouds === 'object' && clouds?.density) || 1, cirrus: (typeof clouds === 'object' && clouds?.cirrus) ?? 1 },
    cities: cities ?? base.cities, aurora: aurora ?? base.aurora,
    magneticPole: ((a, b) => (magneticPole ? latLon(magneticPole[0], magneticPole[1]) : latLon(a, b)))(78 + 6 * rng(), 360 * rng()),
    rings: hasRing ? { inner: 1.45 + 0.25 * rng(), outer: 2.25 + 0.5 * rng(), opacity: 1, brightness: 1, color: type === 'gas' ? '#d9c8a6' : '#c9c4bc', seed: si ^ 0x51ed, ...R } : null,
    moons: moonList, gas: { hue: gasHue, bands },
  };
}

/** Tarifteki gezegenin bir yöndeki yüksekliği: deniz düzeyi 0, dağlar yaklaşık 1'e kadar. `dir` gezegenin kendi ekseninde birim yön (kuzey +y). */
export function planetHeight(dir, recipe) {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  return rawHeight(dir[0] / l, dir[1] / l, dir[2] / l, recipe.terrain) - recipe.terrain.sea;
}

// ─────────────────────────────────────────── Atmosfer (JS eşi: güneşin rengi ve pozlama için) ───────────────────────────────────────────

const HR0 = 0.00133, HM0 = 0.00019;                 // ölçek yükseklikleri (gezegen yarıçapı cinsinden): 8,5 km ve 1,2 km
// Üstel atmosferde eğik sütun (ölçek yüksekliği biriminde), Chapman işlevinin yaklaşık biçimi. r: merkezden uzaklık, mu: başucu kosinüsü.
function chapman(r, mu, H) {
  const x = r / H, X = 1 / H, c = Math.sqrt(1.5707963 * x);
  if (mu >= 0) return (c / (c * mu + 1)) * Math.exp(-(x - X));
  const x0 = x * Math.sqrt(Math.max(1 - mu * mu, 0)), c0 = Math.sqrt(1.5707963 * x0);
  return 2 * c0 * Math.exp(Math.min(X - x0, 30)) - (c / (1 - c * mu)) * Math.exp(-(x - X));
}
const ATMO_DEFAULT = PLANET_TYPES.terran.atmosphere;
/**
 * Güneş ışığının atmosferden geçen payı, [r, g, b]. `mu`: bakılan noktada güneşin başucu kosinüsü (0 ufuk, negatif ufkun altı),
 * `altitude`: noktanın yüksekliği (gezegen yarıçapı cinsinden). Ufka yakın güneş kızarır; gezegenin arkasında kalan 0 olur.
 */
export function sunTransmittance(mu, altitude = 0, atmosphere = ATMO_DEFAULT) {
  if (!atmosphere) return mu < 0 && (1 + altitude) * Math.sqrt(Math.max(1 - mu * mu, 0)) < 1 ? [0, 0, 0] : [1, 1, 1];
  const A = { ...ATMO_DEFAULT, ...atmosphere }, r = 1 + Math.max(0, altitude), HR = HR0 * A.height, HM = HM0 * A.height;
  const cr = chapman(r, mu, HR), cm = chapman(r, mu, HM);
  const block = mu < 0 ? Math.max(1 - r * Math.sqrt(Math.max(1 - mu * mu, 0)), 0) * 4000 : 0;
  return [0, 1, 2].map((i) => Math.exp(-((A.rayleigh[i] + A.ozone[i]) * cr + A.mie * 1.1 * cm + block)));
}

// ─────────────────────────────────────────── Yıldızlar, ay yörüngesi (saf) ───────────────────────────────────────────

/**
 * Yıldız kataloğu: her yıldız için yön (birim, gökada düzlemi y = 0), akı ve renk → Float32Array [x, y, z, flux, r, g, b] × count.
 * Yarısı gökada düzlemine yığılır, sönükler çok, parlaklar azdır; renk yıldızın sıcaklığından gelir.
 */
export function starCatalog({ seed = 1, count = 9000 } = {}) {
  const rng = mulberry32(seedInt(seed) ^ 0x7f4a7c15), out = new Float32Array(count * 7);
  for (let i = 0; i < count; i++) {
    let d;
    if (rng() < 0.5) { const a = rng() * TAU + 1.2 * (rng() - 0.5) * (rng() - 0.5), b = (rng() + rng() + rng() - 1.5) * 0.26 * (0.6 + 0.6 * Math.abs(Math.cos(a / 2))), c = Math.cos(b); d = [Math.cos(a) * c, Math.sin(b), Math.sin(a) * c]; } else d = onSphere(rng);
    const flux = Math.min(16, 0.22 * Math.pow(1 - rng() * 0.9995, -0.72));
    const t = Math.pow(rng(), 1.6), warm = rng() < 0.72;                      // çoğu sarı-turuncu, azı mavi-beyaz
    const col = warm ? [1, lerp(0.93, 0.62, t), lerp(0.86, 0.36, t)] : [lerp(0.9, 0.62, t), lerp(0.94, 0.74, t), 1];
    out.set([d[0], d[1], d[2], flux, col[0], col[1], col[2]], i * 7);
  }
  return out;
}

/** Bir ayın gezegene göre konumu (gezegen yarıçapı cinsinden, gezegenin ekvator düzlemine göre eğik dairesel yörünge). Saf. */
export function moonPosition(moon, time = 0) {
  const a = (moon.phase ?? 0) * RAD + (moon.period ? (time / moon.period) * TAU : 0), i = (moon.inclination ?? 0) * RAD, d = moon.distance ?? 8;
  const x = Math.cos(a) * d, z = Math.sin(a) * d;
  return [x * Math.cos(i), x * Math.sin(i), z];
}

// ─────────────────────────────────────────── Kurulumda üretilen dokular ───────────────────────────────────────────

// Döşenebilir 3B ayrıntı gürültüsü (RGBA8). R: Perlin–Worley (kabarık bulut gövdesi) · G: Worley fbm (aşındırma) · B: ince hücreler · A: Perlin fbm.
function detailNoise(S, seed) {
  const rng = mulberry32(seed ^ 0x2545f491), n0 = Math.max(2, S / 16), levels = [n0, n0 * 2, n0 * 4, n0 * 8];
  const pts = levels.map((n) => Float32Array.from({ length: n * n * n * 3 }, () => rng()));
  const grads = Float32Array.from({ length: 16 * 16 * 16 * 3 }, () => rng() * 2 - 1);
  const data = new Uint8Array(S * S * S * 4), w = new Float32Array(4);
  const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (x, y, z, n) => {                                                  // n: döşeme periyodu (hücre)
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz, ux = q(fx), uy = q(fy), uz = q(fz);
    const g = (dx, dy, dz) => { const k = ((((iz + dz) % n) & 15) * 256 + (((iy + dy) % n) & 15) * 16 + (((ix + dx) % n) & 15)) * 3; return grads[k] * (fx - dx) + grads[k + 1] * (fy - dy) + grads[k + 2] * (fz - dz); };
    const a = lerp(lerp(g(0, 0, 0), g(1, 0, 0), ux), lerp(g(0, 1, 0), g(1, 1, 0), ux), uy), b = lerp(lerp(g(0, 0, 1), g(1, 0, 1), ux), lerp(g(0, 1, 1), g(1, 1, 1), ux), uy);
    return lerp(a, b, uz);
  };
  for (let k = 0; k < S; k++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = (i + 0.5) / S, v = (j + 0.5) / S, t = (k + 0.5) / S;
    for (let l = 0; l < 4; l++) {
      const n = levels[l], P = pts[l], x = u * n, y = v * n, z = t * n, ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
      let best = 9;
      for (let dz = -1; dz <= 1; dz++) { const cz = (iz + dz + n) % n; for (let dy = -1; dy <= 1; dy++) { const cy = (iy + dy + n) % n; for (let dx = -1; dx <= 1; dx++) {
        const c = ((cz * n + cy) * n + (ix + dx + n) % n) * 3, ex = ix + dx + P[c] - x, ey = iy + dy + P[c + 1] - y, ez = iz + dz + P[c + 2] - z, d = ex * ex + ey * ey + ez * ez;
        if (d < best) best = d;
      } } }
      w[l] = 1 - Math.min(1, Math.sqrt(best));
    }
    const pf = clamp(0.5 + 0.9 * (perlin(u * 4, v * 4, t * 4, 4) * 0.55 + perlin(u * 8, v * 8, t * 8, 8) * 0.3 + perlin(u * 16, v * 16, t * 16, 16) * 0.15));
    const wl = w[0] * 0.625 + w[1] * 0.25 + w[2] * 0.125, wh = w[1] * 0.625 + w[2] * 0.25 + w[3] * 0.125;
    const o = ((k * S + j) * S + i) * 4;
    data[o] = Math.round(255 * clamp((pf - (1 - wl) * 0.75) / (1 - (1 - wl) * 0.75)));
    data[o + 1] = Math.round(255 * wh); data[o + 2] = Math.round(255 * (w[2] * 0.55 + w[3] * 0.45)); data[o + 3] = Math.round(255 * pf);
  }
  const mean = [0, 0, 0, 0]; for (let i = 0; i < data.length; i++) mean[i & 3] += data[i]; for (let k = 0; k < 4; k++) mean[k] /= 255 * S * S * S;
  const tex = new THREE.Data3DTexture(data, S, S, S); tex.userData.mean = mean;
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}

// 1B şeritler (W × 1, RGBA8). Halka: rgb renk, a optik derinlik (yoğun şeritler, boşluklar). Gaz devi: rgb kuşak rengi, a jet hızı.
function stripTexture(W, fill) {
  const data = new Uint8Array(W * 4);
  for (let i = 0; i < W; i++) { const c = fill((i + 0.5) / W); for (let k = 0; k < 4; k++) data[i * 4 + k] = Math.round(255 * clamp(c[k])); }
  const tex = new THREE.DataTexture(data, W, 1); tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}
const noise1 = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); grad3(i, s, 7); const a = _g[0]; grad3(i + 1, s, 7); return 0.5 + 0.5 * lerp(a, _g[0], u); };
function ringTexture(ring) {
  const col = lin(ring.color), s = ring.seed | 0, rng = mulberry32(s), gaps = [0.52 + 0.2 * rng(), 0.16 + 0.2 * rng(), 0.84 + 0.1 * rng()];
  return stripTexture(1024, (u) => {
    let d = 0.25 + 0.75 * noise1(u * 5, s) * (0.4 + 0.6 * noise1(u * 17, s + 1));
    d *= 0.55 + 0.45 * noise1(u * 70, s + 2); d *= 0.7 + 0.3 * noise1(u * 260, s + 3);
    d *= 1 - 0.95 * Math.exp(-Math.pow((u - gaps[0]) / 0.022, 2)) - 0.7 * Math.exp(-Math.pow((u - gaps[1]) / 0.012, 2)) - 0.8 * Math.exp(-Math.pow((u - gaps[2]) / 0.008, 2));
    d *= sstep(0, 0.03, u) * (1 - sstep(0.97, 1, u)) * (0.45 + 0.55 * sstep(0.1, 0.35, u));
    const tone = 0.75 + 0.35 * noise1(u * 9, s + 4);
    return [col[0] * tone, col[1] * tone * (0.96 + 0.06 * noise1(u * 4, s + 5)), col[2] * tone * (0.9 + 0.12 * noise1(u * 3, s + 6)), Math.max(0, d)];
  });
}
function gasTexture(gas, hueDeg) {
  // Dört ton ailesi: sıcak (Jüpiter), soluk altın (Satürn), mavi (Neptün), camgöbeği (Uranüs).
  const fam = [[['#e9dcc3', '#d8c39c'], ['#9a6a45', '#7c4f36']], [['#efe3c2', '#e2d1a4'], ['#c2a676', '#a98a5e']], [['#5f86d6', '#7fa3e6'], ['#2c4aa6', '#3b5cc0']], [['#a8e0e0', '#c2ecea'], ['#74c2c8', '#8fd0d2']]][Math.floor(gas.hue * 4) % 4];
  const B = gas.bands, at = (v) => { let i = 0; while (i < B.length - 1 && v > B[i].v + B[i].w / 2) i++; return i; };
  const tone = (b) => { const [a, c] = fam[b.belt].map(lin); return hueShift([lerp(a[0], c[0], b.tone), lerp(a[1], c[1], b.tone), lerp(a[2], c[2], b.tone)], hueDeg); };
  return stripTexture(512, (v) => {
    const i = at(v), b = B[i], side = v < b.v ? -1 : 1, nb = B[clamp(i + side, 0, B.length - 1)], e = sstep(0.25, 0.5, Math.abs(v - b.v) / b.w) * 0.5;
    const mid = [0, 1, 2].map((k) => (tone({ belt: 0, tone: 0.5 })[k] + tone({ belt: 1, tone: 0.5 })[k]) / 2), soft = (x) => { const c = tone(x), m = 0.5 * noise1(x.v * 61 + 3, 41); return c.map((y, k) => lerp(y, mid[k], m)); };   // kuşakların kontrastı eşit değildir
    const c0 = soft(b), c1 = soft(nb), pole = 1 - 0.35 * sstep(0.78, 1, Math.abs(v * 2 - 1));
    return [lerp(c0[0], c1[0], e) * pole, lerp(c0[1], c1[1], e) * pole, lerp(c0[2], c1[2], e) * pole, 0.5 + 0.5 * lerp(b.jet, nb.jet, e)];
  });
}

const FACES = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]];
const BAKE_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BAKE_HEAD = /* glsl */ `precision highp float; varying vec2 vUv; uniform vec3 uFx, uFy, uFz; ${NOISE}
vec3 faceDir() { vec2 st = vUv * 2.0 - 1.0; return normalize(uFz + uFx * st.x + uFy * st.y); }`;

// Yüzey: R yükseklik (deniz 0) · G nem · B sıcaklık (ekvator 1, kutup 0) · A nehir vadisi (0…1).
// Gaz devi: R kuşak koordinatı · G fırtına lekesi · B türbülans · A parlaklık.
const SURFACE_BAKE = /* glsl */ `${BAKE_HEAD}
uniform vec4 uTerr;   // freq, warp, gain, mountains
uniform vec4 uClim;   // sea, temperature, moisture, cities
uniform vec3 uOff;
uniform vec4 uStorm[NS]; uniform vec4 uStormP[NS];
float rawHeight(vec3 d) {
  vec3 p = d * uTerr.x + uOff;
  vec3 q = p + uTerr.y * vec3(fbm(p + vec3(11.3, 4.7, 8.1), 3, 0.5), fbm(p + vec3(31.7, 5.1, 17.9), 3, 0.5), fbm(p + vec3(7.7, 23.1, 41.3), 3, 0.5));
  float c = fbm(q, OCT, uTerr.z);
  float r = ridged(q * 1.7 + vec3(5.2, 1.3, 9.4), 5);
  float belt = rstep(0.0, 0.4, abs(gnoise(q * 0.85 + vec3(19.1, 3.7, 27.3))));
  return c + uTerr.w * r * belt * smoothstep(-0.12, 0.18, c);
}
vec3 zflow(vec3 q, vec3 f, float a, int n, vec3 o) { for (int i = 0; i < n; i++) q = normalize(q + a * cross(q, gnoised(q * f + o).yzw * f)); return q; }
void main() {
  vec3 d = faceDir();
#ifdef GAS
  vec3 p = d; float spot = 0.0, collar = 0.0;
  for (int i = 0; i < NS; i++) {
    vec3 c = uStorm[i].xyz; float rr = acos(clamp(dot(p, c), -1.0, 1.0)) / uStorm[i].w;
    if (rr > 3.5) continue;
    vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), c)), e2 = cross(c, e1);
    vec2 o = vec2(dot(p, e1), dot(p, e2) * 1.7) / uStorm[i].w;                  // doğu-batı yönünde uzamış oval
    float ro = length(o);
    // Leke düz bir boya değildir: kenarı girintili, içi merkeze sarılan şeritlerle dolu, çevresinde açık renkli bir yaka vardır.
    float en = fbm(d * 9.0 + c * 7.0, 4, 0.55), re = ro * (1.0 + 0.22 * en), an = atan(o.y, o.x + 1e-7);
    float coil = 0.5 + 0.5 * sin(an - sign(uStormP[i].x) * (9.0 * re + 2.0 * en));
    spot = max(spot, rstep(0.45, 1.0, re) * uStormP[i].z * (0.62 + 0.38 * coil));
    collar = max(collar, exp(-sq((re - 1.12) / 0.16)) * uStormP[i].z);
    p = rotAxis(p, c, uStormP[i].x * 2.6 * exp(-ro * ro * 1.1));
  }
  // Jetlerin kesmesi: kuşaklar boyunca uzamış dönel akış, üç ölçekte. Sınırlar kıvrılır, dalga dalga sarılır (Kelvin–Helmholtz), yer yer
  // tüy gibi uzantılar komşu kuşağa taşar. Etkinlik yer yer artar, yer yer söner.
  float act = 0.5 + 1.0 * smoothstep(-0.2, 0.3, fbm(d * vec3(1.6, 5.0, 1.6) + uOff, 3, 0.5));
  vec3 q = zflow(p, vec3(2.6, 9.0, 2.6), 0.0021 * act, 6, uOff); q = zflow(q, vec3(8.0, 21.0, 8.0), 0.0008 * act, 7, uOff + 11.0); vec3 q3 = zflow(q, vec3(24.0, 50.0, 24.0), 0.0003 * act, 6, uOff + 23.0);
  float t1 = fbm(vec3(q3.x * 2.5, q3.y * 34.0, q3.z * 2.5) + uOff, 6, 0.6), t2 = fbm(q3 * vec3(16.0, 44.0, 16.0) + uOff * 1.3, 5, 0.6);
  float v = mix(q3.y, p.y, 0.15) * 0.5 + 0.5 + 0.007 * t1 + 0.003 * t2;
  gl_FragColor = vec4(v, spot, 0.5 + t2, 0.5 + 0.75 * t1 + 0.25 * t2 + 0.3 * collar * (1.0 - spot));
#else
  float h = rawHeight(d) - uClim.x;
  vec3 p = d * uTerr.x + uOff;
  float lat = asin(clamp(d.y, -1.0, 1.0)), al = abs(lat);
  float clim = 0.2 * cos(al * 7.2);                                              // ıslak ekvator, kuru dönenceler, ıslak orta kuşak, kuru kutup
  float m = clamp(0.5 + 0.95 * fbm(p * 1.6 + vec3(3.1, 47.0, 9.9), 5, 0.55) + clim + uClim.z - 0.25 * max(h, 0.0), 0.0, 1.0);
  float T = pow(max(cos(al), 0.0), 1.35) * 1.06 + 0.16 * fbm(p * 1.3 + vec3(27.0, 1.9, 33.0), 4, 0.5) + uClim.y;
  gl_FragColor = vec4(h, m, T, 0.5 + fbm(p * 8.3 + vec3(29.0, 3.0, 66.0), 5, 0.58));
#endif
}`;

// Yüzey 2: R yerleşim yoğunluğu (kıyılarda ve nehir boylarında yığılır) · G jeoloji çeşitlemesi · B kıta sahanlığının genişliği · A nehir vadisi.
const SURFACE2_BAKE = /* glsl */ `${BAKE_HEAD}
uniform samplerCube tSurf; uniform vec4 uTerr, uClim; uniform vec3 uOff; uniform float uTexel;
void main() {
  vec3 d = faceDir(), p = d * uTerr.x + uOff; vec4 sf = texture(tSurf, d);
  float h = sf.r, m = sf.g, T = sf.b;
  // Nehir vadileri: bükülmüş gürültünün sıfır eğrileri (iki ölçek: ana nehirler ve kolları). Eğriye uzaklık = |n| / |∇n|: çizgi her yerde
  // aynı kalınlıkta kalır. Eğrinin yalnızca yokuş aşağı inen parçaları tutulur (eş yükselti boyunca dolanan halkalar değil).
  vec3 t1 = normalize(cross(abs(d.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), d)), t2 = cross(d, t1); float e = uTexel * 3.0 / uTerr.x;
  vec3 gh = t1 * (texture(tSurf, normalize(d + t1 * e)).r - h) + t2 * (texture(tSurf, normalize(d + t2 * e)).r - h);
  vec3 rw = 0.3 * vec3(fbm(p * 2.3 + vec3(61.0, 4.0, 9.0), 4, 0.55), fbm(p * 2.3 + vec3(5.0, 83.0, 2.0), 4, 0.55), fbm(p * 2.3 + vec3(17.0, 9.0, 55.0), 4, 0.55));
  float wv = max(0.008, uTexel * 1.2), river = 0.0;
  for (int k = 0; k < 2; k++) {
    float f = k == 0 ? 2.4 : 6.1; vec4 g = gnoised(p * f + rw * (k == 0 ? 1.0 : 2.0) + (k == 0 ? vec3(71.3, 2.9, 40.1) : vec3(13.9, 57.2, 8.8)));
    vec3 gt = g.yzw - d * dot(g.yzw, d), along = cross(d, gt);
    float down = abs(dot(along, gh)) / max(length(along) * length(gh), 1e-6);
    river = max(river, rstep(0.0, k == 0 ? wv : wv * 0.6, abs(g.x) / max(length(gt), 0.1) / f) * smoothstep(0.45, 0.85, down) * (k == 0 ? 1.0 : 0.6));
  }
  river *= smoothstep(0.0, 0.012, h) * rstep(0.2, 0.4, h) * smoothstep(0.12, 0.3, T - 0.9 * max(h, 0.0));
  float pop = fbm(p * 5.5 + vec3(8.8, 14.1, 2.6), 5, 0.6), pop2 = fbm(p * 22.0 + vec3(1.7, 6.1, 12.6), 4, 0.6);
  float coast = exp(-max(h, 0.0) / 0.022);
  float hab = smoothstep(0.0, 0.012, h) * rstep(0.1, 0.34, h) * smoothstep(0.15, 0.36, T - 0.9 * max(h, 0.0)) * smoothstep(0.06, 0.3, m + 0.35 * river);
  float city = hab * (0.1 + 0.75 * coast + 0.7 * river) * smoothstep(-0.16, 0.26, pop + 0.35 * pop2 + 0.16 * coast + 0.14 * river) * uClim.w;
  gl_FragColor = vec4(clamp(city, 0.0, 1.0), 0.5 + 0.85 * fbm(p * 2.7 + vec3(91.0, 17.0, 5.0), 5, 0.55), 0.5 + 0.95 * fbm(p * 2.1 + vec3(3.0, 77.0, 41.0), 4, 0.5), river);
}`;

// Bulutlar: R sistemlerin kalınlığı · G sirüs · B küçük bulut tarlalarının olasılığı · A konveksiyon (0 alçak, düz tabaka … 1 yüksek kuleler).
const CLOUD_BAKE = /* glsl */ `${BAKE_HEAD}
uniform samplerCube tSurf; uniform vec3 uOff; uniform vec4 uCov;   // cover, cirrus, land fraction, -
uniform vec4 uStorm[NS]; uniform vec4 uStormP[NS];
vec3 flow(vec3 q, float f, float a, int n, vec3 o) { for (int i = 0; i < n; i++) q = normalize(q + a * cross(q, gnoised(q * f + o).yzw)); return q; }
void main() {
  vec3 d = faceDir(); vec4 sf = texture(tSurf, d);
  float al = abs(asin(clamp(d.y, -1.0, 1.0)));
  vec3 p = d; float sys = 0.0, core = 0.0;
  // Fırtınalar: düzgün bir sarmal değil. Kolların açısı ve yarıçapı gürültüyle oynar, kollar yer yer kopar, dış sınır girintilidir;
  // çevredeki bütün bulut alanı da merkezin çevresinde sarılır (asıl sarmal görüntü buradan gelir).
  for (int i = 0; i < NS; i++) {
    vec3 c = uStorm[i].xyz; float rr = acos(clamp(dot(p, c), -1.0, 1.0)) / uStorm[i].w;
    if (rr > 3.6) continue;
    vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), c)), e2 = cross(c, e1);
    float tw = uStormP[i].x, eyeR = uStormP[i].w;
    float na = fbm(d * 6.0 + c * 5.0, 4, 0.55), nb = fbm(d * 2.6 + c * 9.0, 3, 0.5), nc = fbm(d * 17.0 + c * 3.0, 4, 0.6);
    float r2 = rr * (1.0 + 0.9 * nb);
    float ph = atan(dot(p, e2), dot(p, e1) + 1e-7) * uStormP[i].y - sign(tw) * (3.2 + 2.0 * nb) * log(r2 + 0.08) + 3.5 * na;
    float arm = smoothstep(0.25, 0.95, 0.5 + 0.5 * sin(ph) + 0.9 * nc);
    float gap = smoothstep(-0.25, 0.15, fbm(d * 4.3 + c * 13.0, 3, 0.5) + 0.2);
    float cdo = exp(-r2 * r2 * (eyeR > 0.0 ? 7.0 : 14.0)), eye = eyeR > 0.0 ? smoothstep(eyeR * 0.5, eyeR * 1.7, rr * (1.0 + 0.5 * na)) : 1.0;
    sys += uStormP[i].z * (exp(-r2 * r2 * 1.1) * arm * gap * 0.9 + cdo * (0.7 + 0.7 * na)) * eye;
    core = max(core, uStormP[i].z * cdo * eye);
    p = rotAxis(p, c, tw * 1.25 * exp(-rr * rr * 1.3) * (1.0 + 0.4 * nb));
  }
  // Akış: konum, gürültünün dönel (ıraksamasız) alanıyla küçük adımlarla taşınır. Bulut böylece yalnız kaymaz, incelir, lif lif uzar ve
  // girdapların çevresinde sarılır; üç ölçek art arda.
  vec3 f1 = flow(p, 1.7, 0.06, 5, uOff + 3.1), f2 = flow(f1, 5.3, 0.0125, 5, uOff + 17.3), f3 = flow(f2, 15.0, 0.0034, 4, uOff + 29.9);
  vec3 zon = vec3(1.0, 1.55, 1.0);                                                 // sistemler enlem boyunca uzundur
  float n1 = fbm(f1 * zon * 2.1 + uOff, 5, 0.52), n2 = fbm(normalize(f2 + 0.45 * d) * zon * 6.6 + uOff + 5.0, 5, 0.58), n3 = 0.45 * fbm(f3 * 21.0 + uOff + 9.0, 5, 0.6) + 0.7 * fbm(d * 25.0 + 0.6 * n2 + 9.0, 5, 0.62), n4 = fbm(normalize(0.3 * f3 + d) * 95.0 + 3.0, 4, 0.65);
  // Cepheler: orta enlemlerde binlerce kilometre uzunluğunda kıvrık bulut şeritleri (akıtılmış gürültünün sıfır eğrileri); bir yanı keskin,
  // öbür yanı tül gibi dağılır.
  float fmask = smoothstep(0.3, 0.62, al) * rstep(1.0, 1.3, al) * smoothstep(-0.12, 0.2, fbm(p * 1.3 + uOff + 77.0, 3, 0.5) + 0.04);
  float fv = gnoise(f1 * 2.7 + uOff + vec3(40.0, 7.0, 19.0)) + 0.22 * n2 + 0.16 * n3;
  float front = (fv > 0.0 ? rstep(0.0, 0.26, fv) : rstep(0.0, 0.07, -fv)) * fmask * smoothstep(-0.3, 0.25, n2 + 0.8 * n3);
  // İklim kuşakları: ekvatorda yağış kuşağı, dönencelerde açık gökyüzü, orta enlemlerde fırtına yolları.
  float band = 0.2 * exp(-sq(al / 0.14)) - 0.2 * exp(-sq((al - 0.44) / 0.17)) + 0.14 * exp(-sq((al - 0.95) / 0.27)) + 0.02 * smoothstep(1.15, 1.5, al);
  float land = smoothstep(-0.01, 0.02, sf.r), dry = land * rstep(0.18, 0.4, sf.g);
  float cov = band + 1.15 * n1 + 0.8 * n2 + 0.55 * n3 + 0.3 * n4 + 0.62 * sys + 0.4 * front - 0.34 * dry + 0.15 * land * smoothstep(0.2, 0.6, sf.r);
  float th = 0.36 - 1.0 * uCov.x;
  // Kalınlık: kenarda tül gibi ince, içeride kalın. Örtünün çoğu yarı saydamdır; yalnız çekirdekler (fırtına, cephe, kuleler) tam opaktır.
  float x = max(cov - th, 0.0) / 0.85;
  float thick = clamp(x * (0.55 + 0.45 * smoothstep(0.0, 0.7, x)) * (1.0 + 0.9 * n3 + 0.7 * n4), 0.0, 1.0);
  // Hücreli alçak bulut: soğuk denizlerin üstünde kapalı hücreler (ortası dolu, araları açık), yüksek enlemde açık hücreler (halkalar).
  float wl = worley(f2 * 62.0 + uOff + 0.35 * n4), cm = smoothstep(0.02, 0.3, fbm(f1 * 2.6 + uOff + 63.0, 4, 0.55) + 0.7 * (uCov.x - 0.42)) * (1.0 - land) * smoothstep(0.1, 0.2, uCov.x);
  float closed = rstep(0.3, 0.72, wl) * exp(-sq((al - 0.45) / 0.26)), open = smoothstep(0.42, 0.78, wl) * exp(-sq((al - 0.98) / 0.2));
  thick = max(thick, cm * (0.5 * closed + 0.42 * open) * (0.8 + 1.2 * n3));
  float conv = smoothstep(-0.28, 0.3, 0.9 * n2 + 0.5 * fbm(f1 * 4.1 + uOff + 31.0, 4, 0.55) + 0.7 * core + 0.3 * exp(-sq(al / 0.16)) + 0.2 * front - 0.3 * smoothstep(1.0, 1.4, al) + 0.08) * (1.0 - 0.7 * cm * (closed + open));
  // Sirüs: yüksek rüzgârda upuzun taranmış lifler (enlem boyunca akıtılmış, incelmiş gürültü).
  vec3 qc = normalize(mix(p, f1, 0.6)) * vec3(1.5, 6.5, 1.5) + uOff * 1.7;
  float ci = fbm(qc * 2.0 + 0.5 * n2, 6, 0.6) + 0.5 * fbm(p * 1.4 + uOff + 40.0, 3, 0.5) + 0.22 * sys + 0.25 * front;
  // Açık hava kümülüsleri: geniş alanlara serpilmiş küçük bulutların olasılığı (kuru karada ve kalın sistemlerin altında yok).
  float field = smoothstep(-0.12, 0.3, fbm(f1 * 3.1 + uOff + 51.0, 5, 0.55) + 0.35 * n2 + 0.5 * (uCov.x - 0.5)) * (1.0 - 0.85 * dry) * (0.45 + 0.55 * rstep(0.9, 1.35, al)) * (1.0 - cm);
  gl_FragColor = vec4(thick, smoothstep(0.12, 0.6, ci + 0.25 * (uCov.x - 0.5)) * uCov.y, field, clamp(conv, 0.0, 1.0));
}`;

// Ay: R yükseklik (kraterler) · G yansıtırlık (koyu denizler) · B ince pürüz.
const MOON_BAKE = /* glsl */ `${BAKE_HEAD}
uniform vec3 uOff;
float craters(vec3 x, float keep) {
  ivec3 i = ivec3(floor(x)); vec3 f = fract(x); float h = 0.0;
  for (int c = 0; c < 27; c++) {
    ivec3 o = ivec3(c % 3, (c / 3) % 3, c / 9) - 1; vec3 hs = ph3(i + o), h2 = ph3(i + o + ivec3(91, 17, 53));
    if (h2.y > keep) continue;
    float rho = 0.16 + 0.3 * h2.x * h2.x, u = length(vec3(o) + hs - f) / rho;
    h += rho * (u < 1.0 ? -0.62 * (1.0 - u * u) * (0.6 + 0.4 * h2.z) : 0.0) + rho * 0.2 * exp(-sq((u - 1.0) / 0.16)) + rho * 0.06 * rstep(1.0, 2.4, u) * step(1.0, u);
  }
  return h;
}
void main() {
  vec3 d = faceDir(), p = d + uOff;
  float mare = smoothstep(0.02, 0.22, fbm(d * 1.25 + uOff, 4, 0.5) + 0.25 * fbm(d * 4.0 + uOff, 3, 0.5));
  float h = 0.0, f = 2.6, a = 1.0;
  for (int k = 0; k < 5; k++) { h += a * craters(p * f, k < 2 ? 0.5 : 0.8) / f * mix(1.0, 0.35, mare * float(k > 1)); f *= 2.3; }
  float rough = fbm(d * 9.0 + uOff, 5, 0.6);
  h += 0.02 * rough + 0.03 * fbm(d * 2.3 + uOff, 4, 0.5) - 0.012 * mare;
  float alb = mix(1.0, 0.5, mare) * (0.82 + 0.5 * fbm(d * 6.0 + uOff + 5.0, 5, 0.6)) * (1.0 + 2.2 * max(h + 0.012 * mare, 0.0)) + 0.06 * rough;
  gl_FragColor = vec4(h, alb, 0.5 + rough, 1.0);
}`;

// ─────────────────────────────────────────── Kare gölgelendiricisi ───────────────────────────────────────────

const FRAME_VERT = /* glsl */ `
uniform mat4 uInvProj, uCamWorld; varying vec3 vRay;
void main() { vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0); vRay = mat3(uCamWorld) * (v.xyz / v.w); gl_Position = vec4(position.xy, 1.0, 1.0); }`;

const FRAME_FRAG = /* glsl */ `
precision highp float; precision highp sampler3D;
varying vec3 vRay;
uniform vec3 uCam, uSun, uSunCol, uAxis;
uniform mat3 uRot, uMag, uGal;
uniform vec4 uView;                 // piksel açısı, en/boy, pozlama, zaman
uniform vec2 uRes;
uniform samplerCube tSurf, tSurf2, tCloud; uniform sampler3D tNoise; uniform sampler2D tRing, tBands;
uniform samplerCube tMoon0, tMoon1;
uniform vec3 uPal[13];
uniform vec3 uTauR, uTauO, uTauMs, uNight, uCityCol, uSkyAmb;
uniform vec4 uMoonL;                // ay ışığının yönü, gücü (0: kapalı)
uniform vec4 uAtmo;                 // HR, HM, üst yarıçap, Mie g
uniform float uTauMe;
uniform vec4 uTerr;                 // ayrıntı frekansı, genliği, kazancı, kabartma
uniform vec4 uClim;                 // kar çizgisi, irtifa soğuması, raf derinliği, doku hücresi
uniform vec3 uOff;
uniform vec4 uCloud;                // alt yarıçap, üst yarıçap, yoğunluk, aşındırma
uniform vec4 uCloudB;               // açı, kayma, sirüs yarıçapı, sirüs
uniform vec4 uCity; uniform float uOutK;                 // güç, frekans, -, -
uniform vec4 uAur, uAurB;           // alt, üst, oval kosinüsü, genişlik · güç, zaman, -, -
uniform vec4 uMoon[2]; uniform mat3 uMoonRot[2]; uniform vec4 uMoonCol[2];
uniform vec4 uRing;                 // iç, dış, optik derinlik, parlaklık
uniform vec4 uSky;                  // Samanyolu, güneş diski, parlama, hava ışıması
uniform vec3 uSunScr, uSunVis;
uniform vec4 uGas;                  // jet açısı, fırtına rengi karışımı, -, -
uniform vec3 uSpot;
uniform vec4 uNoiseMean;
uniform float uSil, uLightning;
${NOISE}
const float PI = 3.14159265;
float pixA, cloudAlb, cloudThick; vec3 gX, gY; vec2 cloudCS; vec3 sunCloud;

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float chapman(float r, float mu, float H) {
  float x = r / H, X = 1.0 / H, c = sqrt(1.5707963 * x);
  if (mu >= 0.0) return c / (c * mu + 1.0) * exp(-(x - X));
  float x0 = x * sqrt(max(1.0 - mu * mu, 0.0)), c0 = sqrt(1.5707963 * x0);
  return 2.0 * c0 * exp(min(X - x0, 30.0)) - c / (1.0 - c * mu) * exp(-(x - X));
}
// Güneşe doğru optik derinlik. Gezegenin gövdesi ışını keserse büyük bir değer eklenir: gece yüzü ve alacakaranlık buradan çıkar.
vec3 sunTau(float r, float mu) {
#ifdef ATMO
  vec3 tau = (uTauR + uTauO) * chapman(r, mu, uAtmo.x) + uTauMe * chapman(r, mu, uAtmo.y);
#else
  vec3 tau = vec3(0.0);
#endif
  if (mu < 0.0) tau += vec3(max(1.0 - r * sqrt(max(1.0 - mu * mu, 0.0)), 0.0) * 4000.0);
  return tau;
}
#ifdef ATMO
void atmosphere(vec3 ro, vec3 rd, float t0, float t1, bool ground, float jit, out vec3 ins, out vec3 trans) {
  float L = t1 - t0, odR = 0.0, odM = 0.0; vec3 sumR = vec3(0.0), sumM = vec3(0.0);
  for (int i = 0; i < ATMO_STEPS; i++) {
    float u = (float(i) + jit) / float(ATMO_STEPS), f, w;
    if (ground) { f = u * (2.0 - u); w = 2.0 - 2.0 * u; } else { float s = 2.0 * u - 1.0; f = 0.5 + 0.5 * (0.4 * s + 0.6 * s * s * s); w = 0.4 + 1.8 * s * s; }
    float dt = L * w / float(ATMO_STEPS);
    vec3 p = ro + rd * (t0 + L * f); float r = length(p), h = max(r - 1.0, 0.0);
    float dR = exp(-h / uAtmo.x) / uAtmo.x, dM = exp(-h / uAtmo.y) / uAtmo.y;
    odR += dR * dt * 0.5; odM += dM * dt * 0.5;
    vec3 T = exp(-(sunTau(r, dot(p, uSun) / r) + (uTauR + uTauO) * odR + uTauMe * odM));
    // Çoklu saçılmanın kaba payı: alacakaranlıkta gökyüzü tek saçılmanın verdiğinden daha geç kararır.
    T += 0.035 * exp(-(uTauR + uTauO) * (odR + 2.0)) * smoothstep(-0.22, 0.1, dot(p, uSun) / r);
    sumR += T * dR * dt; sumM += T * dM * dt;
    odR += dR * dt * 0.5; odM += dM * dt * 0.5;
  }
  float c = dot(rd, uSun), g = uAtmo.w, g2 = g * g;
  float pR = 3.0 / (16.0 * PI) * (1.0 + c * c), pM = 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
  ins = PI * uSunCol * (sumR * uTauR * pR + sumM * uTauMs * pM);
  trans = exp(-((uTauR + uTauO) * odR + uTauMe * odM));
}
#endif

const vec3 MOONC = vec3(0.62, 0.78, 1.0);
vec3 toCloud(vec3 v) { return vec3(cloudCS.x * v.x + cloudCS.y * v.z, v.y, cloudCS.x * v.z - cloudCS.y * v.x); }
#ifdef CLOUDS
// Bulut yoğunluğu. pl: bulut çerçevesinde konum. İki tür bulut: küp haritasındaki büyük sistemler (kalınlaştıkça yükselir) ve
// 3B gürültüden gelen küçük kümülüs tarlaları. Kenarlar gürültüyle aşınır. level 2: tam, 1: orta, 0: yalnızca kaba.
// Döşenen gürültünün tekrarı: her ölçek başka yöne döndürülür ve bir üst ölçekle bükülür; kapalı örtüde kumaş gibi bir ızgara görünmez.
const mat3 DR = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
float cloudDensity(vec3 pl, float lodA, float lodB, int level) {
  float r = length(pl), a = (r - uCloud.x) / (uCloud.y - uCloud.x);
  if (a < 0.0 || a > 1.0) return 0.0;
  vec4 cm = textureGrad(tCloud, pl, gX, gY);
  // Gürültüler ortalamalarından ölçülür (uNoiseMean): uzaktan bakınca doku ortalamaya iner ve örtü oranı yakındakiyle aynı kalır.
  vec4 n1 = textureLod(tNoise, pl * 23.0, lodA), n2 = n1; float e = n1.r, e2 = e - uNoiseMean.r;
  if (level > 0) { n2 = textureLod(tNoise, DR * pl * 151.0 + 0.37 + 0.22 * n1.gba, lodB); e2 = e2 * 0.5 + 0.38 * (n2.r - uNoiseMean.r) + 0.12 * (n2.g - uNoiseMean.g); }
  if (level > 1) e2 = e2 * 0.74 + 0.26 * (textureLod(tNoise, pl * DR * 613.0 + 0.11 + 0.22 * n2.gba, lodB + 2.02).r - uNoiseMean.r);
  // Dikey yapı. Bulutun tepesi keskin bir yüzeydir (sis gibi yukarı doğru sönmez); yüksekliği gürültüyle kabarır.
  // Düz tabaka (stratus): alçak, tepesi neredeyse düz. Konveksiyon: tepeler üç ölçekte kabarır, en güçlü hücreler katmanın üstüne
  // kadar kule olarak yükselir; alçak güneşte bu kuleler örtünün üstüne uzun gölge düşürür.
  float mid = level > 0 ? textureLod(tNoise, pl * DR * 57.0 + 0.71 + 0.3 * n1.gba, lodA + 1.3).r : 0.5;
  float conv = smoothstep(0.25, 0.75, cm.a), tower = smoothstep(0.5, 0.82, mid * 0.62 + e * 0.48 + 0.1 * n2.r);
  float shape = clamp((cm.r - clamp(0.09 - e2 * 1.5 * uCloud.w * (0.3 + 0.7 * conv), 0.0, 0.75)) * mix(1.5, 2.4, conv), 0.0, 1.0);
  float top = 0.1 + mix((0.2 + 0.07 * mid) * (0.72 + 0.5 * n2.b), 0.26 + 0.24 * e + 0.16 * mid + 0.5 * tower, conv) * (0.86 + mix(0.7, 1.5, conv) * e2) * sqrt(shape) * 0.9;
  float sysD = (0.015 + 0.985 * pow(shape, mix(2.6, 1.6, conv))) * smoothstep(0.0, 0.1, shape) * smoothstep(0.0, 0.05, a) * rstep(top * 0.84, top, a);
  // Kalın ve yüksek bulut parlak, ince bulut gridir (içinden geçen ışık geri dönmez): kapalı gökyüzü düz beyaz bir leke olmaz.
  if (level > 1) { cloudAlb = 0.66 + 0.34 * smoothstep(0.08, 0.8, shape * (0.35 + 1.1 * top)); cloudThick = cm.r * (0.5 + 0.5 * cm.a); }
  // Kümülüs tarlası: alçak, küçük taneler; onlarca kilometrelik hücreler hâlinde öbeklenir, sistemlerin boş bıraktığı yeri doldurur.
  float ft = 0.3 + 0.25 * e, need = 1.04 - 0.62 * cm.b * (0.35 + 0.65 * smoothstep(0.2, 0.6, n1.g));
  float cell = smoothstep(need - 0.2, need + 0.02, n2.r * 0.7 + n2.b * 0.3 + 0.22 * e);
  float fieldD = cell * smoothstep(0.0, 0.06, a) * rstep(ft * 0.4, ft, a) * (1.0 - cm.r) * 0.4;
  return max(sysD, fieldD);
}
vec4 cloudMarch(vec3 ro, vec3 rd, float t0, float t1, float jit, vec3 sunC, vec3 amb, float fp) {
  float L = t1 - t0, dt = L / float(CLOUD_STEPS), slab = uCloud.y - uCloud.x, T = 1.0; vec3 C = vec3(0.0);
  // Uzaktan, kenara doğru piksel ayak izi bakış yönünde uzar: gürültü o ölçüde süzülür (kenarda pıtrak pıtrak titremesin).
  float fn = fp / mix(clamp(-dot(normalize(ro + rd * t0), rd), 0.12, 1.0), 1.0, clamp(slab / (fp * 5.0) - 0.2, 0.0, 1.0));
  float lodA = log2(max(fn * 23.0 * NOISE_SIZE, 1.0)), lodB = log2(max(fn * 151.0 * NOISE_SIZE, 1.0));
  vec3 po = toCloud(uRot * ro), pd = toCloud(uRot * rd);
  float cs = dot(rd, uSun), phase = 0.8 + 0.55 * pow(max(cs, 0.0), 6.0) + 0.14 * cs * cs;
  // Katman pikselden inceyse (uzak görüş) örnekler sabit yüksekliklerde durur: titreşim deseni görünmez. Yakında titreşim dilimleri gizler.
  float near = clamp(slab / (fp * 5.0) - 0.2, 0.0, 1.0), t = t0 + (0.5 + (jit - 0.5) * near) * dt, step = dt;
  bool fine = near <= 0.0;
  for (int i = 0; i < CLOUD_STEPS * 2 + 6; i++) {
    if (t >= t1) break;
    vec3 p = po + pd * t;
    float d = cloudDensity(p, lodA, lodB, 2);
    // Yakından bakarken bulutun yüzeyi kaba adımla bulunur, sonra bir adım geri dönülüp ince adımla girilir: tepe çizgisi basamaklanmaz.
    if (!fine && d > 0.004) { fine = true; t -= step * (1.0 - 0.25 * jit); step = dt * 0.25; continue; }
    t += step;
    if (d < 0.004) continue;
    float a = (length(p) - uCloud.x) / slab, alb = cloudAlb, thick = cloudThick;
    // Güneşe doğru iki örnek: yakın olan kabartmayı, uzak olan komşu bulutun gölgesini verir.
    // Üçüncü, uzak örnek yalnızca alçak güneşte katmanın içinde kalır: uzaktaki kulenin uzun gölgesi.
    float l1 = cloudDensity(p + sunCloud * slab * 0.09, lodA, lodB, 1), l2 = cloudDensity(p + sunCloud * slab * 0.4, lodA, lodB, 1);
    float l3 = cloudDensity(p + sunCloud * slab * 1.6, lodA + 1.0, lodB + 1.0, 1), l4 = cloudDensity(p + sunCloud * slab * 6.0, lodA + 2.0, lodB + 2.0, 0);
    float tl = (l1 * 0.5 + l2 * 0.9 + l3 * 1.5 + l4 * 2.6 + d * 0.2) * 3.5;
    float lit = 0.86 * exp(-tl) + 0.14 * exp(-tl * 0.2);
    // Uzaktan (katman pikselden inceyken) kabartma pişmiş haritadan gelir: güneş yönünde kalınlaşan bulut bu noktayı gölgeler.
    if (near < 1.0) { vec3 pn = normalize(p); vec4 cs = textureGrad(tCloud, p + (sunCloud - pn * dot(sunCloud, pn)) * max(0.004, fp * 3.0), gX, gY); lit *= mix(clamp(1.0 - (cs.r * (0.5 + 0.5 * cs.a) - thick) * 2.6, 0.45, 1.25), 1.0, near); }
    vec3 Lc = (sunC * lit * phase + amb * (0.4 + 0.6 * a) + uNight * (2.2 * lit * a)) * alb;        // son terim: ay ışığında bulut tepeleri
    // Ay ışığı: gece yüzündeki bulutların kabartması ay yönündeki kalınlık farkından okunur.
    if (uMoonL.w > 0.0) {
      vec3 pn = normalize(p), ml = toCloud(uRot * uMoonL.xyz); float nm = dot(pn, ml), dark = rstep(-0.2, 0.02, dot(pn, sunCloud));
      if (dark > 0.0 && nm > 0.0) { vec4 cs = textureGrad(tCloud, p + (ml - pn * nm) * max(0.005, fp * 4.0), gX, gY); Lc += MOONC * (uMoonL.w * dark * pow(nm, 0.7) * alb * thick * clamp(1.0 - (cs.r * (0.5 + 0.5 * cs.a) - thick) * 3.4, 0.25, 1.7)); }
    }
    float al = 1.0 - exp(-d * uCloud.z * step / slab);
    C += T * al * Lc; T *= 1.0 - al;
    if (T < 0.02) break;
  }
  return vec4(C, 1.0 - T);
}
// Yerdeki bir noktadan güneşe bakınca araya giren bulut: iki yükseklikte okunur, gölge güneş alçaldıkça uzar.
float cloudShadow(vec3 nl, float fp) {
  float mu = dot(nl, sunCloud), s = 0.0, lodA = log2(max((fp + 0.0003) * 23.0 * NOISE_SIZE, 1.0)), lodB = log2(max((fp + 0.0003) * 151.0 * NOISE_SIZE, 1.0));
  for (int i = 0; i < 2; i++) {
    float rc = mix(uCloud.x, uCloud.y, i == 0 ? 0.12 : 0.4), t = -mu + sqrt(max(mu * mu + rc * rc - 1.0, 0.0));
    s += cloudDensity(nl + sunCloud * t, lodA, lodB, 1) * (i == 0 ? 1.0 : 1.3);
  }
  return exp(-s * 2.9);
}
#endif

#ifdef RINGS
float ringShadow(vec3 p) {
  float sa = dot(uSun, uAxis); if (abs(sa) < 1e-3) return 1.0;
  float t = -dot(p, uAxis) / sa; if (t <= 0.0) return 1.0;
  float u = (length(p + uSun * t) - uRing.x) / (uRing.y - uRing.x); if (u < 0.0 || u > 1.0) return 1.0;
  return exp(-textureLod(tRing, vec2(u, 0.5), log2(max(t * 0.0093 / (uRing.y - uRing.x) * 1024.0, 1.0))).a * uRing.z / abs(sa));
}
void ringLayer(inout vec3 col, inout vec3 T, vec3 ro, vec3 rd, float tR) {
  vec3 p = ro + rd * tR; float u = (length(p) - uRing.x) / (uRing.y - uRing.x);
  float muv = max(abs(dot(rd, uAxis)), 0.02), mus = max(abs(dot(uSun, uAxis)), 0.02);
  vec4 rt = textureLod(tRing, vec2(u, 0.5), log2(max(tR * pixA / muv / (uRing.y - uRing.x) * 1024.0, 1.0)));
  float tau = rt.a * uRing.z, al = 1.0 - exp(-tau / muv);
  float ds = dot(p, uSun), bs = length(p - ds * uSun), pen = 0.004 + 0.0047 * max(-ds, 0.0);
  float sh = ds < 0.0 ? smoothstep(1.0 - pen, 1.0 + 3.0 * pen, bs) : 1.0;         // gezegenin halkaya düşen gölgesi
  bool same = dot(rd, uAxis) * dot(uSun, uAxis) < 0.0;                            // kamera ile güneş halkanın aynı yüzünde mi
  float refl = (1.0 - exp(-tau * (1.0 / mus + 1.0 / muv))) * mus / (mus + muv);
  float tran = abs(exp(-tau / mus) - exp(-tau / muv)) * mus / max(abs(mus - muv), 0.02);
  float fwd = pow(max(dot(rd, uSun), 0.0), 6.0);
  col += T * rt.rgb * uSunCol * sh * (same ? refl * (1.6 + 0.6 * fwd) : tran * (1.2 + 2.5 * fwd)) * uRing.w;
  T *= 1.0 - al;
}
#endif

#if MOONS > 0
void moonLayer(inout vec3 col, inout vec3 T, vec3 ro, vec3 rd, int i, float t, float a) {
  vec3 mc = uMoon[i].xyz; float mr = uMoon[i].w;
  vec3 n = normalize(ro + rd * t - mc), nl = uMoonRot[i] * n;
  float fp = t * pixA / mr, lod = log2(max(fp * MOON_SIZE * 0.64, 1.0)), e = max(2.2 / MOON_SIZE, fp * 1.5);
  vec3 t1 = normalize(cross(abs(nl.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), nl)), t2 = cross(nl, t1);
  vec3 a1 = normalize(nl + t1 * e), a2 = normalize(nl + t2 * e);
  vec4 s0; float hx, hy;
  if (i == 0) { s0 = textureLod(tMoon0, nl, lod); hx = textureLod(tMoon0, a1, lod).r; hy = textureLod(tMoon0, a2, lod).r; }
  else { s0 = textureLod(tMoon1, nl, lod); hx = textureLod(tMoon1, a1, lod).r; hy = textureLod(tMoon1, a2, lod).r; }
  vec3 nn = normalize(nl - uMoonCol[i].w * (t1 * (hx - s0.r) + t2 * (hy - s0.r)) / e) * uMoonRot[i];
  float base = dot(n, uSun), ndl = max(dot(nn, uSun), 0.0), ndv = max(dot(n, -rd), 0.0);
  float lit = mix(ndl, 2.0 * ndl / (ndl + ndv + 0.02), 0.55) * smoothstep(-0.02, 0.06, base);
  // Ay tutulması: gezegenin gölgesi, kenarında atmosferden süzülen kızıl ışık.
  vec3 pm = mc + n * mr; float ds = dot(pm, uSun), bs = length(pm - ds * uSun);
  vec3 ecl = ds < 0.0 ? mix(vec3(0.035, 0.007, 0.002), vec3(1.0), smoothstep(0.985, 1.035, bs)) : vec3(1.0);
  vec3 toP = -normalize(mc);
  vec3 shine = vec3(0.25, 0.36, 0.55) * 0.02 * max(dot(n, toP), 0.0) * (0.5 - 0.5 * dot(toP, uSun)) / max(dot(mc, mc) * 0.02, 0.25);
  col += T * a * uMoonCol[i].rgb * s0.g * (uSunCol * lit * ecl + shine);
  T *= 1.0 - a;
}
float moonShadow(vec3 p) {
  float s = 1.0;
  for (int i = 0; i < MOONS; i++) {
    vec3 v = uMoon[i].xyz - p; float ds = dot(v, uSun); if (ds <= 0.0) continue;
    float b = length(v - ds * uSun), pen = 0.0047 * ds;
    s *= 1.0 - (1.0 - smoothstep(uMoon[i].w - pen, uMoon[i].w + pen, b)) * clamp(uMoon[i].w / max(pen, 1e-4), 0.0, 1.0);
  }
  return s;
}
#endif

#ifdef AURORA
// Kutup ışığı: manyetik kutbun çevresindeki ovalde asılı ince perdeler. Perde, manyetik enlemin bir eşdeğer yüzeyidir; yeri oval boyunca
// gürültüyle kayar (büyük menderesler, üstünde kıvrımlar), bu yüzden katlanır ve dalgalanır. Işın kabuğun içinde adım adım yürünür ve
// iki örnek arasında perdenin içinde kalınan yol kapalı biçimde toplanır: örneklerin yeri sonucu oynatmaz (tarak deseni yok), perde
// keskin kalır: perdeye boyunca (kenardan) bakan ışında yol uzar, kıvrımların kenarı parlar.
// Renk yükseklikten gelir: altta dar mor saçak, üstünde yeşil, en üstte kızıl; alt kenar yumuşaktır, ışınların boyu değişir.
// Bir noktada (manyetik çerçeve) perdenin yerine göre işaretli uzaklık (radyan): f0 ortak kısım, k'ya göre perdenin kendi kıvrımı eklenir.
float auroraBase(vec3 n, vec2 e, vec2 se, float hemi) {
  return acos(min(abs(n.y), 1.0)) - acos(uAur.z) - uAur.w * (1.3 * gnoise(vec3(e * 2.1, uAurB.y * 0.11 + hemi)) - 0.6 * dot(e, se));
}
float auroraFold(vec2 e, int k, float hemi, out vec4 fo) {
  float fk = float(k);
  fo = textureLod(tNoise, vec3(e * 1.23 + fk * 0.31, uAurB.y * 0.021 + fk * 0.27 + hemi * 0.1), 0.0);
  return uAur.w * ((k == 0 ? 0.0 : (k == 1 ? 1.6 : -1.3)) + 2.1 * (fo.a - uNoiseMean.a) + 0.7 * (fo.r - uNoiseMean.r));
}
float aurErf(float x) { float a = x * x; return sign(x) * sqrt(max(1.0 - exp(-a * (1.2732 + 0.147 * a) / (1.0 + 0.147 * a)), 0.0)); }
vec3 aurora(vec3 ro, vec3 rd, float tEnd, float jit) {
  if (uAurB.x <= 0.0) return vec3(0.0);
  float b = dot(ro, rd), rr = dot(ro, ro), d1 = b * b - rr + uAur.y * uAur.y;
  if (d1 <= 0.0) return vec3(0.0);
  float s1 = sqrt(d1), tA = max(-b - s1, 0.0), tB = min(-b + s1, tEnd), d0 = b * b - rr + uAur.x * uAur.x;
  if (tB <= tA) return vec3(0.0);
  // Kabuğun içi boş: ışın iç küreye girerse yol iki parçadır.
  float tC = tB, tD = tB; if (d0 > 0.0) { float s0 = sqrt(d0); tC = clamp(-b - s0, tA, tB); tD = clamp(-b + s0, tA, tB); }
  float L1 = tC - tA, L = L1 + (tB - tD), dt = L / float(AURORA_STEPS);
  if (L <= 1e-6) return vec3(0.0);
  vec3 po = uMag * (uRot * ro), pd = uMag * (uRot * rd), sm = uMag * (uRot * uSun), sum = vec3(0.0);
  float w = uAur.w, tz = uAurB.y, tP = 0.0; float fP[3]; bool have = false; vec4 fo;
  vec2 se = normalize(sm.xz + vec2(1e-5, 0.0));
  for (int i = 0; i <= AURORA_STEPS; i++) {
    float u = min((float(i) + jit - 0.5) * dt, L), t = u < L1 ? tA + max(u, 0.0) : tD + (u - L1);
    if (have && t - tP > dt * 1.5) have = false;                                  // iç kürenin öbür yanına atlandı
    vec3 p = po + pd * t; float r = length(p); vec3 n = p / r;
    float win = rstep(4.5 * w, 7.0 * w, abs(acos(min(abs(n.y), 1.0)) - acos(uAur.z))) * rstep(-0.3, 0.08, dot(n, sm));
    if (win <= 0.0) { have = false; continue; }
    float hemi = n.y > 0.0 ? 0.0 : 37.0, h = (r - uAur.x) / (uAur.y - uAur.x);
    vec2 e = normalize(n.xz + vec2(1e-5, 0.0));
    float f0 = auroraBase(n, e, se, hemi);
    vec4 act = textureLod(tNoise, vec3(e * 0.47, tz * 0.013 + hemi * 0.1), 0.0);
    for (int k = 0; k < AURORA_SHEETS; k++) {
      float fk = float(k), f = f0 - auroraFold(e, k, hemi, fo), fq = fP[k];
      fP[k] = f;
      float sig = (k == 1 ? 0.075 : 0.055) * w, amp = k == 0 ? 1.0 : (k == 1 ? 0.6 : 0.45);
      if (!have || (f * fq > 0.0 && min(abs(f), abs(fq)) > 2.6 * sig)) continue;
      // Perde, uzaklığın Gauss eğrisidir; iki örnek arasında uzaklık doğrusal sayılıp yol kapalı biçimde toplanır. Işının perdeye yalnızca
      // değdiği kıvrım kenarı da böylece pikselden piksele yumuşak söner (kesişme aransaydı kenar testere dişi olurdu).
      float df = f - fq, len = abs(df) > 0.1 * sig ? (t - tP) * sig * 0.8862 * (aurErf(f / sig) - aurErf(fq / sig)) / df : (t - tP) * exp(-sq(0.5 * (f + fq) / sig));
      float tc = tP + (t - tP) * (abs(df) > 1e-7 ? clamp(-fq / df, 0.0, 1.0) : 0.5);
      vec3 pc = po + pd * tc; float rc = length(pc); vec2 ec = normalize(pc.xz + vec2(1e-5, 0.0));
      auroraFold(ec, k, hemi, fo);
      float hc = (rc - uAur.x) / (uAur.y - uAur.x);
      if (hc <= 0.0 || hc >= 1.0) continue;
      vec4 ry = textureLod(tNoise, vec3(ec * 7.9 + fk * 0.13, tz * 0.045 + fk * 0.41), 0.0), ry2 = textureLod(tNoise, vec3(ec * 31.0 + fk * 0.19, tz * 0.09 + fk * 0.23), 0.0);
      // Işınlar: perde boyunca parlaklık ve boy değişir; bazı ışınlar daha yükseğe uzanır. Etkinlik perdeyi yer yer söndürür.
      float rays = 0.25 + 0.75 * smoothstep(-0.16, 0.2, ry.a - uNoiseMean.a + 0.5 * (ry2.a - uNoiseMean.a));
      float live = 0.04 + 0.96 * smoothstep(-0.1, 0.16, (k == 1 ? act.g - uNoiseMean.g : act.a - uNoiseMean.a) + 0.4 * (fo.g - uNoiseMean.g));
      float hs = hc / (0.4 + 0.6 * rays * live);
      vec3 c = vec3(0.08, 1.0, 0.3) * smoothstep(0.0, 0.12, hs) * exp(-max(hs - 0.12, 0.0) / 0.2)
        + vec3(1.0, 0.1, 0.14) * smoothstep(0.3, 0.75, hs) * 0.11
        + vec3(0.5, 0.16, 0.95) * exp(-sq((hs - 0.04) / 0.04)) * 0.4 * live;
      sum += c * (rays * live * amp * win * rstep(0.8, 1.25, hs) * len);
    }
    have = true; tP = t;
    // Perdelerin çevresindeki yaygın, soluk ışıma.
    sum += vec3(0.1, 0.9, 0.4) * (0.0035 * exp(-sq(f0 / (1.8 * w))) * smoothstep(0.0, 0.15, h) * rstep(0.2, 0.8, h) * win * dt * (0.4 + act.a));
  }
  return sum * uAurB.x * 520.0;
}
#endif

// Şehir ışıkları. Önce kaba bir kafeste metropoller bulunur (yoğunluğu çevresinde yükselten yumuşak tepeler), sonra üç ince ölçekte
// hücre başına en çok bir ışık yanar: yoğunluk hücrenin rastgele eşiğini aşarsa. Piksel ayak izi ışığın yarıçapını aştığında ışık
// pikselin içine yayılır (enerji korunur), hücre pikselden küçükse ortalaması alınır: uzaktan da yakından da kırpışmaz.
float cityLights(vec3 nl, float dens, float fp) {
  float f = uCity.y, metro = 0.0, road = 0.0; vec3 xw = nl * f + 0.16 * gnoised(nl * f * 2.3 + 4.0).yzw;
  vec3 x = nl * f - 0.5; ivec3 i = ivec3(floor(x)); vec3 fr = fract(x), wob = xw - nl * f; vec3 P[8]; float on[8];
  for (int c = 0; c < 8; c++) {
    ivec3 o = ivec3(c & 1, (c >> 1) & 1, c >> 2); vec3 hs = ph3(i + o + ivec3(31, 7, 13)), h2 = ph3(i + o + ivec3(5, 17, 59));
    vec3 dv = vec3(o) + (hs - 0.5) * 0.76 - fr; P[c] = dv; on[c] = smoothstep(h2.x * 0.8 - 0.06, h2.x * 0.8 + 0.04, dens);
    metro += on[c] * exp(-dot(dv, dv) / (0.012 + 0.09 * h2.y * h2.y)) * (0.35 + h2.z);
  }
  // Yollar: komşu iki metropol arasında (kafesin kenarları boyunca) hafif kıvrımlı, ince çizgiler; yüzeyden uzak kenarlar söner.
  float wr = max(0.00022, fp * 1.1) * f;
  for (int c = 0; c < 8; c++) for (int k = 0; k < 3; k++) {
    int bit = 1 << k; if ((c & bit) != 0) continue;
    float act = on[c] * on[c | bit]; if (act <= 0.0) continue;
    vec3 A = P[c] - wob, B = P[c | bit] - wob, a = A - nl * dot(A, nl), ab = (B - nl * dot(B, nl)) - a;
    float t = clamp(-dot(a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0), h = dot(mix(A, B, t), nl); vec3 q = a + ab * t;
    road += act * exp(-dot(q, q) / (wr * wr) - 9.0 * h * h);
  }
  road *= 0.00022 * f / wr * (0.45 + 1.6 * smoothstep(-0.3, 0.4, gnoise(nl * f * 7.0 + 8.0)));
  float de = dens * (0.1 + 3.2 * metro * metro + 1.2 * metro) * (1.0 + 6.0 * road) + sqrt(dens) * road * 0.8, sum = 0.0;
  f *= 3.7;
  for (int l = 0; l < 3; l++) {
    float cell = 1.0 / f, r0 = cell * 0.1, r2 = r0 * r0 + fp * fp * 0.6, w = l == 0 ? 1.0 : (l == 1 ? 0.8 : 0.6);
    float pr = clamp((de - (l == 2 ? 0.09 * dens : 0.0)) * (l == 0 ? 0.7 : (l == 1 ? 1.0 : 1.3)), 0.0, 1.0);   // en ince ölçek yalnız kentlerde ve yollarda: kırsal, turuncu bir boya gibi parlamaz
    if (cell < fp * 2.5) sum += w * pr * 0.024;
    else {
      x = nl * f - 0.5; i = ivec3(floor(x)); fr = fract(x);
      for (int c = 0; c < 8; c++) {
        ivec3 o = ivec3(c & 1, (c >> 1) & 1, c >> 2); vec3 hs = ph3(i + o + ivec3(l * 31, 7, 13)), h2 = ph3(i + o + ivec3(5, l * 17, 59));
        vec3 dv = (vec3(o) + (hs - 0.5) * 0.76 - fr) * cell;
        sum += w * smoothstep(h2.x - 0.03, h2.x + 0.03, pr) * (0.25 + 1.5 * h2.y * h2.y) * exp(-dot(dv, dv) / r2) * (r0 * r0 / r2);
      }
    }
    f *= 3.7;
  }
  return sum;
}

#ifdef CLOUDS
// Şimşek: fırtına hücrelerinde, hücre başına kendi takvimiyle çakan ışık. Her şey zamandan ve hücrenin karmasından türer (durum yok):
// zaman dilimlere bölünür, dilimin karması o dilimde çakıp çakmayacağını söyler; çakış bir ana parlama ve ardından gelen bir titreşimdir.
float lightning(vec3 pl, float time) {
  vec3 x = pl * 46.0 - 0.5; ivec3 i = ivec3(floor(x)); vec3 fr = fract(x); float sum = 0.0;
  for (int c = 0; c < 8; c++) {
    ivec3 o = ivec3(c & 1, (c >> 1) & 1, c >> 2); vec3 hs = ph3(i + o + ivec3(7, 3, 11));
    float P = 0.9 + 1.6 * hs.x, tt = time / P + hs.y * 9.0, slot = floor(tt), ph = (tt - slot) * P;
    vec3 h2 = ph3(i + o + ivec3(int(slot) * 13, 5, int(slot) * 7 + 2));
    if (h2.x > 0.42) continue;
    vec3 dv = vec3(o) + (hs - 0.5) * 0.7 + (h2 - 0.5) * 0.3 - fr;
    float t0 = 0.5 * h2.z * P, q = ph - t0;
    float env = q < 0.0 ? 0.0 : exp(-q * 22.0) + 0.75 * exp(-sq((q - 0.1 - 0.05 * h2.y) / 0.022)) + 0.4 * exp(-sq((q - 0.21) / 0.02)) * step(0.5, h2.y);
    sum += env * exp(-dot(dv, dv) / (0.012 + 0.05 * h2.y * h2.y)) * (0.5 + h2.y);
  }
  return sum;
}
#endif

vec3 milkyWay(vec3 d) {
  vec3 g = uGal * d; float b = g.y, lc = g.x;
  float w = 0.085 + 0.075 * smoothstep(0.1, 1.0, lc);
  float n = fbm(g * vec3(3.5, 8.0, 3.5) + 3.0, MILKY, 0.58), n2 = fbm(g * 13.0 + 17.0 + n, MILKY, 0.62);
  float band = exp(-b * b / (w * w)), bulge = exp(-((1.0 - lc) * 6.0 + b * b * 30.0));
  // Toz: düzlemin ortasında çatallanan koyu şerit ve ondan çıkan lifler. Tozun arkasındaki ışık hem azalır hem kızarır.
  float fil = 1.0 - min(1.0, abs(n2 + 0.5 * n) * 3.2), dust = clamp(rstep(-0.1, 0.5, abs(b / w + 0.9 * n) + 0.35 * n2) * 1.1 + 0.45 * fil * band - 0.05, 0.0, 1.0) * smoothstep(-0.6, 0.4, lc);
  float I = (band * (0.25 + 0.75 * smoothstep(-0.8, 1.0, lc)) + 1.5 * bulge) * max(0.5 + 1.1 * n2 + 0.6 * n, 0.08) * 0.8;
  vec3 c = mix(vec3(0.52, 0.68, 1.0), vec3(1.0, 0.8, 0.55), clamp(bulge * 1.3 + 0.3 * band * smoothstep(0.2, 1.0, lc), 0.0, 1.0));
  return (c * I * mix(vec3(1.0), vec3(0.16, 0.09, 0.06), dust) + vec3(0.6, 0.7, 1.0) * 0.01) * uSky.x;
}

void main() {
  vec3 rd = normalize(vRay), ro = uCam;
  pixA = uView.x;
  float jit = ign(gl_FragCoord.xy);
  float b = dot(ro, rd), tc = -b; vec3 pc = ro + rd * tc; float d2 = dot(pc, pc), dc = sqrt(d2);
  float fpc = max(tc, 1e-4) * pixA;
  float aG = tc > 0.0 ? clamp((1.0 - dc) / fpc + 0.5, 0.0, 1.0) : 0.0;
  float tG = tc - sqrt(max(1.0 - d2, 0.0));
#ifndef GAS
  // Arazi silüeti: küreyi sıyırıp geçen ışın, teğet noktasının çevresinde birkaç yerde arazinin yüksekliğiyle karşılaştırılır;
  // dağ ışının yolundaysa ufuk çizgisi oradan kırılır. (Yükseklik abartılıdır: uSil; gerçek ölçekte dağ bir pikselden küçük kalır.)
  if (tc > 0.0 && aG < 1.0 && dc < 1.0 + uSil + fpc && uSil > 0.0) {
    float best = aG, lodS = log2(max(fpc / uClim.w, 1.0));
    for (int k = 0; k < 7; k++) {
      float sk = (float(k) - 3.0) * 0.016; vec3 q = pc + rd * sk; float rq = length(q);
      float top = 1.0 + uSil * max(textureLod(tSurf, uRot * (q / rq), lodS).r, 0.0), a = clamp((top - rq) / fpc + 0.5, 0.0, 1.0);
      if (a > best) { best = a; tG = tc + sk; }
    }
    aG = best;
  }
#endif
  vec3 n = normalize(ro + rd * tG), nl = uRot * n;
  // Doku ayak izi çözümlemeli hesaplanır (dFdx değil: 2×2'lik öbekler gezegenin kenarında basamak basamak görünür ve sürücüye göre değişir):
  // bakışa dik yönde bir piksel, bakış yönünde kosinüsle uzamış bir piksel.
  { vec3 tp = cross(rd, n); float tl = length(tp), cg = max(abs(dot(n, rd)), 0.07), fg = max(tG, 1e-4) * pixA; tp = tl > 1e-3 ? tp / tl : normalize(cross(n, vec3(0.31, 0.87, 0.38)));
    gX = uRot * tp * fg; gY = uRot * cross(n, tp) * (fg / cg); }
#ifdef ATMO
  float RA = uAtmo.z;
#else
  float RA = 1.0 + fpc;
#endif
#ifdef AURORA
  float RS = max(RA, uAur.y);
#else
  float RS = RA;
#endif
  bool sys = tc > 0.0 && d2 < RS * RS;
  float hA = sqrt(max(RA * RA - d2, 0.0)), tA0 = max(tc - hA, 0.0), tA1 = tc + hA, tSys = sys ? max(tc - sqrt(max(RS * RS - d2, 0.0)), 0.0) : 1e9;

  float tM = 1e9, aM = 0.0; int iM = 0;
#if MOONS > 0
  for (int i = 0; i < MOONS; i++) {
    vec3 oc = ro - uMoon[i].xyz; float bm = dot(oc, rd), dm2 = dot(oc - bm * rd, oc - bm * rd), mr = uMoon[i].w;
    if (bm < 0.0) { float a = clamp((mr - sqrt(dm2)) / (-bm * pixA) + 0.5, 0.0, 1.0), t = -bm - sqrt(max(mr * mr - dm2, 0.0)); if (a > 0.0 && t < tM) { tM = t; aM = a; iM = i; } }
  }
#endif
  float tR = 1e9;
#ifdef RINGS
  { float da = dot(rd, uAxis); if (abs(da) > 1e-5) { float t = -dot(ro, uAxis) / da; float rho = length(ro + rd * t); if (t > 0.0 && rho > uRing.x && rho < uRing.y) tR = t; } }
#endif

  vec3 col = vec3(0.0), T = vec3(1.0);
#ifdef RINGS
  if (tR < tSys && tR < tM) ringLayer(col, T, ro, rd, tR);
#endif
#if MOONS > 0
  if (tM < tSys) moonLayer(col, T, ro, rd, iM, tM, aM);
#endif
  if (sys && T.g > 0.003) {
    bool hit = aG > 0.0;
    float tEnd = min(hit ? tG : tA1, tM);
    vec3 ins = vec3(0.0), tr = vec3(1.0);
    float muS = dot(n, uSun), tAir = tEnd;
    float ca = uCloudB.x * (1.0 + uCloudB.y * (1.0 - 3.0 * nl.y * nl.y)); cloudCS = vec2(cos(ca), sin(ca));
    sunCloud = toCloud(uRot * uSun);
    vec3 nc = toCloud(nl); vec3 gx0 = gX, gy0 = gY; gX = toCloud(gX); gY = toCloud(gY);
    vec3 sunG = uSunCol * exp(-sunTau(1.0, muS));
    // Gökyüzünden gelen ışık: güneş ışığından saçılıp eksilen pay geri döner (bulutlar gün ortasında beyaz kalır), alacakaranlıkta mavi kalır.
    vec3 amb = uSkyAmb * smoothstep(-0.16, 0.25, muS) + uNight + (uSunCol - sunG) * 0.5 * max(muS, 0.0);
    vec3 Lg = vec3(0.0);
    float fp = tG * pixA, cosV = max(dot(n, -rd), 0.03);
    vec4 cl = vec4(0.0);
#ifdef CLOUDS
    if (tM > tSys) {
      float c1 = uCloud.y, c0 = uCloud.x;
      if (d2 < c1 * c1) {
        float tin = tc - sqrt(c1 * c1 - d2), tout = d2 < c0 * c0 ? tc - sqrt(c0 * c0 - d2) : (hit ? tG : tc + sqrt(c1 * c1 - d2));
        float muC = dot(normalize(ro + rd * tin), uSun);
        vec3 sunC = uSunCol * exp(-sunTau(c1, muC)) ;
        cl = cloudMarch(ro, rd, max(tin, 0.0), tout, jit, sunC, amb * 0.95 + sunC * 0.03, max(tin, 0.0) * pixA);
        tAir = mix(tEnd, min(max(tin, tA0) + (tout - tin) * 0.35, tEnd), cl.a);
        // Gece: fırtına hücrelerinde şimşek, bulutun içinden yayılarak görünür.
        if (muC < 0.05 && cl.a > 0.02 && uLightning > 0.0) {
          float rm = mix(c0, c1, 0.45); vec3 pz = toCloud(uRot * (ro + rd * (tc - sqrt(max(rm * rm - d2, 0.0)))));
          vec4 cz = textureGrad(tCloud, pz, gX, gY);
          float cell = smoothstep(0.3, 0.75, cz.r * (0.35 + 0.65 * cz.a));
          if (cell > 0.0) cl.rgb += vec3(0.72, 0.8, 1.0) * (lightning(pz, uView.w) * cell * cl.a * uLightning * rstep(-0.1, 0.05, muC));
        }
        // Sirüs: bulut katmanının üstünde ince bir kabuk; ufukta daha uzun süre ışık alır.
        float rc = uCloudB.z;
        if (uCloudB.w > 0.0 && d2 < rc * rc) {
          vec3 pcz = toCloud(uRot * (ro + rd * (tc - sqrt(rc * rc - d2))));
          float lodc = log2(max(fp * 61.0 * NOISE_SIZE, 1.0));
          float ci = textureGrad(tCloud, pcz, gX, gY).g, st = textureLod(tNoise, pcz * vec3(61.0, 190.0, 61.0), lodc).a, st2 = textureLod(tNoise, pcz * vec3(420.0, 900.0, 420.0), lodc + 3.4).g, st3 = textureLod(tNoise, pcz * vec3(1500.0, 3900.0, 1500.0) + 0.3, lodc + 5.4).a;
          float ac = clamp(ci * smoothstep(0.0, 0.75, ci) * 1.25 * (0.25 + 1.5 * st) * (0.45 + 1.1 * st2) * (0.72 + 0.56 * st3) - 0.08, 0.0, 1.0) * uCloudB.w * 0.55;
          ac = 1.0 - exp(-ac / max(cosV, 0.25));
          vec3 Lci = (uSunCol * exp(-sunTau(rc, dot(normalize(pcz), sunCloud))) * 0.85 + amb) * ac;
          cl = vec4(Lci + cl.rgb * (1.0 - ac), 1.0 - (1.0 - cl.a) * (1.0 - ac));
        }
      }
    }
#endif
#ifdef ATMO
    if (d2 < RA * RA) atmosphere(ro, rd, tA0, tAir, hit, jit, ins, tr);
#endif
    if (hit && cl.a < 0.995) {
      vec4 s0 = textureGrad(tSurf, nl, gx0, gy0);
      float lodN = log2(max(fp * 37.0 * NOISE_SIZE, 1.0));
      vec4 nz = textureLod(tNoise, nl * 37.0, lodN), nz2 = textureLod(tNoise, nl * 263.0 + 0.5, lodN + 2.83), nz3 = textureLod(tNoise, nl * 1871.0 + 0.2, lodN + 5.66);
      float sh = 1.0;
#ifdef CLOUDS
      if (muS > -0.02) sh = cloudShadow(nc, fp);
#endif
#ifdef RINGS
      sh *= ringShadow(n);
#endif
#if MOONS > 0
      sh *= moonShadow(n);
#endif
#ifdef GAS
      // Gaz devi: kuşak koordinatı renk şeridinden okunur; jetler kuşakları farklı hızlarda döndürür.
      float jet = texture(tBands, vec2(nl.y * 0.5 + 0.5, 0.5)).a * 2.0 - 1.0, ja = uGas.x * jet;
      vec3 nj = vec3(cos(ja) * nl.x + sin(ja) * nl.z, nl.y, cos(ja) * nl.z - sin(ja) * nl.x);
      s0 = textureGrad(tSurf, nj, gx0, gy0);
      // Yakından: küp haritasının bittiği yerde, kuşak boyunca taranmış bulut lifleri ve kabaran hücreler; alçak güneşte kabartıları görünür.
      float hd = 0.0, amp = 1.0, f = 70.0; vec3 gd = vec3(0.0), pp = nj + 0.004 * (nz.rgb - 0.5);
      for (int k = 0; k < DETAIL; k++) {
        float fade = smoothstep(1.2, 3.0, 1.0 / (f * fp)); if (fade <= 0.0) break;
        vec3 st = vec3(0.55, k < 3 ? 2.4 : 1.3, 0.55); vec4 g = gnoised(pp * st * f + float(k) * 7.3 + 0.3 * hd);
        hd += amp * fade * g.x; gd += amp * fade * g.yzw * st; f *= 2.1; amp *= 0.66;
      }
      float v = s0.r + (nz.a - 0.5) * 0.004 + hd * 0.006;
      vec3 alb = texture(tBands, vec2(v, 0.5)).rgb * (0.62 + 0.76 * s0.a) * (0.84 + 0.32 * s0.b) * (1.0 + 0.2 * hd);
      alb = mix(alb, uSpot * (0.45 + 1.1 * s0.b) * (0.75 + 0.5 * s0.a) * (1.0 + 0.3 * hd), clamp(s0.g * uGas.y, 0.0, 1.0));
      vec3 sl = uRot * uSun; float dif = smoothstep(-0.12, 1.0, muS + clamp(-dot(gd - nl * dot(gd, nl), sl) * 0.1, -0.22, 0.22) * smoothstep(-0.05, 0.15, muS));
      Lg = alb * (uSunCol * exp(-sunTau(1.0, max(muS, 0.0) + 0.04)) * dif * mix(0.55, 1.0, cosV) * sh + uNight);
#else
      // Arazi: küp haritasının üstüne piksel ayak izine kadar inen ayrıntı oktavları.
      vec3 t1 = normalize(cross(abs(nl.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), nl)), t2 = cross(nl, t1);
      float e = max(uClim.w * 1.5, fp * 1.5);
      float hx = textureGrad(tSurf, normalize(nl + t1 * e), gx0, gy0).r, hy = textureGrad(tSurf, normalize(nl + t2 * e), gx0, gy0).r;
      vec3 grad = (t1 * (hx - s0.r) + t2 * (hy - s0.r)) / e;
      float h = s0.r, rough = 0.9 + 1.6 * smoothstep(0.05, 0.45, h), amp = uTerr.y, f = uTerr.x, hd = 0.0; vec3 gd = vec3(0.0), pp = nl * f + uOff;
      for (int k = 0; k < DETAIL; k++) {
        float fade = smoothstep(1.2, 3.0, 1.0 / (f * fp)); if (fade <= 0.0) break;
        vec4 g = gnoised(pp); hd += amp * fade * g.x; gd += amp * fade * f * g.yzw;
        pp = pp * 2.02 + vec3(13.7, 7.1, 3.3); f *= 2.02; amp *= uTerr.z;
      }
      h += hd * rough; grad += (gd - nl * dot(gd, nl)) * rough;
      float slope = length(grad);
      float land = clamp(h / (slope * fp * 1.5 + 1e-6) + 0.5, 0.0, 1.0);
      vec4 s1 = textureGrad(tSurf2, nl, gx0, gy0);
      float river = s1.a, geo = s0.a;
      float Tm = s0.b - uClim.y * max(h, 0.0) + (nz.a - 0.5) * 0.05;
      float M = s0.g + 0.22 * river + (nz.a - 0.5) * 0.2 + (nz2.a - 0.5) * 0.14 + hd * 8.0 + (geo - 0.5) * 0.24;
      // Kara: sıcaklık ve neme göre kuşaklar. Sınırlar geniş ama gürültüyle tırtıklı: ne leke gibi keskin ne de bulanık.
      vec3 hot = mix(mix(uPal[2], uPal[3], smoothstep(0.17, 0.37, M)), uPal[4], smoothstep(0.38, 0.6, M));
      vec3 mild = mix(mix(uPal[5], uPal[6], smoothstep(0.2, 0.4, M)), uPal[7], smoothstep(0.4, 0.62, M));
      vec3 cold = mix(uPal[9], uPal[8], smoothstep(0.34, 0.6, M));
      vec3 alb = mix(mix(cold, mild, smoothstep(0.28, 0.46, Tm)), hot, smoothstep(0.62, 0.82, Tm));
      // Jeoloji: kurak yerde toprak tek renk değildir (kızıl, soluk, koyu bazalt); bitki örtüsü de benek benek koyulaşır.
      float dry = rstep(0.2, 0.44, M), gv = s1.g + (geo - 0.5) * 0.5;
      alb *= mix(vec3(1.0), mix(vec3(1.2, 0.84, 0.62), vec3(1.1, 1.08, 1.02), smoothstep(0.38, 0.62, gv)) * (0.72 + 0.5 * smoothstep(0.25, 0.75, geo + (nz.a - 0.5) * 0.3)), dry * 0.9);
      alb *= (0.82 + 0.36 * nz2.a) * (0.86 + 0.28 * nz3.a) * (1.0 - 0.28 * (1.0 - dry) * smoothstep(0.42, 0.7, nz.g));
      alb = mix(alb, uPal[10] * (0.68 + 0.6 * nz.g) * (0.82 + 0.36 * geo), smoothstep(0.26, 0.7, h + slope * 0.015) * 0.88);
      alb *= 1.0 + clamp(hd * rough * 16.0, -0.24, 0.24);                         // sırtlar açık, vadiler koyu
      float snow = rstep(uClim.x - 0.09, uClim.x + 0.09, Tm + (nz2.r - 0.5) * 0.13 + (nz3.a - 0.5) * 0.12 + (nz.g - 0.5) * 0.14 + (geo - 0.5) * 0.2 - clamp(hd * rough * 5.0, -0.08, 0.08));
      alb = mix(alb, uPal[11] * (0.86 + 0.14 * nz2.g) * mix(vec3(0.8, 0.88, 0.97), vec3(1.0), smoothstep(0.25, 0.65, geo + (nz.a - 0.5) * 0.4)), snow * (0.72 + 0.28 * smoothstep(0.3, 0.6, 0.6 * nz2.a + 0.4 * nz3.a + snow * 0.4)));
      vec3 nloc = normalize(nl - uTerr.w * grad * land);
      vec3 nrm = nloc * uRot;                                                     // yerelden göğe: uRot dik olduğundan devriği tersidir
      float ndl = max(dot(nrm, uSun), 0.0) * smoothstep(-0.01, 0.03, muS);
      vec3 Lland = alb * (sunG * ndl * sh + amb);
      // Deniz: renk derinlikten gelir. Kıta sahanlığı yer yer geniş, yer yer dardır (kıyıyı çevreleyen tek bir şerit yok);
      // sıcak sığlıklar turkuaza çalar. Deniz buzu kenarında parçalanır, içinde çatlaklarla bölünür.
      float depth = max(-h, 0.0), sd = depth / (0.006 + 0.11 * sq(sq(s1.b)) + 0.02 * nz.a);
      float wind = textureLod(tNoise, nl * 5.3 + 0.2, 0.0).a, wv = clamp(0.6 * wind + 0.35 * nz.a + 0.25 * nz2.r - 0.1, 0.0, 1.0);
      vec3 water = mix(uPal[1], uPal[0], 1.0 - 0.9 * exp(-sd * 0.8)) * (0.8 + 0.4 * wind);
      water += uPal[1] * vec3(0.25, 0.75, 0.55) * exp(-sd * 3.5) * smoothstep(0.55, 0.85, s0.b);
      float seaT = s0.b + (wind - 0.45) * 0.22 + (nz.g - 0.5) * 0.1 + (nz2.b - 0.5) * 0.06, icy = rstep(uClim.x * 0.72 - 0.06, uClim.x * 0.72 + 0.06, seaT);
      float floe = smoothstep(0.34, 0.5, nz.a * 0.55 + nz2.a * 0.45 + (icy - 0.5) * 0.55);
      // Buzdaki açıklıklar: iki ölçekte kıvrılan koyu çatlaklar; kalın eski buz beyaz, taze buz mavimsi gridir.
      float icyT = 0.0;
      if (icy > 0.01) {
        for (int k = 0; k < 2; k++) { float f1 = k == 0 ? 13.0 : 41.0; vec4 g = gnoised(nl * f1 + 0.7 * vec3(nz.r, nz.g, nz.b) + 5.0); float w1 = max(k == 0 ? 0.0011 : 0.0005, fp); icyT = max(icyT, exp(-sq(g.x / (max(length(g.yzw), 0.25) * f1 * w1))) * (k == 0 ? 0.0011 : 0.0005) / w1); }
        floe *= 1.0 - 0.85 * clamp(icyT, 0.0, 1.0);
      }
      // Rüzgâr denizi yer yer pürüzlendirir: pırıltı tek bir leke değil, parçalı bir yol olur.
      float rg = mix(0.13, 0.4, wv), a2 = rg * rg;
      vec3 nw = normalize(n + ((vec3(nz2.r, nz2.g, nz2.a) - 0.5) * 0.05 + (vec3(nz.r, nz.g, nz.b) - 0.5) * 0.03) * rg);
      vec3 hv = normalize(uSun - rd); float ndh = max(dot(nw, hv), 0.0), nds = max(muS, 0.0), vdh = max(dot(-rd, hv), 0.0);
      float D = a2 * a2 / (PI * sq(ndh * ndh * (a2 * a2 - 1.0) + 1.0));
      float F = 0.02 + 0.98 * pow(clamp(1.0 - vdh, 0.0, 1.0), 5.0), Fv = 0.02 + 0.98 * pow(clamp(1.0 - cosV, 0.0, 1.0), 5.0);
      float vis = 0.25 / (mix(nds, 1.0, a2) * mix(cosV, 1.0, a2) + 0.02);
      // Pırıltının tepesi yumuşakça sınırlanır: güneşin yansıması düz beyaz bir lekeye dönüşmez, içindeki doku kalır.
      float glint = PI * D * F * vis * nds; glint *= 0.55 + 0.9 * wv; glint /= 1.0 + 0.45 * glint;
      vec3 Lsea = water * (sunG * nds * sh + amb) + sunG * (glint * sh * sh * (1.0 - cl.a)) + amb * min(Fv, 0.4) * 1.2;
      Lsea = mix(Lsea, uPal[12] * (0.72 + 0.34 * nz2.g) * mix(vec3(0.72, 0.84, 0.95), vec3(1.08), smoothstep(0.3, 0.6, 0.6 * geo + 0.4 * wind)) * (sunG * nds * sh + amb), icy * floe);
      if (uMoonL.w > 0.0) {
        // Ay ışığında yer: kara kabartmasıyla, deniz koyu ve ayın altında hafifçe parlak.
        float dark = uMoonL.w * rstep(-0.2, 0.02, muS); vec3 hm = normalize(uMoonL.xyz - rd);
        Lland += alb * MOONC * (dark * max(dot(nrm, uMoonL.xyz), 0.0)); Lsea += MOONC * (dark * max(dot(n, uMoonL.xyz), 0.0) * (vec3(0.03, 0.055, 0.085) + 0.4 * pow(max(dot(n, hm), 0.0), 40.0) * (0.5 + wv)));
      }
      Lg = mix(Lsea, Lland, land);
      // Gece: şehir ışıkları. Gün ışığında sönerler; ince bulutun altından dağılarak görünürler.
      if (muS < 0.12 && s1.r > 0.004 && uCity.x > 0.0) {
        float dens = s1.r * (0.7 + 1.3 * nz.a) * land;
        float lights = cityLights(nl, clamp(dens, 0.0, 1.0), fp * uOutK);   // ayak izi kompozisyonun kendi pikselidir: 4K'da ince ölçekler tek tek ışığa açılıp şehirleri çoğaltmaz, aynı ışıklar daha düzgün çizilir
        Lg += uCityCol * mix(vec3(1.0), vec3(1.1, 1.0, 0.86), nz2.r) * lights * uCity.x * rstep(-0.1, 0.12, muS) * (1.0 - 0.75 * cl.a);
      }
#endif
    }
    vec3 aur = vec3(0.0);
#ifdef AURORA
    aur = aurora(ro, rd, hit ? tG : tM, jit);
#endif
#ifdef ATMO
    // Hava ışıması: 95 km'deki ince yeşil kabuk, kenardan bakınca belirginleşir.
    { float g0 = 1.0 + 11.0 * uAtmo.x, g1 = g0 + 0.7 * uAtmo.x;
      if (d2 < g1 * g1) { float len = sqrt(g1 * g1 - d2) - sqrt(max(g0 * g0 - d2, 0.0)); aur += vec3(0.3, 1.0, 0.42) * len * (hit ? 1.0 : 2.0) * uSky.w * 1.4; }
      // Onun üstünde çok daha soluk, kalın kızıl katman (250 km).
      float h0 = 1.0 + 24.0 * uAtmo.x, h1 = h0 + 9.0 * uAtmo.x;
      if (d2 < h1 * h1) { float len = sqrt(h1 * h1 - d2) - sqrt(max(h0 * h0 - d2, 0.0)); aur += vec3(1.0, 0.16, 0.1) * len * (hit ? 1.0 : 2.0) * uSky.w * 0.11; } }
#endif
    float cover = hit ? aG : 0.0;
    col += T * (ins + aur + tr * (cl.rgb + (1.0 - cl.a) * Lg * cover));
    T *= tr * (1.0 - cl.a) * (1.0 - cover);
  }
#ifdef RINGS
  if (tR >= tSys && tR < tM) ringLayer(col, T, ro, rd, tR);
#endif
#if MOONS > 0
  if (tM >= tSys && tM < 1e8) moonLayer(col, T, ro, rd, iM, tM, aM);
#endif
  // Arka plan: Samanyolu ve güneş diski. Yıldızlar ayrı noktalardır; bu katman onları alfa ile örter.
  if (T.g > 0.002) {
    vec3 bg = milkyWay(rd);
    float cs = dot(rd, uSun), ang = sqrt(max(2.0 - 2.0 * cs, 0.0));
    bg += uSunCol * uSky.y * rstep(0.00465 - pixA, 0.00465 + pixA, ang) * (0.55 + 0.45 * sqrt(max(1.0 - ang * ang / 2.2e-5, 0.0)));
    col += T * bg;
  }
  // Mercek: güneşin çevresinde hale ve perde ışıması (merceğin içinde saçılan ışık bütün kadrajı hafifçe aydınlatır), altı bıçaklı
  // diyaframın kırınım yıldızı (altı kol; kollar uzadıkça incelir, uçları renklere ayrılır), birkaç hayalet. Güneşin görünürlüğü ve
  // rengi JS'te hesaplanır; parlama pozlamayla çarpılır: geceye uyum sağlamış kamerada gün doğumu bir an her şeyi kaplar.
  if (uSunScr.z > 0.0 && uSky.z > 0.0) {
    vec2 q = (gl_FragCoord.xy / uRes * 2.0 - 1.0) * vec2(uView.y, 1.0), dv = q - uSunScr.xy; float r = length(dv);
    float glare = 0.5 / (1.0 + r * r * 5200.0) + 0.045 / (1.0 + r * r * 90.0) + 0.0048 / (1.0 + r * r * 2.2);
    vec3 fl = vec3(1.0, 0.94, 0.86) * glare;
    for (int k = 0; k < 3; k++) {
      float an = 0.26 + float(k) * 1.0471976; vec2 dr = vec2(cos(an), sin(an)); float par = dot(dv, dr), per = abs(dv.x * dr.y - dv.y * dr.x), ap = abs(par);
      float sp = exp(-per * (900.0 / (1.0 + ap * 9.0))) / (1.0 + par * par * 26.0) * rstep(0.5, 1.6, ap);
      fl += mix(vec3(1.0, 0.95, 0.88), vec3(0.6 + 0.4 * cos(ap * 40.0), 0.6 + 0.4 * cos(ap * 40.0 + 2.1), 0.6 + 0.4 * cos(ap * 40.0 + 4.2)), smoothstep(0.1, 0.7, ap) * 0.6) * sp * 0.11;
    }
    for (int k = 0; k < 4; k++) {
      float gk = k == 0 ? -0.38 : (k == 1 ? -0.72 : (k == 2 ? -1.25 : 0.45)), sz = k == 0 ? 0.05 : (k == 1 ? 0.11 : (k == 2 ? 0.2 : 0.03));
      float rr = length(q - uSunScr.xy * gk) / sz;
      fl += (k == 1 ? vec3(0.3, 0.9, 0.6) : (k == 2 ? vec3(0.5, 0.4, 1.0) : vec3(1.0, 0.6, 0.3))) * (rstep(0.3, 1.0, rr) * (0.4 + 0.6 * smoothstep(0.0, 0.8, rr))) * 0.0016;
    }
    col += uSunVis * fl * uSky.z * uSunScr.z;
  }
  // Parlak gökyüzünün (alacakaranlık kuşağı, kutup ışığı, parlama) arkasındaki yıldız seçilmez: örtü, geçirgenliğe ek olarak parlaklıkla da kapanır.
  float veil = clamp(dot(col, vec3(0.3, 0.5, 0.2)) * uView.z * 2.2 - 0.06, 0.0, 1.0);
  gl_FragColor = vec4(col * uView.z, 1.0 - dot(T, vec3(1.0 / 3.0)) * sq(1.0 - veil));
}`;

const STAR_VERT = /* glsl */ `
attribute vec4 aStar; uniform vec4 uStar; varying vec3 vCol; varying vec2 vSig;   // uStar: ölçek, parlaklık × pozlama, -, -
void main() {
  vec4 v = viewMatrix * vec4(position, 0.0); gl_Position = projectionMatrix * vec4(v.xyz, 1.0); gl_Position.z = gl_Position.w;
  float sig = max(0.52, 0.6 * uStar.x) * (1.0 + 0.1 * log2(1.0 + aStar.w));
  float size = ceil(sig * 6.0) + 1.0; gl_PointSize = size;
  vSig = vec2(sig, size); vCol = aStar.rgb * aStar.w * uStar.y * (uStar.x * uStar.x * 0.36 / (sig * sig));
}`;
const STAR_FRAG = /* glsl */ `
varying vec3 vCol; varying vec2 vSig;
void main() { vec2 d = (gl_PointCoord - 0.5) * vSig.y; gl_FragColor = vec4(vCol * exp(-dot(d, d) / (2.0 * vSig.x * vSig.x)), 0.0); }`;

// ─────────────────────────────────────────── createPlanet ───────────────────────────────────────────

/**
 * Bir gezegen kurar. Dönen nesne: { scene, mesh, stars, uniforms, recipe, quality, update(time, camera, options),
 * exposure(camera, options), sunVisibility(camera), toWorld(lat, lon, altitude, time), moonWorld(index, time), heightAt(lat, lon), dispose() }.
 * Birimler: `radius` dünya birimi gezegenin yarıçapıdır (varsayılan 1); yükseklikler ve ay uzaklıkları gezegen yarıçapı cinsindendir.
 */
export function createPlanet({
  renderer, width = 1920, height = 1080, scene = new THREE.Scene(), seed = 1, type = 'terran', quality = 'auto', radius = 1, position = [0, 0, 0],
  axis = null, tilt = 23.4, day = 240, spin = 0, sun = [1, 0.25, 0.3], sunColor = '#fff6ea', sunPower = 1,
  stars = {}, flare = 1, airglow = 1, night = 1, lightning = 1, relief = 1, recipe: given = null, ...world
} = {}) {
  if (!renderer) throw new Error('Planet: "renderer" is required');
  const Q = planetQuality(renderer, quality), R = given ?? planetRecipe({ seed, type, ...world }), gas = R.type === 'gas', A = R.atmosphere;
  const center = V3(position), NS = Math.max(1, R.clouds.storms.length);
  const quad = new FullScreenQuad(null), prevTarget = renderer.getRenderTarget();
  const stormU = { uStorm: { value: R.clouds.storms.map((s) => new THREE.Vector4(s.at[0], s.at[1], s.at[2], s.radius)) }, uStormP: { value: R.clouds.storms.map((s) => new THREE.Vector4(s.twist, s.arms, s.density, s.eye)) } };
  if (!R.clouds.storms.length) { stormU.uStorm.value = [new THREE.Vector4(0, 1, 0, 0.01)]; stormU.uStormP.value = [new THREE.Vector4(0, 1, 0, 0)]; }
  const disposables = [];
  // Küp haritasına pişirme: her yüz için tam ekran dörtgen; yön, yüzün eksenlerinden hesaplanır (GL küp haritası düzeni).
  const bake = (size, type_, frag, uniforms, defines = {}) => {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: type_, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mat = new THREE.ShaderMaterial({ vertexShader: BAKE_VERT, fragmentShader: frag, defines, uniforms: { uFx: { value: new THREE.Vector3() }, uFy: { value: new THREE.Vector3() }, uFz: { value: new THREE.Vector3() }, ...uniforms }, depthTest: false, depthWrite: false });
    quad.material = mat;
    for (let f = 0; f < 6; f++) {
      mat.uniforms.uFx.value.fromArray(FACES[f][0]); mat.uniforms.uFy.value.fromArray(FACES[f][1]); mat.uniforms.uFz.value.fromArray(FACES[f][2]);
      renderer.setRenderTarget(rt, f); quad.render(renderer);
    }
    mat.dispose(); disposables.push(rt);
    return rt.texture;
  };
  const OCT = clamp(Math.round(7 + Math.log2(Q.cube / 1024)), 4, 8), T = R.terrain;
  const tSurf = bake(Q.cube, THREE.HalfFloatType, SURFACE_BAKE, {
    uTerr: { value: new THREE.Vector4(T.freq, T.warp, T.gain, T.mountains) }, uClim: { value: new THREE.Vector4(T.sea, R.climate.temperature, R.climate.moisture, R.cities > 0 ? 1 : 0) }, uOff: { value: V3(T.offset) }, ...stormU,
  }, { OCT, NS, ...(gas ? { GAS: 1 } : {}) });
  const tSurf2 = gas ? tSurf : bake(Q.cube, THREE.UnsignedByteType, SURFACE2_BAKE, { tSurf: { value: tSurf }, uTerr: { value: new THREE.Vector4(T.freq, T.warp, T.gain, T.mountains) }, uClim: { value: new THREE.Vector4(T.sea, R.climate.temperature, R.climate.moisture, R.cities > 0 ? 1 : 0) }, uOff: { value: V3(T.offset) }, uTexel: { value: (Math.PI / 2) / Q.cube * T.freq } });
  const hasClouds = !gas && R.clouds.cover > 0;
  const tCloud = hasClouds ? bake(Q.cube, THREE.UnsignedByteType, CLOUD_BAKE, { tSurf: { value: tSurf }, uOff: { value: V3(R.clouds.offset) }, uCov: { value: new THREE.Vector4(R.clouds.cover, R.clouds.cirrus, T.land, 0) }, ...stormU }, { NS }) : tSurf;
  const tMoons = R.moons.map((m) => { const r = mulberry32(m.seed); return bake(Q.moon, THREE.HalfFloatType, MOON_BAKE, { uOff: { value: new THREE.Vector3(r() * 40, r() * 40, r() * 40) } }); });
  quad.material = null; renderer.setRenderTarget(prevTarget);
  const tNoise = detailNoise(Q.noise, R.seed), tRing = R.rings ? ringTexture(R.rings) : stripTexture(2, () => [0, 0, 0, 0]), tBands = gas ? gasTexture(R.gas, R.hue) : tRing;
  disposables.push(tNoise, tRing, tBands);

  const HR = A ? HR0 * A.height : HR0, HM = A ? HM0 * A.height : HM0, CH = R.clouds.height;
  const sunCol = new THREE.Color(sunColor).multiplyScalar(sunPower);
  const skyAmb = A ? [0, 1, 2].map((i) => 0.42 * A.rayleigh[i] + 0.18 * A.mie * A.mieColor[i]) : [0, 0, 0];
  const AUR0 = 0.0155, AUR1 = 0.047, milky = 0.0035 * (stars === false ? 0 : stars.milkyWay ?? 1);
  const U = {
    uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uCam: { value: new THREE.Vector3(0, 0, 3) }, uSun: { value: new THREE.Vector3(1, 0, 0) }, uSunCol: { value: new THREE.Vector3(sunCol.r, sunCol.g, sunCol.b) }, uAxis: { value: new THREE.Vector3(0, 1, 0) },
    uRot: { value: new THREE.Matrix3() }, uMag: { value: new THREE.Matrix3() }, uGal: { value: new THREE.Matrix3() },
    uView: { value: new THREE.Vector4(0.001, width / height, 1, 0) }, uRes: { value: new THREE.Vector2(width, height) },
    tSurf: { value: tSurf }, tSurf2: { value: tSurf2 }, tCloud: { value: tCloud }, tNoise: { value: tNoise }, tRing: { value: tRing }, tBands: { value: tBands }, tMoon0: { value: tMoons[0] ?? tSurf }, tMoon1: { value: tMoons[1] ?? tMoons[0] ?? tSurf },
    uPal: { value: PAL_KEYS.map((k) => V3(R.palette[k])) },
    uTauR: { value: V3(A ? A.rayleigh : [0, 0, 0]) }, uTauO: { value: V3(A ? A.ozone : [0, 0, 0]) }, uTauMs: { value: V3(A ? A.mieColor.map((c) => c * A.mie) : [0, 0, 0]) }, uTauMe: { value: A ? A.mie * 1.1 : 0 },
    uAtmo: { value: new THREE.Vector4(HR, HM, 1 + 9 * HR, A ? A.mieG : 0.76) },
    uMoonL: { value: new THREE.Vector4(0, 1, 0, 0) },
    uNight: { value: new THREE.Vector3(0.0019, 0.0026, 0.0042).multiplyScalar(night) }, uCityCol: { value: new THREE.Vector3(1, 0.62, 0.27) }, uSkyAmb: { value: V3(skyAmb) },
    uTerr: { value: new THREE.Vector4(T.freq * Math.pow(2.02, OCT), 0.5 * Math.pow(T.gain, OCT), T.gain, 0.011 * relief) },
    uClim: { value: new THREE.Vector4(R.climate.snow, R.climate.lapse, 0.02, (Math.PI / 2) / Q.cube) }, uOff: { value: V3(T.offset) },
    uCloud: { value: new THREE.Vector4(1 + 0.0004 * CH, 1 + 0.0026 * CH, 24 * R.clouds.density, 0.7) },
    uCloudB: { value: new THREE.Vector4(0, R.clouds.shear, 1 + 0.0032 * CH, R.clouds.cirrus) },
    uCity: { value: new THREE.Vector4(1.6 * R.cities, 85, 0, 0) },
    uOutK: outputDensity,
    uAur: { value: new THREE.Vector4(1 + AUR0, 1 + AUR1, Math.cos(21 * RAD), 0.03) }, uAurB: { value: new THREE.Vector4(R.aurora * 0.06, 0, 0, 0) },
    uMoon: { value: [new THREE.Vector4(0, 0, 1e6, 0.1), new THREE.Vector4(0, 0, 1e6, 0.1)] }, uMoonRot: { value: [new THREE.Matrix3(), new THREE.Matrix3()] },
    uMoonCol: { value: [0, 1].map((i) => { const m = R.moons[i], c = m ? lin(m.color) : [0, 0, 0]; return new THREE.Vector4(c[0] * 0.42, c[1] * 0.42, c[2] * 0.42, 1.1 * (m?.relief ?? 1)); }) },
    uRing: { value: new THREE.Vector4(R.rings?.inner ?? 2, R.rings?.outer ?? 3, 2.2 * (R.rings?.opacity ?? 1), 0.9 * (R.rings?.brightness ?? 1)) },
    uSky: { value: new THREE.Vector4(milky, 60, flare, 0.02 * airglow) },
    uSunScr: { value: new THREE.Vector3() }, uSunVis: { value: new THREE.Vector3(1, 1, 1) },
    uNoiseMean: { value: new THREE.Vector4(...tNoise.userData.mean) }, uSil: { value: gas ? 0 : 0.0022 * relief }, uLightning: { value: 0.22 * lightning }, uGas: { value: new THREE.Vector4(0, 0.85, 0, 0) }, uSpot: { value: V3(hueShift(lin(['#a9553d', '#c9a15a', '#e8eef8', '#f2fbfb'][Math.floor(R.gas.hue * 4) % 4]), R.hue)) },
  };
  const defines = { ATMO_STEPS: Q.atmo, CLOUD_STEPS: Math.max(1, Q.clouds), AURORA_SHEETS: Q.aurora, AURORA_STEPS: 12 + 8 * Q.aurora * Q.aurora, DETAIL: Q.detail, MILKY: Q.milky, MOONS: R.moons.length, NOISE_SIZE: `${Q.noise}.0`, MOON_SIZE: `${Q.moon}.0` };
  if (A) defines.ATMO = 1; if (hasClouds) defines.CLOUDS = 1; if (R.rings) defines.RINGS = 1; if (gas) defines.GAS = 1; if (R.aurora > 0 && Q.aurora > 0) defines.AURORA = 1;
  const material = new THREE.ShaderMaterial({ vertexShader: FRAME_VERT, fragmentShader: FRAME_FRAG, uniforms: U, defines, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false; mesh.renderOrder = -1000; scene.add(mesh);

  // Yıldızlar: gerçek noktalar. Her biri alt piksel konumunda küçük bir Gauss lekesi olarak çizilir; kamera dönerken kırpışmaz.
  const galQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(stars?.tilt ?? [62, 20, 35]).map((d) => d * RAD)));
  U.uGal.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(galQ.clone().invert()));
  let points = null;
  if (stars !== false) {
    const count = stars.count ?? Q.stars, cat = starCatalog({ seed: stars.seed ?? R.seed, count }), pos = new Float32Array(count * 3), att = new Float32Array(count * 4), v = new THREE.Vector3();
    for (let i = 0; i < count; i++) { v.set(cat[i * 7], cat[i * 7 + 1], cat[i * 7 + 2]).applyQuaternion(galQ); pos.set([v.x, v.y, v.z], i * 3); att.set([cat[i * 7 + 4], cat[i * 7 + 5], cat[i * 7 + 6], cat[i * 7 + 3]], i * 4); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aStar', new THREE.BufferAttribute(att, 4));
    points = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, uniforms: { uStar: { value: new THREE.Vector4(height / 1080, 1, 0, 0) } }, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    points.frustumCulled = false; points.renderOrder = -1001; scene.add(points); disposables.push(geo, points.material);
  }

  // ── Çerçeveler: gök (dünya eksenleri) ↔ gezegenin kendi ekseni ──
  const axisN = axis ? V3(axis).normalize() : new THREE.Vector3(Math.sin(tilt * RAD), Math.cos(tilt * RAD), 0);
  const tiltQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axisN), spinQ = new THREE.Quaternion(), rotQ = new THREE.Quaternion(), m4 = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0);
  U.uAxis.value.copy(axisN);
  U.uMag.value.setFromMatrix4(m4.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(R.magneticPole), Y)));
  const spinAt = (time) => spin * RAD + (day ? (time / day) * TAU : 0);
  const frame = (angle) => rotQ.copy(tiltQ).multiply(spinQ.setFromAxisAngle(Y, angle));
  const sunDir = V3(sun).normalize(), camP = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3();
  const moonAt = (i, time, override) => {
    const m = R.moons[i];
    if (override) return tmp.set(override[0], override[1], override[2]);
    const p = moonPosition(m, time); return tmp.set(p[0], p[1], p[2]).applyQuaternion(tiltQ);
  };

  /** Güneşin kameradan görünen payı ve rengi: [r, g, b]. Ufkun ardından çıkarken kızıl, yükseldikçe beyaz. Saf. */
  const sunVisibility = (camera, sunOpt = null) => {
    const s = sunOpt ? tmp3.set(sunOpt[0], sunOpt[1], sunOpt[2]).normalize() : sunDir;
    camP.copy(camera.position).sub(center).divideScalar(radius);
    const r = camP.length(), mu = camP.dot(s) / r, out = [0, 0, 0], alpha = 0.00465;
    // Güneş diskinin beş yüksekliğinde geçirgenlik: disk ufukta dilim dilim belirir.
    for (let k = 0; k < 5; k++) {
      const ang = Math.acos(clamp(mu, -1, 1)) + ((k - 2) / 2) * alpha * 0.9, t = sunTransmittance(Math.cos(ang), r - 1, A);
      for (let c = 0; c < 3; c++) out[c] += t[c] / 5;
    }
    return out;
  };

  /**
   * Ölçülen ışığa göre pozlama. Kadrajdaki ışınlar gezegenin gündüz yüzüne, gece yüzüne ya da boşluğa düşer; ortalama parlaklıktan
   * pozlama çıkar. Saf: yalnızca kameraya ve güneşe bakar. Zaman içinde yumuşatmak için birkaç anın ortalamasını alın.
   */
  const exposure = (camera, { key = 0.23, min = 0.75, max = 16, sun: sunOpt = null, sunWeight = 0.06 } = {}) => {
    const s = sunOpt ? tmp3.set(sunOpt[0], sunOpt[1], sunOpt[2]).normalize().clone() : sunDir;
    camera.updateMatrixWorld(); camera.updateProjectionMatrix?.();
    const o = camP.copy(camera.position).sub(center).divideScalar(radius).clone();
    let sum = 0, wsum = 0, peak = 0;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 11; i++) {
      const x = ((i + 0.5) / 11) * 2 - 1, y = ((j + 0.5) / 7) * 2 - 1, w = 1 - 0.45 * (x * x + y * y) / 2;
      const d = tmp.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
      const b = o.dot(d), d2 = o.lengthSq() - b * b; let L = 0;
      if (b < 0 && d2 < 1) { const t = -b - Math.sqrt(1 - d2), mu = tmp2.copy(o).addScaledVector(d, t).dot(s); L = 0.34 * sstep(-0.08, 0.6, mu) + 0.002; }
      else if (b < 0 && d2 < 1.03 * 1.03 && A) { const mu = tmp2.copy(o).addScaledVector(d, -b).normalize().dot(s); L = 0.12 * sstep(-0.15, 0.3, mu); }
      sum += L * w; wsum += w; if (L > peak) peak = L;
    }
    // Kadrajdaki (ya da hemen dışındaki) güneş: parlaması ölçümü doldurur.
    const v = sunVisibility(camera, sunOpt), fwd = tmp.set(0, 0, -1).transformDirection(camera.matrixWorld).dot(s);
    const L = Math.max(sum / wsum, 0.62 * peak) + sunWeight * (v[0] + v[1] + v[2]) / 3 * sstep(0.55, 0.95, fwd);
    return clamp(key / (L + key / max), min, max);
  };

  const proj = new THREE.Vector3();
  /** Her karede, kamerayı yerleştirdikten sonra. Seçenekler: sun (yön), rotation (rad), exposure, cloudTime, auroraTime, moons ([[x, y, z]]), flare. */
  function update(time, camera, { sun: sunOpt = null, rotation = null, exposure: exp = 1, cloudTime = time, auroraTime = time, moons = null, flare: fl = flare, zonal = time, stars: starGain = 1, cities: cityGain = 1, night: nightGain = 1, airglow: glowGain = 1, moonlight = null } = {}) {
    if (sunOpt) sunDir.set(sunOpt[0], sunOpt[1], sunOpt[2]).normalize();
    camera.updateMatrixWorld(); camera.updateProjectionMatrix?.();
    U.uInvProj.value.copy(camera.projectionMatrixInverse); U.uCamWorld.value.copy(camera.matrixWorld);
    U.uCam.value.copy(camera.position).sub(center).divideScalar(radius);
    U.uSun.value.copy(sunDir);
    frame(rotation ?? spinAt(time));
    U.uRot.value.setFromMatrix4(m4.makeRotationFromQuaternion(rotQ.clone().invert()));
    const fov = camera.isPerspectiveCamera ? camera.fov : 40;
    U.uView.value.set((2 * Math.tan((fov * RAD) / 2)) / height, width / height, exp, time);
    U.uCloudB.value.x = cloudTime * R.clouds.speed; U.uAurB.value.y = auroraTime * 0.5; U.uGas.value.x = zonal * 0.012;
    for (let i = 0; i < R.moons.length; i++) {
      const p = moonAt(i, time, moons?.[i]); U.uMoon.value[i].set(p.x, p.y, p.z, R.moons[i].radius);
      // Ay gezegene kilitli: hep aynı yüzü gösterir.
      const z = tmp2.copy(p).normalize().negate(), x = tmp3.crossVectors(axisN, z).normalize(), y = new THREE.Vector3().crossVectors(z, x);
      U.uMoonRot.value[i].set(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z);
    }
    // Mercek parlaması: güneşin ekrandaki yeri ve o andaki rengi.
    proj.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    const front = proj.z < 0;
    if (front) { const tf = Math.tan((fov * RAD) / 2); const sx = proj.x / -proj.z / tf, sy = proj.y / -proj.z / tf, asp = U.uView.value.y;
      // Güneş kadrajın dışına çıktıkça parlama söner (mercek artık onu görmez).
      const off = Math.max(Math.abs(sx) / asp, Math.abs(sy)), k = clamp((1.3 - off) / 0.3, 0, 1);
      U.uSunScr.value.set(sx, sy, k * k * (3 - 2 * k)); } else U.uSunScr.value.set(0, 0, 0);
    const vis = sunVisibility(camera); U.uSunVis.value.set(vis[0] * sunCol.r, vis[1] * sunCol.g, vis[2] * sunCol.b);
    U.uSky.value.z = fl; U.uSky.value.w = 0.02 * airglow * glowGain;
    if (moonlight) { const m = new THREE.Vector3(...moonlight.from).normalize(); U.uMoonL.value.set(m.x, m.y, m.z, moonlight.level ?? 0.03); } else U.uMoonL.value.w = 0;
    if (points) points.material.uniforms.uStar.value.set(height / 1080, (stars.brightness ?? 1) * 0.04 * exp * starGain, 0, 0);
    U.uSky.value.x = milky * starGain; U.uCity.value.x = 1.6 * R.cities * cityGain; U.uNight.value.set(0.0019, 0.0026, 0.0042).multiplyScalar(night * nightGain);
  }

  /** Gezegen üzerindeki bir yerin dünya konumu: enlem ve boylam (derece), yükseklik (gezegen yarıçapı), o andaki dönüşle. */
  const toWorld = (lat, lon, altitude = 0, time = 0, rotation = null) => {
    const d = latLon(lat, lon); frame(rotation ?? spinAt(time));
    return new THREE.Vector3(d[0], d[1], d[2]).applyQuaternion(rotQ).multiplyScalar(radius * (1 + altitude)).add(center);
  };
  /** Bir dünya konumunun gezegendeki yeri: { lat, lon } (derece) ve yükseklik (gezegen yarıçapı). toWorld'ün tersi. */
  const locate = (pos, time = 0, rotation = null) => {
    frame(rotation ?? spinAt(time));
    const v = tmp.set(pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2]).sub(center).divideScalar(radius), r = v.length();
    v.applyQuaternion(rotQ.clone().invert()).divideScalar(r);
    return { lat: Math.asin(clamp(v.y, -1, 1)) / RAD, lon: Math.atan2(v.z, v.x) / RAD, altitude: r - 1 };
  };
  return {
    scene, mesh, stars: points, uniforms: U, recipe: R, quality: Q, radius, update, exposure, sunVisibility, toWorld, locate,
    moonWorld: (i, time = 0) => moonAt(i, time).clone().multiplyScalar(radius).add(center),
    heightAt: (lat, lon) => planetHeight(latLon(lat, lon), R),
    dispose() { for (const d of disposables) d.dispose(); material.dispose(); mesh.geometry.dispose(); quad.dispose(); },
  };
}
