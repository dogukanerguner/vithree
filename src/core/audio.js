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
  // Otomatik müzik (kit: autoScore) audio() bittikten sonra yazılır: replikler ve efektler o zaman bellidir, müzik
  // onlara göre düzenlenir. vithreeCues: müziğin vurgulayacağı anlar (sn) — kompozisyonun `cues` alanı, yoksa
  // reklamın sahne başlangıçları ya da senaryonun sahne geçişleri.
  ctx.vithreeFlush = [];
  ctx.vithreeCues = comp.cues ?? comp.promo?.blocks?.slice(1).map((b) => b.t0) ?? sceneStarts(comp.screenplay) ?? [];
  let buffer;
  try {
    await comp.audio(ctx, { duration, bpm: comp.bpm, fps: comp.fps });
    for (const flush of ctx.vithreeFlush) flush();
    buffer = await ctx.startRendering();
  } finally {
    books.delete(ctx);
  }
  // Analiz düzeye bağlı değildir (bant başına normalize edilir); sınırlamadan önce yapılır ki görseller ondan etkilenmesin.
  const analysis = analyze(buffer, comp.fps, comp.durationInFrames);
  const mastering = raw ? null : master(buffer, comp.crest ?? 12.5);
  if (!raw) normalize(buffer, comp.peak ?? 0.89);
  return { buffer, mastering, ...analysis };
}

// ───────────────────────── Yükseklik ve son sınırlama ─────────────────────────
// CLI sesi -14 LUFS'e getirir. Tepesi ortalamasına göre çok yüksek bir miks (kısa vuruşlar, seyrek replikler) o kazançla
// 0 dB'yi aşar ve iş ffmpeg'in sınırlayıcısına kalır. Bunun yerine burada, tepe/yükseklik oranı `crest` dB'yi (12,5)
// geçiyorsa yalnızca aşan tepeler ileriye bakan bir sınırlayıcıyla indirilir: önizlemede ve mp4'te aynı ses, pompalama yok.

/** ITU-R BS.1770 bütünleşik yükseklik (LUFS): K ağırlığı + 400 ms'lik bloklar + mutlak (-70) ve göreli (-10) kapı. */
export function loudness(buffer) {
  const sr = buffer.sampleRate, ch = buffer.numberOfChannels, n = buffer.length;
  const block = Math.round(sr * 0.4), hop = Math.round(sr * 0.1), count = Math.max(0, Math.floor((n - block) / hop) + 1);
  if (!count) return -Infinity;
  const sums = new Float64Array(count), acc = new Float64Array(Math.ceil(n / hop));
  for (let c = 0; c < ch; c++) {
    const d = buffer.getChannelData(c);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, v1 = 0, v2 = 0; // iki biquad: üst raf (+4 dB) ve 38 Hz üst geçiren (48 kHz katsayıları)
    for (let i = 0; i < n; i++) {
      const x = d[i], y = 1.53512485958697 * x - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      const v = y - 2 * u1 + u2 + 1.99004745483398 * v1 - 0.99007225036621 * v2;
      u2 = u1; u1 = y; v2 = v1; v1 = v;
      acc[Math.floor(i / hop)] += v * v;
    }
  }
  const per = block / hop;
  for (let b = 0; b < count; b++) { let s = 0; for (let k = 0; k < per; k++) s += acc[b + k]; sums[b] = s / block; }
  const lufs = (p) => -0.691 + 10 * Math.log10(p);
  const mean = (gate) => { let s = 0, m = 0; for (let b = 0; b < count; b++) if (sums[b] > 0 && lufs(sums[b]) > gate) { s += sums[b]; m++; } return m ? s / m : 0; };
  const abs = mean(-70);
  if (!abs) return -Infinity;
  const gated = mean(lufs(abs) - 10);
  return gated ? lufs(gated) : -Infinity;
}

function peakOf(buffer) {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; } }
  return peak;
}

// İleriye bakan sınırlayıcı (kanallar bağlı): tavanı aşan her tepe için gereken kazanç 5 ms önceden yumuşakça alınır,
// 60 ms'de geri verilir. Çıkışta hiçbir örnek tavanı geçmez. Dönen: kazancın 1 dB'den çok indiği örneklerin payı.
function limit(buffer, ceiling) {
  const n = buffer.length, sr = buffer.sampleRate, W = Math.max(1, Math.round(sr * 0.005)), rel = 1 - Math.exp(-1 / (0.06 * sr));
  const chans = []; for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
  const g = new Float32Array(n + W).fill(1);
  for (let i = 0; i < n; i++) { let a = 0; for (const d of chans) a = Math.max(a, Math.abs(d[i])); if (a > ceiling) g[i] = ceiling / a; }
  // Kayan en küçük ([i, i+W]), sonra yavaş bırakma, sonra W örneklik ortalama (atak): sonuç her zaman g[i]'nin altındadır.
  const m = new Float32Array(n), q = new Int32Array(n + W); let head = 0, tail = 0;
  for (let i = 0, j = 0; i < n; i++) {
    for (; j <= i + W && j < n + W; j++) { while (tail > head && g[q[tail - 1]] >= g[j]) tail--; q[tail++] = j; }
    while (q[head] < i) head++;
    m[i] = g[q[head]];
  }
  let env = 1;
  for (let i = 0; i < n; i++) { env = m[i] < env ? m[i] : env + (m[i] - env) * rel; m[i] = env; }
  let sum = 0, busy = 0;
  for (let i = 0; i < n; i++) {
    sum += m[i]; if (i >= W) sum -= m[i - W];
    const k = sum / Math.min(i + 1, W);
    if (k < 0.891) busy++;
    for (const d of chans) d[i] *= k;
  }
  return busy / n;
}

/** Tepe/yükseklik oranını `crest` dB'ye indirir (en çok 8 dB). Dönen: { loudness, crest } (işlemden önce), reduced (tepelerden alınan dB), active (sınırlayıcının 1 dB'den çok çalıştığı sürenin payı). */
function master(buffer, crest) {
  const before = { loudness: loudness(buffer), crest: 0, reduced: 0, active: 0 };
  if (!Number.isFinite(before.loudness)) return before;
  before.crest = 20 * Math.log10(peakOf(buffer)) - before.loudness;
  for (let pass = 0; pass < 4; pass++) {
    const peak = peakOf(buffer), over = 20 * Math.log10(peak) - loudness(buffer) - crest;
    if (over < 0.1 || before.reduced >= 8) break;
    const cut = Math.min(over, 8 - before.reduced);
    before.active = Math.max(before.active, limit(buffer, peak * Math.pow(10, -cut / 20)));
    before.reduced += cut;
  }
  return before;
}

function sceneStarts(screenplay) {
  if (!screenplay?.steps) return null;
  const out = [];
  let scene = screenplay.steps[0]?.scene;
  for (const st of screenplay.steps) if (st.scene !== scene) { scene = st.scene; out.push(st.t); }
  return out;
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
