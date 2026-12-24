// Desenler: her yüzeye döşenebilen, tohumla çoğalan kusursuz tekrar eden dokular.
// Dört aile, tek arayüz:
//   make:<ad>   → bu dosyadaki üreteçler (wagara, kilim, truchet, terrazzo, hayvan desenleri…); her tohum başka bir çeşit
//   hero:<ad>   → Hero Patterns (Steve Schoger, CC BY 4.0; paket: lowmess/hero-patterns, MIT)
//   geo:<ad>    → GeoPattern (Brandon Mills, MIT; GitHub'ın geo_pattern'inden); her metin başka bir desen
//   icon:<ad>   → Phosphor Icons (MIT) ile motif döşemesi: 1.500 ikon × 3 kalınlık × dizilim
// createPattern('hero:topography') · createPattern({ use: 'kilim', palette: 'chromotome:saami', seed: 7 }) · createPattern(4821)
import * as THREE from 'three';
import * as hero from 'hero-patterns';
import GeoPattern from 'geopattern';
import { mulberry32 } from 'vithree';
import { palette, rgb, mix, luma, contrast } from './palettes.js';

const ICON_FILES = import.meta.glob('../../node_modules/@phosphor-icons/core/assets/{fill,regular,duotone}/*.svg', { query: '?raw', import: 'default' });
const ICONS = {};
for (const path of Object.keys(ICON_FILES)) {
  const [, weight, file] = path.match(/assets\/([a-z]+)\/(.+)\.svg$/);
  ICONS[weight === 'regular' ? file : `${file.slice(0, -weight.length - 1)}|${weight}`] = ICON_FILES[path];
}
export const ICON_NAMES = Object.keys(ICONS).filter((k) => !k.includes('|'));
export const HERO_NAMES = Object.keys(hero).filter((k) => typeof hero[k] === 'function');
export const GEO_NAMES = ['octogons', 'overlappingCircles', 'plusSigns', 'xes', 'sineWaves', 'hexagons', 'overlappingRings', 'plaid', 'triangles', 'squares', 'concentricCircles', 'diamonds', 'tessellation', 'nestedSquares', 'mosaicSquares', 'chevrons'];

const TAU = Math.PI * 2, R3 = Math.sqrt(3);
const chroma = (c) => { const [r, g, b] = rgb(c); return (Math.max(r, g, b) - Math.min(r, g, b)) / 255; };
const pick = (R, list) => list[Math.floor(R() * list.length)];
const strHash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
// Kenardan taşan şekil karşı kenardan da çizilir: döşeme dikişsiz olur.
function wrap(g, S, x, y, r, draw) {
  for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
    if (x + dx + r < 0 || x + dx - r > S || y + dy + r < 0 || y + dy - r > S) continue;
    g.save(); g.translate(x + dx, y + dy); draw(); g.restore();
  }
}
// Birim hücresi kare olmayan kafesler (üçgen, altıgen): w×h birimlik blok kare tuvale gerilir, en-boy oranı geri bildirilir.
const fit = (g, S, w, h) => { g.scale(S / w, S / h); return w / h; };
const TRI = [[5, 3], [7, 4], [9, 5], [12, 7]]; // n sütun, m çift satır: n ≈ m·√3
const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

