// Kadro kataloğu: tohumdan üretilen karakterleri yan yana gösterir. Belgelerdeki görsel buradan çıkar.
//   npm run still cast-sheet -- --frame 0     (her kare başka bir tohum grubu; 4. kare dört ayaklılar)
import * as THREE from 'three';
import { defineComposition } from 'vithree';
import { createCharacter, createSet, design, ANIMAL_SPECIES } from 'vithree/kit';

const W = 1920, H = 1080, COLS = 8, ROWS = 3, KINDS = ['creature', 'kid', 'robot', 'critter', 'blob', 'bird', 'creature', 'kid'];

// Fon rengi: stüdyonun `backdrop` ayarı yalnız göğü ve sisi boyar. Bu katalogda kamera yukarıdan bakar ve kadrajı zemin
// doldurur; bu yüzden zemin de aynı renge çekilir (yoksa her sayfa stüdyonun turuncusunda kalır). Stüdyo ışığı zemini
// yaklaşık 1,33 kat aydınlatır: renk o kadar kısılır ki ekrandaki ton istenen renk olsun, açık fonlar beyaza yanmasın.
const hex = (c) => `#${c.getHexString()}`;
const backdrop = (c) => { const g = hex(new THREE.Color(c).multiplyScalar(0.75)); return { preset: 'studio', backdrop: c, ground: [g, g, g], hemi: ['#ffffff', hex(new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.4)), 1.6] }; };

export const castSheet = defineComposition({
  id: 'cast-sheet', width: W, height: H, fps: 1, durationInFrames: 5,
  async setup({ renderer }) {
    renderer.shadowMap.enabled = true;
    const pages = [];
    for (let k = 0; k < 4; k++) {
      const set = createSet(backdrop(['#f4efe6', '#1d2238', '#ffe2c4', '#dff1ea'][k]), { aspect: W / H });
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
    {
      // Hayvan sayfası: köpek, kedi, her kalıptan bir tohumlu hayvan ve dört serbest tohum.
      const set = createSet(backdrop('#e9f1df'), { aspect: W / H });
      set.scene.fog = null;
      const specs = [{ kind: 'dog' }, { kind: 'cat' }, ...ANIMAL_SPECIES.map((species, i) => ({ kind: 'animal', species, seed: i + 1 })), { kind: 'dog', seed: 3 }, { kind: 'cat', seed: 2 }, { kind: 'animal', seed: 11 }, { kind: 'animal', seed: 29 }];
      const chars = specs.map((spec, n) => {
        const c = createCharacter({ ...spec, aspect: W / H }), i = n % 7, j = Math.floor(n / 7);
        c.root.position.set((i - 3) * 1.9, 0, (1 - j) * -3.3);
        set.scene.add(c.root);
        return [c, c.root.position.clone()];
      });
      const camera = new THREE.PerspectiveCamera(20, W / H, 0.1, 200);
      camera.position.set(0, 11, 19);
      camera.lookAt(0, 0.55, -1.75);
      pages.push({ set, chars, camera, animals: true });
    }
    return {
      render({ frame }) {
        const { set, chars, camera, animals } = pages[Math.min(4, frame)];
        set.update(0);
        if (animals) chars.forEach(([c, p], i) => c.apply({ x: p.x, z: p.z, time: i * 0.37, sit: i % 5 === 3 ? 1 : 0, face: { mood: ['normal', 'happy', 'normal', 'wow'][i % 4] }, armL: i % 6 === 4 ? 2.3 : 0.12 }));
        else chars.forEach(([c, p], i) => c.apply({ x: p.x, z: p.z, face: { mood: ['normal', 'happy', 'wow', 'normal'][i % 4] }, armL: 0.12 + (i % 3 === 0 ? 2.2 : 0) }));
        renderer.setRenderTarget(null);
        renderer.render(set.scene, camera);
      },
    };
  },
});
