// Küçük, bağımlılıksız JSON kod düzenleyicisi. Yazı gerçek bir <textarea>'dadır (geri alma, seçim, IME, erişilebilirlik
// tarayıcıdan gelir); renkli kopyası hemen altında bir <pre> içinde durur. İkisi de içerik kadar büyür ve aynı
// kaydırma kabının içindedir: kaydırmayı eşlemeye gerek kalmaz, satır numaraları da onlarla birlikte kayar.
// Programla yapılan her değişiklik execCommand('insertText') ile yazılır: tarayıcının geri alma yığını bozulmaz.
import { tokenize, highlight, lineStarts, lineOf, diffRange } from './json-tools.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PAIRS = { '{': '}', '[': ']', '"': '"' };
const TAB = 2, PAD = 12; // girinti genişliği (boşluk) ve yazının sol boşluğu (px; studio.css ile aynı)

/**
 * @param {HTMLElement} root
 * @param {{ onChange?: (text: string) => void, onCursor?: (offset: number) => void,
 *           complete?: (text: string, offset: number) => null | { items: { label: any, detail?: string, kind?: string }[], from: number, to: number, apply: (item: any) => { text: string, caret?: number } },
 *           hover?: (text: string, offset: number) => null | { title: string, text: string } }} hooks
 */
