// İnsan oyuncunun köşe gölgelendiricisi: kemik giydirme, omuz düzeltmesi ve sarkan saç ekran kartında hesaplanır. JS her karede yalnız
// kemikleri yazar (kişi başına birkaç yüz sayı); köşeler bir kez yüklenir. Gölge geçişi de aynı kodu kullanır (depthOf).
// Köşeleri JS'te okuyanlar (çekim yerleştirme, denetimin düz boyası) için `position` niteliği istendiğinde işlemcide giydirilir (bake).
import * as THREE from 'three';
import { qmul, qinv, qrot, sub, add, skin, dualQuats } from './person-sdf.js';
import { B } from './person-body.js';

const NB = 19; // gövde 19 kemik, el 16

const SKIN_VERT = /* glsl */ `
  attribute vec3 aRest, aRestN; attribute vec4 aIdx, aWgt; uniform vec4 uB[${NB * 2}]; vec3 pPos, pNor; vec2 pUV;
  void pSkin() { // çift kuaterniyon harmanı: eklem bükülünce hacim korunur (person-sdf.js → skin ile aynı hesap)
    int o0 = int(aIdx.x + 0.5) * 2; vec4 q0 = uB[o0], q = q0 * aWgt.x, d = uB[o0 + 1] * aWgt.x;
    for (int k = 1; k < 4; k++) { float w = aWgt[k]; if (w == 0.0) continue; int o = int(aIdx[k] + 0.5) * 2; vec4 b = uB[o]; if (dot(b, q0) < 0.0) w = -w; q += b * w; d += uB[o + 1] * w; }
    float il = 1.0 / length(q); q *= il; d *= il;
    vec3 a = 2.0 * cross(q.xyz, aRest); pPos = aRest + q.w * a + cross(q.xyz, a) + 2.0 * (q.w * d.xyz - d.w * q.xyz + cross(q.xyz, d.xyz));
    a = 2.0 * cross(q.xyz, aRestN); pNor = aRestN + q.w * a + cross(q.xyz, a);
  }`;

