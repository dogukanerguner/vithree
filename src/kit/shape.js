// Metinle tarif edilen biçim: birkaç satırlık Sculta betiği sunucuda katı modele çevrilir (cli/shape.js) ve burada sahneye girer.
//   const { scene, size } = await loadShape('body = revolve([(0,0),(0.03,0),(0.03,0.1),(0,0.1)]) | mat("glass", transmission=0.9)');
// Ölçü metredir, yukarı +y'dir (betikteki z). Parçaların adları ve malzemeleri (renk, metal, pürüz, geçirgenlik) betikten gelir.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const ENDPOINT = '/__vithree/shape';
/** Bir dosya adı mı (films/assets/ içinde "bottle.sculta"), yoksa betiğin kendisi mi. */
export const isShapeFile = (s) => typeof s === 'string' && /^[^\s=()|]+\.sculta$/i.test(s.trim());

/**
 * @param {string | { file: string }} source betik, ya da betiği taşıyan dosyanın adresi
 * @returns {Promise<{ scene: THREE.Group, size: [number, number, number], parts: string[] }>}
 */
export async function loadShape(source) {
  let code = source;
  if (source && typeof source === 'object') {
    const r = await fetch(source.file).catch(() => null);
    if (!r?.ok) throw new Error(`could not read the shape file ${source.name ?? source.file}`);
    code = await r.text();
  }
  if (typeof code !== 'string' || !code.trim()) throw new Error('a shape needs its script: one or more lines like body = cyl(0.03, 0.1)');
  const res = await fetch(ENDPOINT, { method: 'POST', body: code }).catch(() => null);
  // Uç nokta yalnızca vithree'nin sunucularında var (render, still, stüdyo): derlenmiş bir sayfada biçim kurulamaz.
  if (!res || res.status === 404) throw new Error('shapes are built by the vithree server: open the film with a vithree command (render, still, dev)');
  if (!res.ok) throw new Error((await res.text()) || `the shape did not build (${res.status})`);
  const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
  const scene = gltf.scene, parts = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    parts.push(o.name || o.parent?.name || '');
    o.castShadow = true; o.receiveShadow = true;
  });
  const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
  return { scene, size: [size.x, size.y, size.z], parts };
}
