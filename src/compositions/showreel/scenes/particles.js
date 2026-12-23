// Sahne 6 — "Particles": 320.000 nokta, tek vertex shader.
// galaksi → tekilliğe çöküş → patlama → logo. Hiç keyframe yok; her şey t'nin fonksiyonu.
import * as THREE from 'three';
import { SNOISE, sampleTextPoints, textLetters, textPlane, mulberry32, spring, beatPulse, interpolate, Easing, noise1, clamp, smoothstep } from 'vithree';
import { makeBackdrop, Caption, C, FPS, BAR } from '../shared.js';

const COUNT = 320000;
const LOGO_SHARE = 0.74;
const DROP = 2 * BAR; // sahne içi kare: final drop
const HIT = 5 * BAR; // son vuruş

export function createParticles({ width, height, aspect }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
  scene.add(camera);
  scene.add(makeBackdrop({ top: [0.008, 0.008, 0.035], bottom: [0.0, 0.0, 0.008], stars: 1.2 }));

  const rand = mulberry32(2026);
  const LOGO_W = 9.4;
  const nLogo = Math.floor(COUNT * LOGO_SHARE);
  const { points } = sampleTextPoints('VITHREE', nLogo, rand, { font: '900 300px Inter', letterSpacing: 0.02 });
  const seed = new Float32Array(COUNT * 4), target = new Float32Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    seed.set([rand(), rand(), rand(), rand()], i * 4);
    if (i < nLogo) target.set([points[i * 2] * LOGO_W, points[i * 2 + 1] * LOGO_W + 0.55, (rand() - 0.5) * 0.22, 1], i * 4);
    else target.set([0, 0, 0, 0], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geo.setAttribute('aTarget', new THREE.BufferAttribute(target, 4));

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 }, uCollapse: { value: 0 }, uSince: { value: -1 }, uPulse: { value: 0 }, uShock: { value: 0 },
      uPx: { value: height / (2 * Math.tan(THREE.MathUtils.degToRad(20))) }, uIn: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed, aTarget;
      uniform float uTime, uCollapse, uSince, uPulse, uShock, uPx, uIn;
      varying vec3 vColor; varying float vAlpha;
      ${SNOISE}
      vec3 rdir(vec4 s) { float z = s.x * 2.0 - 1.0, a = s.y * 6.2831853, r = sqrt(1.0 - z * z); return vec3(r * cos(a), r * sin(a), z); }
      void main() {
        // 1) Galaksi: üç kollu sarmal, merkeze yakın olan hızlı döner.
        float r = pow(aSeed.x, 1.1) * 6.8 + 0.05;
        float arm = floor(aSeed.y * 3.0) / 3.0 * 6.2831853;
        float spread = (aSeed.z - 0.5) * (aSeed.w - 0.5) * 4.0;
        float ang = arm + r * 0.75 + spread * (1.6 - r * 0.12) + uTime * (0.9 / (0.6 + r * 0.35)) + uCollapse * (5.0 + 6.0 / (0.5 + r));
        float k = 1.0 - uCollapse;
        vec3 gal = vec3(cos(ang) * r, (aSeed.w - 0.5) * 0.9 * exp(-r * 0.25), sin(ang) * r) * (k * k * 0.985 + 0.015 * k);
        vec3 galCol = mix(vec3(1.0, 0.72, 0.42), mix(vec3(0.25, 0.5, 1.0), vec3(0.95, 0.25, 0.75), step(0.78, aSeed.z)), smoothstep(0.3, 4.5, r));
        galCol *= 1.0 + 1.4 * exp(-r * 0.9);
        galCol = mix(galCol, vec3(1.3, 1.2, 1.1), uCollapse * 0.7);

        vec3 p = gal; vec3 col = galCol; float size = 0.036 * (0.5 + aSeed.w); float alpha = 0.3 * uIn;

        if (uSince >= 0.0) {
          // 2) Patlama: her parçacık kendi yönüne fırlar, sürtünmeyle yavaşlar.
          vec3 d = rdir(aSeed.zwxy);
          float reach = (2.5 + aSeed.x * 8.5) * (0.45 + 1.1 * abs(snoise(d * 2.2)));
          vec3 burst = d * reach * (1.0 - exp(-uSince * (3.5 + aSeed.y * 3.0)));
          burst += vec3(snoise(d * 2.0 + uSince * 0.2), snoise(d * 2.0 + 7.0 + uSince * 0.2), snoise(d * 2.0 + 13.0)) * 0.5 * min(uSince, 1.0);
          float ca = uSince * 0.12, cs = cos(ca), sn = sin(ca);
          burst.xz = mat2(cs, -sn, sn, cs) * burst.xz;
          vec3 hue = mix(vec3(0.15, 0.75, 1.0), vec3(1.0, 0.2, 0.62), aSeed.y);
          p = burst; col = mix(vec3(1.6, 1.3, 1.0), hue, clamp(uSince * 1.3, 0.0, 1.0));
          alpha = mix(0.6, 0.16, clamp(uSince * 0.7, 0.0, 1.0));
          if (aTarget.w > 0.5) {
            // 3) Logo: kademeli olarak hedef noktasına oturur.
            float f = smoothstep(0.0, 1.0, clamp((uSince - 0.18 - aSeed.z * 0.75) / 0.7, 0.0, 1.0));
            f = 1.0 - pow(1.0 - f, 3.0);
            vec3 t = aTarget.xyz;
            t.z += sin(t.x * 1.6 - uTime * 2.2) * 0.07;
            t += vec3(snoise(vec3(t.xy * 3.0, uTime * 0.4)), snoise(vec3(t.yx * 3.0, uTime * 0.4 + 5.0)), 0.0) * 0.012;
            vec3 away = normalize(vec3(t.xy - vec2(0.0, 0.55), 0.25) + d * 0.6);
            t += away * (uPulse * 0.05 * aSeed.x + uShock * (0.25 + aSeed.y * 1.6));
            p = mix(burst, t, f);
            float gx = clamp(t.x / ${(LOGO_W).toFixed(1)} + 0.5, 0.0, 1.0);
            vec3 logoCol = mix(vec3(0.15, 0.8, 1.0), vec3(1.0, 0.2, 0.62), smoothstep(0.15, 0.85, gx + (aSeed.x - 0.5) * 0.25));
            logoCol = mix(logoCol, vec3(1.0), 0.1 + uPulse * 0.12) * 1.15;
            col = mix(col, logoCol, f);
            alpha = mix(alpha, 0.36 + uPulse * 0.07, f);
            size = mix(size, 0.03 * (0.6 + aSeed.w * 0.8), f);
          }
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float px = size * uPx / max(-mv.z, 0.1);
        gl_PointSize = max(px, 1.2);
        vAlpha = alpha * min(1.0, px * px / 1.44);
        vColor = col;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.12, d) * vAlpha;
        gl_FragColor = vec4(vColor * a, a);
      }`,
  });
  const cloud = new THREE.Points(geo, mat);
  cloud.frustumCulled = false;
  scene.add(cloud);

  const caption = new Caption(camera, { title: 'GPU PARTICLES', sub: '320,000 points · one vertex shader · zero keyframes', aspect, accent: C.violet, start: 22 });

  // Final yazıları (logonun altında, dünya uzayında).
  const tag = textLetters('THE THREE.JS VIDEO FRAMEWORK', { font: '700 120px Inter', size: 0.36, letterSpacing: 0.22, color: '#ffffff', intensity: 0.98 });
  tag.position.set(0, -1.35, 0);
  const cmd = textPlane('$ npm run render', { font: '500 96px "JetBrains Mono"', size: 0.3, color: '#5fd4ff', intensity: 1.15 });
  cmd.position.set(0, -2.25, 0);
  scene.add(tag, cmd);

  return {
    scene, camera,
    update({ frame, beat, duration }) {
      const t = frame / FPS;
      const since = (frame - DROP) / FPS;
      const live = frame >= DROP && frame < HIT;
      const u = mat.uniforms;
      u.uTime.value = t;
      u.uIn.value = smoothstep(-12, 30, frame);
      u.uCollapse.value = interpolate(frame, [130, DROP], [0, 1], { easing: Easing.inCubic });
      u.uSince.value = since;
      u.uPulse.value = live ? beatPulse(beat, 5) : 0;
      const hit = (frame - HIT) / FPS;
      u.uShock.value = hit >= 0 ? Math.exp(-hit * 2.2) * Math.sin(Math.min(hit * 9, Math.PI / 2)) * 0.5 + smoothstep(0.6, 2.0, hit) * 0.9 : 0;

      // Kamera: yukarıdan galaksi → çöküşte yakınlaşma → patlamayla geri savrulma → yavaş yörünge.
      const toFront = interpolate(frame, [170, DROP + 24], [0, 1], { easing: Easing.inOutCubic });
      const ga = 0.35 + t * 0.05;
      const gd = interpolate(frame, [0, DROP], [12.5, 7.5], { easing: Easing.inQuad });
      const gx = Math.sin(ga) * gd, gy = 5.6 - t * 0.5, gz = Math.cos(ga) * gd;
      const orbit = Math.sin(since * 0.35) * 0.16;
      const kickBack = Math.exp(-Math.max(since, 0) * 3.2);
      const fd = 12.3 - Math.min(Math.max(since, 0) * 0.16, 1.2) - kickBack * 3.5 + (hit > 0 ? hit * 0.35 : 0);
      const shake = (since >= 0 ? Math.exp(-since * 4) * 0.35 : 0) + (hit >= 0 ? Math.exp(-hit * 5) * 0.2 : 0);
      camera.position.set(
        THREE.MathUtils.lerp(gx, Math.sin(orbit) * fd, toFront) + noise1(t * 30, 1) * shake,
        THREE.MathUtils.lerp(gy, -0.25 + Math.sin(since * 0.5) * 0.15, toFront) + noise1(t * 30, 2) * shake,
        THREE.MathUtils.lerp(gz, Math.cos(orbit) * fd, toFront),
      );
      camera.lookAt(0, THREE.MathUtils.lerp(0, -0.35, toFront), 0);

      caption.update(frame, 175);
      const out = 1 - smoothstep(HIT + 55, HIT + 105, frame);
      for (const m of tag.children) {
        const s = spring({ frame: frame - (DROP + 70) - m.userData.i * 1.6, fps: FPS, stiffness: 150, damping: 18 });
        m.position.y = (1 - s) * -0.25;
        m.material.opacity = clamp(s * 1.5) * out;
      }
      const cs = spring({ frame: frame - (DROP + 150), fps: FPS, stiffness: 130, damping: 16 });
      cmd.scale.setScalar(0.8 + 0.2 * cs);
      cmd.material.opacity = clamp(cs * 1.4) * out * (0.75 + 0.25 * (live ? beatPulse(beat, 3) : 1));
    },
  };
}
