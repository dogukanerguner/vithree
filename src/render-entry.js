// Başsız Chrome'da çalışan render ucu. CLI bu sayfadaki window.__vithree ile konuşur.
import { mount } from './core/runtime.js';
import { openBuildCache, closeBuildCache, buildCacheStats, cachedGet, cachedPut } from './core/cache.js';
import { encodeWav, renderAudio } from './core/audio.js';
import { createReader } from './core/readback.js';
import { loadComposition, problemText, setVars, setSubtitles } from './registry.js';

const q = new URLSearchParams(location.search);
let comp = null; // yalnız istenen film yüklenir: başka bir dosyadaki yanlış buraya ulaşmaz (bkz. registry.js)
const canvas = document.getElementById('c');
const sink = q.get('sink');
let inst, ws, probe, reader;

// Sesi yalnız ilk sekme üretir (uzun filmde saniyeler sürer); ötekiler (?audio=shared) bitmiş sesi ve kare analizini ondan alır. Aynı kaynaktaki
// sekmeler BroadcastChannel ile konuşur: isteyen "need" yollar, sesi olan yanıtlar. Örnekler ve analiz değerleri olduğu gibi kopyalanır.
const channel = new BroadcastChannel('vithree-audio');
function offerAudio(a, frames) {
  const { buffer, mastering, lines, bandCount } = a, sums = new Float64Array(frames * 4), bands = new Float32Array(frames * bandCount), channels = [];
  for (let f = 0; f < frames; f++) { const v = a.at(f); sums.set([v.level, v.low, v.mid, v.high], f * 4); bands.set(v.bands, f * bandCount); }
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  channel.onmessage = ({ data }) => { if (data.need === comp.id) channel.postMessage({ audio: comp.id, frames, sampleRate: buffer.sampleRate, channels, mastering, lines, bandCount, sums, bands }); };
}
async function sharedAudio() {
  const d = await new Promise((res) => { channel.onmessage = ({ data }) => data.audio === comp.id && res(data); channel.postMessage({ need: comp.id }); });
  channel.onmessage = null;
  return revive(d);
}
/**
 * Ses filmin tarifinin ve kullandığı ses dosyalarının saf işlevidir: kalıcı bellek açıksa (CLI) bir kez üretilir, sonra diskten gelir.
 * Kayıt: [başlık (JSON), kare toplamları, bantlar, kanallar…]. Anahtar filmin tarifidir (comp.cacheKey; kod verilen filmde yoktur);
 * başlık dosyaların sürüm işaretlerini taşır, biri değiştiyse ses yeniden üretilir.
 */
let soundNote = null; // ses neden bellekte değil (--debug)
async function cachedSound(c) {
  const key = c.cacheKey ? `audio:${c.cacheKey}` : null, hit = key && cachedGet(key);
  if (hit) {
    const [head, sums, bands, ...channels] = hit, H = JSON.parse(new TextDecoder().decode(head));
    if ((await Promise.all((H.files ?? []).map(async ([url, tag]) => (await fileTag(url)) === tag))).every(Boolean)) return revive({ ...H, sums, bands, channels }); // dosyalar da aynıysa
  }
  const a = await renderAudio(c), tags = await Promise.all(a.files.map(async (url) => [url, await fileTag(url)])), known = tags.every(([, t]) => t);
  soundNote = !key ? 'not cached: the film is built in code' : !known ? 'not cached: a sound file has no version mark' : null;
  if (key && known) {
    const frames = c.durationInFrames, sums = new Float64Array(frames * 4), bands = new Float32Array(frames * a.bandCount), channels = [];
    for (let f = 0; f < frames; f++) { const v = a.at(f); sums.set([v.level, v.low, v.mid, v.high], f * 4); bands.set(v.bands, f * a.bandCount); }
    for (let ch = 0; ch < a.buffer.numberOfChannels; ch++) channels.push(a.buffer.getChannelData(ch).slice());
    cachedPut(key, [new TextEncoder().encode(JSON.stringify({ frames, sampleRate: a.buffer.sampleRate, mastering: a.mastering, lines: a.lines, bandCount: a.bandCount, files: tags })), sums, bands, ...channels]);
  }
  return a;
}
/** Bir ses dosyasının sürüm işareti (sunucunun ETag'i: boy ve değişme zamanı); alınamazsa null. Dosya değişince bellekteki ses kullanılmaz. */
async function fileTag(url) { try { const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); return r.ok ? r.headers.get('etag') ?? r.headers.get('last-modified') : null; } catch { return null; } }
function revive(d) {
  const buffer = new AudioBuffer({ length: d.channels[0].length, numberOfChannels: d.channels.length, sampleRate: d.sampleRate });
  d.channels.forEach((c, i) => buffer.copyToChannel(c, i));
  const at = (frame) => { const f = Math.min(d.frames - 1, Math.max(0, Math.round(frame))), k = f * 4; return { level: d.sums[k], low: d.sums[k + 1], mid: d.sums[k + 2], high: d.sums[k + 3], bands: d.bands.subarray(f * d.bandCount, (f + 1) * d.bandCount) }; };
  return { buffer, mastering: d.mastering, lines: d.lines, bandCount: d.bandCount, at };
}

