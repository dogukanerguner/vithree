// Ses de koddur: kompozisyon bir WebAudio grafiği kurar, OfflineAudioContext onu
// gerçek zamandan bağımsız render eder. Sonuç hem mp4'e gömülür hem de kare kare
// analiz edilip (FFT) görsellere beslenir.

import { bakeSpeech } from './voice.js';

const SAMPLE_RATE = 48000;
export const BAND_COUNT = 32;

// Sıralı toplama. Chrome, bir girişe bağlanan kaynakları bellek adresine göre dizilen bir kümede tutar ve o sırayla
// toplar. Kayan noktalı toplama birleşmeli olmadığından üç ve daha çok kaynağın toplamı her render'da son bitte
// değişir (~1e-7); bu da ses analizini, analizle sürülen görselleri (birkaç pikselde ±1) ve WAV'ı oynatır.
// Çözüm: bir girişe en çok iki kaynak bağlanır. Üçüncü kaynak gelince öndeki ikisi birim kazançlı bir ara düğümde
// toplanır: ((k1 + k2) + k3) + k4 … sırası bağlanma sırasıdır; iki sayının toplamı ise sıradan bağımsızdır.
const RING = 7;
const books = new WeakMap(); // OfflineAudioContext → bağlantı defteri (yalnızca renderAudio'nun kurduğu bağlamlar)

