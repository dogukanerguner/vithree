// Orman ve göl kıyısının küçük şeyleri: devrilmiş kütük, kök, mantar, çiçek, saz, çakıl, sürüklenmiş odun. Hepsi forest.js'in bitki malzemesiyle çizilir
// (köşe verisi: forest-parts.js → builder). Tür 5: dokusuz, köşe renginde yüzey. Dışarı açılmaz.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { TAU, lerp, lin, builder, norm, mul, mix3, rootFlare, tube, BARK_C, BARK_B } from './forest-parts.js';

const still = () => 0;
/** Kesik yüz: halkaları koyulaşıp açılan yuvarlak kapak. n: baktığı yön. */
function cap(b, c, n, r, R, sides = 14) {
  const ref = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s1 = norm([n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]]), s2 = [n[1] * s1[2] - n[2] * s1[1], n[2] * s1[0] - n[0] * s1[2], n[0] * s1[1] - n[1] * s1[0]];
  const A = lin('#8d6f4b'), B = lin('#5b4129'); let prev = null; const mid = b.v(c, n, 0, 0, mul(B, 0.8), 5, 0, 0, 5);
  for (let k = 1; k <= 5; k++) {
    const row = Array.from({ length: sides + 1 }, (_, i) => { const a = ((i % sides) / sides) * TAU, q = (r * k) / 5, h = (R() - 0.5) * 0.012; return b.v([c[0] + (s1[0] * Math.cos(a) + s2[0] * Math.sin(a)) * q + n[0] * h, c[1] + (s1[1] * Math.cos(a) + s2[1] * Math.sin(a)) * q + n[1] * h, c[2] + (s1[2] * Math.cos(a) + s2[2] * Math.sin(a)) * q + n[2] * h], n, 0, 0, mul(mix3(A, B, k % 2 ? 0.1 : 0.75), k === 5 ? 0.6 : 0.9 + 0.2 * R()), 5, 0, 0, 5); });
    for (let i = 0; i < sides; i++) if (prev) b.quad(prev[i], prev[i + 1], row[i + 1], row[i]); else b.tri(mid, row[i], row[i + 1]);
    prev = row;
  }
}

/** Devrilmiş kütük: x boyunca 5 metre, yer yer dal kalıntısı, bir ucu kesik öteki kırık. */
export function logGeometry(seed) {
  const R = mulberry32(seed), b = builder(), L = 5, n = 10, bow = 0.12 * (R() - 0.5), P = (u) => [L * (u - 0.5), 0.2 + 0.05 * Math.sin(u * 5), bow * Math.sin(u * Math.PI)], r = (u) => lerp(0.3, 0.2, u) * (1 + 0.05 * Math.sin(u * 23));
  tube(b, Array.from({ length: n + 1 }, (_, i) => P(i / n)), Array.from({ length: n + 1 }, (_, i) => r(i / n)), 16, mul(BARK_C, 0.85), still, 0);
  cap(b, P(0), [-1, 0, 0], r(0) * 0.99, R); cap(b, P(1), norm([1, 0.2, 0.1]), r(1) * 0.99, R);
  for (let i = 0; i < 6; i++) { const u = 0.12 + 0.76 * R(), a = 0.3 + R() * 2.5, p = P(u), l = 0.15 + 0.5 * R() ** 2, d = norm([0.5 * (R() - 0.3), Math.sin(a), Math.cos(a)]); tube(b, [0.5, 1, 1.6].map((k) => [p[0] + d[0] * (r(u) * 0.6 + l * (k - 0.5)), p[1] + d[1] * (r(u) * 0.6 + l * (k - 0.5)), p[2] + d[2] * (r(u) * 0.6 + l * (k - 0.5))]), [0.045, 0.034, 0.012], 6, mul(BARK_C, 0.8), still, 0.06); }
  return b.geometry();
}

/** Kütük kökü: kök yayılımlı kısa gövde, üstü kesik. */
export function stumpGeometry(seed) {
  const R = mulberry32(seed), b = builder(), H = 0.62 + 0.2 * R(), ys = [-0.3, 0.1, 0.22, 0.34, 0.48, H];
  tube(b, ys.map((y) => [0, y, 0]), ys.map((y) => 0.3 - 0.03 * Math.max(0, y)), 26, mul(BARK_B, 0.62), still, 1, rootFlare(mulberry32(seed + 5), 1.15));
  cap(b, [0, H - 0.01, 0], norm([0.06, 1, 0.03]), 0.31, R, 20);
  return b.geometry();
}

