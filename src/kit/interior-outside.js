// Pencerenin ardındaki gerçek dışarısı: bahçe (çim, çit, ağaçlar, komşu ev) ya da sokak (karşı sıra evler, kaldırım, lamba) aynı yapı takımıyla kurulur ve
// yalnız pencere deliklerinden görünür: her nokta için kameradan gelen ışının bir camdan geçip geçmediğine bakılır. Işığı çözümlüdür (gök + güneş), pişirme
// istemez. Gök ve en uzak sırt camın kendisindedir (interior-mat.js → paneMaterial); yağmur damlası ve yağış camın üstündeki ikinci kattır.
import * as THREE from 'three';
import { Kit, mat } from './interior-kit.js';
import { ROOM_NOISE, SURFACE, SWAY } from './interior-mat.js';
import * as P from './street-props.js';

const MAX = 6;
// sky, sun: yatay yüzeye düşen ışık (camın parlaklık biriminde) · lit: yanan pencere payı · haze: uzağın rengine karışma
const LIGHT = { morning: { sky: [0.22, 0.25, 0.30], sun: [0.62, 0.46, 0.29], lit: 0 }, day: { sky: [0.23, 0.27, 0.33], sun: [0.62, 0.57, 0.47], lit: 0 }, evening: { sky: [0.21, 0.19, 0.24], sun: [0.56, 0.29, 0.15], lit: 0.45 }, night: { sky: [0.10, 0.15, 0.30], sun: [0.08, 0.11, 0.2], lit: 0.6 } };

