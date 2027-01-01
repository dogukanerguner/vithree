// Dinamik dekor: tohumdan üretilen eşyalar ve dünyalar. Hazır model yok; her parça parametrelerinden kurulur.
//   furnish(ctx, { seed, palette, wallZ })  → odayı döşer: bitki, lamba, kitaplık, koltuk, tablo, pencere, halı…
//   worldPreset(seed, { palette })          → dış mekân: gökyüzü, ışık, zemin, ağaç türleri, ufuk, evler, gölet…
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, mulberry32 } from 'vithree';
import { createPattern } from './patterns.js';
import { palette as getPalette, mix, luma } from './palettes.js';

const TAU = Math.PI * 2;
const G = { sphere: new THREE.SphereGeometry(1, 20, 14), cyl: new THREE.CylinderGeometry(1, 1, 1, 16), cone: new THREE.ConeGeometry(1, 1, 14), box: new THREE.BoxGeometry(1, 1, 1), octa: new THREE.OctahedronGeometry(1, 0), cone4: new THREE.ConeGeometry(1, 1, 4), cone6: new THREE.ConeGeometry(1, 1, 6), prism: new THREE.CylinderGeometry(1, 1, 1, 3).rotateY(-Math.PI / 2).rotateZ(Math.PI / 2) };
const hx = (v) => '#' + v.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
const strSeed = (v) => { if (typeof v === 'number') return v >>> 0; let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
function tools(seed) {
  const R = mulberry32(strSeed(seed) * 2654435761 + 1013), mats = new Map();
  return {
    R, r: (a, b) => a + (b - a) * R(), pick: (l) => l[Math.floor(R() * l.length)], chance: (p) => R() < p, int: (a, b) => a + Math.floor(R() * (b - a + 1)),
    mat: (c, o) => { const k = c + JSON.stringify(o ?? ''); if (!mats.has(k)) mats.set(k, toon(c, o)); return mats.get(k); },
  };
}
const put = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; };
const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

