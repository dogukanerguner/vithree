// Göl kıyısının eşyası: tahta iskele ve kürekli kayık. Ahşap gölgelendiricide çizilir (tahta damarı nesne uzayından), sis ormanınkidir.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { FOREST_FOG } from './forest.js';

/** Yıpranmış ahşap. aGrain: tahtanın boyuna ekseni ve rastgelesi köşede durur; damar ona göre akar. fogU: ormanın uniform'ları. */
function woodMaterial(tones, { snow = 0, rough = 0.86 } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0, vertexColors: true, envMapIntensity: 0.6, side: THREE.DoubleSide }); m.userData.fogU = null;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.fogU, { uWA: { value: new THREE.Color(tones[0]) }, uWB: { value: new THREE.Color(tones[1]) }, uWSnow: { value: snow } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGrain; varying vec4 vG; varying vec3 vFW, vWN;').replace('#include <project_vertex>', '#include <project_vertex>\nvG = aGrain; vFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vG; varying vec3 vFW, vWN; uniform vec3 uWA, uWB; uniform float uWSnow;\n${FOREST_FOG}`)
      .replace('#include <color_fragment>', `
        { vec2 g = vec2(vG.x * 2.2 + vG.w * 31.0, vG.y * 44.0 + vG.w * 17.0); float px = length(fwidth(vG.xy)), k = 1.0 - smoothstep(0.004, 0.02, px), w = fNoise(vec2(g.x * 0.5, g.y * 0.12)), n = fNoise(g + vec2(0.0, 5.0 * w)) * 0.6 + fNoise(g * vec2(2.3, 3.1)) * 0.4; n = mix(0.5, n, k);
          float knot = smoothstep(0.10, 0.02, length((fract(vec2(vG.x * 0.9 + vG.w * 7.0, vG.y * 5.0 + vG.w * 3.0)) - 0.5) * vec2(1.2, 0.35))) * step(0.55, fract(vG.w * 13.7)) * k;
          diffuseColor.rgb = mix(uWA, uWB, clamp(0.15 + 0.9 * n + 0.35 * (vG.w - 0.5), 0.0, 1.0)) * (0.80 + 0.4 * fract(vG.w * 5.3)) * vColor.rgb * (1.0 - 0.55 * knot);
          float wet = 1.0 - smoothstep(0.04, 0.24, vFW.y + 0.05 * w); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.38, 0.34), wet);
          float sn = uWSnow * smoothstep(0.55, 0.85, vWN.y + 0.2 * (fNoise(vFW.xz * 5.0) - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.845, 0.90), sn); }`)
      .replace('#include <fog_fragment>', m.userData.fogU ? 'gl_FragColor.rgb = fFog(gl_FragColor.rgb, vFW);' : '');
  };
  m.customProgramCacheKey = () => `lake-wood|${!!m.userData.fogU}`;
  return m;
}

/** Tahta parçalarını tek ağda toplar: box(boy, en, kalınlık, matris). Damar en uzun eksen boyuncadır. */
function carpenter(seed) {
  const R = mulberry32(seed * 53 + 7), P = [], N = [], G = [], C = [], I = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const put = (geo, m, grain, shade = 1) => { const at = P.length / 3, rnd = R(), p = geo.attributes.position, q = geo.attributes.normal; nm.getNormalMatrix(m); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const g = grain(v); G.push(g[0], g[1], 0, rnd); v.applyMatrix4(m); P.push(v.x, v.y, v.z); n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize(); N.push(n.x, n.y, n.z); C.push(shade, shade, shade); } const ix = geo.index ? geo.index.array : Array.from({ length: p.count }, (_, i) => i); for (const i of ix) I.push(at + i); geo.dispose(); };
  const M = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  return {
    R, M, put,
    plank(l, w, t, m, shade) { const g = new THREE.BoxGeometry(l, t, w, 3, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) + 0.004 * Math.sin(p.getX(i) * 3 + l)); } put(g, m, (q) => [q.x, q.z + q.y], shade); },
    post(r, h, m, shade) { put(new THREE.CylinderGeometry(r * 0.96, r, h, 12, 1), m, (q) => [q.y, Math.atan2(q.z, q.x) * r], shade); },
    mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aGrain', new THREE.Float32BufferAttribute(G, 4)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); const k = new THREE.Mesh(g, mat); k.castShadow = k.receiveShadow = true; k.userData.noOutline = true; return k; },
  };
}
const finish = (group, mats, name) => { group.name = name; group.userData.fog = (U) => { for (const m of mats) { m.userData.fogU = U; m.needsUpdate = true; } }; group.userData.dispose = () => { group.traverse((o) => o.geometry?.dispose()); for (const m of mats) m.dispose(); }; return group; };

