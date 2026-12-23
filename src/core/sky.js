import * as THREE from 'three';

/** Degrade + yıldızlı gökyüzü küresi. Renkler doğrusal [r, g, b]. */
export function skyDome({ top = [0.02, 0.02, 0.07], bottom = [0, 0, 0.01], glow = [0, 0, 0], glowPow = 6, stars = 1 } = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uTop: { value: new THREE.Vector3(...top) },
      uBottom: { value: new THREE.Vector3(...bottom) },
      uGlow: { value: new THREE.Vector3(...glow) },
      uGlowPow: { value: glowPow },
      uStars: { value: stars },
    },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uTop, uBottom, uGlow; uniform float uGlowPow, uStars;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uBottom, uTop, smoothstep(-0.6, 0.9, d.y));
        col += uGlow * pow(1.0 - abs(d.y), uGlowPow);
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
