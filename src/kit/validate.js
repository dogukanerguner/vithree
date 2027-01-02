// Film dosyalarının denetimi: JSON, docs/*.schema.json ile karşılaştırılır ve bütün yanlışlar bir kerede, yeri ve en yakın doğru adla bildirilir:
//   Promo, scene 3: unknown field "subtitle" (did you mean "title"? allowed: type, for, kicker, …)
// Saf işlevler: tarayıcıda (registry.js, film.js) ve Node'da (sınamalar, CLI) aynı çalışır; three.js gerektirmez.
// Şemanın kullandığımız kısmı uygulanır: type, enum, const, properties, required, items, prefixItems, sınırlar, oneOf/anyOf/allOf, if/then, $ref.

// ───────────────────────── En yakın ad ─────────────────────────
/** İki sözcük arasındaki uzaklık: ekleme, silme, değiştirme ve komşu iki harfin yer değiştirmesi birer adımdır. */
export function editDistance(a, b) {
  const D = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) D[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) D[i][j] = Math.min(D[i][j], D[i - 2][j - 2] + 1);
  }
  return D[a.length][b.length];
}
// Yazımı benzemeyen ama aynı şeyi söyleyen adlar.
const ALSO = { duration: ['for'], length: ['for'], seconds: ['for'], time: ['for'], description: ['body', 'note'], text: ['title', 'body', 'lines'], heading: ['title'], header: ['title'], camera: ['shot'], position: ['at'], pos: ['at'], transition: ['via'], name: ['label', 'title'], background: ['bg', 'backdrop'], characters: ['cast'], actors: ['cast'], steps: ['script'], sound: ['sfx'], wait: ['gap'], pause: ['gap'], cta: ['button'], src: ['image', 'file', 'video'], img: ['image'], type: ['kind', 'template'], kind: ['type'], fetch: ['pick'], bring: ['give'], read: ['hold'], party: ['studio'], room: ['home', 'studio'], width: ['size'], resolution: ['size'], format: ['size'] };
/** Bilinen adlardan yazılana en yakın olanlar (en çok n tane, en yakını başta); benzeyen yoksa boş dizi. */
export function nearest(word, known, n = 1) {
  const w = String(word).toLowerCase(), cap = Math.max(1, Math.floor(w.length / 3));
  const near = [...new Set(known.map(String))].map((k) => {
    const l = k.toLowerCase(), short = Math.min(l.length, w.length), inside = short >= 3 && (l.includes(w) || w.includes(l));
    return [k, Math.min(editDistance(w, l), inside ? 1.5 + Math.abs(l.length - w.length) / 100 : 99)];
  }).filter(([, d]) => d <= Math.max(cap, 1.5) && d < w.length).sort((a, b) => a[1] - b[1]).map(([k]) => k);
  return (near.length ? near : (ALSO[w] ?? []).filter((k) => known.includes(k))).slice(0, n);
}

// ───────────────────────── Şema ─────────────────────────
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isType = (v, t) => (t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeOf(v) === t);
const deep = (list) => Math.max(...list.map((p) => p.path.length));

/**
 * Değeri şemayla karşılaştırır. Dönen: [{ path, code, … }]; boşsa sorun yok.
 * code: 'unknown' (key, allowed) · 'enum' (known, also) · 'type' (want) · 'missing' (key) · 'range' (want) · 'pattern'.
 * names: kadro adları. Bir adımın ya da sahne kadrosunun, bunların dışındaki anahtarı bilinmeyen alandır.
 * js: JavaScript'ten yazılmış film: işlev değerli alanlar (audio, setup, world, actor) serbesttir.
 */
