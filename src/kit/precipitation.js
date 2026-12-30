// Yağış ve hava: kar, yağmur, dökülen yapraklar, çiçek yaprakları ve polen. Kamerayla birlikte gelen, dünyaya çakılı bir hacim:
//   const snow = createPrecipitation({ kind: 'snow', forest });      // ormanın rüzgârını, sisini, güneşini ve gölgesini paylaşır
//   forest.scene.add(snow);
//   forest.update(t, camera, …); snow.update(t, camera, { amount: 0.6 });
// Her tanenin yeri zamanın kapalı biçimli bir işlevidir; hiçbir şey birikmez, kareler her sırada çizilebilir.
import * as THREE from 'three';
import { outputDensity, targetDensity } from '../core/text.js';
import { mulberry32 } from 'vithree';
import { FOREST_FOG } from './forest.js';

// count adet · size tane boyu (m, en küçük–en büyük) · speed düşüş (m/sn) · drift rüzgârın taşıma hızı (m/sn, rüzgâr şiddeti 1 iken) · sway salınım (m)
// shutter pozlama (sn): hız × pozlama kadar iz · aperture mercek açıklığı (m): odak dışındaki tane büyür ve solar · boxes iç içe hacimlerin boyu (m)
const KINDS = {
  snow: { count: 42000, size: [0.0035, 0.0105], speed: 1.15, drift: 0.85, sway: 0.22, shutter: 1 / 60, aperture: 0.0042, boxes: [6, 17, 46], opacity: 0.95, color: ['#eef3fb'] },
  rain: { count: 26000, size: [0.0009, 0.0016], speed: 8.6, drift: 1.8, sway: 0, shutter: 1 / 45, aperture: 0.004, boxes: [6, 17, 44], opacity: 0.6, color: ['#dfe8f2'] },
  leaves: { count: 2400, size: [0.026, 0.05], speed: 1.05, drift: 1.15, sway: 0.5, shutter: 0, aperture: 0, boxes: [7, 17, 36], opacity: 1, color: ['#d08a18', '#c0561a', '#a8321a', '#7d4a22', '#c9a23a'], flat: true },
  petals: { count: 3600, size: [0.008, 0.015], speed: 0.75, drift: 1.1, sway: 0.4, shutter: 0, aperture: 0, boxes: [6, 16, 34], opacity: 1, color: ['#f6dfe4', '#f3c9d4', '#fbf3f0'], flat: true },
  pollen: { count: 6000, size: [0.0012, 0.003], speed: -0.03, drift: 0.14, sway: 0.4, shutter: 0, aperture: 0.007, boxes: [5, 14, 34], opacity: 0.8, color: ['#ffe9ae'] },
};
export const PRECIPITATION_KINDS = Object.keys(KINDS);

/**
 * Kameraya bağlı yağış katmanı → THREE.Mesh; mesh.update(time, camera, { amount, focus, wind, travel }).
 *   kind · forest (createForest'in döndürdüğü: rüzgâr, sis, güneş, gölge ondan gelir) · seed · count · size: [en küçük, en büyük] (m) · speed · drift · sway ·
 *   roofs: [{ texture, box }] (ormansız): yukarıdan yükseklik haritaları (street-life.js → roofMap); taneler bunların altında görünmez · update'te near: [uzaklık, pay]
 *   verilirse bundan yakındaki taneler kadrajın ortasından çekilir (yakın çekimde yüzün önünden geçmesin). ·
 *   shutter · aperture · focus (m) · opacity · color (bir renk ya da liste) · light (ormansız kullanımda ışığın rengi) · wind: [yön°, şiddet] · fog: { color, density } (ormansız).
 * amount (0…1) tanelerin kaçının göründüğüdür; canlandırılınca taneler tek tek belirir. Hız sabit olmalıdır; değişen rüzgârda gidilen yolu
 * `travel: [x, z]` (m) olarak ver. Hızlandırılmış çekimde `time` olarak kendi saatini ver.
 */
