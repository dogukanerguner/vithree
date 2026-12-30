// Ekran katmanı: sahnelerin üstüne çizilen 2B düzlem (başlık, altyazı, jenerik).
// Koordinatlar: y ∈ [-1, 1], x ∈ [-aspect, aspect]. stage.overlay = overlay ile bağlanır.
import * as THREE from 'three';
import { clamp, smoothstep } from './anim.js';
import { context2d, pixelScale } from './text.js';
// Sık pikselli tuval (canvas.hi kat): çizim ve ölçüler eski piksel biriminde kalır, yalnız doku keskinleşir (4K).
const hiCtx = (canvas) => { const k = canvas.hi ?? 1, g = context2d(canvas); g.setTransform(k, 0, 0, k, 0, 0); return [g, canvas.width / k, canvas.height / k]; };
import { SUBTITLE_KEYS, subtitleOptions, textLook, paintUnder, wrapWords } from './textlook.js';

export function createOverlay(aspect) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, -10, 10);
  const updaters = [];
  return {
    scene, camera, aspect,
    add(obj, update) { scene.add(obj); if (update) updaters.push(update); return obj; },
    update(ctx) { for (const u of updaters) u(ctx); },
  };
}

/**
 * Altyazı satırlarını iki sıraya yerleştirir. Saf: yalnızca satırlara ve fps'e bakar.
 * Her satır başladığı anda boş olan en alt sıraya girer (0: alt, 1: üst) ve bitene kadar orada kalır.
 * Önceki satırın kısa kuyruğuna denk gelen satır (replikler arasındaki olağan devir, ≤ 0,5 sn) üst sıraya çıkmaz;
 * alt sıranın boşalmasını bekler. İki sıra da doluysa satır, ilk boşalan sırayı bekler.
 * Döner: satırlarla aynı sırada [{ row, show }] (show: görünmeye başladığı kare; row -1: hiç görünmez).
 */
function planRows(lines, fps) {
  const handoff = Math.round(fps * 0.5), free = [-Infinity, -Infinity], plan = new Array(lines.length);
  const order = lines.map((_, i) => i).sort((a, b) => lines[a].from - lines[b].from || a - b);
  for (const i of order) {
    const l = lines[i];
    let row = free[0] <= l.from || free[0] - l.from <= handoff ? 0 : free[1] <= l.from ? 1 : free[0] <= free[1] ? 0 : 1;
    const show = Math.max(l.from, free[row]);
    if (show >= l.to) row = -1; else free[row] = l.to;
    plan[i] = { row, show };
  }
  return plan;
}

