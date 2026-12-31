// Çizgi karakterlerin eklemli uzuvları: iki kemikli ters kinematik (diz, dirsek, dizardı) ve eklemde pürüzsüz bükülen tek parça tüp.
// Hepsi saftır: çıktı yalnız verilen noktalara bağlıdır. Noktalar [x, y, z] dizileridir.
import * as THREE from 'three';

const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
export const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit3 = (a, or = [0, 1, 0]) => { const l = len3(a); return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : or; };

/** Uzuv boyunun bu oranından sonra kemikler hafifçe uzamaya başlar. Tam düzleşen uzvun eklemi, uçtaki en küçük oynamada yana fırlardı (karekök): diz ve dirsek bir karede 60 piksel atlıyordu. Yetişme sınırında uzama %1,5'tir. */
const SOFT = 0.96;
/**
 * İki kemikli ters kinematik: A kökünden B ucuna, boyları l1 ve l2 olan iki kemiğin eklemi. pole: eklemin baktığı yön (dirsek geriye, diz öne).
 * Uç, kemiklerin yetişemeyeceği kadar uzaksa kemikler o oranda uzar (çizgi film esnemesi): uç hep istenen yerdedir, basan ayak kaymaz.
 * Döner: { joint: [x, y, z], normal: bükülme düzleminin normali, flex: eklemin kırılması (0: düz), stretch: uzama oranı (1: yok) }.
 */
export function twoBone(A, B, l1, l2, pole) {
  const v = sub3(B, A), d = Math.max(1e-5, len3(v)), u = [v[0] / d, v[1] / d, v[2] / d], e = d / (l1 + l2), stretch = e > SOFT ? e / (1 - (1 - SOFT) * Math.exp((SOFT - e) / (1 - SOFT))) : 1, a = l1 * stretch, b = l2 * stretch;
  let q = add3(pole, u, -dot3(pole, u)); q = unit3(q, unit3(add3([0, 0, 1], u, -u[2]), [1, 0, 0]));
  const c = Math.min(a, Math.max(-a, (a * a - b * b + d * d) / (2 * d))), h = Math.sqrt(Math.max(0, a * a - c * c));
  const joint = [A[0] + u[0] * c + q[0] * h, A[1] + u[1] * c + q[1] * h, A[2] + u[2] * c + q[2] * h];
  return { joint, normal: unit3(cross3(u, q), [1, 0, 0]), flex: Math.PI - Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - d * d) / (2 * a * b)))), stretch };
}

const CAP = 4, BEND = 7, COL = 14; // uçtaki yarımkürenin, eklem yayının ve çevrenin bölüntüsü
/**
 * Bükülen uzuv: eklem noktalarından (en az iki) geçen, köşeleri yuvarlanmış, uçları yarımküre tek bir tüp. radii: her noktadaki yarıçap.
 * wide: kesitin düzlem normali yönündeki genişliği (kanat gibi yassı uzuvlar), thin: düzlemdeki kalınlığı.
 * Kontur kabuğu aynı geometriyi paylaşır, bu yüzden o da birlikte bükülür. bend(noktalar, normal): köşeleri yerinde yazar.
 */
export function bendyLimb(points, radii, material, { wide = 1, thin = 1, normal = [1, 0, 0], round = 0.42 } = {}) {
  const m = points.length, rings = 2 * CAP + 2 + (m - 2) * BEND, verts = rings * (COL + 1), P = new Float32Array(verts * 3), N = new Float32Array(verts * 3), UV = new Float32Array(verts * 2), idx = [];
  for (let r = 0; r < rings; r++) for (let c = 0; c <= COL; c++) { const i = r * (COL + 1) + c; UV[i * 2] = c / COL; UV[i * 2 + 1] = 1 - r / (rings - 1); if (r < rings - 1 && c < COL) idx.push(i, i + 1, i + COL + 1, i + 1, i + COL + 2, i + COL + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); geo.setIndex(idx);
  geo.boundingBox = new THREE.Box3(); geo.boundingSphere = new THREE.Sphere();
  const mesh = new THREE.Mesh(geo, material), rMax = Math.max(...radii) * Math.max(wide, thin, 1);
  /* Ağın geometrisi sabittir: köşeleri her karede yazılır. Onu durağan bir kopyayla değiştiren beceri (highPoly) uzvu dondururdu; tüp zaten pürüzsüzdür. */
  Object.defineProperty(mesh, 'geometry', { get: () => geo, set: () => {}, configurable: true });
  mesh.castShadow = true; mesh.frustumCulled = false;
  const ring = (r, C, T, n, rad, push = 0, slope = 0) => { // C: merkez, T: tüpün yönü, push: normalin T yönündeki payı (uç yarımküreleri)
    const b = cross3(T, n), q = Math.sqrt(Math.max(0, 1 - push * push));
    for (let c = 0; c <= COL; c++) {
      const a = (c / COL) * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a), i = (r * (COL + 1) + c) * 3; let l = 0;
      for (let k = 0; k < 3; k++) { P[i + k] = C[k] + (n[k] * x * wide + b[k] * y * thin) * rad; const v = (n[k] * x / wide + b[k] * y / thin) * q + T[k] * (push + slope); N[i + k] = v; l += v * v; }
      l = Math.sqrt(l) || 1; for (let k = 0; k < 3; k++) N[i + k] /= l;
    }
  };
  const bend = (pts, nrm) => {
    let r = 0; const D = [], L = [];
    for (let i = 0; i < m - 1; i++) { const v = sub3(pts[i + 1], pts[i]); L.push(Math.max(1e-6, len3(v))); D.push(unit3(v, i ? D[i - 1] : [0, -1, 0])); }
    const n0 = (T) => unit3(add3(nrm, T, -dot3(nrm, T)), [1, 0, 0]), end = Math.max(1, 0.75 * wide); // yassı uzvun ucu geniş bir yay çizer
    for (let k = 0; k <= CAP; k++) { const a = (Math.PI / 2) * (1 - k / CAP), T = D[0]; ring(r++, add3(pts[0], T, -Math.sin(a) * radii[0] * end), T, n0(T), Math.max(1e-4, Math.cos(a)) * radii[0], -Math.sin(a)); }
    for (let i = 1; i < m - 1; i++) {
      const s = round * Math.min(L[i - 1], L[i]), A = add3(pts[i], D[i - 1], -s), B = add3(pts[i], D[i], s), r0 = radii[i] + (radii[i - 1] - radii[i]) * (s / L[i - 1]), r1 = radii[i] + (radii[i + 1] - radii[i]) * (s / L[i]);
      for (let k = 0; k < BEND; k++) { const u = k / (BEND - 1), T = unit3(mix3(D[i - 1], D[i], u), D[i]), a = mix3(A, pts[i], u), b = mix3(pts[i], B, u); ring(r++, mix3(a, b, u), T, n0(T), (1 - u) * (1 - u) * r0 + 2 * u * (1 - u) * radii[i] + u * u * r1); }
    }
    for (let k = 0; k <= CAP; k++) { const a = (Math.PI / 2) * (k / CAP), T = D[m - 2]; ring(r++, add3(pts[m - 1], T, Math.sin(a) * radii[m - 1] * end), T, n0(T), Math.max(1e-4, Math.cos(a)) * radii[m - 1], Math.sin(a)); }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    geo.boundingBox.makeEmpty(); for (const p of pts) geo.boundingBox.expandByPoint(_p.set(p[0], p[1], p[2])); geo.boundingBox.expandByScalar(rMax); geo.boundingBox.getBoundingSphere(geo.boundingSphere);
  };
  mesh.userData.bend = bend; bend(points, normal);
  return mesh;
}
const _p = new THREE.Vector3();

