// Beceri 8 · Fur shells: herhangi bir ağın üstüne iç içe kabuklar. Her kabuk kılların kesitini çizer; kıl boyu, kıvrım, yatma ve rüzgâr ayarlanır.
import * as THREE from 'three';
import { PERLIN } from './noise.js';
export function createFur(geometry, { length = 0.12, layers = 48, density = 70, color = '#f2873c', tip = '#ffd29a', root = '#5a2412', curl = 0.35, droop = 0.35, wind = 0.25, coat = null, mask = null } = {}) {
  const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal']) g.setAttribute(k, geometry.attributes[k]); g.setIndex(geometry.index); g.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: layers }, (_, i) => (i + 1) / layers), 1)); g.instanceCount = layers;
  const u = { uLen: { value: length }, uDen: { value: density }, uTip: { value: new THREE.Color(tip) }, uRoot: { value: new THREE.Color(root) }, uCurl: { value: curl }, uDroop: { value: droop }, uWind: { value: wind }, uT: { value: 0 }, uGrow: { value: 1 }, uTint: { value: 1 } };
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.72, sheen: 0.5, sheenColor: tip, sheenRoughness: 0.5, alphaToCoverage: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float aShell; varying float vSh, vMk; varying vec3 vFp; uniform float uLen, uCurl, uDroop, uWind, uT, uGrow; ${PERLIN} float furMask(vec3 p) { ${mask ?? 'return 1.0;'} }`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; vSh = aShell; vFp = position; vMk = furMask(position); { float h = aShell * uLen * uGrow * vMk; vec3 w = vec3(perlin(position * 1.3 + vec3(uT * 0.7, 0.0, 0.0)), 0.0, perlin(position * 1.3 + vec3(5.0, 0.0, uT * 0.6))) * uWind, d = vec3(0.0, -uDroop, 0.0) + w + uCurl * 0.5 * vec3(perlin(position * 7.0), perlin(position * 7.0 + 9.0), perlin(position * 7.0 + 21.0)); vec3 n = normalize(normal); d -= n * dot(d, n); transformed += normalize(n + d * aShell * 1.1) * h; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vSh, vMk; varying vec3 vFp; uniform vec3 uTip, uRoot; uniform float uDen, uGrow, uTint; ${PERLIN}
      vec3 coat(vec3 p, vec3 c) { ${coat ?? 'return c * (0.86 + 0.28 * perlin(p * 3.0));'} }`)
      /* vMk: kürkün bittiği yer çıplaktır, boyu sıfırlanan kabuklar yüzeye yapışıp altındakini örtmesin. (Gölgelendirici kaynağında yalnız ASCII durur.) */
      .replace('#include <map_fragment>', `#include <map_fragment>
        { if (vMk < 0.06) discard; vec3 q = vFp * uDen, c = floor(q - 0.5); float a = 0.0, id = 0.0, fw = length(fwidth(q)) * 0.45; for (int k = 0; k < 8; k++) { vec3 g = c + vec3(k & 1, (k >> 1) & 1, k >> 2), h = hash33(g); float len = 0.45 + 0.55 * h.z; if (len < vSh) continue; float r = 0.60 * pow(1.0 - vSh / len, 0.55) + 0.05, d = length(q - g - 0.15 - 0.7 * h), s = 1.0 - smoothstep(r - fw, r + fw, d); if (s > a) { a = s; id = h.x; } }
          if (a < 0.04) discard; diffuseColor.a = a; vec3 b = coat(vFp, diffuseColor.rgb); vec3 f = mix(uRoot, b, smoothstep(0.0, 0.45, vSh)); f = mix(f, uTip, smoothstep(0.55, 1.0, vSh) * 0.55); diffuseColor.rgb = mix(vec3(0.42), f, uTint) * (0.75 + 0.5 * id) * mix(0.35, 1.12, pow(vSh, 0.7)); }`)
      /* Kürk ışığı içinde dağıtır, karnı da yerden yansıyanı toplar: sahnenin dolgu ışığı zayıfken (çizgi film setleri) altta kalan kıllar simsiyah çıkıyordu. En parlak güneşin küçük bir payı
         alt sınırdır; zaten aydınlık olan yere dokunmaz. */
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { vec3 sun = vec3(0.0); float top = 0.0; for (int i = 0; i < NUM_DIR_LIGHTS; i++) { float l = dot(directionalLights[i].color, vec3(0.2126, 0.7152, 0.0722)); if (l > top) { top = l; sun = directionalLights[i].color; } }
          float down = 0.5 - 0.5 * dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)); vec3 least = sun * diffuseColor.rgb * RECIPROCAL_PI * mix(0.13, 0.24, clamp(down, 0.0, 1.0)), lit = max(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.0));
          reflectedLight.indirectDiffuse += least * least / max(least + lit, vec3(1e-5)); }
        #endif`)
      .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0; diffuseColor.a = clamp(diffuseColor.a, 0.0, 1.0);\n#ifdef USE_ALPHATOCOVERAGE\n gl_FragColor = vec4(outgoingLight, diffuseColor.a);\n#else\n#include <opaque_fragment>\n#endif');
  };
  m.customProgramCacheKey = () => `fur|${mask ?? ''}|${coat ?? ''}`; /* maskesi ya da postu ayrı olan kürk ayrı program ister: yoksa ilk derlenenin maskesi hepsinde çalışır */
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.fur = u;
  mesh.update = (t, amount = 1) => { u.uT.value = t; u.uGrow.value = amount; mesh.visible = amount > 0.001; }; return mesh;
}
