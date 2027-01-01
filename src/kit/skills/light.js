// Işık becerileri: gökyüzü ve environment map, ışık takımları, hareketli ışıklar, yumuşak gölge (PCSS), düzlem yansıması.
import * as THREE from 'three';
import { PERLIN } from './noise.js';
import { offGrid } from '../../core/finite.js';

/** Gökyüzü: kubbe, environment map, sis ve ışın izleyici aynı işlevi kullanır; renkler her yerde tutar. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSkyTop, uSkyMid, uSkyLow, uSkyGround, uSkySun, uSunDir; uniform float uSkyMix, uSkyStars;
vec3 skSkyK(vec3 d, float disc) {
  float y = d.y, s = max(dot(d, uSunDir), 0.0); vec3 c = mix(uSkyMid, uSkyTop, pow(clamp(y, 0.0, 1.0), 0.55)); c = mix(c, uSkyLow, exp(-max(y, 0.0) * 7.5) * (0.35 + 0.65 * pow(0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 2.0)));
  c += uSkySun * (0.05 * pow(s, 6.0) + disc * (0.16 * pow(s, 60.0) + 0.5 * pow(s, 900.0) + 5.0 * smoothstep(0.99972, 0.99986, s))); c = mix(c, uSkyGround, smoothstep(0.0, -0.08, y)); return mix(vec3(0.42, 0.43, 0.45), c, uSkyMix);
}
vec3 skSky(vec3 d) { return skSkyK(d, 1.0); }
/* Güneş diski ve halesi olmadan: sisin ve bulutun ortam ışığı bundan okunur. */ vec3 skAir(vec3 d) { return skSkyK(d, 0.0); }`;
export const SKIES = {
  studio: { top: '#8f949c', mid: '#a3a7ad', low: '#b8babd', ground: '#77797c', sun: [0, 0, 0], dir: [0.4, 0.8, 0.45], stars: 0 },
  day: { top: '#1f5fc4', mid: '#7fb4ea', low: '#dfeaf2', ground: '#6b6a64', sun: [6, 5.4, 4.6], dir: [0.45, 0.7, 0.35], stars: 0 },
  golden: { top: '#1c3f86', mid: '#7a86b4', low: '#ffa257', ground: '#4a3a34', sun: [9, 5.0, 2.2], dir: [0.5, 0.16, -0.8], stars: 0 },
  dusk: { top: '#0b1338', mid: '#3a3a78', low: '#ff7a4a', ground: '#1c1826', sun: [7, 2.9, 1.3], dir: [0.42, 0.10, -0.9], stars: 0.5 },
  night: { top: '#020413', mid: '#0a1130', low: '#26264e', ground: '#07070d', sun: [0.5, 0.65, 1.0], dir: [-0.4, 0.5, -0.6], stars: 1 },
};
const V3 = (c) => { if (Array.isArray(c)) return new THREE.Vector3(...c); const k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); };
export function skyUniforms(name = 'golden') {
  const s = typeof name === 'string' ? SKIES[name] : { ...SKIES.golden, ...name }; if (!s) throw new Error(`sky: unknown name "${name}" (allowed: ${Object.keys(SKIES).join(', ')})`);
  return { uSkyTop: { value: V3(s.top) }, uSkyMid: { value: V3(s.mid) }, uSkyLow: { value: V3(s.low) }, uSkyGround: { value: V3(s.ground) }, uSkySun: { value: V3(s.sun) }, uSunDir: { value: V3(s.dir).normalize() }, uSkyMix: { value: 1 }, uSkyStars: { value: s.stars } };
}
/** Gökyüzü kubbesi ve ondan pişen environment map. → { mesh, uniforms, bake(renderer) → doku } */
export function createSky(name) {
  const uniforms = skyUniforms(name), mat = new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD; void main() { vD = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * vD, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; ${PERLIN}${SKY_GLSL} void main() { vec3 d = normalize(vD), c = skSky(d); if (uSkyStars * uSkyMix > 0.0 && d.y > 0.0) { vec3 q = d * 210.0, h = hash33(q); float r = length(fract(q) - 0.25 - 0.5 * h.yzx); c += vec3(0.8, 0.9, 1.0) * uSkyStars * uSkyMix * step(0.987, h.x) * smoothstep(0.22, 0.0, r) * 1.6 * smoothstep(0.05, 0.5, d.y); } gl_FragColor = vec4(c, 1.0); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), mat); mesh.frustumCulled = false; mesh.renderOrder = -10;
  let pm = null, rt = null;
  return { mesh, uniforms, bake(renderer) { const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat); s.add(m); pm ??= new THREE.PMREMGenerator(renderer); rt?.dispose(); rt = pm.fromScene(s, 0, 0.1, 100, { position: offGrid(new THREE.Vector3()) }); return rt.texture; }, dispose() { rt?.dispose(); pm?.dispose(); } };
}

/** Işık takımları: [renk, güç, yön] listesi; ilki gölge düşürür. */
export const SKILL_RIGS = {
  studio: { ambient: ['#ffffff', '#9a948c', 0.7], lights: [['#fff4e6', 2.6, [3, 5, 4]], ['#bcd2ff', 0.8, [-5, 3, 2]], ['#ffffff', 1.6, [-2, 4, -5]]] },
  golden: { ambient: ['#7f9bd8', '#4a3526', 0.55], lights: [['#ffb473', 4.2, [5, 2.2, -8]], ['#8fb0ff', 0.7, [-5, 4, 5]], ['#ffd9b0', 0.8, [2, 3, 6]]] },
  neon: { ambient: ['#30306a', '#180c20', 0.5], lights: [['#6f8cff', 1.6, [4, 6, -4]], ['#ff3fa4', 1.3, [-6, 2, 2]], ['#22e0ff', 1.1, [6, 2, 3]]] },
  drama: { ambient: ['#20242e', '#0a0806', 0.35], lights: [['#fff0dc', 4.5, [4, 6, 1]], ['#5a78c8', 0.5, [-5, 2, -4]]] },
};
export function createLightRig(name = 'studio', { shadow = 2048, reach = 14, target = [0, 0.7, 0] } = {}) {
  const r = SKILL_RIGS[name]; if (!r) throw new Error(`lighting: unknown rig "${name}" (allowed: ${Object.keys(SKILL_RIGS).join(', ')})`);
  const group = new THREE.Group(), hemi = new THREE.HemisphereLight(r.ambient[0], r.ambient[1], r.ambient[2]); group.add(hemi);
  const lights = r.lights.map(([c, i, p], k) => { const l = new THREE.DirectionalLight(c, i); l.position.set(...p).normalize().multiplyScalar(60).add(new THREE.Vector3(...target)); l.target.position.set(...target); group.add(l, l.target); l.userData.full = i;
    if (!k) { l.castShadow = true; l.shadow.mapSize.setScalar(shadow); Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 160 }); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 1; } return l; });
  return { group, hemi, lights, key: lights[0], set(k) { hemi.intensity = r.ambient[2] * k; for (const l of lights) l.intensity = l.userData.full * k; } };
}

/** Hareketli ışıklar: zamanın saf işlevi olan yörüngelerde renkli noktasal ışıklar. */
export function createDynamicLights({ count = 4, colors = ['#ff2f7d', '#20d5ff', '#ffb020', '#8a5bff'], radius = 3, height = 1.2, wave = 0.55, speed = 0.5, power = 18, reach = 12, center = [0, 0, 0], bulbs = true } = {}) {
  const group = new THREE.Group(), list = Array.from({ length: count }, (_, i) => { const c = new THREE.Color(colors[i % colors.length]), l = new THREE.PointLight(c, power, reach, 1.8), b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 12), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(9) })); l.add(b); b.visible = bulbs; group.add(l); return { l, c, b }; });
  return { group, list, update(t, amount = 1) { list.forEach(({ l, b }, i) => { const a = t * speed * 6.283 * (i % 2 ? -0.8 : 1) + (i / count) * 6.283, r = radius * (1 + 0.16 * Math.sin(t * 0.9 + i * 2)); l.position.set(center[0] + Math.cos(a) * r, center[1] + height * (0.75 + wave * Math.sin(t * 1.3 + i * 1.7)), center[2] + Math.sin(a) * r); l.intensity = power * amount; b.scale.setScalar(Math.max(1e-3, amount)); }); } };
}

/**
 * Yumuşak gölge (PCSS): gölge, düşüren nesneden uzaklaştıkça yumuşar. three.js'in BASIC gölge işlevinin yerine geçer; o kipi başka kimse kullanmaz.
 * light.shadow.radius ışığın büyüklüğüdür (0: keskin). Her malzemede çalışır.
 */
export function softShadows(renderer) {
  const C = THREE.ShaderChunk, mark = 'float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;';
  if (!C.shadowmap_pars_fragment.includes('vithreePcss')) {
    const src = C.shadowmap_pars_fragment, i = src.indexOf(mark, src.indexOf('SHADOWMAP_TYPE_BASIC')); if (i < 0) throw new Error('softShadows: the shadow shader of this three.js version changed');
    const j = src.lastIndexOf('float getShadow( sampler2D shadowMap', i), end = src.indexOf('return mix( 1.0, shadow, shadowIntensity );', i);
    C.shadowmap_pars_fragment = `${src.slice(0, j)}float vithreePcss( sampler2D m, vec2 size, float light, vec3 c ) {
      float a = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853; vec2 px = 1.0 / size; float n = 0.0, z = 0.0, w = 2.0 + light * 26.0;
      if ( light < 0.02 ) return step( c.z, textureLod( m, c.xy, 0.0 ).r );
      for ( int i = 0; i < 20; i ++ ) { float t = a + float( i ) * 2.39996, r = sqrt( ( float( i ) + 0.5 ) / 20.0 ) * w; float d = textureLod( m, c.xy + vec2( cos( t ), sin( t ) ) * r * px, 0.0 ).r; if ( d < c.z - 0.0004 ) { n += 1.0; z += d; } }
      if ( n < 0.5 ) return 1.0; float pen = clamp( ( c.z - z / n ) * light * 900.0, 1.2, w ), s = 0.0;
      for ( int i = 0; i < 40; i ++ ) { float t = a + float( i ) * 2.39996, r = sqrt( ( float( i ) + 0.5 ) / 40.0 ) * pen; s += step( c.z - 0.00004 * pen, textureLod( m, c.xy + vec2( cos( t ), sin( t ) ) * r * px, 0.0 ).r ); }
      return s / 40.0; }
    ${src.slice(j, i)}shadow = vithreePcss( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz );
      }
      ${src.slice(end)}`;
  }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap;
}

/** Düzlem yansıması: sahneyi y düzleminin altından bir kez daha çizer. surface(…, { amounts: { planar } }) malzemesi bunu okur. */
export function createPlanarReflection({ width, height, y = 0, scale = 0.5 }) {
  const rt = new THREE.WebGLRenderTarget(Math.round(width * scale), Math.round(height * scale), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }), cam = new THREE.PerspectiveCamera(), M = new THREE.Matrix4(), q = new THREE.Vector4(), plane = new THREE.Plane(), clip = new THREE.Vector4();
  return { rt, matrix: M, connect(...mats) { for (const m of mats) { m.userData.skill.tSkPlanar.value = rt.texture; m.userData.skill.uSkPlanarM.value = M; } },
    render(renderer, scene, camera, hide = []) {
      camera.updateMatrixWorld(); const e = camera.matrixWorld.elements, pos = new THREE.Vector3(e[12], 2 * y - e[13], e[14]), f = new THREE.Vector3(-e[8], e[9], -e[10]);
      cam.position.copy(pos); cam.up.set(e[4], -e[5], e[6]); cam.lookAt(pos.clone().add(f)); cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix); cam.near = camera.near; cam.far = camera.far;
      M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, y + 0.003, 0)).applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = cam.projectionMatrix.elements; q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); clip.multiplyScalar(2 / clip.dot(q)); p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const was = hide.map((o) => o.visible); for (const o of hide) o.visible = false; const old = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = auto; hide.forEach((o, i) => { o.visible = was[i]; });
    } };
}
