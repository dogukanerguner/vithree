// Ses de koddur: kompozisyon bir WebAudio grafiği kurar, OfflineAudioContext onu
// gerçek zamandan bağımsız render eder. Sonuç hem mp4'e gömülür hem de kare kare
// analiz edilip (FFT) görsellere beslenir.

const SAMPLE_RATE = 48000;
export const BAND_COUNT = 32;

// Sıralı toplama. Chrome, bir girişe bağlanan kaynakları bellek adresine göre dizilen bir kümede tutar ve o sırayla
// toplar. Kayan noktalı toplama birleşmeli olmadığından üç ve daha çok kaynağın toplamı her render'da son bitte
// değişir (~1e-7); bu da ses analizini, analizle sürülen görselleri (birkaç pikselde ±1) ve WAV'ı oynatır.
// Çözüm: bir girişe en çok iki kaynak bağlanır. Üçüncü kaynak gelince öndeki ikisi birim kazançlı bir ara düğümde
// toplanır: ((k1 + k2) + k3) + k4 … sırası bağlanma sırasıdır; iki sayının toplamı ise sıradan bağımsızdır.
const books = new WeakMap(); // OfflineAudioContext → bağlantı defteri (yalnızca renderAudio'nun kurduğu bağlamlar)

function orderedMixing(ctx) {
  const P = AudioNode.prototype;
  if (!P.connect.vithreeOrdered) {
    const connect = P.connect, disconnect = P.disconnect;
    P.connect = function (dest, output = 0, input = 0) {
      const book = books.get(this.context);
      if (!book) return connect.apply(this, arguments);
      const toParam = dest instanceof AudioParam;
      if (toParam) input = 0;
      const slot = book.slot(dest, input), key = `${book.id(this)}:${output}`;
      if (!slot.at.has(key)) {                                   // aynı bağlantıyı yinelemek WebAudio'da etkisizdir
        const wire = (src, out) => (toParam ? connect.call(src, dest, out) : connect.call(src, dest, out, input));
        if (slot.direct.length === 2) {
          const sum = this.context.createGain();
          if (!toParam) sum.channelInterpretation = dest.channelInterpretation;
          for (const k of slot.direct) {
            const [src, out] = slot.at.get(k);
            if (toParam) disconnect.call(src, dest, out); else disconnect.call(src, dest, out, input);
            connect.call(src, sum, out, 0);
            slot.at.set(k, [src, out, sum, true]);
          }
          wire(sum, 0);
          slot.at.set(`${book.id(sum)}:0`, [sum, 0, dest, false]);
          slot.direct = [`${book.id(sum)}:0`];
        }
        wire(this, output);
        slot.at.set(key, [this, output, dest, false]);
        slot.direct.push(key);
      }
      return toParam ? undefined : dest;
    };
    P.disconnect = function (dest, output, input) {
      const book = books.get(this.context);
      if (!book) return disconnect.apply(this, arguments);
      const all = dest == null || typeof dest === 'number';      // disconnect() ve disconnect(çıkış)
      if (all) { disconnect.apply(this, arguments); output = dest; }
      for (const slot of book.slots.values()) {
        if (!all && (slot.dest !== dest || (input != null && slot.input !== input))) continue;
        for (const [key, [src, out, target, inner]] of [...slot.at]) {
          if (src !== this || (output != null && out !== output)) continue;
          if (!all) { if (inner) disconnect.call(src, target, out, 0); else if (dest instanceof AudioParam) disconnect.call(src, dest, out); else disconnect.call(src, dest, out, slot.input); }
          slot.at.delete(key);
          slot.direct = slot.direct.filter((k) => k !== key);
        }
      }
    };
    P.connect.vithreeOrdered = true;
  }
  const ids = new Map(), slots = new Map();
  const id = (o) => { if (!ids.has(o)) ids.set(o, ids.size); return ids.get(o); };
  books.set(ctx, {
    id, slots,
    slot(dest, input) {
      const k = `${id(dest)}:${input}`;
      if (!slots.has(k)) slots.set(k, { dest, input, direct: [], at: new Map() }); // at: anahtar → [kaynak, çıkış, bağlandığı düğüm, ara düğümde mi]
      return slots.get(k);
    },
  });
}

/**
 * Kompozisyonun sesini render eder. stem: 'music' | 'voice' | 'sfx' → yalnızca o kanal (createBand'in kanalları; ölçüm
 * içindir). raw: tepe normalizasyonu yapılmaz.
 */
