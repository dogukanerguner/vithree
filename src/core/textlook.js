// ── Yazı süsleri: kontur, gölge, zemin bandı ──
// Hepsi aynı yazılımsal tuvale çizilir (context2d): süslü yazı da her sayfa yüklemesinde aynı pikselleri verir.
const TEXT_LOOK = {
  stroke: { color: 'rgba(0, 0, 0, 0.85)', width: 0.09 },
  shadow: { color: 'rgba(0, 0, 0, 0.6)', blur: 0.14, x: 0, y: 0.05 },
  backdrop: { color: '#000000', opacity: 0.55, padding: 0.3, radius: null, shape: 'pill' },
};
/**
 * `stroke`, `shadow` ve `backdrop` seçeneklerini çözer. Her biri: true (varsayılan), renk ya da nesne; false/boş → null.
 * Uzunluklar em cinsindendir. fallback: seçenek yazılmadıysa (undefined) kullanılacak değer.
 */
export function textLook(kind, value, fallback = null) {
  const v = value === undefined ? fallback : value, base = TEXT_LOOK[kind];
  if (v === null || v === false || v === undefined) return null;
  if (v === true) return { ...base };
  if (typeof v === 'string') return { ...base, color: v };
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error(`Text: "${kind}" must be true, a color or an object { ${Object.keys(base).join(', ')} }`);
  for (const k of Object.keys(v)) if (!(k in base)) throw new Error(`Text: unknown ${kind} option "${k}" (known: ${Object.keys(base).join(', ')})`);
  if (kind === 'backdrop' && v.shape != null && !['pill', 'band'].includes(v.shape)) throw new Error(`Text: unknown backdrop shape "${v.shape}" (known: pill, band)`);
  return { ...base, ...v };
}
/** Bir satırın altına gölgeyi ve konturu çizer; dolguyu çağıran çizer. em: yazı boyu (piksel). */
export function paintUnder(c, str, x, y, em, { stroke, shadow }) {
  if (shadow) {
    c.save();
    const t = c.getTransform().a; /* gölge ölçüleri tuval pikselidir, dönüşümü izlemez: sık pikselli tuvalde (4K) elle çarpılır */
    c.shadowColor = shadow.color; c.shadowBlur = shadow.blur * em * t; c.shadowOffsetX = shadow.x * em * t; c.shadowOffsetY = shadow.y * em * t;
    // Gölgeyi düşüren yazı tuvalin dışına çizilir (yalnız gölgesi içeri düşer): saydam dolguda altından koyu yazı görünmez.
    const off = c.canvas.width / t + 4 * em;
    c.shadowOffsetX += off * t; c.fillStyle = '#000';
    if (stroke) { c.lineJoin = 'round'; c.lineWidth = stroke.width * em; c.strokeStyle = '#000'; c.strokeText(str, x - off, y); }
    c.fillText(str, x - off, y);
    c.restore();
  }
  if (stroke) { c.save(); c.lineJoin = 'round'; c.lineWidth = stroke.width * em; c.strokeStyle = stroke.color; c.strokeText(str, x, y); c.restore(); }
}

// ── Altyazı seçenekleri ──
export const SUBTITLE_KEYS = ['box', 'speaker', 'maxLines', 'size', 'position', 'font', 'color', 'stroke', 'shadow', 'background', 'uppercase'];
export const SUBTITLE_POSITIONS = ['bottom', 'top', 'middle'];
/** Filmin `subtitles` alanını denetler. true, false ya da boşsa null (varsayılan görünüm); nesneyse aynısını döner. */
export function subtitleOptions(v, where = 'Subtitles') {
  if (v == null || typeof v === 'boolean') return null;
  const bad = (msg) => { throw new Error(`${where}: ${msg}`); };
  if (typeof v !== 'object' || Array.isArray(v)) bad(`must be true, false or an object { ${SUBTITLE_KEYS.join(', ')} }`);
  for (const k of Object.keys(v)) if (!SUBTITLE_KEYS.includes(k)) bad(`unknown option "${k}" (known: ${SUBTITLE_KEYS.join(', ')})`);
  if (v.maxLines != null && !(Number.isInteger(v.maxLines) && v.maxLines >= 1 && v.maxLines <= 4)) bad('maxLines must be a whole number from 1 to 4');
  if (v.size != null && !(v.size >= 0.4 && v.size <= 3)) bad('size must be a number from 0.4 to 3 (1 is the default size)');
  if (v.position != null && !SUBTITLE_POSITIONS.includes(v.position) && !(typeof v.position === 'number' && Math.abs(v.position) <= 1)) bad(`position must be ${SUBTITLE_POSITIONS.join(', ')} or a number from -1 (bottom edge) to 1 (top edge)`);
  textLook('stroke', v.stroke); textLook('shadow', v.shadow);
  return v;
}

/** Metni en çok `limit` genişliğindeki satırlara böler (sözcük sözcük). width(s): ölçüm; first: ilk satırın başındaki etiketin eni. */
export function wrapWords(text, limit, width, first = 0) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && width(next) + (out.length ? 0 : first) > limit) { out.push(line); line = word; } else line = next;
  }
  out.push(line);
  return out;
}
