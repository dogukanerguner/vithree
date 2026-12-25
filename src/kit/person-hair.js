// İnsan oyuncunun saçı: kafa derisinden çıkan, taranmış yönde akan yüzlerce yassı tutam. Tutamın yolu kurulumda bir kez çizilir
// (başın ve omuzların dışından dolaşır); uzun saçın alt kısmı her karede göğsü izler ve gecikmeyle savrulur (pozdan, kapalı biçimli).
// Birim: baş boyu, başlangıç başın ortası (person-head.js ile aynı).
import * as THREE from 'three';
import { clamp, lerp, ss, grad, norm, cross, dot, add, sub, mix3 } from './person-sdf.js';
import { HAIRLINE } from './person-head.js';

// len: tutam boyu, off: baştan uzaklık, part: ayrım yeri (x), bangs: kâkül, tie: toplandığı yer, wave: dalga, n: tutam sayısı, w: tutam eni.
const S = {
  bald: null, buzz: null,
  short: { len: 0.30, off: 0.050, part: 0.10, n: 330, w: 0.062, up: 0.55, side: 0.45 },
  crop: { len: 0.20, off: 0.034, part: 0, n: 360, w: 0.050, fwd: 1, side: 0.5 },
  spiky: { len: 0.24, off: 0.05, part: 0, n: 300, w: 0.055, up: 1.7, side: 0.6 },
  bob: { len: 0.86, off: 0.070, part: 0.09, n: 330, w: 0.085, bangs: 0.55, stop: -0.44, inward: 1 },
  long: { len: 1.75, off: 0.066, part: 0.08, n: 340, w: 0.092, hang: 1, wave: 0.012 },
  wavy: { len: 1.55, off: 0.085, part: 0.10, n: 320, w: 0.095, hang: 1, wave: 0.042 },
  ponytail: { len: 1.1, off: 0.034, part: null, n: 330, w: 0.075, tie: [0, 0.20, -0.52], tail: 1.05 },
  bun: { len: 1.1, off: 0.034, part: null, n: 330, w: 0.075, tie: [0, 0.34, -0.47], bun: 0.15 },
  braids: { len: 1.1, off: 0.036, part: 0, n: 340, w: 0.075, tie: [0.300, -0.33, -0.10], braid: 1, bangs: 0.35 },
  braid: { len: 1.1, off: 0.036, part: 0.08, n: 340, w: 0.075, tie: [0, -0.30, -0.40], braid: 1 },
  curly: { len: 0.62, off: 0.10, part: 0.0, mix: 1, n: 420, w: 0.052, curl: 0.040, stop: -0.40, vol: 1 },
  afro: { len: 0.50, off: 0.17, part: 0, mix: 1, n: 620, w: 0.046, curl: 0.036, stop: -0.22, vol: 1.6 },
};
export const HAIR_STYLES = Object.keys(S);
const edge = (x, z) => { const a = Math.atan2(Math.abs(x), z + 0.05) * 2.2281692, i = clamp(Math.floor(a), 0, 6), t = a - i; return lerp(HAIRLINE[i], HAIRLINE[i + 1], t * t * (3 - 2 * t)); };

/**
 * Saçı kurar. o: { style, length (0–2 çarpan), field(x, y, z): baş + omuz + giysi alanı, scalpAt(az, el), rnd(a, b), hatY: şapka kenarı (altı sıkışır), side: +1/−1 ayrım yönü }.
 * Döner: { geometry, update(neckXf, sway) | null (sabit saç), ties: [[nokta, yarıçap]] } ya da null (kel, sıfır numara).
 */
