// Klasik reklamın fonu için çağdaş süsler: hepsi tek bir tam ekran gölgelendiricide çizilir, ışığa ve geometriye gerek yoktur.
//   gradient: marka renklerinde, ağır ağır kayan geniş renk lekeleri ve ince bir kumlanma
//   glass:    lekelerin önünde duran buzlu cam levhalar; ardındaki rengi kırar, kenarı ışık tutar
//   lines:    ince çizgili halkalar, yaylar ve artılar
//   paper:    köşelerden katman katman gelen, gölgeli kesme kâğıt
// Süs yazının arkasındadır: her renk, yazının üstünde okunacağı parlaklığa çekilir (bkz. tone). Zamanın ve tohumun saf işlevi.
import * as THREE from 'three';
import { outputDensity } from '../core/text.js';
import { mulberry32 } from 'vithree';
import { contrast, luma, mix } from './palettes.js';

export const BACKDROP_STYLES = ['gradient', 'glass', 'lines', 'paper'];

const COMMON = /* glsl */ `
  uniform vec3 uS0, uS1, uS2, uS3, uInk, uShade; uniform vec4 uSeed; uniform float uOutK;
  float dHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float dBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  mat2 dRot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
  // Renk lekeleri: p yarım kadraj yüksekliği biriminde, a kadrajın yarı eni.
  vec3 dBlobs(vec2 p, float a, float t, vec3 col, float k) {
    vec2 q = p + 0.16 * vec2(sin(p.y * 2.1 + t * 0.31 + uSeed.x), cos(p.x * 1.9 - t * 0.27 + uSeed.y));
    float r = 0.55 + 0.3 * min(a, 1.4);
    vec2 c0 = vec2(a * (-0.75 + 0.18 * sin(t * 0.21 + uSeed.x)), 0.62 + 0.14 * cos(t * 0.25)), c1 = vec2(a * (0.8 + 0.14 * cos(t * 0.19 + uSeed.y)), -0.55 + 0.16 * sin(t * 0.23)), c2 = vec2(a * (0.55 + 0.16 * sin(t * 0.17 + uSeed.z)), 0.85), c3 = vec2(a * -0.6, -0.9 + 0.12 * cos(t * 0.2 + uSeed.w));
    col = mix(col, uS0, k * exp(-dot(q - c0, q - c0) / (r * r)));
    col = mix(col, uS1, k * exp(-dot(q - c1, q - c1) / (r * r)));
    col = mix(col, uS2, 0.8 * k * exp(-dot(q - c2, q - c2) / (r * r * 0.6)));
    return mix(col, uS3, 0.7 * k * exp(-dot(q - c3, q - c3) / (r * r * 0.7)));
  }`;

