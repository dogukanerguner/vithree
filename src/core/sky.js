import * as THREE from 'three';

/**
 * Degrade + yıldızlı gökyüzü küresi. Renkler doğrusal [r, g, b].
 * milky: samanyolu — { at: [x, y, z], along: [x, y, z], strength, seed }; kuşak `at` yönünden geçen ve `along` yönünde uzanan büyük çemberdir.
 */
export function skyDome({ top = [0.02, 0.02, 0.07], bottom = [0, 0, 0.01], glow = [0, 0, 0], glowPow = 6, stars = 1, milky = null } = {}) {
  const at = milky && new THREE.Vector3(...(milky.at ?? [0, 0.2, -1])).normalize(), pole = milky && at.clone().cross(new THREE.Vector3(...(milky.along ?? [1, 1, 0]))).normalize();
  const mat = new THREE.ShaderMaterial({
    defines: milky ? { MILKY: 1 } : {},
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTop: { value: new THREE.Vector3(...top) },
      uBottom: { value: new THREE.Vector3(...bottom) },
      uGlow: { value: new THREE.Vector3(...glow) },
      uGlowPow: { value: glowPow },
      uStars: { value: stars },
      ...(milky && { uPole: { value: pole }, uHeart: { value: at }, uMilky: { value: new THREE.Vector2(milky.strength ?? 1, milky.seed ?? 0) } }),
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uTop, uBottom, uGlow; uniform float uGlowPow, uStars;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      #ifdef MILKY
      uniform vec3 uPole, uHeart; uniform vec2 uMilky;
      float mh(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float mn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
        return mix(mix(mix(mh(i), mh(i + e.yxx), f.x), mix(mh(i + e.xyx), mh(i + e.yyx), f.x), f.y), mix(mix(mh(i + e.xxy), mh(i + e.yxy), f.x), mix(mh(i + e.xyy), mh(i + e.yyy), f.x), f.y), f.z); }
      float mf(vec3 p){ return 0.5 * mn(p) + 0.27 * mn(p * 2.1 + 5.3) + 0.15 * mn(p * 4.3 + 11.7) + 0.08 * mn(p * 8.9 + 3.1); }
      /* Samanyolu: bulutlu bir kuşak, ortasında koyu toz damarları, yüreğinde sıcak bir parlaklık. */
      vec3 milky(vec3 d){
        vec3 s = d + uMilky.y * 0.37; float b = dot(d, uPole) + 0.10 * (mf(s * 3.0) - 0.5), w = exp(-b * b / 0.030);
        if (w < 0.004) return vec3(0.0);
        float cl = mf(s * 7.0 + 2.0), vein = smoothstep(0.50, 0.64, mf(s * vec3(8.0, 11.0, 8.0) + 19.0)) * exp(-b * b / 0.006), heart = smoothstep(0.55, 1.0, dot(d, uHeart));
        float g = w * smoothstep(0.24, 0.78, cl) * (1.0 - 0.8 * vein);
        return uMilky.x * g * mix(vec3(0.17, 0.22, 0.50), vec3(0.62, 0.42, 0.50), clamp(heart * exp(-b * b / 0.010) + 0.35 * (cl - 0.5), 0.0, 1.0));
      }
      #endif
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uBottom, uTop, smoothstep(-0.6, 0.9, d.y));
        col += uGlow * pow(max(1.0 - abs(d.y), 0.0), uGlowPow);
        #ifdef MILKY
        col += milky(d) * smoothstep(-0.02, 0.16, d.y);
        #endif
        vec3 q = d * 140.0; vec3 id = floor(q); float r = hash(id);
        float s = step(0.997, r) * smoothstep(0.45, 0.0, length(fract(q) - 0.5));
        col += s * uStars * (0.4 + 2.0 * fract(r * 91.7)) * mix(vec3(0.6, 0.8, 1.0), vec3(1.0, 0.8, 0.7), fract(r * 37.1));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  return mesh;
}
