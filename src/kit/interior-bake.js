// Köşe ışığı: duran geometriye düşen dolaylı ışık bir kez, kurulumda, işlemcide hesaplanır (ışınlar eşyaların kutularına ve duvar levhalarına
// atılır). Pencereden giren gök ışığının yumuşak gölgesi, lambaların ışığı, güneş lekesinden ve duvarlardan seken ışık ve köşelerin koyuluğu buradan gelir.
// Güneşin kendisi pişirilmez: gölge haritasıyla canlı çizilir. Saf: rastlantı yok, örnek yönleri sabit bir dizidir; sonuç makineden bağımsızdır.
import { cachedArrays, buildCacheOpen, digest, digestSpec } from '../core/cache.js';
const GOLD = 2.399963229728653;

/** Kutular üzerinde sınır hacmi ağacı: { any(o, d, tmax), hit(o, d) }. Işının başladığı kutu sayılmaz. */
export function boxTree(boxes) {
  const n = boxes.length, order = boxes.map((_, i) => i), B = [], node = [];
  const build = (a, b) => {
    const id = node.length, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = a; i < b; i++) { const q = boxes[order[i]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k + 3]); } }
    node.push([...lo, ...hi, a, b, 0, 0]);
    if (b - a > 3) {
      const s = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], k = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2, part = order.slice(a, b).sort((p, q) => boxes[p][k] + boxes[p][k + 3] - boxes[q][k] - boxes[q][k + 3] || p - q);
      for (let i = a; i < b; i++) order[i] = part[i - a];
      const m = (a + b) >> 1; node[id][8] = build(a, m); node[id][9] = build(m, b);
    }
    return id;
  };
  if (n) build(0, n);
  const F = new Float64Array(node.flat()), Q = new Float64Array(order.flatMap((i) => boxes[i].slice(0, 6))), stack = new Int32Array(64);
  // Tek döngü: düğüm ve kutu sınaması yerinde açılmıştır (en sıcak yol; işlev çağrısı ve ara nesne yok).
  let hitT = 0;
  const walk = (ox, oy, oz, dx, dy, dz, tmax, first) => {
    if (!n) return first ? 0 : -1;
    const ix = 1 / (Math.abs(dx) < 1e-9 ? 1e-9 : dx), iy = 1 / (Math.abs(dy) < 1e-9 ? 1e-9 : dy), iz = 1 / (Math.abs(dz) < 1e-9 ? 1e-9 : dz), px = ix > 0 ? 0 : 3, py = iy > 0 ? 1 : 4, pz = iz > 0 ? 2 : 5, qx = 3 - px, qy = 5 - py, qz = 7 - pz;
    let sp = 0, best = tmax, who = -1; stack[sp++] = 0;
    while (sp) {
      const k = stack[--sp] * 10;
      let t0 = (F[k + px] - ox) * ix, t1 = (F[k + qx] - ox) * ix, a = (F[k + py] - oy) * iy, b = (F[k + qy] - oy) * iy; if (a > t0) t0 = a; if (b < t1) t1 = b;
      a = (F[k + pz] - oz) * iz; b = (F[k + qz] - oz) * iz; if (a > t0) t0 = a; if (b < t1) t1 = b;
      if (t1 < t0 || t1 < 0 || t0 >= best) continue;
      if (F[k + 8]) { stack[sp++] = F[k + 8]; stack[sp++] = F[k + 9]; continue; }
      for (let i = F[k + 6], e = F[k + 7]; i < e; i++) {
        const o = i * 6; let u0 = (Q[o + px] - ox) * ix, u1 = (Q[o + qx] - ox) * ix; a = (Q[o + py] - oy) * iy; b = (Q[o + qy] - oy) * iy; if (a > u0) u0 = a; if (b < u1) u1 = b;
        a = (Q[o + pz] - oz) * iz; b = (Q[o + qz] - oz) * iz; if (a > u0) u0 = a; if (b < u1) u1 = b;
        if (u1 >= u0 && u0 > 1e-4 && u0 < best) { if (first) return 1; best = u0; who = i; } // t ≤ 0: başlangıç bu kutunun içinde
      }
    }
    if (first) return 0;
    hitT = best; return who < 0 ? -1 : order[who];
  };
  return { any: (ox, oy, oz, dx, dy, dz, tmax) => walk(ox, oy, oz, dx, dy, dz, tmax, true) === 1, hit: (ox, oy, oz, dx, dy, dz) => { const i = walk(ox, oy, oz, dx, dy, dz, 1e6, false); return i < 0 ? null : { t: hitT, i }; } };
}