// Tuvalde piksel piksel hesaplanan desenler için: fn(u, v) → [r, g, b]
function pixels(g, S, fn) {
  const img = g.createImageData(S, S), d = img.data;
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) { const c = fn(x / S, y / S); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
}
// Periyodik değer gürültüsü: p × p kafeste tekrar eder.
function noise(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const n2 = (x, y, p) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
    const a = h(x0, y0), b = h(x1, y0), c = h(x0, y1), d = h(x1, y1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (u, v, p = 4, oct = 4) => { let s = 0, a = 0.5, t = 0; for (let o = 0; o < oct; o++, p *= 2, a *= 0.5) { s += a * n2(u * p + o * 17, v * p + o * 31, p); t += a; } return s / t; };
  // Periyodik Voronoi: en yakın iki nokta uzaklığı ve en yakın hücrenin kimliği.
  const cells = (u, v, k) => {
    const x = u * k, y = v * k, xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % k) + k) % k, cy = (((yi + j) % k) + k) % k;
      const px = xi + i + 0.15 + 0.7 * h(cx, cy + 91), py = yi + j + 0.15 + 0.7 * h(cx + 57, cy), d = Math.hypot(px - x, py - y);
      if (d < d1) { d2 = d1; d1 = d; id = h(cx + 7, cy + 3); } else if (d < d2) d2 = d;
    }
    return [d1, d2, id];
  };
  return { fbm, cells, n2 };
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ── Üreteçler: (g, S, C, R, o) → en-boy oranı (kare değilse). C.bg: zemin, C.fg: renkler, C.c(i): i. renk.
const MAKERS = {
  dots(g, S, C, R, o) {
    const n = o.n ?? pick(R, [6, 8, 10, 14]), s = S / n, r = s * (o.r ?? 0.16 + R() * 0.22), brick = o.brick ?? R() < 0.6, multi = R() < 0.5;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) wrap(g, S, (i + 0.5 + (brick && j % 2 ? 0.5 : 0)) * s, (j + 0.5) * s, r, () => { g.fillStyle = C.c(multi ? Math.floor(R() * 9) : 0); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); });
  },
  rings(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 5, 6, 8]), s = S / n, k = pick(R, [2, 3, 4]);
    g.lineWidth = s * 0.5 / k * 0.5;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let q = k; q > 0; q--) { g.strokeStyle = C.c(q - 1 + (i + j) % 2); g.beginPath(); g.arc((i + 0.5) * s, (j + 0.5) * s, (s * 0.46 * q) / k - g.lineWidth / 2, 0, TAU); g.stroke(); }
  },
  stripes(g, S, C, R, o) {
    const n = o.n ?? pick(R, [3, 4, 6, 8]), P = S / n, angle = o.angle ?? pick(R, [0, 90, 45, 135, 45]), bands = [];
    for (let x = 0, k = 0; x < 1; k++) { const w = Math.min(1 - x, pick(R, [0.08, 0.14, 0.2, 0.3, 0.5])); if (k % 2) bands.push([x, x + w, C.c(k >> 1)]); x += w; }
    g.save();
    if (angle === 135) { g.translate(S, 0); g.scale(-1, 1); }
    if (angle === 90) { g.translate(S, 0); g.rotate(Math.PI / 2); }
    for (let p = -n; p < 2 * n; p++) for (const [a, b, col] of bands) {
      g.fillStyle = col;
      if (angle === 0 || angle === 90) g.fillRect((p + a) * P, 0, (b - a) * P, S);
      else { poly(g, [[(p + a) * P, 0], [(p + b) * P, 0], [(p + b) * P - S, S], [(p + a) * P - S, S]]); g.fill(); }
    }
    g.restore();
  },
  checker(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 6, 8, 12]), s = S / n, dot = R() < 0.35;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if ((i + j) % 2) { g.fillStyle = C.c(0); g.fillRect(i * s, j * s, s + 0.5, s + 0.5); }
      if (dot) { g.fillStyle = (i + j) % 2 ? C.bg : C.c(1); g.beginPath(); g.arc((i + 0.5) * s, (j + 0.5) * s, s * 0.16, 0, TAU); g.fill(); }
    }
  },
  gingham(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 6, 8, 10]), s = S / n;
    g.globalAlpha = 0.5; g.fillStyle = C.c(0);
    for (let i = 0; i < n; i += 2) { g.fillRect(i * s, 0, s, S); g.fillRect(0, i * s, S, s); }
    g.globalAlpha = 1;
  },
  tartan(g, S, C, R, o) {
    const n = o.n ?? pick(R, [2, 3, 4]), P = S / n, half = [];
    for (let x = 0; x < 0.5;) { const w = Math.min(0.5 - x, pick(R, [0.02, 0.04, 0.08, 0.12, 0.18])); half.push([x, w, C.c(Math.floor(R() * 4)), R() < 0.7]); x += w; }
    const sett = [...half, ...half.map(([x, w, c, on]) => [1 - x - w, w, c, on])]; // ayna simetrisi: gerçek tartan gibi
    for (const dir of [0, 1]) {
      g.save(); if (dir) { g.translate(S, 0); g.rotate(Math.PI / 2); }
      g.globalAlpha = 0.55;
      for (let p = 0; p < n; p++) for (const [x, w, c, on] of sett) if (on) { g.fillStyle = c; g.fillRect((p + x) * P, 0, w * P + 0.5, S); }
      g.restore();
    }
  },
  chevron(g, S, C, R, o) {
    const n = o.n ?? pick(R, [3, 4, 6]), m = o.rows ?? pick(R, [4, 6, 8]), w = S / n / 2, h = S / m, amp = w * (0.5 + R() * 0.6), k = pick(R, [1, 2, 3]);
    for (let j = -1; j <= m; j++) {
      const pts = [], back = [];
      for (let i = 0; i <= 2 * n; i++) { const y = j * h + (i % 2 ? amp : 0); pts.push([i * w, y]); back.unshift([i * w, y + h * 0.5]); }
      g.fillStyle = C.c(((j % k) + k) % k); poly(g, [...pts, ...back]); g.fill();
    }
  },
  herringbone(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 6, 8]), w = S / n, m = n * pick(R, [1, 2]), h = S / m, tones = pick(R, [1, 2, 3]);
    g.lineWidth = Math.max(2, w * 0.035); g.strokeStyle = C.bg;
    for (let i = 0; i < n; i++) for (let j = -3; j <= m + 2; j++) {
      const s = i % 2 ? -1 : 1, x0 = i * w, y = j * h + (s < 0 ? w : 0);
      g.fillStyle = C.c(((j + i) % tones + tones) % tones);
      poly(g, [[x0, y], [x0 + w, y + s * w], [x0 + w, y + s * w + h], [x0, y + h]]); g.fill(); g.stroke();
    }
  },
  scales(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 5, 6, 8]), s = S / n, rings = o.rings ?? pick(R, [1, 1, 2, 3, 4]), tones = pick(R, [1, 2, 3]);
    g.lineWidth = Math.max(2, s * 0.03);
    for (let j = -1; j <= 2 * n; j++) for (let i = -1; i <= n; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * s + s / 2, y = (j * s) / 2;
      for (let q = rings; q > 0; q--) {
        g.fillStyle = q % 2 ? C.c(((j % tones) + tones) % tones) : C.bg; g.strokeStyle = rings > 1 ? C.c(0) : C.bg;
        g.beginPath(); g.arc(x, y, (s / 2) * (q / rings), 0, TAU); g.fill(); g.stroke();
      }
    }
  },
  // Asanoha: kenevir yaprağı; üçgen kafeste yıldızlar.
  asanoha(g, S, C, R, o) {
    const [n, m] = o.grid ?? pick(R, TRI.slice(0, 3)), a = fit(g, S, n, m * R3);
    g.lineWidth = 0.035; g.strokeStyle = C.c(0); g.lineCap = 'round';
    for (let j = -1; j <= 2 * m; j++) for (let i = -1; i <= n; i++) {
      const x = i + (j % 2 ? 0.5 : 0), y = (j * R3) / 2;
      for (const up of [1, -1]) {
        const A = [x, y], B = [x + 1, y], T = [x + 0.5, y + (up * R3) / 2], c = [x + 0.5, y + (up * R3) / 6];
        g.beginPath(); for (const [p, q] of [[A, B], [B, T], [T, A], [A, c], [B, c], [T, c]]) { g.moveTo(...p); g.lineTo(...q); } g.stroke();
      }
    }
    return a;
  },
  // Shippo: yedi hazine; kesişen daireler.
  shippo(g, S, C, R, o) {
    const n = o.n ?? pick(R, [3, 4, 5, 6]), s = S / n, r = s / Math.SQRT2 * (0.98 + R() * 0.04);
    g.fillStyle = C.c(0); g.beginPath();
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) for (const h of [0, 0.5]) { const x = (i + h) * s, y = (j + h) * s; g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
    g.fill('evenodd');
    g.fillStyle = C.c(1);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { g.beginPath(); g.arc(i * s, j * s, s * 0.06, 0, TAU); g.fill(); }
  },
  // Uroko: pul; dönüşümlü üçgenler.
  triangles(g, S, C, R, o) {
    const [n, m] = o.grid ?? pick(R, TRI), a = fit(g, S, n, m * R3), mode = pick(R, ['uroko', 'random', 'rows']);
    for (let j = -1; j <= 2 * m; j++) for (let i = -1; i <= n; i++) {
      const x = i + (j % 2 ? 0.5 : 0), y = (j * R3) / 2;
      for (const up of [1, -1]) {
        if (mode === 'uroko' && up < 0) continue;
        g.fillStyle = mode === 'random' ? (R() < 0.3 ? C.bg : C.c(Math.floor(R() * 8))) : C.c(mode === 'rows' ? j + (up > 0) : 0);
        poly(g, [[x, y], [x + 1, y], [x + 0.5, y + (up * R3) / 2]]); g.fill();
      }
    }
    return a;
  },
  // Truchet: her karoda rastgele yönlü çeyrek yaylar; kesintisiz yollar oluşur.
  truchet(g, S, C, R, o) {
    const n = o.n ?? pick(R, [6, 8, 10, 12]), s = S / n, lw = s * (0.14 + R() * 0.3), two = R() < 0.4;
    g.lineWidth = lw; g.lineCap = 'butt';
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * s, y = j * s, f = R() < 0.5;
      for (const pass of two ? [1, 0] : [0]) {
        g.strokeStyle = pass ? C.c(1) : C.c(0); g.lineWidth = pass ? lw * 1.7 : lw;
        g.beginPath(); if (f) { g.arc(x, y, s / 2, 0, Math.PI / 2); g.moveTo(x + s / 2, y + s); g.arc(x + s, y + s, s / 2, Math.PI, Math.PI * 1.5); } else { g.arc(x + s, y, s / 2, Math.PI / 2, Math.PI); g.moveTo(x + s / 2, y + s); g.arc(x, y + s, s / 2, 0, -Math.PI / 2, true); } g.stroke();
      }
    }
  },
  // 10 PRINT: rastgele köşegenlerden labirent.
  maze(g, S, C, R, o) {
    const n = o.n ?? pick(R, [8, 12, 16]), s = S / n, bias = 0.35 + R() * 0.3;
    g.lineWidth = s * (0.12 + R() * 0.16); g.lineCap = 'square'; g.strokeStyle = C.c(0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const f = R() < bias; g.beginPath(); g.moveTo(i * s, (j + (f ? 0 : 1)) * s); g.lineTo((i + 1) * s, (j + (f ? 1 : 0)) * s); g.stroke(); }
  },
  // Bauhaus: karolara oturan çeyrek daireler ve yarım kareler.
  bauhaus(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 5, 6, 8]), s = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * s, y = j * s, k = Math.floor(R() * 4), cx = x + (k % 2) * s, cy = y + (k >> 1) * s;
      g.fillStyle = R() < 0.35 ? C.bg : C.c(Math.floor(R() * 8)); g.fillRect(x, y, s + 0.5, s + 0.5);
      g.save(); g.beginPath(); g.rect(x, y, s, s); g.clip();
      g.fillStyle = C.c(Math.floor(R() * 8)); g.beginPath(); g.arc(cx, cy, s, 0, TAU); g.fill();
      if (R() < 0.45) { g.fillStyle = R() < 0.5 ? C.bg : C.c(Math.floor(R() * 8)); g.beginPath(); g.arc(cx, cy, s * 0.5, 0, TAU); g.fill(); }
      g.restore();
    }
  },
  // Yorgan: her karo başka bir motif.
  quilt(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 5, 6, 8]), s = S / n, col = () => C.c(Math.floor(R() * 8));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      g.save(); g.translate(i * s + s / 2, j * s + s / 2); g.rotate((Math.floor(R() * 4) * Math.PI) / 2); g.translate(-s / 2, -s / 2);
      g.beginPath(); g.rect(0, 0, s, s); g.clip();
      g.fillStyle = R() < 0.5 ? C.bg : col(); g.fillRect(0, 0, s, s); g.fillStyle = col();
      const k = Math.floor(R() * 7);
      if (k === 0) { poly(g, [[0, 0], [s, 0], [0, s]]); g.fill(); }
      else if (k === 1) { g.beginPath(); g.arc(0, 0, s, 0, TAU); g.fill(); }
      else if (k === 2) { g.beginPath(); g.arc(s / 2, s / 2, s * 0.34, 0, TAU); g.fill(); }
      else if (k === 3) for (let q = 0; q < 4; q += 2) g.fillRect((q * s) / 4, 0, s / 4, s);
      else if (k === 4) { g.fillRect(s * 0.2, s * 0.2, s * 0.6, s * 0.6); g.fillStyle = col(); g.fillRect(s * 0.38, s * 0.38, s * 0.24, s * 0.24); }
      else if (k === 5) { g.fillRect(0, 0, s / 2, s / 2); g.fillRect(s / 2, s / 2, s / 2, s / 2); }
      else { g.beginPath(); g.arc(s / 2, 0, s / 2, 0, TAU); g.fill(); g.fillStyle = col(); g.beginPath(); g.arc(s / 2, s, s / 2, 0, TAU); g.fill(); }
      g.restore();
    }
  },
  // Memphis: 80'lerin saçılmış şekilleri.
  memphis(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 5, 6]), s = S / n;
    g.lineCap = g.lineJoin = 'round';
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const r = s * (0.18 + R() * 0.16), col = C.c(Math.floor(R() * 8)), k = Math.floor(R() * 7), rot = R() * TAU;
      wrap(g, S, (i + 0.2 + R() * 0.6) * s, (j + 0.2 + R() * 0.6) * s, r * 1.6, () => {
        g.rotate(rot); g.fillStyle = g.strokeStyle = col; g.lineWidth = r * 0.22;
        if (k === 0) { g.beginPath(); g.arc(0, 0, r * 0.6, 0, TAU); g.fill(); }
        else if (k === 1) { g.beginPath(); g.arc(0, 0, r * 0.7, 0, TAU); g.stroke(); }
        else if (k === 2) { poly(g, [[0, -r], [r * 0.9, r * 0.6], [-r * 0.9, r * 0.6]]); g.stroke(); }
        else if (k === 3) { g.beginPath(); for (let q = 0; q <= 6; q++) g.lineTo((q - 3) * r * 0.42, q % 2 ? r * 0.3 : -r * 0.3); g.stroke(); }
        else if (k === 4) { g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(0, -r); g.lineTo(0, r); g.stroke(); }
        else if (k === 5) { g.beginPath(); for (let q = 0; q <= 24; q++) g.lineTo((q / 12 - 1) * r * 1.3, Math.sin(q * 0.8) * r * 0.3); g.stroke(); }
        else g.fillRect(-r * 0.7, -r * 0.35, r * 1.4, r * 0.7);
      });
    }
  },
  // Terrazzo: harç içinde taş kırıkları.
  terrazzo(g, S, C, R, o) {
    const n = o.n ?? pick(R, [6, 8, 10, 12]), s = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (R() < 0.18) continue;
      const r = s * (0.14 + R() * R() * 0.42), k = 4 + Math.floor(R() * 4), a0 = R() * TAU, pts = [], col = C.c(Math.floor(R() * 8));
      for (let q = 0; q < k; q++) { const a = a0 + ((q + R() * 0.6) / k) * TAU, rr = r * (0.6 + R() * 0.5); pts.push([Math.cos(a) * rr, Math.sin(a) * rr * (0.6 + 0.4 * R())]); }
      wrap(g, S, (i + R()) * s, (j + R()) * s, r * 1.2, () => { g.fillStyle = col; poly(g, pts); g.fill(); });
    }
  },
  confetti(g, S, C, R, o) {
    const n = o.n ?? pick(R, [8, 10, 14]), s = S / n, long = 0.25 + R() * 0.3;
    g.lineCap = 'round';
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = R() * TAU, l = s * long * (0.6 + R() * 0.6), col = C.c(Math.floor(R() * 8)), lw = s * (0.08 + R() * 0.1);
      wrap(g, S, (i + R()) * s, (j + R()) * s, l + lw, () => { g.rotate(a); g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); });
    }
  },
  honeycomb(g, S, C, R, o) {
    const [n, m] = o.grid ?? pick(R, [[4, 2], [5, 3], [7, 4]]), a = fit(g, S, n * R3, 3 * m), gap = 0.04 + R() * 0.1, mode = pick(R, ['random', 'line', 'solid']);
    g.lineWidth = 0.07; g.strokeStyle = C.c(0); g.lineJoin = 'round';
    for (let j = -1; j <= 2 * m; j++) for (let i = -1; i <= n; i++) {
      const cx = (i + (j % 2 ? 0.5 : 0)) * R3, cy = j * 1.5, pts = [];
      for (let q = 0; q < 6; q++) { const t = (q / 6) * TAU + Math.PI / 6; pts.push([cx + Math.cos(t) * (1 - gap), cy + Math.sin(t) * (1 - gap)]); }
      poly(g, pts);
      if (mode === 'line') g.stroke(); else { g.fillStyle = mode === 'solid' ? C.c(0) : C.c(Math.floor(R() * 8)); g.fill(); }
    }
    return a;
  },
  // Küpler: altıgenin üç eşkenar dörtgeni; üç tonla derinlik yanılsaması.
  cubes(g, S, C, R, o) {
    const [n, m] = o.grid ?? pick(R, [[4, 2], [5, 3], [7, 4]]), a = fit(g, S, n * R3, 3 * m);
    for (let j = -1; j <= 2 * m; j++) for (let i = -1; i <= n; i++) {
      const cx = (i + (j % 2 ? 0.5 : 0)) * R3, cy = j * 1.5, P = (q) => [cx + Math.cos((q / 6) * TAU + Math.PI / 6) * 1.005, cy + Math.sin((q / 6) * TAU + Math.PI / 6) * 1.005];
      [[P(3), P(4), P(5), [cx, cy]], [P(5), P(0), P(1), [cx, cy]], [P(1), P(2), P(3), [cx, cy]]].forEach((f, k) => { g.fillStyle = k === 2 ? C.bg : C.c(k); poly(g, f); g.fill(); });
    }
    return a;
  },
  // Sekiz köşeli yıldız: İslam geometrisinin temel karosu.
  stars(g, S, C, R, o) {
    const n = o.n ?? pick(R, [3, 4, 5, 6]), s = S / n, r = s * 0.5, inner = r * (0.38 + R() * 0.14), pts = 8, line = R() < 0.4;
    g.lineWidth = s * 0.03; g.lineJoin = 'miter';
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const cx = i * s, cy = j * s, st = [];
      for (let q = 0; q < pts * 2; q++) { const a = (q / (pts * 2)) * TAU, rr = q % 2 ? inner / Math.cos(Math.PI / 8) * 0.92 : r; st.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      poly(g, st); g.fillStyle = C.c(0); g.strokeStyle = C.c(0); line ? g.stroke() : g.fill();
      g.fillStyle = C.c(1); g.beginPath(); g.arc(cx, cy, inner * 0.45, 0, TAU); g.fill();
      const d = s * 0.2; poly(g, [[cx + s / 2, cy + s / 2 - d], [cx + s / 2 + d, cy + s / 2], [cx + s / 2, cy + s / 2 + d], [cx + s / 2 - d, cy + s / 2]]); g.fillStyle = C.c(2); g.fill();
    }
  },
  argyle(g, S, C, R, o) {
    const n = o.n ?? pick(R, [3, 4, 5]), m = o.rows ?? Math.max(2, Math.round(n * 0.6)), w = S / n, h = S / m;
    for (let j = -1; j <= m; j++) for (let i = -1; i <= n; i++) for (const k of [0, 1]) {
      const cx = (i + k * 0.5 + 0.5) * w, cy = (j + k * 0.5 + 0.5) * h;
      if (k) { g.fillStyle = C.c((i + j) % 2 ? 0 : 1); poly(g, [[cx, cy - h / 2], [cx + w / 2, cy], [cx, cy + h / 2], [cx - w / 2, cy]]); g.fill(); }
    }
    g.strokeStyle = C.c(2); g.lineWidth = Math.max(2, w * 0.018); g.setLineDash([w * 0.05, w * 0.05]);
    for (let i = -n; i <= 2 * n; i++) for (const s of [1, -1]) { g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w + s * m * w, S); g.stroke(); }
    g.setLineDash([]);
  },
  bricks(g, S, C, R, o) {
    const m = o.rows ?? pick(R, [6, 8, 10, 12]), h = S / m, n = Math.max(2, Math.round(m / pick(R, [2, 2.5, 3]))), w = S / n, gap = h * (0.06 + R() * 0.1), round = R() < 0.4 ? h * 0.2 : 0;
    for (let j = 0; j < m; j++) for (let i = -1; i <= n; i++) {
      g.fillStyle = C.c(R() < 0.75 ? 0 : 1 + Math.floor(R() * 3));
      g.beginPath(); g.roundRect((i + (j % 2 ? 0.5 : 0)) * w + gap / 2, j * h + gap / 2, w - gap, h - gap, round); g.fill();
    }
  },
  basket(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 6, 8]), s = S / n, k = pick(R, [2, 3, 4]), gap = s * 0.06;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let q = 0; q < k; q++) {
      g.fillStyle = C.c((i + j) % 2);
      const t = (q * s) / k;
      if ((i + j) % 2) g.fillRect(i * s + gap, j * s + t + gap / 2, s - 2 * gap, s / k - gap); else g.fillRect(i * s + t + gap / 2, j * s + gap, s / k - gap, s - 2 * gap);
    }
  },
  waves(g, S, C, R, o) {
    const m = o.rows ?? pick(R, [5, 6, 8, 12]), n = o.n ?? pick(R, [1, 2, 3, 4]), h = S / m, amp = h * (0.25 + R() * 0.7), fill = R() < 0.5, k = pick(R, [2, 3, 4]);
    g.lineWidth = h * (0.12 + R() * 0.2); g.lineCap = 'round';
    for (let j = -2; j <= m + 1; j++) {
      g.beginPath();
      for (let x = 0; x <= S; x += 4) g.lineTo(x, (j + 0.5) * h + Math.sin((x / S) * n * TAU + (j % 2) * Math.PI * (fill ? 0 : 1)) * amp);
      if (fill) { g.lineTo(S, (j + 3) * h + amp); g.lineTo(0, (j + 3) * h + amp); g.fillStyle = C.c(((j % k) + k) % k); g.fill(); } else { g.strokeStyle = C.c(((j % k) + k) % k); g.stroke(); }
    }
  },
  // Kilim: basamaklı baklavalar.
  kilim(g, S, C, R, o) {
    const n = o.n ?? pick(R, [2, 3, 4]), P = pick(R, [12, 16, 20]), N = n * P, s = S / N, bands = pick(R, [2, 3, 4]), stepH = pick(R, [1, 2]), half = R() < 0.6;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const yy = Math.floor(y / stepH) * stepH;
      const d = (cx, cy) => Math.abs(((x - cx) % P + P + P / 2) % P - P / 2) + Math.abs(((yy - cy) % P + P + P / 2) % P - P / 2);
      const k = Math.floor(Math.min(d(0, 0), half ? d(P / 2, P / 2) : 99) / (P / 2 / bands / (half ? 1.6 : 1)));
      g.fillStyle = k === 0 ? C.c(1) : k % 2 ? C.c(0) : k % 4 === 2 ? C.bg : C.c(2);
      g.fillRect(x * s, y * s, s + 0.5, s + 0.5);
    }
  },
  plus(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 6, 8, 10]), s = S / n, l = s * (0.18 + R() * 0.14), lw = l * (0.3 + R() * 0.5), rot = pick(R, [0, 0, Math.PI / 4]);
    g.lineCap = pick(R, ['round', 'butt']);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) wrap(g, S, (i + 0.5 + (j % 2 ? 0.5 : 0)) * s, (j + 0.5) * s, l * 1.6, () => { g.rotate(rot); g.strokeStyle = C.c((i + j) % 3 === 0 ? 1 : 0); g.lineWidth = lw; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.moveTo(0, -l); g.lineTo(0, l); g.stroke(); });
  },
  petals(g, S, C, R, o) {
    const n = o.n ?? pick(R, [3, 4, 5, 6]), s = S / n, k = pick(R, [4, 5, 6, 8]), r = s * (0.3 + R() * 0.12), fat = 0.3 + R() * 0.35, brick = R() < 0.6;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const col = C.c((i + j * 2) % 3), rot = R() * TAU;
      wrap(g, S, (i + 0.5 + (brick && j % 2 ? 0.5 : 0)) * s, (j + 0.5) * s, r * 1.1, () => {
        g.rotate(rot); g.fillStyle = col;
        for (let q = 0; q < k; q++) { g.rotate(TAU / k); g.beginPath(); g.ellipse(r * 0.55, 0, r * 0.5, r * 0.5 * fat, 0, 0, TAU); g.fill(); }
        g.fillStyle = C.c(3); g.beginPath(); g.arc(0, 0, r * 0.2, 0, TAU); g.fill();
      });
    }
  },
  hatch(g, S, C, R, o) {
    const n = o.n ?? pick(R, [200, 400, 700]), base = R() * Math.PI, cross = R() < 0.5;
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const a = base + (cross && i % 2 ? Math.PI / 2 : 0) + (R() - 0.5) * 0.25, l = S * (0.03 + R() * 0.05), col = C.c(Math.floor(R() * 3)), lw = 2 + R() * 3;
      wrap(g, S, R() * S, R() * S, l, () => { g.rotate(a); g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); });
    }
  },
  grid(g, S, C, R, o) {
    const n = o.n ?? pick(R, [4, 5, 6, 8]), s = S / n, minor = pick(R, [1, 2, 4, 5]), iso = R() < 0.25;
    for (let i = 0; i < n * minor; i++) {
      const major = i % minor === 0, p = (i * s) / minor;
      g.strokeStyle = C.c(major ? 0 : 1); g.lineWidth = major ? Math.max(3, s * 0.03) : Math.max(1.5, s * 0.012);
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.moveTo(0, p); g.lineTo(S, p); if (iso) { g.moveTo(p, 0); g.lineTo(p - S, S); g.moveTo(p + S, 0); g.lineTo(p, S); } g.stroke();
    }
  },
  // ── Gürültüden hesaplananlar
  contour(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), k = o.n ?? pick(R, [8, 12, 18]), p = pick(R, [2, 3, 4]), bg = rgb(C.bg), fg = rgb(C.c(0)), f2 = rgb(C.c(1)), w = 0.07 + R() * 0.1, fills = R() < 0.4;
    pixels(g, S, (u, v) => { const h = N.fbm(u, v, p, 4) * k, f = h - Math.floor(h), line = 1 - step(w * 0.5, w, Math.min(f, 1 - f) * 2); return lerp3(fills ? lerp3(bg, f2, (Math.floor(h) % 3) / 3 * 0.5) : bg, fg, line); });
  },
  cells(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), k = o.n ?? pick(R, [5, 7, 9, 12]), bg = rgb(C.bg), cols = C.fg.map(rgb), w = 0.04 + R() * 0.1;
    pixels(g, S, (u, v) => { const [d1, d2, id] = N.cells(u, v, k); return lerp3(bg, cols[Math.floor(id * cols.length * 0.999)], step(w * 0.6, w, d2 - d1)); });
  },
  giraffe(g, S, C, R, o) { return MAKERS.cells(g, S, { ...C, fg: [C.c(0)] }, R, { n: o.n ?? pick(R, [4, 5, 6]) }); },
  camo(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), p = o.n ?? pick(R, [2, 3, 4]), bg = rgb(C.bg), cols = [0, 1, 2].map((i) => rgb(C.c(i)));
    pixels(g, S, (u, v) => { let c = bg; cols.forEach((col, i) => { if (N.fbm(u + i * 0.37, v + i * 0.61, p, 3) > 0.54 + i * 0.015) c = col; }); return c; });
  },
  cow(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), p = o.n ?? pick(R, [2, 3]), bg = rgb(C.bg), fg = rgb(C.c(0));
    pixels(g, S, (u, v) => lerp3(bg, fg, step(0.52, 0.53, N.fbm(u, v, p, 2))));
  },
  zebra(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), n = o.n ?? pick(R, [6, 8, 12]), warp = 1.5 + R() * 3, bg = rgb(C.bg), fg = rgb(C.c(0));
    pixels(g, S, (u, v) => lerp3(bg, fg, step(-0.08, 0.08, Math.sin(u * n * TAU + (N.fbm(u, v, 2, 3) - 0.5) * warp * TAU) + (N.fbm(v, u, 3, 2) - 0.5) * 0.8)));
  },
  leopard(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), k = o.n ?? pick(R, [6, 8, 10]), bg = rgb(C.bg), spot = rgb(C.c(0)), core = rgb(C.c(1));
    pixels(g, S, (u, v) => {
      const wu = u + (N.fbm(u, v, 6, 2) - 0.5) * 0.04, wv = v + (N.fbm(v, u, 6, 2) - 0.5) * 0.04, [d1, , id] = N.cells(wu, wv, k), r = 0.2 + id * 0.16, gapN = N.fbm(u, v, k * 2, 2);
      return lerp3(lerp3(bg, core, step(r, r - 0.05, d1) * 0.8), spot, step(r - 0.03, r + 0.02, d1) * step(r + 0.16, r + 0.11, d1) * step(0.38, 0.44, gapN));
    });
  },
  marble(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), n = o.n ?? pick(R, [2, 3, 4]), warp = 2 + R() * 4, bg = rgb(C.bg), a = rgb(C.c(0)), b = rgb(C.c(1));
    pixels(g, S, (u, v) => { const t = Math.abs(Math.sin((u + v) * n * Math.PI + (N.fbm(u, v, 3, 5) - 0.5) * warp * TAU)); return lerp3(lerp3(a, b, N.fbm(u, v, 2, 2)), bg, step(0.0, 0.35, t)); });
  },
  wood(g, S, C, R, o) {
    const N = noise(Math.floor(R() * 1e6)), n = o.n ?? pick(R, [10, 16, 24]), bg = rgb(C.bg), fg = rgb(C.c(0));
    pixels(g, S, (u, v) => { const t = (u * n + (N.fbm(u, v * 0.25 + 0.3, 2, 3) - 0.5) * 6 + N.fbm(u, v, 8, 2) * 0.6) % 1; return lerp3(bg, fg, step(0.55, 1.0, (t + 1) % 1) * 0.7 + N.fbm(u * 3, v, 16, 1) * 0.15); });
  },
};
// Seigaiha: Japon dalga deseni; zemin üstünde iç içe yaylar.
MAKERS.seigaiha = (g, S, C, R, o) => {
  const n = o.n ?? pick(R, [4, 5, 6]), s = S / n, rings = o.rings ?? pick(R, [3, 4, 5]);
  for (let j = -1; j <= 2 * n; j++) for (let i = -1; i <= n; i++) {
    const x = (i + (j % 2 ? 0.5 : 0)) * s + s / 2, y = (j * s) / 2;
    for (let q = rings * 2; q > 0; q--) { g.fillStyle = q % 2 ? C.bg : C.c(0); g.beginPath(); g.arc(x, y, (s / 2) * (q / (rings * 2)) * 1.02, 0, TAU); g.fill(); }
  }
};
export const MAKER_NAMES = Object.keys(MAKERS);
export const PATTERN_FAMILIES = { make: MAKER_NAMES, hero: HERO_NAMES, geo: GEO_NAMES, icon: ICON_NAMES };

