#!/usr/bin/env node
// Tür bildirimleri (types/*.d.ts) kaynakla aynı hizada mı? — node scripts/check-types.mjs
//
// (a) src/core/index.js ve src/kit/index.js'in bütün adlandırılmış dışa aktarımları ilgili .d.ts dosyasında bildirilmiş olmalı.
// (b) Kaynaktaki kapalı sözlükler (eylemler, çekimler, türler, setler, şablonlar…) .d.ts'teki birleşim türlerinde eksiksiz yer almalı.
//
// Kaynak dosyalar içe aktarılmaz (tarayıcı ve Vite gerektirirler); metin olarak okunup durağan biçimde taranır.
import { readFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const rel = (file) => relative(root, file);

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
      else if (src[j] === '$' && src[j + 1] === '{') j = scanBalanced(src, j + 1); // ${ … } içi yeniden koddur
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

/** `export const a = …, b = …;` bildirimindeki adlar: derinlik 0'daki virgüllerden sonra gelen tanımlayıcılar. */
function declaratorNames(src, start) {
  const names = [];
  let i = start, depth = 0, expectName = true;
  while (i < src.length) {
    const j = skipInert(src, i);
    if (j !== i) { i = j; continue; }
    const c = src[i];
    if (expectName) {
      const m = /^\s*([A-Za-z_$][\w$]*)\s*=(?!=)/.exec(src.slice(i, i + 200));
      if (m) { names.push(m[1]); i += m[0].length; expectName = false; continue; }
      if (/\S/.test(c)) expectName = false; // yapı bozumu vb.: ad çıkarılamadı, bildirimin sonuna kadar ilerle
    }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && c === ',') expectName = true;
    else if (depth === 0 && c === ';') break;
    // Noktalı virgülsüz biten bildirim: derinlik 0'da yeni bir satır başı ifadesi
    else if (depth === 0 && c === '\n' && /^(export|import|const|let|var|function|class|async)\b/.test(src.slice(i + 1, i + 12))) break;
    i++;
  }
  return names;
}

/** Bir modülün adlandırılmış dışa aktarımları; `export * from` zincirleri izlenir. → Map(ad → tanımlandığı dosya) */
function exportsOf(file, seen = new Set()) {
  const out = new Map();
  if (seen.has(file)) return out;
  seen.add(file);
  const src = readFileSync(file, 'utf8');
  const stmt = /^export\s+(\*\s+from\s+['"]([^'"]+)['"]|\{([^}]*)\}(?:\s*from\s+['"][^'"]+['"])?|(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s|default\b)/gm;
  for (let m; (m = stmt.exec(src)); ) {
    if (m[2]) { for (const [k, v] of exportsOf(resolve(dirname(file), m[2]), seen)) if (!out.has(k)) out.set(k, v); }
    else if (m[3] != null) { for (const part of m[3].split(',')) { const name = part.trim().split(/\s+as\s+/).pop(); if (name && name !== 'default') out.set(name, file); } }
    else if (m[4] || m[5]) out.set(m[4] || m[5], file);
    else if (/^export\s+(const|let|var)\s/.test(m[0])) for (const name of declaratorNames(src, m.index + m[0].length)) out.set(name, file);
  }
  return out;
}

