// İnsan oyuncunun sakalı ve bıyığı: yüz derisinden çıkan kısa şeritler. Kök, bastığı üçgenin bükme ağırlıklarını taşır; çene açılınca,
// gülünce sakal da deriyle birlikte gider (person-pose.js → BEARD_VERT). Birim: baş boyu.
import * as THREE from 'three';
import { lerp, ss, grad, norm, add, cross, dot, mix3 } from './person-sdf.js';

// n: tel sayısı, len: [yanak, çene, bıyık] boyu, mask: bölge (0–1), under: altındaki deriye sürülen kirli sakal,
// wide: telin eni (kısa sakal seyrek çizgiler değil, kapalı bir örtü olsun), flat: telin deriye yatması (1'in altı: daha yatık), wave: telin yana dalgası (uzun sakal fırça gibi dümdüz inmesin).
const STYLES = {
  stubble: null,
  moustache: { n: 700, len: [0, 0, 0.066], parts: 'm', under: 0.10 },
  goatee: { n: 1000, len: [0, 0.085, 0.050], parts: 'mg', under: 0.18 },
  short: { n: 4800, len: [0.030, 0.046, 0.038], parts: 'mgb', under: 0.90, wide: 1.45, flat: 0.55 },
  full: { n: 4300, len: [0.058, 0.120, 0.056], parts: 'mgb', under: 0.90, wide: 1.30, flat: 0.8, wave: 0.14 },
  long: { n: 3400, len: [0.085, 0.36, 0.066], parts: 'mgb', under: 0.90, wide: 1.15, wave: 0.22 },
};
export const BEARDS = Object.keys(STYLES);
export const beardUnder = (style) => (style === 'stubble' ? 0.8 : STYLES[style]?.under ?? 0);

