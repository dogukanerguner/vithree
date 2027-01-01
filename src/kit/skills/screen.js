// Ekran uzayı becerileri: küresel aydınlatma (sıçrayan ışık ve kapanma), yansıma (SSR), atmosfer sisi, hacimsel ışık, hacimsel bulut.
// Yalnız çizilmiş kareyi ve derinliğini okur; bu yüzden her sahneye, her malzemeye takılır: stage sahnesine `screen` olarak verilir.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { PERLIN } from './noise.js';
import { SKY_GLSL, skyUniforms } from './light.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = /* glsl */ `
uniform sampler2D tColor, tDepth; uniform mat4 uProj, uInv, uCam; uniform vec2 uTexel; uniform float uFar; varying vec2 vUv;
float rawZ(vec2 u) { return textureLod(tDepth, u, 0.0).x; }
vec3 vpos(vec2 u, float d) { vec4 p = uInv * vec4(vec3(u, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 vposAt(vec2 u) { return vpos(u, rawZ(u)); }
vec3 vnorm(vec2 u, vec3 p) { vec2 e = uTexel; vec3 l = p - vposAt(u - vec2(e.x, 0.0)), r = vposAt(u + vec2(e.x, 0.0)) - p, d = p - vposAt(u - vec2(0.0, e.y)), t = vposAt(u + vec2(0.0, e.y)) - p; return normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(t.z) ? d : t)); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
const GI = `${COMMON} uniform float uRadius; void main() {
  float z = rawZ(vUv); if (z >= 0.99999) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; } vec3 p = vpos(vUv, z), n = vnorm(vUv, p); p += n * 0.004 * -p.z * 0.3; float a0 = ign(gl_FragCoord.xy) * 6.2831853, j = ign(gl_FragCoord.yx + 17.0); float R = uRadius; vec3 gi = vec3(0.0); float occ = 0.0, w = 0.0;
  for (int i = 0; i < 12; i++) { float a = a0 + float(i) * 0.5235988; vec2 dir = vec2(cos(a), sin(a)); float hor = 0.12; vec2 sc = dir * R * vec2(uProj[0][0], uProj[1][1]) * 0.5 / -p.z; float L = length(sc); sc *= min(1.0, 0.45 / max(L, 1e-4));
    for (int k = 0; k < 7; k++) { float t = (float(k) + j) / 7.0; vec2 u = vUv + sc * t * t; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break; float zs = rawZ(u); if (zs >= 0.99999) continue; vec3 v = vpos(u, zs) - p; float d = length(v), c = dot(v, n) / max(d, 1e-4), f = clamp(1.0 - d * d / (R * R), 0.0, 1.0);
      if (c > hor) { /* yarıçapın dışındaki örnek (f = 0) yalnız ufku yükseltir: rengi okunmaz (okuma pahalıdır: örnekler dağınıktır) */ if (f > 0.0) { occ += (c - hor) * f; gi += min(textureLod(tColor, u, 0.0).rgb, vec3(3.0)) * (c - hor) * f * (0.35 + 0.65 * c); } hor = c; } } w += 1.0; }
  gl_FragColor = vec4(gi / w * 2.6, clamp(1.0 - 1.15 * occ / w, 0.0, 1.0)); }`;
const BLUR = `${COMMON} uniform sampler2D tIn; uniform float uStep; void main() { float z0 = -vposAt(vUv).z; vec4 s = vec4(0.0); float w = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = vUv + vec2(x, y) * uTexel * uStep; float z = -vposAt(u).z, k = exp(-float(x * x + y * y) * 0.22) * exp(-abs(z - z0) / (0.03 * z0 + 0.02)); s += textureLod(tIn, u, 0.0) * k; w += k; } gl_FragColor = s / max(w, 1e-4); }`;
const AIR = (cmp) => `${COMMON}${PERLIN}${SKY_GLSL} uniform float uT, uFog, uFogFall, uFogNoise, uBeam, uCloud, uCover, uCloudH, uHasSun; uniform vec3 uFogTint, uSunCol; uniform mat4 uSunM; uniform int uLamps; uniform vec4 uLampP[8]; uniform vec3 uLampC[8]; uniform float uLampK;
  ${cmp ? 'uniform highp sampler2DShadow tSun;' : 'uniform sampler2D tSun;'}
  float sunSee(vec3 w) { if (uHasSun < 0.5) return 1.0; vec4 c = uSunM * vec4(w, 1.0); c.xyz /= c.w; if (min(c.x, c.y) < 0.0 || max(c.x, c.y) > 1.0 || c.z > 1.0) return 1.0; return ${cmp ? 'texture(tSun, vec3(c.xy, c.z - 0.0006))' : 'step(c.z - 0.0006, textureLod(tSun, c.xy, 0.0).r)'}; }
  float hg(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.25; }
  float cloudD(vec3 p, bool fine) { float h = (p.y - uCloudH) / (uCloudH * 0.55); if (h < 0.0 || h > 1.0) return 0.0; vec3 q = p / uCloudH * 2.1 + vec3(uT * 0.035, 0.0, uT * 0.012); float b = perlinFbm(q * vec3(1.0, 1.25, 1.0), 3) + 0.24 * perlin(q * 0.34); float d = b - (0.5 - uCover) - 0.55 * pow(abs(h - 0.28), 1.6); if (fine) d -= 0.13 * (1.0 - abs(perlin(q * 6.1))) + 0.055 * (1.0 - abs(perlin(q * 14.0))); return clamp(d * 3.2, 0.0, 1.0) * smoothstep(0.0, 0.08, h); }
  void main() { float z = rawZ(vUv); bool sky = z >= 0.99999; vec3 vp = vpos(vUv, z), ro = uCam[3].xyz, rd = normalize(mat3(uCam) * vpos(vUv, 0.5)); float far = sky ? 1400.0 : length(vp), j = ign(gl_FragCoord.xy); vec3 L = vec3(0.0); float T = 1.0, c = dot(rd, uSunDir), ph = min(hg(c, 0.7) * 0.34, 0.62) + 0.05;
    vec3 amb = skAir(normalize(vec3(rd.x, 0.06, rd.z))) * uFogTint;
    if (uFog > 0.0 || uBeam > 0.0) { float D = min(far, 130.0); const int N = 44; float dt = D / float(N);
      for (int i = 0; i < N; i++) { float a = (float(i) + j) / float(N), t = D * a * a, st = D * (2.0 * a) / float(N); vec3 w = ro + rd * t; float d = (uFog + uBeam * 0.006) * exp(-max(w.y, 0.0) * uFogFall); if (uFogNoise > 0.0) d *= max(0.0, 1.0 + uFogNoise * 1.7 * perlin(w * vec3(0.16, 0.3, 0.16) + vec3(uT * 0.10, 0.0, uT * 0.04))); float e = exp(-d * st); vec3 S = amb * (uFog > 0.0 ? 1.0 : 0.0) + uSunCol * ph * uBeam * sunSee(w); L += T * S * (1.0 - e); T *= e; }
      if (far > D && uFog > 0.0) { float k = uFogFall * rd.y, d = uFog * exp(-max(ro.y + rd.y * D, 0.0) * uFogFall), s = far - D, od = abs(k) < 1e-5 ? d * s : d * (1.0 - exp(-k * s)) / k, e = exp(-max(od, 0.0)); L += T * (1.0 - e) * (amb + uSunCol * ph * uBeam * 0.35); T *= e; } }
    for (int i = 0; i < 8; i++) { if (i >= uLamps) break; vec3 q = ro - uLampP[i].xyz; float b = dot(rd, q), s = 1.0 / sqrt(max(dot(q, q) - b * b, 0.0009)), f = s * (atan((min(far, 200.0) + b) * s) - atan(b * s)); L += T * uLampC[i] * f * uLampK * uLampP[i].w; }
    if (uCloud > 0.0 && rd.y > 0.015) { float t0 = (uCloudH - ro.y) / rd.y, t1 = (uCloudH * 1.55 - ro.y) / rd.y; if (t0 < far || sky) { t1 = min(t1, t0 + uCloudH * 5.0); const int M = 52; float st = (t1 - t0) / float(M), CT = 1.0; vec3 C = vec3(0.0), top = skAir(vec3(0.0, 1.0, 0.0)), low = skAir(normalize(vec3(rd.x, 0.12, rd.z))); float ex = 7.0 / uCloudH;
      for (int i = 0; i < M; i++) { vec3 w = ro + rd * (t0 + (float(i) + j) * st); float d = cloudD(w, true); if (d <= 0.003) continue; float od = 0.0; for (int k = 1; k <= 5; k++) od += cloudD(w + uSunDir * uCloudH * 0.05 * float(k * k) * 0.55, false) * float(k); float sh = exp(-od * 1.15) + 0.22 * exp(-od * 0.28), e = exp(-d * st * ex); vec3 S = uSunCol * sh * (min(hg(c, 0.55) * 0.5, 0.55) + 0.22) * (1.0 - exp(-d * 6.0) * 0.55) + mix(low, top, 0.45) * 0.85; C += CT * S * (1.0 - e); CT *= e; if (CT < 0.02) break; }
      float k = uCloud * smoothstep(0.015, 0.11, rd.y); C = mix(vec3(0.0), C, k); CT = mix(1.0, CT, k); L += T * C; T *= CT; } }
    gl_FragColor = vec4(L, T); }`;
const FINAL = `${COMMON} uniform sampler2D tGi, tAir; uniform float uGi, uAo, uRefl, uFloorR, uAirOn; uniform vec2 uHalf;
  vec4 up(sampler2D t, float z0) { vec4 s = vec4(0.0); float w = 0.0; vec2 q = vUv / uHalf - 0.5, f = fract(q), b = (floor(q) + 0.5) * uHalf; for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1), u = b + o * uHalf; float z = -vposAt(u).z, k = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * (1.0 / (1e-3 + abs(z - z0) / z0)) + 1e-5; s += textureLod(t, u, 0.0) * k; w += k; } return s / w; }
  void main() { vec4 src = textureLod(tColor, vUv, 0.0); vec3 col = src.rgb; float z = rawZ(vUv); bool sky = z >= 0.99999; vec3 p = vpos(vUv, z); vec3 n = sky ? vec3(0, 0, 1) : vnorm(vUv, p);
    if (!sky && (uGi > 0.0 || uAo > 0.0)) { vec4 g = up(tGi, -p.z); float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); vec3 alb = col / (l + 0.16); float ao = mix(1.0, g.a, uAo); col *= mix(ao, 1.0, smoothstep(1.2, 4.0, l)); col += g.rgb * alb * 0.55 * uGi; }
    float m = 0.0; if (!sky && uRefl > 0.0) { m = clamp(src.a - 1.0, 0.0, 1.0); vec3 wn = mat3(uCam) * n; if (uFloorR > 0.0) m = max(m, uFloorR * smoothstep(0.96, 0.995, wn.y) * (0.06 + 0.94 * pow(1.0 - max(dot(normalize(-p), n), 0.0), 4.0))); }
    if (m > 0.01) { vec3 v = normalize(p), r = reflect(v, n); m *= smoothstep(0.05, -0.25, r.z); vec3 o = p + n * 0.012 * -p.z * 0.2; float j = ign(gl_FragCoord.xy), t = 0.0, st = 0.05 + 0.02 * -p.z, hit = 0.0; vec2 hu = vec2(0.0); t = st * j;
      for (int i = 0; i < 56; i++) { t += st; st *= 1.075; vec3 q = o + r * t; if (q.z > -0.05) break; vec4 c = uProj * vec4(q, 1.0); vec2 u = c.xy / c.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break; float d = vposAt(u).z - q.z; if (d > 0.0 && d < st * 2.2 + 0.12) { float a = t - st, b = t; for (int k = 0; k < 6; k++) { float h = 0.5 * (a + b); vec3 qq = o + r * h; vec4 cc = uProj * vec4(qq, 1.0); u = cc.xy / cc.w * 0.5 + 0.5; if (vposAt(u).z > qq.z) b = h; else a = h; } hu = u; hit = 1.0; break; } }
      if (hit > 0.5) { vec2 e = smoothstep(0.0, 0.10, hu) * smoothstep(0.0, 0.10, 1.0 - hu); col = mix(col, min(textureLod(tColor, hu, 0.0).rgb, vec3(8.0)), m * uRefl * e.x * e.y * smoothstep(56.0, 20.0, t)); } }
    if (uAirOn > 0.5) { vec4 a = up(tAir, sky ? uFar : -p.z); col = col * a.a + a.rgb; }
    if (!(dot(col, vec3(1.0)) < 1e5)) col = vec3(0.0); gl_FragColor = vec4(max(col, 0.0), 1.0); }`;

/** Hacimsel ışığın ve bulutun ışığı `sun` ile gölge haritasından, renkler `sky` uniform'larından gelir. p: { gi, ao, giRadius, reflection, floor, fog, fogFalloff, fogNoise, fogTint, beams, clouds, cover, cloudHeight, lamps } */
export function createScreenSkills({ width, height, sky = skyUniforms('golden'), sun = null }) {
  const W2 = Math.ceil(width / 2), H2 = Math.ceil(height / 2), rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
  const gi = rt(W2, H2), tmp = rt(W2, H2), air = rt(W2, H2), out = rt(width, height), u = (value) => ({ value }), base = { tColor: u(null), tDepth: u(null), uProj: u(new THREE.Matrix4()), uInv: u(new THREE.Matrix4()), uCam: u(new THREE.Matrix4()), uFar: u(1000) }, full = u(new THREE.Vector2(1 / width, 1 / height)), half = u(new THREE.Vector2(1 / W2, 1 / H2));
  const quad = (fragmentShader, uniforms) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { ...base, ...uniforms }, depthTest: false, depthWrite: false }));
  const G = quad(GI, { uTexel: full, uRadius: u(1.6) }), B = quad(BLUR, { uTexel: half, tIn: u(null), uStep: u(1) }), F = quad(FINAL, { uTexel: full, uHalf: half, tGi: u(gi.texture), tAir: u(air.texture), uGi: u(0), uAo: u(0), uRefl: u(0), uFloorR: u(0), uAirOn: u(0) });
  const A = { uTexel: full, uT: u(0), uFog: u(0), uFogFall: u(0.12), uFogNoise: u(0.6), uFogTint: u(new THREE.Vector3(1, 1, 1)), uBeam: u(0), uCloud: u(0), uCover: u(0.45), uCloudH: u(260), uHasSun: u(0), uSunCol: u(new THREE.Vector3(3, 2, 1)), uSunM: u(new THREE.Matrix4()), tSun: u(null), uLamps: u(0), uLampP: u(Array.from({ length: 8 }, () => new THREE.Vector4())), uLampC: u(Array.from({ length: 8 }, () => new THREE.Vector3())), uLampK: u(0.0035), ...sky };
  let airQ = null, kind = null; const P = { gi: 0, ao: 0, giRadius: 1.6, reflection: 0, floor: 0, fog: 0, fogFalloff: 0.12, fogNoise: 0.6, fogTint: [1, 1, 1], beams: 0, clouds: 0, cover: 0.45, cloudHeight: 260, lamps: null, time: 0 };
  const draw = (renderer, q, t) => { renderer.setRenderTarget(t); q.render(renderer); };
  const blur = (renderer, t, steps) => { for (const s of steps) { B.material.uniforms.tIn.value = t.texture; B.material.uniforms.uStep.value = s; draw(renderer, B, tmp); B.material.uniforms.tIn.value = tmp.texture; B.material.uniforms.uStep.value = s; draw(renderer, B, t); } };
  return { params: P,
    screen(renderer, target, camera) {
      const airOn = P.fog > 0 || P.beams > 0 || P.clouds > 0 || (P.lamps?.length && P.beams > 0), giOn = P.gi > 0 || P.ao > 0; if (!airOn && !giOn && !(P.reflection > 0)) return null;
      base.tColor.value = target.texture; base.tDepth.value = target.depthTexture; base.uProj.value.copy(camera.projectionMatrix); base.uInv.value.copy(camera.projectionMatrixInverse); base.uCam.value.copy(camera.matrixWorld); base.uFar.value = camera.far;
      if (giOn) { G.material.uniforms.uRadius.value = P.giRadius; draw(renderer, G, gi); blur(renderer, gi, [1, 2]); }
      if (airOn) {
        const map = sun?.shadow?.map, dt = sun?.castShadow && map?.depthTexture, k = !!dt?.compareFunction; if (!airQ || k !== kind) { airQ?.dispose(); airQ = quad(AIR(k), A); kind = k; }
        A.uHasSun.value = dt ? 1 : 0; A.tSun.value = dt || base.tDepth.value; if (dt) A.uSunM.value.copy(sun.shadow.matrix); if (sun) { const c = sun.color, i = sun.intensity; A.uSunCol.value.set(c.r * i, c.g * i, c.b * i); }
        A.uT.value = P.time; A.uFog.value = P.fog; A.uFogFall.value = P.fogFalloff; A.uFogNoise.value = P.fogNoise; A.uFogTint.value.set(...P.fogTint); A.uBeam.value = P.beams; A.uCloud.value = P.clouds; A.uCover.value = P.cover; A.uCloudH.value = P.cloudHeight;
        const L = P.beams > 0 ? (P.lamps ?? []).slice(0, 8) : []; A.uLamps.value = L.length; L.forEach((l, i) => { l.updateWorldMatrix(true, false); const e = l.matrixWorld.elements; A.uLampP.value[i].set(e[12], e[13], e[14], l.intensity * P.beams); A.uLampC.value[i].set(l.color.r, l.color.g, l.color.b); });
        draw(renderer, airQ, air); blur(renderer, air, [1]);
      }
      const f = F.material.uniforms; f.uGi.value = P.gi; f.uAo.value = P.ao; f.uRefl.value = P.reflection; f.uFloorR.value = P.floor; f.uAirOn.value = airOn ? 1 : 0; draw(renderer, F, out); return out.texture;
    }, dispose() { for (const t of [gi, tmp, air, out]) t.dispose(); } };
}
