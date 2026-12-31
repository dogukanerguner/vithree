// Yüzey becerileri: temel renk, prosedürel doku, normal haritası, malzeme ve PBR, interior mapping, ıslak zemin (yağmur halkaları), düzlem yansıması.
// Hepsi tek bir yamadır: surface(material, …) her MeshStandard/Physical malzemesine takılır; her becerinin 0–1 şiddeti ayrı bir uniform'dur.
import * as THREE from 'three';
import { PERLIN } from './noise.js';

export const TEXTURES = ['none', 'tiles', 'brick', 'wood', 'marble', 'metal', 'rust', 'concrete', 'fabric', 'earth', 'scales'];
/** Hazır malzemeler: MeshPhysicalMaterial değerleri. */
export const MATERIALS = {
  clay: { color: '#b9b4ad', roughness: 0.95, metalness: 0 }, gold: { color: '#ffb52e', roughness: 0.16, metalness: 1 }, chrome: { color: '#eef2f5', roughness: 0.03, metalness: 1 }, copper: { color: '#e0714a', roughness: 0.22, metalness: 1 },
  steel: { color: '#a9b1b8', roughness: 0.36, metalness: 1 }, plastic: { color: '#e23b3b', roughness: 0.32, metalness: 0 }, rubber: { color: '#1b1c1f', roughness: 0.88, metalness: 0 }, ceramic: { color: '#f4efe6', roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 },
  carpaint: { color: '#0d3fd1', roughness: 0.38, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.03 }, velvet: { color: '#6a1030', roughness: 0.95, metalness: 0, sheen: 1, sheenColor: '#ff6f9f', sheenRoughness: 0.35 }, wood: { color: '#8a5a33', roughness: 0.6, metalness: 0 },
  pearl: { color: '#f3e9ee', roughness: 0.18, metalness: 0.1, iridescence: 1, iridescenceIOR: 1.6, clearcoat: 0.6 }, glass: { color: '#ffffff', roughness: 0.02, metalness: 0, transmission: 1, thickness: 0.4, ior: 1.5 }, jade: { color: '#2f9e6b', roughness: 0.25, metalness: 0, clearcoat: 0.5 },
};
export function material(name, over = {}) {
  if (!MATERIALS[name]) throw new Error(`material: unknown name "${name}" (allowed: ${Object.keys(MATERIALS).join(', ')})`);
  return new THREE.MeshPhysicalMaterial({ ...MATERIALS[name], ...over });
}

