// OPEN WATER — şafakta açık deniz: Gerstner dalgaları, gökyüzü yansıması, güneş pırıltısı, dalgada yüzen bir şamandıra
// ve ufukta bir yelkenli. Hiçbir dış dosya yok; her şey kare numarasından türetilir.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, autoScore, createOcean, fbm, sstep, fade } from 'vithree/kit';

const CT = 11000;                              // bulut alanının kayması: güneşin önü açık kalsın
const FPS = 30, SECONDS = 15;
const CUT1 = 4.7, CUT2 = 9.0;                 // çekim sınırları (saniye): sıyırma → şamandıra → açılış
const TELE = 17;                               // yakın çekimde kameranın şamandıraya uzaklığı (metre)
const FLASH = 2.5;                             // fener periyodu (saniye)
const lerp = (a, b, t) => a + (b - a) * t;

// Köşe renkleriyle eskitme: pas lekeleri, su hattında yosun ve ıslaklık. Malzeme rengiyle çarpılır.
function weather(geo, seed, { grime = 0.35, line = 0.15 } = {}) {
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const streak = fbm(a * 5 + seed, y * 0.9 + seed * 3, 4), patch = fbm(x * 2.1 + seed, y * 2.3 + z * 2.1, 3);
    const rust = sstep(0.44, 0.62, streak * 0.6 + patch * 0.4) * grime, wet = sstep(line + 0.3, line - 0.05, y);
    let r = 1 - 0.45 * rust, g = 1 - 0.72 * rust, b = 1 - 0.8 * rust;
    r *= 1 - 0.62 * wet; g *= 1 - 0.5 * wet; b *= 1 - 0.52 * wet;
    const k = 0.86 + 0.28 * patch;
    col.set([r * k, g * k, b * k], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
// İki nokta arasında ince boru.
function strut(a, b, r = 0.04) {
  const d = new THREE.Vector3().subVectors(b, a), g = new THREE.CylinderGeometry(r, r, d.length(), 10, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

// ── Seyir şamandırası: yüzer gövde, kafes kule, radar yansıtıcı, güneş paneli, fener. y = 0 su hattıdır. ──
function buildBuoy() {
  const root = new THREE.Group();
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: 0.15, vertexColors: true, ...o });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const red = mergeGeometries([
    new THREE.CylinderGeometry(1.15, 1.06, 1.15, 72, 14).translate(0, 0.02, 0),
    new THREE.CylinderGeometry(0.42, 1.15, 0.3, 72, 3).translate(0, 0.745, 0),
    new THREE.CylinderGeometry(0.42, 0.42, 0.1, 40, 1).translate(0, 0.94, 0),
  ]);
  root.add(new THREE.Mesh(weather(red, 3, { grime: 0.5 }), std('#c2251b')));
  root.add(new THREE.Mesh(weather(new THREE.CylinderGeometry(1.157, 1.154, 0.17, 72, 2).translate(0, 0.33, 0), 9, { grime: 0.6, line: -1 }), std('#e9e4d8')));
  const dark = mergeGeometries([
    new THREE.TorusGeometry(1.17, 0.085, 12, 72).rotateX(Math.PI / 2).translate(0, 0.56, 0),
    new THREE.CylinderGeometry(0.6, 0.46, 1.7, 40, 6).translate(0, -1.4, 0),
  ]);
  root.add(new THREE.Mesh(weather(dark, 5, { grime: 0.2, line: -9 }), std('#23272b', { roughness: 0.8, metalness: 0 })));
  // Kafes kule: dört bacak, iki çember, çapraz bağlar.
  const R = (y) => lerp(0.74, 0.2, (y - 0.85) / 2.25), legs = [], Y0 = 0.85, Y1 = 3.1;
  const at = (i, y) => { const a = Math.PI / 4 + (i * Math.PI) / 2; return V(Math.cos(a) * R(y), y, Math.sin(a) * R(y)); };
  for (let i = 0; i < 4; i++) {
    legs.push(strut(at(i, Y0), at(i, Y1), 0.042));
    for (const [ya, yb] of [[Y0, 1.65], [1.65, 2.4]]) legs.push(strut(at(i, ya), at(i + 1, yb), 0.022), strut(at(i + 1, ya), at(i, yb), 0.022));
    for (const y of [1.65, 2.4]) legs.push(strut(at(i, y), at(i + 1, y), 0.028));
  }
  legs.push(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 32).translate(0, Y1, 0), new THREE.CylinderGeometry(0.13, 0.15, 0.14, 20).translate(0, Y1 + 0.09, 0), new THREE.ConeGeometry(0.15, 0.12, 20).translate(0, Y1 + 0.44, 0));
  // Radar yansıtıcı: birbirine dik üç levha.
  for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, 0, Math.PI / 2]]) legs.push(new THREE.BoxGeometry(0.42, 0.012, 0.42).rotateY(Math.PI / 4).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))).translate(0, 2.72, 0));
  root.add(new THREE.Mesh(weather(mergeGeometries(legs.map((g) => g.toNonIndexed())), 14, { grime: 0.45, line: -9 }), std('#b9bcb6', { roughness: 0.42, metalness: 0.75 })));
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.025, 0.4), new THREE.MeshStandardMaterial({ color: '#0c1830', roughness: 0.12, metalness: 0.6 }));
  panel.position.set(0, 1.95, 0.52); panel.rotation.x = 0.95; root.add(panel);
  // Fener: cam mercek ve çevresindeki ışık halesi.
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.22, 24), new THREE.MeshStandardMaterial({ color: '#40100c', emissive: '#ff2a12', emissiveIntensity: 0, roughness: 0.2 }));
  lens.position.y = Y1 + 0.27; root.add(lens);
  const S = 64, data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const d = Math.hypot(i - S / 2 + 0.5, j - S / 2 + 0.5) / (S / 2), v = Math.pow(Math.max(0, 1 - d), 2.6); data.set([255, 255, 255, Math.round(255 * v)], (j * S + i) * 4); }
  const tex = new THREE.DataTexture(data, S, S); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#ff3a1c', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  glow.position.copy(lens.position); root.add(glow);
  const lamp = new THREE.PointLight('#ff3a1c', 0, 9, 2); lamp.position.copy(lens.position); root.add(lamp);
  return { root, flash(k) { lens.material.emissiveIntensity = 0.15 + 26 * k; glow.scale.setScalar(0.3 + 1.9 * k); glow.material.opacity = 0.1 + 0.9 * k; lamp.intensity = 14 * k; } };
}

