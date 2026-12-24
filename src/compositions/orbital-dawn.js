// ORBITAL DAWN — alçak yörüngeden bir gün doğumu: gece yüzünde şehir ışıkları ve kutup ışıkları, ufukta ince mavi-turuncu bir yay olarak
// yanan atmosfer, güneşin parlaması, alacakaranlık çizgisinin üstünde okyanusa gölge düşüren bulutlar, sonra geri çekilip bütün gezegen
// ve önünden geçen ay. Hiçbir dış dosya yok; her şey kare numarasından türetilir. Parçalar vithree/kit içindeki planet.js'tedir.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, createPlanet, fade } from 'vithree/kit';

const FPS = 30, SECONDS = 16;
const CUT1 = 6.0, CUT2 = 10.6;                 // çekim sınırları (saniye): gece ve gün doğumu → alacakaranlık üstünde süzülüş → bütün gezegen
const RAD = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Güneş ve yörünge düzlemi. S: güneşe doğru; E: yörünge düzleminde S'ye dik; N: düzlemin normali.
const S = V(1, 0.1, 0.32).normalize(), N = V(-0.18, 1, 0.25).projectOnPlane(S).normalize(), E = new THREE.Vector3().crossVectors(N, S).normalize();
const SPIN = 57, SIDE2 = 0.5;
const ALT = 0.064;                             // yörünge yüksekliği (gezegen yarıçapı): yaklaşık 410 km
// Yörüngedeki konum: a, güneş yönünden ölçülen açı (90°'nin üstü gece yüzü). side: düzlemden yana kayma.
const orbit = (a, alt = ALT, side = 0) => S.clone().multiplyScalar(Math.cos(a * RAD)).addScaledVector(E, Math.sin(a * RAD)).addScaledVector(N, side).normalize().multiplyScalar(1 + alt);
const ahead = (a) => S.clone().multiplyScalar(Math.sin(a * RAD)).addScaledVector(E, -Math.cos(a * RAD));   // a azalırken gidilen yön

// Gezegenin ekseni: kuzey kutbu gece yüzünde, uçuş yönünün ilerisinde, biraz yanda; kutup ışığı ovali ufku keser.
const AXIS = orbit(73, 0).multiplyScalar(Math.cos(16 * RAD)).addScaledVector(N, Math.sin(16 * RAD)).normalize();