function orderedMixing(ctx) {
  const P = AudioNode.prototype;
  if (!P.connect.vithreeOrdered) {
    const connect = P.connect, disconnect = P.disconnect;
    P.connect = function (dest, output = 0, input = 0) {
      const book = books.get(this.context);
      if (!book) return connect.apply(this, arguments);
      if (book.scope && !(dest instanceof AudioParam) && book.old(dest)) dest = book.scoped(dest, input, () => this.context.createGain()), input = 0;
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
  // Kapsam: uzun müziğin bir ölçüsü. O sırada kurulan her şey kalıcı düğümlere kapsamın kendi toplayıcısından bağlanır; ölçü çınlayıp
  // bitince (RING ölçü sonra) toplayıcı sökülür ve ölçünün düğümleri artık işlenmez. Toplayıcılar kalıcı düğüme sırayla RING ayrı
  // girişten girer: aynı girişte iki ölçü bulunmaz, toplama sırası hep aynıdır.
  const rings = new Map(), live = new Array(RING).fill(null); let turn = 0;
  const book = {
    scope: null,
    old: (o) => ids.has(o) && ids.get(o) < book.scope.from,
    scoped(dest, input, gain) {
      const S = book.scope, k = `${id(dest)}:${input}`;
      if (S.sums.has(k)) return S.sums.get(k);
      book.scope = null;
      if (!rings.has(k)) rings.set(k, Array.from({ length: RING }, () => { const g = gain(); g.channelInterpretation = dest.channelInterpretation; g.connect(dest, 0, input); return g; }));
      const sum = gain(); sum.channelInterpretation = dest.channelInterpretation; sum.connect(rings.get(k)[S.slot]); S.sums.set(k, sum);
      book.scope = S;
      return sum;
    },
    within(fn) {
      const slot = turn++ % RING;
      for (const g of live[slot]?.sums.values() ?? []) g.disconnect();
      book.scope = live[slot] = { from: ids.size, slot, sums: new Map() };
      try { fn(); } finally { book.scope = null; }
    },
  };
  books.set(ctx, Object.assign(book, {
    id, slots,
    slot(dest, input) {
      const k = `${id(dest)}:${input}`;
      if (!slots.has(k)) slots.set(k, { dest, input, direct: [], at: new Map() }); // at: anahtar → [kaynak, çıkış, bağlandığı düğüm, ara düğümde mi]
      return slots.get(k);
    },
  }));
}

/**
 * Kompozisyonun sesini render eder. stem: 'music' | 'voice' | 'sfx' → yalnızca o kanal (createBand'in kanalları; ölçüm
 * içindir). raw: tepe normalizasyonu yapılmaz. bare: ölçüm için müziğin yalın hâli; söz altında kısılmaz,
 * lofi'nin plak çıtırtısı yoktur (kısılmanın eğrisi iki hâlin oranıdır; çıtırtı da kesik sanılmaz).
 */
export async function renderAudio(comp, { stem = null, raw = false, bare = false, serial = false } = {}) {
  const duration = comp.durationInFrames / comp.fps, length = Math.ceil(duration * SAMPLE_RATE);
  /**
   * Bir bağlamda grafiği kurar. pre: paralel render'ın kanal bağlamı ({}; kit burayı doldurur). Döner: { ctx, clips, render() → AudioBuffer }.
   * Bağlam defterden render() bitince (ya da drop() ile) silinir.
   */
  // Süre sınırı: ses işleyici takılırsa (Linux'ta, yük altında, üç bağlam birlikte çalışırken iki kez görüldü; nedeni bulunamadı) komut sonsuza
  // kadar beklemez. Sınır cömerttir (en yavaş makinede üretim gerçek zamanın bir iki katıdır): 120 sn + sürenin 8 katı. Paralel yol bir kez
  // yeniden denenir (aynı grafik, aynı baytlar), yine bitmezse hata verilir. vithreeAudioLimit: sınama için saniye.
  const limit = (globalThis.vithreeAudioLimit ?? 120 + duration * 8) * 1000;
  const timed = (promise, part) => { let timer; return Promise.race([promise, new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error(`the sound did not finish in ${Math.round(limit / 1000)} s (waiting for ${part}): the browser's audio renderer is stuck. Run the command again; if it happens again, close other programs that use the processor`), { audioStuck: true })), limit); })]).finally(() => clearTimeout(timer)); };
  const mark = (part, state) => { (globalThis.__vithreeAudio ??= {})[part] = state; }; // takılan ses üretiminde hangi bağlamın beklediği sayfadan okunur (tests/run.js)
  const build = async (role, pre = null) => {
    const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);
    orderedMixing(ctx);
    if (role) ctx.vithreeStem = role;
    if (bare) ctx.vithreeBare = true;
    if (pre) ctx.vithreePre = pre;
    // Otomatik müzik (kit: autoScore) audio() bittikten sonra yazılır: replikler ve efektler o zaman bellidir, müzik
    // onlara göre düzenlenir. vithreeCues: müziğin vurgulayacağı anlar (sn) — kompozisyonun `cues` alanı, yoksa
    // reklamın sahne başlangıçları ya da senaryonun sahne geçişleri.
    ctx.vithreeFlush = [];
    const later = []; ctx.vithreeLate = (t, fn, scoped = false) => later.push([t, scoped ? () => books.get(ctx).within(fn) : fn]); // scoped: kısa ömürlü sesler (bir ölçü); çınlaması bitince sökülür
    ctx.vithreeCues = comp.cues ?? comp.promo?.blocks?.slice(1).map((b) => b.t0) ?? sceneStarts(comp.screenplay) ?? [];
    const drop = () => books.delete(ctx);
    try {
      const info = { duration, bpm: comp.bpm, fps: comp.fps };
      const spoken = (comp.screenplay?.scenes ?? []).flatMap((C) => [...C.names.flatMap((n) => C.actors[n].lines), ...(C.narration ?? [])]);
      if (spoken.length) await bakeSpeech(ctx, spoken, { silent: !!role && role !== 'voice' });
      const clips = Array.isArray(comp.audio) ? await playClips(ctx, comp.audio, info) : void (await comp.audio(ctx, info));
      for (const flush of ctx.vithreeFlush) flush();
      // Geç yazılan sesler: render o anda durur, düğümler kurulur, sürer.
      const stops = new Map();
      for (const [t, fn] of later) { const q = Math.max(1, Math.floor((t * SAMPLE_RATE) / 128)); if (!stops.has(q)) stops.set(q, []); stops.get(q).push(fn); }
      const render = async () => {
        try {
          let failed = null;
          for (const [q, fns] of stops) ctx.suspend((q * 128) / SAMPLE_RATE).then(() => { try { for (const fn of fns) fn(); } catch (e) { failed ??= e; } ctx.resume(); });
          mark(role ?? 'all', 'rendering'); const buffer = await timed(ctx.startRendering(), role ?? 'the mix'); mark(role ?? 'all', 'done');
          if (failed) throw failed;
          return buffer;
        } finally { drop(); }
      };
      return { ctx, clips, render, drop };
    } catch (e) { drop(); throw e; }
  };
  // Paralel render. Ses işleyici tek iş parçacığıdır ve süresi "düğüm sayısı × film süresi" ile büyür (100 saniyelik bir çizgi filmde 20 sn).
  // Kitin kurduğu grafikte (kit/sound.js: createBand) müzik, söz ve efekt çıkış zincirine kadar birbirinden bağımsızdır: üçü ayrı bağlamlarda
  // aynı anda üretilir (her bağlam yalnız kendi kanalının düğümlerini çalıştırır), toplamları son bir bağlamda çıkış zincirinden geçer.
  // Koşul: grafiği tümüyle kit kurmuş olmalı (çıkışa kitin tek düğümü bağlı). Elle kurulan ses ve dosya listesi eski yoldan, tek bağlamda render edilir.
  const viaKit = (g) => { const b = books.get(g.ctx), id = b.id(g.ctx.destination); let n = 0; for (const slot of b.slots.values()) if (slot.dest === g.ctx.destination) n += slot.at.size; return g.ctx.vithreePre.bands === 1 && n === 1 && id != null; };
  let buffer = null, clips, files = [], split = false;
  if (!stem && !serial && typeof comp.audio === 'function') for (let attempt = 0; attempt < 2 && !buffer; attempt++) {
    const parts = [];
    try {
      for (const role of ['music', 'voice', 'sfx']) { const g = await build(role, {}); parts.push(g); if (!viaKit(g)) break; }
      if (parts.length === 3 && viaKit(parts[2])) {
        const stems = await Promise.all(parts.map((g) => g.render()));
        const ctx = new OfflineAudioContext(2, length, SAMPLE_RATE);
        orderedMixing(ctx);
        try {
          const master = parts[0].ctx.vithreePre.finish(ctx);
          for (const b of stems) { const src = ctx.createBufferSource(); src.buffer = b; src.connect(master); src.start(0); }
          mark('sum', 'rendering'); buffer = await timed(ctx.startRendering(), 'the sum'); mark('sum', 'done');
        } finally { books.delete(ctx); }
        files = [...new Set(parts.flatMap((g) => g.ctx.vithreeFiles ?? []))]; split = true;
      }
      else break; // grafik kitin değil: tek bağlam
    } catch (e) { if (!e.audioStuck || attempt) throw e; console.warn('the sound renderer did not answer; trying once more'); } finally { for (const g of parts) g.drop(); }
  }
  if (!buffer) { const g = await build(stem); buffer = await g.render(); clips = g.clips; files = g.ctx.vithreeFiles ?? []; }
  // Analiz düzeye bağlı değildir (bant başına normalize edilir); sınırlamadan önce yapılır ki görseller ondan etkilenmesin.
  const analysis = analyze(buffer, comp.fps, comp.durationInFrames);
  fadeEnd(buffer, 0.3); // yankı kuyruğu filmin son karesinde birden kesilmesin
  const mastering = raw ? null : master(buffer, comp.crest ?? 12.5);
  if (!raw) normalize(buffer, comp.peak ?? 0.89);
  return { buffer, mastering, lines: compositionLines(comp, clips), files, split, ...analysis }; // split: müzik, söz ve efekt ayrı bağlamlarda üretildi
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

