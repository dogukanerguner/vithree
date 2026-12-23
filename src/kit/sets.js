// Hazır dekorlar. createSet('meadow' | 'night' | 'studio' | { preset, ...ayar }) → { scene, update(time) }
// Oyun alanı orijin çevresidir (yarıçap ~4); süsler bu alanın dışına ve arkasına dizilir.
import * as THREE from 'three';
import { toon, outline, skyDome, mulberry32 } from 'vithree';

const PRESETS = {
  meadow: {
    skyTop: [0.1, 0.32, 0.85], skyBottom: [0.62, 0.8, 0.95], glow: [0.5, 0.42, 0.3], stars: 0,
    ground: ['#6fcf6a', '#58b96a', '#93dc74'], hemi: ['#dcecff', '#5f8a4a', 1.5], sun: ['#fff1d6', 2.6, [5, 10, 7]], rim: ['#9ec5ff', 0.5],
    trees: ['#ff8fb3', '#3fcfb4', '#ffb14d', '#7fd65c'], props: 1, clouds: 7, hills: '#63c06c',
  },
  night: {
    skyTop: [0.012, 0.014, 0.08], skyBottom: [0.07, 0.03, 0.14], glow: [0.1, 0.04, 0.16], stars: 2.2,
    ground: ['#3d7f78', '#346c72', '#4d9482'], hemi: ['#b9ccff', '#3a2a6a', 1.2], sun: ['#cfe0ff', 2.2, [-5, 10, 6]], rim: ['#b48cff', 0.6],
    trees: ['#7b6bd6', '#3fa3b4', '#c264b8', '#4d8fd9'], props: 1, clouds: 0, hills: '#2f6470', moon: true, fireflies: 60,
  },
  studio: {
    skyTop: [0.95, 0.62, 0.3], skyBottom: [1.0, 0.8, 0.5], glow: [0, 0, 0], stars: 0,
    ground: ['#ffc56e', '#ffc56e', '#ffc56e'], hemi: ['#ffffff', '#ffb070', 1.6], sun: ['#ffffff', 2.3, [4, 10, 8]], rim: ['#ffd9a8', 0.4],
    trees: [], props: 0, clouds: 0, hills: null,
    backdrop: '#ffd9a0', // sonsuz fon: zemin uzakta bu renge erir, ufuk çizgisi kalmaz
  },
};

