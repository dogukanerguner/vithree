#!/usr/bin/env node
// JSON şemaları (docs/*.schema.json) kaynakla ve hazır filmlerle aynı hizada mı? — node scripts/check-schemas.mjs
//
// (a) İki şema da ayrıştırılır; aynı JSON Schema taslağını kullanmalı, 2 boşluk girintili olmalı ve satır sonuyla bitmelidir.
// (b) Şemadaki her kapalı sözlük (enum) kaynaktaki sabitle birebir aynı olmalıdır (eylemler, çekimler, türler, setler, şablonlar…).
// (c) Kodun okuduğu üst düzey alanlar (film() içindeki spec.x, promo() içindeki spec.x ve şablonlardaki s.x) şemada bulunmalıdır.
// (d) films/ ve templates/ altındaki hazır dosyaların kullandığı her anahtar (üst düzey, kadro, set, adım, sahne, marka, ürün)
//     şemada tanımlı olmalıdır.
//
// Bağımlılık yoktur. Kaynak dosyalar içe aktarılmaz (tarayıcı ve Vite gerektirirler); metin olarak okunup durağan biçimde
// taranır: yöntem scripts/check-types.mjs ile aynıdır.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');

// ── Küçük bir tarayıcı: yorumları, dizgileri ve şablon dizgilerini atlayarak ayraç derinliğini izler ──

/** `i` konumunda başlayan dizgi, şablon dizgisi ya da yorumun bittiği konumu döner; orada böyle bir şey yoksa `i`. */
function skipInert(src, i) {
  const c = src[i], d = src[i + 1];
  if (c === '/' && d === '/') { const e = src.indexOf('\n', i); return e < 0 ? src.length : e; }
  if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); return e < 0 ? src.length : e + 2; }
  if (c === "'" || c === '"') {
    let j = i + 1;
    while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
    return j + 1;
  }
  if (c === '`') {
    let j = i + 1;
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') j += 2;
      else if (src[j] === '$' && src[j + 1] === '{') j = scanBalanced(src, j + 1);
      else j++;
    }
    return j + 1;
  }
  return i;
}

/** `open` konumundaki açılış ayracının eşinin hemen sonrasını döner. */
function scanBalanced(src, open) {
  let depth = 0, i = open;
  while (i < src.length) {
    const j = skipInert(src, i);
    if (j !== i) { i = j; continue; }
    if ('([{'.includes(src[i])) depth++;
    else if (')]}'.includes(src[i])) { depth--; if (depth === 0) return i + 1; }
    i++;
  }
  return src.length;
}

/** `open` konumunda açılan nesne değişmezinin en üst düzey anahtarları. */
function keysAt(src, open) {
  const end = scanBalanced(src, open), keys = [];
  let i = open + 1, depth = 0, atKey = true;
  while (i < end - 1) {
    const c = src[i];
    if (depth === 0 && atKey) {
      const k = /^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(?:async\s+)?(?:'([^']+)'|"([^"]+)"|([A-Za-z_$][\w$]*))\s*[:(,}]/.exec(src.slice(i, end));
      if (k) { keys.push(k[1] ?? k[2] ?? k[3]); i += k[0].length - 1; atKey = false; continue; }
    }
    const j = skipInert(src, i);
    if (j !== i) { i = j; continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && c === ',') atKey = true;
    i++;
  }
  return keys;
}

const S = {}; // dosya → metin (tembel)
const src = (file) => (S[file] ??= read(file));

