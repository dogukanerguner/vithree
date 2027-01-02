// İnsan oyuncunun aklı: ruh hali (şiddetiyle), konuşma, nefes, göz ve el hareketleri. film.js her tam pozda bir kez çağırır (p.mind);
// yüz (person-head.js → faceState) ve gövde (person-body.js → solve) buradaki sayıları okur.
// Saf: yalnız oyuncunun derlenmiş zaman çizelgesine (ruh halleri, replikler, eylemler) ve t'ye bağlıdır; durum yoktur, rastlantı tohumdan gelir.
import { mouthShape, saccade, hash2 } from './motion.js';
import { fidget } from './person-move.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, bell = (a, b, c, x) => ss(a, b, x) * (1 - ss(b, c, x));

// ───────────────────────── Yüz ─────────────────────────
/**
 * Yüzün sayıları, sırayla: gülümseme (− aşağı sarkan köşe), elmacık, kaş içi, kaş dışı, çatma, üst kapak (+ açık), alt kapak (+ kısık), çene, ağız genişliği (− büzük),
 * üst dudak, dudak sıkma, dudak büzme (surat asma), göz eğimi (+ dış köşe yukarı), burun kırıştırma, alt dudak (+ aşağı), ağız eğriliği, kaş eğriliği, yanak kızarması.
 */
