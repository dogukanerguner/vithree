// Sahne 3 — "Grid": 9216 sütunluk şehir; yükseklikler müziğin o karedeki FFT bantlarından gelir.
import * as THREE from 'three';
import { SNOISE, PALETTE, beatPulse, interpolate, Easing, noise1, BAND_COUNT } from 'vithree';
import { makeBackdrop, Caption, C, FPS } from '../shared.js';

export function createGrid({ width, height, aspect }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 1000);
  scene.add(camera);
  scene.add(makeBackdrop({ top: [0.01, 0.01, 0.05], bottom: [0.0, 0.0, 0.01], glow: [0.22, 0.02, 0.2], glowPow: 16, stars: 1.4 }));

  const N = 96, SP = 0.5;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uKick: { value: 0 }, uBands: { value: new Float32Array(BAND_COUNT) }, uCam: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      uniform float uTime, uKick;
      uniform float uBands[${BAND_COUNT}];
      varying vec2 vUv; varying float vH, vTop, vFog; varying vec3 vWorld;
      ${SNOISE}
      void main() {
        vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float d = length(c.xz);
        float bi = clamp(d / 22.0, 0.0, 1.0) * ${BAND_COUNT - 1}.0;
        int i0 = int(floor(bi)); int i1 = min(i0 + 1, ${BAND_COUNT - 1});
        float band = mix(uBands[i0], uBands[i1], fract(bi));
        float n = snoise(vec3(c.xz * 0.11, uTime * 0.22)) * 0.5 + 0.5;
        float n2 = snoise(vec3(c.xz * 0.9, uTime * 0.5 + 10.0)) * 0.5 + 0.5;
        float h = 0.06 + n * n * 1.3 + band * band * (0.8 + n2 * 4.2);
        h += uKick * 1.6 * exp(-d * 0.22);
        h *= smoothstep(1.2, 2.6, d);          // merkezde açıklık
        vec3 p = position; p.xz *= ${SP * 0.84}; p.y *= max(h, 0.02);
        vUv = uv; vH = h; vTop = step(0.5, normal.y);
        vec4 wp = modelMatrix * vec4(p + vec3(c.x, 0.0, c.z), 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCam; uniform float uKick;
      varying vec2 vUv; varying float vH, vTop; varying vec3 vWorld;
      ${PALETTE}
      void main() {
        float dd = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0;
        float w = fwidth(dd);
        float line = smoothstep(0.86 - w, 0.86 + w, dd);
        float hh = min(vH, 4.5);
        vec3 pal = mix(vec3(0.03, 0.42, 1.0), vec3(1.0, 0.12, 0.58), smoothstep(0.35, 2.0, hh));
        pal = mix(pal, vec3(1.0, 0.72, 0.3), smoothstep(2.2, 4.5, hh));
        vec3 col = vec3(0.004, 0.005, 0.014);
        col += pal * line * (0.3 + hh * 0.42);
        col += pal * vTop * (0.02 + hh * hh * 0.045);
        col += pal * (1.0 - vTop) * smoothstep(0.4, 1.0, vUv.y) * 0.05 * hh;
        float fog = exp(-distance(vWorld, uCam) * 0.045);
        col = mix(vec3(0.012, 0.003, 0.018), col, fog);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, N * N);
  const m = new THREE.Matrix4();
  for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) mesh.setMatrixAt(x * N + z, m.makeTranslation((x - N / 2 + 0.5) * SP, 0, (z - N / 2 + 0.5) * SP));
  mesh.frustumCulled = false;
  scene.add(mesh);

  // Merkezde süzülen jiroskop halkaları.
  const gyro = new THREE.Group();
  const rings = [C.cyan, C.magenta, C.amber].map((col, i) => {
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(1.0 + i * 0.3, 0.022, 12, 160),
      new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.4), toneMapped: false }),
    );
    gyro.add(r);
    return r;
  });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.9, 2.4), toneMapped: false });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), coreMat);
  gyro.add(core);
  gyro.position.y = 3.2;
  scene.add(gyro);

  const caption = new Caption(camera, { title: 'AUDIO-REACTIVE', sub: 'music synthesized in code · FFT sampled per frame', aspect, accent: C.magenta });

  return {
    scene, camera,
    update({ frame, beat, audio, duration }) {
      const t = frame / FPS;
      const kick = frame >= 0 ? beatPulse(beat, 5) : 0;
      mat.uniforms.uTime.value = t;
      mat.uniforms.uKick.value = kick;
      if (audio) mat.uniforms.uBands.value.set(audio.bands);

      rings.forEach((r, i) => {
        r.rotation.set(t * (0.9 + i * 0.35) + i, t * (0.6 - i * 0.25) + i * 2, 0);
        r.scale.setScalar(1 + kick * 0.14);
      });
      core.scale.setScalar(1 + kick * 0.8);
      gyro.position.y = 3.2 + Math.sin(t * 1.3) * 0.15;

      const p = interpolate(frame, [0, duration], [0, 1], { easing: Easing.inOutSine });
      const ang = -0.75 + p * 1.1;
      const dist = 19 - p * 8;
      camera.position.set(Math.sin(ang) * dist, 6.2 - p * 3.0 + noise1(t * 0.8, 5) * 0.08, Math.cos(ang) * dist);
      camera.lookAt(0, 1.9, 0);
      camera.rotation.z += 0.05 * Math.sin(t * 0.5 + 1);
      camera.fov = 55 - kick * 1.6;
      camera.updateProjectionMatrix();
      mat.uniforms.uCam.value.copy(camera.position);
      caption.update(frame, duration);
    },
  };
}
