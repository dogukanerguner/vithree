// Ses ölçüm raporu: bir kompozisyonun, bir müzik tarzının, bir efektin ya da hazır bir wav'ın sesini sayılarla ve
// spektrogramla anlatır. Kimse dinlemeden de "kötüleşti mi?" sorusuna yanıt verebilmek içindir; zevkin yerini tutmaz.
// Çağıranlar: `vithree audio <id> --report` ve scripts/audio-report.mjs.
//
// Ölçülenler (hepsi mp4'e giren ses üzerinde: tepe normalizasyonu + -14 LUFS + sınırlayıcıdan sonra):
//   yükseklik      I (LUFS), LRA (LU), gerçek tepe (dBTP) — ffmpeg ebur128
//   dinamik        tepe, RMS, tepe/RMS oranı (crest), kırpılan örnek sayısı, DC kayması
//   sınırlayıcı    motor çıktısına uygulanan kazanç ve bu kazançla -1 dBFS'i aşan örneklerin payı (pompalama riski)
//   spektrum       oktav bantları, hedef eğriden sapma (pembe gürültü − 1,5 dB/oktav), 2–5 kHz sertliği, < 120 Hz payı
//   stereo         L/R korelasyonu, genişlik (yan/orta), monoya inince kayıp, < 120 Hz'in mono oluşu
//   sessizlik      -60 dBFS altında 0,4 sn'den uzun boşluklar; son 30 ms'nin düzeyi (birden kesilen kapanış)
//   replikler      her repliğin düzeyi, altındaki yatağa (müzik + efekt) oranı, başka replikle çakışması
//   kulak          kesikler, boşluklar, çınlamalar, ıslık, pompalama, sol/sağ dengesi, kesilen kapanış, replik düzeyi (audio-listen.js)
//   ritim, armoni  vuruşların ızgaraya kilitliliği, vuruş şiddeti, ton ve akor tahmini
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { STEMS, masterWav, renderSound, voiceNotes, withPage } from './audio.js';
import { LISTEN, balance, busSwing, clicks, holes, pumping, sibilance, tail, whistles } from './audio-listen.js';

// ───────────────────────── Okuma ve temel işlemler ─────────────────────────
const dB = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const dBp = (x) => (x > 0 ? 10 * Math.log10(x) : -Infinity);
const r1 = (x, n = 1) => (Number.isFinite(x) ? +x.toFixed(n) : null);

export function readWav(path) {
  const b = readFileSync(path);
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = b.toString('latin1', o, o + 4), len = b.readUInt32LE(o + 4);
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(o + 8), ch: b.readUInt16LE(o + 10), sr: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) };
    if (id === 'data') { data = b.subarray(o + 8, Math.min(b.length, o + 8 + len)); break; }
    o += 8 + len + (len & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error(`${path}: expected 16-bit PCM wav`);
  const n = Math.floor(data.length / 2 / fmt.ch), L = new Float32Array(n), R = new Float32Array(n);
  let full = 0;
  for (let i = 0; i < n; i++) {
    const l = data.readInt16LE(i * 2 * fmt.ch), r = fmt.ch > 1 ? data.readInt16LE(i * 2 * fmt.ch + 2) : l;
    if (l >= 32767 || l <= -32768) full++;
    if (fmt.ch > 1 && (r >= 32767 || r <= -32768)) full++;
    L[i] = l / 32768; R[i] = r / 32768;
  }
  return { sr: fmt.sr, n, L, R, full };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
const hann = (N) => { const w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); return w; };

// ───────────────────────── Ölçümler ─────────────────────────
function ebur128(path) {
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const s = (m.stderr ?? '').split('Summary:').pop();
  const num = (re) => { const v = re.exec(s)?.[1]; return v == null ? null : Number(v); };
  return { I: num(/I:\s+(-?[\d.]+) LUFS/), LRA: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/) };
}

function levels({ L, R, n, full }) {
  let peak = 0, sl = 0, sr = 0, sm = 0, ss = 0, slr = 0, dcl = 0, dcr = 0;
  for (let i = 0; i < n; i++) {
    const l = L[i], r = R[i];
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    sl += l * l; sr += r * r; slr += l * r; dcl += l; dcr += r;
    const m = (l + r) / 2, s = (l - r) / 2; sm += m * m; ss += s * s;
  }
  const rms = Math.sqrt((sl + sr) / (2 * n));
  return {
    peak: r1(dB(peak), 2), rms: r1(dB(rms), 2), crest: r1(dB(peak) - dB(rms), 2), clipped: full,
    dc: r1(Math.max(Math.abs(dcl / n), Math.abs(dcr / n)), 5),
    corr: r1(slr / Math.sqrt(sl * sr || 1), 3),                    // +1 mono · 0 ilişkisiz · −1 ters faz
    width: r1(dBp(ss / (sm || 1e-30)), 1),                         // yan/orta enerji oranı, dB
    monoLoss: r1(dBp(sm / ((sl + sr) / 2 || 1e-30)), 2),           // monoya inince kayıp: 0 dB mono, −3 dB ilişkisiz
  };
}

function silences({ L, R, n, sr }) {
  const w = Math.round(sr * 0.05), quiet = [];
  for (let i = 0; i + w <= n; i += w) { let s = 0; for (let k = i; k < i + w; k++) s += L[k] * L[k] + R[k] * R[k]; quiet.push(Math.sqrt(s / (2 * w)) < 0.001); }
  const e = Math.round(sr * 0.03); let tailPow = 0;
  for (let i = Math.max(0, n - e); i < n; i++) tailPow += L[i] * L[i] + R[i] * R[i];
  const ending = r1(dB(Math.max(1e-6, Math.sqrt(tailPow / (2 * e)))));            // son 30 ms: yüksekse ses birden kesiliyor
  const first = quiet.indexOf(false), last = quiet.lastIndexOf(false), gaps = [];
  if (first < 0) return { lead: r1(n / sr, 2), tail: 0, ending, gaps: [], allSilent: true };
  for (let i = first, run = 0; i <= last; i++) { if (quiet[i]) run++; else { if (run * 0.05 >= 0.4) gaps.push([r1((i - run) * 0.05, 2), r1(run * 0.05, 2)]); run = 0; } }
  return { lead: r1(first * 0.05, 2), tail: r1((quiet.length - 1 - last) * 0.05, 2), ending, gaps };
}