/** Sarılırken iki kişi arasındaki uzaklık (sahne birimi): gövdeler değer, kollar sırtta buluşur. h1, h2: boylar. */
export const hugGap = (h1, h2) => 0.078 * (h1 + h2);
/** Çok kısa birine sarılan insan iki dizinin üstüne iner: yüzler aynı hizaya gelir. me, him: boylar; oturan ya da oturtulan çökmez. */
export const kneelsTo = (me, him) => him < me * 0.78;
export const KNEEL = 0.755; // diz çökenin boyu, ayaktaki boyuna oranla
export const FACE = ['smile', 'cheek', 'browIn', 'browOut', 'frown', 'lidU', 'lidL', 'jaw', 'wide', 'upper', 'press', 'pout', 'cant', 'nose', 'low', 'askew', 'askewBrow', 'blush'];
export const MOOD = {
  normal: [0.10, 0.04, 0, 0, 0, 0, 0.02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  happy: [1.05, 1.05, 0.26, 0.44, 0, -0.02, 0.66, 0.21, 0.60, 0.70, 0, 0, 0, 0.08, 0.10, 0.05, 0.05, 0.25],
  sad: [-1.10, 0.10, 1.35, -0.70, 0.60, -0.34, 0.12, 0, -0.10, 0, 0.12, 0.90, -0.018, 0, 0, 0.10, 0.10, 0.12],
  angry: [-0.85, 0.25, -1.45, 0.42, 1.45, -0.08, 0.46, 0, 0.14, 0.30, 0.75, 0.10, 0.018, 0.75, 0, 0.14, 0.10, 0.22],
  wow: [0.02, 0, 1.15, 1.15, 0, 0.44, -0.25, 0.58, -0.50, 0.20, 0, 0, 0, 0, 0.15, 0, 0, 0],
  scared: [-0.85, 0, 1.50, 0.34, 0.95, 0.48, -0.18, 0.15, 0.85, 0.05, 0, 0, -0.012, 0.10, 0.95, 0.06, 0.10, 0],
  sleepy: [-0.55, 0, 0.30, 0.62, 0, -0.80, 0.06, 0.02, -0.16, 0, 0, 0.34, -0.016, 0, 0, 0.10, 0.30, 0],
  shy: [0.42, 0.45, 0.95, -0.08, 0.20, -0.18, 0.16, 0, -0.30, 0, 0.75, 0.10, -0.010, 0, 0, 0.34, 0.06, 1.0],
  proud: [0.66, 0.42, 0.10, 0.62, 0, -0.40, 0.26, 0, 0.10, 0, 0.70, 0.12, 0.004, 0, 0, 0.30, 0.24, 0],
  disgusted: [-1.00, 0.85, -0.95, 0.05, 1.05, -0.26, 0.78, 0, 0, 1.05, 0, 0.60, 0.008, 1.45, 0, 0.32, 0.40, 0],
  curious: [0.18, 0.10, 0.50, 0.85, 0, 0.20, 0.04, 0.05, -0.24, 0.05, 0, 0.18, 0, 0, 0, 0.24, 0.66, 0],
};
// Eylemin yüzü: ruh halinin üstüne eylem sürerken biner.
const ACT_FACE = {
  laugh: [1.10, 1.15, 0.30, 0.25, 0, -0.20, 0.70, 0.30, 0.60, 0.85, 0, 0, 0, 0.35, 0.2, 0.06, 0, 0.35],
  cheer: [1.08, 1.0, 0.55, 0.60, 0, 0.05, 0.35, 0.50, 0.55, 0.80, 0, 0, 0, 0.05, 0.2, 0, 0, 0.3],
  clap: [1.0, 1.0, 0.4, 0.45, 0, 0, 0.42, 0.24, 0.5, 0.7, 0, 0, 0, 0, 0.1, 0, 0, 0.2],
  dance: [0.95, 0.95, 0.4, 0.5, 0, -0.05, 0.42, 0.18, 0.5, 0.65, 0, 0, 0, 0, 0.1, 0.1, 0.1, 0.25],
  hug: [0.90, 0.95, 0.55, 0.05, 0, -0.35, 0.55, 0, 0.35, 0.1, 0.25, 0, -0.004, 0, 0, 0, 0, 0.35],
  think: [-0.12, 0.05, 0.15, 0.40, 0.30, -0.05, 0.12, 0, -0.35, 0, 0.35, 0.45, 0, 0, 0, 0.45, 0.45, 0],
  shrug: [-0.62, 0.15, 0.80, 0.85, 0, 0.05, 0.05, 0, -0.10, 0, 0.25, 0.75, 0, 0, 0, 0.12, 0.12, 0],
  facepalm: [-0.55, 0.35, -0.55, 0, 0.9, -0.3, 0.5, 0, 0.1, 0.1, 0.8, 0, 0, 0.3, 0, 0, 0, 0],
  shiver: [-0.35, 0.35, 0.95, 0.1, 0.75, -0.05, 0.35, 0.02, 0.70, 0.55, 0, 0, -0.004, 0.25, 0.65, 0, 0, 0],
  yawn: [-0.1, 0.35, 0.5, 0.7, 0.2, -0.3, 0.5, 0, -0.2, 0.5, 0, 0, 0, 0.45, 0.2, 0, 0, 0],
  stretch: [0.2, 0.5, -0.1, 0.4, 0.3, -0.4, 0.5, 0, 0.3, 0.1, 0.4, 0, 0, 0.3, 0, 0, 0, 0],
};

// ───────────────────────── Duruş ─────────────────────────
/**
 * Gövdenin sayıları: sırtın kamburu (+ öne), göğsün açılması, omuz kaldırma, omzu öne kapama, boynun öne uzanması, diz kırma, baş eğimi (+ aşağı), kolların ayrılması, dirsek bükme, yumruk, ağırlık geçişi.
 */
export const BODY = ['slump', 'chest', 'lift', 'close', 'neck', 'knee', 'nod', 'out', 'elbow', 'fist', 'shift'];
const STAND = {
  normal: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  happy: [-0.04, 0.075, 0.16, -0.20, 0, 0, -0.055, 0.13, 0.26, 0, 1.3],
  sad: [0.25, -0.07, -0.80, 0.90, 0.06, 0.14, 0.22, -0.06, -0.12, 0, 0.55],
  angry: [0.09, 0.05, 0.70, 0.10, 0.08, 0.10, 0.10, 0.22, 0.46, 0.95, 0.5],
  wow: [-0.05, 0.05, 0.35, -0.15, -0.02, 0, -0.05, 0.14, 0.42, 0, 0.5],
  scared: [0.12, -0.08, 0.95, 0.75, -0.04, 0.30, 0.02, -0.03, 0.30, 0.3, 0.3],
  sleepy: [0.16, -0.06, -0.85, 0.60, 0.06, 0.16, 0.05, -0.04, -0.14, 0, 0.8],
  shy: [0.06, -0.04, 0.40, 0.55, 0.01, 0.06, 0.05, -0.06, 0.10, 0.1, 0.8],
  proud: [-0.065, 0.15, 0.16, -0.60, -0.02, 0, -0.09, 0.08, 0.05, 0.2, 0.5],
  disgusted: [-0.07, 0, 0.25, 0.10, -0.05, 0.05, -0.02, 0.05, 0.25, 0, 0.6],
  curious: [0.05, 0, 0.08, 0.05, 0.06, 0.03, 0, 0, 0.08, 0, 0.8],
};
// Geçiş süreleri (sn): irkilme hızlı, hüzün ve uyku ağır.
const EASE = { wow: 0.16, scared: 0.20, angry: 0.30, happy: 0.34, sad: 0.70, sleepy: 0.90, shy: 0.55, proud: 0.50 };
// Bırakış süreleri (sn): biten ruh hali yenisinin hızıyla silinmez; hüzün ve korku ağır dağılır, gülümseme yüzde biraz kalır. Geçiş, iki süreden uzunudur.
const LEAVE = { sad: 0.85, scared: 0.70, angry: 0.60, happy: 0.62, wow: 0.45, shy: 0.60, disgusted: 0.50, sleepy: 0.55, proud: 0.50 };
// Tutuş: yüz doruğa çıkar, sonra bu paya oturur (şaşkınlık donup kalmaz, öfke ve sevinç biraz gevşer). [oturduğu pay, başlangıç, bitiş (sn)]
const HOLD = { wow: [0.80, 0.55, 2.0], happy: [0.90, 0.9, 2.4], angry: [0.93, 0.8, 2.2], disgusted: [0.88, 0.8, 2.2], scared: [0.92, 0.8, 2.4] };
const SPAN = 1.7;
/** q anındaki ruh halinin o ana dek sürdüğü süre (sn). */
function agedAt(a, q, moodAt) { const m = moodAt(a, q); let t0 = -9; for (const c of a.cuts ?? []) { if (c > q) break; if (moodAt(a, c - 1e-4) !== moodAt(a, c + 1e-4)) t0 = c; } return m === 'normal' ? 9 : q - t0; }

/** Ruh halinin şiddeti: `["mood", { "mood": "sad", "amount": 0.5 }]`; eylemden gelen ruh halinde 1. */
function amountAt(a, t, mood) { let k = 1; for (const [mt, v, n] of a.moods) if (t >= mt) k = v === mood ? n ?? 1 : 1; return k; }
/**
 * Tablonun t anındaki değeri: son SPAN saniyedeki bütün değişimler sırayla katlanır, böylece üst üste binen geçişler de sıçramaz.
 * lead: bu parça ne kadar önce davranır (kaş > göz > ağız > gövde), slow: sürenin çarpanı, over: hedefi aşma payı.
 */
function fold(T, a, t, moodAt, lead, slow, over = 0) {
  const tt = t + lead, of = (q) => { const m = moodAt(a, q), h = HOLD[m], k = amountAt(a, q, m) * (h ? 1 - (1 - h[0]) * ss(h[1], h[2], agedAt(a, q, moodAt) + tt - q) : 1), N = T.normal, M = T[m] ?? N; return M.map((v, i) => N[i] + (v - N[i]) * k); };
  let v = of(tt - SPAN);
  for (const tc of a.cuts ?? []) {
    if (tc <= tt - SPAN) continue; if (tc > tt) break;
    const M = moodAt(a, tc + 1e-4), L = moodAt(a, tc - 1e-4), u = clamp((tt - tc) / (Math.max(EASE[M] ?? 0.38, EASE[M] < 0.25 || L === M ? 0 : LEAVE[L] ?? 0) * slow)), k0 = u * u * (3 - 2 * u), k = k0 + over * Math.sin(Math.PI * k0) * (1 - k0), B = of(tc + 1e-4);
    v = v.map((x, i) => x + (B[i] - x) * k);
  }
  return v;
}

// ───────────────────────── Replik: kelimeler, vurgu, el hareketleri ─────────────────────────
const W = (s) => new Set(s.split(' '));
const SAID = {
  count: { one: 1, two: 2, three: 3, four: 4, five: 5, first: 1, second: 2, third: 3, bir: 1, iki: 2, 'üç': 3, 'dört': 4, 'beş': 5, uno: 1, dos: 2, tres: 3, eins: 1, zwei: 2, drei: 3 },
  heart: W('love loved heart thank thanks sorry miss seviyorum severim teşekkür teşekkürler özledim kalbim'),
  plead: W('please beg lütfen bitte'),
  stop: W('no never stop wait nope hayır asla dur olmaz bekle nein non'),
  shrug: W('maybe perhaps whatever dunno somehow belki bilmem neyse herhalde'),
  wide: W('big huge giant everything everyone everybody whole world enormous all büyük kocaman her herkes hepsi dünya dev'),
  small: W('small tiny little bit küçük minik ufacık minicik azıcık'),
  think: W('think wonder remember idea hmm hm acaba sanırım düşünüyorum hatırlıyorum'),
  point: W('there that look those orada şu işte bak şurada'),
  me: W("i i'm i'll i've me my mine myself ben benim bana beni"),
  you: W('you your yours sen senin sana seni siz sizin'),
  wave: W('hi hello hey bye goodbye welcome merhaba selam hoşçakal günaydın güle'),
};
const WEAK = W('the and but for with from this that was were are not have has had will would could into then than bir ve ile ama için gibi daha');
const RARE = { me: 0.45, you: 0.55, point: 0.75, think: 0.8, wide: 0.9 }; // sık geçen sözcükler her seferinde el kaldırtmaz
const LONG = { wave: 1.25, count: 1.0, think: 1.1, heart: 1.2, plead: 1.2, shrug: 1.0, ask: 1.0, wide: 1.0, bang: 0.85 }, KEEP = 0.75; // hareketin süresi (sn)
const PAY = (ch) => (ch === ' ' ? 0.6 : ch === ',' ? 1.2 : '.!?…'.includes(ch) ? 1.6 : 1);
const PLANS = new WeakMap();
// ── Konuşan elin biçimleri ──
// Replik sözcük öbeklerine bölünür; her öbekte el bir biçim alır (hazırlık), vurgulu sözcükte vurur, vurgular arasında biraz iner (geri çekilme). Aynı biçim art arda gelmez,
// ara sıra el dinlenir. Kişinin (seed) sevdiği iki üç biçim vardır. Eskiden bütün replik boyunca aynı el pozu donuk duruyordu.
// palm: açık avuç sunar, offer: iki avuç (öteki alçak ve geç), chop: elin kenarıyla vurur, pinch: başparmak-işaret inceliği, frame: iki el arasında bir şey tutar gibi, sweep: avuç aşağı yana süpürür, clasp: eller önde kavuşur, tick: işaret parmağı.
const FORMS = ['palm', 'offer', 'chop', 'pinch', 'frame', 'sweep', 'clasp', 'tick'], FORM_W = [1, 0.55, 0.75, 0.6, 0.75, 0.65, 0.4, 0.4];
const FORM_MOOD = { angry: [0.5, 0.5, 2.2, 0.6, 0.6, 1.2, 0.1, 2.0], sad: [1, 0.6, 0.2, 0.4, 0.4, 0.3, 2.5, 0.1], shy: [0.8, 0.3, 0.2, 0.6, 0.3, 0.2, 3, 0.1], scared: [0.8, 0.8, 0.3, 0.3, 0.5, 0.3, 2.2, 0.4], happy: [1.2, 1.4, 0.6, 0.8, 1.2, 1.2, 0.5, 0.6], proud: [1, 1, 1, 0.8, 1, 1.4, 0.4, 0.8] };
function phrasesOf(a, l, stress, marks, mood, seed) {
  const cuts = [l.start, ...marks.filter((m) => m.t > l.start + 0.5 && m.t < l.end - 0.6).map((m) => m.t + 0.05), l.end], out = [], M = FORM_MOOD[mood]; let last = -1;
  for (let i = 0; i < cuts.length - 1; i++) {
    const n = Math.max(1, Math.round((cuts[i + 1] - cuts[i]) / 1.9)); // uzun öbek ~1,9 sn'lik parçalara bölünür
    for (let j = 0; j < n; j++) {
      const p0 = lerp(cuts[i], cuts[i + 1], j / n), p1 = lerp(cuts[i], cuts[i + 1], (j + 1) / n), hit = stress.find((q) => q.t >= p0 + 0.1 && q.t < p1), id = out.length;
      if (id && (!hit || p1 - p0 < 0.7)) continue;
      const t0 = Math.max(p0 - 0.1, (hit?.t ?? p0 + 0.4) - 0.55); if (id && t0 < out[id - 1].t0 + 0.75) continue;
      if (id && last >= 0 && hash2(seed + 5, id * 2.7) < 0.2) { out.push({ t0, form: 'rest' }); last = -1; continue; } // arada el iner
      const W = FORMS.map((_, k) => (k === last ? 0 : FORM_W[k] * (0.15 + 1.7 * hash2(a.self + 1.3, k * 3.1) ** 2) * (M?.[k] ?? 1))); let x = hash2(seed + 2, id * 1.9 + 0.5) * W.reduce((u, v) => u + v, 0), k = 0; while (k < W.length - 1 && (x -= W[k]) > 0) k++;
      last = k; out.push({ t0, form: FORMS[k] });
    }
  }
  return out;
}
/** Repliğin planı: vurgulu kelimeler ve el hareketleri, saniye olarak. Aynı replik → aynı plan. */
function planOf(a, l, moodAt) {
  let P = PLANS.get(l); if (P) return P;
  const s = String(l.text ?? ''), len = l.end - l.start, total = [...s].reduce((n, ch) => n + PAY(ch), 0) || 1, at = (x) => l.start + (x / total) * len, words = [], marks = []; let x = 0, w = '', x0 = 0;
  for (const ch of `${s} `) { if (/[\p{L}\p{N}'’]/u.test(ch)) { if (!w) x0 = x; w += ch; } else { if (w) words.push({ w, k: w.toLowerCase().replace('’', "'"), t0: at(x0), t1: at(x) }); w = ''; if ('?!.,…'.includes(ch)) marks.push({ ch, t: at(x) }); } x += PAY(ch); }
  const next = (t) => marks.find((m) => m.t >= t - 0.01 && m.ch !== ',')?.ch ?? '.';
  const stress = words.map((q, i) => ({ t: (q.t0 + Math.min(q.t1, q.t0 + 0.22)) / 2, k: q.w.length > 1 && q.w === q.w.toUpperCase() && /\p{Lu}/u.test(q.w) ? 1 : WEAK.has(q.k) ? 0 : (i === words.length - 1 ? 0.8 : q.w.length >= 6 ? 0.75 : q.w.length >= 4 ? 0.55 : 0) + (next(q.t0) === '!' ? 0.2 : 0) })).filter((q) => q.k > 0);
  const seed = a.self + l.start * 1.7, hand = hash2(a.self + 9, 0.7) > 0.14 ? 1 : 0, side = hash2(seed, 0.4) > 0.22 ? hand : 1 - hand, all = []; // side: 1 sağ el, 0 sol; hand: kişinin baskın eli (çoğu insanda sağ), ara sıra öteki el konuşur
  words.forEach((q, i) => { for (const type in SAID) { const n = type === 'count' ? SAID.count[q.k] : SAID[type].has(q.k); if (!n) continue; if (q.k === 'bir' && words.length > 2 && !SAID.count[words[i + 1]?.k]) break; if (hash2(seed, i * 1.31 + 2) < (RARE[type] ?? 1)) all.push({ type, t: q.t0, n, pri: type === 'me' || type === 'you' ? 1 : 3 }); break; } });
  for (const m of marks) if (m.ch === '?') all.push({ type: 'ask', t: Math.max(l.start, m.t - 0.55), pri: 2 }); else if (m.ch === '!') all.push({ type: 'bang', t: Math.max(l.start, m.t - 0.5), pri: 2 });
  const busy = (t0, t1) => a.acts.some((q) => q.t0 < t1 && q.t1 > t0), gest = [];
  for (const g of all.sort((p, q) => q.pri - p.pri || p.t - q.t)) { const t0 = g.t - 0.22, t1 = Math.min(t0 + (LONG[g.type] ?? KEEP) + 0.3, l.end + 0.7); if (!busy(t0, t1) && !gest.some((q) => t0 < q.t1 - 0.32 && t1 - 0.32 > q.t0)) gest.push({ type: g.type, n: g.n, t0, t1, side, form: Math.floor(3 * hash2(a.self + 4, 0.9) + gest.length + 2 * hash2(seed, 6.1)) % 3 }); } // form: aynı ünlem ve soru her seferinde aynı kollarla oynanmaz
  gest.sort((p, q) => p.t0 - q.t0);
  P = { stress, gest, side, forms: len > 0.9 ? phrasesOf(a, l, stress, marks, moodAt(a, l.start + 0.05), seed) : [], long: len > 1.5, talk: len > 0.9 && !busy(l.start, l.end) ? 0.55 + 0.4 * hash2(seed, 3.3) : 0 }; PLANS.set(l, P); return P;
}

/**
 * Yanında olan bir şeye tepki (film.js → planReactions): startle irkilir (kaş ve kapak hemen, gövde ardından geri çekilir), düşen birineyse sonra kaygıyla öne eğilir; glad gülümser; notice yalnız kaşını kaldırır. Zirveye çabuk çıkar, ağır söner.
 */
function reactTo(g, t, { f, body, head, idle, say, sg, sleepy }) {
  const d = t - g.t0; if (d < 0 || t > g.t1 + 0.5) return; const A = g.amp * (sleepy ? 0.5 : 1), off = 1 - ss(g.t1 - 0.15, g.t1 + 0.45, t);
  if (g.type === 'startle') {
    const e = ss(0, 0.13, d) * (1 - ss(0.32, 1.0, d)) * off * A, b = ss(0.05, 0.30, d) * (1 - ss(0.45, 1.25, d)) * off * A, c = g.care ? ss(0.55, 1.15, d) * off * A : 0;
    f[2] += 0.75 * e + 0.85 * c; f[3] += 0.85 * e - 0.15 * c; f[4] += 0.40 * c; f[5] += 0.36 * e + 0.08 * c; f[6] -= 0.10 * e; f[0] -= (0.25 * e + 0.55 * c) * (f[0] > 0 ? 1.3 : 0.6); f[1] *= 1 - clamp(0.8 * (e + c)); f[11] += 0.15 * c; if (!say) f[7] = Math.max(f[7], 0.20 * e + 0.05 * c);
    head[0] -= 0.05 * b - 0.03 * c; head[2] += 0.05 * sg * c;
    body[0] += -0.12 * b + 0.07 * c; body[2] += 0.85 * b + 0.10 * c; body[4] += -0.05 * b + 0.045 * c; body[5] += 0.18 * b + 0.05 * c; body[8] += 0.18 * b;
    if (g.care && g.still) { const h = clamp(0.95 * ss(0.10, 0.46, d) * (1 - ss(0.75, 1.55, d)) * off * A), k = 1 - h; for (const m in idle) idle[m] *= k; idle.wow = (idle.wow ?? 0) + h; } // eller yarı kalkar: tutmak ister gibi
  } else if (g.type === 'glad') {
    const e = ss(0, 0.45, d) * off * clamp(A), up = (i, v) => { if (f[i] < v) f[i] = lerp(f[i], v, e); }; up(0, 0.85); up(1, 0.85); up(2, 0.20); up(3, 0.35); up(6, 0.42); if (!say) { up(7, 0.10); up(8, 0.40); up(9, 0.45); }
    head[2] += 0.05 * sg * e; head[0] -= 0.03 * e; body[1] += 0.03 * e; body[2] += 0.10 * e;
  } else { const e = ss(0, 0.22, d) * (1 - ss(0.6, 1.5, d)) * off * A; f[2] += 0.22 * e; f[3] += 0.38 * e; f[5] += 0.08 * e; }
}

const CALM = { sad: 0.45, sleepy: 0.25, shy: 0.55, scared: 0.6 }, LOUD = { angry: 1.12, wow: 1.1, happy: 1.06, sad: 0.82, sleepy: 0.7, shy: 0.78 };
/**
 * Oyuncunun t anındaki hâli. a: film.js'in derlenmiş oyuncusu, moodAt(a, t): ruh hali, p: o ana kadar kurulan poz (eylem ve kapak için).
 * Döner: { face: FACE sırasıyla sayılar, body: BODY sırasıyla sayılar, idle: { duruşun adı: pay }, say, gest, breath, head, blink, gaze }.
 */
export function personMind(a, t, moodAt, p, hush) {
  const age = a.spec.age ?? 'adult', kid = age === 'child' || age === 'toddler' ? 1 : 0, old = age === 'elder' ? 1 : 0, sd = a.self, mood = moodAt(a, t);
  // Kaş gözden, göz ağızdan, ağız gövdeden önce davranır.
  const br = fold(MOOD, a, t, moodAt, 0.09, 0.8, 0.35), ey = fold(MOOD, a, t, moodAt, 0.05, 0.9, 0.2), f = fold(MOOD, a, t, moodAt, 0, 1.1), body = fold(STAND, a, t, moodAt, -0.06, 1.5);
  for (const i of [2, 3, 4, 16]) f[i] = br[i]; for (const i of [5, 6, 12]) f[i] = ey[i];
  const sg = hash2(sd + 1.9, 6.3) < 0.5 ? -1 : 1; f[15] *= sg; f[16] *= sg; // yüz iki yanda eşit oynamaz; hangi yanın önde gittiği kişiye özgüdür
  // Dinlenen yüz de yaşar: kaş, dudak köşesi ve kapak ağır ağır kıpırdar.
  f[3] += 0.045 * Math.sin(t * 0.71 + sd) + 0.03 * Math.sin(t * 1.93 + sd * 2); f[0] += 0.035 * Math.sin(t * 0.53 + sd * 3); f[15] += 0.05 * Math.sin(t * 0.37 + sd * 5); f[6] += 0.03 * Math.sin(t * 0.9 + sd * 4);
  // Duruşa oturan el pozları: ruh halinin adı → pay (0–1).
  const idle = {}, tt = t - 0.05; { let left = 1; const cuts = (a.cuts ?? []).filter((c) => c <= tt && c > tt - SPAN); for (let i = cuts.length - 1; i >= 0; i--) { const m = moodAt(a, cuts[i] + 1e-4), k = left * ss(0, (EASE[m] ?? 0.38) * 1.6, tt - cuts[i]); idle[m] = (idle[m] ?? 0) + k * Math.min(1, amountAt(a, cuts[i] + 1e-4, m)); left -= k; } const m0 = moodAt(a, tt - SPAN); idle[m0] = (idle[m0] ?? 0) + left * Math.min(1, amountAt(a, tt - SPAN, m0)); }

  // ── Eylemin yüzü ──
  // Yüz koldan önce davranır: hareketten az önce değişir, kol daha inerken çözülmeye başlar.
  let ae = 0; for (const x of a.acts) { if (x.t0 - 0.2 > t) continue; const A = ACT_FACE[x.type]; if (!A || t > x.t1 + 0.3) continue; const k = 0.85 * ss(x.t0 - 0.13, x.t0 + 0.15, t) * (1 - ss(x.t1 - 0.34, x.t1 + 0.06, t)); if (k > 0) { ae = Math.max(ae, k); for (let i = 0; i < f.length; i++) f[i] = lerp(f[i], A[i], k); } }
  // ── Konuşma ──
  let say = null, breath = 0, talk = 0, loud = 0; const gest = [], head = [0, 0, 0];
  for (const l of a.lines) {
    if (t < l.start - 0.7 || t > l.end + 0.9) continue; const P = planOf(a, l, moodAt), env = clamp(l.mouth(t)), on = ss(l.start - 0.05, l.start + 0.12, t) * (1 - ss(l.end - 0.05, l.end + 0.22, t));
    // Uzun replikten önce nefes alınır: göğüs kalkar, ağız aralanır; replik boyunca yavaşça boşalır.
    if (P.long) { const inh = bell(l.start - 0.48, l.start - 0.10, l.start + 0.25, t); breath += 2.4 * inh - 0.7 * ss(l.start, l.end, t) * (1 - ss(l.end, l.end + 0.6, t)); f[7] = Math.max(f[7], 0.10 * inh); head[0] -= 0.030 * inh; f[3] += 0.12 * inh; }
    for (const q of P.stress) { const k = q.k * bell(q.t - 0.13, q.t + 0.02, q.t + 0.34, t); loud = Math.max(loud, k); }
    if (on > talk) { talk = on; if (l.track) {
      const X = (q) => ((q - l.start) / (l.end - l.start)) * l.track.total, x = X(t), S = mouthShape(l.track, x, [0, 0, 0, 0]), N = mouthShape(l.track, X(t + 0.075), [0, 0, 0, 0]), B = mouthShape(l.track, X(t - 0.04), [0, 0, 0, 0]);
      // Dudak kapanışı (m, b, p) ve diş–dudak (f, v) çeneden ayrı: çene ağırdır, dudaklar çabuktur.
      let seal = 0, fv = 0; l.track.segs.forEach((g, i) => { const d = Math.abs(x - l.track.at[i]); if (d < 1.1 && (g.v === 'MBP' || g.v === 'FV')) { const k = 1 - ss(0.35, 1.05, d); if (g.v === 'MBP') seal = Math.max(seal, k); else fv = Math.max(fv, k); } });
      const vol = (l.file ? Math.pow(env, 0.6) : 0.55 + 0.45 * env); say = { on, open: 0.25 * B[0] + 0.45 * S[0] + 0.30 * N[0], vol, wide: 0.45 * S[1] + 0.55 * N[1], teeth: S[2], tongue: S[3], seal, fv };
    } }
    for (const g of P.gest) if (t > g.t0 && t < g.t1) { const sp = old ? 1.35 : kid ? 0.85 : 1; const far = g.type === 'think' || g.type === 'wave' || g.type === 'count' ? 0.40 : 0.28 /* yukarı kalkan elin yolu uzundur */, env2 = (x) => ss(g.t0, g.t0 + far * sp, x) * (1 - ss(g.t1 - 0.36 * sp, g.t1, x)); gest.push({ ...g, e: env2(t), e2: env2(Math.min(t - 0.08, g.t1)) * (1 - ss(g.t1 - 0.14, g.t1, t)), hit: bell(0.06, 0.24, 0.44, (t - g.t0) / sp), d: t - g.t0 }); } // e2: öteki el biraz geç kalkar, iki kol ayna gibi oynamaz; hit: vuruştan önce el az kalkar
    // Konuşan el: replik boyunca bel hizasında kalkık durur, vurgularda aşağı vurur.
    const up = ss(l.start + 0.05, l.start + 0.45, t) * (1 - ss(l.end - 0.1, l.end + 0.5, t)); if (P.talk && up > 0) {
      const sp = old ? 1.3 : kid ? 0.9 : 1, forms = []; let rest = 0, act = 1;
      for (const f of P.forms) { if (t < f.t0) break; const k = ss(f.t0, f.t0 + 0.44 * sp, t); rest = lerp(rest, f.form === 'rest' ? 1 : 0, k); forms.push({ form: f.form, k, k2: ss(f.t0 + 0.11, f.t0 + 0.60 * sp, t), d: t - f.t0 }); }
      for (const q of P.stress) act *= 1 - Math.min(1, q.k + 0.25) * bell(q.t - 0.42, q.t - 0.04, q.t + 0.95, t); // vurgudan önce el yükselir, sonra yavaşça iner
      const e = up * P.talk * (1 - 0.88 * rest) * (0.70 + 0.30 * (1 - act)) * (CALM[mood] ?? 1) * (old ? 0.85 : 1); if (e > 0) gest.unshift({ type: 'talk', side: P.side, e, d: t - l.start, forms: forms.slice(-3) });
    }
    head[2] += on * 0.035 * Math.sin((t - l.start) * 1.9 + sd); head[1] += on * 0.040 * Math.sin((t - l.start) * 1.3 + sd * 2);
  }
  if (!gest.length && !p.act && !p.after && (mood === 'normal' || mood === 'happy' || mood === 'curious')) { const q = fidget(a, t, kid, hush); if (q) gest.push(q); }
  if (say) { say.vol *= (0.80 + 0.34 * loud) * (LOUD[mood] ?? 1); say.stress = loud; }
  f[2] += 0.20 * loud; f[3] += 0.30 * loud; f[5] += 0.07 * loud; head[0] += 0.045 * loud * (kid ? 1.3 : 1); // vurgulu hecede kaş kalkar, baş iner
  for (const g of a.gest) { if (t < g.t0 || t > g.t1) continue; const e = ss(g.t0, g.t0 + 0.17, t) * (1 - ss(g.t1 - 0.3, g.t1, t)); // cümlenin tonu kaşta
    if (g.type === 'ask') { f[2] += 0.55 * e; f[3] += 0.62 * e; f[16] += 0.22 * e * (g.side ?? 1); f[5] += 0.06 * e; } else if (g.type === 'bang') { const ang = mood === 'angry'; f[2] += (ang ? -0.2 : 0.4) * e; f[3] += (ang ? 0.1 : 0.45) * e; f[5] += 0.10 * e; } else if (g.type === 'no') { f[4] += 0.35 * e; f[2] -= 0.18 * e; } else if (g.type === 'hmm') { f[16] += 0.35 * e; f[4] += 0.25 * e; f[15] += 0.25 * e; } else if (g.type === 'hi') { f[2] += 0.35 * e; f[3] += 0.45 * e; f[0] += 0.4 * e * (1 - Math.max(0, f[0])); f[1] += 0.35 * e; } }
  // Uzun bir repliği dinleyen, ellerini de unutmaz: kişiye göre önünde kavuşturur ya da elini çenesine götürür; her zaman değil.
  for (const g of a.react) if (g.type === 'listen' && g.t1 - g.t0 > 2.6 && t > g.t0 && t < g.t1 + 0.7) { const h = hash2(sd + 2.2, g.t0), T1 = Math.min(g.t1, g.t0 + 3.4 + 3 * hash2(sd + 8, g.t0)) /* uzun sözde de bir duruş sonuna kadar tutulmaz */, k = ss(g.t0 + 0.4 + 1.1 * h, g.t0 + 1.2 + 1.1 * h, t) * (1 - ss(T1 - 0.15, T1 + 0.6, t)), like = hash2(sd + 6, 1.1), hip = !kid && like > 0.78 && !a.spec.aid; if (k > 0 && h < 0.72 && hip) gest.unshift({ type: 'idle', kind: 'hip', side: hash2(sd + 4, 2.2) < 0.6 ? 1 : 0, e: k, e2: k, d: t - g.t0 }); else if (k > 0 && h < 0.72) { const chin = !(like < 0.45 || kid), late = ss(g.t0 + 0.55 + 1.1 * h, g.t0 + 1.35 + 1.1 * h, t) * (1 - ss(T1 - 0.2, T1 + 0.55, t)); gest.unshift({ type: 'talk', side: 1, e: 1, d: t - g.t0, still: true, forms: chin ? [{ form: 'frame', k: ss(0, 0.55, k), k2: ss(0, 0.55, late), d: 0 }, { form: 'chin', k: ss(0.35, 1, k), k2: ss(0.35, 1, late), d: 0 }] /* el, göğsün önünden geçerek çeneye çıkar */ : [{ form: 'clasp', k, k2: late, d: 0 }] }); } }
  for (const g of a.react) { if (t < g.t0 || t > g.t1) continue; const e = ss(g.t0, g.t0 + 0.2, t) * (1 - ss(g.t1 - 0.3, g.t1, t)) * (g.amp ?? 1); if (g.type === 'listen') { f[3] += 0.12 * e; f[6] += 0.05 * e; } else if (g.type === 'tilt') { f[3] += 0.35 * e; f[2] += 0.25 * e; } else if (g.type === 'perk') { f[2] += 0.45 * e; f[3] += 0.5 * e; f[5] += 0.10 * e; } }

  for (const g of a.react) if (g.type === 'startle' || g.type === 'glad' || g.type === 'notice') reactTo(g, t, { f, body, head, idle, say, sg, sleepy: mood === 'sleepy' }); // yanında olana tepki

  // ── Göz ──
  // Kırpma sıklığı ruh haline uyar: kızgın ve şaşkın az kırpar, utangaç sık; uykulu ve üzgünün kapağı ağır iner.
  const drow = idle.sleepy ?? 0, slow = 1 + 1.6 * drow + 0.7 * (idle.sad ?? 0); let blink = 0;
  const lid = (d) => (d < 0 ? 0 : d < 0.06 * slow ? ss(0, 0.06 * slow, d) : 1 - ss(0.075 * slow, 0.20 * slow, d));
  for (const b of a.blinks ?? []) { if (b > t) break; if (t - b < 0.6 && !(mood === 'angry' && hash2(sd, b) < 0.55)) blink = Math.max(blink, lid(t - b)); }
  if (mood === 'shy' || mood === 'scared') { const q = t / 1.15 + sd, k = Math.floor(q); blink = Math.max(blink, hash2(sd + 4, k) > 0.45 ? lid((q - k) * 1.15 - 0.5 * hash2(sd, k)) : 0); }
  if (drow > 0) { const q = t / 3.4 + sd, k = Math.floor(q), d = (q - k) * 3.4, n = bell(0.25, 1.25, 1.62, d); blink = Math.max(blink, drow * 0.92 * bell(0.2, 1.0, 1.35, d)); head[0] += drow * (0.19 * n - 0.06 * bell(1.38, 1.66, 2.3, d)); f[3] += 0.35 * drow * bell(1.3, 1.5, 2.2, d); f[7] = Math.max(f[7], 0.10 * drow * n * (say ? 0 : 1)); } // gözler kapanır, baş göğse düşer, irkilip toparlanır: kaşlar kalkar, göz kapağı arkadan gelir
  const gaze = [0, 0]; { const n = idle.scared ?? 0; if (n > 0) { const s = saccade(sd + 7, t * 1.9); gaze[0] += s[0] * 2.2 * n; gaze[1] += s[1] * 1.6 * n; } gaze[1] += 0.28 * (idle.sad ?? 0) * (0.6 + 0.4 * Math.sin(t * 0.6 + sd));
    if (idle.shy > 0) { const q = t / 2.7 + sd * 0.7, k = Math.floor(q), up = bell(0.15, 0.32, 0.95, (q - k) * 2.7 - 0.6 * hash2(sd + 2, k)), e = idle.shy * (1 - 0.9 * up) * (1 - 0.6 * talk); gaze[0] += 0.55 * sg * e; gaze[1] += 0.55 * e; head[0] += 0.05 * e; head[1] += 0.13 * sg * e; } // utangaç, gözünü kaçırır; arada bir kaçamak bakar
    if (idle.happy > 0) head[2] += idle.happy * (0.055 * sg + 0.030 * Math.sin(t * 1.6 + sd)); // sevinen başını hafifçe yana yatırır, tartar
    if (idle.angry > 0) gaze[1] -= 0.30 * idle.angry; if (idle.proud > 0) gaze[1] += 0.22 * idle.proud; // öfkeli başını eğip kaşlarının altından, gururlu çenesini kaldırıp burnunun üstünden bakar
    if (idle.disgusted > 0) { head[1] += 0.10 * sg * idle.disgusted; gaze[0] -= 0.28 * sg * idle.disgusted; } // tiksinen başını çevirir, gözü yan yan kalır
    if (p.act?.meet) { gaze[1] += 0.38 * (p.act.env ?? 0); head[0] += 0.22 * (p.act.env ?? 0); } } // el değiştiren eşyaya bakılır
  return { face: f, body, idle, say, gest, breath, head, blink, gaze, kid, old, loud, mood };
}
