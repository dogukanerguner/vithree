// Gerçekçi iç mekân dünyası: "set": { "preset": "home", "room": "living" … }. Dünya sözleşmesi worlds.js'tedir. Oda tohumdan döşenir; orta alan
// oyunculara kalır. Eşyalar: interior-furniture.js · yapı takımı: interior-kit.js · ışık: interior-bake.js · malzeme: interior-mat.js.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { Kit, mat, clamp, lerp, ss } from './interior-kit.js';
import { bakeLight } from './interior-bake.js';
import { roomMaterial, paneMaterial, beamMaterial, beamDust, floorMirror } from './interior-mat.js';
import * as F from './interior-furniture.js';
import { outsideMesh, glassMaterial } from './interior-outside.js';
import { PALETTES2, ROOM_PALETTES, plan2, furnish2, livedIn } from './interior-rooms.js';
import { smoke, flames } from './street-life.js';

export const HOME_ROOMS = ['living', 'kitchen', 'bedroom', 'attic', 'classroom', 'cafe', 'office', 'bathroom', 'hallway', 'shop', 'library', 'workshop', 'hospital', 'restaurant'];
export const HOME_TIMES = ['morning', 'day', 'evening', 'night'];
const { tint, wood } = F, RAD = Math.PI / 180, plain = (c, o) => mat('plain', c, o);

// Saatler. sun: [yükseklik°, öne sapma°, renk, güç] ya da null · sky: pencereden giren ışık · lamps: lamba gücü (0: sönük) · key: ölçüm hedefi · face: yüzün parlaklığı ·
// soft: alçak güneşin oyuncudaki yumuşaklığı [beyaza yaklaşma, sert pay, sarma, diz] (bkz. worlds.js): akşam güneşi yüze sert kenarlı bir leke değil, geniş ve sıcak bir ışık olarak düşer.
// Lambaların oyuncudaki yumuşaklığı [sert pay, sarma, diz] (bkz. worlds.js → LAMP_ON_ACTOR): abajur geniş bir kaynaktır, başın dibindeki ampul yanık leke bırakmaz.
const LAMP_SOFT = [0.5, 0.6, 0.55];
// ratio: yönlü dolgunun aydınlık yan / gölge yan oranı (gündüz düz, akşam ve gece belirgin; ortam ışığı eklenince yüzde ölçülen oran bundan düşüktür).
const TIMES = {
  morning: { sun: [24, 16, '#ffd29a', 7.5], sky: [4.6, 5.0, 5.6], lamps: 0, key: 0.17, face: 0.60, fill: ['#fff0df', 0.4], ratio: 1.6, soft: [0.12, 0.6, 0.5, 1.1] },
  day: { sun: [40, 24, '#fff0d8', 8], sky: [6.6, 7.2, 7.9], lamps: 0, key: 0.19, face: 0.62, fill: ['#fff6ec', 0.4], ratio: 1.6, soft: [0.08, 0.7, 0.4, 1.2] },
  evening: { sun: [13, 12, '#ffb478', 5.2], sky: [2.5, 2.0, 1.95], lamps: 0.75, key: 0.135, face: 0.55, fill: ['#ffe6cf', 0.4], ratio: 3.7, soft: [0.18, 0.45, 0.7, 1.0] },
  night: { sun: null, sky: [0.42, 0.62, 1.15], lamps: 1, key: 0.10, face: 0.50, fill: ['#ffe4c8', 0.36], ratio: 4.5, soft: [0, 0.6, 0.5, 0.8] },
};

// Renk takımları: her oda birkaçından birini tohumla seçer. wall: [renk, desen], low: alt duvar (lambri) rengi ya da null, floor: [tür, renk, desen].
const P = {
  sage: { wall: ['#a9b698', 2], low: null, paint: '#efe8da', wood: '#a06c40', dark: '#5a3a26', fabric: '#c9704a', fabric2: '#e2cfa6', accent: '#d59a3a', curtain: '#efe3cc', metal: '#c2a05a', floor: ['planks', '#a8744a'], rug: ['#b5533c', 1], cabinet: '#7f9478', counter: '#ddd3c2' },
  terracotta: { wall: ['#d9b08c', 0], low: '#f0e6d6', paint: '#f2eadb', wood: '#8f5a36', dark: '#4a2e20', fabric: '#4f7672', fabric2: '#d9a05a', accent: '#b8503a', curtain: '#f3e6d0', metal: '#b89456', floor: ['planks', '#9a6640'], rug: ['#3f6a70', 1], cabinet: '#e9e0cc', counter: '#8a6244' },
  dusk: { wall: ['#7f97a3', 1], low: '#ece6da', paint: '#efe9de', wood: '#b07c4c', dark: '#523626', fabric: '#c39a4a', fabric2: '#a8503c', accent: '#d8743c', curtain: '#e6d6ba', metal: '#c8a860', floor: ['planks', '#b07a4c'], rug: ['#a84a3a', 2], cabinet: '#56707c', counter: '#e4dccd' },
  cream: { wall: ['#e6d6b6', 2], low: null, paint: '#f6efe2', wood: '#9c6236', dark: '#54331f', fabric: '#6f8a5c', fabric2: '#c9805a', accent: '#c44f3c', curtain: '#c9684a', metal: '#b48a48', floor: ['planks', '#8f5c38'], rug: ['#6f8a5c', 0], cabinet: '#f0e6d2', counter: '#9c6a42' },
  rose: { wall: ['#d8a79a', 3], low: '#f2e8dc', paint: '#f5ece0', wood: '#b98556', dark: '#6a4630', fabric: '#6d86a0', fabric2: '#ecd9b8', accent: '#d98a3e', curtain: '#f4e6d6', metal: '#c8a468', floor: ['planks', '#b98a5c'], rug: ['#5f7f9c', 0], cabinet: '#e6c8b4', counter: '#e8dfd0' },
  timber: { wall: ['#9a6e46', 4], low: null, paint: '#a87c52', wood: '#8a5c38', dark: '#4a3020', fabric: '#8a4a3a', fabric2: '#b59a66', accent: '#c8923e', curtain: '#d8c49a', metal: '#8a7048', floor: ['planks', '#8a6040'], rug: ['#8a4a3a', 0], cabinet: '#8a5c38', counter: '#6a4a30' },
  school: { wall: ['#e4d8b4', 0], low: '#8fae9a', paint: '#f2ecde', wood: '#b88650', dark: '#6b4a2e', fabric: '#4f7a94', fabric2: '#d8a03e', accent: '#d0563c', curtain: '#e9dcb8', metal: '#a8a49a', floor: ['planks', '#b98a58'], rug: ['#c8623e', 0], cabinet: '#c09058', counter: '#d8cdb8' },
  brick: { wall: ['#a9614a', 'brick'], low: null, paint: '#2f4a44', wood: '#94603a', dark: '#3a2a22', fabric: '#2f5a50', fabric2: '#c98a4a', accent: '#2f5f58', curtain: '#d8c8a8', metal: '#c89a4a', floor: ['tiles', '#4a4a46', 1], rug: ['#7a3a30', 1], cabinet: '#2f5048', counter: '#5a3a26' },
  ...PALETTES2,
  loft: { wall: ['#d9d4c8', 0], low: null, paint: '#eeeae0', wood: '#b48556', dark: '#33302e', fabric: '#51707a', fabric2: '#d08a4a', accent: '#d9763a', curtain: '#e8e2d4', metal: '#9a9a96', floor: ['planks', '#a98660'], rug: ['#5f7a82', 2], cabinet: '#c8b89a', counter: '#e8e4da' },
};
const PALETTES = { living: ['sage', 'terracotta', 'dusk', 'cream'], kitchen: ['cream', 'sage', 'terracotta', 'dusk'], bedroom: ['rose', 'dusk', 'cream', 'sage'], attic: ['timber'], classroom: ['school'], cafe: ['brick', 'terracotta'], office: ['loft', 'dusk'], ...ROOM_PALETTES };

