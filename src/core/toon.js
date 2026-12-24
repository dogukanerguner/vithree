// Çizgi film görünümü: basamaklı (cel) gölgeleme + ters-kabuk kontur çizgisi.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { perMount } from './runtime.js';

/** Köşeleri kaynaştırıp yumuşak normaller üretir (kontur için şart: sert kenarlarda kabuk yırtılır). */
export function smoothNormals(geometry, tolerance = 1e-4) {
  const g = geometry.clone();
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const merged = mergeVertices(g, tolerance);
  merged.computeVertexNormals();
  return merged;
}

const ramps = new Map();
/** n basamaklı gölge rampası (MeshToonMaterial.gradientMap). */
export function toonRamp(steps = 3, floor = 0.42) {
  const key = `${steps}|${floor}`;
  if (ramps.has(key)) return ramps.get(key);
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const v = Math.round(255 * (floor + (1 - floor) * (i / Math.max(1, steps - 1))));
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  ramps.set(key, tex);
  return tex;
}

/** Cel gölgeli malzeme. */
export function toon(color, { steps = 3, emissive = 0x000000, emissiveIntensity = 1, ...rest } = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(steps), emissive, emissiveIntensity, ...rest });
}

// Kontur malzemeleri bir kurulum içinde paylaşılır ama kurulumlar arasında paylaşılmaz: three.js opak nesneleri
// material.id sırasıyla çizer. Önceki kurulumdan kalan bir malzeme eski (küçük) kimliğiyle sıranın başına geçer,
// çizim sırası değişir ve kontur kenarlarında birkaç piksel oynar (issue #7).
const outlineMats = new Map();
perMount(() => outlineMats.clear());
function outlineMaterial(color, thickness, aspect) {
  const key = `${color}|${thickness}|${aspect}`;
  if (outlineMats.has(key)) return outlineMats.get(key);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uThickness: { value: thickness }, uAspect: { value: aspect } },
    vertexShader: /* glsl */ `
      uniform float uThickness, uAspect;
      void main() {
        #ifdef USE_INSTANCING
          mat4 mv = modelViewMatrix * instanceMatrix;
        #else
          mat4 mv = modelViewMatrix;
        #endif
        vec4 clip = projectionMatrix * mv * vec4(position, 1.0);
        vec3 n = normalize(mat3(mv) * normal);
        vec2 dir = n.xy / max(length(n.xy), 0.25);
        // Ekranda sabit kalınlık; uzaktaki nesnelerde perspektifle incelir.
        float w = clip.w * clamp(9.0 / clip.w, 0.25, 1.0);
        clip.xy += dir * uThickness * w * vec2(1.0 / uAspect, 1.0);
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  });
  outlineMats.set(key, mat);
  return mat;
}

/**
 * Bir nesnenin (ve alt mesh'lerinin) çevresine kontur çizer. Yumuşak normalli geometrilerde en iyi sonucu verir.
 * thickness: ekran yüksekliğinin kesri (0.004 ≈ 1080p'de ~2 px). userData.noOutline = true olanlar atlanır.
 */
export function outline(root, { thickness = 0.0045, color = 0x1a1433, aspect = 16 / 9 } = {}) {
  const targets = [];
  root.traverse((o) => {
    if (o.isMesh && !o.userData.noOutline && !o.userData.isOutline && o.material?.visible !== false) targets.push(o);
  });
  for (const mesh of targets) {
    const mat = outlineMaterial(color, thickness * (mesh.userData.outlineScale ?? 1), aspect);
    const hull = mesh.isInstancedMesh ? new THREE.InstancedMesh(mesh.geometry, mat, mesh.count) : new THREE.Mesh(mesh.geometry, mat);
    if (mesh.isInstancedMesh) hull.instanceMatrix = mesh.instanceMatrix;
    hull.userData.isOutline = true;
    hull.frustumCulled = false;
    mesh.add(hull);
  }
  return root;
}

/**
 * Hazır bir nesneyi başka bir çizim diline çevirir: gölge basamakları ve kontur.
 * style: { steps, floor, outline: false | { color, thickness } }. Kontur kabukları yeniden kurulur.
 */
export function restyle(root, { steps, floor, outline: line } = {}, aspect = 16 / 9) {
  const hulls = [];
  root.traverse((o) => {
    if (o.userData.isOutline) hulls.push(o);
    else if (o.isMesh && o.material?.isMeshToonMaterial && (steps || floor != null)) {
      o.material.gradientMap = toonRamp(steps ?? 3, floor ?? 0.42);
      o.material.needsUpdate = true;
    }
  });
  if (line === undefined) return root;
  for (const h of hulls) h.parent.remove(h);
  if (line) outline(root, { ...line, aspect });
  return root;
}