export function validate(value, schema, { names = null, js = false } = {}) {
  const defs = schema.$defs ?? {};
  const deref = (s) => { for (let i = 0; s?.$ref && i < 9; i++) s = s.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o?.[k], schema); return s; };
  const words = (s) => { // bir şemanın kabul ettiği değerlerin sözle anlatımı
    s = deref(s);
    if (s === true || !s) return ['any value'];
    const branches = s.oneOf ?? s.anyOf;
    if (branches && !s.type && !s.enum) return [...new Set(branches.flatMap(words))];
    if (s.const !== undefined) return [JSON.stringify(s.const)];
    if (s.enum) return s.enum.length <= 6 ? s.enum.map((e) => JSON.stringify(e)) : ['one of the known names'];
    const t = [].concat(s.type ?? 'any').map((x) => ({ string: 'text in quotes', number: 'a number', integer: 'a whole number', boolean: 'true or false', object: 'an object { … }', array: `a list${s.items?.type === 'number' ? ' of numbers' : ''}`, null: 'null', any: 'any value' })[x]);
    return t;
  };
  // Alan başka bir yere aitse söylenir: "title" filmin değil, adımın alanıdır.
  const inner = (s) => { s = deref(s); return s?.properties ?? deref((s?.oneOf ?? s?.anyOf ?? []).find((b) => deref(b)?.properties))?.properties ?? {}; };
  const homes = { 'a step': inner(defs.step), 'a cast member': inner(defs.member), 'a set': inner(defs.set), 'a scene': inner(defs.scene ?? schema.properties?.scenes?.items), product: inner(schema.properties?.product), brand: inner(schema.properties?.brand), 'brand.colors': inner(inner(schema.properties?.brand).colors), 'the top level': schema.properties ?? {} };
  const homeOf = (key, own) => { if (nearest(key, own).length) return null; for (const [where, props] of Object.entries(homes)) { const n = nearest(key, Object.keys(props)); if (n.length && !own.includes(n[0])) return { where, field: n[0] }; } return null; };
  const unknown = (key, props) => { const allowed = Object.keys(props ?? {}).filter((k) => k !== '$schema'); return { key, allowed, home: homeOf(key, allowed) }; };
  const branchErrors = (v, branches, path) => {
    const all = branches.map((b) => ({ b: deref(b), errs: check(v, b, path) }));
    if (all.some((x) => !x.errs.length)) return [];
    // Değerin türünü kabul eden dallar konuşur: { … } yazan biri nesne dalının hatasını görmek ister.
    const fit = all.filter((x) => !x.errs.some((e) => e.code === 'type' && e.path.length === path.length));
    if (!fit.length) return [{ path, code: 'type', value: v, want: [...new Set(all.flatMap((x) => x.errs.flatMap((e) => (e.code === 'type' && e.path.length === path.length ? e.want : []))))] }];
    const lists = fit.filter((x) => x.errs.some((e) => e.code === 'enum' && e.path.length === path.length));
    if (lists.length && (lists.length === fit.length || typeof v === 'string')) {
      const here = lists.flatMap((x) => x.errs.filter((e) => e.code === 'enum' && e.path.length === path.length));
      return [{ path, code: 'enum', value: v, known: [...new Set(here.flatMap((e) => e.known))] }];
    }
    return fit.sort((x, y) => deep(y.errs) - deep(x.errs) || x.errs.length - y.errs.length)[0].errs;
  };
  function check(v, s, path) {
    if (s === true || s === undefined) return [];
    s = deref(s);
    if (js && typeof v === 'function') return [];
    const out = [], add = (code, o) => out.push({ path, code, value: v, ...o });
    if (s.type && ![].concat(s.type).some((t) => isType(v, t))) return [{ path, code: 'type', value: v, want: words(s) }];
    if (s.const !== undefined && v !== s.const) add(typeof v === typeof s.const ? 'enum' : 'type', { known: [s.const], want: [JSON.stringify(s.const)] });
    if (s.enum && !s.enum.includes(v)) add(s.enum.some((e) => typeof e === typeof v) ? 'enum' : 'type', { known: s.enum, want: words(s) });
    if (typeof v === 'number') {
      if (v < s.minimum || v > s.maximum || v <= s.exclusiveMinimum) add('range', { want: s.maximum == null ? (s.minimum != null ? `${s.minimum} or more` : `more than ${s.exclusiveMinimum}`) : `from ${s.minimum ?? s.exclusiveMinimum} to ${s.maximum}` });
    }
    if (typeof v === 'string' && s.pattern && !new RegExp(s.pattern).test(v)) add('pattern', {});
    if (Array.isArray(v)) {
      if (v.length < s.minItems || v.length > s.maxItems) add('range', { count: v.length, want: s.minItems === s.maxItems ? `exactly ${s.minItems}` : s.maxItems == null ? `at least ${s.minItems}` : `${s.minItems ?? 0} to ${s.maxItems}` });
      v.forEach((x, i) => { const sub = s.prefixItems?.[i] ?? s.items; if (sub) out.push(...check(x, sub, [...path, i])); });
    } else if (v && typeof v === 'object') {
      for (const k of s.required ?? []) if (v[k] === undefined) add('missing', { key: k });
      const cast = names && (s === defs.step || (s.properties == null && path.at(-1) === 'cast' && path.length > 1));
      for (const [k, x] of Object.entries(v)) {
        if (x === undefined) continue;
        if (s.properties && Object.hasOwn(s.properties, k)) { out.push(...check(x, s.properties[k], [...path, k])); continue; }
        if (cast && !names.includes(k)) { add('unknown', { ...unknown(k, s.properties), names }); continue; }
        if (s.additionalProperties === false) { if (!(js && (typeof x === 'function' || k === 'world')) /* world işlev değilse film() ne yazılacağını söyler */) add('unknown', unknown(k, s.properties)); } else if (s.additionalProperties) out.push(...check(x, s.additionalProperties, [...path, k]));
      }
    }
    for (const sub of s.allOf ?? []) if (sub.if) { if (!check(v, sub.if, path).length) out.push(...check(v, sub.then, path)); } else out.push(...check(v, sub, path));
    // "anyOf: [{ required: … }]" koşulu: dallar yalnız eksik alan söylüyorsa hepsi birlikte anlatılır.
    for (const branches of [s.oneOf, s.anyOf]) if (branches) {
      const only = branches.every((b) => b.required && Object.keys(b).length === 1);
      if (!only) out.push(...branchErrors(v, branches, path));
      else if (v && typeof v === 'object' && !branches.some((b) => b.required.every((k) => v[k] !== undefined))) add('missing', { key: branches.map((b) => b.required.join(' and ')) });
    }
    return out;
  }
  return check(value, schema, []);
}