const OCT = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
// Hedef: oktav başına eşit enerji (pembe gürültü) ve üstüne −1,5 dB/oktav eğim; ticari mikslerin uzun vadeli ortalamasına yakın.
const TARGET = OCT.map((f) => -1.5 * Math.log2(f / 1000));
function spectrum({ L, R, n, sr }) {
  const N = 16384, w = hann(N), bins = N / 2;
  const pm = new Float64Array(bins), ps = new Float64Array(bins);
  let lowLL = 0, lowRR = 0, lowLR = 0, frames = 0;
  const lr = new Float32Array(N), li = new Float32Array(N), rr = new Float32Array(N), ri = new Float32Array(N);
  const kLow = Math.floor((120 / sr) * N);
  for (let s = 0; s + N <= Math.max(n, N); s += N / 2) {
    for (let i = 0; i < N; i++) { const k = s + i; lr[i] = (k < n ? L[k] : 0) * w[i]; rr[i] = (k < n ? R[k] : 0) * w[i]; li[i] = 0; ri[i] = 0; }
    fft(lr, li); fft(rr, ri);
    for (let k = 1; k < bins; k++) {
      const mr = (lr[k] + rr[k]) / 2, mi = (li[k] + ri[k]) / 2, sre = (lr[k] - rr[k]) / 2, sim = (li[k] - ri[k]) / 2;
      pm[k] += mr * mr + mi * mi; ps[k] += sre * sre + sim * sim;
      if (k <= kLow) { lowLL += lr[k] * lr[k] + li[k] * li[k]; lowRR += rr[k] * rr[k] + ri[k] * ri[k]; lowLR += lr[k] * rr[k] + li[k] * ri[k]; }
    }
    frames++;
    if (s + N >= n) break;
  }
  const band = (a, b, p = null) => { let e = 0; for (let k = Math.max(1, Math.ceil((a / sr) * N)); k < Math.min(bins, Math.ceil((b / sr) * N)); k++) e += p ? p[k] : pm[k] + ps[k]; return e; };
  const total = band(20, 20000) || 1e-30;
  const oct = OCT.map((f) => dBp(band(f / Math.SQRT2, f * Math.SQRT2) / total));
  // Sapma: 63 Hz – 8 kHz bantlarının ortalaması hedefin ortalamasına hizalanır.
  const mid = [1, 2, 3, 4, 5, 6, 7, 8], off = mid.reduce((a, i) => a + oct[i] - TARGET[i], 0) / mid.length;
  const dev = oct.map((v, i) => v - TARGET[i] - off);
  return {
    octaves: Object.fromEntries(OCT.map((f, i) => [`${f} Hz`, r1(oct[i])])),       // her bandın toplam enerjideki payı (dB)
    deviation: Object.fromEntries(OCT.map((f, i) => [`${f} Hz`, r1(dev[i])])),    // hedef eğriden sapma (dB)
    balanceError: r1(Math.sqrt(mid.reduce((a, i) => a + dev[i] * dev[i], 0) / mid.length)),  // dB rms, 63 Hz–8 kHz
    sub120: r1(dBp(band(20, 120) / total)),                              // < 120 Hz'in toplamdaki payı
    harsh: r1(dBp(band(2000, 5000) / total)),                            // 2–5 kHz'in toplamdaki payı
    harshVsMid: r1(dBp(band(2000, 5000) / (band(250, 2000) || 1e-30))),  // 2–5 kHz'in 250 Hz–2 kHz'e oranı
    air: r1(dBp(band(8000, 20000) / total)),
    lowCorr: r1(lowLR / Math.sqrt(lowLL * lowRR || 1e-30), 3),           // < 120 Hz L/R korelasyonu (1 = mono)
    lowSide: r1(dBp(band(20, 120, ps) / (band(20, 120, pm) || 1e-30))),  // < 120 Hz'de yan/orta, dB
    sideAbove200: r1(dBp(band(200, 20000, ps) / (band(200, 20000, pm) || 1e-30))),
  };
}

