// Veriyle sürülen filmler, komut satırı yanı: --set ad=değer (yinelenebilir), --vars dosya.json (tek sürüm) ve --data liste.csv|json
// (her satıra bir video). Değerler sayfaya adresle gider (?vars=…); filmdeki {{ad}} yerlerini src/core/vars.js doldurur.
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';

/**
 * Komut satırından tek sürümün değerleri. Döner: { values, strict } ya da null.
 * VITHREE_VARS (JSON): --data'nın her satır için başlattığı alt süreç değerleri buradan alır; satırlarda fazla sütun serbest olduğundan strict değildir.
 */
export function readVars(argv, resolvePath, env = process.env) {
  if (env.VITHREE_VARS) return JSON.parse(env.VITHREE_VARS);
  const values = {};
  let any = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--vars' || a.startsWith('--vars=')) {
      const file = a === '--vars' ? argv[++i] : a.slice(7);
      if (!file || file.startsWith('--')) throw new Error('--vars needs a JSON file: --vars person.json (an object of names and values)');
      let o;
      try { o = JSON.parse(readFileSync(resolvePath(file), 'utf8')); } catch (e) { throw new Error(`--vars ${file}: ${e.code === 'ENOENT' ? 'no such file' : `not valid JSON (${e.message})`}`); }
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`--vars ${file}: must hold one object of names and values; for a list of them use --data ${file}`);
      Object.assign(values, o); any = true;
    } else if (a === '--set' || a.startsWith('--set=')) {
      const pair = a === '--set' ? argv[++i] : a.slice(6), eq = pair?.indexOf('=') ?? -1;
      if (!pair || eq < 1) throw new Error(`--set needs name=value, got ${pair === undefined ? 'nothing' : `"${pair}"`}: --set name=Ada --set "city=New York"`);
      values[pair.slice(0, eq).trim()] = pair.slice(eq + 1); any = true;
    }
  }
  return any ? { values, strict: true } : null;
}

/** Komut satırından bu seçenekleri (ve değerlerini) ayıklar: alt sürece geçmeyecekler. */
export function withoutOptions(argv, names) {
  const out = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], hit = names.find((n) => a === `--${n}` || a.startsWith(`--${n}=`));
    if (!hit) { out.push(a); continue; }
    if (a === `--${hit}` && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) i++;
  }
  return out;
}

/** CSV metni → satırlar (her biri sütun adı → metin). Ayırıcı başlık satırından anlaşılır (virgül, noktalı virgül, sekme); tırnaklı alanlar içinde ayırıcı ve satır sonu olabilir. */
export function parseCSV(text) {
  const src = text.replace(/^\uFEFF/, ''), head = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = [',', ';', '\t'].map((s) => [s, head.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false, touched = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && cell === '') { quoted = true; touched = true; } else if (c === sep) { row.push(cell); cell = ''; touched = true; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      if (touched || cell !== '') { row.push(cell); rows.push(row); }
      row = []; cell = ''; touched = false;
    } else cell += c;
  }
  if (quoted) throw new Error('a quoted field is never closed (a " without its pair)');
  if (touched || cell !== '') { row.push(cell); rows.push(row); }
  if (!rows.length) return [];
  const names = rows[0].map((n) => n.trim());
  if (names.some((n) => !n)) throw new Error('the first row must name every column (it has an empty name)');
  if (new Set(names).size !== names.length) throw new Error(`the first row names a column twice (${names.filter((n, i) => names.indexOf(n) !== i)[0]})`);
  return rows.slice(1).filter((r) => r.some((c) => c.trim() !== '')) /* yalnız ayırıcılardan oluşan satır (tablo programlarının bıraktığı boş satır) video değildir */.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? '').trim()])));
}

/** --data dosyası: .csv/.tsv ya da nesnelerden oluşan bir JSON listesi. Döner: [{ ad: değer }]. */
export function readData(file, shown = file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { throw new Error(`--data ${shown}: no such file`); }
  let rows;
  if (extname(file).toLowerCase() === '.json') {
    try { rows = JSON.parse(text); } catch (e) { throw new Error(`--data ${shown}: not valid JSON (${e.message})`); }
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw new Error(`--data ${shown}: must be a list of objects, one per video: [{ "name": "Ada" }, { "name": "Bo" }]`);
  } else {
    try { rows = parseCSV(text); } catch (e) { throw new Error(`--data ${shown}: ${e.message}`); }
  }
  if (!rows.length) throw new Error(`--data ${shown}: no rows (the first row of a CSV file names the columns, every row after it is one video)`);
  return rows;
}