// CLI'den gelen iletiler: "frame 12" (o kareyi çiz), "end" (kare kalmadı), "ok" (ses alındı).
let onNote = null;
async function connect() {
  if (ws) return;
  ws = new WebSocket(sink);
  ws.binaryType = 'arraybuffer';
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CLI alıcısına bağlanılamadı')); });
  ws.onmessage = ({ data }) => onNote?.(data);
  ws.onerror = ws.onclose = () => onNote?.(null);
}
const lost = () => new Error('CLI bağlantısı koptu');
/** Başlık + ikili gövde. */
function send(head, body) { ws.send(head); ws.send(body); }

window.__vithree = {
  get inst() { return inst; }, // ölçüm ve hata ayıklama betikleri için: kurulu film (renderer, stage)
  problem: null, // film bulunamadıysa ya da hatalıysa { text, code } (CLI bunu yazar; code: tarayıcının ayrıntısını söylemediği JavaScript dosyası)
  /** ?comp= verilmemişse sayfa boş durur: `vithree info`, `list`, `audio` ve `voice` kendi yükleyeceğini kendi yükler. */
  ready: (async () => {
    const id = q.get('comp');
    if (q.get('subtitles') === 'off') setSubtitles(false); /* render --subtitles off: çizgi film altyazısız çizilir */
    if (q.get('vars')) setVars(JSON.parse(q.get('vars'))); /* --set, --vars, --data: filmdeki {{ad}} yerlerinin değerleri; comp verilmeyen sayfada da (info, audio) geçerlidir */
    if (!id) return null;
    const found = await loadComposition(id);
    if (!found.comp) { window.__vithree.problem = { text: problemText(id, found), code: found.error?.code ?? null }; throw new Error(window.__vithree.problem.text); }
    comp = found.comp;
    // Denetim (?audio=brief): uzun bir çizgi filmin sesi dakikalar sürer ve resmi değiştirmez; atlanır, rapor bunu söyler (bkz. cli/lint.js).
    const mute = comp.screenplay && comp.audio && (q.get('audio') === 'off' || (q.get('audio') === 'brief' && comp.durationInFrames / comp.fps > 120)); // off: tek kare ve kontak tabakası sesi hiç kullanmaz
    if (q.get('cache') !== 'off') await openBuildCache(id); // kurulumun pahalı sonuçları diskten (src/core/cache.js)
    inst = await mount(comp, { canvas, scale: q.has('width') ? Math.min(1, q.get('width') / comp.width) : parseFloat(q.get('scale') ?? '1'), sound: cachedSound, ...(q.get('audio') === 'shared' && { sound: sharedAudio }), ...(mute && { sound: async () => null }) }).catch((e) => {
      if (found.file && e instanceof Error && e.constructor === Error) window.__vithree.problem = { text: `${found.file}: ${e.message}` }; // JSON filmin kurulum hatası (bulunamayan görsel gibi): dosyanın adıyla, kod yığını olmadan
      throw e;
    });
    const tMount = performance.now();
    inst.muted = !!mute;
    if (inst.audio) offerAudio(inst.audio, comp.durationInFrames);
    const gl = inst.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    await inst.prepareFrame(0);
    inst.renderFrame(0); // shader'ları ısıt
    await closeBuildCache();
    const stages = (globalThis.__vithreeSetup ?? []).map(([what, t], i, L) => [what, i ? t - L[i - 1][1] : 0]).slice(1); if (stages.length) stages.push(['the rest of the set-up', tMount - globalThis.__vithreeSetup.at(-1)[1]]); stages.push(['first frame (shaders)', performance.now() - tMount]);
    return {
      notes: comp.notes ?? null, ad: !!comp.promo, segments: (comp.promo?.blocks ?? comp.screenplay?.steps ?? []).map((b) => [b.t0 ?? b.t, b.t1]), // still: kare verilmemişse iyi bir kare seçmek için
      id: comp.id, width: inst.width, height: inst.height, fps: comp.fps,
      durationInFrames: comp.durationInFrames, alpha: inst.alpha, hasAudio: !!inst.audio, voices: comp.screenplay?.voices ?? null, serial: !!globalThis.__vithreeSerial,
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'bilinmiyor',
      stages, // [aşama, ms]: kurulumun nereye gittiği (--debug)
      soundNote,
      captions: comp.screenplay?.scenes ? comp.screenplay.scenes.flatMap((C) => C.subtitles.map((l) => ({ t0: l.t0, t1: l.t1, end: l.end, text: l.text, speaker: l.speaker, italic: !!l.italic }))) : null, /* altyazı dosyası için (render --captions) */
      cache: buildCacheStats(), // { tür: [okunan, kurulan] } ya da null: kalıcı bellekten ne geldi (--debug)
    };
  })(),

  /** Karelerin yolda hangi biçimde olacağı (ffmpeg'in adıyla) ve tek sekmede bir karenin kabaca maliyeti (ms): JS + çizim çağrıları, GPU. */
  async measure(frames) {
    reader ??= createReader(inst.renderer, inst.width, inst.height, { alpha: inst.alpha });
    let cpu = 0, gpu = 0;
    for (const f of frames) {
      const g = f + 1 < comp.durationInFrames ? f + 1 : f - 1;
      await inst.prepareFrame(f); inst.renderFrame(f);                    // ilk çizim gölgelendirici derleyebilir: komşu kare ölçülür
      await reader.finish(reader.start());
      if (g >= 0) await inst.prepareFrame(g);
      const t0 = performance.now(); inst.renderFrame(Math.max(0, g)); const t1 = performance.now(), shot = reader.start(); await reader.finish(shot);
      cpu += t1 - t0; gpu += performance.now() - t1;
    }
    return { format: reader.format, cpu: cpu / frames.length, gpu: gpu / frames.length };
  },

  /**
   * CLI'nin verdiği kareleri çizip yollar. İki kare aynı anda yoldadır: biri GPU'da çizilip kopyalanırken sekme ötekini hazırlar.
   * Geri basınç CLI'dedir: ffmpeg yetişemezse yeni kare numarası gecikir.
   */
  async renderFrames(sub = 1, lead = 0) { // sub > 1: hareket bulanıklığı için ara kareler; CLI'nin k numarası k / sub karesidir (render --motion-blur)
    reader ??= createReader(inst.renderer, inst.width, inst.height, { alpha: inst.alpha });
    const todo = [], shots = [], ms = { draw: 0, read: 0, wait: 0, frames: 0 };
    let ended = false, wake = null;
    await connect();
    onNote = (m) => { if (m === null) ended = 'lost'; else if (m === 'end') ended = true; else todo.push(+m.slice(6)); wake?.(); };
    ws.send('ready');
    while (true) {
      const t0 = performance.now();
      if (!todo.length && !ended && !shots.length) { await new Promise((r) => { wake = r; }); wake = null; ms.wait += performance.now() - t0; continue; }
      if (ended === 'lost') throw lost();
      const more = todo.length > 0;
      if (more) {
        const f = todo.shift(), at = Math.max(0, Math.min(comp.durationInFrames - 1, (f + lead) / sub)); // obtüratör kareden sonra açılır: kesmenin öncesi karışmaz
        await inst.prepareFrame(at);
        const t1 = performance.now();
        inst.renderFrame(at);
        shots.push([f, reader.start()]);
        ms.draw += performance.now() - t1; ms.frames++;
      }
      if (shots.length > 1 || (!more && shots.length)) {
        const t1 = performance.now(), [f, shot] = shots.shift(), bytes = await reader.finish(shot);
        ms.read += performance.now() - t1;
        send(`frame ${f}`, bytes);
      } else if (!more && ended) break;
    }
    onNote = null;
    ws.send(`done ${JSON.stringify(ms)}`);
    return ms;
  },

  async sendAudio() {
    await connect();
    await new Promise((res, rej) => { onNote = (m) => (m === null ? rej(lost()) : res()); send('audio', encodeWav(inst.audio.buffer)); });
    onNote = null;
  },

  async still(frame) {
    await inst.prepareFrame(frame);
    inst.renderFrame(frame);
    return canvas.toDataURL('image/png');
  },

  /**
   * Kontak sayfası: `every` saniyede bir kare, `cols` sütunda; her hücrenin üstünde zamanı, karesi ve adımı (reklamda sahnesi) yazar.
   * Hücre, kendi süresinin ortasındaki kareyi gösterir (ilk kare siyahtır). Döner: { png, count, width }.
   */
  async sheet({ every, cols, labels }) {
    const N = comp.durationInFrames, S = every * comp.fps, frames = [];
    for (let k = 0; ; k++) { const f = Math.ceil((k + 0.5) * S - 1e-6); if (f >= N) break; frames.push(f); }
    if (!frames.length) frames.push(N >> 1);
    const rows = Math.ceil(frames.length / cols), ratio = inst.height / inst.width, MAX = 16000; // tarayıcının en büyük tuvali
    const bar = (w) => (labels ? Math.max(14, Math.round(w * 0.05)) : 0);
    let w = inst.width; while (w > 40 && (rows * (Math.round(w * ratio) + bar(w)) > MAX || cols * w > MAX)) w -= 2;
    const h = Math.round(w * ratio), b = bar(w), used = Math.min(cols, frames.length), page = document.createElement('canvas'), g = page.getContext('2d');
    page.width = used * w; page.height = rows * (h + b);
    g.fillStyle = '#15151b'; g.fillRect(0, 0, page.width, page.height); g.textBaseline = 'middle'; g.imageSmoothingQuality = 'high';
    const parts = comp.screenplay?.steps?.map((s) => ({ t: s.t, t1: s.t1, name: `step ${comp.screenplay.scenes.length > 1 ? `${s.scene}.` : ''}${s.index}` })) ?? comp.promo?.blocks.map((s, i, B) => ({ t: s.t0, t1: i === B.length - 1 ? Infinity : s.t1, name: `scene ${i + 1} ${s.type}` })) ?? [];
    for (const [i, f] of frames.entries()) {
      const x = (i % cols) * w, y = Math.floor(i / cols) * (h + b), t = f / comp.fps;
      await inst.prepareFrame(f); inst.renderFrame(f);
      g.drawImage(canvas, x, y + b, w, h);
      if (!b) continue;
      const px = Math.round(b * 0.62), part = parts.find((p) => t >= p.t - 1e-6 && t < p.t1 - 1e-6)?.name ?? '';
      g.font = `600 ${px}px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace`;
      g.fillStyle = '#ffd98a'; g.textAlign = 'left'; g.fillText(`${t.toFixed(1)} s`, x + px * 0.5, y + b / 2 + 1);
      const at = g.measureText(`${t.toFixed(1)} s`).width; g.fillStyle = '#9a9aa8'; g.fillText(`frame ${f}`, x + px * 1.4 + at, y + b / 2 + 1);
      g.fillStyle = '#ffffff'; g.textAlign = 'right'; g.fillText(part, x + w - px * 0.5, y + b / 2 + 1, w * 0.5);
      g.fillStyle = '#3a3a46'; g.fillRect(x, y, 1, h + b);
    }
    return { png: page.toDataURL('image/png'), count: frames.length, width: w };
  },

  // ── Denetim ve parmak izi (kareleri değiştirmez; yalnız istendiğinde yüklenir) ──
  /** Son çizilen durağan karenin pozlaması: `vithree still` uyarısı için. */
  async stillExposure(frame) {
    const P = (await import('./kit/lint.js')).createProbe(inst);
    try { return await P.exposure(frame); } finally { P.dispose(); }
  },
  async lintStart() {
    probe = (await import('./kit/lint.js')).createProbe(inst);
    const T = probe.timeline(), subs = await probe.subtitles(); let motion = [], cuts = [];
    if (T.kind === 'screenplay') { // hareket: her karede eklemler ve kamera, çizmeden
      const [{ sampleMotion }, { judgeMotion }] = await Promise.all([import('./kit/motionprobe.js'), import('./kit/motionlint.js')]), M = sampleMotion(comp);
      if (M) { motion = judgeMotion(M, T); cuts = M.shots.map((s) => [s.f0, s.f1, !!s.via]); }
    }
    return { T, subs, motion, cuts };
  },
  lintFrame: (frame, subjects) => probe.frame(frame, { subjects }),
  lintFlicker: (ranges, dense) => probe.flicker(ranges, dense),
  lintPure: (frames) => probe.pure(frames),
  /** Hareket şeridi: art arda `count` kare tek görselde, her hücrede kare numarası (`vithree lint --motion`). mark: bulgunun karesi. */
  async strip({ frame, count = 12, cols = 4, label = '' }) {
    const last = comp.durationInFrames - 1, f0 = Math.max(0, Math.min(last - count + 1, frame - (count >> 1))), n = Math.min(count, last - f0 + 1), w = inst.width, h = inst.height, page = document.createElement('canvas'), g = page.getContext('2d'), bar = 22;
    page.width = w * Math.min(cols, n); page.height = h * Math.ceil(n / cols) + bar;
    g.fillStyle = '#15151b'; g.fillRect(0, 0, page.width, page.height); g.font = '600 13px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'middle'; g.fillStyle = '#ffd98a'; g.fillText(label, 8, bar / 2);
    for (let i = 0; i < n; i++) {
      const f = f0 + i, x = (i % cols) * w, y = bar + Math.floor(i / cols) * h, hit = f === frame;
      await inst.prepareFrame(f); inst.renderFrame(f); g.drawImage(canvas, x, y);
      g.fillStyle = hit ? '#ff4d5e' : 'rgba(0,0,0,0.6)'; g.fillRect(x, y, 52, 18); g.fillStyle = '#ffffff'; g.fillText(String(f), x + 6, y + 9);
      if (hit) { g.strokeStyle = '#ff4d5e'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3); }
    }
    return page.toDataURL('image/png');
  },
  instance: () => inst,
  /** Sesin özeti (50 ms'lik dilimlerin gücü ve örnekten örneğe değişimi): `--changed` yalnız sesin değiştiğini de görsün. Ses aynı makinede bit bit aynıdır; yuvarlanması, eski özetlerle ve başka bir Chrome sürümüyle de karşılaştırılabilsin diyedir. */
  audioPrint() {
    const b = inst.audio?.buffer, out = [];
    if (!b) return null;
    const n = Math.round(b.sampleRate / 20);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i += n) { const end = Math.min(d.length, i + n); let e = 0, z = 0; for (let k = i; k < end; k++) { e += d[k] * d[k]; if (k > i) z += Math.abs(d[k] - d[k - 1]); } out.push(+Math.sqrt(e / (end - i)).toFixed(5), +(z / (end - i)).toFixed(5)); } }
    return out;
  },
  /** Karelerin kısa özetleri (`vithree render --changed`): kare başına 64 bitlik FNV. */
  async fingerprint({ first, last, step, offset }) {
    const buf = new Uint8Array(inst.width * inst.height * 4), words = new Uint32Array(buf.buffer), out = [];
    for (let f = first + offset; f <= last; f += step) {
      await inst.prepareFrame(f);
      inst.renderFrame(f); inst.readPixels(buf);
      let a = 2166136261, b = 3141592653;
      for (let i = 0; i < words.length; i++) { a = Math.imul(a ^ words[i], 16777619); b = Math.imul(b ^ (words[i] >>> 7) ^ a, 2246822519); }
      out.push([f, (a >>> 0).toString(36) + (b >>> 0).toString(36)]);
    }
    return out;
  },
};
window.__vithree.ready.catch(() => {}); // bekleyen, hatayı kendisi alır; "yakalanmamış söz" iletisi yinelenmesin
