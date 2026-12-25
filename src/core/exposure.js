// Pozlama: sabit bir kazanç (sayı) ya da otomatik ('auto'). Otomatik pozlama karenin saf fonksiyonudur: kazanç, önceki
// karelerden değil, sabit aralıklı anahtar karelerin kendilerinden ölçülür ve aralarında yumuşakça geçilir.
//
//   anahtar kare = her 1/speed saniyede bir kare. O kare çizilir, ortalama parlaklığı ölçülür, hedefe götüren kazanç bulunur.
//   ara kare     = iki anahtarın kazancı arasında geçiş. Aralarında bir çekim değişimi varsa (kazanç bir karede sıçrıyorsa)
//                  sıçradığı kare ikiye bölerek bulunur: geçiş kesmenin üstüne yayılmaz.
//
// Ölçümler saklanır, ama saklanan değer her zaman aynı kareden aynı çıkar: hangi kare önce çizilirse çizilsin sonuç değişmez.

const DEFAULTS = { target: 0.42, min: 0.25, max: 2, speed: 1 };

/** `exposure` seçeneğini çözer: yok/1 → null · sayı → { fixed } · 'auto', true ya da nesne → { target, min, max, speed }. */
export function exposureOptions(v) {
  if (v == null || v === false || v === 1) return null;
  const bad = (msg) => { throw new Error(`Exposure: ${msg}`); };
  if (typeof v === 'number') return v > 0 && v <= 16 ? { fixed: v } : bad('a number must be above 0 and at most 16 (1 leaves the picture as it is)');
  if (v === 'auto' || v === true) return { ...DEFAULTS };
  if (typeof v !== 'object' || Array.isArray(v)) bad('must be "auto", a number, or { auto: true, target, min, max, speed }');
  for (const k of Object.keys(v)) if (k !== 'auto' && !(k in DEFAULTS)) bad(`unknown option "${k}" (known: auto, ${Object.keys(DEFAULTS).join(', ')})`);
  if (v.auto === false) return null;
  const o = { ...DEFAULTS, ...v };
  for (const k of Object.keys(DEFAULTS)) if (typeof o[k] !== 'number' || !(o[k] > 0)) bad(`${k} must be a number above 0`);
  if (o.target >= 1) bad('target is the mean brightness of the picture, between 0 and 1 (default 0.42)');
  if (o.min > o.max) bad('min must not be above max');
  return { target: o.target, min: o.min, max: o.max, speed: o.speed };
}

/** Karenin ortalama parlaklığı (0–1, ekrandaki değerler): eşit aralıklı en çok ~20 bin pikselden. */
export function meanLuma(px) {
  const n = px.length / 4, step = Math.max(1, Math.floor(n / 20011)) * 4;
  let sum = 0, c = 0;
  for (let i = 0; i < px.length; i += step) { sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; c++; }
  return sum / c / 255;
}

/** Beyaza yanmış piksellerin payı (0–1): üç kanalı da tavana yakın olanlar. */
export function clippedShare(px) {
  const n = px.length / 4, step = Math.max(1, Math.floor(n / 20011)) * 4;
  let hit = 0, c = 0;
  for (let i = 0; i < px.length; i += step) { if (px[i] > 240 && px[i + 1] > 240 && px[i + 2] > 240) hit++; /* ton eşleme 242 dolayında yatışır */ c++; }
  return hit / c;
}
const CLIP = 0.012, DIM = 1; // karanlık bir karede yanmasına izin verilen pay; bunun için en çok bu kadar durak karartılır

const BLACK = 0.004; // bundan karanlık kare bilgi taşımaz (kararma, boş sahne): kazancı 1 sayılır
/**
 * Bir karenin kazancı için gereken ölçümleri sırayla isteyen üreteç. yield [kare, kazanç] → o kazançla çizilmiş karenin ortalama parlaklığı, ya da
 * { mean, clip }: clip (yanmış pay) verilirse karanlık bir dekor, önündeki ışıklı oyuncu yanana dek aydınlatılmaz.
 * Üreteç olması, aynı hesabın eşzamanlı (stüdyo) ve eşzamansız (video kareleri beklenen render) çalışabilmesi içindir.
 */
