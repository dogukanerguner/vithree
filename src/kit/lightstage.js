// Işık sahnesi: bir ürün çekimi stüdyosu. Yordamsal softbox ortamı (PMREM; HDR dosyası yok), ufukta fona karışan yansıtıcı ya da
// ıslak zemin, temas gölgesi ve "kahraman" malzemeler: gerçek cam, kabın içinde sıvı, fırçalanmış metal, lake, buğu damlaları,
// yükselen kabarcıklar, ağır çekimde taç sıçraması, ışıkta toz zerreleri ve film rengi.
//   const studio = createLightStage({ renderer, width, height, rig: 'softbox', floor: { kind: 'wet' } });
//   const bottle = createVessel({ width: 0.06, height: 0.08 });  studio.scene.add(bottle.group);
//   const dew = createDroplets({ place: (a, b) => bottle.surface(0.3 + 0.2 * a, 0.1 + 0.6 * b), runners: 3 });
//   studio.update(camera, { time });                    // her karede, kamerayı yerleştirdikten sonra (ayna ve gölge geçişleri)
// Ölçü birimi metredir: 8 cm'lik bir şişe 0.08 birimdir. Hiçbir parça durum tutmaz: damlaların yolu, kabarcıklar, sıçrama ve
// toz yalnızca verilen zamandan türetilir. Dış dosya yoktur; dokular kurulumda tohumlu olarak üretilir.
import * as THREE from 'three';
import { offGrid } from '../core/finite.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { mulberry32, textPlane } from 'vithree';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const col = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);
/** [azimut°, yükseklik°] → birim yön. Azimut 0 = +z (kameranın durduğu ön taraf), 90 = +x, 180 = fon. */
const dirOf = (az, el) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));

// ─────────────────────────────────────────── Kararlı gölgelendiriciler ───────────────────────────────────────────

/**
 * three.js'in iletim (transmission) kodundaki `isinf` çıkarılır. ANGLE (Metal), isinf/isnan içeren gölgelendiriciyi ilk derlemede hızlı
 * matematik KAPALI derler, aynı programı süreç içi önbellekten yüklerken AÇIK: aynı kare, ilk sayfa yüklemesinde ve sonrakilerde birkaç
 * pikselde 1 düzey ayrışır (çok sekmeli render'da bayt-özdeşlik bozulur). Sonsuz yerine "çok uzak" sınanır; sonuç aynıdır.
 * Yama three.js'in ortak parçasına yapılır: sahnedeki HER iletimli MeshPhysicalMaterial (cam, su, ilanlardaki "candy" şekiller, glTF
 * modelleri) düzelir. Kit yüklenirken bir kez çağrılır; yinelemek zararsızdır. → { transmission: yama yerinde mi }
 */
export function stableShaders() {
  const C = THREE.ShaderChunk;
  if (C.transmission_pars_fragment.includes('isinf( attenuationDistance )')) C.transmission_pars_fragment = C.transmission_pars_fragment.replace('isinf( attenuationDistance )', 'attenuationDistance > 1.0e9');
  return { transmission: !/isinf|isnan/.test(C.transmission_pars_fragment) };
}
stableShaders();

// ─────────────────────────────────────────── Nitelik düzeyleri ve ışık düzenleri ───────────────────────────────────────────

/**
 * Nitelik düzeyleri. env: ortam küpünün kenarı · mirror: zemin yansımasının kare boyuna oranı · mirrorSamples: yansımanın MSAA'sı ·
 * shadow: temas gölgesi dokusu · transmission: cam geçişinin (three.js'in iletim tamponu) kare boyuna oranı · detail: damla, kabarcık
 * ve toz sayılarının çarpanı.
 */
export const LIGHTSTAGE_QUALITY = {
  draft: { env: 256, mirror: 0.5, mirrorSamples: 0, shadow: 256, transmission: 0.5, detail: 0.4 },
  standard: { env: 256, mirror: 0.75, mirrorSamples: 4, shadow: 512, transmission: 1, detail: 1 },
  high: { env: 512, mirror: 1, mirrorSamples: 4, shadow: 1024, transmission: 1, detail: 1 },
};

/** 'auto': GPU'da 'high', yazılımsal GL'de (SwiftShader, llvmpipe: CI) 'draft'. Bir ad ya da hazır bir nesne de verilebilir. */
export function lightStageQuality(renderer, quality = 'auto') {
  if (quality && typeof quality === 'object') return { ...LIGHTSTAGE_QUALITY.standard, ...quality };
  if (quality !== 'auto') {
    if (!LIGHTSTAGE_QUALITY[quality]) throw new Error(`Light stage: unknown quality "${quality}" (known: auto, ${Object.keys(LIGHTSTAGE_QUALITY).join(', ')})`);
    return { name: quality, ...LIGHTSTAGE_QUALITY[quality] };
  }
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = /swiftshader|llvmpipe|software/i.test(ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '') ? 'draft' : 'high';
  return { name, ...LIGHTSTAGE_QUALITY[name] };
}

/**
 * Hazır ışık düzenleri. Her ışık bir softbox'tır: { at: [azimut°, yükseklik°], dist (m), size: [en, boy] (m), power, color, soft (kenar
 * yumuşaklığı 0…1), roll° }. Azimut 0 kameranın durduğu ön taraftır, 180 fondur. room: softbox'ların dışındaki karanlık odanın ışıması.
 */
export const LIGHT_RIGS = {
  // Koyu alan: solda büyük anahtar, sağda soğuk dolgu, tepede banka, arkada iki ince şerit (camın kenarlarını çizer).
  softbox: { room: 0.012, lights: [
    { at: [-48, 32], dist: 1.6, size: [1.1, 1.5], power: 13, color: '#fff2e2', soft: 0.3 },
    { at: [62, 14], dist: 2.2, size: [0.9, 1.5], power: 3.2, color: '#dfe9ff', soft: 0.4 },
    { at: [0, 84], dist: 1.3, size: [1.5, 0.8], power: 7, color: '#ffffff', soft: 0.3 },
    { at: [-136, 10], dist: 1.7, size: [0.16, 2.2], power: 18, color: '#fff6ea', soft: 0.25 },
    { at: [146, 12], dist: 1.7, size: [0.16, 2.2], power: 16, color: '#eaf2ff', soft: 0.25 },
    { at: [-92, 6], dist: 1.5, size: [0.3, 2.0], power: 10, color: '#fff4e6', soft: 0.5 },      // pahların ve silindirlerin kenar çizgisi
    { at: [94, 6], dist: 1.5, size: [0.22, 2.0], power: 8, color: '#eef4ff', soft: 0.5 },
  ] },
  // Yalnız şeritler: cam ve metal için sert, grafik yansımalar.
  strips: { room: 0.006, lights: [
    { at: [-70, 8], dist: 1.4, size: [0.14, 2.4], power: 40, color: '#ffffff', soft: 0.2 },
    { at: [70, 8], dist: 1.4, size: [0.14, 2.4], power: 40, color: '#ffffff', soft: 0.2 },
    { at: [-150, 16], dist: 1.6, size: [0.1, 2.0], power: 46, color: '#fff0dc', soft: 0.2 },
    { at: [150, 16], dist: 1.6, size: [0.1, 2.0], power: 46, color: '#e6f0ff', soft: 0.2 },
    { at: [0, 86], dist: 1.2, size: [0.3, 1.6], power: 16, color: '#ffffff', soft: 0.3 },
  ] },
  // Aydınlık alan: her yan beyaz, ürün parlak bir çadırın içinde.
  bright: { room: 0.5, lights: [
    { at: [-40, 40], dist: 1.6, size: [1.8, 1.8], power: 9, color: '#ffffff', soft: 0.5 },
    { at: [50, 30], dist: 1.8, size: [1.6, 1.8], power: 6, color: '#f4f8ff', soft: 0.5 },
    { at: [0, 88], dist: 1.4, size: [2.2, 2.2], power: 7, color: '#ffffff', soft: 0.5 },
    { at: [180, 20], dist: 2.0, size: [2.4, 1.6], power: 5, color: '#ffffff', soft: 0.6 },
  ] },
};

// ─────────────────────────────────────────── Ortak gölgelendirici parçaları ───────────────────────────────────────────

const NOISE = /* glsl */ `
  float lsHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float lsNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lsHash(i), lsHash(i + vec2(1.0, 0.0)), f.x), mix(lsHash(i + vec2(0.0, 1.0)), lsHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float lsFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * lsNoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s / 0.9375; }
`;
// Fon: ufuktan tepeye geçiş ve ürünün arkasında yumuşak bir ışık lekesi. Zemin de uzakta aynı işleve karışır: dikiş görünmez.
const DOME = /* glsl */ `
  uniform vec3 uTop, uHorizon, uGlow, uGlowDir;
  uniform vec2 uGlowSize;
  vec3 lsDomeUpWith(vec3 d, vec3 glow, vec3 glowDir, vec2 glowSize) {
    vec3 c = mix(uHorizon, uTop, smoothstep(0.0, 0.5, clamp(d.y, 0.0, 1.0)));
    float az = atan(d.x, d.z) - atan(glowDir.x, glowDir.z);
    az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
    float el = asin(clamp(d.y, -1.0, 1.0)) - asin(clamp(glowDir.y, -1.0, 1.0));
    vec2 q = vec2(az, el) / glowSize;
    return c + glow * exp(-dot(q, q));
  }
  vec3 lsDomeUp(vec3 d) { return lsDomeUpWith(d, uGlow, uGlowDir, uGlowSize); }
  // Ufkun altı (yalnız ortam küpünde görünür): parlak zeminin göğü yansıtması. Sıvı ve cam aşağı bakan ışınlarda bunu görür.
  vec3 lsDome(vec3 d) { return d.y >= 0.0 ? lsDomeUp(d) : lsDomeUp(vec3(d.x, -d.y, d.z)) * (0.06 + 0.94 * pow(1.0 - min(1.0, -d.y), 5.0)); }
`;
// Kostik: zemindeki ışık havuzu. Yuvarlak (eski) ya da uzun: şişeden geçen anahtar ışığın zemine düşen, odaklanarak daralan lekesi.
// uCaustic: x, z, yarıçap, güç · uCausticShape: ışığın zemindeki yönü (x, z), uzunluk (0: yuvarlak), -
const CAUSTIC = /* glsl */ `
  uniform vec4 uCaustic, uCausticShape;
  uniform vec3 uCausticColor;
  uniform float uTime;
  float lsCausticNet(vec2 p, float t) {
    float c = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      p += 0.32 * vec2(sin(p.y * 1.9 + t * 0.7 + fi * 1.7), cos(p.x * 2.1 - t * 0.6 + fi * 2.3));
      c += 0.5 / (0.35 + abs(sin(p.x * 1.3 + fi) + cos(p.y * 1.4 - fi)));
    }
    return c / 3.0;
  }
  vec3 lsCaustic(vec2 xz) {
    vec2 cd = xz - uCaustic.xy;
    if (uCausticShape.z <= 0.0) {
      vec2 q = cd / uCaustic.z;
      return uCausticColor * uCaustic.w * exp(-dot(q, q) * 1.6) * (0.25 + pow(lsCausticNet(xz / uCaustic.z * 5.0, uTime), 2.0));
    }
    // s: ışık yönünde 0 (şişenin dibi) … 1 (lekenin ucu) · w: enine, yarıçap biriminde. Leke uca doğru daralır (gövde mercek gibi toplar),
    // kenarlarında ve ortasında parlak çizgiler (kostik kıvrımları) taşır; içi ağ desenle kıpırdar.
    float s = dot(cd, uCausticShape.xy) / uCausticShape.z, w = dot(cd, vec2(-uCausticShape.y, uCausticShape.x)) / uCaustic.z;
    float width = mix(1.0, 0.42, smoothstep(0.0, 1.0, s)), q = w / width;
    float env = smoothstep(-0.22, 0.12, s) * (1.0 - smoothstep(0.5, 1.2, s));
    float body = exp(-q * q * 2.2);
    float wob = 0.05 * sin(s * 11.0 + 1.3) + 0.03 * sin(s * 23.0);
    float edge = 0.05 / (0.05 + abs(abs(q + wob) - 0.8)) * smoothstep(1.25, 0.85, abs(q));
    float mid = 0.035 / (0.035 + abs(q - 0.22 * sin(s * 5.0 + 0.6))) * smoothstep(0.1, 0.5, s);
    float net = pow(lsCausticNet(vec2(w, s * uCausticShape.z / uCaustic.z) * 5.0, uTime), 2.0);
    return uCausticColor * uCaustic.w * env * (body * (0.3 + 0.9 * net) + 0.8 * edge + 0.7 * mid) / (0.4 + 0.6 * width);
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform sampler2D tMirror, tShadow;
  uniform mat4 uMirrorVP;
  uniform vec3 uColor, uPoolColor;
  uniform vec4 uPool, uShadowBox;                 // uPool: x, z, yarıçap · uShadowBox: merkez x, z, yarı kenar, güç
  uniform vec4 uRipple[4];                        // x, z, yaş (sn; < 0: yok), güç
  uniform float uF0, uReflect, uRough, uWet, uFade0, uFade1, uPuddle, uRippleSpeed, uRippleLength;
  varying vec3 vWorld;
  ${NOISE}
  ${DOME}
  ${CAUSTIC}
  void main() {
    vec3 toCam = cameraPosition - vWorld; float dist = length(toCam); vec3 V = toCam / dist;
    vec2 xz = vWorld.xz;
    // Islak zemin: su birikintileri ayna gibidir; aralarındaki nemli yüzey pürüzlü ve biraz daha açıktır.
    float pud = mix(1.0, smoothstep(uPuddle - 0.1, uPuddle + 0.1, lsFbm(xz * 9.0 + 3.1)), uWet);
    float rough = mix(uRough + 0.3 * uWet, uRough * (1.0 - 0.85 * uWet), pud);
    vec2 n = vec2(0.0);
    float damp = (1.0 - pud) * uWet;
    n += damp * 0.05 * (vec2(lsNoise(xz * 420.0), lsNoise(xz * 420.0 + 71.3)) - 0.5);
    for (int i = 0; i < 4; i++) {
      vec4 r = uRipple[i];
      if (r.z < 0.0) continue;
      vec2 d = xz - r.xy; float rad = length(d) + 1e-5, front = uRippleSpeed * sqrt(r.z + 0.002) * 0.42;
      float w = sin((rad - front) * 6.2831853 / uRippleLength) * exp(-pow((rad - front) / (uRippleLength * 1.6), 2.0));
      w += 0.5 * sin((rad - front * 0.6) * 6.2831853 / (uRippleLength * 0.6)) * exp(-pow((rad - front * 0.6) / uRippleLength, 2.0));
      n += (d / rad) * w * r.w * exp(-r.z * 9.0) * pud;
    }
    vec3 N = normalize(vec3(n.x, 1.0, n.y));
    float ndv = max(dot(N, V), 0.0);
    float F = uF0 + (1.0 - uF0) * pow(1.0 - ndv, 5.0);
    vec4 clip = uMirrorVP * vec4(vWorld, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5 + n * (0.35 / max(dist, 0.05)) * 0.12;
    float lod = rough * 7.5;
    vec3 refl = textureLod(tMirror, uv, lod).rgb;
    if (rough > 0.02) {                                    // pürüzlü yansıma: kutu süzgecinin bloklarını dört örnekle yumuşat
      vec2 px = exp2(lod) / vec2(textureSize(tMirror, 0)) * 0.7;
      refl = 0.2 * (refl + textureLod(tMirror, uv + px * vec2(1.0, 0.4), lod).rgb + textureLod(tMirror, uv + px * vec2(-0.4, 1.0), lod).rgb
        + textureLod(tMirror, uv + px * vec2(-1.0, -0.4), lod).rgb + textureLod(tMirror, uv + px * vec2(0.4, -1.0), lod).rgb);
    }
    // Temas gölgesi: dar (nesnenin hemen dibi) ve geniş (çevresi) iki ölçek.
    vec2 suv = (xz - uShadowBox.xy) / (2.0 * uShadowBox.z) + 0.5;
    float inBox = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
    float occ = clamp((0.75 * texture2D(tShadow, suv).r + 0.6 * textureLod(tShadow, suv, 2.5).r) * inBox * uShadowBox.w, 0.0, 1.0);
    vec2 pd = (xz - uPool.xy) / uPool.z;
    vec3 diffuse = (uColor * mix(1.0 + 0.5 * uWet, 0.55, pud * uWet) + uPoolColor * exp(-dot(pd, pd))) * (0.8 + 0.4 * lsFbm(xz * 60.0) * damp + 0.2 * (1.0 - uWet));
    diffuse += lsCaustic(xz) * (1.0 - 0.7 * occ);
    vec3 c = diffuse * (1.0 - F) * (1.0 - occ) + refl * F * uReflect * (1.0 - 0.4 * occ * (1.0 - pud * uWet));
    vec3 away = normalize(vec3(-V.x, 0.0, -V.z));
    c = mix(c, lsDome(away), smoothstep(uFade0, uFade1, length(xz)));
    gl_FragColor = vec4(c, 1.0);
  }
`;

