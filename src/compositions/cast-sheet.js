// Kadro kataloğu: tohumdan üretilen karakterleri yan yana gösterir. Belgelerdeki görsel buradan çıkar.
//   npm run still cast-sheet -- --frame 0     (her kare başka bir tohum grubu)
import * as THREE from 'three';
import { defineComposition } from 'vithree';
import { createCharacter, createSet, design } from 'vithree/kit';

const W = 1920, H = 1080, COLS = 8, ROWS = 3, KINDS = ['creature', 'kid', 'robot', 'critter', 'blob', 'bird', 'creature', 'kid'];

export const castSheet = defineComposition({
  id: 'cast-sheet', width: W, height: H, fps: 1, durationInFrames: 4,
  async setup({ renderer }) {
    renderer.shadowMap.enabled = true;
    const pages = [];
    for (let k = 0; k < 4; k++) {
      const set = createSet({ preset: 'studio', backdrop: ['#f4efe6', '#1d2238', '#ffe2c4', '#dff1ea'][k] }, { aspect: W / H });
      set.scene.fog = null;
      const chars = [];
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
        const seed = k * 100 + j * COLS + i, D = design(seed, { cast: 1 }).cast[0];
        const c = createCharacter({ kind: KINDS[(i + j * 3) % KINDS.length], seed, color: D.color, accent: D.accent, pattern: D.pattern, aspect: W / H });
        c.root.position.set((i - (COLS - 1) / 2) * 1.9, 0, (ROWS - 1 - j) * -3.4);
        set.scene.add(c.root);
        chars.push([c, c.root.position.clone()]);
      }
      const camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 200);
      camera.position.set(0, 13, 17);
      camera.lookAt(0, 0.2, -3.6);
      pages.push({ set, chars, camera });
    }
    return {
      render({ frame }) {
        const { set, chars, camera } = pages[Math.min(3, frame)];
        set.update(0);
        chars.forEach(([c, p], i) => c.apply({ x: p.x, z: p.z, face: { mood: ['normal', 'happy', 'wow', 'normal'][i % 4] }, armL: 0.12 + (i % 3 === 0 ? 2.2 : 0) }));
        renderer.setRenderTarget(null);
        renderer.render(set.scene, camera);
      },
    };
  },
});