// Vuruş başlangıçları: 2 ms adımlı (1,2 kHz üstü) enerji zarfındaki sıçramalar; yeri 1 ms'lik zarfın tepe değerinin
// yüzde 25'ini ilk aştığı örnekle inceltilir. Yumuşak ataklı sesler (ped) başlangıç sayılmaz.
function onsets({ L, R, n, sr }, bpm) {
  const hop = Math.round(sr * 0.002), frames = Math.floor(n / hop);
  if (frames < 20) return null;
  // Tizlere ağırlık veren fark süzgeci: bas notaların yavaş salınımı zarfı oynatmasın.
  const e = new Float64Array(frames);
  // (İki kez 1,2 kHz üst geçiren: alçak bir sinüsün kendi salınımı 2 ms'lik pencerede "vuruş" gibi görünmesin.)
  const a = Math.exp((-2 * Math.PI * 1200) / sr); let x1 = 0, y1 = 0, y2p = 0, y2 = 0;
  for (let f = 0; f < frames; f++) { let s = 0; for (let k = f * hop; k < (f + 1) * hop; k++) { const x = (L[k] + R[k]) / 2; y1 = a * (y1 + x - x1); x1 = x; y2 = a * (y2 + y1 - y2p); y2p = y1; s += y2 * y2; } e[f] = s / hop; }
  // Sıçrama: sonraki 8 ms'nin ortalaması, önceki 40 ms'nin en yükseğinin (zarfın tepesi: akortsuz pedlerin
  // kendi dalgalanması vuruş sayılmasın) 2,5 katını geçiyorsa.
  let emax = 0; for (let f = 0; f < frames; f++) emax = Math.max(emax, e[f]);
  const floor = emax * 1e-4, flux = new Float64Array(frames);
  for (let f = 22; f < frames - 4; f++) { let pre = 0; for (let k = f - 22; k <= f - 2; k++) pre = Math.max(pre, e[k]); flux[f] = ((e[f] + e[f + 1] + e[f + 2] + e[f + 3]) / 4) / (pre + floor); }
  const out = [], span = 20; // ±40 ms içinde en büyük
  for (let f = 22; f < frames - span; f++) {
    if (flux[f] < 2.5) continue;
    let top = true; for (let k = Math.max(0, f - span); k <= f + span; k++) if (flux[k] > flux[f] || (flux[k] === flux[f] && k < f)) { top = false; break; }
    if (!top) continue;
    // İnceltme: f çevresinde ±6 ms; 1 ms'lik mutlak değer ortalaması.
    const a = Math.max(0, (f - 3) * hop), b = Math.min(n - 1, (f + 5) * hop), w = Math.round(sr * 0.001);
    let peak = 0; const env = [];
    for (let k = a, acc = 0; k < b; k++) { acc += Math.abs(L[k] + R[k]) / 2; if (k - a >= w) acc -= Math.abs(L[k - w] + R[k - w]) / 2; env.push(acc / w); if (acc / w > peak) peak = acc / w; }
    let at = a; for (let k = 0; k < env.length; k++) if (env[k] >= peak * 0.25) { at = a + k; break; }
    out.push({ t: at / sr, level: dB(peak) });
  }
  if (out.length < 8) return { count: out.length };
  const res = { count: out.length, perSecond: r1(out.length / (n / sr), 2) };
  const lv = out.map((o) => o.level), mean = lv.reduce((a, b) => a + b, 0) / lv.length;
  res.velocitySpread = r1(Math.sqrt(lv.reduce((a, b) => a + (b - mean) ** 2, 0) / lv.length), 2); // dB: vuruş şiddetinin standart sapması
  if (bpm) {
    const g = 60 / bpm / 4, devs = out.map((o) => { const d = o.t - Math.round(o.t / g) * g; return d * 1000; });
    const sorted = [...devs].sort((a, b) => a - b), med = sorted[sorted.length >> 1];
    const c = devs.map((d) => d - med), abs = c.map(Math.abs).sort((a, b) => a - b);
    res.grid = { bpm, medianOffsetMs: r1(med, 2), medianAbsMs: r1(abs[abs.length >> 1], 2), p90Ms: r1(abs[Math.floor(abs.length * 0.9)], 2), lockedShare: r1(c.filter((d) => Math.abs(d) < 1).length / c.length, 3) }; // lockedShare: ±1 ms içinde kalanların payı (1 = metronom)
  }
  return res;
}

const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const pearson = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; } return sab / Math.sqrt(saa * sbb || 1); };
function harmony({ L, R, n, sr }, bpm) {
  const N = 8192, hop = 2048, w = hann(N), re = new Float32Array(N), im = new Float32Array(N), chromas = [];
  const pc = new Int8Array(N / 2).fill(-1);
  for (let k = 1; k < N / 2; k++) { const f = (k * sr) / N; if (f >= 60 && f <= 2100) pc[k] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  for (let s = 0; s + N <= n; s += hop) {
    for (let i = 0; i < N; i++) { re[i] = ((L[s + i] + R[s + i]) / 2) * w[i]; im[i] = 0; }
    fft(re, im);
    const c = new Float64Array(12);
    for (let k = 2; k < N / 2 - 1; k++) { if (pc[k] < 0) continue; const p = re[k] * re[k] + im[k] * im[k]; c[pc[k]] += p; }
    chromas.push({ t: (s + N / 2) / sr, c });
  }
  const sum = new Float64Array(12); let tot = 0;
  for (const { c } of chromas) for (let i = 0; i < 12; i++) { sum[i] += c[i]; tot += c[i]; }
  if (tot < 1e-9 || chromas.length < 4) return null;
  const hist = Array.from(sum, (v) => v / tot);
  let best = { r: -2 };
  for (let k = 0; k < 12; k++) for (const [mode, prof] of [['major', KS_MAJ], ['minor', KS_MIN]]) { const r = pearson(hist, prof.map((_, i) => prof[(i - k + 12) % 12])); if (r > best.r) best = { r, key: `${NOTE[k]} ${mode}`, k, mode }; }
  const scale = (best.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]).map((d) => (d + best.k) % 12);
  // Akor: vuruş (ya da 0,5 sn) başına toplanan kroma, 24 üçlü akor kalıbıyla eşlenir.
  const step = bpm ? 60 / bpm : 0.5, slots = new Map();
  for (const { t, c } of chromas) { const i = Math.floor(t / step); if (!slots.has(i)) slots.set(i, new Float64Array(12)); const a = slots.get(i); for (let k = 0; k < 12; k++) a[k] += c[k]; }
  const seq = [];
  for (const [i, c] of [...slots].sort((a, b) => a[0] - b[0])) {
    const e = c.reduce((a, b) => a + b, 0); if (e < tot / chromas.length * 0.02) { seq.push([i, null]); continue; }
    let bc = null, bs = -1;
    for (let k = 0; k < 12; k++) for (const [suf, third] of [['', 4], ['m', 3]]) { const s = (c[k] + 0.8 * c[(k + third) % 12] + 0.9 * c[(k + 7) % 12]) / e; if (s > bs) { bs = s; bc = NOTE[k] + suf; } }
    seq.push([i, bc]);
  }
  let changes = 0, prev = null; const runs = [];
  for (const [, c] of seq) { if (c && c !== prev) { if (prev) changes++; runs.push(c); prev = c; } }
  const minutes = (n / sr) / 60;
  return {
    pitchClasses: Object.fromEntries(NOTE.map((nm, i) => [nm, r1(hist[i] * 100)])),
    key: best.key, keyFit: r1(best.r, 2), inScale: r1(scale.reduce((a, k) => a + hist[k], 0) * 100),
    chordChangesPerMin: r1(changes / minutes), distinctChords: new Set(runs).size, chords: runs.slice(0, 48).join(' '),
  };
}

