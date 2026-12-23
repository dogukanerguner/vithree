// Stüdyo: kompozisyonu tarayıcıda önizler. Oynatma saati sestir; kare = ses zamanı × fps.
// Aynı render(frame) fonksiyonu CLI'de de çalışır — önizlemede gördüğün, mp4'te aldığındır.
import { mount } from '../core/runtime.js';
import { compositions } from '../compositions/index.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const ids = Object.keys(compositions);
const compId = ids.includes(q.get('comp')) ? q.get('comp') : ids[0];
const scale = parseFloat(q.get('scale') ?? '0.5');

$('comp').innerHTML = ids.map((id) => `<option ${id === compId ? 'selected' : ''}>${id}</option>`).join('');
$('scale').value = String(scale);
const reload = () => (location.search = `?comp=${$('comp').value}&scale=${$('scale').value}`);
$('comp').onchange = $('scale').onchange = reload;

const comp = compositions[compId];
const inst = await mount(comp, { canvas: $('c'), scale });
const last = comp.durationInFrames - 1;
$('seek').max = last;
$('meta').textContent = `${comp.width}×${comp.height} · ${comp.fps} fps · ${(comp.durationInFrames / comp.fps).toFixed(1)} s${comp.bpm ? ` · ${comp.bpm} BPM` : ''}`;
$('status').remove();

// Senaryo filmlerinde adım şeridi: her adım süresi kadar yer kaplar, tıklanınca o adıma gidilir.
const steps = comp.screenplay?.steps ?? [];
const stepEls = steps.map((st) => {
  const el = document.createElement('i');
  el.style.setProperty('--w', Math.max(0.05, st.t1 - st.t));
  el.textContent = st.index;
  el.title = `${st.index}. ${st.shot ? `[${st.shot}] ` : ''}${st.label}`;
  if (st.shot) el.className = 'cut';
  el.onclick = () => { stop(); show(Math.round(st.t * comp.fps) + 1); };
  $('steps').appendChild(el);
  return el;
});
if (steps.length) {
  // Şerit, kaydırma çubuğuyla aynı zaman ölçeğinde dursun: baştaki ve sondaki boşluklar da yer tutar.
  const pad = (w, first) => { const e = document.createElement('s'); e.style.setProperty('--w', Math.max(0, w)); first ? $('steps').prepend(e) : $('steps').appendChild(e); };
  pad(steps[0].t, true);
  pad(comp.durationInFrames / comp.fps - steps.at(-1).t1, false);
  $('steps').classList.add('on'); $('stepLabel').classList.add('on');
}
let stepNow = -1;
function markStep(t) {
  const k = steps.findLastIndex((st) => st.t <= t + 1e-6);
  if (k === stepNow) return;
  stepEls[stepNow]?.classList.remove('now');
  stepEls[k]?.classList.add('now');
  stepNow = k;
  const st = steps[k];
  $('stepLabel').innerHTML = st ? `<b>step ${steps.some((x) => x.scene > 1) ? `${st.scene}.` : ''}${st.index}</b>${st.shot ? ` · ${st.shot}` : ''} · ${st.label.replace(/</g, '&lt;')}` : '';
}

let frame = Math.min(last, parseInt(q.get('frame') ?? '0', 10));
let playing = false, actx = null, source = null, startedAt = 0, startFrame = 0;

function show(f) {
  frame = Math.max(0, Math.min(last, Math.round(f)));
  if (inst.hasPrepare) inst.prepareFrame(frame).then(() => inst.renderFrame(frame)); else inst.renderFrame(frame);
  $('seek').value = frame;
  const t = frame / comp.fps;
  if (steps.length) markStep(t);
  $('time').textContent = `${t.toFixed(2).padStart(5, '0')} s · frame ${String(frame).padStart(4, '0')} / ${last}`;
}

function stop() {
  playing = false;
  source?.stop();
  source = null;
  $('play').textContent = '▶';
}

function play() {
  if (frame >= last) frame = 0;
  actx ??= new AudioContext();
  actx.resume();
  if (inst.audio) {
    source = actx.createBufferSource();
    source.buffer = inst.audio.buffer;
    source.connect(actx.destination);
    source.start(0, frame / comp.fps);
  }
  startedAt = actx.currentTime;
  startFrame = frame;
  playing = true;
  $('play').textContent = '❚❚';
  requestAnimationFrame(tick);
}

function tick() {
  if (!playing) return;
  const f = startFrame + (actx.currentTime - startedAt) * comp.fps;
  if (f >= last) {
    show(last);
    stop();
    return;
  }
  show(f);
  requestAnimationFrame(tick);
}

$('play').onclick = () => (playing ? stop() : play());
$('seek').oninput = (e) => {
  if (playing) stop();
  show(+e.target.value);
};
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  const step = e.shiftKey && comp.bpm ? Math.round((comp.fps * 60) / comp.bpm) : 1;
  if (e.code === 'Space') { e.preventDefault(); playing ? stop() : play(); }
  if (e.code === 'ArrowRight') { stop(); show(frame + step); }
  if (e.code === 'ArrowLeft') { stop(); show(frame - step); }
  if (e.code === 'Home') { stop(); show(0); }
});

show(frame);
