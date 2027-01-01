// Yordamsal gece şehri: tohumdan üretilen, hiçbiri ötekine benzemeyen binalar (tek çizim çağrısı), ıslak sokak,
// kapalı biçimli yağmur, pus içinde ışık konileri, bulutlu gökyüzü ve şimşek.
//   const city = createCity({ seed, width, height });   scene.add(city.group);   city.update(time, { flash });
//   const rain = createRain({ height });                scene.add(rain);         rain.update(time);
//   const cones = createLightCones([{ position, direction, length, radius, color, intensity }]);
// Hiçbir parça durum tutmaz: her şey verilen zamandan (ve kameranın o anki konumundan) türetilir.
import * as THREE from 'three';
import { outputDensity, targetDensity } from '../core/text.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from 'vithree';

/** Yağmur, koniler ve şimşek bu katmanda çizilir: kamerada açılır, yansıma kamerası görmez. */
export const CITY_FX_LAYER = 1;

const FLOOR = 1.7;                                        // kat yüksekliği (sahne birimi)
const qf = (h) => Math.max(FLOOR, Math.round(h / FLOOR) * FLOOR);
const ihash = (x, y, s = 0) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 974634777)) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise2(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = ihash(xi, yi, s), b = ihash(xi + 1, yi, s), c = ihash(xi, yi + 1, s), d = ihash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const NOISE = /* glsl */ `
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;

// ─────────────────────────────────────────── Yerleşim ───────────────────────────────────────────

/**
 * Şehrin planı: her blok tohumdan bir parselleme seçer, her parsel bir siluet ve cephe tipi.
 * → { parts, buildings, signs, lamps, beacons }. Parça: { x, y, z, w, h, d, taper, round, kind, seed, top, crown }.
 * kind: 0 delikli pencere · 1 şerit pencere · 2 giydirme cam · 3 dikey payanda · 4 konut · 5 sağır cephe ·
 *       8 çatı donanımı · 9 ışıklı pano · 10 ışıklı kule ucu
 */
export function cityLayout({ seed = 1, cols = [-14, 14], rows = [-42, 5], cell = 30, road = 5, avenue = 0, sidewalk = 1.5, signs: signDensity = 1 } = {}) {
  const parts = [], buildings = [], signs = [], beacons = [], lamps = [];
  const avX = avenue * cell;

  function building(bx, bz, w, d, h, R, zone) {
    h = qf(h);
    const bseed = 0.001 + R() * 0.998, list = [];
    const P = (x, y, z, pw, ph, pd, o = {}) => { const p = { x, y, z, w: pw, h: ph, d: pd, taper: 1, round: 0, kind: 0, crown: 0, ...o }; list.push(p); return p; };
    const tall = h > 70, mid = h > 22, a = R(), sh = R();
    let st;
    if (zone === 'row') st = a < 0.6 ? 4 : a < 0.85 ? 0 : 5;
    else if (tall) st = a < 0.5 ? 2 : a < 0.7 ? 3 : a < 0.86 ? 1 : 0;
    else if (mid) st = a < 0.28 ? 0 : a < 0.48 ? 1 : a < 0.64 ? 2 : a < 0.8 ? 3 : 4;
    else st = a < 0.36 ? 4 : a < 0.66 ? 0 : a < 0.82 ? 1 : 5;
    const K = { kind: st };
    const roofs = [];                                      // düz çatılar: [x, z, w, d, y]
    let tip = h;                                           // uyarı ışığının yüksekliği

    if (tall) {
      if (sh < 0.26) {                                     // art deco: daralan katlar ve ışıklı bir uç
        const n = 3 + (R() < 0.5 ? 1 : 0), fr = n === 4 ? [0.5, 0.24, 0.16, 0.1] : [0.56, 0.27, 0.17];
        let y = 0, s = 1;
        for (let i = 0; i < n; i++) { const ph = qf(h * fr[i]); P(bx, y, bz, w * s, ph, d * s, { ...K, crown: i === n - 1 ? 1 : 0 }); y += ph; s *= 0.74 + 0.08 * R(); }
        const sp = h * (0.14 + 0.1 * R()); P(bx, y, bz, 0.8, sp, 0.8, { kind: 10, taper: 0.06 }); tip = y + sp;
      } else if (sh < 0.46) {                              // yukarı doğru incelen kule
        const t = 0.5 + 0.3 * R(), ph = qf(h * 0.93);
        P(bx, 0, bz, w, ph, d, { ...K, taper: t });
        P(bx, ph, bz, w * t * 0.6, h - ph + FLOOR, d * t * 0.6, { ...K, taper: 0.7, crown: 1 });
        if (R() < 0.6) { const an = 8 + 18 * R(); P(bx, h + FLOOR, bz, 0.22, an, 0.22, { kind: 8, taper: 0.3 }); tip = h + FLOOR + an; }
      } else if (sh < 0.6) {                               // yuvarlak kule
        const r = Math.min(w, d), ph = qf(h * 0.9);
        P(bx, 0, bz, r, ph, r, { ...K, round: 1 });
        P(bx, ph, bz, r * 0.7, h - ph, r * 0.7, { ...K, round: 1, crown: 1 });
        if (R() < 0.5) { P(bx, h, bz, r * 0.7, 2.4, r * 0.7, { kind: 10, round: 1, taper: 0.02 }); tip = h + 2.4; }
      } else if (sh < 0.82) {                              // cam prizma: bir omuz ve antenler
        const cut = qf(h * (0.72 + 0.2 * R())), ax = R() < 0.5, sgn = R() < 0.5 ? 1 : -1, k = 0.5 + 0.2 * R();
        P(bx, 0, bz, w, cut, d, K);
        const ww = ax ? w * k : w, dd = ax ? d : d * k;
        P(bx + (ax ? sgn * (w - ww) / 2 : 0), cut, bz + (ax ? 0 : sgn * (d - dd) / 2), ww, h - cut, dd, K);
        roofs.push([bx - (ax ? sgn * ww / 2 : 0), bz - (ax ? 0 : sgn * dd / 2), ax ? w - ww : w, ax ? d : d - dd, cut]);
        const n = 1 + Math.floor(R() * 2.5);
        for (let i = 0; i < n; i++) { const an = 7 + 16 * R(); P(bx + (ax ? sgn * (w - ww) / 2 : 0) + (R() - 0.5) * ww * 0.6, h, bz + (R() - 0.5) * dd * 0.5, 0.2, an, 0.2, { kind: 8, taper: 0.3 }); tip = Math.max(tip, h + an); }
      } else {                                             // ortak kaide üzerinde ikiz kuleler
        const pod = qf(7 + 8 * R()), ax = w >= d, h2 = qf(h * (0.66 + 0.26 * R()));
        P(bx, 0, bz, w, pod, d, { kind: st === 2 ? 1 : st });
        const tw = (ax ? w : d) * 0.4, off = (ax ? w : d) * 0.28, td = (ax ? d : w) * 0.8;
        P(bx + (ax ? -off : 0), pod, bz + (ax ? 0 : -off), ax ? tw : td, h - pod, ax ? td : tw, { ...K, crown: 1 });
        P(bx + (ax ? off : 0), pod, bz + (ax ? 0 : off), ax ? tw : td, h2 - pod, ax ? td : tw, K);
        roofs.push([bx + (ax ? off : 0), bz + (ax ? 0 : off), ax ? tw : td, ax ? td : tw, h2]);
      }
    } else if (mid) {
      if (sh < 0.26) { P(bx, 0, bz, w, h, d, K); roofs.push([bx, bz, w, d, h]); }
      else if (sh < 0.48) {                                // geri çekilen üst katlar
        const lo = qf(h * (0.45 + 0.25 * R())), k = 0.6 + 0.2 * R(), ox = (R() - 0.5) * w * (1 - k), oz = (R() - 0.5) * d * (1 - k);
        P(bx, 0, bz, w, lo, d, K); P(bx + ox, lo, bz + oz, w * k, h - lo, d * k, K);
        roofs.push([bx + ox, bz + oz, w * k, d * k, h]);
      } else if (sh < 0.62) {                              // basamaklı taç
        let y = qf(h * 0.78), s = 1; P(bx, 0, bz, w, y, d, K);
        for (let i = 0; i < 3; i++) { s *= 0.78; const ph = qf(h * 0.075); P(bx, y, bz, w * s, ph, d * s, { ...K, crown: i === 2 ? 1 : 0 }); y += ph; }
        if (R() < 0.5) { const an = 5 + 9 * R(); P(bx, y, bz, 0.2, an, 0.2, { kind: 8, taper: 0.3 }); }
      } else if (sh < 0.72 && Math.abs(w - d) < 2.5) {     // yuvarlak
        const r = Math.min(w, d); P(bx, 0, bz, r, h, r, { ...K, round: 1 }); roofs.push([bx, bz, r * 0.6, r * 0.6, h]);
      } else if (sh < 0.86) {                              // yüksek plaka ve alçak kanat
        const ax = R() < 0.5, k = 0.5 + 0.12 * R(), sgn = R() < 0.5 ? 1 : -1, lo = qf(h * (0.35 + 0.25 * R()));
        const mw = ax ? w * k : w, md = ax ? d : d * k, lw = ax ? w - mw : w * 0.8, ld = ax ? d * 0.8 : d - md;
        P(bx + (ax ? sgn * (w - mw) / 2 : 0), 0, bz + (ax ? 0 : sgn * (d - md) / 2), mw, h, md, K);
        P(bx - (ax ? sgn * (w - lw) / 2 : 0), 0, bz - (ax ? 0 : sgn * (d - ld) / 2), lw, lo, ld, { kind: st === 2 ? 0 : st });
        roofs.push([bx + (ax ? sgn * (w - mw) / 2 : 0), bz + (ax ? 0 : sgn * (d - md) / 2), mw, md, h], [bx - (ax ? sgn * (w - lw) / 2 : 0), bz - (ax ? 0 : sgn * (d - ld) / 2), lw, ld, lo]);
      } else { const t = 0.72 + 0.16 * R(); P(bx, 0, bz, w, h, d, { ...K, taper: t }); roofs.push([bx, bz, w * t, d * t, h]); }
    } else if (sh < 0.68) { P(bx, 0, bz, w, h, d, K); roofs.push([bx, bz, w, d, h]); }
    else {                                                 // iki kademeli alçak yapı
      const lo = qf(h * 0.55), ax = R() < 0.5, k = 0.45 + 0.2 * R(), sgn = R() < 0.5 ? 1 : -1;
      P(bx, 0, bz, w, lo, d, K);
      const ww = ax ? w * k : w, dd = ax ? d : d * k;
      P(bx + (ax ? sgn * (w - ww) / 2 : 0), lo, bz + (ax ? 0 : sgn * (d - dd) / 2), ww, h - lo + FLOOR, dd, K);
      roofs.push([bx - (ax ? sgn * ww / 2 : 0), bz - (ax ? 0 : sgn * dd / 2), ax ? w - ww : w, ax ? d : d - dd, lo]);
    }

    // Çatı donanımı: su deposu, klima üniteleri, merdiven kulesi, anten, pano.
    for (const [rx, rz, rw, rd, ry] of roofs) {
      if (rw < 3 || rd < 3) continue;
      const at = (m) => [rx + (R() - 0.5) * Math.max(0, rw - m), rz + (R() - 0.5) * Math.max(0, rd - m)];
      const G = { kind: 8 };
      if (R() < 0.55) { const [x, z] = at(4); P(x, ry, z, 2.4 + R() * 1.4, 1.8 + R() * 1.2, 2.2 + R() * 1.2, G); }
      if (R() < (ry < 60 ? 0.34 : 0.08)) {                 // ayaklı su deposu ve konik çatısı
        const [x, z] = at(3.4), r = 1.9 + 0.8 * R(), th = 2.2 + 0.8 * R();
        P(x, ry, z, r * 0.62, 1.5, r * 0.62, G); P(x, ry + 1.5, z, r, th, r, { ...G, round: 1 }); P(x, ry + 1.5 + th, z, r * 1.08, 0.9, r * 1.08, { ...G, round: 1, taper: 0.06 });
      }
      const ac = Math.floor(R() * 4.5);
      for (let i = 0; i < ac; i++) { const [x, z] = at(2.2), ax = R() < 0.5; P(x, ry, z, ax ? 1.7 : 1.1, 0.8 + 0.3 * R(), ax ? 1.1 : 1.7, G); }
      if (R() < 0.2) { const [x, z] = at(1); P(x, ry, z, 0.16, 4 + 7 * R(), 0.16, { ...G, taper: 0.4 }); }
      if (R() < 0.1 * signDensity && ry > 9 && ry < 60 && rw > 7) {  // çatı panosu: en yakın caddeye bakar
        const sx = Math.round(rx / cell) * cell, sgn = Math.sign(sx - rx) || 1, bw = Math.min(rd - 0.6, 6.5 + 3 * R()), bh = 3 + 1.6 * R(), x = rx + sgn * (rw / 2 - 0.5);
        P(x, ry, rz - bw * 0.3, 0.2, 1.3, 0.2, G); P(x, ry, rz + bw * 0.3, 0.2, 1.3, 0.2, G);
        P(x, ry + 1.3, rz, 0.35, bh, bw, { kind: 9 });
        signs.push({ type: 'screen', x: x + sgn * 0.2, y: ry + 1.3 + bh / 2, z: rz, nx: sgn, nz: 0, w: bw, h: bh, seed: bseed });
      }
    }

    // Cephe tabelaları: caddeye dik asılı dikey neonlar ve cepheye yaslı ekranlar.
    const sx = Math.round(bx / cell) * cell, sgn = Math.sign(sx - bx) || 1, onAv = Math.abs(sx - avX) < 1, faceX = bx + sgn * w / 2;
    if (Math.abs(sx - bx) < cell / 2 - road + 0.5 - w / 2 + 2.5 && h > 12 && !list[0].round && list[0].taper === 1) {
      const lowH = list[0].h;
      if (R() < (onAv ? 0.5 : 0.1) * signDensity) {
        const sh2 = qf(Math.min(lowH - 6, 5 + 12 * R())), y = qf(4 + 6 * R());
        if (sh2 > 3) { const z = bz + (R() - 0.5) * d * 0.7; P(faceX + sgn * 0.75, y, z, 1.3, sh2, 0.3, { kind: 9 }); signs.push({ type: 'blade', x: faceX + sgn * 0.75, y: y + sh2 / 2, z, nx: 0, nz: 1, w: 1.3, h: sh2, seed: bseed }); }
      }
      if (R() < (onAv ? 0.3 : 0.05) * signDensity && lowH > 26 && d > 7) {
        const bh = qf(4 + 4 * R()), bw = Math.min(d - 1, 5.5 + 3.5 * R()), y = qf(9 + Math.min(lowH - 22, 18) * R());
        P(faceX + sgn * 0.2, y, bz, 0.4, bh, bw, { kind: 9 });
        signs.push({ type: 'screen', x: faceX + sgn * 0.45, y: y + bh / 2, z: bz, nx: sgn, nz: 0, w: bw, h: bh, seed: bseed });
      }
    }

    const H = Math.max(...list.filter((p) => p.kind < 6 || p.kind === 10).map((p) => p.y + p.h));
    for (const p of list) { p.seed = bseed; p.top = H; parts.push(p); }
    const b = { x: bx, z: bz, w, d, h: H, seed: bseed, style: st };
    buildings.push(b);
    if (tip > 100) beacons.push([bx, tip + 0.9, bz]);
    return b;
  }

  for (let i = cols[0]; i < cols[1]; i++) for (let k = rows[0]; k < rows[1]; k++) {
    const R = mulberry32((Math.imul(i + 1000, 73856093) ^ Math.imul(k + 1000, 19349663) ^ Math.imul(seed + 7, 83492791)) >>> 0);
    const x0 = i * cell + road + sidewalk, z0 = k * cell + road + sidewalk, S = cell - 2 * (road + sidewalk), cx = x0 + S / 2, cz = z0 + S / 2;
    const near = Math.abs(cx - avX) < cell * 1.6;
    const cl = vnoise2(cx / 240, cz / 240, seed) * 0.65 + vnoise2(cx / 90, cz / 90, seed + 5) * 0.35;   // merkezler: yüksek kümeler
    const height = () => { const r = R(); let h = near ? 34 + 80 * r : (7 + 44 * r * r) * (0.45 + 2.3 * cl * cl); if (R() > 0.975) h = 140 + 110 * r; return h; };
    const t = R(), gap = () => 0.5 + R() * 1.1, inset = () => R() * (near ? 0.5 : 1.3);
    const type = near ? (t < 0.46 ? 'quad' : t < 0.68 ? 'single' : 'duo') : (t < 0.32 ? 'quad' : t < 0.42 ? 'single' : t < 0.58 ? 'duo' : t < 0.75 ? 'row' : t < 0.81 ? 'plaza' : 'mixed');
    if (type === 'quad') {
      const sxp = 0.4 + 0.2 * R(), szp = 0.4 + 0.2 * R(), g = gap();
      for (let q = 0; q < 4; q++) {
        const lx = q % 2, lz = q >> 1, w = (lx ? 1 - sxp : sxp) * S - g / 2 - inset(), d = (lz ? 1 - szp : szp) * S - g / 2 - inset();
        building(lx ? x0 + S - w / 2 : x0 + w / 2, lz ? z0 + S - d / 2 : z0 + d / 2, w, d, height(), R);
      }
    } else if (type === 'single') {
      const w = S - inset(), d = S - inset(), h = Math.max(height(), height());
      if (h > 60) {                                        // kaide + ortada kule
        const pod = qf(6 + 8 * R()), b = building(cx, cz, w * (0.5 + 0.2 * R()), d * (0.5 + 0.2 * R()), h * 1.15, R);
        parts.push({ x: cx, y: 0, z: cz, w, h: pod, d, taper: 1, round: 0, kind: b.style === 2 ? 1 : b.style, crown: 0, seed: b.seed, top: b.h });
      } else building(cx, cz, w, d, h, R);
    } else if (type === 'duo') {
      const ax = R() < 0.5, sp = 0.36 + 0.28 * R(), g = gap();
      for (let q = 0; q < 2; q++) {
        const a = (q ? 1 - sp : sp) * S - g / 2, c = q ? S - a / 2 : a / 2, full = S - inset();
        building(ax ? x0 + c : cx, ax ? cz : z0 + c, ax ? a : full, ax ? full : a, height(), R);
      }
    } else if (type === 'row') {                           // sıra evler: alçak, birbirine yakın yükseklikler
      const ax = R() < 0.5, n = 3 + Math.floor(R() * 2), base = 7 + 16 * R() * (0.5 + cl), g = 0.9 + R();
      for (let r = 0; r < 2; r++) for (let q = 0; q < n; q++) {
        const a = S / n - 0.25, dp = S / 2 - g / 2, u = (q + 0.5) * S / n, v = r ? S - dp / 2 : dp / 2;
        building(ax ? x0 + u : x0 + v, ax ? z0 + v : z0 + u, ax ? a : dp, ax ? dp : a, base + FLOOR * Math.floor(R() * 4), R, 'row');
      }
    } else if (type === 'plaza') {
      const w = 8 + 4 * R(); building(cx + (R() - 0.5) * 4, cz + (R() - 0.5) * 4, w, w * (0.8 + 0.4 * R()), height() * 1.6 + 30, R);
    } else {                                               // bir plaka ve iki küçük parsel
      const ax = R() < 0.5, sp = 0.42 + 0.16 * R(), g = gap(), a = sp * S - g / 2, b2 = (1 - sp) * S - g / 2, s2 = 0.35 + 0.3 * R();
      building(ax ? x0 + a / 2 : cx, ax ? cz : z0 + a / 2, ax ? a : S, ax ? S : a, height(), R);
      for (let q = 0; q < 2; q++) {
        const len = (q ? 1 - s2 : s2) * S - g / 2, c = q ? S - len / 2 : len / 2;
        building(ax ? x0 + S - b2 / 2 : x0 + c, ax ? z0 + c : z0 + S - b2 / 2, ax ? b2 : len, ax ? len : b2, height(), R);
      }
    }
  }

  // Sokak lambaları: z yönündeki caddelerin iki yanında, her blokta iki çift. [x, y, z, yön]
  const lampX = road - 1.2, lampZ = 6, lampY = 7.8;
  for (let i = cols[0]; i <= cols[1]; i++) for (let k = rows[0]; k < rows[1]; k++) for (const o of [-lampZ, lampZ]) for (const s of [-1, 1]) lamps.push([i * cell + s * lampX, lampY, (k + 0.5) * cell + o, s]);

  return { parts, buildings, signs, lamps, beacons, grid: { cols, rows, cell, road, sidewalk, avenue, lampX, lampZ, lampY } };
}

// ─────────────────────────────────────────── Binalar ───────────────────────────────────────────

const FACADE = /* glsl */ `
  {
    float side = step(abs(vOn.y), 0.5), kind = vInfo.x;
    float s1 = fract(vSeed * 7.13), s2 = fract(vSeed * 3.31), s3 = fract(vSeed * 5.7), s4 = fract(vSeed * 11.9), s5 = fract(vSeed * 17.3);
    vec3 Vw = normalize(cameraPosition - vWp), Nw = normalize(vWn);
    vec3 Rw = reflect(-Vw, Nw);
    vec3 env = mix(uHaze * 1.7, vec3(0.012, 0.016, 0.04), smoothstep(-0.15, 0.55, Rw.y)) * (1.0 + uFlash * 5.0);   // sahte ortam: ufuktaki şehir ışığı
    float fres = 0.05 + 0.95 * pow(1.0 - max(dot(Vw, Nw), 0.0), 4.0);
    vec3 warm = vec3(1.0, 0.66, 0.32), cool = vec3(0.6, 0.8, 1.0), neutral = vec3(1.0, 0.87, 0.68);
    if (kind < 5.5) {
      vec2 cell = vec2(1.0 + 0.5 * s4, ${FLOOR.toFixed(2)}); vec4 mk = vec4(0.17, 0.83, 0.22, 0.8); float fracB = 0.14 + 0.44 * s1, glass = 0.0;
      if (kind > 4.5) { cell = vec2(2.6, ${(FLOOR * 2).toFixed(2)}); mk = vec4(0.36, 0.62, 0.52, 0.8); fracB = 0.1; }
      else if (kind > 3.5) { cell.x = 1.9 + 0.6 * s4; mk = vec4(0.22, 0.68, 0.3, 0.78); fracB = 0.26 + 0.36 * s1; }
      else if (kind > 2.5) { cell = vec2(0.8 + 0.3 * s4, ${(FLOOR * 2).toFixed(2)}); mk = vec4(0.3, 0.7, 0.04, 0.96); }
      else if (kind > 1.5) { cell.x = 1.3 + 0.7 * s4; mk = vec4(0.045, 0.955, 0.05, 0.95); fracB *= 0.7; glass = 1.0; }
      else if (kind > 0.5) { cell.x = 3.0 + 2.2 * s4; mk = vec4(0.012, 0.988, 0.36, 0.8); }
      float nx = max(1.0, floor(vDim.z / cell.x + 0.5));                                   // pencereler cepheye tam sığar
      vec2 g = vec2((vLoc.x / vDim.z + 0.5) * nx, vWp.y / cell.y), id = floor(g), f = fract(g), fw = fwidth(g);
      float far = smoothstep(0.3, 1.0, max(fw.x, fw.y) * uFootK);                                   // uzakta pencereler ortalamaya söner: kıpırtı yapmaz
      vec2 wid = id + vec2((vOn.x + vOn.z * 2.0) * 13.0 + vSeed * 71.0, vSeed * 29.0);
      float r = h21(wid), blob = vnoise(id * vec2(0.2, 0.28) + vSeed * 40.0);
      float frac = clamp(fracB * (0.3 + 1.5 * blob), 0.02, 0.95);                          // ışıklar kümelenir: dolu katlar, boş kanatlar
      float floorOn = step(0.9 - 0.07 * glass, h21(vec2(id.y, vSeed * 91.0)));
      float on = max(step(1.0 - frac, r), floorOn);
      on = abs(on - step(h21(wid + 3.7), 0.06) * step(h21(wid + 9.1) * uSpan, uTime));     // birkaç pencere film sırasında yanar ya da söner
      float lit = mix(on, min(1.0, frac + 0.1), far);
      vec2 e = fw * 0.75; float above0 = step(vDim.x + step(vDim.x, 0.5) * 3.4, vWp.y);
      float m = smoothstep(mk.x - e.x, mk.x + e.x, f.x) * smoothstep(mk.y + e.x, mk.y - e.x, f.x) * smoothstep(mk.z - e.y, mk.z + e.y, f.y) * smoothstep(mk.w + e.y, mk.w - e.y, f.y);
      m = mix(m, (mk.y - mk.x) * (mk.w - mk.z), far);
      vec3 tb = s2 < 0.48 ? warm : (s2 < 0.76 ? cool : (s2 < 0.9 ? neutral : vec3(0.68, 1.0, 0.8)));
      float wr = fract(r * 17.0), alt = step(kind > 3.5 ? 0.45 : 0.76, fract(r * 5.3)) * (1.0 - far);
      vec3 tint = mix(tb, wr < 0.45 ? neutral : (wr < 0.8 ? warm : cool), alt);
      float tv = step(3.5, kind) * step(kind, 4.5) * step(fract(r * 23.0), 0.14) * (1.0 - far);  // konutta televizyon ışığı
      tint = mix(tint, vec3(0.4, 0.58, 1.0) * (0.45 + 0.75 * h21(vec2(floor(uTime * 7.0), r * 91.0))), tv);
      vec2 q = vec2((f.x - mk.x) / (mk.y - mk.x), (f.y - mk.z) / (mk.w - mk.z));
      float blind = step(fract(r * 41.0), 0.4) * (0.25 + 0.55 * fract(r * 59.0));           // yarı inik storlar
      // İç mekân eşlemesi: bakış ışını pencerenin ardındaki kutu odayla kesiştirilir; tavan, zemin ve arka duvar paralaksla kayar.
      vec3 Tg = mix(vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), step(0.5, abs(vOn.x)));
      vec3 rd = vec3(-dot(Vw, Tg) / (cell.x * (mk.y - mk.x)), -Vw.y / (cell.y * (mk.w - mk.z)), max(dot(Vw, vOn), 0.03) / (2.2 + 1.6 * fract(r * 13.0)));
      rd.xy = (step(0.0, rd.xy) * 2.0 - 1.0) * max(abs(rd.xy), vec2(1e-4));
      vec3 tt = (step(0.0, rd) - vec3(q, 0.0)) / rd;
      float tm = min(tt.x, min(tt.y, tt.z)); vec3 hp = vec3(q, 0.0) + rd * tm;
      float room = tt.z <= tm + 1e-5 ? 0.8 * (0.7 + 0.6 * h21(id * 3.7 + floor(hp.xy * vec2(3.0, 2.0)))) * (0.75 + 0.25 * hp.y)
        : (tt.y <= tm + 1e-5 ? (rd.y > 0.0 ? 1.3 - 0.4 * hp.z : 0.42) : 0.62 + 0.2 * h21(id + 0.5));
      room *= 1.0 - 0.3 * hp.z;
      float inside = mix(room, 0.5, step(1.0 - blind, q.y)) * (kind > 2.5 && kind < 3.5 ? 1.0 - 0.8 * smoothstep(0.03, 0.0, abs(q.y - 0.5)) : 1.0);
      inside += step(0.5, kind) * step(kind, 2.5) * 0.7 * smoothstep(0.72, 0.8, q.y) * smoothstep(0.95, 0.88, q.y) * step(0.35, fract(g.x * 2.0 + 0.2)) * (1.0 - blind * 2.0);   // ofiste tavan armatürleri
      float above = above0;                          // zemin katta pencere yok: vitrin var
      // Duvar: kat ve aks derzleri; sokaktan yükselen ışık ve lambaların cephedeki sıcak havuzları.
      float seam = max(smoothstep(0.05, 0.0, min(f.x, 1.0 - f.x) * cell.x), smoothstep(0.06, 0.0, min(f.y, 1.0 - f.y) * cell.y)) * (1.0 - far) * (1.0 - glass);
      diffuseColor.rgb *= 1.0 - 0.5 * seam;
      // Yakın duvar: tuğla, taş levha ya da sıva; yağmurun pencere altlarından sızdırdığı koyu izler. Uzakta söner.
      float wpx = max(fwidth(vLoc.x), fwidth(vWp.y)) * uFootK, wn = 1.0 - smoothstep(0.012, 0.06, wpx);
      if (wn > 0.0) {
        bool brick = s5 < 0.45; vec2 bs = brick ? vec2(0.25, 0.085) : vec2(1.1, 0.62), bq = vec2(vLoc.x, vWp.y) / bs; bq.x += 0.5 * mod(floor(bq.y), 2.0); vec2 bi = floor(bq), bf = (0.5 - abs(fract(bq) - 0.5)) * bs;
        float jn = smoothstep(0.0, brick ? 0.012 : 0.02, min(bf.x, bf.y)), tone = 0.7 + 0.6 * h21(bi + vSeed * 13.0), gr = vnoise(vec2(vLoc.x, vWp.y) * 9.0), run = vnoise(vec2(vLoc.x * 2.6 + vSeed * 50.0, vWp.y * 0.16));
        diffuseColor.rgb *= mix(1.0, (0.45 + 0.55 * jn) * tone * (0.75 + 0.5 * gr) * (0.55 + 0.8 * smoothstep(0.2, 0.7, run)), wn * (1.0 - m) * (1.0 - 0.75 * glass));
        // Pencerenin kasası ve denizliği: ışığın altında kalan ince bir gölge ve parlayan kenar.
        float fx = min(abs(f.x - mk.x), abs(f.x - mk.y)) * cell.x, fy = min(abs(f.y - mk.z), abs(f.y - mk.w)) * cell.y, inX = step(mk.x - 0.03, f.x) * step(f.x, mk.y + 0.03), inY = step(mk.z - 0.03, f.y) * step(f.y, mk.w + 0.03);
        float frame = max(smoothstep(0.07, 0.05, fx) * inY, smoothstep(0.07, 0.05, fy) * inX) * wn * above0;
        diffuseColor.rgb *= 1.0 - 0.6 * frame; m *= 1.0 - frame; m *= 1.0 - wn * above0 * smoothstep(0.035, 0.02, abs(f.x - 0.5 * (mk.x + mk.y)) * cell.x) * step(0.5, fract(s3 * 9.0));
      }
      totalEmissiveRadiance += tint * m * lit * side * above * mix(inside, 0.72, far) * (0.3 + 0.8 * fract(r * 31.0));
      // Sönük pencere koyu camdır ve gökyüzünü yansıtır; ıslak duvar da biraz.
      totalEmissiveRadiance += env * side * (m * (1.0 - lit) * (0.35 + 0.9 * glass) * (0.3 + 0.7 * fres) + (1.0 - m) * 0.1 * fres);
      float lz = abs(mod(vWp.z, uGrid.x) - uGrid.x * 0.5) - uGrid.y, ly = vWp.y - uGrid.z + 3.0;
      float pool = exp(-(lz * lz + ly * ly * 0.7) / 30.0) * step(0.5, abs(vOn.x)) * step(abs(mod(vWp.x + uGrid.x * 0.5, uGrid.x) - uGrid.x * 0.5), 11.0);
      totalEmissiveRadiance += (uHaze * vec3(1.2, 0.8, 0.75) * 0.4 * exp(-vWp.y / 26.0) + vec3(1.0, 0.58, 0.28) * diffuseColor.rgb * 2.6 * pool) * side * (1.0 - 0.6 * m) * (1.0 - 0.4 * seam);
      // Neon: çatı kenarı şeridi ya da cam kulelerde köşe çizgileri.
      vec3 neon = pal(s3 + 0.13);
      totalEmissiveRadiance += neon * 2.4 * side * step(vDim.w - 0.5, vWp.y) * step(vDim.y - 0.6, vDim.w) * step(0.8, fract(vSeed * 3.7));
      totalEmissiveRadiance += neon * 1.5 * side * glass * step(0.62, s5) * step(vDim.z * 0.5 - 0.14, abs(vLoc.x)) * step(40.0, vDim.y);
      totalEmissiveRadiance += warm * 0.34 * vInfo.w * side * (1.0 - 0.7 * m) * smoothstep(vDim.x - 2.0, vDim.w, vWp.y);   // aydınlatılmış taç
      // Zemin kat: vitrinler ve üstlerinde tabela şeridi.
      float ns = max(1.0, floor(vDim.z / (3.2 + 2.4 * s5) + 0.5)), su = (vLoc.x / vDim.z + 0.5) * ns, sid = floor(su), sf = fract(su);
      float sr = h21(vec2(sid + (vOn.x + vOn.z * 2.0) * 7.0, vSeed * 37.0)), shop = side * step(vDim.x, 0.5) * step(vWp.y, 3.4) * step(kind, 4.5);
      vec3 sc = sr < 0.62 ? mix(neutral, warm, fract(sr * 31.0) * 0.6) : (sr < 0.8 ? cool : mix(pal(sr * 7.0), vec3(1.0), 0.55));
      float glassM = step(0.07, sf) * step(sf, 0.93) * step(0.4, vWp.y) * step(vWp.y, 2.45) * (1.0 - 0.85 * step(abs(fract(sf * 3.0 + 0.5) - 0.5), 0.02));
      // Vitrinin ardı gerçek bir derinliktir: bakış ışını dükkânın kutusuyla kesişir (arka duvarda raflar, tavanda armatürler, parlak zemin),
      // önde camın hemen ardında mankenler ve sergi kaideleri durur. Uzakta hepsi ortalama bir ışığa söner.
      float W = vDim.z / ns, spx = max(fwidth(su) * W, fwidth(vWp.y)) * uFootK, sfar = smoothstep(0.03, 0.12, spx); vec3 shopC = sc * 0.75;
      if (shop > 0.0 && sfar < 1.0) {
        vec3 sd = vec3(-dot(Vw, Tg), -Vw.y, max(dot(Vw, vOn), 0.03)); sd.xy = (step(0.0, sd.xy) * 2.0 - 1.0) * max(abs(sd.xy), vec2(1e-4));
        vec3 so = vec3(sf * W, vWp.y, 0.0), bx = vec3(W, 3.0, 3.2 + 2.5 * fract(sr * 43.0)), t3 = (vec3(step(0.0, sd.x) * W, mix(0.18, bx.y, step(0.0, sd.y)), bx.z) - so) / sd; float ts = min(t3.x, min(t3.y, t3.z)); vec3 h = so + sd * ts;
        vec3 wall = sc * (0.5 + 0.35 * smoothstep(0.2, 2.8, h.y)) * (1.0 - 0.09 * h.z);
        if (ts == t3.y && sd.y > 0.0) wall = sc * (0.34 + 2.2 * smoothstep(0.1, 0.06, abs(fract(h.z * 0.8) - 0.5)) * step(0.12, h.x / W) * step(h.x / W, 0.88));
        else if (ts == t3.y) wall = sc * 0.26 * (0.8 + 0.4 * step(0.5, fract((floor(h.x * 2.0) + floor(h.z * 2.0)) * 0.5)));
        else {
          // Raflar: tahta çizgileri, üstünde boy boy ve renk renk mal; yan duvarlarda da sürer.
          vec2 rq = vec2((ts == t3.z ? h.x : h.z + 7.0) * 4.6, (h.y - 0.35) * 2.3); float ri = floor(rq.y), gx = floor(rq.x + 13.0 * ri), k = h21(vec2(gx + sid * 31.0, ri + vSeed * 77.0)), kx = fract(rq.x + 13.0 * ri);
          float good = step(fract(rq.y), 0.1 + 0.72 * k) * step(0.08, kx) * step(kx, 0.92) * step(0.2 + 0.5 * step(0.6, fract(sr * 57.0)), h21(vec2(gx, ri + 5.0))) * step(h.y, 2.4) * step(0.35, h.y);
          vec3 gc = mix(mix(vec3(0.42, 0.24, 0.13), vec3(0.75, 0.68, 0.56), fract(k * 7.0)), pal(sr * 3.0 + 0.25 * fract(k * 5.0)), 0.18 + 0.5 * step(0.8, fract(k * 13.0))) * (0.12 + 0.5 * fract(k * 9.0)) * mix(vec3(1.0), sc, 0.6);
          wall = mix(wall * (1.0 - 0.6 * step(0.9, fract(rq.y)) * step(h.y, 2.5)), gc, good * mix(0.9, 0.0, smoothstep(0.05, 0.1, spx)));
        }
        shopC = wall;
        float tz = 0.55 / sd.z; vec3 fr3 = so + sd * tz; float fc = floor(fr3.x / 0.95), fk = h21(vec2(fc + sid * 7.0, vSeed * 61.0)); vec2 fp2 = vec2(fract(fr3.x / 0.95) * 0.95 - 0.475, fr3.y);
        if (tz < ts && fr3.x > 0.1 && fr3.x < W - 0.1) {
          float d;
          if (fk < 0.42) { // manken
            float y = fp2.y - 0.45, sh = y > 1.42 ? 0.1 * sqrt(max(1.0 - pow((y - 1.55) / 0.13, 2.0), 0.0)) : (y > 1.36 ? 0.045 : (y > 0.78 ? 0.115 + 0.1 * smoothstep(0.85, 1.32, y) : 0.13 + 0.16 * fract(fk * 19.0) * smoothstep(0.78, 0.45, y)));
            d = (y > 0.0 && y < 1.68) ? sh - abs(fp2.x) - (y < 0.45 && fract(fk * 19.0) < 0.5 ? 0.03 * step(abs(fp2.x), 0.02) * 9.0 : 0.0) : -1.0;
          } else if (fk < 0.72) d = min(0.26 - abs(fp2.x), 0.75 + 0.35 * fract(fk * 7.0) - fp2.y);                            // kaide
          else d = -1.0;
          vec3 dress = mix(pal(fk * 11.0), mix(vec3(0.62, 0.5, 0.42), vec3(0.3, 0.32, 0.4), fract(fk * 31.0)), 0.8) * (0.16 + 0.5 * smoothstep(0.3, 2.3, fp2.y)) * mix(vec3(1.0), sc, 0.5) * (0.75 + 0.5 * smoothstep(-0.2, 0.2, fp2.x));
          shopC = mix(shopC, dress, smoothstep(-spx, spx, d));
        }
        shopC = mix(shopC, sc * 0.55, sfar);
      }
      float open = step(0.42, sr);
      totalEmissiveRadiance += shop * open * shopC * glassM * 0.85 + env * shop * step(0.4, vWp.y) * step(vWp.y, 2.45) * (0.4 * fres + 0.25 * (1.0 - open));
      // Kapalı dükkân: kepenk. Vitrinin çerçevesi, alt eşiği ve üstündeki saçak koyu metaldir.
      float shut = shop * (1.0 - open) * step(vWp.y, 2.6) * step(0.05, sf) * step(sf, 0.95) * (1.0 - sfar);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.2) * (0.6 + 0.5 * abs(fract(vWp.y * 9.0) - 0.5) * 2.0), shut);
      diffuseColor.rgb *= 1.0 - shop * (0.65 * step(2.45, vWp.y) * step(vWp.y, 2.72) + 0.5 * step(vWp.y, 0.4));
      totalEmissiveRadiance += shop * open * sc * 0.16 * smoothstep(3.4, 2.7, vWp.y) * step(2.72, vWp.y);                                       // saçağın üstüne vuran ışık
      float letters = step(0.3, h21(vec2(floor(sf * 22.0), sid + vSeed * 5.0))) * step(0.22, sf) * step(sf, 0.78) * step(2.78, vWp.y) * step(vWp.y, 3.12);
      totalEmissiveRadiance += shop * step(0.6, fract(sr * 9.0)) * pal(sr * 13.0 + s3) * 1.9 * letters;
    } else if (kind < 8.5) {
      totalEmissiveRadiance += env * 0.12 * fres + uHaze * 0.25 * side;
    } else if (kind < 9.5) {
      // Işıklı pano: dar ve uzunsa dikey neon yazı, değilse değişen bir LED ekran.
      float hgt = vDim.w - vDim.x, big = step(0.6 * max(vSize.x, vSize.z), vDim.z) * side, asp = vDim.z / hgt;
      vec2 uv = vec2(vLoc.x / vDim.z + 0.5, (vWp.y - vDim.x) / hgt);
      vec3 c;
      if (asp < 0.5) {
        float rows = max(2.0, floor(1.0 / asp * 0.85 + 0.5));
        vec2 gq = vec2(uv.x, uv.y * rows), gi = floor(gq), gf = fract(gq);
        vec2 px = floor(vec2(gf.x * 5.0, gf.y * 6.0)); px.x = min(px.x, 4.0 - px.x);        // simetrik: harf gibi okunur
        float bit = step(0.42, h21(px + vec2(gi.y * 17.0, vSeed * 530.0))) * step(0.08, gf.x) * step(gf.x, 0.92) * step(0.1, gf.y) * step(gf.y, 0.9);
        float flick = 1.0 - 0.75 * step(0.9, h21(vec2(floor(uTime * 11.0), vSeed * 7.0))) * step(0.6, s5) * step(h21(vec2(gi.y, vSeed * 3.0)), 0.4);
        vec3 neon = pal(s3);
        c = neon * (bit * 2.6 * flick + 0.06);
      } else {
        float slide = floor(uTime / (2.4 + 2.2 * s4) + s1 * 5.0), k1 = h21(vec2(slide, vSeed * 31.0)), k2 = h21(vec2(slide + 0.5, vSeed * 57.0));
        vec3 a = pal(k1), b = pal(k1 + 0.3 + 0.35 * k2);
        float shape = k2 < 0.33 ? step(length((uv - vec2(0.28, 0.5)) * vec2(asp, 1.0)), 0.3)
          : (k2 < 0.66 ? step(0.5, fract((uv.x * asp + uv.y) * 1.5 - uTime * 0.35)) : step(uv.y, 0.5 + 0.25 * sin(uv.x * 5.0 + uTime * 1.6)));
        c = mix(a * 0.35, b, shape);
        float row = floor(uv.y * 6.0), bars = step(0.56, uv.x) * step(uv.x, 0.6 + 0.32 * h21(vec2(row, slide + vSeed))) * step(0.3, fract(uv.y * 6.0)) * step(fract(uv.y * 6.0), 0.7) * step(1.0, row) * step(row, 4.0);
        c = mix(c, vec3(1.0), bars * step(k2, 0.66));
        float led = max(fwidth(vLoc.x), fwidth(vWp.y)) * 5.0;
        c *= mix(0.55 + 0.75 * step(0.3, fract(vLoc.x * 5.0)) * step(0.3, fract(vWp.y * 5.0)), 0.92, smoothstep(0.25, 0.8, led)) * 1.7;
      }
      totalEmissiveRadiance += c * big + env * 0.1 * (1.0 - big);
    } else {
      totalEmissiveRadiance += mix(warm, vec3(1.0), 0.4) * (0.25 + 0.9 * smoothstep(vDim.x, vDim.w, vWp.y)) * side;
    }
    // Çatı: ıslak yüzey gökyüzünü yansıtır.
    totalEmissiveRadiance += env * 0.3 * step(0.5, vOn.y) * (0.5 + vnoise(vWp.xz * 0.6));
  }`;

/** Tabela rengi: gölgelendiricideki pal() ile aynı (koni rengini eşlemek için). */
export function neonColor(t) {
  const c = [0, 0.33, 0.67].map((o) => { const v = 0.5 + 0.5 * Math.cos(6.28318 * (t + o)); return v * v * 1.25 + 0.04; });
  return new THREE.Color(c[0], c[1], c[2]);
}

function buildingMesh(parts, U) {
  const geo = new THREE.BoxGeometry(1, 1, 1, 4, 1, 4);
  { const g = geo.groups[3], idx = Array.from(geo.index.array); idx.splice(g.start, g.count); geo.setIndex(idx); geo.clearGroups(); }   // alt yüz hiç görünmez
  const n = parts.length, f32 = (k, fn) => { const a = new Float32Array(n * k); parts.forEach((p, i) => a.set(fn(p), i * k)); return new THREE.InstancedBufferAttribute(a, k); };
  geo.setAttribute('aSeed', f32(1, (p) => [p.seed]));
  geo.setAttribute('aSize', f32(3, (p) => [p.w, p.h, p.d]));
  geo.setAttribute('aInfo', f32(4, (p) => [p.kind, p.taper, p.round, p.crown]));
  geo.setAttribute('aDim', f32(2, (p) => [p.y, p.top]));
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.3 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aSeed; attribute vec3 aSize; attribute vec4 aInfo; attribute vec2 aDim;
        varying vec3 vWp; varying vec3 vOn; varying vec3 vWn; varying float vSeed; varying vec4 vInfo; varying vec4 vDim; varying vec3 vLoc; varying vec3 vSize;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if (aInfo.z > 0.5 && abs(normal.y) < 0.5) objectNormal = normalize(vec3(position.x, 0.0, position.z));`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = vec3(position);
        { vec2 q = position.xz;
          if (aInfo.z > 0.5) { float l = length(q); if (l > 1e-5) q *= max(abs(q.x), abs(q.y)) / l; }            // kare → daire
          transformed.xz = q * mix(1.0, aInfo.y, position.y + 0.5);                                              // yukarı doğru daralma
          float xf = step(0.5, abs(normal.x)), tc = mix(position.x, position.z, xf), faceW = mix(aSize.x, aSize.z, xf), u = tc * faceW;
          if (aInfo.z > 0.5) { faceW = 0.7854 * aSize.x; u = atan(tc * 2.0) / 1.5708 * faceW; }
          vLoc = vec3(u, position.x * aSize.x, position.z * aSize.z);
          vDim = vec4(aDim.x, aDim.y, faceW, aDim.x + aSize.y);
          vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vOn = normal; vWn = objectNormal; vSeed = aSeed; vInfo = aInfo; vSize = aSize; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uSpan, uFlash, uFootK; uniform vec3 uHaze, uGrid;
        varying vec3 vWp; varying vec3 vOn; varying vec3 vWn; varying float vSeed; varying vec4 vInfo; varying vec4 vDim; varying vec3 vLoc; varying vec3 vSize;
        ${NOISE}
        vec3 pal(float t) { vec3 c = 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); return c * c * 1.25 + 0.04; }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        { float sa = fract(vSeed * 13.7), k = vInfo.x;
          vec3 alb = sa < 0.3 ? vec3(0.13, 0.15, 0.2) : (sa < 0.5 ? vec3(0.2, 0.11, 0.085) : (sa < 0.72 ? vec3(0.21, 0.19, 0.16) : vec3(0.09, 0.1, 0.13)));
          if (k > 1.5 && k < 2.5) alb = vec3(0.05, 0.065, 0.09);
          if (k > 5.5) alb = vec3(0.06, 0.063, 0.07);
          if (vOn.y > 0.5) { float edge = vInfo.z > 0.5 ? vSize.x * 0.5 - length(vLoc.yz) : min(vSize.x * 0.5 - abs(vLoc.y), vSize.z * 0.5 - abs(vLoc.z));
            alb = mix(vec3(0.03, 0.032, 0.038) * (0.7 + 0.6 * vnoise(vWp.xz * 1.3)), vec3(0.1), step(edge, 0.3) * step(k, 5.5)); }
          diffuseColor.rgb = alb; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FACADE}`)
      .replace('#include <fog_fragment>', /* glsl */ `
        #ifdef USE_FOG
          { float ff = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uHaze, fogColor, smoothstep(0.0, 150.0, vWp.y)) * (1.0 + uFlash * 4.0), ff); }
        #endif`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, n), O = new THREE.Object3D();
  parts.forEach((p, i) => { O.position.set(p.x, p.y + p.h / 2, p.z); O.scale.set(p.w, p.h, p.d); O.updateMatrix(); mesh.setMatrixAt(i, O.matrix); });
  mesh.frustumCulled = false;
  return mesh;
}

