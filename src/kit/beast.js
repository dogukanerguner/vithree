// Gerçekçi hayvan ("style": "real"): dog, cat ve animal türlerinin yontulmuş, tüylü, kemikli çizimi. Çizgi film hayvanıyla aynı poz arayüzü
// (character.js → createQuadruped) ve aynı `scale` anlamı. Parçalar: beast-form.js (biçim), beast-coat.js (post), beast-mat.js (malzeme).
// apply(p) saftır: bütün kemikler her karede pozdan baştan hesaplanır.
import * as THREE from 'three';
import { mulberry32, clamp, perMount } from 'vithree';
import { qmul, qinv, qrot, qx, qy, qz, qslerp, qbasis, place, dualQuats, skin, bindMesh } from './person-sdf.js';
import { B, NB, NT, GAPE, bowAt, LOWBOW, BREED_NAMES, beastDims, beastSpan, sculpt, meshes, earMesh, earFrame as earFrameOf, flow, lerp, ss, gauss, add, sub, dot, norm, cross, mix3 } from './beast-form.js';
import { palette, coat, earCoat, lin } from './beast-coat.js';
import { furMaterial, furDepth, eyeMaterial, lidMaterial, partMaterial, EYEBALL } from './beast-mat.js';
import { QUAD_GAITS, quadLeg, quadCheat, plantShift, squashScale } from './motion.js';

const strSeed = (v) => { if (typeof v === 'number') return v >>> 0; let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
const YOUNG = ['child', 'teen']; // yavru: insanla aynı `age` sözcüğü
const seeded = (spec) => spec.seed != null && spec.seed !== false;
/** Yazılmayan cins tohumdan gelir; tohum da yoksa listenin ilki. */
export function beastBreed(spec, species) {
  const list = BREED_NAMES[species]; if (!list) return null; if (spec.breed != null && !list.includes(spec.breed)) throw new Error(`Character: unknown breed "${spec.breed}" for ${species} (known: ${list.join(', ')})`);
  return spec.breed ?? (seeded(spec) ? list[Math.floor(mulberry32(strSeed(spec.seed) * 2654435761 + 11)() * list.length)] : list[0]);
}
function dimsOf(spec, species) { const R = seeded(spec) ? mulberry32(strSeed(spec.seed) * 2654435761 + 5) : null; return beastDims(species, beastBreed(spec, species), R && ((a, b) => a + (b - a) * R()), null, YOUNG.includes(spec.age)); }
/** Adım ölçüsü ve yerde kaplanan yer: legOf ve quadShape gerçekçi hayvanda bunları döndürür (model kurulmaz). natural: türün insan yanındaki ölçeği. */
export const beastLeg = (spec, species, natural) => { const D = dimsOf(spec, species), u = D.tall / natural; return { len: beastSpan(D).leg * u, hip: 0, quad: true, scale: spec.scale ?? 1 }; };
export const beastShape = (spec, species, natural) => { const D = dimsOf(spec, species), k = (D.tall / natural) * (spec.scale ?? 1), s = beastSpan(D); return { head: s.head * k, nose: s.nose * k, tail: s.tail * k, headR: s.headR * k, bodyR: s.bodyR * k }; };

const cache = new Map(); perMount(() => cache.clear()); // aynı görünüşteki hayvanlar ağları paylaşır

/** Ağlar + nitelikler: gövde ve baş. Her biri ince ve kaba iki dizi taşır (aynı köşe tamponunda). */
function build(D, P, S) {
  const hs = D.head.hs, H = D.head, dir = [0, 0, 0], ear = (cell) => { const E = earMesh(D, cell), n = E.ao.length, L = H.ear.len; E.idx = new Uint8Array(n * 4); E.wgt = new Float32Array(n * 4); E.ear = true;
    for (let v = 0; v < n; v++) { const k = ss(-0.10, 0.22, E.loc[v * 3 + 1] / L); E.idx.set([B.EL, B.H, 0, 0], v * 4); E.wgt.set([k, 1 - k, 0, 0], v * 4); } return E; };
  const mirror = (E) => { const M = { ...E, pos: E.pos.slice(), nor: E.nor.slice(), index: E.index.slice(), idx: E.idx.slice() }; for (let i = 0; i < M.pos.length; i += 3) { M.pos[i] *= -1; M.nor[i] *= -1; } for (let i = 0; i < M.index.length; i += 3) { const a = M.index[i]; M.index[i] = M.index[i + 1]; M.index[i + 1] = a; } for (let i = 0; i < M.idx.length; i += 4) M.idx[i] = B.ER; return M; };
  const dress = (M) => {
    const n = M.ao.length; M.col = new Float32Array(n * 4); M.dir = new Float32Array(n * 4); M.face = new Float32Array(n * 4); if (!M.idx) bindMesh(M, (x, y, z) => S.bind(x, y, z, M.part)); // bacaklar kalça ve omuzda katıdır: gövdenin içinde kalan kısım çekilip uzamaznin içindeki but gövdeyle kalır: bacak savrulunca dışarı çıkmaz
    for (let v = 0; v < n; v++) {
      const p = [M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]], N = [M.nor[v * 3], M.nor[v * 3 + 1], M.nor[v * 3 + 2]];
      if (M.ear) { const E = H.ear, s = Math.sign(p[0]) || 1, f = M.frame, d = [s * f.Y[0], f.Y[1], f.Y[2]], z = N[0] * s * f.Z[0] + N[1] * f.Z[1] + N[2] * f.Z[2], t = p; M.col.set(earCoat(D, P, [M.loc[v * 3], M.loc[v * 3 + 1], M.loc[v * 3 + 2]], z), v * 4); const k = dot(d, N); M.dir.set([d[0] - N[0] * k, d[1] - N[1] * k, d[2] - N[2] * k, lerp(0.35, 1, M.ao[v]) * (z > 0.3 && E.type !== 'flop' ? lerp(0.45, 1, ss(0, 0.8, M.loc[v * 3 + 1] / E.len)) : 1)], v * 4); continue; }
      const Q = S.where(p[0], p[1], p[2]); if (M.part) { const k = ss(0.03, -0.012, S.torso(...p)); Q.w = Q.w.map((q, i) => lerp(q, i === M.part + 2 ? 0.55 : i ? 0 : 0.45, k)); Q.hid = k; } // gövdenin içinde kalan but: katlanınca görünür, kendi rengini taşır
      const k0 = Q.hid ?? 0, c = coat(D, P, k0 ? { ...Q, y: lerp(p[1], Math.max(p[1], 0.62), k0) } : Q, k0 ? [lerp(N[0], Math.sign(p[0]), k0), N[1] * (1 - k0), N[2] * (1 - k0)] : N), fl = flow(D, Q, N); M.col.set(c, v * 4); M.dir.set([...fl, M.ao[v]], v * 4);
      if (Q.w[2] > 0.05) { const [x, y, z] = Q.hc, e = H.eye.p, cz = H.hinge[1] + H.corner * Math.cos(H.alpha), cy = H.hinge[0] + H.corner * Math.sin(H.alpha), mw = (H.mw ?? 0.42) * 0.9, up = Q.jaw < 0.5 ? 1 : 0, k = Q.w[2] * ss(1.05, 1.7, Math.hypot(x - e[0], y - e[1], z - e[2]) / H.eye.r);
        M.face.set([k * gauss(Math.hypot(x - mw, (y - cy) * 1.1, (z - cz) * 0.7), 0.42), k * up * gauss(Math.hypot((x - 0.18) * 0.8, y - lerp(cy, H.lip[0], ss(H.corner, H.reach, z)), (z - (H.corner + H.reach) * 0.5) * 0.55), 0.26), k * gauss(Math.hypot(x - e[0] * 0.55, y - e[1] - 0.34, z - e[2]), 0.24), k * gauss(Math.hypot(x - e[0] * 1.25, y - e[1] - 0.32, z - e[2] + 0.1), 0.24)], v * 4); }
    }
    return M;
  };
  const Ef = earFrameOf(H.ear), pack = (list) => {
    const n = list.reduce((a, m) => a + m.ao.length, 0), ni = list.map((m) => m.index.length), cat = (k, w, T = Float32Array) => { const o = new T(n * w); let v = 0; for (const m of list) { o.set(m[k], v * w); v += m.ao.length; } return o; }, index = new Uint32Array(ni.reduce((a, b) => a + b, 0)); let i = 0, v = 0; for (const m of list) { for (const e of m.index) index[i++] = e + v; v += m.ao.length; }
    return { pos: cat('pos', 3), nor: cat('nor', 3), idx: cat('idx', 4, Uint8Array), wgt: cat('wgt', 4), col: cat('col', 4), dir: cat('dir', 4), face: cat('face', 4), index, ni };
  };
  const level = ([cb, ch, ce]) => { const M = meshes(D, S, [cb, ch * hs]), e = ear(ce); e.frame = Ef; const r = mirror(e); return { body: [dress(M.body), ...M.limbs.map(dress)], head: [dress(M.head), dress(e), dress(r)] }; };
  // Üç sıklık aynı tamponda. Her birinin üçgenleri tüy boyuna göre üç sınıfa ayrılır: uzun, kısa, çıplak; her sınıf gerektiği kadar kabuk çizer.
  const fine = D.species === 'cow' || D.species === 'deer' ? 0.019 : 0.022, sets = [[fine, 0.047, 0.046], [0.031, 0.070, 0.060], [0.044, 0.120, 0.115]].map(level);
  const join = (k) => {
    const M = pack(sets.flatMap((q) => q[k])), len = (i) => Math.max(M.col[M.index[i] * 4 + 3], M.col[M.index[i + 1] * 4 + 3], M.col[M.index[i + 2] * 4 + 3]); let top = 0, at = 0, m = 0; for (let v = 3; v < M.col.length; v += 4) top = Math.max(top, M.col[v]);
    const cut = top * 0.42, index = new Uint32Array(M.index.length), long = [0, 0, 0], lods = sets.map((q) => { const n = q[k].reduce((a) => a + M.ni[m++], 0), box = [[], [], []]; for (let i = at; i < at + n; i += 3) { const l = len(i), c = l > cut ? 0 : l > 0.0012 ? 1 : 2; long[c] = Math.max(long[c], l); box[c].push(i); } let o = at; const out = box.map((b) => { const s0 = o; for (const i of b) { index[o++] = M.index[i]; index[o++] = M.index[i + 1]; index[o++] = M.index[i + 2]; } return [s0, o - s0]; }); at += n; return out; });
    return { ...M, index, lods, long };
  };
  return { body: join('body'), head: join('head') };
}

