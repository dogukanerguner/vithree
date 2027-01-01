// Dünyalar: senaryo (film.js) ile gerçekçi mekânlar arasındaki sözleşme. film() düz bir set yerine herhangi bir dünyada geçebilir:
//
//   film({ set: { preset: 'forest', seed: 'moss', time: 'dawn' }, cast, script })          // JSON'dan
//   film({ world: (ctx) => createForest({ ...ctx, seed: 4 }), cast, script })              // JavaScript'ten
//   film({ world: (ctx) => ({ scene, heightAt: (x, z) => …, update(time, camera, view) {} }), … })   // kendi dünyan
//
// Dünya sözleşmesi (yalnız `scene` ya da `group` zorunludur; hepsi dünyanın kendi biriminde ve eksenlerinde):
//   scene | group          dünyanın kendisi: ışığı, göğü ve sisi içindedir
//   heightAt(x, z)         zemin yüksekliği (yoksa düz, 0)
//   update(time, camera, view)   her karede, kamera ve oyuncular yerleştikten sonra. view: { focus: [x, y, z], shadow: { focus } }
//   origin: [x, z]         senaryodaki [0, 0] noktasının dünyadaki yeri (yoksa: orman için düz bir yer aranır, ötekilerde [0, 0])
//   unit                   bir senaryo biriminin dünyadaki uzunluğu (karakterler ~2 birim boyundadır; metre ölçekli dünyada 1)
//   seats, surfaces        mekânın oturakları (seating.js) ve üstüne eşya konan tablaları
//   obstacles              [[x, z, yarıçap, yükseklik], …] ya da { x, z, r, h, name, seat }: kameranın içine girmeyeceği, arkasında kalmayacağı şeyler (gövdeler)
//   waterLevel             su yüzeyinin yüksekliği: oyuncular bunun altındaki zemine girmez, çevresinden dolaşır
//   exposure               sabit pozlama; yoksa ölçülür. key: ölçümün hedef parlaklığı (0,1 loş … 0,2 aydınlık)
//   face                   oyuncu yüzünün hedef parlaklığı (0–1): verilirse dolgu ışığının gücü her çekimde ölçülerek bulunur (bkz. meter)
//   outline                true: oyuncular dünyada da çizgi film konturuyla ve basamaklı gölgeyle çizilir
//   fill: [renk, güç]      oyuncuların gölgede kalan yanına vuran gök ışığı (çizgi film malzemeleri ortam ışığını görmez)
//   soft: [renk, güç, sarma, diz] alçak güneşin oyuncudaki sertliği: renk 0…1 ışığı beyaza yaklaştırır, güç doğrudan (sert) ışığın payıdır; sarma (yalnız benekli
//                          olmayan dünyada: oda, sokak) verilirse kalan pay geniş bir kaynak gibi yayılır: yüzde yumuşak ana ışık, gölge yanda dolgu
//   fog                    createForest'in `uniforms` nesnesi: aynı sis oyunculara da işler (scene.fog kullanan dünyada gerekmez)
//   near, far              kameranın yakın ve uzak düzlemi
//   dispose()
import { createHome, homeDoors, homeFridges, HOME_ROOMS } from './interior.js';
import { createStreet } from './street.js';
import * as THREE from 'three';
import { createForest, forestHeight, forestCover, forestLayout } from './forest.js';
import { NOISE, DAPPLE } from './forest-parts.js';
import { createLake, lakeLand } from './lake.js';
import { createPrecipitation } from './precipitation.js';
import { createWeather } from './sets.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** Sözcük tohum → 1 … 997 arası sayı (arazi gürültüsü büyük tohumlarda duyarlığını yitirir). Sayı aynen kalır. */
export const worldSeed = (v) => { if (typeof v === 'number') return v; let h = 2166136261; for (const ch of String(v ?? 'moss')) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return ((h >>> 0) % 997) + 1; };

// ─────────────────────────────────────────── Hazır dünyalar ───────────────────────────────────────────

// Günün saati: güneş [yükseklik°, azimut°] (kamera −z'ye bakar: 180 tam karşıda, 90 sağda), sis, huzme, oyuncu dolgu ışığı, ölçüm hedefi, face: yüzün hedef parlaklığı.
const FOREST_TIME = {
  dawn: { sun: [16, 126], sunColor: '#ffca8c', fog: { mist: 0.012, falloff: 0.07, haze: 0.0006, tint: [0.48, 0.61, 0.82], tintSun: [1.05, 0.68, 0.42] }, shadow: { thin: 0.2 }, bounce: { color: '#d8a878', gain: 0.24, sky: 0.34, glow: 1.3 }, rays: { gain: 2.6, far: 170 }, dapple: { amount: 0.55, cover: 0.45, shade: 0.12 }, fill: ['#fbe9dc', 0.5], key: 0.165, face: 0.58, soft: [0.3, 0.8] },
  day: { sun: [47, 118], sunColor: '#fff0cc', fog: { mist: 0.0016, falloff: 0.05, haze: 0.0006, tint: [0.62, 0.80, 0.62], tintSun: [1.15, 1.02, 0.66] }, shadow: { thin: 0.75 }, bounce: { color: '#e2cd84', gain: 0.7, sky: 0.5, glow: 2.4 }, rays: { gain: 1.6, far: 140 }, dapple: { amount: 0.85, cover: 0.46, shade: 0.06 }, fill: ['#fff4e6', 0.4], key: 0.15, face: 0.56, soft: [0.15, 0.85] },
  dusk: { sun: [9, 236], sunColor: '#ffa566', fog: { mist: 0.008, falloff: 0.06, haze: 0.0004, tint: [0.7, 0.5, 0.42] }, rays: { gain: 2.2, far: 170 }, dapple: { amount: 0.4, cover: 0.42, shade: 0.15 }, fill: ['#efdcdc', 0.46], key: 0.14, face: 0.54, soft: [0.45, 0.6] },
  night: { sun: [34, 142], sunColor: '#a9c2ff', sky: { rayleigh: 0.25, mie: 0.0006, disc: 0 }, clouds: 0, fog: { mist: 0.006, falloff: 0.06, tint: [0.25, 0.32, 0.5] }, rays: { gain: 0.7, far: 150 }, dapple: { amount: 0.5, cover: 0.45, shade: 0.15 }, fill: ['#ece2ea', 0.34], key: 0.066, face: 0.36, motes: 0, soft: [0.2, 0.9] },
};
export const WORLD_TIMES = Object.keys(FOREST_TIME);

/** Oyuncu yolları ve kamera yerlerinden, çevresi ağaçlı, düz ve kuru bir sahne yeri arar: [x, z]. Saf. */
function findGlade(seed, reach) {
  const H = (x, z) => forestHeight(x, z, seed), list = [];
  for (let k = 0; k < 260; k++) {
    const a = k * 2.39996, r = 13 * Math.sqrt(k), x = Math.cos(a) * r, z = Math.sin(a) * r, y = H(x, z);
    let lo = y, hi = y, wood = 0;
    for (let i = 0; i < 8; i++) {
      const c = Math.cos(i * 0.785), s = Math.sin(i * 0.785), h = H(x + c * reach, z + s * reach);
      lo = Math.min(lo, h, H(x + c * reach * 0.5, z + s * reach * 0.5)); hi = Math.max(hi, h);
      wood += forestCover(x + c * (reach + 12), z + s * (reach + 12), { seed }) / 8;
    }
    if (lo < 1.8) continue; // su kenarı
    list.push([hi - lo + 5 * (1 - wood) + r * 0.003, x, z]);
  }
  list.sort((a, b) => a[0] - b[0]);
  return list.length ? list.slice(0, 8).map(([, x, z]) => [x, z]) : [[0, 0]];
}
/** Noktaları içine alan elips [x, z, rx, rz]: kutu + pay. */
const around = (P, pad) => { const x0 = Math.min(...P.map((p) => p[0])), x1 = Math.max(...P.map((p) => p[0])), z0 = Math.min(...P.map((p) => p[1])), z1 = Math.max(...P.map((p) => p[1])); return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + pad, (z1 - z0) / 2 + pad]; };