// ── SVG aileleri: karo, tuvale tam sayıda sığacak biçimde döşenir.
const pending = new Set();
/** Eşzamansız çizilen desenlerin (SVG, ikon) tamamlanmasını bekler. film() ve promo() bunu kendiliğinden yapar. */
export const patternsReady = () => Promise.all([...pending]);
const track = (p) => { pending.add(p); p.finally(() => pending.delete(p)); return p; };
const svgImage = (svg) => new Promise((ok, fail) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => fail(new Error('Pattern: SVG could not be decoded')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
const svgSize = (svg) => { const head = svg.slice(0, svg.indexOf('>')); return [+(head.match(/\swidth="([\d.]+)/)?.[1] ?? 100), +(head.match(/\sheight="([\d.]+)/)?.[1] ?? 100)]; };
function tileSvg(g, S, svg, across) {
  const [w, h] = svgSize(svg), n = Math.max(1, Math.round(across ?? 340 / w)), m = Math.max(1, Math.round((n * w) / h));
  const draw = svgImage(svg).then((img) => { for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) g.drawImage(img, (i * S) / n, (j * S) / m, S / n + 0.5, S / m + 0.5); });
  return { aspect: (n * w) / (m * h), draw };
}

// Belirtim çözümü: 'aile:ad', yalın ad, sayı (tohum) ya da nesne.
function resolve(spec, defaults = {}) {
  let o = spec && typeof spec === 'object' && !Array.isArray(spec) ? { ...spec } : { use: spec };
  o = { ...defaults, ...o };
  let use = o.use ?? o.seed ?? 0;
  if (typeof use === 'number' || /^\d+$/.test(use) || String(use).startsWith('random')) {
    // Tohumdan her şeyi seç: aile, desen, palet.
    const seed = typeof use === 'number' || /^\d+$/.test(use) ? +use : strHash(use), R = mulberry32(seed * 2654435761 + 97), f = R();
    use = f < 0.56 ? `make:${pick(R, MAKER_NAMES)}` : f < 0.76 ? `hero:${pick(R, HERO_NAMES)}` : f < 0.86 ? `geo:${pick(R, GEO_NAMES)}` : `icon:${pick(R, ICON_NAMES)}`;
    o.seed ??= seed;
    if (!o.colors && o.palette == null) o.palette = Math.floor(R() * 1e6);
  }
  let [family, ...rest] = String(use).split(':'), name = rest.join(':');
  if (!rest.length) {
    name = family;
    family = MAKERS[name] ? 'make' : HERO_NAMES.includes(name) ? 'hero' : GEO_NAMES.includes(name) ? 'geo' : name.split(',').every((k) => ICONS[k.trim()]) ? 'icon' : null;
    if (!family) throw new Error(`Unknown pattern "${name}" (generators: ${MAKER_NAMES.join(', ')}; or "hero:<name>", "geo:<name>", "icon:<phosphor-icon>", or a number)`);
  }
  const lists = { make: MAKER_NAMES, hero: HERO_NAMES, geo: GEO_NAMES };
  if (!lists[family] && family !== 'icon') throw new Error(`Unknown pattern family "${family}" (known: make, hero, geo, icon)`);
  if (lists[family] && !lists[family].includes(name)) throw new Error(`Unknown pattern "${family}:${name}" (known: ${lists[family].join(', ')})`);
  if (family === 'icon') for (const k of name.split(',')) if (!ICONS[k.trim()]) throw new Error(`Unknown icon "${k.trim()}" (any Phosphor icon name, e.g. star, heart, leaf, lightning, paw-print)`);
  return { ...o, family, name, seed: typeof o.seed === 'number' ? o.seed : strHash(o.seed ?? `${family}:${name}`) };
}

/**
 * Döşenebilir desen dokusu.
 * spec: 'kilim' · 'hero:topography' · 'geo:hexagons' · 'icon:star,heart' · 4821 (tohum) ·
 *       { use, seed, colors: [zemin, renk…], palette, contrast: 0…1, n, scale, weight, layout, rotate }
 * Dönen: { texture, use(repeatX, repeatY), aspect, colors: { bg, fg }, id, ready }
 */
export function createPattern(spec, defaults) {
  const o = resolve(spec, defaults), S = o.size ?? 1024, R = mulberry32(o.seed * 2246822519 + 3);
  const pal = o.colors ? palette(o.colors) : palette(o.palette ?? Math.floor(mulberry32(o.seed + 11)() * 1e6));
  let fg = pal.colors.length ? pal.colors : [pal.ink];
  const bg = o.background ?? pal.background;
  if (o.colors) fg = o.colors.slice(1).length ? o.colors.slice(1) : fg; // elle verilen renkler sırasıyla kullanılır
  else {
    // Paletten gelen ilk renk zeminden seçilebilmeli; hiçbiri seçilemiyorsa mürekkep öne geçer.
    const k = fg.findIndex((c) => contrast(c, bg) >= 1.7);
    fg = k < 0 ? [pal.ink, ...fg] : [fg[k], ...fg.filter((_, i) => i !== k)];
  }
  if (o.contrast != null) fg = fg.map((c) => mix(bg, c, o.contrast));  // 0: zemine erir, 1: tam renk
  const C = { bg, fg, c: (i) => fg[((i % fg.length) + fg.length) % fg.length] };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  let aspect = 1, ready = Promise.resolve();
  if (o.family === 'make') { g.save(); aspect = MAKERS[o.name](g, S, C, R, o) ?? 1; g.restore(); }
  else if (o.family === 'hero') {
    const svg = decodeURIComponent(hero[o.name](C.c(0), o.opacity ?? 1).replace(/^url\(['"]?/, '').replace(/['"]?\)$/, '').replace(/^data:image\/svg\+xml,/, ''));
    const t = tileSvg(g, S, svg, o.n); aspect = t.aspect; ready = t.draw;
  } else if (o.family === 'geo') {
    // GeoPattern açık/koyu iki tonla çizer; onları palet renkleriyle değiştirip görünür kılıyoruz.
    const k = o.opacity ?? 5.5;
    const svg = GeoPattern.generate(String(o.text ?? o.seed), { generator: o.name, color: bg }).toSvg()
      .replace(/#222/g, C.c(0)).replace(/#ddd/g, C.c(1)).replace(/#000/g, C.c(0))
      .replace(/opacity="([\d.]+)"/g, (_, v) => `opacity="${Math.min(1, +v * k).toFixed(3)}"`).replace(/opacity:([\d.]+)/g, (_, v) => `opacity:${Math.min(1, +v * k).toFixed(3)}`);
    const t = tileSvg(g, S, svg, o.n ?? 1); aspect = t.aspect; ready = t.draw;
  } else {
    // İkon döşemesi: karolara dizilmiş, istenirse döndürülmüş motifler.
    const names = o.name.split(',').map((k) => k.trim()), weight = o.weight ?? pick(R, ['fill', 'fill', 'regular', 'duotone']);
    const n = o.n ?? pick(R, [4, 5, 6, 8]), s = S / n, layout = o.layout ?? pick(R, ['brick', 'grid', 'toss', 'toss']), size = s * (o.fill ?? (layout === 'toss' ? 0.62 : 0.56));
    const cells = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push({
      x: (i + 0.5 + (layout === 'brick' && j % 2 ? 0.5 : 0) + (layout === 'toss' ? (R() - 0.5) * 0.3 : 0)) * s, y: (j + 0.5 + (layout === 'toss' ? (R() - 0.5) * 0.3 : 0)) * s,
      rot: layout === 'toss' ? R() * TAU : ((o.rotate ?? 0) * Math.PI) / 180, k: names.length > 1 ? Math.floor(R() * names.length) : 0, col: names.length > 1 || layout === 'toss' ? Math.floor(R() * 8) : (i + j) % 2,
    });
    ready = Promise.all(names.map((nm) => (ICONS[weight === 'regular' ? nm : `${nm}|${weight}`] ?? ICONS[nm])())).then(async (raws) => {
      // Her (ikon, renk) çifti bir kez rasterlenir.
      const cache = new Map();
      for (const c of cells) {
        const key = `${c.k}|${c.col}`;
        if (!cache.has(key)) cache.set(key, await svgImage(raws[c.k].replace('<svg ', `<svg width="256" height="256" `).replace(/currentColor/g, C.c(c.col))));
        wrap(g, S, c.x, c.y, size, () => { g.rotate(c.rot); g.drawImage(cache.get(key), -size / 2, -size / 2, size, size); });
      }
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 16;
  const all = [texture];
  ready = track(ready.then(() => { for (const t of all) t.needsUpdate = true; }));
  return {
    texture, canvas, aspect, ready, id: `${o.family}:${o.name}`, spec: o, palette: pal, colors: C,
    /** Aynı görüntüyü paylaşan, kendi tekrar sayısı olan bir kopya. repeatY verilmezse en-boy oranından bulunur. */
    use(repeatX = 1, repeatY, rotation = 0) {
      const t = texture.clone();
      t.repeat.set(repeatX, repeatY ?? repeatX * aspect);
      t.rotation = rotation;
      all.push(t);
      return t;
    },
    /** w × h (dünya birimi) bir yüzeye, karo genişliği `tile` olacak biçimde döşer. */
    cover(w, h, tile = o.scale ?? 2) { return this.use(w / tile, (h / tile) * aspect); },
  };
}

/**
 * Tek tohumdan bütün bir tasarım: palet, duvar, zemin ve kadro renkleri/kumaşları.
 * design('fiesta') ve design(12) hep aynı sonucu verir; her tohum başka bir dünyadır.
 */
export function design(seed = 0, { cast = 4 } = {}) {
  // Nesne biçimi parçaları sabitler: { seed, palette, wall, floor }
  const pin = seed && typeof seed === 'object' ? seed : {};
  if (seed && typeof seed === 'object') seed = pin.seed ?? 0;
  const n = typeof seed === 'number' ? seed : strHash(seed), R = mulberry32(n * 40503 + 7);
  // Birkaç aday paletten en canlısı: soluk paletler duvarda ve kumaşta kaybolur.
  const vivid = (p) => p.colors.reduce((a, c) => a + Math.min(3, contrast(c, p.background)) * (0.4 + chroma(c)), 0) / p.colors.length + Math.min(p.colors.length, 4) * 0.25;
  let pal = null;
  for (let k = 0; k < 5; k++) { const p = palette(Math.floor(R() * 1e6)); if (p.colors.length >= 3 && (!pal || vivid(p) > vivid(pal))) pal = p; }
  pal = pin.palette != null ? palette(pin.palette) : pal ?? palette(n);
  const bg = pal.background, strong = [...pal.colors].sort((a, b) => Math.abs(luma(b) - luma(bg)) - Math.abs(luma(a) - luma(bg)));
  const wallKinds = ['make:stripes', 'make:dots', 'make:scales', 'make:seigaiha', 'make:asanoha', 'make:shippo', 'make:triangles', 'make:truchet', 'make:bauhaus', 'make:quilt', 'make:memphis', 'make:terrazzo', 'make:honeycomb', 'make:cubes', 'make:stars', 'make:argyle', 'make:waves', 'make:kilim', 'make:petals', 'make:contour', 'make:cells', 'make:tartan', 'make:chevron', 'make:herringbone', ...HERO_NAMES.map((h) => `hero:${h}`), ...GEO_NAMES.map((h) => `geo:${h}`)];
  const floorKinds = ['make:checker', 'make:terrazzo', 'make:herringbone', 'make:basket', 'make:bricks', 'make:grid', 'make:wood', 'make:marble', 'make:honeycomb', 'make:dots', 'make:stripes', 'make:kilim', 'make:cubes', 'make:stars'];
  const clothKinds = ['make:stripes', 'make:dots', 'make:gingham', 'make:tartan', 'make:chevron', 'make:argyle', 'make:plus', 'make:checker', 'make:petals', 'make:confetti', 'make:camo', 'make:leopard', 'make:zebra', 'make:cow', 'make:triangles', 'make:waves'];
  const floorBg = mix(bg, pal.ink, 0.1 + R() * 0.08);
  // Mekân ve kadro bireyleri ayrı bir üreteçten gelir: duvar/zemin seçimleri eski tohumlarda değişmez.
  const R2 = mulberry32(n * 69069 + 5), place = pin.place ?? (R2() < 0.5 ? 'room' : 'world');
  return {
    seed: n, palette: pal, backdrop: bg, ink: pal.ink, place, people: pin.people !== false,
    wall: { use: pick(R, wallKinds), seed: Math.floor(R() * 1e6), colors: [bg, ...pal.colors], contrast: 0.45 + R() * 0.3, scale: 3 + R() * 3, ...(pin.wall != null && (typeof pin.wall === 'object' ? pin.wall : { use: pin.wall })) },
    floor: { use: pick(R, floorKinds), seed: Math.floor(R() * 1e6), colors: [floorBg, ...pal.colors.slice(0, 3)], contrast: 0.3 + R() * 0.25, scale: 2.5 + R() * 2, ...(pin.floor != null && (typeof pin.floor === 'object' ? pin.floor : { use: pin.floor })) },
    cast: Array.from({ length: cast }, (_, i) => {
      const color = strong[i % strong.length], accent = strong[(i + 1 + Math.floor(R() * (strong.length - 1))) % strong.length];
      return { seed: n * 31 + i * 7919 + 1, color, accent, pattern: R() < 0.7 ? { use: pick(R, clothKinds), seed: Math.floor(R() * 1e6), colors: [color, mix(color, luma(color) > 0.35 ? '#000000' : '#ffffff', 0.28), accent] } : null };
    }),
  };
}