const TEX = /* glsl */ `
float skLine(vec2 f, vec2 s, float w) { vec2 d = min(f, 1.0 - f) * s; return smoothstep(0.0, w, min(d.x, d.y)); }
// Desen: uv metre, p 3B yer. Döner: yükseklik; col: renk (gri ölçekli desende tint ile çarpılır), ro: pürüz, me: metal.
float skTex(int id, vec2 uv, vec3 p, vec3 tint, out vec3 col, out float ro, out float me) {
  col = tint; ro = 0.8; me = 0.0; float h = 0.0;
  if (id == 1) { // taş döşeme
    vec2 s = vec2(1.2, 0.6), q = uv / s; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = floor(q), f = fract(q); float r = hash13(vec3(c, 3.0)), e = skLine(f, s, 0.022), g = perlinFbm(vec3(uv * 7.0, r * 9.0), 4);
    h = e * (0.012 + 0.003 * r) + 0.0028 * g + 0.0012 * perlin(vec3(uv * 60.0, 1.0)); float crack = smoothstep(0.02, 0.0, abs(perlinFbm(vec3(uv * 1.7, r * 40.0), 3))) * step(0.72, r); h -= 0.004 * crack;
    col = tint * mix(0.32, (0.74 + 0.4 * r) * (1.0 + 0.35 * g), e) * (1.0 - 0.5 * crack); ro = mix(0.95, 0.42 + 0.3 * r + 0.25 * g, e);
  } else if (id == 2) { // tuğla
    vec2 s = vec2(0.24, 0.08), q = uv / s; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = floor(q), f = fract(q); float r = hash13(vec3(c, 5.0)), e = skLine(f, s, 0.007), g = perlinFbm(vec3(uv * 22.0, r * 7.0), 3);
    h = e * 0.007 + 0.0018 * g; col = mix(vec3(0.34, 0.32, 0.29), tint * (0.62 + 0.6 * r) * (1.0 + 0.4 * g), e); ro = 0.88 - 0.1 * e * r;
  } else if (id == 3) { // ahşap
    vec2 s = vec2(2.4, 0.16), q = uv / s; q.x += hash13(vec3(floor(q.y), 1.0, 1.0)); vec2 c = floor(q), f = fract(q); float r = hash13(vec3(c, 7.0)), e = skLine(f, s, 0.004), w = perlinFbm(vec3(uv.x * 0.9, uv.y * 9.0, r * 30.0), 3), g = 0.5 + 0.5 * sin((uv.y * 60.0 + w * 26.0 + r * 9.0)), fi = perlin(vec3(uv.x * 6.0, uv.y * 190.0, r));
    h = e * 0.004 + 0.0007 * g + 0.0004 * fi; col = tint * mix(0.25, (0.7 + 0.45 * r) * (0.78 + 0.3 * g + 0.14 * fi), e); ro = 0.5 + 0.2 * g;
  } else if (id == 4) { // mermer
    float w = perlinFbm(p * 1.6, 5), v = abs(sin((p.x + p.y * 0.7 + p.z * 0.4) * 2.6 + w * 7.5)), t = pow(1.0 - v, 7.0) + 0.45 * pow(1.0 - abs(perlinFbm(p * 3.3 + 9.0, 4)) * 2.0, 14.0);
    col = mix(tint, vec3(0.16, 0.15, 0.19), clamp(t, 0.0, 0.85)) * (0.94 + 0.12 * w); h = -0.0006 * t; ro = 0.09 + 0.12 * t;
  } else if (id == 5) { // fırçalanmış metal
    float b = perlin(vec3(uv.x * 4.0, uv.y * 420.0, 1.0)), g = perlinFbm(vec3(uv * 3.0, 4.0), 3); h = 0.00022 * b; col = tint * (0.92 + 0.08 * b); ro = 0.24 + 0.1 * b + 0.12 * g; me = 1.0;
  } else if (id == 6) { // paslı metal
    float g = perlinFbm(p * 2.6, 5), m = smoothstep(-0.06, 0.12, g + 0.12 * perlin(p * 24.0)); col = mix(tint, mix(vec3(0.29, 0.10, 0.035), vec3(0.62, 0.27, 0.08), 0.5 + 0.8 * perlin(p * 15.0)), m); h = m * (0.004 + 0.003 * perlinFbm(p * 18.0, 3)); ro = mix(0.3, 0.95, m); me = 1.0 - m;
  } else if (id == 7) { // beton
    float g = perlinFbm(p * 1.3, 4), f = perlin(p * 42.0), pit = smoothstep(0.42, 0.62, perlin(p * 16.0)); h = 0.0014 * f - 0.005 * pit; col = tint * (0.9 + 0.34 * g + 0.06 * f) * (1.0 - 0.35 * pit); ro = 0.86 + 0.1 * g;
  } else if (id == 8) { // dokuma kumaş
    vec2 q = uv * 260.0; float a = abs(sin(q.x)) * step(0.0, sin(q.x * 0.5) * sin(q.y * 0.5)), b = abs(sin(q.y)) * step(sin(q.x * 0.5) * sin(q.y * 0.5), 0.0); h = 0.0009 * (a + b); col = tint * (0.6 + 0.45 * (a + b)); ro = 0.95;
  } else if (id == 9) { // toprak ve ot
    float g = perlinFbm(p * 0.5, 5), f = perlinFbm(p * 9.0, 4); col = mix(vec3(0.17, 0.11, 0.06), vec3(0.12, 0.22, 0.05), smoothstep(-0.12, 0.16, g + 0.3 * f)) * (1.0 + 0.8 * f) * tint * 1.6; h = 0.03 * f; ro = 0.97;
  } else if (id == 10) { // pul
    vec2 s = vec2(0.11, 0.075), q = uv / s; float row = floor(q.y); float d = 1e3, r = 0.0; for (int j = 0; j < 2; j++) { float y = row + float(j); vec2 c = vec2(floor(q.x + 0.5 * mod(y, 2.0)) + 0.5 - 0.5 * mod(y, 2.0), y), k = q - c; float l = length(vec2(k.x, k.y - 0.1) * vec2(1.7, 0.85)); if (k.y <= 1.0 && l < d) { d = l; r = hash13(vec3(c * 2.0, 2.0)); } }
    h = 0.012 * (1.0 - smoothstep(0.0, 1.0, d)); col = tint * (0.55 + 0.6 * r) * mix(1.1, 0.45, smoothstep(0.55, 1.0, d)); ro = 0.28 + 0.2 * r; me = 0.35;
  }
  return h;
}
`;

