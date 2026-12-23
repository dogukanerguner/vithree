// Tarayıcıda çalışan sınama: bir GLB üretir, loadActor ile yükler ve kare atlamalarının
// (ileri, geri, geçiş ortası) beklenen pozu verdiğini doğrular.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { loadActor } from 'vithree';

export async function run() {
  const scene = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  box.name = 'box';
  scene.add(box);
  const move = new THREE.AnimationClip('Move', 2, [new THREE.VectorKeyframeTrack('box.position', [0, 2], [0, 0, 0, 10, 0, 0])]);
  const rise = new THREE.AnimationClip('Rise', 1, [new THREE.VectorKeyframeTrack('box.position', [0, 1], [0, 0, 0, 0, 4, 0])]);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations: [move, rise] });

  const actor = await loadActor(URL.createObjectURL(new Blob([glb])));
  actor.schedule([{ clip: 'Move', from: 0 }, { clip: 'Rise', from: 60, fade: 30, loop: false }]);
  const node = actor.root.getObjectByName('box');
  const at = (f) => { actor.seek(f, 30); return node.position.toArray().map((v) => +v.toFixed(3)); };
  return { clips: actor.clips, f15: at(15), f45: at(45), f75: at(75), f120: at(120), f15again: at(15) };
}
