// Parametrik çizgi film karakteri. Tek iskelet, çok görünüm:
//   createCharacter({ kind: 'robot' | 'critter' | 'blob', color, accent, ears, scale })
// Dört ayaklılar ayrı bir iskelettir: kind: 'dog' | 'cat' | 'animal' (dosyanın sonundaki createQuadruped).
// Bütün türler aynı poz arayüzünü paylaşır; bu yüzden her eylem (yürü, zıpla, el salla…) hepsinde çalışır.
import { stepsIn, stepFrom } from './footwork.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPattern } from './patterns.js';
import { toon, outline, mulberry32, clamp, smoothstep } from 'vithree';
import { footTo } from './footwork.js';
import { beastGait, beastLife, GAITS, QUAD_GAITS, bipedGait, skipGait, quadLeg, quadCheat, plantShift, plantHold, squashScale } from './motion.js';
import { add3, bendyBody, bendyLimb, cross3, flexSpine, dot3, mix3, sub3, twoBone, unit3 } from './limb.js';
import { createPerson, personStride, personVariant } from './person.js';
import { meshCache } from './person-sdf.js';
import { createBeast, beastLeg, beastShape } from './beast.js';

const INK = '#2b1b3a';
// Sonradan eklenen ruh halleri: göz açıklığı, göz boyu ve ağız [yarı en, kıvrım, dinlenme açıklığı, yuvarlaklık]. Kaşlar film.js → BROW'dan gelir.
const FEEL = { scared: [1, 1.2, [21, -7, 0.24, 0.1]], sleepy: [0.42, 1, [13, 3, 0.06, 0.8]], shy: [0.8, 0.94, [13, 9, 0, 0]], proud: [0.62, 1, [23, 13, 0, 0]], disgusted: [0.55, 0.95, [19, -9, 0.1, 0]], curious: [1, 1.12, [11, 2, 0.16, 0.9]] };

function drawScreenFace(g, W, H, e, eye, F = {}) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0b1030';
  g.beginPath(); g.roundRect(0, 0, W, H, 70); g.fill();
  g.fillStyle = g.strokeStyle = eye; g.lineCap = 'round';
  const lx = (e.lookX ?? 0) * 30, ly = (e.lookY ?? 0) * 22, fe = FEEL[e.mood], open = (1 - (e.blink ?? 0)) * (fe ? fe[0] : 1), pu = (e.pupil ?? 1) * (fe ? fe[1] : 1);
  // Kaşlar ekranda göz kapağıdır: eğim gözün üst köşesini keser, kalkıklık gözü yukarı çeker. İfadeden birkaç kare önce davranırlar.
  const sl = e.brow ? e.brow.slant : e.mood === 'sad' ? 1 : e.mood === 'angry' ? -1 : 0, up = (e.brow?.raise ?? 0) * 7;
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 112 + lx, cy = 128 + ly - up;
    if (e.mood === 'happy') { g.lineWidth = 24; g.beginPath(); g.arc(cx, cy + 26, 44, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    else if (e.mood === 'wow') {
      g.beginPath(); g.ellipse(cx, cy, 50 * Math.sqrt(pu), 54 * Math.sqrt(pu) * Math.max(open, 0.08), 0, 0, 7); g.fill();
      g.fillStyle = '#0b1030'; g.beginPath(); g.arc(cx, cy, 16 / pu, 0, 7); g.fill(); g.fillStyle = eye;
    } else {
      const h = (e.mood === 'sad' ? 70 : 100) * Math.max(open, 0.08) * (F.shape === 'round' ? 0.8 : F.shape === 'dot' ? 0.5 : 1) * pu, w = (F.shape === 'round' ? 80 : F.shape === 'dot' ? 50 : F.shape === 'tall' ? 46 : 64) * (F.size ?? 1) * pu;
      g.beginPath(); g.roundRect(cx - w / 2, cy - h / 2, w, h, Math.min(w, h) / 2 * (F.square ? 0.2 : 1)); g.fill();
      if (Math.abs(sl) > 0.04) {
        const d = sl > 0 ? s : -s, k = Math.min(1, Math.abs(sl));
        g.fillStyle = '#0b1030';
        g.beginPath(); g.moveTo(cx - d * 50, cy - 62); g.lineTo(cx + d * 50, cy - 62); g.lineTo(cx + d * 50, cy - 62 + 54 * k); g.closePath(); g.fill();
        g.fillStyle = eye;
      }
    }
  }
  mouth(g, W / 2 + lx * 0.5, 246, e, 1.5, eye, '#0b1030', null);
}

function drawSkinFace(g, W, H, e, F = {}) {
  g.clearRect(0, 0, W, H);
  const lx = (e.lookX ?? 0) * 22, ly = (e.lookY ?? 0) * 16, fe = FEEL[e.mood], open = (1 - (e.blink ?? 0)) * (fe ? fe[0] : 1), pu = (e.pupil ?? 1) * (fe ? fe[1] : 1);
  // Yüz stili (F): göz aralığı, boyu ve biçimi, yanak, kirpik, çil, kaş. Tohumlu karakterlerde her yüz başkadır.
  const gap = 92 * (F.gap ?? 1), sz = F.size ?? 1, ex = F.shape === 'round' ? 1.25 : F.shape === 'tall' ? 0.8 : 1, ey = F.shape === 'round' ? 0.86 : F.shape === 'tall' ? 1.12 : 1;
  if (F.patch) { g.fillStyle = F.patch.color; for (const s of F.patch.sides) { g.beginPath(); g.ellipse(W / 2 + s * gap, 140, 80, 90, s * 0.2, 0, 7); g.fill(); } } // göz lekesi (hayvanlar)
  if (F.cheeks ?? true) { g.fillStyle = F.cheekColor ?? 'rgba(255, 110, 150, 0.5)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 150, 196, 34, 22, 0, 0, 7); g.fill(); } }
  if (F.freckles) { g.fillStyle = 'rgba(120, 60, 30, 0.45)'; for (const s of [-1, 1]) for (const [dx, dy] of [[-14, 0], [0, -9], [14, 2], [2, 10]]) { g.beginPath(); g.arc(W / 2 + s * 148 + dx, 190 + dy, 4.5, 0, 7); g.fill(); } }
  g.fillStyle = g.strokeStyle = INK; g.lineCap = 'round';
  // Kaşlar: eğim (+ üzgün, − kızgın) ve kalkıklık sayıdır; ifadeden birkaç kare önce davranırlar. Düz ve alçak kaş çizilmez
  // (kaşlı yüz stilinde hep görünür). Sayı verilmezse ruh halinden çıkar.
  const sl = e.brow ? e.brow.slant : e.mood === 'sad' ? 1 : e.mood === 'angry' ? -1 : 0, rs = e.brow?.raise ?? 0, browA = Math.min(1, Math.max(F.brows ? 1 : 0, Math.abs(sl) * 1.6, (Math.abs(rs) - 0.25) * 1.8));
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * gap + lx, cy = 138 + ly;
    const big = e.mood === 'wow' ? 1.3 : 1, rx = 27 * big * sz * ex * pu, ry = 38 * big * sz * ey * pu;
    if (e.mood === 'happy' || open < 0.15) {
      g.lineWidth = 15; g.beginPath();
      if (e.mood === 'happy') g.arc(cx, cy + 16, 30, Math.PI * 1.15, Math.PI * 1.85); else g.arc(cx, cy - 16, 30, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
    } else if (F.shape === 'dot') { g.beginPath(); g.arc(cx, cy, 17 * big * sz * pu, 0, 7); g.fill(); }
    else {
      g.beginPath(); g.ellipse(cx, cy, rx, ry * open, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + rx * 0.33, cy - ry * 0.34 * open, 10 * big * sz * pu, 0, 7); g.fill(); g.fillStyle = INK;
      if (F.lashes) { g.lineWidth = 7; for (const a of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(cx + s * rx * 0.7 + Math.sin(a) * 6, cy - ry * 0.75 * open); g.lineTo(cx + s * (rx * 0.7 + 16) + Math.sin(a) * 20, cy - ry * open - 14 + Math.abs(a) * 14); g.stroke(); } }
    }
    if (browA > 0.02) {
      const y0 = cy - Math.max(44, ry + 18) - rs * 13, dy = sl * 14;
      g.globalAlpha = browA; g.lineWidth = 12; g.beginPath();
      g.moveTo(cx - s * 36, y0 - dy); g.quadraticCurveTo(cx - s * 2, y0 - 9 * (1 - Math.min(1, Math.abs(sl))), cx + s * 30, y0 + dy); g.stroke();
      g.globalAlpha = 1;
    }
  }
  if (!e.beak) mouth(g, W / 2 + lx * 0.6, 222, e, 1.15, INK, '#ffffff', '#ff7a90'); // gagalı türlerde ağzı gaga oynatır
}

// Ağız: tek biçim, sürekli. Kapalıyken ruh haline göre kıvrılan bir çizgidir (gülümseme, somurtma); konuşurken alt dudak
// açılır, biçimi replikten gelir (e.vis: w genişlik −1 büzük … +1 gergin, t diş, g dil; bkz. motion.js → VISEMES).
// ink: çizgi ve ağız içi, teeth: diş rengi, tongue: dil rengi (null: çizilmez).
function mouth(g, x, y, e, k, ink, teeth, tongue) {
  const m = Math.min(1, Math.max(0, e.mouth ?? 0)), V = e.vis, mood = e.mood;
  const B = FEEL[mood] ? FEEL[mood][2] : mood === 'sad' || mood === 'angry' ? [16, -8, 0, 0] : mood === 'wow' ? [18, 0, 0.46, 1] : mood === 'happy' ? [22, 12, 0, 0] : [18.6, 10, 0, 0]; // [yarı en, kıvrım, dinlenme açıklığı, yuvarlaklık]
  const talk = Math.min(1, m * 4), wide = V ? V.w : 0, o = Math.max(m, B[2] * (1 - talk));
  const rnd = Math.max(B[3] * (1 - talk), Math.max(0, -wide) * talk);
  const hw = B[0] * k * (1 + (0.22 + 0.3 * Math.max(0, wide)) * talk) * (1 - 0.5 * rnd), c = B[1] * k * (1 - 0.75 * Math.min(1, o * 2.2)) * (1 - rnd);
  const h = Math.pow(o, 0.85) * (52 - 6 * Math.max(0, wide)) * k, up = 0.3 + 0.2 * rnd, a = 0.5 + 0.6 * rnd;
  const yc = y - c * 0.42, yU = y + c * 0.58 - h * up, yL = y + c * 0.58 + h * (1 - up), cU = (8 * yU - 2 * yc) / 6, cL = (8 * yL - 2 * yc) / 6;
  const path = () => { g.beginPath(); g.moveTo(x - hw, yc); g.bezierCurveTo(x - hw * a, cU, x + hw * a, cU, x + hw, yc); g.bezierCurveTo(x + hw * a, cL, x - hw * a, cL, x - hw, yc); g.closePath(); };
  g.fillStyle = g.strokeStyle = ink; g.lineJoin = 'round'; g.lineWidth = 8 * k;
  path(); g.fill();
  if (h > 3 * k && (teeth || tongue)) {
    g.save(); path(); g.clip();
    if (tongue && h > 9 * k) { const tg = V ? V.g : 0.3; g.fillStyle = tongue; g.beginPath(); g.ellipse(x, yL + h * (0.12 - 0.42 * tg), hw * 0.62, h * 0.36, 0, 0, 7); g.fill(); }
    const tt = V ? V.t : 0;
    if (teeth && tt > 0.08) { g.fillStyle = teeth; g.fillRect(x - hw, yU - h, hw * 2, h + Math.min(h * 0.5, 10 * k) * tt + (c > 0 ? c * 0.2 : 0)); }
    g.restore();
  }
  g.strokeStyle = ink; path(); g.stroke();
}

// Ruh hali geçişi: eski ve yeni yüz ayrı tuvallere çizilir, sonra çapraz eritilir. Kareler arasında durum tutulmaz:
// e.from (önceki ruh hali) ve e.k (0→1) pozdan gelir. Geçiş yokken yüz doğrudan çizilir.
let _fa = null, _fb = null;
function blendFace(g, W, H, e, paint) {
  const k = e.k ?? 1;
  if (!e.from || e.from === e.mood || k >= 1) return paint(g, e);
  if (!_fa) [_fa, _fb] = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); });
  paint(_fa, { ...e, mood: e.from }); paint(_fb, e);
  g.clearRect(0, 0, W, H);
  g.globalAlpha = 1 - k; g.drawImage(_fa.canvas, 0, 0);
  g.globalCompositeOperation = 'lighter'; g.globalAlpha = k; g.drawImage(_fb.canvas, 0, 0); // toplamalı: tam doğrusal eritme
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}

const KINDS = {
  robot: { head: 'box', face: 'screen', ears: 'bolts', topper: 'antenna', bodyR: 0.4, bodyH: 0.3, headY: 1.22, shoulder: 0.5 },
  critter: { head: 'ball', face: 'skin', ears: 'bunny', topper: null, bodyR: 0.37, bodyH: 0.26, headY: 1.16, shoulder: 0.45, headR: 0.58 },
  blob: { head: 'ball', face: 'skin', ears: 'none', topper: 'sprout', bodyR: 0.3, bodyH: 0.08, headY: 0.88, shoulder: 0.4, headR: 0.62, legLen: 0.1, armLen: 0.16, belly: false },
  // Çocuk: ten rengi kafa, saç, tişört (color) ve pantolon (limbColor).
  kid: { head: 'ball', face: 'skin', ears: 'human', topper: null, bodyR: 0.29, bodyH: 0.3, headY: 1.24, shoulder: 0.37, headR: 0.5, legLen: 0.32, armLen: 0.34, belly: false, skin: '#f3c7a1', sleeves: true, hair: 'short' },
  // Kuş: gaga konuşurken açılır, kollar kanattır.
  bird: { head: 'ball', face: 'skin', ears: 'none', topper: 'tuft', bodyR: 0.36, bodyH: 0.12, headY: 0.97, shoulder: 0.36, headR: 0.5, legLen: 0.14, armLen: 0.2, belly: true, wings: true, beak: true },
};
KINDS.creature = { ...KINDS.critter }; // 'creature': tohumdan baştan sona uydurulan yaratık
export const CHARACTER_KINDS = [...Object.keys(KINDS), 'person'];

const SKINS = ['#f7d7bd', '#f3c7a1', '#e2ab7d', '#c68e5f', '#a36c43', '#7a4a2b', '#5a3620'];
const HAIRS = ['#1d1d1f', '#3b2a1e', '#5a3825', '#8a5a2b', '#c98b3a', '#e8c66a', '#b5462c', '#d9d9de', '#7b5cff', '#ff6fa3', '#2ec4b6'];
const strSeed = (v) => { if (typeof v === 'number') return v >>> 0; let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

/**
 * Tohumdan karakter çeşidi: aynı tür, başka oranlar, yüz, kulak, kuyruk, burun, saç ve aksesuarlar.
 * variant('kid', 7) hep aynı çocuğu verir; her tohum başka biridir. Dönen nesne createCharacter'a yayılabilir.
 */
export function variant(kind = 'creature', seed = 0) {
  if (QUADS[kind]) return quadVariant(kind, seed);
  if (kind === 'person') return personVariant(seed);
  const base = KINDS[kind] ?? KINDS.robot, R = mulberry32(strSeed(seed) * 2654435761 + strSeed(kind)), r = (a, b) => a + (b - a) * R(), pick = (l) => l[Math.floor(R() * l.length)], chance = (p) => R() < p;
  const V = { build: { bodyR: base.bodyR * r(0.84, 1.24), bodyH: base.bodyH * r(0.45, 1.9) + (chance(0.25) ? 0.14 : 0), legLen: (base.legLen ?? 0.18) * r(0.6, 1.55), armLen: (base.armLen ?? 0.3) * r(0.85, 1.3) } };
  V.build.bodyScale = [r(0.92, 1.18), 1, r(0.9, 1.1)];
  if (base.head === 'ball') { V.build.headR = base.headR * r(0.84, 1.14); V.build.headScale = [r(0.96, 1.26), r(0.84, 1.06), 0.96]; }
  else V.build.headBox = [r(1.0, 1.42), r(0.78, 1.04), r(0.86, 1.0), r(0.14, 0.4)];
  V.faceStyle = { gap: r(0.82, 1.22), size: r(0.8, 1.28), shape: pick(['oval', 'oval', 'round', 'tall', 'dot']), cheeks: chance(0.75), lashes: chance(0.25), freckles: chance(0.2), brows: chance(0.35), square: chance(0.3) };
  const acc = [];
  if (kind === 'kid') {
    Object.assign(V, { skin: pick(SKINS), hair: pick(['short', 'bob', 'long', 'spiky', 'bun', 'pigtails', 'short', 'none']), hairColor: pick(HAIRS) });
    if (chance(0.28)) V.hat = pick(['cap', 'beanie', 'party', 'top', 'crown']);
    if (chance(0.3)) acc.push('glasses'); if (chance(0.2)) acc.push('scarf'); if (chance(0.2)) acc.push('backpack'); if (chance(0.12)) acc.push('bowtie');
  } else if (kind === 'robot') {
    Object.assign(V, { ears: pick(['bolts', 'bolts', 'none', 'cat', 'horns', 'round']), topper: pick(['antenna', 'antenna', 'sprout', 'twin', 'none']), eye: pick(['#7ff4ff', '#9dff8a', '#ffd23f', '#ff8fb3', '#ffffff', '#ff7a59']), body: pick(['capsule', 'box', 'box']) });
    if (chance(0.2)) acc.push('backpack'); if (chance(0.15)) acc.push('bowtie');
  } else if (kind === 'bird') {
    Object.assign(V, { topper: pick(['tuft', 'tuft', 'sprout', 'none']), nose: 'none' });
    if (chance(0.2)) acc.push('scarf'); if (chance(0.15)) acc.push('glasses');
  } else {
    // Yaratıklar ve hayvanlar: kulak, kuyruk ve burun serbestçe karışır.
    Object.assign(V, { ears: pick(kind === 'blob' ? ['none', 'none', 'bear', 'cat', 'horns', 'round'] : ['bunny', 'bear', 'cat', 'floppy', 'round', 'horns', 'bunny', 'none']), tail: pick(['none', 'ball', 'long', 'fluffy', 'stub', 'ball']), nose: pick(['none', 'button', 'button', 'big', 'triangle']), belly: chance(0.6) });
    if (kind !== 'critter') V.topper = pick(['none', 'none', 'sprout', 'tuft', 'twin', 'antenna']);
    if (chance(0.18)) acc.push('glasses'); if (chance(0.22)) acc.push('scarf'); if (chance(0.12)) acc.push('bowtie'); if (chance(0.1)) acc.push('backpack');
    if (chance(0.15)) V.hat = pick(['party', 'beanie', 'top', 'crown']);
  }
  if (acc.includes('glasses')) V.faceStyle.gap = 1; // çerçeve gözlerin üstüne otursun
  V.accessories = acc;
  return V;
}

const HATS = ['cap', 'party', 'beanie', 'crown', 'top'];
/** Aksesuarlar: iki ayaklılar ve dört ayaklılar için ayrı listeler (sırt çantası ve kulaklık dört ayaklıda yoktur, tasma iki ayaklıda). */
const ACCESSORIES = ['glasses', 'scarf', 'bowtie', 'backpack', 'bow', 'headphones'];
const QUAD_ACCESSORIES = ['collar', 'scarf', 'bowtie', 'glasses', 'bow'];
const checkWear = (kind, hat, accessories, list) => {
  if (hat != null && hat !== false && !HATS.includes(hat)) throw new Error(`Character: unknown hat "${hat}" for ${kind} (known: ${HATS.join(', ')})`);
  if (!Array.isArray(accessories)) throw new Error(`Character: accessories for ${kind} must be a list, e.g. ["glasses", "scarf"] (known: ${list.join(', ')})`);
  for (const a of accessories) if (!list.includes(a)) throw new Error(`Character: unknown accessory "${a}" for ${kind} (known: ${list.join(', ')})`);
};
// Fiyonk: uçları ortada buluşan iki koni ve bir düğüm. Başın yanına, kulağın önüne takılır.
function addBow(mesh, parent, mat, x, y, z, k = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = -0.35 * Math.sign(x || 1); parent.add(g);
  for (const sd of [-1, 1]) { const c = mesh(new THREE.ConeGeometry(0.1 * k, 0.17 * k, 10), mat, sd * 0.1 * k, 0, 0, g); c.rotation.z = sd * Math.PI / 2; c.scale.z = 0.55; }
  mesh(new THREE.SphereGeometry(0.05 * k, 12, 8), mat, 0, 0, 0.01 * k, g);
  return g;
}

// Şapka: iki ayaklılar ve dört ayaklılar aynı şapkaları takar. w: kafa genişliği ölçüsü, y: başın üstündeki oturma yüksekliği.
function addHat(mesh, head, { hat, hatColor, accent, mWhite, w, y }) {
  const mHat = toon(hatColor ?? accent), hg = new THREE.Group();
  hg.position.set(0, y, 0); head.add(hg);
  if (hat === 'party') { mesh(new THREE.ConeGeometry(w * 0.5, 0.6, 20), mHat, 0, 0.3, 0, hg); mesh(new THREE.SphereGeometry(0.07, 14, 10), mWhite, 0, 0.62, 0, hg); }
  if (hat === 'cap') { mesh(new THREE.SphereGeometry(w, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mHat, 0, -0.02, 0, hg).scale.set(1.08, 0.8, 1); mesh(new THREE.CylinderGeometry(w * 0.72, w * 0.72, 0.04, 24), mHat, 0, 0, w * 0.75, hg).scale.set(1, 1, 0.9); }
  if (hat === 'beanie') { mesh(new THREE.SphereGeometry(w * 1.06, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), mHat, 0, -0.05, 0, hg); mesh(new THREE.SphereGeometry(0.1, 14, 10), mWhite, 0, w * 1.04, 0, hg); }
  if (hat === 'crown') {
    // Taç: et kalınlığı olan bir halka (dış yüz, üst kenar, iç yüz). Tek katlı açık silindirde içeriden kontur kabuğu görünür, taç siyah çıkardı.
    const mGold = toon(hatColor ?? '#ffd23f'), ro = w * 0.62, th = Math.min(0.045, w * 0.12);
    mesh(new THREE.LatheGeometry([[ro - 0.04 * w, -0.02], [ro, 0.16], [ro - th, 0.16], [ro - 0.04 * w - th, -0.02]].map(([x, y]) => new THREE.Vector2(x, y)), 28), mGold, 0, 0, 0, hg);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; mesh(new THREE.ConeGeometry(0.07, 0.18, 8), mGold, Math.sin(a) * (ro - th / 2), 0.24, Math.cos(a) * (ro - th / 2), hg); }
  }
  if (hat === 'top') { mesh(new THREE.CylinderGeometry(w * 0.55, w * 0.55, 0.46, 24), mHat, 0, 0.26, 0, hg); mesh(new THREE.CylinderGeometry(w * 0.9, w * 0.9, 0.04, 28), mHat, 0, 0.04, 0, hg); }
  return hg;
}

/** Duygu balonu (!, ?, ♥, ♪ …): köke eklenir; dönen işlev her karede balonu (x, boy, z) noktasının üstüne koyar. İskeletli modeller de bunu kullanır. */
export function emoteBubble(root) {
  const ec = document.createElement('canvas');
  ec.width = ec.height = 160;
  const eg = ec.getContext('2d', { willReadFrequently: true }); // yazılımsal çizim: yazı her sayfa yüklemesinde aynı pikselleri verir (bkz. core/text.js → context2d)
  const etex = new THREE.CanvasTexture(ec);
  etex.colorSpace = THREE.SRGBColorSpace;
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: etex, depthTest: false, depthWrite: false, toneMapped: false }));
  bubble.renderOrder = 900;
  bubble.visible = false;
  root.add(bubble);
  let shown = null;
  return (em, x, height, z) => {
    bubble.visible = !!em && em.k > 0.01;
    if (!bubble.visible) return;
    if (shown !== em.char) {
      shown = em.char;
      eg.clearRect(0, 0, 160, 160);
      eg.fillStyle = '#ffffff'; eg.strokeStyle = INK; eg.lineWidth = 7;
      eg.beginPath(); eg.arc(80, 74, 62, 0, 7); eg.fill(); eg.stroke();
      eg.beginPath(); eg.moveTo(58, 128); eg.lineTo(70, 156); eg.lineTo(92, 132); eg.fill(); eg.stroke();
      eg.fillStyle = '#ffffff'; eg.fillRect(60, 118, 32, 12);
      eg.fillStyle = em.char === '♥' ? '#ff4d7a' : em.char === 'z' ? '#5b8cff' : em.char === '♪' ? '#7b5cff' : em.char === '!' ? '#ff6b35' : INK;
      eg.font = '900 84px Inter, system-ui, sans-serif'; eg.textAlign = 'center'; eg.textBaseline = 'middle';
      eg.fillText(em.char, 80, 78);
      etex.needsUpdate = true;
    }
    bubble.position.set(x, height + 0.35 + em.k * 0.12, z);
    bubble.scale.setScalar(0.85 * em.k);
  };
}