const PARS = /* glsl */ `
varying vec3 vSkP, vSkN, vSkW, vSkD;
uniform vec3 uSkTint, uSkFloor; uniform float uSkBase, uSkTex, uSkNrm, uSkPbr, uSkScale, uSkWet, uSkRain, uSkPlanar, uSkIn, uSkGlow, uSkRefl, uSkTime, uSkLit, uSkRough, uSkMetal; uniform vec4 uSkWave; uniform sampler2D tSkPlanar; uniform mat4 uSkPlanarM;
vec3 skCol; float skRo, skMe, skK, skPud, skGlass, skEdge; vec3 skNg, skBump, skEmit;
${PERLIN}${TEX}
void skAxes(vec3 n, out vec3 T, out vec3 B) { vec3 a = abs(n); if (a.y > a.x && a.y > a.z) { T = vec3(1, 0, 0); B = vec3(0, 0, 1); } else if (a.x > a.z) { T = vec3(0, 0, 1); B = vec3(0, 1, 0); } else { T = vec3(1, 0, 0); B = vec3(0, 1, 0); } }
// Yağmur halkaları: her hücrede kendi anında düşen damla, zamanın saf işlevi. Döner: eğim (xz).
vec2 skRings(vec2 p, float t) { vec2 s = vec2(0.0); for (int k = 0; k < 3; k++) { vec2 q = p * (1.6 + 0.7 * float(k)) + float(k) * 7.3, c = floor(q); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = c + vec2(i, j); vec3 h = hash33(vec3(g, float(k))); float ph = t * 1.15 + h.z * 7.0, a = fract(ph); h = hash33(vec3(g, float(k) + 11.0 + floor(ph))); vec2 d = q - g - h.xy; float l = length(d) + 1e-4, w = l - a * 0.85; s += d / l * sin(w * 46.0) * exp(-w * w * 260.0) * (1.0 - a) * (1.0 - a); } } return s; }
#ifdef SK_FACADE
// Interior mapping: camın arkasında gerçek geometri yok; bakış ışını her pencerenin ardındaki sanal odayla kesiştirilir.
vec3 skRoom(vec2 f, vec3 rd, vec3 id, float lit, out float glow) {
  vec3 h = hash33(id), h2 = hash33(id + 31.0); rd = vec3(rd.xy / vec2(uSkFloor.x, uSkFloor.y) , rd.z / 4.2); vec3 ro = vec3(f, 0.0), t = (step(0.0, rd) - ro) / rd; float d = min(t.x, min(t.y, t.z)); vec3 q = ro + rd * d, wall = mix(vec3(0.72, 0.60, 0.46), 0.35 + 0.5 * hash33(id + 7.0), 0.55), c = wall;
  if (t.z <= d) { c = wall; vec2 a = abs(q.xy - vec2(0.3 + 0.4 * h.x, 0.62)) - vec2(0.13, 0.1); float pic = step(max(a.x, a.y), 0.0); c = mix(c, hash33(id + 3.0) * 0.9, pic); c *= 0.75; } else if (t.y <= d) c = rd.y < 0.0 ? vec3(0.30, 0.19, 0.11) * (0.8 + 0.3 * step(0.5, fract(q.x * 6.0))) : vec3(0.82); 
  float lamp = exp(-14.0 * length((q - vec3(0.5, 1.0, 0.5)) * vec3(1.0, 1.3, 0.8))); c *= 0.45 + 0.9 * exp(-2.2 * length(q - vec3(0.5, 0.92, 0.5)));
  if (t.y <= d && rd.y > 0.0) c += lamp * 9.0;
  for (int k = 0; k < 2; k++) { // odadaki eşya: iki derinlikte karaltı (koltuk, bitki, insan)
    float z = k == 0 ? 0.66 : 0.36, s = z / rd.z; if (s > d) continue; vec2 u = ro.xy + rd.xy * s; float r = k == 0 ? h.y : h2.x; vec2 v = u - vec2(0.2 + 0.6 * r, 0.0); float on = 0.0; vec3 fc = hash33(id + 13.0 + float(k)) * 0.5 + 0.06;
    if (k == 0) on = step(abs(v.x), 0.26) * step(u.y, 0.30 - 0.1 * step(abs(v.x), 0.2)); else if (r < 0.34) { on = max(step(length((v - vec2(0.0, 0.52)) * vec2(1.0, 0.75)), 0.045), step(abs(v.x), 0.085 - 0.05 * smoothstep(0.38, 0.47, u.y)) * step(u.y, 0.47)); fc *= 0.5; } else if (r < 0.62) { on = step(length((v - vec2(0.0, 0.34)) * vec2(1.0, 0.7) ) + 0.05 * sin(atan(v.y - 0.34, v.x) * 9.0), 0.12) + step(abs(v.x), 0.035) * step(u.y, 0.2); fc = vec3(0.06, 0.2, 0.06); }
    c = mix(c, fc * 0.7, clamp(on, 0.0, 1.0));
  }
  float cur = step(h2.y, 0.45) * smoothstep(0.02, 0.0, min(f.x, 1.0 - f.x) - 0.16 * h2.z); c = mix(c, (0.5 + 0.5 * hash33(id + 19.0)) * (0.55 + 0.25 * sin(f.x * 90.0)), cur);
  float tv = step(0.86, h2.z); vec3 warm = mix(vec3(1.0, 0.72, 0.42), vec3(0.75, 0.88, 1.0), step(0.7, h.z)); warm = mix(warm, vec3(0.35, 0.55, 1.4) * (0.7 + 0.3 * sin(uSkTime * 5.0 + h.x * 40.0)), tv); glow = step(h.x, lit); return c * warm;
}
#endif
void skSurface() {
  skK = uSkWave.w < 0.0 ? 1.0 : smoothstep(0.0, 0.18, uSkWave.w - distance(vSkW, uSkWave.xyz)); skNg = normalize(vSkN); skBump = vec3(0.0); skEmit = vec3(0.0); skPud = 0.0; skGlass = 0.0; vec3 T, B; skAxes(skNg, T, B);
  vec3 p = vSkP * uSkScale; vec2 uv = vec2(dot(p, T), dot(p, B)); float ro, me, h0; h0 = skTex(SK_PATTERN, uv, p, uSkTint, skCol, ro, me); skRo = ro; skMe = me;
  #if SK_PATTERN > 0
  if (uSkNrm > 0.0) { float e = 0.0012 + 0.6 * length(fwidth(uv)); vec3 c; float a, b, hx = skTex(SK_PATTERN, uv + vec2(e, 0.0), p + T * e, uSkTint, c, a, b), hy = skTex(SK_PATTERN, uv + vec2(0.0, e), p + B * e, uSkTint, c, a, b); skBump = (T * (hx - h0) + B * (hy - h0)) / e * uSkNrm * 1.6; }
  #endif
  if (uSkWet > 0.0 && skNg.y > 0.6) { float n = perlinFbm(vec3(vSkW.xz * 0.33, 2.0), 3) + 0.05 * perlin(vec3(vSkW.xz * 4.0, 1.0)); skPud = smoothstep(0.10, -0.05, n) * uSkWet; skBump *= 1.0 - 0.93 * skPud; if (uSkRain > 0.0) { vec2 r = skRings(vSkW.xz, uSkTime); skBump += vec3(r.x, 0.0, r.y) * 0.22 * uSkRain * (0.25 + 0.75 * skPud) * smoothstep(34.0, 6.0, distance(vSkW, cameraPosition)); } }
  #ifdef SK_FACADE
  if (abs(skNg.y) < 0.5) {
    vec2 dim = vec2(abs(skNg.x) > 0.5 ? vSkD.z : vSkD.x, vSkD.y), n = max(vec2(1.0), floor(dim / uSkFloor.xy)), q = vec2(dot(vSkP, T), vSkP.y) + vec2(dim.x * 0.5, 0.0), cell = dim / n; q /= cell; vec2 id = floor(q), f = fract(q); vec3 bid = floor(vSkD * 97.0);
    float shop = step(id.y, 0.5); vec2 m = mix(vec2(0.17, 0.2), vec2(0.05, 0.1), shop), g = (f - m) / (1.0 - 2.0 * m); vec2 ed = min(g, 1.0 - g) * cell * (1.0 - 2.0 * m); float inw = step(0.0, min(ed.x, ed.y)), mull = max(step(abs(g.x - 0.5) * cell.x, 0.035), step(min(ed.x, ed.y), 0.045)); skGlass = inw * (1.0 - mull);
    skCol = mix(skCol, uSkTint * 0.35, inw * mull); if (inw < 0.5) skCol *= 0.86 + 0.14 * smoothstep(0.0, 0.05, -min(ed.x, ed.y)) - 0.25 * step(0.93, f.y);
    vec3 v = normalize(vSkW - cameraPosition), sgn = vec3(1.0); vec3 rd = vec3(dot(v, T), v.y, -dot(v, skNg)); rd.z = max(rd.z, 0.02); if (abs(rd.x) < 1e-3) rd.x = 1e-3; if (abs(rd.y) < 1e-3) rd.y = 1e-3;
    if (skGlass > 0.5) { float on; vec3 room = skRoom(clamp(g, 0.0, 1.0), rd, vec3(id, dot(bid, vec3(1.0, 3.0, 7.0)) + dot(skNg, vec3(3.0, 0.0, 5.0))), max(uSkLit, shop * 0.9), on); float fade = smoothstep(420.0, 160.0, distance(vSkW, cameraPosition)); float flat_ = 0.35;
      vec3 dark = vec3(0.022, 0.028, 0.036), inside = mix(vec3(flat_), room, uSkIn * fade); skCol = mix(dark, inside * mix(0.12, 0.35, on), uSkIn * skK); skEmit = inside * skK * (0.30 * uSkIn + on * uSkGlow * 1.35); skRo = 0.06; skMe = 0.0; }
  }
  #endif
}
`;

