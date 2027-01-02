// Gerçekçi iç mekân ve sokak için yapı takımı: parça ağları (yuvarlak köşeli kutu, torna, boru, kumaş), oturaklar, tablalar ve engeller tek
// yerde toplanır; sonra bütün duran geometri tek malzemeyle (interior-mat.js) birkaç ağda birleşir. Işık, köşelere pişirilir (interior-bake.js).
// Saf: three.js'ten yalnız geometri ve matris kullanır; rastlantı verilen tohumdan gelir.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Malzeme sözcükleri → gölgelendiricideki numara (interior-mat.js → MAT). */
export const MAT = { plain: 0, wood: 1, fabric: 2, gloss: 3, metal: 4, wall: 5, planks: 6, tiles: 7, rug: 8, atlas: 9, leaf: 10, glow: 11, leather: 12, brick: 13, paving: 14, glass: 15, water: 16, asphalt: 17, drape: 18 };
const ROUGH = { plain: 0.6, wood: 0.5, fabric: 0.95, gloss: 0.16, metal: 0.32, wall: 0.92, planks: 0.38, tiles: 0.25, rug: 1, atlas: 0.6, leaf: 0.5, glow: 1, leather: 0.42, brick: 0.9, paving: 0.85, glass: 0.05, water: 0.05, asphalt: 0.9, drape: 0.95 };
const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3();
/** Malzeme: m('wood', '#8a5a34', { rough, p, seed }). p: malzemenin kendi sayısı (kumaşta desen, ışıkta güç…). */
export const mat = (kind, color = '#ffffff', { rough = ROUGH[kind], p = 0, seed = 0 } = {}) => { if (MAT[kind] == null) throw new Error(`interior: unknown material "${kind}"`); _c.set(color); return { id: MAT[kind], c: [_c.r, _c.g, _c.b], rough, p, seed }; };

export class Kit {
  constructor(seed = 1) {
    this.R = mulberry32((seed * 7919 + 101) >>> 0);
    this.groups = new Map(); this.stack = [new THREE.Matrix4()]; this.yaws = [0]; this.name = 'core';
    this.boxes = []; // ışık pişirmede ışınları durduran kutular: [x0, y0, z0, x1, y1, z1, r, g, b]
    this.seats = []; this.surfaces = []; this.obstacles = []; this.lamps = []; this.panes = [];
    this.serial = 0; this.isSolid = true; this.isFine = false; this.isFar = false; // isFar: uzaktaki ev, pahsız kutular
    this.beds = []; this.hung = []; this.written = []; /* asılı lambalar [x, y, z, yarıçap, yükseklik, yanıyor mu] ve yazılı levhaların köşeleri: kamera ve başlık bunlardan kaçar */ this.drips = []; this.moving = []; // saçak kenarları [a, b] ve kıpırdayan parçaların yerleri (bkz. street-life.js)
  }
  rnd(a = 1, b = null) { return b == null ? this.R() * a : a + (b - a) * this.R(); }
  pick(l) { return l[Math.floor(this.R() * l.length) % l.length]; }
  chance(p) { return this.R() < p; }
  /** fn kendi rastlantı dizisini kullanır: saate ya da havaya bağlı parçalar (alev, yaprak) odanın geri kalanını değiştirmez. */
  /** Havaya ya da kaliteye bağlı parça: kendi rastlantısını bulunduğu yerden alır; yapılsa da yapılmasa da odanın geri kalanı aynı kalır. */
  aside(fn, salt = 0) { const was = this.R, f = this.forks, p = this.world(0, 0, 0); this.R = mulberry32((Math.round(p[0] * 97) * 73856093 ^ Math.round(p[1] * 97) * 83492791 ^ Math.round(p[2] * 97) * 19349663 ^ 4177 ^ Math.round(salt * 97) * 2654435) >>> 0); try { fn(); } finally { this.R = was; this.forks = f; } }
  fork(fn) { const was = this.R; this.R = mulberry32(((this.forks = (this.forks ?? 0) + 1) * 7331 + 17) >>> 0); fn(); this.R = was; }
  shuffle(l) { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /** Bundan sonraki parçalar bu öbeğe girer (kamera duvarın dışına çıkınca o duvarın öbeği gizlenir). */
  group(name, fn) { const was = this.name; this.name = name; fn(); this.name = was; }
  get M() { return this.stack.at(-1); }
  /** Parçaları [x, y, z] noktasına, ry kadar dönük koyar. */
  at([x, y, z], ry, fn, scale = 1, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3().setScalar(scale));
    this.stack.push(this.M.clone().multiply(m)); this.yaws.push(this.yaws.at(-1) + ry); fn(); this.stack.pop(); this.yaws.pop();
  }
  /** Işık hesabına katı olarak girmeyen küçük parçalar. fine: köşe ışığı kaba hesaplanır (yaprak, püskül). */
  loose(fn, fine = false) { const a = this.isSolid, b = this.isFine; this.isSolid = false; this.isFine = fine || b; fn(); this.isSolid = a; this.isFine = b; }
  /** Uzaktan görülen parçalar: kutular pahsız (24 köşe), köşe ışığı kaba. */
  far(fn) { const a = this.isFar; this.isFar = true; this.loose(fn, true); this.isFar = a; }
  bucket() { let g = this.groups.get(this.name); if (!g) this.groups.set(this.name, (g = { pos: [], nor: [], col: [], loc: [], mat: [], fine: [], idx: [] })); return g; }
  world(x, y, z) { return _v.set(x, y, z).applyMatrix4(this.M).toArray(); }

