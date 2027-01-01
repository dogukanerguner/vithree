// İnsan oyuncunun malzemeleri: ten, göz, saç, kumaş. Hepsi MeshStandardMaterial'dır (dünyanın ışığını, ortamını, sisini ve gölgesini alır);
// boya ve ışık tepkisi gölgelendiriciye eklenir. Eklenen parçalar three.js'in `#include` satırlarını yerinde bırakır: worlds.js sis ve
// dolgu ışığını aynı satırların üstüne yamar.
import * as THREE from 'three';
import { poseVert } from './person-pose.js';

const NOISE = /* glsl */ `
  float pH(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float pN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(pH(i), pH(i + vec3(1, 0, 0)), f.x), mix(pH(i + vec3(0, 1, 0)), pH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(pH(i + vec3(0, 0, 1)), pH(i + vec3(1, 0, 1)), f.x), mix(pH(i + vec3(0, 1, 1)), pH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float pF(vec3 p) { return 0.55 * pN(p) + 0.3 * pN(p * 2.1 + 3.1) + 0.15 * pN(p * 4.3 + 7.7); }
  vec3 pBump(vec3 P, vec3 N, float h) { vec3 dx = dFdx(P), dy = dFdy(P), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1); vec3 n = abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return dot(n, n) > 0.0 ? normalize(n) : N; }`;

/**
 * Standart malzemeye parça ekler. h: { key, uniforms, vPars, vMain, pars, color, normal, rough, direct, ao, end }.
 * pose: { kind, uniforms } — köşeler gölgelendiricide yerleşir (person-pose.js).
 * vWu: ağ biriminin dünyadaki boyu; kabartma yüksekliği bununla çarpılır (`lake` ve `forest` gibi kümelerde sahne birimi küçülür, yüzey aynı kalır).
 * direct: ışık başına kod (N, V, L.direction, L.color, ndl, m, r değişkenleriyle); verilmezse three.js'in kendi tepkisi kullanılır.
 */
