// Ormanın ve gölün ortak yapı taşları: küçük matematik, köşe kurucusu, boru, kök yayılımı, gürültü GLSL'i. Dışarı açılmaz (forest.js, forest-flora.js, lake.js kullanır).
import * as THREE from 'three';
import { mulberry32 } from 'vithree';

export const RAD = Math.PI / 180, TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ihash = (x, y, s = 0) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 974634777)) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

export function builder() {
  const P = [], N = [], UV = [], C = [], D = [], I = [];
  return {
    v(p, n, u, v, c, kind, sway, rnd = 0, par = 0) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); UV.push(u, v); C.push(c[0], c[1], c[2]); D.push(kind, sway, rnd, par); return P.length / 3 - 1; },
    quad(a, b, c, d) { I.push(a, b, c, a, c, d); },
    tri(a, b, c) { I.push(a, b, c); },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aCol', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aData', new THREE.Float32BufferAttribute(D, 4));
      g.setIndex(I);
      return g;
    },
  };
}
export const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/**
 * Kök yayılımı: gövdenin dibinde birkaç yöne uzanan payandalar. → (y, açı) için yarıçapa eklenecek metre. Ağaç yere 0,25 m gömülüdür.
 */
export function rootFlare(R, size = 1) {
  const n = 5 + Math.floor(R() * 2), roots = Array.from({ length: n }, (_, i) => [((i + 0.7 * R()) / n) * TAU, 0.55 + 0.6 * R(), 0.2 + 0.12 * R()]);
  return (y, an) => {
    const h = Math.max(0, y - 0.24), low = Math.exp(-h / 0.17), mid = Math.exp(-h / 0.55); let l = 0;
    for (const [a, g, w] of roots) { const d = Math.atan2(Math.sin(an - a), Math.cos(an - a)); l = Math.max(l, g * Math.exp(-((d / w) ** 2)) * low + 0.42 * g * Math.exp(-((d / (w * 1.7)) ** 2)) * mid); }
    return size * (0.5 * l + 0.1 * mid);
  };
}

/** Bir yol boyunca boru (gövde, dal). pts: [[x, y, z], …], rad: yarıçaplar. Kart koordinatı: (çevre 0…1, metre cinsinden yol). flare: rootFlare. */
export function tube(b, pts, rad, sides, col, sway, par = 0, flare = null) {
  let prev = null, len = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)];
    const t = norm([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    const ref = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const s1 = norm([t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]]);
    const s2 = [t[1] * s1[2] - t[2] * s1[1], t[2] * s1[0] - t[0] * s1[2], t[0] * s1[1] - t[1] * s1[0]];
    if (i) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    const ring = [];
    for (let k = 0; k <= sides; k++) {
      const an = (k / sides) * TAU, cs = Math.cos(an), sn = Math.sin(an), n = [s1[0] * cs + s2[0] * sn, s1[1] * cs + s2[1] * sn, s1[2] * cs + s2[2] * sn];
      let r = rad[i], nn = n;
      if (flare && p[1] < 2.6) {
        const a0 = Math.atan2(n[2], n[0]), f = flare(p[1], a0), da = (flare(p[1], a0 + 0.04) - flare(p[1], a0 - 0.04)) / 0.08, dy = (flare(p[1] + 0.03, a0) - flare(p[1] - 0.03, a0)) / 0.06;
        r += f; nn = norm([n[0] + Math.sin(a0) * da / r, n[1] - dy, n[2] - Math.cos(a0) * da / r]);
      }
      ring.push(b.v([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], nn, k / sides, len, col, 0, sway(p), 0, typeof par === 'function' ? par(i) : par));
    }
    if (prev) for (let k = 0; k < sides; k++) b.quad(prev[k], prev[k + 1], ring[k + 1], ring[k]);
    prev = ring;
  }
}

export const ONE = [1, 1, 1], BARK_C = lin('#4a3c30'), BARK_B = lin('#6f6a5e');
export const H_CON = 24, H_BRO = 17;

export const NOISE = /* glsl */ `
  float fHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fHash(i), fHash(i + vec2(1, 0)), f.x), mix(fHash(i + vec2(0, 1)), fHash(i + vec2(1, 1)), f.x), f.y); }
  float fNoiseP(vec2 p, float per) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
    return mix(mix(fHash(vec2(x0, i.y)), fHash(vec2(x1, i.y)), f.x), mix(fHash(vec2(x0, i.y + 1.0)), fHash(vec2(x1, i.y + 1.0)), f.x), f.y); }
  float fIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// Yaprakların arasından inen benekler: güneşe dik düzlemde, rüzgârla yavaşça oynayan bir maske. Yalnız yüzeylere (ve oyunculara: worlds.js) uygulanır; huzmeler görmez.
// uDapple: (pay, eşik, saat, gölgede kalan ışık). Benekler gölge haritasının üstüne biner: açıklıkta da yaprak gölgesi düşer.
export const DAPPLE = /* glsl */ `
  uniform vec4 uDapple; uniform vec3 uSunA, uSunB;
  float fDapple(vec3 p, float soft) {
    if (uDapple.x <= 0.0) return 1.0;
    if (distance(p, cameraPosition) > 38.0) return mix(1.0, 0.5 * uDapple.w + 0.62, uDapple.x);
    vec2 q = vec2(dot(p, uSunA), dot(p, uSunB)); float t = uDapple.z; vec2 w = vec2(sin(t * 0.7 + q.y * 0.5), cos(t * 0.53 + q.x * 0.4)) * 0.09, w2 = vec2(sin(t * 1.9 + q.y * 1.7), cos(t * 1.6 + q.x * 1.9)) * 0.03;
    float n = fNoise((q + w) * 0.62) * 0.5 + fNoise((q - w + w2) * 1.9 + 7.0) * 0.5; if (soft < 0.5) n = mix(n, fNoise((q + w + w2) * 4.3 + 3.0), 0.2);
    return mix(1.0, uDapple.w + (1.25 - uDapple.w) * smoothstep(uDapple.y - 0.05 * soft, uDapple.y + 0.07 + 0.12 * soft, n), uDapple.x);
  }`;