export function createPrecipitation({ kind = 'snow', forest = null, seed = 1, count, size, speed, drift, sway, shutter, aperture, focus = 12, opacity, color, light = '#ffffff', wind = null, fog = null, roofs = null } = {}) {
  const K = KINDS[kind];
  if (!K) throw new Error(`Precipitation: unknown kind "${kind}" (known: ${PRECIPITATION_KINDS.join(', ')})`);
  const P = { ...K, ...Object.fromEntries(Object.entries({ count, size, speed, drift, sway, shutter, aperture, opacity }).filter(([, v]) => v != null)) };
  const n = Math.max(1, Math.round(P.count * (count == null && forest?.draft ? 0.25 : 1))), R = mulberry32(seed * 7919 + 13), colors = [].concat(color ?? P.color).map((c) => new THREE.Color(c));
  const geo = new THREE.InstancedBufferGeometry(), A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 3);
  // Hacimler dıştan içe sıralıdır: uzaktakiler önce çizilir, yakındaki iri taneler onların üstüne biner.
  for (let i = 0; i < n; i++) {
    const u = i / n, box = u < 0.42 ? 2 : u < 0.965 ? 1 : 0, c = colors[Math.min(colors.length - 1, Math.floor(R() * colors.length))], k = P.flat ? 0.7 + 0.5 * R() : 1;
    A.set([R(), R(), R(), P.boxes[box]], i * 4); B.set([R(), R(), R(), R()], i * 4); C.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  const grid = P.flat ? 3 : 1, V = [], I = [];
  for (let j = 0; j <= grid; j++) for (let i = 0; i <= grid; i++) V.push((i / grid) * 2 - 1, (j / grid) * 2 - 1, 0);
  for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) { const a = j * (grid + 1) + i; I.push(a, a + 1, a + grid + 1, a + grid + 1, a + 1, a + grid + 2); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); geo.setIndex(I);
  geo.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4)); geo.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(C, 3));
  geo.instanceCount = n;

  const dir = (w) => new THREE.Vector3(Math.sin((w[0] * Math.PI) / 180), w[1], Math.cos((w[0] * Math.PI) / 180));
  const uniforms = {
    ...(forest?.uniforms ?? {}),
    uOutK: { value: 1 }, uT: { value: 0 }, uWindP: { value: dir(wind ?? [70, 1]) }, uTravel: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(...P.size) }, uMove: { value: new THREE.Vector4(P.speed, P.drift, P.sway, P.shutter) },
    uLens: { value: new THREE.Vector4(focus, P.aperture, 1000, 60) }, uAmount: { value: 1 }, uOpacity: { value: P.opacity },
    uLight: { value: new THREE.Color(light) }, uSunC: { value: new THREE.Color(0, 0, 0) }, uSunD: { value: forest?.sunDir ?? new THREE.Vector3(0, 1, 0) }, tShadowP: { value: null }, uShadowP: { value: forest?.sun.shadow.matrix ?? new THREE.Matrix4() }, uHazeP: { value: new THREE.Vector4(1, 1, 1, 0) },
    ...(roofs && { tRoofA: { value: roofs[0].texture }, uRoofA: { value: roofs[0].box }, tRoofB: { value: (roofs[1] ?? roofs[0]).texture }, uRoofB: { value: (roofs[1] ?? roofs[0]).box }, uRoofK: { value: new THREE.Vector4(...(roofs[0].decode ?? [1, 0]), ...((roofs[1] ?? roofs[0]).decode ?? [1, 0])) } }), /* decode: dokudaki değerden yüksekliğe [çarpan, taban] (derinlik olarak çizilen harita: street-life.js → crewMap) */ uNearP: { value: new THREE.Vector2(0, 1) },
  };
  if (fog) { const c = new THREE.Color(fog.color ?? '#c8d2e0'); uniforms.uHazeP.value.set(c.r, c.g, c.b, fog.density ?? 0.01); }
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: !P.flat, depthWrite: !!P.flat, side: THREE.DoubleSide, alphaToCoverage: !!P.flat,
    defines: { ...(roofs ? { P_ROOF: 1 } : {}), ...(forest ? { P_FOREST: 1 } : {}), ...(P.flat ? { P_FLAT: 1 } : {}), ...(kind === 'rain' ? { P_RAIN: 1 } : {}), ...(kind === 'pollen' ? { P_POLLEN: 1 } : {}), ...(kind === 'petals' ? { P_PETAL: 1 } : {}) },
    vertexShader: /* glsl */ `
      attribute vec4 aA, aB; attribute vec3 aC;
      uniform float uT, uAmount, uOpacity; uniform vec3 uWindP, uSunD; uniform vec2 uTravel, uSize; uniform vec4 uMove, uLens; uniform float uOutK; /* çizilen boy / kompozisyonun boyu: en küçük tane boyu ona göre (4K'da taneler incelmez) */
      uniform vec2 uNearP; varying vec2 vQ; varying float vA, vVis, vSoft; varying vec3 vC, vP, vN;
      #ifdef P_FOREST
        uniform mat4 uShadowP; uniform sampler2DShadow tShadowP;
      #endif
      #ifdef P_ROOF
        uniform sampler2D tRoofA, tRoofB; uniform vec4 uRoofA, uRoofB, uRoofK;
        float under(sampler2D m, vec4 b, vec2 k, vec3 p) { vec2 u = (p.xz - b.xy) * b.zw; if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) return 0.0; return step(p.y + 0.02, textureLod(m, u, 0.0).r * k.x + k.y); }
      #endif
      vec3 pRot(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
      void main() {
        float ph = aB.w * 6.2832, own = 0.72 + 0.56 * aB.x, box = aA.w; vec3 wdir = vec3(uWindP.x, 0.0, uWindP.z);
        vec3 vel = wdir * uWindP.y * uMove.y * (0.75 + 0.5 * aB.y) - vec3(0.0, uMove.x * own, 0.0);
        vec3 p = aA.xyz * box + vel * uT + vec3(uTravel.x, 0.0, uTravel.y);
        // Süzülme: iki ayrı dönemde salınım; türevi hıza eklenir (iz gerçek yöne uzar).
        float w1 = 0.7 + 0.9 * aB.z, w2 = 1.7 + 1.1 * aB.x; vec3 am = uMove.z * vec3(1.0, 0.28, 1.0);
        p += am * vec3(sin(uT * w1 + ph) + 0.4 * sin(uT * w2 + ph * 3.0), 0.6 * sin(uT * w2 + ph * 2.0), cos(uT * w1 * 0.86 + ph * 1.7) + 0.4 * cos(uT * w2 * 1.1 + ph * 5.0));
        vel += am * vec3(w1 * cos(uT * w1 + ph), 0.6 * w2 * cos(uT * w2 + ph * 2.0), -w1 * 0.86 * sin(uT * w1 * 0.86 + ph * 1.7));
        vec3 rel = mod(p - cameraPosition + box * 0.5, box) - box * 0.5; p = cameraPosition + rel;
        vec3 e = abs(rel) / (box * 0.5); float edge = 1.0 - smoothstep(0.72, 1.0, max(e.x, max(e.y, e.z)));
        float on = smoothstep(aB.y * 0.94, aB.y * 0.94 + 0.06, uAmount);
        vVis = 1.0;
        #ifdef P_FOREST
          vec4 sc = uShadowP * vec4(p, 1.0);
          if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0)))) vVis = texture(tShadowP, vec3(sc.xy, sc.z - 0.0015));
        #endif
        #ifdef P_ROOF
          on *= (1.0 - under(tRoofA, uRoofA, uRoofK.xy, p)) * (1.0 - under(tRoofB, uRoofB, uRoofK.zw, p));
        #endif
          if (uNearP.x > 0.0) { vec4 cq = projectionMatrix * viewMatrix * vec4(p, 1.0); on *= 1.0 - (1.0 - smoothstep(uNearP.x - uNearP.y, uNearP.x + uNearP.y, cq.w)) * (1.0 - smoothstep(0.42, 0.72, abs(cq.x / cq.w))); }
        vec4 mv = viewMatrix * vec4(p, 1.0); float dist = max(-mv.z, 0.02), size = mix(uSize.x, uSize.y, aB.z * aB.z) * (box < 20.0 ? 1.0 : 1.15);
        vQ = position.xy; vC = aC; vSoft = 0.3; vN = vec3(0.0, 1.0, 0.0);
        #ifdef P_FLAT
          // Yaprak: kendi ekseninde taklalar atan kıvrık bir levha.
          vec3 ax = normalize(aB.xyz - 0.5 + vec3(0.001, 0.0, 0.0)), q = vec3(position.x, 0.28 * position.y * position.y + 0.16 * position.x * position.x, position.y * 0.72) * size;
          float an = uT * (1.6 + 3.4 * aB.y) + ph; q = pRot(q, ax, an); vN = pRot(vec3(0.0, 1.0, 0.0), ax, an);
          float sway = 0.7 * sin(uT * w1 + ph); q = pRot(q, vec3(0.0, 0.0, 1.0), sway); vN = pRot(vN, vec3(0.0, 0.0, 1.0), sway);
          float px = size * uLens.z / dist; vA = on * edge * smoothstep(0.35, 0.9, dist) * min(1.0, px * 1.1 / uOutK); vP = p + q * step(0.001, vA) * max(1.0, 0.8 * uOutK / px);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        #else
          // Mercek: tanenin pikseldeki boyu + odak dışı dairesi. Işık aynı kalır, alan büyüdükçe tane solar.
          float px = size * uLens.z / dist, coc = min(uLens.y * uLens.z * abs(1.0 / dist - 1.0 / uLens.x), uLens.w), r = max(px, 0.75 * uOutK) + coc;
          vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz; vec2 sv = vv.xy - mv.xy / mv.z * vv.z; float sl = length(sv), len = 0.5 * sl * uMove.w * uLens.z / dist;
          vec2 dir = sl > 1e-4 ? sv / sl : vec2(0.0, 1.0), nor = vec2(-dir.y, dir.x);
          float a0 = min(px / (0.75 * uOutK), 1.0); a0 *= sqrt(a0);
          #ifdef P_RAIN
            a0 = min(px / 0.75, 1.0);
            vA = on * edge * uOpacity * a0 * px0(coc, r);
          #else
            vA = on * edge * uOpacity * a0 * pow(max(px, 0.75) / r, 1.6) * r / (r + 0.55 * len);
          #endif
          vA *= smoothstep(0.12, 0.35, dist); vSoft = mix(0.8, 0.5, smoothstep(2.0, 14.0, r));
          mv.xy += (nor * position.x * r + dir * position.y * (r + len)) * dist / uLens.z; vP = p;
          gl_Position = projectionMatrix * mv;
        #endif
        if (vA < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`.replace('px0(coc, r)', '(max(px, 0.75) / r)'),
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vA, vVis, vSoft; varying vec3 vC, vP, vN; uniform vec3 uLight, uSunC, uSunD; uniform vec4 uHazeP;
      #ifdef P_FOREST
        ${FOREST_FOG}
      #endif
      void main() {
        float a = vA; vec3 V = normalize(vP - cameraPosition), amb = uLight; float mu = max(dot(V, uSunD), 0.0);
        #ifdef P_FOREST
          amb = 0.55 * textureLod(uSkyCube, vec3(0.0, 1.0, 0.0), 5.0).rgb + 0.45 * textureLod(uSkyCube, normalize(vec3(V.x, 0.12, V.z)), 4.0).rgb;
          amb = min(amb, vec3(uFogMax));
        #endif
        #ifdef P_FLAT
          vec2 q = vQ;
          #ifdef P_PETAL
            float s = length(q * vec2(1.0, 1.15 + 0.3 * q.x)) - 0.95 + 0.18 * smoothstep(0.4, 1.0, q.x) * (1.0 - smoothstep(0.0, 0.3, abs(q.y)));
          #else
            float s = abs(q.y) - 0.95 * (1.0 - q.x * q.x) * (0.84 + 0.16 * abs(sin(q.x * 11.0)));
          #endif
          a *= clamp(0.5 - s / max(fwidth(s), 1e-3), 0.0, 1.0); if (a < 0.04) discard;
          vec3 N = normalize(vN); float nl = dot(N, uSunD) * (dot(N, V) < 0.0 ? 1.0 : -1.0);
          vec3 col = vC * (0.8 + 0.3 * smoothstep(0.0, 0.1, abs(q.y))) * (amb * 0.8 + uSunC * vVis * (max(nl, 0.0) * 0.32 + max(-nl, 0.0) * 0.3 * vC));
        #else
          float r = length(vQ); if (r > 1.0) discard;
          #ifdef P_RAIN
            float body = (1.0 - vQ.x * vQ.x) * (1.0 - vQ.y * vQ.y); a *= body; vec3 col = vC * (amb * 1.15 + uSunC * vVis * (0.02 + 0.35 * pow(mu, 8.0)));
          #else
            a *= 1.0 - smoothstep(1.0 - vSoft, 1.0, r);
            #ifdef P_POLLEN
              vec3 col = vC * (amb * 0.25 + uSunC * vVis * (0.05 + 0.9 * pow(mu, 5.0)));
            #else
              vec3 col = vC * (amb * 0.95 + uSunC * vVis * (0.1 + 0.4 * pow(mu, 6.0)));
            #endif
          #endif
        #endif
        #ifdef P_FOREST
          col = fFog(col, vP);
        #else
          col = mix(uHazeP.rgb, col, exp(-uHazeP.w * length(vP - cameraPosition)));
        #endif
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat), v2 = new THREE.Vector2();
  mesh.frustumCulled = false; mesh.renderOrder = P.flat ? 0 : 12; Object.assign(mesh.userData, { noOutline: true, forestSkipDepth: true });
  const lens0 = [1000, 1080]; // update'in verdiği piksel ölçeği ve onun yüksekliği
  mesh.update = (time, camera, { amount = 1, focus: fd = focus, wind: w = wind, travel = null, height = null, near = null } = {}) => {
    uniforms.uNearP.value.set(...(near ?? [0, 1]));
    uniforms.uT.value = time; uniforms.uAmount.value = amount; mesh.visible = amount > 0;
    if (w) uniforms.uWindP.value.copy(dir(w)); else if (forest) uniforms.uWindP.value.copy(forest.uniforms.uWind.value);
    if (travel) { uniforms.uTravel.value.set(...travel); uniforms.uWindP.value.y = 0; }
    const h = height ?? forest?.height ?? 1080;
    uniforms.uLens.value.set(fd, P.aperture, camera.projectionMatrix.elements[5] * h * 0.5, h * 0.045);
    lens0[0] = uniforms.uLens.value.z; lens0[1] = h;
    if (forest) { uniforms.tShadowP.value = forest.sun.shadow.map?.depthTexture ?? null; uniforms.uSunC.value.copy(forest.sun.color).multiplyScalar(forest.sun.intensity); }
  };
  mesh.onBeforeRender = (renderer) => { const k = targetDensity(renderer); uniforms.uOutK.value = k; if (forest) { const l = uniforms.uLens.value, q = k / outputDensity.value; l.z = lens0[0] * q; l.w = lens0[1] * 0.045 * q; } /* ormanda: küçük sabit hedefte (pozlama ölçümü) taneler her ölçekte aynı çizilir */ if (!forest) { const h = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(v2).y, l = uniforms.uLens.value; l.z = lens0[0] * (h / lens0[1]); l.w = h * 0.045; } }; // update'in değerinden hesaplanır, üstüne çarpılmaz: başka boyda bir hedefe (denetimin ölçüm geçişi) çizilip dönünce kayan nokta artığı kalıyor, aynı kare ikinci çizimde bir damla farkla çıkıyordu
  mesh.dispose = () => { geo.dispose(); mat.dispose(); };
  return mesh;
}
