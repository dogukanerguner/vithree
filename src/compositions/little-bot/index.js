// "Little Bot" — vithree ile yapılmış 40 saniyelik çizgi film.
// Karakterler, dünya, kamera, müzik, ses efektleri ve replikler: hepsi bu klasördeki kod.
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import monoMedium from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff?url';
import * as THREE from 'three';
import { defineComposition, Stage, loadFont, createOverlay, Subtitles, textLetters, textPlane, spring, smoothstep, clamp, beatPulse } from 'vithree';
import { buildAudio } from './music.js';
import { createFilm } from './story.js';
import { SUBTITLES, FPS } from './dialogue.js';

export default defineComposition({
  id: 'little-bot',
  width: 1920,
  height: 1080,
  fps: FPS,
  bpm: 120,
  durationInFrames: 40 * FPS,
  audio: buildAudio,

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    await loadFont('JetBrains Mono', monoMedium, { weight: '500' });
    const aspect = width / height;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const film = createFilm({ width, height, aspect });
    const { TOUCH, DANCE, FINALE } = film.marks;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.28, radius: 0.5, threshold: 1.0 } });
    for (const s of film.shots) stage.add(s.scene, s);

    // Üst katman: başlık, altyazılar, kapanış yazısı.
    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textLetters('LITTLE BOT', { font: '900 240px Inter', size: 0.3, letterSpacing: 0.04, intensity: 0.98, ...hud }), ({ frame }) => {
      const out = 1 - smoothstep(175, 205, frame);
      for (const m of title.children) {
        const s = spring({ frame: frame - 36 - m.userData.i * 3, fps: FPS, stiffness: 170, damping: 12 });
        m.position.y = (1 - s) * -0.25;
        m.scale.setScalar(0.6 + 0.4 * s);
        m.material.opacity = clamp(s * 1.5) * out;
      }
    });
    title.position.y = -0.6;
    const sub = overlay.add(textPlane('a short film rendered entirely from code', { font: '500 72px "JetBrains Mono"', size: 0.058, color: '#d9d2ff', ...hud }), ({ frame }) => {
      sub.material.opacity = smoothstep(80, 105, frame) * (1 - smoothstep(175, 205, frame));
    });
    sub.position.y = -0.78;
    overlay.add(new Subtitles(SUBTITLES, { aspect }), null);
    const subs = overlay.scene.children.at(-1);
    overlay.add(new THREE.Group(), (ctx) => subs.update(ctx));

    const endA = overlay.add(textLetters('made with vithree', { font: '900 220px Inter', size: 0.24, letterSpacing: -0.01, intensity: 0.98, ...hud }), ({ frame }) => {
      for (const m of endA.children) {
        const s = spring({ frame: frame - (FINALE + 110) - m.userData.i * 2, fps: FPS, stiffness: 160, damping: 15 });
        m.position.y = (1 - s) * -0.18;
        m.material.opacity = clamp(s * 1.5);
      }
    });
    endA.position.y = -0.56;
    const endB = overlay.add(textPlane('every frame of this film is a function of time  ·  github.com/dogukanerguner/vithree', { font: '500 72px "JetBrains Mono"', size: 0.058, color: '#efeaff', ...hud }), ({ frame }) => {
      endB.material.opacity = smoothstep(FINALE + 150, FINALE + 175, frame);
    });
    endB.position.y = -0.74;

    const HITS = [[TOUCH, 0.45], [DANCE, 0.6], [FINALE, 0.5]];
    return {
      render(ctx) {
        const { frame, beat } = ctx;
        const kick = frame >= DANCE && frame < FINALE ? beatPulse(beat, 6) : 0;
        let flash = 0;
        for (const [at, amt] of HITS) if (frame >= at) flash += amt * Math.exp(-(frame - at) / 6);
        stage.fx.flash = flash * 0.35;
        stage.fx.bloom = 0.26 + kick * 0.06 + flash * 0.25;
        stage.fx.aberration = 0.0006 + flash * 0.004;
        stage.fx.vignette = 0.55;
        stage.fx.grain = 0.006;
        stage.fx.fade = Math.min(1, frame / 30) * clamp((40 * FPS - 6 - frame) / 60);
        stage.render(ctx);
      },
    };
  },
});
