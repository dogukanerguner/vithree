// FIRST LIGHT — gerçekçi bir manzara uçuşu: yordamsal dağlar, göl, fiziksel gökyüzü, on binlerce ağaç.
// Hiçbir dış dosya yok; her şey kare numarasından türetilir.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp } from 'vithree';
import { createBand, autoScore, createLandscape, terrainHeight, sstep, fade } from 'vithree/kit';

const FPS = 30, SECONDS = 24;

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
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.22, radius: 0.7, threshold: 1.0 } });
    stage.bloomPass.highPassUniforms.smoothWidth.value = 2;
    renderer.toneMappingExposure = 0.5;

    const land = createLandscape({ renderer, aspect }), scene = land.scene;
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 30000);

    // ── Kamera yolu: gölün üstünden alçak uçuş, sonra sırtların üzerine yükseliş ──
    const path = new THREE.CatmullRomCurve3([[-20, 9, 300], [-8, 6, 225], [14, 5, 150], [22, 6.5, 75], [6, 11, 0], [-16, 22, -75], [-20, 46, -150], [-6, 84, -215], [10, 128, -270]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
    const P = new THREE.Vector3(), T = new THREE.Vector3(), END = path.getTangentAt(1); END.y = 0;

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
        // Kamera
        const s = fade(clamp(u)) * 0.6 + u * 0.4;
        path.getPointAt(clamp(s, 0, 1), P); path.getPointAt(clamp(s + 0.07, 0, 1), T);
        if (s > 0.93) T.addScaledVector(END, (s - 0.93) * path.getLength());                            // yolun sonunda bakış noktası ilerlemeyi sürdürür: kamera yere dönmez
        let top = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) top = Math.max(top, terrainHeight(P.x + i * 9, P.z + j * 9));
        P.y = Math.max(P.y, top + 7, 3);
        camera.position.copy(P);
        T.y = P.y - 1.2 - 7 * sstep(0.6, 1, u) - 13 * sstep(0.8, 1, u);
        camera.lookAt(T);
        camera.rotateZ(Math.sin(u * Math.PI * 2.2) * 0.045); // hafif yatış
        land.update(t, u, T.set(P.x, 0, P.z - 60));
        // Pozlama, yükselen güneşle kısılır: sabahın gökyüzü ve karlı yamaçlar beyaza yanmaz.
        renderer.toneMappingExposure = 0.5 - 0.27 * sstep(0.32, 0.72, u);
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