export function createHair(o) {
  if (!S[o.style]) return null; const fine = o.lod === 'low' || S[o.style].curl ? 1 : 1.75, P = { ...S[o.style], n: Math.round(S[o.style].n * fine), w: S[o.style].w * fine ** -0.72 }; // sık ve ince tutam: yakından bakınca kütle değil saç görünür
  const { field: f, rnd, hat = null } = o, L = clamp(o.length ?? 1, 0.4, 1.8), sd = o.side ?? 1, locks = [], g = [0, 0, 0], ties = [], part = (P.part ?? 0) * sd, noBang = o.bangs === false;
  const outTo = (p, off, max = 1e9) => { for (let q = 0; q < 3; q++) { const d = f(p[0], p[1], p[2]), m = d < off ? off - d : d > max ? max - d : 0; if (Math.abs(m) < 1e-4) break; grad(f, p[0], p[1], p[2], 0.006, g); p = add(p, g, m); } return p; };
  const nrm = (p) => { grad(f, p[0], p[1], p[2], 0.012, g); return [g[0], g[1], g[2]]; };
  const lock = (pts, w, t, o2 = {}) => { if (pts.length > 2) locks.push({ pts, w, t, rnd: rnd(0, 1), ...o2 }); };
  const tieAt = P.tie && (P.tie[0] ? [1, -1].map((s) => [P.tie[0] * s, P.tie[1], P.tie[2]]) : [[P.tie[0], hat ? Math.min(P.tie[1], hat - 0.20) : P.tie[1], P.tie[2]]]);
  if (tieAt) tieAt.forEach((T, i) => { tieAt[i] = outTo(T, 0.03, 0.05); });

  // ── Baştaki tutamlar ──
  const GA = Math.PI * (3 - Math.sqrt(5)); let made = 0;
  for (let i = 0; made < P.n && i < P.n * 3; i++) {
    const v = 1 - (i + 0.5) / (P.n * 1.62) * 1.62, el = Math.asin(clamp(v * 1.0, -0.98, 0.999)), az = i * GA + rnd(-0.1, 0.1), r = o.scalpAt(((az + Math.PI) % (2 * Math.PI)) - Math.PI, el);
    if (r[1] < edge(r[0], r[2]) + 0.012 || r[1] < -0.30) continue;
    made++;
    const high = clamp((r[1] - 0.05) / 0.42), layer = P.off * (0.35 + 0.75 * high) + rnd(0, 0.016), front = r[2] > 0.12 && r[1] > 0.12, bang = P.bangs && !noBang && front && Math.abs(r[0]) < 0.24 && rnd(0, 1) < P.bangs * 1.5;
    const T = tieAt && !bang ? tieAt[tieAt.length > 1 ? (r[0] > part ? 0 : 1) : 0] : null, len = (bang ? 0.34 + 0.12 * rnd(0, 1) : P.len * (T ? 1 : L) * rnd(0.86, 1.08)), N = P.curl ? (o.lod === 'low' ? 26 : 38) : P.hang ? 20 : 13, st = len / N, s = P.mix && high > 0.7 ? (rnd(0, 1) < 0.5 ? 1 : -1) : r[0] >= part ? 1 : -1;
    let p = r, dir = null; const pts = [r], ph = rnd(0, 6.28), fan = P.hang && !bang ? rnd(-0.26, 0.22) : 0, cr = P.curl ? P.curl * rnd(0.75, 1.3) : 0;
    for (let k = 1; k <= N; k++) {
      const t = k / N, n = nrm(p); let d;
      if (T) { d = sub(T, p); if (Math.hypot(...d) < st * 1.2) { pts.push(T); break; } d = norm(d); }
      else if (P.round) d = norm(add(n, [rnd(-0.2, 0.2), rnd(-0.2, 0.2), rnd(-0.2, 0.2)]));
      else {
        d = [s * lerp(1.1, 0.35, ss(0, 0.35, Math.abs(p[0] - part))) * ss(-0.42, -0.20, p[1]) * lerp(1, 0.18, ss(0.02, -0.18, p[2])), -0.9, -0.12 * ss(-0.42, -0.2, p[1])];
        if (P.hang && n[1] > 0.25 && p[1] < -0.35) { const k3 = ss(0.25, 0.6, n[1]); d = mix3(d, [-0.35 * Math.sign(p[0]), -0.5, (r[2] > 0.10 ? 1 : -1) * 2.0], k3); dir = null; } // omza değen saç öne ya da arkaya düşer
        if (fan && p[1] < -0.30) d[0] -= fan * Math.sign(p[0]) * ss(-0.30, -0.45, p[1]); // aşağıda yelpaze gibi açılır, tek tele toplanmaz
        if (P.up) d = front || high > 0.4 ? [s * 0.55 * P.side + 0.4 * sd, 0.1 + 0.55 * P.up * (1 - t), front ? 0.35 - 1.2 * t : -0.8] : [s * 0.1, -0.75, -0.55 * (p[2] > 0 ? 1 : 0.3)];
        else if (P.fwd) d = high > 0.35 || front ? [0.25 * s * ss(0, 0.14, Math.abs(p[0] - part)), -0.12, 1] : [0, -0.8, 0.3];
        if (bang) d = [0.55 * (r[0] - part > 0 ? 1 : -1) + 0.3 * sd, -1, 0.25];
        const fa = Math.abs(Math.atan2(p[0], p[2] + 0.02)); // yüzün önüne düşen saç yana süzülür
        if (!bang && p[2] > 0 && p[1] < 0.31) { const k2 = ss(1.30, 0.85, fa) * ss(-0.52, -0.36, p[1]); d[0] += s * 2.4 * k2; d[2] -= 0.9 * k2; d[1] *= 1 - 0.5 * k2; }
        if (P.inward && p[1] < -0.26) { d[0] -= s * 0.35; d[2] += p[2] < 0 ? 0.3 : -0.1; }
        d = norm(d);
      }
      if (!P.round) { d = norm(add(d, n, -dot(d, n) * (P.up && !T ? 0.55 : 0.92))); if (dir) d = norm(mix3(dir, d, P.hang ? 0.42 : 0.55)); }
      dir = d; p = add(p, d, st);
      const cap = hat != null && p[1] > hat - 0.03, off = Math.max(0.010, cap ? 0.011 : bang ? 0.030 * ss(0, 0.5, t) + 0.012 : layer * ss(0, P.round ? 0.9 : 0.28, t) * (P.up ? 0.6 + 0.5 * t : 1) * (T ? 0.8 + 0.4 * Math.sin(Math.PI * t) : 1));
      p = P.round && !cap ? p : outTo(p, off, cap ? 0.018 : P.hang ? lerp(off + 0.02, 0.6, ss(-0.12, -0.40, p[1])) : off + (P.up ? 0.05 : 0.018));
      if (P.stop && p[1] < P.stop - 0.05 * rnd(0, 1) * 1 + (1 - L) * 0.4) { pts.push(p); break; }
      let q = p; if (P.wave && !cap) { const a = ph * 0.15 + p[1] * 17; const b = cross(d, n); q = add(q, b, P.wave * Math.sin(a) * ss(0.2, 0.6, t)); q = add(q, n, P.wave * 0.5 * (1 + Math.cos(a)) * ss(0.2, 0.6, t)); }
      if (cr && !cap) { const a = ph + k * 32.5 / N, b = cross(d, n), rr = cr * ss(0, 0.25, t); q = add(add(q, b, rr * Math.cos(a)), n, rr * (0.8 + Math.sin(a))); }
      pts.push(q);
    }
    if (P.hang && !bang) for (let q = 0; q < 5; q++) for (let k = 2; k < pts.length; k++) { const y = ss(-0.15, -0.40, pts[k][1]); if (y > 0) { const a = pts[k - 1], b = pts[Math.min(k + 1, pts.length - 1)]; pts[k] = outTo(mix3(pts[k], mix3(a, b, 0.5), (k === pts.length - 1 ? 0 : 0.6) * y), 0.012); } } // omza değince dirsek yapmaz
    lock(pts, P.w * rnd(0.75, 1.25) * (bang ? 0.8 : P.hang ? 1.15 : 1), P.w * (P.hang && !bang ? 0.18 : 0.26), { tip: T ? 0.5 : P.curl ? 0.45 : P.hang && !bang ? 0.10 : 0.08, over: high, root: !!T, hem: P.hang && !bang });
  }
  // Uzun saç bir hizada kesilir: boyları farklı yerden başlayan tutamların uçları tek tek sarkmaz. Hiza, dört bölgede (sağ/sol, ön/arka) uçların ortasıdır.
  if (P.hang) {
    const key = (l) => { const e = l.pts[l.pts.length - 1]; return (e[0] > 0 ? 1 : 0) + (e[2] > 0 ? 2 : 0); }, by = [[], [], [], []]; for (const l of locks) if (l.hem) by[key(l)].push(l.pts[l.pts.length - 1][1]);
    const hems = by.map((a) => a.sort((x, y) => x - y)[Math.floor(a.length * 0.30)]);
    for (const l of locks) if (l.hem) {
      const h = hems[key(l)] - 0.13 * (l.rnd - 0.35), i = l.pts.findIndex((p, k) => k > 2 && p[1] < h); if (i < 0) continue;
      const a = l.pts[i - 1], b = l.pts[i]; l.pts = [...l.pts.slice(0, i), mix3(a, b, clamp((a[1] - h) / Math.max(1e-6, a[1] - b[1]), 0.15, 1))];
    }
  }
  // Ayrım çizgisi ve tepe: iki yana dökülen kısa kökler, altından kafa derisi görünmez.
  if (P.part != null && !P.up && !P.fwd && !P.curl) for (let i = 0; i < 60; i++) {
    const e0 = lerp(Math.asin(clamp((edge(part, 0.34) + 0.004 - 0.118) / 0.385, 0, 0.64)), 2.05, (i + 0.5) / 60), s = i % 2 ? 1 : -1, x0 = part + s * 0.006, az = e0 < Math.PI / 2 ? 0 : Math.PI, el = e0 < Math.PI / 2 ? e0 : Math.PI - e0, b = o.scalpAt(az, el), T = tieAt ? tieAt[tieAt.length > 1 ? (s > 0 ? 0 : 1) : 0] : null; let p = outTo([x0, b[1] + 0.02, b[2]], 0, 0.002), dir = null; const pts = [p], N = 8;
    for (let k = 1; k <= N; k++) { const n = nrm(p); let d = T ? mix3([s, 0, -0.25], norm(sub(T, p)), k / N) : [s, -0.2, -0.12]; d = norm(add(d, n, -dot(d, n))); if (dir) d = norm(mix3(dir, d, 0.6)); dir = d; p = outTo(add(p, d, 0.032), hat != null && p[1] > hat - 0.03 ? 0.010 : 0.006 + P.off * 0.8 * ss(0, 0.7, k / N), 0.06); pts.push(p); }
    lock(pts, P.w * 0.95, P.w * 0.22, { tip: 0.3, over: 0.8 });
  }
  // Saç çizgisinin ön sırası: alın ile saç arasında çıplak yer kalmaz.
  if (!P.round) for (let i = 0; i < 90; i++) {
    const az = lerp(-1.25, 1.25, i / 89) + rnd(-0.012, 0.012), sn = Math.sin(az), h = edge(sn * 0.3, Math.cos(az) * 0.34) + 0.016 - (P.part != null && !P.up ? 0.020 * ss(0.12, 0.03, Math.abs(sn * 0.3 - part)) : 0), r0 = o.scalpAt(az, Math.asin(clamp((h - 0.118) / 0.385, -0.9, 0.95))), s = r0[0] >= part ? 1 : -1, T = tieAt ? tieAt[tieAt.length > 1 ? (s > 0 ? 0 : 1) : 0] : null; let p = r0, dir = null; const pts = [p], N = 9, st = (P.up || P.fwd ? 0.20 : 0.42) / N;
    for (let k = 1; k <= N; k++) { const n = nrm(p); let d = T ? norm(sub(T, p)) : P.up ? [0.25 * sd + 0.2 * s, 0.9, -0.7] : P.fwd ? [0.2 * s, 0.5, -0.8] : mix3([s * 0.22, 0.6, -0.9], [s * 1.0, -0.25 - 0.5 * k / N, -0.75], ss(0.01, 0.12, Math.abs(p[0] - part))); d = norm(add(d, n, -dot(d, n))); if (dir) d = norm(mix3(dir, d, 0.6)); dir = d; p = outTo(add(p, d, st), hat != null && p[1] > hat - 0.03 ? 0.010 : 0.012 + 0.030 * (k / N), 0.05); pts.push(p); }
    lock(pts, P.w * 0.72, P.w * 0.18, { tip: 0.3, over: 0.7, root: P.part == null || Math.abs(r0[0] - part) > 0.05 });
  }
  // Ense ve şakaklardaki ince teller: saç çizgisi yumuşar.
  if (!P.round && !P.curl) for (let i = 0; i < 46; i++) { const az = lerp(-2.4, 2.4, i / 45) + rnd(-0.04, 0.04), h = edge(Math.sin(az) * 0.3, Math.cos(az) * 0.3), r = o.scalpAt(az, Math.asin(clamp((h - 0.10) / 0.40, -0.9, 0.9))), to = T0(az); let p = r; const pts = [p]; for (let k = 1; k < 6; k++) { p = outTo(add(p, to, 0.028), 0.007, 0.012); pts.push(p); } lock(pts, 0.016, 0.006, { tip: 0.05, over: 0 }); }
  function T0(az) { return P.up || P.fwd ? norm([0.1 * Math.sin(az), P.up && Math.cos(az) > 0.6 ? 0.6 : -0.6, -0.3]) : norm([Math.sin(az) * 0.5, tieAt ? 0.1 : -0.5, -0.8]); }

  // ── Toplanan saç: at kuyruğu, topuz, örgü ──
  if (P.tail) for (const T of tieAt) {
    ties.push([T, 0.048, norm([0, 0.35, -1])]);
    for (let i = 0; i < 64; i++) { const a = i * GA, q = Math.sqrt((i + 0.5) / 64), rx = Math.cos(a) * q, ry = Math.sin(a) * q; let p = add(T, [rx * 0.030, ry * 0.030, 0]); const pts = [p], len = P.tail * L * rnd(0.86, 1.06), N = 16; for (let k = 1; k <= N; k++) { const t = k / N, fat = 0.030 + 0.105 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.82)) ; p = [T[0] + rx * fat + 0.02 * Math.sin(t * 5 + 1), T[1] + 0.12 * Math.sin(Math.PI * Math.min(1, t * 2.2)) * (t < 0.45 ? 1 : 0.0) + (t < 0.45 ? 0 : 0) - len * Math.max(0, t - 0.10) ** 1.15 * 1.05 + ry * fat * (1 - t) * 0.8, T[2] - 0.17 * Math.sin(Math.PI * 0.5 * Math.min(1, t * 3)) + ry * fat * t * 0.7]; pts.push(outTo(p, 0.022 + 0.02 * q)); } lock(pts, 0.066 * rnd(0.8, 1.2), 0.020, { tip: 0.06, over: q }); }
  }
  if (P.bun) for (const T of tieAt) {
    const n0 = norm([T[0], T[1] - 0.05, T[2]]), c = add(T, n0, P.bun * 0.72), U = norm(cross([1, 0, 0], n0)), V = cross(n0, U); ties.push([T, 0.075, n0]);
    for (let i = 0; i < 46; i++) { const a0 = (i / 46) * 6.283 * 1, tl = (i % 5) / 5, pts = []; for (let k = 0; k <= 14; k++) { const t = k / 14, a = a0 + t * 2.6, lat = lerp(-0.9, 1.25, t * 0.75 + tl * 0.25), rr = P.bun * Math.cos(lat) * (1 + 0.05 * Math.sin(a * 3 + i)); pts.push(add(add(add(c, U, Math.cos(a) * rr), V, Math.sin(a) * rr), n0, P.bun * 0.86 * Math.sin(lat))); } lock(pts, 0.070, 0.024, { tip: 0.5, over: 1, c }); }
  }
  if (P.braid) for (const T of tieAt) {
    const s = Math.sign(T[0]), len = 1.02 * L, N = 46, path = []; let p = T, d = norm([s * 0.35, -1, s ? 0.45 : -0.35]);
    for (let k = 0; k <= N; k++) { path.push(p); d = norm(mix3(d, [s * 0.02, -1, s ? 0.16 : 0], 0.16)); p = outTo(add(p, d, len / N), 0.074, s ? 0.10 : 0.12); }
    for (let q = 0; q < 2; q++) for (let k = 1; k < N; k++) path[k] = mix3(path[k], mix3(path[k - 1], path[k + 1], 0.5), 0.6);
    const fr = (k) => { const a = path[Math.max(0, k - 1)], b = path[Math.min(N, k + 1)], t = norm(sub(b, a)), n = nrm(path[k]), z = norm(add(n, t, -dot(n, t))); return [cross(t, z), z]; };
    ties.push([T, 0.040, d]);
    for (let j = 0; j < 3; j++) for (const [oa, ob, ww] of [[0, 0, 0.062], [0.016, 0.008, 0.040], [-0.016, 0.008, 0.040]]) { const pts = []; for (let k = 0; k <= N * 0.90; k++) { const t = k / N, a = k * 0.62 + j * 2.0944, [X, Z] = fr(k), k0 = lerp(1, 0.62, t) * ss(-0.02, 0.05, t); pts.push(add(add(path[k], X, 0.043 * Math.sin(a) * k0 + oa), Z, 0.023 * Math.sin(2 * a) * k0 + ob)); } lock(pts, ww * 1.12, 0.036, { tip: 0.55, over: 0.6, round: 1 }); }
    const e = path[Math.round(N * 0.90)]; ties.push([e, 0.034, [0, 1, 0]]);
    for (let i = 0; i < 12; i++) { const a = i * GA, pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push(add(e, [Math.cos(a) * 0.030 * Math.sin(Math.PI * (0.2 + 0.7 * t)), -0.13 * t, Math.sin(a) * 0.026 * Math.sin(Math.PI * (0.2 + 0.7 * t))])); } lock(pts, 0.036, 0.014, { tip: 0.08, over: 0.6 }); }
  }

  // ── Geometri: tutam başına yassı boru (6 kenar) ──
  const RING = 6; let nv = 0, ni = 0; for (const l of locks) { nv += l.pts.length * RING; ni += (l.pts.length - 1) * RING * 6; }
  const rest = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tan = new Float32Array(nv * 3), aS = new Float32Array(nv * 4), hang = new Float32Array(nv), index = new Uint32Array(ni); let v = 0, q = 0, dynamic = false;
  for (const l of locks) {
    const M = l.pts.length - 1; let Np = null;
    for (let k = 0; k <= M; k++) {
      const p = l.pts[k], a = l.pts[Math.max(0, k - 1)], b = l.pts[Math.min(M, k + 1)], T = norm(sub(b, a)), t = k / M; let n = l.c ? norm(sub(p, l.c)) : nrm(p); n = norm(add(n, T, -dot(n, T))); if (Np && dot(n, Np) < 0.2) n = norm(add(mix3(n, Np, 0.7), T, -dot(mix3(n, Np, 0.7), T))); Np = n;
      const X = cross(T, n), w = l.w * 0.5 * (l.root ? 0.06 + 0.94 * ss(0, 0.24, t) : ss(-0.12, 0.10, t)) * lerp(1, l.tip, l.hem ? ss(0.72, 1, t) ** 1.6 : ss(0.35, 1, t) ** 1.3), th = l.t * 0.5 * ss(-0.15, 0.12, t) * lerp(1, Math.max(0.25, l.tip), t * t), h = ss(-0.34, -0.80, p[1]); if (h > 0.02) dynamic = true;
      for (let c = 0; c < RING; c++) { const an = (c / RING) * 6.2831853, ca = Math.cos(an), sa = Math.sin(an), pp = add(add(p, X, ca * w), n, sa * th - (l.round ? 0 : ca * ca * w * 0.16)), nn = norm(add(add([0, 0, 0], X, ca * (l.round ? 0.8 : 0.42)), n, sa * 0.8 + (l.round ? 0.15 : 0.55))); rest.set(pp, v * 3); nor.set(nn, v * 3); tan.set(T, v * 3); aS.set([c / RING * 2 > 1 ? 2 - c / RING * 2 : c / RING * 2, t * (P.tail || P.braid ? 1 : P.hang ? 0.75 : 0.6), l.rnd, clamp(0.42 + 0.40 * (l.over ?? 0.5) + 0.45 * t + (sa > 0 ? 0.12 : -0.3))], v * 4); hang[v] = h; v++; }
      if (k < M) for (let c = 0; c < RING; c++) { const a0 = v - RING + c, a1 = v - RING + ((c + 1) % RING), b0 = a0 + RING, b1 = a1 + RING; index.set([a0, a1, b0, a1, b1, b0], q); q += 6; }
    }
  }
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(rest), att = (a, n) => new THREE.BufferAttribute(a, n);
  // Seyrek dizin: aynı köşelerden her ikinci halka ve üç kenar. Gölge geçişi ve uzak çekimler bunu çizer (üçgenlerin beşte biri).
  const low = []; { let v0 = 0; for (const l of locks) { const M = l.pts.length - 1; for (let k = 0; k < M; k += 2) { const e = Math.min(M, k + 2), a0 = v0 + k * RING, b0 = v0 + e * RING; for (let c = 0; c < RING; c += 2) { const d = (c + 2) % RING; low.push(a0 + c, a0 + d, b0 + c, a0 + d, b0 + d, b0 + c); } } v0 += (M + 1) * RING; } }
  const all = new Uint32Array(ni + low.length); all.set(index); all.set(low, ni);
  geo.setAttribute('position', att(pos, 3)); geo.setAttribute('normal', att(nor, 3)); geo.setAttribute('aTan', att(tan, 3)); geo.setAttribute('aS', att(aS, 4)); geo.setIndex(att(all, 1)); geo.setDrawRange(0, ni);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.3, 0), 1.7);
  if (dynamic) { geo.setAttribute('aRest', att(rest, 3)); geo.setAttribute('aHang', att(hang, 1)); } // sarkan uçlar gölgelendiricide (person-pose.js → pHair)
  const dyn = []; for (let i = 0; i < nv; i++) if (hang[i] > 0.01) dyn.push(i);
  const tieMeshes = ties.map(([p, r, n]) => ({ p, r, n, h: ss(-0.34, -0.80, p[1]) }));
  /** neckXf: baş uzayındaki noktanın göğsü izleyen yeri; sway: [yana, yukarı, öne] savrulma (baş birimi, baş uzayında). */
  const at = (x, y, z, h, neckXf, sway) => { const c = neckXf(x, y, z), k = h * clamp((-0.3 - y) / 0.9, 0, 1.4), fz = sway[2] * (z < 0 && sway[2] > 0 ? 0.35 : z > 0 && sway[2] < 0 ? 0.35 : 1); return [lerp(x, c[0], h) + sway[0] * k, lerp(y, c[1], h) + sway[1] * k, lerp(z, c[2], h) + fz * k]; };
  return {
    geometry: geo, ties: tieMeshes, at, ranges: { full: [0, ni], low: [ni, low.length] },
    dynamic, bake: dynamic ? (neckXf, sway) => { for (const i of dyn) { const j = i * 3, r = at(rest[j], rest[j + 1], rest[j + 2], hang[i], neckXf, sway); pos[j] = r[0]; pos[j + 1] = r[1]; pos[j + 2] = r[2]; } geo.attributes.position.needsUpdate = true; } : null,
  };
}