function hook(mat, h) {
  const P = h.pose && poseVert(h.pose.kind); if (P) mat.userData.posed = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, h.uniforms, h.pose?.uniforms);
    let pars = h.vPars ?? ''; for (const d of P?.own ?? []) pars = pars.replace(d, ''); // ortak nitelikler poseVert'te tanımlıdır
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${P?.pars ?? ''}\n${pars}\nvarying float vWu;`).replace('#include <begin_vertex>', `vWu = length(modelMatrix[1].xyz);\n${P ? 'vec3 transformed = pPos;' : '#include <begin_vertex>'}\n${h.vMain ?? ''}\n${P?.tail ?? ''}`);
    if (P) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${P.run}\n${P.normal}`);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vWu;\n${NOISE}\n${h.pars ?? ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${h.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${h.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${h.normal ?? ''}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n{ float pHem = mix(${h.hem ?? '0.66, 1.12'}, 0.5 + 0.5 * dot(normal, normalize(viewMatrix[1].xyz))); float pAO = pHem * (${h.ao ?? '1.0'}); reflectedLight.indirectDiffuse *= pAO; reflectedLight.indirectSpecular *= min(1.0, pAO * pAO); reflectedLight.directDiffuse *= mix(1.0, pAO / pHem, 0.45); diffuseColor.rgb *= pAO; }`);
    if (h.end) f = f.replace('#include <opaque_fragment>', `${h.end}\n#include <opaque_fragment>`);
    if (h.direct) f = f.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      void pDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r) { float ndl = dot(N, L.direction); ${h.direct} }
      #undef RE_Direct
      #define RE_Direct pDirect`);
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `person-${h.key}${P ? `-${h.pose.kind}` : ''}`;
  return mat;
}
const col = (c) => new THREE.Color(c);

// Ten ışığı: kanal başına farklı sarılan ışık (kırmızı en uzağa gider: gölge sınırı sıcaklaşır), geniş ve sönük parlama, kenarda ince tüy ışığı.
const SKIN_LIGHT = /* glsl */ `
  vec3 w = vec3(0.42, 0.2, 0.14); vec3 irr = clamp((vec3(ndl) + w) / ((1.0 + w) * (1.0 + 0.55 * w)), 0.0, 1.0) * L.color;
  r.directDiffuse += irr * BRDF_Lambert(m.diffuseContribution);
  float nl = saturate(ndl);
  r.directSpecular += nl * L.color * BRDF_GGX(L.direction, V, N, m) * 0.75;
  r.directDiffuse += L.color * m.diffuseContribution * 0.09 * pow(1.0 - saturate(dot(N, V)), 3.0) * saturate(ndl + 0.45);`;

// Koyu ten gölgede kaybolmasın: dolaylı ışıktan payı artar (fotoğrafta koyu tene verilen dolgu ışığı gibi), en karanlıkta da biçim seçilir.
/* Gece yüz ışığı (uNightK; setin saatinden gelir, bkz. person.js → setLight): görüntü yönetmeninin koyu tenli oyuncuya ayırdığı ışık. Aynı ışık altında koyu ten açık tenin beşte biri kadar
   ışık döndürür; gece pozlamasında yüzün ifadesi okunmaz olur. Ten rengi açılmaz, üstüne düşen ışık artar: ay yanından (sahnenin ilk yönlü ışığı) gelen, yüzü biçimlendiren geniş bir ana ışık;
   tenin parlamasını okutan yumuşak bir ayna payı ve kenarı karanlıktan ayıran ince bir ay ışığı. Güç tenin yansıtma payına göre seçilir, açık tende sıfıra iner. */
const FACE_LIGHT = `{ float sL = dot(uSkin, vec3(0.2126, 0.7152, 0.0722)), fk = uNightK * (1.0 - smoothstep(0.10, 0.34, sL));
  if (fk > 0.0) {
    vec3 mD = vec3(-0.6, 0.5, 0.6);
    #if NUM_DIR_LIGHTS > 0
      mD = directionalLights[0].direction;
    #endif
    float side = clamp(mD.x * 1.6, -0.62, 0.62); vec3 fd = normalize(vec3(side, 0.42, 0.80)), fv = normalize(vViewPosition), fh = normalize(fd + fv);
    float fw = clamp((dot(normal, fd) + 0.22) / 1.22, 0.0, 1.0), fr = pow(1.0 - clamp(dot(normal, fv), 0.0, 1.0), 3.0) * smoothstep(-0.25, 0.7, dot(normal, normalize(vec3(side, 0.35, -0.35))));
    fk *= mix(0.35, 1.25, 1.0 - smoothstep(0.02, 0.13, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)))); /* zaten aydınlık yüze az, karanlıkta kalana çok */
    outgoingLight += fk * (diffuseColor.rgb * vec3(1.0, 0.98, 1.0) * ((0.062 + 0.30 * sL) / (sL + 0.022)) * pow(fw, 1.7) + vec3(0.82, 0.90, 1.0) * (0.022 * pow(max(dot(normal, fh), 0.0), 22.0) + 0.10 * fr) * clamp(dot(diffuseColor.rgb, vec3(0.333)) / max(dot(uSkin, vec3(0.333)), 1e-4), 0.0, 1.0));
  } }`;
const SKIN_FILL = FACE_LIGHT + '{ float dk = 1.0 - smoothstep(0.03, 0.26, dot(uSkin, vec3(0.299, 0.587, 0.114))), sh = dk * (1.0 - smoothstep(0.03, 0.14, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)))); outgoingLight += reflectedLight.indirectDiffuse * (1.1 * dk + 1.2 * sh) + diffuseColor.rgb * (0.02 + 0.06 * sh) + reflectedLight.indirectSpecular * 0.5 * sh; }'
  + ' { float mL = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (mL > 0.58) outgoingLight *= (0.58 + 0.27 * (1.0 - exp((0.58 - mL) / 0.75))) / mL; outgoingLight = max(vec3(0.0), mix(vec3(dot(outgoingLight, vec3(0.299, 0.587, 0.114))), outgoingLight, 1.0 + 0.55 * smoothstep(0.5, 1.8, mL))); }' // alçak güneşte açık ten beyaza yanmasın: parlaklık yumuşakça sınırlanır, renk oranı korunur
  // Ten rengini ışığın rengine kaptırmaz. Ölçü yüzeyin kendi rengidir (diffuseColor); doygunluk 1 - kök(en küçük / en büyük kanal).
  // Üst sınır: ışık teni kendi doygunluğunun en çok 0,10 üstüne çıkarabilir; loş tende (film eğrisi orada kanal oranlarını zaten büyütür) pay sıfıra iner.
  // Aşan renk parlaklığı korunarak sınıra çekilir: akşam gölgesindeki açık ten kiremit kırmızısına dönmez. Alt sınır: mavi ay ışığı teni kirece çevirirse
  // (doygunluk kendisinin %75'inin altına düşer ya da ton maviye döner) kendi tonunun en çok %45'i geri verilir. Beyaz ışıkta hiçbir şey değişmez.
  + ' { vec3 aC = diffuseColor.rgb; float aX = max(aC.r, max(aC.g, aC.b)), aS = aX > 1e-4 ? 1.0 - sqrt(min(aC.r, min(aC.g, aC.b)) / aX) : 0.0, oX = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)), oN = max(0.0, min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b))), oS = oX > 1e-4 ? 1.0 - sqrt(oN / oX) : 0.0, oL = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), aL = dot(aC, vec3(0.2126, 0.7152, 0.0722)), lim = aS + 0.10 * smoothstep(0.08, 0.5, oL), q = (1.0 - lim) * (1.0 - lim);'
  + ' if (oS > lim && aS > 0.05) outgoingLight = mix(vec3(oL), outgoingLight, clamp(oL * (1.0 - q) / max(q * oX - oN + oL * (1.0 - q), 1e-5), 0.0, 1.0));'
  + ' else if (aS > 0.1 && aC.r > aC.b && aL > 1e-3) outgoingLight = mix(outgoingLight, aC * (oL / aL), 0.45 * (1.0 - smoothstep(0.35 * aS, 0.75 * aS, outgoingLight.r >= outgoingLight.b ? oS : 0.0))); }';
// Ağzın içi, o noktadaki tenin (parlaklığı sınırlanmış) aydınlığının bir kesridir: kesir derinlikle söner (vIn.y), ağız açıldıkça büyür (uOpen).
// Işık hesabından sonra uygulanır: güçlü ışıkta ten sınırlanırken ağız içi sınırlanmıyor, açık ağzın damağı ten kadar parlak pembe kalıyordu; loş odada ise aralık simsiyahtı.
const IN_MOUTH = ' { float inS = smoothstep(0.03, 0.30, vIn.x); if (inS > 0.0) { float inK = 0.20 + (0.20 + 0.36 * uOpen) * vIn.y * vIn.y * vIn.y; outgoingLight = mix(outgoingLight, vec3(1.0, 0.24, 0.21) * (dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) * inK + 0.026 * (0.5 + 0.5 * vIn.y)), inS); /* küçük taban: ten gölgede kalınca (gece, loş oda) aralık simsiyah bir yarık olmaz, koyu kırmızı okunur */ } }';
export const LID_N = 2.4, LID_P = 0.62;
/** Göz kapağı eğrisi (JS ve GLSL aynı): X ∈ [−1, 1] (−: buruna yakın köşe), h: açıklık, sk: tepe kayması, cant: köşe eğimi. */
export const lidCurve = (X, h, sk, cant) => { const q = Math.min(1, Math.abs(X + sk * (1 - X * X))); return cant * X + h * Math.pow(Math.max(0, 1 - Math.pow(q, LID_N)), LID_P); };
const LID = /* glsl */ `float lidCurve(float X, float h, float sk, float cant) { float q = min(1.0, abs(X + sk * (1.0 - X * X))); return cant * X + h * pow(max(0.0, 1.0 - pow(q, ${LID_N.toFixed(3)})), ${LID_P.toFixed(3)}); }`;

/**
 * Ten rengi → malzemenin yansıtması. Çok açık ten güneşte kireç gibi, çok koyu ten gölgede simsiyah görünmesin: iki uç içeri çekilir,
 * açık tende renk doygunluğu artar (gerçek tende en açık yansıtma da 0,6'yı geçmez). Orta tonlar değişmez.
 */
export function skinTone(c) {
  const k = new THREE.Color(c), L = 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b, hi = Math.max(0, L - 0.52); if (L < 1e-4) return k;
  const T = L < 0.09 ? 0.09 * (L / 0.09) ** 0.8 : Math.min(L, 0.52) + hi * 0.22, e = 1 + 0.75 * Math.min(1, hi / 0.24); return k.setRGB(...[k.r, k.g, k.b].map((v) => Math.min(1, T * (v / L) ** e)));
}
/** Yüz ve boyun teni. U: yüzün ortak sayıları (head.js doldurur). */
export function skinHeadMaterial(U, pose = null) {
  return hook(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.56, metalness: 0, envMapIntensity: 0.7, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor /* alfa üstüne bindirilir: dolu arka planda 1 kalır, saydam arka planda örtülen yer dolar (eskiden hedefin alfası korunuyordu: saydam filmde yüz görünmüyordu) */ }), {
    key: 'head', pose, uniforms: U, end: SKIN_FILL + IN_MOUTH,
    vPars: 'attribute vec3 aRest; attribute vec2 aIn; varying vec3 vR, vH; varying vec2 vIn;', vMain: 'vR = aRest; vH = transformed; vIn = aIn;',
    pars: /* glsl */ `varying vec3 vR, vH; varying vec2 vIn;
      uniform float uNightK; uniform vec3 uSkin, uLip, uBrowC, uHairC, uEyeC; uniform vec4 uLid[2], uFace, uMouthP, uBrow, uBrow2, uMarks, uExp; uniform float uHairline[8], uScalp, uCrown, uHH, uLashK, uMakeup, uStubble, uOpen; uniform vec3 uCheek, uNose;
      ${LID}
      float pWr; float pLine; float pBrowA; float pLipA; float pHairA; float pLidA; float pWet; float pCrease;
      float hairEdge(vec3 p) { float a = atan(abs(p.x), p.z + 0.05) * 2.2281692; int i = int(clamp(floor(a), 0.0, 6.0)); float t = a - float(i); t = t * t * (3.0 - 2.0 * t); float h0 = uHairline[i], h1 = uHairline[i + 1]; return p.y - mix(h0, h1, t); }`,
    color: /* glsl */ `
      vec3 R = vR; float ax = abs(R.x), front = smoothstep(0.02, 0.14, R.z), sd = R.x > 0.0 ? 1.0 : -1.0;
      pWr = 0.0; pLine = 0.0; pBrowA = 0.0; pLipA = 0.0; pLidA = 0.0; pWet = 0.0; pCrease = 0.0;
      vec3 C = uSkin;
      // Lekelenme ve kan rengi: yanak, burun ucu, kulak ve göz kapağı daha sıcak; alın ve çene daha soluk.
      float mot = pF(R * 9.0) - 0.5; C *= 1.0 + 0.09 * mot; 
      vec3 blood = C * vec3(1.1, 0.66, 0.6);
      float ck = exp(-pow(length((R - vec3(sd * uCheek.x, uCheek.y, 0.27)) * vec3(1.0, 1.25, 0.6)) / 0.125, 2.0)), ns = exp(-pow(length((R - vec3(0.0, uFace.w, 0.44)) * vec3(1.0, 1.0, 0.8)) / 0.075, 2.0));
      C = mix(C, blood, clamp(uCheek.z * ck + 0.42 * ns, 0.0, 0.85));
      // Çil ve benler
      if (uMarks.x > 0.0) { vec3 q = R * 46.0, i = floor(q); vec3 o = vec3(pH(i), pH(i + 7.1), pH(i + 3.7)); float d = length(fract(q) - 0.25 - 0.5 * o), k = smoothstep(0.24, 0.1, d) * step(0.42, pH(i + 1.9)) * exp(-pow(length((R - vec3(0.0, uCheek.y + 0.02, 0.35)) * vec3(0.62, 1.35, 0.6)) / 0.125, 2.0)); C = mix(C, C * vec3(0.66, 0.44, 0.32), k * uMarks.x); }
      // Göz: kapak, kirpik çizgisi, kıvrım. Göz açıklığı burada kesilir; altındaki göz küresi görünür.
      vec3 E = vec3(uFace.x, uFace.y, 0.0); vec2 e2 = vec2((abs(vH.x) - E.x), vH.y - E.y);
      vec4 Ld = sd > 0.0 ? uLid[0] : uLid[1]; float X = e2.x / uFace.z, coverage = 1.0;
      float sock = exp(-pow(length(e2 * vec2(0.8, 1.15) - vec2(0.0, -0.012)) / 0.092, 2.0)) * front;
      sock *= mix(0.40, 1.0, smoothstep(-0.050, -0.005, e2.y)); /* göz altı: çukurun gölgesi kapağın üstünde kalır; altta serin ışıkta mor-gri halka oluyordu */ C = mix(C, C * vec3(0.90, 0.70, 0.64), sock * (0.42 - 0.20 * uMarks.y + uMakeup * 0.25));
      float bag = exp(-pow((e2.y + 0.062) / 0.014, 2.0)) * smoothstep(1.2, 0.3, abs(X)) * front; C *= 1.0 - bag * (0.05 + 0.03 * uMarks.y);
      if (abs(X) < 1.32 && vH.z > 0.12) {
        float Xc = clamp(X, -1.0, 1.0), yU = lidCurve(Xc, Ld.x, Ld.z, Ld.w), yL = lidCurve(Xc, -Ld.y, -Ld.z, Ld.w), open = min(yU - e2.y, e2.y - yL), aa = max(fwidth(e2.y), 1e-5) * 1.1;
        float inside = abs(X) < 1.0 && yU > yL + 0.0012 ? smoothstep(-0.5 * aa, 0.5 * aa, open) : 0.0;
        coverage = 1.0 - inside;
        float over = e2.y - yU, side = smoothstep(1.3, 0.98, abs(X)), th = mix(0.0035, 0.0085, smoothstep(-0.9, 0.7, X)) * uLashK;
        pLine = side * smoothstep(th + 0.0035, th * 0.35, over) * step(-0.004, over) * smoothstep(-1.08, -0.7, X);
        float wing = X > 0.86 ? smoothstep(0.0065 * uLashK, 0.0, abs(e2.y - (yU + (X - 0.86) * 0.028))) * smoothstep(1.3, 1.0, X) : 0.0; pLine = max(pLine, wing * 0.75);
        float low = yL - e2.y; pLine = max(pLine, 0.34 * uLashK * side * smoothstep(0.004, 0.0006, low) * step(-0.002, low) * smoothstep(-0.5, 0.75, X));
        float rim = side * smoothstep(0.0075, 0.001, low) * step(-0.002, low); C = mix(C, blood * 1.06, rim * 0.6); pWet = side * smoothstep(0.0050, 0.0008, low) * step(-0.001, low) * smoothstep(-1.0, -0.7, X) * smoothstep(1.0, 0.6, X); /* alt kapağın ıslak kenarı (gözyaşı çizgisi): dar, parlak bir şerit */
        pLidA = side * step(0.0, over) * smoothstep(0.03, 0.0, over); C = mix(C, C * vec3(0.93, 0.8, 0.78), pLidA * (0.4 + uMakeup));
        float yC = lidCurve(Xc, max(Ld.x, 0.012) * 0.72 + 0.034, Ld.z * 0.6, Ld.w * 0.8) - 0.004; // kapak kıvrımı
        pCrease = side * exp(-pow((e2.y - yC) / 0.0052, 2.0)) * smoothstep(-1.15, -0.6, X); C *= 1.0 - 0.36 * pCrease;
        float tear = exp(-pow(length(vec2((X + 0.98) * uFace.z, e2.y - yL * 0.5)) / 0.011, 2.0)); C = mix(C, blood * vec3(1.05, 0.8, 0.78), tear * 0.8);
      }
      // Kaş: kıl kıl boyanır; ten nereye giderse kaş da oraya gider (duruş koordinatı).
      { float t = (ax - uBrow.x) / uBrow2.x, yb = uBrow.y + uBrow.z * sin(3.1416 * min(1.0, t * 0.8)) - uBrow2.y * t * t * t, hw = uBrow.w * mix(1.0, 0.34, smoothstep(0.35, 1.0, t)) * smoothstep(-0.07, 0.1, t);
        float ang = mix(1.25, 0.12, smoothstep(-0.02, 0.5, t)), dy = R.y - yb; vec2 st = vec2(cos(ang) * ax + sin(ang) * dy, -sin(ang) * ax + cos(ang) * dy);
        float hairs = pN(vec3(st.x * 34.0, st.y * 330.0, 2.0 + sd)), edge = smoothstep(1.12, 0.35, abs(dy) / max(hw, 1e-4) + 0.3 * (hairs - 0.5));
        // Tek tek kıllar: akış yönünde uzanan, ucu incelen iki kat çizgi; kenarda kıllar seyrelir ve kısalır, altında hafif bir gölge kalır. Kıl pikselden inceyse kaş dolu boyanır.
        float bth = 1.25 - 2.26 * clamp(t, 0.0, 0.5), bI = (cos(bth) - 0.3153) / 2.26 + 0.1197 * max(t - 0.5, 0.0) + 0.949 * min(t, 0.0), bJ = (0.949 - sin(bth)) / 2.26 + 0.9928 * max(t - 0.5, 0.0) + 0.3153 * min(t, 0.0); vec2 bs = vec2(uBrow2.x * bJ + dy * sin(bth), dy * cos(bth) - uBrow2.x * bI); // kılın boyunca ve enine yer: yön alanı kaş boyunca toplanır (iç uçta dik, kuyrukta yatık), çizgiler bükülmez
        float bCov = 0.0, bPx = 1.0; if (front * edge > 0.002 && t > -0.07 && t < 1.07) for (int L2 = 0; L2 < 2; L2++) { float o = float(L2), bv = bs.y * (300.0 - 70.0 * o) + 0.5 * o + 1.2 * pN(vec3(bs.x * 20.0, bs.y * 60.0, 5.0 + sd + 3.0 * o)), bid = floor(bv), bh = fract(sin((bid + 17.0 * sd + 41.0 * o) * 127.1) * 43758.5453), bu = fract(bs.x * (19.0 + 5.0 * o) + bh * 7.0);
          float bw = mix(0.24, 0.40, bh) * smoothstep(0.0, 0.22, bu) * smoothstep(1.0, 0.50, bu) * smoothstep(0.04 + 0.45 * bh, 0.22 + 0.45 * bh, edge); bPx = max(fwidth(bv), 1e-4); bCov = max(bCov, clamp((bw - abs(fract(bv) - 0.5)) / bPx + 0.5, 0.0, 1.0) * clamp(2.0 * bw / bPx, 0.0, 1.0)); }
        pBrowA = front * step(0.0, t + 0.06) * smoothstep(1.06, 0.9, t) * mix(max(bCov, 0.66 * edge * edge), edge * mix(0.85, 1.0, hairs), smoothstep(0.35, 0.80, bPx)) * uBrow2.z; }
      // Dudaklar: üst dudağın yayı, alt dudağın dolgunluğu, köşelere doğru incelme.
      { float mx = R.x / uMouthP.x, m2 = min(1.0, mx * mx), ym = uMouthP.y + 0.010 * m2, cup = (0.72 + 0.28 * cos(min(1.0, abs(mx) * 1.0) * 3.1416 * 1.55 - 1.05)) * pow(1.0 - m2, 0.55), yT = ym + uMouthP.z * cup, yB = ym - uMouthP.w * pow(1.0 - pow(min(1.0, abs(mx)), 2.7), 0.80), /* alt dudak ortada geniş ve dolgun: sivri bir üçgen değil */ aa = max(fwidth(R.y), 0.0008) + 0.0025;
        pLipA = front * step(abs(mx), 1.0) * smoothstep(-aa, aa, yT - R.y) * smoothstep(-aa, aa, R.y - yB);
        float ridges = pN(vec3(R.x * 190.0, R.y * 22.0, 4.0)); vec3 lip = uLip * (0.9 + 0.2 * ridges) * mix(0.95, 1.04, smoothstep(yT, yB, R.y)); /* üst dudak zaten aşağı bakar ve gölgede kalır: boyası da koyu olunca koyu tenli çocukta bant gibi okunuyordu */
        C = mix(C, lip, pLipA * 0.92);
        float seam = front * smoothstep(1.04, 0.90, abs(mx)) * exp(-pow((R.y - ym) / 0.0035, 2.0)); /* çizgi köşede söner: dudağın dışına kıl gibi bir çatlak uzamaz */ C *= 1.0 - 0.5 * seam;
        float cr = exp(-pow(length(vec2((ax - uMouthP.x) * 1.0, R.y - ym - 0.008)) / 0.013, 2.0)) * front; C *= 1.0 - 0.28 * cr; }
      // Burun delikleri ve gölgeleri
      { vec3 d = (R - vec3(sd * uNose.x, uNose.y, uNose.z)) * vec3(1.0, 1.25, 0.72); float n = exp(-pow(length(d) / 0.0135, 4.0)); /* deliğin oyulduğu yerde, üç boyutta: önden burnun ucuna leke düşmez */ C = mix(C, C * vec3(0.24, 0.12, 0.1), n * (0.7 - 0.45 * uMarks.w)); }
      // Yaş: ağız kenarı, göz kenarı ve alın çizgileri
      if (uMarks.y > 0.0) { float nl = abs(ax - (0.062 + 0.095 * smoothstep(-0.13, -0.32, R.y))), a = exp(-pow(nl / 0.013, 2.0)) * smoothstep(-0.36, -0.29, R.y) * smoothstep(-0.13, -0.17, R.y); 
        float cf = pow(0.5 + 0.5 * sin(atan(e2.y, e2.x - 0.05) * 13.0 + 1.5 * pN(R * 14.0)), 2.0) * exp(-pow((length(e2 - vec2(0.135, 0.0)) - 0.0) / 0.036, 2.0)), fw = pow(0.5 + 0.5 * sin((R.y + 0.016 * cos(R.x * 9.0) + 0.030 * (pN(vec3(R.x * 7.0, R.y * 5.0, 2.0)) - 0.5)) * 125.0), 1.6) * smoothstep(0.13, 0.19, R.y) * smoothstep(0.31, 0.22, R.y) * smoothstep(0.24, 0.06, ax) * smoothstep(0.25, 0.65, pN(vec3(R.x * 9.0, R.y * 26.0, 7.0))); float ub = exp(-pow((e2.y + 0.074 + 0.03 * X * X) / 0.010, 2.0)) * smoothstep(1.15, 0.4, abs(X)), nk = pow(0.5 + 0.5 * sin(R.y * 66.0 + 5.0 * pN(R * 5.0)), 2.0) * smoothstep(0.3, 0.7, pN(R * vec3(7.0, 16.0, 7.0))) * smoothstep(-0.46, -0.56, R.y), fine = pN(vec3(R.x * 34.0, R.y * 88.0, R.z * 34.0)) * smoothstep(0.05, 0.14, ax) * smoothstep(0.02, -0.08, R.y) * smoothstep(-0.44, -0.36, R.y);
        pWr = uMarks.y * (front * (0.70 * a + 0.55 * cf + 0.50 * fw + 0.45 * ub) + 0.45 * nk + 0.14 * fine);
        float sp = smoothstep(0.76, 0.88, pN(R * 27.0 + 4.0)) * smoothstep(-0.28, -0.05, R.y) * smoothstep(0.12, 0.22, ax + 0.4 * max(0.0, R.y)); C = mix(C, C * vec3(0.78, 0.66, 0.56), 0.30 * uMarks.y * sp); // yaşlılık lekesi
        C *= 1.0 - uMarks.y * (front * (0.05 * a + 0.04 * cf + 0.03 * fw) + 0.03 * nk); }
      // İfade çizgileri: çatık kaş arası, kalkık kaşın alın çizgileri, kırışan burun sırtı, gülerken burundan ağza inen oluk. Çocukta silik, yaşlıda derin.
      { float ek = mix(1.0, 0.15, uMarks.w) + 0.35 * uMarks.y, L = 0.0; /* çocuğun alnı kırışmaz: 4K'da kalkan kaşın üstünde üç çizgi yaşlı gösteriyordu */
        if (uExp.x > 0.02) L += uExp.x * 0.85 * exp(-pow((ax - 0.022 - 0.10 * max(0.0, R.y - uBrow.y)) / 0.0062, 2.0)) * smoothstep(uBrow.y - 0.055, uBrow.y - 0.015, R.y) * smoothstep(uBrow.y + 0.070, uBrow.y + 0.020, R.y);
        if (uExp.y > 0.02) { float u = (R.y - uBrow.y - 0.052 + 0.10 * ax * ax) / 0.034, q = fract(u) - 0.5; L += uExp.y * 0.60 * exp(-q * q * 90.0) * step(0.0, u) * step(u, 3.0) * smoothstep(0.20, 0.10, ax); }
        if (uExp.z > 0.02) { float u = (R.y + 0.55 * ax - uFace.y - 0.022) / 0.019, q = fract(u) - 0.5; L += uExp.z * 0.75 * exp(-q * q * 60.0) * step(-2.0, u) * step(u, 1.0) /* sınır, çizginin sıfır olduğu yerde: yarım kalan çizginin sert kenarı 4K'da noktalı açık bir V çiziyordu */ * smoothstep(0.052, 0.030, ax); }
        if (uExp.w > 0.02) L += uExp.w * 0.42 * (1.0 + 2.0 * uMarks.w) * (1.0 - 0.7 * uMarks.y) * exp(-pow((ax - (uMouthP.x * 0.62 + 0.42 * max(0.0, uFace.w - R.y))) / 0.012, 2.0)) * smoothstep(uFace.w + 0.005, uFace.w - 0.035, R.y) * smoothstep(uMouthP.y - 0.005, uMouthP.y + 0.045, R.y);
        L *= front * ek; pWr += L; C *= 1.0 - 0.15 * L; }
      // Sakal gölgesi
      if (uStubble > 0.0) { float b = smoothstep(-0.14, -0.27, R.y + 0.32 * max(0.0, ax - 0.2)) * smoothstep(-0.07, 0.06, R.z) * smoothstep(-0.62, -0.5, R.y), mu = exp(-pow((R.y - uMouthP.y - 0.05) / 0.024, 2.0)) * smoothstep(0.13, 0.09, ax) * front; C = mix(C, C * mix(vec3(0.42), uHairC * 2.0, 0.3), clamp(max(b, mu) * uStubble * (0.55 + 0.45 * pN(R * 260.0)), 0.0, 1.0) * (1.0 - pLipA)); }
      // Saç dibi: seyrek saçın altından ten değil saç rengi görünür.
      pHairA = uScalp * smoothstep(-0.012, 0.03, hairEdge(R) + 0.014 * (pN(vec3(R.x * 60.0, R.y * 14.0, R.z * 60.0)) - 0.5)) * step(-0.29, R.y) * (1.0 - smoothstep(uCrown - 0.05, uCrown + 0.05, R.y + 0.03 * pN(R * 40.0))); { vec3 hC = uHairC * (0.5 + 0.5 * pN(vec3(R.x * 150.0, R.y * 40.0, R.z * 150.0))); C = mix(C, mix(C * 0.62, hC, smoothstep(0.35, 0.95, pHairA)), pHairA); } /* saç çizgisinin kenarı kök gölgesidir (ten koyulaşır), içeri doğru saç rengine döner: açık saçta alında soluk bir leke kalmaz; tek tek teller geometridedir */
      C = mix(C, uBrowC * (0.75 + 0.5 * pN(R * 160.0)), pBrowA); C = mix(C, vec3(0.012, 0.008, 0.008), pLine);
      /* ağız içinin rengi ve karanlığı ışıklandırmadan sonra verilir (aşağıda, IN_MOUTH) */ /* dudağın iç yüzü hemen ağız içi rengine döner: geniş açılan küçük ağzın köşesinde ten rengi bir üçgen kalıyordu */ /* dudağın iç yüzü derinde ağız boşluğunun rengine varır: kapkara kalınca köşede siyah bir diş gibi duruyordu */
      diffuseColor.rgb = C; diffuseColor.a = coverage; if (coverage < 0.02) discard;`,
    rough: 'roughnessFactor = mix(roughnessFactor, 0.36, pLipA * 0.85); roughnessFactor = mix(roughnessFactor, 0.12, 0.8 * pWet); roughnessFactor += 0.07 * (pN(vR * 70.0) - 0.5) - 0.07 * ns + 0.25 * pHairA + 0.2 * pBrowA; if (vIn.x > 0.1) roughnessFactor = 0.6;',
    normal: /* glsl */ `{ float far = clamp(1.0 - 22.0 * length(fwidth(vR)), 0.0, 1.0), h = 0.0005 * (pN(vR * 95.0) + 0.6 * pN(vR * 190.0)) * far - 0.0045 * pCrease - 0.0042 * pWr + 0.0015 * pBrowA + 0.0016 * pLipA * (1.0 - smoothstep(0.03, 0.30, vIn.x)) * pN(vec3(vR.x * 190.0, vR.y * 22.0, 4.0)) + 0.002 * pLine; normal = pBump(-vViewPosition, normal, h * vWu); }`,
    direct: SKIN_LIGHT, ao: 'mix(mix(1.0, mix(vIn.y, 1.0, 0.9 * max(uOpen, uExp.w) * smoothstep(uMouthP.y - 0.005, uMouthP.y + 0.02, vR.y) * smoothstep(uNose.y + 0.05, uNose.y + 0.01, vR.y) * smoothstep(uMouthP.x * 1.6, uMouthP.x * 0.9, abs(vR.x)) * step(0.1, vR.z)), 0.85), 1.0, smoothstep(0.03, 0.30, vIn.x))', /* üst dudağın üstündeki pişmiş gölge (burun altı, kapalı dudak) dinlenen yüz içindir: ağız açılıp dudak kalkınca orada bıyık gibi koyu bir bant olarak kalıyordu, açıklık ve gülüşle söner */ // ağzın içi: ışık açıklıktan girer, derinlikle söner (vIn.y iç yüzde derinliktir); kapalı ağza güneş girmez
  });
}
/** Gövde, kol ve kulak teni (boyasız). uSkin ortak; knuckle: parmak boğumları ve uçları daha sıcak. */
export function skinBodyMaterial(U, pose = null) {
  return hook(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0, envMapIntensity: 0.65 }), {
    key: 'skin', pose, uniforms: { uSkin: U.uSkin, uHH: U.uHH, uNightK: U.uNightK ?? { value: 0 } }, end: SKIN_FILL,
    vPars: 'attribute vec3 aRest; attribute vec2 aIn; varying vec3 vR; varying vec2 vIn;', vMain: 'vR = aRest; vIn = aIn;',
    pars: 'varying vec3 vR; varying vec2 vIn; uniform vec3 uSkin; uniform float uHH, uNightK;',
    color: 'vec3 C = uSkin * (1.0 + 0.09 * (pF(vR * 30.0) - 0.5)); C = mix(C, C * vec3(1.08, 0.7, 0.64), clamp(vIn.x, 0.0, 1.0) * 0.6); if (vIn.x > 1.0) C = mix(C, uSkin * vec3(1.12, 0.86, 0.84), clamp(vIn.x - 1.0, 0.0, 1.0)); diffuseColor.rgb = C;',
    rough: 'if (vIn.x > 1.0) roughnessFactor = mix(roughnessFactor, 0.32, clamp(vIn.x - 1.0, 0.0, 1.0));',
    normal: '{ float far = clamp(1.0 - 9.0 * length(fwidth(vR)) / uHH, 0.0, 1.0); normal = pBump(-vViewPosition, normal, 0.0005 * uHH * vWu * far * pN(vR * 70.0 / uHH)); }',
    direct: SKIN_LIGHT, ao: 'mix(1.0, vIn.y, 0.8)',
  });
}

