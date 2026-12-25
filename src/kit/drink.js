// Soğuk içecek: buz, süsler (narenciye, nane, pipet, meyve), dökülen sıvı, köpük ve camdaki baskı. products.js → tumbler kullanır.
// Her şey zamanın ve sıvı düzeyinin kapalı biçimli işlevidir: benzetim, saat ya da kareler arası durum yoktur. Ölçüler metre.
import * as THREE from 'three';
import { context2d, mulberry32 } from 'vithree';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { liquidMaterial, SEEN_GLSL, foilLabel } from './lightstage.js';

/** Bardağın süsleri ("garnish"): tek ad, adlar listesi ya da { kind, cut }. */
export const GARNISHES = ['orange', 'lemon', 'lime', 'grapefruit', 'mint', 'straw', 'berries'];
export const CITRUS_CUTS = ['wheel', 'slice'];
/** Camdaki yazının hazır baskıları ("print"); bir renk de yazılabilir. */
export const PRINTS = { white: '#ffffff', gold: '#e7c697', etched: '#e8eef2' };

const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hexMix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
function canvasMap(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(context2d(c, true), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ─────────────────────────────────────────── Buz ───────────────────────────────────────────

// Gözden (a) noktaya (b) giden ışının içkiye girdiği yerin oranı: bardağın konik iç cidarı ya da yüzey. V: düzey, dip, düzeydeki yarıçap, koniklik.
// Buz ve kabarcıklar derinliğini buraya alır: opak sıvının hemen önünde, camın ve baskının ardında çizilirler; kendi sıraları (binde bir) korunur.
const ENTRY = /* glsl */ `float drinkEntry(vec3 a, vec3 b, vec4 V) {
  vec3 d = b - a; float A = max(dot(d.xz, d.xz), 1e-9), B = dot(a.xz, d.xz), r = V.z, t = 1.0;
  for (int k = 0; k < 3; k++) { float h = B * B - A * (dot(a.xz, a.xz) - r * r); if (h <= 0.0) break; t = (-B - sqrt(h)) / A; r = V.z + V.w * (a.y + d.y * t - V.x); }
  if (d.y < -1e-6) t = max(t, (V.x + 0.008 - a.y) / d.y);
  return mix(clamp(t, 0.0, 1.0), 1.0, 0.001);
}`;

/** Erimiş küp: geniş yuvarlak kenarlı kutu, yüzü alçak frekanslı dalgalı. Köşeleri ortak tepelidir (normaller yumuşak). */
function iceGeometry(size, seed) {
  const N = 16, box = new THREE.BoxGeometry(1, 1, 1, N, N, N); box.deleteAttribute('uv'); box.deleteAttribute('normal');
  const g = mergeVertices(box, 1e-5), p = g.attributes.position, R = mulberry32(seed * 977 + 5), h = size.map((s) => s / 2), r = Math.min(...h) * 0.24, v = new THREE.Vector3(), c = new THREE.Vector3();
  const W = Array.from({ length: 7 }, () => [R() * 5 + 1.5, R() * 5 + 1.5, R() * 5 + 1.5, R() * TAU]);
  for (let i = 0; i < p.count; i++) {
    // Izgara kenarlara doğru sıklaşır: yuvarlak kenar yeterince tepe alır.
    const q = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.sign(x) * (1 - (1 - Math.min(1, Math.abs(x) * 2)) ** 1.6));
    v.set(q[0] * h[0], q[1] * h[1], q[2] * h[2]); c.set(clamp(v.x, r - h[0], h[0] - r), clamp(v.y, r - h[1], h[1] - r), clamp(v.z, r - h[2], h[2] - r));
    v.sub(c); if (v.lengthSq() > 1e-14) v.normalize();
    let n = 0; for (const w of W) n += Math.sin(q[0] * w[0] + q[1] * w[1] + q[2] * w[2] + w[3]);
    v.multiplyScalar(r + size[0] * 0.006 * n).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

/**
 * Berrak buz. Opak çizilir ve kendi kırılmasını hesaplar (iletimli nesneler birbirini göremez: bardağın camı buzu iletim tamponunda görür).
 * Görünen: yüzeyin üstünde ıslak, neredeyse renksiz bir cam; altında içkinin rengini geçiren açık bir kütle. İçinde çatlak tabakaları,
 * çekirdekte ışınsal hava iğneleri ve ince ışık damarları. Bakış ışınının giriş–çıkış doğrusu üstünde kapalı biçimde bulunurlar
 * (örnekleme yok: örnek aralığı buzda çizgi bırakır). Derinliği içkinin ön yüzünün hemen önüne alınır; cam onun da önünde kalır.
 * V: { level, base, radius } (kap ölçüsü, uniform) · color: içki · seen: bkz. liquidMaterial.
 */
function iceMaterial({ size, V, seed, seen }) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: 0.05, ior: 1.31, specularIntensity: 1 });
  const U = { uIceM: { value: new THREE.Matrix4() }, uIceV: V.uniform, uIceCol: V.color, uIceSize: { value: new THREE.Vector3(...size) }, uIceSeed: { value: seed } };
  m.userData.uniforms = U;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform mat4 uIceM; uniform vec4 uIceV; varying vec3 vIceP, vIceE, vIceN;\n${ENTRY}\nvoid main() {`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vIceP = position; vIceN = normal; vIceE = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;')
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      { vec3 a = (uIceM * vec4(vIceE, 1.0)).xyz, b = (uIceM * vec4(position, 1.0)).xyz; vec4 bp = projectionMatrix * vec4(mvPosition.xyz * drinkEntry(a, b, uIceV), 1.0); gl_Position.z = bp.z / bp.w * gl_Position.w; }`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', /* glsl */ `uniform mat4 uIceM, modelMatrix; uniform vec4 uIceV; uniform vec3 uIceCol, uIceSize; uniform float uIceSeed; varying vec3 vIceP, vIceE, vIceN;
      ${SEEN_GLSL}
      float iceHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float iceNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(iceHash(i), iceHash(i + vec3(1, 0, 0)), f.x), mix(iceHash(i + vec3(0, 1, 0)), iceHash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(iceHash(i + vec3(0, 0, 1)), iceHash(i + vec3(1, 0, 1)), f.x), mix(iceHash(i + vec3(0, 1, 1)), iceHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
      // p'den d yönünde içkinin içinde kalınan yol (bardağın çapına oranla).
      float icePath(vec3 p, vec3 d) {
        float t = 0.2; if (d.y > 1e-5) t = (uIceV.x - p.y) / d.y; else if (d.y < -1e-5) t = (uIceV.y - p.y) / d.y;
        float a = dot(d.xz, d.xz), b = dot(p.xz, d.xz), c = dot(p.xz, p.xz) - uIceV.z * uIceV.z, h = b * b - a * c;
        if (a > 1e-8 && h > 0.0) t = min(t, (-b + sqrt(h)) / a);
        return clamp(t / (2.0 * uIceV.z), 0.0, 1.2);
      }
      void main() {`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
      {
        vec3 hs = uIceSize * 0.5, I = normalize(vIceP - vIceE), N0 = normalize(vIceN), wq = vIceP / uIceSize * 4.0 + uIceSeed * 3.7;
        vec3 N = normalize(N0 + 0.26 * (vec3(iceNoise(wq), iceNoise(wq + 17.3), iceNoise(wq + 41.9)) - 0.5) + 0.05 * (vec3(iceNoise(wq * 5.0), iceNoise(wq * 5.0 + 7.1), iceNoise(wq * 5.0 + 23.0)) - 0.5));
        if (dot(N, I) > 0.0) N = normalize(N - 1.02 * dot(N, I) * I);
        vec3 ve = (uIceM * vec4(vIceP, 1.0)).xyz; float below = smoothstep(0.0003, -0.0003, ve.y - uIceV.x), eta = mix(1.31, 1.09, below);
        float F = (0.02 + 0.98 * pow(1.0 - clamp(-dot(N, I), 0.0, 1.0), 5.0)) * (1.0 - 0.92 * below);
        vec3 d = refract(I, N, 1.0 / eta), p = clamp(vIceP, -hs, hs), o = d;
        for (int k = 0; k < 3; k++) {
          vec3 sd = sign(d), tt = max((sd * hs - p) / (abs(d) * sd + sd * 1e-6), 0.0); float t = min(tt.x, min(tt.y, tt.z)); p += d * t;
          vec3 n = tt.x <= t ? vec3(sd.x, 0.0, 0.0) : tt.y <= t ? vec3(0.0, sd.y, 0.0) : vec3(0.0, 0.0, sd.z);
          n = normalize(n + 0.34 * p / hs * (1.0 - abs(n)) + 0.16 * (iceNoise(p / uIceSize * 5.0 + uIceSeed) - 0.5));
          float ex = (uIceM * vec4(p, 1.0)).y < uIceV.x ? 1.03 : 1.31; vec3 r = refract(d, -n, ex);
          if (dot(r, r) > 1e-4) { o = r; break; } d = reflect(d, n); o = d;
        }
        vec3 vx = (uIceM * vec4(p, 1.0)).xyz, vo = normalize(mat3(uIceM) * o), vi = normalize(mat3(uIceM) * I), w = normalize(mat3(modelMatrix) * o);
        vec3 e = textureLod(envMap, envMapRotation * w, roughnessToMip(0.22)).rgb * envMapIntensity; float l = dot(e, vec3(0.2126, 0.7152, 0.0722));
        float inDrink = max(below, smoothstep(0.0006, -0.0012, vx.y - uIceV.x)), front = icePath(ve, -vi) * below, back = icePath(vx, vo) * smoothstep(0.0, -0.001, vx.y - uIceV.x);
        vec3 tint = mix(vec3(1.0), e / max(l, 1e-4), 0.1), white = vec3(0.94, 0.975, 1.0);
        // İçki, buzun içinden: kendi renginin daha açık hâli (yolun bir bölümü buzdur). Yüzeyin üstünde: ardındaki ışık, renksiz.
        vec3 drink = pow(uIceCol, vec3(clamp(0.2 + 0.62 * back + 0.75 * front, 0.0, 1.0))) * (0.5 + 0.5 * (1.0 - exp(-l / 0.35)));
        vec3 air = white * tint * (0.045 + 0.4 * (1.0 - exp(-l / 0.9)));
        vec3 C = mix(air, drink, inDrink), veilTint = mix(white, pow(uIceCol, vec3(0.55 * front + 0.1)), below);
        // Çatlaklar: ince eğri tabakalar, kenarları gürültüyle kesilir ve parlar.
        vec3 a = vIceP / uIceSize, b = p / uIceSize; float crack = 0.0, glint = 0.0;
        for (int k = 0; k < 4; k++) {
          float fk = float(k) + uIceSeed * 5.0; vec3 pn = normalize(vec3(iceHash(vec3(fk, 1.3, 2.1)), iceHash(vec3(fk, 5.2, 0.7)), iceHash(vec3(fk, 9.4, 4.4))) - 0.5);
          float po = (iceHash(vec3(fk, 2.2, 8.8)) - 0.5) * 0.55, d0 = dot(a, pn) - po + 0.12 * (iceNoise(a * 3.0 + fk) - 0.5), d1 = dot(b, pn) - po + 0.12 * (iceNoise(b * 3.0 + fk) - 0.5);
          if (d0 * d1 < 0.0) { vec3 c = mix(a, b, d0 / (d0 - d1)); float n = iceNoise(c * 2.3 + fk * 5.0) + 0.2 * iceNoise(c * 10.0 + fk), in0 = smoothstep(0.64, 0.72, n);
            crack += in0 * (0.1 + 0.55 * pow(iceNoise(c * vec3(30.0, 7.0, 30.0) + fk), 2.0)); glint += smoothstep(0.03, 0.0, abs(n - 0.655)) * (0.35 + 0.65 * iceNoise(c * 9.0)); }
        }
        // Çekirdek: donarken hapsolan hava. Işının düşey eksene en yakın geçtiği yerde yoğunlaşır; iğneler merkezden dışa uzanır.
        vec3 ab = b - a; float s0 = clamp(-dot(a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0); vec3 c0 = a + ab * s0; float rad = length(c0 * vec3(1.0, 0.75, 1.0)), chord = length(ab);
        vec3 cd = normalize(c0 + 1e-4); float needles = pow(iceNoise(cd * 15.0 + uIceSeed * 9.0), 3.0) * smoothstep(0.42, 0.1, rad) + 0.42 * iceNoise(c0 * 9.0 + 3.0) * smoothstep(0.26, 0.02, rad);
        vec2 g = vec2(atan(cd.x, cd.z) * 7.0, cd.y * 9.0) + uIceSeed; float dots = step(0.72, iceHash(vec3(floor(g), uIceSeed))) * smoothstep(0.3, 0.1, length(fract(g) - 0.5)) * smoothstep(0.42, 0.25, rad) * smoothstep(0.1, 0.2, rad);
        float cloud = clamp((0.95 * needles + 0.35 * dots) * min(1.0, chord * 1.6), 0.0, 0.75);
        // Işık damarları (kostik) ve eriyen kenar.
        float rn = iceNoise(b * 4.2 + uIceSeed * 2.0), vein = pow(1.0 - abs(2.0 * rn - 1.0), 14.0), edge = smoothstep(0.04, 0.3, 1.0 - max(abs(N0.x), max(abs(N0.y), abs(N0.z))));
        float lit = 0.42 + 0.58 * (1.0 - exp(-l / 0.4));
        C = mix(C, veilTint * lit * mix(0.66, 0.92, below), clamp(0.75 * crack + cloud, 0.0, 0.82));
        C += veilTint * lit * (0.5 * glint + 0.2 * vein * (0.3 + 0.7 * inDrink) + 0.16 * edge * (0.4 + iceNoise(a * 6.0)));
        // Su çizgisi: buza tırmanan ince menisküs, altı koyu üstü parlak.
        float y = ve.y - uIceV.x; C *= 1.0 - 0.45 * exp(-pow((y + 0.0003) / 0.0005, 2.0)); C += veilTint * 0.28 * exp(-pow((y - 0.0005) / 0.0003, 2.0));
        totalEmissiveRadiance += lsSeen(min(C, vec3(0.9)), ${seen.toFixed(3)}) * (1.0 - F);
      }
      #endif`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        { float k = mix(0.1, 1.0, smoothstep(-0.0003, 0.0003, (uIceM * vec4(vIceP, 1.0)).y - uIceV.x)); reflectedLight.indirectSpecular *= k; reflectedLight.directSpecular *= k; }`);
  };
  m.customProgramCacheKey = () => `vithree-ice-${seen}`;
  return m;
}

/** Bardaktaki buzlar: yüzer (onda biri yüzeyin üstünde), sıvı azken dipte durur. update(level, time) düzeye göre yerleştirir. */
export function createIce({ count, base, radius, taper = 0, color, level, seen = 1, size: s = count === 4 ? 0.0248 : 0.0268 }) {
  const group = new THREE.Group(), R = mulberry32(31), V = { uniform: { value: new THREE.Vector4(level, base, radius, taper) }, color: { value: new THREE.Color(color) } }, cubes = [];
  V.color.value.r = Math.max(V.color.value.r, 0.004); V.color.value.g = Math.max(V.color.value.g, 0.004); V.color.value.b = Math.max(V.color.value.b, 0.004);
  const top = count <= 4 ? count : Math.ceil(count / 2), ring = [0, 0, 0.0148, 0.0172, 0.0186][Math.min(4, top)];
  for (let i = 0; i < count; i++) {
    const low = i >= top, n = low ? count - top : top, j = low ? i - top : i, a = (j / n) * TAU + (low ? 1.1 : 0.45) + (R() - 0.5) * 0.25, rr = n > 1 ? ring + (R() - 0.5) * 0.0014 : 0;
    const size = [s * (0.95 + R() * 0.1), s * (0.86 + R() * 0.14), s * (0.93 + R() * 0.12)], m = new THREE.Mesh(iceGeometry(size, i + 1), iceMaterial({ size, V, seed: i + 1, seen }));
    m.rotation.set((R() - 0.5) * 0.42, a + (R() - 0.5) * 0.3, (R() - 0.5) * 0.42);
    cubes.push({ m, size, x: Math.sin(a) * rr, z: Math.cos(a) * rr, low, sink: 0.3 + 0.07 * R(), rest: base + size[1] * 0.56 + (low || count <= top ? 0 : s * 0.98), ph: R() * TAU, rx: m.rotation.x, rz: m.rotation.z });
    group.add(m);
  }
  const at = [0, level, 0];
  const update = (lv, time) => {
    V.uniform.value.x = lv; V.uniform.value.z = radius + taper * (lv - level);
    for (const c of cubes) {
      const float = lv - c.size[1] * c.sink - (c.low ? s * 0.98 : 0), up = float > c.rest, bob = up ? sstep(0, 0.004, float - c.rest) : 0;
      c.m.position.set(c.x, Math.max(float, c.rest) + bob * 0.00035 * Math.sin(time * 1.7 + c.ph), c.z); c.m.rotation.x = c.rx + bob * 0.018 * Math.sin(time * 1.1 + c.ph); c.m.rotation.z = c.rz + bob * 0.015 * Math.cos(time * 1.3 + c.ph * 2);
      c.m.updateMatrix(); c.m.material.userData.uniforms.uIceM.value.copy(c.m.matrix);
    }
  };
  update(level, 0);
  // Makronun baktığı yer: kameraya en yakın küpün ön yüzü, su çizgisinde.
  const near = cubes.filter((c) => !c.low).reduce((q, c) => (!q || c.z > q.z ? c : q), null);
  if (near) at.splice(0, 3, near.x, near.m.position.y + near.size[1] * 0.1, near.z + near.size[2] * 0.5);
  return { group, update, at, count: cubes.length };
}

/** İçkinin içindeki kabarcıklar opak sıvının önünde çizilir: derinlikleri, bakış ışınının içkiye girdiği yere alınır (cam yine önde kalır). mesh kap ölçüsündedir. */
export function inFrontOfDrink(material, vessel) {
  const inner = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => {
    inner?.(s, r); s.uniforms.uDrinkV = vessel;
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform vec4 uDrinkV;\n${ENTRY}\nvoid main() {`).replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      { vec3 a = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz, b = transformed;
        #ifdef USE_INSTANCING
          b = (instanceMatrix * vec4(b, 1.0)).xyz;
        #endif
        vec4 bp = projectionMatrix * vec4(mvPosition.xyz * drinkEntry(a, b, uDrinkV), 1.0); gl_Position.z = bp.z / bp.w * gl_Position.w; }`);
  };
  return material;
}

// ─────────────────────────────────────────── Süsler ───────────────────────────────────────────

const CITRUS = { orange: ['#f08a12', '#ff9a24', '#ffc15a', 0.026, 10], lemon: ['#f4cf1c', '#ffe45e', '#fff3a6', 0.0235, 9], lime: ['#5f9e1f', '#b6d948', '#e0f09a', 0.0225, 10], grapefruit: ['#f0a04a', '#ee5e4c', '#ff9b84', 0.029, 11] };
/** Narenciye kesitinin dokusu: kabuk, beyaz zar, dilimler ve içlerindeki su kesecikleri. */
function citrusFace([rind, flesh, light, , n], seed) {
  return canvasMap(1024, 1024, (g, W) => {
    const R = mulberry32(seed), c = W / 2; g.fillStyle = rind; g.fillRect(0, 0, W, W);
    const disc = (r, f) => { g.fillStyle = f; g.beginPath(); g.arc(c, c, r, 0, TAU); g.fill(); };
    disc(c * 0.955, hexMix(rind, '#fff6dc', 0.55)); disc(c * 0.93, '#fff5dd');
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + (R() - 0.5) * 0.05, a1 = ((i + 1) / n) * TAU, am = (a0 + a1) / 2, half = (a1 - a0) / 2, r0 = c * 0.085, r1 = c * (0.855 + R() * 0.015), pad = c * 0.016;
      g.save(); g.beginPath();
      const at = (r, a) => [c + Math.cos(a) * r, c + Math.sin(a) * r], q = (r) => half - pad / r, co = c * 0.05;
      g.moveTo(...at(r0 + co, am)); g.lineTo(...at(r1 - co, am - q(r1))); g.quadraticCurveTo(...at(r1, am - q(r1)), ...at(r1, am - q(r1) + co / r1)); g.arc(c, c, r1, am - q(r1) + co / r1, am + q(r1) - co / r1); g.quadraticCurveTo(...at(r1, am + q(r1)), ...at(r1 - co, am + q(r1))); g.closePath(); g.clip();
      const gr = g.createRadialGradient(c, c, 0, c, c, r1); gr.addColorStop(0, light); gr.addColorStop(0.35, flesh); gr.addColorStop(1, hexMix(flesh, light, 0.25)); g.fillStyle = gr; g.fillRect(0, 0, W, W);
      for (let k = 0; k < 230; k++) {
        const r = mix(r0, r1, Math.sqrt(R())), a = am + (R() - 0.5) * 2 * half, L = c * (0.06 + 0.13 * R()), w = c * (0.008 + 0.014 * R()), lean = (a - am) * 0.35;
        g.save(); g.translate(...at(r, a)); g.rotate(a + lean); g.globalAlpha = 0.16 + 0.3 * R(); g.fillStyle = R() < 0.55 ? light : hexMix(flesh, rind, 0.55); g.beginPath(); g.ellipse(0, 0, L / 2, w, 0, 0, TAU); g.fill();
        g.globalAlpha *= 0.9; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-L * 0.35, -w * 0.4); g.lineTo(L * 0.2, -w * 0.5); g.stroke(); g.restore();
      }
      g.restore();
    }
  });
}
function citrus(kind, { rim, y, cut = 'wheel', angle }) {
  const C = CITRUS[kind], r = C[3], t = 0.0048, g = new THREE.Group(), map = citrusFace(C, kind.length * 37 + 5), half = cut === 'slice', arc = half ? Math.PI : TAU;
  const face = new THREE.MeshPhysicalMaterial({ map, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.16, bumpMap: map, bumpScale: 0.7 });
  const pores = canvasMap(512, 64, (q, W, H) => { const R = mulberry32(8); q.fillStyle = '#b0b0b0'; q.fillRect(0, 0, W, H); for (let i = 0; i < 700; i++) { q.fillStyle = R() < 0.6 ? '#7d7d7d' : '#d0d0d0'; q.beginPath(); q.arc(R() * W, R() * H, 1 + R() * 2.2, 0, TAU); q.fill(); } }, false); pores.wrapS = THREE.RepeatWrapping; pores.repeat.x = 2;
  const peel = new THREE.MeshPhysicalMaterial({ color: C[0], roughness: 0.42, clearcoat: 0.35, bumpMap: pores, bumpScale: 0.8, emissive: C[0], emissiveIntensity: 0.05 });
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 96, 0, arc), face); m.position.z = (s * t) / 2; if (s < 0) { m.rotation.y = Math.PI; } g.add(m); }
  const pr = Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (i / 8) * Math.PI; return new THREE.Vector2(r + 0.0007 * Math.cos(a), (t / 2) * Math.sin(a)); }), edge = new THREE.Mesh(new THREE.LatheGeometry(pr, 128, half ? Math.PI / 2 : 0, arc), peel);
  edge.rotation.x = Math.PI / 2; if (half) edge.rotation.y = 0; g.add(edge);
  if (half) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, t), new THREE.MeshPhysicalMaterial({ color: C[2], roughness: 0.35, clearcoat: 0.6, emissive: C[1], emissiveIntensity: 0.1 })); m.rotation.x = Math.PI / 2; g.add(m); }
  // Kenara takılı durur: düzlemi bardağın yarıçapı doğrultusundadır, bardağın kenarı kesikten geçer.
  const hold = new THREE.Group(); g.rotation.z = half ? 1.05 : 0.35; hold.add(g); hold.position.set(Math.sin(angle) * (rim + (half ? 0.001 : 0.004)), y + r * (half ? 0.12 : 0.42), Math.cos(angle) * (rim + 0.002)); hold.rotation.set(0.06, angle - Math.PI / 2, -0.12, 'YXZ');
  return { group: hold, top: y + r * (half ? 1.0 : 1.42), side: Math.sin(angle) * (rim + r * 0.95), at: [hold.position.x, hold.position.y + r * 0.2, hold.position.z + t / 2], r: r * 1.25 };
}
/** Nane dalı: tırtıklı, damarlı, hafif kıvrık yapraklar; iki kat hâlinde bir sapın çevresinde. */
function mint({ at, y }) {
  const g = new THREE.Group(), R = mulberry32(19), map = canvasMap(256, 512, (q, W, H) => {
    const gr = q.createLinearGradient(0, H, 0, 0); gr.addColorStop(0, '#3c7a2a'); gr.addColorStop(0.5, '#4f9a37'); gr.addColorStop(1, '#6fb84a'); q.fillStyle = gr; q.fillRect(0, 0, W, H);
    q.strokeStyle = '#9ed27c'; q.lineCap = 'round'; q.lineWidth = 7; q.beginPath(); q.moveTo(W / 2, H); q.lineTo(W / 2, 14); q.stroke();
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const y0 = H * (0.93 - i * 0.108); q.lineWidth = 3.4; q.globalAlpha = 0.85; q.beginPath(); q.moveTo(W / 2, y0); q.quadraticCurveTo(W / 2 + s * W * 0.24, y0 - H * 0.03, W / 2 + s * W * 0.47, y0 - H * 0.13); q.stroke(); q.globalAlpha = 0.22; q.fillStyle = '#17400f'; q.beginPath(); q.ellipse(W / 2 + s * W * 0.22, y0 - H * 0.005, W * 0.2, H * 0.018, -s * 0.42, 0, TAU); q.fill(); }
  });
  const mat = new THREE.MeshPhysicalMaterial({ map, bumpMap: map, bumpScale: 1.6, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide, emissive: '#3f8f22', emissiveIntensity: 0.07 });
  const leaf = (L, W, curl) => {
    const geo = new THREE.PlaneGeometry(1, 1, 24, 40), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, v = p.getY(i) + 0.5, w = Math.pow(Math.sin(Math.PI * Math.pow(clamp(v, 0.002, 0.998), 0.72)), 0.85) * (1 + 0.055 * Math.abs(u) ** 4 * Math.sin(v * 62)); const rib = Math.abs(Math.sin((v - Math.abs(u) * 0.12) * 27)); p.setXYZ(i, u * w * W, v * L * (1 - 0.12 * curl * v), L * (0.2 * (Math.abs(u) ** 1.5) * w * 0.6 - curl * 0.55 * v * v + 0.012 * rib * Math.abs(u) * w)); }
    geo.computeVertexNormals(); return geo;
  };
  const tiers = [[5, 0.021, 1.05, 0.0], [4, 0.017, 0.62, 0.005], [3, 0.0105, 0.28, 0.0085]];
  for (const [n, L, open, dy] of tiers) for (let i = 0; i < n; i++) { const m = new THREE.Mesh(leaf(L * (0.9 + 0.2 * R()), L * 0.36, 0.4 + 0.35 * R()), mat); m.rotation.set(open + (R() - 0.5) * 0.25, (i / n) * TAU + dy * 260 + (R() - 0.5) * 0.4, 0, 'YXZ'); m.position.y = dy; g.add(m); }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0013, 0.06, 10), new THREE.MeshStandardMaterial({ color: '#5d8f3a', roughness: 0.6 })); stem.position.y = -0.028; g.add(stem);
  g.position.set(at[0], y, at[1]); g.rotation.set(0.2, 0.3, 0.2);
  return { group: g, top: y + 0.021, side: 0, at: [at[0], y + 0.006, at[1] + 0.012], r: 0.024 };
}
/** Kâğıt pipet: iki renkli sarmal çizgi; dipten kenara yaslanır. */
function straw({ base, H, rim, color }) {
  const a = new THREE.Vector3(0.012, base + 0.002, 0.004), b = new THREE.Vector3(-rim * 0.62, H, -rim * 0.5), dir = b.clone().sub(a).normalize(), L = 0.138, rad = 0.0031;
  const map = canvasMap(256, 256, (q, W, H2) => { q.fillStyle = '#fbf8f1'; q.fillRect(0, 0, W, H2); q.fillStyle = color; for (let i = -1; i < 3; i++) { q.beginPath(); q.moveTo(0, i * 128); q.lineTo(W, i * 128 + 128); q.lineTo(W, i * 128 + 186); q.lineTo(0, i * 128 + 58); q.fill(); } }); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(1, 6);
  const paper = new THREE.MeshPhysicalMaterial({ map, roughness: 0.6, clearcoat: 0.15, side: THREE.DoubleSide }), m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, L, 32, 1, true), paper), g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(rad * 0.82, rad, 32), new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.7, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = L / 2; g.add(m, ring);
  g.position.copy(a).addScaledVector(dir, L / 2); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const tip = a.clone().addScaledVector(dir, L);
  return { group: g, top: tip.y, side: tip.x, at: [mix(b.x, tip.x, 0.5), mix(b.y, tip.y, 0.5), mix(b.z, tip.z, 0.5)], r: 0.024 };
}
/** Kürdana dizili meyveler: ahududu, yaban mersini, ahududu; bardağın ağzında durur. */
function berries({ H, rim }) {
  const g = new THREE.Group(), R = mulberry32(44), M = new THREE.Matrix4(), y = H + 0.0012, red = new THREE.MeshPhysicalMaterial({ color: '#c3173a', roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.2, emissive: '#c3173a', emissiveIntensity: 0.08 }), blue = new THREE.MeshPhysicalMaterial({ color: '#33406f', roughness: 0.55, sheen: 0.8, sheenColor: '#a9b9e6', sheenRoughness: 0.5 });
  const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, rim * 2.35, 10), new THREE.MeshStandardMaterial({ color: '#c9a26a', roughness: 0.6 })); pick.rotation.z = Math.PI / 2; pick.position.y = y; g.add(pick);
  const rasp = (x) => { const pts = []; for (let i = 0; i < 62; i++) { const v = 1 - (2 * (i + 0.5)) / 62, a = i * 2.39996, q = Math.sqrt(1 - v * v) * (1 - 0.16 * v); pts.push([v * 0.0085, Math.cos(a) * q * 0.0069, Math.sin(a) * q * 0.0069]); } const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.00178, 14, 10), red, pts.length); pts.forEach(([a, b, c], i) => m.setMatrixAt(i, M.makeScale(0.94 + 0.14 * R(), 1, 1).setPosition(a, b, c))); m.position.set(x, y, 0); m.frustumCulled = false; const core = new THREE.Mesh(new THREE.SphereGeometry(0.0066, 20, 14), red); core.scale.x = 1.15; core.position.copy(m.position); g.add(m, core); };
  const blueb = (x) => { const m = new THREE.Mesh(new THREE.LatheGeometry([[0.0001, -0.0062], [0.003, -0.0057], [0.0056, -0.0032], [0.0067, 0], [0.0057, 0.0034], [0.0034, 0.0054], [0.0027, 0.0063], [0.0023, 0.0055], [0.0001, 0.0046]].map(([a, b]) => new THREE.Vector2(a, b)), 40), blue); m.position.set(x, y, 0); m.rotation.set(0.7, 0.3, 0.5); g.add(m); };
  rasp(-0.0165); blueb(-0.001); rasp(0.0145); g.rotation.y = 0.32;
  return { group: g, top: y + 0.008, side: rim * 1.15, at: [0, y, 0.008], r: 0.028 };
}
/** Süs listesi → { group, parts, top, side }. list: [{ kind, cut }]. */
export function createGarnish(list, { rim, H, base, level, color }) {
  const group = new THREE.Group(); let top = H, side = rim, at = null, r = 0.03, turn = 0;
  for (const { kind, cut } of list) {
    const o = CITRUS[kind] ? citrus(kind, { rim, y: H, cut, angle: [1.72, -1.75][turn++ % 2] }) : kind === 'mint' ? mint({ at: list.some((x) => x.kind === 'straw') ? [0.008, -0.029] : [-0.021, -0.02], y: H - 0.001 }) : kind === 'straw' ? straw({ base, H, rim: rim - 0.003, color }) : berries({ H, rim });
    group.add(o.group); top = Math.max(top, o.top); side = Math.max(side, Math.abs(o.side)); if (!at) { at = o.at; r = o.r; }
  }
  return { group, top, side, at, r };
}

// ─────────────────────────────────────────── Dökme ───────────────────────────────────────────

/**
 * Dökülen sıvı: yukarıdan inen sütun, yüzeye çarptığı yerde sıçrayan damlacıklar ve köpük. update({ head, tail, level, foam, time }):
 *   head / tail: sütunun ön ucu ve kuyruğu (y); tail > head iken görünür · foam: köpüğün kalınlığı 0…1.
 */
export function createPour({ x = 0, z = 0, radius, color, seen = 1, fizzy = true, detail = 1 }) {
  const group = new THREE.Group(), ROWS = 64, SEG = 24, geo = new THREE.CylinderGeometry(1, 1, 1, SEG, ROWS, false), P = geo.attributes.position, src = P.array.slice();
  const stream = new THREE.Mesh(geo, liquidMaterial({ color, distance: 0.02, thickness: 0.009, lens: 0.8, blur: 0.08, gain: 1.4, edge: 2, seen, seenRef: 0.2 })); stream.frustumCulled = false; group.add(stream);
  const R = mulberry32(12), ND = 46, NF = Math.round(1500 * Math.max(0.6, detail)), M = new THREE.Matrix4(), light = hexMix(color, '#ffffff', 0.72);
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), stream.material, ND), D = Array.from({ length: ND }, () => ({ ph: R(), a: R() * TAU, out: 0.05 + 0.17 * R(), up: 0.32 + 0.5 * R(), r: 0.0005 + 0.0011 * R() ** 2 })); drops.frustumCulled = false; group.add(drops);
  const bead = new THREE.MeshPhysicalMaterial({ color: light, roughness: 0.14, clearcoat: 0.8, clearcoatRoughness: 0.08, emissive: light, emissiveIntensity: 0.16 }), foamM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), bead, NF), F = Array.from({ length: NF }, () => { const q = Math.sqrt(R()); return { q: R() < 0.45 ? 0.93 + 0.07 * R() : q, a: R() * TAU, h: R(), r: 0.00035 + 0.0009 * R() ** 2, die: R(), ph: R() * TAU }; }); foamM.frustumCulled = false; group.add(foamM);
  const update = ({ head, tail, level, foam, time, flow = 1 }) => {
    const y0 = Math.max(head, level - 0.002), y1 = tail, on = y1 > y0 + 0.002 && flow > 0; stream.visible = on;
    if (on) {
      const L = y1 - y0;
      for (let i = 0; i < P.count; i++) {
        const v = src[i * 3 + 1] + 0.5, y = y0 + v * L, a = Math.atan2(src[i * 3 + 2], src[i * 3]), c = Math.hypot(src[i * 3], src[i * 3 + 2]), fall = Math.max(0, 0.2 - (y - level)), s = y + time * 0.55; // desen akışla aşağı iner
        const end = Math.sqrt(clamp((y1 - y) / 0.006)) * (head > level + 0.001 ? Math.sqrt(clamp((y - y0) / 0.005)) : 1), foot = head <= level + 0.001 ? 1 + 0.9 * Math.exp(-(y - level) / 0.0022) : 1;
        const rad = 0.0042 * flow * Math.pow(1 + fall * 5, -0.3) * (1 + 0.05 * Math.sin(s * 210) + 0.05 * Math.sin(s * 97 + 1.3)) * (1 + 0.24 * Math.cos(2 * (a - y * 42 - 0.6 * Math.sin(time * 2)))) * end * foot * c;
        P.setXYZ(i, x + Math.cos(a) * rad + 0.0007 * Math.sin(s * 41), y, z + Math.sin(a) * rad + 0.0006 * Math.cos(s * 37));
      }
      P.needsUpdate = true; geo.computeVertexNormals();
    }
    const hit = on && head <= level + 0.001; drops.visible = hit;
    if (hit) { D.forEach((d, i) => { const T = 0.42, u = ((time / T / 1.6 + d.ph) % 1 + 1) % 1, t = u * T * 0.5, h = d.up * t - 4.9 * t * t, q = 0.006 + d.out * t; M.makeScale(d.r, d.r, d.r).setPosition(x + Math.sin(d.a) * q, level + h, z + Math.cos(d.a) * q); const k = h > -0.001 && Math.hypot(x + Math.sin(d.a) * q, z + Math.cos(d.a) * q) < radius - 0.002 ? 1 : 0; if (!k) M.makeScale(0, 0, 0); drops.setMatrixAt(i, M); }); drops.instanceMatrix.needsUpdate = true; }
    foamM.visible = fizzy && foam > 0.002;
    if (foamM.visible) { F.forEach((f, i) => { const k = sstep(f.die * 0.92, f.die * 0.92 + 0.08, foam), r = f.r * k * (0.85 + 0.15 * Math.sin(time * 3 + f.ph)), q = Math.min(f.q * radius, radius - r * 1.02), a = f.a + 0.06 * Math.sin(time * 0.9 + f.ph); M.makeScale(r, r, r).setPosition(Math.sin(a) * q, level + r * 0.2 + f.h * 0.0052 * foam, Math.cos(a) * q); foamM.setMatrixAt(i, M); }); foamM.instanceMatrix.needsUpdate = true; }
  };
  return { group, update };
}

/** Camdaki baskı ya da kazıma ad: bardağın konikliğine uyan bir yay. İç cidarın hemen ARDINDA durur (rAt: iç yarıçap): iki cidarın arasında ya da önde kalsa iletim tamponunda bir kez daha, kaymış görünürdü. behind: ardındaki renk. */
export function printOnGlass(text, { rAt, y, print = 'white', behind = '#8a8a8a', font, size = 0.0105, maxArc = 1.3, letterSpacing = 0.04 }) {
  const etched = print === 'etched', color = etched ? hexMix(behind, '#ffffff', 0.5) : PRINTS[print] ?? print, flat = foilLabel(String(text), { font, size, letterSpacing, color, ...(print === 'gold' ? {} : { metalness: 0, roughness: etched ? 0.9 : 0.5 }) }), w0 = flat.userData.width, q = flat.geometry.parameters, k = Math.min(1, (maxArc * rAt(y)) / w0), h = q.height * k, arc = (q.width * k) / rAt(y);
  if (print !== 'gold') { flat.material.emissive.set(color); flat.material.emissiveMap = flat.material.map; flat.material.emissiveIntensity = etched ? 0.3 : 0.45; }
  flat.geometry.dispose();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rAt(y + h / 2), rAt(y - h / 2), h, 64, 1, true, -arc / 2, arc), flat.material); m.position.y = y; m.userData.width = w0 * k; return m;
}
