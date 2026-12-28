// Stüdyo: kompozisyonu tarayıcıda önizler. Oynatma saati sestir; kare = ses zamanı × fps.
// Aynı render(frame) fonksiyonu CLI'de de çalışır — önizlemede gördüğün, mp4'te aldığındır.
// Senaryo filmleri doğrudan da düzenlenir: zaman çizelgesinde adım blokları, sahnede oyuncular sürüklenir (düzenleyici modeli yazar).
// Stüdyo yalnızca hangi karenin gösterileceğini seçer: zaman çizelgesi, klavye, döngü ve canlı yenileme bunun üstündedir.
import { mount } from '../core/runtime.js';
import { describe, createTimeline, segmentAt } from './timeline.js';
import { createPicker } from './picker.js';
import { createEditPanel } from './edit-panel.js';
import { createStageEdit, tapViews } from './stage-edit.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Şablon kimlikleri (yalnızca dosya adları; içerik yüklenmez): seçicide "Templates" grubunu ayırmak için.
const templateIds = Object.keys(import.meta.glob('../../templates/*.json')).map((p) => p.split('/').pop().replace(/\.json$/, ''));

// ── Kalıcı durum: adres çubuğu (paylaşılabilir), sessionStorage (yenilemede kare), localStorage (son açılan) ──
const q = new URLSearchParams(location.search);
const read = (store, key) => { try { return JSON.parse(store.getItem(key)) ?? {}; } catch { return {}; } };
const write = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch { /* depolama kapalı olabilir */ } };
const session = read(sessionStorage, 'vithree.studio'), remembered = read(localStorage, 'vithree.studio');

let registry = { compositions: {}, errors: {} };
let scale = parseFloat(q.get('scale') ?? remembered.scale ?? '0.5') || 0.5;
let id = null, comp = null, inst = null, model = null, timeline = null, canvas = null;
let frame = 0, last = 0, generation = 0, zoom = 1;
let playing = false, actx = null, source = null, startedAt = 0, startFrame = 0, wall = false;
let urlFrame = q.has('frame') ? parseInt(q.get('frame'), 10) || null : null; // adres çubuğuna en son yazılan kare
let hotPlay = false; // canlı yenileme bitince oynatma sürsün mü
let loop = null; // { f0, f1, seg } — `L` ile açılan döngü aralığı
let pendingOpen = null; // düzenleyicinin az önce oluşturduğu film: kayıtta görününce açılır

// ── Küçük arayüz yardımcıları ──
let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 1800);
}
function veil(html, cls = '') { $('veil').className = cls; $('veil').innerHTML = html; $('veil').hidden = !html; }
function showError(title, message, file) {
  veil(`<div class="err"><h2>✖ ${esc(title)}</h2><pre>${esc(message)}</pre>${file ? `<p>in <code>${esc(file)}</code></p>` : ''}<p class="hint">Fix the file and save — the studio reloads by itself and stays on this frame.</p></div>`, 'error');
}

// ── Seçici ──
const groupOf = (cid, c) => (!c ? 'Needs fixing' : c.screenplay ? 'Films' : c.promo ? (templateIds.some((t) => cid === t || cid.startsWith(`${t}-`)) ? 'Templates' : 'Ads') : 'Code');
const metaOf = (c) => `${(c.durationInFrames / c.fps).toFixed(1)} s · ${c.width}×${c.height}`;
const picker = createPicker({ button: $('pick'), panel: $('picker'), onPick: (next) => load(next, 0), onNew: () => panel.openNew() });
// Düzenleyici paneli: açık filmin JSON'u; diske geliştirme sunucusu üzerinden yazar (bkz. edit-panel.js, server-plugin.js).
const panel = createEditPanel({
  root: $('editor'), dialog: $('newfilm'), toast,
  state: () => ({ id, comp, model, frame, playing, registry }),
  seek: (f) => seek(f),
  openFilm,
  onLayout: () => fit(),
});
// Sahnede doğrudan düzenleme: oyuncuya tıkla, zeminde sürükle (yalnızca senaryo filmlerinde; bkz. stage-edit.js).
const stageEdit = createStageEdit({
  host: $('stage'),
  state: () => ({ inst, comp, model, frame, canvas, playing, views: inst?.tap?.views }),
  edit: { can: panel.can, stageTarget: panel.stageTarget, restage: panel.restage },
});
/** Yeni oluşturulan filmi açar; dosya kayıtta henüz görünmüyorsa canlı yenilemeyi bekler (gelmezse sayfayı o filmle yeniler). */
function openFilm(name) {
  if (registry.compositions[name] || registry.errors[name]) { pendingOpen = null; return load(name, 0); }
  pendingOpen = name;
  setTimeout(() => { if (pendingOpen === name) location.search = `?comp=${encodeURIComponent(name)}`; }, 5000);
}
function refreshPicker() {
  const items = Object.entries(registry.compositions).map(([cid, c]) => ({ id: cid, group: groupOf(cid, c), meta: metaOf(c) }));
  for (const [cid, e] of Object.entries(registry.errors)) if (!registry.compositions[cid]) items.push({ id: cid, group: 'Needs fixing', meta: e.file, error: true });
  picker.set(items, id);
}