function geometry(M) {
  const g = new THREE.InstancedBufferGeometry(), att = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k)); g.instanceCount = 1;
  att('position', M.pos.slice(), 3); att('normal', M.nor.slice(), 3); att('aRest', M.pos, 3); att('aRestN', M.nor, 3); att('aIdx', M.idx, 4); att('aWgt', M.wgt, 4); att('aCol', M.col, 4); att('aDir', M.dir, 4); att('aFace', M.face, 4); g.setIndex(new THREE.BufferAttribute(M.index, 1)); for (let c = 0; c < 3; c++) g.addGroup(...M.lods[1][c], c); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 3); return g;
}
/**
 * Post ağı. Çizimden hemen önce, ekrandaki boya göre: ağın sıklığı ve her tüy sınıfının (uzun, kısa, çıplak) kabuk sayısı seçilir; sınıflar geometrinin üç grubudur.
 * Gölgede tek kabuk ve kaba ağ çizilir. Yabancı malzeme takılırsa (lint'in düz boyası) köşeler işlemcide giydirilir.
 */
class Pelt extends THREE.Mesh {
  constructor(M, U, bones) {
    const shells = [1, 1, 1].map((value) => ({ value })), g0 = geometry(M), far = M.lods.at(-1), whole = [far[0][0], far.reduce((a, c) => a + c[1], 0)]; let m = shells.map((uShells) => furMaterial({ ...U, uShells }));
    super(g0, m); this.bones0 = bones; const g = this.geometry; this.frustumCulled = false; this.castShadow = this.receiveShadow = true; this.customDepthMaterial = furDepth({ ...U, uShells: { value: 1 } });
    this.bake = () => { skin({ pos: M.pos, nor: M.nor, idx: M.idx, wgt: M.wgt }, bones, g.attributes.position.array, g.attributes.normal.array); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; g.boundingBox = null; /* saklı kutu ilk pozdan kalmasın: okuyan (lint, çekim yerleştirme) o anki pozu görür */ };
    const posed = () => !!(Array.isArray(m) ? m[0] : m)?.userData.posed;
    Object.defineProperty(this, 'material', { configurable: true, enumerable: true, get: () => m, set: (v) => { m = v; if (v && !posed()) { this.bake(); g.instanceCount = 1; g.setDrawRange(...whole); } else g.setDrawRange(0, Infinity); } });
    const sparse = (U.uSparse?.value ?? 0) > 0, wool = (U.uWool?.value ?? 0) > 0; this.lod = { tall: 1, unit: 1, far: false }; const c = new THREE.Vector3();
    this.onBeforeRender = (r, sc, cam, _g, _m, group) => {
      if (!group || !posed()) { g.instanceCount = 1; if (group) [group.start, group.count] = group.materialIndex ? [0, 0] : whole; return; }
      c.setFromMatrixPosition(this.matrixWorld); const k = group.materialIndex, L = this.lod, dist = Math.max(0.05, c.distanceTo(cam.position)), px = (L.tall / dist) * cam.projectionMatrix.elements[5] * 0.5 * (r.getRenderTarget()?.height ?? r.domElement.height);
      [group.start, group.count] = M.lods[L.far || px < 130 ? 2 : px < 950 ? 1 : 0][k];
      const fur = (px / L.unit) * M.long[k], n = k === 2 ? 1 : Math.round(clamp(3.5 + fur / (wool ? 4.4 : 5.6), 4, sparse ? 5 : k ? 7 : wool ? 18 : 13)); shells[k].value = n; g.instanceCount = n;
    };
    this.onBeforeShadow = (r, o, cam, sc, _g, _m, group) => { g.instanceCount = 1; if (group) [group.start, group.count] = group.materialIndex ? [0, 0] : whole; };
  }
}

// ── Küçük parçalar (baş biriminde, köşe renkli) ──
class Parts {
  constructor() { this.p = []; this.c = []; this.i = []; }
  /** Yol boyunca incelen boru. pts: [[x, y, z]…], rad(t), col(t). flat: kesitin yassılığı. */
  tube(pts, rad, col, seg = 6, flat = 1) { const o = this.p.length / 3, n = pts.length; let X = null; for (let k = 0; k < n; k++) { const d = norm(sub(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)])); X = norm(cross(Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], d)); const Y = cross(d, X), t = k / (n - 1), r = rad(t), c = col(t); for (let s = 0; s < seg; s++) { const a = (s / seg) * 2 * Math.PI, u = Math.cos(a) * r, v = Math.sin(a) * r * flat; this.p.push(pts[k][0] + X[0] * u + Y[0] * v, pts[k][1] + X[1] * u + Y[1] * v, pts[k][2] + X[2] * u + Y[2] * v); this.c.push(...c); if (k) { const q = (s + 1) % seg, A = o + (k - 1) * seg; this.i.push(A + s, A + q, A + seg + s, A + q, A + seg + q, A + seg + s); } } } return this; }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
}

// Ruh hâli: [üst kapak, alt kapak, kapağın eğimi, gülümseme, dudak kaldırma, kaş içi, kaş dışı, kulak dikliği, kuyruk duruşu, sallama genliği, sallama hızı, ağız açıklığı, boyun eğimi]
const MOOD = {
  normal: [1, 1, 0, 0.12, 0, 0, 0, 0, 0, 0.10, 3.4, 0, 0], happy: [0.94, 0.66, 0.02, 1, 0, 0.35, 0.35, 0.35, 0.45, 0.50, 11, 0.16, -0.08], sad: [0.84, 0.98, -0.20, -0.7, 0, 1.0, -0.55, -1, -0.75, 0.03, 2, 0, 0.30],
  wow: [1.22, 1.14, 0, 0.1, 0, 1, 1, 1, 0.45, 0, 1, 0.38, -0.12], angry: [0.70, 0.82, 0.24, -0.35, 1, -1.1, 0.1, -0.85, 0.15, 0.10, 7, 0.10, 0.18], scared: [1.20, 1.10, -0.10, -0.5, 0, 1, -0.1, -1, -0.9, 0.04, 6, 0.08, 0.05],
  sleepy: [0.30, 0.86, -0.20, 0.35, 0, 0.65, -0.35, -0.42, -0.55, 0.03, 1.5, 0, 0.24], shy: [0.78, 0.84, -0.17, 0.55, 0, 0.75, -0.25, -0.6, -0.45, 0.14, 5, 0, 0.20], proud: [0.60, 0.62, -0.06, 0.95, 0, 0.35, 0.35, 0.6, 0.5, 0.20, 5, 0, -0.20],
  disgusted: [0.60, 0.72, 0.10, -0.6, 0.8, -0.6, -0.1, -0.7, -0.2, 0.04, 2, 0.05, -0.05], curious: [1.12, 1.04, 0, 0.2, 0, 0.8, 0.8, 0.9, 0.25, 0.18, 5, 0, -0.04],
};
// Ruh hâli gövdede de okunur: [çökme (bacak boyunun payı), baş yana eğilme, baş kaldırma (eksi: yukarı)]. MOOD satırlarının sonuna eklenir (13, 14, 15).
const BODY = { happy: [0, 0, -0.12], sad: [0.06, 0, 0.08], wow: [-0.02, 0, -0.08], angry: [0.05, 0, 0.06], scared: [0.20, 0, 0.12], sleepy: [0.10, 0.07, 0.14], shy: [0.06, 0.12, 0.06], proud: [-0.02, 0, -0.10], curious: [0, 0.26, -0.05] };
for (const k in MOOD) MOOD[k].push(...(BODY[k] ?? [0, 0, 0]));
// Boşta kuyruk, türe göre: [kaç saniyede bir, süresi, genlik, çırpış sayısı, hangi boğumdan sonra, sürekli salınım]. Kedi ucunu seğirtir, köpek ara sıra ağır ağır sallar, geyik ve koyun çırpar, inek savurur.
const TAIL_IDLE = { cat: [2.6, 0.9, 0.55, 3, 3, 0.07], dog: [4.2, 2.4, 0.30, 4, 0, 0.03], fox: [4.6, 1.2, 0.30, 2, 2, 0.08], deer: [2.3, 0.40, 0.95, 3, 0, 0], sheep: [3.1, 0.40, 0.7, 3, 0, 0], cow: [3.3, 1.0, 0.75, 1, 1, 0.05], bunny: [3.7, 0.3, 0.5, 2, 0, 0], mouse: [3.9, 1.4, 0.35, 1, 1, 0.10], bear: [5.1, 0.4, 0.4, 2, 0, 0], pig: [2.9, 0.5, 0.8, 3, 0, 0] };
const hash1 = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
/** Ara sıra olan kısa hareket (kulak seğirmesi, kuyruk çırpışı, bakış): her `per` saniyelik dilimde bir kez, dilimin içinde kayan bir anda başlar, `dur` sürer. Döner: [ilerleme 0…1 ya da -1, o dilimin rastgele sayısı]. Zamanın saf işlevi. */
const now = (t, per, dur, salt) => { const k = Math.floor(t / per + salt), t0 = (k - salt) * per + hash1(k + salt * 17.3) * (per - dur), u = (t - t0) / dur; return [u >= 0 && u <= 1 ? u : -1, hash1(k * 3.7 + salt * 5.1)]; };
const NO_REAR = { jump: 0, hop: 0, spin: 0, fall: 0, shiver: 0, give: 0, throw: 0, catch: 0, sleep: 0, eat: 0, yawn: 0, stretch: 0, surprise: 0.4, dance: 0.6 };
// Konuşurken çenenin en çok ne kadar açıldığı (yontulan açıklığın payı): küçük burunlular ve ot yiyenler az açar.
const THICK = { carrot: 0.28, bone: 0.17, fish: 0.34, book: 0.26, phone: 0.10, letter: 0.06, key: 0.12, flower: 0.06, bouquet: 0.2, bag: 0.1, lantern: 0.1, plate: 0.12, tray: 0.1, toy: 0.5 }; // uzun eşyanın kalınlığı / boyu; yazılmayan yuvarlaktır
const TALK = { fox: 0.40, dog: 0.44, cat: 0.34, bunny: 0.28, mouse: 0.28, bear: 0.40, pig: 0.34, sheep: 0.32, cow: 0.32, deer: 0.30 }; // konuşma küçük çene hareketidir; ses (miyav, havlama) ağzı açar
const X = [1, 0, 0], lim = (v, m) => Math.max(-m, Math.min(m, v));
/** Kemiği duruş yönünden yeni yönüne çeviren dönüş; pole: iki çerçevede ortak yan yön. */
const frameQ = (dir, pole) => { const Y = norm(dir), Z = norm(add(pole, Y, -dot(pole, Y))); return qbasis(cross(Y, Z), Y, Z); };
/** İki kemikli uzuv: kökten hedefe; eklem pole yönüne bükülür. */
function reach(a, c, l1, l2, pole) { let d = sub(c, a), L = Math.hypot(...d); const u = L > 1e-6 ? norm(d) : [0, -1, 0]; L = clamp(L, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998); const k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), pl = norm(add(pole, u, -dot(pole, u))); return { mid: add(add(a, u, k), pl, h), end: add(a, u, L) }; }

