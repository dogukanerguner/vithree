// Kısa yazımlar: ilk kez film yazan birinin (ya da bir dil modelinin) alışkanlıkla yazdığı, anlamı tek olan biçimler şemanın biçimine çevrilir:
//   "mia": "Hello there!"  →  "mia": ["say", "Hello there!"]        "kind": "bear"  →  "kind": "animal", "species": "bear"
// Yalnız şemanın reddettiği yerlere dokunulur: geçerli bir film olduğu gibi (aynı nesne) geri döner. Her çeviri bir not bırakır
// (`vithree info` gösterir, `--fix` dosyaya yazar). Anlamı tek olmayan yazıma dokunulmaz; onu validate.js açıklar.
// Saf işlev: tarayıcıda (registry.js) ve Node'da (sınamalar, info --fix) aynı çalışır.
import { placeOf, validate } from './validate.js';

// ───────────────────────── Sözlük ─────────────────────────
/** Alan adları. Yalnız hedef alan orada tanınıyorsa ve yazılmamışsa çevrilir. */
const KEYS = {
  duration: 'for', seconds: 'for', length: 'for', position: 'at', pos: 'at', gender: 'sex', colour: 'color', name: 'label', characters: 'cast', actors: 'cast', steps: 'script',
  camera: 'shot', transition: 'via', sound: 'sfx', wait: 'gap', pause: 'gap', narrator: 'narrate', narration: 'narrate', subheadline: 'tagline', subtitle: 'tagline', title: 'headline', prop: 'who', soundtrack: 'music',
};
const person = (sex, age) => ({ kind: 'person', ...(sex && { sex }), ...(age && { age }) }), animal = (species) => ({ kind: 'animal', species }), young = (kind) => ({ kind, age: 'child' });
/** "kind" yerine yazılan canlı ve eşya adları. Çocuk: gerçekçi sette insan, çizgi film setinde "kid" (bkz. kindOf). */
const KINDS = {
  woman: person('female'), man: person('male'), lady: person('female'), mother: person('female'), mom: person('female'), father: person('male'), dad: person('male'), human: person(), adult: person(), grandma: person('female', 'elder'), grandmother: person('female', 'elder'), grandpa: person('male', 'elder'), grandfather: person('male', 'elder'), teenager: person(null, 'teen'), toddler: person(null, 'toddler'), baby: person(null, 'toddler'),
  fox: animal('fox'), bunny: animal('bunny'), rabbit: animal('bunny'), pig: animal('pig'), sheep: animal('sheep'), lamb: animal('sheep'), bear: animal('bear'), cow: animal('cow'), mouse: animal('mouse'), deer: animal('deer'),
  puppy: young('dog'), kitten: young('cat'), owl: { kind: 'bird' }, duck: { kind: 'bird' }, parrot: { kind: 'bird' }, chicken: { kind: 'bird' }, penguin: { kind: 'bird' }, monster: { kind: 'creature' }, alien: { kind: 'creature' }, android: { kind: 'robot' },
  present: { kind: 'gift' }, mug: { kind: 'cup' }, parasol: { kind: 'umbrella' }, smartphone: { kind: 'phone' },
};
const CHILD = { child: null, boy: 'male', girl: 'female' }, BREED_OF = { retriever: 'dog', shepherd: 'dog', beagle: 'dog', husky: 'dog', corgi: 'dog', dalmatian: 'dog', tabby: 'cat', siamese: 'cat', calico: 'cat', persian: 'cat' };
/** Eylem adları. */
const ACTS = { speak: 'say', talk: 'say', tell: 'say', shout: 'say', go: 'walk', move: 'walk', pet: 'pat', stroke: 'pat', embrace: 'hug', toss: 'throw', grab: 'pick', pickup: 'pick', applaud: 'clap', celebrate: 'cheer', greet: 'wave' };
const MOODS = { smile: 'happy', frown: 'sad', cry: 'sad' }, SING = ['emote', '♪'];
/** Alan → yazılan sözcük → bilinen değer. */
const WORDS = {
  music: { happy: 'playful', fun: 'playful', cheerful: 'playful', calm: 'gentle', soft: 'gentle', relaxing: 'gentle', peaceful: 'gentle', romantic: 'gentle', energetic: 'upbeat', pop: 'upbeat', scary: 'tense', suspense: 'tense', epic: 'cinematic', dramatic: 'cinematic', 'lo-fi': 'lofi', none: false, off: false },
  set: { park: 'meadow', garden: 'meadow', field: 'meadow', grass: 'meadow', woods: 'forest', jungle: 'forest', town: 'street', city: 'street', sea: 'beach', seaside: 'beach', house: 'home' },
  sex: { woman: 'female', girl: 'female', f: 'female', man: 'male', boy: 'male', m: 'male' }, species: { rabbit: 'bunny', lamb: 'sheep' },
  shot: { closeup: 'close', 'close-up': 'close', 'extreme close-up': 'close', establishing: 'wide', long: 'wide', 'two-shot': 'two', 'over-the-shoulder': 'over', tracking: 'track' },
  format: { vertical: 'reel', tiktok: 'reel', shorts: 'reel', landscape: 'wide', horizontal: 'wide', '16:9': 'wide', '9:16': 'reel', '1:1': 'square', '4:5': 'portrait' }, formats: null,
  sfx: { confetti: 'sparkle', magic: 'sparkle', boom: 'impact', bang: 'impact', explosion: 'impact', applause: 'clap' },
  kind: { mug: 'coffee', cup: 'coffee', smartphone: 'phone', app: 'phone', website: 'browser', package: 'box' }, // reklamın ürünü
  template: { 'product-ad': 'product-launch', product: 'product-launch', ad: 'product-launch', 'app-ad': 'app-promo', app: 'app-promo', discount: 'sale', review: 'testimonial' },
};
WORDS.formats = WORDS.format;
/** Görüntü boyunun başka adları (vithree new --format vertical). */
export const FORMAT_WORDS = WORDS.format;
const HAIR = { red: '#a5482a', ginger: '#b5562c', blonde: '#d9b56c', blond: '#d9b56c', brown: '#5b3a24', black: '#1f1a18', grey: '#9a9a9a', gray: '#9a9a9a', white: '#ece8e0' };
/** Nesne beklenen yerde düz yazı: hangi alanı doldurur? */
const TEXT_IN = { features: 'title', points: 'title', cta: 'title', quotes: 'quote', product: 'kind', cast: 'kind' };
const REAL = ['forest', 'lake', 'home', 'street'], SPEAKER = ['speaker', 'character', 'actor', 'who'], LINE = ['line', 'text', 'say', 'dialogue', 'dialog', 'speech'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), isPoint = (v) => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every((n) => typeof n === 'number');
const flat = (v) => String(v).trim().toLowerCase().replace(/[\s_]+/g, '-'), own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
const at = (root, path) => path.reduce((o, k) => o?.[k], root);
const put = (root, path, v) => { at(root, path.slice(0, -1))[path.at(-1)] = v; };
/** Nesnenin bir anahtarını, sırasını bozmadan yenileriyle değiştirir. */
const swap = (o, key, more) => { const all = Object.entries(o); for (const k of Object.keys(o)) delete o[k]; for (const [k, v] of all) if (k === key) Object.assign(o, more); else o[k] = v; };
/** Söylenecek bir cümle mi? Boşluğu ve büyük harfi olan ya da noktalamayla biten yazı ("wave hand" değildir, o yanlış bir eylemdir). */
const isLine = (s) => typeof s === 'string' && (/[.!?…。！？]["'”’)]*$/u.test(s.trim()) || (/\s/.test(s.trim()) && /^["'“¿¡(]*(\p{Lu}|\p{Lo})/u.test(s.trim())));
const brief = (v) => { const s = JSON.stringify(v); return s.length > 90 ? `${s.slice(0, 87)}…` : s; };

/**
 * Filmi şemanın biçimine getirir. Döner: { spec, notes }: çevrilen bir şey yoksa spec gelen nesnenin kendisidir.
 * templates, brands: bilinen şablonların ve marka kitlerinin adları (reklam); verilirse o iki alanın yazımı da bakılır.
 * notes: "step 3, mia: "Hello!" → ["say", "Hello!"]" gibi satırlar.
 */
export function plain(given, schema, kind, { templates = null, brands = null } = {}) {
  const notes = [];
  if (!isObj(given)) return { spec: given, notes };
  const defs = schema.$defs ?? {}, film = kind !== 'promo', top = schema.properties;
  let spec = given;
  const names = () => (film && isObj(spec.cast) ? Object.keys(spec.cast) : null);
  const verbs = film ? defs.action.oneOf[1].prefixItems[0].enum : [], alone = film ? defs.action.oneOf[0].enum : [], moods = film ? defs.action.oneOf[1].allOf.find((r) => r.if.prefixItems[0].const === 'mood').then.prefixItems[1].anyOf[0].enum : [];
  const rooms = film ? defs.set.oneOf[1].properties.room.enum : [], species = film ? defs.member.properties.species.enum : [];
  const note = (path, was, now) => { const p = placeOf(path, kind, spec), place = `${p.at.replace(/^(Screenplay|Promo)(?=[, ])?,? ?/, '')}${p.who ? `, ${p.who}` : ''}`; const line = `${place ? `${place}: ` : ''}${was} → ${now}`; if (!notes.includes(line)) notes.push(line); };
  const realistic = (path) => { const s = (path[0] === 'scenes' ? spec.scenes[path[1]]?.set : null) ?? spec.set ?? spec.scenes?.[0]?.set, p = flat(isObj(s) ? s.preset : s ?? ''); return REAL.includes(own(WORDS.set, p) ?? p) || rooms.includes(p); };

  /** "kind" yerine yazılan söz → alanlar; yoksa null. */
  const kindOf = (word, path) => {
    const w = flat(word), known = defs.member.properties.kind.enum, last = w.split('-').at(-1);
    if (known.includes(w)) return { kind: w };
    for (const k of [w, last]) { // "golden retriever", "little girl", "birthday cake": son sözcük adı söyler
      if (own(CHILD, k) !== undefined) return realistic(path) ? person(CHILD[k], 'child') : { kind: 'kid' };
      if (own(KINDS, k)) return KINDS[k];
      if (own(BREED_OF, k)) return { kind: BREED_OF[k], breed: k };
    }
    return known.includes(last) ? { kind: last } : null;
  };
  /** Eylemin argümanının şeması: nesne dalının alanları ve zorunluları. */
  const argOf = (type) => {
    const rule = defs.action.oneOf[1].allOf.find((r) => r.then.prefixItems && (r.if.prefixItems[0].const === type || r.if.prefixItems[0].enum?.includes(type)));
    let s = rule?.then.prefixItems[1]; if (s?.$ref) s = defs[s.$ref.split('/').pop()];
    const branches = (s?.oneOf ?? s?.anyOf ?? [s]).map((b) => (b?.$ref ? defs[b.$ref.split('/').pop()] : b));
    return { object: branches.find((b) => b?.properties), number: branches.some((b) => ['number', 'integer'].includes(b?.type)) };
  };
  /** Oyuncunun o adımdan önceki yeri: yazılmış son "to", yoksa "at"; yazılmamışsa film.js'in verdiği sıra (1.5 aralıkla). */
  const whereIs = (who, script, upTo, path) => {
    for (let i = upTo - 1; i >= 0; i--) { const a = script[i]?.[who]; if (Array.isArray(a) && (a[0] === 'walk' || a[0] === 'run')) return isPoint(a[1]?.to) ? a[1].to : null; }
    const c = { ...spec.cast[who], ...(path[0] === 'scenes' ? spec.scenes[path[1]]?.cast?.[who] : null) }, all = names();
    return isPoint(c.at) ? c.at : [all.indexOf(who) * 1.5 - (all.length - 1) * 0.75, 0];
  };
  const isProp = (n) => ['ball', 'gift', 'balloon', 'umbrella', 'sign', 'apple', 'carrot', 'bone', 'fish', 'cake', 'cup', 'book', 'phone', 'plate', 'tray', 'letter', 'key', 'flower', 'bouquet', 'bag', 'lantern', 'toy', 'bowl', 'shape'].includes(spec.cast[n]?.kind);
  const fixArg = (type, arg, who, path) => {
    const { object, number } = argOf(type), props = object?.properties ?? {};
    if (type === 'walk' || type === 'run') {
      if (isPoint(arg)) return { to: [arg[0], arg.at(-1)] };
      if (isObj(arg) && isPoint(arg.to) && arg.to.length === 3) return { ...arg, to: [arg.to[0], arg.to[2]] };
      const goal = typeof arg === 'string' ? arg : arg?.to, script = at(spec, path.slice(0, -2)), i = path.at(-2);
      if (typeof goal === 'string' && goal !== who && names().includes(goal)) { // birine doğru: yanına kadar
        const to = whereIs(goal, script, i, path), from = whereIs(who, script, i, path);
        if (to && from) { const near = isProp(goal) ? 0.6 : 1.5, side = Math.sign(from[0] - to[0]) || 1; return { ...(isObj(arg) ? arg : null), to: [Math.round((to[0] + side * near) * 100) / 100, to[1]], then: arg?.then ?? goal }; }
      }
      return arg;
    }
    if (typeof arg === 'number' && props.for && !number) return { for: arg };
    if ((type === 'give' || type === 'throw') && typeof arg === 'string' && isProp(arg)) { const others = names().filter((n) => n !== who && !isProp(n)); if (others.length === 1) return { prop: arg, to: others[0] }; }
    return arg;
  };
  /** Bir adımda bir oyuncuya yazılan değer → şemanın eylemi. Anlaşılmazsa undefined. */
  const fixAction = (v, who, path, list = false) => {
    if (typeof v === 'string') {
      const w = flat(v), a = own(ACTS, w) ?? w;
      if (alone.includes(a)) return a;
      if (w === 'sing') return [...SING];
      if (moods.includes(w) || own(MOODS, w)) return ['mood', own(MOODS, w) ?? w];
      return isLine(v) && !list ? ['say', v] : undefined;
    }
    if (isObj(v)) { // { "say": "Hi" } · { "action": "walk", "to": [1, 0] }
      const named = ['action', 'do', 'type'].find((k) => typeof v[k] === 'string');
      if (named) {
        const { [named]: verb, ...rest } = v, a = own(ACTS, flat(verb)) ?? flat(verb), text = LINE.find((k) => typeof rest[k] === 'string');
        if (!verbs.includes(a)) return undefined;
        if (a === 'say' || a === 'whisper') { if (!text) return undefined; const { [text]: line, ...more } = rest; return [a, Object.keys(more).length ? { text: line, ...more } : line]; }
        return Object.keys(rest).length ? [a, fixArg(a, rest, who, path)] : a;
      }
      const all = Object.entries(v).map(([k, x]) => { const a = own(ACTS, flat(k)) ?? flat(k); return !verbs.includes(a) ? undefined : x === true || (isObj(x) && !Object.keys(x).length) ? a : [a, fixArg(a, x, who, path)]; });
      if (!all.length || all.includes(undefined)) return undefined;
      return all.length === 1 ? all[0] : all.sort((a, b) => ([b[0], b].includes('mood') ? 1 : 0) - ([a[0], a].includes('mood') ? 1 : 0));
    }
    if (!Array.isArray(v) || !v.length) return undefined;
    if (v.every((x) => Array.isArray(x) || (isObj(x) && v.length > 1))) { const all = v.map((x) => fixAction(x, who, path, true) ?? x); return all; }
    if (typeof v[0] !== 'string') return undefined;
    const w = flat(v[0]), a = own(ACTS, w) ?? w;
    if (v.length === 1) return fixAction(v[0], who, path, list);
    if (!verbs.includes(a)) return undefined;
    if ((a === 'walk' || a === 'run') && v.length > 2 && isPoint(v.slice(1))) return [a, { to: [v[1], v.at(-1)] }];
    if (v.length !== 2) return undefined;
    return [a, fixArg(a, v[1], who, path)];
  };

  /** Bir adımdaki tanınmayan anahtar. */
  const fixStepKey = (step, key, value, path) => {
    const cast = names(), acting = Object.keys(step).filter((k) => cast.includes(k)), hit = cast.find((n) => flat(n) === flat(key));
    if (hit && step[hit] === undefined) { swap(step, key, { [hit]: value }); note(path, `"${key}"`, `"${hit}"`); return true; }
    if (SPEAKER.includes(key) && typeof value === 'string') { // { "speaker": "mia", "line": "Hi" }
      const who = cast.find((n) => flat(n) === flat(value)), said = LINE.find((k) => typeof step[k] === 'string'), act = typeof step.action === 'string' ? own(ACTS, flat(step.action)) ?? flat(step.action) : null;
      if (!who || step[who] !== undefined || (!said && !alone.includes(act))) return false;
      const was = `{ "${key}": … }`, now = said ? ['say', step[said]] : act;
      delete step[said ?? 'action']; if (said && act === 'say') delete step.action;
      swap(step, key, { [who]: now }); note(path, was, `"${who}": ${brief(now)}`); return true;
    }
    if (key === 'mood' && moods.includes(value) && acting.length === 1) {
      const who = acting[0], a = step[who], done = [['mood', value], ...(Array.isArray(a) && Array.isArray(a[0]) ? a : [fixAction(a, who, [...path, who]) ?? a])];
      delete step.mood; step[who] = done; note(path, `"mood": "${value}"`, `"${who}": ${brief(done)}`); return true;
    }
    return false;
  };
  const fixKey = (e) => {
    const o = at(spec, e.path), value = o[e.key], to = own(KEYS, e.key);
    if (to && e.allowed.includes(to) && o[to] === undefined && !(to === 'who' && e.path.length < 2)) { swap(o, e.key, { [to]: value }); note(e.path, `"${e.key}"`, `"${to}"`); return true; }
    if (e.names) return fixStepKey(o, e.key, value, e.path);
    if (film && !e.path.length) {
      if (e.key === 'title' && typeof value === 'string') { // filmin adı: ilk adımın başlığıdır
        const first = (spec.script ?? spec.scenes?.[0]?.script)?.[0]; if (!isObj(first)) return false;
        const shown = first.title != null || first.card != null; delete spec.title; if (!shown) first.title = value;
        note([], `"title" of the film`, shown ? 'left out: the first step has its own' : '"title" of step 1'); return true;
      }
      if (e.key === 'format' && !spec.formats) { swap(spec, 'format', { formats: [].concat(value) }); note([], '"format"', `"formats": ${brief(spec.formats)}`); return true; }
      if (e.key === 'props' && isObj(value) && isObj(spec.cast) && Object.values(value).every(isObj) && !Object.keys(value).some((k) => spec.cast[k])) { delete spec.props; Object.assign(spec.cast, value); note([], '"props" of the film', 'members of "cast"'); return true; }
      if (['weather', 'time', 'season', 'room'].includes(e.key) && !spec.scenes && spec.set !== undefined) { // setin alanı filmin başına yazılmış
        const set = isObj(spec.set) ? spec.set : { preset: spec.set }; if (set[e.key] !== undefined) return false;
        delete spec[e.key]; spec.set = { ...set, [e.key]: value }; note([], `"${e.key}" of the film`, `"set": ${brief(spec.set)}`); return true;
      }
    }
    if (!film && e.key === 'color' && e.path.join() === 'brand' && typeof value === 'string' && !o.colors) { swap(o, 'color', { colors: { bg: value } }); note(e.path, '"color"', '"colors": { "bg": … }'); return true; }
    return false;
  };
  const fixValue = (e) => {
    const v = e.value, key = e.path.findLast((k) => typeof k === 'string'), parent = at(spec, e.path.slice(0, -1)), whole = e.path.length ? at(spec, e.path) : undefined;
    const set = (now) => { put(spec, e.path, now); note(e.path.slice(0, -1), `"${key}": ${brief(v)}`, brief(now)); return true; };
    if (!e.path.length || whole !== v) return false;
    const member = film && e.path.at(-2) !== undefined && e.path.at(-3) === 'cast' ? parent : null;
    if (member && key === 'kind' && typeof v === 'string') { const k = kindOf(v, e.path); if (!k) return false; const more = Object.fromEntries(Object.entries(k).filter(([f]) => f === 'kind' || member[f] === undefined)); swap(member, 'kind', more); note(e.path.slice(0, -1), `"kind": "${v}"`, brief(more).slice(1, -1)); return true; }
    if (member && key === 'age' && typeof v === 'number') return set(v < 4 ? 'toddler' : v < 13 ? 'child' : v < 18 ? 'teen' : v < 65 ? 'adult' : 'elder');
    if (member && key === 'hair' && typeof v === 'string') { // "red", "long blonde": biçim ve renk
      const w = v.toLowerCase().split(/[\s,]+/), tone = w.map((x) => own(HAIR, x)).find(Boolean), style = w.find((x) => defs.member.properties.hair.anyOf[1].enum.includes(x));
      if (!tone) return false;
      if (member.kind === 'person' || realistic(e.path)) return set({ ...(style && { style }), color: tone });
      delete member.hair; if (style) member.hair = style; member.hairColor ??= tone; note(e.path.slice(0, -1), `"hair": "${v}"`, `"hairColor": "${tone}"`); return true;
    }
    if (member && key === 'species' && typeof v === 'string' && !own(WORDS.species, flat(v))) { const k = own(KINDS, flat(v)); if (k?.kind !== 'bird') return false; delete member.species; member.kind = 'bird'; note(e.path.slice(0, -1), `"species": "${v}"`, '"kind": "bird"'); return true; }
    if (film && typeof v === 'string' && (key === 'set' || (key === 'preset' && e.path.at(-2) === 'set'))) { // oda adı set yerine: "cafe"
      const w = flat(v).replace(/-room$/, ''), room = rooms.includes(w) ? w : w === 'school' ? 'classroom' : null;
      if (room) { if (key === 'set') return set({ preset: 'home', room }); swap(parent, 'preset', { preset: 'home', room: parent.room ?? room }); note(e.path.slice(0, -2), `"preset": "${v}"`, `"preset": "home", "room": "${parent.room}"`); return true; }
    }
    if (typeof v === 'string' && e.code === 'pattern' && key === 'shot') return fixShot(e, v, parent, set);
    if (typeof v === 'string' && (e.code === 'enum' || e.code === 'pattern')) {
      const w = flat(v), table = key === 'preset' ? WORDS.set : key === 'style' ? WORDS.music : key === 'kind' && e.path.at(-2) !== 'product' ? null : own(WORDS, key), word = own(table, w);
      if (word !== undefined) return set(word);
      const known = (e.known ?? []).filter((k) => typeof k === 'string'), same = known.find((k) => flat(k) === w), inside = known.filter((k) => `-${w}-`.includes(`-${flat(k)}-`));
      if (same) return set(same);
      if (inside.length === 1 && ['breed', 'kind', 'species', 'hat', 'template', 'music'].includes(key)) return set(inside[0]); // "golden retriever" → retriever
      return false;
    }
    if (e.code !== 'type') return false;
    const wants = (t) => e.want.some((w) => w.startsWith(t));
    if (film && key === 'cast' && e.path.length === 1 && Array.isArray(v)) { // kadro liste olarak: [{ "name": "mia", … }]
      const ids = v.map((m) => (isObj(m) ? m.id ?? m.name : null)); if (!v.length || ids.some((n) => typeof n !== 'string' || !n) || new Set(ids).size < ids.length) return false;
      spec.cast = Object.fromEntries(v.map(({ id, name, ...m }) => [id ?? name, m])); note([], '"cast": [ … ]', `"cast": { ${ids.map((n) => `"${n}": { … }`).join(', ')} }`); return true;
    }
    const num = typeof v === 'string' ? /^\s*(-?\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)?\s*$/i.exec(v) : null;
    if (num && (wants('a number') || wants('a whole number'))) return set(Number(num[1]));
    const field = own(TEXT_IN, film && e.path.at(-2) === 'cast' ? 'cast' : key);
    if (typeof v === 'string' && field && wants('an object')) return set({ [field]: v });
    if (wants('a list') && e.want.length === 1 && !Array.isArray(v) && v !== null) return set([v]);
    return false;
  };
  /** "closeup", "close-up:mia", "medium shot": kadraj sözcükleri; kimin olduğu yazılmamışsa adımda konuşan ya da oynayan. */
  const fixShot = (e, v, step, set) => {
    const [head, who] = v.split(':').map((x) => x.trim()), w = flat(head).replace(/-shot$/, ''), type = own(WORDS.shot, w) ?? own(WORDS.shot, flat(head)) ?? w;
    if (!defs.shot.oneOf[1].properties.type.enum.includes(type)) return false;
    const acting = names()?.filter((n) => step[n] !== undefined) ?? [], one = who ?? (['close', 'medium', 'full'].includes(type) && acting.length === 1 ? acting[0] : null), now = one ? `${type}:${one}` : type;
    return now !== v && set(now);
  };

  if (!film) { // bu iki alanı şema serbest bırakır: şablon JavaScript'ten eklenebilir, marka bir dosya adı olabilir
    const word = typeof given.template === 'string' ? own(WORDS.template, flat(given.template)) : undefined, kit = given.brand;
    if (templates && word && !templates.includes(given.template)) { spec = structuredClone(spec); spec.template = word; note([], `"template": ${brief(given.template)}`, brief(word)); }
    if (brands && typeof kit === 'string' && !brands.includes(kit.replace(/\.json$/, '')) && /\s|\p{Lu}/u.test(kit)) { if (spec === given) spec = structuredClone(spec); spec.brand = { name: kit }; note([], `"brand": ${brief(kit)}`, brief(spec.brand)); }
  }
  for (let round = 0; round < 8; round++) {
    const errors = validate(spec, schema, { names: names() });
    if (!errors.length) break;
    if (spec === given) spec = structuredClone(given);
    let changed = false; const acted = new Set();
    for (const e of errors) {
      const all = names(), i = film ? e.path.findIndex((k, n) => e.path[n - 2] === 'script' && typeof e.path[n - 1] === 'number' && all?.includes(k)) : -1;
      if (e.code === 'unknown') { if (at(spec, e.path)?.[e.key] !== undefined && fixKey(e)) changed = true; continue; }
      if (i < 0) { if (fixValue(e)) { changed = true; if (e.path.at(-1) === 'cast') break; } continue; } // kadro değişti: adımlar yeniden denetlenir
      const path = e.path.slice(0, i + 1), id = path.join('/'), was = at(spec, path); if (acted.has(id)) continue; acted.add(id);
      const now = fixAction(was, path.at(-1), path);
      if (now !== undefined && JSON.stringify(now) !== JSON.stringify(was)) { note(path, brief(was), brief(now)); put(spec, path, now); changed = true; } else if (fixValue(e)) changed = true;
    }
    if (!changed) break;
  }
  return notes.length ? { spec, notes } : { spec: given, notes };
}

/** Sıra dışı ama yanlış olmayan: şablonun hiç okumadığı içerik alanı (fiyat yazılmış, şablonda fiyat sahnesi yok). templates: TEMPLATES. Döner: [satır]. */
export function unusedFields(spec, templates) {
  const make = spec?.scenes ? null : templates[spec?.template];
  if (!make) return [];
  const reads = (f) => new Set([...Function.prototype.toString.call(f).matchAll(/\bs\.(\w+)/g)].map((m) => m[1])), mine = reads(make), all = new Map();
  if (!mine.size) return [];
  for (const [name, f] of Object.entries(templates)) for (const k of reads(f)) all.set(k, [...(all.get(k) ?? []), name]);
  return Object.keys(spec).filter((k) => all.has(k) && !mine.has(k) && !['brand', 'product', 'music', 'for'].includes(k)).map((k) => `"${k}" is not shown by the template "${spec.template}" (${all.get(k).slice(0, 4).join(', ')} ${all.get(k).length > 1 ? 'show' : 'shows'} it; or write your own "scenes")`);
}

/**
 * Yeri yazılmamış dört ayaklılar: film.js herkesi 1.5 aralıkla dizer; bu, iki kişi için iyidir ama burunları birbirine değen hayvanlar için dardır.
 * Yerleşim değiştirilmez (var olan filmler aynı kalır), yazılacak yer söylenir. Döner: [satır].
 */
export function crowded(spec) {
  const cast = isObj(spec?.cast) ? Object.entries(spec.cast).filter(([, c]) => isObj(c)) : [], open = cast.filter(([, c]) => !c.at && !c.heldBy && !c.hidden);
  if (cast.length < 2 || open.length !== cast.length || cast.length > 4 || !cast.some(([, c]) => ['dog', 'cat', 'animal'].includes(c.kind)) || cast.some(([n]) => spec.scenes?.some((s) => s.cast?.[n]?.at))) return [];
  const beside = 2.6, places = cast.map(([n], i) => `"${n}": [${Math.round((i - (cast.length - 1) / 2) * beside * 10) / 10}, 0]`);
  return [`nobody in the cast has an "at", so they start 1.5 apart, which is close for an animal. For more room: "at" of ${places.join(', ')}`];
}
