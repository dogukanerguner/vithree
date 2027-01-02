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
  march: { short: 0.74, A: 0.8, duty: 0.5, lift: 0.26, bounce: 0.4, hop: 0, arm: 1.2, lean: 0, sway: 0.02, roll: 0.5, head: -0.05, crouch: 0, armOut: 0 },
  stomp: { A: 0.7, duty: 0.54, lift: 0.17, bounce: 0.75, hop: 0, arm: 0.5, lean: 0.14, sway: 0.05, roll: 0.2, head: 0.14, crouch: 0.02, armOut: 0.22 },
  run: { A: 1.0, duty: 0.34, lift: 0.2, bounce: 0.8, hop: 0.09, arm: 1.25, lean: 0.24, sway: 0.03, roll: 0.5, head: -0.04, crouch: 0.02, armOut: 0.12 },
};
export const GAIT_NAMES = Object.keys(GAITS).filter((g) => g !== 'walk' && g !== 'run');
/** Ruh halinden yürüyüş tarzı: üzgün ayak sürür, mutlu yaylanır, kızgın basarak yürür. */
export const moodGait = (mood, run) => (run ? 'run' : mood === 'sad' ? 'shuffle' : mood === 'happy' ? 'bouncy' : mood === 'angry' ? 'stomp' : mood === 'scared' ? 'sneak' : mood === 'sleepy' ? 'tired' : mood === 'shy' ? 'shuffle' : mood === 'proud' ? 'march' : 'walk');

const lerpN = (a, b, k) => a + (b - a) * k;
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
export function planStride(dist, { A, duty, hop, short }, leg, scale = 1, steps = null) {
  const fly = leg.fly && (duty < 0.4 || hop) ? leg.fly : 1, /* insan koşarken ve sekerek yürürken bacağını yürüyüşteki kadar açmaz: adım kısalır, sıklaşır */ reach = (leg.len * Math.min(A_MAX, Math.sin(A)) * fly * (leg.ground ? short ?? 1 : 1) /* insanın uygun adımı kısadır: diz kalça hizasına kalkar, basan bacak düz kalır (yürüyüş boyunda adımla kalça 8 cm inip çıkıyor, basan diz 46° bükülüyordu) */ + (leg.hip ?? 0)) * (leg.toon ?? 1), per = leg.quad ? 2 : 1; // dört ayaklılar tam döngüyle (2π) başlar ve biter
  // leg.ground (insan): yürürken iki ayağın birlikte yerde kaldığı pay eklenir (her yanda ~%10); sıçrayan tarzlarda (hop) eklenmez.
  if (!leg.quad) duty = leg.ground && !hop ? clamp(duty + leg.ground * clamp((duty - 0.4) / 0.08), 0.3, 0.7) : clamp(duty - Math.max(0, 0.47 - leg.len) * 0.42, 0.3, 0.7); // kısa bacak: adımlar arasında biraz havada kalır
  const step0 = (reach / duty) * scale * per;
  // İnsan koşusu: adım boyu mesafeye göre esnemez (tempo sabit kalır); artan ya da eksilen pay ilk ve son bir buçuk adımda erir (kısa adımlarla hızlanır, kısa adımlarla durur).
  if (leg.fly && !leg.quad && !steps && duty < 0.4 && dist / step0 >= 3.85) { const x = dist / step0, k = Math.ceil(x - 0.15); return { turns: k * Math.PI, F: (step0 * duty) / scale, duty, steps: k, edge: (x - (k - 3)) / 3 }; }
  const n = steps ? Math.max(1, steps / per) : Math.max(1, leg.ground ? (dist / step0 <= 0.75 ? 1 : Math.max(2, Math.ceil(dist / step0 - 0.15))) /* insan adımını en çok %15 uzatır; duruştan atılıp duruşla biten tek adım da olağan adımın dörtte üçünü geçmez (yakındaki hedefe tam boy tek adımda kalça 10 cm çöküp bir karede 7 cm fırlıyordu): iki kısa adım atar */ : Math.round(dist / step0)), step = dist / n / per;
  let F = (step * duty) / scale;
  const Fmax = (leg.maxF != null ? leg.maxF * (n > 1 && fly === 1 ? leg.long ?? 1 : 1) /* art arda adımlarda bacak daha çok açılır; tek adımda (yakındaki hedef) açılmaz: kalça çöküp fırlamasın */ * A_MAX * (fly < 1 ? leg.fly0 ?? fly : 1) : leg.len * A_MAX * fly) + (leg.hip ?? 0); // maxF (insan): tek adımın en çoğu bacağın gerçek açılabildiği kadardır; olağan adım boyu (len) ondan bağımsız uzar
  if (F > Fmax) { duty = Math.max(leg.quad ? 0.06 : 0.22 /* dört ayaklı çok hızlıysa uzun sıçrar: ayak yerde bir an kalır */, (Fmax * scale) / step); F = Math.min(Fmax, (step * duty) / scale); } // adım bacağa sığmıyorsa havada kalma uzar
  return { turns: n * per * Math.PI, F, duty, steps: n * per, over: Math.max(1, (step * duty) / scale / F) }; // over: gerçek adımın, F ve duty'den çıkan adıma oranı (çok hızlı yolda 1'den büyük); sekme gerçek adımı ister (skipGait → S)
}

// Uç adımları kısalan koşu (m.edge: uç adımın orta adıma oranı). Adım boyu yalnız iki ayağın da havada olduğu anda değişir: yerdeki ayak kaymaz.
const edgeI = (x, a, w) => { const q = clamp((x - a) / w); return w * (q * q * q - (q * q * q * q) / 2) + Math.max(0, x - a - w); };
const edgeW = (m) => (1 - 2 * m.duty) * Math.PI;
/** Fazdaki adım boyu çarpanı (F ile çarpılır). */
export function strideScale(ph, m) { if (m.edge == null) return 1; const w = edgeW(m), a1 = 1.5 * Math.PI - w / 2, a2 = (m.steps - 1.5) * Math.PI - w / 2; return m.edge + (1 - m.edge) * (sstep(0, 1, (ph - a1) / w) - sstep(0, 1, (ph - a2) / w)); }
/** Faza kadar alınan yolun oranı (0–1). */
export function strideDist(ph, m) { if (m.edge == null) return ph / m.turns; const w = edgeW(m), a1 = 1.5 * Math.PI - w / 2, a2 = (m.steps - 1.5) * Math.PI - w / 2; return (m.edge * ph + (1 - m.edge) * (edgeI(ph, a1, w) - edgeI(ph, a2, w))) / (Math.PI * (m.steps - 3 + 3 * m.edge)); }
/** Yolun e oranındaki faz (strideDist'in tersi). */
export function stridePhase(e, m) { if (m.edge == null) return m.turns * e; let lo = 0, hi = m.turns; for (let i = 0; i < 26; i++) { const c = (lo + hi) / 2; if (strideDist(c, m) < e) lo = c; else hi = c; } return (lo + hi) / 2; }

