// İnsan oyuncunun üstündekiler: şapka, gözlük, atkı, sırt çantası, papyon, fiyonk, kulaklık, düğme ve kemer.
// Baştakiler baş biriminde kurulur (person-head.js), gövdedekiler duruş uzayında yontulup göğse bağlanır.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, ss, smin, smax, ell, cone, rbox, surfaceNets, joinMeshes, bindMesh, norm, add, sub, cross, dot, grad } from './person-sdf.js';
import { B, toGeometry } from './person-body.js';
import { clothMaterial, plainMaterial } from './person-mat.js';

const flat = (M, u = 1) => { const n = M.ao.length; M.aC = new Float32Array(n * 4); for (let v = 0; v < n; v++) { M.aC[v * 4] = Math.atan2(M.pos[v * 3], M.pos[v * 3 + 2]) * 0.12 * u; M.aC[v * 4 + 1] = M.pos[v * 3 + 1]; M.aC[v * 4 + 2] = 0.3; } return M; };

/** Şapka. add(geometri, malzeme): yüz grubuna ekler (baş birimi). Döner: saçın sıkışacağı yükseklik ya da null. */
export const HAT_LINE = { beanie: 0.13, cap: 0.15, top: 0.26, crown: null, party: null };
export function buildHat(kind, F, scalpAt, { color, accent }, addTo) {
  const g = new THREE.Group();
  const dome = (off, line, el1 = Math.PI / 2, extra = () => 0) => { // kafayı saran kubbe
    const NA = 72, NR = 26, P = [], C = [], A = [], N = [], I = [];
    for (let j = 0; j <= NR; j++) for (let i = 0; i < NA; i++) { const a = (i / NA) * 2 * Math.PI, y0 = line(a), e0 = Math.asin(clamp((y0 - 0.118) / 0.40, -0.95, 0.95)), el = lerp(e0, el1, j / NR), s = scalpAt(a > Math.PI ? a - 2 * Math.PI : a, el), n = norm([s[0], s[1] - 0.118, s[2] + 0.045]), o = off + extra(j / NR, a), p = add(s, n, o); P.push(...p); N.push(...n); C.push(a * 0.42, s[1] + 0.35 * j / NR, 0.35, 0); A.push(1); }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const k = (i + 1) % NA, a = j * NA + i, b = j * NA + k; I.push(a, b, a + NA, b, b + NA, a + NA); }
    return { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A), aC: new Float32Array(C) };
  };
  const mesh = (M, m) => { const o = new THREE.Mesh(M.isBufferGeometry ? M : toGeometry(M), m); g.add(o); return o; };
  const vn = (M) => { const geo = toGeometry(M); geo.computeVertexNormals(); return geo; };
  if (kind === 'beanie') {
    const line = (a) => 0.045 + 0.175 * (0.5 + 0.5 * Math.cos(a)), m = clothMaterial({ color, color2: color, fabric: 'knit', unit: 1.15, side: THREE.DoubleSide });
    mesh(vn(dome(0.050, line, Math.PI / 2, (t) => 0.03 * Math.sin(Math.PI * t) + 0.055 * ss(0.6, 1, t))), m);
    const f = (NA, NR) => { const P = [], N = [], C = [], I = [], A = []; for (let i = 0; i <= NA; i++) for (let j = 0; j < NR; j++) { const a = (i / NA) * 2 * Math.PI, y0 = line(a), u = (j / NR) * 2 * Math.PI, yy = y0 + 0.055 + 0.070 * Math.sin(u), s = scalpAt(a > Math.PI ? a - 2 * Math.PI : a, Math.asin(clamp((yy - 0.118) / 0.40, -0.95, 0.95))), n = norm([s[0], (s[1] - 0.118) * 0.5, s[2] + 0.045]), p = add(s, n, 0.052 + 0.024 * Math.cos(u)); P.push(p[0], yy, p[2]); N.push(0, 1, 0); C.push(a * 0.42, yy, 0.1, 1); A.push(Math.cos(u) > -0.3 ? 1 : 0.4); } for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) { const k = (j + 1) % NR, a = i * NR + j, b = (i + 1) * NR + j, c = i * NR + k, d = (i + 1) * NR + k; I.push(a, b, c, b, d, c); } return { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A), aC: new Float32Array(C) }; };
    mesh(vn(f(96, 16)), m);
    const pom = flat(surfaceNets((x, y, z) => { const r = Math.hypot(x, y, z) || 1e-6, a = Math.atan2(x, z), b = Math.asin(clamp(y / r, -1, 1)); return r - 0.115 - 0.012 * Math.sin(a * 11 + b * 5) * Math.cos(b * 12 + a * 3); }, [-0.15, -0.15, -0.15, 0.15, 0.15, 0.15], 0.011));
    mesh(pom, clothMaterial({ color: accent, fabric: 'fleece', unit: 0.9 })).position.set(0, 0.118 + 0.375 + 0.205, -0.06);
  } else if (kind === 'cap') {
    const line = (a) => 0.075 + 0.16 * (0.5 + 0.5 * Math.cos(a)), m = clothMaterial({ color, color2: accent, fabric: 'cotton', unit: 1, side: THREE.DoubleSide });
    mesh(vn(dome(0.045, line, Math.PI / 2, (t, a) => 0.022 * Math.sin(Math.PI * t) - 0.0035 * Math.exp(-((Math.sin(a * 3) / 0.06) ** 2)))), m);
    const y0 = line(0) + 0.032, V = flat(surfaceNets((x, y, z) => { const zz = z - 0.30, k = Math.hypot(x / 0.30, Math.max(0, zz) / 0.30), top = y0 - (0.44 + 1.0 * Math.max(0, zz)) * x * x - 0.26 * Math.max(0, z - 0.34) /* siperliğin kökü kubbenin kenarını izler (aralarından alın görünmesin), öne doğru kıvrılır */; return smax(smax(Math.abs(y - top) - 0.0085 - 0.009 * clamp((0.315 - z) / 0.04, 0, 1), (k - 1) * 0.29, 0.012), 0.25 - z, 0.01); }, [-0.34, y0 - 0.2, 0.19, 0.34, y0 + 0.06, 0.66], 0.011));
    mesh(V, m); const b = mesh(new THREE.SphereGeometry(0.018, 14, 10), plainMaterial(color)); b.position.set(0, 0.118 + 0.375 + 0.048, -0.045);
  } else if (kind === 'top') {
    const m = plainMaterial(color, { roughness: 0.42 }), b = plainMaterial(accent, { roughness: 0.6 }), L = (p) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 56);
    for (const [o, mm] of [[L([[0, 0.52], [0.36, 0.52], [0.372, 0.505], [0.345, 0.05], [0.36, 0.028], [0.52, 0.040], [0.565, 0.060], [0.570, 0.048], [0.52, 0.018], [0.33, 0.004]]), m], [L([[0.348, 0.045], [0.362, 0.05], [0.366, 0.13], [0.353, 0.135]]), b]]) { const q = mesh(o, mm); mm.side = THREE.DoubleSide; q.position.set(0, 0.27, -0.055); q.rotation.x = -0.10; q.scale.z = 1.08; }
  } else if (kind === 'crown') {
    const m = plainMaterial(color ?? '#e8b838', { metalness: 1, roughness: 0.28, side: THREE.DoubleSide, envMapIntensity: 1 }), NA = 120, P = [], I = [], r = 0.31;
    for (let i = 0; i <= NA; i++) { const a = (i / NA) * 2 * Math.PI, h = 0.09 + 0.10 * Math.pow(Math.abs(Math.cos(a * 3.5)), 1.6); for (const [q, y] of [[r, 0], [r + 0.012, 0.012], [r + 0.02, h], [r + 0.006, h], [r - 0.006, 0]]) P.push(Math.sin(a) * q, y, Math.cos(a) * q * 1.08); if (i < NA) for (let j = 0; j < 4; j++) { const k = i * 5 + j; I.push(k, k + 5, k + 1, k + 5, k + 6, k + 1); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeVertexNormals(); const c = mesh(geo, m); c.position.set(0, 0.345, -0.045); c.rotation.x = -0.08;
    for (let i = 0; i < 7; i++) { const a = (i / 3.5) * Math.PI, s = mesh(new THREE.SphereGeometry(0.022, 14, 10), m); s.position.set(Math.sin(a) * (r + 0.015), 0.345 + 0.205 + 0.03 * Math.cos(a), -0.045 + Math.cos(a) * (r + 0.015) * 1.08); }
  } else if (kind === 'party') {
    const m = clothMaterial({ color, color2: accent, stripes: 7, unit: 1 }), n = 48, geo = new THREE.ConeGeometry(0.21, 0.50, n, 12, true), cnt = geo.attributes.position.count, a = new Float32Array(cnt * 4), ao = new Float32Array(cnt).fill(1); m.side = THREE.DoubleSide;
    for (let i = 0; i < cnt; i++) { const y = geo.attributes.position.getY(i), x = geo.attributes.position.getX(i), z = geo.attributes.position.getZ(i); a[i * 4] = Math.atan2(x, z) * 0.1; a[i * 4 + 1] = y + Math.atan2(x, z) / (2 * Math.PI) / 7; }
    geo.setAttribute('aC', new THREE.BufferAttribute(a, 4)); geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); geo.setAttribute('aRest', geo.attributes.position.clone()); const c = mesh(geo, m); c.position.set(0.03, 0.69, -0.02); c.rotation.z = -0.10;
    const p = mesh(new THREE.SphereGeometry(0.05, 18, 12), plainMaterial(accent, { roughness: 0.9 })); p.position.set(0.055, 0.945, -0.02);
  }
  addTo(g); return g;
}

