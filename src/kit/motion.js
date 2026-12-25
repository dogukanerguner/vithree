// Hareket matematiği: dudak eşlemesi (harf → ağız biçimi), yürüyüş çözücüsü (ayak yere basar, kaymaz),
// kapalı biçimli yay tepkisi (kulak, kuyruk, şapka gibi sarkan parçalar) ve tohumlu zaman çizelgeleri (göz kırpma, göz sıçraması).
// Hepsi saf fonksiyondur: three.js yok, durum yok, Math.random yok. Karakter (character.js) ve senaryo (film.js) katmanları paylaşır.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const frac = (x) => x - Math.floor(x);
/** Tohumlu, durumsuz gürültü: (tohum, sıra) → [0, 1). */
export const hash2 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453123; return s - Math.floor(s); };

// ───────────────────────── Dudak eşlemesi ─────────────────────────
// Ağız biçimi (vizem): [o: çene açıklığı 0–1, w: genişlik −1 (büzük) … +1 (gergin), t: görünen diş 0–1, g: dil 0–1, d: baskınlık].
// Baskınlık, komşu seslerle harmanlanırken (eş-eklemleme) bu sesin ne kadar söz sahibi olduğudur: dudak kapanışları (M, B, P)
// ve diş-dudak sesleri (F, V) mutlaka görünür; öteki ünsüzler çevrelerindeki ünlüye uyar.
export const VISEMES = {
  REST: [0, 0, 0, 0, 0.35],
  PAUSE: [0, 0, 0, 0, 1.6],   // noktalama: ağız gerçekten kapanır
  MBP: [0, -0.1, 0, 0, 3.2],  // dudaklar kapalı
  AH: [1, 0.1, 0.15, 0.35, 1.3],
  EH: [0.72, 0.5, 0.35, 0.15, 1.2],
  EE: [0.46, 1, 0.8, 0, 1.25],
  IH: [0.5, 0.3, 0.3, 0, 1.0], // ı ve kısa i
  OH: [0.88, -0.55, 0, 0.1, 1.3],
  OO: [0.5, -1, 0, 0, 1.4],   // u, w
  UE: [0.52, -0.8, 0, 0, 1.3], // ö, ü
  FV: [0.12, 0.2, 1, 0, 2.6],  // üst dişler alt dudakta
  L: [0.52, 0.15, 0.2, 1, 1.5],  // dil yukarıda
  TH: [0.26, 0.2, 0.5, 0.85, 1.7], // dil dişlerin arasında
  SH: [0.26, -0.5, 0.5, 0, 1.2], // ş, ç, j
  R: [0.36, -0.35, 0, 0, 0.8],
  CONS: [0.26, 0.3, 0.55, 0, 0.6], // s, z, t, d, n, k, g…
};
const VOWEL = { a: 'AH', e: 'EH', i: 'EE', o: 'OH', u: 'OO', y: 'EE', 'ı': 'IH', 'ö': 'UE', 'ü': 'UE' };
const CONSONANT = { m: 'MBP', b: 'MBP', p: 'MBP', f: 'FV', v: 'FV', l: 'L', w: 'OO', r: 'R', 'ş': 'SH', 'ç': 'SH', j: 'SH' };
// İngilizce ikili harfler: [birinci harfin biçimi, ikincinin biçimi]. Süre harf başına kalır; yalnız biçim değişir.
const DIGRAPH = { th: ['TH', 'TH'], sh: ['SH', 'SH'], ch: ['SH', 'SH'], ph: ['FV', 'FV'], wh: ['OO', 'OO'], oo: ['OO', 'OO'], ee: ['EE', 'EE'], ea: ['EE', 'EE'], ou: ['AH', 'OO'], ow: ['OH', 'OO'], ai: ['EH', 'EE'], ay: ['EH', 'EE'], oi: ['OH', 'EE'], oy: ['OH', 'EE'], au: ['AH', 'OH'], aw: ['AH', 'OH'], qu: ['CONS', 'OO'], ck: ['CONS', 'CONS'], ng: ['CONS', 'CONS'], ew: ['EE', 'OO'] };
const TURKISH = /[ğışçöüİĞŞÇÖÜ]/, DIACRITIC = /[\u0300-\u036f]/g, PUNCT = '.,!?…'; // noktalama ve süre payları core/voice.js ile aynı
const isLetter = (ch) => ch.toLowerCase() !== ch.toUpperCase() || /\p{L}|\p{N}/u.test(ch);