/** Kompozisyonun replikleri, zaman sırasıyla: [{ id, speaker, text, start, end, recorded }]. Ses raporu bunları kullanır. */
function compositionLines(comp, clips) {
  const out = [], n = {};
  for (const c of clips ?? []) if (c.role === 'voice') out.push({ id: c.id, speaker: 'voice', text: c.text, start: c.start, end: c.end, recorded: true });
  const add = (speaker, l) => { const k = (n[speaker] = (n[speaker] ?? 0) + 1); out.push({ id: l.id ?? `${speaker}-${k}`, speaker, text: l.text, start: l.start, end: l.end, recorded: !!l.file }); };
  for (const C of comp.screenplay?.scenes ?? []) {
    for (const name of C.names) for (const l of C.actors[name].lines) add(name, l);
    for (const l of C.narration ?? []) add('narrator', l);
  }
  return out.sort((a, b) => a.start - b.start);
}

function fadeEnd(buffer, seconds) {
  const n = Math.min(buffer.length, Math.round(seconds * buffer.sampleRate)), a = buffer.length - n;
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < n; i++) d[a + i] *= Math.pow(Math.cos((Math.PI / 2) * ((i + 1) / n)), 2); }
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

// ───────────────────────── Ses listesi ─────────────────────────
// defineComposition({ audio: [{ file, at, gain, fadeIn, fadeOut, loop, offset, duration, role, duck, id, text }, …] })
// file: films/sfx, films/music, films/assets ya da compositions içindeki bir dosyanın adı (klasörüyle de yazılabilir) ya da bir
// adres (`import url from './x.mp3?url'`, https:, data:). role: 'music' (sözün altında kısılır), 'voice', 'sfx'; yazılmazsa
// dönen parça müzik, öteki efekt sayılır. Listeye audio(ctx, info) biçiminde bir işlev de konabilir.
const FOLDERS = ['films/sfx', 'films/music', 'films/assets', 'compositions'];
let SOUNDS = {};
try {
  SOUNDS = {
    ...import.meta.glob(['@project/films/{sfx,music,assets}/**/*.{mp3,wav,m4a,ogg,flac,aac}', '@project/compositions/**/*.{mp3,wav,m4a,ogg,flac,aac}'], { eager: true, query: '?url', import: 'default' }),
    ...import.meta.glob('../../films/{sfx,music,assets}/**/*.{mp3,wav,m4a,ogg,flac,aac}', { eager: true, query: '?url', import: 'default' }),
  };
} catch { /* Vite dışında: yalnızca adresler */ }

