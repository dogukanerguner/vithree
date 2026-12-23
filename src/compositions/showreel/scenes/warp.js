// Sahne 4 — "Warp": kıvrılan altıgen tünelde hız. Halkalar sonsuz; hepsi indeksinden türetilir.
import * as THREE from 'three';
import { mulberry32, beatPulse, interpolate, Easing, hash1, fract } from 'vithree';
import { makeBackdrop, Caption, C, FPS } from '../shared.js';

const center = (z, out) => out.set(Math.sin(z * 0.043) * 2.4 + Math.sin(z * 0.017) * 1.5, Math.cos(z * 0.031) * 1.5, z);

export function createWarp({ width, height, aspect }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(85, width / height, 0.05, 1000);
  scene.add(camera);
  const backdrop = makeBackdrop({ top: [0.0, 0.0, 0.02], bottom: [0.0, 0.0, 0.02], stars: 2.5 });
  scene.add(backdrop);

  const RINGS = 90, SP = 2.2;
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(3.1, 0.04, 6, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), RINGS);
  rings.frustumCulled = false;
  scene.add(rings);
  // Halkaların arasına panel dilimleri: tünele hacim verir.
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.03, 1.4), new THREE.MeshBasicMaterial({ toneMapped: false }), RINGS * 2);
  panels.frustumCulled = false;
  scene.add(panels);

  const STREAKS = 800, L = 140;
  const rand = mulberry32(99);
  const streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.009, 0.009, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), STREAKS);
  streaks.frustumCulled = false;
  const sd = [];
  const col = new THREE.Color();
  for (let i = 0; i < STREAKS; i++) {
    sd.push({ a: rand() * 6.283, r: 0.5 + Math.pow(rand(), 0.7) * 2.4, off: rand() * L, len: 0.6 + rand() * 3.5 });
    const k = rand();
    col.copy(k < 0.5 ? C.cyan : k < 0.8 ? new THREE.Color(1, 1, 1) : C.magenta).multiplyScalar(0.25 + rand() * rand() * 2.2);
    streaks.setColorAt(i, col);
  }
  scene.add(streaks);

  const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), toneMapped: false }));
  scene.add(glow);

  const caption = new Caption(camera, { title: 'FRAME-PERFECT', sub: 'every frame = f(t) · deterministic · seekable · parallel', aspect, accent: C.amber });
  const dummy = new THREE.Object3D();
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
  const palette = [C.cyan, C.magenta, C.violet];

  return {
    scene, camera,
    update({ frame, beat, duration }) {
      const t = frame / FPS;
      const kick = frame >= 0 ? beatPulse(beat, 5) : 0;
      // Kat edilen mesafe: hızlanarak.
      const dist = 26 * t + 5.5 * t * t + 40;
      const camZ = -dist;
      center(camZ, p0);
      camera.position.copy(p0);
      center(camZ - 9, p1);
      camera.lookAt(p1);
      camera.rotation.z += Math.sin(t * 0.9) * 0.35 + t * 0.12;
      camera.fov = interpolate(frame, [0, duration], [78, 104], { easing: Easing.inCubic }) + kick * 3;
      camera.updateProjectionMatrix();
      backdrop.position.copy(p0);

      const k0 = Math.floor(dist / SP);
      for (let j = 0; j < RINGS; j++) {
        const k = k0 + j;
        const z = -k * SP;
        center(z, dummy.position);
        dummy.rotation.set(0, 0, k * 0.09 + t * 0.25);
        const far = 1 - j / RINGS;
        const wave = Math.exp(-fract((k - beat * 14) / 28) * 28 * 0.35); // vuruşla tünel boyunca akan ışık
        const s = 1 + 0.08 * Math.sin(k * 0.7) + kick * 0.03;
        dummy.scale.set(s, s, 1);
        dummy.updateMatrix();
        rings.setMatrixAt(j, dummy.matrix);
        col.copy(palette[k % 3]).multiplyScalar((0.45 + wave * 3.2) * far * far);
        rings.setColorAt(j, col);

        for (let q = 0; q < 2; q++) {
          const side = Math.floor(hash1(k * 3.1 + q * 7.7) * 6);
          const a = (side / 6) * Math.PI * 2 + Math.PI / 6 + k * 0.09 + t * 0.25;
          center(z + SP / 2, dummy.position);
          dummy.position.x += Math.cos(a) * 2.68;
          dummy.position.y += Math.sin(a) * 2.68;
          dummy.rotation.set(0, 0, a + Math.PI / 2);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          panels.setMatrixAt(j * 2 + q, dummy.matrix);
          col.copy(palette[(k + q) % 3]).multiplyScalar((0.06 + wave * 1.1 * hash1(k + q)) * far * far);
          panels.setColorAt(j * 2 + q, col);
        }
      }
      rings.instanceMatrix.needsUpdate = panels.instanceMatrix.needsUpdate = true;
      rings.instanceColor.needsUpdate = panels.instanceColor.needsUpdate = true;

      const stretch = 1 + t * 1.1;
      for (let i = 0; i < STREAKS; i++) {
        const s = sd[i];
        const rel = (((s.off - dist) % L) + L) % L;
        const z = camZ - rel;
        center(z, dummy.position);
        dummy.position.x += Math.cos(s.a) * s.r;
        dummy.position.y += Math.sin(s.a) * s.r;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, s.len * stretch);
        dummy.updateMatrix();
        streaks.setMatrixAt(i, dummy.matrix);
      }
      streaks.instanceMatrix.needsUpdate = true;

      // Tünelin ucundaki ışık: sona doğru her şeyi yutar.
      center(camZ - 170, glow.position);
      const g = interpolate(frame, [0, duration * 0.6, duration + 10], [1.6, 4, 70], { easing: Easing.inCubic, extrapolate: 'extend' });
      glow.scale.setScalar(g);
      glow.material.color.setRGB(0.9, 1.1, 1.6).multiplyScalar(1 + (frame / duration) * 2.5);
      caption.update(frame, duration);
    },
  };
}