// ── Yelkenli: tekne gövdesi kesitlerden örülür, yelkenler hafif karınlı üçgenlerdir. Pruva +z yönünde. ──
function buildBoat() {
  const root = new THREE.Group(), heel = new THREE.Group(); root.add(heel);
  const L = 9.4, NU = 30, NV = 9, pos = [], idx = [], row = 2 * NV + 1;
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, B = 1.45 * (0.7 + 0.3 * sstep(0, 0.42, u)) * (1 - Math.pow(sstep(0.4, 1, u), 1.7)) + 0.02;
    const deck = 0.78 + 0.5 * (u - 0.42) * (u - 0.42) * 2, depth = 0.55 * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.05)));
    for (let j = -NV; j <= NV; j++) { const a = (Math.abs(j) / NV) * Math.PI / 2; pos.push(Math.sign(j) * B * Math.pow(Math.sin(a), 0.75), deck - (deck + depth) * Math.pow(Math.cos(a), 1.3), (u - 0.5) * L); }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < row - 1; j++) { const p = i * row + j, q = p + row; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    const p = i * row, q = p + row; idx.push(p, p + row - 1, q, q, p + row - 1, q + row - 1);                 // güverte
  }
  for (let j = 1; j < row - 1; j++) idx.push(0, j, j + 1);                                                    // kıç aynası
  const hullGeo = new THREE.BufferGeometry(); hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hullGeo.setIndex(idx);
  const hull = hullGeo.toNonIndexed(); hull.computeVertexNormals();
  const hp = hull.attributes.position, hc = new Float32Array(hp.count * 3);
  for (let i = 0; i < hp.count; i++) { const y = hp.getY(i), c = y < 0.08 ? [0.16, 0.05, 0.04] : y > 0.62 && y < 0.7 ? [0.1, 0.16, 0.3] : [0.86, 0.85, 0.8]; hc.set(c, i * 3); }
  hull.setAttribute('color', new THREE.BufferAttribute(hc, 3));
  heel.add(new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide })));
  const wood = new THREE.MeshStandardMaterial({ color: '#d8d2c2', roughness: 0.5 }), metal = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.3, metalness: 0.85 });
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 3, 1, 1, 1).translate(0, 1.0, -0.2), wood); heel.add(cabin);
  const MZ = 0.9, TOP = 12.2, BOOM = 1.95, CLEW = MZ - 4.1;
  heel.add(new THREE.Mesh(mergeGeometries([strut(new THREE.Vector3(0, 0.7, MZ), new THREE.Vector3(0, TOP, MZ), 0.07), strut(new THREE.Vector3(0.25, BOOM, MZ), new THREE.Vector3(0.75, BOOM, CLEW), 0.05)]), metal));
  // Yelken: üç köşe arasında ızgara; ortası rüzgâr altına doğru karın verir.
  const sail = (A, B, C, belly) => {
    const n = 14, p = [], ix = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const s = i / n, t = (j / n) * (1 - s), v = new THREE.Vector3().copy(A).multiplyScalar(1 - s - t).addScaledVector(B, s).addScaledVector(C, t);
      v.x += belly * Math.sin(Math.PI * Math.min(1, (j / n))) * Math.sin(Math.PI * (0.15 + 0.7 * s)) * (1 - s);
      p.push(v.x, v.y, v.z);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  };
  const cloth = new THREE.MeshStandardMaterial({ color: '#f2ecdf', roughness: 0.85, side: THREE.DoubleSide, emissive: '#ffb27a', emissiveIntensity: 0 });
  heel.add(new THREE.Mesh(sail(new THREE.Vector3(0.05, BOOM + 0.1, MZ - 0.1), new THREE.Vector3(0, TOP - 0.2, MZ - 0.1), new THREE.Vector3(0.75, BOOM + 0.1, CLEW), 0.55), cloth));
  heel.add(new THREE.Mesh(sail(new THREE.Vector3(0, 1.0, L / 2 - 0.25), new THREE.Vector3(0, TOP * 0.86, MZ + 0.12), new THREE.Vector3(0.95, 1.5, MZ - 0.9), 0.6), cloth));
  heel.rotation.z = -0.16;                                                                                    // rüzgâr altına yatış
  return { root, heel, cloth };
}