const BODY = {
  gradient: /* glsl */ `
  vec3 deco(vec2 p, float a, float t, vec3 col) { return dBlobs(p, a, t, col, 0.85) + (dHash(floor(gl_FragCoord.xy / uOutK)) - 0.5) * 0.022; }`,
  glass: /* glsl */ `
  vec3 dBehind(vec2 p, float a, float t, vec3 col, float s) { // s: kenar yumuşaklığı; buzlu camın ardında geniş
    col = dBlobs(p, a, t, col, 0.7);
    vec2 c = vec2(a * 0.62 + 0.05 * sin(t * 0.4), 0.52 + 0.06 * cos(t * 0.33)), d = vec2(-a * 0.7 + 0.05 * cos(t * 0.36), -0.6 + 0.05 * sin(t * 0.41));
    col = mix(col, uS2, 0.85 * smoothstep(0.3 + s, 0.3 - s, length(p - c)));
    return mix(col, uS0, 0.85 * smoothstep(0.23 + s, 0.23 - s, length(p - d)));
  }
  vec3 deco(vec2 p, float a, float t, vec3 col) {
    vec3 bg = col, o = dBehind(p, a, t, bg, 0.004);
    for (int i = 0; i < 4; i++) {
      float f = float(i), side = i < 2 ? 1.0 : -1.0, k = mod(f, 2.0);
      vec2 c = vec2(side * a * (0.74 + 0.2 * k), side * (0.46 - 0.34 * k) + 0.035 * sin(t * 0.5 + f * 1.7 + uSeed.x)), b = vec2(0.13, 0.42 - 0.08 * k), q = dRot(0.42) * (p - c);
      float d = dBox(q, b, 0.05), w = fwidth(d), in_ = smoothstep(w, -w, d);
      o = mix(o, uShade, 0.28 * exp(-max(dBox(q + vec2(-0.02, 0.035), b, 0.05), 0.0) * 16.0) * (1.0 - in_));
      if (d < w) {
        float e = clamp(1.0 + d / 0.045, 0.0, 1.0); vec2 n = q / b; // kenara yaklaştıkça kırılma artar
        vec2 off = -0.07 * n * (0.25 + 1.6 * e * e);
        vec3 g = mix(dBehind(p + off * dRot(0.42), a, t, bg, 0.11), uInk, 0.07 + 0.05 * (n.y * 0.5 + 0.5));
        g = mix(g, uInk, 0.45 * smoothstep(0.012, 0.0, abs(d + 0.006)) * (0.35 + 0.65 * smoothstep(-0.6, 1.0, n.y - n.x)));
        o = mix(o, g, in_);
      }
    }
    return o + (dHash(floor(gl_FragCoord.xy / uOutK)) - 0.5) * 0.012;
  }`,
  lines: /* glsl */ `
  float dLine(float d, float w) { float f = fwidth(d); return smoothstep(w + f, w - f * 0.5, abs(d)); }
  vec3 deco(vec2 p, float a, float t, vec3 col) {
    col = mix(col, uS3, 0.25 * exp(-dot(p - vec2(a * 0.8, 0.7), p - vec2(a * 0.8, 0.7)) * 1.2));
    vec2 c = vec2(a * 0.92, 0.78), d = vec2(-a * 0.95, -0.88);
    float z = clamp(a * 0.7, 0.36, 1.0), r = length(p - c) / z, an = atan(p.y - c.y, p.x - c.x), s = length(p - d) / z, as_ = atan(p.y - d.y, p.x - d.x), k = 0.0;
    for (int i = 0; i < 6; i++) k = max(k, dLine(r - (0.24 + 0.1 * float(i)), 0.0016) * (0.8 - 0.1 * float(i)));
    for (int i = 0; i < 4; i++) k = max(k, dLine(s - (0.3 + 0.16 * float(i)), 0.0016) * (0.7 - 0.12 * float(i)));
    col = mix(col, uInk, 0.42 * k);
    // İki halkada gezen kalın yay ve ucundaki nokta.
    float g = mod(an - t * 0.35 + uSeed.x, 6.2831853), h = mod(as_ + t * 0.28 + uSeed.y, 6.2831853);
    col = mix(col, uS0, dLine(r - 0.54, 0.0055) * step(g, 1.5)); col = mix(col, uS1, dLine(s - 0.62, 0.0055) * step(h, 1.2));
    vec2 e = c + z * 0.54 * vec2(cos(t * 0.35 - uSeed.x + 1.5), sin(t * 0.35 - uSeed.x + 1.5)), f = d + z * 0.62 * vec2(cos(-t * 0.28 - uSeed.y), sin(-t * 0.28 - uSeed.y));
    col = mix(col, uS0, smoothstep(0.021, 0.018, length(p - e))); col = mix(col, uS1, smoothstep(0.021, 0.018, length(p - f)));
    // Artılar: karşı köşelerde küçük bir ızgara.
    vec2 m = p - vec2(0.18 - a, 0.84), n = p - vec2(a - 0.18, -0.84), q = p.y > 0.0 ? m : n, u = mod(q + 0.04, 0.08) - 0.04;
    float in_ = step(max(abs(q.x), abs(q.y)), 0.1), pl = max(step(abs(u.x), 0.0016) * step(abs(u.y), 0.012), step(abs(u.y), 0.0016) * step(abs(u.x), 0.012));
    return mix(col, uInk, 0.5 * pl * in_);
  }`,
  paper: /* glsl */ `
  vec3 dSheet(vec3 o, float h, vec3 c, float n) { // h > 0: kâğıdın içi
    float w = fwidth(h);
    o = mix(o, uShade, 0.42 * exp(-max(-h, 0.0) * 13.0) * step(h, 0.0));
    vec3 k = c * (0.985 + 0.03 * n) + uInk * 0.05 * smoothstep(0.012, 0.0, h);
    return mix(o, k, smoothstep(-w, w, h));
  }
  vec3 deco(vec2 p, float a, float t, vec3 col) {
    float n = dHash(floor(gl_FragCoord.xy / (2.0 * uOutK))), m = min(a, 1.25);
    vec3 o = col;
    for (int i = 0; i < 4; i++) {
      float f = float(i), g = f * 0.17, k = 1.0 + 0.02 * sin(t * 0.5 + f);
      vec2 u = p - vec2(a, 1.0), v = p + vec2(a, 1.0);
      float x = atan(u.y, u.x) * 3.0, y = atan(v.y, v.x) * 3.0;
      float ru = (0.98 - g) * k * m * 0.78 + 0.05 * sin(x * 1.7 + f * 1.9 + uSeed.x + t * 0.12) + 0.025 * sin(x * 3.1 - f + uSeed.y), rv = (1.02 - g) * k * m * 0.78 + 0.055 * sin(y * 1.6 - f * 2.1 + uSeed.z - t * 0.1) + 0.022 * sin(y * 3.4 + f + uSeed.w);
      vec3 c = i == 0 ? mix(col, uS3, 0.35) : i == 1 ? mix(col, uS1, 0.65) : i == 2 ? uS1 : uS0, e = i == 0 ? mix(col, uS2, 0.35) : i == 1 ? mix(col, uS0, 0.65) : i == 2 ? uS0 : uS2;
      o = dSheet(o, ru - length(u), c, n); o = dSheet(o, rv - length(v), e, n);
    }
    return o + (n - 0.5) * 0.01;
  }`,
};