// Havadaki ayağın öne gidişi: uçlarda yerdeki hızla (geriye) başlar ve biter; ayak yere sert çarpmaz, yerden koparken sıçramaz.
const SW_A = 1.0, SW_B = 2.0, SW_N = Math.pow(SW_A / (SW_A + SW_B), SW_A) * Math.pow(SW_B / (SW_A + SW_B), SW_B); // salınımda ayağın yükseklik eğrisi: tepe s = A/(A+B)
const heelUp = (q) => q * q * (2.5 - 1.5 * q); // topuğun kalkışı: yumuşak başlar, parmak kalkarken yavaşlamaz (yumuşak basamakla son karede duruyor, bir önceki karede sıçrıyordu)
const swingPath = (s, F, m) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * -F + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * F + (s3 - s2) * m; };

/**
 * Tek bacağın duruşu. c: bacağın döngüdeki yeri [0, 1) (0: topuk yere değer), W: { F, duty, lift, roll, hip, len, hop }.
 * Döner: { d: ayağın gövdeye göre öne uzaklığı, h: tabanın yerden yüksekliği, rho: ayağın eğimi (+ topuk kalkık),
 *          th: bacak açısı (+ öne), py: kalça ekseninin yüksekliği (bilek + bacak), hz: kalçanın öne kayması, stance }.
 * Yerdeyken d fazla doğrusaldır: faz mesafeyle orantılı olduğundan ayak dünyada kıpırdamaz.
 */
