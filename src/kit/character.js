// Parametrik çizgi film karakteri. Tek iskelet, çok görünüm:
//   createCharacter({ kind: 'robot' | 'critter' | 'blob', color, accent, ears, scale })
// Dört ayaklılar ayrı bir iskelettir: kind: 'dog' | 'cat' | 'animal' (dosyanın sonundaki createQuadruped).
// Bütün türler aynı poz arayüzünü paylaşır; bu yüzden her eylem (yürü, zıpla, el salla…) hepsinde çalışır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPattern } from './patterns.js';
import { toon, outline, mulberry32, clamp, smoothstep } from 'vithree';

const INK = '#2b1b3a';

function drawScreenFace(g, W, H, e, eye, F = {}) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0b1030';
  g.beginPath(); g.roundRect(0, 0, W, H, 70); g.fill();
  g.fillStyle = g.strokeStyle = eye; g.lineCap = 'round';
  const lx = (e.lookX ?? 0) * 30, ly = (e.lookY ?? 0) * 22, open = 1 - (e.blink ?? 0);
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 112 + lx, cy = 128 + ly;
    if (e.mood === 'happy') { g.lineWidth = 24; g.beginPath(); g.arc(cx, cy + 26, 44, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    else if (e.mood === 'wow') {
      g.beginPath(); g.ellipse(cx, cy, 50, 54 * Math.max(open, 0.08), 0, 0, 7); g.fill();
      g.fillStyle = '#0b1030'; g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill(); g.fillStyle = eye;
    } else {
      const h = (e.mood === 'sad' ? 70 : 100) * Math.max(open, 0.08) * (F.shape === 'round' ? 0.8 : F.shape === 'dot' ? 0.5 : 1), w = (F.shape === 'round' ? 80 : F.shape === 'dot' ? 50 : F.shape === 'tall' ? 46 : 64) * (F.size ?? 1);
      g.beginPath(); g.roundRect(cx - w / 2, cy - h / 2, w, h, Math.min(w, h) / 2 * (F.square ? 0.2 : 1)); g.fill();
      if (e.mood === 'sad' || e.mood === 'angry') {
        const d = e.mood === 'sad' ? s : -s;
        g.fillStyle = '#0b1030';
        g.beginPath(); g.moveTo(cx - d * 50, cy - 62); g.lineTo(cx + d * 50, cy - 62); g.lineTo(cx + d * 50, cy - 8); g.closePath(); g.fill();
        g.fillStyle = eye;
      }
    }
  }
  mouth(g, W / 2 + lx * 0.5, 246, e, 1.5);
}

