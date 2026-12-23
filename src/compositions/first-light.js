// FIRST LIGHT — gerçekçi bir manzara uçuşu: yordamsal dağlar, göl, fiziksel gökyüzü, on binlerce ağaç.
// Hiçbir dış dosya yok; her şey kare numarasından türetilir.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, autoScore } from 'vithree/kit';

const FPS = 30, SECONDS = 24;

// ── Gürültü: tohumlu, deterministik değer gürültüsü ──
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, period = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
  const w = (i) => (period ? ((i % period) + period) % period : i);
  const a = hash(w(xi), w(yi)), b = hash(w(xi + 1), w(yi)), c = hash(w(xi), w(yi + 1)), d = hash(w(xi + 1), w(yi + 1));
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(x, y, oct = 5, period = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, period); n += a; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; a *= 0.5; if (period) period *= 2; }
  return s / n;
}
const sstep = (a, b, x) => fade(Math.min(1, Math.max(0, (x - a) / (b - a))));

/** Arazi yüksekliği: z ekseni boyunca uzanan bir vadi, iki yanında sırtlı dağlar. Su düzeyi y = 0. */
export function terrainHeight(x, z) {
  const warp = (fbm(x * 0.004 + 5, z * 0.004 + 9, 3) - 0.5) * 0.7;
  const m = sstep(0.22, 1.15, Math.hypot(x / 105, z / 340) + warp);
  const n = fbm(x * 0.008, z * 0.008, 5);
  const r = 1 - Math.abs(2 * fbm(x * 0.0055 + 40, z * 0.0055 + 17, 6) - 1);
  return -5 + 3 * n + m * (16 * n + 105 * r * r * m) + (fbm(x * 0.07, z * 0.07, 3) - 0.5) * 2.2 * m;
}

function noiseTextures(size, freq, strength) {
  const h = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) h[j * size + i] = fbm((i / size) * freq, (j / size) * freq, 5, freq);
  const tone = new Uint8Array(size * size * 4), nrm = new Uint8Array(size * size * 4), at = (i, j) => h[((j + size) % size) * size + ((i + size) % size)];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = (j * size + i) * 4, v = Math.round(255 * (0.62 + 0.38 * h[j * size + i]));
    tone.set([v, v, v, 255], k);
    const dx = (at(i + 1, j) - at(i - 1, j)) * strength, dy = (at(i, j + 1) - at(i, j - 1)) * strength, l = Math.hypot(dx, dy, 1);
    nrm.set([Math.round(255 * (0.5 - 0.5 * dx / l)), Math.round(255 * (0.5 - 0.5 * dy / l)), Math.round(255 * (0.5 + 0.5 / l)), 255], k);
  }
  const mk = (data, srgb) => { const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { tone: mk(tone, true), normal: mk(nrm, false) };
}

