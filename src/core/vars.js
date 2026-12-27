// Veriyle sürülen filmler: film dosyasındaki {{ad}} yerleri "vars" bölümündeki değerlerle, onlar da dışarıdan verilenlerle
// (render --set ad=Ada, --vars kişi.json, --data liste.csv) doldurulur. Tek dosyadan çok sürüm: kişiye özel video, ürün başına reklam.
// Saf işlevler: tarayıcıda (src/registry.js) ve Node'da (sınamalar) aynı çalışır.

const SLOT = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g, WHOLE = /^\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}$/;

/** Yazılana en yakın bilinen ad (bir iki harf yanlışsa). */
function nearest(word, known) {
  const dist = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  let best = null, score = Infinity;
  for (const k of known) { const s = dist(word.toLowerCase(), k.toLowerCase()); if (s < score) { best = k; score = s; } }
  return best != null && score <= Math.max(word.length > 3 ? 2 : 1, Math.floor(word.length / 3)) ? best : null;
}

/**
 * Dışarıdan gelen değer metindir (komut satırı, CSV); filmdeki varsayılanın türüne çevrilir: sayı sayıya, doğru/yanlış mantıksala,
 * liste ve nesne JSON'dan okunur. Varsayılanı metin olan (ya da hiç olmayan) değer olduğu gibi kalır: "007" bir addır, 7 değil.
 */
function coerce(key, value, model) {
  if (typeof value !== 'string' || model === undefined || typeof model === 'string' || model === null) return value;
  if (typeof model === 'number') { const n = Number(value); if (value.trim() === '' || !Number.isFinite(n)) throw new Error(`vars: "${key}" must be a number (its default is ${model}), got "${value}"`); return n; }
  if (typeof model === 'boolean') { if (!/^(true|false)$/i.test(value.trim())) throw new Error(`vars: "${key}" must be true or false, got "${value}"`); return /^true$/i.test(value.trim()); }
  try { return JSON.parse(value); } catch { throw new Error(`vars: "${key}" must be JSON like its default (${JSON.stringify(model).slice(0, 60)}), got "${value.slice(0, 60)}"`); }
}

/**
 * spec: okunmuş film (JSON). given: { values: { ad: değer }, strict } ya da null.
 * Bir metnin tamamı {{ad}} ise değer türüyle konur (sayı, liste, nesne); metnin içindeyse yazıya çevrilir.
 * strict (--set, --vars): filmde yeri olmayan ad hatadır (yazım yanlışı sessiz kalmaz). Liste satırlarında (--data) fazla sütun serbesttir.
 * Döner: { spec: "vars" alanı çıkarılmış ve doldurulmuş kopya, used: [kullanılan adlar], values }. Yer yoksa ve değer verilmemişse spec aynen döner.
 */
export function applyVars(spec, given = null) {
  const own = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec.vars : undefined;
  if (own !== undefined && (own === null || typeof own !== 'object' || Array.isArray(own))) throw new Error('"vars" must be an object of names and their default values: { "name": "World" }');
  const defaults = own ?? {}, extra = given?.values ?? {}, values = { ...defaults };
  for (const [k, v] of Object.entries(extra)) values[k] = coerce(k, v, defaults[k]);
  const used = new Set(), missing = new Set();
  const fill = (v, top = false) => {
    if (typeof v === 'string') {
      if (!v.includes('{{')) return v;
      const whole = WHOLE.exec(v);
      if (whole) { if (!(whole[1] in values)) { missing.add(whole[1]); return v; } used.add(whole[1]); return values[whole[1]]; }
      return v.replace(SLOT, (m, k) => { if (!(k in values)) { missing.add(k); return m; } used.add(k); const x = values[k]; return x !== null && typeof x === 'object' ? JSON.stringify(x) : String(x); });
    }
    if (Array.isArray(v)) return v.map((x) => fill(x));
    if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) if (!(top && k === 'vars')) o[k] = k === '$schema' ? x : fill(x); return o; }
    return v;
  };
  if (own === undefined && !given) { const text = JSON.stringify(spec); if (!text.includes('{{')) return { spec, used: [], values }; }
  const out = fill(spec, true);
  const names = Object.keys(values);
  if (missing.size) {
    const m = [...missing][0], near = nearest(m, names);
    throw new Error(`{{${m}}} has no value${near ? ` (did you mean {{${near}}}?)` : ''}: give it a default in "vars": { "${m}": … } or pass --set ${m}=…${names.length ? ` (known: ${names.join(', ')})` : ''}`);
  }
  if (given?.strict) for (const k of Object.keys(extra)) if (!used.has(k)) {
    const slots = [...used], near = nearest(k, slots);
    throw new Error(`the film has no {{${k}}}${near ? ` (did you mean ${near}?)` : ''}: ${slots.length ? `it has ${slots.map((s) => `{{${s}}}`).join(', ')}` : 'write {{name}} where a value goes, and its default in "vars"'}`);
  }
  return { spec: out, used: [...used], values };
}
