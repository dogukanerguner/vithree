// Doğa olayları: ateş, yıldırım, kutup ışığı; ve ışığı içinden geçiren malzeme. Hepsi zamanın kapalı işlevidir (birikme yok).
import * as THREE from 'three';
import { PERLIN } from './noise.js';

const fr = (x) => x - Math.floor(x), rnd = (a, b = 0) => fr(Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453), sm = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const f1 = (v) => Number(v).toFixed(3);

/** Ateş: alev yükseldikçe burulur ve dillenir (önce büyük salınım, sonra ince yırtıklar). Kutunun içinde ışın yürüten hacimsel alev ve duman, közlenen odunlar, titreyen ışık. size: alevin boyu (birim). */
export function createFire({ size = 1.2, smoke = 0.35, color = '#ff7a1f', logs = true, power = 5 } = {}) {
  const g = new THREE.Group(), H = size * 1.9, R = size * 0.62, u = { uT: { value: 0 }, uK: { value: 1 }, uCol: { value: new THREE.Color(color) }, uInvM: { value: new THREE.Matrix4() } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${PERLIN} uniform float uT, uK; uniform vec3 uCol; uniform mat4 uInvM; varying vec3 vP;
      void main() { vec3 ro = (uInvM * vec4(cameraPosition, 1.0)).xyz, rd = normalize(vP - ro), bx = vec3(${f1(R)}, ${f1(H / 2)}, ${f1(R)}), c = vec3(0.0, ${f1(H / 2)}, 0.0); vec3 iv = 1.0 / rd, a = (c - bx - ro) * iv, b = (c + bx - ro) * iv, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.0), t1 = min(hi.x, min(hi.y, hi.z)); if (t1 <= t0) discard;
        const int N = 48; float st = (t1 - t0) / float(N), T = 1.0, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 L = vec3(0.0);
        for (int i = 0; i < N; i++) { vec3 p = (ro + rd * (t0 + (float(i) + j) * st)) / ${f1(size)}; float h = p.y, up = uT * 1.55;
          vec3 q = vec3(p.x, p.y * 0.75 - up, p.z); vec2 w = vec2(perlin(q * 1.9), perlin(q * 1.9 + 17.0)) * 0.34 * smoothstep(0.0, 0.8, h); vec2 d = p.xz + w; float n = perlin(vec3(d.x * 4.6, p.y * 2.3 - up * 2.2, d.y * 4.6)) + 0.5 * perlin(vec3(d.x * 9.7, p.y * 4.6 - up * 3.6, d.y * 9.7));
          float wd = (0.36 + 0.04 * sin(uT * 7.0)) * pow(max(1.0 - h / (1.36 + 0.12 * sin(uT * 3.1)), 0.0), 0.62) * smoothstep(-0.06, 0.14, h) * uK, fl = smoothstep(0.0, 0.16, wd - length(d) - n * 0.17 * (0.35 + h)) * smoothstep(1.5, 1.0, h);
          float sm = smoothstep(0.7, 1.4, h) * smoothstep(1.88, 1.35, h) * smoothstep(0.30, 0.0, length(d + 0.5 * w) - 0.10 * h - n * 0.16) * uK;
          if (fl > 0.001) { float heat = clamp(fl * (1.15 - h * 0.72), 0.0, 1.0); vec3 e = mix(uCol * vec3(0.95, 0.35, 0.18), uCol * 1.25 + vec3(0.0, 0.12, 0.0), smoothstep(0.1, 0.5, heat)); e = mix(e, vec3(1.0, 0.86, 0.5), smoothstep(0.55, 1.0, heat)); float x = 1.0 - exp(-fl * st / ${f1(size)} * 7.0); L += T * e * x * (1.5 + 3.4 * heat); T *= 1.0 - x * 0.45; }
          if (sm > 0.001) { float x = 1.0 - exp(-sm * st / ${f1(size)} * ${f1(smoke * 4)}); L += T * x * (vec3(0.05) + uCol * 0.035 * smoothstep(1.4, 0.7, h)); T *= 1.0 - x; } }
        gl_FragColor = vec4(L, 1.0 - T); }` });
  const box = new THREE.Mesh(new THREE.BoxGeometry(R * 2, H, R * 2).translate(0, H / 2, 0), m); box.renderOrder = 22; g.add(box);
  let ember = null;
  if (logs) {
    ember = new THREE.MeshStandardMaterial({ color: '#2a1a12', roughness: 0.95, emissive: '#ff4a12', emissiveIntensity: 0 }); const lg = new THREE.CylinderGeometry(size * 0.055, size * 0.07, size * 0.62, 10); for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(lg, ember), a = i * 1.2566 + 0.3; l.position.set(Math.cos(a) * size * 0.13, size * 0.12, Math.sin(a) * size * 0.13); l.rotation.set(Math.sin(a) * -0.95, 0, Math.cos(a) * 0.95); l.castShadow = true; g.add(l); }
    const sg = new THREE.IcosahedronGeometry(size * 0.1, 1), sm2 = new THREE.MeshStandardMaterial({ color: '#77726c', roughness: 1 }); for (let i = 0; i < 11; i++) { const s = new THREE.Mesh(sg, sm2), a = (i / 11) * 6.2832; s.position.set(Math.cos(a) * size * 0.42, size * 0.03, Math.sin(a) * size * 0.42); s.scale.set(1 + 0.3 * rnd(i, 1), 0.7 + 0.3 * rnd(i, 2), 1 + 0.3 * rnd(i, 3)); s.rotation.y = i; s.castShadow = s.receiveShadow = true; g.add(s); }
  }
  const light = new THREE.PointLight(color, 0, size * 11, 1.7); light.position.y = size * 0.62; g.add(light);
  g.update = (t, k = 1) => { g.visible = k > 0; u.uT.value = t; u.uK.value = Math.min(1, k); g.updateWorldMatrix(true, false); u.uInvM.value.copy(g.matrixWorld).invert(); const fl = 0.82 + 0.09 * Math.sin(t * 11.3) + 0.06 * Math.sin(t * 17.9 + 1) + 0.05 * Math.sin(t * 29.1 + 2); light.intensity = power * k * fl; light.position.x = 0.05 * size * Math.sin(t * 9.1); if (ember) ember.emissiveIntensity = 0.55 * k * fl; };
  return g;
}

/** Yıldırımın t anındaki parlaklığı ve kaçıncı olduğu. Saniyede en çok iki parlama: ışığa duyarlı izleyici için güvenli sınırın altında. */
export function strikeAt(t, { every = 4, seed = 1, first = 0.6 } = {}) {
  const E = Math.max(1.5, every), q = (t - first) / E, k = Math.floor(q); if (k < 0) return { i: 0, v: 0 }; const d = (q - k) * E - rnd(seed, k) * E * 0.3; if (d < 0) return { i: k, v: 0 };
  return { i: k, v: sm(0, 0.03, d) * (1 - sm(0.05, 0.22, d)) + 0.6 * sm(0.5, 0.54, d) * (1 - sm(0.56, 1.05, d)) };
}
/** Yıldırım: dallanan kırık çizgi (kameraya dönük şerit), gökten gelen soğuk ışık. */
export function createBolts({ every = 4, seed = 1, color = '#bcd4ff', at = null, height = 34, power = 5 } = {}) {
  const g = new THREE.Group(), VAR = 5, bolts = [], col = new THREE.Color(color), u = { uCol: { value: col }, uV: { value: 0 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute vec3 next; attribute vec2 sw; varying float vS, vB; void main() { vS = sw.x; vB = sw.y; vec4 a = modelViewMatrix * vec4(position, 1.0), b = modelViewMatrix * vec4(next, 1.0); vec2 d = normalize(b.xy - a.xy + 1e-5); a.xy += vec2(-d.y, d.x) * sw.x * sw.y * 0.62; gl_Position = projectionMatrix * a; }',
    fragmentShader: 'uniform vec3 uCol; uniform float uV; varying float vS, vB; void main() { float r = abs(vS), a = exp(-r * r * 9.0) * 0.22 + smoothstep(0.16, 0.05, r) * 3.6; gl_FragColor = vec4(mix(uCol, vec3(1.0), smoothstep(0.2, 0.0, r)) * a * uV * min(1.0, vB + 0.25) * smoothstep(1.0, 0.7, r) * 2.4, 1.0); }' });
  for (let v = 0; v < VAR; v++) {
    let s = seed * 31 + v * 7.7; const R = () => rnd(s += 1.37, 5), pos = [], nxt = [], sw = [], idx = [];
    const line = (a, b, w, depth) => { let P = [a, b]; for (let k = 0; k < 6; k++) { const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const p = P[i - 1], q = P[i], L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * 0.17; Q.push([(p[0] + q[0]) / 2 + (R() - 0.5) * 2 * L, (p[1] + q[1]) / 2 + (R() - 0.5) * L * 0.6, (p[2] + q[2]) / 2 + (R() - 0.5) * L], q); } P = Q; }
      P.forEach((p, i) => { const n = P[i + 1] ?? [2 * p[0] - P[i - 1][0], 2 * p[1] - P[i - 1][1], 2 * p[2] - P[i - 1][2]], wi = w * (depth ? 1 - (i / P.length) * 0.85 : 1), b0 = pos.length / 3; for (const e of [-1, 1]) { pos.push(...p); nxt.push(...n); sw.push(e, wi); } if (i < P.length - 1) idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2); if (depth < 2 && i > 5 && i < P.length - 8 && R() < (depth ? 0.03 : 0.075)) { const l = height * (0.12 + 0.2 * R()) * (1 - 0.4 * depth), an = (R() - 0.5) * 2.4; line(p, [p[0] + Math.sin(an) * l, p[1] - Math.cos(an) * l, p[2] + (R() - 0.5) * l * 0.4], w * 0.45, depth + 1); } }); };
    line([(R() - 0.5) * 10, height, 0], [(R() - 0.5) * 8, -1, 0], 1, 0); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('next', new THREE.Float32BufferAttribute(nxt, 3)); geo.setAttribute('sw', new THREE.Float32BufferAttribute(sw, 2)); geo.setIndex(idx); const b = new THREE.Mesh(geo, m); b.frustumCulled = false; b.renderOrder = 61; bolts.push(b); g.add(b);
  }
  const flash = new THREE.DirectionalLight(color, 0), fill = new THREE.AmbientLight(color, 0); g.add(flash, flash.target, fill);
  g.update = (t, k = 1) => { const { i, v } = strikeAt(t, { every, seed }), x = at ? at[0] : (rnd(seed, i * 3 + 1) - 0.5) * 46, z = at ? at.at(-1) : -44 - 14 * rnd(seed, i * 3 + 2), on = v * k; g.visible = k > 0; bolts.forEach((b, n) => { b.visible = on > 0.02 && n === i % VAR; b.position.set(x, 0, z); }); u.uV.value = on; flash.position.set(x, height * 0.8, z * 0.4 + 6); flash.intensity = power * on; fill.intensity = 0.16 * power * on; };
  return g;
}

/** Kutup ışığı: gökte asılı, yukarı doğru uzayan perdeler. Uzakta çizilir; önündeki her şey onu örter. */
export function createAurora({ colors = ['#3dffa2', '#7a5cff'], speed = 1, height = 1 } = {}) {
  const u = { uT: { value: 0 }, uK: { value: 1 }, uA: { value: new THREE.Color(colors[0]) }, uB: { value: new THREE.Color(colors[1] ?? colors[0]) } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z *= 0.99999; }',
    fragmentShader: `${PERLIN} uniform float uT, uK; uniform vec3 uA, uB; varying vec3 vD;
      void main() { vec3 rd = normalize(vD); if (rd.y < 0.02) discard; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec3 L = vec3(0.0); const int N = 44;
        for (int i = 0; i < N; i++) { float h = (float(i) + j) / float(N), t = (1.0 + h * ${f1(0.85 * height)}) / (rd.y * 1.1 + 0.05); vec2 p = rd.xz * t * 0.95; float w = 0.55 * perlin(vec3(p * 0.45, uT * 0.05)) + 0.22 * perlin(vec3(p * 1.4 + 9.0, uT * 0.09)); float s = abs(fract((p.y + w * 1.7) * 0.42) - 0.5) * 2.0, c = exp(-s * s * 90.0); float ray = 0.45 + 0.55 * smoothstep(-0.35, 0.5, perlin(vec3(p.x * 9.0 + w * 14.0, 2.0, uT * 0.5))), amp = smoothstep(-0.35, 0.35, perlin(vec3(p * 0.4 + 4.0, uT * 0.07))); L += mix(uA, uB, smoothstep(0.15, 0.85, h)) * c * ray * amp * smoothstep(0.0, 0.08, h) * pow(1.0 - h, 1.7); }
        gl_FragColor = vec4(L / float(N) * 11.0 * uK * smoothstep(0.02, 0.12, rd.y), 1.0); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); s.frustumCulled = false; s.renderOrder = 62; s.update = (t, k = 1) => { s.visible = k > 0; u.uT.value = t * speed; u.uK.value = k; }; return s;
}

