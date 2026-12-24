// JSON metni üzerinde çalışan saf yardımcılar: renklendirme, konumlu ayrıştırma, imlecin bağlamı (yol),
// dizi öğeleri üzerinde metni koruyan dönüşümler (ekle / çoğalt / sil / taşı) ve biçimlendirme.
// DOM'a dokunmaz; düzenleyici de testler de aynı fonksiyonları kullanır.

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const NUMBER = /-?\d+(?:\.\d*)?(?:[eE][+-]?\d*)?/y, WORD = /[A-Za-z_$][\w$]*/y;
const STRICT_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/**
 * Metni parçalara ayırır; bozuk metinde de durmaz (yazarken her an bozuktur).
 * Parça: { t: 'str' | 'num' | 'lit' | 'punct' | 'bad', s, e, key?, closed? } — boşluklar parça değildir.
 */
export function tokenize(text) {
  const out = [], n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === ' ' || c === '\n' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '"') {
      let j = i + 1, closed = false;
      while (j < n) {
        const d = text[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '"') { closed = true; j++; break; }
        if (d === '\n') break; // JSON dizgisi satır atlayamaz: kapanmamış sayılır
        j++;
      }
      j = Math.min(j, n);
      out.push({ t: 'str', s: i, e: j, closed });
      i = j; continue;
    }
    if (c === '{' || c === '}' || c === '[' || c === ']' || c === ',' || c === ':') { out.push({ t: 'punct', s: i, e: i + 1, c }); i++; continue; }
    if (c === '-' || (c >= '0' && c <= '9')) {
      NUMBER.lastIndex = i;
      const m = NUMBER.exec(text);
      if (m && m[0].length) { out.push({ t: 'num', s: i, e: i + m[0].length }); i += m[0].length; continue; }
    }
    WORD.lastIndex = i;
    const w = WORD.exec(text);
    if (w) { out.push({ t: w[0] === 'true' || w[0] === 'false' || w[0] === 'null' ? 'lit' : 'bad', s: i, e: i + w[0].length }); i += w[0].length; continue; }
    out.push({ t: 'bad', s: i, e: i + 1 }); i++;
  }
  // Anahtar: ardından ":" gelen dizgi.
  for (let k = 0; k < out.length - 1; k++) if (out[k].t === 'str' && out[k + 1].c === ':') out[k].key = true;
  return out;
}

const CLASS = { str: 's', num: 'n', lit: 'l', punct: 'p', bad: 'x' };
/** Renklendirilmiş HTML (bir <pre> içine konur). Sondaki satır sonu son boş satırın da yer tutmasını sağlar. */
export function highlight(text, tokens = tokenize(text)) {
  let html = '', at = 0;
  for (const t of tokens) {
    if (t.s > at) html += esc(text.slice(at, t.s));
    html += `<span class="${t.key ? 'k' : CLASS[t.t]}">${esc(text.slice(t.s, t.e))}</span>`;
    at = t.e;
  }
  return `${html}${esc(text.slice(at))}\n`;
}

/** Konum → { line, col } (ikisi de 1'den başlar). */
export function lineCol(text, offset) {
  let line = 1, last = -1;
  for (let i = text.indexOf('\n'); i !== -1 && i < offset; i = text.indexOf('\n', i + 1)) { line++; last = i; }
  return { line, col: offset - last };
}
/** Satır başlarının konumları. */
export function lineStarts(text) {
  const out = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) out.push(i + 1);
  return out;
}
/** Konumun satır sırası (0'dan başlar); starts: lineStarts(text). */
export function lineOf(starts, offset) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
  return lo;
}

class ParseError extends Error {
  constructor(message, offset) { super(message); this.offset = offset; }
}

/**
 * Katı JSON ayrıştırıcı; her düğüm metindeki yerini taşır.
 * Düğüm: { type: 'object', start, end, props: [{ key, keyStart, keyEnd, value }] } | { type: 'array', start, end, items }
 *      | { type: 'string' | 'number' | 'literal', start, end }.
 * Dönen: { ok: true, root, value } ya da { ok: false, error: { message, offset, line, col } }.
 */
