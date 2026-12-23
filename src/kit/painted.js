// Ressam setleri: boyanmış gökyüzleri ve her tarzın kendi dekoru.
// Hepsi zamanın saf fonksiyonudur; createSet bunları PRESETS üzerinden çağırır.
import * as THREE from 'three';
import { toon } from 'vithree';

const NOISE = /* glsl */ `
  float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.2 * vnoise(p * 4.1 + 3.7); }
`;

const SKY_KINDS = { swirl: 0, bokashi: 1, haze: 2, gold: 3 };

/**
 * Boyanmış gökyüzü. kind: 'swirl' (girdaplı gece) · 'bokashi' (kâğıt üstünde mavi geçiş) · 'haze' (pastel pus) · 'gold' (altın varak).
 * colors: altı renk; anlamları türe göre değişir. sun: [azimut, yükseklik] radyan (kamera -z'ye bakarken 0 tam karşıdır).
 */
export function paintedSky({ kind = 'swirl', colors, sun = [0.3, 0.2] }) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: {
      uKind: { value: SKY_KINDS[kind] ?? 0 }, uTime: { value: 0 }, uSun: { value: new THREE.Vector2(...sun) },
      uC: { value: colors.map((c) => { const k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); }) },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform int uKind; uniform float uTime; uniform vec2 uSun; uniform vec3 uC[6];
      ${NOISE}
      // Girdap: merkezin çevresinde dönen iki kollu sarmal.
      vec3 swirl(vec3 col, vec2 p, vec2 c, float R, float dir) {
        vec2 q = (p - c) * vec2(1.0, 1.2); float r = length(q), a = atan(q.y, q.x);
        float arm = sin(a * 2.0 * dir - log(r + 0.015) * 6.5 + uTime * 0.55), m = exp(-r * r / (R * R));
        col = mix(col, uC[3], m * 0.8 * smoothstep(0.1, 0.9, arm));
        return mix(col, uC[0], m * 0.45 * smoothstep(0.1, 0.9, -arm));
      }
      // Yıldız: parlak çekirdek ve çevresinde nabız gibi atan halkalar.
      vec3 star(vec3 col, vec2 p, vec2 c, float size, float ph) {
        float r = length(p - c) / size, rings = 0.5 + 0.5 * sin(r * 13.0 - uTime * 1.6 + ph);
        col = mix(col, uC[4], exp(-r * r * 1.1) * (0.3 + 0.5 * rings));
        return col + uC[4] * 2.4 * smoothstep(0.24, 0.0, r);
      }
      vec3 spiralLine(vec3 col, vec2 p, vec2 c, float R) {
        vec2 q = p - c; float r = length(q), a = atan(q.y, q.x);
        float s = r / R * 3.0 - a / 6.2832 + uTime * 0.02, line = smoothstep(0.1, 0.02, abs(fract(s) - 0.5));
        return col + uC[3] * line * 0.55 * smoothstep(R, R * 0.8, r);
      }
      void main(){
        vec3 d = normalize(vDir);
        vec2 p = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));
        float t = uTime; vec3 col;
        if (uKind == 0) {
          col = mix(uC[1], uC[0], smoothstep(-0.05, 0.7, p.y));
          float w = fbm(p * 3.0 + vec2(t * 0.02, 0.0));
          float band = sin((p.y * 9.0 + w * 5.0 + p.x * 2.0) * 3.0 - t * 0.6);
          col = mix(col, uC[2], 0.4 * smoothstep(0.2, 1.0, band));
          col = mix(col, uC[0], 0.3 * smoothstep(0.2, 1.0, -band));
          col = swirl(col, p, vec2(-0.12, 0.26), 0.2, 1.0);
          col = swirl(col, p, vec2(0.2, 0.2), 0.13, -1.0);
          col = swirl(col, p, vec2(-0.52, 0.36), 0.15, -1.0);
          col = swirl(col, p, vec2(0.62, 0.48), 0.2, 1.0);
          col = star(col, p, vec2(-0.72, 0.2), 0.05, 0.0);  col = star(col, p, vec2(-0.4, 0.14), 0.035, 1.7);
          col = star(col, p, vec2(-0.3, 0.44), 0.045, 3.1); col = star(col, p, vec2(0.05, 0.42), 0.04, 4.4);
          col = star(col, p, vec2(0.36, 0.36), 0.05, 2.2);  col = star(col, p, vec2(0.42, 0.12), 0.03, 5.3);
          col = star(col, p, vec2(-0.02, 0.11), 0.028, 0.9); col = star(col, p, vec2(0.86, 0.2), 0.04, 3.7);
          col = star(col, p, vec2(-0.95, 0.4), 0.05, 1.2);  col = star(col, p, vec2(0.2, 0.62), 0.05, 2.9);
          // Hilal ve halesi
          vec2 m = p - uSun; float md = length(m), halo = 0.5 + 0.5 * sin(md * 60.0 - t * 1.2);
          col = mix(col, uC[5], exp(-md * md * 55.0) * (0.35 + 0.4 * halo));
          col += uC[5] * 2.2 * smoothstep(0.075, 0.068, md) * smoothstep(0.046, 0.06, length(m - vec2(0.028, 0.012)));
          col = mix(col, uC[1] * 1.25, 0.5 * (1.0 - smoothstep(0.0, 0.09, p.y)));
        } else if (uKind == 1) {
          col = mix(uC[0], uC[2], 0.6 * (1.0 - smoothstep(-0.02, 0.12, p.y)));          // ufukta gri-mavi pus
          col = mix(col, uC[1], smoothstep(0.26, 0.52, p.y));                            // tepede Prusya mavisi (bokashi)
          float band = fbm(vec2(p.x * 1.4 + t * 0.008, p.y * 26.0));
          col = mix(col, uC[3], 0.75 * smoothstep(0.6, 0.63, band) * smoothstep(0.34, 0.1, p.y)); // kasumi: yatay sis şeritleri
        } else if (uKind == 2) {
          col = mix(uC[2], uC[1], smoothstep(-0.02, 0.2, p.y)); col = mix(col, uC[0], smoothstep(0.16, 0.6, p.y));
          float n1 = fbm(p * vec2(3.0, 9.0) + t * 0.012), n2 = fbm(p * vec2(5.0, 14.0) + 9.0 - t * 0.008);
          col = mix(col, uC[3], 0.5 * smoothstep(0.42, 0.72, n1)); col = mix(col, uC[4], 0.4 * smoothstep(0.48, 0.8, n2));
          float sd = length((p - uSun) * vec2(1.0, 1.3));
          col += uC[5] * (0.3 * exp(-sd * sd * 110.0) + 0.12 * exp(-sd * 6.0));
        } else {
          col = mix(uC[1], uC[0], smoothstep(-0.1, 0.6, p.y));
          vec2 g = p * 24.0, id = floor(g), f = fract(g) - 0.5; float h = hash1(id), h2 = hash1(id + 3.1);
          float tw = 0.5 + 0.5 * sin(t * (0.6 + h * 1.6) + h * 40.0);
          float sq = step(max(abs(f.x), abs(f.y)), 0.14 + 0.16 * h2), ci = step(length(f), 0.2 + 0.1 * h2);
          float shape = h < 0.2 ? sq : (h < 0.29 ? ci : 0.0);
          col += uC[2] * shape * (0.22 + 1.5 * tw * tw);
          col = spiralLine(col, p, vec2(0.55, 0.3), 0.22); col = spiralLine(col, p, vec2(-0.7, 0.42), 0.26);
          col = spiralLine(col, p, vec2(0.05, 0.55), 0.18); col = spiralLine(col, p, vec2(1.1, 0.16), 0.2);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  return mesh;
}