// ───────── Resimler: bir tuvalde 4 × 4 göz; tablolar, saat, tahta, ekranlar ─────────
const CELL = 512;
export const cellUV = (i, w = 1, pad = 0.004) => { const x = (i % 4) / 4, y = 1 - (Math.floor(i / 4) + 1) / 4; return [x + pad, y + pad, x + w / 4 - pad, y + 1 / 4 - pad]; };
/** draw: [[göz, genişlik (göz), (g, w, h, R) → çiz], …] → doku. */
export function drawAtlas(draw, seed, size = 4) {
  const c = document.createElement('canvas'); c.width = CELL * 4; c.height = CELL * size; const g = c.getContext('2d'); g.fillStyle = '#d8cbb4'; g.fillRect(0, 0, c.width, c.height);
  draw.forEach(([i, w, f], k) => { const R = mulberry32((seed * 131 + k * 977 + 5) >>> 0); g.save(); g.translate((i % 4) * CELL, Math.floor(i / 4) * CELL); g.beginPath(); g.rect(0, 0, CELL * w, CELL); g.clip(); f(g, CELL * w, CELL, R); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
const stroke = (g, R, w, h, n, cs) => { for (let i = 0; i < n; i++) { g.globalAlpha = 0.05 + 0.10 * R(); g.fillStyle = cs[Math.floor(R() * cs.length)]; const x = R() * w, y = R() * h; g.beginPath(); g.ellipse(x, y, 18 + 46 * R(), 3 + 6 * R(), (R() - 0.5) * 0.7, 0, 7); g.fill(); } g.globalAlpha = 1; };
const landscapePic = (g, w, h, R) => { const S = [['#f2c98a', '#e08a5a', '#5a5f86', '#3a4a5a'], ['#bcd6dc', '#f0e2c0', '#7f9a7a', '#4a6a52'], ['#e9d9b8', '#d99a6a', '#a8604a', '#5a3a40'], ['#9ab8cc', '#e6e0d0', '#5f86a0', '#2f4f6a']][Math.floor(R() * 4)], a = g.createLinearGradient(0, 0, 0, h * 0.6); a.addColorStop(0, S[0]); a.addColorStop(1, S[1]); g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = '#fbeecb'; g.beginPath(); g.arc(w * (0.25 + 0.5 * R()), h * 0.28, 36, 0, 7); g.fill();
  for (let k = 0; k < 4; k++) { const y0 = h * (0.45 + k * 0.13), p = R() * 9; g.fillStyle = F.tint(k < 2 ? S[2] : S[3], 1.35 - k * 0.15); g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin(x * 0.012 * (1 + k * 0.4) + p) * 34 + Math.sin(x * 0.04 + p * 2) * 9); g.lineTo(w, h); g.fill(); } stroke(g, R, w, h, 420, [...S, '#fff4dc']); };
const botanical = (g, w, h, R) => { g.fillStyle = '#f0e8d6'; g.fillRect(0, 0, w, h); const c = ['#5a7a4a', '#7a8a4a', '#3f6a5a', '#a8623e'][Math.floor(R() * 4)]; g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 7; g.beginPath(); g.moveTo(w / 2, h * 0.92); g.quadraticCurveTo(w * 0.46, h * 0.5, w * 0.54, h * 0.1); g.stroke(); for (let i = 0; i < 13; i++) { const t = i / 13, y = h * (0.82 - t * 0.68), s = i % 2 ? 1 : -1, L = 150 * (1 - t * 0.6); g.save(); g.translate(w / 2 + s * 4, y); g.rotate(s * (0.95 - t * 0.3) - (s < 0 ? Math.PI : 0) * 0); g.globalAlpha = 0.86; g.beginPath(); g.ellipse(s * 0, -L * 0.52, L * 0.17, L * 0.5, 0, 0, 7); g.fill(); g.restore(); } g.globalAlpha = 1; };
const abstractPic = (g, w, h, R) => { const S = [['#efe4d0', '#c9603e', '#2f5560', '#e0a848'], ['#e9e2d2', '#7a8f6a', '#d98a5a', '#3a3f4a'], ['#f2e6d6', '#4f6f94', '#e2b04a', '#b84a3a']][Math.floor(R() * 3)]; g.fillStyle = S[0]; g.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { g.fillStyle = S[1 + (i % 3)]; g.globalAlpha = 0.9; g.beginPath(); const x = w * (0.2 + 0.6 * R()), y = h * (0.2 + 0.6 * R()), r = 50 + 110 * R(); if (i % 2) g.arc(x, y, r, R() * 6, R() * 6 + 3.14); else g.ellipse(x, y, r, r * (0.4 + 0.5 * R()), R() * 3, 0, 7); g.fill(); } stroke(g, R, w, h, 160, S); g.globalAlpha = 1; };
const boatPic = (g, w, h, R) => { landscapePic(g, w, h * 0.8, R); g.fillStyle = '#5f8a9c'; g.fillRect(0, h * 0.58, w, h); stroke(g, R, w, h, 60, ['#cfe0e0', '#3f6a80']); g.fillStyle = '#5a3a2a'; g.beginPath(); g.moveTo(w * 0.34, h * 0.70); g.lineTo(w * 0.68, h * 0.70); g.lineTo(w * 0.61, h * 0.78); g.lineTo(w * 0.40, h * 0.78); g.fill(); g.fillStyle = '#f4ead6'; g.beginPath(); g.moveTo(w * 0.51, h * 0.24); g.lineTo(w * 0.51, h * 0.67); g.lineTo(w * 0.70, h * 0.67); g.fill(); g.fillStyle = '#d8743c'; g.beginPath(); g.moveTo(w * 0.49, h * 0.30); g.lineTo(w * 0.49, h * 0.67); g.lineTo(w * 0.36, h * 0.67); g.fill(); };
const kidPic = (g, w, h, R) => { g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, w, h); g.lineCap = 'round'; g.lineWidth = 12; const c = ['#e0483a', '#3f86c8', '#4fa04a', '#f0b03a', '#8a5ac0']; g.strokeStyle = '#4fa04a'; for (let x = 10; x < w; x += 22) { g.beginPath(); g.moveTo(x, h - 20); g.lineTo(x + 8 * (R() - 0.5), h - 70 - 20 * R()); g.stroke(); } g.strokeStyle = c[0]; g.strokeRect(w * 0.18, h * 0.48, w * 0.32, h * 0.32); g.beginPath(); g.moveTo(w * 0.14, h * 0.48); g.lineTo(w * 0.34, h * 0.28); g.lineTo(w * 0.54, h * 0.48); g.stroke(); g.strokeStyle = c[3]; g.beginPath(); g.arc(w * 0.80, h * 0.2, 44, 0, 7); g.stroke(); for (let i = 0; i < 8; i++) { const a = i * 0.785; g.beginPath(); g.moveTo(w * 0.8 + Math.cos(a) * 58, h * 0.2 + Math.sin(a) * 58); g.lineTo(w * 0.8 + Math.cos(a) * 84, h * 0.2 + Math.sin(a) * 84); g.stroke(); } g.strokeStyle = c[1]; g.beginPath(); g.arc(w * 0.72, h * 0.55, 26, 0, 7); g.moveTo(w * 0.72, h * 0.6); g.lineTo(w * 0.72, h * 0.75); g.lineTo(w * 0.67, h * 0.85); g.moveTo(w * 0.72, h * 0.75); g.lineTo(w * 0.78, h * 0.85); g.moveTo(w * 0.63, h * 0.62); g.lineTo(w * 0.81, h * 0.66); g.stroke(); };
const clockPic = (g, w, h, R) => { g.clearRect(0, 0, w, h); g.fillStyle = '#f4ecdc'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.49, 0, 7); g.fill(); g.strokeStyle = '#2a221c'; g.lineCap = 'round'; for (let i = 0; i < 60; i++) { const a = (i * Math.PI) / 30, L = i % 5 ? 0.455 : 0.42; g.lineWidth = i % 5 ? 3 : 9; g.beginPath(); g.moveTo(w / 2 + Math.sin(a) * w * 0.47, h / 2 + Math.cos(a) * w * 0.47); g.lineTo(w / 2 + Math.sin(a) * w * L, h / 2 + Math.cos(a) * w * L); g.stroke(); } g.fillStyle = '#2a221c'; g.font = '600 50px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i <= 12; i++) { const a = (i * Math.PI) / 6; g.fillText(String(i), w / 2 + Math.sin(a) * w * 0.355, h / 2 - Math.cos(a) * w * 0.355); } const H = clockPic.hour ?? 10; for (const [a, L, t] of [[((H + 0.17) / 12) * 6.283, 0.22, 13], [(10 / 60) * 6.283, 0.33, 8]]) { g.lineWidth = t; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.sin(a) * w * L, h / 2 - Math.cos(a) * w * L); g.stroke(); } g.beginPath(); g.arc(w / 2, h / 2, 13, 0, 7); g.fill(); void R; };
const boardPic = (g, w, h, R) => { g.fillStyle = '#2f4a40'; g.fillRect(0, 0, w, h); for (let i = 0; i < 120; i++) { g.globalAlpha = 0.03; g.strokeStyle = '#e8efe6'; g.lineWidth = 10 + 30 * R(); g.beginPath(); const x = R() * w, y = R() * h; g.moveTo(x, y); g.quadraticCurveTo(x + 90, y + 30 * (R() - 0.5), x + 190 * R(), y + 60 * (R() - 0.5)); g.stroke(); } g.globalAlpha = 0.86; g.strokeStyle = g.fillStyle = '#f0efe4'; g.lineWidth = 5; g.lineCap = 'round'; g.font = '700 78px "Comic Sans MS", "Chalkboard", cursive'; g.fillText('3 + 4 = 7', w * 0.06, h * 0.24); g.fillText('9 − 5 = 4', w * 0.06, h * 0.46); g.beginPath(); g.arc(w * 0.62, h * 0.52, 66, 0, 7); g.stroke(); g.fillStyle = '#f0c65a'; g.beginPath(); g.arc(w * 0.62, h * 0.52, 58, 0, 7); g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 0.86; for (const [r, s, c] of [[120, 13, '#e08a6a'], [178, 20, '#8ac0d8'], [240, 17, '#a8d08a']]) { g.strokeStyle = 'rgba(240,239,228,0.6)'; g.beginPath(); g.ellipse(w * 0.62, h * 0.52, r, r * 0.8, 0, 0, 7); g.stroke(); g.fillStyle = c; const a = R() * 6; g.beginPath(); g.arc(w * 0.62 + Math.cos(a) * r, h * 0.52 + Math.sin(a) * r * 0.8, s, 0, 7); g.fill(); } g.globalAlpha = 1; };
const menuPic = (g, w, h, R) => { g.fillStyle = '#24282a'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2ead8'; g.textAlign = 'center'; g.font = '700 92px Georgia, serif'; g.fillText('Café', w * 0.25, 116); g.fillText('Bakery', w * 0.75, 116); g.font = '500 44px Georgia, serif'; [['Espresso', 'Cappuccino', 'Flat white', 'Hot cocoa', 'Mint tea'], ['Croissant', 'Apple pie', 'Carrot cake', 'Cinnamon roll', 'Cookies']].forEach((L, k) => L.forEach((t, i) => { g.textAlign = 'left'; g.fillText(t, w * (0.06 + k * 0.5), 200 + i * 62); g.textAlign = 'right'; g.fillText((2 + Math.floor(R() * 5) * 0.5).toFixed(2), w * (0.44 + k * 0.5), 200 + i * 62); })); g.strokeStyle = '#d9a850'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, 50); g.lineTo(w / 2, h - 40); g.stroke(); };
const screenPic = (g, w, h, R) => { g.fillStyle = '#20303c'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f4656'; g.fillRect(0, 0, w * 0.2, h); for (let i = 0; i < 9; i++) { g.fillStyle = i === 2 ? '#f0a85a' : '#54707f'; g.fillRect(18, 40 + i * 42, w * 0.12, 13); } g.fillStyle = '#f0ede4'; g.fillRect(w * 0.24, 40, w * 0.4, 24); for (let i = 0; i < 8; i++) { const v = 60 + 190 * R(); g.fillStyle = i % 3 ? '#5fb0b8' : '#f0a85a'; g.fillRect(w * 0.25 + i * 44, h * 0.72 - v, 28, v); } g.strokeStyle = '#8fd0a0'; g.lineWidth = 6; g.beginPath(); for (let i = 0; i < 20; i++) g.lineTo(w * 0.25 + i * 18, h * 0.93 - 40 * Math.abs(Math.sin(i * 0.7 + R()))); g.stroke(); };
const mapPic = (g, w, h, R) => { g.fillStyle = '#b8d4d8'; g.fillRect(0, 0, w, h); for (const [x, y, s, c] of [[0.24, 0.32, 1.1, '#d9b06a'], [0.32, 0.70, 0.8, '#8fae6a'], [0.54, 0.34, 0.7, '#c88a6a'], [0.57, 0.62, 0.95, '#e0c070'], [0.76, 0.34, 1.35, '#a8b878'], [0.85, 0.74, 0.55, '#c8925a']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 26; i++) { const a = (i / 26) * 6.283, r = 62 * s * (0.75 + 0.5 * Math.sin(a * 3 + x * 20) * 0.5 + 0.25 * R()); g.lineTo(w * x + Math.cos(a) * r * 1.2, h * y + Math.sin(a) * r); } g.fill(); } g.strokeStyle = 'rgba(60,80,90,.35)'; g.lineWidth = 2; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo((w * i) / 8, 0); g.lineTo((w * i) / 8, h); g.moveTo(0, (h * i) / 8); g.lineTo(w, (h * i) / 8); g.stroke(); } };
const ROOM_ATLAS = [[0, 1, landscapePic], [1, 1, botanical], [2, 1, abstractPic], [3, 1, boatPic], [4, 1, kidPic], [5, 1, botanical], [6, 1, abstractPic], [7, 1, landscapePic], [8, 2, boardPic], [10, 1, clockPic], [11, 1, mapPic], [12, 2, menuPic], [14, 1, screenPic], [15, 1, screenPic]];

// ───────── Kabuk: duvarlar, tavan, zemin, pencereler ─────────
/** Duvarın yerel çerçevesi: x duvar boyunca, y yukarı, z odanın içine. */
export const wallAt = (K, S, side, u, fn) => { const { hx, zb, zf } = S, [p, ry] = side === 'back' ? [[u, 0, zb], 0] : side === 'front' ? [[u, 0, zf], Math.PI] : side === 'left' ? [[-hx, 0, u], Math.PI / 2] : [[hx, 0, u], -Math.PI / 2]; K.group(side, () => K.at(p, ry, fn)); };
/** Pencere: çerçeve, kayıtlar, denizlik ve cam. frame: { hole: [w, h], yerel tabanı y }. K o an duvarın yerel çerçevesindedir (deliğin alt ortası x = 0). */
export function windowUnit(K, C, { y, w, h, cols = 2, rows = 2, depth = 0.16, sill = true, trim = 0.09, color = C.paint, snow = false }) {
  const m = wood(color, { rough: 0.42 }), t = 0.055, z = -depth + 0.03;
  K.loose(() => {
    for (const s of [-1, 1]) { K.box([s * (w / 2 - 0.004 + t / 2 - 0.03), y, -depth / 2], [0.03 + 0.0, h, depth], m, { r: 0.003 }); K.box([s * (w / 2 + trim / 2 - 0.01), y - 0.02, 0.016], [trim, h + trim + 0.02, 0.036], m, { r: 0.009, seg: 2, skip: 'z-' }); K.box([s * (w / 2 - t / 2), y, z], [t, h, 0.05], m, { r: 0.008 }); }
    K.box([0, y + h - 0.012, -depth / 2], [w, 0.03, depth], m, { r: 0.003 }); K.box([0, y + h - 0.01, 0.018], [w + trim * 2 + 0.04, trim, 0.042], m, { r: 0.010, seg: 2, skip: 'z-' }); K.box([0, y + h - t, z], [w, t, 0.05], m, { r: 0.008 }); K.box([0, y, z], [w, t, 0.05], m, { r: 0.008 });
    for (let i = 1; i < cols; i++) K.box([-w / 2 + (w * i) / cols, y, z], [i * 2 === cols ? 0.062 : 0.032, h, 0.042], m, { r: 0.007 }); for (let i = 1; i < rows; i++) K.box([0, y + (h * i) / rows - 0.016, z], [w, 0.032, 0.036], m, { r: 0.007 });
    if (sill) K.box([0, y - 0.045, 0.02], [w + trim * 2 + 0.12, 0.05, depth * 2 + 0.06], m, { r: 0.012, seg: 2 }); if (snow) K.aside(() => K.box([0, y + 0.0, -depth - 0.02], [w, 0.07, 0.10], plain('#eef3fa', { rough: 0.9 }), { r: 0.03, seg: 2, puff: 0.012 }));
  });
  if (sill) K.surface([0, y + 0.005, 0.03], [w, 0.24], 'the window sill');
  // Güneş gölgesi için kayıtlar (öbek gizlense de kalır)
  const bar = (x, yy, bw, bh) => { const q = [[x - bw / 2, yy], [x + bw / 2, yy], [x + bw / 2, yy + bh], [x - bw / 2, yy + bh]].flatMap(([a, b]) => K.world(a, b, z)); (K.casters ??= []).push([q, [0, 1, 2, 0, 2, 3]]); };
  for (let i = 1; i < cols; i++) bar(-w / 2 + (w * i) / cols, y, i * 2 === cols ? 0.062 : 0.034, h); for (let i = 1; i < rows; i++) bar(0, y + (h * i) / rows - 0.016, w, 0.034);
  const o = K.world(-w / 2, y, z - 0.012), U = K.world(w / 2, y, z - 0.012).map((v, i) => (v - o[i]) / w), V = K.world(-w / 2, y + h, z - 0.012).map((v, i) => (v - o[i]) / h), n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
  K.panes.push({ p: o, U, V, n, w, h, group: K.name });
}
export function paneMesh(list, material) {
  const P = [], N = [], U = [], Q = [], I = [];
  for (const { p, U: u, V: v, n, w, h } of list) { const b = P.length / 3; for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(...p.map((x, i) => x + u[i] * w * a + v[i] * h * c)); N.push(...n); U.push(...u); Q.push(a, c); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I); return new THREE.Mesh(g, material);
}

/** Odanın kabuğu. S: { hx, zb, zf, H, windows: [{ side, u, y, w, h, cols, rows }], door?, gable? }. */
function shell(K, C, S) {
  const { hx, zb, zf, H } = S, [wc, wp] = C.wall, W = wp === 'brick' ? mat('brick', wc) : mat('wall', wc, { p: wp }), ceil = S.gable ? mat('wall', C.wall[0], { p: 4 }) : mat('wall', '#efe9dc', {}), D = zf - zb, holes = (side) => S.windows.filter((w) => w.side === side).map((w) => { const u = side === 'back' ? w.u + hx : side === 'front' ? hx - w.u : side === 'left' ? zf - w.u : w.u - zb; return { u: u - w.w / 2, v: w.y, w: w.w, h: w.h }; });
  const wallH = S.gable ? S.gable.side : H, top = S.gable ? S.gable.ridge : H;
  // Açılan kapı (S.live): duvar yalnız çizimde delinir; ışık pişirme ve güneş gölgesi kapıyı kapalı görür (kanat ayrı ağdır, bkz. liveDoors).
  const cut = (side) => (S.live ? doorPlaces(S).filter((d) => d.side === side).map((d) => ({ u: (side === 'back' ? d.x + hx : side === 'front' ? hx - d.x : side === 'left' ? zf - d.z : d.z - zb) - d.w / 2, v: 0, w: d.w, h: d.h })) : []);
  K.group('back', () => K.panel({ o: [-hx, 0, zb], U: [1, 0, 0], V: [0, 1, 0], w: hx * 2, h: top, holes: holes('back'), cut: cut('back'), m: W }));
  K.group('front', () => K.panel({ o: [hx, 0, zf], U: [-1, 0, 0], V: [0, 1, 0], w: hx * 2, h: top, holes: holes('front'), cut: cut('front'), m: W, step: 0.34 }));
  K.group('left', () => K.panel({ o: [-hx, 0, zf], U: [0, 0, -1], V: [0, 1, 0], w: D, h: wallH, holes: holes('left'), cut: cut('left'), m: W }));
  K.group('right', () => K.panel({ o: [hx, 0, zb], U: [0, 0, 1], V: [0, 1, 0], w: D, h: wallH, holes: holes('right'), cut: cut('right'), m: W }));
  if (S.gable) { // çatı: iki eğik düzlem, mertekler ve sırt kirişi
    const dy = S.gable.ridge - wallH, L = Math.hypot(hx, dy), c = hx / L, s = dy / L, B = wood(C.dark), sky = S.skylight;
    K.group('ceil', () => {
      K.panel({ o: [-hx, wallH, zb], U: [c, s, 0], V: [0, 0, 1], w: L, h: D, m: ceil, holes: sky?.s < 0 ? [{ u: sky.u, v: sky.z - zb, w: sky.w, h: sky.d }] : [] });
      K.panel({ o: [hx, wallH, zf], U: [-c, s, 0], V: [0, 0, -1], w: L, h: D, m: ceil, holes: sky?.s > 0 ? [{ u: sky.u, v: zf - sky.z - sky.d, w: sky.w, h: sky.d }] : [] });
      K.loose(() => { for (let z = zb + 0.12; z < zf; z += 1.32) { if (sky && z > sky.z - 0.08 && z < sky.z + sky.d + 0.08) continue; for (const q of [-1, 1]) K.at([q * hx / 2, wallH + dy / 2, z], 0, () => K.box([0, -0.12, 0], [L, 0.14, 0.12], B, { r: 0.014 }), 1, 0, -q * Math.atan2(dy, hx)); K.box([0, S.gable.ridge - 1.02, z], [hx * 0.72, 0.13, 0.10], B, { r: 0.014 }); } });
      K.box([0, S.gable.ridge - 0.24, (zb + zf) / 2], [0.16, 0.20, D], B, { r: 0.016 });
      for (const q of [-1, 1]) K.box([q * (hx - 0.05), wallH - 0.10, (zb + zf) / 2], [0.12, 0.14, D], B, { r: 0.014 });
    });
    if (sky) { const q = sky.s, rot = q < 0 ? Math.atan2(dy, hx) : -Math.atan2(dy, hx); K.group('ceil', () => K.at([q * (hx - (sky.u + sky.w / 2) * c), wallH + (sky.u + sky.w / 2) * s, sky.z + sky.d / 2], 0, () => K.at([0, 0, 0], 0, () => windowUnit(K, C, { y: -sky.d / 2, w: sky.w, h: sky.d, cols: 2, rows: 1, sill: false, snow: false }), 1, Math.PI / 2), 1, 0, rot)); }
  } else {
    K.group('ceil', () => K.panel({ o: [-hx, H, zb], U: [1, 0, 0], V: [0, 0, 1], w: hx * 2, h: D, m: ceil, step: 0.3 }));
    const cm = wood(C.paint, { rough: 0.5 }), cr = (side, len, u) => wallAt(K, S, side, u, () => K.loose(() => { K.box([0, H - 0.10, 0.045], [len, 0.10, 0.09], cm, { r: 0.03, seg: 2, sub: 0.4, skip: 'z-y+' }); K.box([0, H - 0.14, 0.02], [len, 0.045, 0.04], cm, { r: 0.014, sub: 0.4, skip: 'z-' }); }));
    cr('back', hx * 2, 0); cr('front', hx * 2, 0); cr('left', D, (zb + zf) / 2); cr('right', D, (zb + zf) / 2);
  }
  { // Güneş sızmasın: duvarla tavanın ve iki duvarın birleştiği çizginin dışına, yalnız gölge atan şeritler (gölge payı yüzeyi levhanın öte yanına taşır)
    const q = (...p) => (K.casters ??= []).push([p.flat(), [0, 1, 2, 0, 2, 3]]), e = 0.14, w = 0.30, X = hx + e, a = zb - e, b = zf + e, y0 = wallH - 0.20, y1 = wallH + e;
    for (const s of [-1, 1]) { q([s * X, y0, a], [s * X, y0, b], [s * X, y1, b], [s * X, y1, a]); for (const z of [a, b]) { const n = z === a ? 1 : -1; q([s * X, 0, z], [s * X, 0, z + n * w], [s * X, y1, z + n * w], [s * X, y1, z]); q([s * X, 0, z], [s * (X - w), 0, z], [s * (X - w), y1, z], [s * X, y1, z]); } }
    if (!S.gable) { for (const z of [a, b]) q([-X, y0, z], [X, y0, z], [X, y1, z], [-X, y1, z]); q([-X, y1, a], [X, y1, a], [X, y1, b], [-X, y1, b]); }
  }
  const fl = mat(C.floor[0], C.floor[1], { p: C.floor[2] ?? 0, seed: 7 }); K.group('floor', () => K.panel({ o: [-hx - 4, 0, zf + 9], U: [1, 0, 0], V: [0, 0, -1], w: hx * 2 + 8, h: D + 9, m: fl, step: S.fine ?? 0.11, caster: false }));
  const sk = wood(C.paint, { rough: 0.45 }), run = (side, a, b) => { const doors = (S.doors ?? []).filter((d) => d.side === side).map((d) => [d.u - 0.67, d.u + 0.67]); let segs = [[a, b]]; for (const [p, q] of doors) segs = segs.flatMap(([s, e]) => (q <= s || p >= e ? [[s, e]] : [[s, p], [q, e]].filter(([x, y]) => y - x > 0.05)));
    for (const [s, e] of segs) wallAt(K, S, side, (s + e) / 2, () => K.loose(() => { K.box([0, 0, 0.018], [e - s, 0.17, 0.036], sk, { r: 0.012, seg: 2, sub: 0.3, skip: 'z-y-' });
      if (C.low && !S.noLow) { const h = 1.12, n = Math.max(1, Math.round((e - s) / 0.62)), cut = S.windows.filter((w) => w.side === side && w.y < h); if (cut.length) return; const lw = wood(C.low, { rough: 0.5 }), l2 = wood(tint(C.low, 0.96), { rough: 0.5 }); K.box([0, 0.17, 0.006], [e - s, h - 0.17, 0.016], lw, { r: 0.002, sub: 0.25, skip: 'z-' }); K.box([0, h, 0.022], [e - s, 0.055, 0.05], lw, { r: 0.016, seg: 2, sub: 0.3, skip: 'z-' }); for (let i = 0; i < n; i++) { const w = (e - s) / n, x = s - (s + e) / 2 + w * (i + 0.5); K.box([x, 0.28, 0.016], [w - 0.12, h - 0.40, 0.014], l2, { r: 0.012, seg: 2, skip: 'z-', sub: 0.25 }); K.box([x, 0.335, 0.020], [w - 0.23, h - 0.51, 0.014], lw, { r: 0.010, seg: 2, skip: 'z-', sub: 0.25 }); } } })); };
  run('back', -hx, hx); run('front', -hx, hx); run('left', zb, zf); run('right', zb, zf);
  for (const w of S.windows) wallAt(K, S, w.side, w.u, () => windowUnit(K, C, { ...w, snow: S.snow }));
  for (const d of S.doors ?? []) wallAt(K, S, d.side, d.u, () => (d.front ? F.door(K, C, 0, { w: 1.28, h: 2.7, color: C.accent, leaf: !S.live }) : F.door(K, C, 0, { leaf: !S.live })));
}
// ───────── Açılan kapılar ─────────
export const DOOR_OPEN = 1.35; // tam açık kanadın açısı (radyan); kanat odanın dışına, koridora doğru döner. Dik açıdan az: topuz eşikten uzanan elin erimindedir (film.js → doorHand), kanat da boşluktan bakana yan görünür
/**
 * Kapıların dünyadaki yeri. S: odanın ölçüleri ve S.doors (plan). Döner: [{ name: 'front' | 'side', side, x, z (duvardaki ortası), ry, t: [x, z] duvar boyunca
 * (yerel +x), n: [x, z] odanın içine, w, h, s: menteşenin yanı (yerel x işareti; yan duvarda kameraya yakın uç: açık kanat duvarın ardında kalır, boşluktan koridor görünür) }]. Saf.
 */
export function doorPlaces(S) {
  return (S.doors ?? []).map((d) => { const [x, z, ry] = d.side === 'back' ? [d.u, S.zb, 0] : d.side === 'front' ? [d.u, S.zf, Math.PI] : d.side === 'left' ? [-S.hx, d.u, Math.PI / 2] : [S.hx, d.u, -Math.PI / 2], t = [Math.round(Math.cos(ry)), Math.round(-Math.sin(ry))], n = [Math.round(Math.sin(ry)), Math.round(Math.cos(ry))];
    return { name: d.front ? 'front' : 'side', side: d.side, x, z, ry, t, n, w: d.front ? 1.28 : 1.12, h: d.front ? 2.7 : 2.62, s: t[1] > 0 ? 1 : -1, front: !!d.front }; });
}
/** Oda kurulmadan önce kapıların yaklaşık yeri (en küçük oda): senaryo derlenirken yürüyüşlerin süresi buradan çıkar; kesin yer kurulumda gelir (world.doors). Saf. */
export function homeDoors(room = 'living', seed = 1) {
  if (!HOME_ROOMS.includes(room)) return [];
  const K = new Kit(seed); K.pick(PALETTES[room]); const S = { k: K.chance(0.72) ? -1 : 1, hx: 4.6, zb: -3.45, zf: 4.3, H: 3.5, view: 'garden' }; (plan[room] ?? plan2[room])(S); return doorPlaces(S);
}
/** Açılan buzdolabının yeri: kapılarla aynı biçimde (bkz. doorPlaces), kind: 'fridge'. x, z: alt kapağın ön yüzünün ortası; s: menteşenin yanı (yan duvara bakar, kapak odanın içini kapatmaz). Yalnız mutfakta. Saf. */
export const fridgePlaces = (room, S) => (room === 'kitchen' ? [{ kind: 'fridge', name: 'fridge', side: 'back', x: -S.k * (S.hx - 0.5), z: S.zb + 0.42 + F.FRIDGE.front, ry: 0, t: [1, 0], n: [0, 1], w: 0.9, h: 1.35, s: -S.k, front: false }] : []);
/** Odanın en küçük hâlinde buzdolabı (bkz. homeDoors). Saf. */
export function homeFridges(room = 'living', seed = 1) { const K = new Kit(seed); K.pick(PALETTES[room] ?? ['']); return fridgePlaces(room, { k: K.chance(0.72) ? -1 : 1, hx: 4.6, zb: -3.45 }); }
/**
 * Açılan buzdolabı: içi (kendi lambasıyla aydınlık), menteşesinde dönen kapak ve öndekilere düşen ışık. glow: oda pozlamasında beyaz görünen aydınlık.
 * Kapağın dış yüzü iki uçta (kapalı, açık) odanın pişmiş ışığını alır; iç yüzünü dolabın lambası aydınlatır. Döner: { …yer, set(k), show(açık mı) }.
 */
function liveFridge({ d, C, seed, bake, material, scene, glow }) {
  const Q = new Kit(seed + 83), B = new Kit(seed + 89), k0 = -d.s, [hu, hv] = F.FRIDGE.hinge, hp = [d.x + k0 * hu, d.z + hv], th1 = d.s * DOOR_OPEN, cool = [0.94, 1.0, 1.05];
  Q.at([hp[0], 0, hp[1]], 0, () => F.fridgeLeaf(Q, C, k0)); B.at([d.x, 0, d.z - F.FRIDGE.front], 0, () => F.fridgeInside(B, C, k0));
  const meshOf = (K, name) => { const m = new THREE.Mesh(Object.values(K.geometries())[0], material); m.name = name; m.receiveShadow = true; m.frustumCulled = false; m.userData.noOutline = true; scene.add(m); return m; }, leaf = meshOf(Q, 'the fridge door'), inside = meshOf(B, 'the fridge inside');
  const lampAt = (x, y, z, nx, ny, nz) => { const lx = d.x - x, ly = 1.40 - y, lz = d.z - F.FRIDGE.front + 0.06 - z, l = Math.hypot(lx, ly, lz) || 1, c = Math.max(0, (lx * nx + ly * ny + lz * nz) / l); return glow * (0.50 + 0.42 * c / (0.55 + l)) * lerp(1, 0.72, clamp((1.3 - y) / 1.2)); }; // yakın lamba + beyaz astardan seken ışık
  { const g = inside.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, E = g.attributes.aIrr.array; for (let v = 0; v < P.length; v += 3) { const e = lampAt(P[v], P[v + 1], P[v + 2], N[v], N[v + 1], N[v + 2]); for (let q = 0; q < 3; q++) E[v + q] = e * cool[q]; } }
  const g = leaf.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.aIrr, E = A.array; bake.paint(g); const E0 = Float32Array.from(E), E1 = new Float32Array(E.length), c = Math.cos(th1), s = Math.sin(th1);
  for (let v = 0; v < P.length; v += 3) { const x = P[v] - hp[0], z = P[v + 2] - hp[1], X = hp[0] + x * c + z * s, Z = hp[1] - x * s + z * c, nx = N[v] * c + N[v + 2] * s, nz = -N[v] * s + N[v + 2] * c, inner = z < -0.034, e = bake.at(X, P[v + 1], Z, nx, N[v + 1], nz), l = inner ? 0.62 * lampAt(X, P[v + 1], Z, nx, N[v + 1], nz) : 0; for (let q = 0; q < 3; q++) E1[v + q] = e[q] + l * cool[q]; }
  const I = inside.geometry.attributes.aIrr, I1 = Float32Array.from(I.array), dark = (k) => { const q = lerp(0.03, 1, ss(0, 0.12, k)); for (let i = 0; i < I1.length; i++) I.array[i] = I1[i] * q; I.needsUpdate = true; }; dark(0); // lamba kapak aralanınca yanar
  const lamp = new THREE.PointLight(new THREE.Color(...cool), 0, 0, 2); lamp.position.set(d.x, 1.25, d.z + 0.05); scene.add(lamp);
  leaf.matrixAutoUpdate = false; const T0 = new THREE.Matrix4().makeTranslation(hp[0], 0, hp[1]), T1 = new THREE.Matrix4().makeTranslation(-hp[0], 0, -hp[1]), R = new THREE.Matrix4(); let last = 0;
  return { ...d, show(v) { leaf.visible = inside.visible = v; }, set(k) { k = clamp(k); leaf.matrix.copy(T0).multiply(R.makeRotationY(th1 * k)).multiply(T1); leaf.matrixWorldNeedsUpdate = true; lamp.intensity = glow * 0.6 * ss(0, 0.35, k); if (k === last) return; last = k; for (let i = 0; i < E.length; i++) E[i] = lerp(E0[i], E1[i], k); A.needsUpdate = true; dark(k); } };
}
/**
 * Açılan kapıların ağları: menteşesinde dönen kanat ve ardındaki loş koridor (kapı boşluğundan boşluk değil bir yer görünür). Işıkları odadan kapıya
 * düşen ışıktan türetilir; koridor derinleştikçe kararır. Döner: [{ leaf, hall, side, set(k) }]; k: 0 kapalı … 1 açık.
 */
function liveDoors({ S, C, seed, bake, material, scene, casters }) {
  return doorPlaces(S).map((d, i) => {
    const Q = new Kit(seed + 53 + i * 7), B = new Kit(seed + 59 + i * 7), hp = [d.x + d.t[0] * d.s * d.w / 2, d.z + d.t[1] * d.s * d.w / 2], color = d.front ? C.accent : C.paint, depth = 2.3, hw = 1.5, top = Math.min(S.H - 0.3, d.h + 0.4);
    Q.at([d.x, 0, d.z], d.ry, () => Q.at([d.s * d.w / 2, 0, 0], 0, () => F.doorLeaf(Q, C, { w: d.w, h: d.h, s: d.s, color })));
    B.at([d.x, 0, d.z], d.ry, () => { const [wc, wp] = C.wall, W = wp === 'brick' ? mat('wall', '#d9d2c4', {}) : mat('wall', wc, { p: wp }), fl = mat(C.floor[0], C.floor[1], { p: C.floor[2] ?? 0, seed: 7 }), sk = wood(C.paint, { rough: 0.45 }), o = { step: 0.5 };
      F.doorWay(B, C, { w: d.w, h: d.h, color: C.paint });
      B.panel({ o: [-hw, 0.004, -0.16], U: [1, 0, 0], V: [0, 0, -1], w: hw * 2, h: depth, m: fl, ...o, caster: false }); B.panel({ o: [-hw, top, -depth - 0.16], U: [1, 0, 0], V: [0, 0, 1], w: hw * 2, h: depth, m: mat('wall', '#efe9dc', {}), ...o });
      B.panel({ o: [-hw, 0, -depth - 0.16], U: [1, 0, 0], V: [0, 1, 0], w: hw * 2, h: top, m: W, ...o }); B.panel({ o: [-hw, 0, -0.16], U: [0, 0, -1], V: [0, 1, 0], w: depth, h: top, m: W, ...o }); B.panel({ o: [hw, 0, -depth - 0.16], U: [0, 0, 1], V: [0, 1, 0], w: depth, h: top, m: W, ...o });
      B.at([0, 0, -depth - 0.16], 0, () => { B.loose(() => B.box([0, 0, 0.018], [hw * 2, 0.17, 0.036], sk, { r: 0.012, seg: 2, skip: 'z-y-' })); F.picture(B, C, [-d.s * 0.1, 1.72], [0.62, 0.80], cellUV(B.pick([0, 1, 3, 5, 7]))); }); });
    const e = bake.at(d.x + d.n[0] * 0.5, 1.4, d.z + d.n[1] * 0.5, d.n[0], 0, d.n[1]), meshOf = (K, shade) => { const g = Object.values(K.geometries())[0], P = g.attributes.position.array, N = g.attributes.normal.array, E = g.attributes.aIrr.array; shade(g, P, N, E); const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.frustumCulled = false; m.userData.noOutline = true; scene.add(m); return m; };
    // Koridor: kapıdan uzaklaştıkça kararır. Kanat: odaya bakan yüzü pişmiş ışığı alır, arka yüzü koridorun ışığını.
    const hall = meshOf(B, (g, P, N, E) => { for (let v = 0; v < P.length; v += 3) { const q = clamp(-((P[v] - d.x) * d.n[0] + (P[v + 2] - d.z) * d.n[1]) / depth), k = lerp(0.62, 0.14, Math.sqrt(q)) * (N[v + 1] > 0.5 ? 1.15 : 1); for (let c = 0; c < 3; c++) E[v + c] = e[c] * k; } });
    const leaf = meshOf(Q, (g, P, N, E) => { bake.paint(g); for (let v = 0; v < P.length; v += 3) if (N[v] * d.n[0] + N[v + 2] * d.n[1] < -0.4) for (let c = 0; c < 3; c++) E[v + c] = e[c] * 0.5; });
    // Kanadın ışığı açıya göre: kapalıyken pişmiş ışık (E0); döndükçe köşeler koridora girer, orada ışık kapı boşluğundan gelir: derinleştikçe kararır, boşluğa dönük yüz aydınlık kalır.
    const lit = (() => { const g = leaf.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.aIrr, E = A.array, E0 = Float32Array.from(E); let last = 0;
      return (k) => { if (k === last) return; last = k; const th = -d.s * DOOR_OPEN * k, c = Math.cos(th), s = Math.sin(th), m = 1 - (1 - k) * (1 - k);
        for (let v = 0; v < P.length; v += 3) { const x = P[v] - hp[0], z = P[v + 2] - hp[1], px = hp[0] + x * c + z * s - d.x, pz = hp[1] - x * s + z * c - d.z, nx = N[v] * c + N[v + 2] * s, nz = -N[v] * s + N[v + 2] * c; // dönmüş köşe (kapının ortasına göre) ve normali
          const deep = -(px * d.n[0] + pz * d.n[1]), l = Math.hypot(px, pz) || 1, face = Math.max(0, -(nx * px + nz * pz) / l), f = lerp(0.62, 0.14, Math.sqrt(clamp(deep / depth))) * (0.5 + 0.5 * face) * (N[v + 1] > 0.5 ? 1.15 : 1), w = m * clamp(deep / 0.12 + 0.5);
          for (let q = 0; q < 3; q++) E[v + q] = lerp(E0[v + q], e[q] * f, w); }
        A.needsUpdate = true; }; })();
    casters.push(...B.casters); // koridora güneş girmez
    // Dışarıdan bakınca koridor görünmez: çevresinde arka planın renginde, dışa bakan bir kabuk (odaya bakan yüzü ve tabanı yok). Koridordaki oyuncu da ardında kalır.
    const sg = new THREE.BoxGeometry(hw * 2 + 0.06, top + 0.05, depth + 0.13).translate(0, (top + 0.05) / 2, -0.16 - (depth + 0.13) / 2 + 0.1); sg.setIndex([...sg.index.array].filter((_, k) => (k < 18 || k >= 24) && (k < 24 || k >= 30))); sg.applyMatrix4(new THREE.Matrix4().makeRotationY(d.ry).setPosition(d.x, 0, d.z));
    const shell = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: scene.background })); shell.frustumCulled = false; shell.userData.noOutline = true; scene.add(shell);
    leaf.name = `the ${d.name} door`; hall.name = 'hall'; leaf.matrixAutoUpdate = false; const T0 = new THREE.Matrix4().makeTranslation(hp[0], 0, hp[1]), T1 = new THREE.Matrix4().makeTranslation(-hp[0], 0, -hp[1]), R = new THREE.Matrix4();
    return { ...d, leaf, hall, shell, set(k) { k = clamp(k); leaf.matrix.copy(T0).multiply(R.makeRotationY(-d.s * DOOR_OPEN * k)).multiply(T1); leaf.matrixWorldNeedsUpdate = true; lit(k); } };
  });
}
/** Halı: kenarı kalkık ince levha. */
export const rug = (K, C, [x, z], [w, d], ry = 0) => { const round = C.rug[1] === 0, m = mat('rug', C.rug[0], { p: C.rug[1] }); K.at([x, 0, z], ry, () => K.loose(() => { if (round) { const r = w / 2; K.sheet(40, 10, (u, v) => { const a = u * Math.PI * 2, q = v * r; return [Math.sin(a) * q, 0.022 * (1 - Math.max(0, v - 0.94) / 0.06 * 0.9), Math.cos(a) * q]; }, m, { twoSided: false }); const g = K.bucket(), n = 41 * 11; for (let i = 0; i < n; i++) { const o = g.loc.length - (n - i) * 3, u = (i % 41) / 40, v = Math.floor(i / 41) / 10; g.loc[o] = Math.sin(u * Math.PI * 2) * v; g.loc[o + 1] = Math.cos(u * Math.PI * 2) * v; } } else K.sheet(26, 18, (u, v) => { const e = Math.min(u, 1 - u, v * d / w, (1 - v) * d / w) * w; return [(u - 0.5) * w, 0.022 * clamp(e / 0.03 + 0.1), (0.5 - v) * d]; }, m, { su: 2, sv: 2, twoSided: false }); })); if (!round) { const g = K.bucket(), n = 27 * 19; for (let i = 0; i < n; i++) { const o = g.loc.length - (n - i) * 3; g.loc[o] -= 1; g.loc[o + 1] -= 1; } } };