/** Bir .d.ts dosyasında bildirilen adlar (değerler ve türler). */
function declaredIn(dts) {
  const names = new Set();
  for (const m of dts.matchAll(/^export\s+(?:declare\s+)?(?:function|const|let|var|class|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of dts.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  return names;
}

// ── Kaynaktaki sözlükleri okuma ──

/** `const AD = { … }` nesnesinin en üst düzey anahtarları. */
function objectKeys(src, name, file) {
  const m = new RegExp(`(?:^|\\n)\\s*(?:export\\s+)?const\\s+${name}\\s*=\\s*\\{`).exec(src);
  if (!m) throw new Error(`${file}: could not find "const ${name} = {" (update scripts/check-types.mjs if it was renamed)`);
  const open = m.index + m[0].length - 1, end = scanBalanced(src, open), keys = [];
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

/** `const AD = ['a', 'b']` ya da `const AD = new Set(['a', 'b'])` içindeki dizgiler. */
function stringList(src, name, file) {
  const m = new RegExp(`(?:^|\\n)\\s*(?:export\\s+)?const\\s+${name}\\s*=\\s*(?:new\\s+Set\\(\\s*)?\\[`).exec(src);
  if (!m) throw new Error(`${file}: could not find the list "const ${name} = [" (update scripts/check-types.mjs if it was renamed)`);
  const open = m.index + m[0].length - 1, body = src.slice(open, scanBalanced(src, open));
  return [...body.matchAll(/'([^']*)'|"([^"]*)"/g)].map((x) => x[1] ?? x[2]);
}

/** .d.ts içindeki `export type Ad = …;` ya da `export interface Ad { … }` gövdesinde geçen dizgi sabitleri ve çıplak anahtarlar. */
function unionMembers(dts, name, file) {
  const t = new RegExp(`^export\\s+type\\s+${name}\\b[^=]*=([^;]*);`, 'm').exec(dts);
  if (t) return new Set([...t[1].matchAll(/'([^']*)'/g)].map((x) => x[1]));
  const f = new RegExp(`^export\\s+interface\\s+${name}\\b[^{]*\\{`, 'm').exec(dts);
  if (!f) throw new Error(`${file}: could not find "export type ${name}" or "export interface ${name}"`);
  const open = f.index + f[0].length - 1, body = dts.slice(open + 1, scanBalanced(dts, open) - 1).replace(/\/\*[\s\S]*?\*\//g, '');
  return new Set([...body.matchAll(/^\s*(?:'([^']+)'|([A-Za-z_$][\w$]*))\??\s*:/gm)].map((x) => x[1] ?? x[2]));
}

// ── Denetim ──

const problems = [];
const summary = [];

// (a) Dışa aktarımlar
for (const [mod, entry, dtsFile] of [['vithree', 'src/core/index.js', 'types/index.d.ts'], ['vithree/kit', 'src/kit/index.js', 'types/kit.d.ts']]) {
  const exported = exportsOf(resolve(root, entry)), declared = declaredIn(read(dtsFile));
  const missing = [...exported].filter(([name]) => !declared.has(name));
  for (const [name, from] of missing) problems.push(`${dtsFile}: "${name}" is exported from ${mod} (${rel(from)}) but has no declaration. Add \`export function ${name}(…)\` or \`export const ${name}: …\` to ${dtsFile}.`);
  summary.push(`${mod.padEnd(12)} ${String(exported.size - missing.length).padStart(3)}/${exported.size} exports declared in ${dtsFile}`);
}

// (b) Kapalı sözlükler: [tür adı, .d.ts dosyası, kaynaktaki adlar, nereden geldiği]
const src = Object.fromEntries(['film', 'character', 'props', 'sets', 'promo', 'products', 'typefaces', 'looks', 'modelactor', 'patterns', 'decor', 'sound'].map((n) => [n, read(`src/kit/${n}.js`)]));
const anim = read('src/core/anim.js');
const vocab = [
  ['ActionName', () => stringList(src.film, 'ACTIONS', 'src/kit/film.js'), 'ACTIONS in src/kit/film.js'],
  ['ShotType', () => objectKeys(src.film, 'SHOTS', 'src/kit/film.js'), 'SHOTS in src/kit/film.js'],
  ['StepKey', () => stringList(src.film, 'STEP_KEYS', 'src/kit/film.js'), 'STEP_KEYS in src/kit/film.js'],
  ['StepOptions', () => stringList(src.film, 'STEP_KEYS', 'src/kit/film.js'), 'STEP_KEYS in src/kit/film.js'],
  ['SfxName', () => stringList(src.film, 'STEP_SFX', 'src/kit/film.js'), 'STEP_SFX in src/kit/film.js'],
  ['CryName', () => objectKeys(src.film, 'CRIES', 'src/kit/film.js'), 'CRIES in src/kit/film.js'],
  ['Narrator', () => stringList(src.film, 'NARRATOR_KEYS', 'src/kit/film.js'), 'NARRATOR_KEYS in src/kit/film.js'],
  ['Card', () => stringList(src.film, 'CARD_KEYS', 'src/kit/film.js'), 'CARD_KEYS in src/kit/film.js'],
  ['MusicStyle', () => objectKeys(src.sound, 'STYLES', 'src/kit/sound.js'), 'STYLES in src/kit/sound.js'],
  ['CharacterKind', () => [...objectKeys(src.character, 'KINDS', 'src/kit/character.js'), 'creature', 'person', ...objectKeys(src.character, 'QUADS', 'src/kit/character.js')], 'KINDS and QUADS in src/kit/character.js'],
  ['QuadKind', () => objectKeys(src.character, 'QUADS', 'src/kit/character.js'), 'QUADS in src/kit/character.js'],
  ['AnimalSpecies', () => objectKeys(src.character, 'SPECIES', 'src/kit/character.js'), 'SPECIES in src/kit/character.js'],
  ['PropKind', () => stringList(src.props, 'PROP_KINDS', 'src/kit/props.js'), 'PROP_KINDS in src/kit/props.js'],
  ['CastKind', () => [...objectKeys(src.character, 'KINDS', 'src/kit/character.js'), 'creature', 'person', ...objectKeys(src.character, 'QUADS', 'src/kit/character.js'), ...stringList(src.props, 'PROP_KINDS', 'src/kit/props.js'), 'model'], 'character kinds, prop kinds and "model"'],
  ['SetName', () => [...objectKeys(src.sets, 'PRESETS', 'src/kit/sets.js'), 'world', 'beach'], 'PRESETS in src/kit/sets.js'],
  ['LookName', () => objectKeys(src.looks, 'LOOKS', 'src/kit/looks.js'), 'LOOKS in src/kit/looks.js'],
  ['ModelPreset', () => objectKeys(src.modelactor, 'MODEL_PRESETS', 'src/kit/modelactor.js'), 'MODEL_PRESETS in src/kit/modelactor.js'],
  ['PromoTemplates', () => objectKeys(src.promo, 'TEMPLATES', 'src/kit/promo.js'), 'TEMPLATES in src/kit/promo.js'],
  ['SceneType', () => stringList(src.promo, 'SCENE_TYPES', 'src/kit/promo.js'), 'SCENE_TYPES in src/kit/promo.js'],
  ['FormatName', () => objectKeys(src.promo, 'FORMATS', 'src/kit/promo.js'), 'FORMATS in src/kit/promo.js'],
  ['ProductKind', () => stringList(src.products, 'PRODUCT_KINDS', 'src/kit/products.js'), 'PRODUCT_KINDS in src/kit/products.js'],
  ['TypefaceName', () => objectKeys(src.typefaces, 'TABLE', 'src/kit/typefaces.js'), 'TABLE in src/kit/typefaces.js'],
  ['MakerName', () => objectKeys(src.patterns, 'MAKERS', 'src/kit/patterns.js'), 'MAKERS in src/kit/patterns.js'],
  ['GeoName', () => stringList(src.patterns, 'GEO_NAMES', 'src/kit/patterns.js'), 'GEO_NAMES in src/kit/patterns.js'],
  ['FurnitureKind', () => objectKeys(src.decor, 'FURNITURE', 'src/kit/decor.js'), 'FURNITURE in src/kit/decor.js'],
  ['WallArtKind', () => objectKeys(src.decor, 'WALLART', 'src/kit/decor.js'), 'WALLART in src/kit/decor.js'],
  ['FloraKind', () => objectKeys(src.decor, 'FLORA', 'src/kit/decor.js'), 'FLORA in src/kit/decor.js'],
  ['EasingName', () => objectKeys(anim, 'Easing', 'src/core/anim.js'), 'Easing in src/core/anim.js', 'types/index.d.ts'],
];
// Birleşimler başka birleşimlere atıf yapabilir (SetName = … | LookName): atıf yapılan türlerin üyeleri de sayılır.
const dtsText = { 'types/index.d.ts': read('types/index.d.ts'), 'types/kit.d.ts': read('types/kit.d.ts') };
function membersDeep(file, name, seen = new Set()) {
  if (seen.has(name)) return new Set();
  seen.add(name);
  const own = unionMembers(dtsText[file], name, file);
  const t = new RegExp(`^export\\s+type\\s+${name}\\b[^=]*=([^;]*);`, 'm').exec(dtsText[file]);
  if (t) for (const ref of t[1].replace(/'[^']*'/g, '').matchAll(/\b([A-Z][\w$]*)\b/g)) {
    if (new RegExp(`^export\\s+(?:type|interface)\\s+${ref[1]}\\b`, 'm').test(dtsText[file])) for (const x of membersDeep(file, ref[1], seen)) own.add(x);
  }
  return own;
}

let words = 0;
for (const [type, names, where, file = 'types/kit.d.ts'] of vocab) {
  try {
    const want = [...new Set(names())], have = membersDeep(file, type);
    if (!want.length) throw new Error(`no names found for ${where} (update scripts/check-types.mjs)`);
    words += want.length;
    const missing = want.filter((n) => !have.has(n));
    if (missing.length) problems.push(`${file}: ${type} is missing ${missing.map((n) => `'${n}'`).join(', ')} (from ${where}).`);
  } catch (e) { problems.push(e.message); }
}
summary.push(`vocabularies  ${vocab.length} unions checked against the source (${words} names)`);

console.log(summary.join('\n'));
if (problems.length) {
  console.error(`\n✖ The type declarations are out of date (${problems.length}):\n` + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log('✔ types/ matches the source');