/**
 * Yazıdan ağız biçimleri: her yazı karakteri için bir parça döner → [{ v: vizem adı, w: süre payı }].
 * Süre payları sentetik sesin harf zamanlamasıyla aynıdır (harf 1, boşluk 0,6, virgül 1,2, öteki noktalama 1,6); kayıtlı seste
 * aynı paylar replik süresine oranlanır. İngilizce için ikili harfler ve sondaki sessiz "e" tanınır; Türkçe harf görülürse
 * (ğ, ı, ş, ç, ö, ü) yazı olduğu gibi okunur; başka Latin yazılarında aksanlar atılıp harf harf eşlenir; Latin dışı yazılarda
 * harfin koduna göre kararlı bir açık/kapalı dizisi üretilir. Saf: aynı yazı → aynı dizi.
 */
export function visemes(text) {
  const out = [], s = String(text), tr = TURKISH.test(s);
  const plain = s.normalize('NFD').replace(DIACRITIC, '') !== s.normalize('NFC') && !tr; // Türkçe olmayan aksanlı yazı: harf harf
  const low = [...s].map((ch) => (ch === 'İ' ? 'i' : ch === 'I' && tr ? 'ı' : ch.toLowerCase()));
  const base = (ch) => (VOWEL[ch] || CONSONANT[ch] ? ch : ch.normalize('NFD').replace(DIACRITIC, '') || ch);
  for (let i = 0; i < low.length; i++) {
    const ch = low[i];
    if (ch === ' ') { out.push({ v: 'REST', w: 0.6 }); continue; }
    if (PUNCT.includes(ch)) { out.push({ v: 'PAUSE', w: ch === ',' ? 1.2 : 1.6 }); continue; }
    if (!isLetter(ch)) { out.push({ v: 'REST', w: 1 }); continue; } // tire, kesme: ağız olduğu yerde kalır
    const b = base(ch);
    if (tr || plain) {
      if (ch === 'ğ') { out.push({ v: out.at(-1)?.v ?? 'REST', w: 1 }); continue; } // yumuşak g: önceki ünlü uzar
      out.push({ v: VOWEL[b] ?? CONSONANT[b] ?? (b === 'c' && tr ? 'SH' : b >= 'a' && b <= 'z' ? 'CONS' : fallback(ch)), w: 1 });
      continue;
    }
    const two = b + (low[i + 1] ? base(low[i + 1]) : ''), prev = out.at(-1);
    if (DIGRAPH[two]) { out.push({ v: DIGRAPH[two][0], w: 1 }, { v: DIGRAPH[two][1], w: 1 }); i++; continue; }
    // Sondaki sessiz "e" ("make", "home"): önceki ünsüzün biçimi sürer.
    const endsWord = !low[i + 1] || !isLetter(low[i + 1]) || low[i + 1] === "'";
    if (b === 'e' && endsWord && prev && prev.v !== 'REST' && prev.v !== 'PAUSE' && !isVowelShape(prev.v) && wordHasVowel(low, i)) { out.push({ v: prev.v, w: 1 }); continue; }
    out.push({ v: VOWEL[b] ?? CONSONANT[b] ?? (b >= 'a' && b <= 'z' ? 'CONS' : fallback(ch)), w: 1 });
  }
  return out;
}
const isVowelShape = (v) => v === 'AH' || v === 'EH' || v === 'EE' || v === 'IH' || v === 'OH' || v === 'OO' || v === 'UE';
const wordHasVowel = (low, i) => { for (let j = i - 1; j >= 0 && isLetter(low[j]); j--) if ('aeiouy'.includes(low[j])) return true; return false; };
const FALLBACK = ['AH', 'CONS', 'EH', 'MBP', 'OH', 'CONS', 'EE'];
const fallback = (ch) => FALLBACK[ch.codePointAt(0) % FALLBACK.length]; // Latin dışı yazı: koddan kararlı bir dizi

