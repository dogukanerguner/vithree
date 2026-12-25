// Pencerenin ardındaki manzara: üç derinlik katmanı (uzak, orta, yakın) tuvale boyanır; cam onları gerçek paralaksla örnekler (interior-mat.js →
// paneMaterial). Renkler gündüz ışığındadır, saat ve hava gölgelendiricide verilir. İkinci doku yanan pencereleri tutar. Saf: tohumdan çizilir.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';

const W = 2048, H = 512;
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
/** Yaprak kümelerinden ağaç: koyu altta, güneş alan üstte. */
function tree(g, R, x, y, r, h, hue = 95, sat = 34, light = 30) {
  g.fillStyle = hsl(28, 22, 24); g.fillRect(x - r * 0.07, y - h + r * 0.6, r * 0.14, h - r * 0.4);
  const cy = y - h; for (let k = 0; k < 3; k++) for (let i = 0; i < 90; i++) { const a = R() * 6.283, q = Math.sqrt(R()), px = x + Math.cos(a) * q * r * (1 - k * 0.06), py = cy + Math.sin(a) * q * r * 0.92 - k * r * 0.10, up = (cy - py) / r, sun = up * 0.6 + (px - x) / r * 0.35; g.fillStyle = hsl(hue + R() * 14 - 7 + sun * -10, sat + R() * 8, light + k * 5 + sun * 13 + R() * 5); g.globalAlpha = 0.75; g.beginPath(); g.ellipse(px, py, r * (0.10 + 0.09 * R()), r * (0.07 + 0.07 * R()), R() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; }
const bush = (g, R, x, y, r, hue = 105) => { for (let i = 0; i < 60; i++) { const a = R() * 3.1416, q = Math.sqrt(R()), py = y - Math.sin(a) * q * r * 0.8; g.fillStyle = hsl(hue + R() * 12, 32, 24 + 20 * (y - py) / r + R() * 6); g.beginPath(); g.ellipse(x + Math.cos(a) * q * r * 1.3, py, r * 0.16, r * 0.12, R() * 3, 0, 7); g.fill(); } };
/** Ev: cephe, çatı, pencereler. L: ışıklı pencere tuvali. */
function house(g, L, R, x, y, w, h, { roof = 0.5, wall = [30 + R() * 25, 28 + R() * 18, 66 + R() * 14], floors = 2, shop = false } = {}) {
  const [a, s, l] = wall, gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, hsl(a, s, l + 5)); gr.addColorStop(1, hsl(a, s, l - 9)); g.fillStyle = gr; g.fillRect(x, y - h, w, h); L.fillStyle = '#000'; L.fillRect(x, y - h, w, h);
  const rh = w * roof * 0.55, rc = [12 + R() * 14, 38, 34 + R() * 8]; g.fillStyle = hsl(...rc); g.beginPath(); g.moveTo(x - w * 0.06, y - h + 2); g.lineTo(x + w * 0.18, y - h - rh); g.lineTo(x + w * 0.82, y - h - rh); g.lineTo(x + w * 1.06, y - h + 2); g.fill(); g.strokeStyle = 'rgba(40,20,14,.22)'; g.lineWidth = 1.5; for (let i = 1; i < 8; i++) { const q = i / 8; g.beginPath(); g.moveTo(x - w * 0.06 * (1 - q) + w * 0.18 * q, y - h - rh * q); g.lineTo(x + w * 1.06 - w * 0.24 * q, y - h - rh * q); g.stroke(); }
  g.fillStyle = hsl(14, 34, 40); g.fillRect(x + w * 0.68, y - h - rh - h * 0.12, w * 0.09, h * 0.2);
  const n = Math.max(2, Math.round(w / 42)), fh = h / floors; for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { const ww = (w / n) * 0.44, wh = fh * 0.52, wx = x + (w / n) * (i + 0.5) - ww / 2, wy = y - fh * (f + 1) + fh * 0.22; if (f === 0 && shop) continue; if (f === 0 && i === Math.floor(n / 2)) { g.fillStyle = hsl(R() * 360, 34, 32); g.fillRect(wx, y - fh * 0.72, ww, fh * 0.72); continue; }
    g.fillStyle = 'rgba(250,246,236,.95)'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); const q = g.createLinearGradient(0, wy, 0, wy + wh); q.addColorStop(0, '#8fb0c6'); q.addColorStop(1, '#4a5f70'); g.fillStyle = q; g.fillRect(wx, wy, ww, wh); g.fillStyle = 'rgba(250,246,236,.95)'; g.fillRect(wx + ww / 2 - 1.2, wy, 2.4, wh); g.fillRect(wx, wy + wh * 0.42, ww, 2.4); if (R() < 0.55) { L.fillStyle = `hsl(${34 + R() * 10} 90% ${52 + R() * 14}%)`; L.fillRect(wx, wy, ww, wh); L.fillStyle = '#000'; L.fillRect(wx + ww / 2 - 1.2, wy, 2.4, wh); } }
  if (shop) { const sh = fh * 0.62; g.fillStyle = hsl(R() * 360, 32, 30); g.fillRect(x + 4, y - fh * 0.86, w - 8, fh * 0.86); g.fillStyle = '#6f8894'; g.fillRect(x + 12, y - sh, w - 24, sh * 0.82); L.fillStyle = 'hsl(38 90% 58%)'; L.fillRect(x + 12, y - sh, w - 24, sh * 0.82); const c = [hsl(R() * 360, 48, 46), '#efe8d8']; for (let i = 0; i < 9; i++) { g.fillStyle = c[i % 2]; g.fillRect(x + (w * i) / 9, y - fh * 0.92, w / 9 + 0.5, fh * 0.22); } }
}
function tower(g, L, R, x, y, w, h, lx = 7) { const c = R(), l = 52 + R() * 26, a = c < 0.4 ? 208 : c < 0.75 ? 30 : 16, s = c < 0.4 ? 14 : 20, gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, hsl(a, s, l + 7)); gr.addColorStop(0.62, hsl(a, s, l)); gr.addColorStop(0.63, hsl(a, s, l - 15)); gr.addColorStop(1, hsl(a, s, l - 19)); g.fillStyle = gr; g.fillRect(x, y - h, w, h); L.fillStyle = '#000'; L.fillRect(x, y - h, w, h); if (R() < 0.5) { g.fillStyle = hsl(a, s, l - 8); g.fillRect(x + w * 0.3, y - h - 14, w * 0.3, 15); }
  const band = R() < 0.4, st = lx * (1.7 + 0.6 * R()); for (let yy = y - h + st * 0.8; yy < y - 4; yy += st) { if (band) { g.fillStyle = 'rgba(70,96,122,.75)'; g.fillRect(x + 2, yy, w - 4, st * 0.5); } for (let xx = x + lx * 0.6; xx < x + w - lx * 0.8; xx += lx * 1.5) { if (!band) { g.fillStyle = `rgba(62,86,110,${0.5 + 0.35 * R()})`; g.fillRect(xx, yy, lx * 0.8, st * 0.55); } if (R() < 0.36) { L.fillStyle = `hsl(${32 + R() * 16} 88% ${40 + R() * 26}%)`; L.fillRect(xx, yy, lx * 0.8, st * 0.55); } } } }

