// Gerçekçi eşyalar ("style": "real"): insanın ve gerçekçi hayvanların yanındaki elma, havuç, kemik, balık, pasta, fincan, top, hediye, balon, şemsiye, tabela.
// Ölçüler (size, grip, height) çizgi film eşyasıyla aynıdır: eller, ağız ve kadraj değişmez. Bütün yüzeyler koddan gelir; ısırıklar kurulumda hazırlanan ara biçimlerdir.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, ss, smin, cone, surfaceNets } from './person-sdf.js';
import { noise } from './beast-form.js';

const TAU = Math.PI * 2, rgb = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; }, mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
/** Çizgi film rengi gerçek ışıkta süt gibi solar: biraz koyulur. */
const deep = (c) => { const k = new THREE.Color(c); return new THREE.Color(k.r ** 1.25 * 0.85, k.g ** 1.25 * 0.85, k.b ** 1.25 * 0.85); };
const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, envMapIntensity: 0.6, ...o }), phys = (o = {}) => new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, envMapIntensity: 0.8, ...o });

/** (u, v) ızgarasından yüzey: f(u, v) → [x, y, z], col(u, v, p) → [r, g, b]. */
function sheet(nu, nv, f, col = null) {
  const P = [], C = [], U = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v); P.push(...p); U.push(u, v); if (col) C.push(...col(u, v, p)); if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return weld(g, nu, nv, f);
}
/** Kapalı ızgarada dikişin iki yanındaki normaller eşitlenir. */
function weld(g, nu, nv, f) {
  const a = f(0, 0.5), b = f(1, 0.5); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-4) return g;
  const N = g.attributes.normal; for (let j = 0; j <= nv; j++) { const p = j * (nu + 1), q = p + nu, x = N.getX(p) + N.getX(q), y = N.getY(p) + N.getY(q), z = N.getZ(p) + N.getZ(q), l = Math.hypot(x, y, z) || 1; N.setXYZ(p, x / l, y / l, z / l); N.setXYZ(q, x / l, y / l, z / l); } return g;
}
/** Yol boyunca boru. */
const tube = (pts, r, seg = 24, rad = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rad);
/** Küre yüzeyi için resim ve kabartma: f(yön) → [r, g, b, yükseklik]. */
function sphereMaps(w, h, f) {
  const A = new Uint8Array(w * h * 4), H = new Uint8Array(w * h * 4), c = new THREE.Color();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = ((j + 0.5) / h) * Math.PI, a = (i / w) * TAU, q = f([-Math.cos(a) * Math.sin(t), -Math.cos(t), Math.sin(a) * Math.sin(t)]), o = (j * w + i) * 4; c.setRGB(q[0], q[1], q[2]).convertLinearToSRGB(); A[o] = 255 * clamp(c.r); A[o + 1] = 255 * clamp(c.g); A[o + 2] = 255 * clamp(c.b); A[o + 3] = 255; H[o] = H[o + 1] = H[o + 2] = 255 * clamp(q[3]); H[o + 3] = 255; }
  const tex = (d, srgb) => { const t = new THREE.DataTexture(d, w, h); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: tex(A, true), bumpMap: tex(H) };
}

/** Eşyayı kurar. o: createProp'un seçenekleri; map(rx, ry): `pattern` verildiyse desen dokusu. Döner: { height, size, grip, bite, spinner }. */
export function buildRealProp(kind, o, body, map) {
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.userData.noOutline = true; parent.add(m); return m; };
  const tint = (c, d) => (c ? deep(c) : new THREE.Color(d)), vc = (c, d) => { const k = tint(c, d); return [k.r, k.g, k.b]; };
  return KIND[kind](o, body, { add, tint, vc, map });
}