// ── Seçenekli altyazı ──
// Eski çizimle aynı ölçek: 200 tuval pikseli = `height` ekran birimi. Levha kadrajın %90'ı kadar geniştir; yükseklik satır sayısından çıkar.
const isDark = (c) => { try { const k = new THREE.Color(c); return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b < 0.18; } catch { return false; } };
function styledSubtitles(o, { aspect, y, font, height, style }) {
  const size = o.size ?? 1, unit = height / 200, box = o.box ?? true, maxLines = o.maxLines ?? 2, color = o.color ?? null;
  const css = !o.font ? font : /\dpx/.test(o.font) ? o.font : `700 62px "${o.font}"`, base = parseFloat(/(\d+(?:\.\d+)?)px/.exec(css)[1]);
  const W = Math.round((2 * aspect * 0.9) / unit / 2) * 2;
  // Kutusuz yazı parlak sahnede kaybolmasın: stroke ve shadow yazılmadıysa ince kontur ve yumuşak gölge gelir (koyu yazıya açık kontur).
  const ink = isDark(color ?? style.text ?? '#ffffff') ? 'rgba(255, 255, 255, 1)' : 'rgba(0, 0, 0, 1)';
  const stroke = textLook('stroke', o.stroke === true ? { color: ink } : o.stroke, box ? null : { color: ink, width: 0.16 });
  const shadow = textLook('shadow', o.shadow, box ? null : { color: ink.replace(/[\d.]+\)$/, '0.75)'), blur: 0.16 });
  const at = o.position ?? 'bottom', y0 = at === 'bottom' ? y : at === 'top' ? -y : at === 'middle' ? 0 : at;
  const grow = y0 > 0.2 ? -1 : 1, lead = base * size * 1.24, padY = 58 * size - (base * size) / 2, padX = 45 * size, margin = Math.ceil(44 * size);
  const blockH = (n) => base * size + (n - 1) * lead + padY * 2;
  const H = Math.ceil(blockH(maxLines) + margin * 2);
  // Tek satırlık kutunun ortası y'dedir; fazla satırlar altta yukarı, üstte aşağı büyür (ortada iki yana).
  const mid = Math.abs(y0) <= 0.2, extra = blockH(maxLines) - blockH(1), offset = mid ? 0 : (grow * extra) / 2;
  return { size, unit, box, maxLines, color, css, base, W, H, stroke, shadow, y: y0, grow, mid, lead, padX, margin, blockH, offset, style, bg: o.background ?? style.bg ?? 'rgba(10, 8, 28, 0.78)', speaker: o.speaker ?? true, upper: o.uppercase ?? false, probe: context2d(document.createElement('canvas')), memo: new Map() };
}
const withPx = (css, px) => css.replace(/\d+(?:\.\d+)?px/, `${px}px`);
/** Satırı en çok maxLines satıra böler; satır boyları dengelenir. Sığmazsa yazı küçülür (en çok %60'a kadar). Saf. */
function layoutStyled(S, line) {
  if (S.memo.has(line)) return S.memo.get(line);
  const text = S.upper ? (typeof S.upper === 'string' ? line.text.toLocaleUpperCase(S.upper) : line.text.toUpperCase()) : line.text;
  const label = S.speaker && line.speaker ? `${line.speaker}:  ` : '', g = S.probe, max = S.W - S.margin * 2 - S.padX * 2;
  let out;
  for (let k = 1; ; k = Math.max(0.6, k - 0.05)) {
    const px = S.base * S.size * k, font = (line.italic && !/italic/.test(S.css) ? 'italic ' : '') + withPx(S.css, px);
    g.font = font;
    const width = (s) => g.measureText(s).width, lw = label ? width(label) : 0;
    const wide = (rows) => Math.max(...rows.map((r, i) => width(r) + (i ? 0 : lw)));
    let rows = wrapWords(text, S.maxLines > 1 ? Math.min(max, px * 28) : max, width, lw);
    if (rows.length > S.maxLines) rows = wrapWords(text, max, width, lw);
    const fits = rows.length <= S.maxLines && wide(rows) <= max;
    if (fits && rows.length > 1) { // dengele: aynı satır sayısını veren en dar genişlik
      let lo = 0, hi = wide(rows);
      for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, r = wrapWords(text, m, width, lw); if (r.length <= rows.length && wide(r) <= m + 1e-6) hi = m; else lo = m; }
      rows = wrapWords(text, hi, width, lw);
    }
    if (fits || k <= 0.6) { out = { fits, rows: rows.slice(0, S.maxLines), label, lw, font, px, width: wide(rows) + S.padX * 2, max: max + S.padX * 2, shrink: k }; break; }
  }
  S.memo.set(line, out);
  return out;
}
/** mask: yalnız harfler, beyaz (denetim için). */
function paintStyled(S, line, canvas, mask = false) {
  const [g, W, H] = hiCtx(canvas), st = S.style;
  g.clearRect(0, 0, W, H);
  if (!line) return;
  const L = layoutStyled(S, line), n = L.rows.length, bh = S.blockH(n);
  const top = S.mid ? (H - bh) / 2 : S.grow > 0 ? H - S.margin - bh : S.margin;
  if (S.box && !mask) {
    const w = Math.min(L.width, W);
    g.fillStyle = S.bg;
    g.beginPath(); g.roundRect(W / 2 - w / 2, top, w, bh, Math.min(st.radius ?? 58 * S.size, bh / 2, 58 * S.size)); g.fill();
    if (st.border) { g.lineWidth = st.borderWidth ?? 4; g.strokeStyle = st.border; g.stroke(); }
  }
  g.font = L.font; g.textAlign = 'left'; g.textBaseline = 'middle';
  const y1 = top + bh / 2 - ((n - 1) * S.lead) / 2 + 3 * S.size;
  const ink = S.color ?? (line.italic ? line.textColor ?? st.text ?? '#ffffff' : st.text ?? '#ffffff');
  // Önce bütün alt katman (gölge, kontur), sonra bütün dolgu: bir satırın gölgesi ötekinin üstüne binmez.
  for (const under of [true, false]) L.rows.forEach((row, i) => {
    const lw = i ? 0 : L.lw, x = W / 2 - (g.measureText(row).width + lw) / 2, y = y1 + i * S.lead;
    for (const [str, at, fill] of [[lw ? L.label : '', x, st.label ?? line.color ?? '#5fd4ff'], [row, x + lw, ink]]) {
      if (!str) continue;
      if (under) { if (!mask) paintUnder(g, str, at, y, L.px, S); } else { g.fillStyle = mask ? '#fff' : fill; if (!mask || i || at !== x || !lw) g.fillText(str, at, y); }
    }
  });
}

