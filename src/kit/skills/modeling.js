// Beceriler: modelleme (yumuşak birleşen biçimlerden ağ), high poly (Loop alt bölme), instancing (saçma) ve hazır 3B model.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceNets, smin, smax, ell, cone, rbox } from '../person-sdf.js';
import { mulberry32 } from '../../core/anim.js';
import { perlin3 } from './noise.js';

const SHAPES = {
  sphere: (p) => { const r = [].concat(p.r ?? 0.5), [a, b = a, c = a] = r; return (x, y, z) => ell(x, y, z, a, b, c); },
  box: (p) => { const [a, b, c] = p.size ?? [1, 1, 1], r = p.round ?? 0.04; return (x, y, z) => rbox(x, y, z, a / 2, b / 2, c / 2, Math.min(r, a / 2, b / 2, c / 2)); },
  capsule: (p) => { const a = p.from ?? [0, 0, 0], b = p.to ?? [0, 1, 0], [r0, r1 = r0] = [].concat(p.r ?? 0.2); return (x, y, z) => cone(x, y, z, a, b, r0, r1); },
  torus: (p) => { const [R, r] = p.r ?? [0.5, 0.15]; return (x, y, z) => Math.hypot(Math.hypot(x, z) - R, y) - r; },
};
export const MODEL_SHAPES = Object.keys(SHAPES);

/** Parça listesinden uzaklık alanı: [{ shape, at, turn: [x,y,z] derece, blend, op: 'add' | 'cut' | 'keep', noise: [boy, güç] }, …]. */
export function modelField(parts) {
  if (!Array.isArray(parts) || !parts.length) throw new Error('model: "parts" must be a list with at least one shape');
  const fs = parts.map((p, i) => {
    if (!SHAPES[p.shape]) throw new Error(`model: parts[${i}]: unknown shape "${p.shape}" (allowed: ${MODEL_SHAPES.join(', ')})`);
    const f = SHAPES[p.shape](p), [ax, ay, az] = p.at ?? [0, 0, 0], D = Math.PI / 180, m = p.turn && new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...p.turn.map((v) => v * D))).invert().elements;
    return { f: m ? (x, y, z) => { x -= ax; y -= ay; z -= az; return f(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z); } : (x, y, z) => f(x - ax, y - ay, z - az), k: Math.max(1e-4, p.blend ?? 0.08), op: p.op ?? 'add', n: p.noise };
  });
  return (x, y, z) => { let d = 1e3; for (const s of fs) { let e = s.f(x, y, z); if (s.n) e += perlin3(x / s.n[0], y / s.n[0], z / s.n[0]) * s.n[1]; d = s.op === 'cut' ? smax(d, -e, s.k) : s.op === 'keep' ? smax(d, e, s.k) : d > 500 ? e : smin(d, e, s.k); } return d; };
}
/** Alan → geometri. cell: ayrıntı (metre); büyüdükçe az üçgenli, yontulmuş bir biçim çıkar. */
export function modelGeometry(parts, { cell = 0.03, box = [-1.2, -0.2, -1.2, 1.2, 2.2, 1.2] } = {}) {
  const f = typeof parts === 'function' ? parts : modelField(parts), m = surfaceNets(f, box, cell), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); return g;
}

/** High poly: Loop alt bölme. Her tur üçgenleri dörde böler ve yüzeyi yumuşatır; smooth: false yalnız böler (kenarlar korunur). */
export function highPoly(geometry, { levels = 2, smooth = true, displace = null } = {}) {
  let g = geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g = mergeVertices(g, 1e-4); let P = Array.from(g.attributes.position.array), I = Array.from(g.index.array);
  for (let l = 0; l < Math.min(6, levels); l++) {
    const E = new Map(), n = P.length / 3, key = (a, b) => (a < b ? a * n + b : b * n + a), near = Array.from({ length: n }, () => new Set()), rim = new Map();
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], c = I[t + (e + 2) % 3], k = key(a, b); near[a].add(b); near[b].add(a); if (E.has(k)) E.get(k).o.push(c); else E.set(k, { a, b, o: [c] }); }
    for (const e of E.values()) if (e.o.length !== 2) for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) { if (!rim.has(p)) rim.set(p, []); rim.get(p).push(q); }
    const Q = new Array(P.length);
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) {
      const p = P[v * 3 + c], r = rim.get(v);
      if (!smooth) { Q[v * 3 + c] = p; continue; }
      if (r) { Q[v * 3 + c] = r.length === 2 ? 0.75 * p + 0.125 * (P[r[0] * 3 + c] + P[r[1] * 3 + c]) : p; continue; }
      const m = near[v].size, w = m === 3 ? 3 / 16 : 3 / (8 * m); let s = 0; for (const u of near[v]) s += P[u * 3 + c]; Q[v * 3 + c] = p * (1 - m * w) + s * w;
    }
    let at = n; for (const e of E.values()) { e.i = at++; for (let c = 0; c < 3; c++) { const m = P[e.a * 3 + c] + P[e.b * 3 + c]; Q.push(smooth && e.o.length === 2 ? 0.375 * m + 0.125 * (P[e.o[0] * 3 + c] + P[e.o[1] * 3 + c]) : m / 2); } }
    const J = []; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]], x = E.get(key(a, b)).i, y = E.get(key(b, c)).i, z = E.get(key(c, a)).i; J.push(a, x, z, x, b, y, z, y, c, x, y, z); }
    P = Q; I = J;
  }
  g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  if (displace) { const { size = 0.4, amount = 0.05 } = displace, p = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < p.count; i++) { const d = perlin3(p.getX(i) / size, p.getY(i) / size, p.getZ(i) / size) * amount; p.setXYZ(i, p.getX(i) + N.getX(i) * d, p.getY(i) + N.getY(i) * d, p.getZ(i) + N.getZ(i) * d); } g.computeVertexNormals(); }
  return g;
}

/** Instancing: tek çizimde binlerce kopya. place(i, rnd) → { at, turn, scale, color } ya da null (o kopya atlanır). */
export function scatter(geometry, material, { count = 1000, seed = 1, area = [40, 40], place = null, shadows = true } = {}) {
  const R = mulberry32(seed), list = [];
  for (let i = 0; i < count; i++) { const q = place ? place(i, R) : { at: [(R() - 0.5) * area[0], 0, (R() - 0.5) * area[1]], turn: R() * 6.283, scale: 0.7 + R() * 0.6 }; if (q) list.push(q); }
  const mesh = new THREE.InstancedMesh(geometry, material, list.length), O = new THREE.Object3D();
  list.forEach((q, i) => { O.position.set(...q.at); O.rotation.set(0, q.turn ?? 0, 0); Array.isArray(q.scale) ? O.scale.set(...q.scale) : O.scale.setScalar(q.scale ?? 1); O.updateMatrix(); mesh.setMatrixAt(i, O.matrix); if (q.color) mesh.setColorAt(i, new THREE.Color(q.color)); });
  mesh.castShadow = mesh.receiveShadow = shadows; mesh.frustumCulled = false; mesh.userData.list = list; return mesh;
}
