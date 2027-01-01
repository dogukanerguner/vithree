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
    for (let j = 0; j < 9; j++) { const x = -7.2 + j * 1.8, r = K.rnd(0.55, 0.85); P.foliage(K, [x, r * 0.7, -6.5 + K.rnd(-0.2, 0.2)], [1.05, r, 0.6], draft ? 90 : front ? 60 : 200, snow ? '#50684e' : j % 3 ? green : '#7f9c46', 0.34, null, true); }
    for (let j = 0; j < 7; j++) { const x = K.rnd(-5, 5); P.foliage(K, [x, 0.24, -4.9 + K.rnd(-0.3, 0.3)], [0.5, 0.28, 0.3], draft ? 30 : 60, snow ? '#50684e' : '#5f9440', 0.24, null, true); if (!snow) P.foliage(K, [x, 0.40, -4.8], [0.46, 0.18, 0.28], draft ? 12 : 34, K.pick(P.BLOOMS), 0.085); }
    P.tree(K, k * 2.9, -4.2, { h: K.rnd(4.6, 5.4), color: green, n: snow ? 0 : n, y: 0, grate: false, spray: 0.34 }); P.tree(K, -k * 4.4, -8.2, { h: 5.8, color: K.pick(['#7da544', '#5f9446']), n: snow ? 0 : Math.round(n * 0.6), y: 0, grate: false, spray: 0.34 });
    K.at([-k * 2.9, 0, -18], 0, () => P.house(K, 7.4, { floors: 2, near: 0, on: true, lit: o.lit, snow })); K.at([k * 7.6, 0, -21], 0, () => P.house(K, 6, { floors: 2, near: 0, on: true, lit: o.lit, snow }));
  });
}
function street(K, side, u, o, i) {
  K.at([u, 0, 0], 0, () => {
    K.far(() => { K.box([0, 0, -1.6], [44, 0.10, 3.2], mat('paving', '#c9bda8')); K.box([0, 0, -10.6], [44, 0.10, 2.4], mat('paving', '#c9bda8')); }); K.at([0, 0, -11.6], 0, () => { let j = i; P.row(K, -19, 19, { ...o, on: true }, (mid) => ({ near: 0, shop: Math.abs(mid) < 13 ? P.SHOPS[(j++ * 3 + 1) % 8] : null, floors: 2 + (j % 2) })); });
    for (const x of [-3.6, 4.2]) P.lampPost(K, x, -9.8, o.lit > 0); P.tree(K, 1.2, -9.9, { h: 4.8, color: o.green, n: o.snow ? 0 : o.draft ? 400 : 800, y: 0.1, grate: false, spray: 0.34 }); P.tree(K, -7.4, -9.9, { h: 5.2, color: o.green, n: o.snow ? 0 : 500, y: 0.1, grate: false, spray: 0.34 });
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
  const dull = wet ? 0.8 : snow ? 1.3 : 1, gray = L.sky.reduce((a, b) => a + b) / 3, sky = L.sky.map((v, i) => (wet || snow ? gray * [0.94, 1, 1.07][i] : v) * dull), sun = dir && !wet && !snow ? L.sun : [0, 0, 0];
  /* İki ışık, iki gölge: güneş (sert) ve göğün odaya bakan yüzlere düşen parlak yanı (yumuşak). Güneş pencereden giriyorsa karşı evin yüzü gölgededir; yalnız eğime bağlı düz bir ortam
     ışığıyla o yüz tek renk bir karton gibi duruyordu. İkinci ışık saçağın, pervazın, tentenin ve ağacın altını koyultur. */
  const dSun = new THREE.Vector3(...(dir ?? [0.4, 0.8, 0.4])).normalize(), dSky = new THREE.Vector3(); sides.forEach(({ side }) => { if (side === 'back') dSky.z += 1; else if (side === 'front') dSky.z -= 1; else dSky.x += side === 'left' ? 1 : -1; }); if (dSky.lengthSq() < 0.1) dSky.set(0.3, 0, 1); dSky.normalize(); dSky.set(dSky.x - dSky.z * 0.45, 0.85, dSky.z + dSky.x * 0.45).normalize();
  g.deleteAttribute('aIrr'); const list = panes.slice(0, MAX), pad = (f) => Array.from({ length: MAX }, (_, i) => (list[i] ? f(list[i]) : new THREE.Vector3())), hz = [0.8, 0.86, 0.96];
  const haze = { morning: [0.92, 0.80, 0.66], day: [0.72, 0.82, 0.92], evening: [0.92, 0.56, 0.36], night: [0.04, 0.06, 0.14] }[time].map((v, i) => (wet || snow ? gray * hz[i] * dull * 1.1 : v * 0.75));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uWind: { value: wet ? 1.4 : 0.9 }, uGlow: { value: 1 }, uSunC: { value: new THREE.Vector3(...sun) }, uSkyC: { value: new THREE.Vector3(...sky) }, uSunD: { value: dSun }, uSkyD: { value: dSky }, uSunM: { value: new THREE.Matrix4() }, uSkyM: { value: new THREE.Matrix4() }, uSunS: { value: null }, uSkyS: { value: null }, uY0: { value: y0 }, uZebra: { value: new THREE.Vector4() }, uSnow: { value: snow ? 1 : 0 }, uWetO: { value: wet ? 1 : 0 }, uHz: { value: new THREE.Vector4(...haze, wet ? 0.03 : snow ? 0.028 : 0.007) }, uWP: { value: pad((p) => new THREE.Vector3(...p.p)) }, uWU: { value: pad((p) => new THREE.Vector3(...p.U).divideScalar(p.w)) }, uWV: { value: pad((p) => new THREE.Vector3(...p.V).divideScalar(p.h)) }, uWN: { value: pad((p) => new THREE.Vector3(...p.n)) } }, defines: { NW: Math.max(1, list.length) },
    vertexShader: `attribute vec3 aCol, aLoc; attribute vec4 aMat; uniform float uTime, uWind; varying vec3 vCol, vLoc, vWP, vWN; varying vec4 vMat; void main() { vec3 transformed = position; ${SWAY} vCol = aCol; vLoc = aLoc; vMat = aMat; vWP = transformed; vWN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(transformed, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vCol, vLoc, vWP, vWN; varying vec4 vMat; uniform float uTime, uGlow, uSnow, uWetO; uniform vec4 uZebra, uHz; uniform vec3 uWP[6], uWU[6], uWV[6], uWN[6], uSunC, uSkyC, uSunD, uSkyD; uniform float uY0; uniform mat4 uSunM, uSkyM; uniform highp sampler2DShadow uSunS, uSkyS;
      float shade(highp sampler2DShadow s, mat4 m, vec3 p, vec3 n, float w) { vec3 q = (m * vec4(p, 1.0)).xyz; mat3 R = transpose(mat3(m)); vec2 gr = vec2(dot(R[0], n), dot(R[1], n)) * (54.0 * 54.0 / (139.0 * 139.0)) / max(-dot(R[2], n), 0.0012); /* yüzün eğimi: geniş çekirdek kendi yüzünü gölge sanmasın */ if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0; float a = 0.0; for (int i = 0; i < 8; i++) { float t = float(i) * 2.4 + 0.4; vec2 o = vec2(cos(t), sin(t)) * w * sqrt((float(i) + 0.5) / 8.0); a += texture(s, vec3(q.xy + o, q.z + dot(gr, o))); } return a / 8.0; } ${ROOM_NOISE}${SURFACE}
      void main() { vec3 d = vWP - cameraPosition;
        #ifndef CLOSED
        bool seen = false; for (int i = 0; i < NW; i++) { float dn = dot(d, uWN[i]); if (dn >= 0.0) continue; float t = dot(uWP[i] - cameraPosition, uWN[i]) / dn; if (t <= 0.0 || t >= 1.0) continue; vec3 q = cameraPosition + d * t - uWP[i]; float a = dot(q, uWU[i]), b = dot(q, uWV[i]); if (a > 0.0 && a < 1.0 && b > 0.0 && b < 1.0) seen = true; } if (!seen) discard;
        #endif
        vec4 M = vec4(floor(vMat.x + 0.5), vMat.yzw); vec3 k = vCol, N = normalize(vWN);
        if (M.x == 10.0 && M.z > 0.5) { /* surgun karti: bir sap ve iki yaninda yapraklar; kart sayisi artmadan tac dolu ve ince gorunur */
          float ax = abs(vLoc.x * 2.0 - 1.0), sd = step(0.5, vLoc.x), yy = vLoc.y * 5.0 - ax * 1.3 + 0.5 * sd + 0.3 * vLoc.z, row = floor(yy), fy = fract(yy) - 0.5, rs = h21(vec2(row + 7.0 * sd, floor(vLoc.z * 977.0))), reach = (0.72 + 0.28 * rs) * sqrt(max(0.0, 1.0 - 0.8 * vLoc.y * vLoc.y)), q = clamp(ax / reach, 0.0, 1.0);
          if (abs(fy) > 0.50 * sqrt(sin(3.1416 * pow(q, 0.8)) + 1e-4) && ax > 0.05) discard;
          k *= (0.80 + 0.36 * rs) * (1.0 - 0.22 * smoothstep(0.10, 0.0, abs(fy))); } float px = length(fwidth(vWP)) * 0.7, r = M.y, h, mt, gl, tr, wt, fl; if (abs(M.x - 9.0) < 0.5) k = vec3(0.35); surface(M, vLoc, vWP, N, px, k, r, h, mt, gl, tr, wt, fl);
        if (uWetO > 0.0 && N.y > 0.6) k *= 0.7; k = mix(k, vec3(0.86, 0.90, 0.96), uSnow * smoothstep(0.35, 0.7, N.y + 0.2 * vn2(vWP.xz * 4.0) - 0.1));         vec3 Ng = normalize(vWN), ps = vWP + Ng * 0.03; float s1 = dot(uSunC, uSunC) > 0.0 ? max(0.0, dot(Ng, uSunD)) : 0.0, s2 = max(0.0, dot(Ng, uSkyD)); if (s1 > 0.0) s1 *= shade(uSunS, uSunM, ps, Ng, 0.0012); if (s2 > 0.0) s2 *= shade(uSkyS, uSkyM, ps, Ng, 0.005);
        vec3 E = uSkyC * (0.30 + 0.24 * Ng.y + 0.62 * s2) + uSunC * (s1 + 0.16 * (0.5 - 0.5 * Ng.y) * (0.4 + exp(-max(0.0, vWP.y - uY0) * 0.45))); /* son terim: güneşli yerden geri vuran sıcak ışık, yukarı çıktıkça azalır */
        if (M.x == 10.0 && M.z > 0.5) E += uSkyC * 0.28 + uSunC * 0.20 * vec3(0.9, 1.1, 0.5); /* yaprak isigi gecirir: tacin alti siyah kalmaz */
        vec3 c = gl > 0.0 ? vCol * gl * 1.1 : k * E;
        if (gl > 0.5 && gl < 0.6 && abs(Ng.y) < 0.1) { /* ışıklı pencere ve vitrin: içeride raflar ve eşya karaltıları, yukarıda lamba; düz sarı bir levha değil */
          vec2 q = vec2(vLoc.x * 3.1 + M.w, (vLoc.y + 1.0) * 1.75), i2 = floor(q), f2 = fract(q); float hI = 0.35 + 0.5 * h21(i2 + 1.7), wI = 0.24 + 0.2 * h21(i2 + 4.1), item = step(0.25, h21(i2 + 8.3)) * smoothstep(hI + 0.03, hI - 0.03, f2.y) * smoothstep(wI + 0.03, wI - 0.03, abs(f2.x - 0.5)), shelf = 1.0 - smoothstep(0.05, 0.08, f2.y);
          vec3 tint = mix(vec3(0.75, 0.30, 0.18), vec3(0.25, 0.42, 0.40), h21(i2 + 2.9)); c *= 0.62 + 0.45 * smoothstep(-1.0, 1.0, vLoc.y) + 0.25 * vn2(vLoc.xy * 1.7 + M.w); c *= mix(vec3(1.0), tint, item * 0.75); c *= 1.0 - 0.55 * shelf; c = mix(c, uHz.rgb, 0.10); }
        if (M.x > 14.5 && M.x < 15.5) { /* uzak pencere: koyu iç, yanlarda perde, üstte pervazın gölgesi; camda yansıyan gök yukarı doğru açılır, altta karşı sıranın koyu çizgisi kırılır */
          float hh = max(M.z, 0.5) * 0.5, top = hh - vLoc.y, sd = h21(vec2(M.w, 3.0)), ar = abs(vLoc.x) / (hh * 0.6); vec3 cu = mix(vec3(0.62, 0.57, 0.48), vec3(0.50, 0.55, 0.58), sd) * (0.8 + 0.2 * sin(vLoc.x * 70.0));
          c = mix(vec3(0.035, 0.04, 0.05), cu * uSkyC * 0.75, M.z < 1.9 ? smoothstep(0.50, 0.54, ar + 0.10 * sd) : 0.0) * (1.0 - 0.6 * smoothstep(0.22, 0.0, top));
          vec3 rd = reflect(normalize(d), Ng); float up = rd.y + 0.10 * (sd - 0.5) + 0.05 * vLoc.y, line = smoothstep(-0.02, 0.10, up + 0.05 * vn2(vWP.xz * 1.1 + vWP.yy * 0.8)), fr = 0.10 + 0.55 * pow(1.0 - abs(dot(normalize(d), Ng)), 3.0);
          c += mix(uSkyC * 0.35, uHz.rgb * 1.15, line) * (fr + 0.16); } c = mix(uHz.rgb, c, exp(-uHz.w * length(d))); gl_FragColor = vec4(c * uGlow, 1.0); }` });
  // Kamera kapalı odanın içindeyken duvarlar zaten örter: "discard"sız eşi kullanılır (discard erken derinlik elemesini kapatır, kare başına ~0,4 ms).
  const m2 = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: m.uniforms, defines: { ...m.defines, CLOSED: 1 }, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader });
  const mesh = new THREE.Mesh(g, m); mesh.userData.closed = (v) => { mesh.material = v ? m2 : m; }; mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'outside'; mesh.userData.noOutline = true; bakeShade(mesh, m.uniforms, { dSun, dSky, sunny: sun[0] > 0, size: draft ? 1024 : 2048 }); return mesh;
}
/** İki ışığın gölge haritası: dışarısı durağandır, bu yüzden ilk çizimde bir kez çıkarılır (kareden bağımsız; sonraki kareler yalnız okur). */
function bakeShade(mesh, U, { dSun, dSky, sunny, size }) {
  const made = [], flat = () => { const t = new THREE.DepthTexture(1, 1); t.compareFunction = THREE.LessEqualCompare; t.needsUpdate = true; /* yüklenmeyen doku bağlanmaz: kart çizimi sessizce reddeder */ return t; }, one = flat(); U.uSunS.value = U.uSkyS.value = one; let done = false;
  mesh.onBeforeRender = (renderer) => {
    if (done) return; done = true;
    const scene = new THREE.Scene(), m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }), copy = new THREE.Mesh(mesh.geometry, m), old = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), auto = renderer.shadowMap.autoUpdate, clear = renderer.autoClear; copy.frustumCulled = false; scene.add(copy); renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
    for (const [d, M, T, on, half] of [[dSun, U.uSunM, U.uSunS, sunny, 27], [dSky, U.uSkyM, U.uSkyS, true, 27]]) {
      if (!on) continue; const rt = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); rt.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); rt.depthTexture.compareFunction = THREE.LessEqualCompare; rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.LinearFilter;
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 140); cam.position.copy(d).multiplyScalar(70); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); renderer.setRenderTarget(rt); renderer.render(scene, cam);
      M.value.makeTranslation(0.5, 0.5, 0.5 - 0.0002).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5)).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); T.value = rt.depthTexture; made.push(rt); }
    renderer.setRenderTarget(old, face, mip); renderer.shadowMap.autoUpdate = auto; renderer.autoClear = clear; m.dispose(); };
  mesh.geometry.addEventListener('dispose', () => { for (const t of made) { t.depthTexture.dispose(); t.dispose(); } made.length = 0; one.dispose(); U.uSunS.value = U.uSkyS.value = one; done = false; });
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
