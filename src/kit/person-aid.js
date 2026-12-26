// İnsan oyuncunun yardımcı araçları: baston ve tekerlekli sandalye. Araç oyuncunun gövde uzayında (rig) durur; yeri her karede çözülen
// ellerden, ayaklardan ve kalçadan gelir (person-body.js → solve). Kendi durumu yoktur.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, mix3, sub, norm, add, dot, cross } from './person-sdf.js';

export const AIDS = ['cane', 'wheelchair'];
/** Kadrodaki `aid` alanı → araç adı ya da null. */
export const aidOf = (spec) => { const a = spec?.aid; return a == null || a === false ? null : typeof a === 'string' ? a : a.kind ?? 'cane'; };
/** Film boyunca oturan kişi: adım sesi, zıplama ve ayakta dönüş yoktur (film.js). */
export const seated = (spec) => spec?.kind === 'person' && aidOf(spec) === 'wheelchair';

/** Sandalyenin ölçüleri (gövde birimi). r: tekerlek yarıçapı, x: tekerleğin yanı, z: dingil, seat: oturak yüksekliği, push: yarım turdaki itiş sayısı, roll: adım evresinden dönüş açısına. */
export function chairDims(D, stride) { const H = D.H, seat = D.leg * 1.30, r = Math.min(0.172 * H, seat * 0.64), x = Math.max(D.pw * (1 + 0.16 * D.bel), D.lR[0] + D.hipX * 1.45) + 0.020 * H; return { r, x, z: -0.020 * H, seat, roll: stride / (2 * Math.PI * r), push: (stride / (2 * Math.PI * r)) / 2.55 }; }

const tube = (pts, r, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.15), n, r, 10);
const bar = (a, b, r0, r1 = r0) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 12); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); const m = A.lerp(B, 0.5); return g.translate(m.x, m.y, m.z); };
const mat = (color, roughness, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, envMapIntensity: 0.7, ...o });
const mesh = (list, m) => { const o = new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.userData.noOutline = true; return o; };

/** Baston: yatay, hafif kavisli sap, incelen gövde, lastik uç. Sapın ortası başlangıçtadır, gövde −y boyunca iner (boyu 1, her karede ölçeklenir). */
export function createCane(D, { color = '#6a4227' } = {}) {
  const H = D.H, g = new THREE.Group(), wood = mat(color, 0.38), dark = mat('#26221f', 0.85), brass = mat('#c9a254', 0.3, { metalness: 0.9, envMapIntensity: 1 }), len = 0.405 * H, r = 0.0078 * H;
  g.add(mesh([tube([[0, -0.006 * H, -0.030 * H], [0, 0.001 * H, -0.014 * H], [0, 0.002 * H, 0.012 * H], [0, -0.002 * H, 0.034 * H], [0, -0.010 * H, 0.043 * H]], r, 28), new THREE.SphereGeometry(r, 14, 10).translate(0, -0.006 * H, -0.030 * H), new THREE.SphereGeometry(r, 14, 10).translate(0, -0.010 * H, 0.043 * H)], wood));
  const shaft = new THREE.Group(); shaft.add(mesh([bar([0, 0, -0.018 * H], [0, -len + 0.012 * H, -0.004 * H], r * 0.80, r * 0.55)], wood), mesh([bar([0, -0.012 * H, -0.0178 * H], [0, -0.024 * H, -0.0174 * H], r * 0.92)], brass), mesh([bar([0, -len + 0.018 * H, -0.0042 * H], [0, -len, -0.0036 * H], r * 0.80, r * 0.95)], dark)); g.add(shaft);
  const M4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  return { group: g, update(s) {
    const c = s.cane, k = clamp(c.k), p = mix3(c.hook, c.grip, k), down = norm(mix3([0.02, -1, -0.05], norm(sub(c.tip, c.grip)), k)), f0 = norm(mix3([-0.8, 0, 0.6], [c.fwd[0] * 0.3, 0, 1], k)), fwd = norm(add(f0, down, -dot(f0, down))), side = cross(down, fwd);
    g.position.set(...p); g.quaternion.setFromRotationMatrix(M4.makeBasis(X.set(-side[0], -side[1], -side[2]), Y.set(-down[0], -down[1], -down[2]), Z.set(...fwd)));
    shaft.scale.y = lerp(1, clamp(Math.hypot(...sub(c.tip, c.grip)) / len, 0.9, 1.12), k); // boy sabittir; yalnız küçük artıklar ucu yerde tutar
  } };
}