// ───────────────────────── İleti ─────────────────────────
const ONE = { scenes: 'scene', script: 'step', screens: 'screen', features: 'feature', points: 'point', quotes: 'quote', items: 'item', steps: 'step', details: 'detail', rows: 'row', sfx: 'sound', music: 'part', props: 'prop', formats: 'format', accessories: 'accessory' };
const show = (v) => { const s = JSON.stringify(v) ?? String(v); return s.length > 60 ? `${s.slice(0, 57)}…` : s; };
const list = (known, cap) => (known.length > cap ? `${known.slice(0, cap).join(', ')}, … ${known.length - cap} more` : known.join(', '));
const either = (w) => (w.length < 2 ? w[0] : `${w.slice(0, -1).join(', ')} or ${w.at(-1)}`);

/** Yolun okunur adı: ['scenes', 2, 'product'] → "Promo, scene 3, product". Dönen: { at, who }: who, hatanın adımdaki oyuncusu. */
export function placeOf(path, kind, spec = {}) {
  const head = kind === 'promo' ? 'Promo' : 'Screenplay', out = [];
  let p = [...path], who = null, label = head;
  if (kind !== 'promo') {
    if (p[0] === 'scenes' && typeof p[1] === 'number' && p[2] === 'script' && typeof p[3] === 'number') { label += spec.scenes?.length > 1 ? ` (scene ${p[1] + 1})` : ''; p = p.slice(2); } // derleyicinin kendi yazımı (sceneLabel)
    if (p[0] === 'script' && typeof p[1] === 'number') {
      out.push(`step ${p[1] + 1}`); p = p.slice(2);
      if (p.length && spec.cast && Object.hasOwn(spec.cast, p[0])) { who = p[0]; p = p.slice(1); if (typeof p[0] === 'number') p = p.slice(typeof p[1] === 'number' ? 2 : 1); }
    }
    const c = p.indexOf('cast');
    if (c >= 0 && p.length > c + 1) { if (c) out.push(...split(p.slice(0, c))); out.push(`cast member "${p[c + 1]}"`); p = p.slice(c + 2); }
  }
  out.push(...split(p));
  return { at: [label, ...out].join(', '), who };
}
function split(p) {
  const out = [];
  let run = [];
  for (let i = 0; i < p.length; i++) {
    if (typeof p[i + 1] === 'number') { if (run.length) out.push(run.join('.')); run = []; out.push(ONE[p[i]] ? `${ONE[p[i]]} ${p[i + 1] + 1}` : `${p[i]}[${p[i + 1]}]`); i++; } else run.push(p[i]);
  }
  if (run.length) out.push(run.join('.'));
  return out;
}

