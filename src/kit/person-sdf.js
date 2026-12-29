// İnsan oyuncunun yontma takımı: uzaklık alanları (SDF), alandan ağ çıkarma (surface nets) ve çift kuaterniyonla kemik giydirme.
// Hepsi saf hesap: three.js yok, durum yok, Math.random yok. Aynı girdi → aynı köşeler.
import { cachedArrays, buildCacheOpen } from '../core/cache.js';

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const gauss = (x, s) => Math.exp(-(x * x) / (s * s));

// ── Biçimler. Hepsi (x, y, z) → uzaklık (eksi: içeride) ──
/** Yumuşak birleşim, çıkarma ve kesişim (k: harman genişliği). */
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Elipsoit (yaklaşık uzaklık; yüzeyde tam). */
export const ell = (x, y, z, rx, ry, rz) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1; };
/** Uçları farklı kalınlıkta kapsül: A (ra) → B (rb). */
export function cone(x, y, z, A, B, ra, rb) {
  const bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2], px = x - A[0], py = y - A[1], pz = z - A[2], l2 = bx * bx + by * by + bz * bz;
  const t = clamp((px * bx + py * by + pz * bz) / l2), dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
}
/** Yuvarlatılmış kutu. */
export const rbox = (x, y, z, hx, hy, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r, m = Math.max(a, 0), n = Math.max(b, 0), o = Math.max(c, 0); return Math.sqrt(m * m + n * n + o * o) + Math.min(Math.max(a, b, c), 0) - r; };
/** Alanın yönü (birim normal). */
export function grad(f, x, y, z, e, out) {
  const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = Math.sqrt(a * a + b * b + c * c) || 1;
  out[0] = a / l; out[1] = b / l; out[2] = c / l; return out;
}

/**
 * Surface nets: f = 0 yüzeyinin düzgün dörtgen ağı. box: [x0, y0, z0, x1, y1, z1], cell: hücre boyu.
 * Uzak bölgeler kaba örnekle atlanır. Döner: { pos: Float32Array, nor, index: Uint32Array, ao: Float32Array }.
 */
/**
 * Aynı tarifle ikinci kez kurulan figür (çok sahneli filmde her sahne oyuncusunu yeniden kurar) ağlarını yeniden hesaplamaz:
 * meshCache(anahtar, kur) içindeki surfaceNets çağrıları sırasıyla saklanır; aynı anahtarla sonraki kurulum aynı sırayla kopyalarını alır.
 * Kurulum eşzamanlı ve tarifin saf işlevi olmalıdır. Kutu ve hücre boyu da anahtara girer: sıra şaşarsa ağ yeniden hesaplanır.
 */