function persist() {
  write(sessionStorage, 'vithree.studio', { id, frame, zoom, url: urlFrame });
  if (playing) return; // oynarken adres çubuğu her karede yazılmaz
  clearTimeout(persist.timer);
  persist.timer = setTimeout(() => {
    const p = new URLSearchParams({ comp: id });
    if (frame) p.set('frame', frame);
    if (scale !== 0.5) p.set('scale', scale);
    history.replaceState(null, '', `?${p}`);
    urlFrame = frame || null;
    write(sessionStorage, 'vithree.studio', { id, frame, zoom, url: urlFrame });
    write(localStorage, 'vithree.studio', { id, scale });
  }, 200);
}

// ── Kare gösterimi ──
let showSeq = 0;
function show(f) {
  if (!inst) return;
  frame = Math.max(0, Math.min(last, Math.round(f)));
  // Her kareden önce yakalanan kameralar silinir: sahne katmanı o karenin kamerasıyla çizilir.
  const paint = (i, g) => { i.tap?.clear(); i.renderFrame(g); stageEdit.refresh(); };
  if (inst.hasPrepare) { const seq = ++showSeq, i = inst, g = frame; i.prepareFrame(g).then(() => { if (seq === showSeq && i === inst) paint(i, g); }); } else paint(inst, frame);
  timeline.update(frame);
  const t = frame / comp.fps, k = segmentAt(model, frame), s = model.segments[k];
  $('time').innerHTML = `<b>${t.toFixed(2).padStart(5, '0')}</b> s · frame <b>${String(frame).padStart(String(last).length, '0')}</b> / ${last}`;
  if (k !== show.seg) {
    show.seg = k;
    $('now').innerHTML = s ? `<b>${model.unit} ${s.tag}</b>${s.shot ? `<em>${esc(s.shot)}</em>` : ''}<span>${esc(s.label)}</span>` : model.segments.length ? '<span>—</span>' : '<span>code composition · drag the ruler to scrub</span>';
    $('now').title = s ? s.label : '';
    panel.setSegment(k); // düzenleyicide bu adımın satırları işaretlenir
  }
  persist();
}

// ── Oynatma: saat AudioContext'tir; ses yoksa ya da bağlam başlatılamıyorsa duvar saati ──
const now = () => (wall ? performance.now() / 1000 : actx.currentTime);
function startSource() {
  source?.stop(); source = null;
  if (inst.audio && !wall) {
    source = actx.createBufferSource();
    source.buffer = inst.audio.buffer;
    source.connect(actx.destination);
    source.start(0, frame / comp.fps);
  }
  startedAt = now(); startFrame = frame;
}
function stop() {
  if (!playing) return;
  playing = false;
  source?.stop(); source = null;
  $('play').textContent = '▶'; $('play').title = 'Play (space)';
  persist();
  stageEdit.refresh();
}
async function play() {
  if (!inst || playing) return;
  if (loop && (frame < loop.f0 || frame >= loop.f1)) frame = loop.f0;
  else if (frame >= last) frame = 0;
  actx ??= new AudioContext();
  const g = generation;
  // Tarayıcı sesi kullanıcı hareketi olmadan başlatmayabilir: o zaman sessiz, duvar saatiyle oynatılır.
  await Promise.race([actx.resume(), new Promise((r) => setTimeout(r, 250))]);
  if (g !== generation || playing) return;
  wall = actx.state !== 'running';
  playing = true;
  $('play').textContent = '❚❚'; $('play').title = 'Pause (space)';
  stageEdit.refresh(); // oynarken sahne katmanı gizlenir
  startSource();
  requestAnimationFrame(tick);
}
function tick() {
  if (!playing) return;
  const f = startFrame + (now() - startedAt) * comp.fps, endAt = loop ? loop.f1 : last;
  if (f >= endAt + (loop ? 1 : 0)) {
    if (loop) { frame = loop.f0; startSource(); show(frame); requestAnimationFrame(tick); return; }
    show(last); stop(); return;
  }
  show(Math.floor(f + 1e-6)); // oynatmada kare aşağı yuvarlanır: döngü aralığının dışına taşmaz
  requestAnimationFrame(tick);
}
const toggle = () => (playing ? stop() : play());

