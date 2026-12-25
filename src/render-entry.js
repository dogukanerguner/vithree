// Başsız Chrome'da çalışan render ucu. CLI bu sayfadaki window.__vithree ile konuşur.
import { mount } from './core/runtime.js';
import { encodeWav, renderAudio } from './core/audio.js';
import { createReader } from './core/readback.js';
import { compositions } from './compositions/index.js';

const q = new URLSearchParams(location.search);
const comp = compositions[q.get('comp')];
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
  ready: (async () => {
    if (!comp) throw new Error(`No such composition: ${q.get('comp')} (available: ${Object.keys(compositions).join(', ')})`);
    inst = await mount(comp, { canvas, scale: parseFloat(q.get('scale') ?? '1'), ...(q.get('audio') === 'shared' && { sound: sharedAudio }) });
    if (inst.audio) offerAudio(inst.audio, comp.durationInFrames);
    const gl = inst.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    await inst.prepareFrame(0);
    inst.renderFrame(0); // shader'ları ısıt
    return {
      id: comp.id, width: inst.width, height: inst.height, fps: comp.fps,
      durationInFrames: comp.durationInFrames, hasAudio: !!inst.audio, voices: comp.screenplay?.voices ?? null, serial: !!globalThis.__vithreeSerial,
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'bilinmiyor',
    };
  })(),

  /** Karelerin yolda hangi biçimde olacağı (ffmpeg'in adıyla) ve tek sekmede bir karenin kabaca maliyeti (ms): JS + çizim çağrıları, GPU. */
  async measure(frames) {
    reader ??= createReader(inst.renderer, inst.width, inst.height);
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
  async renderFrames() {
    reader ??= createReader(inst.renderer, inst.width, inst.height);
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
        const f = todo.shift();
        await inst.prepareFrame(f);
        const t1 = performance.now();
        inst.renderFrame(f);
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

  // ── Denetim ve parmak izi (kareleri değiştirmez; yalnız istendiğinde yüklenir) ──
  /** Son çizilen durağan karenin pozlaması: `vithree still` uyarısı için. */
  async stillExposure(frame) {
    const P = (await import('./kit/lint.js')).createProbe(inst);
    try { return await P.exposure(frame); } finally { P.dispose(); }
  },
  async lintStart() {
    probe = (await import('./kit/lint.js')).createProbe(inst);
    return { T: probe.timeline(), subs: await probe.subtitles() };
  },
  lintFrame: (frame, subjects) => probe.frame(frame, { subjects }),
  /** Sesin özeti (50 ms'lik dilimlerin gücü ve örnekten örneğe değişimi): `--changed` yalnız sesin değiştiğini de görsün. Tam eşitlik aranmaz: ses, yüklemeden yüklemeye son basamakta oynar. */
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