export default defineComposition({
  id: 'open-water', width: 1920, height: 1080, fps: FPS, bpm: 66, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx, { seed: 11, reverb: 0.5 });
    autoScore(band, { style: 'gentle', bpm: 66, duration: SECONDS, level: 0.45 });
    // Deniz: süzülmüş gürültü, ölü dalganın ritmiyle kabarıp çekilir.
    const rng = mulberry32(5), buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, b = 0; i < d.length; i++) { b = 0.985 * b + 0.015 * (rng() * 2 - 1); d[i] = b * 9 * Math.min(1, i / 2000, (d.length - i) / 2000); }
    const layer = (type, freq, q, level, period, phase) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0);
      for (let t = 0; t <= SECONDS; t += 0.25) g.gain.linearRampToValueAtTime(level * (0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase), 1.6)) * Math.min(1, t / 1.5, (SECONDS - t) / 1.2 + 0.001), t + 0.001);
      src.connect(f).connect(g).connect(band.buses.sfx); g.connect(band.buses.reverb); src.start(0, phase % 3);
    };
    layer('bandpass', 380, 0.35, 0.4, 6.4, 0.4); layer('bandpass', 1500, 0.5, 0.24, 4.1, 2.2); layer('highpass', 3800, 0.3, 0.14, 2.9, 4.0);
    // Şamandıranın çanı: fener her yandığında uzaktan, yakın çekimde daha net.
    for (let t = 1.0; t < SECONDS - 1; t += FLASH) band.bell(t, 81, t > CUT1 && t < CUT2 ? 0.75 : 0.3);
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.75, threshold: 1.0 } });
    stage.bloomPass.highPassUniforms.smoothWidth.value = 2.5; // güneşin çevresindeki parlama eşikte kesilmesin: kenarlı bir halka görünür
    renderer.toneMappingExposure = 0.45;

    const ocean = createOcean({ renderer, seed: 12, wind: 28, height: 1.0, choppiness: 0.72, foam: 0.6, clouds: 0.36, cloudTime: CT }), scene = ocean.scene;
    const camera = new THREE.PerspectiveCamera(38, aspect, 0.3, 40000);
    const buoy = buildBuoy(), boat = buildBoat();
    scene.add(buoy.root, boat.root);

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('OPEN WATER', { font: '900 200px Inter', size: 0.15, letterSpacing: 0.32, ...hud }));
    const sub = overlay.add(textPlane('every wave computed from the frame number', { font: '700 80px Inter', size: 0.05, letterSpacing: 0.18, ...hud }));
    title.position.set(0.5, -0.3, 0); sub.position.set(0.5, -0.46, 0);

    const P = new THREE.Vector3(), T = new THREE.Vector3(), n = new THREE.Vector3();

    stage.add({
      scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS;
        // ── Yüzenler ──
        ocean.ride(buoy.root, 0, 0, t, { size: 1.6, tilt: 0.5, draft: 0.3 });
        buoy.root.rotateY(0.25 * Math.sin(t * 0.31) + 0.4); buoy.root.rotateZ(0.035 * Math.sin(t * 1.9 + 1));
        const ph = (t + 0.6 * FLASH) % FLASH;                                    // kısa, yumuşak kenarlı çakış
        buoy.flash(smoothstep(0, 0.06, ph) * (1 - smoothstep(0.22, 0.5, ph)));
        const bx = -58 + 3.1 * t, bz = -128 + 0.55 * t, yaw = Math.atan2(3.1, 0.55);
        ocean.ride(boat.root, bx, bz, t, { size: 9, tilt: 0.8, yaw, draft: 0.05 });
        boat.heel.rotation.z = -0.16 + 0.03 * Math.sin(t * 0.9);
        boat.cloth.emissiveIntensity = 0.22;                                     // arkadan güneş alan yelken ışığı geçirir
        const wake = (k) => [bx - Math.sin(yaw) * k, bz - Math.cos(yaw) * k];

        // ── Kamera: üç çekim, sert kesmelerle ──
        let fov = 38, roll = 0;
        if (t < CUT1) {
          // 1 · Suyun hemen üstünden, güneşe doğru sıyırma.
          P.set(16 - 0.9 * t, 0, 262 - 7.2 * t);
          const s = ocean.sample(P.x, P.z, t, { size: 16, target: n });
          P.y = s.y + 1.3; T.set(P.x + 16, P.y - 4.3, P.z - 60); roll = -n.x * 0.3 + 0.012 * Math.sin(t * 0.8);
        } else if (t < CUT2) {
          // 2 · Uzun odakla şamandıra: dalgayla kalkıp iniyor, fener çakıyor.
          const u = (t - CUT1) / (CUT2 - CUT1), a = lerp(1.25, 0.98, u), r = TELE;
          P.set(Math.sin(a) * r, 0, Math.cos(a) * r);
          P.y = ocean.heightAt(P.x, P.z, t, { size: 40 }) * 0.7 + 1.7;
          T.set(0.2, ocean.heightAt(0, 0, t, { size: 30 }) * 0.85 + 1.5, 0); fov = 19; roll = 0.01 * Math.sin(t * 0.7);
        } else {
          // 3 · Geri çekilip yükselme: şamandıranın ardında açık deniz ve yelkenli.
          const u = (t - CUT2) / (SECONDS - CUT2), e = fade(u) * 0.75 + u * 0.25;
          P.set(lerp(5, 9, e), lerp(2.4, 8.5, e), lerp(11, 36, e));
          P.y += ocean.heightAt(P.x, P.z, t, { size: 30 }) * (1 - e);
          T.set(lerp(0, -5, e), lerp(1.6, -1, e), lerp(0, -50, e)); fov = 36; roll = 0.008 * Math.sin(t * 0.6);
        }
        camera.fov = fov; camera.updateProjectionMatrix();
        camera.position.copy(P); camera.lookAt(T); camera.rotateZ(roll);
        ocean.update(t, camera, { sun: [1.8 + 0.22 * t, 186], foam: [[buoy.root.position.x, buoy.root.position.z, 2.0, 0.9], [...wake(-1), 3.2, 0.8], [...wake(5), 3.6, 0.9], [...wake(10), 3, 0.6]] });
      },
    }, { from: 0, duration: FPS * SECONDS });

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(14, 40, f) * (1 - smoothstep(100, 128, f));
        sub.material.opacity = smoothstep(32, 58, f) * (1 - smoothstep(100, 128, f)) * 0.85;
        stage.fx.aberration = 0.0006; stage.fx.vignette = 0.5; stage.fx.grain = 0.012; stage.fx.bloom = 0.2;
        stage.fx.fade = Math.min(1, f / 24) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.fx.dof = f >= CUT1 * FPS && f < CUT2 * FPS ? { focus: TELE, range: 34, max: 7 } : null;   // yalnızca uzun odaklı çekimde
        stage.render(ctx);
      },
    };
  },
});
