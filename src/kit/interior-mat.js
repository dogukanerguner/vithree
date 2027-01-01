// İç mekân ve sokağın tek malzemesi: ahşap, kumaş, sıva, duvar kâğıdı, karo, tuğla, taş, yaprak… aynı gölgelendiricide, köşedeki numaraya göre
// (interior-kit.js → MAT). Tek program: bir oda birkaç çizim çağrısıdır ve yazılımsal GL'de bir kez derlenir.
// Işık: köşeye pişmiş dolaylı ışık (aIrr) + canlı güneş (gölgeli) + oyuncuların pencere ışığını kesmesi (ana ışığın gölgesi) + odanın yansıma küpü.
import * as THREE from 'three';
import { outputDensity, targetDensity } from '../core/text.js';
import { paintView } from './interior-view.js';

const NOISE = /* glsl */ `
  float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm2(vec2 p) { return 0.5 * vn2(p) + 0.3 * vn2(p * 2.03 + 7.1) + 0.2 * vn2(p * 4.1 + 3.7); }`;
export const ROOM_NOISE = NOISE;

// Rüzgâr: yapraklar (10) yükseldikçe, ince kumaş (18) kendi payı (aLoc.z) kadar oynar. Yer yalnız konumdan ve saatten gelir.
export const SWAY = /* glsl */ `if (uWind > 0.0) { float sid = floor(aMat.x + 0.5); vec3 q = position;
        if (sid == 10.0) { float a = uWind * smoothstep(1.2, 4.0, q.y); transformed += a * vec3(0.034 * sin(uTime * 1.25 + q.x * 0.8 + q.z * 0.6) + 0.016 * sin(uTime * 4.1 + q.x * 9.0 + q.y * 7.0), 0.014 * sin(uTime * 3.3 + q.z * 8.0 + q.x * 5.0), 0.022 * sin(uTime * 1.05 + q.z * 0.9 + q.y)); }
        else if (sid == 18.0) { float w = aLoc.z * uWind; transformed += normal * w * (sin(uTime * 1.9 + aLoc.x * 2.6 + aMat.w) + 0.45 * sin(uTime * 3.7 + aLoc.x * 5.2 - aLoc.y * 4.0 + aMat.w * 2.0)); } }`;