// Ayrışmayan harfler (ı, ø, ß, ł…) elle çevrilir: yoksa "Çağrı" dosya adında "cagr" olur.
const PLAIN = { ı: 'i', ø: 'o', ß: 'ss', ł: 'l', đ: 'd', ð: 'd', þ: 'th', æ: 'ae', œ: 'oe' };
const slug = (v) => String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[ıøßłđðþæœ]/g, (c) => PLAIN[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

/** Her satırın dosya adındaki eki: "id", "slug" ya da "name" sütunu, yoksa ilk sütun; boşsa ya da yineleniyorsa sıra numarası eklenir. */
export function rowNames(rows) {
  const seen = new Map(), width = String(rows.length).length;
  return rows.map((r, i) => {
    const key = ['id', 'slug', 'name'].find((k) => r[k] != null && slug(r[k])) ?? Object.keys(r)[0];
    let name = slug(r[key]) || String(i + 1).padStart(width, '0');
    const n = (seen.get(name) ?? 0) + 1; seen.set(name, n);
    if (n > 1) name = `${name}-${n}`;
    return name;
  });
}

/** Bir JSON filminin dosyası (ikinci biçim, ad-reel, aynı dosyadandır); film koddan geliyorsa null. */
/** filmVars: bir JSON filminin {{yer}} adları ("vars" ile metinlerdekiler); film koddan geliyorsa ya da dosyası okunamıyorsa null. İkinci biçim (ad-reel) aynı dosyadandır. */
export function filmFile(id, dirs) {
  const at = (name) => dirs.flatMap((d) => ['films', 'templates'].map((s) => resolve(d, s, `${name}.json`))).find((p) => existsSync(p));
  return at(id) ?? (id.includes('-') ? at(id.slice(0, id.lastIndexOf('-'))) : undefined) ?? null;
}
export function filmVars(id, dirs) {
  const path = filmFile(id, dirs);
  if (!path) return null;
  try {
    const text = readFileSync(path, 'utf8'), spec = JSON.parse(text), own = spec?.vars && typeof spec.vars === 'object' && !Array.isArray(spec.vars) ? Object.keys(spec.vars) : [];
    return [...new Set([...own, ...[...text.matchAll(/\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g)].map((m) => m[1])])];
  } catch { return null; }
}

/**
 * --data'nın sütunları filmin {{yer}}leriyle örtüşüyor mu? Fazladan sütun olağandır (e-posta, not), ama yanlış yazılmış bir sütun adı her videoya
 * varsayılan değeri bastırır ve kimse fark etmez. vars: filmin "vars" adları (bilinmiyorsa null). Döner: yazılacak satır ya da null.
 */
export function dataNote(rows, vars, shown) {
  if (!vars) return null;
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))], used = cols.filter((c) => vars.includes(c)), extra = cols.filter((c) => !vars.includes(c)), kept = vars.filter((v) => !cols.includes(v));
  if (!extra.length && !kept.length) return null;
  const list = (a, f) => a.map(f).join(', ');
  if (!used.length) return `⚠ --data ${shown}: none of its columns (${list(cols, (c) => c)}) is a {{place}} of the film (${vars.length ? list(vars, (v) => `{{${v}}}`) : 'it has none: write "vars": { "name": "friend" } and {{name}} in a text'}): every video will be the same`;
  return `▸ --data ${shown}: fills ${list(used, (c) => `{{${c}}}`)}${kept.length ? `; ${list(kept, (v) => `{{${v}}}`)} ${kept.length > 1 ? 'keep their defaults' : 'keeps its default'}` : ''}${extra.length ? `; ${extra.length > 1 ? 'columns' : 'column'} ${list(extra, (c) => `"${c}"`)} ${extra.length > 1 ? 'are' : 'is'} not in the film` : ''}`;
}

let QUERY = '';
/** Sayfa adresine eklenecek parça (&vars=…); değer yoksa boş. */
export const varsQuery = () => QUERY;
export function setVarsQuery(given) { QUERY = given ? `&vars=${encodeURIComponent(JSON.stringify(given))}` : ''; }
