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

/* Kenar ışığı: arkadan gelen ışığın karakterin kenarında bıraktığı ince, basamaklı parlak şerit; figürü zeminden ve fondan ayırır. Set kurar (setToonRim),
   set kurmadıkça gücü sıfırdır ve kare değişmez. Değer bütün cel malzemelerde ortaktır ve her kurulumda sıfırlanır. */
const RIM = { value: new THREE.Vector4(1, 1, 1, 0) }, RIM_DIR = { value: new THREE.Vector3(-0.56, 0.37, -0.74) };
perMount(() => { RIM.value.set(1, 1, 1, 0); });
/** Kenar ışığını kurar: color (renk), strength (0 kapalı), dir (ışığın geldiği yön, dünya). */
export function setToonRim(color = '#ffffff', strength = 0, dir = null) {
  const c = new THREE.Color(color); RIM.value.set(c.r, c.g, c.b, strength);
  if (dir) RIM_DIR.value.copy(dir).normalize();
}
/**
 * Yalnız bu sahne çizilirken ve yalnız oyuncularda (userData.actor) geçerli kenar ışığı: koyu oda. Sahneden sonra önceki değer geri gelir, başka sahnenin karesi değişmez; eşya ve halı
 * kenar ışığını bırakır (yatık bakılan düz halı baştan başa ağarırdı). Malzemeler derlenmeden önce çağrılır.
 */
export function sceneRim(scene, color, strength, dir) {
  const strip = (o) => { if (o.userData.actor) return; for (const m of [o.material].flat()) if (m?.onBeforeCompile === rimPatch) m.onBeforeCompile = NO_PATCH; o.children.forEach(strip); }; strip(scene);
  const c = new THREE.Color(color), on = new THREE.Vector4(c.r, c.g, c.b, strength), d = dir.clone().normalize(), was = new THREE.Vector4(), wasD = new THREE.Vector3(), before = scene.onBeforeRender, after = scene.onAfterRender;
  scene.onBeforeRender = function (...a) { before.apply(this, a); was.copy(RIM.value); wasD.copy(RIM_DIR.value); RIM.value.copy(on); RIM_DIR.value.copy(d); };
  scene.onAfterRender = function (...a) { RIM.value.copy(was); RIM_DIR.value.copy(wasD); after.apply(this, a); };
}
const NO_PATCH = () => {};
function rimPatch(sh) {
  sh.uniforms.uToonRim = RIM; sh.uniforms.uToonRimDir = RIM_DIR;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uToonRim; uniform vec3 uToonRimDir;').replace('#include <opaque_fragment>', `{
    float trF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), trL = clamp(dot(normal, normalize((viewMatrix * vec4(uToonRimDir, 0.0)).xyz)) * 0.8 + 0.45, 0.0, 1.0);
    outgoingLight += uToonRim.rgb * (uToonRim.a * smoothstep(0.44, 0.52, trF * trL)) * (0.3 + 0.7 * diffuseColor.rgb); }
  #include <opaque_fragment>`);
}

/** Cel gölgeli malzeme. `rim: false` kenar ışığını almaz (zemin, duvar, fon). */
export function toon(color, { steps = 3, emissive = 0x000000, emissiveIntensity = 1, rim = true, ...rest } = {}) {
  const mat = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(steps), emissive, emissiveIntensity, ...rest });
  if (rim) mat.onBeforeCompile = rimPatch;
  return mat;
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