const WORLD_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;

// ─────────────────────────────────────────── Stüdyo ───────────────────────────────────────────

const FLOORS = {
  gloss: { color: '#050506', f0: 0.05, reflect: 1, rough: 0.02, wet: 0 },        // siyah akrilik ayna
  wet: { color: '#08080a', f0: 0.04, reflect: 1, rough: 0.22, wet: 1 },          // ıslak taş: birikintiler ayna, arası mat
  seamless: { color: '#3a3a3e', f0: 0.03, reflect: 0.35, rough: 0.55, wet: 0 },  // mat sonsuz fon (kâğıt/boyalı kavis)
};

/**
 * Ürün çekimi stüdyosu. Döner: { scene, floor, dome, environment, quality, uniforms, update(camera, options), relight(rig),
 * strip(options), dispose() }.
 * update(camera, { time, ripples: [[x, z, yaş, güç], …], glow: { at, size, power, color }, envRotation° , pool, caustic }) her karede,
 * kamera yerleştirildikten SONRA çağrılır: temas gölgesini ve zemindeki yansımayı o kare için çizer. Yalnızca argümanlarına bağlıdır.
 */
export function createLightStage({
  renderer, width, height, scene = new THREE.Scene(), rig = 'softbox', quality = 'auto',
  floor: floorOpt = {}, backdrop = {}, shadow = {},
} = {}) {
  if (!renderer) throw new Error('Light stage: "renderer" is required');
  const Q = lightStageQuality(renderer, quality);
  RectAreaLightUniformsLib.init();
  renderer.transmissionResolutionScale = Q.transmission;

  const kind = floorOpt.kind ?? 'gloss';
  if (!FLOORS[kind]) throw new Error(`Light stage: unknown floor "${kind}" (known: ${Object.keys(FLOORS).join(', ')})`);
  const F = { ...FLOORS[kind], puddle: 0.5, fade: [2.5, 9], ...floorOpt };
  const B = { top: '#020203', horizon: '#0b0b0e', glow: '#ffb066', glowPower: 1.2, glowAt: [180, 4], glowSize: [12, 7], ...backdrop };

  // ── Fon kubbesi: hem sahnede görünür hem ortam küpüne girer (aynı tekdüzeler) ──
  const domeU = {
    uTop: { value: col(B.top) }, uHorizon: { value: col(B.horizon) }, uGlow: { value: col(B.glow, B.glowPower) },
    uGlowDir: { value: dirOf(B.glowAt[0], B.glowAt[1]) }, uGlowSize: { value: new THREE.Vector2(B.glowSize[0] * RAD, B.glowSize[1] * RAD) },
  };
  const domeMat = () => new THREE.ShaderMaterial({
    uniforms: domeU, side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vDir; ${DOME} void main() { gl_FragColor = vec4(lsDome(normalize(vDir)), 1.0); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 24), domeMat());
  dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);

  // ── Ortam: softbox'lardan kurulu küçük bir sahne, PMREM'e pişirilir ──
  const rigScene = new THREE.Scene(), rigLights = new THREE.Group();
  rigScene.add(new THREE.Mesh(dome.geometry, domeMat()), rigLights);
  const room = new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  rigScene.add(room);
  const boxMat = (L) => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: col(L.color ?? '#ffffff', L.power ?? 10) }, uSoft: { value: L.soft ?? 0.3 } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform vec3 uColor; uniform float uSoft;
      void main() { vec2 d = abs(vUv - 0.5) * 2.0; float e = smoothstep(1.0, 1.0 - uSoft, d.x) * smoothstep(1.0, 1.0 - uSoft, d.y);
        gl_FragColor = vec4(uColor * e * (1.0 - 0.22 * dot(d, d)), 1.0); }`,
  });
  let envRT = null, current = null;
  const relight = (next) => {
    const R = typeof next === 'string' ? LIGHT_RIGS[next] : Array.isArray(next) ? { lights: next } : next;
    if (!R) throw new Error(`Light stage: unknown rig "${next}" (known: ${Object.keys(LIGHT_RIGS).join(', ')})`);
    for (const m of [...rigLights.children]) { rigLights.remove(m); m.geometry.dispose(); m.material.dispose(); }
    for (const L of R.lights ?? []) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L.size?.[0] ?? 1, L.size?.[1] ?? 1), boxMat(L));
      m.position.copy(dirOf(L.at[0], L.at[1]).multiplyScalar(L.dist ?? 1.6)).add(new THREE.Vector3(0, L.lift ?? 0.05, 0));
      m.lookAt(0, L.lift ?? 0.05, 0); m.rotateZ((L.roll ?? 0) * RAD);
      rigLights.add(m);
    }
    room.material.color.setScalar(R.room ?? 0.01);
    const target = renderer.getRenderTarget(), pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(rigScene, 0, 0.05, 100, { size: Q.env, position: offGrid(new THREE.Vector3()) });
    pm.dispose(); renderer.setRenderTarget(target);
    envRT?.dispose(); envRT = rt; current = R;
    U.uBakedGlow.value.copy(domeU.uGlow.value); U.uBakedGlowDir.value.copy(domeU.uGlowDir.value); U.uBakedGlowSize.value.copy(domeU.uGlowSize.value);
    scene.environment = rt.texture;
    return api;
  };

  // ── Zemin: yansıma (ayna kamerası), temas gölgesi, birikintiler, halkalar, kostik ──
  const mirrorRT = new THREE.WebGLRenderTarget(Math.max(2, Math.round(width * Q.mirror)), Math.max(2, Math.round(height * Q.mirror)), {
    type: THREE.HalfFloatType, samples: Q.mirrorSamples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  const S = { size: 0.3, height: 0.06, strength: 0.9, blur: 1, ...shadow };
  const shadowRT = () => new THREE.WebGLRenderTarget(Q.shadow, Q.shadow, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const shA = shadowRT(), shB = shadowRT();
  const U = {
    ...domeU,
    tMirror: { value: mirrorRT.texture }, tShadow: { value: shA.texture }, uMirrorVP: { value: new THREE.Matrix4() },
    uColor: { value: col(F.color) }, uF0: { value: F.f0 }, uReflect: { value: F.reflect }, uRough: { value: F.rough }, uWet: { value: F.wet },
    uPuddle: { value: F.puddle }, uTime: { value: 0 }, uFade0: { value: F.fade[0] }, uFade1: { value: F.fade[1] },
    uPool: { value: new THREE.Vector4(0, 0, 1, 0) }, uPoolColor: { value: col('#000000') },
    uCaustic: { value: new THREE.Vector4(0, 0, 1, 0) }, uCausticColor: { value: col('#ffb060') }, uCausticShape: { value: new THREE.Vector4(1, 0, 0, 0) },
    // Ortam küpüne pişen fon lekesi (relight anındaki değerler): sıvı, küpten softbox'ları ayıklarken bunu çıkarır.
    uBakedGlow: { value: new THREE.Color() }, uBakedGlowDir: { value: new THREE.Vector3(0, 0, -1) }, uBakedGlowSize: { value: new THREE.Vector2(1, 1) },
    uShadowBox: { value: new THREE.Vector4(0, 0, S.size, S.strength) },
    uRipple: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -1, 0)) }, uRippleSpeed: { value: 0.22 }, uRippleLength: { value: 0.004 },
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader: WORLD_VERT, fragmentShader: FLOOR_FRAG }));
  floor.renderOrder = -5;
  scene.add(floor);

  // Temas gölgesi: sahne alttan, dik bir kamerayla çizilir; her nokta zemine yakınlığı kadar karartır (en koyusu kalır), sonra bulanıklaştırılır.
  const shadowCam = new THREE.OrthographicCamera(-S.size, S.size, S.size, -S.size, 0, S.height);
  shadowCam.rotation.x = Math.PI / 2;
  const shadowMat = new THREE.ShaderMaterial({
    uniforms: { uH: { value: S.height } }, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: /* glsl */ `#include <common>
      varying float vH;
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        vec4 w = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        vH = (modelMatrix * w).y;
      }`,
    fragmentShader: /* glsl */ `uniform float uH; varying float vH; void main() { float a = 1.0 - clamp(vH / uH, 0.0, 1.0); gl_FragColor = vec4(vec3(a * a), 1.0); }`,
  });
  const blur = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `uniform sampler2D tMap; uniform vec2 uDir; varying vec2 vUv;
      void main() { float s = 0.0, w = 0.0; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 18.0); s += texture2D(tMap, vUv + uDir * float(i)).r * k; w += k; } gl_FragColor = vec4(vec3(s / w), 1.0); }`,
  }));

  const mirrorCam = new THREE.PerspectiveCamera();
  const hidden = new Set([floor]);       // ayna ve gölge geçişlerinde çizilmeyenler
  const noShadow = new Set([dome]);      // yalnız gölge geçişinde çizilmeyenler
  const strips = [];
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), clear = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);

  const withHidden = (set, fn) => {
    const was = []; for (const o of set) { was.push([o, o.visible]); o.visible = false; }
    try { fn(); } finally { for (const [o, v] of was) o.visible = v; }
  };

  const api = {
    scene, floor, dome, quality: Q, uniforms: U,
    get environment() { return envRT.texture; },
    get rig() { return current; },
    relight,
    /** Ayna ve gölge geçişlerinde (ya da yalnız gölgede) çizilmeyecek nesneler: toz, yardımcı düzlemler. */
    exclude(object, { shadowOnly = false } = {}) { (shadowOnly ? noShadow : hidden).add(object); return object; },
    /** Gezdirilebilen şerit ışık (RectAreaLight): yüzeylerin üstünden geçen parlama. Konumu ve yönü her karede sizden. */
    strip({ size = [0.06, 0.6], color = '#ffffff', power = 30 } = {}) {
      const light = new THREE.RectAreaLight(color, power, size[0], size[1]);
      scene.add(light); strips.push(light);
      return light;
    },
    update(camera, { time = 0, ripples = [], glow = null, envRotation = null, pool = null, caustic = null, shadows = true, mirror = true } = {}) {
      U.uTime.value = time;
      if (glow) {
        if (glow.at) domeU.uGlowDir.value.copy(dirOf(glow.at[0], glow.at[1]));
        if (glow.size) domeU.uGlowSize.value.set(glow.size[0] * RAD, glow.size[1] * RAD);
        if (glow.color || glow.power != null) domeU.uGlow.value.copy(col(glow.color ?? B.glow, glow.power ?? B.glowPower));
      }
      if (envRotation != null) scene.environmentRotation.set(0, envRotation * RAD, 0);
      if (pool) { U.uPool.value.set(pool.at[0], pool.at[1], pool.radius ?? 0.3, 0); U.uPoolColor.value.copy(col(pool.color ?? '#ffffff', pool.power ?? 0.1)); }
      if (caustic) {
        U.uCaustic.value.set(caustic.at[0], caustic.at[1], caustic.radius ?? 0.05, caustic.power ?? 1); U.uCausticColor.value.copy(col(caustic.color ?? '#ffb060'));
        // angle: ışığın zeminde ilerlediği yön (azimut°, dirOf ile aynı: 0 = +z, 90 = +x) · length: lekenin boyu (m; yoksa yuvarlak havuz)
        const a = (caustic.angle ?? 0) * RAD; U.uCausticShape.value.set(Math.sin(a), Math.cos(a), caustic.length ?? 0, 0);
      }
      for (let i = 0; i < 4; i++) { const r = ripples[i]; if (r) U.uRipple.value[i].set(r[0], r[1], r[2], r[3] ?? 1); else U.uRipple.value[i].set(0, 0, -1, 0); }

      camera.updateMatrixWorld();
      const target = renderer.getRenderTarget(), auto = renderer.autoClear;
      renderer.getClearColor(clear); const alpha = renderer.getClearAlpha();
      renderer.autoClear = true;

      // 1 · Temas gölgesi
      if (shadows) {
        const bg = scene.background;
        scene.background = null; scene.overrideMaterial = shadowMat;
        renderer.setClearColor(0x000000, 1);
        withHidden(new Set([...hidden, ...noShadow]), () => { renderer.setRenderTarget(shA); renderer.render(scene, shadowCam); });
        scene.overrideMaterial = null; scene.background = bg;
        const m = blur.material.uniforms, px = S.blur * 1.6 / 512;
        m.tMap.value = shA.texture; m.uDir.value.set(px, 0); renderer.setRenderTarget(shB); blur.render(renderer);
        m.tMap.value = shB.texture; m.uDir.value.set(0, px); renderer.setRenderTarget(shA); blur.render(renderer);
      }

      // 2 · Zemin yansıması: kamera zemin düzlemine göre yansıtılır (Reflector'daki gibi), sahne oradan çizilir.
      if (mirror && camera.position.y > 0) {
        v1.setFromMatrixPosition(camera.matrixWorld);
        v2.set(0, 0, -1).transformDirection(camera.matrixWorld).add(v1);          // bakılan nokta
        v3.set(0, 1, 0).transformDirection(camera.matrixWorld);
        mirrorCam.position.set(v1.x, -v1.y, v1.z);
        mirrorCam.up.copy(v3.reflect(UP));
        mirrorCam.lookAt(v2.x, -v2.y, v2.z);
        mirrorCam.near = camera.near; mirrorCam.far = camera.far;
        mirrorCam.projectionMatrix.copy(camera.projectionMatrix); mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        mirrorCam.updateMatrixWorld();
        U.uMirrorVP.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
        renderer.setClearColor(0x000000, 1);
        withHidden(hidden, () => { renderer.setRenderTarget(mirrorRT); renderer.render(scene, mirrorCam); });
      }
      renderer.setClearColor(clear, alpha); renderer.autoClear = auto;
      renderer.setRenderTarget(target);
    },
    dispose() {
      envRT?.dispose(); mirrorRT.dispose(); shA.dispose(); shB.dispose(); blur.dispose(); shadowMat.dispose();
      floor.geometry.dispose(); floor.material.dispose(); dome.geometry.dispose(); dome.material.dispose();
      for (const l of strips) scene.remove(l);
    },
  };
  relight(rig);
  return api;
}

// ─────────────────────────────────────────── Ton eğrisi ───────────────────────────────────────────

/**
 * Rengi koruyan ton eğrisi: ACES'in (three.js'teki uyarlama) gri eğrisi yalnız EN PARLAK kanala uygulanır, ötekiler onunla aynı oranda
 * ölçeklenir. ACES'i kanallara tek tek uygulamak tonu kaydırır (turuncu kırmızıya, sarı hardala döner); burada griler ACES'teki gibi çıkar,
 * renkler yazıldığı tonda ve doygunlukta kalır. `lsTone` GLSL karşılığı, `lsUntone` tersidir (0…0,93).
 */
export const toneCurve = (m) => { const v = Math.max(0, m) / 0.6; return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081); };
const TONE = /* glsl */ `
  float lsTone(float m) { float v = max(m, 0.0) / 0.6; return max(0.0, (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081)); }`;
// ACES (three.js'in ACESFilmicToneMapping'i ile aynı): kanal kanal çalışır.
const ACES = /* glsl */ `
  vec3 lsAces(vec3 c) {
    c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c / 0.6);
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
  }`;
const acesFilm = (r, g, b) => {
  const f = (v) => { v /= 0.6; return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081); };
  const [x, y, z] = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b].map(f), q = (v) => Math.min(1, Math.max(0, v));
  return [q(1.60475 * x - 0.53108 * y - 0.07367 * z), q(-0.10208 * x + 1.10813 * y - 0.00605 * z), q(-0.00327 * x - 0.07276 * y + 1.07602 * z)];
};
// Bir "görünen renk": kameradaki hâli (ekran, doğrusal) verilen parlaklıkta c olsun diye sahneye yazılması gereken değer.
export const SEEN_GLSL = /* glsl */ `
  float lsUntone(float y) { y = clamp(y, 0.0, 0.93); float a = 1.0 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = -(0.000090537 + 0.238081 * y); return 0.6 * (-b + sqrt(max(0.0, b * b - 4.0 * a * c))) / (2.0 * a); }
  vec3 lsSeen(vec3 c, float base) { float m = max(max(c.r, c.g), max(c.b, 1e-4)); return c * (0.18 * pow(lsUntone(m) / 0.18, 1.0 / 1.07) / (m * base)); }
  // Sıvının ardındaki ışık → görünen parlaklık: karanlık fonda da kendi rengini gösterir (saçılma), renkli ışık onu ancak biraz boyar.
  vec3 lsBehind(vec3 b, float ref) { float l = dot(b, vec3(0.2126, 0.7152, 0.0722)); return (0.56 + 0.52 * (1.0 - exp(-l / ref))) * mix(vec3(1.0), clamp(b / max(l, 1e-4), 0.0, 1.8), 0.03); }`;

// ─────────────────────────────────────────── Kahraman malzemeler ───────────────────────────────────────────

// Kabın tabanı zemine oturur: aşağı bakan yüzeye ışık ulaşmaz. Ortam küpü bunu bilmez; zemindeki yansımada (kamera aşağıdan
// bakarken) taban, sıyırma açısında arka softbox'ı bembeyaz yansıtır ve şişenin dibinde bir parlama olurdu.
const FOOT = /* glsl */ `{ float lsUp = 1.0 - 0.97 * smoothstep(0.55, 0.95, -inverseTransformDirection(normal, viewMatrix).y); reflectedLight.indirectSpecular *= lsUp; reflectedLight.directSpecular *= lsUp; }`;
// Ağzı açık boş bardağın düz iç dibi sıyırma açısında softbox'ı ayna gibi yansıtır (gerçekte orada bardağın karşı cidarı görünür).
const OPEN = /* glsl */ `{ float lsIn = 1.0 - 0.95 * smoothstep(0.965, 0.995, inverseTransformDirection(normal, viewMatrix).y); reflectedLight.indirectSpecular *= lsIn; reflectedLight.directSpecular *= lsIn; }`;

/**
 * Gerçek cam: iletim (transmission), kalınlık, kırılma indisi, renk soğurması ve (three.js sürümü destekliyorsa) dağılma.
 * Çift yüzlüdür: arka yüzler iletim tamponuna da çizilir, kalın camın iç yansımalarını verir.
 */
export function glassMaterial({ color = '#ffffff', ior = 1.52, thickness = 0.004, roughness = 0, dispersion = 0, tint = null, tintDistance = 0.05, inner = 1, edge = 0, foot = false, side = THREE.DoubleSide, ...rest } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color, metalness: 0, roughness, transmission: 1, ior, thickness, specularIntensity: 1, side,
    attenuationColor: tint ?? '#ffffff', attenuationDistance: tint ? tintDistance : 1e12, ...rest,
  });
  if ('dispersion' in m) m.dispersion = dispersion;
  // (`isinf` yaması için bkz. stableShaders: three.js'in ortak parçasında, bütün iletimli malzemeler için.)
  m.onBeforeCompile = (shader) => {
    // inner < 1: arka yüzlerin (camın içinden görülen duvarlar ve taban) ayna yansıması kısılır. Ortam küpü örtmeyi bilmez: sıyırma
    // açısında camın içi softbox'ı tam yansıtır (gerçekte orada sıvı, kapak ya da zemin görünürdü) ve pahta, tabanda bembeyaz şeritler
    // çıkar. Arka yüz çiziminde three.js sarımı çevirir, gl_FrontFacing orada da doğrudur: ayırt eden FLIP_SIDED tanımıdır.
    if (inner !== 1) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n#ifdef FLIP_SIDED\n  reflectedLight.indirectSpecular *= ${inner.toFixed(4)}; reflectedLight.directSpecular *= ${inner.toFixed(4)};\n#endif\n`);
    // edge > 0: koyu alan kenarı. Aydınlık fonda camın kenarına siyah kartlar yansır; ekran uzayındaki iletim bunu bilmez, cam beyazda erir.
    // Sıyırma açısında geçen ışık bu kadar kısılır (yüz karşıdan bakınca berrak kalır).
    if (foot) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FOOT}${foot === 'open' ? OPEN : ''}`);
    if (edge > 0) shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_fragment>', `#include <transmission_fragment>\n  totalDiffuse *= 1.0 - ${edge.toFixed(4)} * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.2);\n`);
  };
  m.customProgramCacheKey = () => (inner !== 1 ? `lightstage-glass-inner${inner.toFixed(4)}` : 'lightstage-glass') + (edge > 0 ? `-edge${edge.toFixed(4)}` : '') + (foot ? `-foot${foot === 'open' ? 'open' : ''}` : '');
  return m;
}