// Yüzey: renk (k), pürüz (rg), kabartma yüksekliği (hb, birim), metal (mt), parlaklık (gl), yarı saydamlık (tr), ıslaklık (wt).
export const SURFACE = /* glsl */ `
  float gwood(vec3 p, float sd, out float fine) { // damar boyuna (x) akar
    float w = vn(vec3(p.x * 0.9 + sd, p.yz * 3.0 + sd)) * 2.0, ring = vn(vec3(p.x * 0.7, (p.yz + w * 0.12) * 17.0) + sd); fine = vn(vec3(p.x * 5.0, p.yz * 120.0) + sd);
    return ring; }
  void surface(vec4 M, vec3 L, vec3 P, vec3 N, float px, inout vec3 k, inout float rg, out float hb, out float mt, out float gl, out float tr, out float wt, inout float fl) {
    hb = 0.0; mt = 0.0; gl = 0.0; tr = 0.0; wt = 0.0; fl = 0.0; float id = M.x, sd = M.w * 3.17, near = 1.0 - smoothstep(0.004, 0.012, px), mid = 1.0 - smoothstep(0.012, 0.05, px), fin = 1.0 - smoothstep(0.0008, 0.002, px) /* en ince katman: piksel 1–2 mm'nin altına inince açılır (4K, yakın çekim); 1080 geniş çekimde yoktur, ortalaması 1'dir */;
    if (id < 0.5) { float n = vn(L * 9.0 + sd); k *= 0.96 + 0.08 * n; rg += 0.10 * (vn(L * 26.0 + sd) - 0.5); if (fin > 0.0) { float pf = vn(L * 210.0 + sd); k *= 1.0 + 0.10 * (pf - 0.5) * fin; hb = 0.0003 * pf * fin; } /* boyanın portakal kabuğu */ }
    else if (id < 1.5) { float f, g = gwood(L, sd, f); k *= mix(1.0, mix(0.62, 1.16, g) * (0.90 + 0.20 * f), 0.45 + 0.4 * mid); k *= 0.92 + 0.16 * h21(vec2(sd, 1.7)); rg += 0.16 * (f - 0.5) + 0.10 * (g - 0.5); hb = 0.0006 * f * near; }
    else if (id < 2.5 || id > 17.5) { // kumaş; 18: rüzgârda oynayan ince kumaş (ışığı geçirir)
      tr = id > 17.5 ? 0.75 : 0.0;
      vec3 a = abs(N); vec2 q = L.xy; if (M.z > 9.5) q = L.xy; float big = vn(L * 3.0 + sd), nap = vn(L * 46.0 + sd); vec2 w = q * 520.0; float weave = (sin(w.x) * sin(w.y)) * 0.5 + 0.5, fine = 1.0 - smoothstep(0.0012, 0.0035, px);
      if (M.z > 0.5 && M.z < 1.5) k *= mix(1.0, 0.68, smoothstep(0.42, 0.5, abs(fract(q.x * 7.0) - 0.5) * 2.0 * 0.5 + 0.02) );
      else if (M.z > 1.5 && M.z < 2.5) { vec2 c = smoothstep(vec2(0.46), vec2(0.5), abs(fract(q * 3.6) - 0.5) * 1.0 + 0.24); k *= mix(1.0, 0.66, 0.5 * (c.x + c.y)); }
      else if (M.z > 2.5 && M.z < 3.5) { vec2 c = fract(q * 4.4 + vec2(0.5 * mod(floor(q.y * 4.4), 2.0), 0.0)) - 0.5; k = mix(k, k * 0.4 + 0.5, 1.0 - smoothstep(0.14, 0.17, length(c))); }
      else if (M.z > 3.5 && M.z < 4.5) { float r = abs(fract(L.y * 26.0) - 0.5) * 2.0; hb += 0.006 * r * mid; k *= 0.80 + 0.24 * r; }
      k *= (0.90 + 0.14 * big) * (0.88 + 0.20 * nap); k *= mix(1.0, 0.84 + 0.24 * weave, fine); if (fin > 0.0) { float fz = vn(L * 330.0 + sd); k *= 1.0 + 0.16 * (fz - 0.5) * fin; hb += 0.0004 * fz * fin; } /* ipliğin tüyü */ hb += (0.0006 * weave) * fine + 0.0022 * nap * mid; fl = 1.0; }
    else if (id < 3.5) { k *= 0.97 + 0.05 * vn(L * 7.0 + sd); rg += 0.05 * vn(L * 14.0 + sd); }
    else if (id < 4.5) { mt = 1.0; rg += 0.12 * (vn(vec3(L.x * 3.0, L.yz * 60.0) + sd) - 0.5) + 0.10 * (vn(L * 6.0 + sd) - 0.4); }
    else if (id < 5.5) { // sıva ya da duvar kâğıdı: L.xy duvar üzerinde
      vec2 q = L.xy; float n = fbm2(q * 1.3 + sd), g = vn2(q * 42.0); k *= 0.95 + 0.09 * n; hb = 0.0016 * g * near + 0.004 * vn2(q * 7.0);
      if (fin > 0.0) { float pf = vn2(q * 260.0) * 0.6 + vn2(q * 95.0 + 2.3) * 0.4, tw = vn2(vec2(q.x * 14.0, q.y * 150.0) + sd); k *= 1.0 + (0.14 * (pf - 0.5) + 0.05 * (tw - 0.5)) * fin; hb += (0.0005 * pf + 0.0004 * tw) * fin; rg += 0.10 * (pf - 0.5) * fin; } /* sıvanın kumu ve rulonun izi */
      if (M.z > 0.5 && M.z < 1.5) { float s = abs(fract(q.x * 2.6) - 0.5) * 2.0; k *= mix(0.90, 1.05, smoothstep(0.47, 0.53, s)); float t = abs(s - 0.5); k *= 1.0 - 0.10 * (1.0 - smoothstep(0.02, 0.05, abs(t - 0.09))); }
      else if (M.z > 1.5 && M.z < 2.5) { // dallı yaprak
        vec2 c = q * 2.1; c.x += 0.5 * mod(floor(c.y), 2.0); vec2 id2 = floor(c); c = fract(c) - 0.5; float a = 0.0; for (int i = 0; i < 5; i++) { float t = float(i) * 1.2566 + 0.3 + 6.28 * h21(id2) * 0.12, ca = cos(t), sa = sin(t); vec2 d = mat2(ca, -sa, sa, ca) * c - vec2(0.19, 0.0); a = max(a, 1.0 - smoothstep(0.85, 1.0, length(d / vec2(0.15, 0.052)) * 1.0)); } a = max(a, 1.0 - smoothstep(0.035, 0.045, length(c))); k *= mix(1.0, 0.82, a); }
      else if (M.z > 2.5 && M.z < 3.5) { vec2 c = fract(q * vec2(3.0, 3.0) + vec2(0.5 * mod(floor(q.y * 3.0), 2.0), 0.0)) - 0.5; k *= mix(1.10, 1.0, smoothstep(0.05, 0.065, length(c))); }
      else if (M.z > 3.5 && M.z < 4.5) { // yatay tahta kaplama
        float r = fract(q.y * 2.5), e = min(r, 1.0 - r), f, w = gwood(vec3(q.x, floor(q.y * 2.5) * 0.7, r * 0.1), sd + floor(q.y * 2.5) * 5.1, f); k *= mix(0.72, 1.12, w) * (0.92 + 0.16 * f) * (0.88 + 0.22 * h21(vec2(floor(q.y * 2.5), sd))); k *= 1.0 - 0.55 * (1.0 - smoothstep(0.008, 0.03, e)); hb = 0.010 * smoothstep(0.0, 0.05, e) * mid; } }
    else if (id < 6.5) { // döşeme tahtası (dünya x boyunca)
      float W = 0.155, r = P.z / W, row = floor(r), len = 1.75, c = P.x / len + 0.37 * row + 0.31 * h21(vec2(row, 3.0)), pl = floor(c), t = h21(vec2(row, pl) + 0.5), fr = fract(r), fc = fract(c), f, g = gwood(vec3(P.x, fr * W, 0.0) + vec3(t * 40.0, 0.0, 0.0), t * 61.0 + sd, f);
      k *= mix(0.78, 1.14, t) * mix(1.0, mix(0.70, 1.12, g) * (0.90 + 0.20 * f), 0.35 + 0.6 * mid); k = mix(k, k * vec3(1.10, 0.96, 0.80), h21(vec2(pl, row) + 9.0) * 0.6);
      float e = min(min(fr, 1.0 - fr) * W, min(fc, 1.0 - fc) * len), aa = max(px, 0.002), gap = 1.0 - smoothstep(0.0, 0.004 + aa, e); k *= 1.0 - 0.55 * gap * min(1.0, 0.0045 / aa); hb = (0.004 * smoothstep(0.0, 0.010, e) + 0.0005 * f + 0.0016 * (t - 0.5) * smoothstep(0.0, 0.010, e)) * mid; rg += 0.16 * (f - 0.5) + 0.22 * (fbm2(P.xz * 1.9) - 0.35) + 0.08 * (t - 0.5) + 0.4 * gap; }
    else if (id < 7.5) { // karo: p 0 düz, 1 dama, 2 küçük duvar karosu (L.xy)
      vec2 q = M.z > 1.5 ? L.xy * vec2(3.3, 6.6) : P.xz * (M.z > 0.5 ? 2.0 : 1.6); if (M.z > 1.5) q.x += 0.5 * mod(floor(q.y), 2.0); vec2 i2 = floor(q), f2 = fract(q); float t = h21(i2 + sd), e = min(min(f2.x, 1.0 - f2.x), min(f2.y, 1.0 - f2.y)), aa = max(px * 3.0, 0.01), gap = 1.0 - smoothstep(0.012, 0.022 + aa, e);
      if (M.z > 0.5 && M.z < 1.5) k = mix(k, vec3(0.80, 0.76, 0.68), mod(i2.x + i2.y, 2.0)); k *= 0.90 + 0.16 * t; k *= 0.94 + 0.10 * fbm2(P.xz * 5.0 + t * 7.0 + L.xy); k = mix(k, vec3(0.42, 0.39, 0.35), gap * 0.8); hb = 0.005 * smoothstep(0.0, 0.05, e) * mid + 0.002 * vn2(q * 1.3); rg += 0.5 * gap + 0.10 * (vn2(q * 3.0) - 0.4); }
    else if (id < 8.5) { // halı: L.xy, −1 … 1; k ana renk, kenar ve motif ondan türer
      vec2 q = L.xy; float n = vn2(q * 90.0), b = max(abs(q.x), abs(q.y)); vec3 k2 = mix(k * 0.42, vec3(0.74, 0.66, 0.53), 0.66) /* motif ve kenar: lambanın altında patlamasın diye krem biraz koyu */, k3 = k.gbr * 0.6 + k * 0.25;
      if (M.z < 0.5) { b = length(q); float s = abs(fract(b * 5.0) - 0.5) * 2.0; k = mix(k, k2, 0.7 * smoothstep(0.42, 0.5, s)); } // örgü yuvarlak (0.7: halkalar hedef tahtası gibi sert durmasın)
      else if (M.z < 1.5) { float edge = smoothstep(0.80, 0.81, b) * (1.0 - smoothstep(0.90, 0.91, b)); vec2 c = fract(q * vec2(4.0, 3.0)) - 0.5; float d = abs(c.x) + abs(c.y); float m = smoothstep(0.36, 0.38, d) * (1.0 - smoothstep(0.44, 0.46, d)) + (1.0 - smoothstep(0.13, 0.15, d)); k = mix(k, k2, max(edge, m * (1.0 - step(0.80, b)))); k = mix(k, k3, (1.0 - smoothstep(0.05, 0.07, d)) * (1.0 - step(0.8, b))); }
      else { float s = fract(q.x * 6.0); k = mix(k, k2, smoothstep(0.62, 0.64, s) * (1.0 - smoothstep(0.90, 0.92, s))); }
      k *= 0.72 + 0.46 * n; hb = 0.010 * n * mid; if (fin > 0.0) { float tf = vn2(q * 420.0); k *= 1.0 + 0.24 * (tf - 0.5) * fin; hb += 0.0012 * tf * fin; } /* halının tek tek ilmekleri */ fl = 1.0; }
    else if (id < 9.5) { k *= 1.0; }
    else if (id < 10.5) { k *= 0.80 + 0.4 * vn(P * 4.0 + sd); float v = abs(L.x - 0.5); k *= 1.0 + 0.35 * (1.0 - smoothstep(0.0, 0.05, v)) * near; tr = 0.55; }
    else if (id < 11.5) { gl = M.z; k *= 1.0; }
    else if (id < 12.5) { float c = vn(L * 40.0 + sd); k *= 0.84 + 0.28 * vn(L * 5.0 + sd); hb = 0.0022 * c * mid; rg += 0.18 * (c - 0.5); }
    else if (id < 13.5) { // tuğla (L.xy)
      vec2 q = L.xy * vec2(3.4, 9.6); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 i2 = floor(q), f2 = fract(q); /* Derzin yumuşaması kenarın iki yanına eşit açılır: ortalama derz payı uzaklıkla değişmez (tek yana açılınca uzak duvar derz rengine kayıyor, 1080 kare 4K'dan koyu çıkıyordu). Taş pikselden küçülünce ton ve derz ortalamaya iner: hareli desen kalmaz. */
      float t = h21(i2 + sd), aa = max(px * 5.0, 0.02), bw = 0.02 + 0.5 * min(aa, 0.5), bfar = smoothstep(0.2, 0.6, aa), e = min(min(f2.x, 1.0 - f2.x) * 2.8, min(f2.y, 1.0 - f2.y)), gap = mix(1.0 - smoothstep(0.08 - bw, 0.08 + bw, e), 0.21, bfar); t = mix(t, 0.5, bfar); k *= mix(0.62, 1.22, t) * (0.86 + 0.26 * vn2(q * 6.0)); k = mix(k, vec3(0.55, 0.50, 0.44), gap * 0.8); hb = (0.010 * smoothstep(0.02, 0.16, e) + 0.004 * vn2(q * 8.0)) * mid; }
    else if (id < 14.5) { // kaldırım taşı: p 0 büyük levha, 1 yay yay döşenmiş parke taşı. Yükseklik derzde hep sıfırdır: komşu taşlar arasında sıçramaz
      bool cob = M.z > 0.5; float xf = fract(P.x / 1.9) - 0.5, zz = P.z + (cob ? 1.5 * xf * xf : 0.0); vec2 q = cob ? vec2(P.x * 5.1, zz * 5.9) : P.xz * vec2(0.9, 1.25); float row = floor(q.y); q.x += (cob ? 0.5 : 0.37) * mod(row, 2.0) + (cob ? 0.34 * (h21(vec2(row, 5.0)) - 0.5) : 0.0);
      vec2 i2 = floor(q), f2 = abs(fract(q) - 0.5); float t = h21(i2 + 2.0), t2 = h21(i2 + 9.3), rr = cob ? 0.17 : 0.04, e = rr - length(max(f2 - (0.5 - rr), 0.0)) + min(max(f2.x, f2.y) - (0.5 - rr), 0.0) * -1.0, sc = cob ? 1.0 : 0.30, aa = clamp(px * 5.0, 0.012, 0.3), far = smoothstep(0.15, 0.5, px * 5.0), fine = 1.0 - smoothstep(0.0012, 0.0035, px);
      /* Taşın kenarı düz bir yay değildir: yakında kırık, yenik (yalnız kabartmanın göründüğü uzaklıkta). */
      e -= 0.03 * (vn2(P.xz * 43.0 + 1.7) - 0.5) * mid;
      /* Derz: yumuşama kenarın iki yanına eşit açılır, ortalama derz payı uzaklıkla değişmez (bkz. tuğla); taş pikselden küçülünce derz ve taşın tonu ortalamaya iner. */
      float gc = 0.045 * sc + 0.0078, gap = mix(1.0 - smoothstep(gc - aa * 0.65, gc + aa * 0.65, e), cob ? 0.212 : 0.084, far); t = mix(t, 0.5, far);
      float n = fbm2(P.xz * 7.0), wide = vn2(P.xz * 0.5 + 4.0); k *= mix(0.78, 1.14, t) * (0.88 + 0.24 * n) * (0.90 + 0.20 * wide); k = mix(k, k * mix(vec3(1.12, 0.94, 0.80), vec3(0.90, 0.98, 1.06), step(0.62, t2)), 0.65 * abs(t2 - 0.62) * 1.6); k = mix(k, k * vec3(0.52, 0.48, 0.43), gap * (cob ? 0.85 : 0.6)); if (!cob) k *= 0.96;
      if (cob && uZebra.z > 0.0) { vec2 z = P.xz - uZebra.xy; float st = abs(fract(z.y / 1.0) - 0.5), m = (1.0 - smoothstep(uZebra.z - 0.02, uZebra.z + 0.02, abs(z.x))) * step(0.0, z.y) * step(z.y, uZebra.w) * smoothstep(0.24, 0.26, st); if (m > 0.0) m *= smoothstep(0.30, 0.52, fbm2(P.xz * 5.0) + 0.22 * vn2(P.xz * 31.0)) * (1.0 - 0.55 * gap); k = mix(k, vec3(0.80, 0.78, 0.72), 0.86 * m); }
      /* En ince katman: taşın gözenekleri ve benekleri. Ortalaması 1'dir ve piksel ayak izi 1–3 mm'nin altına inince açılır: 1080 geniş çekimde görünmez, 4K'da ve yakın çekimde taşa doku verir. */
      float pit = vn2(P.xz * 190.0) * 0.55 + vn2(P.xz * 67.0 + 3.1) * 0.45; k *= mix(1.0, 0.84 + 0.32 * pit, fine * (1.0 - gap));
      float dome = smoothstep(0.0, cob ? 0.26 : 0.05, e); hb = ((cob ? 0.010 : 0.005) * dome * (0.8 + 0.4 * t) + 0.0016 * vn2(P.xz * 34.0) * dome) * mid + 0.0009 * pit * dome * fine; rg += 0.10 * (n - 0.5) + 0.15 * gap; wt = 1.0 - 0.75 * gap; }
    else if (id < 15.5) { rg = 0.04; k *= 0.5 + 0.5 * vn(L * 2.0 + sd); fl = -1.0; }
    else if (id < 16.5) { rg = 0.04; hb = 0.004 * vn(vec3(P.xz * 6.0, sd)); }
    else { float n = vn2(P.xz * 60.0); k *= (0.80 + 0.36 * fbm2(P.xz * 1.1)) * (0.75 + 0.5 * n); hb = 0.006 * n * mid; wt = 1.0; }
  }`;