// ─────────────────────────────────────────── Islak sokak ───────────────────────────────────────────

function streetShader({ cell, road, lampX, lampZ }, U) {
  const C = cell.toFixed(2), H = (cell / 2).toFixed(2), R = road.toFixed(2);
  return {
    name: 'WetStreetShader',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, ...U },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main() { vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color; uniform sampler2D tDiffuse; uniform float uTime, uWet, uRain, uFlash, uDensity, uFootK, uOutK; uniform vec3 uFog, uHaze;
      varying vec4 vUv; varying vec3 vW;
      ${NOISE}
      // Damla halkası: her hücrede, her çevrimde yeni bir yere düşen bir damla. Yaş yalnızca zamandan gelir.
      vec2 ring(vec2 p, float sc, float sd) {
        vec2 g = p / sc, id = floor(g), f = fract(g) - 0.5;
        float cyc = uTime / (0.6 + 0.8 * h21(id + sd + 4.1)) + h21(id + sd) * 7.0, n = floor(cyc), age = cyc - n;
        vec2 d = f - (vec2(h21(id + n * 1.31 + sd), h21(id + n * 2.17 + sd + 8.0)) - 0.5) * 0.34;
        float l = length(d) + 1e-4, x = (l - age * 0.4) * 16.0;
        return d / l * sin(x * 3.2) * exp(-x * x) * (1.0 - age) * (1.0 - age) * step(h21(id + n * 3.3 + sd), 0.8);
      }
      void main() {
        vec2 p = vW.xz;
        float cx = abs(mod(p.x + ${H}, ${C}) - ${H}), cz = abs(mod(p.y + ${H}, ${C}) - ${H});
        float road = 1.0 - step(${R}, cx) * step(${R}, cz);                                  // yol mu, kaldırım mı
        float fpx = max(fwidth(p.x), fwidth(p.y)) * uOutK, lod = 1.0 - smoothstep(0.04, 0.3, fpx);     // uzakta ayrıntı söner
        /* Film pikselinin yerdeki izi desenin dalga boyuna yaklaşınca desen ortalamasına söner: halkalar (dalga boyu 7 cm) ve ince gren
           yukarıdan bakışta piksel piksel kıvılcıma dönmez, kare her ölçekte aynı kalır. */
        float lodR = 1.0 - smoothstep(0.012, 0.04, fpx), lodN = 1.0 - smoothstep(0.03, 0.1, fpx), lodM = 1.0 - smoothstep(0.06, 0.2, fpx);
        float pn = vnoise(p * 0.3) * 0.65 + vnoise(p * 1.4) * 0.35;
        float gutter = smoothstep(${(road - 1.3).toFixed(2)}, ${(road - 0.15).toFixed(2)}, min(cx, cz)) * step(min(cx, cz), ${R}) * step(${R}, max(cx, cz));
        float puddle = max(smoothstep(0.62 - 0.12 * uWet, 0.68 - 0.06 * uWet, pn) * mix(0.5, 1.0, road), gutter * smoothstep(0.25, 0.5, vnoise(p * 0.8 + 3.0)) * 0.9);
        vec2 rip = (ring(p, 0.9, 0.0) + ring(p + 3.3, 0.55, 7.0) + ring(p + 1.7, 1.5, 13.0)) * lodR * uRain;
        float rough = mix(0.045, 0.0, puddle) * (1.0 + (0.8 * vnoise(p * 4.0) - 0.4) * lodM);                // asfaltın pürüzü yansımayı yana da dağıtır
        vec4 uv = vUv;
        vec3 V = normalize(cameraPosition - vW);
        uv.xy += rip * (0.006 + 0.02 * puddle) * clamp(V.y * 5.0, 0.12, 1.0) * uv.w;
        // Islak asfalt ışığı kameraya doğru uzatır: yansıma dikey yönde yayılarak örneklenir.
        float L = mix(0.085, 0.003, puddle) * (0.6 + 0.8 * vnoise(p * 2.3));
        /* Yayılma, yansımanın küçültülmüş düzeylerinden (mip) okunur: örneklerin arası kaç dokuysa düzey odur, aralar boş kalmaz. Eskiden örnekler piksel piksel titretiliyordu;
           farın yansıması ıslak asfaltta düzgün bir ışık yolu değil, nokta nokta bir elek oluyordu ve görünüşü kare boyuna bağlıydı. */
        vec2 tsz = vec2(textureSize(tDiffuse, 0)); vec2 at = uv.xy / uv.w; float lodL = clamp(log2(max(L / 4.5, rough * 0.35) * tsz.y), 0.0, 6.0);
        vec3 refl = vec3(0.0); float ws = 0.0;
        for (int i = 0; i < 10; i++) { float k = float(i) / 4.5 - 1.0, w = exp(-k * k * 2.2), hx = fract(0.5 + float(i) * 0.618034) - 0.5;
          refl += min(textureLod(tDiffuse, at + vec2(hx * rough, k * L), lodL).rgb, vec3(12.0)) * w; ws += w; }
        refl /= ws;
        float fres = 0.06 + 0.94 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
        vec3 base = mix(vec3(0.03, 0.031, 0.038), vec3(0.009, 0.01, 0.014), road) * (1.0 + (0.8 * vnoise(p * 8.0) - 0.4) * lodN) * mix(1.0, 0.55, puddle);
        // Şerit çizgileri, bordür ve kavşak önlerinde yaya geçitleri.
        float inX = step(cx, ${R}) * step(${R}, cz), inZ = step(cz, ${R}) * step(${R}, cx);
        /* kenarlar piksel ayak izi kadar yumuşak: basamak işlevi dolgu içinde kenar yumuşatma almaz, çizgiler tırtıklı durup kayarken kırpışıyordu */
        vec2 pw = fwidth(p) * 0.75 + 1e-4; float bx = ${(road - 0.5).toFixed(2)}, z0 = ${(road + 0.8).toFixed(2)}, z1 = ${(road + 3.0).toFixed(2)};
        float dash = smoothstep(-pw.y, pw.y, 1.0 - abs(mod(p.y, 4.0) - 3.0)) * (1.0 - smoothstep(0.07, 0.13 + pw.x, cx)) * inX + smoothstep(-pw.x, pw.x, 1.0 - abs(mod(p.x, 4.0) - 3.0)) * (1.0 - smoothstep(0.07, 0.13 + pw.y, cz)) * inZ;
        float zeb = inX * smoothstep(-pw.y, pw.y, min(cz - z0, z1 - cz)) * smoothstep(-pw.x, pw.x, 0.275 - abs(mod(p.x, 1.1) - 0.825)) * smoothstep(-pw.x, pw.x, bx - cx)
          + inZ * smoothstep(-pw.x, pw.x, min(cx - z0, z1 - cx)) * smoothstep(-pw.y, pw.y, 0.275 - abs(mod(p.y, 1.1) - 0.825)) * smoothstep(-pw.y, pw.y, bx - cz);
        float wear = 0.725 + (0.55 * vnoise(p * 3.0) - 0.275) * lodM;
        base += (vec3(0.2, 0.17, 0.09) * dash + vec3(0.16, 0.16, 0.15) * zeb * wear) * (1.0 - 0.5 * puddle);
        base += vec3(0.05) * (1.0 - road) * smoothstep(0.25, 0.0, min(cx, cz) - ${R}) * lod;   // bordür taşı
        // Sokak lambalarının zemindeki ışık havuzu.
        vec2 lp = vec2(cx - ${lampX.toFixed(2)}, abs(mod(p.y, ${C}) - ${H}) - ${lampZ.toFixed(2)});
        base += vec3(1.0, 0.6, 0.28) * 0.085 * exp(-dot(lp, lp) / 11.0) * (1.0 + (0.6 * vnoise(p * 6.0) - 0.3) * lodN);
        base *= 1.0 + uFlash * 9.0;
        vec3 col = base + refl * color * mix(0.3, 1.0, puddle) * mix(0.55, 1.0, uWet) * (0.22 + 0.78 * fres);
        col += refl * length(rip) * 0.35;                                                    // halkanın sırtı ışığı yakalar
        float d = length(cameraPosition - vW);
        col = mix(col, uHaze * (1.0 + uFlash * 4.0), 1.0 - exp(-uDensity * uDensity * d * d));
        gl_FragColor = vec4(col, 1.0);
      }`,
  };
}

// ─────────────────────────────────────────── Işık konileri ───────────────────────────────────────────

/**
 * Pus içinde görünen ışık hüzmeleri: tek InstancedMesh, toplamalı karışım.
 * list: [{ position: [x, y, z], direction: [x, y, z], length, radius, flat, color, intensity }]
 * → mesh; mesh.setCone(i, cone) ile her karede yeniden yerleştirilebilir (far, projektör), mesh.update(time) pusu oynatır.
 * far: bu uzaklıktan sonra koniler görünmez (havadan bakınca küçük üçgenlere dönüşmesinler).
 */
export function createLightCones(list, { count = list.length, density = 0.0026, far = 1e5, layer = CITY_FX_LAYER, segments = 20 } = {}) {
  const geo = new THREE.ConeGeometry(1, 1, segments, 1, true);
  geo.translate(0, -0.5, 0); geo.rotateX(-Math.PI / 2);     // tepe orijinde, eksen +z, taban z = 1
  const col = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  geo.setAttribute('aColor', col);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uDensity: { value: density }, uGain: { value: 1 }, uFar: { value: far } },
    vertexShader: /* glsl */ `
      attribute vec4 aColor; varying vec4 vColor; varying vec3 vW; varying vec3 vN; varying float vAx;
      void main() {
        mat4 m = modelMatrix * instanceMatrix; mat3 im = mat3(m);
        vec4 w = m * vec4(position, 1.0); vW = w.xyz; vAx = position.z; vColor = aColor;
        vN = normalize(im * (normal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]))));
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDensity, uGain, uFar; varying vec4 vColor; varying vec3 vW; varying vec3 vN; varying float vAx;
      ${NOISE}
      void main() {
        vec3 V = cameraPosition - vW; float d = length(V);
        float body = pow(abs(dot(normalize(vN), V / d)), 2.6);                               // kenarda incelir: hacim gibi görünür
        float a = body * 0.16 / (vAx * 2.6 + 0.16) * smoothstep(1.0, 0.7, vAx);              // ışık kaynağa yakın yoğun
        a *= 0.65 + 0.7 * vnoise(vW.xz * 0.45 + vec2(uTime * 0.5, vW.y * 0.6 - uTime * 0.3)); // pus düzgün değil, sürükleniyor
        a *= smoothstep(0.8, 5.0, d) * smoothstep(uFar, uFar * 0.35, d) * exp(-uDensity * uDensity * d * d);
        gl_FragColor = vec4(vColor.rgb * vColor.a * a * uGain, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const P = new THREE.Vector3(), D = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4(), C = new THREE.Color();
  mesh.setCone = (i, { position, direction = [0, -1, 0], length = 8, radius = 3, flat = 1, color = '#ffd9a0', intensity = 1 }) => {
    P.fromArray(position); D.fromArray(direction).normalize(); Q.setFromUnitVectors(Z, D); S.set(radius, radius * flat, length);
    mesh.setMatrixAt(i, M.compose(P, Q, S));
    C.set(color); col.setXYZW(i, C.r, C.g, C.b, intensity);
    mesh.instanceMatrix.needsUpdate = col.needsUpdate = true;
  };
  list.forEach((c, i) => mesh.setCone(i, c));
  mesh.update = (time) => { mat.uniforms.uTime.value = time; };
  mesh.frustumCulled = false; mesh.layers.set(layer); mesh.renderOrder = 5;
  return mesh;
}

/** Tek bir ışık konisi: createLightCone({ position, direction, length, radius, color, intensity }). */
export const createLightCone = (cone = {}, opts) => createLightCones([{ position: [0, 8, 0], ...cone }], opts);

// ─────────────────────────────────────────── Yağmur ───────────────────────────────────────────

/**
 * Kapalı biçimli yağmur: her damlanın konumu zamanın bir işlevidir, benzetim durumu yoktur.
 * Damlalar dünyaya bağlıdır ve kameranın çevresindeki bir kutuda sarılır; kamera hareket edince paralaks doğar.
 * createRain({ count, box: [x, y, z], speed, wind: [x, z], length, width, opacity, color, height, lamps }) → mesh; mesh.update(time).
 * height: çıktının piksel yüksekliği (çizgi bir pikselden inceyse solar, kırpışmaz). lamps: { cell, x, z, y, color } lamba ızgarası;
 * damlalar lamba konisinin içinde parlar.
 */
export function createRain({ count = 16000, box = [70, 46, 70], speed = 30, wind = [3.5, 1.2], length = 1.1, width = 0.022, opacity = 0.7, color = '#9fb4d8',
  height = 1080, density = 0.0026, seed = 11, lamps = null, layer = CITY_FX_LAYER } = {}) {
  const R = mulberry32(seed), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  const s = new Float32Array(count * 4);
  for (let i = 0; i < s.length; i++) s[i] = R();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
  geo.instanceCount = count;
  const L = lamps ?? { cell: 30, x: -1000, z: 6, y: 7.8, color: '#ffb060' };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uBox: { value: new THREE.Vector3(...box) }, uVel: { value: new THREE.Vector3(wind[0], -speed, wind[1]) }, uLen: { value: length }, uWidth: { value: width },
      uOutK: outputDensity, uPx: { value: height }, uOpacity: { value: opacity }, uColor: { value: new THREE.Color(color) }, uDensity: { value: density }, uFlash: { value: 0 },
      uLamp: { value: new THREE.Vector4(L.cell, L.x, L.z ?? 6, L.y ?? 7.8) }, uLampColor: { value: new THREE.Color(L.color ?? '#ffb060') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uLen, uWidth, uPx, uDensity, uOutK; uniform vec3 uBox, uVel; uniform vec4 uLamp;
      attribute vec4 aSeed; varying vec2 vQ; varying float vA; varying float vLamp;
      void main() {
        vec3 base = aSeed.xyz * uBox + uVel * uTime * (0.8 + 0.4 * aSeed.w);
        vec3 p = mod(base - cameraPosition, uBox) - 0.5 * uBox + cameraPosition;              // kameranın çevresinde sarılır, dünyaya bağlı kalır
        vec3 dir = normalize(uVel), toCam = cameraPosition - p; float d = length(toCam);
        float px = uWidth * projectionMatrix[1][1] * uPx * 0.5 / max(d, 0.01), wpx = max(px, 2.0 * uOutK); /* iki pikselden ince şerit kenar yumuşatmanın dört örneğinden kaçar: lambanın altındaki damla kesik kesik bir çizgi olur */
        vec3 sideV = normalize(cross(dir, toCam)) * (uWidth * wpx / px) * 0.5;
        vec3 w = p - dir * uLen * (0.6 + 0.8 * aSeed.w) * position.y + sideV * position.x;
        vec3 e = abs(p - cameraPosition) / (0.5 * uBox);
        vA = (px / wpx) * smoothstep(1.0, 0.75, max(e.x, max(e.y, e.z))) * smoothstep(2.0, 7.0, d) * step(0.0, p.y) * exp(-uDensity * uDensity * d * d);
        // Lamba konisinin içindeki damla parlar.
        float hc = uLamp.x * 0.5; vec2 lp = vec2(abs(mod(p.x + hc, uLamp.x) - hc) - uLamp.y, abs(mod(p.z, uLamp.x) - hc) - uLamp.z);
        float below = uLamp.w - p.y;
        vLamp = below > 0.0 ? smoothstep(1.0, 0.25, length(lp) / (0.25 + below * 0.46)) * (0.35 + 2.2 / (1.0 + below * 0.5)) : 0.0;
        vQ = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity, uFlash; uniform vec3 uColor, uLampColor; varying vec2 vQ; varying float vA; varying float vLamp;
      void main() {
        float a = (1.0 - vQ.x * vQ.x) * smoothstep(0.0, 0.25, vQ.y) * smoothstep(1.0, 0.6, vQ.y) * vA * uOpacity;
        gl_FragColor = vec4((uColor * (0.3 + uFlash * 1.5) + uLampColor * vLamp * 1.6) * a, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.layers.set(layer); mesh.renderOrder = 6;
  mesh.update = (time, { flash = 0 } = {}) => { mat.uniforms.uTime.value = time; mat.uniforms.uFlash.value = flash; };
  return mesh;
}

// ─────────────────────────────────────────── Gökyüzü ve şimşek ───────────────────────────────────────────

/** Şimşeğin parlaklık zarfı: dt saniye önce çakan şimşek için 0 → 1. Üç kısa çakış; durum tutmaz. */
export function lightningFlash(dt) {
  if (dt < 0) return 0;
  const p = (t0, k, a) => (dt >= t0 ? a * Math.exp(-(dt - t0) * k) : 0);
  return Math.max(p(0, 16, 1), p(0.12, 22, 0.75), p(0.3, 9, 0.5));
}

/** Kapalı gece göğü: bulutları alttan şehir ışığı, şimşek anında içeriden bir parlama aydınlatır. → mesh; mesh.update(time, { flash, dir }). */
export function createStormSky({ radius = 5000, glow = '#5e4070', zenith = '#0b0d1c', flashColor = '#b9cdff' } = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uFlash: { value: 0 }, uDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() }, uGlow: { value: new THREE.Color(glow) }, uZenith: { value: new THREE.Color(zenith) }, uFlashColor: { value: new THREE.Color(flashColor) } },
    vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uFlash; uniform vec3 uDir, uGlow, uZenith, uFlashColor; varying vec3 vD;
      ${NOISE}
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vD); float h = clamp(d.y, 0.0, 1.0);
        vec2 uv = d.xz / (abs(d.y) + 0.22) * 1.4 + vec2(uTime * 0.012, uTime * 0.005);
        float n = fbm(uv), n2 = fbm(uv * 2.1 + n * 1.5 + 4.0);                                // katlanmış gürültü: yağmur bulutu
        float cl = smoothstep(0.25, 0.8, n * 0.6 + n2 * 0.5);
        vec3 c = mix(uGlow, uZenith, pow(h, 0.38)) * (0.45 + 1.1 * cl);                       // bulut tabanı şehir ışığıyla aydınlanır
        float near = pow(max(dot(d, normalize(uDir)), 0.0), 6.0);
        c += uFlashColor * uFlash * (0.25 + 2.4 * near) * (0.3 + 1.3 * cl * cl);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  mesh.update = (time, { flash = 0, dir } = {}) => { mat.uniforms.uTime.value = time; mat.uniforms.uFlash.value = flash; if (dir) mat.uniforms.uDir.value.fromArray(dir).normalize(); };
  return mesh;
}

/**
 * Tohumlu şimşek: orta nokta kaydırmayla kırılan bir ana kol ve yan dallar; kameraya dönük şeritler.
 * createLightning({ seed, from, to, width, branches, color }) → mesh; mesh.strike(dt) parlaklığı ayarlar ve zarfı döndürür.
 */
export function createLightning({ seed = 7, from = [0, 420, 0], to = [0, 0, 0], width = 2.4, branches = 5, jitter = 0.17, color = '#cfdcff', power = 14 } = {}) {
  const R = mulberry32(seed), segs = [];
  const bolt = (a, b, w, depth) => {
    let pts = [a, b];
    for (let it = 0; it < depth; it++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * jitter;
        next.push([(p[0] + q[0]) / 2 + (R() - 0.5) * 2 * len, (p[1] + q[1]) / 2 + (R() - 0.5) * len * 0.6, (p[2] + q[2]) / 2 + (R() - 0.5) * 2 * len], q);
      }
      pts = next;
    }
    for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1], w]);
    return pts;
  };
  const main = bolt(from, to, width, 6), H = from[1] - to[1];
  for (let i = 0; i < branches; i++) {
    const s = main[Math.floor((0.12 + 0.6 * R()) * (main.length - 1))], len = H * (0.14 + 0.24 * R()), ang = R() * Math.PI * 2;
    bolt(s, [s[0] + Math.cos(ang) * len * 0.7, s[1] - len * (0.5 + 0.5 * R()), s[2] + Math.sin(ang) * len * 0.3], width * (0.3 + 0.25 * R()), 4);
  }
  const n = segs.length, A = new Float32Array(n * 12), B = new Float32Array(n * 12), Q = new Float32Array(n * 12), idx = [];
  segs.forEach(([a, b, w], i) => {
    for (let v = 0; v < 4; v++) { A.set(a, i * 12 + v * 3); B.set(b, i * 12 + v * 3); Q.set([v % 2 ? 1 : -1, v >> 1, w], i * 12 + v * 3); }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(A, 3)); geo.setAttribute('aB', new THREE.BufferAttribute(B, 3)); geo.setAttribute('aQ', new THREE.BufferAttribute(Q, 3));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uPower: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      attribute vec3 aB; attribute vec3 aQ; varying float vS;
      void main() { vec3 p = mix(position, aB, aQ.y), s = normalize(cross(aB - position, cameraPosition - p)); vS = aQ.x;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p + s * aQ.x * aQ.z * 0.5, 1.0); }`,
    fragmentShader: 'uniform float uPower; uniform vec3 uColor; varying float vS; void main() { float a = 1.0 - vS * vS; gl_FragColor = vec4(uColor * uPower * a * a, 1.0); }',
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.visible = false;
  mesh.strike = (dt) => { const e = lightningFlash(dt); mat.uniforms.uPower.value = e * power; mesh.visible = e > 0.12; return e; };
  return mesh;
}

// ─────────────────────────────────────────── Şehir ───────────────────────────────────────────

/**
 * Hepsi bir arada gece şehri.
 * createCity({ seed, cols, rows, cell, road, avenue, width, height, fog, haze, density, wet, rain, span, cones, signs })
 *   → { group, layout, buildings, lamps, signs, mesh, ground, cones, uniforms, update(time, { flash }) }
 * width/height: çıktı boyutu (yansıma dokusu için). span: pencere ışıklarının değiştiği süre (saniye).
 * Sahnede THREE.FogExp2 varsa yoğunluğu `density` ile aynı olmalıdır.
 */
export function createCity({ seed = 1, cols = [-14, 14], rows = [-42, 5], cell = 30, road = 5, avenue = 0, width = 1920, height = 1080, fog = '#2b2342', haze = '#3d2c50',
  density = 0.0026, wet = 1, rain = 1, span = 30, cones = true, signs = 1, reflection = 0.75 } = {}) {
  const layout = cityLayout({ seed, cols, rows, cell, road, avenue, signs });
  const G = layout.grid, group = new THREE.Group(), O = new THREE.Object3D();
  const U = { uTime: { value: 0 }, uSpan: { value: span }, uFlash: { value: 0 }, uHaze: { value: new THREE.Color(haze) }, uGrid: { value: new THREE.Vector3(cell, G.lampZ, G.lampY) },
    /* uFootK: çizilen hedefte bir pikselin kompozisyonun kaç pikseli ettiği (--scale 2 karede 2). Ayrıntının uzakta ortalamaya sönmesi (pencereler, duvar örgüsü, vitrin içi)
       bununla ölçülür: 4K kare 1080 karenin gösterdiği ayrıntıyı gösterir, yalnız kenarları keskindir. Kenar yumuşatması gerçek pikselle kalır. */
    uFootK: { value: 1 } };

  const mesh = buildingMesh(layout.parts, U); mesh.onBeforeRender = (r) => { U.uFootK.value = targetDensity(r); };
  group.add(mesh);

  const ground = new Reflector(new THREE.PlaneGeometry((cols[1] - cols[0]) * cell * 6, (rows[1] - rows[0]) * cell * 6), {
    textureWidth: Math.round(width * reflection), textureHeight: Math.round(height * reflection), color: new THREE.Color(1, 1, 1), clipBias: 0.02,
    shader: streetShader(G, { uTime: U.uTime, uFlash: U.uFlash, uHaze: U.uHaze, uFootK: U.uFootK, uOutK: outputDensity, uWet: { value: wet }, uRain: { value: rain }, uFog: { value: new THREE.Color(fog) }, uDensity: { value: density } }),
  });
  { const t = ground.getRenderTarget().texture; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; } // ıslak zemin yansımayı düzeylerinden okur (bkz. streetShader)
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((cols[0] + cols[1]) * cell / 2, 0, (rows[0] + rows[1]) * cell / 2);
  group.add(ground);

  // Sokak lambaları: direk ve yola uzanan kol tek geometri, armatür ayrı (parlak).
  const lamps = layout.lamps, pole = new THREE.BoxGeometry(0.16, G.lampY, 0.16), arm = new THREE.BoxGeometry(2.0, 0.1, 0.1);
  pole.translate(1.9, G.lampY / 2, 0); arm.translate(0.95, G.lampY - 0.05, 0);
  const poles = new THREE.InstancedMesh(mergeGeometries([pole, arm]), new THREE.MeshStandardMaterial({ color: '#0d0f15', roughness: 0.5, metalness: 0.6 }), lamps.length);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 2.5, 1.1) }), lamps.length);
  lamps.forEach(([x, y, z, s], i) => {
    O.scale.setScalar(1); O.rotation.set(0, s > 0 ? 0 : Math.PI, 0); O.position.set(x, 0, z); O.updateMatrix(); poles.setMatrixAt(i, O.matrix);
    O.rotation.set(0, 0, 0); O.position.set(x, y - 0.12, z); O.updateMatrix(); heads.setMatrixAt(i, O.matrix);
  });
  poles.frustumCulled = heads.frustumCulled = false;
  group.add(poles, heads);

  // Gökdelen tepelerinde yanıp sönen uçak uyarı ışıkları.
  const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.3, 0.2), fog: false }), layout.beacons.length);
  layout.beacons.forEach(([x, y, z], i) => { O.position.set(x, y, z); O.updateMatrix(); beacons.setMatrixAt(i, O.matrix); });
  beacons.frustumCulled = false;
  group.add(beacons);

  // Pus içinde hüzmeler: her lambanın altında bir koni, her LED ekranın önünde geniş bir ışık.
  let coneMesh = null;
  if (cones) {
    const list = lamps.map(([x, y, z]) => ({ position: [x, y - 0.1, z], direction: [0, -1, 0], length: y, radius: 3.8, color: '#ffb468', intensity: 0.65 }));
    for (const s of layout.signs) if (s.type === 'screen') list.push({ position: [s.x - s.nx * 1.5, s.y, s.z], direction: [s.nx, -0.3, s.nz], length: 16, radius: s.w * 0.95, flat: 0.75, color: '#a9c4ff', intensity: 0.45 });
    coneMesh = createLightCones(list, { density, far: 240 });
    group.add(coneMesh);
  }

  return {
    group, layout, buildings: layout.buildings, lamps, signs: layout.signs, grid: G, mesh, ground, cones: coneMesh, beacons, uniforms: U,
    /** time saniye; flash 0…1 şimşek parlaklığı (lightningFlash). */
    update(time, { flash = 0 } = {}) {
      U.uTime.value = time; U.uFlash.value = flash;
      coneMesh?.update(time);
      const s = Math.sin(time * 3.2) * 0.5 + 0.5, k = 0.15 + 0.85 * Math.min(1, Math.max(0, (s - 0.55) / 0.2));
      beacons.material.color.setRGB(5 * k, 0.3 * k, 0.2 * k);
    },
  };
}