// Gövdeler: açık gri liken yerine sıcak, koyu kabuk; dipteki yosun kalır.
const WARM_BARK = ({ part }) => (part === 'bark' ? { color: 'float g = dot(color, vec3(0.3, 0.6, 0.1)); color *= mix(vec3(0.70, 0.55, 0.42), vec3(0.9), smoothstep(0.0, 0.25, color.g / max(g, 1e-3) - 1.02));' } : null);

function forestWorld({ preset, seed, time = 'dawn', quality = 'high', at, weather, exposure, key, fill, fog = {}, rays = {}, shadow = {}, bounce = {}, sky = {}, clearings = [], sun, props, outline = false, trees, path, ...rest }, ctx) { // props: film() yerleştirir
  const T = FOREST_TIME[time];
  if (!T) throw new Error(`Set "forest": unknown time "${time}" (known: ${WORLD_TIMES.join(', ')})`);
  const n = worldSeed(seed), { fill: tFill, key: tKey, face, soft, ...TT } = T, sunAt = sun ?? T.sun;
  // Sonbahar ve bahar geniş yapraklı ormanın mevsimidir: kızıl, turuncu taçlar; taze yaprak ve çiçek. trees yazılırsa o geçerlidir. Patika tohuma bağlıdır (path: true | false).
  const mix = trees ?? (['autumn', 'spring'].includes([].concat(rest.season).at(-1)) || ['autumn', 'spring'].includes([].concat(rest.season)[0]) ? 'broadleaf' : 'mixed'), way = path ?? n % 5 < 3;
  // Açıklıklar: oyun alanı, kameraların durduğu yer ve güneşin içeri girdiği uzun koridor. Kalan her yer sık orman kalır.
  const acts = ctx.stage?.actors?.length ? ctx.stage.actors : [[-4, 0], [4, 0]], cams = ctx.stage?.cameras ?? [];
  const local = [around(acts, 4.2), around([...cams, ...acts], 2.6), ...clearings];
  const az = sunAt[1] * RAD, len = clamp(20 / Math.tan(clamp(sunAt[0], 4, 80) * RAD), 0, 95) / 2;
  if (len > 6) local.push([Math.sin(az) * (len + 3), Math.cos(az) * (len + 3), 9, len + 4, sunAt[1]]);
  const shift = ([ox, oz]) => local.map(([x, z, ...r]) => [x + ox, z + oz, ...r]);
  // Aday yerlerden, açıklıkta kendiliğinden biten fidanların oyunculara ve kameralara en az değdiği seçilir.
  let origin = at;
  if (!origin) {
    const reach = Math.max(9, local[1][2], local[1][3]), pts = [...acts, ...cams];
    let best = Infinity;
    for (const o of findGlade(n, reach)) {
      const L = forestLayout({ seed: n, inner: Math.hypot(...o) + 30, radius: 0, spacing: quality === 'draft' ? Math.max(rest.spacing ?? 0, 7.5) : rest.spacing, clearings: shift(o), trees: mix }), D = L.data;
      let c = 0;
      for (let i = 0; i < L.count; i++) { const x = D[i * 8] - o[0], z = D[i * 8 + 2] - o[1]; if (Math.abs(x) < reach + 6 && Math.abs(z) < reach + 6) for (const p of pts) if (Math.hypot(x - p[0], z - p[1]) < 2.2) c++; }
      if (c < best) { best = c; origin = o; }
      if (!c) break;
    }
  }
  const forest = createForest({
    flora: 1, inner: Math.round(230 + Math.hypot(...origin)), onShade: WARM_BARK, ...TT, ...rest, trees: mix, path: way ? { x: origin[0] + 1.5 - (n % 4), z: origin[1] - 2.2, deg: 180 + ((n * 37) % 70) - 35, phase: (n % 63) / 10, ...(typeof way === 'object' && way) } : null, quality, renderer: ctx.renderer, width: ctx.width, height: ctx.height, seed: n, sun: sunAt, clearings: shift(origin), sky: { ...T.sky, ...sky },
    fog: { near: FOG_NEAR, ...T.fog, base: forestHeight(origin[0], origin[1], n), ...fog }, rays: { ...T.rays, ...rays }, shadow: { ...T.shadow, ...shadow }, bounce: { ...T.bounce, ...bounce },
  });
  return { ...forest, raw: forest, origin, waterLevel: 0.1, exposure, key: key ?? tKey, fill: fill ?? tFill, face: fill ? null : face, soft, fillKey: keyRatio(time, weather), keyAmbient: true, ambKnee: time === 'night' ? 0.45 * FOREST_TIME.night.face : 0, fillTint: time === 'night' && !fill ? [FOREST_TIME.night.sunColor, 0.35] : null, outline, weather, seed: n, lowSun: time !== 'night' && (weather?.type ?? weather) !== 'rain' ? sunAt : null };
}

/** Göl kıyısı (lake.js): createLake + oyuncu ışığı. [0, 0] hep kıyıdadır, göl −z yönündedir. */
function lakeWorld({ preset, seed, time = 'day', at, weather, exposure, key, fill, props, outline = false, ...rest }, ctx) {
  const n = worldSeed(seed), wet = (weather?.type ?? weather) === 'rain' ? Math.min(1, 0.7 * (weather.amount ?? 1)) : 0, lake = createLake({ rain: wet, ...(wet && RAIN(time)), ...rest, fog: { near: FOG_NEAR, ...rest.fog }, renderer: ctx.renderer, width: ctx.width, height: ctx.height, seed: n, time }), T = lake.preset;
  return { ...lake, raw: lake, origin: at ?? lake.origin, exposure, key: key ?? T.key, fill: fill ?? T.fill, face: fill ? null : T.face, soft: T.soft, fillKey: keyRatio(time, weather), keyAmbient: true, ambKnee: time === 'night' ? 0.45 * (T.face ?? 0.34) : 0, fillTint: time === 'night' && !fill ? [T.sunColor ?? '#b4c8ff', 0.25] : null, outline, weather, seed: n, lowSun: time !== 'night' && !wet ? rest.sun ?? T.sun : null };
}

// Yağmurda güneş bulutun arkasındadır: ışığı kısılır ve soğur, gök kapanır.
// Filmde oyuncular kameranın birkaç metre önünde durur: sis oraya kadar seyrelir (bkz. forest.js → fog.near), siyahlar siyah kalır; derinlik yine puslanır.
const FOG_NEAR = 14;
// Dış mekânda yönlü dolgunun oranı (aydınlık yan / gölge yan; bkz. W.update → fillKey): alçak güneşte belirgin, öğlen ölçülü, ay ışığında yumuşak. Kapalı havada
// (yağmur, kar yağışı) ışık her yönden gelir: yüz neredeyse düzdür.
const KEY_RATIO = { dawn: 2.6, day: 2.0, dusk: 3.0, night: 2.2 }, keyRatio = (time, weather) => ({ rain: 1.25, snow: 1.35 }[weather?.type ?? weather] ?? KEY_RATIO[time] ?? 2);
const RAIN = (time) => ({ clouds: 1, sunColor: { dawn: '#5f5a5c', day: '#59626c', dusk: '#5e4f4a', night: '#39435c' }[time] });