/** Sınırlayıcının işi: motor çıktısı `gain` dB yükseltilince -1 dBFS'i aşan örneklerin payı ve en büyük aşım. */
function limiterWork(pre, gain) {
  const k = Math.pow(10, gain / 20), lim = 0.891; let over = 0, max = 0;
  for (let i = 0; i < pre.n; i++) { const v = Math.max(Math.abs(pre.L[i]), Math.abs(pre.R[i])) * k; if (v > lim) over++; if (v > max) max = v; }
  return { gain: r1(gain, 2), overshoot: r1(Math.max(0, dB(max / lim)), 2), overShare: r1((over / pre.n) * 100, 3) };
}

function spectrogram(wav, png) { spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-lavfi', 'showspectrumpic=s=1400x520:legend=1:fscale=log:drange=96:start=20:stop=20000', png]); }

export function analyze(path, { bpm = null, pre = null, gain = null, rhythmFrom = null, harmonyFrom = null } = {}) {
  const w = readWav(path), R = { file: path, seconds: r1(w.n / w.sr, 2), ...ebur128(path), ...levels(w), silence: silences(w), spectrum: spectrum(w) };
  if (R.silence.allSilent) return R;
  if (pre && gain != null) R.limiter = limiterWork(readWav(pre), gain);
  const { k } = power([w], w.sr);
  R.listen = { clicks: clicks(w), holes: holes(k, R.I ?? -14), whistles: whistles(w, fft), balance: balance(w), tail: tail(k, R.I ?? -14) };
  const rw = rhythmFrom && existsSync(rhythmFrom) ? readWav(rhythmFrom) : w, hw = harmonyFrom && existsSync(harmonyFrom) ? readWav(harmonyFrom) : w;
  R.rhythm = onsets(rw, bpm);
  R.harmony = harmony(hw, bpm);
  return R;
}

// ───────────────────────── Replikler: düzey, yatağa oran, çakışma ─────────────────────────
// Yerinde biquad: b0..a2 katsayıları; konuşma bandı ve K ağırlığı için.
function biquad(x, [b0, b1, b2, a1, a2]) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; } return y; }
const pass = (type, f, sr) => { const w = (2 * Math.PI * f) / sr, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, k = type === 'hp' ? 1 + c : 1 - c; return [k / 2 / a0, (type === 'hp' ? -k : k) / a0, k / 2 / a0, (-2 * c) / a0, (1 - al) / a0]; };
const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621];
const HOP = 0.02; // sn
/** 20 ms'lik güç dizileri: K ağırlıklı (yükseklik) ve konuşma bandında (300 Hz – 4 kHz). */
function power(tracks, sr) {
  const h = Math.round(sr * HOP), n = Math.floor(tracks[0].L.length / h), k = new Float64Array(n), s = new Float64Array(n);
  for (const ch of ['L', 'R']) {
    const x = new Float32Array(tracks[0].L.length);
    for (const t of tracks) { const d = t[ch], g = 1 / (t.scale ?? 1); for (let i = 0; i < x.length; i++) x[i] += d[i] * g; }
    const a = biquad(biquad(x, K1), K2), b = biquad(biquad(x, pass('hp', 300, sr)), pass('lp', 4000, sr));
    for (let f = 0; f < n; f++) { let p = 0, q = 0; for (let i = f * h; i < (f + 1) * h; i++) { p += a[i] * a[i]; q += b[i] * b[i]; } k[f] += p / h; s[f] += q / h; }
  }
  return { k, s };
}
const lkfs = (p) => -0.691 + dBp(p);
/** Replik başına ölçüm. offset: ham kanaldan bitmiş mikse geçerken eklenen düzey (LU). */
function measureLines(lines, voice, bed, offset) {
  const res = lines.map((l) => {
    const a = Math.max(0, Math.floor(l.start / HOP)), b = Math.min(voice.k.length, Math.ceil(l.end / HOP));
    let top = 0; for (let f = a; f < b; f++) top = Math.max(top, voice.k[f]);
    // Yalnızca konuşulan anlar sayılır (en yüksek andan 20 dB aşağısına kadar): hece araları oranı bozmasın.
    let vk = 0, vs = 0, bk = 0, bs = 0, m = 0;
    for (let f = a; f < b; f++) if (voice.k[f] > top * 0.01) { vk += voice.k[f]; vs += voice.s[f]; bk += bed.k[f]; bs += bed.s[f]; m++; }
    const clash = lines.filter((o) => o !== l && Math.min(o.end, l.end) - Math.max(o.start, l.start) > 0.05).map((o) => o.id);
    if (!m || !top) return { ...l, level: null, ratio: null, band: null, clash, flags: ['SILENT'] };
    const level = lkfs(vk / m) + offset, ratio = dBp(vk / Math.max(bk, 1e-12)), band = dBp(vs / Math.max(bs, 1e-12)), flags = [];
    if (band < BAR.speechMasked) flags.push('MASKED'); else if (band < BAR.speechTight) flags.push('tight');
    if (clash.length) flags.push(`overlaps ${clash.join(', ')}`);
    return { ...l, level: r1(level), ratio: r1(Math.min(99, ratio)), band: r1(Math.min(99, band)), clash, flags };
  });
  const lv = res.map((l) => l.level).filter((v) => v != null).sort((p, q) => p - q), med = lv[lv.length >> 1];
  for (const l of res) if (l.level != null && Math.abs(l.level - med) > BAR.lineSpread) l.flags.push(l.level > med ? 'louder than the other lines' : 'quieter than the other lines');
  return res;
}

