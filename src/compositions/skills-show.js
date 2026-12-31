// SKILLS — gri bir küpten yaşayan bir şehre: 33 görüntü becerisi, müziğin her ölçüsünde biri. Sonra hepsi söner ve son düşüşte aynı anda açılır.
// Sahne tek ve kesintisizdir; her beceri vithree/kit içindeki aynı becerilerdir (docs/skills.md), burada yalnız şiddetleri zamana bağlanır.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, loadAudio, loadModel, createOverlay, textPlane, smoothstep, clamp, lerp, mulberry32 } from 'vithree';
import { createBand, autoScore, SKILLS, modelField, modelGeometry, perlinFbm, scatter, surface, material, tune, emissiveScreen, createSky, createDynamicLights, softShadows, createPlanarReflection, createFur, createParticles, createRainfall, createScreenSkills, createRayTracer } from 'vithree/kit';

const SONG = Object.values(import.meta.glob('../../marketing/music/radio-drop.mp3', { eager: true, query: '?url', import: 'default' }))[0]; // vidAS: "Radio Drop" (depoda yok; yoksa film kendi müziğini besteler)
const FPS = 30, BEAT = 60 / 130.12, OFF = 0.248, JUMP = 136, RESUME = 236, DROP = JUMP + (244 - RESUME), END = JUMP + (292 - RESUME);
const at = (b) => OFF + b * BEAT, SECONDS = at(END) + 2.2, beatOf = (t) => (t - OFF) / BEAT;
const ORDER = ['modeling', 'highPoly', 'baseColor', 'perlinNoise', 'proceduralTexture', 'textures', 'normalMap', 'materials', 'lighting', 'environmentMap', 'pbr', 'softShadows', 'reflection', 'globalIllumination', 'dynamicLight', 'furShells', 'model3d', 'proceduralGeneration', 'instancing', 'interiorMapping', 'emissive', 'emissiveMap', 'planarReflection', 'rain', 'rayTracing', 'volumetricClouds', 'atmosphericFog', 'particles', 'volumetricLight', 'bloom', 'depthOfField', 'toneMapping', 'postProcessing'];
const START = Object.fromEntries(ORDER.map((k, i) => [k, 4 + i * 4]));
const e3 = (x) => { const u = 1 - clamp(x); return 1 - u * u * u; };
/** Becerinin b vuruşundaki şiddeti: kendi ölçüsünde açılır, arada hepsi söner, son düşüşte birlikte gelir. */
const level = (k, b) => { if (b >= DROP) return 1; if (b >= JUMP) return 1 - smoothstep(0, 1.2, b - JUMP); return e3((b - START[k]) / 1.6); };

// Kamera: [vuruş, yer, bakış, görüş açısı]
const CAM = [
  [0, [3.4, 1.7, 5.4], [0, 0.62, 0], 30], [8, [2.4, 1.5, 4.9], [0, 0.68, 0], 30], [15, [-1.6, 1.5, 4.8], [0, 0.66, 0], 31], [19, [-3.4, 2.5, 6.4], [0, 0.5, -0.6], 36], [24, [-1.2, 1.55, 7.2], [0, 1.0, -1.6], 36], [28, [0.9, 1.0, 4.6], [0.1, 0.7, 0], 32], [33, [2.2, 1.25, 6.4], [0, 0.72, 0], 35],
  [37, [1.6, 1.0, 6.2], [0, 0.85, 0], 36], [42, [-1.6, 0.85, 6.4], [0.1, 1.0, 0], 38], [47, [-1.9, 1.0, 4.9], [-0.2, 0.75, 0], 34], [52, [0.4, 0.62, 5.6], [0, 0.72, 0], 34], [58, [1.7, 0.95, 4.7], [0, 0.72, 0], 34], [64, [0.9, 1.15, 4.0], [0, 0.78, 0], 30], [68, [-0.7, 1.1, 3.9], [0, 0.78, 0], 32], [72, [-1.5, 1.1, 7.2], [0, 0.95, 0], 38],
  [76, [-2.6, 5.0, 14.5], [0, 5.0, -14], 46], [80, [-3.6, 21, 34], [0, 12, -60], 50], [84, [-7.6, 6.2, -9], [-13.2, 6.6, -31], 42], [88, [-4.6, 4.0, 6.5], [-2.0, 6.0, -30], 46], [92, [1.4, 1.7, 9.2], [0, 1.9, -3], 42], [96, [1.7, 0.55, 7.4], [0, 1.1, -2], 42], [100, [0.7, 0.62, 5.9], [-0.1, 0.82, 0], 38], [104, [-0.6, 0.85, 4.5], [-0.35, 0.72, 0.4], 34],
  [107.4, [-1.0, 0.7, 7.4], [0, 9.5, -16], 56], [112, [-1.0, 1.2, 9.6], [0, 2.4, -10], 46], [116, [0.6, 1.0, 7.2], [0, 1.3, -4], 42], [121, [1.5, 0.95, 7.0], [0.1, 1.25, -3], 40], [126, [1.25, 0.95, 4.7], [0, 0.8, 0], 32], [131, [-0.9, 1.0, 5.2], [0, 0.9, 0], 34], [136, [-1.7, 1.25, 6.6], [0, 0.95, 0], 36],
  [138.5, [3.0, 1.6, 6.0], [0, 0.62, 0], 31], [DROP - 0.2, [2.3, 1.3, 3.9], [0, 0.62, 0], 30], [DROP + 0.4, [2.6, 0.75, 7.0], [0, 1.25, -3], 44], [DROP + 10, [-2.0, 0.6, 5.4], [0, 0.95, 0], 38], [DROP + 18, [-1.6, 1.0, 4.2], [0, 0.8, 0], 32], [DROP + 25, [2.2, 1.3, 7.5], [0, 1.5, -4], 42], [DROP + 33, [3.5, 26, 40], [0, 14, -60], 50], [DROP + 40, [0.6, 92, 92], [0, 88, -160], 50], [DROP + 60, [-0.4, 100, 70], [0, 100, -180], 48],
];
const cam = (b) => { // Catmull–Rom: hız sürekli
  let i = 0; while (i < CAM.length - 2 && CAM[i + 1][0] <= b) i++; const p = CAM[Math.max(0, i - 1)], q = CAM[i], r = CAM[i + 1], s = CAM[Math.min(CAM.length - 1, i + 2)], h = r[0] - q[0], u = clamp((b - q[0]) / h), cut = (a, c) => Math.abs(a[0] - (DROP - 0.2)) < 0.01 && c === 1;
  const H = (a0, a1, a2, a3) => { const m1 = ((a2 - a0) / (r[0] - p[0] || 1)) * h * 0.8, m2 = ((a3 - a1) / (s[0] - q[0] || 1)) * h * 0.8, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a1 + (u3 - 2 * u2 + u) * (cut(q, 1) ? 0 : m1) + (-2 * u3 + 3 * u2) * a2 + (u3 - u2) * m2; };
  const v = (k) => [0, 1, 2].map((c) => H(p[k][c], q[k][c], r[k][c], s[k][c])); return { pos: v(1), look: v(2), fov: H(p[3], q[3], r[3], s[3]) };
};