/** Göz küresi: iris, gözbebeği, akı; kapağın düşürdüğü gölge göz kapağı eğrisinden hesaplanır. */
export function eyeMaterial(U) {
  return hook(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, metalness: 0, envMapIntensity: 0.05 }), {
    key: 'eye', uniforms: U, hem: '0.9, 1.05',
    vPars: 'attribute vec3 aN; attribute float aSide; varying vec3 vN2, vH; varying float vSd;', vMain: 'vN2 = aN; vH = position; vSd = aSide;',
    pars: `varying vec3 vN2, vH; varying float vSd; uniform vec4 uLid[2], uFace; uniform vec3 uGaze[2], uEyeC; uniform vec2 uIris; ${LID} float pAOe;`,
    color: /* glsl */ `
      vec3 n = normalize(vN2), g = vSd > 0.0 ? uGaze[0] : uGaze[1]; vec3 sx = normalize(cross(vec3(0, 1, 0), g)), sy = cross(g, sx); vec2 q = vec2(dot(n, sx), dot(n, sy)); float r = length(q) + step(dot(n, g), 0.0), a = atan(q.y, q.x), ri = uIris.x, pu = uIris.y * ri;
      vec3 white = vec3(0.80, 0.765, 0.735) * (1.0 - 0.10 * smoothstep(0.45, 0.95, r)); float vein = smoothstep(0.62, 0.9, pN(vec3(a * 5.0, r * 9.0, 3.0 + vSd))) * smoothstep(0.55, 0.95, r); white = mix(white, vec3(0.72, 0.4, 0.36), 0.22 * vein + 0.16 * smoothstep(0.6, 1.0, r));
      float t = clamp((r - pu) / max(ri - pu, 1e-3), 0.0, 1.0), fib = 0.55 * pN(vec3(cos(a) * 15.0, sin(a) * 15.0, r * 5.0)) + 0.45 * pN(vec3(cos(a) * 38.0, sin(a) * 38.0, r * 8.0));
      vec3 eC = mix(uEyeC, vec3(dot(uEyeC, vec3(0.3, 0.5, 0.2))), 0.3) * 0.85, iris = eC * (0.62 + 0.95 * fib) * mix(0.72, 1.25, smoothstep(0.0, 0.5, t)); iris = mix(iris, eC * vec3(1.7, 1.35, 0.8) + 0.02, 0.45 * exp(-pow((t - 0.12) / 0.16, 2.0)));
      iris *= 1.0 + 0.85 * smoothstep(0.25, -0.75, q.y / ri);                       // ışık üstten girer, irisin alt yarısı aydınlanır
      iris *= mix(1.0, 0.2, smoothstep(0.7, 1.0, r / ri)); float aa = fwidth(r) + 0.012;
      vec3 C = mix(iris, white, smoothstep(ri - aa, ri + aa * 1.6, r)); C = mix(vec3(0.006), C, smoothstep(pu - aa, pu + aa, r));
      vec4 Ld = vSd > 0.0 ? uLid[0] : uLid[1]; vec2 e2 = vec2(abs(vH.x) - uFace.x, vH.y - uFace.y); float X = clamp(e2.x / uFace.z, -1.0, 1.0), yU = lidCurve(X, Ld.x, Ld.z, Ld.w), yL = lidCurve(X, -Ld.y, -Ld.z, Ld.w);
      float dist = smoothstep(0.05, 0.2, fwidth(r)); C *= 1.0 - 0.22 * dist * smoothstep(ri - 0.02, ri + 0.1, r); pAOe = mix(0.48, 1.0, smoothstep(-0.002, 0.024, yU - e2.y)) * mix(0.72, 1.0, smoothstep(0.0, 0.014, e2.y - yL)) * mix(0.6, 1.0, smoothstep(1.02, 0.7, abs(X)));
      diffuseColor.rgb = C * pAOe;`,
    direct: 'vec3 irr = clamp((ndl + 0.35) / 1.55, 0.0, 1.0) * L.color; r.directDiffuse += irr * BRDF_Lambert(m.diffuseContribution);', // parlama glintMaterial'da
    ao: 'pAOe', end: 'outgoingLight -= totalSpecular * 0.85;', // gökyüzü göz bebeğini ağartmasın
  });
}
/** Gözün ıslak parıltısı: ışık ne olursa olsun gözde bir pencere yansır (gözler ölü bakmaz). Işıksız malzeme: dünyanın pozlama payını alır. */
export function glintMaterial(U) {
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aN; attribute float aSide; varying vec3 vVN; varying float vSd; varying vec3 vN2; varying vec2 vGz; uniform vec3 uGaze[2];').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVN = normalize(normalMatrix * aN); vN2 = aN; vSd = aSide; vGz = normalize(normalMatrix * (aSide > 0.0 ? uGaze[0] : uGaze[1])).xy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vVN, vN2; varying float vSd; varying vec2 vGz; uniform vec3 uGaze[2]; uniform vec2 uIris; uniform float uGlint;')
      .replace('#include <map_fragment>', `vec3 vg = normalize(vVN), g = vSd > 0.0 ? uGaze[0] : uGaze[1]; float ri = length(vN2 - g);
        vec2 p = vg.xy - 0.72 * vGz; float k1 = smoothstep(0.105, 0.075, length((p - vec2(-0.2, 0.25)) * vec2(1.0, 0.86))), k2 = 0.3 * smoothstep(0.06, 0.03, length(p - vec2(0.17, -0.2)));
        diffuseColor.rgb = vec3(1.0, 0.98, 0.95) * uGlint; diffuseColor.a = (0.92 * k1 + k2) * step(0.1, vg.z) * mix(1.0, 0.7, smoothstep(0.08, 0.26, length(fwidth(vVN)))); // uzakta sönükleşir: gözler cam gibi parlamaz`);
  };
  m.customProgramCacheKey = () => 'person-glint';
  return m;
}