export function legPose(c, W, out = {}) {
  const b = W.duty, F = W.F, roll = W.roll ?? 1, T = W.toe ?? 0.5, h0 = W.heelOff ?? 0.7; // T: ayak yerden koparken topuğun kalkışı (radyan), h0: topuğun kalkmaya başladığı yer (basışın payı), flat: tabanın topuktan sonra yere indiği süre (basışın payı)
  let d, h, rho;
  if (c < b) {
    const s = c / b;
    d = F * (1 - 2 * s); h = 0;
    rho = roll >= 0 ? roll * (-0.3 * (1 - sstep(0, W.flat ?? 0.24, s)) + T * heelUp(clamp((s - h0) / (1 - h0)))) : -roll * 0.42 * (0.55 + 0.45 * sstep(0.5, 1, s)); // eksi: parmak ucunda (sinsi)
  } else {
    const s = (c - b) / (1 - b), m = (-2 * F / b) * (1 - b);
    d = swingPath(s, F, m);
    h = W.lift * Math.pow(Math.sin(Math.PI * s), 1.4) * (1 + (W.skew ?? 0.5) * (0.5 - s)); /* skew: ayağın en yüksek anı salınımın başına kayar (insan: diz salınımın ilk üçte birinde en bükük) */
    if (W.early > 0) h += W.early * (W.lift * 1.12 * Math.pow(s, SW_A) * Math.pow(1 - s, SW_B) / SW_N - h); /* insanın tam adımı: topuk kalkıştan hemen sonra arkada yükselir (diz döngünün ~%73'ünde en bükük), ayak gövdenin altından alçak geçer ve uzanarak iner. Kısa, yer düzelten adımda eski eğri kalır (diz çökerken sıçrıyordu) */
    rho = roll >= 0 ? roll * (T + (-0.3 - T) * sstep(0.12, 0.9, s)) + 0.3 * Math.sin(Math.PI * s) * Math.min(1, W.lift * 6) : -roll * 0.42 * (1 - 0.45 * sstep(0.6, 1, s) + 0.5 * Math.sin(Math.PI * s));
  }
  if (W.pivot) { const a = Math.abs(rho), q = (rho > 0 ? FOOT.toe : FOOT.heel) * (1 - Math.cos(a)) + FOOT.sole * Math.sin(a); d += rho > 0 ? q : -q; } // ayak bileğinden döner: değen uç (parmak, topuk) yerinde kalsın diye bilek kayar
  const hz = F > 1e-6 ? (W.hip ?? 0) * clamp(d / F, -1, 1) : 0;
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

/**
 * Sekme: adım ile aynı ayak üstünde sıçrama (sol-sol, sağ-sağ). Yarım döngüde (π) basan ayak iki kez yere değer: adım atar (0 – HOP_A), iter, havalanır, yine aynı ayağa iner
 * (HOP_B – 1); öteki diz sıçrarken yukarı çekilir. Faz 0'da sol ayak ilk basışının ortasındadır ve gövdenin altındadır (ayakta duruşla aynı yer).
 * S: yarım döngüde alınan yol, len: bacağın boyu, hop: sıçramanın yüksekliği, dip: basarken dizlerin emdiği iniş, ext: koparken duruştan ne kadar yukarıda olduğu (bacak kalçadan ayak ucuna düzdür), span: yürüyüşün [ilk, son] fazı, soft: hızlı sekmenin payı (0–1): kalça daha alçaktan iner, öne basan diz kilitli değmez. Uzunluklar karakter birimi.
 * Döner: { L, R: { d, h, rho, stance }, dy: kalçanın duruştakine göre yüksekliği, air: havada kalma (0–1) }. Saf.
 */
export const HOP_A = 0.33, HOP_B = 0.70;
const knots = (P, x) => { let i = 0; while (i < P.length - 2 && x > P[i + 1][0]) i++; const a = P[i], b = P[i + 1], w = b[0] - a[0], u = (x - a[0]) / w, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * a[2] * w + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * b[2] * w; }; // düğüm: [yer, değer, eğim]
export function skipGait(phase, { S, len, hop, dip, ext = 0, span = null, soft = 0, brief = false }, out = { L: {}, R: {} }) {
  const rch = Math.min(1, (0.72 * len) / (HOP_A * S)) /* bacağın yerde süpürebildiği yol sınırlıdır: daha uzun adımda yere değme kısalır, havada kalma uzar */, A = HOP_A * rch, B = 1 - (1 - HOP_B) * rch, v = phase / Math.PI + A / 2, n = Math.floor(v), u = v - n, x2 = (B + 1 - A) / 2, fly = (u - A) / (B - A), air = fly > 0 && fly < 1 ? 4 * fly * (1 - fly) : 0;
  if (brief) { const q = sstep(0.3, 0.95, rch); dip *= 0.35 + 0.65 * q; ext *= 0.35 + 0.65 * q; hop *= 0.7 + 0.3 * q; } // yere değme iki üç kareye inince çöküp doğrulma da küçülür: kısa bacaklı çizgi karakter tek karede boyun onda biri kadar fırlıyordu
  const land = -0.25 * ext - 0.75 * soft * dip /* hafif kırık dizle iner; hızlı sekmede daha kırık: gergin inen diz bir karede kilitlenip bir karede kırılıyordu */, fall = (land - ext) / (B - A), up = (4 * hop) / (B - A) + fall, down = (-4 * hop) / (B - A) + fall, y1 = -(0.2 + 0.5 * soft) * dip, s1 = -1.5 * dip, q0 = span ? span[0] / Math.PI + A / 2 : 0, q1 = span ? span[1] / Math.PI + A / 2 : 0, first = span && n === Math.floor(q0 + 1e-6), last = span && n === Math.floor(q1 + 1e-6);
  out.dy = air ? lerpN(ext, land, fly) + hop * air // kopuş ve iniş hızı basışınkiyle aynıdır: kalça tek karede yön değiştirmez
    : u <= A ? knots(last ? [[0, y1, s1], [A / 2, 0, 0], [A, 0, 0]] : first ? [[0, 0, 0], [A * 0.5, 0, 0], [A * 0.68, -0.7 * dip, 0], [A, ext, up]] : [[0, y1, s1], [A * 0.34, -dip, 0], [A, ext, up]], u)
    : knots([[B, land, down], [B + (1 - B) * 0.45, -0.9 * dip, 0], [1, y1, s1]], u);
  out.air = air;
  const fast = clamp(S - 1.1 * len, 0, len); /* uzun (hızlı) adım: ayak yeri sıyırarak değil, yukarıdan iner */
  const s0 = (A / 2) * S, s2 = ((1 - B) / 2) * S, V = S; // V: yerdeki ayağın gövdeye göre hızı (yuva başına)
  for (const [g, side] of [[out.L, 0], [out.R, 1]]) {
    if ((((n + side) % 2) + 2) % 2 === 0) { // basan bacak
      g.stance = !air; g.h = 0;
      if (u <= A) { g.d = s0 - u * S; g.rho = -0.16 * (1 - sstep(0, 0.10, u)) + 0.74 * sstep(0.45 * A, A, u) ** 1.6; }
      else if (u < B) { g.d = knots([[A, -s0, -V], [B, s2, -V]], u); g.h = (hop * air /* bacak kalçayla birlikte yükselir: koparken açılan diz havada açık kalır */ + 0.035 * len * Math.sin(Math.PI * fly) ** 2) * (1 - (0.2 + 0.35 * soft) * sstep(0.4, 1, fly)) /* ayak yere kalçadan önce uzanır ve yavaşlayarak değer */; g.rho = 0.74 * (1 - sstep(0.35, 1, fly)) + 0.10 * sstep(0.3, 1, fly); }
      else { g.d = x2 * S - (u - A / 2) * S; g.rho = 0.10 * (1 - sstep(B, B + 0.08, u)) + 0.5 * sstep((B + 1) / 2, 1, u) ** 2; }
    } else { // salınan bacak: önce arkada katlanır, sıçrarken diz öne ve yukarı çekilir, sonra adımını atar
      g.stance = false; g.d = knots([[0, -s2, -V], [0.17, -0.20 * len, 0.9 * len], [0.46, 0.34 * len, 0.5 * len], [0.84, s0 + Math.max(0.09 * len, 0.08 * S), 0], [1, s0, -V]], u); /* uzun adımda ayak daha önden geri çekilir: yere, yerin hızında değer */ // uyluk öne kalkar, baldır altında sarkar: diz yukarı sürülür
      g.h = knots([[0, 0, 0.6 * len], [0.19, 0.19 * len, 0.7 * len], [0.48, 0.30 * len + ext + hop, 0], [0.86, 0.06 * len + 0.035 * fast, -0.5 * len], [1, 0, -0.55 * fast]], u); g.rho = knots([[0, 0.5, 2], [0.15, 0.75, 0], [0.5, 0.25, -1.6], [0.85, -0.2, 0], [1, -0.16, 0]], u);
      if (span) { const q0 = span[0] / Math.PI + A / 2, q1 = span[1] / Math.PI + A / 2, first = n === Math.floor(q0 + 1e-6), x = first ? (v - q0) / (n + 1 - q0) : 1, k = (first ? sstep(0, 0.6, x) : 1) * (n === Math.floor(q1 + 1e-6) ? 1 - sstep(0.25, 1, (v - n) / (q1 - n)) : 1); g.d *= k; g.h *= k; g.rho *= k; if (first && x < 0.6) { const up = Math.sin(Math.PI * clamp((x - 0.04) / 0.56)) ** 2; g.d = lerpN((q0 - v) * S, g.d, sstep(0.08, 0.6, x)); g.h += 0.10 * len * up; g.rho += 0.35 * up; } if (n === Math.floor(q1 + 1e-6)) { const y = clamp(((v - n) / (q1 - n) - 0.40) / 0.58); g.h += 0.08 * sstep(0.35, 0.9, rch) * len * Math.sin(Math.PI * y) ** 2; } /* son adım: geriden gelen ayak yeri sıyırarak değil, kalkıp öbürünün yanına basar */ /* ilk adım: ayak gövdeyle sürüklenmez, bastığı yerde kalır, sonra kalkıp öne gelir */ } // yola çıkarken ve dururken ayak duruştadır
    }
  }
  return out;
}

// Dört ayaklı yürüyüşler: bacakların döngüdeki sırası [sol arka, sol ön, sağ arka, sağ ön] ve yerde kalma payı.
//   walk: yanal sıralı yürüyüş (sol arka → sol ön → sağ arka → sağ ön), hep en az iki ayak yerde. `at` büyüdükçe bacak ERKEN basar (basış k − at − duty/2'dedir):
//         sol ön, sol arkadan çeyrek döngü SONRA basacaksa at = 0,75'tir. Eskiden 0,25 idi: sıra çapraz çıkıyordu (sol arka → sağ ön), kedi, köpek, geyik öyle yürümez.
//   trot: tırıs, çapraz çiftler birlikte.  gallop: dörtnal, önce arka çift sonra ön çift, ardından dört ayak havada.
export const QUAD_GAITS = {
  walk: { at: [0, 0.75, 0.5, 0.25], duty: 0.64, A: 0.56 /* 0,42 idi: döngü bacak boyunun 1,27 katıydı, insanın yanındaki kedi saniyede 2,7 döngüyle (0,31 m) tıpış tıpış yürüyordu. Kedi ve köpek yürürken döngü bacak boyunun 1,6–2 katıdır (kedi ≈ 0,46 m, saniyede 1,8 döngü); arka pati ön patinin izine yaklaşır */, lift: 0.07, bob: 0.02, pitch: 0.015 },
  trot: { at: [0, 0.5, 0.5, 0], duty: 0.5, A: 0.56, lift: 0.1, bob: 0.05, pitch: 0.02 },
  gallop: { at: [0, 0.5, 0.1, 0.6], duty: 0.32, A: 0.8, lift: 0.16, bob: 0.13, pitch: 0.15 },
};
/**
 * Hıza göre dört ayaklı yürüyüşü: v dünya birimi/sn, H bacak boyu (dünya birimi). Yavaş: yürüyüş, orta: tırıs, hızlı: dörtnal.
 * Yürüyüşten tırısa geçiş bacak boyuyla doğru orantılı değildir: hayvanlar aynı Froude sayısında (v² / gH ≈ 0,5) tırısa kalkar. Yalnız orana bakınca
 * kısa bacaklı (kedi) kendi yürüme hızında tırısa geçiyor, çapraz çiftlerle zıplayarak yürüyordu.
 */
export const quadGaitFor = (v, H, run) => { const h = Math.max(0.05, H), r = v / h; return run || r > 6.2 ? 'gallop' : r > 2.9 && v * v > 0.5 * 9.81 * h ? 'trot' : 'walk'; };

/**
 * Gerçekçi hayvanların ayak sırası, tür tür (beast.js). Döngü payı cinsinden; 0: sol arka patinin basışının ortası.
 *   walk: lag, arka patiden sonra aynı yandaki ön patinin basmasına kadar geçen pay (yanal sıra: köpek, kedi ≈ 0,2; ayı 0,12: iki yan bacağı neredeyse birlikte gider, rahvan gibi; fare 0,38: tırısa yakın),
 *         duty yerde kalma, reg arka patinin ön patinin izine oturması (kedi, tilki, geyik tam izine basar), narrow izin orta çizgiye daralması (kedi ve tilki tek çizgide yürür), roll gövdenin basan yana kayması.
 *   run:  hind, fore: iki arka ve iki ön patinin basış ortaları [sol, sağ]; duty kısaysa iki havada kalış vardır: arka itişten sonra açılmış, ön itişten sonra toplanmış (kedi, köpek, tilki, geyik).
 *         Ağır gövdelide (inek, domuz, koyun, ayı) yalnız kısa bir toplanmış havada kalış olur. Tavşan ve fare yarım sıçrar: iki arka birlikte, ön ikili art arda; arka patiler önlerin önüne basar.
 */
const BEAST_GAITS = {
  dog: { walk: { lag: 0.21, duty: 0.63, reg: 0.8, narrow: 0.35, roll: 0.014 }, run: { hind: [0, 0.08], fore: [0.56, 0.45], duty: 0.25, reach: 0.16 }, trot: { duty: 0.46 } },
  cat: { walk: { lag: 0.22, duty: 0.66, reg: 1, narrow: 0.62, roll: 0.012 }, run: { hind: [0, 0.05], fore: [0.56, 0.45], duty: 0.24, reach: 0.22 }, trot: { duty: 0.48 } },
  fox: { walk: { lag: 0.22, duty: 0.63, reg: 1, narrow: 0.72, roll: 0.012 }, run: { hind: [0, 0.07], fore: [0.56, 0.45], duty: 0.24, reach: 0.18 }, trot: { duty: 0.46 } },
  deer: { walk: { lag: 0.21, duty: 0.61, reg: 1, narrow: 0.45, roll: 0.010 }, run: { hind: [0, 0.05], fore: [0.54, 0.44], duty: 0.22, reach: 0.16 }, trot: { duty: 0.42 } },
  bear: { walk: { lag: 0.12, duty: 0.64, reg: 0.7, narrow: 0.30, roll: 0.050 }, run: { hind: [0, 0.12], fore: [0.42, 0.55], duty: 0.35, reach: 0.06 }, trot: { duty: 0.5 } },
  cow: { walk: { lag: 0.22, duty: 0.67, reg: 0.8, narrow: 0.25, roll: 0.022 }, run: { hind: [0, 0.13], fore: [0.42, 0.56], duty: 0.34, reach: 0.05 }, trot: { duty: 0.5 } },
  sheep: { walk: { lag: 0.23, duty: 0.64, reg: 0.7, narrow: 0.30, roll: 0.014 }, run: { hind: [0, 0.10], fore: [0.44, 0.55], duty: 0.30, reach: 0.06 }, trot: { duty: 0.48 } },
  pig: { walk: { lag: 0.24, duty: 0.64, reg: 0.6, narrow: 0.30, roll: 0.020 }, run: { hind: [0, 0.12], fore: [0.43, 0.56], duty: 0.33, reach: 0.04 }, trot: { duty: 0.48 } },
  mouse: { walk: { lag: 0.38, duty: 0.58, reg: 0.3, narrow: 0.2, roll: 0.008 }, run: { hind: [0, 0.04], fore: [0.54, 0.46], duty: 0.27, reach: 0.08 }, trot: { duty: 0.5 } },
  bunny: { run: { hind: [0, 0.02], fore: [0.57, 0.46], duty: 0.32, reach: 0.08 } },
};
const wrap1 = (v) => ((v % 1) + 1) % 1;
/**
 * Türün ayak planı. kind: 'walk' | 'trot' | 'gallop'. cyc: bir döngüde alınan yol, trunk: duruşta ön ve arka patinin uzaklığı, duty: yolun planındaki yerde kalma payı (hız çok yüksekse kısalmıştır).
 * Döngü boyu değişmez, yalnız içindeki pay türe göre bölünür: basan pati dünyada kaymaz. Döner: quadLeg'in istediği { at, duty, lift, sh } ve { F, hind, fore, reach, narrow, roll }. Saf.
 */
export function beastGait(species, kind, cyc, trunk = 0, duty = null) {
  const T = BEAST_GAITS[species] ?? BEAST_GAITS.dog, Q0 = QUAD_GAITS[kind], g = kind === 'gallop' ? T.run : T[kind] ?? T.run, d = clamp(g.duty * (duty ? Math.min(1, duty / Q0.duty) : 1), 0.06, 0.8);
  if (kind === 'gallop' || !T[kind]) return { at: [wrap1(-g.hind[0]), wrap1(-g.fore[0]), wrap1(-g.hind[1]), wrap1(-g.fore[1])], duty: d, lift: Q0.lift, F: (cyc * d) / 2, hind: (g.hind[0] + g.hind[1]) / 2, fore: (g.fore[0] + g.fore[1]) / 2, reach: g.reach, narrow: 0.25, roll: 0 };
  if (kind === 'trot') return { at: Q0.at, duty: d, lift: Q0.lift, F: (cyc * d) / 2, hind: 0, fore: 0, reach: 0, narrow: (T.walk?.narrow ?? 0.3) * 0.8, roll: 0 };
  // Yürüyüşte arka pati, ön patinin az önce bıraktığı ize basar: iz ile basış arasında gövde (1 − lag) döngü yol alır. Kalan fark iki takıma bölünür.
  const gap = clamp((trunk - (1 - g.lag) * cyc) * g.reg, -0.2, 0.26);
  return { at: [0, wrap1(-g.lag), 0.5, wrap1(0.5 - g.lag)], duty: d, lift: Q0.lift, F: (cyc * d) / 2, hind: 0, fore: g.lag, reach: 0, narrow: g.narrow, roll: g.roll, sh: [gap * 0.6, -gap * 0.4, gap * 0.6, -gap * 0.4] };
}

// ───────────────────────── Duran hayvanın canlılığı ─────────────────────────
// Türe göre: look bakışın yer değiştirme aralığı (sn), wide ne kadar yana bakar, sniff koklama aralığı, lick burnunu yalama, paw bir ön patisini kaldırma, shake silkinme (0: yapmaz),
// ear kulakların tek tek dönme aralığı, chew geviş (çene döngüsü/sn), nose burnun sürekli kıpırtısı (döngü/sn), slow yavaş göz kırpma aralığı.
const LIFE = {
  dog: { look: 2.7, wide: 1, sniff: 8.5, lick: 13, paw: 23, shake: 47, ear: 4.1, slow: 0 }, cat: { look: 3.6, wide: 0.9, sniff: 12, lick: 15, paw: 27, shake: 71, ear: 2.7, tail: 6.1, slow: 9.5 },
  fox: { look: 2.4, wide: 1.1, sniff: 7.5, lick: 14, paw: 17, shake: 59, ear: 2.5, tail: 9, slow: 0 }, deer: { look: 2.5, wide: 1.1, sniff: 9, lick: 11, paw: 14, shake: 0, ear: 2.0, tail: 7, slow: 0 },
  bear: { look: 4.2, wide: 0.9, sniff: 6, lick: 17, paw: 0, shake: 61, ear: 5.2, slow: 0 }, cow: { look: 5.2, wide: 0.8, sniff: 14, lick: 9, paw: 0, shake: 0, ear: 2.8, chew: 1.05, tail: 4.7, slow: 11 },
  sheep: { look: 4.4, wide: 0.9, sniff: 13, lick: 0, paw: 31, shake: 53, ear: 2.6, chew: 1.45, tail: 11, slow: 0 }, pig: { look: 3.3, wide: 0.8, sniff: 4.6, lick: 0, paw: 0, shake: 0, ear: 3.0, nose: 1.1, tail: 6.5, slow: 0 },
  bunny: { look: 2.8, wide: 0.7, sniff: 7, lick: 0, paw: 0, shake: 0, ear: 3.0, nose: 3.1, slow: 0 }, mouse: { look: 1.6, wide: 0.9, sniff: 3.6, lick: 0, paw: 9, shake: 0, ear: 2.4, nose: 3.4, slow: 0 },
};
const heldAt = (t, per, salt, dur, f) => { const k = Math.floor(t / per + salt), at = (k - salt + 0.45 * hash2(salt + 3, k)) * per; return lerpN(f(k - 1), f(k), sstep(0, dur, t - at)); };
/** `per` saniyelik her dilimde bir kez olan kısa olay: ilerlemesi 0–1, dışında −1. k: dilimin sayısı. */
const onceIn = (t, per, dur, salt) => { if (!per) return [-1, 0]; const k = Math.floor(t / per + salt), u = (t - (k - salt) * per - hash2(k, salt * 9.1 + 2) * (per - dur)) / dur; return [u >= 0 && u <= 1 ? u : -1, k]; };
const hump = (u, a = 0.2, b = 0.8) => (u < 0 ? 0 : sstep(0, a, u) * (1 - sstep(b, 1, u)));
/**
 * Boştaki hayvanın küçük davranışları: tür, tohum (0–1) ve zamanın saf işlevi; çağıran her payı o anki işine göre kısar (konuşan varken baş gezinmez, yürürken pati kalkmaz).
 * Döner: { yaw, pitch bakış (baş; göz daha önce gider: eye), ear [sol, sağ] kulağın yana dönmesi, sniff koklama payı ve bob baş vuruşları, nose burun kıpırtısı, lick dil, paw kalkan pati ve yanı,
 *   sway ağırlığın verildiği yan (−1…1), flick kulak seğirmesi [sol, sağ], tail kuyruğun savrulması, shake silkinme [ilerleme], chew geviş [açılma, yana kayma], slow yavaş kırpma }.
 */
export function beastLife(species, seed, t, out = {}) {
  const L = LIFE[species] ?? LIFE.dog, s0 = seed * 7.13;
  const aim = (k) => { const r = hash2(s0, k * 1.7 + 0.3); return r < 0.42 ? 0 : (hash2(s0 + 2, k * 2.3) < 0.5 ? -1 : 1) * (0.16 + 0.30 * (r - 0.42) / 0.58) * L.wide; }, tip = (k) => (hash2(s0 + 5, k * 1.9) - 0.55) * 0.16;
  out.yaw = heldAt(t, L.look, s0, 0.30, aim); out.eye = heldAt(t + 0.10, L.look, s0, 0.07, aim); out.pitch = heldAt(t, L.look, s0, 0.34, tip); // baş üçte bir saniyede döner ve durur; göz ondan önce sıçrar
  out.ear = [0, 1].map((i) => heldAt(t, L.ear * (1 + 0.17 * i), s0 + 1.3 + i * 4.7, 0.20, (k) => (hash2(s0 + 11 + i, k * 1.37) < 0.5 ? 0 : 0.35 + 0.65 * hash2(s0 + 13 + i, k * 2.9)))); // iki kulak ayrı ayrı, kendi aralığıyla
  const [sn] = onceIn(t, L.sniff, 1.35, s0 + 0.21), sk = hump(sn, 0.22, 0.75); out.sniff = sk; out.bob = sk * Math.sin(sn * 1.35 * Math.PI * 2 * 3.6); out.nose = Math.max(sk * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 4.2)), L.nose ? 0.7 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * L.nose)) * (0.35 + 0.65 * sstep(-0.3, 0.3, Math.sin(t * 0.9 + s0))) : 0);
  const [lk] = onceIn(t, L.lick, 0.62, s0 + 0.63); out.lick = lk < 0 ? 0 : Math.sin(Math.PI * lk) ** 1.5;
  const [pw, pk] = onceIn(t, L.paw, 2.3, s0 + 0.4); out.paw = hump(pw, 0.2, 0.78); out.pawSide = hash2(pk, s0) < 0.5 ? 1 : -1;
  const [sh] = onceIn(t, L.shake, 1.15, s0 + 0.77); out.shake = sh;
  if (L.chew) { const bout = sstep(-0.25, 0.1, Math.sin(t * 0.42 + s0)), c = t * Math.PI * 2 * L.chew; out.chew = bout * (0.5 - 0.5 * Math.cos(c)); out.jaw = bout * Math.sin(c - 0.6); } else out.chew = out.jaw = 0; // geviş: çene iner, yana kayarak kapanır; arada yutkunup durur
  out.sway = heldAt(t, 5.3, s0 + 3.1, 1.1, (k) => 2 * hash2(s0 + 17, k * 1.61) - 1); // ağırlık bir yandan öbürüne geçer, sonra orada kalır
  out.flick = [0, 1].map((i) => { const [u] = onceIn(t, 3.3 + i * 0.7, 0.2, s0 + 0.13 + i * 0.48); return u < 0 ? 0 : Math.sin(Math.PI * u) ** 2; }); const [tl] = onceIn(t, L.tail, 1.2, s0 + 0.47); out.tail = tl < 0 ? 0 : Math.sin(Math.PI * tl) * Math.sin(Math.PI * 3 * tl); // kulak seğirmesi ve kuyruk savurması (çizgi hayvan; gerçekçi olanınki beast.js'te)
  const [sl] = onceIn(t, L.slow, 1.5, s0 + 0.9); out.slow = 0.78 * hump(sl, 0.35, 0.6);
  return out;
}

