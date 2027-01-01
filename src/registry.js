// Kompozisyon kaydı: hangi kimliğin hangi dosyada olduğu ve o dosyanın derlenmesi. Her dosya ayrı yüklenir: bozuk bir film
// ötekileri ne gizler ne de bozar. CLI yalnız istenen filmi derler (loadComposition); stüdyo ve `vithree list` hepsini (loadAll).
//
//   src/compositions/*.js, <proje>/compositions/*.js   defineComposition / film ile üretilmiş bütün dışa aktarımlar
//   templates/*.json, <proje>/films/*.json             kod yazmadan film: "template" alanı olanlar reklam (promo), ötekiler senaryo (film)
//
// Aynı kimlik iki yerde varsa sonraki kazanır: paketin JavaScript'i → projenin JavaScript'i → şablonlar → projenin filmleri.
import { film, promo, FORMATS, TEMPLATES } from 'vithree/kit';
import { parse } from './studio/json-tools.js';
import { compileChecked, isPromo, nearest } from './kit/validate.js';
import { crowded, plain, unusedFields } from './kit/plain.js';
import { applyVars } from './core/vars.js';
import SCREENPLAY from '../docs/screenplay.schema.json';
import PROMO from '../docs/promo.schema.json';

const CODE = { ...import.meta.glob(['./compositions/*.js', './compositions/*/index.js', '!./compositions/index.js']), ...import.meta.glob(['@project/compositions/*.js', '@project/compositions/*/index.js', '!@project/compositions/index.js']) }; // @project: bkz. vite.config.js
const TEXT = { ...import.meta.glob('../templates/*.json', { query: '?raw', import: 'default' }), ...import.meta.glob('@project/films/*.json', { query: '?raw', import: 'default' }) };
const BRANDS = { ...import.meta.glob('../films/brands/*.json', { query: '?raw', import: 'default' }), ...import.meta.glob('@project/films/brands/*.json', { query: '?raw', import: 'default' }) };

const short = (path) => path.split('/').slice(path.endsWith('/index.js') ? -3 : -2).join('/');
const nameOf = (path) => path.replace(/(\/index)?\.js(on)?$/, '').split('/').pop();

/** Dosya hatası: kimlik yerine dosya adı ve ileti taşır. */
const problem = (file, message, extra) => ({ file, message, ...extra });

/** JSON metnini okur; hatada satırı, sütunu ve satırın kendisini gösteren iletiyle düşer. */
export function readJSON(text) {
  const doc = parse(text), lines = text.split(/\r?\n/);
  const point = (line, col, message) => { // uzun satırda yalnız hatanın çevresi gösterilir
    const src = lines[line - 1] ?? '', from = Math.max(0, col - 60), cut = src.slice(from, from + 100), no = String(line);
    return `line ${line}, column ${col}: ${message}\n    ${no} | ${from ? '…' : ''}${cut.replace(/\t/g, ' ')}${src.length > from + 100 ? '…' : ''}\n    ${' '.repeat(no.length)} | ${' '.repeat(col - 1 - from + (from ? 1 : 0))}^`;
  };
  if (!doc.ok) throw new Error(point(doc.error.line, doc.error.col, `not valid JSON. ${doc.error.message}`));
  // Aynı anahtar iki kez yazılmışsa JSON birincisini sessizce atar: aynı adımda bir oyuncuya iki eylem yazmak en sık nedenidir.
  const twice = (n) => {
    if (n.type === 'array') { for (const x of n.items) twice(x); return; }
    if (n.type !== 'object') return;
    const seen = new Set();
    for (const p of n.props) {
      if (seen.has(p.key)) { const before = text.slice(0, p.keyStart).split(/\r?\n/); throw new Error(point(before.length, before.at(-1).length + 1, `"${p.key}" is written twice in the same { … }; only the last one would count. For several actions of one character in a step write a list: [["mood", "sad"], ["say", "Hi"]]`)); }
      seen.add(p.key); twice(p.value);
    }
  };
  twice(doc.root);
  return doc.value;
}

/** Bir JSON filmin verdiği kimlikler: "formats" birden çoksa ad, ad-reel, ad-square… */
const idsOf = (spec, path) => { const id = spec?.id ?? nameOf(path), more = Array.isArray(spec?.formats) ? spec.formats.slice(1).map((f) => `${id}-${f}`) : []; return [String(id), ...more]; };