/** Diş, dil ve ağız içi. */
export const teethMaterial = () => hook(new THREE.MeshStandardMaterial({ color: '#cfc5b5', roughness: 0.36, envMapIntensity: 0.4, side: THREE.DoubleSide }), {
  key: 'teeth', vPars: 'attribute vec2 aT; varying vec2 vT;', vMain: 'vT = aT;', pars: 'varying vec2 vT;',
  color: 'float gp = abs(fract(vT.x) - 0.5) * 2.0; diffuseColor.rgb = vT.y < 0.0 ? vec3(0.42, 0.11, 0.11) * -vT.y : diffuseColor.rgb * mix(1.0, 0.66, smoothstep(0.78, 1.0, gp)) * vT.y;',
  direct: 'r.directDiffuse += L.color * 0.30 * (0.5 + 0.5 * saturate(ndl)) * BRDF_Lambert(m.diffuseContribution);', // dudağın gölgesi: güneş dişe tam vurmaz
  end: ' if (vT.y > 0.0) { float tl = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)); outgoingLight = mix(outgoingLight, tl * vec3(1.12, 1.01, 0.84) * 1.12, 0.65); }', // diş dudağın gölgesinde yalnız gök ışığını alır: mavi gölgeli setlerde gri-mavi bir bant oluyordu. Fildişi tonu ışığın renginden bağımsız korunur.
});
// Dil: ıslak ve parlak; ucu ağız açıklığından giren ışıkla aydınlanır, köküne doğru söner. userData.open: ağız açıklığı (0–1), her karede yazılır.
export const tongueMaterial = () => { const u = { uOpen: { value: 0 } }, m = hook(new THREE.MeshStandardMaterial({ color: '#b4525c', roughness: 0.30, envMapIntensity: 0.30 }), { key: 'tongue', uniforms: u, vPars: 'varying float vTz;', vMain: 'vTz = position.z;', pars: 'varying float vTz; uniform float uOpen;',
  color: 'float tDeep = exp(-(1.0 - vTz) * 1.25) * (0.30 + 0.70 * uOpen); diffuseColor.rgb *= mix(0.16, 1.0, tDeep);',
  direct: 'float tk = exp(-(1.0 - vTz) * 1.25) * uOpen; r.directDiffuse += L.color * (0.06 + 0.24 * tk) * (0.5 + 0.5 * saturate(ndl)) * BRDF_Lambert(m.diffuseContribution); r.directSpecular += L.color * 0.10 * tk * pow(saturate(dot(N, normalize(L.direction + V))), 48.0);' }); m.userData.open = u.uOpen; return m; };
