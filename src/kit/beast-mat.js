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
  attribute vec3 aRest, aRestN; attribute vec4 aIdx, aWgt, aCol, aDir, aFace; uniform vec4 uB[${NB * 2}], uMo, uMc; uniform vec3 uHs, uMd; uniform float uShells, uLay;
  vec3 bPos, bNor, bRoot, bD; float bT, bLen, bLayK;
  vec3 bAt(float t) { return bRoot + bLen * (bNor * t * (1.0 - 0.55 * bLayK * t) + bD * uLay * t * (0.45 + 0.65 * t)); }
  vec3 bRot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  void bSkin(float t) {
    vec3 P = aRest; float s = P.x < 0.0 ? -1.0 : 1.0, k = uHs.x; bT = t; { vec3 e = (vec3(abs(P.x), P.yz) - uMc.xyz) / uMc.w; P += vec3(P.x / uMc.x, 1.0, 1.0) * uMd * exp(-dot(e, e)); } /* wide mouth: lower corners are drawn in (beast-mouth.js, lipRound) */                                       // yüz: köşe, dudak, kaşlar (baş birimiyle)
    P += k * (aFace.x * uMo.x * vec3(0.09 * s, 0.15, -0.12) + aFace.y * uMo.y * vec3(0.0, 0.17, -0.03) + (aFace.z * uMo.z + aFace.w * uMo.w) * vec3(0.0, 0.15, 0.03));
    { vec4 w = aWgt * (step(0.5, aIdx) * step(aIdx, vec4(1.5)) + 0.55 * step(1.5, aIdx) * step(aIdx, vec4(2.5))); P += aRestN * uHs.y * (w.x + w.y + w.z + w.w) * (0.35 + 0.65 * abs(aRestN.x)); vec4 g = aWgt * step(2.5, aIdx) * step(aIdx, vec4(4.5)); P += aRestN * uHs.z * (g.x + g.y + g.z + g.w) * max(0.0, -aRestN.y); /* yutkunma: boynun altı içerken atar (uHs.z) */ } // soluk: bel ve göğüs kafesi yanlara açılır (uHs.y, gövde birimiyle)
    ivec4 I = ivec4(aIdx) * 2; vec4 q0 = uB[I.x], r = q0 * aWgt.x, d = uB[I.x + 1] * aWgt.x;
    for (int i = 1; i < 4; i++) { vec4 q = uB[I[i]]; float w = aWgt[i] * (dot(q, q0) < 0.0 ? -1.0 : 1.0); r += q * w; d += uB[I[i] + 1] * w; }
    float L = 1.0 / length(r); r *= L; d *= L; vec3 T = 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz));
    bNor = bRot(r, aRestN); bRoot = bRot(r, P) + T; bLen = max(0.0, aCol.a); bLayK = uLay * length(aDir.xyz); bD = bRot(r, aDir.xyz);
    bPos = bAt(t);
  }`;

const EYE = /* glsl */ `
  uniform vec4 uLid[2]; uniform vec3 uRim; uniform float uRing;
  vec2 bLid(vec2 e, vec4 L) { float q = min(1.0, abs(e.x) / L.z), a = pow(max(0.0, 1.0 - pow(q, 2.3)), 0.66); return vec2(L.w * e.x + L.x * a - e.y, e.y - L.w * e.x + L.y * a); } // üst ve alt kapağa uzaklık (+: açıklığın içinde)`;

const FRAG = /* glsl */ `
  varying vec3 vRoot, vEye, vLay; varying vec4 vCol; varying vec2 vTA, vStep; varying float vIn, vRim; varying float vSide, vClump; uniform float uDens, uWool, uSparse, uShells, uSleek, uOutK, uGape; uniform highp sampler3D uStrand; uniform vec3 uHs; ${EYE}
  float bBare, bFur, bH, bFade, bFinU = 0.0; // bFinU: kenar kartında tel dipte de ince çizilir (kabukta dip doludur): kart dolu bir şerit olup ağın kenarlarını çit gibi göstermez
  vec4 bHash(vec3 p) { vec4 q = fract(vec4(p.xyzx) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
  float bN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(bHash(i).x, bHash(i + vec3(1, 0, 0)).x, f.x), mix(bHash(i + vec3(0, 1, 0)).x, bHash(i + vec3(1, 1, 0)).x, f.x), f.y), mix(mix(bHash(i + vec3(0, 0, 1)).x, bHash(i + vec3(1, 0, 1)).x, f.x), mix(bHash(i + vec3(0, 1, 1)).x, bHash(i + vec3(1, 1, 1)).x, f.x), f.y), f.z); }`;