/** Mantar öbeği. red: benekli kırmızı şapka; değilse kahverengi. */
export function mushroomGeometry(seed, red) {
  const R = mulberry32(seed), b = builder(), stem = lin('#d8ccb4'), top = lin(red ? '#a3200f' : '#8a5a32'), rim = lin(red ? '#c9502c' : '#b98a58'), under = lin('#cbb893');
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + R(), d = 0.05 + 0.2 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.055 + 0.09 * R(), r = h * (0.42 + 0.3 * R()), t = [(R() - 0.5) * 0.03, (R() - 0.5) * 0.03];
    tube(b, [[x, -0.02, z], [x + t[0] * 0.5, h * 0.55, z + t[1] * 0.5], [x + t[0], h, z + t[1]]], [r * 0.3, r * 0.2, r * 0.18], 7, stem, still, 5);
    let prev = null; const N = 12, PR = [[0.12, 0.02, 0, under], [0.95, -0.02, 0, under], [1, 0.05, 0.5, rim], [0.86, 0.3, 0.8, top], [0.52, 0.55, 0.95, top], [0, 0.64, 1, top]];
    for (const [q, y, up, c] of PR) {
      const row = Array.from({ length: N + 1 }, (_, k) => { const an = ((k % N) / N) * TAU, cs = Math.cos(an), sn = Math.sin(an), dot = red && up > 0.7 && (k * 7 + i) % 5 === 0 && q > 0.3; return b.v([x + t[0] + cs * r * q, h + y * r, z + t[1] + sn * r * q], norm([cs * (1 - up * 0.8), up * 2 - 0.9, sn * (1 - up * 0.8)]), 0, 0, dot ? lin('#efe6d6') : c, 5, 0, 0, 5); });
      if (prev) for (let k = 0; k < N; k++) b.quad(prev[k], prev[k + 1], row[k + 1], row[k]);
      prev = row;
    }
  }
  return b.geometry();
}

/** Çiçek öbeği: 'anemone' (beyaz), 'bell' (mavi-mor çan), 'butter' (sarı). */
export function flowerGeometry(seed, kind) {
  const R = mulberry32(seed), b = builder(), G0 = lin('#2f5a1e'), G1 = lin('#6f9a3c'), C = { anemone: ['#f4f1ea', '#dcd3e2'], bell: ['#4a55c4', '#8a7fe0'], butter: ['#e8b414', '#f6d84e'] }[kind].map(lin), eye = lin('#d9a21c');
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + R(), d = 0.3 * Math.sqrt(R()), x = Math.cos(a) * d, z = Math.sin(a) * d, h = (kind === 'bell' ? 0.24 : 0.13) + 0.13 * R(), az = R() * TAU, lean = 0.05 + 0.08 * R(), rnd = R(), w = 0.0035;
    const at = (u) => [x + Math.cos(az) * lean * u * u, h * u, z + Math.sin(az) * lean * u * u], sw = (u) => 0.1 * u * u, nrm = [0, 1, 0];
    const strip = (P, W, c0, c1, s) => { let prev = null; P.forEach((p, k) => { const u = k / (P.length - 1), row = [-1, 1].map((v) => b.v([p[0] - Math.sin(az) * W[k] * v, p[1], p[2] + Math.cos(az) * W[k] * v], norm([Math.cos(az) * 0.3, 0.9, Math.sin(az) * 0.3]), u, v * 0.5 + 0.5, mix3(c0, c1, u), 3, s(u), rnd, 0)); if (prev) b.quad(prev[0], prev[1], row[1], row[0]); prev = row; }); };
    strip([0, 0.5, 1].map(at), [w, w, w], G0, G1, sw);
    for (let k = 0; k < 3; k++) { const an = az + k * 2.1, l = 0.09 + 0.08 * R(); strip([[x, 0, z], [x + Math.cos(an) * l * 0.5, l * 0.6, z + Math.sin(an) * l * 0.5], [x + Math.cos(an) * l, l * 0.55, z + Math.sin(an) * l]], [0.006, 0.013, 0.001], G0, G1, () => 0.01); }
    const petal = (o, dir, up, len, wd, c, u) => { const s = norm([up[1] * dir[2] - up[2] * dir[1], up[2] * dir[0] - up[0] * dir[2], up[0] * dir[1] - up[1] * dir[0]]), q = [[0, 0], [0.55, -1], [1, 0], [0.55, 1]].map(([t, v]) => b.v([o[0] + dir[0] * len * t + s[0] * wd * v + up[0] * 0.18 * len * t * t, o[1] + dir[1] * len * t + s[1] * wd * v + up[1] * 0.18 * len * t * t, o[2] + dir[2] * len * t + s[2] * wd * v + up[2] * 0.18 * len * t * t], norm([up[0] * 0.8, up[1] + 0.3, up[2] * 0.8]), 0, 0, mul(c, t > 0.9 ? 1.1 : 0.72 + 0.35 * t), 5, sw(u), rnd, 3)); b.quad(q[0], q[1], q[2], q[3]); };
    if (kind === 'bell') for (let k = 0; k < 6; k++) { const u = 0.5 + 0.1 * k, p = at(u), an = az + (k % 2 ? 1 : -1) * (0.5 + 0.4 * R()), o = [p[0] + Math.cos(an) * 0.02, p[1], p[2] + Math.sin(an) * 0.02]; for (let j = 0; j < 3; j++) { const q = an + j * 2.1; petal(o, norm([Math.cos(q) * 0.55, -1, Math.sin(q) * 0.55]), norm([Math.cos(q), 0.5, Math.sin(q)]), 0.03, 0.011, mix3(C[0], C[1], R()), u); } }
    else { const p = at(1), n = kind === 'butter' ? 5 : 7, tilt = [(R() - 0.5) * 0.7, 1, (R() - 0.5) * 0.7], up = norm(tilt), r = kind === 'butter' ? 0.017 : 0.027, c = mix3(C[0], C[1], R()); for (let j = 0; j < n; j++) { const q = (j / n) * TAU, d0 = [Math.cos(q), 0, Math.sin(q)], k = d0[0] * up[0] + d0[2] * up[2]; petal(p, norm([d0[0] - up[0] * k, -up[1] * k, d0[2] - up[2] * k]), up, r, r * 0.42, c, 1); } for (let j = 0; j < 3; j++) { const q = j * 2.1; petal([p[0], p[1] + 0.003, p[2]], [Math.cos(q), 0.2, Math.sin(q)], up, 0.006, 0.004, eye, 1); } }
  }
  return b.geometry();
}