// ── Oda eşyaları: her biri (g, T, C) alır; g yerel grup (taban y = 0), C renk seçici. Yaklaşık yüksekliğini döndürür.
const FURNITURE = {
  plant(g, T, C) {
    const h = T.r(0.5, 1.0), pot = T.mat(C()), green = T.mat(T.pick(['#3fa873', '#2f8f6a', '#6ddc7a', '#4d9482', '#8ac46a'])), kind = T.pick(['ball', 'tall', 'cactus', 'fern', 'tree']);
    const p = put(g, new THREE.CylinderGeometry(0.34, 0.24, h * 0.6, 16), pot, 0, h * 0.3, 0);
    void p;
    let top = h * 0.6;
    if (kind === 'ball') for (let i = 0, n = T.int(3, 6); i < n; i++) put(g, G.sphere, green, T.r(-0.3, 0.3), top + T.r(0.2, 0.75), T.r(-0.2, 0.2), T.r(0.26, 0.44));
    if (kind === 'tall') for (let i = 0, n = T.int(4, 7); i < n; i++) { const l = put(g, G.sphere, green, 0, top + 0.6, 0, 0.1, T.r(0.6, 1.1), 0.24); l.rotation.set(T.r(-0.4, 0.4), (i / n) * TAU, T.r(-0.45, 0.45)); }
    if (kind === 'cactus') { const ch = T.r(0.8, 1.6); put(g, new THREE.CapsuleGeometry(0.2, ch, 6, 14), green, 0, top + ch / 2 + 0.1, 0); for (const s of [-1, 1]) if (T.chance(0.7)) { const y = top + T.r(0.4, ch * 0.8); put(g, new THREE.CapsuleGeometry(0.1, 0.3, 4, 10), green, s * 0.34, y + 0.2, 0); put(g, new THREE.CapsuleGeometry(0.1, 0.14, 4, 10), green, s * 0.22, y, 0).rotation.z = Math.PI / 2; } top += ch; }
    if (kind === 'fern') for (let i = 0, n = T.int(6, 10); i < n; i++) { const a = (i / n) * TAU, l = put(g, G.sphere, green, Math.cos(a) * 0.34, top + 0.22, Math.sin(a) * 0.34, 0.5, 0.06, 0.16); l.rotation.set(0, -a, 0.5); }
    if (kind === 'tree') { const th = T.r(0.8, 1.5); put(g, G.cyl, T.mat('#8a5a3c'), 0, top + th / 2, 0, 0.06, th, 0.06); put(g, G.sphere, green, 0, top + th + 0.25, 0, T.r(0.45, 0.7), T.r(0.45, 0.7), 0.5); top += th + 0.5; }
    return top + 0.9;
  },
  lamp(g, T, C) {
    const h = T.r(2.0, 3.0), dark = T.mat('#3a3470'), c = C(), shade = T.mat(c, { emissive: c, emissiveIntensity: 0.55 }), k = T.pick(['cone', 'drum', 'globe', 'arc']);
    put(g, G.cyl, dark, 0, 0.04, 0, 0.36, 0.08, 0.36); put(g, G.cyl, dark, 0, h / 2, 0, 0.035, h, 0.035);
    if (k === 'cone') put(g, new THREE.CylinderGeometry(0.22, 0.5, 0.55, 20), shade, 0, h, 0);
    if (k === 'drum') put(g, G.cyl, shade, 0, h, 0, 0.4, 0.5, 0.4);
    if (k === 'globe') put(g, G.sphere, shade, 0, h + 0.1, 0, 0.36);
    if (k === 'arc') { const a = put(g, new THREE.TorusGeometry(0.7, 0.035, 8, 20, Math.PI), dark, 0.7, h, 0); void a; put(g, G.sphere, shade, 1.4, h - 0.25, 0, 0.3, 0.26, 0.3); }
    return h + 0.5;
  },
  shelf(g, T, C) {
    const w = T.r(1.4, 2.6), rows = T.int(2, 4), rh = T.r(0.62, 0.8), d = 0.5, wood = T.mat(T.pick(['#c98b5a', '#8a5a3c', '#f1e6d2', '#5a4632', C()]));
    put(g, rbox(w + 0.12, rows * rh + 0.12, d), wood, 0, (rows * rh + 0.12) / 2, 0);
    for (let j = 0; j < rows; j++) {
      put(g, G.box, T.mat('#2b2238'), 0, j * rh + rh / 2 + 0.06, 0.02, w - 0.02, rh - 0.08, d).userData.noOutline = true;
      for (let x = -w / 2 + 0.1; x < w / 2 - 0.2;) {
        const bw = T.r(0.07, 0.16), bh = rh * T.r(0.55, 0.85);
        if (T.chance(0.82)) { const b = put(g, G.box, T.mat(C()), x + bw / 2, j * rh + 0.1 + bh / 2, 0.12, bw, bh, 0.34); if (T.chance(0.12)) b.rotation.z = 0.28; b.userData.noOutline = true; }
        else { put(g, G.sphere, T.mat(C()), x + 0.14, j * rh + 0.27, 0.14, 0.15); x += 0.2; }
        x += bw + 0.012;
      }
    }
    return rows * rh + 0.2;
  },
  sofa(g, T, C) {
    const w = T.r(1.6, 3.2), c = C(), m = T.mat(c), m2 = T.mat(mix(c, '#000000', 0.18)), leg = T.mat('#5a4632'), n = Math.max(1, Math.round(w / 1.0));
    put(g, rbox(w, 0.42, 1.0, 0.14), m, 0, 0.5, 0); put(g, rbox(w, 0.95, 0.3, 0.14), m2, 0, 0.9, -0.38);
    for (const s of [-1, 1]) { put(g, rbox(0.3, 0.72, 1.0, 0.13), m2, s * (w / 2 + 0.08), 0.62, 0); for (const z of [-0.36, 0.36]) put(g, G.cyl, leg, s * (w / 2 - 0.12), 0.14, z, 0.05, 0.28, 0.05); }
    for (let i = 0; i < n; i++) put(g, rbox(w / n - 0.08, 0.2, 0.8, 0.09), m, (i - (n - 1) / 2) * (w / n), 0.76, 0.06);
    if (T.chance(0.7)) put(g, rbox(0.46, 0.46, 0.18, 0.08), T.mat(C()), T.r(-w / 3, w / 3), 1.02, -0.12).rotation.set(-0.3, 0, T.r(-0.3, 0.3));
    return 1.5;
  },
  table(g, T, C) {
    const w = T.r(0.9, 1.6), h = T.r(0.6, 1.0), round = T.chance(0.5), wood = T.mat(T.pick(['#c98b5a', '#f1e6d2', '#8a5a3c', C()]));
    if (round) { put(g, G.cyl, wood, 0, h, 0, w / 2, 0.07, w / 2); put(g, G.cyl, wood, 0, h / 2, 0, 0.07, h, 0.07); put(g, G.cyl, wood, 0, 0.03, 0, w * 0.3, 0.06, w * 0.3); }
    else { put(g, rbox(w, 0.08, 0.8, 0.03), wood, 0, h, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(g, G.cyl, wood, sx * (w / 2 - 0.08), h / 2, sz * 0.32, 0.04, h, 0.04); }
    const k = T.pick(['vase', 'books', 'bowl', 'cup']);
    if (k === 'vase') { put(g, new THREE.CylinderGeometry(0.08, 0.14, 0.36, 14), T.mat(C()), 0, h + 0.22, 0); for (let i = 0; i < 3; i++) { put(g, G.cyl, T.mat('#3fa873'), (i - 1) * 0.07, h + 0.6, 0, 0.012, 0.44, 0.012).userData.noOutline = true; put(g, G.sphere, T.mat(C()), (i - 1) * 0.1, h + 0.84 + (i % 2) * 0.08, 0, 0.09); } return h + 1.1; }
    if (k === 'books') for (let i = 0, n = T.int(2, 4); i < n; i++) put(g, rbox(0.42, 0.08, 0.3, 0.02), T.mat(C()), T.r(-0.04, 0.04), h + 0.08 + i * 0.085, 0).rotation.y = T.r(-0.3, 0.3);
    if (k === 'bowl') { put(g, new THREE.SphereGeometry(0.24, 18, 10, 0, TAU, Math.PI / 2, Math.PI / 2), T.mat(C()), 0, h + 0.28, 0); for (let i = 0; i < 4; i++) put(g, G.sphere, T.mat(C()), T.r(-0.1, 0.1), h + 0.3, T.r(-0.1, 0.1), 0.085); }
    if (k === 'cup') { put(g, G.cyl, T.mat('#f6f2ea'), 0.1, h + 0.13, 0, 0.08, 0.18, 0.08); put(g, G.cyl, T.mat(C()), -0.2, h + 0.06, 0.1, 0.16, 0.03, 0.16); }
    return h + 0.5;
  },
  blocks(g, T, C) {
    let top = 0;
    for (let i = 0, n = T.int(2, 5), x = 0; i < n; i++) {
      const s = T.r(0.4, 0.75), k = T.pick(['box', 'box', 'cyl', 'ball', 'cone']), m = T.chance(0.3) ? toon('#ffffff', { map: createPattern({ seed: T.int(0, 1e6), use: T.pick(['stripes', 'dots', 'checker', 'chevron', 'stars']), colors: [C(), C()], size: 256 }).use(2, 2) }) : T.mat(C());
      const stack = i > 0 && T.chance(0.45), y = stack ? top : 0;
      if (!stack) x = i ? x + T.r(0.5, 0.8) : 0;
      const o = k === 'box' ? put(g, rbox(s, s, s, 0.05), m, x, y + s / 2, T.r(-0.2, 0.2)) : k === 'cyl' ? put(g, G.cyl, m, x, y + s / 2, 0, s / 2, s, s / 2) : k === 'ball' ? put(g, G.sphere, m, x, y + s / 2, 0, s / 2) : put(g, G.cone, m, x, y + s / 2, 0, s / 2, s, s / 2);
      o.rotation.y = T.r(-0.5, 0.5);
      top = y + s;
    }
    g.position.x -= 0.4;
    return 1.2;
  },
  stool(g, T, C) {
    const h = T.r(0.5, 0.8), k = T.pick(['pouf', 'stool', 'crate']);
    if (k === 'pouf') put(g, G.sphere, T.mat(C()), 0, h * 0.5, 0, 0.5, h * 0.5, 0.5);
    if (k === 'stool') { put(g, G.cyl, T.mat(C()), 0, h, 0, 0.34, 0.1, 0.34); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; put(g, G.cyl, T.mat('#8a5a3c'), Math.cos(a) * 0.22, h / 2, Math.sin(a) * 0.22, 0.035, h, 0.035); } }
    if (k === 'crate') { put(g, rbox(0.8, h, 0.6, 0.04), T.mat('#c98b5a'), 0, h / 2, 0); for (const y of [0.25, 0.75]) put(g, G.box, T.mat('#8a5a3c'), 0, h * y, 0.305, 0.8, 0.06, 0.02).userData.noOutline = true; }
    return h + 0.2;
  },
};
// Duvar süsleri: (g, T, C, w) — g duvar düzleminde, merkezde.
const WALLART = {
  frames(g, T, C) {
    const n = T.int(1, 4), frame = T.mat(T.pick(['#2b2238', '#f6f2ea', '#c9a227', '#8a5a3c']));
    for (let i = 0, x = -(n - 1) * 0.55; i < n; i++, x += 1.1) {
      const w = T.r(0.6, 1.0), h = T.r(0.6, 1.2), y = T.r(-0.25, 0.25), round = T.chance(0.2);
      const art = toon('#ffffff', { map: createPattern(T.int(0, 1e6), { size: 256 }).use(1, 1) });
      if (round) { const f = put(g, G.cyl, frame, x, y, 0.03, w / 2 + 0.06, 0.06, w / 2 + 0.06); f.rotation.x = Math.PI / 2; const a = put(g, new THREE.CircleGeometry(w / 2, 32), art, x, y, 0.065); a.userData.noOutline = true; }
      else { put(g, rbox(w + 0.12, h + 0.12, 0.06, 0.02), frame, x, y, 0.03); put(g, new THREE.PlaneGeometry(w, h), art, x, y, 0.065).userData.noOutline = true; }
    }
  },
  window(g, T, C) {
    const w = T.r(1.6, 2.8), h = T.r(1.4, 2.0), night = T.chance(0.3), arch = T.chance(0.3), fr = T.mat('#f6f2ea');
    const sky = new THREE.MeshBasicMaterial({ color: night ? '#1b2350' : T.pick(['#9fd8ff', '#ffd9a8', '#bfe8ff', '#ffc2d1']), toneMapped: false });
    put(g, rbox(w + 0.2, h + 0.2, 0.08, 0.03), fr, 0, 0, 0.03);
    put(g, new THREE.PlaneGeometry(w, h), sky, 0, 0, 0.075).userData.noOutline = true;
    if (arch) { const a = put(g, new THREE.CircleGeometry(w / 2, 32, 0, Math.PI), sky, 0, h / 2, 0.075); a.userData.noOutline = true; }
    put(g, G.sphere, new THREE.MeshBasicMaterial({ color: night ? '#fff6d8' : '#ffffff', toneMapped: false }), T.r(-w / 3, w / 3), T.r(0, h / 3), 0.076, night ? 0.16 : 0.3, night ? 0.16 : 0.18, 0.001).userData.noOutline = true;
    put(g, G.box, fr, 0, 0, 0.09, 0.06, h, 0.03).userData.noOutline = true; put(g, G.box, fr, 0, 0, 0.09, w, 0.06, 0.03).userData.noOutline = true;
    put(g, rbox(w + 0.5, 0.1, 0.3, 0.03), fr, 0, -h / 2 - 0.1, 0.12);
    if (T.chance(0.6)) { const c = T.mat(C()); for (const s of [-1, 1]) put(g, rbox(w * 0.22, h + 0.5, 0.1, 0.05), c, s * (w / 2 + 0.05), 0.05, 0.14); put(g, G.cyl, T.mat('#5a4632'), 0, h / 2 + 0.3, 0.14, 0.03, w + 0.9, 0.03).rotation.z = Math.PI / 2; }
  },
  clock(g, T, C) {
    const r = T.r(0.34, 0.55), ink = T.mat('#2b2238'), a = T.r(0, TAU);
    put(g, G.cyl, T.mat(C()), 0, 0, 0.04, r + 0.06, 0.08, r + 0.06).rotation.x = Math.PI / 2;
    put(g, G.cyl, T.mat('#f6f2ea'), 0, 0, 0.06, r, 0.08, r).rotation.x = Math.PI / 2;
    for (const [len, ang, wd] of [[r * 0.7, a, 0.035], [r * 0.45, a * 7.3, 0.05]]) { const h = put(g, G.box, ink, Math.sin(ang) * len / 2, Math.cos(ang) * len / 2, 0.11, wd, len, 0.02); h.rotation.z = -ang; h.userData.noOutline = true; }
  },
  bunting(g, T, C, w) {
    const n = T.int(9, 15), span = Math.min(w, 7), sag = T.r(0.3, 0.6);
    for (let i = 0; i < n; i++) { const u = i / (n - 1) - 0.5, f = put(g, new THREE.ConeGeometry(0.17, 0.34, 3), T.mat(C()), u * span, 0.6 - sag * (1 - 4 * u * u) - 0.2, 0.08); f.rotation.x = Math.PI; f.scale.z = 0.1; f.userData.noOutline = true; }
  },
  shelfWall(g, T, C) {
    const w = T.r(1.4, 2.4);
    put(g, rbox(w, 0.07, 0.34, 0.02), T.mat('#c98b5a'), 0, -0.2, 0.17);
    for (let x = -w / 2 + 0.2; x < w / 2 - 0.15; x += T.r(0.3, 0.5)) {
      const k = T.int(0, 3);
      if (k === 0) put(g, G.sphere, T.mat(C()), x, 0.0, 0.17, 0.15);
      else if (k === 1) put(g, G.box, T.mat(C()), x, 0.05, 0.17, 0.1, 0.42, 0.26);
      else if (k === 2) { put(g, new THREE.CylinderGeometry(0.1, 0.07, 0.16, 12), T.mat(C()), x, -0.08, 0.17); put(g, G.sphere, T.mat('#3fa873'), x, 0.12, 0.17, 0.14); }
      else put(g, G.cone, T.mat(C()), x, 0.02, 0.17, 0.12, 0.36, 0.12);
    }
  },
  mirror(g, T, C) {
    const w = T.r(0.7, 1.1), h = T.r(1.0, 1.8);
    put(g, G.cyl, T.mat(T.pick(['#c9a227', '#f6f2ea', C()])), 0, 0, 0.03, w / 2 + 0.07, 0.06, h / 2 + 0.07).rotation.x = Math.PI / 2;
    const m = put(g, G.cyl, new THREE.MeshBasicMaterial({ color: '#dff1f5', toneMapped: false }), 0, 0, 0.05, w / 2, 0.06, h / 2); m.rotation.x = Math.PI / 2; m.userData.noOutline = true;
  },
};
export const FURNITURE_KINDS = Object.keys(FURNITURE), WALLART_KINDS = Object.keys(WALLART);