const homeWorld = ({ preset, seed, props, season, ...o }, ctx) => createHome({ ...o, seed: worldSeed(seed) }, ctx);
const streetWorld = ({ preset, seed, props, season, ...o }, ctx) => createStreet({ ...o, seed: worldSeed(seed) }, ctx);

/** Setin açılan kapıları, yaklaşık yerleriyle (yalnız `home`; kesin yerleri kurulan dünyadadır: raw.doors). Saf. */
export const worldDoors = (set) => { const o = typeof set === 'string' ? { preset: set } : set; return o?.preset === 'home' && HOME_ROOMS.includes(o.room ?? 'living') ? homeDoors(o.room ?? 'living', worldSeed(o.seed)) : []; };
/** Setin açılan buzdolabı: kapılarla aynı biçimde, kind: 'fridge'. Kurulan dünyada raw.doors'un sonundadır. Saf. */
/** Gölün su çizgisi: (x, z) → o x'te, z'den göle doğru (−z) ilk su çizgisinin z'si; göl seti değilse null. Saf: yalnız tohuma bağlıdır. */
export const worldShore = (set) => { const o = typeof set === 'string' ? { preset: set } : set; if (o?.preset !== 'lake') return null; const L = lakeLand(worldSeed(o.seed)); return (x, z) => { let a = z, b = z - 14; if (L.dist(x, a) <= 0 || L.dist(x, b) > 0) return null; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (L.dist(x, m) > 0) a = m; else b = m; } return a; }; };
export const worldFridges = (set) => { const o = typeof set === 'string' ? { preset: set } : set; return o?.preset === 'home' ? homeFridges(o.room ?? 'living', worldSeed(o.seed)) : []; };
/** Buzdolabı olan odalar. */
export const fridgeRooms = () => HOME_ROOMS.filter((r) => homeFridges(r, 1).length);
/** Kapısı olan odalar. */
export const doorRooms = () => HOME_ROOMS.filter((r) => homeDoors(r, 1).length);
const WORLDS = { forest: forestWorld, lake: lakeWorld, home: homeWorld, street: streetWorld };
export const WORLD_NAMES = Object.keys(WORLDS);

/**
 * Hazır bir dünya kurar: 'forest' | 'lake' ya da { preset, seed, time, … } (orman için createForest'in bütün seçenekleri de geçer).
 * ctx: { renderer, width, height, aspect, stage?: { actors: [[x, z], …], cameras: [[x, z], …] } } — stage, açıklığın nereye kadar
 * uzanacağını söyler (film() bunu senaryodan çıkarır). Döner: dünya sözleşmesine uyan bir nesne.
 */
export function createWorld(spec, ctx) {
  const o = typeof spec === 'string' ? { preset: spec } : spec, make = WORLDS[o?.preset];
  if (!make) throw new Error(`Unknown world "${o?.preset}" (known: ${WORLD_NAMES.join(', ')})`);
  return make(o, ctx);
}

// ─────────────────────────────────────────── Dünyayı sahneye çevirme ───────────────────────────────────────────

// Oyuncu malzemelerine eklenen gölgelendirici parçaları: dünyanın sisi, gölgede dolgu ışığı, ışıksız (yüz, göz) malzemelerin pozlama payı.
const ACTOR_FOG = /* glsl */ `
  uniform samplerCube uSkyCube; uniform vec4 uFogP, uFogL; uniform vec3 uFogTint, uFogWarm, uFogDir; uniform float uFogMax, uFogNear;
  float aSlab(float c0, float k, float base, vec3 ro, vec3 rd, float d) { float c = c0 * exp(-k * clamp(ro.y - base, -30.0, 4000.0)), e = k * rd.y * d; return c * d * (abs(e) > 1e-3 ? (1.0 - exp(-e)) / e : 1.0 - 0.5 * e); }
  vec3 aFog(vec3 col, vec3 wp) {
    vec3 rd = wp - cameraPosition; float d = length(rd); rd /= max(d, 1e-4);
    float f = 1.0 - exp(-(uFogP.x * d + aSlab(uFogP.y, uFogP.z, uFogP.w, cameraPosition, rd, d) + aSlab(uFogL.x, uFogL.y, uFogL.z, cameraPosition, rd, d)) * d / (d + uFogNear));
    return mix(col, min(textureLod(uSkyCube, normalize(vec3(rd.x, 0.04 + 0.3 * max(rd.y, 0.0), rd.z)), 3.0).rgb, vec3(uFogMax)) * mix(uFogTint, uFogWarm, smoothstep(-0.35, 0.95, dot(rd, uFogDir))), f);
  }`;
// Oyuncunun parlaklık dizi: pozlanmış renk (ekranda görünecek değer) 0,7'yi aşınca yumuşakça 1'e yaklaşır; kanalların oranı korunur. Çizgi film kırmızısı güneşte
// pembeye, beyaz robot kafası parlayan bir lekeye dönmez (film eğrisi 1'i aşan kanalı kırpar, parlama eşiği de 1'dir); gölge yan ve cel basamakları olduğu gibi kalır.
// Kendi ışığını veren parçalar (fener, ekran, ampul) dizin dışındadır: onlar parlamalıdır.
const ACTOR_KNEE = '{ vec3 aB = max(outgoingLight - totalEmissiveRadiance, vec3(0.0)); float aM = max(aB.r, max(aB.g, aB.b)); if (aM > 0.7) outgoingLight = aB * ((0.7 + 0.3 * (1.0 - exp((0.7 - aM) / 0.3))) / aM) + totalEmissiveRadiance; }';
const SUN_ON_ACTOR = `${NOISE}${DAPPLE}`.replace(/\bf(HashP?|NoiseP?|Ign|Dapple)\b/g, 'aSun$1') + /* glsl */ `
  uniform vec2 uASoft;
  vec3 aSun(vec3 c, vec3 p) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(c, l * vec3(1.05, 1.0, 0.93), uASoft.x) * uASoft.y * mix(1.0, aSunDapple(p, 1.0), 0.7); }`;
// Beneği olmayan dünyada (sokak): aynı yumuşatma, beneksiz.
// soft'un dördüncü değeri (diz; oda): pozlanmış gücü bunu aşan yönlü ışık oyuncuda sınırlanır (en çok 2,2 katına yaklaşır): güneş lekesi teni yakmaz.
// soft'un üçüncü değeri (sarma, 0…1; oda): ışığın kalan payı kaybolmaz, geniş bir kaynaktan gelir gibi yayılır (pencereye gerilmiş tül, duvardan ve yerden
// seken ışık): aydınlık yan ile gölge yan arasındaki sınır omuzdan dolanır, gölgede kalan yan da ondan pay alır (aBroad). Sıcak renk aynı kalır.
const SUN_ON_ACTOR_PLAIN = /* glsl */ `
  uniform vec4 uASoft; vec3 aKeep = vec3(0.0); float aFloor = 0.45;
  vec3 aSun(vec3 c, vec3 p) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); aKeep = mix(c, l * vec3(1.05, 1.0, 0.93), uASoft.x);
    /* diz (uASoft.w): pozlanmış gücü dizi aşan ışık (pencereden giren alçak güneş) oyuncuda yumuşakça sınırlanır ve biraz beyazlar; zayıf ana ışık olduğu gibi kalır */
    float lE = l * uAE, k0 = uASoft.w; aFloor = k0 > 0.0 ? mix(0.45, 0.1, smoothstep(k0, 2.0 * k0, lE)) : 0.45; /* güçlü ışığın (güneş) gölgesi gölge kalır; zayıf ana ışık gölge yana da dolanır */ if (k0 > 0.0 && lE > k0) { float q = (k0 + 1.2 * k0 * (1.0 - exp(-(lE - k0) / (1.2 * k0)))) / lE; aKeep = mix(aKeep, l * vec3(1.05, 1.0, 0.93), 0.4 * (1.0 - q)) * q; }
    return aKeep * uASoft.y;
  }
  vec3 aBroad(vec3 lit, float nl) {
    if (uASoft.z <= 0.0) return vec3(0.0);
    float seen = clamp(dot(lit, vec3(0.3333)) / max(dot(aKeep, vec3(0.3333)) * uASoft.y, 1e-5), 0.0, 1.0), w = clamp((nl + uASoft.z) / (1.0 + uASoft.z), 0.0, 1.0);
    return aKeep * (1.0 - uASoft.y) * w * mix(aFloor, 1.0, seen); /* tam karşıdan bakan yüzeyde toplam eskisiyle aynıdır: ışık kısılmaz, yayılır */
  }`;
