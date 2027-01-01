// Dağ gölü: kumlu, çakıllı bir kıyı; berrak sığlıktan koyu derine inen, kıyıya usulca vuran su; karşıda ormanlı yamaçlar, kaya duvarları ve karlı doruklar.
//   const lake = createLake({ renderer, width, height, seed: 'moss', time: 'dusk' });
//   scene = lake.scene;  lake.update(time, camera, { shadow: { focus: [x, y, z] } });
// Bitkiler, gök, sis, gölge ve mevsimler createForest'indir (forest.js → land); burada arazi, zemin, su ve kıyının eşyası vardır. Birim metredir.
// Senaryodaki [0, 0] kıyıdadır: göl −z yönündedir, su çizgisi z ≈ −3,8'den geçer. Her şey tohumdan ve verilen zamandan türetilir.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { fbm, sstep } from './landscape.js';
import { createForest, createFlock } from './forest.js';
import { RAD, TAU, clamp, lerp, NOISE } from './forest-parts.js';
import { createJetty, createRowboat } from './lake-props.js';

const SHORE_Z = -3.8;
/** Kıyıda ne var: iskele, çekilmiş kayık ya da yalnız ağarmış odunlar. Yazılmazsa tohum seçer. */
export const LAKE_SHORES = ['jetty', 'boat', 'wild'];

/** Gölün biçimi, tohumdan: → { dist(x, z) kıyıya uzaklık (karada +, suda −), height(x, z), cover(x, z), stage } Saf. */
export function lakeLand(seed = 1) {
  const R = mulberry32(seed * 131 + 9), o = seed * 3.17, B = 300 + 70 * R(), e = (R() - 0.5) * 0.8, p3 = R() * TAU, p5 = R() * TAU, p9 = R() * TAU, tilt = (R() - 0.5) * 0.24;
  const rho = (a) => B * (1 + 0.24 * Math.cos(2 * (a - e)) + 0.1 * Math.cos(3 * a + p3) + 0.05 * Math.cos(5 * a + p5) + 0.028 * Math.cos(9 * a + p9));
  const a0 = tilt * 0.5, r0 = rho(a0), cx = -Math.sin(a0) * r0, cz = SHORE_Z - Math.cos(a0) * r0;
  const line = (x) => SHORE_Z + tilt * x + 0.55 * (Math.sin(x * 0.21 + p3) - Math.sin(p3)) + 0.28 * (Math.sin(x * 0.55 + p5) - Math.sin(p5)) - 0.0011 * x * x;
  const dist = (x, z) => {
    const dx = x - cx, dz = z - cz, d = (Math.hypot(dx, dz) - rho(Math.atan2(dx, dz))) * 0.95 + (fbm(x * 0.05 + o, z * 0.05, 3) - 0.5) * 9, k = sstep(62, 20, Math.hypot(x, z - SHORE_Z));
    return k > 0 ? lerp(d, z - line(x), k) : d;
  };
  // Vadinin çıkışı: göle bakan yönün biraz solunda dağlar alçalır; güneş oradan batar, uzakta soluk doruklar görünür.
  const gap = 200 * RAD + (R() - 0.5) * 0.3, crest = (x, z) => { const a = Math.atan2(x, z), da = Math.atan2(Math.sin(a - gap), Math.cos(a - gap)), r = Math.hypot(x, z); return lerp(1 - 0.84 * Math.exp(-((da / 0.6) ** 4)), 0.45, sstep(1500, 2300, r)); };
  const height = (x, z) => {
    const d = dist(x, z);
    if (d <= 0) { const u = -d; return -(0.085 * Math.min(u, 7) + 11 * sstep(4, 70, u) + 0.05 * (fbm(x * 0.4, z * 0.4, 2) - 0.5) * sstep(0.5, 3, u)); }
    const near = sstep(26, 70, Math.hypot(x, z - 4)), bank = 0.55 * sstep(7.5, 12.5, d + 2.4 * (fbm(x * 0.09 + 7, z * 0.09, 2) - 0.5));
    let h = lerp(0.078 * Math.min(d, 7) + bank, 1.5 * sstep(-0.6, 5, d), near) + 0.03 * Math.max(0, d - 7) * (1 + near) + (fbm(x * 0.07 + o, z * 0.07, 3) - 0.5) * (0.12 * sstep(2, 9, d) + 2.6 * near * sstep(6, 40, d));
    if (d > 20) {
      const n = fbm(x * 0.0034 + o, z * 0.0034 + 5, 5), far = sstep(20, 420, d);
      h += far * (4 + 20 * n);
      if (d > 90) {
        // Dağlar: bükülmüş sırtlı gürültü; yamaçta su yolları (oluklar), tepede keskin sırt.
        const wx = x + 190 * (fbm(x * 0.0016 + 3 + o, z * 0.0016, 3) - 0.5), wz = z + 190 * (fbm(x * 0.0016 + 60, z * 0.0016 + o, 3) - 0.5), r1 = 1 - Math.abs(2 * fbm(wx * 0.00105 + 40 + o, wz * 0.00105 + 17, 5) - 1), r2 = 1 - Math.abs(2 * fbm(wx * 0.0041 + 9, wz * 0.0041 + o, 4) - 1), m = sstep(260, 2000, d) * crest(x, z);
        h += m * (430 * r1 * r1 * r1 + 105 * r2 * r1 + 130 * m) + m * 26 * (fbm(x * 0.021, z * 0.021 + o, 3) - 0.5);
      }
    }
    return h;
  };
  // Orman: oyun kıyısının arkasında başlar; başka yerde suya yaklaşır. Kaya duvarlarına ve ağaç sınırının üstüne çıkmaz.
  const cover = (x, z) => {
    const d = dist(x, z); if (d < 1.6) return 0;
    const q = Math.hypot(x, z), n = fbm(x * 0.045 + 11, z * 0.045 + o, 3), open = sstep(0.3, 0.44, fbm(x * 0.0052 + 70 + o, z * 0.0052 + 30, 4)), start = lerp(1 + 5 * n, 17 + 9 * n, sstep(70, 26, q)), y = d > 90 ? height(x, z) : 0;
    return sstep(start, start + 5, d) * lerp(1, 0.35 + 0.65 * open, sstep(80, 300, d)) * sstep(330 + 90 * n, 215 + 90 * n, y);
  };
  return { dist, height, cover, line, gap, seed };
}