// Omuz: kemik giydirmesi koltuk altını çeker ve omzu şişirir. Giydirilen köşeler, o anki duruşun yumuşak alanına (göğüs + üst kol) oturtulur;
// kumaş koordinatı da köşenin yeni yerinden okunur, böylece örgü kol kalkınca sünmez. Alanlar person-body.js'teki torsoField ve armField ile aynıdır.
// aSh: [pay, duruştaki alan değeri, omzun altı, 4·(sağ mı) + 2·(kol mu) + (kol koordinatı mı)], aWrap: sarım dikişi.
const SHOULDER_VERT = /* glsl */ `
  attribute vec4 aSh; attribute float aWrap;
  uniform float uSH, uSO, uSF, uSBel, uSFem, uSK, uSIt; uniform vec3 uSD[8], uSJ[2], uSOf[2], uSCp, uSCr; uniform vec4 uSA[3]; uniform mat3 uSM, uSU[2];
  float gss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
  float gga(float x, float s) { return exp(-(x * x) / (s * s)); }
  void gJoin(inout vec4 G, float v, vec3 n, float k) { float m = max(k - abs(G.w - v), 0.0) / k, w = v < G.w ? 1.0 - m * 0.5 : m * 0.5; G.w = min(G.w, v) - m * m * k * 0.25; G.xyz += (n - G.xyz) * w; }
  vec4 gEll(vec3 p, vec3 r) { vec3 a = p / r, d = a / r; float k0 = length(a), k1 = max(length(d), 1e-9); return vec4(d / k1, k0 * (k0 - 1.0) / k1); }
  void gE(inout vec4 G, vec3 p, vec3 r, float k) { vec4 e = gEll(p, r); gJoin(G, e.w, e.xyz, k); }
  // uSD: 0 göğüs (cY, cw, cd) · 1 bel (wY, ww, wd) · 2 kalça (hipY, pw, pd) · 3 omuz eklemi · 4 kol yönü · 5 kol yarıçapları · 6 (kol boyu, ön kol, omuz yarıçapı) · 7 (shY, sarım eni gövde, kol)
  vec4 gTorso(vec3 q, vec3 e) {
    float H = uSH, ax = q.x, z = q.z, o = uSO + 0.005 * H * gss(uSD[1].x, uSD[2].x, q.y), y = max(q.y, uSD[2].x + 0.012 * H);
    vec4 G = gEll(vec3(ax, y - uSD[0].x + 0.010 * H, z + 0.002 * H), vec3(uSD[0].y, 0.128 * H, uSD[0].z) + o);
    { vec3 c = vec3(0.010 * H, uSD[7].x + 0.030 * H, -0.012 * H), b = e - c, p = vec3(ax, y, z) - c; float t = clamp(dot(p, b) / dot(b, b), 0.0, 1.0), r0 = uSD[6].z * 0.92 + o * 0.7; vec3 d = p - b * t; float l = max(length(d), 1e-9); gJoin(G, l - (r0 + (uSD[6].z * 0.74 + o * 0.35 - r0) * t), d / l, 0.045 * H); }
    gE(G, vec3(ax, y - uSD[1].x, z - 0.004 * H * (1.0 + 3.0 * uSBel)), vec3(uSD[1].y, 0.105 * H, uSD[1].z) + o, 0.06 * H);
    if (uSBel > 0.0 && y < uSD[1].x + 0.112 * H) gE(G, vec3(ax, y - uSD[1].x + 0.018 * H, z - 0.034 * H), vec3(0.066 * H * uSBel + 0.01 * H, 0.062 * H, 0.046 * H * uSBel) + o, 0.05 * H);
    if (y < uSD[1].x + 0.055 * H) gE(G, vec3(ax, y - uSD[2].x - 0.016 * H, z + 0.003 * H), vec3(uSD[2].y, 0.078 * H, uSD[2].z) + o, 0.05 * H);
    if (uSFem > 0.0) { gE(G, vec3(ax - 0.034 * H, y - uSD[0].x + 0.006 * H, z - 0.040 * H), vec3(0.036 * H, 0.036 * H, 0.029 * H * uSFem) + o, 0.045 * H); gE(G, vec3(ax, y - uSD[0].x + 0.014 * H, z - 0.034 * H), vec3(0.050 * H, 0.040 * H, 0.028 * H * uSFem) + o, 0.05 * H); }
    return G;
  }
  // uSA: 0 (kumaş payı, kolun ucu, kabarıklık, manşet) · 1 (ribana üstü, –, –, –)
  float gArm(vec3 u, out vec3 n) {
    float H = uSH, L = uSD[6].x + uSD[6].y, to = uSA[0].y, end = L * to; vec3 d = u - uSD[3], ad = uSD[4], r = uSD[5]; float tr = dot(d.xy, ad.xy), t = clamp(tr / L, 0.0, 1.0); vec3 p = d - ad * (t * L);
    float l = length(p), v = t * L / uSD[6].x, w = clamp((t * L - uSD[6].x) / uSD[6].y, 0.0, 1.0); n = p / max(l, 1e-9);
    float R = v < 1.0 ? mix(r.x, r.y, gss(0.0, 1.1, v)) + 0.0045 * H * sin(3.14159265 * clamp(v * 1.25, 0.0, 1.0)) : mix(r.y, r.z, pow(w, 0.9)) + 0.0052 * H * sin(3.14159265 * clamp(w * 1.35, 0.0, 1.0));
    float s = l - (R + uSA[0].x * (0.62 + 0.38 * gss(0.10, 0.45, t)) * (1.0 + uSA[0].z * sin(3.14159265 * clamp(t / to, 0.0, 1.0))) + uSA[0].w * gss(end - 0.03 * H, end, t * L) + uSA[1].x * (gga(tr - end + 0.046 * H, 0.022 * H) - 0.55 * gss(end - 0.030 * H, end - 0.020 * H, tr))), k = 0.006 * H, e = tr - end, h = max(k - abs(s - e), 0.0) / k;
    return max(s, e) + h * h * k * 0.25;
  }
  void pShoulder() {
    pUV = aC.xy; float rr = aSh.x; if (rr <= 0.0) return;
    float H = uSH, iso = aSh.y, fl = aSh.w; int s = fl > 3.5 ? 1 : 0; float sg = s == 1 ? -1.0 : 1.0; fl -= 4.0 * float(s); bool arm = fl > 1.5, au = fract(fl * 0.5) > 0.25; mat3 U = uSU[s]; vec3 o = uSOf[s], e = uSJ[s];
    vec3 x0 = uSM * (pPos - uSCp), x = x0, g = vec3(0.0, 1.0, 0.0); float last = 1.0;
    for (int it = 0; it < 3; it++) { // yön, köşe çok yürümediyse yeniden hesaplanmaz
      vec3 q = x + uSCr, u = U * x + o, n; u.x *= sg; vec4 G = gTorso(vec3(abs(q.x), q.yz), e); float ta = G.w, aa = gArm(u, n); if (q.x < 0.0) G.x = -G.x; n.x *= sg;
      gJoin(G, aa, n * U, uSK); if (last > 0.004 * H) g = normalize(G.xyz);
      float m = G.w - iso, oth = arm ? ta : aa;
      if (m < 0.0) m = mix(m, mix(0.005 * H, m, gss(-0.010 * H, -0.001 * H, oth - iso)), aSh.z); // koltuk altında öteki uzvun içinde kalan köşe gizlidir: dışarı itilmez; omzun üstü hep yüzeye çıkar
      m = clamp(m, -0.05 * H, 0.05 * H) * 0.9; x -= g * m; last = abs(m); if (last < 6e-4 * H || uSIt < 1.5) break;
    }
    x = x0 + (x - x0) * rr; pPos = x * uSM + uSCp; pNor = normalize(mix(pNor, g * uSM, rr));
    vec2 uv; float per; if (au) { vec3 u = U * x + o; u.x *= sg; vec2 d = u.xy - uSD[3].xy; per = uSD[7].z; uv = vec2(atan(u.z - uSD[3].z, -d.x * uSD[4].y + d.y * uSD[4].x) * per, dot(d, uSD[4].xy)); } else { vec3 q = x + uSCr; per = uSD[7].y; uv = vec2(atan(q.x, q.z) * per, q.y); }
    per *= 6.2831853; uv.x += aWrap; uv.x -= floor((uv.x - aC.x) / per + 0.5) * per; pUV = mix(aC.xy, uv, rr);
  }`;