/** Ağ belleğinin anahtarı: tarifin, ağları değiştirmeyen alanları (yer, yön, ruh hâli, ses, kadraj oranı) dışındaki hâli. Aynı kişi başka filmde ve başka biçimde (reel) yeniden kurulmaz. */
const NOT_BUILT = new Set(['at', 'facing', 'mood', 'voice', 'aspect', 'hidden', 'heldBy']);
const buildKey = (spec) => JSON.stringify(spec, (k, v) => (NOT_BUILT.has(k) ? undefined : v));
export function createCharacter(spec = {}) {
  if (isBeast(spec)) { const o = beastOf(spec); return meshCache(`beast:${buildKey(spec)}${JSON.stringify(o)}`, () => createBeast(spec, { ...o, bubble: emoteBubble, addHat, addBow })); } // "style": "real" (beast.js)
  if (QUADS[spec.kind]) return createQuadruped(spec);
  if (spec.kind === 'person') return meshCache(`person:${buildKey(spec)}`, () => createPerson(spec, { bubble: emoteBubble })); // yarı gerçekçi insan (person.js)
  // "seed": aynı türün başka bir bireyi. Tohumun seçtikleri varsayılandır; elle yazılan her alan onları ezer.
  const V = spec.seed != null && spec.seed !== false ? variant(spec.kind ?? 'robot', spec.seed) : null;
  const { kind = 'robot', color = '#2ec4b6', accent = '#ff8a3d', headColor, skin, limbColor = '#3a3470', eye = '#7ff4ff', ears, hair, hairColor = '#5a3825', hat, hatColor, pattern, tail, nose, topper: topperKind, body: bodyKind, accessories = [], faceStyle, build, scale = 1, aspect = 16 / 9 } = { ...V, ...spec, build: { ...V?.build, ...spec.build }, faceStyle: { ...V?.faceStyle, ...spec.faceStyle } };
  const K = { ...(KINDS[kind] ?? KINDS.robot), ...build };
  checkWear(kind, hat, accessories, ACCESSORIES);
  if (V || spec.build) { K.shoulder = K.bodyR * (K.bodyScale?.[0] ?? 1) + 0.09; K.headY = 0.32 + (K.legLen ?? 0.18) + K.bodyR * 1.04 + K.bodyH; } // baş, yeni gövdenin üstüne oturur
  if (topperKind) K.topper = topperKind === 'none' ? null : topperKind;
  if (V?.belly != null && spec.belly == null) K.belly = V.belly;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  root.scale.setScalar(scale);
  // Bacaklar doğrudan iskelettedir (ayaklar yere basar); gövde, baş ve kollar kalça ekseninden (hipG) dönen üst gruptadır (up):
  // yürürken üst gövde eğilir, yana salınır, inip çıkar; ayaklar bundan etkilenmez.
  const hipG = new THREE.Group(), up = new THREE.Group();
  rig.add(hipG); hipG.add(up);
  const mBody = toon(color), mHead = toon(headColor ?? skin ?? K.skin ?? (K.head === 'box' ? '#f6f2ea' : color)), mAccent = toon(accent), mLimb = toon(limbColor), mWhite = toon('#f6f2ea');
  if (pattern != null && pattern !== false) {
    // Kumaş: gövde (ve kollu türlerde kollar) desenle kaplanır. Renk verilmezse gövde rengi ve vurgu rengi kullanılır.
    const p = typeof pattern === 'object' && !Array.isArray(pattern) ? pattern : { use: pattern };
    const pat = createPattern({ colors: p.palette == null ? [color, accent] : undefined, ...p });
    mBody.map = pat.use(Math.max(1, Math.round(1.9 / (p.scale ?? 0.6))), (1.3 / (p.scale ?? 0.6)) * pat.aspect);
    mBody.color.set('#ffffff');
  }
  // Yüz koyu mürekkeple çizilir: çok koyu bir kafada kaybolmasın diye kafa rengi bir miktar açılır.
  if (K.face === 'skin') { const hsl = mHead.color.getHSL({}); if (hsl.l < 0.3) mHead.color.setHSL(hsl.h, hsl.s, 0.34); }
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = up) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const legLen = K.legLen ?? 0.18, hip = 0.32 + legLen;
  hipG.position.y = hip; up.position.y = -hip;
  const bodyY = hip + K.bodyR * 0.7 + K.bodyH / 2;
  const torso = bodyKind === 'box'
    ? mesh(new RoundedBoxGeometry(K.bodyR * 2, K.bodyH + K.bodyR * 1.7, K.bodyR * 1.7, 5, K.bodyR * 0.38), mBody, 0, bodyY)
    : mesh(new THREE.CapsuleGeometry(K.bodyR, K.bodyH, 8, 24, 5), mBody, 0, bodyY);
  if (K.bodyScale) torso.scale.set(...K.bodyScale);
  // Omurga: gövdenin altı leğen kemiğiyle, üstü omuzlarla gider; arası bükülür.
  const spineW = (x, y) => 1 - smoothstep(bodyY - K.bodyH / 2 - K.bodyR * 0.35, bodyY + K.bodyH / 2 + K.bodyR * 0.1, y), bendSpine = bendyBody(torso, spineW);
  // Kuyruk
  const tz = -K.bodyR * (K.bodyScale?.[2] ?? 1), ty = bodyY - K.bodyH / 2 - K.bodyR * 0.25;
  // Kuyruk kendi ekseninden (gövdeye bağlandığı yer) döner: gövdeyi gecikmeyle izler.
  const tailG = new THREE.Group(); tailG.position.set(0, ty, tz); up.add(tailG);
  if (tail === 'ball') mesh(new THREE.SphereGeometry(0.13, 18, 12), mWhite, 0, 0, -0.05, tailG);
  if (tail === 'stub') mesh(new THREE.ConeGeometry(0.1, 0.26, 12), mBody, 0, 0.04, -0.1, tailG).rotation.x = -1.2;
  if (tail === 'long') { const t = mesh(new THREE.CapsuleGeometry(0.055, 0.5, 6, 12), mBody, 0, 0.2, -0.2, tailG); t.rotation.x = -0.75; mesh(new THREE.SphereGeometry(0.09, 14, 10), mAccent, 0, 0.46, -0.42, tailG); }
  if (tail === 'fluffy') { mesh(new THREE.SphereGeometry(0.2, 18, 12), mBody, 0, 0.12, -0.16, tailG).scale.set(0.9, 1.25, 0.9); mesh(new THREE.SphereGeometry(0.13, 16, 10), mWhite, 0, 0.36, -0.22, tailG); }
  const tailLive = tail === 'long' || tail === 'fluffy' ? 1 : tail === 'stub' ? 0.5 : 0; // ponpon gövdeye yapışıktır
  // Gövde aksesuarları
  const neckY = bodyY + K.bodyH / 2 + K.bodyR * 0.72;
  if (accessories.includes('bowtie')) for (const sd of [-1, 1]) { const b = mesh(new THREE.ConeGeometry(0.09, 0.16, 10), mAccent, sd * 0.08, neckY - 0.08, K.bodyR * 0.74); b.rotation.z = sd * Math.PI / 2; }
  if (accessories.includes('backpack')) { mesh(new RoundedBoxGeometry(K.bodyR * 1.3, K.bodyH + K.bodyR * 1.0, 0.24, 4, 0.08), mAccent, 0, bodyY + 0.03, tz - 0.1); mesh(new RoundedBoxGeometry(K.bodyR * 0.9, K.bodyR * 0.5, 0.08, 3, 0.03), mLimb, 0, bodyY - 0.06, tz - 0.24).userData.noOutline = true; }
  let bendBelly = null; const CH0 = K.bodyR * (K.bodyScale?.[2] ?? 1);
  if ((K.belly ?? true) && K.bodyR * 0.68 + 0.11 > CH0 + 0.006) { /* gövdenin içinde kalan leke hiç çizilmez: bükülen gövdenin yüzeyinde bir görünüp bir kaybolurdu */ const b = mesh(new THREE.SphereGeometry(0.2, 24, 16), mWhite, 0, bodyY + 0.02, K.bodyR * 0.68); b.scale.set(1, 1, 0.55); bendBelly = bendyBody(b, spineW); }
  if (K.wings) mesh(new THREE.ConeGeometry(0.13, 0.36, 12), mBody, 0, bodyY - 0.08, -K.bodyR - 0.08).rotation.x = -1.15; // kuyruk

  const head = new THREE.Group();
  head.position.set(0, K.headY, 0);
  root.userData.head = head; // vithree lint: yüzün kadrajı ve örtülmesi
  up.add(head);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 320;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  let face, headTop;
  if (K.head === 'box') {
    const [bw, bh, bd, br] = K.headBox ?? [1.2, 0.92, 0.96, 0.32];
    mesh(new RoundedBoxGeometry(bw, bh, bd, 6, Math.min(br, bh / 2 - 0.02)), mHead, 0, 0.5, 0, head);
    K.earX = bw / 2 + 0.04; K.faceZ = bd / 2 + 0.006;
    face = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.94, bw - 0.24), Math.min(0.59, bh - 0.3)), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, color: new THREE.Color(1.35, 1.35, 1.35) }));
    face.position.set(0, 0.5, K.faceZ);
    head.add(face);
    headTop = 0.5 + bh / 2 - 0.01;
    K.earY = 0.5; K.headHalf = [bw / 2, bh / 2];
    // Gözlük: ekrandaki gözlerin önünde iki çerçeve ve köprü.
    if (accessories.includes('glasses')) {
      const fw = Math.min(0.94, bw - 0.24), fh = Math.min(0.59, bh - 0.3), mG = toon('#f6f2ea'), gx = fw * 0.219, gy = 0.5 + fh * 0.1, gr = Math.min(fw * 0.17, fh * 0.36);
      for (const sd of [-1, 1]) mesh(new THREE.TorusGeometry(gr, 0.022, 8, 28), mG, sd * gx, gy, K.faceZ + 0.02, head).userData.noOutline = true;
      mesh(new THREE.CylinderGeometry(0.016, 0.016, Math.max(0.02, gx * 2 - gr * 2), 6), mG, 0, gy, K.faceZ + 0.02, head).rotation.z = Math.PI / 2;
    }
  } else {
    const r = K.headR;
    const skull = mesh(new THREE.SphereGeometry(r, 40, 28), mHead, 0, 0.46, 0, head);
    skull.scale.set(...(K.headScale ?? [1.08, 0.94, 0.96]));
    const hs = skull.scale;
    // Yüz: kafanın önüne oturan küre parçası (düz plaka gibi havada durmaz).
    face = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.012, 32, 20, Math.PI / 2 - 0.86, 1.72, Math.PI / 2 - 0.62, 1.12),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    skull.add(face);
    headTop = 0.46 + r * 0.9 * (hs.y / 0.94);
    K.earY = 0.46; K.headHalf = [r * hs.x, r * hs.y];
    // Burun: gözlerle ağız arasında küçük bir çıkıntı (ağız tuvalde kalır, dudak eşlemesi bozulmaz).
    const nz = r * hs.z * 0.985, ny = 0.46 + r * 0.02;
    if (nose === 'button') mesh(new THREE.SphereGeometry(r * 0.075, 14, 10), toon(INK), 0, ny, nz).userData.noOutline = true;
    if (nose === 'big') mesh(new THREE.SphereGeometry(r * 0.14, 16, 12), mAccent, 0, ny, nz + r * 0.02);
    if (nose === 'triangle') { const n = mesh(new THREE.ConeGeometry(r * 0.09, r * 0.12, 3), toon('#ff8fb3'), 0, ny, nz + r * 0.01); n.rotation.x = Math.PI; n.userData.noOutline = true; }
    // Gözlük: yüz yamasındaki gözlerin önünde iki çerçeve ve köprü.
    if (accessories.includes('glasses')) {
      const mG = toon(INK), gx = r * 0.33 * hs.x, gy = 0.46 + r * 0.125 * hs.y, gz = r * hs.z * 0.93;
      for (const sd of [-1, 1]) { const f = mesh(new THREE.TorusGeometry(r * 0.2, r * 0.028, 8, 28), mG, sd * gx, gy, gz + r * 0.04, head); f.rotation.y = sd * 0.3; f.userData.noOutline = true; }
      mesh(new THREE.CylinderGeometry(r * 0.02, r * 0.02, gx * 0.9, 6), mG, 0, gy, gz + r * 0.09, head).rotation.z = Math.PI / 2;
    }
  }
  face.userData.noOutline = true;
  // Atkı: başla gövdenin buluştuğu yerde, ikisinin de dışında kalacak genişlikte bir halka ve önde sarkan ucu.
  // (Sabit yarıçaplı halka büyük başlı türlerde başın içinde kalıyor, hiç görünmüyordu.)
  let scarfEnd = null;
  if (accessories.includes('scarf')) {
    const bTop = bodyY + K.bodyH / 2, hc = K.headY + K.earY, [hw, hh] = K.headHalf, ys = K.head === 'box' ? Math.min(bTop + K.bodyR * 0.5, hc - hh - 0.1) : clamp((bTop + K.bodyR + hc - hh) / 2, bTop, bTop + K.bodyR * 0.9); // kutu kafa boynu örter: atkı göğse iner
    const rb = Math.sqrt(Math.max(0, K.bodyR ** 2 - Math.max(0, ys - bTop) ** 2)) * (K.bodyScale?.[0] ?? 1), rh = K.head === 'box' ? 0 : hw * Math.sqrt(Math.max(0, 1 - ((ys - hc) / hh) ** 2)) * 0.96;
    const rs = Math.max(rb, rh, 0.14) + 0.035, sc = mesh(new THREE.TorusGeometry(rs, 0.075, 10, 28), mAccent, 0, ys, 0);
    sc.rotation.x = Math.PI / 2;
    scarfEnd = new THREE.Group(); scarfEnd.position.set(rs * 0.45 - 0.02, ys - 0.03, rs * 0.92); up.add(scarfEnd); // sarkan uç düğümden sallanır
    mesh(new RoundedBoxGeometry(0.13, 0.3, 0.06, 3, 0.03), mAccent, 0, -0.14, 0, scarfEnd);
  }
  // Kulaklık: başın üstünden geçen bant ve iki yanda kulak yastıkları. Fiyonk: başın sağ üstünde.
  if (accessories.includes('headphones')) {
    const [hw, hh] = K.headHalf, ex = hw + 0.035;
    const band = mesh(new THREE.TorusGeometry(ex, 0.04, 8, 30, Math.PI), mLimb, 0, K.earY, 0, head); band.scale.y = (hh + 0.05) / ex;
    for (const sd of [-1, 1]) { const c = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 22), mAccent, sd * (ex + 0.02), K.earY, 0, head); c.rotation.z = Math.PI / 2; }
  }
  if (accessories.includes('bow')) addBow(mesh, head, mAccent, K.headHalf[0] * 0.62, K.earY + K.headHalf[1] * (K.head === 'box' ? 1.08 : 0.86), K.head === 'box' ? K.faceZ * 0.7 : K.headHalf[0] * 0.3, 1.15);

  // Gaga: üst parça sabit, alt parça konuşurken açılır.
  let beakLow = null;
  if (K.beak) {
    const r = K.headR, bz = r * 0.9, by = 0.46 - r * 0.2;
    const up = mesh(new THREE.ConeGeometry(0.13, 0.3, 14), mAccent, 0, by + 0.02, bz + 0.1, head); up.rotation.x = Math.PI / 2; up.scale.set(1.15, 1, 0.6);
    beakLow = new THREE.Group(); beakLow.position.set(0, by - 0.03, bz - 0.02); head.add(beakLow);
    const lo = mesh(new THREE.ConeGeometry(0.11, 0.24, 14), mAccent, 0, 0, 0.1, beakLow); lo.rotation.x = Math.PI / 2; lo.scale.set(1.1, 1, 0.45);
  }

  // Saç: kafatasını saran küre parçaları; alın açıkta kalsın diye arkaya yatırılır.
  const hairKind = hair ?? K.hair ?? 'none', pigtails = [];
  let hairG = null;
  if (hairKind !== 'none' && K.head === 'ball') {
    const r = K.headR, mHair = toon(hairColor), hg = new THREE.Group();
    if (hairKind === 'bob' || hairKind === 'long') hairG = hg;
    hg.position.set(0, 0.46, 0); hg.scale.set(...(K.headScale ?? [1.08, 0.94, 0.96])); head.add(hg);
    const cap = (theta, tilt) => { const m = mesh(new THREE.SphereGeometry(r * 1.05, 36, 22, 0, Math.PI * 2, 0, theta), mHair, 0, 0, 0, hg); m.rotation.x = tilt; return m; };
    cap(Math.PI * 0.5, -0.42);
    // Küt ve uzun saç: kâkülün arkasında, yüzü açık bırakan bir perde (kürenin yalnızca arka yayı).
    if (hairKind === 'bob' || hairKind === 'long') mesh(new THREE.SphereGeometry(r * 1.05, 36, 22, Math.PI - 0.5, Math.PI + 1.0, 0, Math.PI * (hairKind === 'long' ? 0.86 : 0.68)), mHair, 0, 0, 0, hg).material.side = THREE.DoubleSide;
    if (hairKind === 'spiky') for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, c = mesh(new THREE.ConeGeometry(0.11, 0.3, 8), mHair, Math.sin(a) * r * 0.5, r * 0.92, Math.cos(a) * r * 0.5 - 0.08, hg); c.rotation.set(Math.cos(a) * 0.5 - 0.2, 0, -Math.sin(a) * 0.5); }
    if (hairKind === 'bun') mesh(new THREE.SphereGeometry(r * 0.36, 20, 14), mHair, 0, r * 1.12, -r * 0.3, hg);
    if (hairKind === 'pigtails') for (const sd of [-1, 1]) { // her örgü bağlandığı yerden sallanır
      const pg = new THREE.Group(); pg.position.set(sd * r * 0.98, r * 0.42, -r * 0.15); hg.add(pg); pigtails.push([pg, sd]);
      mesh(new THREE.SphereGeometry(r * 0.3, 20, 14), mHair, sd * r * 0.1, -r * 0.32, 0, pg).scale.set(0.85, 1.25, 0.85);
    }
  }

  const earKind = ears ?? K.ears, earsLive = [];
  for (const s of [-1, 1]) {
    const hx = K.headScale?.[0] ?? 1, er = K.headR ?? 0.5;
    if (earKind === 'bolts') mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 24), mAccent, s * (K.earX ?? 0.64), 0.5, 0, head).rotation.z = Math.PI / 2;
    if (earKind === 'horns') { const e = mesh(new THREE.ConeGeometry(0.09, 0.3, 12), mAccent, s * (K.head === 'box' ? (K.earX ?? 0.6) * 0.6 : er * 0.55 * hx), headTop + 0.08, -0.02, head); e.rotation.z = -s * 0.35; }
    if (earKind === 'round') mesh(new THREE.SphereGeometry(0.24, 20, 14), mHead, s * (K.head === 'box' ? (K.earX ?? 0.6) * 0.85 : er * 0.82 * hx), headTop + 0.02, -0.06, head).scale.set(1, 1, 0.35);
    // Oynak kulaklar dibinden döner (base: dinlenme açısı, hang: aşağı sarkar, soft: gevşek yay); gövdeyi gecikmeyle izlerler.
    const earPivot = (x, y, z, base, hang, soft) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = base; head.add(g); earsLive.push({ g, s, base, hang, soft }); return g; };
    if (earKind === 'floppy') mesh(new THREE.CapsuleGeometry(0.1, 0.34, 6, 14), mLimb, 0, -0.22, 0, earPivot(s * (er * hx - 0.048), 0.575, -0.02, s * 0.22, true, 1)).scale.set(1, 1, 0.6);
    if (earKind === 'bunny') mesh(new THREE.CapsuleGeometry(0.1, 0.46, 6, 14), mHead, 0, 0.24, 0, earPivot(s * 0.222, headTop - 0.017, -0.05, -s * 0.16, false, 1));
    if (earKind === 'bear') mesh(new THREE.SphereGeometry(0.19, 20, 14), mHead, s * 0.44, headTop - 0.08, -0.04, head);
    if (earKind === 'human') mesh(new THREE.SphereGeometry(0.1, 16, 12), mHead, s * K.headR * 1.04, 0.42, 0, head).scale.set(0.55, 1, 0.8);
    if (earKind === 'cat') mesh(new THREE.SphereGeometry(0.2, 16, 12), mHead, 0, 0.2, 0, earPivot(s * 0.2914, headTop - 0.208, -0.04, -s * 0.35, false, 0)).scale.set(0.75, 1.25, 0.5);
  }
  const topper = new THREE.Group();
  topper.position.set(0, headTop, 0);
  head.add(topper);
  let bulbMat = null;
  // Şapka: her türe takılabilir; takılıysa türün kendi tepe süsü çizilmez.
  let hatG = null, hatY = 0;
  if (hat) {
    hatG = addHat(mesh, head, { hat, hatColor, accent, mWhite, w: K.head === 'box' ? 0.5 : K.headR * 0.86, y: headTop - (K.head === 'box' ? 0.03 : K.headR * 0.22) });
    hatY = hatG.position.y;
  } else if (K.topper === 'tuft') {
    for (const sd of [-1, 0, 1]) { const f = mesh(new THREE.CapsuleGeometry(0.035, 0.16, 4, 8), mBody, sd * 0.07, 0.06, 0, topper); f.rotation.z = -sd * 0.45; }
  } else if (K.topper === 'twin') {
    for (const sd of [-1, 1]) { const a = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8), mLimb, sd * 0.14, 0.12, 0, topper); a.rotation.z = -sd * 0.3; mesh(new THREE.SphereGeometry(0.07, 16, 10), mAccent, sd * 0.18, 0.26, 0, topper); }
  } else if (K.topper === 'antenna') {
    mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), mLimb, 0, 0.16, 0, topper);
    bulbMat = toon(accent, { emissive: accent, emissiveIntensity: 1.2 });
    mesh(new THREE.SphereGeometry(0.1, 20, 14), bulbMat, 0, 0.38, 0, topper);
  } else if (K.topper === 'sprout') {
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), toon('#3fa873'), 0, 0.08, 0, topper);
    for (const s of [-1, 1]) { const leaf = mesh(new THREE.SphereGeometry(0.11, 16, 12), toon('#6ddc7a'), s * 0.1, 0.2, 0, topper); leaf.scale.set(1.2, 0.45, 0.7); leaf.rotation.z = s * 0.5; }
  }

  const armLen = K.armLen ?? 0.3, shoulderY = bodyY + K.bodyH / 2 + K.bodyR * 0.3;
  const mArm = K.sleeves || K.wings ? mBody : mLimb;
  // Kol: omuz → dirsek → el. ARM: film.js'in eşyayı ve okşamayı hesapladığı omuz–el uzaklığı; kemikler ondan biraz uzundur, eli o uzaklıktayken dirsek hafif kırıktır.
  const ARM = armLen + 0.17, LONG = K.wings ? 1 : ARM < 0.4 ? 0.58 / ARM : 1 /* kısa kol (damla), uzanırken ötekilerin kolu kadar uzar: yoksa el iri başın altında kalıyor, kimseye değmiyordu */, ARM_T = ARM * 1.07, UP_L = ARM_T * 0.52, FORE_L = ARM_T * 0.48;
  const arm = (s) => {
    const S0 = [s * K.shoulder, shoulderY, 0], tube = K.wings
      ? bendyLimb([S0, add3(S0, [0, -UP_L, 0]), add3(S0, [0, -ARM_T, 0])], [0.066, 0.09, 0.05], mArm, { wide: 2.6, thin: 0.75, normal: [0, 0, 1] })
      : bendyLimb([S0, add3(S0, [0, -UP_L, 0]), add3(S0, [0, 0.06 - ARM_T, 0])], [0.094, 0.086, 0.074], mArm);
    up.add(tube);
    const hand = new THREE.Group(), elbow = new THREE.Object3D(), shoulder = new THREE.Object3D(); hand.position.set(S0[0], S0[1] - ARM, 0); shoulder.position.set(...S0); up.add(hand, elbow, shoulder);
    if (!K.wings) { // avuç ve başparmak: −y önkolun yönü, +z başparmağın yanı
      const mHand = K.head === 'box' ? mWhite : mHead; mesh(new THREE.SphereGeometry(0.132, 20, 14), mHand, 0, 0, 0, hand).scale.set(0.84, 1.04, 0.96);
      const th = mesh(new THREE.CapsuleGeometry(0.041, 0.05, 5, 10), mHand, 0, -0.045, 0.112, hand); th.rotation.x = -0.5;
    }
    return { s, S0, tube, hand, elbow, shoulder };
  };
  const armL = arm(1), armR = arm(-1);
  // Bacak: kalça yuvası leğen kemiğindedir (pel), ayak bileği (ankle) yürüyüşün verdiği yerdedir; diz ikisinin arasında çözülür.
  const LEG_X = 0.19, HIP_SHIFT = 0.08, La = legLen + 0.15, SHORT = 0.6 * (1 - smoothstep(0.25, 0.41, La)) /* koşarken: kısa bacağın ayağı arkada ne kadar alçak kalır */; // La: ayakta dururken kalçadan bileğe; taban bileğin 0,17 altındadır
  const LEG_T = La * 1.012, pel = new THREE.Object3D(); pel.rotation.order = 'YXZ'; pel.position.y = hip; rig.add(pel);
  const leg = (s) => {
    const x = s * LEG_X, ankle = new THREE.Group(), knee = new THREE.Object3D(); ankle.rotation.order = 'YXZ';
    const tube = bendyLimb([[x, hip, 0], [x, hip - La / 2, 0.01], [x, hip - La, 0]], [0.112, 0.1, 0.086], mLimb); rig.add(tube, ankle, knee);
    ankle.position.set(x, hip - La, 0);
    mesh(new RoundedBoxGeometry(0.27, 0.17, 0.4, 4, 0.08), mAccent, 0, -0.085, 0.07, ankle);
    tube.userData.ankle = ankle; // sınama ayağın yere değen noktasını buradan okur
    return { s, x, tube, ankle, knee };
  };
  const legL = leg(1), legR = leg(-1);

  const bubble = emoteBubble(root);
  const height = K.headY + headTop + 0.1;
  // Hareket ölçümünün okuduğu noktalar (bkz. motionprobe.js): [ad, nesne, yerel nokta, ayak adı?].
  root.userData.joints = [['head', head, [0, 0.46, 0]], ['body', torso, [0, 0, 0]], ['left hand', armL.hand, [0, 0, 0]], ['right hand', armR.hand, [0, 0, 0]], ['left elbow', armL.elbow, [0, 0, 0]], ['right elbow', armR.elbow, [0, 0, 0]], ...[['left', legL], ['right', legR]].flatMap(([s, l]) => [[`${s} heel`, l.ankle, [0, -0.17, -0.13], s], [`${s} toe`, l.ankle, [0, -0.17, 0.27], s], [`${s} knee`, l.knee, [0, 0, 0]]]), ...earsLive.map((E) => [`${E.s > 0 ? 'left' : 'right'} ear`, E.g, [0, E.hang ? -0.4 : 0.4, 0]])];

  root.userData.arm = { shoulder: armR.shoulder, hip: hipG, L: ARM * LONG, r: K.wings ? 0.05 : 0.135 }; // film.js → armGeo: okşayan elin ölçüleri

  outline(root, { aspect });
  const paint = K.face === 'screen' ? (c, e) => drawScreenFace(c, 512, 320, e, eye, faceStyle) : (c, e) => drawSkinFace(c, 512, 320, e, faceStyle);
  const draw = (e) => blendFace(g, 512, 320, e, paint);
  // Yürüyüş çözücüsünün çıktısı ve girdisi: her apply() baştan doldurur (kareler arasında anlam taşımaz).
  const gait = { L: {}, R: {} }, hopG = { L: {}, R: {} }, W = { len: La, hip: HIP_SHIFT, pivot: true };
  const ZERO = [0, 0];
  // ── Eklemler ──
  const c1 = (v, m) => Math.max(-m, Math.min(m, v)), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Matrix4(), _fm = new THREE.Matrix4(), _fi = new THREE.Matrix4(), _v = new THREE.Vector3(), _T = new THREE.Matrix4().makeTranslation(0, -hip, 0);
  const at3 = (M, q) => { _v.set(q[0], q[1], q[2]).applyMatrix4(M); return [_v.x, _v.y, _v.z]; };
  /** Kolun yönü (üst gövde uzayında): öne-arkaya (sw) ve yana (ab) açılardan. */
  const armDir = (s, sw, ab) => [s * Math.sin(ab), -Math.cos(ab) * Math.cos(sw), -Math.cos(ab) * Math.sin(sw)];
  // Başın ve gövdenin ölçüleri: el yüze, göğse ve göbeğe bunlara göre gider.
  const HC = K.headY + K.earY, [HW, HH] = K.headHalf, HD = K.faceZ ?? HW * 0.9, CH = K.bodyR * (K.bodyScale?.[2] ?? 1), CW = K.bodyR * (K.bodyScale?.[0] ?? 1), CHEST = bodyY + K.bodyH * 0.3;
  const PALM = 0.12 + 0.2 * Math.min(1, Math.max(0, HW * 1.1 / ARM_T - 0.9)); // yüz avuca iner: kol başa göre kısaldıkça daha çok
  const place = (o, y, z, x) => { _m.makeBasis(_v.set(...x), _w.set(...y), _u.set(...z)); o.quaternion.setFromRotationMatrix(_m); }, _w = new THREE.Vector3(), _u = new THREE.Vector3();
  /**
   * Eyleme özel el yeri: [yer, dirseğin yönü, pay (0–1), yüze ya da gövdeye değer mi (2: iri başın önüne yetişmek için kol esner), elin yönündeki ek]. Eylem açıları (film.js) kolun genel duruşunu verir; burada el gerçek hedefine gider.
   * main: eylemi yapan kol mu, free: elinde eşya yok.
   */
  const gesture = (A, act, main, t) => {
    const { s, S0 } = A, u = act.u ?? 0, e = act.env ?? 0;
    switch (act.type) {
      case 'wave': if (!main) return null; { // üst kol yana kalkar ve durur, önkol dirsekten sallanır, el biraz geriden gelir
        const o = Math.sin(u * Math.PI * 7), E = add3(S0, unit3([s * 0.93, 0.3 + 0.05 * o, 0.2]), UP_L), b = 0.3 + 0.5 * o; return [add3(E, unit3([s * Math.sin(b), Math.cos(b), 0.12]), FORE_L), [s, -0.5, -0.1], e, 0, [s * -0.55 * Math.cos(u * Math.PI * 7 - 0.4), 0, 0]]; }
      case 'think': return main ? [[s * HW * 0.16, HC - HH * 0.82, HD * 0.93 + 0.1], [s * 0.6, -1, 0.1], e, 1] : [[-s * CW * 0.35, CHEST - 0.16, CH + 0.1], [s * 0.9, -0.6, -0.2], 0.9 * e, 1]; // öteki el dirseği destekler
      case 'facepalm': return main ? [[s * HW * 0.1, HC - HH * 0.04, HD + 0.09] /* avuç iki gözün arasına oturur; kısa kol oraya uzar, baş da eğilir (PALM) */, [s * 0.9, -0.7, 0.35], e, 2] : null;
      case 'yawn': return main ? [[s * HW * 0.1, HC - HH * 0.5, HD + 0.12], [s * 0.35, -0.7, 0.9], smoothstep(0.1, 0.34, u) * (1 - smoothstep(0.6, 0.86, u)), 2] : null;
      case 'clap': { const open = 0.5 + 0.5 * Math.cos(u * Math.PI * 6); const x = 0.095 + 0.2 * open, zr = Math.sqrt(Math.max(0, (0.97 * ARM_T) ** 2 - (Math.abs(A.S0[0]) - 0.095) ** 2 - (CHEST + 0.02 - A.S0[1]) ** 2)); return [[s * x, CHEST + 0.02, Math.max(CH + 0.1, Math.min(CH + 0.24, zr))] /* avuçlar kolun yetiştiği yerde buluşur */, [s, -0.45, -0.3], e, 1.6, [s * 0.3 * Math.sin(u * Math.PI * 6), 0, 0]]; }
      case 'laugh': return [[s * CW * 0.42, bodyY - 0.02, CH + 0.09], [s, -0.25, -0.35], 0.9 * e, 1]; // karnını tutar
      case 'shrug': { const k = Math.sin(Math.PI * u); return [add3(S0, [s * ARM * 0.62, -ARM * 0.34, ARM * 0.55]), [s * 0.15, -1, -0.35], k * k * (3 - 2 * k), 0, [s * 0.9, 0.5, 0.3]]; } // dirsek gövdede, avuçlar yana açılır
      case 'eat': return act.held || act.eat ? null : [[s * HW * 0.14, HC - HH * 0.55, HD + 0.11], [s * 0.4, -0.8, 0.8], e, 2];
      case 'shiver': return [[-s * CW * 0.5, CHEST + 0.04 * s, CH * 0.8 + 0.12 + 0.05 * s], [s * 0.8, -0.8, 0.2], e, 1]; // kollarını kavuşturur
      case 'surprise': return [add3(S0, [s * ARM * 0.72, ARM * 0.28, ARM * 0.46]), [s, -0.9, -0.1], 0.85 * e, 0];
      case 'sad': return [add3(S0, [s * 0.02, -ARM * 1.03, ARM * 0.16]), [s * 0.2, -0.2, -1], e, 0];
      default: return null;
    }
  };
  // Yürürken dirseğin kırılması: [duruş, öne giderken eklenen]. Koşan dirseğini dik açıda tutar.
  const KNEE_UP = { march: 1.35, stomp: 1.45, sneak: 1.1 }; // ayağı geride sürümeyen, dizini öne kaldıran yürüyüşler (kaldırma çarpanı)
  const ELBOW = { walk: [0.12, 0.5], bouncy: [0.35, 0.7], skip: [0.45, 0.8], shuffle: [0.02, 0.1], tired: [0, 0.14], sneak: [1.35, 0.1], march: [0.3, 1.1], stomp: [0.75, 0.5], run: [1.25, 0.45] };

  const soles = [[0, 0, 0, 0], [0, 0, 0, 0]]; let free = false, drop = 0; // son pozun tabanları (iskelet uzayı), ayakların serbestliği ve yatan iskeletin yüksekliği
  return {
    root, kind, height: height * scale,
    stepper: [0.9, kind.length * 0.37 % 1], // adımının ağırlığı ve önce hangi ayağı attığı (planSteps)
    /** Pozun iki ayağının yerdeki yeri (person.js → solesAt ile aynı): pozu uygular. */
    ball: 0.27 * scale, // bilekten parmak ucuna (planSteps: parmak kökünde dönüş)
    solesAt(p, out, o = 0) {
      this.apply(p); const ry = p.rotY ?? 0, c = Math.cos(ry), n = Math.sin(ry);
      for (const [i, g] of soles.entries()) { const x = g[0] * scale, z = g[2] * scale; out[o + i * 4] = (p.x ?? 0) + x * c + z * n; out[o + i * 4 + 1] = ((p.y ?? 0) + g[1] + drop) * scale; out[o + i * 4 + 2] = (p.z ?? 0) - x * n + z * c; out[o + i * 4 + 3] = ry + g[3]; }
      return free;
    },
    /**
     * { x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt, armL, armR, swingL, swingR,
     *   walk: { phase, amount, run, gait, F, duty, dir, lean, bank }, topper, bulb, visible, breath, weight, toes, tuck,
     *   face: { mood: 'normal'|'happy'|'sad'|'wow'|'angry'|'scared'|'sleepy'|'shy'|'proud'|'disgusted'|'curious', blink, lookX, lookY, mouth, vis: { w, t, g }, brow: { raise, slant }, pupil },
     *   sec: { f, s, y, yaw, pitch } (ikincil hareket: [sıkı yay, gevşek yay]), emote: { char, k } }
     * Saf: yalnız p'ye bağlıdır.
     */
    apply(p) {
      root.visible = p.visible ?? true;
      const wk = p.walk ?? ZERO, w = wk.amount ?? 0, ph = wk.phase ?? 0, sit = p.sit ?? 0, toes = p.toes ?? 0, tuck = p.tuck ?? 0;
      const G = GAITS[wk.gait] ?? (wk.run ? GAITS.run : GAITS.walk), S = p.sec, wgt = (p.weight ?? 0) * (1 - sit), br = p.breath ?? 0;
      const lockL = Math.max(p.armLock ?? 0, p.armLockL ?? 0), lockR = Math.max(p.armLock ?? 0, p.armLockR ?? 0);
      root.position.set(p.x ?? 0, (p.y ?? 0) * scale, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;

      const act = p.act, type = act?.type, pose = Math.min(1, p.patK ?? 0), py = p.y ?? 0;
      // Devrilen (yana ya da sırtüstü) tek parça döner; ayakta eğilen ise ayaklarını yerde bırakır, kalçadan ve belden bükülür.
      const wl = wk.lean ?? 0, f0 = (p.lean ?? 0) - wl, fk = Math.max(smoothstep(0.3, 1.3, -f0), smoothstep(0.25, 1.3, Math.abs(p.tilt ?? 0))), ff = f0 * (1 - fk), tt = (p.tilt ?? 0) * (1 - fk), stand = (1 - sit) * (1 - fk);
      rig.rotation.set(f0 * fk, 0, (p.tilt ?? 0) * fk);
      rig.position.y = 0.8 * HW * Math.max(Math.abs(Math.sin(rig.rotation.x)), Math.abs(Math.sin(rig.rotation.z))) ** 2; // yatan karakter yere gömülmez: iri başı ve gövdesi yerin üstünde kalır

      // Ayaklar. Ayakta: yan yana, düz. Parmak ucunda (toes) topuklar kalkar, gövde onunla yükselir.
      const rho0 = 0.45 * toes, ank0 = 0.17 * Math.cos(rho0) + 0.27 * Math.sin(rho0), tn = wk.turn, F = [[0, ank0, rho0, 0], [0, ank0, rho0, 0]]; // [öne uzaklık, bileğin yüksekliği, ayağın eğimi, kalçanın öne payı]
      const soft = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return b + (a - b) * h - k * h * (1 - h); };
      let dy = ank0 - 0.17, bounce = 0, osc = 0, dl = 0, dk = 0;
      if (w > 0 && wk.F != null) {
        // Yürüyüş: yerdeki ayak dünyada kıpırdamaz (faz mesafeyle orantılı), havadaki ayak yay çizer; gövde çöker ve yükselir.
        // Ayaklar gidiş yönünde basar (dl); gövde kameraya dönük (üç çeyrek) kalabilir.
        W.F = wk.F; W.duty = wk.duty ?? 0.5; W.lift = G.lift * w * Math.min(1, 0.45 + 1.2 * La) * (KNEE_UP[wk.gait] ?? 1); W.roll = G.roll * w * 0.82; W.hop = G.hop * w; W.bounce = G.bounce; W.crouch = G.crouch; W.heelOff = wk.run || KNEE_UP[wk.gait] ? 0.7 : 0.55; W.flat = wk.run ? 0.24 : 0.5; /* taban bir karede yere çarpmaz, topuk bir karede fırlamaz: ikisi de üç dört kareye yayılır */ W.toe = 0.42; W.early = KNEE_UP[wk.gait] ? 0 : 0.2;
        if (wk.gait === 'skip') { // gerçek sekme: adım, aynı ayakla sıçrama (motion.js → skipGait)
          const k = smoothstep(0, 0.5, w), hop = 0.30 * La + 0.05; skipGait(ph, { S: (wk.F / W.duty) * (wk.over ?? 1), len: LEG_T * 0.92, hop, dip: 0.17 * La, brief: true, ext: 0.2 * La, span: wk.span }, hopG);
          [hopG.L, hopG.R].forEach((g, i) => { g.rho *= Math.min(1, La / 0.72); /* kısa bacakta ayağın eğimi dizi kalçaya yapıştırır */ const q = Math.abs(g.rho); F[i] = [g.d + Math.sign(g.rho) * ((g.rho > 0 ? 0.27 : 0.13) * (1 - Math.cos(q)) + 0.17 * Math.sin(q)) * k, ank0 + (g.h + 0.17 * (Math.cos(g.rho) - 1) + (g.rho > 0 ? 0.27 : 0.13) * Math.sin(Math.abs(g.rho))) * k, rho0 + g.rho * k, 0]; });
          dy = hopG.dy * k; bounce = (hopG.air ? 1 : Math.min(0, hopG.dy) / (0.17 * La)) * w; osc = 0.3 * hopG.dy * k;
        } else {
        bipedGait(ph, W, gait);
        if (wk.feet) { // yerinden atılan adım (sokulma, kapı eşiği): ayakların yeri döngüden değil açık plandan gelir (film.js → stepFeet), basan ayak kaymaz
          for (const [i, g] of [wk.feet.L, wk.feet.R].entries()) { const far = Math.abs(g.d) / La, r = g.rho - (g.d > 0 ? 0.3 : -0.75) * smoothstep(0.35, 1.1, far) /* geride kalan ayağın topuğu kalkar, öndeki topukla basar: gövde çömelmez */, q = Math.abs(r), toe = r > 0 ? 0.27 : 0.13; F[i] = [g.d + Math.sign(r) * (toe * (1 - Math.cos(q)) + 0.17 * Math.sin(q)), ank0 + g.h + 0.17 * (Math.cos(r) - 1) + toe * Math.sin(q), rho0 + r, 0]; }
          dy = -0.05 * La * w;
        } else {
        [gait.L, gait.R].forEach((g, i) => { F[i] = [g.d + (KNEE_UP[wk.gait] ? 0.5 * g.h * (KNEE_UP[wk.gait] - 0.6) : 0), g.py - La * Math.cos(g.th), g.rho + (KNEE_UP[wk.gait] ? 0.1 : 0.4) * w * (g.h / (g.h + 1.5 * La)) */* ayak kalkarken bilek kademeli çevrilir */ 1 * (0.5 - 0.5 * Math.tanh(g.d / 0.12)), g.hz]; });
        dy = (gait.dy + 0.3 * gait.drop) * w; bounce = Math.sin(2 * Math.PI * (gait.sigma - 0.37)) * w; osc = G.bounce * gait.drop * 0.6 * bounce; } }
        dl = Math.atan2(Math.sin((wk.dir ?? 0) - root.rotation.y), Math.cos((wk.dir ?? 0) - root.rotation.y)) * (wk.feet ? 1 : Math.min(1, w * 3));
        dk = wk.feet ? 0 : facingOf(wk.dir - root.rotation.y) * Math.min(1, w * 3); // diz, ayak ve leğen: gövde yola ters dönerken yarım tur atlamaz
      } else if (w > 0) { const a = Math.sin(ph) * 0.75 * w; F[0][0] = -La * Math.sin(a); F[1][0] = La * Math.sin(a); for (const [i, q] of [[0, Math.cos(ph)], [1, -Math.cos(ph)]]) F[i][1] += 0.1 * w * Math.max(0, -q); } // adım bilgisi yoksa (elle verilen poz): yerinde salınım

      // Ezilme: yarısını dizler alır (çömelme), kalanı gövdenin hacmini koruyan yassılmasıdır. Uzama olduğu gibi kalır. Yürürken çökme anında hafif ezilir, yükselirken uzar.
      const sq = (p.squash ?? 1) * (1 + 0.03 * G.bounce * bounce), give = sq < 1 ? 0.55 * stand : 0, [sx, sy, sz] = squashScale(1 - (1 - sq) * (1 - give)), deep = (0.55 + 0.17 * (p.squat ?? 0)) * La /* yerden eşya alan daha derin çömelir */;
      const crouch = deep * Math.tanh(((1 - sq) * give * 0.75 * shoulderY /* iniş ve yaylanma tek karede bitmesin: gövde dizlere ağırlığından az çöker */ + (p.crouch ?? 0) * 0.3 * La * stand + 0.9 * La * Math.sin(Math.PI * Math.min(1, Math.max(Math.abs(p.tilt ?? 0), -f0) / 1.45)) ** 2 * (type === 'fall' ? 1 : 0)) / deep); // düşerken dizler önce çözülür
      rig.scale.set(sx, sy, sz);
      const tk = tuck * (1 - sit), air = stand * smoothstep(0.03, 0.3, py) * (1 - Math.min(1, tk * 1.2)), glee = type === 'laugh' ? act.env * stand : 0; // glee: gülerken ayaklar yerde kalır, dizler yaylanır

      // Boştaki ayak (insandaki gibi, person-body.js → LO): ağırlık öteki bacağa geçince kalkıp öne ya da (dansta) yana basar; tek ayakta dönüşte (pvt) bilekte çekilidir. few: kısa yer değiştirmenin adımları (film.js → planFew).
      const gv = p.groove ?? 0, pvt = p.pivot ?? 0, ease = stand * (1 - w) * (1 - tk) * (p.loose ?? 0), LO = [1, -1].map((s) => smoothstep(0, 1, (-s * (p.weight ?? 0) - 0.06 * (1 - gv)) / (0.56 + 0.4 * gv)) * ease), few = tn?.s && w < 1 ? [0, 1].map((i) => (tn.u[i] < 0 ? 0 : Math.sin(Math.PI * tn.u[i]) ** 1.2 * clamp(tn.m[i] / 0.22) * (1 - 0.55 * smoothstep(0.45, 1.1, tn.m[i])) /* uzun adımda ayak alçaktan geçer: kısa bacak altında katlanıp dizi bir karede fırlatmaz */ * (1 - w) * (1 - sit))) : null, fewF = few ? clamp((tn.s[0][1] - tn.s[1][1]) / 0.5, -1, 1) * (1 - sit) : 0;
      // Leğen kemiği: ağırlık basan bacağa kayar, boştaki yan düşer; öne giden bacağın yanı öne döner. Eğilirken kalça geriye gider (denge); okşarken uzanış için öne (film.js → toonShoulder).
      const hx = 0.055 * wgt * (1 + 0.5 * gv) * (1 - 0.7 * pvt) + (few ? 0.05 * (few[1] - few[0]) : 0), sway = G.sway * 1.35 * Math.cos(ph) * w, hy = hip * Math.cos(ff), bend = wl + ff, sn = Math.sin(ph);
      pel.position.set(hx + sway - 0.55 * hip * Math.sin(tt), 0, (pose - 0.32 * (1 - pose)) * hip * Math.sin(ff) * (1 - sit) - 0.22 * crouch);
      pel.rotation.set(bend * (0.35 + 0.3 * sit) - 0.12 * sit, 0.2 * Math.min(1, G.A * 1.2) * sn * w + 0.35 * dk, 0.075 * Math.cos(ph) * w * Math.min(1.4, 0.6 + G.bounce) + 0.09 * wgt + tt * 0.35);
      // Ayak bileklerinin yeri.
      const floor = sit > 0 ? -Math.min(0, py) : 0, step = 4 * sit * (1 - sit), ank = [legL, legR].map((l, i) => {
        const [d, y, , hz] = F[i], tr = tn ? tn.d[i] : 0, tp = wk.feet ? 0 : tr /* açık planlı adımın yolu dünyadadır, ayağın dönüklüğüyle dönmez */, lift = tn ? tn.k[i] * 0.07 : 0, side = i ? -1 : 1;
        const lo = LO[i], lx = l.x * (1 - 0.8 * pvt * (1 - lo)) + side * lo * (0.02 + 0.13 * gv), x = (few ? tn.s[i][0] * (1 - sit) : 0) + lx * Math.cos(tr + dk) /* iki ayak yolun iki yanındadır, gövdenin değil: gövde adım sırasında dönerken basan ayak sürüklenmez */ + Math.sin(dl) * hz + Math.sin(dl + tp) * (d - hz), z = Math.cos(dl) * hz + Math.cos(dl + tp) * (d - hz) - lx * Math.sin(tr + dk) + lo * (0.09 * (1 - gv) * (1 - pvt) - 0.05 * pvt) + (few ? tn.s[i][1] * (1 - sit) : 0);
        const yc = w > 0 ? soft(y, ank0 + (wk.run ? Math.max(0.07, La * (0.62 - SHORT * clamp(-d / La - 0.1, 0, 0.5)) + Math.min(0, dy)) : La * (KNEE_UP[wk.gait] ? 0.5 : 0.78) + Math.min(0, dy)), 0.05) : y; /* koşan kısa bacak ayağını arkada kalçaya kadar kaldırınca diz bir karede alttan öne savruluyordu: ayak arkadayken alçak kalır, ucu yere batmasın diye taban düzleşir */ if (wk.run && w > 0 && y - yc > 1e-4) { const r = F[i][2], tip = (r > 0 ? 0.27 : 0.13) * Math.sin(Math.abs(r)) + 0.17 * (Math.cos(r) - 1), room = Math.max(0, yc - 0.17 - 0.05 * smoothstep(0, 0.1, y - yc)); if (tip > room) F[i][2] *= room / tip; } // ayak kalçaya yapışmaz: bacağın yönü orada belirsizleşir, diz savrulur
        const A = [x, yc + lift + La * (lo * (1 - lo) * (0.5 + 0.35 * gv) + 0.55 * lo * pvt) + (few ? 0.30 * La * few[i] : 0) + floor + 0.05 * step - glee * py, z]; // yerde (otururken gövde iner, taban yerde kalır)
        if (sit > 0) { const v = Math.abs(hip - A[1]), r = 0.86 * LEG_T; A[2] += sit * Math.sqrt(Math.max(0.01, r * r - v * v)); A[0] += side * 0.02 * sit; }
        if (tk > 0) { A[1] += tk * La * (i ? 0.5 : 0.42); A[2] += tk * La * (i ? -0.5 : 0.22); } // havada: bir diz öne toplanır, öteki ayak geride kalır
        if (fk > 0) { A[1] += fk * La * (i ? 0.22 : 0.1); A[2] += fk * La * (i ? -0.2 : 0.35); } // yerde yatarken bacaklar gevşektir
        return A;
      });
      // Basış planı (footwork.js → planSteps; film.js verir): yük taşıyan ayak yerde sabittir, kalkan ayağın ardından leğen basılı ayağın üstüne geçer (insandaki gibi, person-body.js).
      const yawA = [0, 1].map((i) => dk + (tn ? tn.d[i] : 0)), rhoA = [0, 1].map((i) => F[i][2] * (1 - sit) + 0.55 * air + tk * (i ? 0.95 : 0.25) + 0.35 * fk), PL = p.steps ? stepsIn(p.steps, p.x ?? 0, p.z ?? 0, p.rotY ?? 0, scale) : null; free = fk > 0.02 || tk > 0.05 || p.visible === false; drop = rig.position.y;
      if (KNEE_UP[wk.gait] && w > 0 && !wk.feet) for (const [i, a] of ank.entries()) { // parmak ucuyla basan tarzlarda havadaki ayağın burnu yere batmaz: ayak biraz kalkar, biraz düzelir
        const g = i ? gait.R : gait.L, r = rhoA[i], t = r > 0 ? 0.27 : -0.13, q = a[1] - 0.17 * Math.cos(r) - t * Math.sin(r) - floor, k = smoothstep(0, 0.9, g.h / Math.max(0.02, W.lift)), x = (0.055 * k - q) * w, up = 0.5 * (x + Math.sqrt(x * x + 0.0001)) - 0.005; if (up > 0) { a[1] += 0.5 * k * up; rhoA[i] -= Math.sign(r) * Math.min(0.9 * Math.abs(r), (1 - 0.5 * k) * up / Math.abs(t)); const fw = (v) => 0.17 * Math.sin(v) + t * (1 - Math.cos(v)), e = (fw(rhoA[i]) - fw(r)) * (1 - k); a[0] += Math.sin(yawA[i]) * e; a[2] += Math.cos(yawA[i]) * e; /* düzleşen taban, değdiği ucun çevresinde döner */ } } /* kısa bacak ayak bileğini o kadar kaldıramaz: basan ayak daha düz basar */
      for (const [i, a] of ank.entries()) { const r = rhoA[i], t = r > 0 ? 0.27 : -0.13, q = a[1] - 0.17 * Math.cos(r) - t * Math.sin(r), back = 0.17 * Math.sin(r) + t * (1 - Math.cos(r)) /* yuvarlanan ayağın bileği, düz basan hâlinden bu kadar öndedir */; soles[i][0] = a[0] - Math.sin(yawA[i]) * back; soles[i][1] = q; soles[i][2] = a[2] - Math.cos(yawA[i]) * back; soles[i][3] = yawA[i]; }
      if (PL) { const was = ank.map((a) => [a[0], a[2]]); for (const [i, a] of ank.entries()) { const q = PL[i], o = soles[i]; if (!q) continue; const m = stepFrom(o, q, 0.75 * La + 4 * (q.on ?? 0) /* dönerken gövde ayağın üstüne gelir: bacak uzanmaz */), c = Math.cos(m.yaw), n = Math.sin(m.yaw), x = a[0] - o[0], z = a[2] - o[2], rx = q.v > 0 ? 0.35 * q.far * Math.sin(2 * Math.PI * q.v) * smoothstep(0, 0.3, q.v) /* topuk bir karede değil, adımın başında yumuşak kalkar */ : 0; a[0] = o[0] + m.x + x * c + z * n; a[1] += m.y + Math.max(0, rx) * 0.16; a[2] = o[2] + m.z - x * n + z * c; yawA[i] += m.yaw; rhoA[i] += rx;
          if (q.on > 0) { const r0 = rhoA[i], r1 = (rhoA[i] += 0.42 * q.on), up = (r) => 0.17 * Math.cos(r) + 0.27 * Math.sin(r), fw = (r) => 0.17 * Math.sin(r) + 0.27 * (1 - Math.cos(r)); a[1] += up(r1) - up(r0); a[0] += Math.sin(yawA[i]) * (fw(r1) - fw(r0)); a[2] += Math.cos(yawA[i]) * (fw(r1) - fw(r0)); } } // parmak kökünde dönen ayağın topuğu kalkıktır
        const bi = PL[1]?.on ? 1 : 0, on = PL[bi]?.on ?? 0, sx0 = on * (ank[bi][0] - was[bi][0]), sz0 = on * (ank[bi][2] - was[bi][1]); if (on > 0) { ank[1 - bi][0] += sx0; ank[1 - bi][2] += sz0; } // bütün gövde o ayağın üstüne geçer, çekili ayak gövdeyle gelir
        const k = (1 - 0.8 * sit) * (1 - pose) /* okşayanın eli ölçülen yere değer */; for (const [j, ax] of [[0, 'x'], [1, 'z']]) { const A = ank[0][j * 2], B = ank[1][j * 2], c = (A + B) / 2; pel.position[ax] += k * (0.42 * (A - was[0][j] + B - was[1][j]) / 2 + 0.46 * ((PL[1]?.w ?? 0) * (A - c) + (PL[0]?.w ?? 0) * (B - c))); } if (on > 0) { pel.position.x += k * (sx0 - 0.42 * on * (ank[0][0] - was[0][0] + ank[1][0] - was[1][0]) / 2); pel.position.z += k * (0.13 * on /* ağırlık parmak ucunun üstüne */ + sz0 - 0.42 * on * (ank[0][2] - was[0][1] + ank[1][2] - was[1][1]) / 2); } }
      { const q = wk.run ? w : 0; for (const a of ank) { a[0] /= sx + (1 - sx) * q; a[2] /= sz + (1 - sz) * q; } } // ezilen gövde enine genişler: ayaklar yerinde kalır (gülerken iki yana kayıyorlardı)
      // Kalçanın yüksekliği: yürüyüşün verdiği yükseklik, ama hiçbir bacak düz çizgiye gerilmeden.
      let want = hy + dy * (1 - sit) - crouch - 0.075 * glee;
      pel.updateMatrix();
      const sock = [legL, legR].map((l) => at3(pel.matrix, [l.x, 0, 0]));
      if (sit < 1) { let top = want; sock.forEach((q, i) => { const a = ank[i], r = 0.996 * LEG_T, h2 = (a[0] - q[0]) ** 2 + (a[2] - q[2]) ** 2; top = soft(top, a[1] + Math.sqrt(Math.max(0.09 * r * r, r * r - h2)) - q[1], 0.03); }); const m = 0.16 * La + (wk.feet ? 0.08 : 0.6) * La * Math.min(1, w * 3), sink = Math.max(0, want - top); /* yerinde hızla dönerken gövde bir karede dibe çökmez: basan bacak biraz uzar */ want -= m * Math.tanh(sink / m) * (1 - sit); }
      pel.position.y = want;
      for (const [i, l] of [legL, legR].entries()) {
        const H = [sock[i][0], sock[i][1] + want, sock[i][2]], a = ank[i], yaw = dk * 0.85 + (tn ? tn.d[i] * 0.6 : 0) + 0.6 * clamp(yawA[i] - dk - (tn ? tn.d[i] : 0), -0.6, 0.6) + 0.10 * l.s * (1 - w), u0 = unit3(sub3(a, H)), uf = u0[0] * Math.sin(yaw) + u0[2] * Math.cos(yaw), tight = 0.8 * Math.max(0, 1 - Math.hypot(...sub3(a, H)) / LEG_T) /* ayağı kalçasına toplanmış bacağın dizi öne bakar: yön kısa kirişle birlikte savrulmaz */, pole = [(tight - u0[1]) * Math.sin(yaw), uf, (tight - u0[1]) * Math.cos(yaw)] /* diz, bacağa dik ve öne: bacak öne uzandıkça yön yukarı döner, hiçbir pozda belirsizleşmez */, K2 = twoBone(H, a, LEG_T * 0.5, LEG_T * 0.5, pole);
        l.tube.userData.bend([H, K2.joint, a], K2.normal); l.knee.position.set(...K2.joint);
        l.ankle.position.set(...a); l.ankle.rotation.set(rhoA[i], yawA[i], 0);
      }

      // Üst gövde kalçadan döner: yürüyüş eğimi, dönüşte içe yatma, basılan ayağa doğru salınma, ağırlık kayması. Omuzlar leğen kemiğinin tersine döner; baş yönünü korur.
      hipG.position.copy(pel.position);
      hipG.rotation.set(bend, 0, (wk.bank ?? 0) - sway * 1.3 - 0.05 * wgt + tt);
      const twist = -0.17 * Math.min(1, G.arm) * Math.sin(ph - 0.25) * w * (1 - Math.max(lockL, lockR)) * (1 - pose);
      up.rotation.y = twist + (p.chest ?? 0);
      torso.scale.set((K.bodyScale?.[0] ?? 1) * (1 + 0.012 * br), (K.bodyScale?.[1] ?? 1) * (1 + 0.016 * br), (K.bodyScale?.[2] ?? 1) * (1 + 0.02 * br)); // nefes
      hipG.updateMatrix(); up.updateMatrix(); pel.updateMatrix();
      _q.multiplyMatrices(hipG.matrix, up.matrix); _n.copy(_q).invert(); // _n: iskelet uzayından üst gövdeye
      _m.multiplyMatrices(_n, pel.matrix).multiply(_T); bendSpine(_m); bendBelly?.(_m);
      // Baş: adımın inip çıkmasını boyun yumuşatır; gövde hızlanınca geride kalır, inişte öne düşer (yay gecikmesi).
      const hf = S ? Math.max(-0.16, Math.min(0.16, S.f[0] * 0.9 - S.y[0] * 0.7)) : 0;
      head.position.y = K.headY + 0.006 * br - 0.45 * osc;
      head.rotation.set((p.headPitch ?? 0) + (type === 'facepalm' ? PALM * act.env : 0) /* yüz avuca iner */ + hf + G.head * w - wl * 0.6, (p.headYaw ?? 0) - twist - 0.8 * (p.chest ?? 0) /* göğüs dönerken yüz yerinde kalır */, (p.headTilt ?? 0) + 0.05 * wgt + sway * 0.8); head.updateMatrix();

      // Kollar bacakların tersine, biraz gecikerek sallanır. Omuz önce gider, dirsek ardından, el en son (p.sec.arm: kolun kendi geçmişinden yay gecikmesi).
      // armLock: eşya tutan ya da kucakta taşıyan kollar yürüyüşle sallanmaz (ikisi birden); armLockL / armLockR: yalnız o kol (balon, şemsiye, tabela).
      const af = S ? c1(-S.f[1] * 1.3, 0.35) : 0, as = S ? c1(S.s[1] * 1.1 - S.y[1] * 0.5, 0.25) : 0, paws = (G.paws ?? 0) * w, EL = ELBOW[wk.gait] ?? (wk.run ? ELBOW.run : ELBOW.walk), main = act?.arm ?? (type === 'wave' ? 'L' : 'R');
      const lying = fk > 0, FLOOR = 0.11 - py; if (lying) { rig.updateMatrix(); _fm.copy(_n).invert().premultiply(rig.matrix); _fi.copy(_fm).invert(); } // _fm: üst gövdeden köke
      for (const [i, A] of [armL, armR].entries()) {
        const { s, S0 } = A, N = i ? 'R' : 'L', lock = i ? lockR : lockL, pat = pose * ((p.patHand ?? 'right hand') === (i ? 'right hand' : 'left hand') ? 1 : 0), free = (1 - lock) * (1 - pat), sw = p[`swing${N}`] ?? 0, ab = p[`arm${N}`] ?? 0.12;
        const hang = smoothstep(0, 1, 1 - Math.abs(ab - 0.12) * 1.2 - Math.abs(sw)) * free, lg = S?.arm?.[N], r1 = lg ? 0.55 * Math.tanh(lg[0] / 0.55) * free : 0, r2 = lg ? 0.55 * Math.tanh(lg[1] / 0.55) * free : 0;
        // Boşta: üst kol salınır, önkol dirsekten kırılıp geriden gelir.
        const go = s * Math.sin(ph - 0.35), late = s * Math.sin(ph - 0.85), swU = sw + 0.45 * s * fewF * free - 0.72 * go * G.arm * w * free + af * hang - 0.3 * paws * free + 0.5 * r1, abU = ab + (G.armOut + 0.05) * w * free + (0.01 * br + Math.max(0, s * as)) * hang + 0.5 * r2;
        const flex = Math.max(0.08, 0.2 + (EL[0] + EL[1] * (0.5 - 0.5 * -late)) * w * free * (K.wings ? 0.3 : 1) - 0.8 * r1), dU = armDir(s, swU, abU), fw = K.wings ? [-s * Math.cos(abU), -Math.sin(abU) * Math.cos(swU), -Math.sin(abU) * Math.sin(swU)] /* kanat yassı yüzüne dik bükülür */ : unit3([-0.35 * s, -Math.sin(swU), Math.cos(swU)]), dF = unit3(add3(mix3([0, 0, 0], dU, Math.cos(flex)), fw, Math.sin(flex)));
        let H = add3(add3(S0, dU, UP_L), dF, FORE_L), pole = mix3([0, 0, 0], fw, -1), drag = [0, 0, 0], bent = null;
        // Eylemde ve eşya tutarken: el, açıların gösterdiği yerdedir; dirsek aşağı ve dışa kırılır.
        const eb = p.elbow?.[i] ?? 0; if (eb > 0 && free > 0 && !K.wings /* kanat kırılmaz, çırpılır */) { const u = armDir(s, sw, ab), f = unit3([-0.35 * s, Math.max(0, Math.sin(ab)) + Math.max(0, -Math.sin(sw)) * 0.6, Math.cos(sw)]), d = unit3(add3(mix3([0, 0, 0], u, Math.cos(eb)), f, Math.sin(eb))), k = Math.min(1, eb / 0.6) * free; bent = { H: add3(add3(S0, u, UP_L), d, FORE_L), pole: mix3([0, 0, 0], f, -1), k }; } // dansta ve dönüşte dirsek kırıktır: kol çubuk gibi durmaz
        const h = 1 - hang, d0 = armDir(s, sw, ab), hi = (a) => (a > 2.15 ? 2.15 + (a - 2.15) * 0.35 : a) /* iri başın yanından kalkan kollar açık bir V olur */, d1 = armDir(s, sw + 0.6 * r1, free < 1 ? ab + 0.6 * r2 : hi(ab + 0.6 * r2));
        if (h > 0) {
          let R = add3(S0, d1, ARM * (1 + (LONG - 1) * pat) * (1 + 0.06 * free * Math.max(type === 'point' ? act.env : 0, smoothstep(1.2, 2.2, ab))));
          if (lock > 0) { // eşya film.js'te gövdenin salınımından bağımsız yerleştirilir: el eşyanın üstünde kalır
            const c = Math.cos(root.rotation.y), k = Math.sin(root.rotation.y), g = S ? (sw < -1.05 ? 0.5 : 0.25) / scale : 0, lx = S ? c1((S.wx * c - S.wz * k) * g, 0.2) : 0, lz = S ? c1((S.wx * k + S.wz * c) * g, 0.2) : 0;
            const bob = w * (wk.F != null ? (wk.run ? 0.05 : 0.035) * Math.sin(2 * Math.PI * (ph / Math.PI + (wk.duty ?? 0.5) - 0.37)) - 0.03 : 0), Y = [S0[0] + d0[0] * ARM + lx, ((S0[1] + d0[1] * ARM) * (p.squash ?? 1) + bob + (S ? c1(S.y[1] * 0.3, 0.12) / scale : 0)) / sy, S0[2] + d0[2] * ARM + lz];
            if (p.gripR != null) { const zp = (kind === 'blob' ? 0.657 : 0.745) * Math.sin(clamp(-sw, 0.5, 2.7)) + lz - 0.04, xg = Math.min(Math.abs(Y[0]), p.gripR / scale + 0.05), yy = Y[1] - S0[1], far2 = (0.985 * ARM_T) ** 2 - yy * yy - (S0[0] * s - xg) ** 2; Y[0] = s * xg + lx; if (far2 > 0) Y[2] = Math.max(Y[2], Math.min(zp, Math.sqrt(far2))); } // eller eşyanın iki yanında
            R = mix3(R, at3(_n, Y), lock * (1 - fk));
          }
          H = mix3(H, R, h); pole = mix3(pole, K.wings ? [s * Math.cos(ab), Math.sin(ab), 0] : [s * 0.7, -0.6, -0.5 + 0.4 * Math.max(0, d0[1])], h);
        }
        if (bent) { H = mix3(H, bent.H, bent.k); pole = mix3(pole, bent.pole, bent.k); }
        const tch = p.touch, tk1 = tch && !(sit > 0.5) ? tch.k : 0; if (tk1 > 0) { const own = tch.side?.[s > 0 ? 0 : 1]; /* eşya tutan elin kendi yeri (film.js → toonHug) */ H = mix3(H, at3(_n, own ? [own[0] / sx, own[1] / sy, own[2] / sz] : [(tch.p[0] + s * tch.g) / sx, tch.p[1] / sy, tch.p[2] / sz]), tk1); pole = mix3(pole, [s * 0.8, 0.1, -0.5], tk1); } // yerden alınan ya da konan eşyanın iki yanı (film.js → toonPick)
        if (sit > 0 && hang > 0) { const k = sit * hang * 0.9; H = mix3(H, [s * 0.15, hip + 0.13, Math.min(0.34, CH + 0.08)], k); pole = mix3(pole, [s, -0.2, -0.7], k); } // oturanın elleri dizlerinde
        let touch = tk1, far = 0; const gs = act && free > 0 ? gesture(A, act, main === N) : null;
        if (gs) { const k = gs[2] * free; if (gs[2] > 0 && (gs[3] === 2 || (type === 'think' && main === N))) gs[0] = at3(head.matrix, add3(gs[0], [0, K.headY, 0], -1)); /* yüzdeki yer başla birlikte gider */ H = mix3(H, gs[0], k); pole = mix3(pole, gs[1], k); touch = Math.max(touch, Math.min(1, gs[3]) * k); far = gs[3] > 1 ? k : 0; if (gs[4]) drag = mix3(drag, gs[4], k); }
        // Boş el başın ve gövdenin içinden geçmez.
        const out = free * (1 - touch);
        if (out > 0) for (const [cx, cy, rx, ry, rz] of [[0, HC, HW + 0.13, HH + 0.13, HD + 0.13], [0, bodyY, CW + 0.1, K.bodyH / 2 + K.bodyR + 0.1, CH + 0.1]]) { const q = [(H[0] - cx) / rx, (H[1] - cy) / ry, H[2] / rz], l = Math.hypot(...q); if (l < 1.2 && l > 1e-4) { const m = Math.max(0, 0.2 - Math.abs(l - 1)) / 0.2, k = 1 + ((Math.max(l, 1) + m * m * 0.05) / l - 1) * out /* sınır yumuşaktır: el başın yanından dolanırken dirsek atlamaz */; H = [cx + q[0] * rx * k, cy + q[1] * ry * k, q[2] * rz * k]; } }
        // Köprücük kemiği: el yukarı ya da öne giderken omuz da gider.
        const v = sub3(H, S0), SH = [S0[0], S0[1] + 0.008 * br + 0.06 * Math.max(0, v[1] / ARM) + (type === 'shrug' ? 0.09 * Math.sin(Math.PI * act.u) : 0), S0[2] + 0.05 * c1(v[2] / ARM, 1)];
        { const q = sub3(H, SH), l = Math.hypot(...q), m = ARM_T * 0.995; if (l > m) H = add3(SH, q, Math.min(1, (m * (1 + 0.05 * Math.max(lock, pat) + (LONG - 1) * Math.max(pat, tk1) + 0.22 * LONG * tk1 + 1.4 * far) /* yüze giden el yerine varana dek kol lastik gibi uzar */) / l)); } // kol boyundan öteye uzanmaz
        // Yatan ya da düşen: altta kalan kol yerin içine girmez; el yere değer ve kolun boyu gövdenin önüne uzanır, dirsek yerden yukarı kırılır.
        if (lying) { const a = at3(_fm, SH), b = at3(_fm, H), lo = FLOOR - b[1]; if (lo > 0) { const k = clamp(4 * fk), l = Math.hypot(...sub3(b, a)), dy = Math.max(FLOOR, b[1]) - a[1], h = Math.sqrt(Math.max(0, l * l - dy * dy)), q = unit3([b[0] - a[0], 0, b[2] - a[2] + 1.6 * lo], [0, 0, 1]); H = mix3(H, at3(_fi, [a[0] + q[0] * h, a[1] + dy, a[2] + q[2] * h]), k); pole = mix3(pole, sub3(at3(_fi, [0, 1, 0.3]), at3(_fi, [0, 0, 0])), k * smoothstep(0, 0.35, lo)); } }
        const long = Math.max(far, tk1, LONG > 1 ? pat : 0), far1 = long > 0 ? Math.max(1, Math.hypot(...sub3(H, SH)) / (ARM_T * 0.94)) : 1, sl = 1 + (far1 - 1) * Math.min(1, long * 3); /* uzayan kolun dirseği yine kırıktır */ const E = twoBone(SH, H, UP_L * sl, FORE_L * sl, pole), fore = unit3(sub3(H, E.joint));
        const lagD = sub3(armDir(s, sw + r1 * 1.4, ab + r2 * 1.4), armDir(s, sw, ab)), hd = unit3(add3(add3(add3(fore, lagD), drag, 0.5), fw, -0.22 * s * Math.cos(ph - 0.85) * G.arm * w * free * hang)); // bilek: el, önkolun ardından sürüklenir
        A.tube.userData.bend([SH, E.joint, add3(H, fore, K.wings ? -0.04 : -0.07)], K.wings ? unit3([0, -Math.sin(sw + r1), Math.cos(sw + r1)]) : E.normal);
        A.elbow.position.set(...E.joint); A.hand.position.set(...H);
        const y = mix3([0, 0, 0], hd, -1), back = sub3(E.joint, mix3(SH, H, 0.5)), z0 = add3(mix3([0, 0, 0], unit3(back, unit3(pole)), -1), y, dot3(unit3(back, unit3(pole)), y)), z = unit3(z0, [0, 0, 1]), x = unit3(cross3(y, z), [1, 0, 0]); place(A.hand, y, cross3(x, y), x);
      }

      // İkincil hareket: kulak, kuyruk, şapka, atkı, saç, anten gövdeyi gecikmeyle izler ve durunca sallanıp oturur.
      for (const E of earsLive) {
        const i = E.soft, f = S ? S.f[i] : 0, sd = S ? S.s[i] + S.yaw[i] * 0.25 : 0, y = S ? S.y[i] : 0, pt = S ? S.pitch[i] : 0;
        if (E.hang) E.g.rotation.set(c1(-f * 3 - pt * 0.8, 0.9), 0, E.base + c1(-sd * 3, 0.5) + E.s * c1(Math.max(0, y) * 4, 0.9)); // sarkık kulak: düşerken havalanır
        else E.g.rotation.set(c1(f * (i ? 3.4 : 2.2) + pt * 0.9, 0.75), 0, E.base + c1(-sd * (i ? 3 : 1.8), 0.45) - E.s * c1(-y * (i ? 2.6 : 1.2), 0.5));
      }
      if (tailLive) tailG.rotation.set(S ? c1((S.f[1] * 2.4 - S.y[1] * 1.6) * tailLive, 0.6) : 0, S ? c1((-S.s[1] * 3 - S.yaw[1] * 0.9) * tailLive, 0.7) : 0, 0);
      if (hatG) { // şapka: hızlanınca geriye yatar, düşerken başın üstünde havalanır, inişte oturur
        hatG.rotation.set(S ? c1(S.f[0] * 1.5 + S.pitch[0] * 0.7, 0.3) : 0, 0, S ? c1(-S.s[0] * 1.5 - S.yaw[0] * 0.25, 0.3) : 0);
        hatG.position.y = hatY + (S ? c1(Math.max(0, S.y[1]) * 0.6, 0.14) : 0);
        hatG.scale.y = 1 + (S ? c1(Math.min(0, S.y[0]) * 1.4, 0.18) : 0);
      }
      if (scarfEnd) scarfEnd.rotation.set(S ? c1(-S.f[1] * 3.2 + S.y[1] * 1.2, 0.9) : 0, 0, -0.15 + (S ? c1(-S.s[1] * 3.2 - S.yaw[1] * 0.4, 0.8) : 0));
      if (hairG) hairG.rotation.set(S ? c1(S.f[1] * 0.5 + S.pitch[1] * 0.25, 0.07) : 0, 0, S ? c1(-S.s[1] * 0.5, 0.07) : 0);
      for (const [pg, sd] of pigtails) pg.rotation.set(S ? c1(-S.f[1] * 3 - S.pitch[1] * 0.8, 0.8) : 0, 0, S ? c1(-S.s[1] * 3 - S.yaw[1] * 0.5, 0.6) + sd * c1(Math.max(0, S.y[1]) * 3, 0.7) : 0);
      topper.rotation.set(S ? c1(S.f[0] * 3.2 + S.pitch[0] * 1.1, 0.7) : 0, 0, p.topper ?? 0);
      if (bulbMat) bulbMat.emissiveIntensity = p.bulb ?? 1.2;
      draw(K.beak ? { ...p.face, beak: true } : p.face ?? {});
      if (beakLow) { const v = p.face?.vis; beakLow.rotation.x = (p.face?.mouth ?? 0) * 0.55; beakLow.scale.x = 1 + (v ? 0.14 * v.w : 0); } // gaga: açıklık çeneden, genişlik ağız biçiminden
      tex.needsUpdate = true;

      bubble(p.emote, 0.55, height, 0);
    },
  };
}