function drawSkinFace(g, W, H, e, F = {}) {
  g.clearRect(0, 0, W, H);
  const lx = (e.lookX ?? 0) * 22, ly = (e.lookY ?? 0) * 16, open = 1 - (e.blink ?? 0);
  // Yüz stili (F): göz aralığı, boyu ve biçimi, yanak, kirpik, çil, kaş. Tohumlu karakterlerde her yüz başkadır.
  const gap = 92 * (F.gap ?? 1), sz = F.size ?? 1, ex = F.shape === 'round' ? 1.25 : F.shape === 'tall' ? 0.8 : 1, ey = F.shape === 'round' ? 0.86 : F.shape === 'tall' ? 1.12 : 1;
  if (F.patch) { g.fillStyle = F.patch.color; for (const s of F.patch.sides) { g.beginPath(); g.ellipse(W / 2 + s * gap, 140, 80, 90, s * 0.2, 0, 7); g.fill(); } } // göz lekesi (hayvanlar)
  if (F.cheeks ?? true) { g.fillStyle = F.cheekColor ?? 'rgba(255, 110, 150, 0.5)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 150, 196, 34, 22, 0, 0, 7); g.fill(); } }
  if (F.freckles) { g.fillStyle = 'rgba(120, 60, 30, 0.45)'; for (const s of [-1, 1]) for (const [dx, dy] of [[-14, 0], [0, -9], [14, 2], [2, 10]]) { g.beginPath(); g.arc(W / 2 + s * 148 + dx, 190 + dy, 4.5, 0, 7); g.fill(); } }
  g.fillStyle = g.strokeStyle = INK; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * gap + lx, cy = 138 + ly;
    if (e.mood === 'happy' || open < 0.15) {
      g.lineWidth = 15; g.beginPath();
      if (e.mood === 'happy') g.arc(cx, cy + 16, 30, Math.PI * 1.15, Math.PI * 1.85); else g.arc(cx, cy - 16, 30, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
    } else {
      const big = e.mood === 'wow' ? 1.3 : 1;
      const rx = 27 * big * sz * ex, ry = 38 * big * sz * ey;
      if (F.shape === 'dot') { g.beginPath(); g.arc(cx, cy, 17 * big * sz, 0, 7); g.fill(); }
      else {
        g.beginPath(); g.ellipse(cx, cy, rx, ry * open, 0, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + rx * 0.33, cy - ry * 0.34 * open, 10 * big * sz, 0, 7); g.fill(); g.fillStyle = INK;
        if (F.lashes) { g.lineWidth = 7; for (const a of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(cx + s * rx * 0.7 + Math.sin(a) * 6, cy - ry * 0.75 * open); g.lineTo(cx + s * (rx * 0.7 + 16) + Math.sin(a) * 20, cy - ry * open - 14 + Math.abs(a) * 14); g.stroke(); } }
      }
      if (F.brows && e.mood !== 'sad' && e.mood !== 'angry') { g.lineWidth = 11; g.beginPath(); g.arc(cx, cy - ry - 4, 34, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
      if (e.mood === 'sad' || e.mood === 'angry') {
        const d = e.mood === 'sad' ? 1 : -1;
        g.lineWidth = 12; g.beginPath(); g.moveTo(cx - s * 36, cy - 58 - d * 14); g.lineTo(cx + s * 30, cy - 58 + d * 14); g.stroke();
      }
    }
  }
  if (!e.beak) mouth(g, W / 2 + lx * 0.6, 222, e, 1.15); // gagalı türlerde ağzı gaga oynatır
}

function mouth(g, x, y, e, k) {
  const m = e.mouth ?? 0;
  if (m > 0.08) { g.beginPath(); g.ellipse(x, y, (20 - m * 4) * k, (4 + m * 20) * k, 0, 0, 7); g.fill(); return; }
  g.lineWidth = 8 * k; g.beginPath();
  if (e.mood === 'sad' || e.mood === 'angry') g.arc(x, y + 20 * k, 20 * k, Math.PI * 1.2, Math.PI * 1.8);
  else if (e.mood === 'wow') g.ellipse(x, y, 9 * k, 11 * k, 0, 0, 7);
  else g.arc(x, y - 16 * k, 22 * k, Math.PI * 0.18, Math.PI * 0.82);
  g.stroke();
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
export const CHARACTER_KINDS = Object.keys(KINDS);

const SKINS = ['#f7d7bd', '#f3c7a1', '#e2ab7d', '#c68e5f', '#a36c43', '#7a4a2b', '#5a3620'];
const HAIRS = ['#1d1d1f', '#3b2a1e', '#5a3825', '#8a5a2b', '#c98b3a', '#e8c66a', '#b5462c', '#d9d9de', '#7b5cff', '#ff6fa3', '#2ec4b6'];
const strSeed = (v) => { if (typeof v === 'number') return v >>> 0; let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

/**
 * Tohumdan karakter çeşidi: aynı tür, başka oranlar, yüz, kulak, kuyruk, burun, saç ve aksesuarlar.
 * variant('kid', 7) hep aynı çocuğu verir; her tohum başka biridir. Dönen nesne createCharacter'a yayılabilir.
 */
export function variant(kind = 'creature', seed = 0) {
  if (QUADS[kind]) return quadVariant(kind, seed);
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

export function createCharacter(spec = {}) {
  if (QUADS[spec.kind]) return createQuadruped(spec);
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
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = rig) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const legLen = K.legLen ?? 0.18, hip = 0.32 + legLen;
  const bodyY = hip + K.bodyR * 0.7 + K.bodyH / 2;
  const torso = bodyKind === 'box'
    ? mesh(new RoundedBoxGeometry(K.bodyR * 2, K.bodyH + K.bodyR * 1.7, K.bodyR * 1.7, 5, K.bodyR * 0.38), mBody, 0, bodyY)
    : mesh(new THREE.CapsuleGeometry(K.bodyR, K.bodyH, 8, 24), mBody, 0, bodyY);
  if (K.bodyScale) torso.scale.set(...K.bodyScale);
  // Kuyruk
  const tz = -K.bodyR * (K.bodyScale?.[2] ?? 1), ty = bodyY - K.bodyH / 2 - K.bodyR * 0.25;
  if (tail === 'ball') mesh(new THREE.SphereGeometry(0.13, 18, 12), mWhite, 0, ty, tz - 0.05);
  if (tail === 'stub') mesh(new THREE.ConeGeometry(0.1, 0.26, 12), mBody, 0, ty + 0.04, tz - 0.1).rotation.x = -1.2;
  if (tail === 'long') { const t = mesh(new THREE.CapsuleGeometry(0.055, 0.5, 6, 12), mBody, 0, ty + 0.2, tz - 0.2); t.rotation.x = -0.75; mesh(new THREE.SphereGeometry(0.09, 14, 10), mAccent, 0, ty + 0.46, tz - 0.42); }
  if (tail === 'fluffy') { mesh(new THREE.SphereGeometry(0.2, 18, 12), mBody, 0, ty + 0.12, tz - 0.16).scale.set(0.9, 1.25, 0.9); mesh(new THREE.SphereGeometry(0.13, 16, 10), mWhite, 0, ty + 0.36, tz - 0.22); }
  // Gövde aksesuarları
  const neckY = bodyY + K.bodyH / 2 + K.bodyR * 0.72;
  if (accessories.includes('bowtie')) for (const sd of [-1, 1]) { const b = mesh(new THREE.ConeGeometry(0.09, 0.16, 10), mAccent, sd * 0.08, neckY - 0.08, K.bodyR * 0.74); b.rotation.z = sd * Math.PI / 2; }
  if (accessories.includes('backpack')) { mesh(new RoundedBoxGeometry(K.bodyR * 1.3, K.bodyH + K.bodyR * 1.0, 0.24, 4, 0.08), mAccent, 0, bodyY + 0.03, tz - 0.1); mesh(new RoundedBoxGeometry(K.bodyR * 0.9, K.bodyR * 0.5, 0.08, 3, 0.03), mLimb, 0, bodyY - 0.06, tz - 0.24).userData.noOutline = true; }
  if (K.belly ?? true) mesh(new THREE.SphereGeometry(0.2, 24, 16), mWhite, 0, bodyY + 0.02, K.bodyR * 0.68).scale.set(1, 1, 0.55);
  if (K.wings) mesh(new THREE.ConeGeometry(0.13, 0.36, 12), mBody, 0, bodyY - 0.08, -K.bodyR - 0.08).rotation.x = -1.15; // kuyruk

  const head = new THREE.Group();
  head.position.set(0, K.headY, 0);
  rig.add(head);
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
  if (accessories.includes('scarf')) {
    const bTop = bodyY + K.bodyH / 2, hc = K.headY + K.earY, [hw, hh] = K.headHalf, ys = K.head === 'box' ? Math.min(bTop + K.bodyR * 0.5, hc - hh - 0.1) : clamp((bTop + K.bodyR + hc - hh) / 2, bTop, bTop + K.bodyR * 0.9); // kutu kafa boynu örter: atkı göğse iner
    const rb = Math.sqrt(Math.max(0, K.bodyR ** 2 - Math.max(0, ys - bTop) ** 2)) * (K.bodyScale?.[0] ?? 1), rh = K.head === 'box' ? 0 : hw * Math.sqrt(Math.max(0, 1 - ((ys - hc) / hh) ** 2)) * 0.96;
    const rs = Math.max(rb, rh, 0.14) + 0.035, sc = mesh(new THREE.TorusGeometry(rs, 0.075, 10, 28), mAccent, 0, ys, 0);
    sc.rotation.x = Math.PI / 2;
    mesh(new RoundedBoxGeometry(0.13, 0.3, 0.06, 3, 0.03), mAccent, rs * 0.45, ys - 0.17, rs * 0.92).rotation.z = -0.15;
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
  const hairKind = hair ?? K.hair ?? 'none';
  if (hairKind !== 'none' && K.head === 'ball') {
    const r = K.headR, mHair = toon(hairColor), hg = new THREE.Group();
    hg.position.set(0, 0.46, 0); hg.scale.set(...(K.headScale ?? [1.08, 0.94, 0.96])); head.add(hg);
    const cap = (theta, tilt) => { const m = mesh(new THREE.SphereGeometry(r * 1.05, 36, 22, 0, Math.PI * 2, 0, theta), mHair, 0, 0, 0, hg); m.rotation.x = tilt; return m; };
    cap(Math.PI * 0.5, -0.42);
    // Küt ve uzun saç: kâkülün arkasında, yüzü açık bırakan bir perde (kürenin yalnızca arka yayı).
    if (hairKind === 'bob' || hairKind === 'long') mesh(new THREE.SphereGeometry(r * 1.05, 36, 22, Math.PI - 0.5, Math.PI + 1.0, 0, Math.PI * (hairKind === 'long' ? 0.86 : 0.68)), mHair, 0, 0, 0, hg).material.side = THREE.DoubleSide;
    if (hairKind === 'spiky') for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, c = mesh(new THREE.ConeGeometry(0.11, 0.3, 8), mHair, Math.sin(a) * r * 0.5, r * 0.92, Math.cos(a) * r * 0.5 - 0.08, hg); c.rotation.set(Math.cos(a) * 0.5 - 0.2, 0, -Math.sin(a) * 0.5); }
    if (hairKind === 'bun') mesh(new THREE.SphereGeometry(r * 0.36, 20, 14), mHair, 0, r * 1.12, -r * 0.3, hg);
    if (hairKind === 'pigtails') for (const sd of [-1, 1]) mesh(new THREE.SphereGeometry(r * 0.3, 20, 14), mHair, sd * r * 1.08, r * 0.1, -r * 0.15, hg).scale.set(0.85, 1.25, 0.85);
  }

  const earKind = ears ?? K.ears;
  for (const s of [-1, 1]) {
    const hx = K.headScale?.[0] ?? 1, er = K.headR ?? 0.5;
    if (earKind === 'bolts') mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 24), mAccent, s * (K.earX ?? 0.64), 0.5, 0, head).rotation.z = Math.PI / 2;
    if (earKind === 'horns') { const e = mesh(new THREE.ConeGeometry(0.09, 0.3, 12), mAccent, s * (K.head === 'box' ? (K.earX ?? 0.6) * 0.6 : er * 0.55 * hx), headTop + 0.08, -0.02, head); e.rotation.z = -s * 0.35; }
    if (earKind === 'round') mesh(new THREE.SphereGeometry(0.24, 20, 14), mHead, s * (K.head === 'box' ? (K.earX ?? 0.6) * 0.85 : er * 0.82 * hx), headTop + 0.02, -0.06, head).scale.set(1, 1, 0.35);
    if (earKind === 'floppy') { const e = mesh(new THREE.CapsuleGeometry(0.1, 0.34, 6, 14), mLimb, s * er * 1.0 * hx, 0.36, -0.02, head); e.rotation.z = s * 0.22; e.scale.set(1, 1, 0.6); }
    if (earKind === 'bunny') { const e = mesh(new THREE.CapsuleGeometry(0.1, 0.46, 6, 14), mHead, s * 0.26, headTop + 0.22, -0.05, head); e.rotation.z = -s * 0.16; e.userData.ear = s; }
    if (earKind === 'bear') mesh(new THREE.SphereGeometry(0.19, 20, 14), mHead, s * 0.44, headTop - 0.08, -0.04, head);
    if (earKind === 'human') mesh(new THREE.SphereGeometry(0.1, 16, 12), mHead, s * K.headR * 1.04, 0.42, 0, head).scale.set(0.55, 1, 0.8);
    if (earKind === 'cat') { const e = mesh(new THREE.SphereGeometry(0.2, 16, 12), mHead, s * 0.36, headTop - 0.02, -0.04, head); e.scale.set(0.75, 1.25, 0.5); e.rotation.z = -s * 0.35; }
  }
  const topper = new THREE.Group();
  topper.position.set(0, headTop, 0);
  head.add(topper);
  let bulbMat = null;
  // Şapka: her türe takılabilir; takılıysa türün kendi tepe süsü çizilmez.
  if (hat) {
    addHat(mesh, head, { hat, hatColor, accent, mWhite, w: K.head === 'box' ? 0.5 : K.headR * 0.86, y: headTop - (K.head === 'box' ? 0.03 : K.headR * 0.22) });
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

  const limb = (x, y, len, r, mat) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    rig.add(pivot);
    pivot.userData.limb = mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat, 0, -len / 2 - r * 0.4, 0, pivot);
    return pivot;
  };
  const armLen = K.armLen ?? 0.3, shoulderY = bodyY + K.bodyH / 2 + K.bodyR * 0.3;
  const mArm = K.sleeves || K.wings ? mBody : mLimb;
  const armL = limb(K.shoulder, shoulderY, armLen, 0.085, mArm), armR = limb(-K.shoulder, shoulderY, armLen, 0.085, mArm);
  if (K.wings) for (const a of [armL, armR]) a.userData.limb.scale.set(0.85, 1.35, 2.9); // kanat: yassı ve geniş
  else for (const a of [armL, armR]) mesh(new THREE.SphereGeometry(0.135, 20, 14), K.head === 'box' ? mWhite : mHead, 0, -armLen - 0.17, 0, a);
  const legL = limb(0.19, hip, legLen, 0.1, mLimb), legR = limb(-0.19, hip, legLen, 0.1, mLimb);
  for (const l of [legL, legR]) mesh(new RoundedBoxGeometry(0.27, 0.17, 0.4, 4, 0.08), mAccent, 0, -legLen - 0.235, 0.07, l);

  const bubble = emoteBubble(root);
  const height = K.headY + headTop + 0.1;

  outline(root, { aspect });
  const paint = K.face === 'screen' ? (c, e) => drawScreenFace(c, 512, 320, e, eye, faceStyle) : (c, e) => drawSkinFace(c, 512, 320, e, faceStyle);
  const draw = (e) => blendFace(g, 512, 320, e, paint);

  return {
    root, kind, height: height * scale,
    /**
     * { x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt, armL, armR, swingL, swingR,
     *   walk: { phase, amount }, topper, bulb, visible,
     *   face: { mood: 'normal'|'happy'|'sad'|'wow'|'angry', blink, lookX, lookY, mouth },
     *   emote: { char, k } }
     */
    apply(p) {
      root.visible = p.visible ?? true;
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0;
      root.position.set(p.x ?? 0, ((p.y ?? 0) + Math.abs(Math.sin(ph)) * 0.07 * w) * scale, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s);
      rig.scale.set(inv, s, inv);
      rig.rotation.set(p.lean ?? 0, 0, (p.tilt ?? 0) + Math.sin(ph) * 0.05 * w);
      head.rotation.set(p.headPitch ?? 0, p.headYaw ?? 0, p.headTilt ?? 0);
      // armLock: eşya tutan ya da kucakta taşıyan kollar yürüyüşle sallanmaz (ikisi birden); armLockL / armLockR: yalnız o kol (balon, şemsiye, tabela).
      const sw = 0.7 * w, swL = sw * (1 - Math.max(p.armLock ?? 0, p.armLockL ?? 0)), swR = sw * (1 - Math.max(p.armLock ?? 0, p.armLockR ?? 0));
      armL.rotation.set((p.swingL ?? 0) - Math.sin(ph) * swL, 0, p.armL ?? 0.12);
      armR.rotation.set((p.swingR ?? 0) + Math.sin(ph) * swR, 0, -(p.armR ?? 0.12));
      const sit = p.sit ?? 0; // otururken bacaklar öne uzanır
      legL.rotation.x = Math.sin(ph) * 0.75 * w - 1.45 * sit;
      legR.rotation.x = -Math.sin(ph) * 0.75 * w - 1.45 * sit;
      topper.rotation.z = p.topper ?? 0;
      if (bulbMat) bulbMat.emissiveIntensity = p.bulb ?? 1.2;
      draw(K.beak ? { ...p.face, beak: true } : p.face ?? {});
      if (beakLow) beakLow.rotation.x = (p.face?.mouth ?? 0) * 0.55;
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
  const torso = mesh(new THREE.CapsuleGeometry(R, Math.max(0.02, D - R * 0.5), 8, 24), mBody, 0, by, D / 2);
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

  // Bacaklar: kalça ekseninden aşağı sarkan tek parça ve pati. Arka bacakta but vardır.
  const leg = (x, z, hind) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0, z);
    bodyG.add(pivot);
    mesh(new THREE.CapsuleGeometry(lr, Math.max(0.02, H - lr * 2), 6, 14), mLeg, 0, -H / 2, 0, pivot);
    mesh(ball(lr * 1.45, 16, 12), mPaw, 0, -H + lr * 0.85, lr * 0.45, pivot).scale.set(1, 0.62, 1.25);
    if (hind && markings !== 'wool') mesh(ball(lr * 1.9, 16, 12), mBody, 0, lr * 0.3, 0, pivot).scale.set(0.8, 1.25, 1.2);
    return pivot;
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
  const sn = o.snout ?? 'none';
  if (sn !== 'none') {
    const [mr, sx, sy, sz, mz] = { short: [0.3, 1.25, 0.8, 0.72, 0.84], long: [0.3, 1.1, 0.8, 1.3, 0.96], wide: [0.33, 1.5, 0.85, 0.8, 0.82], pig: [0.26, 1.15, 0.9, 0.7, 0.9] }[sn].map((v, i) => (i === 0 || i === 4 ? v * hr : v));
    const my = cy - hr * 0.3, zf = mz + mr * sz;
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

  const bubble = emoteBubble(root);
  // Kadraj boyu: kameralar ve bakış başı boyun ~%74'ünde arar (iki ayaklılardaki oran). Dört ayaklıda baş gövdeye göre
  // alçakta durduğundan boy baş merkezinden türetilir; gerçek tepe (top) yalnız duygu balonu içindir.
  const top = H + neckY + headTop + 0.1, height = (H + neckY + cy) / 0.74;
  outline(root, { aspect });
  const hasJaw = !!jaw, dropMax = H - R * 0.32, paintFace = (c, e) => drawSkinFace(c, 512, 320, e, faceStyle);
  const liftOf = (arm, swing) => Math.max(1.9 * clamp(((arm ?? 0.12) - 0.12) / 2.4, 0, 1.25), clamp(-(swing ?? 0), 0, 2.4));
  const NO_REAR = { jump: 0, hop: 0, spin: 0, fall: 0, shiver: 0, give: 0, throw: 0, catch: 0, sleep: 0, eat: 0, surprise: 0.4, dance: 0.6 };
  // Ruh haline bağlı duruş: kulak dikliği, kuyruk [hız, genlik, sarkma], ağız açıklığı. Geçişte iki ruh halinin değerleri harmanlanır.
  const wg = o.wag ?? 0.6;
  const MOOD = { happy: [0.5, 17, 0.6, 0.15, o.wag >= 1 ? 0.45 : 0], sad: [-1, 2, 0.04, -1.6, 0], wow: [1, 0, 0, 0.3, 0.5], angry: [-0.6, 9, 0.14, -0.5, 0], normal: [0, 3.4, 0.14, 0, 0] };
  const moodPose = (m, tm) => { const [perk, spd, amp, drop, open] = MOOD[m] ?? MOOD.normal; return [perk, drop, Math.sin(tm * (wg < 1 ? 2.2 + spd * 0.2 : spd)) * amp * (wg < 1 ? 0.45 + wg : 1), open]; };

  return {
    root, kind, height: height * scale,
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
      const both = Math.min(aL, aR), rk = NO_REAR[act] ?? 1;
      if (rk === 0) { aL -= both; aR -= both; }
      const rear = clamp(both / 1.3) * rk, one = clamp(Math.max(aL, aR) / 1.5) * (1 - rear) * (1 - w);
      const leap = act === 'jump' || act === 'hop' || act === 'spin' ? clamp(both / 2) : 0;
      const lie = act === 'sleep' ? env : 0; // uyurken yere yatar
      const graze = p.graze ?? 0; // yerden yerken ön taraf alçalır, baş yere iner
      // Ruh hali: geçiş sırasında (p.face.from, p.face.k) önceki ve yeni duruş arasında harmanlanır; tek karelik sıçrama olmaz.
      let [perk, tDrop, tWag, mOpen] = moodPose(mood, tm);
      if (p.face?.from && p.face.from !== mood && (p.face.k ?? 1) < 1) { const f = moodPose(p.face.from, tm), mk = p.face.k; perk = f[0] + (perk - f[0]) * mk; tDrop = f[1] + (tDrop - f[1]) * mk; tWag = f[2] + (tWag - f[2]) * mk; mOpen = f[3] + (mOpen - f[3]) * mk; }
      // Devrilme: yana düşer; geriye düşerse sırtüstü yuvarlanır.
      const roll = (p.tilt ?? 0) + Math.sin(ph) * 0.03 * w + Math.max(0, -lean - 0.3) * 1.75, down = clamp(Math.abs(roll) / 1.4);
      // Kalçalar: oturma ve doğrulma arkayı, öne eğilme (selam, üzüntü) önü indirir.
      const bow = clamp(Math.max(0, lean - 0.08 * w) * 2) * (act === 'sad' ? 0.2 : 1) * (1 - rear);
      const dH = clamp(Math.max(sit, rear * 0.75, one * 0.55, lie)) * dropMax, dF = clamp(Math.max(bow * 0.8, lie, graze * 0.42)) * dropMax;
      let th = Math.asin(clamp((dF - dH) / D, -0.9, 0.9)) - rear * 0.75 - one * 0.1 + clamp(lean, -0.3, 0) * 0.8;
      if (run) th += 0.13 * Math.cos(ph) * w;
      const bob = run ? 0.14 * Math.max(0, Math.sin(ph)) * w : 0.035 * Math.abs(Math.sin(ph * 2 + 0.6)) * w;
      root.position.set(p.x ?? 0, ((p.y ?? 0) + bob) * scale, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      // Sahne kuralı: yüz kameraya dönükken gövde üç çeyrek durur, yoksa hayvan yalnız bir baş gibi görünür.
      const yw = Math.atan2(Math.sin(root.rotation.y), Math.cos(root.rotation.y));
      const cheat = 0.62 * Math.tanh((yw + 0.22) / 0.13) * (1 - smoothstep(0.4, 1.1, Math.abs(yw))) * (1 - w) * (1 - down);
      turn.rotation.y = cheat;
      const sq = p.squash ?? 1, inv = 1 / Math.sqrt(sq);
      rig.scale.set(inv, sq, inv);
      rig.rotation.set(0, 0, roll);
      rig.position.y = Math.abs(Math.sin(roll)) * R * 0.95;
      bodyG.position.y = H - dH;
      bodyG.rotation.x = th;

      // Bacaklar: dünya açısı hesaplanır, gövdenin eğimi geri alınır. Yürüyüşte çapraz çiftler, koşuda ön ve arka çiftler birlikte.
      const fold = (d) => -Math.acos(clamp((H - d) / H, 0.05, 1));
      const A = run ? 0.85 : 0.55;
      const set = (pivot, side, hind, lift) => {
        const diag = hind ? -side : side, phi = run ? ph + side * 0.22 + (hind ? Math.PI : 0) : ph + (diag > 0 ? 0 : Math.PI);
        let ang = hind ? fold(dH) : fold(dF) * (1 - clamp(lift)) - lift * 0.85;
        ang += -A * Math.sin(phi) * w + (hind ? 0.7 : -0.7) * leap + (hind ? 0.3 : -0.4) * down;
        pivot.rotation.set(clamp(ang, -2.7, 1.4) - th, 0, side * (hind ? 0.55 * lie + 0.12 * sit : 0.22 * clamp(lift) + (act === 'clap' ? -0.3 * env * (0.5 - 0.5 * Math.cos(u * Math.PI * 6)) : 0)));
        pivot.scale.y = 1 - 0.16 * w * Math.max(0, Math.cos(phi)); // öne savrulan ayak yerden kalkar
      };
      set(FL, 1, 0, aL); set(FR, -1, 0, aR); set(HL, 1, 1, 0); set(HR, -1, 1, 0);

      // Baş. Ağızda taşınan eşya için kol yerine baş çalışır.
      let toss = 0;
      if (act === 'throw') toss = 0.3 * Math.sin(Math.PI * clamp(u / 0.375) * 0.5) - 0.75 * Math.sin(Math.PI * clamp((u - 0.375) / 0.3));
      if (act === 'give') toss = 0.3 * Math.sin(Math.PI * clamp(u));
      if (act === 'catch') toss = -0.25 * Math.sin(Math.PI * clamp(u));
      neck.rotation.x = -th * 0.85;
      neck.position.y = neckY - lie * hr * 0.2;
      head.rotation.set((p.headPitch ?? 0) + toss + lie * 0.12 + graze * 0.5, (p.headYaw ?? 0) - cheat, p.headTilt ?? 0);
      const open = Math.max(p.face?.mouth ?? 0, mOpen);
      if (jaw) jaw.rotation.x = open * 0.62;
      blendFace(g, 512, 320, hasJaw ? { ...p.face, beak: true } : p.face ?? {}, paintFace);
      tex.needsUpdate = true;

      // Kulaklar: sevinçte ve şaşkınlıkta dikilir, üzüntüde düşer, öfkede arkaya yatar.
      const wob = (p.topper ?? 0) * 0.35;
      for (const [e, s] of ears) {
        const b = e.userData.base ?? 0;
        if (e.userData.hang) e.rotation.set(0, 0, b + s * (0.28 * Math.max(0, perk) - 0.14 * Math.max(0, -perk)) + wob * 0.8);
        else e.rotation.set(-0.28 * Math.max(0, -perk), 0, b - s * (0.55 * Math.max(0, -perk) - 0.14 * Math.max(0, perk)) + wob * 0.4);
      }
      // Kuyruk: mutluyken hızlı sallanır, üzgünken sarkar, şaşkınken dikilir. Zamandan kapalı biçimde.
      // Sarkan kuyruk yere doğru düz iner: uç kıvrımı yukarıdan (0,6) aşağıya (−0,3) döner; toplam sarkma sınırlıdır (bacaklara girmesin).
      const tHang = Math.max(tDrop + tailRest, -1.75) * tailGive; // ponpon ve kıvrık kuyruk gövdeye gömülmesin diye az oynar
      tailG.rotation.set(tHang - th * 0.8 - lie * 0.9, 0, tWag + Math.sin(ph) * 0.2 * w);
      if (tailTip) tailTip.rotation.x = 0.6 - 0.9 * smoothstep(-0.5, -1.6, tHang);
      bubble(p.emote, 0.5, top, zH);
    },
  };
}
