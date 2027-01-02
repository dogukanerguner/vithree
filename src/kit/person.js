// "kind": "person" — baştan sona kodla kurulmuş, yarı gerçekçi bir insan (canlandırma filmi üslubunda; fotoğraf değil).
// createCharacter ile aynı arayüzü verir: { root, kind, height, apply(poz), anchor(yer) }. Bütün eylemler aynı poz nesnesinden oynar.
//   person-sdf.js: yontma ve kemik giydirme · person-head.js: yüz · person-hair.js: saç · person-body.js: gövde, giysi, el, çözücü
//   person-wear.js: şapka ve aksesuar · person-mat.js: ten, göz, saç ve kumaş malzemeleri
// Saf: apply yalnız p'ye bağlıdır; modül düzeyinde durum yoktur; bütün rastlantı `seed`den gelir.
import { stepsIn } from './footwork.js';
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { createPattern } from './patterns.js';
import { clamp, lerp, ss } from './person-sdf.js';
import { faceShape, createHead, faceState, HAIRLINE } from './person-head.js';
import { createHair, HAIR_STYLES } from './person-hair.js';
import { bodyDims, personLeg, skeleton, solve, sculptTop, sculptLegs, sculptSkin, sculptBust, sculptCollar, sculptFur, sculptHand, curlHand, sculptShoe, sculptFoot, sculptSandal, SANDAL_UP, toRight, createSkirt, toGeometry, gripPoint, holdAt, meetAt, leftAt, spareOf, AGES, BUILDS, SHOES, B, qmul, qrot, qslerp, qinv, sub } from './person-body.js';
import { hairMaterial, clothMaterial, skinBodyMaterial, plainPosed, FABRICS } from './person-mat.js';
import { PosedMesh, createRig, createShoulder, createHairRig, shoulderUniforms, posedGeometry, joinBound, bakeSkin, depthOf } from './person-pose.js';
import { buildHat, buildHeadWear, buildBodyWear, buildButtons, buildApron, buildUniform, buildHood, APRONS, HAT_LINE } from './person-wear.js';
import { mirrorMesh } from './person-sdf.js';
import { createBeard, beardUnder, BEARDS } from './person-beard.js';
import { AIDS, aidOf, chairDims, createCane, createWheelchair } from './person-aid.js';
import { GAITS } from './motion.js';
import { HELD_TIP } from './props-more.js';
import { personaOf, paceOf } from './person-move.js';

// ───────────────────────── Seçenekler ─────────────────────────
const TOPS = {
  tshirt: { off: 0.0075, arm: 0.0045, sleeve: 0.40, collar: 'tee', fabric: 'cotton', cuff: 0.0035, fold: 0.0016 },
  shirt: { off: 0.0080, arm: 0.0040, sleeve: 1, collar: 'shirt', fabric: 'cotton', cuff: 0.0015, buttons: 6, fold: 0.0022 },
  sweater: { off: 0.0090, arm: 0.0030, sleeve: 0.99, collar: 'crew', fabric: 'knit', rib: 1, fold: 0.0022 },
  turtleneck: { off: 0.0090, arm: 0.0020, sleeve: 0.99, collar: 'turtle', fabric: 'knit', rib: 1 },
  hoodie: { off: 0.0140, arm: 0.0055, sleeve: 0.99, collar: 'hood', fabric: 'cotton', rib: 1, fold: 0.0028, pouch: 1 },
  polo: { off: 0.0080, arm: 0.0045, sleeve: 0.40, collar: 'shirt', fabric: 'cotton', cuff: 0.0035, buttons: 2, placket: 0.045, fold: 0.0016 },
  uniform: { off: 0.0085, arm: 0.0045, sleeve: 1, collar: 'shirt', fabric: 'cotton', cuff: 0.0015, buttons: 6, fold: 0.0016, pocket: 1, crisp: 1 },
};
const COATS = {
  coat: { off: 0.0165, arm: 0.0060, sleeve: 0.98, collar: 'coat', fabric: 'wool', fold: 0.0028, to: 0.32, flare: 0.045, buttons: 5 },
  parka: { off: 0.0210, arm: 0.0080, sleeve: 0.97, collar: 'fur', fabric: 'cotton', fold: 0.0042, to: 0.40, flare: 0.030, zip: true },
  puffer: { off: 0.0235, arm: 0.0090, sleeve: 0.97, collar: 'turtle', fabric: 'puffer', quilt: true, fold: 0.002, zip: true },
  raincoat: { off: 0.0200, arm: 0.0090, sleeve: 0.97, collar: 'hood', fabric: 'vinyl', fold: 0.0030, to: 0.315, flare: 0.060, buttons: 4 },
};
const BOTTOMS = {
  trousers: { off: 0.0075, to: 0.026, fabric: 'cotton', flare: 0.0015, drape: 0.75 }, jeans: { off: 0.0055, to: 0.028, fabric: 'denim', flare: 0.001, drape: 0.35 }, shorts: { off: 0.013, to: 0.315, fabric: 'cotton', flare: 0.030, stack: 0 },
  leggings: { off: 0.0018, to: 0.045, fabric: 'cotton', fold: 0.0004, stack: 0.3 }, skirt: { off: 0.0018, to: 0.045, fabric: 'cotton', fold: 0.0004, stack: 0.3, skirt: [0.31, 0.075], cloth: 'cotton' },
};
const DRESS_LEN = { short: [0.33, 0.070], knee: [0.265, 0.082], midi: [0.165, 0.092], long: [0.075, 0.100] };
export const PERSON_WEAR = { top: Object.keys(TOPS), coat: Object.keys(COATS), bottom: Object.keys(BOTTOMS), dress: Object.keys(DRESS_LEN), shoes: SHOES, hat: ['cap', 'party', 'beanie', 'crown', 'top'], accessories: ['glasses', 'scarf', 'bowtie', 'backpack', 'bow', 'headphones'], fabric: FABRICS };
export const PERSON_AGES = AGES, PERSON_BUILDS = BUILDS, PERSON_HAIR = HAIR_STYLES;
export const PERSON_BEARDS = BEARDS, PERSON_AIDS = AIDS;
const SLEEVES = { none: 0.06, short: 0.40, long: 1 };
export const PERSON_STANCES = ['crossed', 'hips', 'clasped', 'behind'];
const NOSES = ['normal', 'small', 'big', 'long'];
const LIPS = ['normal', 'thin', 'full'];
const BROWS = ['normal', 'thin', 'thick', 'none'];