// ── Dört ayaklılar: köpek, kedi ve tohumdan uydurulan hayvanlar ──
// İki ayaklılarla aynı poz nesnesini alırlar; kol alanları ön patilere, eğilme ve oturma gövdenin duruşuna çevrilir.
const QUADS = {
  dog: { bodyR: 0.28, bodyLen: 0.62, legLen: 0.44, headR: 0.42, legR: 0.085, ears: 'floppy', tail: 'long', snout: 'long', belly: true, color: '#d9a066', collar: true, wag: 1 },
  cat: { bodyR: 0.22, bodyLen: 0.5, legLen: 0.34, headR: 0.4, legR: 0.068, tailLen: 1.3, earSize: 1.25, ears: 'cat', tail: 'long', snout: 'short', belly: false, color: '#f0a04b', collar: true, whiskers: true, wag: 0.3 },
  animal: { bodyR: 0.27, bodyLen: 0.56, legLen: 0.4, headR: 0.42, legR: 0.08, ears: 'round', tail: 'stub', snout: 'short', belly: true, color: '#c9a27a', wag: 0.6 },
};
// Tür kalıpları: kind: 'animal' için "species" ile seçilir ya da tohumdan çıkar.
const SPECIES = {
  fox: { color: '#e8793a', ears: 'cat', tail: 'fluffy', snout: 'long', belly: true, pawColor: '#4a332c', build: { bodyR: 0.24, legLen: 0.42, earSize: 1.5 } },
  bunny: { color: '#efe7dc', ears: 'bunny', tail: 'ball', snout: 'short', whiskers: true, belly: false, wag: 0.2, build: { bodyR: 0.26, bodyLen: 0.4, legLen: 0.3 } },
  pig: { color: '#f5a9b8', ears: 'cat', tail: 'curl', snout: 'pig', belly: false, wag: 0.5, build: { bodyR: 0.33, bodyLen: 0.56, legLen: 0.34, earSize: 0.75 } },
  sheep: { color: '#f4efe6', headColor: '#ead3bd', limbColor: '#5b4a44', earColor: '#5b4a44', ears: 'floppy', tail: 'stub', snout: 'short', markings: 'wool', belly: false, wag: 0.3, build: { bodyR: 0.3, bodyLen: 0.52, legLen: 0.42, earSize: 0.8 } },
  bear: { color: '#8a5a3b', bellyColor: '#e6c9a0', ears: 'bear', tail: 'stub', snout: 'wide', belly: false, wag: 0.2, build: { bodyR: 0.34, bodyLen: 0.56, legLen: 0.38, headR: 0.46, legR: 0.1 } },
  cow: { color: '#eee8dc', snoutColor: '#f5b5c0', markColor: '#3f3338', earColor: '#3f3338', ears: 'floppy', horns: true, tail: 'long', tailRest: -1.6, snout: 'wide', markings: 'spots', belly: false, wag: 0.3, build: { bodyR: 0.32, bodyLen: 0.68, legLen: 0.46, earSize: 0.8 } },
  mouse: { color: '#b9b4bf', tailColor: '#f0a3b0', ears: 'round', tail: 'long', tailRest: -1.0, snout: 'short', whiskers: true, belly: true, wag: 0.2, build: { bodyR: 0.22, bodyLen: 0.36, legLen: 0.26, headR: 0.4, legR: 0.06, earSize: 1.15 } },
  deer: { color: '#c98b5a', markColor: '#f6ead8', ears: 'cat', tail: 'stub', snout: 'long', markings: 'spots', belly: true, wag: 0.4, build: { bodyR: 0.24, bodyLen: 0.6, legLen: 0.62, headR: 0.38, legR: 0.065, earSize: 1.1 } },
};
const DOG_COATS = [{ color: '#d9a066' }, { color: '#f1e3c8', markings: 'patch', markColor: '#8a5a3b' }, { color: '#8a5a3b', markings: 'socks' }, { color: '#f6f2ea', markings: 'spots', markColor: '#3f3338', earColor: '#3f3338' }, { color: '#e9b872', earColor: '#8a5a3b' }, { color: '#b7b2ad', markings: 'socks' }, { color: '#c77b4a', markings: 'patch', markColor: '#f6f2ea' }];
const CAT_COATS = [{ color: '#f0a04b', belly: true }, { color: '#9a9aa5', markings: 'socks' }, { color: '#f1e3c8', markings: 'mask', markColor: '#7a5a45', earColor: '#7a5a45', tailColor: '#7a5a45' }, { color: '#f6f2ea', markings: 'patch', markColor: '#f0a04b' }, { color: '#8a6a52', belly: true }, { color: '#6f7480', markings: 'socks', belly: true }];
const QUAD_PARTS = { ears: ['none', 'floppy', 'cat', 'bunny', 'bear', 'round', 'horns'], tail: ['none', 'ball', 'stub', 'long', 'fluffy', 'curl'], snout: ['none', 'short', 'long', 'wide', 'pig'], markings: ['none', 'socks', 'patch', 'mask', 'spots', 'wool'] };
/** Dört ayaklı türler: sahne katmanı (tutma, oturma, tasarım) bunları iki ayaklılardan ayırmak için kullanır. */
export const QUAD_KINDS = Object.keys(QUADS);
export const ANIMAL_SPECIES = Object.keys(SPECIES);
CHARACTER_KINDS.push(...QUAD_KINDS);