/** Dudak izi: parçaların merkezleri (süre payı biriminde) önceden toplanır. */
export function visemeTrack(text) {
  const segs = visemes(text), at = new Float64Array(segs.length);
  let x = 0;
  segs.forEach((s, i) => { at[i] = x + s.w / 2; x += s.w; });
  return { segs, at, total: x };
}

/**
 * İzin x noktasındaki (0 … track.total) ağız biçimi: komşu seslerin baskınlık ağırlıklı ortalaması (eş-eklemleme).
 * Her ses kendi merkezinde en güçlüdür, iki yana üstel söner; kapanışlar dar ve güçlü, ünlüler geniştir.
 * Döner: [o, w, t, g]. Saf.
 */
export function mouthShape(track, x, out = [0, 0, 0, 0]) {
  const { segs, at } = track;
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (at[m] < x) lo = m + 1; else hi = m; }
  let sw = 0.0001, o = 0, w = 0, t = 0, g = 0;
  for (let i = Math.max(0, lo - 3); i <= Math.min(segs.length - 1, lo + 2); i++) {
    const V = VISEMES[segs[i].v], d = Math.abs(x - at[i]);
    const k = V[4] * Math.exp(-d * (V[4] > 2 ? 2.6 : 1.5)); // kapanışlar keskin, ünlüler yayvan
    sw += k; o += V[0] * k; w += V[1] * k; t += V[2] * k; g += V[3] * k;
  }
  // İzin dışı (replikten önce ve sonra): dinlenme.
  const edge = sstep(-0.9, 0.2, x) * (1 - sstep(track.total - 0.2, track.total + 0.9, x));
  out[0] = (o / sw) * edge; out[1] = (w / sw) * edge; out[2] = (t / sw) * edge; out[3] = (g / sw) * edge;
  return out;
}

// ───────────────────────── Yürüyüş ─────────────────────────
// Yürüyüş tarzları. A: bacağın salınım açısı (radyan), duty: ayağın yerde kaldığı pay (0,5'in altı: iki ayak da havada kalır),
// lift: havadaki ayağın yüksekliği, bounce: gövdenin inip çıkması, hop: havada kalma yüksekliği, arm: kol salınımı,
// lean: öne eğilme, sway: yana salınma, roll: topuk-parmak yuvarlanması, head: başın duruşu (+ öne düşük), crouch: çökme.
export const GAITS = {
  walk: { A: 0.85, duty: 0.5, lift: 0.1, bounce: 0.55, hop: 0, arm: 0.62, lean: 0.07, sway: 0.035, roll: 1, head: 0, crouch: 0, armOut: 0 },
  bouncy: { A: 0.9, duty: 0.46, lift: 0.15, bounce: 1.0, hop: 0.03, arm: 0.9, lean: 0.04, sway: 0.045, roll: 1, head: -0.06, crouch: 0, armOut: 0.1 },
  skip: { A: 0.8, duty: 0.34, lift: 0.22, bounce: 1.1, hop: 0.16, arm: 1.05, lean: 0.03, sway: 0.05, roll: 0.6, head: -0.08, crouch: 0, armOut: 0.2 },
  shuffle: { A: 0.42, duty: 0.62, lift: 0.02, bounce: 0.22, hop: 0, arm: 0.12, lean: 0.2, sway: 0.05, roll: 0.15, head: 0.3, crouch: 0.03, armOut: -0.06 },
  tired: { A: 0.5, duty: 0.64, lift: 0.03, bounce: 0.3, hop: 0, arm: 0.22, lean: 0.16, sway: 0.08, roll: 0.3, head: 0.2, crouch: 0.04, armOut: -0.04 },
  sneak: { A: 0.72, duty: 0.56, lift: 0.2, bounce: 0.35, hop: 0, arm: 0.1, lean: 0.24, sway: 0.03, roll: -1, head: -0.12, crouch: 0.07, armOut: 0, paws: 1 },
  march: { A: 0.8, duty: 0.5, lift: 0.26, bounce: 0.4, hop: 0, arm: 1.2, lean: 0, sway: 0.02, roll: 0.5, head: -0.05, crouch: 0, armOut: 0 },
  stomp: { A: 0.7, duty: 0.54, lift: 0.17, bounce: 0.75, hop: 0, arm: 0.5, lean: 0.14, sway: 0.05, roll: 0.2, head: 0.14, crouch: 0.02, armOut: 0.22 },
  run: { A: 1.0, duty: 0.34, lift: 0.2, bounce: 0.8, hop: 0.09, arm: 1.25, lean: 0.24, sway: 0.03, roll: 0.5, head: -0.04, crouch: 0.02, armOut: 0.12 },
};
export const GAIT_NAMES = Object.keys(GAITS).filter((g) => g !== 'walk' && g !== 'run');
/** Ruh halinden yürüyüş tarzı: üzgün ayak sürür, mutlu yaylanır, kızgın basarak yürür. */
export const moodGait = (mood, run) => (run ? 'run' : mood === 'sad' ? 'shuffle' : mood === 'happy' ? 'bouncy' : mood === 'angry' ? 'stomp' : mood === 'scared' ? 'sneak' : mood === 'sleepy' ? 'tired' : mood === 'shy' ? 'shuffle' : mood === 'proud' ? 'march' : 'walk');