// ───────── Odalar ─────────
// Her oda (K, C, S, L) alır. S.k: ana pencerenin yanı (−1 sol, 1 sağ). L: { on: lambalar yanıyor mu, room(x, z, w, d): orada oyuncu durmuyorsa true }.
const plan = {
  living: (S) => { const k = S.k; S.windows = [{ side: k < 0 ? 'left' : 'right', u: -0.3, y: 0.95, w: 2.7, h: 1.95, cols: 3, rows: 2 }, { side: 'back', u: -k * 2.55, y: 1.05, w: 1.5, h: 1.8, cols: 2, rows: 3 }, { side: 'front', u: k * 1.6, y: 1.0, w: 1.9, h: 1.8, cols: 2, rows: 2 }]; S.doors = [{ side: k < 0 ? 'right' : 'left', u: 2.3 }]; },
  kitchen: (S) => { const k = S.k; S.windows = [{ side: 'back', u: k * 0.55, y: 1.32, w: 1.9, h: 1.55, cols: 2, rows: 2 }, { side: k < 0 ? 'left' : 'right', u: 0.0, y: 1.0, w: 2.3, h: 1.85, cols: 2, rows: 2 }, { side: 'front', u: 0, y: 1.0, w: 2.0, h: 1.8, cols: 2, rows: 2 }]; S.doors = [{ side: k < 0 ? 'right' : 'left', u: 1.9 }]; S.noLow = true; },
  bedroom: (S) => { const k = S.k; S.windows = [{ side: k < 0 ? 'left' : 'right', u: -0.4, y: 0.95, w: 2.3, h: 1.9, cols: 2, rows: 2 }, { side: 'back', u: k * 2.35, y: 1.10, w: 1.7, h: 1.7, cols: 2, rows: 2 }, { side: 'front', u: 0, y: 1.0, w: 1.7, h: 1.8, cols: 2, rows: 2 }]; S.doors = [{ side: k < 0 ? 'right' : 'left', u: 2.7 }]; },
  attic: (S) => { const k = S.k; S.gable = { side: 1.25, ridge: 4.4 }; S.ground = -3.4; S.skylight = { s: k, u: 1.05, w: 1.75, z: -1.35, d: 1.75 }; S.windows = [{ side: 'back', u: 0, y: 1.25, w: 1.35, h: 1.45, cols: 2, rows: 2 }, { side: 'front', u: 0, y: 1.2, w: 1.7, h: 1.6, cols: 2, rows: 2 }]; },
  classroom: (S) => { const k = S.k; S.hx = Math.max(S.hx, 5.3); S.windows = [...[-1.9, 0.75, 3.1].map((u) => ({ side: k < 0 ? 'left' : 'right', u, y: 1.15, w: 1.9, h: 1.85, cols: 2, rows: 3 })), { side: 'front', u: 0, y: 1.15, w: 2.4, h: 1.8, cols: 3, rows: 2 }].filter((w) => w.side === 'front' || w.u + w.w / 2 < S.zf - 0.1); S.doors = [{ side: k < 0 ? 'right' : 'left', u: 2.9 }]; },
  cafe: (S) => { const k = S.k; S.view = 'street'; S.windows = [{ side: k < 0 ? 'left' : 'right', u: 0.0, y: 0.55, w: 3.6, h: 2.45, cols: 3, rows: 1 }, { side: 'back', u: k * 3.2, y: 1.0, w: 1.7, h: 1.9, cols: 2, rows: 2 }, { side: 'front', u: 0, y: 0.6, w: 3.4, h: 2.3, cols: 3, rows: 1 }]; S.doors = [{ side: k < 0 ? 'right' : 'left', u: -2.6 }]; },
  office: (S) => { const k = S.k; S.view = 'city'; S.windows = [{ side: 'back', u: k * 1.55, y: 0.85, w: 3.5, h: 2.15, cols: 3, rows: 1 }, { side: k < 0 ? 'left' : 'right', u: -0.2, y: 0.85, w: 3.3, h: 2.15, cols: 3, rows: 1 }, { side: 'front', u: 0, y: 0.9, w: 2.6, h: 2.0, cols: 2, rows: 1 }]; S.doors = [{ side: k < 0 ? 'right' : 'left', u: 2.4 }]; },
};
export const pic = (K, n = [0, 1, 2, 3, 5, 6, 7]) => cellUV(K.pick(n));
const setTable = (K, C, h, w, people = 2) => K.loose(() => { for (let i = 0; i < people; i++) K.at([(i ? 1 : -1) * (w / 2 - 0.24), h, 0], i ? Math.PI : 0, () => { F.plate(K, C, 1); K.at([0.05, 0, 0.24], 0, () => F.mug(K, C)); }); });
const furnishRoom = {
  living(K, C, S, L) {
    const { hx, zb, k, H } = S, zs = zb + 0.80; rug(K, C, [0, zs + 1.45], C.rug[1] ? [3.7, 2.5] : [3.3, 3.3]);
    K.at([0, 0, zs], 0, () => F.sofa(K, C, { n: 3, p: K.pick([0, 0, 1]) }));
    for (const [x, z] of [[0, zs + 1.68], [k * 2.0, zs + 1.68], [-k * 2.0, zs + 1.68]]) if (L.room(x, z, 1.3, 0.65)) { K.at([x, 0, z], 0, () => F.coffeeTable(K, C)); break; }
    K.at([k * 1.78, 0, zb + 0.42], 0, () => F.floorLamp(K, C, { on: L.on }));
    K.group('back', () => { K.at([k * (hx - 1.25), 0, zb + 0.22], 0, () => F.bookcase(K, C, { w: 1.5, h: 2.55, rows: 5 })); K.at([-k * (hx - 0.55), 0, zb + 0.55], 0, () => F.plant(K, C, { h: 1.75 })); });
    wallAt(K, S, 'back', 0, () => { const w = K.pick([0, 1]); if (w) { F.picture(K, C, [0, 2.12], [1.35, 0.92], pic(K, [0, 3, 7])); F.picture(K, C, [k * 1.05, 2.24], [0.50, 0.62], pic(K, [1, 5])); } else [-0.86, 0, 0.86].forEach((x, i) => F.picture(K, C, [x, 2.12 + (i % 2) * 0.05], [0.66, 0.84], cellUV([1, 2, 5][i]))); });
    wallAt(K, S, 'back', -k * 2.55, () => F.curtains(K, C, -0.75, 0.75, 0.22, 2.98, { p: K.pick([0, 1, 3]) }));
    const o = k < 0 ? 'right' : 'left', me = k < 0 ? 'left' : 'right'; wallAt(K, S, o, -0.55, () => { F.fireplace(K, C, { on: S.fire }); F.picture(K, C, [0, 2.25], [0.9, 1.05], pic(K)); K.at([-0.55, 1.395, 0.2], 0, () => F.vase(K, C)); K.at([0.5, 1.395, 0.2], 0, () => F.bookStack(K, C, 3)); K.at([0.72, 1.395, 0.2], 0, () => F.candleJar(K, C)); });
    wallAt(K, S, me, -0.3, () => { F.curtains(K, C, -1.35, 1.35, 0.16, 3.05, { p: 0 }); F.radiator(K, C, 0, 1.7); }); if (L.room(-k * (hx - 1.75), 0.75, 1, 1)) K.at([-k * (hx - 1.65), 0, 0.95], k * 1.15 + 0.0, () => F.armchair(K, C, { p: 2 }));
    K.at([k * (hx - 0.5), 0, 1.75], 0, () => K.group(me, () => F.plant(K, C, { h: 1.35, kind: 'snake' }))); K.at([-k * 1.75, 0, zb + 0.5], 0, () => { F.basket(K, C); });
    wallAt(K, S, 'front', -k * 2.4, () => { K.at([0, 0, 0.26], 0, () => F.sideboard(K, C, { w: 1.7 })); K.at([-0.4, 0.85, 0.25], 0, () => F.tableLamp(K, C, { on: L.on })); F.picture(K, C, [0.2, 2.0], [0.9, 0.7], pic(K)); });
    if (S.fire) return; if (L.on) wallAt(K, S, me, 1.9, () => {}); void H;
  },
  kitchen(K, C, S, L) {
    const { hx, zb, k } = S, zc = zb + 0.37, X = (a) => k * a, sinkX = X(0.55), hEnd = hx - 0.03; // ana pencere yanından: tezgâh … lavabo … ocak, buzdolabı ötede
    const fx = X(-(hEnd - 0.47)), sx = X(-1.35); K.group('back', () => { K.at([fx, 0, zb + 0.42], 0, () => F.fridge(K, C, S.fridge ? { open: true, side: k } : {})); if (S.fridge) K.surface([fx, F.FRIDGE.shelf, zb + 0.33], [0.74, 0.44], 'the fridge shelf'); K.at([sx, 0, zc], 0, () => F.stove(K, C));
      const runs = [[sx * k + 0.41, hEnd].map((v) => v), [-(hEnd - 0.93), sx * k - 0.41]]; for (const [a, b] of runs) if (b - a > 0.25) K.at([X((a + b) / 2), 0, zc], 0, () => F.counter(K, C, { w: b - a, drawer: true }));
      K.at([sinkX, 0, zc], 0, () => F.sink(K, C, 1.06)); K.at([X(1.75), 1.06, zc], 0.3, () => F.vase(K, C)); K.at([X(2.5), 1.06, zc - 0.05], 0, () => { F.crockery(K, C, 1.1); }); K.at([X(-0.45), 1.06, zc + 0.02], 0.2, () => F.fruitBowl(K, C)); K.at([X(3.3), 1.06, zc], -0.2, () => { for (let i = 0; i < 3; i++) K.at([i * 0.13 - 0.1, 0, 0], 0, () => { K.cyl([0, 0, 0], 0.055, 0.055, 0.2 - i * 0.04, mat('gloss', C.accent), { solid: false }); K.cyl([0, 0.2 - i * 0.04, 0], 0.05, 0.05, 0.025, wood(C.wood), { solid: false }); }); }); });
    wallAt(K, S, 'back', 0, () => { const T = mat('tiles', tint(C.counter === '#8a6244' || C.counter === '#9c6a42' ? '#e6dfd0' : C.counter, 1.04), { p: 2, rough: 0.16 }); for (const [a, b] of [[-hx + 0.96, X(0.55) - 0.95 - 0.10], [X(0.55) + 0.95 + 0.10, hx]]) K.box([(a + b) / 2, 1.06, 0.007], [b - a, 0.62, 0.014], T, { r: 0.002, sub: 0.2, skip: 'z-' });
      K.box([sx, 2.02, 0.22], [0.84, 0.16, 0.44], wood(C.cabinet), { r: 0.012, seg: 2 }); K.box([sx, 2.18, 0.17], [0.50, 1.18, 0.32], wood(C.cabinet), { r: 0.012 }); for (const s of [1, -1]) { const a = s * k > 0 ? 1.65 : -hx + 1.0, b = s * k > 0 ? hx - 0.15 : sx * k - 0.5; if (b - a > 0.6) for (const y of [1.98, 2.48]) K.at([k * (a + b) / 2, y, 0], 0, () => F.shelf(K, C, b - a, () => F.crockery(K, C, b - a))); } });
    const t = [[0, -0.95], [k * 2.4, -0.7], [-k * 2.4, -0.7]].find(([x, z]) => L.room(x, z, 1.35, 0.95)); if (t) { const w = 1.45; K.at([t[0], 0, t[1]], 0, () => { F.table(K, C, { w, d: 0.95, cloth: K.chance(0.4) ? C.fabric2 : null }); K.at([-w / 2 - 0.56, 0, 0], Math.PI / 2, () => F.chair(K, C, { pad: C.accent })); K.at([w / 2 + 0.56, 0, 0], -Math.PI / 2, () => F.chair(K, C, { pad: C.accent })); setTable(K, C, 0.955, w); K.at([0.05, 0.955, -0.12], 0.4, () => F.teapot(K, C)); K.at([-0.22, 0.955, 0.10], 0, () => F.fruitBowl(K, C)); }); K.at([t[0], 0, t[1]], 0, () => F.pendant(K, C, { on: L.on, y: 2.55, top: S.H, r: 0.34 })); }
    const o = k < 0 ? 'right' : 'left', me = k < 0 ? 'left' : 'right'; wallAt(K, S, o, -0.55, () => { K.at([0, 0, 0.26], 0, () => F.sideboard(K, C, { w: 1.7, h: 1.0, doors: 3, color: C.cabinet })); K.at([-0.5, 1.0, 0.24], 0, () => F.tableLamp(K, C, { on: L.on, h: 0.5 })); K.at([0.3, 1.0, 0.24], 0, () => F.smallPlant(K, C)); for (const y of [1.72, 2.2]) K.at([0, y, 0], 0, () => F.shelf(K, C, 1.6, () => F.crockery(K, C, 1.6))); });
    wallAt(K, S, me, 0, () => { F.curtains(K, C, -1.15, 1.15, 0.92, 2.95, { p: 2, open: 0.2 }); F.radiator(K, C, 0, 1.4); }); wallAt(K, S, 'back', -k * 0.62 - k * 0.12, () => {}); wallAt(K, S, me, 1.95, () => F.clock(K, C, [0, 2.35], 0.27, cellUV(10)));
    wallAt(K, S, 'front', k * 2.4, () => F.picture(K, C, [0, 2], [0.8, 0.9], pic(K))); rug(K, { rug: [C.accent, 2] }, [sinkX, zb + 1.18], [1.9, 0.62]); K.at([k * (hx - 0.5), 0, 1.6], 0, () => K.group(me, () => F.plant(K, C, { h: 1.3 })));
  },
  bedroom(K, C, S, L) {
    const { hx, zb, k } = S, bx = -k * 1.55; rug(K, C, [bx * 0.55, zb + 2.75], C.rug[1] ? [3.5, 2.2] : [2.8, 2.8]); C.quilt = K.pick([2, 1, 3]); K.at([bx, 0, zb + 1.38], 0, () => F.bed(K, C));
    K.group('back', () => { for (const s of [-1, 1]) K.at([bx + s * 1.28, 0, zb + 0.30], 0, () => F.nightstand(K, C, { on: (K.chance(0.5) || s === k) && L.on })); });
    wallAt(K, S, 'back', bx, () => { F.picture(K, C, [-0.45, 2.20], [0.72, 0.86], cellUV(1)); F.picture(K, C, [0.45, 2.20], [0.72, 0.86], cellUV(5)); });
    wallAt(K, S, 'back', k * 2.35, () => { F.curtains(K, C, -0.85, 0.85, 0.98, 2.95, { p: 0, open: 0.22 }); K.at([0, 0, 0.42], 0, () => { F.desk(K, C, { w: 1.55, d: 0.66 }); K.at([-0.5, 0.92, -0.05], 0.4, () => F.tableLamp(K, C, { on: L.on, h: 0.48 })); K.at([0.35, 0.92, 0], -0.2, () => F.bookStack(K, C, 4)); K.at([-0.02, 0.92, 0.08], 0.2, () => F.globe(K, C)); }); K.at([0.05, 0, 1.42], Math.PI, () => F.chair(K, C, { pad: C.accent })); });
    const o = k < 0 ? 'right' : 'left', me = k < 0 ? 'left' : 'right'; wallAt(K, S, o, 0.75, () => K.at([0, 0, 0.33], 0, () => F.wardrobe(K, C, { color: C.paint }))); wallAt(K, S, me, -0.4, () => F.curtains(K, C, -1.15, 1.15, 0.14, 3.0, { p: K.pick([0, 3]) })); wallAt(K, S, me, 1.75, () => { K.at([0, 0, 0.22], 0, () => F.bookcase(K, C, { w: 1.2, h: 1.7, rows: 4, toys: true })); });
    if (L.room(k * 0.3, zb + 1.0, 0.8, 0.5)) K.at([k * 0.62, 0, zb + 0.42], 0.1, () => F.toyBox(K, C)); K.at([bx, 0, zb + 1.38], 0, () => K.at([0, 0.62, -0.72], -0.3 * k, () => F.teddy(K, C, 0.95))); wallAt(K, S, 'front', 2, () => F.picture(K, C, [0, 2], [0.7, 0.9], pic(K)));
    K.at([0, 0, 0.2], 0, () => F.pendant(K, C, { on: false, y: 2.75, top: S.H, kind: 'dome', r: 0.32, color: C.shade ?? '#f2e6d0' }));
  },
  attic(K, C, S, L) {
    const { hx, zb, k } = S, B = wood(C.dark); rug(K, C, [0, -0.4], [3.1, 3.1]); K.group('core', () => {
      K.at([-k * 2.35, 0, zb + 0.62], 0.12, () => F.trunk(K, C)); K.at([-k * 2.35, 0.59, zb + 0.6], 0.3, () => F.bookStack(K, C, 4)); K.at([-k * 3.5, 0, zb + 0.75], -0.2, () => { F.carton(K, C, { w: 0.75, h: 0.55 }); K.at([0.04, 0.55, 0], 0.35, () => F.carton(K, C, { w: 0.55, h: 0.36, d: 0.42 })); }); K.at([-k * 3.55, 0, zb + 1.75], 0.4, () => F.carton(K, C, { w: 0.62, h: 0.5 }));
      K.at([k * 1.75, 0, zb + 0.72], -k * 0.35, () => F.armchair(K, { ...C, fabric2: '#7d6a4a' }, { p: 0 })); K.at([k * 0.88, 0, zb + 0.45], 0, () => F.floorLamp(K, C, { on: L.on, h: 1.75 })); K.at([k * 3.2, 0, zb + 0.6], 0, () => F.bookcase(K, C, { w: 1.1, h: 1.15, rows: 3, color: '#7a5636' })); K.at([k * 3.3, 1.2, zb + 0.6], 0.2, () => F.globe(K, C, 1.5));
      K.at([-k * 3.45, 0, 0.35], k * 1.35, () => { F.trunk(K, C, { w: 0.9 }); }); K.at([-k * 3.5, 0, 1.5], 0.3, () => F.toyBox(K, C)); K.at([k * 3.5, 0, 0.9], 0, () => F.basket(K, C, { r: 0.28 })); });
    wallAt(K, S, 'back', -k * 1.25, () => F.picture(K, C, [0, 1.85], [0.55, 0.70], pic(K))); K.group('back', () => K.loose(() => { for (const s of [-1, 1]) K.box([s * 1.95, 0, zb + 0.05], [0.13, 3.1, 0.10], B, { r: 0.012, sub: 0.3 }); K.box([0, 0.98, zb + 0.04], [hx * 2, 0.10, 0.08], B, { r: 0.012, sub: 0.3 }); }));
    K.at([0, 0, -0.5], 0, () => F.pendant(K, C, { on: L.on, y: 2.55, top: 4.1, kind: 'bulb' }));
  },
  classroom(K, C, S, L) {
    const { hx, zb, k } = S; wallAt(K, S, 'back', 0, () => { K.box([0, 1.22, 0.02], [3.7, 1.55, 0.035], wood(C.wood), { r: 0.012, seg: 2, sub: 0.3 }); K.decal([0, 1.995, 0.042], [3.5, 1.37], cellUV(8, 2), { rough: 0.8 }); K.box([0, 1.20, 0.075], [3.5, 0.03, 0.11], wood(C.wood), { r: 0.01 }); K.loose(() => { for (let i = 0; i < 4; i++) K.rod([-0.6 + i * 0.16, 1.243, 0.09], [-0.53 + i * 0.16, 1.243, 0.10], 0.009, 0.009, plain(['#ffffff', '#f0c65a', '#e08a7a', '#8ac0d8'][i])); K.box([0.75, 1.23, 0.08], [0.20, 0.06, 0.07], plain('#8a6a4a'), { r: 0.01 }); }); F.clock(K, C, [k * 2.55, 2.95], 0.24, cellUV(10)); F.picture(K, C, [-k * 2.95, 2.05], [1.25, 0.95], cellUV(11), { mount: 0.02 }); });
    K.at([-k * 2.75, 0, zb + 1.35], 0, () => { F.desk(K, C, { w: 1.5 }); K.at([-0.45, 0.92, 0], 0.2, () => F.globe(K, C, 1.3)); K.at([0.4, 0.92, 0.05], 0.2, () => F.bookStack(K, C, 4)); K.at([0.05, 0.92, 0.1], 0, () => F.mug(K, C)); K.at([0, 0, -0.95], 0, () => F.chair(K, C)); });
    for (const s of [-1, 1]) for (const z of [-0.55, 0.95, 2.45]) { const x = s * (hx - 1.75); if (z > S.zf - 1 || (s === -k && z < -0.4)) continue; K.at([x, 0, z], -s * Math.PI / 2, () => { F.schoolDesk(K, C); K.at([0, 0, -0.90], 0, () => F.chair(K, C, { color: C.wood, h: 0.58 })); }); }
    const o = k < 0 ? 'right' : 'left'; wallAt(K, S, o, 0.35, () => { K.box([0, 1.45, 0.016], [2.4, 1.15, 0.03], wood(C.wood), { r: 0.01, seg: 2 }); K.box([0, 1.51, 0.022], [2.28, 1.03, 0.03], mat('fabric', '#c8a06a'), { r: 0.002 }); K.loose(() => { for (let i = 0; i < 4; i++) K.at([-0.82 + i * 0.55, 2.02 + K.rnd(-0.05, 0.05), 0.041], 0, () => K.decal([0, 0, 0], [0.46, 0.62], cellUV(i % 2 ? 5 : 4), { rz: K.rnd(-0.06, 0.06), rough: 0.9 })); }); });
    K.group(o, () => K.at([-k * (hx - 0.24), 0, zb + 1.0], k * Math.PI / 2, () => {})); K.group('back', () => K.at([k * (hx - 0.8), 0, zb + 0.22], 0, () => { F.bookcase(K, C, { w: 1.2, h: 1.5, rows: 3 }); K.at([0.1, 1.55, 0], 0, () => F.smallPlant(K, C)); })); for (const z of [-0.6, 1.8]) K.at([0, 0, z], 0, () => F.pendant(K, C, { on: L.on, y: 2.75, top: S.H, r: 0.36, color: '#f0ead8' }));
    K.group('left', () => {}); K.at([k * 2.6, 0, zb + 0.5], 0, () => F.plant(K, C, { h: 1.4, kind: 'fig' }));
  },
  cafe(K, C, S, L) {
    const { hx, zb, k } = S, cx = -k * 0.75; K.at([cx, 0, zb + 1.35], 0, () => { F.counter(K, C, { w: 3.5, h: 1.15, d: 0.72 }); K.at([k * -0.95, 1.15, 0], Math.PI, () => F.espresso(K, C)); K.at([k * 0.35, 1.15, 0.02], 0, () => F.cakeStand(K, C)); K.at([k * 0.95, 1.15, 0.05], 0.3, () => F.cakeStand(K, C)); K.at([k * 1.45, 1.15, 0], 0, () => F.vase(K, C)); K.box([0, 0.16, 0.37], [3.4, 0.86, 0.02], wood(tint(C.wood, 0.95)), { r: 0.004, sub: 0.25 }); for (let i = 0; i < 6; i++) K.loose(() => K.box([-1.42 + i * 0.57, 0.22, 0.385], [0.48, 0.74, 0.02], wood(C.wood), { r: 0.012, seg: 2 })); });
    wallAt(K, S, 'back', cx, () => { K.box([0, 2.02, 0.02], [2.05, 1.05, 0.03], wood(C.dark), { r: 0.01, seg: 2 }); K.decal([0, 2.545, 0.037], [1.95, 0.95], cellUV(12, 2), { rough: 0.8 }); K.at([0, 1.55, 0], 0, () => F.shelf(K, C, 3.3, () => F.crockery(K, C, 3.3))); for (const s of [-1, 1]) K.at([s * 1.45, 2.25, 0], 0, () => F.shelf(K, C, 0.7, () => F.crockery(K, C, 0.7))); });
    for (const s of [-1, 1]) { const x = s * 2.35, z = -0.55; if (!L.room(x, z, 0.8, 0.8)) continue; K.at([x, 0, z], 0, () => { F.table(K, C, { w: 0.92, d: 0.92, h: 0.92, round: true }); K.at([-0.97, 0, 0], Math.PI / 2, () => F.chair(K, { ...C, wood: C.dark }, { slim: true })); K.at([0.97, 0, 0], -Math.PI / 2, () => F.chair(K, { ...C, wood: C.dark }, { slim: true })); K.loose(() => { K.at([-0.22, 0.92, 0.06], 0, () => F.mug(K, C)); K.at([0.2, 0.92, -0.1], 0, () => F.vase(K, C, { h: 0.17 })); K.at([0.2, 0.92, 0.18], 0, () => F.plate(K, C, 0.8)); }); }); K.at([x, 0, z], 0, () => F.pendant(K, C, { on: L.on || S.dim, y: 2.45, top: S.H, r: 0.27, color: C.accent, power: 0.75 })); }
    for (const s of [-1, 0, 1]) K.at([cx + s * 1.1, 0, zb + 1.4], 0, () => F.pendant(K, C, { on: L.on || S.dim, y: 2.55, top: S.H, kind: 'bulb', power: 0.35 })); const o = k < 0 ? 'right' : 'left', me = k < 0 ? 'left' : 'right';
    wallAt(K, S, o, 0.4, () => { K.at([0, 0, 0.52], 0, () => F.sofa(K, C, { n: 2, legs: true, color: C.fabric })); F.picture(K, C, [-0.6, 2.1], [0.75, 0.9], cellUV(2)); F.picture(K, C, [0.45, 2.15], [0.85, 0.7], cellUV(3)); }); K.group(me, () => { K.at([k * (hx - 0.5), 0, 2.4], 0, () => F.plant(K, C, { h: 1.7, kind: 'fig' })); K.at([k * (hx - 0.5), 0, -2.3], 0, () => F.plant(K, C, { h: 1.5, kind: 'palm' })); });
  },
  office(K, C, S, L) {
    const { hx, zb, k } = S; rug(K, C, [0, -0.2], [3.6, 2.3]); K.at([-k * 1.95, 0, zb + 1.75], 0, () => { F.desk(K, C, { w: 1.75, d: 0.8 }); K.at([k * 0.42, 0.92, 0.02], Math.PI - k * 0.35, () => F.laptop(K, C, cellUV(14))); K.at([-k * 0.55, 0.92, -0.05], 0.3, () => F.tableLamp(K, C, { on: L.on, h: 0.55 })); K.at([-k * 0.12, 0.92, 0.15], 0.2, () => F.bookStack(K, C, 3)); K.at([k * 0.05, 0.92, -0.15], 0, () => F.mug(K, C)); K.at([0, 0, -0.98], 0, () => F.officeChair(K, C)); });
    K.group('back', () => { K.at([-k * (hx - 0.95), 0, zb + 0.22], 0, () => F.bookcase(K, C, { w: 1.5, h: 2.5, rows: 5, fill: 0.85 })); K.at([k * (hx - 0.6), 0, zb + 0.6], 0, () => F.plant(K, C, { h: 1.85, kind: 'fig' })); }); wallAt(K, S, 'back', -k * 1.35, () => F.picture(K, C, [0, 2.15], [0.95, 0.75], cellUV(2)));
    K.at([k * (hx - 1.15), 0, -0.35], -k * Math.PI / 2, () => { F.desk(K, C, { w: 1.7, d: 0.75, drawers: 0 }); K.at([0.1, 0.92, 0.1], Math.PI, () => F.monitor(K, C, cellUV(15))); K.loose(() => K.box([0.1, 0.92, -0.18], [0.42, 0.02, 0.15], plain('#e8e4da'), { r: 0.006 })); K.at([-0.6, 0.92, 0], 0, () => F.smallPlant(K, C)); K.at([0.05, 0, -0.98], 0, () => F.officeChair(K, C, { color: C.fabric2 })); });
    const o = k < 0 ? 'right' : 'left'; wallAt(K, S, o, 0.35, () => { K.at([0, 0, 0.55], 0, () => F.sofa(K, C, { n: 2, color: C.fabric2 })); F.picture(K, C, [0, 2.15], [1.3, 0.85], cellUV(0)); }); for (const x of [-1.6, 1.6]) K.at([x, 0, -0.3], 0, () => F.pendant(K, C, { on: L.on, y: 2.65, top: S.H, r: 0.33, color: '#33302e' }));
  },
};
/** Senaryonun koyduğu serbest oturak: odanın kendi sandalyesi. */
const LOOSE = { living: 'armchair', kitchen: 'chair', bedroom: 'chair', attic: 'chair', classroom: 'chair', cafe: 'chair', office: 'chair', library: 'armchair', workshop: 'stool' };
export const looseSeat = (room) => LOOSE[room] ?? 'chair';
function buildSeat(K, C, kind, h, room) { if (kind === 'sofa' || kind === 'armchair') K.at([0, 0, -0.02], 0, () => F.sofa(K, C, { n: kind === 'sofa' ? 2 : 1, kind, color: kind === 'sofa' ? C.fabric : C.fabric2, back: 0.68 }), h / 0.6); else if (kind === 'stool') F.stoolTall(K, C); else if (kind === 'bench' || kind === 'bed') F.bench(K, C, { w: 1.2 }); else if (room === 'office') F.officeChair(K, C); else F.chair(K, C, { h }); }