export function createEditor(root, hooks = {}) {
  root.innerHTML = `
    <div class="ed-scroll">
      <div class="ed-gutter" aria-hidden="true"></div>
      <div class="ed-code">
        <div class="ed-bands"></div>
        <pre class="ed-hl" aria-hidden="true"></pre>
        <div class="ed-notes" aria-hidden="true"></div>
        <textarea spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" wrap="off" aria-label="Film JSON"></textarea>
      </div>
    </div>
    <div class="ed-pop" hidden><div class="ed-pop-list" role="listbox"></div><div class="ed-pop-doc"></div></div>
    <div class="ed-tip" hidden></div>
    <span class="ed-ruler" aria-hidden="true">${'0'.repeat(100)}</span>`;
  const scroll = root.querySelector('.ed-scroll'), gutter = root.querySelector('.ed-gutter'), bands = root.querySelector('.ed-bands');
  const pre = root.querySelector('.ed-hl'), notes = root.querySelector('.ed-notes'), ta = root.querySelector('textarea');
  const pop = root.querySelector('.ed-pop'), popList = root.querySelector('.ed-pop-list'), popDoc = root.querySelector('.ed-pop-doc'), tip = root.querySelector('.ed-tip');
  const ruler = root.querySelector('.ed-ruler');

  let starts = [0], lines = 1, marks = { step: null, errors: [] }, gutterKey = '';
  let lh = 19, cw = 7.5;
  const measure = () => {
    const h = parseFloat(getComputedStyle(pre).lineHeight), w = ruler.getBoundingClientRect().width / 100;
    if (h > 0) lh = h;
    if (w > 0) cw = w;
  };

  // Sekme karakteri TAB sütun genişliğindedir: görsel sütun ↔ dizin dönüşümü.
  const lineText = (l) => ta.value.slice(starts[l], l + 1 < starts.length ? starts[l + 1] - 1 : ta.value.length);
  const visual = (text, col) => { let v = 0; for (let i = 0; i < col; i++) v += text[i] === '\t' ? TAB - (v % TAB) : 1; return v; };
  const indexAt = (text, vcol) => { let v = 0, i = 0; for (; i < text.length; i++) { const w = text[i] === '\t' ? TAB - (v % TAB) : 1; if (v + w / 2 > vcol) break; v += w; } return i; };
  const place = (offset) => { const l = lineOf(starts, offset); return { line: l, x: PAD + visual(lineText(l), offset - starts[l]) * cw, y: l * lh }; };

  // ── Çizim ──
  function paint() {
    const text = ta.value;
    starts = lineStarts(text); lines = starts.length;
    pre.innerHTML = highlight(text, tokenize(text));
    drawGutter(); drawMarks();
  }
  function drawGutter() {
    const errs = new Set(marks.errors.flatMap((e) => { const out = []; for (let l = e.line; l <= (e.lineEnd ?? e.line); l++) out.push(l); return out; }));
    const [s0, s1] = marks.step ?? [-1, -2];
    const key = `${lines}|${s0}|${s1}|${[...errs].join(',')}`;
    if (key === gutterKey) return;
    gutterKey = key;
    let html = '';
    for (let l = 0; l < lines; l++) html += `<i class="${errs.has(l) ? 'flaw' : l >= s0 && l <= s1 ? 'now' : ''}">${l + 1}</i>`;
    gutter.innerHTML = html;
  }
  function drawMarks() {
    let b = '', n = '';
    if (marks.step && marks.step[0] < lines) b += `<i class="step" style="top:${marks.step[0] * lh}px;height:${(Math.min(lines - 1, marks.step[1]) - marks.step[0] + 1) * lh}px"></i>`;
    for (const e of marks.errors) {
      if (e.line >= lines) continue;
      const end = Math.min(lines - 1, e.lineEnd ?? e.line);
      b += `<i class="flaw" style="top:${e.line * lh}px;height:${(end - e.line + 1) * lh}px"></i>`;
      const text = lineText(e.line);
      if (e.col != null) b += `<i class="at" style="top:${e.line * lh}px;left:${PAD + visual(text, e.col) * cw}px;width:${cw}px;height:${lh}px"></i>`;
      // İleti satırın sonuna yazılır (satırları kaydırmadan): "error lens" biçimi.
      n += `<span style="top:${e.line * lh}px;left:${PAD + (visual(text, text.length) + 2) * cw}px">${esc(e.message)}</span>`;
    }
    bands.innerHTML = b; notes.innerHTML = n;
  }

  // ── Programla yazma: geri alma yığınını koruyarak ──
  let scripted = false; // programla yazarken 'input' olayı tamamlama penceresini açmasın
  function insert(text, selectFrom, selectTo, suggest = false) {
    ta.focus({ preventScroll: true });
    let done = false;
    scripted = true;
    try {
      try { done = text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text); } catch { done = false; }
      if (!done) { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text })); }
    } finally { scripted = false; }
    if (selectFrom != null) ta.setSelectionRange(selectFrom, selectTo ?? selectFrom);
    revealCaret(); cursorMoved();
    if (suggest) openPop(false);
  }
  function replaceRange(from, to, text, caret) {
    if (from === to && text === '') { if (caret != null) ta.setSelectionRange(caret, caret); return; }
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(from, to);
    insert(text, caret ?? from + text.length);
  }
  /** Bütün metni değiştirir; yalnızca farklı olan orta bölüm yeniden yazılır. quiet: odak ve geri alma yığınına dokunmadan (diskten yenileme). */
  function setValue(text, { caret, quiet = false } = {}) {
    if (text === ta.value) { if (caret != null) ta.setSelectionRange(caret, caret); return; }
    closePop();
    if (quiet || ta.readOnly) {
      const at = Math.min(ta.selectionStart, text.length), top = scroll.scrollTop;
      ta.value = text; ta.setSelectionRange(caret ?? at, caret ?? at);
      paint(); scroll.scrollTop = top;
      return;
    }
    const d = diffRange(ta.value, text);
    replaceRange(d.from, d.to, d.insert, caret);
  }

  // ── Kaydırma: imleç ve satır aralıkları görünür kalsın ──
  function revealCaret() {
    const o = ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd, p = place(o), g = gutter.offsetWidth;
    if (p.y < scroll.scrollTop) scroll.scrollTop = p.y - lh;
    else if (p.y + lh > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = p.y + lh * 2 - scroll.clientHeight;
    const x = p.x + g;
    if (x - PAD < scroll.scrollLeft + g) scroll.scrollLeft = Math.max(0, x - g - PAD * 4);
    else if (x + cw * 2 > scroll.scrollLeft + scroll.clientWidth) scroll.scrollLeft = x + cw * 6 - scroll.clientWidth;
  }
  function revealLines(l0, l1) {
    const top = l0 * lh, bottom = (l1 + 1) * lh, h = scroll.clientHeight;
    if (top >= scroll.scrollTop + lh && bottom <= scroll.scrollTop + h - lh) return;
    scroll.scrollTo({ top: Math.max(0, bottom - top > h - lh * 4 ? top - lh * 2 : (top + bottom) / 2 - h / 2), behavior: 'auto' });
  }

  // ── Tamamlama penceresi ──
  let popState = null; // { items, active, from, to, apply }
  function closePop() { if (popState) { popState = null; pop.hidden = true; } }
  function drawPop() {
    const { items, active } = popState;
    popList.innerHTML = items.map((it, i) => `<div class="${i === active ? 'active' : ''}" role="option" data-i="${i}"><b>${esc(typeof it.label === 'string' ? it.label : JSON.stringify(it.label))}</b><span>${esc(it.kind ?? '')}</span></div>`).join('');
    popDoc.textContent = items[active]?.detail ?? '';
    popDoc.hidden = !items[active]?.detail;
    popList.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }
  function openPop(manual) {
    if (ta.readOnly || !hooks.complete || ta.selectionStart !== ta.selectionEnd) return closePop();
    let res = null;
    try { res = hooks.complete(ta.value, ta.selectionStart, manual); } catch (e) { console.warn('completion failed', e); }
    if (!res || !res.items.length) return closePop();
    popState = { ...res, active: 0 };
    pop.hidden = false;
    drawPop();
    // İmlecin altına, sığmazsa üstüne; düzenleyicinin dışına taşmaz.
    const p = place(res.from), box = root.getBoundingClientRect(), sb = scroll.getBoundingClientRect();
    const x = sb.left - box.left + gutter.offsetWidth + p.x - scroll.scrollLeft, y = sb.top - box.top + p.y - scroll.scrollTop;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(4, Math.min(box.width - w - 4, x - 6))}px`;
    pop.style.top = `${y + lh + h + 4 > box.height && y - h - 2 > 0 ? y - h - 2 : y + lh + 2}px`;
  }
  function acceptPop(i = popState.active) {
    const st = popState, item = st.items[i];
    closePop();
    if (!item) return;
    const r = st.apply(item);
    replaceRange(st.from, st.to, r.text, r.caret != null ? st.from + r.caret : undefined);
    if (r.again) requestAnimationFrame(() => openPop(true)); // anahtardan sonra: değer seçenekleri
  }
  popList.addEventListener('mousedown', (e) => {
    e.preventDefault(); // odak düzenleyicide kalsın
    const i = e.target.closest('[data-i]')?.dataset.i;
    if (i != null) acceptPop(+i);
  });

  // ── Fare ile üzerinde durunca alan açıklaması ──
  let tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tip.hidden = true; };
  ta.addEventListener('mousemove', (e) => {
    hideTip();
    if (!hooks.hover || e.buttons) return;
    const cx = e.clientX, cy = e.clientY;
    tipTimer = setTimeout(() => {
      const r = ta.getBoundingClientRect(), l = Math.floor((cy - r.top) / lh);
      if (l < 0 || l >= lines) return;
      const text = lineText(l), vcol = (cx - r.left - PAD) / cw;
      if (vcol < 0 || vcol > visual(text, text.length)) return;
      let info = null;
      try { info = hooks.hover(ta.value, starts[l] + Math.min(text.length, Math.floor(indexAt(text, vcol + 0.5)))); } catch { info = null; }
      if (!info) return;
      tip.innerHTML = `<b>${esc(info.title)}</b>${info.type ? `<i>${esc(info.type)}</i>` : ''}<span>${esc(info.text)}</span>`;
      tip.hidden = false;
      const box = root.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const top = r.top + (l + 1) * lh + 4 - box.top;
      tip.style.left = `${Math.max(4, Math.min(box.width - w - 4, cx - box.left - 20))}px`;
      tip.style.top = `${top + h > box.height ? r.top + l * lh - h - 4 - box.top : top}px`;
    }, 350);
  });
  ta.addEventListener('mouseleave', hideTip);
  scroll.addEventListener('scroll', () => { hideTip(); closePop(); }, { passive: true });

  // ── Klavye ──
  const inString = (offset) => {
    // JSON dizgisi satır atlamaz: satırın başından imlece kadar tırnakları saymak yeter.
    const from = ta.value.lastIndexOf('\n', offset - 1) + 1;
    let open = false;
    for (let i = from; i < offset; i++) { const c = ta.value[i]; if (c === '\\' && open) i++; else if (c === '"') open = !open; }
    return open;
  };
  function indentLines(out) {
    const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
    const l0 = lineOf(starts, a), l1 = lineOf(starts, b > a && v[b - 1] === '\n' ? b - 1 : b);
    const from = starts[l0], to = l1 + 1 < starts.length ? starts[l1 + 1] - 1 : v.length;
    const rows = v.slice(from, to).split('\n');
    let first = 0, total = 0;
    const next = rows.map((row, i) => {
      if (!out) { if (i === 0) first = TAB; total += TAB; return ' '.repeat(TAB) + row; }
      const cut = row.startsWith('\t') ? 1 : Math.min(TAB, /^ */.exec(row)[0].length);
      if (i === 0) first = -cut; total -= cut;
      return row.slice(cut);
    }).join('\n');
    if (!total) return;
    ta.setSelectionRange(from, to);
    insert(next, Math.max(from, a + first), Math.max(from, b + total));
  }
  ta.addEventListener('keydown', (e) => {
    hideTip();
    if (e.isComposing) return;
    const mod = e.metaKey || e.ctrlKey;
    if (popState) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = popState.items.length; popState.active = (popState.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawPop(); return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && !mod && !e.shiftKey) { e.preventDefault(); acceptPop(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') closePop();
    }
    if (e.ctrlKey && !e.metaKey && e.code === 'Space') { e.preventDefault(); openPop(true); return; }
    if (e.key === 'Escape') { e.preventDefault(); ta.blur(); return; } // oynatıcının kısayolları yeniden çalışsın
    if (ta.readOnly || mod || e.altKey) return;
    const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey || a !== b) indentLines(e.shiftKey);
      else insert(' '.repeat(TAB - (visual(lineText(lineOf(starts, a)), a - starts[lineOf(starts, a)]) % TAB)));
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const l = lineOf(starts, a), ind = /^[ \t]*/.exec(v.slice(starts[l], a))[0];
      const before = v.slice(starts[l], a).trimEnd().at(-1), after = v[b];
      const opens = before === '{' || before === '[';
      if (opens && (after === '}' || after === ']')) insert(`\n${ind}${' '.repeat(TAB)}\n${ind}`, a + 1 + ind.length + TAB);
      else insert(`\n${ind}${opens ? ' '.repeat(TAB) : ''}`);
      return;
    }
    if (e.key === 'Backspace' && a === b && a > 0 && PAIRS[v[a - 1]] === v[a] && !(v[a] === '"' && inString(a - 1))) {
      e.preventDefault(); ta.setSelectionRange(a - 1, a + 1); insert(''); return;
    }
    if (e.key.length !== 1) return;
    const str = inString(a);
    // Kapanışı yeniden yazmak: var olanın üzerinden atlar.
    if (a === b && v[a] === e.key && (((e.key === '}' || e.key === ']') && !str) || (e.key === '"' && str && v[a - 1] !== '\\'))) { e.preventDefault(); ta.setSelectionRange(a + 1, a + 1); closePop(); return; }
    if (PAIRS[e.key] && !str) {
      const next = v[b];
      if (a !== b && e.key !== '"') { e.preventDefault(); const mid = v.slice(a, b); insert(e.key + mid + PAIRS[e.key], a + 1, b + 1); return; }
      // Açılış, ardından boşluk / kapanış geliyorsa çiftiyle yazılır; tırnak, başka bir dizginin hemen önünde de (yeni anahtar eklerken).
      if (a === b && (next === undefined || /[\s,}\]:]/.test(next) || (e.key === '"' && next === '"'))) { e.preventDefault(); insert(e.key + PAIRS[e.key], a + 1, a + 1, true); return; }
    }
  });
  ta.addEventListener('input', (e) => {
    paint();
    hooks.onChange?.(ta.value);
    revealCaret();
    if (scripted) { closePop(); return; }
    const typed = e.inputType === 'insertText' || e.inputType === 'insertCompositionText';
    if (typed || (popState && e.inputType?.startsWith('delete'))) openPop(false); else closePop();
    cursorMoved();
  });
  let lastCursor = -1;
  function cursorMoved() {
    const o = ta.selectionStart;
    if (o === lastCursor) return;
    lastCursor = o;
    hooks.onCursor?.(o);
  }
  ta.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) { revealCaret(); cursorMoved(); } });
  ta.addEventListener('mouseup', () => setTimeout(cursorMoved));
  ta.addEventListener('focus', () => setTimeout(cursorMoved));
  ta.addEventListener('blur', () => { closePop(); hideTip(); });

  const ro = new ResizeObserver(() => { const a = lh, b = cw; measure(); if (a !== lh || b !== cw) drawMarks(); });
  ro.observe(pre);
  measure(); paint();
  document.fonts?.ready.then(() => { measure(); drawMarks(); });

  return {
    textarea: ta,
    get value() { return ta.value; },
    get cursor() { return ta.selectionStart; },
    setValue, replaceRange,
    setCursor(offset, reveal = true) { ta.setSelectionRange(offset, offset); lastCursor = offset; if (reveal) revealCaret(); },
    hasFocus: () => document.activeElement === ta,
    focus: () => ta.focus({ preventScroll: true }),
    setReadOnly(on) { ta.readOnly = on; root.classList.toggle('readonly', on); },
    /** step: [ilkSatır, sonSatır] | null; errors: [{ line, lineEnd?, col?, message }] — satırlar 0'dan başlar. */
    setMarks(next) { marks = { step: next.step ?? null, errors: next.errors ?? [] }; drawGutter(); drawMarks(); },
    revealLines, closePop,
    lineOfOffset: (offset) => lineOf(starts, offset),
    refresh() { measure(); drawMarks(); },
    destroy() { ro.disconnect(); root.innerHTML = ''; },
  };
}