/**
 * Dört ayaklının bir bacağı: i = 0 sol arka, 1 sol ön, 2 sağ arka, 3 sağ ön. Döner: { d, h, stance }. Saf.
 * plan: { from: yürüyüşün başladığı faz, turns: toplam fazı }. Verilirse basışlar dünyada planlanır: dört pati de gövdenin altından kalkar, her basışta
 * yerinde durur ve yürüyüş bitince yine gövdenin altına varır (ilk ve son adımlar kısadır). Verilmezse yalnız düzenli döngü (yerinde adım).
 */
export function quadLeg(phase, i, Q, F, out = {}, plan = null) {
  if (plan?.turns > 6) {
    // Birim: döngü. u: gövdenin yolu. k. basış gövde k − at'tan geçerken ortalanır; at − b/2'de basar, at + b/2'de kalkar.
    const n = plan.turns / (2 * Math.PI), u = clamp((phase - plan.from) / (2 * Math.PI), 0, n), b = Q.duty, a = Q.at[i], L = (2 * F) / b, e = 1e-6;
    const sh = Q.sh && L > 1e-3 ? Q.sh[i] / L : 0; let m0 = 0, m1 = 0; /* sh: duruştaki yerinden kayık basış (hayvan birimi); m0, m1: basışların yürüyüş izinde olma payı (ilk ve son basış duruştaki yerdedir) */
    const k0 = Math.floor(a + b / 2 + e), in0 = a + b / 2 - k0 < b, X0 = k0 - a, kn = Math.floor(n + a + b / 2 + e), inN = n + a + b / 2 - kn < b, Xn = kn - a;
    const off = in0 ? Math.min(X0, 0) + b / 2 : 0, land = inN ? Math.max(Xn, n) - b / 2 : n, last = inN ? kn - 1 : kn; // duruştan kalkış ve son basış
    let x0 = 0, x1 = n, up = off, down = land, on = u <= off || u >= land;
    if (on) x0 = x1 = u <= off ? 0 : n;
    else {
      const k = Math.floor(u + a + b / 2 + e); // son basış
      if (k > k0) { x0 = k - a; up = x0 + b / 2; m0 = 1; }
      if (k > k0 && k <= last && u < up) { on = true; x1 = x0; m1 = m0; } else if (k + 1 <= last) { x1 = k + 1 - a; down = x1 - b / 2; m1 = 1; }
      if (k > last) { const j = last; if (j > k0) { x0 = j - a; up = x0 + b / 2; m0 = 1; } else { x0 = 0; up = off; m0 = 0; } x1 = n; down = land; m1 = 0; }
    }
    const s = on ? 0 : clamp((u - up) / Math.max(1e-6, down - up));
    out.mid = lerpN(m0, m1, sstep(0, 1, s)); out.amp = on ? 0 : Math.min(1, 0.4 + 0.8 * (x1 - x0)); out.d = (lerpN(x0, x1, sstep(0, 1, s)) - u) * L + sh * L * out.mid; out.q = on ? clamp((u - (x0 - b / 2)) / b) : 0; out.h = on ? 0 : Q.lift * Math.pow(Math.sin(Math.PI * s), 1.3) * Math.min(1, 0.4 + 0.8 * (x1 - x0)); out.stance = on;
    out.pu = x0 <= 0 ? -1 : x0 >= n ? land : x0 - b / 2; out.sw = s; // pu: yerdeki (ya da az önce kalkan) patinin bastığı an (döngü; −1: yürüyüşten önce de yerdeydi), sw: havadaki yolun payı (beast.js: dönerken basan pati yerinde kalır)
    return out;
  }
  const c = frac(phase / (2 * Math.PI) + Q.at[i] + Q.duty / 2), b = Q.duty;
  out.pu = -2; out.sw = c < b ? 0 : (c - b) / (1 - b); out.mid = 0; out.amp = 1; out.q = c < b ? c / b : 0;
  if (c < b) { out.d = F * (1 - 2 * c / b); out.h = 0; out.stance = true; }
  else { const s = (c - b) / (1 - b); out.d = swingPath(s, F, (-2 * F / b) * (1 - b)); out.h = Q.lift * Math.pow(Math.sin(Math.PI * s), 1.3); out.stance = false; }
  return out;
}

