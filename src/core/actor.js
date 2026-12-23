// Hazır modeller (glTF/GLB) ve iskelet animasyonu — kare-hassas.
// AnimationMixer normalde delta zamanla ilerler; burada her karede mutlak zamana sarılır,
// böylece herhangi bir kareye atlamak ve paralel render güvenlidir.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp } from './anim.js';

/**
 * const robot = await loadActor('/models/robot.glb');
 * scene.add(robot.root);
 * robot.schedule([{ clip: 'Idle', from: 0 }, { clip: 'Walk', from: 90, fade: 12 }, { clip: 'Jump', from: 200, fade: 6, loop: false }]);
 * robot.seek(frame, fps);
 */
export async function loadActor(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return createActor(gltf.scene, gltf.animations);
}

export function createActor(root, clips) {
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map(clips.map((c) => [c.name, mixer.clipAction(c)]));
  let cues = [];
  for (const a of actions.values()) { a.play(); a.setEffectiveWeight(0); }

  return {
    root,
    clips: [...actions.keys()],
    /** cues: [{ clip, from (kare), fade (kare), loop = true, speed = 1 }] — bir sonraki cue başlayana dek sürer. */
    schedule(list) {
      cues = [...list].sort((a, b) => a.from - b.from);
      for (const c of cues) if (!actions.has(c.clip)) throw new Error(`actor: "${c.clip}" klibi yok (mevcut: ${[...actions.keys()].join(', ')})`);
      return this;
    },
    seek(frame, fps) {
      for (const a of actions.values()) a.setEffectiveWeight(0);
      const weights = new Map();
      cues.forEach((c, i) => {
        if (frame < c.from) return;
        const next = cues[i + 1];
        const fadeIn = c.fade ? clamp((frame - c.from) / c.fade) : 1;
        const fadeOut = next ? 1 - (next.fade ? clamp((frame - next.from) / next.fade) : frame >= next.from ? 1 : 0) : 1;
        const w = fadeIn * fadeOut;
        if (w <= 0) return;
        const a = actions.get(c.clip);
        const dur = a.getClip().duration;
        let t = ((frame - c.from) / fps) * (c.speed ?? 1);
        t = c.loop === false ? Math.min(t, dur - 1e-4) : t % dur;
        a.time = t;
        weights.set(a, (weights.get(a) ?? 0) + w);
      });
      for (const [a, w] of weights) a.setEffectiveWeight(w);
      mixer.update(0); // zamanı ilerletmeden pozu uygula
    },
  };
}