/** Listede olmayan yer, hayvan ve varlık da istenebilir: tohumdan üretilen karşılığı söylenir. */
const other = (name, value, path) => (name === 'set' || (name === 'preset' && path.at(-2) === 'set') ? `; any other place: { "preset": "world", "seed": ${JSON.stringify(value)} }` : name === 'species' ? `; any other animal: leave "species" out and write "seed": ${JSON.stringify(value)}` : name === 'kind' && path.at(-3) === 'cast' ? `; any other being: "kind": "creature", "seed": ${JSON.stringify(value)}` : '');

/** Kişinin kendisine yazılan ama giysisine ait alanlar: en yakın sözcük (hood → mood) yanlış yere götürüyordu. */
const WORN = { hood: '"coat": { "style": "parka", "hood": true } or "top": { "style": "hoodie", "hood": true }', badge: '"top": { "style": "uniform", "badge": false }', sleeves: '"top": { "style": "shirt", "sleeves": "short" }' };

/** Bir sorunun tek satırlık iletisi. */
export function explain(e, kind, spec) {
  const page = kind === 'promo' ? 'docs/promo.md' : 'docs/screenplay.md', last = e.path.at(-1), inside = typeof last === 'number';
  const hint = (word, known) => { const n = nearest(word, known); return n.length ? `did you mean "${n[0]}"? ` : ''; };
  if (e.code === 'unknown') {
    const { at, who } = placeOf(e.path, kind, spec);
    if (e.names) {
      const h = hint(e.key, [...e.names, ...e.allowed]);
      const home = h || !e.home || e.home.where === 'a step' ? '' : `"${e.home.field}" belongs in ${e.home.where}${e.home.where === 'a set' ? `: "set": { "preset": …, "${e.home.field}": … }` : ''}; `;
      return e.allowed.length ? `${at}: "${e.key}" is neither a step option nor a cast member (${h || home}cast: ${e.names.join(', ')}; options: ${e.allowed.join(', ')})` : `${at}: "${e.key}" is not in the cast (${h}cast: ${e.names.join(', ')})`;
    }
    if (kind !== 'promo' && !e.path.length && /^(duration|length|for)$/.test(e.key)) return `${at}: unknown field "${e.key}" (a film is as long as its steps: leave it out, and write "for": seconds on a step that should last longer)`;
    const deep = kind !== 'promo' && e.path[0] === 'cast' && e.path.length === 2 ? WORN[e.key] : null; if (deep) return `${at}${who ? `, ${who}` : ''}: unknown field "${e.key}" (it belongs to a garment: ${deep}, see docs/screenplay.md → People)`;
    const h = hint(e.key, e.allowed) || (e.home ? `"${e.home.field}" belongs in ${e.home.where}; ` : '');
    return `${at}${who ? `, ${who}` : ''}: unknown field "${e.key}" (${h}allowed: ${list(e.allowed, h ? 16 : 99)}${h && e.allowed.length > 16 ? `, see ${page}` : ''})`;
  }
  if (e.code === 'missing') { const { at, who } = placeOf(e.path, kind, spec); return `${at}${who ? `, ${who}` : ''}: ${[].concat(e.key).map((k) => `"${k}"`).join(' or ')} is missing`; }
  // Değer hataları: yer, alanın sahibidir; alanın adı iletide geçer.
  const own = placeOf(e.path, kind, spec), action = own.who && (e.path.at(-1) === own.who || (inside && last === 0));
  if (action) return e.code === 'enum' ? `${own.at}: unknown action "${e.value}" for ${own.who} (${hint(e.value, e.known)}known: ${e.known.join(', ')})` : `${own.at}: ${own.who} needs an action such as "wave" or ["say", "Hi"]${e.code === 'range' ? ` with its argument, got ${show(e.value)}` : `, got ${show(e.value)}`}`;
  const { at, who } = inside || !e.path.length ? own : placeOf(e.path.slice(0, -1), kind, spec), name = inside ? null : last, pre = `${at}${who ? `, ${who}` : ''}: `;
  if (e.code === 'enum') return `${pre}unknown ${name ?? 'value'} ${show(e.value)} (${typeof e.value === 'string' ? hint(e.value, e.known) : ''}known: ${e.known.map(String).join(', ')}${kind === 'promo' || typeof e.value !== 'string' ? '' : other(name, e.value, e.path)})`;
  const what = name ? `"${name}"` : 'this';
  if (e.code === 'type') return `${pre}${what} must be ${either(e.want)}, got ${show(e.value)}`;
  if (e.code === 'range') return e.count != null ? `${pre}${what} takes ${e.want} entries, got ${e.count}` : `${pre}${what} must be ${e.want}, got ${show(e.value)}`;
  return `${pre}${what} cannot be ${show(e.value)}; see ${page}`;
}