/** Duran ağları kurar, ışığını pişirir. Ortak yol: oda ve sokak. Döner: { meshes, material, U, bake }. */
export function assemble({ K, scene, material, bake, floor = 'floor' }) {
  const G = K.geometries(), meshes = {};
  for (const [name, g] of Object.entries(G)) { bake.paint(g); const m = new THREE.Mesh(g, material); m.castShadow = name !== floor; m.receiveShadow = true; m.frustumCulled = false; m.layers.enable(4); m.name = `room ${name}`; m.userData.noOutline = true; scene.add(m); meshes[name] = m; }
  const c = K.casterGeometry(); if (c.index.count) { const m = new THREE.Mesh(c, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.castShadow = true; m.frustumCulled = false; m.layers.set(4); m.userData.noOutline = true; scene.add(m); }
  return meshes;
}
/** Güneş (gölgesi: eşyalar ve oyuncular) ve ana ışık (gölgesi yalnız oyuncular; katman 3). */
export function roomLights({ scene, sun, draft, reach = 8, keySize = 4.5, sunMap = 2048 }) { /* sunMap: güneşin gölge haritası (sokakta alan geniştir: aynı harita uzun gölgenin kenarında basamak bırakır) */
  let S = null; if (sun) { S = new THREE.DirectionalLight(sun.color, sun.power); S.castShadow = true; S.shadow.mapSize.set(draft ? 1024 : sunMap, draft ? 1024 : sunMap); Object.assign(S.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60 }); S.shadow.bias = -0.0006; S.shadow.normalBias = 0.02; S.shadow.radius = 2.2; S.shadow.camera.layers.set(4); S.position.set(...sun.dir).multiplyScalar(30); scene.add(S, S.target); }
  const key = new THREE.DirectionalLight('#ffffff', 1); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -keySize, right: keySize, top: keySize, bottom: -keySize, near: 0.5, far: 24 }); key.shadow.bias = -0.0012; key.shadow.normalBias = 0.025; key.shadow.radius = 4; key.shadow.camera.layers.set(3); scene.add(key, key.target);
  return { sun: S, key };
}
const smooth = (k) => { const q = clamp((k - 0.35) / 0.65); return q * q * (3 - 2 * q); };
export function softwareGL(renderer) { const gl = renderer?.getContext?.(), ext = gl?.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|software/i.test(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''); }
/** Ortam küpü: ağlar pişmiş ışıklarıyla odanın ortasından çizilir; yansımalar ve oyuncuların ortam ışığı buradan gelir. */
export function captureRoom(renderer, scene, at, size = 256) {
  const pm = new THREE.PMREMGenerator(renderer), empty = new THREE.Scene(); empty.background = new THREE.Color(0.2, 0.2, 0.2); const first = pm.fromScene(empty, 0, 0.1, 10); scene.environment = first.texture; // ilk ortam: aynı program iki kez derlenmesin
  const rt = pm.fromScene(scene, 0, 0.05, 400, { size, position: new THREE.Vector3(...at) }); scene.environment = rt.texture; pm.dispose(); return () => { first.dispose(); rt.dispose(); };
}

