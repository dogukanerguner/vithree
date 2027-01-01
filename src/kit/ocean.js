// Açık deniz: Gerstner dalgaları, gökyüzünün Fresnel yansıması, güneş pırıltısı, tepelerde saçılma ve köpük.
//   const ocean = createOcean({ renderer });            // sahne, gökyüzü, güneş ve su yüzeyi
//   ocean.update(time, camera);                         // her karede: her şey verilen zamandan türetilir
//   ocean.ride(boat, x, z, time, { size: 8 });          // bir nesneyi dalgaların üstünde yüzdür
//   ocean.sample(x, z, time).y                          // o noktadaki su yüksekliği (ve normali)
// Dalgalar kapalı biçimli bir toplamdır: aynı tablo hem gölgelendiricide hem CPU'da kullanılır, durum tutulmaz.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mulberry32 } from 'vithree';

const GRAVITY = 9.81, RAD = Math.PI / 180;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Dalga tablosu: en uzundan en kısaya geometrik dizilmiş sinüs dalgaları. İlk `geo` tanesi yüzeyi gerçekten
 * oynatır (köşe gölgelendiricisi ve CPU), kalanı yalnızca piksel normalinde yaşar.
 * Her dalga: { dx, dz, k, a, w, phase, q, length }.
 */
export function oceanWaves({ seed = 7, wind = 25, height = 1, choppiness = 0.85, count = 44, longest = 70, shortest = 0.14, spread = 1 } = {}) {
  const rand = mulberry32(seed), waves = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const length = longest * Math.pow(shortest / longest, u) * (0.88 + 0.24 * rand());
    const k = (2 * Math.PI) / length;
    // Diklik (k·a): uzun ölü dalgalar yatık, orta boylar en dik, kısa kırışıklar yine yatık.
    const steep = (0.03 + 0.06 * ss(0, 0.35, u) - 0.025 * ss(0.6, 1, u)) * (0.75 + 0.5 * rand()) * (i < 2 ? 1.25 : 1);
    // Yön: uzun dalgalar rüzgâra yakın, kısa dalgalar dağınık. İlk dalga başka yönden gelen ölü dalgadır.
    const fan = (16 + 62 * u) * spread, ang = (wind + (i === 0 ? 34 : (rand() * 2 - 1) * fan)) * RAD;
    waves.push({ dx: Math.sin(ang), dz: Math.cos(ang), k, a: (steep * height) / k, w: Math.sqrt(GRAVITY * k), phase: rand() * Math.PI * 2, q: 0, length });
  }
  waves.sort((p, q) => q.length - p.length);
  const geo = waves.filter((w) => w.length >= 2.2).length;
  // Yatay kayma: gerçek trokoidin `choppiness` katı; toplam sıkışma 1'i geçmesin diye sınırlanır (yüzey kendine dolanmaz).
  const total = waves.slice(0, geo).reduce((s, w) => s + w.k * w.a, 0), q = choppiness / Math.max(1, total * 0.85);
  waves.forEach((w) => { w.q = q; });
  waves.geo = geo;
  return waves;
}

const VERT = /* glsl */ `
  uniform vec4 uWA[NW]; uniform vec4 uWB[NW];
  uniform float uTime; uniform vec2 uApex; uniform vec3 uGrid;
  varying vec2 vP0; varying vec3 vW;
  void main() {
    vec2 p = (modelMatrix * vec4(position, 1.0)).xz;
    // Izgaranın bu noktadaki adımı: bir dalga iki köşe arasına sığmıyorsa yüzeyi oynatmaz (kıpırtı yapmasın).
    vec2 rd = p - uApex; float r = length(rd); rd = r > 1e-4 ? rd / r : vec2(0.0, -1.0); vec2 td = vec2(-rd.y, rd.x);
    float dr = uGrid.y * (r + uGrid.x), dt = r * uGrid.z;
    vec3 d = vec3(0.0);
    for (int i = 0; i < NG; i++) {
      vec2 D = uWA[i].xy; float k = uWA[i].z, A = uWA[i].w;
      float wt = 1.0 - smoothstep(1.3, 2.8, k * (abs(dot(D, rd)) * dr + abs(dot(D, td)) * dt));
      float th = k * dot(D, p) - uWB[i].x * uTime + uWB[i].y;
      d.xz += wt * uWB[i].z * A * D * cos(th); d.y += wt * A * sin(th);
    }
    vP0 = p; vW = vec3(p.x, 0.0, p.y) + d;
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  }`;