/** Derleyicinin kendi iletisine en yakın adı ekler: `unknown shot "wdie" (known: wide, …)` → `(did you mean "wide"? known: …)`. */
export function suggestIn(message) {
  return message.replace(/(unknown [^"\n]*"([^"]+)"[^(\n]*)\((known|available): ([^)\n]*)/i, (all, head, word, label, known) => { const n = /did you mean/.test(all) ? [] : nearest(word.split(':')[0], known.split(/, |; /)); return n.length ? `${head}(did you mean "${n[0]}"? ${label}: ${known}` : all; });
}

/** Reklam mı, senaryo mu? (Kayıtla ve sınamalarla ortak ayrım.) */
export const isPromo = (spec) => !!(spec?.template || spec?.scenes?.[0]?.type);
const MOST = 16; // bir kerede gösterilen yanlış sayısı
/** Bütün sorunlar, her biri kendi satırında (bilinmeyen alanlar başta). lead: derleyicinin kendi iletisi; aynı yanlışı anlatan şema iletisi yinelenmez. */
function explainAll(found, kind, spec, lead = null, { all = false } = {}) {
  const leads = lead == null ? [] : [].concat(lead), lines = [...leads], same = (line) => leads.some((l) => line.split(': ')[0] === l.split(': ')[0]);
  for (const e of [...found].sort((p, q) => (q.code === 'unknown') - (p.code === 'unknown'))) {
    const line = explain(e, kind, spec);
    if (lines.includes(line) || same(line) || (typeof e.value === 'string' && leads.some((l) => l.includes(JSON.stringify(e.value))))) continue;
    lines.push(line);
  }
  if (all && kind !== 'promo') for (const line of strangers(spec)) if (!lines.includes(line) && !same(line)) lines.push(line);
  const told = new Set(); // aynı uzun liste ikinci kez yazılmaz
  for (const [i, line] of lines.entries()) lines[i] = line.replace(/(?<=\()((?:did you mean "[^"]*"\? )?)((?:known|cast): [^()\n;]{90,})/, (all, h, known) => (told.has(known) ? `${h}${known.slice(0, known.indexOf(':'))}: the same as above` : (told.add(known), all)));
  return lines.length > MOST ? [...lines.slice(0, MOST), `… and ${lines.length - MOST} more`].join('\n  ') : lines.join('\n  ');
}
const namesOf = (spec) => (spec && typeof spec.cast === 'object' && spec.cast ? Object.keys(spec.cast) : null);

const COMMON = ['brand', 'product', 'music', 'stage', 'shapeStyle'];
/** Bilinmeyen alan varsa hata fırlatır. film() ve promo() bununla başlar: JavaScript'ten yazılmış filmdeki yazım yanlışı da yakalanır.
 * own: şablon kullanıcınındır (TEMPLATES['…'] = …) ve içerik alanlarını kendi seçer; yalnız her reklamda ortak olan alanların içi denetlenir. */
export function checkFields(spec, schema, kind, { own = false, ...opt } = {}) {
  if (own && spec) spec = Object.fromEntries(COMMON.filter((k) => spec[k] !== undefined).map((k) => [k, spec[k]]));
  const e = validate(spec, schema, { names: kind === 'promo' ? null : namesOf(spec), ...opt }).filter((x) => x.code === 'unknown');
  if (e.length) throw new Error(explainAll(e, kind, spec));
}

const WHO = { look: ['look at', '"camera" or a point [x, z]'], point: ['point at', '"camera" or a point [x, z]'], hug: ['hug'], follow: ['follow', null, 'who'], pat: ['pat', null, 'who'], hold: ['hold'], carry: ['carry'], drop: ['drop'], pick: ['pick up', null, 'prop'], take: ['take', null, 'prop'], put: ['put down', null, 'prop'], give: ['give', null, 'prop', 'to'], throw: ['throw', null, 'prop', 'to'], eat: ['eat', null, 'prop'] };
/**
 * Kadroda olmayan adlar: derleyici ilkinde durur, burada hepsi sayılır (yalnız film zaten derlenmiyorsa sorulur, yani geçerli bir filmi etkilemez).
 * Döner: ileti satırları.
 */
export function strangers(spec) {
  const cast = namesOf(spec), out = []; if (!cast) return out;
  const parts = Array.isArray(spec.scenes) ? spec.scenes.map((s, i) => [s?.script, spec.scenes.length > 1 ? ` (scene ${i + 1})` : '']) : [[spec.script, '']];
  const miss = (n) => typeof n === 'string' && n !== 'camera' && !cast.includes(n), near = (n) => { const k = nearest(n, cast)[0]; return k ? `did you mean "${k}"? ` : ''; };
  for (const [script, label] of parts) if (Array.isArray(script)) script.forEach((step, i) => {
    const say = (text) => out.push(`Screenplay${label}, step ${i + 1}: ${text}`);
    for (const who of cast) for (const a of Array.isArray(step?.[who]?.[0]) ? step[who] : [step?.[who]]) {
      if (!Array.isArray(a) || !Object.hasOwn(WHO, a[0])) continue;
      const [verb, also, ...keys] = WHO[a[0]], named = typeof a[1] === 'string' ? [a[1]] : a[1] && typeof a[1] === 'object' && !Array.isArray(a[1]) ? keys.map((k) => a[1][k]) : [];
      for (const n of named) if (miss(n)) say(`${who} cannot ${verb} "${n}": it is not in the cast (${near(n)}cast: ${cast.join(', ')}${also ? `; or ${also}` : ''})`);
    }
    const shot = typeof step?.shot === 'string' && step.shot.includes(':') ? step.shot.slice(step.shot.indexOf(':') + 1).split(',').map((n) => n.trim()) : [].concat(step?.shot?.on ?? []);
    for (const n of shot) if (miss(n)) say(`the shot names "${n}", which is not in the cast (${near(n)}cast: ${cast.join(', ')})`);
  });
  return out;
}

/**
 * Bir film dosyasını denetleyip derler. Sıra: bilinmeyen alanlar → derleyici (iletileri adımı ve bağlamı bilir) → şemanın geri kalanı.
 * Derleyici, beklemediği bir türe takılıp anlamsız bir hatayla düşerse (TypeError) şemanın iletisi gösterilir.
 */
export function compileChecked(spec, schema, kind, compile) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error(`a film is one JSON object { … }, got ${Array.isArray(spec) ? 'a list' : show(spec)}`);
  const found = validate(spec, schema, { names: kind === 'promo' ? null : namesOf(spec) });
  if (found.some((x) => x.code === 'unknown')) throw new Error(explainAll(found, kind, spec, null, { all: true }));
  let out;
  try { out = compile(); } catch (e) {
    if (e.constructor !== Error && found.length) throw new Error(explainAll(found, kind, spec, null, { all: true }));
    throw e.constructor === Error ? new Error(explainAll(found, kind, spec, (e.lines ?? [e.message]).map(suggestIn), { all: true })) : e;
  }
  if (found.length) throw new Error(explainAll(found, kind, spec, null, { all: true }));
  return out;
}
