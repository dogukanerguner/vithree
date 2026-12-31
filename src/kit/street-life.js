// Sokağın kıpırtısı: güvercinler, baca dumanı, çeşmenin suyu, yağmurun sıçraması ve saçaktan damlaması; bir de "üstü açık mı" haritaları. Her şeyin yeri
// zamanın kapalı biçimli işlevidir: kareler her sırada çizilebilir, hiçbir şey birikmez.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { Kit, mat, clamp, lerp, ss } from './interior-kit.js';


const HEIGHT_MAT = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vY; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, vY, vY, 1.0); }' });
/** Yukarıdan bakan kamera: [x0, z0] köşesinden w × d; doku (u, v) = (x − x0, z − z0) / boy. */
const above = (x0, z0, w, d, top = 40) => { const c = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, top + 6); c.up.set(0, 0, 1); c.position.set(x0 + w / 2, top, z0 + d / 2); c.lookAt(x0 + w / 2, 0, z0 + d / 2); c.projectionMatrix.elements[0] *= -1; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld(); return c; };
const target = (n, m) => new THREE.WebGLRenderTarget(n, m, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
/** Duran geometrinin en üst yüzeyi (yükseklik haritası): kar ve yağmur bunun altına inmez. Döner: { texture, box: Vector4(x0, z0, 1/w, 1/d), dispose }. */
export function roofMap(renderer, meshes, [x0, z0, w, d], px = 640) {
  const rt = target(px, Math.round((px * d) / w)), cam = above(x0, z0, w, d), sc = new THREE.Scene(), m = HEIGHT_MAT(), was = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha();
  for (const g of meshes) { const k = new THREE.Mesh(g.geometry, m); k.frustumCulled = false; sc.add(k); }
  renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(was); renderer.setClearColor(col, al); m.dispose();
  return { texture: rt.texture, box: new THREE.Vector4(x0, z0, 1 / w, 1 / d), dispose: () => rt.dispose() };
}
/** Oyuncuların ve taşıdıkları şemsiyenin en üst yüzeyi: her karede, yalnız yağarken (katman: oyuncular). */
export function crewMap(renderer, scene, layer = 3, size = 9, px = 160) {
  // Derinlik olarak çizilir (yukarıdan bakan dik kamerada derinlik = yükseklik) ve yağış gölgelendiricisinde çözülür (decode: [çarpan, taban]).
  // Köşeleri gölgelendiricide yerleşen ağlar (insan: person-pose.js → PosedMesh) kendi gölge malzemeleriyle, ikinci bir sahnedeki vekilleriyle çizilir:
  // overrideMaterial duruşu atlar, işlemcide giydirmek (bake) ise her karede üç kişi için çizimin kendisinden pahalıdır. Gölge malzemesi olmayan
  // giydirilen ağlar (post: beast.js → Pelt) o kare için işlemcide giydirilir. Sonuç yalnız o karenin duruşuna bağlıdır.
  const TOP = 12, NEAR = 0.1, FAR = TOP + 6, rt = target(px, px), m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, side: THREE.DoubleSide }), box = new THREE.Vector4(), col = new THREE.Color(), hid = [];
  const twins = new WeakMap(), sc = new THREE.Scene(); sc.matrixWorldAutoUpdate = false;
  const twin = (o) => { let k = twins.get(o); if (!k) { k = new THREE.Mesh(o.geometry, o.customDepthMaterial); k.matrixAutoUpdate = false; k.matrixWorld = o.matrixWorld; k.frustumCulled = false; k.parent = sc; twins.set(o, k); } if (k.geometry !== o.geometry) k.geometry = o.geometry; return k; };
  return { texture: rt.texture, box, decode: [FAR - NEAR, TOP - FAR], dispose: () => { rt.dispose(); m.dispose(); },
    update(x, z) {
      const q = size / px, x0 = Math.round((x - size / 2) / q) * q, z0 = Math.round((z - size / 2) / q) * q, cam = above(x0, z0, size, size, TOP), was = renderer.getRenderTarget(), al = renderer.getClearAlpha(), over = scene.overrideMaterial, bg = scene.background, auto = renderer.shadowMap.autoUpdate, clr = renderer.autoClear, before = scene.onBeforeRender, mir = scene.userData.mirror, sides = [];
      cam.layers.set(layer); renderer.getClearColor(col); hid.length = 0; sc.children.length = 0;
      scene.traverseVisible((o) => { if (!o.isMesh || !o.layers.isEnabled(layer)) return; if (!o.castShadow || o.isInstancedMesh || o.geometry.isInstancedBufferGeometry || !o.geometry.attributes.position) hid.push([o, o.layers.mask]); else if (o.bake && o.customDepthMaterial && !o.geometry.isInstancedBufferGeometry && !Array.isArray(o.material) && o.material?.userData.posed) { hid.push([o, o.layers.mask]); sc.children.push(twin(o)); } else if (o.bake) o.bake(); });
      for (const [o] of hid) o.layers.disable(layer);
      scene.overrideMaterial = m; scene.background = null; scene.onBeforeRender = () => {}; scene.userData.mirror = true; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0x000000, 1); renderer.setRenderTarget(rt); renderer.autoClear = true; renderer.clear(); renderer.render(scene, cam);
      if (sc.children.length) { for (const k of sc.children) { k.layers.mask = cam.layers.mask; const d = k.material; if (d.side !== THREE.DoubleSide) { sides.push([d, d.side]); d.side = THREE.DoubleSide; } } renderer.autoClear = false; renderer.render(sc, cam); for (const [d, v] of sides) d.side = v; } // kamera aynalıdır (above): yüzlerin yönü ters döner, iki yüz de çizilir
      renderer.autoClear = clr; renderer.setRenderTarget(was); renderer.setClearColor(col, al); scene.overrideMaterial = over; scene.background = bg; scene.onBeforeRender = before; scene.userData.mirror = mir; renderer.shadowMap.autoUpdate = auto; for (const [o, k] of hid) o.layers.mask = k; box.set(x0, z0, 1 / size, 1 / size);
    } };
}

