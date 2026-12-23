// Sahne 5 — "Chrome": font taslağından üretilmiş gerçek 3B yazı, PBR krom, dönen neon ortam yansımaları.
// Zemin yansıması eski bir numara: tüm içerik y ekseninde aynalanıp yarı saydam zeminin altına konur.
import * as THREE from 'three';
import { text3d, textPlane, Hud, spring, beatPulse, interpolate, Easing, mulberry32, clamp, smoothstep } from 'vithree';
import { makeBackdrop, C, FPS } from '../shared.js';

const FLOOR_Y = -1.98;

function neonEnvironment(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0.004, 0.004, 0.012);
  const add = (w, h, color, k, pos, lookAtCenter = true) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos);
    if (lookAtCenter) m.lookAt(0, pos[1], 0);
    else m.rotation.x = Math.PI / 2;
    s.add(m);
  };
  const white = new THREE.Color(1, 1, 1);
  const colors = [C.cyan, white, C.magenta, C.violet, white, C.amber, C.cyan, C.magenta, white, C.violet];
  colors.forEach((c, i) => {
    const a = (i / colors.length) * Math.PI * 2;
    add(i % 3 === 1 ? 0.5 : 1.3, 11, c, c === white ? 1.5 : 2.2, [Math.cos(a) * 9, 1.5, Math.sin(a) * 9]);
  });
  add(9, 3, white, 1.2, [0, 9, 0], false);
  add(16, 0.35, C.cyan, 3, [0, -3.5, -9]);
  add(16, 0.35, C.magenta, 3, [0, -3.5, 9]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(s, 0.01).texture;
  pmrem.dispose();
  return tex;
}

export function createChrome({ renderer, width, height, fonts }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 1000);
  scene.add(camera);
  scene.add(makeBackdrop({ top: [0.006, 0.006, 0.025], bottom: [0.0, 0.0, 0.006], glow: [0.035, 0.008, 0.08], glowPow: 7, stars: 0.8 }));
  scene.environment = neonEnvironment(renderer);

  const chrome = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.82, 0.88, 1.0), metalness: 1, roughness: 0.16, envMapIntensity: 1.0 });
  const pink = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(1.0, 0.13, 0.46), metalness: 1, roughness: 0.12, envMapIntensity: 1.5, emissive: new THREE.Color(0.1, 0.0, 0.03) });
  const tubeMats = [C.cyan, C.magenta, C.violet, C.amber].map((c) => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(2.6), toneMapped: false }));
  const opts = { size: 1.55, depth: 0.5, bevel: 0.035, curveSegments: 10, letterSpacing: -0.01 };

  // İçerik iki kez kurulur: gerçek + ayna görüntüsü. İkisi de aynı fonksiyonla canlandırılır.
  function buildContent() {
    const rand = mulberry32(5);
    const group = new THREE.Group();
    const line1 = text3d(fonts.black, 'CODE IN.', chrome, opts);
    const line2 = text3d(fonts.black, 'VIDEO OUT.', pink, opts);
    line1.position.y = 0.3;
    line2.position.y = -1.6;
    group.add(line1, line2);

    const tubes = [];
    for (let i = 0; i < 16; i++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8).translate(0, 0.5, 0), tubeMats[i % 4]);
      tube.userData = { x: (i - 7.5) * 1.8 + (rand() - 0.5), h: 3 + rand() * 6, ph: rand() * 6.28 };
      tube.position.set(tube.userData.x, FLOOR_Y, -6 - rand() * 7);
      tubes.push(tube);
      group.add(tube);
    }
    const od = Array.from({ length: 70 }, () => ({ x: (rand() - 0.5) * 19, y: rand() * 5.2 - 1.3, z: (rand() - 0.5) * 9 - 0.5, s: 0.05 + rand() * rand() * 0.3, ph: rand() * 6.28 }))
      .filter((o) => Math.abs(o.z) > 1.2 || Math.abs(o.x) > 6.6);
    const orbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 16), chrome, od.length);
    group.add(orbs);

    const dummy = new THREE.Object3D();
    const letters = (g, frame, start) => {
      for (const m of g.children) {
        const f = frame - start - m.userData.i * 2.5;
        const s = spring({ frame: f, fps: FPS, stiffness: 170, damping: 13 });
        const sr = spring({ frame: f, fps: FPS, stiffness: 90, damping: 14 });
        m.scale.setScalar(Math.max(0.0001, s));
        m.rotation.x = (1 - sr) * -2.4;
        m.rotation.y = (1 - sr) * 1.2;
        m.position.y = (1 - s) * 1.6;
        m.visible = f > 0;
      }
    };
    return {
      group,
      update(frame, t, kick) {
        letters(line1, frame, 2);
        letters(line2, frame, 60);
        line1.scale.setScalar(1 + kick * 0.025);
        line2.scale.setScalar(1 + kick * 0.025);
        for (const tube of tubes) {
          const u = tube.userData;
          const grow = spring({ frame: frame - 6 - u.ph * 6, fps: FPS, stiffness: 60, damping: 14 });
          tube.position.x = u.x + Math.sin(t * 0.6 + u.ph) * 0.5;
          tube.scale.set(1 + kick * 0.9, Math.max(0.001, u.h * grow), 1 + kick * 0.9);
        }
        od.forEach((o, i) => {
          dummy.position.set(o.x + Math.sin(t * 0.5 + o.ph) * 0.3, o.y + Math.sin(t * 0.8 + o.ph * 2) * 0.35, o.z);
          dummy.scale.setScalar(o.s * (1 + kick * 0.15));
          dummy.updateMatrix();
          orbs.setMatrixAt(i, dummy.matrix);
        });
        orbs.instanceMatrix.needsUpdate = true;
      },
    };
  }

  const real = buildContent();
  const mirror = buildContent();
  mirror.group.scale.y = -1;
  mirror.group.position.y = 2 * FLOOR_Y;
  scene.add(real.group, mirror.group);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.004, 0.004, 0.012), transparent: true, opacity: 0.92 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.renderOrder = 10;
  scene.add(floor);

  const hud = new Hud(camera, 4);
  const sub = textPlane('headless chrome  →  webgl  →  ffmpeg  →  mp4', { font: '500 72px "JetBrains Mono"', size: 0.052, color: '#c9d3ff', intensity: 1.0, hud: true });
  sub.position.set(0, -0.86, 0);
  hud.add(sub);

  return {
    scene, camera,
    update({ frame, beat, duration }) {
      const t = frame / FPS;
      const kick = frame >= 0 ? beatPulse(beat, 5) : 0;
      real.update(frame, t, kick);
      mirror.update(frame, t, kick);
      scene.environmentRotation.y = t * 1.3 + 0.4;
      pink.emissiveIntensity = 0.5 + kick * 1.5;

      const p = interpolate(frame, [0, duration], [0, 1], { easing: Easing.inOutSine });
      const ang = -0.62 + p * 1.1;
      const dist = 13.4 - p * 1.8 - kick * 0.12;
      camera.position.set(Math.sin(ang) * dist, -0.3 + p * 1.5, Math.cos(ang) * dist);
      camera.lookAt(0, -0.8, 0);
      hud.sync();
      sub.material.opacity = clamp(spring({ frame: frame - 95, fps: FPS, stiffness: 120, damping: 20 })) * (1 - smoothstep(duration - 24, duration - 8, frame));
    },
  };
}