export function* gainPlan(frame, { fps, durationInFrames }, o, memo) {
  if (o.fixed) return o.fixed;
  const lo2 = Math.log2(o.min), hi2 = Math.log2(o.max), lim = (x) => Math.min(hi2, Math.max(lo2, x));
  // Kazancın iki tabanlı logaritması (durak). Parlaklık kazançla doğrusal artmaz (ton eşleme): iki düzeltme adımı yeter.
  const stops = function* (f) {
    if (memo.has(f)) return memo.get(f);
    const got = (v) => (typeof v === 'number' ? { mean: v, clip: 0 } : v);
    let x = lim(0), m = got(yield [f, 2 ** x]).mean, slope = null;
    if (m > BLACK) for (let i = 0; i < 2; i++) {
      const miss = o.target - m;
      if (Math.abs(miss) < 0.01) break;
      const next = lim(x + Math.max(-2, Math.min(2, slope ? miss / slope : 2.2 * Math.log2(o.target / m))));
      if (next === x) break;
      const m2 = got(yield [f, 2 ** next]).mean;
      slope = Math.max(0.03, (m2 - m) / (next - x)); // beyaza yanmış karede eğim sıfıra iner: adım patlamasın
      x = next; m = m2;
      if (i === 1) x = lim(x + Math.max(-1, Math.min(1, (o.target - m) / slope)));
    } else x = 0;
    if (m < o.target + 0.05 && x > -DIM) { // karanlık bir dekorun önündeki ışıklı oyuncu: yanan pay CLIP'i aşıyorsa kazanç, aşmadığı yere kadar geri alınır
      const burns = (v) => v.clip > CLIP;
      if (burns(got(yield [f, 2 ** x]))) { let lo = Math.max(lo2, Math.min(x, -DIM)), hi = x; for (let i = 0; i < 5; i++) { const mid = (lo + hi) / 2; if (burns(got(yield [f, 2 ** mid]))) hi = mid; else lo = mid; } x = lo; }
    }
    memo.set(f, x);
    return x;
  };
  const gap = Math.max(2, Math.round(fps / o.speed)), end = durationInFrames - 1;
  const g0 = Math.min(end, Math.floor(frame / gap) * gap), g1 = Math.min(end, g0 + gap);
  const a = yield* stops(g0), b = g1 > g0 ? yield* stops(g1) : a;
  if (Math.abs(a - b) > 0.35) {
    let lo = g0, hi = g1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1, m = yield* stops(mid); if (Math.abs(m - a) < Math.abs(m - b)) lo = mid; else hi = mid; }
    const ka = yield* stops(lo), kb = yield* stops(hi);
    if (Math.abs(ka - kb) > 0.6 * Math.abs(a - b)) { // kesme: iki yakası ayrı ayrı yumuşar
      const [s, from, to, x0, x1] = frame < hi ? [frame, g0, lo, a, ka] : [frame, hi, g1, kb, b];
      return 2 ** (to > from ? x0 + ((x1 - x0) * (s - from)) / (to - from) : x0);
    }
  }
  const u = g1 > g0 ? (frame - g0) / (g1 - g0) : 0;
  return 2 ** (a + (b - a) * u * u * (3 - 2 * u));
}

/**
 * Bir kuruluma pozlama uygular. draw(frame): kareyi çizer; read(): son karenin pikselleri; prepare(frame): eşzamansız hazırlık ya da null.
 * Stage kullanan kompozisyonda kazanç sahneye uygulanır (başlık ve altyazı aynı kalır, kararma ölçüme girmez); ötekilerde
 * renderer.toneMappingExposure değerini çarpar: renderer.toneMapping seçilmemişse etkisi yoktur.
 */
export function createExposure(opt, info, { renderer, draw, read, prepare }) {
  const o = exposureOptions(opt);
  if (!o) return null;
  const memo = new Map();
  let base = renderer.toneMappingExposure, k = 1;
  const stage = () => renderer.vithreeStage ?? null;
  // Kompozisyon render() içinde kendi pozlamasını yazabilir: yazdığı değer saklanır, okunan değer kazançla çarpılır.
  Object.defineProperty(renderer, 'toneMappingExposure', { configurable: true, get: () => base * (stage() ? 1 : k), set: (v) => { base = v; } });
  const set = (gain) => { k = gain; if (stage()) stage().gain = gain; };
  const measure = ([f, gain]) => {
    const st = stage();
    set(gain);
    if (st) st.metering = true;
    draw(f);
    if (st) st.metering = false;
    const px = read(); return { mean: meanLuma(px), clip: clippedShare(px) };
  };
  return {
    options: o,
    async prepare(frame) {
      const plan = gainPlan(frame, info, o, memo);
      for (let s = plan.next(); ; ) { if (s.done) return s.value; await prepare?.(s.value[0]); s = plan.next(measure(s.value)); }
    },
    /** Bu karenin kazancı (gerekirse ölçerek) uygulanır; döner: kazanç. */
    apply(frame) {
      const plan = gainPlan(frame, info, o, memo);
      let s = plan.next();
      while (!s.done) s = plan.next(measure(s.value));
      set(s.value);
      return s.value;
    },
  };
}
