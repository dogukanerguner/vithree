// Beceri kataloğu: 45 becerinin adı, grubu, ne yaptığı, motorun onu ne zaman kendiliğinden kullandığı ve kabul ettiği nitelikler.
// Şemalar (scripts/gen-schemas.mjs), belge (docs/skills.md) ve denetim (apply.js) bu listeden okur: yeni nitelik yalnız buraya yazılır.
// Nitelik türleri: n sayı · s yazı · c renk · b evet/hayır · p yer [x, z] · l liste · o hedef(ler) · m { hedef: değer } · dizi: izin verilen sözcükler.
const S = (id, label, group, about, auto, main, options = {}, sample) => ({ id, label, group, about, auto, main, options, sample: sample ?? 1 });
const TEX = ['tiles', 'brick', 'wood', 'marble', 'metal', 'rust', 'concrete', 'fabric', 'earth', 'scales'], MAT = ['gold', 'chrome', 'copper', 'ceramic', 'velvet', 'pearl', 'carpaint', 'jade'];
export const SKILLS = [
  S('modeling', 'Modeling', 'model', 'Builds a mesh from soft-blended shapes and stands it in the scene', 'characters and props', 'material', { parts: 'l', at: 'p', scale: 'n', turn: 'n', color: 'c', material: MAT }, { parts: 10 }),
  S('highPoly', 'High poly mesh', 'model', 'Subdivides and smooths a mesh', 'people, animals and products', 'levels', { levels: 'n', on: 'o' }, { levels: 3 }),
  S('baseColor', 'Base color', 'surface', 'The colour of a surface before light', 'always', 'color', { color: 'c', on: 'm' }),
  S('perlinNoise', 'Perlin noise', 'model', 'Natural randomness: rolling hills around the stage', 'outdoor worlds and textures', 'height', { height: 'n', scale: 'n', octaves: 'n', color: 'c' }, { octaves: 5 }),
  S('proceduralTexture', 'Procedural texture', 'surface', 'Stone, brick, wood, marble: computed, never tiled', 'rooms and streets', 'texture', { texture: TEX, on: 'o', scale: 'n', tint: 'c' }, 'tiles'),
  S('textures', 'Textures', 'surface', 'A picture on a board or on an object', 'screens and labels', 'image', { image: 's', on: 'o', at: 'p', width: 'n', turn: 'n' }, 'poster.png'),
  S('normalMap', 'Normal map', 'surface', 'Relief that catches light without extra triangles', 'with every procedural texture', 'strength', { strength: 'n' }),
  S('materials', 'Materials', 'surface', 'Gold, chrome, ceramic, velvet, car paint', 'products', 'material', { material: MAT, on: 'm' }, ['gold', 'velvet']),
  S('pbr', 'PBR', 'surface', 'Physically based roughness and metalness', 'realistic sets and products', 'roughness', { roughness: 'n', metalness: 'n', on: 'o' }, { roughness: 0.2 }),
  S('lighting', 'Lighting', 'light', 'Key, fill and rim light in one word', 'always', 'rig', { rig: ['studio', 'golden', 'neon', 'drama'] }, 'golden'),
  S('environmentMap', 'Environment map', 'light', 'The sky lights and reflects in everything', 'realistic sets and products', 'sky', { sky: ['studio', 'day', 'golden', 'dusk', 'night'], visible: 'b' }, 'dusk'),
  S('softShadows', 'Soft shadows', 'light', 'Shadows that blur with distance', 'realistic sets', 'size', { size: 'n' }),
  S('reflection', 'Reflection', 'light', 'Shiny surfaces and floors mirror the picture', 'light stage', 'floor', { floor: 'n' }),
  S('globalIllumination', 'Global illumination', 'light', 'Light bounces and corners darken', 'rooms', 'bounce', { bounce: 'n', occlusion: 'n', radius: 'n' }, { bounce: 1.2 }),
  S('dynamicLight', 'Dynamic light', 'light', 'Coloured lights that move', 'never', 'count', { count: 'n', colors: 'l', radius: 'n', height: 'n', speed: 'n', power: 'n' }, { count: 4 }),
  S('furShells', 'Fur shells', 'surface', 'Layered fur with wind and curl', 'realistic animals', 'length', { length: 'n', color: 'c', tip: 'c', curl: 'n', wind: 'n', on: 'o' }, { length: 0.1 }),
  S('model3d', '3D model', 'model', 'A rigged glTF character or object', 'never', 'file', { file: 's', at: 'p', height: 'n', clip: 's', turn: 'n' }, 'fox.glb'),
  S('proceduralGeneration', 'Procedural generation', 'model', 'A city from one seed, behind the stage', 'outdoor worlds and rooms', 'seed', { seed: 'n', height: 'n', color: 'c' }, { seed: 12 }),
  S('instancing', 'Instancing', 'model', 'Thousands of copies in one draw: trees around the stage', 'forests and cities', 'count', { count: 'n', seed: 'n', color: 'c' }, { count: 2400 }),
  S('interiorMapping', 'Interior mapping', 'surface', 'Rooms behind the windows of the city, with no geometry', 'never', 'lit', { lit: 'n' }, { lit: 0.5 }),
  S('emissive', 'Emissive', 'surface', 'Surfaces and windows that give light', 'lamps and signs', 'power', { power: 'n', color: 'c', on: 'o' }),
  S('emissiveMap', 'Emissive map', 'surface', 'A picture that glows, like a LED wall', 'screens', 'image', { image: 's', on: 'o', at: 'p', width: 'n', turn: 'n', glow: 'n' }, 'screen.png'),
  S('planarReflection', 'Planar reflection', 'light', 'Wet ground with a true mirror image', 'light stage', 'wet', { wet: 'n' }, { wet: 1 }),
  S('rain', 'Rain shader', 'air', 'Falling drops, and rings on wet ground', '"weather": "rain"', 'density', { density: 'n' }),
  S('rayTracing', 'Ray tracing', 'light', 'Real rays through glass balls and mirrors', 'never', 'mode', { mode: ['glass', 'mirror'], balls: 'l', on: 'o', bounces: 'n', tint: 'c' }, { bounces: 7 }),
  S('volumetricClouds', 'Volumetric clouds', 'air', 'Clouds with depth, lit by the sun', 'planet', 'cover', { cover: 'n', height: 'n' }, { cover: 0.5 }),
  S('atmosphericFog', 'Atmospheric fog', 'air', 'Depth, distance and mist near the ground', 'forest and lake', 'density', { density: 'n', falloff: 'n', color: 'c' }, { density: 0.008 }),
  S('particles', 'Particle system', 'air', 'Embers, fireflies, dust, magic, confetti', '"weather": "leaves"', 'kind', { kind: ['embers', 'fireflies', 'dust', 'magic', 'confetti'], count: 'n', at: 'p' }, 'magic'),
  S('volumetricLight', 'Volumetric light', 'air', 'Sun shafts you can see in the air', 'forest', 'strength', { strength: 'n' }),
  S('bloom', 'Bloom', 'camera', 'Bright things glow', 'always', 'strength', { strength: 'n' }, 0.15),
  S('depthOfField', 'Depth of field', 'camera', 'The lens decides what matters', 'light stage', 'focus', { focus: 's', distance: 'n', blur: 'n' }, { focus: 'hero' }),
  S('toneMapping', 'Tone mapping', 'camera', 'Bright light keeps its shape', 'always', 'curve', { curve: ['aces', 'agx', 'neutral', 'cineon', 'reinhard', 'linear'], exposure: 'n' }, 'aces'),
  S('postProcessing', 'Post-processing', 'camera', 'Colour, contrast, vignette, grain, lens', 'always', 'grade', { grade: ['rich', 'vivid', 'natural', 'soft'], saturation: 'n', contrast: 'n', vignette: 'n', grain: 'n', aberration: 'n' }, 'rich'),
  // 34–45: oyunculuk, doğa olayları ve çizim biçimi
  S('acting', 'Acting', 'motion', 'Bigger or calmer performance: energy of gestures, squash and stretch, idle life', 'always', 'energy', { energy: 'n', exaggerate: 'n', life: 'n', on: 'o' }, { exaggerate: 1.4 }),
  S('handheld', 'Handheld camera', 'camera', 'A camera that somebody holds', 'never', 'style', { style: ['calm', 'documentary', 'chase'], strength: 'n' }, 'documentary'),
  S('subsurface', 'Subsurface scattering', 'surface', 'Light passes through wax, leaves, ears and jelly', 'people', 'depth', { depth: 'n', tint: 'c', on: 'o' }, { tint: '#ff6a3a' }),
  S('caustics', 'Caustics', 'light', 'Sunlight bent by water dances on everything', 'lake', 'strength', { strength: 'n', scale: 'n' }, 0.8),
  S('snowCover', 'Snow cover', 'surface', 'Snow settles on every surface that faces the sky', '"season": "winter"', 'depth', { depth: 'n' }, { depth: 1 }),
  S('fire', 'Fire', 'air', 'A volumetric flame that lights the scene', 'never', 'size', { size: 'n', at: 'p', color: 'c', smoke: 'n', logs: 'b', power: 'n' }, { size: 1.2 }),
  S('lightning', 'Lightning', 'air', 'Branching bolts that flash over the scene', 'never', 'every', { every: 'n', seed: 'n', color: 'c', at: 'p', power: 'n' }, { every: 4 }),
  S('aurora', 'Aurora', 'air', 'Curtains of light in the night sky', 'never', 'colors', { colors: 'l', speed: 'n', height: 'n' }, ['#3dffa2', '#7a5cff']),
  S('heatHaze', 'Heat haze', 'air', 'Hot air bends the picture in the distance', 'never', 'strength', { strength: 'n' }, 1),
  S('lensFlare', 'Lens flare', 'camera', 'Streaks and ghosts when a light looks into the lens', 'never', 'strength', { strength: 'n' }, 1),
  S('filmLook', 'Film look', 'camera', 'Halation, grain and the faults of real film or tape', 'never', 'stock', { stock: ['cinema', 'super8', 'vhs', 'noir'] }, 'cinema'),
  S('stylize', 'Stylize', 'camera', 'Redraws the picture: ink, halftone, watercolor, sketch, pixel', 'never', 'style', { style: ['ink', 'halftone', 'watercolor', 'sketch', 'pixel'], scale: 'n' }, 'ink'),
];
export const SKILL_IDS = SKILLS.map((s) => s.id);
/** "auto": her dekorda güvenle açılan ışık ve hava becerileri. */
export const AUTO_SKILLS = ['globalIllumination', 'softShadows', 'reflection', 'atmosphericFog'];
export const SKILL_COMMON = { amount: 'n', from: 'n', to: 'n', ramp: 'n' };
