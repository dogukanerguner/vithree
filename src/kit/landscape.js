// Gerçekçi manzara: yordamsal dağlar ve göl, fiziksel gökyüzü, gökyüzünden ortam ışığı, yansıyan su, orman, bulutlar.
// createLandscape({ renderer }) → { scene, sunDir, update(time, dayProgress, focus) }. Her şey verilen zamandan türetilir.
import * as THREE from 'three';
import { pixelScale } from '../core/text.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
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
/* Arazinin iri biçimi: terrainHeight'ın son terimi (14 m'lik tümsekler) olmadan. Yükseklik haritası tümseği yalnız düşeyde taşır: dik yamaçta tümsekler iniş yönünde uzar ve
   ışık onları sürülmüş boya gibi çizer. Kaya yüzünde aydınlatma bu iri biçimin normalinden başlar, ayrıntıyı üç boyutlu kaya deseni verir. */
function terrainBase(x, z) {
  const warp = (fbm(x * 0.004 + 5, z * 0.004 + 9, 3) - 0.5) * 0.7, m = sstep(0.22, 1.15, Math.hypot(x / 105, z / 340) + warp), n = fbm(x * 0.008, z * 0.008, 5), r = 1 - Math.abs(2 * fbm(x * 0.0055 + 40, z * 0.0055 + 17, 6) - 1);
  return -5 + 3 * n + m * (16 * n + 105 * r * r * m);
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

/** Döşenebilir üç boyutlu gürültü: rgb eğim, a değer. Dünya konumundan okunur; yamaç ne kadar dik olursa olsun uzamaz, tek okuma yeter. */
function rockVolume(n, seed) {
  const R = mulberry32(seed), h = new Float32Array(n * n * n);
  for (const [f, amp] of [[4, 0.46], [8, 0.3], [16, 0.14], [32, 0.1]]) {
    const g = Float32Array.from({ length: f * f * f }, R), at = (i, j, k) => g[((k % f) * f + (j % f)) * f + (i % f)], S = (t) => t * t * (3 - 2 * t);
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i * f) / n, y = (j * f) / n, z = (k * f) / n, a = x | 0, b = y | 0, c = z | 0, u = S(x - a), v = S(y - b), w = S(z - c), L = (p, q, t) => p + (q - p) * t;
      h[(k * n + j) * n + i] += amp * L(L(L(at(a, b, c), at(a + 1, b, c), u), L(at(a, b + 1, c), at(a + 1, b + 1, c), u), v), L(L(at(a, b, c + 1), at(a + 1, b, c + 1), u), L(at(a, b + 1, c + 1), at(a + 1, b + 1, c + 1), u), v), w);
    }
  }
  const d = new Uint8Array(n * n * n * 4), H = (i, j, k) => h[(((k + n) % n) * n + ((j + n) % n)) * n + ((i + n) % n)], B = (v) => Math.max(0, Math.min(255, Math.round(255 * v)));
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d.set([B(0.5 + 3 * (H(i + 1, j, k) - H(i - 1, j, k))), B(0.5 + 3 * (H(i, j + 1, k) - H(i, j - 1, k))), B(0.5 + 3 * (H(i, j, k + 1) - H(i, j, k - 1))), B((H(i, j, k) - 0.5) * 1.7 + 0.5)], ((k * n + j) * n + i) * 4);
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Uzaktan görülen ladin: kesişen üç dik kart, üstlerinde tuvale çizilmiş yan görünüş. Kart ağaç biçiminde kesilidir, doku eridiğinde bile siluet bozulmaz. */
function coniferCards(seed) {
  /* Kartın dokusu çizilen boyla büyür (--scale 2 → 512×1024): 4K'da büyütülen 256 piksellik örtü ladinlerin kenarını basamak basamak kesiyordu. Çizim birimleri aynı kalır. */
  const R = mulberry32(seed), K = Math.min(4, Math.max(1, Math.round(pixelScale))), W = 256 * K, H = 512 * K, mk = (bg) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = bg; x.fillRect(0, 0, W, H); x.scale(K, K); x.lineCap = 'round'; return x; }, col = mk('#464646') /* örtünün dışındaki renk dalın koyusudur: kenarda gri saçak bırakmaz */, msk = mk('#000');
  const line = (x0, y0, x1, y1, w, v) => { for (const [c, s] of [[col, `rgb(${v},${v},${v})`], [msk, '#fff']]) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } };
  line(128, 510, 128, 14, 5, 60);
  for (let i = 0; i < 170; i++) { // aşağıdan yukarıya sarkan dallar; dibi koyu, ucu açık
    const t = (i + R()) / 170, y = 478 - 468 * t ** 0.88, len = ((1 - t) ** 0.8 * 104 + 6) * (0.55 + 0.5 * R()), s = i % 2 ? 1 : -1, droop = 0.46 - 0.6 * t + 0.24 * (R() - 0.5), k = R(); let px = 128, py = y;
    for (let j = 1; j <= 5; j++) {
      const u = j / 5, x = 128 + s * len * u, yy = y + len * (droop * u * u + 0.08 * u), v = Math.round(70 + 90 * k + 70 * u); line(px, py, x, yy, 6.5 - 4.2 * u, v);
      for (let n = 0; n < 3; n++) { const q = R(), fx = px + (x - px) * q, fy = py + (yy - py) * q; line(fx, fy, fx + s * 5 * R(), fy + (5 + 9 * R()) * (1 - 0.4 * u), 2, Math.round(50 + 110 * R())); }
      px = x; py = yy;
    }
  }
  /* Örtü hafifçe yumuşatılır: tek tek dal çizgilerinin arasındaki çentikler dolar, uçlar yuvarlanır. Keskin örtüyle ladinin kenarı testere dişi gibi basamak basamak
     kesiliyordu; yumuşak örtünün eşik çizgisi dalların ucunu izleyen düzgün bir kenardır. */
  const soft = document.createElement('canvas'); soft.width = W; soft.height = H; const sx = soft.getContext('2d', { willReadFrequently: true }); sx.filter = `blur(${1.5 * K}px)`; sx.drawImage(msk.canvas, 0, 0);
  const a = col.getImageData(0, 0, W, H).data, m = sx.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 4; out[o] = out[o + 1] = out[o + 2] = a[i]; out[o + 3] = m[i]; }
  const map = new THREE.DataTexture(out, W, H, THREE.RGBAFormat); map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 4; map.needsUpdate = true;
  const P = [], N = [], UV = [], I = [], half = 1.45, top = 5, ring = [[-0.1, 0], [0.1, 0], [0.95, 0.09], [0.72, 0.42], [0.36, 0.76], [0.06, 1], [-0.06, 1], [-0.36, 0.76], [-0.72, 0.42], [-0.95, 0.09]];
  for (let k = 0; k < 3; k++) {
    const an = (k / 3) * Math.PI + 0.3, ca = Math.cos(an), sa = Math.sin(an), at = P.length / 3;
    for (const [u, v] of ring) { P.push(ca * u * half, v * top, sa * u * half); const l = Math.hypot(u, 0.55) || 1; N.push((ca * u) / l, 0.55 / l, (sa * u) / l); UV.push(u * 0.5 + 0.5, v); }
    for (let i = 1; i < ring.length - 1; i++) I.push(at, at + i, at + i + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  return { geometry: g, map };
}

/**
 * Manzarayı kurar. update(time, day, focus, { sun, haze }): `day` 0 → 1 gün doğumundan sabaha; `focus` gölgelerin ortalanacağı nokta;
 * `sun: [yükseklik°, azimut°]` güneşi `day`den bağımsız koyar, `haze` pusun çarpanıdır.
 */
export function createLandscape({ renderer, aspect = 16 / 9 }) {
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#c8d4e0', 0.0022);

    // ── Gökyüzü ve güneş ──
    const sky = new Sky();
    sky.scale.setScalar(20000);
    const SU = sky.material.uniforms;
    SU.rayleigh.value = 2.2; SU.mieCoefficient.value = 0.015; SU.mieDirectionalG.value = 0.86;
    scene.add(sky);
    const sunDir = new THREE.Vector3(), sunCol = new THREE.Color(), tmp = new THREE.Color();
    const sun = new THREE.DirectionalLight('#ffffff', 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 1400 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight('#cfdcf4', '#6a5c44', 0.5);
    scene.add(hemi);
    // Gökyüzünden ortam ışığı (IBL): her karede yeniden süzülür, böylece gün doğarken yansımalar da değişir.
    const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new Sky();
    envSky.scale.setScalar(20000); envScene.add(envSky);
    { const m = envSky.material, k = 'gl_FragColor = vec4( texColor, 1.0 );'; if (!m.fragmentShader.includes(k)) throw new Error('landscape: the sky shader of this three.js version changed'); m.fragmentShader = m.fragmentShader.replace(k, 'gl_FragColor = vec4( min( texColor, vec3( 6.0e4 ) ), 1.0 );'); } // güneş yarım duyarlığın tavanını (65504) aşıyordu: kart orada durur, yazılımsal GL sonsuz yazar
    let envRT = null, skyWas = '';

    // ── Arazi ──
    const SIZE = 760, SEG = 700, geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const nor = geo.attributes.normal, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    const K = (h) => new THREE.Color(h), sand = K('#a39472'), wet = K('#5e5645'), g1 = K('#4a6a2e'), g2 = K('#77803a'), g3 = K('#8a7f4a'), rock1 = K('#5f5a54'), rock2 = K('#857c70');
    const bn = new Float32Array(pos.count * 3);
    { const M1 = SEG + 1, hb = new Float32Array(pos.count), d = SIZE / SEG, at = (i, j) => hb[Math.min(SEG, Math.max(0, j)) * M1 + Math.min(SEG, Math.max(0, i))];
      for (let i = 0; i < pos.count; i++) hb[i] = terrainBase(pos.getX(i), pos.getZ(i));
      for (let j = 0; j < M1; j++) for (let i = 0; i < M1; i++) { const k = j * M1 + i, sx = pos.getX(Math.min(pos.count - 1, k + 1)) > pos.getX(k) || i === SEG ? 1 : -1, sz = j < SEG ? (pos.getZ(k + M1) > pos.getZ(k) ? 1 : -1) : (pos.getZ(k) > pos.getZ(k - M1) ? 1 : -1), gx = sx * (at(i + 2, j) - at(i - 2, j)) / (4 * d), gz = sz * (at(i, j + 2) - at(i, j - 2)) / (4 * d), l = Math.hypot(gx, 1, gz); bn.set([-gx / l, 1 / l, -gz / l], k * 3); }
      geo.setAttribute('aBaseN', new THREE.BufferAttribute(bn, 3)); }
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = bn[i * 3 + 1] /* kaya mı çayır mı: iri biçimin eğimi karar verir (tümseklerin normali yamaç boyunca uzar) */, n = fbm(x * 0.03, z * 0.03, 4), n2 = fbm(x * 0.2 + 3, z * 0.2, 2);
      c.copy(g1).lerp(g2, sstep(0.3, 0.7, n)).lerp(g3, sstep(18, 46, y + n * 14) * 0.8);           // çayırdan bozkıra
      c.lerp(rock1.clone().lerp(rock2, n2), sstep(0.86, 0.7, ny + (n - 0.5) * 0.12));             // dik yamaç: kaya
      c.lerp(rock2, sstep(40, 62, y + n * 10) * 0.7);                                             // ağaç sınırının üstü
      c.lerp(sand, sstep(2.4, 0.5, y)); c.lerp(wet, sstep(0.6, -0.4, y));                         // kıyı
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Taş, yama ve kar deseni üç boyutlu bir gürültüden okunur: dik yamaçta uzayıp çizgileşmez, kabartma yüzeye çakılıdır.
    const rock = rockVolume(64, 23);
    const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0, envMapIntensity: 0.8 });
    terrainMat.onBeforeCompile = (sh) => {
      sh.uniforms.tRock = { value: rock };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriP; varying vec3 vTriN; varying vec3 vBaseN; attribute vec3 aBaseN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriP = (modelMatrix * vec4(transformed, 1.0)).xyz; vTriN = normalize(mat3(modelMatrix) * normal); vBaseN = normalize(mat3(modelMatrix) * aBaseN);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
          varying vec3 vTriP; varying vec3 vTriN; varying vec3 vBaseN; uniform highp sampler3D tRock;
          /* Üç boyutlu dokuda yönlü süzme yoktur: sıyırarak görülen yamaçta ayak izi bir yönde on kat uzar, donanım düzeyi uzun kenara göre seçer ve desen iki yönde de erir
             (yamaç boyunca sürülmüş boya). Burada düzey kısa kenara göre seçilir (en çok altı kat), uzun kenar boyunca üç okuma ortalanır. */
          vec4 rockTex(vec3 p) { vec3 dx = dFdx(p), dy = dFdy(p); float a = dot(dx, dx), b = dot(dy, dy), mx = sqrt(max(a, b)), r = clamp(mx / max(sqrt(min(a, b)), 1e-7), 1.0, 6.0), lod = log2(max(mx / r, 1e-7) * 64.0); vec3 major = (a > b ? dx : dy) * 0.33;
            return (textureLod(tRock, p - major, lod) + textureLod(tRock, p, lod) + textureLod(tRock, p + major, lod)) / 3.0; }`)
        .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb;                          // köşe rengi zemindir; kaya ve kar onun yerine geçer
          vec3 tN = normalize(vTriN), tq = vec3(vTriP.x * 0.8 - vTriP.z * 0.6, vTriP.y, vTriP.x * 0.6 + vTriP.z * 0.8);
          /* Yamaçta desen düşeyde sıkıdır (tr): her yönde aynı boydaki leke, sıyırarak bakılan yamaçta yokuş boyunca uzar ve bütün dağ verev fırça darbeleriyle boyanmış gibi durur.
             Düşeyde üç kat sık okunan leke aynı bakışta yuvarlağa ya da yatay bir kaya kuşağına döner. Düz yerde yükseklik değişmez: çayırda ve kıyıda hiçbir şey fark etmez. */
          vec3 tr = tq * vec3(1.0, 3.0, 1.0);
          float dist = length(vViewPosition), near = 1.0 - smoothstep(12.0, 50.0, dist);           // çakıl ölçeği uzakta söner: kıpırtı yapmaz
          vec4 kF = mix(rockTex(tr * 0.45), texture(tRock, tr * 2.3 + 0.5), 0.65 * (1.0 - smoothstep(2.0, 9.0, dist))), kA = rockTex(tr * 0.055 + 0.31), kB = rockTex(tq * 0.0125 + 0.62), kC = texture(tRock, tq * 0.0031 + 0.17);   // dört ölçek: çakıl, kaya, yama, bölge
          float nF = kF.a, nA = kA.a, nB = kB.a, nC = kC.a;
          float slope = normalize(vBaseN).y + (nB - 0.5) * 0.16 + (nA - 0.5) * 0.1, steep = 1.0 - smoothstep(0.62, 0.78, slope), sand = 1.0 - smoothstep(1.0, 2.6, vTriP.y);
          float fissure = smoothstep(0.0, 0.16, abs(nA - 0.46)) * 0.55 + smoothstep(0.0, 0.12, abs(nB - 0.5)) * 0.45;                 // kayanın çatlakları
          /* Kayanın yapısı. Yamaç yalnız yuvarlak gürültü lekeleriyle boyanınca uzaktan sürülmüş boya gibi duruyordu; kaya katman katmandır ve suyun indiği yerden oyulur.
             Katman: eğik bir düzleme dik tek boyutlu okuma (iki kalınlık), büyük gürültüyle kıvrılır. Oluk: yamaçtan aşağı uzayan gürültü (düşeyde sekiz kat seyrek).
             Orta ölçek (6 m): 50 m ile 500 m arasında, çakılın söndüğü ve yamanın yetmediği uzaklıkta kayaya doku verir. Hepsi dünya konumundan okunur: dik yüzde uzamaz. */
          float sy = vTriP.y + vTriP.x * 0.13 - vTriP.z * 0.08 + (nB - 0.5) * 11.0 + (nA - 0.5) * 2.6, midK = 1.0 - smoothstep(150.0, 520.0, dist);
          vec4 kS = texture(tRock, vec3(0.37, sy * 0.023, 0.11)), kS2 = texture(tRock, vec3(0.81, sy * 0.089 + 0.4, 0.53)), kG = rockTex(tr * 0.034 + 0.23) /* döküntü yelpazeleri: yamaçla uzamayan, her yönde aynı ölçekli (30 m) leke */, kM = rockTex(tr * 0.17 + 0.71);
          float strata = smoothstep(0.3, 0.7, kS.a * 0.6 + kS2.a * 0.4 * midK + 0.2 * (1.0 - midK)), gully = smoothstep(0.34, 0.66, kG.a), rockK = 1.0 - smoothstep(0.70, 0.88, slope + (kM.a - 0.5) * 0.14 * midK + (strata - 0.5) * 0.05);
          vec3 stone = mix(vec3(0.13, 0.122, 0.112), vec3(0.33, 0.305, 0.265), nB * 0.6 + nC * 0.4) * (0.62 + 0.38 * fissure) * mix(0.75, 1.25, nA);
          stone *= mix(0.72, 1.24, strata) * mix(1.0, mix(0.74, 1.24, kM.a), midK); stone = mix(stone, stone * vec3(1.10, 0.98, 0.86), smoothstep(0.55, 0.8, kS2.a) * 0.7); /* bazı katmanlar paslı */
          /* Sert katman sarp bir kuşaktır (koyu, kabartması güçlü); yumuşak katman sekidir: üstünde açık renk döküntü, yüksekte kar tutar. Döküntü yelpazeleri sarp kuşakların altına yayılır. */
          float ledge = smoothstep(0.52, 0.74, kS.a) * (1.0 - sand), scree = max(ledge * 0.8, gully * (1.0 - smoothstep(0.62, 0.8, strata)) * 0.7) * rockK;
          stone = mix(stone * mix(1.0, 0.8, (1.0 - ledge) * 0.6), vec3(0.36, 0.34, 0.31) * mix(0.85, 1.15, kM.a), scree);
          /* Keskin ayrıntı. Yumuşak gürültünün değeri boyanınca kaya macun gibi durur; kayayı kaya yapan kenarlardır. Gürültünün eş değer çizgileri çatlak olur (ince, koyu),
             katmanlar tek tek yataklara bölünür: her yatağın kendi tonu, altında koyu bir derz, yüzünde yatağa dik yatan bir eğim (aşağıda normal). Hepsi dünya konumundan
             hesaplanır (yamaçla uzamaz) ve piksel ayak izi yatağı geçince ortalamasına söner: uzakta kıpırdamaz. */
          float sl = (vTriP.y + vTriP.x * 0.13 - vTriP.z * 0.08) * 0.62 + (nB - 0.5) * 3.0 + (kM.a - 0.5) * 0.3 * midK + (nA - 0.5) * 0.45 /* yataklar düzleme yakın kalır: çizgiler yamacı boydan boya keser, halka halka kıvrılmaz */, slw = fwidth(sl), slf = (1.0 - smoothstep(0.22, 0.65, slw)) * rockK * (1.0 - sand), bed = fract(sl), bedTone = fract(sin(floor(sl) * 12.9898) * 43758.5453);
          /* Üç eksenli izdüşüm (triplanar): yüzün baktığı eksene göre üç düzlemden okunur ve dünya normaliyle karıştırılır. Yan yüzlerde düşey ölçek beş kat sıktır:
             kaya yatay ince katmanlar gösterir; üstten bakan yüzde desen her yönde aynıdır. Doku yamaç boyunca esnemez, çünkü hiçbir izdüşüm yüzüne sıyırarak bakmaz. */
          vec3 tw = pow(abs(normalize(vTriN)), vec3(4.0)); tw /= tw.x + tw.y + tw.z;
          vec4 kLx = rockTex(vec3(0.21, tq.y * 0.36, tq.z * 0.07)), kLz = rockTex(vec3(tq.x * 0.07, tq.y * 0.36, 0.63)), kLy = rockTex(vec3(tq.x * 0.12, 0.47, tq.z * 0.12));
          float lay = kLx.a * tw.x + kLy.a * tw.y + kLz.a * tw.z, layK = rockK * (1.0 - sand) * (1.0 - 0.7 * scree);
          stone *= mix(1.0, mix(0.6, 1.36, smoothstep(0.32, 0.68, lay)), layK);
          sl += 0.3 * sin(sl * 1.7) + 0.2 * sin(sl * 0.53 + 1.0); slw = fwidth(sl); slf = (1.0 - smoothstep(0.22, 0.65, slw)) * rockK * (1.0 - sand); bed = fract(sl); bedTone = fract(sin(floor(sl) * 12.9898) * 43758.5453);   /* yataklar eşit kalınlıkta değildir */
          float bedLine = (1.0 - smoothstep(0.0, 0.05 + slw, min(bed, 1.0 - bed))) * slf * smoothstep(0.42, 0.58, nA * 0.6 + fract(bedTone * 7.31) * 0.4 + (kM.a - 0.5) * 0.3) /* derz yer yer açılır, yamacı cetvelle çizilmiş gibi kesmez */, aw = fwidth(kM.a) + fwidth(kA.a);
          float crack = (1.0 - smoothstep(0.0, 0.022 + aw, abs(kM.a - 0.5))) * midK * smoothstep(0.52, 0.66, nA) * (1.0 - smoothstep(0.02, 0.12, aw)) * rockK; /* çatlak yalnız yer yer açılır: kısa parçalar, kapalı halkalar değil */
          stone *= mix(1.0, mix(0.78, 1.22, bedTone), 0.75 * slf) * (1.0 - 0.5 * bedLine * (1.0 - scree)) * (1.0 - 0.4 * min(crack, 1.0) * (1.0 - 0.6 * scree));
          tN = normalize(mix(tN, normalize(vBaseN), 0.85 * rockK * (1.0 - sand)));                    /* kaya yüzünde iri biçimin normali (bkz. terrainBase) */
          diffuseColor.rgb *= 1.35 * mix(1.0, mix(0.72, 1.2, nF), near) * mix(mix(0.6, 1.3, nA), mix(0.95, 1.04, nA), max(sand, 0.55 * layK)) * mix(0.75, 1.2, mix(nB, 0.5, max(0.5 * layK, 0.6 * sand))) /* kayada yuvarlak lekeler çekilir, yerini katman alır: sıyırarak görülen yamaçta yuvarlak leke yamaç boyunca uzar (macun), katman uzamaz */ * mix(0.8, 1.15, nC);
          diffuseColor.rgb = mix(diffuseColor.rgb, stone * mix(1.0, mix(0.7, 1.25, nF), near), rockK * (1.0 - sand));
          diffuseColor.rgb *= 1.0 - 0.5 * (1.0 - smoothstep(0.02, 0.35, vTriP.y));                   // suyun ıslattığı kıyı
          /* Tanecik: gürültü her uzaklıkta iki piksellik dokuyla okunur (ölçek, piksel ayak izinin iki eksen ortalamasından ikinin kuvveti olarak seçilir; komşu iki ölçek arasında
             yumuşakça geçilir). Desen dünyaya çakılıdır, yalnız ölçekleri el değiştirir; böylece hiçbir uzaklıkta yer yalnız iri, sürülmüş lekelerden ibaret kalmaz. */
          { vec3 gx = dFdx(tr), gy = dFdy(tr); float gp = sqrt(max(length(gx) * length(gy), 1e-8)), gl = -log2(gp * 24.0), g0 = floor(gl), gf = gl - g0;
            float gr = mix(textureLod(tRock, tr * exp2(g0) + 0.19, 0.0).a, textureLod(tRock, tr * exp2(g0 + 1.0) + 0.19, 0.0).a, gf); diffuseColor.rgb *= mix(1.0, mix(0.55, 1.45, smoothstep(0.2, 0.8, gr)), 0.75); }
          // Kar: yüksekte, rüzgârın süpürmediği düzlüklerde; kenarı kayanın pürüzünü izler.
          float snowK = smoothstep(0.34, 0.5, smoothstep(42.0, 74.0, vTriP.y + (nC - 0.5) * 26.0 + (nB - 0.5) * 14.0) * 0.8 + (slope - 0.62) * 1.1 + (nA - 0.5) * 0.35) * smoothstep(34.0, 48.0, vTriP.y);
          snowK = max(snowK, ledge * rockK * smoothstep(0.45, 0.6, nA + (kM.a - 0.5) * 0.5) * smoothstep(26.0, 44.0, vTriP.y + (nB - 0.5) * 10.0));   /* sekilerde kalan kar */
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.92), snowK);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 g = (kB.xyz - 0.5) * mix(0.5, 1.7, steep) * (1.0 - sand) * (1.0 - 0.45 * layK) + (kA.xyz - 0.5) * mix(0.7, 1.6, steep) * (1.0 - 0.6 * sand) * (1.0 - 0.45 * layK) * (1.0 - 0.6 * smoothstep(80.0, 300.0, dist)) + (kF.xyz - 0.5) * 0.8 * near;
            g += ((kM.xyz - 0.5) * 1.3 * midK * (1.0 - 0.7 * scree)) * rockK * (1.0 - sand);                        /* orta ölçeğin ve olukların kabartması */
            g += (vec3(0.0, kLx.y - 0.5, (kLx.z - 0.5) * 0.3) * tw.x + vec3((kLz.x - 0.5) * 0.3, kLz.y - 0.5, 0.0) * tw.z + vec3(kLy.x - 0.5, 0.0, kLy.z - 0.5) * 0.6 * tw.y) * 3.4 * layK;   /* üç eksenli ayrıntı normali: ince katmanların gölgeli çıkıntıları */
            g = -vec3(g.x * 0.8 + g.z * 0.6, g.y, -g.x * 0.6 + g.z * 0.8);
            g += vec3(0.13, 1.0, -0.08) * ((kS.y - 0.5) * 1.5 + (kS2.y - 0.5) * 0.9 * midK) * rockK * (1.0 - sand);                        /* katmanların basamağı: eğim katman düzlemine diktir */
            g += vec3(0.13, 1.0, -0.08) * (bed - 0.5) * 1.1 * slf * (1.0 - scree) + (kM.xyz - 0.5) * 2.2 * min(crack, 1.0) * rockK;   /* yatağın yüzü basamak basamak yatar; çatlağın iki yakası ayrı ışık alır */
            g *= 1.0 - 0.7 * snowK; normal = normalize((viewMatrix * vec4(normalize(tN + g - tN * dot(g, tN)), 0.0)).xyz); }`);
    };
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.receiveShadow = terrain.castShadow = true;
    scene.add(terrain);

    // ── Orman: eğime ve yüksekliğe göre serpilmiş iğne yapraklılar ──
    const card = coniferCards(19);
    const rand = mulberry32(7), spots = [];
    for (let i = 0; i < 700000 && spots.length < 70000; i++) {
      const x = (rand() - 0.5) * SIZE * 0.94, z = (rand() - 0.5) * SIZE * 0.94, y = terrainHeight(x, z);
      if (y < 1.6 || y > 44) continue;
      if (fbm(x * 0.012 + 70, z * 0.012 + 30, 3) < 0.4 + sstep(26, 44, y) * 0.25) continue;      // açıklıklar
      const e = 1.2, slope = Math.hypot(terrainHeight(x + e, z) - y, terrainHeight(x, z + e) - y) / e;
      if (slope > 0.75) continue;
      spots.push([x, y, z, 0.26 + rand() * 0.52, rand() * 6.28, rand()]);
    }
    const trees = new THREE.InstancedMesh(card.geometry, new THREE.MeshStandardMaterial({ map: card.map, alphaTest: 0.32, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.4 }), spots.length), o = new THREE.Object3D();
    spots.forEach(([x, y, z, s, a, k], i) => {
      o.position.set(x, y - 0.15, z); o.rotation.set(0, a, 0); o.scale.set(s, s * (1 + k * 0.5), s); o.updateMatrix();
      trees.setMatrixAt(i, o.matrix);
      const warm = fbm(x * 0.02 + 11, z * 0.02 + 4, 2); trees.setColorAt(i, c.setRGB(0.05 + k * 0.03 + warm * 0.06, 0.092 + k * 0.045 + warm * 0.035, 0.024 + k * 0.014));
    });
    // Kartın ön ve arka yüzü aynı yumuşak taç normaliyle aydınlanır; dibe doğru koyulaşır.
    trees.material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = uv.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.35 + 0.9 * smoothstep(0.0, 0.85, vUp);').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.0;');
    };
    trees.castShadow = trees.receiveShadow = true;
    scene.add(trees);

    let pebbles = null;
    // ── Taşlar: kıyı şeridinde çakıl ve iri taş ──
    /* Düz yüzeye boyanan her leke sıyırarak bakınca bakışa dik yönde uzar ve yer sürülmüş boya gibi görünür. Gerçek bir kıyıyı okutan, yerden
       yükselen ve her açıdan kendi biçiminde görünen taşlardır: boyları kuvvet yasasıyla dağılır (çok küçük, az iri), öbek öbek durur, yarıları toprağa gömülüdür. */
    { const rs = mulberry32(41), hash = (x, y, z) => { const v = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5453; return v - Math.floor(v); };
      const shape = (detail) => { const sg = new THREE.IcosahedronGeometry(1, detail), sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) { const k = 0.72 + 0.42 * hash(Math.round(sp.getX(i) * 50), Math.round(sp.getY(i) * 50), Math.round(sp.getZ(i) * 50)); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k, sp.getZ(i) * k); }
      sg.computeVertexNormals(); return sg; }; /* köşeler paylaşılmaz: yüzler düz, kenarlar keskin */
      /* yerler arazi ızgarasının kıyı bandındaki köşelerinden seçilir: rastgele atıp bandı tutturmayı beklemek gerekmez */
      const band = []; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), x = pos.getX(i), z = pos.getZ(i); if (y > -0.5 && y < 3.2 && Math.abs(x) < SIZE * 0.46 && Math.abs(z) < SIZE * 0.46) band.push(i); }
      const put = [], cell = SIZE / SEG, want = Math.min(16000, band.length * 2);
      for (let i = 0; i < want * 4 && put.length < want; i++) {
        const k = band[Math.floor(rs() * band.length)], x = pos.getX(k) + (rs() - 0.5) * cell, z = pos.getZ(k) + (rs() - 0.5) * cell, a = rs(), b = rs(), q = rs(), y = terrainHeight(x, z);
        if (y < -0.5 || fbm(x * 0.09 + 31, z * 0.09 + 9, 3) < 0.38 + a * 0.2 + sstep(1.0, 3.2, y) * 0.12) continue;
        put.push([x, y, z, 0.07 + 0.22 * b * b + 0.8 * b ** 14, a, q]);
      }
      /* Çakıl birkaç pikseldir: dörtte bir üçgen yeter, gölgesi ve sudaki görüntüsü çizilmez. İri taş ikisini de alır. */
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.7 });
      for (const big of [true, false]) { const list = put.filter((p) => (p[3] > 0.2) === big); if (!list.length) continue; const stones = new THREE.InstancedMesh(shape(big ? 1 : 0), mat, list.length);
      list.forEach(([x, y, z, r, a, q], i) => {
        o.position.set(x, y - r * 0.12, z); o.rotation.set((q - 0.5) * 0.7, a * 44, (a - 0.5) * 0.7); o.scale.set(r * (0.85 + 0.5 * q), r * (0.5 + 0.4 * a), r * (0.8 + 0.4 * ((q * 7) % 1))); o.updateMatrix(); stones.setMatrixAt(i, o.matrix);
        const v = (q * 13) % 1, wetK = sstep(0.5, 0.05, y); c.copy(rock1).lerp(rock2, v).lerp(sand, 0.3 * a).multiplyScalar((0.75 + 0.5 * v) * (1 - 0.5 * wetK)); stones.setColorAt(i, c);
      });
      stones.castShadow = big; stones.receiveShadow = true; scene.add(stones); if (!big) pebbles = stones; } }

    // ── Göl ──
    const wn = noiseTextures(512, 12, 9).normal, M = SEG + 1, depthData = new Uint16Array(M * M);
    for (let i = 0; i < M * M; i++) depthData[i] = THREE.DataUtils.toHalfFloat(pos.getY(i));
    const depthTex = new THREE.DataTexture(depthData, M, M, THREE.RedFormat, THREE.HalfFloatType); depthTex.minFilter = depthTex.magFilter = THREE.LinearFilter; depthTex.needsUpdate = true;
    const water = new Water(new THREE.PlaneGeometry(SIZE * 6, SIZE * 6), { textureWidth: 1024, textureHeight: 1024, waterNormals: wn, sunDirection: new THREE.Vector3(), sunColor: 0xffffff, waterColor: 0x0b2a33, distortionScale: 2.4, fog: true });
    water.rotation.x = -Math.PI / 2;
    const mirror = water.onBeforeRender; // ayna geçişi sürerken işaret bırakır (worlds.js pozlama levhası buna bakar)
    water.onBeforeRender = (r, s, cam) => { s.userData.mirror = true; if (pebbles) pebbles.visible = false; mirror(r, s, cam); if (pebbles) pebbles.visible = true; s.userData.mirror = false; };
    // Suyun kendi gölgelendiricisi: sığda dibi görünen turkuaz, derinde gök ışığıyla aydınlanan mavi-yeşil; üstünde Fresnel yansıma. Dalga eğimi
    // uzakta ve kıyının dibinde yatışır, yansıma düşeyde uzayarak yumuşar: kıyı çizgisi testere dişi gibi kırılmaz.
    Object.assign(water.material.uniforms, { tDepth: { value: depthTex }, uHalf: { value: SIZE / 2 }, uAmb: { value: new THREE.Color() } });
    water.material.extensions = {};
    water.material.fragmentShader = /* glsl */ `
      uniform sampler2D mirrorSampler, normalSampler, tDepth; uniform float time, uHalf; uniform vec3 sunColor, sunDirection, eye, uAmb; varying vec4 mirrorCoord, worldPosition;
      #include <common>
      #include <packing>
      #include <fog_pars_fragment>
      vec2 slope(vec2 p) { // dört yönde kayan dalgacık: iri salınım + ince kırışık
        vec2 a = texture2D(normalSampler, p * 0.031 + time * vec2(0.011, 0.007)).xy + texture2D(normalSampler, p * 0.037 - time * vec2(0.009, -0.012)).yx, b = texture2D(normalSampler, p * 0.13 + time * vec2(-0.021, 0.026)).xy + texture2D(normalSampler, p * 0.17 + time * vec2(0.03, 0.018)).yx;
        return (a - 1.0) * 0.6 + (b - 1.0) * 0.55;
      }
      void main() {
        vec2 p = worldPosition.xz, uv = p / (2.0 * uHalf); vec3 V = eye - worldPosition.xyz; float d = length(V); V /= d;
        float inside = 1.0 - smoothstep(0.47, 0.5, max(abs(uv.x), abs(uv.y))), depth = mix(6.0, max(0.0, -texture2D(tDepth, uv + 0.5).r), inside);
        float gust = smoothstep(0.35, 0.7, texture2D(normalSampler, p * 0.0043 + time * 0.0013).x), calm = smoothstep(0.0, 0.5, depth) * mix(0.35, 1.0, gust);
        vec2 s = slope(p) * calm; vec3 N = normalize(vec3(s.x * 0.16, 1.0, s.y * 0.16)); float nv = max(dot(N, V), 0.0), F = 0.03 + 0.97 * pow(1.0 - nv, 5.0);
        // Yansıma: eğim, bakış yönüne göre ekranda kaydırır; düşeyde beş örnek.
        vec2 right = vec2(viewMatrix[0][0], viewMatrix[2][0]), tilt = vec2(dot(s, right), s.y * right.x - s.x * right.y), at = mirrorCoord.xy / mirrorCoord.w - tilt * vec2(0.016, 0.03) * min(1.0, 14.0 / d + 0.25);
        float reach = (0.004 + 0.012 * gust) * calm; vec3 R = vec3(0.0); for (int i = -2; i <= 2; i++) R += texture2D(mirrorSampler, clamp(at + vec2(0.0, float(i) * reach), 0.002, 0.998)).rgb * (i == 0 ? 0.3 : abs(i) == 1 ? 0.22 : 0.13);
        // Gövde: Beer yasasıyla derinleşen su; ışık gökten ve güneşten.
        float path = depth * (1.0 + 0.6 * (1.0 - nv)); vec3 T = exp(-path * vec3(0.9, 0.24, 0.2)), light = uAmb + sunColor * max(sunDirection.y, 0.0) * 1.1;
        float ca = 1.0 - abs(texture2D(normalSampler, p * 0.21 + time * 0.02).x + texture2D(normalSampler, p * 0.19 - time * 0.017).y - 1.0) * 5.0;                                              // dipte oynaşan ışık ağı
        vec3 bed = vec3(0.23, 0.2, 0.135) * (0.75 + 0.5 * max(ca, 0.0) * smoothstep(0.05, 0.5, depth)), deep = vec3(0.022, 0.15, 0.175), body = (bed * T + deep * (1.0 - T)) * light;
        float sd = max(dot(reflect(-V, normalize(vec3(s.x * 0.42, 1.0, s.y * 0.42))), sunDirection), 0.0); vec3 spec = sunColor * (pow(sd, 900.0) * 6.0 + pow(sd, 90.0) * 0.07);          // güneş yolu: dik dalgacıklarda kırılan pırıltılar
        gl_FragColor = vec4(mix(body, R, F) + spec, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`;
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
      update(t, day0, focus, { sun: at = null, haze = 1 } = {}) {
        // Güneş: ufkun hemen altından doğar, uçuş yönünün sol önünde.
        const elev = THREE.MathUtils.degToRad(at ? at[0] : 1.2 + 15 * fade(Math.min(1, Math.max(0, day0 * 1.15)))), az = THREE.MathUtils.degToRad(at ? at[1] : -152 + 14 * day0);
        sunDir.set(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
        SU.sunPosition.value.copy(sunDir); envSky.material.uniforms.sunPosition.value.copy(sunDir);
        for (const k of ['rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[k].value = SU[k].value;
        if (skyWas !== `${elev},${az}`) { skyWas = `${elev},${az}`; envRT?.dispose(); envRT = pmrem.fromScene(envScene, 0, 1, 30000); scene.environment = envRT.texture; }     // aynı güneş aynı göğü verir
        const day = sstep(-0.02, 0.28, Math.sin(elev));
        sunCol.set('#ff7a3c').lerp(tmp.set('#fff1dc'), day);
        sun.color.copy(sunCol); sun.intensity = 0.4 + 4.2 * sstep(-0.03, 0.2, Math.sin(elev));
        hemi.intensity = 0.25 + 0.5 * day;
        scene.fog.color.set('#d9a58c').lerp(tmp.set('#bfd0e4'), day); scene.fog.density = (0.0021 - 0.0009 * day) * haze;
        water.material.uniforms.sunDirection.value.copy(sunDir); water.material.uniforms.sunColor.value.copy(sunCol);
        water.material.uniforms.time.value = t; water.material.uniforms.uAmb.value.set('#7f8db4').lerp(tmp.set('#a9cdf0'), day).multiplyScalar(0.3 + 2.5 * day);
        const CU = clouds.material.uniforms;
        CU.uTime.value = t; CU.uSunDir.value.copy(sunDir); CU.uSun.value.set('#ffb38a').lerp(tmp.set('#ffffff'), day).multiplyScalar(1.5); CU.uShade.value.set('#6a5a78').lerp(tmp.set('#9aa6b8'), day);
        sun.target.position.set(focus.x, 0, focus.z); sun.position.copy(sun.target.position).addScaledVector(sunDir, 700);
      },
    };
}