export default defineComposition({
  id: 'first-light', width: 1920, height: 1080, fps: FPS, bpm: 72, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx);
    autoScore(band, { style: 'gentle', bpm: 72, duration: SECONDS, level: 0.7 });
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.22, radius: 0.7, threshold: 1.0 } });
    renderer.toneMappingExposure = 0.5;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 30000);
    scene.fog = new THREE.FogExp2('#c8d4e0', 0.0022);

    // ── Gökyüzü ve güneş ──
    const sky = new Sky();
    sky.scale.setScalar(20000);
    Object.assign(sky.material.uniforms, {});
    const SU = sky.material.uniforms;
    SU.turbidity.value = 5; SU.rayleigh.value = 2.2; SU.mieCoefficient.value = 0.006; SU.mieDirectionalG.value = 0.86;
    scene.add(sky);
    const sunDir = new THREE.Vector3();
    const sun = new THREE.DirectionalLight('#ffffff', 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 1400 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight('#bcd4ff', '#4a4034', 0.5);
    scene.add(hemi);
    // Gökyüzünden ortam ışığı (IBL): her karede yeniden süzülür, böylece gün doğarken yansımalar da değişir.
    const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new Sky();
    envSky.scale.setScalar(20000); envScene.add(envSky);
    let envRT = null;

    // ── Arazi ──
    const SIZE = 760, SEG = 700, geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const nor = geo.attributes.normal, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const K = (h) => new THREE.Color(h), sand = K('#a39472'), wet = K('#5e5645'), g1 = K('#3f5a2c'), g2 = K('#6b7437'), g3 = K('#8a7f4a'), rock1 = K('#5f5a54'), rock2 = K('#857c70'), snow = K('#eef3fa');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nor.getY(i), n = fbm(x * 0.03, z * 0.03, 4), n2 = fbm(x * 0.2 + 3, z * 0.2, 2);
      c.copy(g1).lerp(g2, sstep(0.3, 0.7, n)).lerp(g3, sstep(18, 46, y + n * 14) * 0.8);           // çayırdan bozkıra
      c.lerp(rock1.clone().lerp(rock2, n2), sstep(0.86, 0.7, ny + (n - 0.5) * 0.12));             // dik yamaç: kaya
      c.lerp(rock2, sstep(40, 62, y + n * 10) * 0.7);                                             // ağaç sınırının üstü
      c.lerp(snow, sstep(58, 72, y + n * 22) * sstep(0.5, 0.78, ny));                             // kar: yüksekte ve düzde
      c.lerp(sand, sstep(2.4, 0.5, y)); c.lerp(wet, sstep(0.6, -0.4, y));                         // kıyı
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const detail = noiseTextures(256, 8, 5);
    detail.tone.repeat.set(90, 90); detail.normal.repeat.set(90, 90);
    const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: detail.tone, normalMap: detail.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.94, metalness: 0, envMapIntensity: 0.5 }));
    terrain.receiveShadow = terrain.castShadow = true;
    scene.add(terrain);

    // ── Orman: eğime ve yüksekliğe göre serpilmiş iğne yapraklılar ──
    const cone = (r, h, y) => { const g = new THREE.ConeGeometry(r, h, 7); g.translate(0, y, 0); return g; };
    const treeGeo = mergeGeometries([cone(1.0, 2.2, 1.6), cone(0.78, 2.0, 2.7), cone(0.52, 1.8, 3.7), new THREE.CylinderGeometry(0.12, 0.16, 1, 5).translate(0, 0.5, 0)]);
    const rand = mulberry32(7), spots = [];
    for (let i = 0; i < 700000 && spots.length < 70000; i++) {
      const x = (rand() - 0.5) * SIZE * 0.94, z = (rand() - 0.5) * SIZE * 0.94, y = terrainHeight(x, z);
      if (y < 1.6 || y > 44) continue;
      if (fbm(x * 0.012 + 70, z * 0.012 + 30, 3) < 0.4 + sstep(26, 44, y) * 0.25) continue;      // açıklıklar
      const e = 1.2, slope = Math.hypot(terrainHeight(x + e, z) - y, terrainHeight(x, z + e) - y) / e;
      if (slope > 0.75) continue;
      spots.push([x, y, z, 0.32 + rand() * 0.5, rand() * 6.28, rand()]);
    }
    const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.35 }), spots.length), o = new THREE.Object3D();
    spots.forEach(([x, y, z, s, a, k], i) => {
      o.position.set(x, y - 0.15, z); o.rotation.set(0, a, 0); o.scale.set(s, s * (1 + k * 0.5), s); o.updateMatrix();
      trees.setMatrixAt(i, o.matrix);
      trees.setColorAt(i, c.setRGB(0.022 + k * 0.02, 0.05 + k * 0.035, 0.022 + k * 0.012));
    });
    trees.castShadow = trees.receiveShadow = true;
    scene.add(trees);

    // ── Göl ──
    const wn = noiseTextures(512, 12, 9).normal;
    const water = new Water(new THREE.PlaneGeometry(SIZE * 6, SIZE * 6), { textureWidth: 1024, textureHeight: 1024, waterNormals: wn, sunDirection: new THREE.Vector3(), sunColor: 0xffffff, waterColor: 0x0b2a33, distortionScale: 2.4, fog: true });
    water.rotation.x = -Math.PI / 2;
    water.material.uniforms.size.value = 3.2;
    scene.add(water);

    // ── Bulutlar: yüksekte, güneşle renklenen bir katman ──
    const clouds = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform float uTime; uniform vec3 uSun, uShade, uSunDir;
        float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
        void main(){
          vec2 p = vW.xz * 0.0011 + vec2(uTime * 0.012, uTime * 0.004);
          float d = fbm(p + 0.5 * fbm(p * 2.0)), a = smoothstep(0.47, 0.74, d);
          float lit = smoothstep(0.45, 0.9, fbm(p + uSunDir.xz * 0.06));        // güneş yönüne kaydırılmış yoğunluk: sahte hacim
          vec3 col = mix(uSun, uShade, lit * 0.85);
          float far = smoothstep(4300.0, 1500.0, length(vW.xz - cameraPosition.xz));
          gl_FragColor = vec4(col, a * far * 0.9);
        }`,
    }));
    clouds.rotation.x = Math.PI / 2; clouds.position.y = 420; clouds.renderOrder = 5;
    scene.add(clouds);

    // ── Kamera yolu: gölün üstünden alçak uçuş, sonra sırtların üzerine yükseliş ──
    const path = new THREE.CatmullRomCurve3([[-20, 9, 300], [-8, 6, 225], [14, 5, 150], [22, 6.5, 75], [6, 11, 0], [-16, 22, -75], [-20, 46, -150], [-6, 84, -215], [10, 128, -270]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
    const P = new THREE.Vector3(), T = new THREE.Vector3(), sunCol = new THREE.Color(), tmp = new THREE.Color();

    // ── Başlık ──
    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('FIRST LIGHT', { font: '900 200px Inter', size: 0.2, letterSpacing: 0.32, ...hud }));
    const sub = overlay.add(textPlane('every pixel computed from the frame number', { font: '700 80px Inter', size: 0.05, letterSpacing: 0.18, ...hud }));
    title.position.y = 0.02; sub.position.y = -0.16;

    stage.add({
      scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS, u = t / SECONDS;
        // Güneş: ufkun hemen altından doğar, uçuş yönünün sol önünde.
        const elev = THREE.MathUtils.degToRad(1.2 + 15 * fade(clamp(u * 1.15))), az = THREE.MathUtils.degToRad(-152 + 14 * u);
        sunDir.set(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
        SU.sunPosition.value.copy(sunDir); envSky.material.uniforms.sunPosition.value.copy(sunDir);
        for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[k].value = SU[k].value;
        envRT?.dispose(); envRT = pmrem.fromScene(envScene, 0, 1, 30000); scene.environment = envRT.texture;
        const day = sstep(-0.02, 0.28, Math.sin(elev));
        sunCol.set('#ff7a3c').lerp(tmp.set('#fff1dc'), day);
        sun.color.copy(sunCol); sun.intensity = 0.4 + 4.2 * sstep(-0.03, 0.2, Math.sin(elev));
        hemi.intensity = 0.25 + 0.5 * day;
        scene.fog.color.set('#d9a58c').lerp(tmp.set('#bfd0e4'), day); scene.fog.density = 0.0021 - 0.0009 * day;
        water.material.uniforms.sunDirection.value.copy(sunDir); water.material.uniforms.sunColor.value.copy(sunCol);
        water.material.uniforms.time.value = t * 0.5;
        const CU = clouds.material.uniforms;
        CU.uTime.value = t; CU.uSunDir.value.copy(sunDir); CU.uSun.value.set('#ffb38a').lerp(tmp.set('#ffffff'), day).multiplyScalar(1.5); CU.uShade.value.set('#6a5a78').lerp(tmp.set('#9aa6b8'), day);
        // Kamera
        const s = fade(clamp(u)) * 0.6 + u * 0.4;
        path.getPointAt(clamp(s, 0, 1), P); path.getPointAt(clamp(s + 0.07, 0, 1), T);
        let top = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) top = Math.max(top, terrainHeight(P.x + i * 9, P.z + j * 9));
        P.y = Math.max(P.y, top + 7, 3);
        camera.position.copy(P);
        T.y = P.y - 1.2 - 7 * sstep(0.6, 1, u);
        camera.lookAt(T);
        camera.rotateZ(Math.sin(u * Math.PI * 2.2) * 0.045); // hafif yatış
        sun.target.position.set(P.x, 0, P.z - 60); sun.position.copy(sun.target.position).addScaledVector(sunDir, 700);
      },
    }, { from: 0, duration: FPS * SECONDS });

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(18, 48, f) * (1 - smoothstep(110, 140, f));
        sub.material.opacity = smoothstep(40, 70, f) * (1 - smoothstep(110, 140, f)) * 0.85;
        stage.fx.aberration = 0.0006; stage.fx.vignette = 0.55; stage.fx.grain = 0.012; stage.fx.bloom = 0.22;
        stage.fx.fade = Math.min(1, f / 30) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
    };
  },
});