// ───────────────────────── Yerinde dönüş ─────────────────────────
/** Sahne kuralı: yüzü kameraya dönük dört ayaklının gövdesi başın altında üç çeyrek durur. yaw: kökün yönü. Döner: gövdenin köke göre açısı. */
export const quadCheat = (yaw, w = 0) => { const y = Math.atan2(Math.sin(yaw), Math.cos(yaw)); return 0.62 * Math.tanh((y + 0.22) / 0.13) * (1 - sstep(0.4, 1.1, Math.abs(y))) * (1 - w); };
/** Gerçekçi dört ayaklının sıçraması: süreler (sn) ve küçük sıçramada çöküşün payı (film.js ve beast.js aynı değeri kullanır). İki ayaklının 0,45 sn'lik sekmesinde koca gövde bir karede çöküp fırlıyordu. */
export const BEAST_LEAP = { hop: 0.72, jump: 1.0, load: 0.32 };
/**
 * quadCheat'in y0 → y1 aralığındaki tam ortalaması (yürüyüşsüz). Hızlı dönen hayvanda (kendi çevresinde dönme, ters yöne atılma) iki örneğin arasında dik eğri atlanıyor, gövde her karede
 * başka bir açı alıp titriyordu; ortalama örnek sayısına bağlı değildir.
 */
