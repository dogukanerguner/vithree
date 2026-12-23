// glTF modelleri: iskeletli ve anahtar kareli animasyonlar kare numarasından sürülür (saat yok, durum yok).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

let loader = null;
/**
 * Bir glTF/GLB dosyası yükler (public/ altından ya da tam adresle). Draco sıkıştırması desteklenir.
 * Dönen nesne: { scene, clips: { ad: klip }, names, size, pose(ad, zaman), blend([[ad, zaman, ağırlık], …]) }.
 * pose/blend saftır: aynı zaman her zaman aynı duruşu verir; geri sarma ve paralel render bozulmaz.
 */
export async function loadModel(url, { shadows = true, height = null } = {}) {
  if (!loader) {
    loader = new GLTFLoader();
    loader.setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));
  }
  const gltf = await loader.loadAsync(url);
  const scene = gltf.scene, clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = shadows; o.frustumCulled = !o.isSkinnedMesh; } });
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
  const root = new THREE.Group();
  root.add(scene);
  if (height) { const k = height / size.y; scene.scale.multiplyScalar(k); scene.position.y -= box.min.y * k; size.multiplyScalar(k); }
  const mixer = new THREE.AnimationMixer(scene), actions = {};
  for (const [name, clip] of Object.entries(clips)) { const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); actions[name] = a; }
  const need = (name) => { if (!actions[name]) throw new Error(`Model ${url}: no animation "${name}" (known: ${Object.keys(actions).join(', ')})`); return actions[name]; };
  const blend = (list) => {
    for (const a of Object.values(actions)) a.setEffectiveWeight(0);
    for (const [name, time, weight = 1] of list) { const a = need(name), d = a.getClip().duration; a.setEffectiveWeight(weight); a.time = ((time % d) + d) % d; }
    mixer.update(0); // zamanı ilerletmeden duruşu uygula
  };
  return { root, scene, clips, names: Object.keys(clips), size, mixer, blend, pose: (name, time) => blend([[name, time, 1]]) };
}
