// Şafakta orman: yordamsal arazi ve kıyılarını yansıtan dere, on binlerce örneklenmiş ağaç (iğne yapraklı + geniş yapraklı, üç ayrıntı düzeyi),
// çayırda çalı, kaya ve çiçek öbekleri, eğrelti, ot ve kayalardan orman altı, ağaçların arasından süzülen hacimsel ışık huzmeleri, vadilerde sis, polen ve kuşlar.
//   const forest = createForest({ renderer, width, height, seed: 4 });   // sahne, gökyüzü, güneş, gölgeler
//   scene = forest.scene;
//   forest.heightAt(x, z)                                 // kamerayı ya da bir nesneyi zemine oturt
//   forest.update(time, camera, { sun: [9, 172] });       // her karede, kamerayı yerleştirdikten sonra
//   const birds = createFlock({ count: 30, from: [0, 90, 0], velocity: [9, 0, -3], fog: forest.uniforms });
// Hiçbir parça durum tutmaz: ağaçların ayrıntı düzeyi, orman altının yerleşimi, rüzgâr, sis ve huzmeler yalnızca verilen
// zamandan ve kameranın o anki konumundan türetilir. Dış dosya yoktur; yaprak dokuları kurulumda tohumlu olarak tuvale çizilir, kabuk gölgelendiricide üretilir.
import * as THREE from 'three';
import { outputDensity, targetDensity } from '../core/text.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mulberry32 } from 'vithree';
import { fbm, sstep } from './landscape.js';
import { RAD, TAU, clamp, lerp, ihash, lin, builder, norm, mul, mix3, rootFlare, tube, ONE, BARK_C, BARK_B, H_CON, H_BRO, NOISE, DAPPLE } from './forest-parts.js';
import { logGeometry, stumpGeometry, mushroomGeometry, flowerGeometry, reedGeometry, pebbleGeometry, driftwoodGeometry } from './forest-flora.js';

// ─────────────────────────────────────────── Arazi ve yerleşim (saf işlevler) ───────────────────────────────────────────

/** Derenin ekseni: z boyunca kıvrılarak akar. */
const riverX = (z, o) => 95 * Math.sin(z * 0.0021 + 1 + o) + 38 * Math.sin(z * 0.0057 + 2.3 * o);

/**
 * Arazi yüksekliği (metre): z ekseni boyunca uzanan, içinden dere geçen bir vadi; iki yanında uzaklaştıkça yükselen sırtlar.
 * Su düzeyi y = 0. Aynı tohum her zaman aynı araziyi verir.
 */
export function forestHeight(x, z, seed = 1) {
  const o = seed * 3.71, dv = Math.abs(x - riverX(z, o));
  const side = sstep(30, 1000, dv);
  const hills = fbm(x * 0.0016 + o, z * 0.0016 - o, 5);
  const ridged = 1 - Math.abs(2 * fbm(x * 0.0009 + 40 + o, z * 0.0009 + 17, 5) - 1);
  let h = 3.2 + side * (34 + 460 * hills * (0.3 + 0.7 * ridged * ridged));
  h += (fbm(x * 0.011 + 5, z * 0.011 + o, 4) - 0.5) * 16 * (0.25 + side) + (fbm(x * 0.07, z * 0.07 + o, 2) - 0.5) * 1.5;
  h -= 8.2 * (1 - sstep(5, 30, dv * (0.75 + 0.6 * fbm(z * 0.012 + o, 3.3, 2))));      // dere yatağı
  return h;
}

/**
 * Orman örtüsü 0…1: bir noktada ağaç bulunma olasılığı. Gürültü açıklıkları (çayırları) belirler;
 * `clearings: [[x, z, rx, rz, açı°], …]` elle açılmış elips açıklıklardır (çekim kurmak için); açı, rz ekseninin baktığı azimuttur (0 = +z).
 * Nesne biçimi de geçerlidir: `{ x, z, rx, rz, deg, grass: { height, density } }`.
 */
const asClearing = (c) => (Array.isArray(c) ? c : [c.x, c.z, c.rx, c.rz ?? c.rx, c.deg ?? 0]);
const clearingDistance = (x, z, [cx, cz, rx, rz = rx, deg = 0]) => { const a = deg * RAD, ca = Math.cos(a), sa = Math.sin(a), dx = x - cx, dz = z - cz; return Math.hypot((dx * ca - dz * sa) / rx, (dx * sa + dz * ca) / rz); };
export function forestCover(x, z, { seed = 1, clearings = [] } = {}) {
  const o = seed * 13.7;
  let c = sstep(0.33, 0.5, fbm(x * 0.0042 + 70 + o, z * 0.0042 + 30 - o, 4));
  for (const k of clearings) c *= sstep(0.72, 1.18, clearingDistance(x, z, asClearing(k)));
  return c;
}

/** Ağaç karışımı: iğne yapraklı olma olasılığına eklenen pay. mixed: yüksekliğe ve gürültüye göre öbek öbek ikisi birden. */
const TREE_MIX = { mixed: 0, broadleaf: -0.6, conifer: 0.6 };
export const FOREST_TREES = Object.keys(TREE_MIX);

/**
 * Ağaçların yerleşimi, düz veri olarak. Sarsılmış bir ızgaradan seçilir (ağaçlar üst üste binmez); örtü, eğim ve su
 * kurallarına uyar. İç bölge (`inner` yarıçapı) sık ve kameraya göre ayrıntı düzeyi değiştirir, dış halka seyrek ve sabittir.
 * → { count, dynamic, stride: 8, data }: her ağaç [x, y, z, boy çarpanı, dönüş, tür (0 iğne · 1 geniş yaprak), ton, rastgele].
 * İlk `dynamic` ağaç iç bölgededir.
 */
export function forestLayout({ seed = 1, radius = 2400, inner = 650, spacing = 5.6, farSpacing = 12.5, clearings = [], water = 0.8, height = null, cover = null, trees = 'mixed', lone: loneK = 1 } = {}) {
  const lean = TREE_MIX[trees]; if (lean == null) throw new Error(`Forest: unknown trees "${trees}" (known: ${FOREST_TREES.join(', ')})`);
  const H = height ?? ((x, z) => forestHeight(x, z, seed)), C = cover ?? ((x, z) => forestCover(x, z, { seed, clearings }));
  const out = [];
  const zone = (cell, r0, r1, far) => {
    const n = Math.ceil(r1 / cell), s = seed * 16 + far * 8;
    for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
      const x = (i + 0.15 + 0.7 * ihash(i, j, s + 1)) * cell, z = (j + 0.15 + 0.7 * ihash(i, j, s + 2)) * cell, r = Math.hypot(x, z);
      if (r < r0 || r >= r1) continue;
      const c = C(x, z);
      const lone = ihash(i, j, s + 3) < 0.035 * loneK && c < 0.3;                                   // çayırda tek tük fidan ve genç ağaç
      if (!lone && ihash(i, j, s + 3) > c * 0.9) continue;
      const y = H(x, z);
      if (y < water) continue;
      if (Math.hypot(H(x + 1.5, z) - y, H(x, z + 1.5) - y) / 1.5 > 0.85) continue;
      const u = ihash(i, j, s + 4), v = ihash(i, j, s + 5), w = ihash(i, j, s + 6);
      // Tür: alçakta ve dere boyunda geniş yapraklılar, yükseldikçe iğne yapraklılar; gürültü öbekler oluşturur.
      const conifer = u < clamp(0.34 + 0.5 * sstep(4, 80, y) + (fbm(x * 0.006 + 9 + seed, z * 0.006 + 2, 2) - 0.5) * 1.7 + lean, lean > 0 ? 0.86 : lean < 0 ? 0.04 : 0.07, lean < 0 ? 0.16 : 0.96);
      // Boy: açıklık kenarında genç ağaçlar, arada bir yaşlı dev.
      const size = (0.66 + 0.5 * v + (w > 0.94 ? 0.28 : 0)) * (lone ? 0.3 + 0.35 * u : 0.5 + 0.5 * sstep(0.15, 0.8, c)) * (far ? 1.22 : 1);
      out.push(x, y - 0.25, z, size, w * TAU, conifer ? 0 : 1, ihash(i, j, s + 7), v);
    }
  };
  zone(spacing, 0, inner, 0);
  const dynamic = out.length / 8;
  zone(farSpacing, inner, radius, 1);
  return { count: out.length / 8, dynamic, stride: 8, data: new Float32Array(out) };
}

// ─────────────────────────────────────────── Geometri kurucuları ───────────────────────────────────────────
// Her köşe: konum, (aydınlatma için uydurulmuş) normal, kart koordinatı, renk ve aData = [tür, esneklik (m), rastgele, parametre].
// Tür: 0 kabuk/kaya · 1 dal/eğrelti kartı (kesim gölgelendiricide) · 2 yaprak öbeği kartı · 3 dolu yaprak kütlesi (uzak düzey, ot).

/**
 * Uzak düzey: gövdede kesişen dikey kartlar; üstlerinde ağacın yandan çizilmiş görüntüsü (tex: 3 iğne yapraklı · 4 geniş yapraklı).
 * Kartın kendisi de ağaç biçimindedir: çok uzakta doku tek renge eridiğinde bile siluet dikdörtgene dönmez.
 */
const OUTLINE = { 3: [[0.3, 0], [0.94, 0.15], [0.62, 0.5], [0.3, 0.8], [0.1, 0.95], [0, 1]], 4: [[0.1, 0], [0.12, 0.27], [0.8, 0.31], [1, 0.6], [0.78, 0.9], [0.3, 1], [0, 1]] };
function cross(b, n, half, top, tex, bend, seed) {
  const o = OUTLINE[tex], pts = [...o, ...o.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI + seed, ca = Math.cos(a), sa = Math.sin(a), rnd = k / n;
    const v = (u, w) => b.v([ca * u * half, w * top, sa * u * half], norm([ca * u * 0.9, 0.42, sa * u * 0.9]), u * 0.5 + 0.5, w, ONE, 1, bend(w * top) + 0.1 * w, rnd, tex);
    const c = v(0, 0.5), ring = pts.map(([x, y]) => v(x, y));
    for (let i = 0; i < ring.length; i++) b.tri(c, ring[i], ring[(i + 1) % ring.length]);
  }
}

// Dal boyunca yer (0…1), köşe verisinin dördüncü sayısına sıkıştırılır: orta düzeylerde 0,1…0,29, yakın düzeyde 0,3…0,49 (< 0,5 = iğne yapraklı).
// Kar yükünün dalı ne kadar indireceği buradan okunur; bütün düzeyler aynı eğilir. Kısa dal az eğilir.
const limbPar = (u, len, near) => (near ? 0.3 : 0.1) + 0.19 * Math.min(1, u * Math.sqrt(len / 4.9));

// Ladinin dalları: gövdeye sarmal dizilir (altın açı), aşağıdakiler uzun ve sarkık, tepedekiler kısa ve dik; her biri hafifçe burulur.
// Yakın ve orta düzey aynı listeden kurulur: düzey değişince dallar yerinden oynamaz.
function coniferLimbs(R, n) {
  return Array.from({ length: n }, (_, w) => {
    const t = (w + R()) / n, y0 = H_CON * (0.19 + 0.8 * t ** 0.85), len = ((1 - t) ** 0.72 * 4.4 + 0.45) * (0.68 + 0.52 * R()), az = w * 2.39996 + R() * 0.9, ca = Math.cos(az), sa = Math.sin(az);
    const pitch = lerp(-0.12, 0.5, t) + (R() - 0.5) * 0.25, droop = lerp(0.62, 0.12, t), lift = lerp(0.36, 0.05, t), rnd = R(), roll = (R() - 0.5) * 1.5;
    return { w, t, y0, len, ca, sa, rnd, roll, at: (u) => { const r = 0.12 + u * len * Math.cos(pitch * 0.6); return [ca * r, y0 + len * (Math.sin(pitch) * u - droop * u * u + lift * u * u * u), sa * r]; } };
  });
}

/** İğne yapraklı (ladin): gövde ve sarkan dal katları. lod 0 yakın, 1 orta, 2 uzak (koni yığını), 3 en uzak; -1 kameranın dibindeki ağaç. */
function coniferGeometry(seed, lod, snowy = false) {
  const R = mulberry32(seed), b = builder(), H = H_CON, bend = (y) => 0.42 * (y / H) ** 2, near = lod < 0, full = lod <= 0;
  if (lod >= 2) { cross(b, lod === 2 ? 3 : 2, 5.4, H * 1.02, 3, bend, seed); return b.geometry(); }
  // Gövde: dibe doğru sık halkalar (kök yayılımı için).
  const n = full ? 9 : 3, pts = [], rad = [], girth = (y) => 0.36 * (1 - y / (H * 0.985)) ** 0.9 + 0.022;
  if (full) for (const y of [-0.3, 0.1, 0.22, 0.32, 0.44, 0.6, 0.85, 1.2, 1.7, 2.4]) { pts.push([0, y, 0]); rad.push(girth(Math.max(0, y))); }
  for (let i = full ? 4 : 0; i <= n; i++) { const t = (i / n) ** 1.7, y = t * H * 0.985; if (full && y < 3) continue; pts.push([0, y, 0]); rad.push(full ? girth(y) : 0.36 * (1 - t) ** 1.25 + 0.022); }
  tube(b, pts, rad, full ? (near ? 28 : 18) : 5, BARK_C, (p) => bend(Math.max(0, p[1])), 0, full ? rootFlare(mulberry32(seed + 5), 0.95) : null);
  const limbs = coniferLimbs(R, full ? 300 : 150);
  if (near) { coniferNear(b, limbs, mulberry32(seed + 9), bend, snowy); return b.geometry(); }
  const segs = lod === 0 ? 4 : 2;                                                  // orta düzey de dolu: havadan bakınca gövde çubuk gibi görünmez
  for (const { w, t, len, ca, sa, rnd, roll, at } of limbs) {
    const wd = len * (lod === 0 ? 0.13 : 0.27), nrm = norm([ca * 0.85, 0.5, sa * 0.85]);
    const col = (u) => mix3(mul(ONE, lerp(0.3, 1, u ** 0.7) * lerp(0.7, 1.12, t)), [1.12, 1.2, 0.92], 0.4 * sstep(0.7, 1, u));
    let prev = null, prevH = null;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs, p = at(u), sw = bend(p[1]) + 0.22 * u * u * (len / 4.5), c = col(u), ph = roll * u, cx = Math.cos(ph) * wd, cy = Math.sin(ph) * wd, sag = wd * 0.4, par = limbPar(u, len, false);
      // Kesit düz değil, ortası yüksek bir çatı: dal yandan da görünür.
      const row = [b.v([p[0] + sa * cx, p[1] + cy - sag, p[2] - ca * cx], nrm, u, 0, c, 1, sw, rnd, par)];
      if (lod === 0) row.push(b.v(p, nrm, u, 0.5, c, 1, sw, rnd, par));
      row.push(b.v([p[0] - sa * cx, p[1] - cy - sag, p[2] + ca * cx], nrm, u, 1, c, 1, sw, rnd, par));
      if (prev) for (let k = 0; k < row.length - 1; k++) b.quad(prev[k], prev[k + 1], row[k + 1], row[k]);
      prev = row;
      if (lod === 0 && t < 0.8 && w % 2 === 0) {
        // Dalın altından sarkan perde: ladinin o dökümlü görüntüsü.
        const hang = len * 0.2 * (1 - 0.5 * u), rowH = [b.v(p, nrm, u, 0.5, c, 1, sw, rnd + 0.37, par), b.v([p[0], p[1] - hang, p[2]], nrm, u, 1, mul(c, 0.7), 1, sw + 0.05, rnd + 0.37, par)];
        if (prevH) b.quad(prevH[0], prevH[1], rowH[1], rowH[0]);
        prevH = rowH;
      }
    }
  }
  return b.geometry();
}

/**
 * Yakındaki ladinin dalları: odunlu bir eksen, iki yanına almaşık dizilen sürgünler (her biri kendi eğimiyle, ortası yüksek bir çatı kesitinde), eksenin
 * altından sarkan ince sürgünler, tacın altında kuru dal kalıntıları. Kışın dalın üstünde kabaran kar yastıkları (tür 4).
 */
function coniferNear(b, limbs, R, bend, snowy) {
  const add = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k], cross3 = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  // Sürgün: (o) dipten d yönünde L boyunda, w yarı eninde kart; rows satır, kenarları sag kadar sarkık, ucu fall kadar aşağıda.
  const sprig = (o, d, side, L, w, rows, sag, fall, nrm, col, sw, rnd, par) => {
    let prev = null;
    for (let s = 0; s <= rows; s++) {
      const u = s / rows, c = add(add(o, d, L * u), [0, -1, 0], fall * u * u), k = mix3(mul(col, 0.62 + 0.38 * u), mul(col, 1.22), 0.5 * sstep(0.5, 1, u)), ww = w * (s ? 1 : 0.7);
      const row = [-1, 0, 1].map((v) => b.v([c[0] + side[0] * ww * v, c[1] + side[1] * ww * v - sag * Math.abs(v), c[2] + side[2] * ww * v], norm([nrm[0] + side[0] * 0.55 * v, nrm[1], nrm[2] + side[2] * 0.55 * v]), u, v * 0.5 + 0.5, k, 1, sw + 0.03 * u, rnd, par));
      if (prev) { b.quad(prev[0], prev[1], row[1], row[0]); b.quad(prev[1], prev[2], row[2], row[1]); }
      prev = row;
    }
  };
  for (const { t, len, ca, sa, rnd, at, y0 } of limbs) {
    const high = y0 > 12.5, SEG = high ? 3 : 5, sw = (u, p) => bend(p[1]) + 0.22 * u * u * (len / 4.5), pts = Array.from({ length: SEG + 1 }, (_, i) => at(i / SEG));
    tube(b, pts, pts.map((_, i) => (0.006 + 0.0085 * len) * (1 - i / SEG) ** 0.8 + 0.003), high ? 3 : 4, mul(BARK_C, 0.5), (p) => sw(clamp((Math.hypot(p[0], p[2]) - 0.12) / len), p), (i) => limbPar(i / SEG, len, true));
    const shade = lerp(0.72, 1.1, t), tone = 0.82 + 0.36 * R(), out = [ca * 0.45, 0.62, sa * 0.45];
    const tint = (u) => mul([1.06 * tone, tone, 0.94 * tone], shade * lerp(0.42, 1.12, u ** 0.65));
    const step = high ? 0.22 : 0.12; let k = 0;
    for (let x = len * lerp(0.2, 0.06, t) + 0.1; x < len * 0.97; x += step * (0.75 + 0.5 * R())) {
      const u = x / len, p = at(u), q = at(Math.min(1, u + 0.04)), T = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), sg = k++ % 2 ? 1 : -1, an = 0.72 + 0.4 * R();
      const L = clamp(len * lerp(0.3, 0.1, u) * (0.6 + 0.65 * R()), 0.18, 0.95), hang = lerp(0.2, -0.08, t) + 0.4 * (R() - 0.4);
      const d = norm([T[0] * Math.cos(an) + sa * sg * Math.sin(an), T[1] * Math.cos(an) - hang, T[2] * Math.cos(an) - ca * sg * Math.sin(an)]);
      const side = norm(add(norm(cross3(d, [0, 1, 0])), [0, 1, 0], (R() - 0.5) * 0.7)), w = L * (0.23 + 0.05 * R());
      sprig(p, d, side, L, w, high ? 1 : 2, w * 0.34, L * lerp(0.2, 0.04, t), norm([out[0] + (R() - 0.5) * 0.5, out[1], out[2] + (R() - 0.5) * 0.5]), tint(clamp(u + 0.25 * R())), sw(u, p), rnd * 0.5 + 0.5 * R(), limbPar(u, len, true));
    }
    // Dalın ucu: ekseni sürdüren sürgün.
    { const u = Math.max(0, 1 - 0.5 / len), p = at(u), q = at(1), v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...v) + 0.16; sprig(p, norm(v), [sa, 0, -ca], L, L * 0.27, 2, L * 0.07, 0, out, tint(1), sw(1, p), rnd, limbPar(1, len, true)); }
    // Sarkan ince sürgünler: eksenin altındaki püskül perdesi.
    if (t < 0.7) for (let x = len * 0.25; x < len * 0.94; x += high ? 0.5 : 0.3) {
      const u = clamp((x + 0.1 * R()) / len), p = at(u), a = R() * TAU, L = (0.2 + 0.34 * R()) * lerp(1.15, 0.6, t);
      sprig(p, norm([ca * 0.22 + 0.3 * (R() - 0.5), -1, sa * 0.22 + 0.3 * (R() - 0.5)]), [Math.cos(a), 0, Math.sin(a)], L, L * 0.25, 1, 0, 0, norm([ca * 0.8, 0.25, sa * 0.8]), mul(tint(u), 0.72), sw(u, p) + 0.04, 1 + R(), limbPar(u, len, true));
    }
    if (!snowy || (high && len < 1)) continue;
    // Kar topakları: dalın sırtında, iğne kütlesinin üstünde, aralarında boşluk kalan düzensiz öbekler; dipte iri, uca doğru küçük ve seyrek.
    // Yükseklik aData.z'de durur, gölgelendirici kar miktarıyla kaldırır.
    const clump = (o, d, side, L, hw, hh, sway, par, nr, nc) => {
      const skew = (R() - 0.5) * 0.7, peak = 0.35 + 0.3 * R(); let prev = null;
      for (let i = 0; i <= nr; i++) {
        const u = i / nr, e = Math.sqrt(Math.max(0, 1 - Math.abs((u - peak) / (u < peak ? peak : 1 - peak)) ** 2.4)), wa = hw * (0.12 + 0.88 * e) * (0.72 + 0.56 * R()), wb = hw * (0.12 + 0.88 * e) * (0.72 + 0.56 * R()), c = [o[0] + d[0] * L * (u - 0.5) + side[0] * hw * skew * (u - 0.5), o[1] + d[1] * L * (u - 0.5), o[2] + d[2] * L * (u - 0.5) + side[2] * hw * skew * (u - 0.5)], row = [], rise = hh * e * (0.8 + 0.4 * R());
        for (let k = 0; k <= nc; k++) { const v = (k / nc) * 2 - 1, w = v < 0 ? wa : wb, dome = Math.sqrt(1 - v * v * 0.96); row.push(b.v([c[0] + side[0] * w * v, c[1] - 0.015 - 0.05 * v * v, c[2] + side[2] * w * v], norm([side[0] * v * 1.1 + d[0] * (u - peak) * 1.5, 0.9 * dome + 0.12, side[2] * v * 1.1 + d[2] * (u - peak) * 1.5]), u, v * 0.5 + 0.5, ONE, 4, sway, rise * dome, par)); }
        if (prev) for (let k = 0; k < nc; k++) b.quad(prev[k], prev[k + 1], row[k + 1], row[k]);
        prev = row;
      }
    };
    for (let x = len * 0.07 + 0.1 * R(); x < len * 0.95;) {
      const u = x / len, L = lerp(0.5, 0.2, u) * (0.6 + 0.8 * R()) * (high ? 1.3 : 1), mid = Math.min(0.99, u + L * 0.5 / len), p = at(mid), q = at(Math.min(1, mid + 0.04)), T = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), off = (R() - 0.5) * 0.09 * len ** 0.5 * (1 - 0.5 * u);
      if (R() > 0.12 + 0.3 * u) clump([p[0] + sa * off, p[1], p[2] - ca * off], T, [sa, 0, -ca], L * 1.15, (0.05 + 0.03 * len) * lerp(1.15, 0.45, u) * (0.7 + 0.6 * R()), (0.04 + 0.02 * len) * lerp(1.1, 0.5, u) * (0.7 + 0.6 * R()), sw(u, p), limbPar(u, len, true), high ? 2 : 4, high ? 2 : 4);
      x += L * (0.75 + 0.6 * R());
    }
    // Yan sürgünlerin tuttuğu küçük topaklar: kar ana dalda tek çizgi olarak kalmaz, iğne yelpazesine yayılır.
    if (!high) for (let i = Math.round(len * 3.2); i > 0; i--) {
      const u = 0.12 + 0.72 * R(), p = at(u), sg = R() < 0.5 ? 1 : -1, off = (0.1 + 0.2 * R()) * len * lerp(0.75, 0.3, u), h = 0.05 + 0.1 * off, a = 0.9, d = norm([ca * Math.cos(a) + sa * sg * Math.sin(a), -0.15, sa * Math.cos(a) - ca * sg * Math.sin(a)]);
      clump([p[0] + sa * sg * off + ca * off * 0.7, p[1] - h, p[2] - ca * sg * off + sa * off * 0.7], d, norm([-d[2], 0, d[0]]), 0.1 + 0.16 * R(), 0.03 + 0.035 * R(), 0.025 + 0.025 * R(), sw(u, p), limbPar(u, len, true), 2, 2);
    }
  }
  // Kuru dal kalıntıları: ışıksız kalıp ölmüş alt dallar.
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996 + R(), y = 1.5 + 4.2 * R(), L = 0.25 + 1.3 * R() ** 2, c = Math.cos(a), s = Math.sin(a), k = (R() - 0.6) * 0.5, bow = 0.25 * (R() - 0.7);
    const P = (u) => [c * (0.27 + L * u), y + L * (k * u + bow * u * u), s * (0.27 + L * u)]; tube(b, [P(0), P(0.5), P(1)], [0.014 + 0.007 * L, 0.009, 0.003], 4, mul(BARK_C, 1.1), () => 0.01, 0.06);
    if (L > 0.6) for (const sg of [-1, 1]) { const o = P(0.45 + 0.25 * R()), l = L * 0.35; tube(b, [o, [o[0] + (c * 0.6 - s * sg) * l, o[1] - 0.1 * l, o[2] + (s * 0.6 + c * sg) * l]], [0.006, 0.002], 3, mul(BARK_C, 1.1), () => 0.015, 0.06); }
  }
  if (snowy) driftRing(b, 0.4, R);
}

/** Gövdenin dibinde rüzgârın biriktirdiği kar tümseği: kar yokken görünmez (tür 4). */
function driftRing(b, r0, R) {
  const N = 22, ph = R() * TAU; let prev = null;
  const RINGS = [[0.02, 0.36], [0.16, 0.34], [0.36, 0.25], [0.62, 0.12], [0.95, 0]];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * TAU, c = Math.cos(a), s = Math.sin(a), side = 0.75 + 0.35 * Math.cos(a - ph) + 0.12 * Math.sin(a * 3 + ph);
    const row = RINGS.map(([d, h], i) => b.v([c * (r0 + d * side * 1.25), i === 4 ? -0.22 : 0.02, s * (r0 + d * side * 1.25)], norm([c * [0.1, 0.35, 0.55, 0.5, 0.35][i], 1, s * [0.1, 0.35, 0.55, 0.5, 0.35][i]]), k / N, 0.5 + 0.08 * i, ONE, 4, 0, h * side * 1.1 + 0.16, 0.6));
    if (prev) for (let i = 0; i < 4; i++) b.quad(prev[i], prev[i + 1], row[i + 1], row[i]);
    prev = row;
  }
}

/** Çalı: yere yakın, dışa bakan yaprak kartlarından birkaç öbek. Çayırda ve orman kenarında serpilir. */
function shrubGeometry(seed) {
  const R = mulberry32(seed), b = builder();
  for (let i = 0; i < 5; i++) {
    const a = R() * TAU, r = i ? 0.55 + 0.35 * R() : 0, pc = [Math.cos(a) * r, 0.55 + 0.5 * R() + (i ? 0 : 0.35), Math.sin(a) * r], pr = 0.5 + 0.3 * R();
    for (let j = 0; j < 9; j++) {
      const z = R() * 1.6 - 0.6, th = R() * TAU, sq = Math.sqrt(Math.max(0, 1 - z * z)), d = [sq * Math.cos(th), z, sq * Math.sin(th)], off = pr * lerp(0.4, 1, R());
      const c = [pc[0] + d[0] * off, Math.max(0.12, pc[1] + d[1] * off * 0.8), pc[2] + d[2] * off], nrm = norm([c[0] * 0.5 + d[0] * 0.5, 0.75 + d[1] * 0.4, c[2] * 0.5 + d[2] * 0.5]);
      const f = norm([d[0] + (R() - 0.5) * 0.9, d[1] + (R() - 0.5) * 0.9, d[2] + (R() - 0.5) * 0.9]), ref = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const t1 = norm([f[1] * ref[2] - f[2] * ref[1], f[2] * ref[0] - f[0] * ref[2], f[0] * ref[1] - f[1] * ref[0]]), t2 = [f[1] * t1[2] - f[2] * t1[1], f[2] * t1[0] - f[0] * t1[2], f[0] * t1[1] - f[1] * t1[0]];
      const size = 0.5 * (0.8 + 0.5 * R()), col = mul(ONE, (0.5 + 0.5 * clamp(c[1] / 1.4)) * (0.85 + 0.3 * R())), rnd = R();
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => b.v([c[0] + (t1[0] * u + t2[0] * v) * size, c[1] + (t1[1] * u + t2[1] * v) * size, c[2] + (t1[2] * u + t2[2] * v) * size], nrm, u * 0.5 + 0.5, v * 0.5 + 0.5, col, 1, 0.05 + 0.08 * c[1], rnd, 2));
      b.quad(q[0], q[1], q[2], q[3]);
    }
  }
  return b.geometry();
}

/** Eğrelti: iki kat yaprak. Dıştakiler uzun, yay gibi açılıp ucu aşağı düşer; içtekiler genç ve dik. Her yaprak orta damarından oluklu, boyunca hafif burulur. */
function fernGeometry(seed) {
  const R = mulberry32(seed), b = builder(), N = 6;
  for (let k = 0; k < 13; k++) {
    const inner = k >= 8, az = ((inner ? (k - 8) / 5 + 0.09 : k / 8) + (R() - 0.5) * 0.09) * TAU, len = (inner ? 0.55 : 0.85) + 0.42 * R(), wd = len * (0.15 + 0.04 * R()), rnd = R(), th0 = inner ? 1.4 - 0.12 * R() : 1.2 - 0.3 * R(), fall = (inner ? 1.25 : 1.75) + 0.5 * R(), turn = (R() - 0.5) * 0.7, twist = (R() - 0.5) * 0.9;
    let p = [Math.cos(az) * 0.03, 0.02, Math.sin(az) * 0.03], prev = null;
    for (let s = 0; s <= N; s++) {
      const u = s / N, th = th0 - fall * u ** 1.35, a = az + turn * u * u, ca = Math.cos(a), sa = Math.sin(a), ro = twist * u, c = mul(ONE, lerp(0.34, 1.08, u ** 0.6) * (inner ? 1.12 : 0.96));
      const up = [-ca * Math.sin(th), Math.cos(th), -sa * Math.sin(th)], side = [sa * Math.cos(ro) + up[0] * Math.sin(ro), up[1] * Math.sin(ro), -ca * Math.cos(ro) + up[2] * Math.sin(ro)], fold = 0.3 - 0.75 * u;
      const row = [1, 0, -1].map((v) => b.v([p[0] + side[0] * wd * v + up[0] * wd * fold * Math.abs(v), p[1] + side[1] * wd * v + up[1] * wd * fold * Math.abs(v), p[2] + side[2] * wd * v + up[2] * wd * fold * Math.abs(v)], norm([ca * 0.3 + up[0] * 0.5 + side[0] * 0.45 * v, 0.55 + Math.abs(up[1]) * 0.4, sa * 0.3 + up[2] * 0.5 + side[2] * 0.45 * v]), u, 0.5 - 0.5 * v, c, 1, 0.07 * u * u, rnd, 1));
      if (prev) { b.quad(prev[0], prev[1], row[1], row[0]); b.quad(prev[1], prev[2], row[2], row[1]); }
      prev = row;
      p = [p[0] + ca * Math.cos(th) * len / N, p[1] + Math.sin(th) * len / N, p[2] + sa * Math.cos(th) * len / N];
    }
  }
  return b.geometry();
}

/** Ot öbeği: uca doğru incelen, dışa eğilen yapraklar. */
function grassGeometry(seed) {
  const R = mulberry32(seed), b = builder(), G0 = lin('#2c4a1a'), G1 = lin('#7c9a3a'), n = 22;
  for (let k = 0; k < n; k++) {
    const az = R() * TAU, ca = Math.cos(az), sa = Math.sin(az), h = 0.26 + 0.44 * R(), lean = 0.12 + 0.6 * R(), w = 0.0045 + 0.005 * R(), r0 = 0.16 * Math.sqrt(R()), a0 = R() * TAU, rnd = R();
    const base = [Math.cos(a0) * r0, 0, Math.sin(a0) * r0];
    let prev = null;
    for (let s = 0; s <= 3; s++) {
      const u = s / 3, p = [base[0] + ca * lean * h * u * u, h * u * (1 - 0.18 * u * lean), base[2] + sa * lean * h * u * u], ww = w * (1 - u * 0.92), c = mix3(G0, G1, u ** 0.8), nrm = norm([ca * 0.3, 0.95, sa * 0.3]);
      const row = [b.v([p[0] + sa * ww, p[1], p[2] - ca * ww], nrm, u, 0, c, 3, 0.16 * u * u, rnd, 0), b.v([p[0] - sa * ww, p[1], p[2] + ca * ww], nrm, u, 1, c, 3, 0.16 * u * u, rnd, 0)];
      if (prev) b.quad(prev[0], prev[1], row[1], row[0]);
      prev = row;
    }
  }
  return b.geometry();
}