/** Kullanıcının istediği kareye gider; oynuyorsa durdurur. Döngü dışına çıkılırsa döngü yeni parçaya taşınır. */
function seek(f, { keepPlaying = false } = {}) {
  if (!inst) return;
  const was = playing;
  stop();
  show(f);
  if (loop && (frame < loop.f0 || frame > loop.f1)) setLoop(true, true);
  if (was && keepPlaying) play();
}

// ── Parçalar (adım / sahne) arasında gezinme ve döngü ──
function hop(dir) {
  if (!inst) return;
  const segs = model.segments;
  if (!segs.length) return seek(frame + dir * comp.fps, { keepPlaying: true }); // kod kompozisyonu: bir saniye
  const starts = [...new Set(segs.map((s) => s.f0))];
  const target = dir > 0 ? starts.find((f) => f > frame) : starts.findLast((f) => f < frame);
  if (target != null) seek(target, { keepPlaying: true });
}
function setLoop(on, quiet) {
  if (!inst) return;
  if (!on) loop = null;
  else {
    const k = segmentAt(model, frame), s = model.segments[k];
    loop = s ? { f0: s.f0, f1: s.f1, seg: k } : { f0: 0, f1: last, seg: -1 };
    if (loop.f1 <= loop.f0) loop.f1 = Math.min(last, loop.f0 + 1);
  }
  timeline.setLoop(loop);
  $('loop').classList.toggle('on', !!loop); $('loop').setAttribute('aria-pressed', String(!!loop));
  if (!quiet) toast(loop ? (loop.seg >= 0 ? `Looping ${model.unit} ${model.segments[loop.seg].tag}` : 'Looping the whole film') : 'Loop off');
}