// Kameranın t anındaki yeri: saf işlev (pozlama geçmiş anları da buradan ölçer).
function place(camera, t) {
  let fov, roll = 0;
  const P = camera.position, up = new THREE.Vector3(), look = new THREE.Vector3();
  if (t < CUT1) {
    // 1 · Gece yüzü: ufka doğru uçuş. Güneş tam karşıdan doğar.
    const a = lerp(118, 107.6, t / CUT1), f = ahead(a);
    P.copy(orbit(a)); up.copy(P).normalize();
    look.copy(f).applyAxisAngle(N, -1 * 26 * RAD).applyAxisAngle(up, 7 * RAD); fov = 52; roll = 0.02 * Math.sin(t * 0.5);
  } else if (t < CUT2) {
    // 2 · Alacakaranlık çizgisinin gündüz yanı: alçak güneş, uzun bulut gölgeleri, okyanusta pırıltı yolu.
    const u = (t - CUT1) / (CUT2 - CUT1), a = lerp(77, 71, u);
    P.copy(orbit(a, ALT, SIDE2)); up.copy(P).normalize();
    // Bakış güneşin azimutuna döner (biraz yanından): pırıltı yolu kadrajın içinde kalır.
    const fwd = S.clone().addScaledVector(up, -S.dot(up)).normalize(), right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    look.copy(fwd).applyAxisAngle(right, -lerp(30, 27, u) * RAD).applyAxisAngle(up, lerp(-13, -8, u) * RAD); fov = 44; roll = -0.03 + 0.01 * Math.sin(t * 0.6);
  } else {
    // 3 · Geri çekiliş: bütün gezegen, önünden ay geçer.
    const u = (t - CUT2) / (SECONDS - CUT2), e = 1 - Math.pow(1 - u, 2.2), dist = lerp(2.6, 7.6, e);
    const dir = S.clone().multiplyScalar(Math.cos(52 * RAD)).addScaledVector(E, -Math.sin(52 * RAD) * 0.92).addScaledVector(N, 0.26).normalize();
    P.copy(dir).multiplyScalar(dist); up.copy(N);
    look.copy(P).negate().normalize().addScaledVector(new THREE.Vector3().crossVectors(N, dir).normalize(), 0.155).addScaledVector(N, -0.012); fov = 25;
  }
  camera.fov = fov; camera.up.copy(up); camera.updateProjectionMatrix();
  camera.lookAt(look.add(P)); camera.rotateZ(roll); camera.updateMatrixWorld();
  return camera;
}
// Ayın geçişi: son çekimde kamera ile gezegenin arasından, kadrajı soldan sağa keser.
function moonAt(t) {
  const u = (t - CUT2) / (SECONDS - CUT2);
  const dir = S.clone().multiplyScalar(Math.cos(52 * RAD)).addScaledVector(E, -Math.sin(52 * RAD) * 0.92).addScaledVector(N, 0.26).normalize();
  const right = new THREE.Vector3().crossVectors(N, dir).normalize();
  return dir.multiplyScalar(2.5).addScaledVector(right, lerp(-1.15, 0.62, u)).addScaledVector(N, lerp(0.34, 0.2, u)).toArray();
}