/** Bir hayvanın türü: 'dog', 'cat' ya da 'animal' için kalıp adı (species; yoksa tohumun seçtiği). Ses katmanı bununla tını seçer. */
export function animalSpecies(spec = {}) {
  if (spec.kind !== 'animal') return QUADS[spec.kind] ? spec.kind : null;
  return spec.species ?? (spec.seed != null && spec.seed !== false ? quadVariant('animal', spec.seed).species : null);
}

/**
 * Bacak ölçüsü: senaryo katmanı adımı bununla hesaplar (adım boyu bacağa göre; ayak kaymaz).
 * Döner: { len: kalça ekseninden ayağa (karakter birimi), hip: kalçanın adımla öne kayması, quad, scale }.
 */
export function legOf(spec = {}) {
  if (spec.kind === 'person') return personStride(spec);
  if (isBeast(spec)) { const o = beastOf(spec); return beastLeg(spec, o.species, o.natural); }
  const kind = spec.kind ?? 'robot', seeded = spec.seed != null && spec.seed !== false, scale = spec.scale ?? 1;
  if (QUADS[kind]) {
    const V = seeded ? quadVariant(kind, spec.seed, spec.species) : null, S = kind === 'animal' ? SPECIES[spec.species ?? V?.species] : null;
    return { len: { ...QUADS[kind], ...S?.build, ...V?.build, ...spec.build }.legLen, hip: 0, quad: true, scale };
  }
  const K = { ...(KINDS[kind] ?? KINDS.robot), ...(seeded ? variant(kind, spec.seed).build : null), ...spec.build };
  return { len: (K.legLen ?? 0.18) + 0.15, hip: 0.08, quad: false, toon: 0.8 /* dizli bacak: adım bacağın açılabildiği kadar uzundur; kısa bacakta daha uzun adım kalçayı yere indirirdi */, sit: 0.30 + (K.legLen ?? 0.18) - 0.3 * K.bodyR /* oturunca gövdenin indiği pay: altı yere değer */, scale };
}