export function parse(text) {
  const toks = tokenize(text);
  let p = 0;
  const end = () => new ParseError(toks.length ? 'The file ends too early: a bracket or a value is missing' : 'The file is empty', text.length);
  const show = (t) => { const s = text.slice(t.s, t.e); return s.length > 24 ? `${s.slice(0, 24)}…` : s; };
  function value() {
    const t = toks[p];
    if (!t) throw end();
    if (t.t === 'str') {
      if (!t.closed) throw new ParseError('This string is not closed: add a "', t.s);
      try { JSON.parse(text.slice(t.s, t.e)); } catch { throw new ParseError('This string has a bad escape or a control character', t.s); }
      p++; return { type: 'string', start: t.s, end: t.e };
    }
    if (t.t === 'num') {
      if (!STRICT_NUMBER.test(text.slice(t.s, t.e))) throw new ParseError(`${show(t)} is not a valid number`, t.s);
      p++; return { type: 'number', start: t.s, end: t.e };
    }
    if (t.t === 'lit') { p++; return { type: 'literal', start: t.s, end: t.e }; }
    if (t.c === '{') {
      const node = { type: 'object', start: t.s, end: 0, props: [] };
      p++;
      if (toks[p]?.c === '}') { node.end = toks[p++].e; return node; }
      for (;;) {
        const k = toks[p];
        if (!k) throw end();
        if (k.c === '}') throw new ParseError('Trailing comma: remove the comma before }', toks[p - 1].s);
        if (k.t !== 'str') throw new ParseError(`Expected a key in double quotes, found ${show(k)}`, k.s);
        if (!k.closed) throw new ParseError('This key is not closed: add a "', k.s);
        let key;
        try { key = JSON.parse(text.slice(k.s, k.e)); } catch { throw new ParseError('This key has a bad escape or a control character', k.s); }
        p++;
        if (!toks[p]) throw end();
        if (toks[p].c !== ':') throw new ParseError(`Expected ":" after the key ${show(k)}`, toks[p].s);
        p++;
        node.props.push({ key, keyStart: k.s, keyEnd: k.e, value: value() });
        const sep = toks[p];
        if (!sep) throw end();
        if (sep.c === ',') { p++; continue; }
        if (sep.c === '}') { node.end = sep.e; p++; return node; }
        throw new ParseError(`Expected "," or "}" before ${show(sep)}`, sep.s);
      }
    }
    if (t.c === '[') {
      const node = { type: 'array', start: t.s, end: 0, items: [] };
      p++;
      if (toks[p]?.c === ']') { node.end = toks[p++].e; return node; }
      for (;;) {
        if (toks[p]?.c === ']') throw new ParseError('Trailing comma: remove the comma before ]', toks[p - 1].s);
        node.items.push(value());
        const sep = toks[p];
        if (!sep) throw end();
        if (sep.c === ',') { p++; continue; }
        if (sep.c === ']') { node.end = sep.e; p++; return node; }
        throw new ParseError(`Expected "," or "]" before ${show(sep)}`, sep.s);
      }
    }
    throw new ParseError(t.t === 'bad' ? `Unexpected ${show(t)} (text needs double quotes; JSON has no comments)` : `Expected a value, found ${show(t)}`, t.s);
  }
  try {
    const root = value();
    if (toks[p]) throw new ParseError(`Unexpected ${show(toks[p])} after the end of the document`, toks[p].s);
    return { ok: true, root, value: JSON.parse(text) };
  } catch (e) {
    // JSON.parse'ın kendi hatası (buraya düşmemeli): konumu iletiden okunur, yoksa belgenin başı gösterilir.
    const offset = e instanceof ParseError ? e.offset : Number(/position (\d+)/.exec(e.message)?.[1] ?? 0);
    return { ok: false, error: { message: e.message, offset, ...lineCol(text, offset) } };
  }
}

/** Yolun gösterdiği düğüm (yoksa null). Yol: anahtar adları ve dizi sıraları. */
export function nodeAt(root, path) {
  let node = root;
  for (const seg of path) {
    if (!node) return null;
    if (node.type === 'object' && typeof seg === 'string') node = node.props.findLast((q) => q.key === seg)?.value; // yinelenen anahtarda sonuncusu geçerlidir
    else if (node.type === 'array' && typeof seg === 'number') node = node.items[seg];
    else return null;
  }
  return node ?? null;
}