// ───────────────────────── Geçer not: her miks ve her tarz aynı sınırlardan geçer ─────────────────────────
export const BAR = {
  loudness: [-14.6, -13.4], truePeak: -0.8, clipped: 0, dc: 0.002, crest: [9, 17], limited: 0.5, balance: 6, mud: 6.5, harsh: -3, dull: -15,
  corr: 0.2, monoLoss: -2, lowCorr: 0.9, ending: -45, speechMasked: 6, speechTight: 10, lineSpread: 6,
};
/** Ölçümleri sınırlarla karşılaştırır. Dönen: [{ name, value, ok, want }]. */
export function judge(R) {
  const s = R.spectrum, out = [], add = (name, value, ok, want) => { if (value != null) out.push({ name, value, ok, want }); };
  if (R.silence.allSilent) return [{ name: 'silent', value: R.seconds, ok: false, want: 'some sound' }];
  add('loudness LUFS', R.I, R.I >= BAR.loudness[0] && R.I <= BAR.loudness[1], `${BAR.loudness.join(' … ')}`);
  add('true peak dBTP', R.truePeak, R.truePeak <= BAR.truePeak, `≤ ${BAR.truePeak}`);
  add('clipped samples', R.clipped, R.clipped <= BAR.clipped, '0');
  add('DC offset', R.dc, R.dc <= BAR.dc, `≤ ${BAR.dc}`);
  add('crest dB', R.crest, R.crest >= BAR.crest[0] && R.crest <= BAR.crest[1], BAR.crest.join(' … '));
  add('limiter share %', R.limiter?.overShare, (R.limiter?.overShare ?? 0) <= BAR.limited, `≤ ${BAR.limited}`);
  add('balance error dB', s.balanceError, s.balanceError <= BAR.balance, `≤ ${BAR.balance}`);
  const mud = Math.max(s.deviation['125 Hz'], s.deviation['250 Hz']);
  add('mud (125/250 Hz over target) dB', mud, mud <= BAR.mud, `≤ ${BAR.mud}`);
  add('harsh (2–5 kHz vs mids) dB', s.harshVsMid, s.harshVsMid <= BAR.harsh, `≤ ${BAR.harsh}`);
  add('dull (4/8 kHz under target) dB', Math.min(s.deviation['4000 Hz'], s.deviation['8000 Hz']), Math.min(s.deviation['4000 Hz'], s.deviation['8000 Hz']) >= BAR.dull, `≥ ${BAR.dull}`);
  add('L/R correlation', R.corr, R.corr >= BAR.corr, `≥ ${BAR.corr}`);
  add('mono loss dB', R.monoLoss, R.monoLoss >= BAR.monoLoss, `≥ ${BAR.monoLoss}`);
  add('low end L/R correlation', s.lowCorr, s.lowCorr >= BAR.lowCorr, `≥ ${BAR.lowCorr}`);
  const E = R.listen, spots = (a, f) => (a.length ? `${a.length} (${a.slice(0, 5).map(f).join(', ')}${a.length > 5 ? ', …' : ''})` : 0);
  if (E) {
    add('clicks', spots(E.clicks, (c) => `${c.t} s${c.stem ? ` ${c.stem}` : ''}`), !E.clicks.length, '0');
    add('holes in the middle', spots(E.holes, (h) => `${h.seconds} s at ${h.t} s`), !E.holes.length, `none over ${LISTEN.hole} s`);
    add('ringing tones', spots(E.whistles, (h) => `${h.hz} Hz for ${h.seconds} s at ${h.t} s`), !E.whistles.length, `none over ${LISTEN.whistle} s`);
    add('left/right balance dB', E.balance.all, Math.abs(E.balance.all) <= LISTEN.balance, `within ±${LISTEN.balance}`);
    add(`left/right balance, worst 3 s (at ${E.balance.at} s) dB`, E.balance.worst, Math.abs(E.balance.worst) <= LISTEN.balanceWindow, `within ±${LISTEN.balanceWindow}`);
    add('level just before the closing fade, LU over the film', E.tail, E.tail <= LISTEN.tail, `≤ ${LISTEN.tail}`);
    add('sibilance dB', E.sibilance, E.sibilance <= LISTEN.sibilance, `≤ ${LISTEN.sibilance}`);
    add('music pumping between lines', E.pumping && spots(E.pumping.blips, (b) => `${b.seconds} s at ${b.t} s`), !E.pumping?.blips.length, `no rise under ${LISTEN.pumpGap} s`);
    add('limiter breathing dB', E.bus, E.bus <= LISTEN.bus, `≤ ${LISTEN.bus}`);
  }
  add('silent gaps', R.silence.gaps.length, R.silence.gaps.length === 0, '0');
  add('last 30 ms dBFS', R.silence.ending, R.silence.ending <= BAR.ending, `≤ ${BAR.ending}`);
  if (R.lines?.length) {
    const bad = R.lines.filter((l) => l.flags.some((f) => /MASKED|SILENT/.test(f))), low = Math.min(...R.lines.map((l) => l.band ?? 0));
    add('quietest line over the bed (speech band) dB', low, !bad.length, `≥ ${BAR.speechMasked}`);
    const lv = R.lines.map((l) => l.level).filter((v) => v != null).map((v) => r1(v - R.I)), lo = Math.min(...lv), hi = Math.max(...lv);
    if (lv.length) { add('quietest line, LU over the film', lo, lo >= LISTEN.voice[0], `≥ ${LISTEN.voice[0]}`); add('loudest line, LU over the film', hi, hi <= LISTEN.voice[1], `≤ ${LISTEN.voice[1]}`); }
    add('overlapping lines', R.lines.filter((l) => l.clash.length).length, !R.lines.some((l) => l.clash.length), '0');
  }
  return out;
}

