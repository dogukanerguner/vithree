// Hareketin ölçümü: her karede oyuncuların eklemleri, eşyaların yeri ve kamera okunur. Çizim yapılmaz; yalnız kameralar yerleştirilir ve pozlar
// uygulanır. Bu dosya okur, yorum yapmaz: kurallar motionlint.js'tedir (saf, node'da da çalışır). `vithree lint` ikisini birlikte kullanır.
import * as THREE from 'three';
import { personStride } from './person.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3();
/** Kaydı okunan nokta: [ad, bağlı olduğu Object3D, yerel nokta ya da onu veren işlev, ayak?]. Karakterler bunu root.userData.joints ile verir. */
const ownJoints = (ch) => ch.root.userData.joints ?? null;

/** Kemiği gölgelendiricide yaşayan ağın canlı kemik sayıları (çift kuaterniyon): derinlik malzemesinin bildirdiği `uB`. Yoksa null. */
function boneData(mesh) {
  const m = mesh.customDepthMaterial;
  if (!m?.onBeforeCompile) return null;
  const stub = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  try { m.onBeforeCompile(stub); } catch { return null; }
  return stub.uniforms.uB?.value ?? null;
}
/** b kemiğinin, duruştaki r noktasını götürdüğü yer. */
function boned(Q, b, r, out) {
  const o = b * 8, x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3], a = Q[o + 4], c = Q[o + 5], d = Q[o + 6], e = Q[o + 7];
  const ax = 2 * (y * r[2] - z * r[1]), ay = 2 * (z * r[0] - x * r[2]), az = 2 * (x * r[1] - y * r[0]);
  return out.set(r[0] + w * ax + y * az - z * ay + 2 * (w * a - e * x + y * d - z * c), r[1] + w * ay + z * ax - x * az + 2 * (w * c - e * y + z * a - x * d), r[2] + w * az + x * ay - y * ax + 2 * (w * d - e * z + x * c - y * a));
}
/**
 * İnsanın noktaları. Kemikler person-body.js → B sırasındadır; duruş noktaları boyun oranıdır (kemiğe bağlı herhangi bir nokta hareketi ölçmeye yeter).
 * Eller, kendi ağlarının yerinden okunur.
 */
function personJoints(ch, spec) {
  const head = ch.root.userData.head, rig = head.parent, meshes = rig.children.filter((m) => m.isMesh && m.bake), datas = meshes.map(boneData), Q = datas.find(Boolean);
  if (!Q) return null;
  const H = personStride({ ...spec, scale: 1 }).hip / 0.036, x = 0.054 * H, hands = meshes.filter((m, i) => datas[i] && datas[i] !== Q), at = (b, r) => (v) => boned(Q, b, r.map((k, i) => (i || Math.abs(k) > 1e-9 ? k : 0)), v);
  const L = [['head', head, [0, 0, 0]], ['hips', rig, at(0, [0, 0.50 * H, 0])], ['chest', rig, at(2, [0, 0.72 * H, 0])]];
  hands.slice(0, 2).forEach((m, i) => L.push([i ? 'right hand' : 'left hand', m, [0, -0.045 * H, 0]]));
  for (const [s, name, o] of [[1, 'left', 0], [-1, 'right', 4]]) {
    L.push([`${name} elbow`, rig, at(4 + o, [s * 0.19 * H, 0.70 * H, 0])], [`${name} knee`, rig, at(11 + o, [s * x, 0.28 * H, 0])]);
    L.push([`${name} heel`, rig, at(13 + o, [s * x, 0, -0.036 * H]), name], [`${name} ball`, rig, at(13 + o, [s * x, 0, 0.062 * H]), name]);
  }
  return L;
}
/** İskeletli model: bütün kemiklerin kökü (en çok 40). */
function modelJoints(ch) {
  const L = [];
  ch.root.traverse((o) => { if (o.isBone && L.length < 40) L.push([o.name || `bone ${L.length + 1}`, o, [0, 0, 0]]); });
  return L.length ? L : null;
}
/** Oyuncunun ölçülen noktaları: [[ad, nesne, nokta | işlev, ayak adı?], …]. */
export function jointsOf(ch, spec = {}) {
  if (spec.kind === 'person') return personJoints(ch, spec) ?? [['body', ch.root, [0, 0, 0]]];
  const own = ownJoints(ch); if (own) return own;
  if (spec.kind === 'model') { const m = modelJoints(ch); if (m) return m; }
  return [['body', ch.root, [0, 0, 0]], ['top', ch.root, [0, (ch.height ?? 0.6) * 0.8, 0]]];
}
const put = (P, o, j, W) => { const [, obj, at] = j; if (typeof at === 'function') at(_v); else _v.set(at[0], at[1], at[2]); _v.applyMatrix4(obj.matrixWorld); if (W) W.toLocal(_v); P[o] = _v.x; P[o + 1] = _v.y; P[o + 2] = _v.z; };