/** Kaya: gürültüyle yontulmuş, üstü yosun tutmuş bir küre. */
function rockGeometry(seed, detail = 3) {
  const b = builder(), ico = new THREE.IcosahedronGeometry(1, detail), p = ico.attributes.position, G = lin('#6a6862'), M = lin('#4a6424'), ids = new Map(), idx = [], pos = [], rf = mulberry32(seed * 3 + 1), facets = Array.from({ length: 11 }, () => [...norm([rf() - 0.5, rf() - 0.42, rf() - 0.5]), 0.66 + 0.3 * rf()]);
  for (let i = 0; i < p.count; i++) {
    const d = [p.getX(i), p.getY(i), p.getZ(i)], key = d.map((v) => Math.round(v * 1e3)).join(',');
    if (!ids.has(key)) {
      // Kırık yüzler: küre, rastgele düzlemlerle kesilir; kenarlar gürültüyle yuvarlanır.
      let cut = 9; for (const f of facets) { const c = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (c > 0.05) cut = Math.min(cut, f[3] / c); }
      const soft = 0.72 + 0.5 * fbm(d[0] * 1.3 + seed, d[1] * 1.3 + d[2] * 1.7 + seed, 3), k = lerp(soft, Math.min(soft * 1.12, cut), 0.72) + 0.11 * (fbm(d[0] * 5 + d[2] * 4, d[1] * 5 - d[2] * 3, 3) - 0.3);
      ids.set(key, pos.length); pos.push([d[0] * k, d[1] * k * 0.62, d[2] * k * 0.85, d]);
    }
    idx.push(ids.get(key));
  }
  // Normaller yüzlerden toplanır; yosun yukarı bakan yüzlerde.
  const nr = pos.map(() => [0, 0, 0]);
  for (let i = 0; i < idx.length; i += 3) {
    const A = pos[idx[i]], B = pos[idx[i + 1]], Cc = pos[idx[i + 2]], e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]];
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const k of [idx[i], idx[i + 1], idx[i + 2]]) { nr[k][0] += fn[0]; nr[k][1] += fn[1]; nr[k][2] += fn[2]; }
  }
  const vid = pos.map((q, i) => { const nn = norm(nr[i]), moss = sstep(0.35, 0.8, nn[1] + (fbm(q[0] * 2 + seed, q[2] * 2, 2) - 0.5) * 0.9); return b.v([q[0], q[1] + 0.18, q[2]], nn, 0, 0, mix3(mul(G, 0.6 + 0.5 * fbm(q[0] * 3, q[1] * 3 + q[2] * 3, 2)), M, moss * 0.85), 0, 0, 0, 2); });
  for (let i = 0; i < idx.length; i += 3) b.tri(vid[idx[i]], vid[idx[i + 1]], vid[idx[i + 2]]);
  return b.geometry();
}

// ─────────────────────────────────────────── Mevsimler ───────────────────────────────────────────

// Her mevsim, sürekli sayılardan oluşan bir tariftir; iki mevsimin arası bu yüzden karıştırılabilir.
// snow kar · leaves dallardaki yaprak · autumn yaprakların dönmesi · fresh taze yeşil · blossom çiçek · dry kuru ot · ice deredeki buz.
const SEASONS = {
  spring: { snow: 0, leaves: 0.8, autumn: 0, fresh: 1, blossom: 0.85, dry: 0, ice: 0, motes: 1, sun: [14, 172], fog: { haze: 0.00026, mist: 0.007, falloff: 0.05, tint: [0.45, 0.47, 0.47] } },
  summer: { snow: 0, leaves: 1, autumn: 0, fresh: 0, blossom: 0, dry: 0, ice: 0, motes: 1, sun: [9, 172], fog: { haze: 0.00026, mist: 0.008, falloff: 0.05, tint: [0.45, 0.45, 0.45] } },
  autumn: { snow: 0, leaves: 0.7, autumn: 1, fresh: 0, blossom: 0, dry: 0.6, ice: 0, motes: 0.6, sun: [10, 172], fog: { haze: 0.00036, mist: 0.011, falloff: 0.05, tint: [0.5, 0.47, 0.43] } },
  winter: { snow: 1, leaves: 0, autumn: 1, fresh: 0, blossom: 0, dry: 1, ice: 0.8, motes: 0.35, sun: [7, 172], fog: { haze: 0.0005, mist: 0.007, falloff: 0.045, tint: [0.56, 0.62, 0.72] } },
};
const SEASON_KEYS = ['snow', 'leaves', 'autumn', 'fresh', 'blossom', 'dry', 'ice'];
export const FOREST_SEASONS = Object.keys(SEASONS);

/**
 * Bir mevsimin (ya da iki mevsim arasının) sayıları: forestSeason('winter') · forestSeason('autumn', 'winter', 0.4).
 * → { snow, leaves, autumn, fresh, blossom, dry, ice, motes, sun, fog }: doğrudan update seçeneklerine yayılabilir. Saf.
 */
export function forestSeason(from, to = from, mix = 0) {
  for (const n of [from, to]) if (!SEASONS[n]) throw new Error(`Forest: unknown season "${n}" (known: ${FOREST_SEASONS.join(', ')})`);
  const blend = (a, b) => (Array.isArray(a) ? a.map((v, i) => blend(v, b[i])) : typeof a === 'object' ? Object.fromEntries(Object.keys(a).map((k) => [k, blend(a[k], b[k])])) : a + (b - a) * clamp(mix));
  return blend(SEASONS[from], SEASONS[to]);
}

// ── Yapraksız ağacın iskeleti ──
// Uzay kolonileştirme: tacın içine serpilmiş çekim noktalarına doğru büyüyen dallar. Dallanma böylece ışığa uzanan gerçek bir
// ağaçtaki gibi çıkar: boşluğu doldurur, çakışmaz, uca doğru incelir. Yarıçaplar boru kuralıyla uçlardan gövdeye toplanır.
function growSkeleton(seed) {
  const R = mulberry32(seed), C = [0, 11.2, 0], rad = [5.2 * (0.9 + 0.2 * R()), 5.4, 5.2 * (0.9 + 0.2 * R())], P = [], par = [], dir = [];
  const lean = [0.9 * (R() - 0.5), 0.9 * (R() - 0.5)], add = (p, k) => { P.push(p); par.push(k); dir.push(k < 0 ? [0, 1, 0] : norm([p[0] - P[k][0], p[1] - P[k][1], p[2] - P[k][2]])); return P.length - 1; };
  for (let i = 0, k = -1; i <= 20; i++) { const y = i * 0.42; k = add([lean[0] * Math.sin(y * 0.33) * 0.6, y, lean[1] * Math.sin(y * 0.29 + 1) * 0.6 - lean[1] * 0.5], k); }
  let A = [];
  while (A.length < 760) { const d = norm([R() - 0.5, R() - 0.5, R() - 0.5]), r = R() ** 0.42, p = [C[0] + d[0] * rad[0] * r, C[1] + d[1] * rad[1] * r, C[2] + d[2] * rad[2] * r]; if (p[1] > 5.9 + 0.25 * Math.hypot(p[0], p[2])) A.push(p); }
  const step = 0.36, near = A.map(() => [1e9, -1]); let seen = 0;
  for (let it = 0; it < 70 && A.length; it++) {
    for (let i = 0; i < A.length; i++) for (let k = seen; k < P.length; k++) { if (P[k][1] < 4.6) continue; const d = (A[i][0] - P[k][0]) ** 2 + (A[i][1] - P[k][1]) ** 2 + (A[i][2] - P[k][2]) ** 2; if (d < near[i][0]) { near[i][0] = d; near[i][1] = k; } }
    seen = P.length;
    const pull = new Map();
    for (let i = 0; i < A.length; i++) { const [d2, k] = near[i]; if (k < 0 || d2 > 30) continue; const l = Math.sqrt(d2), v = pull.get(k) ?? [0, 0, 0]; for (let a = 0; a < 3; a++) v[a] += (A[i][a] - P[k][a]) / l; pull.set(k, v); }
    if (!pull.size) break;
    for (const [k, v] of pull) {
      const n = norm(v), d = norm([n[0] + dir[k][0] * 0.55 + (R() - 0.5) * 0.5, n[1] + dir[k][1] * 0.55 + (R() - 0.5) * 0.5 + 0.12, n[2] + dir[k][2] * 0.55 + (R() - 0.5) * 0.5]);
      add([P[k][0] + d[0] * step, P[k][1] + d[1] * step, P[k][2] + d[2] * step], k);
    }
    const keep = []; A = A.filter((a, i) => { let ok = near[i][0] > 0.36; for (let k = seen; ok && k < P.length; k++) if ((a[0] - P[k][0]) ** 2 + (a[1] - P[k][1]) ** 2 + (a[2] - P[k][2]) ** 2 < 0.36) ok = false; if (ok) keep.push(near[i]); return ok; });
    near.length = 0; near.push(...keep);
  }
  const n = P.length, kids = Array.from({ length: n }, () => []), r = new Float32Array(n);
  for (let k = 1; k < n; k++) kids[par[k]].push(k);
  for (let k = n - 1; k >= 0; k--) { let q = 0; for (const c of kids[k]) q += r[c] ** 2.1; r[k] = kids[k].length ? q ** (1 / 2.1) + 0.0006 : 0.009; }
  for (let k = 0; k <= 20; k++) r[k] = Math.max(r[k], lerp(0.4, 0.19, k / 20)) + 0.08 * Math.max(0, 1 - P[k][1] / 1.3) ** 2;
  // Zincirler: her düğümde en kalın çocuk dalı sürdürür, ötekiler yeni dal başlatır.
  const chains = [], start = [[-1, 0]];
  while (start.length) {
    const [from, first] = start.pop(), ids = from < 0 ? [] : [from]; let k = first;
    for (;;) { ids.push(k); if (!kids[k].length) break; const o = [...kids[k]].sort((a, b) => r[b] - r[a] || a - b); for (const c of o.slice(1)) start.push([k, c]); k = o[0]; }
    const pts = ids.map((i) => P[i]), rr = ids.map((i) => r[i]); if (from >= 0) rr[0] = rr[1];
    for (let q = 0; q < 2; q++) for (let i = 1; i < pts.length - 1; i++) pts[i] = mix3(pts[i], mix3(pts[i - 1], pts[i + 1], 0.5), 0.45);
    chains.push({ pts, rad: rr });
  }
  return { chains, C, rad };
}

/** Geniş yapraklı: iskeletin kendisi, uçlarında (twigs: mevsimli ormanda) ince sürgün kartları ve sürgünlere tutunan yaprak kartları. Her düzey aynı iskeletten çıkar. */
function broadleafGeometry(seed, lod, sk, twigs) {
  const R = mulberry32(seed + 900), b = builder(), bend = (y) => 0.3 * (y / H_BRO) ** 2;
  if (lod >= 2) { cross(b, lod === 2 ? 3 : 2, 6.6, H_BRO, 4, bend, seed); return b.geometry(); }
  const thin = lod === 0 ? 0 : 0.034, tips = [];
  const flare = rootFlare(mulberry32(seed + 5), 1.1);
  for (const { pts: pts0, rad: rad0 } of sk.chains) {
    let pts = pts0, rad = rad0;
    if (lod === 0 && pts0[0][1] < 0.01) { // gövde: kök yayılımı için dipte sık halkalar
      pts = [[pts0[0][0], -0.3, pts0[0][2]]]; rad = [rad0[0]];
      for (let i = 0; i < pts0.length; i++) { pts.push(pts0[i]); rad.push(rad0[i]); if (i < 4) for (let q = 1; q < 4; q++) { pts.push(mix3(pts0[i], pts0[i + 1], q / 4)); rad.push(lerp(rad0[i], rad0[i + 1], q / 4)); } }
    }
    const trunk = pts !== pts0;
    let e = rad.length - 1; while (e > 0 && rad[e] < thin) e--;
    if (e > 0) {
      const id = []; for (let i = 0; i <= e; i += lod === 0 ? 1 : 3) id.push(i); if (id[id.length - 1] !== e) id.push(e);
      const r0 = rad[1], sides = lod === 0 ? (trunk ? 26 : r0 > 0.15 ? 12 : r0 > 0.06 ? 7 : r0 > 0.022 ? 5 : 3) : r0 > 0.15 ? 6 : 3;
      tube(b, id.map((i) => pts[i]), id.map((i) => rad[i]), sides, mul(BARK_B, r0 > 0.15 ? 1 : 0.8), (p) => bend(Math.max(0, p[1])) + 0.012 * Math.max(0, Math.hypot(p[0], p[2]) - 0.5), 1, trunk ? flare : null);
    }
    const n = pts.length - 1; if (n < 1) continue;
    const at = (i) => { const j = clamp(i, 1, n); return { p: pts[j], d: norm([pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]]) }; };
    tips.push(at(n)); for (let i = n - 3; i > 1; i -= 3) if (rad[i] < 0.03) tips.push(at(i));
  }
  const every = lod === 0 ? 1 : Math.max(1, tips.length / 130);
  for (let q = 0; q < tips.length; q += every) {
    const { p, d } = tips[Math.floor(q)], size = (lod === 0 ? 0.64 : 1.14) * (0.75 + 0.5 * R()), cn = norm([(p[0] - sk.C[0]) / sk.rad[0], (p[1] - sk.C[1]) / sk.rad[1], (p[2] - sk.C[2]) / sk.rad[2]]), sw = bend(p[1]) + 0.1;
    // Sürgün kartı: dalın ucundan, dalın yönünde açılan ince çatallar; ikinci kart çapraz durur.
    if (twigs) for (let j = 0; j < (lod === 0 ? 2 : 1); j++) {
      const f = norm([d[0] + (R() - 0.5) * 0.7, d[1] + (R() - 0.5) * 0.7 + 0.12, d[2] + (R() - 0.5) * 0.7]), h = norm([R() - 0.5, R() - 0.5, R() - 0.5]), s = norm([f[1] * h[2] - f[2] * h[1], f[2] * h[0] - f[0] * h[2], f[0] * h[1] - f[1] * h[0]]), rnd = R(), L = size * 1.9;
      const c = [[0, -1], [1, -1], [1, 1], [0, 1]].map(([u, v]) => b.v([p[0] + f[0] * L * u + s[0] * size * v, p[1] + f[1] * L * u + s[1] * size * v, p[2] + f[2] * L * u + s[2] * size * v], cn, u, v * 0.5 + 0.5, BARK_B, 1, sw + 0.08 * u, rnd, 5));
      b.quad(c[0], c[1], c[2], c[3]);
    }
    // Yaprak kartları
    const inner = clamp(Math.hypot((p[0] - sk.C[0]) / sk.rad[0], (p[1] - sk.C[1]) / sk.rad[1], (p[2] - sk.C[2]) / sk.rad[2])), pTone = 0.8 + 0.35 * R(), pWarm = R();
    for (let j = 0; j < (lod === 0 ? 2 : 2); j++) {
      const o = [p[0] + (R() - 0.3) * d[0] * size + (R() - 0.5) * size, p[1] + (R() - 0.3) * d[1] * size + (R() - 0.5) * size, p[2] + (R() - 0.3) * d[2] * size + (R() - 0.5) * size], dd = norm([R() - 0.5, R() - 0.5, R() - 0.5]);
      const f = norm([cn[0] * 0.6 + dd[0], cn[1] * 0.6 + dd[1], cn[2] * 0.6 + dd[2]]), ref = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t1 = norm([f[1] * ref[2] - f[2] * ref[1], f[2] * ref[0] - f[0] * ref[2], f[0] * ref[1] - f[1] * ref[0]]), t2 = [f[1] * t1[2] - f[2] * t1[1], f[2] * t1[0] - f[0] * t1[2], f[0] * t1[1] - f[1] * t1[0]];
      const nrm = norm([cn[0] * 0.7 + dd[0] * 0.5, cn[1] * 0.7 + dd[1] * 0.5 + 0.2, cn[2] * 0.7 + dd[2] * 0.5]), k = size * (lod === 0 ? 0.95 : 1.05), lit = (0.55 + 0.45 * inner) * (0.62 + 0.42 * clamp(cn[1] * inner + 0.55)) * (0.85 + 0.3 * R()) * pTone, col = mix3([0.5, 0.57, 0.45], mix3(ONE, [1.16, 1.1, 0.72], pWarm * pWarm * 0.7), clamp(inner * 1.2 - 0.2)).map((v) => v * lit), rnd = R();
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => b.v([o[0] + (t1[0] * u + t2[0] * v) * k, o[1] + (t1[1] * u + t2[1] * v) * k, o[2] + (t1[2] * u + t2[2] * v) * k], nrm, u * 0.5 + 0.5, v * 0.5 + 0.5, col, 1, sw + 0.08, rnd, 2));
      b.quad(c[0], c[1], c[2], c[3]);
    }
  }
  if (lod === 0 && twigs) driftRing(b, 0.44, R);
  return b.geometry();
}

/** Mevsimli çalı: yaprak kartlarının altında yerden yelpaze gibi açılan ince sürgünler (yaprak dökülünce geriye onlar kalır). */
function seasonalShrubGeometry(seed) {
  const leafy = shrubGeometry(seed), R = mulberry32(seed + 77), b = builder();
  for (let i = 0; i < 26; i++) {
    const az = R() * TAU, el = 0.75 + 0.7 * R(), f = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], s = norm([-f[2] + (R() - 0.5), (R() - 0.5) * 0.6, f[0] + (R() - 0.5)]), L = 1 + 0.75 * R(), w = 0.34 + 0.2 * R(), o = [Math.cos(az) * 0.15 * R(), 0, Math.sin(az) * 0.15 * R()], rnd = R();
    const c = [[0, -1], [1, -1], [1, 1], [0, 1]].map(([u, v]) => b.v([o[0] + f[0] * L * u + s[0] * w * v, o[1] + f[1] * L * u + s[1] * w * v, o[2] + f[2] * L * u + s[2] * w * v], norm([f[0] * 0.5, 0.8, f[2] * 0.5]), u, v * 0.5 + 0.5, mul(BARK_C, 1.3), 1, 0.05 * u, rnd, 5));
    b.quad(c[0], c[1], c[2], c[3]);
  }
  const twigs = b.geometry(), out = new THREE.BufferGeometry(), nv = leafy.attributes.position.count;
  for (const k of ['position', 'normal', 'uv', 'aCol', 'aData']) { const p = leafy.attributes[k], q = twigs.attributes[k], a = new Float32Array(p.array.length + q.array.length); a.set(p.array); a.set(q.array, p.array.length); out.setAttribute(k, new THREE.BufferAttribute(a, p.itemSize)); }
  out.setIndex([...leafy.index.array, ...Array.from(twigs.index.array, (i) => i + nv)]);
  return out;
}

/** Dökülmüş yapraklar: yere serili, kenarları kıvrık tek tek yapraklardan bir avuç. */
function litterGeometry(seed) {
  const R = mulberry32(seed), b = builder();
  for (let i = 0; i < 16; i++) {
    const az = R() * TAU, r = 0.42 * Math.sqrt(R()), l = 0.03 + 0.032 * R(), w = l * (0.55 + 0.25 * R()), tilt = (R() - 0.5) * 0.9, curl = l * (0.15 + 0.5 * R()), ca = Math.cos(az), sa = Math.sin(az), o = [Math.cos(i * 2.4) * r, 0.012 + 0.03 * R(), Math.sin(i * 2.4) * r], rnd = R();
    const row = [-1, 0, 1].map((v) => [-1, 1].map((u) => b.v([o[0] + ca * l * u - sa * w * v, o[1] + tilt * l * u * 0.5 + curl * v * v, o[2] + sa * l * u + ca * w * v], norm([sa * v * 0.5, 1, -ca * v * 0.5]), u * 0.5 + 0.5, v * 0.5 + 0.5, ONE, 1, 0, rnd, 6)));
    b.quad(row[0][0], row[0][1], row[1][1], row[1][0]); b.quad(row[1][0], row[1][1], row[2][1], row[2][0]);
  }
  return b.geometry();
}

/** Orman tabanının döküntüsü: yere düşmüş kırık dallar, kabuk parçaları ve ladin kozalakları. */
function debrisGeometry(seed) {
  const R = mulberry32(seed), b = builder();
  for (let i = 0; i < 4; i++) {
    const a = R() * TAU, L = 0.18 + 0.5 * R(), o = [(R() - 0.5) * 0.9, 0.02 + 0.02 * R(), (R() - 0.5) * 0.9], c = Math.cos(a), s = Math.sin(a), r = 0.004 + 0.012 * R() * L, k = (R() - 0.5) * 0.5;
    const P = (u) => [o[0] + c * L * u - s * k * L * u * u, o[1] + 0.05 * L * Math.sin(u * 3 + i), o[2] + s * L * u + c * k * L * u * u], col = mul(mix3(BARK_C, BARK_B, R()), 0.7 + 0.5 * R());
    tube(b, [0, 0.33, 0.66, 1].map(P), [r, r * 0.9, r * 0.7, r * 0.35], 5, col, () => 0, 0.06);
    for (let j = 0; j < 2; j++) { const u = 0.3 + 0.5 * R(), p = P(u), an = a + (R() < 0.5 ? 1 : -1) * (0.5 + 0.5 * R()), l = L * 0.35; tube(b, [p, [p[0] + Math.cos(an) * l, p[1] + 0.12 * l, p[2] + Math.sin(an) * l]], [r * 0.55, r * 0.2], 3, col, () => 0, 0.06); }
  }
  // Kozalak: pul pul bir iğ; halkaların yarıçapı testere dişi gibi oynar.
  for (let i = 0; i < 2; i++) {
    const a = R() * TAU, L = 0.09 + 0.04 * R(), o = [(R() - 0.5) * 0.8, 0.022, (R() - 0.5) * 0.8], n = 10;
    tube(b, Array.from({ length: n + 1 }, (_, k) => [o[0] + Math.cos(a) * L * (k / n), o[1], o[2] + Math.sin(a) * L * (k / n)]), Array.from({ length: n + 1 }, (_, k) => 0.019 * Math.sin(Math.PI * (0.08 + 0.88 * k / n)) ** 0.7 * (k % 2 ? 1.12 : 0.82)), 7, lin('#7a5233'), () => 0, 0.06);
  }
  return b.geometry();
}

/** Tuvali veri dokusuna çevirir (renk uzayı yok: kanallar ölçüdür). */
function canvasTexture(ctx2d) {
  const { width: w, height: h } = ctx2d.canvas, t = new THREE.DataTexture(new Uint8Array(ctx2d.getImageData(0, 0, w, h).data), w, h, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/**
 * Kış dokuları. twig: ince sürgünler; kırmızı/yeşil kanal çizginin yan yüzünün kart düzlemindeki yönüdür (kar, kart nasıl durursa dursun gerçek
 * üst kenara konur), mavi ton, alfa örtü. bare: iskeletin yandan görünüşü; kırmızı ton, yeşil kar tutan üst kenar, alfa örtü.
 */
function winterTextures(seed, sk) {
  const R = mulberry32(seed * 11 + 5), S = 1024;
  const raster = (w, h, segs, enc) => {
    // Kalem: her parça uzaklık alanıyla taranır; örtü kenarda yumuşaktır, sonra gelen kalın parça üste yazar.
    const out = new Uint8Array(w * h * 4);
    for (const s of segs) {
      const [x0, y0, x1, y1, r0, r1] = s, m = Math.max(r0, r1) + 1.5, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - m)); y <= Math.min(h - 1, Math.ceil(Math.max(y0, y1) + m)); y++) for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - m)); x <= Math.min(w - 1, Math.ceil(Math.max(x0, x1) + m)); x++) {
        const u = clamp(((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / L2), ex = x + 0.5 - x0 - dx * u, ey = y + 0.5 - y0 - dy * u, d = Math.hypot(ex, ey), r = lerp(r0, r1, u), a = clamp(r - d + 0.5), i = (y * w + x) * 4;
        if (a <= 0 || (a < 1 && a * 255 < out[i + 3])) continue;
        enc(out, i, ex / Math.max(r, 0.6), ey / Math.max(r, 0.6), s); out[i + 3] = Math.max(out[i + 3], Math.round(a * 255));
      }
    }
    // Örtüsüz pikseller komşularının değerini alır: küçültülmüş düzeylerde renk kaymaz.
    const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  const q8 = (v) => Math.round(clamp(v) * 255);
  const twigs = [];
  const grow = (x, y, a, len, r, depth, segs, sx, sy, up) => {
    const n = Math.max(2, Math.round(len / 34)); let px = x, py = y, an = a;
    for (let i = 0; i < n; i++) {
      an += (R() - 0.5) * 0.34 + up * Math.sin(Math.PI / 2 * Math.sign(sy) - an) * 0.05; const l = len / n, nx = px + Math.cos(an) * l * sx, ny = py + Math.sin(an) * l * Math.abs(sy), ra = r * (1 - 0.6 * i / n), rb = r * (1 - 0.6 * (i + 1) / n);
      segs.push([px, py, nx, ny, ra, rb, R()]); px = nx; py = ny;
      if (depth > 0 && i < n - 1 && R() < 0.92) grow(px, py, an + (i % 2 ? 1 : -1) * (0.45 + 0.4 * R()), len * (0.62 - 0.3 * i / n) * (0.8 + 0.4 * R()), rb * 0.72, depth - 1, segs, sx, sy, up);
    }
  };
  grow(0, S / 2, 0, S * 0.94, 6, 2, twigs, 1, 1, 0);
  const twig = raster(S, S, twigs, (o, i, nx, ny, s) => { o[i] = q8(nx * 0.5 + 0.5); o[i + 1] = q8(ny * 0.5 + 0.5); o[i + 2] = q8(0.55 + 0.4 * s[6]); });
  // Yandan görünüş: 13,2 × 17 m → 1024 × 1024.
  const kx = S / 13.2, ky = S / H_BRO, segs = [];
  for (const { pts, rad } of sk.chains) {
    for (let i = 1; i < pts.length; i++) segs.push([S / 2 + pts[i - 1][0] * kx, pts[i - 1][1] * ky, S / 2 + pts[i][0] * kx, pts[i][1] * ky, Math.max(0.8, rad[i - 1] * kx), Math.max(0.65, rad[i] * kx), R()]);
    const n = pts.length - 1; for (let j = n; j > Math.max(1, n - 7); j -= 3) grow(S / 2 + pts[j][0] * kx, pts[j][1] * ky, Math.atan2(pts[j][1] - pts[j - 1][1], pts[j][0] - pts[j - 1][0]) + (R() - 0.5), 62, 0.75, 1, segs, 1, 1, 0.4);
  }
  segs.sort((p, q) => p[4] - q[4]);
  const bare = raster(S, S, segs, (o, i, nx, ny, s) => { const flat = Math.abs(s[2] - s[0]) / (Math.hypot(s[2] - s[0], s[3] - s[1]) + 1e-3); o[i] = q8(0.45 + 0.4 * s[6] - 0.25 * nx); o[i + 1] = q8((0.25 + 0.75 * flat) * clamp(0.55 + 0.9 * ny)); o[i + 2] = 0; });
  return { twig, bare };
}

// ─────────────────────────────────────────── Gölgelendirici parçaları ───────────────────────────────────────────


// Yer sisinin deseni: iri öbekler ve ince tutamlar; uFogL.w (0…1) öbekleri belirginleştirir (aralarında açıklık kalır).
const MIST = /* glsl */ `
  float fMist(vec2 xz) {
    float a = fNoise(xz * 0.0045 + uFogTime * vec2(0.012, 0.005)), b = fNoise(xz * 0.021 - uFogTime * vec2(0.01, 0.02));
    return mix(0.45 + 1.1 * a * (0.6 + 0.8 * b), 2.6 * smoothstep(0.3, 0.72, a * 0.72 + b * 0.28 + 0.12 * fNoise(xz * 0.071 + uFogTime * 0.03)), uFogL.w);
  }`;

// Sis: tekdüze pus + yere çöken, yükseklikle üstel azalan sis (ışın boyunca kapalı biçimde tümlenir). Rengi o yöndeki
// ufkun rengidir (gökyüzü küpünden): uzak sırtlar dikişsiz biçimde göğe karışır, güneş yönünde sis ısınır.
const FOG = /* glsl */ `
  uniform samplerCube uSkyCube; uniform vec4 uFogP, uFogL; uniform vec3 uFogTint, uFogWarm, uFogDir; uniform float uFogTime, uFogMax, uFogNear;
  ${MIST}
  // Üstel bir katmanın ışın boyunca kapalı biçimli tümlevi: c0 yoğunluk, k azalma, base taban yüksekliği.
  float fSlab(float c0, float k, float base, vec3 ro, vec3 rd, float d) {
    float c = c0 * exp(-k * clamp(ro.y - base, -30.0, 4000.0)), e = k * rd.y * d;
    return c * d * (abs(e) > 1e-3 ? (1.0 - exp(-e)) / e : 1.0 - 0.5 * e);
  }
  float fFogTau(vec3 ro, vec3 rd, float d, vec2 mistAt) {
    return uFogP.x * d + fSlab(uFogP.y, uFogP.z, uFogP.w, ro, rd, d) * (uFogP.y > 0.0 ? fMist(mistAt) : 0.0) + fSlab(uFogL.x, uFogL.y, uFogL.z, ro, rd, d);
  }
  vec3 fFog(vec3 col, vec3 wp) {
    vec3 rd = wp - cameraPosition; float d = length(rd); rd /= max(d, 1e-4);
    // Sisin deseni, ışının sis katmanına girdiği yerden sonraki bölümünde örneklenir: yukarıdan bakınca öbekler yere çakılı kalır.
    float fIn = rd.y < -1e-4 ? clamp((cameraPosition.y - uFogP.w - 1.5 / uFogP.z) / -rd.y, 0.0, d) : 0.0;
    /* uFogNear (metre; 0 = kapalı): kameranın yakınındaki hava açıktır, sis derinlikte birikir. Optik kalınlık d / (d + yakın) ile çarpılır: ön plan gerçek siyahını korur, uzak olduğu gibi puslanır. */
    float f = 1.0 - exp(-fFogTau(cameraPosition, rd, d, cameraPosition.xz + rd.xz * mix(fIn, d, 0.7)) * d / (d + uFogNear));
    // Yakında sis ufkun rengindedir; çok uzakta bakılan yöndeki göğün rengine yaklaşır: sisin yuttuğu uzak dağlar gökte parlak bir leke bırakmaz.
    float fFar = smoothstep(500.0, 2200.0, d);
    vec3 sky = min(textureLod(uSkyCube, normalize(vec3(rd.x, mix(0.04 + 0.3 * max(rd.y, 0.0), max(rd.y, 0.015), fFar), rd.z)), 3.0 - 1.8 * fFar).rgb, vec3(uFogMax));
    // Güneşe doğru sis ısınır, ters yönde serin kalır.
    return mix(col, sky * mix(uFogTint, uFogWarm, smoothstep(-0.35, 0.95, dot(rd, uFogDir))), f);
  }`;

// Işık demetleri: güneşe dik düzlemde bir gürültü maskesi; sırtın ardındaki ağaçların ve bulutların böldüğü ışığı taklit eder.
// Hem hacimsel huzmelere hem yüzeylerin güneş ışığına uygulanır: demetler yere ışık havuzları olarak düşer.
const SHAFT = /* glsl */ `
  uniform vec3 uShaftA, uShaftB; uniform vec4 uShaft;
  float fShaft(vec3 p) {
    if (uShaft.x <= 0.0) return 1.0;
    vec2 q = vec2(dot(p, uShaftA), dot(p, uShaftB)) + uShaft.zw;
    float n = fNoise(q) * 0.62 + fNoise(q * vec2(2.7, 2.3) + 5.3) * 0.38;
    return mix(1.0, 0.03 + 1.4 * smoothstep(uShaft.y, uShaft.y + 0.2, n), uShaft.x);
  }`;
const LIGHTS = (extra = '') => THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= fShaft(vFW) * fDapple(vFW, 0.0);') + extra;

// Rüzgâr: esneklik (metre) köşe verisinden gelir; büyük ölçekli bir sağanak dalgası ormanın üstünden geçer.
const WIND = /* glsl */ `
  uniform float uTime; uniform vec3 uWind;
  vec3 fWind(vec3 wp, vec3 origin, float w) {
    float ph = origin.x * 0.31 + origin.z * 0.47;
    float gust = 0.55 + 0.45 * sin(uTime * 0.55 - dot(wp.xz, uWind.xz) * 0.03 + 2.0 * sin(wp.x * 0.011 + wp.z * 0.007));
    float s = sin(uTime * 1.25 + ph) * 0.6 + sin(uTime * 2.6 + ph * 1.7 + wp.y * 0.35) * 0.3;
    vec3 off = vec3(uWind.x, 0.0, uWind.z) * (w * uWind.y * gust * (0.45 + 0.55 * s));
    off.y = w * uWind.y * gust * 0.22 * sin(uTime * 3.1 + ph * 2.3 + wp.x * 0.9 + wp.z * 0.7);
    return off;
  }`;