// Uzun saç: alt uçlar göğsü izler (uNq, uNt: baş uzayından göğse) ve gecikmeyle savrulur. person-hair.js → at ile aynı hesap.
const HAIR_VERT = /* glsl */ `
  attribute vec3 aRest; attribute vec2 aHang; uniform vec4 uNq; uniform vec3 uNt, uSway; vec3 pPos; // aHang: göğsü izleme payı, savrulma payı
  void pHair() { vec3 a = 2.0 * cross(uNq.xyz, aRest), c = aRest + uNq.w * a + cross(uNq.xyz, a) + uNt, s = uSway; if (aHang.x > 0.0 && aRest.z * s.z < 0.0) s.z *= 0.35; s.y += 0.8 * (uSway.x * uSway.x + uSway.z * uSway.z); pPos = mix(aRest, c, aHang.x) + s * aHang.y; }`;

// Yüzün bir noktasını büker: p duruştaki yer, sx yan, W0–W2 ağırlıklar. Yüz ağı (HEAD_VERT) ve sakal (BEARD_VERT) aynı hesabı kullanır.
const HWARP = /* glsl */ `uniform vec4 uNq, uH0, uH1, uH2, uH3, uH4, uH5; uniform vec3 uNt;
  vec3 hWarp(vec3 p, float sx, vec4 W0, vec4 W1, vec4 W2) {
    if (uH2.y > 1e-3 && p.z > 0.12) { vec2 e = vec2(uH5.z - uH5.x, uH5.w - 0.10 * uH0.x - uH5.y), q = vec2(abs(p.x), p.y) - uH5.xy; float l2 = dot(e, e), t = clamp(dot(q, e) / l2, 0.0, 1.0), r2 = dot(q - e * t, q - e * t), d = (q.y * e.x - q.x * e.y) / sqrt(l2), fm = smoothstep(0.12, 0.20, p.z), tp = 0.45 + 0.55 * sin(3.14159265 * t), eb = (d - 0.026) / 0.022, gz = exp(-r2 / 0.000144) * tp * fm, bl = exp(-eb * eb) * tp * fm * exp(-(r2 - d * d) / 0.0009); p.z += uH2.y * (0.008 * bl - 0.008 * gz); p.y += uH2.y * 0.004 * bl; } // burun-dudak kıvrımı (person-head.js → foldAt ile aynı)
    if (W0.y > 1e-3) { p.x += p.x * W0.y * (0.24 * uH0.y - 0.40 * uH0.z); p.z += W0.y * (0.038 * uH0.z - 0.010 * uH0.y + 0.012 * uH0.w); }
    if (W1.x > 1e-3) { p.y += W1.x * (0.017 * uH1.x - 0.006 * uH1.y + 0.006 * uH1.z); p.z += W1.x * (-0.006 * uH1.y + 0.010 * uH0.z); }
    if (W1.y > 1e-3) { p.y += W1.y * (0.008 * uH1.z + 0.007 * uH1.y + 0.006 * uH0.w - 0.024 * uH1.w); p.z += W1.y * (-0.028 * uH1.z - 0.007 * uH1.y + 0.012 * uH0.w + 0.008 * uH0.z); }
    p.y += W2.w * 0.006 * uH0.z; // büzülen ağız yuvarlanır (W2.w: person-head.js → RD)
    float sm = uH2.x + sx * uH4.x, su = max(0.0, sm), sn = max(0.0, -sm);
    if (W0.z > 1e-3) { p.x += sx * W0.z * (0.029 * su - 0.002 * sn); p.y += W0.z * (0.031 * su - 0.036 * sn); p.z -= W0.z * (0.016 * su + 0.004 * sn); }
    if (W0.w > 1e-3) { p.y += W0.w * (0.032 * uH2.z - 0.020 * uH0.x); p.z += W0.w * (0.021 * uH2.z - 0.024 * uH0.x); p.x += sx * W0.w * 0.008 * uH2.z; }
    if (W1.z > 1e-3 || W1.w > 1e-3) { p.y += W1.z * 0.027 * (uH3.x + sx * uH4.y * 0.5) + W1.w * 0.029 * (uH3.y + sx * uH4.y); p.x -= sx * W1.z * 0.012 * uH2.w * min(1.0, abs(p.x) * 22.0); p.z += W1.z * 0.007 * uH2.w; }
    if (W2.y > 1e-3) p.x += p.x * W2.y * (0.22 * su + 0.16 * uH3.z);
    if (W2.z > 1e-3) { p.y += W2.z * 0.017 * uH3.z; p.z += W2.z * 0.006 * uH3.z; }
    float wj = W0.x * uH0.x;
    if (abs(wj) > 1e-5) { float c1 = cos(wj), s1 = sin(wj), dy = p.y + 0.135, dz = p.z + 0.055; p.y = -0.135 + dy * c1 - dz * s1 - 0.020 * wj; p.z = -0.055 + dz * c1 + dy * s1 + 0.034 * wj; /* çene eklemi kayar: person-head.js → JS */ p.x *= 1.0 - 0.10 * abs(wj) * (1.0 - W0.y); }
    p.x += W0.x * 0.022 * uH4.z;
    if (W2.x > 1e-4) { vec3 a = 2.0 * cross(uNq.xyz, p); p = mix(p, p + uNq.w * a + cross(uNq.xyz, a) + uNt, W2.x); }
    return p;
  }
`;
// Sakal ve bıyık: her tel kökünün bastığı derinin ağırlıklarıyla bükülür (person-beard.js).
const BEARD_VERT = /* glsl */ `attribute vec3 aRest; attribute vec4 aW0, aW1, aW2; vec3 pPos; ${HWARP}
  void pBeard() { pPos = hWarp(aRest, aW2.w, aW0, aW1, vec4(aW2.xyz, 0.0)); }`;