const FOOT = { sole: 0.17, toe: 0.27, heel: 0.13 }; // ayak bileğinden tabana, parmak ucuna ve topuğa (karakter birimi)
const A_MAX = 0.84; // sin(en büyük salınım açısı)

/**
 * Bir yürüyüşün adımı: mesafe tam sayıda adıma bölünür (her adım π faz), böylece oyuncu ayakları yan yanayken başlar ve öyle durur.
 * { A, duty }: tarzın salınım açısı ve yerde kalma payı. leg: { len: kalçadan ayak bileğine, hip: kalçanın adımla öne arkaya
 * kayması, quad } (karakter birimi), scale: oyuncunun boyu.
 * steps: adım sayısı baştan belliyse (yol dolaştığında ses ve faz aynı kalsın) adımın boyu ona uyar.
 * Döner: { turns: toplam faz (radyan), F: ayağın yarım adımı (karakter birimi), duty, steps }.
 * Faz mesafeyle orantılıdır: yerdeki ayak gövdeyle aynı hızda geriye gider, yani dünyada yerinde durur.
 */
export function planStride(dist, { A, duty }, leg, scale = 1, steps = null) {
  const reach = leg.len * Math.min(A_MAX, Math.sin(A)) + (leg.hip ?? 0), per = leg.quad ? 2 : 1; // dört ayaklılar tam döngüyle (2π) başlar ve biter
  if (!leg.quad) duty = clamp(duty - Math.max(0, 0.47 - leg.len) * 0.42, 0.3, 0.7); // kısa bacak: adımlar arasında biraz havada kalır
  const step0 = (reach / duty) * scale * per, n = steps ? Math.max(1, steps / per) : Math.max(1, Math.round(dist / step0)), step = dist / n / per;
  let F = (step * duty) / scale;
  const Fmax = leg.len * A_MAX + (leg.hip ?? 0);
  if (F > Fmax) { duty = Math.max(0.22, (Fmax * scale) / step); F = Math.min(Fmax, (step * duty) / scale); } // adım bacağa sığmıyorsa havada kalma uzar
  return { turns: n * per * Math.PI, F, duty, steps: n * per };
}

// Havadaki ayağın öne gidişi: uçlarda yerdeki hızla (geriye) başlar ve biter; ayak yere sert çarpmaz, yerden koparken sıçramaz.
const swingPath = (s, F, m) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * -F + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * F + (s3 - s2) * m; };

/**
 * Tek bacağın duruşu. c: bacağın döngüdeki yeri [0, 1) (0: topuk yere değer), W: { F, duty, lift, roll, hip, len, hop }.
 * Döner: { d: ayağın gövdeye göre öne uzaklığı, h: tabanın yerden yüksekliği, rho: ayağın eğimi (+ topuk kalkık),
 *          th: bacak açısı (+ öne), py: kalça ekseninin yüksekliği (bilek + bacak), hz: kalçanın öne kayması, stance }.
 * Yerdeyken d fazla doğrusaldır: faz mesafeyle orantılı olduğundan ayak dünyada kıpırdamaz.
 */