/** Aynı malzemeyi paylaşan duran parçalar tek ağda birleşir (gözlüğün beş borusu gibi). */
function mergeSame(g) {
  const by = new Map(); for (const m of g.children) by.set(m.material, [...(by.get(m.material) ?? []), m]);
  for (const [mat, l] of by) if (l.length > 1) { const geo = mergeGeometries(l.map((m) => { m.updateMatrix(); return m.geometry.applyMatrix4(m.matrix); })); g.remove(...l); for (const m of l) m.geometry.dispose(); g.add(new THREE.Mesh(geo, mat)); }
}
/** Baştaki aksesuarlar: gözlük, fiyonk, kulaklık. */
export function buildHeadWear(list, F, scalpAt, field, { accent, hatY, lift = 0 }, addTo) {
  const g = new THREE.Group(), mesh = (geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  if (list.includes('glasses')) {
    const m = plainMaterial('#2a211d', { roughness: 0.3 }), r = F.eyeW * 1.22, x = F.eyeX + 0.006, z = F.eyeZ + F.eyeR + 0.052, y = F.eyeY - 0.006, tube = (pts, rad) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, rad, 8), m);
    for (const s of [1, -1]) {
      const pts = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a), k = 1 / Math.pow(Math.abs(c) ** 2.6 + Math.abs(sn) ** 2.6, 1 / 2.6); pts.push(new THREE.Vector3(s * (x + c * r * 1.10 * k), y + sn * r * 0.90 * k, z - 0.55 * Math.max(0, x + c * r * 1.1 * k - 0.10) ** 2 * 3.2)); }
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.0085, 8, true), m);
      const ox = x + r * 1.10, oz = z - 0.55 * (ox - 0.10) ** 2 * 3.2; tube([[s * ox, y + 0.022, oz], [s * (ox + 0.045), y + 0.024, oz - 0.05], [s * 0.362, y + 0.020, 0.04], [s * 0.372, y + 0.008, -0.06], [s * 0.352, y - 0.06, -0.125]], 0.0075);
    }
    tube([[-(x - r * 1.08), y + 0.016, z - 0.002], [0, y + 0.034, z + 0.010], [x - r * 1.08, y + 0.016, z - 0.002]], 0.0075);
  }
  if (list.includes('bow')) {
    const f = (x, y, z) => { const ax = Math.abs(x), k = ax / 0.13; let d = smax(ell(ax - 0.082, y, z, 0.088, 0.034 + 0.040 * k, 0.034), -ell(ax - 0.105, y, z, 0.055, 0.018 + 0.026 * k, 0.05), 0.01); d = smin(d, ell(x, y, z, 0.030, 0.032, 0.034), 0.010); return smin(d, cone(ax, y, z, [0.012, -0.01, -0.004], [0.070, -0.125, -0.006], 0.012, 0.026) + 0.6 * Math.max(0, Math.abs(z) - 0.008), 0.01); };
    const o = mesh(toGeometry(flat(surfaceNets(f, [-0.2, -0.17, -0.06, 0.2, 0.1, 0.06], 0.0085))), clothMaterial({ color: accent, unit: 1 })), az = 0.75, p = scalpAt(az, 0.72), n = norm([p[0], p[1] - 0.118, p[2]]); o.position.set(...add(p, n, (hatY != null ? 0.09 : 0.105) + lift)); o.rotation.set(-0.15, 0.55, -0.62);
  }
  if (list.includes('headphones')) {
    const m = plainMaterial('#2b2d33', { roughness: 0.4 }), a = plainMaterial(accent, { roughness: 0.45 }), pts = []; for (let i = 0; i <= 24; i++) { const t = (i / 24) * Math.PI; pts.push(new THREE.Vector3(Math.cos(t) * 0.425, 0.02 + Math.sin(t) * 0.56, -0.05)); }
    const b = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.020, 10), m); b.scale.z = 1;
    for (const s of [1, -1]) for (const [r, h, x, mm] of [[0.105, 0.055, 0.392, m], [0.082, 0.05, 0.422, a]]) { const c = mesh(new THREE.CylinderGeometry(r, r * 1.02, h, 32), mm); c.rotation.z = Math.PI / 2; c.position.set(s * x, F.eyeY - 0.045, -0.055); }
  }
  if (g.children.length) { mergeSame(g); addTo(g); }
  return g;
}