// ── Geçerli kareyi PNG olarak indirir (önizleme çözünürlüğünde; tam kare için: vithree still) ──
function savePng() {
  if (!inst) return;
  inst.renderFrame(frame); // çizim arabelleği kesin bu kareyi taşısın
  const name = `${id}-${String(frame).padStart(4, '0')}.png`;
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Saved ${name} (${inst.width}×${inst.height})`);
  }, 'image/png');
}

// ── Tuval sahneye sığdırılır (en-boy oranı korunur); önizleme çözünürlüğü yalnızca keskinliği belirler ──
function fit() {
  if (!canvas || !inst) return;
  const st = getComputedStyle($('stage')), w = $('stage').clientWidth - parseFloat(st.paddingLeft) * 2, h = $('stage').clientHeight - parseFloat(st.paddingTop) * 2;
  const k = Math.max(0.05, Math.min(w / inst.width, h / inst.height));
  canvas.style.width = `${Math.floor(inst.width * k)}px`; canvas.style.height = `${Math.floor(inst.height * k)}px`;
}
new ResizeObserver(fit).observe($('stage'));

// ── Kompozisyon yükleme: yeni tuval hazır olana kadar eskisi ekranda kalır (canlı yenilemede titreme olmaz) ──
function unmount() {
  inst?.dispose();
  inst?.renderer.forceContextLoss?.();
  inst = null;
}
async function load(next, at = 0, { resume = false, quiet = false } = {}) {
  const g = ++generation, same = next === id;
  const keepLoop = same && loop ? loop.seg : null;
  stop();
  id = next;
  const c = registry.compositions[id], err = registry.errors[id];
  $('pick').querySelector('b').textContent = id ?? '—';
  $('pick').querySelector('span').textContent = groupOf(id, c);
  $('pick').classList.toggle('bad', !c);
  refreshPicker();
  document.title = `${id} · vithree studio`;
  const fail = (title, message, file) => {
    unmount(); comp = null; model = null; loop = null;
    timeline?.destroy(); timeline = null;
    $('stage').querySelector('canvas')?.remove();
    document.body.classList.add('empty');
    $('meta').textContent = ''; $('now').innerHTML = ''; $('time').textContent = '';
    showError(title, message, file);
    frame = at; persist();
    stageEdit.refresh({ fresh: true });
    panel.setSegment(-1); panel.sync();
  };
  if (!c) return fail(err ? `${id} has a mistake in it` : `No such composition: ${id}`, err?.message ?? `Available: ${Object.keys(registry.compositions).join(', ')}`, err?.file);
  if (!quiet || !inst) veil('<span class="spin"></span>loading…', inst ? 'busy' : '');
  const fresh = document.createElement('canvas');
  let mounted;
  try { mounted = await mount(c, { canvas: fresh, scale }); } catch (e) {
    console.error(e);
    if (g === generation) fail(`${id} failed to start`, e.message ?? String(e));
    return;
  }
  if (g !== generation) { mounted.dispose(); mounted.renderer.forceContextLoss?.(); return; }
  unmount();
  timeline?.destroy();
  inst = mounted; comp = c; canvas = fresh;
  inst.tap = tapViews(inst.renderer);
  stageEdit.refresh({ fresh: true }); // eski filmin hayaleti ve sürüklemesi kalmasın
  model = describe(comp); last = model.last;
  $('stage').querySelector('canvas')?.remove();
  $('stage').prepend(canvas);
  canvas.classList.toggle('alpha', !!inst.alpha); // saydam film: arkasında dama deseni görünür
  document.body.classList.remove('empty');
  veil('');
  $('meta').textContent = `${comp.width}×${comp.height} · ${comp.fps} fps · ${model.duration.toFixed(1)} s${comp.bpm ? ` · ${Math.round(comp.bpm)} BPM` : ''}${inst.alpha ? ' · transparent' : ''}`;
  if (!same) zoom = 1;
  timeline = createTimeline($('timeline'), model, {
    zoom,
    onSeek: (f) => seek(f),
    onJump: (f) => { seek(f, { keepPlaying: true }); panel.reveal(); },
    // Adım bloklarını sürüklemek (süre, sıra): düzenleyici modeli yazar, çizelge yalnızca hayaleti gösterir.
    edit: { can: panel.can, timing: panel.timing, retime: panel.retime, reorder: panel.reorder },
  });
  fit(); // çizelge kurulduktan sonra: alt bölümün yüksekliği artık belli
  show.seg = undefined; loop = null;
  frame = Math.max(0, Math.min(last, at));
  show(frame);
  // Canlı yenilemede döngü aynı parçada kalır (parça hâlâ varsa).
  if (keepLoop != null && (keepLoop < 0 || model.segments[keepLoop])) { const s = model.segments[keepLoop]; loop = s ? { f0: s.f0, f1: Math.max(s.f1, Math.min(last, s.f0 + 1)), seg: keepLoop } : { f0: 0, f1: last, seg: -1 }; }
  timeline.setLoop(loop);
  $('loop').classList.toggle('on', !!loop); $('loop').setAttribute('aria-pressed', String(!!loop));
  panel.sync();
  if (resume) play();
}

// ── Düğmeler ──
// Fareyle tıklanan düğme odağı bırakır: sonraki boşluk tuşu o düğmeyi değil oynatmayı tetikler.
const press = (el, fn) => el.addEventListener('click', (e) => { if (e.detail) el.blur(); fn(); });
press($('play'), toggle);
press($('prev'), () => hop(-1));
press($('next'), () => hop(1));
press($('loop'), () => setLoop(!loop));
press($('snap'), savePng);
press($('edit'), () => panel.toggle());
press($('zoomIn'), () => timeline?.zoomBy(1.6));
press($('zoomOut'), () => timeline?.zoomBy(1 / 1.6));
press($('zoomFit'), () => timeline?.fit());
$('timeline').addEventListener('zoom', (e) => { zoom = e.detail; $('zoomFit').textContent = zoom > 1.01 ? `${zoom.toFixed(1)}×` : 'fit'; });
$('scale').value = String(scale);
if ($('scale').value !== String(scale)) { scale = 0.5; $('scale').value = '0.5'; }
$('scale').onchange = () => { scale = parseFloat($('scale').value); $('scale').blur(); load(id, frame, { resume: playing }); };
const keys = $('keys');
const toggleKeys = (on = keys.hidden) => { keys.hidden = !on; $('help').setAttribute('aria-expanded', String(on)); };
press($('help'), () => toggleKeys());
keys.addEventListener('click', (e) => { if (e.target === keys || e.target.closest('button')) toggleKeys(false); });

// ── Klavye ──
addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); picker.isOpen() ? picker.close(true) : picker.open(); return; }
  // ⌘S / Ctrl+S: düzenleyici açıkken dosyayı yazar (tarayıcının "sayfayı kaydet" penceresi yerine).
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's' && panel.isOpen()) { e.preventDefault(); panel.save(); return; }
  // ⌘Z / Ctrl+Z geri alır, ⇧⌘Z (ya da Ctrl+Y) yineler: düzenleyicide yazarken de, oynatıcıda sürükledikten sonra da aynı yığın.
  if ((e.metaKey || e.ctrlKey) && !e.altKey && tag !== 'INPUT' && tag !== 'SELECT' && (e.key.toLowerCase() === 'z' || (e.key.toLowerCase() === 'y' && e.ctrlKey && !e.metaKey))) {
    e.preventDefault();
    if (e.shiftKey || e.key.toLowerCase() === 'y') panel.redo(); else panel.undo();
    return;
  }
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { toggleKeys(false); picker.close(); panel.closeDialog(); return; }
  if (e.code === 'KeyE') { e.preventDefault(); panel.toggle(); return; }
  if (e.key === '/') { e.preventDefault(); picker.open(); return; }
  if (e.key === '?') { e.preventDefault(); toggleKeys(); return; }
  if (!inst) return;
  const second = comp.fps;
  switch (e.code) {
    case 'Space': e.preventDefault(); toggle(); break;
    case 'ArrowRight': e.preventDefault(); seek(frame + (e.shiftKey ? second : 1)); break;
    case 'ArrowLeft': e.preventDefault(); seek(frame - (e.shiftKey ? second : 1)); break;
    case 'ArrowDown': case 'BracketRight': e.preventDefault(); hop(1); break;
    case 'ArrowUp': case 'BracketLeft': e.preventDefault(); hop(-1); break;
    case 'Home': e.preventDefault(); seek(0); break;
    case 'End': e.preventDefault(); seek(last); break;
    case 'KeyL': setLoop(!loop); break;
    case 'KeyS': savePng(); break;
    case 'Equal': case 'NumpadAdd': timeline.zoomBy(1.6); break;
    case 'Minus': case 'NumpadSubtract': timeline.zoomBy(1 / 1.6); break;
    case 'Digit0': timeline.fit(); break;
    default:
  }
});

// ── Açılış: adres çubuğu → bu sekmenin son durumu → son açılan → ilk film ──
async function boot() {
  try { registry = await import('../compositions/index.js'); } catch (e) {
    console.error(e);
    document.body.classList.add('empty');
    showError('The compositions could not be loaded', `A film or composition file does not parse (the dev server names the file and the line).\n\n${e.message ?? String(e)}`);
    // Dosya düzelene kadar arada bir yeniden denenir; düzelince sayfa kendiliğinden açılır.
    // (?t= Vite'ın kendi önbellek kırıcısıdır: sunucuda ikinci bir modül düğümü oluşturmaz, canlı yenileme bozulmaz.)
    const retry = setInterval(() => import(/* @vite-ignore */ `/src/compositions/index.js?t=${Date.now()}`).then(() => { clearInterval(retry); location.reload(); }, () => {}), 1500);
    return;
  }
  const all = registry.compositions, known = (x) => x && (all[x] || registry.errors[x]);
  const ids = Object.keys(all);
  const first = [q.get('comp'), session.id, remembered.id].find(known) ?? ids.find((x) => all[x].screenplay) ?? ids[0];
  // Kare: adres çubuğundaki değer elle değiştirilmişse o geçerlidir; yoksa bu sekmede en son görülen kare.
  let at = 0;
  if (q.get('comp') === first || !q.get('comp')) {
    if (session.id === first && (urlFrame === (session.url ?? null) || !q.get('comp'))) at = session.frame ?? 0;
    else at = urlFrame ?? 0;
  }
  if (session.id === first && session.zoom) zoom = session.zoom;
  const z = zoom;
  await load(first, at);
  if (z > 1 && timeline) { timeline.zoomBy(z); }
}
await boot();

// ── Canlı yenileme: film JSON'u, kompozisyon ya da kit dosyası değişince sayfa yenilenmeden yeniden kurulur;
//    kompozisyon, kare, döngü ve oynatma durumu korunur. (Çekirdek değişirse Vite sayfayı yeniler; kare yine korunur.) ──
if (import.meta.hot) {
  import.meta.hot.accept('../compositions/index.js', (mod) => {
    if (!mod) return;
    registry = mod;
    if (pendingOpen && (mod.compositions[pendingOpen] || mod.errors[pendingOpen])) { openFilm(pendingOpen); return; }
    // Arka arkaya gelen güncellemelerde (tek kayıt iki olay üretebilir) oynatma niyeti kaybolmasın.
    hotPlay ||= playing;
    const g = generation + 1;
    load(id, frame, { quiet: true }).then(() => {
      if (g !== generation) return; // daha yeni bir yükleme bunu geçersiz kıldı
      if (inst) { toast(`Reloaded · still on frame ${frame}`); if (hotPlay) play(); }
      hotPlay = false;
    });
  });
}
