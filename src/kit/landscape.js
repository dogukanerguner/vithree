// Gerçekçi manzara: yordamsal dağlar ve göl, fiziksel gökyüzü, gökyüzünden ortam ışığı, yansıyan su, orman, bulutlar.
// createLandscape({ renderer }) → { scene, sunDir, update(time, dayProgress, focus) }. Her şey verilen zamandan türetilir.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from 'vithree';

// ── Gürültü: tohumlu, deterministik değer gürültüsü ──
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, period = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
  const w = (i) => (period ? ((i % period) + period) % period : i);
  const a = hash(w(xi), w(yi)), b = hash(w(xi + 1), w(yi)), c = hash(w(xi), w(yi + 1)), d = hash(w(xi + 1), w(yi + 1));
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x, y, oct = 5, period = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, period); n += a; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; a *= 0.5; if (period) period *= 2; }
  return s / n;
}
export const sstep = (a, b, x) => fade(Math.min(1, Math.max(0, (x - a) / (b - a))));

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
  const mk = (data, srgb) => { const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { tone: mk(tone, true), normal: mk(nrm, false) };
}


/**
 * Manzarayı kurar. update(time, day, focus): `day` 0 → 1 gün doğumundan sabaha; `focus` gölgelerin ortalanacağı nokta.
 */