// Yüz: köşe ızgarası (sütun × satır) dokudan okunur; komşu köşeler de aynı bükmeden geçtiği için normal, çevredeki üçgenlerin gerçek toplamıdır.
// Bükme person-head.js → bend ile aynı hesaptır. Doku: köşe başına 4 değer [duruş xyz, yan], [ağırlıklar 0–3], [4–7], [8–10, –].
// aGrid: [sütun, satır, yaprak (0 üst, 1 alt), kaynaşma]. Ağız yarığının iki yaprağı içeride birbirinden ayrı iç dudak satırlarıyla sürer.
const HEAD_VERT = /* glsl */ `
  attribute vec4 aGrid; uniform highp sampler2D uHT; uniform vec4 uHG; vec3 pPos, pNor;
  // uHG: sütun, dudak satırı, son satır, – · uHM: ağzın ilk ve son sütunu · uH0: çene açısı, genişleme, büzülme, büzme(pout) · uH1: üst dudak, sıkma, fv, alt dudak · uH2: gülme (− asılma), burun-dudak kıvrımı, yanak, çatma · uH3: kaş iç, kaş dış, burun kırıştırma, – · uH4: ağız eğriliği, kaş eğriliği, çenenin yana kayması, –
  uniform vec2 uHM;
  ${HWARP}
  vec3 hBend(int c, int r) { vec4 A = texelFetch(uHT, ivec2(c * 4, r), 0); return hWarp(A.xyz, A.w, texelFetch(uHT, ivec2(c * 4 + 1, r), 0), texelFetch(uHT, ivec2(c * 4 + 2, r), 0), texelFetch(uHT, ivec2(c * 4 + 3, r), 0)); }
// Bükme tek yerden çağrılır: yazılımsal çizici her çağrıyı ayrı ayrı açar, ayrı çağrılar derlemeyi yarım dakika uzatır.
  bool hAt(int sh, int c, int r, out vec3 p) { // yaprağın (sütun, satır) köşesi; yoksa false
    int UP = int(uHG.y), k = sh == 0 ? r - UP : UP + 1 - r; int n = int(uHG.x); c = c < 0 ? c + n : c >= n ? c - n : c; p = vec3(0.0);
    if (r < 0 || r > int(uHG.z) || k > 4 || (k > 0 && (float(c) < uHM.x || float(c) > uHM.y))) return false;
    p = hBend(c, k > 0 ? UP + sh : r); if (k > 0) { float u = pow(float(k) * 0.25, 1.6); float u4 = u * u * u * u; p = vec3(p.x * (1.0 - 0.06 * u), p.y + (sh == 1 ? -0.11 * pow(u, 1.2) : 0.026 * u * u + 0.040 * u4), p.z - 0.078 * u - 0.080 * u4); } return true;
  }
  // Köşeye değen altı üçgenin alan ağırlıklı normali. Dudak kenarında (aGrid.w) üst ve alt yaprağın yelpazeleri toplanır.
  void pHead(bool lit) {
    int c = int(aGrid.x + 0.5), r = int(aGrid.y + 0.5), sh = int(aGrid.z + 0.5), UP = int(uHG.y); bool both = aGrid.w > 0.5; vec3 Q[7], N = vec3(0.0); bool H[7]; int fans = !lit || r == 0 ? 0 : both ? 2 : 1, total = fans == 0 ? 1 : 7 * fans;
    for (int i = 0; i < total; i++) { // 0 köşe, 1 sol, 2 sağ, 3 üst, 4 alt, 5 sağ üst, 6 sol alt
      int f = i / 7, q = i - f * 7, s1 = both && fans > 0 ? f : sh, r1 = both && fans > 0 ? UP + f : r, dc = q == 1 || q == 6 ? -1 : q == 2 || q == 5 ? 1 : 0, dr = q == 3 || q == 5 ? -1 : q == 4 || q == 6 ? 1 : 0; vec3 p; H[q] = hAt(s1, c + dc, r1 + dr, p); Q[q] = p;
      if (q == 0 && s1 == sh) pPos = p;
      if (q == 6) { vec3 V = Q[0], L = Q[1], R = Q[2], U = Q[3], D = Q[4], UR = Q[5], DL = Q[6];
        if (H[4] && H[2]) N += cross(D - V, R - V); if (H[1] && H[6]) N += cross(DL - L, V - L); if (H[6] && H[4]) N += cross(DL - V, D - V); if (H[3] && H[5]) N += cross(V - U, UR - U); if (H[5] && H[2]) N += cross(V - UR, R - UR); if (H[3] && H[1]) N += cross(L - U, V - U); }
    }
    if (lit) pNor = r == 0 ? vec3(0.0, 1.0, 0.0) : N / max(length(N), 1e-12);
  }`;