const hsl = (c) => new THREE.Color(c).getHSL({}, THREE.SRGBColorSpace), hex = (h, s, l) => `#${new THREE.Color().setHSL(h, s, l, THREE.SRGBColorSpace).getHexString()}`;
/** Rengi, tonunu koruyarak, üstündeki yazı en az `min` karşıtlıkla okunana kadar koyultur (koyu yazıda açar). Beyaz ve gri, fonun kendi tonuna döner: yoksa leke kirli görünür. */
function tone(c, text, bg, min) {
  const light = luma(text) >= 0.5, b = hsl(bg); let { h, s, l } = hsl(c);
  if (s < 0.2 || l > 0.93 || l < 0.08) { h = b.h; s = b.s * 0.85; l = light ? Math.min(0.62, b.l + 0.18) : Math.max(0.6, b.l + 0.06); }
  for (let k = 0; k < 40 && contrast(hex(h, s, l), text) < min; k++) l = Math.min(1, Math.max(0, l + (light ? -0.02 : 0.02)));
  return hex(h, s, l);
}

/** Seçilen süsün gölgelendirici parçası: { glsl: deco(p, a, t, col), uniforms }. colors: süs renkleri, bg: [üst, alt], text: yazının rengi. */
export function backdropStyle(kind, { colors, bg, text, seed = 21 }) {
  const R = mulberry32(Math.round(Number(seed) || 0) * 7919 + 5), light = luma(text) >= 0.5, base = contrast(bg[0], text) >= contrast(bg[1], text) ? bg[0] : bg[1], deep = light ? mix(base, '#000000', 0.25) : mix(base, '#ffffff', 0.25);
  const mid = mix(bg[0], bg[1], 0.5), pull = { gradient: 0.3, glass: 0.2, lines: 0, paper: 0.12 }[kind];
  const list = colors.map((c) => mix(tone(c, text, mid, kind === 'lines' ? 1.4 : 3.2), mid, pull)), at = (i) => new THREE.Color(list[i % list.length]);
  return {
    glsl: COMMON + BODY[kind],
    uniforms: { uOutK: outputDensity, uS0: { value: at(0) }, uS1: { value: at(1) }, uS2: { value: at(2) }, uS3: { value: new THREE.Color(mix(list[0], mid, 0.5)) }, uInk: { value: new THREE.Color(text) }, uShade: { value: new THREE.Color(mix(deep, '#000000', light ? 0.75 : 0.45)) }, uSeed: { value: new THREE.Vector4(R() * 6.28, R() * 6.28, R() * 6.28, R() * 6.28) } },
  };
}