// ───────────────────────── Çıktı ─────────────────────────
const cell = (v, suffix = '') => (v == null ? '–' : `${v}${suffix}`);
const HEAD = ['', 'pass', 'I LUFS', 'LRA', 'TP dB', 'crest', 'clip', 'DC', 'gain', 'lim %', 'bal err', 'mud', '<120', 'harsh', 'dull', 'corr', 'width', 'mono', 'low corr', 'gaps', 'end dB', 'speech/bed', 'locked', 'vel sd', 'key', 'chg/min'];
function row(name, R) {
  const s = R.spectrum, d = s?.deviation, g = R.rhythm?.grid, h = R.harmony, bad = R.checks.filter((c) => !c.ok).length;
  return [name, bad ? `✖ ${bad}` : '✔', cell(R.I), cell(R.LRA), cell(R.truePeak), cell(R.crest), cell(R.clipped), cell(R.dc), cell(R.limiter?.gain), cell(R.limiter?.overShare), cell(s?.balanceError), cell(d && Math.max(d['125 Hz'], d['250 Hz'])), cell(s?.sub120), cell(s?.harshVsMid), cell(d && Math.min(d['4000 Hz'], d['8000 Hz'])), cell(R.corr), cell(R.width), cell(R.monoLoss), cell(s?.lowCorr),
    cell(R.silence?.gaps?.length), cell(R.silence?.ending), R.lines?.length ? `${Math.min(...R.lines.map((l) => l.band ?? 0))}` : '–', cell(g?.lockedShare != null ? Math.round(g.lockedShare * 100) : null, '%'), cell(R.rhythm?.velocitySpread), cell(h?.key), cell(h?.chordChangesPerMin)];
}
const table = (head, rows) => {
  const w = head.map((h, i) => Math.max(3, String(h).length, ...rows.map((r) => String(r[i]).length))), line = (r) => `| ${r.map((c, i) => String(c).padEnd(w[i])).join(' | ')} |`;
  return [line(head), `|${w.map((n) => '-'.repeat(n + 2)).join('|')}|`, ...rows.map(line)].join('\n');
};
const LEGEND = `I = integrated loudness · LRA = loudness range (LU) · TP = true peak · crest = peak/RMS (dB) · clip = samples at full scale ·
gain = dB the renderer added to reach -14 LUFS · lim % = share of samples the last limiter pulled down ·
bal err = rms deviation (dB) of the octave bands 63 Hz–8 kHz from pink noise tilted -1.5 dB/octave · mud = 125/250 Hz above that curve ·
<120 = share of energy below 120 Hz (dB) · harsh = 2–5 kHz against 250 Hz–2 kHz (dB) · dull = 4/8 kHz below the curve ·
corr = L/R correlation · width = side/mid (dB) · mono = level lost when summed to mono (dB) · low corr = L/R correlation below 120 Hz (1 = mono) ·
gaps = silences over 0.4 s · end dB = level of the last 30 ms (high = the sound is cut off) · speech/bed = quietest line over music + effects,
300 Hz–4 kHz (dB) · locked = onsets within ±1 ms of the 16th-note grid · vel sd = spread of onset levels (dB) · key, chg/min = estimated.
These are measurements, not taste: they catch clipping, mud, harshness, phase trouble, buried speech and machine-gun timing. They do not say the music is good.`;
function lineTable(R) {
  return table(['line', 'time s', 'voice', 'LUFS', 'over bed', 'speech band', 'text', ''], R.lines.map((l) => [l.id, `${l.start.toFixed(2)}–${l.end.toFixed(2)}`, l.recorded ? 'recorded' : 'synth', cell(l.level), cell(l.ratio), cell(l.band), l.text.length > 38 ? `${l.text.slice(0, 37)}…` : l.text, l.flags.join(' · ')]));
}
function finish(results, outDir, extra = '') {
  const names = Object.keys(results);
  let md = `${table(HEAD, names.map((n) => row(n, results[n])))}\n`;
  for (const n of names) {
    const R = results[n], bad = R.checks.filter((c) => !c.ok);
    if (R.lines?.length) md += `\n${n}: lines (over bed = loudness over music + effects, dB; speech band = the same between 300 Hz and 4 kHz; under ${BAR.speechMasked} is MASKED, under ${BAR.speechTight} tight)\n\n${lineTable(R)}\n`;
    for (const c of bad) md += `\n✖ ${n}: ${c.name} is ${c.value} (want ${c.want})`;
    for (const v of voiceNotes(R.voices)) md += `\n⚠ ${n}: ${v}`;
    if (R.listen?.inFile?.length) md += `\n· ${n}: ${R.listen.inFile.length} sharp ticks come from the music file itself (${R.listen.inFile.slice(0, 5).map((c) => `${c.t} s`).join(', ')})`;
    if (bad.length) md += '\n';
  }
  md += `\n${LEGEND}\n${extra}`;
  writeFileSync(resolve(outDir, 'report.md'), md);
  writeFileSync(resolve(outDir, 'report.json'), JSON.stringify(results, null, 2));
  console.log(`${md}\nDetails, wavs and spectrograms: ${outDir}`);
  return names.every((n) => results[n].checks.every((c) => c.ok));
}