/**
 * Yüzey becerilerini bir malzemeye takar → malzemenin kendisi. material.userData.skill: uniform'lar (her karede yazılabilir).
 *   texture: TEXTURES'dan biri · tint: desenin rengi · scale: desen sıklığı · space: 'object' | 'world' · facade: { bay, floor, lit } (interior mapping) ·
 *   amounts: { base, texture, normal, pbr, wet, rain, planar, interior, glow, reflection } 0–1
 */
export function surface(mat, { texture = 'none', tint = mat.color, scale = 1, space = 'object', facade = null, amounts = {}, roughness = null, metalness = null } = {}) {
  const id = TEXTURES.indexOf(texture); if (id < 0) throw new Error(`surface: unknown texture "${texture}" (allowed: ${TEXTURES.join(', ')})`);
  const A = { base: 1, texture: id ? 1 : 0, normal: id ? 1 : 0, pbr: id ? 1 : 0, wet: 0, rain: 0, planar: 0, interior: 0, glow: 0, reflection: 0, ...amounts }, u = (value) => ({ value });
  const S = mat.userData.skill = { uSkTint: u(new THREE.Color(tint)), uSkBase: u(A.base), uSkTex: u(A.texture), uSkNrm: u(A.normal), uSkPbr: u(A.pbr), uSkScale: u(scale), uSkWet: u(A.wet), uSkRain: u(A.rain), uSkPlanar: u(A.planar), uSkIn: u(A.interior), uSkGlow: u(A.glow), uSkRefl: u(A.reflection), uSkTime: u(0),
    uSkLit: u(facade?.lit ?? 0.5), uSkFloor: u(new THREE.Vector3(facade?.bay ?? 2.6, facade?.floor ?? 3.1, 0)), uSkWave: u(new THREE.Vector4(0, 0, 0, -1)), tSkPlanar: u(null), uSkPlanarM: u(new THREE.Matrix4()), uSkRough: u(roughness ?? -1), uSkMetal: u(metalness ?? -1) };
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    before?.call(mat, sh, r); Object.assign(sh.uniforms, S);
    const put = (k, s) => { if (!sh.fragmentShader.includes(k)) throw new Error(`surface: this three.js version has no ${k}`); sh.fragmentShader = sh.fragmentShader.replace(k, s); };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkP, vSkN, vSkW, vSkD;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 w = vec4(transformed, 1.0); vec3 n = objectNormal, s = vec3(1.0);
        #ifdef USE_INSTANCING
        s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); w = instanceMatrix * w;
        #endif
        vec4 g = modelMatrix * w; vSkW = g.xyz; vSkD = s;
        ${space === 'world' ? 'vSkP = g.xyz; vec3 gn = n; \n#ifdef USE_INSTANCING\n gn = mat3(instanceMatrix) * (gn / (s * s));\n#endif\n vSkN = normalize(mat3(modelMatrix) * gn);' : 'vSkP = transformed * s; vSkN = n;'} }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`);
    put('#include <map_fragment>', '#include <map_fragment>\n skSurface(); diffuseColor.rgb = mix(vec3(0.42), mix(diffuseColor.rgb, skCol, skGlass > 0.5 ? 1.0 : uSkTex * skK), uSkBase); diffuseColor.rgb *= 1.0 - 0.55 * max(skPud, uSkWet * 0.35 * step(0.6, skNg.y));');
    put('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (uSkRough >= 0.0) roughnessFactor = mix(roughnessFactor, uSkRough, uSkPbr); else roughnessFactor = mix(roughnessFactor, skRo, skGlass > 0.5 ? 1.0 : uSkPbr * skK * (SK_PATTERN > 0 ? 1.0 : 0.0)); roughnessFactor = mix(roughnessFactor, mix(roughnessFactor * 0.55, 0.035, skPud), max(skPud, 0.6 * uSkWet * step(0.6, skNg.y)));');
    put('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if (uSkMetal >= 0.0) metalnessFactor = mix(metalnessFactor, uSkMetal, uSkPbr); else metalnessFactor = mix(metalnessFactor, skMe, skGlass > 0.5 ? 1.0 : uSkPbr * skK * (SK_PATTERN > 0 ? 1.0 : 0.0));');
    // Eğim yüzey uzayında bulunur, bakış uzayına türevlerle taşınır: dönen, ölçeklenen ve instanced nesnede de doğrudur.
    put('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 b = skBump * skK; if (dot(b, b) > 0.0) { vec3 dx = dFdx(vSkP), dy = dFdy(vSkP), ex = dFdx(-vViewPosition), ey = dFdy(-vViewPosition); float hx = dot(b, dx), hy = dot(b, dy); vec3 r1 = cross(ey, normal), r2 = cross(normal, ex); float det = dot(ex, r1); vec3 nn = abs(det) * normal - sign(det) * (hx * r1 + hy * r2) * ${space === 'world' ? '1.0' : '1.0'}; if (dot(nn, nn) > 1e-20) normal = normalize(nn); } }`);
    put('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += skEmit;');
    put('#include <opaque_fragment>', `
      float skF = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 5.0);
      if (uSkPlanar > 0.0 && skNg.y > 0.6) { vec4 c = uSkPlanarM * vec4(vSkW, 1.0); vec2 q = c.xy / c.w; vec3 wn = inverseTransformDirection(normal, viewMatrix); q += wn.xz * vec2(0.09, 0.16); float ro = roughnessFactor; vec3 s = vec3(0.0); float w = 0.0; float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283;
        for (int i = 0; i < 12; i++) { float a = a0 + float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 12.0); vec2 o = vec2(cos(a), sin(a) * 2.6) * r * ro * 0.045; s += min(textureLod(tSkPlanar, q + o, ro * 5.0).rgb, vec3(8.0)); w += 1.0; }
        float m = uSkPlanar * (0.05 + 0.95 * skF) * mix(0.25 * (1.0 - ro), 1.0, max(skPud, 0.0)) ; m = clamp(m + skPud * uSkPlanar * 0.16, 0.0, 0.92); outgoingLight = mix(outgoingLight, s / w, m); }
      #include <opaque_fragment>
      #ifdef OPAQUE
      gl_FragColor.a = 1.0 + uSkRefl * clamp((1.0 - smoothstep(0.05, 0.55, roughnessFactor)) * mix(0.04 + 0.96 * skF, 1.0, metalnessFactor), 0.0, 1.0); /* ekran uzayı yansıması yüzeyin yansıtıcılığını saydamlık kanalının 1'in üstünden okur (bkz. screen.js) */
      #endif`);
  };
  mat.defines = { ...mat.defines, SK_PATTERN: id, ...(facade && { SK_FACADE: '' }) };
  const key = `skill:${id}:${space}:${!!facade}`, old = mat.customProgramCacheKey?.bind(mat); mat.customProgramCacheKey = () => key + (before ? old() : ''); mat.needsUpdate = true;
  return mat;
}
/** Beceri uniform'larını tek satırda yazar: tune(material, { uSkNrm: 0.5 }). */
export const tune = (mat, v) => { const S = mat.userData.skill; for (const k in v) if (S[k]) S[k].value = v[k]; return mat; };

/** Emissive map: her karede yeniden çizilen ekran. draw(g, w, h, t) saf olmalıdır. → { material, update(t, amount) } */
export function emissiveScreen(draw, { width = 512, height = 256, glow = 3 } = {}) {
  const c = Object.assign(document.createElement('canvas'), { width, height }), g = c.getContext('2d'), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ color: '#08090c', roughness: 0.3, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0 });
  return { material: mat, map, update(t, amount = 1) { g.clearRect(0, 0, width, height); draw(g, width, height, t); map.needsUpdate = true; mat.emissiveIntensity = glow * amount; } };
}