/**
 * Işığı pişirir.
 *   boxes [x0, y0, z0, x1, y1, z1, r, g, b] · panels (kit.panel) · windows [{ p, U, V, n, w, h, L: [r, g, b], samples }] · lamps · sun { dir, color } ya da null ·
 *   sky(dx, dy, dz) → [r, g, b] (açık havada; içeride null) · bounds [x0, y0, z0, x1, y1, z1] · detail 0,3 … 1 (örnek sayısı)
 * Döner: { paint(geometry), at(x, y, z, nx, ny, nz) → E/π }.
 */
export function bakeLight({ boxes, panels = [], windows = [], lamps = [], sun = null, sky = null, skyKey = null, bounds, detail = 1, cell = 0.75, bounces = 3, dim = 0.004 }) { // skyKey: sky işlevini belirleyen değerler (kalıcı belleğin anahtarı; verilmezse açık hava pişirmesi saklanmaz)
  const T = boxTree(boxes), PI = Math.PI;
  const holeAt = (P, x, y, z) => { const u = (x - P.o[0]) * P.U[0] + (y - P.o[1]) * P.U[1] + (z - P.o[2]) * P.U[2], v = (x - P.o[0]) * P.V[0] + (y - P.o[1]) * P.V[1] + (z - P.o[2]) * P.V[2]; return u < 0 || v < 0 || u > P.w || v > P.h ? -1 : P.holes.some((h) => u > h.u && u < h.u + h.w && v > h.v && v < h.v + h.h) ? 1 : 0; };
  /** Levhaların en yakını: { t, P, open } */
  const wall = (ox, oy, oz, dx, dy, dz, list = panels) => { let t = 1e6, who = null, open = false; for (const P of list) { const dn = dx * P.n[0] + dy * P.n[1] + dz * P.n[2]; if (dn > -1e-6) continue; const q = ((P.o[0] - ox) * P.n[0] + (P.o[1] - oy) * P.n[1] + (P.o[2] - oz) * P.n[2]) / dn; if (q < 1e-4 || q >= t) continue; const s = holeAt(P, ox + dx * q, oy + dy * q, oz + dz * q); if (s >= 0) { t = q; who = P; open = s === 1; } } return { t, P: who, open }; };
  const sunAt = (x, y, z, nx, ny, nz) => { if (!sun) return 0; const d = sun.dir, c = nx * d[0] + ny * d[1] + nz * d[2]; if (c <= 0) return 0; const w = wall(x, y, z, ...d); if (w.P && !w.open) return 0; return T.any(x, y, z, ...d, 1e5) ? 0 : c; };
  /** Pencere ve lambaların doğrudan verdiği aydınlık (E). k: pencere başına kenar örneği. */
  const direct = (x, y, z, nx, ny, nz, k, out, jit = 0) => {
    for (const W of windows) {
      const nu = Math.max(1, Math.round(k * (W.w >= W.h ? 1 : 0.75))), nv = Math.max(1, Math.round(k * (W.h > W.w ? 1 : 0.75))), dA = (W.w * W.h) / (nu * nv);
      if ((x - W.p[0]) * W.n[0] + (y - W.p[1]) * W.n[1] + (z - W.p[2]) * W.n[2] < 0.01) continue;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = (i + 0.5 + 0.37 * Math.sin(jit + j * 2.1)) / nu, b = (j + 0.5 + 0.37 * Math.sin(jit * 1.7 + i * 1.3)) / nv;
        let dx = W.p[0] + W.U[0] * W.w * a + W.V[0] * W.h * b - x, dy = W.p[1] + W.U[1] * W.w * a + W.V[1] * W.h * b - y, dz = W.p[2] + W.U[2] * W.w * a + W.V[2] * W.h * b - z; const l2 = dx * dx + dy * dy + dz * dz, l = Math.sqrt(l2); dx /= l; dy /= l; dz /= l;
        const c = dx * nx + dy * ny + dz * nz, cw = -(dx * W.n[0] + dy * W.n[1] + dz * W.n[2]); if (c <= 0 || cw <= 0 || T.any(x, y, z, dx, dy, dz, l - 0.12)) continue;
        const e = (c * cw * dA) / Math.max(l2, dA * 0.3); out[0] += W.L[0] * e; out[1] += W.L[1] * e; out[2] += W.L[2] * e;
      }
    }
    for (const q of lamps) {
      { const dx = q.p[0] - x, dy = q.p[1] - y, dz = q.p[2] - z; if (dx * nx + dy * ny + dz * nz < -q.r || q.power * 1.7 < dim * (dx * dx + dy * dy + dz * dz)) continue; } // arkada kalan ya da ışığı seçilmeyen lamba
      const s = Math.max(1, Math.round(k * 0.8)); // küre ışık: yüzeyinden birkaç nokta, gölgesi yumuşak
      for (let i = 0; i < s; i++) { const a = i * GOLD + jit, h = s === 1 ? 0 : 1 - (2 * i + 1) / s, r = Math.sqrt(1 - h * h) * q.r; let dx = q.p[0] + Math.cos(a) * r - x, dy = q.p[1] + h * q.r - y, dz = q.p[2] + Math.sin(a) * r - z; const l2 = dx * dx + dy * dy + dz * dz, l = Math.sqrt(l2); dx /= l; dy /= l; dz /= l;
        const c = dx * nx + dy * ny + dz * nz; if (c <= 0 || T.any(x, y, z, dx, dy, dz, l - q.r * 1.3)) continue;
        const ap = Math.abs(dy), beam = lerp(q.side, dy > 0 ? q.down : q.up, smooth(0.45, 0.85, ap)), e = (q.power * beam * c * l2) / (s * (l2 + 0.12) * (l2 + 0.16)); out[0] += q.color[0] * e; out[1] += q.color[1] * e; out[2] += q.color[2] * e; }
    }
    return out;
  };
  const lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ── Işık hacmi: ızgaranın her noktasında altı yöne bakan aydınlık (ortam küpü). Sekmeler bu hacim üzerinden yinelenir. ──
  const [x0, y0, z0, x1, y1, z1] = bounds, NX = Math.max(2, Math.ceil((x1 - x0) / cell) + 1), NY = Math.max(2, Math.ceil((y1 - y0) / cell) + 1), NZ = Math.max(2, Math.ceil((z1 - z0) / cell) + 1), NP = NX * NY * NZ;
  const px = (i) => x0 + 0.06 + ((x1 - x0 - 0.12) * i) / (NX - 1), py = (j) => y0 + 0.06 + ((y1 - y0 - 0.12) * j) / (NY - 1), pz = (k) => z0 + 0.06 + ((z1 - z0 - 0.12) * k) / (NZ - 1);
  const DIR = Math.max(24, Math.round(72 * detail)), D = []; for (let i = 0; i < DIR; i++) { const h = 1 - (2 * i + 1) / DIR, r = Math.sqrt(1 - h * h), a = i * GOLD; D.push([Math.cos(a) * r, h, Math.sin(a) * r]); }
  const ok = new Uint8Array(NP), inside = (x, y, z) => boxes.some((b) => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5]);
  let V = new Float64Array(NP * 18);
  const sample = (x, y, z, nx, ny, nz, out) => {
    const fx = Math.min(NX - 1.001, Math.max(0, ((x - x0 - 0.06) / (x1 - x0 - 0.12)) * (NX - 1))), fy = Math.min(NY - 1.001, Math.max(0, ((y - y0 - 0.06) / (y1 - y0 - 0.12)) * (NY - 1))), fz = Math.min(NZ - 1.001, Math.max(0, ((z - z0 - 0.06) / (z1 - z0 - 0.12)) * (NZ - 1)));
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k, ax = nx > 0 ? 0 : 3, ay = ny > 0 ? 6 : 9, az = nz > 0 ? 12 : 15, X = nx * nx, Y = ny * ny, Z = nz * nz; let r = 0, g = 0, b = 0, s = 0;
    for (let c = 0; c < 8; c++) { const I = i + (c & 1), J = j + ((c >> 1) & 1), K = k + (c >> 2), id = I + NX * (J + NY * K); if (!ok[id]) continue; const q = (c & 1 ? u : 1 - u) * (c & 2 ? v : 1 - v) * (c & 4 ? w : 1 - w) + 1e-5, o = id * 18; s += q; r += q * (V[o + ax] * X + V[o + ay] * Y + V[o + az] * Z); g += q * (V[o + ax + 1] * X + V[o + ay + 1] * Y + V[o + az + 1] * Z); b += q * (V[o + ax + 2] * X + V[o + ay + 2] * Y + V[o + az + 2] * Z); }
    if (s) { out[0] += r / s; out[1] += g / s; out[2] += b / s; } return out;
  };
  // Hacmin kurulması (ışın atma + sekmeler) pahalıdır: kalıcı bellek açıksa (CLI) aynı oda için diskten gelir.
  const SIG = buildCacheOpen() ? (sky && skyKey == null ? 0 : digestSpec({ boxes, panels, windows, lamps, sun, skyKey, bounds, detail, cell, bounces, dim }) ?? 0) : 0;
  const volume = () => {
  const S = []; // vurulan noktalar: [ızgara, yön, x, y, z, nx, ny, nz, renk…, doğrudan E…]
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = px(i), y = py(j), z = pz(k), id = i + NX * (j + NY * k); if (inside(x, y, z)) continue; ok[id] = 1;
    for (let q = 0; q < DIR; q++) {
      const [dx, dy, dz] = D[q], w = wall(x, y, z, dx, dy, dz), h = T.hit(x, y, z, dx, dy, dz); let n, c, t;
      if (h && h.t < w.t) { t = h.t; const b = boxes[h.i], X = x + dx * t, Y = y + dy * t, Z = z + dz * t, e = [Math.abs(X - b[0]), Math.abs(X - b[3]), Math.abs(Y - b[1]), Math.abs(Y - b[4]), Math.abs(Z - b[2]), Math.abs(Z - b[5])], m = e.indexOf(Math.min(...e)); n = [0, 0, 0]; n[m >> 1] = m & 1 ? 1 : -1; c = b.slice(6, 9); }
      else if (w.P) { if (w.open) continue; /* pencere: doğrudan ışıkta sayılır */ t = w.t; n = w.P.n; c = w.P.c; }
      else { if (sky) S.push([id, q, null, sky(dx, dy, dz)]); continue; }
      const X = x + dx * t + n[0] * 0.03, Y = y + dy * t + n[1] * 0.03, Z = z + dz * t + n[2] * 0.03, E = direct(X, Y, Z, ...n, 2, [0, 0, 0]), s = sunAt(X, Y, Z, ...n); if (s) for (let a = 0; a < 3; a++) E[a] += sun.color[a] * s;
      S.push([id, q, [X, Y, Z], n, c, E]);
    }
  }
  const acc = (W, id, d, L) => { const o = id * 18, k = (4 * PI) / DIR; for (let a = 0; a < 3; a++) { const c = d[a], at = o + a * 6 + (c > 0 ? 0 : 3), e = Math.abs(c) * k; W[at] += L[0] * e; W[at + 1] += L[1] * e; W[at + 2] += L[2] * e; } };
  for (let b = 0; b < bounces; b++) {
    const W = new Float64Array(NP * 18), e = [0, 0, 0];
    for (const s of S) { if (!s[2]) { acc(W, s[0], D[s[1]], s[3]); continue; } const [id, q, p, n, c, E] = s; e[0] = E[0]; e[1] = E[1]; e[2] = E[2]; if (b) sample(...p, ...n, e); acc(W, id, D[q], [(c[0] * e[0]) / PI, (c[1] * e[1]) / PI, (c[2] * e[2]) / PI]); }
    V = W;
  }
  return [V, ok, Float64Array.of(S.length)]; };
  let hits = 0; if (SIG) { const [v, o, n] = cachedArrays(`volume:${SIG}`, volume); V = v; ok.set(o); hits = n[0]; } else hits = volume()[2][0];

  // ── Köşeler: doğrudan ışık (yumuşak gölge) + hacimden dolaylı ışık × yakın çevrenin kapattığı pay ──
  const NA = Math.max(6, Math.round(18 * detail)), KD = Math.max(2, Math.round(5 * detail)), HEM = []; for (let i = 0; i < NA; i++) { const r = Math.sqrt((i + 0.5) / NA), a = i * GOLD; HEM.push([Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r)]); }
  const point = (x, y, z, nx, ny, nz, fine, out) => {
    out[0] = out[1] = out[2] = 0; const X = x + nx * 0.02, Y = y + ny * 0.02, Z = z + nz * 0.02;
    sample(x + nx * 0.18, y + ny * 0.18, z + nz * 0.18, nx, ny, nz, out);
    let open = 1; if (!fine) { // yakın kapanma: yarım küre, kısa ışınlar
      const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a, tx = 1 + s * nx * nx * a, ty = s * b, tz = -s * nx, bx = b, by = s + ny * ny * a, bz = -ny; let c = 0;
      const near = panels.filter((P) => { const d = (X - P.o[0]) * P.n[0] + (Y - P.o[1]) * P.n[1] + (Z - P.o[2]) * P.n[2]; return d > 0 && d < 0.45; });
      for (const [u, v, w] of HEM) { const dx = tx * u + bx * v + nx * w, dy = ty * u + by * v + ny * w, dz = tz * u + bz * v + nz * w; if (T.any(X, Y, Z, dx, dy, dz, 0.9)) c++; else if (near.length) { const q = wall(X, Y, Z, dx, dy, dz, near); if (q.t < 0.45 && !q.open) c += 0.55; } }
      open = 1 - 0.82 * (c / NA); }
    out[0] *= open; out[1] *= open; out[2] *= open;
    direct(X, Y, Z, nx, ny, nz, fine ? 2 : KD, out, 0.7); out[0] /= PI; out[1] /= PI; out[2] /= PI; return out;
  };
  return {
    /** E/π: beyaz bir yüzeyin o noktada görünen parlaklığı. */
    at: (x, y, z, nx, ny, nz) => { const e = [0, 0, 0]; return point(x, y, z, nx, ny, nz, false, e); },
    paint(g) { // Kalıcı bellek (CLI): aynı oda ve aynı köşeler için ışık yeniden hesaplanmaz.
      const sig = SIG, A = g.attributes;
      if (!sig) return this.compute(g);
      const [e] = cachedArrays(`bake:${sig}:${digest(A.position.array)}:${digest(A.normal.array)}:${digest(g.userData.fine)}`, () => { this.compute(g); return [Float32Array.from(A.aIrr.array)]; });
      A.aIrr.array.set(e); A.aIrr.needsUpdate = true; },
    compute(g) { const P = g.attributes.position.array, N = g.attributes.normal.array, E = g.attributes.aIrr.array, F = g.userData.fine, e = [0, 0, 0], memo = new Map(); // aynı yerdeki köşeler bir kez hesaplanır
      for (let i = 0, v = 0; i < P.length; i += 3, v++) { const f = F?.[v], k = f ? null : `${Math.round(P[i] * 200)},${Math.round(P[i + 1] * 200)},${Math.round(P[i + 2] * 200)},${Math.round(N[i] * 6)},${Math.round(N[i + 1] * 6)},${Math.round(N[i + 2] * 6)}`, was = k && memo.get(k); if (was != null) { E[i] = E[was]; E[i + 1] = E[was + 1]; E[i + 2] = E[was + 2]; continue; } point(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2], f, e); E[i] = e[0]; E[i + 1] = e[1]; E[i + 2] = e[2]; if (k) memo.set(k, i); }
      g.attributes.aIrr.needsUpdate = true; },
    stats: { boxes: boxes.length, probes: NP, hits },
  };
}