/** İskele: +z yönünde uzanan, kazıkların üstünde tahta döşeme; ucunda bağlama halatı. Suyun yüzeyi y = 0. */
export function createJetty({ seed = 1, length = 12, width = 1.25, snow = false } = {}) {
  const c = carpenter(seed), g = new THREE.Group(), y = 0.40, n = Math.round(length / 0.165);
  for (let i = 0; i < n; i++) { if (c.R() < 0.02 && i > 4) continue; const z = i * 0.165, w = 0.15 - 0.012 * c.R(); c.plank(width + 0.08 * (c.R() - 0.5), w, 0.036, c.M(0.03 * (c.R() - 0.5), y + 0.006 * (c.R() - 0.5), z, 0.014 * (c.R() - 0.5), 0.02 * (c.R() - 0.5), 0.016 * (c.R() - 0.5))); }
  for (const s of [-1, 1]) for (let k = 0; k < length; k += 3) c.plank(Math.min(3.05, length - k), 0.09, 0.13, c.M(s * width * 0.36, y - 0.085, k + Math.min(3, length - k) / 2, 0, Math.PI / 2, 0), 0.7);
  for (let k = 0.5; k < length; k += 2.35) for (const s of [-1, 1]) { const top = y + (k > length - 2.6 || (k > 4 && c.R() < 0.35) ? 0.62 : 0.10) + 0.1 * c.R(); c.post(0.066 + 0.012 * c.R(), top + 2.2, c.M(s * (width / 2 + 0.05), (top - 2.2) / 2, k, 0.03 * (c.R() - 0.5), 0, 0.04 * (c.R() - 0.5)), 0.72); }
  const m = woodMaterial(['#4d463d', '#a59a88'], { snow: snow ? 1 : 0 }); g.add(c.mesh(m));
  return finish(g, [m], 'lake-jetty');
}