// ── Kıyıya vuran su: zemin (ıslaklık) ve su aynı işlevi okur ──
const LAP = /* glsl */ `
  uniform float uLakeT; uniform vec4 uLake, uLap; /* uLap: suya değen ağız (x, z, dil darbesinin payı, ağırlık) */      // uLake: (dalga payı, kar sınırı, yağmur, rüzgâr)
  float lSwash(vec2 p) { float n = fNoise(p * 0.13) * 7.0 + fNoise(p * 0.41 + 3.0) * 2.2; return uLake.x * (0.017 * (0.5 + 0.5 * sin(uLakeT * 0.95 + n)) + 0.006 * sin(uLakeT * 2.1 + n * 2.3)); }`;

const GROUND_PARS = /* glsl */ `
  ${LAP}
  float lWet = 0.0, lBeach = 0.0;
  // Yuvarlanmış taşlar: en yakın hücrenin taşı. → (yükseklik 0…1, kimlik, kenar gölgesi)
  vec3 lStones(vec2 p, float fill) {
    vec2 i = floor(p), f = p - i; vec3 best = vec3(0.0, 0.0, 1.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(x, y); float id = fHash(c + 0.37); if (id > fill) continue;
      float r = 0.30 + 0.30 * fHash(c + 5.1), a = 6.2832 * fHash(c + 9.7); vec2 d = vec2(x, y) + 0.5 + 0.55 * (vec2(fHash(c + 1.3), fHash(c + 2.9)) - 0.5) - f; d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d * vec2(1.0, 1.0 + 0.7 * fHash(c + 7.7));
      float q = length(d) / r, h = 1.0 - q * q; if (h > best.x) best = vec3(h, id / max(fill, 1e-3), best.z); best.z = min(best.z, smoothstep(0.75, 1.35, q));
    }
    return best;
  }
  vec3 lStoneTone(float id) { vec3 a = vec3(0.205, 0.200, 0.190), b = vec3(0.125, 0.125, 0.130), c = vec3(0.265, 0.215, 0.165), d = vec3(0.36, 0.345, 0.315), e = vec3(0.165, 0.110, 0.085); float k = fract(id * 7.31); return k < 0.34 ? a : k < 0.6 ? b : k < 0.8 ? c : k < 0.9 ? d : e; }`;

// Plajın payı en önce bulunur: bütünüyle kum ve çakıl olan yerde altındaki çayır ve orman tabanı hesaplanmaz (fBare). Gürültülerin payı ±0,53 m'dir; 1,3 m'nin üstü hiç plaj olmaz.
const GROUND_FIRST = /* glsl */ `
        float lBig = 0.0, lMid = 0.0;
        if (vFW.y < 1.3) {
          vec2 gp = vFW.xz; float kg = 1.0 - smoothstep(0.08, 0.3, fPx), kh = 1.0 - smoothstep(0.02, 0.07, fPx), eg = 0.5, eh = 0.5; lBig = fNoise(gp * 0.16 + 3.0); lMid = fNoise(gp * 0.7 + 9.0);
          if (kg > 0.0) eg = mix(0.5, fNoise(gp * 3.1), kg); if (kh > 0.0) eh = mix(0.5, fNoise(gp * 13.0) * 0.6 + fNoise(gp * 41.0) * 0.4, kh);
          lBeach = 1.0 - smoothstep(0.62, 0.72, vFW.y + 0.34 * (lBig - 0.5) + 0.20 * (lMid - 0.5) + 0.22 * (eg - 0.5) + 0.30 * (eh - 0.5)); fBare = lBeach < 1.0;
        }`;

