// DEEP FOREST — şafakta bir orman: on binlerce örneklenmiş ağaç, eğrelti ve ot, ağaçların arasından süzülen ışık huzmeleri,
// vadide sis, sırtın ardından doğan güneşin vadiye uzanan ışık demetleri, polen ve bir kuş sürüsü. Hiçbir dış dosya yok; her şey kare numarasından türetilir. Parçalar vithree/kit içindeki forest.js'tedir.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, autoScore, createForest, createFlock, fade } from 'vithree/kit';

const FPS = 30, SECONDS = 18;
const CUT1 = 5.4, CUT2 = 10.4;                 // çekim sınırları (saniye): eğreltiler → huzme → yükseliş
const SUN_AZ = 232;                            // güneşin azimutu: vadi eksenine yandan vurur
const SUN_AIR = [8.5, 201];                    // havadan çekimde güneş: sol sırtın hemen üstünde, kadrajın içinde
const GLADE = [-18, -31, 42, 125, SUN_AZ];     // güneşin ormana girdiği açıklık: [x, z, rx, rz, açı]
const lerp = (a, b, t) => a + (b - a) * t;

export default defineComposition({
  id: 'deep-forest', width: 1920, height: 1080, fps: FPS, bpm: 60, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx, { seed: 21, reverb: 0.55 });
    autoScore(band, { style: 'gentle', bpm: 60, duration: SECONDS, level: 0.32 });
    // Rüzgâr: süzülmüş gürültü katmanları, yaprakların hışırtısı yükselişte açılır.
    const rng = mulberry32(8), buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, b = 0; i < d.length; i++) { b = 0.985 * b + 0.015 * (rng() * 2 - 1); d[i] = b * 9 * Math.min(1, i / 2000, (d.length - i) / 2000); }
    const layer = (type, freq, q, level, period, phase, open = 0) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, 0);
      for (let t = 0; t <= SECONDS; t += 0.25) g.gain.linearRampToValueAtTime(level * (1 + open * smoothstep(CUT2 - 0.5, CUT2 + 3, t)) * (0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin((t / period) * Math.PI * 2 + phase), 1.4)) * Math.min(1, t / 1.5, (SECONDS - t) / 1.2 + 0.001), t + 0.001);
      src.connect(f).connect(g).connect(band.buses.sfx); g.connect(band.buses.reverb); src.start(0, phase % 3);
    };
    layer('lowpass', 300, 0.4, 0.3, 7.3, 0.6, 0.8); layer('bandpass', 900, 0.6, 0.12, 5.1, 2.0, 1.2); layer('highpass', 4200, 0.3, 0.035, 3.3, 4.1, 0.6);
    // Kuş sesleri: tohumlu kısa cümleler; ormanın içinde yakın, yükselişte seyrek ve uzak.
    const r = mulberry32(31);
    for (let t = 0.9; t < SECONDS - 1.6;) {
      const n = 2 + Math.floor(r() * 4), base = 0.8 + 0.55 * r(), vel = (t < CUT2 ? 0.34 : 0.2) * (0.6 + 0.4 * r()), step = 0.09 + 0.07 * r();
      for (let i = 0; i < n; i++) band.sfx.chirp(t + i * step, base * [1, 1.12, 0.9, 1.25, 1.06][Math.floor(r() * 5)], vel * (1 - 0.1 * i));
      t += 0.8 + 1.7 * r();
    }
    band.pad(CUT2 - 0.4, [50, 57, 62, 66], SECONDS - CUT2 - 0.6, 0.05, 1200);
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.75, threshold: 1.0 } });
    renderer.toneMappingExposure = 0.5;

    const forest = createForest({ renderer, width, height, seed: 4, clouds: 0.55, rays: { steps: 80 }, clearings: [GLADE, [94, 57, 2.2, 9, SUN_AZ], [87.7, 39.7, 2.2, 5.5, SUN_AZ + 90]] }), scene = forest.scene;
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.25, 40000);
    // Kuşlar: ağaçların arasından havalanır, kamerayla birlikte yükselip derenin üstünden çapraz geçer.
    const birds = createFlock({ count: 22, seed: 9, from: [95.2, 14.5, -35], velocity: [-8, 9.5, -20], spread: [34, 7, 24], size: 3.4, color: '#efe4d2', start: CUT2, fog: forest.uniforms });
    scene.add(birds);
    const ground = (x, z, up) => forest.heightAt(x, z) + up;

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('DEEP FOREST', { font: '900 200px Inter', size: 0.16, letterSpacing: 0.32, ...hud }));
    const sub = overlay.add(textPlane('every tree computed from the frame number', { font: '700 80px Inter', size: 0.05, letterSpacing: 0.18, ...hud }));
    title.position.set(0, -0.36, 0); sub.position.set(0, -0.52, 0);

    const P = new THREE.Vector3(), T = new THREE.Vector3();

    stage.add({
      scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS;
        let fov = 40, roll = 0, opts;
        if (t < CUT1) {
          // 1 · Eğreltilerin arasından, yer hizasında güneşe doğru.
          const u = t / CUT1, x = lerp(99, 89.5, u), z = lerp(61, 53.5, u);
          P.set(x, ground(x, z, lerp(0.42, 0.62, u)), z); T.set(x - 22, ground(x - 22, z - 19, 3.4), z - 19); roll = 0.012 * Math.sin(t * 0.9);
          renderer.toneMappingExposure = 0.5; fov = 38; stage.fx.dof = { focus: 8, range: 30, max: 5 };
          opts = { sun: [7, SUN_AZ], shadow: { span: 170 }, fog: { mist: 0.011, falloff: 0.04, base: ground(x, z, 0) }, rays: { far: 260, gain: 1.5 } };
        } else if (t < CUT2) {
          // 2 · Gövdelerin arasında yana kayış: huzmeler kadrajı çapraz keser, polen ışığın içinde parlar.
          const u = (t - CUT1) / (CUT2 - CUT1), x = lerp(86, 89.5, u), z = lerp(42, 37.5, u);
          P.set(x, ground(x, z, 1.55), z); T.set(x - 8, ground(x, z, 4.6), z - 29); roll = 0.008 * Math.sin(t * 0.7);
          renderer.toneMappingExposure = 0.5; fov = 30; stage.fx.dof = { focus: 14, range: 40, max: 4 };
          opts = { sun: [7, SUN_AZ], shadow: { span: 170 }, fog: { mist: 0.013, falloff: 0.04, base: ground(x, z, 0) }, rays: { far: 260, gain: 1.8 } };
        } else {
          // 3 · Taçların üstüne yükseliş: güneş sol sırtın ardından çıkar, ışık demetleri vadiyi çapraz keser, dere kıvrımlarında sis parlar;
          //     beyaz kuşlar koyu ormanın önünden geçer. Güneş kadrajda olduğu için diski kısılır (parlama görüntüyü yıkamasın).
          const u = (t - CUT2) / (SECONDS - CUT2), e = fade(u) * 0.7 + u * 0.3;
          P.set(lerp(48, 80, e), ground(48, 18, 12) * (1 - e) + 118 * e, lerp(18, 34, e)); T.set(lerp(14, 30, e), lerp(16, 60, e), lerp(-110, -420, e)); roll = 0.01 * Math.sin(t * 0.5);
          renderer.toneMappingExposure = 0.4; fov = 42; stage.fx.dof = null;
          opts = {
            sun: SUN_AIR, sunColor: '#ffb27a', sky: { rayleigh: 2.6, mie: 0.002, mieG: 0.94, disc: 0.08 }, motes: 0,
            shadow: { span: 2800, focus: [40, 10, -900], reach: 2600 },                                  // gölge haritası huzmelerin yürüdüğü bütün vadiyi kaplar
            fog: { haze: 0.00008, mist: 0.011, falloff: 0.1, base: 3, veil: 0.00013, veilFalloff: 0.012, veilBase: 0, patchy: 0.7, tint: [0.24, 0.29, 0.38], max: 0.8 },
            rays: { far: 2800, gain: 4.6, forward: 0.6, haze: 0.3, shafts: 0.95, shaftWidth: 110, shaftCover: 0.3 },
          };
        }
        camera.fov = fov; camera.updateProjectionMatrix();
        camera.position.copy(P); camera.lookAt(T); camera.rotateZ(roll);
        birds.update(t);
        forest.update(t, camera, opts);
      },
    }, { from: 0, duration: FPS * SECONDS });

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(402, 438, f) * (1 - smoothstep(508, 532, f));
        sub.material.opacity = smoothstep(424, 456, f) * (1 - smoothstep(508, 532, f)) * 0.85;
        stage.fx.aberration = 0.0006; stage.fx.vignette = 0.55; stage.fx.grain = 0.012; stage.fx.bloom = f < CUT2 * FPS ? 0.26 : 0.05;
        stage.fx.fade = Math.min(1, f / 24) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
    };
  },
});