const SKIN = ['#f1c9b0', '#e8b596', '#dba27f', '#c98d66', '#b07650', '#935d3c', '#74452c', '#573322'], HAIRC = ['#17110e', '#2a1b13', '#452c1c', '#6b452a', '#8f6238', '#b98a4e', '#8c3f22', '#3a2a22'], EYEC = ['#4a2c18', '#5d3a1e', '#6d5a2e', '#4f6a3c', '#4a7590', '#6a8794', '#3a2214'];
const CLOTH = ['#b5483a', '#c9803a', '#d2a640', '#5f7d4c', '#2f6b66', '#3d5f8c', '#5a4a82', '#97476a', '#e6dccb', '#4a4f58', '#8a5a44', '#7d98a8'], DARK = ['#2c3444', '#3a3f4a', '#4a3a32', '#39503f', '#5a4636', '#26303a', '#6b6256'];
const seedOf = (v) => { if (typeof v === 'number') return v >>> 0; let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

const isColor = (v) => /^#|^(rgb|hsl)/.test(v);
const fail = (what, v, known) => { throw new Error(`Character: unknown ${what} "${v}" for person (known: ${known.join(', ')})`); };
/** Giysi alanı: "sweater" | "#b5483a" | { style, color, pattern, fabric } → nesne. */
function wear(part, v, styles, def) {
  if (v === false || v === 'none' || v === null) return null;
  const o = v === undefined ? {} : v === true ? {} : typeof v === 'string' ? (isColor(v) ? { color: v } : { style: v }) : v, style = o.style ?? o.length ?? def;
  if (!styles.includes(style)) fail(part, style, [...styles, 'none', 'or a "#colour"']);
  if (o.fabric && !FABRICS.includes(o.fabric)) fail('fabric', o.fabric, FABRICS);
  return { ...o, style };
}

/**
 * Tohumdan bir insan: yaş, yüz, ten, saç ve kıyafet. personVariant(7) hep aynı kişidir. Dönen nesne kadro alanlarıdır;
 * elle yazılan her alan bunu ezer.
 */
export function personVariant(seed = 0, fixed = {}) {
  const R = mulberry32(seedOf(seed) * 2654435761 + 77), r = () => R(), pick = (l) => l[Math.floor(r() * l.length)], ch = (p) => r() < p;
  const rolled = { age: pick(['child', 'teen', 'adult', 'adult', 'adult', 'elder']), sex: pick(['female', 'male']) }, age0 = fixed.age ?? rolled.age, age = age0 === 'toddler' ? 'child' : age0, sex = fixed.sex ?? rolled.sex, f = sex === 'female', si = Math.floor(r() * SKIN.length), skin = SKIN[si];
  const dark = si >= 4, natural = pick(dark ? HAIRC.slice(0, 3) : HAIRC), gray = pick(['#cfc9c2', '#a9a39c', '#e6e2dc', '#8f8a86']);
  const style = f ? pick(age === 'elder' ? ['bun', 'bob', 'short', 'curly', 'bun'] : ['long', 'wavy', 'ponytail', 'bun', 'braids', 'braid', 'bob', 'curly', 'long', ...(dark ? ['afro', 'braids', 'curly'] : [])]) : pick(age === 'elder' ? ['short', 'bald', 'crop', 'short'] : age === 'child' ? ['short', 'crop', 'spiky', 'curly'] : ['short', 'crop', 'buzz', 'spiky', 'curly', ...(dark ? ['afro', 'buzz'] : [])]);
  const V = { age: age0, sex, build: pick(age === 'child' ? ['average', 'average', 'slim'] : ['average', 'slim', 'average', 'sturdy', 'heavy']), skin, hair: { style, color: age === 'elder' ? gray : natural, side: ch(0.5) ? 1 : -1 } };
  V.face = { eyes: dark ? pick(EYEC.slice(0, 2).concat(EYEC[6])) : pick(EYEC), brows: pick(['normal', 'normal', 'thick', f ? 'thin' : 'thick']), nose: pick(['normal', 'normal', 'small', 'big', 'long']), lips: pick(dark ? ['full', 'normal', 'full'] : ['normal', 'normal', 'thin', 'full']), freckles: !dark && ch(age === 'child' ? 0.45 : 0.22) ? 0.8 : 0, beard: !f && (age === 'adult' || age === 'elder') && ch(0.45) ? pick([0.35, 0.6, 0.9]) : 0, lashes: f ? 0.85 : 0.25 };
  const c1 = pick(CLOTH), c2 = pick(CLOTH.filter((c) => c !== c1));
  V.color = c1; V.accent = c2; V.limbColor = pick(DARK);
  if (f && ch(0.32)) V.dress = pick(['short', 'knee', 'long']); else { V.top = pick(age === 'elder' ? ['shirt', 'sweater', 'turtleneck'] : ['tshirt', 'shirt', 'sweater', 'hoodie', 'turtleneck']); V.bottom = pick(f ? ['jeans', 'trousers', 'skirt', 'jeans'] : age === 'child' ? ['shorts', 'jeans', 'trousers'] : ['jeans', 'trousers']); }
  V.shoes = pick(['sneakers', 'sneakers', 'boots', 'shoes']);
  const acc = []; if (ch(age === 'elder' ? 0.5 : 0.2)) acc.push('glasses'); if (ch(0.15)) acc.push('scarf'); if (age !== 'elder' && ch(0.12)) acc.push('backpack');
  V.accessories = acc; if (ch(0.12)) V.hat = pick(['beanie', 'cap']);
  return V;
}
/** Kadro alanlarını ve tohumu birleştirir; bilinmeyen sözcükte hata verir. */
function resolve(spec) {
  const known = (what, v, list) => { if (v != null && !list.includes(v)) fail(what, v, list); };
  known('age', spec.age, AGES); known('build', spec.build, BUILDS); known('sex', spec.sex, ['female', 'male']); known('stance', spec.stance, PERSON_STANCES);
  const seeded = spec.seed != null && spec.seed !== false, V = personVariant(seeded ? spec.seed : `${spec.age ?? 'adult'} ${spec.sex ?? 'female'}`, { age: spec.age ?? (seeded ? undefined : 'adult'), sex: spec.sex ?? (seeded ? undefined : 'female') });
  if (!seeded) { V.accessories = []; delete V.hat; delete V.dress; V.build = 'average'; V.top = 'tshirt'; V.bottom = 'jeans'; V.shoes = 'sneakers'; }
  if (spec.top || spec.bottom) delete V.dress; if (spec.dress) { delete V.top; delete V.bottom; }
  const hs = spec.hair === false ? { style: 'bald' } : typeof spec.hair === 'string' ? (isColor(spec.hair) ? { color: spec.hair } : { style: spec.hair }) : spec.hair ?? {};
  const o = { ...V, ...Object.fromEntries(Object.entries(spec).filter(([, v]) => v !== undefined)) };
  o.hair = { ...V.hair, ...(spec.hairColor && { color: spec.hairColor }), ...hs }; if (o.hair.style === 'none') o.hair.style = 'bald';
  /* Tanınmayan renk sözcüğünü three.js beyaza çevirir ve yalnız konsola yazar: burada açık hata olur. */
  for (const [what, v] of [['skin', o.skin], ['hair colour', o.hair.color], ['eye colour', spec.face?.eyes]]) if (typeof v === 'string' && !isColor(v) && !(v.toLowerCase() in THREE.Color.NAMES)) throw new Error(`Character: unknown ${what} "${v}" for person (write a colour, e.g. "#c98f6b", or a CSS colour name such as "tan")`);
  o.face = { ...V.face, ...spec.face }; known('hair style', o.hair.style, HAIR_STYLES); known('nose', o.face.nose, NOSES); known('lips', LIPS.includes(o.face.lips) || !isColor(o.face.lips ?? '#') ? o.face.lips : null, LIPS); known('brows', o.face.brows, BROWS);
  if (o.hat != null && o.hat !== false) known('hat', o.hat, PERSON_WEAR.hat); else o.hat = null;
  if (!Array.isArray(o.accessories)) throw new Error(`Character: accessories for person must be a list, e.g. ["glasses", "scarf"] (known: ${PERSON_WEAR.accessories.join(', ')})`);
  for (const a of o.accessories) known('accessory', a, PERSON_WEAR.accessories);
  o.coat = o.coat ? wear('coat', o.coat, PERSON_WEAR.coat, 'coat') : null;
  o.dress = o.dress ? wear('dress', o.dress, PERSON_WEAR.dress, 'knee') : null;
  o.top = o.dress ? null : wear('top', o.top === false ? undefined : o.top, PERSON_WEAR.top, 'tshirt') ?? { style: 'tshirt' };
  o.bottom = o.dress ? null : wear('bottom', o.bottom === false ? undefined : o.bottom, PERSON_WEAR.bottom, 'jeans') ?? { style: 'leggings' };
  o.apron = o.apron && !o.coat ? wear('apron', o.apron, APRONS, 'bib') : null; o.aid = aidOf(spec); known('aid', o.aid, AIDS); if (typeof o.face.beard === 'string') known('beard', o.face.beard, BEARDS); if (o.top?.sleeves) known('sleeves', o.top.sleeves, Object.keys(SLEEVES));
  o.shoes = wear('shoes', o.shoes === false ? undefined : o.shoes, PERSON_WEAR.shoes, 'sneakers') ?? { style: 'sneakers' };
  return o;
}
const dimsOf = (spec) => { const o = resolve(spec); return [o, bodyDims(o)]; };
/** Kişinin beden ölçüleri (person-body.js → bodyDims), tarifi çözülmüş hâliyle: yalnız `seed` verilen kişinin yaşı ve yapısı da bilinir. */
export const personDims = (spec) => dimsOf(spec)[1];
/** Adım ölçüsü (film.js adımı bununla planlar). */
/** Oturma ve yatma ölçüleri, dünya birimi (film.js oturağı ve kadrajı bununla kurar): h oturak yüksekliği, back ayaktan oturağın ortasına, low başın ayaktakine göre inişi. */
export const personSeat = (spec) => { const [o, D] = dimsOf(spec), s = spec.scale ?? 1, h = D.leg * (o.age === 'toddler' ? 1.45 : o.age === 'child' ? 1.22 : 1.0), top = 0.060 * D.H * D.w; return { H: D.H * s, h: h * s, back: D.leg * 0.93 * s, low: (D.hipY - h - top) * s, floor: (D.hipY - 0.088 * D.H * D.w) * s, lie: D.H * 0.80 * s, len: D.headY * s, w: D.hipW * 2.6 * s, old: o.age === 'elder' }; };
export const personStride = (spec) => { const [o, D] = dimsOf(spec), L = personLeg(D, spec.scale ?? 1); if (o.aid !== 'wheelchair') L.tempo = paceOf(seedOf(spec.seed ?? `${o.age}${o.sex}`)); /* herkes aynı tempoda yürümez (film.js: uzunca yolda hıza çarpılır) */ return L; };

// ───────────────────────── Oyuncu ─────────────────────────
const _b = new THREE.Vector3();
const shade = (c, k, s = 1) => { const h = new THREE.Color(c).getHSL({}); return `#${new THREE.Color().setHSL(h.h, clamp(h.s * s), clamp(h.l * k)).getHexString()}`; };
const tightsOf = (o) => (o.tights === undefined ? null : o.tights);

export function createPerson(spec = {}, { bubble = null } = {}) {
  const [o, D] = dimsOf(spec), { scale = 1 } = o, H = D.H, hh = D.hh, u = H / 2.2, lod = o.quality === 'draft' ? 'low' : 'high';
  const RN = mulberry32(seedOf(spec.seed ?? `${o.age}${o.sex}`) * 1597334677 + 5), rnd = (a, b) => a + (b - a) * RN();
  D.armOut = o.dress || o.bottom?.style === 'skirt' ? 0.20 : o.coat && COATS[o.coat.style].to ? 0.07 : 0; // eteğin dışında asılı duran kol
  D.idle = { arm: [rnd(-0.07, 0.10), rnd(-0.07, 0.10)], step: rnd(0.004, 0.016) * (RN() < 0.5 ? -1 : 1), turn: rnd(-1, 1), ph: rnd(0, 6.28) }; { const q = (k) => (D.idle.ph * k) % 1; D.idle.out = [0.022 + 0.030 * q(3.1), 0.004 + 0.018 * q(5.7), 0.10 + 0.22 * q(9.3)]; } // out: boştaki ayağın [öne, dışa, ucu dışa] payı (person-body.js → LO) // kişisel duruş: iki yanı aynı durmaz
  D.idle.lap = +((D.idle.ph * 7.3) % 1 < 0.4 || o.stance === 'clasped'); D.idle.stance = o.stance ?? null;
  D.who = personaOf(seedOf(spec.seed ?? `${o.age}${o.sex}`)); if (o.age === 'toddler' || o.age === 'child') D.who.chest = Math.max(0, D.who.chest); // kişiye özgü yürüyüş, duruş ve hareket büyüklüğü (person-move.js)
  D.aid = o.aid; if (o.aid === 'wheelchair') { const g = GAITS.walk, l = personLeg(D); D.chair = chairDims(D, (2 * (l.len * Math.sin(g.A) + l.hip)) / g.duty); } // teker, planlanan yürüyüş adımı kadar döner
  const root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); root.scale.setScalar(scale); rig.rotation.order = 'ZXY';
  const bones = skeleton(D), parts = [];
  const put = (geo, mat, parent = rig, shadow = true) => { const m = geo.isObject3D ? geo : new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.userData.noOutline = true; if (!geo.isObject3D && !geo.boundingSphere) geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), H * 0.8); parent.add(m); return m; };
  // Giydirilen ağlar: köşeler gölgelendiricide yerleşir (person-pose.js). make(pose): malzemeyi o duruş koduyla kurar.
  const body = createRig(), shoulder = createShoulder(D), SKIN = { kind: 'skin', uniforms: body.uniforms }, skinDepth = depthOf('skin', body.uniforms);
  const posed = (M, make, bs = bones, pose = M.shoulder ? { kind: 'shoulder', uniforms: shoulderUniforms(body, shoulder, M.shoulder) } : SKIN) => {
    const g = posedGeometry(M), m = new PosedMesh(g, make(pose), () => bakeSkin(g, M, bs)); m.customDepthMaterial = pose === SKIN ? skinDepth : depthOf(pose.kind, pose.uniforms); put(m); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), H * 0.8); parts.push(m); return m;
  };
  const patOf = (w, base, second) => { const pt = w.pattern; if (pt == null || pt === false) return {}; const p = typeof pt === 'object' && !Array.isArray(pt) ? pt : { use: pt }, P = createPattern({ colors: p.palette == null ? [base, second] : undefined, ...p }), k = 2.4 / (p.scale ?? 0.6); return { color: '#ffffff', pattern: P.use(1, 1), patScale: [k * 0.5, k * 0.5 * P.aspect] }; };
  const cloth = (w, T, base, second, extra = {}) => clothMaterial({ color: w.color ?? base, color2: w.color2 ?? (w.stripes ? second : null) ?? shade(w.color ?? base, 0.82), fabric: w.fabric ?? T.fabric, stripes: w.stripes === true ? 9 : w.stripes ?? 0, unit: u, ...patOf(w, w.color ?? base, second), ...extra });

  // ── Baş ──
  const F = faceShape(o, rnd); D.mouth = [F.mouthY, F.lipZ]; const neckR = F.neckR * hh, hy = (y) => (y - D.headY) / hh;
  const gray = new THREE.Color(o.hair.color), brow = o.face.browColor ?? `#${gray.clone().multiplyScalar(o.age === 'elder' ? 0.75 : 0.62).getHexString()}`;
  // Yaşlı erkek: saç çizgisi alında ve şakakta çekilir, saç seyrelir; "bald" tepede keldir, ensede ve yanlarda kısa saç kalır.
  const thin = o.age === 'elder' && o.sex === 'male' && !o.hat ? 1 : 0, bare = o.hair.style === 'bald', horseshoe = bare && thin === 1, line = thin && !bare ? HAIRLINE.map((h, i) => h + ([0.030, 0.062, 0.085, 0.025][i] ?? 0)) : ['braids', 'ponytail', 'bun', 'braid'].includes(o.hair.style) ? HAIRLINE.map((h, i) => h + (o.hair.style === 'braids' ? [0, 0, 0, 0, 0, 0.01, 0.055, 0.085] : [0, 0, 0, 0, 0, 0.005, 0.030, 0.040])[i]) : HAIRLINE; // toplanan saçta ense açılır
  const H_ = createHead(F, { line, crown: horseshoe ? 0.15 : 9,
    hh, neck: { a: [0, -0.30, -0.07], b: [0, hy(D.neckY) - 0.12 - 0.014 * H / hh, -0.012 * H / hh], r: F.neckR, end: hy(D.neckY) - 0.17 - 0.014 * H / hh }, /* boyun büstün içine %1,4 boy daha iner: iki ağın birleştiği kenar yakanın hizasına düşer (bkz. sculptBust) */
    colors: { skin: o.skin, lips: isColor(String(o.face.lips ?? '')) ? o.face.lips : null, brow, hair: o.hair.color, eyes: o.face.eyes },
    scalp: bare && !horseshoe ? 0 : o.age === 'elder' ? 0.62 : 1, lashes: o.face.lashes ?? 0.5, makeup: o.face.makeup ?? 0, freckles: o.face.freckles === true ? 0.8 : o.face.freckles || 0, stubble: typeof o.face.beard === 'string' ? beardUnder(o.face.beard) : o.face.beard === true ? 0.8 : o.face.beard || 0, wrinkles: o.face.wrinkles ?? (o.age === 'elder' ? 0.9 : 0), brow: { normal: 1, thin: 0.85, thick: 1, none: 0 }[o.face.brows ?? 'normal'],
  });
  if (o.face.brows === 'thick') H_.U.uBrow.value.w *= 1.32; else if (o.face.brows === 'thin') H_.U.uBrow.value.w *= 0.72;
  if (['braids', 'ponytail', 'bun', 'braid'].includes(o.hair.style)) H_.U.uHairC.value.multiplyScalar(1.5); // gergin saçın dibi örtülüdür: aralık karanlık kalmaz
  const head = H_.group; rig.add(head); root.userData.head = head; root.userData.person = true;

  // ── Giysiler ──
  const hoodUp = !!(o.coat ? o.coat.hood && o.coat.style !== 'coat' : o.top?.style === 'hoodie' && o.top.hood), up = hoodUp ? { up: 1 } : null;
  const long = o.dress && DRESS_LEN[o.dress.style], coat = o.coat && { ...COATS[o.coat.style], ...up, ...(o.accessories.includes('scarf') && o.coat.style === 'coat' && { collar: 'crew' }) }, T = o.dress ? { ...TOPS.tshirt, off: 0.0065, fold: 0.0012, arm: 0.003, sleeve: { none: 0.06, short: 0.30, long: 1 }[o.dress.sleeves ?? 'short'] ?? 0.30 } : { ...TOPS[o.top.style], ...up, ...(o.top.sleeves && { sleeve: o.top.sleeves === 'long' ? Math.max(0.99, TOPS[o.top.style].sleeve) : SLEEVES[o.top.sleeves], rib: o.top.sleeves === 'long' ? TOPS[o.top.style].rib : 0 }) }, main = o.color, second = o.accent;
  let skirt = null, outer, bareArms = false, bareLegs = false;
  const wTop = coat ? o.coat : o.dress ?? o.top, tTop = coat ?? T, hem = coat ? (coat.to ? D.wY / H - 0.075 : D.hipY / H - 0.030) : o.dress ? D.wY / H - 0.030 : D.hipY / H - 0.028;
  const topM = sculptTop(D, { ...tTop, hem }, neckR, lod); outer = topM.field;
  const topMat = (pose, more = {}) => cloth(coat || o.dress || wTop.pattern != null || o.pattern == null ? wTop : { ...wTop, pattern: o.pattern }, tTop, coat ? shade(main, 0.9) : main, second, { pose, ...more });
  const collar = sculptCollar(D, tTop, neckR); posed(collar ? joinBound([topM, collar]) : topM, topMat);
  if (tTop.collar === 'fur') posed(sculptFur(D, neckR, ((R) => (a, b) => a + (b - a) * R())(mulberry32(77))), (pose) => clothMaterial({ color: o.coat.fur ?? '#b99a76', fabric: 'fleece', unit: u, pose }));
  if (!coat && T.sleeve < 0.9) bareArms = true;
  const sk = coat?.to ? { y0: hem + 0.028, y1: coat.to, flare: coat.flare * (D.male ? 0.35 : 1), full: D.male || o.coat.style === 'parka' || o.coat.style === 'raincoat' ? 0.007 : 0.022, mat: topMat(null), off: 0 } : o.dress ? { y0: D.wY / H - 0.002, y1: long[0], flare: long[1], mat: topMat(null) } : o.bottom.style === 'skirt' ? { under: !!T.rib, y0: T.rib ? hem + 0.016 : D.wY / H - 0.028, y1: BOTTOMS.skirt.skirt[0], flare: BOTTOMS.skirt.skirt[1], mat: cloth(o.bottom, { fabric: 'cotton' }, o.limbColor, second), pleats: 22 } : null;
  if (sk) { skirt = createSkirt(D, { ...sk, top: sk.under ? (x, y, z) => topM.torso(x, y, z) + (tTop.off - 0.001) * H : topM.torso }); skirt.g = toGeometry(skirt); { const x = (j) => { let w = 0; for (let i = 0; i < 84; i++) w = Math.max(w, skirt.rest[(j * 84 + i) * 3]); return w; }; D.hem = [sk.y0 * H, x(1), sk.y1 * H, x(20)]; if (!coat) D.hemX = Array.from({ length: 20 }, (_, j) => x(j + 1)); /* elbise belden etek ucuna doğru içbükey açılır: düz çizgi eli gereksiz uzağa iterdi */ } sk.mat.side = THREE.DoubleSide; put(skirt.g, sk.mat); }
  // Paltonun altından elbise eteği ya da pantolon görünür.
  let skirt2 = null; if (coat && o.dress && long[0] < (coat.to ?? 0.45) - 0.02) { const m2 = cloth(o.dress, TOPS.tshirt, main, second, { side: THREE.DoubleSide }); skirt2 = createSkirt(D, { y0: D.hipY / H + 0.02, y1: long[0], flare: long[1] * 0.75, top: (x, y, z) => topM.torso(x, y, z) + 0.012 * H }); skirt2.g = toGeometry(skirt2); put(skirt2.g, m2); }
  // Önlük: belden yukarısı gövdeye giydirilir, aşağısı eteğin ön dilimi gibi sarkar.
  let skirt3 = null; if (o.apron) {
    const w = o.apron, base = w.color ?? shade(second, 1.05), mk = (pose, more) => cloth({ ...w, color: base }, { fabric: 'cotton' }, base, main, { pose, ...more }), A = buildApron(w.style, D, outer, neckR, (x, y, z) => topM.torso(x, y, z) - (tTop.fold ?? 0.002) * H), sector = o.dress || o.bottom?.style === 'skirt' ? 1.25 : 1.15;
    posed(A.M, (pose) => mk(pose, { side: THREE.DoubleSide })); skirt3 = createSkirt(D, { y0: A.y + 0.004, y1: Math.max(0.24, Math.min(0.30, (sk?.y1 ?? 1) + 0.02)), flare: 0.030, full: 0.012, sector, over: skirt, pad: skirt ? 0.010 : 0.002, top: (x, y, z) => outer(x, y, z) - 0.0040 * H }); skirt3.g = toGeometry(skirt3); put(skirt3.g, mk(null, { side: THREE.DoubleSide }));
  }
  const inBoot = (b) => (o.shoes.style === 'boots' ? { ...b, to: Math.max(b.to, 0.112) } : o.shoes.style === 'wellies' ? { ...b, to: Math.max(b.to, 0.182) } : b), bot = o.dress || o.bottom?.style === 'skirt' ? null : inBoot(BOTTOMS[o.bottom.style]), tights = tightsOf(o);
  if (bot) posed(sculptLegs(D, { ...bot, under: hem }, lod), (pose) => cloth(o.bottom, bot, o.limbColor, second, { pose })); else if (tights) posed(sculptLegs(D, inBoot(BOTTOMS.leggings), lod), (pose) => clothMaterial({ color: tights === true ? shade(o.limbColor, 0.8) : tights, fabric: 'cotton', unit: u, pose })); else bareLegs = true;
  if (bot && bot.to > 0.2) bareLegs = true;
  const skinU = { uSkin: H_.U.uSkin, uHH: { value: hh }, uNightK: H_.U.uNightK }, bodySkin = (pose) => skinBodyMaterial(skinU, pose);
  if (['tee', 'crew', 'shirt', 'coat'].includes(tTop.collar)) posed(sculptBust(D, neckR, lod, topM.torso, tTop.collar), bodySkin);
  if (bareArms) posed(sculptSkin(D, 'arms', lod, Math.max(0, T.sleeve * (D.ua + D.fa) / H - 0.022)), bodySkin);
  if (bareLegs) posed(sculptSkin(D, 'legs', lod), bodySkin);
  if (coat?.buttons || (!coat && T.buttons) || coat?.zip) { const b = buildButtons(D, outer, coat ? { y0: D.neckY - 0.045 * H, y1: hem * H + 0.03 * H, n: coat.to ? 3 : 4, zip: !!coat.zip, color: coat.zip ? '#b9bcc2' : o.coat.buttons ?? shade(wTop.color ?? main, 0.35) } : { y0: D.neckY - 0.045 * H, y1: T.placket ? D.neckY - (0.045 + T.placket) * H : hem * H + 0.02 * H, n: T.buttons, color: '#efe9dd' }); const M = b.M, n = M.ao.length; M.idx = new Uint8Array(n * 4); M.wgt = new Float32Array(n * 4); for (let v = 0; v < n; v++) { const k = ss(lerp(D.hipY, D.wY, 0.8), lerp(D.wY, D.cY, 0.75), M.pos[v * 3 + 1]); M.idx[v * 4] = B.C; M.wgt[v * 4] = k; M.idx[v * 4 + 1] = B.S; M.wgt[v * 4 + 1] = 1 - k; } posed(M, (pose) => plainPosed(...b.mat, pose)); }

  if (!coat && T.crisp) for (const w of buildUniform(D, outer, { color: shade(wTop.color ?? main, 0.72), badge: o.top.badge !== false, unit: u })) posed(w.M, w.mat ?? ((pose) => plainPosed(...w.plain, pose)));

  // ── Eller ve ayaklar ──
  const gl = o.gloves && o.gloves !== 'none', handL = sculptHand(D, gl ? 0.0016 * H : 0), glove = (pose) => clothMaterial({ color: isColor(String(o.gloves)) ? o.gloves : shade(o.scarfColor ?? second, 0.9), fabric: 'knit', unit: u * 0.7, pose });
  if (gl) { const M = handL.mesh, n = M.ao.length; M.aC = new Float32Array(n * 4); for (let v = 0; v < n; v++) { M.aC[v * 4] = M.pos[v * 3 + 2]; M.aC[v * 4 + 1] = M.pos[v * 3 + 1]; M.aC[v * 4 + 2] = 0.2; } }
  const handR = { ...handL, mesh: mirrorMesh(handL.mesh), bones: handL.bones.map((b) => ({ q: [0, 0, 0, 1], p: [...b.p], r: [-b.r[0], b.r[1], b.r[2]] })) }; handR.mesh.idx = handL.mesh.idx; handR.mesh.wgt = handL.mesh.wgt;
  const hands = [handL, handR].map((h) => { const rig = createRig(), m = posed(h.mesh, gl ? glove : bodySkin, h.bones, { kind: 'skin', uniforms: rig.uniforms }); return { h, m, rig }; }), tmpBones = handL.bones.map((b) => ({ q: [0, 0, 0, 1], p: [0, 0, 0], r: [...b.r] }));
  const sh = o.shoes, bareFoot = sh.style === 'barefoot' || sh.style === 'sandals', shoeL = sh.style === 'barefoot' ? null : sh.style === 'sandals' ? sculptSandal(D) : sculptShoe(D, sh.style), shoeC = sh.color ?? (sh.style === 'wellies' ? '#d8a323' : bareFoot ? '#7a4a2c' : sh.style === 'boots' ? '#5b3b28' : sh.style === 'shoes' ? '#2b2422' : ['#e4dfd5', '#3f4a5c', '#8c3b34', '#d9b45a', '#4d6b5f', '#e4dfd5'][Math.floor(rnd(0, 6))]), shoeMat = (pose) => clothMaterial({ pose, color: shoeC, color2: sh.sole ?? (sh.style === 'sneakers' ? '#f7f4ee' : sh.style === 'wellies' ? shade(shoeC, 0.7) : sh.style === 'sandals' ? '#3b2a20' : '#2a2320'), fabric: sh.style === 'sneakers' ? 'cotton' : sh.style === 'slippers' ? 'fleece' : sh.style === 'wellies' ? 'vinyl' : 'leather', unit: u });
  if (shoeL) posed(joinBound([shoeL, toRight(shoeL)]), shoeMat);
  if (bareFoot) { const f = sculptFoot(D, sh.style === 'sandals' ? SANDAL_UP * H : 0); for (const M of [f, toRight(f)]) posed(M, bodySkin); }

  // ── Saç, şapka, aksesuar ──
  if (hoodUp) o.hat = null;
  const acc = o.accessories, hatY = hoodUp ? -0.34 : o.hat ? HAT_LINE[o.hat] : null, hs0 = o.hair.style, flat = hoodUp && !['bald', 'buzz', 'crop', 'short', 'spiky'].includes(hs0), bodyWear = buildBodyWear(acc, D, outer, neckR, { accent: o.scarfColor ?? second, second: shade(second, 1.25), chin: H - hh });
  const lapel = { shirt: 1, coat: 1.45 }[tTop.collar] ?? 0; // devrik yaka: uzun saç üstünden geçer
  const scarfOn = acc.includes('scarf'), nb = hy(D.neckY), field = (x, y, z) => { let d = y > nb - 0.35 ? H_.field(x, y, z) : 9; if (y < -0.30) d = Math.min(d, outer(x * hh, D.headY + y * hh, z * hh) / hh); if (scarfOn && y < nb + 0.40) { const yy = y + 0.3 * z - nb - 0.022 * H / hh; d = Math.min(d, Math.hypot(Math.hypot(x, z + 0.03) - F.neckR - 0.028 * H / hh, yy * 0.62) - 0.024 * H / hh); } if (lapel && y < nb + 0.40) { const e = H / hh; d = Math.min(d, Math.hypot(Math.hypot(x, z + 0.02) - F.neckR - (0.010 + 0.009 * lapel) * e, (y + 0.3 * z - nb - 0.004 * e) * 0.75) - 0.0125 * lapel * e); } return d; };
  const hair = createHair({ style: horseshoe ? 'fringe' : flat ? 'bob' : o.hair.style, line, thin, ear: H_.earAt, length: flat ? 0.7 : o.hair.length, bangs: o.hair.bangs, side: o.hair.side ?? 1, field, scalpAt: H_.scalpAt, rnd, hat: hatY, wear: acc, face: F, lod }), hairRig = hair ? createHairRig() : null, hairPose = hairRig && { kind: 'hair', uniforms: hairRig.uniforms }, mHair = hairMaterial(o.hair.color, { tip: o.hair.tips ?? null, gloss: o.hair.style === 'afro' ? 0.25 : o.age === 'elder' ? 0.55 : ['crop', 'spiky', 'short'].includes(o.hair.style) ? 0.6 : 1, pose: hairPose }); let sway = [0, 0, 0], neckNow = null;
  const onHead = (g) => { g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.userData.noOutline = true; } }); H_.face.add(g); };
  const ties = [];
  if (hair) { const g = hair.geometry, m = put(hairPose ? new PosedMesh(g, mHair, () => neckNow && hair.bake(neckNow, sway)) : g, mHair, H_.face), R = hair.ranges; m.loose = true; /* kadraj aranırken (bake: 'rough') saçın savrulması hesaplanmaz: durduğu yerde kalır */ let keep = R.full; if (hairPose) m.customDepthMaterial = depthOf('hair', hairRig.uniforms); hair.detail = (far) => { keep = far ? R.low : R.full; g.setDrawRange(...keep); }; m.onBeforeShadow = () => g.setDrawRange(...R.low); m.onAfterShadow = () => g.setDrawRange(...keep); const mt = clothMaterial({ color: o.hair.tie ?? second, fabric: 'knit', unit: 0.5 }); for (const t of hair.ties) { const g = new THREE.TorusGeometry(t.r, t.r * 0.42, 12, 28), n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = g.attributes.uv.getX(i) * 0.3; a[i * 4 + 1] = g.attributes.uv.getY(i) * 0.05; } g.setAttribute('aC', new THREE.BufferAttribute(a, 4)); g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('aRest', g.attributes.position); const m = put(g, mt, H_.face); m.position.set(...t.p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...t.n)); ties.push([m, t]); } }
  const hatG = o.hat ? buildHat(o.hat, F, H_.scalpAt, { color: o.hatColor ?? (o.hat === 'crown' ? '#e8b838' : o.hat === 'top' ? '#23212a' : second), accent: o.hat === 'beanie' ? '#efe6d8' : shade(second, 0.7) }, onHead) : null;
  if (o.hat === 'beanie' || o.hat === 'cap') H_.ears.visible = true;
  if (hoodUp) { buildHood(F, cloth(wTop, tTop, coat ? shade(main, 0.9) : main, second, { unit: 0.62 }), onHead, { loose: coat ? 0.018 : 0 }); if (o.hair.style !== 'bald') H_.ears.visible = false; }
  const beard = typeof o.face.beard === 'string' && !D.ch ? createBeard(o.face.beard, H_, ((R) => (a, b) => a + (b - a) * R())(mulberry32(seedOf(`${spec.seed ?? o.age} beard`))), { lod, field }) : null;
  if (beard) { const pose = { kind: 'beard', uniforms: H_.rig.uniforms }, m = put(beard, hairMaterial(o.face.beardColor ?? o.hair.color, { gloss: 0.5, key: 'beard', pose }), H_.face, o.face.beard === 'long'); m.customDepthMaterial = depthOf('beard', H_.rig.uniforms); }
  const aid = o.aid ? (o.aid === 'cane' ? createCane : createWheelchair)(D, typeof spec.aid === 'object' ? spec.aid : {}) : null; if (aid) rig.add(aid.group);
  buildHeadWear(acc, F, H_.scalpAt, H_.field, { accent: second, hatY, lift: hatY != null ? 0 : { afro: 0.20, curly: 0.10 }[o.hair.style] ?? 0 }, onHead);
  let scarf = null;
  const tails = []; for (const w of bodyWear) if (w.tail) { const g = toGeometry(w.M); put(g, w.mat(null)); tails.push({ g, w }); } else if (w.M.neck) { const nr0 = [0, D.headY, 0], J = [{ q: [0, 0, 0, 1], p: [0, 0, 0], r: [...bones[B.C].r] }, { q: [0, 0, 0, 1], p: [...nr0], r: nr0 }], rig = createRig(); scarf = { J, rig, m: posed(w.M, w.mat, J, { kind: 'skin', uniforms: rig.uniforms }) }; } else posed(w.M, w.mat);

  const height = H + (hatG && (o.hat === 'top' || o.hat === 'party') ? 0.45 * hh : 0), restHead = [0, D.headY, 0]; let last = null;
  const drawBubble = bubble?.(root);
  /** Duruş uzayındaki göğüs noktası → başın içinden bakınca yeri (baş birimi). */
  const makeNeck = (s) => { // x' = q x q⁻¹ + t (baş biriminde)
    const C = bones[B.C], hi = qinv(s.head.q), q = qmul(hi, C.q), o = qrot(q, [C.r[0], C.r[1] - restHead[1], C.r[2]]), d = qrot(hi, sub(C.p, s.head.p)), t = [(d[0] - o[0]) / hh, (d[1] - o[1]) / hh, (d[2] - o[2]) / hh];
    const f = (x, y, z) => { const v = qrot(q, [x, y, z]); return [v[0] + t[0], v[1] + t[1], v[2] + t[2]]; }; f.q = q; f.t = t; return f;
  };

  // Işın sınaması (çekim yerleştirme ve denetim yüzün önünü arar): binlerce üçgen yerine baş ve gövde küreleri. Bunu dil ağı üstlenir.
  let tongue = null; root.traverse((m) => { if (!m.isMesh) return; m.raycast = () => {}; if (m.name === 'tongue') tongue = m; });
  const inv = new THREE.Matrix4(), ray = new THREE.Ray(), ball = new THREE.Vector3(), a = new THREE.Vector3();
  if (tongue) tongue.raycast = (rc, hits) => {
    if (!last) return; ray.copy(rc.ray).applyMatrix4(inv.copy(rig.matrixWorld).invert());
    for (const [c, rad] of last.balls) { ball.set(...c); const b = a.copy(ball).sub(ray.origin).dot(ray.direction) / ray.direction.lengthSq(), pt = ray.origin.clone().addScaledVector(ray.direction, b), d2 = pt.distanceToSquared(ball); if (d2 > rad * rad) continue; const h = Math.sqrt((rad * rad - d2) / ray.direction.lengthSq()); for (const t of [b - h, b + h]) { const point = ray.origin.clone().addScaledVector(ray.direction, t).applyMatrix4(rig.matrixWorld), distance = point.distanceTo(rc.ray.origin); if (t > 0 && distance >= rc.near && distance <= rc.far) hits.push({ distance, point, object: tongue }); } }
  };

  const low = D.chair ? D.hipY - D.chair.seat - 0.060 * H * D.w : 0; // sandalyede baş alçalır
  let probeBones = null; const _fa = new THREE.Vector3(), _fy = new THREE.Vector3(0, 1, 0);
  const actor = {
    root, kind: 'person', height: (height - low) * scale, radius: (D.chair ? 0.24 : 0.19) * H * scale,
    // Kadraj ve bakış için: göz yüksekliği, çene ve baş boyu (dünya birimi).
    /** Setin ışık düzeyi (0 gece … 1 gündüz; film.js verir): gece koyu tene ayrı bir yüz ışığı düşer (person-mat.js → FACE_LIGHT). */
    setLight(k) { const q = Math.min(1, Math.max(0, (0.5 - (k ?? 1)) / 0.4)); H_.U.uNightK.value = q * q * (3 - 2 * q); },
    portrait: { eye: (D.headY + F.eyeY * hh - low) * scale, chin: (H - hh - low) * scale, head: hh * scale },
    /** Pozdaki yüzün dünyadaki yeri: { eye, mouth, c: başın ekseni } ([x, y, z]). Görüntüye dokunmaz (ayrı kemiklerle çözer): kadraj, tepki veren kişinin yüzünü bununla izler. Tekerlekli sandalyede null. */
    faceAt(p) {
      if (D.chair) return null;
      probeBones ??= skeleton(D); const s = solve(D, p.seat != null && scale !== 1 ? { ...p, seat: p.seat / scale, desk: p.desk && { y: p.desk.y / scale, z: p.desk.z / scale } } : p, probeBones), st = 1 + 0.32 * clamp((p.squash ?? 1) - 1, 0, 0.3), sx = 1 / Math.sqrt(st), e = new THREE.Euler(s.rigX, 0, s.rigZ, 'ZXY'), ry = p.rotY ?? 0;
      const w = (v) => { _fa.set(v[0] * sx, v[1] * st, v[2] * sx).applyEuler(e); _fa.y += s.raise; _fa.multiplyScalar(scale).applyAxisAngle(_fy, ry); return [_fa.x + (p.x ?? 0), _fa.y + (p.y ?? 0) + 0.3 * (p.sit ?? 0), _fa.z + (p.z ?? 0)]; }, hq = (v) => { const r = qrot(s.head.q, v); return [s.head.p[0] + r[0], s.head.p[1] + r[1], s.head.p[2] + r[2]]; };
      return { eye: w(hq([0, F.eyeY * hh, 0.42 * hh])), mouth: w(hq([0, (F.eyeY - 0.52) * hh, 0.42 * hh])), c: w(s.head.p) };
    },
    /** Pozun iki ayağının yerdeki yeri (dünya; film.js → footPlan): out'a sol ve sağ için [x, y, z, yön] yazar; ayaklar serbestse (yatan, diz çöken, devrilen) true döner. Görüntüye dokunmaz. Tekerlekli sandalyede yok. */
    stepper: [(o.age === 'elder' ? 1.5 : { toddler: 0.7, child: 0.8, teen: 0.95 }[o.age] ?? 1) * (1 + 0.2 * clamp(D.bel)), D.idle.ph / (2 * Math.PI) % 1], // adımının ağırlığı ve önce hangi ayağı attığı (planSteps)
    ball: 0.062 * H * scale, // bilekten parmak köküne (planSteps: parmak kökünde dönüş)
    solesAt: D.chair ? null : (p, out, o = 0) => {
      probeBones ??= skeleton(D); const s = solve(D, p.seat != null && scale !== 1 ? { ...p, seat: p.seat / scale, desk: p.desk && { y: p.desk.y / scale, z: p.desk.z / scale } } : p, probeBones), ry = p.rotY ?? 0, c = Math.cos(ry), n = Math.sin(ry), y0 = (p.y ?? 0) + 0.3 * (p.sit ?? 0) + s.raise * scale;
      for (const [i, g] of s.soles.entries()) { const x = g[0] * scale, z = g[2] * scale; out[o + i * 4] = (p.x ?? 0) + x * c + z * n; out[o + i * 4 + 1] = y0 + g[1] * scale; out[o + i * 4 + 2] = (p.z ?? 0) - x * n + z * c; out[o + i * 4 + 3] = ry + g[3]; }
      return s.loose || p.visible === false;
    },
    /** Poz → görüntü. Saf: yalnız p'ye bağlıdır. */
    apply(p0) {
      let p = p0; if (D.chair) { const w = p0.walk ?? {}; p = { ...p0, y: -0.3, sit: 1, seat: D.chair.seat * scale, lie: 0, crouch: 0, tuck: 0, toes: 0, squash: 1, walk: { ...w, amount: 0, turn: null, run: false }, wheel: { w: w.amount ?? 0, ph: w.phase ?? 0 } }; } // oturarak gider: adımın evresi tekerleği ve itişi sürer
      if (p.steps) p = { ...p, plan: stepsIn(p.steps, p.x ?? 0, p.z ?? 0, p.rotY ?? 0, scale) };
      root.visible = p.visible ?? true;
      root.position.set(p.x ?? 0, (p.y ?? 0) + 0.3 * (p.sit ?? 0), p.z ?? 0); root.rotation.y = p.rotY ?? 0;
      const s = solve(D, p.seat != null && scale !== 1 ? { ...p, seat: p.seat / scale, desk: p.desk && { y: p.desk.y / scale, z: p.desk.z / scale } } : p, bones); last = s; last.p = p; last.balls = [[s.head.p, 0.47 * hh], ...[0, 0.33, 0.66, 1].map((t) => [s.cv([0, lerp(D.hipY, D.shY, t), 0]), 0.078 * H])];
      rig.position.y = s.raise; rig.rotation.set(s.rigX, 0, s.rigZ); const st = 1 + 0.32 * clamp((p.squash ?? 1) - 1, 0, 0.3); rig.scale.set(1 / Math.sqrt(st), st, 1 / Math.sqrt(st));
      head.position.set(...s.head.p); head.quaternion.set(...s.head.q);
      const neck = makeNeck(s), S = p.sec;
      H_.apply(faceState(p), neck, p.bake);
      neckNow = neck; if (hairRig) { const c = (v, m) => clamp(v, -m, m) / hh, t = p.time ?? 0, sw = S ? [c(-S.s[1] * 0.9 - S.yaw[1] * 0.10, 0.16), c(-S.y[1] * 0.25, 0.06), c(-S.f[1] * 0.9, 0.18)] : [0, 0, 0]; sw[0] += 0.012 * Math.sin(t * 1.3); sw[2] += 0.010 * Math.sin(t * 1.7 + 1); sway = sw; hairRig.update(neck.q, neck.t, sw); if (p.bake && p.bake !== 'rough') hair.bake(neck, sw); for (const [m, tt] of ties) m.position.set(...hair.at(...tt.p, tt.h, tt.free, neck, sw)); }
      if (scarf) { const C = bones[B.C], J = scarf.J; J[0].q = [...C.q]; J[0].p = [...C.p]; J[1].q = qslerp(C.q, s.head.q, 0.5); J[1].p = [...s.head.p]; scarf.rig.update(J); } // atkı halkası: ikinci kemik başla birlikte kayar, eğimini yarı yarıya izler
      aid?.update(s, p); hair?.detail(!!p.far); body.update(bones); shoulder.update(bones, !!p.far);
      for (const { g, w: { M, tail: tl, len } } of tails) { // atkının sarkan ucu: küçük ağ, işlemcide giydirilir ve savrulur
        bakeSkin(g, M, bones); const P = g.attributes.position.array, q = bones[B.C].q, k = S ? [clamp(-S.s[1] * 0.8 - S.yaw[1] * 0.06, -0.10, 0.10) * u, clamp(Math.max(0, -S.f[1]) * 0.9 + Math.abs(S.y[1]) * 0.3, 0, 0.14) * u] : [0, 0], t = p.time ?? 0, up = qrot(qinv(q), [0, 1, 0]), fall = clamp(-up[2] * -1, -0.6, 0.9) * len;
        for (let v = 0; v < tl.length; v++) { const w = tl[v] * tl[v], d = qrot(q, [(k[0] + 0.006 * u * Math.sin(t * 1.9)) * w, 0, (k[1] + Math.max(0, fall)) * w]); P[v * 3] += d[0]; P[v * 3 + 1] += d[1]; P[v * 3 + 2] += d[2]; }
      }
      for (const [i, { h, m, rig: R }] of hands.entries()) { // eller sol elin duruşunda bükülür; sağ el aynadır
        const G = s.fingers[i], J = h.bones; curlHand({ bones: tmpBones }, G);
        for (let b = 0; b < J.length; b++) { const a = tmpBones[b]; if (i) { J[b].q = [a.q[0], -a.q[1], -a.q[2], a.q[3]]; J[b].p = [-a.p[0], a.p[1], a.p[2]]; } else { J[b].q = [...a.q]; J[b].p = [...a.p]; } }
        R.update(J); m.position.set(...s.hands[i].p); m.quaternion.set(...s.hands[i].q);
      }
      if (p.bake) for (const m of parts) if (!(m.loose && p.bake === 'rough')) m.bake(); // çekim yerleştirme köşeleri okur (film.js → standIn)
      for (const k of [skirt, skirt2, skirt3]) if (k) { k.update(bones, p, s.w); k.g.attributes.position.array.set(k.pos); k.g.attributes.normal.array.set(k.nor); k.g.attributes.position.needsUpdate = k.g.attributes.normal.needsUpdate = true; k.g.boundingBox = null; }
      const dn = Math.max(p.sit ?? 0, p.lie ?? 0); // otururken ve yatarken balon başın üstünde kalır
      if (p.emote && dn > 0) { rig.updateMatrix(); _b.set(s.head.p[0], s.head.p[1], s.head.p[2]).applyMatrix4(rig.matrix); drawBubble?.(p.emote, lerp(0, _b.x, dn) + 0.2 * H, lerp(height, _b.y + 0.55 * hh, dn), _b.z * dn); } else drawBubble?.(p.emote, 0.2 * H, height, 0);
    },
    /** Eşyanın oturacağı yer (apply'dan sonra, dünya uzayı): 'hands' iki el arası, 'left' sol el, 'carry' kucak. size: sığacak genişlik. */
    anchor(mode = 'hands', info = {}) {
      if (!last) return null;
      const r = Math.min((info.size ?? 0.5) / 2 / scale, 0.19 * H), both = Math.max(0, Math.min(-(last.p?.swingL ?? -1.15), -(last.p?.swingR ?? -1.15))), eat = last.p?.act?.type === 'eat' ? last.p.act.eat?.r ?? last.p.act.env : 0, v = mode === 'left' ? meetAt(D, last.p?.act, leftAt(D, info.kind, last.cv, spareOf(last.p?.act))) : gripPoint(D, last, info, mode, both, eat, info.scale ?? last.p?.hold?.scale ?? 1) ?? meetAt(D, last.p?.act, holdAt(D, mode === 'carry' ? 'carry' : 'hands', both, r, eat, last.cv, last.hv, info.kind));
      root.updateMatrixWorld(true); const w = rig.localToWorld(new THREE.Vector3(...v));
      return { x: w.x, y: w.y + (info.kind === 'umbrella' ? 0.32 * (1 - (last.p?.act?.reach?.down ? last.p.act.reach.k : 0)) : 0), z: w.z, rotY: root.rotation.y, tip: (HELD_TIP[info.kind] ?? 0) * (mode === 'carry' ? 0 : last.held?.k ?? 1) * (1 - (last.p?.act?.reach?.down ? last.p.act.reach.k : 0)) + (info.kind === 'cup' ? last.tip : 0), size: mode === 'left' ? Infinity : 0.38 * H * scale, exact: true }; // şemsiye sapının altından tutulur: örtüsü yüzü kapatmaz; büyük kutu çocuğun boyuna göre küçülür
    },
  };
  return actor;
}