// Kart dokuları: dal, yaprak öbeği ve eğrelti tuvale çizilir (renk ve örtü ayrı tuvallerde: kenarlarda koyu saçak olmaz).
function plantTextures(seed, seasonal = false) {
  const R = mulberry32(seed * 5 + 3), rr = (a, b) => a + (b - a) * R();
  const aux = {};
  const sprite = (w0, h0, bg, draw, k = 1, auxName = null) => {
    const w = w0 * k, h = h0 * k;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.scale(k, k); return x; };
    const col = mk(), msk = mk(), ax = seasonal && auxName ? mk() : null; let nth = 0;          // ax: yaprağın düşme sırası ya da kar tutan üst kenarlar (yalnız mevsimli ormanda)
    if (ax) { ax.fillStyle = auxName === 'conifer' ? '#000' : '#808080'; ax.fillRect(0, 0, w0, h0); }
    col.fillStyle = bg; col.fillRect(0, 0, w0, h0); msk.fillStyle = '#000'; msk.fillRect(0, 0, w0, h0);
    let auxLine = false; const grey = (v) => { const q = Math.round(v * 255); return `rgb(${q},${q},${q})`; };
    const both = (color, fn) => { for (const [c, s] of ax ? [[col, color], [msk, '#fff'], [ax, auxName === 'conifer' ? '#000' : grey(auxLine ? 1 : 0.02 + 0.96 * ihash(nth++, 7, seed))]] : [[col, color], [msk, '#fff']]) { c.strokeStyle = c.fillStyle = s; c.lineCap = 'round'; c.beginPath(); fn(c); } };
    draw({
      line: (x0, y0, x1, y1, width, color) => { auxLine = true; both(color, (c) => { c.lineWidth = width; c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }); auxLine = false; },
      snow: (x0, y0, x1, y1, width, v) => { if (!ax) return; ax.strokeStyle = grey(v); ax.lineCap = 'round'; ax.lineWidth = width; ax.beginPath(); ax.moveTo(x0, y0); ax.lineTo(x1, y1); ax.stroke(); },
      // Sivri uçlu yaprak: (x, y) sapı, a yönü, l boyu, k eni.
      leaf: (x, y, a, l, k, color) => both(color, (c) => { const ca = Math.cos(a), sa = Math.sin(a), mx = x + ca * l * 0.45, my = y + sa * l * 0.45, ex = x + ca * l, ey = y + sa * l; c.moveTo(x, y); c.quadraticCurveTo(mx - sa * l * k, my + ca * l * k, ex, ey); c.quadraticCurveTo(mx + sa * l * k, my - ca * l * k, x, y); c.fill(); }),
      tint: (color, alpha, fn) => { col.strokeStyle = color; col.globalAlpha = alpha; col.beginPath(); fn(col); col.stroke(); col.globalAlpha = 1; },
    });
    const a = col.getImageData(0, 0, w, h).data, m = msk.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { out[i * 4] = a[i * 4]; out[i * 4 + 1] = a[i * 4 + 1]; out[i * 4 + 2] = a[i * 4 + 2]; out[i * 4 + 3] = m[i * 4]; }
    if (ax) aux[auxName] = canvasTexture(ax);
    const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  const hsl = (h, s, l) => `hsl(${h.toFixed(0)},${s.toFixed(0)}%,${l.toFixed(0)}%)`;
  // Ladin dalı: ana sürgün, öne eğik yan sürgünler, hepsinin üstünde sık iğneler; uçlar taze ve açık.
  const frond = sprite(1024, 512, '#24452a', ({ line }) => {
    const needles = (x0, y0, x1, y1, len, fresh) => {
      const L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0), n = Math.ceil(L / 4);
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        const u = i / n, x = lerp(x0, x1, u), y = lerp(y0, y1, u), na = a + s * rr(0.75, 1.2), l = len * rr(0.7, 1.15) * (1 - 0.35 * u), k = clamp(fresh * (u * 1.3 - 0.35) + rr(-0.15, 0.15));
        line(x, y, x + Math.cos(na) * l, y + Math.sin(na) * l, 2.6, hsl(lerp(146, 104, k), lerp(46, 58, k), lerp(13, 33, k) + rr(-3, 4)));
      }
    };
    const twig = (x, y, a, len, depth) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      if (depth < 2 && len > 60) for (let d = 0.25 + R() * 0.15; d < 0.85; d += rr(0.16, 0.26)) for (const s of [-1, 1]) if (R() < 0.8) twig(lerp(x, ex, d), lerp(y, ey, d), a + s * rr(0.5, 0.8), len * (1 - d) * rr(0.45, 0.7), depth + 1);
      needles(x, y, ex, ey, depth ? 12 : 14, depth ? 1 : 0.6);
      line(x, y, ex, ey, depth ? 2.2 : 4.5, '#3c2c1e');
    };
    for (let x = 28; x < 960; x += rr(44, 68)) for (const s of [-1, 1]) {
      const env = 205 * (0.22 + 0.78 * (1 - x / 1024) ** 0.62) * sstep(0, 150, x), a = s * rr(0.62, 0.9), len = (env / Math.sin(Math.abs(a))) * rr(0.78, 1) - 12;
      if (len > 22) twig(x + rr(-8, 8), 256, a, len, 1);
    }
    twig(0, 256, 0, 1000, 0);
  }, 2);
  // Yakın ladinin sürgünü: seyrek, okunaklı. Her sürgün tek tek iğnelerle kaplıdır: yanlara açılan iki sıra, üstte bakana doğru kısalan bir sıra; aralarından gök görünür.
  const sprig = sprite(1024, 512, '#1f3a22', ({ line }) => {
    const shoot = (x0, y0, a, len, young) => {
      const n = Math.ceil(len / 3.6), ca = Math.cos(a), sa = Math.sin(a), bow = rr(-0.1, 0.1), P = (u) => [x0 + ca * len * u - sa * bow * len * u * u, y0 + sa * len * u + ca * bow * len * u * u];
      for (const pass of [0, 1, 2]) for (let i = 0; i <= n; i++) {
        const u = i / n, [x, y] = P(u), s = pass === 2 ? (R() < 0.5 ? -1 : 1) : pass ? 1 : -1, na = a + s * (pass === 2 ? rr(0.1, 0.55) : rr(0.6, 1.15)) * (1 - 0.35 * u), l = (pass === 2 ? rr(8, 14) : rr(12, 22)) * (1 - 0.3 * u ** 3), k = clamp(young * (0.2 + 0.8 * u) + rr(-0.2, 0.2));
        line(x, y, x + Math.cos(na) * l, y + Math.sin(na) * l, 1.7, hsl(lerp(150, 98, k), lerp(30, 46, k), lerp(11, 27, k) + (pass === 2 ? 6 : 0) + rr(-3, 4)));
        if (pass === 1 && i % 6 === 0 && u < 0.96) { const [nx, ny] = P(Math.min(1, u + 6 / n)); line(x, y, nx, ny, lerp(5, 2, u), '#4a3626'); }
      }
    };
    for (let x = 40, k = 0; x < 940; x += rr(18, 46), k++) {
      const s = k % 2 ? 1 : -1, l = 262 * (1 - x / 1080) ** 0.75 * sstep(-60, 170, x) * rr(0.5, 1), a = s * rr(0.55, 1);
      if (l > 110) for (const [u, v] of [[rr(0.3, 0.45), 1], [rr(0.5, 0.65), -1]]) shoot(x + Math.cos(a) * l * u, 256 + Math.sin(a) * l * u, a + v * rr(0.55, 0.85), l * rr(0.22, 0.38), 0.95);
      shoot(x, 256, a, l, 0.85);
    }
    shoot(0, 256, 0, 985, 0.7);
  });
  // Yaprak öbeği: bir sürgünün çevresine dizilmiş, üst üste binen yapraklar; alttakiler koyu.
  const leaf = sprite(512, 512, '#2c4d1c', ({ leaf: lf, tint }) => {
    const leaves = [];
    // Yapraklar, yönü ve tonu ayrı küçük dalcıklara dizilir: öbeğin kıyısı girintili, aralarından arkadaki koyuluk görünür.
    for (let t = 0; t < 19; t++) {
      const pa = t * 2.39996 + rr(-0.3, 0.3), pr = 176 * Math.sqrt((t + 0.3) / 19) * rr(0.85, 1.1), a0 = pa + rr(-1.2, 1.2), L = rr(62, 96), x0 = 256 + Math.cos(pa) * pr - Math.cos(a0) * L * 0.5, y0 = 256 + Math.sin(pa) * pr - Math.sin(a0) * L * 0.5, tone = R();
      for (let q = 0; q < 9; q++) { const u = q / 8, sg = q === 8 ? 0 : q % 2 ? 1 : -1, a = a0 + sg * rr(0.6, 1.15); leaves.push([x0 + Math.cos(a0) * L * u + Math.cos(a) * 17, y0 + Math.sin(a0) * L * u + Math.sin(a) * 17, a, rr(38, 56), clamp(tone * 0.6 + 0.5 * R() - 0.05)]); }
    }
    leaves.sort((p, q) => p[4] - q[4]);
    for (const [x, y, a, l, k] of leaves) {
      lf(x - Math.cos(a) * l * 0.5, y - Math.sin(a) * l * 0.5, a, l, rr(0.26, 0.36), hsl(lerp(124, 92, k) + rr(-6, 6), lerp(44, 54, k), lerp(9, 24, k)));
      tint(hsl(84, 42, lerp(22, 38, k)), 0.5, (c) => { c.lineWidth = 1.4; c.moveTo(x - Math.cos(a) * l * 0.45, y - Math.sin(a) * l * 0.45); c.lineTo(x + Math.cos(a) * l * 0.42, y + Math.sin(a) * l * 0.42); });
    }
  }, 1, 'leaf');
  // Eğrelti yaprağı: orta damar, iki yanında uca doğru kısalan yaprakçıklar. Her yaprakçık dolu bir mızrak biçimidir, kenarı
  // üst üste binen dişlerle tırtıklanır: aralarında boşluk kalmaz (ayrık benekler yakından örgü gibi görünüyordu).
  const fern = sprite(1024, 256, '#4a7a2a', ({ line, leaf: lf }) => {
    for (let x = 52; x < 1004; x += rr(15, 20)) for (const s of [-1, 1]) {
      const u = x / 1024, len = 118 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95) ** 0.8) * rr(0.82, 1) * (1 - 0.25 * u), a = s * rr(1.0, 1.32), ca = Math.cos(a), sa = Math.sin(a), k = R();
      const c = hsl(lerp(106, 84, k), lerp(48, 62, k), lerp(21, 37, k)), c2 = hsl(lerp(100, 80, k), lerp(50, 62, k), lerp(27, 43, k));
      if (len < 10) continue;
      lf(x, 128, a, len, 0.13, c);
      for (let d = 5; d < len * 0.93; d += 5.5) { const w = 15 * (1 - 0.72 * d / len) * rr(0.8, 1.15); for (const q of [-1, 1]) lf(x + ca * d, 128 + sa * d, a + q * rr(0.7, 1.0), w, 0.5, R() < 0.5 ? c : c2); }
      line(x, 128, x + ca * len * 0.9, 128 + sa * len * 0.9, 1.4, hsl(88, 44, lerp(30, 44, k)));
    }
    line(0, 128, 1010, 128, 3.5, '#5d6a2c');
  });
  // Uzak ağaçların yandan görünüşü. Ladin: sarkan dallar ve iğne püskülleri.
  const conifer = sprite(256, 512, '#1c3a22', ({ line, snow }) => {
    line(128, 508, 128, 30, 5, '#33271c');
    for (let i = 0; i < 150; i++) {
      const t = (i + R()) / 150, y = lerp(410, 16, t ** 0.85), len = ((1 - t) ** 0.95 * 104 + 5) * rr(0.5, 1.08), s = i % 2 ? 1 : -1, droop = lerp(0.5, -0.25, t) + rr(-0.12, 0.12), k = R();
      let px = 128, py = y;
      for (let j = 1; j <= 6; j++) {
        const u = j / 6, x = 128 + s * len * u, yy = y + len * (droop * u * u + 0.1 * u), c = hsl(lerp(146, 112, k * u), 48, lerp(9, 24, k) + 9 * u * u);
        line(px, py, x, yy, lerp(7, 2.5, u), c);
        for (let n = 0; n < 3; n++) { const fx = lerp(px, x, R()), fy = lerp(py, yy, R()); line(fx, fy, fx + s * rr(-2, 5), fy + rr(4, 13) * (1 - 0.4 * u), 2, hsl(142, 46, lerp(8, 20, R()))); }
        snow(px, py - 1.5, x, yy - 1.5, lerp(6, 3, u), 0.35 + 0.65 * ihash(i, j, seed + 3));                    // dalın üst kenarı karı tutar
        px = x; py = yy;
      }
    }
  }, 1, 'conifer');
  // Geniş yapraklı: gövde, çatallanan dallar ve yaprak öbeklerinden yuvarlak bir taç; altı ve içi koyu.
  const broad = sprite(512, 512, '#294a1c', ({ line, leaf: lf }) => {
    line(256, 510, 254, 300, 22, '#4a463c');
    for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.33 + rr(-0.1, 0.1), l = rr(110, 190); line(255, 330, 255 + Math.cos(a) * l, 330 + Math.sin(a) * l, 8, '#3f3b32'); }
    const blobs = [];
    for (let i = 0; i < 420; i++) { const a = R() * TAU, r = Math.sqrt(R()), x = 256 + Math.cos(a) * r * 238 * (0.9 + 0.1 * Math.sin(a * 5 + seed)), y = 196 + Math.sin(a) * r * 178; blobs.push([x, y, clamp(0.25 + 0.75 * r, 0, 1) * clamp(1.15 - (y - 20) / 420, 0.25, 1) * rr(0.6, 1)]); }
    blobs.sort((p, q) => p[2] - q[2]);
    for (const [x, y, k] of blobs) for (let j = 0; j < 7; j++) lf(x + rr(-15, 15), y + rr(-13, 13), R() * TAU, rr(13, 22), 0.34, hsl(lerp(124, 90, k) + rr(-5, 5), lerp(44, 54, k), lerp(7, 27, k) + rr(-2, 3)));
  }, 1, 'broad');
  return { frond, sprig, leaf, fern, conifer, broad, aux };
}

const PLANT_PARS_V = /* glsl */ `
  attribute vec4 aData; attribute vec3 aCol; attribute vec4 aInst;
  varying vec2 vCard; varying vec4 vData; varying float vFade;
  #ifdef F_LEAN
    vec3 vCol, vFW, vObj;
  #else
    varying vec3 vCol, vFW, vObj;
  #endif
  ${WIND}`;
const PLANT_PROJECT = /* glsl */ `
  vec4 mvPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
    vec3 fOrigin = (modelMatrix * instanceMatrix[3]).xyz; float fScale = length(instanceMatrix[0].xyz);
  #else
    vec3 fOrigin = modelMatrix[3].xyz; float fScale = 1.0;
  #endif
  vec4 fW = modelMatrix * mvPosition;
  fW.xyz += fWind(fW.xyz, fOrigin, aData.y * fScale);
  vFW = fW.xyz; vCard = uv; vData = aData; vObj = position * fScale; vFade = aInst.a;
  vCol = aCol * mix(vec3(1.0), aInst.rgb, step(0.5, aData.x));
  mvPosition = viewMatrix * fW;
  gl_Position = projectionMatrix * mvPosition;`;
const PLANT_PARS_F = /* glsl */ `
  varying vec2 vCard; varying vec4 vData; varying vec3 vCol; varying vec3 vFW; varying vec3 vObj; varying float vFade;
  uniform float uTransl, uFootK; uniform sampler2D tFrond, tSprig, tLeaf, tFern, tConifer, tBroad;
  ${NOISE}`;

// Yakın yüzeyler: kabuk, taş. Hepsi yükseklik (0…1) döndürür; normal, yüksekliğin metre cinsinden türevinden gelir.
const SURFACE = /* glsl */ `
  // Yükseklik türevi (metre/piksel) → bükülmüş normal (view uzayı).
  vec3 fTilt(vec3 N, vec2 dh) {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1);
    vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); vec3 n = abs(det) * N - g * min(1.0, 1.6 * abs(det) / max(length(g), 1e-9)); return dot(n, n) > 0.0 ? normalize(n) : N; /* kenardan gorulen yuzde det sifirdir */
  }
  // Çevre yönünde periyodik hücre deseni: x en yakın iki hücrenin uzaklık farkı (pulun kenarı 0), y pulun karması.
  vec2 fScales(vec2 p, float per) {
    vec2 i = floor(p), f = p - i; float a = 9.0, b = 9.0, id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(x, y), k = vec2(mod(c.x, per), c.y), o = vec2(x, y) + 0.15 + 0.7 * vec2(fHash(k), fHash(k + 31.7)) - f; float d = dot(o, o);
      if (d < a) { b = a; a = d; id = fHash(k + 7.3); } else if (d < b) b = d;
    }
    return vec2(sqrt(b) - sqrt(a), id);
  }
  // Kabuk. c: (çevre 0…1, gövde boyunca metre); w: ayrıntı payları (iri, ince). Ladin: üst üste binen ince pullar. Geniş yapraklı: birbirine
  // karışan eğik sırtların arasında derin yarıklar. tone: renk çarpanı.
  float fBark(vec2 c, float conifer, vec2 w, out vec3 tone) {
    if (w.x <= 0.0) { tone = (conifer > 0.5 ? vec3(0.84, 0.76, 0.68) : vec3(0.76, 0.73, 0.63)) * (0.8 + 0.4 * fNoiseP(c * vec2(11.0, 2.3), 11.0)); return 0.55; }   // uzakta desen ortalamaya erir
    float wv = fNoiseP(c * vec2(7.0, 1.1), 7.0), wv2 = fNoiseP(c * vec2(11.0, 2.3) + vec2(0.0, 9.0), 11.0), gr = mix(0.5, fNoiseP(c * vec2(140.0, 34.0), 140.0), w.y), h;
    if (conifer > 0.5) {
      // Pul: kenarı yumuşak, alt ucu gövdeden kalkık; sınırları gürültüyle kıvrılır, yer yer kaybolur.
      vec2 q = vec2(c.x * 12.0 + 1.6 * wv + 0.5 * wv2, c.y * 5.2 + 1.7 * wv2 + 0.5 * cos(c.x * 25.1)), s = fScales(q, 12.0), s2 = fScales(vec2(c.x * 29.0 + 2.6 * wv2, c.y * 15.0 + 2.0 * wv), 29.0);
      float e = smoothstep(0.0, 0.5, s.x + 0.35 * (wv - 0.4)), e2 = smoothstep(0.0, 0.45, s2.x);
      h = mix(0.55, e * (0.5 + 0.5 * s.y), w.x) * mix(1.0, 0.62 + 0.38 * e2, w.y) + 0.22 * (gr - 0.5);
      tone = mix(vec3(0.42, 0.34, 0.28), mix(vec3(1.02, 0.98, 0.94), vec3(1.22, 0.94, 0.74), s.y * s.y), clamp(h * 1.25, 0.0, 1.0)) * (0.8 + 0.45 * mix(0.5, s2.y, w.y) * e) * (0.75 + 0.5 * wv);
    } else {
      float a = c.x * 21.0, k = c.y * 1.7, f1 = abs(fract(a + k + 1.7 * wv + 0.6 * wv2) - 0.5), f2 = abs(fract(a - k + 1.5 * wv2 - 0.8 * wv + 0.3) - 0.5);
      float cr = fNoiseP(vec2(c.x * 34.0, c.y * 12.0 + 2.0 * wv), 34.0), fur = smoothstep(0.0, 0.3, min(f1, f2) + 0.2 * (cr - 0.35));
      h = mix(0.6, fur * (0.72 + 0.28 * smoothstep(0.2, 0.55, cr)), w.x) + 0.2 * (gr - 0.5) * (0.4 + 0.6 * fur);
      tone = mix(vec3(0.30, 0.25, 0.19), vec3(1.10, 1.08, 0.94), clamp(h, 0.0, 1.0)) * (0.8 + 0.45 * cr);
    }
    // Liken: gövdeye yapışmış soluk lekeler.
    float li = fNoiseP(c * vec2(17.0, 6.5) + vec2(0.0, 40.0), 17.0) * 0.62 + mix(0.5, fNoiseP(c * vec2(61.0, 24.0), 61.0), w.y) * 0.38;
    tone = mix(tone, vec3(1.55, 1.75, 1.45) * (0.7 + 0.5 * gr), smoothstep(0.62, 0.7, li) * 0.6 * w.x);
    return h;
  }
  // Taş: tabakalar, çatlaklar, tane; q kayanın kendi metresi.
  float fStone(vec3 q, float w, out vec3 tone) {
    vec2 r = q.xz * 1.7 + q.y * vec2(0.9, -1.3); float wa = fNoise(r * 1.3 + 4.0), st = fNoise(vec2(q.y * 7.0 + 2.2 * wa + q.x * 0.8, wa * 3.0));
    float ck = min(abs(fNoise(r * 1.9 + 1.1 * wa) - 0.5), 0.7 * abs(fNoise(r.yx * 4.3 + 9.0) - 0.5) + 0.02), gr = mix(0.5, fNoise(q.xy * 46.0 + q.z * 37.0) * 0.6 + fNoise(q.zy * 97.0 + q.x * 71.0) * 0.4, w);
    float li = fNoise(r * 4.6 + 20.0) * 0.6 + fNoise(r * 15.0) * 0.4, crack = smoothstep(0.0, 0.045, ck);
    tone = mix(vec3(0.118, 0.112, 0.104), vec3(0.245, 0.235, 0.215), st * 0.7 + 0.3 * wa) * (0.35 + 0.65 * crack) * (0.55 + 0.9 * gr);
    tone = mix(tone, mix(vec3(0.33, 0.35, 0.28), vec3(0.42, 0.33, 0.13), step(0.62, fNoise(r * 0.9 + 50.0))) * (0.6 + 0.8 * gr), smoothstep(0.58, 0.64, li) * 0.7);
    return 0.45 * crack + 0.3 * st + 0.3 * gr;
  }`;

// Ayrıntı düzeyleri arasında geçiş: iki düzey birbirini tamamlayan noktalı desenlerle aynı anda çizilir.
const PLANT_CUT = /* glsl */ `
  float fKind = floor(vData.x + 0.5), fN = fHash(gl_FragCoord.xy + 37.0 * vData.z), fA = 1.0, fCut = 0.5; vec4 fTex = vec4(1.0);
  // Yaprak ve dal kartları bütün olarak belirip kaybolur; gövde ve uzak panolar nokta nokta (parlak gökte nokta deseni göze batar).
  if (fKind == 1.0 && vData.w < 2.5) fN = fHash(vec2(floor(vData.z * 997.0 + 0.5), 7.0));
  if (vFade >= 0.0 ? fN >= vFade : fN < 1.0 + vFade) { F_KILL }
  vec2 fDx = dFdx(vCard) * uFootK, fDy = dFdy(vCard) * uFootK;   // ayak izi kompozisyonun kendi pikselidir (bkz. uFootK)
  if (fKind == 1.0) {
    if (vData.w < 0.295) fTex = textureGrad(tFrond, vCard, fDx, fDy); else if (vData.w < 0.5) fTex = textureGrad(tSprig, vCard, fDx, fDy); else if (vData.w < 1.5) fTex = textureGrad(tFern, vCard, fDx, fDy); else if (vData.w < 2.5) fTex = textureGrad(tLeaf, vCard, fDx, fDy);
    else if (vData.w < 3.5) fTex = textureGrad(tConifer, vec2(vCard.x, 1.0 - vCard.y), fDx, fDy); else fTex = textureGrad(tBroad, vec2(vCard.x, 1.0 - vCard.y), fDx, fDy);
    // Uzakta doku bulanır, örtü erir: eşiği düşürerek kütleyi koru (dallar incelip kaybolmaz).
    fCut = mix(0.5, vData.w > 2.5 ? 0.1 : 0.22, smoothstep(0.003, 0.03, length(fDx) + length(fDy)));
    fA = clamp((fTex.a - fCut) / max(fwidth(fTex.a) * 1.4, 0.03) + 0.5, 0.0, 1.0);
  }`;

// Yalın kesim: gölge haritası ve huzmelerin yarı çözünürlüklü derinliği. Bütün kart örtüleri tek bir küçük doku dizisindedir (r örtü, g yaprağın düşme
// sırası, b yapraksız iskelet): dal, gürültü ve renk hesabı yoktur, tek okuma yeter. Gölge haritasının gözü (~4 cm) iğneden zaten iridir.
const LEAN_V = (seasonal) => /* glsl */ `
  #define F_LEAN
  ${PLANT_PARS_V}
  ${seasonal ? 'flat varying float vTree; float fScaleF; uniform vec4 uSeason;' : ''}
  uniform vec3 uSunA, uSunB; varying vec2 vSun;
  void main() { vec3 transformed = position; ${seasonal ? PLANT_PROJECT_SEASON : PLANT_PROJECT} vSun = vec2(dot(vFW, uSunA), dot(vFW, uSunB)); }`;
const LEAN_F = (seasonal) => /* glsl */ `
  precision highp sampler2DArray;
  varying vec2 vCard; varying vec4 vData; varying float vFade; uniform sampler2DArray tCut; uniform float uThin; varying vec2 vSun; ${seasonal ? 'flat varying float vTree; uniform vec4 uSeason;' : ''}
  ${NOISE}
  void main() {
    float fKind = floor(vData.x + 0.5);
    if (vFade != 1.0) { float fN = fKind == 1.0 && vData.w < 2.5 ? fHash(vec2(floor(vData.z * 997.0 + 0.5), 7.0)) : fHash(gl_FragCoord.xy + 37.0 * vData.z); if (vFade >= 0.0 ? fN >= vFade : fN < 1.0 + vFade) discard; }
    // Seyrek gölge: kartların bir bölümü ve güneşe dik düzlemde bir gürültünün açtığı delikler gölge düşürmez. Delikler ışın boyunca üst üste gelir:
    // güneş bütün taçların arasından yere ve gövdelere benek benek iner.
    if (fKind == 1.0 && uThin > 0.0 && (fHash(vec2(floor(vData.z * 613.0 + 0.5), 3.0)) < 0.4 * uThin || fNoise(vSun * 0.16) * 0.62 + fNoise(vSun * 0.43 + 5.3) * 0.38 > 1.0 - 0.62 * uThin)) discard;
    if (fKind == 1.0 && vData.w < 5.5) {
      float fPar = floor(vData.w + 0.5), foot = length(dFdx(vCard)) + length(dFdy(vCard)); bool side = fPar > 2.5 && fPar < 4.5;
      vec3 c = texture(tCut, vec3(vCard, fPar == 0.0 ? step(0.295, vData.w) : fPar + 1.0)).rgb; float cut = mix(0.5, side ? 0.1 : 0.22, smoothstep(0.003, 0.03, foot));
      ${seasonal ? `if (fPar == 2.0 || fPar == 4.0) { float keep = clamp(uSeason.y * 1.45 - vTree * 0.45, 0.0, 1.0); c.r = max(c.r * step(c.g * 0.72 + 0.28 * vData.z, keep * 1.06 - 0.025), c.b); }
      else if (fPar == 0.0) cut *= 1.0 - 0.45 * uSeason.x;
      else if (fPar == 5.0) cut = 0.3;` : ''}
      if (c.r < cut) discard;
    }${seasonal ? ' else if (fKind == 4.0 && (uSeason.x < 0.35 || abs(vCard.y * 2.0 - 1.0) > 0.9)) discard;' : ''}
    gl_FragColor = vec4(1.0);
  }`;
/** Kart örtülerinin küçük kopyaları → 2D doku dizisi (katman sırası: dal, sürgün, eğrelti, yaprak, uzak ladin, uzak geniş yapraklı, çatal). */
function cutTexture(tex, wtex, S) {
  const layers = [tex.frond, tex.sprig, tex.fern, tex.leaf, tex.conifer, tex.broad, wtex.twig], out = new Uint8Array(S * S * 4 * layers.length);
  const shrink = (t, ch, flip, k, o) => { // kutu süzgeci
    if (!t) return; const { data, width: w, height: h } = t.image;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const x0 = Math.floor((x * w) / S), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / S)), y0 = Math.floor((y * h) / S), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / S)); let s = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += data[((flip ? h - 1 - j : j) * w + i) * 4 + ch];
      out[(k * S * S + y * S + x) * 4 + o] = Math.round(s / ((x1 - x0) * (y1 - y0)));
    }
  };
  layers.forEach((t, k) => shrink(t, 3, k === 4 || k === 5, k, 0));
  shrink(tex.aux.leaf, 0, false, 3, 1); shrink(tex.aux.broad, 0, true, 5, 1); shrink(wtex.bare, 3, false, 5, 2);
  const t = new THREE.DataArrayTexture(out, S, S, layers.length);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// ── Mevsim parçaları ── Yalnızca mevsimli ormanda gölgelendiriciye eklenir; mevsimsiz ormanın kodu hiç değişmez.
// uSeason = (kar, yaprak, sonbahar, taze yeşil) · uSeason2 = (çiçek, kuru ot, buz, sisin üstündeki kar ışığı)
const SEASON_PARS = /* glsl */ `
  uniform vec4 uSeason, uSeason2;
  // Türevli gürültü (beşinci derece ara değer): x değer, yz eğim. Kar yüzeyinin normali buradan gelir, ekran türevinden değil.
  vec3 fNoiseD(vec2 p) {
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float a = fHash(i), b = fHash(i + vec2(1.0, 0.0)), c = fHash(i + vec2(0.0, 1.0)), d = fHash(i + vec2(1.0, 1.0)), k = a - b - c + d;
    return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
  }
  const mat2 F_ROT = mat2(0.8, 0.6, -0.6, 0.8);
  // Kar ışıltısı: dünyaya çakılı kristal hücreleri; hücre boyu pikselin altına inmeyecek biçimde uzaklıkla büyür.
  float fGlint(vec2 p, vec3 h, float px) {
    float l = max(0.0, log2(max(px, 1e-5) * 1.6 / 0.006)), l0 = floor(l), s = 0.0;
    for (int i = 0; i < 2; i++) {
      float cs = 0.006 * exp2(l0 + float(i)), w = i == 0 ? 1.0 - (l - l0) : l - l0; vec2 q = F_ROT * p / cs, c = floor(q);
      vec3 r = vec3(fHash(c), fHash(c + 17.3), fHash(c + 41.9)); vec3 n = normalize(vec3(r.x - 0.5, 0.75, r.y - 0.5));
      float on = (1.0 - smoothstep(0.15, 0.55, length(q - c - 0.5))); s += w * on * pow(max(dot(n, h), 0.0), 260.0) * step(0.45, r.z);
    }
    return s;
  }
  vec3 fPalette(float k, float j) {
    // Kayın sarısı, meşe pası, akçaağaç kızılı, gürgen kahvesi; j yapraktan yaprağa oynama.
    vec3 a = vec3(0.60, 0.33, 0.035), b = vec3(0.52, 0.17, 0.025), c = vec3(0.36, 0.06, 0.02), d = vec3(0.24, 0.115, 0.045), q;
    q = k < 0.42 ? a : k < 0.68 ? b : k < 0.82 ? c : d;
    return mix(q, mix(a, d, j), 0.45 * abs(j - 0.5) + 0.12);
  }`;
// Kar örtüsünün dünyadaki deseni: önce açıklıklar ve düzlükler, sonra taçların altı. Eğim karı tutmaz.
const SNOW_GROUND = /* glsl */ `
  uniform vec3 uWind; uniform vec3 uSunW;
  // Kar yüzeyi (metre): iri yığınlar, rüzgârın dizdiği yalçınlar, otların kabarttığı tümsekler, ince pürüz. px: pikselin yerdeki boyu.
  vec3 fDriftH(vec2 p, float px, float fine) {
    vec3 s = vec3(0.0), n; vec2 w = normalize(uWind.xz + vec2(1e-4, 0.0)); mat2 W = mat2(w.x, -w.y, w.y, w.x);           // W * p: x rüzgâr boyunca
    n = fNoiseD(p * 0.16); s += 0.42 * vec3(n.x, n.yz * 0.16);
    vec2 q = F_ROT * p * 0.47 + 9.0; n = fNoiseD(q); s += 0.15 * vec3(n.x, (n.yz * F_ROT) * 0.47);
    // Payı sıfıra inen ölçek hiç hesaplanmaz (uzakta ve kendi gölgesi aranırken ince ölçeklerin çoğu).
    float k = 1.0 - smoothstep(0.12, 0.5, px); if (k > 0.0) { float warp = fNoiseD(p * 0.6 + 31.0).x; vec2 r = (W * p) * vec2(0.55, 1.9) + vec2(warp * 1.1, 0.0); n = fNoiseD(r); s += k * 0.05 * vec3(n.x, (n.yz * vec2(0.55, 1.9)) * W); }
    k = (1.0 - smoothstep(0.05, 0.22, px)) * fine; if (k > 0.0) { n = fNoiseD(p * 3.3 + 5.0); s += k * 0.022 * vec3(n.x, n.yz * 3.3); }
    k = 1.0 - smoothstep(0.012, 0.06, px); if (k > 0.0) { n = fNoiseD(F_ROT * p * 13.0); s += k * 0.0032 * vec3(n.x, (n.yz * F_ROT) * 13.0); }
    return s;
  }`;
