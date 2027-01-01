// Hazır dekorlar. createSet('meadow' | 'night' | 'studio' | { preset, ...ayar }) → { scene, update(time) }
// Oyun alanı orijin çevresidir (yarıçap ~4); süsler bu alanın dışına ve arkasına dizilir.
import * as THREE from 'three';
import { toon, outline, restyle, skyDome, mulberry32, setToonRim } from 'vithree';
import { paintedSky, BUILDERS } from './painted.js';
import { createPattern } from './patterns.js';
import { furnish, worldPreset } from './decor.js';
import { mix } from './palettes.js';

const PRESETS = {
  meadow: {
    skyTop: [0.03, 0.17, 0.72], skyBottom: [0.42, 0.72, 0.98], glow: [0.24, 0.2, 0.13], stars: 0,
    ground: ['#4fbf4a', '#2f9a4e', '#7fd44f'], hemi: ['#dcecff', '#5f8a4a', 1.5], sun: ['#fff1d6', 2.6, [5, 10, 7]], rim: ['#9ec5ff', 0.5],
    trees: ['#ff6f9f', '#1fbfa4', '#ffa02e', '#5fc93c'], props: 1, clouds: 7, hills: '#2f8f74',
  },
  night: {
    skyTop: [0.012, 0.014, 0.08], skyBottom: [0.07, 0.03, 0.14], glow: [0.1, 0.04, 0.16], stars: 2.2,
    ground: ['#3d7f78', '#346c72', '#4d9482'], hemi: ['#b9ccff', '#3a2a6a', 1.2], sun: ['#cfe0ff', 2.2, [-5, 10, 6]], rim: ['#b48cff', 0.6],
    trees: ['#7b6bd6', '#3fa3b4', '#c264b8', '#4d8fd9'], props: 1, clouds: 0, hills: '#2f6470', moon: true, fireflies: 60,
  },
  studio: {
    skyTop: [0.95, 0.62, 0.3], skyBottom: [1.0, 0.8, 0.5], glow: [0, 0, 0], stars: 0,
    ground: ['#ffb24a', '#ffb24a', '#ffb24a'], hemi: ['#ffffff', '#ffb070', 1.6], sun: ['#ffffff', 2.3, [4, 10, 8]], rim: ['#ffd9a8', 0.4],
    trees: [], props: 0, clouds: 0, hills: null,
    backdrop: '#ffc46a', backdropTop: '#e8742c', // sonsuz fon: zemin uzakta bu renge erir, ufuk çizgisi kalmaz; fon yukarı doğru koyulaşıp doyar (düz, yıkanmış bir duvar değil)
  },
  // ── Ressam setleri: her biri kendi gökyüzü, dekoru ve çizim diliyle gelir (style → oyunculara da uygulanır).
  'starry-night': {
    sky: { kind: 'swirl', colors: ['#0f1a38', '#2c4787', '#4a6db5', '#c3d0ec', '#f7d154', '#e8944a'], sun: [0.52, 0.34] },
    ground: ['#27457a', '#1d3563', '#33568f'], hemi: ['#9fb2d9', '#1a2a5e', 1.6], sun: ['#c3d0ec', 2.2, [6, 10, 5]], rim: ['#f7d154', 0.9],
    trees: [], props: 0, clouds: 0, hills: null, build: 'starry',
    style: { steps: 4, floor: 0.36, outline: { color: '#0b1330', thickness: 0.0055 } },
  },
  'great-wave': {
    sky: { kind: 'bokashi', colors: ['#f2e8d5', '#1b4470', '#8a9bb0', '#fbf5e8', '#000000', '#000000'] },
    ground: ['#e6d7b4', '#d9c79e', '#efe2c4'], hemi: ['#fff7e6', '#d9cba8', 1.9], sun: ['#fff3dc', 1.5, [4, 10, 8]], rim: ['#ffffff', 0.15],
    trees: [], props: 0, clouds: 0, hills: null, build: 'wave',
    style: { steps: 2, floor: 0.8, outline: { color: '#2b2b2b', thickness: 0.0065 } },
  },
  composition: {
    skyTop: [1, 1, 1], skyBottom: [1, 1, 1], glow: [0, 0, 0], stars: 0, backdrop: '#f4efe6',
    ground: ['#f4efe6', '#f4efe6', '#f4efe6'], hemi: ['#ffffff', '#e9dfcc', 1.7], sun: ['#ffffff', 1.9, [4, 10, 8]], rim: ['#ffffff', 0.2],
    trees: [], props: 0, clouds: 0, hills: null, build: 'composition',
    style: { steps: 3, floor: 0.62, outline: { color: '#1d1b1a', thickness: 0.0055 } },
  },
  'gold-leaf': {
    sky: { kind: 'gold', colors: ['#14100a', '#241b10', '#e8cf6a', '#c9a227', '#000000', '#000000'] }, fog: ['#1c1710', 20, 55],
    ground: ['#1c1710', '#211a11', '#17120b'], hemi: ['#ffe6a8', '#2a1c08', 1.3], sun: ['#ffd98a', 2.4, [3, 9, 8]], rim: ['#e8cf6a', 1.0],
    trees: [], props: 0, clouds: 0, hills: null, build: 'gold',
    style: { steps: 3, floor: 0.4, outline: { color: '#c9a227', thickness: 0.0042 } },
  },
  'water-lilies': {
    ground: ['#9cc48a', '#86b47c', '#b5d39a'], rim: ['#ffffff', 0.35],
    trees: [], props: 0, clouds: 0, hills: null, build: 'lilies', light: 'morning',
    // Aynı gölet, günün üç ayrı ışığında.
    lights: {
      morning: { sky: { kind: 'haze', colors: ['#c9b8d8', '#f6d8c3', '#f6ede6', '#f0dfa8', '#a8c8e8', '#fff1d0'], sun: [-0.35, 0.16] }, water: ['#a8b8d8', '#d9c3d6', '#f3d9c8'], hemi: ['#fbe9dc', '#8fa98a', 1.7], sun: ['#ffe3c4', 2.0, [-6, 7, 6]], fog: ['#ecd9d6', 26, 75] },
      noon: { sky: { kind: 'haze', colors: ['#6b9fd8', '#a8c8e8', '#e3eef2', '#f0dfa8', '#ffffff', '#fff8d8'], sun: [0.2, 0.55] }, water: ['#6f9fcf', '#a8c8e8', '#d9e8c9'], hemi: ['#eaf4ff', '#7fae7a', 1.45], sun: ['#fff6dc', 1.7, [3, 11, 6]], fog: ['#cfe0ea', 30, 85] },
      sunset: { sky: { kind: 'haze', colors: ['#6b5a8f', '#e08a7a', '#f2a65e', '#c96a8d', '#f6c38a', '#ffd9a0'], sun: [0.3, 0.07] }, water: ['#7a5f96', '#d9798a', '#f2a65e'], hemi: ['#ffd2b0', '#6a5a7a', 1.5], sun: ['#ffb070', 2.4, [7, 5, 3]], fog: ['#d99a8a', 24, 70] },
    },
    style: { steps: 5, floor: 0.58, outline: false },
  },
};
// 'forest', 'lake', 'home' ve 'street' gerçekçi dünyalardır: çizici (renderer) gerekir, worlds.js → createWorld kurar.
/** Bir setin çizim dili (gölge basamakları, kontur): görsel dil bir dünyada kullanılınca oyunculara uygulanır. */
export const setStyle = (set) => PRESETS[typeof set === 'string' ? set : set?.preset]?.style ?? null;
export const SET_NAMES = [...Object.keys(PRESETS), 'world', 'beach', 'forest', 'lake', 'home', 'street'];
// 'beach': deniz kıyısı — üretilen dünyanın sabitlenmiş bir hâli (kum, palmiye, deniz); kalanı tohumdan.
const DEEP = { meadow: { hemi: 0.55, sun: 0.9, shade: '#3b2f8a', tint: 0.7 }, world: { hemi: 0.55, sun: 0.9, shade: '#3b2f8a', tint: 0.7 }, beach: { hemi: 0.55, sun: 0.9, shade: '#3b2f8a', tint: 0.7, cast: 0.6 }, studio: { hemi: 0.5, sun: 0.9, shade: '#5a2f6a', tint: 0.6, cast: 0.3, pool: 1 }, night: { hemi: 0.95, sun: 1, shade: '#2a2478', tint: 0.5, cast: 2.2 /* gece zaten koyudur: gölge kara bir deliğe dönmez */ } };
const BEACH = { climate: 'sand', trees: ['palm'], horizon: 'none', houses: 0, sea: true, time: 'day', cover: ['shell', 'starfish', 'pebble', 'castle', 'tuft', 'rock', 'shell'] };

