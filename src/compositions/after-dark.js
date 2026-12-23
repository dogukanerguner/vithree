// AFTER DARK — yordamsal bir gece şehri: binlerce bina tek çizim çağrısında, pencereler gölgelendiricide,
// ıslak asfaltta gerçek yansıma, akan trafik. Hiçbir dış dosya yok; her şey kare numarasından türetilir.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp } from 'vithree';
import { createBand, autoScore } from 'vithree/kit';

const FPS = 30, SECONDS = 22;
const CELL = 30, ROAD = 5;                 // ızgara adımı ve yolun yarı genişliği; yollar x = k·CELL ve z = k·CELL üzerinde
const X0 = -14, X1 = 14, Z0 = -42, Z1 = 5; // blok aralığı (sütun, sıra)
const FOG = '#120d24';

const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

const NOISE = /* glsl */ `
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;

// Islak asfalt: Reflector'ın yansıma dokusu su birikintilerinde net, kuru yerde dağınık örneklenir.
const STREET = {
  name: 'StreetShader',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uFog: { value: new THREE.Color(FOG) }, uDensity: { value: 0.0022 } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main() { vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color; uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uFog; uniform float uDensity;
    varying vec4 vUv; varying vec3 vW;
    ${NOISE}
    void main() {
      vec2 p = vW.xz;
      float cx = abs(mod(p.x + ${(CELL / 2).toFixed(1)}, ${CELL.toFixed(1)}) - ${(CELL / 2).toFixed(1)}), cz = abs(mod(p.y + ${(CELL / 2).toFixed(1)}, ${CELL.toFixed(1)}) - ${(CELL / 2).toFixed(1)});
      float road = 1.0 - step(${ROAD.toFixed(1)}, cx) * step(${ROAD.toFixed(1)}, cz);                    // yol mu, kaldırım mı
      float puddle = smoothstep(0.38, 0.68, vnoise(p * 0.3) * 0.65 + vnoise(p * 1.4) * 0.35) * road;
      vec2 rip = vec2(vnoise(p * 5.0 + uTime * 0.5), vnoise(p * 5.0 + 7.3 - uTime * 0.4)) - 0.5;
      float rough = mix(0.05, 0.006, puddle);
      vec4 uv = vUv; uv.xy += rip * uv.w * rough;
      vec3 refl = vec3(0.0);
      for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i == 0) - float(i == 1), float(i == 2) - float(i == 3)) * rough * 0.6; refl += texture2DProj(tDiffuse, uv + vec4(o * uv.w, 0.0, 0.0)).rgb; }
      refl *= 0.25;
      vec3 V = normalize(cameraPosition - vW);
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
      vec3 base = mix(vec3(0.035, 0.036, 0.045), vec3(0.011, 0.012, 0.017), road) * (0.6 + 0.8 * vnoise(p * 8.0));
      // Şerit çizgileri: yol ortasında kesikli, kavşaklarda yok.
      float dz = step(0.5, fract(p.y / 4.0)) * (1.0 - smoothstep(0.07, 0.13, cx)) * step(${ROAD.toFixed(1)}, cz);
      float dx = step(0.5, fract(p.x / 4.0)) * (1.0 - smoothstep(0.07, 0.13, cz)) * step(${ROAD.toFixed(1)}, cx);
      base += vec3(0.22, 0.19, 0.1) * (dz + dx);
      // Sokak lambalarının zemindeki ışık havuzu.
      vec2 lp = vec2(cx - ${(ROAD - 0.4).toFixed(1)}, abs(mod(p.y + 7.5, 15.0) - 7.5));
      base += vec3(1.0, 0.62, 0.3) * 0.05 * exp(-dot(lp, lp) / 14.0) * step(${ROAD.toFixed(1)}, cz + 2.0);
      vec3 col = base + refl * color * mix(0.22, 1.0, puddle) * (0.2 + 0.8 * fres);
      float d = length(cameraPosition - vW);
      col = mix(col, uFog, 1.0 - exp(-uDensity * uDensity * d * d));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export default defineComposition({
  id: 'after-dark', width: 1920, height: 1080, fps: FPS, bpm: 96, durationInFrames: FPS * SECONDS,

  audio(ctx) { autoScore(createBand(ctx), { style: 'upbeat', bpm: 96, duration: SECONDS, level: 0.6 }); },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.65, threshold: 1.0 } });
    renderer.toneMappingExposure = 0.8;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(FOG, 0.0022);
    scene.add(new THREE.HemisphereLight('#3a4a8a', '#1a1020', 0.55));
    const moon = new THREE.DirectionalLight('#8fa8ff', 0.5);
    moon.position.set(-0.5, 0.8, 0.4);
    scene.add(moon);

    // ── Gökyüzü: ufukta şehir ışığı, yukarıda yıldızlar ──
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `varying vec3 vD; ${NOISE}
        void main() { float h = clamp(vD.y, 0.0, 1.0);
          vec3 c = mix(vec3(0.20, 0.09, 0.26), vec3(0.012, 0.014, 0.04), pow(h, 0.42));
          vec2 s = vD.xz / (abs(vD.y) + 0.35) * 300.0; float st = h21(floor(s));
          c += vec3(0.9, 0.95, 1.0) * step(0.992, st) * smoothstep(0.5, 0.0, length(fract(s) - 0.5)) * smoothstep(0.12, 0.5, h) * 1.1;
          gl_FragColor = vec4(c, 1.0); }`,
    })));

    // ── Binalar: tek InstancedMesh; pencereler dünya konumundan gölgelendiricide üretilir ──
    const B = [];
    for (let i = X0; i < X1; i++) for (let k = Z0; k < Z1; k++) for (let q = 0; q < 4; q++) {
      const cx = (i + 0.5) * CELL + (q % 2 ? 5 : -5), cz = (k + 0.5) * CELL + (q < 2 ? 5 : -5), r = hash(i * 4 + q, k), r2 = hash(k * 3 + q, i + 17);
      const near = Math.abs(cx) < CELL * 1.6;                                     // ana caddenin iki yanı: yüksek bir kanyon
      let h = near ? 34 + 80 * r : 9 + 46 * r * r;
      if (r2 > 0.965) h = 140 + 110 * r;                                          // seyrek gökdelenler
      B.push({ x: cx, z: cz, h, w: 8.2 + 1.4 * hash(i, k * 4 + q), d: 8.2 + 1.4 * hash(i + q, k * 5), seed: hash(i * 9 + q, k * 7) });
    }
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    boxGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(B.map((b) => b.seed)), 1));
    boxGeo.setAttribute('aH', new THREE.InstancedBufferAttribute(new Float32Array(B.map((b) => b.h)), 1));
    const bMat = new THREE.MeshStandardMaterial({ color: '#232836', roughness: 0.5, metalness: 0.35 });
    bMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSeed; attribute float aH; varying vec3 vWp; varying vec3 vOn; varying float vSeed; varying float vH;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vOn = normal; vSeed = aSeed; vH = aH;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vOn; varying float vSeed; varying float vH; ${NOISE}`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          { float side = step(abs(vOn.y), 0.5), xf = step(0.5, abs(vOn.x));
            vec2 g = vec2(mix(vWp.x, vWp.z, xf) / 1.15, vWp.y / 1.7), id = floor(g), f = fract(g);
            float far = smoothstep(0.35, 1.1, max(fwidth(g.x), fwidth(g.y)));                     // uzakta pencereler ortalamaya söner: kıpırtı yapmaz
            float frac = 0.16 + 0.42 * fract(vSeed * 7.13);                                       // binanın ışıklı pencere oranı
            float r = h21(id + vSeed * 71.0 + xf * 13.0), floorOn = step(0.86, h21(vec2(id.y, vSeed * 91.0)));
            float lit = mix(max(step(1.0 - frac, r), floorOn), frac + 0.12, far);
            float m = mix(step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.8), 0.42, far);
            vec3 tint = mix(vec3(1.0, 0.7, 0.36), vec3(0.5, 0.78, 1.0), step(0.72, fract(vSeed * 3.31)));    // sıcak ya da soğuk bina
            tint = mix(tint, vec3(1.0, 0.86, 0.66), step(0.8, fract(r * 17.0)) * (1.0 - far));
            float inside = 0.55 + 0.45 * smoothstep(0.0, 0.5, f.y) * (0.8 + 0.4 * h21(id * 3.7 + f.x * 2.0));       // pencerenin içi düz değil: perde, tavan ışığı
            totalEmissiveRadiance += tint * m * lit * side * mix(inside, 0.75, far) * (0.28 + 0.75 * fract(r * 31.0)) * step(2.6, vWp.y);
            // Sönük pencereler koyu cam olarak görünür; sokaktan yükselen ışık cepheyi alttan aydınlatır.
            totalEmissiveRadiance += vec3(0.012, 0.018, 0.03) * m * (1.0 - lit) * side;
            totalEmissiveRadiance += vec3(0.07, 0.045, 0.06) * exp(-vWp.y / 22.0) * side * (1.0 - 0.6 * m);
            // Çatı kenarında neon şerit (her beş binadan biri).
            vec3 neon = mix(vec3(1.0, 0.12, 0.55), vec3(0.1, 0.85, 1.0), step(0.5, fract(vSeed * 5.7)));
            totalEmissiveRadiance += neon * 2.6 * side * step(vH - 0.55, vWp.y) * step(0.8, fract(vSeed * 3.7));
            // Zemin kat: vitrin ışığı.
            totalEmissiveRadiance += tint * 0.7 * side * step(vWp.y, 2.6) * step(0.3, vWp.y) * step(0.45, h21(vec2(floor(g.x / 3.0), vSeed * 37.0))); }`);
    };
    const city = new THREE.InstancedMesh(boxGeo, bMat, B.length), O = new THREE.Object3D();
    B.forEach((b, i) => { O.position.set(b.x, b.h / 2, b.z); O.scale.set(b.w, b.h, b.d); O.updateMatrix(); city.setMatrixAt(i, O.matrix); });
    city.frustumCulled = false;
    scene.add(city);

    // Gökdelen tepelerinde yanıp sönen uçak uyarı ışıkları.
    const tall = B.filter((b) => b.h > 100);
    const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.7, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.3, 0.2), fog: false }), tall.length);
    tall.forEach((b, i) => { O.position.set(b.x, b.h + 1.2, b.z); O.scale.setScalar(1); O.updateMatrix(); beacons.setMatrixAt(i, O.matrix); });
    beacons.frustumCulled = false;
    scene.add(beacons);

    // ── Zemin: ıslak asfalt ──
    const ground = new Reflector(new THREE.PlaneGeometry(6000, 6000), { textureWidth: Math.round(width * 0.75), textureHeight: Math.round(height * 0.75), color: new THREE.Color(1, 1, 1), shader: STREET, clipBias: 0.02 });
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // ── Sokak lambaları: z yönündeki caddeler boyunca ──
    const lamps = [];
    for (let i = X0; i <= X1; i++) for (let z = Z0 * CELL; z <= Z1 * CELL; z += 15) {
      if (Math.abs(((z % CELL) + CELL) % CELL) < 1 || Math.abs((((z % CELL) + CELL) % CELL) - CELL) < 1) continue;  // kavşakta lamba yok
      for (const s of [-1, 1]) lamps.push([i * CELL + s * (ROAD - 0.4), z]);
    }
    const lampMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.9, 0.85) }), lamps.length);
    const poleMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 5.2, 0.12), new THREE.MeshStandardMaterial({ color: '#11131a', roughness: 0.6 }), lamps.length);
    lamps.forEach(([x, z], i) => {
      O.scale.setScalar(1); O.position.set(x, 5.3, z); O.updateMatrix(); lampMesh.setMatrixAt(i, O.matrix);
      O.position.set(x, 2.6, z); O.updateMatrix(); poleMesh.setMatrixAt(i, O.matrix);
    });
    lampMesh.frustumCulled = poleMesh.frustumCulled = false;
    scene.add(lampMesh, poleMesh);

    // ── Trafik: her araç bir gövde, iki far, iki stop lambası; konum yalnızca zamana bağlı ──
    const CARS = 900, LZ = (Z1 - Z0) * CELL, LX = (X1 - X0) * CELL;
    const cars = Array.from({ length: CARS }, (_, i) => {
      const alongZ = hash(i, 1) < 0.68, lane = hash(i, 2) < 0.5 ? 1.5 : 3.6, dir = hash(i, 3) < 0.5 ? 1 : -1;
      const main = alongZ && hash(i, 4) < 0.22;                                    // ana cadde daha kalabalık
      const street = main ? 0 : Math.round((alongZ ? X0 + hash(i, 5) * (X1 - X0) : Z0 + hash(i, 5) * (Z1 - Z0)));
      return { alongZ, off: street * CELL + lane * dir, dir, speed: 9 + 9 * hash(i, 6), phase: hash(i, 7) };
    });
    const bodyMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.1, 4.2), new THREE.MeshStandardMaterial({ color: '#0a0b10', roughness: 0.3, metalness: 0.8 }), CARS);
    const headMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.16, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 4.2, 3.5) }), CARS);
    const tailMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.14, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.18, 0.1) }), CARS);
    bodyMesh.frustumCulled = headMesh.frustumCulled = tailMesh.frustumCulled = false;
    scene.add(bodyMesh, headMesh, tailMesh);
    const mod = (a, n) => ((a % n) + n) % n;
    const traffic = (t) => {
      cars.forEach((c, i) => {
        const L = c.alongZ ? LZ : LX, s = mod(c.phase * L + c.dir * c.speed * t, L) + (c.alongZ ? Z0 : X0) * CELL;
        const x = c.alongZ ? c.off : s, z = c.alongZ ? s : c.off;
        O.rotation.set(0, c.alongZ ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2), 0); O.scale.setScalar(1);
        O.position.set(x, 0.65, z); O.updateMatrix(); bodyMesh.setMatrixAt(i, O.matrix);
        const fx = c.alongZ ? 0 : c.dir * 2.12, fz = c.alongZ ? c.dir * 2.12 : 0;
        O.position.set(x + fx, 0.62, z + fz); O.updateMatrix(); headMesh.setMatrixAt(i, O.matrix);
        O.position.set(x - fx, 0.78, z - fz); O.updateMatrix(); tailMesh.setMatrixAt(i, O.matrix);
      });
      O.rotation.set(0, 0, 0);
      bodyMesh.instanceMatrix.needsUpdate = headMesh.instanceMatrix.needsUpdate = tailMesh.instanceMatrix.needsUpdate = true;
    };

    // ── Kamera: şehrin üstünden ana caddeye dalış, kanyonda alçak uçuş, sonda yükseliş ──
    const camera = new THREE.PerspectiveCamera(46, aspect, 0.5, 9000);
    const path = new THREE.CatmullRomCurve3([[70, 250, 360], [24, 200, 210], [2, 135, 70], [0, 52, -90], [-1.2, 11, -250], [1.2, 6.5, -400], [-0.6, 7.5, -540], [0, 16, -670], [0, 70, -800], [0, 190, -930]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
    const P = new THREE.Vector3(), T = new THREE.Vector3();

    stage.add({ scene, camera, update({ globalFrame: f }) {
      const t = f / FPS, u = t / SECONDS, s = clamp(u * u * (3 - 2 * u) * 0.45 + u * 0.55, 0, 1);
      path.getPointAt(s, P); path.getPointAt(Math.min(1, s + 0.075), T);
      camera.position.copy(P);
      T.y -= 10 * (1 - smoothstep(0.25, 0.45, u)) + 70 * smoothstep(0.8, 1, u);   // başta şehre, sonda ufka bak
      camera.lookAt(T);
      camera.rotateZ(Math.sin(u * Math.PI * 2.4) * 0.05);
      traffic(t);
      ground.material.uniforms.uTime.value = t;
      beacons.material.color.setRGB(5, 0.3, 0.2).multiplyScalar(0.15 + 0.85 * smoothstep(0.55, 0.75, Math.sin(t * 3.2) * 0.5 + 0.5));
    } }, { from: 0, duration: FPS * SECONDS });

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('AFTER DARK', { font: '900 200px Inter', size: 0.2, letterSpacing: 0.34, ...hud }));
    const sub = overlay.add(textPlane(`${B.length.toLocaleString('en-US')} buildings · one draw call · no assets`, { font: '700 80px Inter', size: 0.05, letterSpacing: 0.18, ...hud }));
    title.position.y = 0.3; sub.position.y = 0.12;

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(18, 48, f) * (1 - smoothstep(115, 145, f));
        sub.material.opacity = smoothstep(40, 70, f) * (1 - smoothstep(115, 145, f)) * 0.85;
        stage.fx.aberration = 0.0009; stage.fx.vignette = 0.6; stage.fx.grain = 0.014; stage.fx.bloom = 0.3;
        stage.fx.fade = Math.min(1, f / 30) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
    };
  },
});