const BODY = [
  { shape: 'sphere', r: [0.5, 0.5, 0.45], at: [0, 0.6, 0] }, { shape: 'sphere', r: [0.43, 0.38, 0.4], at: [0, 0.95, 0.03], blend: 0.22 }, { shape: 'sphere', r: [0.17, 0.12, 0.12], at: [0, 0.83, 0.37], blend: 0.1 },
  { shape: 'capsule', from: [0.24, 1.18, 0], to: [0.42, 1.52, -0.04], r: [0.13, 0.06], blend: 0.1 }, { shape: 'capsule', from: [-0.24, 1.18, 0], to: [-0.42, 1.52, -0.04], r: [0.13, 0.06], blend: 0.1 },
  { shape: 'sphere', r: [0.18, 0.11, 0.26], at: [0.23, 0.11, 0.14], blend: 0.09 }, { shape: 'sphere', r: [0.18, 0.11, 0.26], at: [-0.23, 0.11, 0.14], blend: 0.09 },
  { shape: 'capsule', from: [0.42, 0.72, 0.08], to: [0.58, 0.46, 0.26], r: [0.11, 0.085], blend: 0.09 }, { shape: 'capsule', from: [-0.42, 0.72, 0.08], to: [-0.58, 0.46, 0.26], r: [0.11, 0.085], blend: 0.09 },
  { shape: 'capsule', from: [0, 0.35, -0.38], to: [0.1, 0.62, -0.8], r: [0.12, 0.07], blend: 0.12 },
];
const ORBS = ['gold', 'carpaint', 'ceramic', 'copper', 'velvet', 'pearl', 'chrome', 'jade'];