/**
 * Odayı tohumdan döşer. Eşyalar arka duvar boyunca dizilir (oyun alanı boş kalır), duvara süsler asılır, yere halı serilir.
 * opts: { seed, palette, wallZ, items: ['plant', 'sofa', …] (elle seçim), rug: false }
 */
export function furnish({ decor, scene }, { seed = 0, palette: pal, wallZ = -7.5, items, art, rug } = {}) {
  const T = tools(seed), P = getPalette(pal ?? T.int(0, 1e6)), colors = P.colors.length ? P.colors : [P.ink], C = () => T.pick(colors);
  const slots = T.int(5, 7), span = 17, sw = span / slots, taken = [];
  for (let i = 0; i < slots; i++) {
    const x = -span / 2 + (i + 0.5) * sw + T.r(-0.4, 0.4), kind = items ? items[i % items.length] : T.chance(0.82) ? T.pick(FURNITURE_KINDS) : null;
    let h = 0;
    if (kind && FURNITURE[kind]) {
      const g = new THREE.Group();
      g.position.set(x, 0, wallZ + T.r(0.75, 1.3));
      g.rotation.y = T.r(-0.12, 0.12);
      h = FURNITURE[kind](g, T, C);
      g.scale.setScalar(T.r(0.95, 1.2));
      decor.add(g);
    }
    taken.push([x, h]);
  }
  // Duvar: alçak eşyaların üstüne ve boş yerlere.
  for (const [x, h] of taken) {
    if (h > 2.6 || !T.chance(0.75)) continue;
    const kind = art ? T.pick(art) : T.pick(WALLART_KINDS), g = new THREE.Group();
    g.position.set(x, Math.max(2.5, h + 1.3) + T.r(0, 0.5), wallZ + 0.01);
    WALLART[kind]?.(g, T, C, sw);
    decor.add(g);
  }
  // Halı: oyuncuların altında, desenli.
  if (rug !== false && (rug || T.chance(0.7))) {
    const pat = createPattern({ seed: T.int(0, 1e6), use: T.pick(['kilim', 'stripes', 'checker', 'rings', 'stars', 'chevron', 'argyle', 'tartan', 'scales', 'honeycomb', 'bauhaus', 'waves']), colors: [C(), C(), C(), P.background], ...(typeof rug === 'object' ? rug : {}) });
    const round = T.chance(0.4), w = T.r(7, 11), d = T.r(3.4, 4.6);
    const m = new THREE.Mesh(round ? new THREE.CircleGeometry(d * 0.8, 48) : new THREE.PlaneGeometry(w, d), toon('#ffffff', { map: round ? pat.use(3, 3 * pat.aspect) : pat.cover(w, d, 1.8) }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.012, 0.2);
    m.receiveShadow = true;
    m.userData.noOutline = true;
    scene.add(m);
  }
}

// ── Dış mekân: ağaç, kaya, çiçek, ev… hepsi parametrik.
const FLORA = {
  round(g, T, leaf, trunk) { const h = T.r(0.7, 1.5); put(g, G.cyl, trunk, 0, h / 2, 0, 0.11, h, 0.11); const n = T.int(1, 4), s = T.r(0.6, 0.95); put(g, G.sphere, leaf, 0, h + s * 0.6, 0, s); for (let i = 1; i < n; i++) put(g, G.sphere, leaf, T.r(-0.5, 0.5), h + T.r(0.1, 0.6), T.r(-0.3, 0.3), s * T.r(0.5, 0.7)); },
  pine(g, T, leaf, trunk) { const n = T.int(2, 4), w = T.r(0.6, 0.95), sh = T.r(0.7, 1.0); put(g, G.cyl, trunk, 0, 0.3, 0, 0.1, 0.6, 0.1); for (let i = 0; i < n; i++) put(g, T.geo, leaf, 0, 0.6 + i * sh * 0.55 + sh / 2, 0, w * (1 - i / (n + 1.5)), sh, w * (1 - i / (n + 1.5))); },
  palm(g, T, leaf, trunk) { const h = T.r(1.8, 3.0), lean = T.r(-0.25, 0.25); for (let i = 0; i < 5; i++) put(g, G.cyl, trunk, lean * i * i * 0.08, (i + 0.5) * h / 5, 0, 0.1 - i * 0.008, h / 5 + 0.02, 0.1 - i * 0.008).rotation.z = -lean * i * 0.12; const tx = lean * 2; for (let i = 0, n = T.int(5, 8); i < n; i++) { const a = (i / n) * TAU, l = put(g, G.sphere, leaf, tx + Math.cos(a) * 0.55, h - 0.05, Math.sin(a) * 0.55, 0.7, 0.07, 0.2); l.rotation.set(0, -a, -0.45); } put(g, G.sphere, T.mat('#8a5a3c'), tx, h - 0.12, 0.12, 0.12); },
  cypress(g, T, leaf, trunk) { const h = T.r(1.8, 3.2); put(g, G.cyl, trunk, 0, 0.2, 0, 0.08, 0.4, 0.08); put(g, G.sphere, leaf, 0, 0.3 + h / 2, 0, T.r(0.32, 0.5), h / 2, T.r(0.32, 0.5)); },
  cube(g, T, leaf, trunk) { const h = T.r(0.8, 1.4), s = T.r(0.9, 1.4); put(g, G.cyl, trunk, 0, h / 2, 0, 0.1, h, 0.1); put(g, rbox(s, s, s, 0.14), leaf, 0, h + s / 2 - 0.1, 0).rotation.y = T.r(0, 1); if (T.chance(0.5)) put(g, rbox(s * 0.6, s * 0.6, s * 0.6, 0.1), leaf, s * 0.5, h + s * 0.2, 0.1); },
  birch(g, T, leaf) { const h = T.r(1.8, 2.8); put(g, G.cyl, T.mat('#f1ede4'), 0, h / 2, 0, 0.07, h, 0.07); for (let i = 0; i < 3; i++) put(g, G.box, T.mat('#3a3470'), 0, h * (0.2 + i * 0.22), 0.06, 0.09, 0.03, 0.03).userData.noOutline = true; for (let i = 0, n = T.int(3, 5); i < n; i++) put(g, G.sphere, leaf, T.r(-0.4, 0.4), h + T.r(-0.3, 0.4), T.r(-0.3, 0.3), T.r(0.3, 0.5)); },
  bare(g, T, leaf, trunk) { const h = T.r(1.2, 2.0); put(g, G.cyl, trunk, 0, h / 2, 0, 0.09, h, 0.09); for (let i = 0, n = T.int(3, 5); i < n; i++) { const b = put(g, G.cyl, trunk, 0, h * T.r(0.55, 0.95), 0, 0.04, T.r(0.5, 0.9), 0.04); b.rotation.set(0, 0, T.r(0.5, 1.1) * (i % 2 ? 1 : -1)); b.position.x = Math.sin(b.rotation.z) * -0.3; if (T.chance(0.5)) put(g, G.sphere, leaf, b.position.x * 2.4, b.position.y + 0.3, 0, 0.2); } },
  shroom(g, T, leaf) { const h = T.r(0.9, 2.2), w = T.r(0.6, 1.2); put(g, new THREE.CylinderGeometry(0.12, 0.2, h, 14), T.mat('#fff3dc'), 0, h / 2, 0); put(g, new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2), leaf, 0, h - 0.05, 0, w, w * T.r(0.5, 0.9), w); for (let i = 0; i < 4; i++) { const a = T.r(0, TAU); put(g, G.sphere, T.mat('#ffffff'), Math.cos(a) * w * 0.5, h + w * 0.42, Math.sin(a) * w * 0.5, 0.09).userData.noOutline = true; } },
  cactus(g, T, leaf) { const h = T.r(0.9, 2.0); put(g, new THREE.CapsuleGeometry(0.22, h, 6, 14), leaf, 0, h / 2 + 0.2, 0); for (const s of [-1, 1]) if (T.chance(0.7)) { const y = T.r(0.5, h * 0.8); put(g, new THREE.CapsuleGeometry(0.11, 0.4, 4, 10), leaf, s * 0.42, y + 0.3, 0); put(g, new THREE.CapsuleGeometry(0.11, 0.2, 4, 10), leaf, s * 0.28, y, 0).rotation.z = Math.PI / 2; } if (T.chance(0.4)) put(g, G.sphere, T.mat('#ff8fb3'), 0, h + 0.5, 0, 0.1); },
  crystal(g, T, leaf) { for (let i = 0, n = T.int(2, 5); i < n; i++) { const s = T.r(0.25, 0.6), c = put(g, G.octa, leaf, T.r(-0.4, 0.4), s * 1.2, T.r(-0.3, 0.3), s * 0.5, s * 1.6, s * 0.5); c.rotation.set(T.r(-0.3, 0.3), T.r(0, 3), T.r(-0.3, 0.3)); } },
};
// Kumsala özgü örtü (COVER'a eklenmez: eski tohumların dünyaları değişmesin).
const SHORE = {
  shell(g, T, C) { const m = T.mat(T.pick(['#fff3e6', '#ffd9c7', '#f7c6d9', '#fbe7b5'])); const s = put(g, G.sphere, m, 0, 0.05, 0, 0.16, 0.07, 0.13); s.rotation.y = T.r(0, TAU); for (let i = -1; i <= 1; i++) put(g, G.cyl, T.mat('#e8b9a0'), i * 0.05, 0.09, 0, 0.008, 0.01, 0.1).userData.noOutline = true; void C; },
  starfish(g, T, C) { const m = T.mat(T.pick(['#ff8a5c', '#ff6f91', '#ffb14d'])); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, l = put(g, G.cone, m, Math.cos(a) * 0.12, 0.03, Math.sin(a) * 0.12, 0.06, 0.24, 0.03); l.rotation.set(Math.PI / 2, 0, a - Math.PI / 2, 'YXZ'); l.rotation.set(0, -a, -Math.PI / 2); l.scale.set(0.06, 0.24, 0.035); } put(g, G.sphere, m, 0, 0.03, 0, 0.07, 0.035, 0.07); void C; },
  pebble(g, T) { put(g, G.sphere, T.mat(T.rock), 0, 0.05, 0, T.r(0.08, 0.16), 0.06, T.r(0.08, 0.14)); },
  castle(g, T) { const m = T.mat('#e3c27f'); put(g, G.cyl, m, 0, 0.14, 0, 0.2, 0.28, 0.2); put(g, G.cone, m, 0, 0.36, 0, 0.2, 0.18, 0.2); for (const s of [-1, 1]) { put(g, G.cyl, m, s * 0.3, 0.09, 0, 0.11, 0.18, 0.11); put(g, G.cone, m, s * 0.3, 0.23, 0, 0.11, 0.1, 0.11); } },
  tuft(g, T) { for (let i = 0; i < 4; i++) { const b = put(g, G.cone, T.mat('#9fbf6a'), T.r(-0.1, 0.1), 0.2, T.r(-0.08, 0.08), 0.03, T.r(0.3, 0.5), 0.03); b.rotation.z = T.r(-0.4, 0.4); b.userData.noOutline = true; } },
};
const COVER = {
  flower(g, T, C) { put(g, G.cyl, T.mat('#3fa873'), 0, 0.14, 0, 0.02, 0.28, 0.02).userData.noOutline = true; put(g, G.sphere, T.mat(C()), 0, 0.3, 0, 0.09); if (T.chance(0.4)) for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; put(g, G.sphere, T.mat(C()), Math.cos(a) * 0.1, 0.3, Math.sin(a) * 0.1, 0.07, 0.03, 0.07).userData.noOutline = true; } },
  rock(g, T) { const m = T.mat(T.rock); put(g, G.sphere, m, 0, 0.16, 0, T.r(0.3, 0.6), T.r(0.2, 0.4), T.r(0.3, 0.45)); if (T.chance(0.6)) put(g, G.sphere, m, 0.3, 0.1, 0.1, 0.22, 0.16, 0.2); },
  tuft(g, T) { for (let i = 0; i < 4; i++) { const b = put(g, G.cone, T.mat(T.grass), T.r(-0.1, 0.1), 0.16, T.r(-0.08, 0.08), 0.035, T.r(0.25, 0.45), 0.035); b.rotation.z = T.r(-0.4, 0.4); b.userData.noOutline = true; } },
  bush(g, T) { const m = T.mat(T.leafOf()); put(g, G.sphere, m, 0, 0.3, 0, 0.5, 0.4, 0.45); put(g, G.sphere, m, 0.4, 0.22, 0.05, 0.32, 0.28, 0.3); if (T.chance(0.4)) for (let i = 0; i < 4; i++) put(g, G.sphere, T.mat('#ff5d73'), T.r(-0.3, 0.5), T.r(0.3, 0.6), 0.36, 0.05).userData.noOutline = true; },
  mushroom(g, T, C) { put(g, G.cyl, T.mat('#fff3dc'), 0, 0.16, 0, 0.09, 0.32, 0.09); put(g, G.sphere, T.mat(C()), 0, 0.34, 0, 0.28, 0.2, 0.28); },
  stump(g, T) { put(g, G.cyl, T.mat('#8a5a3c'), 0, 0.18, 0, 0.3, 0.36, 0.3); put(g, G.cyl, T.mat('#e2c49a'), 0, 0.365, 0, 0.25, 0.01, 0.25).userData.noOutline = true; },
};
function house(g, T, C) {
  const w = T.r(2.2, 3.6), h = T.r(1.6, 2.6), d = T.r(2.0, 2.8), wall = T.mat(C()), roof = T.mat(C()), k = T.pick(['gable', 'pyramid', 'flat', 'dome']);
  put(g, rbox(w, h, d, 0.08), wall, 0, h / 2, 0);
  if (k === 'gable') { const ry = T.r(0.9, 1.5); put(g, G.prism, roof, 0, h + ry * 0.5 - 0.02, 0, w + 0.3, ry, d * 0.72); }
  if (k === 'pyramid') put(g, G.cone4, roof, 0, h + 0.6, 0, w * 0.82, 1.2, d * 0.82).rotation.y = Math.PI / 4;
  if (k === 'flat') put(g, rbox(w + 0.3, 0.22, d + 0.3, 0.06), roof, 0, h + 0.1, 0);
  if (k === 'dome') put(g, new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2), roof, 0, h - 0.02, 0, w * 0.5, w * 0.36, d * 0.5);
  put(g, rbox(0.6, 1.1, 0.08, 0.04), T.mat(C()), T.r(-w / 4, w / 4), 0.55, d / 2 + 0.02);
  const glass = new THREE.MeshBasicMaterial({ color: T.night ? '#ffd98a' : '#bfe8ff', toneMapped: false });
  for (const s of [-1, 1]) if (T.chance(0.8)) { put(g, rbox(0.56, 0.56, 0.06, 0.03), T.mat('#f6f2ea'), s * w * 0.32, h * 0.62, d / 2 + 0.02); put(g, new THREE.PlaneGeometry(0.42, 0.42), glass, s * w * 0.32, h * 0.62, d / 2 + 0.055).userData.noOutline = true; }
  if (T.chance(0.5)) put(g, G.box, wall, w * 0.28, h + 0.9, -d * 0.2, 0.3, 0.9, 0.3);
}