const GROUND = /* glsl */ `
  { vec3 wN = inverseTransformDirection(normalize(vNormal), viewMatrix); vec2 gp = vFW.xz; float y = vFW.y, big = lBig, mid = lMid, beach = lBeach;
    // ── Plaj ── kum, iri çakıl kuşakları, suyun bıraktığı çöp çizgisi, ıslak bant, suyun altındaki dip
    if (beach > 0.0) {
      float g1 = fNoise(gp * 37.0) * 0.55 + fNoise(gp * 97.0) * 0.45, kF = 1.0 - smoothstep(0.004, 0.02, fPx), kS = 1.0 - smoothstep(0.02, 0.085, fPx), kM = 1.0 - smoothstep(0.05, 0.22, fPx);
      vec3 sand = mix(vec3(0.205, 0.180, 0.138), vec3(0.315, 0.278, 0.212), 0.3 + 0.7 * mid) * (0.86 + 0.28 * big); sand *= mix(1.0, 0.70 + 0.60 * g1, kF); float H = 0.004 * g1 + 0.03 * fNoise(gp * 2.6) * kM;
      float stony = smoothstep(0.36, 0.66, 0.55 * fNoise(gp * vec2(0.21, 0.5) + 21.0) + 0.45 * big + 0.35 * exp(-pow((y - 0.10) / 0.13, 2.0)) - 0.10);
      vec3 far = mix(vec3(0.19, 0.18, 0.165), sand, 0.35); vec3 col = mix(sand, far * (0.8 + 0.4 * mid), stony * (1.0 - kS) * 0.8);
      if (kS > 0.0) {
        vec3 s3 = lStones(gp * 19.0 + 4.0, 0.25 + 0.6 * stony); float a3 = smoothstep(0.02, 0.16, s3.x) * kF; col = mix(col * mix(1.0, 0.62 + 0.38 * s3.z, kF * step(0.01, s3.y + a3)), lStoneTone(s3.y) * (0.75 + 0.5 * g1), a3); H = mix(H, 0.006 + 0.012 * s3.x, a3);
        float w2 = kS * smoothstep(0.012, 0.03, fPx + 0.03 * step(y, -0.05)), w1 = kM * smoothstep(0.018, 0.04, fPx + 0.04 * step(y, -0.05));
        if (w2 * stony > 0.0) { vec3 s2 = lStones(mat2(0.8, 0.6, -0.6, 0.8) * gp * 8.3, 0.45 * stony); float a2 = smoothstep(0.02, 0.12, s2.x) * w2; col = mix(col * mix(1.0, 0.50 + 0.50 * s2.z, kS), lStoneTone(s2.y + 0.13) * (0.70 + 0.35 * fNoise(gp * 23.0 + s2.y * 40.0) + 0.3 * g1) + 0.02, a2 * 0.7); H = mix(H, 0.010 + 0.012 * sqrt(max(s2.x, 0.0)), a2); }
        if (w1 * stony > 0.0) { vec3 s1 = lStones(mat2(0.6, -0.8, 0.8, 0.6) * gp * 3.4 + 7.0, 0.25 * stony * stony); float a1 = smoothstep(0.02, 0.08, s1.x) * w1; col = mix(col * mix(1.0, 0.45 + 0.55 * s1.z, kM), lStoneTone(s1.y + 0.41) * (0.62 + 0.45 * fNoise(gp * 9.0 + s1.y * 30.0) + 0.32 * g1) + 0.03, a1 * 0.6); H = mix(H, 0.015 + 0.02 * sqrt(max(s1.x, 0.0)), a1); }
      }
      col *= mix(1.0, 0.45, smoothstep(0.08, 0.5, fPx));   // karşı kıyı: ıslak taş ve ağaç gölgesi, parlak bir şerit değil
      // Çöp çizgisi: iğne, kabuk, ot kırıntısı; suyun en son çıktığı yer.
      float line = exp(-pow((y - 0.205 - 0.05 * (big - 0.5) - 0.03 * (mid - 0.5)) / 0.016, 2.0)) * smoothstep(0.35, 0.6, fNoise(gp * 5.3) * 0.6 + fNoise(gp * 17.0) * 0.4);
      col = mix(col, vec3(0.075, 0.052, 0.032) * (0.7 + 0.8 * g1), line * 0.8);
      // Islaklık: suyun uzandığı yerin biraz üstüne kadar; taşlar parlar, kum koyulaşır.
      float reach = lSwash(gp) + 0.02, wet = 1.0 - smoothstep(reach, reach + 0.075 + 0.03 * mid, y); lWet = wet * beach;
      col *= mix(vec3(1.0), vec3(0.42, 0.40, 0.40), wet);
      if (y < 0.0) { // dip: berrak suda taşlar seçilir, derine indikçe yeşile döner; üstünde oynaşan ışık ağı
        vec2 cq = gp * 1.7; float c1 = abs(fNoise(cq + uLakeT * vec2(0.23, 0.17)) - 0.5) + abs(fNoise(cq * 1.6 - uLakeT * vec2(0.19, 0.26) + 5.0) - 0.5), net = pow(clamp(1.0 - 2.4 * c1, 0.0, 1.0), 3.0);
        col = mix(col, col * vec3(0.72, 0.85, 0.55) + vec3(0.006, 0.012, 0.003), smoothstep(-0.15, -0.9, y)); col *= (1.0 + 2.2 * net * smoothstep(-0.02, -0.18, y) * kM) * exp(y * vec3(1.25, 0.30, 0.34)) * 1.35;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, col, beach); float keep = max(kS, kM * 0.8); fFine = mix(fFine * fK, H * keep, beach); fK = mix(fK, 1.0, beach); fBump *= 1.0 - beach;
    }
    // Kıyının gerisi: seyrek otun altındaki toprak; ince ayrıntı söndüğünde bile öbek öbek kalır.
    float bk = (1.0 - beach) * (1.0 - smoothstep(4.0, 9.0, y));
    if (bk > 0.0) { float q1 = fNoise(gp * 1.9 + 13.0), q2 = 1.0 - smoothstep(0.03, 0.12, fPx), q3 = 1.0 - smoothstep(0.012, 0.04, fPx); q2 = q2 > 0.0 ? mix(0.5, fNoise(gp * 7.0), q2) : 0.5; q3 = q3 > 0.0 ? mix(0.5, fNoise(gp * 21.0), q3) : 0.5;
      vec3 soil = mix(vec3(0.085, 0.066, 0.042), vec3(0.16, 0.128, 0.082), q2) * (0.6 + 0.8 * q3), turf = mix(vec3(0.050, 0.068, 0.022), vec3(0.135, 0.150, 0.052), 0.5 * q2 + 0.5 * q3); diffuseColor.rgb = mix(diffuseColor.rgb, mix(turf, soil, smoothstep(0.42, 0.62, 0.65 * q1 + 0.35 * q2)), bk * 0.75); }
    // ── Yamaç ve dağ ── düzlükte dünya düzleminden, dikte yan yüzden okunur: hiçbir eğimde uzamaz
    float fine2 = 1.0 - smoothstep(4.0, 26.0, fPx);
    if (y > 6.0) {
      vec2 sp = abs(wN.x) > abs(wN.z) ? vec2(vFW.z, y * 1.15) : vec2(vFW.x, y * 1.15); float bed = y * 0.055 + 0.9 * fNoise(sp * 0.012), px3 = length(dFdx(vFW)) + length(dFdy(vFW));
      float r1 = fNoise(sp * 0.021 + 4.0), r2 = fNoise(sp * 0.075 + 9.0), r3 = mix(0.5, fNoise(sp * 0.31), 1.0 - smoothstep(0.8, 3.0, px3)), st = mix(0.5, fNoise(vec2(bed * 7.0, sp.x * 0.012)), 1.0 - smoothstep(4.0, 16.0, px3)), crack = smoothstep(0.0, 0.10, abs(r2 - 0.5) + 0.25 * abs(r3 - 0.5));
      float sl = wN.y + 0.16 * (r2 - 0.5) + 0.14 * (r1 - 0.5), steep = 1.0 - smoothstep(0.66, 0.80, sl), high = smoothstep(210.0, 330.0, y + 110.0 * (r1 - 0.5));
      vec3 stone = mix(vec3(0.105, 0.105, 0.112), vec3(0.270, 0.258, 0.240), 0.45 * r1 + 0.35 * st + 0.2 * r3) * (0.5 + 0.5 * crack) * (0.8 + 0.4 * r2), alp = mix(vec3(0.085, 0.098, 0.042), vec3(0.165, 0.148, 0.078), r2) * (0.75 + 0.5 * r3), scree = vec3(0.215, 0.205, 0.192) * (0.7 + 0.6 * r3);
      vec3 hi = mix(alp, scree, smoothstep(0.42, 0.7, 0.6 * r1 + 0.4 * r2 + 0.25 * high)); diffuseColor.rgb = mix(diffuseColor.rgb, hi, high * (1.0 - vCover)); diffuseColor.rgb = mix(diffuseColor.rgb, stone, max(steep, 0.0) * smoothstep(20.0, 60.0, y) * (1.0 - 0.6 * vCover));
      fFine = mix(fFine, (1.6 * r2 + 0.7 * r3 + 1.1 * st + 2.2 * crack) * smoothstep(0.3, 1.0, steep + 0.35 * high), smoothstep(20.0, 60.0, y)); fK = mix(fK, 1.0, smoothstep(20.0, 60.0, y));
      // Doruk karı: mevsimle inen sınır; dik yüz tutmaz.
      float sn = smoothstep(uLake.y - 45.0, uLake.y + 45.0, y + 150.0 * (r1 - 0.5) + 60.0 * (r2 - 0.5)) * smoothstep(0.50, 0.70, wN.y + 0.22 * (r3 - 0.5) + 0.16 * (r2 - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.845, 0.90), sn); fFine *= 1.0 - 0.75 * sn;
    }
  }`;