/** Kürekli kayık: bindirme tahta gövde (z boyunca 3,7 m), oturaklar, içinde iki kürek. Dibi y = 0. */
export function createRowboat({ seed = 1, snow = false } = {}) {
  const R = mulberry32(seed * 71 + 3), g = new THREE.Group(), L = 3.7, NU = 26, ST = 6, paint = [['#6b2f22', '#9a4a34'], ['#2f4b52', '#4f7379'], ['#6d6a58', '#a39c82'], ['#33502f', '#5b7a4d']][Math.floor(R() * 4)];
  // Gövde: enine kesit u (−1 kıç … 1 baş) boyunca; her bindirme tahtası bir öncekinin üstüne 1 cm taşar.
  const half = (u) => 0.70 * (1 - Math.max(0, (u - 0.05) / 0.95) ** 2.3) * (1 - 0.32 * Math.max(0, -u) ** 2), keel = (u) => 0.02 + 0.30 * Math.max(0, u) ** 3.2 + 0.05 * Math.max(0, -u) ** 2, top = (u) => 0.52 + 0.17 * Math.abs(u) ** 2.2 + 0.07 * Math.max(0, u) ** 2;
  const at = (u, v, out) => { const a = v ** 0.8, w = half(u) * Math.sin(Math.min(1, a * 1.04) * Math.PI / 2) ** 0.85; return [w + out, keel(u) + (top(u) - keel(u)) * v ** 1.75 , u * L / 2]; };
  const P = [], G = [], C = [], I = [], N = [];
  for (const s of [-1, 1]) for (let k = 0; k < ST; k++) for (const inner of [0, 1]) {
    const base = P.length / 3, rnd = R();
    for (let i = 0; i <= NU; i++) { const u = -1 + (2 * i) / NU; for (const e of [0, 1]) { const v = (k + e * 1.12) / ST, p = at(u, Math.min(1, v), (inner ? -0.022 : 0.004) + (1 - e) * 0.013); P.push(s * Math.max(0, p[0]), p[1], p[2]); G.push(p[2], v * 0.8, 0, rnd); const q = inner ? 0.62 + 0.25 * v : 1; C.push(q, q, q); } }
    for (let i = 0; i < NU; i++) { const a = base + i * 2, q = (s > 0) !== !!inner ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3]; I.push(...q); }
  }
  const mk = (sel) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('aGrain', new THREE.Float32BufferAttribute(G, 4)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); const per = NU * 6, ix = []; for (let k = 0; k < I.length / per; k++) if (k % 2 === sel) for (let i = 0; i < per; i++) ix.push(I[k * per + i]); geo.setIndex(ix); geo.computeVertexNormals(); return geo; };
  const outer = woodMaterial(paint, { snow: 0, rough: 0.62 }), bare = woodMaterial(['#5a4630', '#a88a62'], { snow: snow ? 1 : 0 });
  for (const [sel, m] of [[0, outer], [1, bare]]) { const h = new THREE.Mesh(mk(sel), m); h.castShadow = h.receiveShadow = true; h.userData.noOutline = true; g.add(h); }
  const c = carpenter(seed + 9);
  // Küpeşte: borda boyunca kısa parçalar; aynalık (kıç tahtası), oturaklar, kaburgalar, kürekler.
  for (const s of [-1, 1]) for (let i = 0; i < NU; i++) { const u = -1 + (2 * i + 1) / NU, a = at(u - 1 / NU, 1, 0), b = at(u + 1 / NU, 1, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); c.plank(l * 1.08, 0.055, 0.03, new THREE.Matrix4().makeBasis(new THREE.Vector3(s * (b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1).cross(new THREE.Vector3(0, 1, 0)).negate()).setPosition(s * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.006, (a[2] + b[2]) / 2)); }
  { const sh = new THREE.Shape(), n = 14; for (let i = -n; i <= n; i++) { const p = at(-1, Math.abs(i) / n, 0), x = Math.sign(i) * p[0]; if (i === -n) sh.moveTo(x, p[1]); else sh.lineTo(x, p[1]); } c.put(new THREE.ShapeGeometry(sh), c.M(0, 0, -L / 2 + 0.015), (q) => [q.x, q.y * 1.5]); }
  for (const u of [-0.72, -0.12, 0.42]) { const w = at(u, 0.72, 0); c.plank(w[0] * 2 - 0.03, 0.24, 0.032, c.M(0, w[1], w[2])); }
  for (let k = 0; k < 8; k++) { const u = -0.85 + k * 0.23; for (const s of [-1, 1]) for (let j = 0; j < 4; j++) { const a = at(u, 0.05 + j * 0.23, -0.035), b = at(u, 0.05 + (j + 1) * 0.23, -0.035), l = Math.hypot(b[0] - a[0], b[1] - a[1]); c.plank(l * 1.1, 0.035, 0.022, c.M(s * (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2], 0, 0, s * Math.atan2(b[1] - a[1], b[0] - a[0])), 0.8); } }
  for (const s of [-1, 1]) { const m = c.M(s * 0.17, 0.47, 0.05, 0.03, s * 0.07, 0), rot = (z, e = 0) => m.clone().multiply(c.M(0, e, z, Math.PI / 2, 0, 0)); c.post(0.02, 2.1, rot(0)); c.plank(0.62, 0.13, 0.016, m.clone().multiply(c.M(0, 0, 1.28, 0, Math.PI / 2, 0))); }
  g.add(c.mesh(bare));
  return finish(g, [outer, bare], 'lake-boat');
}