const NETS = new Map(); let scope = null;
export function meshCache(key, build) { const old = scope; scope = { key, n: 0 }; try { return build(); } finally { scope = old; } }
export function surfaceNets(f, box, cell, o = {}) {
  if (!scope) return computeNets(f, box, cell, o);
  const id = `${scope.key}#${scope.n++}|${box.join(',')}|${cell}|${o.ao ?? ''}`;
  // Bellek açıksa (CLI) ağ diskten gelir; kapalıysa aynı kurulumun içindeki tekrarlar için burada tutulur.
  const [pos, nor, index, ao] = cachedArrays(`nets:${id}`, () => { let m = NETS.get(id); if (!m) { m = computeNets(f, box, cell, o); if (!buildCacheOpen()) NETS.set(id, m); } return [m.pos, m.nor, m.index, m.ao]; });
  return { pos: pos.slice(), nor: nor.slice(), index: index.slice(), ao: ao.slice() };
}
/** meshCache içindeki, ağ dışındaki pahalı bir dizi hesabı (make → tipli diziler): aynı anahtar ve sırayla kalıcı bellekten gelir. */
export function scoped(tag, make) { return scope ? cachedArrays(`${tag}:${scope.key}#${scope.n++}`, make).map((a) => a.slice()) : make(); }
function computeNets(f, box, cell, { ao = cell * 4 } = {}) {
  const nx = Math.ceil((box[3] - box[0]) / cell) + 1, ny = Math.ceil((box[4] - box[1]) / cell) + 1, nz = Math.ceil((box[5] - box[2]) / cell) + 1, B = 4;
  const D = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), reach = cell * B * 1.1;
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const c = f(box[0] + (i0 + B / 2) * cell, box[1] + (j0 + B / 2) * cell, box[2] + (k0 + B / 2) * cell), far = Math.abs(c) > reach * 1.5;
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++) D[at(i, j, k)] = far ? c : f(box[0] + i * cell, box[1] + j * cell, box[2] + k * cell);
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0, n = 0, sx = 0, sy = 0, sz = 0;
    const d = [D[at(i, j, k)], D[at(i + 1, j, k)], D[at(i, j + 1, k)], D[at(i + 1, j + 1, k)], D[at(i, j, k + 1)], D[at(i + 1, j, k + 1)], D[at(i, j + 1, k + 1)], D[at(i + 1, j + 1, k + 1)]];
    for (let q = 0; q < 8; q++) if (d[q] < 0) mask |= 1 << q;
    if (mask === 0 || mask === 255) continue;
    for (let a = 0; a < 8; a++) for (const s of [1, 2, 4]) { const b = a | s; if (b === a || (d[a] < 0) === (d[b] < 0)) continue; const t = d[a] / (d[a] - d[b]); sx += (a & 1) + (s === 1 ? t : 0); sy += ((a >> 1) & 1) + (s === 2 ? t : 0); sz += (a >> 2) + (s === 4 ? t : 0); n++; }
    vid[at(i, j, k)] = P.length / 3;
    P.push(box[0] + (i + sx / n) * cell, box[1] + (j + sy / n) * cell, box[2] + (k + sz / n) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = D[at(i, j, k)] < 0;
    if (s !== D[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
    if (s !== D[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
    if (s !== D[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
  }
  const pos = new Float32Array(P), nor = new Float32Array(P.length), occ = new Float32Array(P.length / 3), g = [0, 0, 0];
  for (let v = 0; v < occ.length; v++) {
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    for (let q = 0; q < 2; q++) { const d = f(x, y, z); grad(f, x, y, z, cell * 0.5, g); const m = clamp(d, -cell, cell); x -= g[0] * m; y -= g[1] * m; z -= g[2] * m; } // köşe tam yüzeye çekilir
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    nor[v * 3] = g[0]; nor[v * 3 + 1] = g[1]; nor[v * 3 + 2] = g[2];
    occ[v] = occlusion(f, x, y, z, g, ao);
  }
  return { pos, nor, index: new Uint32Array(I), ao: occ };
}
/** Oyuk karartması: normal boyunca iki uzaklıkta alanın ne kadar açık olduğu (1: açık, 0: kapalı). */
export const occlusion = (f, x, y, z, n, r) => clamp(0.5 * (f(x + n[0] * r, y + n[1] * r, z + n[2] * r) / r) + 0.5 * (f(x + n[0] * r * 2.5, y + n[1] * r * 2.5, z + n[2] * r * 2.5) / (r * 2.5)));

/** Ağları tek ağda toplar. */
export function joinMeshes(list) {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.pos.length / 3; ni += m.index.length; }
  const out = { pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3), index: new Uint32Array(ni), ao: new Float32Array(nv).fill(1) };
  let v = 0, i = 0;
  for (const m of list) { out.pos.set(m.pos, v * 3); out.nor.set(m.nor, v * 3); if (m.ao) out.ao.set(m.ao, v); for (let k = 0; k < m.index.length; k++) out.index[i + k] = m.index[k] + v; v += m.pos.length / 3; i += m.index.length; }
  return out;
}
/** x ekseninde aynalar (sağ el, sağ ayak). */
export function mirrorMesh(m) {
  const pos = m.pos.slice(), nor = m.nor.slice(), index = m.index.slice();
  for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nor[i] = -nor[i]; }
  for (let i = 0; i < index.length; i += 3) { const a = index[i]; index[i] = index[i + 1]; index[i + 1] = a; }
  return { ...m, pos, nor, index };
}

// ── Kemikler ──
// Kemik: { q: dönüş [x, y, z, w], p: eklemin yeri, r: eklemin duruştaki yeri }. x' = q·(x − r)·q⁻¹ + p.
export const bone = (r = [0, 0, 0]) => ({ q: [0, 0, 0, 1], p: [...r], r: [...r] });
export const qmul = (a, b, o = [0, 0, 0, 1]) => { const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; };
export const qaxis = (x, y, z, a) => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; };
export const qx = (a) => qaxis(1, 0, 0, a), qy = (a) => qaxis(0, 1, 0, a), qz = (a) => qaxis(0, 0, 1, a);
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v, o = [0, 0, 0]) => { const [x, y, z, w] = q, [a, b, c] = v, tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); o[0] = a + w * tx + y * tz - z * ty; o[1] = b + w * ty + z * tx - x * tz; o[2] = c + w * tz + x * ty - y * tx; return o; };
export const qslerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d)); if (d > 0.9995) return qnorm([0, 1, 2, 3].map((i) => a[i] + (b[i] * s - a[i]) * t)); const h = Math.acos(d), n = Math.sin(h), u = Math.sin((1 - t) * h) / n, v = (Math.sin(t * h) / n) * s; return [0, 1, 2, 3].map((i) => a[i] * u + b[i] * v); };
export const qnorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
/** Dik üçlüden dönüş: sütunlar X, Y, Z (birim ve dik). */
export function qbasis(X, Y, Z) {
  const [a, d, g] = X, [b, e, h] = Y, [c, f, i] = Z, t = a + e + i;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
  if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; return [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
  if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; return [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
  const s = Math.sqrt(1 + i - a - e) * 2; return [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
}
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Kemiğin duruş uzayındaki noktayı şimdiki yerine taşır. */
export const place = (b, v) => add(qrot(b.q, sub(v, b.r)), b.p);

/**
 * İki kemikli uzuv: kökten hedefe uzanır, eklem `pole` yönüne bükülür. Hedef uzaksa uzuv düzleşir (hedefe yetişmez).
 * Döner: { mid, end, up, lo }: eklemin ve ucun yeri, iki kemiğin dönüşü (duruşta −y boyunca iner, +z ön yüzüdür; bend: +1 öne (diz), −1 geriye (dirsek)).
 */
export function twoBone(root, target, l1, l2, pole, bend = 1, soft = 0) {
  let d = sub(target, root), L = Math.hypot(d[0], d[1], d[2]);
  const dir = L > 1e-6 ? norm(d) : [0, -1, 0];
  // soft: tam açılmaya yaklaşırken uzunluk yumuşakça doyar. Sert sınırda dirseğin yeri uzunluğun karekökü gibi değişir: hedef bir karede
  // yüzde bir uzaklaşınca diz gözle görülür sıçrar (dik bacakla basan yürüyüş: march).
  if (soft > 0) { const M = l1 + l2, w = soft * M, d0 = M - w; if (L > d0) L = d0 + w * (1 - Math.exp(-(L - d0) / w)); }
  L = clamp(L, Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995);
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), pl = norm(add(pole, dir, -dot(pole, dir)));
  const mid = add(add(root, dir, a), pl, h), end = add(root, dir, L);
  const frame = (from, to) => { const Y = norm(sub(from, to)), F = [pl[0] * bend, pl[1] * bend, pl[2] * bend], Z = norm(add(F, Y, -dot(F, Y))); return qbasis(cross(Y, Z), Y, Z); };
  return { mid, end, up: frame(root, mid), lo: frame(mid, end) };
}

/**
 * Kemikler → çift kuaterniyonlar (kemik başına 8 sayı). Ağ: { pos, nor, idx: Uint8Array(4n), wgt: Float32Array(4n) }.
 * Çift kuaterniyon harmanı: eklem bükülünce hacim korunur (dirsek ve diz incelmez).
 */
export function dualQuats(bones, Q) {
  for (let b = 0; b < bones.length; b++) { // x' = q x q⁻¹ + t; çift parça: ½ t q
    const { q, p, r } = bones[b], rr = qrot(q, r), t0 = p[0] - rr[0], t1 = p[1] - rr[1], t2 = p[2] - rr[2], o = b * 8;
    Q[o] = q[0]; Q[o + 1] = q[1]; Q[o + 2] = q[2]; Q[o + 3] = q[3];
    Q[o + 4] = 0.5 * (t0 * q[3] + t1 * q[2] - t2 * q[1]); Q[o + 5] = 0.5 * (-t0 * q[2] + t1 * q[3] + t2 * q[0]); Q[o + 6] = 0.5 * (t0 * q[1] - t1 * q[0] + t2 * q[3]); Q[o + 7] = -0.5 * (t0 * q[0] + t1 * q[1] + t2 * q[2]);
  }
  return Q;
}
/** Köşeleri işlemcide giydirir (çizimde aynı hesabı gölgelendirici yapar: person-pose.js). */
export function skin(M, bones, pos, nor) {
  const n = M.pos.length / 3, Q = dualQuats(bones, new Float64Array(bones.length * 8)), { idx, wgt, pos: P, nor: N } = M;
  for (let v = 0; v < n; v++) {
    const a = v * 4, o0 = idx[a] * 8;
    let x = 0, y = 0, z = 0, w = 0, dx = 0, dy = 0, dz = 0, dw = 0;
    for (let k = 0; k < 4; k++) {
      let g = wgt[a + k];
      if (g === 0) continue;
      const o = idx[a + k] * 8;
      if (k && Q[o] * Q[o0] + Q[o + 1] * Q[o0 + 1] + Q[o + 2] * Q[o0 + 2] + Q[o + 3] * Q[o0 + 3] < 0) g = -g;
      x += Q[o] * g; y += Q[o + 1] * g; z += Q[o + 2] * g; w += Q[o + 3] * g; dx += Q[o + 4] * g; dy += Q[o + 5] * g; dz += Q[o + 6] * g; dw += Q[o + 7] * g;
    }
    const il = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    x *= il; y *= il; z *= il; w *= il; dx *= il; dy *= il; dz *= il; dw *= il;
    const i = v * 3, px = P[i], py = P[i + 1], pz = P[i + 2], nx = N[i], ny = N[i + 1], nz = N[i + 2];
    let a0 = 2 * (y * pz - z * py), a1 = 2 * (z * px - x * pz), a2 = 2 * (x * py - y * px);
    pos[i] = px + w * a0 + y * a2 - z * a1 + 2 * (w * dx - x * dw + y * dz - z * dy);
    pos[i + 1] = py + w * a1 + z * a0 - x * a2 + 2 * (w * dy - x * dz - y * dw + z * dx);
    pos[i + 2] = pz + w * a2 + x * a1 - y * a0 + 2 * (w * dz + x * dy - y * dx - z * dw);
    a0 = 2 * (y * nz - z * ny); a1 = 2 * (z * nx - x * nz); a2 = 2 * (x * ny - y * nx);
    nor[i] = nx + w * a0 + y * a2 - z * a1; nor[i + 1] = ny + w * a1 + z * a0 - x * a2; nor[i + 2] = nz + w * a2 + x * a1 - y * a0;
  }
}
/** Köşe ağırlıkları: fn(x, y, z) → [[kemik, ağırlık], …] (en çok 4; toplamı 1'e bölünür). */
export function bindMesh(M, fn) {
  const n = M.pos.length / 3; M.idx = new Uint8Array(n * 4); M.wgt = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const l = fn(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]).filter((e) => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4), s = l.reduce((q, e) => q + e[1], 0) || 1;
    l.forEach(([b, w], k) => { M.idx[v * 4 + k] = b; M.wgt[v * 4 + k] = w / s; });
  }
  return M;
}