/** Suyun malzemesi: ayna (yarı çözünürlükte ikinci görüş) + çözümsel dalga; sığda dibi gösterir, kıyıda köpük bırakır. */
function lakeWater(u, { U, hTex, grid, sunDir, seasonal, WATER_SEASON, SEASON_PARS, SNOW_GROUND, FOG, SHAFT }) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...U, ...u, uSunDir: { value: sunDir }, uSunColor: { value: new THREE.Color() }, tHeight: { value: hTex }, uGrid: { value: grid }, tMirror: { value: null }, uMirrorVP: { value: new THREE.Matrix4() }, uMirror: { value: new THREE.Vector4(960, 540, 2, 0.001) } },
    vertexShader: /* glsl */ `varying vec3 vFW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); w.y += 0.004; vFW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vFW; uniform float uTime; uniform vec3 uSunDir, uSunColor, uGrid; uniform vec4 uMirror; uniform mat4 uMirrorVP; uniform sampler2D tHeight, tMirror;
      ${NOISE}
      ${FOG}
      ${SHAFT}
      ${LAP}
      ${seasonal ? `${SEASON_PARS}${SNOW_GROUND.replace('uniform vec3 uSunW;', '')}` : `vec3 fNoiseD(vec2 p) { vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0); float a = fHash(i), b = fHash(i + vec2(1.0, 0.0)), c = fHash(i + vec2(0.0, 1.0)), d = fHash(i + vec2(1.0, 1.0)), k = a - b - c + d; return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx)); }`}
      float fLand(vec2 xz) { return texture2D(tHeight, asinh(xz * uGrid.z / uGrid.x) / uGrid.y * 0.5 + 0.5).r; }
      // Halka halka yayılan dalga: → eğim (merkezden dışa). age sn, r uzaklık.
      float lRing(float r, float age, float speed, float k) { float x = r - age * speed; return sin(x * k) * exp(-x * x * k * k * 0.06) * exp(-age * 0.9) * smoothstep(0.0, 0.12, age); }
      void main() {
        vec2 p = vFW.xz; float t = uTime, px = length(dFdx(p)) + length(dFdy(p)); vec3 V = cameraPosition - vFW; float d = length(V); V /= d;
        float bed = fLand(p), sw = lSwash(p), depth = sw - bed; if (depth < 0.0) discard;
        // Rüzgâr lekeleri: ayna gibi durgun yerler ile kırışık bantlar; uzakta suyun üstünde açık ve koyu şeritler olarak görünür.
        float gust = smoothstep(0.34, 0.68, fNoise(p * vec2(0.013, 0.034) + t * vec2(0.012, 0.004)) * 0.62 + fNoise(p * vec2(0.05, 0.12) - t * vec2(0.02, 0.01)) * 0.38), amp = (0.30 + 0.95 * gust) * uLake.w * smoothstep(0.0, 0.7, depth);
        float pm = d * uMirror.w, pz = pm / max(V.y, 0.015), foot = sqrt(pm * pz) * 1.2, rough = 1.2e-5; vec2 s = vec2(0.0); mat2 M = mat2(0.94, 0.34, -0.34, 0.94); float fq = 0.42, a = 0.021;
        vec2 q = p; for (int i = 0; i < 6; i++) { vec2 e = vec2(0.62, 1.0); float k = 1.0 - smoothstep(0.16, 0.62, fq * foot); vec3 n = vec3(0.0); if (k > 0.0) n = fNoiseD(q * e * fq + t * (0.32 + 0.30 * float(i)) * vec2(0.5, 0.85) * (i % 2 == 0 ? 1.0 : -0.8)); vec2 g = n.yz * e;
          for (int j = 0; j < i; j++) g = g * M; float lo = i == 0 ? 0.1 : i == 1 ? 0.35 : 1.0; s += g * a * k * amp * lo; rough += (1.0 - k * k) * a * a * amp * amp * 0.55; q = M * q; fq *= 2.17; a *= 0.93; }
        // Kıyıya yürüyen küçük dalgalar: tepe çizgisi derinliği izler, sığlaştıkça dikleşir ve köpürür.
        float foam = 0.0, sh = (1.0 - smoothstep(0.08, 0.32, depth)) * uLake.x * (1.0 - smoothstep(0.03, 0.22, px));
        if (sh > 0.0) { vec2 gd = vec2(fLand(p + vec2(0.35, 0.0)) - bed, fLand(p + vec2(0.0, 0.35)) - bed) / 0.35; gd /= max(length(gd), 1e-3); float ph = 9.5 * sqrt(max(depth, 0.0)) + t * 1.15 + 5.0 * fNoise(p * 0.23) + 1.6 * fNoise(p * 0.9), c = sin(ph), crest = smoothstep(0.55, 1.0, c) * (0.4 + 0.6 * fNoise(p * vec2(0.35, 0.2) + t * 0.05));
          s += gd * cos(ph) * 0.055 * sh * smoothstep(0.0, 0.05, depth); foam = crest * (1.0 - smoothstep(0.02, 0.13, depth)) * smoothstep(0.42, 0.62, fNoise(p * 7.0 + t * 0.2) * 0.55 + fNoise(p * 19.0 - t * 0.3) * 0.45 + 0.12 * crest); }
        if (uLap.w > 0.0) { vec2 dr = p - uLap.xy; float lr = length(dr); s += dr / max(lr, 1e-3) * uLap.w * 0.09 * exp(-lr * 2.0) * sin(lr * 30.0 - uLap.z * 6.2832) * smoothstep(0.0, 0.08, lr); } // içen hayvanın ağzından yayılan halkalar
        // Balık halkaları: seyrek hücrelerde, kendi saatinde. Yağmurda bütün yüzey küçük halkalarla dolar.
        if (px < 0.12) { vec2 c = floor(p / 13.0); float id = fHash(c + 41.0), per = 8.0 + 9.0 * fHash(c + 3.0), ag = mod(t + per * id * 7.0, per), n = floor((t + per * id * 7.0) / per); vec2 o = (c + 0.25 + 0.5 * vec2(fHash(c + n), fHash(c + n + 9.0))) * 13.0, r = p - o; float l = length(r); if (id < 0.42 && ag < 5.0) s += r / max(l, 1e-3) * lRing(l, ag, 0.42, 17.0) * 0.16 * smoothstep(0.5, 1.2, depth);
          if (uLake.z > 0.0) for (int i = 0; i < 2; i++) { vec2 w = p * (i == 0 ? 2.4 : 3.7) + float(i) * 7.7, cc = floor(w); float h = fHash(cc + 5.0), T = t * (1.5 + h) + h * 9.0, nn = floor(T), af = T - nn; vec2 oo = cc + 0.25 + 0.5 * vec2(fHash(cc + nn * 1.7), fHash(cc + nn * 2.3 + 4.0)), rr = (w - oo) / (i == 0 ? 2.4 : 3.7); float ll = length(rr); s += rr / max(ll, 1e-3) * lRing(ll, af * 0.7, 0.24, 60.0) * 0.55 * step(h, uLake.z) * (1.0 - smoothstep(0.02, 0.09, px)); } }
        vec3 N = normalize(vec3(-s.x, 1.0, -s.y)); float sig = sqrt(rough), nv = max(dot(N, V), 0.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * pow(sig, 1.5));
        // Yansıma: bükülmüş ışının gittiği noktanın aynadaki yeri; pikselden küçük dalgalar düşeyde uzayan bir bulanıklığa döner.
        vec3 R = reflect(-V, N); R.y = max(abs(R.y), 0.004); float reach = min(60.0, 3.0 + 0.8 * d); vec4 mc = uMirrorVP * vec4(vFW + R * reach, 1.0); vec2 uv = mc.xy / mc.w * 0.5 + 0.5;
        float blur = min(0.09, 1.7 * sig * reach / (d + reach) * uMirror.z * 0.5 + 0.0006), lod = log2(max(1.0, blur * uMirror.y * 0.55)); vec3 refl = vec3(0.0); float ws = 0.0;
        for (int i = -3; i <= 3; i++) { float x = float(i) / 3.0, w = exp(-2.2 * x * x); refl += min(textureLod(tMirror, clamp(uv + vec2(0.0, x * blur), 0.002, 0.998), lod).rgb, vec3(6.0)) * w; ws += w; } refl /= ws;
        vec3 up = textureLod(uSkyCube, vec3(0.0, 1.0, 0.0), 5.0).rgb, light = min(up, vec3(uFogMax)) * 0.9 + uSunColor * max(uSunDir.y, 0.0) * 0.32;
        // Gövde: sığda dip görünür (alttaki arazi), derinde saçılan mavi-yeşil.
        float gz = 1.0 - V.y, tr = exp(-depth * (0.65 + 2.2 * gz * gz * gz)); vec3 body = mix(vec3(0.020, 0.062, 0.058), vec3(0.008, 0.034, 0.044), smoothstep(0.3, 5.0, depth)) * light;
        vec3 col = refl * F + body * (1.0 - tr) * (1.0 - F); float alpha = 1.0 - tr * (1.0 - F);
        // Güneş (gece ay) yolu: dalga eğimlerinin dağılımından. Yakında çözülen dalgacıklarda tek tek pırıltı, uzakta kesintisiz parlak yol.
        vec3 h = normalize(V + uSunDir); vec2 sh2 = -h.xz / max(h.y, 0.05) - vec2(s.x, s.y) * -1.0 * -1.0; float vr = rough * 2.2 + 0.0006, D = exp(-dot(sh2, sh2) / (2.0 * vr)) / (6.2832 * vr); float gf = log2(0.42 / max(foot, 1e-4)), g0 = clamp(floor(gf), -4.0, 6.0), gs = exp2(g0); vec2 gq = p * vec2(0.75, 1.0) + vec2(t * 0.11, t * 0.17); float gn = mix(fNoise(gq * gs + vec2(0.0, t * 1.3)), fNoise(gq * gs * 2.0 - vec2(0.0, t * 1.7)), clamp(gf - g0, 0.0, 1.0)); D *= 0.10 + 2.6 * smoothstep(0.42, 0.78, gn); float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, h), 0.0), 5.0);
        vec3 gl = uSunColor * Fh * D / (4.0 * max(V.y, 0.10) * pow(max(h.y, 0.2), 4.0)) * step(0.0, uSunDir.y) * smoothstep(0.0, 0.3, depth); float gm = max(gl.r, max(gl.g, gl.b)); gl *= uGlit / (uGlit + gm); col += gl; alpha = min(1.0, alpha + 0.4 * min(1.0, gm));
        // Köpük: kıyı çizgisindeki ince dantel ve kırılan tepeler.
        float lace = smoothstep(0.0, 0.0025, depth) * (1.0 - smoothstep(0.004, 0.017, depth)) * (0.35 + 0.65 * smoothstep(0.35, 0.65, fNoise(p * 11.0) * 0.6 + fNoise(p * 29.0) * 0.4)) * uLake.x * (1.0 - smoothstep(0.05, 0.25, px)); foam = clamp(foam * 0.8 + lace * 0.75, 0.0, 0.9);
        col = mix(col, vec3(0.62, 0.65, 0.66) * (light * 0.9 + uSunColor * max(uSunDir.y, 0.05) * 0.2), foam); alpha = mix(alpha, 1.0, foam);
        ${seasonal ? `vec3 land = refl; float hit = 1.0; ${WATER_SEASON.replaceAll('uSunColor', '(uSunColor * 0.2)').replace('float fSnow = 0.0;', 'float fSnow = 0.0, wasA = alpha;').replace('col = mix(col, mix(iceC, snC, cov), ice);', 'col = mix(col, mix(iceC, snC, cov), ice); alpha = mix(alpha, 1.0, ice);')}` : ''}
        gl_FragColor = vec4(fFog(col / max(alpha, 0.02), vFW) * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`.replace('uniform vec4 uMirror;', 'uniform vec4 uMirror; uniform float uGlit;').replace(' * -1.0 * -1.0', ''),
  });
}