const DIR_LOOP = (chunk, from = 'DirectionalLight directionalLight;', fn = 'aBroad( directLight.color, ') => { /* ışık döngüsünde RE_Direct'in ardına geniş kaynağın payı eklenir (gölge çarpıldıktan sonra) */
  const i0 = chunk.indexOf(from), call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', i1 = chunk.indexOf(call, i0);
  if (i0 < 0 || i1 < 0) return chunk;
  return `${chunk.slice(0, i1 + call.length)}
		#ifdef STANDARD
		reflectedLight.directDiffuse += ${fn}dot( geometryNormal, directLight.direction ) ) * BRDF_Lambert( material.diffuseContribution );
		#else
		reflectedLight.directDiffuse += ${fn}dot( geometryNormal, directLight.direction ) ) * BRDF_Lambert( material.diffuseColor );
		#endif${chunk.slice(i1 + call.length)}`;
};
// Lamba oyuncuda (raw.lampSoft: [sert pay, sarma, diz]; oda): çıplak bir nokta ışık başın yakınında ters kare yasasıyla küçük, yanık bir leke bırakır. Gerçek
// lambanın abajuru geniş bir kaynaktır: pozlanmış gücü dizi aşan ışık yumuşakça sınırlanır (tavanı 2,2 × diz), kalan payı yüzeyin çevresine sarılır.
const LAMP_ON_ACTOR = /* glsl */ `
  uniform vec3 uALamp; vec3 aLampKeep = vec3(0.0);
  vec3 aLamp(vec3 c) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), lE = l * uAE, k0 = uALamp.z; aLampKeep = c;
    if (k0 > 0.0 && lE > k0) aLampKeep *= (k0 + 1.2 * k0 * (1.0 - exp(-(lE - k0) / (1.2 * k0)))) / lE;
    return aLampKeep * uALamp.x;
  }
  vec3 aLampBroad(float nl) { return aLampKeep * (1.0 - uALamp.x) * clamp((nl + uALamp.y) / (1.0 + uALamp.y), 0.0, 1.0); }`;
const LAMP_LOOP = (chunk) => DIR_LOOP(chunk, 'PointLight pointLight;', 'aLampBroad( ').replaceAll('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color = aLamp( directLight.color );');
const FOG_KEYS = ['uSkyCube', 'uFogP', 'uFogL', 'uFogTint', 'uFogWarm', 'uFogDir', 'uFogMax', 'uFogNear'];
// Filmde yağış, kompozisyonlardakinden biraz iri ve sıktır: orta çekimde bir bakışta okunsun.
const FALL = { leaves: { count: 5200, size: [0.034, 0.066] }, petals: { count: 7000, size: [0.013, 0.024] }, snow: { size: [0.009, 0.026], count: 46000 } };
const DYNAMIC = THREE.DynamicDrawUsage;

/**
 * Dünya nesnesini film() için hazırlar: eksik alanları tamamlar, sahne grubunu, oyuncu ışığını, pozlamayı ve kamera engellerini kurar.
 * Senaryo uzayı ("yerel"): [0, 0] = origin, y = 0 oradaki zemin, 1 birim = `unit` dünya birimi.
 */