const CHEAT_N = 720, CHEAT_I = (() => { const I = new Float64Array(CHEAT_N + 1), h = (2 * Math.PI) / CHEAT_N; for (let i = 0; i < CHEAT_N; i++) I[i + 1] = I[i] + quadCheat(-Math.PI + (i + 0.5) * h) * h; return I; })();
export function quadCheatMean(y0, y1) {
  if (Math.abs(y1 - y0) < 0.02) return quadCheat((y0 + y1) / 2);
  const F = (y) => { const q = (y + Math.PI) / (2 * Math.PI), n = Math.floor(q), f = (q - n) * CHEAT_N, i = Math.min(CHEAT_N - 1, Math.floor(f)); return n * CHEAT_I[CHEAT_N] + CHEAT_I[i] + (CHEAT_I[i + 1] - CHEAT_I[i]) * (f - i); };
  return (F(y1) - F(y0)) / (y1 - y0);
}
/** Yere basan patinin, gövde dönerken yerinde kalması için gövdeye göre kayması [x, z]. l: duruştaki yeri, tz: gövdenin döndüğü nokta, d: patinin kök yönü − kökünki, c, c1: gövdenin şimdiki ve basıştaki açısı. */
export function plantShift(x, z, tz, d, c, c1) {
  const rot = (a, q) => [q[0] * Math.cos(a) + q[1] * Math.sin(a), -q[0] * Math.sin(a) + q[1] * Math.cos(a)], a = rot(c1, [x, z]), b = rot(d, [a[0], a[1] + tz]), e = rot(-c, [b[0], b[1] - tz]);
  return [e[0] - x, e[1] - z];
}
/**
 * Ayakta dönen oyuncunun ayakları: gövde dönerken ayak yerde kaymaz, sırayla kalkıp yeni yönde basar. yawAt(t): gövdenin yönü, cheatAt(t): dört ayaklıda gövdenin köke göre açısı (saf). Dönüş yoksa null.
 * Döner: { d: [ayağın yönü − gövdenin yönü, …], c: [basıştaki gövde açısı, …], k: [kalkma 0–1, …] } iki ayak takımı için (iki ayaklı: sol, sağ; dört ayaklı: çapraz çiftler). Saf.
 */
