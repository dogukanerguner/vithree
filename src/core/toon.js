// Çizgi film görünümü: basamaklı (cel) gölgeleme + ters-kabuk kontur çizgisi.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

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
export function toonRamp(steps = 3) {
  if (ramps.has(steps)) return ramps.get(steps);
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const v = Math.round(255 * (0.42 + 0.58 * (i / (steps - 1))));
    data.set([v, v, v, 255], i * 4);
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  ramps.set(steps, tex);
  return tex;
}

/** Cel gölgeli malzeme. */
export function toon(color, { steps = 3, emissive = 0x000000, emissiveIntensity = 1, ...rest } = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(steps), emissive, emissiveIntensity, ...rest });
}

const outlineMats = new Map();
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