const GROUND_SEASON = /* glsl */ `
  float fSnow = 0.0, fLit = 0.0; vec3 fSnowN = vec3(0.0, 1.0, 0.0), fFlatN = inverseTransformDirection(normalize(vNormal), viewMatrix);
  {
    // Bahar tazeliği, kuruyan ot
    float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), open = 1.0 - smoothstep(0.15, 0.6, vCover);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.2, 1.45, 0.62), uSeason.w * 0.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, grey * mix(vec3(1.0, 0.72, 0.45), vec3(1.7, 1.3, 0.72), open), uSeason2.y * 0.85);
    // Dökülmüş yapraklar: ağaçların altında halı, açıkta seyrek. Yakında tek tek yaprak biçimi, uzakta ortalama renk.
    float cover = clamp(uSeason.z * (0.25 + 0.95 * (1.0 - uSeason.y)) * mix(0.32, 1.05, smoothstep(0.05, 0.5, vCover)), 0.0, 1.0) * smoothstep(0.3, 1.2, vFW.y);
    cover *= (1.0 - smoothstep(0.72, 0.86, 1.0 - fFlatN.y + 0.6));
    if (cover > 0.0) {
      vec3 avg = mix(fPalette(0.2, 0.4), fPalette(0.9, 0.5), 0.35 + 0.5 * fNoise(vFW.xz * 0.12)) * 0.42; float edge = 0.0;
      vec3 lc = avg * (0.6 + 0.8 * fNoise(vFW.xz * 3.0)); float got = 0.0;
      if (fPx < 0.05) for (int L = 0; L < 3; L++) {
        vec2 q = (L == 1 ? F_ROT * vFW.xz : L == 2 ? F_ROT * F_ROT * vFW.xz : vFW.xz) * (12.5 + 2.5 * float(L)), c = floor(q); float id = fHash(c + float(L) * 71.0), an = 6.2832 * fHash(c + 5.0 + float(L)); 
        vec2 d = q - c - 0.5 - 0.22 * (vec2(fHash(c + 9.0), fHash(c + 13.0)) - 0.5); d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d;
        float sh = abs(d.y) - 0.25 * (1.0 - 4.6 * d.x * d.x) * (0.8 + 0.2 * abs(sin(d.x * 22.0))), a = (1.0 - smoothstep(-0.03, 0.03, sh)) * step(id, 0.35 + 0.6 * cover);
        vec3 k = fPalette(fHash(c + 3.0), fHash(c + 4.0)) * (0.35 + 0.75 * id) * (0.75 + 0.35 * smoothstep(0.0, 0.03, abs(d.y))) * (0.8 + 0.9 * d.y);
        lc = mix(lc * (1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.12, sh)) * step(id, 0.35 + 0.6 * cover)), k, a); got = max(got, a);
      }
      float fade = smoothstep(0.012, 0.05, fPx); lc = mix(lc, avg * (0.7 + 0.6 * n1), fade);
      diffuseColor.rgb = mix(diffuseColor.rgb, lc, smoothstep(0.0, 0.5, cover * 1.35 - 0.55 * fNoise(vFW.xz * 0.9 + 3.0)));
    }
    if (uSeason.x > 0.0) {
      float tuft = 1.0 - 0.75 * smoothstep(0.55, 1.0, uSeason.x), shelter = 0.3 * vCover;
      vec3 dr = fDriftH(vFW.xz, fPx, tuft);
      // Örtü: önce ince bir serpinti (yüksek noktalar ve düzlükler), sonra kapanan bir battaniye.
      float speck = fNoise(vFW.xz * 9.0) * 0.5 + fNoise(vFW.xz * 27.0) * 0.5, blot = fNoise(vFW.xz * 1.1 + 13.0) * 0.6 + fNoise(vFW.xz * 0.23 + 3.0) * 0.4;
      float need = 0.12 + 0.34 * blot + 0.3 * mix(speck, 0.5, smoothstep(0.03, 0.2, fPx)) + shelter * 0.55 + 0.75 * (1.0 - smoothstep(0.3, 0.62, fFlatN.y));
      fSnow = smoothstep(need - 0.02, need + 0.2, uSeason.x * 1.12) * max(smoothstep(0.02, 0.3, vFW.y), uSeason2.z);
      fSnowN = normalize(fFlatN + vec3(-dr.y, 0.0, -dr.z) * smoothstep(0.15, 0.9, uSeason.x) * 1.15);
      // Alçak güneşte yığınların kendi gölgesi: güneş yönünde birkaç adım.
      vec2 sd = normalize(uSunW.xz + vec2(1e-5)); float tanS = max(uSunW.y, 0.02) / max(length(uSunW.xz), 1e-3), occ = 0.0;
      if (fSnow > 0.0) for (int i = 1; i <= 4; i++) { float st = 0.35 * float(i * i) * 0.6; occ = max(occ, (fDriftH(vFW.xz + sd * st, max(fPx, 0.1), 0.0).x - dr.x - st * tanS) / (0.03 + 0.05 * st)); }
      fLit = 1.0 - 0.8 * smoothstep(0.0, 1.0, occ);
      float dirt = smoothstep(0.86, 0.92, fNoise(vFW.xz * 47.0)) * smoothstep(0.45, 0.7, fNoise(vFW.xz * 1.7 + 50.0)) * smoothstep(0.35, 0.8, vCover) * (1.0 - smoothstep(0.01, 0.05, fPx));       // kabuk kırıntısı, iğne
      vec3 sn = vec3(0.80, 0.845, 0.90) * (0.93 + 0.1 * dr.x / 0.5) * (1.0 - 0.10 * vCover); sn = mix(sn, vec3(0.16, 0.12, 0.08), dirt * 0.65);
      diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35 * smoothstep(0.0, 0.6, uSeason.x)), sn, fSnow);
    }
  }`;
const SNOW_LIGHT = (mask, n, extra = '') => /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
    if (${mask} > 0.0) {
      // Karın içinde saçılan ışık: sonlanma çizgisi yumuşar; tek tek kristaller güneşe ayna tutar.
      float ndl = dot(geometryNormal, directLight.direction), wrap = clamp(ndl * 0.65 + 0.35, 0.0, 1.0) - clamp(ndl, 0.0, 1.0);
      reflectedLight.directDiffuse += ${mask} * directLight.color * material.diffuseColor * RECIPROCAL_PI * wrap * 0.7;
      vec3 hw = inverseTransformDirection(normalize(directLight.direction + geometryViewDir), viewMatrix); float gp = (length(dFdx(vFW)) + length(dFdy(vFW))) * uFootK;
      reflectedLight.directSpecular += ${mask} * directLight.color * fGlint(vFW.xz + vFW.y * 0.7, hw, gp) * 2.2 * (1.0 - smoothstep(12.0, 45.0, length(vFW - cameraPosition)));
      ${extra}
    }
  #endif`;
// Karın gölgesi mavidir ama boya mavisi değil: gökten ve çevredeki kardan gelen ışık karışır.
const SNOW_AMBIENT = /* glsl */ `
  { vec3 a = reflectedLight.indirectDiffuse; float l = dot(a, vec3(0.25, 0.6, 0.15)); reflectedLight.indirectDiffuse = mix(a, mix(a, vec3(l), 0.42) * 1.65, fSnow); }`;
// Bitkiler: karttan karta, ağaçtan ağaca ayrışan dökülme, sonbahar rengi, üst yüzlerde kar.
const PLANT_CUT_SEASON = /* glsl */ `
  float fKind = floor(vData.x + 0.5), fN = fHash(gl_FragCoord.xy + 37.0 * vData.z), fA = 1.0, fCut = 0.5, fSnow = 0.0, fLeafy = 0.0, fPad = 0.0; vec4 fTex = vec4(1.0);
  // Yaprak ve dal kartları bütün olarak belirip kaybolur; gövde ve uzak panolar nokta nokta (parlak gökte nokta deseni göze batar).
  if (fKind == 1.0 && vData.w < 2.5) fN = fHash(vec2(floor(vData.z * 997.0 + 0.5), 7.0));
  if (vFade >= 0.0 ? fN >= vFade : fN < 1.0 + vFade) { F_KILL }
  vec2 fDx = dFdx(vCard) * uFootK, fDy = dFdy(vCard) * uFootK; vec3 fPx3 = dFdx(vFW), fPy3 = dFdy(vFW); float fSc = (length(fPx3) + length(fPy3)) * uFootK, fFoot = length(fDx) + length(fDy);
  vec3 fGN = cross(fPx3, fPy3); fGN = normalize(fGN + vec3(0.0, 1e-7, 0.0));                                                        // kameraya bakan yüzün gerçek normali
  float fKeep = clamp(uSeason.y * 1.45 - vTree * 0.45, 0.0, 1.0), fPar = floor(vData.w + 0.5);                                                       // bu ağaçta kalan yaprak payı
  if (fKind == 1.0) {
    vec2 fUp = vec2(vCard.x, 1.0 - vCard.y);
    if (fPar == 0.0) fTex = vData.w > 0.295 ? textureGrad(tSprig, vCard, fDx, fDy) : textureGrad(tFrond, vCard, fDx, fDy); else if (fPar == 1.0) fTex = textureGrad(tFern, vCard, fDx, fDy);
    else if (fPar == 2.0) fTex = textureGrad(tLeaf, vCard, fDx, fDy); else if (fPar == 3.0) fTex = textureGrad(tConifer, fUp, fDx, fDy * vec2(1.0, 1.0));
    else if (fPar == 4.0) fTex = textureGrad(tBroad, fUp, fDx, fDy); else if (fPar == 5.0) fTex = textureGrad(tTwig, vCard, fDx * 0.6, fDy * 0.6);
    else { vec2 q = vCard * 2.0 - 1.0; float sh = abs(q.y) - 0.92 * (1.0 - q.x * q.x) * (0.86 + 0.14 * abs(sin(q.x * 13.0))); fTex = vec4(vec3(0.75 + 0.35 * smoothstep(0.0, 0.12, abs(q.y)) - 0.2 * abs(q.x)), clamp(0.5 - sh / max(fwidth(sh), 1e-3), 0.0, 1.0)); }
    fCut = mix(0.5, fPar > 2.5 ? 0.1 : 0.22, smoothstep(0.003, 0.03, fFoot));
    fA = clamp((fTex.a - fCut) / max(fwidth(fTex.a) * 1.4, 0.03) + 0.5, 0.0, 1.0);
    if (fPar == 2.0 || fPar == 4.0) {
      // Yaprak yaprak dökülme: her yaprağın bir sırası var. Uzakta sıra dokusu ortalamaya erir; orada kart hücrelerinin sırası kullanılır.
      float far = smoothstep(0.012, 0.05, fFoot), od = fPar == 2.0 ? textureGrad(tLeafOrder, vCard, fDx, fDy).r : textureGrad(tBroadOrder, fUp, fDx, fDy).r;
      od = mix(od * 0.72 + 0.28 * vData.z, fHash(floor(vCard * (fPar == 2.0 ? 7.0 : 46.0)) + floor(vData.z * 977.0)), far);
      float on = clamp((fKeep * 1.06 - od) / 0.05, 0.0, 1.0); fLeafy = 1.0; 
      if (fPar == 2.0) { fA *= on; fTex.a *= step(0.5, on); }
      else {
        vec4 br = textureGrad(tBare, vCard, fDx, fDy); float ba = clamp(br.a * 1.7, 0.0, 1.0), la = fA * on;
        fLeafy = la; fTex.rgb = mix(vec3(0.115, 0.098, 0.082) * (0.45 + br.r), fTex.rgb, la); fPad = br.g * (1.0 - la); fA = max(la, ba); fTex.a = max(fTex.a * step(0.5, on), br.a);
      }
    } else if (fPar == 5.0) { fA = clamp(fTex.a * mix(1.3, 1.15, smoothstep(0.002, 0.02, fFoot)), 0.0, 1.0); fCut = 0.3; }
    // Kar yastığı: iğnelerin bulanık örtüsü yükselince dalın üstü kesintisiz bir yüzey olur.
    if (fPar == 0.0 && uSeason.x > 0.0) {
      bool fHero = vData.w > 0.295; float blob = fHero ? textureLod(tSprig, vCard, 4.0).a : textureLod(tFrond, vCard, 5.4).a, wn = fNoise(vFW.xz * 2.3 + vFW.y) * 0.55 + fNoise(vFW.xz * 7.0 - vFW.y * 3.0) * 0.45, th = mix(1.3, 0.26, uSeason.x) + 0.2 * (vData.z - 0.5) + 0.62 * (1.0 - smoothstep(-0.06, 0.03, fGN.y)) + (fHero ? 0.14 : 0.0);
      fPad = smoothstep(th, th + 0.12, blob * 0.75 + wn * 0.42 - 0.12 * smoothstep(0.5, 1.0, abs(vCard.y * 2.0 - 1.0))) * (1.0 - smoothstep(0.86, 1.0, abs(vCard.y * 2.0 - 1.0))) * (1.0 - smoothstep(0.93, 1.0, vCard.x)) * step(vData.z, 1.0);
      fA = max(fA, fPad); fTex.a = max(fTex.a, fPad);
    }
  } else if (fKind == 4.0) {
    // Kar yastığı: kenarı gürültüyle kopar, kar azken yalnız sırtı görünür.
    float ed = abs(vCard.y * 2.0 - 1.0), kn = fNoise(vFW.xz * 11.0 + vFW.y * 7.0) * 0.6 + fNoise(vFW.xz * 29.0 - vFW.y * 17.0) * 0.4;
    if (uSeason.x < 0.35 || ed > (fPar == 1.0 ? 0.52 : 0.72) + 0.45 * kn - 0.7 * (1.0 - smoothstep(0.35, 0.95, uSeason.x))) { F_KILL }
  }`;
const PLANT_COLOR_SEASON = /* glsl */ `
  vec3 fWN = inverseTransformDirection(normalize(vNormal), viewMatrix); float fSnowAmt = uSeason.x;
  if (fKind == 1.0 && (fPar == 2.0 || fPar == 4.0)) {
    float lum = clamp(dot(fTex.rgb, vec3(0.3, 0.6, 0.1)) / 0.05, 0.0, 2.2), k = fHash(vec2(vTree * 91.0, 3.0)), j = fHash(vec2(vData.z * 173.0, vTree * 37.0));
    float turn = smoothstep(0.0, 0.55, uSeason.z * 1.6 - 0.75 * fHash(vec2(vTree * 57.0, 8.0)) - 0.35 * vData.z);
    vec3 lf = diffuseColor.rgb;
    lf = mix(lf, lf * vec3(1.55, 1.7, 0.75), uSeason.w);
    float bl = step(0.8, k) * uSeason2.x * smoothstep(0.25, 0.6, fHash(floor(vCard * 9.0) + floor(vData.z * 61.0)) + 0.25);
    lf = mix(lf, mix(vec3(0.86, 0.62, 0.66), vec3(0.86, 0.82, 0.78), step(0.9, k)) * (0.3 + 0.32 * lum) * dot(vCol, vec3(0.42)), bl);
    vec3 au = fPalette(k, j) * (0.38 + 0.62 * lum) * clamp(dot(vCol, vec3(0.42)), 0.2, 1.5); lf = mix(lf, au, turn);
    diffuseColor.rgb = fPar == 4.0 ? mix(fTex.rgb, lf, fLeafy) : lf;
    fSnow = fPar == 4.0 ? smoothstep(1.02 - fSnowAmt, 1.2 - fSnowAmt, fPad + 0.12) * step(0.001, fSnowAmt) : fSnowAmt * smoothstep(0.1, 0.7, fGN.y) * 0.8;
  } else if (fKind == 1.0 && fPar == 1.0) {
    float lum = dot(fTex.rgb, vec3(0.3, 0.6, 0.1)) / 0.13; vec3 br = mix(vec3(0.36, 0.17, 0.055), vec3(0.5, 0.33, 0.13), vData.z) * lum * dot(vCol, vec3(0.36));
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), vec3(1.2, 1.35, 0.7), uSeason.w), br, smoothstep(0.1, 0.6, uSeason2.y + 0.25 * (vData.z - 0.5)));
    fSnow = (1.0 - smoothstep(0.2, 0.75, fNoise(vFW.xz * 9.0) + 0.5 - fSnowAmt)) * smoothstep(0.1, 0.6, fGN.y) * smoothstep(0.0, 0.25, fSnowAmt);
  } else if (fKind == 1.0 && fPar == 5.0) {
    // Sürgün: çizginin yan yönü dünyaya taşınır; yukarı bakan yanı kar tutar. Kartın eğimi ekran türevinden çözülür.
    float det = fDx.x * fDy.y - fDy.x * fDx.y; vec2 gy = abs(det) > 1e-12 ? vec2(fPx3.y * fDy.y - fPy3.y * fDx.y, fPy3.y * fDx.x - fPx3.y * fDy.x) / det : vec2(0.0, 1.0);
    vec2 n2 = fTex.rg * 2.0 - 1.0; float up = dot(n2, gy) / max(length(gy), 1e-4), far = smoothstep(0.004, 0.03, fFoot);
    diffuseColor.rgb = vCol * (0.35 + 0.6 * fTex.b) * (0.75 - 0.35 * up) ;
    fSnow = mix((1.0 - smoothstep(0.2, 0.95, 1.25 - 1.5 * fSnowAmt - up)), 0.55 * smoothstep(0.2, 1.0, fSnowAmt), far) * smoothstep(0.0, 0.2, fSnowAmt);
  } else if (fKind == 1.0 && fPar == 6.0) {
    diffuseColor.rgb = fPalette(fHash(vec2(vData.z * 311.0, vTree * 53.0)), vData.z) * fTex.rgb * (0.4 + 0.5 * fHash(vec2(vData.z * 77.0, 2.0)));
    fSnow = (1.0 - smoothstep(0.0, 0.35, 0.8 * fNoise(vFW.xz * 30.0) + 0.2 - fSnowAmt * 1.6)) * smoothstep(0.0, 0.1, fSnowAmt);
  } else if (fKind == 1.0 && fPar == 3.0) {
    float g = texture(tConiferSnow, vec2(vCard.x, 1.0 - vCard.y)).r; fSnow = clamp(smoothstep(1.02 - 0.8 * fSnowAmt, 1.4 - 0.8 * fSnowAmt, g + 0.28) + 0.1 * fSnowAmt * smoothstep(0.002, 0.02, fFoot), 0.0, 1.0) * step(0.001, fSnowAmt);
  } else if (fKind == 1.0) {
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.9, 1.0), uSeason2.y) * mix(vec3(1.0), vec3(1.15, 1.25, 0.85), uSeason.w);
    float top = smoothstep(-0.05, 0.25, fGN.y), needle = clamp(fTex.a * 1.5 - 0.2, 0.0, 1.0);
    if (fPad > 0.0) diffuseColor.rgb = mix(vec3(0.30, 0.36, 0.44), diffuseColor.rgb, needle);                                       // alttan: kar yastığının karanlık yüzü
    fSnow = max(fPad, (1.0 - smoothstep(0.0, 0.45, fNoise(vCard * vec2(150.0, 90.0)) * 0.55 + fNoise(vCard * vec2(34.0, 22.0)) * 0.35 + 0.42 - fSnowAmt * 0.95 - 0.3 * clamp(dot(fTex.rgb, vec3(4.0)), 0.0, 1.0))) * smoothstep(0.0, 0.3, fSnowAmt)) * top;
    if (fPar == 0.0 && vData.w > 0.295) fSnow = max(fPad, fSnow * smoothstep(0.34, 0.6, fNoise(vFW.xz * 5.0 + vFW.y * 3.0) * 0.55 + fNoise(vFW.xz * 17.0 - vFW.y * 11.0) * 0.45 + 0.25 * (1.0 - 2.0 * abs(vCard.y - 0.5)) - 0.06));
  } else if (fKind == 4.0) { fSnow = 1.0; diffuseColor.rgb = vec3(0.8);
  } else if (fKind == 3.0) {
    float dead = smoothstep(0.0, 0.7, uSeason2.y * 1.5 - 0.6 * vData.z), lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) / 0.14;
    diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), vec3(1.05, 1.3, 0.6), uSeason.w), mix(vec3(0.34, 0.235, 0.105), vec3(0.46, 0.33, 0.16), vData.z) * (0.45 + 0.6 * lum), dead);
    fSnow = smoothstep(0.35, 0.95, fSnowAmt * 1.1 * (0.5 + 0.7 * vCard.x) + 0.25 * (vData.z - 0.5)) * 0.55;                              // kırağı: uçlar ağarır
  } else {
    // Kabuk ve kaya: yukarı bakan yüz kar tutar; gövdenin rüzgâr alan yanı sıvanır, dibi yığına gömülür.
    float nz = fNoise(vObj.xz * 3.1 + vObj.y * 1.7) * 0.6 + fNoise(vObj.xy * 11.0 + vObj.z * 7.0) * 0.4;
    float upw = fWN.y + (nz - 0.5) * 0.55, th = mix(1.15, vData.w > 1.5 ? 0.18 : 0.22, sqrt(fSnowAmt)); if (vData.w > 1.5) upw += (fNoise(vObj.xz * 24.0 + vObj.y * 19.0) - 0.5) * 0.4 + (fNoise(vObj.xz * 61.0) - 0.5) * 0.2; fSnow = smoothstep(th, th + (vData.w > 1.5 ? 0.09 : 0.16), upw);
    if (vData.w > 1.5) fSnow = max(fSnow, (1.0 - smoothstep(0.1, 0.3, vObj.y - 0.3 * fScaleF - 0.25 * (nz - 0.5) * fScaleF)) * smoothstep(0.45, 0.8, fSnowAmt));
    if (vData.w < 1.5) {
      vec2 wd = normalize(uWindF.xz + vec2(1e-4)); float side = dot(normalize(fWN.xz + 1e-5), -wd), st = 0.6 * fNoise(vec2(vCard.x * 14.0, vCard.y * 1.3)) + 0.4 * fNoise(vec2(vCard.x * 37.0, vCard.y * 7.0));
      fSnow = max(fSnow, smoothstep(0.5, 0.95, fSnowAmt) * smoothstep(0.5, 0.72, st * 0.75 + 0.4 * side - 0.05 * max(vObj.y - 4.0, 0.0) * 0.4) * 0.85);
      fSnow = max(fSnow, (1.0 - smoothstep(-0.03, 0.05, vObj.y - 0.25 - 0.2 * fSnowAmt * (0.45 + 0.9 * fNoise(vObj.xz * 2.6 + 5.0)) - 0.03 * fNoise(vec2(vCard.x * 40.0, vObj.y * 18.0)))) * smoothstep(0.02, 0.3, fSnowAmt));
    }
    fSnow *= smoothstep(0.0, 0.06, fSnowAmt) * (abs(vData.w - 0.06) < 0.01 ? 0.45 * smoothstep(0.2, 0.9, fWN.y) : 1.0);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.845, 0.90) * (fKind == 1.0 && fPar > 2.5 && fPar < 4.5 ? 0.85 : 0.96), fSnow);
  diffuseColor.a = fA;`;
const PLANT_NORMAL_SEASON = /* glsl */ `
  if (fSnow > 0.001) {
    vec3 sn; if (fKind == 1.0 && fPar == 0.0) { vec3 g = fNoiseD(vFW.xz * 4.5 + vFW.y * 2.0), g2 = fNoiseD(vFW.xz * 13.0); sn = normalize(fWN * 0.55 + vec3(0.0, 0.8, 0.0) - vec3(g.y, 0.0, g.z) * 0.30 - vec3(g2.y, 0.0, g2.z) * 0.10); }
    else if (vData.w > 1.5 && fKind == 0.0) { vec3 g = fNoiseD(vFW.xz * 2.6), g2 = fNoiseD(vFW.xz * 9.0 + vFW.y * 4.0); sn = normalize(fWN + vec3(0.0, 0.2, 0.0) - vec3(g.y, 0.0, g.z) * 0.22 - vec3(g2.y, 0.0, g2.z) * 0.07); }
    else if (fKind == 4.0) { vec3 g = fNoiseD(vFW.xz * 6.0 + vFW.y * 3.0), g2 = fNoiseD(vFW.xz * 21.0); sn = normalize(fWN - vec3(g.y, 0.0, g.z) * 0.22 - vec3(g2.y, 0.0, g2.z) * 0.08); }
    else sn = normalize(fWN + vec3(0.0, 0.35, 0.0));
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(sn, 0.0)).xyz), fSnow));
  }`;
const PLANT_PARS_F_SEASON = /* glsl */ `
  flat varying float vTree, fScaleF; uniform sampler2D tTwig, tBare, tLeafOrder, tBroadOrder, tConiferSnow; uniform vec3 uWindF;
  ${SEASON_PARS}`;
// Köşe: kar yükü dalları indirir; yukarı bakan kabuk ve kaya yüzleri karın kalınlığı kadar kabarır.
const PLANT_PROJECT_SEASON = PLANT_PROJECT.replace('vFW = fW.xyz;', /* glsl */ `
  { vec3 fHv = fract(floor(fOrigin.xzx * 4.0 + 0.5) * vec3(0.1031, 0.1030, 0.0973)); fHv += dot(fHv, fHv.yzx + 33.33); vTree = fract((fHv.x + fHv.y) * fHv.z); }
  fScaleF = fScale;
  if (aData.x < 0.5) {
    #ifdef USE_INSTANCING
      vec3 fNv = normalize(mat3(instanceMatrix) * normal);
    #else
      vec3 fNv = normal;
    #endif
    fW.y += uSeason.x * (aData.w > 2.2 ? 0.0 : aData.w > 1.5 ? 0.13 * smoothstep(0.25, 0.9, fNv.y) : (aData.w > 0.05 && aData.w < 0.5 ? 0.006 : 0.045) * smoothstep(0.35, 0.95, fNv.y)) * min(fScale, 1.3);
  }
  if (aData.w > 0.05 && aData.w < 0.5) { float fUb = max(aData.w - (aData.w > 0.295 ? 0.3 : 0.1), 0.0) / 0.19; fW.y -= uSeason.x * 0.42 * fUb * fUb * fScale; }
  // Yakın ladin: sürgünün sırtındaki kar kartın ortasını kabartır; kar yastıkları ve gövde dibindeki tümsek kar miktarıyla yükselir.
  if (aData.x > 0.5 && aData.x < 1.5 && aData.w > 0.295 && aData.w < 0.5 && aData.z < 1.0) fW.y += uSeason.x * 0.045 * fScale * (1.0 - abs(uv.y * 2.0 - 1.0)) * smoothstep(0.0, 0.3, uv.x) * (1.0 - 0.7 * uv.x);
  // Yaprağı tümüyle dökülmüş ağacın yaprak kartları ve kar yokken kar yastıkları köşede çöker: hiçbir geçişte tek piksel taranmaz.
  if ((aData.x > 3.5 && aData.x < 4.5 && uSeason.x < 0.35) || (aData.x > 0.5 && aData.x < 1.5 && aData.w > 1.5 && aData.w < 2.5 && uSeason.y * 1.45 <= vTree * 0.45)) fW.xyz = fOrigin;
  if (aData.x > 3.5 && aData.x < 4.5) fW.y += (smoothstep(0.35, 1.0, uSeason.x) * 1.15 - 0.15) * aData.z * fScale;
  vFW = fW.xyz;`);

// Buz: kıyıdan ortaya doğru kapanır; koyu cam buz, içinde beyaz çatlaklar, üstünde rüzgârın sürüdüğü kar.
const WATER_SEASON = /* glsl */ `
        float fSnow = 0.0;
        if (uSeason2.z > 0.0) {
          float wob = fNoiseD(F_ROT * p * 0.16).x * 0.6 + fNoiseD(p * 0.6 + 7.0).x * 0.27 * (1.0 - smoothstep(0.3, 1.2, px)) + fNoise(p * 4.0) * 0.13 * (1.0 - smoothstep(0.05, 0.25, px)), reach = uSeason2.z * 4.4, ice = (1.0 - smoothstep(reach - 0.12, reach + 0.12, depth + (wob - 0.5) * 1.5 * smoothstep(0.0, 0.25, uSeason2.z)));
          float lip = (1.0 - smoothstep(0.0, 0.35, abs(depth + (wob - 0.5) * 1.5 - reach))) * (1.0 - smoothstep(0.05, 0.4, px));
          float ck = min(abs(fNoise(p * 0.55 + 4.0) - 0.5), abs(fNoise(F_ROT * p * 1.3 + 9.0) - 0.5)), crack = (1.0 - smoothstep(0.0, 0.012 + px * 0.2, ck)) * (1.0 - smoothstep(0.1, 0.5, px));
          vec3 amb = textureLod(uSkyCube, vec3(0.0, 1.0, 0.0), 5.0).rgb * 0.75, Ni = normalize(vec3((fNoise(p * 2.3) - 0.5) * 0.05, 1.0, (fNoise(p * 2.3 + 40.0) - 0.5) * 0.05)); vec3 Ri = reflect(-V, Ni); Ri.y = abs(Ri.y) + 0.004;
          vec3 mir = mix(textureLod(uSkyCube, normalize(Ri), 2.2).rgb, land, hit), sunI = uSunColor * max(uSunDir.y, 0.0) * 1.5 * fShaft(vFW);
          vec3 dr = fDriftH(p, px, 0.6), sN = normalize(vec3(-dr.y, 1.0, -dr.z)); float cov = (1.0 - smoothstep(0.36, 0.62, 1.05 - uSeason.x + 0.5 * fNoiseD(F_ROT * p * vec2(0.13, 0.24)).x + 0.22 * fNoiseD(p * 0.8).x));
          vec3 iceC = mix(vec3(0.035, 0.065, 0.075), vec3(0.5, 0.6, 0.66), clamp(crack * 0.7 + 0.12 * fNoise(p * 0.9) + lip * 0.35, 0.0, 1.0)) * (amb + sunI);
          iceC = mix(iceC, mir, 0.03 + 0.75 * pow(1.0 - max(V.y, 0.0), 4.0));
          fSnow = cov * ice; amb = mix(amb, vec3(dot(amb, vec3(0.25, 0.6, 0.15))), 0.42); vec3 snC = vec3(0.80, 0.845, 0.90) * (amb * 1.7 + uSunColor * 1.6 * clamp(dot(sN, uSunDir) * 0.75 + 0.1, 0.0, 1.0) * fShaft(vFW));
          col = mix(col, mix(iceC, snC, cov), ice);
        }
`;

/** Kendi malzemen ormanın sisine karışsın diye GLSL: `vec3 fFog(vec3 color, vec3 worldPosition)`. Uniform'ları `forest.uniforms` içindedir. */
export const FOREST_FOG = `${NOISE}\n${FOG}`;

// Kullanıcının gölgelendirme parçaları: createForest({ onShade }) her parça için bir kez çağrılır; dönen GLSL adlandırılmış noktalara konur.
const SHADE_PARTS = ['ground', 'bark', 'leaf', 'needle', 'fern', 'grass', 'rock', 'water'];
const COND = { bark: 'fKind == 0.0 && vData.w < 1.5', rock: 'fKind == 0.0 && vData.w > 1.5', grass: 'fKind == 3.0', fern: 'fKind == 1.0 && vData.w > 0.5 && vData.w < 1.5', needle: 'fKind == 1.0 && (vData.w < 0.5 || (vData.w > 2.5 && vData.w < 3.5))', leaf: 'fKind == 1.0 && ((vData.w > 1.5 && vData.w < 2.5) || vData.w > 3.5)', ground: 'true', water: 'true' };
function shadeHooks(onShade) {
  const uniforms = {}, code = {};
  if (onShade) for (const part of SHADE_PARTS) {
    const r = onShade({ part, uniforms }); if (!r) continue;
    for (const k of Object.keys(r)) if (!['pars', 'color', 'light'].includes(k)) throw new Error(`Forest, onShade("${part}"): unknown key "${k}" (known: pars, color, light)`);
    code[part] = r;
  }
  const plants = SHADE_PARTS.filter((p) => p !== 'ground' && p !== 'water'), any = (list) => list.some((p) => code[p]);
  const pars = (list) => [...new Set(list.map((p) => code[p]?.pars).filter(Boolean))].join('\n');
  const at = (list, point, target, snow, normal) => list.filter((p) => code[p]?.[point]).map((p) => `
    if (${COND[p]}) { vec3 color = ${target}; vec3 worldPos = vFW, worldNormal = ${normal}; float snow = ${snow};
      { ${code[p][point]} }
      ${target} = color; }`).join('\n');
  return { uniforms, plants, any, pars, at, key: Object.keys(code).length ? JSON.stringify(code) : '' };
}

// ─────────────────────────────────────────── Kuş sürüsü ───────────────────────────────────────────

/**
 * Kanat çırpan bir kuş sürüsü. Her kuşun yolu kapalı biçimlidir: sürü `from` noktasından `velocity` hızıyla geçer, kuşlar
 * çevresinde kendi küçük yörüngelerinde süzülür. Durum tutulmaz.
 * createFlock({ count, seed, from, velocity, spread: [x, y, z], size (kanat açıklığı, m), start (sn), color, fog }) → mesh; mesh.update(time).
 * fog: createForest'in `uniforms` nesnesi verilirse kuşlar ormanın sisine karışır.
 */