/** Malzemenin köşe parçaları. kind: 'skin' | 'shoulder' | 'hair'. own: malzemenin kendi bildiriminden düşülecek nitelikler. */
export const poseVert = (kind) => ({
  skin: { own: ['attribute vec3 aRest;'], pars: SKIN_VERT, run: 'pSkin();', normal: 'objectNormal = pNor;' },
  shoulder: { own: ['attribute vec3 aRest;', 'attribute vec4 aC;'], pars: `attribute vec4 aC;\n${SKIN_VERT}\n${SHOULDER_VERT}`, run: 'pSkin(); pShoulder();', normal: 'objectNormal = pNor;', tail: 'vC.xy = pUV;' },
  hair: { own: [], pars: HAIR_VERT, run: 'pHair();', normal: '' },
  beard: { own: [], pars: BEARD_VERT, run: 'pBeard();', normal: '' },
  head: { own: [], pars: HEAD_VERT, run: 'pHead(true);', shade: 'pHead(false);', normal: 'objectNormal = pNor;' },
}[kind]);

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], cols = (m, a, b, c) => m.set(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]);
/** Kemik sayıları: { uniforms, update(kemikler) }. Gövde ve iki el ayrı birer iskelettir. */
export function createRig() {
  const Q = new Float32Array(NB * 8);
  return { uniforms: { uB: { value: Q } }, update(bones) { dualQuats(bones, Q); } };
}
/** Omuz düzeltmesinin kişiye bağlı sayıları (giysiye bağlı olanlar: shoulderUniforms). */
export function createShoulder(D) {
  const v3 = () => new THREE.Vector3(), S = {
    uSH: { value: D.H }, uSIt: { value: 3 }, uSBel: { value: D.bel }, uSFem: { value: D.male || D.k >= 0.8 ? 0 : 1 - 0.55 * D.k },
    uSD: { value: [[D.cY, D.cw, D.cd], [D.wY, D.ww, D.wd], [D.hipY, D.pw, D.pd], D.sh, D.adir, D.aR, [D.ua, D.fa, D.shR], [D.shY, D.cw, D.aR[0] * 1.35]].map((a) => new THREE.Vector3(...a)) },
    uSJ: { value: [v3(), v3()] }, uSOf: { value: [v3(), v3()] }, uSCp: { value: v3() }, uSCr: { value: v3() }, uSM: { value: new THREE.Matrix3() }, uSU: { value: [new THREE.Matrix3(), new THREE.Matrix3()] },
  };
  return { uniforms: S, update(bones, far) {
    const C = bones[B.C], ci = qinv(C.q); S.uSIt.value = far ? 1 : 3; S.uSCp.value.set(...C.p); S.uSCr.value.set(...C.r); cols(S.uSM.value, qrot(ci, X), qrot(ci, Y), qrot(ci, Z)); // gövde → göğüs
    for (const s of [0, 1]) { const A = bones[s ? B.uR : B.uL], sg = s ? -1 : 1, j = qrot(ci, sub(A.p, C.p)), ai = qinv(A.q), q = qmul(ai, C.q), o = add(qrot(ai, sub(C.p, A.p)), A.r); S.uSJ.value[s].set(sg * (j[0] + C.r[0]), j[1] + C.r[1], j[2] + C.r[2]); cols(S.uSU.value[s], qrot(q, X), qrot(q, Y), qrot(q, Z)); S.uSOf.value[s].set(...o); }
  } };
}
/** Yüzün sayıları. tex: köşe dokusu (Float32Array), cols × rows; lip: üst dudak satırı; mouth: ağzın [ilk, son] sütunu. set(ifade, boyun dönüşümü). */
export function createHeadRig(data, cols, rows, lip, mouth, fold = [0.07, -0.19, 0.13, -0.32, 1]) {
  const t = new THREE.DataTexture(data, cols * 4, rows, THREE.RGBAFormat, THREE.FloatType), v4 = () => ({ value: new THREE.Vector4() }); t.needsUpdate = true;
  const U = { uHT: { value: t }, uHG: { value: new THREE.Vector4(cols, lip, rows - 1, 0) }, uHM: { value: new THREE.Vector2(...mouth) }, uNq: { value: new THREE.Vector4(0, 0, 0, 1) }, uNt: { value: new THREE.Vector3() }, uH0: v4(), uH1: v4(), uH2: v4(), uH3: v4(), uH4: v4(), uH5: { value: new THREE.Vector4(fold[0], fold[1], fold[2], fold[3]) } };
  return { uniforms: U, set(s, J, neck) {
    U.uH0.value.set(J, Math.max(0, s.wide), Math.max(0, -s.wide), s.pout); U.uH1.value.set(s.upper, s.press, s.fv, s.lower); U.uH2.value.set(s.smile, (s.fold ?? 0) * fold[4], s.cheek, s.frown); U.uH3.value.set(s.browIn, s.browOut, s.nose ?? 0, 0); U.uH4.value.set(s.askew ?? 0, s.askewBrow ?? 0, s.jawX ?? 0, 0);
    if (neck) { U.uNq.value.set(...neck.q); U.uNt.value.set(...neck.t); }
  } };
}
/** Sarkan saçın sayıları: q, t: baş uzayından göğse; sway: savrulma. */
export function createHairRig() { const U = { uNq: { value: new THREE.Vector4(0, 0, 0, 1) }, uNt: { value: new THREE.Vector3() }, uSway: { value: new THREE.Vector3() } }; return { uniforms: U, update(q, t, sway) { U.uNq.value.set(...q); U.uNt.value.set(...t); U.uSway.value.set(...sway); } }; }
/** Giysinin omuz sayıları: kumaş payı ve kol kesimi (sculptTop'un döndürdüğü `shoulder`). */
export const shoulderUniforms = (rig, shoulder, s) => ({ ...rig.uniforms, ...shoulder.uniforms, uSO: { value: s.off }, uSK: { value: s.K }, uSA: { value: [new THREE.Vector4(...s.arm.slice(0, 4)), new THREE.Vector4(s.arm[4], 0, 0, 0), new THREE.Vector4()] } });

