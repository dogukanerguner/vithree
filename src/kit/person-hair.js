// İnsan oyuncunun saçı: kafa derisinden çıkan, taranmış yönde akan binlerce ince şerit. Şeridin yolu kurulumda bir kez çizilir:
// tarama alanı (ayrım çizgisi, tepe, toka) yönü verir, yerçekimi aşağı çeker, başın ve omuzların dışında kalır; komşu şeritler öbek öbek toplanır.
// Uçlar gölgelendiricide göğsü izler ve gecikmeyle savrulur (pozdan, kapalı biçimli: person-pose.js → pHair).
// Birim: baş boyu, başlangıç başın ortası (person-head.js ile aynı).
import * as THREE from 'three';
import { clamp, lerp, ss, norm, cross, dot, add, sub, mix3 } from './person-sdf.js';
import { HAIRLINE } from './person-head.js';

// n: şerit sayısı, w: şerit eni, off: kütlenin baştan uzaklığı, len: boy, seg: boğum, clump: öbeklenme (0–1), guides: öbek sayısı, part: ayrım yeri (x),
// hem: uçların kesildiği yükseklik [ön, arka], bangs: kâkül, tie: toplandığı yer, wave / curl: dalga ve bukle yarıçapı, jag: uçların düzensizliği.
const FALL = { flow: 'fall', clump: 0.42, guides: 150 }, SHORT = { flow: 'crown', seg: 8 }, TIED = { flow: 'tie', len: 1.3, n: 1500, w: 0.022, off: 0.030, seg: 13, clump: 0.25, guides: 120 };
const S = {
  bald: null, buzz: null,
  short: { ...SHORT, len: 0.27, off: 0.040, n: 1150, w: 0.026, clump: 0.42, guides: 130, sweep: 1, lift: 0.040, taper: 0.42 },
  crop: { ...SHORT, len: 0.17, off: 0.030, n: 1350, w: 0.022, clump: 0.34, guides: 170, fwd: 1, lift: 0.012, taper: 0.45 },
  spiky: { ...SHORT, len: 0.16, off: 0.032, n: 1250, w: 0.024, clump: 0.80, guides: 110, spike: 1, taper: 0.55 },
  bob: { ...FALL, len: 1.15, off: 0.074, part: 0.09, n: 1200, w: 0.030, seg: 16, hem: [-0.40, -0.36], jag: 0.035, bangs: 1, inward: 1 },
  long: { ...FALL, len: 2.2, off: 0.066, part: 0.07, n: 1150, w: 0.034, seg: 24, hem: [-1.02, -1.18], jag: 0.13, hang: 1 },
  wavy: { ...FALL, len: 2.2, off: 0.088, part: 0.09, n: 1050, w: 0.034, seg: 32, hem: [-0.86, -0.98], jag: 0.12, hang: 1, wave: 0.030, clump: 0.62, guides: 90 },
  ponytail: { ...TIED, tie: [0, 0.20, -0.52], tail: 1 },
  bun: { ...TIED, tie: [0, 0.34, -0.47], bun: 0.15 },
  braids: { ...TIED, part: 0, tie: [0.300, -0.33, -0.10], braid: 1, bangs: 0.4, off: 0.036 },
  braid: { ...TIED, part: 0.08, tie: [0, -0.30, -0.40], braid: 1, off: 0.036, wisps: 1 },
  curly: { ...FALL, len: 1.0, off: 0.115, part: 0, n: 580, w: 0.0265, seg: 76, hem: [-0.31, -0.44], jag: 0.16, curl: 0.024, clump: 0.0, soft: 1 },
  afro: { flow: 'round', n: 1500, w: 0.025, off: 0.20, seg: 18, curl: 0.017 },
};
export const HAIR_STYLES = Object.keys(S);
const FRINGE = { ...SHORT, len: 0.12, off: 0.020, n: 2300, w: 0.014, clump: 0.15, guides: 120, below: 0.17, taper: 0.5 }; // yaşlı kelin yan ve arka saçı: kendi seçer, senaryoda yazılmaz
const GA = Math.PI * (3 - Math.sqrt(5)), UPV = [0, 1, 0], FIBRE = 0.0042; // bir lifin kapladığı en (baş boyu): 4K yakın çekimde iki üç piksel
export const hairEdge = (line, x, z) => { const a = Math.atan2(Math.abs(x), z + 0.05) * 2.2281692, i = clamp(Math.floor(a), 0, 6), t = a - i; return lerp(line[i], line[i + 1], t * t * (3 - 2 * t)); };

/** Alanın tembel ızgarası: düğüm ilk soruluşta hesaplanır, arası doğrusal harmanlanır. Binlerce şerit aynı yüzeyi sorar. */
function gridOf(f, cell = 0.028) {
  const X0 = -0.9, Y0 = -2.0, Z0 = -0.9, NX = Math.ceil(1.8 / cell) + 2, NY = Math.ceil(2.9 / cell) + 2, NZ = NX, D = new Float32Array(NX * NY * NZ).fill(NaN), out = [0, 0, 0, 0];
  const at = (i, j, k) => { const o = i + NX * (j + NY * k), v = D[o]; return v === v ? v : (D[o] = f(X0 + i * cell, Y0 + j * cell, Z0 + k * cell)); };
  return (p) => { // [yön x, y, z, uzaklık]
    const x = clamp((p[0] - X0) / cell, 0, NX - 2), y = clamp((p[1] - Y0) / cell, 0, NY - 2), z = clamp((p[2] - Z0) / cell, 0, NZ - 2), i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
    const c000 = at(i, j, k), c100 = at(i + 1, j, k), c010 = at(i, j + 1, k), c110 = at(i + 1, j + 1, k), c001 = at(i, j, k + 1), c101 = at(i + 1, j, k + 1), c011 = at(i, j + 1, k + 1), c111 = at(i + 1, j + 1, k + 1);
    const y0 = lerp(lerp(c000, c100, a), lerp(c010, c110, a), b), y1 = lerp(lerp(c001, c101, a), lerp(c011, c111, a), b);
    const gx = lerp(lerp(c100 - c000, c110 - c010, b), lerp(c101 - c001, c111 - c011, b), c), gy = lerp(lerp(c010 - c000, c110 - c100, a), lerp(c011 - c001, c111 - c101, a), c), gz = y1 - y0, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l; out[3] = lerp(y0, y1, c); return out;
  };
}

