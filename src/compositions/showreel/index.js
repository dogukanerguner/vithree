// vithree showreel — 32 saniye, 1920×1080 @ 60fps, 120 BPM.
// Görüntü de ses de bu klasördeki koddan üretilir; hiçbir hazır medya dosyası yok.
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import monoMedium from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff?url';
import { defineComposition, Stage, loadFont, beatPulse } from 'vithree';
import { buildMusic } from './music.js';
import { BAR } from './shared.js';
import { createBoot } from './scenes/boot.js';
import { createCore } from './scenes/core.js';
import { createGrid } from './scenes/grid.js';
import { createWarp } from './scenes/warp.js';
import { createChrome } from './scenes/chrome.js';
import { createParticles } from './scenes/particles.js';

// Flaş anları (kare) ve şiddetleri: sahne geçişleri + drop'lar.
const HITS = [[2 * BAR, 1.0], [4 * BAR, 0.5], [6 * BAR, 0.5], [8 * BAR, 0.8], [10 * BAR, 0.6], [12 * BAR, 1.6], [15 * BAR, 1.0]];

export default defineComposition({
  id: 'showreel',
  width: 1920,
  height: 1080,
  fps: 60,
  bpm: 120,
  durationInFrames: 16 * BAR,
  audio: buildMusic,

  async setup({ renderer, width, height, audio }) {
    const fonts = {
      black: await loadFont('Inter', interBlack, { weight: '900' }),
      bold: await loadFont('Inter', interBold, { weight: '700' }),
      mono: await loadFont('JetBrains Mono', monoMedium, { weight: '500' }),
    };
    const env = { renderer, width, height, aspect: width / height, fonts, audio };

    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.4, radius: 0.55, threshold: 1.0 } });
    stage
      .add(createBoot(env), { from: 0, duration: 2 * BAR })
      .add(createCore(env), { from: 2 * BAR, duration: 2 * BAR, transition: { type: 'zoom', frames: 18 } })
      .add(createGrid(env), { from: 4 * BAR, duration: 2 * BAR, transition: { type: 'glitch', frames: 16 } })
      .add(createWarp(env), { from: 6 * BAR, duration: 2 * BAR, transition: { type: 'zoom', frames: 18 } })
      .add(createChrome(env), { from: 8 * BAR, duration: 2 * BAR, transition: { type: 'fade', frames: 10 } })
      .add(createParticles(env), { from: 10 * BAR, duration: 6 * BAR, transition: { type: 'glitch', frames: 18 } });

    return {
      render(ctx) {
        const { frame, bar, beat } = ctx;
        const drums = (bar >= 2 && bar < 10) || (bar >= 12 && bar < 15);
        const kick = drums ? beatPulse(beat, 6) : 0;
        let flash = 0;
        for (const [at, amt] of HITS) if (frame >= at) flash += amt * Math.exp(-(frame - at) / 6);

        stage.fx.flash = flash * 0.6;
        stage.fx.bloom = 0.36 + kick * 0.1 + flash * 0.35;
        stage.fx.aberration = 0.0012 + kick * 0.0012 + flash * 0.006;
        stage.fx.fade = Math.min(1, frame / 24) * Math.min(1, Math.max(0, (16 * BAR - 4 - frame) / 70));
        stage.render(ctx);
      },
    };
  },
});