/** Reklamın marka kiti (films/brands/<ad>.json) da aynı alanlarla denetlenir. */
async function checkBrand(spec) {
  const ref = typeof spec.brand === 'string' ? spec.brand : spec.brand?.kit, name = typeof ref === 'string' && ref.replace(/\.json$/, ''), path = name && Object.keys(BRANDS).findLast((k) => k.endsWith(`/brands/${name}.json`));
  if (!path) return; // yoksa derleyici söyler
  try {
    const { $schema, music, design, shapeStyle, ...brand } = readJSON(await BRANDS[path]());
    compileChecked({ template: 'reel', brand, ...(music !== undefined && { music }), ...(design !== undefined && { design }), ...(shapeStyle !== undefined && { shapeStyle }) }, PROMO, 'promo', () => null);
  } catch (e) { throw new Error(`in films/brands/${name}.json: ${e.message}`); }
}

let GIVEN = null;
/** Filmlerdeki {{ad}} yerlerine dışarıdan verilen değerler (render --set, --vars, --data): { values, strict } ya da null. Yüklemeden önce çağrılır. */
export function setVars(given) { GIVEN = given ?? null; loaded.clear(); }
let SUBTITLES = true;
/** render --subtitles off: çizgi filmler altyazısız derlenir (filmde "subtitles": false yazılmış gibi). Yüklemeden önce çağrılır. */
export function setSubtitles(on) { SUBTITLES = on !== false; loaded.clear(); }

/** Kısa yazımlar açılır (kit/plain.js): { spec, notes }. */
export const readPlain = (raw) => plain(raw, isPromo(raw) ? PROMO : SCREENPLAY, isPromo(raw) ? 'promo' : 'screenplay', { templates: Object.keys(TEMPLATES), brands: Object.keys(BRANDS).map(nameOf) });

/** Bir film dosyasını derler. only: yalnız bu kimlik (öteki formatlar atlanır). Döner: [[kimlik, kompozisyon]]. Hatada fırlatır. */
async function compileText(path, text, only = null) {
  const raw = readJSON(text), easy = readPlain(raw), filled = applyVars(easy.spec, GIVEN), list = await compileSpec(path, filled.spec, only);
  // Kısa yazımlar ve boşa yazılmış alanlar: film çalışır, `vithree info` ve stüdyo söyler.
  const notes = { short: easy.notes, tips: isPromo(easy.spec) ? unusedFields(easy.spec, TEMPLATES) : crowded(easy.spec) };
  if (notes.short.length || notes.tips.length) for (const [, comp] of list) Object.defineProperty(comp, 'notes', { value: notes, enumerable: false, configurable: true });
  // Filmin aldığı değerler (vithree info gösterir): varsayılanlar ve bu yüklemede geçerli olanlar.
  if (raw?.vars) for (const [, comp] of list) Object.defineProperty(comp, 'vars', { value: { defaults: raw.vars, values: Object.fromEntries(Object.keys(raw.vars).map((k) => [k, filled.values[k]])) }, enumerable: false, configurable: true });
  return list;
}
async function compileSpec(path, spec, only) {
  const ids = idsOf(spec, path);
  if (!isPromo(spec)) return compileChecked(spec, SCREENPLAY, 'screenplay', () => { // çizgi filmde de: her format kendi kadrajını yeniden kurar, kayıtlar ortaktır
    const { formats, ...rest } = SUBTITLES ? spec : { ...spec, subtitles: false };
    if (formats && spec.size) throw new Error('Screenplay: use either "size" or "formats", not both');
    return ids.flatMap((id, i) => (only && id !== only ? [] : [[id, film({ ...rest, id, ...(formats?.length && { size: FORMATS[formats[i]] }), ...(i && { voices: spec.voices ?? ids[0] }) })]]));
  });
  await checkBrand(spec);
  // "formats": ["wide", "reel", "square"] → tek dosyadan her format: ad, ad-reel, ad-square
  return compileChecked(spec, PROMO, 'promo', () => { const formats = Array.isArray(spec.formats) && spec.formats.length ? spec.formats : [spec.format ?? 'wide']; return ids.flatMap((id, i) => (only && id !== only ? [] : [[id, promo({ ...spec, id, format: formats[i] })]])); });
}