/** İç mekân dünyası (bkz. worlds.js). */
export function createHome({ room = 'living', seed = 1, seedText = seed, time = 'day', weather = null, quality = 'high', exposure = null, key, fill, outline = false } = {}, ctx) {
  if (!HOME_ROOMS.includes(room)) throw new Error(`Set "home": unknown room "${room}" (known: ${HOME_ROOMS.join(', ')})`);
  time = { dawn: 'morning', dusk: 'evening' }[time] ?? time;
  const T = TIMES[time]; if (!T) throw new Error(`Set "home": unknown time "${time}" (known: ${HOME_TIMES.join(', ')})`);
  const { renderer, width = 1920, height = 1080 } = ctx, soft = softwareGL(renderer), draft = quality === 'draft' || (quality === 'auto' && soft), wx = weather ? (typeof weather === 'object' ? weather : { type: weather }) : null, wet = wx?.type === 'rain', cold = wx?.type === 'snow';
  const K = new Kit(seed), C = { ...P[K.pick(PALETTES[room])] }, acts = ctx.stage?.actors?.length ? ctx.stage.actors : [[-1.5, 0], [1.5, 0]], free = ctx.stage?.free ?? [], loose = (p) => free.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02), reach = acts.map((p) => [Math.abs(p[0]), p[1], loose(p) ? 0.2 : 1.7]); // duvara dayalı tezgâha konan eşya duvarı geri itmez
  // Oda, oyuncuların gezdiği yere göre büyür; duvarlar onların en az bir adım ötesindedir.
  const S = { k: K.chance(0.72) ? -1 : 1, hx: clamp(Math.max(...reach.map(([x, , m]) => x + m)), 4.6, 9), zb: clamp(Math.min(...reach.map(([, z, m]) => z - m)), -8, -3.45), zf: clamp(Math.max(...reach.map(([, z, m]) => z + m)) + 0.5, 4.3, 9), H: 3.5, view: 'garden', snow: cold, fine: draft ? 0.24 : 0.11, fire: room === 'living' && (time === 'night' || time === 'evening') , dim: wet || cold, live: !!ctx.stage?.doors, fridge: !!ctx.stage?.fridge };
  (plan[room] ?? plan2[room])(S); const on = T.lamps > 0 || (wet && time !== 'morning'), sunny = T.sun && !wet && !cold; C.lampPower = 5.2 * (T.lamps || 0.5);
  const near = ctx.stage?.near ?? [], stand = acts.filter((p) => !loose(p) && !near.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02)); // eşya masanın üstüne, oturacak olan sandalyeye gider; masadaki eşyaya kendiliğinden yaklaşanın durduğu yer (near) masayı yerinden etmez
  const L = { on, room: (x, z, w, d) => Math.abs(x) + w / 2 < S.hx - 0.3 && !stand.some(([a, b]) => Math.abs(a - x) < w / 2 + 0.28 && Math.abs(b - z) < d / 2 + 0.28) };
  clockPic.hour = { morning: 8, day: 1, evening: 6, night: 9 }[time]; shell(K, C, S); (furnishRoom[room] ?? furnish2[room])(K, C, S, L); K.fork(() => livedIn(room, K, C, S, L));

  const el = sunny ? T.sun[0] * RAD : 0, yaw = sunny ? T.sun[1] * RAD : 0, dir = sunny ? [S.k * Math.cos(el) * Math.cos(yaw), Math.sin(el), Math.cos(el) * Math.sin(yaw)] : null, sc = sunny ? new THREE.Color(T.sun[2]).multiplyScalar(T.sun[3]) : null;
  const gray = wet ? [0.42, 0.45, 0.50] : cold ? [0.72, 0.78, 0.86] : [1, 1, 1], sky = T.sky.map((v, i) => v * gray[i]), top = S.gable ? S.gable.ridge : S.H;
  const bake = bakeLight({ boxes: K.boxes, panels: K.panels, windows: K.panes.map((w) => ({ ...w, L: sky })), lamps: K.lamps, sun: sunny ? { dir, color: sc.toArray() } : null, bounds: [-S.hx, 0, S.zb, S.hx, top, S.zf], detail: draft ? 0.4 : 1, cell: draft ? 1.1 : 0.72, bounces: draft ? 2 : 4 });
  const mid = [0, 1.45, 0.3], around = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => bake.at(...mid, ...n)), mean = around.reduce((s, e) => s + (0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2]) / 6, 0);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(C.wall[0]).multiplyScalar(0.25 * mean + 0.02);
  const atlas = drawAtlas(ROOM_ATLAS, seed), lights = roomLights({ scene, sun: sunny ? { color: T.sun[2], power: T.sun[3], dir } : null, draft, reach: Math.max(S.hx + (S.live ? 1.2 : 0), S.zf) + 1.5 });
  const { material, uniforms: U } = roomMaterial({ atlas, sun: sunny, box: [[-S.hx, 0, S.zb], [S.hx, top, S.zf], mid], mean: mean * 1.1, wind: 0.35 }); material.userData.room = true;
  U.uGlow.value = time === 'night' ? 1 : 1.5; const doors = S.live ? liveDoors({ S, C, seed, bake, material, scene, casters: (K.casters ??= []) }) : [], fridges = S.fridge ? fridgePlaces(room, S).map((d) => liveFridge({ d, C, seed, bake, material, scene, glow: (time === 'night' ? 2.1 : 1.3) * mean })) : [], meshes = assemble({ K, scene, material, bake });
  const real = S.view !== 'city', kind = wet ? 'rain' : cold ? 'snow' : null, pane = paneMaterial({ time, far: real, view: S.view, weather: wx?.type === 'rain' || wx?.type === 'snow' ? wx.type : null, seed, amount: wx?.amount ?? 1 }), panes = {}, glow0 = pane.uniforms.uGlow.value, guess = clamp((T.key * 2.6) / Math.max(mean, 1e-3), 0.05, 6); pane.uniforms.uGlow.value = glow0 / guess; const glow1 = glow0 / guess; for (const g of new Set(K.panes.map((p) => p.group))) { const m = paneMesh(K.panes.filter((p) => p.group === g), pane); m.frustumCulled = false; m.userData.noOutline = true; scene.add(m); m.renderOrder = -1; if (real) m.material.depthWrite = false; panes[g] = m; }
  const big = {}; for (const w of S.windows) if (!big[w.side] || big[w.side].w < w.w) big[w.side] = w; const outer = real ? outsideMesh({ S, view: S.view, time, wx: kind, seed, sides: Object.values(big), panes: K.panes, dir: sunny ? dir : null, draft }) : null, wash = real ? glassMaterial({ wx: kind, amount: wx?.amount ?? 1, low: `#${pane.uniforms.uLow.value.getHexString()}`, seed }) : null, washes = {}; if (outer) { scene.add(outer); outer.material.uniforms.uGlow.value = wash.uniforms.uGlow.value = glow1; if (wet || cold) wash.uniforms.uLow.value.setScalar(pane.uniforms.uLow.value.getHSL({}).l * (time === 'night' ? 1 : 0.8)); if (kind) for (const [g, m] of Object.entries(panes)) { const q = new THREE.Mesh(m.geometry, wash); q.frustumCulled = false; q.renderOrder = 4; q.userData.noOutline = true; scene.add(q); washes[g] = q; } }
  // Lambalar: oyuncular için iki nokta ışık (duran geometriye ışığı pişmiştir).
  const flick = [], bulbs = [...K.lamps].sort((a, b) => b.power - a.power); for (const l of bulbs.slice(0, 2)) { const q = new THREE.PointLight(new THREE.Color(...l.color), l.power * 0.75, 0, 2); q.position.set(...l.p); if (S.fridge) { const [d] = fridgePlaces(room, S); q.intensity *= clamp(Math.hypot(l.p[0] - d.x - d.s * -0.42, l.p[2] - d.z - 1.15) / 2.2, 0.15, 1) ** 2; } /* dolabın önünde duranın dibindeki lamba yüzünü yakmasın */ scene.add(q); if (l.fire) flick.push([q, q.intensity]); }
  const main = K.panes.filter((p) => p.group !== 'front' && p.group !== 'back').sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? K.panes[0], src = T.lamps >= 1 && bulbs.length ? [bulbs[0].p[0], Math.max(2.1, bulbs[0].p[1]), bulbs[0].p[2] + 1.6] : main.p.map((v, i) => v + main.U[i] * main.w / 2 + main.V[i] * main.h / 2);

  const beams = []; if (sunny) for (const w of K.panes.filter((p) => p.n[0] * -dir[0] + p.n[1] * -dir[1] + p.n[2] * -dir[2] > 0.25)) {
    const e = 0.9 / Math.max(0.12, dir[1]) * (S.gable ? 3.2 : 2.1), A = w.U.map((v) => v * w.w), B = w.V.map((v) => v * w.h), D = dir.map((v) => -v * e), m = new THREE.Matrix4().set(A[0], B[0], D[0], w.p[0], A[1], B[1], D[1], w.p[1], A[2], B[2], D[2], w.p[2], 0, 0, 0, 1), g = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5), flip = m.determinant() < 0;
    const bm = beamMaterial({ color: T.sun[2], gain: (time === 'day' ? 0.028 : 0.042) * Math.min(1, 4.4 / (w.w * w.h)) }), mesh = new THREE.Mesh(g, bm); if (flip) bm.side = THREE.BackSide; g.applyMatrix4(m); bm.uniforms.uInv.value.copy(m).invert(); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.userData.noOutline = true; scene.add(mesh);
    const dust = draft ? null : beamDust({ n: 110, color: T.sun[2], R: mulberry32(seed + beams.length * 17), at: (u, v, q) => [0, 1, 2].map((i) => w.p[i] + A[i] * u + B[i] * v + D[i] * q) }); if (dust) { dust.userData.noOutline = true; dust.renderOrder = 6; dust.material.uniforms.uH.value = height; scene.add(dust); } beams.push([mesh, dust, w.group]); }
  // Uyuyanın üstündeki örtü: her yatağın iki yanı için ayrı kubbe; yalnız biri yatınca görünür (bkz. seating.js → napsAt)
  const covers = []; for (const b of K.beds) for (const side of b.w < 1.4 ? [0] : [-1, 1]) { const Q = new Kit(seed + 71 + b.id), lane = side * b.w * 0.24, x0 = Math.max(-b.w / 2 - 0.03, lane - 0.98), x1 = Math.min(b.w / 2 + 0.03, lane + 0.46 + (b.w < 1.4 ? 0.08 : 0)); // sırt sağda, bükülü dizler solda
    Q.at([b.x, 0, b.z], b.yaw, () => Q.at([0, b.h, 0], 0, () => Q.loose(() => Q.sheet(40, 36, (u, v) => { const x = lerp(x0, x1, u), q = x - lane, z = lerp(-b.l / 2 + 0.90, b.l / 2 - 0.06, v), top = q > -0.05 ? Math.sqrt(Math.max(0, 1 - Math.min(1, (q + 0.05) / 0.51) ** 5)) : lerp(1, 0.72, clamp((-q - 0.05) / 0.60)) * Math.sqrt(Math.max(0, 1 - clamp((-q - 0.62) / 0.34) ** 2.2)), H = lerp(0.56, 0.37, clamp(v * 1.1)) * (0.94 + 0.06 * Math.cos(v * 9)) * Math.sqrt(Math.max(0, 1 - clamp((v - 0.80) / 0.19) ** 2.4)); return [x, 0.045 + H * top + 0.013 * Math.sin(z * 11 + q * 5) * Math.sin(q * 9 - z * 3), z + 0.05 * top * (1 - v)]; }, b.cover, { su: x1 - x0, sv: b.l, thick: 0.03 })))); const g = Object.values(Q.geometries())[0]; bake.paint(g); g.translate(0, -b.h, 0); const m = new THREE.Mesh(g, material); m.position.y = b.h; m.castShadow = m.receiveShadow = true; m.layers.enable(3); m.layers.enable(4); m.userData.noOutline = true; m.visible = false; scene.add(m); covers.push([m, b.id, side]); }
  const vapour = K.moving.filter(([q]) => q === 'steam').map(([, p]) => p), fires = K.moving.filter(([q]) => q === 'fire').map(([, p]) => p), airs = []; if (vapour.length && !draft) { const m = smoke(vapour, { light: new THREE.Color().setScalar(clamp(mean, 0.02, 2)), wind: [0.10, 0.05], size: 0.20, life: 3.4, gain: 0.10 }); scene.add(m); airs.push(m); } if (fires.length) { const m = flames(fires, 1 / guess); scene.add(m); airs.push(m); }
  const drop = renderer ? captureRoom(renderer, scene, mid, 256) : () => {}; scene.environmentIntensity = 1;
  const rt = renderer && !draft ? floorMirror(renderer, meshes.floor, U, { width, height, scale: 0.42, strength: 0.9, hide: [outer, ...airs.filter((m) => !m.userData.fire), wash && Object.values(washes)].flat().filter(Boolean).concat(beams.flatMap(([a, b]) => [a, b].filter(Boolean))) }) : null;
  const kd = new THREE.Vector3(), extra = [], outside = (c) => ({ back: c.z < S.zb + 0.05, front: c.z > S.zf - 0.95, left: c.x < -S.hx + 0.05, right: c.x > S.hx - 0.05, ceil: c.y > top - 0.02 });
  return {
    scene, sun: lights.key, room, origin: [0, 0], unit: 1, exposure, key: key ?? T.key * (wet ? 0.8 : 1), fill: fill ?? T.fill, face: fill ? null : T.face, soft: sunny || T.lamps >= 1 ? T.soft ?? null : null, /* gece ana ışık lambadan gelir: tepeden vuran ışık kel başı yakmasın diye onun da dizi var */ lampSoft: K.lamps.length ? LAMP_SOFT : null, fillKey: T.ratio, outline, weather: null, seed, near: 0.12, far: 420, indoor: true,
    obstacles: K.obstacles.map((o) => ({ ...o, gone: o.group === 'core' ? null : (e) => outside(e)[o.group] })), seats: K.seats, surfaces: K.surfaces, size: S, crewLayers: [3, 4],
    looseKind: looseSeat(room), doors: [...doorPlaces(S).map((d) => ({ ...d, live: S.live })), ...fridgePlaces(room, S).map((d) => ({ ...d, live: S.fridge }))],
    /** Senaryonun istediği, odada olmayan oturak: aynı malzeme ve aynı ışıkla kurulur (bkz. film.js). */
    placeSeat(s, parent) { const Q = new Kit(seed + 31 + extra.length); Q.at([s.x, 0, s.z], s.yaw, () => buildSeat(Q, C, s.kind, s.h, room)); const g = new THREE.Group(); g.name = `the ${s.kind}`; for (const q of Object.values(Q.geometries())) { bake.paint(q); const m = new THREE.Mesh(q, material); m.castShadow = m.receiveShadow = true; m.layers.enable(3); m.layers.enable(4); m.userData.noOutline = true; g.add(m); } parent.add(g); extra.push(g); return g; },
    update(t, camera, view) {
      const c = camera.position, f = view.focus; pane.uniforms.uTime.value = U.uTime.value = t; pane.uniforms.uGlow.value = glow0 / (view.exposure ?? guess); if (outer) { outer.material.uniforms.uTime.value = wash.uniforms.uTime.value = t; outer.material.uniforms.uGlow.value = wash.uniforms.uGlow.value = pane.uniforms.uGlow.value; } // dışarısı her pozlamada aynı parlaklıkta görünür
      for (const [m, d] of beams) { m.material.uniforms.uTime.value = t; if (d) d.material.uniforms.uTime.value = t; }
      for (const m of airs) { m.material.uniforms.uTime.value = t; if (m.userData.fire) m.material.uniforms.uK.value = 1 / (view.exposure ?? guess); }
      for (const [m, id, side] of covers) { const n = view.naps?.find((q) => q.id === id && q.side === side), k = n ? smooth(n.k) : 0; m.visible = k > 0.02; m.scale.y = Math.max(0.05, k * clamp((n?.len ?? 1.4) * 0.77, 0.7, 1.7)); }
      const out = outside(c); outer?.userData.closed(!Object.values(out).some(Boolean)); // alevin ışığı titrer
      for (const [q, w] of flick) q.intensity = w * (1 + 0.16 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + 0.09 * Math.sin(t * 17.7));
      for (const [g, v] of Object.entries(out)) { if (meshes[g]) meshes[g].visible = !v; if (panes[g]) panes[g].visible = !v; if (washes[g]) washes[g].visible = !v; } for (const [m, d, g] of beams) { m.visible = !out[g]; if (d) d.visible = !out[g]; }
      doors.forEach((d, i) => { d.leaf.visible = d.hall.visible = d.shell.visible = !out[d.side]; d.set(view.doors?.[i] ?? 0); }); // kanadın açısı zaman çizelgesinden gelir (film.js → doorsAt)
      fridges.forEach((d, i) => { d.show(!out[d.side]); d.set(view.doors?.[(S.doors?.length ?? 0) + i] ?? 0); }); // buzdolapları kapılardan sonra sıralanır
      kd.set(src[0] - f[0], src[1] - 1.1, src[2] - f[2]); if (kd.y < 0.4) kd.y = 0.4; kd.normalize(); const x = clamp(f[0], -S.hx + 0.6, S.hx - 0.6), z = clamp(f[2], S.zb + 0.6, S.zf - 0.6), e = bake.at(x, 1.5, z, kd.x, kd.y, kd.z), q = Math.max(...e, 1e-4);
      /* Yönlü dolgu (bkz. worlds.js → fillKey): yumuşak ana ışık kaynağın (pencere, lamba) bulunduğu yanda, kamera ekseninden 29°–52° açıkta ve en çok 34° yukarıda durur. Kamerayla birlikte döner (çekim başına yeniden kurulan geniş ışık); gölge düşürmez, yerdeki gölgeler ana ışığın gerçek yönünde kalır. */
      if (view.fillDir) { const cx = c.x - f[0], cz = c.z - f[2]; if (Math.hypot(cx, cz) > 1e-3) { const ac = Math.atan2(cx, cz), d0 = Math.atan2(kd.x, kd.z) - ac, d = Math.atan2(Math.sin(d0), Math.cos(d0)), a = ac + (d < 0 ? -1 : 1) * clamp(Math.abs(d), 0.5, 0.9), y = Math.min(kd.y, 0.56), h = Math.sqrt(1 - y * y); view.fillDir.set(Math.sin(a) * h, y, Math.cos(a) * h); } }
      lights.key.color.setRGB(e[0] / q, e[1] / q, e[2] / q); lights.key.intensity = q * Math.PI * (T.lamps >= 1 ? 0.55 : 0.85); lights.key.target.position.set(f[0], 0.9, f[2]); lights.key.position.copy(kd).multiplyScalar(11).add(lights.key.target.position); lights.key.target.updateMatrixWorld(); lights.key.updateMatrixWorld();
    },
    dispose() { drop(); rt?.dispose(); atlas.dispose(); },
    stats: { ...bake.stats, mean, guess, vertices: Object.values(meshes).reduce((s, m) => s + m.geometry.attributes.position.count, 0) }, bakeAt: bake.at,
  };
}
void lerp;