export function turnSteps(yawAt, t, yaw = yawAt(t), cheatAt = null, stepT = null, grid = null, placeAt = null) {
  if (grid) return footfalls(yawAt, t, yaw, grid, placeAt);
  const STEP_T = stepT ?? (cheatAt ? 0.44 : 0.34); // ayakta dönerken iki adımın süresi (sn); dört ayaklının gövdesi uzundur, adımı büyür
  const q = t / STEP_T, k = Math.floor(q), fr = q - k, wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a)), out = { d: [0, 0], c: [0, 0], k: [0, 0] }, c0 = cheatAt?.(t) ?? 0; let any = false;
  for (const g of [0, 1]) {
    const T = (j) => (j + (g + 1) / 2 + 0.25) * STEP_T, Y = (j) => wrapPi(yawAt(T(j)) - yaw), s = clamp(fr * 2 - g), a = s < 1 ? Y(k - 1) : 0; // k. adımın bastığı yön: yerde kaldığı sürenin ortasındaki gövde yönü
    if (cheatAt) { const e = sstep(0, 1, s), A = e < 1 ? cheatAt(T(k - 1)) : 0, B = e > 0 ? cheatAt(T(k)) : 0; out.c[g] = A * (1 - e) + B * e; if (s > 0 && s < 1) out.k[g] = Math.sin(Math.PI * s) ** 1.6 * Math.min(1, Math.abs(B - A) / 0.35); if (Math.abs(out.c[g] - c0) > 1e-3) any = true; }
    let v = a; if (s > 0) { const b = Y(k); v = s < 1 ? a + (b - a) * sstep(0, 1, s) : b; if (s < 1) out.k[g] = Math.max(out.k[g], Math.sin(Math.PI * s) ** 1.6 * Math.min(1, Math.abs(b - a) / 0.35)); }
    out.d[g] = v; if (Math.abs(v) > 1e-3 || out.k[g] > 1e-3) any = true;
  }
  return any ? out : null;
}