export function legPose(c, W, out = {}) {
  const b = W.duty, F = W.F, roll = W.roll ?? 1;
  let d, h, rho;
  if (c < b) {
    const s = c / b;
    d = F * (1 - 2 * s); h = 0;
    rho = roll >= 0 ? roll * (-0.3 * (1 - sstep(0, 0.24, s)) + 0.5 * sstep(0.7, 1, s)) : -roll * 0.42 * (0.55 + 0.45 * sstep(0.5, 1, s)); // eksi: parmak ucunda (sinsi)
  } else {
    const s = (c - b) / (1 - b), m = (-2 * F / b) * (1 - b);
    d = swingPath(s, F, m);
    h = W.lift * Math.pow(Math.sin(Math.PI * s), 1.4) * (1 + 0.5 * (0.5 - s));
    rho = roll >= 0 ? roll * (0.5 + (-0.3 - 0.5) * sstep(0.12, 0.9, s)) + 0.3 * Math.sin(Math.PI * s) * Math.min(1, W.lift * 6) : -roll * 0.42 * (1 - 0.45 * sstep(0.6, 1, s) + 0.5 * Math.sin(Math.PI * s));
  }
  const hz = F > 1e-6 ? (W.hip ?? 0) * (d / F) : 0;
  const sn = clamp((d - hz) / W.len, -0.95, 0.95), th = Math.asin(sn);
  const ankle = h + FOOT.sole * Math.cos(rho) + (rho > 0 ? FOOT.toe : FOOT.heel) * Math.sin(Math.abs(rho));
  out.d = d; out.h = h; out.rho = rho; out.th = th; out.hz = hz; out.py = ankle + W.len * Math.cos(th); out.stance = c < b;
  return out;
}

/**
 * İki ayaklı yürüyüş: faz 0'da sol ayak basış ortasında (gövdenin altında), sağ ayak havada ve gövdenin altındadır
 * (ayakta duruşla aynı yer). Döner: { L, R: legPose, dy: gövdenin yüksekliği (≤ 0: çöker), sigma: adımın neresi (0: ayak yere değdi),
 * air: havada kalma (0–1 yay) }. Saf.
 */
export function bipedGait(phase, W, out = { L: {}, R: {} }) {
  const b = W.duty, cyc = phase / (2 * Math.PI);
  legPose(frac(cyc + b / 2), W, out.L);
  legPose(frac(cyc + b / 2 + 0.5), W, out.R);
  const sigma = frac(phase / Math.PI + b), fly = b < 0.5 ? clamp((sigma - 2 * b) / (1 - 2 * b)) : 0;
  const air = fly > 0 && fly < 1 ? Math.sin(Math.PI * fly) : 0;
  const snA = clamp((W.F - (W.hip ?? 0)) / W.len, 0, 0.95), drop = W.len * (1 - Math.sqrt(1 - snA * snA));
  // Gövde: ayak değdikten hemen sonra en altta ("çökme"), geçiş pozundan sonra en üstte. Havada kalan tarzlarda sıçrama eklenir.
  out.dy = -drop * 0.8 + (W.bounce ?? 0.5) * drop * 0.6 * Math.sin(2 * Math.PI * (sigma - 0.37)) - (W.crouch ?? 0) + (W.hop ?? 0) * air;
  out.sigma = sigma; out.air = air; out.drop = drop;
  if (air) { out.L.h += (W.hop ?? 0) * air; out.L.py += (W.hop ?? 0) * air; out.R.h += (W.hop ?? 0) * air; out.R.py += (W.hop ?? 0) * air; }
  return out;
}