/** Bir JavaScript dosyasının kompozisyonları. Döner: [[kimlik, kompozisyon]]. */
const pick = (mod) => Object.values(mod).filter((v) => v && typeof v === 'object' && v.id && typeof v.setup === 'function').map((v) => [v.id, v]);
const reason = (e) => String(e?.message ?? e);

/** Hepsi: { compositions, errors }. errors: kimlik → { message, file } (stüdyo ekranda, `vithree list` satırında gösterir). */
export async function loadAll() {
  const compositions = {}, errors = {};
  const load = (map) => Promise.all(Object.entries(map).map(async ([path, get]) => { try { return [path, await get()]; } catch (e) { return [path, null, e]; } })); // birlikte istenir, sırayla işlenir
  const [code, text] = await Promise.all([load(CODE), load(TEXT)]);
  for (const [path, mod, e] of code) if (e) errors[nameOf(path)] = problem(short(path), reason(e), { code: path }); else for (const [id, comp] of pick(mod)) { compositions[id] = comp; }
  for (const [path, raw, e] of text) {
    let ids = [nameOf(path)];
    try {
      if (e) throw e;
      try { ids = idsOf(readPlain(JSON.parse(raw)).spec, path); } catch { /* bozuk JSON: hatasını compileText söyler */ }
      for (const [id, comp] of await compileText(path, raw)) { compositions[id] = comp; delete errors[id]; }
    } catch (err) { for (const id of ids) { delete compositions[id]; errors[id] = problem(short(path), reason(err)); } }
  }
  return { compositions, errors };
}

const loaded = new Map(); // kimlik → sonuç: aynı sayfada ikinci kez derlenmez
/**
 * Tek bir kompozisyon; ötekiler derlenmez. Döner: { comp } · { error: { message, file } } (dosyası var ama hatalı) · { missing: { near, count, broken } }.
 */
export const loadComposition = (id) => loaded.get(id) ?? loaded.set(id, findComposition(id)).get(id);
async function findComposition(id) {
  // JSON: kimlik çoğu zaman dosya adıdır (ya da ad-format). Önce o dosyalara, bulunamazsa "id" alanı için hepsine bakılır.
  const paths = Object.keys(TEXT).reverse(), rank = (p) => (id === nameOf(p) ? 0 : id.startsWith(`${nameOf(p)}-`) ? 1 : 2), known = new Set(), broken = [];
  const text = async (group) => {
    for (const path of group) {
      const raw = await TEXT[path]();
      let ids;
      try { ids = idsOf(readPlain(JSON.parse(raw)).spec, path); } catch { ids = [nameOf(path)]; }
      ids.forEach((x) => known.add(x));
      if (!ids.includes(id)) continue;
      try { const found = (await compileText(path, raw, id)).find(([x]) => x === id); if (found) return { comp: found[1], file: short(path) }; } catch (e) { return { error: problem(short(path), reason(e)) }; }
    }
    return null;
  };
  const code = async (group, own) => {
    for (const path of group.reverse()) {
      let mod;
      try { mod = await CODE[path](); } catch (e) { if (own) return { error: problem(short(path), reason(e), { code: path }) }; broken.push(short(path)); continue; }
      for (const [x, comp] of pick(mod)) { known.add(x); if (x === id) return { comp }; }
    }
    return null;
  };
  const js = Object.keys(CODE);
  const hit = (await text(paths.filter((p) => rank(p) === 0))) ?? (await text(paths.filter((p) => rank(p) === 1)));
  if (hit) return hit;
  await Promise.all(paths.map((p) => TEXT[p]())); // birlikte indirilir; aşağıdaki döngü beklemez
  return (await text(paths.filter((p) => rank(p) === 2))) ?? (await code(js.filter((p) => nameOf(p) === id), true)) ?? (await code(js.filter((p) => nameOf(p) !== id), false)) ?? { missing: { near: nearest(id, [...known], 3), count: known.size, broken } };
}

/** loadComposition'ın sonucundan insana söylenecek ileti (kompozisyon bulunduysa null). list: bütün adları yazan komut. */
export function problemText(id, r, list = 'vithree list') {
  if (r.comp) return null;
  if (r.error) return `${r.error.file}: ${r.error.message}`;
  const { near, count, broken } = r.missing, names = near.map((n) => `"${n}"`);
  return `No film or composition is called "${id}".${names.length ? ` Did you mean ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]}?` : ''} \`${list}\` shows all ${count}.${broken.length ? ` (Could not be loaded: ${broken.join(', ')})` : ''}`;
}