/** Saz öbeği: suyun kıyısında boylu yapraklar, aralarında kamış başları. */
export function reedGeometry(seed) {
  const R = mulberry32(seed), b = builder(), G0 = lin('#4d5a24'), G1 = lin('#83834a'), B = lin('#3a2212');
  for (let k = 0; k < 15; k++) {
    const az = R() * TAU, ca = Math.cos(az), sa = Math.sin(az), h = 1.05 + 1.0 * R(), lean = 0.05 + 0.22 * R(), w = 0.007 + 0.006 * R(), r0 = 0.32 * Math.sqrt(R()), a0 = R() * TAU, rnd = R(), dry = R() * 0.6, x = Math.cos(a0) * r0, z = Math.sin(a0) * r0, head = k < 4; let prev = null;
    const at = (u) => [x + ca * lean * h * u ** 2.4, h * u * (1 - 0.1 * lean * u) - 0.35, z + sa * lean * h * u ** 2.4];
    for (let s = 0; s <= 4; s++) { const u = s / 4, p = at(u), ww = head ? 0.004 : w * (1 - u ** 2.2 * 0.95), c = mix3(mix3(G0, G1, u), lin('#8f8054'), dry * u), n = norm([ca * 0.5, 0.75, sa * 0.5]), row = [-1, 1].map((v) => b.v([p[0] + sa * ww * v, p[1], p[2] - ca * ww * v], n, u, v * 0.5 + 0.5, c, 3, 0.22 * u * u, rnd, 0)); if (prev) b.quad(prev[0], prev[1], row[1], row[0]); prev = row; }
    if (head) tube(b, [0.86, 0.875, 0.93, 0.97, 0.985].map(at), [0.004, 0.015, 0.0165, 0.014, 0.003], 7, B, (p) => 0.22 * ((p[1] + 0.35) / h) ** 2, 5);
  }
  return b.geometry();
}