function garden(K, side, u, o, i) {
  const { snow, green, draft, front } = o, k = i % 2 ? 1 : -1, W = mat('plain', '#e9e4d8', { rough: 0.7 }), n = draft || front ? 420 : 900;
  K.at([u, 0, 0], 0, () => {
    K.far(() => { for (let j = 0; j < 40; j++) { const x = -8 + j * 0.41; K.box([x, 0, -5.6], [0.20, 1.05, 0.03], W); } for (const y of [0.3, 0.78]) K.box([0, y, -5.65], [16.4, 0.09, 0.04], W); for (let j = 0; j < 7; j++) K.box([-0.4 + k * 1.3 + 0.10 * Math.sin(j * 5), -0.02, -0.9 - j * 0.72], [0.72, 0.05, 0.46], mat('paving', '#b9b0a1')); });
    for (let j = 0; j < 9; j++) { const x = -7.2 + j * 1.8, r = K.rnd(0.55, 0.85); P.foliage(K, [x, r * 0.7, -6.5 + K.rnd(-0.2, 0.2)], [1.05, r, 0.6], draft ? 90 : front ? 60 : 200, snow ? '#50684e' : j % 3 ? green : '#7f9c46', 0.28); }
    for (let j = 0; j < 7; j++) { const x = K.rnd(-5, 5); P.foliage(K, [x, 0.24, -4.9 + K.rnd(-0.3, 0.3)], [0.5, 0.28, 0.3], draft ? 30 : 60, snow ? '#50684e' : '#5f9440', 0.16); if (!snow) P.foliage(K, [x, 0.40, -4.8], [0.46, 0.18, 0.28], draft ? 12 : 34, K.pick(P.BLOOMS), 0.085); }
    P.tree(K, k * 2.9, -4.2, { h: K.rnd(4.6, 5.4), color: green, n: snow ? 0 : n, y: 0, grate: false }); P.tree(K, -k * 4.4, -8.2, { h: 5.8, color: K.pick(['#7da544', '#5f9446']), n: snow ? 0 : Math.round(n * 0.6), y: 0, grate: false });
    K.at([-k * 2.9, 0, -18], 0, () => P.house(K, 7.4, { floors: 2, near: 0, on: true, lit: o.lit, snow })); K.at([k * 7.6, 0, -21], 0, () => P.house(K, 6, { floors: 2, near: 0, on: true, lit: o.lit, snow }));
  });
}
function street(K, side, u, o, i) {
  K.at([u, 0, 0], 0, () => {
    K.far(() => { K.box([0, 0, -1.6], [44, 0.10, 3.2], mat('paving', '#c9bda8')); K.box([0, 0, -10.6], [44, 0.10, 2.4], mat('paving', '#c9bda8')); }); K.at([0, 0, -11.6], 0, () => { let j = i; P.row(K, -19, 19, { ...o, on: true }, (mid) => ({ near: 0, shop: Math.abs(mid) < 13 ? P.SHOPS[(j++ * 3 + 1) % 8] : null, floors: 2 + (j % 2) })); });
    for (const x of [-3.6, 4.2]) P.lampPost(K, x, -9.8, o.lit > 0); P.tree(K, 1.2, -9.9, { h: 4.8, color: o.green, n: o.snow ? 0 : o.draft ? 400 : 800, y: 0.1, grate: false }); P.tree(K, -7.4, -9.9, { h: 5.2, color: o.green, n: o.snow ? 0 : 500, y: 0.1, grate: false });
  });
}
/** Dışarısı. sides: [{ side, u }] (her yanın en büyük penceresi), S: odanın ölçüleri, panes: kit'in camları, dir: güneşin yönü ya da null. Döner: Mesh (uniforms: uTime, uGlow). */
export function outsideMesh({ S, view, time, wx, seed, sides, panes, dir, draft }) {
  const K = new Kit(seed + 911), L = LIGHT[time], wet = wx === 'rain', snow = wx === 'snow', lit = Math.max(L.lit, wet ? 0.3 : 0), o = { snow, lit, draft, green: K.pick(['#6c9c42', '#7da544', '#5f9446']) }, y0 = S.ground ?? -0.32;
  K.group('out', () => { K.panel({ o: [-46, y0, 46], U: [1, 0, 0], V: [0, 0, -1], w: 92, h: 92, m: view === 'street' ? mat('paving', '#b8a994', { p: 1 }) : mat('asphalt', '#6f8f3e'), step: 6, caster: false });
    sides.forEach(({ side, u }, i) => { const [p, ry] = side === 'back' ? [[u, y0, S.zb], 0] : side === 'front' ? [[u, y0, S.zf], Math.PI] : side === 'left' ? [[-S.hx, y0, u], Math.PI / 2] : [[S.hx, y0, u], -Math.PI / 2]; K.at(p, ry, () => (view === 'street' ? street : garden)(K, side, 0, { ...o, front: side === 'front' }, i + seed)); }); });
  const g = K.geometries().out; { // hiçbir pencereden görünemeyecek yüzler atılır: camın dört köşesinin hepsine sırtı dönük üçgen (yaprak ve kumaş iki yüzlüdür, kalır)
    const I = g.index.array, Q = g.attributes.position.array, M = g.attributes.aMat.array, w = panes.flatMap((p) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => [0, 1, 2].map((k) => p.p[k] + p.U[k] * p.w * a + p.V[k] * p.h * b))), keep = [];
    for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, id = Math.round(M[I[i] * 4]), ux = Q[b] - Q[a], uy = Q[b + 1] - Q[a + 1], uz = Q[b + 2] - Q[a + 2], vx = Q[c] - Q[a], vy = Q[c + 1] - Q[a + 1], vz = Q[c + 2] - Q[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (id === 10 || id === 18 || w.some((q) => nx * (q[0] - Q[a]) + ny * (q[1] - Q[a + 1]) + nz * (q[2] - Q[a + 2]) > 0)) keep.push(I[i], I[i + 1], I[i + 2]); }
    g.setIndex(keep); g.userData.was = I.length / 3; }
  const N = g.attributes.normal, E = new Float32Array(N.count * 3), dull = wet ? 0.8 : snow ? 1.3 : 1, gray = L.sky.reduce((a, b) => a + b) / 3, sky = L.sky.map((v, i) => (wet || snow ? gray * [0.94, 1, 1.07][i] : v) * dull), sun = dir && !wet && !snow ? L.sun : [0, 0, 0], D = dir ?? [0.4, 0.8, 0.4];
  for (let i = 0; i < N.count; i++) { const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i), a = 0.55 + 0.45 * ny, s = Math.max(0, nx * D[0] + ny * D[1] + nz * D[2]); for (let c = 0; c < 3; c++) E[i * 3 + c] = sky[c] * a + sun[c] * s; }
  g.setAttribute('aIrr', new THREE.BufferAttribute(E, 3)); const list = panes.slice(0, MAX), pad = (f) => Array.from({ length: MAX }, (_, i) => (list[i] ? f(list[i]) : new THREE.Vector3())), hz = [0.8, 0.86, 0.96];
  const haze = { morning: [0.92, 0.80, 0.66], day: [0.72, 0.82, 0.92], evening: [0.92, 0.56, 0.36], night: [0.04, 0.06, 0.14] }[time].map((v, i) => (wet || snow ? gray * hz[i] * dull * 1.1 : v * 0.75));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uWind: { value: wet ? 1.4 : 0.9 }, uGlow: { value: 1 }, uZebra: { value: new THREE.Vector4() }, uSnow: { value: snow ? 1 : 0 }, uWetO: { value: wet ? 1 : 0 }, uHz: { value: new THREE.Vector4(...haze, wet ? 0.03 : snow ? 0.028 : 0.007) }, uWP: { value: pad((p) => new THREE.Vector3(...p.p)) }, uWU: { value: pad((p) => new THREE.Vector3(...p.U).divideScalar(p.w)) }, uWV: { value: pad((p) => new THREE.Vector3(...p.V).divideScalar(p.h)) }, uWN: { value: pad((p) => new THREE.Vector3(...p.n)) } }, defines: { NW: Math.max(1, list.length) },
    vertexShader: `attribute vec3 aCol, aLoc, aIrr; attribute vec4 aMat; uniform float uTime, uWind; varying vec3 vCol, vLoc, vIrr, vWP, vWN; varying vec4 vMat; void main() { vec3 transformed = position; ${SWAY} vCol = aCol; vLoc = aLoc; vIrr = aIrr; vMat = aMat; vWP = transformed; vWN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(transformed, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vCol, vLoc, vIrr, vWP, vWN; varying vec4 vMat; uniform float uTime, uGlow, uSnow, uWetO; uniform vec4 uZebra, uHz; uniform vec3 uWP[6], uWU[6], uWV[6], uWN[6]; ${ROOM_NOISE}${SURFACE}
      void main() { vec3 d = vWP - cameraPosition;
        #ifndef CLOSED
        bool seen = false; for (int i = 0; i < NW; i++) { float dn = dot(d, uWN[i]); if (dn >= 0.0) continue; float t = dot(uWP[i] - cameraPosition, uWN[i]) / dn; if (t <= 0.0 || t >= 1.0) continue; vec3 q = cameraPosition + d * t - uWP[i]; float a = dot(q, uWU[i]), b = dot(q, uWV[i]); if (a > 0.0 && a < 1.0 && b > 0.0 && b < 1.0) seen = true; } if (!seen) discard;
        #endif
        vec4 M = vec4(floor(vMat.x + 0.5), vMat.yzw); vec3 k = vCol, N = normalize(vWN); float px = length(fwidth(vWP)) * 0.7, r = M.y, h, mt, gl, tr, wt, fl; if (abs(M.x - 9.0) < 0.5) k = vec3(0.35); surface(M, vLoc, vWP, N, px, k, r, h, mt, gl, tr, wt, fl);
        if (uWetO > 0.0 && N.y > 0.6) k *= 0.7; k = mix(k, vec3(0.86, 0.90, 0.96), uSnow * smoothstep(0.35, 0.7, N.y + 0.2 * vn2(vWP.xz * 4.0) - 0.1)); if (M.x > 14.5 && M.x < 15.5) k = mix(k, uHz.rgb, 0.35);
        vec3 c = gl > 0.0 ? vCol * gl * 1.1 : k * vIrr; c = mix(uHz.rgb, c, exp(-uHz.w * length(d))); gl_FragColor = vec4(c * uGlow, 1.0); }` });
  // Kamera kapalı odanın içindeyken duvarlar zaten örter: "discard"sız eşi kullanılır (discard erken derinlik elemesini kapatır, kare başına ~0,4 ms).
  const m2 = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: m.uniforms, defines: { ...m.defines, CLOSED: 1 }, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader });
  const mesh = new THREE.Mesh(g, m); mesh.userData.closed = (v) => { mesh.material = v ? m2 : m; }; mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'outside'; mesh.userData.noOutline = true; return mesh;
}
/** Camın üstü: süzülen damlalar, dışarıda yağan kar ya da yağmur, eğik bakışta gök yansıması. */
export function glassMaterial({ wx, amount = 1, low = '#d6e8f4', seed = 1 }) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uGlow: { value: 1 }, uLow: { value: new THREE.Color(low) }, uRain: { value: wx === 'rain' ? Math.min(1.5, amount) : 0 }, uSnow: { value: wx === 'snow' ? Math.min(1.5, amount) : 0 }, uSeed: { value: (seed % 97) + 0.5 } },
    vertexShader: 'attribute vec3 aN, aU; varying vec3 vP, vN, vU; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = aN; vU = aU; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: /* glsl */ `uniform vec3 uLow; uniform float uTime, uGlow, uRain, uSnow, uSeed; varying vec3 vP, vN, vU; ${ROOM_NOISE}
      void main() { vec3 dw = normalize(vP - cameraPosition), d = vec3(dot(dw, vU), dw.y, -dot(dw, vN)), o = vec3(dot(vP, vU), vP.y, 0.0); float dz = max(d.z, 0.06), px = fwidth(o.x) + fwidth(o.y); vec3 c = uLow * 0.6; float a = pow(1.0 - abs(dot(dw, vN)), 4.0) * 0.4 + 0.02;
        if (uSnow > 0.0) { float s = 0.0; for (int i = 0; i < 5; i++) { float D = 0.8 + 1.7 * float(i); vec2 p = o.xy + d.xy * (D / dz); p.y += uTime * (0.55 + 0.10 * float(i)); p.x += 0.18 * sin(uTime * 0.8 + p.y * 1.3 + float(i)); vec2 q = floor(p * 4.4), f = fract(p * 4.4) - 0.5; float r = h21(q + float(i) * 31.0 + uSeed), R = 0.07 + 0.08 * h21(q + 7.7); s += step(1.0 - 0.24 * uSnow, r) * smoothstep(R, R * 0.35, length(f - (vec2(h21(q + 2.0), h21(q + 5.0)) - 0.5) * 0.7)); } s = min(1.0, s) * 0.85; c = mix(c, vec3(dot(uLow, vec3(0.40))) + 0.12, s / max(s + a, 1e-3)); a = max(a, s); }
        if (uRain > 0.0) { float s = 0.0; for (int i = 0; i < 3; i++) { float D = 1.5 + 3.0 * float(i); vec2 p = o.xy + d.xy * (D / dz); p.x += p.y * 0.08; p *= vec2(14.0, 0.8); p.y += uTime * 8.0 + h21(vec2(floor(p.x), float(i))) * 9.0; s += step(0.80, h21(floor(p) + float(i) * 13.0)) * smoothstep(0.35, 0.05, abs(fract(p.x) - 0.5)) * smoothstep(0.0, 0.3, fract(p.y)) * smoothstep(1.0, 0.8, fract(p.y)); } a += 0.13 * s * uRain;
          for (int i = 0; i < 3; i++) { float sc = i == 0 ? 13.0 : i == 1 ? 26.0 : 50.0, fd = 1.0 - smoothstep(0.02, 0.07, px * sc * 0.4); if (fd <= 0.0) continue; vec2 q = o.xy * sc; float cx = floor(q.x), trail = 0.0; if (i == 0) { float sp = 0.25 + 0.5 * h21(vec2(cx, 1.0)); q.x += 0.12 * sin(q.y * 1.3 + cx * 3.0); q.y = q.y * 0.4 + uTime * sp * 0.8 + 0.25 * sin(uTime * 0.9 + cx) + 9.0 * h21(vec2(cx, 3.0)); }
            vec2 k = floor(q), f = fract(q) - 0.5, j = (vec2(h21(k + 1.0), h21(k + 6.0)) - 0.5) * 0.5; float r = (0.13 + 0.20 * h21(k + 4.0)) * step(i == 0 ? 0.55 : 0.70, h21(k + 11.0)); if (r < 0.01) continue; vec2 e = f - j; if (i == 0) { e.y *= 0.55; trail = smoothstep(r * 0.45, 0.0, abs(e.x)) * smoothstep(0.0, 0.1, e.y) * (1.0 - smoothstep(0.1, 0.32, e.y)) * 0.25; } float m = smoothstep(r, r * 0.75, length(e)) * fd; vec3 w = mix(uLow * 1.05, uLow * 0.16, smoothstep(-r * 0.7, r * 0.8, e.y)) + uLow * 0.7 * smoothstep(r * 0.3, 0.0, length(e - vec2(-r * 0.3, r * 0.4))); c = mix(c, w, m); a = max(a, max(m * 0.62, trail * fd)); } }
        gl_FragColor = vec4(c * uGlow, clamp(a, 0.0, 1.0)); }` });
}
