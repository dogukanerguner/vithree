// Gerçekçi hayvanın malzemeleri: post (deri + kabuk kabuk tüy, tek çizimde), göz, düz parçalar. Bütün türler aynı programları paylaşır.
// Tüy: gövdenin üstüne N kabuk çizilir (gl_InstanceID = kabuk; en dıştaki önce, 0. en son ve kapalı deridir). Her kabukta tüy telleri
// duruş uzayındaki kökün yerinden hesaplanır: tel hareketle kaymaz. three.js'in `#include` satırları yerinde kalır (worlds.js onlara yamar).
import * as THREE from 'three';
import { perMount } from 'vithree';
import { NB } from './beast-form.js';

/** Tüy telleri: döşenen 3B doku (16³ hücre). R: en yakın telin eksenine uzaklık, G: telin boyu, B ve A: telin iki rastgele sayısı. Bir kez hesaplanır, her kabuk tek okuma yapar. */
const CELLS = 16; let strands = null; perMount(() => { strands = null; });
function strandTexture() {
  if (strands) return strands; const n = 80, k = CELLS / n, data = new Uint8Array(n ** 3 * 4), H = new Float32Array(CELLS ** 3 * 4); let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 8) / 16777216; }; for (let i = 0; i < H.length; i++) H[i] = rnd();
  const m = CELLS - 1; let o = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = (x + 0.5) * k, py = (y + 0.5) * k, pz = (z + 0.5) * k, bx = Math.floor(px - 0.5), by = Math.floor(py - 0.5), bz = Math.floor(pz - 0.5); let best = 9, id = 0;
    for (let i = 0; i < 8; i++) { const a = bx + (i & 1), b = by + ((i >> 1) & 1), c = bz + (i >> 2), h = ((a & m) + CELLS * ((b & m) + CELLS * (c & m))) * 4, dx = px - a - 0.5 - (H[h] - 0.5) * 0.75, dy = py - b - 0.5 - (H[h + 1] - 0.5) * 0.75, dz = pz - c - 0.5 - (H[h + 2] - 0.5) * 0.75, q = dx * dx + dy * dy + dz * dz - 0.10 * H[h + 3]; if (q < best) { best = q; id = h; } }
    data[o++] = Math.min(255, 255 * Math.sqrt(Math.max(0, best))); data[o++] = 255 * H[id + 3]; data[o++] = 255 * H[id]; data[o++] = 255 * H[id + 1];
  }
  const t = new THREE.Data3DTexture(data, n, n, n); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return (strands = t);
}

const VERT = /* glsl */ `
  attribute vec3 aRest, aRestN; attribute vec4 aIdx, aWgt, aCol, aDir, aFace; uniform vec4 uB[${NB * 2}], uMo; uniform vec3 uHs; uniform float uShells, uLay;
  vec3 bPos, bNor, bRoot; float bT;
  vec3 bRot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  void bSkin(float t) {
    vec3 P = aRest; float s = P.x < 0.0 ? -1.0 : 1.0, k = uHs.x; bT = t;                                       // yüz: köşe, dudak, kaşlar (baş birimiyle)
    P += k * (aFace.x * uMo.x * vec3(0.09 * s, 0.15, -0.12) + aFace.y * uMo.y * vec3(0.0, 0.17, -0.03) + (aFace.z * uMo.z + aFace.w * uMo.w) * vec3(0.0, 0.15, 0.03));
    ivec4 I = ivec4(aIdx) * 2; vec4 q0 = uB[I.x], r = q0 * aWgt.x, d = uB[I.x + 1] * aWgt.x;
    for (int i = 1; i < 4; i++) { vec4 q = uB[I[i]]; float w = aWgt[i] * (dot(q, q0) < 0.0 ? -1.0 : 1.0); r += q * w; d += uB[I[i] + 1] * w; }
    float L = 1.0 / length(r); r *= L; d *= L; vec3 T = 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
    bNor = bRot(r, aRestN); bRoot = bRot(r, P) + T; float len = max(0.0, aCol.a), lay = uLay * length(aDir.xyz); vec3 D = bRot(r, aDir.xyz);
    bPos = bRoot + len * (bNor * t * (1.0 - 0.55 * lay * t) + D * uLay * t * (0.45 + 0.65 * t));
  }`;

const EYE = /* glsl */ `
  uniform vec4 uLid[2]; uniform vec3 uRim;
  vec2 bLid(vec2 e, vec4 L) { float q = min(1.0, abs(e.x) / L.z), a = pow(max(0.0, 1.0 - pow(q, 2.3)), 0.66); return vec2(L.w * e.x + L.x * a - e.y, e.y - L.w * e.x + L.y * a); } // üst ve alt kapağa uzaklık (+: açıklığın içinde)`;