/** Konumu içeren en derin düğümün yolu. */
export function pathAtOffset(root, offset) {
  const path = [];
  let node = root;
  for (;;) {
    if (node.type === 'object') {
      const q = node.props.find((x) => offset >= x.keyStart && offset <= x.value.end);
      if (!q) return path;
      path.push(q.key); node = q.value;
    } else if (node.type === 'array') {
      const i = node.items.findIndex((x) => offset >= x.start && offset <= x.end);
      if (i < 0) return path;
      path.push(i); node = node.items[i];
    } else return path;
  }
}

/**
 * İmlecin bağlamı; metin bozukken de çalışır (baştan imlece kadar parçalar sayılır).
 * Dönen: { path, firsts, where: 'key' | 'value' | 'other', string: { start, end, closed } | null, keys, keyHere }
 *  - path: 'value' iken imleçteki değerin yolu; 'key' iken anahtarın yazıldığı nesnenin yolu.
 *  - firsts: yoldaki her dizi sırası için o dizinin ilk öğesi (dizgi ise) — ["walk", { … }] gibi eylemlerde argümanı tanımak için.
 *  - keys: imlecin içinde durduğu nesnede yazılmış bütün anahtarlar.
 *  - keyHere: imleç tamamlanmış bir anahtarın içindeyse o anahtar.
 */
export function contextAt(text, offset) {
  const toks = tokenize(text), stack = [];
  let snap = null;
  const take = (tok) => {
    const top = stack.at(-1), path = [], firsts = [];
    stack.forEach((f, i) => {
      const last = i === stack.length - 1;
      if (f.type === 'array') { path.push(f.index); firsts.push(f.first); }
      else if (!last || f.state === 'value' || f.state === 'comma') { if (f.key != null) { path.push(f.key); firsts.push(undefined); } }
    });
    let where = 'other';
    if (!top) where = stack.length ? 'other' : 'value';
    else if (top.type === 'object') where = top.state === 'key' ? 'key' : top.state === 'value' ? 'value' : 'other';
    else where = top.state === 'value' ? 'value' : 'other';
    const inString = tok && tok.t === 'str' ? { start: tok.s, end: tok.e, closed: tok.closed } : null;
    if (!inString && where === 'other' && top?.type === 'object' && top.state === 'comma') { path.pop(); firsts.pop(); }
    snap = { path, firsts, where, string: inString, frame: top?.type === 'object' ? top : null, keyHere: null };
    if (inString && where === 'key' && tok.closed) { try { snap.keyHere = JSON.parse(text.slice(tok.s, tok.e)); } catch { /* yarım kaçış */ } }
  };
  for (const tok of toks) {
    if (!snap) {
      const inside = tok.t === 'str' ? offset > tok.s && (tok.closed ? offset < tok.e : offset <= tok.e) : offset > tok.s && offset <= tok.e && tok.t !== 'punct';
      if (inside) take(tok);
      else if (tok.s >= offset) take(null);
    }
    const top = stack.at(-1);
    if (tok.t === 'punct') {
      if (tok.c === '{' || tok.c === '[') {
        if (top) top.state = 'comma';
        stack.push(tok.c === '{' ? { type: 'object', state: 'key', key: null, keys: [] } : { type: 'array', state: 'value', index: 0, first: undefined });
      } else if (tok.c === '}' || tok.c === ']') { if (stack.length) stack.pop(); }
      else if (tok.c === ',') { if (top?.type === 'object') { top.state = 'key'; top.key = null; } else if (top) { top.index++; top.state = 'value'; } }
      else if (tok.c === ':') { if (top?.type === 'object') top.state = 'value'; }
      continue;
    }
    if (!top) continue;
    if (top.type === 'object') {
      if (top.state === 'key' && tok.t === 'str') {
        let k = text.slice(tok.s + 1, tok.closed ? tok.e - 1 : tok.e);
        if (tok.closed) { try { k = JSON.parse(text.slice(tok.s, tok.e)); } catch { /* ham hâli kalsın */ } }
        top.key = k; top.keys.push(k); top.state = 'colon';
      } else if (top.state === 'value') top.state = 'comma';
    } else if (top.state === 'value') {
      if (top.index === 0 && tok.t === 'str' && tok.closed) { try { top.first = JSON.parse(text.slice(tok.s, tok.e)); } catch { /* yok say */ } }
      top.state = 'comma';
    }
  }
  if (!snap) take(null);
  const { frame, ...rest } = snap;
  return { ...rest, keys: frame ? [...frame.keys] : [] };
}