export default defineComposition({
  id: 'orbital-dawn', width: 1920, height: 1080, fps: FPS, bpm: 60, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx, { seed: 17, reverb: 0.75 });
    band.buses.music.gain.value = 0.9;
    // Derin, geniş bir uğultu: iki alçak sinüs ve yavaşça açılan bir akor; gün doğumunda majöre döner.
    const drone = (f, level, t0, t1, wob) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const l = ctx.createOscillator(); l.frequency.value = wob; const lg = ctx.createGain(); lg.gain.value = f * 0.004; l.connect(lg).connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, t0 + 2.2); g.gain.setValueAtTime(level, t1 - 2); g.gain.linearRampToValueAtTime(0.0001, t1);
      o.connect(g).connect(band.buses.music); g.connect(band.buses.reverb); o.start(t0); l.start(t0); o.stop(t1 + 0.1); l.stop(t1 + 0.1);
    };
    drone(36.71, 0.34, 0, SECONDS, 0.11); drone(55.0, 0.2, 0, SECONDS, 0.07); drone(73.42, 0.1, 0.5, SECONDS, 0.13); drone(110.0, 0.045, CUT1 - 2, SECONDS, 0.05);
    band.pad(0.3, [38, 45, 53], CUT1 - 1.2, 0.03, 520);
    band.pad(CUT1 - 2.6, [50, 57, 64, 69], 2.4, 0.03, 1500);
    band.pad(CUT1 - 0.2, [38, 50, 57, 62, 66], CUT2 - CUT1, 0.05, 2100);
    band.pad(CUT2 - 0.2, [38, 50, 57, 62, 66, 69], SECONDS - CUT2 - 0.8, 0.055, 2600);
    // Gün doğumuna doğru yükselen hava: süzülmüş gürültü, kesimde açılıp söner.
    const rng = mulberry32(23), buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, b = 0; i < d.length; i++) { b = 0.98 * b + 0.02 * (rng() * 2 - 1); d[i] = b * 7 * Math.min(1, i / 2000, (d.length - i) / 2000); }
    const air = (type, f0, f1, level, t0, tp, t1) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = 0.5; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, tp);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, tp); g.gain.linearRampToValueAtTime(0.0001, t1);
      src.connect(f).connect(g).connect(band.buses.sfx); g.connect(band.buses.reverb); src.start(t0); src.stop(t1 + 0.1);
    };
    air('lowpass', 120, 260, 0.22, 0, 3, SECONDS); air('bandpass', 300, 2600, 0.16, CUT1 - 3.4, CUT1 - 0.9, CUT1 + 1.6); air('highpass', 5000, 7000, 0.02, CUT1 - 2, CUT1 - 0.7, CUT1 + 2.5);
    // Işık: gün doğumunda ve başlıkta çanlar.
    [[CUT1 - 1.75, 74, 0.5], [CUT1 - 1.5, 81, 0.42], [CUT1 - 1.2, 86, 0.36], [CUT1 - 0.8, 78, 0.3], [CUT1 + 0.1, 62, 0.5], [CUT1 + 0.1, 74, 0.4], [CUT1 + 1.6, 81, 0.25], [CUT1 + 3.0, 78, 0.22],
      [CUT2, 50, 0.6], [CUT2, 62, 0.5], [CUT2 + 0.25, 69, 0.4], [CUT2 + 0.5, 74, 0.36], [CUT2 + 0.75, 78, 0.3], [CUT2 + 2.4, 81, 0.22], [CUT2 + 3.4, 86, 0.16]].forEach(([t, m, v]) => band.bell(t, m, v));
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.8, threshold: 1.0 } });
    renderer.toneMappingExposure = 1;

    const planet = createPlanet({
      renderer, width, height, seed: 7, sun: S.toArray(), axis: AXIS.toArray(), spin: SPIN, day: 600,
      moons: [{ radius: 0.2, seed: 5 }],
    });
    const scene = planet.scene, camera = new THREE.PerspectiveCamera(40, aspect, 0.01, 100), probe = camera.clone();

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('ORBITAL DAWN', { font: '900 200px Inter', size: 0.11, letterSpacing: 0.34, ...hud }));
    const sub = overlay.add(textPlane('every cloud computed from the frame number', { font: '700 80px Inter', size: 0.038, letterSpacing: 0.18, ...hud }));
    title.position.set(0.95, 0.04, 0); sub.position.set(0.95, -0.09, 0);

    // Pozlama: ölçüm geriye doğru bir saniyenin ortalamasıdır (çekimin başını aşmadan); göz gibi gecikerek uyum sağlar.
    const exposureAt = (t) => {
      const t0 = t < CUT1 ? 0 : t < CUT2 ? CUT1 : CUT2; let s = 0, w = 0;
      for (let k = 0; k < 8; k++) { const tk = Math.max(t0, t - k * 0.13), wk = 1 - k / 9; s += Math.log(planet.exposure(place(probe, tk), { max: 15, min: 0.8 })) * wk; w += wk; }
      return Math.exp(s / w);
    };

    stage.add({
      scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS;
        const exposure = exposureAt(t);
        place(camera, t);
        planet.update(t, camera, { exposure, moons: [t < CUT2 ? [0, 0, -60] : moonAt(t)], auroraTime: t * 1.6 });
      },
    }, { from: 0, duration: FPS * SECONDS });

    return {
      render(ctx) {
        const f = ctx.frame, T0 = CUT2 * FPS + 54;
        title.material.opacity = smoothstep(T0, T0 + 36, f) * (1 - smoothstep(FPS * SECONDS - 34, FPS * SECONDS - 12, f));
        sub.material.opacity = smoothstep(T0 + 22, T0 + 54, f) * (1 - smoothstep(FPS * SECONDS - 34, FPS * SECONDS - 12, f)) * 0.85;
        stage.fx.aberration = 0.0005; stage.fx.vignette = 0.45; stage.fx.grain = 0.012; stage.fx.bloom = 0.3;
        stage.fx.fade = Math.min(1, f / 30) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
      dispose() { planet.dispose(); },
    };
  },
});