/**
 * Bükülen gövde: ağın köşeleri iki uçtaki dönüşümlerin arasında harmanlanır. weight(x, y, z): köşenin (üst nesnenin uzayında) ikinci dönüşüme bağlılığı (0–1).
 * Döner: bend(M): M, ağın üst nesnesinin uzayında bir Matrix4 (ikinci ucun duruşa göre dönüşümü). Saf: her çağrı duruştaki köşelerden başlar.
 */
export function bendyBody(mesh, weight) {
  const g = mesh.geometry = mesh.geometry.clone(), P = g.attributes.position, N = g.attributes.normal, p0 = P.array.slice(), n0 = N.array.slice(), w = new Float32Array(P.count), v = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(), inv = new THREE.Matrix4(), M = new THREE.Matrix4(), R = new THREE.Matrix3();
  mesh.updateMatrix(); for (let i = 0; i < P.count; i++) { v.fromArray(p0, i * 3).applyMatrix4(mesh.matrix); w[i] = weight(v.x, v.y, v.z); }
  P.setUsage(THREE.DynamicDrawUsage); N.setUsage(THREE.DynamicDrawUsage); g.computeBoundingBox(); g.computeBoundingSphere();
  Object.defineProperty(mesh, 'geometry', { get: () => g, set: () => {}, configurable: true }); // bkz. bendyLimb
  return (rel) => {
    mesh.updateMatrix(); inv.copy(mesh.matrix).invert(); M.copy(inv).multiply(rel).multiply(mesh.matrix); R.getNormalMatrix(M);
    for (let i = 0; i < P.count; i++) {
      const k = w[i]; v.fromArray(p0, i * 3); n.fromArray(n0, i * 3);
      if (k > 0) { q.copy(v).applyMatrix4(M); v.lerp(q, k); q.copy(n).applyMatrix3(R).normalize(); n.lerp(q, k).normalize(); }
      v.toArray(P.array, i * 3); n.toArray(N.array, i * 3);
    }
    P.needsUpdate = N.needsUpdate = true;
  };
}

/**
 * Esneyen sırt: ağın her köşesi, üst nesnenin uzayındaki z'sine göre kayar. Döner: shift(disp): disp(z) → [yana, yukarı]. Saf: her çağrı duruştaki köşelerden başlar.
 */
export function flexSpine(mesh) {
  const g = mesh.geometry = mesh.geometry.clone(), P = g.attributes.position, p0 = P.array.slice(), v = new THREE.Vector3(), z = new Float32Array(P.count), inv = new THREE.Matrix3(), d = new THREE.Vector3();
  mesh.updateMatrix(); inv.setFromMatrix4(mesh.matrix).invert(); for (let i = 0; i < P.count; i++) z[i] = v.fromArray(p0, i * 3).applyMatrix4(mesh.matrix).z;
  P.setUsage(THREE.DynamicDrawUsage); g.computeBoundingBox(); g.computeBoundingSphere();
  Object.defineProperty(mesh, 'geometry', { get: () => g, set: () => {}, configurable: true }); // bkz. bendyLimb
  return (disp) => { for (let i = 0; i < P.count; i++) { const q = disp(z[i]); d.set(q[0], q[1], 0).applyMatrix3(inv); P.array[i * 3] = p0[i * 3] + d.x; P.array[i * 3 + 1] = p0[i * 3 + 1] + d.y; P.array[i * 3 + 2] = p0[i * 3 + 2] + d.z; } P.needsUpdate = true; };
}
