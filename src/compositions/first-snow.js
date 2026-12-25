// FIRST SNOW — aynı ormanın geç sonbahardan derin kışa geçişi: dökülen yapraklar, ilk taneler, dallarda ve yerde biriken karın hızlandırılmış
// çekimi, mavi gölgeli sessiz bir şafak ve buz tutan derenin üstünde kapanış. Hiçbir dış dosya yok; her şey kare numarasından türetilir.
// Mevsim `createForest`'in snow / leaves / autumn … sayılarıdır; düşen yaprak ve kar `createPrecipitation` katmanlarıdır.
import * as THREE from 'three';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, autoScore, createForest, createPrecipitation, forestSeason, fade } from 'vithree/kit';

const FPS = 30, SECONDS = 18;
const CUTS = [4.4, 7.4, 11.6, 14.2];            // yapraklar → ilk taneler → birikme → şafak → kapanış (saniye)
const lerp = (a, b, t) => a + (b - a) * t;
const GLADE = [-18, -31, 42, 125, 232], PATH = [94, 57, 2.2, 9, 232], SIDE = [87.7, 39.7, 2.2, 5.5, 322];

export default defineComposition({
  id: 'first-snow', width: 1920, height: 1080, fps: FPS, bpm: 60, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx, { seed: 12, reverb: 0.7 });
    autoScore(band, { style: 'gentle', bpm: 60, duration: SECONDS, level: 0.34 });
    // Rüzgâr: sonbaharda hışırtılı; kar yağdıkça tizler söner, orman sessizleşir.
    const rng = mulberry32(5), buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, b = 0; i < d.length; i++) { b = 0.985 * b + 0.015 * (rng() * 2 - 1); d[i] = b * 9 * Math.min(1, i / 2000, (d.length - i) / 2000); }
    const layer = (type, freq, q, level, period, phase, hush) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0);
      for (let t = 0; t <= SECONDS; t += 0.25) g.gain.linearRampToValueAtTime(level * lerp(1, hush, smoothstep(CUTS[0], CUTS[2], t)) * (0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase), 1.4)) * Math.min(1, t / 1.2, (SECONDS - t) / 1.4 + 0.001), t + 0.001);
      src.connect(f).connect(g).connect(band.buses.sfx); g.connect(band.buses.reverb); src.start(0, phase % 3);
    };
    layer('lowpass', 260, 0.4, 0.3, 6.7, 0.4, 0.7); layer('bandpass', 1100, 0.6, 0.12, 4.9, 1.6, 0.2); layer('highpass', 4600, 0.3, 0.05, 2.9, 3.7, 0.08);
    // Şafakta uzak bir iki kuş; karların altından çan sesleri.
    const r = mulberry32(44);
    for (const t of [12.3, 13.4, 15.6]) for (let i = 0; i < 3; i++) band.sfx.chirp(t + i * 0.13, 0.8 + 0.2 * r(), 0.11);
    [[CUTS[0] + 0.1, 86], [CUTS[0] + 0.9, 81], [CUTS[0] + 1.6, 88], [CUTS[2] + 0.05, 79], [CUTS[2] + 0.5, 86], [CUTS[3] + 0.1, 74], [CUTS[3] + 0.6, 81], [CUTS[3] + 1.1, 86]].forEach(([t, m]) => band.bell(t, m, 0.32));
    band.pad(CUTS[2] - 0.6, [50, 57, 62, 69], SECONDS - CUTS[2] - 0.2, 0.05, 1000);
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height, stage = new Stage({ renderer, width, height, bloom: { strength: 0.2, radius: 0.75, threshold: 1.0 } });
    const forest = createForest({ renderer, width, height, seed: 4, clouds: 0, season: 'autumn', quality: 'auto', rays: { steps: 40 }, clearings: [GLADE, PATH, SIDE] });
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.25, 40000);
    const wind = [70, 1], falling = createPrecipitation({ kind: 'leaves', forest, seed: 3, wind }), flakes = createPrecipitation({ kind: 'snow', forest, seed: 8, wind });
    forest.scene.add(falling, flakes);
    const ground = (x, z, up) => forest.heightAt(x, z) + up;

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const title = overlay.add(textPlane('FIRST SNOW', { font: '700 160px Inter', size: 0.1, letterSpacing: 0.5, depthTest: false, hud: true }));
    title.position.set(0, 0.79, 0); title.material.color.setScalar(2.2);

    const P = new THREE.Vector3(), T = new THREE.Vector3();
    stage.add({
      scene: forest.scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS;
        let fov = 40, exposure = 0.42, o, leaf = 0, snow = 0, clock = t, dof = null;
        if (t < CUTS[0]) {
          // 1 · Geç sonbahar: orman kenarında ağır bir kayış; son yapraklar alçak güneşin içinden dökülür.
          const u = t / CUTS[0], x = lerp(87.5, 85.6, u), z = lerp(43.6, 41.8, u);
          P.set(x, ground(x, z, 1.5), z); T.set(x - 8, ground(x, z, 5.2), z - 29); fov = 40; dof = { focus: 17, range: 40, max: 4 };
          o = { ...forestSeason('autumn'), leaves: lerp(0.74, 0.5, u), sun: [8.5, 232], fog: { mist: 0.010, base: ground(x, z, 0) }, rays: { gain: 1.3, far: 260 } };
          leaf = 1; exposure = 0.42;
        } else if (t < CUTS[1]) {
          // 2 · İlk taneler: gök kapanır, ışık soluklaşır; yere yakın, eğreltilerin ve taşın üstüne ince bir serpinti düşer.
          const u = (t - CUTS[0]) / (CUTS[1] - CUTS[0]), x = lerp(84.2, 83.8, u), z = lerp(37.8, 37.2, u);
          P.set(x, ground(x, z, 1.05), z); T.set(x - 3.2, ground(x - 3, z - 9, 1.0), z - 9); fov = 34; dof = { focus: 7, range: 14, max: 7 };
          o = { ...forestSeason('autumn', 'winter', 0.25), leaves: 0.3, snow: lerp(0.06, 0.3, fade(u)), sun: [12, 214], sunColor: '#4d5158', sky: { rayleigh: 0.7, mie: 0.012, mieG: 0.6, disc: 0 }, fog: { mist: 0.012, haze: 0.0012, base: ground(x, z, 0), tint: [0.5, 0.52, 0.56] }, rays: { gain: 0.3, far: 85 }, motes: 0 };
          leaf = 0.25; snow = lerp(0.12, 0.7, u); exposure = 0.5;
        } else if (t < CUTS[2]) {
          // 3 · Hızlandırılmış çekim: ilk çekimin yeri, kilitli kamera. Güneş döner, gölgeler yürür, kar dallarda ve yerde yükselir.
          const u = (t - CUTS[1]) / (CUTS[2] - CUTS[1]), e = fade(u) * 0.5 + u * 0.5, x = lerp(86, 85.6, u), z = lerp(42.2, 41.8, u);
          P.set(x, ground(x, z, 1.5), z); T.set(x - 8, ground(x, z, 5.2), z - 29); fov = 40; dof = { focus: 17, range: 40, max: 3 };
          o = { ...forestSeason('autumn', 'winter', e), leaves: 0.42 * (1 - smoothstep(0, 0.55, u)), snow: lerp(0.24, 1, e), sun: [lerp(13, 9, u), lerp(192, 238, u)], sunColor: '#a9a39c', sky: { rayleigh: 1.1, mie: 0.008, mieG: 0.7, disc: 0 }, fog: { mist: 0.012, haze: 0.0012, base: ground(x, z, 0), tint: [0.5, 0.54, 0.6] }, rays: { gain: 0.5, far: 85 }, motes: 0 };
          snow = 1 - smoothstep(0.8, 1, u); clock = CUTS[1] + (t - CUTS[1]) * 2.6; exposure = lerp(0.44, 0.33, e);
        } else if (t < CUTS[3]) {
          // 4 · Şafak: yağış dinmiş. Alçak güneş, uzun mavi gölgeler, ağaçların arasında nefes gibi bir sis.
          const u = (t - CUTS[2]) / (CUTS[3] - CUTS[2]), x = lerp(98.5, 96, u), z = lerp(60.6, 58.6, u);
          P.set(x, ground(x, z, 1.35), z); T.set(x - 22, ground(x - 22, z - 19, 3.2), z - 19); fov = 40; dof = { focus: 14, range: 36, max: 4 };
          o = { ...forestSeason('winter'), sun: [8.5, 231], fog: { mist: 0.012, falloff: 0.09, base: ground(x, z, 0), patchy: 0.5, tint: [0.42, 0.48, 0.6] }, rays: { gain: 1, far: 260 } };
          snow = 0.04; exposure = 0.36;
        } else {
          // 5 · Kapanış: vadinin üstünde, buz tutan dere ve beyaz orman.
          const u = (t - CUTS[3]) / (SECONDS - CUTS[3]), e = fade(u) * 0.6 + u * 0.4;
          P.set(lerp(20, 26, e), lerp(16, 34, e), lerp(24, 36, e)); T.set(lerp(0, 6, e), lerp(9, 12, e), lerp(-60, -120, e)); fov = 46;
          o = { ...forestSeason('winter'), sun: [7, 236], sky: { rayleigh: 2.2, mie: 0.003, mieG: 0.9, disc: 0.4 }, shadow: { span: 420, reach: 700 }, fog: { mist: 0.006, falloff: 0.07, base: 1, patchy: 0.6, tint: [0.42, 0.48, 0.58] }, rays: { gain: 0.3, far: 190 }, motes: 0 };
          exposure = 0.46;
        }
        renderer.toneMappingExposure = exposure; stage.fx.dof = dof;
        camera.fov = fov; camera.updateProjectionMatrix(); camera.position.copy(P); camera.lookAt(T); camera.rotateZ(0.006 * Math.sin(t * 0.7));
        forest.update(t, camera, { ...o, wind });
        falling.update(t, camera, { amount: leaf }); flakes.update(clock, camera, { amount: snow, focus: dof?.focus ?? 30 });
      },
    }, { from: 0, duration: FPS * SECONDS });

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(448, 480, f) * (1 - smoothstep(516, 534, f)) * 0.92;
        stage.fx.aberration = 0.0002; stage.fx.vignette = 0.45; stage.fx.grain = 0.012; stage.fx.bloom = 0.16;
        stage.fx.fade = Math.min(1, f / 20) * clamp((FPS * SECONDS - 2 - f) / 24);
        stage.render(ctx);
      },
    };
  },
});
