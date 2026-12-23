// Dünya: küçük gezegen, süsler, gökyüzü, ışıklar ve efektler.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, outline, skyDome, mulberry32 } from 'vithree';

export const R = 5; // gezegen yarıçapı; tepe noktası dünya orijinidir
const Y = new THREE.Vector3(0, 1, 0);

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.4, 'rgba(255,255,255,0.5)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createWorld({ aspect, finalAngle }) {
  const scene = new THREE.Scene();
  const rand = mulberry32(7);
  scene.add(skyDome({ top: [0.012, 0.012, 0.075], bottom: [0.07, 0.02, 0.12], glow: [0.1, 0.03, 0.15], glowPow: 3, stars: 2.2 }));

  scene.add(new THREE.HemisphereLight(0xc4d9ff, 0x4a3380, 1.25));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
  sun.position.set(6, 11, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x7a8cff, 0.55);
  rim.position.set(-6, 4, -8);
  scene.add(rim);

  // ── Gezegen ──
  const planet = new THREE.Group();
  planet.position.y = -R;
  scene.add(planet);
  const geo = new THREE.IcosahedronGeometry(R, 28);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const c1 = new THREE.Color(0x58c26a), c2 = new THREE.Color(0x3fa873), c3 = new THREE.Color(0x8fd96b), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 1.3 + 1) * Math.sin(y * 1.1 + 2) * Math.sin(z * 1.2) + 0.5 * Math.sin(x * 2.7 + z * 2.1) * Math.sin(y * 2.3);
    c.copy(n > 0.25 ? c3 : n < -0.3 ? c2 : c1);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(geo, toon(0xffffff, { vertexColors: true, steps: 4 }));
  ground.receiveShadow = true;
  planet.add(ground);

  // ── Süsler ──
  const decor = [];
  const M = {
    trunk: toon(0x8a5a3c), pink: toon(0xff7eb6), teal: toon(0x35d0ba), orange: toon(0xffa94d), violet: toon(0x9b7bff),
    rock: toon(0x8d93b8), wall: toon(0xfff3dc), roof: toon(0xff5d73), cap: toon(0xff4d6d), stem: toon(0xfff3dc),
    window: toon(0xffe08a, { emissive: 0xffc040, emissiveIntensity: 1.6 }), petal: toon(0xffffff), yellow: toon(0xffd23f),
  };
  const part = (parent, geo, mat, x, y, z, sx = 1, sy = sx, sz = sx) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const sphere = new THREE.SphereGeometry(1, 20, 14), cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  const builders = {
    tree(g, k) {
      const leaf = [M.pink, M.teal, M.orange, M.violet][k % 4];
      part(g, cyl, M.trunk, 0, 0.45, 0, 0.11, 0.9, 0.11);
      part(g, sphere, leaf, 0, 1.2, 0, 0.62);
      part(g, sphere, leaf, 0.32, 0.92, 0.1, 0.4);
      part(g, sphere, leaf, -0.3, 0.98, -0.08, 0.36);
    },
    rock(g) { part(g, sphere, M.rock, 0, 0.16, 0, 0.36, 0.24, 0.3); part(g, sphere, M.rock, 0.26, 0.1, 0.1, 0.18, 0.14, 0.18); },
    mushroom(g) {
      part(g, cyl, M.stem, 0, 0.16, 0, 0.09, 0.32, 0.09);
      part(g, sphere, M.cap, 0, 0.34, 0, 0.28, 0.2, 0.28);
    },
    flower(g, k) {
      part(g, cyl, M.teal, 0, 0.14, 0, 0.02, 0.28, 0.02).userData.noOutline = true;
      part(g, sphere, [M.petal, M.pink, M.yellow][k % 3], 0, 0.3, 0, 0.09);
    },
    house(g) {
      part(g, new RoundedBoxGeometry(1.3, 1.0, 1.1, 4, 0.14), M.wall, 0, 0.5, 0);
      part(g, new THREE.ConeGeometry(1.05, 0.8, 4, 1), M.roof, 0, 1.38, 0).rotation.y = Math.PI / 4;
      part(g, new RoundedBoxGeometry(0.3, 0.5, 0.06, 3, 0.03), M.trunk, -0.25, 0.27, 0.56);
      part(g, new RoundedBoxGeometry(0.3, 0.3, 0.06, 3, 0.03), M.window, 0.3, 0.55, 0.56);
      part(g, cyl, M.roof, 0.38, 1.55, -0.1, 0.09, 0.4, 0.09);
    },
  };
  const rot = new THREE.Matrix4().makeRotationZ(-finalAngle);
  let count = 0;
  /** dir: filmin durduğu andaki (finalAngle) dünya yönü. */
  function place(type, dir, scale = 1, spin = 0) {
    const g = new THREE.Group();
    builders[type](g, count++);
    const local = dir.clone().normalize().applyMatrix4(rot);
    g.position.copy(local).multiplyScalar(R - 0.03);
    g.quaternion.setFromUnitVectors(Y, local);
    g.rotateY(spin);
    g.scale.setScalar(scale);
    g.userData = { scale, phase: rand() * 6.28 };
    planet.add(g);
    decor.push(g);
  }
  const top = (x, z) => new THREE.Vector3(x, Math.sqrt(Math.max(0.01, R * R - x * x - z * z)), z);
  place('house', top(-2.7, -2.3), 1.1, 0.5);
  place('tree', top(3.0, -1.7), 1.25);
  place('tree', top(-3.4, 0.5), 1.0);
  place('tree', top(0.7, -3.1), 1.1);
  place('tree', top(3.6, 1.3), 0.8);
  place('mushroom', top(-1.9, 1.5), 1.1);
  place('mushroom', top(2.4, 1.9), 0.8);
  place('mushroom', top(-2.3, 1.9), 0.7);
  place('rock', top(-0.5, 2.5), 1);
  place('rock', top(2.3, -0.9), 0.8, 1);
  for (const [x, z] of [[-1.2, 2.2], [0.4, 2.0], [1.5, 2.4], [-2.8, 1.2], [3.0, 0.4], [-0.9, -1.8], [1.6, -1.9], [0.2, 2.9], [-3.3, -0.9]]) place('flower', top(x, z), 1 + rand() * 0.5);
  const types = ['tree', 'tree', 'rock', 'mushroom', 'flower', 'flower', 'tree'];
  for (let i = 0; i < 90; i++) {
    const z = rand() * 2 - 1, a = rand() * 6.283, r = Math.sqrt(1 - z * z);
    const d = new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z);
    if (Math.abs(d.z) < 0.22 || (d.y > 0.72)) continue; // yürüyüş yolu ve sahne açıklığı boş kalsın
    place(types[i % types.length], d, 0.7 + rand() * 0.6, rand() * 6.28);
  }
  outline(planet, { aspect, thickness: 0.004 });

  // ── Uzak gök cisimleri ──
  const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 40, 24), toon(0xcfc4ff, { steps: 4 }));
  moon.position.set(-27, 13, -58);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(11, 0.5, 8, 80), toon(0xff9ecb));
  ring.rotation.set(1.25, 0.3, 0);
  ring.scale.z = 0.12;
  moon.add(ring);
  const far = new THREE.Mesh(new THREE.SphereGeometry(4, 32, 20), toon(0xff9a5c, { steps: 4 }));
  far.position.set(34, -7, -72);
  scene.add(moon, far);

  // ── Efektler ──
  const dot = softDot();
  const points = (n, opts) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, ...opts }));
    p.frustumCulled = false;
    scene.add(p);
    return p;
  };
  const trail = points(70, { size: 0.5, map: dot, blending: THREE.AdditiveBlending });
  const burst = points(160, { size: 0.26, map: dot, blending: THREE.AdditiveBlending });
  const burstSeed = Array.from({ length: 160 }, () => {
    const a = rand() * 6.283, up = 2 + rand() * 5, out = 1 + rand() * 4;
    return { vx: Math.cos(a) * out, vy: up, vz: Math.sin(a) * out, hue: rand() };
  });
  const confetti = points(1400, { size: 0.085 });
  const confSeed = Array.from({ length: 1400 }, () => ({ a: rand() * 6.283, r: 0.6 + Math.sqrt(rand()) * 7, off: rand() * 9, sp: 1 + rand() * 1.4, ph: rand() * 6.28 }));
  {
    const cc = confetti.geometry.attributes.color, palette = [0xff5d8f, 0x7ff4ff, 0xffd23f, 0x9b7bff, 0x6dffb0, 0xffffff];
    confSeed.forEach((s, i) => { c.set(palette[i % palette.length]).multiplyScalar(1.25); cc.setXYZ(i, c.r, c.g, c.b); });
  }
  const shock = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1, 64),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 0.9), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
  );
  shock.rotation.x = -Math.PI / 2;
  shock.userData.noOutline = true;
  scene.add(shock);

  return { scene, planet, decor, sun, trail, burst, burstSeed, confetti, confSeed, shock };
}