  /** Ham ağ: P köşeler, N normaller (yerel), L yerel doku konumu (yoksa P), I üçgenler. C: köşe renkleri (yoksa malzemenin rengi). */
  raw(P, N, I, m, { L = P, C = null } = {}) {
    const g = this.bucket(), base = g.pos.length / 3, e = this.M, seed = m.seed || (this.serial++ % 97) + 1, nm = new THREE.Matrix3().getNormalMatrix(e);
    for (let i = 0; i < P.length; i += 3) {
      _v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(e); g.pos.push(_v.x, _v.y, _v.z);
      _n.set(N[i], N[i + 1], N[i + 2]).applyMatrix3(nm).normalize(); g.nor.push(_n.x, _n.y, _n.z);
      if (C) g.col.push(C[i], C[i + 1], C[i + 2]); else g.col.push(m.c[0], m.c[1], m.c[2]);
      g.loc.push(L[i], L[i + 1], L[i + 2]); g.mat.push(m.id, m.rough, m.p, seed); g.fine.push(this.isFine ? 1 : 0);
    }
    for (const i of I) g.idx.push(base + i);
  }
  /** Işınları durduran kutu (yerel köşeler → dünya kutusu). */
  solid(a, b, m, shrink = 1) {
    if (!this.isSolid) return;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], mid = a.map((v, i) => (v + b[i]) / 2);
    for (let k = 0; k < 8; k++) { const p = this.world(...[0, 1, 2].map((i) => mid[i] + ((k >> i) & 1 ? b[i] - mid[i] : a[i] - mid[i]) * shrink)); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } }
    this.boxes.push([...lo, ...hi, ...m.c]);
  }
  /**
   * Yuvarlak köşeli kutu. [x, y, z]: tabanının ortası, [w, h, d]. r: köşe yarıçapı, seg: köşedeki basamak, puff: yüzlerin şişkinliği (minder),
   * sub: büyük yüzlerin ışık için bölünme aralığı, rx/ry/rz: ortası çevresinde dönme. Doku, en uzun kenar boyunca akar.
   */
  box([x, y, z], [w, h, d], m, { r = 0.012, seg = 1, puff = 0, sub = 0, rx = 0, ry = 0, rz = 0, solid = true, skip = '' } = {}) {
    if (this.isFar) { // düz yüzlü kutu
      const A = [w / 2, h / 2, d / 2], P = [], N = [], L = [], I = [], lg = w >= h && w >= d ? 0 : h >= d ? 1 : 2, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let a = 0; a < 3; a++) for (const s of [1, -1]) { if (skip.includes(`${'xyz'[a]}${s > 0 ? '+' : '-'}`)) continue; const u = (a + 1) % 3, v = (a + 2) % 3, b = P.length / 3; for (const [i, j] of q) { const e = [0, 0, 0], n = [0, 0, 0]; e[a] = s * A[a]; e[u] = i * A[u]; e[v] = j * A[v]; n[a] = s; P.push(...e); N.push(...n); L.push(e[lg], e[(lg + 1) % 3], e[(lg + 2) % 3]); } if (s > 0) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2); }
      this.at([x, y + h / 2, z], ry, () => this.raw(P, N, I, m, { L }), 1, rx, rz); return;
    }
    const H = [w / 2, h / 2, d / 2], rr = Math.min(r, ...H.map((v) => v * 0.98)), long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    const lines = (a) => { const l = [], q = H[a] - rr; for (let k = 0; k <= seg; k++) l.push(-q - rr * Math.tan((1 - k / seg) * Math.PI / 4)); const n = Math.max(sub ? Math.ceil((2 * q) / sub) : 1, puff ? 7 : 1); for (let k = 1; k < n; k++) l.push(-q + (2 * q * k) / n); for (let k = 0; k <= seg; k++) l.push(q + rr * Math.tan((k / seg) * Math.PI / 4)); return l; };
    const LN = [lines(0), lines(1), lines(2)], P = [], N = [], L = [], I = [], ox = this.serial * 0.37;
    for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
      if (skip.includes(`${'xyz'[a]}${s > 0 ? '+' : '-'}`)) continue;
      const u = (a + 1) % 3, v = (a + 2) % 3, A = LN[u], B = LN[v], base = P.length / 3;
      for (const q of B) for (const p of A) {
        const e = [0, 0, 0]; e[a] = s * H[a]; e[u] = p; e[v] = q;
        const n = e.map((t, i) => t - clamp(t, -(H[i] - rr), H[i] - rr)); let l = Math.hypot(...n) || 1; for (let i = 0; i < 3; i++) n[i] /= l;
        const pt = e.map((t, i) => clamp(t, -(H[i] - rr), H[i] - rr) + n[i] * rr);
        if (puff) { const k = puff * (1 - (p / H[u]) ** 2) * (1 - (q / H[v]) ** 2), su = -2 * puff * (p / H[u]) / H[u] * (1 - (q / H[v]) ** 2), sv = -2 * puff * (q / H[v]) / H[v] * (1 - (p / H[u]) ** 2); pt[a] += s * k; n[u] -= su; n[v] -= sv; l = Math.hypot(...n); for (let i = 0; i < 3; i++) n[i] /= l; }
        P.push(...pt); N.push(...n); L.push(pt[long] + ox, pt[(long + 1) % 3], pt[(long + 2) % 3]);
      }
      const W = A.length; for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < W - 1; i++) { const k = base + j * W + i; if (s > 0) I.push(k, k + 1, k + W, k + 1, k + W + 1, k + W); else I.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); }
    }
    this.at([x, y + h / 2, z], ry, () => { this.raw(P, N, I, m, { L }); if (solid && w * h * d > 0.0012 && Math.max(w, h, d) > 0.14) this.solid([-H[0], -H[1], -H[2]], H, m, 0.985); }, 1, rx, rz);
  }
  /** Torna: profil [[yarıçap, y], …] aşağıdan yukarı (dış yüz). Keskin köşeler (35° üstü) ayrı normalle çizilir. */
  lathe([x, y, z], prof, m, { seg = 24, solid = true, squash = 1, wave = null } = {}) {
    const P = [], N = [], L = [], I = [], S = [];
    for (let i = 0; i < prof.length - 1; i++) { const [a, b] = prof[i], [c, d] = prof[i + 1], l = Math.hypot(c - a, d - b) || 1; S.push([(d - b) / l, -(c - a) / l]); }
    const ring = []; // [r, y, nr, ny]
    prof.forEach(([r, yy], i) => { const a = S[i - 1], b = S[i]; if (a && b && a[0] * b[0] + a[1] * b[1] > 0.82) { const l = Math.hypot(a[0] + b[0], a[1] + b[1]); ring.push([r, yy, (a[0] + b[0]) / l, (a[1] + b[1]) / l, 1]); } else { if (a) ring.push([r, yy, ...a, 0]); if (b) ring.push([r, yy, ...b, 1]); } });
    for (const [r, yy, nr, ny] of ring) for (let j = 0; j <= seg; j++) { const t = (j / seg) * Math.PI * 2, k = wave ? wave(t, yy) : 1; P.push(Math.sin(t) * r * k, yy, Math.cos(t) * r * k * squash); N.push(Math.sin(t) * nr, ny, Math.cos(t) * nr); L.push(yy, t * r, r); }
    for (let i = 0; i < ring.length - 1; i++) { if (!ring[i][4]) continue; for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } }
    this.at([x, y, z], 0, () => { this.raw(P, N, I, m, { L }); const R = Math.max(...prof.map((p) => p[0])) * 0.86, y0 = Math.min(...prof.map((p) => p[1])), y1 = Math.max(...prof.map((p) => p[1])); if (solid && (y1 - y0) * R * R > 0.0015) this.solid([-R, y0, -R * squash], [R, y1, R * squash], m, 0.98); });
  }
  /** Silindir ya da kesik koni; b: kenar pahı. */
  cyl(at, r0, r1, h, m, { seg = 20, b = 0.006, ...o } = {}) { const k = Math.min(b, h * 0.4, r0 || 1, r1 || 1); this.lathe(at, [[0, 0], [Math.max(0, r0 - k), 0], [r0, k], [r1, h - k], [Math.max(0, r1 - k), h], [0, h]], m, { seg, ...o }); }
  /** Noktalardan geçen boru. */
  tube(pts, r, m, { seg = 16, sides = 8, solid = false } = {}) { this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, sides), m); if (solid) for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; this.solid(a.map((v, k) => Math.min(v, b[k]) - r), a.map((v, k) => Math.max(v, b[k]) + r), m); } }
  /** İki nokta arasında çubuk. */
  rod(a, b, r0, r1, m, { sides = 10 } = {}) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), sides); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); g.translate(...A.lerp(B, 0.5).toArray()); this.geo(g, m); }
  ball([x, y, z], r, m, { seg = 18, sy = 1 } = {}) { const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)); g.scale(1, sy, 1); g.translate(x, y, z); this.geo(g, m); if (r > 0.12) this.solid([x - r * 0.75, y - r * sy * 0.75, z - r * 0.75], [x + r * 0.75, y + r * sy * 0.75, z + r * 0.75], m); }
  geo(g, m, uv = false) { const p = g.attributes.position.array, i = g.index ? g.index.array : Array.from({ length: p.length / 3 }, (_, k) => k), t = g.attributes.uv; this.raw(p, g.attributes.normal.array, i, m, uv && t ? { L: Array.from({ length: p.length }, (_, k) => (k % 3 === 2 ? 0 : t.array[Math.floor(k / 3) * 2 + (k % 3)])) } : {}); }
  /** Parametrik yüzey: f(u, v) → [x, y, z]; doku konumu (u·su, v·sv). twoSided: arka yüzü de çizilir. */
  sheet(nu, nv, f, m, { su = 1, sv = 1, twoSided = true, thick = 0.004, color = null, sway = null } = {}) { // sway(u, v): 'drape' malzemesinde rüzgârla oynama payı (birim)
    const P = [], N = [], L = [], C = color ? [] : null, I = [], h = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = f(u, v), a = f(u + h, v), b = f(u - h, v), c = f(u, v + h), d = f(u, v - h), U = a.map((q, k) => q - b[k]), V = c.map((q, k) => q - d[k]);
      const n = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...n) || 1; P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); L.push(u * su, v * sv, sway ? sway(u, v) : 0); if (C) C.push(...color(u, v));
    }
    const W = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * W + i; I.push(k, k + 1, k + W, k + 1, k + W + 1, k + W); }
    this.raw(P, N, I, m, { L, C });
    if (twoSided) this.raw(P.map((q, i) => q - N[i] * thick), N.map((q) => -q), I.map((_, i) => I[i - (i % 3) + [0, 2, 1][i % 3]]), m, { L: sway ? L.map((q, i) => (i % 3 === 2 ? -q : q)) : L, C }); // arka yüzün normali terstir: aynı yöne oynasın
  }
  /** Atlas parçası: resmin w × h'lik düz levhası; [x, y, z] ortası, +z'ye bakar. uv: [u0, v0, u1, v1]. */
  decal([x, y, z], [w, h], uv, { text = false, rough = 0.6, rx = 0, ry = 0, rz = 0, p = 0 } = {}) {
    const m = mat('atlas', '#ffffff', { rough, p }), [a, b, c, d] = uv; if (text) this.written.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => this.world(x + (u * w) / 2, y + (v * h) / 2, z)));
    this.at([x, y, z], ry, () => this.raw([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3], m, { L: [a, b, 0, c, b, 0, c, d, 0, a, d, 0] }), 1, rx, rz);
  }

  // ───────── Sahneleme bilgisi: oturaklar, üstüne eşya konan tablalar, engeller, lambalar ─────────
  /** Oturma yeri: kalçanın geleceği nokta (minderin üstü y), baktığı yön yerel +z. */
  seat(kind, [x, y, z], ry = 0) { const p = this.world(x, y, z); this.seats.push({ kind, x: p[0], z: p[2], h: p[1], yaw: this.yaws.at(-1) + ry, id: this.seats.length, table: this.table ?? false, front: { sofa: 0.50, armchair: 0.50, chair: 0.31, stool: 0.22, bench: 0.31 }[kind] ?? 0.30 }); return this.seats.length - 1; }
  /** Yatılacak yatak: ortası [x, z], döşeğin üstü h; son konan yatak oturağına bağlanır. cover: örtünün malzemesi. */
  /** Yatak: rise uyuyanın üst gövdesinin yataydan kalkması (radyan); hinge verilirse döşeğin kendisi oradan başucuna doğru kalkıktır (yerel z). */
  bed([x, z], w, l, h, cover, { rise = 0, hinge = null } = {}) { const p = this.world(x, 0, z), id = this.beds.length; this.beds.push({ id, x: p[0], z: p[2], w, l, h, yaw: this.yaws.at(-1), cover, rise, hinge }); this.seats.at(-1).lie = this.beds.at(-1); }
  /** Eşyanın üstünde durabildiği yatay yüzey. */
  surface([x, y, z], [w, d], name) { const p = this.world(x, y, z); this.surfaces.push({ x: p[0], y: p[1], z: p[2], w, d, yaw: this.yaws.at(-1), name }); }
  /** Yerde kaplanan dikdörtgen → yan yana daireler. h: yükseklik (kamera bunun üstünden görür). seat: bu parçaya oturan kişiye engel değildir. */
  block([x, z], [w, d], h, name, seat = null) {
    const r = Math.min(w, d) / 2, L = Math.max(w, d) / 2 - r, n = L < 0.05 ? 1 : Math.max(2, Math.ceil((2 * L) / (r * 1.1)) + 1);
    for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : lerp(-L, L, i / (n - 1)), p = this.world(w >= d ? x + u : x, 0, w >= d ? z : z + u); this.obstacles.push({ x: p[0], z: p[2], r: r * 1.04, h, name, seat, group: this.name }); }
  }
  lamp([x, y, z], color, power, o = {}) { this.lamps.push({ p: this.world(x, y, z), color: new THREE.Color(color).toArray(), power, up: 1, down: 1, side: 1, r: 0.12, ...o }); }

  /**
   * Delikli düz levha (duvar, tavan, zemin): o köşesinden U ve V yönlerinde w × h; içi U×V yönüne bakar. holes: [{ u, v, w, h, … }].
   * Izgara aralığı step: köşe ışığı bu incelikte değişir. Doku konumu metre cinsinden (u, v).
   * cut: yalnız çizimde açılan delikler (açılan kapı): ışık hesabı ve güneş gölgesi levhayı orada kapalı görür.
   */
  panel({ o, U, V, w, h, holes = [], cut = [], m, step = 0.16, sheet = true, caster = true }) {
    const cuts = (len, list) => { const a = [0, len, ...list.flat()].filter((x) => x >= 0 && x <= len).sort((p, q) => p - q), out = []; for (let i = 0; i < a.length - 1; i++) { if (a[i + 1] - a[i] < 1e-4) continue; const n = Math.max(1, Math.round((a[i + 1] - a[i]) / step)); for (let k = 0; k < n; k++) out.push(a[i] + ((a[i + 1] - a[i]) * k) / n); } out.push(len); return out; };
    const all = cut.length ? [...holes, ...cut] : holes, A = cuts(w, all.map((q) => [q.u, q.u + q.w])), B = cuts(h, all.map((q) => [q.v, q.v + q.h])), n = new THREE.Vector3(...U).cross(new THREE.Vector3(...V)).normalize().toArray(), P = [], N = [], L = [], I = [], J = [];
    for (const v of B) for (const u of A) { P.push(o[0] + U[0] * u + V[0] * v, o[1] + U[1] * u + V[1] * v, o[2] + U[2] * u + V[2] * v); N.push(...n); L.push(u, v, 0); }
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < A.length - 1; i++) { const cu = (A[i] + A[i + 1]) / 2, cv = (B[j] + B[j + 1]) / 2; const inside = (q) => cu > q.u && cu < q.u + q.w && cv > q.v && cv < q.v + q.h; if (holes.some(inside)) continue; const k = j * A.length + i, W = A.length; I.push(k, k + 1, k + W, k + 1, k + W + 1, k + W); if (!cut.some(inside)) J.push(k, k + 1, k + W, k + 1, k + W + 1, k + W); }
    if (sheet) this.raw(P, N, cut.length ? J : I, m, { L });
    const wo = this.world(...o), dir = (d) => { const q = this.world(o[0] + d[0], o[1] + d[1], o[2] + d[2]); return q.map((v, i) => v - wo[i]); }; // kayıtlar dünya konumundadır
    (this.panels ??= []).push({ o: wo, U: dir(U), V: dir(V), n: dir(n), w, h, holes, c: m.c });
    if (caster) { const Q = []; for (let i = 0; i < P.length; i += 3) Q.push(...this.world(P[i], P[i + 1], P[i + 2])); (this.casters ??= []).push([Q, I]); }
  }

  /** Öbekleri three.js geometrilerine çevirir. */
  geometries() {
    const out = {};
    for (const [name, g] of this.groups) {
      const b = new THREE.BufferGeometry(), f = (k, a, n) => b.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
      f('position', g.pos, 3); f('normal', g.nor, 3); f('aCol', g.col, 3); f('aLoc', g.loc, 3); f('aMat', g.mat, 4); b.setAttribute('aIrr', new THREE.BufferAttribute(new Float32Array(g.pos.length), 3)); b.setIndex(g.idx); b.userData.fine = g.fine;
      out[name] = b;
    }
    return out;
  }
  casterGeometry() {
    const P = [], I = []; for (const [p, i] of this.casters ?? []) { const b = P.length / 3; for (const v of p) P.push(v); for (const k of i) I.push(b + k); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
  }
}