// Dört ayaklı yürüyüşler: bacakların döngüdeki sırası [sol arka, sol ön, sağ arka, sağ ön] ve yerde kalma payı.
//   walk: yanal sıralı yürüyüş (sol arka → sol ön → sağ arka → sağ ön), hep en az iki ayak yerde.
//   trot: tırıs, çapraz çiftler birlikte.  gallop: dörtnal, önce arka çift sonra ön çift, ardından dört ayak havada.
export const QUAD_GAITS = {
  walk: { at: [0, 0.25, 0.5, 0.75], duty: 0.64, A: 0.42, lift: 0.07, bob: 0.02, pitch: 0.015 },
  trot: { at: [0, 0.5, 0.5, 0], duty: 0.5, A: 0.56, lift: 0.1, bob: 0.05, pitch: 0.02 },
  gallop: { at: [0, 0.5, 0.1, 0.6], duty: 0.32, A: 0.8, lift: 0.16, bob: 0.13, pitch: 0.15 },
};
/** Hıza göre dört ayaklı yürüyüşü: v dünya birimi/sn, H bacak boyu (dünya birimi). Yavaş: yürüyüş, orta: tırıs, hızlı: dörtnal. */
export const quadGaitFor = (v, H, run) => { const r = v / Math.max(0.05, H); return run || r > 6.2 ? 'gallop' : r > 2.9 ? 'trot' : 'walk'; };

/** Dört ayaklının bir bacağı: i = 0 sol arka, 1 sol ön, 2 sağ arka, 3 sağ ön. Döner: { d, h, stance }. Saf. */
export function quadLeg(phase, i, Q, F, out = {}) {
  const c = frac(phase / (2 * Math.PI) + Q.at[i] + Q.duty / 2), b = Q.duty;
  if (c < b) { out.d = F * (1 - 2 * c / b); out.h = 0; out.stance = true; }
  else { const s = (c - b) / (1 - b); out.d = swingPath(s, F, (-2 * F / b) * (1 - b)); out.h = Q.lift * Math.pow(Math.sin(Math.PI * s), 1.3); out.stance = false; }
  return out;
}

// ───────────────────────── Yol alma ─────────────────────────
/**
 * Yavaş başla, yavaş dur: u ∈ [0,1] zamanına karşı yolun oranı. r: hızlanma ve yavaşlama payı (0–0,5), hold: baştaki hazırlık
 * payı (koşudan önce oyuncu geri çekilir; o sırada yol alınmaz). Hız sürekli, ivme parça parça sabittir. Saf.
 */
export function travel(u, r = 0.2, hold = 0) {
  if (u <= hold) return 0;
  const v = (u - hold) / (1 - hold), q = clamp(r / (1 - hold), 0.02, 0.5), vm = 1 / (1 - q);
  if (v < q) return (vm * v * v) / (2 * q);
  if (v > 1 - q) return 1 - (vm * (1 - v) * (1 - v)) / (2 * q);
  return vm * (v - q / 2);
}
/** travel()'ın tersi: yolun e oranına hangi u anında varılır (adım seslerini ayak basışlarına oturtmak için). */
export function travelInv(e, r = 0.2, hold = 0) {
  let lo = hold, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (travel(m, r, hold) < e) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// ───────────────────────── Ezilme ve uzama ─────────────────────────
/** Hacmi koruyan ezilme: boy s ise en ve derinlik 1/√s olur (s·(1/√s)² = 1). Döner: [x, y, z]. */
export const squashScale = (s) => { const k = 1 / Math.sqrt(Math.max(0.05, s)); return [k, s, k]; };
/** Yere inişten sonraki yaylanma: ezilir, biraz fazla uzar, yerine oturur. tau: inişten beri geçen süre (sn). 0'da 0'dır. */
export const settle = (tau, amp = 1, w = 17, z = 6.5) => (tau <= 0 ? 0 : amp * Math.exp(-z * tau) * Math.sin(w * tau));

// ───────────────────────── Yay tepkisi (kulak, kuyruk, anten, şapka, atkı, tutulan eşya) ─────────────────────────
/**
 * Sönümlü yayın dürtü tepkisi, örneklenmiş: h[k] = e^(−ζωkΔ)·sin(ω_d kΔ)/ω_d·Δ. Ucu yaya bağlı bir parçanın tabanı x(t) yolunu
 * izlerse parçanın gecikmesi r(t) = −∫ h(τ)·x″(t−τ) dτ olur. Benzetim yoktur: geçmiş, saf poz fonksiyonu geriye doğru
 * örneklenerek yeniden kurulur ve bu çekirdekle katlanır.
 */
export function springKernel(omega, zeta, dt, n) {
  const h = new Float64Array(n), wd = omega * Math.sqrt(1 - zeta * zeta);
  for (let k = 0; k < n; k++) h[k] = (Math.exp(-zeta * omega * k * dt) * Math.sin(wd * k * dt) / wd) * dt;
  return h;
}
/**
 * Yay gecikmesi: xs[j] = x(t − (j − 1)·dt), yani xs[0] bir adım sonrası, xs[1] şimdi, xs[2] bir adım öncesi…
 * İkinci fark ivmeyi verir. Sabit duran ya da sabit hızla giden taban gecikme üretmez. Saf.
 */
export function springLag(xs, h, dt) {
  let r = 0;
  const n = Math.min(h.length, xs.length - 2), k2 = 1 / (dt * dt);
  for (let k = 0; k < n; k++) r -= h[k] * (xs[k] - 2 * xs[k + 1] + xs[k + 2]) * k2;
  return r;
}

// ───────────────────────── Göz: sıçramalar ve kırpma ─────────────────────────
const SACCADE = 0.85; // ortalama sıçrama aralığı (sn)
/**
 * Göz sıçramaları: bakış kısa aralıklarla küçük noktalara atlar (iki karede), arada sabit durur. k. aralığın hedefi ve başlama anı
 * tohumdan gelir. Arada bir daha uzağa kaçamak bir bakış atılır (big). Döner: [x, y, big]. Saf.
 */
export function saccade(seed, t, out = [0, 0, 0]) {
  const q = t / SACCADE + seed * 3.7, k = Math.floor(q), at = (j) => j + 0.15 + 0.7 * hash2(seed, j * 1.31 + 5);
  const j = q >= at(k) ? k : k - 1, t0 = (at(j) - seed * 3.7) * SACCADE; // geçerli sıçrama ve başladığı an
  const tgt = (i, o) => { const big = hash2(seed + 9, i * 2.17) > 0.84 ? 1 : 0, a = big ? 0.34 : 0.1; o[0] = (hash2(seed, i * 0.93 + 1) * 2 - 1) * a; o[1] = (hash2(seed, i * 1.77 + 2) * 2 - 1) * a * 0.45; o[2] = big; return o; };
  const A = tgt(j - 1, [0, 0, 0]), B = tgt(j, [0, 0, 0]), e = sstep(0, 0.055, t - t0);
  out[0] = A[0] + (B[0] - A[0]) * e; out[1] = A[1] + (B[1] - A[1]) * e; out[2] = B[2] ? e : A[2] ? 1 - e : 0;
  return out;
}
/** [t0, t1] aralığındaki büyük göz sıçramalarının anları (göz kırpma bunlara eşlik eder). */
export function glances(seed, t0, t1) {
  const out = [];
  for (let j = Math.floor(t0 / SACCADE + seed * 3.7) - 1; ; j++) {
    const t = (j + 0.15 + 0.7 * hash2(seed, j * 1.31 + 5) - seed * 3.7) * SACCADE;
    if (t > t1) break;
    if (t >= t0 && hash2(seed + 9, j * 2.17) > 0.84) out.push(t);
  }
  return out;
}

/**
 * Göz kırpma planı. cues: kırpmayı çağıran anlar (bakış değişimi, cümle sonu, ruh hali değişimi). Birbirine çok yakın olanlar
 * elenir; uzun boşluklar tohumlu aralıklarla doldurulur; arada bir çift kırpılır. Döner: sıralı anlar. Saf.
 */
export function planBlinks(cues, seed, t0, t1) {
  const sorted = [...cues].filter((t) => t >= t0 && t <= t1).sort((a, b) => a - b), kept = [];
  for (const t of sorted) if (!kept.length || t - kept.at(-1) > 0.55) kept.push(t);
  const out = [];
  let last = t0 - 1.5 * hash2(seed, 0.5), i = 0, n = 0;
  const gap = () => 2.1 + 2.6 * hash2(seed, 17 + n++ * 0.71);
  for (;;) {
    const next = kept[i] ?? Infinity, fill = last + gap();
    if (fill < next - 0.9) { if (fill > t1) break; if (fill >= t0) out.push(fill); if (hash2(seed, n * 3.3) > 0.86) out.push(fill + 0.27); last = fill; continue; }
    if (next === Infinity) break;
    out.push(next); last = next; i++;
  }
  return out;
}
/** Kırpma eğrisi: hızlı kapanır (0,06 sn), yavaş açılır (0,13 sn). d: kırpma anından beri geçen süre. */
export const blinkCurve = (d) => (d < 0 || d > 0.2 ? 0 : d < 0.06 ? sstep(0, 0.06, d) : 1 - sstep(0.07, 0.2, d));
/** Sıralı anlar içinde t'ye en yakın kırpmanın değeri (0–1). */
export function blinkAt(times, t) {
  let lo = 0, hi = times.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m + 1; else hi = m; }
  return lo ? blinkCurve(t - times[lo - 1]) : 0;
}