/**
 * Dört ayaklının yerde kapladığı yer (birim, ölçek dahil), kökünden: nose: burnun ucu (öne), head: başın ortası, tail: sağrı (arkaya), yarıçaplar.
 * Dört ayaklı değilse null. createQuadruped'in ölçülerinden çıkar; derleme sırasında, model kurulmadan önce kullanılır.
 */
export function quadShape(spec = {}) {
  const kind = spec.kind, seeded = spec.seed != null && spec.seed !== false, scale = spec.scale ?? 1;
  if (!QUADS[kind]) return null;
  if (isBeast(spec)) { const o = beastOf(spec); return beastShape(spec, o.species, o.natural); }
  const V = seeded ? quadVariant(kind, spec.seed, spec.species) : null, S = kind === 'animal' ? SPECIES[spec.species ?? V?.species] : null, K = { ...QUADS[kind], ...S?.build, ...V?.build, ...spec.build };
  const R = K.bodyR, D = K.bodyLen, hr = K.headR, nz = R * 0.75 + hr * 0.2, head = (D + nz) * 0.45, long = (spec.snout ?? V?.snout ?? S?.snout ?? QUADS[kind].snout) === 'long';
  return { head: head * scale, nose: (head + hr * (long ? 1.36 : 1.08)) * scale, tail: (D + nz - head + R * 0.6) * scale, headR: hr * scale, bodyR: R * scale };
}