export function prepareWorld(raw, ctx) {
  if (!raw || !(raw.scene || raw.group)) throw new Error('film: a world must be an object with a "scene" (or a "group") — see "Worlds" in docs/api.md');
  if (raw.heightAt != null && typeof raw.heightAt !== 'function') throw new Error('film: world.heightAt must be a function (x, z) → height');
  let scene = raw.scene;
  if (!scene) { scene = new THREE.Scene(); scene.add(raw.group); }
  const H = raw.heightAt ?? (() => 0), unit = raw.unit ?? 1, trees = raw.layout?.stride === 8 ? raw.layout : null, fogU = raw.fog ?? (raw.uniforms?.uFogP ? raw.uniforms : null);
  const origin = raw.origin ?? (trees ? openSpot(H, trees) : [0, 0]), [ox, oz] = origin, y0 = H(ox, oz);
  const flat = !raw.heightAt;
  const ground = (x, z) => (flat ? 0 : (H(ox + x * unit, oz + z * unit) - y0) / unit);
  // Zeminin yönü (yerel): ±0,45 birimlik merkezî fark; adım boyunda düzleşir, ızgara kırıkları oyuncuyu sarsmaz.
  const normal = (x, z, out) => (flat ? out.set(0, 1, 0) : out.set(ground(x - 0.45, z) - ground(x + 0.45, z), 0.9, ground(x, z - 0.45) - ground(x, z + 0.45)).normalize());
  const trunks = [];
  if (trees) { const D = trees.data; for (let i = 0; i < trees.count; i++) { const x = (D[i * 8] - ox) / unit, z = (D[i * 8 + 2] - oz) / unit; if (Math.hypot(x, z) < 70 / unit) trunks.push({ x, z, r: (0.6 * D[i * 8 + 3]) / unit, h: (20 * D[i * 8 + 3]) / unit, crown: (5 * D[i * 8 + 3]) / unit }); } }
  for (const o of raw.obstacles ?? []) { // adı olan engel mobilyadır: kamera, boyu bakış çizgisinin altında kalanın üstünden görür
    const [x, z, r = 0.5, h = 1e3] = Array.isArray(o) ? o : [o.x, o.z, o.r, o.h];
    trunks.push({ x: (x - ox) / unit, z: (z - oz) / unit, r: r / unit, h: h / unit, ...(o.name && { name: o.name, seat: o.seat, gone: o.gone }) });
  }

  // Hazır ormanda çalı, fidan ve kaya oyun alanından ve kameranın önünden kaldırılır: oyuncu ve kamera noktalarının çevresi, bir de aralarındaki çizgi.
  if (trees && raw.clear && ctx.stage?.actors?.length) {
    const spots = new Map(), add = (x, z, r) => { const k = `${Math.round(x / 1.5)},${Math.round(z / 1.5)}`; if (!((spots.get(k)?.[2] ?? 0) >= r)) spots.set(k, [ox + x * unit, oz + z * unit, r * unit]); };
    const mid = [0, 1].map((i) => ctx.stage.actors.reduce((s, p) => s + p[i], 0) / ctx.stage.actors.length);
    for (const [x, z] of ctx.stage.actors) add(x, z, 2.2);
    for (const [x, z] of ctx.stage.cameras) for (let i = 0; i <= 4; i++) add(lerp(x, mid[0], i / 5), lerp(z, mid[1], i / 5), 1.8);
    // Tacı bir kamera yerinin üstüne sarkan ağaç da kalkar (yalnız gövdesinin dibi açılır, çevresindeki ot yerinde kalır).
    for (const T of trunks) if (T.crown && ctx.stage.cameras.some(([x, z]) => Math.hypot(T.x - x, T.z - z) < T.crown * 1.6)) { const X = ox + T.x * unit, Z = oz + T.z * unit; spots.set(`t${X},${Z}`, [X, Z, 0.3]); }
    for (const [x, z, r] of spots.values()) raw.clear(x, z, r);
    for (let i = trunks.length - 1; i >= 0; i--) { const T = trunks[i], X = ox + T.x * unit, Z = oz + T.z * unit; if ([...spots.values()].some(([x, z, r]) => Math.hypot(X - x, Z - z) < r)) trunks.splice(i, 1); }
  }

  const stage = new THREE.Group();
  stage.position.set(ox, y0, oz); stage.scale.setScalar(unit); stage.updateMatrixWorld(true);
  scene.add(stage);
  // Ormanda ve gölde yağış gerçek tanelerdir (precipitation.js: yaprak biçimli yapraklar, mercekte yumuşayan kar); başka dünyada setlerin sade hava katmanı.
  const wx = raw.weather ? (typeof raw.weather === 'object' ? raw.weather : { type: raw.weather }) : null, forest = raw.raw?.uniforms?.uDapple ? raw.raw : null;
  const fall = wx && forest && scene === forest.scene ? createPrecipitation({ kind: wx.type, forest, seed: raw.seed ?? 11, color: wx.color, ...FALL[wx.type], ...(wx.size && FALL[wx.type] && { size: FALL[wx.type].size.map((v) => v * wx.size) }) }) : null, weather = wx && !fall ? createWeather(raw.weather, { seed: raw.seed ?? 11 }) : null;
  if (fall) scene.add(fall);

  // Pozlama sahnenin içinde uygulanır: son çizilen tam ekran levha her pikseli E ile çarpar. Böylece başlıklar ve kartlar etkilenmez,
  // pozlaması farklı iki sahne arasındaki geçiş doğru karışır ve bloom eşiği parlayanı değil, gerçekten parlak kalanı yakalar.
  const uE = { value: 1 }, uFill = { value: new THREE.Color(0, 0, 0) }, uUnlit = { value: 1 }, uKey = { value: new THREE.Vector4(0, 0, 1, 0) }, uKeyA = { value: 0.7 }, uKeyB = { value: 0 }, keyDir = new THREE.Vector3();
  /* Gece dizi (raw.ambKnee, beyaz yüzeyin pozlanmış parlaklığı): oyuncuya gelen yönsüz ışık (gök, lamba, pişmiş ortam) bu düzeyin üstünde yumuşakça sınırlanır (en çok 1,5 katı).
     Gece sahnesi karanlık zemine göre pozlanır; açık tenli yüz o pozlamada yönsüz ışıkla gündüz gibi, dümdüz parlıyordu. Eksik kalan parlaklığı yönlü dolgu tamamlar (fillFor):
     yüz aynı hedefe çıkar ama biçimlenerek. */
  const uAmb = { value: raw.ambKnee ?? 0 }, ambKnee = (x) => (uAmb.value > 0 && x > uAmb.value ? uAmb.value * (1.5 - 0.5 * Math.exp(-(x - uAmb.value) / (0.5 * uAmb.value))) : x);
  const [fillC, fillK] = raw.fill ?? (fogU ? ['#eaf0ff', 0.45] : ['#ffffff', 0]), fill = new THREE.Color(fillC);
  /* Gece dolgusu ayın rengini taşır (raw.fillTint: [renk, pay]): yüzü hedefe çıkaran ışık beyaz kalırsa yüz mavi gecenin ortasında gün ışığındaymış gibi durur. */
  if (raw.fillTint) fill.lerp(new THREE.Color(raw.fillTint[0]), raw.fillTint[1]);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uE: { value: 1 } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform float uE; void main() { gl_FragColor = vec4(vec3(uE), 1.0); }',
  }));
  quad.frustumCulled = false; quad.renderOrder = 1e6; quad.userData.forestSkipDepth = quad.userData.noOutline = true;
  // Suyun ayna geçişinde levha çarpmaz: yansıma zaten asıl resmin içinde pozlanır, iki kez pozlanan su kararır.
  quad.onBeforeRender = () => { quad.material.uniforms.uE.value = scene.userData.mirror ? 1 : uE.value; quad.material.uniformsNeedUpdate = true; };
  scene.add(quad);

  const sunU = raw.soft && fogU?.uDapple ? { uDapple: fogU.uDapple, uSunA: fogU.uSunA, uSunB: fogU.uSunB, uASoft: { value: new THREE.Vector2(raw.soft[0], raw.soft[1]) } } : raw.soft ? { uASoft: { value: new THREE.Vector4(raw.soft[0], raw.soft[1], raw.soft[2] ?? 0, raw.soft[3] ?? 0) } } : null, plainSun = !!sunU && !sunU.uDapple, lampU = raw.lampSoft ? { uALamp: { value: new THREE.Vector3(...raw.lampSoft) } } : null, done = new Map();
  const patch = (m, inst) => {
    if (m.isPointsMaterial || m.isSpriteMaterial) { m.userData.unlitColor = m.color.clone(); done.set(m, m); return m; }
    if (m.isShaderMaterial) { // kontur kabuğu: kurulum boyunca setler arasında paylaşılır, bu yüzden kopyası boyanır
      if (!fogU || !m.uniforms.uThickness) return m;
      const k = m.clone();
      for (const u of FOG_KEYS) k.uniforms[u] = fogU[u];
      k.vertexShader = k.vertexShader.replace('void main() {', 'varying vec3 vAW;\nvoid main() {\n vAW = (modelMatrix * vec4(position, 1.0)).xyz;');
      k.fragmentShader = `varying vec3 vAW;${ACTOR_FOG}${k.fragmentShader.replace('gl_FragColor = vec4(uColor, 1.0);', 'gl_FragColor = vec4(aFog(uColor, vAW), 1.0);')}`;
      return k;
    }
    const lit = !m.isMeshBasicMaterial, fog = fogU && !inst, prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.() ?? '';
    m.onBeforeCompile = (sh, r) => {
      prev?.call(m, sh, r);
      Object.assign(sh.uniforms, { uAFill: uFill, uAUnlit: uUnlit, uAE: uE, uAKey: uKey, uAKeyA: uKeyA, uAKeyB: uKeyB, uAAmb: uAmb });
      if (fog) for (const u of FOG_KEYS) sh.uniforms[u] = fogU[u];
      if (fog) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAW;').replace('#include <project_vertex>', '#include <project_vertex>\nvAW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      if (lit && lampU) { /* güneşin yamasından önce: o da aynı parçayı açar */
        Object.assign(sh.uniforms, lampU);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', LAMP_LOOP(THREE.ShaderChunk.lights_fragment_begin)).replace('#include <common>', `#include <common>\n${LAMP_ON_ACTOR}`);
      }
      if (lit && sunU) {
        if (plainSun && !fog) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAW;').replace('#include <project_vertex>', '#include <project_vertex>\nvAW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        Object.assign(sh.uniforms, sunU);
        { const I = '#include <lights_fragment_begin>', has = sh.fragmentShader.includes(I), body = has ? THREE.ShaderChunk.lights_fragment_begin : null; if (has) sh.fragmentShader = sh.fragmentShader.replace(I, plainSun ? DIR_LOOP(body) : body); else if (plainSun) { const i0 = sh.fragmentShader.indexOf('DirectionalLight directionalLight;'); if (i0 >= 0) sh.fragmentShader = sh.fragmentShader.slice(0, i0) + DIR_LOOP(sh.fragmentShader.slice(i0)); } }
        sh.fragmentShader = sh.fragmentShader
          .replaceAll('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color = aSun(directLight.color, vAW);')
          .replace('#include <common>', `#include <common>\n${plainSun ? SUN_ON_ACTOR_PLAIN : SUN_ON_ACTOR}`);
      }
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uAFill; uniform vec4 uAKey; uniform float uAUnlit, uAE, uAKeyA, uAKeyB, uAAmb;${fog ? `varying vec3 vAW;${ACTOR_FOG}` : lit && plainSun ? 'varying vec3 vAW;' : ''}`)
        // Işıklı malzemede ışık önce pozlanır, sonra dolgu eklenir; tenin parlaklık sınırı (person-mat.js) ekranda görünecek değere uygulansın. Pozlama sonda geri alınır (levha çarpar).
        .replace(lit ? /vec3 (totalDiffuse|outgoingLight) = reflectedLight/ : /$^/, `float aKeyS = uAKey.w > 0.0 ? uAKeyA + uAKey.w * clamp((dot(normal, uAKey.xyz) + 0.35) / 1.35, 0.0, 1.0) : 0.81; reflectedLight.directDiffuse *= uAE; reflectedLight.indirectDiffuse *= uAE * mix(1.0, aKeyS / 0.81, uAKeyB); if (uAAmb > 0.0) { float aIr = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)) / max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * RECIPROCAL_PI, 0.012); if (aIr > uAAmb * PI) reflectedLight.indirectDiffuse *= uAAmb * PI * (1.5 - 0.5 * exp(-(aIr - uAAmb * PI) / (0.5 * uAAmb * PI))) / aIr; } reflectedLight.directSpecular *= uAE; reflectedLight.indirectSpecular *= uAE; totalEmissiveRadiance *= uAE;