// ───────────────────────── Oyunculuk: replikten jest ─────────────────────────
const WORDS = {
  no: ['no', 'not', 'never', 'nope', "don't", "can't", "won't", "isn't", "didn't", 'nothing', 'hayır', 'değil', 'yok', 'asla', 'olmaz', 'nein', 'non'],
  yes: ['yes', 'yeah', 'yep', 'yay', 'sure', 'okay', 'ok', 'right', 'really', 'evet', 'tamam', 'tabii', 'elbette', 'oui', 'ja', 'sí', 'si'],
  you: ['you', 'your', 'yours', 'there', 'that', 'look', 'this', 'sen', 'siz', 'senin', 'sizin', 'bak', 'şu', 'işte', 'orada'],
  me: ['i', "i'm", "i'll", "i've", 'me', 'my', 'mine', 'myself', 'ben', 'benim', 'bana', 'beni'],
  big: ['big', 'huge', 'giant', 'all', 'everything', 'everyone', 'everybody', 'whole', 'world', 'so', 'very', 'wow', 'büyük', 'kocaman', 'hepsi', 'herkes', 'çok', 'dev'],
  hi: ['hi', 'hello', 'hey', 'bye', 'goodbye', 'welcome', 'merhaba', 'selam', 'hoşçakal', 'günaydın', 'hola', 'bonjour', 'hallo'],
  hmm: ['hmm', 'hm', 'um', 'uh', 'maybe', 'perhaps', 'wonder', 'think', 'acaba', 'belki', 'sanırım', 'galiba'],
};
const WORD_KIND = Object.fromEntries(Object.entries(WORDS).flatMap(([k, l]) => l.map((w) => [w, k])));

/**
 * Replikten oyunculuk ipuçları. Kelimeler, dudak iziyle aynı zaman ölçeğinde (süre payı) yerleştirilir.
 * Döner: [{ type: 'beat' | 'ask' | 'bang' | 'no' | 'yes' | 'you' | 'me' | 'big' | 'hi' | 'hmm' | 'stop', x: iz üzerindeki yer (0–1), len: kelimenin payı }]
 * 'stop': cümle içi durak (virgül, nokta) — göz kırpma ve dinleyenin baş sallaması buraya oturur. Saf.
 */
export function lineCues(text) {
  const s = String(text), tr = TURKISH.test(s), cues = [];
  let x = 0, word = '', w0 = 0, nWord = 0;
  const total = [...s].reduce((a, ch) => a + (ch === ' ' ? 0.6 : PUNCT.includes(ch) ? (ch === ',' ? 1.2 : 1.6) : 1), 0) || 1;
  const flush = (end) => {
    if (!word) return;
    const key = (tr ? word.replace(/I/g, 'ı').replace(/İ/g, 'i') : word).toLowerCase(), kind = WORD_KIND[key];
    if (kind) cues.push({ type: kind, x: w0 / total, len: (end - w0) / total });
    else if (word.length >= 4 || nWord === 0) cues.push({ type: 'beat', x: w0 / total, len: (end - w0) / total }); // vurgu: ilk kelime ve uzun kelimeler
    nWord++; word = '';
  };
  for (const ch of s) {
    if (ch === ' ') { flush(x); x += 0.6; continue; }
    if (PUNCT.includes(ch)) {
      flush(x);
      cues.push({ type: ch === '?' ? 'ask' : ch === '!' ? 'bang' : 'stop', x: x / total, len: 0 });
      x += ch === ',' ? 1.2 : 1.6; continue;
    }
    if (!word) w0 = x;
    word += ch; x += 1;
  }
  flush(x);
  return cues;
}