// ── Dizi öğeleri üzerinde dönüşümler: metnin geri kalanı harfi harfine korunur ──
const indentAt = (text, offset) => /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset))[0];
const firstOnLine = (text, offset) => /^[ \t]*$/.test(text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset));

/** Dizide i. öğeden sonra yeni bir öğe ekler (i = -1: başa). Dönen: { text, focus } — focus yeni öğenin başı. */
export function insertItem(text, arr, i, itemText) {
  const it = arr.items;
  if (!it.length) {
    const ind = indentAt(text, arr.start), head = `\n${ind}  `;
    return { text: `${text.slice(0, arr.start + 1)}${head}${itemText}\n${ind}${text.slice(arr.end - 1)}`, focus: arr.start + 1 + head.length };
  }
  // Ayraç: komşu iki öğenin arasındaki metin (virgül + boşluklar) neyse o.
  const sep = it.length > 1 ? (i > 0 ? text.slice(it[i - 1].end, it[i].start) : text.slice(it[0].end, it[1].start))
    : firstOnLine(text, it[0].start) ? `,\n${indentAt(text, it[0].start)}` : ', ';
  if (i < 0) return { text: `${text.slice(0, it[0].start)}${itemText}${sep}${text.slice(it[0].start)}`, focus: it[0].start };
  const at = it[i].end;
  return { text: `${text.slice(0, at)}${sep}${itemText}${text.slice(at)}`, focus: at + sep.length };
}

/** i. öğeyi kendisinden sonra bir kez daha yazar. */
export const duplicateItem = (text, arr, i) => insertItem(text, arr, i, text.slice(arr.items[i].start, arr.items[i].end));

/** i. öğeyi siler. focus: yerine geçen (yoksa bir önceki) öğenin başı. */
export function removeItem(text, arr, i) {
  const it = arr.items;
  if (i > 0) return { text: text.slice(0, it[i - 1].end) + text.slice(it[i].end), focus: it[i + 1] ? it[i - 1].end + (it[i + 1].start - it[i].end) : it[i - 1].start };
  if (it.length > 1) return { text: text.slice(0, it[0].start) + text.slice(it[1].start), focus: it[0].start };
  return { text: text.slice(0, it[0].start) + text.slice(it[0].end), focus: it[0].start };
}

/** i. öğeyi bir yukarı (dir = -1) ya da bir aşağı (dir = 1) taşır. focus: taşınan öğenin yeni başı. */
export function moveItem(text, arr, i, dir) {
  const it = arr.items, a = it[dir < 0 ? i - 1 : i], b = it[dir < 0 ? i : i + 1];
  if (!a || !b) return null;
  const A = text.slice(a.start, a.end), B = text.slice(b.start, b.end), mid = text.slice(a.end, b.start);
  return { text: text.slice(0, a.start) + B + mid + A + text.slice(b.end), focus: dir < 0 ? a.start : a.start + B.length + mid.length };
}

// ── Yazım ──
const isBox = (v) => v !== null && typeof v === 'object';
/** Tek satırlık yazım: { "a": 1, "b": [1, 2] } — filmlerin elle yazıldığı biçim. */
export function inline(v) {
  if (!isBox(v)) return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  const keys = Object.keys(v);
  return keys.length ? `{ ${keys.map((k) => `${JSON.stringify(k)}: ${inline(v[k])}`).join(', ')} }` : '{}';
}

/**
 * İki boşluk girintili düzenli yazım. Kısa nesne ve diziler tek satırda kalır (bir adım = bir satır);
 * belgenin kendisi ve birden çok nesne taşıyan kaplar (cast, script, scenes, items…) satırlara açılır.
 */
export function format(value, width = 110) {
  const fmt = (v, ind, col, root) => {
    if (!isBox(v)) return JSON.stringify(v);
    const kids = Array.isArray(v) ? v : Object.values(v);
    if (!kids.length) return Array.isArray(v) ? '[]' : '{}';
    const one = inline(v), objects = kids.filter((k) => isBox(k) && !Array.isArray(k)).length;
    if (!root && objects < 2 && col + one.length <= width) return one;
    const pad = ' '.repeat(ind + 2);
    const rows = Array.isArray(v) ? v.map((k) => pad + fmt(k, ind + 2, ind + 3))
      : Object.keys(v).map((k) => { const head = `${pad}${JSON.stringify(k)}: `; return head + fmt(v[k], ind + 2, head.length + 1); });
    return `${Array.isArray(v) ? '[' : '{'}\n${rows.join(',\n')}\n${' '.repeat(ind)}${Array.isArray(v) ? ']' : '}'}`;
  };
  return `${fmt(value, 0, 0, true)}\n`;
}

/** İki metnin ortak başı ve sonu dışındaki fark: { from, to, insert } (geri alma yığınını korumak için en küçük değişiklik). */
export function diffRange(a, b) {
  let from = 0;
  const max = Math.min(a.length, b.length);
  while (from < max && a.charCodeAt(from) === b.charCodeAt(from)) from++;
  let ea = a.length, eb = b.length;
  while (ea > from && eb > from && a.charCodeAt(ea - 1) === b.charCodeAt(eb - 1)) { ea--; eb--; }
  return { from, to: ea, insert: b.slice(from, eb) };
}

/** i. öğeyi j. sıraya taşır (aradakiler birer kayar). Öğelerin metni ve aralarındaki ayraçlar harfi harfine korunur. focus: taşınan öğenin yeni başı. */
export function moveItemTo(text, arr, i, j) {
  const it = arr.items;
  if (!it[i] || !it[j] || i === j) return null;
  const lo = Math.min(i, j), hi = Math.max(i, j);
  const parts = it.slice(lo, hi + 1).map((n) => text.slice(n.start, n.end)), seps = [];
  for (let k = lo; k < hi; k++) seps.push(text.slice(it[k].end, it[k + 1].start));
  if (i < j) parts.push(parts.shift()); else parts.unshift(parts.pop());
  let out = text.slice(0, it[lo].start), focus = it[lo].start;
  parts.forEach((p, k) => { if (lo + k === j) focus = out.length; out += p + (seps[k] ?? ''); });
  return { text: out + text.slice(it[hi].end), focus };
}

/**
 * Nesnede bir anahtarın değerini yazar: anahtar varsa yalnızca değeri değişir, yoksa son anahtardan sonra eklenir
 * (ayraç, nesnenin kendi yazım biçimine uyar: tek satırlık nesnede ", ", satırlara açılmışta ",\n" + girinti).
 * Dönen: { text, focus } — focus yazılan değerin başı.
 */
export function setProp(text, obj, key, valueText) {
  const q = obj.props.findLast((x) => x.key === key);
  if (q) return { text: text.slice(0, q.value.start) + valueText + text.slice(q.value.end), focus: q.value.start };
  const pair = `${JSON.stringify(key)}: `;
  if (!obj.props.length) return { text: `${text.slice(0, obj.start)}{ ${pair}${valueText} }${text.slice(obj.end)}`, focus: obj.start + 2 + pair.length };
  const n = obj.props.length, last = obj.props[n - 1];
  const sep = n > 1 ? text.slice(obj.props[n - 2].value.end, last.keyStart) : firstOnLine(text, last.keyStart) ? `,\n${indentAt(text, last.keyStart)}` : ', ';
  return { text: `${text.slice(0, last.value.end)}${sep}${pair}${valueText}${text.slice(last.value.end)}`, focus: last.value.end + sep.length + pair.length };
}