// Her katman: { D: uzaklık, w: dokunun kapladığı en (birim), h: yükseklik (birim), y: tabanı, blur: px, draw(g, L, R) }. px/birim = W / w.
const VIEWS = {
  garden: [
    { D: 90, w: 130, h: 30, y: -1, blur: 2.5, draw(g, L, R) { for (let k = 0; k < 3; k++) { const p = R() * 9; g.fillStyle = hsl(110 - k * 8, 16 + k * 5, 60 - k * 9); g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 16) { const a = (x / W) * 6.2832; g.lineTo(x, H * (0.36 + k * 0.17) - Math.sin(a * 2 + p) * 50 - Math.sin(a * 5 + p * 2) * 18 - Math.sin(a * 17 + p) * 4); } g.lineTo(W, H); g.fill(); } for (let i = 0; i < 40; i++) tree(g, R, R() * W, H - 26 - R() * 40, 20 + R() * 22, 40 + R() * 20, 100, 22, 36); } },
    { D: 30, w: 46, h: 12, y: -0.6, blur: 2, draw(g, L, R) { g.fillStyle = hsl(92, 34, 42); g.fillRect(0, H - 90, W, 90); const hx = 300 + R() * 500; for (let i = 0; i < 9; i++) tree(g, R, 60 + i * 235 + R() * 90, H - 60, 95 + R() * 50, 210 + R() * 70, 88 + R() * 26); house(g, L, R, hx, H - 58, 270, 170, { floors: 2 }); house(g, L, R, hx + 980, H - 58, 230, 150, { floors: 2 }); for (let i = 0; i < 22; i++) bush(g, R, R() * W, H - 44, 34 + R() * 26); } },
    { D: 9.5, w: 17, h: 6.4, y: -0.6, blur: 1.6, draw(g, L, R) { for (let y = H - 86; y < H; y += 3) { g.fillStyle = hsl(90 + R() * 8, 40, 36 + R() * 8); g.fillRect(0, y, W, 4); } const x0 = 250 + R() * 400; tree(g, R, x0, H - 40, 210, 380, 92, 38, 30); for (let x = 0; x < W; x += 46) { g.fillStyle = hsl(34, 22, 74 + R() * 8); g.beginPath(); g.moveTo(x + 6, H - 50); g.lineTo(x + 6, H - 136); g.lineTo(x + 19, H - 150); g.lineTo(x + 32, H - 136); g.lineTo(x + 32, H - 50); g.fill(); } g.fillStyle = hsl(34, 20, 68); g.fillRect(0, H - 122, W, 9); g.fillRect(0, H - 78, W, 9); for (let i = 0; i < 16; i++) { const x = R() * W, r = 36 + R() * 34; bush(g, R, x, H - 34, r); const c = [345, 45, 280, 15][Math.floor(R() * 4)]; for (let j = 0; j < 16; j++) { g.fillStyle = hsl(c, 74, 66); g.beginPath(); g.arc(x + (R() - 0.5) * r * 2, H - 38 - R() * r * 0.75, 5 + R() * 4, 0, 7); g.fill(); } } } },
  ],
  street: [
    { D: 60, w: 90, h: 24, y: -1, blur: 2.5, draw(g, L, R) { for (let x = 0; x < W; x += 120) house(g, L, R, x, H, 100 + R() * 30, 200 + R() * 90, { floors: 4 }); const x = 500 + R() * 800; g.fillStyle = hsl(34, 18, 66); g.fillRect(x, 130, 74, H); g.fillStyle = hsl(200, 14, 38); g.beginPath(); g.moveTo(x - 8, 132); g.lineTo(x + 37, 10); g.lineTo(x + 82, 132); g.fill(); } },
    { D: 17, w: 36, h: 11, y: -0.5, blur: 1.8, draw(g, L, R) { g.fillStyle = '#8a857c'; g.fillRect(0, H - 40, W, 40); for (let x = 0; x < W - 20;) { const w = Math.min(W - x, 230 + R() * 110); house(g, L, R, x + 2, H - 34, W - x - w < 160 ? W - x - 4 : w - 4, 270 + R() * 70, { floors: 3, shop: R() < 0.7, roof: 0.35 }); if (W - x - w < 160) break; x += w; } } },
    { D: 7.5, w: 22, h: 6.6, y: -0.5, blur: 1.6, draw(g, L, R) { for (const x of [330 + R() * 200, 1330 + R() * 260]) tree(g, R, x, H - 30, 120, 330, 92, 36, 32); const x = 960 + R() * 120; g.fillStyle = '#2c3430'; g.fillRect(x, 170, 9, H - 200); g.beginPath(); g.moveTo(x - 20, 130); g.lineTo(x + 29, 130); g.lineTo(x + 20, 178); g.lineTo(x - 11, 178); g.fill(); g.fillStyle = '#efe2b8'; g.fillRect(x - 11, 136, 31, 36); L.fillStyle = 'hsl(40 95% 66%)'; L.fillRect(x - 11, 136, 31, 36); g.fillStyle = '#9a958a'; g.fillRect(0, H - 26, W, 26); } },
  ],
  city: [
    { D: 240, w: 300, h: 84, y: -30, blur: 1.5, draw(g, L, R) { for (let i = 0; i < 54; i++) tower(g, L, R, R() * W, H, 34 + R() * 54, 150 + R() ** 2 * 330, 5); } },
    { D: 110, w: 160, h: 48, y: -26, blur: 1.4, draw(g, L, R) { for (let i = 0; i < 26; i++) tower(g, L, R, R() * W, H, 80 + R() * 80, 170 + R() * 190, 9); } },
    { D: 46, w: 84, h: 26, y: -21, blur: 1.4, draw(g, L, R) { for (let i = 0; i < 12; i++) tower(g, L, R, R() * W - 60, H, 160 + R() * 120, 210 + R() * 170, 17); for (let i = 0; i < 16; i++) tree(g, R, R() * W, H - 4, 30, 44); } },
  ],
};
/** Manzara dokuları: { map, lit, layers: [{ D, w, h, y }] }. */
export function paintView(view, seed) {
  const list = VIEWS[view] ?? VIEWS.garden, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H * 3; return c; }, A = mk(), B = mk(), ga = A.getContext('2d'), gb = B.getContext('2d');
  list.forEach((l, i) => {
    const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = b.width = W; a.height = b.height = H; const g = a.getContext('2d'), L = b.getContext('2d'); l.draw(g, L, mulberry32((seed * 977 + i * 131 + 7) >>> 0));
    ga.save(); ga.beginPath(); ga.rect(0, H * i, W, H); ga.clip(); ga.filter = `blur(${l.blur}px)`; for (const x of [-W, 0, W]) ga.drawImage(a, x, H * i); ga.restore();
    gb.save(); gb.beginPath(); gb.rect(0, H * i, W, H); gb.clip(); gb.filter = `blur(${l.blur}px)`; for (const x of [-W, 0, W]) gb.drawImage(b, x, H * i); gb.restore();
  });
  const T = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = true; return t; };
  return { map: T(A), lit: T(B), layers: list.map(({ D, w, h, y }) => new THREE.Vector4(D, w, h, y)) };
}
