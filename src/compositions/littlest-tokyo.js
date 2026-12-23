// LITTLEST TOKYO — hazır bir glTF dioramasının anahtar kare animasyonu, kare numarasından sürülür.
// Model: "Littlest Tokyo", Glen Fox, CC BY 4.0 (public/models/CREDITS.md).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, loadModel, createOverlay, textPlane, smoothstep, clamp } from 'vithree';
import { createBand, autoScore } from 'vithree/kit';

const FPS = 30, SECONDS = 16;

export default defineComposition({
  id: 'littlest-tokyo', width: 1920, height: 1080, fps: FPS, bpm: 100, durationInFrames: FPS * SECONDS,

  audio(ctx) { autoScore(createBand(ctx), { style: 'playful', bpm: 100, duration: SECONDS, level: 0.6 }); },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.25, radius: 0.6, threshold: 0.95 } });
    renderer.toneMappingExposure = 0.62;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#bfe3dd');
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight('#fff2dc', 2.6);
    key.position.set(7, 12, 6); key.castShadow = true; key.shadow.mapSize.set(4096, 4096);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
    scene.add(key);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: '#8fc4bc', roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    scene.add(floor);

    const city = await loadModel('/models/LittlestTokyo.glb', { height: 7 });
    const box = new THREE.Box3().setFromObject(city.root), c = box.getCenter(new THREE.Vector3());
    city.root.position.set(-c.x, 0, -c.z);
    scene.add(city.root);
    const clip = city.names[0];

    const camera = new THREE.PerspectiveCamera(32, aspect, 0.1, 200), target = new THREE.Vector3();
    stage.add({ scene, camera, update({ globalFrame: f }) {
      const t = f / FPS, u = t / SECONDS, e = u * u * (3 - 2 * u);
      city.pose(clip, t);
      // Vinç hareketi: yakın bir ayrıntıdan başlar, dönerek bütün dioramayı açar.
      const ang = -0.9 + 2.3 * e, dist = 7.5 + 12 * e, h = 2.6 + 5.4 * e;
      camera.position.set(Math.sin(ang) * dist, h, Math.cos(ang) * dist);
      target.set(0, 2.2 + 1.2 * e, 0);
      camera.lookAt(target);
    } }, { from: 0, duration: FPS * SECONDS });

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const credit = overlay.add(textPlane('Model: Littlest Tokyo by Glen Fox · CC BY 4.0', { font: '700 80px Inter', size: 0.042, color: '#22313a', align: 'left', ...hud }));
    credit.position.set(-aspect + 0.08, -0.93, 0);
    const title = overlay.add(textPlane('glTF, FRAME BY FRAME', { font: '900 200px Inter', size: 0.1, letterSpacing: 0.22, color: '#16242b', ...hud }));
    title.position.y = 0.74;

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(20, 45, f) * (1 - smoothstep(120, 150, f));
        credit.material.opacity = 0.8;
        stage.fx.aberration = 0.0005; stage.fx.vignette = 0.35; stage.fx.grain = 0.008; stage.fx.bloom = 0.05;
        stage.fx.fade = Math.min(1, f / 20) * clamp((FPS * SECONDS - 2 - f) / 24);
        stage.render(ctx);
      },
    };
  },
});