/** Tekerlekli sandalye: büyük arka tekerlekler ve itme çemberleri, ön makaralar, boru iskelet, oturak, sırtlık, ayaklık. */
export function createWheelchair(D, { color = '#2f5f8a' } = {}) {
  const H = D.H, W = D.chair, g = new THREE.Group(), frame = mat(color, 0.32, { metalness: 0.45, envMapIntensity: 1 }), steel = mat('#c3c8ce', 0.28, { metalness: 0.95, envMapIntensity: 1 }), rubber = mat('#1d1e21', 0.85), cloth = mat('#26292f', 0.9), t = 0.0062 * H, x = W.x - 0.016 * H, y = W.seat, zb = -D.pd - 0.030 * H, zf = D.leg * 0.72, top = y + 0.215 * H, foot = Math.max(D.ankY, y + 0.060 * H * D.w - D.leg * 1.06) - D.ankY - 0.006 * H, zt = D.leg * 0.93;
  const L = []; for (const s of [-1, 1]) L.push(tube([[s * x, y - 0.012 * H, zb], [s * x, y - 0.012 * H, zf * 0.92], [s * x * 0.97, y - 0.030 * H, zf + 0.012 * H], [s * x * 0.72, foot + 0.045 * H, zt + 0.004 * H], [s * x * 0.66, foot + 0.004 * H, zt + 0.012 * H]], t, 40), tube([[s * x, y - 0.070 * H, zb + 0.012 * H], [s * x, y - 0.075 * H, zf * 0.55], [s * x * 0.985, y - 0.035 * H, zf * 0.93]], t * 0.9), tube([[s * x, W.r * 0.80, zb + 0.014 * H], [s * x, y, zb], [s * x, top - 0.02 * H, zb - 0.022 * H], [s * x, top, zb - 0.030 * H], [s * x, top + 0.002 * H, zb - 0.075 * H]], t, 40), bar([s * x, y - 0.012 * H, zf * 0.62], [s * x, 0.075 * H, zf * 0.66], t));
  L.push(bar([-x, y - 0.072 * H, zb + 0.03 * H], [x, y - 0.030 * H, zf * 0.55], t * 0.8), bar([x, y - 0.072 * H, zb + 0.03 * H], [-x, y - 0.030 * H, zf * 0.55], t * 0.8), bar([-x, W.r, W.z], [x, W.r, W.z], t)); g.add(mesh(L, frame));
  const box = (w, h, d, px, py, pz, rx = 0) => new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.42).rotateX(rx).translate(px, py, pz);
  g.add(mesh([box(x * 1.94, 0.026 * H, zf - zb - 0.004 * H, 0, y - 0.010 * H, (zf + zb) / 2 - 0.004 * H), box(x * 1.92, top - y - 0.035 * H, 0.016 * H, 0, (top + y) / 2 + 0.002 * H, zb - 0.014 * H, 0.10), ...[-1, 1].map((s) => box(0.007 * H, 0.060 * H, 0.150 * H, s * (x + 0.001 * H), y + 0.030 * H, 0.022 * H))], cloth));
  g.add(mesh([box(x * 1.36, 0.007 * H, 0.105 * H, 0, foot - 0.003 * H, zt + 0.022 * H, 0.06), ...[-1, 1].map((s) => new THREE.CylinderGeometry(t * 1.75, t * 1.75, 0.055 * H, 14).rotateX(Math.PI / 2).translate(s * x, top + 0.002 * H, zb - 0.080 * H))], rubber));
  const wheels = []; for (const s of [-1, 1]) {
    const w = new THREE.Group(), r = W.r, sp = [new THREE.TorusGeometry(r * 0.93, 0.0042 * H, 10, 64).rotateY(Math.PI / 2).translate(s * 0.022 * H, 0, 0), new THREE.CylinderGeometry(0.013 * H, 0.013 * H, 0.030 * H, 18).rotateZ(Math.PI / 2), new THREE.TorusGeometry(r * 0.945, 0.0035 * H, 8, 64).rotateY(Math.PI / 2)];
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 2 * Math.PI; sp.push(bar([s * (i % 2 ? 0.010 : -0.010) * H, 0, 0], [0, Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94], 0.0011 * H)); } for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * Math.PI; sp.push(bar([0, Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94], [s * 0.022 * H, Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93], 0.0016 * H)); }
    w.add(mesh(sp, steel), mesh([new THREE.TorusGeometry(r - 0.0065 * H, 0.0065 * H, 12, 72).rotateY(Math.PI / 2)], rubber)); w.position.set(s * W.x, r, W.z); g.add(w); wheels.push(w);
  }
  const small = []; for (const s of [-1, 1]) { const f = new THREE.Group(), w = new THREE.Group(), r = 0.034 * H; w.add(mesh([new THREE.TorusGeometry(r - 0.007 * H, 0.007 * H, 10, 36).rotateY(Math.PI / 2)], rubber), mesh([new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.008 * H, 24).rotateZ(Math.PI / 2)], steel)); f.add(mesh([bar([s * 0.011 * H, 0, 0], [s * 0.011 * H, 0.040 * H, 0.012 * H], 0.003 * H), bar([s * 0.012 * H, 0.040 * H, 0.012 * H], [0, 0.042 * H, 0.014 * H], 0.005 * H)], steel), w); f.position.set(s * x, r, zf * 0.66 - 0.014 * H); g.add(f); small.push([w, W.r / r]); }
  return { group: g, update(s, p) { const a = p.wheel.ph * W.roll; g.position.x = 0; for (const w of wheels) w.rotation.x = a; for (const [w, k] of small) w.rotation.x = a * k; } };
}