export const cavityMaterial = (pose = null) => hook(new THREE.MeshStandardMaterial({ color: '#2e0a0c', roughness: 0.8, envMapIntensity: 0.03, side: THREE.BackSide }), { key: 'cavity', pose, direct: 'r.directDiffuse += L.color * 0.05 * BRDF_Lambert(m.diffuseContribution);' }); /* ağız artık kapalı bir kese: boşluk yalnız kesenin aralıklarından görünür, oradan kırmızı çizgi olarak parlamasın diye kesenin dibinden koyu değil */

/** Saç ve kirpik: tel boyunca yön (aTan) ile iki kademeli parlama; renk telden tele değişir. */
// Saç şeridinin lifleri: her biri kendi eninde, kendi boyunda biter (şeridin ucu dikdörtgen kalmaz), boyunca hafifçe gezinir. gFc: lifin enindeki yer, gFk: lif görünürlüğü, fTone: lifin tonu.
const FIBRE = /* glsl */ `gFc = 0.0; gFk = 0.0; float fTone = 1.0;
      { float nf = abs(vF.z); if (nf > 0.5) { // lifler: her biri kendi eninde, kendi boyunda biter (şeridin ucu dikdörtgen kalmaz), boyunca hafifçe gezinir
        float f = (vF.x * 0.5 + 0.5) * nf, px = max(fwidth(f), 1e-4), far = smoothstep(0.30, 0.70, px); // lif pikselden inceyse kart dolu çizilir: orta ve uzak çekim eskisi gibidir, kaynamaz, lif hesabı da yapılmaz
        if (far < 1.0) { float id = min(floor(f), nf - 1.0), c = f - id - 0.5, h1 = hF(id * 3.1 + vS.z * 91.7), h2 = hF(id * 7.3 + vS.z * 37.3 + 5.0);
          c += 0.13 * sin(vF.y * (7.0 + 12.0 * h2) + 6.2832 * h1); float end = mix(0.70, 1.02, h2), st = vF.z < 0.0 ? 0.30 * h1 : -1.0;
          float w = mix(0.24, 0.36, h1) * smoothstep(end, end - 0.30, vF.y) * smoothstep(st, st + 0.08, vF.y);
          float a = mix(clamp((w - abs(c)) / px + 0.5, 0.0, 1.0) * clamp(2.0 * w / px, 0.0, 1.0), 1.0, far); 
#ifndef HAIR_EQ
          if (a < 0.02) discard; diffuseColor.a = a;
#endif
          gFk = 1.0 - far; gFc = clamp(c / max(w, 0.05), -1.0, 1.0) * gFk; fTone = mix(1.0, (0.84 + 0.32 * h1) * (1.0 - 0.22 * gFc * gFc), gFk); }
      } }`;