// Günün saati: güneş (gece ay), sis, gök, su. key: pozlama hedefi, face: yüzün hedef parlaklığı, soft: oyuncuya düşen güneşin yumuşaklığı (bkz. worlds.js).
const TIMES = {
  dawn: { sun: [9, 96], sunColor: '#ffc089', fog: { haze: 0.00020, mist: 0.006, falloff: 0.34, base: 0.2, patchy: 0.75, tint: [0.62, 0.68, 0.82], tintSun: [1.0, 0.78, 0.6] }, sky: { stars: 0 }, clouds: 0.5, bounce: { color: '#c9b6a4', gain: 0.15, sky: 1, glow: 1.3 }, glit: 5, wind: 0.55, key: 0.17, face: 0.56, fill: ['#e6ecfa', 0.4], soft: [0.45, 0.8] },
  day: { sun: [40, 80], sunColor: '#fff0da', fog: { haze: 0.00026, mist: 0, falloff: 0.05, base: 0, tint: [0.80, 0.84, 0.92] }, sky: { stars: 0 }, clouds: 0.62, bounce: { color: '#e6cfa4', gain: 0.6, sky: 0.8, glow: 1.4 }, glit: 3, wind: 1, key: 0.19, face: 0.64, fill: ['#eef3ff', 0.4], soft: [0.2, 0.85] },
  dusk: { sun: [4.8, 212], sunColor: '#ffa260', fog: { haze: 0.00016, mist: 0.0005, falloff: 0.12, base: 0, patchy: 0.4, tint: [0.60, 0.66, 0.84], tintSun: [1.0, 0.80, 0.62] }, sky: { stars: 0.5, rayleigh: 2.0, knee: 0.5 }, clouds: 0.66, bounce: { color: '#c7a68c', gain: 0.1, sky: 1.15, glow: 1.5 }, glit: 1.6, wind: 0.8, key: 0.13, face: 0.5, fill: ['#e4e6f8', 0.42], soft: [0.55, 0.5] },
  night: { sun: [13, 198], sunColor: '#b4c8ff', fog: { haze: 0.00010, mist: 0.001, falloff: 0.16, base: 0, patchy: 0.5, tint: [0.42, 0.48, 0.66] }, sky: { stars: 1, moon: 1, disc: 0, rayleigh: 0.25, mie: 0.0006 }, clouds: 0.34, bounce: { color: '#8fa2cc', gain: 0, sky: 1, glow: 0.6 }, glit: 0.7, wind: 0.7, key: 0.06, face: 0.37, fill: ['#dfe6fb', 0.34], soft: [0.35, 0.8] },
};
export const LAKE_TIMES = Object.keys(TIMES);
const SNOWLINE = { spring: 330, summer: 470, autumn: 390, winter: 120 };