/** Su: camın düşük indisli hâli (damlalar, sıçrama). */
export const waterMaterial = (options = {}) => glassMaterial({ ior: 1.333, thickness: 0.003, side: THREE.FrontSide, ...options });

/**
 * Kabın içindeki sıvı. Bilerek opaktır: three.js'in iletimi ekran uzayındadır ve iletimli nesneler birbirini göremez; camın
 * ARDINDAKİ sıvı iletimli olsaydı görünmezdi. Bunun yerine sıvı kendi kırılmasını hesaplar; cam kabuk bu opak sıvıyı iletim
 * tamponunda görür ve kırar.
 *   bounds: { x, z, y0, y1 } verilirse (createVessel kendisi verir) bakış ışını yüzeyde kırılır ve sıvının KUTUSUNDA izlenir: yan
 *     duvarlarda ve yüzeyin altında tam iç yansıma (en çok 4 sekme), gerçek yol uzunluğuyla Beer–Lambert soğurması, çıkışta
 *     yeniden kırılma. Çıkan ışın fonu görür: `studio` (createLightStage'in döndürdüğü) verilmişse fonun o karedeki ışık lekesini,
 *     zemini ve zemindeki kostik havuzu; verilmemişse yalnız ortam küpünü.
 *   bounds yoksa (kabarcıklar, serbest biçimler) eski yaklaşım: küre varsayımıyla tek kırılma (`lens`, `thickness`, `edge`).
 *   color: `distance` kadar yolda kalan renk · blur: bulanıklık 0…1 · gain: parlaklık · pillow: kutunun yüzlerinin bombesi
 *   (çıkış normalini eğer; fon mercekten bakılmış gibi bükülür) · lens: bounds varken bombenin çarpanı.
 *   seen: true (ya da ışık düzeninin pozlaması, sayı) → `color` sıvının BU KAPTA görünen rengidir: aydınlık yerinde ekranda yazıldığı gibi çıkar
 *     (createLightStage + filmGrade({ tone: 'true' }) ile). `distance` o zaman kapta ışığın aldığı olağan yoldur; kısa yol açık, uzun yol koyudur.
 */