const THIRDS = [[1, 0.325], [2, 0.715]]; // üç adımda ortadaki ayak yolun tamamını alır, ilki yarısını, sonuncusu kalanını: uzun adıma uzun süre (eşit bölününce ortadaki fırlıyor, sonuncusu sürünüyordu)
/**
 * Ayakların adım takvimi: zaman eşit yuvalara bölünür, her yuvada bir ayak havadadır (çift: sol, tek: sağ). Kısa yer değiştirmelerin (few: [{ ts, te, n, side }], sıralı; side 0: önce sol)
 * yuvaları tam o hareketin içine oturur, aradaki boşluk tam sayıda yuvaya bölünür: takvim süreklidir, dönüş adımı ile yer değiştirme adımı birbirine karışmaz.
 * Döner: { slot(t): yuva (kesirli), time(s): yuvanın anı, few: [{ …, s: ilk yuvası }] }. Saf.
 */
export function stepGrid(few, slotT = 0.26) {
  const K = [], out = []; let s = few[0]?.side ?? 0;
  for (const m of few) {
    if (K.length) { const gap = m.ts - K.at(-1)[0]; let n = Math.round(gap / slotT); if (((s + n) % 2 + 2) % 2 !== m.side) n = gap < slotT * 0.8 ? n : gap / slotT > n ? n + 1 : Math.max(0, n - 1); s += n; }
    if (!K.length || m.ts > K.at(-1)[0] + 1e-6) K.push([m.ts, s]); out.push({ ...m, s }); if (m.n === 3) for (const [i, e] of THIRDS) K.push([m.ts + (m.te - m.ts) * e, s + i]); s += m.n; K.push([m.te, s]);
  }
  const at = (x, i, j) => { if (!K.length) return i ? x * slotT : x / slotT; const k0 = K[0], k1 = K.at(-1), r = i ? slotT : 1 / slotT; if (x <= k0[i]) return k0[j] + (x - k0[i]) * r; if (x >= k1[i]) return k1[j] + (x - k1[i]) * r; let k = 1; while (x > K[k][i]) k++; const a = K[k - 1], b = K[k]; return a[j] + (b[j] - a[j]) * ((x - a[i]) / (b[i] - a[i] || 1)); };
  return { slot: (t) => at(t, 0, 1), time: (q) => at(q, 1, 0), few: out };
}
/**
 * İki ayağın bastığı yerler: ayak, yerde kalacağı yuvanın ortasındaki gövdeye göre basar (yönü ve yeri), o sırada gövde üstünden geçer. placeAt(i): i. yuvada kalkan ayağın basacağı
 * yerin gövdenin şimdiki yerine uzaklığı, gövdenin eksenlerinde [yana, öne]. turnSteps'in kaydına eklenenler: s: [[x, z], …] ayağın duruştaki yerinden kayması, u: havadaki payı (yerde −1), m: o adımın boyu.
 */
function footfalls(yawAt, t, yaw, grid, placeAt) {
  const q = grid.slot(t), wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a)), out = { d: [0, 0], c: [0, 0], k: [0, 0], s: [[0, 0], [0, 0]], u: [-1, -1], m: [0, 0] }; let any = false;
  for (const g of [0, 1]) {
    const i = 2 * Math.floor((q - g) / 2) + g, s = clamp(q - i), Y = (j) => wrapPi(yawAt(grid.time(j + 1.5)) - yaw), e = sstep(0, 1, s), up = s > 0 && s < 1;
    const y1 = s > 0 ? Y(i) : 0, y0 = s < 1 ? Y(i - 2) : y1, p1 = s > 0 ? placeAt(i) : [0, 0], p0 = s < 1 ? placeAt(i - 2) : p1, m = up ? Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) : 0;
    out.d[g] = y0 + (y1 - y0) * e; out.s[g] = [p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e]; out.m[g] = m; if (up) { out.u[g] = s; out.k[g] = Math.sin(Math.PI * s) ** 1.6 * Math.min(1, Math.abs(y1 - y0) / 0.35); }
    if (Math.abs(out.d[g]) > 1e-3 || out.k[g] > 1e-3 || m > 1e-4 || Math.hypot(...out.s[g]) > 1e-4) any = true;
  }
  return any ? out : null;
}

/**
 * Yürürken basan patinin gövdedeki yeri: gövde, pati bastıktan sonra dönmüşse (yol kıvrılır, dönüş yolda biter, gövde başın altında üç çeyreğe geçer) pati dünyada yerinde kalır.
 * rx, rz: duruştaki yeri (gövdenin döndüğü noktaya göre), tz: o noktanın köke uzaklığı, d: adımın şimdiki payı, dp: bastığı andaki payı, dl: gidiş yönü − gövde yönü,
 * dy: bastığı andaki kök yönü − şimdiki, c, c1: gövdenin köke göre şimdiki ve bastığı andaki açısı. Dönüş yoksa (dy = 0, c1 = c) duruş + adım payını verir. Saf. Döner: out = [x, z].
 */
export function plantHold(rx, rz, tz, d, dp, dl, dy, c, c1, out = [0, 0]) {
  const s1 = Math.sin(c1), k1 = Math.cos(c1), qx = rx + dp * Math.sin(dl), qz = rz + dp * Math.cos(dl), px = qx * k1 + qz * s1, pz = -qx * s1 + qz * k1 + tz; // bastığı an: kök ekseninde
  const sy = Math.sin(dy), ky = Math.cos(dy), a = dl + dy / 2 + c, nx = px * ky + pz * sy - (dp - d) * Math.sin(a), nz = -px * sy + pz * ky - (dp - d) * Math.cos(a) - tz, s = Math.sin(-c), k = Math.cos(-c); // şimdi: kök dönmüş, gövde yol almış
  out[0] = nx * k + nz * s; out[1] = -nx * s + nz * k; return out;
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
  const gap = () => 2.7 + 3.4 * hash2(seed, 17 + n++ * 0.71); // ortalama 4,4 sn: boşta dakikada ~14 kırpma (ölçülen 20–28 idi; beklenen 12–20)
  for (;;) {
    const next = kept[i] ?? Infinity, fill = last + gap();
    if (fill < next - 0.9) { if (fill > t1) break; if (fill >= t0) out.push(fill); if (hash2(seed, n * 3.3) > 0.9) out.push(fill + 0.27); last = fill; continue; }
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