export function createLandscape({ renderer, aspect = 16 / 9 }) {
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#c8d4e0', 0.0022);

    // ── Gökyüzü ve güneş ──
    const sky = new Sky();
    sky.scale.setScalar(20000);
    Object.assign(sky.material.uniforms, {});
    const SU = sky.material.uniforms;
    SU.turbidity.value = 5; SU.rayleigh.value = 2.2; SU.mieCoefficient.value = 0.006; SU.mieDirectionalG.value = 0.86;
    scene.add(sky);
    const sunDir = new THREE.Vector3(), sunCol = new THREE.Color(), tmp = new THREE.Color();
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
    // Doku üç eksenden yansıtılır (triplanar): dik yamaçlarda uzayıp çizgileşmez.
    const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail.tone, roughness: 0.94, metalness: 0, envMapIntensity: 0.5 });
    terrainMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriP; varying vec3 vTriN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriP = (modelMatrix * vec4(transformed, 1.0)).xyz; vTriN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
          varying vec3 vTriP; varying vec3 vTriN;
          // Üç eksenli örnekleme; her ölçek döndürülmüş ikinci bir örnekle karışır: döşeme tekrarı görünmez.
          float triS(vec2 a, vec2 b, vec2 c, vec3 w) { return texture2D(map, a).r * w.x + texture2D(map, b).r * w.y + texture2D(map, c).r * w.z; }
          float triN(vec3 p, float s, vec3 w) {
            const mat2 R = mat2(0.8, -0.6, 0.6, 0.8); float s2 = s * 0.577;
            float v = 0.5 * triS(p.zy * s, p.xz * s, p.xy * s, w) + 0.5 * triS(R * p.zy * s2 + 0.37, R * p.xz * s2 + 0.61, R * p.xy * s2 + 0.19, w);
            return clamp((v - 0.342) / 0.658 * 1.5 - 0.13, 0.0, 1.0);
          }
          float bumpH(vec3 p, vec3 w, float steep) { return triN(p, 0.12, w) * 0.5 + triN(p, 0.017, w) * 1.6 * steep; }   // kabartma yüksekliği (dünya birimi)`)
        .replace('#include <map_fragment>', `
          vec3 tw = pow(abs(normalize(vTriN)), vec3(5.0)); tw /= tw.x + tw.y + tw.z;
          float nF = triN(vTriP, 0.9, tw), nA = triN(vTriP, 0.12, tw), nB = triN(vTriP, 0.017, tw), nC = triN(vTriP, 0.0035, tw);   // dört ölçek: çakıl, kaya, yama, bölge
          float steep = 1.0 - smoothstep(0.38, 0.72, abs(vTriN.y));
          float near = 1.0 - smoothstep(18.0, 60.0, length(vViewPosition));                       // çakıl ölçeği uzakta söner: kıpırtı yapmaz
          float strata = (texture2D(map, vec2(vTriP.y * 0.2 + nB * 0.7, nC)).r - 0.342) / 0.658;  // kayada yatay katman izleri
          diffuseColor.rgb *= 1.45 * mix(1.0, mix(0.62, 1.3, nF), near) * mix(0.55, 1.35, nA) * mix(0.7, 1.25, nB) * mix(0.8, 1.15, nC) * mix(1.0, 0.6 + 0.8 * strata, steep);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.05, 1.0, 0.94), steep * 0.45);  // dik yüzler kayaya döner`)
        // Kabartma: yükseklik komşu piksellerin dünya konumunda yeniden örneklenir (blok türev benek yapar).
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 wx = dFdx(vTriP), wy = dFdy(vTriP); float h0 = bumpH(vTriP, tw, steep), hx = bumpH(vTriP + wx, tw, steep) - h0, hy = bumpH(vTriP + wy, tw, steep) - h0;
            vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
            normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2) * 1.4); }`);
    };
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.receiveShadow = terrain.castShadow = true;
    scene.add(terrain);

    // ── Orman: eğime ve yüksekliğe göre serpilmiş iğne yapraklılar ──
    const tint = (g, lo, hi) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); g.computeBoundingBox(); const { min, max } = g.boundingBox;
      for (let i = 0; i < p.count; i++) { const k = (p.getY(i) - min.y) / (max.y - min.y), r = Math.hypot(p.getX(i), p.getZ(i)), v = lo + (hi - lo) * k * (0.55 + 0.45 * Math.min(1, r * 2.2)); c.set([v, v, v], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
    const tier = (r, h, y, turn) => { const g = new THREE.ConeGeometry(r, h, 9, 3); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.16 * Math.sin(a * 4.5 + turn * 3.1) * (0.5 - p.getY(i) / h); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }  // düzensiz etek
      g.rotateY(turn); g.translate(0, y, 0); return tint(g.toNonIndexed(), 0.42, 1.25); };
    const treeGeo = mergeGeometries([tier(1.05, 1.7, 1.25, 0), tier(0.9, 1.6, 1.95, 1), tier(0.74, 1.5, 2.65, 2), tier(0.56, 1.4, 3.3, 3), tier(0.36, 1.3, 3.95, 4), tint(new THREE.CylinderGeometry(0.1, 0.15, 1, 6).translate(0, 0.5, 0).toNonIndexed(), 0.5, 0.6)]);
    treeGeo.computeVertexNormals();
    const rand = mulberry32(7), spots = [];
    for (let i = 0; i < 700000 && spots.length < 70000; i++) {
      const x = (rand() - 0.5) * SIZE * 0.94, z = (rand() - 0.5) * SIZE * 0.94, y = terrainHeight(x, z);
      if (y < 1.6 || y > 44) continue;
      if (fbm(x * 0.012 + 70, z * 0.012 + 30, 3) < 0.4 + sstep(26, 44, y) * 0.25) continue;      // açıklıklar
      const e = 1.2, slope = Math.hypot(terrainHeight(x + e, z) - y, terrainHeight(x, z + e) - y) / e;
      if (slope > 0.75) continue;
      spots.push([x, y, z, 0.32 + rand() * 0.5, rand() * 6.28, rand()]);
    }
    const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.35, vertexColors: true }), spots.length), o = new THREE.Object3D();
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


    return {
      scene, sunDir, sun, water, terrain,
      update(t, day0, focus) {
        // Güneş: ufkun hemen altından doğar, uçuş yönünün sol önünde.
        const elev = THREE.MathUtils.degToRad(1.2 + 15 * fade(Math.min(1, Math.max(0, day0 * 1.15)))), az = THREE.MathUtils.degToRad(-152 + 14 * day0);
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
        sun.target.position.set(focus.x, 0, focus.z); sun.position.copy(sun.target.position).addScaledVector(sunDir, 700);
      },
    };
}