export function createFlock({ count = 24, seed = 3, from = [0, 60, 0], velocity = [8, 0, 0], spread = [26, 7, 30], size = 1.15, start = 0, color = '#0b0d10', fog = null } = {}) {
  const R = mulberry32(seed), geo = new THREE.InstancedBufferGeometry();
  // Gövde: ince bir sekizyüzlü; kanatlar: gövdeden uca iki üçgen. aWing: kanat boyunca 0 → 1 (işaret: hangi kanat).
  const P = [], W = [], I = [];
  const v = (x, y, z, w = 0) => { P.push(x, y, z); W.push(w); return P.length / 3 - 1; };
  const nose = v(0, 0, 0.46), tail = v(0, 0.01, -0.34), top = v(0, 0.06, 0), bot = v(0, -0.07, 0), l = v(-0.07, 0, 0), r = v(0.07, 0, 0);
  I.push(nose, top, r, nose, r, bot, nose, bot, l, nose, l, top, tail, r, top, tail, bot, r, tail, l, bot, tail, top, l);
  { const a = v(-0.13, 0, -0.6), c = v(0.13, 0, -0.6); I.push(tail, a, c, l, a, tail, r, tail, c); }                       // kuyruk yelpazesi
  // Kanat: dört kesit; hücum kenarı dirsekte öne çıkar, uca doğru geriye süpürülür ve sivrilir.
  const SEC = [[0.05, 0.2, -0.17], [0.34, 0.27, -0.2], [0.68, 0.16, -0.19], [1.0, -0.1, -0.2]];
  for (const s of [-1, 1]) { let prev = null; for (const [x, zf, zb] of SEC) { const row = [v(x * s, 0, zf, x * s), v(x * s, 0, zb, x * s)]; if (prev) I.push(prev[0], row[0], prev[1], prev[1], row[0], row[1]); prev = row; } }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1)); geo.setIndex(I);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = R();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, defines: fog ? { F_FOG: 1 } : {},
    uniforms: { ...(fog ?? {}), uT: { value: 0 }, uFrom: { value: new THREE.Vector3(...from) }, uVel: { value: new THREE.Vector3(...velocity) }, uSpread: { value: new THREE.Vector3(...spread) }, uSize: { value: size / 2 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      attribute float aWing; attribute vec4 aSeed; uniform float uT, uSize; uniform vec3 uFrom, uVel, uSpread; varying vec3 vFW; varying float vShade;
      void main() {
        float ph = aSeed.w * 6.2832, sp = 0.7 + 0.6 * aSeed.x;
        // Sürü içindeki yer + yavaş bir gezinme; hız türevden gelir, kuş gittiği yöne bakar.
        vec3 off = (aSeed.xyz - 0.5) * uSpread, wob = vec3(sin(uT * 0.31 * sp + ph), 0.35 * sin(uT * 0.47 * sp + ph * 1.7), cos(uT * 0.27 * sp + ph * 2.3)) * uSpread * 0.16;
        vec3 dw = vec3(0.31 * sp * cos(uT * 0.31 * sp + ph), 0.35 * 0.47 * sp * cos(uT * 0.47 * sp + ph * 1.7), -0.27 * sp * sin(uT * 0.27 * sp + ph * 2.3)) * uSpread * 0.16;
        vec3 c = uFrom + uVel * uT + off + wob, fwd = normalize(uVel + dw), rt = normalize(cross(fwd, vec3(0.0, 1.0, 0.0))), up = cross(rt, fwd);
        // Kanat: çırpma ve arada süzülme.
        float cyc = uT * (5.2 + 2.0 * aSeed.y) + ph * 3.0, glide = smoothstep(0.55, 0.8, sin(uT * 0.4 * sp + ph * 5.0)), flap = sin(cyc) * (1.0 - glide) + 0.25 * glide;
        vec3 p = position; float a = abs(aWing);
        p.y += a * flap * 0.62 + a * a * 0.25 * sin(cyc - 0.9) * (1.0 - glide); p.x *= 1.0 - 0.16 * a * abs(flap);
        vec3 w = c + (rt * p.x + up * (p.y - 0.12 * flap) + fwd * p.z) * uSize * (0.8 + 0.4 * aSeed.z);
        vFW = w; vShade = 1.0 + 1.6 * a * max(flap, 0.0) - 0.45 * a * max(-flap, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying vec3 vFW; varying float vShade;
      #ifdef F_FOG
        ${NOISE}
        ${FOG}
      #endif
      void main() {
        vec3 col = uColor * vShade;
        #ifdef F_FOG
          col = fFog(col, vFW);
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.userData.noOutline = true;
  mesh.update = (time) => { mat.uniforms.uT.value = time - start; };
  return mesh;
}

// ── Işıklı gök (sky: { lit: true }) ── İki bulut katmanı: alçakta öbek öbek, güneşin geldiği yandan aydınlanan bulutlar; yüksekte tel tel sirrus. Güneş alçaldıkça
// alt yüzleri kızarır. Güneş batarken yıldızlar belirir (stars 0…1); moon: güneş yönünde ay yuvarlağı (gece "güneş" aydır).
const HEAVEN_PARS = /* glsl */ `
  uniform float fBands, fNight, fMoon, fKnee; uniform vec2 fDrift;
  float hFbm(vec2 p) { return 0.5 + 0.5 * (0.52 * vnoise(p) + 0.26 * vnoise(p * 2.07 + 7.3) + 0.13 * vnoise(p * 4.3 + 3.1) + 0.065 * vnoise(p * 8.9 + 9.7) + 0.03 * vnoise(p * 18.1 + 1.7)); }
  float hHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`;
const HEAVEN = /* glsl */ `
  {
    // Alçak güneşte çözümsel göğün sarı ile kızıl arasında bıraktığı yeşil şerit alınır; ufuk altından kızıla düz geçer.
    { float lw = 0.85 * (1.0 - smoothstep(0.12, 0.35, vSunDirection.y)) * (1.0 - fMoon), hz = exp(-5.5 * max(direction.y, 0.0)), wm = pow(max(cosTheta, 0.0), 3.0); vec3 W = vec3(0.2126, 0.7152, 0.0722), pal = mix(vec3(0.62, 0.92, 1.75), mix(vec3(1.10, 0.90, 1.18), vec3(1.66, 0.88, 0.40), wm), hz); pal /= dot(pal, W);
      texColor = mix(texColor, dot(texColor, W) * pal, lw); skyInscatter = mix(skyInscatter, dot(skyInscatter, W) * pal, lw); }
    vec3 hSun = vSunE * vSunFex * 0.016; float up = max(direction.y, 0.0), low = 1.0 - smoothstep(0.05, 0.42, vSunDirection.y), mu = max(cosTheta, 0.0), clr = 1.0; vec3 lamp = vec3(0.0);
    if (fMoon > 0.0) { hSun = dot(hSun, vec3(0.333)) * vec3(0.30, 0.38, 0.55) * mix(1.0, 0.3, fMoon); low *= 1.0 - fMoon; }  // ay ışığında bulut soluk mavidir, kızarmaz ve yanmaz
    if (fNight > 0.0 && up > 0.0) { // yıldızlar: yöne çakılı hücreler, parlaklıkları dağılır; ufka doğru söner
      vec3 q = direction * 210.0, id = floor(q); float r = hHash(id), m = hHash(id + 17.0); vec3 o = 0.5 + 0.55 * (vec3(hHash(id + 3.0), hHash(id + 5.0), hHash(id + 9.0)) - 0.5);
      float s = step(0.965, r) * smoothstep(0.34, 0.03, length(fract(q) - o)) * (0.22 + 1.6 * m * m * m * m * m);
      lamp += s * fNight * smoothstep(0.03, 0.3, up) * mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.86, 0.7), step(0.7, fract(m * 17.0))) * 0.6;
    }
    if (fMoon > 0.0) {
      float ang = acos(clamp(dot(direction, vSunDirection), -1.0, 1.0)) / 0.0135; vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), vSunDirection)); vec2 mp = vec2(dot(direction, mx), dot(direction, cross(vSunDirection, mx))) / 0.0135;
      float face = 1.0 - smoothstep(0.93, 1.03, ang), sea = smoothstep(0.42, 0.62, hFbm(mp * 1.1 + 4.0)); lamp = mix(lamp, vec3(0.95, 0.96, 0.9) * (0.9 - 0.42 * sea) * (0.75 + 0.25 * sqrt(max(1.0 - ang * ang, 0.0))) * fMoon, face);
      texColor += vec3(0.55, 0.68, 0.95) * fMoon * (0.016 * exp(-ang * 0.24) + 0.0022 * exp(-ang * 0.045));
    }
    if (up > 0.0 && fBands > 0.0) {
      vec2 cp = direction.xz / (up + 0.13), sd = normalize(vSunDirection.xz / (max(vSunDirection.y, 0.0) + 0.13) - cp + 1e-4);
      float hor = smoothstep(0.004, 0.07, up), th = 0.68 - 0.36 * fBands;
      // sirrus
      vec2 c1 = vec2(cp.x * 0.83 + cp.y * 0.56, cp.y * 0.83 - cp.x * 0.56) * vec2(0.22, 0.9) + fDrift + time * vec2(0.003, 0.0006); float ci = hFbm(c1 + 0.35 * hFbm(c1 * 1.7)), ca = smoothstep(0.46, 0.86, ci) * 0.6 * hor;
      vec3 cirrus = skyInscatter * 0.75 + hSun * (0.55 + 1.6 * pow(mu, 6.0)) * vec3(1.0, 0.82, 0.7);
      texColor = mix(texColor, cirrus, ca * (0.35 + 0.65 * fBands)); clr *= 1.0 - ca * (0.35 + 0.65 * fBands);
      // öbek bulutlar
      vec2 q = cp * vec2(0.62, 0.85) + fDrift.yx + time * vec2(0.0045, 0.0012); float wp = hFbm(q * 0.6 + 3.0); q += 0.55 * wp;
      float d0 = hFbm(q), big = smoothstep(0.34, 0.66, hFbm(q * 0.33 + 11.0)), t0 = th + 0.16 * (1.0 - big), a = smoothstep(t0, t0 + 0.13, d0) * hor, d1 = hFbm(q + sd * 0.13), d2 = hFbm(q + sd * 0.34);
      float thick = max(d0 - t0, 0.0) * 4.0, lit = exp(-7.0 * max(d1 - t0, 0.0) - 4.0 * max(d2 - t0, 0.0)), edge = exp(-thick * 3.2);
      vec3 amb = skyInscatter * 0.55 + vec3(0.0010, 0.0011, 0.0015), col = amb * mix(1.0, 0.62, clamp(thick, 0.0, 1.0)) + hSun * mix(vec3(1.0), vec3(1.05, 0.72, 0.62), low) * (0.24 + (1.1 + 0.9 * low) * lit + 2.6 * edge * pow(mu, 9.0));
      texColor = mix(texColor, col, a * 0.94); clr *= 1.0 - a * 0.94;
    }
    { float M = max(texColor.r, max(texColor.g, texColor.b)), k0 = 0.45 * fKnee; if (M > k0) { float M2 = k0 + (fKnee - k0) * (1.0 - exp(-(M - k0) / (fKnee - k0))); texColor *= M2 / M; } }  // güneşin çevresi: renk korunarak sıkışır
    texColor += lamp * clr;   // ay ve yıldızlar: bulutun ardında kalır, sıkıştırmaya girmez
  }`;

// ── Patika ── [x, z] noktasından `deg` yönüne giden, iki yana kıvrılan çiğnenmiş yol.
const pathBend = (s, p) => 2.1 * (Math.sin(s * 0.085 + p) - Math.sin(p)) + 0.9 * (Math.sin(s * 0.19 + p * 2.3) - Math.sin(p * 2.3));
/** Yolun payı: ortasında 1, a metreden sonra azalır, b metrede 0. Saf. */
function pathAt({ x: px = 0, z: pz = 0, deg = 180, phase = 1 }, x, z, a = 0.7, b = 1.4) { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), dx = x - px, dz = z - pz; return sstep(b, a, Math.abs(dx * c - dz * s - pathBend(dx * s + dz * c, phase))); }
const PATH_PARS = /* glsl */ `
  uniform vec4 uPath; uniform float uPathP;
  float fPathD(vec2 p) { vec2 d = p - uPath.xy; float s = dot(d, uPath.wz), t = d.x * uPath.z - d.y * uPath.w; return abs(t - 2.1 * (sin(s * 0.085 + uPathP) - sin(uPathP)) - 0.9 * (sin(s * 0.19 + uPathP * 2.3) - sin(uPathP * 2.3))); }`;
const PATH_GROUND = /* glsl */ `
  { float pd = fPathD(vFW.xz) + 0.5 * (fNoise(vFW.xz * 0.9) - 0.5) + 0.22 * (fNoise(vFW.xz * 4.1) - 0.5), pk = 1.0 - smoothstep(0.45, 1.05, pd), rut = 1.0 - smoothstep(0.1, 0.5, pd);
    vec3 earth = mix(vec3(0.105, 0.070, 0.042), vec3(0.215, 0.155, 0.098), 0.35 + 0.5 * n1 + 0.35 * rut * n2) * (0.72 + 0.5 * n3);
    float grit = fNoise(vFW.xz * 31.0) * 0.6 + fNoise(vFW.xz * 83.0) * 0.4; earth *= mix(1.0, 0.72 + 0.56 * grit, fK);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(earth, diffuseColor.rgb, 0.22 * fK), pk * 0.92); fFine = mix(fFine, 0.012 * grit, pk * 0.8); fBump *= 1.0 - 0.6 * pk; }`;

// ─────────────────────────────────────────── Orman ───────────────────────────────────────────

const PEBBLE_FAR = 7;
const asDapple = (d) => (typeof d === 'number' ? { amount: d } : d ?? {});

/** GPU'suz makine mi (SwiftShader, llvmpipe)? quality: 'auto' buna bakar. */
function softwareGL(renderer) { const gl = renderer?.getContext(), ext = gl?.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|software/i.test(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''); }

/**
 * Ormanı kurar: arazi ve dere, ağaçlar, orman altı, fiziksel gökyüzü, gölge düşüren güneş, sis, ışık huzmeleri ve polen.
 *   renderer, width, height (çıktı boyutu, piksel) · seed · radius (dünyanın yarıçapı, m) · inner (ayrıntılı iç bölge) ·
 *   spacing / farSpacing (ağaç aralığı) · clearings: [[x, z, rx, rz], …] · lod: [a0, a1, b0, b1] geçiş uzaklıkları ·
 *   sun: [yükseklik°, azimut°] · sunColor (güneş ışığının rengi; verilmezse yükseklikten türetilir) · sky: { rayleigh, mie, mieG, disc (güneş diskinin parlaklığı 0…1) } ·
 *   clouds (bulut şeritleri, 0…1) · fog: { haze, mist, falloff, base, tint, tintSun (güneş yönündeki renk), max, veil, veilFalloff, veilBase (yüksek ikinci katman), patchy (sis öbekleri, 0…1), near (metre: kameranın yakınında sisin seyreldiği uzaklık; 0 = her yerde aynı) } ·
 *   rays: { gain, far, steps, haze, forward (güneşe doğru parlama), shafts (0…1: ışığı demetlere böler), shaftWidth (m), shaftCover (aydınlık pay) } ·
 *   season ('spring' | 'summer' | 'autumn' | 'winter' ya da [a, b, karışım]) ve tek tek snow, leaves, autumn, fresh, blossom, dry, ice (0…1): biri verilirse orman mevsimlidir ·
 *   near: false | [d0, d1] (kameranın dibindeki ladinlerin gerçek dal yapısına geçtiği uzaklıklar, m; varsayılan [20, 27]) · grass: { height, density } · clear: [[x, z, r], …] (eşya için boş yer) · onShade (parça başına GLSL ekleri) · quality: 'high' | 'draft' | 'auto' (GPU yoksa draft) ·
 *   shadow: { span, size, reach (güneş yönünde gölge düşürenlerin en çok uzaklığı, m), thin (0…1: gölge düşürmeyen dal ve yaprak payı; yerde güneş benekleri açar) } ·
 *   bounce: { color, gain (yansıyan sıcak ışık), sky (gökten gelen ortam ışığının çarpanı), glow (yaprağın güneşe karşı parlaması) } · wind: [yön°, şiddet] · undergrowth (0…1) · scatter (çalı ve kaya serpintisi, 0…1) · motes (adet) · segments (arazi ızgarası).
 * Dönen: { scene, layout, uniforms, sun, sunDir, sky, terrain, water, heightAt, coverAt, normalAt, grassAt, clear(x, z, r), update(time, camera, opts), dispose }.
 * update'in seçenekleri (hepsi isteğe bağlı, çekimden çekime değişebilir): exposure (resmin pozlaması: gök, güneşin çevresinde beyaza yanmasın diye buna göre sıkışır; sky.cap tavanı, 1,1), sun, sunColor, sky, fog, rays, shadow: { span, focus: [x, y, z], reach }, wind, motes (0…1);
 * mevsimli ormanda ayrıca season ve bütün mevsim sayıları.
 */
export function createForest({
  renderer, width = 1920, height = 1080, scene = new THREE.Scene(), seed = 1, radius = 2600, inner = 650, spacing = 5.6, farSpacing = 12.5, clearings = [], segments = 640,
  lod: lodOpt = null, sun: sunOpt = null, sunColor: sunColor0 = null, sky: sky0 = {}, clouds = 0.3, fog: fog0 = {}, rays: rays0 = {}, shadow: shadow0 = {}, bounce: bounce0 = {}, wind: wind0 = [70, 1], undergrowth = 1, scatter = 1, motes: moteCount = 7000,
  season = null, snow = null, leaves = null, autumn = null, fresh = null, blossom = null, dry = null, ice = null, near: hero = true, grass = {}, clear: clear0 = [], onShade = null, quality = 'high', trees = 'mixed', flora = 0, dapple: dapple0 = 0, path = null, land = null,
} = {}) {
  // Mevsimli orman: seçeneklerden biri verilirse ek geometri, doku ve gölgelendirici parçaları kurulur; verilmezse orman eskisiyle aynıdır.
  const own0 = Object.fromEntries(Object.entries({ snow, leaves, autumn, fresh, blossom, dry, ice }).filter(([, v]) => v != null));
  const seasonal = season != null || Object.keys(own0).length > 0, toSeason = (s) => (s == null ? forestSeason('summer') : Array.isArray(s) ? forestSeason(...s) : forestSeason(s));
  const S0 = seasonal ? { ...toSeason(season), ...own0 } : null, H = shadeHooks(onShade);
  if (!['high', 'draft', 'auto'].includes(quality)) throw new Error(`Forest: unknown quality "${quality}" (known: high, draft, auto)`);
  const draft = quality === 'draft' || (quality === 'auto' && softwareGL(renderer));
  if (draft) { segments = Math.min(segments, 220); radius = Math.min(radius, 1500); inner = Math.min(inner, 160); farSpacing = Math.max(farSpacing, 24); undergrowth *= 0.4; moteCount = Math.min(moteCount, 800); rays0 = { ...rays0, steps: Math.min(rays0.steps ?? 16, 16) }; shadow0 = { ...shadow0, size: Math.min(shadow0.size ?? 1024, 1024) }; }
  const lod = lodOpt ?? (draft ? [14, 22, 90, 130] : seasonal ? [38, 54, 300, 380] : [40, 56, 420, 520]), sun0 = sunOpt ?? S0?.sun ?? [9, 172];
  const FOGB = { near: 0, haze: 0.00026, mist: 0.008, falloff: 0.05, base: 2, tint: 0.45, max: 1.6, veil: 0, veilFalloff: 0.012, veilBase: 0, patchy: 0 }, FOGD = { ...FOGB, ...S0?.fog, ...fog0 }, RAYD = { gain: 1, far: 300, steps: 36, haze: 0.15, forward: 1, shafts: 0, shaftWidth: 70, shaftCover: 0.4, ...rays0 }, SHD = { span: 170, size: 2048, ...shadow0 }, SKYD = { rayleigh: 1.9, mie: 0.0042, mieG: 0.9, disc: 1, stars: 0, moon: 0, ...sky0 }, heaven = !!sky0.lit;

  // ── Arazi ızgarası: ortada sık, kenarda seyrek (sinh eşlemesi). Yükseklik ve örtü bir kez hesaplanır, sonra ikili aradeğerle okunur. ──
  const N = segments, K = land?.k ?? 3.5, SK = Math.sinh(K), M = N + 1;
  const g2w = (s) => radius * Math.sinh(K * s) / SK, w2g = (x) => Math.asinh(x * SK / radius) / K;
  const axis = Float32Array.from({ length: M }, (_, i) => g2w(-1 + (2 * i) / N));
  const hs = new Float32Array(M * M), cs = new Float32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { hs[j * M + i] = land ? land.height(axis[i], axis[j]) : forestHeight(axis[i], axis[j], seed); cs[j * M + i] = (land ? land.cover(axis[i], axis[j]) : forestCover(axis[i], axis[j], { seed, clearings })) * (path ? 1 - pathAt(path, axis[i], axis[j], 1.5, 3.2) : 1); }
  const grid = (a) => (x, z) => {
    const u = clamp((w2g(x) + 1) * 0.5 * N, 0, N - 1e-4), v = clamp((w2g(z) + 1) * 0.5 * N, 0, N - 1e-4), i = Math.floor(u), j = Math.floor(v);
    const fx = (x - axis[i]) / (axis[i + 1] - axis[i]), fz = (z - axis[j]) / (axis[j + 1] - axis[j]), k = j * M + i;
    return lerp(lerp(a[k], a[k + 1], fx), lerp(a[k + M], a[k + M + 1], fx), fz);
  };
  const heightAt = grid(hs), coverAt = grid(cs);
  const layout = forestLayout({ seed, radius: radius * 0.93, inner, spacing, farSpacing, clearings, height: heightAt, cover: path ? (x, z) => coverAt(x, z) * (1 - pathAt(path, x, z, 1.6, 2.6)) : coverAt, trees, lone: land ? 0 : 1 });
  // land: kamera hep merkezin yakınındadır. Ağaçlar kurulumda merkezden dışa dizilir; böylece uzak yamaçlar her karede önden arkaya çizilir ve örtülen kartlar boyanmaz.
  if (land) { const d = layout.data, ord = (a, b) => { const id = Uint32Array.from({ length: b - a }, (_, i) => a + i), r = (i) => Math.hypot(d[i * 8], d[i * 8 + 2]); return id.sort((p, q) => r(p) - r(q) || p - q); }, was = d.slice(); let k = 0; for (const ids of [ord(0, layout.dynamic), ord(layout.dynamic, layout.count)]) for (const i of ids) d.set(was.subarray(i * 8, i * 8 + 8), k++ * 8); }

  // ── Paylaşılan uniform'lar: bütün malzemeler aynı nesnelere bakar ──
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const sunDir = new THREE.Vector3(), sunCol = new THREE.Color(), tmp = new THREE.Color();
  const U = {
    uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1, 1, 0) }, uTransl: { value: 0.9 },
    uSkyCube: { value: cubeRT.texture }, uFogP: { value: new THREE.Vector4() }, uFogL: { value: new THREE.Vector4(0, 0.01, 0, 0) }, uFogTint: { value: new THREE.Vector3(1, 1, 1) }, uFogWarm: { value: new THREE.Vector3(1, 1, 1) }, uFogDir: { value: new THREE.Vector3(0, 0, 1) }, uFogTime: { value: 0 }, uFogNear: { value: 0 }, uFogMax: { value: 9 },
    uShadowC: { value: new THREE.Vector3(0, 0, 100) },
    uShaftA: { value: new THREE.Vector3() }, uShaftB: { value: new THREE.Vector3() }, uShaft: { value: new THREE.Vector4() }, uSunA: { value: new THREE.Vector3() }, uSunB: { value: new THREE.Vector3() }, uDapple: { value: new THREE.Vector4(0, 0.5, 0, 0.1) },
  };
  const tex = plantTextures(seed, seasonal), skel = growSkeleton(seed * 7 + 23), wtex = seasonal ? winterTextures(seed, skel) : {};
  if (seasonal) Object.assign(U, {
    uSeason: { value: new THREE.Vector4() }, uSeason2: { value: new THREE.Vector4() }, uWindF: U.uWind, uSunW: { value: sunDir },
    tTwig: { value: wtex.twig }, tBare: { value: wtex.bare }, tLeafOrder: { value: tex.aux.leaf }, tBroadOrder: { value: tex.aux.broad }, tConiferSnow: { value: tex.aux.conifer },
  });
  Object.assign(U, { tFrond: { value: tex.frond }, tSprig: { value: tex.sprig }, tLeaf: { value: tex.leaf }, tFern: { value: tex.fern }, tConifer: { value: tex.conifer }, tBroad: { value: tex.broad } });
  if (path) { const a = (path.deg ?? 180) * RAD; U.uPath = { value: new THREE.Vector4(path.x ?? 0, path.z ?? 0, Math.cos(a), Math.sin(a)) }; U.uPathP = { value: path.phase ?? 1 }; }
  if (land?.uniforms) Object.assign(U, land.uniforms);
  /* uFootK: çizilen hedefte bir pikselin kompozisyonun kaç pikseli ettiği (--scale 2 karede 2, pozlama ölçümünün küçük hedefinde 1). Yüzey ayak izleri (doku düzeyi,
     kesim eşiği, ince katmanların sönmesi) bununla çarpılır: 4K karede dallar, yosun ve zemin 1080 karedekiyle aynı örtüyü verir, yalnız kenarları daha keskindir. Önce ince dallar
     1080'de pikselin altında eriyip 4K'da geri geliyordu: tepe örtüsü 4K'da 8 basamak daha açıktı. */
  U.uFootK = { value: 1 };
  const share = (sh) => { for (const k in U) sh.uniforms[k] = U[k]; for (const k in H.uniforms) sh.uniforms[k] = H.uniforms[k]; };

  // ── Gökyüzü, güneş, ortam ışığı ──
  // Bulutlar: Sky'ın kendi hacimsel bulutu tek ve iri bir kütle bıraktığı için kapalıdır; yerine şafağa yakışan ince,
  // uzun bulut şeritleri gökyüzü gölgelendiricisine eklenir: güneşe yakın olanlar alttan aydınlanır, ötekiler gri-mor kalır.
  // Göğün tavanı (fExpo): alçak güneşin çevresindeki hale pozlamadan sonra ton eşlemenin beyaza götürdüğü yere çıkar ve kadrajın üstünde düz beyaz bir
  // leke kalır. Pozlama biliniyorsa (update → exposure) göğün en parlak kanalı, pozlanmış değeriyle SKY_CAP'e yumuşakça yaklaşır; renk korunur, yani hale
  // beyaz bir düzlük değil sarıdan göğe inen bir geçiş olur. Güneşin diski dışarıda tutulur (o yanar), ortam ışığının göğü (envSky) sıkışmaz.
  const SKY_CAP = /* glsl */ `
        { vec3 fSk = texColor - sundiscColor; float fM = max(fSk.r, max(fSk.g, fSk.b)) * fExpo, fK0 = 0.4 * fCap; if (fExpo > 0.0 && fM > fK0) fSk *= (fK0 + (fCap - fK0) * (1.0 - exp(-(fM - fK0) / (fCap - fK0)))) / fM; texColor = fSk + sundiscColor; }`;
  const mkSky = (disc) => {
    const s = new Sky(); s.scale.setScalar(20000); const u = s.material.uniforms, m = s.material;
    u.rayleigh.value = 1.9; u.mieCoefficient.value = 0.0042; u.mieDirectionalG.value = 0.9; u.cloudCoverage.value = 0; u.showSunDisc.value = disc;
    const hook = 'vec3 texColor = skyInscatter + L0 * 0.04 + sundiscColor;';
    Object.assign(u, { fExpo: { value: 0 }, fCap: { value: sky0.cap ?? 1.1 } });
    if (m.fragmentShader.includes(hook)) m.fragmentShader = m.fragmentShader.replace('void main() {', 'uniform float fExpo, fCap;\nvoid main() {');
    if (m.fragmentShader.includes(hook) && heaven) {
      Object.assign(u, { fBands: { value: clouds }, fNight: { value: 0 }, fMoon: { value: 0 }, fKnee: { value: sky0.knee ?? 1.6 }, fDrift: { value: new THREE.Vector2(seed * 3.7 % 17, seed * 5.3 % 13) } });
      m.fragmentShader = m.fragmentShader.replace('void main() {', `${HEAVEN_PARS}\nvoid main() {`).replace(hook, `${hook}${HEAVEN}${SKY_CAP}`);
    } else if (m.fragmentShader.includes(hook)) {
      u.fBands = { value: clouds };
      m.fragmentShader = m.fragmentShader.replace('void main() {', 'uniform float fBands;\nvoid main() {').replace(hook, `${hook}
        if (direction.y > 0.0 && fBands > 0.0) {
          vec2 bp = direction.xz / (direction.y + 0.1), bq = vec2(bp.x * 0.83 + bp.y * 0.56, bp.y * 0.83 - bp.x * 0.56) * vec2(0.16, 1.05) + time * vec2(0.004, 0.0008);
          float bn = 0.5 * vnoise(bq) + 0.27 * vnoise(bq * vec2(2.3, 2.0) + 7.3) + 0.15 * vnoise(bq * vec2(5.1, 4.2) + 3.1) + 0.08 * vnoise(bq * vec2(11.0, 8.6) + 9.7);
          float bw = 0.5 + 0.5 * vnoise(bp * 0.23 + 4.7), bt = 0.62 - 0.75 * fBands * (0.35 + bw);
          float bd = smoothstep(bt, bt + 0.42, bn) * smoothstep(0.0, 0.09, direction.y) * (0.55 + 0.45 * smoothstep(0.9, 0.25, direction.y));
          float bf = max(cosTheta, 0.0), bLit = pow(bf, 3.0) * 0.6 + pow(bf, 24.0) * 2.4;
          vec3 bSun = vSunE * vSunFex * 0.016, bCol = skyInscatter * 0.6 + vec3(0.0009, 0.0008, 0.001) + bSun * vec3(1.0, 0.8, 0.62) * (0.5 + 5.0 * bLit) * mix(1.0, 0.55, smoothstep(0.2, 0.75, bd));
          texColor = mix(texColor, bCol, bd * 0.9);
        }${SKY_CAP}`);
    }
    return s;
  };
  const sky = mkSky(1), envSky = mkSky(0), envScene = new THREE.Scene(); sky.name = 'forest-sky';
  envScene.add(envSky); scene.add(sky); sky.renderOrder = 1;                 // opak nesnelerin sonunda: pahalı gölgelendiricisi yalnız açıkta kalan piksellerde çalışır
  const cubeCam = new THREE.CubeCamera(1, 50000, cubeRT), pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
  let envRT = null, skyWas = '';
  const sun = new THREE.DirectionalLight('#ffffff', 3), hemi = new THREE.HemisphereLight('#a8c0e8', '#2a2a1c', 0.3);
  sun.castShadow = true; sun.shadow.mapSize.set(SHD.size, SHD.size); sun.shadow.radius = Math.min(2.2, 0.35 + SHD.size / 2200);
  const bounceLight = new THREE.AmbientLight('#c9b878', 0); bounceLight.visible = Object.keys(bounce0).length > 0;                     // güneşli zeminden ve yapraklardan yansıyan sıcak ışık
  scene.add(sun, sun.target, hemi, bounceLight);
  if (renderer) renderer.shadowMap.enabled = true;

  // ── Bitki malzemesi: tek bir standart malzeme; kesim, kabuk, rüzgâr, ışık geçirgenliği ve sis içine yamanır ──
  const PLANT_V = seasonal ? `${PLANT_PARS_V}\nflat varying float vTree, fScaleF; uniform vec4 uSeason;` : PLANT_PARS_V, PROJECT = seasonal ? PLANT_PROJECT_SEASON : PLANT_PROJECT;
  const PLANT_F = seasonal ? `${PLANT_PARS_F}\n${PLANT_PARS_F_SEASON}` : PLANT_PARS_F, CUT = seasonal ? PLANT_CUT_SEASON : PLANT_CUT, plantHook = H.any(H.plants), wNormal = 'inverseTransformDirection(normalize(vNormal), viewMatrix)', snowVar = seasonal ? 'fSnow' : '0.0';
  const plantMat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide, ...(seasonal ? { depthFunc: THREE.EqualDepth, depthWrite: false } : { alphaToCoverage: true }), envMapIntensity: 0.55 });
  plantMat.onBeforeCompile = (sh) => {
    share(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\ninvariant gl_Position;\n${PLANT_V}`).replace('#include <project_vertex>', PROJECT);
    if (land?.rockPars) sh.fragmentShader = sh.fragmentShader.replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>\n${land.rockPars}`);
    sh.fragmentShader = `#define F_KILL ${seasonal ? '' : 'discard;'}\n${sh.fragmentShader}`.replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>\n${SURFACE}`).replace('#include <common>', `#include <common>\n${PLANT_F}\n${FOG}\n${SHAFT}${DAPPLE}${plantHook ? `\n#define forestNoise fNoise\n${H.pars(H.plants)}` : ''}`)
      .replace('#include <map_fragment>', `${CUT}
        if (fA < 0.04) { F_KILL }
        diffuseColor.a = fA;
        float fBump = 0.0, fMoss = 0.0;
        if (fKind == 0.0) {
          vec3 tone, fNw = inverseTransformDirection(normalize(vNormal), viewMatrix); float fM = (length(dFdx(vFW)) + length(dFdy(vFW))) * uFootK;
          if (vData.w < 1.5) {
            float fc = max(abs(fDx.x) + abs(fDy.x), 1e-6); vec2 bw = vec2(1.0 - smoothstep(0.006, 0.026, fc), 1.0 - smoothstep(0.002, 0.007, fc)); bool thick = vData.w < 0.05 || vData.w > 0.5;
            fBump = fBark(vCard, vData.w < 0.5 ? 1.0 : 0.0, bw, tone); diffuseColor.rgb = vCol * tone; fBump *= thick ? (vData.w < 0.5 ? 0.014 : 0.018) * bw.x : 0.003 * bw.x;
            // Yosun: dipte, köklerin sırtında ve gövdenin ışık almayan yanında; yarıklardan başlayıp kabuğu örter.
            float wet = (1.0 - smoothstep(0.25, 2.6, vObj.y)) * 0.75 + 0.55 * max(fNw.y, 0.0) + 0.28 * dot(normalize(fNw.xz + 1e-5), vec2(-0.6, 0.8)), mn = fNoiseP(vec2(vCard.x * 9.0, vObj.y * 3.6), 9.0) * 0.6 + fNoiseP(vec2(vCard.x * 27.0, vObj.y * 11.0), 27.0) * 0.4;
            fMoss = thick ? smoothstep(0.62, 0.9, wet + 0.75 * mn - 0.15) : 0.0;
          } else {
            fBump = fStone(vObj, 1.0 - smoothstep(0.004, 0.03, fM), tone) * 0.035; diffuseColor.rgb = tone * mix(vec3(1.0), vCol * 6.0, 0.25); if (vData.w > 2.2) { diffuseColor.rgb = vCol * (0.55 + 2.4 * tone); fBump *= 0.12; }${land?.rock ?? ''}
            fMoss = vData.w > 2.2 ? 0.0 : smoothstep(0.5, 0.78, fNw.y * 0.8 + 0.7 * (fNoise(vObj.xz * 2.3 + 3.0) * 0.6 + fNoise(vObj.xz * 9.0 + vObj.y * 5.0) * 0.4) - 0.22);
          }
          if (fMoss > 0.0) {
            float tuft = vData.w < 1.5 ? fNoiseP(vec2(vCard.x * 110.0, vObj.y * 46.0), 110.0) * 0.55 + fNoiseP(vec2(vCard.x * 260.0, vObj.y * 105.0), 260.0) * 0.45 : fNoise(vObj.xz * 41.0 + vObj.y * vec2(37.0, 29.0)) * 0.6 + fNoise(vObj.xy * 97.0 + vObj.z * 83.0) * 0.4, mk = 1.0 - smoothstep(0.004, 0.025, fM); tuft = mix(0.5, tuft, mk); fMoss *= mix(0.5, 1.0, mk);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.030, 0.052, 0.012), vec3(0.17, 0.235, 0.045), tuft * tuft * 1.5), fMoss); fBump = mix(fBump, 0.012 + 0.016 * tuft, fMoss);
          }
        } else diffuseColor.rgb = vCol * (fKind == 3.0 ? vec3(0.74 + 0.36 * smoothstep(0.0, 0.7, abs(vCard.y - 0.5) * 2.0)) : fTex.rgb);                      // ot: orta damar koyu, kenarlar açık${seasonal ? PLANT_COLOR_SEASON : ''}${H.at(H.plants, 'color', 'diffuseColor.rgb', snowVar, wNormal)}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(vNormal);
        /* Uzak ağaç çapraz panolardır ama tacın bir hacmi vardır: ortası bakana, kenarları yana döner (ladinde koni, geniş yapraklıda yumru yumru bir kubbe); dal katları ve yaprak
           kümeleri normali oynatır. Panonun kendi normaliyle bütün taç tek bir ton alıyor, yamaçtaki orman kesilmiş karton gibi duruyordu. */
        float fCrown = 1.0;
        if (fKind == 1.0 && vData.w > 2.5 && vData.w < 4.5) {
          bool fCo = vData.w < 3.5; float fu = vCard.x * 2.0 - 1.0, fwd = fCo ? max(1.0 - vCard.y, 0.06) : max(sqrt(max(1.0 - pow(abs(vCard.y * 2.0 - 1.16) / 0.86, 2.0), 0.0)), 0.12), fq = clamp(fu / fwd, -1.0, 1.0);
          float fkp = 1.0 - smoothstep(0.35, 1.6, (length(dFdx(vFW)) + length(dFdy(vFW))) * uFootK);
          float fcl = (fNoise(vec2(vCard.x * 7.0 + vFW.x * 0.11, vCard.y * (fCo ? 15.0 : 7.0) + vFW.z * 0.11) + vData.z * 9.0) - 0.5) * fkp;
          vec3 fVd = normalize(vViewPosition), fUpV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), fRt = normalize(cross(fUpV, fVd)); float fsd = sign(dot(fRt, dFdx(vCard.x) * dFdx(-vViewPosition) + dFdy(vCard.x) * dFdy(-vViewPosition)) + 1e-9);
          normal = normalize(fRt * fsd * (fq * 0.95 + fcl * 0.9) + cross(fRt, fUpV) * sqrt(max(1.0 - fq * fq, 0.0)) + fUpV * ((fCo ? 0.7 : (vCard.y - 0.5) * 1.7) + fcl * 1.3));
          /* kendi gölgesi: tacın dibi ve kümelerin arası göğü az görür, tepe sürgünleri açıktır */
          fCrown = mix(0.55, 2.5, smoothstep(0.1, 0.95, vCard.y + fcl * 0.5)) * (1.0 - 0.45 * fq * fq * fq * fq) * (1.0 + fcl * 1.3);
          /* ladinin dalları yatay yelpazelerdir: her katın üstü göğü görür, altı koyudur; uçlarda sürgün açıktır. Geniş yapraklının kümeleri kadar ışık alır, yoksa gölgedeki yamaç kara bir kütle olur */
          if (fCo) { float fTier = mix(0.5, fNoise(vec2(fq * 1.6 + vData.z * 7.0, vCard.y * 21.0 - abs(fq) * 2.2 + vData.z * 3.0)), fkp); fCrown *= mix(1.15, 2.5, smoothstep(0.3, 0.72, fTier)) * mix(1.0, 1.25, fq * fq); diffuseColor.rgb *= mix(vec3(1.0), vec3(1.30, 1.22, 0.95), 0.6 * smoothstep(0.45, 0.8, fTier)); }
        } else if (fKind == 1.0 && (vData.w < 0.5 || (vData.w > 1.5 && vData.w < 2.5))) {
          /* Yakin tac da ayni gogu gorur: dalin govdeye bakan dibi koyu, ucundaki surgun aciktir; genis yaprakta kumeden kumeye degisir. Uzak pano bu payi alirken yakin dal almiyor, kameranin onundeki ladin kara bir siluet kaliyordu. */
          fCrown = vData.w < 0.5 ? mix(0.9, 3.6, smoothstep(0.1, 0.9, vCard.x)) : mix(1.3, 2.6, fract(vData.z * 7.31));${seasonal ? ' fCrown = mix(fCrown, 1.0, fSnow);' : ''}
        }
        if (fKind == 0.0) normal = fTilt(normal, vec2(dFdx(fBump), dFdy(fBump)) * (1.0 - smoothstep(0.02, 0.08, length(dFdx(vFW)) * uFootK)));${seasonal ? PLANT_NORMAL_SEASON : ''}
        nonPerturbedNormal = normal;`)
      .replace('#include <lights_fragment_begin>', LIGHTS(`
        #if NUM_DIR_LIGHTS > 0
          // Yaprak ışığı geçirir: güneşe karşı bakarken taçlar içten aydınlanır.
          if (fKind >= 1.0${seasonal ? ' && fPar != 5.0' : ''}) reflectedLight.directDiffuse += ${seasonal ? '(1.0 - 0.8 * max(fSnow, fPar == 0.0 ? fPad : 0.0)) * ' : ''}directLight.color * material.diffuseColor * ${seasonal ? 'mix(vec3(1.5, 1.3, 0.4), vec3(1.3, 1.0, 0.7), max(uSeason.z, fSnow))' : 'vec3(1.5, 1.3, 0.4)'} * (fKind == 3.0 ? 0.5 : vData.w > 2.5 ? 0.35 : 1.0) * (0.1 + uTransl * pow(max(-dot(geometryViewDir, directLight.direction), 0.0), 2.5));
        #endif${seasonal ? SNOW_LIGHT('fSnow') : ''}`))
      // Bitki göğü yansıtmaz: ortamın aynasal okuması (iki süzülmüş küp örneği) atlanır, yayınık olanı kalır.
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )', '0'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { /* Ağaç altında ortam ışığı yönlüdür: gök yukarıdan, zemin sekmesi alttan gelir; yana ve aşağı bakan yüzey daha az alır. Gövdenin ve kayanın dibi kapanır (toprakla birleştiği yer koyudur). */
          float fUpA = inverseTransformDirection(normal, viewMatrix).y, fDirA = mix(0.5, 1.0, smoothstep(-0.6, 0.9, fUpA)) + 0.14 * smoothstep(-0.2, -0.95, fUpA);
          float fOccA = fKind == 0.0 ? (vData.w < 1.5 ? mix(0.3, 1.0, smoothstep(0.0, 1.5, vObj.y)) : mix(0.66, 1.0, smoothstep(0.0, 0.14, vObj.y)) /* taş: yalnız toprağa değen kuşak; çakıl bütünüyle kararmaz */) : 1.0;
          reflectedLight.indirectDiffuse *= fDirA * fOccA * fCrown; reflectedLight.directDiffuse *= mix(1.0, fCrown, 0.45); reflectedLight.indirectSpecular *= fOccA; }
        reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * (fKind >= 1.0 ? 0.016 : 0.04);                       // mat yüzeyin göğü yansıtması: süzülmüş ortam ışığı yeter, ayrı doku okunmaz
        if (fKind >= 1.0) { reflectedLight.directSpecular *= 0.12; reflectedLight.indirectSpecular *= 0.3; }                 // yaprak ayna değildir: sıyıran ışıkta ağarmasın${seasonal ? SNOW_AMBIENT : ''}`)
      .replace('#include <fog_fragment>', `${H.at(H.plants, 'light', 'gl_FragColor.rgb', snowVar, wNormal)}gl_FragColor.rgb = fFog(gl_FragColor.rgb, vFW);`);
  };
  plantMat.customProgramCacheKey = () => `forest-plant3${seasonal ? '-season' : ''}${land ? '-land' : ''}${H.key}`;
  // Örtü geçişi: her bitki ağının renksiz bir eşi önce çizilir ve kartların kesilmiş derinliğini (çok örnekli hedefte örnek örnek) yazar; pahalı malzeme
  // sonra yalnız görünen piksellerde, derinliği eşit olanlarda çalışır. Üst üste binen yaprak katmanları böylece bir kez boyanır.
  // Yalnız mevsimli ormanda: mevsimsiz bitkinin boyası ucuzdur, ikinci çizim kazandırdığından pahalıya gelir (ölçüldü).
  const coverMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, alphaToCoverage: true });
  coverMat.onBeforeCompile = (sh) => {
    share(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\ninvariant gl_Position;\n${PLANT_V}`).replace('#include <project_vertex>', PROJECT);
    sh.fragmentShader = `#define F_KILL discard;\n${sh.fragmentShader}`.replace('#include <common>', `#include <common>\n${PLANT_F}`).replace('#include <map_fragment>', `${CUT}\n if (fA < 0.04) discard; diffuseColor.a = fA;`);
  };
  coverMat.customProgramCacheKey = () => `forest-plant-cover${seasonal ? '-season' : ''}`;
  // Gölge haritası ve huzmelerin derinliği: yalın kesim.
  U.tCut = { value: cutTexture(tex, wtex, 512) };
  const lean = (thin) => new THREE.ShaderMaterial({ uniforms: { ...U, uThin: { value: thin } }, vertexShader: LEAN_V(seasonal), fragmentShader: LEAN_F(seasonal), side: THREE.DoubleSide }), plantDepth = lean(0), plantShadow = lean(0);

  let prepass = false;
  const meshes = [];                                             // ön geçişte derinlik malzemesine geçecek her şey: [mesh, asıl malzeme, derinlik malzemesi]
  const covers = [];
  // three.js aynı malzemeli ağları sınır kürelerinin uzaklığına göre dizer. Hepsinin küresi aynıdır: çizim sırası kurulum sırasıdır (yakın düzey önce),
  // ne kameraya ne de ilk çizilen kareye bağlıdır.
  const EVEN = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const instanced = (geo, cap, { cast = true, receive = true, cover = true, name = 'plant' } = {}) => {
    const g = geo.clone ? geo : geo;
    g.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4).fill(1), 4));
    const m = new THREE.InstancedMesh(g, plantMat, cap);
    m.customDepthMaterial = plantShadow; m.name = `forest-${name}`; m.castShadow = cast; m.receiveShadow = receive; m.frustumCulled = false; m.boundingSphere = EVEN; m.count = 0; m.userData.noOutline = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.attributes.aInst.setUsage(THREE.DynamicDrawUsage);
    if (cover && seasonal) {
      const z = new THREE.InstancedMesh(g, coverMat, 0);
      z.instanceMatrix = m.instanceMatrix; z.name = `${m.name}-cover`; z.frustumCulled = false; z.boundingSphere = EVEN; z.renderOrder = -1; z.userData.noOutline = z.userData.twin = true;
      Object.defineProperty(z, 'count', { get: () => m.count, set() {} }); Object.defineProperty(z, 'visible', { get: () => !prepass && m.visible, set() {} });
      scene.add(z); covers.push(z);
    }
    m.renderOrder = -0.9 + 0.1 * Math.max(0, [/hero/, /near/, /grass$|fern/, /shrub|stone|boulder/, /mid/, /far/, /ring/].findIndex((q) => q.test(name)));      // önden arkaya: arkadaki pikseller boyanmadan elenir
    scene.add(m); meshes.push([m, plantMat, plantDepth]);
    return m;
  };

  // Bir örnek ağının gölge eşi: gölge geçişi yalnız ışığın kutusuna, asıl geçişler yalnız kameranın görüş hacmine giren örnekleri çizsin diye
  // ayrıdır. Örnek sayısı gölge geçişinin dışında sıfırdır, yani başka hiçbir geçişte görünmez.
  const caster = (m) => {
    const g = new THREE.BufferGeometry(); for (const k in m.geometry.attributes) if (k !== 'aInst') g.setAttribute(k, m.geometry.attributes[k]); g.setIndex(m.geometry.index);
    const c = instanced(g, m.instanceMatrix.count, { cover: false, name: `${m.name.slice(7)}-shadow` }); m.castShadow = false; c.userData.shown = 0;
    c.onBeforeShadow = () => { c.count = c.userData.shown; }; c.onAfterShadow = () => { c.count = 0; };
    return c;
  };
  // Yerinden kıpırdamayan bitkiler (uzak ağaçlar, serpinti): örnekler dünyaya çakılı gözlere bölünür, her karede yalnız görünen gözlerdekiler
  // ağa kopyalanır. Kurulumdaki sıra korunur: çok uzakta derinlik değerleri eşitlenir ve son çizilen kazanır, sıra değişirse pikseller de değişir.
  const statics = [];
  const planted = (geo, M4, T4, size, opts) => {
    const n = M4.length / 16, m = instanced(geo, Math.max(1, n), opts), c = opts.cast ? caster(m) : null;
    m.instanceMatrix.setUsage(THREE.StaticDrawUsage); geo.attributes.aInst.setUsage(THREE.StaticDrawUsage); c?.instanceMatrix.setUsage(THREE.StaticDrawUsage); c?.geometry.attributes.aInst.setUsage(THREE.StaticDrawUsage);
    if (geo.boundingBox === null) geo.computeBoundingBox();
    const bb = geo.boundingBox, rx = Math.hypot(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.z, bb.max.z)), ids = new Map(), boxes = [], cell = new Uint16Array(n), all = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const o = i * 16, x = M4[o + 12], y = M4[o + 13], z = M4[o + 14], r = rx * Math.hypot(M4[o], M4[o + 2]) + 2, sy = M4[o + 5], key = `${Math.floor(x / size)},${Math.floor(z / size)}`;
      if (!ids.has(key)) { ids.set(key, boxes.length); boxes.push(new THREE.Box3()); }
      const b = boxes[(cell[i] = ids.get(key))]; b.expandByPoint(v.set(x - r, y + bb.min.y * sy - 2, z - r)); b.expandByPoint(v.set(x + r, y + bb.max.y * sy + 2, z + r));
    }
    for (const b of boxes) all.union(b);
    m.boundingBox = all;
    const st = { m, c, n, M4: Float32Array.from(M4), T4: Float32Array.from(T4), cell, spheres: boxes.map((b) => b.getBoundingSphere(new THREE.Sphere())), see: new Uint8Array(boxes.length), dirty: true };
    statics.push(st);
    return st;
  };

  // ── Arazi ──
  const terrainGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(M * M * 3), col = new Float32Array(M * M * 3), cov = new Float32Array(M * M), idx = new Uint32Array(N * N * 6);
    const floor = lin('#3b2c1c'), moss = lin('#33421c'), meadow = lin('#5d7a2c'), dry = lin('#8c8742'), wet = lin('#231d14'), rock = lin('#5a554e'), canopy = lin('#1c3a20');
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = j * M + i; pos[k * 3] = axis[i]; pos[k * 3 + 1] = hs[k]; pos[k * 3 + 2] = axis[j]; }
    for (let j = 0, n = 0; j < N; j++) for (let i = 0; i < N; i++, n += 6) { const a = j * M + i, b2 = a + 1, c = a + M, d = c + 1; idx.set([a, c, b2, b2, c, d], n); }
    terrainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); terrainGeo.setIndex(new THREE.BufferAttribute(idx, 1)); terrainGeo.computeVertexNormals();
    const nor = terrainGeo.attributes.normal;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const k = j * M + i, x = axis[i], z = axis[j], y = hs[k], c = cs[k], r = Math.hypot(x, z), n1 = fbm(x * 0.05 + 3, z * 0.05, 3), n2 = fbm(x * 0.013 + 9, z * 0.013 + 4, 3);
      let cc = mix3(mix3(meadow, dry, sstep(0.4, 0.7, n2)), mix3(floor, moss, sstep(0.42, 0.62, n1)), sstep(0.25, 0.7, c));
      cc = mix3(cc, canopy, sstep(inner * 0.9, inner * 1.3, r) * sstep(0.3, 0.6, c) * 0.9);          // uzakta zemin taçların rengine döner
      cc = mix3(cc, rock, sstep(0.82, 0.62, nor.getY(k) + (n1 - 0.5) * 0.15));
      cc = mix3(cc, wet, sstep(1.6, 0.2, y));
      col.set(mul(cc, 0.85 + 0.3 * n1), k * 3); cov[k] = c;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(col, 3)); terrainGeo.setAttribute('aCover', new THREE.BufferAttribute(cov, 1));
  }
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.5 });
  terrainMat.onBeforeCompile = (sh) => {
    share(sh); if (land?.ground?.deep) sh.uniforms.tHeight = { value: hTex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCover; varying float vCover; varying vec3 vFW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vCover = aCover;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>\n${SURFACE}`).replace('#include <common>', `#include <common>\nvarying float vCover; varying vec3 vFW; uniform vec3 uShadowC; uniform float uFootK;\n${NOISE}\n${FOG}\n${SHAFT}${DAPPLE}${land?.ground ? land.ground.pars : ''}${path ? PATH_PARS : ''}${seasonal ? `${SEASON_PARS}${SNOW_GROUND}` : ''}${H.any(['ground']) ? `\n#define forestNoise fNoise\n${H.pars(['ground'])}` : ''}`)
      .replace('#include <lights_fragment_begin>', seasonal ? LIGHTS(SNOW_LIGHT('fSnow')).replace('directLight.color *= fShaft(vFW) *', 'directLight.color *= mix(1.0, fLit, fSnow) * fShaft(vFW) *') : LIGHTS())
      .replace('#include <map_fragment>', `
        float fD = length(vFW - cameraPosition), fNear = 1.0 - smoothstep(14.0, 70.0, fD), fClose = 1.0 - smoothstep(2.5, 16.0, fD);
        /* İnce katmanların kafesi dünya eksenlerinden döndürülür (her oktav başka açıda): eksenle hizalı değer gürültüsü yakında ve 4K'da düzenli sıralar, döşeme gibi bir gren veriyordu. */
        const mat2 F_R1 = mat2(0.7986, 0.6018, -0.6018, 0.7986), F_R2 = mat2(0.2924, -0.9563, 0.9563, 0.2924);
        float fPx = (length(dFdx(vFW.xz)) + length(dFdy(vFW.xz))) * uFootK /* ayak izi kompozisyonun kendi pikseliyle ölçülür: ince zemin katmanları 4K'da daha uzağa açılıp 1080 karede olmayan bir gren eklemez */, n1 = fNoise(vFW.xz * 0.8), n2 = 0.0, n3 = 0.0, n4 = 0.0, n5 = 0.0, n6 = 0.0, fW5 = 0.0, fBump = 0.0, fFine = 0.0, fK = 1.0 - smoothstep(0.007, 0.028, fPx);
        bool fBare = true; ${land?.ground?.first ?? ''}                 // çayır ve orman tabanı; üstü bütünüyle başka bir zeminle (kum, çakıl) örtülen yerde hesaplanmaz
        if (fBare) {
        n2 = fNoise(vFW.xz * 0.09 + 7.0) * 0.6 + fNoise(vFW.xz * 0.27 + 3.0) * 0.4; n4 = fNoise(vFW.xz * 0.023 + 11.0); if (fClose > 0.0${path ? ' || true' : ''}) n3 = fNoise(F_R1 * vFW.xz * 6.1) * 0.6 + fNoise(F_R2 * vFW.xz * 19.0) * 0.4;
        for (int i = 0; i < 4; i++) { float fq = 0.045 * pow(2.6, float(i)), k = 1.0 - smoothstep(0.2, 0.8, fq * fPx); if (k > 0.0) n5 += k * fNoise(vFW.xz * fq + float(i) * 17.3); fW5 += k; }   // pikselden küçük ölçekler söner
        n5 = fW5 > 0.0 ? n5 / fW5 : 0.5;
        n6 = 1.0 - smoothstep(30.0, 140.0, fD); if (n6 > 0.0) n6 *= fNoise(vFW.xz * vec2(2.3, 2.9)); fBump = n1 * fNear + n3 * 0.22 * fClose + n6 * 0.5;
        diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * n1, fNear) * (1.0 - 0.45 * n6 * (1.0 - vCover)) * (0.6 + 0.8 * n2) * (0.72 + 0.56 * n4) * mix(1.0, 0.45 + 1.1 * n5, min(fW5, 1.0) * (1.0 - 0.6 * vCover)) * mix(1.0, 0.6 + 0.8 * n3, fClose);
        // Çayır: iri ton lekeleri (taze ot, kurumuş saman, koyu saz), rüzgârın yatırdığı şeritler ve çiçek öbekleri (sarı, beyaz, mor).
        // Yakında çiçekler tek tek benek, uzakta öbeğin ortalama rengi.
        float fMeadow = (1.0 - smoothstep(0.12, 0.45, vCover)) * smoothstep(0.3, 1.4, vFW.y);
        if (fMeadow > 0.0) {
        float fT1 = fNoise(vFW.xz * 0.0085 + 21.0), fT2 = fNoise(vFW.xz * 0.031 + 5.0);
        vec3 fTone = mix(mix(vec3(0.72, 1.02, 0.6), vec3(1.5, 1.22, 0.62), smoothstep(0.42, 0.7, fT1 * 0.65 + fT2 * 0.35)), vec3(0.5, 0.66, 0.5), smoothstep(0.55, 0.8, fNoise(vFW.xz * 0.017 + 40.0) * 0.7 + fT2 * 0.3));
        fTone *= 0.84 + 0.32 * fNoise(vec2(dot(vFW.xz, vec2(0.34, 0.94)) * 0.02, dot(vFW.xz, vec2(0.94, -0.34)) * 0.22));
        diffuseColor.rgb *= mix(vec3(1.0), fTone, fMeadow);
        float fDrift = smoothstep(0.5, 0.72, fNoise(vFW.xz * 0.014 + 63.0) * 0.6 + fNoise(vFW.xz * 0.052 + 9.0) * 0.4) * fMeadow, fPick = fNoise(vFW.xz * 0.006 + 77.0);
        vec2 fCell = floor(vFW.xz * 3.1);
        float fDot = step(0.8, fHash(fCell)) * smoothstep(0.42, 0.2, length(fract(vFW.xz * 3.1) - 0.5 - 0.25 * (vec2(fHash(fCell + 3.0), fHash(fCell + 7.0)) - 0.5)));
        vec3 fFlower = fPick < 0.4 ? vec3(0.95, 0.72, 0.06) : fPick < 0.62 ? vec3(0.9, 0.9, 0.82) : vec3(0.5, 0.3, 0.78);
        diffuseColor.rgb = mix(diffuseColor.rgb, fFlower, fDrift * mix(fDot, 0.3, smoothstep(0.03, 0.2, fPx)));
        }
        // Kameranın dibi: dökülmüş iğneler ve çürümüş yaprak kırıntısı, yosun yastıkları, tek tük çakıl. Yükseklik (fFine, m) normali de büker.
        if (fK > 0.0) {
          vec2 gp = vFW.xz; float duff = smoothstep(0.1, 0.45, vCover) * smoothstep(0.35, 0.9, vFW.y), g1 = fNoise(F_R2 * gp * 23.0) * 0.6 + fNoise(F_R1 * gp * 61.0) * 0.4, mossy = smoothstep(0.52, 0.66, fNoise(gp * 0.9 + 60.0) * 0.6 + fNoise(gp * 3.7 + 8.0) * 0.4) * (0.35 + 0.65 * duff);
          vec3 gc = diffuseColor.rgb * (0.55 + 0.9 * g1); fFine = 0.012 * g1;
          for (int L = 0; L < 4; L++) {
            float an = 1.1 + 2.4 * float(L); vec2 q = mat2(cos(an), sin(an), -sin(an), cos(an)) * gp * (L == 3 ? 17.0 : 27.0) + float(L) * 7.7, c = floor(q); float id = fHash(c + float(L) * 13.0), a2 = 6.2832 * fHash(c + 3.1);
            vec2 d = q - c - 0.5 - 0.2 * (vec2(fHash(c + 9.0), fHash(c + 13.0)) - 0.5); d = mat2(cos(a2), sin(a2), -sin(a2), cos(a2)) * d; float w = L == 3 ? 0.2 * (1.0 - 5.5 * d.x * d.x) : 0.035, sh = L == 3 ? abs(d.y) - w : max(abs(d.y + 0.25 * d.x * d.x) - w, abs(d.x) - 0.42), a = (1.0 - smoothstep(-0.015, 0.02, sh)) * step(id, (L == 3 ? 0.4 : 0.8) * duff + 0.06);
            vec3 k = mix(vec3(0.085, 0.045, 0.018), vec3(0.25, 0.145, 0.058), fHash(c + 21.0)) * (0.75 + 0.5 * smoothstep(0.0, 0.05, abs(d.y)));
            gc = mix(gc * (1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.14, sh)) * duff), k, a); fFine = mix(fFine, 0.012 + 0.003 * float(L), a);
          }
          float tf = fNoise(F_R1 * gp * 47.0) * 0.55 + fNoise(F_R2 * gp * 110.0) * 0.45; gc = mix(gc, mix(vec3(0.026, 0.046, 0.010), vec3(0.145, 0.205, 0.040), tf * tf * 1.5), mossy); fFine = mix(fFine, 0.022 + 0.018 * tf, mossy);
          vec2 pq = gp * 6.5, pc = floor(pq), po = pq - pc - 0.5 - 0.4 * (vec2(fHash(pc + 2.0), fHash(pc + 6.0)) - 0.5); float pr = 0.12 + 0.16 * fHash(pc + 11.0), pd = length(po * vec2(1.0, 0.75 + 0.5 * fHash(pc + 4.0))) / pr + 0.35 * (fNoise(pq * 5.0) - 0.5);
          float peb = (1.0 - smoothstep(0.92, 1.0, pd)) * step(0.9, fHash(pc + 31.0)); gc = mix(gc * (1.0 - 0.4 * (1.0 - smoothstep(1.0, 1.5, pd)) * step(0.9, fHash(pc + 31.0))), vec3(0.19, 0.18, 0.165) * (0.6 + 0.6 * g1), peb); fFine = mix(fFine, 0.03 * sqrt(max(1.0 - pd * pd, 0.0)) + 0.01, peb);
          diffuseColor.rgb = mix(diffuseColor.rgb, gc, fK);
        }
        }
        // Gölge haritasının dışında taçların gölgesi yoktur: zemini örtüye göre karart.
        diffuseColor.rgb *= mix(1.0, 1.0 - 0.6 * vCover, smoothstep(0.7, 1.0, length(vFW.xz - uShadowC.xy) / uShadowC.z));`)
      .replace('#include <color_fragment>', `#include <color_fragment>${path ? PATH_GROUND : ''}${land?.ground ? land.ground.color : ''}${seasonal ? `${(land?.ground?.season ?? ((s) => (flora > 0 ? s.replace('mix(0.32, 1.05', 'mix(0.85, 1.05') : s)))(GROUND_SEASON).replace('diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35', 'sn *= mix(1.0, 1.0 - 0.45 * vCover, smoothstep(0.7, 1.0, length(vFW.xz - uShadowC.xy) / uShadowC.z)); diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35')}` : ''}${H.at(['ground'], 'color', 'diffuseColor.rgb', snowVar, wNormal)}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 g = vec2(dFdx(fBump), dFdy(fBump)) / (length(dFdx(vFW)) + length(dFdy(vFW)) + 1e-5); normal = normalize(normal - 0.22 * vec3(g, 0.0)); if (fK > 0.0) normal = fTilt(normal, vec2(dFdx(fFine), dFdy(fFine)) * fK); }${seasonal ? '\nnormal = normalize(mix(normal, normalize((viewMatrix * vec4(fSnowN, 0.0)).xyz), fSnow));' : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${land?.ground?.rough ?? ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 1.0 - 0.42 * smoothstep(0.25, 0.9, vCover); /* taçların altında gök kapalıdır: zemin ortam ışığını az alır, güneş lekeleri aynı kalır */${seasonal ? SNOW_AMBIENT : ''}`)
      .replace('#include <fog_fragment>', `${H.at(['ground'], 'light', 'gl_FragColor.rgb', snowVar, wNormal)}gl_FragColor.rgb = ${land ? 'mix(fFog(gl_FragColor.rgb, vFW), gl_FragColor.rgb, smoothstep(0.0, -0.12, vFW.y))' : 'fFog(gl_FragColor.rgb, vFW)'};`);
  };
  terrainMat.customProgramCacheKey = () => `forest-terrain2${seasonal ? '-season' : ''}${flora > 0 ? '-flora' : ''}${land ? '-land' : ''}${path ? '-path' : ''}${H.key}`;
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = terrain.castShadow = true; terrain.frustumCulled = false; terrain.userData.noOutline = true;
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  scene.add(terrain);
  // Çizilen, arazinin karolarıdır: köşe verisi ortaktır, her karonun kendi dizini ve sınır küresi vardır; görüş hacmine girmeyen karo hiçbir geçişte
  // çizilmez. Ana ağ (forest.terrain) malzemenin, gölge ayarının ve bütün geometrinin sahibi olarak kalır ama kendisi çizilmez.
  const terrainTiles = [];
  {
    const T = Math.max(1, Math.round(N / 54)), pos = terrainGeo.attributes.position.array, all = terrainGeo.index.array, cut = (t) => Math.round((t * N) / T);
    for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
      const i0 = cut(ti), i1 = cut(ti + 1), j0 = cut(tj), j1 = cut(tj + 1), idx = new Uint32Array((i1 - i0) * (j1 - j0) * 6), g = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3();
      for (let j = j0, n = 0; j < j1; j++, n += (i1 - i0) * 6) idx.set(all.subarray((j * N + i0) * 6, (j * N + i1) * 6), n);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) box.expandByPoint(v.fromArray(pos, (j * M + i) * 3));
      for (const k in terrainGeo.attributes) g.setAttribute(k, terrainGeo.attributes[k]);
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, terrainMat); m.name = 'forest-terrain'; m.receiveShadow = m.castShadow = true; m.userData.noOutline = true;
      terrain.add(m); terrainTiles.push(m); meshes.push([m, terrainMat, depthOnly]);
    }
  }
  terrainGeo.setDrawRange(0, 0);

  // Yükseklik + örtü dokusu: su derinliği ve yansımadaki kıyı çizgisi buradan okunur.
  const hData = new Uint16Array(M * M * 2);
  for (let k = 0; k < M * M; k++) { hData[k * 2] = THREE.DataUtils.toHalfFloat(clamp(hs[k], -60, 6e4)); hData[k * 2 + 1] = THREE.DataUtils.toHalfFloat(cs[k]); }
  const hTex = new THREE.DataTexture(hData, M, M, THREE.RGFormat, THREE.HalfFloatType);
  hTex.minFilter = hTex.magFilter = THREE.LinearFilter; hTex.needsUpdate = true;
  // ── Dere: gökyüzünü, kıyıdaki ağaç çizgisini ve sırtları yansıtan su. Yansıma çözümseldir: yansıyan ışın yükseklik dokusunda
  //    yürütülür (arazi + örtüden ağaç boyu); çarparsa koyu orman, çarpmazsa gökyüzü. Üstüne Fresnel, güneşin pırıltı yolu ve rüzgâr lekeleri. ──
  const waterMat = land?.water ? land.water({ U, H, hTex, grid: new THREE.Vector3(radius, K, SK), sunDir, seasonal, WATER_SEASON, SEASON_PARS, SNOW_GROUND, FOG, SHAFT, NOISE }) : new THREE.ShaderMaterial({
    uniforms: { ...U, ...H.uniforms, uSunDir: { value: sunDir }, uSunColor: { value: new THREE.Color() }, tHeight: { value: hTex }, uGrid: { value: new THREE.Vector3(radius, K, SK) } },
    vertexShader: /* glsl */ `varying vec3 vFW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vFW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vFW; uniform float uTime; uniform vec3 uSunDir, uSunColor, uGrid; uniform sampler2D tHeight;
      ${NOISE}
      ${FOG}
      ${SHAFT}
      ${seasonal ? `${SEASON_PARS}${SNOW_GROUND.replace('uniform vec3 uSunW;', '')}` : ''}${H.any(['water']) ? `\n#define forestNoise fNoise\n${H.pars(['water'])}` : ''}
      vec2 fLand(vec2 xz) { return texture2D(tHeight, asinh(xz * uGrid.z / uGrid.x) / uGrid.y * 0.5 + 0.5).rg; }
      float fWave(vec2 p) { return fNoise(p * 1.7 + uTime * vec2(0.22, 0.1)) + 0.5 * fNoise(p * 4.3 - uTime * vec2(0.15, 0.3)) + 0.9 * fNoise(p * vec2(0.5, 0.23) + uTime * vec2(0.05, 0.11)); }
      void main() {
        vec3 V = normalize(cameraPosition - vFW); float d = length(cameraPosition - vFW);
        float depth = -fLand(vFW.xz).r;                                                                     // arazi dokusundan su derinliği
        if (depth < -0.3) discard;
        vec2 p = vFW.xz, e = vec2(0.35, 0.0);
        // Rüzgâr lekeleri: suyun bir bölümü ayna gibi durgun, bir bölümü kırışık. Uzakta kırışıklık pikselden küçülür: eğim söner, pürüz kalır.
        float gust = smoothstep(0.3, 0.75, fNoise(p * 0.035 + uTime * vec2(0.01, 0.006)) * 0.7 + fNoise(p * 0.11 - uTime * 0.01) * 0.3);
        float px = length(dFdx(p)) + length(dFdy(p)), fine = 1.0 - smoothstep(0.15, 1.6, px), amp = (0.035 + 0.1 * gust) * (0.25 + 0.75 * fine), h0 = fWave(p);
        vec2 g = vec2(fWave(p + e.xy) - h0, fWave(p + e.yx) - h0);
        vec3 N = normalize(vec3(-g.x * amp, 1.0, -g.y * amp)), R = reflect(-V, N); R.y = abs(R.y) + 0.004; R = normalize(R);
        float F = 0.025 + 0.975 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        // Yansıyan ışını arazide yürüt: adımlar üstel büyür (kıyıdaki ağaçlardan uzak sırtlara).
        float hit = 0.0, hitT = 0.0, t = 2.5;
        for (int i = 0; i < 14; i++) {
          vec3 q = vFW + R * t; vec2 l = fLand(q.xz);
          float top = l.r + 19.0 * smoothstep(0.2, 0.55, l.g) * step(0.6, l.r) * (0.75 + 0.5 * fNoise(q.xz * 0.21)), k = smoothstep(-0.06 * t - 0.5, 0.05 * t + 0.5, top - q.y);
          if (k > hit) { hit = k; hitT = t; }
          t *= 1.62;
        }
        vec3 sky = textureLod(uSkyCube, R, 1.0 + 2.0 * (1.0 - fine) * gust).rgb;
        vec3 horizon = min(textureLod(uSkyCube, normalize(vec3(R.x, 0.05, R.z)), 3.0).rgb, vec3(uFogMax)) * mix(uFogTint, uFogWarm, smoothstep(-0.35, 0.95, dot(R, uFogDir)));
        vec3 land = mix(vec3(0.011, 0.02, 0.012) * (1.0 + 1.5 * uSunColor), horizon, 1.0 - exp(-hitT * (uFogP.x + 0.35 * uFogP.y + 0.6 * uFogL.x) * 1.4));     // karşı kıyı: koyu orman, uzaksa puslu
        vec3 refl = mix(sky, land, hit);
        vec3 body = mix(vec3(0.075, 0.062, 0.04), vec3(0.01, 0.018, 0.015), smoothstep(0.0, 1.6, depth));                                       // sığda kum ve çakıl, derinde koyu yeşil
        vec3 col = mix(body, refl, F);
        // Güneşin pırıltı yolu: dalga eğimlerinin dağılımı geniş bir parlaklık, üstünde kıpırdayan kıvılcımlar.
        float sd = max(dot(R, uSunDir), 0.0), spark = smoothstep(0.55, 0.95, fNoise(p * 2.9 + uTime * vec2(0.7, -0.5)) * fNoise(p * 7.1 - uTime * vec2(0.4, 0.9)) * 2.2);
        col += uSunColor * (1.0 - hit) * fShaft(vFW) * (pow(sd, 1400.0) * 9.0 + pow(sd, 90.0) * (0.25 + 2.6 * spark * fine) * (0.4 + gust) + pow(sd, 14.0) * 0.05);
${seasonal ? WATER_SEASON : ''}${H.at(['water'], 'color', 'col', seasonal ? 'fSnow' : '0.0', 'N')}${H.at(['water'], 'light', 'col', seasonal ? 'fSnow' : '0.0', 'N')}
        gl_FragColor = vec4(fFog(col, vFW), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2), waterMat);
  water.name = 'forest-water'; water.frustumCulled = false; water.userData.noOutline = true;
  scene.add(water); meshes.push([water, waterMat, depthOnly]);

  // ── Ağaçlar: tür × ayrıntı düzeyi başına bir örneklenmiş ağ. İç bölgedeki ağaçlar her karede kameraya göre dağıtılır. ──
  const D = layout.data, ND = layout.dynamic, NT = layout.count, NS = NT - ND;
  const GEO = [[0, 1, 2, 3].map((l) => coniferGeometry(seed * 7 + 11, l)), [0, 1, 2, 3].map((l) => broadleafGeometry(seed * 7 + 23, l, skel, seasonal))], TH = [H_CON, H_BRO];
  const mats = new Float32Array(NT * 16), tints = new Float32Array(NT * 3), bySpecies = [0, 0], bySpeciesFar = [0, 0];
  for (let i = 0; i < NT; i++) {
    const o = i * 8, x = D[o], y = D[o + 1], z = D[o + 2], s = D[o + 3], a = D[o + 4], sp = D[o + 5], tone = D[o + 6], v = D[o + 7], c = Math.cos(a) * s, sn = Math.sin(a) * s, sy = s * (0.92 + 0.2 * v);
    mats.set([c, 0, -sn, 0, 0, sy, 0, 0, sn, 0, c, 0, x, y, z, 1], i * 16);
    const lum = 0.72 + 0.5 * v, t = sp ? (tone > 0.965 ? [2.3 * lum, 1.25 * lum, 0.5 * lum] : mix3([0.82, 1, 0.9], [1.2, 1.06, 0.66], tone).map((q) => q * lum)) : mix3([0.78, 0.94, 1.08], [1.2, 1.06, 0.74], tone).map((q) => q * lum);
    tints.set(t, i * 3);
    (i < ND ? bySpecies : bySpeciesFar)[sp]++;
  }
  const caps = [600, 1e9];
  const tree = [0, 1].map((sp) => [instanced(GEO[sp][0], Math.min(caps[0], bySpecies[sp]), { name: `tree${sp}-near` }), instanced(GEO[sp][1], Math.min(caps[1], bySpecies[sp]), { name: `tree${sp}-mid` }), instanced(GEO[sp][2], Math.max(1, bySpecies[sp]), { name: `tree${sp}-far` })]);
  const treeCast = tree.map((row) => row.map(caster));
  // Kameranın dibindeki ladinler: gerçek dal yapısı. Gölgeyi aynı dallardan kurulmuş bir alt düzey düşürür (haritanın gözü iğneden iridir).
  const HERO = draft || !hero ? null : hero === true ? [20, 27] : hero;
  if (HERO && bySpecies[0]) tree[0].push(instanced(coniferGeometry(seed * 7 + 11, -1, seasonal), Math.min(160, bySpecies[0]), { cast: false, name: 'tree0-hero' }));
  // Ağacın orta noktasından en uzak köşesine uzaklık (boy çarpanı 1 iken): görünürlük küresi bütün düzeyleri, her dönüşte sarar.
  const REACH = GEO.map((lods, sp) => Math.max(...lods.map((g) => { const p = g.attributes.position; let r = 0; for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i), Math.max(Math.abs(p.getY(i) * 0.92 - TH[sp] / 2), Math.abs(p.getY(i) * 1.12 - TH[sp] / 2)))); return r; })));
  // Dış halka: hiç değişmez. Gölge düşürür (sırt çizgisindeki ağaçlar havadan çekimde huzmeleri tarar), gölge almaz.
  const farTrees = [0, 1].map((sp) => {
    const M4 = new Float32Array(bySpeciesFar[sp] * 16), T4 = new Float32Array(bySpeciesFar[sp] * 4);
    for (let i = ND, k = 0; i < NT; i++) if (D[i * 8 + 5] === sp) { for (let q = 0; q < 16; q++) M4[k * 16 + q] = mats[i * 16 + q]; for (let q = 0; q < 3; q++) T4[k * 4 + q] = tints[i * 3 + q]; T4[k * 4 + 3] = 1; k++; }
    return planted(GEO[sp][3], M4, T4, 220, { cast: true, receive: false, name: `tree${sp}-ring` });
  });

  // ── Serpinti: çayırda ve orman kenarında çalılar, çayırda ve dere boyunda kaya öbekleri. Bir kez yerleştirilir, hiç değişmez;
  //    havadan bakınca çayırı ölçeklendirir ve ormanla çayır arasındaki geçişi yumuşatır. Elle açılan açıklıklara (kamera yolları) konmaz. ──
  const scattered = [];
  if (flora > 0 && !draft || land?.shore) {
    // Devrilmiş kütükler ve kökler: ağaçların arasında, tek tek. Kıyıda ağarmış odunlar (land.shore.drift: [[x, z, dönüş, boy], …]).
    const drop = (geo, list, name) => { if (!list.length) return; const M4 = [], T4 = []; for (const [x, z, a, sz, up = 0] of list) { const e = 1.6 * sz, c = Math.cos(a), sn = Math.sin(a), gx = (heightAt(x + c * e, z - sn * e) - heightAt(x - c * e, z + sn * e)) / (2 * e); M4.push(c * sz, gx * sz, -sn * sz, 0, 0, sz, 0, 0, sn * sz, 0, c * sz, 0, x, heightAt(x, z) + up * sz, z, 1); T4.push(1, 1, 1, 1); } scattered.push(planted(geo, M4, T4, 90, { cast: true, name })); };
    const logs = [], stumps = [], cell = 15, n = Math.ceil(Math.min(inner, 240) / cell);
    if (flora > 0) for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
      const x = (i + ihash(i, j, 1401)) * cell, z = (j + ihash(i, j, 1402)) * cell, c = coverAt(x, z), y = heightAt(x, z), u = ihash(i, j, 1403); if (c < 0.35 || y < 1 || (path && pathAt(path, x, z, 3, 4.5) > 0) || Math.hypot(heightAt(x + 1.5, z) - y, heightAt(x, z + 1.5) - y) > 0.7) continue;
      if (u < 0.34 * flora) logs.push([x, z, ihash(i, j, 1404) * TAU, 0.7 + 0.7 * ihash(i, j, 1405)]); else if (u > 1 - 0.3 * flora) stumps.push([x, z, ihash(i, j, 1406) * TAU, 0.75 + 0.6 * ihash(i, j, 1407)]);
    }
    drop(logGeometry(seed + 141), logs, 'log'); drop(stumpGeometry(seed + 143), stumps, 'stump');
    if (land?.shore?.drift) drop(driftwoodGeometry(seed + 145), land.shore.drift, 'drift');
  }
  if (scatter > 0) {
    const natural = land ? coverAt : (x, z) => forestCover(x, z, { seed }), sets = [
      { geo: (seasonal ? seasonalShrubGeometry : shrubGeometry)(seed + 61), cell: 6.5, s: 505, cast: true, size: [0.9, 2.3], sink: 0.05,
        prob: (c, y, x, z) => (y < 0.9 ? 0 : (0.05 + 0.75 * sstep(0.04, 0.22, c) * sstep(0.62, 0.3, c)) * sstep(0.36, 0.6, fbm(x * 0.02 + 3, z * 0.02 + 8, 2) + 0.25 * sstep(0.1, 0.3, c))) },
      { geo: rockGeometry(seed + 53, draft ? 2 : 4), cell: 8, s: 606, cast: true, size: [0.5, 2.8], sink: 0.3, rock: true,
        prob: (c, y, x, z) => (c > 0.4 ? 0 : y < 1.6 ? 0.22 : 0.5 * sstep(0.62, 0.78, fbm(x * 0.013 + 31, z * 0.013 + 12, 3))) },
    ];
    for (const st of sets) {
      const n = Math.ceil(inner / st.cell), M4 = [], T4 = [];
      for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
        const x = (i + ihash(i, j, st.s + 1)) * st.cell, z = (j + ihash(i, j, st.s + 2)) * st.cell;
        if (Math.hypot(x, z) > inner) continue;
        const c = natural(x, z), y = heightAt(x, z);
        if (land ? y < 0.75 || (land.shore?.keep?.(x, z) ?? false) : y < 0.15 || coverAt(x, z) < c - 0.08) continue; if (path && pathAt(path, x, z, 1.8, 2.8) > 0) continue; if ( ihash(i, j, st.s + 3) > st.prob(c, y, x, z) * scatter) continue;
        const u = ihash(i, j, st.s + 4), v = ihash(i, j, st.s + 5), sz = lerp(st.size[0], st.size[1], u * u * u), a = v * TAU, cs2 = Math.cos(a) * sz, sn = Math.sin(a) * sz;
        M4.push(cs2, 0, -sn, 0, 0, sz * (st.rock ? 0.7 + 0.5 * v : 0.8 + 0.4 * v), 0, 0, sn, 0, cs2, 0, x, y - st.sink * sz, z, 1);
        const lum = 0.7 + 0.5 * ihash(i, j, st.s + 6), warm = ihash(i, j, st.s + 7);
        T4.push(lum * (0.85 + 0.4 * warm), lum, lum * (0.95 - 0.35 * warm), 1);
      }
      scattered.push(planted(st.geo, M4, T4, 90, { cast: st.cast, name: st.rock ? 'boulder' : 'shrub' }));
    }
  }

  // ── Orman altı: dünyaya çakılı hücreler; kameranın çevresindekiler her karede doldurulur, kenarda küçülerek kaybolur ──
  const layers = undergrowth > 0 ? [
    { mesh: instanced(grassGeometry(seed + 31), 26000, { cast: false, name: 'grass' }), cell: 0.36, radius: 24, s: 101, prob: (c, y) => (y < 0.25 ? 0 : (0.95 - 0.55 * c) * undergrowth), size: [0.7, 1.4], keep: 3 },
    { mesh: instanced(grassGeometry(seed + 33), 22000, { cast: false, name: 'grass-far' }), cell: 1.15, radius: 95, s: 404, prob: (c, y) => (y < 0.25 ? 0 : (0.95 - 0.6 * c) * undergrowth), size: [1.7, 3.1], keep: 0, inner: [13, 23] },
    { mesh: instanced(fernGeometry(seed + 41), 9000, { name: 'fern' }), cell: 1.25, radius: 58, s: 202, prob: (c, y) => (y < 0.5 ? 0 : (0.1 + 0.62 * c) * undergrowth), size: [0.65, 1.5], keep: 8 },
    { mesh: instanced(rockGeometry(seed + 51, draft ? 3 : 9), 1500, { name: 'stone' }), cell: 4.5, radius: 110, s: 303, prob: (c, y) => (y < 1.2 ? 0.3 : 0.07), size: [0.25, 1.5], keep: 12, rock: true },
    ...(draft ? [] : [{ mesh: instanced(debrisGeometry(seed + 81), 1800, { name: 'debris' }), cell: 1.05, radius: 20, s: 808, prob: (c, y) => (y < 0.5 ? 0 : 0.62 * sstep(0.25, 0.7, c)), size: [0.7, 1.5], keep: 2, debris: true }]),
    ...(seasonal ? [{ mesh: instanced(litterGeometry(seed + 71), 9000, { cast: false, name: 'litter' }), cell: 0.5, radius: 20, s: 707, prob: (c, y) => (y < 0.5 ? 0 : 0.18 + 0.75 * sstep(0.05, 0.45, c)), size: [0.8, 1.35], keep: 2, litter: true }] : []),
    // Zengin orman altı (flora): öbek öbek mantar ve üç tür çiçek. Öbekler gürültüyle toplanır; mevsim boylarını değiştirir.
    ...(flora > 0 ? [
      { mesh: instanced(mushroomGeometry(seed + 91, true), 260, { cast: false, name: 'mushroom-red' }), cell: 2.3, radius: 26, s: 911, prob: (c, y, x, z) => (y < 0.6 ? 0 : 0.42 * flora * sstep(0.2, 0.5, c) * sstep(0.55, 0.68, fbm(x * 0.09 + 5, z * 0.09, 2))), size: [0.8, 1.5], keep: 3, fungus: true },
      { mesh: instanced(mushroomGeometry(seed + 92, false), 500, { cast: false, name: 'mushroom' }), cell: 1.6, radius: 24, s: 921, prob: (c, y, x, z) => (y < 0.6 ? 0 : 0.4 * flora * sstep(0.2, 0.5, c) * sstep(0.5, 0.64, fbm(x * 0.12 + 45, z * 0.12, 2))), size: [0.7, 1.4], keep: 3, fungus: true },
      ...['anemone', 'bell', 'butter'].map((k, i) => ({ mesh: instanced(flowerGeometry(seed + 95 + i, k), 5200, { cast: false, name: `flower-${k}` }), cell: 0.72, radius: 24, s: 951 + i * 10, prob: (c, y, x, z) => (y < (land?.flowerY ?? 0.6) ? 0 : 0.9 * flora * (i === 2 ? 1 - 0.8 * sstep(0.1, 0.5, c) : 0.35 + 0.65 * sstep(0.05, 0.4, c)) * sstep(0.53, 0.64, fbm(x * 0.075 + 17 * i + 3, z * 0.075 + 9 * i, 3))), size: [0.8, 1.35], keep: 3, bloom: true })),
    ] : []),
    ...(land?.shore ? [
      // Çakıl iki düzeydir: 7 metreden uzakta taş birkaç pikseldir, dörtte bir üçgen yeter. İki katman aynı hücreleri paylaşır, bir öbek ya birinde ya ötekindedir.
      ...[[1, 0, PEBBLE_FAR], [0, PEBBLE_FAR, 1e9]].map(([detail, from, to]) => ({ mesh: instanced(pebbleGeometry(seed + 121, detail), detail ? 1400 : 5200, { cast: false, name: 'pebble' }), cell: 0.55, radius: 24, s: 1201, prob: land.shore.pebble, size: [0.75, 1.5], keep: 2, rock: true, pebble: true, from, to })),
      { mesh: instanced(reedGeometry(seed + 131), 2600, { name: 'reed' }), cell: 0.55, radius: 120, s: 1301, prob: land.shore.reed, size: [0.75, 1.25], keep: 6, reed: true },
    ] : []),
  ] : [];
  if (land?.shore) for (const ly of layers) { const q = land.shore[ly.mesh.name.slice(7)]; if (q && !ly.pebble && !ly.reed) { const own = ly.prob; ly.prob = (c, y, x, z) => q(own(c, y, x, z), x, z, y); } }
  for (const ly of layers) if (ly.pebble) ly.mesh.userData.small = true;                 // oyuncuların altından kaldırılmaz (worlds.js)
  if (path) for (const ly of layers) if (!ly.pebble && !ly.reed) { const own = ly.prob, w = /rock|stone/.test(ly.mesh.name) ? [2, 3] : ly.mesh.name === 'forest-grass-far' ? [1.1, 1.9] : [0.75, 1.35]; ly.prob = (c, y, x, z) => own(c, y, x, z) * (1 - pathAt(path, x, z, ...w)); }
  // Ot ayarı: ormanın tamamı için bir çarpan, açıklık başına ayrı çarpan, eşya için temizlenmiş yerler (kenarı yumuşak).
  const meadows = clearings.map((c) => ({ e: asClearing(c), g: (Array.isArray(c) ? c[5] : c)?.grass })).filter((m) => m.g), spots = [], G0 = { height: 1, density: 1, ...grass }, tuned = meadows.length > 0 || G0.height !== 1 || G0.density !== 1;
  // Temizlenen yerler 6 metrelik gözlere dizilir: bir noktaya yalnız onu etkileyebilecek yerler (ekleniş sırasıyla) sorulur.
  const SPOT = 6, spotGrid = new Map(), NONE = [], spotKey = (a, b) => a * 65536 + b;
  const near = (x, z) => (spots.length ? spotGrid.get(spotKey(Math.floor(x / SPOT), Math.floor(z / SPOT))) ?? NONE : NONE);
  const addSpot = (x, z, r) => { const s = [x, z, r], R = r * 1.35 + 0.25; spots.push(s); for (let i = Math.floor((x - R) / SPOT); i <= Math.floor((x + R) / SPOT); i++) for (let j = Math.floor((z - R) / SPOT); j <= Math.floor((z + R) / SPOT); j++) { const k = spotKey(i, j), l = spotGrid.get(k); if (l) l.push(s); else spotGrid.set(k, [s]); } };
  const grassAt = (x, z) => {
    let h = G0.height, d = G0.density;
    for (const { e, g } of meadows) { const k = sstep(1.12, 0.9, clearingDistance(x, z, e)); h *= lerp(1, g.height ?? 1, k); d *= lerp(1, g.density ?? 1, k); }
    for (const [sx, sz, r] of near(x, z)) { const k = sstep(r, r * 1.35 + 0.25, Math.hypot(x - sx, z - sz)); h *= k; d *= k; }
    return { height: h, density: d };
  };

  // ── Polen ve toz: kameranın çevresindeki bir kutuda sarılır; yalnızca güneş huzmesinin içindekiler parlar (gölge haritasına bakar) ──
  const moteGeo = new THREE.InstancedBufferGeometry();
  moteGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); moteGeo.setIndex([0, 1, 2, 2, 1, 3]);
  { const R = mulberry32(seed * 3 + 5), s = new Float32Array(Math.max(1, moteCount) * 4); for (let i = 0; i < s.length; i++) s[i] = R(); moteGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); moteGeo.instanceCount = moteCount; }
  const VU = { tShadow: { value: null }, uShadowM: { value: sun.shadow.matrix }, uSunDir: { value: sunDir }, uSunColor: { value: new THREE.Color() } };
  const moteMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...VU, uTime: U.uTime, uWind: U.uWind, uBox: { value: new THREE.Vector3(34, 16, 34) }, uPx: { value: 1000 }, uGain: { value: 1 }, uOutK: { value: 1 }, uHK: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime, uPx, uGain, uOutK, uHK; uniform vec3 uBox, uWind, uSunDir; uniform mat4 uShadowM; uniform sampler2DShadow tShadow; varying vec2 vQ; varying float vA;
      void main() {
        float ph = aSeed.w * 6.2832;
        vec3 p = aSeed.xyz * uBox + vec3(uWind.x, 0.0, uWind.z) * uTime * 0.12 * uWind.y;
        p += vec3(sin(uTime * 0.23 + ph * 7.0) * 0.5, uTime * (0.015 + 0.04 * aSeed.w) + sin(uTime * 0.31 + ph * 3.0) * 0.25, cos(uTime * 0.19 + ph * 5.0) * 0.5);
        vec3 rel = mod(p - cameraPosition + uBox * 0.5, uBox) - uBox * 0.5; p = cameraPosition + rel;
        vec4 sc = uShadowM * vec4(p, 1.0);
        float vis = all(greaterThan(sc.xy, vec2(0.0))) && all(lessThan(sc.xy, vec2(1.0))) ? texture(tShadow, vec3(sc.xy, sc.z - 0.0015)) : 0.0;
        vec4 mv = viewMatrix * vec4(p, 1.0); float dist = max(-mv.z, 0.01);
        float size = 0.005 + 0.012 * aSeed.y * aSeed.y, px = size * uPx * uHK / dist, k = max(px, 1.1 * uOutK) / px;
        vec3 e = abs(rel) / (uBox * 0.5), toCam = normalize(-rel);
        float edge = (1.0 - smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)))) * smoothstep(0.25, 1.2, dist);
        float fwd = 0.35 + 2.2 * pow(max(dot(-toCam, uSunDir), 0.0), 5.0);                              // güneşe karşı bakarken parlar
        vA = vis * edge * fwd * uGain * min(1.0, px / 1.1) * (0.45 + 0.55 * sin(uTime * (1.5 + 3.0 * aSeed.x) + ph * 11.0));
        vQ = position.xy; mv.xy += position.xy * size * k;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunColor; varying vec2 vQ; varying float vA;
      void main() {
        float r = length(vQ); if (r > 1.0 || vA < 0.002) discard;
        gl_FragColor = vec4(uSunColor * vA * smoothstep(1.0, 0.15, r), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const motes = new THREE.Mesh(moteGeo, moteMat);
  /* En küçük tane boyu pikseldir: büyütülmüş karede aynı oranda büyür; pozlama ölçümünün küçük hedefinde her ölçekte aynı çizilir (bkz. core/text.js → targetDensity). */
  motes.onBeforeRender = (renderer) => { const k = targetDensity(renderer); moteMat.uniforms.uOutK.value = k; moteMat.uniforms.uHK.value = k / outputDensity.value; };
  motes.frustumCulled = false; motes.renderOrder = 20; motes.visible = moteCount > 0; motes.userData.noOutline = true;
  scene.add(motes);

  // ── Işık huzmeleri: yarı çözünürlükte bir derinlik ön geçişi, gölge haritasında yürüyen bir ışın, bulanıklaştırma, sahneye ekleme ──
  const hw = Math.max(2, Math.round(width / 2)), hh = Math.max(2, Math.round(height / 2));
  const depthRT = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: true });
  depthRT.depthTexture = new THREE.DepthTexture(hw, hh); depthRT.texture.minFilter = depthRT.texture.magFilter = THREE.NearestFilter;
  const volRT = () => { const t = new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType, depthBuffer: false }); t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter; return t; };
  const volA = volRT(), volB = volRT();
  const QUAD_V = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const volMat = new THREE.ShaderMaterial({
    defines: { STEPS: RAYD.steps }, depthTest: false, depthWrite: false,
    uniforms: { ...VU, tDepth: { value: depthRT.depthTexture }, uProjInv: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uFar: { value: 300 }, uForward: { value: 1 }, uHazeK: { value: 0.15 }, uFogP: U.uFogP, uFogL: U.uFogL, uFogTime: U.uFogTime, uFogNear: U.uFogNear, uShadowC: U.uShadowC, uShaftA: U.uShaftA, uShaftB: U.uShaftB, uShaft: U.uShaft },
    vertexShader: QUAD_V,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tDepth; uniform sampler2DShadow tShadow; uniform mat4 uProjInv, uCamW, uShadowM; uniform vec3 uSunDir, uShadowC; uniform float uFar, uForward;
      ${NOISE}
      uniform vec4 uFogP, uFogL; uniform float uFogTime, uHazeK, uFogNear;
      ${MIST}
      ${SHAFT}
      void main() {
        float z = texture2D(tDepth, vUv).x;
        vec4 h = uProjInv * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 vp = h.xyz / h.w;
        vec3 ro = uCamW[3].xyz, rd = mat3(uCamW) * vp; float dist = length(rd); rd /= dist;
        float tmax = min(dist, uFar), jit = fIgn(gl_FragCoord.xy), L = 0.0, T = 1.0, tp = 0.0, pat = 1.0;
        for (int i = 0; i < STEPS; i++) {
          // Adımlar kameraya yakın sık: yakındaki ince huzmeler kaçmaz.
          float u = (float(i) + jit) / float(STEPS), t = tmax * u * (0.3 + 0.7 * u), ds = t - tp; tp = t;
          vec3 p = ro + rd * t;
          if ((i & 3) == 0 || ds > 8.0) pat = fMist(p.xz);                                        // sisin deseni onlarca metreliktir: kısa adımlarda dörtte bir sıklık yeter
          float mist = uFogP.y * exp(-uFogP.z * clamp(p.y - uFogP.w, -30.0, 4000.0)) * pat, veil = uFogL.x * exp(-uFogL.y * clamp(p.y - uFogL.z, -30.0, 4000.0)), dens = uFogP.x + mist + veil;
          vec4 sc = uShadowM * vec4(p, 1.0);
          float inside = step(0.0, sc.x) * step(sc.x, 1.0) * step(0.0, sc.y) * step(sc.y, 1.0) * step(sc.z, 1.0);
          float vis = mix(0.55, texture(tShadow, vec3(sc.xy, sc.z - 0.001)), inside * (1.0 - smoothstep(0.8, 1.0, length(p.xz - uShadowC.xy) / uShadowC.z)));
          L += T * (mist + veil + uHazeK * uFogP.x) * (t * (t + 2.0 * uFogNear) / ((t + uFogNear) * (t + uFogNear) + 1e-6)) /* yakındaki hava açık: sisle aynı kural (bkz. fFog → uFogNear) */ * vis * fShaft(p) * (1.0 - smoothstep(0.75, 1.0, t / uFar)) * ds; T *= exp(-dens * ds);                                 // güneşi asıl saçan yere çöken sistir
        }
        float mu = max(dot(rd, uSunDir), 0.0);
        gl_FragColor = vec4(vec3(L * (0.42 + 0.5 * pow(mu, 2.0) + uForward * pow(mu, 10.0))), 1.0);                  // ileri saçılma: güneşe bakınca parlak
      }`,
  });
  const blurMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tMap: { value: null }, tDepth: { value: depthRT.depthTexture }, uDir: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(0.3, 30000) } },
    vertexShader: QUAD_V,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tMap, tDepth; uniform vec2 uDir, uNF;
      float lz(vec2 uv) { float d = texture2D(tDepth, uv).x; return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }
      void main() {
        float z0 = lz(vUv), w = 0.0; vec3 s = vec3(0.0);
        for (int i = -4; i <= 4; i++) {
          vec2 uv = vUv + uDir * float(i); float zi = lz(uv), k = exp(-float(i * i) / 9.0) / (1.0 + 14.0 * abs(zi - z0) / z0);
          s += texture2D(tMap, uv).rgb * k; w += k;
        }
        gl_FragColor = vec4(s / w, 1.0);
      }`,
  });
  const fsq = new FullScreenQuad(volMat);
  const rayMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { tMap: { value: volA.texture }, uColor: { value: new THREE.Color() } },
    vertexShader: QUAD_V,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tMap; uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(texture2D(tMap, vUv).rgb * uColor, 0.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const rays = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rayMat);
  rays.name = 'forest-rays'; rays.frustumCulled = false; rays.renderOrder = 10; rays.userData.noOutline = true;
  scene.add(rays);

  // Eşya için yer aç: r yarıçapında ot, eğrelti, kaya, çalı ve gövdesi içeride kalan ağaç kalmaz. Kurulumda çağrılır (update'te değil: kare saf kalmalı).
  let gone = null, spotGen = 0;
  function clear(x, z, r) {
    addSpot(x, z, r); gone ??= new Uint8Array(NT); spotGen++;
    for (let i = 0; i < NT; i++) if (Math.abs(D[i * 8] - x) < r + 0.5 && Math.hypot(D[i * 8] - x, D[i * 8 + 2] - z) < r + 0.4) gone[i] = 1;
    for (const st of statics) { const a = st.M4; for (let k = 0; k < st.n; k++) if (Math.abs(a[k * 16 + 12] - x) < r + 4 * Math.abs(a[k * 16 + 5]) + 1 && Math.hypot(a[k * 16 + 12] - x, a[k * 16 + 14] - z) < r + 0.5 * Math.hypot(a[k * 16], a[k * 16 + 2])) { a.fill(0, k * 16, k * 16 + 11); st.dirty = true; } }
  }
  const normalAt = (x, z, out = new THREE.Vector3()) => out.set(heightAt(x - 0.5, z) - heightAt(x + 0.5, z), 1, heightAt(x, z - 0.5) - heightAt(x, z + 0.5)).normalize();

  // ── Ayna (land.mirror): göl yüzeyinin altından bakan ikinci bir kamera; yalnız sudan görünebilecek şeyler (ağaçlar, kıyı, oyuncular, gök) yarı çözünürlükte çizilir. ──
  const mirror = land?.mirror && renderer ? { cam: new THREE.PerspectiveCamera(), rt: new THREE.WebGLRenderTarget(hw, hh, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), plane: new THREE.Plane(), v4: new THREE.Vector4(), q: new THREE.Vector4(), look: new THREE.Vector3(), up: new THREE.Vector3(), flat: new Set(layers.filter((l) => !l.reed).map((l) => l.mesh)) } : null;
  // Suyun kapladığı yerler, kaba kutular olarak: hiçbiri kadrajda değilse (kamera kıyının gerisine bakıyor) ayna o karede çizilmez.
  const pools = [];
  if (mirror) {
    waterMat.uniforms.tMirror.value = mirror.rt.texture;
    for (const m of mirror.flat) m.castShadow = false;                 // gölge haritası ayna geçişinde dolar ve bunlar orada yoktur; aynasız karede de olmasın ki taşın gölgesi kamera dönünce belirmesin
    const Q = 10; for (let j = 0; j < N; j += Q) for (let i = 0; i < N; i += Q) { const i1 = Math.min(N, i + Q), j1 = Math.min(N, j + Q); let low = Infinity; for (let b = j; b <= j1; b++) for (let a = i; a <= i1; a++) low = Math.min(low, hs[b * M + a]); if (low < 0.08) pools.push(new THREE.Box3(new THREE.Vector3(axis[i], -0.1, axis[j]), new THREE.Vector3(axis[i1], 0.1, axis[j1]))); }
  }
  function reflectScene(camera) {
    const { cam, rt, plane, v4, q, look, up } = mirror, e = camera.matrixWorld.elements;
    cam.position.set(camPos.x, -camPos.y, camPos.z); look.set(camPos.x - e[8], -(camPos.y - e[9]), camPos.z - e[10]); up.set(e[4], -e[5], e[6]).negate(); cam.up.copy(up).negate(); cam.lookAt(look); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.projectionMatrix.copy(camera.projectionMatrix); cam.near = camera.near; cam.far = camera.far;
    waterMat.uniforms.uMirrorVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    // Yakın düzlem su yüzeyidir: dip ve suyun altındaki her şey yansımaya girmez (Lengyel).
    plane.set(up.set(0, 1, 0), 0.0).applyMatrix4(cam.matrixWorldInverse); v4.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant + 0.01);
    const P = cam.projectionMatrix.elements; q.set((Math.sign(v4.x) + P[8]) / P[0], (Math.sign(v4.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); v4.multiplyScalar(2 / v4.dot(q)); P[2] = v4.x; P[6] = v4.y; P[10] = v4.z + 1; P[14] = v4.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const off = [water, motes, rays, ...mirror.flat].concat(scene.children.filter((c) => c.userData.forestSkipDepth)).filter((o) => o.visible); for (const o of off) o.visible = false;
    scene.userData.mirror = true; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); scene.userData.mirror = false; for (const o of off) o.visible = true;
  }

  // ── Her kare ──
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere(), right = new THREE.Vector3(), upL = new THREE.Vector3(), foc = new THREE.Vector3(), camPos = new THREE.Vector3();
  // Kare başına çalışan her şey önceden ayrılmış dizilerde yürür. id: ağaç, dist: uzaklık, fade: geçiş, see: 1 kamera · 2 gölge; order: çizim sırası.
  const lists = bySpecies.map((n) => 2 * n).map((c) => [0, 1, 2, 3].map(() => ({ n: 0, id: new Int32Array(c), dist: new Float64Array(c), fade: new Float64Array(c), see: new Uint8Array(c), order: new Uint32Array(c) })));
  const put = (m, n, i, fade) => { const A = m.instanceMatrix.array, a = m.geometry.attributes.aInst.array, o = n * 16, p = i * 16, k = n * 4; for (let q = 0; q < 16; q++) A[o + q] = mats[p + q]; a[k] = tints[i * 3]; a[k + 1] = tints[i * 3 + 1]; a[k + 2] = tints[i * 3 + 2]; a[k + 3] = fade; };
  // GPU'ya yalnız dolu bölüm yüklenir.
  const upload = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * a.itemSize); a.needsUpdate = true; };
  const uploadMesh = (m, n) => { upload(m.instanceMatrix, n); upload(m.geometry.attributes.aInst, n); };
  const add = (l, i, d, fade, see) => { const k = l.n++; l.id[k] = i; l.dist[k] = d; l.fade[k] = fade; l.see[k] = see; };
  // Orman altının hücreleri dünyaya çakılıdır: yeri, yüksekliği, örtüsü ve rastgele sayıları kareden kareye değişmez. Kameranın çevresindeki
  // hücreler halka biçiminde sarılan bir tabloda durur; tablo yalnız saf işlevlerin sonucunu saklar, kareler yine birbirinden bağımsızdır.
  const CELL = 13, BL = 16;
  // Hücreler 16 × 16'lık bloklarda toplanır: blok, dolu hücrelerinin satır satır bit maskesini ve yükseklik aralığını saklar. Boş, uzak ya da kadraj dışındaki blok bütün
  // olarak atlanır, ötekilerde yalnız dolu hücreler gezilir. Geziş sırası satır satırdır (blok sırası değil): ağa yazılan örnekler ve sıraları hiç değişmez.
  const blockBox = new THREE.Box3();
  for (const ly of layers) { const WB = Math.ceil((2 * ly.radius) / ly.cell / BL) + 2, W = WB * BL; ly.W = W; ly.WB = WB; ly.bI = new Int32Array(WB * WB).fill(-2147483648); ly.bJ = new Int32Array(WB * WB); ly.bY = new Float64Array(WB * WB * 2); ly.bits = new Uint16Array(WB * WB * BL); ly.use = new Uint8Array(WB * WB); ly.tagI = new Int32Array(W * W).fill(-2147483648); ly.tagJ = new Int32Array(W * W); ly.tab = new Float64Array(W * W * CELL); ly.gGen = new Int32Array(W * W).fill(-1); ly.gH = new Float64Array(W * W); ly.gD = new Float64Array(W * W); }
  const cellAt = (ly, i, j) => {
    const W = ly.W, c = (((i % W) + W) % W) * W + (((j % W) + W) % W);
    if (ly.tagI[c] === i && ly.tagJ[c] === j) return c;
    ly.tagI[c] = i; ly.tagJ[c] = j; ly.gGen[c] = -1;
    const t = ly.tab, o = c * CELL, { cell, s, size } = ly, x = (i + ihash(i, j, s + 1)) * cell, z = (j + ihash(i, j, s + 2)) * cell, y = heightAt(x, z), on = !(ihash(i, j, s + 3) > ly.prob(coverAt(x, z), y, x, z));
    t[o] = x; t[o + 1] = z; t[o + 2] = y; t[o + 3] = on ? 1 : 0; if (!on) return c;
    const u = ihash(i, j, s + 4), v = ihash(i, j, s + 5), a = v * TAU, lum = 0.75 + 0.5 * ihash(i, j, s + 6), warm = ihash(i, j, s + 7);
    t[o + 4] = lerp(size[0], size[1], u * u); t[o + 5] = Math.cos(a); t[o + 6] = Math.sin(a); t[o + 7] = ly.rock ? 1 : 0.8 + 0.5 * v;
    t[o + 8] = lum * (0.9 + 0.35 * warm); t[o + 9] = lum; t[o + 10] = lum * (1 - 0.3 * warm); t[o + 11] = ihash(i, j, s + 8); t[o + 12] = ihash(i, j, s + 9);
    return c;
  };
  /** (bi, bj) bloğu: dolu hücrelerin maskesi ve yükseklik aralığı. Saf işlevlerin sonucudur; tablo yalnız yeniden hesaplamayı önler. */
  const blockAt = (ly, bi, bj) => {
    const WB = ly.WB, b = (((bi % WB) + WB) % WB) * WB + (((bj % WB) + WB) % WB);
    if (ly.bI[b] === bi && ly.bJ[b] === bj) return b;
    ly.bI[b] = bi; ly.bJ[b] = bj; let y0 = Infinity, y1 = -Infinity;
    for (let q = 0; q < BL; q++) { let mask = 0; for (let p = 0; p < BL; p++) { const o = cellAt(ly, bi * BL + p, bj * BL + q) * CELL; if (ly.tab[o + 3] === 0) continue; mask |= 1 << p; const y = ly.tab[o + 2]; if (y < y0) y0 = y; if (y > y1) y1 = y; } ly.bits[b * BL + q] = mask; }
    ly.bY[b * 2] = y0; ly.bY[b * 2 + 1] = y1;
    return b;
  };
  /** Bu karede gezilecek mi: en yakın noktası yarıçapın içinde, en uzak noktası iç yarıçapın dışında ve (dipte değilse) kadrajda. Paylar hücre başına sınamadan geniştir. */
  const blockUsed = (ly, b, cx, cz) => {
    const y0 = ly.bY[b * 2]; if (y0 === Infinity) return 0;
    const S = ly.cell * BL, x0 = ly.bI[b] * S, z0 = ly.bJ[b] * S, dx = Math.max(x0 - cx, 0, cx - x0 - S), dz = Math.max(z0 - cz, 0, cz - z0 - S), near = Math.hypot(dx, dz);
    if (near > Math.min(ly.radius, ly.to ?? 1e9) + 0.01 || (ly.inner && Math.hypot(Math.max(cx - x0, x0 + S - cx), Math.max(cz - z0, z0 + S - cz)) < ly.inner[0] - 0.01)) return 0;
    if (near <= ly.keep + 0.01) return 1;
    blockBox.min.set(x0 - 1.7, y0 - 1.3, z0 - 1.7); blockBox.max.set(x0 + S + 1.7, ly.bY[b * 2 + 1] + 2.1, z0 + S + 1.7);
    return frustum.intersectsBox(blockBox) ? 1 : 0;
  };
  // Gölge haritası karede bir kez, ön geçişte çizilir (bkz. update); asıl çizim onu yeniden çizmez. Çizicinin genel ayarı (shadowMap.autoUpdate)
  // yalnız bu sahnenin asıl çizimi boyunca kapalıdır: update ile çizim arasında başka bir sahne çizilirse (iki çekimin geçişi) onun gölgesi
  // yenilenmeden kalmaz. Eskiden ayar update'te kapanıp çizimden sonra açılıyordu; geçiş karesinde öteki dünyanın gölgesi bir önce çizilen
  // karenin gölgesiydi (kare, kendinden önce hangi karenin çizildiğine bağlıydı).
  let autoShadow = true, shadowDrawn = false;
  scene.onBeforeRender = (r) => { if (r?.getRenderTarget) U.uFootK.value = targetDensity(r); if (!prepass && !scene.userData.mirror && renderer && shadowDrawn) { autoShadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; } };
  scene.onAfterRender = () => { if (!prepass && !scene.userData.mirror && renderer && shadowDrawn) { renderer.shadowMap.autoUpdate = autoShadow; shadowDrawn = false; } };

  function update(time, camera, opts = {}) {
    let W = S0, light = null;
    if (seasonal) { if (opts.season != null) light = toSeason(opts.season); W = { ...(light ?? S0) }; for (const k of SEASON_KEYS) { if (opts[k] != null) W[k] = opts[k]; W[k] = clamp(W[k]); } }
    else if (opts.season != null || SEASON_KEYS.some((k) => opts[k] != null)) throw new Error('Forest: this forest was built without seasons; pass season (or snow, leaves, …) to createForest first');
    const { sun: s = sunOpt ?? light?.sun ?? sun0, sunColor: sunTint = sunColor0, sky: skyOpt = {}, fog = {}, rays: rayOpt = {}, shadow = {}, bounce = {}, wind = wind0, motes: moteGain = W?.motes ?? 1 } = opts;
    const F = light ? { ...FOGB, ...light.fog, ...fog0, ...fog } : { ...FOGD, ...fog }, RY = { ...RAYD, ...rayOpt }, SH = { ...SHD, ...shadow }, SKY = { ...SKYD, ...skyOpt };
    for (const t of terrainTiles) { t.castShadow = terrain.castShadow; t.receiveShadow = terrain.receiveShadow; }
    camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    const cx = camPos.x, cy = camPos.y, cz = camPos.z;

    // Güneş, gökyüzü, ışık rengi
    const elev = s[0] * RAD, az = s[1] * RAD;
    sunDir.set(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
    for (const k of [sky, envSky]) { const u = k.material.uniforms; u.sunPosition.value.copy(sunDir); u.time.value = k === sky ? time : 0; u.rayleigh.value = SKY.rayleigh; u.mieCoefficient.value = SKY.mie; u.mieDirectionalG.value = SKY.mieG; }
    sky.material.uniforms.showSunDisc.value = SKY.disc; sky.material.uniforms.fExpo.value = opts.exposure ?? (renderer && renderer.toneMapping !== THREE.NoToneMapping && renderer.toneMappingExposure !== 1 ? renderer.toneMappingExposure : 0); /* film: sahnenin pozlaması (worlds.js); kompozisyon: renderer.toneMappingExposure */ if (heaven) for (const k of [sky, envSky]) { k.material.uniforms.fNight.value = k === sky ? SKY.stars : 0; k.material.uniforms.fMoon.value = SKY.moon; }
    const day = sstep(-0.02, 0.3, Math.sin(elev)), lift = sstep(-0.03, 0.2, Math.sin(elev));
    if (sunTint != null) sunCol.set(sunTint); else sunCol.set('#ffbc86').lerp(tmp.set('#fff2e0'), day);
    sun.color.copy(sunCol); sun.intensity = 0.5 + 5.2 * lift; hemi.intensity = 0.16 + 0.3 * day;
    const BO = { color: '#c9b878', gain: 0, sky: 1, glow: 0.9, ...bounce0, ...bounce }; bounceLight.color.set(BO.color); bounceLight.intensity = BO.gain; bounceLight.visible = BO.gain > 0; scene.environmentIntensity = BO.sky; U.uTransl.value = BO.glow;
    if (seasonal) { U.uSeason.value.set(W.snow, W.leaves, W.autumn, W.fresh); U.uSeason2.value.set(W.blossom, W.dry, W.ice, 0); hemi.groundColor.set('#2a2a1c').lerp(tmp.set('#8fa3c4'), W.snow); }          // kar aşağıdan da aydınlatır
    sky.position.set(cx, 0, cz);
    U.uTime.value = time; U.uFogTime.value = time; { const dp = { amount: 0, cover: 0.5, shade: 0.1, ...asDapple(dapple0), ...asDapple(opts.dapple) }; U.uDapple.value.set(dp.amount, 0.36 + 0.24 * dp.cover, time * Math.min(1.5, wind[1]), dp.shade); } U.uWind.value.set(Math.sin(wind[0] * RAD), wind[1], Math.cos(wind[0] * RAD));
    U.uFogP.value.set(F.haze, F.mist, F.falloff, F.base); U.uFogL.value.set(F.veil, F.veilFalloff, F.veilBase, F.patchy); for (const [u, v] of [[U.uFogTint, F.tint], [U.uFogWarm, F.tintSun ?? F.tint]]) if (Array.isArray(v)) u.value.fromArray(v); else u.value.setScalar(v);
    U.uFogDir.value.set(sunDir.x, 0, sunDir.z).normalize(); U.uFogMax.value = F.max; U.uFogNear.value = F.near;
    VU.uSunColor.value.copy(sunCol).multiplyScalar(sun.intensity);
    waterMat.uniforms.uSunColor.value.copy(sunCol).multiplyScalar(land?.water ? sun.intensity : 0.3 + lift);

    // Gölge kamerası: odak noktasının çevresinde `span` metrelik bir kutu; doku ızgarasına oturtulur (kenarlar kıpırdamaz).
    const span = SH.span, texel = span / SH.size;
    if (SH.focus) foc.fromArray(SH.focus); else { foc.set(-camera.matrixWorld.elements[8], 0, -camera.matrixWorld.elements[10]).normalize().multiplyScalar(span * 0.32).add(camPos); foc.y = heightAt(foc.x, foc.z); }
    right.set(0, 1, 0).cross(sunDir).normalize(); upL.copy(sunDir).cross(right);
    foc.addScaledVector(right, Math.round(foc.dot(right) / texel) * texel - foc.dot(right)).addScaledVector(upL, Math.round(foc.dot(upL) / texel) * texel - foc.dot(upL));
    sun.target.position.copy(foc); sun.position.copy(foc).addScaledVector(sunDir, span * 2.2);
    Object.assign(sun.shadow.camera, { left: -span / 2, right: span / 2, top: span / 2, bottom: -span / 2, near: span * 2.2 - (SH.reach ?? span * 2), far: span * 4.2 }); plantShadow.uniforms.uThin.value = clamp(SH.thin ?? 0);
    sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.00025; sun.shadow.normalBias = Math.min(texel * 1.6, 0.04 + texel * 0.6);
    U.uShadowC.value.set(foc.x, foc.z, span * 0.5);
    U.uSunA.value.copy(right); U.uSunB.value.copy(upL);
    U.uShaftA.value.copy(right).multiplyScalar(1 / RY.shaftWidth); U.uShaftB.value.copy(upL).multiplyScalar(0.45 / RY.shaftWidth); U.uShaft.value.set(RY.shafts, 0.72 - 0.5 * RY.shaftCover, 31.7 + time * 0.012, 7.3);

    // Ağaçlar: uzaklığa göre düzey; geçiş bandında iki düzey birden (tamamlayan noktalı desenle).
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const [a0, a1, b0, b1] = lod, am = (a0 + a1) / 2, bm = (b0 + b1) / 2, castR = span * 0.62;
    const [s0, s1, s2, s3] = [Math.min(30, a0), Math.min(38, a1), Math.min(66, b0), Math.min(84, b1)], sA = (s0 + s1) / 2, sB = (s2 + s3) / 2, coarse = span > 820;
    const wetShot = mirror !== null && pools.some((b) => frustum.intersectsBox(b)), flipped = new THREE.Sphere(), seen = mirror ? (s) => frustum.intersectsSphere(s) || (flipped.copy(s), flipped.center.y = -s.center.y, frustum.intersectsSphere(flipped)) : (s) => frustum.intersectsSphere(s);
    const half = span / 2, sunNear = SH.reach ?? span * 2, fr = foc.dot(right), fu = foc.dot(upL), fs = foc.dot(sunDir);
    const inLight = (p, r) => { const lx = p.dot(right) - fr, ly = p.dot(upL) - fu, lz = p.dot(sunDir) - fs; return Math.abs(lx) < half + r && Math.abs(ly) < half + r && lz < sunNear + r && lz > -span * 2 - r; };
    for (const sp of lists) for (const l of sp) l.n = 0;
    for (let i = 0; i < ND; i++) {
      if (gone !== null && gone[i]) continue;
      const o = i * 8, x = D[o], y = D[o + 1], z = D[o + 2], sc = D[o + 3], sp = D[o + 5], h = TH[sp] * sc, my = y + h * 0.5, d = Math.hypot(x - cx, my - cy, z - cz), out = REACH[sp] * sc + 2;
      // Uzak ağaç yalnız görüş hacmindeyse vardır; yakındaki her zaman vardır (gölgesi kadraja düşebilir). Hangi geçişte çizileceğini payı geniş tutulmuş bir küre belirler.
      sph.center.set(x, my, z);
      let see = 0;
      if (d > castR) { sph.radius = h * 0.75; if (!seen(sph)) continue; see = 1; } else { sph.radius = out; if (seen(sph)) see = 1; }
      const lit = inLight(sph.center, out);
      if (see === 0 && !lit) continue;
      const L = lists[sp];
      // Gölge kendi ayrıntı düzeyini kullanır: haritanın bir gözü birkaç santimetredir ve uzaktaki gölgenin inceliği seçilmez.
      if (lit) {
        if (coarse) add(L[2], i, d, 1, 2);
        else {
          if (d < s1) add(L[0], i, d, d < sA ? 1 : (s1 - d) / (s1 - sA), 2);
          if (d >= s0 && d < s3) add(L[1], i, d, d < sA ? -Math.max(0.001, (d - s0) / (sA - s0)) : d < sB ? 1 : (s3 - d) / (s3 - sB), 2);
          if (d >= s2) add(L[2], i, d, d < sB ? -Math.max(0.001, (d - s2) / (sB - s2)) : 1, 2);
        }
      }
      // Geçiş bandının ilk yarısında uzak düzey belirir, ikinci yarısında yakın düzey söner: arada delik açılmaz.
      if (sp === 0 && tree[0][3] && d < HERO[1]) {
        const hm = (HERO[0] + HERO[1]) / 2;
        if (see) add(L[3], i, d, d < hm ? 1 : (HERO[1] - d) / (HERO[1] - hm), 1);
        if (d >= HERO[0] && see) add(L[0], i, d, d < hm ? -Math.max(0.001, (d - HERO[0]) / (hm - HERO[0])) : 1, 1);
      } else if (d < a1) add(L[0], i, d, d < am ? 1 : (a1 - d) / (a1 - am), see);
      if (d >= a0 && d < b1) add(L[1], i, d, d < am ? -Math.max(0.001, (d - a0) / (am - a0)) : d < bm ? 1 : (b1 - d) / (b1 - bm), see);
      if (d >= b0) add(L[2], i, d, d < bm ? -Math.max(0.001, (d - b0) / (bm - b0)) : 1, see);
    }
    for (const st of statics) {
      const { m, c, n: N0, M4, T4, cell, spheres, see } = st; let same = !st.dirty;
      for (let k = 0; k < spheres.length; k++) { const q = (seen(spheres[k]) ? 1 : 0) | (c && inLight(spheres[k].center, spheres[k].radius) ? 2 : 0); if (q !== see[k]) { see[k] = q; same = false; } }
      if (same) continue;
      st.dirty = false;
      for (const [mesh, bit] of [[m, 1], [c, 2]]) {
        if (!mesh) continue;
        const A = mesh.instanceMatrix.array, T = mesh.geometry.attributes.aInst.array; let n = 0;
        for (let i = 0; i < N0; i++) { if (!(see[cell[i]] & bit)) continue; const o = n * 16, p = i * 16; for (let q = 0; q < 16; q++) A[o + q] = M4[p + q]; for (let q = 0; q < 4; q++) T[n * 4 + q] = T4[i * 4 + q]; n++; }
        if (bit === 2) mesh.userData.shown = n; else mesh.count = n;
        uploadMesh(mesh, n);
      }
    }
    for (let sp = 0; sp < 2; sp++) for (let l = 0; l < tree[sp].length; l++) {
      const L = lists[sp][l], m = tree[sp][l], c = treeCast[sp][l], cap = m.instanceMatrix.count, order = L.order.subarray(0, L.n), dist = L.dist;
      for (let k = 0; k < L.n; k++) order[k] = k;
      if (l !== 2) order.sort((p, q) => dist[p] - dist[q] || p - q);                                             // önden arkaya: erken derinlik reddi
      let n = 0, nc = 0;
      for (let k = 0; k < Math.min(cap, L.n); k++) { const e = order[k]; if (L.see[e] & 1) put(m, n++, L.id[e], L.fade[e]); if (c && L.see[e] & 2) put(c, nc++, L.id[e], L.fade[e]); }
      m.count = n; uploadMesh(m, n); if (c) { c.userData.shown = nc; c.count = 0; uploadMesh(c, nc); }
    }

    // Orman altı
    for (const ly of layers) {
      const { mesh: m, cell, radius: R, tab: C } = ly, A = m.instanceMatrix.array, T = m.geometry.attributes.aInst.array, cap = m.instanceMatrix.count, blade = !ly.rock && !ly.litter && !ly.debris && !ly.fungus && !ly.reed, fern = ly.radius === 58;
      const i0 = Math.floor((cx - R) / cell), i1 = Math.ceil((cx + R) / cell), j0 = Math.floor((cz - R) / cell), j1 = Math.ceil((cz + R) / cell);
      const { WB, W: LW, bits, use } = ly, bi0 = Math.floor(i0 / BL), bi1 = Math.floor(i1 / BL), bj0 = Math.floor(j0 / BL), bj1 = Math.floor(j1 / BL);
      for (let bj = bj0; bj <= bj1; bj++) for (let bi = bi0; bi <= bi1; bi++) { const b = blockAt(ly, bi, bj); use[b] = blockUsed(ly, b, cx, cz); }
      let n = 0;
      for (let j = j0; j <= j1 && n < cap; j++) for (let bi = bi0, bj = ((Math.floor(j / BL) % WB) + WB) % WB, jl = j - Math.floor(j / BL) * BL, jw = ((j % LW) + LW) % LW; bi <= bi1 && n < cap; bi++) { const bk = (((bi % WB) + WB) % WB) * WB + bj; if (use[bk] === 0) continue; for (let mask = bits[bk * BL + jl]; mask !== 0 && n < cap; mask &= mask - 1) {
        const i = bi * BL + 31 - Math.clz32(mask & -mask); if (i < i0 || i > i1) continue;
        const cc = (((i % LW) + LW) % LW) * LW + jw, o = cc * CELL;
        const x = C[o], z = C[o + 1], d = Math.hypot(x - cx, z - cz);
        if (d > R || (ly.inner && d < ly.inner[0]) || (ly.to && (d < ly.from || d >= ly.to))) continue;
        const y = C[o + 2], near = ly.rock ? 1 : sstep(0.3, 1.0, Math.hypot(d, cy - y - 0.3));   // merceğe değecek kadar yakın olanlar küçülür
        if (d > ly.keep) { sph.center.set(x, y + 0.4, z); sph.radius = 1.6; if (!frustum.intersectsSphere(sph)) continue; }
        // Mevsim ve ot ayarı yalnızca boyu değiştirir, tutamı birden silmez: değerler canlandırılınca hiçbir şey zıplamaz.
        let hk = 1, wk = 1;
        if (tuned || spots.length) {
          if (ly.gGen[cc] !== spotGen) { const g = grassAt(x, z); ly.gH[cc] = g.height; ly.gD[cc] = g.density; ly.gGen[cc] = spotGen; }
          const gh = ly.gH[cc], gd = ly.gD[cc];
          wk = blade ? sstep(0, 0.12, gd - C[o + 11] * 0.999) : spots.length ? (gd > 0 || G0.density === 0 ? 1 : 0) : 1; if (blade && fern) wk *= Math.min(1, gh); hk = wk * (blade && !fern ? gh : 1); if (hk <= 0.002) continue;
        }
        if (seasonal) {
          const q = C[o + 12];
          if (ly.litter) { const a = sstep(q * 0.8, q * 0.8 + 0.25, W.autumn * (0.3 + 0.9 * (1 - W.leaves))) * (1 - sstep(0.25 + 0.3 * q, 0.5 + 0.4 * q, W.snow)); wk *= a; hk *= a; if (a < 0.01) continue; }
          else if (ly.pebble) { const a = 1 - sstep(0.1, 0.45, W.snow) * (y > 0 ? 1 : 0); if (a < 0.05) continue; hk *= a; wk *= 0.4 + 0.6 * a; }
          else if (ly.debris) { hk *= 1 - sstep(0.08, 0.35, W.snow); if (hk < 0.02) continue; }
          else if (ly.fungus) { const a = sstep(q * 0.8, q * 0.8 + 0.2, 0.35 + 0.65 * W.autumn - 0.3 * W.fresh) * (1 - sstep(0.05, 0.3, W.snow)); if (a < 0.02) continue; wk *= a; hk *= a; }
          else if (ly.bloom) { const a = sstep(q * 0.85, q * 0.85 + 0.15, Math.max(W.fresh, W.blossom, 0.3 * W.leaves * (1 - W.autumn))) * (1 - sstep(0, 0.2, W.snow)); if (a < 0.02) continue; wk *= a; hk *= a; }
          else if (ly.reed) hk *= 1 - 0.25 * W.snow;
          else if (!ly.rock) { const tall = !fern && q > 0.86, bury = fern ? 1 - sstep(0.2 + 0.2 * q, 0.75 + 0.2 * q, W.snow) : 1 - (tall ? 0.3 : 0.9) * sstep(0.15 + 0.25 * q, 0.7 + 0.3 * q, W.snow); hk *= bury * (fern ? 1 - 0.35 * W.dry : 1 - 0.25 * W.dry); if (fern) wk *= Math.sqrt(bury); if (bury < 0.02) continue; }
        }
        if (!seasonal && ly.bloom && C[o + 12] > 0.35) continue;
        const sz = wk * C[o + 4] * sstep(R, R * 0.68, d) * near * (ly.inner ? sstep(ly.inner[0], ly.inner[1], d) : 1), c = C[o + 5] * sz, sn = C[o + 6] * sz, k = n * 16;
        A[k] = c; A[k + 1] = 0; A[k + 2] = -sn; A[k + 3] = 0; A[k + 4] = 0; A[k + 5] = sz * C[o + 7] * (wk > 0 ? hk / wk : 1); A[k + 6] = 0; A[k + 7] = 0; A[k + 8] = sn; A[k + 9] = 0; A[k + 10] = c; A[k + 11] = 0; A[k + 12] = x; A[k + 13] = y - (ly.pebble ? 0.004 : ly.rock ? 0.25 * sz : 0.02); A[k + 14] = z; A[k + 15] = 1;
        T[n * 4] = C[o + 8]; T[n * 4 + 1] = C[o + 9]; T[n * 4 + 2] = C[o + 10]; T[n * 4 + 3] = 1;
        n++;
      } }
      m.count = n; uploadMesh(m, n);
    }

    if (!renderer) return;
    const target = renderer.getRenderTarget();
    // Gökyüzü küpü: sisin rengi ve ortam ışığı buradan gelir.
    // Yalnız göğü değiştiren bir şey (güneş, hava) değiştiğinde yeniden çizilir: aynı girdiler aynı küpü verir. Küpteki bulutlar durur: gerçek
    // göktekiler bir çekim boyunca bir dereceden az kayar, sisin renginde ve yansımada görülmez; küpü her karede süzmek ise görülür biçimde pahalıdır.
    const skyIs = `${sunDir.x},${sunDir.y},${sunDir.z},${SKY.rayleigh},${SKY.mie},${SKY.mieG}`;
    if (skyIs !== skyWas) { skyWas = skyIs; cubeCam.position.set(0, 2, 0); cubeCam.update(renderer, envScene); envRT = pmrem.fromCubemap(cubeRT.texture, envRT); scene.environment = envRT.texture; }

    // Derinlik ön geçişi (gölge haritası da burada, karede bir kez çizilir).
    const sm = renderer.shadowMap;
    const auto = sm.autoUpdate;
    sm.autoUpdate = false; sm.needsUpdate = true; prepass = true;
    const shafts = RY.gain > 0;
    if (shafts) {
    for (const [m, , dm] of meshes) m.material = dm;
    sky.visible = motes.visible = rays.visible = false;
    const hidden = scene.children.filter((c) => c.visible && c.userData.forestSkipDepth); for (const c of hidden) c.visible = false;
    renderer.setRenderTarget(depthRT); renderer.clear(); renderer.render(scene, camera);
    for (const c of hidden) c.visible = true;
    for (const [m, mm] of meshes) m.material = mm;
    } else if (!wetShot) sm.needsUpdate = false;                                              // huzme yoksa ön geçiş de yok: gölge haritasını asıl çizim doldurur
    sky.visible = true; motes.visible = moteCount > 0 && moteGain > 0; rays.visible = shafts;
    prepass = false;
    if (wetShot) { reflectScene(camera); Object.assign(waterMat.uniforms.uMirror.value, { x: hw, y: hh, z: camera.projectionMatrix.elements[5], w: 2 / (camera.projectionMatrix.elements[5] * height) }); }

    // Huzmeler
    VU.tShadow.value = sun.shadow.map?.depthTexture ?? null;
    if (VU.tShadow.value && RY.gain > 0) {
      const vu = volMat.uniforms;
      vu.uProjInv.value.copy(camera.projectionMatrixInverse); vu.uCamW.value.copy(camera.matrixWorld); vu.uFar.value = RY.far; vu.uHazeK.value = RY.haze; vu.uForward.value = RY.forward;
      fsq.material = volMat; renderer.setRenderTarget(volA); fsq.render(renderer);
      blurMat.uniforms.uNF.value.set(camera.near, camera.far);
      fsq.material = blurMat; blurMat.uniforms.tMap.value = volA.texture; blurMat.uniforms.uDir.value.set(1.3 / hw, 0); renderer.setRenderTarget(volB); fsq.render(renderer);
      blurMat.uniforms.tMap.value = volB.texture; blurMat.uniforms.uDir.value.set(0, 1.3 / hh); renderer.setRenderTarget(volA); fsq.render(renderer);
      rayMat.uniforms.uColor.value.copy(sunCol).multiplyScalar(sun.intensity * RY.gain * 0.085);
    } else rays.visible = false;
    moteMat.uniforms.uPx.value = camera.projectionMatrix.elements[5] * height * 0.5; moteMat.uniforms.uGain.value = moteGain * 2.6;
    renderer.setRenderTarget(target);
    sm.autoUpdate = auto; shadowDrawn = shafts || wetShot; // harita dolu: bu sahnenin sıradaki asıl çizimi onu yeniden çizmez (bkz. scene.onBeforeRender)
  }

  for (const c of clear0) clear(...c);

  return {
    scene, layout, uniforms: U, sun, hemi, sunDir, sky, terrain, water, motes, heightAt, coverAt, normalAt, grassAt, clear, seasonal, draft, height, update,
    dispose() {
      for (const [m] of meshes) m.geometry.dispose(); terrainGeo.dispose();
      U.tCut.value.dispose();
      for (const m of [plantMat, coverMat, plantDepth, plantShadow, terrainMat, depthOnly, waterMat, moteMat, volMat, blurMat, rayMat]) m.dispose();
      moteGeo.dispose(); rays.geometry.dispose(); for (const k in tex) tex[k].dispose?.(); for (const t of [...Object.values(tex.aux), ...Object.values(wtex)]) t.dispose(); fsq.dispose(); sky.dispose?.(); envSky.dispose?.();
      for (const t of [cubeRT, depthRT, volA, volB, hTex]) t.dispose(); mirror?.rt.dispose();
      envRT?.dispose(); pmrem?.dispose();
    },
  };
}