export async function renderAudio(comp, { stem = null, raw = false } = {}) {
  const duration = comp.durationInFrames / comp.fps;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE);
  orderedMixing(ctx);
  if (stem) ctx.vithreeStem = stem;
  let buffer;
  try {
    await comp.audio(ctx, { duration, bpm: comp.bpm, fps: comp.fps });
    buffer = await ctx.startRendering();
  } finally {
    books.delete(ctx);
  }
  if (!raw) normalize(buffer, comp.peak ?? 0.89);
  return { buffer, ...analyze(buffer, comp.fps, comp.durationInFrames) };
}

function normalize(buffer, target) {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  }
  if (peak < 1e-6) return;
  const g = target / peak;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= g;
  }
}

// Yerinde radix-2 FFT.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Her video karesi için: genel seviye + 32 logaritmik bant + bas/orta/tiz. */
export function analyze(buffer, fps, frames) {
  const N = 2048;
  const sr = buffer.sampleRate;
  const L = buffer.getChannelData(0);
  const R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));

  const edges = [];
  for (let b = 0; b <= BAND_COUNT; b++) edges.push(35 * Math.pow(14000 / 35, b / BAND_COUNT));

  const bands = new Float32Array(frames * BAND_COUNT);
  const level = new Float32Array(frames);
  const re = new Float32Array(N), im = new Float32Array(N);

  for (let f = 0; f < frames; f++) {
    const start = Math.round((f / fps) * sr) - N / 2;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const s = start + i;
      const v = s >= 0 && s < L.length ? (L[s] + R[s]) * 0.5 : 0;
      sum += v * v;
      re[i] = v * win[i];
      im[i] = 0;
    }
    level[f] = Math.sqrt(sum / N);
    fft(re, im);
    for (let b = 0; b < BAND_COUNT; b++) {
      const lo = Math.max(1, Math.floor((edges[b] / sr) * N));
      const hi = Math.max(lo + 1, Math.ceil((edges[b + 1] / sr) * N));
      let p = 0;
      for (let k = lo; k < hi; k++) p += re[k] * re[k] + im[k] * im[k];
      bands[f * BAND_COUNT + b] = Math.sqrt(p / (hi - lo));
    }
  }

  // Bant başına normalizasyon + hızlı atak / yavaş bırakma yumuşatması.
  const release = Math.pow(0.82, 60 / fps);
  for (let b = 0; b < BAND_COUNT; b++) {
    let max = 1e-9;
    for (let f = 0; f < frames; f++) max = Math.max(max, bands[f * BAND_COUNT + b]);
    let prev = 0;
    for (let f = 0; f < frames; f++) {
      const v = Math.pow(bands[f * BAND_COUNT + b] / max, 0.8);
      prev = Math.max(v, prev * release);
      bands[f * BAND_COUNT + b] = prev;
    }
  }
  let maxLevel = 1e-9;
  for (let f = 0; f < frames; f++) maxLevel = Math.max(maxLevel, level[f]);
  for (let f = 0; f < frames; f++) level[f] /= maxLevel;

  const avg = (f, a, b) => {
    let s = 0;
    for (let i = a; i < b; i++) s += bands[f * BAND_COUNT + i];
    return s / (b - a);
  };

  return {
    bandCount: BAND_COUNT,
    /** Bir karedeki ses özeti. bands: Float32Array(32) görünümü. */
    at(frame) {
      const f = Math.min(frames - 1, Math.max(0, Math.round(frame)));
      return {
        level: level[f],
        low: avg(f, 0, 6),
        mid: avg(f, 10, 20),
        high: avg(f, 22, 32),
        bands: bands.subarray(f * BAND_COUNT, (f + 1) * BAND_COUNT),
      };
    },
  };
}

/** AudioBuffer → 16-bit PCM WAV. */
export function encodeWav(buffer) {
  const ch = buffer.numberOfChannels, n = buffer.length, sr = buffer.sampleRate;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true);
  out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = [];
  for (let c = 0; c < ch; c++) data.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i]));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  return out.buffer;
}

/** Bir ses dosyasını (mp3, wav, m4a…) AudioBuffer olarak yükler. audio(ctx) içinde kullanılır. */
export async function loadAudio(ctx, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load audio file: ${url} (${res.status})`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}