/** Bir ses dosyasının adresi: proje klasöründeki dosyanın adı ya da olduğu gibi bir adres. */
export function soundFile(name, folders = FOLDERS) {
  if (typeof name !== 'string' || !name) throw new Error('audio: "file" must be a file name or a URL');
  if (/^(https?:|data:|blob:|\/)/.test(name)) return name;
  const tail = name.replace(/^\.\//, '').replace(/^films\//, '');
  for (const f of folders) for (const k in SOUNDS) if (k.endsWith(`/${f}/${tail}`) || k.endsWith(`/${f.split('/')[0]}/${tail}`)) return SOUNDS[k];
  throw new Error(`Sound file "${name}" not found (looked in ${folders.join(', ')})`);
}

const CLIP_KEYS = ['file', 'at', 'gain', 'fadeIn', 'fadeOut', 'loop', 'offset', 'duration', 'role', 'duck', 'id', 'text'];
async function playClips(ctx, list, info) {
  const items = list.map((c, i) => {
    if (typeof c === 'function') return c;
    const what = `audio[${i}]`;
    if (!c || typeof c !== 'object') throw new Error(`${what} must be { file, at, gain, … } or a function`);
    for (const k of Object.keys(c)) if (!CLIP_KEYS.includes(k)) throw new Error(`${what}: unknown option "${k}" (known: ${CLIP_KEYS.join(', ')})`);
    for (const k of ['at', 'gain', 'fadeIn', 'fadeOut', 'offset', 'duration', 'duck']) if (c[k] != null && !(Number.isFinite(c[k]) && c[k] >= 0)) throw new Error(`${what}: ${k} must be a number, 0 or more`);
    const role = c.role ?? (c.loop ? 'music' : 'sfx');
    if (!['music', 'voice', 'sfx'].includes(role)) throw new Error(`${what}: unknown role "${role}" (known: music, voice, sfx)`);
    return { ...c, role, url: soundFile(c.file) };
  });
  const cache = new Map(), load = (u) => { if (!cache.has(u)) cache.set(u, loadAudio(ctx, u)); return cache.get(u); };
  const buffers = await Promise.all(items.map((c) => (typeof c === 'function' ? null : load(c.url))));
  const bus = {}; for (const r of ['music', 'voice', 'sfx']) { bus[r] = ctx.createGain(); bus[r].gain.value = !ctx.vithreeStem || ctx.vithreeStem === r ? 1 : 0; bus[r].connect(ctx.destination); }
  const clips = [];
  for (const [i, c] of items.entries()) {
    if (typeof c === 'function') { await c(ctx, info); continue; }
    const start = c.at ?? 0, buffer = buffers[i], off = c.offset ?? 0, own = c.duration ?? (c.loop ? Infinity : buffer.duration - off), end = Math.min(info.duration, start + own);
    if (end > start) clips.push({ role: c.role, id: c.id ?? `audio-${i + 1}`, text: c.text ?? c.file.split('/').pop().split('?')[0], start, end, cut: start + own > info.duration + 0.01, spec: c, buffer, off });
  }
  // Söz varken müzik kısılır; birbirine 1,6 sn'den yakın sözler tek aralıktır (bkz. kit/sound.js: duckMusic).
  const said = []; for (const c of clips.filter((x) => x.role === 'voice').sort((a, b) => a.start - b.start)) { const l = said.at(-1); if (l && c.start - l[1] < 1.6) l[1] = Math.max(l[1], c.end); else said.push([c.start, c.end]); }
  for (const { role, start, end, cut, spec, buffer, off } of clips) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), v = spec.gain ?? 1, len = end - start;
    let a = spec.fadeIn ?? 0, b = spec.fadeOut ?? (cut || spec.duration != null ? 0.3 : 0); // filmin sonunda kesilen parça tık sesi bırakmasın
    if (a + b > len) { const k = len / (a + b); a *= k; b *= k; }
    s.buffer = buffer; s.loop = !!spec.loop;
    if (a) { g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(v, start + a); } else g.gain.setValueAtTime(v, start);
    if (b) { g.gain.setValueAtTime(v, end - b); g.gain.linearRampToValueAtTime(0, end); }
    s.connect(g);
    const duck = spec.duck ?? 0.35;
    if (role === 'music' && said.length && duck < 1 && !ctx.vithreeBare) { const d = ctx.createGain(); for (const [p, q] of said) { d.gain.setTargetAtTime(duck, Math.max(0, p - 0.3), 0.09); d.gain.setTargetAtTime(1, q + 0.05, 0.22); } g.connect(d).connect(bus.music); } else g.connect(bus[role]);
    s.start(start, off); s.stop(end);
  }
  return clips;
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
  (ctx.vithreeFiles ??= []).push(url); // rapor: bu ses hangi dosyalardan geliyor
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load audio file: ${url} (${res.status})`);
  return ctx.decodeAudioData(await res.arrayBuffer());
}