reflectedLight.indirectDiffuse += diffuseColor.rgb * uAFill * (uAKey.w > 0.0 ? aKeyS + 0.08 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) : 0.70 + 0.14 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + 0.20 * dot(normal, vec3(-0.48, 0.36, 0.80)));\nvec3 $1 = reflectedLight`)
        .replace('#include <opaque_fragment>', `${lit ? ACTOR_KNEE + ' outgoingLight /= uAE;' : 'outgoingLight *= uAUnlit;'}\n#include <opaque_fragment>`)
        .replace('#include <tonemapping_fragment>', `${fog ? 'gl_FragColor.rgb = aFog(gl_FragColor.rgb, vAW);' : ''}\n#include <tonemapping_fragment>`);
    };
    m.customProgramCacheKey = () => `${prevKey}|vithree-actor6|${lit}|${!!fog}${sunU ? (plainSun ? '|sun0k' : '|sun') : ''}${lampU ? '|lamp' : ''}`;
    m.needsUpdate = true;
    return m;
  };
  const dress = (root) => { root.traverse((o) => {
    for (const l of raw.crewLayers ?? []) o.layers.enable(l); // yalnız oyuncuların düştüğü gölge haritaları (bkz. interior.js)
    if (!o.material) return;
    const one = (m) => { if (!done.has(m)) { const k = patch(m, o.isInstancedMesh); done.set(m, k); done.set(k, k); } return done.get(m); };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
  }); return root; };
  // Oyuncuya düşen güneş: ormanın benekleri (yüzde daha yumuşak ve silik) ve alçak güneşin sertliğini alan pay.
  if (weather) { weather.mesh.position.z = -5; stage.add(dress(weather.mesh)); } // tanelerin kutusu geriye alınır: merceğin dibinde iri taneler uçuşmasın

  // Orman altı oyuncuların üstüne çıkmasın: oyun alanında ot kısalır, eğrelti ve taş kalkar; kameranın önündeki şerit de açılır.
  // createForest bitkileri her karede örnek (instance) olarak dizer; çizimden hemen önce o matrisler ölçeklenir.
  const zone = { actors: [], cameras: [] };
  let plants = null;
  const trample = () => {
    if (!trees || !zone.actors.length) return;
    plants ??= scene.children.filter((o) => { if (!o.isInstancedMesh || o.userData.twin || o.instanceMatrix.usage !== DYNAMIC) return false; o.geometry.computeBoundingBox(); o.userData.tall = o.geometry.boundingBox.max.y; o.userData.stone = o.geometry.boundingBox.min.y < -0.2; return o.userData.tall < 5; });
    const [ax, az, rx, rz] = around(zone.actors, 1.6), [bx, bz, qx, qz] = around([...zone.actors, ...zone.cameras], 0.8);
    for (const m of plants) {
      const A = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const k = i * 16, x = (A[k + 12] - ox) / unit, z = (A[k + 14] - oz) / unit, d = Math.min(Math.hypot((x - ax) / rx, (z - az) / rz), Math.hypot((x - bx) / qx, (z - bz) / qz) + 0.12);
        if (d > 1.5) continue;
        const h = Math.hypot(A[k + 4], A[k + 5], A[k + 6]) * m.userData.tall, want = lerp(raw.dist ? 0.26 : 0.16, 1.6, ss(0.85, 1.5, d)), s = Math.min(1, want / Math.max(h, 1e-3)) * ((h > 0.9 && d < 1 && !raw.dist) || (m.userData.stone && d < 1.2) ? 0 : 1);
        // Boy kısalır, en daha az daralır: çiğnenmiş çim seyrelip çıplak toprak bırakmaz.
        if (s < 1) { const w = raw.dist ? Math.sqrt(s) : s; for (let j = 0; j < 12; j++) A[k + j] *= j >> 2 === 1 ? s : w; }
      }
    }
  };

  // Temas gölgesi: gölgede duran oyuncu da yere bassın diye ayağının altında yumuşak bir koyuluk. Yerden yükselince (zıplama) söner.
  let blobMat = null;
  const contact = (r) => {
    if (!blobMat) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: '#04060a', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobMat.clone());
    m.scale.set(r * 1.5, 1, r * 1.5); m.position.y = 0.04; m.renderOrder = 2; m.userData.noOutline = true;
    return m;
  };
  const upV = new THREE.Vector3(), quat = (x, z) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal(x, z, upV));
  let metered = false; /* pozlama ölçülüp konduysa doğru: tam 1,0 çıkan ölçüm de bildirilir (gök tavanı, cam parlaklığı ona göre kurulur) */
  const focus = new THREE.Vector3(), setE = (E, k = fillK, real = true) => { metered = real; uE.value = E; uUnlit.value = 0.82 / E; uFill.value.copy(fill).multiplyScalar(k); for (const m of done.values()) if (m.userData.unlitColor) m.color.copy(m.userData.unlitColor).multiplyScalar(0.82 / E); };
  let sunLight = raw.sun?.isLight ? raw.sun : null;
  if (!sunLight) scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sunLight ??= o; });
  // Işık küresi: oyuncunun başının yerine konan beyaz, mat bir top. Ona düşen ışık (güneş, gök, gölge) yüzün ne kadar aydınlık çıkacağını söyler.
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, envMapIntensity: 0.4 })), ballCam = new THREE.PerspectiveCamera(30, 1, 0.01 * unit, 50 * unit);
  ball.visible = false; ball.castShadow = false; ball.receiveShadow = true; ball.userData.noOutline = true; if (raw.face != null) stage.add(sunU && !(raw.soft?.[2] > 0) ? dress(ball) : ball); /* gece dizi küreye uygulanmaz: ölçüm doğrusal kalır, diz fillFor'da hesaba katılır */ /* sarma varken küre sert ışığı ölçer: pozlama ve dolgu yayılmadan önceki gibi kalır, yayılan pay yüzü yalnızca açar */
  const W = {
    raw, rest: raw.surfaces ? (x, z) => raw.surfaces.reduce((y, s) => { const dx = ox + x * unit - s.x, dz = oz + z * unit - s.z, c = Math.cos(s.yaw), q = Math.sin(s.yaw); return Math.abs(dx * c - dz * q) < s.w / 2 && Math.abs(dx * q + dz * c) < s.d / 2 ? Math.max(y, s.y / unit) : y; }, ground(x, z)) : null, scene, stage, unit, origin, flat, ground, normal, wet: raw.waterLevel != null && !flat ? (x, z) => H(ox + x * unit, oz + z * unit) < raw.waterLevel : null, quat, trunks, contact, dress, trample, zone, near: raw.near ?? 0.25 * unit, far: raw.far ?? (trees ? 40000 : 1000 * Math.max(1, unit)),
    exposure: raw.exposure ?? null, key: raw.key ?? 0.15, setExposure: setE,
    /** Güneşin yeri (yerel): { az: yön açısı (atan2(x, z)), el: yükseklik }, radyan. Güneşi görünmeyen dünyada (gece, yağmur, iç mekân) null. */
    sunAt: () => (Array.isArray(raw.lowSun) ? { az: raw.lowSun[1] * RAD, el: raw.lowSun[0] * RAD } : null),
    /** Yerel nokta → dünya (yerinde). */
    toWorld: (v) => v.multiplyScalar(unit).add(stage.position),
    toLocal: (v) => v.sub(stage.position).multiplyScalar(1 / unit),
    /** Kare: kamera ve oyuncular yerleştikten sonra. at: kadrajın baktığı yer (yerel). */
    update(time, camera, at) {
      weather?.update(time);
      stage.updateMatrixWorld(true);
      W.toWorld(focus.set(at.x, ground(at.x, at.z), at.z));
      const f = [focus.x, focus.y, focus.z];
      if (fall) { const d = Math.max(1.5, camera.position.distanceTo(focus)); fall.update(time, camera, { amount: Math.min(1, 0.7 * (wx.amount ?? 1)), focus: d, near: d < 4 || !wx.type.match(/leaves|petals/) ? [0.85 * d, 0.4] : [Math.min(3, 0.4 * d), 0.6] }); }
      let lap = null; if (at.lap) { W.toWorld(focus.set(at.lap[0], 0, at.lap[1])); lap = [focus.x, focus.z, at.lap[2], at.lap[3]]; } // gölden içenin ağzı: sahne → dünya
      keyDir.set(0, 0, 0); raw.update?.(time, camera, { focus: f, shadow: { focus: f }, naps: at.naps, doors: at.doors, brollies: at.brollies, lap, exposure: metered ? uE.value : null, fillDir: keyDir }); // null: pozlama daha ölçülmedi
      // Yönlü dolgu (raw.fillKey: aydınlık yan / gölge yan oranı; oda): dünya, kameranın yanındaki yumuşak ana ışığın yönünü fillDir'e yazar. Dolgunun yüzdeki
      // ortalaması eskisiyle aynı kalır (0,81): yüz kararmaz, yalnızca bir yanı öbüründen aydınlık olur. Pozlamadan bağımsızdır (dolgu pozlanmış ışığa eklenir).
      /* Dünya yön yazmadıysa (dış mekân) kaynak güneştir (gece ay): yumuşak ana ışık onun yanında, kamera ekseninden 29°–52° açıkta, en çok 34° yukarıda durur. Güneşi olmayan ya da tepede duran dünyada kameranın solundadır. */
      let back = 0;
      if (raw.fillKey > 1 && keyDir.lengthSq() === 0) {
        if (sunLight) keyDir.copy(sunLight.position).sub(sunLight.target.position);
        const cx = camera.position.x - f[0], cz = camera.position.z - f[2], ac = Math.atan2(cx, cz), flat = Math.hypot(keyDir.x, keyDir.z), d0 = flat > 1e-4 ? Math.atan2(keyDir.x, keyDir.z) - ac : -0.7, d = Math.atan2(Math.sin(d0), Math.cos(d0)), a = ac + (d < 0 ? -1 : 1) * clamp(Math.abs(d), 0.5, 0.9) * (1 - clamp((Math.abs(d) - 2.6) / 0.54)) /* tam arkada eksene iner: kamera dönerken ışık bir yandan öbürüne sıçramaz */, y = flat > 1e-4 ? clamp(keyDir.y / Math.hypot(flat, keyDir.y), 0.3, 0.56) : 0.5, h = Math.sqrt(1 - y * y);
        keyDir.set(Math.sin(a) * h, y, Math.cos(a) * h); back = flat > 1e-4 ? clamp((Math.abs(d) - 2.0) / 0.9) : 0; /* kaynak oyuncunun arkasında (ters ışık): yüz açık gölgededir, oran %40'ına iner */
      }
      const kR = 1 + (raw.fillKey - 1) * (1 - 0.6 * back);
      if (raw.fillKey > 1 && keyDir.lengthSq() > 0) {
        camera.updateMatrixWorld(); keyDir.transformDirection(camera.matrixWorldInverse);
        let m = 0, n = 0; for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { const x = (i - 4) / 4.5, y = (j - 4) / 4.5, r = x * x + y * y; if (r < 1) { m += clamp((x * keyDir.x + y * keyDir.y + Math.sqrt(1 - r) * keyDir.z + 0.35) / 1.35, 0, 1); n++; } }
        uKeyA.value = 0.81 / (1 + (kR - 1) * m / n); uKey.value.set(keyDir.x, keyDir.y, keyDir.z, (kR - 1) * uKeyA.value);
      } else uKey.value.w = 0;
      uKeyB.value = raw.keyAmbient ? 0.65 : 0; /* dış mekânda gölgedeki yüzü dolgu değil gök ışığı aydınlatır: o da aynı yönden gelir (ortalaması değişmez), yoksa gölgede yüz dümdüz kalır */
    },
    /**
     * Otomatik pozlama: sahne küçük bir hedefe çizilir, parlaklığın logaritmik ortalaması `key`e taşınır. Parlak bölgeler (en parlak %4) ve
     * güneşin doğrudan vurduğu açık renk bir oyuncu beyaza yanmayacak biçimde üstten sınırlanır. Kurulumda, çekim başına bir kez ölçülür.
     */
    /**
     * Oyuncuya düşen ışık: { mean, peak } (pozlama 1 iken beyaz yüzeyin ortalama ve en parlak yeri). heads: baş noktaları (yerel); en aydınlığı en parlak yeri,
     * ortalamaları dolguyu belirler. raw.face yoksa null.
     */
    faceLight(renderer, camera, heads) {
      if (raw.face == null || !heads.length) return null;
      const N = 24, rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType }), px = new Float32Array(N * N * 4), target = renderer.getRenderTarget(), eye = W.toLocal(camera.position.clone()), dir = new THREE.Vector3();
      let mean = 0, peak = 0; setE(1, 0, false); ball.visible = true; uKey.value.w = 0; /* ölçüm yönsüz ışıkla yapılır: yönlü dolgu son çizilen karenin kamerasından kalmıştır, ölçü ona bağlı olmamalı (ortalaması zaten aynıdır); update her karede yeniden yazar */
      for (const h of heads) {
        dir.set(eye.x - h.x, 0, eye.z - h.z).normalize();
        ball.position.set(h.x + dir.x * 0.42, h.y, h.z + dir.z * 0.42);
        ballCam.position.copy(ball.position).addScaledVector(dir, 0.9); W.toWorld(ballCam.position); stage.updateMatrixWorld(true); ballCam.lookAt(ball.getWorldPosition(new THREE.Vector3())); ballCam.updateMatrixWorld();
        renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, ballCam); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
        const L = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot(i - N / 2 + 0.5, j - N / 2 + 0.5) < N * 0.27) { const k = (j * N + i) * 4; L.push(0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]); }
        L.sort((a, b) => a - b); mean += L.reduce((s, v) => s + v, 0) / L.length / heads.length; peak = Math.max(peak, L[Math.floor(L.length * 0.9)]);
      }
      ball.visible = false; renderer.setRenderTarget(target); rt.dispose();
      return { mean, peak };
    },
    /** Pozlama E iken yüzü hedef parlaklığa (raw.face) tamamlayan dolgu gücü. */
    fillFor: (face, E) => (face ? Math.round(clamp((raw.face - ambKnee(face.mean * E)) / 0.86, 0.06, 0.62) * 128) / 128 : fillK),
    meter(renderer, camera, face = null) {
      const w = 80, h = 45, rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType }), px = new Float32Array(w * h * 4), target = renderer.getRenderTarget();
      setE(1, fillK, false); uUnlit.value = 0.5; uKey.value.w = 0; /* bkz. faceLight: ölçüm yönsüz ışıkla */
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera);
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); renderer.setRenderTarget(target); rt.dispose();
      const L = []; let s = 0, wt = 0;
      for (let i = 0; i < w * h; i++) {
        const l = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
        if (!Number.isFinite(l)) continue;
        const k = 1 - 0.7 * clamp(Math.hypot((i % w) / w - 0.5, Math.floor(i / w) / h - 0.5) / 0.7); // orta ağırlıklı ölçüm
        L.push(l); s += Math.log(Math.max(l, 1e-4)) * k; wt += k;
      }
      L.sort((a, b) => a - b);
      const mean = Math.exp(s / Math.max(1e-6, wt)), hi = L[Math.floor(L.length * 0.96)] ?? 1, direct = sunLight ? (sunLight.intensity * (raw.soft?.[1] ?? 1) * Math.max(sunLight.color.r, sunLight.color.g, sunLight.color.b)) / Math.PI : 0.5;
      const E = Math.min(W.key / Math.max(mean, 1e-4), 1.15 / Math.max(hi, 1e-4), face ? 1.05 / Math.max(face.peak, direct * 0.62, 1e-3) : (1.12 - fillK * 0.8) / Math.max(direct, 1e-3));
      return clamp(Math.round(E * 128) / 128, 1 / 32, 6); // basamaklı: yuvarlama farkı kareleri oynatmaz
    },
  };
  setE(W.exposure ?? 1, fillK, W.exposure != null);
  return W;
}