/** Yalın müzikte olmayan müzik kesikleri plak çıtırtısıdır (lofi): bilerek konmuştur, bulgu sayılmaz. Limitleyicinin gecikmesi ~5 ms. */
function dropCrackle(E, bare, gain) {
  const real = clicks(bare, { gain });
  E.clicks = E.clicks.filter((c) => (c.stem && c.stem !== 'music') || real.some((x) => Math.abs(x.t - c.t) < 0.008));
}

/** Kompozisyonlar: miks ve üç kanal tek tarayıcı oturumunda render edilir, ölçülür. Hepsi geçerse true. */
export async function reportCompositions(ids, { root, outDir, opt = {} }) {
  mkdirSync(outDir, { recursive: true });
  const results = {}, p = (id, s) => resolve(outDir, `${id}${s}.wav`);
  await withPage(root, async (page) => {
    for (const id of ids) {
      const mix = await renderSound(page, id);
      if (!mix) { console.log(`${id}: no audio`); continue; }
      writeFileSync(p(id, '.engine'), mix.wav);
      const gain = masterWav(mix.wav, p(id, ''), opt), scale = {};
      for (const s of STEMS) { const r = await renderSound(page, id, s); writeFileSync(p(id, `.${s}`), r.wav); scale[s] = r.scale; }
      const free = await renderSound(page, id, 'music', { bare: true });
      writeFileSync(p(id, '.music-bare'), free.wav);
      const R = analyze(p(id, ''), { bpm: mix.bpm, pre: p(id, '.engine'), gain, rhythmFrom: p(id, '.music'), harmonyFrom: p(id, '.music') });
      R.engine = mix.mastering; R.voices = mix.voices;
      R.stems = {};
      const st = Object.fromEntries(STEMS.map((s) => [s, { ...readWav(p(id, `.${s}`)), scale: scale[s] }]));
      for (const s of STEMS) { const lv = levels(st[s]), up = -dB(scale[s]); R.stems[s] = { loudness: r1((ebur128(p(id, `.${s}`)).I ?? -70) + up), peak: r1(lv.peak + up, 2), corr: lv.corr }; spectrogram(p(id, `.${s}`), resolve(outDir, `${id}.${s}.png`)); }
      const sr = st.music.sr, all = power(STEMS.map((s) => st[s]), sr), fin = power([readWav(p(id, ''))], sr), sum = (a) => a.reduce((x, y) => x + y, 0), up = dBp(sum(fin.k) / (sum(all.k) || 1e-30));
      // Kesiğin hangi kanaldan geldiği: aynı anda o kanalda da sıçrama varsa adı yazılır.
      const own = STEMS.map((s) => [s, clicks(st[s], { gain: Math.pow(10, up / 20) / scale[s] })]);
      if (R.listen) {
        for (const c of R.listen.clicks) c.stem = own.map(([s, a]) => [s, a.find((x) => Math.abs(x.t - c.t) < 0.006)?.score ?? 0]).sort((a, b) => b[1] - a[1]).filter((x) => x[1])[0]?.[0] ?? null;
        dropCrackle(R.listen, readWav(p(id, '.music-bare')), Math.pow(10, up / 20) / free.scale);
        if (mix.musicFile) { R.listen.inFile = R.listen.clicks.filter((c) => c.stem === 'music'); R.listen.clicks = R.listen.clicks.filter((c) => c.stem !== 'music'); } // hazır parçanın kendi vuruşu
        R.listen.stemClicks = Object.fromEntries(own.filter(([, a]) => a.length));
        if (mix.built) R.listen.bus = busSwing(fin.k, all.k); // koddan kurulan ses kanalları kullanmayabilir: o zaman karşılaştıracak toplam yoktur
      }
      if (mix.lines.length) {
        const voice = power([st.voice], sr), music = power([st.music], sr).k;
        R.lines = measureLines(mix.lines, voice, power([st.music, st.sfx], sr), up);
        R.listen.sibilance = sibilance(st.voice, mix.lines, fft);
        if (sum(music) > 0) R.listen.pumping = pumping(music, power([{ ...readWav(p(id, '.music-bare')), scale: free.scale }], sr).k);
      }
      spectrogram(p(id, ''), resolve(outDir, `${id}.png`));
      R.checks = judge(R);
      results[id] = R;
    }
  });
  return finish(results, outDir);
}

/** Hazır wav dosyaları (16 bit PCM). */
export function reportFiles(files, { outDir, opt = {} }) {
  mkdirSync(outDir, { recursive: true });
  const results = {};
  for (const f of files) { const path = resolve(process.cwd(), f), name = basename(f).replace(/\.wav$/, ''); spectrogram(path, resolve(outDir, `${name}.png`)); const R = analyze(path, { bpm: opt.bpm ? Number(opt.bpm) : null }); R.checks = judge(R); results[name] = R; }
  return finish(results, outDir);
}

// Tek başına bir tarz ya da efekt. Dönen: 16 bit wav. Miks, renderer'la aynı zincirden geçer.
const renderSnippet = async (page, kind, name, seconds, stem, bpm, bare = false) => Buffer.from(await page.evaluate(async (kind, name, seconds, stem, bpm, bare) => {
  const { renderAudio, encodeWav } = await import('/src/core/audio.js');
  const { createBand, autoScore } = await import('/src/kit/sound.js');
  const comp = { fps: 30, durationInFrames: Math.round(seconds * 30), bpm, audio(ctx) {
    const band = createBand(ctx);
    if (kind === 'style') { autoScore(band, { style: name, bpm, duration: seconds }); return; }
    const f = band.sfx[name];
    for (let i = 0; i < 3; i++) { const t = 0.1 + i * (seconds / 3); if (name === 'whoosh') f(t, t + 0.6); else if (name === 'slide') f(t, t + 0.6, 520, 260); else f(t); }
  } };
  const { buffer } = await renderAudio(comp, stem ? { stem, raw: true, bare } : {});
  const bytes = new Uint8Array(encodeWav(buffer)); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}, kind, name, seconds, stem, bpm, bare), 'base64');