export function hairMaterial(color, { tip = null, gloss = 1, key = 'hair', side = THREE.DoubleSide, pose = null } = {}) {
  const c = col(color), t = col(tip ?? color); if (!tip) { const h = t.getHSL({}); t.lerp(col('#c79a62'), 0.14 * Math.min(1, h.s * 2.5)).multiplyScalar(1.18); } // kır saç sararmaz
  // Saç şeridi bir lif kartıdır: şeridin eni boyunca ince teller çizilir, araları ve uçları saydamdır. Saydamlık MSAA örneklerine dağıtılır (alphaToCoverage): sıralama gerekmez, derinlik yazılır, gürültü yoktur.
  // Renk olduğu gibi yazılır, alfa üstüne bindirilir (ten ile aynı karışım).
  const card = key === 'hair' ? { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor /* alfa üstüne bindirilir: dolu arka planda 1 kalır, saydam arka planda örtülen yer dolar (eskiden hedefin alfası korunuyordu: saydam filmde yüz görünmüyordu) */ } : {};
  const vPars = 'attribute vec3 aTan; attribute vec4 aS; attribute vec3 aF; varying vec3 vTan; varying vec4 vS; varying vec3 vF;' + (key === 'hair' ? ' invariant gl_Position;' : ''), vMain = 'vTan = normalize(normalMatrix * aTan); vS = aS; vF = aF;', pars = 'varying vec3 vTan; varying vec4 vS; varying vec3 vF; uniform vec3 uC, uT; uniform float uGl; vec3 gTan; float gSt, gFc, gFk; float hF(float x) { return fract(sin(x * 127.1) * 43758.5453); }';
  const main = hook(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, metalness: 0, envMapIntensity: 0.55, side, ...card }), {
    key, pose, uniforms: { uC: { value: c }, uT: { value: t }, uGl: { value: gloss } }, vPars, vMain, pars,
    color: /* glsl */ `${FIBRE}
      gTan = normalize(vTan); float fine = pN(vec3(vS.x * 17.0 + vS.z * 71.0, vS.y * 2.2, vS.z * 13.0)), mid = pN(vec3(vS.x * 5.0 + vS.z * 31.0, vS.y * 1.3, 4.0)); float fib = pN(vec3(vS.x * 53.0 + vS.z * 197.0, vS.y * 0.9, vS.z * 41.0)), pale0 = smoothstep(0.3, 0.7, dot(uC, vec3(0.3, 0.6, 0.1))); gSt = 0.45 * fine + 0.30 * mid + 0.25 * fib; /* şeridin içinde ince teller: açık (sarı, kır) saçta geniş şerit düz plastik bir levha gibi durmaz */
      diffuseColor.rgb = mix(uC, uT, clamp(smoothstep(0.35, 1.0, vS.y) * 0.75 + 0.35 * (vS.z - 0.5), 0.0, 1.0)) * (0.66 - 0.10 * pale0 + (0.78 + 0.30 * pale0) * gSt) * (0.92 + 0.16 * vS.z + 0.22 * pale0 * (vS.z - 0.5)) * mix(0.72, 1.0, smoothstep(0.0, 0.16, vS.y)) * mix(0.58, 1.0, smoothstep(0.08, 0.60, vS.w)) * mix(0.70, 1.0, smoothstep(0.03, 0.09, vS.w)); /* kütlenin içi doğrudan ışıkta da koyu: açık saçta alttaki dolgu şeritleri düz, parlak bir yelpaze gibi görünüyordu */ /* kök koyu: saç dibi gölgede kalır, tel uca doğru açılır */ diffuseColor.rgb *= (1.0 - 0.24 * smoothstep(0.3, 0.7, dot(uC, vec3(0.3, 0.6, 0.1)))) * fTone;`, // kır saç güneşte yanıp düz beyaza dönmez
    normal: 'normal *= faceDirection; normal = normalize(normal + normalize(cross(gTan, normal)) * ((gSt - 0.5) * 1.0 + 0.55 * gFc));', // lif yuvarlaktır: parlama telden tele kırılır
    direct: /* glsl */ `r.directDiffuse += L.color * clamp((ndl + 0.32) / 1.5, 0.0, 1.0) * BRDF_Lambert(m.diffuseContribution);
      vec3 H = normalize(L.direction + V); vec3 T1 = normalize(gTan + N * (0.10 + 0.32 * (gSt - 0.5))), T2 = normalize(gTan - N * (0.10 - 0.32 * (gSt - 0.5))); float d1 = dot(T1, H), d2 = dot(T2, H), s1 = pow(max(0.0, 1.0 - d1 * d1), 70.0), s2 = pow(max(0.0, 1.0 - d2 * d2), 20.0);
      float g = smoothstep(-0.1, 0.6, ndl) * mix(0.55, 1.0, vS.w), pale = dot(m.diffuseContribution, vec3(0.3, 0.6, 0.1)); r.directSpecular += L.color * g * uGl * (0.075 * s1 * (0.3 + 1.2 * gSt) + 0.30 * s2 * m.diffuseContribution) /* R: dar, beyaz, köke kayık; TRT: geniş, saç renginde, uca kayık */ * (1.0 - 0.75 * smoothstep(0.1, 0.6, pale)) * (1.0 - 0.55 * smoothstep(0.3, 0.65, vS.y));
      r.directSpecular += L.color * m.diffuseContribution * 0.3 * pow(saturate(-dot(V, L.direction)), 4.0) * (1.0 - saturate(dot(N, V)));`,
    ao: 'mix(0.30, 1.0, vS.w)',
  });
  // Derinlik ön geçişi (PosedMesh çağırır): saç önce yalnız derinliğe çizilir (ucuz gölgelendirici, lif saydamlığı MSAA örneklerine dağılır), sonra renk yalnız
  // derinliği eşit olan örneklere yazılır. Renk geçişinde discard kalmaz: üst üste binen katmanlar gölgelendirilmez (4K yakın çekimde kare maliyeti eskisinin altında kalır),
  // alfa da 1 yazılır (saydam arka planda kenar doğru karışır). Ön geçiş yoksa malzeme kendi başına alphaToCoverage ile çalışır.
  if (key === 'hair') main.userData.prepass = () => {
    if (!main.userData.pre) {
      main.userData.pre = hook(new THREE.MeshStandardMaterial({ side, colorWrite: false, alphaToCoverage: true }), { key: 'hair-pre', pose, vPars, vMain, pars, color: FIBRE + '\n gl_FragColor = vec4(0.0, 0.0, 0.0, diffuseColor.a); return;' });
      main.defines = { ...main.defines, HAIR_EQ: 1 }; main.alphaToCoverage = false; main.blending = THREE.NormalBlending; main.depthFunc = THREE.EqualDepth; main.depthWrite = false; main.needsUpdate = true;
    }
    return main.userData.pre;
  };
  return main;
}