/** Yüzeyin üstünden geçen yassı kayış. key: yol noktaları, w ve t: yarı en ve yarı kalınlık (H oranı). */
function strapAlong(key, field, H, w, t) {
  const cv = new THREE.CatmullRomCurve3(key.map((p) => new THREE.Vector3(...p))), NS = 46, P = [], N = [], I = [], g = [0, 0, 0], pts = [];
  for (let i = 0; i <= NS; i++) { let p = cv.getPoint(i / NS).toArray(); for (let q = 0; q < 8; q++) { const d = field(p[0], p[1], p[2]) - (t + 0.0005) * H; grad(field, p[0], p[1], p[2], 0.004 * H, g); p = add(p, g, -d * 0.9); } grad(field, p[0], p[1], p[2], 0.012 * H, g); pts.push([p, [...g]]); }
  pts.forEach(([p, n], i) => { const tg = norm(sub(pts[Math.min(NS, i + 1)][0], pts[Math.max(0, i - 1)][0])), nn = norm(add(n, tg, -dot(n, tg))), x = cross(tg, nn); for (const [a, b] of [[-1, 0.2], [-0.8, 1], [0.8, 1], [1, 0.2], [1, -0.9], [-1, -0.9]]) { P.push(...add(add(p, x, a * w * H), nn, b * t * H)); N.push(...norm(add([x[0] * a * 0.5, x[1] * a * 0.5, x[2] * a * 0.5], nn, b))); } if (i < NS) for (let c = 0; c < 6; c++) { const a = i * 6 + c, b = i * 6 + ((c + 1) % 6); I.push(a, a + 6, b, b, a + 6, b + 6); } });
  return { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(P.length / 3).fill(1) };
}
const spine = (D) => (x, y) => { const s1 = ss(D.hipY + 0.01 * D.H, D.wY, y), s2 = ss(lerp(D.hipY, D.wY, 0.8), lerp(D.wY, D.cY, 0.75), y); return [[B.P, 1 - s1], [B.S, s1 * (1 - s2)], [B.C, s1 * s2]]; }; // gövde ağırlıkları (kolsuz)
export const APRONS = ['bib', 'waist'];
/**
 * Önlüğün gövdeye yapışan parçaları: göğüslük, boyun askısı, bel bağı ve arkadaki fiyonk. field: üst giysinin alanı. Belden aşağısı createSkirt'in ön dilimidir (person.js).
 * Döner: { M (bağlı ağ, aC'li), y: belin yüksekliği (H oranı) }.
 */