// Yanında bir insan (person, yetişkini 2,2 birim) varken hayvanların ve eşyaların boyu: gerçeğe yakın, yüzü okunsun diye biraz iri. `scale` yazılırsa o geçer.
export const NATURAL_SCALE = { mouse: 0.22, bunny: 0.38, cat: 0.42, fox: 0.5, dog: 0.62, pig: 0.72, sheep: 0.8, bear: 1.2, deer: 1.22, cow: 1.3, apple: 0.28, carrot: 0.36, bone: 0.4, fish: 0.34, cake: 0.42, cup: 0.38, ball: 0.44, gift: 0.52, balloon: 0.6, book: 0.62, phone: 0.6, plate: 0.58, tray: 0.66, letter: 0.6, key: 0.36, flower: 0.72, bouquet: 0.78, bag: 0.78, lantern: 0.66, toy: 0.68, bowl: 0.56 };
/** Bir oyuncunun ya da yiyeceğin insan yanındaki varsayılan ölçeği (listede yoksa 1). */
export const naturalScale = (spec = {}) => NATURAL_SCALE[animalSpecies(spec) ?? spec.kind] ?? (spec.kind === 'animal' ? 0.5 : 1);

/**
 * Çizgi film nesnesini gerçekçi bir dünyaya uydurur: kontur kabukları kalkar, basamaklı gölgenin yerine sahnenin ışığını yumuşak alan mat bir yüzey gelir.
 * fur: yüzeye ince, kısa bir tüy dokusu verir (nesne uzayında; harekette kaymaz). Yüz tuvali olduğu gibi kalır.
 */
export function realistic(root, { fur = false } = {}) {
  const hulls = [], done = new Map();
  const soft = (m) => {
    if (!m?.isMeshToonMaterial) return m;
    if (!done.has(m)) {
      const k = new THREE.MeshStandardMaterial({ color: m.color, map: m.map, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, transparent: m.transparent, opacity: m.opacity, side: m.side, roughness: fur ? 0.95 : 0.72, metalness: 0, envMapIntensity: 0.5 });
      // Çizgi film boyaları basamaklı gölge için açık seçilmiştir; gerçek ışıkta süt gibi solar: koyulup doyarlar.
      const e = fur ? 1.15 : 1.4, g = fur ? 0.9 : 0.8; k.color.setRGB(k.color.r ** e * g, k.color.g ** e * g, k.color.b ** e * g);
      if (fur) {
        k.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFur;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = position;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFur;
float furH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float furN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(furH(i), furH(i + vec3(1, 0, 0)), f.x), mix(furH(i + vec3(0, 1, 0)), furH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(furH(i + vec3(0, 0, 1)), furH(i + vec3(1, 0, 1)), f.x), mix(furH(i + vec3(0, 1, 1)), furH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
            .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 q = vFur * vec3(120.0, 42.0, 60.0); float fade = clamp(1.6 - length(fwidth(q)) * 0.8, 0.0, 1.0), n = furN(q) * 0.65 + furN(q * 2.1) * 0.35, big = furN(vFur * 9.0); // uzakta sönen tüy çizgileri ve iri ton farkı
diffuseColor.rgb *= mix(1.0, 0.72 + 0.56 * n, fade) * (0.90 + 0.20 * big); }`)
            .replace('#include <opaque_fragment>', `diffuseColor.rgb *= 0.74 + 0.26 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); // karnın altı ve çene gölgede kalır
{ float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); outgoingLight += outgoingLight * rim * 0.55; } // kenarda ışığı tutan tüy
#include <opaque_fragment>`);
        };
        k.customProgramCacheKey = () => 'vithree-fur';
      }
      if (m.emissive.getHex()) Object.defineProperty(k, 'emissiveIntensity', { get: () => m.emissiveIntensity, set: (v) => { m.emissiveIntensity = v; } }); // robotun lambası: apply() eski malzemeyi sürer
      done.set(m, k);
    }
    return done.get(m);
  };
  root.traverse((o) => { if (o.userData.isOutline) hulls.push(o); else if (o.material) o.material = Array.isArray(o.material) ? o.material.map(soft) : soft(o.material); });
  for (const h of hulls) h.parent.remove(h);
  return root;
}

/** Gerçekçi çizilen hayvan mı ("style": "real"); beastOf: türü ve türün insan yanındaki ölçeği. */
export const isBeast = (spec = {}) => !!QUADS[spec.kind] && spec.style === 'real';
function beastOf(spec) {
  if (spec.species != null && !ANIMAL_SPECIES.includes(spec.species)) throw new Error(`Character: unknown species "${spec.species}" for ${spec.kind} (known: ${ANIMAL_SPECIES.join(', ')})`);
  checkWear(spec.kind, spec.hat, spec.accessories ?? [], QUAD_ACCESSORIES);
  const species = animalSpecies(spec) ?? 'fox'; return { species, natural: NATURAL_SCALE[species] };
}

function quadVariant(kind, seed, species) {
  const R = mulberry32(strSeed(seed) * 2654435761 + strSeed(kind)), r = (a, b) => a + (b - a) * R(), pick = (l) => l[Math.floor(R() * l.length)], chance = (p) => R() < p;
  const V = {};
  let B = QUADS[kind];
  if (kind === 'animal') { const sp = pick(ANIMAL_SPECIES); V.species = species ?? sp; B = { ...B, ...SPECIES[V.species].build }; }
  else if (kind === 'dog') Object.assign(V, pick(DOG_COATS), { ears: pick(['floppy', 'floppy', 'floppy', 'cat', 'bear']), tail: pick(['long', 'long', 'stub', 'fluffy', 'curl']), snout: pick(['long', 'long', 'short']) });
  else Object.assign(V, pick(CAT_COATS), { tail: pick(['long', 'long', 'long', 'fluffy', 'stub']) });
  V.build = { bodyR: B.bodyR * r(0.9, 1.16), bodyLen: B.bodyLen * r(0.82, 1.2), legLen: B.legLen * r(0.84, 1.2), headR: B.headR * r(0.92, 1.1), legR: B.legR * r(0.9, 1.15), earSize: (B.earSize ?? 1) * r(0.85, 1.2), tailLen: (B.tailLen ?? 1) * r(0.8, 1.25), headScale: [r(1.0, 1.2), r(0.88, 1.0), 0.96] };
  V.faceStyle = { gap: r(0.86, 1.14), size: r(0.85, 1.25), shape: pick(['oval', 'oval', 'round', 'tall', 'dot']), cheeks: chance(0.6), lashes: chance(0.22), brows: chance(0.25) };
  if (kind === 'animal' && chance(0.3)) V.markings = pick(['socks', 'patch', 'mask']); // kalıbın kendi deseni yoksa
  const acc = [];
  if (chance(kind === 'animal' ? 0.2 : 0.12)) acc.push('scarf'); if (chance(0.12)) acc.push('bowtie'); if (chance(0.1)) acc.push('glasses');
  if (chance(0.1)) V.hat = pick(['party', 'beanie', 'top', 'crown']);
  if (acc.includes('glasses')) V.faceStyle.gap = 1;
  V.accessories = acc;
  return V;
}

/** Gövdeye göre d açısıyla giden bacağın dizi ve ayağı nereye bakar: ileri giderken yola, geri giderken yolun tersine (iki durumda da basan ayak dünyada dönmez); yana yakın yolda biri ötekine kademeli geçer: gövde yola ters dönerken yarım tur atlamaz. */
const facingOf = (d) => { const a = Math.atan2(Math.sin(d), Math.cos(d)), t = Math.abs(a) || 0, T = 1.0; return Math.sign(a) * (t <= T ? t : t >= Math.PI - T ? t - Math.PI : T * (1 - (t - T) / (Math.PI / 2 - T))); };

/** Dizin baktığı yön: bacağa (v) dik, gidiş düzleminde (U yukarı, V ileri); aşağı inen bacakta öne, öne uzananda yukarı. */
const kneeDir = (v, U, V, up = 1) => { const u = unit3(v), a = dot3(u, U), b = dot3(u, V); return add3(add3([0, 0, 0], V, -a), U, up * b); };

