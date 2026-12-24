// Senaryonun müzik ve efekt listeleri: adımların `mark` adına (ya da saniyeye) bağlı ipuçları. Saf veri işler.
//   "music": [{ "style": "gentle" }, { "file": "storm.mp3", "from": "storm", "to": "calm", "fadeIn": 1, "fadeOut": 2 }]
//   "sfx":   [{ "file": "bell.wav", "at": "midnight", "gain": 0.8 }, { "type": "whoosh", "at": 12.5 }]
// Liste boya katmanları gibidir: sonraki satır, kendi aralığında öncekilerin üstünü örter; aralık bitince alttaki geri gelir.
const MUSIC_KEYS = ['style', 'file', 'from', 'to', 'fadeIn', 'fadeOut', 'level', 'offset', 'bpm', 'duck'];
const SFX_KEYS = ['type', 'file', 'at', 'gain', 'delay'];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function check(o, keys, what) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`${what} must be an object`);
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw new Error(`${what}: unknown option "${k}" (known: ${keys.join(', ')})`);
  for (const k of ['fadeIn', 'fadeOut', 'level', 'offset', 'gain', 'duck']) if (o[k] != null && !(typeof o[k] === 'number' && o[k] >= 0)) throw new Error(`${what}: ${k} must be a number, 0 or more`);
}
/** Zaman: saniye ya da bir adımın `mark` adı. */
function when(v, marks, duration, what) {
  if (typeof v === 'number' && v >= 0) return Math.min(v, duration);
  if (typeof v === 'string' && Object.hasOwn(marks, v)) return marks[v];
  const known = Object.keys(marks);
  throw new Error(`${what}: unknown mark ${JSON.stringify(v)} (${known.length ? `known: ${known.join(', ')}` : 'no step has a "mark" yet'}; seconds work too)`);
}

/** Tek bir efekt tarifini düzenler: "pop" | { type | file, gain, delay }. Adımdaki `sfx` de bunu kullanır. */
export function sfxItem(v, known, what, extra = []) {
  const o = typeof v === 'string' ? { type: v } : v;
  check(o, SFX_KEYS.filter((k) => k !== 'at' || extra.includes('at')), what);
  if ((o.type == null) === (o.file == null)) throw new Error(`${what} needs either a "type" (${known.join(', ')}) or a "file" in films/sfx/`);
  if (o.type != null && !known.includes(o.type)) throw new Error(`${what}: unknown sfx "${o.type}" (known: ${known.join(', ')})`);
  if (o.delay != null && typeof o.delay !== 'number') throw new Error(`${what}: delay must be a number of seconds`);
  return o;
}

/** Film düzeyindeki efekt listesi → [{ t, type | file, gain }]. */
export function sfxCues(list, { marks, duration, known }) {
  if (!Array.isArray(list)) throw new Error('Screenplay: "sfx" must be a list of { type | file, at, gain }');
  return list.map((v, i) => {
    const what = `Screenplay: sfx cue ${i + 1}`, o = sfxItem(v, known, what, ['at']);
    if (o.at == null) throw new Error(`${what} needs "at": the "mark" of a step, or seconds`);
    return { t: Math.max(0, when(o.at, marks, duration, what) + (o.delay ?? 0)), type: o.type ?? null, file: o.file ?? null, gain: o.gain ?? 1 };
  });
}

/**
 * Müzik listesi → { bpm, duck, sections, base, files, score }.
 *   sections: autoScore'un tarz değişimleri ([{ at, style }]) ya da null (listede hiç tarz yoksa) · base: autoScore düzeyi
 *   files: [{ file, offset, t0, t1, gain: [[t, düzey], …] }] · score: otomatik müziğin düzey eğrisi [[t, çarpan], …]
 */