export function buildApron(style, D, field, neckR, torso = field) { // torso: kolsuz gövde alanı (bel bağı duruştaki kola çarpmasın)
  const H = D.H, yW = D.wY - 0.012 * H, parts = [], front = (x, y, off) => { let z = 0.3 * H; for (let i = 0; i < 40; i++) { const d = field(x, y, z) - off; z -= d * 0.9; if (Math.abs(d) < 1e-5) break; } return z; };
  if (style === 'bib') {
    const yT = D.cY + 0.050 * H, NX = 18, NY = 22, P = [], N = [], I = [], A = [], Z = [], hw = (t) => lerp(D.ww * 0.98, 0.050 * H, ss(0, 0.9, t)) ;
    for (let j = 0; j <= NY; j++) { const t = j / NY, y = lerp(yW, yT, t), row = []; for (let i = 0; i <= NX; i++) { const x = (i / NX * 2 - 1) * hw(t); row.push(front(x, y, 0.0080 * H)); } Z.push(row); }
    for (let q = 0; q < 14; q++) for (let j = 1; j < NY; j++) for (let i = 0; i <= NX; i++) Z[j][i] = Math.max(Z[j][i], 0.5 * (Z[j - 1][i] + Z[j + 1][i])); // kumaş çukuru izlemez, gerilir
    for (const s of [1, -1]) for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const t = j / NY, x = (i / NX * 2 - 1) * hw(t), a = Math.max(0, i - 1), b = Math.min(NX, i + 1), dx = (Z[j][b] - Z[j][a]) / ((b - a) / NX * 2 * hw(t)); P.push(x, lerp(yW, yT, t), Z[j][i] + (s > 0 ? 0 : -0.0040 * H)); N.push(...norm([-dx * s, 0, s])); A.push(s > 0 ? 1 : 0.5); }
    const row = NX + 1, half = row * (NY + 1); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * row + i, b = a + half; I.push(a, a + 1, a + row, a + 1, a + row + 1, a + row, b, b + row, b + 1, b + 1, b + row, b + row + 1); }
    for (let j = 0; j < NY; j++) for (const [i, fl] of [[0, 0], [NX, 1]]) { const a = j * row + i, b = a + row, c = a + half, d = b + half; if (fl) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); }
    for (let i = 0; i < NX; i++) { const a = NY * row + i; I.push(a, a + 1, a + half, a + 1, a + half + 1, a + half); }
    parts.push({ pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A) });
    const nk = neckR + 0.012 * H; for (const s of [1, -1]) parts.push(strapAlong([[s * 0.044 * H, yT - 0.012 * H, D.cd + 0.01 * H], [s * 0.050 * H, D.shY + 0.030 * H, 0.030 * H], [s * 0.046 * H, D.shY + 0.050 * H, -0.010 * H], [s * nk * 0.75, D.shY + 0.045 * H, -0.040 * H], [0, D.shY + 0.030 * H, -0.052 * H]], field, H, 0.0068, 0.0022));
  }
  { // bel bağı: gövdeyi saran bant
    const NA = 72, P = [], N = [], I = [], A = []; for (let i = 0; i <= NA; i++) { const a = (i / NA) * 2 * Math.PI, sx = Math.sin(a), cz = Math.cos(a), at = (y) => { let r = 0.3 * H; for (let q = 0; q < 40; q++) { const d = torso(sx * r, y, cz * r) - 0.0065 * H; r -= d; if (Math.abs(d) < 1e-5) break; } return r; }, r0 = Math.max(at(yW - 0.008 * H), at(yW), at(yW + 0.008 * H)) + (cz > 0 && style === 'bib' ? 0.0045 * H * ss(0.2, 0.6, cz) : 0); for (const [dy, o] of [[-0.0085, -0.004], [-0.0085, 0], [0, 0.0016], [0.0085, 0], [0.0085, -0.004]]) { const r = r0 + o * H; P.push(sx * r, yW + dy * H, cz * r); N.push(...norm([sx, dy * 40, cz])); A.push(1); } if (i < NA) for (let j = 0; j < 4; j++) { const b = i * 5 + j; I.push(b, b + 5, b + 1, b + 1, b + 5, b + 6); } }
    parts.push({ pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A) });
  }
  { // arkadaki fiyonk
    let z0 = -0.3 * H; for (let i = 0; i < 40; i++) { const d = field(0, yW, z0) - 0.012 * H; z0 += d * 0.9; if (Math.abs(d) < 1e-5) break; }
    const f = (x, y, z) => { const ax = Math.abs(x), Y = y - yW, Z = z - z0; let d = smax(ell(ax - 0.024 * H, Y - 0.002 * H, Z, 0.026 * H, 0.0105 * H, 0.0075 * H), -ell(ax - 0.029 * H, Y - 0.002 * H, Z, 0.016 * H, 0.0055 * H, 0.02 * H), 0.002 * H); d = smin(d, ell(x, Y, Z, 0.008 * H, 0.0085 * H, 0.0085 * H), 0.003 * H); return smin(d, smax(cone(ax, Y, 0, [0.004 * H, -0.004 * H, 0], [0.018 * H, -0.075 * H, 0], 0.0045 * H, 0.0085 * H), Math.abs(Z + 0.2 * Math.min(0, Y) * 0) - 0.0022 * H, 0.002 * H), 0.002 * H); };
    parts.push(surfaceNets(f, [-0.06 * H, yW - 0.095 * H, z0 - 0.02 * H, 0.06 * H, yW + 0.03 * H, z0 + 0.02 * H], 0.0030 * H, { ao: 0.006 * H }));
  }
  return { M: bindMesh(flat(joinMeshes(parts)), spine(D)), y: yW / H };
}
/** Üniformanın apoletleri (kumaş) ve göğsündeki rozet (metal). Döner: [{ M, mat }]. */
export function buildUniform(D, field, { color, badge = true, unit }) {
  const H = D.H, out = [], f = (x, y, z) => { const ax = Math.abs(x), F = field(x, y, z); return smax(smax(Math.abs(F) - 0.0046 * H, Math.max(Math.abs(ax - D.shX * 0.86) - 0.024 * H, Math.abs(z + 0.004 * H) - 0.0125 * H), 0.0022 * H), D.shY - 0.004 * H - y, 0.002 * H); }, e = D.shX + 0.02 * H;
  const M = flat(surfaceNets(f, [-e, D.shY - 0.01 * H, -0.03 * H, e, D.shY + 0.09 * H, 0.03 * H], 0.0030 * H)); bindMesh(M, (x) => [[x >= 0 ? B.cL : B.cR, 0.85 * ss(0.02 * H, D.sh[0], Math.abs(x))], [B.C, 1 - 0.85 * ss(0.02 * H, D.sh[0], Math.abs(x))]]); out.push({ M, mat: (pose) => clothMaterial({ color, fabric: 'cotton', unit, pose }) });
  if (badge) {
    const cx = 0.041 * H, cy = D.cY + 0.046 * H, g = [0, 0, 0]; let z = 0.3 * H; for (let i = 0; i < 40; i++) { const d = field(cx, cy, z); z -= d * 0.9; if (Math.abs(d) < 1e-5) break; } grad(field, cx, cy, z, 0.006 * H, g); const c = add([cx, cy, z], g, 0.0015 * H), n = [...g], X = norm(cross([0, 1, 0], n)), Y = cross(n, X);
    const bf = (x, y, zz) => { const d = [x - c[0], y - c[1], zz - c[2]], u = dot(d, X) / H, v = dot(d, Y) / H, h = dot(d, n), a = Math.atan2(u, v), r = Math.hypot(u, v); return smax(r * H - (0.0088 + 0.0016 * Math.cos(a * 6)) * H, Math.abs(h) - (0.0014 + 0.0016 * ss(0.0055, 0.0040, r)) * H, 0.0012 * H); };
    out.push({ M: bindMesh(surfaceNets(bf, [c[0] - 0.014 * H, c[1] - 0.014 * H, c[2] - 0.014 * H, c[0] + 0.014 * H, c[1] + 0.014 * H, c[2] + 0.014 * H], 0.0011 * H), () => [[B.C, 1]]), plain: ['#d9b04a', { roughness: 0.3, metalness: 0.9, envMapIntensity: 1 }] });
  }
  return out;
}
/** Başa geçirilmiş başlık (baş birimi): başı ve enseyi saran kabuk, yüzün çevresinde kalın bir kenar; altı yakanın içine girer. */
export function buildHood(F, mat, addTo, { loose = 0 } = {}) {
  const g = new THREE.Group(), o = 0.075 + loose, W = F.skullW + o, base = (x, y, z) => { let d = ell(x, y - 0.110, z + 0.070, W, F.skullH + o + 0.012, F.skullD + o * 0.95); d = smin(d, ell(x, y - 0.20, z + 0.34, 0.20, 0.25, 0.22), 0.16); return smin(d, cone(x, y, z, [0, -0.12, -0.075], [0, -0.64, -0.060], W * 0.90, F.neckR + 0.115), 0.12); };
  const cut = (x, y, z) => { const zz = z - 0.155 + 0.10 * ss(0.15, 0.55, y) - 0.05 * ss(-0.30, -0.55, y), q = Math.hypot(x / 0.345, (y + 0.045) / (y > -0.045 ? 0.465 : 0.445)); return Math.max((q - 1) * 0.30, -zz * 0.9); }; // yüz açıklığı
  const f = (x, y, z) => { const b = base(x, y, z), c = cut(x, y, z), wr = 0.006 * Math.sin(y * 21 + 3 * Math.abs(x)) * ss(0.05, -0.35, y); let d = smax(Math.abs(b + wr + 0.012) - 0.0135, -c, 0.012); d = smin(d, Math.hypot(b + 0.010, c) - 0.0235, 0.016); return smax(d, -0.76 - y, 0.01); };
  const M = flat(surfaceNets(f, [-0.60, -0.80, -0.76, 0.60, 0.68, 0.56], 0.0155, { ao: 0.06 }), 3), m = new THREE.Mesh(toGeometry(M), mat); mat.side = THREE.DoubleSide; g.add(m); addTo(g); return g;
}