/**
 * Göl kıyısı. renderer, width, height · seed (sayı) · time: 'dawn' | 'day' | 'dusk' | 'night' · season (createForest'teki gibi) · shore: 'jetty' | 'boat' | 'wild' (yoksa tohumdan) ·
 * trees: 'mixed' | 'broadleaf' | 'conifer' · birds (adet, 0 kapatır) · rain (0…1: su yüzeyinde damla halkaları) · createForest'in öteki seçenekleri.
 * → createForest'in döndürdüğü nesne + { origin, obstacles, waterLevel, time, preset, dist(x, z), shore }.
 */
export function createLake({ renderer, width = 1920, height = 1080, seed = 1, time = 'day', season = null, shore = null, trees = 'conifer', birds = 9, rain = 0, sunColor = null, quality = 'high', fog = {}, sky = {}, clouds, sun, shadow = {}, bounce = {}, wind, ...rest } = {}) {
  const T = TIMES[time]; if (!T) throw new Error(`Set "lake": unknown time "${time}" (known: ${LAKE_TIMES.join(', ')})`);
  if (shore != null && !LAKE_SHORES.includes(shore)) throw new Error(`Set "lake": unknown shore "${shore}" (known: ${LAKE_SHORES.join(', ')})`);
  const land = lakeLand(seed), R = mulberry32(seed * 977 + 31), kind = shore ?? LAKE_SHORES[Math.floor(R() * 3)], side = R() < 0.5 ? -1 : 1, name = Array.isArray(season) ? season[season[2] > 0.5 ? 1 : 0] : season ?? 'summer', snowline = SNOWLINE[name] ?? SNOWLINE.summer;
  const frozen = name === 'winter' ? 0 : 1, U = { uLakeT: { value: 0 }, uLake: { value: new THREE.Vector4(frozen, snowline, rain, wind?.[1] ?? T.wind) }, uGlit: { value: T.glit }, uLap: { value: new THREE.Vector4(0, 0, 0, 0) } };
  // Kıyının bitkisi: saz öbekleri iki yanda, sığda; ot kumdan sonra başlar; taş suya yakın sık.
  const D = land.dist, front = (x, z) => sstep(5.5, 8.5, Math.abs(x)) + (z < SHORE_Z - 9 ? 1 : 0), drift = [];
  { const s = -side, x = s * (6.6 + 1.5 * R()); drift.push([x, land.line(x) + 1.5, 0.3 * (R() - 0.5) + (s > 0 ? 0.35 : Math.PI - 0.35), 0.95, 0]); if (kind === 'wild') drift.push([side * 8.2, land.line(side * 8.2) + 0.7, side > 0 ? 0.5 : Math.PI - 0.5, 1.2, 0]); for (let i = 0; i < 5; i++) { const q = (R() < 0.5 ? -1 : 1) * (18 + 40 * R()); let z = SHORE_Z; for (let j = 0; j < 40 && D(q, z) < 0.8; j++) z += 0.8; for (let j = 0; j < 60 && D(q, z) > 1.8; j++) z -= 0.8; drift.push([q, z, R() * TAU, 0.8 + 0.6 * R(), 0]); } }
  const forest = createForest({
    trees, scatter: 1, undergrowth: 1, segments: 450, radius: 2400, inner: 420, farSpacing: 13, lod: [32, 46, 150, 200], motes: 0, flora: 0.7,
    ...rest, renderer, width, height, seed, season, quality, sun: sun ?? T.sun, sunColor: sunColor ?? T.sunColor, clouds: clouds ?? T.clouds, sky: { lit: true, ...T.sky, ...sky }, fog: { ...T.fog, ...fog }, rays: { gain: 0 }, shadow: { span: 90, size: 2048, thin: 0.35, ...shadow }, bounce: { ...T.bounce, ...bounce }, wind: wind ?? [235, T.wind],
    land: {
      k: 6, height: land.height, cover: land.cover, mirror: true, uniforms: U, flowerY: 0.95, ground: { pars: GROUND_PARS, first: GROUND_FIRST, color: GROUND, season: (s) => s.replace('uSeason.w * 0.6)', 'uSeason.w * 0.6 * (1.0 - lBeach))').replace('uSeason2.y * 0.85)', 'uSeason2.y * 0.85 * (1.0 - lBeach))').replace('smoothstep(0.3, 1.2, vFW.y);', 'smoothstep(0.1, 0.8, vFW.y) * (1.0 - 0.45 * lBeach);'), rough: '\nroughnessFactor = mix(roughnessFactor, 0.42, lWet * (1.0 - smoothstep(0.03, 0.25, fPx)));' },
      rockPars: LAP, rock: ' { float lw = lSwash(vFW.xz) + 0.03, wk = 1.0 - smoothstep(lw, lw + 0.09, vFW.y); diffuseColor.rgb *= mix(1.0, 0.46, wk); fMoss *= smoothstep(0.12, 0.45, vFW.y) * (0.25 + 0.5 * fNoise(vFW.xz * 6.0 + vFW.y * 5.0)); }',
      water: (o) => lakeWater(U, o),
      shore: {
        drift, keep: (x, z) => Math.hypot(x, z) < 11,
        pebble: (c, y, x, z) => (y > 0.62 || y < -0.75 ? 0 : 0.34 + 0.66 * sstep(0.42, 0.6, fbm(x * 0.17 + 21, z * 0.4, 2))),
        reed: (c, y, x, z) => (y > 0.07 || y < -0.62 ? 0 : sstep(0.5, 0.6, fbm(x * 0.055 + 31, z * 0.055 + seed, 2)) * 0.85 * Math.min(1, front(x, z)) * (kind !== 'wild' && Math.abs(x - side * 7.8) < 2.6 && z > -20 ? 0 : 1)),
        grass: (p, x, z, y) => (y < 0.5 ? 0 : p * sstep(0.5, 0.95, y) * 0.9), 'grass-far': (p, x, z, y) => (y < 0.62 ? 0 : p * sstep(0.62, 1.05, y)), fern: (p, x, z, y) => (y < 0.9 ? 0 : p * 0.8),
        stone: (p, x, z, y) => (y < -0.5 ? 0 : y < 0.6 ? 0.34 : p),
      },
    },
  });
  const scene = forest.scene, H = forest.heightAt, obstacles = [], wood = [];
  for (const [x, z, a, s] of drift.slice(0, kind === 'wild' ? 2 : 1)) for (const u of [-0.32, 0.05, 0.4]) obstacles.push({ x: x + Math.cos(a) * 3.4 * s * u, z: z - Math.sin(a) * 3.4 * s * u, r: 0.35, h: 0.45, name: 'the driftwood' });
  if (kind === 'jetty') {
    const x = side * 8.1, z = land.line(x) + 1.7, j = createJetty({ seed, length: 12.5, snow: name === 'winter' }); j.position.set(x, 0, z); j.rotation.y = Math.PI + side * 0.10; scene.add(j); wood.push(j);
    for (let i = 0; i < 4; i++) obstacles.push({ x: x - Math.sin(side * 0.10) * i * 0.9, z: z - 0.4 - i * 0.9, r: 0.85, h: 0.5, name: 'the jetty' });
  } else if (kind === 'boat') {
    const x = side * 7.9, z = land.line(x) + 1.15, b = createRowboat({ seed, snow: name === 'winter' }), a = side * 0.55; b.position.set(x, Math.max(0.1, H(x, z)) + 0.02, z); b.rotation.set(0, a, 0); b.rotateX(0.045); b.rotateZ(side * 0.10); scene.add(b); wood.push(b);
    for (const u of [-1.4, -0.5, 0.5, 1.4]) obstacles.push({ x: x + Math.sin(a) * u, z: z + Math.cos(a) * u, r: 0.8, h: 0.8, name: 'the boat' });
  }
  for (const g of wood) g.userData.fog(forest.uniforms);
  const flock = birds > 0 && time !== 'night' ? createFlock({ count: birds, seed: seed + 5, from: [-150 + 90 * R(), 58 + 30 * R(), -330], velocity: [7.5, 0.25, -1.2], spread: [34, 9, 26], size: 1.7, color: time === 'day' ? '#2a2d33' : '#14131a', fog: forest.uniforms }) : null;
  if (flock) { flock.name = 'lake-birds'; scene.add(flock); }
  return {
    ...forest, scene, origin: [0, 0], obstacles, waterLevel: 0.05, time, preset: name === 'winter' ? { ...T, key: T.key * 1.45 } : T, dist: D, shore: kind,
    update(t, camera, opts = {}) { U.uLakeT.value = t; { const l = opts.lap; U.uLap.value.set(l ? l[0] : 0, l ? l[1] : 0, l ? l[2] : 0, l ? l[3] : 0); } flock?.update(t); forest.update(t, camera, opts); },
    dispose() { for (const g of wood) g.userData.dispose(); flock?.geometry.dispose(); flock?.material.dispose(); forest.dispose(); },
  };
}
