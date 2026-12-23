// Sahne 2 — "Core": gürültüyle biçim değiştiren yanardöner küre + yörüngede 1400 metal parça.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SNOISE, PALETTE, mulberry32, beatPulse, interpolate, Easing, noise1 } from 'vithree';
import { makeBackdrop, Caption, C, FPS } from '../shared.js';

export function createCore({ renderer, width, height, aspect }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  scene.add(camera);
  scene.add(makeBackdrop({ top: [0.03, 0.015, 0.09], bottom: [0.0, 0.004, 0.02], glow: [0.1, 0.02, 0.14], glowPow: 4 }));

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const blobMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPulse: { value: 0 }, uAmp: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uPulse, uAmp;
      varying vec3 vN, vPos; varying float vDisp;
      ${SNOISE}
      float disp(vec3 p) {
        float n = snoise(p * 1.05 + vec3(0.0, uTime * 0.35, uTime * 0.2)) * 0.5;
        n += snoise(p * 2.1 - vec3(uTime * 0.5, 0.0, uTime * 0.15)) * 0.13;
        n += snoise(p * 4.5 + uTime * 0.7) * 0.025 * (1.0 + uPulse * 3.0);
        return n * uAmp + uPulse * 0.1;
      }
      void main() {
        vec3 n = normalize(position);
        vec3 t = normalize(cross(n, abs(n.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 b = cross(n, t);
        float e = 0.012, R = 1.45;
        float d0 = disp(n);
        vec3 n1 = normalize(n + t * e), n2 = normalize(n + b * e);
        vec3 p0 = n * (R + d0), p1 = n1 * (R + disp(n1)), p2 = n2 * (R + disp(n2));
        vec3 nn = normalize(cross(p1 - p0, p2 - p0));
        if (dot(nn, n) < 0.0) nn = -nn;
        vDisp = d0;
        vec4 wp = modelMatrix * vec4(p0, 1.0);
        vPos = wp.xyz;
        vN = normalize(mat3(modelMatrix) * nn);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPulse;
      varying vec3 vN, vPos; varying float vDisp;
      ${PALETTE}
      void main() {
        vec3 V = normalize(cameraPosition - vPos), N = normalize(vN);
        float ndv = max(dot(N, V), 0.0);
        float fres = pow(1.0 - ndv, 3.0);
        vec3 R = reflect(-V, N);
        // Sahte stüdyo ortamı: gök degradesi + neon şeritler + iki ana ışık.
        vec3 env = mix(vec3(0.01, 0.01, 0.04), vec3(0.10, 0.22, 0.75), smoothstep(-0.3, 1.0, R.y));
        env += vec3(1.0, 0.25, 0.65) * pow(max(0.0, sin(R.y * 7.0 + R.x * 2.5 + uTime * 0.7)), 14.0) * 1.1;
        env += vec3(0.35, 0.9, 1.0) * pow(max(dot(R, normalize(vec3(0.6, 0.55, 0.55))), 0.0), 60.0) * 3.5;
        env += vec3(1.0, 0.55, 0.25) * pow(max(dot(R, normalize(vec3(-0.75, 0.15, 0.3))), 0.0), 24.0) * 1.4;
        vec3 irid = palette(fres * 1.3 + vDisp * 1.1 + uTime * 0.06, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67));
        vec3 col = mix(vec3(0.012, 0.008, 0.035), irid * 0.22, fres);
        col += env * (0.22 + 0.78 * fres) * mix(vec3(1.0), irid * 1.6, 0.45);
        col += irid * pow(fres, 1.5) * (0.9 + uPulse * 1.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 96), blobMat);
  scene.add(blob);

  // Yörüngedeki parçalar.
  const COUNT = 1400;
  const rand = mulberry32(42);
  const shards = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.28, envMapIntensity: 0.38 }),
    COUNT,
  );
  const seeds = [];
  const tint = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const belt = rand() < 0.72 ? 0 : 1;
    seeds.push({
      r: 2.5 + Math.pow(rand(), 1.6) * 3.6, ph: rand() * Math.PI * 2, y: (rand() - 0.5) * (belt ? 0.5 : 0.28),
      s: 0.02 + Math.pow(rand(), 3) * 0.085, spin: (rand() - 0.5) * 4, belt, ax: rand() * 6.28,
    });
    const k = rand();
    tint.copy(k < 0.45 ? C.cyan : k < 0.8 ? C.magenta : C.amber).lerp(new THREE.Color(1, 1, 1), rand() * 0.45);
    shards.setColorAt(i, tint);
  }
  scene.add(shards);
  const glints = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    120,
  );
  for (let i = 0; i < 120; i++) glints.setColorAt(i, (i % 2 ? C.cyan : C.magenta).clone().multiplyScalar(1.8));
  scene.add(glints);

  scene.add(new THREE.PointLight(0x66ccff, 7, 30).translateX(4).translateY(3).translateZ(4));
  scene.add(new THREE.PointLight(0xff3388, 5, 30).translateX(-5).translateY(-1).translateZ(-3));

  const caption = new Caption(camera, { title: 'REAL 3D', sub: 'any three.js scene · shaders · PBR · instancing', aspect });
  const dummy = new THREE.Object3D();
  const tilt = new THREE.Euler(0.5, 0, 0.35);

  return {
    scene, camera,
    update({ frame, beat, duration }) {
      const t = frame / FPS;
      const pulse = frame >= 0 ? beatPulse(beat, 5) : 0;
      blobMat.uniforms.uTime.value = t + 3;
      blobMat.uniforms.uPulse.value = pulse;
      blobMat.uniforms.uAmp.value = 0.85 + 0.25 * Math.sin(t * 0.8);
      blob.rotation.y = t * 0.25;

      const grow = interpolate(frame, [-10, 40], [0.55, 1], { easing: Easing.outBack });
      blob.scale.setScalar(grow);
      for (let i = 0; i < COUNT; i++) {
        const s = seeds[i];
        const a = s.ph + (t + 20) * (1.5 / Math.pow(s.r, 1.3));
        const r = s.r * (1 + pulse * 0.05) * (0.3 + 0.7 * grow);
        dummy.position.set(Math.cos(a) * r, s.y + Math.sin(a * 3 + s.ax) * 0.05, Math.sin(a) * r);
        if (s.belt) dummy.position.applyEuler(tilt);
        dummy.rotation.set(s.ax + t * s.spin, s.ax * 2 + t * s.spin * 0.7, 0);
        dummy.scale.setScalar(s.s * (1 + pulse * 0.25));
        dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
        if (i < 120) {
          dummy.scale.setScalar(s.s * 0.45);
          dummy.position.multiplyScalar(1.12).applyEuler(tilt);
          dummy.updateMatrix();
          glints.setMatrixAt(i, dummy.matrix);
        }
      }
      shards.instanceMatrix.needsUpdate = true;
      glints.instanceMatrix.needsUpdate = true;

      const ang = 0.5 - t * 0.22;
      const dist = interpolate(frame, [0, duration], [8.2, 6.2], { easing: Easing.outCubic }) - pulse * 0.12;
      camera.position.set(Math.sin(ang) * dist, 1.3 + noise1(t * 0.5, 3) * 0.2, Math.cos(ang) * dist);
      camera.lookAt(0, -0.15, 0);
      camera.rotation.z += 0.06 * Math.sin(t * 0.6);
      caption.update(frame, duration);
    },
  };
}