export function liquidMaterial({ color = '#c8731a', distance = 0.03, thickness = 0.03, ior = 1.36, lens = 0.3, blur = 0.08, gain = 1, edge = 0, roughness = 0.02, bounds = null, pillow = 0.14, meniscus = 0.0012, scatter = 0, studio = null, seen = 0, seenRef = 0.3, ...rest } = {}) {
  const S0 = Number(seen), c = new THREE.Color(color), k = (v) => -Math.log(Math.max(1e-4, v)) / distance;
  const uniforms = {
    uLiqAbsorb: { value: new THREE.Vector3(k(c.r), k(c.g), k(c.b)) }, uLiqThick: { value: thickness }, uLiqIor: { value: ior },
    uLiqLens: { value: lens }, uLiqBlur: { value: blur }, uLiqGain: { value: gain }, uLiqEdge: { value: edge }, uLiqRef: { value: 1 / distance },
  };
  const SU = studio?.uniforms ?? null;
  if (bounds) {
    uniforms.uLiqLo = { value: new THREE.Vector3(-bounds.x, bounds.y0, -bounds.z) }; uniforms.uLiqHi = { value: new THREE.Vector3(bounds.x, bounds.y1, bounds.z) };
    uniforms.uLiqPillow = { value: pillow * (0.4 + 2 * lens) }; uniforms.uLiqMeniscus = { value: Math.max(1e-5, meniscus) }; uniforms.uLiqScatter = { value: scatter };
    if (SU) for (const n of ['uTop', 'uHorizon', 'uGlow', 'uGlowDir', 'uGlowSize', 'uBakedGlow', 'uBakedGlowDir', 'uBakedGlowSize', 'uCaustic', 'uCausticShape', 'uCausticColor', 'uTime', 'uColor']) uniforms[n] = SU[n];
  }
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', metalness: 0, roughness, ior, ...rest });
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (bounds) {
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vLiqPos, vLiqEye, vLiqN;\nvoid main() {')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLiqPos = position; vLiqN = normal; vLiqEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', /* glsl */ `uniform vec3 uLiqAbsorb, uLiqLo, uLiqHi; uniform float uLiqIor, uLiqBlur, uLiqGain, uLiqPillow, uLiqMeniscus, uLiqScatter, uLiqRef; uniform mat4 modelMatrix;
          varying vec3 vLiqPos, vLiqEye, vLiqN;
          #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
          ${S0 ? SEEN_GLSL : ''}
          ${SU ? `${DOME} ${CAUSTIC} uniform vec3 uColor, uBakedGlow, uBakedGlowDir; uniform vec2 uBakedGlowSize;` : ''}
          // Sıvıdan çıkan ışının gördüğü: p (dünya) noktasından w yönünde.
          vec3 lsLiquidBackdrop(vec3 p, vec3 w) {
            vec3 q = envMapRotation * w;
            vec3 env = textureLod(envMap, q, roughnessToMip(uLiqBlur)).rgb * envMapIntensity;
            ${SU ? /* glsl */ `
            // Küpte softbox'lar ve PİŞMİŞ fon var; fonun o karedeki hâli (leke yer değiştirir) işlevden, softbox'lar küpten gelir.
            vec3 boxes = max(env - (q.y >= 0.0 ? lsDomeUpWith(q, uBakedGlow, uBakedGlowDir, uBakedGlowSize) : vec3(1e3)), 0.0);
            boxes = boxes / (1.0 + boxes / 0.6);                         // sıvının ardındaki softbox: parlak kehribar bir pano, beyaz bir levha değil
            if (w.y >= 0.0) return lsDomeUp(w) + boxes;
            vec2 xz = p.xz + w.xz * (max(p.y, 0.0) / max(-w.y, 1e-3));
            float fr = 0.04 + 0.96 * pow(1.0 - min(1.0, -w.y), 5.0);
            return (uColor + lsCaustic(xz)) * (1.0 - fr) + lsDomeUp(vec3(w.x, -w.y, w.z)) * fr;` : /* glsl */ `
            return env / (1.0 + env / 2.5);`}
          }
          #endif
          void main() {`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
          {
            vec3 lI = normalize(vLiqPos - vLiqEye), lN = normalize(vLiqN);
            if (dot(lN, lI) > 0.0) lN = -lN;
            float lfin = 0.02 + 0.98 * pow(1.0 - clamp(-dot(lN, lI), 0.0, 1.0), 5.0);
            vec3 ld = refract(lI, lN, 1.0 / uLiqIor);
            if (dot(ld, ld) < 1e-4) ld = lI;
            vec3 lp = clamp(vLiqPos, uLiqLo, uLiqHi), lout = ld;
            float lpath = 0.0, lgate = 0.6;
            for (int i = 0; i < 4; i++) {
              vec3 sd = mix(vec3(-1.0), vec3(1.0), step(0.0, ld));
              vec3 tt = max((mix(uLiqLo, uLiqHi, step(0.0, ld)) - lp) * sd / max(abs(ld), vec3(1e-6)), 0.0);
              float t = min(tt.x, min(tt.y, tt.z));
              lp += ld * t; lpath += t;
              vec3 n;                                               // çıkış yüzünün dış normali; yan yüzler bombeli
              if (tt.y <= t) n = vec3(0.0, sd.y, 0.0);
              else {
                float py = 0.5 * uLiqPillow * (2.0 * (lp.y - uLiqLo.y) / (uLiqHi.y - uLiqLo.y) - 1.0);
                n = tt.x <= t ? vec3(sd.x, py, uLiqPillow * lp.z / uLiqHi.z) : vec3(uLiqPillow * lp.x / uLiqHi.x, py, sd.z);
              }
              n = normalize(n);
              vec3 r = refract(ld, -n, uLiqIor);
              if (dot(r, r) > 1e-4) { lout = r; lgate = 1.0 - (0.02 + 0.98 * pow(1.0 - clamp(dot(r, n), 0.0, 1.0), 5.0)); break; }
              ld = reflect(ld, n); lout = ld;                       // tam iç yansıma: duvar ayna olur
            }
            vec3 lw = normalize(mat3(modelMatrix) * lout), lpw = (modelMatrix * vec4(lp, 1.0)).xyz;
            vec3 ltr = exp(-uLiqAbsorb * ${S0 ? 'mix(0.72, 1.0, clamp(lpath * uLiqRef, 0.0, 1.35)) / uLiqRef' : 'lpath'}), lcol = ${S0 ? `lsSeen(ltr * lsBehind(lsLiquidBackdrop(lpw, lw), ${seenRef.toFixed(3)}), ${S0.toFixed(3)})` : 'lsLiquidBackdrop(lpw, lw) * ltr * lgate'};
            // Saçılma: sıvı, ortamın yaygın ışığını kendi renginde biraz geri verir; yol uzadıkça doyar. Karanlık fonun önünde
            // (ya da yukarıdan dibe bakarken) sıvı kapkara kalmaz, derin kehribar görünür.
            if (uLiqScatter > 0.0) {
              vec3 amb = textureLod(envMap, envMapRotation * vec3(0.0, 1.0, 0.0), ENVMAP_MAX_LOD).rgb * envMapIntensity;
              lcol += uLiqScatter * amb * exp(-uLiqAbsorb * 0.035) * (1.0 - exp(-lpath * 40.0)) * (0.3 + 0.7 * ltr);
            }
            // Menisküs: düzeyin üstünde cidara tırmanan ince kama. Dışarıdan bakınca içbükey yüzeyin ALTI görünür: tam iç yansımayla
            // derindeki sıvıyı gösterir (koyu bir bant), en üstte kama incelir ve tepedeki ışığı geçirir (ince parlak çizgi).
            float lmen = clamp((vLiqPos.y - uLiqHi.y) / uLiqMeniscus, 0.0, 1.0);
            if (lmen > 0.0) {
              vec3 up = textureLod(envMap, envMapRotation * normalize(vec3(lI.x, 2.5, lI.z)), roughnessToMip(0.3)).rgb * envMapIntensity;
              up = up / (1.0 + up / 1.5) * exp(-uLiqAbsorb * uLiqMeniscus * 3.0);
              lcol = mix(lcol * mix(1.0, 0.45, smoothstep(0.0, 0.3, lmen)), up, smoothstep(0.62, 0.95, lmen));
            }
            totalEmissiveRadiance += lcol * (1.0 - lfin) * uLiqGain;
          }
          #endif`)
        // Yalnız serbest yüzey (üst) havaya bakar ve ayna gibi yansıtır. Yanlar ve dip cama yapışıktır (indisler yakın): yansıma
        // yok denecek kadar azdır. Kısılmasa sıvının dibi, zemindeki yansımada softbox'ı bembeyaz gösterir.
        .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
          { float lfree = mix(0.06, 1.0, smoothstep(0.5, 0.9, normalize(vLiqN).y)); reflectedLight.indirectSpecular *= lfree; reflectedLight.directSpecular *= lfree; }`);
      return;
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `uniform vec3 uLiqAbsorb; uniform float uLiqThick, uLiqIor, uLiqLens, uLiqBlur, uLiqGain, uLiqEdge, uLiqRef;\n${S0 ? SEEN_GLSL : ''}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
        {
          vec3 lI = -normalize(vViewPosition), lN = normal;
          vec3 r1 = refract(lI, lN, 1.0 / uLiqIor);
          if (dot(r1, r1) < 1e-4) r1 = reflect(lI, lN);
          float ct = clamp(-dot(lN, r1), 0.0, 1.0);
          vec3 nq = reflect(lN, r1);                                  // küre varsayımıyla çıkış noktasının dış normali
          vec3 r2 = refract(r1, -nq, uLiqIor);
          if (dot(r2, r2) < 1e-4) r2 = reflect(r1, -nq);
          float lens = uLiqLens * (1.0 - abs(inverseTransformDirection(lN, viewMatrix).y));   // üst yüzey mercek değildir: ışın dibe iner
          vec3 ldir = normalize(mix(lI, r2, lens));
          float nv = clamp(dot(lN, -lI), 0.0, 1.0);
          float path = uLiqThick * mix(1.0 / max(ct, 0.25), 2.0 * ct, lens) * (1.0 + uLiqEdge * min(1.0 - nv * nv, 0.12));   // kenarlara doğru koyulaşma
          vec3 lw = inverseTransformDirection(ldir, viewMatrix);
          vec3 lenv = textureLod(envMap, envMapRotation * lw, roughnessToMip(uLiqBlur)).rgb * envMapIntensity;
          lenv = lenv / (1.0 + lenv / 2.5);                              // softbox'a doğrudan bakan ışın patlamasın (yumuşak sınır)
          float lf = 0.02 + 0.98 * pow(1.0 - clamp(dot(lN, -lI), 0.0, 1.0), 5.0);
          ${S0 ? /* glsl */ `
          float lref = path / (uLiqThick * mix(1.0, 2.0, uLiqLens));      // ortadan bakışta 1
          vec3 ltr = exp(-uLiqAbsorb / uLiqRef * mix(0.55, 1.0, clamp(lref, 0.0, 1.4)));
          totalEmissiveRadiance += lsSeen(ltr * lsBehind(lenv, ${seenRef.toFixed(3)}), ${S0.toFixed(3)}) * (1.0 - lf);` : 'totalEmissiveRadiance += lenv * exp(-uLiqAbsorb * path) * (1.0 - lf) * uLiqGain;'}
        }
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FOOT}`);
  };
  m.customProgramCacheKey = () => (bounds ? (SU ? 'lightstage-liquid-studio' : 'lightstage-liquid-box') : 'lightstage-liquid') + (S0 ? `-seen${S0}-${seenRef}` : '');
  return m;
}

/** Tohumlu fırça izi dokuları: çizgiler doku x ekseni boyunca uzanır. → { normalMap, roughnessMap } */
function brushedMaps(seed, size = 512) {
  const rng = mulberry32(seed), h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const base = rng(), fine = rng();
    let x = Math.floor(rng() * size), run = 0, v = rng();
    for (let i = 0; i < size; i++) {
      if (run-- <= 0) { run = 40 + Math.floor(rng() * 400); v = rng(); }      // çizgiler yer yer kesilir
      h[y * size + ((x + i) % size)] = 0.55 * base + 0.3 * v + 0.15 * fine;
    }
  }
  const nrm = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x], dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)];
    nrm.set([128 - dx * 60, 128 - dy * 110, 255, 255], i * 4);
    const r = 200 + 55 * h[i]; rgh.set([r, r, r, 255], i * 4);
  }
  const tex = (data) => { const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return { normalMap: tex(nrm), roughnessMap: tex(rgh) };
}

/**
 * Metal. finish: 'polished' | 'brushed' (yönlü fırça izi, anizotropik parlama) | 'anodised' (renkli, saten) | 'satin'.
 * turned: true → torna izi (çizgiler geometrinin u ekseni boyunca, örneğin bir silindirin çevresinde döner; parlama eksen boyunca uzar).
 * Anizotropi için geometride `uv` bulunmalıdır.
 */
export function metalMaterial({ color = '#d8d2c6', finish = 'brushed', roughness = null, anisotropy = null, turned = true, seed = 7, repeat = [3, 3], grain = 0.35, ...rest } = {}) {
  const F = { polished: [0.05, 0], brushed: [0.3, 0.8], anodised: [0.38, 0.45], satin: [0.46, 0] }[finish];
  if (!F) throw new Error(`Light stage: unknown metal finish "${finish}" (known: polished, brushed, anodised, satin)`);
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: roughness ?? F[0], ...rest });
  const an = anisotropy ?? F[1];
  if (an > 0) {
    m.anisotropy = an; m.anisotropyRotation = turned ? Math.PI / 2 : 0;
    const maps = brushedMaps(seed);
    for (const t of Object.values(maps)) t.repeat.set(repeat[0], repeat[1]);
    m.normalMap = maps.normalMap; m.normalScale = new THREE.Vector2(grain, grain); m.roughnessMap = maps.roughnessMap;
  }
  return m;
}

/** Lake: pürüzlü renkli taban üstünde ayna gibi vernik katmanı (clearcoat). metallic > 0 → metalik boya. */
export function lacquerMaterial({ color = '#7a0f1c', roughness = 0.5, clearcoat = 1, clearcoatRoughness = 0.03, metallic = 0, ...rest } = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness, metalness: metallic, clearcoat, clearcoatRoughness, ...rest });
}

/**
 * Yaldız baskı: camın ya da kutunun üstünde metalik yazı. `textPlane` ile aynı seçenekleri alır (font, size, letterSpacing);
 * yazı yazılımsal çizilir (her sayfa yüklemesinde aynı pikseller). Opak bir yüzeyde 0,1 mm öne, camda 0,2 mm İÇERİ koyun: cam
 * yazıyı iletim tamponundan kırarak gösterir; öne konursa hem kendisi hem kırılmış kopyası görünür.
 */
export function foilLabel(text, { color = '#f1dcae', roughness = 0.5, metalness = 0.4, ...opts } = {}) {
  const plane = textPlane(text, { ...opts, hud: false });
  const map = plane.material.map;
  plane.material.dispose();
  // Opak ve örtmeyle (alpha-to-coverage) kenar yumuşatmalı: iletim tamponuna girer, üstündeki damlalar yazıyı kırar.
  plane.material = new THREE.MeshPhysicalMaterial({ color, metalness, roughness, map, alphaTest: 0.5, alphaToCoverage: true, side: THREE.FrontSide });
  return plane;
}

// ─────────────────────────────────────────── Kap: cam gövde ve içindeki sıvı ───────────────────────────────────────────

/** Pahlı dikdörtgen kesit: sekiz yüz (dört ana, dört pah). round → 1 oldukça kesit daireye döner (boyun). */
function sectionPoint(ring, face, t, out) {
  const { hw: a, hd: b, c, round } = ring;
  const C = [[a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b]];
  const p = C[face], q = C[(face + 1) % 8];
  let x = lerp(p[0], q[0], t), z = lerp(p[1], q[1], t);
  if (ring.arc && face % 2) {                       // yuvarlak köşe: pah yerine çeyrek yay (sıvının iç köşeleri)
    const cx = Math.abs(p[0]) < Math.abs(q[0]) ? p[0] : q[0], cz = Math.abs(p[1]) < Math.abs(q[1]) ? p[1] : q[1], a = t * Math.PI / 2;
    x = cx + (p[0] - cx) * Math.cos(a) + (q[0] - cx) * Math.sin(a); z = cz + (p[1] - cz) * Math.cos(a) + (q[1] - cz) * Math.sin(a);
  }
  if (round > 0) { const ang = Math.atan2(z / b, x / a); x = lerp(x, a * Math.cos(ang), round); z = lerp(z, b * Math.sin(ang), round); }
  out[0] = x; out[1] = z;
  return out;
}
const FACE_SEGS_SHARP = [12, 3, 14, 3, 12, 3, 14, 3];

const ROUND_SEGS = [12, 8, 14, 8, 12, 8, 14, 8];

/** Halkalardan gövde örer. Köşe çizgilerinde köşeler çiftlenir: yüzler kendi içinde yumuşak, pahlar keskin kalır (smooth: çiftler birleşir). */
function loft(rings, FACE_SEGS = FACE_SEGS_SHARP, smooth = false) {
  const pos = [], uv = [], idx = [], per = FACE_SEGS.reduce((s, n) => s + n + 1, 0), tmp = [0, 0];
  const y0 = rings[0].y, y1 = rings[rings.length - 1].y;
  rings.forEach((ring, j) => {
    let k = 0;
    for (let f = 0; f < 8; f++) for (let i = 0; i <= FACE_SEGS[f]; i++, k++) {
      sectionPoint(ring, f, i / FACE_SEGS[f], tmp);
      pos.push(tmp[0], ring.y, tmp[1]); uv.push((f + i / FACE_SEGS[f]) / 8, ring.v ?? (ring.y - y0) / (y1 - y0 || 1));
    }
    if (!j) return;
    let base = 0;
    for (let f = 0; f < 8; f++) {
      for (let i = 0; i < FACE_SEGS[f]; i++) { const a = (j - 1) * per + base + i, b = a + per; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      base += FACE_SEGS[f] + 1;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // Yüz sınırlarındaki çift köşelerin normalleri ortalanır: smooth → her halkada (köşe yumuşak döner), yoksa halkanın `soft` payı kadar
  // (omuzda pah çizgisi erir: parlama yüzden paha kırılmadan geçer).
  const n = g.attributes.normal.array;
  for (let j = 0; j < rings.length; j++) {
    const k = smooth ? 1 : rings[j].soft ?? 0;
    if (k <= 0) continue;
    let base = 0;
    for (let f = 0; f < 8; f++) {
      const a = (j * per + base + FACE_SEGS[f]) * 3, b = (j * per + (f === 7 ? 0 : base + FACE_SEGS[f] + 1)) * 3;
      const x = n[a] + n[b], y = n[a + 1] + n[b + 1], z = n[a + 2] + n[b + 2], l = Math.hypot(x, y, z) || 1;
      for (const o of [a, b]) {
        const mx = lerp(n[o], x / l, k), my = lerp(n[o + 1], y / l, k), mz = lerp(n[o + 2], z / l, k), ml = Math.hypot(mx, my, mz) || 1;
        n[o] = mx / ml; n[o + 1] = my / ml; n[o + 2] = mz / ml;
      }
      base += FACE_SEGS[f] + 1;
    }
  }
  return g;
}

/**
 * Cam kap ve içindeki sıvı: pahlı dikdörtgen kesitli, kalın tabanlı bir flakon (ya da bardak). Ölçüler metre.
 *   width, depth, height: gövde · bevel: pah · shoulder: omuz yarıçapı · neck: [yarıçap, boy] (null: ağzı açık bardak) ·
 *   wall, base: cidar ve taban kalınlığı · fill: sıvı düzeyi 0…1 · meniscus: sıvının cidara tırmanması (m) ·
 *   pillow: iç boşluğun yüzlerinin bombesi 0…1 (sıvı hafif mercek gibi kırar).
 * Döner: { group, glass, liquid, level, height, inner: { x, z, y0, y1 } (sıvının kutusu: kabarcıklar için), surface(u, v) }.
 * surface(u, v): gövdenin dış yüzünde bir nokta ve normali; u ∈ [0, 1) çevrede yay uzunluğuyla döner, v ∈ [0, 1] tabandan omzun
 * başına. faces: { right, front, left, back } → o yüzün [u0, u1] aralığı (front: kameraya bakan +z yüzü; u arttıkça x azalır).
 */
export function createVessel({
  width = 0.058, depth = 0.032, height = 0.078, bevel = 0.0045, shoulder = 0.007, neck = [0.0085, 0.012],
  wall = 0.0026, base = 0.011, fill = 0.82, meniscus = 0.0012, pillow = 0.14, glass = {}, liquid = {}, studio = null,
} = {}) {
  const W = width / 2, D = depth / 2, f = Math.min(0.0016, bevel), rings = [];
  const body = (y, inset, round = 0, soft = 0) => rings.push({ y, hw: Math.max(1e-5, W - inset), hd: Math.max(1e-5, D - inset), c: Math.max(0, bevel * (1 - inset / Math.min(W, D))), round, soft });
  // Taban: ortadan dışa, hafif içbükey, sonra yuvarlatılmış kenar
  body(0.0006, Math.min(W, D) - 1e-5); body(0.0006, Math.min(W, D) * 0.5); body(0, f * 2.2);
  for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; body(f - f * Math.cos(a), f - f * Math.sin(a)); }
  const top = height - shoulder;
  for (let i = 1; i <= 6; i++) body(lerp(f, top, i / 6), 0);
  // Omuz: yuvarlak köşe, sonra boyna doğru hafif eğimli üst yüz
  // Üst yüz boyna doğru hafifçe yükselir; omuz yayı tam yataya değil o eğime kadar döner, yoksa birleşimde teğet kırılır (kırık görünür).
  let slope = 0;
  if (neck) for (let k = 0; k < 3; k++) slope = Math.atan2(height + 0.0012 - (top + shoulder * Math.cos(slope)), Math.max(1e-6, W - shoulder * (1 - Math.sin(slope)) - neck[0] - 0.0015));
  const sweep = Math.PI / 2 - Math.max(0, slope), endIn = shoulder * (1 - Math.cos(sweep)), endY = top + shoulder * Math.sin(sweep);
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * sweep; body(top + shoulder * Math.sin(a), shoulder * (1 - Math.cos(a)), 0, sstep(0, 0.6, i / 8)); }
  let lipY = height;
  if (neck) {
    const [nr, nh] = neck, n = 7;
    for (let i = 1; i <= n; i++) {
      const t = i / n, e = t * t * (3 - 2 * t);
      rings.push({ y: lerp(endY, height + 0.0012, e), hw: lerp(W - endIn, nr + 0.0015, e), hd: lerp(D - endIn, nr + 0.0015, e), c: bevel * (1 - endIn / Math.min(W, D)) * (1 - e), round: e * e, soft: 1 });
    }
    for (let i = 1; i <= 3; i++) { const a = (i / 3) * Math.PI / 2; rings.push({ y: height + 0.0012 + 0.0015 * Math.sin(a), hw: nr + 0.0015 * (1 - Math.sin(a)) + 0.0000, hd: nr + 0.0015 * (1 - Math.sin(a)), c: 0, round: 1 }); }
    lipY = height + 0.0027 + nh;
    rings.push({ y: lipY - 0.0006, hw: nr, hd: nr, c: 0, round: 1 }, { y: lipY, hw: nr - 0.0006, hd: nr - 0.0006, c: 0, round: 1 }, { y: lipY, hw: 1e-5, hd: 1e-5, c: 0, round: 1 });
  } else {
    // Bardak: dudak yuvarlanır, iç cidar tabana iner
    rings.push({ y: height + 0.0008, hw: W - shoulder - wall * 0.5, hd: D - shoulder - wall * 0.5, c: 0, round: 0 });
    for (let i = 0; i <= 5; i++) rings.push({ y: lerp(height, base, i / 5), hw: W - shoulder - wall, hd: D - shoulder - wall, c: Math.max(0, bevel - wall), round: 0 });
    rings.push({ y: base, hw: 1e-5, hd: 1e-5, c: 0, round: 0 });
  }
  const glassMesh = new THREE.Mesh(loft(rings), glass.isMaterial ? glass : glassMaterial({ thickness: wall * 2.2, ...glass }));
  glassMesh.renderOrder = 1;

  // Sıvı: cidar kadar içeride; üstte menisküs (kenarda cidara tırmanır, ortada düzleşir)
  const iw = W - wall, id = D - wall, ic = Math.max(0.0004, bevel - wall * 0.3), fi = 0.003, L = [];
  const level = lerp(base, (neck ? top : height) - wall, clamp(fill));
  const lr = (y, inset) => L.push({ y, hw: Math.max(1e-5, iw - inset), hd: Math.max(1e-5, id - inset), c: Math.max(0, ic * (1 - inset / Math.min(iw, id))), round: pillow, arc: true });
  lr(base, Math.min(iw, id) - 1e-5); lr(base, Math.min(iw, id) * 0.5); lr(base, fi);
  for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; lr(base + fi - fi * Math.cos(a), fi - fi * Math.sin(a)); }
  for (let i = 1; i <= 5; i++) lr(lerp(base + fi, level + meniscus, i / 5), 0);
  for (const s of [0.0006, 0.0014, 0.0028, 0.006, 0.012]) if (s < Math.min(iw, id)) lr(level + meniscus * Math.exp(-s / 0.0011), s);
  lr(level, Math.min(iw, id) * 0.6); lr(level, Math.min(iw, id) - 1e-5);
  const liquidMesh = fill > 0 ? new THREE.Mesh(loft(L, ROUND_SEGS, true), liquid.isMaterial ? liquid : liquidMaterial({ thickness: depth - 2 * wall, pillow, studio, bounds: { x: iw, z: id, y0: base, y1: level }, meniscus, ...liquid })) : null;

  const group = new THREE.Group();
  if (liquidMesh) group.add(liquidMesh);
  group.add(glassMesh);

  // Çevre parametresi yay uzunluğuyla ilerler (damlalar her yüzde aynı sıklıkta olsun); yüzlerin aralıkları `faces`tedir.
  const tmp = [0, 0], ref = { hw: W, hd: D, c: bevel, round: 0 }, lens = [], cuts = [0];
  for (let k = 0; k < 8; k++) { const p = sectionPoint(ref, k, 0, [0, 0]), q = sectionPoint(ref, k, 1, [0, 0]); lens.push(Math.hypot(q[0] - p[0], q[1] - p[1])); cuts.push(cuts[k] + lens[k]); }
  const total = cuts[8], span = (k) => [cuts[k] / total, cuts[k + 1] / total];
  const faces = { right: span(0), front: span(2), left: span(4), back: span(6) };
  const P = (u, y) => { const d = (((u % 1) + 1) % 1) * total; let k = 0; while (k < 7 && d > cuts[k + 1]) k++; sectionPoint(ref, k, (d - cuts[k]) / lens[k], tmp); return [tmp[0], y, tmp[1]]; };
  return {
    group, glass: glassMesh, liquid: liquidMesh, level, height, lip: lipY, wall, base, faces,
    inner: { x: iw, z: id, y0: base, y1: level },
    surface(u, v) {
      const y = lerp(f, top, clamp(v)), p = P(u, y).slice(), a = P(u - 1e-4, y).slice(), b = P(u + 1e-4, y).slice();
      const nx = b[2] - a[2], nz = -(b[0] - a[0]), l = Math.hypot(nx, nz) || 1, s = nx * p[0] + nz * p[2] < 0 ? -1 : 1;
      return { position: p, normal: [(s * nx) / l, 0, (s * nz) / l] };
    },
  };
}

// ─────────────────────────────────────────── Buğu damlaları ───────────────────────────────────────────

/**
 * Damlaların yerleşimi, düz veri olarak (saf). place(a, b) → { position: [x, y, z], normal: [x, y, z] }; a, b ∈ [0, 1], b yukarı doğru artar.
 * Büyükler önce yerleşir, hiçbiri üst üste binmez (uzamsal ızgara). bias: boy dağılımı (büyüdükçe küçük damla çoğalır).
 * → { count, stride: 10, data }: her damla [x, y, z, nx, ny, nz, yarıçap, a, b, rastgele].
 */
export function dropletLayout({ place, count = 1200, seed = 1, size = [0.00025, 0.002], bias = 3, spacing = 1.08, density = null } = {}) {
  if (typeof place !== 'function') throw new Error('Droplets: "place(a, b)" is required: it returns { position, normal } on the surface');
  const rng = mulberry32(seed), radii = [];
  for (let i = 0; i < count; i++) radii.push(size[0] + (size[1] - size[0]) * Math.pow(rng(), bias));
  radii.sort((p, q) => q - p);
  const cell = size[1] * 2.2, grid = new Map(), out = [], key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (const r of radii) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = rng(), b = rng(), keep = rng(), rnd = rng();
      if (density && keep > density(a, b)) continue;
      const { position: p, normal: n } = place(a, b);
      const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
      let free = true;
      for (let i = -1; i <= 1 && free; i++) for (let j = -1; j <= 1 && free; j++) for (let k = -1; k <= 1 && free; k++) {
        const list = grid.get(`${cx + i},${cy + j},${cz + k}`);
        if (list) for (const o of list) if (Math.hypot(p[0] - out[o], p[1] - out[o + 1], p[2] - out[o + 2]) < (r + out[o + 6]) * spacing) { free = false; break; }
      }
      if (!free) continue;
      const k = key(p[0], p[1], p[2]);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(out.length);
      out.push(p[0], p[1], p[2], n[0], n[1], n[2], r, a, b, rnd);
      break;
    }
  }
  return { count: out.length / 10, stride: 10, data: new Float32Array(out) };
}

/** Damla: temas açısı ~58° olan küre kesiti. Taban z = 0 düzleminde, yarıçapı 1. */
function capGeometry(seg = 14, rings = 6, contact = 58 * RAD) {
  const rho = 1 / Math.sin(contact), pos = [], nrm = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const phi = contact * (1 - j / rings);
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * TAU, s = Math.sin(phi), c = Math.cos(phi);
      pos.push(rho * s * Math.cos(th), rho * s * Math.sin(th), rho * (c - Math.cos(contact)));
      nrm.push(s * Math.cos(th), s * Math.sin(th), c);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx);
  return g;
}

/** Bir koşucu damlanın t anına kadar indiği yol (b biriminde): takılıp bırakarak iner. Saf. */
export function runnerTravel(time, { start = 0, pace = 0.5, seed = 1 } = {}) {
  let s = 0, t0 = start;
  for (let k = 0; k < 12; k++) {
    const u = ((Math.sin((seed * 12.9898 + k * 78.233)) * 43758.5453) % 1 + 1) % 1, w = ((Math.sin((seed * 39.346 + k * 11.135)) * 24634.6345) % 1 + 1) % 1;
    const len = 0.08 + 0.22 * u, dur = len / (pace * (0.6 + 0.8 * w)), wait = 0.12 + 0.5 * w * u;
    const x = clamp((time - t0) / dur);
    s += len * x * x * (3 - 2 * x);
    t0 += dur + wait;
    if (time < t0 - wait) break;
  }
  return s;
}

/** Damla malzemesini sarar: tabanın biçimi (loblar), yerçekimi sarkması ve normaller köşe gölgelendiricisinde, örnek başına `aDrop`'tan. */
function dropShaped(material, contact) {
  const inner = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? '', rho = 1 / Math.sin(contact);
  material.onBeforeCompile = (shader, renderer) => {
    inner?.(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', /* glsl */ `attribute vec4 aDrop;      // 2. lob (cos, sin), 3. lob, sarkma
        vec3 lsDrop(vec2 uv) {
          float rr = min(dot(uv, uv), 1.0), th = atan(uv.y, uv.x + 1e-6);
          float R = 1.0 + (aDrop.x * cos(2.0 * th) + aDrop.y * sin(2.0 * th) + aDrop.z * cos(3.0 * th + 40.0 * aDrop.x)) * smoothstep(0.0, 0.3, rr);
          float h = sqrt(max(${(rho * rho).toFixed(6)} - rr, 0.0)) - ${(rho * Math.cos(contact)).toFixed(6)};
          h *= (1.0 - aDrop.w * uv.y) * (1.0 - 0.35 * rr * rr);      // altta dolgun; kenara doğru incelen ıslak etek
          return vec3(uv * R, max(h, 0.0));
        }
        void main() {`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `#include <beginnormal_vertex>
        { vec2 e = vec2(0.03, 0.0); objectNormal = normalize(cross(lsDrop(position.xy + e.xy) - lsDrop(position.xy - e.xy), lsDrop(position.xy + e.yx) - lsDrop(position.xy - e.yx))); }`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        transformed = lsDrop(position.xy);`);
  };
  material.customProgramCacheKey = () => `${key}-drop${contact.toFixed(3)}`;
  return material;
}