/** Gölge geçişinin malzemesi: aynı köşe kodu, yalnız derinlik. */
export function depthOf(kind, uniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking }), P = poseVert(kind);
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${P.pars}`).replace('#include <begin_vertex>', `${P.shade ?? P.run}\nvec3 transformed = pPos;`); };
  m.customProgramCacheKey = () => `person-depth-${kind}`; return m;
}

/**
 * Köşeleri gölgelendiricide yerleşen ağ. Kendi malzemesi (userData.posed) dışında bir malzeme takılırsa — denetimin düz boyası gibi — `position`
 * niteliği işlemcide güncellenir: yabancı malzeme de oyuncuyu doğru duruşunda çizer.
 */
export class PosedMesh extends THREE.Mesh {
  constructor(geometry, material, bake) {
    super(geometry, material);
    // Derinlik ön geçişi isteyen malzeme (saç: person-mat.js → hairMaterial): aynı geometri önce yalnız derinliğe çizilir. Çizim aralığı ortaktır (uzak çekim ve gölge aralığı ikisine de geçer).
    if (material?.userData?.prepass) { const pre = new THREE.Mesh(geometry, material.userData.prepass()); pre.renderOrder = -1; pre.frustumCulled = false; pre.castShadow = false; pre.receiveShadow = false; pre.raycast = () => {}; pre.userData.noOutline = true; pre.userData.prepass = true; this.add(pre); }
    this.bake = () => { bake(); this.geometry.boundingBox = null; /* saklı kutu ilk pozdan kalmasın: okuyan o anki pozu görür */ }; let m = material;
    Object.defineProperty(this, 'material', { configurable: true, enumerable: true, get: () => m, set: (v) => { m = v; if (v && !v.userData.posed) this.bake(); } });
  }
}
/** Bağlı ağ verisinden geometri. M: { pos, nor, index, ao, idx, wgt, aC | aIn, shoulder? }. position: işlemcide giydirilen kopya. */
export function posedGeometry(M) {
  const g = new THREE.BufferGeometry(), att = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k)), n = M.ao.length;
  att('position', new Float32Array(M.pos), 3); att('normal', new Float32Array(M.nor), 3); g.setIndex(new THREE.BufferAttribute(M.index, 1));
  att('aRest', M.pos, 3); att('aRestN', M.nor, 3); att('aIdx', M.idx, 4); att('aWgt', M.wgt, 4);
  if (M.aC) { att('aC', M.aC, 4); att('aAO', M.ao, 1); } else { const a = M.aIn ?? new Float32Array(n * 2); if (!M.aIn) for (let i = 0; i < n; i++) a[i * 2 + 1] = M.ao[i]; att('aIn', a, 2); }
  if (M.shoulder) { att('aSh', M.shoulder.data, 4); att('aWrap', M.wrap, 1); }
  return g;
}
/** Aynı malzemeyi giyen bağlı ağlar tek ağ olur (yaka + giysi, iki ayakkabı): çizim çağrısı azalır. Omuz verisi yalnız birinde olabilir. */
export function joinBound(list) {
  const sh = list.find((m) => m.shoulder)?.shoulder, n = list.map((m) => m.ao.length), nv = n.reduce((a, b) => a + b), cat = (k, w, T, of = (m) => m[k]) => { const o = new T(nv * w); let v = 0; list.forEach((m, i) => { const a = of(m); if (a) o.set(a, v * w); v += n[i]; }); return o; };
  const index = new Uint32Array(list.reduce((a, m) => a + m.index.length, 0)); let i = 0, v = 0; list.forEach((m, q) => { for (const e of m.index) index[i++] = e + v; v += n[q]; });
  return { pos: cat('pos', 3, Float32Array), nor: cat('nor', 3, Float32Array), index, ao: cat('ao', 1, Float32Array), idx: cat('idx', 4, Uint8Array), wgt: cat('wgt', 4, Float32Array), aC: cat('aC', 4, Float32Array), ...(sh && { shoulder: { ...sh, data: cat('', 4, Float32Array, (m) => m.shoulder?.data) }, wrap: cat('wrap', 1, Float32Array) }) };
}
export const bakeSkin = (g, M, bones) => { skin(M, bones, g.attributes.position.array, g.attributes.normal.array); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; g.boundingBox = null; /* saklı kutu ilk pozdan kalmasın (bkz. beast.js → Pelt.bake) */ };