export function createSet(spec = 'meadow', { aspect = 16 / 9, seed = 11 } = {}) {
  const o = typeof spec === 'string' ? { preset: spec } : spec;
  const P = { ...(PRESETS[o.preset ?? 'meadow'] ?? PRESETS.meadow), ...o };
  const rand = mulberry32(P.seed ?? seed);
  const scene = new THREE.Scene();
  scene.add(skyDome({ top: P.skyTop, bottom: P.skyBottom, glow: P.glow, glowPow: 5, stars: P.stars }));
  if (P.backdrop) {
    const c = new THREE.Color(P.backdrop);
    scene.fog = new THREE.Fog(c, 10, 34);
    scene.children[0].material.uniforms.uTop.value.set(c.r, c.g, c.b);
    scene.children[0].material.uniforms.uBottom.value.set(c.r, c.g, c.b);
  }
  scene.add(new THREE.HemisphereLight(P.hemi[0], P.hemi[1], P.hemi[2]));
  const sun = new THREE.DirectionalLight(P.sun[0], P.sun[1]);
  sun.position.set(...P.sun[2]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(P.rim[0], P.rim[1]);
  rim.position.set(-6, 4, -8);
  scene.add(rim);

  // Zemin: köşe renkleriyle yamalı büyük disk.
  const geo = new THREE.CircleGeometry(90, 96, 0, Math.PI * 2);
  geo.rotateX(-Math.PI / 2);
  const fine = new THREE.PlaneGeometry(60, 60, 90, 90);
  fine.rotateX(-Math.PI / 2);
  const pos = fine.attributes.position, col = new Float32Array(pos.count * 3);
  const [c1, c2, c3] = P.ground.map((c) => new THREE.Color(c)), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const n = Math.sin(x * 0.9 + 1) * Math.sin(z * 0.8 + 2) + 0.5 * Math.sin(x * 2.1 + z * 1.7);
    c.copy(n > 0.45 ? c3 : n < -0.5 ? c2 : c1);
    col.set([c.r, c.g, c.b], i * 3);
  }
  fine.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(fine, toon(0xffffff, { vertexColors: true, steps: 4 }));
  ground.receiveShadow = true;
  ground.userData.noOutline = true;
  const far = new THREE.Mesh(geo, toon(P.ground[0]));
  far.position.y = -0.02;
  far.userData.noOutline = true;
  scene.add(ground, far);

  const decor = new THREE.Group();
  scene.add(decor);
  const sphere = new THREE.SphereGeometry(1, 20, 14), cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  const part = (parent, g, mat, x, y, z, sx = 1, sy = sx, sz = sx) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const M = { trunk: toon('#8a5a3c'), rock: toon('#9aa0c0'), stem: toon('#fff3dc'), cap: toon('#ff4d6d'), green: toon('#3fa873'), cloud: toon('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.25 }) };
  const leaves = P.trees.map((c) => toon(c)), petals = ['#ffffff', '#ff8fb3', '#ffd23f'].map((c) => toon(c));
  const builders = {
    tree(g, k) {
      const leaf = leaves[k % leaves.length] ?? M.green;
      part(g, cyl, M.trunk, 0, 0.5, 0, 0.12, 1.0, 0.12);
      part(g, sphere, leaf, 0, 1.4, 0, 0.72);
      part(g, sphere, leaf, 0.38, 1.05, 0.1, 0.46);
      part(g, sphere, leaf, -0.35, 1.12, -0.08, 0.42);
    },
    rock(g) { part(g, sphere, M.rock, 0, 0.16, 0, 0.4, 0.26, 0.32); part(g, sphere, M.rock, 0.28, 0.1, 0.1, 0.2, 0.15, 0.2); },
    mushroom(g) { part(g, cyl, M.stem, 0, 0.16, 0, 0.09, 0.32, 0.09); part(g, sphere, M.cap, 0, 0.34, 0, 0.28, 0.2, 0.28); },
    flower(g, k) { part(g, cyl, M.green, 0, 0.14, 0, 0.02, 0.28, 0.02).userData.noOutline = true; part(g, sphere, petals[k % 3], 0, 0.3, 0, 0.09); },
    bush(g, k) { const leaf = leaves[(k + 1) % Math.max(1, leaves.length)] ?? M.green; part(g, sphere, leaf, 0, 0.3, 0, 0.5, 0.4, 0.45); part(g, sphere, leaf, 0.4, 0.22, 0.05, 0.32, 0.28, 0.3); },
  };
  let count = 0;
  const place = (type, x, z, scale = 1) => {
    const g = new THREE.Group();
    builders[type]?.(g, count++);
    g.position.set(x, 0, z);
    g.rotation.y = rand() * 6.28;
    g.scale.setScalar(scale);
    decor.add(g);
    return g;
  };
  if (P.props) {
    // Arka yay: ağaçlar; yakın halka: çiçek, mantar, taş. Kameranın durduğu ön taraf boş kalır.
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * 0.5 + (i / 15 - 0.5) * Math.PI * 1.5 + (rand() - 0.5) * 0.12, r = 6.5 + rand() * 6;
      place('tree', Math.cos(a) * r * 1.25, Math.sin(a) * r, 0.9 + rand() * 0.8);
    }
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2, r = 3.6 + rand() * 7.5, x = Math.cos(a) * r * 1.2, z = Math.sin(a) * r;
      if (z > 2.2 && Math.abs(x) < 4.5) continue;
      place(['flower', 'flower', 'flower', 'mushroom', 'rock', 'bush'][Math.floor(rand() * 6)], x, z, 0.8 + rand() * 0.7);
    }
  }
  for (const p of o.props ?? []) place(p.type, p.at[0], p.at[1], p.scale ?? 1);
  if (P.hills) {
    const hm = toon(P.hills);
    for (let i = 0; i < 7; i++) {
      const h = part(scene, sphere, hm, (i - 3) * 13 + (rand() - 0.5) * 5, -1.5, -30 - rand() * 12, 11 + rand() * 6, 5 + rand() * 4, 9);
      h.castShadow = false;
      h.userData.noOutline = true;
    }
  }
  outline(decor, { aspect });

  const clouds = [];
  for (let i = 0; i < (P.clouds ?? 0); i++) {
    const g = new THREE.Group();
    for (let k = 0; k < 4; k++) { const m = part(g, sphere, M.cloud, (k - 1.5) * 1.1, (k % 2) * 0.35, 0, 0.9 + (k % 2) * 0.35, 0.65, 0.8); m.castShadow = false; }
    g.userData = { x: (rand() - 0.5) * 70, speed: 0.25 + rand() * 0.3 };
    g.position.set(0, 9 + rand() * 7, -22 - rand() * 14);
    g.scale.setScalar(1 + rand() * 1.2);
    scene.add(g);
    clouds.push(g);
  }
  if (P.moon) {
    const moon = part(scene, sphere, toon('#fff6d8', { emissive: '#ffeeb0', emissiveIntensity: 0.9 }), -14, 17, -34, 3.2);
    moon.castShadow = false;
    moon.userData.noOutline = true;
  }
  let flies = null;
  if (P.fireflies) {
    const n = P.fireflies, p = new Float32Array(n * 3);
    flies = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.PointsMaterial({ color: new THREE.Color(3, 2.6, 0.9), size: 0.07, transparent: true, depthWrite: false }));
    flies.userData.seeds = Array.from({ length: n }, () => [rand() * 20 - 10, 0.4 + rand() * 2.4, rand() * 14 - 10, rand() * 6.28, 0.3 + rand() * 0.5]);
    flies.frustumCulled = false;
    scene.add(flies);
  }

  return {
    scene, sun, place,
    /** Zamana bağlı dekor hareketi (bulutlar, ateş böcekleri). Saf: yalnızca time'a bakar. */
    update(time) {
      for (const g of clouds) g.position.x = ((g.userData.x + time * g.userData.speed + 45) % 90) - 45;
      if (flies) {
        const a = flies.geometry.attributes.position;
        flies.userData.seeds.forEach(([x, y, z, ph, sp], i) => a.setXYZ(i, x + Math.sin(time * sp + ph) * 0.8, y + Math.sin(time * sp * 1.7 + ph * 2) * 0.35, z + Math.cos(time * sp * 0.8 + ph) * 0.8));
        a.needsUpdate = true;
      }
    },
  };
}