/**
 * Malzemeyi kurar. o: { atlas: doku, sun: güneş var mı (ışık sırası: güneş, ana ışık), box: yansıma küpünün duvarları [min, max, merkez], wet: ıslak zemin (0–1) }.
 * uniforms: { uMirror, uMirrorM, uMirrorK, uShade, uTime, … } mirror ve güncelleme için dışarı verilir.
 */
export function roomMaterial({ atlas, sun, box, wet = 0, mean = 0.3, spec = 1, rain = 0, snow = 0, wind = 0, zebra = null, haze = null }) {
  const U = { uAtlas: { value: atlas }, uBoxA: { value: new THREE.Vector3(...box[0]) }, uBoxB: { value: new THREE.Vector3(...box[1]) }, uBoxC: { value: new THREE.Vector3(...box[2]) }, uMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uKnee: { value: 0 }, uMirrorK: { value: 0 }, uShade: { value: 0.8 }, uWet: { value: wet }, uMean: { value: mean }, uSpec: { value: spec }, uTime: { value: 0 }, uRain: { value: rain }, uSnow: { value: snow }, uGlow: { value: 1 }, uWind: { value: wind }, uZebra: { value: new THREE.Vector4(...(zebra ?? [0, 0, 0, 0])) }, uRoof: { value: null }, uRoofB: { value: new THREE.Vector4(0, 0, 0, 0) }, uHaze: { value: new THREE.Vector4(...(haze ?? [0, 0, 0, 0])) } };
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aCol, aLoc, aIrr; attribute vec4 aMat; uniform float uTime, uWind; varying vec3 vCol, vLoc, vWP, vWN; centroid varying vec3 vIrr; varying vec4 vMat;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCol = aCol; vLoc = aLoc; vIrr = aIrr; vMat = aMat; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCol, vLoc, vWP, vWN; centroid varying vec3 vIrr; varying vec4 vMat; /* centroid: ince kıvrımın kenarında değer üçgenin dışına uzatılmaz (ışık eksiye düşüp perdede kara noktalar bırakıyordu) */
      uniform sampler2D uAtlas, uMirror; uniform mat4 uMirrorM; uniform vec3 uBoxA, uBoxB, uBoxC; uniform float uKnee, uMirrorK, uShade, uWet, uMean, uSpec, uTime, uRain, uSnow, uGlow; uniform sampler2D uRoof; uniform vec4 uRoofB, uZebra, uHaze;
      ${NOISE}${SURFACE}`)
      .replace('#include <color_fragment>', `vec4 sM = vec4(floor(vMat.x + 0.5), vMat.yzw); vec3 sN = normalize(vWN); float sPx = length(fwidth(vWP)) * 0.7, sR = sM.y, sH, sMt, sGl, sTr, sWt, sFl; vec3 sK = vCol;
        if (abs(sM.x - 9.0) < 0.5) { vec4 tx = texture2D(uAtlas, vLoc.xy); if (tx.a < 0.5) discard; sK *= tx.rgb; }
        surface(sM, vLoc, vWP, sN, sPx, sK, sR, sH, sMt, sGl, sTr, sWt, sFl);
        float sOpen = 1.0; if (uRoofB.z > 0.0) { vec2 ru = (vWP.xz - uRoofB.xy) * uRoofB.zw; if (all(greaterThan(ru, vec2(0.0))) && all(lessThan(ru, vec2(1.0)))) sOpen = smoothstep(-0.34, -0.10, vWP.y - textureLod(uRoof, ru, 0.0).r); } // üstü açık mı: tente, saçak ve çatı altı kuru kalır
        float sPud = 0.0; if (uWet > 0.0 && sN.y > 0.7) { float pd = fbm2(vWP.xz * 0.42 + 3.0) + 0.10 * vn2(vWP.xz * 3.0), wv = uWet * mix(0.30, 1.0, sOpen); sPud = sWt * wv * smoothstep(0.50, 0.60, pd) * smoothstep(0.4, 0.9, sOpen); sK *= mix(1.0, 0.55, wv * 0.9); sR = mix(mix(sR, 0.27, wv * 0.9), 0.05, sPud); sH = mix(sH * (1.0 - 0.55 * wv), 0.0, sPud);
          if (uRain > 0.0 && sOpen > 0.5) { vec2 rp = vWP.xz * 2.6; float rh = 0.0; for (int i = 0; i < 2; i++) { vec2 c = floor(rp), f = fract(rp) - 0.5; float t = fract(uTime * 1.25 + h21(c + float(i) * 17.0)), d = length(f - (vec2(h21(c + 3.1), h21(c + 8.7)) - 0.5) * 0.3), w = d - t * 0.36; rh += sin(clamp(w * 46.0, -6.2832, 6.2832)) * (1.0 - t) * smoothstep(0.5, 0.36, d); rp = rp * 1.37 + 5.3; } sH += 0.0011 * rh * sPud * (1.0 - smoothstep(0.006, 0.02, sPx)); } }
        if (uSnow > 0.0 && sM.x < 8.5 || uSnow > 0.0 && sM.x > 9.5 || uSnow > 0.0 && sM.z < 1.5) { float sw = uSnow * smoothstep(0.50, 0.78, sN.y + 0.25 * (vn2(vWP.xz * 5.0) - 0.5)) * sOpen; if (sWt > 0.0) sw *= mix(0.45, 1.0, smoothstep(0.30, 0.52, fbm2(vWP.xz * 0.9) + 0.35 * uSnow)); else if (sFl > -0.5) sw = max(sw, uSnow * sOpen * 0.35 * smoothstep(0.45, 0.75, vn(vWP * 9.0)) * smoothstep(-0.2, 0.5, sN.y)); sK = mix(sK, vec3(0.86, 0.90, 0.96) * (0.95 + 0.05 * vn2(vWP.xz * 60.0)), sw); sR = mix(sR, 0.85, sw); sH = mix(sH, 0.010 * vn2(vWP.xz * 11.0) * (1.0 - smoothstep(0.01, 0.05, sPx)), sw); sMt *= 1.0 - sw; sPud *= 1.0 - sw; sTr *= 1.0 - sw; }
        diffuseColor.rgb = sK;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sR, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMt;')
      .replace('#include <normal_fragment_maps>', `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(sH) * r1 + dFdy(sH) * r2); gr = abs(det) * normal - gr; if (dot(gr, gr) > 0.0) normal = normalize(gr); /* kenardan gorulen yuzde det sifirdir: normalize(0) yazilimsal GL'de sayi degildir */ }`)
      .replace('#include <lights_fragment_begin>', /* glsl */ `
        vec3 geometryPosition = -vViewPosition, geometryNormal = normal, geometryViewDir = normalize(vViewPosition), geometryClearcoatNormal = vec3(0.0);
        float dotNVms = saturate(dot(normal, geometryViewDir)); material.dfg = textureLod(dfgLUT, vec2(material.roughness, dotNVms), 0.0).rg; material.multiScatteringCompensation = vec3(1.0);
        vec3 vI = max(vIrr, vec3(0.0)); float il = dot(vI, vec3(0.2126, 0.7152, 0.0722)) / uMean; vec3 irr = vI * (il > 2.2 ? (2.2 + (il - 2.2) / (1.0 + (il - 2.2) * 0.45)) / il : 1.0); /* lambanın ve pencerenin dibi beyaza boğulmasın */
        /* ışık almayan köşe de büsbütün kara değildir: gözün uyumu orada biçimi seçer (gece kitaplığın bir yanı simsiyah bir boşluktu). Pay yalnız ortalamanın çok altında işler. vI: aradeğerlenen ışık üçgenin kenarında eksiye düşebilir; exp o zaman patlar ve tek piksel, ortam ışığı üzerinden oyuncuları bembeyaz yapar. */
        irr += uMean * vec3(0.11, 0.12, 0.17) * exp(-5.0 * il); IncidentLight directLight;
        #define KEY ${sun ? 1 : 0}
        { // ana ışık: yönü kabartmayı okutur, gölgesi yalnız oyuncularındır
          vec3 kd = directionalLights[KEY].direction; float a = dot(normal, kd) - dot(nonPerturbedNormal, kd); irr *= clamp(1.0 + 0.9 * a, 0.3, 1.9);
          
          #ifdef USE_SHADOWMAP
          vec4 sc = vDirectionalShadowCoord[KEY]; sc.xyz /= sc.w; if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0)))) { float s = 0.0, ph = interleavedGradientNoise(gl_FragCoord.xy) * PI2; for (int i = 0; i < 16; i++) s += texture(directionalShadowMap[KEY], vec3(sc.xy + vogelDiskSample(i, 16, ph) * 0.011, sc.z - 0.0015)); s /= 16.0; /* 16 örnek, 10 cm'lik daire (harita 512: bkz. roomLights): örnekler daireyi örter, gölge benek benek kalmaz */
            /* Temasta sertleşen gölge: gölgeyi düşüren şey yere yakınsa (ayakkabı, pati, bilek) yarı gölge dardır. Alıcı ışığa doğru 30 cm kaldırılıp yeniden sorulur: aydınlanan pay
               yakındaki engelin payıdır; o kadarı dar daireyle (2,5 cm) örneklenir. Baş ve gövdenin uzağa düşen gölgesi geniş kalır; ayağın dibinde gölge ayağa değer. */
            if (s < 0.995) { float sN = 0.0, sT = 0.0; for (int i = 0; i < 8; i++) { vec2 o = vogelDiskSample(i, 8, ph + 1.7); sN += texture(directionalShadowMap[KEY], vec3(sc.xy + o * 0.011, sc.z - 0.0143)); sT += texture(directionalShadowMap[KEY], vec3(sc.xy + o * 0.0028, sc.z - 0.0015)); } float nearK = saturate((sN / 8.0 - s) / max(1.0 - s, 0.02)); s = mix(s, sT / 8.0, nearK); }
            /* Uzaktaki engelin gölgesi dağılır: oyuncunun arkadaki duvara düşen gölgesi kesilmiş bir siluet değil, geniş ve açık bir lekedir. Engel 1,2 metreden uzaktaysa payı 70 cm'lik
               daireden okunur ve yarıya iner (ışık kaynağı o uzaklıkta noktadan çok bir yüzeydir). */
            { float sA = 0.0, sB = 0.0; for (int i = 0; i < 16; i++) { vec2 o = vogelDiskSample(i, 16, ph + 0.9); sA += texture(directionalShadowMap[KEY], vec3(sc.xy + o * 0.036, sc.z - 0.05)); if (s < 0.995 && i < 8) sB += texture(directionalShadowMap[KEY], vec3(sc.xy + o * 1.41 * 0.011, sc.z - 0.05)); }
              float far = s < 0.995 ? 1.0 - sB / 8.0 : 0.0; s = min(1.0, s + far) - 0.5 * (1.0 - sA / 16.0) * (1.0 - saturate(1.0 - s - far)); }
            irr *= mix(1.0, s, uShade * (0.35 + 0.65 * saturate(dot(nonPerturbedNormal, kd) + 0.25))); }
          #endif

        }
        ${sun ? `directLight.color = directionalLights[0].color; directLight.direction = directionalLights[0].direction; directLight.visible = true;
        {
          #ifdef USE_SHADOWMAP
          float sh = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]); directLight.color *= sh;
          #endif
          { vec2 od = max(vWP.xz - uBoxB.xz, uBoxA.xz - vWP.xz); directLight.color *= (1.0 - smoothstep(0.3, 0.5, max(od.x, od.y))) * (1.0 - smoothstep(-0.06, -0.03, vWP.z - uBoxB.z)); } /* duvarın dışına güneş düşmez (orada gölge haritası yoktur) */

          RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          if (sTr > 0.0) reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(0.9, 1.1, 0.5) * sTr * saturate(-dot(normal, directLight.direction)) * RECIPROCAL_PI; }` : ''}
        reflectedLight.indirectDiffuse += irr * material.diffuseContribution;
        if (sFl > 0.0) reflectedLight.indirectDiffuse += irr * diffuseColor.rgb * 0.45 * pow(1.0 - dotNVms, 3.0); // kumaşın tüyü kenarda parlar
        float lum = dot(vI, vec3(0.2126, 0.7152, 0.0722)), occ = clamp(lum / uMean, 0.12, 1.25);
        #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
        { vec3 R = transformDirectionByInverseViewMatrix(normalize(mix(reflect(-geometryViewDir, normal), normal, pow4(material.roughness))), viewMatrix); vec3 q = ((step(vec3(0.0), R) * (uBoxB - uBoxA) + uBoxA) - vWP) / (abs(R) + 1e-4) * (step(vec3(0.0), R) * 2.0 - 1.0); float tt = max(0.0, min(q.x, min(q.y, q.z))); vec3 dir = vWP + R * tt - uBoxC;
          vec3 rad = textureLod(envMap, dir, roughnessToMip(material.roughness)).rgb * uSpec; float mk = uMirrorK * smoothstep(0.75, 0.95, sN.y) * step(vWP.y, 0.03) * ((abs(sM.x - 6.5) < 0.8 || abs(sM.x - 14.0) < 0.5 || sM.x > 16.5) ? 1.0 : 0.0) * (1.0 - smoothstep(0.35, 0.75, material.roughness));
          if (mk > 0.0) { vec4 mc = uMirrorM * vec4(vWP, 1.0); vec2 uv = mc.xy / mc.w, wob = vec2(vn2(vWP.xz * 4.0), vn2(vWP.xz * 4.0 + 19.0)) - 0.5; // ıslak taş görüntüyü dikey uzatır; kabartmanın ekran türevi okunmaz, yakında kıymık kıymık bölünürdü
            float sp = material.roughness * 0.10, lod = material.roughness * 6.0 + 0.5; uv += wob * vec2(0.010, 0.022) * step(0.5, uWet) + vec2(0.0, sH * 0.8); vec3 ms = vec3(0.0); for (int i = 0; i < 3; i++) ms += textureLod(uMirror, uv + vec2(0.0, (float(i) - 1.0) * sp * 1.4), lod).rgb * (i == 1 ? 0.4 : 0.3); rad = mix(rad, ms, mk); occ = mix(occ, 1.0, mk); }
          reflectedLight.indirectSpecular += rad * (material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y) * occ; }
        #endif
        totalEmissiveRadiance += diffuseColor.rgb * sGl * uGlow; if (sGl > 0.0) reflectedLight.indirectDiffuse *= 0.4;`)
      .replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '')
      .replace('#include <opaque_fragment>', `if (uKnee > 0.0 && sGl <= 0.0) { /* güneşteki ak örtü, perde ve duvar: dizin üstü yumuşakça bastırılır; kumaşın dokusu kalır, parlama (bloom) onu sise boğmaz */ float ol = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) / uKnee; if (ol > 1.0) outgoingLight *= (1.0 + (ol - 1.0) / (1.0 + (ol - 1.0) * 1.4)) / ol; }
` + 'if (uHaze.w > 0.0) outgoingLight = mix(uHaze.rgb, outgoingLight, exp(-uHaze.w * max(0.0, length(vViewPosition) - 9.0)));\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `vithree-room|${!!sun}`;
  m.shadowSide = THREE.DoubleSide;
  return { material: m, uniforms: U };
}