/** Müzik tarzları tek başına. */
export async function reportStyles(names, { root, outDir, opt = {} }) {
  mkdirSync(outDir, { recursive: true });
  const results = {}, seconds = Number(opt.seconds ?? 30), bpm = Number(opt.bpm ?? 112);
  await withPage(root, async (page) => {
    const list = names.length ? names : await page.evaluate(async () => (await import('/src/kit/sound.js')).MUSIC_STYLES);
    for (const name of list) {
      const p = (s) => resolve(outDir, `style-${name}${s}.wav`), mix = await renderSnippet(page, 'style', name, seconds, null, bpm);
      writeFileSync(p('.engine'), mix);
      const gain = masterWav(mix, p(''));
      writeFileSync(p('.music'), await renderSnippet(page, 'style', name, seconds, 'music', bpm));
      const R = analyze(p(''), { bpm, pre: p('.engine'), gain, rhythmFrom: p('.music'), harmonyFrom: p('.music') });
      R.stems = { music: { loudness: ebur128(p('.music')).I } };
      if (R.listen.clicks.length) { writeFileSync(p('.music-bare'), await renderSnippet(page, 'style', name, seconds, 'music', bpm, true)); for (const c of R.listen.clicks) c.stem = 'music'; dropCrackle(R.listen, readWav(p('.music-bare')), Math.pow(10, (R.I - R.stems.music.loudness) / 20)); }
      spectrogram(p(''), resolve(outDir, `style-${name}.png`));
      R.checks = judge(R);
      results[name] = R;
    }
  });
  return finish(results, outDir, `\nmusic stem before mastering, LUFS (styles should be within 2 dB at the same level): ${Object.entries(results).map(([k, R]) => `${k} ${R.stems.music.loudness}`).join(' · ')}\n`);
}

/** Efektler: her biri üç kez çalınır; yinelemeler birbirinin kopyası mı? */
export async function reportSfx(names, { root, outDir, opt = {} }) {
  mkdirSync(outDir, { recursive: true });
  const results = {}, seconds = Number(opt.seconds ?? 4.5);
  await withPage(root, async (page) => {
    const list = names.length ? names : await page.evaluate(async () => Object.keys((await import('/src/kit/sound.js')).createBand(new OfflineAudioContext(2, 4800, 48000)).sfx));
    for (const name of list) {
      const path = resolve(outDir, `sfx-${name}.wav`);
      writeFileSync(path, await renderSnippet(page, 'sfx', name, seconds, 'sfx', 112));
      spectrogram(path, resolve(outDir, `sfx-${name}.png`));
      const w = readWav(path), lv = levels(w), seg = Math.floor((seconds / 3) * w.sr), a0 = Math.floor(0.1 * w.sr) - 480, M = (i) => (w.L[i] + w.R[i]) / 2;
      let pk = 0; for (let i = 0; i < seg; i++) pk = Math.max(pk, Math.abs(M(a0 + i)));
      let len = 0; for (let i = 0; i < seg; i++) if (Math.abs(M(a0 + i)) > pk * 0.01) len = i;          // tepe değerin -40 dB'sine inene kadar
      let ab = 0, aa = 0, bb = 0; for (let i = 0; i < seg; i++) { const x = M(a0 + i), y = M(a0 + seg + i); ab += x * y; aa += x * x; bb += y * y; }
      const N = 4096, re = new Float32Array(N), im = new Float32Array(N); let num = 0, den = 0, lo = 0, hi = 0;
      for (let s0 = a0; s0 + N <= a0 + Math.min(seg, len + N); s0 += N) { for (let i = 0; i < N; i++) { re[i] = M(s0 + i); im[i] = 0; } fft(re, im); for (let k = 1; k < N / 2; k++) { const pw = re[k] * re[k] + im[k] * im[k], f = (k * w.sr) / N; num += pw * f; den += pw; if (f < 60) lo += pw; if (f > 9000) hi += pw; } }
      results[name] = { lengthMs: Math.round((len / w.sr) * 1000), peak: r1(dB(pk)), centroidHz: Math.round(den ? num / den : 0), below60: r1(dBp(lo / (den || 1e-30))), above9k: r1(dBp(hi / (den || 1e-30))), repeatSimilarity: r1(ab / Math.sqrt(aa * bb || 1), 3), repeatLevelDiff: r1(dBp(bb / (aa || 1e-30))), corr: lv.corr, dc: lv.dc, clipped: lv.clipped };
    }
  });
  const md = `${table(['effect', 'length ms', 'peak dB', 'centroid Hz', '<60 Hz dB', '>9 kHz dB', 'repeat similarity', 'repeat level dB', 'L/R corr', 'DC', 'clip'], Object.entries(results).map(([k, v]) => [k, ...Object.values(v).map((x) => cell(x))]))}\n\nEach effect is played three times. length = until 40 dB below its peak (with reverb) · centroid = spectral centre of gravity ·\nrepeat similarity = correlation of the first two plays (1 = identical copies, which sounds like a machine gun when repeated) · raw sfx stem.\n`;
  writeFileSync(resolve(outDir, 'report.md'), md); writeFileSync(resolve(outDir, 'report.json'), JSON.stringify(results, null, 2));
  console.log(`${md}\nDetails, wavs and spectrograms: ${outDir}`);
  return Object.values(results).every((r) => r.clipped === 0 && r.repeatSimilarity < 0.98);
}
