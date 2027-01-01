// Düzenleyici paneli: açık filmin JSON'unu oynatıcının yanında gösterir, diske geri yazar (yalnızca geliştirme sunucusunda),
// oynatma başlığının durduğu adımı işaretler, şemadan tamamlama ve açıklama sunar, adım ekleme / çoğaltma / silme / taşıma
// gibi hazır düzenlemeleri metnin geri kalanına dokunmadan yapar. Yeni film penceresi de buradadır.
// Zaman çizelgesindeki ve sahnedeki sürüklemeler (edits.js) de bu modelden geçer: metin, geri alma yığını, doğrulama ve
// kaydetme tek yerdedir. Panel kapalıyken de senaryo filmlerinin metni yüklü tutulur (sürüklemek için JSON'u açmak gerekmez).
import { createEditor } from './editor.js';
import { parse, nodeAt, pathAtOffset, contextAt, lineCol, insertItem, duplicateItem, removeItem, moveItem, inline, format } from './json-tools.js';
import { createHelp, isPromo } from './schema-help.js';
import { createHistory, stepTiming, retimeStep, reorderStep, stageTarget, restage } from './edits.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const HEADER = { 'X-Vithree-Studio': '1' };
const IDLE = 900; // ms: yazmayı bıraktıktan sonra kendiliğinden kaydetme
const MAC = /Mac|iPhone|iPad/.test(navigator.platform ?? '');
const SAVE_KEY = MAC ? '⌘S' : 'Ctrl+S';
const samePath = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