/** Gerçekçi hayvan. species: tür; natural: türün insan yanındaki ölçeği; kit: { bubble, addHat, addBow } (character.js'ten). */
export function createBeast(spec, { species, natural, bubble, addHat, addBow }) {
  const D = dimsOf(spec, species), P = palette(D, spec), H = D.head, hs = H.hs, E = H.eye, span = beastSpan(D), off = -span.root, unit = D.tall / natural, scale = spec.scale ?? 1, hop = !!D.gait.hop, R = seeded(spec) ? mulberry32(strSeed(spec.seed) * 2654435761 + 5) : null;
  const key = JSON.stringify([species, D.breed, !!D.young, seeded(spec) ? spec.seed : 0, ...['color', 'bellyColor', 'markColor', 'limbColor', 'pawColor', 'earColor', 'tailColor', 'snoutColor', 'headColor'].map((k) => spec[k])]);
  const S = sculpt(D); let M = cache.get(key); if (!M) cache.set(key, (M = build(D, P, S)));

  // ── Kemikler: duruştaki yerleri ──
  const jh = add(D.hc, [0, -0.30 * hs, -0.55 * hs]), mid = mix3(D.n0, jh, 0.5), rest = [D.hipM, mix3(D.hipM, D.shM, 0.5), D.shM, D.n0, mid, jh, add(D.hc, [0, H.hinge[0] * hs, H.hinge[1] * hs])], mx = (v) => [-v[0], v[1], v[2]], ea = add(D.hc, H.ear.at.map((v) => v * hs)); rest.push(ea, mx(ea));
  for (const L of [D.F, D.H]) for (const m of [(v) => v, mx]) for (const j of L) rest.push(m(j)); for (let i = 0; i < NT; i++) rest.push(D.tj[i]);
  const bones = rest.map((r) => ({ q: [0, 0, 0, 1], p: [...r], r })), local = rest.map((r) => ({ q: [0, 0, 0, 1], p: [...r], r })), uBody = new Float32Array(NB * 8), uHead = new Float32Array(NB * 8);
  const LEG = [[D.F, D.front], [D.H, D.hind]].map(([J, L], h) => ({ J, l1: Math.hypot(...sub(J[0], J[1])), l2: Math.hypot(...sub(J[1], J[2])), up: sub(J[2], J[3]), L0: Math.hypot(...sub(J[0], J[2])), beta: Math.atan2(J[2][1] - J[3][1], J[3][2] - J[2][2]), pole: h ? [0, -0.5, 1] : [0, 0, -1], q: [0, 1, 2].map((i) => qinv(frameQ(sub(J[i + 1], J[i]), X))) }));
  const tailQ = Array.from({ length: NT }, (_, i) => qinv(frameQ(sub(D.tj[i + 1], D.tj[i]), X))), tailL = D.tail.len / NT;

  // ── Sahne ağacı: kök → rig (devrilme, esneme) → turn (baş altından döner) → inner (iskelet uzayı) ──
  const root = new THREE.Group(), rig = new THREE.Group(), turn = new THREE.Group(), inner = new THREE.Group(), head = new THREE.Group(), jaw = new THREE.Group(), neckG = new THREE.Group(), backA = new THREE.Object3D(), mouthA = new THREE.Object3D();
  root.scale.setScalar(scale); rig.scale.setScalar(unit); root.add(rig); rig.add(turn); turn.add(inner); inner.add(head, neckG, backA); head.add(jaw); turn.position.z = span.head; inner.position.z = -D.hc[2]; root.userData.head = head; root.userData.realBeast = true;
  const zax = E.dir, xax = norm(cross([0, 1, 0], zax)), yax = cross(zax, xax), v3 = (a) => new THREE.Vector3(...a), U = {
    uMo: { value: new THREE.Vector4() }, uHs: { value: new THREE.Vector3(hs, 0, 0) }, uLay: { value: D.wool ? 0.10 : 0.78 }, uDens: { value: D.dens * (D.wool ? 1.25 : D.sparse ? 5 : 2.8) }, uWool: { value: D.wool ? 1 : 0 }, uSparse: { value: D.sparse ?? 0 },
    uLid: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uRim: { value: v3(lin(E.rim ?? '#120d0b')) }, uRing: { value: E.ring ?? 1 }, uEyeC: { value: v3(add(D.hc, E.p.map((v) => v * hs))) }, uEyeX: { value: v3(xax.map((v) => v / (E.r * hs))) }, uEyeY: { value: v3(yax.map((v) => v / (E.r * hs))) }, uEyeZ: { value: v3(zax.map((v) => v / (E.r * hs))) },
    uGaze: { value: [new THREE.Vector2(), new THREE.Vector2()] }, uIris: { value: new THREE.Vector4(Math.min(0.97, E.iris / EYEBALL * 0.96), E.pupil[0], E.pupil[1], 0.8) }, uBulge: { value: 0.075 * E.r * EYEBALL * hs }, uIrisC: { value: v3(lin(E.color)) },
  };
  const body = new Pelt(M.body, { ...U, uB: { value: uBody } }, bones), face = new Pelt(M.head, { ...U, uB: { value: uHead }, uDens: { value: D.dens * (D.wool ? 1.25 : D.sparse ? 5 : 3.6) } }, local); inner.add(body); face.position.set(-D.hc[0], -D.hc[1], -D.hc[2]); head.add(face); const pelts = [body, face];
  // Gözler
  { const src = new THREE.SphereGeometry(1, 40, 28), n = src.attributes.position.count, pos = [], nor = [], aE = [], side = [], idx = []; for (const s of [1, -1]) { const o = pos.length / 3; for (let i = 0; i < n; i++) { const v = [src.attributes.position.getX(i), src.attributes.position.getY(i), src.attributes.position.getZ(i)], w = [0, 1, 2].map((k) => xax[k] * v[0] + yax[k] * v[1] + zax[k] * v[2]); pos.push(s * (E.p[0] + w[0] * E.r * EYEBALL) * hs, (E.p[1] + w[1] * E.r * EYEBALL) * hs, (E.p[2] + w[2] * E.r * EYEBALL) * hs); /* göz küresi kapağın (1.05 r) epey içindedir: yuvada durur */ nor.push(s * w[0], w[1], w[2]); aE.push(...v); side.push(s); } const a = src.index.array; for (let i = 0; i < a.length; i += 3) idx.push(...(s > 0 ? [a[i], a[i + 1], a[i + 2]] : [a[i + 1], a[i], a[i + 2]]).map((q) => q + o)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(aE, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx); const m = new THREE.Mesh(g, eyeMaterial(U)); m.receiveShadow = true; head.add(m); }
  // Göz kapakları: kalınlığı olan kenar (deriden göz küresine inen duvar) ve gözyaşı köşesi. Köşeler gölgelendiricide kapak eğrisinden yerleşir: kırpma ve süzülme aynı eğriyle çalışır.
  { const N = 32, zm = new Uint8Array(N * N), C0 = add(D.hc, E.p.map((v) => v * hs)), rr = E.r * hs, at = (x, y, z) => S.torso(C0[0] + rr * (xax[0] * x + yax[0] * y + zax[0] * z), C0[1] + rr * (xax[1] * x + yax[1] * y + zax[1] * z), C0[2] + rr * (xax[2] * x + yax[2] * y + zax[2] * z));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = ((i + 0.5) / N - 0.5) * 2.6, y = ((j + 0.5) / N - 0.5) * 2.6; let hi = 1.7, lo = 0.2, z = 0.3; if (at(x, y, lo) < 0) { for (let k = 0; k < 15 && at(x, y, hi) < 0; k++) hi += 0.1; while (hi - lo > 0.2) { const m = hi - 0.1; if (at(x, y, m) < 0) break; hi = m; } lo = hi - 0.1; /* dıştan içe ilk yüzey */ for (let k = 0; k < 9; k++) { const m = (hi + lo) / 2; if (at(x, y, m) < 0) lo = m; else hi = m; } z = (hi + lo) / 2; } zm[j * N + i] = Math.round(clamp(z / 2) * 255); } // deri, göz uzayında (x, y) → z
    const tex = new THREE.DataTexture(zm, N, N, THREE.RedFormat, THREE.UnsignedByteType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const pos = [], aK = [], idx = [], n = 40, R = 5; for (const sd of [1, -1]) { for (const kind of [0, 1]) { const o = pos.length / 3; for (let i = 0; i <= n; i++) for (let r = 0; r < R; r++) { pos.push(0, 0, 0); aK.push((i / n) * 2 - 1, r, sd, kind); } for (let i = 0; i < n; i++) for (let r = 0; r < R - 1; r++) { const a = o + i * R + r, b = a + R; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
      const sp = new THREE.SphereGeometry(1, 12, 8), o = pos.length / 3; for (let i = 0; i < sp.attributes.position.count; i++) { pos.push(sp.attributes.position.getX(i), sp.attributes.position.getY(i), sp.attributes.position.getZ(i)); aK.push(0, 0, sd, 2); } for (const q of sp.index.array) idx.push(q + o); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(aK, 4)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
    const m = new THREE.Mesh(g, lidMaterial({ uLid: U.uLid, uRim: U.uRim, uRing: U.uRing, uSkinZ: { value: tex }, uLidC: { value: v3(E.p.map((v) => v * hs)) }, uLidB: { value: new THREE.Matrix3().set(xax[0] * rr, yax[0] * rr, zax[0] * rr, xax[1] * rr, yax[1] * rr, zax[1] * rr, xax[2] * rr, yax[2] * rr, zax[2] * rr) } })); m.frustumCulled = false; head.add(m); }
  // Diş, dil, bıyık, boynuz
  const teeth = []; let curlG = null, tongue; // curlG: domuzun burgu kuyruğu
  { const mat = partMaterial(), ca = Math.cos(H.alpha), sa = Math.sin(H.alpha), at = (r, u = 0) => [H.hinge[0] + sa * r + ca * u, H.hinge[1] + ca * r - sa * u], mr = (z) => lerp(H.muzzle[2], H.muzzle[5], clamp((z - H.muzzle[1]) / (H.muzzle[4] - H.muzzle[1]))) * H.wide * 0.72, up = new Parts(), bone = new Parts(), lo = new Parts(), tg = new Parts(), tooth = lin('#f2ecdf'), T = H.teeth;
    const fang = (Q, r, x, h, w, s) => { for (const q of [1, -1]) { const bw = bowAt(H, x, r) * r * (s < 0 ? LOWBOW : 1), a = at(r, (s < 0 ? -0.004 : 0.03) + bw), b = at(r - 0.02, -h * s * tk + bw); /* alt dişin kökü dudak çizgisinde: ince çenenin altından çıkmaz */ /* dişler dudağın eğrisini izler */ Q.tube([[q * x, a[0], a[1]], [q * x * 0.98, lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5) + 0.01], [q * x * 0.95, b[0], b[1]]], (t) => w * tk * (1 - (T === 'flat' ? 0.25 : 0.86) * t), () => tooth, 7); } }, rE = H.reach * 0.93, tk = clamp(H.reach / 1.75, 0.78, 1), xw = (r) => mr(at(r)[1]);
    if (T === 'fang') { /* küçük, temiz dişler: iki köpek dişi, aralarında minik kesiciler, arkada üç küçük azı */ fang(up, rE - 0.07, xw(rE) * 0.58, 0.135, 0.046, 1); fang(lo, rE - 0.13, xw(rE) * 0.44, 0.125, 0.036, -1); for (let i = 0; i < 3; i++) { fang(up, rE - 0.015 - i * 0.012, 0.018 + i * 0.034, 0.036, 0.019, 1); fang(lo, rE - 0.075 - i * 0.010, 0.016 + i * 0.030, 0.030, 0.016, -1); } for (let i = 0; i < 3; i++) { const r = lerp(H.corner + 0.16, rE - 0.26, i / 2); fang(up, r, xw(r) * 0.62, 0.040, 0.024, 1); fang(lo, r, xw(r) * 0.42, 0.034, 0.020, -1); } }
    else if (T === 'buck') { for (const q of [1, -1]) { const a = at(H.reach * 0.93, 0.04), b = at(H.reach * 0.95, -0.105); up.tube([[q * 0.052, a[0], a[1]], [q * 0.052, b[0], b[1]], [q * 0.052, b[0] - 0.004, b[1]]], (t) => (t > 0.9 ? 0.001 : 0.050), () => tooth, 10, 0.5); } fang(lo, H.reach * 0.93, 0.03, 0.07, 0.026, -1); }
    else for (let i = 0; i < 4; i++) fang(lo, rE - 0.07 - i * i * 0.010, 0.022 + i * 0.040, 0.030, 0.019, -1); // otçul: altta yassı kesiciler, üstte diş yok
    const pink = lin('#cf6f78'), tip = H.reach * 0.82, tl = []; for (let i = 0; i <= 8; i++) { const r = lerp(H.corner * 0.72, tip, i / 8), a = at(r, 0.004 + 0.020 * Math.sin(Math.PI * i / 8) + bowAt(H, 0.0, r) * r * LOWBOW); tl.push([0, a[0], a[1]]); } tg.tube(tl, (t) => Math.max(0.02, xw(lerp(H.corner, tip, t)) * 0.50 * Math.sqrt(Math.max(0.02, 1 - t ** 5))), (t) => pink.map((v) => v * (0.7 + 0.8 * t)), 12, 0.40); // dil alt çenede yatar; dibi koyu
    if (spec.whiskers !== false && ['fox', 'dog', 'cat', 'bunny', 'mouse'].includes(species)) { const c = lin((D.breed === 'black' || D.breed === 'tuxedo') ? '#e6e2da' : species === 'fox' || species === 'dog' ? '#2a211c' : '#d8d2c8'), L = { cat: 1.15, mouse: 1.25, bunny: 0.95, fox: 0.62, dog: 0.42 }[species], w = new Parts(); for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const z = H.muzzle[4] - 0.02 - (i % 3) * 0.07, y = H.muzzle[3] + 0.06 - Math.floor(i / 3) * 0.075, x = mr(z) * 1.18, a = 0.20 - 0.10 * i, q = L * (0.8 + 0.07 * ((i * 5) % 4)), pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([s * (x + q * t * 0.86), y + q * (a * t - 0.16 * t * t), z - q * (0.30 * t + 0.16 * t * t)]); } w.tube(pts, (t) => 0.0062 * (1 - 0.8 * t), () => c, 4); } const m = w.mesh(mat); m.scale.setScalar(hs); head.add(m); }
    if (H.horns ? spec.horns !== false : spec.horns) for (const s of [1, -1]) { const hc = [lin('#8d7c66'), lin('#2a221c')], pts = []; for (let k = 0; k <= 9; k++) { const t = k / 9; pts.push([s * (0.50 + 0.62 * Math.sin(t * 1.5)), 0.86 + 0.62 * t * t + 0.05 * t, -0.16 + 0.22 * t]); } bone.tube(pts, (t) => 0.13 * (1 - 0.88 * t), (t) => mix3(hc[0], hc[1], ss(0.35, 1, t)), 12); }
    if (spec.antlers && species === 'deer') for (const s of [1, -1]) { const c0 = lin('#5a4430'), c1 = lin('#c3ad8c'), beam = (t) => [s * (0.28 + 1.25 * Math.sin(t * 1.7) * (1 - 0.18 * t)), 0.86 + 2.7 * t, -0.24 - 0.85 * Math.sin(t * 2.2) + 0.95 * t * t], line = (f, n = 14) => Array.from({ length: n + 1 }, (_, k) => f(k / n)), col = (t) => mix3(c0, c1, ss(0.45, 1, t)); bone.tube(line(beam), (t) => 0.115 * (1 - 0.80 * t) + 0.01, col, 9); for (const [t0, L, dx, dy, dz] of [[0.05, 0.75, 0.05, 0.75, 0.75], [0.34, 0.95, 0.10, 0.85, 0.62], [0.58, 0.85, -0.15, 0.95, 0.45], [0.78, 0.55, 0.2, 0.9, -0.35]]) { const o = beam(t0), d = norm([s * dx, dy, dz]); bone.tube(line((t) => [o[0] + d[0] * L * t, o[1] + d[1] * L * (0.55 * t + 0.45 * t * t), o[2] + d[2] * L * (1.3 * t - 0.4 * t * t)], 8), (t) => 0.080 * (1 - 0.86 * t) + 0.004, col, 8); } }
    if (bone.i.length) { const b = bone.mesh(mat); b.scale.setScalar(hs); b.castShadow = true; head.add(b); }
    if (D.tail.spiral) { const T0 = new Parts(), c = lin('#dba092'), R0 = 0.034, pts = []; for (let k = 0; k <= 34; k++) { const t = k / 34, a = t * 9.4 - 0.6, q = R0 * (0.35 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.72))); pts.push([Math.sin(a) * q, 0.012 + Math.cos(a) * q, -0.010 - 0.125 * t]); } T0.tube(pts, (t) => 0.0145 * (1 - 0.62 * t), (t) => c.map((v) => v * (1 - 0.12 * t)), 9); curlG = T0.mesh(partMaterial()); curlG.castShadow = true; inner.add(curlG); }
    const mu = up.mesh(mat), ml = lo.mesh(mat); teeth.push(mu, ml); tongue = tg.mesh(mat); tongue.scale.setScalar(hs * (species === 'mouse' ? 0.86 : 1)); mu.scale.setScalar(hs); head.add(mu); jaw.position.set(0, H.hinge[0] * hs, H.hinge[1] * hs); ml.scale.setScalar(hs); ml.position.copy(jaw.position).negate(); tongue.position.copy(ml.position); jaw.add(ml, tongue); mouthA.position.set(0, (H.lip[0] + 0.02) * hs, (H.lip[1] - 0.12) * hs); head.add(mouthA); }

  // ── Giyilenler ──
  const acc = spec.accessories ?? [], accent = spec.accent ?? '#c8433f', cloth = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.8), roughness: r, metalness: 0, envMapIntensity: 0.5 }), put = (geo, mat, x = 0, y = 0, z = 0, parent = neckG) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const nt = 0.60, nd = norm(sub(jh, D.n0)), nr = lerp(D.neck[2], D.neck[3], nt) + (D.wool ? 0.9 : 0.42) * D.fur.neck, nq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v3(nd)), ring = new THREE.Group(); ring.position.copy(v3(sub(mix3(D.n0, jh, nt), mid))); ring.quaternion.copy(nq); neckG.add(ring);
  const tie = nr + (species === 'bunny' || species === 'cat' || species === 'mouse' ? 0.35 : 0.1) * D.fur.chest; // kısa boyunda papyon çenenin altından öne çıkar
  if ((spec.collar || acc.includes('collar')) && !acc.includes('scarf')) { put(new THREE.TorusGeometry(nr, 0.020, 8, 48), cloth(accent, 0.6), 0, 0, 0, ring).scale.z = 1.5; put(new THREE.SphereGeometry(0.030, 20, 14), new THREE.MeshStandardMaterial({ color: '#c9a24a', roughness: 0.32, metalness: 0.9 }), 0, -nr - 0.034, 0.01, ring); }
  if (acc.includes('scarf')) { const m = cloth(accent, 0.95); put(new THREE.TorusGeometry(nr * 1.02, 0.052, 12, 48), m, 0, 0, 0, ring).scale.z = 1.35; put(new THREE.TorusGeometry(nr * 1.04, 0.042, 12, 48), m, 0, -0.01, 0.06, ring).rotation.x = 0.16; const t = put(new THREE.CapsuleGeometry(0.060, 0.22, 6, 14), m, nr * 0.55, -nr * 0.95 - 0.08, 0.10, ring); t.scale.z = 0.35; t.rotation.set(-0.5, 0, 0.18); }
  if (acc.includes('bowtie')) { const nr = tie; const m = cloth(accent, 0.6); for (const s of [-1, 1]) { const c = put(new THREE.ConeGeometry(0.055, 0.11, 16), m, s * 0.055, -nr * 0.98, 0.05, ring); c.rotation.z = s * Math.PI / 2; c.scale.z = 0.5; } put(new THREE.SphereGeometry(0.026, 14, 10), m, 0, -nr * 0.98, 0.06, ring); }
  const top = H.skull[0] + H.skull[3], mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => put(geo, mat?.isMeshToonMaterial ? cloth(mat.color, 0.8) : mat, x, y, z, parent);
  if (acc.includes('glasses')) { const m = new THREE.MeshStandardMaterial({ color: '#1d1a1c', roughness: 0.35 }), r = E.r * 1.28 * hs; for (const s of [-1, 1]) { const g = put(new THREE.TorusGeometry(r, r * 0.09, 8, 40), m, s * (E.p[0] + E.dir[0] * E.r * 1.5) * hs, (E.p[1] + E.dir[1] * E.r) * hs, (E.p[2] + E.dir[2] * E.r * 1.5) * hs, head); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(s * E.dir[0] * 0.7, 0, E.dir[2]).normalize()); } // köprü burnun üstünden yüzeyi izler, saplar kulağa gider
    const pos = M.head.pos, at = (s, k) => { const n = norm([s * E.dir[0] * 0.7, 0, E.dir[2]]), c = [s * (E.p[0] + E.dir[0] * E.r * 1.5) * hs, (E.p[1] + E.dir[1] * E.r) * hs, (E.p[2] + E.dir[2] * E.r * 1.5) * hs]; return [c[0] + n[2] * r * k, c[1], c[2] - n[0] * r * k]; }, face = (x, y, z0) => { let z = z0; for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i] - x) < 0.10 * hs && Math.abs(pos[i + 1] - D.hc[1] - y) < 0.09 * hs) z = Math.max(z, pos[i + 2] - D.hc[2] + 0.05 * hs); return z; };
    const L = at(1, -1), y = L[1] + r * 0.35, line = (P, k) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.map(v3)), 24, r * k, 8), m, 0, 0, 0, head); line([-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k) => { const x = L[0] * k, e = Math.abs(k) === 1; return [x, e ? L[1] : y, e ? L[2] : face(x, y, L[2])]; }), 0.085);
    for (const s of [-1, 1]) { const a = at(s, 1), b = [s * Math.max(Math.abs(a[0]), Math.abs(H.ear.at[0]) * hs * 1.15), Math.max(a[1], H.ear.at[1] * hs * 0.6), H.ear.at[2] * hs]; line([a, mix3(a, b, 0.5).map((v, i) => (i ? v : v + s * 0.10 * hs)), b], 0.07); } }
  if (acc.includes('bow')) addBow(mesh, head, cloth(accent, 0.6), 0.42 * hs, (top + 0.02) * hs, 0.10 * hs, hs * 1.9);
  if (spec.hat) { const k = 2.6 * hs, h = new THREE.Group(); h.scale.setScalar(k); h.position.y = (top - 0.10) * hs + (D.wool ? 0.6 : 0.25) * (D.fur.crown ?? 0); head.add(h); addHat(mesh, h, { hat: spec.hat, hatColor: spec.hatColor, accent, mWhite: cloth('#f2ece2'), w: D.wool ? 0.36 : 0.31, y: 0 }); }
  const say = bubble(root), height = (D.hc[1] / 0.74) * unit, lodTall = D.hc[1] * unit * scale;

  // Hareket ölçümünün okuduğu noktalar (bkz. motionprobe.js): pati tabanı, bilek kemiğinin duruştaki parmak kökünün altıdır.
  { const at = (b, r) => (v) => v.set(...place(bones[b], r)), paw = (b, L, s) => [s * L[3][0], 0, L[3][2]];
    root.userData.joints = [['head', head, [0, 0, 0]], ['body', inner, at(B.L, rest[B.L])], ...[['left front', B.FL, D.F, 1], ['right front', B.FR, D.F, -1], ['left hind', B.HL, D.H, 1], ['right hind', B.HR, D.H, -1]].map(([n, b, L, s]) => [`${n} paw`, inner, at(b + 3, paw(b, L, s)), n]), ['tail', inner, at(B.T + NT - 1, rest[B.T + NT - 1])], ['left ear', inner, at(B.EL, add(ea, [0, H.ear.len * hs * 0.8, 0]))], ['right ear', inner, at(B.ER, add(mx(ea), [0, H.ear.len * hs * 0.8, 0]))]]; }

  // ── Poz ──
  const QL = [{}, {}, {}, {}], Lsp = -D.L, sitDrop = Math.max(0.02, D.rump[0] - D.rump[3] * 0.92), lieH = Math.max(0.02, D.rump[0] - D.rump[3] - 0.01), lieF = Math.max(0.02, D.chest[0] - D.chest[3] - 0.01), standH = span.leg, wag0 = spec.wag ?? { dog: 1, cat: 0.35, fox: 0.6, cow: 0.4 }[species] ?? 0.5, bareTail = species === 'mouse' ? 0.35 : species === 'pig' ? 0.25 : 1, W = new THREE.Vector3(), wq = new THREE.Quaternion();
  const chin = [0, D.hc[1] + (H.lip[0] - 0.06) * hs, D.hc[2] + H.lip[1] * hs], jawLow = [0, D.hc[1] + (H.jaw[0] - H.jaw[2]) * hs, D.hc[2] + 0.35 * hs];
  const swing = (arm, sw) => Math.max(1.9 * clamp(((arm ?? 0.12) - 0.12) / 2.4, 0, 1.25), clamp(-(sw ?? 0), 0, 2.4));
  const set = (b, q, p) => { bones[b].q = q; bones[b].p = p; };

  /** Eşyanın çenede tutulduğu yer: kalınlığına göre açılma açısı (ang), kökten uzaklığı (at) ve yönü (dir); uzunluklar baş biriminde. */
  const grab = (kind, size = 0) => { const long = THICK[kind] < 1, th = Math.min(size * (THICK[kind] ?? 1) / (hs * unit * scale), 1), hold = long ? lerp(H.corner, H.reach, 0.62) : H.reach * 0.93, ang = Math.min(GAPE * 1.15, 2 * Math.asin(Math.min(0.6, th * (long ? 0.42 : 0.36) / hold))); return { ang, at: long ? hold : hold + th * 0.32, dir: H.alpha - ang * (long ? 0.5 : 0.36) }; };

  const seed0 = (strSeed(String(spec.seed ?? species)) % 997) / 997, tiltS = seed0 > 0.5 ? 1 : -1, TI = TAIL_IDLE[species] ?? TAIL_IDLE.bear, brAmp = 0.055 * D.belly[2];
  const WRAP = { cat: [1.4, 1.15, 0.35, 0.0, -0.15], fox: [1.25, 1.0, 0.35, 0.05, -0.1] };
  let light = 1;
  const self = {
    root, kind: spec.kind, height: height * scale, lod: { eye: D.hc[1] * unit * scale, head: hs * 2 * unit * scale, fwd: D.hc[2] * unit * scale },
    // info: { kind, size } taşınan eşya. Yuvarlak eşya çenelerin ucunda, uzun eşya ağız köşesinin önünde enine durur; ikisi de açık ağzın açıortayında: gözler hep görünür.
    anchor(mode = 'mouth', info = {}) {
      const A = mode === 'back' ? backA : mouthA; if (mode !== 'back') { const g = grab(info.kind, info.size); mouthA.position.set(0, H.hinge[0] * hs + Math.sin(g.dir) * g.at * hs, H.hinge[1] * hs + Math.cos(g.dir) * g.at * hs); } A.getWorldPosition(W); const ry = root.rotation.y + turn.rotation.y; if (mode !== 'back') wq.copy(head.quaternion);
      return { x: W.x, y: W.y, z: W.z, rotY: ry + (mode === 'back' ? 0 : Math.atan2(2 * (wq.x * wq.z + wq.w * wq.y), 1 - 2 * (wq.x * wq.x + wq.y * wq.y))), size: (mode === 'back' ? D.belly[2] * 2.1 : hs * (THICK[info.kind] < 1 ? 2.3 : 0.92)) * unit * scale, exact: mode !== 'back' };
    },
    apply(p) {
      root.visible = p.visible ?? true;
      const wk = p.walk ?? {}, w = wk.amount ?? 0, ph = wk.phase ?? 0, run = wk.run ? 1 : 0, tm = p.time ?? 0, act = p.act?.type, u = p.act?.u ?? 0, env = p.act?.env ?? 0, f = p.face ?? {}, sit0 = p.sit ?? 0, lean = p.lean ?? 0, graze = p.graze ?? 0, sec = p.sec;
      const m1 = MOOD[f.mood] ?? MOOD.normal, m0 = f.from ? MOOD[f.from] ?? MOOD.normal : m1, mk = f.from ? f.k ?? 1 : 1, m = m1.map((v, i) => lerp(m0[i], v, mk)), wagT = (t, i) => { const g = (q) => Math.sin(tm * q[10] * (wag0 < 0.9 ? 0.55 : 1) - i * 0.55) * q[9]; return lerp(g(m0), g(m1), mk); };
      let aL = swing(p.armL, p.swingL), aR = swing(p.armR, p.swingR); const both = Math.min(aL, aR), rk = NO_REAR[act] ?? 1; if (rk === 0) { aL -= both; aR -= both; }
      const rear = clamp(both / 1.3) * rk * (1 - w), one = clamp(Math.max(aL, aR) / 1.5) * (1 - rear) * (1 - w), leap = act === 'jump' || act === 'hop' || act === 'spin' ? clamp(both / 2) : 0, lieA = act === 'sleep' ? env : 0;
      // Geyik, inek, koyun köpek gibi oturmaz: bacaklarını altına katlar (baş dik kalır). Yatış sıralıdır: köpek önce arkasını, geyik önce önünü indirir.
      const fold = D.sit === 'fold' ? sit0 : 0, sit = sit0 - fold, lie = Math.max(lieA, fold), lie1 = ss(0, 0.65, lie), lie2 = ss(0.35, 1, lie), lieFr = D.sit === 'fold' ? lie1 : lie2, lieHi = D.sit === 'fold' ? lie2 : lie1;
      const roll = (p.tilt ?? 0) + Math.max(0, -lean - 0.3) * 1.75, down = clamp(Math.abs(roll) / 1.4), bow = clamp(Math.max(0, lean - 0.08 * w) * 2) * (act === 'sad' ? 0.2 : 1) * (1 - rear);

      // Yürüyüş: patiler motion.js'in adım planını izler. Tavşan ve fare sıçrar: arka ayaklar birlikte basar, basma payı gerçek yola göre ayarlanır (kaymaz).
      const plan = wk.plan ?? null, G0 = QUAD_GAITS[wk.quadGait] ?? (run ? QUAD_GAITS.gallop : QUAD_GAITS.trot), wd = plan ? 1 : w; let Q = plan && wk.duty ? { ...G0, duty: wk.duty } : G0, F = ((wk.F ?? standH * unit * 0.4) / unit) * wd; const gal = G0 === QUAD_GAITS.gallop || hop;
      if (hop) { const cyc = F * 2 / (wk.duty ?? Q.duty), d = clamp((standH * 1.3) / Math.max(1e-6, cyc), 0.18, 0.46); Q = { at: [0, 0.46, 0.0, 0.54], duty: d, lift: 0.26, bob: 0.30, pitch: 0.20 }; F = cyc * d * 0.5; }
      const lift = hop ? 0.26 : { walk: 0.16, trot: 0.22, gallop: 0.30 }[G0 === QUAD_GAITS.walk ? 'walk' : G0 === QUAD_GAITS.trot ? 'trot' : 'gallop']; for (let i = 0; i < 4; i++) { quadLeg(ph, i, Q, F, QL[i], plan); QL[i].k = QL[i].h / Q.lift; }
      const beat = (o) => Math.sin(ph - o), air = gal ? Math.max(0, beat(hop ? 1.9 : 2.1)) : 0, dyB = ((gal ? (hop ? 0.24 : 0.12) * (air * air * 1.5 - (hop ? 0.02 : 0.35)) : G0 === QUAD_GAITS.trot ? 0.030 * Math.sin(ph * 2 - 0.9) : 0.012 * Math.sin(ph * 4)) - 0.55 * (standH - Math.sqrt(Math.max(0.05, standH * standH - F * F)))) * w * (0.4 + 0.6 * clamp(F / (standH * 0.5)));

      // Omuz ve kalça basan bacağın üstünden geçerken yükselir (ters sarkaç): pati eklemin tam altındayken en yüksek, basış ve kalkışta en alçak.
      const gr = (a, b) => { let d = 1e9; for (const i of [a, b]) if (QL[i].stance) d = Math.min(d, Math.abs(QL[i].d)); return d > 1e8 ? 0 : 0.55 * w * (Math.sqrt(Math.max(0.05, standH * standH - d * d)) - Math.sqrt(Math.max(0.05, standH * standH - F * F))); }, riseH = gal ? 0 : gr(0, 2), riseF = gal ? 0 : gr(1, 3);
      // Gövde: kalça ve göğüs yükseklikleri omurganın eğimini verir.
      let dF = clamp(Math.max(bow * 0.75, lieFr, 0)) * lieF; const dH = Math.max(sit * sitDrop, rear * 0.30 * D.hipM[1], one * 0.18 * sitDrop, lieHi * lieH), stretch = act === 'stretch' ? env : 0; dF = Math.max(dF, stretch * 0.62 * lieF);
      const yaw = Math.atan2(Math.sin(p.rotY ?? 0), Math.cos(p.rotY ?? 0)), cheat = (wk.cheat ?? quadCheat(yaw, w)) * (1 - down) * (1 - graze) /* yerken baş kameraya dönmez: ağız yiyeceğin üstünde kalır */, tn = wk.turn, idle = act || tn ? 0 : (1 - Math.min(1, w * 4)) * (1 - sit0) * (1 - lie) * (1 - graze) * (1 - clamp((f.mouth ?? 0) * 4)), /* boşta: ağırlık bir yandan öbürüne geçer, baş ara sıra çevreye bakar (zamanın saf işlevi) */ shiftX = idle * 0.034 * standH * Math.sin(tm * 0.52 + 0.7 + seed0 * 6) * ss(-0.5, 0.5, Math.sin(tm * 0.23 + 2.1 + seed0 * 9)), [gu, gk] = now(tm, 5.2, 1.9, seed0 + 0.31), glance = gu < 0 ? 0 : ss(0, 0.2, gu) * (1 - ss(0.78, 1, gu)) * (gk < 0.5 ? -1 : 1) * (0.22 + 0.22 * gk) /* ara sıra bir yana bakar, bakışı tutar, döner */, hy = (p.headYaw ?? 0) - cheat + idle * glance, up0 = (1 - sit0) * (1 - lie) * (1 - graze), crouch = m[13] * up0 * (1 - rear) /* korkan hayvan yere yaklaşır, uykulu çöker */, hz = (p.headTilt ?? 0) + m[14] * tiltS * (0.8 + 0.2 * Math.sin(tm * 0.7 + seed0 * 5)) * (1 - graze) * (1 - lieA);
      let toss = 0; if (act === 'throw') toss = 0.3 * Math.sin(Math.PI * clamp(u / 0.375) * 0.5) - 0.75 * Math.sin(Math.PI * clamp((u - 0.375) / 0.3)); if (act === 'give') toss = 0.3 * Math.sin(Math.PI * clamp(u)); if (act === 'catch') toss = -0.25 * Math.sin(Math.PI * clamp(u));
      const hp = (p.headPitch ?? 0) + toss + graze * 0.62 - lie * 0.02 + m[15] * (1 - graze) * (1 - lieA) * (1 - 0.5 * w), gait = (G0 === QUAD_GAITS.walk ? 0.035 : 0.05) * Math.sin(ph * (gal ? 1 : 2) + 0.6) * w, breath = 0.5 * (p.breath ?? 0);
      const torso = (dF) => {
        const pitch = gal ? -Q.pitch * Math.cos(ph - 0.5) * w : 0.02 * Math.sin(ph * 2) * w, th = Math.asin(clamp((dF - dH) / Lsp, -0.9, 0.9)) - rear * 0.80 - one * 0.06 + clamp(lean, -0.3, 0) * 0.5 + pitch, arch = (gal ? 0.20 * Math.cos(ph + 0.4) * w : 0) + 0.16 * sit * (D.sit === 'bunny' ? 1.6 : 1) + 0.24 * lie - 0.18 * stretch;
        const sway = w * 0.05 * Math.sin(ph) * (gal ? 0 : 1), wagH = 0.12 * wagT(tm, 0) * wag0 * (1 - w) * up0 /* sevinçle sallanan kuyruk kalçayı da sallar */, qP = qmul(qy(sway + wagH), qmul(qx(th - arch), qz(0.05 * w * Math.sin(ph + 1) * (gal ? 0 : 1) + shiftX / standH * 1.1 /* ağırlık bir yana geçince kalça o yana yatar */))), qC = qmul(qy(-sway * 0.8), qmul(qx(th + arch * 0.7), qz(-0.04 * w * Math.sin(ph + 1) * (gal ? 0 : 1)))), v = qrot(qx(th), [0, D.shM[1] - D.hipM[1], Lsp]), y0 = D.hipM[1] - dH + dyB + riseH - crouch * standH;
        const pz = lerp(D.shM[2] - v[2], D.hipM[2], rear), Pp = [shiftX, y0, pz], Cp = add(Pp, [v[0], v[1] + riseF - riseH, v[2]]); set(B.P, qP, Pp); set(B.C, qC, Cp); set(B.L, qslerp(qP, qC, 0.5), add(mix3(Pp, Cp, 0.5), [0, 0.30 * arch * Lsp * 0.5, 0])); return th;
      };
      const neck = (np, hq) => { const y1 = clamp(hy, -1.3, 1.3); set(B.N1, qmul(qy(y1 * 0.25), qx(np * 0.75)), place(bones[B.C], D.n0)); set(B.N2, qmul(qy(y1 * 0.60), qx(np)), place(bones[B.N1], mid)); set(B.H, hq, place(bones[B.N2], jh)); };
      let th = torso(dF), headQ = qmul(qy(hy), qmul(qx(hp), qz(hz))); const low = (tgt, pt, max) => { let a = 0, b = max; for (let i = 0; i < 9; i++) { const c = (a + b) / 2; neck(c, headQ); if (place(bones[B.H], pt)[1] > tgt) a = c; else b = c; } return (a + b) / 2; };
      let np = th * 0.22 + 0.30 * clamp(hp, -0.6, 0.9) * (1 - graze) + m[12] * (1 - w * 0.6) + gait + bow * 0.55 + run * 0.35 * w - 0.10 * rear + breath * 0.012 + stretch * 0.1;
      const gnd = 0.03 + (p.grazeY ?? 0) / (unit * scale); if (graze > 0) { neck(1.75, headQ); const gap = place(bones[B.H], chin)[1] - gnd; if (gap > 0) { dF = Math.max(dF, graze * Math.min(gap * 1.1, lieF * 0.62)); th = torso(dF); neck(1.75, headQ); const g2 = place(bones[B.H], chin)[1] - gnd; if (g2 > 0) headQ = qmul(qy(hy), qmul(qx(hp + graze * Math.min(0.75, g2 / (hs * 0.8))), qz(hz))); /* uzun bacaklı hayvan (geyik) boynuyla yetişemezse başını dikine indirir: otlayan geyiğin burnu yere bakar */ } np = lerp(np, low(gnd, chin, 1.75), graze); }
      if (lieA > 0) np = lerp(np, low(0.02 + D.fur.muzzle, jawLow, 1.6), lieA);
      neck(np, headQ);

      // Bacaklar: patinin yeri → bilek/topuk → iki kemik.
      const dl = w > 0 && wk.dir != null ? Math.atan2(Math.sin(wk.dir - yaw), Math.cos(wk.dir - yaw)) * Math.min(1, w * 3) : 0, sd = Math.sin(dl), cd = Math.cos(dl), Pz = bones[B.P].p[2], C = bones[B.C], clap = act === 'clap' ? 0.5 - 0.5 * Math.cos(u * Math.PI * 6) : 0;
      for (const [i, base, h, s, arm] of [[1, B.FL, 0, 1, aL], [3, B.FR, 0, -1, aR], [0, B.HL, 1, 1, 0], [2, B.HR, 1, -1, 0]]) {
        const L = LEG[h], G = QL[i], J0 = L.J, jy = lift * (h ? 0.58 : 1) * G.k * (plan ? Math.min(1, w * 3) : w), x = J0[3][0]; let e = [s * x + G.d * sd * wd, J0[3][1] + jy, J0[3][2] + G.d * cd * wd - (h ? (hop ? 0.15 : D.gait.scurry ? 0.13 : 0) : 0) * w], flat = 0, phi = (Math.max(0, -G.d) / Math.max(0.05, standH)) * 0.75 * w + G.k * w * (h ? 0.55 : 0.75), curl = (h ? 0.7 : 1.05) * G.k * w;
        if (tn) { const g = (s > 0) === !!h ? 0 : 1, d = tn.d[g], o = plantShift(e[0], e[2] - D.hc[2], span.head, d, cheat, tn.c[g] * (1 - down)); e[0] += o[0]; e[2] += o[1]; e[1] += 0.16 * tn.k[g]; curl += 0.5 * tn.k[g]; } // gövde dönerken basan pati yerinde kalır
        if (h) { const q = Math.max(sit * (1 - lie), lie); if (q > 0) { flat = q; e = [s * lerp(x, x * 1.10 + 0.010, q), e[1], lerp(e[2], Pz + Math.hypot(...L.up) * 0.92 - 0.02, q)]; } if (rear > 0) { e[2] = lerp(e[2], J0[3][2] + 0.10, rear); } }
        else { if (lie > 0 || stretch > 0) { const q = Math.max(lie, stretch); flat = q * (lie > stretch ? 1 : 0.6); e[2] = lerp(e[2], C.p[2] + 0.40, q); } e[2] += 0.12 * bow + 0.06 * graze * (dF / lieF); if (p.gnaw && s > 0 && graze > 0) { const c = place(bones[B.H], chin); e = mix3(e, [c[0] + 0.10, J0[3][1] + 0.05, c[2] - 0.12], graze); curl += 0.3 * graze; } /* kemik bir ön patinin altında tutulur, çene ucunu kemirir */ /* yerken patiler omzun altında kalır: göğüs iki ön bacağın arasına iner, dirsekler geriye bükülür (ileri uzatılan düz bacak oyuncak gibi duruyordu) */ /* yerken patiler omzun altında kalır: göğüs iki ön bacağın arasına iner, dirsekler geriye ve yukarı bükülür (ileri uzatılan düz bacak oyuncak gibi duruyordu) */
          const r = ss(0.02, 0.55, arm) * (1 - w); if (r > 0) { const t = clamp(arm / 1.9, 0, 1.2), g = add(C.p, [s * (x * (1 - 0.75 * clap) + 0.02), -0.40 + 0.46 * t, 0.26 + 0.16 * t]); e = mix3(e, g, r); phi += 0.55 * r; curl += 0.75 * r * (1 - 0.6 * t); } }
        if (leap > 0) { e = add(e, h ? [0, 0.02, -0.22] : [0, 0.10, 0.22], leap); phi += (h ? 0.9 : -0.2) * leap; curl += (h ? 0.8 : 0.4) * leap; } if (down > 0) { e = add(e, [0, 0.16, h ? 0.10 : -0.06], down); phi += 0.4 * down; curl += 0.4 * down; }
        const a = place(bones[h ? B.P : B.C], h && s > 0 ? J0[0] : h ? mx(J0[0]) : s > 0 ? J0[0] : mx(J0[0])), q = qmul(qy(dl), qx(phi - (L.beta - 0.16) * flat)), up = qrot(q, [s * L.up[0], L.up[1], L.up[2]]), an = add(e, up), dv = sub(an, a), dl0 = Math.hypot(...dv), mn = h ? L.L0 * (hop || D.gait.scurry ? 1.08 : 0.97) * clamp(G.k * 3) * w * (1 - rear) * (1 - leap) : 0, low = dl0 < mn ? add(a, dv, mn / dl0) : an, K = reach(a, low === an ? an : [low[0], Math.max(low[1], lerp(Math.min(an[1], J0[3][1] + Math.max(L.up[1], up[1])), an[1], 0.6)), low[2]], // uzatılan bacak zemine girmez
          L.l1, L.l2, [s * (h ? 0.10 + Math.max(0.60 * sit, 0.35 * lie) /* otururken dizler yana açılır: öne bakan diz göğsün önünde kalkmış bir pati gibi okunuyordu */ : 0.12), L.pole[1], L.pole[2]]), ank = K.end, toe = sub(ank, up), pole = [s, 0, 0]; // eksen yana bakar: but yatay olunca da burulmaz

        const mir = (v) => (s > 0 ? v : qinvX(v)); set(base, qmul(frameQ(sub(K.mid, a), pole), mir(L.q[0])), a); set(base + 1, qmul(frameQ(sub(ank, K.mid), pole), mir(L.q[1])), K.mid); set(base + 2, q, ank); set(base + 3, qmul(qy(dl), qx(curl)), toe);
      }

      // Kulaklar ve kuyruk: ruh hâli + gövdeyi gecikmeyle izleme (p.sec).
      const perk = m[7], Sf = sec?.f ?? [0, 0], Ss = sec?.s ?? [0, 0], Sy = sec?.y ?? [0, 0], Sw = sec?.yaw ?? [0, 0], tw = act === 'shake' ? 0.5 * Math.sin(u * 40) * env : 0, hang = H.ear.type === 'flop' ? 1 : 0;
      for (const [b, s] of [[B.EL, 1], [B.ER, -1]]) { const back = 0.75 * Math.max(0, -perk) * (hang ? 0.2 : 1) - 0.10 * Math.max(0, perk), out = 0.42 * Math.max(0, -perk) * (hang ? -0.2 : 1) - 0.08 * Math.max(0, perk) - hang * (0.22 * Math.max(0, perk) + clamp(Sy[0] * 2.5, 0, 0.8)), [fu, fk] = now(tm, 3.1 + 0.9 * seed0, 0.26, seed0 + (s > 0 ? 0.13 : 0.61)), flick = fu < 0 ? 0 : (hang ? 0.35 : 0.85) * Math.sin(fu * Math.PI * (fk > 0.55 ? 2 : 1)) ** 2; /* birkaç saniyede bir kulak seğirir (bazen iki kez), iki kulak ayrı ayrı */
        set(b, qmul(bones[B.H].q, qmul(qz(-s * (out + flick * 0.5) - lim(Ss[hang] * 1.6 + Sw[hang] * 0.3, 0.4) + tw), qx(-back - lim(-Sf[hang] * 1.4, 0.5)))), place(bones[B.H], bones[b].r)); }
      const [tu, tk] = now(tm, TI[0], TI[1], seed0 + 0.47), tEv = tu < 0 ? 0 : TI[2] * (0.6 + 0.4 * tk) * Math.sin(tu * Math.PI) * Math.sin(tu * Math.PI * 2 * TI[3]) * (1 - w) * (1 - lieA) * clamp(1 + m[8] * 1.2) * (1 - clamp(m[9] * 2.5)) /* korkmuş ya da zaten sallayan hayvan ayrıca çırpmaz */; { let q = bones[B.P].q, at = place(bones[B.P], D.tj[0]); const t0 = th, total = (m[8] * 1.15 + 0.25 * run * w - 0.3 * lie) * bareTail - t0 * 0.7 + lim(Sf[1] * 1.6 - Sy[1] * 1.4, 0.6); for (let i = 0; i < NT; i++) { const k = [0.42, 0.24, 0.16, 0.10, 0.08][i], tI = i >= TI[4] ? tEv * (i ? 1 : 0.6) + TI[5] * Math.sin(tm * 0.9 + seed0 * 7 - i * 0.6) * (1 - w) : 0, wrap = WRAP[species], curlB = wrap && sit > lie ? sit * wrap[i] /* oturan kedi ve tilki kuyruğunu gövdesinin yanından ayaklarına dolar: dönüş kökte keskindir, yoksa kuyruk yana açılan geniş bir kanca olur */ : (sit || lie) ? 0.30 * Math.max(sit, lie) * (D.tail.len > 0.6 ? 1 : 0) * (i > 0 ? 1 : 0.4) : 0; q = qmul(qmul(qy((wagT(tm, i) * wag0 * (i ? 0.45 : 0.9) + tI + 0.07 * w * Math.sin(ph - i * 0.6) - lim(Sw[1] * 0.5 + Ss[1] * 1.5, 0.5) * 0.4 + curlB) * (D.tail.curl ? 0.4 : 1)), q), qx(total * k));
        let d = norm(qrot(q, sub(D.tj[i + 1], D.tj[i]))); const flo = D.tail.r[i + 1] * 0.9 + 0.012 + (D.tail.bare ? 0 : D.fur.tail * 0.3); if (at[1] + d[1] * tailL < flo) { const y = clamp((flo - at[1]) / tailL, -0.95, 0.95), z = wrap && i > 0 ? lerp(Math.min(d[2], -0.35), d[2], ss(0.2, 0.8, sit)) /* otururken dolanan kuyruk öne geçebilir; geçiş yumuşaktır */ : Math.min(d[2], -0.35), g = Math.max(1e-3, Math.hypot(d[0], z)), c = Math.sqrt(1 - y * y); d = [d[0] / g * c, y, z / g * c]; } /* yerde hep arkaya uzanır: dik inen kuyruk öne arkaya atlamaz */ set(B.T + i, qmul(frameQ(d, qrot(q, X)), tailQ[i]), at); at = add(at, d, tailL); } }

      if (curlG) { const b = bones[B.T + NT - 1]; curlG.position.set(...place(b, D.tj[NT - 1])); curlG.quaternion.set(...bones[B.P].q); curlG.rotation.y += 0.35 * wagT(tm, 1) + tEv; curlG.rotation.x += 0.25 + 0.3 * m[8]; }

      // Yüz
      const blink = clamp(f.blink ?? 0), talk = clamp((f.mouth ?? 0) * 3), open = clamp(Math.max(m[11] * (1 - talk), (f.mouth ?? 0) * TALK[species] * (1 + 0.25 * (f.vis?.w ?? 0)) + 0.02, p.hold?.k ? (grab(p.hold.kind, p.hold.size).ang / GAPE) * p.hold.k : 0), 0, 1.25), snarl = clamp(m[4]), show = Math.max(0.75 * snarl, H.teeth === 'buck' ? ss(0.05, 0.20, open) : ss(0.26, 0.50, open) /* kemirgenin iki kesici dişi ağız aralanınca görünür */) * (1 - 0.45 * talk * (1 - snarl)); // show: dişlerin dudaktan ne kadar göründüğü
      const wide = f.vis?.w ?? 0, br = f.brow, bi = br ? br.raise * 0.8 + br.slant * 0.9 : m[5], bo = br ? br.raise * 0.8 - br.slant * 0.5 : m[6], up = E.h[0] * m[0], lo = E.h[1] * m[1] * (1 + 0.06 * open);
      U.uMo.value.set(m[3] * (1 - 0.3 * talk) + 0.35 * wide * talk, m[4] * (1 - 0.5 * talk), clamp(bi, -1.2, 1.2), clamp(bo, -1.2, 1.2)); for (const L of U.uLid.value) L.set(lerp(up, -lo * 0.62, blink), lerp(lo, lo * 0.70, blink), E.w, E.cant + m[2]);
      const gx = clamp(f.lookX ?? 0, -1, 1) * 0.30, gy = -clamp(f.lookY ?? 0, -1, 1) * 0.22, toe = 0.10 + 0.16 * E.dir[0]; U.uGaze.value[0].set(gx - toe, gy); U.uGaze.value[1].set(-gx - toe, gy); U.uIris.value.y = E.pupil[0] * clamp(f.pupil ?? 1, 0.7, 1.35); { const dim = 1 - ss(0.12, 0.85, light), slit = E.pupil[1] < 0.7; U.uIris.value.y = E.pupil[0] * clamp((f.pupil ?? 1) * (1 + (slit ? 0.16 : 0.10) * dim), 0.7, 1.5); U.uIris.value.z = slit ? lerp(lerp(E.pupil[1], 0.95, dim), 0.95, ss(1.02, 1.3, f.pupil ?? 1)) : E.pupil[1]; } /* ışık azaldıkça göz bebeği büyür; kedinin yarığı gece yuvarlaktır (setLight) */ /* kedinin yarığı büyüyünce yuvarlanır */
      set(B.J, qmul(bones[B.H].q, qx(-GAPE * (1 - open) - 0.05 * (1 - Math.min(1, open * 4)))), place(bones[B.H], rest[B.J])); jaw.rotation.x = GAPE * open; tongue.visible = open > 0.05; tongue.position.set(0, -jaw.position.y - 0.10 * hs * (p.lick ?? 0) + 0.035 * hs * ss(0.45, 1, open), -jaw.position.z + 0.42 * hs * (p.lick ?? 0)); /* geniş açılınca (miyav) dil biraz kalkar */ teeth[0].visible = show > 0.03; teeth[1].visible = show > 0.03 && species !== 'pig' && species !== 'mouse'; /* kısa çenede alt dişler dudağın arkasında kalır */ const tuck = 0.10 * hs * (1 - show); teeth[0].position.set(0, tuck, 0); teeth[1].position.set(0, -jaw.position.y - tuck, -jaw.position.z);

      // Yerleştir
      root.position.set(p.x ?? 0, (p.y ?? 0) * scale, p.z ?? 0); root.rotation.y = p.rotY ?? 0; turn.rotation.y = cheat; const [sx, sy, sz] = squashScale(p.squash ?? 1); rig.scale.set(sx * unit, sy * unit, sz * unit); rig.rotation.set(0, 0, roll + (wk.bank ?? 0)); rig.position.y = Math.abs(Math.sin(roll)) * D.belly[2] * 0.95 * unit;
      const hb = bones[B.H]; head.position.set(...place(hb, D.hc)); head.quaternion.set(...hb.q); neckG.position.set(...bones[B.N2].p); neckG.quaternion.set(...qslerp(bones[B.N1].q, bones[B.N2].q, 0.5)); { const l = bones[B.L], q = place(l, [0, D.back[0] + D.fur.trunk * 0.5, l.r[2]]); backA.position.set(...q); }
      const hi = qinv(hb.q); for (let i = 0; i < NB; i++) { local[i].q = qmul(hi, bones[i].q); local[i].p = add(qrot(hi, sub(bones[i].p, hb.p)), hb.r); }
      U.uHs.value.y = brAmp * (p.breath ?? 0); /* böğür solukla açılır kapanır */
      dualQuats(bones, uBody); dualQuats(local, uHead); for (const k of pelts) { k.lod.tall = lodTall; k.lod.unit = D.hc[1]; k.lod.far = !!p.far; if (p.bake) k.bake(); }
      say(p.emote, 0.5, (D.hc[1] + hs * (H.ear.type === 'long' ? 2.4 : 1.7)) * unit, span.head * unit);
    },
  };
  // Yakın çekim başın gerçek yerini ister: verilen duruşta başın ortası ile burun ucu (kökün bağlı olduğu uzayda). Duruşu uygular; çağıran sonra kendi duruşunu uygular.
  self.lod.at = (p) => { self.apply(p); const out = []; for (const q of [[0, 0, 0.25 * hs], [0, H.nose[0] * hs, (H.nose[1] + H.nose[4]) * hs], [0, 0.85 * hs, -0.1 * hs]]) { W.set(q[0], q[1], q[2]); for (const o of [head, inner, turn, rig, root]) { o.updateMatrix(); W.applyMatrix4(o.matrix); } out.push([W.x, W.y, W.z]); } return out; };
  self.setLight = (k) => { light = clamp(k ?? 1); }; // setin ışık düzeyi (0 gece … 1 gündüz): film.js oyuncuyu kurarken verir
  return self;
}
/** Dönüşün x'te aynalanmışı (sağ bacak). */
const qinvX = (q) => [q[0], -q[1], -q[2], q[3]];
