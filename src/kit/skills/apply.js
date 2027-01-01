// Becerileri bir filme bağlar: film dosyasındaki "skills" alanı → her sahneye takılan parçalar ve her karede yazılan şiddetler.
//   "skills": "auto" | "all" | ["bloom", "softShadows"] | { "rain": true, "atmosphericFog": { "density": 0.01, "from": 4, "ramp": 2 } }
// Durum tutulmaz: update(t) aynı t için hep aynı kareyi verir.
import * as THREE from 'three';
import { offGrid } from '../../core/finite.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel, gradeOptions, smoothstep, clamp, toon, outline } from 'vithree';
import { nearest } from '../validate.js';
import { SKILLS, SKILL_IDS, SKILL_COMMON, AUTO_SKILLS } from './catalog.js';
import { PERLIN, perlinFbm } from './noise.js';
import { modelGeometry, highPoly, scatter } from './modeling.js';
import { surface, material, tune } from './surface.js';
import { createSky, createLightRig, createDynamicLights, softShadows, createPlanarReflection, skyUniforms } from './light.js';
import { createFur } from './fur.js';
import { createParticles, createRainfall } from './particles.js';
import { createScreenSkills } from './screen.js';
import { createRayTracer } from './raytrace.js';
import { createFire, createBolts, createAurora, subsurface, shakeCamera } from './elements.js';
import { createLook } from './look.js';