// ── Sunucu: yalnızca `vite dev` altında vardır (bkz. server-plugin.js). Derlenmiş stüdyoda düzenleyici salt okunur kalır. ──
async function call(route, init) {
  let res;
  try { res = await fetch(`/__studio/${route}`, { ...init, headers: { ...HEADER, ...init?.headers } }); } catch { throw Object.assign(new Error('The dev server is not answering'), { status: 0 }); }
  let data = null;
  try { data = await res.json(); } catch { /* JSON değil: uç nokta yok (derlenmiş stüdyo) */ }
  if (!res.ok || !data) throw Object.assign(new Error(data?.error ?? 'Editing needs the dev server (npm run dev)'), { status: res.status });
  return data;
}
const api = {
  list: () => call('list'),
  read: (dir, name) => call(`file?dir=${dir}&name=${encodeURIComponent(name)}`),
  save: (name, text, create = false) => call('save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, text, create }) }),
};

/** Dosya listesi → kimlik eşlemesi; kompozisyon kaydındaki (src/compositions/index.js) kuralın aynısı. */
function indexFiles(list) {
  const byId = {};
  const add = (dir, writable) => (e) => {
    const base = e.id ?? e.name.replace(/\.json$/, ''), entry = { dir, name: e.name, path: `${dir}/${e.name}`, writable, base };
    if (e.formats) e.formats.forEach((f, i) => { byId[i ? `${base}-${f}` : base] = entry; });
    else byId[base] = entry;
  };
  list.templates.forEach(add('templates', false));
  list.films.forEach(add('films', true)); // filmler şablonlardan sonra gelir: aynı kimlikte film kazanır
  return { byId, code: Object.fromEntries(list.code.map((c) => [c.id, c.path])), inRepo: list.inRepo };
}

/** Zaman çizelgesindeki parçaların (adım / sahne) belgedeki yolları; bilinmeyen için null. */
function segmentPaths(model, doc) {
  if (!model || !doc) return [];
  if (model.kind === 'film') return model.segments.map((s) => (s.index == null ? null : Array.isArray(doc.scenes) ? ['scenes', s.scene - 1, 'script', s.index - 1] : ['script', s.index - 1]));
  if (model.kind === 'promo') {
    if (Array.isArray(doc.scenes)) return model.segments.map((s, i) => (doc.scenes.length === model.segments.length ? ['scenes', i] : null));
    // Şablonlu reklam: carousel sayfaları "items", tur adımları "steps" dizisinden gelir; diğer sahneler alanlardan üretilir.
    const seen = {};
    return model.segments.map((s) => {
      const key = s.type === 'slide' ? 'items' : s.type === 'step' ? 'steps' : null;
      if (!key || !Array.isArray(doc[key])) return null;
      const i = seen[key] = (seen[key] ?? -1) + 1;
      return i < doc[key].length ? [key, i] : null;
    });
  }
  return [];
}

/** Derleme hatasının gösterdiği yer: "Screenplay (scene 2), step 4: …", "Promo, scene 3: …". */
function errorPath(message, doc) {
  let m = /^Screenplay(?: \(scene (\d+)\))?, step (\d+):/.exec(message);
  if (m) return Array.isArray(doc?.scenes) ? ['scenes', (+m[1] || 1) - 1, 'script', +m[2] - 1] : ['script', +m[2] - 1];
  m = /^Screenplay \(scene (\d+)\):/.exec(message);
  if (m) return ['scenes', +m[1] - 1];
  m = /^Promo, scene (\d+):/.exec(message);
  if (m && Array.isArray(doc?.scenes)) return ['scenes', +m[1] - 1];
  m = /^Promo, product\b/.exec(message);
  if (m) return ['product'];
  return null;
}

/** Yeni adım kalıpları. actor: konuşabilen ilk oyuncu. */
const STEP_KINDS = [
  ['say', 'A line', (a) => ({ [a]: ['say', 'Hello!'] })],
  ['move', 'A walk', (a) => ({ [a]: ['walk', { to: [0, 0] }] })],
  ['shot', 'A shot change', (a) => ({ shot: `close:${a}`, for: 1.2 })],
  ['title', 'A title', () => ({ shot: 'wide', title: 'TITLE', sub: 'a line under it', for: 2.4 })],
  ['card', 'A chapter card', () => ({ card: { title: 'MEANWHILE' } })],
  ['narrate', 'A narrator line', () => ({ narrate: 'Once upon a time…' })],
];

/** Boş senaryo: `vithree new <ad> --json` ile aynı içerik. */
const blankFilm = (name, inRepo) => ({
  $schema: inRepo ? '../docs/screenplay.schema.json' : '../node_modules/vithree/docs/screenplay.schema.json', set: 'meadow', music: 'playful',
  cast: { mia: { kind: 'critter', color: '#ff9ec2', at: [-4, 0] }, rob: { kind: 'robot', color: '#2ec4b6', at: [1.4, 0] } },
  script: [
    { shot: 'wide', title: name.replace(/-/g, ' ').toUpperCase(), for: 2.4 },
    { shot: 'full:mia', mia: ['walk', { to: [-0.5, 0], then: 'rob' }] },
    { shot: 'two', mia: ['say', 'Hello there!'], rob: ['look', 'mia'] },
    { shot: 'close:rob', rob: ['say', 'Hello! Nice to meet you.'] },
    { shot: 'wide', mia: 'cheer', rob: 'wave' },
  ],
});

/**
 * @param {{ root: HTMLElement, dialog: HTMLElement, state: () => { id: string, comp: any, model: any, frame: number, playing: boolean, registry: any },
 *           seek: (frame: number) => void, toast: (text: string) => void, openFilm: (id: string) => void, onLayout?: () => void }} o
 */
export function createEditPanel({ root, dialog, state, seek, toast, openFilm, onLayout }) {
  const store = (() => { try { return JSON.parse(localStorage.getItem('vithree.studio.editor')) ?? {}; } catch { return {}; } })();
  const remember = (patch) => { Object.assign(store, patch); try { localStorage.setItem('vithree.studio.editor', JSON.stringify(store)); } catch { /* depolama kapalı */ } };

  root.innerHTML = `
    <div class="ed-resize" title="Drag to resize"></div>
    <div class="ed-bar">
      <b class="ed-file" title=""></b><span class="ed-state"></span>
      <label class="ed-auto" title="Save by itself a moment after you stop typing (only when the JSON parses)"><input type="checkbox" /> auto-save</label>
      <button class="ed-format" title="Rewrite the file with two-space indentation; short steps stay on one line">Format</button>
      <button class="ed-save" title="Write the file ( ${SAVE_KEY} )">Save</button>
      <button class="ed-close" title="Close the editor ( E )" aria-label="Close the editor">✕</button>
    </div>
    <div class="ed-acts">
      <span class="ed-target"></span>
      <button class="ed-add" aria-haspopup="menu" aria-expanded="false" title="Add a step after this one">+ Add step ▾</button>
      <button class="ed-dup" title="Write this one once more, right after it">Duplicate</button>
      <button class="ed-del" title="Remove this one">Delete</button>
      <button class="ed-up" title="Move it one place earlier">↑</button>
      <button class="ed-down" title="Move it one place later">↓</button>
      <div class="ed-menu" role="menu" hidden>${STEP_KINDS.map(([k, label]) => `<button role="menuitem" data-kind="${k}">${label}</button>`).join('')}</div>
    </div>
    <div class="ed-body"></div>
    <div class="ed-note" hidden></div>
    <div class="ed-foot"><span class="ed-hint"></span><span class="ed-pos"></span></div>`;
  const $ = (sel) => root.querySelector(sel);
  const el = { file: $('.ed-file'), state: $('.ed-state'), auto: $('.ed-auto input'), format: $('.ed-format'), save: $('.ed-save'), close: $('.ed-close'),
    acts: $('.ed-acts'), target: $('.ed-target'), add: $('.ed-add'), dup: $('.ed-dup'), del: $('.ed-del'), up: $('.ed-up'), down: $('.ed-down'), menu: $('.ed-menu'),
    body: $('.ed-body'), note: $('.ed-note'), hint: $('.ed-hint'), pos: $('.ed-pos'), resize: $('.ed-resize') };

  // ── Durum ──
  let files = null; // indexFiles() sonucu; null: sunucu yok ya da henüz sorulmadı
  let source = null; // { dir, name, path, writable, base } | { code: 'src/…' } | null
  let saved = null; // diskteki metin (bizim bildiğimiz)
  let doc = { ok: false, root: null, value: null, error: null }; // düzenleyicideki metnin ayrıştırılmış hâli
  let lastGood = null; // en son geçerli belge değeri (tamamlama, yazarken de oyuncu adlarını bilsin)
  let seg = -1, paths = [], target = null, lead = 'player', pendingPath = null, hint = null;
  let saving = false, saveTimer = 0, loadSeq = 0, serverGone = false;
  let busy = false, busyTimer = 0; // bir hareket yazıldı, film henüz yeniden kurulmadı: zaman çizelgesi eski metne ait
  const history = createHistory(); // geri alma yığını: yazılan, düğmeyle yapılan ve sürüklenen her değişiklik
  const helps = {};
  let auto = store.auto !== false;
  el.auto.checked = auto;

  const editor = createEditor(el.body, {
    onChange: () => { history.record(editor.value, { merge: true, now: performance.now(), caret: editor.cursor }); reparse(); schedule(); },
    onCursor: (offset) => cursorMoved(offset),
    complete: (text, offset, manual) => complete(text, offset, manual),
    hover: (text, offset) => describeAt(text, offset),
  });

  // ── Şemalar: ilk açılışta yüklenir; yüklenene kadar tamamlama sessizce boş döner ──
  let schemasAsked = false;
  function loadSchemas() {
    if (schemasAsked) return;
    schemasAsked = true;
    import('../../docs/screenplay.schema.json').then((m) => { helps.film = createHelp(m.default); refreshHint(); }, (e) => console.warn('screenplay schema not loaded', e));
    import('../../docs/promo.schema.json').then((m) => { helps.promo = createHelp(m.default); refreshHint(); }, (e) => console.warn('promo schema not loaded', e));
  }
  const helpFor = () => (isPromo(lastGood) ? helps.promo : helps.film);

  // ── Tamamlama ──
  function complete(text, offset, manual) {
    const help = helpFor();
    if (!help) return null;
    const ctx = contextAt(text, offset), s = ctx.string;
    const rank = (items, prefix, strings) => {
      const p = prefix.toLowerCase(), all = strings ? items.filter((i) => typeof i.label === 'string') : items;
      const str = (i) => String(i.label).toLowerCase();
      const out = [...all.filter((i) => str(i).startsWith(p)), ...all.filter((i) => !str(i).startsWith(p) && str(i).includes(p))];
      return !manual && out.length === 1 && String(out[0].label) === prefix ? [] : out;
    };
    if (s) {
      const c0 = s.start + 1, c1 = s.closed ? s.end - 1 : s.end, typed = text.slice(c0, offset);
      if (ctx.where === 'key') {
        const whole = text.slice(c0, c1), present = [...ctx.keys];
        if (present.includes(whole)) present.splice(present.indexOf(whole), 1);
        const items = rank(help.keyItems(ctx.path, ctx.firsts, lastGood, present), typed, true);
        const colon = /^\s*:/.test(text.slice(s.end));
        return { items, from: c0, to: colon ? c1 : s.end, apply: (it) => (colon ? { text: it.label, caret: it.label.length + (s.closed ? 1 : 0) } : { text: `${it.label}": `, again: true }) };
      }
      if (ctx.where === 'value') {
        const r = help.valueItems(ctx.path, ctx.firsts, lastGood, typed);
        const items = rank(r.items, typed.slice(r.skip), true);
        const to = r.skip ? offset + /^[^",:]*/.exec(text.slice(offset, c1))[0].length : c1;
        return { items, from: c0 + r.skip, to, apply: (it) => ({ text: it.label, caret: it.label.length + (s.closed && to === c1 && !r.skip ? 1 : 0) }) }; // çekimde imleç tırnağın içinde kalır: başka oyuncu eklenebilir
      }
      return null;
    }
    if (!manual) return null;
    if (ctx.where === 'key') return { items: help.keyItems(ctx.path, ctx.firsts, lastGood, ctx.keys), from: offset, to: offset, apply: (it) => ({ text: `"${it.label}": `, again: true }) };
    if (ctx.where === 'value') return { items: help.valueItems(ctx.path, ctx.firsts, lastGood).items, from: offset, to: offset, apply: (it) => ({ text: JSON.stringify(it.label) }) };
    return null;
  }
  function describeAt(text, offset) {
    const help = helpFor();
    if (!help) return null;
    const ctx = contextAt(text, offset);
    if (ctx.where === 'key' && ctx.string) {
      const key = ctx.keyHere ?? text.slice(ctx.string.start + 1, ctx.string.closed ? ctx.string.end - 1 : ctx.string.end);
      return key ? help.describe([...ctx.path, key], [...ctx.firsts, undefined], lastGood) : null;
    }
    if (ctx.where === 'value' || (ctx.where === 'other' && ctx.string)) return help.describe(ctx.path, ctx.firsts, lastGood);
    return null;
  }

  // ── Ayrıştırma, işaretler, durum satırı ──
  const linesOf = (node) => (node ? [editor.lineOfOffset(node.start), editor.lineOfOffset(Math.max(node.start, node.end - 1))] : null);
  function reparse() {
    doc = source && !source.code ? parse(editor.value) : { ok: false, root: null, value: null, error: null };
    if (doc.ok) lastGood = doc.value;
    paths = segmentPaths(state().model, doc.ok ? doc.value : lastGood);
    drawMarks(); drawState(); retarget();
  }
  const compileError = () => {
    if (!source || source.code) return null;
    const { registry, id } = state();
    return registry.errors[id] ?? registry.errors[source.base] ?? null;
  };
  let stepLines = null;
  function drawMarks() {
    const errors = [];
    if (source && !source.code) {
      if (doc.error) errors.push({ line: doc.error.line - 1, col: doc.error.col - 1, message: doc.error.message });
      else if (doc.ok && editor.value === saved) {
        // Derleme hatası diskteki metne aittir: yalnızca düzenleyicideki metin onunla aynıyken iğnelenir.
        const ce = compileError();
        if (ce) {
          const at = linesOf(nodeAt(doc.root, errorPath(ce.message, doc.value) ?? ['\u0000']));
          errors.push(at ? { line: at[0], lineEnd: at[1], message: ce.message } : { line: 0, message: ce.message });
        }
      }
    }
    if (doc.ok) stepLines = linesOf(paths[seg] ? nodeAt(doc.root, paths[seg]) : null);
    editor.setMarks({ step: stepLines, errors });
    drawFoot(errors[0]);
  }
  function drawFoot(error = null) {
    drawFoot.error = error;
    const e = error;
    el.hint.className = `ed-hint${e ? ' flaw' : ''}`;
    if (e) el.hint.textContent = doc.error ? `✖ Line ${doc.error.line}, column ${doc.error.col}: ${e.message} — not saved` : `✖ ${e.message}`;
    else if (hint) el.hint.innerHTML = `<b>${esc(hint.title)}</b>${hint.type ? ` <i>${esc(hint.type)}</i>` : ''} ${esc(hint.text)}${hint.values.length && hint.values.length <= 12 ? ` <i>${esc(hint.values.map(String).join(' · '))}</i>` : ''}`;
    else el.hint.textContent = source && !source.code && source.writable ? `ctrl+space completes · ${SAVE_KEY} saves · esc returns to the player` : '';
    el.hint.title = el.hint.textContent;
  }
  function refreshHint() {
    try { hint = source && !source.code ? describeAt(editor.value, editor.cursor) : null; } catch { hint = null; }
    drawFoot(drawFoot.error);
  }
  const dirty = () => !!source && !source.code && source.writable && saved != null && editor.value !== saved;
  function drawState() {
    let text = '', cls = '';
    if (!source) text = serverGone ? 'read-only' : '';
    else if (source.code || !source.writable) { text = 'read-only'; }
    else if (saving) text = 'saving…';
    else if (doc.error) { text = 'syntax error · not saved'; cls = 'flaw'; }
    else if (dirty()) { text = '● unsaved'; cls = 'dirty'; }
    else if (compileError()) { text = 'saved · has a mistake'; cls = 'flaw'; }
    else text = 'saved ✓';
    el.state.textContent = text; el.state.className = `ed-state ${cls}`;
    const can = !!source && !source.code && source.writable;
    el.save.disabled = !can || !dirty() || !!doc.error;
    el.format.disabled = !can || !doc.ok;
    el.auto.disabled = !can;
  }

  // ── Hedef adım: imleç bir adımın içindeyse o, değilse oynatma başlığının durduğu adım ──
  const ARRAYS = (value) => (isPromo(value) ? [['scenes'], ['items'], ['steps']] : Array.isArray(value?.scenes) ? value.scenes.map((_, i) => ['scenes', i, 'script']) : [['script']]);
  function stepAtCursor() {
    if (!doc.ok) return null;
    const p = pathAtOffset(doc.root, editor.cursor);
    for (const arr of ARRAYS(doc.value)) if (p.length > arr.length && arr.every((s, i) => p[i] === s) && typeof p[arr.length] === 'number') return { arr, index: p[arr.length] };
    return null;
  }
  function retarget(from) {
    const can = !!source && !source.code && source.writable && doc.ok;
    let next = null;
    if (can) {
      // En son kim oynadıysa o belirler: imleç bir adıma girdiyse imleç, oynatma başlığı yürüdüyse başlık.
      const here = stepAtCursor();
      if (from === 'player') lead = 'player'; else if (from === 'cursor' && here) lead = 'cursor';
      next = lead === 'cursor' && here ? here : paths[seg] ? { arr: paths[seg].slice(0, -1), index: paths[seg].at(-1) } : here;
    }
    target = next;
    const film = can && !isPromo(doc.value), arrNode = target ? nodeAt(doc.root, target.arr) : null, n = arrNode?.items?.length ?? 0;
    // Senaryoda hedef yokken de (boş "script") adım eklenebilir.
    const emptyScript = film && !target ? ARRAYS(doc.value).find((a) => nodeAt(doc.root, a)?.type === 'array' && !nodeAt(doc.root, a).items.length) : null;
    const unit = can && isPromo(doc.value) ? (target?.arr[0] === 'items' ? 'item' : target?.arr[0] === 'steps' ? 'step' : 'scene') : 'step';
    el.target.textContent = target ? `${unit} ${target.index + 1} of ${n}` : can ? `no ${unit} here` : '';
    el.add.hidden = !film;
    el.add.disabled = !(film && (target || emptyScript));
    el.add.dataset.empty = emptyScript ? JSON.stringify(emptyScript) : '';
    el.dup.disabled = el.del.disabled = !target;
    el.up.disabled = !target || target.index === 0;
    el.down.disabled = !target || target.index >= n - 1;
    el.dup.textContent = `Duplicate ${unit}`; el.del.textContent = `Delete ${unit}`;
    // Satır yalnızca salt okunur kaynaklarda gizlenir; yazarken (metin bir an bozukken) yerinde kalır, düğmeleri söner.
    el.acts.classList.toggle('off', !(source && !source.code && source.writable));
  }
  function cursorMoved(offset) {
    const { line, col } = lineCol(editor.value, offset);
    el.pos.textContent = source && !source.code ? `Ln ${line}, Col ${col}` : '';
    refreshHint();
    retarget('cursor');
    // İmleç başka bir adıma girdiyse önizleme o adıma gider (yalnızca metin diskle aynıyken ve oynatma dururken).
    const st = state();
    if (!target || !doc.ok || dirty() || st.playing || !st.model || !editor.hasFocus()) return;
    const k = paths.findIndex((p) => samePath(p, [...target.arr, target.index]));
    if (k >= 0 && k !== seg) seek(st.model.segments[k].f0);
  }

  // ── Kaydetme ──
  function schedule() {
    clearTimeout(saveTimer);
    if (auto && dirty()) saveTimer = setTimeout(() => save({ quiet: true }), IDLE);
  }
  async function save({ quiet = false } = {}) {
    clearTimeout(saveTimer);
    if (!source || source.code) return false;
    if (!source.writable) { if (!quiet) toast('Bundled templates are read-only — use “New film” to start from one'); return false; }
    if (doc.error) { if (!quiet) toast(`Not saved · syntax error at line ${doc.error.line}, column ${doc.error.col}`); return false; }
    if (!dirty()) { if (!quiet) toast('Nothing to save'); return true; }
    if (saving) { save.again = true; return false; }
    const text = editor.value, to = source;
    saving = true; drawState();
    try {
      await api.save(to.name, text);
      // Yol ile karşılaştırılır: sync() araya girip `source` nesnesini yenilemiş olabilir (aynı dosya, yeni nesne).
      if (source && to.path === source.path) saved = text;
      if (!quiet) toast(`Saved ${to.path}`);
    } catch (e) {
      toast(`Not saved · ${e.message}`);
      saving = false; drawState();
      return false;
    }
    saving = false;
    drawMarks(); drawState();
    if (save.again || (source && to.path === source.path && editor.value !== saved)) { save.again = false; schedule(); }
    return true;
  }

  // Sekme kapanırken ya da sayfa yenilenirken bekleyen (geçerli) değişiklik son bir kez yazılır.
  addEventListener('pagehide', () => {
    if (!auto || !dirty() || !doc.ok) return;
    try { fetch('/__studio/save', { method: 'POST', keepalive: true, headers: { ...HEADER, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: source.name, text: editor.value }) }); } catch { /* yapılacak bir şey yok */ }
  });

  // ── Hazır düzenlemeler ──
  /** Programla yapılan her değişiklik buradan geçer: metin yerine konur, geri alma yığınına ayrı bir girdi olarak yazılır. */
  function commit(text, { caret, label = null } = {}) {
    editor.setValue(text, { quiet: true, caret });
    history.record(text, { label, now: performance.now(), caret: caret ?? editor.cursor });
    reparse();
  }
  function applyEdit(result, focusPath, label) {
    if (!result) return;
    lead = 'cursor';
    commit(result.text, { caret: result.focus, label });
    pendingPath = focusPath; // yeniden yükleme bitince önizleme bu adıma gider
    retarget('cursor');
    const l = editor.lineOfOffset(result.focus);
    editor.revealLines(l, l);
    save({ quiet: true });
  }

  // ── Doğrudan düzenleme: zaman çizelgesi ve sahne (bkz. edits.js, timeline.js, stage-edit.js) ──
  const markBusy = (on = true) => { busy = on; clearTimeout(busyTimer); if (on) busyTimer = setTimeout(() => { busy = false; }, 6000); };
  /** Sürüklemek şu an mümkün mü? null: evet; değilse nedeni (arayüzde gösterilir). */
  function can() {
    const st = state();
    if (st.model?.kind !== 'film') return st.model?.kind === 'promo' ? 'Dragging works on screenplay films — an ad is edited in the JSON editor ( E )' : 'Dragging works on screenplay films — this one is code';
    if (!source) return serverGone ? 'Dragging needs the dev server (npm run dev)' : 'The film file is still loading';
    if (source.code) return `This film is written in JavaScript — edit ${source.code}`;
    if (!source.writable) return 'Bundled films are read-only — start your own with “New film”';
    if (doc.error) return 'Fix the JSON first: it does not parse';
    if (!doc.ok) return 'The film file is still loading';
    if (dirty()) return saving ? 'Saving…' : `Unsaved changes — save first ( ${SAVE_KEY} )`;
    if (busy) return 'The film is reloading…';
    if (compileError()) return 'Fix the mistake in the screenplay first';
    if (st.registry.compositions[st.id]?.notes?.short.length) return `This film uses short forms — write them out first: vithree info ${st.id} --fix`; // sürükleme, alanı dosyada uzun yazımıyla arar
    return null;
  }
  /** Bir hareketi uygular. make(metin) → { text, focus, label } | null. Önizleme aynı karede kalır. */
  function gesture(make) {
    const why = can();
    if (why) { toast(why); return false; }
    let r = null;
    try { r = make(editor.value); } catch (e) { console.warn('edit failed', e); }
    if (!r || r.text === editor.value) return false;
    if (!parse(r.text).ok) { toast('That edit would break the JSON — nothing was changed'); return false; }
    lead = 'player';
    commit(r.text, { caret: r.focus, label: r.label });
    pendingPath = null;
    if (isOpen()) { const l = editor.lineOfOffset(r.focus); editor.revealLines(l, l); }
    markBusy();
    save({ quiet: true }).then((ok) => { if (!ok) markBusy(false); });
    return true;
  }
  /** Zaman çizelgesindeki k. parçanın senaryodaki yeri ve zamanı (0'dan başlayan sahne ve adım sırası). */
  const segOf = (k) => { const s = state().model?.segments[k]; return s && s.index != null ? { scene: s.scene - 1, index: s.index - 1, t0: s.t0, t1: s.t1 } : null; };
  /** Geri al (dir = -1) / yinele (dir = 1): düzenleyicinin içinde de dışında da aynı yığın. */
  function travel(dir) {
    if (!source || source.code || !source.writable) return false;
    const r = dir < 0 ? history.undo() : history.redo();
    if (!r) { toast(dir < 0 ? 'Nothing to undo' : 'Nothing to redo'); return false; }
    editor.setValue(r.text, { quiet: true, caret: r.caret ?? undefined });
    pendingPath = null;
    reparse();
    if (isOpen()) { const l = editor.lineOfOffset(editor.cursor); editor.revealLines(l, l); }
    toast(`${dir < 0 ? 'Undid' : 'Redid'}${r.label ? ` · ${r.label}` : ''}`);
    saveNow();
    return true;
  }
  /** Geri alınan / yinelenen metni hemen yazar; süren bir kayıt varsa bitmesini bekler (otomatik kayıt kapalıyken de). */
  async function saveNow() {
    for (let i = 0; saving && i < 100; i++) await new Promise((r) => setTimeout(r, 30));
    if (!doc.ok || !dirty()) return;
    markBusy();
    if (!(await save({ quiet: true }))) markBusy(false);
  }
  function act(kind) {
    if (!doc.ok || !source?.writable) return;
    const text = editor.value;
    if (kind.startsWith('add:')) {
      const make = STEP_KINDS.find(([k]) => `add:${k}` === kind)[2];
      const help = helps.film, actor = (help ? help.actorsOf(doc.value) : Object.keys(doc.value.cast ?? {}))[0] ?? 'someone';
      const arrPath = target ? target.arr : JSON.parse(el.add.dataset.empty || 'null');
      const arr = arrPath && nodeAt(doc.root, arrPath);
      if (arr?.type !== 'array') return;
      const i = target ? target.index : -1;
      return applyEdit(insertItem(text, arr, i, inline(make(actor))), [...arrPath, i + 1], `add step ${i + 2}`);
    }
    if (!target) return;
    const arr = nodeAt(doc.root, target.arr), i = target.index;
    if (arr?.type !== 'array' || !arr.items[i]) return;
    if (kind === 'dup') return applyEdit(duplicateItem(text, arr, i), [...target.arr, i + 1], `duplicate ${i + 1}`);
    if (kind === 'del') return applyEdit(removeItem(text, arr, i), arr.items.length > 1 ? [...target.arr, Math.min(i, arr.items.length - 2)] : null, `delete ${i + 1}`);
    if (kind === 'up' || kind === 'down') { const d = kind === 'up' ? -1 : 1; return applyEdit(moveItem(text, arr, i, d), [...target.arr, i + d], `move ${i + 1} to ${i + d + 1}`); }
  }
  // Düğmeler odağı düzenleyiciden almaz: imleç ve geri alma yığını yerinde kalır.
  for (const b of root.querySelectorAll('button')) b.addEventListener('mousedown', (e) => e.preventDefault());
  const menu = (on) => { el.menu.hidden = !on; el.add.setAttribute('aria-expanded', String(on)); };
  el.add.addEventListener('click', () => menu(el.menu.hidden));
  el.menu.addEventListener('click', (e) => { const k = e.target.closest('[data-kind]')?.dataset.kind; menu(false); if (k) act(`add:${k}`); });
  addEventListener('pointerdown', (e) => { if (!el.menu.hidden && !el.menu.contains(e.target) && e.target !== el.add) menu(false); });
  el.dup.addEventListener('click', () => act('dup'));
  el.del.addEventListener('click', () => act('del'));
  el.up.addEventListener('click', () => act('up'));
  el.down.addEventListener('click', () => act('down'));
  el.save.addEventListener('click', () => save());
  el.format.addEventListener('click', () => { if (!doc.ok) return; commit(format(doc.value), { label: 'format' }); schedule(); });
  el.auto.addEventListener('change', () => { auto = el.auto.checked; remember({ auto }); schedule(); });
  el.close.addEventListener('click', () => toggle(false));
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.menu.hidden) { menu(false); e.stopPropagation(); } });

  // ── Boyutlandırma: yan yana iken genişlik, alt alta iken yükseklik ──
  const stacked = () => getComputedStyle(root).getPropertyValue('--stacked').trim() === '1';
  const applySize = () => {
    if (store.width) document.body.style.setProperty('--ed-w', `${store.width}px`);
    if (store.height) document.body.style.setProperty('--ed-h', `${store.height}px`);
  };
  applySize();
  el.resize.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    el.resize.setPointerCapture(e.pointerId);
    const box = root.getBoundingClientRect(), tall = stacked(), x0 = e.clientX, y0 = e.clientY;
    const move = (m) => {
      if (tall) remember({ height: Math.round(Math.max(140, Math.min(innerHeight - 260, box.height + (y0 - m.clientY)))) });
      else remember({ width: Math.round(Math.max(320, Math.min(innerWidth - 360, box.width + (x0 - m.clientX)))) });
      applySize(); onLayout?.();
    };
    const up = () => { el.resize.removeEventListener('pointermove', move); el.resize.removeEventListener('pointerup', up); el.resize.removeEventListener('pointercancel', up); editor.refresh(); };
    el.resize.addEventListener('pointermove', move); el.resize.addEventListener('pointerup', up); el.resize.addEventListener('pointercancel', up);
  });

  // ── Kaynağı yükleme ──
  const isOpen = () => document.body.classList.contains('editing');
  function showNote(html) {
    el.note.innerHTML = html; el.note.hidden = !html;
    el.body.hidden = !!html && !source?.name;
  }
  async function refreshFiles() {
    try { files = indexFiles(await api.list()); serverGone = false; } catch (e) { files = null; serverGone = true; refreshFiles.reason = e.message; }
    return files;
  }
  /** Açık kompozisyon değişti ya da dosyalar yeniden yüklendi: kaynağı bul, diskteki metni getir, düzenleyiciyle uzlaştır. */
  async function sync() {
    const { id, comp } = state();
    // Panel kapalıyken de senaryo filminin metni yüklenir: zaman çizelgesinde ve sahnede sürüklemek için JSON'u açmak gerekmez.
    if (!isOpen() && !comp?.screenplay) { markBusy(false); return; }
    const seq = ++loadSeq;
    if (isOpen()) loadSchemas();
    await refreshFiles();
    if (seq !== loadSeq) return;
    const next = files?.byId[id] ?? (files?.code[id] ? { code: files.code[id] } : !files && comp && !comp.screenplay && !comp.promo ? { code: 'a JavaScript file' } : null);
    const sameFile = !!next && !!source && !next.code && next.path === source.path;
    // Başka bir filme geçerken kaydedilmemiş değişiklik: geçerliyse yazılır, bozuksa bırakılır (kullanıcıya söylenir).
    if (!sameFile && dirty()) { if (doc.ok) await save({ quiet: true }); else toast(`Unsaved edits to ${source.path} were dropped (syntax error)`); }
    if (seq !== loadSeq) return;
    if (!next || next.code) {
      markBusy(false);
      source = next; saved = null; lastGood = null; pendingPath = null;
      editor.setReadOnly(true); editor.setValue('', { quiet: true });
      history.reset('');
      el.file.textContent = next?.code ?? id ?? '—'; el.file.title = next?.code ?? '';
      showNote(next?.code
        ? `<h4>Code composition</h4><p><code>${esc(next.code)}</code></p><p>This film is JavaScript, so it is read-only here. Edit the file in your code editor: the studio reloads by itself and stays on this frame.</p>`
        : serverGone ? `<h4>Read-only</h4><p>${esc(refreshFiles.reason ?? '')}</p><p>The editor writes through the dev server. Start the studio with <code>npm run dev</code> (or <code>npx vithree dev</code>) to edit films here.</p>`
          : `<h4>No source file</h4><p>The studio could not find a JSON file for <code>${esc(id ?? '')}</code>.</p>`);
      reparse(); refreshHint();
      return;
    }
    let file;
    try { file = await api.read(next.dir, next.name); } catch (e) {
      if (seq !== loadSeq) return;
      source = null; saved = null;
      editor.setReadOnly(true);
      el.file.textContent = next.path;
      showNote(`<h4>Could not read ${esc(next.path)}</h4><p>${esc(e.message)}</p>`);
      reparse();
      return;
    }
    if (seq !== loadSeq) return;
    if (sameFile) {
      // Canlı yenileme: dosya dışarıda değiştiyse ve burada kaydedilmemiş yazı yoksa düzenleyici onu izler.
      if (file.text === editor.value) saved = file.text; // kendi kaydımız (yanıtı henüz gelmemiş olsa da)
      else if (file.text !== saved && !saving) { // kayıt sürerken okunan metin eskidir: onunla uzlaşılmaz
        if (!dirty()) { saved = file.text; editor.setValue(file.text, { quiet: !editor.hasFocus() }); history.record(file.text, { label: 'a change on disk', now: performance.now() }); }
        else { saved = file.text; toast(`${source.path} changed on disk — your edits here are kept`); }
      }
      source = { ...next };
      // Film, düzenleyicideki metinden yeniden kuruldu: zaman çizelgesi yine metinle aynı, sürüklemek serbest.
      // (Tek kayıt iki yenileme üretebilir; eski bir yenileme, bekleyen değişikliğin kilidini açmaz.)
      if (editor.value === saved) markBusy(false);
    } else {
      markBusy(false);
      source = { ...next }; saved = file.text; lastGood = null; pendingPath = null; target = null; stepLines = null;
      editor.setReadOnly(!next.writable);
      editor.setValue(file.text, { quiet: true, caret: 0 });
      history.reset(file.text);
      el.body.querySelector('.ed-scroll').scrollTop = 0;
    }
    el.file.textContent = source.path; el.file.title = source.writable ? source.path : `${source.path} (bundled template)`;
    showNote(source.writable ? '' : `<p><b>Bundled template — read-only.</b> Start your own from it: open the picker ( / ) and choose <i>New film</i>.</p>`);
    reparse(); refreshHint();
    if (pendingPath && !dirty()) {
      const k = paths.findIndex((p) => samePath(p, pendingPath)), st = state();
      if (k >= 0 && st.model) { pendingPath = null; if (k !== seg) seek(st.model.segments[k].f0); }
    }
    if (!sameFile) reveal();
  }

  function reveal() { if (isOpen() && stepLines) editor.revealLines(stepLines[0], stepLines[1]); }
  /** Oynatma başlığı başka bir parçaya geçti. */
  function setSegment(k) {
    seg = k;
    if (!isOpen()) return;
    paths = segmentPaths(state().model, doc.ok ? doc.value : lastGood);
    const before = stepLines?.[0];
    drawMarks(); retarget('player');
    if (stepLines && stepLines[0] !== before && !editor.hasFocus()) reveal();
  }

  function toggle(on = !isOpen()) {
    if (on === isOpen()) return;
    document.body.classList.toggle('editing', on);
    remember({ open: on });
    document.getElementById('edit')?.setAttribute('aria-pressed', String(on));
    onLayout?.();
    if (on) { editor.refresh(); sync(); } else { if (dirty() && doc.ok) save({ quiet: true }); editor.textarea.blur(); }
  }

  // ── Yeni film penceresi ──
  const NAME = /^[a-z0-9][a-z0-9-]*$/;
  dialog.innerHTML = `
    <form role="dialog" aria-label="New film" novalidate>
      <h3>New film <button type="button" class="nf-x" title="Close (esc)">esc</button></h3>
      <label>Name<input name="name" placeholder="my-film" spellcheck="false" autocomplete="off" maxlength="60" /></label>
      <p class="nf-path">films/<b>my-film</b>.json</p>
      <label>Start from<select name="start"></select></label>
      <p class="nf-err" role="alert"></p>
      <div class="nf-row"><button type="button" class="nf-cancel">Cancel</button><button type="submit" class="nf-go">Create</button></div>
    </form>`;
  const nf = { form: dialog.querySelector('form'), name: dialog.querySelector('[name=name]'), start: dialog.querySelector('[name=start]'), err: dialog.querySelector('.nf-err'), path: dialog.querySelector('.nf-path b'), go: dialog.querySelector('.nf-go') };
  const closeNew = () => { dialog.hidden = true; };
  function checkName() {
    const name = nf.name.value.trim(), all = state().registry;
    const msg = !name ? '' : !NAME.test(name) ? 'Use lowercase letters, digits and dashes (start with a letter or a digit).'
      : all.compositions[name] || all.errors[name] || files?.byId[name] ? `“${name}” already exists — pick another name.` : '';
    nf.err.textContent = msg; nf.path.textContent = name || 'my-film';
    nf.go.disabled = !name || !!msg;
    return name && !msg ? name : null;
  }
  async function openNew() {
    dialog.hidden = false;
    nf.name.value = ''; nf.err.textContent = ''; nf.go.disabled = true; nf.path.textContent = 'my-film';
    nf.start.innerHTML = '<option value="">Blank screenplay (two characters say hello)</option>';
    nf.name.focus();
    const list = await refreshFiles();
    if (!list) { nf.err.textContent = 'Creating a film needs the dev server (npm run dev).'; return; }
    const names = [...new Set(Object.values(list.byId).filter((f) => f.dir === 'templates').map((f) => f.name.replace(/\.json$/, '')))].sort();
    nf.start.innerHTML += `<optgroup label="Ad templates">${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>`;
  }
  nf.name.addEventListener('input', checkName);
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeNew(); } e.stopPropagation(); }); // pencere açıkken oynatıcı kısayolları çalışmasın
  dialog.addEventListener('pointerdown', (e) => { if (e.target === dialog) closeNew(); });
  dialog.querySelector('.nf-x').addEventListener('click', closeNew);
  dialog.querySelector('.nf-cancel').addEventListener('click', closeNew);
  nf.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = checkName();
    if (!name || !files) return;
    nf.go.disabled = true;
    // Yeni dosya sayfayı baştan yükletebilir (Vite yeni dosyada bunu yapar): adres çubuğu ve panelin açık olduğu önceden yazılır,
    // sayfa yenilenirse doğrudan yeni filmle ve düzenleyiciyle açılır.
    const url = location.href, wasOpen = isOpen();
    history.replaceState(null, '', `?comp=${encodeURIComponent(name)}`);
    remember({ open: true });
    try {
      let spec;
      if (nf.start.value) {
        // Şablondan: `vithree new <ad> --template <şablon>` ile aynı dosya.
        spec = JSON.parse((await api.read('templates', `${nf.start.value}.json`)).text);
        if (spec.$schema && !files.inRepo) spec.$schema = '../node_modules/vithree/docs/promo.schema.json';
      } else spec = blankFilm(name, files.inRepo);
      await api.save(`${name}.json`, nf.start.value ? `${JSON.stringify(spec, null, 2)}\n` : format(spec), true);
    } catch (err) {
      history.replaceState(null, '', url);
      remember({ open: wasOpen });
      nf.err.textContent = err.status === 409 ? `films/${name}.json already exists — nothing was written.` : err.message;
      nf.go.disabled = false;
      return;
    }
    closeNew();
    toast(`Created films/${name}.json`);
    toggle(true);
    openFilm(name);
  });

  if (store.open) { document.body.classList.add('editing'); document.getElementById('edit')?.setAttribute('aria-pressed', 'true'); }
  retarget(); drawState();

  return {
    isOpen, toggle, sync, setSegment, reveal, openNew,
    save: () => save(),
    // Doğrudan düzenleme (zaman çizelgesi ve sahne): hepsi gesture() üzerinden tek modele yazar.
    can,
    undo: () => travel(-1),
    redo: () => travel(1),
    timing: (k) => { const s = segOf(k); return doc.ok && s ? stepTiming(doc.value, s, state().model.fps) : null; },
    retime: (k, key, seconds) => gesture((text) => (paths[k] ? retimeStep(text, paths[k], key, seconds) : null)),
    reorder: (k, to) => gesture((text) => (paths[k] ? reorderStep(text, paths[k].slice(0, -1), paths[k].at(-1), to) : null)),
    stageTarget: (k, actor) => { const s = segOf(k); return doc.ok && s ? stageTarget(doc.value, s.scene, s.index, actor) : null; },
    restage: (k, actor, pos) => { const s = segOf(k); return !!s && gesture((text) => restage(text, s.scene, s.index, actor, pos)); },
    isDialogOpen: () => !dialog.hidden,
    closeDialog: closeNew,
  };
}
