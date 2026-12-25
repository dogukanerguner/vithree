// Replik kimlikleri ve ses bankası eşlemesi. Saf veri: hem film.js (tarayıcı) hem `vithree voice` (Node) kullanır.
//
// Her repliğin bir kimliği vardır: elle verilen ("id": "e1") ya da türetilen ("pip-3": pip'in üçüncü repliği). Türetilen kimlik
// kayıt yapılınca bankaya yazılır ve replikle birlikte yaşar: araya yeni replik girse de metin düzeltilse de değişmez.
// Eşleme sırası: aynı kimlik → birebir aynı metin → aynı konuşmacının artakalan ve metni çok benzeyen kaydı (yazım düzeltmesi).
const SAYS = ['say', 'whisper'];

/** Senaryodaki bir repliğin anahtarı (bankada ve derleyicide aynı). */
export const lineKey = (speaker, text, id) => (id ? `${speaker}|${text}#${id}` : `${speaker}|${text}`);

/** Senaryolardaki repliklerin listesi, geçiş sırasıyla ve yinelenmeden: [{ key, speaker, text, id }]. id yalnızca elle verildiyse doludur. */
export function collectLines(scripts, castNames) {
  const out = new Map(), owner = new Map();
  const add = (speaker, v) => {
    const text = typeof v === 'string' ? v : v?.text, id = typeof v === 'object' && v?.id != null ? v.id : null;
    if (typeof text !== 'string') return;                    // eksik metin: derleyici adımıyla birlikte bildirir
    if (id !== null) {
      if (typeof id !== 'string' || !/^[\p{L}\p{N}_.-]+$/u.test(id)) throw new Error(`Screenplay: a line id is letters, digits, "-", "_" or "." (got ${JSON.stringify(id)})`);
      const was = owner.get(id), me = `${speaker}|${text}`;
      if (was && was !== me) throw new Error(`Screenplay: the line id "${id}" is used twice (${was.replace('|', ': "')}" and ${me.replace('|', ': "')}")`);
      owner.set(id, me);
    }
    const key = lineKey(speaker, text, id);
    if (!out.has(key)) out.set(key, { key, speaker, text, id });
  };
  for (const script of scripts) for (const step of script ?? []) {
    if (step.narrate != null) add('narrator', step.narrate);
    for (const n of castNames) { const w = step[n]; for (const v of Array.isArray(w) && Array.isArray(w[0]) ? w : [w]) if (Array.isArray(v) && SAYS.includes(v[0])) add(n, v[1]); } // eylem listesi de olabilir (bkz. film.js → actionsOf)
  }
  return [...out.values()];
}

const plain = (s) => s.toLocaleLowerCase('en').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** İki metnin benzerliği ∈ [0, 1] (Levenshtein; büyük-küçük harf ve noktalama sayılmaz). */
export function similarity(a, b) {
  const x = plain(a), y = plain(b), n = Math.max(x.length, y.length);
  if (x === y) return 1;
  let row = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) { const next = [i]; for (let j = 1; j <= y.length; j++) next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))); row = next; }
  return 1 - row[y.length] / n;
}
const ALIKE = 0.8;

/** Bankadaki kayıtlar düz liste olarak: eski bankalarda konuşmacı ve metin yalnızca anahtardadır. */
export const bankEntries = (lines) => Object.entries(lines ?? {}).map(([key, v]) => { const i = key.indexOf('|'); return { key, speaker: v.speaker ?? key.slice(0, i), text: v.text ?? key.slice(i + 1), id: v.id ?? null, take: v }; });

/**
 * Replikleri kayıtlarla eşler. Dönen: { lines: [{ …replik, id, take, recorded }], missing, changed, unused }.
 * take: bankadaki kayıt ya da null · recorded: kaydın metni (değişmişse replikten farklıdır).
 */
export function resolveVoices(lines, manifestLines) {
  const entries = bankEntries(manifestLines), used = new Set();
  const out = lines.map((l) => ({ ...l, given: l.id != null, take: null, recorded: null }));
  const give = (l, e) => { l.take = e.take; l.recorded = e.text; l.entry = e.key; if (!l.given && e.id) l.id = e.id; used.add(e.key); };
  for (const l of out) if (l.given) { const e = entries.find((x) => x.id === l.id && x.speaker === l.speaker); if (e) give(l, e); }
  for (const l of out) if (!l.take) { const same = entries.filter((x) => x.speaker === l.speaker && x.text === l.text), e = same.find((x) => !used.has(x.key)) ?? same[0]; if (e) give(l, e); }
  const pairs = [];
  for (const l of out) if (!l.take) for (const e of entries) if (e.speaker === l.speaker && !used.has(e.key)) { const s = similarity(l.text, e.text); if (s >= ALIKE) pairs.push([s, l, e]); }
  for (const [, l, e] of pairs.sort((a, b) => b[0] - a[0])) if (!l.take && !used.has(e.key)) give(l, e);
  // Kimliği olmayanlar: konuşmacının kaçıncı repliği olduğu; o ad doluysa boştaki ilk sayı.
  const taken = new Set([...out.map((l) => l.id), ...entries.map((e) => e.id)].filter(Boolean)), nth = {}, seen = new Set();
  for (const l of out) {
    const k = (nth[l.speaker] = (nth[l.speaker] ?? 0) + 1);
    if (l.id && (l.given || !seen.has(l.id))) { seen.add(l.id); continue; }
    let i = k; while (taken.has(`${l.speaker}-${i}`)) i++;
    l.id = `${l.speaker}-${i}`; taken.add(l.id); seen.add(l.id);
  }
  const brief = (l) => ({ id: l.id, speaker: l.speaker, text: l.text });
  return {
    lines: out,
    missing: out.filter((l) => !l.take).map(brief),
    changed: out.filter((l) => l.take && l.recorded !== l.text).map((l) => ({ ...brief(l), recorded: l.recorded })),
    unused: entries.filter((e) => !used.has(e.key)).map((e) => ({ id: e.id ?? e.speaker, speaker: e.speaker, text: e.text })),
  };
}
