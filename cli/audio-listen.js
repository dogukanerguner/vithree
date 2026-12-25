// Dinleyenin duyacağı kusurlar: ölçüm raporunun (audio-report.js) "kulak" bölümü. Her işlev saftır; girdisi örneklerdir ({ L, R, n, sr }),
// çıktısı yeri (sn) ve büyüklüğü belli bulgulardır. Sınırlar LISTEN'dedir; hepsi mp4'e giren düzeyde ölçülür.
//
//   clicks      iki yanı sakinken tek örnekte sıçrayan dalga: nota, parça ya da dosya sınırındaki kesik
//   holes       filmin ortasında, ortalamanın 25 LU altına inen boşluk
//   whistles    1,5–10 kHz'de komşularını çok aşan ve uzun süren dar tepe (kulağı yoran çınlama)
//   sibilance   ıslıklı seslerin (5–10 kHz) sözün kendi düzeyine oranı
//   pumping     müziğin replikler arasında kısa süreliğine yükselip yeniden inmesi; sınırlayıcının miksi soluklandırması
//   balance     sol/sağ düzey farkı: bütünde ve en kötü 3 saniyede
//   tail        kapanış solmasından hemen önceki düzey: yüksekse müzik çınlayarak bitmiyor, kesiliyor

const dBp = (x) => (x > 0 ? 10 * Math.log10(x) : -Infinity);
const r1 = (x, n = 1) => (Number.isFinite(x) ? +x.toFixed(n) : null);

export const LISTEN = {
  click: 18, clickFloor: 0.004,                        // üçüncü farkın iki yandaki rms'ine oranı; en küçük sıçrama (tam ölçek = 1)
  hole: 1.5, holeDepth: 25,                            // sn; bütünleşik yüksekliğin kaç LU altı
  whistle: 1.6, whistleOver: 22, whistleLevel: -46,    // sn; komşularının kaç dB üstünde; en az düzey (dBFS)
  sibilance: -4,                                       // dB: ıslık tepeleri / sözün gürce anları
  pumpGap: 1.1, pumpDepth: 4, bus: 4.5,                // sn; dB; miksin kendi kazanç salınımı (dB)
  balance: 1.5, balanceWindow: 6,                      // dB
  tail: -6,                                            // dB: solmadan önceki 0,2 sn'nin bütünleşik yüksekliğe oranı
  voice: [-9, 7],                                      // LU: replik düzeyi − filmin bütünleşik yüksekliği
};

/** Kesikler: [{ t, score, size }]. Üçüncü fark, sürekli bir dalgada küçüktür; bir kesikte tek örnekte sıçrar. Vuruşlar elenir: onların arkası da hareketlidir. */
export function clicks({ L, R, n, sr }, { gain = 1 } = {}) {
  const near = Math.round(sr * 0.0006), far = Math.round(sr * 0.025), wide = Math.round(sr * 0.035), hits = [];
  for (const d of [L, R]) {
    const sum = new Float64Array(n + 1), r = new Float32Array(n);
    for (let i = 3; i < n; i++) r[i] = (d[i] - 3 * d[i - 1] + 3 * d[i - 2] - d[i - 3]) * gain;
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + r[i] * r[i];
    for (let i = 3 + far; i < n - far; i++) {
      const a = Math.abs(r[i]);
      if (a < LISTEN.clickFloor) continue;
      const mean = (p, q) => (sum[q] - sum[p]) / (q - p);
      const around = Math.max(mean(i - far, i - near), mean(i + near, i + far), mean(i - near * 2, i - 8) / 4, mean(i + 8, i + near * 2) / 4); // 8 örnekten uzun süren bir patlama vuruştur (alkış, zil), kesik değil
      const score = a / (Math.sqrt(around) + 1e-5);
      if (score < LISTEN.click / 3) continue;
      // 35 ms içinde yarısı kadar büyük bir sıçrama daha varsa bu, dalganın kendi kenarıdır (kare dalgalı robot sesi, hırlamanın testere dişi): perde aralığıyla yinelenir.
      let twin = false; for (let k = near * 2; k < wide && !twin; k++) twin = Math.abs(r[Math.max(0, i - k)]) > a * 0.5 || Math.abs(r[Math.min(n - 1, i + k)]) > a * 0.5;
      hits.push({ t: i / sr, score: twin ? Math.min(score, LISTEN.click) : score, size: a });
    }
  }
  hits.sort((a, b) => a.t - b.t);
  const out = []; // 10 ms içindekiler tek kesiktir
  for (const h of hits) { const l = out.at(-1); if (l && h.t - l.last < 0.01) { l.last = h.t; if (h.score > l.score) { l.score = h.score; l.t = h.t; } l.size = Math.max(l.size, h.size); } else out.push({ ...h, last: h.t }); }
  // Peş peşe gelenler kesik değil dalganın kendisidir: hırlamanın ve mırlamanın testere dişleri (±0,15 sn içinde yakın büyüklükte dört ve daha çok).
  return out.filter((h) => h.score > LISTEN.click && out.filter((o) => Math.abs(o.t - h.t) < 0.15 && o.score > h.score * 0.4).length < 4).map(({ t, score, size }) => ({ t: r1(t, 3), score: r1(score), size: r1(20 * Math.log10(size)) }));
}