/** Hazır bir ormanda (kendi açıklıklarıyla) sahne yeri: düz, kuru, ağaçsız ve kameranın önü açık. */
function openSpot(H, { data: D, count }) {
  const near = [];
  for (let i = 0; i < count; i++) if (Math.hypot(D[i * 8], D[i * 8 + 2]) < 260) near.push([D[i * 8], D[i * 8 + 2]]);
  let best = Infinity, at = [0, 0];
  for (let k = 0; k < 420; k++) {
    const a = k * 2.39996, r = 11 * Math.sqrt(k), x = Math.cos(a) * r, z = Math.sin(a) * r;
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of [[0, 0], [6, 0], [-6, 0], [0, 5], [0, -4], [0, 11]]) { const h = H(x + dx, z + dz); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (lo < 1.2) continue;
    let c = (hi - lo) * 1.5 + r * 0.004;
    for (const [tx, tz] of near) { const dx = Math.abs(tx - x), dz = tz - z; if (dx < 6.5 && dz > -4 && dz < 13) c += 3; }
    if (c < best) { best = c; at = [x, z]; }
  }
  return at;
}

/**
 * Bir kamera yerinin ne kadar kapalı olduğu (0: temiz). Kamera bir gövdenin içinde ya da dibindeyse, gövde kamerayla oyuncunun
 * arasına giriyorsa ya da arazi görüşü kesiyorsa ceza büyür. Saf. W: { trunks, ground }, eye ve hedefler yerel uzayda.
 */