const KIND = {
  apple(o, body, { add, vc }) {
    const R = 0.205, yc = R * 0.90, red = vc(o.color, '#8f1016'), warm = o.color ? mix(red, [0.75, 0.62, 0.25], 0.35) : rgb('#c8762c'), pale = o.color ? mix(red, [0.8, 0.8, 0.4], 0.55) : rgb('#b9a63e'), flesh = rgb('#efe0b4'), brown = rgb('#b98a4c');
    // Yüzey: çukurlu üst ve alt, altta beş belli belirsiz lob.
    const skin = (d) => { const h = Math.hypot(d[0], d[2]), a = Math.atan2(d[2], d[0]), low = ss(0.1, -0.9, d[1]), r = R * (1 + 0.05 * d[1] * (1 - d[1] * d[1]) + 0.022 * low * Math.cos(a * 5 + 1) * h + 0.012 * Math.sin(a * 2 + 0.6)); return [d[0] * r, d[1] * r * 0.93 - (d[1] > 0 ? 0.36 * R * Math.exp(-((h / 0.26) ** 2)) : -0.20 * R * Math.exp(-((h / 0.24) ** 2))), d[2] * r]; };
    // Isırıklar: yüzeydeki noktayı ısırık küresinin duvarına çeker; sonunda koçan kalır. Önce öne bakan yandan.
    const BITES = [[0.1, 0.15, 1], [0.95, -0.05, 0.45], [-0.9, 0.05, 0.5], [0.55, 0.1, -0.9], [-0.6, -0.05, -0.85]].map((v) => { const l = Math.hypot(...v); return v.map((q) => q / l); });
    const nu = 128, nv = 88, make = (n) => {
      const G = sheet(nu, nv, (u, v) => { const t = v * Math.PI, a = u * TAU; return skin([-Math.cos(a) * Math.sin(t), -Math.cos(t), Math.sin(a) * Math.sin(t)]); }), P = G.attributes.position, F = new Float32Array(P.count);
      for (let i = 0; i < P.count && n; i++) { const p = [P.getX(i), P.getY(i), P.getZ(i)], L = Math.hypot(...p), d = p.map((q) => q / L); let r = L; for (let b = 0; b < n; b++) for (const [ox, oy] of [[0, 0], [0.30, 0.10], [-0.28, -0.12]]) { const q = BITES[b], c = [q[0] * R * 1.10 + q[2] * R * ox, q[1] * R + R * oy, q[2] * R * 1.10 - q[0] * R * ox], rho = R * 0.56, k = d[0] * c[0] + d[1] * c[1] + d[2] * c[2], w = k * k - (c[0] ** 2 + c[1] ** 2 + c[2] ** 2) + rho * rho; if (w > 0) r = Math.min(r, k - Math.sqrt(w)); }
        const core = 0.22 * R / Math.max(0.25, Math.hypot(d[0], d[2])); r = Math.max(r, Math.min(L, core)); if (r < L - 1e-5) { F[i] = 1; P.setXYZ(i, d[0] * r, d[1] * r, d[2] * r); } }
      G.setAttribute('aFlesh', new THREE.BufferAttribute(F, 1)); if (n) G.computeVertexNormals(); weld(G, nu, nv, () => [0, 0, 0]); return G;
    };
    const maps = sphereMaps(512, 256, (d) => {
      const a = Math.atan2(d[2], d[0]), h = Math.hypot(d[0], d[2]), streak = 0.6 * noise(Math.cos(a) * 9 + 20, d[1] * 1.6 + 5, Math.sin(a) * 9 + 20) + 0.4 * noise(Math.cos(a) * 26 + 40, d[1] * 2.6 + 5, Math.sin(a) * 26 + 40), sun = 0.5 + 0.5 * Math.cos(a - 0.9), top = ss(0.75, 0.05, h) * (d[1] > 0 ? 1 : 0.8);
      let c = mix(mul(red, 0.72 + 0.5 * streak), warm, ss(0.52, 0.85, streak) * 0.38 * (0.4 + 0.6 * sun)); c = mix(c, pale, top * (0.5 + 0.5 * streak) * 0.85);
      let s = 0; const k = 17, X = d[0] * k + 30, Y = d[1] * k + 30, Z = d[2] * k + 30, i0 = Math.floor(X), j0 = Math.floor(Y), l0 = Math.floor(Z); for (let q = 0; q < 27; q++) { const x = i0 + (q % 3) - 1, y = j0 + (Math.floor(q / 3) % 3) - 1, z = l0 + Math.floor(q / 9) - 1, n = x * 13.1 + y * 57.7 + z * 113.3; s = Math.max(s, ss(0.17, 0.07, Math.hypot(X - x - hash(n), Y - y - hash(n + 3), Z - z - hash(n + 7)))); } // kabuk benekleri
      return [...mix(c, rgb('#dcc48a'), s * 0.55), 0.5 + 0.2 * s];
    });
    const m = phys({ ...maps, bumpScale: 0.4, roughness: 0.46, clearcoat: 0.10, clearcoatRoughness: 0.55, envMapIntensity: 0.22, specularIntensity: 0.6 }); m.userData.flesh = flesh; // cila pürüzlü: gökle yerin sınırı kabukta keskin bir çizgi olarak yansımaz
    m.onBeforeCompile = (sh) => { sh.uniforms.uFlesh = { value: new THREE.Vector3(...flesh) }; sh.uniforms.uBrown = { value: new THREE.Vector3(...brown) }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlesh; varying float vFlesh; varying vec3 vAp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlesh = aFlesh; vAp = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFlesh; varying vec3 vAp; uniform vec3 uFlesh, uBrown;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat fl = smoothstep(0.45, 0.60, vFlesh); { float g = fract(sin(dot(floor(vAp * 160.0), vec3(12.9, 78.2, 37.7))) * 43758.5); diffuseColor.rgb = mix(diffuseColor.rgb, mix(uBrown, uFlesh, smoothstep(0.55, 0.95, vFlesh)) * (0.93 + 0.10 * g), fl); }').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, fl);').replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nmaterial_cc = 1.0 - fl;'); sh.fragmentShader = sh.fragmentShader.replace('varying float vFlesh;', 'varying float vFlesh; float material_cc;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= material_cc;'); };
    m.customProgramCacheKey = () => 'prop-apple';
    const stages = Array.from({ length: BITES.length + 1 }, () => null), A = add((stages[0] = make(0)), m, 0, yc, 0);
    const stem = add(tube([[0, 0, 0], [0.004, 0.045, 0], [0.018, 0.085, 0.004], [0.036, 0.115, 0.004]], 0.0085, 14, 8), std({ color: '#4a3320', roughness: 0.9 }), 0, yc + R * 0.56, 0); add(new THREE.SphereGeometry(0.0125, 10, 8), stem.material, 0.036, 0.115, 0.004, stem);
    const lf = vc(o.accent, '#4f7a2c'), leaf = add(sheet(10, 18, (u, v) => { const w = 0.040 * Math.sin(Math.PI * v ** 0.8) * (1 - 0.25 * v), s = u * 2 - 1; return [0.02 + v * 0.135, 0.030 * Math.sin(v * 2.4) + 0.016 * s * s * Math.sin(Math.PI * v) + 0.002 * Math.sin(v * 40) * s, s * w]; }, (u, v) => { const s = Math.abs(u * 2 - 1), vein = Math.max(ss(0.10, 0.02, s), 0.5 * ss(0.5, 0.95, Math.sin((v + s * 0.12) * 52))); return mul(mix(lf, mix(lf, [0.75, 0.8, 0.4], 0.5), vein), 0.8 + 0.3 * v); }), std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5 }), 0.008, yc + R * 0.80, 0); leaf.rotation.y = 0.5;
    return { height: R * 2.1, size: R * 2.05, grip: yc, thick: 1, bite: (e) => { const n = Math.round(e * BITES.length); A.geometry = stages[n] ??= make(n); } };
  },

  carrot(o, body, { add, vc }) {
    const L = 0.6, N = 4, g = new THREE.Group(); g.position.y = 0.1; body.add(g); const c0 = vc(o.color, '#d2611a'), top = mix(c0, [0.42, 0.40, 0.12], 0.6), core = mix(c0, [1, 0.62, 0.2], 0.55);
    const rad = (t) => 0.088 * (1 - 0.80 * t ** 1.25) * Math.min(1, 0.35 + Math.sqrt(t * 14)) * (t > 0.985 ? 0.4 : 1), ring = (t, a) => { const k = 26, i = Math.floor(t * k), f = t * k - i, arc = ss(0.15, 0.6, noise(i * 3.1, Math.cos(a) * 1.6 + 5, Math.sin(a) * 1.6 + 5)); return Math.exp(-(((f - 0.5) / 0.14) ** 2)) * arc; };
    const make = (n) => { const e = 1 - n / (N + 1), M = sheet(36, 110, (u, v) => { const a = u * TAU, t = Math.min(e, v * e * 1.0), r = rad(t) * (1 - 0.055 * ring(t, a) + 0.03 * Math.sin(a * 3 + t * 5)); return [-L / 2 + t * L, Math.cos(a) * r + 0.010 * Math.sin(t * 5), Math.sin(a) * r + 0.012 * Math.sin(t * 3.4 + 1)]; }, (u, v) => { const t = v * e, a = u * TAU, q = ring(t, a); return mul(mix(mix(c0, top, ss(0.05, 0.0, t)), mul(c0, 0.55), q * 0.75), 0.85 + 0.3 * noise(t * 30, Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9)); }); return M; };
    const stages = [], m = std({ vertexColors: true, roughness: 0.62 }), B = add((stages[0] = make(0)), m, 0, 0, 0, g);
    const cut = add(sheet(28, 8, (u, v) => { const a = u * TAU; return [0.012 * (1 - v) * (0.6 + 0.4 * Math.sin(a * 3)), Math.cos(a) * v, Math.sin(a) * v]; }, (u, v) => mix(mix(core, [1, 0.8, 0.45], ss(0.45, 0.30, v)), c0, ss(0.85, 1, v))), std({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), 0, 0, 0, g); cut.visible = false;
    // Yeşillik: kökten yelpazelenen saplar, her sapın iki yanında tüysü yapraklar.
    const gr = vc(o.accent, '#4c7a2e'), P = [], C = [], I = []; for (let s = 0; s < 9; s++) { const a = s * 2.4, sp = 0.05 + 0.055 * hash(s), H = 0.17 + 0.07 * hash(s + 20), at = (t) => [-L / 2 + 0.006 - H * t, Math.cos(a) * sp * t * (1 + t) + 0.05 * t * t, Math.sin(a) * sp * t * (1 + t) * 1.3], quad = (p, q, w, k) => { const i = P.length / 3; P.push(p[0], p[1] - w, p[2], p[0], p[1] + w, p[2], q[0], q[1], q[2], p[0], p[1], p[2] - w, p[0], p[1], p[2] + w, q[0], q[1], q[2]); for (let j = 0; j < 6; j++) C.push(...mul(gr, k * (0.8 + 0.35 * hash(s * 7 + j)))); I.push(i, i + 1, i + 2, i + 3, i + 4, i + 5); };
      for (let i = 0; i < 9; i++) quad(at(i / 9), at((i + 1.3) / 9), 0.0045 * (1 - i / 11), 1.25); for (let i = 3; i < 15; i++) for (const sd of [-1, 1]) { const t = i / 15, p = at(t), l = 0.05 * (1.15 - t), b = a + Math.PI / 2; quad(p, [p[0] - l * 0.8, p[1] + Math.cos(b) * sd * l, p[2] + Math.sin(b) * sd * l], 0.0075, 0.95); } }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setIndex(I); G.computeVertexNormals(); add(G, std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }), 0, 0, 0, g);
    return { height: 0.2, size: L, grip: 0.1, thick: 0.28, bite: (e) => { const n = Math.min(N, Math.round(e * N)); B.geometry = stages[n] ??= make(n); const t = 1 - n / (N + 1), r = rad(t); cut.visible = n > 0; cut.position.set(-L / 2 + t * L, 0.010 * Math.sin(t * 5), 0.012 * Math.sin(t * 3.4 + 1)); cut.scale.set(1, r, r); g.position.x = (1 - t) * L * 0.4; } };
  },

  bone(o, body, { add, vc }) {
    const c0 = vc(o.color, '#d9ccb0'), dark = mix(c0, [0.36, 0.25, 0.14], 0.55), g = new THREE.Group(); g.position.y = 0.1; body.add(g);
    const f = (x, y, z) => { const a = Math.abs(x), s = Math.sign(x) || 1; let d = cone(x, y, z, [-0.2, 0, 0], [0.2, 0.004, 0], 0.047, 0.044) + 0.010 * Math.cos(x * 7); d = smin(d, cone(a, y, z, [0.15, 0, 0], [0.235, 0.004, 0], 0.045, 0.062), 0.05); for (const q of [-1, 1]) d = smin(d, Math.hypot(a - 0.248 - 0.006 * q * s, (y - 0.006 * s) * 1.12, z - q * 0.050) - 0.063 + 0.004 * s * q, 0.022); return d - 0.0025 * noise(x * 26 + 9, y * 40 + 9, z * 40 + 9); };
    const M = surfaceNets(f, [-0.34, -0.10, -0.14, 0.34, 0.10, 0.14], 0.0115, { ao: 0.035 }), n = M.ao.length, C = new Float32Array(n * 3), G = new THREE.BufferGeometry(); for (let v = 0; v < n; v++) { const [x, y, z] = [M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]], w = noise(x * 14, y * 30, z * 30), k = clamp((1 - M.ao[v]) * 1.5 + ss(0.56, 0.80, w) * 0.5 + ss(0.26, 0.31, Math.abs(x)) * 0.25 * noise(x * 60, y * 60, z * 60)); C.set(mul(mix(c0, dark, k * 0.75), 0.9 + 0.18 * w), v * 3); }
    G.setAttribute('position', new THREE.BufferAttribute(M.pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(M.nor, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setIndex(new THREE.BufferAttribute(M.index, 1)); add(G, std({ vertexColors: true, roughness: 0.55 }), 0, 0, 0, g);
    return { height: 0.2, size: 0.62, grip: 0.1, thick: 0.17, bite: (e) => g.scale.setScalar(1 - 0.45 * e) };
  },

  fish(o, body, { add, vc }) {
    const g = new THREE.Group(); g.position.y = 0.045; g.rotation.x = Math.PI / 2; /* balık yerde yan yatar: dik duran balık yüzüyor gibi görünür, yiyenin burnu içine girer */ body.add(g); const back = vc(o.color, '#3f5a63'), side = o.color ? mix(back, [0.8, 0.82, 0.84], 0.55) : rgb('#a9b4b2'), belly = rgb('#dcdcd2'), fin = vc(o.accent, '#6d6a56'), X0 = 0.33, X1 = -0.215;
    const H = (t) => 0.125 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.80 + 0.012)), 0.72) * (1 - 0.38 * t), W = (t) => H(t) * lerp(0.60, 0.30, t), cy = (t) => -0.010 * Math.sin(t * Math.PI);
    const pt = (t, a) => [lerp(X0, X1, t), cy(t) + Math.cos(a) * H(t), Math.sin(a) * W(t) * (1 - 0.12 * Math.cos(a))];
    const col = (t, a) => { const u = Math.cos(a), sc = (t * 46 + (Math.floor(a * 7) % 2) * 0.5) % 1, sr = (a * 7) % 1, scale = t > 0.24 ? Math.hypot(sc - 0.35, sr - 0.5) : 0.35, gill = Math.exp(-(((t - 0.235 - 0.022 * (1 - u * u)) / 0.006) ** 2)) * ss(0.85, 0.5, Math.abs(u)); let c = mix(belly, side, ss(-0.75, -0.15, u)); c = mix(c, back, ss(0.05, 0.75, u + 0.25 * (noise(t * 16, a * 3, 4) - 0.5))); c = mix(c, mul(back, 0.6), 0.5 * ss(0.62, 0.74, noise(t * 22, a * 5, 9)) * ss(-0.1, 0.5, u)); return mul(c, (0.80 + 0.32 * ss(0.62, 0.25, scale)) * (1 - 0.6 * gill)); };
    const make = (n) => { const s = [0, 0.27, 0.62][n]; return sheet(80, 90, (u, v) => pt(lerp(s, 1, v), (1 - u) * TAU), (u, v) => col(lerp(s, 1, v), (1 - u) * TAU)) /* açı ters yönde döner: örgü içe bakıyordu, üst yüz çizilmiyor, gövdenin içinden alt yarısı (ve zemine değdiği yerde bir delik) görünüyordu */; }, stages = [], M = phys({ vertexColors: true, roughness: 0.30, metalness: 0.18, clearcoat: 0.5, clearcoatRoughness: 0.2 }), B = add((stages[0] = make(0)), M, 0, 0, 0, g);
    const cut = add(sheet(30, 6, (u, v) => { const a = u * TAU; return [0.01 * Math.sin(a * 4) * v * (1 - v) * 4, Math.cos(a) * v, Math.sin(a) * v]; }, (u, v) => mix(mix(rgb('#e8b9a4'), rgb('#efe6d6'), ss(0.16, 0.08, v)), rgb('#c98a78'), ss(0.7, 1, v) * 0.6)), std({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide }), 0, 0, 0, g);
    // Yüzgeçler: ışınlı, kenarı yırtık ince zar.
    const fm = std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.45, transparent: true, opacity: 0.92 }), web = (a, b, c, d, bend = 0) => sheet(22, 8, (u, v) => { const e = 1 - 0.10 * Math.abs(Math.sin(u * 22)) * v, p = [0, 1].map((k) => lerp(lerp(a[k], b[k], u), lerp(c[k], d[k], u), v * e)); return [p[0], p[1], bend * v * v + 0.003 * Math.sin(u * 70)]; }, (u, v) => mul(mix(fin, side, 0.25 * v), 0.72 + 0.5 * (0.5 + 0.5 * Math.sin(u * 70))));
    const tail = add(web([X1 + 0.02, 0.034], [X1 + 0.02, -0.040], [-0.335, 0.130], [-0.335, -0.125], 0.01), fm, 0, 0, 0, g), dor = add(web([0.13, 0.112], [-0.06, 0.080], [0.055, 0.175], [-0.115, 0.115]), fm, 0, 0, 0, g), anal = add(web([-0.06, -0.082], [-0.14, -0.056], [-0.105, -0.130], [-0.165, -0.085]), fm, 0, 0, 0, g), pec = [-1, 1].map((s) => { const p = add(web([0.17, -0.030], [0.17, -0.058], [0.075, -0.015], [0.085, -0.085], 0.045 * s), fm, 0, 0, s * 0.058, g); return p; }); tail.renderOrder = 0;
    const eyes = [-1, 1].flatMap((s) => { const e = pt(0.13, 1.18 * s), n = [0.25, 0.42, 0.87 * s], w = add(new THREE.SphereGeometry(0.0185, 18, 14), phys({ color: '#b9a968', roughness: 0.12, metalness: 0.3, clearcoat: 1 }), e[0], e[1] - 0.004, e[2] * 0.93, g), p = add(new THREE.SphereGeometry(0.0135, 16, 12), phys({ color: '#070707', roughness: 0.08, clearcoat: 1 }), e[0], e[1] - 0.001, e[2] * 0.93 + s * 0.0075, g); { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n).normalize()); w.quaternion.copy(q); p.quaternion.copy(q); } /* lookAt dünya eksenine bakar: yan yatırılan balıkta gözün yassı yüzü yana dönüyor, alttaki göz karnın kenarından disk gibi çıkıyordu */ w.scale.z = p.scale.z = 0.6; return [w, p]; }), mouth = add(tube([pt(0.006, 1.95), pt(0.030, 2.02), pt(0.056, 2.10)] /* ağız çizgisi gövdenin yüzeyinde: sabit noktalar başın dışına taşıyor, yukarıdan kaş gibi görünüyordu */, 0.0026, 10, 6), std({ color: '#3b2a28' }), 0, 0, 0, g), mouth2 = add(mouth.geometry.clone().scale(1, 1, -1), std({ color: '#3b2a28', side: THREE.DoubleSide }), 0, 0, 0, g);
    for (const m of eyes) m.scale.z = 0.42; // göz gövdeye gömülü, yassı bir kubbedir: yan yatan balıkta sap gibi dikilmez
    return { height: 0.28, size: 0.66, grip: 0.13, thick: 0.34, bite: (e) => { const n = Math.round(e * 2), s = [0, 0.27, 0.62][n]; B.geometry = stages[n] ??= make(n); cut.visible = n > 0; cut.position.set(lerp(X0, X1, s), cy(s), 0); cut.scale.set(1, H(s), W(s)); for (const m of [...eyes, mouth, mouth2]) m.visible = n === 0; for (const m of pec) m.visible = n === 0; dor.visible = n < 2; g.position.x = n * 0.08; } };
  },

  cake(o, body, { add, vc }) {
    // Altı dilim: pandispanya, arada krema; üstü ve yanı kaplı. Her ısırıkta bir dilim gider, kesik yüzde katlar görünür.
    const R = 0.3, Hc = 0.25, N = 6, th = TAU / N, slices = [], ice = vc(o.color, '#efe2cc'), sponge = rgb('#c98f4c'), cream = o.color ? mix(ice, [1, 1, 1], 0.4) : rgb('#f3e9d8'), y0 = 0.028;
    const icing = std({ vertexColors: true, roughness: 0.42 }), inner = std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), berry = phys({ ...sphereMaps(128, 64, (d) => { const a = Math.atan2(d[2], d[0]), u = a * 2.6, v = d[1] * 5.5, du = u - Math.floor(u) - 0.5, dv = v + (Math.floor(u) % 2) * 0.5, s = ss(0.20, 0.08, Math.hypot(du, dv - Math.floor(dv) - 0.5)); return [...mix(mix(rgb('#a80f14'), rgb('#d4413a'), ss(0.3, 1, d[1])), rgb('#dcb35c'), s), 0.7 - 0.5 * s]; }), bumpScale: 1.2, roughness: 0.28, clearcoat: 0.5 });
    const layer = (y) => { const k = y / Hc; return k > 0.93 ? 1 : ss(0.028, 0.018, Math.abs(k - 0.33)) + ss(0.028, 0.018, Math.abs(k - 0.64)); };
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group(); g.rotation.y = i * th + 0.3; g.position.y = y0; body.add(g);
      // Dış kabuk: yandan yukarı, kenarı yuvarlak, ortaya kadar. Dilim [0, th] açısında, −z'ye doğru.
      add(sheet(18, 36, (u, v) => { const a = u * th, s = v * 1.9, b = 0.028; let r, y; if (s < 0.8) { r = R; y = (s / 0.8) * (Hc - b); } else if (s < 1.0) { const q = ((s - 0.8) / 0.2) * Math.PI / 2; r = R - b + Math.cos(q) * b; y = Hc - b + Math.sin(q) * b; } else { r = (R - b) * (1 - (s - 1) / 0.9); y = Hc; } const w = 0.0028 * Math.sin((a + i * th) * 24 + y * 30) * (s < 0.9 ? 1 : 0) + 0.0022 * Math.sin(r * 120 + (a + i * th) * 2) * (s > 1 ? 1 : 0); return [Math.cos(a) * (r + (s < 1 ? w : 0)), y + (s > 1 ? w : 0), -Math.sin(a) * (r + (s < 1 ? w : 0))]; }, (u, v) => mul(ice, 0.93 + 0.10 * noise(u * 9 + i * 7, v * 14, 3))), icing, 0, 0, 0, g);
      for (const e of [0, 1]) { const a = e * th, m = add(sheet(40, 34, (u, v) => { const r = u * (R - 0.004), y = v * (Hc - 0.004), q = 0.0035 * noise(r * 70, y * 70, e + i) * (1 - layer(y)); return [Math.cos(a) * r - Math.sin(a) * q * (e ? 1 : -1), y, -Math.sin(a) * r - Math.cos(a) * q * (e ? 1 : -1)]; }, (u, v) => { const L = Math.max(layer(v * Hc), ss(0.955, 0.975, u)), n = noise(u * 34, v * 30, e * 3 + i), p = ss(0.62, 0.8, noise(u * 60, v * 52, i + 9)); return mix(mul(sponge, (0.82 + 0.4 * n) * (1 - 0.45 * p)), cream, clamp(L)); }), inner, 0, 0, 0, g); m.castShadow = false; }
      // Krema sıkması ve çilek
      const [cx, cz] = [Math.cos(th / 2) * R * 0.70, -Math.sin(th / 2) * R * 0.70]; add(sheet(28, 22, (u, v) => { const a = u * TAU + v * 2.6, r = 0.050 * (1 - v) ** 0.72 * (1 + 0.15 * Math.cos(u * TAU * 6)); return [Math.cos(a) * r, v * 0.050, -Math.sin(a) * r]; }, () => cream), icing, cx, Hc, cz, g);
      const b = add(new THREE.SphereGeometry(0.036, 24, 18), berry, cx, Hc + 0.060, cz, g), P = b.geometry.attributes.position; for (let k = 0; k < P.count; k++) { const y = P.getY(k) / 0.036; P.setXYZ(k, P.getX(k) * (1 - 0.30 * y), P.getY(k) * 1.2, P.getZ(k) * (1 - 0.30 * y)); } b.geometry.computeVertexNormals(); b.rotation.set(0.25 * (hash(i) - 0.5), hash(i + 5) * 6, 0.3 * (hash(i + 9) - 0.5));
      slices.push(g);
    }
    const plate = [[0, 0.012], [0.20, 0.012], [0.215, 0.0], [0.235, 0.0], [0.24, 0.010], [0.355, 0.030], [0.360, 0.036], [0.352, 0.039], [0.25, 0.022], [0.235, 0.026], [0, 0.026]].map(([x, y]) => new THREE.Vector2(x, y)); add(new THREE.LatheGeometry(plate, 64), phys({ color: o.accent ? deep(o.accent) : '#ece8df', roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.08, side: THREE.DoubleSide }));
    const order = slices.map((g, i) => [-Math.sin(th / 2 + g.rotation.y), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    return { height: Hc + 0.15, size: R * 2.4, grip: 0.02, bite: (e) => { const gone = Math.round(e * N); order.forEach((i, k) => { slices[i].visible = k >= gone; }); } };
  },

  cup(o, body, { add, tint, map }) {
    // Seramik kupa: sırlı, kalın kenarlı, kulplu; içeceği her yudumda alçalır.
    const Hc = 0.34, pts = [[0, 0.004], [0.090, 0.004], [0.098, 0.0], [0.106, 0.006], [0.122, 0.030], [0.131, 0.10], [0.132, 0.30], [0.133, Hc - 0.006], [0.129, Hc], [0.122, Hc - 0.004], [0.119, 0.30], [0.118, 0.10], [0.108, 0.04], [0.085, 0.026], [0, 0.024]].map(([x, y]) => new THREE.Vector2(x, y)), m = phys({ color: map ? '#ffffff' : tint(o.color, '#4d6f86'), map: map?.(3, 1) ?? null, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.32 /* ayna gibi sır (0,08) silindirin içinde çevreyi dikey şeritler hâlinde yansıtıyordu: gölge değil, sır yansıması (clearcoat 0 iken şerit yok) */ });
    add(new THREE.LatheGeometry(pts, 72), m); add(tube([[0.122, 0.265, 0], [0.178, 0.268, 0], [0.206, 0.215, 0], [0.200, 0.135, 0], [0.165, 0.085, 0], [0.118, 0.080, 0]], 0.0145, 40, 12), m).scale.z = 1.25;
    const rim = add(new THREE.TorusGeometry(0.128, 0.0052, 10, 72), phys({ color: '#e9e2d4', roughness: 0.3, clearcoat: 0.6 }), 0, Hc - 0.002, 0); rim.rotation.x = Math.PI / 2;
    const drink = add(sheet(48, 10, (u, v) => { const a = u * TAU; return [Math.cos(a) * v, 0.010 * ss(0.93, 1, v), -Math.sin(a) * v]; }, (u, v) => { const c = vcOf(o.accent, '#5a3018'); return mix(c, mix(c, [0.9, 0.7, 0.45], 0.55), Math.max(ss(0.86, 0.98, v), 0.8 * ss(0.62, 0.72, noise(Math.cos(u * TAU) * v * 4 + 9, 2, Math.sin(u * TAU) * v * 4 + 9)))); }), phys({ vertexColors: true, roughness: 0.10, clearcoat: 1, clearcoatRoughness: 0.03 })); drink.castShadow = false;
    return { height: 0.36, size: 0.3, grip: 0.17, bite: (e) => { const y = 0.045 + (Hc - 0.085) * (1 - e); drink.position.y = y; const r = lerp(0.108, 0.119, ss(0.04, 0.12, y)); drink.scale.set(r, 1, r); drink.visible = e < 0.98; } };
  },

  ball(o, body, { tint, vc, map }) {
    // Deri top: on iki beşgen, yirmi altıgen; dikişler çöküktür.
    const spinner = new THREE.Group(); spinner.position.y = 0.3; body.add(spinner); let mat;
    if (map) mat = std({ map: map(4, 2), roughness: 0.45 }); else {
      const f = (1 + Math.sqrt(5)) / 2, V = [], F = [], un = (v) => { const l = Math.hypot(...v); return v.map((q) => q / l); }; for (const a of [-1, 1]) for (const b of [-f, f]) V.push(un([0, a, b]), un([a, b, 0]), un([b, 0, a])); const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (dt(V[i], V[j]) > 0.4 && dt(V[j], V[k]) > 0.4 && dt(V[i], V[k]) > 0.4) F.push(un([0, 1, 2].map((q) => V[i][q] + V[j][q] + V[k][q])));
      const main = vc(o.color, '#e6e0d3'), pent = vc(o.accent, '#1d1c1d'), dp = 1 / 0.9393, dh = 1 / 0.9149; // düzlem uzaklıkları: kesik yirmiyüzlü
      const T = sphereMaps(1536, 768, (d) => { let a = -9, b = -9, five = false; for (const p of V) { const q = dt(d, p) * dp; if (q > a) { b = a; a = q; five = true; } else if (q > b) b = q; } for (const p of F) { const q = dt(d, p) * dh; if (q > a) { b = a; a = q; five = false; } else if (q > b) b = q; } const seam = ss(0.030, 0.006, a - b), g = noise(d[0] * 60 + 90, d[1] * 60 + 90, d[2] * 60 + 90), dirt = ss(0.55, 0.85, noise(d[0] * 3 + 9, d[1] * 3 + 9, d[2] * 3 + 9)); let c = mul(five ? pent : main, 0.94 + 0.10 * g); c = mix(c, [0.30, 0.24, 0.16], 0.16 * dirt); return [...mul(c, 1 - 0.72 * seam), 0.85 - 0.8 * seam + 0.06 * g]; });
      mat = phys({ ...T, bumpScale: 2.2, roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.35 });
    }
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 64, 44), mat); m.castShadow = m.receiveShadow = true; m.userData.noOutline = true; m.rotation.set(0.4, 0.3, 0.2); spinner.add(m); void tint;
    return { height: 0.6, size: 0.6, grip: 0.3, thick: 1, spinner };
  },

  gift(o, body, { add, tint, map }) {
    const paper = std({ color: map ? '#ffffff' : tint(o.color, '#7d2430'), map: map?.(2, 2) ?? null, roughness: 0.52, bumpScale: 1.0 }), satin = phys({ color: tint(o.accent, '#d8c49a'), roughness: 0.34, sheen: 0.8, sheenRoughness: 0.4, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide });
    const crease = (g) => { const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { const n = 0.0035 * (noise(P.getX(i) * 9 + 9, P.getY(i) * 13 + 9, P.getZ(i) * 9 + 9) - 0.5); P.setXYZ(i, P.getX(i) + N.getX(i) * n, P.getY(i) + N.getY(i) * n, P.getZ(i) + N.getZ(i) * n); } g.computeVertexNormals(); return g; };
    const box = (w, h, d, r) => crease(new RoundedBoxGeometry(w, h, d, 6, r)); add(box(0.56, 0.45, 0.56, 0.014), paper, 0, 0.225, 0); add(box(0.592, 0.115, 0.592, 0.014), paper, 0, 0.5, 0);
    // Kurdele: kutuyu saran bantlar, kapağın kenarında kapağı izler.
    const wrap = (turn) => { const w = 0.040, path = [[-0.283, 0.002], [-0.283, 0.440], [-0.299, 0.446], [-0.299, 0.554], [-0.293, 0.5605], [0.293, 0.5605], [0.299, 0.554], [0.299, 0.446], [0.283, 0.440], [0.283, 0.002]], n = path.length - 1; const m = add(sheet(4, n, (u, v) => { const p = path[Math.round(v * n)]; return [p[0], p[1], (u - 0.5) * 2 * w]; }), satin); m.geometry = m.geometry.toNonIndexed(); m.geometry.computeVertexNormals(); m.rotation.y = turn; }; wrap(0); wrap(Math.PI / 2);
    // Fiyonk: iki ilmek, düğüm, iki serbest uç.
    const strip = (f, w) => sheet(6, 44, (u, v) => { const s = (u - 0.5) * 2, [x, y, z, k = 1] = f(v); return [x, y + 0.006 * (1 - s * s) * k, z + s * w * k]; });
    for (const s of [-1, 1]) { add(strip((v) => { const a = v * TAU, r = Math.sin(a / 2); return [s * (0.005 + 0.185 * r * r), 0.578 + 0.085 * Math.sin(a) * r * 1.05 + 0.055 * r, 0, 0.45 + 0.75 * r]; }, 0.036), satin).rotation.y = 0.35; const t = add(strip((v) => [s * (0.01 + 0.20 * v), 0.580 + 0.020 * Math.sin(v * 5) * (1 - v) - 0.006 * v, 0.06 * v * s, 0.6 + 0.5 * v], 0.030), satin); t.rotation.y = s * 0.2 - 0.75; }
    const k = add(new THREE.SphereGeometry(0.034, 20, 14), satin, 0, 0.590, 0); k.scale.set(1.15, 0.80, 1);
    return { height: 0.75, size: 0.6, grip: 0.3 };
  },

  balloon(o, body, { add, tint, map }) {
    const c = tint(o.color, '#b3202c'), R = 0.36, y = 1.15, prof = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI, s = Math.sin(a), k = Math.cos(a); prof.push(new THREE.Vector2(Math.max(1e-4, s * R * (1 - 0.13 * ss(0, 1, k))), -k * R * (k > 0 ? 1.26 : 1.10))); }
    const base = { color: map ? '#ffffff' : c, map: map?.(4, 2) ?? null, transparent: true, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1, emissive: c, emissiveIntensity: 0.10 }, geo = new THREE.LatheGeometry(prof, 72);
    const back = add(geo, phys({ ...base, side: THREE.BackSide, opacity: 0.55, depthWrite: false }), 0, y, 0), front = add(geo, phys({ ...base, opacity: 0.82 }), 0, y, 0); back.castShadow = false; back.renderOrder = 1; front.renderOrder = 2;
    const neck = [[0.012, 0.0], [0.020, 0.014], [0.050, 0.034], [0.030, 0.040], [0.016, 0.030], [0.012, 0.018]].map(([a, b]) => new THREE.Vector2(a, 0.045 - b)), m = phys({ color: c.clone().multiplyScalar(0.7), roughness: 0.3, side: THREE.DoubleSide }); add(new THREE.LatheGeometry(neck, 28), m, 0, 0.665, 0); add(new THREE.TorusGeometry(0.013, 0.007, 8, 20), m, 0, 0.695, 0).rotation.x = Math.PI / 2;
    add(tube(Array.from({ length: 14 }, (_, i) => { const t = i / 13; return [0.018 * Math.sin(t * 7) * t * (1 - t) * 4, t * 0.69, 0.014 * Math.cos(t * 9) * t * (1 - t) * 4]; }), 0.0042, 60, 6), std({ color: '#d9d2c2', roughness: 0.9 }));
    return { height: 1.6, size: 0.72, grip: 0 };
  },

  umbrella(o, body, { add, tint, map }) {
    const H = 1.32, R = 0.78, N = 8, top = H - 0.012, c = tint(o.color, '#26384f'), alt = o.accent ? deep(o.accent) : c, metal = std({ color: '#8d9093', roughness: 0.3, metalness: 0.9 }), wood = std({ color: '#5b3820', roughness: 0.45 });
    // Örtü: çıtalar arasında kumaş içeri çöker, kenarı yay çizer.
    const at = (a, r) => { const w = Math.cos((a % (TAU / N)) * N) * 0.5 + 0.5, sag = 1 - w, q = r * (1 - 0.055 * sag * r); return [Math.cos(a) * q * R, top - 0.46 * r ** 2.1 - 0.022 * sag * Math.sin(Math.PI * Math.min(1, r * 0.9)) + 0.035 * sag * ss(0.75, 1, r), -Math.sin(a) * q * R]; };
    for (let i = 0; i < N; i++) { const a0 = (i / N) * TAU, m = std({ color: map && !(i % 2) ? '#ffffff' : i % 2 ? alt : c, map: i % 2 ? null : map?.(1, 1) ?? null, side: THREE.DoubleSide, roughness: 0.78 }); add(sheet(14, 20, (u, v) => at(a0 + u * (TAU / N) * 0.9999, 0.02 + v * 0.98)), m); }
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU, P = []; for (let k = 0; k <= 10; k++) { const p = at(a, 0.03 + 0.985 * (k / 10)); P.push([p[0], p[1] - 0.008, p[2]]); } add(tube(P, 0.0042, 20, 6), metal); const q = at(a, 0.52); add(tube([[0.016 * Math.cos(a), H - 0.36, -0.016 * Math.sin(a)], [q[0], q[1] - 0.010, q[2]]], 0.0036, 2, 6), metal); const e = at(a, 1.012); add(new THREE.SphereGeometry(0.010, 10, 8), metal, e[0], e[1] - 0.006, e[2]); }
    add(new THREE.CylinderGeometry(0.0115, 0.0115, H - 0.10, 16), metal, 0, H / 2 + 0.08, 0); add(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 18), metal, 0, H - 0.36, 0); add(new THREE.ConeGeometry(0.014, 0.085, 16), metal, 0, H + 0.035, 0);
    add(tube([[0, 0.20, 0], [0, 0.10, 0], [0.002, 0.02, 0], [0.028, -0.052, 0], [0.078, -0.070, 0], [0.124, -0.045, 0], [0.134, 0.010, 0]], 0.021, 48, 14), wood); add(new THREE.SphereGeometry(0.021, 16, 12), wood, 0.134, 0.010, 0); add(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 18), metal, 0, 0.20, 0);
    return { height: H + 0.1, size: 0.6, grip: 0.3 };
  },

  sign(o, body, { add }) {
    // Tahta tabela: üç kalas, damarlı ahşap (tuvale çizilir), yazı boyadır. Direk kaba yontulmuş.
    const lines = String(o.text || '!').split('\n').slice(0, 3), px = 120, font = `900 ${px}px Inter, system-ui, sans-serif`, make = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d', { willReadFrequently: true })]; }, [c, g] = make(); g.font = font;
    const tw = Math.max(...lines.map((l) => g.measureText(l).width)), W = Math.ceil(Math.max(tw + px * 1.1, px * 2.4)), H = Math.ceil(px * (lines.length * 1.15 + 0.8)), bh = 0.62, bw = Math.min(1.7, (bh * W) / H), by = 1.25 + bh / 2, painted = o.color ? deep(o.color) : null;
    const grain = (g, W, H, seed, planks, tone) => { for (let k = 0; k < planks; k++) { const y0 = (k * H) / planks, h = H / planks, b = 0.86 + 0.22 * hash(seed + k); g.save(); g.beginPath(); g.rect(0, y0, W, h); g.clip(); g.fillStyle = `rgb(${tone.map((v) => Math.round(v * b)).join(',')})`; g.fillRect(0, y0, W, h);
      for (let i = 0; i < 46; i++) { const y = y0 + hash(seed + k * 91 + i) * h, a = 3 + 7 * hash(i + k * 7), f = 0.003 + 0.004 * hash(i * 3 + k); g.strokeStyle = `rgba(${hash(i + 5) > 0.35 ? '46,26,12' : '255,226,180'},${0.05 + 0.13 * hash(i * 7 + k)})`; g.lineWidth = 0.8 + 3 * hash(i * 11 + k); g.beginPath(); for (let x = 0; x <= W; x += 12) { const q = y + a * Math.sin(x * f + i + k * 3) + 1.5 * Math.sin(x * 0.03 + i); if (x) g.lineTo(x, q); else g.moveTo(x, q); } g.stroke(); }
      for (let i = 0; i < 2; i++) { const x = hash(seed + k * 17 + i * 5) * W, y = y0 + (0.25 + 0.5 * hash(k * 3 + i)) * h; for (let r = 5; r > 0; r--) { g.fillStyle = `rgba(52,28,12,${0.16})`; g.beginPath(); g.ellipse(x, y, r * 3.4, r * 2.0, 0, 0, 7); g.fill(); } } g.restore(); } };
    c.width = W; c.height = H; grain(g, W, H, 3, 3, [168, 118, 70]);
    if (painted) { g.globalAlpha = 0.86; g.fillStyle = `#${painted.getHexString()}`; g.fillRect(0, 0, W, H); g.globalAlpha = 1; for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(140,96,56,0.55)'; const e = hash(i) > 0.5, x = hash(i + 200) * W, y = hash(i + 300) * H; g.fillRect(e ? x : hash(i + 9) > 0.5 ? 0 : W - 6, e ? Math.round(hash(i + 7) * 3) * (H / 3) - 2 : y, e ? 4 + 26 * hash(i + 4) : 3 + 6 * hash(i + 2), e ? 2 + 3 * hash(i + 1) : 4 + 14 * hash(i + 6)); } }
    g.font = font; g.fillStyle = o.ink ?? (painted ? '#f6efe0' : '#2a190e'); g.globalAlpha = 0.93; g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * px * 1.15 + px * 0.04)); g.globalAlpha = 1; for (let k = 1; k < 3; k++) { g.fillStyle = 'rgba(22,12,6,0.85)'; g.fillRect(0, (k * H) / 3 - 3, W, 6); g.fillStyle = 'rgba(255,235,200,0.20)'; g.fillRect(0, (k * H) / 3 + 3, W, 3); }
    const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }, [e, ge] = make(); e.width = 512; e.height = 96; grain(ge, 512, 96, 11, 1, [140, 98, 58]); const edge = std({ map: tex(e), roughness: 0.9 });
    for (let k = 0; k < 3; k++) { const m = add(new RoundedBoxGeometry(bw + 0.05 * (hash(k) - 0.3), bh / 3 - 0.008, 0.048, 3, 0.008), edge, 0.016 * (hash(k + 4) - 0.5), by + (1 - k) * (bh / 3), 0.004); m.rotation.z = 0.006 * (hash(k + 8) - 0.5); }
    for (const s of [1, -1]) { const f = add(new THREE.PlaneGeometry(bw - 0.006, bh - 0.006), std({ map: tex(c), roughness: 0.86 }), 0, by, 0.004 + s * 0.0250); f.rotation.y = s > 0 ? 0 : Math.PI; f.castShadow = false; }
    const [q, gq] = make(); q.width = 96; q.height = 512; gq.translate(96, 0); gq.rotate(Math.PI / 2); grain(gq, 512, 96, 23, 1, [128, 92, 58]); const post = std({ map: tex(q), roughness: 0.95 }), pg = new THREE.CylinderGeometry(0.030, 0.034, by + bh * 0.42, 12, 14), P = pg.attributes.position; for (let i = 0; i < P.count; i++) { const n = 1 + 0.10 * (noise(P.getX(i) * 40 + 9, P.getY(i) * 6 + 9, P.getZ(i) * 40 + 9) - 0.5); P.setXYZ(i, P.getX(i) * n, P.getY(i), P.getZ(i) * n); } pg.computeVertexNormals(); add(pg, post, 0, (by + bh * 0.42) / 2, -0.050);
    const nail = std({ color: '#55504a', roughness: 0.45, metalness: 0.8 }); for (let k = 0; k < 3; k++) for (const x of [-0.016, 0.016]) { const n = add(new THREE.SphereGeometry(0.0075, 10, 8), nail, x, by + (1 - k) * (bh / 3) + 0.06, 0.030); n.scale.z = 0.4; }
    return { height: by + bh / 2, size: 0.6, grip: 0.3 };
  },
};
const vcOf = (c, d) => { const k = c ? deep(c) : new THREE.Color(d); return [k.r, k.g, k.b]; };