const FRAG = /* glsl */ `
  uniform vec4 uWA[NW]; uniform vec4 uWB[NW]; uniform vec4 uFoamAt[NF];
  uniform float uTime, uFog, uFoam, uAmp, uRough, uSunPower;
  uniform vec3 uSunDir, uSunColor, uDeep, uScatter;
  uniform samplerCube uEnv;
  varying vec2 vP0; varying vec3 vW;
  const float PI = 3.14159265;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return 0.5 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.2 * vn(p * 4.1 + 3.7); }
  /* Kabarcık ağı: hücre kenarlarında 1, hücrenin içinde 0 (en yakın iki noktanın uzaklık farkı). Köpük suda böyle durur: yoğun yerde dolu, seyrelince delik delik bir ağ. */
  float web(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), q = i + g, r = g + vec2(h21(q), h21(q + 17.3)) * 0.9 - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return 1.0 - smoothstep(0.0, 0.42, sqrt(b) - sqrt(a)); }
  vec2 grad(vec2 p) { float a = vn(p); return vec2(vn(p + vec2(0.3, 0.0)) - a, vn(p + vec2(0.0, 0.3)) - a) / 0.3; }
  void main() {
    vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
    vec2 dpx = dFdx(vP0), dpy = dFdy(vP0);
    // ── Normal: bütün dalgaların türevi. Pikselden küçük dalgalar normalden çıkar, pürüzlülüğe eklenir. ──
    vec2 slope = vec2(0.0); float comp = 0.0, lost = 0.0, fine = 0.0;
    for (int i = 0; i < NW; i++) {
      vec2 D = uWA[i].xy; float k = uWA[i].z, ka = k * uWA[i].w;
      float w = 1.0 - smoothstep(0.5, 2.0, k * (abs(dot(D, dpx)) + abs(dot(D, dpy))));
      float th = k * dot(D, vP0) - uWB[i].x * uTime + uWB[i].y, s = sin(th), c = cos(th);
      slope += w * ka * c * D;
      if (i < NG) comp += w * uWB[i].z * ka * s; else fine += w * ka * s;
      lost += (1.0 - w * w) * ka * ka * 0.5;
    }
    // Kılcal kırışıklar: yalnızca yakında görünür, uzakta pürüzlülüğe karışır.
    float px = max(length(dpx), length(dpy)), m1 = 1.0 - smoothstep(0.03, 0.12, px), m2 = 1.0 - smoothstep(0.012, 0.045, px);
    slope += 0.05 * m1 * grad(vP0 * 6.3 + uTime * vec2(0.5, 0.31)) + 0.04 * m2 * grad(vP0 * 17.0 - uTime * vec2(0.4, 0.7));
    float m3 = 1.0 - smoothstep(0.004, 0.016, px); if (m3 > 0.0) slope += 0.035 * m3 * grad(vP0 * 47.0 + uTime * vec2(0.9, -0.5)); /* kameranın dibinde su cam gibi kalmaz */
    lost += 0.0012 * (1.0 - m1 * m1) + 0.0008 * (1.0 - m2 * m2);
    vec3 N = normalize(vec3(-slope.x, 1.0 - comp, -slope.y));
    float NdV = dot(N, V);
    // Bakışa sırtını dönen ya da onu sıyıran kırışık gerçekte önündekinin arkasında kalır: normal, bakışa doğru yumuşakça yatırılır. Keskin
    // bir çevirme, sığ açıda kenarı çizilmiş gibi duran yansıma lekeleri bırakır.
    vec3 Ng = NdV < 0.0 ? normalize(N - 1.05 * NdV * V) : N; float NgV = max(dot(Ng, V), 0.0);                          // güneş pırıltısı için: ince sırtlar parlamayı sürdürür
    { float m = NdV - 0.15, nd = 0.15 + 0.5 * (m + sqrt(m * m + 0.012)); N = normalize(N + (nd - NdV) * V); NdV = max(dot(N, V), 0.001); }
    float a2 = clamp(uRough * uRough + 2.0 * lost, 0.0002, 0.6);

    // ── Yansıma: gökyüzü küpü. Dalgalı denizde ufka yakın bile yansıma tam olmaz (yüzeyler bakışa eğiktir). ──
    float cosV = sqrt(NdV * NdV + 1.6 * lost + 0.0006);
    float F = 0.02 + 0.98 * pow(1.0 - min(cosV, 1.0), 5.0);
    vec3 R = reflect(-V, N); float ry = R.y; R.y = 0.5 * (ry + sqrt(ry * ry + 0.03)) + 0.03 + 1.2 * lost; R = normalize(R);
    vec3 refl = textureLod(uEnv, R, 1.2 + 6.0 * sqrt(a2)).rgb;
    // Gökyüzünün ortalama ışığı: tepe ve dört yandan en bulanık düzey.
    vec3 ambient = 0.4 * textureLod(uEnv, vec3(0.0, 1.0, 0.0), 7.0).rgb + 0.15 * (textureLod(uEnv, vec3(1.0, 0.35, 0.0), 7.0).rgb + textureLod(uEnv, vec3(-1.0, 0.35, 0.0), 7.0).rgb + textureLod(uEnv, vec3(0.0, 0.35, 1.0), 7.0).rgb + textureLod(uEnv, vec3(0.0, 0.35, -1.0), 7.0).rgb);

    // ── Suyun gövdesi: derin renk, güneşe karşı bakarken tepelerde ışık geçirgenliği ──
    float crest = smoothstep(-0.15, 1.0, vW.y / uAmp);
    float through = pow(max(dot(V, -normalize(vec3(uSunDir.x, 0.15, uSunDir.z))), 0.0), 3.0);
    vec3 body = uDeep * (ambient * 4.5 + uSunColor * 0.15 * max(uSunDir.y, 0.0));
    body += uScatter * (ambient * 0.45 + uSunColor * 0.2 * through) * crest * (0.35 + 0.65 * (1.0 - max(NdV, 0.0)));
    vec3 col = mix(body, refl, F * (1.0 - 0.6 * smoothstep(0.05, 0.5, -ry)));                    // aşağı giden yansıma öteki dalgayı görür: göğü değil, koyu suyu

    // ── Güneş pırıltısı (GGX): pürüzlülük uzaklıkla artar, pırıltı yolu ufka doğru genişler ──
    vec3 H = normalize(V + uSunDir); float NdH = max(dot(Ng, H), 0.0), NdL = max(dot(Ng, uSunDir), 0.0);
    float dd = NdH * NdH * (a2 - 1.0) + 1.0, Dg = a2 / (PI * dd * dd);
    float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    col += uSunColor * uSunPower * min(Dg * Fh * NdL / (4.0 * NgV * max(NdL, 0.02) + 0.12), 60.0) * smoothstep(-0.02, 0.03, uSunDir.y);

    // ── Köpük: dalga tepesinin sıkıştığı yerde ve yüzen nesnelerin çevresinde ──
    float n1 = mix(fbm(vP0 * 0.9 + vec2(0.0, uTime * 0.05)), 0.5, smoothstep(0.2, 0.9, px));
    float n2 = mix(fbm(vP0 * 4.3 - vec2(uTime * 0.11, 0.0)), 0.5, smoothstep(0.05, 0.2, px));
    float n3 = mix(fbm(vP0 * 13.0 + vec2(uTime * 0.07, uTime * 0.05)), 0.5, smoothstep(0.02, 0.07, px));
    float lace = n1 * 0.5 + n2 * 0.3 + n3 * 0.2;
    float foam = smoothstep(0.0, 0.18, comp + fine * 0.3 - (1.0 - uFoam) * 0.72 + (n1 - 0.5) * 0.3 + (n2 * 0.6 + n3 * 0.4 - 0.5) * 0.5) * step(0.001, uFoam);
    float wide = smoothstep(-0.22, 0.18, comp + fine * 0.3 - (1.0 - uFoam) * 0.72 + (n1 - 0.5) * 0.45) * step(0.001, uFoam);
    for (int i = 0; i < NF; i++) {
      vec4 f = uFoamAt[i]; float d = length(vW.xz - f.xy) / max(f.z, 1e-3);
      float ring = smoothstep(1.0, 0.5, d + (n1 - 0.5) * 0.5);
      foam = max(foam, f.w * ring * (0.22 + 0.78 * smoothstep(0.42, 0.62, n2 * 0.55 + n3 * 0.45 + comp * 0.15)));
      wide = max(wide, f.w * 0.9 * smoothstep(1.3, 0.45, d + (n1 - 0.5) * 0.7));
    }
    foam *= 0.45 + 0.55 * smoothstep(0.35, 0.6, n3 * 0.6 + n2 * 0.4);
    /* Yakın köpük: yumuşak gürültü yakından pamuk parçası gibi durur. Üç boyda kabarcık ağı (60, 20 ve 7 cm) köpüğün miktarıyla eşiklenir: ortası dolu, kenarı dantel. Ağ, çizilemeyecek
       kadar uzakta söner ve eski örtü kalır. Dalgayla birlikte akar (vP0 durgun sudaki yerdir) ve ağır ağır eğilip bükülür. */
    if (wide > 0.01 && px < 0.16) {
      float k1 = 1.0 - smoothstep(0.05, 0.16, px), k2 = 1.0 - smoothstep(0.018, 0.055, px), k3 = 1.0 - smoothstep(0.006, 0.02, px); vec2 q = vP0 + 0.22 * (vec2(n2, n3) - 0.5) + uTime * vec2(0.03, 0.02);
      float w1 = web(q * 1.7), w2 = k2 > 0.0 ? web(q * 5.1 + 3.7) : 0.0, w3 = k3 > 0.0 ? web(q * 14.0 + 9.1) : 0.0;
      float net = w1 * 0.42 + mix(0.35, w2, k2) * 0.34 + mix(0.35, w3, k3) * 0.24, at = mix(0.98, -0.12, wide), lacy = smoothstep(at, at + 0.42, net) * (0.35 + 0.65 * wide) * mix(1.0, 0.55 + 0.6 * w3, k3 * (1.0 - 0.5 * wide));
      foam = mix(foam, lacy, k1);
    }
    vec3 foamCol = mix(ambient, vec3(dot(ambient, vec3(0.3, 0.5, 0.2))), 0.6) * 2.4 + uSunColor * 0.16 * (0.35 + 0.65 * NdL);
    col = mix(col, foamCol, clamp(foam, 0.0, 1.0) * 0.9);

    // ── Ufuk: uzaklaştıkça o yöndeki gökyüzü rengine karışır; dikiş kalmaz ──
    vec3 haze = textureLod(uEnv, normalize(vec3(-V.x, 0.035, -V.z)), 2.5).rgb;
    col = mix(col, haze, 1.0 - exp(-dist * uFog));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Kameranın önüne açılan yelpaze ızgara: halkalar uzaklaştıkça seyrelir, yakında santimetre, ufukta kilometre adımlı.
function fanGeometry(arc, segs, rings, a, b) {
  const pos = new Float32Array((segs + 1) * (rings + 1) * 3), idx = new Uint32Array(segs * rings * 6);
  for (let j = 0, n = 0; j <= rings; j++) {
    const r = a * (Math.exp(b * j) - 1);
    for (let i = 0; i <= segs; i++, n += 3) { const th = (i / segs - 0.5) * arc; pos[n] = r * Math.sin(th); pos[n + 2] = -r * Math.cos(th); }
  }
  for (let j = 0, n = 0; j < rings; j++) for (let i = 0; i < segs; i++, n += 6) {
    const p = j * (segs + 1) + i, q = p + segs + 1;
    idx.set([p, p + 1, q, p + 1, q + 1, q], n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/**
 * Okyanusu kurar: su yüzeyi, fiziksel gökyüzü (bulutlarıyla), güneş ışığı ve gökyüzünden ortam ışığı.
 *   seed, wind (dalgaların gittiği yön, derece; 0 = +z), height (dalga yüksekliği çarpanı), choppiness (0…1 tepe sivriliği),
 *   longest / shortest (dalga boyu aralığı, metre), waves (dalga sayısı), color (derin su), scatter (tepelerdeki ışık rengi),
 *   foam (0…1), fog (ufuk pusu çarpanı), sun: [yükseklik°, azimut°], clouds (0…1 kapalılık), radius, arc (yelpaze açısı, derece).
 * Dönen: { scene, mesh, sky, sun, hemi, sunDir, waves, update(time, camera, { sun, foam }), sample, heightAt, ride, dispose }.
 */
export function createOcean({
  renderer, scene = new THREE.Scene(), seed = 7, wind = 25, height = 1, choppiness = 0.85, longest = 70, shortest = 0.14, waves: count = 44, spread = 1,
  color = '#05253a', scatter = '#1fa390', foam = 0.5, fog = 1, sun: sun0 = [6, 180], clouds = 0.4, cloudTime = 0, haze = 1, radius = 16000, arc = 130, segments = 448, rings = 640,
} = {}) {
  const waves = oceanWaves({ seed, wind, height, choppiness, count, longest, shortest, spread }), NW = waves.length, NG = waves.geo, NF = 4;
  const amp = Math.sqrt(waves.slice(0, NG).reduce((s, w) => s + w.a * w.a, 0)) || 1;   // tepe yüksekliği ölçüsü

  // ── Gökyüzü: biri sahnede, biri yansıma küpünde (güneş diski olmadan: pırıltı ayrıca hesaplanır) ──
  const mkSky = (disc) => {
    const s = new Sky(); s.scale.setScalar(20000); const U = s.material.uniforms;
    U.rayleigh.value = 2.2; U.mieCoefficient.value = 0.001 * haze; U.mieDirectionalG.value = 0.96; U.cloudCoverage.value = clouds; U.showSunDisc.value = disc;
    U.cloudScale.value = 0.00028; U.cloudDensity.value = 0.45; U.cloudElevation.value = 0.55;
    return s;
  };
  const sky = mkSky(1), envSky = mkSky(0), envScene = new THREE.Scene();
  envScene.add(envSky); scene.add(sky);
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCam = new THREE.CubeCamera(1, 50000, cubeRT);
  const pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
  let envRT = null;

  const sunDir = new THREE.Vector3(), sunCol = new THREE.Color(), tmp = new THREE.Color();
  const sun = new THREE.DirectionalLight('#ffffff', 3), hemi = new THREE.HemisphereLight('#bcd4ff', '#16323f', 0.3);
  scene.add(sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2('#c8d4e0', 0.00012 * fog);

  // ── Su yüzeyi ──
  const A = 6, B = Math.log(radius / A + 1) / rings, arcRad = arc * RAD;
  const vec4s = (fn) => waves.map((w) => new THREE.Vector4(...fn(w)));
  const mat = new THREE.ShaderMaterial({
    defines: { NW, NG, NF },
    uniforms: {
      uWA: { value: vec4s((w) => [w.dx, w.dz, w.k, w.a]) }, uWB: { value: vec4s((w) => [w.w, w.phase, w.q, 0]) },
      uFoamAt: { value: Array.from({ length: NF }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uTime: { value: 0 }, uApex: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector3(A, B, arcRad / segments) },
      uFog: { value: 0.00011 * fog }, uFoam: { value: foam }, uAmp: { value: amp }, uRough: { value: 0.035 }, uSunPower: { value: 1 },
      uSunDir: { value: sunDir }, uSunColor: { value: new THREE.Color() }, uDeep: { value: new THREE.Color(color) }, uScatter: { value: new THREE.Color(scatter) },
      uEnv: { value: cubeRT.texture },
    },
    vertexShader: VERT, fragmentShader: FRAG,
  });
  const mesh = new THREE.Mesh(fanGeometry(arcRad, segments, rings, A, B), mat);
  mesh.frustumCulled = false; mesh.userData.noOutline = true;
  scene.add(mesh);

  // ── CPU tarafı: aynı dalga toplamı. `size` verilirse ondan kısa dalgalar sayılmaz (tekne küçük dalgada sallanmaz). ──
  const acc = { dx: 0, dy: 0, dz: 0, sx: 0, sz: 0, c: 0 };
  function sum(x, z, t, size) {
    acc.dx = acc.dy = acc.dz = acc.sx = acc.sz = acc.c = 0;
    for (let i = 0; i < NG; i++) {
      const w = waves[i], m = size ? ss(0.6 * size, 2 * size, w.length) : 1;
      if (m === 0) continue;
      const th = w.k * (w.dx * x + w.dz * z) - w.w * t + w.phase, s = Math.sin(th), c = Math.cos(th), ka = w.k * w.a * m;
      acc.dx += m * w.q * w.a * w.dx * c; acc.dz += m * w.q * w.a * w.dz * c; acc.dy += m * w.a * s;
      acc.sx += ka * w.dx * c; acc.sz += ka * w.dz * c; acc.c += w.q * ka * s;
    }
    return acc;
  }
  /** Dünya (x, z) noktasındaki su yüzeyi: { y, normal }. Yatay kayma sabit nokta yinelemesiyle geri çözülür. */
  function sample(x, z, t, { size = 0, target = new THREE.Vector3() } = {}) {
    let px = x, pz = z;
    for (let i = 0; i < 4; i++) { const s = sum(px, pz, t, size); px = x - s.dx; pz = z - s.dz; }
    const s = sum(px, pz, t, size);
    return { y: s.dy, normal: target.set(-s.sx, 1 - s.c, -s.sz).normalize() };
  }
  const heightAt = (x, z, t, opts) => sample(x, z, t, opts).y;
  const up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), qTilt = new THREE.Quaternion(), qYaw = new THREE.Quaternion();
  /**
   * Nesneyi suya bırakır: (x, z) durgun sudaki yeridir; dalga onu yörüngesinde taşır, kaldırır ve yatırır.
   * yaw: pruva yönü (radyan), draft: suya gömülme (metre), tilt: dalga eğimine uyma (0…1), size: nesnenin boyu (metre).
   */
  function ride(object, x, z, t, { yaw = 0, draft = 0, tilt = 1, size = 0 } = {}) {
    const s = sum(x, z, t, size);
    object.position.set(x + s.dx, s.dy - draft, z + s.dz);
    nrm.set(-s.sx * tilt, 1 - s.c * tilt, -s.sz * tilt).normalize();
    object.quaternion.copy(qTilt.setFromUnitVectors(up, nrm)).multiply(qYaw.setFromAxisAngle(up, yaw));
    return object;
  }

  const fwd = new THREE.Vector3();
  function update(time, camera, { sun: s = sun0, foam: spots = [] } = {}) {
    // Güneş ve gökyüzü
    const elev = s[0] * RAD, az = s[1] * RAD;
    sunDir.set(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
    for (const k of [sky, envSky]) { k.material.uniforms.sunPosition.value.copy(sunDir); k.material.uniforms.time.value = time + cloudTime; }
    const day = ss(-0.02, 0.28, Math.sin(elev)), lift = ss(-0.03, 0.2, Math.sin(elev));
    sunCol.set('#ff6a2c').lerp(tmp.set('#fff1dc'), day);
    sun.color.copy(sunCol); sun.intensity = 0.4 + 4.2 * lift; hemi.intensity = 0.15 + 0.3 * day;
    mat.uniforms.uSunColor.value.copy(sunCol).multiplyScalar(4 * (0.25 + 0.75 * lift));
    scene.fog.color.set('#d9a58c').lerp(tmp.set('#bfd0e4'), day);
    // Kamera: gökyüzü onunla gezer, yelpaze onun baktığı yöne açılır.
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14];
    fwd.set(-e[8], 0, -e[10]); if (fwd.lengthSq() < 0.04) fwd.set(e[4], 0, e[6]); fwd.normalize();
    const back = 4 + cy * 1.5;
    mesh.position.set(cx - fwd.x * back, 0, cz - fwd.z * back); mesh.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0); mesh.updateMatrixWorld();
    mat.uniforms.uApex.value.set(mesh.position.x, mesh.position.z); mat.uniforms.uTime.value = time;
    spots.slice(0, NF).forEach((f, i) => mat.uniforms.uFoamAt.value[i].set(f[0], f[1], f[2], f[3] ?? 1));
    for (let i = spots.length; i < NF; i++) mat.uniforms.uFoamAt.value[i].w = 0;
    sky.position.set(cx, 0, cz); sun.target.position.set(cx, 0, cz); sun.position.copy(sun.target.position).addScaledVector(sunDir, 500);
    if (renderer) {
      cubeCam.position.set(0, 2, 0); cubeCam.update(renderer, envScene);
      envRT?.dispose(); envRT = pmrem.fromCubemap(cubeRT.texture); scene.environment = envRT.texture;
    }
  }

  return {
    scene, mesh, sky, sun, hemi, sunDir, waves, update, sample, heightAt, ride,
    dispose() { mesh.geometry.dispose(); mat.dispose(); sky.dispose(); envSky.dispose(); cubeRT.dispose(); envRT?.dispose(); pmrem?.dispose(); },
  };
}
