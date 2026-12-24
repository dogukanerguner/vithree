// Sahne eşyaları. Karakterlerle aynı arayüz: createProp({ kind }) → { root, height, apply(pose) }.
// Kadroya `kind: 'ball' | 'gift' | 'balloon'` ile eklenir; oyuncular 'hold', 'give', 'drop' ile kullanır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, outline } from 'vithree';
import { createPattern } from './patterns.js';

export const PROP_KINDS = ['ball', 'gift', 'balloon'];

export function createProp({ kind = 'ball', color = '#ff5d73', accent = '#ffd23f', pattern, scale = 1, aspect = 16 / 9 } = {}) {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(scale);
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; body.add(m); return m; };
  // Desenli eşya: top, kutu ve balonun ana yüzeyi desenle kaplanır.
  let skin = null;
  if (pattern != null && pattern !== false) {
    const p = typeof pattern === 'object' && !Array.isArray(pattern) ? pattern : { use: pattern };
    const pat = createPattern({ colors: p.palette == null ? [color, accent] : undefined, ...p });
    skin = (rx, ry) => toon('#ffffff', { map: pat.use(rx, ry * pat.aspect) });
  }
  const main = (rx = 2, ry = 1, extra) => (skin ? Object.assign(skin(rx, ry), extra) : toon(color, extra));
  let height = 0.6, spinner = null;
  if (kind === 'ball') {
    spinner = new THREE.Group();
    spinner.position.y = 0.3;
    body.add(spinner);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 20), main(4, 2));
    ball.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 40), toon(accent));
    band.userData.noOutline = true;
    spinner.add(ball, band);
  } else if (kind === 'gift') {
    add(new RoundedBoxGeometry(0.56, 0.46, 0.56, 4, 0.06), main(2, 2), 0, 0.23, 0);
    add(new RoundedBoxGeometry(0.6, 0.12, 0.6, 4, 0.04), main(2, 2), 0, 0.5, 0);
    add(new THREE.BoxGeometry(0.12, 0.585, 0.61), toon(accent), 0, 0.285, 0).userData.noOutline = true;
    add(new THREE.BoxGeometry(0.61, 0.585, 0.12), toon(accent), 0, 0.285, 0).userData.noOutline = true;
    for (const s of [-1, 1]) { const b = add(new THREE.SphereGeometry(0.12, 16, 12), toon(accent), s * 0.11, 0.62, 0); b.scale.set(1, 0.6, 0.7); b.rotation.z = s * 0.5; }
    height = 0.75;
  } else {
    // Balon: kök, ipin ucudur; gövde yukarıda süzülür.
    const b = add(new THREE.SphereGeometry(0.36, 32, 22), skin ? main(4, 2) : toon(color, { emissive: color, emissiveIntensity: 0.12 }), 0, 1.15, 0);
    b.scale.set(1, 1.18, 1);
    add(new THREE.ConeGeometry(0.06, 0.09, 10), toon(color), 0, 0.71, 0);
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.68, 5), toon('#fff6e0'), 0, 0.34, 0).userData.noOutline = true;
    height = 1.6;
  }
  outline(root, { aspect });
  return {
    root, kind, isProp: true, height: height * scale,
    apply(p) {
      root.visible = p.visible ?? true;
      root.position.set(p.x ?? 0, (p.y ?? 0) * 1, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s);
      body.scale.set(inv, s, inv);
      if (spinner) spinner.rotation.x = (p.walk?.phase ?? 0) * 0.9;
      if (kind === 'balloon') { body.rotation.z = 0.12 * Math.sin((p.time ?? 0) * 1.3 + 1); body.rotation.x = 0.08 * Math.sin((p.time ?? 0) * 0.9); }
    },
  };
}