/**
 * Saçı kurar. o: { style, length (0–2 çarpan), field(x, y, z): baş + omuz + giysi alanı, scalpAt(az, el), rnd(a, b), hat: şapka kenarı (altı sıkışır), side: +1/−1 ayrım yönü,
 *   line: saç çizgisi, thin: seyrelme (0–1), ear: [x, y, z] kulağın yeri }.
 * Döner: { geometry, ranges, dynamic, bake, ties: [{ p, r, n, h, free }] } ya da null (kel, sıfır numara).
 */
/**
 * Baştaki aksesuarın saçı bastırdığı yollar: gözlük sapı ve kulaklık bandı (person-wear.js → buildHeadWear ile aynı ölçüler).
 * list: aksesuar adları, F: yüz ölçüleri (eyeX, eyeY, eyeZ, eyeR, eyeW). Dönen: [{ pts, r }] baş uzayında; createHair'e `press` olarak verilir.
 */
export function hairPress(list = [], F = null) {
  const out = [];
  if (F && list.includes('glasses')) { const r = F.eyeW * 1.22, x = F.eyeX + 0.006, z = F.eyeZ + F.eyeR + 0.052, y = F.eyeY - 0.006, ox = x + r * 1.10, oz = z - 0.55 * (ox - 0.10) ** 2 * 3.2; for (const s of [1, -1]) out.push({ pts: [[s * (ox + 0.045), y + 0.024, oz - 0.05], [s * 0.362, y + 0.020, 0.04], [s * 0.372, y + 0.008, -0.06], [s * 0.352, y - 0.06, -0.125]], r: 0.030 }); }
  if (list.includes('headphones')) { const pts = []; for (let i = 0; i <= 16; i++) { const t = (i / 16) * Math.PI; pts.push([Math.cos(t) * 0.425, 0.02 + Math.sin(t) * 0.56, -0.05]); } out.push({ pts, r: 0.085, band: true }); }
  return out.length ? out : null;
}
export function createHair(o) {
  const base = o.style === 'fringe' ? FRINGE : S[o.style]; if (!base) return null;
  const { rnd, hat = null, line = HAIRLINE, thin = 0 } = o, low = o.lod === 'low', P = { ...base }, L = clamp(o.length ?? 1, 0.4, 1.8), sd = o.side ?? 1, part = (P.part ?? 0) * sd, cov = low ? 0.5 : 1;
  P.n = Math.round(P.n * cov * (1 - 0.35 * thin)); P.w *= low ? 1.7 : 1; if (low) P.seg = Math.max(6, Math.round(P.seg * (P.curl ? 0.8 : 0.7)));
  const bangs = o.bangs === false ? 0 : o.bangs === true ? Math.max(1, P.bangs ?? 0) : P.bangs ?? 0, edge = (x, z) => hairEdge(line, x, z);
  // Kulağı örten saç kulağın dışından geçer.
  const E = o.ear, covers = P.flow === 'fall' || P.braid, f = E && covers ? (x, y, z) => { const a = (Math.abs(x) - E[0]) / 0.045, b = (y - E[1]) / 0.105, c = (z - E[2]) / 0.075, r = Math.sqrt(a * a + b * b + c * c), d = (r - 1) * 0.055, q = o.field(x, y, z), h = Math.max(0.05 - Math.abs(q - d), 0) / 0.05; return Math.min(q, d) - h * h * 0.0125; } : o.field, G = gridOf(f);
  const locks = [], ties = [], outTo = (p, off, max = 1e9) => { for (let q = 0; q < 3; q++) { const g = G(p), d = g[3], m = d < off ? off - d : d > max ? max - d : 0; if (Math.abs(m) < 5e-4) break; p = [p[0] + g[0] * m, p[1] + g[1] * m, p[2] + g[2] * m]; } return p; };
  const nrm = (p) => { const g = G(p); return [g[0], g[1], g[2]]; };
  /** Kütlenin yumuşak yönü: başı ve boynu saran kapsülün normali. Parlama tutamdan tutama ve omuzda kırılmaz. */
  const mass = (p) => norm([p[0], Math.max(0, p[1] - 0.10), p[2] + 0.06]);
  const tieAt = P.tie && (P.tie[0] ? [1, -1].map((s) => [P.tie[0] * s, P.tie[1], P.tie[2]]) : [[0, hat != null ? Math.min(P.tie[1], hat - 0.20) : P.tie[1], P.tie[2]]]);
  if (tieAt) tieAt.forEach((T, i) => { tieAt[i] = outTo(T, 0.03, 0.05); });
  const sideOf = (x) => (x >= part ? 1 : -1), capped = (p) => hat != null && p[1] > hat - 0.03;
  // Aksesuarın altında saç bastırılır (şapkanın altındaki gibi): tutamlar gözlük sapını kesmez, dikenler kulaklık bandının içinden geçmez.
  const PRESS = o.press ?? (o.wear ? hairPress(o.wear, o.face) : null), pressDown = (p, keep = 0.014) => { const pk = pressAt(p); if (pk < 0.01) return p; const g = G(p), k = Math.max(0, g[3] - keep) * pk; return k > 0 ? add(p, [g[0], g[1], g[2]], -k) : p; } /* bukleler düz yoldan sonra sarılır: bastırma buklenin kendisine de uygulanır, bant ve sap saçın içinden geçmez */, pressAt = (p) => { if (!PRESS) return 0; let k = 0; for (const c of PRESS) { if (c.band ? Math.abs(p[2] + 0.05) > c.r * 1.8 || p[1] < 0.02 : p[0] * c.pts[0][0] < 0) continue; if (c.band) { k = Math.max(k, 1 - ss(c.r * 0.5, c.r * 1.6, Math.abs(p[2] + 0.05))); continue; } for (let i = 0; i < c.pts.length - 1; i++) { const a = c.pts[i], b = c.pts[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2], t = clamp((px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez), 0, 1), d = Math.hypot(px - ex * t, py - ey * t, pz - ez * t); k = Math.max(k, 1 - ss(c.r, c.r * 2.2, d)); } } return k; };

  // ── Tarama alanları: (yer, yüzey normali, oran, kök) → yön ──
  const C0 = [0.03 * sd, 0.47, -0.17]; // tepe: kısa saç buradan dışa döner
  const FLOW = {
    fall(p, n, t, R) {
      const bk = ss(0.05, -0.30, p[2]), top = ss(0.10, 0.46, p[1]), s = R.s, d = [s * lerp(1.0, 0.16, bk) * top * 1.5, -1, lerp(-0.30, -1.1, bk) * top * 1.3];
      const fa = Math.abs(Math.atan2(p[0], p[2] + 0.02)), k = p[2] > -0.05 && p[1] < 0.34 ? ss(R.frame + 0.30, R.frame - 0.05, fa) * ss(-0.60, -0.40, p[1]) : 0; d[0] += s * 2.2 * k; d[2] -= 1.0 * k; d[1] *= 1 - 0.45 * k; // yüzün önüne düşen saç yana süzülür
      if (p[1] < -0.16) { const nape = ss(-0.10, -0.24, p[2]) * ss(-0.16, -0.32, p[1]); d[0] -= p[0] * 1.6 * nape * (P.hang ? 0.4 : 1); if (P.inward) { d[0] -= s * 0.40 * ss(-0.18, -0.38, p[1]); d[2] += 0.45 * nape; } }
      return d;
    },
    crown(p, n, t, R) {
      const v = sub(p, C0), sw = cross(n, v), rr = Math.hypot(...v), front = ss(0.02, 0.22, R.r[2]) * ss(0.16, 0.34, R.r[1]), dn = ss(0.36, 0.12, p[1]); let d = add(norm(v), sw, 0.9 * ss(0.22, 0.02, rr) * sd); d[1] -= 1.5 * dn; d[2] -= 0.25 * dn * (p[2] > -0.1 ? 1 : 0);
      if (P.sweep) { const q = [sd * 1.0, 0.30 * (1 - t), 0.55 - 1.0 * t]; d = mix3(d, q, 0.85 * front); const mid = ss(0.24, 0.40, R.r[1]) * (1 - front); d[0] += sd * 0.55 * mid; }
      if (P.fwd) d = mix3(d, [0.10 * sd, -0.25, 1], 0.8 * front);
      if (P.spike) { const k = ss(0.02, 0.36, R.r[1]); d = mix3(d, add(add([n[0] * 0.75, n[1] * 0.75 + 0.35, n[2] * 0.75 + 0.30 * front], norm(v), 0.75), R.j, 0.32), k); }
      return d;
    },
    tie(p, n, t, R) { const d = norm(sub(R.T, p)); if (R.T[0]) { d[1] += 0.10; d[2] -= 1.1 * ss(0.45, 0, t) * ss(0.05, 0.25, R.r[2]); } return d; },
  };
  const layerOf = (r) => P.off * (0.30 + 0.80 * ss(-0.10, 0.44, r[1])) + rnd(0, 0.014);

  /** Bir kökten uca yürür. R: { r, s, frame, T, j, bang, len, hem, layer }. */
  function walk(R) {
    const N = R.N ?? P.seg, st = R.len / N, pts = [R.r]; let p = R.r, dir = null, hung = null;
    for (let k = 1; k <= N; k++) {
      const t = k / N, g = G(p), n = [g[0], g[1], g[2]]; let d;
      if (P.hang && !R.bang && p[1] < -0.28) { // omuz hizasından aşağısı: ön perde göğse, arka perde sırta iner
        hung ??= { z: R.fr ? 1 : -1, x: R.fr ? R.s * (0.225 + 0.15 * R.u) : p[0] * 0.94 + 0.04 * (R.u - 0.5), y0: p[1] };
        const q = ss(hung.y0, -0.66, p[1]), y = p[1] - st; let x = lerp(p[0], hung.x, 0.10 + 0.22 * q), z = lerp(p[2], hung.z > 0 ? 0.10 + 0.05 * R.u : -0.27 - 0.03 * R.u, (0.05 + 0.16 * q) * (hung.z > 0 ? 1 : 0.8)); p = [x, y, z];
        for (let i = 0; i < 4; i++) { const dd = R.layer * 0.8 + 0.012 - G(p)[3]; if (dd <= 0) break; p[2] += hung.z * dd * 1.15; }
        dir = norm(sub(p, pts[pts.length - 1])); pts.push(p); if (p[1] < R.hem) break; continue;
      }
      if (R.bang) d = [R.bang[0], -1, 0.35 * (1 - t)]; else d = FLOW[P.flow](p, n, t, R);
      if (R.T && Math.hypot(...sub(R.T, p)) < st * 1.2) { pts.push(R.T); break; }
      const pk = pressAt(p); d = norm(d); const free = P.spike ? 0.70 * ss(0.02, 0.36, R.r[1]) * (1 - pk) : 0; d = norm(add(d, n, -dot(d, n) * (0.94 - free))); if (dir) d = norm(mix3(dir, d, R.T ? 0.55 : P.hang ? 0.40 : 0.5)); dir = d; p = add(p, d, st);
      const cap = capped(p), off = cap ? 0.010 : R.bang ? 0.016 + 0.030 * Math.sin(Math.PI * Math.min(1, t * 0.8)) + R.layer * 0.25 : Math.max(0.015, R.layer * (hat != null ? lerp(P.curl ? 0.12 : 0.35, 1, ss(0, P.curl ? 0.42 : 0.20, hat - 0.03 - p[1])) : 1) * ss(0, R.T ? 0.16 : 0.26, t) * (R.T ? 0.8 + 0.5 * Math.sin(Math.PI * t) : 1) + (P.lift ?? 0) * Math.sin(Math.PI * Math.min(1, t * 0.8)) * ss(0.12, 0.40, R.r[1]));
      p = pk > 0.01 ? outTo(p, lerp(off, 0.006, pk), lerp(free ? 0.5 : off + 0.012, 0.012, pk)) : outTo(p, off, cap ? 0.018 : free ? 1e9 : off + 0.012); pts.push(p);
      if (R.hem != null && p[1] < R.hem) break;
      if (P.flow === 'crown' && k > 1 && Math.abs(Math.atan2(p[0], p[2] + 0.05)) > 0.95 && p[1] < edge(p[0], p[2]) - 0.030 - 0.03 * R.u) break; // kısa saç kulağın ve ensenin altına sarkmaz
    }
    return pts;
  }
  const smooth = (pts, n = 2) => { for (let q = 0; q < n; q++) for (let k = 1; k < pts.length - 1; k++) pts[k] = mix3(pts[k], mix3(pts[k - 1], pts[k + 1], 0.5), 0.6); for (let k = 1; k < pts.length; k++) pts[k] = outTo(pts[k], 0.012); return pts; };
  /** Kökün yürüyüş bilgisi: yan, tokanın yeri, boy, kesim çizgisi. */
  const rootOf = (r, len = 1) => {
    const s = P.part != null || P.flow === 'fall' ? sideOf(r[0]) : r[0] >= 0 ? 1 : -1, az = Math.abs(Math.atan2(r[0], r[2] + 0.045)), R = { r, s: P.soft ? s * Math.max(0.6, clamp(Math.abs(r[0]) / 0.10)) : s, frame: rnd(0.98, 1.16), T: tieAt ? tieAt[tieAt.length > 1 ? (s > 0 ? 0 : 1) : 0] : null, j: [rnd(-1, 1), rnd(-0.4, 0.6), rnd(-1, 1)], u: rnd(0, 1), layer: layerOf(r) };
    if (P.soft) R.layer *= lerp(1, 0.42, ss(0.16, 0.34, r[2]) * ss(0.44, 0.30, r[1])); R.fr = az < 1.45 + 0.35 * (R.u - 0.5); R.hem = P.hem ? (lerp(P.hem[1], P.hem[0], ss(2.4, 1.1, az)) + 0.3) * L - 0.3 - (P.jag ?? 0) * (rnd(0, 1) ** 2 - 0.25) : null;
    R.len = (P.flow === 'crown' ? P.len * lerp(P.taper ?? 1, 1, ss(-0.08, 0.36, r[1])) * L * rnd(0.82, 1.1) : P.len * Math.max(1, L)) * len; return R;
  };
  const curl = (pts, cr, turns, ph) => { // düz yolun çevresinde bukle
    const M = pts.length - 1, q = [], out = []; for (let k = 0; k <= M; k++) { const t = k / M, a = pts[Math.max(0, k - 1)], b = pts[Math.min(M, k + 1)], T = norm(sub(b, a)), n = nrm(pts[k]), X = norm(cross(T, n)), Y = cross(X, T), an = ph + turns * 6.2832 * t, rr = cr * ss(0, 0.12, t) * lerp(1, 0.7, t); q.push(add(add(pts[k], X, rr * Math.cos(an)), Y, rr * (0.9 + Math.sin(an)))); out.push(norm(add(add([0, 0, 0], X, Math.cos(an)), Y, Math.sin(an) + 0.35))); } return [q, out];
  };
  const wave = (pts, ph) => { const M = pts.length - 1; let s = 0; return pts.map((p, k) => { if (!k || capped(p)) return p; s += Math.hypot(...sub(p, pts[k - 1])); const a = ph * 0.13 + p[1] * 14.5 + p[0] * 1.5, T = norm(sub(pts[Math.min(M, k + 1)], pts[k - 1])), n = mass(p), X = norm(cross(T, n)), m = P.wave * ss(0.15, 0.7, s) * (0.75 + 0.35 * ss(0.5, 1.4, s)); return add(add(p, X, m * Math.sin(a)), n, m * 0.55 * (1 + Math.cos(a))); }); };
  const lock = (pts, w, o2 = {}) => { if (pts.length > (P.flow === 'crown' ? 3 : 2)) locks.push({ pts, w, rnd: rnd(0, 1), ...o2 }); };
  /** Kafa derisine eşit dağılmış kökler. */
  const roots = (n, keep) => { const out = [], m = Math.round(n * 1.86); for (let i = 0; i < m; i++) { const v = 1 - ((i + 0.5) / m) * 1.76, r = outTo(o.scalpAt((((i * GA + rnd(-0.06, 0.06)) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI, Math.asin(clamp(v, -0.98, 0.9995))), 0.001, 0.002); if (r[1] > edge(r[0], r[2]) + 0.006 && r[1] > -0.262 && (!keep || keep(r))) out.push(r); } return out; };
  const keep = P.below != null ? (r) => r[1] < P.below + rnd(-0.03, 0.03) && Math.abs(Math.atan2(r[0], r[2])) > 1.0 : null, isBang = (r) => bangs > 0 && r[2] > 0.10 && r[1] > 0.27 && Math.abs(r[0]) < 0.23 && (bangs >= 1 || rnd(0, 1) < bangs);

  if (P.flow === 'round') { // yuvarlak kabarık saç: deriden dışa çıkan sık ve küçük bukleler; altında koyu bir kütle
    const cy = 0.10, R0 = P.off * lerp(0.7, 1, clamp(L)) * Math.max(1, L), shell = (r, k) => { const v = norm([r[0], r[1] - cy, r[2] + 0.05]), up = ss(-0.45, 0.5, v[1]); return [v, k * R0 * lerp(0.72, 1.0, up) * (v[2] > 0.3 ? lerp(1, 0.72, ss(0.3, 0.8, v[2])) : 1)]; };
    const NA = 60, NR = 18; // iç kütle
    for (let i = 0; i < NA; i++) { const pts = []; for (let k = 0; k <= NR; k++) { const el = lerp(Math.PI / 2, -0.62, k / NR), az = (i / NA) * 2 * Math.PI - Math.PI, r = o.scalpAt(az, el), y0 = edge(r[0], r[2]) + 0.02; if (r[1] < Math.max(y0 + 0.03, -0.20)) break; const [v, l] = shell(r, 0.62), q = add(r, v, capped(r) ? 0.006 : l * ss(y0, y0 + 0.14, r[1])); pts.push(q); } lock(pts, 0.12, { core: 1, ao: 0.08, tip: 1, root: 1 }); }
    for (const r of [...roots(P.n), ...hairlineRoots(low ? 90 : 170, 0.004)]) { const [v, l] = shell(r, rnd(0.86, 1.08)), h = r[1] - edge(r[0], r[2]), len = capped(r) ? 0.02 : l * lerp(0.55, 1, ss(0, 0.13, h)), a = 0.0, pts = [], tilt = norm(add(add(v, [0, -0.25 * (1 - v[1]), 0]), [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], 0.22)); for (let k = 0; k <= P.seg; k++) pts.push(add(r, tilt, len * lerp(a, 1, k / P.seg))); const [cp, co] = curl(pts, P.curl * rnd(0.7, 1.35), Math.max(1.2, len * 13), rnd(0, 6.28)); lock(PRESS ? cp.map((p) => pressDown(p)) : cp, P.w * rnd(0.8, 1.2), { tip: 0.3, depth: l, out: co }); }
    // Silüetin tüyü: kabuğun biraz dışına taşan tek tük ince kıvrık teller; dış çizgi kesilmiş gibi durmaz.
    if (!low) for (const r of roots(220)) { if (capped(r)) continue; const [v, l] = shell(r, rnd(1.02, 1.20)), pts = [], tilt = norm(add(v, [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], 0.30)); for (let k = 0; k <= P.seg; k++) pts.push(add(r, tilt, l * (k / P.seg))); const [cp, co] = curl(pts, P.curl * rnd(0.6, 1.2), Math.max(1.2, l * 11), rnd(0, 6.28)); lock(PRESS ? cp.map((p) => pressDown(p)) : cp, 0.0045, { tip: 0.3, depth: l, out: co, fine: 1, wisp: 1 }); }
  } else {
    // Öbeklerin orta yolları, sonra şeritler: her şerit kendi yürür, ucuna doğru öbeğine yaklaşır.
    const guides = P.clump ? roots(P.guides, keep).map((r) => { const R = rootOf(r); R.layer = P.off * (0.30 + 0.80 * ss(-0.10, 0.44, r[1])) + 0.007; if (isBang(r)) return null; return { r, s: Math.sign(R.s), pts: smooth(walk(R)), ph: rnd(0, 6.28), k: rnd(0.7, 1.15) }; }).filter(Boolean) : [];
    const grow = (r, w, o2 = {}) => {
      const R = rootOf(r, o2.len ?? 1), bang = !o2.line && isBang(r); if (o2.layer != null) R.layer = o2.layer; if (o2.cross) R.s = -R.s; if (o2.fine) R.N = 5; /* bebek tüyü kısadır: beş boğum yeter */ if (bang) { const u = clamp((r[0] + 0.23) / 0.46), sw = P.tie ? 0 : 0.45 * sd; R.bang = [sw + 0.55 * (r[0] * 2) + (P.tie ? 0.5 * R.s : 0), 0, 0]; R.hem = 0.125 + 0.05 * Math.abs(u - 0.5) * 2 * (P.tie ? -1.4 : -0.6) + rnd(-0.022, 0.022) * (P.tie ? 1 : 0.45) /* kesik kâkül: uçlar tarak dişi gibi basamaklanmaz */; R.len = 0.62; R.N = 11; }
      let pts = smooth(walk(R)), ph = 0, best = null, co = null;
      if (guides.length && !bang) { let bd = 1e9; for (const g of guides) { if (P.part != null && g.s !== Math.sign(R.s)) continue; const d = (g.r[0] - r[0]) ** 2 + (g.r[1] - r[1]) ** 2 + (g.r[2] - r[2]) ** 2; if (d < bd) { bd = d; best = g; } }
        if (best) { ph = best.ph; const m = [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], M = pts.length - 1; pts = pts.map((p, k) => { const t = k / M, q = best.pts[Math.min(k, best.pts.length - 1)], dd = Math.hypot(...sub(q, p)), a = P.clump * best.k * (P.spike ? lerp(0.45, 1, ss(0.05, 0.3, r[1])) : 1) * t ** 1.25 * ss(0.30, 0.10, dd) * (P.hang ? 0.7 : 1); return a > 0 ? add(mix3(p, q, a), m, 0.010 * a * (1 - 0.6 * t)) : p; }); } }
      if (P.wave && !bang) pts = wave(pts, ph + r[1] * 2);
      if (P.curl && !bang) { let s = 0; for (let k = 1; k < pts.length; k++) s += Math.hypot(...sub(pts[k], pts[k - 1])); const lo = rnd(0, 1) * lerp(1, 0.45, ss(0.20, 0.42, r[1])), c = curl(pts, P.curl * lerp(0.75, 1.75, lo * lo), Math.max(1, s * lerp(8.2, 3.6, lo) * rnd(0.85, 1.15)), rnd(0, 6.28)), top = P.off * 1.08 - P.w * 0.6 /* kartın dik duran yarı eni de sınırın altında kalır */; co = c[1]; pts = c[0].map((p) => { const g = G(p), k = Math.max(0, g[3] - top) * ss(0.12, 0.44, p[1]); return pressDown(k > 0 ? add(p, [g[0], g[1], g[2]], -0.88 * k) : p); }); /* tepede hiçbir bukle kütlenin üstüne halka olup kalkmaz */ if (hat != null) { const k = pts.findIndex((p) => !capped(p)); if (k < 0 || k > pts.length - 4) return; pts = pts.slice(k); co = co.slice(k); } /* şapkanın altındaki bukle örülmez: kalınlığı kumaştan taşar */ o2 = { ...o2, out: co }; }
      lock(pts, w * rnd(0.75, 1.25) * (bang && R.T ? 0.6 : 1), { tip: bang ? (R.T ? 0.08 : 0.12) : R.T ? 0.55 : P.curl ? 0.6 : 0.10, depth: P.off + (P.lift ?? 0), hem: P.hang, bang, ...o2 });
      // Kâkülün kenarı: her tutam yuvarlak bir uca incelir; aralarına farklı boylarda ince teller düşer. Kenar ne kare bloklar ne de tarak dişi olur.
      // Teller kökün yerinden türeyen sayılarla dizilir (rnd tüketmez: saçın geri kalanı aynı kalır).
      if (bang && !R.T && pts.length > 5) for (let q = 0; q < 3; q++) { const h = (a) => { const v = Math.sin(r[0] * 917.3 + r[2] * 373.1 + r[1] * 151.7 + q * 7.31 + a) * 43758.5453; return v - Math.floor(v); }, n = Math.max(4, Math.round(pts.length * lerp(0.78, 1, h(1)))), dx = (h(2) - 0.5) * w * 1.3, dz = 0.003 + 0.004 * h(3);
        locks.push({ pts: pts.slice(0, n).map((c, k) => [c[0] + dx * Math.min(1, k / 3), c[1], c[2] + dz * Math.min(1, k / 3)]), w: w * lerp(0.16, 0.34, h(4)), rnd: h(5), tip: 0.05, depth: P.off + (P.lift ?? 0), hem: P.hang, bang, thin: 1, ...o2 }); }
    };
    if (P.curl && hat == null) for (let i = 0; i < 48; i++) { // buklelerin altında koyu kütle: tepede aralardan deri ve gökyüzü görünmez
      const az = (i / 48) * 2 * Math.PI - Math.PI, pts = []; for (let k = 0; k <= 12; k++) { const r = o.scalpAt(az, lerp(Math.PI / 2, 0.05, k / 12)), y0 = edge(r[0], r[2]) + 0.05; if (r[1] < y0) break; const g = nrm(r); pts.push(add(r, g, 0.56 * P.off * ss(y0, y0 + 0.16, r[1]) * (1 - 0.9 * pressAt(r)) * lerp(0.40, 1, ss(0.03, 0.14, Math.abs(r[0]))))); } // orta çizgide alçak: tepede bukleler dolgunun üstünde kalır, dolgu açıkta düz bir yelpaze olmaz
      if (pts.length > 3) lock(pts, 0.11, { core: 1, ao: 0.04, tip: 1, root: 1 });
    }
    for (const r of roots(P.n, keep)) grow(r, P.w);
    if (P.curl && P.soft && hat == null) { const n = low ? 40 : 110; for (let i = 0; i < n; i++) { const e = lerp(0.55, 2.3, (i + rnd(0, 1)) / n), sgn = i % 2 ? 1 : -1, el = e < Math.PI / 2 ? e : Math.PI - e, b = o.scalpAt(e < Math.PI / 2 ? 0 : Math.PI, el), r = outTo([sgn * rnd(0.004, 0.05), b[1] + 0.02, b[2]], 0.001, 0.002); if (r[1] > edge(r[0], r[2]) + 0.006) grow(r, P.w, i % 4 < 2 ? { cross: 1, layer: layerOf(r) * 1.1 } : {}); } } // kıvırcığın tepesi: orta çizgide iki yana dökülen bukleler alttaki dolguyu örter
    // Saç çizgisi: alçak ve ince ön sıra; ayrım çizgisi: iki yana dökülen kökler. İkisi de deriyi kapatır, basamak bırakmaz.
    if (!P.below) for (const r of hairlineRoots(low ? 120 : 300, 0.010)) grow(r, P.w * 0.62, { line: 1, layer: 0.012 + 0.4 * P.off * rnd(0.2, 1) });
    // Bebek tüyleri: saç çizgisinin hemen üstünden çıkan kısa, tek lifli teller. Sınır bir boya lekesi değil, seyrelen kıllardır.
    if (!P.below && !low && !P.curl) for (const r of hairlineRoots(420, -0.014)) grow(r, 0.0050, { line: 1, fine: 1, len: rnd(0.05, 0.13) / P.len, layer: 0.004 + rnd(0, 0.007) });
    if (P.part != null && !P.soft) { const e0 = Math.asin(clamp((edge(part, 0.34) + 0.004 - 0.118) / 0.375, 0, 0.9)), n = low ? 50 : 130; for (let i = 0; i < n; i++) { const e = lerp(e0, tieAt && tieAt.length > 1 ? 2.9 : 2.0, (i + rnd(0, 1)) / n), s = i % 2 ? 1 : -1, el = e < Math.PI / 2 ? e : Math.PI - e, b = o.scalpAt(e < Math.PI / 2 ? 0 : Math.PI, el), r = outTo([part + s * rnd(0.003, 0.012), b[1] + 0.02, b[2]], 0.001, 0.002); if (r[1] > edge(r[0], r[2])) grow(r, P.w * 0.8, { line: 1 }); } }
    // Kütleden ayrılan tek tük teller: dış çizgi kabuk gibi durmaz.
    if (!P.below && !low && !P.curl) for (const r of roots(P.flow === 'tie' ? 26 : 70)) grow(r, P.flow === 'tie' ? 0.0045 : 0.0055, { layer: P.flow === 'tie' ? P.off + 0.004 + rnd(0, 0.005) : P.off * 1.25 + 0.016 + rnd(0, 0.012), wisp: 1 });
    if (P.wisps) for (const s of [1, -1]) for (let i = 0; i < 9; i++) { const r = o.scalpAt(s * rnd(0.95, 1.15), rnd(0.42, 0.52)), pts = [r]; let p = r; for (let k = 1; k <= 12; k++) { const t = k / 12; p = outTo(add(p, norm([s * (0.55 - 0.5 * t), -1, -0.15 + 0.1 * t]), 0.040), 0.012 + 0.03 * Math.sin(Math.PI * t), 0.055); pts.push(p); } lock(smooth(pts), 0.009, { tip: 0.1, depth: 0.03 }); }
  }
  /** Saç çizgisi boyunca dizilen kökler. */
  function hairlineRoots(n, up) { const out = []; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * 2 - 1, az = Math.sign(u) * lerp(0, P.tie || P.flow !== 'fall' ? 2.9 : 2.0, Math.abs(u) ** 1.15) + rnd(-0.01, 0.01), h = edge(Math.sin(az) * 0.34, Math.cos(az) * 0.38 - 0.045) + up + rnd(0, 0.012); if (h < -0.20) continue; const r = outTo(o.scalpAt(az, Math.asin(clamp((h - 0.118) / 0.375, -0.93, 0.95))), 0.001, 0.002); out.push(r); } return out; }

  // ── Toplanan saç: at kuyruğu, topuz, örgü ──
  if (P.tail) for (const T of tieAt) {
    const n0 = norm([0, 0.26, -1]), N = low ? 13 : 20, len = 0.98 * L, path = [T]; let p = T, d = n0; ties.push([T, 0.046, n0, 0]);
    for (let k = 1; k <= N; k++) { const t = k / N; d = norm(mix3(d, [0, -1, -0.10 * (1 - t)], 0.14 + 0.34 * ss(0.0, 0.22, t))); p = outTo(add(p, d, len / N), 0.075 * ss(0, 0.2, t) + 0.02); path.push(p); }
    const n = low ? 90 : 210; for (let i = 0; i < n; i++) {
      const a = i * GA, q = Math.sqrt((i + 0.5) / n), M = Math.max(5, Math.round(N * rnd(0.80, 1))), pts = [], out = [], c = rnd(0.7, 1);
      for (let k = 0; k <= M; k++) { const t = k / N, T1 = norm(sub(path[Math.min(N, k + 1)], path[Math.max(0, k - 1)])), X = [1, 0, 0], Y = norm(cross(T1, X)), rr = lerp(0.034, 0.098, ss(0, 0.26, t)) * lerp(1, 0.34, ss(0.45, 1, t) * c), v = add(add([0, 0, 0], X, Math.cos(a) * q), Y, Math.sin(a) * q * 0.82); pts.push(add(add(path[k], v, rr), X, 0.012 * Math.sin(t * 5 + 1))); out.push(norm(v)); }
      lock(pts, P.w * rnd(0.9, 1.3), { tip: 0.08, ao: 0.35 + 0.65 * q * q, out, free: (t) => 1.25 * (t * M / N) ** 1.4 });
    }
  }
  if (P.bun) for (const T of tieAt) {
    const n0 = norm([T[0], T[1] - 0.05, T[2]]), c = add(T, n0, P.bun * 0.66), U = norm(cross([1, 0, 0], n0)), V = cross(n0, U), n = low ? 70 : 170; ties.push([T, 0.074, n0, 0]);
    const at = (a, lat, k) => { const rr = P.bun * k * Math.cos(lat) * (1 + 0.045 * Math.sin(a * 3 + lat * 5)); return add(add(add(c, U, Math.cos(a) * rr), V, Math.sin(a) * rr), n0, P.bun * k * 0.84 * Math.sin(lat)); };
    for (let i = 0; i < 26; i++) { const pts = []; for (let k = 0; k <= 9; k++) pts.push(at((i / 26) * 6.2832, lerp(-1.35, 1.5708, k / 9), 0.93)); lock(pts, 0.052, { core: 1, tip: 1, root: 1, c }); }
    for (let i = 0; i < n; i++) { const a0 = i * GA, l0 = lerp(-1.1, 1.15, (i * 0.618) % 1), pts = [], k0 = rnd(0.95, 1.05); for (let k = 0; k <= 13; k++) { const t = k / 13; pts.push(at(a0 + t * 2.7, Math.min(1.54, l0 + 0.75 * t), k0 * (0.96 + 0.05 * Math.sin(Math.PI * t)))); } lock(pts, 0.027 * rnd(0.8, 1.3), { tip: 0.25, ao: 0.62 + 0.38 * (k0 - 0.95) * 10, c }); }
  }
  if (P.braid) for (const T of tieAt) {
    const s = Math.sign(T[0]), len = 1.02 * L, N = low ? 72 : 120, path = []; let p = T, d = norm([s * 0.35, -1, s ? 0.45 : -0.35]);
    for (let k = 0; k <= N; k++) { path.push(p); d = norm(mix3(d, [s * 0.02, -1, s ? 0.16 : 0], 0.07)); p = outTo(add(p, d, len / N), 0.066, s ? 0.10 : 0.12); }
    for (let q = 0; q < 8; q++) for (let k = 1; k < N; k++) path[k] = mix3(path[k], mix3(path[k - 1], path[k + 1], 0.5), 0.8);
    let Zp = null; const F = path.map((c, k) => { const t = norm(sub(path[Math.min(N, k + 1)], path[Math.max(0, k - 1)])); let n = nrm(c); if (Zp) n = norm(mix3(Zp, n, 0.12)); const z = norm(add(n, t, -dot(n, t))); Zp = z; return [cross(t, z), z, t]; }), end = Math.round(N * 0.90), free = (k) => 1.1 * (k / N) ** 1.35;
    ties.push([T, 0.040, d, 0]);
    for (let j = 0; j < 3; j++) { // örgünün üç kolu: yan yana sekiz çizen, üstten alta geçen dolgun tutam; yüzeyinde ince şeritler
      const mid = []; for (let k = 0; k <= end; k++) { const t = k / N, a = (k / N) * len * 27 + j * 2.0944, [X, Z] = F[k], k0 = lerp(1, 0.66, t) * ss(-0.03, 0.05, t); mid.push(add(add(path[k], X, 0.040 * Math.sin(a) * k0), Z, 0.021 * Math.sin(2 * a) * k0)); }
      lock(mid, 0.060, { tube: 0.044, tip: 0.62, ao: 0.92, free: (t) => free(t * end) });
      if (!low) for (let i = 0; i < 7; i++) { const an = (i / 6 - 0.5) * 2.6, pts = [], out = [], k1 = Math.floor(rnd(0, 10)), k2 = end - Math.floor(rnd(0, 10)); for (let k = k1; k <= k2; k += 2) { const T1 = norm(sub(mid[Math.min(end, k + 1)], mid[Math.max(0, k - 1)])), Z = norm(add(F[k][1], T1, -dot(F[k][1], T1))), X = cross(T1, Z), kk = lerp(1, 0.62, k / end), v = add(add([0, 0, 0], X, Math.sin(an) * 0.030 * kk), Z, Math.cos(an) * 0.0235 * kk); pts.push(add(mid[k], v)); out.push(norm(v)); } lock(pts, 0.013, { tip: 0.6, ao: 1, out, free: (t) => free(lerp(k1, k2, t)) }); }
    }
    const e = path[end]; ties.push([e, 0.032, [0, 1, 0], free(end)]);
    for (let i = 0; i < 26; i++) { const a = i * GA, q = Math.sqrt((i + 0.5) / 26), pts = [], out = [], l = rnd(0.10, 0.15); for (let k = 0; k <= 6; k++) { const t = k / 6, rr = 0.032 * q * Math.sin(Math.PI * (0.22 + 0.62 * t)); pts.push(add(e, [Math.cos(a) * rr, -l * t, Math.sin(a) * rr])); out.push(norm([Math.cos(a), 0, Math.sin(a) + 0.2])); } lock(pts, 0.017, { tip: 0.1, ao: 0.5 + 0.5 * q, out, free: () => free(end) }); }
  }

  // ── Geometri: şerit başına üç sütun (ortası hafif kabarık); örgü kolu altı kenarlı boru ──
  let nv = 0, ni = 0; for (const l of locks) { if (l.tube === 1) { l.tube = l.w; l.R = 4; } else l.R = l.tube ? 8 : 3; nv += l.pts.length * l.R; ni += (l.pts.length - 1) * (l.tube ? l.R : 2) * 6; }
  const rest = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tan = new Float32Array(nv * 3), aS = new Float32Array(nv * 4), aF = new Float32Array(nv * 3), hang = new Float32Array(nv * 2), index = new Uint32Array(ni); let v = 0, q = 0; const lowIx = [];
  const freeAt = P.tail || P.braid || P.bun ? () => 0 : P.hang ? (p, t, k) => k * clamp((-0.24 - p[1]) / 0.9, 0, 1.4) : P.flow === 'crown' ? (p, t) => 0.11 * t * t * ss(0.15, 0.4, p[1]) : P.flow === 'round' ? (p, t) => 0.10 * t : (p, t, k) => 0.42 * ss(-0.02, -0.46, p[1]) * k;
  locks.forEach((l, li) => {
    const M = l.pts.length - 1, v0 = v, TR = l.R, nf = l.core || l.root || l.tube ? 0 : (l.line ? -1 : 1) * (l.wisp || l.thin || l.fine ? 1 : clamp(Math.round(l.w / FIBRE), 2, 9)); let Xp = null; // şerit bir lif kartıdır: eni kadar ince tel taşır (gölgelendirici çizer), dolgu ve boru dolu kalır
    for (let k = 0; k <= M; k++) {
      const p = l.pts[k], t = k / M, T = norm(sub(l.pts[Math.min(M, k + 1)], l.pts[Math.max(0, k - 1)])), sn = l.c ? norm(sub(p, l.c)) : l.out ? l.out[k] : null, g = G(p), fn = sn ?? (P.curl && P.flow === 'round' ? norm([p[0], p[1] - 0.1, p[2] + 0.05]) : [g[0], g[1], g[2]]), sm = sn ?? mass(p), N0 = norm(mix3(fn, l.out && P.curl ? (P.flow === 'round' ? norm([p[0], p[1] - 0.1, p[2] + 0.05]) : mass(p)) : sm, l.out && P.curl ? 0.35 : P.hang && p[1] < -0.25 ? 0.75 : 0.5));
      const n = norm(add(N0, T, -dot(N0, T))); let X = cross(T, n); if (Xp && dot(X, Xp) < 0.6) X = norm(add(mix3(Xp, X, 0.5), T, -dot(mix3(Xp, X, 0.5), T))); Xp = X;
      const wd = l.w * 0.5 * (l.root ? 1 : lerp(l.line ? 0.35 : 0.3, 1, ss(0, 0.22, t))) * lerp(1, l.tip, l.hem ? ss(0.66, 1, t) ** 1.3 : l.bang && l.tip > 0.09 ? ss(0.56, 1, t) ** 1.7 : ss(0.42, 1, t) ** 1.2), bodyD = P.hang && p[1] < -0.30, ao = l.core ? (l.c ? 0.6 : l.ao ?? 0.22) : l.ao ?? (l.wisp ? 0.95 : l.bang ? 0.72 + 0.28 * t : tieAt ? lerp(0.80, 1, l.rnd) : clamp(bodyD ? lerp(0.72, 0.95, l.rnd) : 0.34 + 0.66 * ss(0, l.depth * 0.95, g[3])));
      const yk = ss(-0.34, -0.80, p[1]), fr = (l.free ? l.free(t) : freeAt(p, t, 0.85 + 0.3 * l.rnd)), tc = l.tube ? 0.5 * t : P.tail || P.braid ? 0.25 + 0.6 * t : t * (P.hang ? 0.8 : 0.65);
      const put = (pp, nn, x, a, u = 0) => { rest.set(pp, v * 3); nor.set(nn, v * 3); tan.set(T, v * 3); aS.set([x, tc, l.rnd, a], v * 4); aF[v * 3] = u; aF[v * 3 + 1] = t; aF[v * 3 + 2] = nf; hang[v * 2] = yk; hang[v * 2 + 1] = fr; v++; };
      if (l.tube) for (let c = 0; c < TR; c++) { const an = (c / TR) * 6.2832, ca = Math.cos(an), sa = Math.sin(an), k0 = lerp(1, l.tip, t); put(add(add(p, X, ca * l.w * 0.5 * k0), n, sa * l.tube * 0.5 * k0), norm(add(add([0, 0, 0], X, ca), n, sa * 1.3)), 2 * Math.abs(c / TR - 0.5) * 2.2, ao * (P.curl ? 0.8 + 0.2 * sa : 0.55 + 0.45 * Math.max(0, sa))); }
      else for (const c of [-1, 0, 1]) put(add(add(p, X, c * wd), n, c ? -wd * 0.30 : 0), norm(add(N0, X, c * 0.42)), (c + 1) * 0.5 * Math.min(1, wd / (P.w * 0.5) + 0.15), ao, c);
      if (k < M) { const R = l.R; if (l.tube) for (let c = 0; c < R; c++) { const a = v - R + c, b = v - R + ((c + 1) % R); index.set([a, a + R, b, b, a + R, b + R], q); q += 6; } else for (let c = 0; c < 2; c++) { const a = v - 3 + c, b = a + 1; index.set([a, b, a + 3, b, b + 3, a + 3], q); q += 6; } }
    }
    // Seyrek dizin (gölge ve uzak çekim): her üçüncü boğum, iki kenar; bukleli ve ince tellerde şeridin yarısı atlanır.
    if (l.wisp || l.fine || (li % 2 && !l.core && !l.tube && !l.c && P.n > 500 && (l.R === 3 ? li % 4 === 1 : P.curl))) return;
    const stp = P.curl ? 2 : l.tube ? 4 : 3; for (let k = 0; k < M; k += stp) { const e = Math.min(M, k + stp), a = v0 + k * l.R, b = v0 + e * l.R; if (l.tube) for (let c = 0; c < TR; c += 2) { const d = (c + 2) % TR; lowIx.push(a + c, b + c, a + d, a + d, b + c, b + d); } else lowIx.push(a, a + 2, b, a + 2, b + 2, b); }
  });
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(rest), att = (a, n) => new THREE.BufferAttribute(a, n), all = new Uint32Array(ni + lowIx.length); all.set(index); all.set(lowIx, ni);
  geo.setAttribute('position', att(pos, 3)); geo.setAttribute('normal', att(nor, 3)); geo.setAttribute('aTan', att(tan, 3)); geo.setAttribute('aS', att(aS, 4)); geo.setAttribute('aF', att(aF, 3)); geo.setAttribute('aRest', att(rest, 3)); geo.setAttribute('aHang', att(hang, 2)); geo.setIndex(att(all, 1)); geo.setDrawRange(0, ni);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.3, 0), 1.7);
  /** neckXf: baş uzayındaki noktanın göğsü izleyen yeri; sway: [yana, yukarı, öne] savrulma (baş birimi). HAIR_VERT ile aynı hesap. */
  const at = (x, y, z, h, free, neckXf, sway) => { const c = neckXf(x, y, z), fz = sway[2] * (z * sway[2] < 0 && h > 0 ? 0.35 : 1), sq = (sway[0] * sway[0] + sway[2] * sway[2]) * 0.8; return [lerp(x, c[0], h) + sway[0] * free, lerp(y, c[1], h) + (sway[1] + sq) * free, lerp(z, c[2], h) + fz * free]; };
  return {
    geometry: geo, ties: ties.map(([p, r, n, free]) => ({ p, r, n, h: ss(-0.34, -0.80, p[1]), free })), at, ranges: { full: [0, ni], low: [ni, lowIx.length] },
    bake: (neckXf, sway) => { for (let i = 0; i < nv; i++) { const j = i * 3, h = hang[i * 2], fr = hang[i * 2 + 1]; if (h <= 0.01 && fr <= 0) continue; const r = at(rest[j], rest[j + 1], rest[j + 2], h, fr, neckXf, sway); pos[j] = r[0]; pos[j + 1] = r[1]; pos[j + 2] = r[2]; } geo.attributes.position.needsUpdate = true; geo.boundingBox = null; },
  };
}