// ─────────────────────────────────────────── Pencerenin ardı ───────────────────────────────────────────

/** Günün saatine ve havaya göre dışarısı. glow: camın ekrandaki parlaklığı (aydınlatmaya giren ışık ayrıdır). */
export const OUTSIDE = {
  morning: { top: '#7fa9d8', low: '#f6dcbc', tint: [1.08, 0.94, 0.78], sun: '#ffe2b0', glow: 1.0, lit: 0, stars: 0 },
  day: { top: '#5b98dc', low: '#d6e8f4', tint: [1.12, 1.08, 1.0], sun: '#fff6e0', glow: 1.0, lit: 0, stars: 0 },
  evening: { top: '#56609c', low: '#ffa862', tint: [0.72, 0.46, 0.40], sun: '#ffb070', glow: 0.85, lit: 0.75, stars: 0 },
  night: { top: '#0b1430', low: '#27386a', tint: [0.10, 0.145, 0.30], sun: '#8fa8e0', glow: 0.55, lit: 1, stars: 1 },
};
/** Pencere camı: ardındaki manzarayı ışın izleyerek çizer (gök, bulut, ağaçlar, evler; camda yağmur damlası, dışarıda kar). Paralaks doğrudur. */
export function paneMaterial({ time = 'day', view = 'garden', weather = null, seed = 1, amount = 1, gain = 1, far = false }) { // far: yalnız gök ve en uzak katman (yakını interior-outside.js kurar)
  const O = OUTSIDE[time], c = (h) => ({ value: new THREE.Color(h) }), rain = weather === 'rain', snow = weather === 'snow', dull = rain ? 0.85 : snow ? 0.7 : 0, W = far ? 0 : 1, V = paintView(view, seed);
  return new THREE.ShaderMaterial({
    uniforms: { uTop: c(O.top), uLow: c(O.low), uSunC: c(O.sun), uTint: { value: new THREE.Vector3(...O.tint).multiplyScalar(rain ? 0.72 : 1) }, uMap: { value: V.map }, uLitMap: { value: V.lit }, uLayer: { value: V.layers }, uGlow: { value: O.glow * gain * (rain ? 0.75 : 1) }, uLit: { value: Math.max(O.lit, rain ? 0.45 : 0) }, uStars: { value: O.stars * (1 - dull) }, uDull: { value: dull }, uRain: { value: rain ? W * Math.min(1.5, amount) : 0 }, uSnow: { value: snow ? W * Math.min(1.5, amount) : 0 }, uSeed: { value: (seed % 97) + 0.5 }, uTime: { value: 0 } }, defines: { LAYERS: far ? 1 : 3 },
    vertexShader: 'attribute vec3 aN, aU; varying vec3 vP, vN, vU; varying vec2 vQ; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = aN; vU = aU; vQ = uv; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uLow, uSunC, uTint; uniform sampler2D uMap, uLitMap; uniform vec4 uLayer[3]; uniform float uGlow, uLit, uStars, uDull, uRain, uSnow, uSeed, uTime; varying vec3 vP, vN, vU; varying vec2 vQ;
      ${NOISE}
      vec3 outside(vec3 o, vec3 d) { // o: camdaki nokta (yerel u, y, derinlik), d: yön (yerel, z dışarı)
        float dz = max(d.z, 0.06); vec3 sky = mix(uLow, uTop, smoothstep(0.0, 0.55, d.y)); vec3 gray = vec3(dot(uLow, vec3(0.33))) * vec3(0.86, 0.94, 1.04); sky = mix(sky, gray * (0.8 + 0.25 * vn2(d.xy * 4.0 + uSeed)), uDull);
        vec2 cp = d.xz / max(d.y + 0.12, 0.05) * 0.8 + uSeed + uTime * 0.004; float cl = smoothstep(0.48, 0.78, fbm2(cp)); sky = mix(sky, mix(uLow, uSunC, 0.6) * 1.1, cl * 0.75 * (1.0 - uDull) * (1.0 - 0.8 * uStars));
        if (uStars > 0.0) { vec2 s = d.xy / dz * 34.0; float r = h21(floor(s) + uSeed); sky += step(0.965, r) * smoothstep(0.32, 0.0, length(fract(s) - 0.5)) * uStars * 0.8; vec2 mn = d.xy / dz - vec2(0.42, 0.62); sky += vec3(1.6, 1.55, 1.35) * smoothstep(0.095, 0.080, length(mn)) + vec3(0.10, 0.13, 0.22) * exp(-length(mn) * 5.0); }
        vec3 col = sky, haze = mix(uLow, gray, uDull);
        for (int i = 0; i < LAYERS; i++) { vec4 L = uLayer[i]; vec2 p = o.xy + d.xy * (L.x / dz), q = vec2(p.x / L.y + 0.37 * uSeed, (p.y - L.w) / L.z); if (q.y > 1.0) continue; float e = max(length(vec2(dFdx(p.x), dFdy(p.x))) / L.y, 1e-6), lod = clamp(log2(e * 2048.0), 0.0, 5.0); q.y = clamp(q.y, 0.012, 0.988);
          vec2 uv = vec2(q.x, 1.0 - (float(i) + 1.0 - q.y) / 3.0); vec4 t = textureLod(uMap, uv, lod); vec3 l = textureLod(uLitMap, uv, lod).rgb; float hz = (i == 0 ? 0.52 : i == 1 ? 0.16 : 0.03) + 0.10 * uDull; vec3 k = t.rgb * uTint; k = mix(k, vec3(dot(k, vec3(0.3, 0.6, 0.1))) * vec3(0.94, 1.0, 1.06), 0.55 * uDull); if (uSnow > 0.0) k = mix(k, t.a * vec3(0.86, 0.92, 1.0) * dot(uTint, vec3(0.32)), 0.52);
          col = col * (1.0 - t.a) + mix(k, haze * t.a, hz) + l * vec3(1.9, 1.5, 1.1) * uLit; }
        if (uSnow > 0.0) { float s = 0.0; for (int i = 0; i < 4; i++) { float D = 1.2 + 2.2 * float(i); vec2 p = o.xy + d.xy * (D / dz); p.y += uTime * (0.9 + 0.12 * float(i)); p.x += 0.18 * sin(uTime * 0.8 + p.y * 1.3 + float(i)); vec2 c = floor(p * 3.4), f = fract(p * 3.4) - 0.5; float r = h21(c + float(i) * 31.0); s += step(1.0 - 0.17 * uSnow, r) * smoothstep(0.13, 0.03, length(f - (vec2(h21(c + 2.0), h21(c + 5.0)) - 0.5) * 0.7)); } col = mix(col * 0.80, vec3(1.0) * dot(uLow, vec3(0.42)) + 0.10, min(1.0, s) * 0.8); }
        if (uRain > 0.0) { float s = 0.0; for (int i = 0; i < 3; i++) { float D = 1.5 + 3.0 * float(i); vec2 p = o.xy + d.xy * (D / dz); p.x += p.y * 0.08; p *= vec2(9.0, 0.7); p.y += uTime * 7.0 + h21(vec2(floor(p.x), float(i))) * 9.0; s += step(0.78, h21(floor(p) + float(i) * 13.0)) * smoothstep(0.5, 0.1, abs(fract(p.x) - 0.5)) * smoothstep(0.0, 0.3, fract(p.y)); } col += s * 0.09 * uRain * (uLow + 0.1); }
        return col; }
      void main() {
        vec3 dw = normalize(vP - cameraPosition), out3 = -vN; vec3 d = vec3(dot(dw, vU), dw.y, dot(dw, out3)), o = vec3(dot(vP, vU), vP.y, 0.0); float shine = 0.0;
        if (uRain > 0.0) { // camdaki damlalar: küçük mercekler; kimisi aşağı süzülür
          vec2 g = vec2(0.0); for (int i = 0; i < 3; i++) { float sc = i == 0 ? 7.0 : i == 1 ? 16.0 : 34.0; vec2 q = o.xy * sc; if (i == 0) { float cx = floor(q.x), sp = 0.25 + 0.5 * h21(vec2(cx, 1.0)); q.y = q.y * 0.45 + uTime * sp * (0.6 + 0.4 * sin(uTime * 0.7 + cx)) + 9.0 * h21(vec2(cx, 3.0)); } vec2 c = floor(q), f = fract(q) - 0.5, j = (vec2(h21(c + 1.0), h21(c + 6.0)) - 0.5) * 0.6; float r = (0.12 + 0.20 * h21(c + 4.0)) * step(i == 0 ? 0.62 : 0.74, h21(c + 11.0)), l = length((f - j) * vec2(1.0, i == 0 ? 0.6 : 1.0)); float k = smoothstep(r, r * 0.4, l); g += (f - j) * k * 2.6; shine += k * smoothstep(0.02, -0.12, f.y - j.y) * 0.05; }
          d.xy -= g * 0.9; d = normalize(d); }
        vec3 col = outside(o, d) * uGlow; float fr = pow(1.0 - abs(dot(dw, vN)), 4.0); col = mix(col, uLow * 0.6 * uGlow, fr * 0.35) + shine * uGlow; gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/** Güneş huzmesi: pencereden giren eğik prizma. Işının prizma içinde aldığı yol çözümlü bulunur; içinde tozlar ışıldar. */
/* Huzme derinlikte BEAM_SLABS dilime bölünür; her dilim kutunun bir kopyasıdır ve kendi derinliğini yazar. Böylece huzmenin içinde duran oyuncunun önüne yalnız kameraya kadar olan
   havanın ışığı düşer. Eskiden kutunun ön yüzü bütün kalınlığı oyuncunun üstüne ekliyordu: koyu pantolon kahverengi bir pusa, doygun kazak soluk mora dönüyordu.
   Döşeme ve duvar çözümlü kesilir (uA, uB odanın sınırları): dilim sınırları döşemede çizgi bırakmaz. */
export const BEAM_SLABS = 5;
export function beamGeometry() { const g = new THREE.InstancedBufferGeometry(), b = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5); g.setIndex(b.index); g.setAttribute('position', b.attributes.position); g.instanceCount = BEAM_SLABS; return g; }
export function beamMaterial({ color = '#ffdca8', gain = 0.05, box = [[-1e3, -1e3, -1e3], [1e3, 1e3, 1e3]] }) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uInv: { value: new THREE.Matrix4() }, uC: { value: new THREE.Color(color) }, uK: { value: gain }, uTime: { value: 0 }, uA: { value: new THREE.Vector3(...box[0]) }, uB: { value: new THREE.Vector3(...box[1]) } },
    vertexShader: 'varying vec3 vP; flat varying float vI; void main() { vI = float(gl_InstanceID); vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: /* glsl */ `varying vec3 vP; flat varying float vI; uniform mat4 uInv, projectionMatrix; uniform vec3 uC, uA, uB; uniform float uK, uTime; ${NOISE}
      void main() { vec3 rd = vP - cameraPosition; float L = length(rd); rd /= L; vec3 o = (uInv * vec4(cameraPosition, 1.0)).xyz, d = (uInv * vec4(rd, 0.0)).xyz, a = -o / d, b = (1.0 - o) / d, lo = min(a, b), hi = max(a, b); float t0 = max(0.0, max(lo.x, max(lo.y, lo.z))), t1 = min(hi.x, min(hi.y, hi.z)); vec3 rb = max((uA - cameraPosition) / rd, (uB - cameraPosition) / rd); t1 = min(t1, min(rb.x, min(rb.y, rb.z)) - 0.02); if (t1 <= t0) discard;
        float t = mix(t0, t1, (vI + 0.5) / float(${BEAM_SLABS})); vec3 q = o + d * t, w = cameraPosition + rd * t; float e = smoothstep(0.0, 0.16, min(q.x, 1.0 - q.x)) * smoothstep(0.0, 0.16, min(q.y, 1.0 - q.y)) * (1.0 - 0.75 * q.z), s = e * (0.6 + 0.8 * vn(w * 1.3 + vec3(uTime * 0.05, -uTime * 0.03, 0.0)));
        vec4 cl = projectionMatrix * viewMatrix * vec4(w, 1.0); gl_FragDepth = clamp(cl.z / cl.w * 0.5 + 0.5, 0.0, 1.0);
        gl_FragColor = vec4(uC * uK * (t1 - t0) * s / float(${BEAM_SLABS}), 1.0); }` });
}
/** Huzmede yüzen tozlar: yeri zamanın kapalı biçimli işlevi. at(u, v, w) → huzmenin içindeki nokta. */
export function beamDust({ at, n = 90, seed = 3, color = '#ffe6bf', R }) {
  const g = new THREE.BufferGeometry(), P = [], S = []; for (let i = 0; i < n; i++) { P.push(...at(0.08 + 0.84 * R(), 0.08 + 0.84 * R(), 0.04 + 0.9 * R())); S.push(R() * 6.28, 0.3 + R(), 0.4 + 0.8 * R()); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Color(color) }, uH: { value: 1080 }, uOutK: { value: 1 }, uHK: { value: 1 }, uGain: { value: 1 } },
    vertexShader: 'attribute vec3 aS; uniform float uTime, uH, uOutK, uHK; varying float vA; void main() { vec3 p = position + 0.10 * vec3(sin(uTime * 0.31 * aS.y + aS.x), 0.8 * sin(uTime * 0.23 * aS.y + aS.x * 2.0), cos(uTime * 0.27 * aS.y + aS.x * 1.3)); vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; float s = 0.007 * aS.z * uH * uHK * projectionMatrix[1][1] * 0.5 / max(0.2, -v.z); vA = (0.35 + 0.65 * abs(sin(uTime * 0.9 * aS.y + aS.x * 3.0))) * min(1.0, s / (1.6 * uOutK)) * smoothstep(0.6, 1.6, -v.z); gl_PointSize = clamp(s, 1.6 * uOutK, 9.0 * uOutK); }',
    fragmentShader: 'uniform vec3 uC; uniform float uGain; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uC * uGain * vA * 0.55 * (1.0 - smoothstep(0.2, 1.0, d)), 1.0); }' });
  const p = new THREE.Points(g, m); p.frustumCulled = false;
  /* Nokta boyu pikseldir; uH karenin yüksekliğidir (oda kurar). Büyütülmüş karede (--scale 2) alt ve üst sınır da aynı oranda büyür ki toz kareye göre aynı boyda kalsın
     (üst sınır 9 pikselde kalınca 4K'da yakın tozlar yarıya iniyordu). Küçük sabit hedefte (pozlama ölçümü) toz 1080 karedeki boyuyla çizilir: ölçüm ölçekle değişmez
     (değişiyordu: 4K'da iki kat iri toz ölçümü %4 koyulaştırıyordu). */
  p.onBeforeRender = (renderer) => { const k = targetDensity(renderer); m.uniforms.uOutK.value = k; m.uniforms.uHK.value = k / outputDensity.value; };
  return p;
}

/**
 * Zemin yansıması: kare her çizilirken aynalı kamerayla küçük bir hedefe çizilir; pürüzlü zemin bulanık mip düzeylerini okur.
 * Zeminin onBeforeRender'ına bağlanır. scale: kareye oranı · hide: yansımada çizilmeyenler · strength: 0–1. Döner: hedef doku.
 */
export function floorMirror(renderer, floor, U, { width, height, scale = 0.5, hide = [], strength = 1 }) {
  const rt = new THREE.WebGLRenderTarget(Math.max(8, Math.round(width * scale)), Math.max(8, Math.round(height * scale)), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const cam = new THREE.PerspectiveCamera(), P = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), S = new THREE.Matrix4().makeScale(1, -1, 1), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  U.uMirror.value = rt.texture;
  floor.onBeforeRender = (r, scene, camera) => {
    if (scene.userData.mirror || !camera.isPerspectiveCamera || camera.position.y < 0.02 || camera.userData.noMirror) { return; }
    // Aynalı kamera: dünya y'si ters çevrilir; üçgen yönleri bozulmasın diye görüntü de yatayda çevrilir (bakış matrisi sağ elli kalır).
    cam.matrixWorld.copy(camera.matrixWorld).premultiply(S).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false; cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.position.setFromMatrixPosition(cam.matrixWorld); cam.projectionMatrix.copy(camera.projectionMatrix); cam.layers.mask = camera.layers.mask;
    P.setComponents(0, 1, 0, -0.004).applyMatrix4(cam.matrixWorldInverse); clip.set(P.normal.x, P.normal.y, P.normal.z, P.constant); const e = cam.projectionMatrix.elements; q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    U.uMirrorM.value.copy(bias).multiply(camera.projectionMatrix).multiply(cam.matrixWorldInverse);
    const was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, vis = hide.map((o) => o.visible); floor.visible = false; for (const o of hide) o.visible = false; U.uMirrorK.value = 0; U.uMirror.value = null; scene.userData.mirror = true; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(rt); r.clear(); r.render(scene, cam);
    r.setRenderTarget(was); r.shadowMap.autoUpdate = auto; scene.userData.mirror = false; floor.visible = true; hide.forEach((o, i) => { o.visible = vis[i]; }); U.uMirror.value = rt.texture; U.uMirrorK.value = strength;
  };
  U.uMirrorK.value = strength;
  return rt;
}