const flat = (c, opts = {}) => new THREE.MeshBasicMaterial({ color: c, fog: false, ...opts });
const quiet = (m) => { m.castShadow = false; m.userData.noOutline = true; return m; };

export const BUILDERS = {
  /** Girdaplı gece: tepeler, ışıklı köy, kilise ve alev gibi selviler. */
  starry({ scene, decor, part, sphere, rand }) {
    const hills = ['#1f3a78', '#16295a', '#27488a'].map((c) => toon(c));
    for (let i = 0; i < 9; i++) quiet(part(scene, sphere, hills[i % 3], (i - 4) * 11 + (rand() - 0.5) * 4, -2.4, -27 - rand() * 10, 10 + rand() * 5, 3.6 + rand() * 2.4, 8));
    const wall = toon('#2a3f7a'), roof = toon('#18244d'), lit = flat(new THREE.Color('#f7d154').multiplyScalar(2.4));
    const box = new THREE.BoxGeometry(1, 1, 1), pyramid = new THREE.ConeGeometry(0.75, 1, 4);
    const house = (x, z, w, h) => {
      const g = new THREE.Group();
      part(g, box, wall, 0, h / 2, 0, w, h, w * 0.8);
      part(g, pyramid, roof, 0, h + 0.28, 0, w, 0.56, w * 0.8).rotation.y = Math.PI / 4;
      const win = part(g, new THREE.PlaneGeometry(0.16, 0.2), lit, (rand() - 0.5) * w * 0.4, h * 0.55, w * 0.4 + 0.012);
      quiet(win);
      g.position.set(x, 0, z);
      decor.add(g);
      return g;
    };
    for (let i = 0; i < 11; i++) house(-10 + i * 2 + (rand() - 0.5) * 0.8, -12.5 - rand() * 4.5, 0.9 + rand() * 0.5, 0.7 + rand() * 0.45);
    const church = house(1.6, -15.5, 1.3, 1.5);
    part(church, box, wall, 0.2, 1.9, 0, 0.6, 3.8, 0.6);
    part(church, pyramid, roof, 0.2, 5.0, 0, 0.62, 2.6, 0.62).rotation.y = Math.PI / 4;
    // Selvi: üst üste binen iki alev gövdesi (profil döndürülerek).
    const flame = (h, r, wob) => {
      const pts = [];
      for (let i = 0; i <= 28; i++) { const t = i / 28; pts.push(new THREE.Vector2(Math.max(0.001, r * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0.75) * (1 - t * 0.45) * (1 + wob * Math.sin(t * 17))), t * h)); }
      return new THREE.LatheGeometry(pts, 20);
    };
    const cy = [toon('#0f2a2a'), toon('#173a36')], trees = [];
    const cypress = (x, z, s) => {
      const g = new THREE.Group();
      part(g, flame(7.2, 0.95, 0.1), cy[0], 0, 0, 0);
      part(g, flame(5.6, 0.7, 0.14), cy[1], 0.5, 0, 0.25).rotation.z = -0.05;
      part(g, flame(4.2, 0.55, 0.12), cy[0], -0.5, 0, 0.2).rotation.z = 0.07;
      g.position.set(x, 0, z); g.scale.setScalar(s);
      decor.add(g); trees.push(g);
    };
    cypress(-5.9, -3.6, 1.0); cypress(-8.2, -6.0, 0.8); cypress(8.4, -7.0, 0.7);
    const bush = [toon('#1d4a4a'), toon('#2c5a86')];
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, r = 4.2 + rand() * 6.5, x = Math.cos(a) * r * 1.25, z = Math.sin(a) * r;
      if (z > 2.2 && Math.abs(x) < 4.5) continue;
      part(decor, sphere, bush[i % 2], x, 0.16, z, 0.3 + rand() * 0.3, 0.2 + rand() * 0.14, 0.3 + rand() * 0.2);
    }
    return (t) => trees.forEach((g, i) => { g.rotation.z = Math.sin(t * 0.7 + i * 1.9) * 0.022; });
  },

  /** Ahşap baskı: sıra sıra dalgalar, büyük dalga, Fuji ve kırmızı güneş. */
  wave({ scene, decor, part, sphere, cyl, rand }) {
    const blue = [toon('#1b4470'), toon('#2f5f8f')], cream = toon('#f6efe0'), pale = toon('#8a9bb0');
    const strip = (len, hump, h) => {
      const s = new THREE.Shape(), n = Math.ceil(len / hump);
      s.moveTo(-len / 2, -3); s.lineTo(-len / 2, 0);
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + i * hump;
        s.bezierCurveTo(x + hump * 0.3, h * 0.15, x + hump * 0.45, h * 1.05, x + hump * 0.68, h);
        s.bezierCurveTo(x + hump * 0.86, h * 0.95, x + hump * 0.9, h * 0.45, x + hump * 0.74, h * 0.42);
        s.bezierCurveTo(x + hump * 0.84, h * 0.2, x + hump * 0.94, 0.02, x + hump, 0);
      }
      s.lineTo(len / 2, -3);
      return new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false, curveSegments: 10 });
    };
    const rows = [];
    for (let k = 0; k < 6; k++) {
      const g = new THREE.Group(), hump = 2.1 + k * 0.55, h = 0.5 + k * 0.24, geo = strip(90, hump, h);
      quiet(part(g, geo, cream, 0.12, 0.13, -0.1));        // köpük: arkadan taşan krem şerit
      part(g, geo, blue[k % 2], 0, 0, 0).castShadow = false;
      g.position.set(0, -0.12, -5.6 - k * 2.7);
      g.userData = { y: g.position.y, k };
      decor.add(g); rows.push(g);
    }
    // Büyük dalga: pençe gibi kıvrılan gövde, köpük parmakları ve serpinti.
    const big = new THREE.Group(), body = new THREE.Shape();
    body.moveTo(-9, -2); body.lineTo(-9, 1.4);
    body.bezierCurveTo(-5.5, 2.4, -2.6, 5.4, 0.4, 7.5);
    body.bezierCurveTo(2.2, 8.7, 4.8, 7.9, 5.7, 5.5);
    body.bezierCurveTo(4.7, 6.4, 3.2, 6.6, 2.2, 5.6);
    body.bezierCurveTo(1.0, 4.3, 1.2, 2.3, 3.6, 0.3);
    body.lineTo(8, -2);
    const bodyGeo = new THREE.ExtrudeGeometry(body, { depth: 0.5, bevelEnabled: false, curveSegments: 24 });
    part(big, bodyGeo, blue[0], 0, 0, 0).castShadow = false;
    const inner = quiet(part(big, bodyGeo, blue[1], -0.9, -0.7, 0.3, 0.86, 0.86, 0.5)); // gövdede ikinci mavi bant
    inner.renderOrder = 1;
    for (const [x, y, r] of [[-0.4, 7.0, 0.55], [0.7, 7.8, 0.6], [1.9, 8.35, 0.62], [3.1, 8.4, 0.6], [4.2, 7.95, 0.58], [5.1, 7.1, 0.52], [5.75, 6.1, 0.46], [-1.6, 6.1, 0.5], [-2.7, 5.1, 0.46]])
      part(big, sphere, cream, x, y, 0.3, r, r, 0.42).castShadow = false;
    for (const [x, y, a] of [[5.75, 5.3, -0.5], [5.0, 6.0, -0.3], [4.1, 6.3, -0.1], [3.2, 6.25, 0.15]]) {
      const f = part(big, new THREE.ConeGeometry(0.26, 0.9, 10), cream, x, y, 0.3); f.rotation.z = Math.PI + a; f.castShadow = false;
    }
    const spray = [];
    for (let i = 0; i < 16; i++) spray.push(part(big, sphere, cream, 5.4 + rand() * 3.4, 3.2 + rand() * 4.2, 0.3, 0.09 + rand() * 0.1));
    big.position.set(-9.5, -0.4, -14.5); big.scale.setScalar(1.3);
    decor.add(big);
    // Fuji ve güneş
    const fuji = quiet(part(scene, new THREE.ConeGeometry(9, 6.6, 48), pale, 8, 2.9, -46));
    quiet(part(scene, new THREE.ConeGeometry(2.75, 2.0, 48), cream, 8, 5.25, -46));
    fuji.material = toon('#6f86a3');
    quiet(part(scene, new THREE.CircleGeometry(3.4, 48), flat('#b5442c'), 15, 12.5, -60));
    // Kıyı: çamlar ve kayalar
    const trunk = toon('#4a3b2e'), pad = [toon('#3f6650'), toon('#52785c')], rock = toon('#3a4a5e');
    const pine = (x, z, s) => {
      const g = new THREE.Group();
      const tr = part(g, cyl, trunk, 0.2, 1.1, 0, 0.09, 2.3, 0.09); tr.rotation.z = -0.22;
      for (const [px, py, r] of [[0.55, 2.3, 0.9], [-0.25, 1.9, 0.6], [0.95, 1.65, 0.55]]) part(g, sphere, pad[Math.round(px * 3) & 1], px, py, 0, r, r * 0.3, r * 0.7);
      g.position.set(x, 0, z); g.scale.setScalar(s); decor.add(g);
    };
    pine(7.2, -3.6, 1.3); pine(9.6, -1.2, 1.0); pine(-8.8, -3.0, 0.9);
    for (let i = 0; i < 9; i++) { const x = (rand() - 0.5) * 20, z = -3.6 - rand() * 1.2; part(decor, sphere, rock, x, 0.12, z, 0.3 + rand() * 0.3, 0.2 + rand() * 0.12, 0.26); }
    return (t) => {
      for (const g of rows) { const k = g.userData.k; g.position.x = Math.sin(t * 0.45 + k * 1.3) * 0.7 * (k % 2 ? 1 : -1); g.position.y = g.userData.y + Math.sin(t * 0.9 + k * 1.1) * 0.07; }
      big.rotation.z = Math.sin(t * 0.6) * 0.025; big.position.y = -0.4 + Math.sin(t * 0.8) * 0.12;
      spray.forEach((m, i) => { m.position.y += 0; m.scale.setScalar((0.09 + (i % 5) * 0.025) * (1 + 0.3 * Math.sin(t * 2.2 + i))); });
    };
  },

  /** Soyut kompozisyon: krem zeminde süzülen daireler, üçgenler, çizgiler ve dama şeritleri. */
  composition({ scene, part }) {
    const C = { ink: '#1d1b1a', red: '#d4462e', orange: '#e8a13c', green: '#3f7d3a', blue: '#2660a4', cream: '#f4efe6' };
    const movers = [], add = (m, opts = {}) => { quiet(m); movers.push({ m, y: m.position.y, r: m.rotation.z, ph: movers.length * 1.7, ...opts }); return m; };
    const disc = (r, c, x, y, z) => part(scene, new THREE.CircleGeometry(r, 64), flat(c), x, y, z);
    const group = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); return g; };
    // Büyük hedef
    const target = group(-7.2, 3.6, -10);
    [[3.1, C.orange], [2.75, C.ink], [2.3, C.blue], [1.35, C.cream], [1.05, C.ink], [0.62, C.red]].forEach(([r, c], i) => quiet(part(target, new THREE.CircleGeometry(r, 64), flat(c), 0, 0, i * 0.02)));
    add(target, { pulse: 0.035, bob: 0.12 });
    // Üçgenler
    const tri = (r, c, x, y, z, rot) => { const m = part(scene, new THREE.CircleGeometry(r, 3), flat(c), x, y, z); m.rotation.z = rot; return m; };
    add(tri(1.9, C.orange, 7.4, 6.6, -12, 0.4), { spin: 0.12, bob: 0.2 });
    add(tri(0.7, C.red, -2.2, 8.2, -11, 1.1), { spin: -0.3, bob: 0.25 });
    add(tri(0.55, C.green, 3.4, 2.4, -9, -0.5), { spin: 0.4, bob: 0.15 });
    // Yarım daire ve üstündeki yay
    const half = group(5.6, 1.6, -9.5);
    quiet(part(half, new THREE.CircleGeometry(1.5, 48, 0, Math.PI), flat(C.blue), 0, 0, 0));
    quiet(part(half, new THREE.RingGeometry(1.95, 2.05, 64, 1, 0, Math.PI), flat(C.red), 0, 0, 0.01));
    add(half, { bob: 0.1, sway: 0.05 });
    // Çizgiler: yelpaze gibi açılan ince siyah çubuklar
    const line = (x0, y0, x1, y1, w, c = C.ink, z = -11) => {
      const m = part(scene, new THREE.PlaneGeometry(Math.hypot(x1 - x0, y1 - y0), w), flat(c), (x0 + x1) / 2, (y0 + y1) / 2, z);
      m.rotation.z = Math.atan2(y1 - y0, x1 - x0); return m;
    };
    add(line(-4.5, 6.2, 3.6, 9.4, 0.09), { sway: 0.03 }); add(line(-4.3, 5.9, 2.8, 7.7, 0.05), { sway: -0.04 }); add(line(-4.1, 5.6, 0.6, 6.3, 0.05), { sway: 0.05 });
    add(line(8.6, 0.6, 11.5, 8.5, 0.07), { sway: 0.03 }); add(line(-11.5, 7.4, -8.2, 8.3, 0.12, C.red), { sway: -0.05 });
    // Dama şeridi
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const g2 = cv.getContext('2d'); g2.fillStyle = C.cream; g2.fillRect(0, 0, 256, 64); g2.fillStyle = C.ink;
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) g2.fillRect(i * 16, j * 16, 16, 16);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    const checker = part(scene, new THREE.PlaneGeometry(4.2, 1.05), flat('#ffffff', { map: tex }), -1.6, 4.9, -10.5); checker.rotation.z = 0.32;
    add(checker, { sway: 0.06, bob: 0.1 });
    // Halka, nokta dizisi, küçük daireler
    const ring = group(1.8, 5.1, -10);
    quiet(part(ring, new THREE.RingGeometry(0.62, 0.7, 48), flat(C.ink), 0, 0, 0)); quiet(part(ring, new THREE.CircleGeometry(0.2, 32), flat(C.green), 0, 0, 0.01));
    add(ring, { bob: 0.3, pulse: 0.08 });
    [C.red, C.blue, C.orange, C.green, C.ink].forEach((c, i) => add(disc(0.26 - (i % 2) * 0.06, c, 4.2 + i * 0.7, 9.3 + (i % 2) * 0.12, -11.5), { bob: 0.18 }));
    add(disc(0.9, C.red, 10.4, 3.2, -12), { bob: 0.22, pulse: 0.05 }); add(disc(0.5, C.ink, -10.6, 1.2, -9), { bob: 0.15 }); add(disc(0.34, C.orange, -4.4, 1.5, -8.5), { bob: 0.3 });
    // Yerde renkli lekeler: gölge alabilsin diye boyalı malzeme
    const decal = (r, c, x, z) => { const m = part(scene, new THREE.CircleGeometry(r, 48), toon(c), x, 0.012, z); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; quiet(m); };
    decal(1.5, '#f0c987', 4.6, -2.6); decal(0.8, '#e58a78', -5.2, -1.4); decal(0.55, '#8fb0d8', -2.6, 2.4); decal(2.6, '#ebe3d2', 0, 0);
    return (t) => {
      for (const o of movers) {
        if (o.bob) o.m.position.y = o.y + Math.sin(t * 0.8 + o.ph) * o.bob;
        if (o.spin) o.m.rotation.z = o.r + t * o.spin; else if (o.sway) o.m.rotation.z = o.r + Math.sin(t * 0.6 + o.ph) * o.sway;
        if (o.pulse) o.m.scale.setScalar(1 + o.pulse * Math.max(0, Math.sin(t * 11.73 + o.ph)) ** 4);
      }
    };
  },

  /** Altın varak: mozaik zemin, sarmal dallı hayat ağacı, süzülen altın pullar. */
  gold({ scene, decor, part, sphere, rand }) {
    const G = ['#c9a227', '#e8cf6a', '#a8821c', '#7a5c1e'], accents = ['#d8cfc0', '#8a2f1f', '#1f6f5c', '#2660a4'];
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    const g = cv.getContext('2d'); g.fillStyle = '#1c1710'; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 520; i++) {
      const x = rand() * 1024, y = rand() * 1024, s = 8 + rand() * 26, k = rand();
      g.fillStyle = k < 0.9 ? G[Math.floor(rand() * 4)] : accents[Math.floor(rand() * 4)];
      g.strokeStyle = G[1]; g.lineWidth = 2.5;
      if (k < 0.55) g.fillRect(x, y, s, s * (0.5 + rand()));
      else if (k < 0.7) { g.beginPath(); g.arc(x, y, s * 0.5, 0, 7); g.fill(); }
      else if (k < 0.8) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y); g.lineTo(x + s / 2, y - s); g.fill(); }
      else if (k < 0.9) { g.beginPath(); for (let a = 0; a < 15; a += 0.3) g.lineTo(x + Math.cos(a) * a * s * 0.07, y + Math.sin(a) * a * s * 0.07); g.stroke(); }
      else { g.beginPath(); g.ellipse(x, y, s * 0.7, s * 0.35, 0, 0, 7); g.fill(); g.fillStyle = '#1c1710'; g.beginPath(); g.arc(x, y, s * 0.16, 0, 7); g.fill(); }
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
    const floorTex = tex.clone(); floorTex.repeat.set(5, 5); floorTex.needsUpdate = true;
    const floor = part(scene, new THREE.CircleGeometry(20, 72), toon('#8f8266', { map: floorTex, emissive: '#c9a227', emissiveMap: floorTex, emissiveIntensity: 0.05 }), 0, 0.012, 0);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; quiet(floor);
    // Mozaik sütunlar
    const panel = toon('#ffffff', { map: tex, emissive: '#c9a227', emissiveMap: tex, emissiveIntensity: 0.3 });
    for (const [x, z, h, w] of [[7.4, -7, 7, 1.5], [9.6, -9.5, 9, 1.2], [-10.2, -8.5, 8, 1.3], [5.4, -10.5, 5, 1.0]]) part(decor, new THREE.BoxGeometry(w, h, 0.35), panel, x, h / 2, z);
    // Hayat ağacı
    const tree = new THREE.Group(), gold = toon('#e0b83a', { emissive: '#c9a227', emissiveIntensity: 0.55 }), bark = toon('#8a6a22', { emissive: '#7a5c1e', emissiveIntensity: 0.3 });
    const tube = (pts, r, mat = gold) => part(tree, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), Math.max(24, pts.length * 3), r, 8), mat, 0, 0, 0);
    tube([[0.25, 0], [-0.1, 0.9], [0.15, 1.8], [0, 2.7]], 0.2, bark);
    const spirals = [[-3.3, 4.3, 1.15, 1], [-1.7, 5.9, 1.0, -1], [0.3, 6.6, 1.1, 1], [2.2, 5.7, 1.0, -1], [3.6, 4.2, 1.15, 1], [-4.7, 2.5, 0.85, -1], [4.9, 2.4, 0.85, 1], [-2.3, 3.0, 0.7, 1], [2.5, 3.1, 0.7, -1], [0, 4.5, 0.8, -1]];
    const gems = [];
    spirals.forEach(([cx, cy, r, dir], i) => {
      const a0 = Math.atan2(2.7 - cy, 0 - cx), pts = [];
      for (let k = 0; k <= 44; k++) { const u = k / 44, a = a0 + dir * u * Math.PI * 4.4, rr = r * (1 - u * 0.93); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      const sx = pts[0][0], sy = pts[0][1];
      tube([[0, 2.7], [sx * 0.35, 2.7 + (sy - 2.7) * 0.25], [sx * 0.75, 2.7 + (sy - 2.7) * 0.75], ...pts], 0.075 - (i > 4 ? 0.015 : 0));
      gems.push(part(tree, sphere, toon(accents[i % 4], { emissive: accents[i % 4], emissiveIntensity: 0.5 }), cx, cy, 0.05, 0.14));
    });
    tree.position.set(-4.4, 0, -7.6); tree.scale.setScalar(1.12);
    decor.add(tree);
    // Süzülen altın pullar
    const n = 70, leaf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.07, 0.07), flat(new THREE.Color('#e8cf6a').multiplyScalar(1.35), { side: THREE.DoubleSide }), n);
    const seeds = Array.from({ length: n }, () => [rand() * 26 - 13, rand() * 10, rand() * 14 - 12, rand() * 6.28, 0.25 + rand() * 0.35, 0.6 + rand() * 1.2]);
    leaf.frustumCulled = false; quiet(leaf); scene.add(leaf);
    const o = new THREE.Object3D();
    return (t) => {
      seeds.forEach(([x, y, z, ph, sp, s], i) => {
        const yy = 10 - ((10 - y + t * sp) % 10);
        o.position.set(x + Math.sin(t * 0.7 + ph) * 0.4, yy, z); o.rotation.set(t * 1.3 + ph, t * 0.9 + ph * 2, ph); o.scale.setScalar(s);
        o.updateMatrix(); leaf.setMatrixAt(i, o.matrix);
      });
      leaf.instanceMatrix.needsUpdate = true;
      gems.forEach((m, i) => m.scale.setScalar(0.14 * (1 + 0.25 * Math.sin(t * 2 + i))));
    };
  },

  /** Nilüferli gölet: ışıltılı su, nilüfer yaprakları, kemerli köprü ve salkım söğütler. */
  lilies({ scene, decor, part, sphere, cyl, rand, P }) {
    const W = (P.water ?? ['#a8b8d8', '#d9c3d6', '#f3d9c8']).map((c) => { const k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(160, 70), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uC: { value: W }, uSunX: { value: (P.sky?.sun?.[0] ?? 0) * 30 } },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform float uTime, uSunX; uniform vec3 uC[3];
        ${NOISE}
        void main(){
          vec2 p = vW.xz;
          float a = fbm(vec2(p.x * 0.35 + uTime * 0.06, p.y * 1.7)), b = fbm(vec2(p.x * 0.9 - uTime * 0.09, p.y * 3.4 + 4.0));
          vec3 col = mix(uC[0], uC[1], smoothstep(0.3, 0.7, a));
          col = mix(col, uC[2], 0.7 * smoothstep(0.52, 0.8, b));
          float glit = smoothstep(0.62, 0.9, fbm(vec2(p.x * 2.2, p.y * 7.0 - uTime * 0.25))) * exp(-abs(p.x - uSunX) * 0.16);
          col += uC[2] * glit * 0.9;
          col = mix(col, uC[1], smoothstep(-18.0, -60.0, p.y) * 0.6);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, 0.02, -38.2); quiet(water); scene.add(water);
    // Nilüferler
    const pads = [], padMat = ['#7fae7a', '#6a9c72', '#93bd84'].map((c) => toon(c)), petal = ['#e79ab5', '#fbeef0', '#f3b6c8'].map((c) => toon(c)), heart = toon('#f2c14e');
    for (let i = 0; i < 34; i++) {
      const g = new THREE.Group(), r = 0.3 + rand() * 0.35;
      const d = part(g, new THREE.CircleGeometry(r, 22, 0.35, 5.6), padMat[i % 3], 0, 0, 0); d.rotation.x = -Math.PI / 2; quiet(d);
      if (rand() < 0.45) {
        for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283, m = part(g, sphere, petal[i % 3], Math.cos(a) * 0.09, 0.07, Math.sin(a) * 0.09, 0.08, 0.06, 0.08); m.castShadow = false; }
        part(g, sphere, heart, 0, 0.1, 0, 0.05).castShadow = false;
      }
      g.position.set((rand() - 0.5) * 30, 0.045, -4.4 - rand() * 13);
      g.rotation.y = rand() * 6.28; g.userData = { ph: rand() * 6.28, r: g.rotation.y };
      scene.add(g); pads.push(g);
    }
    // Kemerli köprü
    const bridge = new THREE.Group(), wood = toon('#4f8f7f'), rail = toon('#6fae9a'), span = 6.2, rise = 1.9;
    const arc = (u) => [u * span, rise * (1 - u * u)];
    for (let i = 0; i <= 22; i++) {
      const u = i / 11 - 1, [x, y] = arc(u), slope = Math.atan(-2 * rise * u / span);
      const plank = part(bridge, new THREE.BoxGeometry(0.62, 0.12, 1.5), wood, x, y, 0); plank.rotation.z = slope;
      if (i % 2 === 0) for (const z of [-0.72, 0.72]) part(bridge, cyl, wood, x, y + 0.42, z, 0.045, 0.84, 0.045);
    }
    for (const z of [-0.72, 0.72]) for (const h of [0.5, 0.86]) {
      const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 12 - 1, [x, y] = arc(u); pts.push(new THREE.Vector3(x, y + h, z)); }
      part(bridge, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 6), rail, 0, 0, 0);
    }
    bridge.position.set(1.5, -0.25, -11.5);
    decor.add(bridge);
    // Salkım söğütler
    const willows = [], bark = toon('#6b5a6e'), leafM = ['#93b86a', '#b8cf86', '#7fa867'].map((c) => toon(c));
    const willow = (x, z, s) => {
      const g = new THREE.Group();
      const tr = part(g, cyl, bark, 0, 1.5, 0, 0.2, 3.0, 0.2); tr.rotation.z = 0.08;
      part(g, sphere, leafM[0], 0.2, 3.9, 0, 1.9, 1.2, 1.7);
      const strands = [];
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * 6.283, r = 1.5 + rand() * 0.5, len = 2.2 + rand() * 1.4, piv = new THREE.Group();
        piv.position.set(0.2 + Math.cos(a) * r, 3.9, Math.sin(a) * r * 0.9);
        const st = part(piv, cyl, leafM[i % 3], 0, -len / 2, 0, 0.042, len, 0.042); st.castShadow = false;
        g.add(piv); strands.push(piv);
      }
      g.position.set(x, 0, z); g.scale.setScalar(s); g.userData.strands = strands;
      decor.add(g); willows.push(g);
    };
    willow(-8.6, -5.2, 1.25); willow(9.4, -7.5, 1.45);
    // Kıyı: sazlar ve süsenler
    const reed = ['#7fa867', '#93b86a'].map((c) => toon(c)), iris = ['#8a79c9', '#b59ad9', '#f0dfa8'].map((c) => toon(c));
    for (let i = 0; i < 70; i++) {
      const x = (rand() - 0.5) * 26, z = -3.1 - rand() * 0.9, h = 0.5 + rand() * 0.7;
      const m = part(decor, new THREE.ConeGeometry(0.035, h, 5), reed[i % 2], x, h / 2, z); m.rotation.z = (rand() - 0.5) * 0.3; m.castShadow = false; m.userData.noOutline = true;
      if (i % 4 === 0) part(decor, sphere, iris[i % 3], x, h + 0.04, z, 0.09, 0.12, 0.09).castShadow = false;
    }
    for (let i = 0; i < 30; i++) {
      const a = rand() * Math.PI * 2, r = 3.4 + rand() * 6, x = Math.cos(a) * r * 1.3, z = Math.abs(Math.sin(a) * r) * 0.35 - 2.2;
      if (z > 1.8 && Math.abs(x) < 4.5) continue;
      for (let k = 0; k < 4; k++) part(decor, sphere, iris[i % 3], x + Math.cos(k * 1.57) * 0.04, 0.19, z + Math.sin(k * 1.57) * 0.04, 0.045, 0.035, 0.045).castShadow = false;
      part(decor, cyl, reed[0], x, 0.09, z, 0.012, 0.18, 0.012).castShadow = false;
    }
    // Uzak ağaç öbekleri: pusun içinde eriyen lekeler
    const far = ['#9fb6a0', '#b3a8c9', '#8fae9a', '#c3b3c9'].map((c) => toon(c));
    for (let i = 0; i < 14; i++) quiet(part(scene, sphere, far[i % 4], (i - 6.5) * 7 + (rand() - 0.5) * 4, 1.5 + rand(), -30 - rand() * 12, 4.5 + rand() * 3, 3 + rand() * 2.5, 3));
    return (t) => {
      water.material.uniforms.uTime.value = t;
      for (const g of pads) { g.position.y = 0.045 + Math.sin(t * 1.1 + g.userData.ph) * 0.012; g.rotation.y = g.userData.r + Math.sin(t * 0.3 + g.userData.ph) * 0.12; }
      for (const g of willows) g.userData.strands.forEach((s, i) => { s.rotation.z = Math.sin(t * 0.9 + i * 0.6) * 0.07; s.rotation.x = Math.cos(t * 0.7 + i * 0.4) * 0.05; });
    };
  },
};