/** head: createHead'in döndürdüğü nesne, field: boyun ve giysi dahil alan, rnd(a, b): tohumlu rastlantı. Döner: BufferGeometry ya da null. */
export function createBeard(style, head, rnd, { lod = 'high', field = head.field } = {}) {
  const S = STYLES[style]; if (!S) return null;
  const { F, mesh: { R, W, I, nMain } } = head, low = lod === 'low', my = F.mouthY, mW = F.mouthW, has = (c) => S.parts.includes(c), chin = F.chinY;
  // Bölgeler: b yanak ve çene hattı, g çene ucu ve ağız çevresi, m bıyık. Döner: [olasılık, boy, hangi bölge]
  const zone = (x, y, z) => {
    const ax = Math.abs(x), dy = y - my - 0.010 * Math.min(1, (ax / mW) ** 2), lip = dy > 0 ? F.lipU * 1.25 + 0.005 : F.lipL * 1.30 + 0.006, e = Math.hypot(ax / (mW * 1.06), dy / lip); if (e < 1 || z < -0.075 || y < -0.60) return null;
    const mo = has('m') && z > 0.24 && dy > 0 ? ss(0.082, 0.070, dy) * ss(mW * 1.38, mW * 1.18, ax) * ss(F.noseY - 0.008, F.noseY - 0.026, y + 0.10 * ax) : 0;
    const go = has('g') && z > 0.05 ? Math.max(ss(0.105, 0.080, ax) * ss(my - F.lipL * 1.4, my - F.lipL * 1.4 - 0.02, y) * ss(-0.54, -0.50, y), ss(2.0, 1.75, Math.hypot(ax / mW, dy / 0.075)) * (dy < 0.02 ? 1 : 0)) : 0;
    const line = lerp(my + 0.030, F.eyeY - 0.055, ss(mW * 1.25, 0.305, ax)), be = has('b') ? ss(line + 0.008, line - 0.030, y) * ss(-0.075, -0.035, z) * ss(-0.03, 0.03, y - lerp(-0.50, -0.375, ss(0.07, 0.24, ax))) * (ax > mW * 1.1 || dy < -0.03 ? 1 : 0) : 0;
    const p = Math.max(mo, go, be); if (p <= 0.02) return null; if (mo >= go && mo >= be) return [p, S.len[2], 'm'];
    const c = ss(0.20, 0.03, ax) * ss(my - 0.02, chin + 0.02, y); return [p, lerp(go > be ? S.len[1] * 0.55 : S.len[0], S.len[1], c), 'b'];
  };
  // Üçgenler alanlarıyla ağırlıklı seçilir: kökler deriye eşit dağılır.
  const tri = [], sum = []; let A = 0; const V = (i) => [R[i * 3], R[i * 3 + 1], R[i * 3 + 2]];
  for (let t = 0; t < I.length; t += 3) { if (I[t] >= nMain || I[t + 1] >= nMain || I[t + 2] >= nMain) continue; const a = V(I[t]), b = V(I[t + 1]), c = V(I[t + 2]), m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]; if (m[2] < -0.10 || m[1] > 0.02 || m[1] < -0.62) continue; const z = zone(...m); if (!z) continue; const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]); A += Math.hypot(...n) * (z[2] === 'm' ? 2.6 : 1); tri.push(t); sum.push(A); }
  const N = Math.round(S.n * (low ? 0.45 : 1)), K = style === 'long' ? 7 : 4, w0 = (low ? 1.6 : 1) * 0.0125, P = [], T = [], Q = [], W0 = [], W1 = [], W2 = [], X = [], Nn = [], g = [0, 0, 0]; let v = 0;
  // Bıyık teli üst dudağın ortasından aşağı inmez: boyu, kökün dudağa uzaklığı kadardır. Uzun bıyığın uçları ağız aralığına sarkıp konuşurken dişlerin önünde durmaz.
  const lipStop = (r, m, len) => { if (!m) return len; const ax = Math.abs(r[0]), dy = r[1] - my - 0.010 * Math.min(1, (ax / mW) ** 2), cy = 0.75 / Math.hypot(0.35 + 9 * ax, 0.75, 0.25); return Math.min(len, Math.max(0.012, (dy - 0.35 * F.lipU) / cy)); };
  for (let s = 0; s < N; s++) {
    const h = ((s + rnd(0, 1)) / N) * A; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < h) lo = m + 1; else hi = m; }
    const t = tri[lo]; let u = rnd(0, 1), q = rnd(0, 1); if (u + q > 1) { u = 1 - u; q = 1 - q; } const ix = [I[t], I[t + 1], I[t + 2]], bw = [1 - u - q, u, q], mixAt = (arr, k, o) => ix.reduce((a, i, j) => a + arr[i * k + o] * bw[j], 0), r = [mixAt(R, 3, 0), mixAt(R, 3, 1), mixAt(R, 3, 2)], z = zone(...r); if (!z || rnd(0, 1) > z[0]) continue;
    grad(head.field, ...r, 0.006, g); const n = [...g], sd = Math.sign(r[0]) || 1, len = lipStop(r, z[2] === 'm', z[1] * rnd(0.72, 1.12) * lerp(0.30, 1, ss(0.04, 0.55, z[0]))) /* sakalın kenarı: teller kısalarak deriye karışır, uzun tellerin dizildiği bir tarak olmaz */, m = z[2] === 'm', st = len / K, wb = w0 * rnd(0.7, 1.25) * (m ? 0.8 : S.wide ?? 1), side = norm(cross(n, [0, -1, 0.2])), wv = (S.wave ?? 0) * (m ? 0 : 1);
    const comb = m ? norm([sd * (0.35 + 9 * Math.abs(r[0])), -0.75, 0.25]) : norm([-r[0] * 1.1, -1, 0.34 * ss(0.10, 0.28, r[2]) - 0.15]), w = (o) => mixAt(W, 12, o), a0 = [w(0), w(1), w(2), w(3)], a1 = [w(4), w(5), 0, 0], a2 = [w(8), 0, 0, sd], c = rnd(0, 1);
    let p = add(r, n, -0.004), dir = null; const pts = [p];
    for (let k = 1; k <= K; k++) { const f = k / K; let d = norm(add(mix3(comb, [-r[0] * 0.8, -1, 0.05], style === 'long' ? 0.8 * f : 0), n, m ? 0.30 : lerp(0.75, style === 'short' ? 0.45 : 0.10, f) * (S.flat ?? 1))); if (wv) d = norm(add(d, side, wv * Math.sin(6.2832 * (c * 5 + f * 1.4)) * ss(0.1, 0.5, f))); if (dir) d = norm(mix3(dir, d, 0.7)); dir = d; p = add(p, d, st); for (let j = 0; j < 2; j++) { const e = field(...p), off = 0.006 + 0.10 * len * Math.sin(Math.PI * Math.min(1, f * 0.8)) + 0.006 * c; if (e >= off) break; grad(field, ...p, 0.008, g); p = add(p, g, off - e); } pts.push(p); }
    for (let k = 0; k <= K; k++) { // iki kenarlı ince şerit, ucu sivri
      const f = k / K, tg = norm([0, 1, 2].map((j) => pts[Math.min(K, k + 1)][j] - pts[Math.max(0, k - 1)][j])), nn = norm(add(n, tg, -dot(n, tg))), x = cross(tg, nn), wd = wb * 0.5 * lerp(0.30, 1, ss(0, 0.30, f)) * lerp(1, 0.12, f ** 1.6); /* kök de incedir: deriden kare bir şerit ucu çıkmaz */
      for (const e of [-1, 1]) { P.push(...add(pts[k], x, e * wd)); Nn.push(...norm(add(nn, x, e * 0.4))); T.push(...tg); Q.push((e + 1) / 2, 0.55 * f, c, lerp(0.42, 1, f)); W0.push(...a0); W1.push(...a1); W2.push(...a2); }
      if (k < K) X.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); v += 2;
    }
  }
  if (!v) return null;
  const geo = new THREE.BufferGeometry(), att = (n, a, k) => geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
  att('position', P, 3); att('normal', Nn, 3); att('aRest', P, 3); att('aTan', T, 3); att('aS', Q, 4); att('aW0', W0, 4); att('aW1', W1, 4); att('aW2', W2, 4); geo.setIndex(new THREE.BufferAttribute(new Uint32Array(X), 1)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.3, 0.2), 0.8); return geo;
}

