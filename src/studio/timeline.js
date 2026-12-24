// Stüdyo zaman çizelgesi: kompozisyonun yayınladığı veriyi (senaryo adımları, çekimler, replikler; reklam blokları)
// satır satır çizer. Yalnızca hangi karenin gösterileceğini seçer; çizimin kendisine dokunmaz.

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
 * Dönen nesne: update(kare), setLoop({f0,f1}|null), zoomBy(çarpan), fit(), destroy().
 */
export function createTimeline(root, model, { onSeek, onJump, zoom: zoom0 = 1 }) {
  const { frames, fps, last, duration } = model;
  root.innerHTML = `
    <div class="tl-gutter"><div class="tl-g ruler"></div>${model.rows.map((r) => `<div class="tl-g ${r.key}">${r.label}</div>`).join('')}</div>
    <div class="tl-view" tabindex="-1"><div class="tl-inner">
      <div class="tl-row ruler"><div class="tl-played"></div><div class="tl-loop" hidden></div><div class="tl-ticks"></div></div>
      ${model.rows.map((r) => `<div class="tl-row ${r.key}">${r.items.map((it, i) => `<i class="${it.cls ?? ''}" data-row="${r.key}" data-i="${i}" style="left:${(it.t0 / duration) * 100}%;width:max(3px,calc(${((it.t1 - it.t0) / duration) * 100}% - 1px));${it.color ? `--c:${esc(it.color)}` : ''}">${it.text}</i>`).join('')}</div>`).join('')}
      <div class="tl-head"><span></span></div>
    </div></div>
    <div class="tl-tip" hidden></div>`;
  root.classList.toggle('bare', !model.rows.length);
  const view = root.querySelector('.tl-view'), inner = root.querySelector('.tl-inner'), ticks = root.querySelector('.tl-ticks');
  const head = root.querySelector('.tl-head'), played = root.querySelector('.tl-played'), loopEl = root.querySelector('.tl-loop'), tip = root.querySelector('.tl-tip');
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
  let drag = null;
  view.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const item = e.target.closest('.tl-row > i'), mark = e.target.closest('.tl-mark');
    drag = { x: e.clientX, item, mark, scrub: !item && !mark };
    view.setPointerCapture(e.pointerId);
    hideTip();
    if (drag.scrub) { root.classList.add('scrubbing'); onSeek(frameOf(e.clientX)); }
    e.preventDefault();
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag) return hover(e);
    if (!drag.scrub && Math.abs(e.clientX - drag.x) > 3) { drag.scrub = true; root.classList.add('scrubbing'); }
    if (drag.scrub) onSeek(frameOf(e.clientX));
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    root.classList.remove('scrubbing');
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
    }
    if (tip.dataset.for !== html) { tip.innerHTML = html; tip.dataset.for = html; }
    tip.hidden = false;
    const box = root.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = `${Math.max(4, Math.min(box.width - w - 4, e.clientX - box.left - w / 2))}px`;
    tip.style.bottom = `${box.bottom - el.getBoundingClientRect().top + 6}px`;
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
    destroy() { ro.disconnect(); root.innerHTML = ''; },
  };
}