/**
 * Buğu: örneklenmiş damlalar (tek çizim çağrısı) ve yüzeyden aşağı süzülen koşucular. Damlalar camı ıslatır: basıktır, tabanları
 * yuvarlak değildir (tohumlu loblar), irileri sarkar, birkaçı birleşmiş çift gibi uzar. Koşucu, yolundaki damlaları toplar ve ardında
 * ince uzun bir iz bırakır. trails: çoktan inmiş, yarı yolda duran eski izler. update(time) saf: aynı zaman → aynı damlalar.
 *   place(a, b): yüzey · count, seed, size, bias: bkz. dropletLayout · runners: koşucu sayısı · runner: { size, pace, start: [ilk, aralık] } ·
 *   trails: duran iz sayısı · merged: birleşmiş damlaların payı 0…1 · contact: temas açısı (°) · material: varsayılan su (iletimli).
 */
export function createDroplets({ place, material = null, runners = 0, runner = {}, trails = 0, merged = 0.12, contact = 52, segments = 16, ...layoutOptions } = {}) {
  const L = dropletLayout({ place, ...layoutOptions }), seed = layoutOptions.seed ?? 1, rng = mulberry32(seed * 7 + 13);
  const R = { size: (layoutOptions.size?.[1] ?? 0.002) * 1.25, pace: 0.5, start: [0.4, 1.1], beads: 26, ...runner };
  const runs = [];
  for (let j = 0; j < runners + trails; j++) {
    const moving = j < runners, n = moving ? runners : trails, jj = moving ? j : j - runners;
    const a0 = moving ? 0.12 + 0.76 * ((jj + 0.2 + 0.6 * rng()) / n) : 0.06 + 0.88 * ((jj + rng()) / n), ph = rng() * TAU, ph2 = rng() * TAU;
    const path = (b) => a0 + 0.012 * Math.sin(b * 15 + ph) + 0.005 * Math.sin(b * 43 + ph2);
    const beads = [];
    for (let i = 0; i < R.beads; i++) beads.push([1 - (i + 0.2 + 0.6 * rng()) / R.beads, (rng() - 0.5) * 0.003, 0.1 + 0.2 * rng() * rng(), 1.4 + 3.2 * rng() * rng(), rng()]);
    runs.push({ a0, path, beads, seed: seed * 31 + j * 17 + 5, start: R.start[0] + jj * R.start[1] * (0.7 + 0.6 * rng()), size: R.size * (moving ? 0.85 + 0.3 * rng() : 0.55 + 0.4 * rng()), fixed: moving ? null : 0.12 + 0.6 * rng(), from: moving ? 1 : 0.55 + 0.45 * rng() });
  }
  // Koşucunun yolundaki damlalar: yola uzaklığı koşucunun yarıçapından küçükse, koşucu oraya vardığında yutulur.
  const eaten = [];
  for (let i = 0; i < L.count; i++) {
    const o = i * 10, b = L.data[o + 8];
    for (const [j, run] of runs.entries()) {
      if (b > run.from) continue;
      const p = place(run.path(b), b).position;
      if (Math.hypot(p[0] - L.data[o], p[1] - L.data[o + 1], p[2] - L.data[o + 2]) < run.size * 1.05 + L.data[o + 6] * 0.6) { eaten.push([i, j]); break; }
    }
  }
  const total = L.count + runs.length * (1 + R.beads);
  const geo = capGeometry(segments, Math.max(4, Math.round(segments / 2.2)), contact * RAD), shape = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4);
  geo.setAttribute('aDrop', shape);
  const mesh = new THREE.InstancedMesh(geo, dropShaped(material ?? waterMaterial({ thickness: (layoutOptions.size?.[1] ?? 0.002) * 0.5 }), contact * RAD), total);
  mesh.renderOrder = 2; mesh.frustumCulled = false;
  const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), Pv = new THREE.Vector3();
  const put = (index, p, n, r, stretch = 1, flat = 1, spin = 0, skew = 0, lobes = null) => {
    Z.set(n[0], n[1], n[2]).normalize();
    X.set(0, 1, 0).cross(Z); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize();
    Y.crossVectors(Z, X);                                           // dik yüzeyde yukarı bakar
    if (spin) { X.applyAxisAngle(Z, spin); Y.crossVectors(Z, X); }  // düzensiz taban: hafif dönük ve basık elips
    const vertical = 1 - Math.abs(Z.y);
    M.makeBasis(X.multiplyScalar(r * (1 + skew)), Y.multiplyScalar(r * (1 - skew) * (1 + (stretch - 1) * vertical)), Z.multiplyScalar(r * flat));
    Pv.set(p[0], p[1] - r * 0.12 * (stretch - 1) * vertical, p[2]); M.setPosition(Pv);
    mesh.setMatrixAt(index, M);
    if (lobes) shape.array.set(lobes, index * 4);
  };
  const rmax = layoutOptions.size?.[1] ?? 0.002, frac = (x) => x - Math.floor(x);
  // Durgun damla: küçükler yuvarlak ve bombeli, iriler basık, loblu ve sarkık; `merged` payı iki damlanın birleşmişi gibi uzun.
  const still = (i, on) => {
    const o = i * 10, d = L.data, r = d[o + 6], q = d[o + 9], big = Math.sqrt(r / rmax), q2 = frac(q * 57.31), q3 = frac(q * 113.7);
    const twin = q3 < merged && big > 0.3, a2 = twin ? 0.2 + 0.12 * q2 : 0.16 * big * q2, ph = q * TAU * 3;
    put(i, [d[o], d[o + 1], d[o + 2]], [d[o + 3], d[o + 4], d[o + 5]], on ? r : 0, 1 + 0.25 * big, lerp(0.8, 0.42, big) * (0.85 + 0.3 * q2),
      twin ? (q2 - 0.5) * 2.4 : (q - 0.5) * 0.9 * big, twin ? 0.24 + 0.1 * q : 0.2 * big * Math.sin(q * 91),
      [a2 * Math.cos(ph), a2 * Math.sin(ph), 0.1 * big * (q3 - 0.3), 0.45 * big * big]);
  };
  for (let i = 0; i < L.count; i++) still(i, true);
  mesh.layout = L; mesh.runners = runs;
  /** Koşucu j'nin t anındaki b konumu (1 = üst, 0 = alt). Eski izler (trails) yerinde durur. */
  mesh.runnerAt = (j, time) => runs[j].fixed ?? 1.02 - runnerTravel(time, { start: runs[j].start, pace: R.pace, seed: runs[j].seed });
  mesh.update = (time) => {
    const at = runs.map((_, j) => mesh.runnerAt(j, time));
    for (const [i, j] of eaten) still(i, L.data[i * 10 + 8] < at[j] - 0.004);
    let k = L.count;
    runs.forEach((run, j) => {
      const b = at[j], on = b > -0.02 && b < 1.0, moving = run.fixed != null ? 0 : runnerTravel(time + 0.05, { start: run.start, pace: R.pace, seed: run.seed }) - (1.02 - b);
      const s = place(run.path(clamp(b)), clamp(b));
      put(k++, s.position, s.normal, on ? run.size * (0.9 + 0.25 * (1 - clamp(b))) : 0, 1.45 + 6 * Math.min(0.06, moving), 0.8, 0, 0, [0.04, 0.02, 0.05, 0.6]);
      // İz: başın ardında ince uzun boncuklar; başa yakınken bitişik bir şerit, uzaklaştıkça kopuk ve küçük.
      for (const [bb, da, rr, len, rq] of run.beads) {
        const passed = bb > b + 0.012 && bb < run.from, q = place(run.path(bb) + da, bb), near = Math.exp(-(bb - b) * 5);
        put(k++, q.position, q.normal, passed ? run.size * rr * (0.5 + 0.5 * Math.exp(-(bb - b) * 2.5)) : 0, len * (1 + 1.2 * near), 0.5 + 0.25 * rq, (rq - 0.5) * 0.25, -0.12 - 0.2 * near, [0.1 * (rq - 0.5), 0.06, 0.04, 0.3]);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.update(0);
  return mesh;
}

// ─────────────────────────────────────────── Kabarcıklar ───────────────────────────────────────────

/**
 * Sıvının içinde yükselen kabarcıklar (örneklenmiş). bounds: { x, z, y0, y1 } (yarı genişlikler ve taban/yüzey; createVessel().inner).
 * Sıvı opak çizildiği için kabarcıkların derinliği kameraya doğru `pull` metre çekilir: sıvının içinden görünür, önündeki
 * nesnelerin ardında kalır. update(time) saf.
 */
export function createBubbles({ bounds, count = 60, seed = 3, size = [0.00015, 0.0006], speed = [0.006, 0.02], wobble = 0.0008, pull = 0.03, material = null, color = '#ffe2b0' } = {}) {
  if (!bounds) throw new Error('Bubbles: "bounds" { x, z, y0, y1 } is required (createVessel().inner)');
  const rng = mulberry32(seed), B = [];
  for (let i = 0; i < count; i++) B.push({ x: (rng() * 2 - 1) * bounds.x * 0.86, z: (rng() * 2 - 1) * bounds.z * 0.8, r: size[0] + (size[1] - size[0]) * Math.pow(rng(), 2), v: speed[0] + (speed[1] - speed[0]) * rng(), ph: rng(), f: 2 + 5 * rng(), p: rng() * TAU });
  const uPull = { value: pull };
  const mat = material ?? liquidMaterial({ color, distance: 0.01, thickness: 0.001, ior: 0.75, lens: 1, blur: 0.02, gain: 1.25, roughness: 0.05 });
  const inner = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    inner?.(shader, renderer);
    shader.uniforms.uPull = uPull;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float uPull;\nvoid main() {').replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      { float bd = length(mvPosition.xyz); vec4 bp = projectionMatrix * vec4(mvPosition.xyz * max(0.0, 1.0 - uPull / bd), 1.0); gl_Position.z = bp.z / bp.w * gl_Position.w; }`);
  };
  mat.customProgramCacheKey = () => 'lightstage-bubble';
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), mat, count);
  mesh.frustumCulled = false; mesh.renderOrder = 0.5;
  const M = new THREE.Matrix4(), H = bounds.y1 - bounds.y0;
  mesh.bubbles = B;
  /** Kabarcık i'nin t anındaki [x, y, z, yarıçap]'ı. Saf. */
  mesh.at = (i, time) => {
    const b = B[i], life = H / b.v, ph = ((b.ph + time / life) % 1 + 1) % 1;
    const s = b.r * (0.75 + 0.45 * ph) * sstep(0, 0.05, ph) * (1 - sstep(0.965, 1, ph));
    return [clamp(b.x + wobble * Math.sin(time * b.f + b.p), -bounds.x + b.r, bounds.x - b.r), bounds.y0 + ph * H, clamp(b.z + wobble * Math.cos(time * b.f * 0.8 + b.p), -bounds.z + b.r, bounds.z - b.r), s];
  };
  mesh.update = (time) => {
    for (let i = 0; i < count; i++) { const [x, y, z, s] = mesh.at(i, time); M.makeScale(s, s, s).setPosition(x, y, z); mesh.setMatrixAt(i, M); }
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.update(0);
  return mesh;
}

// ─────────────────────────────────────────── Taç sıçraması ───────────────────────────────────────────

/**
 * Sıçramanın τ anındaki (çarpmadan sonra saniye; negatif: damla henüz düşüyor) durumu, kapalı biçimde. Saf.
 * → { u (0…1 ömür), radius, height, lobes (parmakların büyümesi 0…1), dropY (düşen damlanın merkezi; çarpmadan sonra null) }.
 */
export function splashState(tau, { radius = 0.016, height = 0.013, duration = 0.1, drop = 0.0028, speed = 2.6 } = {}) {
  const u = clamp(tau / duration);
  return {
    u, radius: tau <= 0 ? 0 : radius * (0.2 + 0.8 * Math.sqrt(u / 0.3)),
    height: tau <= 0 ? 0 : height * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 0.9),
    lobes: sstep(0.04, 0.3, u), dropY: tau < 0 ? drop - tau * speed : null,
  };
}

/**
 * Ağır çekimde damla çarpması: düşen damla, yükselip parmaklanan taç, parmak uçlarından kopan damlacıklar. Benzetim yok: her şey
 * τ'nun (çarpmadan beri geçen gerçek saniye) kapalı biçimli işlevidir; zamanı siz yavaşlatır, dondurur ya da geri sararsınız.
 *   radius, height: tacın tepe anındaki yarıçapı ve boyu (m) · duration: ömrü (gerçek sn) · lobes: parmak sayısı · drop: damlanın yarıçapı ·
 *   irregular: parmakların düzensizliği 0…1 (aralık, boy, kalınlık, yatıklık; tohumlu) · tint, tintDistance: sıvının rengi (cam gibi
 *   soğurur: kalın yerler koyu) · thickness: kırılmanın gücü (ince perde az büker, ardını gösterir) · body: suyun dolgunluğu 0…1
 *   (kalın ağız, geniş ve kısa parmaklar, dikey kıvrımlı duvar ve duvarın kendi parlaması; 0: ince, camsı bir perde).
 * Döner: { group, crown, drops, fingers, update(tau), state(tau), ripple(tau) → [x, z, yaş, güç] (zemindeki halka için) }.
 */
export function createSplash({ seed = 5, radius = 0.016, height = 0.013, duration = 0.1, lobes = 15, drop = 0.0028, speed = 2.6, spray = 26, irregular = 0.7, tint = null, tintDistance = 0.01, thickness = null, material = null, segments = 192, body = 0 } = {}) {
  const rng = mulberry32(seed), opt = { radius, height, duration, drop, speed };
  const water = tint ? { tint, tintDistance } : {};
  const mat = material ?? waterMaterial({ thickness: thickness ?? radius * 0.3, side: THREE.DoubleSide, ...water }), dropMat = material ?? waterMaterial({ thickness: (thickness ?? radius * 0.3) * 0.3, ...water });
  const group = new THREE.Group();
  // Parmaklar: açıları eşit aralıktan sapar, boyları ve kalınlıkları ayrışır, birkaçı güdük kalır; komşusuna çok yaklaşan ikisi birleşir.
  const fingers = [], step = TAU / lobes, ph = rng() * TAU;
  for (let k = 0; k < lobes; k++) {
    const stub = rng() < 0.22 * irregular;
    fingers.push({ th: ph + (k + 0.5 + (rng() - 0.5) * 0.75 * irregular) * step, amp: stub ? 0.18 + 0.2 * rng() : 1 + (rng() - 0.45) * 0.9 * irregular, width: step * (0.2 + 0.16 * irregular * rng()) * (1 + 0.3 * body), lean: (rng() - 0.3) * irregular, bend: (rng() - 0.5) * 0.6 * irregular });
  }
  const tilt = [0.16 * irregular * (0.5 + rng()), rng() * TAU, 0.07 * irregular * rng(), rng() * TAU, rng() * TAU];
  const wrap = (d) => d - TAU * Math.round(d / TAU);
  // lobe: dar parmaklar · wave: aralarındaki alçak dalga · lean: parmağın dışa yatması
  const shape = (th) => {
    let lobe = 0, wave = 0, lean = 0;
    for (const F of fingers) { const d = wrap(th - F.th), g = F.amp * Math.exp(-(d * d) / (F.width * F.width)); lobe += g; lean += g * F.lean; wave += 0.5 * F.amp * Math.exp(-(d * d) / (step * step * 0.3)); }
    return { lobe, wave: Math.min(1.2, wave), lean };
  };

  // Taç: kapalı ince kabuk. Kesit: dış duvar (yukarı), yuvarlak ağız, iç duvar (aşağı).
  const KO = 16, KR = 7, row = KO + KR + KO + 1, M = segments;
  const pos = new Float32Array(M * row * 3), idx = [];
  for (let i = 0; i < M; i++) for (let j = 0; j < row - 1; j++) { const a = i * row + j, b = ((i + 1) % M) * row + j; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const crown = new THREE.Mesh(geo, mat); crown.frustumCulled = false; crown.renderOrder = 2;
  group.add(crown);
  // Duvarın parlaması: kırılma tek başına ince bir perdeyi göstermez. Aynı kabuk ikinci kez, ışıkları yansıttığı ve yana döndüğü yerde örterek çizilir.
  if (body > 0) {
    const m = new THREE.MeshPhysicalMaterial({ color: tint ?? '#dfeeee', roughness: 0.06, metalness: 0, ior: 1.33, specularIntensity: 1, envMapIntensity: 1 + 1.6 * body, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);
      vec3 shine = totalSpecular * ${(1.5 + body).toFixed(2)} + totalDiffuse * (0.10 + 0.30 * edge);
      float lit = dot(shine, vec3(0.3, 0.5, 0.2));
      gl_FragColor = vec4(shine / max(0.001, clamp(lit * 1.3 + 0.02 + 0.36 * edge, 0.0, 0.96)), clamp(lit * 1.3 + 0.02 + 0.36 * edge, 0.0, 0.96));`); };
    m.customProgramCacheKey = () => `vithree-splash-${body}`;
    const sheet = new THREE.Mesh(geo, m); sheet.frustumCulled = false; sheet.renderOrder = 3; crown.add(sheet);
  }
  const ring = Array.from({ length: M }, (_, i) => shape((i / M) * TAU));

  // Düşen damla ve çarpma anında yassılması
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), dropMat); ball.renderOrder = 2; group.add(ball);

  // Damlacıklar: parmak uçlarından kopanlar (iri, yavaş; kimi parmak ardı ardına iki üç tane bırakır) ve ilk andaki ince serpinti
  // (küçük, hızlı, yatık). Güdük parmaklar damla bırakmaz.
  const flights = [];
  for (const F of fingers) {
    if (F.amp < 0.6) continue;
    const n = 1 + (rng() < 0.55 ? 1 : 0) + (rng() < 0.25 * irregular ? 1 : 0), ue = 0.1 + 0.2 * rng(), vr = 0.22 + 0.4 * rng() + 0.25 * Math.max(0, F.lean), vy = 0.38 + 0.5 * rng() * F.amp, size = (0.035 + 0.05 * rng() * rng() + 0.02 * F.amp) * (1 + 0.75 * body);
    for (let q = 0; q < n; q++) flights.push({ th: F.th + (rng() - 0.5) * 0.04 * (1 + q), ue: ue + 0.1 * q * (0.7 + 0.6 * rng()), vr: vr * (1 - 0.12 * q), vy: vy - 0.13 * q, r: radius * size * Math.pow(0.66, q) * (0.85 + 0.3 * rng()), tip: true });
  }
  for (let k = 0; k < spray; k++) flights.push({ th: rng() * TAU, ue: 0.004 + 0.05 * rng(), vr: 0.7 + 1.3 * rng(), vy: 0.25 + 0.7 * rng(), r: radius * (0.008 + 0.03 * rng() * rng()) * (1 + 0.8 * body), tip: false });
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), dropMat, flights.length);
  drops.frustumCulled = false; drops.renderOrder = 2; group.add(drops);
  const Mx = new THREE.Matrix4(), G = 9.81;
  const rimOf = (S, th, Q = shape(th)) => {
    const lb = Q.lobe * S.lobes, wv = Q.wave * S.lobes, skew = 1 + tilt[0] * Math.cos(th - tilt[1]);      // taç bir yana yüksek, hafif oval
    return { r: S.radius * 1.06 * (1 + tilt[2] * Math.cos(2 * th - tilt[3]) + 0.02 * irregular * Math.cos(5 * th - tilt[4])), y: S.height * skew * (1 + 0.1 * wv + (0.5 + 0.22 * body) * lb), bead: radius * (0.026 + 0.022 * S.u) * (1 + 0.55 * body) * (1 + 0.5 * wv + (0.7 + 0.5 * body) * Math.min(1.5, lb)), out: radius * (0.16 * Q.lean + 0.13 * body * Math.min(1.4, Q.lobe)) * S.lobes, lb };
  };

  /** Damlacık k'nin τ anındaki [x, y, z, yarıçap]'ı (uçmuyorsa yarıçap 0). Saf. */
  const flight = (k, tau) => {
    const F = flights[k], te = F.ue * duration, dt = tau - te;
    if (dt <= 0) return [0, 0, 0, 0];
    const S0 = splashState(te, opt), R0 = rimOf(S0, F.th);
    const r = (F.tip ? R0.r + R0.out : S0.radius * 0.9) + F.vr * dt, y = (F.tip ? R0.y + R0.bead : S0.height * 0.5 + 0.0005) + F.vy * dt - 0.5 * G * dt * dt;
    if (y < 0) return [0, 0, 0, 0];
    return [Math.cos(F.th) * r, y, Math.sin(F.th) * r, F.r * sstep(0, 0.004, dt)];
  };

  const update = (tau) => {
    const S = splashState(tau, opt), u = S.u;
    // Düşen damla
    ball.visible = tau < 0.0035;
    if (ball.visible) {
      const sink = sstep(0, 0.0035, tau), wob = tau < 0 ? 0.06 * Math.sin(tau * 420) : 0;
      ball.position.set(0, tau < 0 ? S.dropY : drop * (1 - sink), 0);
      ball.scale.set(drop * (1 - wob * 0.5 + 0.9 * sink), drop * (1 + wob) * (1 - 0.8 * sink), drop * (1 - wob * 0.5 + 0.9 * sink));
    }
    crown.visible = tau > 0 && u < 1;
    if (crown.visible) {
      const w0 = radius * 0.03 * (1 - 0.45 * u) * (1 + 0.9 * body), foot = radius * 0.16;
      for (let i = 0; i < M; i++) {
        const th = (i / M) * TAU, cs = Math.cos(th), sn = Math.sin(th), rim = rimOf(S, th, ring[i]), H = rim.y, k = rim.r / (S.radius * 1.06),
          fold = body * radius * S.lobes * (0.05 * (Math.min(1.2, ring[i].lobe) - 0.4) + 0.012 * Math.cos(11 * th + tilt[4]) + 0.008 * Math.cos(23 * th + tilt[3])); // duvar, parmakların altında dışa kabarır
        // Çökerken taç içe doğru devrilmez, olduğu yerde alçalır; duvar yukarı doğru dışa açılır, parmaklar uçta dışa yatar.
        const centre = (s) => S.radius * k * (0.8 + 0.26 * Math.pow(s, 1.5)) + rim.out * s * s * s + fold * Math.sin(Math.min(1, s * 1.15) * Math.PI * 0.5);
        for (let j = 0; j < row; j++) {
          let r, y;
          if (j <= KO) { const s = j / KO, w = lerp(w0 * (1 - 0.6 * s), rim.bead, sstep(0.78, 1, s)); r = centre(s) + w + foot * Math.exp(-s / 0.07); y = H * s; }
          else if (j < KO + KR) { const a = ((j - KO) / KR) * Math.PI; r = centre(1) + rim.bead * Math.cos(a); y = H + rim.bead * Math.sin(a); }
          else { const s = 1 - (j - KO - KR) / KO, w = lerp(w0 * (1 - 0.6 * s), rim.bead, sstep(0.78, 1, s)); r = Math.max(0, centre(s) - w - foot * 0.8 * Math.exp(-s / 0.09)); y = H * s; }
          const o = (i * row + j) * 3;
          pos[o] = cs * r; pos[o + 1] = y; pos[o + 2] = sn * r;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    }
    for (let k = 0; k < flights.length; k++) { const [x, y, z, r] = flight(k, tau); Mx.makeScale(r, r, r).setPosition(x, y, z); drops.setMatrixAt(k, Mx); }
    drops.instanceMatrix.needsUpdate = true;
  };
  update(-1);
  return {
    group, crown, ball, drops, flights, fingers, update, flight,
    state: (tau) => splashState(tau, opt),
    /** Zemin halkası: createLightStage().update(camera, { ripples: [splash.ripple(tau)] }). */
    ripple: (tau, strength = 1) => [group.position.x, group.position.z, tau, strength],
  };
}

// ─────────────────────────────────────────── Püskürtme sisi ───────────────────────────────────────────

/**
 * Bir püskürtücüden çıkan ince sis: arkadan aydınlanan yumuşak bulut (dönen, gürültüyle yenmiş lekeler) ve içinde parlayan ince damlalar.
 * Benzetim yok: her tanenin yolu, çıktığı andan beri geçen sürenin kapalı biçimli işlevidir (havanın sürtünmesiyle üstel yavaşlama,
 * hafif türbülans, çok az düşme). update(t) saf: t < 0 → sis yok.
 *   origin, dir: ağzın yeri ve yönü · length: sisin ulaştığı uzaklık (m) · spread: koninin yarı açısının tanjantı · duration: püskürtme
 *   süresi (sn) · color: ışığın rengi · puffs, drops: leke ve damla sayısı · cover: sisin ardını örtme payı
 *   (0.55 koyu fonda ışıyan sis; 1 ve koyuca bir renk: aydınlık fonda gölgeli sis) · height: kare yüksekliği (px).
 */
export function createMist({ seed = 4, origin = [0, 0, 0], dir = [0, 0, 1], length = 0.11, spread = 0.24, duration = 0.55, color = '#ffffff', puffs = 110, drops = 2600, cover = 0.55, height = 1080 } = {}) {
  const rng = mulberry32(seed), W = new THREE.Vector3(...dir).normalize(), A = new THREE.Vector3(0, 1, 0).cross(W).normalize(), B = new THREE.Vector3().crossVectors(W, A);
  const U = { uT: { value: -1 }, uO: { value: new THREE.Vector3(...origin) }, uW: { value: W }, uA: { value: A }, uB: { value: B }, uShape: { value: new THREE.Vector3(length, spread, duration) }, uColor: { value: col(color) }, uGain: { value: 1 }, uCover: { value: cover }, uPx: { value: height / 1080 } };
  // s: çıkış anı, hız payı, eksenden uzaklık, eksen çevresindeki açı · q: rastgeleler. Döner: xyz yer, w: çıktığından beri geçen süre.
  const PATH = /* glsl */ `
    uniform float uT, uGain, uPx; uniform vec3 uO, uW, uA, uB, uShape;
    attribute vec4 aS, aQ;
    vec4 mistAt(out float along) {
      float age = uT - aS.x * uShape.z;
      along = uShape.x * (0.3 + 0.7 * aS.y) * (1.0 - exp(-3.4 * max(age, 0.0)));
      float r = along * uShape.y * aS.z, th = 6.2831853 * aS.w, k = along / uShape.x, a = max(age, 0.0);
      vec3 p = uO + uW * along + (uA * cos(th) + uB * sin(th)) * r;
      p += uShape.x * k * (0.045 + 0.05 * a) * vec3(sin(a * 1.7 + 6.28 * aQ.x + k * 7.0), 0.8 * sin(a * 1.3 + 6.28 * aQ.y + k * 9.0), cos(a * 1.5 + 6.28 * aQ.z + k * 6.0));
      p.y -= uShape.x * 0.05 * a * a * (0.3 + aQ.w);
      return vec4(p, age);
    }`;
  const attrs = (geo, n, tight) => {
    const s = new Float32Array(n * 4), q = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { s.set([rng(), Math.pow(rng(), 0.7), Math.pow(rng(), tight), rng()], i * 4); q.set([rng(), rng(), rng(), rng()], i * 4); }
    const A4 = geo.isInstancedBufferGeometry ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
    geo.setAttribute('aS', new A4(s, 4)); geo.setAttribute('aQ', new A4(q, 4));
  };
  const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  // Bulut: kameraya bakan kareler. Yayıldıkça büyür ve seyrelir.
  const quad = new THREE.PlaneGeometry(2, 2), pg = new THREE.InstancedBufferGeometry();
  pg.index = quad.index; pg.setAttribute('position', quad.attributes.position); pg.setAttribute('uv', quad.attributes.uv); pg.instanceCount = puffs;
  attrs(pg, puffs, 0.8);
  const cloud = new THREE.Mesh(pg, new THREE.ShaderMaterial({
    uniforms: U, ...blend,
    vertexShader: /* glsl */ `${PATH} varying vec2 vP; varying float vK; varying vec3 vR;
      void main() {
        float along; vec4 m = mistAt(along); float k = along / uShape.x, size = uShape.x * (0.02 + 0.2 * k * (0.55 + 0.6 * aQ.w)), ang = 6.28 * aQ.x + (aQ.y - 0.5) * m.w;
        vec4 mv = modelViewMatrix * vec4(m.xyz, 1.0);
        mv.xy += mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * position.xy * size;
        gl_Position = projectionMatrix * mv;
        vP = position.xy; vR = vec3(aQ.xy * 40.0, m.w);
        vK = m.w > 0.0 ? smoothstep(0.0, 0.06, m.w) * exp(-1.15 * m.w) * mix(0.5, 0.17, smoothstep(0.0, 0.7, k)) : 0.0;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uGain, uCover; varying vec2 vP; varying float vK; varying vec3 vR; ${NOISE}
      void main() {
        float r = dot(vP, vP); if (r > 1.0 || vK <= 0.001) discard;
        float n = lsFbm(vP * 1.7 + vR.xy + vec2(0.25 * vR.z, 0.0)), a = vK * pow(1.0 - r, 1.6) * smoothstep(0.28, 0.78, n);
        gl_FragColor = vec4(uColor * a * uGain, a * uCover);
      }`,
  }));
  // Damlalar: ışığı yakalayan ince noktalar; birkaçı iri.
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(drops * 3), 3));
  attrs(dg, drops, 0.6);
  const fine = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: U, ...blend, ...(cover < 1 ? { blendDst: THREE.OneFactor } : {}),
    vertexShader: /* glsl */ `${PATH} varying float vA;
      void main() {
        float along; vec4 m = mistAt(along); float big = pow(aQ.z, 9.0), tw = 0.45 + 0.55 * sin(m.w * (3.0 + 5.0 * aQ.y) + 6.28 * aQ.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(m.xyz, 1.0);
        gl_PointSize = max(1.0, (1.5 + 2.6 * big) * uPx) ;
        vA = m.w > 0.0 ? smoothstep(0.0, 0.03, m.w) * exp(-1.3 * m.w) * (0.25 + 0.75 * tw * tw) * (0.35 + 1.3 * big) : 0.0;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uGain; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, a = vA * exp(-r * r * 2.0); if (a <= 0.001) discard; gl_FragColor = vec4(uColor * a * uGain * 1.5, ${cover < 1 ? '0.0' : 'a'}); }`,
  }));
  cloud.renderOrder = 45; fine.renderOrder = 46;
  const group = new THREE.Group();
  for (const m of [cloud, fine]) { m.frustumCulled = false; group.add(m); }
  group.visible = false;
  return { group, update(t, { gain = 1 } = {}) { group.visible = t > 0 && t < duration + 6; U.uT.value = t; U.uGain.value = gain; } };
}

// ─────────────────────────────────────────── Işıkta toz ───────────────────────────────────────────

/**
 * Işık huzmesinde asılı toz zerreleri. Zerreler yavaşça süzülür ve döndükçe parlar; huzmenin (beam: { from, to, radius }) dışında
 * sönerler. Odak dışındakiler bulanıklık dairesine (bokeh) açılır: alan derinliği geçişi saydam noktaları bilmediği için bu burada yapılır.
 * update(time, camera, { focus, range, bokeh, gain }) saf.
 */
export function createMotes({ count = 500, seed = 2, bounds = [[-0.25, 0, -0.25], [0.25, 0.3, 0.25]], color = '#fff3df', size = 1.6, drift = 0.006, fall = 0.004, beam = null, height = 1080, fov = 30 } = {}) {
  const rng = mulberry32(seed), p = new Float32Array(count * 3), s = new Float32Array(count * 4), [lo, hi] = bounds;
  for (let i = 0; i < count; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = lerp(lo[k], hi[k], rng()); s.set([rng(), rng(), 0.4 + 0.6 * rng() * rng(), rng()], i * 4); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(s, 4));
  const U = {
    uTime: { value: 0 }, uColor: { value: col(color) }, uSize: { value: size }, uDrift: { value: drift }, uFall: { value: fall }, uGain: { value: 1 },
    uLo: { value: new THREE.Vector3(...lo) }, uHi: { value: new THREE.Vector3(...hi) }, uPx: { value: height / 1080 }, uProj: { value: height / (2 * Math.tan((fov * RAD) / 2)) },
    uFocus: { value: 1 }, uRange: { value: 1 }, uBokeh: { value: 0 },
    uBeamA: { value: new THREE.Vector3(...(beam?.from ?? [0, 1, 0])) }, uBeamB: { value: new THREE.Vector3(...(beam?.to ?? [0, 0, 0])) }, uBeamR: { value: beam?.radius ?? 0 },
  };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform float uTime, uSize, uDrift, uFall, uPx, uProj, uFocus, uRange, uBokeh, uBeamR, uGain; uniform vec3 uLo, uHi, uBeamA, uBeamB;
      varying float vA, vBlur;
      void main() {
        vec3 L = uHi - uLo, q = position;
        q.y = uLo.y + mod(q.y - uLo.y - uTime * uFall * (0.4 + aSeed.x), L.y);
        q.x += uDrift * (sin(uTime * (0.21 + 0.3 * aSeed.y) + 6.28 * aSeed.x) + 0.5 * sin(uTime * 0.07 + 6.28 * aSeed.w));
        q.z += uDrift * (cos(uTime * (0.17 + 0.3 * aSeed.x) + 6.28 * aSeed.y) + 0.5 * cos(uTime * 0.09 + 6.28 * aSeed.z));
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        gl_Position = projectionMatrix * mv;
        float lit = 1.0;
        if (uBeamR > 0.0) { vec3 ab = normalize(uBeamB - uBeamA), w = (modelMatrix * vec4(q, 1.0)).xyz - uBeamA; float d = length(w - ab * dot(w, ab)); lit = exp(-pow(d / uBeamR, 2.0)); }
        float tw = 0.12 + 0.88 * pow(abs(sin(uTime * (0.5 + 1.6 * aSeed.w) + 6.28 * aSeed.z)), 5.0);
        float dist = -mv.z, coc = uBokeh * clamp(abs(dist - uFocus) / uRange, 0.0, 1.0);
        float base = max(1.3, uSize * aSeed.z * 0.0004 * uProj / dist) * uPx, sz = base + coc * uPx * 2.0;
        vBlur = clamp(coc / 6.0, 0.0, 1.0);
        vA = lit * tw * uGain * (base * base) / (sz * sz) * (1.0 + 5.0 * vBlur) * smoothstep(0.0, 0.03, min(q.y - uLo.y, uHi.y - q.y));
        gl_PointSize = sz;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA, vBlur;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float soft = exp(-r * r * 3.0), disc = smoothstep(1.0, 0.8, r) * (0.9 + 0.15 * smoothstep(0.5, 0.9, r));
        gl_FragColor = vec4(uColor * vA * mix(soft, disc, vBlur), 1.0);
      }`,
  }));
  points.frustumCulled = false; points.renderOrder = 50;
  points.update = (time, camera, { focus = null, range = null, bokeh = 0, gain = 1 } = {}) => {
    U.uTime.value = time; U.uGain.value = gain; U.uBokeh.value = bokeh;
    if (focus != null) U.uFocus.value = focus;
    if (range != null) U.uRange.value = range;
    if (camera?.isPerspectiveCamera) U.uProj.value = (U.uPx.value * 1080) / (2 * Math.tan((camera.fov * RAD) / 2));
  };
  return points;
}

// ─────────────────────────────────────────── Film rengi ───────────────────────────────────────────

/**
 * Stage'in rötuşundan önce çalışan renk geçişi: kontrast (orta gri çevresinde), doygunluk, gölge ve parlak bölgeler için ayrı ton,
 * taban kaldırma, parlak bölge yuvarlaması (rolloff) ve koyu geçişlerde bantlanmayı kıran titreme. Döner: geçiş; `set({ … })` ile kareden kareye değiştirilebilir.
 * tone: 'true' → ton eğrisi de burada, rengi koruyarak uygulanır (bkz. toneCurve) ve renderer.toneMapping kapatılır; geçiş üst katmanın (yazıların)
 * ÖNÜNE girer: yazılar, logo ve düğmeler pozlamadan, kararmadan ve ton eğrisinden etkilenmez, dosyadaki renkleriyle çıkar. vignette o zaman buradadır.
 * tone: 'film' → aynı yer, ama kanal kanal ACES: parlak tonlar kayar, koyu camlar derinleşir (parfüm). Yazılar yine olduğu gibi kalır.
 */
export function filmGrade(stage, options = {}) {
  const TRUE = options.tone === 'true', FILM = options.tone === 'film', EARLY = TRUE || FILM;
  if (options.tone != null && !EARLY) throw new Error(`Film grade: unknown tone ${JSON.stringify(options.tone)} (known: true, film)`);
  const pass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 }, uContrast: { value: 1.08 }, uSaturation: { value: 1 }, uShadows: { value: col('#ffffff') }, uHighlights: { value: col('#ffffff') }, uLift: { value: 0 }, uDither: { value: 1 }, uKnee: { value: 0 }, uCeiling: { value: 3 }, uVignette: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uExposure, uContrast, uSaturation, uLift, uDither, uKnee, uCeiling, uVignette; uniform vec3 uShadows, uHighlights; varying vec2 vUv;
      ${NOISE}${TRUE ? TONE : FILM ? ACES : ''}
      void main() {
        vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0) * uExposure;
        const vec3 W = vec3(0.2126, 0.7152, 0.0722);
        c = max(mix(vec3(dot(c, W)), c, uSaturation), 0.0);
        ${TRUE ? 'float cm = max(c.r, max(c.g, c.b)); c *= cm > 1e-6 ? pow(cm / 0.18, uContrast - 1.0) : 1.0;' : 'c = 0.18 * pow(c / 0.18, vec3(uContrast));'}
        float l = dot(c, W), t = l / (l + 0.18);
        c = c * mix(uShadows, uHighlights, smoothstep(0.0, 1.0, t)) + uLift * (1.0 - t);
        if (uKnee > 0.0) {
          // Parlak bölge yuvarlaması: diz değerinin üstü tavana doğru üstel yaklaşır. Hiçbir alan ton eğrisinin düz beyazına
          // varmaz, içindeki geçiş korunur; renk, en parlak kanalına göre ölçeklenir ve tepede hafifçe beyaza açılır.
          float m = max(c.r, max(c.g, c.b));
          if (m > uKnee) {
            float span = uCeiling - uKnee, r = uKnee + span * (1.0 - exp(-(m - uKnee) / span));
            c = mix(c * (r / m), vec3(r), ${TRUE ? '0.06' : '0.35'} * smoothstep(uKnee, uCeiling * 2.0, m));
          }
        }
        ${EARLY ? /* glsl */ `
        vec2 q = vUv - 0.5; c *= 1.0 - uVignette * smoothstep(0.25, 0.95, length(q * vec2(1.0, 0.85)) * 1.25);
        ${TRUE ? 'cm = max(c.r, max(c.g, c.b)); c *= cm > 1e-6 ? lsTone(cm) / cm : 0.0;' : 'c = lsAces(c);'}` : ''}
        l = dot(c, W);
        float n = lsHash(gl_FragCoord.xy) + lsHash(gl_FragCoord.xy + 31.7) - 1.0;
        c += n * uDither * (1.6 / 255.0) * (0.004 + 1.4 * pow(max(l, 0.0), 0.6));
        gl_FragColor = vec4(max(c, 0.0), 1.0);
      }`,
  });
  pass.set = ({ exposure, contrast, saturation, shadows, highlights, lift, dither, rolloff, vignette } = {}) => {
    const u = pass.uniforms;
    if (exposure != null) u.uExposure.value = exposure;
    if (contrast != null) u.uContrast.value = contrast;
    if (saturation != null) u.uSaturation.value = saturation;
    if (shadows != null) u.uShadows.value.copy(col(shadows));
    if (highlights != null) u.uHighlights.value.copy(col(highlights));
    if (lift != null) u.uLift.value = lift;
    if (dither != null) u.uDither.value = dither;
    if (vignette != null) u.uVignette.value = vignette;
    // rolloff: [diz, tavan] (doğrusal değer; ACES'te 1 ≈ %80 gri, 3 ≈ %96) ya da true → [1, 3]; false/0 kapatır
    if (rolloff != null) { const [k, c] = rolloff === true ? [1, 3] : rolloff || [0, 3]; u.uKnee.value = k; u.uCeiling.value = Math.max(c, k + 1e-3); }
    return pass;
  };
  pass.set(options);
  stage.composer.insertPass(pass, stage.composer.passes.indexOf(EARLY ? stage.overlayPass : stage.finishPass));
  if (EARLY) stage.renderer.toneMapping = THREE.NoToneMapping;
  /** Üst katmandaki bir perdenin (veil), sahnedeki aynı renkle birleşmesi için ekrandaki rengi. exposure: o karedeki pozlama. */
  pass.toned = (hex, exposure = 1) => {
    const c = new THREE.Color(hex).multiplyScalar(exposure); if (!EARLY) return c;
    const u = pass.uniforms, l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, sat = u.uSaturation.value; for (const k of ['r', 'g', 'b']) c[k] = Math.max(0, l + (c[k] - l) * sat);
    if (FILM) { for (const k of ['r', 'g', 'b']) c[k] = 0.18 * (c[k] / 0.18) ** u.uContrast.value; return c.setRGB(...acesFilm(c.r, c.g, c.b)); }
    const m = Math.max(c.r, c.g, c.b); if (m < 1e-7) return c;
    const cm = 0.18 * (m / 0.18) ** u.uContrast.value; return c.multiplyScalar(Math.max(0, toneCurve(cm)) / m);
  };
  return pass;
}

// ─────────────────────────────────────────── Mercek: alan derinliği ───────────────────────────────────────────

/**
 * Makro çekimler için alan derinliği. Stage'in kendi geçişi 64 örnekle büyük bulanıklıkta halka izleri bırakır; bu geçiş daha çok
 * örnek alır, sarmalı pikselden piksele döndürür (halka yerine ince gürültü) ve ardından küçük bir süzgeçle gürültüyü toplar.
 * Sahnenin derinlik dokusunu (stage.rtA) kullanır; yazılar bulanıklaşmasın diye Stage'in geçişini sıfır yarıçapla açık tutar.
 *   const lens = lensBlur(stage, { taps: 96 });   lens.set(camera, { focus, range, max })   // her karede; max: piksel (1080p'de)
 */
export function lensBlur(stage, { taps = 96 } = {}) {
  const width = stage.rtA.width, height = stage.rtA.height;
  const common = /* glsl */ `
    uniform sampler2D tDiffuse, tDepth; uniform float uNear, uFar, uFocus, uRange, uMax; uniform vec2 uRes; varying vec2 vUv;
    float dist(vec2 uv) { float d = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
    float coc(float z) { return clamp(abs(z - uFocus) / uRange, 0.0, 1.0) * uMax; }`;
  const uniforms = () => ({ tDiffuse: { value: null }, tDepth: { value: stage.rtA.depthTexture }, uNear: { value: 0.1 }, uFar: { value: 100 }, uFocus: { value: 1 }, uRange: { value: 1 }, uMax: { value: 0 }, uRes: { value: new THREE.Vector2(width, height) } });
  const vertexShader = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const gather = new ShaderPass({
    uniforms: uniforms(), vertexShader,
    fragmentShader: /* glsl */ `${common}
      void main() {
        float z0 = dist(vUv), c0 = coc(z0);
        vec3 sum = texture2D(tDiffuse, vUv).rgb; float w = 1.0;
        if (uMax > 0.01) {
          // Sarmal pikselden piksele hem döner hem yarıçapta kayar: halka izleri yerine ince gürültü (sonraki süzgeç toplar).
          float rot = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 47.0, vec2(0.00583715, 0.06711056))));
          for (int i = 0; i < ${taps}; i++) {
            // Çift örnekler pikselin KENDİ dairesine, tekler en büyük daireye yayılır. Hepsi en büyük daireye yayılsaydı az bulanık
            // bir pikselde yalnız birkaç örnek kabul edilir, merkez örnek baskın kalırdı: bulanık yazının içinde keskin bir hayalet.
            float fi = float(i) + jit, r = sqrt(fi / ${taps}.0) * (mod(float(i), 2.0) < 0.5 ? max(c0, 1.0) : uMax), a = float(i) * 2.39996323 + rot;
            vec2 uv = vUv + vec2(cos(a), sin(a)) * r / uRes;
            float zs = dist(uv), lim = zs > z0 ? c0 : coc(zs);     // arkadaki örnek ancak bu piksel bulanıksa; öndeki örnek kendi dairesi kadar yayılır
            float k = smoothstep(r - 1.0, r + 1.0, lim + 0.5);
            sum += min(texture2D(tDiffuse, uv).rgb, vec3(24.0)) * k; w += k;
          }
        }
        gl_FragColor = vec4(sum / w, 1.0);
      }`,
  });
  const fill = new ShaderPass({
    uniforms: uniforms(), vertexShader,
    fragmentShader: /* glsl */ `${common}
      void main() {
        float c = coc(dist(vUv)), s = min(max(2.2, uMax * ${(0.6 * Math.sqrt(2 * Math.PI / taps)).toFixed(4)}), c * 0.3);      // örnek aralığı kadar: büyük dairede benek kalmaz
        vec3 sum = texture2D(tDiffuse, vUv).rgb * 4.0;
        if (s > 0.05) {
          vec2 p = s / uRes;
          sum += 2.0 * (texture2D(tDiffuse, vUv + vec2(p.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(p.x, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, p.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, p.y)).rgb);
          sum += texture2D(tDiffuse, vUv + p).rgb + texture2D(tDiffuse, vUv - p).rgb + texture2D(tDiffuse, vUv + vec2(p.x, -p.y)).rgb + texture2D(tDiffuse, vUv + vec2(-p.x, p.y)).rgb;
          sum /= 16.0;
        } else sum /= 4.0;
        gl_FragColor = vec4(sum, 1.0);
      }`,
  });
  const at = stage.composer.passes.indexOf(stage.dofPass) + 1;
  stage.composer.insertPass(gather, at); stage.composer.insertPass(fill, at + 1);
  const lens = {
    gather, fill,
    set(camera, { focus = 1, range = 1, max = 0 } = {}) {
      for (const p of [gather, fill]) {
        const u = p.uniforms;
        u.tDepth.value = stage.rtA.depthTexture; u.uNear.value = camera.near; u.uFar.value = camera.far;
        u.uFocus.value = focus; u.uRange.value = Math.max(1e-4, range); u.uMax.value = max * (height / 1080);
      }
      gather.enabled = fill.enabled = max > 0.01;
      stage.fx.dof = { focus, range, max: 0 };       // Stage: yazıları sahneden sonra çiz
      return lens;
    },
  };
  return lens;
}