export function musicCues(list, { marks, duration, styles, bpm: defaultBpm = 112 }) {
  if (!list.length) throw new Error('Screenplay: the music list is empty; use "music": false for silence');
  let bpm = null, duck = null;
  const E = list.map((v, i) => {
    const what = `Screenplay: music cue ${i + 1}`, o = typeof v === 'string' || v === false ? { style: v } : v;
    check(o, MUSIC_KEYS, what);
    if ((o.style == null) === (o.file == null)) throw new Error(`${what} needs either a "style" (${styles.join(', ')}, false) or a "file" in films/music/`);
    if (o.style != null && o.style !== false && !styles.includes(o.style)) throw new Error(`${what}: unknown music "${o.style}" (known: ${styles.join(', ')}, false)`);
    const a = o.from == null ? 0 : when(o.from, marks, duration, what), b = o.to == null ? duration : when(o.to, marks, duration, what);
    if (!(b > a)) throw new Error(`${what}: "to" (${b.toFixed(2)} s) must come after "from" (${a.toFixed(2)} s)`);
    if (o.bpm != null) { if (bpm != null && bpm !== o.bpm) throw new Error(`${what}: a film has one tempo; it is already ${bpm} BPM`); bpm = o.bpm; }
    if (o.duck != null) duck ??= o.duck;
    // Otomatik müzik kendi başlangıcını ve kapanışını çalar; dosya filmin başında ve sonunda yumuşatılır.
    const edge = o.file != null, len = b - a;
    let fin = o.fadeIn ?? (a > 0 ? 0.8 : edge ? 0.4 : 0), fout = o.fadeOut ?? (b < duration ? 0.8 : edge ? 1.6 : 0);
    if (fin + fout > len) { const k = len / (fin + fout); fin *= k; fout *= k; }
    return { ...o, a, b, fin, fout, level: o.level ?? (edge ? 0.5 : 0.55) };
  });
  bpm ??= defaultBpm;
  // Örtücülük ∈ [0, 1]: aralığın içinde 1, geçişlerde doğrusal.
  const cover = (e, t) => (t < e.a || t > e.b ? 0 : clamp01(Math.min(e.fin ? (t - e.a) / e.fin : 1, e.fout ? (e.b - t) / e.fout : 1)));
  const S = Math.PI / 2;
  // Eğriler: bütün geçişlerin köşeleri ve geçiş içinde 40 ms'lik adımlar; geçişler eşit güçlüdür (ortada çukur olmaz).
  const times = new Set([0, duration]);
  for (const e of E) for (const [p, q] of [[e.a, e.a + e.fin], [e.b - e.fout, e.b]]) { const n = Math.max(1, Math.ceil((q - p) / 0.04)); for (let k = 0; k <= n; k++) times.add(+(p + ((q - p) * k) / n).toFixed(5)); }
  // Geçişsiz (ani) kenarlar: hemen öncesi ve sonrası da örneklenir.
  for (const e of E) for (const p of [e.a, e.b]) for (const d of [-0.004, 0.004]) if (p + d > 0 && p + d < duration) times.add(+(p + d).toFixed(5));
  const T = [...times].filter((t) => t >= 0 && t <= duration).sort((x, y) => x - y);
  const base = E.find((e) => e.style)?.level ?? 0.55;
  const scoreAt = (t) => { let v = 0, lv = 1; for (const e of E) { const c = cover(e, t); if (e.style) { v = v * (1 - c) + c; lv = lv * (1 - c) + (c * e.level) / (base || 1); } else v *= 1 - c; } return Math.sin(S * clamp01(v)) * lv; };
  const files = E.map((e, i) => (e.file == null ? null : {
    file: e.file, offset: e.offset ?? 0, t0: e.a, t1: e.b,
    gain: T.filter((t) => t >= e.a && t <= e.b).map((t) => { let g = Math.sin(S * cover(e, t)); for (const o of E.slice(i + 1)) g *= Math.cos(S * cover(o, t)); return [t, Math.max(0, g) * e.level]; }),
  })).filter(Boolean);
  // Bölümler: her ölçüde en üstteki tarz. Ölçünün tamamında duyulmuyorsa o ölçü yazılmaz (false).
  let sections = null;
  if (E.some((e) => e.style)) {
    const bar = 240 / bpm, n = Math.max(1, Math.ceil(duration / bar));
    sections = [];
    for (let k = 0; k < n; k++) {
      const t0 = k * bar, t1 = Math.min(duration, t0 + bar), mid = (t0 + t1) / 2;
      const heard = [t0, mid, t1, ...T.filter((t) => t > t0 && t < t1)].some((t) => scoreAt(t) > 0.01);
      let style = false;
      if (heard) { for (const e of E) if (e.style && e.a <= mid && e.b >= mid) style = e.style; if (!style) for (const e of E) if (e.style && e.a < t1 && e.b > t0) style = e.style; }
      if (!sections.length || sections.at(-1).style !== style) sections.push({ at: t0, style });
    }
  }
  return { bpm, duck, sections, base, files, score: T.map((t) => [t, scoreAt(t)]) };
}