/** Yarı saydam malzeme (mum, yaprak, kulak, jöle): arkadan gelen ışık ince yerlerden geçer. mat: MeshPhysicalMaterial. uniform: mat.userData.uSss */
export function subsurface(mat, { tint = null, depth = 1 } = {}) {
  const u = { value: 0 }, c = { value: new THREE.Color(tint ?? mat.color).lerp(new THREE.Color('#ff5a3a'), tint ? 0 : 0.25) }; mat.userData.uSss = u;
  mat.onBeforeCompile = (s) => { s.uniforms.uSss = u; s.uniforms.uSssC = c;
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uSss; uniform vec3 uSssC;\nvoid main() {').replace('#include <opaque_fragment>', `{ vec3 V = normalize(vViewPosition); float rim = pow(1.0 - clamp(dot(normal, V), 0.0, 1.0), 1.6), thin = mix(0.35, 1.0, rim) * ${f1(depth)}; vec3 through = vec3(0.0);
      #if NUM_DIR_LIGHTS > 0
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 l = directionalLights[i].direction; through += directionalLights[i].color * (pow(clamp(dot(V, -normalize(l + normal * 0.35)), 0.0, 1.0), 3.0) * 1.2 + 0.32 * clamp(0.5 - 0.5 * dot(normal, l), 0.0, 1.0)); }
      #endif
      #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 d = pointLights[i].position + vViewPosition, l = normalize(d); through += pointLights[i].color * getDistanceAttenuation(length(d), pointLights[i].distance, pointLights[i].decay) * (pow(clamp(dot(V, -normalize(l + normal * 0.35)), 0.0, 1.0), 3.0) + 0.25 * clamp(0.5 - 0.5 * dot(normal, l), 0.0, 1.0)); }
      #endif
      outgoingLight += through * uSssC * thin * uSss * 0.5; }
      #include <opaque_fragment>`); };
  mat.customProgramCacheKey = () => `sss${depth}`; return mat;
}

/** El kamerası: kameranın o kareki duruşuna küçük, kapalı biçimli bir dönüş ve kayma ekler. style: calm, documentary, chase */
export function shakeCamera(camera, t, k = 1, style = 'documentary') {
  const [amp, hz, step] = { calm: [0.45, 0.55, 0], documentary: [0.95, 0.9, 0.25], chase: [1.7, 1.5, 1.1] }[style ?? 'documentary'], n = (s, f) => Math.sin(t * hz * f + s) * 0.55 + Math.sin(t * hz * f * 2.17 + s * 2.3) * 0.3 + Math.sin(t * hz * f * 4.63 + s * 4.1) * 0.15, d = (Math.PI / 180) * amp * k, b = Math.abs(Math.sin(t * 5.9)) ** 0.7; camera.rotateY(d * n(1.3, 1.7)); camera.rotateX(d * (0.8 * n(4.1, 2.1) + step * 0.35 * (b - 0.6))); camera.rotateZ(d * 0.55 * n(7.7, 1.3)); camera.translateX(0.02 * k * amp * n(2.9, 1.1)); camera.translateY(0.02 * k * amp * (n(5.3, 1.5) + step * (b - 0.6)));
}