export const FABRICS = ['cotton', 'knit', 'denim', 'wool', 'puffer', 'leather', 'fleece', 'vinyl'];
/**
 * Kumaş. fabric: dokusu; color, color2 (ribana, düğme, şerit), pattern: createPattern().use() dokusu.
 * Köşe verisi aC: [çevre, boy, kıvrım payı, ek parça (0 kumaş, 1 ribana/ikinci renk)] (kişi biriminde), aAO.
 */
export function clothMaterial({ color, color2 = null, fabric = 'cotton', pattern = null, patScale = [1, 1], stripes = 0, unit = 1, side = THREE.FrontSide, pose = null }) {
  const F = FABRICS.indexOf(fabric), rough = [0.9, 0.95, 0.88, 0.96, 0.6, 0.5, 0.98, 0.30][F] ?? 0.9;
  return hook(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: rough, metalness: 0, envMapIntensity: F === 7 ? 1 : F === 5 || F === 4 ? 0.7 : 0.6, side }), {
    key: `cloth-${F}-${pattern ? 1 : 0}`, pose,
    uniforms: { uC: { value: col(color) }, uC2: { value: col(color2 ?? color) }, uU: { value: unit }, uStr: { value: stripes }, ...(pattern && { uPat: { value: pattern }, uPS: { value: new THREE.Vector2(...patScale) } }) },
    vPars: 'attribute vec4 aC; attribute float aAO; attribute vec3 aRest; varying vec4 vC; varying float vAO; varying vec3 vR;', vMain: 'vC = aC; vAO = aAO; vR = aRest;',
    pars: /* glsl */ `varying vec4 vC; varying float vAO; varying vec3 vR; uniform vec3 uC, uC2; uniform float uU, uStr; ${pattern ? 'uniform sampler2D uPat; uniform vec2 uPS;' : ''} float gH, gFold;
      float knit(vec2 p) { float cx = abs(fract(p.x) - 0.5), y = p.y + cx * 1.1, s = sin(3.14159 * fract(y)); return s * (1.0 - pow(abs(cx - 0.25) * 4.0, 2.0)); }`,
    color: /* glsl */ `
      vec2 q = vC.xy / uU; vec2 fw = fwidth(q); float px = max(fw.x < 0.05 ? fw.x : 0.0, fw.y), rib = clamp(vC.w, 0.0, 1.0); gH = 0.0;
      vec3 C = mix(uC, uC2, smoothstep(-0.7, 0.7, (rib - 0.5) / max(fwidth(rib), 0.004)));
      ${pattern ? 'if (rib < 0.5) C *= textureGrad(uPat, q * uPS, vec2(px, 0.0) * uPS.x, vec2(0.0, px) * uPS.y).rgb;' : ''}
      if (uStr > 0.0 && rib < 0.5) C = mix(C, uC2, smoothstep(0.25, 0.25 + px * uStr * 1.5 + 0.01, abs(fract(q.y * uStr) - 0.5)));
      float tex = 0.0; vec2 s;
      ${[
    's = q * 150.0; float w = sin(s.x * 6.283) * sin(s.y * 6.283); tex = w * 0.5 * clamp(1.0 - px * 250.0, 0.0, 1.0); gH = 0.00035 * tex; C *= 0.97 + 0.05 * tex;',
    's = q * vec2(46.0, 62.0); float fk = clamp(1.18 - px * 130.0, 0.12, 1.0), k = knit(s); if (rib > 0.5) k = mix(k, sin(q.x * 46.0 * 6.283) * 0.5 + 0.5, 0.8); tex = k; gH = 0.0055 * k * fk; C *= mix(1.0, 0.62 + 0.52 * k, fk);',
    's = q * 210.0; float tw = sin((s.x + s.y) * 3.1416); tex = tw * clamp(1.0 - px * 230.0, 0.0, 1.0); gH = 0.0004 * tex; C *= (0.93 + 0.08 * tex) * (0.86 + 0.28 * pF(vR / uU * 26.0)); C = mix(C, C * 1.25 + 0.02, 0.35 * smoothstep(0.4, 0.75, pF(vR / uU * 9.0)));',
    'float f = pF(vR / uU * vec3(150.0, 150.0, 150.0)); float fk = clamp(1.0 - px * 90.0, 0.0, 1.0); gH = 0.0022 * f * fk; C *= mix(1.0, 0.72 + 0.56 * f, fk); C *= 0.92 + 0.16 * pF(vR / uU * 24.0);',
    'float row = pow(max(abs(sin(3.14159 * q.y * 9.0909)), min(1.0, px * 12.0)), 0.42); gH = 0.017 * row + 0.0035 * row * pF(vec3(q * vec2(30.0, 60.0), 1.0)); C *= mix(0.7, 1.0, row);',
    'float f = pF(vR / uU * 90.0); gH = 0.0012 * f * clamp(1.0 - px * 60.0, 0.0, 1.0); C *= 0.85 + 0.3 * f;',
    'float f = pF(vR / uU * 62.0); gH = 0.010 * f * clamp(1.2 - px * 40.0, 0.0, 1.0); C *= 0.62 + 0.62 * f;',
    'C *= 0.97 + 0.06 * pF(vR / uU * 14.0);',
  ][F]}
      // Kıvrımlar: eklemlerde ve belde kumaş katlanır.
      vec3 fq = vR / uU;
      float ph = fq.y * 46.0 + 7.5 * pN(fq * 3.1 + 5.0) + 2.6 * pN(fq * 7.3 + 9.0), am = smoothstep(0.30, 0.72, pN(vec3(fq.x * 5.0, fq.y * 6.0, fq.z * 5.0) + 3.0)); // kırışık: evresi kıvrılan sürekli dalga; yer yer doğar ve söner (gürültünün eşyükselti çizgisi basamak yapardı)
      float w1 = 0.5 + 0.5 * sin(ph); gFold = vC.z * am * (w1 * w1 * (3.0 - 2.0 * w1) - 0.5) + 0.30 * (pN(fq * 4.5) - 0.5); gFold *= mix(1.0, 0.5, smoothstep(0.0015, 0.005, px)); // uzakta kırışık sönükleşir
      gH += ${F === 4 ? '0.007' : '0.015'} * gFold; C *= 1.0 + 0.12 * gFold; diffuseColor.rgb = C;`,
    normal: 'normal = pBump(-vViewPosition, normal, gH * uU * vWu);',
    direct: /* glsl */ `r.directDiffuse += L.color * clamp((ndl + 0.12) / 1.18, 0.0, 1.0) * BRDF_Lambert(m.diffuseContribution);
      r.directSpecular += saturate(ndl) * L.color * BRDF_GGX(L.direction, V, N, m) * ${F === 7 ? '1.6' : F === 5 || F === 4 ? '1.0' : '0.35'};
      r.directDiffuse += L.color * m.diffuseContribution * ${F === 6 || F === 3 || F === 1 ? '0.16' : '0.05'} * pow(1.0 - saturate(dot(N, V)), 2.5) * saturate(ndl + 0.5);`,
    ao: 'mix(0.4, 1.0, vAO)',
  });
}
/** Düz parça (gözlük çerçevesi, düğme, taban). */
export const plainMaterial = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, envMapIntensity: 0.7, ...o });
/** Düz parça, gövdeye giydirilmiş (düğme, fermuar). */
export function plainPosed(color, o, pose) {
  const m = plainMaterial(color, o), P = poseVert(pose.kind); m.userData.posed = true;
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, pose.uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${P.pars}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${P.run}\n${P.normal}`).replace('#include <begin_vertex>', 'vec3 transformed = pPos;'); };
  m.customProgramCacheKey = () => `person-plain-${pose.kind}`; return m;
}