const BY = Object.fromEntries(SKILLS.map((s) => [s.id, s])), FILES = { ...import.meta.glob('@project/films/assets/**/*.{png,jpg,jpeg,webp,svg,glb}', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../../films/assets/**/*.{png,jpg,jpeg,webp,svg,glb}', { eager: true, query: '?url', import: 'default' }) };
const asset = (name, who) => { for (const k in FILES) if (k.endsWith(`/films/assets/${name}`)) return FILES[k]; throw new Error(`skills: ${who}: films/assets/${name} not found`); };
const hint = (w, list) => { const n = nearest(w, list)[0]; return `${n ? `did you mean "${n}"? ` : ''}allowed: ${list.join(', ')}`; };
const KIND = { n: (v) => Number.isFinite(v), s: (v) => typeof v === 'string', c: (v) => typeof v === 'string', b: (v) => typeof v === 'boolean', p: (v) => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(Number.isFinite), l: Array.isArray, o: (v) => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')), m: (v) => typeof v === 'string' || (v && typeof v === 'object') };
const WANT = { n: 'a number', s: 'text', c: 'a colour', b: 'true or false', p: 'a place [x, z]', l: 'a list', o: 'a name or a list of names', m: 'a name, a list or { name: value }' };

/** Film dosyasındaki değeri denetler ve açar → { id: { amount, from, to, ramp, …nitelikler } }. marks: adım adlarının saniyesi. */
export function skillOptions(value, { marks = {}, names = null } = {}) {
  if (value == null || value === false) return null;
  const list = value === 'all' ? SKILL_IDS : value === 'auto' || value === true ? AUTO_SKILLS : typeof value === 'string' ? [value] : value, src = Array.isArray(list) ? Object.fromEntries(list.map((k) => [k, true])) : list, out = {};
  for (const [id, v] of Object.entries(src)) {
    const D = BY[id]; if (!D) throw new Error(`skills: unknown skill "${id}" (${hint(id, SKILL_IDS)})`);
    if (v === false || v == null) continue;
    let o = typeof v === 'object' && !Array.isArray(v) ? { ...v } : v === true ? {} : { [D.main]: v }; const known = { ...D.options, ...SKILL_COMMON };
    for (const [k, x] of Object.entries(o)) {
      const t = known[k]; if (!t) throw new Error(`skills: ${id}: unknown option "${k}" (${hint(k, Object.keys(known))})`);
      if ((k === 'from' || k === 'to') && typeof x === 'string') { if (!(x in marks)) throw new Error(`skills: ${id}: "${k}": no step has "mark": "${x}"${Object.keys(marks).length ? ` (marks: ${Object.keys(marks).join(', ')})` : ''}`); o[k] = marks[x]; continue; }
      if (Array.isArray(t)) { if (!t.includes(x)) throw new Error(`skills: ${id}: unknown ${k} "${x}" (${hint(x, t)})`); } else if (!KIND[t](x)) throw new Error(`skills: ${id}: "${k}" must be ${WANT[t]}`);
    }
    if (o.on && names) for (const n of typeof o.on === 'string' ? [o.on] : Array.isArray(o.on) ? o.on : Object.keys(o.on)) if (!names.includes(n)) throw new Error(`skills: ${id}: "on": nobody is called "${n}" (${hint(n, names)})`);
    out[id] = { amount: 1, from: 0, to: Infinity, ramp: 1, ...o };
  }
  return Object.keys(out).length ? out : null;
}
/** Becerinin t anındaki şiddeti: "from" anında "ramp" saniyede açılır, "to" anında aynı sürede kapanır. */
export const skillLevel = (o, t) => (!o ? 0 : o.amount * (o.from > 0 ? smoothstep(o.from, o.from + Math.max(1e-3, o.ramp), t) : 1) * (Number.isFinite(o.to) ? 1 - smoothstep(o.to, o.to + Math.max(1e-3, o.ramp), t) : 1));

const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, cineon: THREE.CineonToneMapping, reinhard: THREE.ReinhardToneMapping, linear: THREE.LinearToneMapping };
const SCULPTURE = [{ shape: 'sphere', r: [0.5, 0.42, 0.5], at: [0, 0.42, 0] }, { shape: 'capsule', from: [0, 0.6, 0], to: [0.28, 1.25, 0], r: [0.24, 0.12], blend: 0.25 }, { shape: 'sphere', r: [0.27, 0.27, 0.27], at: [0.02, 1.6, 0.05], blend: 0.3 }, { shape: 'capsule', from: [-0.1, 0.7, 0.1], to: [-0.52, 1.15, 0.12], r: [0.16, 0.08], blend: 0.2 }];
const picture = async (url) => { const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const eachMesh = (root, f) => { const L = []; root.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && !m.userData.skillPart && [m.material].flat().every((q) => q && !q.isShaderMaterial && !(q.transparent && q.opacity < 0.9) && q.side !== THREE.BackSide)) L.push(m); }); L.forEach(f); };
const plain = (q, over = {}) => { const s = [q].flat()[0]; return new THREE.MeshPhysicalMaterial({ color: s.color?.clone() ?? '#ffffff', map: s.map ?? null, normalMap: s.normalMap ?? null, vertexColors: !!s.vertexColors, roughness: s.roughness ?? 0.7, metalness: s.metalness ?? 0, side: s.side, alphaTest: s.alphaTest ?? 0, ...over }); };
/** Islak zemin: zeminin malzemesi ne olursa olsun üstüne serilen, aynayı, su birikintisini ve yağmur halkalarını taşıyan örtü. */
const wetSheet = (planar, size) => {
  const u = { tR: { value: planar.rt.texture }, uM: { value: planar.matrix }, uWet: { value: 0 }, uRain: { value: 0 }, uT: { value: 0 }, uSize: { value: size } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec3 vW; varying vec2 vP; void main() { vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${PERLIN} uniform sampler2D tR; uniform mat4 uM; uniform float uWet, uRain, uT, uSize; varying vec3 vW; varying vec2 vP;
      vec2 ring(vec2 p) { vec2 s = vec2(0.0); for (int k = 0; k < 2; k++) { vec2 q = p * (1.6 + 0.7 * float(k)) + 13.7 * float(k), c = floor(q); vec3 h = hash33(vec3(c, float(k) + 3.0)); float a = uT * 1.3 + h.x, n = floor(a), f = a - n; vec3 g = hash33(vec3(c, n + 7.0)); vec2 d = q - c - 0.3 - 0.4 * g.xy; float r = length(d), w = sin((r - f * 0.32) * 70.0) * smoothstep(0.05, 0.0, abs(r - f * 0.32)) * (1.0 - f); s += d / max(r, 1e-3) * w * step(g.z, 0.75); } return s; }
      void main() { float edge = smoothstep(uSize, uSize * 0.7, length(vP)); vec3 v = normalize(cameraPosition - vW); float f = 0.03 + 0.97 * pow(1.0 - clamp(v.y, 0.0, 1.0), 5.0), pud = smoothstep(0.02, 0.2, perlinFbm(vec3(vW.xz * 0.42, 3.0), 4) + 0.06); vec2 n = ring(vW.xz) * uRain * 0.09 + (1.0 - pud) * 0.05 * vec2(perlin(vW * 9.0), perlin(vW * 9.0 + 31.0));
        vec4 c = uM * vec4(vW, 1.0); vec2 q = c.xy / c.w + n * vec2(0.5, 1.0); float ro = mix(4.0, 0.0, pud); vec3 s = vec3(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 8.0); s += min(textureLod(tR, q + vec2(cos(a), 2.2 * sin(a)) * r * 0.003 * ro, ro).rgb, vec3(8.0)); }
        float m = clamp(mix(0.35, 1.0, pud) * (f + 0.22 * pud), 0.0, 0.94) * edge * uWet, dark = mix(1.0, 0.62, edge * uWet * mix(0.7, 1.0, pud)); gl_FragColor = vec4(s / 8.0 * m, 1.0 - (1.0 - m) * dark); }` });
  return { m, u };
};

/**
 * Becerileri kurar. opts: skillOptions()'ın çıktısı. → { attach({ scene, group, sun, heightAt, targets }), update(t) }
 *   attach: bir sahneye takar → { update(t, camera), screen }; ikisi de stage.add'e verilir. targets: { ad: Object3D }.
 */
export function createSkills(opts, { renderer, stage, width, height, realistic = false }) {
  const lv = (id, t) => skillLevel(opts[id], t), has = (...ids) => ids.some((i) => opts[i]);
  if (realistic) delete (opts = { ...opts }).softShadows; // gerçekçi mekânların kendi yumuşak gölgesi vardır; gölge haritasını kendileri okur
  if (opts.softShadows) softShadows(renderer);
  const base = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure };
  /** Kamera becerileri: filmin kendi değerlerinin üstüne yazılır. */
  const lens = (t, focus) => {
    const fx = stage.fx, mix = (a, b, k) => a + (b - a) * k; let k;
    if ((k = lv('bloom', t))) fx.bloom = mix(fx.bloom, opts.bloom.strength ?? 0.14, clamp(k));
    if ((k = lv('depthOfField', t)) > 0.01 && focus) { const o = opts.depthOfField, d = o.distance ?? focus; fx.dof = { focus: d, sharp: 0.05 * d, range: 0.9 * d, max: (o.blur ?? 10) * k }; }
    if ((k = lv('postProcessing', t))) { const o = opts.postProcessing, g = gradeOptions(o.grade ?? 'rich', 'natural', 'skills: postProcessing') ?? {}; fx.grade = { ...g, saturation: mix(1, o.saturation ?? g.saturation ?? 1, k), contrast: mix(1, o.contrast ?? g.contrast ?? 1, k) }; fx.vignette = mix(fx.vignette, o.vignette ?? 0.6, k); fx.grain = mix(fx.grain, o.grain ?? 0.01, k); fx.aberration = mix(fx.aberration, o.aberration ?? 0.001, k); }
    if (opts.toneMapping) { const on = lv('toneMapping', t) > 0; renderer.toneMapping = on ? TONE[opts.toneMapping.curve ?? 'aces'] : base.tone; if (opts.toneMapping.exposure) renderer.toneMappingExposure = on ? opts.toneMapping.exposure : base.exposure; }
  };
  return { options: opts, async attach({ scene, group = scene, sun = null, heightAt = () => 0, targets = {} }) {
    const root = new THREE.Group(), steps = [], hide = [], noMirror = [], y = (x, z) => heightAt(x, z) ?? 0, add = (o, id) => { root.add(o); o.traverse((m) => { m.userData.skillPart = id; }); return o; }, V = new THREE.Vector3(); root.name = 'skills'; group.add(root);
    const place = (o, at, fallback) => { const p = at ?? fallback, x = p[0], z = p.at(-1); o.position.set(x, p.length === 3 ? p[1] : y(x, z), z); return o; };
    const own = {}, find = (on, fallback) => { const L = on == null ? fallback : typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on); return L.map((n) => [n, own[n] ?? targets[n]]).filter(([, o]) => o); };
    const things = () => Object.keys(targets).filter((n) => targets[n].userData.skillProp).concat(own.sculpture ? ['sculpture'] : []);
    // Malzeme değişimi: nesnenin kendi malzemesi saklanır, beceri açıkken yenisi takılır.
    const swap = (id, on, make) => { for (const [n, o] of on) eachMesh(o, (m) => { const mat = make(m, n); if (!mat) return; const was = m.material; steps.push((t) => { if (lv(id, t) > 0) m.material = mat; else if (m.material === mat) m.material = was; }); }); };

    // Setin sisi yakındır (fonu saklar): arkada gök, şehir ya da tepeler varken geriye çekilir.
    if (scene.fog && !realistic && (opts.environmentMap?.visible || has('proceduralGeneration', 'interiorMapping', 'perlinNoise'))) { const f = scene.fog, w = { near: f.near, far: f.far, density: f.density }; steps.push((t) => { const k = clamp(Math.max(opts.environmentMap?.visible ? lv('environmentMap', t) : 0, lv('proceduralGeneration', t), lv('interiorMapping', t), lv('perlinNoise', t))); if (f.isFogExp2) f.density = w.density * (1 - 0.92 * k); else { f.near = w.near * (1 + 5 * k); f.far = w.far * (1 + 11 * k); } }); }
    /* Parlak malzemenin yansıttığı yer. Çizgi film setlerinin ortam haritası yoktur: altın top göğü de çimi de değil boşluğu yansıtıyor, alt yarısı simsiyah kalıyordu. Set, ilk parlak nesnenin
       durduğu yerden bir kez küpe çizilir (oyuncular gizli; durağandır, kareden bağımsız) ve yalnız o malzemelere verilir: setin geri kalanının ışığı değişmez. */
    let place0 = null; const around = (mat, at) => {
      if (scene.environment && !opts.environmentMap || opts.environmentMap && !opts.environmentMap.visible || !mat?.isMeshStandardMaterial) return mat;
      if (!place0) {
        const was = Object.values(targets).map((o) => [o, o.visible]), skyWas = sky?.mesh.visible, old = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), env = scene.environment, pm = new THREE.PMREMGenerator(renderer), pos = at ? at.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(); pos.y = Math.max(pos.y, group.getWorldPosition(V).y + y(pos.x, pos.z)) + 0.45;
        for (const [o] of was) o.visible = false; if (opts.environmentMap?.visible) sky.mesh.visible = true; scene.updateMatrixWorld(true); place0 = pm.fromScene(scene, 0, 0.1, 400, { size: 256, position: offGrid(pos) }).texture; pm.dispose(); for (const [o, v] of was) o.visible = v; if (sky) sky.mesh.visible = skyWas; scene.environment = env; renderer.setRenderTarget(old, face, mip); }
      mat.envMap = place0; mat.envMapIntensity = 1; return mat; };
    // ── Gök ve ışık ──
    const E = opts.environmentMap, skyName = E?.sky ?? 'golden', sky = E || has('volumetricClouds') ? createSky(skyName) : null, uni = sky?.uniforms ?? skyUniforms(skyName);
    if (E) {
      const env = sky.bake(renderer), was = scene.environment, wasI = scene.environmentIntensity;
      const haze = E.visible && scene.fog ? [scene.fog.color.clone(), new THREE.Color(...uni.uSkyLow.value.toArray()).multiplyScalar(0.8)] : null; if (E.visible) { sky.mesh.renderOrder = 60; add(sky.mesh, 'environmentMap'); }
      steps.push((t) => { const k = lv('environmentMap', t); scene.environment = k > 0 ? env : was; scene.environmentIntensity = k > 0 ? k : wasI; if (haze) scene.fog.color.lerpColors(haze[0], haze[1], clamp(k)); if (E.visible) sky.mesh.visible = k > 0; });
    }
    let key = sun?.isLight ? sun : null; if (!key) scene.traverse((o) => { if (o.isDirectionalLight && (o.castShadow || !key)) key = o; });
    if (opts.lighting) {
      const old = []; scene.traverse((o) => { if (o.isLight && !o.isPointLight && !o.isSpotLight) old.push([o, o.intensity, null]); }); const rig = createLightRig(opts.lighting.rig ?? 'studio'); add(rig.group, 'lighting'); key = rig.key;
      steps.push((t) => { const k = clamp(lv('lighting', t)); rig.set(lv('lighting', t)); rig.key.castShadow = true; for (const e of old) { const l = e[0]; if (l.intensity !== e[2]) e[1] = l.intensity; e[2] = l.intensity = e[1] * (1 - k); } });
    }
    if (opts.softShadows) { const L = []; scene.traverse((o) => { if (o.isLight && o.castShadow) L.push([o, o.shadow.radius]); }); steps.push((t) => { const k = lv('softShadows', t) * (opts.softShadows.size ?? 0.6); for (const [l] of L) l.shadow.radius = k; }); }
    // Yıldırım kendi ışığını getirir; ışık takımından sonra eklenir ki o onu söndürmesin.
    if (opts.lightning) { const { amount, from, to, ramp, ...o } = opts.lightning, L = createBolts(o); add(L, 'lightning'); hide.push(L); steps.push((t) => L.update(t - from, clamp(lv('lightning', t), 0, 2))); }
    let lamps = null; if (opts.dynamicLight) { const { amount, from, to, ramp, ...o } = opts.dynamicLight; lamps = createDynamicLights({ height: 2.4, wave: 0.2, power: 7, ...o, center: [0, y(0, 0), 0] }); add(lamps.group, 'dynamicLight'); steps.push((t) => lamps.update(t, lv('dynamicLight', t))); }

    // ── Biçim ──
    if (has('modeling', 'furShells') && (opts.modeling || !opts.furShells.on)) {
      const o = opts.modeling ?? {}, parts = o.parts ?? SCULPTURE, cell = opts.highPoly && !opts.highPoly.on ? 0.02 : 0.045, geo = modelGeometry(parts, { cell, box: [-1.4, -0.2, -1.4, 1.4, 2.4, 1.4] }), mat = o.material ? around(material(o.material)) : new THREE.MeshPhysicalMaterial({ color: o.color ?? '#ff8a3c', roughness: 0.55 }), m = new THREE.Mesh(geo, mat), g = place(new THREE.Group(), o.at, [-2.6, -1.4]); m.castShadow = m.receiveShadow = true; g.add(m); g.rotation.y = ((o.turn ?? 0) * Math.PI) / 180; root.add(g); own.sculpture = g; const id = opts.modeling ? 'modeling' : 'furShells';
      steps.push((t) => { const k = clamp(lv(id, t)); g.visible = k > 0; g.scale.setScalar(Math.max(1e-3, k * (o.scale ?? 1))); });
    }
    /* Yüz ayrı bir ağdır (gözü ve ağzı resimle çizilidir), burun küçük bir parçadır: bölününce resmin yeri (uv) kayboluyor ve gözler siliniyordu, kürkün altında da kalıyorlardı. Resimli ağ ile nesnenin en iri
       ağının üçte birinden küçük olan kendi hâlinde kalır; kürk onların çevresinde kısalıp biter. */
    const sizeOf = (m) => { m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.radius * m.getWorldScale(new THREE.Vector3()).length() / Math.sqrt(3); };
    const bulk = (o) => { o.updateWorldMatrix(true, true); const L = []; eachMesh(o, (m) => L.push([m, sizeOf(m)])); const top = Math.max(...L.map(([, r]) => r)), fine = ([m, r]) => [m.material].flat()[0].map || r <= top * 0.34; return { big: new Set(L.filter((e) => !fine(e)).map(([m]) => m)), small: L.filter((e) => fine(e) && e[1] <= top) }; };
    if (opts.highPoly?.on) for (const [, o] of find(opts.highPoly.on)) { const { big } = bulk(o); eachMesh(o, (m) => { if (m.isSkinnedMesh || !big.has(m)) return; const was = m.geometry, fine = highPoly(was, { levels: clamp(Math.round(opts.highPoly.levels ?? 2), 1, 4) }); steps.push((t) => { m.geometry = lv('highPoly', t) > 0 ? fine : was; }); }); }
    if (opts.model3d) {
      const o = opts.model3d, f = o.file ?? 'fox', url = { fox: '/models/Fox.glb', robot: '/models/RobotExpressive.glb' }[f.replace(/\.glb$/, '')] ?? asset(f, 'model3d'), M = await loadModel(url, { height: o.height ?? 0.9 }); if (o.clip && !M.names.includes(o.clip)) throw new Error(`skills: model3d: no animation "${o.clip}" (${hint(o.clip, M.names)})`);
      const g = place(new THREE.Group(), o.at, [2.7, -1.2]), clip = o.clip ?? ['Idle', 'Survey', 'Standing'].find((c) => M.names.includes(c)) ?? M.names[0]; g.rotation.y = ((o.turn ?? -30) * Math.PI) / 180; g.add(M.root); root.add(g); own.model = g; steps.push((t) => { const k = clamp(lv('model3d', t)); g.visible = k > 0; g.scale.setScalar(Math.max(1e-3, k)); if (clip) M.pose(clip, t); });
    }
    if (opts.perlinNoise) {
      const o = opts.perlinNoise, geo = new THREE.PlaneGeometry(240, 240, 160, 160).rotateX(-Math.PI / 2), p = geo.attributes.position, s = 0.035 * (o.scale ?? 1); for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z * 1.2); p.setY(i, -0.4 + smoothstep(16, 60, r) * Math.max(0, perlinFbm(x * s, 1.7, z * s, clamp(Math.round(o.octaves ?? 5), 1, 8)) + 0.42) * (o.height ?? 14)); } geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: o.color ?? '#5f8f4a', roughness: 0.95 })); m.receiveShadow = true; add(m, 'perlinNoise'); steps.push((t) => { const k = clamp(lv('perlinNoise', t)); m.visible = k > 0; m.scale.y = Math.max(1e-3, k); });
    }
    if (has('proceduralGeneration', 'interiorMapping')) {
      const o = opts.proceduralGeneration ?? {}, lit = opts.interiorMapping?.lit ?? 0.5, mat = surface(new THREE.MeshStandardMaterial({ color: o.color ?? '#9a9088', roughness: 0.85 }), { texture: 'concrete', tint: o.color ?? '#9a9088', facade: { bay: 2.7, floor: 3.2, lit } }), tones = ['#b9a48e', '#8e9bab', '#c9beb0', '#7d6f68', '#a8705a', '#6f7f8c'], plots = [];
      for (let iz = 0; iz < 12; iz++) for (let ix = -11; ix < 11; ix++) plots.push([(ix + 0.5) * 21 + Math.sign(ix + 0.5) * 5, -30 - iz * 20]);
      const city = scatter(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, { count: plots.length, seed: o.seed ?? 7, place: (i, R) => { const a = R(), b = R(); return { at: [plots[i][0] + (a - 0.5) * 3, -0.2, plots[i][1] + (b - 0.5) * 3], scale: [11 + 5 * a, (o.height ?? 60) * (0.25 + 0.95 * R() ** 2), 10 + 5 * b], color: tones[Math.floor(R() * 6)] }; } });
      add(city, 'proceduralGeneration'); const id = opts.proceduralGeneration ? 'proceduralGeneration' : 'interiorMapping'; steps.push((t) => { const k = clamp(lv(id, t)); city.visible = k > 0; city.scale.y = Math.max(1e-3, k); tune(mat, { uSkIn: lv('interiorMapping', t), uSkGlow: lv('emissive', t) * (opts.emissive?.power ?? 1.2), uSkTime: t, uSkNrm: 0.6 }); });
    }
    if (opts.instancing) {
      // Çizgi film setinde ağaçlar setin kendi diliyle çizilir: cel malzeme, yumuşak yüzey, gövde, kontur ve o yerin yeşili. Başka yerde (reklam, kod) kayalık yüzlü standart malzeme kalır.
      const o = opts.instancing, cel = scene.userData.wood, [w0, h0, y0] = cel ? [0.9, 1.05, 1.6] : [1, 1.25, 1.35]; let g = new THREE.IcosahedronGeometry(1, 3); if (cel) { g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4); }
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 1 + 0.42 * perlinFbm(a * 1.7, b * 1.7, c * 1.7, 4); p.setXYZ(i, a * k * w0, b * k * h0 + y0, c * k * w0); } g.computeVertexNormals();
      const wood = scatter(g, cel ? toon('#ffffff') : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), { count: clamp(Math.round(o.count ?? 600), 1, 20000), seed: o.seed ?? 4, place: (i, R) => { const a = R() * 6.283, r = 11 + 60 * Math.sqrt(R()), x = Math.cos(a) * r, z = -Math.abs(Math.sin(a)) * r - 7, s = 0.7 + R() * 1.1; return { at: [x, y(x, z), z], turn: R() * 6.28, scale: s, color: `#${new THREE.Color(o.color ?? cel?.color ?? '#5c8a3a').offsetHSL((R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.1).getHexString()}` }; } });
      if (cel) { const L = wood.userData.list, trunk = scatter(new THREE.CylinderGeometry(0.1, 0.14, 1.1, 8).translate(0, 0.5, 0), toon('#8a5a3c'), { count: L.length, place: (i) => ({ at: L[i].at, scale: L[i].scale }) }); trunk.userData.noOutline = true; wood.add(trunk); if (cel.outline) outline(wood, cel.outline); }
      add(wood, 'instancing'); steps.push((t) => { const k = clamp(lv('instancing', t)); wood.visible = k > 0; wood.scale.y = Math.max(1e-3, k); });
    }

    // ── Yüzey ──
    const T = opts.proceduralTexture; let floorMat = null;
    if (T || (opts.normalMap && !has('proceduralGeneration', 'interiorMapping'))) {
      const o = T ?? {}, id = T ? 'proceduralTexture' : 'normalMap', on = o.on == null ? ['ground'] : [o.on].flat(), tex = o.texture ?? 'tiles', nrm = (t) => (opts.normalMap ? lv('normalMap', t) * (opts.normalMap.strength ?? 1) : 1), tint = { tiles: '#8d8f96', brick: '#a4543a', wood: '#9a6a3e', marble: '#ece6dc', metal: '#9aa3ad', rust: '#8a4a28', concrete: '#9a9690', fabric: '#6a7fb0', earth: '#6f5a3c', scales: '#4f9a7a' }[tex];
      if (on.includes('ground')) {
        const N = 48, geo = new THREE.PlaneGeometry(44, 44, N, N).rotateX(-Math.PI / 2), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, y(p.getX(i), p.getZ(i)) + 0.004); geo.computeVertexNormals(); const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d'), L = g.createRadialGradient(64, 64, 38, 64, 64, 63); L.addColorStop(0, '#fff'); L.addColorStop(1, '#000'); g.fillStyle = L; g.fillRect(0, 0, 128, 128);
        floorMat = surface(new THREE.MeshStandardMaterial({ color: tint, roughness: 0.85, transparent: true, alphaMap: new THREE.CanvasTexture(c), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }), { texture: tex, tint: o.tint ?? tint, scale: o.scale ?? 1, space: 'world' }); const m = new THREE.Mesh(geo, floorMat); m.receiveShadow = true; m.renderOrder = -5; add(m, id); noMirror.push(m); steps.push((t) => { const k = clamp(lv(id, t)); m.visible = k > 0; floorMat.opacity = k; tune(floorMat, { uSkNrm: nrm(t), uSkTime: t }); });
      }
      swap(id, find(on.filter((n) => n !== 'ground')), (m) => { const mat = surface(plain(m.material), { texture: tex, tint: o.tint ?? tint, scale: o.scale ?? 2 }); steps.push((t) => tune(mat, { uSkNrm: nrm(t) })); return mat; });
    }
    const per = (id, k) => { const o = opts[id]; return o.on && typeof o.on === 'object' && !Array.isArray(o.on) ? o.on : Object.fromEntries((o.on ? [o.on].flat() : things()).map((n) => [n, o[k]])); };
    if (opts.baseColor) { const M = per('baseColor', 'color'); swap('baseColor', find(M), (m, n) => plain(m.material, { color: M[n] ?? '#ff7a2f', map: null, vertexColors: false })); }
    if (opts.materials) { const M = per('materials', 'material'); for (const v of Object.values(M)) if (v) material(v).dispose(); swap('materials', find(M), (m, n) => around(material(M[n] ?? 'gold'), targets[n])); }
    if (opts.pbr) swap('pbr', find(opts.pbr.on, things()), (m, n) => around(plain(m.material, { roughness: opts.pbr.roughness ?? 0.25, metalness: opts.pbr.metalness ?? 0, clearcoat: 0.4 }), targets[n]));
    for (const id of ['textures', 'emissiveMap']) if (opts[id]) {
      const o = opts[id], glow = id === 'emissiveMap', w = o.width ?? 4.2; let tex; if (o.image) tex = await picture(asset(o.image, id)); else { const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 576 }), g = c.getContext('2d'), L = g.createLinearGradient(0, 0, 1024, 576); L.addColorStop(0, glow ? '#ff2f6d' : '#1537ff'); L.addColorStop(1, glow ? '#ffb01f' : '#12e0c8'); g.fillStyle = L; g.fillRect(0, 0, 1024, 576); g.fillStyle = '#ffffff'; for (let i = 0; i < 24; i++) { const h = 60 + 300 * Math.abs(Math.sin(i * 0.7) * Math.sin(i * 1.9 + 0.6)); g.fillRect(80 + i * 36, 480 - h, 22, h); } tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; }
      const h = (w * tex.image.height) / tex.image.width, face = () => new THREE.MeshStandardMaterial(glow ? { color: '#08090c', roughness: 0.4, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0 } : { map: tex, roughness: 0.6 });
      if (o.on) swap(id, find(o.on), () => { const m = face(); if (glow) steps.push((t) => { m.emissiveIntensity = lv(id, t) * (o.glow ?? 1.4); }); return m; });
      else { const g = place(new THREE.Group(), o.at, glow ? [3.9, -4.2] : [-3.9, -4.2]), mat = face(), p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), b = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.12), new THREE.MeshStandardMaterial({ color: '#2a2c33', roughness: 0.6 })); p.position.set(0, h / 2 + 0.35, 0.065); b.position.set(0, h / 2 + 0.35, 0); b.castShadow = true; g.add(p, b); g.rotation.y = ((o.turn ?? (glow ? -22 : 22)) * Math.PI) / 180; add(g, id); steps.push((t) => { const k = clamp(lv(id, t)); g.visible = k > 0; g.scale.y = Math.max(1e-3, k); if (glow) mat.emissiveIntensity = lv(id, t) * (o.glow ?? 1.4); }); }
    }
    if (opts.subsurface) { const o = opts.subsurface; swap('subsurface', find(o.on, things()), (m) => { const mat = subsurface(plain(m.material), { tint: o.tint, depth: o.depth ?? 1 }); steps.push((t) => { mat.userData.uSss.value = lv('subsurface', t); }); return mat; }); }
    if (opts.emissive?.on) swap('emissive', find(opts.emissive.on), (m) => { const c = opts.emissive.color ?? [m.material].flat()[0].color ?? '#ffffff', mat = plain(m.material, { emissive: new THREE.Color(c) }); steps.push((t) => { mat.emissiveIntensity = lv('emissive', t) * (opts.emissive.power ?? 2.5); }); return mat; });
    if (opts.furShells) { const { amount, from, to, ramp, on, ...o } = opts.furShells; for (const [, x] of find(on, own.sculpture ? ['sculpture'] : [])) { const { big, small } = bulk(x), c0 = new THREE.Vector3(), q0 = new THREE.Vector3(); eachMesh(x, (m) => { if (m.isSkinnedMesh || !big.has(m)) return; const R = sizeOf(m), near = small.map(([q, r]) => { const uv = [q.material].flat()[0].map && q.geometry.attributes.uv, P = q.geometry.attributes.position; if (uv) { /* çizili yüz başı sarar: küresinin ortası başın içindedir, resmin ortasındaki köşe alınır */ let b = Infinity; for (let i = 0; i < uv.count; i++) { const e = Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5); if (e < b) { b = e; c0.fromBufferAttribute(P, i); } } } else c0.copy(q.geometry.boundingSphere.center); q.localToWorld(c0); const k = (uv ? 1.05 : 1) * r / (m.getWorldScale(q0).length() / Math.sqrt(3)); m.worldToLocal(c0); return [c0.x, c0.y, c0.z, k]; }).filter(([, , , k]) => k * 0 === 0 && k < 4 * R), mask = near.length ? `float q = 1.0; ${near.map(([a, b, d, k]) => `q = min(q, smoothstep(${(k * 0.75).toFixed(4)}, ${(k * 1.25).toFixed(4)}, length(p - vec3(${a.toFixed(4)}, ${b.toFixed(4)}, ${d.toFixed(4)}))));`).join(' ')} return q;` : null; const c = [m.material].flat()[0].color, f = createFur(m.geometry, { length: 0.1, mask, ...(c && { color: `#${c.getHexString()}`, tip: `#${c.clone().lerp(new THREE.Color('#ffffff'), 0.45).getHexString()}`, root: `#${c.clone().multiplyScalar(0.3).getHexString()}` }), ...o }); f.userData.skillPart = 'furShells'; m.add(f); steps.push((t) => f.update(t, clamp(lv('furShells', t)))); }); } }

    // ── Işın izleme ──
    let trace = null;
    if (opts.rayTracing) {
      const o = opts.rayTracing, tr = createRayTracer({ cube: 384 }), mode = o.mode ?? 'glass', make = (m = mode) => tr.material({ mode: m, tint: o.tint ?? (m === 'glass' ? '#f2fbff' : '#fff0d0'), bounces: clamp(Math.round(o.bounces ?? 7), 1, 12) }), balls = (o.balls ?? (o.on ? [] : [{ at: [-1.9, 1.5], r: 0.42 }, { at: [2.0, 1.4], r: 0.28, mode: 'mirror' }])).map((b) => { if (!KIND.p(b?.at)) throw new Error('skills: rayTracing: every ball needs "at": [x, z]'); const r = b.r ?? 0.35, m = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), make(b.mode)); m.position.set(b.at[0], b.at.length === 3 ? b.at[1] : y(b.at[0], b.at.at(-1)) + r + 0.02, b.at.at(-1)); add(m, 'rayTracing'); hide.push(m); return { m, r }; }), shiny = o.on ? make('mirror') : null;
      const L = o.on ? find(o.on) : []; swap('rayTracing', L, () => shiny); if (o.on) for (const [, x] of L) hide.push(x);
      trace = (t) => { const k = clamp(lv('rayTracing', t)); for (const { m } of balls) { m.visible = k > 0; m.scale.setScalar(Math.max(1e-3, k)); } if (!k) return; scene.updateMatrixWorld(); tr.update([], balls.map(({ m, r }) => [...m.getWorldPosition(V).toArray(), r * k])); const c = balls[0]?.m ?? L[0]?.[1]; if (c) { c.getWorldPosition(V); V.y += 0.25; tr.capture(renderer, scene, V.clone(), hide); } };
    }

    // ── Hava ve su ──
    let fire = null; if (opts.fire) { const { amount, from, to, ramp, at, ...o } = opts.fire; fire = place(createFire(o), at, [2.4, -1.3]); add(fire, 'fire'); hide.push(fire); steps.push((t) => fire.update(t, clamp(lv('fire', t), 0, 2))); }
    if (opts.aurora) { const { amount, from, to, ramp, ...o } = opts.aurora, A = createAurora(o); add(A, 'aurora'); hide.push(A); steps.push((t) => A.update(t, clamp(lv('aurora', t), 0, 3))); }
    if (opts.particles) { const { amount, from, to, ramp, at, ...o } = opts.particles, k = o.kind ?? 'magic', p = createParticles({ ...(k === 'magic' && { count: 1400 }), ...o, kind: k, center: [at?.[0] ?? 0, y(at?.[0] ?? 0, at?.at(-1) ?? 0), at?.at(-1) ?? -1.5] }); add(p, 'particles'); hide.push(p); steps.push((t) => p.update(t, clamp(lv('particles', t)))); }
    if (opts.rain) { const p = createRainfall({ count: Math.round(12000 * clamp(opts.rain.density ?? 1, 0, 6)) }); p.material.uniforms.uSun.value.copy(uni.uSunDir.value); add(p, 'rain'); hide.push(p); steps.push((t) => p.update(t, clamp(lv('rain', t)))); }
    let mirror = null;
    if (opts.planarReflection) {
      const y0 = group.getWorldPosition(V).y + y(0, 0), P = createPlanarReflection({ width, height, y: y0, scale: 0.5 }), s = wetSheet(P, 18), m = new THREE.Mesh(new THREE.CircleGeometry(18, 64).rotateX(-Math.PI / 2), s.m); m.position.y = y(0, 0) + 0.008; m.renderOrder = -4; add(m, 'planarReflection'); noMirror.push(m); hide.push(m); /* cam küreler zemindeki yansımanın önceki kareden kalanını görmesin */
      steps.push((t) => { const k = clamp(lv('planarReflection', t) * (opts.planarReflection.wet ?? 1)); m.visible = k > 0; s.u.uWet.value = k; s.u.uRain.value = lv('rain', t); s.u.uT.value = t; }); mirror = (t, camera) => { if (lv('planarReflection', t) > 0) P.render(renderer, scene, camera, [...noMirror, ...hide.filter((x) => x.userData.skillPart === 'rain')]); };
    }
    const airy = has('globalIllumination', 'reflection', 'atmosphericFog', 'volumetricLight', 'volumetricClouds') ? createScreenSkills({ width, height, sky: uni, sun: key }) : null;
    if (opts.volumetricClouds || opts.aurora) scene.traverse((m) => { if (m.isMesh && m.material?.side === THREE.BackSide && !m.userData.skillPart) m.material.depthWrite = false; }); // göğün önünde bulut: kubbe derinlik yazmasın
    const fogTint = opts.atmosphericFog?.color ? new THREE.Color(opts.atmosphericFog.color).toArray() : [1, 1, 1];
    if (airy) steps.push((t) => { const G = opts.globalIllumination, F = opts.atmosphericFog, g = lv('globalIllumination', t); Object.assign(airy.params, { time: t, gi: g * (G?.bounce ?? 1), ao: clamp(g * (G?.occlusion ?? 0.85)), giRadius: G?.radius ?? 1.2, reflection: clamp(lv('reflection', t)), floor: clamp(lv('reflection', t) * (opts.reflection?.floor ?? 0)), fog: lv('atmosphericFog', t) * (F?.density ?? 0.006), fogFalloff: F?.falloff ?? 0.1, fogTint, beams: lv('volumetricLight', t) * (opts.volumetricLight?.strength ?? 0.2), clouds: clamp(lv('volumetricClouds', t)), cover: opts.volumetricClouds?.cover ?? 0.5, cloudHeight: opts.volumetricClouds?.height ?? 260, lamps: lamps?.list.map((l) => l.l) ?? null }); });
    // ── Görünüş ── (look.js): bütün sahneye bakan geçişler
    const look = has('snowCover', 'caustics', 'heatHaze', 'lensFlare', 'filmLook', 'stylize') ? createLook({ width, height, sun: key, sunDir: uni.uSunDir.value }) : null;
    if (look) {
      const L = []; scene.traverse((o) => { if (o.isAmbientLight || o.isHemisphereLight) L.push(o); }); const gy = group.getWorldPosition(V).y + y(0, 0), C1 = new THREE.Color(), bodies = opts.snowCover ? Object.values(targets).filter((o) => !o.userData.skillProp).map((o) => { const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()); return { o, r: Math.max(0.35, Math.max(s.x, s.z) * 0.6), h: s.y + 0.6 }; }) : [];
      const sources = []; if (E?.visible || !key) sources.push({ dir: uni.uSunDir.value, color: new THREE.Color(...uni.uSkySun.value.toArray()).multiplyScalar(1 / Math.max(1, ...uni.uSkySun.value.toArray())), power: 1 }); else if (key) { const d = key.getWorldPosition(new THREE.Vector3()).sub(key.target.getWorldPosition(new THREE.Vector3())).normalize(); sources.push({ dir: d, color: key.color, power: 1 }); }
      steps.push((t) => {
        const P = look.params, amb = [0, 0, 0]; for (const l of L) { C1.copy(l.color); if (l.isHemisphereLight) C1.lerp(l.groundColor, 0.25); amb[0] += C1.r * l.intensity; amb[1] += C1.g * l.intensity; amb[2] += C1.b * l.intensity; } if (scene.environment) { const e = scene.environmentIntensity * 2.2; for (let i = 0; i < 3; i++) amb[i] += e * (uni.uSkyTop.value.toArray()[i] * 0.5 + uni.uSkyLow.value.toArray()[i] * 0.5); }
        const src = sources.slice(); if (lamps && opts.lensFlare) for (const l of lamps.list) { l.l.updateWorldMatrix(true, false); src.push({ at: new THREE.Vector3().setFromMatrixPosition(l.l.matrixWorld), color: l.l.color, power: 0.4 * clamp(l.l.intensity / 7) }); }
        Object.assign(P, { time: t, amb, ground: gy, haze: lv('heatHaze', t) * (opts.heatHaze?.strength ?? 1), snow: clamp(lv('snowCover', t) * (opts.snowCover?.depth ?? 1)), caustics: lv('caustics', t) * (opts.caustics?.strength ?? 0.8), causticScale: 0.16 * (opts.caustics?.scale ?? 1), flare: lv('lensFlare', t) * (opts.lensFlare?.strength ?? 1), sources: src, style: opts.stylize?.style ?? 'ink', styleOn: clamp(lv('stylize', t)), styleScale: opts.stylize?.scale ?? 1, film: opts.filmLook?.stock ?? 'cinema', filmOn: clamp(lv('filmLook', t)) });
        P.bodies = P.snow > 0 ? bodies.filter((b) => b.o.visible).map((b) => { b.o.getWorldPosition(V); return { x: V.x, y: V.y, z: V.z, r: b.r, h: b.h }; }) : [];
      });
    }
    const screen = airy || look ? (r, target, camera) => { const a = airy?.screen(r, target, camera) ?? null; return look?.screen(r, a ?? target.texture, target.depthTexture, camera) ?? a; } : undefined;
    // El kamerası: filmin kamerasının üstüne binen küçük dönüş ve kayma (kapalı biçimli; her karede kamera yeniden kurulduğu için birikmez).
    const shake = (t, camera) => shakeCamera(camera, t, lv('handheld', t) * (opts.handheld.strength ?? 1), opts.handheld.style);
    const focus = opts.depthOfField?.focus; if (focus && !targets[focus] && !own[focus]) throw new Error(`skills: depthOfField: nobody is called "${focus}" (${hint(focus, Object.keys({ ...targets, ...own }))})`); const target = own[focus] ?? targets[focus] ?? Object.values(targets)[0] ?? own.sculpture;
    return { root, screen, update(t, camera) {
      if (opts.handheld) shake(t, camera);
      for (const s of steps) s(t);
      camera.updateMatrixWorld(); let d = null; if (opts.depthOfField && target) { target.getWorldPosition(V); V.y += 0.8; d = Math.max(0.3, -V.applyMatrix4(camera.matrixWorldInverse).z); }
      lens(t, d); trace?.(t); mirror?.(t, camera);
    } };
  } };
}