/** `const AD = { … }` nesnesinin en üst düzey anahtarları (işlev içinde tanımlı olabilir). */
function objectKeys(file, name) {
  const text = src(file), m = new RegExp(`(?:^|\\n)\\s*(?:export\\s+)?const\\s+${name}\\s*=\\s*\\{`).exec(text);
  if (!m) throw new Error(`${file}: could not find "const ${name} = {" (update scripts/check-schemas.mjs if it was renamed)`);
  return keysAt(text, m.index + m[0].length - 1);
}
/** Bir düzenli ifadenin eşleştiği yerde açılan `{ … }` nesnesinin anahtarları (ör. `lights: {`). */
function keysAfter(file, re) {
  const text = src(file), m = re.exec(text);
  if (!m) throw new Error(`${file}: could not find ${re} (update scripts/check-schemas.mjs)`);
  return keysAt(text, m.index + m[0].length - 1);
}
/** `const AD = ['a', 'b']`, `const AD = new Set(['a', 'b'])` ya da bir ifadenin eşleştiği yerde açılan dizideki dizgiler. */
function stringList(file, name) {
  const text = src(file), m = (name instanceof RegExp ? name : new RegExp(`(?:^|\\n)\\s*(?:export\\s+)?const\\s+${name}\\s*=\\s*(?:new\\s+Set\\(\\s*)?\\[`)).exec(text);
  if (!m) throw new Error(`${file}: could not find the list ${name} (update scripts/check-schemas.mjs if it was renamed)`);
  const open = m.index + m[0].length - 1, body = text.slice(open, scanBalanced(text, open));
  return [...new Set([...body.matchAll(/'([^']*)'|"([^"]*)"/g)].map((x) => x[1] ?? x[2]))];
}
/** `değişken === 'ad'` karşılaştırmalarındaki adlar (sabit listesi olmayan sözlükler: saç, şapka, burun…). */
const literals = (file, lhs) => [...new Set([...src(file).matchAll(new RegExp(`${lhs.replace(/[.$]/g, '\\$&')} === '([a-z]+)'`, 'g'))].map((m) => m[1]))];
/** `name` adlı işlevin gövdesi. */
function bodyOf(file, name) {
  const text = src(file), m = new RegExp(`export function ${name}\\s*\\(`).exec(text);
  if (!m) throw new Error(`${file}: could not find "export function ${name}(" (update scripts/check-schemas.mjs)`);
  const brace = text.indexOf('{', scanBalanced(text, m.index + m[0].length - 1));
  return text.slice(brace, scanBalanced(text, brace));
}

// ── Şemalar ──

const problems = [], summary = [];
const FILES = { screenplay: 'docs/screenplay.schema.json', promo: 'docs/promo.schema.json' }, schema = {};
for (const [k, file] of Object.entries(FILES)) {
  const text = read(file);
  try { schema[k] = JSON.parse(text); } catch (e) { console.error(`✖ ${file} is not valid JSON: ${e.message}`); process.exit(1); }
  if (text !== JSON.stringify(schema[k], null, 2) + '\n') problems.push(`${file}: must be formatted with 2-space indentation and end with a newline (JSON.stringify(schema, null, 2) + "\\n").`);
}
if (schema.screenplay.$schema !== schema.promo.$schema) problems.push(`The two schemas use different drafts: ${FILES.screenplay} has "${schema.screenplay.$schema}", ${FILES.promo} has "${schema.promo.$schema}".`);

// Şema içinde yol: 'a.b.0.c'. Bulunamazsa anlaşılır bir hata verir.
const at = (k, path) => {
  let o = schema[k];
  for (const p of path.split('.')) { o = o?.[p]; if (o === undefined) throw new Error(`${FILES[k]}: nothing at "${path}" (stopped at "${p}"); update scripts/check-schemas.mjs if the schema was restructured`); }
  return o;
};
const deref = (k, o) => (o?.$ref ? at(k, o.$ref.replace(/^#\//, '').replace(/\//g, '.')) : o);
const props = (k, path) => Object.keys(deref(k, at(k, path)).properties ?? {});
const sorted = (l) => [...new Set(l)].map(String).sort();

let enums = 0, names = 0;
/** Şemadaki liste, kaynaktaki listeyle birebir aynı olmalı. `path` bir yol ya da listeyi veren işlevdir; `where` "kaynak — şemadaki yer". */
function same(k, path, want, where, { extra = [] } = {}) {
  const [source, place = typeof path === 'string' ? path : 'schema'] = where.split(' — ');
  try {
    const have = sorted(typeof path === 'function' ? path() : at(k, path)), need = sorted([...want(), ...extra]);
    enums++; names += need.length;
    const missing = need.filter((n) => !have.includes(n)), unknown = have.filter((n) => !need.includes(n));
    if (missing.length) problems.push(`${FILES[k]} → ${place}: missing ${missing.map((n) => `"${n}"`).join(', ')} (in ${source}). Add them to the schema.`);
    if (unknown.length) problems.push(`${FILES[k]} → ${place}: lists ${unknown.map((n) => `"${n}"`).join(', ')}, which ${source} does not have. Remove them from the schema.`);
  } catch (e) { problems.push(e.message); }
}
/** `need` listesindeki her ad `have` listesinde bulunmalı (have daha fazlasını içerebilir). */
function covers(have, need, message) {
  try {
    const h = sorted(have()), n = sorted(need());
    enums++; names += n.length;
    const missing = n.filter((x) => !h.includes(x));
    if (missing.length) problems.push(message(missing.map((x) => `"${x}"`).join(', ')));
  } catch (e) { problems.push(e.message); }
}

const film = 'src/kit/film.js', character = 'src/kit/character.js', sets = 'src/kit/sets.js', decor = 'src/kit/decor.js', promo = 'src/kit/promo.js';
const MUSIC = () => objectKeys('src/kit/sound.js', 'STYLES');
const TYPEFACES = () => objectKeys('src/kit/typefaces.js', 'TABLE');
/** QUAD_PARTS içindeki bir listenin (ears, tail, snout, markings) adları. */
const QUAD = (part) => () => {
  const t = src(character), m = /const QUAD_PARTS = \{/.exec(t);
  if (!m) throw new Error(`${character}: could not find "const QUAD_PARTS = {" (update scripts/check-schemas.mjs)`);
  const body = t.slice(m.index, scanBalanced(t, m.index + m[0].length - 1)), i = body.indexOf(`${part}: [`);
  if (i < 0) throw new Error(`${character}: QUAD_PARTS has no "${part}" list (update scripts/check-schemas.mjs)`);
  const open = body.indexOf('[', i);
  return [...body.slice(open, scanBalanced(body, open)).matchAll(/'([^']*)'/g)].map((x) => x[1]);
};
const SP = 'properties', M = '$defs.member.properties', SETO = '$defs.set.oneOf.1.properties', STEP = '$defs.step.properties';
/** Dizi biçimli eylemde, adı verilen eylemin bağımsız değişken şeması. */
const argOf = (name) => { const e = at('screenplay', '$defs.action.oneOf.1.allOf').find((x) => x.then?.prefixItems?.[1] && (x.if.prefixItems[0].const === name || x.if.prefixItems[0].enum?.includes(name))); if (!e) throw new Error(`${FILES.screenplay}: no argument schema for the "${name}" action`); return deref('screenplay', e.then.prefixItems[1]); };

// Senaryo
same('screenplay', '$defs.action.oneOf.1.prefixItems.0.enum', () => stringList(film, 'ACTIONS'), 'ACTIONS in src/kit/film.js');
covers(() => stringList(film, 'ACTIONS'), () => at('screenplay', '$defs.action.oneOf.0.enum'), (l) => `${FILES.screenplay} → $defs.action.oneOf.0.enum (actions written as a bare string): lists ${l}, which ACTIONS in src/kit/film.js does not have. Remove them from the schema.`);
same('screenplay', () => /\^\(([^)]*)\)/.exec(at('screenplay', '$defs.shot.oneOf.0.pattern'))[1].split('|'), () => objectKeys(film, 'SHOTS'), 'SHOTS in src/kit/film.js — $defs.shot pattern');
same('screenplay', '$defs.shot.oneOf.1.properties.type.enum', () => objectKeys(film, 'SHOTS'), 'SHOTS in src/kit/film.js');
same('screenplay', () => props('screenplay', '$defs.step'), () => stringList(film, 'STEP_KEYS'), 'STEP_KEYS in src/kit/film.js — $defs.step.properties');
for (const path of [`${STEP}.sfx.oneOf.0.enum`, '$defs.sound.properties.type.enum', `${SP}.sfx.items.properties.type.enum`]) same('screenplay', path, () => stringList(film, 'STEP_SFX'), 'STEP_SFX in src/kit/film.js');
same('screenplay', () => Object.keys(at('screenplay', `${SP}.sfx.items.properties`)), () => stringList('src/kit/soundcues.js', 'SFX_KEYS'), 'SFX_KEYS in src/kit/soundcues.js — properties.sfx');
same('screenplay', () => Object.keys(at('screenplay', `${SP}.music.oneOf.2.items.oneOf.1.properties`)), () => stringList('src/kit/soundcues.js', 'MUSIC_KEYS'), 'MUSIC_KEYS in src/kit/soundcues.js — the music list');
same('screenplay', () => argOf('sound').anyOf[0].enum, () => objectKeys(film, 'CRIES'), 'CRIES in src/kit/film.js — the argument of the sound action');
same('screenplay', () => Object.keys(at('screenplay', `${SP}.subtitles.oneOf.1`).properties), () => stringList('src/core/textlook.js', 'SUBTITLE_KEYS'), 'SUBTITLE_KEYS in src/core/textlook.js — properties.subtitles');
same('screenplay', `${SP}.subtitles.oneOf.1.properties.position.oneOf.0.enum`, () => stringList('src/core/textlook.js', 'SUBTITLE_POSITIONS'), 'SUBTITLE_POSITIONS in src/core/textlook.js — properties.subtitles.position');
same('screenplay', () => Object.keys(at('screenplay', `${SP}.exposure.oneOf.2`).properties), () => ['auto', ...objectKeys('src/core/exposure.js', 'DEFAULTS')], 'DEFAULTS in src/core/exposure.js — properties.exposure');
same('screenplay', () => props('screenplay', `${SP}.narrator`), () => stringList(film, 'NARRATOR_KEYS'), 'NARRATOR_KEYS in src/kit/film.js — properties.narrator');
same('screenplay', () => Object.keys(at('screenplay', `${STEP}.card.oneOf.1.properties`)), () => stringList(film, 'CARD_KEYS'), 'CARD_KEYS in src/kit/film.js — the card object');
for (const path of [`${STEP}.via.enum`, '$defs.scene.properties.via.enum']) same('screenplay', path, () => objectKeys('src/core/stage.js', 'TYPES'), 'TYPES in src/core/stage.js');
same('screenplay', `${SP}.music.oneOf.0.enum`, MUSIC, 'STYLES in src/kit/sound.js', { extra: ['false'] });
same('screenplay', `${SP}.music.oneOf.1.properties.style.enum`, MUSIC, 'STYLES in src/kit/sound.js');
same('screenplay', `${SP}.music.oneOf.2.items.oneOf.0.enum`, MUSIC, 'STYLES in src/kit/sound.js', { extra: ['false'] });
same('screenplay', `${SP}.music.oneOf.2.items.oneOf.1.properties.style.enum`, MUSIC, 'STYLES in src/kit/sound.js', { extra: ['false'] });
same('screenplay', '$defs.scene.properties.music.oneOf.0.enum', MUSIC, 'STYLES in src/kit/sound.js', { extra: ['false'] });
same('screenplay', '$defs.scene.properties.music.oneOf.1.properties.style.enum', MUSIC, 'STYLES in src/kit/sound.js');
same('screenplay', `${SP}.look.enum`, () => objectKeys('src/kit/looks.js', 'LOOKS'), 'LOOKS in src/kit/looks.js');
same('screenplay', `${SP}.typeface.examples`, TYPEFACES, 'TABLE in src/kit/typefaces.js');
// Kadro
const KINDS = () => [...objectKeys(character, 'KINDS'), 'creature', 'person', ...objectKeys(character, 'QUADS'), ...stringList('src/kit/props.js', 'PROP_KINDS'), 'model', 'cutout'];
same('screenplay', `${M}.kind.enum`, KINDS, 'KINDS and QUADS in src/kit/character.js, PROP_KINDS in src/kit/props.js, plus "creature", "person", "model" and "cutout"');
same('screenplay', `${M}.faces.enum`, () => stringList('src/kit/cutout.js', 'CUTOUT_FACES'), 'CUTOUT_FACES in src/kit/cutout.js');
same('screenplay', `${M}.species.enum`, () => objectKeys(character, 'SPECIES'), 'SPECIES in src/kit/character.js');
same('screenplay', `${M}.breed.enum`, () => [/\n  dog: \{/, /\n  cat: \{/].flatMap((re) => keysAfter('src/kit/beast-form.js', re)), 'BREEDS in src/kit/beast-form.js');
same('screenplay', `${M}.model.enum`, () => objectKeys('src/kit/modelactor.js', 'MODEL_PRESETS'), 'MODEL_PRESETS in src/kit/modelactor.js');
for (const path of [`${M}.mood.enum`, () => argOf('mood').anyOf[0].enum]) same('screenplay', path, () => objectKeys(character, 'MOOD'), 'MOOD in src/kit/character.js — the argument of the mood action');
same('screenplay', `${M}.ears.enum`, () => [...QUAD('ears')(), ...literals(character, 'earKind'), 'none'], 'QUAD_PARTS.ears and the earKind checks in src/kit/character.js');
same('screenplay', `${M}.tail.enum`, QUAD('tail'), 'QUAD_PARTS.tail in src/kit/character.js');
covers(() => at('screenplay', `${M}.tail.enum`), () => literals(character, 'tail'), (l) => `${FILES.screenplay} → ${M}.tail.enum: missing ${l} (the tail checks in src/kit/character.js). Add them to the schema.`);
same('screenplay', `${M}.snout.enum`, QUAD('snout'), 'QUAD_PARTS.snout in src/kit/character.js');
same('screenplay', `${M}.markings.enum`, QUAD('markings'), 'QUAD_PARTS.markings in src/kit/character.js');
same('screenplay', `${M}.hat.enum`, () => literals(character, 'hat'), 'the hat checks in addHat, src/kit/character.js');
same('screenplay', `${M}.hair.anyOf.0.enum`, () => [...literals(character, 'hairKind'), 'short', 'none'], 'the hairKind checks in src/kit/character.js (short is the plain cap, none is no hair)');
// İnsan (kind: person)
const person = 'src/kit/person.js';
same('screenplay', `${M}.age.enum`, () => objectKeys('src/kit/person-body.js', 'AGE'), 'AGE in src/kit/person-body.js');
same('screenplay', `${M}.build.anyOf.0.enum`, () => stringList('src/kit/person-body.js', 'BUILDS'), 'BUILDS in src/kit/person-body.js');
for (const path of [`${M}.hair.anyOf.1.enum`, `${M}.hair.anyOf.2.properties.style.enum`]) same('screenplay', path, () => objectKeys('src/kit/person-hair.js', 'S'), 'S in src/kit/person-hair.js');
for (const [part, table] of [['top', 'TOPS'], ['coat', 'COATS'], ['bottom', 'BOTTOMS'], ['dress', 'DRESS_LEN']]) same('screenplay', `${M}.${part}.anyOf.3.properties.style.enum`, () => objectKeys(person, table), `${table} in ${person}`);
same('screenplay', `${M}.shoes.anyOf.3.properties.style.enum`, () => stringList('src/kit/person-body.js', 'SHOES'), 'SHOES in src/kit/person-body.js');
same('screenplay', `${M}.top.anyOf.3.properties.fabric.enum`, () => stringList('src/kit/person-mat.js', 'FABRICS'), 'FABRICS in src/kit/person-mat.js');
for (const [k, list] of [['nose', 'NOSES'], ['brows', 'BROWS']]) same('screenplay', `${M}.face.properties.${k}.enum`, () => stringList(person, list), `${list} in ${person}`);
same('screenplay', `${M}.stance.enum`, () => stringList(person, 'PERSON_STANCES'), `PERSON_STANCES in ${person}`);
same('screenplay', `${M}.aid.anyOf.0.enum`, () => stringList('src/kit/person-aid.js', 'AIDS'), 'AIDS in src/kit/person-aid.js');
same('screenplay', `${M}.apron.anyOf.3.properties.style.enum`, () => stringList('src/kit/person-wear.js', 'APRONS'), 'APRONS in src/kit/person-wear.js');
same('screenplay', `${M}.face.properties.beard.anyOf.0.enum`, () => objectKeys('src/kit/person-beard.js', 'STYLES'), 'STYLES in src/kit/person-beard.js');
same('screenplay', `${M}.face.properties.lips.anyOf.0.enum`, () => stringList(person, 'LIPS'), `LIPS in ${person}`);
same('screenplay', `${M}.nose.enum`, () => [...literals(character, 'nose'), 'none'], 'the nose checks in src/kit/character.js');
same('screenplay', `${M}.topper.enum`, () => [...literals(character, 'K.topper'), 'antenna', 'none'], 'the K.topper checks in src/kit/character.js (antenna is the fallback)');
// Set
const SETS = () => [...objectKeys(sets, 'PRESETS'), ...stringList(sets, /SET_NAMES = \[/)];
for (const path of ['$defs.set.oneOf.0.enum', `${SETO}.preset.enum`]) same('screenplay', path, SETS, 'PRESETS and SET_NAMES in src/kit/sets.js');
for (const path of [`${SETO}.weather.anyOf.0.enum`, `${SETO}.weather.anyOf.1.properties.type.enum`]) same('screenplay', path, () => objectKeys(sets, 'KINDS'), 'the weather KINDS in src/kit/sets.js');
same('screenplay', `${SETO}.light.enum`, () => keysAfter(sets, /\blights:\s*\{/), 'the water-lilies lights in src/kit/sets.js');
same('screenplay', `${SETO}.props.items.properties.type.enum`, () => objectKeys(sets, 'builders'), 'builders in src/kit/sets.js');
same('screenplay', `${SETO}.furnish.anyOf.1.properties.items.items.enum`, () => objectKeys(decor, 'FURNITURE'), 'FURNITURE in src/kit/decor.js');
same('screenplay', `${SETO}.furnish.anyOf.1.properties.art.items.enum`, () => objectKeys(decor, 'WALLART'), 'WALLART in src/kit/decor.js');
same('screenplay', '$defs.set.oneOf.1.allOf.0.then.properties.trees.items.enum', () => objectKeys(decor, 'FLORA'), 'FLORA in src/kit/decor.js');
same('screenplay', `${SETO}.cover.items.enum`, () => [...objectKeys(decor, 'COVER'), ...objectKeys(decor, 'SHORE')], 'COVER and SHORE in src/kit/decor.js');
same('screenplay', `${SETO}.climate.enum`, () => objectKeys(decor, 'CLIMATES'), 'CLIMATES in src/kit/decor.js');
same('screenplay', `${SETO}.time.enum`, () => [...objectKeys(decor, 'SKY'), 'morning', 'evening'], 'SKY in src/kit/decor.js, plus morning and evening (HOME_TIMES in src/kit/interior.js)');
same('screenplay', `${SETO}.room.enum`, () => stringList('src/kit/interior.js', 'HOME_ROOMS'), 'HOME_ROOMS in src/kit/interior.js');
same('screenplay', `${SETO}.season.anyOf.0.enum`, () => objectKeys('src/kit/forest.js', 'SEASONS'), 'SEASONS in src/kit/forest.js');
same('screenplay', `${SETO}.trees.anyOf.0.enum`, () => objectKeys('src/kit/forest.js', 'TREE_MIX'), 'TREE_MIX in src/kit/forest.js');
same('screenplay', `${SETO}.shore.enum`, () => stringList('src/kit/lake.js', 'LAKE_SHORES'), 'LAKE_SHORES in src/kit/lake.js');
same('screenplay', `${SETO}.horizon.enum`, () => stringList(decor, /o\.horizon \?\? T\.pick\(\[/), 'the horizon list in worldPreset, src/kit/decor.js');
// Reklam
same('promo', `${SP}.template.anyOf.0.enum`, () => objectKeys(promo, 'TEMPLATES'), 'TEMPLATES in src/kit/promo.js');
same('promo', `${SP}.scenes.items.properties.type.enum`, () => stringList(promo, 'SCENE_TYPES'), 'SCENE_TYPES in src/kit/promo.js');
for (const path of [`${SP}.format.enum`, `${SP}.formats.items.enum`]) same('promo', path, () => objectKeys(promo, 'FORMATS'), 'FORMATS in src/kit/promo.js');
same('promo', `${SP}.product.properties.kind.enum`, () => stringList('src/kit/products.js', 'PRODUCT_KINDS'), 'PRODUCT_KINDS in src/kit/products.js');
const DEV = 'src/kit/devices.js', SC = `${SP}.scenes.items.properties`;
for (const path of [`${SC}.device.enum`, `${SP}.product.properties.beside.properties.kind.enum`]) same('promo', path, () => stringList(DEV, 'DEVICE_KINDS'), 'DEVICE_KINDS in src/kit/devices.js');
same('promo', `${SC}.transition.enum`, () => stringList(DEV, 'SCREEN_TRANSITIONS'), 'SCREEN_TRANSITIONS in src/kit/devices.js');
same('promo', `${SC}.badges.items.oneOf.0.enum`, () => objectKeys(promo, 'BADGES'), 'BADGES in src/kit/promo.js');
same('promo', `${SC}.scroll.oneOf.1.properties.ease.enum`, () => objectKeys('src/core/anim.js', 'Easing'), 'Easing in src/core/anim.js');
same('promo', `${SP}.shapeStyle.properties.family.enum`, () => objectKeys(promo, 'FAMILY'), 'FAMILY in src/kit/promo.js');
same('promo', `${SP}.shapeStyle.properties.finish.enum`, () => objectKeys(promo, 'FINISH'), 'FINISH in src/kit/promo.js');
same('promo', `${SP}.music.oneOf.0.enum`, MUSIC, 'STYLES in src/kit/sound.js', { extra: ['false'] });
same('promo', `${SP}.music.oneOf.1.properties.style.enum`, MUSIC, 'STYLES in src/kit/sound.js');
same('promo', `${SP}.brand.properties.typeface.examples`, TYPEFACES, 'TABLE in src/kit/typefaces.js');
summary.push(`vocabularies  ${enums} lists checked against the source (${names} names)`);

// (c) Kodun okuduğu üst düzey alanlar. `audio` ve `setup` işlevdir: yalnızca JavaScript'ten verilebilir (`world` de öyle).
const reads = (text, v) => [...new Set([...text.matchAll(new RegExp(`(?<![.\\w$])${v}\\??\\.([A-Za-z_$][\\w$]*)`, 'g'))].map((m) => m[1]))];
try {
  const top = { screenplay: reads(bodyOf(film, 'film'), 'spec').filter((n) => !['audio', 'setup', 'world'].includes(n)) };
  const pt = src(promo), tm = /export const TEMPLATES = \{/.exec(pt);
  top.promo = [...reads(bodyOf(promo, 'promo'), 'spec'), ...reads(pt.slice(tm.index, scanBalanced(pt, tm.index + tm[0].length - 1)), 's'), 'formats'];
  for (const k of ['screenplay', 'promo']) {
    const defined = Object.keys(schema[k].properties), missing = [...new Set(top[k])].filter((n) => !defined.includes(n));
    if (missing.length) problems.push(`${FILES[k]}: ${k === 'promo' ? 'promo() and its templates read' : 'film() reads'} ${missing.map((n) => `"${n}"`).join(', ')} from the spec, but the schema has no such top-level ${missing.length > 1 ? 'properties' : 'property'}. Add ${missing.length > 1 ? 'them' : 'it'} (or, if it is not meant for JSON, exclude it in scripts/check-schemas.mjs).`);
    summary.push(`${k.padEnd(12)}  ${[...new Set(top[k])].length - missing.length}/${[...new Set(top[k])].length} top-level fields read by the code are in the schema`);
  }
} catch (e) { problems.push(e.message); }

// (d) Hazır filmler: kullandıkları her anahtar şemada olmalı.
let files = 0, keysSeen = 0;
const known = {
  top: Object.keys(schema.screenplay.properties), member: props('screenplay', '$defs.member'), set: Object.keys(at('screenplay', SETO)), step: props('screenplay', '$defs.step'), scene: props('screenplay', '$defs.scene'),
  ptop: Object.keys(schema.promo.properties), brand: props('promo', `${SP}.brand`), product: props('promo', `${SP}.product`), pscene: props('promo', `${SP}.scenes.items`),
};
const PROMO_GROUPS = ['ptop', 'brand', 'product', 'pscene'];
const NAME = { top: 'the top level', member: 'a cast member', set: 'a set', step: 'a step', scene: 'a scene', ptop: 'the top level', brand: 'brand', product: 'product', pscene: 'a scene' };
const use = (file, group, obj, skip = []) => {
  for (const key of Object.keys(obj ?? {})) {
    if (skip.includes(key)) continue;
    keysSeen++;
    if (!known[group].includes(key)) problems.push(`${file}: "${key}" is used in ${NAME[group]} but ${PROMO_GROUPS.includes(group) ? FILES.promo : FILES.screenplay} does not define it. Add it to the schema, or fix the film if it is a typo.`);
  }
};
for (const dir of ['films', 'templates']) for (const f of readdirSync(resolve(root, dir)).filter((n) => n.endsWith('.json')).sort()) {
  const file = `${dir}/${f}`;
  let spec;
  try { spec = JSON.parse(read(file)); } catch (e) { problems.push(`${file} is not valid JSON: ${e.message}`); continue; }
  files++;
  const isPromo = !!(spec.template || spec.scenes?.[0]?.type); // src/compositions/index.js ile aynı ayrım
  const want = `../docs/${isPromo ? 'promo' : 'screenplay'}.schema.json`;
  if (spec.$schema !== want) problems.push(`${file}: "$schema" should be "${want}"${spec.$schema ? ` (it is "${spec.$schema}")` : ' (it is missing)'}; editors use it for completion and checks.`);
  if (isPromo) {
    use(file, 'ptop', spec); use(file, 'brand', spec.brand); use(file, 'product', spec.product);
    for (const sc of spec.scenes ?? []) use(file, 'pscene', sc);
    continue;
  }
  use(file, 'top', spec);
  const cast = Object.keys(spec.cast ?? {}), scenes = spec.scenes ?? [];
  for (const m of Object.values(spec.cast ?? {})) use(file, 'member', m);
  for (const sc of scenes) { use(file, 'scene', sc); for (const m of Object.values(sc.cast ?? {})) if (m) use(file, 'member', m); }
  for (const s of [spec.set, ...scenes.map((sc) => sc.set)]) if (s && typeof s === 'object') use(file, 'set', s);
  for (const st of [...(spec.script ?? []), ...scenes.flatMap((sc) => sc.script ?? [])]) use(file, 'step', st, cast);
}
summary.push(`bundled films ${files} files in films/ and templates/, ${keysSeen} keys checked`);

console.log(summary.join('\n'));
if (problems.length) {
  console.error(`\n✖ The schemas are out of date (${problems.length}):\n` + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log('✔ docs/*.schema.json match the source and the bundled films');