/**
 * Bir çizgi filmin bütün karelerinin kaydı. comp: kurulmuş (mount edilmiş) kompozisyon. Döner: null (senaryo değilse) ya da
 * { fps, frames, aspect, shots: [{ f0, f1, type, on, via, scene, fov }], cam: kare başına [x, y, z, bakış yönü x, y, z, görüş açısı, sarsıntı],
 *   actors: { ad: { kind, prop, h, names, feet: { ad: [nokta sırası…] }, P: kare × nokta × 3, vis, ground, walk, mouth, say, act, gaze } } }.
 * Uzunluklar sahne birimidir (dünyada yerel birim). Son çizilen kareye dokunmaz: çağıran, ardından istediği kareyi yeniden çizer.
 */
export function sampleMotion(comp, { from = 0, to = comp.durationInFrames - 1 } = {}) {
  const sp = comp.screenplay;
  if (!sp?.scenes?.every((C) => C.probe)) return null;
  const fps = comp.fps, N = comp.durationInFrames, shots = sp.scenes.flatMap((C, scene) => C.shots.map((s, k) => ({ C, k, scene, f0: Math.round(s.t * fps), type: s.frame?.type ?? 'wide', on: s.frame?.on ?? [], via: k === 0 ? C.via : s.via, glide: !!s.frame?.glide, orbit: !!s.spec?.orbit, t0: s.t })));
  shots.forEach((s, i) => { s.f1 = (shots[i + 1]?.f0 ?? N) - 1; });
  const cam = new Float32Array(N * 8), actors = {};
  for (const [si, C] of sp.scenes.entries()) for (const n of C.names) {
    const a = C.actors[n], ch = C.probe.chars[n], J = jointsOf(ch, a.spec);
    let A = actors[n];
    if (!A) {
      A = actors[n] = { kind: a.spec.kind ?? 'robot', prop: a.isProp, h: ch.height ?? 1, head: ch.lod?.head ?? null /* gerçekçi hayvanın başının eni (dünya birimi) */, r: C.radii?.[n] ?? 0.4, scale: a.spec.scale ?? 1, names: J.map((j) => j[0]), feet: {}, P: new Float32Array(N * J.length * 3), vis: new Uint8Array(N), ground: new Float32Array(N), walk: new Float32Array(N), gait: new Array(N), mouth: new Float32Array(N), blink: new Float32Array(N), gaze: new Float32Array(N * 2), act: new Array(N), held: new Array(N), J: [] };
      J.forEach((j, i) => { if (j[3]) (A.feet[j[3]] ??= []).push(i); });
    }
    A.J[si] = J;
  }
  for (const [si, C] of sp.scenes.entries()) {
    const last = {}, undo = [];
    for (const n of C.names) { const ch = C.probe.chars[n], was = ch.apply; ch.apply = (p) => { last[n] = p; was.call(ch, p); }; undo.push(() => { ch.apply = was; }); }
    try {
      for (const s of shots) if (s.C === C) for (let f = Math.max(from, s.f0); f <= Math.min(to, s.f1); f++) {
        const t = f / fps, c = C.probe.at(s.k, t), o = f * 8;
        c.getWorldDirection(_d);
        cam.set([c.position.x, c.position.y, c.position.z, _d.x, _d.y, _d.z, c.fov, (C.shakes ?? []).some((x) => t >= x.t && t - x.t < 0.9) ? 1 : 0], o);
        for (const n of C.names) {
          const A = actors[n], J = A.J[si], p = last[n] ?? {}, a = C.actors[n];
          A.vis[f] = p.visible === false ? 0 : 1;
          for (let i = 0; i < J.length; i++) put(A.P, (f * J.length + i) * 3, J[i], C.probe.W);
          A.ground[f] = C.ground ? C.ground(p.x ?? 0, p.z ?? 0) : 0;
          if (a.isProp) { let e = null; for (const x of a.attach) if (t >= x.t) e = x; A.held[f] = e?.to ?? null; continue; }
          A.walk[f] = p.walk?.amount || p.walk?.few || 0; A.gait[f] = A.walk[f] > 0 ? p.walk.quadGait && a.leg?.quad ? p.walk.quadGait : p.walk.gait ?? 'walk' : null;
          A.mouth[f] = p.face?.mouth ?? 0; A.blink[f] = p.face?.blink ?? 0; A.gaze[f * 2] = (p.rotY ?? 0) + (p.headYaw ?? 0) + (p.face?.lookX ?? 0) * 0.4; A.gaze[f * 2 + 1] = (p.headPitch ?? 0) + (p.face?.lookY ?? 0) * 0.3;
          A.act[f] = p.act?.type ?? ((p.sit ?? 0) > 0 && p.sit < 1 ? 'sit' : null);
        }
      }
    } finally { undo.forEach((u) => u()); }
  }
  for (const n in actors) delete actors[n].J;
  return { fps, frames: N, aspect: comp.width / comp.height, shots: shots.map(({ C, ...s }) => s), cam, actors };
}