/** Boşluklar: 20 ms'lik K ağırlıklı güçten (power().k) 400 ms'lik kayan ortalama. Baş ve son sayılmaz. */
export function holes(k, integrated, hop = 0.02) {
  const W = Math.round(0.4 / hop), low = [], out = []; let s = 0;
  for (let i = 0; i < k.length; i++) { s += k[i]; if (i >= W) s -= k[i - W]; low.push(i >= W - 1 ? -0.691 + dBp(s / W) < integrated - LISTEN.holeDepth : true); }
  const a = low.indexOf(false), b = low.lastIndexOf(false);
  for (let i = a, run = 0; a >= 0 && i <= b; i++) { if (low[i]) run++; else { const len = run * hop + 0.4; if (run && len >= LISTEN.hole) out.push({ t: r1(i * hop - len, 2), seconds: r1(len, 2) }); run = 0; } }
  return out;
}

/** Dar ve uzun süren tepeler: [{ t, hz, seconds, over, level }]. */
export function whistles({ L, R, n, sr }, fft) {
  const N = 8192, hop = 2048, w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const re = new Float32Array(N), im = new Float32Array(N), a = Math.ceil((1500 / sr) * N), z = Math.floor((10000 / sr) * N), sum = new Float64Array(N / 2 + 1), live = new Map(), out = [];
  const close = (v) => { const seconds = ((v.f1 - v.f0) * hop) / sr; if (seconds >= LISTEN.whistle) out.push({ t: r1((v.f0 * hop + N / 2) / sr, 2), hz: Math.round((v.k * sr) / N), seconds: r1(seconds, 2), over: r1(v.over), level: r1(v.level) }); };
  for (let s = 0, f = 0; s + N <= n; s += hop, f++) {
    for (let i = 0; i < N; i++) { re[i] = ((L[s + i] + R[s + i]) / 2) * w[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < N / 2; k++) sum[k + 1] = sum[k] + re[k] * re[k] + im[k] * im[k];
    for (let k = a; k < z; k++) {
      const p = sum[k + 1] - sum[k];
      if (p <= sum[k] - sum[k - 1] || p < sum[k + 2] - sum[k + 1]) continue;
      const level = dBp(p) - 20 * Math.log10(N / 4), lo = Math.floor(k / 1.26), hi = Math.min(N / 2, Math.ceil(k * 1.26));
      if (level < LISTEN.whistleLevel) continue;
      const around = (sum[hi] - sum[lo] - (sum[k + 4] - sum[k - 3])) / (hi - lo - 7), over = dBp(p / (around || 1e-30));
      if (over < LISTEN.whistleOver) continue;
      const was = [k, k - 1, k + 1].map((x) => live.get(x)).find((v) => v && v.f1 >= f - 2);
      if (was) { live.delete(was.k); was.k = k; was.f1 = f; was.over = Math.max(was.over, over); was.level = Math.max(was.level, level); live.set(k, was); } else live.set(k, { k, f0: f, f1: f, over, level });
    }
    for (const [k, v] of live) if (v.f1 < f - 2) { close(v); live.delete(k); }
  }
  for (const v of live.values()) close(v);
  return out.sort((p, q) => p.t - q.t);
}

/** Islıklı sesler: repliklerin içinde 5–10 kHz'in en yüksek yüzde 2'si, sözün en gür yüzde 10'una göre (dB). */
export function sibilance({ L, R, sr }, lines, fft) {
  const N = 1024, re = new Float32Array(N), im = new Float32Array(N), hz = sr / N, hi = [], all = [];
  for (const l of lines) for (let s = Math.max(0, Math.floor(l.start * sr)); s + N <= Math.min(L.length, l.end * sr); s += N / 2) {
    for (let i = 0; i < N; i++) { re[i] = ((L[s + i] + R[s + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); im[i] = 0; }
    fft(re, im); let h = 0, t = 0;
    for (let k = 2; k < N / 2; k++) { const p = re[k] * re[k] + im[k] * im[k], f = k * hz; t += p; if (f >= 5000 && f < 10000) h += p; }
    hi.push(h); all.push(t);
  }
  if (hi.length < 20) return null;
  const at = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
  return r1(dBp(at(hi, 0.98) / (at(all, 0.9) || 1e-30)));
}

/**
 * Kısılan müziğin kazanç eğrisi: aynı müziğin kısılan ve kısılmayan hâlinin gücü (power().k). Dönen: { depth, rate, dips, blips }.
 * depth: en derin kısılma (dB) · rate: 95. yüzdelikte değişim hızı (dB/sn) · blips: iki kısılma arasında pumpGap'ten kısa süren yükselişler.
 */
export function pumping(ducked, free, hop = 0.02) {
  const top = free.reduce((a, b) => Math.max(a, b), 0), W = 3, g = [];
  const mean = (a, i) => { let s = 0, m = 0; for (let k = Math.max(0, i - W); k <= Math.min(a.length - 1, i + W); k++) { s += a[k]; m++; } return s / m; };
  for (let i = 0; i < free.length; i++) { const f = mean(free, i); g.push(f > top * 1e-6 ? dBp(mean(ducked, i) / f) : g.at(-1) ?? 0); }
  const depth = g.reduce((a, b) => Math.min(a, b), 0), rates = g.slice(5).map((v, i) => Math.abs(v - g[i]) / (5 * hop)).filter((v) => v > 1).sort((a, b) => a - b);
  // Yükseliş: iki çukur arasında kazancın çukurlardan pumpDepth dB yukarı çıkıp pumpGap'ten kısa sürede geri inmesi.
  const blips = []; let dips = 0, low = false, up = -1;
  for (let i = 0; i < g.length; i++) {
    if (!low && g[i] < -LISTEN.pumpDepth) { low = true; dips++; if (up > 0 && (i - up) * hop < LISTEN.pumpGap) blips.push({ t: r1(up * hop, 2), seconds: r1((i - up) * hop, 2) }); }
    else if (low && g[i] > -LISTEN.pumpDepth * 0.6) { low = false; up = i; }
  }
  return { depth: r1(depth), rate: r1(rates[Math.floor(rates.length * 0.95)] ?? 0), dips, blips };
}

/** Miksin kendi kazancı (sınırlayıcılar): bitmiş ses ile kanalların toplamının oranı, 300 ms'lik ortalamaların 5.–95. yüzdelik aralığı (dB). */
export function busSwing(final, stems, hop = 0.02) {
  const W = Math.round(0.3 / hop), g = [], top = stems.reduce((a, b) => Math.max(a, b), 0);
  for (let i = 0; i + W <= stems.length; i += W) { let a = 0, b = 0; for (let k = i; k < i + W; k++) { a += final[k]; b += stems[k]; } if (b / W > top * 1e-4) g.push(dBp(a / b)); }
  g.sort((a, b) => a - b);
  return g.length < 8 ? null : r1(g[Math.floor(g.length * 0.95)] - g[Math.floor(g.length * 0.05)]);
}

/** Sol/sağ farkı (dB, + sol ağır): bütünde ve en kötü 3 sn'lik pencerede (sessiz pencereler sayılmaz). */
export function balance({ L, R, n, sr }) {
  const W = sr * 3; let l = 0, r = 0; const win = [];
  for (let s = 0; s < n; s += W) { let a = 0, b = 0; for (let i = s; i < Math.min(n, s + W); i++) { a += L[i] * L[i]; b += R[i] * R[i]; } l += a; r += b; if (n - s >= W / 2) win.push([s / sr, a, b]); }
  const mean = (l + r) / (n / W); let worst = [0, 0];
  for (const [t, a, b] of win) if (a + b > mean * 0.05) { const v = dBp((a + 1e-9) / (b + 1e-9)); if (Math.abs(v) > Math.abs(worst[1])) worst = [t, v]; }
  return { all: r1(dBp((l + 1e-9) / (r + 1e-9))), worst: r1(worst[1]), at: worst[0] };
}

/** Kapanış: son 0,3 sn her zaman söner (core/audio.js: fadeEnd); hemen öncesindeki 0,2 sn'nin bütünleşik yüksekliğe oranı (LU). */
export function tail(k, integrated, hop = 0.02) {
  const b = k.length - Math.round(0.32 / hop), a = Math.max(0, b - Math.round(0.2 / hop)); let s = 0;
  for (let i = a; i < b; i++) s += k[i];
  return b > a ? r1(-0.691 + dBp(s / (b - a) || 1e-12) - integrated) : null;
}