/** Postun malzemesi. U: hayvanın uniform'ları (createBeast). */
export function furMaterial(U, fin = false) {
  // fin: kenar kartları (beast.js → fins). Kabukla aynı tel dokusunu kökten uca kesintisiz çizer; yalnız yüzeye teğet bakılan yerde (silüet) görünür: kabukların arası orada halka halka açılır.
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0, envMapIntensity: 0.55, alphaToCoverage: true, side: fin ? THREE.DoubleSide : THREE.FrontSide }); m.userData.posed = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { uStrand: { value: strandTexture() } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\n${fin ? 'attribute float aFin;' : ''}\nuniform vec3 uEyeC, uEyeX, uEyeY, uEyeZ; varying vec3 vRoot, vEye, vLay; varying vec4 vCol; varying vec2 vTA, vStep; varying float vIn, vRim; attribute float aRim; varying float vSide, vClump; uniform float uDens; uniform vec2 uRes;
        float cH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); } float cN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(cH(i), cH(i + vec3(1, 0, 0)), f.x), mix(cH(i + vec3(0, 1, 0)), cH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(cH(i + vec3(0, 0, 1)), cH(i + vec3(1, 0, 1)), f.x), mix(cH(i + vec3(0, 1, 1)), cH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nbSkin(${fin ? 'aFin' : '(uShells - 1.0 - float(gl_InstanceID)) / max(1.0, uShells - 1.0)'}); objectNormal = bNor;`)
      .replace('#include <begin_vertex>', `vec3 transformed = bPos; vRoot = aRest; vLay = aDir.xyz; vCol = aCol; vRim = aRim; vIn = step(1.5, aDir.w); /* ağzın iç yüzü (beast.js: aDir.w + 2) */ vTA = vec2(bT, aDir.w - 2.0 * vIn); vSide = aRest.x; vClump = cN(aRest * uDens * 0.33 + 40.0);
        { /* bir alttaki kabuğa ekran adımı (piksel): parça gölgelendirici iki kabuğun arasını bununla doldurur */ float dt = 1.0 / max(1.0, uShells - 1.0); vec4 c1 = projectionMatrix * modelViewMatrix * vec4(bPos, 1.0), c0 = projectionMatrix * modelViewMatrix * vec4(bAt(max(0.0, bT - dt)), 1.0); vStep = ${fin ? 'vec2(0.0)' : '(c1.xy / c1.w - c0.xy / c0.w) * 0.5 * uRes'}; }
        { vec3 e = vec3(abs(aRest.x), aRest.yz) - uEyeC; vEye = vec3(dot(e, uEyeX), dot(e, uEyeY), dot(e, uEyeZ)); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        if (vRim < -0.012) discard; /* inside of the lip line: drawn by beast-mouth.js */
        float t = vTA.x, len = vCol.a; bBare = smoothstep(-0.02, -0.12, len); bFur = smoothstep(0.003, 0.016, len);
        if (t > 0.0 && len < 0.0012) discard;
        bool bFill = ${fin ? 'false' : 'true'} && t > 0.0 && bFur > 0.0 && uWool < 0.5 && uSparse < 0.01 && dot(vStep, vStep) > uOutK * uOutK; /* adım film biriminde ölçülür: 1080'de ve 4K'da aynı yerde, aynı sayıda ara örnek */ /* kabuklar arası doldurulacak: boş piksel erken atılmaz */
        ${fin ? 'bFinU = 0.62; float bG = abs(dot(normalize(vNormal), normalize(vViewPosition))); if (bG > 0.40 || len < 0.006 || t < 0.02) discard;' : ''}
        float rim = 0.0; if (vEye.z > 0.0 && vEye.z < 1.7 && dot(vEye.xy, vEye.xy) < 1.7) { vec2 l = bLid(vEye.xy, vSide > 0.0 ? uLid[0] : uLid[1]); float e = min(l.x, l.y) - 1.6 * max(0.0, abs(vEye.x) - uLid[0].z * 0.94); if (e > 0.0) discard; if (t > 0.0 && e > -0.09 * uRing) discard; rim = smoothstep(-0.105 * uRing, -0.045 * uRing, e); } /* ince koyu kenar: kalın halka gözü yapıştırılmış gösterir */
        vec3 q = vRoot * uDens; q += 0.45 * sin(q.yzx * 0.83 + 1.7 * sin(q.zxy * 0.31)); float clump = vClump, fwq = length(fwidth(q)) * uOutK /* film biriminde: büyütülmüş karede tel katı ve uzak sadeleşmesi aynı seçilir, yalnız daha sık örneklenir */, fade = smoothstep(0.55, 1.5, fwq); bFade = fade;
        // Yakında tel incelir: doku bir ya da iki kat sıklaşır (yumuşak geçişle) ve telin yatış yönünde uzayan ince çizgiler tutamı kıllara böler.
        vec4 S = vec4(1.0, 0.5, 0.5, 0.5); float hair = 0.5, near = 0.0;
        // Film boyunda (1080p) bir piksele birkaç tel düşer: tek okumayla tel ya vardır ya yoktur, aynı kare 4K'da çizilip küçültülünce çıkan yoğunluk tutmaz (ölçüldü: tabby 1↔2 farkı kürkte 5,9).
        // Orada piksel dörde bölünür: dört alt noktada tel dokusu bir kat ince okunur, örtü dördünün ortalamasıdır (4K karenin dört pikseli gibi).
        bool ssq = uOutK < 1.5 && t > 0.0 && bFur > 0.0 && uWool < 0.5 && uSparse < 0.01 && fade < 0.999; vec4 Sq[4]; float hq[4], aq[4]; vec3 ex = dFdx(q) * 0.25, ey = dFdy(q) * 0.25;
        if (bFur > 0.0) { float fw = fwq, z = clamp(log2(0.15 / max(1e-5, fw)), 0.0, 1.99) * (1.0 - step(0.01, uSparse)), k = exp2(floor(z));
          if (ssq) { for (int i = 0; i < 4; i++) { hq[i] = 0.5; vec3 qi = q + ex * (i == 0 || i == 3 ? -1.0 : 1.0) + ey * (i < 2 ? -1.0 : 1.0); Sq[i] = texture(uStrand, qi * k / 16.0, -1.0); if (z > 0.35) Sq[i] = mix(Sq[i], texture(uStrand, qi * k / 8.0, -1.0), smoothstep(0.35, 0.75, fract(z))); } S = 0.25 * (Sq[0] + Sq[1] + Sq[2] + Sq[3]); }
          else { S = texture(uStrand, q * k / 16.0); if (z > 0.35) S = mix(S, texture(uStrand, q * k / 8.0), smoothstep(0.35, 0.75, fract(z))); }
          if (t > 0.0 && S.w < uSparse) discard; near = smoothstep(0.17, 0.09, fw) * (1.0 - step(0.01, uSparse));
          // Pahalı kısımdan önce kesin boş pikseller atılır (dış kabukların çoğu): kıl çizgisi en çok 0.28 ekleyebilir.
          if (t > 0.0 && uWool < 0.5 && !ssq && !bFill) { float hi = (0.50 + 0.50 * S.y) * mix(0.80, 1.0, smoothstep(0.2, 0.75, clump)), v = clamp(t - near * 1.5 / uShells, 0.0, 1.0) / hi; if (mix(0.50 * (1.0 - pow(min(v, 1.0), 1.6)) - S.x * 0.72 + 0.10 * (1.0 - t) + near * 0.28, 1.0, step(0.001, fade)) < 0.0) discard; }
          if (near > 0.0) { vec3 d = vLay / max(0.2, length(vLay)) * 0.034, c = q * k * 0.21; hair = 0.0; for (int i = 0; i < 3; i++) hair += textureLod(uStrand, c + d * (float(i) - 1.0) * 1.8, 0.0).y; hair = clamp((hair / 3.0 - 0.5) * 1.7 + 0.5, 0.0, 1.0);
            if (ssq) { hair = 0.0; for (int j = 0; j < 4; j++) { vec3 cj = (q + ex * (j == 0 || j == 3 ? -1.0 : 1.0) + ey * (j < 2 ? -1.0 : 1.0)) * k * 0.21; float h = 0.0; for (int i = 0; i < 3; i++) h += textureLod(uStrand, cj + d * (float(i) - 1.0) * 1.8, 0.0).y; hq[j] = clamp((h / 3.0 - 0.5) * 1.7 + 0.5, 0.0, 1.0); hair += 0.25 * hq[j]; } } /* kıl çizgileri telden üç kat incedir: film boyunda piksel başına tek okuma onları rastgele seçer */ } }
        vec4 id = S.zwyy; float best = S.x, tj = clamp(t + near * (hair - 0.5) * 3.0 / uShells * step(0.001, t), 0.0, 1.0);
        if (uWool > 0.5 && t > 0.0) tj = clamp(t + (id.x + id.y - 1.0) * 2.2 / uShells, 0.0, 1.0); // yünde kabuk basamağı kontur çizgisi gibi görünmesin
        bH = (0.50 + 0.50 * id.w) * mix(0.80, 1.0, smoothstep(0.2, 0.75, clump)); float u = tj / bH, a = 1.0;
        if (ssq) { float cl = mix(0.80, 1.0, smoothstep(0.2, 0.75, clump)), fa = smoothstep(-0.32, 0.32, 0.42 + 0.50 * clump - t), acc = 0.0; for (int i = 0; i < 4; i++) { float ai = mix(smoothstep(0.0, 0.16, 0.50 * (1.0 - pow(clamp(clamp(t + near * (hq[i] - 0.5) * 3.0 / uShells, 0.0, 1.0) / ((0.50 + 0.50 * Sq[i].y) * cl), bFinU, 1.0), 1.6)) - Sq[i].x * 0.72 + 0.10 * (1.0 - t) + near * (hq[i] - 0.5) * 0.55), fa, fade); aq[i] = ai < 0.12 ? 0.0 : ai; acc += aq[i]; } a = 0.25 * acc; if (a < 0.03 && !bFill) discard; }
        else if (t > 0.0) { a = smoothstep(0.0, 0.16, 0.50 * (1.0 - pow(clamp(u, bFinU, 1.0), 1.6)) - best * 0.72 + 0.10 * (1.0 - t) + near * (hair - 0.5) * 0.55); a = mix(a, smoothstep(-0.32, 0.32, 0.42 + 0.50 * clump - t), fade); a *= step(uSparse, id.y);
          if (uWool > 0.5 && len > 0.03) { float w = 0.55 * bN(q * 0.62) + 0.45 * (1.0 - abs(2.0 * bN(q * 1.25 + 5.0) - 1.0)) * (1.0 - fade * 0.6); if (w * 1.25 - 0.02 - t + 2.2 / uShells + near * 0.40 < -0.05) discard; a = smoothstep(-0.05, 0.07, w * 1.25 - 0.02 - tj + near * (bN(q * 5.0) + 0.6 * bN(q * 11.0) - 0.8) * 0.40); }
          if (a < 0.12 && !bFill) discard; }
        /* Kabuklar arası: yüzeye teğet bakışta iki kabuğun ekrandaki arası açılır, teller nokta nokta dizilip halka halka okunur. Bakış ışını bu kabuktan bir alttakine
           inerken geçtiği ara yükseklikler de sınanır (kök, ekran adımı kadar kayar): tel kökten uca kesintisiz çizilir. Adım bir pikselden kısaysa hiç çalışmaz. */
        if (bFill) { float stp = length(vStep); if (fade < 0.6 && a < 0.85) { /* dolu piksel (iç kabuklar) aranmaz: ara örnekler yalnız boş ya da yarı boş pikselde okunur */
            float n = min(10.0, ceil(stp / uOutK)), dt = 1.0 / max(1.0, uShells - 1.0), kk = exp2(floor(clamp(log2(0.15 / max(1e-5, fwq)), 0.0, 1.99))), cl = mix(0.80, 1.0, smoothstep(0.2, 0.75, clump)), ff = 1.0 - smoothstep(0.3, 0.6, fade), fl = log2(max(1e-6, max(length(dFdx(q)), length(dFdy(q))) * kk * 5.0)) - (ssq ? 1.0 : 0.0) /* doku katı elle seçilir: dal ve döngü içinde türev tanımsızdır (80 gözlü doku, q * kk / 16) */; vec3 jq = dFdx(q) * vStep.x + dFdy(q) * vStep.y;
            if (ssq) { /* film boyunda tek ışın okunur, dört alt noktaya sayılır: dördünü ayrı doldurmak 1080 orta çekimi %60 yavaşlatıyordu, 1↔2 farkı ise bununla aynı kalıyor (ölçüldü) */ float fa2 = 0.0, ft = 0.0, sa = 0.0, st = 0.0; vec4 fi = vec4(0.0), si = vec4(0.0);
              for (float i = 1.0; i < n; i += 1.0) { float sf = i / n, ts = max(0.0, t - sf * dt); vec4 Sf = textureLod(uStrand, (q + jq * sf) * kk / 16.0, fl); float af = smoothstep(0.0, 0.16, 0.50 * (1.0 - pow(clamp(ts / ((0.50 + 0.50 * Sf.y) * cl), 0.0, 1.0), 1.6)) - Sf.x * 0.72 + 0.10 * (1.0 - ts)) * ff; if (af > fa2) { fa2 = af; ft = ts; fi = Sf.zwyy; if (af > 0.95) break; } }
              for (int m = 0; m < 4; m++) { float aj = aq[m], tq = clamp(t + near * (hq[m] - 0.5) * 3.0 / uShells, 0.0, 1.0); vec4 iq = Sq[m].zwyy; if (fa2 > aj) { aj = fa2; tq = ft; iq = fi; } sa += aj; st += aj * tq; si += aj * iq; }
              if (0.25 * sa > a + 0.004) { a = 0.25 * sa; tj = st / sa; id = si / sa; } }
            else for (float i = 1.0; i < n; i += 1.0) { float sf = i / n, ts = max(0.0, t - sf * dt); vec4 Sf = textureLod(uStrand, (q + jq * sf) * kk / 16.0, fl); float af = smoothstep(0.0, 0.16, 0.50 * (1.0 - pow(clamp(ts / ((0.50 + 0.50 * Sf.y) * cl), 0.0, 1.0), 1.6)) - Sf.x * 0.72 + 0.10 * (1.0 - ts)) * ff; if (af > a) { a = af; id = Sf.zwyy; tj = ts; if (af > 0.95) break; } }
            } if (a < (ssq ? 0.03 : 0.12)) discard; }
        ${fin ? 'a *= 0.5 * (1.0 - 0.7 * t) * smoothstep(0.40, 0.18, bG) * smoothstep(0.006, 0.014, len) * (1.0 - smoothstep(0.0, 0.6, fade)) * smoothstep(0.62, 0.40, best); /* kart yarı saydamdır, uca doğru erir: halkaların arasını doldurur, dolu bir kıl bloğu olarak öne çıkmaz */ /* tel seçilemeyen uzaklıkta kart dolu bir şerit olur: orada çizilmez; yakında yalnız telin ekseni */ if (a < 0.06) discard;' : ''}
        float tone = mix(1.0, (0.80 + 0.40 * id.x) * mix(mix(0.74, 0.42, smoothstep(0.008, 0.030, len)), 1.16, mix(smoothstep(0.0, 0.85, tj), 0.66, min(1.0, fade * 1.5))) * (0.84 + 0.32 * clump) * mix(1.0, 0.70 + 0.60 * hair, near), bFur * (1.0 - 0.35 * fade) * (1.0 - 0.8 * step(0.01, uSparse)) * (1.0 - 0.55 * uSleek)); /* kısa, sıkı tüyde (uSleek) tel tel ton farkı ve koyu dip azalır: açık renkli kısa tüy yün gibi benekli okunmaz */
        if (uSparse > 0.0) tone *= 0.90 + 0.20 * bN(vRoot * 21.0); diffuseColor.rgb = mix(vCol.rgb * tone, uRim, rim); diffuseColor.rgb *= mix(1.0, mix(0.10, 0.52, min(uGape, 1.0)) + 0.40 * clamp(uGape - 1.0, 0.0, 1.0), vIn); /* açık ağzın içi de oyuktur: tam rengini alınca hafif aralık ağızda soluk pembe bir şerit görünüyordu (tavşan) */ /* ağzın iç yüzü ağız kapalıyken gölgededir: dudak aralığından ya da kürkün arasından kırmızı sızmaz, açıldıkça rengini alır */ diffuseColor.a = a; bBare = max(bBare, rim); bFur *= (1.0 - rim) * (1.0 - 0.75 * step(0.01, uSparse));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.92, mix(0.66, 0.28, smoothstep(-0.6, -0.9, vCol.a)), bBare); /* ıslak parlaklık burundadır; dudağın iç yüzü mattır: ağ köşelerinde soluk parıltı çentikleri çıkmaz */')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${fin ? 'normal *= faceDirection; /* kartın iki yüzü de kabuğun normaliyle ışıklanır */' : ''}\nnormal = normalize(normal + bFur * (1.0 - fade) * 0.42 * (id.xyz - 0.5) );`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n{ float hem = mix(0.60, 1.12, 0.5 + 0.5 * dot(normal, normalize(viewMatrix[1].xyz))), ao = mix(0.35, 1.0, vTA.y) * hem; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao * mix(0.25, 0.55, bBare); /* burunda gökyüzünün geniş yansıması ağın yüzlerini gri gri gösteriyordu (kedinin burnu birkaç köşedir): ıslaklığı güneşin küçük parlaması verir */ reflectedLight.directDiffuse *= mix(0.62, 1.0, vTA.y); }`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */ `#include <lights_physical_pars_fragment>
        void bDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r) {
          float ndl = dot(N, L.direction), w = 0.34 * bFur + 0.08; vec3 irr = clamp((ndl + w) / (1.0 + w), 0.0, 1.0) * L.color; r.directDiffuse += irr * BRDF_Lambert(m.diffuseContribution);
          float nv = clamp(dot(N, V), 0.0, 1.0); r.directDiffuse += bFur * L.color * m.diffuseContribution * pow(1.0 - nv, 3.0) * (0.10 + 0.75 * pow(clamp(dot(-V, L.direction), 0.0, 1.0), 2.0)) * mix(smoothstep(0.1, 0.8, vTA.x), 0.6, min(1.0, bFade * 1.5)); // kenarda ışığı geçiren tüy
          vec3 H = normalize(V + L.direction); float ndh = clamp(dot(N, H), 0.0, 1.0); r.directSpecular += clamp(ndl, 0.0, 1.0) * L.color * (bBare * BRDF_GGX(L.direction, V, N, m) + bFur * 0.018 * pow(ndh, 14.0) * smoothstep(0.4, 1.0, vTA.x));
        }
        #undef RE_Direct
        #define RE_Direct bDirect`);
  };
  m.customProgramCacheKey = () => (fin ? 'beast-fin' : 'beast-fur'); return m;
}
/** Ağız içi ve dudak kıvrımı (beast-mouth.js): postla aynı kemikler ve yüz oynamaları. Kıvrım ağız açıldıkça dolgunlaşır; iç yüz kapalıyken karanlıktır. */
export function mouthMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42, metalness: 0, envMapIntensity: 0.25, side: THREE.DoubleSide }); m.userData.posed = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}\nvarying vec4 vCol; varying float vAo, vSk; uniform float uGape;`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nbSkin(mix(0.35, 1.0, min(1.0, uGape))); objectNormal = bNor;').replace('#include <begin_vertex>', 'vec3 transformed = bPos; vCol = vec4(aCol.rgb, step(aCol.a, 0.0)); vAo = aDir.w; vSk = aDir.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCol; varying float vAo, vSk; uniform float uGape;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.36, 0.40, vCol.a);').replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ reflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo * 0.35; reflectedLight.directDiffuse *= mix(0.25, 1.0, vAo); reflectedLight.directSpecular *= vAo; }').replace('#include <map_fragment>', '#include <map_fragment>\nif (vSk > 0.30 + 2.0 * uGape) discard;\ndiffuseColor.rgb = vCol.rgb * mix(1.0, mix(0.10, 0.70, min(uGape, 1.0)) + 0.35 * clamp(uGape - 1.0, 0.0, 1.0), vCol.a);');
  };
  m.customProgramCacheKey = () => 'beast-mouth'; return m;
}
/** Gölge geçişi: tek kabuk, derinin biraz altında (dış kabuk gölge verirse aralardan görünen deri lekeli kararır). */
export function furDepth(U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', 'bSkin(0.0); vec3 transformed = bPos - bNor * 0.012;'); };
  m.customProgramCacheKey = () => 'beast-depth'; return m;
}
/** Göz küreleri (iki göz tek ağ). aE: göz birimindeki yer [dışa, yukarı, öne], aSide: ±1. */
/** Göz küresinin yarıçapı, kapak küresinin (E.r) katı olarak: göz yuvanın içinde durur. */
export const EYEBALL = 0.90;
export function eyeMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, metalness: 0, envMapIntensity: 0.25 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aE; attribute float aSide; varying vec3 vE, vVN, vVD; varying float vS; uniform vec2 uGaze[2]; uniform vec4 uIris; uniform float uBulge; uniform vec3 uEyeX, uEyeY, uEyeZ;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vE = aE; vS = aSide; vVN = normalize(normalMatrix * objectNormal);
        { vec3 nE = normalize(aE); vec2 g = aSide > 0.0 ? uGaze[0] : uGaze[1]; float r = length(nE.xy - g * smoothstep(0.0, 0.5, nE.z)) + step(nE.z, 0.0); transformed += objectNormal * uBulge * (1.0 - smoothstep(uIris.x * 0.45, uIris.x * 1.08, r)); /* kornea: irisin üstünde saydam bir kubbe */
          vec3 d = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - transformed; d.x *= aSide; vVD = normalize(vec3(dot(d, uEyeX), dot(d, uEyeY), dot(d, uEyeZ))); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vE, vVN, vVD; varying float vS; uniform vec2 uGaze[2]; uniform vec4 uIris; uniform vec3 uIrisC; uniform float uOutK; ${EYE}
        float eH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float eN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(eH(i), eH(i + vec2(1, 0)), f.x), mix(eH(i + vec2(0, 1)), eH(i + vec2(1, 1)), f.x), f.y); }
        float eAO; vec3 eGl;`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 n = normalize(vE); vec2 g = vS > 0.0 ? uGaze[0] : uGaze[1], p0 = n.xy - g * smoothstep(0.0, 0.5, n.z); float ri = uIris.x, r0 = length(p0) + step(n.z, 0.0);
        vec3 vd = normalize(vVD); vec2 p = p0 - vd.xy / max(0.45, vd.z) * 0.09 * (1.0 - smoothstep(ri * 0.9, ri * 1.15, r0)); /* iris korneanın gerisindedir: bakış açısıyla kayar (kırılma) */
        float r = length(p) + step(n.z, 0.0), a = atan(p.y, p.x), aa = fwidth(r) + 0.012;
        vec2 pq = p / vec2(uIris.z, 1.0) / (ri * uIris.y); float pu = uIris.z > 1.2 ? pow(pow(abs(pq.x), 4.0) + pow(abs(pq.y), 4.0), 0.25) : length(pq); /* yatay çubuk (koyun, keçi) köşeli, ötekiler elips */
        float t = clamp(r / ri, 0.0, 1.0), fib = 0.45 * eN(vec2(a * 9.0, r * 5.0)) + 0.35 * eN(vec2(a * 23.0, r * 9.0 + 4.0)) + 0.20 * eN(vec2(a * 57.0, r * 3.0 + 9.0));
        vec3 iris = uIrisC * (0.50 + 0.85 * fib) * mix(1.40, 0.72, smoothstep(0.40, 0.95, t)); iris *= 0.75 + 1.25 * smoothstep(0.35, -0.85, p.y / ri); iris = mix(iris, uIrisC * 1.9 + 0.03, 0.35 * smoothstep(1.9, 1.15, pu) * smoothstep(1.0, 1.25, pu)); /* göz bebeğinin çevresinde açık halka */
        iris *= mix(1.0, 0.16, smoothstep(0.84, 1.0, t)); iris *= mix(0.62, 1.0, smoothstep(1.0, 1.7, pu)); /* koyu limbus; göz bebeğinin çevresi gölgeli: irisin derinliği */
        vec3 C = mix(iris, vec3(0.42, 0.34, 0.30) * (1.0 - 0.5 * smoothstep(ri, 1.0, r)), smoothstep(ri - aa, ri + aa * 2.0, r)); float pa = fwidth(pu) + 0.03; C = mix(vec3(0.004, 0.004, 0.004), C, smoothstep(1.0 - pa, 1.0 + pa, pu));
        vec2 le = n.xy * ${EYEBALL.toFixed(2)}; vec2 l = bLid(le + vec2(0.0, 0.07), vS > 0.0 ? uLid[0] : uLid[1]); /* kapak gözün önündedir: gölgesi biraz aşağı düşer */
        eAO = mix(0.10, 1.0, smoothstep(-0.06, 0.42, l.x)) * mix(0.45, 1.0, smoothstep(-0.06, 0.18, l.y)) * mix(0.50, 1.0, smoothstep(1.02, 0.60, length(le) / max(0.3, uLid[0].z))); diffuseColor.rgb = C * eAO; /* üst kapağın gölgesi ve yuvanın kenarı */
        vec3 v = normalize(vVN); vec2 k = v.xy; float far = smoothstep(0.05, 0.25, length(fwidth(vVN)) * uOutK);
        eGl = vec3(1.0, 0.97, 0.92) * ((1.15 * smoothstep(0.125, 0.095, length((k - vec2(-0.24, 0.34)) * vec2(1.0, 0.85))) + 0.16 * smoothstep(0.22, 0.02, length(k - vec2(0.26, -0.28)))) * mix(1.0, 0.6, far) + 0.09 * smoothstep(0.1, 0.9, k.y)) * smoothstep(0.0, 0.10, l.x) * smoothstep(-0.02, 0.05, l.y); /* tek keskin ışık, karşısında yumuşak bir yansıma */`)
      .replace('#include <opaque_fragment>', 'outgoingLight -= totalSpecular * 0.6; outgoingLight += eGl * uIris.w;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'beast-eye2'; return m;
}
/** Göz kapağının kenarı ve gözyaşı köşesi: aK = (eğri boyunca −1…1, sıra, yan, tür: 0 üst, 1 alt, 2 gözyaşı köşesi). */
export function lidMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0, envMapIntensity: 0.05, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
      attribute vec4 aK; attribute vec3 aS; uniform float uRing; uniform vec4 uLid[2]; uniform vec3 uLidC; uniform mat3 uLidB; uniform sampler2D uSkinZ; varying float vRow; vec3 lN;
      float skinZ(vec2 q) { return texture2D(uSkinZ, q / 2.6 + 0.5).r * 2.0; }
      vec3 lidP() { vec4 L = aK.z > 0.0 ? uLid[0] : uLid[1]; bool car = aK.w > 1.5; float x = (car ? -0.915 : aK.x * 0.992) * L.z, q = min(1.0, abs(x) / L.z), a = pow(max(0.0, 1.0 - pow(q, 2.3)), 0.66), tr = 1.6 * max(0.0, abs(x) - L.z * 0.94);
        float yu = L.w * x + L.x * a - tr, yl = L.w * x - L.y * a + tr, ym = 0.5 * (yu + yl); yu = max(yu, ym); yl = min(yl, ym);
        if (car) { vec2 c = vec2(x, ym); float z = skinZ(c) - 0.085; lN = normalize(aS + vec3(0.0, 0.0, 0.6)); return vec3(c, z) + aS * vec3(0.10, min(0.07, 0.5 * (yu - yl) + 0.01), 0.05); } /* gözyaşı köşesi: iç köşede, kapağın hemen altında küçük ıslak et */
        vec2 e = vec2(x, aK.w < 0.5 ? yu : yl), d = e - vec2(0.0, 0.5 * (L.x - L.y)); d = normalize(d + vec2(0.0, aK.w < 0.5 ? 0.001 : -0.001)); float open = smoothstep(0.0, 0.10, yu - yl), row = aK.y;
        float off = row < 0.5 ? 0.09 * uRing : row < 1.5 ? 0.022 : row < 2.5 ? 0.0 : row < 3.5 ? -0.022 : -0.034; vec2 p = e + d * off * mix(0.3, 1.0, open); float sk = skinZ(p), z;
        if (row < 0.5) z = sk - 0.035; else if (row < 1.5) z = sk + 0.018; else if (row < 2.5) z = sk + 0.004; else if (row < 3.5) z = sk - 0.07; else { float m2 = dot(p, p), R2 = ${(EYEBALL * EYEBALL * 0.94).toFixed(4)}; if (m2 > R2) p *= sqrt(R2 / m2); z = min(sk - 0.08, sqrt(max(0.02, ${(EYEBALL * EYEBALL).toFixed(4)} - dot(p, p))) - 0.03); }
        lN = row < 2.5 ? normalize(vec3(p, max(0.2, z))) : normalize(vec3(-d * 0.85, 0.5)); return vec3(p, z); }`)
      .replace('#include <beginnormal_vertex>', 'vec3 lP = lidP(); vec3 objectNormal = normalize(uLidB * lN); objectNormal.x *= aK.z;')
      .replace('#include <begin_vertex>', 'vec3 transformed = uLidC + uLidB * lP; transformed.x *= aK.z; vRow = aK.w > 1.5 ? 9.0 : aK.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRow; uniform vec3 uRim;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb = vRow > 8.0 ? mix(uRim, vec3(0.06, 0.028, 0.028), 0.5) : uRim * mix(0.75, 0.2, smoothstep(1.5, 3.0, vRow)); /* kenar ıslak ve koyu; içeri doğru gölgede */');
  };
  m.customProgramCacheKey = () => 'beast-lid'; return m;
}
/** Boyalı küçük parçalar: diş, dil, bıyık, boynuz (köşe renkli). */
export const partMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide });
