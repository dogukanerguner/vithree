// Altyazı dosyaları (SubRip .srt, WebVTT .vtt): filmin replikleri ve anlatımı, videodaki zamanlarıyla.
// Resme basılan altyazıdan bağımsızdır: platformlar (YouTube, Instagram, LinkedIn) ayrı dosya ister; filmde "subtitles": false ile resim temiz kalır.
import { writeFileSync } from 'node:fs';

/** Yazılabilen türler. */
export const CAPTION_KINDS = ['srt', 'vtt'];

/** --captions seçeneğinin değeri → türler. Boş (true) → srt. Bilinmeyen tür açık hata verir. */
export function captionKinds(value) {
  const list = value === true || value === '' ? ['srt'] : String(value).toLowerCase() === 'both' ? CAPTION_KINDS : String(value).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  for (const k of list) if (!CAPTION_KINDS.includes(k)) throw new Error(`--captions ${value}: unknown kind "${k}" (known: ${CAPTION_KINDS.join(', ')}, or both)`);
  return [...new Set(list)];
}

/** Metni en çok `max` harflik sıralara böler; sözcük ortasından kesmez (tek sözcük sıradan uzunsa kendi sırasında kalır). */
function rowsOf(text, max) {
  const rows = [];
  for (const w of text.split(' ')) {
    if (rows.length && (rows.at(-1).length + 1 + w.length <= max)) rows[rows.length - 1] += ` ${w}`;
    else rows.push(w);
  }
  return rows;
}

/** İki sırayı dengeler: "uzun sıra + tek sözcük" yerine boyları yakın iki sıra. */
function balance(text, max) {
  const rows = rowsOf(text, max);
  if (rows.length !== 2) return rows;
  const words = text.split(' ');
  let best = rows, gap = Math.abs(rows[0].length - rows[1].length);
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    if (a.length <= max && b.length <= max && Math.abs(a.length - b.length) < gap) { best = [a, b]; gap = Math.abs(a.length - b.length); }
  }
  return best;
}

/**
 * Filmin satırları → gösterilecek altyazılar.
 * lines: [{ t0, t1, end, text, speaker, italic }] (saniye; end: konuşmanın bittiği an, t1: ekranda kaldığı son an).
 * Uzun satır en çok `rows` sıralık sayfalara bölünür; sayfaların süresi harf sayısıyla orantılıdır (konuşma hızı sabit sayılır).
 * Art arda gelenler üst üste binmez. from/to (saniye) verilirse yalnız o aralık kalır ve zamanlar from'dan sayılır (--frames ile kesit).
 * Döner: [{ t0, t1, rows: [metin], speaker, italic }].
 */
export function cues(lines, { width = 42, rows = 2, from = 0, to = Infinity } = {}) {
  const out = [];
  const L = (lines ?? []).map((l) => ({ ...l, text: String(l.text ?? '').replace(/\s+/g, ' ').trim() })).filter((l) => l.text && l.t1 > l.t0).sort((a, b) => a.t0 - b.t0);
  for (const l of L) {
    const all = rowsOf(l.text, width), pages = [];
    for (let i = 0; i < all.length; i += rows) pages.push(all.slice(i, i + rows).join(' '));
    const spoken = Math.max(0.2, Math.min(l.end ?? l.t1, l.t1) - l.t0), total = pages.reduce((n, p) => n + p.length, 0);
    let t = l.t0;
    pages.forEach((p, i) => {
      const last = i === pages.length - 1, t1 = last ? l.t1 : t + (spoken * p.length) / total;
      out.push({ t0: t, t1, rows: balance(p, width), speaker: l.speaker ?? null, italic: !!l.italic });
      t = t1;
    });
  }
  // Sonraki başlarken önceki biter (aynı anda başlayan iki konuşmacı dışında: onlar birlikte görünür).
  for (let i = 0; i < out.length - 1; i++) if (out[i + 1].t0 > out[i].t0 + 0.2 && out[i].t1 > out[i + 1].t0) out[i].t1 = out[i + 1].t0;
  return out.filter((c) => c.t1 > from && c.t0 < to).map((c) => ({ ...c, t0: Math.max(c.t0, from) - from, t1: Math.min(c.t1, to) - from })).filter((c) => c.t1 - c.t0 >= 0.05);
}

const stamp = (t, sep) => {
  const ms = Math.max(0, Math.round(t * 1000)), p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};
const plain = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** SubRip: numara, zaman, metin. Anlatım eğik yazılır; konuşmacı adı yazılmaz (ekranda kimin konuştuğu görünür). */
export function toSRT(list) {
  return list.map((c, i) => `${i + 1}\n${stamp(c.t0, ',')} --> ${stamp(c.t1, ',')}\n${c.rows.map((r) => (c.italic ? `<i>${r}</i>` : r)).join('\n')}\n`).join('\n');
}

/** WebVTT: konuşmacı ses etiketiyle (<v Ad>) taşınır; oynatıcı göstermez, ekran okuyucu ve çeviri araçları kullanır. */
export function toVTT(list) {
  const text = (c) => { const t = c.rows.map(plain).join('\n'), s = c.italic ? `<i>${t}</i>` : t; return c.speaker ? `<v ${plain(String(c.speaker)).replace(/[\n\r]/g, ' ')}>${s}` : s; };
  return `WEBVTT\n\n${list.map((c, i) => `${i + 1}\n${stamp(c.t0, '.')} --> ${stamp(c.t1, '.')}\n${text(c)}\n`).join('\n')}`;
}

/** Dosyaları yazar. base: uzantısız yol. Döner: yazılan dosyaların yolları (satır yoksa boş). */
export function writeCaptions(base, kinds, lines, options) {
  const list = cues(lines, options);
  if (!list.length) return [];
  return kinds.map((k) => { const file = `${base}.${k}`; writeFileSync(file, k === 'vtt' ? toVTT(list) : toSRT(list)); return file; });
}