/**
 * Hava katmanı: yağmur, kar, yaprak ya da taç yaprağı. Kapalı biçim: her tanenin yeri yalnız tohumuna ve zamana bağlıdır;
 * kareler arasında durum taşınmaz. Orijin çevresinde 30 × 13 × 23 birimlik bir kutuyu doldurur (sahne alanı).
 * Döner: { type, mesh, update(time) }.
 */
export function createWeather(spec, { seed = 11 } = {}) {
  const w = typeof spec === 'object' ? spec : { type: spec }, WR = mulberry32(seed * 7 + 5);
  const KINDS = { rain: { n: 1100, fall: 15, wind: 1.6, color: '#cfe4ff' }, snow: { n: 700, fall: 1.3, wind: 0.5, color: '#ffffff', size: 0.11 }, leaves: { n: 300, fall: 1.1, wind: 1.4, color: '#e8883a', size: 0.2 }, petals: { n: 340, fall: 0.8, wind: 0.9, color: '#ff9ec2', size: 0.15 } };
  const K = KINDS[w.type];
  if (!K) throw new Error(`Set: unknown weather "${w.type}" (known: ${Object.keys(KINDS).join(', ')})`);
  const n = Math.round(K.n * (w.amount ?? 1)), wind = w.wind ?? K.wind, H = 13, X = 30, Z0 = -16, Z1 = 7;
  const seeds = Array.from({ length: n }, () => [WR() * X - X / 2, WR() * H, Z0 + WR() * (Z1 - Z0), 0.75 + WR() * 0.5, WR() * 6.28]);
  // Her tane küçük bir levha (InstancedMesh): boyutu ekran ölçeğinden bağımsız, her çözünürlükte aynı görünür.
  const SH = { rain: [0.022, 0.55], snow: [0.1, 0.1], leaves: [0.24, 0.15], petals: [0.17, 0.11] }[w.type], k = w.size ?? 1;
  const geo = w.type === 'snow' ? new THREE.CircleGeometry(0.5, 10) : w.type === 'rain' ? new THREE.PlaneGeometry(1, 1) : new THREE.CircleGeometry(0.5, 8);
  const obj = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: w.color ?? K.color, transparent: true, opacity: w.type === 'rain' ? 0.5 : 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: w.type !== 'snow' }), n);
  if (w.type === 'leaves') { const cs = ['#e8883a', '#d9552f', '#f0b93a', '#b8672a'].map((c) => new THREE.Color(c)); for (let i = 0; i < n; i++) obj.setColorAt(i, w.color ? new THREE.Color(w.color) : cs[i % 4]); obj.material.color.set('#ffffff'); }
  obj.frustumCulled = false; obj.userData.noOutline = true; obj.castShadow = false;
  const M = new THREE.Object3D(), slant = Math.atan2(wind, K.fall);
  return {
    type: w.type, mesh: obj,
    update(time) {
      seeds.forEach(([x0, y0, z, sp, ph], i) => {
        const y = H - ((y0 + time * K.fall * sp) % H), sway = w.type === 'rain' ? 0 : Math.sin(time * (0.8 + sp) + ph) * (w.type === 'snow' ? 0.25 : 0.6);
        const x = ((x0 + time * wind * sp + sway + X * 100.5) % X) - X / 2;
        M.position.set(x, y, z);
        if (w.type === 'rain') M.rotation.set(0, 0, -slant); else if (w.type === 'snow') M.rotation.set(0, 0, 0); else M.rotation.set(time * (1.5 + sp) + ph, time * 0.9 * sp + ph * 2, ph + time * sp);
        M.scale.set(SH[0] * k * (w.type === 'rain' ? 1 : sp), SH[1] * k * sp, 1);
        M.updateMatrix(); obj.setMatrixAt(i, M.matrix);
      });
      obj.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Ateş böceği: yuvarlak, parlak bir yürek ve çevresinde yumuşak hale (PointsMaterial tek başına kare çizer: kameraya yakın böcek kare bir pul gibi duruyordu). */
function fireflyMaterial() {
  const m = new THREE.PointsMaterial({ color: new THREE.Color(3, 2.6, 0.9), size: 0.17, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_particle_fragment>', 'float fr = length(gl_PointCoord - 0.5) * 2.0; diffuseColor.a *= min(1.0, smoothstep(0.42, 0.22, fr) + 0.22 * pow(max(1.0 - fr, 0.0), 2.0));'); };
  m.customProgramCacheKey = () => 'vithree-firefly1';
  return m;
}

export function createSet(spec = 'meadow', { aspect = 16 / 9, seed = 11 } = {}) {
  const o = typeof spec === 'string' ? { preset: spec } : spec;
  if (['forest', 'lake', 'home', 'street'].includes(o.preset)) throw new Error(`"${o.preset}" is a world and needs the renderer: use it as the set of a film, or call createWorld({ preset: "${o.preset}" }, { renderer, width, height })`);
  // 'world': tohumdan üretilen dış mekân (decor.js). Her tohum başka bir iklim, saat, bitki örtüsü ve ufuk.
  const base = o.preset === 'beach' ? worldPreset(o.seed ?? seed, { ...BEACH, ...o }) : o.preset === 'world' ? worldPreset(o.seed ?? seed, o) : PRESETS[o.preset ?? 'meadow'];
  if (!base) throw new Error(`Unknown set "${o.preset}" (known: ${SET_NAMES.join(', ')})`);
  const light = o.light ?? base.light;
  if (base.lights && !base.lights[light]) throw new Error(`Set "${o.preset}": unknown light "${light}" (known: ${Object.keys(base.lights).join(', ')})`);
  const P = { ...base, ...base.lights?.[light], ...o };
  /* Üretilen dünya ve kumsal: gök tepede koyu ve doygun, zemin dolgun (bkz. DEEP). Paletini kendi veren dünya (tasarım) ve gece olduğu gibi kalır. */
  if ((o.preset === 'world' || o.preset === 'beach') && o.palette == null && o.hemi == null && (P.stars ?? 0) < 1) {
    const hsl = {}, richer = (c, ds, dl) => { const q = new THREE.Color(c); q.getHSL(hsl); return '#' + q.setHSL(hsl.h, Math.min(1, hsl.s * ds), hsl.l * dl).getHexString(); };
    P.ground = P.ground.map((c) => richer(c, 1.35, 0.84)); if (P.skyTop) P.skyTop = P.skyTop.map((v, i) => v * [0.36, 0.56, 0.95][i]); if (P.skyBottom) P.skyBottom = P.skyBottom.map((v, i) => v * [0.3, 0.6, 1][i]); if (P.glow) P.glow = P.glow.map((v) => v * 0.22); /* ufuk beyaza yanmaz: açık mavi kalır */
  }
  if (o.preset === 'world' || o.preset === 'beach') P.trees = []; // burada "trees" tür adlarıdır (decor.js), yaprak rengi değil
  // Saydam fon (film: "background": "transparent"): gök, sis, duvar, döşeme ve süs yoktur; zemin yalnız gölgeyi tutar (ShadowMaterial), oyuncular başka bir görüntünün üstüne oturur.
  if (P.transparent) Object.assign(P, { sky: null, fog: null, backdrop: null, floor: null, wall: null, furnish: null, props: 0, hills: null, clouds: 0, moon: false, fireflies: 0, build: null });
  // Sözcük tohumlar özetlenir (yoksa her sözcük 0'a düşer ve dekor hep aynı döner).
  const seedN = (v) => { if (typeof v !== 'string') return v; let h = 2166136261; for (const ch of v) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
  const rand = mulberry32(seedN(P.seed ?? seed));
  const scene = new THREE.Scene();
  /* Samanyolu: geniş çekimin gördüğü gökten (ufkun 5–20° üstü) geçer, ufka eğik iner. Yeri tohumdan; yıldız tozu (aşağıda) aynı kuşağa serpilir. */
  const mwR = mulberry32((seedN(P.seed ?? seed) ^ 0x1b873593) >>> 0), mwSide = mwR() < 0.5 ? -1 : 1, mwAz = mwSide * (0.04 + mwR() * 0.16), mwTilt = 0.55 + mwR() * 0.4, mwAt = new THREE.Vector3(Math.sin(mwAz) * Math.cos(0.2), Math.sin(0.2), -Math.cos(mwAz) * Math.cos(0.2)), mwAlong = new THREE.Vector3(mwSide * Math.cos(mwTilt), Math.sin(mwTilt), 0).addScaledVector(mwAt, -mwAt.dot(new THREE.Vector3(mwSide * Math.cos(mwTilt), Math.sin(mwTilt), 0))).normalize(), milky = (P.stars ?? 0) >= 1 && (o.preset === 'world' || o.preset === 'night' || o.preset === 'beach' || o.preset == null) ? { at: mwAt.toArray(), along: mwAlong.toArray(), strength: 1, seed: mwR() * 40 } : null;
  const sky = P.sky ? paintedSky(P.sky) : skyDome({ top: P.skyTop, bottom: P.skyBottom, glow: P.glow, glowPow: 5, stars: P.stars, milky });
  if (!P.transparent) scene.add(sky);
  if (P.fog) scene.fog = new THREE.Fog(P.fog[0], P.fog[1], P.fog[2]);
  if (P.backdrop) {
    const c = new THREE.Color(P.backdrop);
    scene.fog = new THREE.Fog(c, 10, 34);
    const ct = P.backdropTop && !P.wall && !P.floor && o.backdrop == null ? new THREE.Color(P.backdropTop) : c; scene.children[0].material.uniforms.uTop.value.set(ct.r, ct.g, ct.b); if (ct !== c) scene.fog.color.copy(c).lerp(ct, 0.352); /* ufukta kubbenin rengi (bkz. core/sky.js: smoothstep(-0.6, 0.9, 0)): zemin oraya erir, çizgi kalmaz */
    scene.children[0].material.uniforms.uBottom.value.set(c.r, c.g, c.b);
  }
  /* Işık dengesi (DEEP): çizgi film setlerinde renkler ekran rengi olarak seçilir ama kare ton eşlemeden (ACES) geçer; aydınlık yüz albedonun 1,3 katına çıkınca
     her renk beyaza doğru sıkışır (pastel) ve karede hiç koyu kalmaz. Gök ışığı kısılır ve alttan gelen payı mor-laciverde çekilir (gölge dolgun ve soğuk, alt
     yüzler koyu), güneş hafif kısılır: aydınlık yüz albedo dolayında, biçim gölgesi yarısında, düşen gölge dörtte birinde kalır. Işığını kendi veren (o.hemi:
     tasarım, ressam setleri) dokunulmaz. */
  const deep = o.hemi == null && !((o.preset === 'world' || o.preset === 'beach') && o.palette != null) && ((P.stars ?? 0) >= 1 ? DEEP.night : DEEP[o.preset ?? 'meadow']) /* paletini tasarımdan alan üretilmiş dünya zaten dolgundur: olduğu gibi kalır; gece her dünyada gece dengesi geçerlidir */, hemiL = new THREE.HemisphereLight(P.hemi[0], deep ? mix(P.hemi[1], deep.shade, deep.tint) : P.hemi[1], P.hemi[2] * (deep ? deep.hemi : 1));
  scene.add(hemiL);
  const sun = new THREE.DirectionalLight(P.sun[0], P.sun[1] * (deep && o.sun == null ? deep.sun : 1));
  sun.position.set(...P.sun[2]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(P.rim[0], P.rim[1]);
  rim.position.set(-6, 4, -8);
  scene.add(rim);
  /* Kenar ışığı (çizgi film setleri): figürün arkadan ışık alan kenarında ince parlak şerit; set renginin sıcak ya da soğuk karşıtı. Temas gölgesi: tam tepeden
     bakan, ışık vermeyen (gücü 0) bir ışığın gölge haritası zemin gölgelendiricisinde okunur; her şeyin altında yumuşak, koyu bir leke bırakır (ayak yere basar). */
  let contact = null;
  if (deep) {
    setToonRim(deep.rimColor ?? P.rim[0], deep.rimK ?? 1.0, rim.position);
    contact = new THREE.DirectionalLight('#000000', 0); contact.position.set(0, 30, 0.4); contact.castShadow = true; contact.shadow.mapSize.set(1024, 1024);
    Object.assign(contact.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 }); contact.shadow.bias = -0.0006; contact.shadow.normalBias = 0.02;
    scene.add(contact);
  }

  // Zemin: köşe renkleriyle yamalı büyük disk.
  const geo = new THREE.CircleGeometry(90, 96, 0, Math.PI * 2);
  geo.rotateX(-Math.PI / 2);
  const fine = new THREE.PlaneGeometry(60, 60, 90, 90);
  fine.rotateX(-Math.PI / 2);
  const pos = fine.attributes.position, col = new Float32Array(pos.count * 3);
  const [c1, c2, c3] = P.ground.map((c) => new THREE.Color(c)), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const n = Math.sin(x * 0.9 + 1) * Math.sin(z * 0.8 + 2) + 0.5 * Math.sin(x * 2.1 + z * 1.7);
    c.copy(n > 0.45 ? c3 : n < -0.5 ? c2 : c1);
    col.set([c.r, c.g, c.b], i * 3);
  }
  fine.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(fine, toon(0xffffff, { vertexColors: true, steps: 4, rim: false }));
  ground.receiveShadow = true;
  ground.userData.noOutline = true;
  /* Düşen gölge zeminde dolgun ve soğuk olur (mor-lacivert), gri bir leke değil: zemin düzdür, güneşin oradaki payı bilinir (uSunFlat); doğrudan ışığın o paya
     oranı gölgenin koyuluğunu verir ve gök ışığı o kadar gölge rengine çekilir. Karakterin biçim gölgesi değişmez; yalnız yere düşen gölge derinleşir. */
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, rampAt = (dir, steps, floor = 0.42) => { const d = dir.clone().normalize().y * 0.5 + 0.5; return floor + (1 - floor) * (Math.min(steps - 1, Math.floor(d * steps)) / Math.max(1, steps - 1)); };
  /* Hava perspektifi: zemin uzaklaştıkça ufkun rengine açılır ve soğur (uAirG); düz renkli bir disk yerine derinliği olan bir yer. Doku (tex) yalnız düz renkli
     doğal zeminde açıktır: desenli döşeme ve tek renk stüdyo fonu olduğu gibi kalır. */
  const natural = (!!deep || o.preset === 'world' || o.preset === 'beach') && !P.backdrop && !P.floor && !P.wall && !P.transparent && !P.sky, tex = natural ? 1 : 0, airC = new THREE.Color(...(Array.isArray(P.skyBottom) ? P.skyBottom : [0.8, 0.9, 1])).lerp(new THREE.Color(P.ground[0]), 0.35), airK = natural ? 0.42 : 0, GN = 'float gHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }\nfloat gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y); }';
  const TEX = `vec3 gw = (inverse(viewMatrix) * vec4(-vViewPosition, 1.0)).xyz; float gd = length(vViewPosition);
        if (uTexG > 0.0) { /* ince doku: iki ölçekte, basamaklı ton lekeleri (boyalı zemin); uzakta söner, kaynamaz. Yakın zemin biraz koyu ve dolgun, uzak açık */
          float gn = gNoise(gw.xz * 1.7) * 0.6 + gNoise(gw.xz * 5.3 + 7.0) * 0.4, gq = (floor(gn * 4.0) / 3.0 - 0.5) * smoothstep(34.0, 9.0, gd);
          float gk = (1.0 + 0.13 * uTexG * gq) * mix(0.9, 1.04, smoothstep(5.0, 26.0, gd)); reflectedLight.directDiffuse *= gk; reflectedLight.indirectDiffuse *= gk; }`;
  const AIR_END = `{ float ad = length(vViewPosition); outgoingLight = mix(outgoingLight, uAirG.rgb, uAirG.a * smoothstep(16.0, 80.0, ad)); }
  #include <opaque_fragment>`;
  const airOnly = (mat) => { if (!airK) return mat; mat.onBeforeCompile = (sh) => { sh.uniforms.uAirG = { value: new THREE.Vector4(airC.r, airC.g, airC.b, airK) }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uAirG;').replace('#include <opaque_fragment>', AIR_END); }; mat.customProgramCacheKey = () => 'vithree-ground-air1'; return mat; };
  const plainGround = (mat) => { if (!natural) return mat; mat.onBeforeCompile = (sh) => { sh.uniforms.uTexG = { value: tex }; sh.uniforms.uAirG = { value: new THREE.Vector4(airC.r, airC.g, airC.b, airK) }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTexG; uniform vec4 uAirG;\n' + GN).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ ' + TEX + ' }').replace('#include <opaque_fragment>', AIR_END); }; mat.customProgramCacheKey = () => 'vithree-ground-plain1'; return mat; };
  const shadeGround = (mat, steps) => { if (!deep) return plainGround(mat); const rimF = lum(rim.color) * rim.intensity * rampAt(rim.position, steps) / Math.PI, sunF = lum(sun.color) * sun.intensity * rampAt(sun.position, steps) / Math.PI, tint = new THREE.Color(deep.shade).lerp(new THREE.Color('#ffffff'), 0.25);
    mat.onBeforeCompile = (sh) => { sh.uniforms.uShadeG = { value: new THREE.Vector4(tint.r, tint.g, tint.b, deep.cast ?? 0.85) }; sh.uniforms.uFlatG = { value: new THREE.Vector2(sunF, rimF) }; sh.uniforms.uContactG = { value: deep.contact ?? 0.6 }; sh.uniforms.uPoolG = { value: deep.pool ?? 0 }; sh.uniforms.uTexG = { value: tex }; sh.uniforms.uAirG = { value: new THREE.Vector4(airC.r, airC.g, airC.b, airK) };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uShadeG; uniform vec2 uFlatG; uniform float uContactG, uPoolG, uTexG; uniform vec4 uAirG;\n' + GN).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { const vec3 GW = vec3(0.2126, 0.7152, 0.0722); float gl = max(dot(diffuseColor.rgb, GW), 1e-4), gs = 1.0 - clamp((dot(reflectedLight.directDiffuse, GW) / gl - uFlatG.y) / max(uFlatG.x, 1e-4), 0.0, 1.0);
          reflectedLight.indirectDiffuse *= mix(vec3(1.0), uShadeG.rgb * uShadeG.a, gs); }
        #if NUM_DIR_LIGHT_SHADOWS > 1
        { /* temas: tepeden bakan haritada, çevredeki dokuz noktada örtülme (yumuşak leke) */
          vec4 cc = vDirectionalShadowCoord[1]; float co = 0.0;
          for (int ci = 0; ci < 9; ci++) { float ca = float(ci) * 2.3999632, cr = ci == 0 ? 0.0 : (ci < 5 ? 0.007 : 0.016); vec4 cp = cc; cp.xy += vec2(cos(ca), sin(ca)) * cr * cc.w;
            co += getShadow(directionalShadowMap[1], directionalLightShadows[1].shadowMapSize, 1.0, directionalLightShadows[1].shadowBias, 2.0, cp); }
          co = smoothstep(0.08, 0.9, 1.0 - co / 9.0) * uContactG;
          vec3 ck = mix(vec3(1.0), uShadeG.rgb * 0.45, co); reflectedLight.directDiffuse *= ck; reflectedLight.indirectDiffuse *= ck; }
        #endif
        ${TEX}
        if (uPoolG > 0.0) { /* ışık havuzu: zemin oyunun ortasında aydınlık, uzakta ve kenarda koyu; düz tek renk fon yerine zemin ile arka plan ayrışır */
          vec3 pw = (inverse(viewMatrix) * vec4(-vViewPosition, 1.0)).xyz; float pk = mix(1.0 - 0.3 * uPoolG, 1.0 + 0.07 * uPoolG, smoothstep(15.0, 2.5, length(pw.xz * vec2(0.8, 1.25))));
          reflectedLight.directDiffuse *= pk; reflectedLight.indirectDiffuse *= pk; }`).replace('#include <opaque_fragment>', AIR_END); };
    mat.customProgramCacheKey = () => 'vithree-ground-shade5'; return mat; };
  const far = new THREE.Mesh(geo, airOnly(toon(P.ground[0], { rim: false })));
  far.position.y = -0.02;
  far.userData.noOutline = true;
  if (P.transparent) { ground.material = new THREE.ShadowMaterial({ opacity: 0.3 }); scene.add(ground); } else { shadeGround(ground.material, 4); scene.add(ground, far); }

  // Desenli zemin ve arka duvar: "floor" ve "wall" herhangi bir desen belirtimidir (bkz. patterns.js).
  if (P.floor) {
    const pat = createPattern(P.floor, { seed: P.seed ?? seed, scale: 3 });
    ground.material = shadeGround(toon('#ffffff', { map: pat.cover(60, 60, pat.spec.scale), steps: 4, rim: false }), 4);
    far.material = toon(pat.colors.bg, { rim: false });
    if (P.backdrop) scene.fog.color.set(P.wall ? pat.colors.bg : P.backdrop);
  }
  if (P.wall) {
    // Oda: arka duvar ve iki yan duvar; çapraz çekimlerde de fon kesilmez.
    const pat = createPattern(P.wall, { seed: (P.seed ?? seed) + 1, scale: 4 }), z = P.wallZ ?? -7.5, half = P.wallX ?? 20, H = 40, depth = 70;
    const ink = toon(mix(pat.colors.bg, pat.palette.ink, 0.55), { fog: false, rim: false });
    const side = (w, x, zz, ry) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, H), toon('#ffffff', { map: pat.cover(w, H, pat.spec.scale), steps: 2, fog: false, rim: false }));
      wall.position.set(x, H / 2, zz);
      wall.rotation.y = ry;
      wall.receiveShadow = true;
      // Süpürgelik: duvarla zeminin birleştiği çizgiyi toplar.
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, 0.12), ink);
      skirt.position.set(0, -H / 2 + 0.16, 0.06);
      wall.add(skirt);
      wall.userData.noOutline = skirt.userData.noOutline = true;
      scene.add(wall);
    };
    side(half * 2, 0, z, 0);
    side(depth, -half, z + depth / 2, Math.PI / 2);
    side(depth, half, z + depth / 2, -Math.PI / 2);
    scene.fog = null; // oda: sonsuz fon yok
    sky.material.uniforms.uTop?.value.set(...new THREE.Color(pat.colors.bg).toArray());
    sky.material.uniforms.uBottom?.value.set(...new THREE.Color(pat.colors.bg).toArray());
  }

  const decor = new THREE.Group();
  scene.add(decor);
  const sphere = new THREE.SphereGeometry(1, 20, 14), cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  const part = (parent, g, mat, x, y, z, sx = 1, sy = sx, sz = sx) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const M = { trunk: toon('#8a5a3c'), rock: toon('#9aa0c0'), stem: toon('#fff3dc'), cap: toon('#ff4d6d'), green: toon('#3fa873'), cloud: toon('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.25 }) };
  const leaves = P.trees.map((c) => toon(c)), petals = ['#ffffff', '#ff8fb3', '#ffd23f'].map((c) => toon(c));
  /* Sonradan eklenen koru (instancing becerisi) için bu yerin yeşili ve çizim dili: tepelerle zeminin arası. Yoksa gerçekçi bir malzeme çizgi filmin yanında koyu kalır. */
  scene.userData.wood = { color: P.hills ? mix(P.hills, P.ground[2], 0.5) : '#58a850', outline: P.style?.outline === false || P.backdrop /* sonsuz fonda kontur sise karışmaz, boş çizgi kalır */ ? null : { aspect, ...P.style?.outline } };
  const builders = {
    tree(g, k) {
      const leaf = leaves[k % leaves.length] ?? M.green;
      part(g, cyl, M.trunk, 0, 0.5, 0, 0.12, 1.0, 0.12);
      part(g, sphere, leaf, 0, 1.4, 0, 0.72);
      part(g, sphere, leaf, 0.38, 1.05, 0.1, 0.46);
      part(g, sphere, leaf, -0.35, 1.12, -0.08, 0.42);
    },
    rock(g) { part(g, sphere, M.rock, 0, 0.16, 0, 0.4, 0.26, 0.32); part(g, sphere, M.rock, 0.28, 0.1, 0.1, 0.2, 0.15, 0.2); },
    mushroom(g) { part(g, cyl, M.stem, 0, 0.16, 0, 0.09, 0.32, 0.09); part(g, sphere, M.cap, 0, 0.34, 0, 0.28, 0.2, 0.28); },
    flower(g, k) { part(g, cyl, M.green, 0, 0.14, 0, 0.02, 0.28, 0.02).userData.noOutline = true; part(g, sphere, petals[k % 3], 0, 0.3, 0, 0.09); },
    bush(g, k) { const leaf = leaves[(k + 1) % Math.max(1, leaves.length)] ?? M.green; part(g, sphere, leaf, 0, 0.3, 0, 0.5, 0.4, 0.45); part(g, sphere, leaf, 0.4, 0.22, 0.05, 0.32, 0.28, 0.3); },
  };
  let count = 0;
  const place = (type, x, z, scale = 1) => {
    const g = new THREE.Group();
    builders[type]?.(g, count++);
    g.position.set(x, 0, z);
    g.rotation.y = rand() * 6.28;
    g.scale.setScalar(scale);
    decor.add(g);
    return g;
  };
  if (P.props) {
    // Arka yay: ağaçlar; yakın halka: çiçek, mantar, taş. Kameranın durduğu ön taraf boş kalır.
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * 0.5 + (i / 15 - 0.5) * Math.PI * 1.5 + (rand() - 0.5) * 0.12, r = 6.5 + rand() * 6;
      place('tree', Math.cos(a) * r * 1.25, Math.sin(a) * r, 0.9 + rand() * 0.8);
    }
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2, r = 3.6 + rand() * 7.5, x = Math.cos(a) * r * 1.2, z = Math.sin(a) * r;
      if (z > 2.2 && Math.abs(x) < 4.5) continue;
      place(['flower', 'flower', 'flower', 'mushroom', 'rock', 'bush'][Math.floor(rand() * 6)], x, z, 0.8 + rand() * 0.7);
    }
  }
  for (const p of o.props ?? []) place(p.type, p.at[0], p.at[1], p.scale ?? 1);
  if (P.hills) {
    const hm = toon(P.hills, { rim: false });
    for (let i = 0; i < 7; i++) {
      const h = part(scene, sphere, hm, (i - 3) * 13 + (rand() - 0.5) * 5, -1.5, -30 - rand() * 12, 11 + rand() * 6, 5 + rand() * 4, 9);
      h.castShadow = false;
      h.userData.noOutline = true;
    }
    /* Atmosferik perspektif: arkada iki tepe sırası daha; her sıra ufkun rengine biraz daha yaklaşır (uzak olan açılır ve soğur), sis onlara ayrıca işlemez.
       Kendi sayı üretecini kullanır: dekorun kalanı (bulutlar, süsler) yerinden oynamaz. */
    if (deep && !P.transparent) {
      const hr = mulberry32((seedN(P.seed ?? seed) ^ 0x5bd1e995) >>> 0), air = Array.isArray(P.skyBottom) ? new THREE.Color(...P.skyBottom) : new THREE.Color(P.fog?.[0] ?? '#cfe6ff'), near = new THREE.Color(P.hills);
      for (const [mixK, z0, y0, w0, h0, n] of [[0.42, -50, -2, 17, 5.2, 6], [0.72, -72, -2.5, 24, 8.2, 5]]) {
        const fm = toon('#' + near.clone().lerp(air, mixK).getHexString(), { rim: false, fog: false, steps: 2 });
        for (let i = 0; i < n; i++) { const h = part(scene, sphere, fm, (i - (n - 1) / 2) * (w0 * 1.25) + (hr() - 0.5) * 9, y0, z0 - hr() * 8, w0 + hr() * 8, h0 + hr() * 3, 10); h.castShadow = false; h.receiveShadow = false; h.userData.noOutline = true; }
      }
    }
  }
  const built = P.build ? (typeof P.build === 'function' ? P.build : BUILDERS[P.build])({ scene, decor, part, sphere, cyl, rand, P }) : null;
  /* Derinlik katmanları (doğal çizgi film setleri): zeminde ot öbekleri ya da kum topakları (yakında sık, uzakta seyrek), ufka yakın
     soluk bulut şeritleri ve gece parlak yıldızlar. Hepsi kendi sayı üretecinden gelir: eski dekorun yeri değişmez. Karda öbek yoktur; yol ve gölet boş kalır. */
  let twinkle = null, glints = null; const farClouds = [], fgs = [], wind = { value: 0 }, v2 = new THREE.Vector2();
  const sparks = (pos, size, sd, { sky = false, glint = false } = {}) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 4));
    const m = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uH: { value: 1080 } }, transparent: !sky, depthTest: !sky, depthWrite: false, blending: THREE.AdditiveBlending, defines: glint ? { GLINT: 1 } : {},
      vertexShader: `attribute float aSize; attribute vec4 aSeed; uniform float uTime, uH; varying vec3 vC; varying float vX;
        void main() { float w = sin(uTime * aSeed.y + aSeed.x);
          #ifdef GLINT
            float b = aSeed.z * pow(max(w, 0.0), 10.0);
          #else
            float b = aSeed.z * (0.66 + 0.34 * w);
          #endif
          vC = b * vec3(0.75 + 0.25 * aSeed.w, 0.86, 1.0 - 0.25 * aSeed.w); vX = step(0.02, aSize); gl_PointSize = max(aSize * uH, 1.5); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vC; varying float vX;
        void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0, core = mix(pow(max(1.0 - r, 0.0), 1.6) * 1.5, smoothstep(0.28, 0.0, r), vX) /* nokta ortada parlak, kenara doğru söner: düz bir pul değil */, ray = vX * max(smoothstep(0.06, 0.0, abs(d.x)), smoothstep(0.06, 0.0, abs(d.y))) * smoothstep(1.0, 0.0, r) * 0.6;
          gl_FragColor = vec4(vC * (core + ray), 1.0); }` });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.userData.noOutline = true; if (sky) p.renderOrder = -900; p.onBeforeRender = (renderer) => { m.uniforms.uH.value = renderer.getDrawingBufferSize(v2).y; }; return p; };
  if (natural) {
    const dr = mulberry32((seedN(P.seed ?? seed) ^ 0x2545f491) >>> 0), gl = new THREE.Color(P.ground[0]), hs = {}; gl.getHSL(hs);
    const grassy = o.preset !== 'beach' && !['sand', 'snow', 'lava'].includes(P.world?.climate) && hs.s > 0.18;
    const wp = P.world?.path, wd = P.world?.pond, blocked = (x, z) => (wp != null && Math.abs((x - wp[0]) * Math.cos(wp[2]) - (z - wp[1]) * Math.sin(wp[2])) < 1.35) || (wd != null && Math.hypot((x - wd[0]) / (wd[2] + 0.25), (z - wd[1]) / (wd[3] + 0.25)) < 1);
    const snowy = P.world?.climate === 'snow', sandy = !grassy && (o.preset === 'beach' || ['sand', 'lava', 'snow'].includes(P.world?.climate) || (o.preset === 'world' && hs.s <= 0.18));
    if (sandy) { /* kum: ot yerine yassı, yumuşak kum topakları ve koyu benekler */
      const N = 260, lumps = new THREE.InstancedMesh(sphere, shadeGround(toon('#ffffff', { rim: false, steps: 4 }), 4) /* düşen gölgeyi ve temas gölgesini zemin gibi alır: gölgenin içinde açık leke kalmaz */, N), q = new THREE.Object3D(), tc = new THREE.Color(), dark = snowy ? new THREE.Color(P.ground[1]).lerp(new THREE.Color('#8fb0ea'), 0.4) : new THREE.Color(P.ground[1]).multiplyScalar(0.9), lite = new THREE.Color(P.ground[2]);
      for (let i = 0; i < N; i++) { const x = (dr() - 0.5) * 2 * (3 + 24 * dr() * dr()), z = 7 - (dr() * dr()) * (o.preset === 'beach' ? 13 : 34), s = (0.12 + dr() * dr() * 0.5) * (snowy ? 2.2 : 1), play = Math.abs(x) < 6.5 && Math.abs(z) < 2.6, out = blocked(x, z) || (o.preset === 'beach' && Math.abs(x) < 1.6);
        q.position.set(x, out ? -5 : -0.01, z); q.rotation.set(0, dr() * 6.28, 0); q.scale.set(s * (1 + dr()), play ? 0.035 : 0.035 + s * (snowy ? 0.16 : 0.07), s); /* oyun alanında yassı: ayaklar gömülmez */ q.updateMatrix(); lumps.setMatrixAt(i, q.matrix); lumps.setColorAt(i, tc.copy(dark).lerp(lite, dr())); }
      lumps.instanceMatrix.needsUpdate = true; lumps.instanceColor.needsUpdate = true; lumps.receiveShadow = true; lumps.castShadow = false; lumps.frustumCulled = false; lumps.userData.noOutline = true; scene.add(lumps);
    }
    if (grassy) {
      const blade = new THREE.ConeGeometry(0.045, 0.24, 5, 1); blade.translate(0, 0.13, 0);
      const N = 340, tm = toon('#ffffff', { rim: false, steps: 3 }), tufts = new THREE.InstancedMesh(blade, tm, N * 3), q = new THREE.Object3D(), tc = new THREE.Color(), dark = new THREE.Color(P.ground[1]).multiplyScalar(0.84), lite = new THREE.Color(P.ground[2]);
      let k = 0;
      for (let i = 0; i < N; i++) {
        /* uzaklık dağılımı: yarıçapın karesiyle seyrelir; kameranın önü (z > 2,5, dar şerit) daha sık */
        const front = dr() < 0.3, x = front ? (dr() - 0.5) * 17 : (dr() - 0.5) * 2 * (3 + 24 * dr() * dr()), z = front ? 1.6 + dr() * 6.5 : 2 - (dr() * dr()) * 30 + dr() * 2, s = 0.55 + dr() * 0.65, col = tc.copy(dark).lerp(lite, dr() * dr()), skip = blocked(x, z);
        for (let b = 0; b < 3; b++) { q.position.set(x + (b - 1) * 0.045 * s, skip ? -5 : 0, z + (dr() - 0.5) * 0.05); q.rotation.set((dr() - 0.5) * 0.5, dr() * 6.28, (b - 1) * 0.42 + (dr() - 0.5) * 0.2); q.scale.set(s, s * (0.75 + dr() * 0.6) * (Math.abs(x) < 6.5 && Math.abs(z) < 2.6 ? 0.45 : 1), s); q.updateMatrix(); tufts.setMatrixAt(k, q.matrix); tufts.setColorAt(k, col); k++; }
      }
      /* rüzgâr: otun ucu zamanın saf işleviyle hafifçe salınır (kök yerinde) */ tm.onBeforeCompile = (sh) => { sh.uniforms.uWindT = wind; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWindT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n{ float wp = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.45; transformed.x += position.y * (0.32 * sin(uWindT * 1.6 + wp) + 0.12 * sin(uWindT * 3.7 + wp * 2.3)); }\n#endif'); }; tm.customProgramCacheKey = () => 'vithree-tuft-wind1';
      tufts.instanceMatrix.needsUpdate = true; tufts.instanceColor.needsUpdate = true; tufts.receiveShadow = true; tufts.castShadow = false; tufts.frustumCulled = false; tufts.userData.noOutline = true; scene.add(tufts);
    }
    /* uzak bulut şeritleri: ufka yakın, yassı, gök rengine yarı erimiş; öndeki topak bulutların arkasında ikinci katman */
    if ((P.clouds ?? 0) > 0) {
      const cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).lerp(new THREE.Color(...(Array.isArray(P.skyBottom) ? P.skyBottom : [0.8, 0.9, 1])), 0.45), transparent: true, opacity: 0.8, depthWrite: false, fog: false });
      for (let i = 0; i < 6; i++) {
        const g = new THREE.Group(), n = 4 + Math.floor(dr() * 3);
        for (let b = 0; b < n; b++) { const m = new THREE.Mesh(sphere, cm); m.position.set((b - (n - 1) / 2) * 2.4 + (dr() - 0.5), (dr() - 0.3) * 0.5, 0); m.scale.set(2.2 + dr() * 1.6, 0.55 + dr() * 0.5, 1); m.userData.noOutline = true; g.add(m); }
        g.userData = { x: (dr() - 0.5) * 150, speed: 0.06 + dr() * 0.08 }; g.position.set(0, 7 + dr() * 9, -84 - dr() * 12); g.scale.setScalar(1.6 + dr() * 1.6); g.renderOrder = -2; scene.add(g); farClouds.push(g);
      }
    }
    /* Gece göğü: kubbenin ince, eş boy yıldızlarının üstünde boyu değişen yıldızlar, birkaç parlak yıldızda haç parıltısı ve eğik bir samanyolu bandı.
       Boy kare yüksekliğinin kesridir (1080p ile 4K aynı görünür); parıltı yalnız zamanın işlevidir. */
    if ((P.stars ?? 0) >= 1) {
      const pos = [], size = [], sd = [], R = 300, dir = (az, el) => [Math.sin(az) * Math.cos(el) * R, Math.sin(el) * R, -Math.cos(az) * Math.cos(el) * R];
      for (let i = 0; i < 620; i++) { pos.push(...dir((dr() - 0.5) * 3.0, 0.06 + dr() * 0.95)); size.push(0.003 + dr() * dr() * dr() * 0.009); sd.push(dr() * 6.28, 0.7 + dr() * 1.6, 0.45 + dr() * 0.9, dr()); }
      for (let i = 0; i < 18; i++) { pos.push(...dir((dr() - 0.5) * 2.6, 0.14 + dr() * 0.6)); size.push(0.03 + dr() * 0.014); sd.push(dr() * 6.28, 0.5 + dr(), 1.5 + dr() * 0.8, dr()); }
      const pole = mwAt.clone().cross(mwAlong), q = new THREE.Vector3();
      for (let i = 0; i < 2600; i++) { const u = (dr() - 0.5) * 2.4, w = (dr() + dr() + dr() - 1.5) * 0.24; q.copy(mwAt).multiplyScalar(Math.cos(u)).addScaledVector(mwAlong, Math.sin(u)).addScaledVector(pole, w).normalize(); if (q.y < 0.03) { dr(); dr(); continue; } pos.push(q.x * R, q.y * R, q.z * R); size.push(0.0022 + dr() * 0.0026); sd.push(0, 0, 0.3 + dr() * 0.55, dr()); }
      twinkle = sparks(pos, size, sd, { sky: true }); scene.add(twinkle);
    }
    /* Kar: güneşte yanıp sönen ince parıltı benekleri (yerde, yakın alanda). */
    if (P.world?.climate === 'snow' && (P.stars ?? 0) < 1) {
      const pos = [], size = [], sd = [];
      for (let i = 0; i < 320; i++) { pos.push((dr() - 0.5) * 26, 0.03, 6 - dr() * 20); size.push(0.003 + dr() * 0.004); sd.push(dr() * 6.28, 1.4 + dr() * 2.6, 1.2 + dr() * 1.4, 0.5); }
      glints = sparks(pos, size, sd, { glint: true }); scene.add(glints);
    }
    /* Ön plan çerçevesi: geniş çekimde kadrajın iki alt köşesinde koyu ot öbekleri (kameraya bağlı, bkz. frame). Kurulu durur, kare kare gösterilir. */
    if (o.foreground !== false && (grassy || sandy) && P.world?.climate !== 'snow') {
      const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(P.ground[1]).lerp(new THREE.Color('#141038'), 0.5), fog: false }), bl = new THREE.ConeGeometry(0.5, 1, 5, 1); bl.translate(0, 0.5, 0);
      for (const sx of [-1, 1]) { const g = new THREE.Group(), n = 9; for (let b = 0; b < n; b++) { const m = new THREE.Mesh(bl, fm), u = b / (n - 1); m.position.set(-sx * u * 0.62, 0, (dr() - 0.5) * 0.06); m.scale.set(0.05 + dr() * 0.035, (0.5 + dr() * 0.5) * (1 - 0.72 * u), 0.03); m.rotation.z = sx * (0.5 - u * 1.1) * 0.6 + (dr() - 0.5) * 0.25; m.userData.noOutline = true; g.add(m); } g.userData.sx = sx; g.visible = false; scene.add(g); fgs.push(g); }
    }
  }
  // "furnish": odayı tohumdan döşer (true, bir tohum ya da { seed, items, art, rug }).
  if (P.furnish != null && P.furnish !== false) {
    const f = typeof P.furnish === 'object' ? P.furnish : { seed: P.furnish === true ? P.seed ?? seed : P.furnish };
    furnish({ scene, decor }, { palette: P.palette, wallZ: P.wallZ ?? -7.5, ...f });
  }
  const style = P.style ?? null;
  if (style?.steps) restyle(scene, { steps: style.steps, floor: style.floor });
  if (style?.outline !== false) outline(decor, { aspect, ...style?.outline });

  const clouds = [];
  for (let i = 0; i < (P.clouds ?? 0); i++) {
    const g = new THREE.Group();
    for (let k = 0; k < 4; k++) { const m = part(g, sphere, M.cloud, (k - 1.5) * 1.1, (k % 2) * 0.35, 0, 0.9 + (k % 2) * 0.35, 0.65, 0.8); m.castShadow = false; }
    g.userData = { x: (rand() - 0.5) * 70, speed: 0.25 + rand() * 0.3 };
    g.position.set(0, 9 + rand() * 7, -22 - rand() * 14);
    g.scale.setScalar(1 + rand() * 1.2);
    scene.add(g);
    clouds.push(g);
  }
  let sky0 = null; // ay: { at(az, el), az, el, r, hide } (bkz. moonFor)
  if (P.moon) {
    /* ay geniş çekimin gördüğü gökte durur (ufkun 11–12° üstü, samanyolunun karşı yanında), en uzak tepe sırasının ardında: kadrajın üstünde kalınca gece göğünün en güzel parçası hiç görünmüyordu */
    const D0 = 89, az0 = -mwSide * (0.2 + mwR() * 0.1), el0 = Math.asin((13.2 + mwR() * 1.6) / D0), disc = [];
    const moon = part(scene, sphere, toon('#fff6d8', { emissive: '#ffeeb0', emissiveIntensity: 0.55 }), 0, 0, 0, 3.6);
    moon.castShadow = false;
    moon.userData.noOutline = true;
    if (deep) for (const [r, a] of [[4.3, 0.16], [5.9, 0.09], [8.2, 0.05]]) { /* ay halesi: üç basamaklı, çizgi film işi */
      const halo = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: '#ffeeb0', transparent: true, opacity: a, depthWrite: false, fog: false })); halo.scale.setScalar(r * 1.15); halo.userData.noOutline = true; halo.renderOrder = -1; scene.add(halo); disc.push([halo, 4 + r * 0.2, r * 1.15]); }
    const dir = (az, el) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(D0);
    sky0 = { az: az0, el: el0, dir, put(az, el, k = 1) { const p = dir(az, el); moon.position.copy(p); moon.scale.setScalar(3.6 * k); for (const [h, back, r] of disc) { h.position.set(p.x, p.y, p.z - back); h.scale.setScalar(r * k); } } }; sky0.put(az0, el0);
  }
  let flies = null;
  if (P.fireflies) {
    const n = P.fireflies, p = new Float32Array(n * 3);
    flies = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), fireflyMaterial());
    flies.userData.seeds = Array.from({ length: n }, () => [rand() * 20 - 10, 0.4 + rand() * 2.4, rand() * 14 - 10, rand() * 6.28, 0.3 + rand() * 0.5]);
    flies.frustumCulled = false;
    scene.add(flies);
  }

  // Hava: "weather": 'rain' | 'snow' | 'leaves' | 'petals' (ya da { type, amount, wind, color }).
  const weather = P.weather ? createWeather(P.weather, { seed: seedN(P.seed ?? seed) }) : null;
  if (weather) {
    weather.mesh.name = 'weather'; scene.add(weather.mesh);
    if (weather.type === 'rain' && P.weather.dim !== false) { sun.intensity *= 0.6; scene.children.forEach((c) => { if (c.isHemisphereLight) c.intensity *= 0.85; }); }
  }

  const still = sky0 ? scene.children.filter((c) => !clouds.includes(c) && !farClouds.includes(c) && c.visible && !c.isLight && !c.isPoints && c !== sky) : []; let tall = null;
  const tallOf = () => { /* ışın sınaması pahalıdır: yalnız ufkun üstüne çıkabilen ağlara sorulur (ot, çiçek, taş ve zemin elenir) */ const L = [], b = new THREE.Box3(); for (const q of still) q.traverseVisible((m) => { if (m.isMesh && m.material && m.material.visible !== false && !m.material.transparent && b.setFromObject(m, false).max.y > 2.2) L.push(m); }); return L; };
  /**
   * Ayın bu çekimdeki yeri: [yön, yükseklik, boy] (radyan; boy 1: kendi büyüklüğü). Ay kadrajın kenarında kesilmez, başlığın ardına girmez, ufuk sırasının arkasında kaybolmaz: kendi yerinden başlayıp en yakın uygun
   * yer aranır; yoksa (yüksek mesa, alçak kamera: gök ince bir şerittir) daha küçük bir ay denenir, o da sığmazsa
   * kadrajın bütünüyle dışına, tepeye çıkar. Halesi de üst kenarda kesilmesin diye hafifçe yeğlenir. cams: çekimin başı, ortası ve sonu; bands: o sürede duran başlıklar ([x0, y0, x1, y1], ekran −1…1). Çekim boyunca sabittir
   * (gerçek çekimde de her plan için gök yeniden seçilir). Yalnız duran dekora bakar: sonuç oyuncuların yerine ve çizim sırasına bağlı değildir.
   */
  const moonFor = sky0 && ((cams, bands = []) => {
    scene.updateMatrixWorld(true); tall ??= tallOf(); cams = cams.filter((c, i) => !i || !c.matrixWorld.elements.every((v, k) => Math.abs(v - cams[i - 1].matrixWorld.elements[k]) < 1e-4)); /* duran kamera bir kez sorulur */
    const ray = new THREE.Raycaster(), v = new THREE.Vector3(), up = new THREE.Vector3(), hit = [], D2 = 89, test = (az, el, k) => {
      const p = sky0.dir(az, el); let cost = 0;
      for (const cam of cams) {
        v.copy(p).applyMatrix4(cam.matrixWorldInverse); if (v.z > -1) continue;
        const ry = (4.5 * k / -v.z) * cam.projectionMatrix.elements[5], rx = ry / cam.aspect; v.applyMatrix4(cam.projectionMatrix);
        if (Math.abs(v.x) > 1 + rx * 2.2 || Math.abs(v.y) > 1 + ry * 2.2) { cost += 3; continue; } // bütünüyle dışarıda: kabul, ama son çare
        if (Math.abs(v.x) > 1 - rx || v.y > 1 - ry || v.y < -1 + ry) return Infinity;
        if (bands.some(([x0, y0, x1, y1]) => v.x > x0 - rx * 1.1 && v.x < x1 + rx * 1.1 && v.y > y0 - ry * 1.1 && v.y < y1 + ry * 1.1)) return Infinity;
        if (v.y > 1 - ry * 1.5) cost += 0.45; /* iç hale üst kenarda kesiliyor */
        const eye = cam.getWorldPosition(new THREE.Vector3());
        for (const [dx, dy, w] of [[0, -3.6, 1], [0, 0, 1.2], [-3, 0, 0.5], [3, 0, 0.5], [0, 3.2, 1.2]]) { up.copy(p); up.x += dx * k; up.y += dy * k; ray.set(eye, up.sub(eye).normalize()); ray.far = D2; if (tall.some((m) => (hit.length = 0, m.raycast(ray, hit), hit.some((h) => h.distance < D2)))) cost += w; }
      }
      return cost;
    };
    let best = [sky0.az, 1.1, 1], low = 3.4 * cams.length; // hiçbir yer uymazsa tepede, kadrajın dışında
    const side = Math.sign(sky0.az) || 1, list = [];
    for (let i = -2; i < 12; i++) for (const s of i > 2 ? [side, -side] : [side]) for (let j = 0; j < 9; j++) { const az = s * (Math.abs(sky0.az) + i * 0.035); if (Math.abs(az) >= 0.05) for (const k of [1, 0.8, 0.62, 0.48]) list.push([(Math.abs(i) * 0.05 + j * 0.03 + (s !== side ? 0.35 : 0) + (1 - k) * 1.5) * cams.length, az, sky0.el - j * 0.016, k]); }
    for (const [far, az, el, k] of list.sort((a, b) => a[0] - b[0])) { if (far >= low) break; const c = test(az, el, k) + far; if (c < low) { low = c; best = [az, el, k]; } } // en yakından başlar: ilk kusursuz yer bulununca aranmaz
    return best;
  });
  return {
    moonFor, putMoon: sky0?.put ?? null,
    /** Ön plan çerçevesi: film her karede kamerayı kurduktan sonra çağırır. Yalnız geniş çekimde, kadrajın iki alt köşesine kameraya bağlı ot öbeği koyar. */
    frame(camera, type) {
      if (!fgs.length || type !== 'wide' || !camera?.isPerspectiveCamera) return;
      camera.updateMatrixWorld();
      const d = 2.4, hh = Math.tan((camera.fov * Math.PI) / 360) * d, hw = hh * camera.aspect;
      for (const g of fgs) { g.position.set(g.userData.sx * hw * 1.02, -hh * 1.04, -d).applyMatrix4(camera.matrixWorld); g.quaternion.copy(camera.quaternion); g.scale.setScalar(hh * 0.62); g.visible = true; g.updateMatrixWorld(true); }
    },
    scene, sun, place, style, heightAt: () => 0, // düz zemin: dünya sözleşmesine (worlds.js) uyar
    /** Zamana bağlı dekor hareketi (bulutlar, ateş böcekleri). Saf: yalnızca time'a bakar. */
    update(time) {
      if (P.sky) sky.material.uniforms.uTime.value = time;
      built?.(time);
      weather?.update(time);
      for (const g of clouds) g.position.x = ((g.userData.x + time * g.userData.speed + 45) % 90) - 45;
      for (const g of farClouds) g.position.x = ((g.userData.x + time * g.userData.speed + 95) % 190) - 95;
      if (twinkle) twinkle.material.uniforms.uTime.value = time; if (glints) glints.material.uniforms.uTime.value = time; wind.value = time; for (const g of fgs) g.visible = false;
      if (flies) {
        const a = flies.geometry.attributes.position;
        flies.userData.seeds.forEach(([x, y, z, ph, sp], i) => a.setXYZ(i, x + Math.sin(time * sp + ph) * 0.8, y + Math.sin(time * sp * 1.7 + ph * 2) * 0.35, z + Math.cos(time * sp * 0.8 + ph) * 0.8));
        a.needsUpdate = true;
      }
    },
  };
}