/**
 * Bir rengin ay ışığındaki hâli: parlaklığı dar bir aralığa (doğrusal 0,07–0,22) sıkışır ve tonu yarı yarıya mavi-laciverde çekilir. Siyahla karıştırmak koyu zeminleri (lav, güz)
 * ton eşlemeden sonra kara bir lekeye çeviriyordu; göz geceyi karanlıktan değil, soğuk ve sıkışık tonlardan okur.
 */
function moonlit(c, k = 0.5) {
  const q = new THREE.Color(c), l = 0.2126 * q.r + 0.7152 * q.g + 0.0722 * q.b, to = 0.07 + 0.15 * Math.sqrt(l), f = to / Math.max(l, 0.02);
  return '#' + q.multiplyScalar(f).lerp(new THREE.Color(0.42, 0.98, 2.6).multiplyScalar(to), k).getHexString();
}

/**
 * Tohumdan dış mekân. createSet({ preset: 'world', seed }) bunu kullanır. Dönen nesne bir set ön ayarıdır (gökyüzü, ışık, zemin)
 * ve `build` ile bitkileri, ufku, evleri kurar. opts: { palette, time: 'day'|'dusk'|'night'|'dawn', trees: ['pine', …], houses, density }
 */
export function worldPreset(seed = 0, o = {}) {
  const T = tools(seed), P = o.palette != null ? getPalette(o.palette) : null, pc = P ? (P.colors.length ? P.colors : [P.ink]) : null;
  const time = o.time ?? T.pick(['day', 'day', 'day', 'dusk', 'night', 'dawn']);
  const SKY = {
    day: [T.pick([[0.1, 0.32, 0.85], [0.2, 0.5, 0.9], [0.05, 0.45, 0.75]]), T.pick([[0.62, 0.8, 0.95], [0.85, 0.92, 0.98], [0.75, 0.9, 0.85]]), [0.5, 0.42, 0.3], 0, ['#dcecff', 1.5], ['#fff1d6', 2.6]],
    dusk: [T.pick([[0.25, 0.12, 0.42], [0.16, 0.14, 0.4]]), T.pick([[1.0, 0.55, 0.3], [0.98, 0.45, 0.5], [1.0, 0.7, 0.4]]), [0.6, 0.25, 0.1], 0.4, ['#ffd2b0', 1.3], ['#ffb070', 2.4]],
    night: [[0.010, 0.016, 0.085], T.pick([[0.085, 0.055, 0.25], [0.035, 0.11, 0.25]]), [0.09, 0.05, 0.19], 2.2, ['#b9ccff', 1.2], ['#cfe0ff', 2.2]],
    dawn: [T.pick([[0.3, 0.45, 0.75], [0.4, 0.4, 0.7]]), T.pick([[1.0, 0.8, 0.75], [0.98, 0.85, 0.6]]), [0.5, 0.3, 0.3], 0.2, ['#fbe9dc', 1.6], ['#ffe3c4', 2.0]],
  }[time];
  T.night = time === 'night';
  // Zemin: doğal bir iklim ya da tasarım paletinden türetilmiş bir dünya.
  const CLIMATES = { grass: ['#6fcf6a', '#58b96a', '#93dc74'], teal: ['#3d7f78', '#346c72', '#4d9482'], sand: ['#ecd39a', '#e0c084', '#f4e0b0'], snow: ['#eef4fb', '#dbe6f2', '#ffffff'], autumn: ['#c9a24a', '#b98a3c', '#dbb760'], candy: ['#ffb6d0', '#ff9cc0', '#ffd0e0'], moss: ['#8aa05a', '#778c4c', '#a3b86c'], lava: ['#4a3b46', '#3c2f3a', '#5b4a55'], lilac: ['#b7a3e0', '#a48fd0', '#cbbaf0'] };
  const climate = o.climate ?? T.pick(Object.keys(CLIMATES));
  let ground = CLIMATES[climate] ?? CLIMATES.grass;
  if (P) { const base = T.pick(pc.filter((c) => luma(c) > 0.12 && luma(c) < 0.8).concat(pc).slice(0, 3)); ground = [base, mix(base, '#000000', 0.1), mix(base, '#ffffff', 0.14)]; }
  if (T.night) ground = ground.map((c) => moonlit(c)); /* ay ışığında zemin: hangi iklim olursa olsun okunur (bkz. moonlit) */
  // Parlak zemin (kar, açık renkli palet): güneş altındaki parlaklığı 1'i aşarsa bütün zemin ışıma (bloom) eşiğine girer ve kareyi süt gibi
  // bir sis kaplar. Fazlası zeminle ışık arasında paylaştırılır; eşiğin altındaki dünyalar olduğu gibi kalır. sunX önce çekilmez: en dik açı alınır.
  const [HEMI, SUN] = [SKY[4][1], SKY[5][1]], sunY = time === 'day' ? 10 : 6, lit = (Math.max(...ground.map(luma)) * (HEMI + (SUN * sunY) / Math.hypot(3, sunY, 7))) / Math.PI, calm = Math.sqrt(Math.min(1, 0.9 / lit));
  if (calm < 1) ground = ground.map((c) => '#' + new THREE.Color(c).multiplyScalar(calm).getHexString());
  const g0 = ground[0];
  const LEAVES = { grass: ['#3fa873', '#7fd65c', '#ff8fb3', '#ffb14d', '#3fcfb4'], teal: ['#7b6bd6', '#3fa3b4', '#c264b8', '#4d8fd9'], sand: ['#5fae6a', '#8fbf5a', '#3f9a7a'], snow: ['#2f6f5e', '#3f8a72', '#e8f1f6', '#7fb7c9'], autumn: ['#e8742c', '#d9482b', '#f2b134', '#a8562a'], candy: ['#ff5d8f', '#7fe0d0', '#ffd23f', '#b48cff'], moss: ['#4d7a3a', '#6a9a4a', '#35603a'], lava: ['#ff6b35', '#ffb14d', '#b5462c', '#7b5cff'], lilac: ['#7b5cff', '#ff8fb3', '#5ee6c4', '#fff1a8'] };
  let leaves = P ? pc.filter((c) => c !== g0) : LEAVES[climate] ?? LEAVES.grass;
  if (!leaves.length) leaves = LEAVES.grass;
  if (T.night) leaves = leaves.map((c) => mix(c, '#1a2a5e', 0.35));
  T.leafOf = () => T.pick(leaves);
  T.rock = T.night ? '#6a6f95' : T.pick(['#9aa0c0', '#b9b2a6', '#8d8a96', mix(g0, '#555555', 0.5)]);
  T.grass = mix(g0, '#1f5f3a', 0.35);
  const treeKinds = o.trees ?? Array.from({ length: T.int(1, 3) }, () => T.pick(Object.keys(FLORA)));
  const coverKinds = o.cover ?? Array.from({ length: T.int(2, 4) }, () => T.pick(Object.keys(COVER)));
  const horizon = o.horizon ?? T.pick(['hills', 'mountains', 'dunes', 'mesas', 'none', 'hills']);
  const density = o.density ?? T.r(0.5, 1.3), houses = o.houses ?? (T.chance(0.45) ? T.int(1, 3) : 0), pond = T.chance(0.3), fence = T.chance(0.3), path = T.chance(0.35);
  const sunX = T.pick([-1, 1]) * T.r(3, 7), skyC = T.night ? '#' + new THREE.Color(...SKY[1]).getHexString() : hx(SKY[1]) /* gece ufkun gerçek ekran rengi: uzak tepeler göğe doğru açılır */, far = mix(g0, skyC, 0.45);
  const info = { time, climate, trees: treeKinds, horizon, houses }; /* build yolun ve göletin yerini buraya yazar (zemin öbekleri oraya dikilmez) */
  return {
    skyTop: SKY[0], skyBottom: SKY[1], glow: SKY[2], stars: SKY[3], ground,
    hemi: [SKY[4][0], T.night ? '#3a2a6a' : mix(g0, '#000000', 0.3), HEMI * calm], sun: [SKY[5][0], SUN * calm, [sunX, sunY, 7]], rim: [T.night ? '#b48cff' : '#9ec5ff', 0.5],
    trees: [], props: 0, clouds: T.night ? 0 : T.int(0, 9), hills: null, moon: T.night || (time === 'dusk' && T.chance(0.4)), fireflies: T.night ? T.int(30, 80) : 0,
    world: info,
    build({ scene, decor }) {
      const C = () => T.pick(P ? pc : ['#ff5d73', '#ffd23f', '#ffffff', '#ff8fb3', '#7b5cff', '#ff8a3d', '#5ee6c4']);
      const trunk = T.mat(T.pick(['#8a5a3c', '#6a4a3a', '#a36c43']));
      T.geo = T.pick([G.cone, G.cone, G.cone6, G.cone4]); // çam katlarının biçimi bu dünyaya özgü
      const free = (x, z) => !(z > 2.2 && Math.abs(x) < 4.5) && Math.hypot(x * 0.8, z) > 3.4; // oyun alanı ve kameranın önü boş kalır
      const spots = [];
      const place = (fn, x, z, s, ...a) => { const g = new THREE.Group(); fn(g, T, ...a); g.position.set(x, 0, z); g.rotation.y = T.r(0, TAU); g.scale.setScalar(s); decor.add(g); spots.push([x, z]); return g; };
      // Evler: arkada, yan yana.
      for (let i = 0; i < houses; i++) { const x = (i - (houses - 1) / 2) * T.r(6, 8) + T.r(-1.5, 1.5), z = T.r(-11, -7.5); const g = place(house, x, z, T.r(0.9, 1.25), C); g.rotation.y = T.r(-0.35, 0.35); }
      const clear = (x, z, d) => spots.every(([a, b]) => Math.hypot(a - x, b - z) > d);
      // Ağaçlar: arka yay.
      for (let i = 0, n = Math.round(18 * density); i < n; i++) {
        const a = -Math.PI * 0.5 + (i / Math.max(1, n - 1) - 0.5) * Math.PI * 1.55 + T.r(-0.08, 0.08), rr = T.r(6.5, 13.5), x = Math.cos(a) * rr * 1.25, z = Math.sin(a) * rr;
        if (!clear(x, z, 2.4)) continue;
        if (o.sea && z < -7.2) continue; // deniz tarafına ağaç dikilmez
        const k = T.pick(treeKinds); place(FLORA[k], x, z, T.r(0.9, 1.7), T.mat(T.leafOf()), trunk);
      }
      // Örtü: çiçek, taş, ot…
      for (let i = 0, n = Math.round(50 * density); i < n; i++) {
        const a = T.r(0, TAU), rr = T.r(3.6, 11), x = Math.cos(a) * rr * 1.2, z = Math.sin(a) * rr;
        if (!free(x, z) || !clear(x, z, 0.9) || (o.sea && z < -6.6)) continue;
        const ck = T.pick(coverKinds); place(COVER[ck] ?? SHORE[ck], x, z, T.r(0.8, 1.5), C);
      }
      if (pond) { const m = put(scene, new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: mix(hx(SKY[1]), '#3f8fd0', 0.4), toneMapped: false }), T.pick([-1, 1]) * T.r(5, 7), 0.015, T.r(-4.5, -3), T.r(1.8, 2.8), T.r(1.2, 1.8), 1); m.rotation.x = -Math.PI / 2; m.castShadow = false; m.userData.noOutline = true; info.pond = [m.position.x, m.position.z, m.scale.x, m.scale.y]; }
      if (path) { const pat = createPattern({ use: T.pick(['bricks', 'cells', 'herringbone', 'basket']), seed: T.int(0, 1e6), colors: [mix(g0, '#6b5a4a', 0.5), mix(g0, '#d9c7a8', 0.6), mix(g0, '#b8a888', 0.6)].map((c) => (T.night ? moonlit(c) : c)) }); const m = put(scene, new THREE.PlaneGeometry(2.2, 40), toon('#ffffff', { map: pat.cover(2.2, 40, 1.6) }), 0, 0.012, -14, 1, 1, 1); m.rotation.x = -Math.PI / 2; m.rotation.z = T.r(-0.25, 0.25); m.castShadow = false; m.receiveShadow = true; m.userData.noOutline = true; info.path = [0, -14, m.rotation.z]; }
      if (fence) { const wood = T.mat(T.pick(['#f6f2ea', '#c98b5a', '#8a5a3c'])), z = T.r(-6.2, -5.2), g = new THREE.Group(); for (let x = -12; x <= 12; x += 0.8) if (Math.abs(x) > 1.6 || !path) { put(g, G.box, wood, x, 0.4, z, 0.14, 0.8, 0.08); } for (const y of [0.3, 0.6]) put(g, G.box, wood, 0, y, z - 0.05, 24, 0.08, 0.04).userData.noOutline = true; decor.add(g); }
      // Ufuk
      const fm = toon(far, { rim: !T.night }), sm = toon(T.night ? moonlit('#f4f8fc', 0.35) : '#f4f8fc', { rim: !T.night }); /* gece kenar ışığı uzaktaki dağın yan yüzünü mor bir şerit gibi yakmasın */
      for (let i = 0; i < 7 && horizon !== 'none'; i++) {
        const x = (i - 3) * 13 + T.r(-3, 3), z = T.r(-42, -30);
        let m;
        if (horizon === 'hills') m = put(scene, G.sphere, fm, x, -1.5, z, T.r(11, 17), T.r(5, 9), 9);
        if (horizon === 'dunes') m = put(scene, G.sphere, fm, x, -1, z, T.r(16, 24), T.r(2.5, 4.5), 9);
        if (horizon === 'mesas') m = put(scene, G.cyl, fm, x, T.r(2, 5) * 0.7, z, T.r(4, 8), T.r(8, 12) * 0.7, 5); /* geniş çekimde tepesi kadrajda kalır: üstünde gök görünür */
        if (horizon === 'mountains') { const h = T.r(12, 22) * 0.62, w = T.r(8, 13); m = put(scene, G.cone6, fm, x, h / 2 - 1, z, w, h, w); const cap = put(scene, G.cone6, sm, x, h - 1 - h * 0.11, z, w * 0.23, h * 0.22, w * 0.23); cap.castShadow = false; cap.userData.noOutline = true; }
        if (m) { m.castShadow = false; m.userData.noOutline = true; }
      }
      /* Atmosferik perspektif: ufuk sırasının arkasında bir sıra daha; rengi göğe yarı erimiştir (uzak olan açılır ve soğur). Kendi sayı üreteci: kalan dekor oynamaz. */
      if (horizon !== 'none') {
        const hr = tools(seed + 7717), am = T.night ? new THREE.MeshBasicMaterial({ color: mix(far, skyC, 0.6), fog: false }) /* gece en uzak sıra göğe karışan düz bir siluettir: ışıksız yüzü öndekinden koyu kalmasın */ : toon(mix(far, hx(SKY[1]), 0.55), { rim: false, fog: false, steps: 2 });
        for (let i = 0; i < 6; i++) {
          const x = (i - 2.5) * 19 + hr.r(-5, 5), z = hr.r(-74, -62); let m;
          if (horizon === 'mountains') { const h = hr.r(20, 34) * 0.62, w = hr.r(14, 22); m = put(scene, G.cone6, am, x, h / 2 - 2, z, w, h, w); }
          else if (horizon === 'mesas') m = put(scene, G.cyl, am, x, hr.r(3, 7) * 0.8, z, hr.r(8, 14), hr.r(12, 18) * 0.8, 6);
          else m = put(scene, G.sphere, am, x, -2, z, hr.r(18, 28), horizon === 'dunes' ? hr.r(4, 7) : hr.r(8, 13), 10);
          m.castShadow = false; m.receiveShadow = false; m.userData.noOutline = true;
        }
      }
      if (!o.sea) return null;
      // Deniz: arkada kıyı. Kapalı biçimli dalga: su çizgisi gelgitle ileri geri gider, köpük şeritleri kıyıya yürür.
      const Z0 = -8.6, water = mix(hx(SKY[1]), T.night ? '#16306a' : '#1f9bd1', 0.62), deep = mix(water, T.night ? '#0a1440' : '#0f5fae', 0.6);
      const flat = (w, d, c, op = 1) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, toneMapped: false, transparent: op < 1, opacity: op, depthWrite: op >= 1 })); m.userData.noOutline = true; scene.add(m); return m; };
      const wet = flat(260, 3.2, mix(g0, '#6b5a3a', 0.3)); wet.position.set(0, 0.012, Z0 + 1.2);
      const sea = flat(260, 90, water); sea.position.set(0, 0.03, Z0 - 45);
      const far2 = flat(260, 60, deep); far2.position.set(0, 0.035, Z0 - 50);
      /* Deniz derinliği: açıkta bir ara ton şeridi ve ufukta ince bir parlama (göğün ışığı suda); deniz iki düz bant olmaktan çıkar. */
      const mid = flat(260, 14, mix(water, deep, 0.5), 0.75); mid.position.set(0, 0.033, Z0 - 17);
      const glint = flat(260, 5, mix(hx(SKY[1]), '#ffffff', T.night ? 0.25 : 0.7), T.night ? 0.3 : 0.55); glint.position.set(0, 0.04, Z0 - 77);
      const glint2 = flat(260, 1.2, '#ffffff', T.night ? 0.2 : 0.5); glint2.position.set(0, 0.042, Z0 - 79.2);
      const foam = Array.from({ length: 5 }, (_, k) => { const m = flat(260, k ? 0.28 : 0.5, '#ffffff', 0.9); m.userData.k = k; return m; });
      // Uzakta bir ada ve bir yelkenli.
      const isle = put(scene, G.sphere, toon(mix(far, '#2f7f5a', 0.35)), T.r(-26, 26), -0.6, Z0 - 44, T.r(7, 11), T.r(2.2, 3.6), 4); isle.castShadow = false; isle.userData.noOutline = true;
      const boat = new THREE.Group(), bx = T.r(-14, 14), bdir = T.pick([-1, 1]);
      put(boat, G.box, toon('#f6efe2'), 0, 0.14, 0, 1.3, 0.26, 0.42); put(boat, G.cyl, toon('#7a5a44'), 0, 0.95, 0, 0.03, 1.4, 0.03);
      const sail = put(boat, G.cone4, toon(C()), 0.02, 1.0, 0, 0.5, 1.2, 0.05); sail.rotation.y = Math.PI / 4;
      boat.traverse((m) => { m.castShadow = false; m.userData.noOutline = true; });
      scene.add(boat);
      return (time) => {
        const tide = 0.55 * Math.sin(time * 0.7) + 0.2 * Math.sin(time * 1.9 + 1);
        sea.position.z = Z0 - 45 + tide;
        foam.forEach((m) => {
          const k = m.userData.k;
          if (!k) { m.position.set(0, 0.04, Z0 + tide); m.material.opacity = 0.9; return; }
          const ph = (time * 0.085 + k / 4) % 1; // açıktan kıyıya
          m.position.set(0, 0.04, Z0 - 0.4 - (1 - ph) * 16 + tide); m.material.opacity = 0.75 * Math.sin(ph * Math.PI) ** 1.5;
        });
        boat.position.set(bx + bdir * time * 0.35, 0.05 + 0.06 * Math.sin(time * 1.3), Z0 - 26); boat.rotation.z = 0.04 * Math.sin(time * 1.1);
      };
    },
  };
}
export const FLORA_KINDS = Object.keys(FLORA);