export function viewCost(W, eye, targets) {
  let c = 0;
  const reach = Math.max(4, ...targets.map((p) => Math.hypot(p.x - eye.x, p.z - eye.z))) + 3;
  // Grubun kapladığı açı: içine giren yakın gövde kimseyi örtmese bile kadrajı böler.
  const mx = targets.reduce((s, p) => s + p.x, 0) / targets.length - eye.x, mz = targets.reduce((s, p) => s + p.z, 0) / targets.length - eye.z, side = (x, z) => Math.atan2(mx * z - mz * x, mx * x + mz * z);
  const span = targets.map((p) => side(p.x - eye.x, p.z - eye.z)), a0 = Math.min(...span) - 0.1, a1 = Math.max(...span) + 0.1, front = Math.min(...targets.map((p) => Math.hypot(p.x - eye.x, p.z - eye.z)));
  for (const T of W.trunks) {
    if (T.gone?.(eye)) continue; // kameranın dışında kaldığı duvarın eşyası çizilmez
    const dx = T.x - eye.x, dz = T.z - eye.z, d = Math.hypot(dx, dz);
    if (T.name && d > T.r + 0.5 && targets.every((p) => { const u = clamp(d / Math.max(0.1, Math.hypot(p.x - eye.x, p.z - eye.z)), 0, 1); return T.h < lerp(eye.y, p.y + p.h * 0.5, u); })) continue;
    if (d < front * 0.85) { const a = side(dx, dz), half = Math.atan2(T.r, d); if (a + half > a0 && a - half < a1) c += 4; }
    // Yükselen kamera (yüksek çekim) ağacın tacına girmesin.
    if (T.crown && d < T.crown && eye.y > W.ground(T.x, T.z) + T.h * 0.16) c += 5 * (1 - d / T.crown);
    if (d > reach + T.r) continue;
    if (d < T.r + 0.9 && eye.y < W.ground(T.x, T.z) + T.h) c += 12 + 10 * (1 - d / (T.r + 0.9));
    for (const p of targets) {
      const ex = p.x - eye.x, ez = p.z - eye.z, l2 = ex * ex + ez * ez || 1, u = (dx * ex + dz * ez) / l2;
      if (u <= 0.02 || u >= 0.97) continue;
      const off = Math.abs(dx * ez - dz * ex) / Math.sqrt(l2), w = T.r + p.r * u + 0.12;
      if (off < w) c += 3 + 3 * (1 - off / w);
    }
  }
  for (const p of targets) for (let i = 1; i < 10; i++) {
    const u = i / 10, x = lerp(eye.x, p.x, u), z = lerp(eye.z, p.z, u), y = lerp(eye.y, p.y + p.h * 0.6, u), over = W.ground(x, z) + 0.1 - y;
    if (over > 0) c += 2 + 6 * over;
  }
  return c;
}