function createQuadruped(spec) {
  const kind = spec.kind, known = (what, v, list) => { if (v != null && !list.includes(v)) throw new Error(`Character: unknown ${what} "${v}" for ${kind} (known: ${list.join(', ')})`); };
  known('species', spec.species, ANIMAL_SPECIES);
  const V = spec.seed != null && spec.seed !== false ? quadVariant(kind, spec.seed, spec.species) : null;
  const S = kind === 'animal' ? SPECIES[spec.species ?? V?.species] : null;
  // Öncelik: tür varsayılanı < kalıp (species) < tohum < elle yazılan alanlar. Tohumun deseni kalıbınkini ezmez.
  const o = { ...QUADS[kind], ...S, ...V, ...(S?.markings ? { markings: S.markings } : {}), ...spec };
  const K = { ...QUADS[kind], earSize: 1, tailLen: 1, ...S?.build, ...V?.build, ...spec.build };
  for (const part of Object.keys(QUAD_PARTS)) known(part, o[part], QUAD_PARTS[part]);
  const { color, accent = '#ff5d73', bellyColor = '#f6f2ea', pattern, hat, hatColor, scale = 1, aspect = 16 / 9 } = o;
  const accessories = o.accessories ?? [], markings = o.markings ?? 'none', faceStyle = { ...V?.faceStyle, ...spec.faceStyle };
  checkWear(kind, hat, accessories, QUAD_ACCESSORIES);
  const shade = (c, k) => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;
  const headCol = o.headColor ?? color, legCol = o.limbColor ?? color, markCol = o.markColor ?? shade(color, 0.55);

  const root = new THREE.Group(), rig = new THREE.Group(), turn = new THREE.Group(), bodyG = new THREE.Group();
  root.add(rig); rig.add(turn); turn.add(bodyG);
  root.scale.setScalar(scale);
  const mBody = toon(color), mHead = toon(headCol), mLeg = toon(legCol), mLight = toon(bellyColor), mAccent = toon(accent), mMark = toon(markCol), mInk = toon(INK), mPink = toon('#ffb3c1');
  const mPaw = toon(o.pawColor ?? (markings === 'socks' ? bellyColor : legCol)), mEar = toon(o.earColor ?? (o.ears === 'floppy' ? shade(headCol, 0.62) : headCol)), mTail = toon(o.tailColor ?? color);
  const mSnout = toon(o.snoutColor ?? (o.snout === 'pig' ? shade(headCol, 0.8) : bellyColor));
  if (pattern != null && pattern !== false) {
    const p = typeof pattern === 'object' && !Array.isArray(pattern) ? pattern : { use: pattern };
    const pat = createPattern({ colors: p.palette == null ? [color, accent] : undefined, ...p });
    mBody.map = pat.use(Math.max(1, Math.round(1.9 / (p.scale ?? 0.6))), (1.3 / (p.scale ?? 0.6)) * pat.aspect);
    mBody.color.set('#ffffff');
  }
  { const hsl = mHead.color.getHSL({}); if (hsl.l < 0.3) mHead.color.setHSL(hsl.h, hsl.s, 0.34); }
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = bodyG) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const ball = (r, a = 18, b = 12) => new THREE.SphereGeometry(r, a, b), plain = (m) => { m.userData.noOutline = true; return m; };

  // Ölçüler. bodyG'nin ekseni arka kalçadadır (oturma ve şahlanma oradan döner); turn'ün ekseni başın altındadır
  // (gövde kameraya üç çeyrek dönerken baş yerinde kalır). Kök, baş ile gövde ortasının arasındadır.
  const R = K.bodyR, D = K.bodyLen, H = K.legLen, hr = K.headR, lr = K.legR, by = R * 0.7, k = hr / 0.42, kb = R / 0.28;
  const nz = R * 0.75 + hr * 0.2, zH = (D + nz) * 0.45;
  turn.position.set(0, 0, zH);
  bodyG.position.set(0, H, -(D + nz));
  const torso = mesh(new THREE.CapsuleGeometry(R, Math.max(0.02, D - R * 0.5), 8, 24, 6), mBody, 0, by, D / 2);
  torso.rotation.x = Math.PI / 2;
  if (o.belly) {
    mesh(ball(R * 0.66, 20, 14), mLight, 0, by - R * 0.12, D + R * 0.42).scale.set(1, 1.05, 0.7); // göğüs
    mesh(ball(1, 20, 14), mLight, 0, by - R * 0.42, D / 2).scale.set(R * 0.8, R * 0.66, D / 2 + R * 0.4); // karın
  }
  const rnd = mulberry32(strSeed(spec.seed ?? kind) + 77);
  if (markings === 'spots') for (let i = 0; i < 7; i++) {
    const a = (rnd() - 0.5) * 3.6, z = -R * 0.3 + rnd() * (D + R * 0.5), r = R * (0.26 + rnd() * 0.2);
    const sp = plain(mesh(ball(r, 14, 10), mMark, Math.sin(a) * R * 0.93, by + Math.cos(a) * R * 0.93, z)); sp.rotation.z = -a; sp.scale.set(1, 0.36, 1.15);
  }
  if (markings === 'wool') for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
    const a = ((i + (j % 2) * 0.5) / 6 - 0.46) * 5.0, z = -R * 0.45 + (j / 3) * (D + R * 0.75);
    mesh(ball(R * (0.4 + rnd() * 0.12), 14, 10), mBody, Math.sin(a) * R * 0.74, by + Math.cos(a) * R * 0.74, z + (rnd() - 0.5) * 0.06);
  }

  // Sırt: gövde ve üstündeki her şey (karın, benek, yün) omurgayla birlikte esner. Bacaklar bundan sonra eklenir.
  const spine = [...bodyG.children].map((m) => (m === torso ? { bend: flexSpine(m) } : { m, p: m.position.clone() }));
  // Bacaklar: ön ayakta omuz → dirsek (geriye bakar) → bilek → pati; arka ayakta kalça → diz (öne, gövdenin altında) → topuk eklemi (geriye bakar) → pati.
  // Patinin yerini yürüyüş verir (set); eklemler ona göre çözülür. PH: patinin üstündeki eklemin tabandan yüksekliği.
  const PH = lr * 1.25;
  const leg = (x, z, hind) => {
    const A = [x, R * 0.12, z], W = [x, PH - H, z], m = (hind ? 0.34 : 0.2) * H, b = hind ? 0.42 : -0.1, C = add3(W, [0, Math.cos(b), -Math.sin(b)], m), d = Math.hypot(...sub3(C, A)), T = d * (hind ? 1.14 : 1.05);
    const L = { x, z, hind, A, m, l1: T * (hind ? 0.5 : 0.46), l2: T * (hind ? 0.5 : 0.54), pivot: new THREE.Object3D(), paw: new THREE.Group(), joint: new THREE.Object3D(), low: new THREE.Object3D() };
    L.pivot.position.set(x, 0, z); L.paw.position.set(...W); L.paw.rotation.order = 'YXZ';
    L.tube = bendyLimb([A, mix3(A, C, 0.5), C, W], (hind ? [1.5, 1.2, 0.8, 0.88] : [1.25, 1.08, 0.88, 0.9]).map((k) => k * lr), mLeg, { round: 0.46 });
    bodyG.add(L.tube, L.paw, L.joint, L.low);
    mesh(ball(lr * 1.45, 16, 12), mPaw, 0, lr * 0.85 - PH, lr * 0.45, L.paw).scale.set(1, 0.62, 1.25);
    if (hind && markings !== 'wool') { L.thigh = mesh(ball(lr * 1.9, 16, 12), mBody, x, lr * 0.3, z); L.thigh.scale.set(0.8, 1.3, 1.15); }
    return L;
  };
  const hx = R * 0.56, FL = leg(hx, D, 0), FR = leg(-hx, D, 0), HL = leg(hx, 0, 1), HR = leg(-hx, 0, 1);

  // Kuyruk: ekseni sağrıdadır, parçaları yukarı-arkaya uzanır; sallanma ve sarkma eksenden verilir.
  // tailRest: türün dinlenme duruşu (radyan). İneğin kuyruğu sarkar, farenin kuyruğu arkada sürünür; köpek ve kedininki diktir.
  const tailG = new THREE.Group(), tl = K.tailLen, tailRest = o.tailRest ?? 0;
  let tailTip = null;
  const tailGive = o.tail === 'curl' || o.tail === 'ball' ? 0.3 : 1;
  tailG.position.set(0, by + R * 0.6, -R * 0.5);
  bodyG.add(tailG);
  if (o.tail === 'long') {
    const s1 = new THREE.Group(), s2 = new THREE.Group();
    s1.rotation.x = -0.7; tailG.add(s1); s2.position.y = 0.34 * tl * kb; s2.rotation.x = 0.6; s1.add(s2); tailTip = s2;
    mesh(new THREE.CapsuleGeometry(0.05 * kb, 0.3 * tl * kb, 6, 12), mTail, 0, 0.17 * tl * kb, 0, s1);
    mesh(new THREE.CapsuleGeometry(0.048 * kb, 0.22 * tl * kb, 6, 12), mTail, 0, 0.12 * tl * kb, 0, s2);
    mesh(ball(0.075 * kb, 14, 10), o.belly && !o.tailColor ? mLight : mTail, 0, 0.27 * tl * kb, 0, s2);
  }
  if (o.tail === 'fluffy') {
    const s1 = new THREE.Group(); s1.rotation.x = -0.95; tailG.add(s1);
    mesh(ball(0.17 * kb, 18, 12), mTail, 0, 0.32 * tl * kb, 0, s1).scale.set(1, 2.1 * tl, 1);
    mesh(ball(0.125 * kb, 16, 10), mLight, 0, 0.6 * tl * kb, 0, s1).scale.set(1, 1.25, 1);
  }
  if (o.tail === 'ball') mesh(ball(0.14 * kb), mLight, 0, -0.04 * kb, -0.06 * kb, tailG);
  if (o.tail === 'stub') { const s1 = new THREE.Group(); s1.rotation.x = -0.9; tailG.add(s1); mesh(new THREE.ConeGeometry(0.085 * kb, 0.26 * kb * tl, 12), mTail, 0, 0.1 * kb, 0, s1); }
  if (o.tail === 'curl') mesh(new THREE.TorusGeometry(0.075 * kb, 0.027 * kb, 8, 20), mTail, 0, 0.02, -0.12 * kb, tailG).rotation.y = Math.PI / 2;

  // Tasma, atkı, papyon: boyunda, başın hemen arkasında.
  const hasCollar = (o.collar && !accessories.includes('scarf')) || accessories.includes('collar');
  if (hasCollar || accessories.includes('scarf')) {
    const thick = accessories.includes('scarf') ? 0.075 : 0.05;
    mesh(new THREE.TorusGeometry(R * 0.76, thick * kb, 10, 28), mAccent, 0, by, D + R * 0.42);
    if (accessories.includes('scarf')) mesh(new RoundedBoxGeometry(0.13, 0.3, 0.06, 3, 0.03), mAccent, R * 0.5, by - R * 0.75, D + R * 0.5).rotation.z = 0.2;
    else plain(mesh(ball(0.06 * kb, 12, 8), toon('#ffd23f'), 0, by - R * 0.8, D + R * 0.5));
  }
  if (accessories.includes('bowtie')) for (const sd of [-1, 1]) mesh(new THREE.ConeGeometry(0.09, 0.16, 10), mAccent, sd * 0.08, by - R * 0.3, D + R * 0.76).rotation.z = sd * Math.PI / 2;

  // Baş: boyun gövdenin eğimini geri alır (baş düz kalır), baş kendi ekseninde döner.
  const neck = new THREE.Group(), head = new THREE.Group(), cy = hr * 0.5, neckY = by + R * 0.45 + hr * 0.12;
  neck.position.set(0, neckY, D + nz);
  bodyG.add(neck); neck.add(head);
  root.userData.head = head; // vithree lint
  head.rotation.order = 'YXZ';
  const skull = mesh(ball(hr, 40, 28), mHead, 0, cy, 0, head);
  skull.scale.set(...(K.headScale ?? [1.08, 0.94, 0.96]));
  const hs = skull.scale;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 320;
  const g = canvas.getContext('2d'), tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const face = plain(new THREE.Mesh(new THREE.SphereGeometry(hr * 1.012, 32, 20, Math.PI / 2 - 0.86, 1.72, Math.PI / 2 - 0.62, 1.12), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })));
  skull.add(face);
  let headTop = cy + hr * 0.9 * (hs.y / 0.94);
  // Göz lekesi ve maske yüz tuvaline boyanır (gözlerin altında kalır).
  if (markings === 'patch' || markings === 'mask') faceStyle.patch = { color: markCol, sides: markings === 'mask' ? [-1, 1] : [1] };

  // Burun ucu: üstte sabit ağızlık ve burun, altta konuşurken açılan çene. Ağız tuvale çizilmez.
  let jaw = null;
  const sn = o.snout ?? 'none'; let mouthY = cy - hr * 0.42, mouthZ = hr * 0.9; // ağzın baş eksenine göre yeri: yerken ve içerken hedefe inen nokta
  if (sn !== 'none') {
    const [mr, sx, sy, sz, mz] = { short: [0.3, 1.25, 0.8, 0.72, 0.84], long: [0.3, 1.1, 0.8, 1.3, 0.96], wide: [0.33, 1.5, 0.85, 0.8, 0.82], pig: [0.26, 1.15, 0.9, 0.7, 0.9] }[sn].map((v, i) => (i === 0 || i === 4 ? v * hr : v));
    const my = cy - hr * 0.3, zf = mz + mr * sz; mouthY = my - mr * sy * 0.7; mouthZ = zf * 0.92;
    mesh(ball(mr, 20, 14), mSnout, 0, my, mz, head).scale.set(sx, sy, sz);
    if (sn === 'pig') for (const sd of [-1, 1]) plain(mesh(ball(hr * 0.045, 10, 8), mInk, sd * hr * 0.09, my + hr * 0.02, zf - hr * 0.012, head)).scale.set(1, 1.5, 0.5);
    else plain(mesh(ball(hr * 0.095, 14, 10), mInk, 0, my + mr * sy * 0.52, zf - hr * 0.07, head)).scale.set(1.35, 0.9, 1);
    plain(mesh(ball(mr * 0.5, 12, 8), toon('#7a2a3a'), 0, my - mr * sy * 0.55, mz + mr * sz * 0.25, head)); // ağız içi
    jaw = new THREE.Group();
    jaw.position.set(0, my - mr * sy * 0.8, mz - mr * 0.2);
    head.add(jaw);
    mesh(ball(mr * 0.8, 16, 12), mSnout, 0, 0, mr * sz * 0.5, jaw).scale.set(sx * 0.85, 0.4, sz * 0.85);
    plain(mesh(ball(mr * 0.5, 12, 8), toon('#ff7a90'), 0, mr * 0.16, mr * sz * 0.62, jaw)).scale.set(sx * 0.7, 0.3, sz * 0.8); // dil
    if (o.whiskers) for (const sd of [-1, 1]) for (const a of [-0.18, 0.16]) { const wk = plain(mesh(new THREE.CylinderGeometry(0.007, 0.007, hr * 0.5, 5), mInk, sd * (mr * sx + hr * 0.2), my + a * hr * 0.4, mz + mr * 0.2, head)); wk.rotation.z = Math.PI / 2 + sd * a; wk.castShadow = false; }
  }
  if (accessories.includes('glasses')) {
    const gx = hr * 0.33 * hs.x, gy = cy + hr * 0.125 * hs.y, gz = hr * hs.z * 0.93;
    for (const sd of [-1, 1]) { const f = plain(mesh(new THREE.TorusGeometry(hr * 0.2, hr * 0.028, 8, 28), mInk, sd * gx, gy, gz + hr * 0.04, head)); f.rotation.y = sd * 0.3; }
    mesh(new THREE.CylinderGeometry(hr * 0.02, hr * 0.02, gx * 0.9, 6), mInk, 0, gy, gz + hr * 0.09, head).rotation.z = Math.PI / 2;
  }
  if (markings === 'wool') { mesh(ball(hr * 0.36, 16, 12), mBody, 0, headTop - hr * 0.08, -hr * 0.1, head); for (const sd of [-1, 1]) mesh(ball(hr * 0.26, 14, 10), mBody, sd * hr * 0.3, headTop - hr * 0.16, hr * 0.02, head); headTop += hr * 0.2; }

  // Kulaklar: her biri kendi ekseninde; ruh haline göre dikilir ya da düşer.
  const ears = [], es = K.earSize;
  for (const s of [-1, 1]) {
    const e = new THREE.Group(), mE = markings === 'patch' && s === 1 ? mMark : mEar;
    head.add(e);
    if (o.ears === 'floppy') { e.position.set(s * hr * 0.84 * hs.x, cy + hr * 0.52, -0.02); mesh(new THREE.CapsuleGeometry(0.1 * k * es, 0.3 * k * es, 6, 14), mE, 0, -0.2 * k * es, 0, e).scale.set(1, 1, 0.55); e.userData = { base: s * 0.22, hang: true }; }
    if (o.ears === 'cat') {
      e.position.set(s * hr * 0.56 * hs.x, cy + hr * 0.6 * hs.y, -0.03 * k);
      mesh(new THREE.ConeGeometry(hr * 0.3 * es, hr * 0.62 * es, 14), mE, 0, hr * 0.26 * es, 0, e).scale.set(1, 1, 0.5);
      plain(mesh(new THREE.ConeGeometry(hr * 0.17 * es, hr * 0.38 * es, 12), mPink, 0, hr * 0.22 * es, hr * 0.085 * es, e)).scale.set(1, 1, 0.3);
      e.userData = { base: -s * 0.32 };
    }
    if (o.ears === 'bunny') {
      e.position.set(s * hr * 0.42, cy + hr * 0.7 * hs.y, -0.04 * k);
      mesh(new THREE.CapsuleGeometry(0.1 * k * es, 0.5 * k * es, 6, 14), mE, 0, 0.3 * k * es, 0, e).scale.set(1, 1, 0.6);
      plain(mesh(new THREE.CapsuleGeometry(0.055 * k * es, 0.38 * k * es, 5, 10), mPink, 0, 0.3 * k * es, 0.05 * k * es, e)).scale.set(1, 1, 0.3);
      e.userData = { base: -s * 0.14 };
    }
    if (o.ears === 'bear') { e.position.set(s * hr * 0.72 * hs.x, cy + hr * 0.66 * hs.y, -0.03 * k); mesh(ball(0.17 * k * es, 20, 14), mE, 0, 0, 0, e); plain(mesh(ball(0.1 * k * es, 14, 10), mPink, 0, 0, 0.11 * k * es, e)).scale.set(1, 1, 0.45); e.userData = { base: 0 }; }
    if (o.ears === 'round') { e.position.set(s * hr * 0.84 * hs.x, cy + hr * 0.6 * hs.y, -0.05 * k); mesh(ball(0.27 * k * es, 20, 14), mE, 0, 0.06 * k, 0, e).scale.set(1, 1, 0.3); plain(mesh(ball(0.18 * k * es, 16, 10), mPink, 0, 0.06 * k, 0.06 * k * es, e)).scale.set(1, 1, 0.25); e.userData = { base: 0 }; }
    if (o.ears === 'horns' || o.horns) mesh(new THREE.ConeGeometry(0.075 * k, 0.26 * k, 12), mLight, s * hr * 0.4 * hs.x, headTop + 0.06 * k, -0.04 * k, head).rotation.z = -s * 0.4;
    ears.push([e, s]);
  }
  if (hat) addHat(mesh, head, { hat, hatColor, accent, mWhite: mLight, w: hr * 0.86, y: headTop - hr * 0.22 });
  if (accessories.includes('bow')) addBow(mesh, head, mAccent, hr * 0.5 * hs.x, headTop - hr * 0.06, hr * 0.3, k);
  // Taşıma noktaları: ağız (burnun ucu, çenelerin arası) ve sırt. Sahne katmanı tutulan eşyayı buraya koyar; baş ve gövdeyle birlikte oynar.
  const mouthA = new THREE.Object3D(), backA = new THREE.Object3D(), _w = new THREE.Vector3();
  { const S2 = { short: [0.3, 0.8, 0.72, 0.84], long: [0.3, 0.8, 1.3, 0.96], wide: [0.33, 0.85, 0.8, 0.82], pig: [0.26, 0.9, 0.7, 0.9] }[sn]; if (S2) mouthA.position.set(0, cy - hr * 0.3 - S2[0] * hr * S2[1] * 0.8, S2[3] * hr + S2[0] * hr * S2[2] * 0.8); else mouthA.position.set(0, cy - hr * 0.4, hr * 0.95); }
  head.add(mouthA);
  backA.position.set(0, by + R * (markings === 'wool' ? 1.25 : 0.98), D * 0.5);
  bodyG.add(backA);

  root.userData.joints = [['head', head, [0, cy, 0]], ['body', bodyG, [0, by, D / 2]], ...[['left front', FL], ['right front', FR], ['left hind', HL], ['right hind', HR]].map(([s, l]) => [`${s} paw`, l.paw, [0, -PH, 0], s]), ...[['left', FL, HL], ['right', FR, HR]].flatMap(([s, f, h]) => [[`${s} elbow`, f.joint, [0, 0, 0]], [`${s} hock`, h.low, [0, 0, 0]]]), ['tail', tailTip ?? tailG, [0, 0.25, 0]], ...ears.map(([e, s]) => [`${s > 0 ? 'left' : 'right'} ear`, e, [0, e.userData.hang ? -0.35 * k : 0.35 * k, 0]])]; // motionprobe.js
  const bubble = emoteBubble(root);
  // Kadraj boyu: kameralar ve bakış başı boyun ~%74'ünde arar (iki ayaklılardaki oran). Dört ayaklıda baş gövdeye göre
  // alçakta durduğundan boy baş merkezinden türetilir; gerçek tepe (top) yalnız duygu balonu içindir.
  const top = H + neckY + headTop + 0.1, height = (H + neckY + cy) / 0.74;
  outline(root, { aspect });
  const hasJaw = !!jaw, dropMax = H - R * 0.32, paintFace = (c, e) => drawSkinFace(c, 512, 320, e, faceStyle);
  const liftOf = (arm, swing) => Math.max(1.9 * clamp(((arm ?? 0.12) - 0.12) / 2.4, 0, 1.25), clamp(-(swing ?? 0), 0, 2.4));
  const NO_REAR = { jump: 0, hop: 0, spin: 0, fall: 0, shiver: 0, give: 0, throw: 0, catch: 0, sleep: 0, eat: 0, yawn: 0, stretch: 0, surprise: 0.4, dance: 0.6 };
  const QL = [{}, {}, {}, {}], c1 = (v, m) => Math.max(-m, Math.min(m, v)); // yürüyüş çözücüsünün çıktısı: her apply() baştan doldurur
  // Ruh haline bağlı duruş: kulak dikliği, kuyruk [hız, genlik, sarkma], ağız açıklığı. Geçişte iki ruh halinin değerleri harmanlanır.
  const wg = o.wag ?? 0.6;
  const MOOD = { happy: [0.5, 17, 0.6, 0.15, o.wag >= 1 ? 0.45 : 0], sad: [-1, 2, 0.04, -1.6, 0], wow: [1, 0, 0, 0.3, 0.5], angry: [-0.6, 9, 0.14, -0.5, 0], scared: [-1, 6, 0.05, -1.5, 0.1], sleepy: [-0.5, 1.5, 0.05, -0.6, 0], shy: [-0.6, 5, 0.16, -0.8, 0], proud: [0.7, 6, 0.3, 0.5, 0], disgusted: [-0.7, 2, 0.05, -0.4, 0.1], curious: [1, 5, 0.2, 0.25, 0], normal: [0, 3.4, 0.14, 0, 0] };
  const moodPose = (m, tm) => { const [perk, spd, amp, drop, open] = MOOD[m] ?? MOOD.normal; return [perk, drop, Math.sin(lifeS * 9 + tm * (wg < 1 ? 2.2 + spd * 0.2 : spd)) * amp * (wg < 1 ? 0.45 + wg : 1), open]; };

  const kin = kind === 'animal' ? spec.species ?? V?.species ?? 'dog' : kind, lifeS = spec.life ?? 0.37, life = {}; // yürüyüşün sırası ve boştaki davranışlar türe göredir (motion.js → beastGait, beastLife)
  const PAW = new THREE.Matrix4(), PAWI = new THREE.Matrix4(), PW = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], PT = [0, 0, 0]; // patilerin istediği yer (sol arka, sol ön, sağ arka, sağ ön), plandan önce (footwork.js)
  const self = {
    root, kind, height: height * scale, paws: PW, pawFree: false,
    /**
     * Taşıma noktası, dünya koordinatında: 'mouth' ya da 'back'. Son apply() edilen pozdan okunur (kendi durumu yoktur).
     * Döner: { x, y, z, rotY: eşyanın bakacağı yön, size: oraya sığan eşya genişliği }.
     */
    anchor(mode = 'mouth') {
      const A = mode === 'back' ? backA : mouthA;
      A.getWorldPosition(_w);
      return { x: _w.x, y: _w.y, z: _w.z, rotY: root.rotation.y + turn.rotation.y + (mode === 'back' ? 0 : head.rotation.y), size: (mode === 'back' ? R * 2.1 : hr * 0.8) * scale };
    },
    /** İki ayaklılarla aynı poz nesnesi (bkz. createCharacter). Saf: yalnız p'ye bağlıdır. */
    apply(p) {
      root.visible = p.visible ?? true;
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0, run = p.walk?.run ? 1 : 0, tm = p.time ?? 0;
      const act = p.act?.type, u = p.act?.u ?? 0, env = p.act?.env ?? 0, mood = p.face?.mood ?? 'normal', sit = p.sit ?? 0, lean = p.lean ?? 0;
      // Kollar → ön patiler. İkisi birden kalkarsa hayvan arka ayakları üstünde doğrulur; tek kol tek patidir.
      let aL = liftOf(p.armL, p.swingL), aR = liftOf(p.armR, p.swingR);
      const both = Math.min(aL, aR), rk = NO_REAR[act ?? p.armAct] ?? 1;
      if (rk === 0) { aL -= both; aR -= both; }
      const rear = clamp(both / 1.3) * rk, one = clamp((Math.max(aL, aR) - (rk === 0 ? 0 : both)) / 1.5) /* yalnız iki patinin farkı tek pati sayılır: ikisi birlikte kalkınca arka bir an oturuşa, sonra doğrulmaya gidiyor, topuk bir karede geri atlıyordu */ * (1 - rear) * (1 - w);
      const leap = act === 'jump' || act === 'hop' || act === 'spin' ? clamp(both / 2) : 0;
      const lie = act === 'sleep' ? env : 0; // uyurken yere yatar
      const graze = p.graze ?? 0; // yerden yerken ön taraf alçalır, baş yere iner
      // Ruh hali: geçiş sırasında (p.face.from, p.face.k) önceki ve yeni duruş arasında harmanlanır; tek karelik sıçrama olmaz.
      let [perk, tDrop, tWag, mOpen] = moodPose(mood, tm);
      if (p.face?.from && p.face.from !== mood && (p.face.k ?? 1) < 1) { const f = moodPose(p.face.from, tm), mk = p.face.k; perk = f[0] + (perk - f[0]) * mk; tDrop = f[1] + (tDrop - f[1]) * mk; tWag = f[2] + (tWag - f[2]) * mk; mOpen = f[3] + (mOpen - f[3]) * mk; }
      // Okşanıyor (film.js → p.patted): ele doğru yaslanır, yüzü ve kuyruğu sevinir. Gerçekçi hayvanınki beast.js'tedir.
      const pat = clamp(typeof p.patted === 'object' ? p.patted?.k ?? 0 : p.patted ?? 0), patS = Math.abs(p.patted?.dir ?? 0) > 0.25 ? Math.sign(p.patted.dir) : 0;
      if (pat > 0) { const f = moodPose('happy', tm); perk += (f[0] - perk) * pat; tDrop += (f[1] - tDrop) * pat; tWag += (f[2] - tWag) * pat; }
      // Devrilme: yana düşer; geriye düşerse sırtüstü yuvarlanır.
      const roll = (p.tilt ?? 0) + Math.sin(ph) * 0.03 * w + Math.max(0, -lean - 0.3) * 1.75, down = clamp(Math.abs(roll) / 1.4);
      // Kalçalar: oturma ve doğrulma arkayı, öne eğilme (selam, üzüntü) önü indirir.
      const bowX = Math.max(0, lean - 0.08 * w), bowK = clamp((bowX - 0.06) / 0.10), bow = clamp(bowX * 2 * bowK * bowK * (3 - 2 * bowK)) /* durunca gelen küçük öne yatış (fren) ön bacakları kırmaz: bacağın açısı çöküşün karekökü kadardır, yüzde birlik yatış patiyi bir karede öne atıyordu */ * (act === 'sad' ? 0.2 : act === 'jump' || act === 'hop' ? 0 /* sıçramadan önceki çöküş bütün bacaklarladır: yalnız önü kırılınca basan ön patiler bir karede öne kayıp geri geliyordu */ : 1) * (1 - rear);
      // Yerden yerken ve içerken ağız hedefin yüksekliğine iner (p.grazeY: yiyeceğin ya da suyun üstü, dünya birimi): başın eğimi, yetmezse ön tarafın çöküşü buradan çözülür. Sabit açıyla uzun bacaklının ağzı kabın bir baş üstünde kalıyordu.
      let gF = 0.42, gP = 0.5;
      if (graze > 0) { const yT = (p.grazeY ?? 0) / scale, Rm = Math.hypot(mouthY, mouthZ), dm = Math.atan2(mouthZ, mouthY), PM = 0.8; /* baş bundan çok eğilmez: önden bakınca yüz kaybolur, hayvan tepesiyle okunur; gerisini ön bacaklar kırılarak alır */
        for (let it = 0; it < 4; it++) { const t1 = Math.asin(clamp((gF * dropMax) / D, -0.9, 0.9)), yN = H + neckY * Math.cos(t1) - (D + nz) * Math.sin(t1), c = (yT - yN) / Rm, low = Math.cos(PM + 0.15 * t1 + dm); if (c >= low || gF >= 0.75) { gP = clamp(Math.acos(clamp(c, -1, 1)) - dm - 0.15 * t1, 0.2, PM); break; } gF = Math.min(0.75, gF + ((low - c) * Rm) / dropMax * 1.1); gP = PM; } }
      const dH = clamp(Math.max(sit, rear * 0.42, one * 0.55, lie)) * dropMax, dF = clamp(Math.max(bow * 0.8, lie, graze * gF)) * dropMax;
      const th0 = Math.asin(clamp((dF - dH) / D, -0.9, 0.9)) - rear * 0.95 - one * 0.1 + clamp(lean, -0.3, 0) * 0.8;
      // Yürüyüş: hıza göre yanal sıralı yürüyüş, tırıs ya da dörtnal (bkz. motion.js → QUAD_GAITS). Yerdeki pati dünyada kıpırdamaz.
      // Basış sırası türündür: tavşan yürürken de sıçrar, fare yarım sıçrayışla koşar, ayı rahvan gider, ağır gövdeli dörtnalda az havalanır. Döngüde alınan yol değişmez, yalnız bölünüşü değişir.
      const wk = p.walk ?? {}, hopS = kin === 'bunny', G0 = QUAD_GAITS[wk.quadGait] ?? (run ? QUAD_GAITS.gallop : QUAD_GAITS.trot), gal = hopS || G0 === QUAD_GAITS.gallop, plan = wk.plan ?? null, F0 = (wk.F ?? H * Math.sin(G0.A) * 0.8) * (plan ? 1 : w), dut0 = plan && wk.duty ? wk.duty : G0.duty, cyc = (2 * F0) / dut0;
      const BG = beastGait(kin, gal ? 'gallop' : G0 === QUAD_GAITS.trot ? 'trot' : 'walk', cyc, D, hopS ? null : dut0); if (hopS) { BG.duty = clamp((H * 1.3) / Math.max(1e-6, cyc), 0.18, 0.46); BG.F = (cyc * BG.duty) / 2; }
      const Q = { ...(gal ? QUAD_GAITS.gallop : G0), ...BG }, F = BG.F, heavy = gal && BG.reach <= 0.06;
      for (let i = 0; i < 4; i++) quadLeg(ph, i, Q, F, QL[i], plan);
      // Gövde: adımla çöker; tırısta adım başına bir, dörtnalda döngü başına bir kez yaylanır; dörtnalda sırt öne arkaya sallanır.
      const drop = (H - Math.sqrt(Math.max(0.01, H * H - F * F))) * (plan ? w : 1), mid = Math.PI * ((BG.hind ?? 0) + (BG.fore ?? 0)), air = !gal ? 0 : hopS ? 1.15 * Math.max(0, Math.cos(ph - mid)) : heavy ? 0.7 * Math.max(0, -Math.cos(ph - mid)) : Math.max(0.75 * Math.max(0, Math.cos(ph - mid)), Math.max(0, -Math.cos(ph - mid))); /* mid: arka itişle ön basışın ortası: açılmış uçuş; yarım döngü sonrası toplanmış uçuş (ağır gövdeli yalnız onu yapar) */
      const bob = (gal ? Q.bob * H * (air * air * 1.6 - 0.35) : G0 === QUAD_GAITS.trot ? Q.bob * H * Math.sin(ph * 2 - 0.9) : Q.bob * H * Math.sin(ph * 4)) * w, dyB = -drop * 0.6 + bob;
      const th = th0 + (gal ? -Q.pitch * (heavy ? 0.7 : 1) * Math.cos(ph - 0.5) : Q.pitch * Math.sin(ph * 2)) * w;
      root.position.set(p.x ?? 0, (p.y ?? 0) * scale, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      // Sahne kuralı: yüz kameraya dönükken gövde üç çeyrek durur, yoksa hayvan yalnız bir baş gibi görünür.
      const yw = Math.atan2(Math.sin(root.rotation.y), Math.cos(root.rotation.y));
      const cheat = (p.walk?.cheat ?? quadCheat(yw, w)) * (1 - down), tn = wk.turn;
      turn.rotation.y = cheat;
      const [sx, sy, sz] = squashScale(p.squash ?? 1);
      rig.scale.set(sx, sy, sz);
      rig.rotation.set(0, 0, roll + (wk.bank ?? 0) - 0.05 * pat * patS * (1 - sit));
      rig.position.y = Math.abs(Math.sin(roll)) * R * 0.95;
      const LV = beastLife(kin, lifeS, tm, life), calm = clamp(p.still ?? 0) * (1 - w) * (1 - lie) * (1 - graze), watch = calm * (1 - 0.85 * (p.hush ?? 0)) * (1 - pat) * (p.hold?.k ? 1 - p.hold.k : 1), nt = p.notice; // boştaki küçük davranışlar: biri konuşurken durulur, onu dinler
      bodyG.position.y = H - dH + dyB; bodyG.position.x = H * ((gal ? 0 : (BG.roll ?? 0) * 1.3 * Math.cos(ph) * w) /* ağır hayvanın gövdesi basan yana kayar */ + 0.03 * LV.sway * calm * (1 - clamp(sit)));
      bodyG.rotation.x = th;

      // Bacaklar: dünya açısı hesaplanır, gövdenin eğimi geri alınır. Pati gidiş yönünde basar (dl); kalça ekseni, pati yere değecek kadar iner ya da kalkar.
      const fold = (d) => -Math.acos(clamp((H - d) / H, 0.05, 1));
      const da = w > 0 && wk.dir != null ? Math.atan2(Math.sin(wk.dir - yw), Math.cos(wk.dir - yw)) : 0, bk = Math.abs(da) > Math.PI / 2 ? -1 : 1 /* geri adım: bacak arkaya dönmez, adım ters işaretle atılır. Yarım tur dönen bacak adımın başında ve sonunda patiyi yana savuruyordu */, dl = (bk < 0 ? da - Math.sign(da) * Math.PI : da) * Math.min(1, w * 3), dth = Math.sin(th) - Math.sin(th0);
      const trail = plan && w > 0 && wk.trail?.length ? wk.trail : null /* film.js: [faz, gövde yönü − şimdiki yön, gövdenin köke göre açısı, …] geriye doğru */, PH2 = [0, 0], BK = [0, 0], back = (q) => { let p0 = wk.phase ?? 0, y0 = 0, c0 = wk.cheat ?? 0; BK[0] = 0; BK[1] = c0; if (q >= p0) return BK; for (let j = 0; j < trail.length; j += 3) { const p1 = trail[j], f = p1 <= q ? (p0 - p1 > 1e-6 ? (p0 - q) / (p0 - p1) : 1) : -1; if (f >= 0) { BK[0] = y0 + (trail[j + 1] - y0) * f; BK[1] = c0 + (trail[j + 2] - c0) * f; return BK; } p0 = p1; y0 = trail[j + 1]; c0 = trail[j + 2]; } BK[0] = y0; BK[1] = c0; return BK; };
      PAW.identity(); for (const o of [root, rig, turn, bodyG]) { o.updateMatrix(); PAW.multiply(o.matrix); } PAWI.copy(PAW).invert(); self.pawFree = down > 0.02;
      const set = (L, side, hind, lift, G, i) => {
        const pivot = L.pivot; let gd = G.d * bk, side1 = 0, up = 0, ox = 0, oz = 0;
        if (trail && G.pu > -2) { // yol kıvrılırken, dönüş yürürken biterken ya da gövde üç çeyreğe geçerken: basan pati, bastığı andaki gövde yönüne göre yerinde kalır (her pati kendi basışına bakar; bkz. motion.js → plantHold)
          const k = (1 - smoothstep(0, 1, G.sw)) * (tn ? smoothstep(0, 0.5, w) : 1), T = k > 0 ? back(plan.from + 2 * Math.PI * Math.max(0, G.pu)) : null;
          if (T && (T[0] || T[1] !== cheat)) { const rx = pivot.position.x, rz = pivot.position.z + bodyG.position.z, o = plantHold(rx, rz, turn.position.z, gd, G.pu < 0 ? 0 : F * bk, dl, T[0] * k, cheat, cheat + (T[1] * (1 - down) - cheat) * k, PH2); ox = o[0] - rx - gd * Math.sin(dl); oz = o[1] - rz - gd * Math.cos(dl); }
        }
        if (tn) { // basan pati, gövde dönerken yerinde kalır
          const g = (side > 0) === !!hind ? 0 : 1, d = tn.d[g], z0 = pivot.position.z + bodyG.position.z, o = plantShift(pivot.position.x, z0, turn.position.z, d, cheat, tn.c[g] * (1 - down)); ox += o[0]; oz += o[1]; up = tn.k[g] * 0.07;
        }
        if (ox || oz) { side1 = Math.asin(clamp((ox * Math.cos(dl) - oz * Math.sin(dl)) / H, -0.9, 0.9)); gd = (G.d * bk + ox * Math.sin(dl) + oz * Math.cos(dl)) / Math.cos(side1); }
        // Çökük bacağın (yerken ön, otururken arka) patisi omzun önündedir; adımın payı bu uzaklığa eklenir, açıya değil. Açılar toplanınca çökükken yürüyen hayvanın (yemekten kalkıp yerine dönerken) patisi yerden kopup geriye savruluyor, basan pati kayıyordu.
        const fa = hind ? fold(dH) : fold(dF) * (1 - clamp(lift)), sf = -H * Math.sin(fa) * (hind ? 1 - Math.max(0.42 * clamp(sit), 0.55 * rear, 0.3 * one) : 1) * (hind ? Math.sqrt(1 - Math.exp(-dH / (0.1 * H))) : 1) /* çöküş başlarken pati karekökle fırlamaz */ /* oturanın arka patisi dizinin altındadır */;
        let dq = dl; if (sf > 1e-4) { dq = dl * (1 - clamp(sf / (0.25 * H))); /* çökük bacak gidiş yönüne dönmez: öne uzanmış pati geri adımda arkaya savrulmaz, adımın payı gövde eksenlerinde eklenir */ const l0 = Math.sin(side1) * H, a0 = gd * Math.cos(side1), bx = l0 * Math.cos(dl) + a0 * Math.sin(dl), bz = -l0 * Math.sin(dl) + a0 * Math.cos(dl) + sf; side1 = Math.asin(clamp((bx * Math.cos(dq) - bz * Math.sin(dq)) / H, -0.9, 0.9)); gd = (bx * Math.sin(dq) + bz * Math.cos(dq)) / Math.cos(side1); }
        const tg = Math.asin(clamp(gd / H, -0.95, 0.95)), hop = (gal ? air * Q.bob * H * 0.9 * w : 0) + (hind ? 0 : Math.min(0.12 * H, 0.6 * sf) * ((k) => k * k * (3 - 2 * k))(clamp(w * 3))); /* çöküş açılırken pati omzun altına geri gelir (bacak eğilmez): yürüyüşle üst üste gelen bu yolu pati yerde sürünerek değil, yerden kesilerek alır */
        let ang = -tg - (hind ? 0 : lift * 0.85);
        ang += (hind ? 0.7 : -0.7) * leap + (hind ? 0.3 : -0.4) * down;
        pivot.rotation.order = 'YXZ';
        pivot.rotation.set(clamp(ang, -2.7, 1.4) - th * Math.cos(dq), dq, side1 - th * Math.sin(dq) /* gövdenin eğimi gövdenin ekseninde geri alınır: bacak gidiş yönüne dönükken (geri adım: dl = π) eğim ters yöne eklenmez */ + side * (hind ? 0.55 * lie + 0.12 * sit : 0.22 * clamp(lift) + (act === 'clap' ? -0.3 * env * (0.5 - 0.5 * Math.cos(u * Math.PI * 6)) : 0)));
        pivot.position.y = G.h * (plan ? Math.min(1, w * 3) : w) + up + hop - H * (Math.cos(fa) - Math.cos(tg) * Math.cos(side1)) - dyB + pivot.position.z * dth; // yerdeki patinin tabanı tam yerde
        pivot.updateMatrix(); _w.set(0, -H, 0).applyMatrix4(pivot.matrix);
        // Eklemler. U, V: dünyanın yukarısı ve gidiş yönü, gövdenin uzayında. air2: patinin havadaki payı; bilek ve topuk eklemi havada kırılır, pati geride sarkar.
        const ct = Math.cos(th), st = Math.sin(th), U = [0, ct, -st], Vt = [Math.sin(dq) * bk, st * Math.cos(dq) * bk, ct * Math.cos(dq) * bk] /* yol */, qk = facingOf(da) * Math.min(1, w * 3) * (sf > 1e-4 ? 1 - clamp(sf / (0.25 * H)) : 1), V = [Math.sin(qk), st * Math.cos(qk), ct * Math.cos(qk)] /* dizin ve dirseğin düzlemi: gövde yola ters dönerken yarım tur atlamaz */, air2 = clamp(G.h / Math.max(0.01, Q.lift)) * w, back1 = clamp(-(G.d * Math.cos(da - qk)) / Math.max(0.05, F), -1, 1), up1 = clamp(lift), rest = Math.max(clamp(sit), lie);
        const Ap = add3(add3(L.A, U, 0.3 * G.h * w - (hind ? 0.02 : 0.03) * H * back1 * w), Vt, (hind ? 0.05 : 0.08) * G.d * w); // kürek ve kalça da oynar
        let P = [_w.x, _w.y, _w.z]; let fu = 0; { const q = wk.feet4?.[i], v = PW[i]; _w.applyMatrix4(PAW); v[0] = _w.x; v[1] = _w.y; v[2] = _w.z; if (q) { PT[0] = v[0]; PT[1] = v[1]; PT[2] = v[2]; footTo(PT, q, 0.38 * H * scale); _w.set(...PT).applyMatrix4(PAWI); P = [_w.x, _w.y, _w.z]; fu = q.u; } } /* basan pati dünyada yerinde durur (footwork.js) */ if (up1 > 0) P = mix3(P, Ap, 0.2 * up1);
        const curl = air2 * (0.75 + 0.25 * back1) + 0.5 * fu, W = add3(P, U, PH), a = hind ? 0.42 + 0.3 * back1 * w + 0.45 * curl + 0.95 * rest - 0.2 * leap : -0.1 - 0.12 * back1 * w + 0.95 * curl + 0.5 * up1 + 0.5 * leap;
        const C = add3(add3(W, U, L.m * Math.cos(a)), V, L.m * Math.sin(a) * (hind ? -1 : 1)), J = twoBone(Ap, C, L.l1, L.l2, hind ? kneeDir(sub3(C, Ap), U, V) : mix3([0, 0, 0], kneeDir(sub3(C, Ap), U, V, 1 - 2 * Math.max(lie, bow)), -1)) /* dirsek geriye bakar; yatarken yukarı */;
        L.tube.userData.bend([Ap, J.joint, C, W], J.normal); L.joint.position.set(...J.joint); L.low.position.set(...C);
        L.paw.position.set(...W); L.paw.rotation.set(-th * Math.cos(qk) + (hind ? 0.7 : 1.0) * curl + 0.55 * up1 + 0.5 * leap + (hind ? 0.75 : 0.4) * clamp((p.y ?? 0) / 0.3) * (1 - down) /* havada pati sarkar */, qk, 0);
        if (L.thigh) { const q = sub3(J.joint, Ap); L.thigh.position.set(...add3(Ap, q, 0.3)); L.thigh.rotation.set(0.75 * Math.atan2(-q[2], -q[1]) * (Math.abs(q[1]) > 1e-4 ? 1 : 0), 0, 0); }
      };
      // Omurga: dörtnalda arka ayaklar öne gelirken kamburlaşır, uzanırken açılır; yürürken yana dalgalanır; oturunca yuvarlanır.
      { const arch = R * ((gal ? 0.2 * Math.cos(ph + 1.25) : 0.03 * Math.cos(ph * 2)) * w + 0.10 * clamp(sit) + 0.05 * (p.breath ?? 0) * 0.3), side = 0.1 * R * Math.sin(ph) * w * (gal ? 0.3 : 1), at = (z) => { const q = 1 - (2 * z / D - 1) ** 2; return [side * Math.max(-0.4, q), arch * Math.max(-0.8, q)]; }; for (const e of spine) if (e.bend) e.bend(at); else { const q = at(e.p.z); e.m.position.set(e.p.x + q[0], e.p.y + q[1], e.p.z); } }
      set(FL, 1, 0, aL, QL[1], 1); set(FR, -1, 0, aR, QL[3], 3); set(HL, 1, 1, 0, QL[0], 0); set(HR, -1, 1, 0, QL[2], 2);

      // Baş. Ağızda taşınan eşya için kol yerine baş çalışır.
      let toss = 0;
      if (act === 'throw') toss = 0.3 * Math.sin(Math.PI * clamp(u / 0.375) * 0.5) - 0.75 * Math.sin(Math.PI * clamp((u - 0.375) / 0.3));
      if (act === 'give') toss = 0.3 * Math.sin(Math.PI * clamp(u));
      if (act === 'catch') toss = -0.25 * Math.sin(Math.PI * clamp(u));
      neck.rotation.x = -th * 0.85;
      neck.position.y = neckY - lie * hr * 0.2 - 0.6 * bob; // baş gövdeden daha durgundur
      head.rotation.set((p.headPitch ?? 0) + toss + lie * 0.12 + graze * gP + watch * (0.5 * LV.pitch + 0.10 * LV.sniff + 0.03 * LV.bob) + (gal ? 0 : ({ cow: 0.05, deer: 0.045, sheep: 0.035 }[kin] ?? 0.015) * Math.sin(ph * 2 - 0.6) * w) /* yürürken baş adımla sallanır */, (p.headYaw ?? 0) - cheat + 0.45 * watch * LV.yaw, (p.headTilt ?? 0) - 0.10 * pat * patS);
      const open = Math.max(p.face?.mouth ?? 0, mOpen), vis = p.face?.vis;
      if (jaw) { jaw.rotation.x = open * 0.62; jaw.scale.x = 1 + (vis ? 0.16 * vis.w * Math.min(1, open * 3) : 0); } // çene: açıklık replikten, genişlik ağız biçiminden
      const fc = pat > 0.02 && mood !== 'happy' && !(p.face?.from && (p.face.k ?? 1) < 1) ? { ...p.face, mood: 'happy', from: mood, k: pat } : p.face ?? {}; // okşanırken gözler güler
      blendFace(g, 512, 320, hasJaw ? { ...fc, beak: true } : fc, paintFace);
      tex.needsUpdate = true;

      // Kulaklar: sevinçte ve şaşkınlıkta dikilir, üzüntüde düşer, öfkede arkaya yatar.
      // Gövdeyi gecikmeyle izlerler (p.sec: yay tepkisi): koşarken geriye yatar, zıplayınca sarkık kulak havalanır, durunca sallanıp oturur.
      const S = p.sec;
      for (const [e, s] of ears) {
        const b = e.userData.base ?? 0, i = e.userData.hang ? 1 : 0, f = S ? S.f[i] : 0, sd = S ? S.s[i] + S.yaw[i] * 0.25 : 0, y = S ? S.y[i] : 0, j = s > 0 ? 0 : 1, hk = (nt?.[2] ?? 0) * (1 - 0.6 * lie), fl = LV.flick[j] * (1 - w) * (1 - 0.5 * lie), tn2 = s * (hk * (0.7 * Math.max(0, s * (nt?.[0] ?? 0)) + 0.5 * Math.max(0, -(nt?.[1] ?? 1))) + 0.5 * LV.ear[j] * (1 - hk) * calm); /* sesin geldiği yandaki kulak ona döner; sessizlikte her kulak kendi başına dinler ve seğirir */
        if (e.userData.hang) e.rotation.set(c1(-f * 3, 0.9), 0.5 * tn2, s * (0.22 * fl + 0.12 * hk) + b + s * (0.28 * Math.max(0, perk) - 0.14 * Math.max(0, -perk)) + c1(-sd * 3, 0.5) + s * c1(Math.max(0, y) * 4.5, 1.0));
        else e.rotation.set(-0.28 * Math.max(0, -perk) + c1(f * 2.2, 0.6), tn2, b - s * 0.3 * fl - s * (0.55 * Math.max(0, -perk) - 0.14 * Math.max(0, perk)) + c1(-sd * 1.8, 0.4) - s * c1(-y * 1.4, 0.4));
      }
      // Kuyruk: mutluyken hızlı sallanır, üzgünken sarkar, şaşkınken dikilir. Zamandan kapalı biçimde.
      // Sarkan kuyruk yere doğru düz iner: uç kıvrımı yukarıdan (0,6) aşağıya (−0,3) döner; toplam sarkma sınırlıdır (bacaklara girmesin).
      const tHang = Math.max(tDrop + tailRest, -1.75) * tailGive; // ponpon ve kıvrık kuyruk gövdeye gömülmesin diye az oynar
      tailG.rotation.set(tHang - th * 0.8 - lie * 0.9 + (S ? c1((S.f[1] * 2.2 - S.y[1] * 1.5) * tailGive, 0.7) : 0), S ? c1(-S.yaw[1] * 0.8 * tailGive, 0.5) : 0, tWag + 0.55 * tailGive * LV.tail * calm + Math.sin(ph * (run ? 1 : 2)) * 0.12 * w + (S ? c1(-S.s[1] * 3 * tailGive, 0.6) : 0));
      if (tailTip) tailTip.rotation.x = 0.6 - 0.9 * smoothstep(-0.5, -1.6, tHang);
      bubble(p.emote, 0.5, top, zH);
    },
  };
  return self;
}