const FRAG = /* glsl */ `
  varying vec3 vRoot, vEye, vLay; varying vec4 vCol; varying vec2 vTA; varying float vSide, vClump; uniform float uDens, uWool, uSparse, uShells; uniform highp sampler3D uStrand; uniform vec3 uHs; ${EYE}
  float bBare, bFur, bH, bFade;
  vec4 bHash(vec3 p) { vec4 q = fract(vec4(p.xyzx) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
  float bN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(bHash(i).x, bHash(i + vec3(1, 0, 0)).x, f.x), mix(bHash(i + vec3(0, 1, 0)).x, bHash(i + vec3(1, 1, 0)).x, f.x), f.y), mix(mix(bHash(i + vec3(0, 0, 1)).x, bHash(i + vec3(1, 0, 1)).x, f.x), mix(bHash(i + vec3(0, 1, 1)).x, bHash(i + vec3(1, 1, 1)).x, f.x), f.y), f.z); }`;

/** Postun malzemesi. U: hayvanın uniform'ları (createBeast). */
export function furMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0, envMapIntensity: 0.55, alphaToCoverage: true }); m.userData.posed = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uStrand: { value: strandTexture() } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\nuniform vec3 uEyeC, uEyeX, uEyeY, uEyeZ; varying vec3 vRoot, vEye, vLay; varying vec4 vCol; varying vec2 vTA; varying float vSide, vClump; uniform float uDens;
        float cH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); } float cN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(cH(i), cH(i + vec3(1, 0, 0)), f.x), mix(cH(i + vec3(0, 1, 0)), cH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(cH(i + vec3(0, 0, 1)), cH(i + vec3(1, 0, 1)), f.x), mix(cH(i + vec3(0, 1, 1)), cH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nbSkin((uShells - 1.0 - float(gl_InstanceID)) / max(1.0, uShells - 1.0)); objectNormal = bNor;')
      .replace('#include <begin_vertex>', `vec3 transformed = bPos; vRoot = aRest; vLay = aDir.xyz; vCol = aCol; vTA = vec2(bT, aDir.w); vSide = aRest.x; vClump = cN(aRest * uDens * 0.33 + 40.0);
        { vec3 e = vec3(abs(aRest.x), aRest.yz) - uEyeC; vEye = vec3(dot(e, uEyeX), dot(e, uEyeY), dot(e, uEyeZ)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        float t = vTA.x, len = vCol.a; bBare = smoothstep(-0.02, -0.12, len); bFur = smoothstep(0.003, 0.016, len);
        if (t > 0.0 && len < 0.0012) discard;
        float rim = 0.0; if (vEye.z > 0.0 && vEye.z < 1.7 && dot(vEye.xy, vEye.xy) < 1.7) { vec2 l = bLid(vEye.xy, vSide > 0.0 ? uLid[0] : uLid[1]); float e = min(l.x, l.y) - 1.6 * max(0.0, abs(vEye.x) - uLid[0].z * 0.94); if (e > 0.0) discard; if (t > 0.0 && e > -0.09) discard; rim = smoothstep(-0.105, -0.045, e); } /* ince koyu kenar: kalın halka gözü yapıştırılmış gösterir */
        vec3 q = vRoot * uDens; q += 0.45 * sin(q.yzx * 0.83 + 1.7 * sin(q.zxy * 0.31)); float clump = vClump, fade = smoothstep(0.55, 1.5, length(fwidth(q))); bFade = fade;
        // Yakında tel incelir: doku bir ya da iki kat sıklaşır (yumuşak geçişle) ve telin yatış yönünde uzayan ince çizgiler tutamı kıllara böler.
        vec4 S = vec4(1.0, 0.5, 0.5, 0.5); float hair = 0.5, near = 0.0;
        if (bFur > 0.0) { float fw = length(fwidth(q)), z = clamp(log2(0.15 / max(1e-5, fw)), 0.0, 1.99) * (1.0 - step(0.01, uSparse)), k = exp2(floor(z)); S = texture(uStrand, q * k / 16.0); if (z > 0.35) S = mix(S, texture(uStrand, q * k / 8.0), smoothstep(0.35, 0.75, fract(z)));
          if (t > 0.0 && S.w < uSparse) discard; near = smoothstep(0.17, 0.09, fw) * (1.0 - step(0.01, uSparse));
          // Pahalı kısımdan önce kesin boş pikseller atılır (dış kabukların çoğu): kıl çizgisi en çok 0.28 ekleyebilir.
          if (t > 0.0 && uWool < 0.5) { float hi = (0.50 + 0.50 * S.y) * mix(0.80, 1.0, smoothstep(0.2, 0.75, clump)), v = clamp(t - near * 1.5 / uShells, 0.0, 1.0) / hi; if (mix(0.50 * (1.0 - pow(min(v, 1.0), 1.6)) - S.x * 0.72 + 0.10 * (1.0 - t) + near * 0.28, 1.0, step(0.001, fade)) < 0.0) discard; }
          if (near > 0.0) { vec3 d = vLay / max(0.2, length(vLay)) * 0.034, c = q * k * 0.21; hair = 0.0; for (int i = 0; i < 3; i++) hair += textureLod(uStrand, c + d * (float(i) - 1.0) * 1.8, 0.0).y; hair = clamp((hair / 3.0 - 0.5) * 1.7 + 0.5, 0.0, 1.0); } }
        vec4 id = S.zwyy; float best = S.x, tj = clamp(t + near * (hair - 0.5) * 3.0 / uShells * step(0.001, t), 0.0, 1.0);
        if (uWool > 0.5 && t > 0.0) tj = clamp(t + (id.x + id.y - 1.0) * 2.2 / uShells, 0.0, 1.0); // yünde kabuk basamağı kontur çizgisi gibi görünmesin
        bH = (0.50 + 0.50 * id.w) * mix(0.80, 1.0, smoothstep(0.2, 0.75, clump)); float u = tj / bH, a = 1.0;
        if (t > 0.0) { a = smoothstep(0.0, 0.16, 0.50 * (1.0 - pow(min(u, 1.0), 1.6)) - best * 0.72 + 0.10 * (1.0 - t) + near * (hair - 0.5) * 0.55); a = mix(a, smoothstep(-0.32, 0.32, 0.42 + 0.50 * clump - t), fade); a *= step(uSparse, id.y);
          if (uWool > 0.5 && len > 0.03) { float w = 0.55 * bN(q * 0.62) + 0.45 * (1.0 - abs(2.0 * bN(q * 1.25 + 5.0) - 1.0)) * (1.0 - fade * 0.6); if (w * 1.25 - 0.02 - t + 2.2 / uShells + near * 0.40 < -0.05) discard; a = smoothstep(-0.05, 0.07, w * 1.25 - 0.02 - tj + near * (bN(q * 5.0) + 0.6 * bN(q * 11.0) - 0.8) * 0.40); }
          if (a < 0.12) discard; }
        float tone = mix(1.0, (0.80 + 0.40 * id.x) * mix(mix(0.74, 0.42, smoothstep(0.008, 0.030, len)), 1.16, mix(smoothstep(0.0, 0.85, tj), 0.66, min(1.0, fade * 1.5))) * (0.84 + 0.32 * clump) * mix(1.0, 0.70 + 0.60 * hair, near), bFur * (1.0 - 0.35 * fade) * (1.0 - 0.8 * step(0.01, uSparse)));
        if (uSparse > 0.0) tone *= 0.90 + 0.20 * bN(vRoot * 21.0); diffuseColor.rgb = mix(vCol.rgb * tone, uRim, rim); diffuseColor.a = a; bBare = max(bBare, rim); bFur *= (1.0 - rim) * (1.0 - 0.75 * step(0.01, uSparse));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.92, 0.36, bBare);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + bFur * (1.0 - fade) * 0.42 * (id.xyz - 0.5) );')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n{ float hem = mix(0.60, 1.12, 0.5 + 0.5 * dot(normal, normalize(viewMatrix[1].xyz))), ao = mix(0.35, 1.0, vTA.y) * hem; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao * mix(0.25, 1.0, bBare); reflectedLight.directDiffuse *= mix(0.62, 1.0, vTA.y); }`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */ `#include <lights_physical_pars_fragment>
        void bDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r) {
          float ndl = dot(N, L.direction), w = 0.34 * bFur + 0.08; vec3 irr = clamp((ndl + w) / (1.0 + w), 0.0, 1.0) * L.color; r.directDiffuse += irr * BRDF_Lambert(m.diffuseContribution);
          float nv = clamp(dot(N, V), 0.0, 1.0); r.directDiffuse += bFur * L.color * m.diffuseContribution * pow(1.0 - nv, 3.0) * (0.10 + 0.75 * pow(clamp(dot(-V, L.direction), 0.0, 1.0), 2.0)) * mix(smoothstep(0.1, 0.8, vTA.x), 0.6, min(1.0, bFade * 1.5)); // kenarda ışığı geçiren tüy
          vec3 H = normalize(V + L.direction); float ndh = clamp(dot(N, H), 0.0, 1.0); r.directSpecular += clamp(ndl, 0.0, 1.0) * L.color * (bBare * BRDF_GGX(L.direction, V, N, m) + bFur * 0.018 * pow(ndh, 14.0) * smoothstep(0.4, 1.0, vTA.x));
        }
        #undef RE_Direct
        #define RE_Direct bDirect`);
  };
  m.customProgramCacheKey = () => 'beast-fur'; return m;
}
/** Gölge geçişi: tek kabuk, derinin biraz altında (dış kabuk gölge verirse aralardan görünen deri lekeli kararır). */
export function furDepth(U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', 'bSkin(0.0); vec3 transformed = bPos - bNor * 0.012;'); };
  m.customProgramCacheKey = () => 'beast-depth'; return m;
}
/** Göz küreleri (iki göz tek ağ). aE: göz birimindeki yer [dışa, yukarı, öne], aSide: ±1. */
export function eyeMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0, envMapIntensity: 0.25 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aE; attribute float aSide; varying vec3 vE, vVN; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = aE; vS = aSide; vVN = normalize(normalMatrix * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vE, vVN; varying float vS; uniform vec2 uGaze[2]; uniform vec4 uIris; uniform vec3 uIrisC; ${EYE}
        float eH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float eN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(eH(i), eH(i + vec2(1, 0)), f.x), mix(eH(i + vec2(0, 1)), eH(i + vec2(1, 1)), f.x), f.y); }
        float eAO; vec3 eGl;`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 n = normalize(vE); vec2 g = vS > 0.0 ? uGaze[0] : uGaze[1], p = n.xy - g * smoothstep(0.0, 0.5, n.z); float r = length(p) + step(n.z, 0.0), a = atan(p.y, p.x), ri = uIris.x, aa = fwidth(r) + 0.012;
        float pu = length(p / vec2(uIris.z, 1.0)) / (ri * uIris.y), t = clamp(r / ri, 0.0, 1.0), fib = 0.6 * eN(vec2(a * 9.0, r * 5.0)) + 0.4 * eN(vec2(a * 23.0, r * 9.0 + 4.0));
        vec3 iris = uIrisC * (0.55 + 0.75 * fib) * mix(1.35, 0.75, smoothstep(0.45, 0.95, t)); iris *= 0.75 + 1.25 * smoothstep(0.35, -0.85, p.y / ri); iris *= mix(1.0, 0.20, smoothstep(0.87, 1.0, t)); iris *= mix(0.72, 1.0, smoothstep(1.0, 1.9, pu)); /* göz bebeğinin çevresi gölgeli: irisin derinliği */
        vec3 C = mix(iris, vec3(0.46, 0.38, 0.33) * (1.0 - 0.4 * smoothstep(ri, 1.0, r)), smoothstep(ri - aa, ri + aa * 2.0, r)); float pa = fwidth(pu) + 0.03; C = mix(vec3(0.006, 0.005, 0.005), C, smoothstep(1.0 - pa, 1.0 + pa, pu));
        vec2 l = bLid(vE.xy, vS > 0.0 ? uLid[0] : uLid[1]); if (vE.z > 0.0 && min(l.x, l.y) - 1.6 * max(0.0, abs(vE.x) - uLid[0].z * 0.94) < -0.05) discard; eAO = mix(0.22, 1.0, smoothstep(-0.02, 0.40, l.x)) * mix(0.55, 1.0, smoothstep(-0.02, 0.16, l.y)) * mix(0.60, 1.0, smoothstep(1.0, 0.62, length(vE.xy) / max(0.3, uLid[0].z))); diffuseColor.rgb = C * eAO; /* üst kapağın gölgesi ve yuvanın kenarı: göz içeride durur */
        vec3 v = normalize(vVN); vec2 k = v.xy; float far = smoothstep(0.05, 0.25, length(fwidth(vVN)));
        eGl = vec3(1.0, 0.97, 0.92) * ((0.95 * smoothstep(0.17, 0.12, length((k - vec2(-0.26, 0.36)) * vec2(1.0, 0.85))) + 0.28 * smoothstep(0.10, 0.05, length(k - vec2(0.24, -0.26)))) * mix(1.0, 0.6, far) + 0.11 * smoothstep(0.1, 0.9, k.y)) * smoothstep(0.0, 0.05, l.x);`)
      .replace('#include <opaque_fragment>', 'outgoingLight -= totalSpecular * 0.6; outgoingLight += eGl * uIris.w;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'beast-eye'; return m;
}
/** Boyalı küçük parçalar: diş, dil, bıyık, boynuz (köşe renkli). */
export const partMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide });
