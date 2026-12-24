// Stüdyo zaman çizelgesi: kompozisyonun yayınladığı veriyi (senaryo adımları, çekimler, replikler; reklam blokları)
// satır satır çizer. Yalnızca hangi karenin gösterileceğini seçer; çizimin kendisine dokunmaz.
// Senaryo filmlerinde adım blokları doğrudan düzenlenir: sağ kenar sürüklenince adımın süresi (`for`; Alt ile ardındaki
// bekleme, `gap`), bloğun kendisi sürüklenince sahne içindeki sırası değişir. Değişikliği çizelge yazmaz: `edit` kancaları
// (düzenleyici modeli) yazar; burada yalnızca hayalet ve yeni zaman gösterilir.
import { retimeValue, dropIndex } from './edits.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clock = (t) => (t >= 60 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}` : `${t.toFixed(2)} s`);

/** Bir zamanın içine düştüğü ilk kare: adım o karede başlamış olur (çekim kesmesi dahil). */
export const frameAt = (t, fps, last) => Math.max(0, Math.min(last, Math.ceil(t * fps - 1e-6)));

const shotName = (spec) => (typeof spec === 'string' ? spec : spec?.type ?? 'full');
const promoText = (b) => {
  const v = [b.title, b.headline, b.lines, b.quote, b.value, b.text, b.label, b.kicker, b.button, b.before?.title].find((x) => x != null && x !== '');
  return v == null ? '' : [].concat(v).join(' / ');
};

/**
 * Kompozisyondan zaman çizelgesi modelini çıkarır.
 * segments: ↑/↓ ile gezilen, `L` ile döngüye alınan parçalar (senaryoda adım, reklamda sahne; kod kompozisyonunda yok).
 * rows: çizilecek satırlar; her öğe { t0, t1, text, tip, seg?, color?, cls? }.
 */
export function describe(comp) {
  const fps = comp.fps, frames = comp.durationInFrames, last = frames - 1, duration = frames / fps;
  const rows = [], marks = [];
  let segments = [], kind = 'code', unit = 'second';
  const seal = (list) => list.forEach((s, i) => {
    s.f0 = frameAt(s.t0, fps, last);
    const next = list.slice(i + 1).find((n) => frameAt(n.t0, fps, last) > s.f0);
    s.f1 = next ? frameAt(next.t0, fps, last) - 1 : last;
  });

  const sp = comp.screenplay;
  if (sp?.steps?.length) {
    kind = 'film'; unit = 'step';
    const multi = sp.scenes.length > 1;
    segments = sp.steps.map((st) => ({ t0: st.t, t1: st.t1, tag: multi ? `${st.scene}.${st.index}` : String(st.index), label: st.label, shot: st.shot, scene: st.scene, index: st.index }));
    seal(segments);
    if (multi) rows.push({ key: 'scenes', label: 'scenes', items: sp.scenes.map((C, i) => ({ t0: C.start, t1: C.end, text: `<b>scene ${i + 1}</b>${C.via ? ` ${esc(C.via)}` : ''}`, tip: `Scene ${i + 1}${C.via ? ` · enters with ${C.via}` : ''}`, cls: i % 2 ? 'alt' : '' })) });
    rows.push({ key: 'shots', label: 'shots', items: sp.scenes.flatMap((C) => C.shots.map((s) => ({ t0: s.t, t1: s.t1, text: esc(shotName(s.spec)), tip: `Shot ${shotName(s.spec)}${s.via ? ` · via ${typeof s.via === 'string' ? s.via : 'move'}` : ''}` }))) });
    rows.push({ key: 'steps', label: 'steps', items: segments.map((s, i) => ({ t0: s.t0, t1: s.t1, seg: i, text: `<b>${s.tag}</b>${esc(s.label)}`, tip: `Step ${s.tag} · ${s.label}`, cls: s.t1 - s.t0 < 1e-6 ? 'instant' : '' })) });
    const lines = sp.scenes.flatMap((C) => [
      ...C.titles.map((x) => ({ t0: x.t, t1: x.t + x.dur, text: `<b>title</b>${esc(x.text)}`, tip: `Title “${x.text}”${x.sub ? ` — ${x.sub}` : ''}`, cls: 'title' })),
      ...C.subtitles.map((x) => ({ t0: x.t0, t1: x.t1, text: `<b>${esc(x.speaker)}</b>${esc(x.text)}`, tip: `${x.speaker}: “${x.text}”`, color: x.color })),
    ]).sort((a, b) => a.t0 - b.t0);
    if (lines.length) rows.push({ key: 'lines', label: 'lines', items: lines });
    for (const [name, t] of Object.entries(sp.marks ?? {})) marks.push({ t, name });
  } else if (comp.promo?.blocks?.length) {
    kind = 'promo'; unit = 'scene';
    segments = comp.promo.blocks.map((b, i) => ({ t0: b.t0, t1: b.t1, tag: String(i + 1), label: [b.type, promoText(b)].filter(Boolean).join(' · '), type: b.type, text: promoText(b) }));
    seal(segments);
    rows.push({ key: 'steps', label: 'scenes', items: segments.map((s, i) => ({ t0: s.t0, t1: s.t1, seg: i, text: `<b>${esc(s.type)}</b>${esc(s.text)}`, tip: `Scene ${s.tag} · ${s.label}`, cls: `type-${s.type}` })) });
  }
  return { kind, unit, fps, frames, last, duration, rows, segments, marks };
}

/** Kareye denk gelen parçanın sırası (yoksa -1): başlangıcı o kareden sonra olmayan son parça. */
export const segmentAt = (model, frame) => model.segments.findLastIndex((s) => s.f0 <= frame);

const TICKS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];

/**
 * Zaman çizelgesini kurar. onSeek(kare): sürüklerken; onJump(kare, parçaSırası): bir bloğa tıklanınca.
 * edit (isteğe bağlı): { can() → null | neden, timing(k) → stepTiming, retime(k, 'for' | 'gap', sn) → bool, reorder(k, sıra) → bool }.
 * Dönen nesne: update(kare), setLoop({f0,f1}|null), zoomBy(çarpan), fit(), destroy().
 */
export function createTimeline(root, model, { onSeek, onJump, zoom: zoom0 = 1, edit = null }) {
  const { frames, fps, last, duration } = model;
  root.innerHTML = `
    <div class="tl-gutter"><div class="tl-g ruler"></div>${model.rows.map((r) => `<div class="tl-g ${r.key}">${r.label}</div>`).join('')}</div>
    <div class="tl-view" tabindex="-1"><div class="tl-inner">
      <div class="tl-row ruler"><div class="tl-played"></div><div class="tl-loop" hidden></div><div class="tl-ticks"></div></div>
      ${model.rows.map((r) => `<div class="tl-row ${r.key}">${r.items.map((it, i) => `<i class="${it.cls ?? ''}" data-row="${r.key}" data-i="${i}" style="left:${(it.t0 / duration) * 100}%;width:max(3px,calc(${((it.t1 - it.t0) / duration) * 100}% - 1px));${it.color ? `--c:${esc(it.color)}` : ''}">${it.text}</i>`).join('')}</div>`).join('')}
      <div class="tl-drop" hidden></div>
      <div class="tl-head"><span></span></div>
    </div></div>
    <div class="tl-tip" hidden></div>`;
  root.classList.toggle('bare', !model.rows.length);
  const film = !!edit && model.kind === 'film'; // tutamaklar yalnızca senaryo filmlerinde
  root.classList.toggle('editable', film);
  const view = root.querySelector('.tl-view'), inner = root.querySelector('.tl-inner'), ticks = root.querySelector('.tl-ticks');
  const head = root.querySelector('.tl-head'), dropEl = root.querySelector('.tl-drop'), played = root.querySelector('.tl-played'), loopEl = root.querySelector('.tl-loop'), tip = root.querySelector('.tl-tip');
  const rowEls = model.rows.map((r) => [...root.querySelectorAll(`.tl-row.${r.key} > i`)]);
  const nowIdx = model.rows.map(() => -1);
  let zoom = zoom0, frame = 0, tickStep = 0;

  // Cetvel: işaretler arası en az ~64 px kalacak en küçük adım; dar bloklar yazısız kalır.
  function layout() {
    inner.style.width = `${zoom * 100}%`;
    const w = inner.getBoundingClientRect().width;
    if (!w) return;
    const step = TICKS.find((s) => (s / duration) * w >= 64) ?? TICKS.at(-1);
    if (step !== tickStep || ticks.dataset.w !== String(Math.round(w))) {
      tickStep = step; ticks.dataset.w = String(Math.round(w));
      const minor = step / (step === 0.2 || step === 2 ? 2 : 5);
      let html = '';
      for (let k = 0; k * minor <= duration + 1e-6; k++) {
        const t = k * minor, major = k % Math.round(step / minor) === 0;
        html += `<u class="${major ? 'major' : ''}" style="left:${(t / duration) * 100}%">${major && (1 - t / duration) * w > 30 ? `<em>${t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : `${+t.toFixed(1)}s`}</em>` : ''}</u>`;
      }
      html += model.marks.map((m) => `<b class="tl-mark" data-mark="${esc(m.name)}" data-t="${m.t}" style="left:${(m.t / duration) * 100}%"></b>`).join('');
      ticks.innerHTML = html;
    }
    model.rows.forEach((r, k) => r.items.forEach((it, i) => rowEls[k][i].classList.toggle('tiny', ((it.t1 - it.t0) / duration) * w < 22)));
    follow(false);
  }

  // Yakınlaştırılmış çizelgede oynatma başlığı görünür kalsın.
  function follow(smooth) {
    if (zoom <= 1) return;
    const x = (frame / frames) * inner.offsetWidth, l = view.scrollLeft, w = view.clientWidth;
    if (x < l + 24 || x > l + w - 24) view.scrollTo({ left: Math.max(0, x - (smooth ? 60 : w / 2)), behavior: 'auto' });
  }

  function update(f) {
    frame = f;
    const p = `${(f / frames) * 100}%`, t = f / fps;
    head.style.left = p; played.style.width = p;
    model.rows.forEach((r, k) => {
      // Adım satırında geçerli parça kare ile bulunur (sıfır süreli adımlar da doğru işaretlensin); diğerlerinde zamanla.
      const i = r.key === 'steps' ? segmentAt(model, f) : r.items.findLastIndex((it) => it.t0 <= t + 1e-6 && t < it.t1 - 1e-6);
      if (i === nowIdx[k]) return;
      rowEls[k][nowIdx[k]]?.classList.remove('now');
      rowEls[k][i]?.classList.add('now');
      nowIdx[k] = i;
    });
    follow(true);
  }

  function setLoop(range) {
    loopEl.hidden = !range;
    if (!range) return;
    loopEl.style.left = `${(range.f0 / frames) * 100}%`;
    loopEl.style.width = `${((range.f1 + 1 - range.f0) / frames) * 100}%`;
  }

  const frameOf = (clientX) => {
    const r = inner.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((clientX - r.left) / r.width) * frames)));
  };

  // Tıklama bir bloğun başına atlar; sürükleme (ya da cetvele basmak) kare kare gezdirir.
  // Senaryo filminde adım bloğunu sürüklemek onu düzenler: sağ kenar → süre, gövde → sıra. Esc vazgeçer.
  const HINT = 'drag to move it · drag its right edge to change its length (alt: the pause after it)';
  const rawFrame = (clientX) => { const r = inner.getBoundingClientRect(); return Math.round(((clientX - r.left) / r.width) * frames); };
  let drag = null;
  function showTip(html, clientX, el) {
    if (tip.dataset.for !== html) { tip.innerHTML = html; tip.dataset.for = html; }
    tip.hidden = false;
    const box = root.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = `${Math.max(4, Math.min(box.width - w - 4, clientX - box.left - w / 2))}px`;
    tip.style.bottom = `${box.bottom - el.getBoundingClientRect().top + 6}px`;
  }
  /** Hayaleti siler: blok ve ardındakiler eski yerine döner. */
  function clearGhost(d) {
    if (!d?.live) return;
    d.item.style.width = d.width0; d.item.style.transform = '';
    d.item.classList.remove('ghost', 'lift');
    for (const el of d.after ?? []) el.style.transform = '';
    dropEl.hidden = true;
    root.classList.remove('editing-step');
  }
  const onKey = (e) => {
    if (e.key !== 'Escape' || !drag) return;
    e.preventDefault(); e.stopPropagation();
    clearGhost(drag); drag = null; hideTip();
    removeEventListener('keydown', onKey, true);
  };
  /** Sürükleme eşiği aşıldı: düzenleme mümkünse hayalet başlar, değilse nedeni gösterilir. */
  function begin(d, e) {
    const why = edit.can(), s = model.segments[d.k];
    const timing = !why && d.mode === 'resize' ? edit.timing(d.k) : null;
    if (why || (d.mode === 'resize' && !timing)) { d.blocked = why ?? 'This step cannot be retimed here'; showTip(`<b>${esc(d.blocked)}</b>`, e.clientX, d.item); return; }
    d.live = true; d.timing = timing; d.width0 = d.item.style.width;
    d.item.classList.add('ghost');
    root.classList.add('editing-step');
    if (d.mode === 'resize') {
      // Ardından gelen her şey (bütün satırlarda) bloğun sonuyla birlikte kayar.
      d.after = model.rows.flatMap((r, k) => r.items.map((it, i) => (it.t0 >= s.t1 - 1e-6 && rowEls[k][i] !== d.item ? rowEls[k][i] : null)).filter(Boolean));
      d.after.push(...ticks.querySelectorAll('.tl-mark'));
      d.after = d.after.filter((el) => !el.dataset.mark || +el.dataset.t >= s.t1 - 1e-6);
    } else {
      d.item.classList.add('lift');
      d.sibs = model.segments.map((x, i) => (x.scene === s.scene ? i : -1)).filter((i) => i >= 0);
      d.others = d.sibs.filter((i) => i !== d.k);
      d.from = d.sibs.indexOf(d.k); d.to = d.from;
    }
    addEventListener('keydown', onKey, true);
  }
  function live(d, e) {
    const s = model.segments[d.k], W = inner.getBoundingClientRect().width;
    if (d.mode === 'resize') {
      const key = e.altKey ? 'gap' : 'for';
      const F = Math.max(key === 'gap' ? d.timing.minGap : d.timing.minFor, rawFrame(e.clientX)), dt = F / fps - s.t1;
      d.key = key; d.F = F; d.dt = dt; d.value = retimeValue(d.timing, key, F, fps, s.t1);
      d.item.style.width = `max(3px, calc(${((F / fps - s.t0) / duration) * 100}% - 1px))`;
      for (const el of d.after) el.style.transform = `translateX(${(dt / duration) * W}px)`;
      dropEl.hidden = false; dropEl.style.left = `${(F / fps / duration) * 100}%`;
      showTip(`<b>step ${esc(s.tag)} · ${key === 'for' ? 'lasts' : 'pause after it'} ${d.value.toFixed(2)} s</b><span>ends at ${clock(F / fps)} · frame ${F} · film ${dt < 0 ? '−' : '+'}${Math.abs(dt).toFixed(2)} s</span><span class="how">${key === 'for' ? 'writes "for" · hold alt for the pause after it ("gap")' : 'writes "gap"'} · esc cancels</span>`, e.clientX, d.item);
    } else {
      const r = inner.getBoundingClientRect(), t = ((e.clientX - r.left) / r.width) * duration, seg = model.segments;
      const p = dropIndex(d.others.map((i) => (seg[i].t0 + seg[i].t1) / 2), t);
      d.to = p;
      d.item.style.transform = `translateX(${e.clientX - d.x}px)`;
      const edge = p === d.from ? null : p < d.from ? seg[d.others[p]].t0 : seg[d.others[p - 1]].t1;
      const start = edge == null ? s.t0 : p < d.from ? edge : edge - (s.t1 - s.t0);
      dropEl.hidden = edge == null;
      if (edge != null) dropEl.style.left = `${(edge / duration) * 100}%`;
      const where = seg[d.sibs[p]].tag;
      showTip(edge == null ? `<b>step ${esc(s.tag)}</b><span>drag it past another step to move it${seg.some((x) => x.scene !== s.scene) ? ' within its scene' : ''} · esc cancels</span>`
        : `<b>step ${esc(s.tag)} → ${esc(where)}</b><span>will start at ${clock(Math.max(0, start))} · frame ${frameAt(Math.max(0, start), fps, last)}</span><span class="how">esc cancels</span>`, e.clientX, d.item);
    }
  }
  view.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const item = e.target.closest('.tl-row > i'), mark = e.target.closest('.tl-mark');
    drag = { x: e.clientX, item, mark, scrub: !item && !mark, mode: null, k: -1 };
    if (film && item?.dataset.row === 'steps') {
      const r = item.getBoundingClientRect();
      drag.k = +item.dataset.i;
      drag.mode = e.clientX >= r.right - Math.min(6, r.width / 2) ? 'resize' : 'move';
    }
    view.setPointerCapture(e.pointerId);
    hideTip();
    if (drag.scrub) { root.classList.add('scrubbing'); onSeek(frameOf(e.clientX)); }
    e.preventDefault();
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag) return hover(e);
    if (drag.mode) { // adım bloğu: düzenleme hareketi (gezdirme değil)
      if (!drag.live && !drag.blocked && Math.abs(e.clientX - drag.x) > 3) begin(drag, e);
      if (drag.live) live(drag, e);
      return;
    }
    if (!drag.scrub && Math.abs(e.clientX - drag.x) > 3) { drag.scrub = true; root.classList.add('scrubbing'); }
    if (drag.scrub) onSeek(frameOf(e.clientX));
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    root.classList.remove('scrubbing');
    removeEventListener('keydown', onKey, true);
    if (d.live || d.blocked) {
      hideTip();
      let done = false;
      if (d.live && e.type !== 'pointercancel') {
        if (d.mode === 'resize' && Math.abs(d.dt ?? 0) > 1e-4) done = edit.retime(d.k, d.key, d.value);
        else if (d.mode === 'move' && d.to !== d.from) done = edit.reorder(d.k, d.to);
      }
      // Yazıldıysa hayalet, film yeniden kurulana dek yerinde kalır (çizelge o zaman baştan çizilir).
      if (done) { dropEl.hidden = true; root.classList.remove('editing-step'); } else clearGhost(d);
      return;
    }
    if (e.type === 'pointercancel' || d.scrub) return;
    if (d.mark) return onJump(frameAt(+d.mark.dataset.t, fps, last), -1);
    const row = model.rows.find((r) => r.key === d.item.dataset.row), it = row.items[+d.item.dataset.i];
    onJump(it.seg != null ? model.segments[it.seg].f0 : frameAt(it.t0, fps, last), it.seg ?? -1);
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
  view.addEventListener('pointerleave', hideTip);

  // İpucu balonu: bloğun tam metni, başladığı an ve kare aralığı.
  function hover(e) {
    const el = e.target.closest?.('.tl-row > i, .tl-mark');
    if (!el) return hideTip();
    let html;
    if (el.dataset.mark) html = `<b>mark “${esc(el.dataset.mark)}”</b><span>${clock(+el.dataset.t)}</span>`;
    else {
      const it = model.rows.find((r) => r.key === el.dataset.row).items[+el.dataset.i];
      const f0 = frameAt(it.t0, fps, last), f1 = Math.max(f0, frameAt(it.t1, fps, last) - 1);
      html = `<b>${esc(it.tip)}</b><span>${clock(it.t0)} · frames ${f0}–${f1} · ${(it.t1 - it.t0).toFixed(2)} s</span>`;
      // Adım bloklarında: nasıl sürüklenir, ya da neden sürüklenemez (reklam, kod, salt okunur film).
      if (edit && it.seg != null) html += `<span class="how">${esc(edit.can() ?? HINT)}</span>`;
    }
    showTip(html, e.clientX, el);
  }
  function hideTip() { tip.hidden = true; }

  // Ctrl/⌘ + tekerlek: imlecin altındaki an yerinde kalacak şekilde yakınlaştırır.
  function setZoom(z, anchorX) {
    const before = inner.getBoundingClientRect(), vx = (anchorX ?? view.getBoundingClientRect().left + view.clientWidth / 2), rel = (vx - before.left) / before.width;
    zoom = Math.max(1, Math.min(16, z));
    layout();
    view.scrollLeft = rel * inner.offsetWidth - (vx - view.getBoundingClientRect().left);
    root.dispatchEvent(new CustomEvent('zoom', { detail: zoom }));
  }
  view.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.01), e.clientX);
  }, { passive: false });

  const ro = new ResizeObserver(layout);
  ro.observe(view);
  layout();

  return {
    update, setLoop,
    get zoom() { return zoom; },
    zoomBy(k) { setZoom(zoom * k, inner.getBoundingClientRect().left + (frame / frames) * inner.offsetWidth); follow(false); },
    fit() { setZoom(1); },
    destroy() { ro.disconnect(); removeEventListener('keydown', onKey, true); root.innerHTML = ''; root.classList.remove('editable', 'editing-step'); },
  };
}