/**
 * Uzun satırı, konuşmayı izleyen altyazı sayfalarına böler: her sayfa en çok maxLines satırdır, tercihen cümle ya da virgül sonunda biter. Süre, harf ve
 * durak sayısıyla orantılıdır. line.end (varsa): konuşmanın bittiği kare; kalan kuyruk son sayfanındır. fits(satır) → sığıyor mu. Sığan satır aynen döner.
 */
export function pageLines(lines, fits) {
  return lines.flatMap((line) => {
    if (fits(line)) return [line];
    const words = line.text.trim().split(/\s+/), pages = [];
    for (let i = 0; i < words.length;) {
      const ok = (n) => words.slice(i, i + n).join(' ').length <= 84 && fits({ ...line, text: words.slice(i, i + n).join(' '), speaker: i ? null : line.speaker });
      let n = 1; while (i + n < words.length && ok(n + 1)) n++;
      if (i + n < words.length) { // sayfanın ikinci yarısındaki son cümle sonu, yoksa son virgül
        const near = (re, from) => { for (let k = n; k >= Math.max(1, Math.ceil(n * from)); k--) if (re.test(words[i + k - 1])) return k; return 0; };
        n = near(/[.!?…]["'”’)]*$/, 0.4) || near(/[,;:—–]["'”’)]*$/, 0.55) || n;
        if (words.length - i - n === 1 && n > 2) n--; // son sayfada tek sözcük kalmasın
      }
      pages.push(words.slice(i, i + n).join(' ')); i += n;
    }
    if (pages.length < 2) return [line];
    const cost = pages.map((p) => p.length + 1 + 4 * (p.match(/[.!?…]/g)?.length ?? 0) + 2 * (p.match(/[,;:]/g)?.length ?? 0)), all = cost.reduce((a, b) => a + b, 0), span = (line.end ?? line.to) - line.from;
    let done = 0;
    return pages.map((text, k) => { const from = line.from + Math.round((span * done) / all); done += cost[k]; return { ...line, text, speaker: k ? null : line.speaker, from, to: k === pages.length - 1 ? line.to : line.from + Math.round((span * done) / all), page: [k, pages.length] }; });
  });
}

/**
 * Altyazılar. lines: [{ from, to, text, speaker?, color?, italic? }] (kare cinsinden).
 * italic: anlatıcı satırı — eğik yazılır, metin `color` rengini alır.
 * Yazı canvas'a çizilir; satır değişince yeniden boyanır.
 * Üst üste binen satırlar (anlatıcı + replik, aynı anda konuşan iki oyuncu) iki sıra hâlinde gösterilir: bkz. planRows.
 *
 * Tek sıraya sığmayan satır iki sıraya sarılır; o da yetmezse konuşmayla değişen sayfalara bölünür (bkz. pageLines).
 *
 * Görünüm seçenekleri (hiçbiri yoksa ve bütün satırlar tek sıraya sığıyorsa eski çizim, aynı pikseller): box, speaker, maxLines, size, position, font, color, stroke,
 * shadow, background, uppercase. Biri bile verilirse satırlar sarılır ve levha kadraja göre boyutlanır: bkz. layout, paintStyled.
 */
export class Subtitles extends THREE.Mesh {
  constructor(lines, { aspect = 16 / 9, y = -0.76, font = '700 62px Inter', height = 0.3, style = {}, ...look } = {}) {
    const given = Object.fromEntries(SUBTITLE_KEYS.filter((k) => look[k] !== undefined).map((k) => [k, look[k]]));
    const plain = context2d(document.createElement('canvas')), oneRow = (l) => { plain.font = l.italic ? `italic ${style.font ?? font}` : style.font ?? font; return plain.measureText((l.speaker ? `${l.speaker}:  ` : '') + l.text).width + 90 <= 1600; };
    const S = Object.keys(given).length || !lines.every(oneRow) ? styledSubtitles(subtitleOptions(given) ?? {}, { aspect, y, font: style.font ?? font, height, style }) : null;
    if (S) lines = pageLines(lines, (l) => { const L = layoutStyled(S, l); return L.fits && L.shrink >= 0.8; });
    const canvas = document.createElement('canvas');
    canvas.hi = pixelScale; canvas.width = Math.round((S?.W ?? 1600) * canvas.hi);
    canvas.height = Math.round((S?.H ?? 200) * canvas.hi);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    super(
      S ? new THREE.PlaneGeometry(S.W * S.unit, S.H * S.unit).translate(0, S.offset * S.unit, 0) : new THREE.PlaneGeometry(height * 8, height),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    Object.assign(this, { lines, canvas, tex, font: style.font ?? font, style, current: null, rowHeight: height, upper: null, plan: null, planFps: null, styled: S, isSubtitles: true });
    this.position.set(0, S?.y ?? y, 0);
    this.renderOrder = 2000;
  }
  /** Satır levhaya sığıyor mu? Döner: { fits, rows: [metin], width, max } (piksel). Denetim (vithree lint) ve çizim aynı ölçüyü kullanır. */
  layout(line) {
    if (this.styled) return layoutStyled(this.styled, line);
    const g = context2d(this.canvas);
    g.font = line.italic ? `italic ${this.font}` : this.font;
    const width = g.measureText((line.speaker ? `${line.speaker}:  ` : '') + line.text).width + 90;
    return { fits: width <= this.canvas.width / (this.canvas.hi ?? 1), rows: [line.text], width, max: this.canvas.width / (this.canvas.hi ?? 1) };
  }
  paint(line, canvas = this.canvas) {
    if (this.styled) { paintStyled(this.styled, line, canvas); return; }
    const [g, W, H] = hiCtx(canvas); // yazılımsal çizim: her sayfa yüklemesinde aynı pikseller
    g.clearRect(0, 0, W, H);
    if (!line) return;
    g.font = line.italic ? `italic ${this.font}` : this.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const label = line.speaker ? `${line.speaker}:  ` : '';
    const w = g.measureText(label + line.text).width + 90;
    const st = this.style;
    g.fillStyle = st.bg ?? 'rgba(10, 8, 28, 0.78)';
    g.beginPath(); g.roundRect(W / 2 - w / 2, H / 2 - 58, w, 116, st.radius ?? 58); g.fill();
    if (st.border) { g.lineWidth = st.borderWidth ?? 4; g.strokeStyle = st.border; g.stroke(); }
    g.textAlign = 'left';
    let x = W / 2 - (w - 90) / 2;
    if (label) { g.fillStyle = st.label ?? line.color ?? '#5fd4ff'; g.fillText(label, x, H / 2 + 3); x += g.measureText(label).width; }
    g.fillStyle = line.italic ? line.textColor ?? st.text ?? '#ffffff' : st.text ?? '#ffffff';
    g.fillText(line.text, x, H / 2 + 3);
  }
  /** Yalnız repliğin harfleri, beyaz (denetim için; çizimi etkilemez). Konuşmacı etiketi girmez: rengi oyuncunundur. */
  glyphs(line) {
    const canvas = document.createElement('canvas');
    canvas.hi = this.canvas.hi; canvas.width = this.canvas.width; canvas.height = this.canvas.height;
    if (this.styled) paintStyled(this.styled, line, canvas, true);
    else { const st = this.style; this.style = { bg: 'rgba(0, 0, 0, 0)', text: '#ffffff', label: 'rgba(0, 0, 0, 0)' }; this.paint({ ...line, textColor: '#ffffff' }, canvas); this.style = st; }
    return canvas;
  }
  /** Üst sıra: yalnızca gerektiğinde kurulan ikinci bir levha (bu nesnenin çocuğu; kendi tuvali ve dokusu vardır). */
  upperRow() {
    if (this.upper) return this.upper;
    const canvas = document.createElement('canvas');
    canvas.hi = this.canvas.hi; canvas.width = this.canvas.width; canvas.height = this.canvas.height;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    mesh.renderOrder = this.renderOrder;
    mesh.visible = false;
    this.add(mesh);
    return (this.upper = { mesh, canvas, tex, current: null });
  }
  /** Seçenekli görünümde üst sıranın kayması: o satırla aynı anda görünen en yüksek alt sıra kadar (satır boyunca sabit). */
  lift(line) {
    const S = this.styled;
    let rows = 1;
    this.lines.forEach((l, i) => { if (this.plan[i].row === 0 && l.from < line.to && l.to > line.from) rows = Math.max(rows, layoutStyled(S, l).rows.length); });
    return S.grow * (S.blockH(rows) + 16 * S.size) * S.unit;
  }
  update({ frame, fps = 30 }) {
    if (!this.plan || this.planFps !== fps) { this.plan = planRows(this.lines, fps); this.planFps = fps; }
    const at = (row) => { const i = this.lines.findIndex((l, k) => this.plan[k].row === row && frame >= this.plan[k].show && frame < l.to); return i < 0 ? null : this.lines[i]; };
    const fade = (l) => (l.page?.[0] ? 1 : smoothstep(0, 6, frame - l.from)) * (l.page && l.page[0] < l.page[1] - 1 ? 1 : 1 - smoothstep(-8, 0, frame - l.to)); // sayfalar arasında kutu sönmez, yalnız yazı değişir
    const line = at(0), above = at(1);
    if (line !== this.current) { this.current = line; this.paint(line); this.tex.needsUpdate = true; }
    this.visible = !!(line || above);
    let s = 1;
    if (line) {
      const a = fade(line);
      this.material.opacity = clamp(a);
      this.scale.setScalar((s = 0.94 + 0.06 * a));
    } else if (above) { this.material.opacity = 0; this.scale.setScalar(1); } // alt sıra boş: yalnız üst sıra çizilir
    if (above || this.upper) {
      const U = this.upperRow();
      if (above !== U.current) { U.current = above; this.paint(above, U.canvas); U.tex.needsUpdate = true; }
      U.mesh.visible = !!above;
      if (above) {
        // Üst sıra kendi ölçeğiyle belirir; alt sıranın ölçeği ona bulaşmasın diye bölünür.
        const a = fade(above);
        U.mesh.material.opacity = clamp(a);
        U.mesh.scale.setScalar((0.94 + 0.06 * a) / s);
        U.mesh.position.y = (this.styled ? this.lift(above) : this.rowHeight * 0.66) / s;
      }
    }
  }
}