/**
 * Gövdedekiler (duruş uzayı): scarf, bowtie, backpack. field: üst giysinin alanı. Döner: [{ M, mat, tail? }] (M bağlanmış ağ).
 */
export function buildBodyWear(list, D, field, neckR, { accent, accentPattern, second, chin = null }) {
  const H = D.H, out = [], u = H / 2.2, nr = neckR, front = (x, y, off) => { let z = 0.3 * H; for (let i = 0; i < 40; i++) { const d = field(x, y, z) - off; z -= d * 0.9; if (Math.abs(d) < 1e-5) break; } return z; }, chest = () => [[B.C, 1]];
  if (list.includes('scarf')) {
    const nb = D.neckY, drop = chin ? Math.max(0, nb + 0.046 * H - 0.3 * (nr + 0.034 * H) - (chin - 0.020 * H)) : 0, f = (x, y, z) => { const a = Math.atan2(x, z), yy = y + 0.30 * z + drop * ss(-0.045 * H, 0.045 * H, z), // önde çenenin altında kalır
      zz = z + 0.008 * H, r = Math.hypot(x, zz); let d = 1e9; for (const [ry, dy, w, h, ph] of [[0.030, 0.008, 0.0185, 0.022, 0], [0.024, 0.036, 0.0165, 0.019, 2]]) { const wob = 0.0035 * Math.sin(a * 5 + ph) + 0.002 * Math.sin(a * 11 + ph * 2 + y / H * 90), q = ell(r - nr - (ry + wob) * H, yy - nb - (dy + 0.004 * Math.sin(a * 2 + ph)) * H, 0, w * H, h * H, 1); d = smin(d, q, 0.005 * H); } return d - 0.0016 * H * Math.sin((yy - nb) / H * 260 + a * 6); };
    const M = surfaceNets(f, [-0.13 * H, nb - 0.09 * H, -0.13 * H, 0.13 * H, nb + 0.10 * H, 0.14 * H], 0.0052 * H, { ao: 0.012 * H }); bindMesh(M, () => [[B.C, 1]]);
    // Halka kendi iki kemiğine bağlanır (person.js): 0 göğüs, 1 boyun. Üst ve arka kenar boynu izler; yoksa baş öne eğilince atkı ensede ayrı durur.
    M.neck = true; for (let v = 0; v < M.wgt.length / 4; v++) { const k = 0.85 * ss(-0.020 * H, 0.050 * H, M.pos[v * 3 + 1] + 0.30 * M.pos[v * 3 + 2] - nb); M.idx[v * 4] = 0; M.idx[v * 4 + 1] = 1; M.idx[v * 4 + 2] = M.idx[v * 4 + 3] = 0; M.wgt[v * 4] = 1 - k; M.wgt[v * 4 + 1] = k; M.wgt[v * 4 + 2] = M.wgt[v * 4 + 3] = 0; }
    const n = M.ao.length; M.aC = new Float32Array(n * 4); for (let v = 0; v < n; v++) { M.aC[v * 4] = Math.atan2(M.pos[v * 3], M.pos[v * 3 + 2]) * nr * 1.6; M.aC[v * 4 + 1] = M.pos[v * 3 + 1] + 0.3 * M.pos[v * 3 + 2]; M.aC[v * 4 + 2] = 0.8; }
    const mat = (pose) => clothMaterial({ color: accent, color2: second, fabric: 'knit', unit: u, pose });
    out.push({ M, mat });
    // Sarkan uç: göğsün önünden iner, gecikmeyle savrulur.
    /* Kumaşı bulamayan ışın (üst giysi belde biter) gövdenin arkasına kaçar: o sıra, üstündeki sıranın hizasından sarkar. */
    const hit = (x, y, off) => { const z = front(x, y, off); return z > 0 && Math.abs(field(x, y, z) - off) < 0.003 * H ? z : -Infinity; };
    const NX = 9, NY = 26, len = 0.215 * H, x0 = 0.026 * H, y0 = nb - 0.012 * H - drop, P = [], N = [], C = [], A = [], T = [], I = [];
    const zs = []; let hang = 0.05 * H; for (let j = 0; j <= NY; j++) { const t = j / NY, c = hit(x0 + 0.01 * H * t, y0 - len * t, 0.010 * H); if (c > 0) hang = c; zs.push(hang); }
    for (const s of [1, -1]) for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const t = j / NY, w = (i / NX - 0.5), x = x0 + 0.010 * H * t + w * 0.056 * H * lerp(0.72, 1, ss(0, 0.3, t)), y = y0 - len * t, z = Math.max(zs[j], hit(x, y, 0.007 * H)) + 0.003 * H * Math.cos(w * 9) + s * 0.0045 * H; P.push(x, y, z); N.push(0, 0, s); C.push(x, y, 0.5, t > 0.80 && t < 0.86 ? 1 : 0); A.push(s > 0 ? 1 : 0.4); T.push(t); }
    const row = NX + 1, half = row * (NY + 1); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * row + i; I.push(a, a + row, a + 1, a + 1, a + row, a + row + 1); const b = a + half; I.push(b, b + 1, b + row, b + 1, b + row + 1, b + row); }
    for (let j = 0; j < NY; j++) for (const [i, fl] of [[0, 0], [NX, 1]]) { const a = j * row + i, b = a + row, c = a + half, d = b + half; if (fl) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
    for (let i = 0; i < NX; i++) { const a = NY * row + i; I.push(a, a + half, a + 1, a + 1, a + half, a + half + 1); }
    const K = { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A), aC: new Float32Array(C) }; bindMesh(K, chest);
    out.push({ M: K, mat, tail: new Float32Array(T), len });
  }
  if (list.includes('bowtie')) {
    const y0 = D.neckY - 0.022 * H, z0 = front(0, y0, 0.010 * H), f = (x, y, z) => { const ax = Math.abs(x); let d = smax(ell(ax - 0.030 * H, y - y0, z - z0, 0.034 * H, 0.010 * H + ax * 0.30, 0.011 * H), ax - 0.054 * H, 0.004 * H); return smin(d, ell(x, y - y0, z - z0 - 0.002 * H, 0.0095 * H, 0.0115 * H, 0.0125 * H), 0.004 * H); };
    const M = flat(surfaceNets(f, [-0.07 * H, y0 - 0.04 * H, z0 - 0.03 * H, 0.07 * H, y0 + 0.04 * H, z0 + 0.03 * H], 0.0036 * H)); out.push({ M: bindMesh(M, chest), mat: (pose) => clothMaterial({ color: accent, unit: u, pose }) });
  }
  if (list.includes('backpack')) {
    const yb = D.cY - 0.045 * H, bz = (() => { let z = -0.3 * H; for (let i = 0; i < 40; i++) { const d = field(0, yb + 0.03 * H, z); z += d * 0.9; if (Math.abs(d) < 1e-5) break; } return z; })(), w = 0.082 * H, h = 0.105 * H, dp = 0.036 * H;
    const f = (x, y, z) => { let d = rbox(x, y - yb, z - bz + dp * 0.95, w, h, dp, 0.028 * H); d = smin(d, rbox(x, y - yb + 0.034 * H, z - bz + dp * 1.95, w * 0.74, 0.045 * H, 0.016 * H, 0.014 * H), 0.006 * H); d = smin(d, rbox(x, y - yb - h * 0.56, z - bz + dp * 1.0, w * 1.03, h * 0.46, dp * 1.12, 0.03 * H), 0.004 * H); return smin(d, Math.hypot(Math.hypot(x, y - yb - h - 0.004 * H) - 0.017 * H, z - bz + dp * 0.8) - 0.0045 * H, 0.004 * H); };
    const parts = [surfaceNets(f, [-0.11 * H, yb - 0.13 * H, bz - 0.13 * H, 0.11 * H, yb + 0.15 * H, bz + 0.03 * H], 0.0066 * H, { ao: 0.018 * H })];
    for (const s of [1, -1]) { // askı: sırttan omzun üstüne, önden koltuk altına
      parts.push(strapAlong([[s * 0.050 * H, yb + h * 0.80, bz - 0.004 * H], [s * 0.058 * H, D.shY + 0.055 * H, -0.03 * H], [s * 0.062 * H, D.shY + 0.05 * H, 0.03 * H], [s * 0.064 * H, D.cY + 0.01 * H, 0.10 * H], [s * 0.076 * H, D.cY - 0.075 * H, 0.06 * H], [s * 0.078 * H, yb - h * 0.62, bz + 0.012 * H]], field, H, 0.0145, 0.0050));
    }
    const M = flat(joinMeshes(parts)); bindMesh(M, (x, y) => [[B.C, 1 - 0.35 * (1 - ss(D.wY, D.cY, y))], [B.S, 0.35 * (1 - ss(D.wY, D.cY, y))]]); out.push({ M, mat: (pose) => clothMaterial({ color: accent, fabric: 'cotton', unit: u, side: THREE.DoubleSide, pose }) });
  }
  return out;
}
/** Önde düğme sırası ya da fermuar; toka. */
export function buildButtons(D, field, { y0, y1, n, color, zip = false }) {
  const H = D.H, parts = [], g = [0, 0, 0], P = (y) => { let z = 0.3 * H; for (let i = 0; i < 50; i++) { const d = field(0, y, z); z -= d * 0.9; if (Math.abs(d) < 1e-5) break; } return z; };
  if (zip) { const N = 60, pos = [], nor = [], I = []; for (let i = 0; i <= N; i++) { const y = lerp(y0, y1, i / N), z = P(y) + 0.0012 * H; for (const s of [-1, 1]) { pos.push(s * 0.0034 * H, y, z); nor.push(0, 0, 1); } if (i < N) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); } parts.push({ pos: new Float32Array(pos), nor: new Float32Array(nor), index: new Uint32Array(y1 > y0 ? I.reverse() : I), ao: new Float32Array(pos.length / 3).fill(1) }); }
  else for (let i = 0; i < n; i++) { const y = lerp(y0, y1, n > 1 ? i / (n - 1) : 0), z = P(y); grad(field, 0, y, z, 0.006 * H, g); const c = add([0, y, z], g, 0.0015 * H), nn = [...g]; parts.push(surfaceNets((x, yy, zz) => { const d = [x - c[0], yy - c[1], zz - c[2]], h = dot(d, nn), r = Math.sqrt(Math.max(0, dot(d, d) - h * h)); return Math.hypot(Math.max(0, r - 0.0052 * H), h) - 0.0022 * H; }, [c[0] - 0.01 * H, c[1] - 0.01 * H, c[2] - 0.01 * H, c[0] + 0.01 * H, c[1] + 0.01 * H, c[2] + 0.01 * H], 0.0016 * H)); }
  return { M: joinMeshes(parts), mat: [color, { roughness: 0.35, metalness: zip ? 0.8 : 0 }] };
}