export default defineComposition({
  id: 'skills-show', width: 1920, height: 1080, fps: FPS, durationInFrames: Math.round(FPS * SECONDS),

  async audio(ctx, info) {
    if (!SONG) { autoScore(createBand(ctx), { style: 'electronic', bpm: 130, duration: SECONDS, level: 0.6 }); return; }
    const buf = await loadAudio(ctx, SONG), cut = at(JUMP), X = 0.03, play = (t, off, dur, a, z) => { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.connect(g).connect(ctx.destination); g.gain.setValueAtTime(a ? 0 : 0.9, t); if (a) g.gain.linearRampToValueAtTime(0.9, t + a); g.gain.setValueAtTime(0.9, t + dur - z); g.gain.linearRampToValueAtTime(0, t + dur); s.start(t, off, dur); };
    play(0, 0, cut, 0, X); play(cut - X, at(RESUME) - X, info.duration - cut + X, X, 1.6);
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' }); await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height, stage = new Stage({ renderer, width, height, bloom: { strength: 0, radius: 0.7, threshold: 1.15 } });
    softShadows(renderer);
    const scene = Object.assign(new THREE.Scene(), { fog: new THREE.Fog(new THREE.Color(0.42, 0.43, 0.45), 9, 34) }), camera = new THREE.PerspectiveCamera(35, aspect, 0.1, 1400);

    // ── Gök ve ışık ──
    const sky = createSky({ top: '#0c1a4e', mid: '#5a5596', low: '#f2703c', ground: '#241c26', sun: [5.5, 2.5, 1.2], dir: [0.02, 0.125, -1], stars: 0 }); scene.add(sky.mesh);
    const hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 2.4), sun = new THREE.DirectionalLight('#ffffff', 0), fill = new THREE.DirectionalLight('#a9c0ff', 0), rim = new THREE.DirectionalLight('#ffffff', 0); scene.add(hemi, sun, sun.target, fill, rim);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(4096); Object.assign(sun.shadow.camera, { near: 1, far: 420 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03; fill.position.set(-4, 5, 7); rim.position.set(5, 5, -6);
    const lights = createDynamicLights({ count: 4, radius: 2.6, height: 2.5, wave: 0.14, power: 11, reach: 9 }); scene.add(lights.group);

    // ── Zemin ──
    const groundMat = surface(new THREE.MeshStandardMaterial({ color: '#8d8a86', roughness: 0.9 }), { texture: 'tiles', tint: '#7d7f88', space: 'world' }), ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), groundMat); ground.receiveShadow = true; scene.add(ground);
    const HN = 150, hills = new THREE.Mesh(new THREE.PlaneGeometry(44, 44, HN, HN).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })); hills.receiveShadow = true; hills.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array((HN + 1) ** 2 * 3), 3)); scene.add(hills);
    const planar = createPlanarReflection({ width, height, scale: 0.5 }); planar.connect(groundMat);

    // ── Kahraman ──
    const hero = new THREE.Group(); scene.add(hero);
    const creature = modelField(BODY), cube = (x, y, z) => { const a = Math.abs(x) - 0.5, b = Math.abs(y - 0.5) - 0.5, c = Math.abs(z) - 0.5; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0); }, BOX = [-0.85, -0.15, -1.05, 0.85, 1.75, 0.65], cache = new Map();
    const shapeAt = (mix, cell) => { const k = `${mix.toFixed(3)}/${cell}`; if (!cache.has(k)) { if (cache.size > 12) { const [o] = cache.keys(); if (!o.startsWith('1.000')) { cache.get(o).dispose(); } cache.delete(o); } cache.set(k, modelGeometry((x, y, z) => lerp(cube(x, y, z), creature(x, y, z), mix), { cell, box: BOX })); } return cache.get(k); };
    const FINE = modelGeometry(creature, { cell: 0.022, box: BOX }), COARSE = modelGeometry(creature, { cell: 0.075, box: BOX });
    const skin = surface(new THREE.MeshStandardMaterial({ color: '#f07f2e', roughness: 0.9, flatShading: true }), { texture: 'scales', tint: '#f07f2e' }), body = new THREE.Mesh(FINE, skin); body.castShadow = body.receiveShadow = true; hero.add(body);
    const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#9a9a9a', roughness: 0.9 })); boxMesh.castShadow = boxMesh.receiveShadow = true; hero.add(boxMesh);
    const wire = new THREE.Mesh(FINE, new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.5 })); wire.scale.setScalar(1.002); hero.add(wire);
    const fur = createFur(FINE, { length: 0.105, layers: 56, density: 62, color: '#f27a26', tip: '#ffd9a6', root: '#6b2410', curl: 0.5, droop: 0.5, wind: 0.35, mask: 'float f = length((p - vec3(0.0, 0.87, 0.5)) * vec3(1.0, 1.1, 0.8)), e = min(length(p - vec3(0.172, 1.0, 0.375)), length(p - vec3(-0.172, 1.0, 0.375))); return mix(0.16, 1.0, smoothstep(0.08, 0.26, f)) * mix(0.35, 1.0, smoothstep(0.1, 0.2, e));', coat: 'float b = smoothstep(0.34, 0.12, length((p - vec3(0.0, 0.56, 0.44)) * vec3(1.0, 0.85, 0.6))), s = smoothstep(0.1, 0.32, perlin(p * vec3(2.2, 6.5, 2.2) + 3.0)) * smoothstep(0.2, -0.15, p.z); return mix(mix(c, vec3(0.32, 0.07, 0.02), s * 0.75), vec3(1.0, 0.86, 0.66), b);' }); hero.add(fur);
    const eyeGeo = new THREE.SphereGeometry(0.115, 72, 48), P = eyeGeo.attributes.position, col = new Float32Array(P.count * 3), C = new THREE.Color(); for (let i = 0; i < P.count; i++) { const a = Math.acos(clamp(P.getZ(i) / 0.115, -1, 1)); C.set(a < 0.4 ? '#050507' : a < 0.74 ? '#1aa6b8' : '#fbf8f2'); if (a > 0.66 && a < 0.76) C.set('#0b3d4c'); col.set([C.r, C.g, C.b], i * 3); } eyeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }), eyes = [-1, 1].map((s) => { const m = new THREE.Mesh(eyeGeo, eyeMat); m.position.set(s * 0.172, 1.0, 0.375); hero.add(m); return m; });
    const dark = new THREE.MeshPhysicalMaterial({ color: '#23110d', roughness: 0.25, clearcoat: 1 }), nose = new THREE.Mesh(new THREE.SphereGeometry(0.058, 32, 20).scale(1.25, 0.85, 0.8), dark); nose.position.set(0, 0.90, 0.53); hero.add(nose);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.013, 12, 40, 2.4).rotateZ(-Math.PI / 2 - 1.2).rotateX(-0.12), dark); smile.position.set(0, 0.835, 0.515); hero.add(smile); const face = [...eyes, nose, smile];

    const stone = new THREE.MeshStandardMaterial({ color: '#3b3d44', roughness: 0.6 });
    // ── Malzeme küreleri ──
    const orbs = ORBS.map((n, i) => { const a = lerp(-1.24, 1.24, i / (ORBS.length - 1)) + Math.PI, r = 2.55, m = material(n), g = new THREE.Group(), full = { r: m.roughness, m: m.metalness, c: m.clearcoat, s: m.sheen, i: m.iridescence, color: m.color.clone() };
      if (n === 'ceramic') surface(m, { texture: 'marble', tint: '#f6f1ea' }); else surface(m, {});
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 96, 64), m), base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.16, 48), stone); ball.position.y = 0.47; base.position.y = 0.08; for (const o of [ball, base]) { o.castShadow = o.receiveShadow = true; g.add(o); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.012, 10, 64).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff' })); ring.position.y = 0.165; g.add(ring); g.position.set(Math.sin(a) * -r, 0, Math.cos(a) * r * 0.62 + 0.1); scene.add(g); return { g, ball, m, full, ring, tone: new THREE.Color(['#ffb02e', '#2f6bff', '#ff4fa0', '#ff6a3a', '#ff2f7d', '#9a7bff', '#35d6ff', '#3dffa8'][i]) }; });

    // ── Doku panoları: önce resim, sonra ışıyan ekran ──
    const art = (g, w, h, t, k) => { const L = g.createLinearGradient(0, 0, w, h); L.addColorStop(0, k ? '#ff2f6d' : '#1537ff'); L.addColorStop(1, k ? '#ffb01f' : '#12e0c8'); g.fillStyle = L; g.fillRect(0, 0, w, h); g.globalAlpha = 0.9; const R = mulberry32(k + 5);
      for (let i = 0; i < 26; i++) { const x = ((R() + t * 0.03 * (R() - 0.3)) % 1 + 1) % 1, y = R(), r = 20 + R() * 90; g.fillStyle = ['#ffffff', '#0b0d24', k ? '#7a1cff' : '#ff3d7f'][i % 3]; g.globalAlpha = 0.16 + 0.35 * R(); g.beginPath(); if (i % 2) g.arc(x * w, y * h, r, 0, 7); else g.rect(x * w - r, y * h - 8, r * 2.4, 16); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = '#ffffff'; g.font = `900 ${h * 0.34}px Inter`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k ? 'PLAY' : 'vithree', w / 2, h * 0.45); for (let i = 0; i < 32; i++) { const v = Math.abs(Math.sin(i * 0.7 + t * 5.1) * Math.sin(i * 1.9 - t * 3.3)); g.fillRect(w * (0.12 + i * 0.024), h * 0.88 - v * h * 0.17, w * 0.015, v * h * 0.17 + 4); } };
    const boards = [0, 1].map((k) => { const s = emissiveScreen((g, w, h, t) => art(g, w, h, t, k), { width: 1024, height: 576, glow: 1.5 }), G = new THREE.Group(), p = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.59), s.material), f = new THREE.Mesh(new THREE.BoxGeometry(4.78, 2.77, 0.16), stone); s.material.map = s.map; s.material.color.set('#ffffff'); s.material.roughness = 0.45; p.position.set(0, 1.75, 0.085); f.position.set(0, 1.75, 0); f.castShadow = p.receiveShadow = true;
      const legs = [-1.9, 1.9].map((x) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.12), stone); l.position.set(x, 0.2, 0); return l; }); G.add(f, p, ...legs); G.position.set(k ? 5.1 : -5.1, 0, -4.4); G.rotation.y = k ? -0.42 : 0.42; scene.add(G); return { ...s, G }; });

    // ── Şehir: tohumdan üretilen kuleler; geniş bir cadde güneşe açılır ──
    const facade = surface(new THREE.MeshStandardMaterial({ color: '#8b857f', roughness: 0.85 }), { texture: 'concrete', tint: '#9a9088', facade: { bay: 2.7, floor: 3.2, lit: 0.52 }, amounts: { normal: 0.6 } }), unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), R0 = mulberry32(12), plots = [];
    for (let iz = 0; iz < 46; iz++) for (let ix = -24; ix < 24; ix++) { const x = (ix + 0.5) * 21 + Math.sign(ix + 0.5) * 6.5, z = 14 - iz * 20, near = Math.abs(ix + 0.5) < 1 && iz < 24, a = R0(), b = R0(), c = R0(), d = R0(); if (iz < 3 && Math.abs(x) < 34) continue; if (z > -14 && Math.abs(x) < 22) continue; const h = (near ? 22 + 44 * a * a : 14 + 62 * a ** 3) * (1 + 0.5 * smoothstep(-150, -500, z)); plots.push({ x: x + (b - 0.5) * 3, z: z + (c - 0.5) * 3, w: 12 + 5 * c, d: 11 + 5 * b, h, near, r: d, dist: Math.hypot(x, z) }); if (h > 34 && d > 0.45) plots.push({ x: x + (b - 0.5) * 3, z: z + (c - 0.5) * 3, w: 7.5, d: 7, h: h * 1.32, near, r: d, dist: Math.hypot(x, z) }); }
    const tones = ['#b9a48e', '#8e9bab', '#c9beb0', '#7d6f68', '#a8705a', '#6f7f8c'], city = scatter(unit, facade, { count: plots.length, seed: 3, place: (i, R) => ({ at: [plots[i].x, 0, plots[i].z], scale: [plots[i].w, plots[i].h, plots[i].d], color: tones[Math.floor(R() * tones.length)] }) }); scene.add(city);
    const lampM = new THREE.MeshBasicMaterial({ color: '#777777' }), poleM = new THREE.MeshStandardMaterial({ color: '#22252b', roughness: 0.5, metalness: 0.7 }), lampAt = (i) => [(i % 2 ? 1 : -1) * 9.2, 0, -9 - Math.floor(i / 2) * 11], poles = scatter(new THREE.CylinderGeometry(0.05, 0.08, 4.6, 10).translate(0, 2.3, 0), poleM, { count: 76, place: (i) => ({ at: lampAt(i) }) }), heads = scatter(new THREE.SphereGeometry(0.24, 20, 14).translate(0, 4.75, 0), lampM, { count: 76, place: (i) => ({ at: lampAt(i) }), shadows: false }); scene.add(poles, heads);
    const treeG = new THREE.IcosahedronGeometry(1, 4); { const p = treeG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.42 * perlinFbm(x * 1.7, y * 1.7, z * 1.7, 4); p.setXYZ(i, x * k, y * k * 1.15 + 2.5, z * k); } treeG.computeVertexNormals(); }
    const trees = scatter(treeG, surface(new THREE.MeshStandardMaterial({ color: '#4d6b34', roughness: 0.95 }), { texture: 'earth', tint: '#5f8a3a', amounts: { normal: 0.7 } }), { count: 900, seed: 8, place: (i, R) => ({ at: [(R() < 0.5 ? -1 : 1) * (i < 60 ? 11.2 : 11 + 21 * Math.floor(R() * 14)), 0, i < 60 ? -14.5 - Math.floor(i / 2) * 11 : 10 - R() * 520], turn: R() * 6.28, scale: 0.75 + R() * 0.6 }) }); scene.add(trees);
    const O = new THREE.Object3D();
    const raise = (gen, inst) => { plots.forEach((q, i) => { const own = q.near ? gen : inst, k = own >= 1 ? 1 : e3(clamp(own * 1.9 - 0.9 * clamp(q.dist / (q.near ? 420 : 900)))); O.position.set(q.x, k ? 0 : -500, q.z); O.scale.set(q.w, Math.max(0.001, q.h * k), q.d); O.updateMatrix(); city.setMatrixAt(i, O.matrix); }); city.instanceMatrix.needsUpdate = true; };

    // ── Hazır modeller ──
    const fox = await loadModel('/models/Fox.glb', { height: 0.8 }), robot = await loadModel('/models/RobotExpressive.glb', { height: 1.55 }); scene.add(fox.root, robot.root); robot.root.position.set(1.75, 0, -0.5); robot.root.rotation.y = -0.5;

    // ── Işın izleme, parçacık, yağmur, ekran uzayı ──
    const tracer = createRayTracer({ cube: 512 }), glassAt = [[-1.18, 0.5, 1.05, 0.42], [1.42, 0.3, 1.3, 0.25]], glass = glassAt.map(([x, y, z, r], i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 128, 96), tracer.material({ mode: 'glass', tint: i ? '#ffd9ec' : '#f2fbff', dispersion: 0.025 })); m.position.set(x, y, z); m.castShadow = false; scene.add(m); return m; });
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.2, 0.066, 260, 32, 2, 3), tracer.material({ mode: 'mirror', tint: '#ffe2ae' })); knot.position.set(0.78, 0.36, 1.5); knot.castShadow = true; scene.add(knot);
    const proxy = new THREE.Mesh(COARSE); const sparks = createParticles({ kind: 'magic', center: [0, 0, -0.5], count: 3200 }), embers = createParticles({ kind: 'embers', center: [0, 0, -6], box: [26, 9, 24], count: 3000 }), rain = createRainfall({ count: 26000 }); rain.material.uniforms.uSun.value.copy(sky.uniforms.uSunDir.value); scene.add(sparks, embers, rain);
    const air = createScreenSkills({ width, height, sky: sky.uniforms, sun }), AP = air.params;

    // ── Yazılar ──
    const ui = createOverlay(aspect), left = -aspect + 0.13, byId = Object.fromEntries(SKILLS.map((s) => [s.id, s])), shadow = { color: 'rgba(0,0,0,0.55)', blur: 0.22 }, put = (m, x, y) => { m.position.set(x, y, 0); m.visible = false; ui.add(m); return m; };
    const names = ORDER.map((k, i) => ({ no: put(textPlane(String(i + 1).padStart(2, '0'), { font: '700 120px Inter', size: 0.06, align: 'left', hud: true, shadow }), left, -0.585), name: put(textPlane(byId[k].label, { font: '900 200px Inter', size: 0.17, align: 'left', hud: true, letterSpacing: -0.02, shadow }), left, -0.755), key: put(textPlane(`"${k}": ${JSON.stringify(byId[k].sample ?? 1)}`, { font: '700 100px Menlo, monospace', size: 0.048, align: 'left', hud: true, color: '#ffffff', shadow }), left, -0.845) }));
    const ticks = ORDER.map((_, i) => { const w = (2 * aspect - 0.26) / ORDER.length, m = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.82, 0.008), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, toneMapped: false })); m.position.set(left + w * (i + 0.41), -0.925, 0); m.renderOrder = 1000; ui.add(m); return m; });
    const one = put(textPlane('It starts with a cube.', { font: '900 200px Inter', size: 0.12, align: 'left', hud: true, letterSpacing: -0.02, shadow }), left, -0.77), off = put(textPlane('33 skills. One line.', { font: '900 200px Inter', size: 0.12, align: 'left', hud: true, letterSpacing: -0.02, shadow }), left, -0.72), line = put(textPlane('"skills": "all"', { font: '700 130px Menlo, monospace', size: 0.075, align: 'left', hud: true, shadow }), left, -0.85);
    const logo = put(textPlane('vithree', { font: '900 260px Inter', size: 0.44, hud: true, letterSpacing: -0.03, shadow }), 0, 0.53), tag = put(textPlane('Video from one JSON file', { font: '700 120px Inter', size: 0.085, hud: true, shadow }), 0, 0.33);
    ui.crisp = true; stage.overlay = ui; const inks = []; ui.scene.traverse((o) => { if (o.material?.color) inks.push(o.material); });

    let envTex = null; const D0 = new THREE.Vector3(0.45, 0.75, 0.62).normalize(), D1 = sky.uniforms.uSunDir.value.clone(), dir = new THREE.Vector3(), white = new THREE.Color('#fff3e2'), gold = new THREE.Color('#ff9a52'), gray = new THREE.Color('#8d8a86'), T = new THREE.Vector3(), hide = [];
    sky.uniforms.uSkyMix.value = 1; envTex = sky.bake(renderer); scene.environment = envTex;

    const update = (ctx) => {
      const t = ctx.globalFrame / FPS, b = beatOf(t), k = Object.fromEntries(ORDER.map((n) => [n, level(n, b)])), pulse = Math.exp(-5 * (((b % 1) + 1) % 1)), hit = b > 36 ? pulse : pulse * 0.4;
      const c = cam(b); camera.position.set(c.pos[0], Math.max(0.5, c.pos[1]), c.pos[2]); camera.fov = c.fov; camera.lookAt(...c.look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      // Işık: düz gri → takım → gün batımı
      const L = k.lighting, E = k.environmentMap; dir.copy(D0).lerp(D1, E).normalize(); T.set(lerp(0, 0, E), 0, lerp(0, -26, k.proceduralGeneration)); const reach = lerp(7, 62, k.proceduralGeneration); Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach * 0.4 }); sun.shadow.camera.updateProjectionMatrix();
      sun.target.position.copy(T); sun.target.updateMatrixWorld(); sun.position.copy(T).addScaledVector(dir, 210); sun.intensity = lerp(2.8 * L, 6.2, E * L); sun.color.copy(white).lerp(gold, E); sun.shadow.radius = k.softShadows; fill.intensity = lerp(0.9, 1.7 + 1.1 * k.toneMapping, E) * L; rim.intensity = 1.8 * L * (1 - E); hemi.intensity = lerp(2.5, lerp(0.55, 0.5, E), L); hemi.color.set('#ffffff').lerp(C.set('#8fa2e0'), E); hemi.groundColor.set('#6d6d72').lerp(C.set('#7a5a4a'), E);
      sky.uniforms.uSkyMix.value = E; const fk = 1 / Math.max(1e-3, 1 - E); scene.fog.near = 9 * fk; scene.fog.far = 34 * fk; scene.environmentIntensity = 0.95 * E; lights.update(t, k.dynamicLight * (0.75 + 0.5 * hit));
      // Kahraman
      const M = k.modeling, hp = k.highPoly, step = b < JUMP ? b - START.highPoly : 99, cell = step < 0 ? 0.15 : step < 1 ? 0.095 : step < 2 ? 0.055 : 0.022, mix = b < JUMP ? smoothstep(0, 3.2, b - START.modeling) : M, plain = mix <= 0.001; boxMesh.visible = plain; body.visible = !plain; if (!plain) body.geometry = mix > 0.999 && cell === 0.022 ? FINE : shapeAt(Math.round(mix * 30) / 30, hp > 0 || b >= JUMP ? cell : 0.15);
      const flat = body.geometry !== FINE; if (skin.flatShading !== flat) { skin.flatShading = flat; skin.needsUpdate = true; } wire.geometry = body.geometry; wire.visible = !plain && b < JUMP && b > START.modeling && b < START.baseColor + 1; wire.material.opacity = 0.42 * smoothstep(START.baseColor + 1, START.baseColor - 1, b);
      const bc = k.baseColor; tune(skin, { uSkBase: bc, uSkTex: k.proceduralTexture, uSkNrm: k.normalMap * 1.2, uSkPbr: k.pbr, uSkTime: t }); face.forEach((m) => { m.visible = mix > 0.9 && (bc > 0.02 || b >= DROP); m.scale.setScalar(Math.max(0.01, bc)); });
      const bounce = mix > 0.9 && b > 36 && (b < JUMP || b >= DROP) ? 1 : 0, ph = ((b % 1) + 1) % 1, hop = Math.sin(Math.PI * ph) * 0.09 * bounce, sq = 1 - 0.07 * Math.exp(-9 * ph) * bounce; hero.position.y = hop; hero.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); hero.rotation.y = 0.16 * Math.sin(b * Math.PI / 4) * bounce + (b < START.modeling + 4 ? -0.12 * (1 - mix) : 0) + (b >= JUMP && b < DROP ? -0.12 * (1 - mix) : 0); { const ant = b >= JUMP && b < DROP ? smoothstep(DROP - 3, DROP, b) : 0; if (ant > 0) { hero.scale.multiplyScalar(1 + 0.1 * ant); hero.rotation.y += 0.09 * ant * Math.sin(t * 61); hero.rotation.z = 0.04 * ant * Math.sin(t * 73); } else hero.rotation.z = 0; } fur.update(t, k.furShells); fur.material.roughness = 0.72; hero.updateMatrixWorld(true);
      const blink = Math.max(0, 1 - Math.abs(((t * 0.37) % 1) - 0.5) * 60); eyes.forEach((m) => { m.scale.set(Math.max(0.01, bc), Math.max(0.01, bc * (1 - 0.92 * blink)), Math.max(0.01, bc)); m.lookAt(lerp(hero.position.x + m.position.x, camera.position.x, 0.55), lerp(1.0, camera.position.y, 0.4), 6); });
      hero.updateMatrixWorld(true);
      // Zemin ve Perlin tepeleri
      const pn = b < JUMP ? smoothstep(0, 1.4, b - START.perlinNoise) * (1 - smoothstep(0, 1.0, b - START.proceduralTexture)) : 0; hills.visible = pn > 0.001; ground.position.y = -0.2 * smoothstep(0, 1, pn);
      if (hills.visible) { const p = hills.geometry.attributes.position, q = hills.geometry.attributes.color; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), m = smoothstep(1.0, 4.4, r) * (1 - smoothstep(17, 21.5, r)), n = perlinFbm(x * 0.27, t * 0.42, z * 0.27, 5), h = Math.max(0, n + 0.34) * 2.5; p.setY(i, 0.01 + m * h * pn - (r > 21.4 ? 0.05 : 0)); const v = clamp(h * 0.62); C.setHSL(lerp(0.62, 0.05, v), 0.75, 0.22 + 0.42 * v).lerp(gray, 1 - smoothstep(0, 1, pn) * m); q.setXYZ(i, C.r, C.g, C.b); } p.needsUpdate = q.needsUpdate = true; hills.geometry.computeVertexNormals(); }
      const px = k.proceduralTexture, wet = k.planarReflection; tune(groundMat, { uSkBase: 1, uSkTex: px, uSkNrm: k.normalMap * 1.1, uSkPbr: k.pbr, uSkWet: wet, uSkPlanar: wet, uSkRain: k.rain, uSkRefl: k.reflection * 0.8 * (1 - wet), uSkTime: t }); if (b < 60 && b > START.proceduralTexture) groundMat.userData.skill.uSkWave.value.set(0, 0, 0, 90 * smoothstep(0.95, 5, b - START.proceduralTexture)); else groundMat.userData.skill.uSkWave.value.w = -1;
      // Küreler: malzeme → PBR
      orbs.forEach((o, i) => { const on = b < JUMP || b >= DROP ? (b >= DROP ? 1 : e3((b - START.materials - i * 0.16) / 1.0)) : 1 - smoothstep(0, 1, b - JUMP), p = k.pbr; o.g.visible = on > 0.01; o.g.scale.setScalar(Math.max(0.01, on)); o.ball.position.y = 0.47 + 0.03 * Math.sin(t * 2 + i); o.ball.rotation.y = t * 0.3; o.m.roughness = lerp(0.95, o.full.r, p); o.m.metalness = o.full.m * p; o.m.clearcoat = o.full.c * p; o.m.sheen = o.full.s * p; o.m.iridescence = o.full.i * p; tune(o.m, { uSkRefl: k.reflection, uSkPbr: p }); o.ring.material.color.copy(o.tone).multiplyScalar(lerp(0.18, 5, k.emissive)); });
      boards.forEach((s, i) => { const on = b < JUMP || b >= DROP ? (b >= DROP ? 1 : e3((b - START.textures - i * 0.5) / 1.4)) : 1 - smoothstep(0, 1, b - JUMP); s.G.visible = on > 0.01; s.G.position.y = lerp(-3.4, 0, on); s.update(k.emissiveMap > 0 ? t : 1.2, k.emissiveMap); s.material.color.setScalar(lerp(0.85, 0.08, k.emissiveMap)); });
      // Şehir
      const gen = b < JUMP ? clamp((b - START.proceduralGeneration) / 3.4) : k.proceduralGeneration, inst = b < JUMP ? clamp((b - START.instancing) / 3.6) : k.instancing; city.visible = gen > 0; poles.visible = heads.visible = trees.visible = inst > 0.02; if (gen > 0) raise(gen, inst); trees.scale.y = poles.scale.y = heads.scale.y = Math.max(0.01, e3(inst * 1.6)); tune(facade, { uSkIn: k.interiorMapping, uSkGlow: k.emissive * 1.5, uSkNrm: 0.6, uSkRefl: 0, uSkTime: t }); lampM.color.setRGB(1.0, 0.72, 0.42).multiplyScalar(lerp(0.35, 9, k.emissive));
      // Modeller
      const m3 = k.model3d, a = t * 1.15 + 1.6, back = b >= DROP ? 1 : smoothstep(76, 79, b); fox.root.visible = robot.root.visible = m3 > 0.02; fox.root.position.set(Math.sin(a) * 3.35, 0, Math.cos(a) * lerp(2.3, 0.95, back) - lerp(0.2, 2.75, back)); fox.root.rotation.y = a + Math.PI / 2; fox.root.scale.setScalar(Math.max(0.01, m3)); fox.pose('Run', t * 0.95); robot.root.scale.setScalar(Math.max(0.01, m3)); robot.pose('Dance', t * 1.04);
      const calm = b >= DROP ? 0.4 : lerp(1, 0.3, smoothstep(116, 119, b)), dry = b >= DROP ? 0.35 : lerp(1, 0.45, smoothstep(100, 104, b)); sparks.update(t, k.particles * calm); embers.update(t, k.particles * calm); rain.update(t, k.rain * dry);
      // Ekran uzayı
      Object.assign(AP, { time: t, gi: k.globalIllumination * 1.25, ao: k.globalIllumination * 0.95, giRadius: 1.5, reflection: k.reflection, fog: k.atmosphericFog * lerp(0.0085, 0.0045, k.toneMapping), fogFalloff: 0.075, fogNoise: 0.75, fogTint: [0.8, 0.78, 0.9], beams: k.volumetricLight * lerp(0.2, 0.12, k.toneMapping), clouds: k.volumetricClouds, cover: 0.52, cloudHeight: 300, lamps: lights.list.map((l) => l.l) });
      const boom = b >= DROP ? Math.exp(-(b - DROP) * 1.3) : 0; stage.fx.bloom = 0.075 * k.bloom * (1 + 0.25 * hit); stage.fx.flash = 0.55 * boom + (b >= 36 && b < 38 ? 0.35 * Math.exp(-(b - 36) * 2.4) : 0) + (b >= 116 && b < 118 ? 0.3 * Math.exp(-(b - 116) * 2.4) : 0); const d = Math.hypot(camera.position.x, camera.position.y - 0.8, camera.position.z - 0.3), close = smoothstep(12, 8.5, d); stage.fx.dof = k.depthOfField * close > 0.01 ? { focus: d, sharp: 0.55, range: 5.5, max: 13 * k.depthOfField * close } : null;
      const tm = b >= DROP || (b >= START.toneMapping && b < JUMP) ? THREE.ACESFilmicToneMapping : THREE.LinearToneMapping; renderer.toneMapping = tm; renderer.toneMappingExposure = tm === THREE.LinearToneMapping ? lerp(0.75, 0.72, E) : 0.66; for (const m of inks) m.color.setScalar(tm === THREE.LinearToneMapping ? 1 / renderer.toneMappingExposure : 7); const pp = k.postProcessing; stage.fx.vignette = 0.75 * pp; stage.fx.grain = 0.012 * pp; stage.fx.aberration = 0.0016 * pp + 0.004 * boom; stage.fx.grade = pp > 0.01 ? { saturation: lerp(1, 1.34, pp), contrast: lerp(1, 1.34, pp) } : null; stage.fx.fade = smoothstep(0, 0.5, t) * (1 - smoothstep(SECONDS - 1.3, SECONDS - 0.15, t));
      // Yazı
      ORDER.forEach((n, i) => { const x = b - START[n], on = b < JUMP && x > -0.05 && x < 3.96, a2 = on ? smoothstep(0, 0.45, x) * (1 - smoothstep(3.6, 3.95, x)) : 0, q = names[i]; for (const m of [q.no, q.name, q.key]) { m.visible = a2 > 0.01; m.material.opacity = a2; } q.name.position.x = left + 0.09 * (1 - e3(x / 0.8)); q.key.material.opacity = a2 * 0.78; q.no.material.opacity = a2 * 0.78; const lit = b >= DROP ? 1 : b >= JUMP ? 1 - smoothstep(0, 1, b - JUMP) : clamp(x * 2); ticks[i].material.opacity = (0.2 + 0.8 * lit) * smoothstep(3, 4, b) * (b >= DROP ? 1 - smoothstep(DROP + 2, DROP + 4, b) : 1); });
      const show = (m, a2) => { m.visible = a2 > 0.01; m.material.opacity = a2; }; show(one, smoothstep(0.2, 0.9, b) * (1 - smoothstep(3.3, 3.9, b))); show(off, smoothstep(JUMP + 1, JUMP + 1.6, b) * (1 - smoothstep(DROP - 0.4, DROP, b))); show(line, smoothstep(JUMP + 3.6, JUMP + 4, b) * (1 - smoothstep(DROP - 0.4, DROP, b)) * (0.85 + 0.15 * hit)); const lg = smoothstep(DROP + 40, DROP + 41.5, b); show(logo, lg); show(tag, smoothstep(DROP + 42, DROP + 43.5, b));
      // Işın izleyici ve düzlem yansıması kareden önce hazırlanır
      const rt = k.rayTracing; for (const g of [...glass, knot]) { g.visible = rt > 0.01; g.scale.setScalar(Math.max(0.01, e3(rt))); } knot.rotation.set(t * 0.7, t * 0.9, 0); knot.position.y = 0.36 + 0.04 * Math.sin(t * 2.2); scene.updateMatrixWorld();
      if (rt > 0.01) { proxy.matrixAutoUpdate = false; proxy.matrix.copy(hero.matrixWorld); proxy.matrixWorld.copy(hero.matrixWorld); proxy.updateWorldMatrix = () => {}; tracer.update([proxy], glassAt.map(([x, y, z, r]) => [x, y, z, r * Math.max(0.01, e3(rt))])); hide.length = 0; hide.push(...glass, knot, rain, sparks, embers); tune(groundMat, { uSkPlanar: 0 }); tracer.capture(renderer, scene, T.set(0.1, 0.75, 1.15), hide); tune(groundMat, { uSkPlanar: wet }); }
      if (wet > 0.01) planar.render(renderer, scene, camera, [ground, hills, rain]);
    };
    stage.add({ scene, camera, update, screen: air.screen }, { from: 0, duration: Math.round(FPS * SECONDS) });
    return { render: (ctx) => stage.render(ctx) };
  },
});