/** Bir avuç yuvarlanmış çakıl (yarıçapı yarım metrelik öbek). Tür 0, parametre 2,4: yosunsuz taş. detail 0: uzak düzey, yalnız iri taşlar yuvarlak kalır, ufaklar yirmi yüzlüdür (payı silueti korur). */
export function pebbleGeometry(seed, detail = 1) {
  const R = mulberry32(seed), b = builder(), fine = new THREE.IcosahedronGeometry(1, 1).attributes.position, rough = new THREE.IcosahedronGeometry(1, 0).attributes.position, T = ['#8d8a84', '#6d6a68', '#9c8b76', '#585b60', '#b5aea2', '#7c6656'].map(lin);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996, d = 0.56 * Math.sqrt((i + R()) / 26), s = 0.011 + 0.056 * R() ** 3, sx = 0.8 + 0.5 * R(), sy = 0.42 + 0.3 * R(), sz = 0.75 + 0.35 * R(), an = R() * TAU, c = Math.cos(an), q = Math.sin(an), col = mul(T[Math.floor(R() * T.length)], 0.8 + 0.4 * R()), ids = new Map(), o = [Math.cos(a) * d, s * sy * 0.25, Math.sin(a) * d], V = [], p = detail > 0 || s > 0.03 ? fine : rough, k0 = p === fine ? 1 : 1.08;
    for (let k = 0; k < p.count; k++) {
      const v = [p.getX(k), p.getY(k), p.getZ(k)], key = v.map((e) => Math.round(e * 100)).join();
      if (!ids.has(key)) { const w = k0 * (1 + 0.12 * Math.sin(v[0] * 5 + i) * Math.cos(v[2] * 4 + i * 2)), x = v[0] * sx * s * w, z = v[2] * sz * s * w, n = norm([v[0] / sx, v[1] / sy, v[2] / sz]); ids.set(key, b.v([o[0] + x * c + z * q, o[1] + v[1] * sy * s, o[2] - x * q + z * c], [n[0] * c + n[2] * q, n[1], -n[0] * q + n[2] * c], 0, 0, col, 0, 0, 0, 2.4)); }
      V.push(ids.get(key));
    }
    for (let k = 0; k < V.length; k += 3) b.tri(V[k], V[k + 1], V[k + 2]);
  }
  return b.geometry();
}

/** Suyun getirdiği odun: güneşte ağarmış, budaklı, bir ucu kök. */
export function driftwoodGeometry(seed) {
  const R = mulberry32(seed), b = builder(), L = 3.4, P = (u) => [L * (u - 0.45), 0.13 + 0.16 * u * u + 0.05 * Math.sin(u * 7), 0.35 * Math.sin(u * 2.6 + 0.4)], C = lin('#a39a8b'), D = lin('#6e6558');
  const wood = (pts, rad, sides, k = 1) => { // boyuna yarıklar: komşu kenarların tonu ve yarıçapı oynar
    let prev = null, ph = R() * 9; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], t = norm([c[0] - a[0], c[1] - a[1], c[2] - a[2]]), s1 = norm([-t[2], 0, t[0] || 1e-4]), s2 = [t[1] * s1[2] - t[2] * s1[1], t[2] * s1[0] - t[0] * s1[2], t[0] * s1[1] - t[1] * s1[0]]; const row = Array.from({ length: sides + 1 }, (_, j) => { const q = j % sides, an = (q / sides) * TAU + 0.12 * i, g = 0.5 + 0.5 * Math.sin(q * 2.7 + ph), n = [0, 1, 2].map((e) => s1[e] * Math.cos(an) + s2[e] * Math.sin(an)), r = rad[i] * (0.88 + 0.2 * g); return b.v([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, 0, 0, mul(mix3(D, C, 0.25 + 0.75 * g), k * (0.86 + 0.2 * Math.sin(i * 1.7 + q))), 5, 0, 0, 5); }); if (prev) for (let j = 0; j < sides; j++) b.quad(prev[j], prev[j + 1], row[j + 1], row[j]); prev = row; }); };
  const us = Array.from({ length: 13 }, (_, i) => i / 12); wood(us.map(P), us.map((u) => 0.15 * (1 - u) ** 0.7 + 0.018), 11);
  for (let i = 0; i < 7; i++) { const root = i < 4, u = root ? 0.01 : 0.35 + 0.5 * R(), p = P(u), a = R() * TAU, l = root ? 0.45 + 0.35 * R() : 0.4 + 0.5 * R(), d = norm([root ? -0.8 : 0.7, 0.25 + Math.abs(Math.sin(a)) * 0.7, Math.cos(a)]), k = 0.35 * (R() - 0.5); wood([0, 0.33, 0.66, 1].map((t) => [p[0] + d[0] * l * t, p[1] + d[1] * l * t - 0.2 * l * t * t, p[2] + d[2] * l * t + k * l * t * t]), [0.06, 0.042, 0.026, 0.006], 7, 0.95); }
  return b.geometry();
}
