// Oturak: insan "sit" dediğinde altına gelen tabure, sandalye, kütük ya da kaya. Kökü oturağın ortasındadır, üstü y = h.
// Kendi durumu yoktur; bütün rastlantı `seed`den gelir. Yerini ve yönünü film.js verir (bkz. planSeats).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from 'vithree';
import { noise } from './beast-form.js';

export const SEATS = ['stool', 'chair', 'log', 'rock'];

/** h: oturma yüksekliği, w: oturan kişinin kalça genişliği (birim). Döner: THREE.Group. */
export function createSeat(kind, { h = 0.6, w = 0.4, seed = 0, color = null, snow = false } = {}) {
  const g = new THREE.Group(), R = mulberry32((seed * 7919 + 13) >>> 0), rnd = (a, b) => a + (b - a) * R();
  const mat = (c, rough = 0.8, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0, envMapIntensity: 0.4, ...o });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.userData.noOutline = true; g.add(o); return o; };
  const leg = (m, a, b, r0, r1) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), o = add(new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 14), m, ...A.clone().lerp(B, 0.5).toArray()); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return o; };
  const r = Math.max(0.24, w * 0.72);
  if (kind === 'stool' || kind === 'chair') {
    const wood = mat(color ?? '#a9764a', 0.55), dark = mat(color ?? '#8a5c38', 0.6), t = 0.055, legs = [[-1, 1], [1, 1], [1, -1], [-1, -1]], chair = kind === 'chair';
    if (chair) add(new RoundedBoxGeometry(r * 2.05, t, r * 1.95, 3, 0.022), wood, 0, h - t / 2, 0);
    else { const pts = [[0, h - t], [r * 0.90, h - t], [r, h - t * 0.65], [r, h - t * 0.3], [r * 0.92, h], [r * 0.5, h - 0.012], [0, h - 0.016]].map(([x, y]) => new THREE.Vector2(x, y)); add(new THREE.LatheGeometry(pts, 48), wood); }
    const top = chair ? r * 0.86 : r * 0.62, bot = chair ? r * 0.94 : r * 0.95, at = (sx, sz, y) => { const k = y / h, q = bot + (top - bot) * k; return [sx * q, y, sz * q]; };
    for (const [sx, sz] of legs) leg(dark, at(sx, sz, 0), at(sx, sz, h - t * 0.7), 0.020, 0.030);
    for (let i = 0; i < 4; i++) { const a = legs[i], b = legs[(i + 1) % 4], y = h * (i % 2 ? 0.42 : 0.30); leg(dark, at(...a, y), at(...b, y), 0.014, 0.014); }
    if (chair) { // sırtlık: iki dikme ve üç yatay çıta, biraz geriye yatık
      const H = h * 0.98 + w * 0.75, z0 = -r * 0.88, back = (y) => z0 - (y - h) * 0.16;
      for (const s of [-1, 1]) leg(dark, [s * r * 0.90, h - t, z0], [s * r * 0.86, H, back(H)], 0.028, 0.020);
      for (const [k, th] of [[0.42, 0.075], [0.66, 0.075], [0.92, 0.12]]) { const y = h + (H - h) * k, o = add(new RoundedBoxGeometry(r * 1.76, th, 0.030, 3, 0.012), wood, 0, y, back(y)); o.rotation.x = -0.16; }
    }
  } else if (kind === 'log') { // yerde yatan kütük: kabuklu silindir, iki ucunda yıl halkaları
    const L = Math.max(1.25, w * 3.1), rad = h * 0.54, NA = 168, NL = 150, P = [], C = [], I = [], bark = new THREE.Color('#2e231a'), pale = new THREE.Color('#7d6a56'), moss = new THREE.Color('#5d6b2c'), se = seed * 3.7 + 20, white = new THREE.Color('#eef3f8'), c = new THREE.Color(), ph = Array.from({ length: 6 }, () => rnd(0, 6.28));
    for (let i = 0; i <= NL; i++) for (let j = 0; j <= NA; j++) {
      const x = (i / NL - 0.5) * L, a = (j / NA) * Math.PI * 2, ca = Math.cos(a) * rad, sa = Math.sin(a) * rad, n1 = noise(x * 5 + se, ca * 21 + se, sa * 21 + se), n2 = noise(x * 13 + se, ca * 46 + se, sa * 46 + se), crack = Math.abs(n1 * 0.72 + n2 * 0.28 - 0.5) * 5, ridge = Math.min(1, crack) * (0.75 + 0.5 * n2), k = 1 + 0.030 * Math.sin(a * 2 + ph[3]) + 0.025 * Math.sin(x * 3 + ph[4]) - 0.055 * (1 - Math.min(1, crack)) ** 1.5; // kabuk: boyuna uzun çatlaklar
      const y = rad + Math.cos(a) * rad * k, up = Math.cos(a); P.push(x, Math.min(y, h), Math.sin(a) * rad * k); c.copy(bark).lerp(pale, 0.10 + 0.72 * ridge); if (!snow) c.lerp(moss, 0.7 * THREE.MathUtils.smoothstep(up + 1.5 * (noise(x * 3 + se, ca * 7 + 9, sa * 7 + 9) - 0.5), 0.45, 0.95) * (0.6 + 0.4 * n2)); if (snow) c.lerp(white, THREE.MathUtils.smoothstep(up + 0.12 * Math.sin(x * 9 + ph[5]), 0.62, 0.85)); C.push(c.r, c.g, c.b);
      if (i < NL && j < NA) { const v = i * (NA + 1) + j; I.push(v, v + 1, v + NA + 1, v + 1, v + NA + 2, v + NA + 1); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.setIndex(I); geo.computeVertexNormals(); add(geo, mat('#ffffff', 0.95, { vertexColors: true, side: THREE.DoubleSide }));
    for (const s of [-1, 1]) for (let k = 5; k >= 0; k--) { const q = add(new THREE.CircleGeometry(rad * (0.93 - (5 - k) * 0.165), 40), mat(k % 2 ? '#d2ae7e' : '#b98d5c', 0.9), s * (L / 2 + 0.001 + (5 - k) * 0.0012), rad, 0); q.rotation.y = s * Math.PI / 2; }
    g.rotation.y = rnd(-0.12, 0.12);
  } else { // kaya: üstü düzleşmiş, köşeleri yumuşak taş
    const geo = new THREE.SphereGeometry(1, 150, 96), P = geo.attributes.position, C = [], ph = Array.from({ length: 9 }, () => rnd(0, 6.28)), a0 = new THREE.Color('#4d4c47'), b0 = new THREE.Color('#918d82'), moss = new THREE.Color('#5a6830'), se = seed * 2.3 + 20, white = new THREE.Color('#eef3f8'), c = new THREE.Color(), cut = Array.from({ length: 7 }, () => { const az = rnd(0, 6.28), el = rnd(-0.1, 0.7); return [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el), rnd(0.78, 0.92)]; });
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i); for (const [u, v, q, d] of cut) { const e = x * u + y * v + z * q - d; if (e > 0) { x -= u * e * 0.85; y -= v * e * 0.85; z -= q * e * 0.85; } }
      const n = 0.03 * Math.sin(x * 5 + ph[0]) * Math.sin(y * 6 + ph[1]) + 0.018 * Math.sin(z * 11 + ph[2] + x * 7), f1 = noise(x * 4 + se, y * 4 + se, z * 4 + se), f2 = noise(x * 13 + se, y * 13 + se, z * 13 + se), f3 = noise(x * 38 + se, y * 38 + se, z * 38 + se), k = 1 + n + 0.07 * (f1 - 0.5) + 0.028 * (f2 - 0.5) + 0.010 * (f3 - 0.5), up = y; y = h * 0.45 + y * k * h * 0.72; if (y > h * 0.93) y = h * 0.93 + (y - h * 0.93) * 0.30;
      P.setXYZ(i, x * k * r * 1.75, y, z * k * r * 1.35); c.copy(a0).lerp(b0, THREE.MathUtils.clamp(0.10 + 0.55 * f1 + 0.45 * f2 + 0.7 * (f3 - 0.5), 0, 1)); if (!snow) c.lerp(moss, 0.6 * THREE.MathUtils.smoothstep(f1 + 0.35 * f2 - 0.35 * up, 0.72, 0.95)); if (snow) c.lerp(white, THREE.MathUtils.smoothstep(up, 0.72, 0.9)); C.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.computeVertexNormals(); add(geo, mat('#ffffff', 0.92, { vertexColors: true }));
  }
  return g;
}