/**
 * Atılan damlalar: her biri p0 + v·t + g·t²/2; her turda yeri küçük bir payla değişir. list: [{ p, v, life, period, phase, size, jitter }].
 * Çeşmenin suyu, saçaktan damlayan su ve yere çarpan yağmurun sıçraması aynı düzenektir. floor: altına inmediği yükseklik.
 */
export function droplets(list, { light, seed = 1, g = 9.8, opacity = 0.7, streak = 1 / 60, gain = 1 }) {
  const n = list.length, geo = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4);
  list.forEach((d, i) => { A.set([...d.p, d.jitter ?? 0], i * 4); B.set([...d.v, d.life], i * 4); C.set([d.period, d.phase, d.size, ((d.group ?? i) * 0.618 + seed * 0.37) % 1], i * 4); });
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); geo.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 4)); geo.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uC: { value: light }, uG: { value: g }, uO: { value: opacity }, uS: { value: streak }, uRoof: { value: null }, uRoofB: { value: new THREE.Vector4() }, uH: { value: 1080 }, uGain: { value: gain }, uAt: { value: new THREE.Vector4(0, 0, 0, 1) } },
    vertexShader: /* glsl */ `attribute vec4 aA, aB, aC; uniform float uTime, uG, uS, uO, uH; uniform vec4 uAt; uniform sampler2D uRoof; uniform vec4 uRoofB; varying vec2 vQ; varying float vA, vRing;
      float h1(float x) { return fract(sin(mod(x, 6.2831) * 91.7) * 4375.5); }
      void main() { float c = uTime / aC.x + aC.y, k = floor(c), t = fract(c) * aC.x; vec3 p = aA.xyz * vec3(uAt.w, 1.0, uAt.w) + uAt.xyz; /* uAt: taşınan kaynak (şemsiyenin kenarı) için yer ve yarıçap; durağan kaynakta (0, 0, 0, 1) */ if (aA.w > 0.0) { p.x += (h1(k * 1.7 + aC.w * 6.0) - 0.5) * aA.w; p.z += (h1(k * 2.9 + aC.w * 11.0) - 0.5) * aA.w; } vec3 b = p; p += aB.xyz * t; p.y -= 0.5 * uG * t * t; vec3 v = aB.xyz - vec3(0.0, uG * t, 0.0); float ok = step(t, aB.w);
        if (uRoofB.z > 0.0 && aA.w > 0.0 && texture2D(uRoof, (b.xz - uRoofB.xy) * uRoofB.zw).r > b.y + 0.35) ok = 0.0;
        vec4 mv = viewMatrix * vec4(p, 1.0); vec2 sv = (viewMatrix * vec4(v, 0.0)).xy; float l = length(sv); vec2 d = l > 1e-3 ? sv / l : vec2(0.0, 1.0); float px = projectionMatrix[1][1] * uH * 0.5 / max(0.2, -mv.z), s = max(aC.z, 0.55 / px), sp = step(0.001, aA.w); vRing = step(aC.z, 0.0); vA = ok * uO * mix(1.0, 0.7 * smoothstep(0.06, 0.25, t / aB.w), sp) /* sıçrama: yerden ayrılınca belirir, damladan sönük */ * mix(min(1.0, aC.z * px / 0.55), 0.35 * (1.0 - t / aB.w), vRing) * smoothstep(0.4, 1.2, -mv.z) * (1.0 - smoothstep(0.8, 1.0, t / aB.w) * step(0.001, aA.w)); vQ = position.xy;
        mv.xy += vec2(d.y, -d.x) * position.x * s + d * position.y * (s + l * uS * mix(1.0, 0.3, sp)); if (vRing > 0.5) mv = viewMatrix * vec4(p + vec3(position.x, 0.0, -position.y) * -aC.z * (0.25 + 0.75 * sqrt(t / aB.w)) + vec3(0.0, 0.5 * uG * t * t, 0.0), 1.0); /* halka yerde yatar, düşmez */ /* yan eksen (d.y, −d.x): (−d.y, d.x) ile dörtgen ters dönüyor, arka yüz sayılıp hiç çizilmiyordu */ gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
    fragmentShader: 'uniform vec3 uC; uniform float uGain; varying vec2 vQ; varying float vA, vRing; void main() { float r = length(vQ); if (r > 1.0) discard; float body = mix(1.0 - r * r, smoothstep(0.62, 0.82, r) * (1.0 - smoothstep(0.82, 1.0, r)), vRing); gl_FragColor = vec4(uC * uGain * (0.85 + 0.5 * (1.0 - r)), vA * body); }' });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 11; mesh.userData.noOutline = true; mesh.userData.life = true; return mesh;
}
/** Saçak kenarlarından damla: seg [[a, b], …]. */
export const dripList = (segs, R, per = 5) => segs.flatMap(([a, b]) => Array.from({ length: Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) * per)) }, () => { const u = R(), p = a.map((v, i) => lerp(v, b[i], u)), life = Math.sqrt((2 * Math.max(0.2, p[1] - 0.1)) / 9.8); return { p, v: [0, 0, 0], life, period: life + 0.15 + 1.1 * R(), phase: R(), size: 0.0042 }; }));
/** Yere çarpan yağmur: [x0, z0, x1, z1] alanında küçük taç sıçramaları. */
export const splashList = ([x0, z0, x1, z1], R, n, y) => Array.from({ length: n }, (_, i) => {
  // Bir çarpma = aynı yerden (group) alçaktan, düzensiz yönlere saçılan 3–5 damla ve yerde açılan soluk bir halka. Ortada dik damla yok: düşen çizgiyle birleşip ok işareti gibi okunuyordu.
  const x = lerp(x0, x1, R()), z = lerp(z0, z1, R()), p = [x, y(x, z) + 0.01, z], one = { p, period: 0.35 + 0.4 * R(), phase: R(), jitter: 0.9 + (i % 3) * 0.1, group: i };
  return [{ ...one, v: [0, 0, 0], life: 0.32, size: -(0.035 + 0.03 * R()) /* eksi boy: halka, yarıçapı */ }, ...Array.from({ length: 3 + Math.floor(R() * 3) }, () => { const a = R() * 6.28, up = 0.4 + 0.65 * R(), out = 0.35 + 0.5 * R(); return { ...one, v: [Math.cos(a) * out, up, Math.sin(a) * out], life: (2 * up) / 9.8, size: 0.0022 + 0.0014 * R() }; })];
}).flat();
/** Şemsiyenin sekiz çıta ucundan damlayan su: birim çember üstünde, yeri ve yarıçapı her karede uAt ile verilir (bkz. street.js → update, view.brollies). */
export const brollyList = (R, fall = 1.7) => Array.from({ length: 16 }, (_, i) => { const a = (i % 8) * 0.7854 + (R() - 0.5) * 0.08, life = Math.sqrt((2 * fall) / 9.8); return { p: [Math.cos(a), 0, Math.sin(a)], v: [0, 0, 0], life, period: life + 0.25 + 1.3 * R(), phase: R(), size: 0.0042 }; });

/** Çeşmenin suyu: üst çanaktan dökülen perde ve tepedeki fıskiye. */
export const fountainList = ([x, y, z], R) => Array.from({ length: 620 }, (_, i) => { const a = R() * 6.28, c = Math.cos(a), s = Math.sin(a), k = i % 10; if (k < 2) { const v = 1.7 + 0.35 * R(); return { p: [x + c * 0.02, y + 1.95, z + s * 0.02], v: [c * 0.42, v, s * 0.42], life: 0.52, period: 0.52, phase: R(), size: 0.010 }; } const top = k < 5, r = top ? 0.38 : 0.78, h = top ? 1.76 : 1.32, v = 0.30 + 0.12 * R(), life = Math.sqrt((2 * (h - (top ? 1.24 : 0.42))) / 9.8), q = Math.round(a / 0.262) * 0.262 + (R() - 0.5) * 0.11; return { p: [x + Math.cos(q) * r, y + h, z + Math.sin(q) * r], v: [Math.cos(q) * v, 0, Math.sin(q) * v], life, period: life, phase: R(), size: 0.0085 }; });

/** Baca dumanı: yükselirken büyüyen, rüzgârla kayan yumuşak pullar. at: [[x, y, z], …]. */
export function smoke(at, { light, wind = [0.5, 0], size = 1, life = 6, gain = 0.16 }) {
  const N = 16, n = at.length * N, geo = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4); at.forEach((p, i) => { for (let k = 0; k < N; k++) A.set([...p, k / N + i * 0.37], (i * N + k) * 4); });
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); geo.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uC: { value: light }, uW: { value: new THREE.Vector2(...wind) }, uK: { value: gain }, uS: { value: size }, uL: { value: life } },
    vertexShader: 'attribute vec4 aA; uniform float uTime, uS, uL; uniform vec2 uW; varying vec2 vQ; varying float vL, vS; void main() { float l = fract(uTime / uL + aA.w), c = floor(uTime / uL + aA.w), s = fract(sin((c + aA.w * 7.0) * 12.98) * 437.5); vec3 p = aA.xyz + uS * vec3(uW.x * l * l * 2.6 + 0.16 * sin(l * 7.0 + s * 6.0) * l, l * 2.4 - 0.5 * l * l, uW.y * l * l * 2.6 + 0.12 * cos(l * 6.0 + s * 9.0) * l); vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * uS * (0.10 + 0.55 * l); vQ = position.xy; vL = l; vS = s; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uC; uniform float uK; varying vec2 vQ; varying float vL, vS; void main() { float r = length(vQ); if (r > 1.0) discard; float a = (1.0 - r * r); a *= a * (0.75 + 0.25 * sin(vQ.x * 4.0 + vS * 9.0) * sin(vQ.y * 5.0 + vS * 5.0)); gl_FragColor = vec4(uC, uK * a * smoothstep(0.0, 0.1, vL) * (1.0 - smoothstep(0.45, 1.0, vL))); }' });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.userData.noOutline = true; mesh.userData.life = true; return mesh;
}

/** Şömine ateşi: üst üste üç perde; dilleri gürültüden doğar, yukarı akar. at: [[x, y, z], …]. */
export function flames(at, k = 1) {
  const n = at.length * 3, geo = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4); at.forEach((p, i) => { for (let j = 0; j < 3; j++) A.set([p[0], p[1], p[2], j + i * 5], (i * 3 + j) * 4); });
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); geo.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uK: { value: k } },
    vertexShader: 'attribute vec4 aA; varying vec2 vQ; varying float vS; void main() { float j = mod(aA.w, 5.0); vec4 c = viewMatrix * vec4(aA.xyz, 1.0); vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - aA.xyz)); vec3 p = aA.xyz + r * position.x * (0.30 - 0.04 * j) + vec3(0.0, position.y * (0.62 - 0.10 * j), 0.0) + normalize(cameraPosition - aA.xyz) * (j - 1.0) * 0.05; vQ = position.xy; vS = aA.w * 3.7; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
    fragmentShader: `uniform float uTime, uK; varying vec2 vQ; varying float vS; float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 9173.7); } float v(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float y = vQ.y, x = vQ.x; x += (v(vec2(vQ.x * 2.0 + vS, y * 2.6 - uTime * 2.3)) - 0.5) * 0.7 * y; float t = v(vec2(x * 4.2 + vS, y * 2.2 - uTime * 2.7)) * 0.65 + v(vec2(x * 9.0 - vS, y * 4.6 - uTime * 4.3)) * 0.35, e = (1.0 - x * x * 1.15) * (1.0 - 0.45 * y), f = e - y * 1.05 + (t - 0.55) * 1.25 * (0.35 + y); f = smoothstep(0.04, 0.55, f) * smoothstep(1.0, 0.75, y) * smoothstep(0.0, 0.08, y + 0.03); vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.16), f) * f * (0.7 + 0.9 * f); gl_FragColor = vec4(c * uK * 0.62, 1.0); }` });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.userData.noOutline = mesh.userData.life = mesh.userData.fire = true; return mesh;
}

/** Güvercinler: gagalar, iki adım yürür, bir ara kalkıp öteki yere konar. spots: [[x, z], [x, z]]; ground(x, z) → y. material: odanın malzemesi; light(g): köşe ışığını boyar. */
export function pigeons({ n = 7, spots, seed, material, light, ground }) {
  const root = new THREE.Group(), R = mulberry32((seed * 53 + 9) >>> 0), birds = []; root.name = 'pigeons';
  const part = (fn, at) => { const K = new Kit(seed); K.loose(() => K.at([at[0], 0.12, at[1]], 0, () => fn(K))); const g = Object.values(K.geometries())[0]; light(g); g.translate(-at[0], -0.12, -at[1]); return g; };
  const G = [['#8d95a3', '#5f7f78', '#5b6070'], ['#c9c4bd', '#8f8a86', '#77726e'], ['#6d7380', '#7a5f86', '#3f434e']].map(([c, neck, bar]) => { const m = mat('plain', c, { rough: 0.7 }), nk = mat('gloss', neck, { rough: 0.34 }), b = mat('plain', bar, { rough: 0.75 }), leg = mat('plain', '#c96a5e');
    return { body: part((K) => { K.at([0, 0.105, 0], 0, () => { K.lathe([0, 0, 0], round([[0, -0.115], [0.030, -0.10], [0.056, -0.05], [0.062, 0.0], [0.052, 0.055], [0.028, 0.095], [0, 0.11]]), m, { seg: 28, squash: 0.95, solid: false }); }, 1, Math.PI / 2 - 0.30); K.sheet(8, 6, (u, v) => [(u - 0.5) * lerp(0.05, 0.075, v), 0.082 - v * 0.012 - 0.010 * (2 * u - 1) ** 2, -0.09 - v * 0.10 * (1 - 0.28 * (2 * u - 1) ** 2)], b, { thick: 0.006 }); /* kuyruk yelpazesi: ucu yuvarlak, kenarları aşağı kıvrık (düz tahta gibi duruyordu) */ for (const s of [-1, 1]) K.sheet(9, 11, (u, v) => { const h = 0.058 * Math.sqrt(Math.max(0.03, Math.sin(Math.PI * clamp(0.10 + 0.86 * v)))) /* kapalı kanat: omuzda geniş, uçta sivri bir damla; dikdörtgen levha değil */, q = 2 * u - 1; return [s * (0.047 + 0.014 * (1 - q * q) - 0.022 * v * v), 0.108 - v * 0.020 - q * h * 0.5, 0.050 - v * 0.185]; }, v2(m), { thick: 0.004 }); for (const s of [-1, 1]) { K.rod([s * 0.022, 0, 0.012], [s * 0.022, 0.06, 0.0], 0.004, 0.005, leg, { sides: 5 }); K.rod([s * 0.022, 0.003, 0.012], [s * 0.026, 0.003, 0.042], 0.004, 0.002, leg, { sides: 4 }); } }, spots[0]),
      head: part((K) => { K.lathe([0, 0, 0], round([[0.036, -0.02], [0.030, 0.02], [0.022, 0.055], [0.026, 0.078], [0.020, 0.10], [0, 0.108]]), nk, { seg: 24, solid: false }); K.lathe([0, 0, 0], round([[0.0225, 0.056], [0.0265, 0.078], [0.0205, 0.1005], [0, 0.1085]]), m, { seg: 24, solid: false }); K.at([0, 0.080, 0.022], 0, () => K.lathe([0, 0, 0], [[0.007, 0], [0.004, 0.02], [0, 0.028]], mat('plain', '#3a3536'), { seg: 6, solid: false }), 1, Math.PI / 2 + 0.2); for (const s of [-1, 1]) K.ball([s * 0.0215, 0.086, 0.008], 0.0050, mat('gloss', '#d9642a'), { seg: 12 }); }, spots[0]),
      wing: part((K) => { K.sheet(12, 6, (u, v) => [u * 0.23, 0.015 * Math.sin(u * 3.14), 0.045 - v * (0.115 - 0.055 * u * u) - 0.05 * u * u], m, { thick: 0.004 }); }, spots[0]) }; });
  function v2(m) { return { ...m, c: m.c.map((x) => x * 0.86) }; }
  // Torna kesiti az noktalıyken komşu iki parçanın açısı büyük kalır, lathe onları ayrı yüz sayar (düz gölge, köşeli kuş): kesit eğri boyunca sıklaştırılır (Catmull-Rom), yüzler tek yumuşak yüzeye kaynar
  function round(P, n = 4) { const o = [], at = (i) => P[clamp(i, 0, P.length - 1)]; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); o.push([Math.max(0, f(0)), f(1)]); } o.push(P[P.length - 1]); return o; }
  for (let i = 0; i < n; i++) { const g = G[[0, 0, 1, 0, 2][i % 5]], b = new THREE.Group(), mesh = (q) => { const o = new THREE.Mesh(q, material); o.castShadow = o.receiveShadow = true; o.layers.enable(4); o.userData.noOutline = true; o.userData.life = true; return o; }, body = mesh(g.body), head = new THREE.Group(), wl = mesh(g.wing), wr = mesh(g.wing); head.add(mesh(g.head)); wr.scale.x = -1; b.add(body, head, wl, wr); b.scale.setScalar(1.25); root.add(b);
    const home = spots.map(([x, z]) => { const a = R() * 6.28, r = 0.25 + 0.75 * Math.sqrt(R()); return [x + Math.cos(a) * r, z + Math.sin(a) * r * 0.7]; }); birds.push({ b, body, head, wl, wr, home, yaw: [R() * 6.28, R() * 6.28], s: R() * 10, lag: R() * 0.55, arc: 1.7 + 0.9 * R(), side: R() - 0.5 }); }
  const T = 26, up = 6.5 + 4 * R(), back = up + 11, fly = 2.5;
  root.update = (time) => {
    for (const q of birds) {
      const t = ((time % T) + T) % T, a = clamp((t - up - q.lag) / fly), c = clamp((t - back - q.lag) / fly), leg = c > 0 ? 1 : 0, k = leg ? c : a, air = k > 0 && k < 1, from = leg ? 1 : 0, to = 1 - from, on = k >= 1 ? to : from, e = k * k * (3 - 2 * k);
      let x, z, y, yaw, flap = 0;
      if (air) { const [x0, z0] = q.home[from], [x1, z1] = q.home[to], L = Math.hypot(x1 - x0, z1 - z0) || 1; x = lerp(x0, x1, e) - ((z1 - z0) / L) * q.side * 2 * Math.sin(k * 3.1416); z = lerp(z0, z1, e) + ((x1 - x0) / L) * q.side * 2 * Math.sin(k * 3.1416) - Math.sin(k * 3.1416) * 0.9; y = lerp(ground(x0, z0), ground(x1, z1), k) + q.arc * Math.sin(k * 3.1416) ** 0.8; yaw = Math.atan2(x1 - x0, z1 - z0) - 0.4 * Math.cos(k * 3.1416); flap = Math.min(1, k * 14, (1 - k) * 14); }
      else { // yerde: iki sn'de bir yer değiştirir, arada gagalar
        const w = time * 0.42 + q.s, i = Math.floor(w), f = ss(0.0, 0.24, w - i), hop = (j) => [Math.sin(j * 2.1 + q.s) * 0.16, Math.cos(j * 1.7 + q.s * 2) * 0.13], [ax, az] = hop(i), [bx, bz] = hop(i + 1), [hx, hz] = q.home[on], turn = (j) => { const [px, pz] = hop(j), [rx, rz] = hop(j + 1); return Math.atan2(rx - px, rz - pz); }; x = hx + lerp(ax, bx, f); z = hz + lerp(az, bz, f); y = ground(x, z); yaw = turn(i); const p = Math.max(0, Math.sin((w - i - 0.3) * 13)) * ss(0.28, 0.34, w - i) * (1 - ss(0.80, 0.9, w - i)) * (Math.sin(i * 3.3 + q.s) > -0.35 ? 1 : 0); q.peck = p; if (f > 0 && f < 1) q.step = Math.sin(f * 25); else q.step = 0; }
      const peck = air ? 0 : q.peck; q.b.position.set(x, y, z); q.b.rotation.set(air ? -0.35 * Math.cos(k * 3.1416) : 0.42 * peck, yaw, 0, 'YXZ'); q.head.position.set(0, 0.138 - 0.02 * peck, 0.070 + 0.012 * (air ? 0 : q.step) + 0.03 * peck); q.head.rotation.x = air ? 1.0 : 0.18 + 1.35 * peck;
      const fl = Math.sin(time * 52 + q.s * 9); for (const [w, s] of [[q.wl, 1], [q.wr, -1]]) { w.visible = air; w.position.set(s * 0.045, 0.145, 0.02); w.rotation.z = s * (0.25 + 1.0 * fl) * flap; w.rotation.y = s * 0.15; }
    }
  };
  return root;
}

