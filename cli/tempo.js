// vithree tempo <dosya> — bir müzik dosyasının temposunu (BPM) ve ilk vuruşun yerini ölçer.
// Promo videoları sahneleri vuruşta keser; dosyadan müzik kullanırken bu değerler music.bpm ve music.offset olur.
import { execFileSync } from 'node:child_process';

export function tempo(file, { min = 70, max = 180 } = {}) {
  const rate = 11025, hop = 128, fr = rate / hop;
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-t', '90', '-f', 'f32le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 28 });
  const s = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 2);
  // Başlangıç zarfı: enerji artışları (yarım dalga doğrultulmuş fark).
  const n = Math.floor(s.length / hop), e = new Float32Array(n), on = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0; for (let k = 0; k < hop; k++) a += s[i * hop + k] ** 2; e[i] = Math.log1p(a * 50); }
  for (let i = 1; i < n; i++) on[i] = Math.max(0, e[i] - e[i - 1]);
  let mean = 0; for (const v of on) mean += v / n;
  for (let i = 0; i < n; i++) on[i] -= mean;
  // Otokorelasyon: en güçlü periyot. 0,01 BPM adımlarla taranır (kesirli gecikme, doğrusal aradeğerleme).
  const score = (bpm, mults = [1, 2, 4]) => {
    const lag = (60 / bpm) * fr; let sum = 0;
    for (const m of mults) {
      const L = lag * m, i0 = Math.floor(L), f = L - i0; let c = 0;
      for (let i = 0; i + i0 + 1 < n; i++) c += on[i] * (on[i + i0] * (1 - f) + on[i + i0 + 1] * f);
      sum += c / m;
    }
    return sum;
  };
  let best = min, bs = -Infinity;
  for (let b = min; b <= max; b += 0.5) { const v = score(b); if (v > bs) { bs = v; best = b; } }
  // İnce ayar: uzun gecikmeler (16 ve 32 vuruş) tempoyu yüzde birin altında hassasiyetle sabitler.
  bs = -Infinity; const coarse = best;
  for (let b = coarse - 0.75; b <= coarse + 0.75; b += 0.01) { const v = score(b, [8, 16, 32]); if (v > bs) { bs = v; best = b; } }
  // Faz: vuruş ızgarasının başlangıç zarfıyla en iyi örtüştüğü kayma.
  const period = (60 / best) * fr; let off = 0, os = -Infinity;
  for (let p = 0; p < period; p += 0.25) {
    let c = 0;
    for (let x = p; x < n - 1; x += period) c += on[Math.floor(x)];
    if (c > os) { os = c; off = p; }
  }
  return { bpm: +best.toFixed(2), offset: +(off / fr).toFixed(3), duration: +(s.length / rate).toFixed(2) };
}
