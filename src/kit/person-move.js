// İnsanın hareket dili: kişiye özgü alışkanlıklar (persona), hareketin zamanı (hazırlık, vuruş, tutuş, geri çekilme) ve gövdenin harekete katılması.
// person-body.js → solve her karede buradan okur. Saf: yalnız tohuma, eylemin başı ile sonuna ve zamana bağlıdır.
import { mulberry32 } from 'vithree';
import { hash2 } from './motion.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, bell = (a, b, c, x) => ss(a, b, x) * (1 - ss(b, c, x));

/** Kimsenin alışkanlığı yoksa: ortalama insan. */
export const PLAIN = { arm: [1, 1], wide: 0, chest: 0, neck: 0, sway: 1, yaw: 1, toe: [0, 0], size: 1, tempo: 1, ph: 0, sit: 0, side: 1 };
/**
 * Kişinin yürüyüşü ve duruşu: iki kolu eşit sallanmaz (gerçekte sol kol çoğu insanda biraz daha çok), ayaklarını kendine göre geniş ya da dar basar,
 * göğsü açık ya da düşüktür, hareketleri büyük ya da küçük, çabuk ya da ağırdır. seed: 32 bitlik sayı.
 */
export function personaOf(seed) {
  const R = mulberry32((Math.imul(seed >>> 0, 2246822519) + 91) >>> 0), r = (a, b) => a + (b - a) * R(), as = r(-0.14, 0.20), amp = r(0.84, 1.14);
  return { arm: [amp * (1 + as), amp * (1 - as)], wide: r(-0.05, 0.13), chest: r(-0.035, 0.05), neck: r(-0.003, 0.011), sway: r(0.75, 1.3), yaw: r(0.8, 1.25), toe: [r(-0.05, 0.08), r(-0.05, 0.08)], size: r(0.88, 1.12), tempo: r(0.92, 1.12), ph: r(0, 6.28), sit: r(-0.04, 0.10), side: R() < 0.5 ? -1 : 1 };
}
/** Kişinin temposu: yürüme hızının çarpanı (0,955–1,045). */
export const paceOf = (seed) => 0.955 + 0.09 * hash2((seed >>> 0) % 9973, 3.7);

// Eylem → [kalkış, dönüş, kesmeden sonraya taşan pay, eklemler arası gecikme] (sn). Üst kol önce, ön kol sonra, el en son davranır: kalkarken el alçaktan ve dışarıdan gelir,
// inerken dirsek önce düşer, el yukarıda kalıp ardından süzülür. Gidiş ile dönüş böylece ayrı yaylar çizer.
const TIME = { wave: [0.44, 0.52, 0.20, 0.055], point: [0.38, 0.52, 0.20, 0.06], shrug: [0.30, 0.46, 0.16, 0.055], think: [0.52, 0.56, 0.24, 0.06], facepalm: [0.44, 0.58, 0.22, 0.05], clap: [0.20, 0.44, 0.22, 0.015], laugh: [0.38, 0.58, 0.20, 0.05], surprise: [0.20, 0.62, 0.24, 0.022], shiver: [0.38, 0.52, 0.20, 0.04], cheer: [0.36, 0.52, 0.18, 0.04], stretch: [0.62, 0.62, 0.16, 0.06], yawn: [0.66, 0.56, -0.12, 0.05] };
/** Bu dosyanın zamanladığı eylemler; film.js bittikten sonra da kısa bir süre (AFTER_T) `p.after` olarak bildirir: kol, sıradaki harekete ya da dinlenmeye buradan akar. */
export const TIMED = new Set(Object.keys(TIME)), AFTER_T = 0.5;
/**
 * Eylemin t anındaki ağırlıkları. act: { type, t0, t1, u, env, arm }. Döner: { type, act, tau, u, b: gövde, K: [üst kol, ön kol, el], arm }.
 * Eylemin süresi bilinmiyorsa (elle verilen poz) hepsi env'dir. rush: hareketin hızı, tail: bitişten sonraya taşma (bastonluda 0).
 */
export function playOf(act, t, who = PLAIN, tail = 1) {
  const T = TIME[act.type]; if (!T || act.t1 == null) return { type: act.type, act, tau: (act.u ?? 0) * 1.2, u: act.u ?? 0, b: act.env ?? 0, K: [act.env ?? 0, act.env ?? 0, act.env ?? 0], arm: act.arm, len: 1.2 };
  const len = act.t1 - act.t0, A = Math.min(T[0] * (act.type === 'clap' ? 1 : who.tempo), 0.42 * len), R = Math.min(T[1] * who.tempo, 0.5 * len), end = act.t1 + (T[2] > 0 ? T[2] * tail : T[2]), L = Math.min(T[3], 0.06 * len), tau = t - act.t0;
  const E = (d) => ss(0, A, tau - d) * (1 - ss(end - R - act.t0, end - act.t0, tau - d * (tail ? 1 : 0)));
  return { type: act.type, act, tau, u: clamp(tau / len), len, b: ss(0, 0.85 * A, tau) * (1 - ss(end - R - act.t0 - 0.06, end - act.t0, tau)), K: [E(0), E(L), E(2 * L)], arm: act.arm };
}

/** Gövdenin toplanan payı: p öne eğilme, y göğsün dönmesi, r yana yatma (+ sağa), up / fw omuzların kalkması ve öne gelmesi [sol, sağ], x ağırlık (+ sola), hp / hy / hr baş, kn dizler. */
export const still = () => ({ p: 0, y: 0, r: 0, up: [0, 0], fw: [0, 0], x: 0, hp: 0, hy: 0, hr: 0, kn: 0 });
/** Eylemin gövdesi: kol tek başına oynamaz. s: hareketi yapan kol (1 sol, −1 sağ). Q'ya ekler. */
export function joinBody(Q, q, s) {
  const k = q.b, t = q.tau, i = s > 0 ? 0 : 1, both = (a, v) => { a[0] += v; a[1] += v; }; if (k <= 0) return;
  switch (q.type) {
    case 'wave': Q.fw[i] += 0.3 * k; Q.x -= 0.6 * s * k; Q.hr -= 0.03 * s * k; Q.y -= 0.05 * s * k; break;
    case 'point': Q.y -= 0.17 * s * k; Q.p += 0.035 * k; Q.x += 0.55 * s * k; Q.fw[i] += 1.0 * k; Q.up[i] += 0.35 * k; Q.hp += 0.03 * bell(0.1, 0.4, 0.9, t); break;
    case 'think': Q.x -= 0.95 * s * k; Q.p += 0.05 * k; Q.y -= 0.05 * s * k; Q.up[i] += 0.25 * k; Q.hp += (0.05 + 0.025 * Math.sin(t * 1.3)) * k; Q.hy += 0.05 * Math.sin(t * 0.9 + 0.5) * k; break;
    case 'shrug': { const a = bell(0, 0.34, 1.6 * Math.max(0.6, q.len), t); Q.p += 0.035 * k; Q.hp += 0.07 * a * k; Q.x -= 0.45 * s * k; Q.y += 0.04 * s * k; break; }
    case 'clap': Q.p += 0.05 * k + 0.018 * (0.5 - 0.5 * Math.cos(q.u * Math.PI * 6)) * k; both(Q.fw, 0.5 * k); Q.hp += 0.03 * (0.5 - 0.5 * Math.cos(q.u * Math.PI * 6)) * k; Q.x += 0.4 * s * k; break;
    case 'laugh': { // önce baş geriye gider, sonra gövde öne katlanır; sarsıntı bir iki soluktan sonra sönerek yeniden gelir
      const back = bell(0, 0.24, 0.7, t), fold = ss(0.3, 0.85, t) * k, puff = (0.55 + 0.45 * Math.cos(t * 4.1)) * k, sh = Math.sin(t * 29) * puff;
      Q.p += -0.10 * back + 0.17 * fold + 0.016 * sh; both(Q.up, 0.7 * k + 0.55 * sh); Q.hp += -0.13 * back + 0.10 * fold; Q.hr += 0.05 * Math.sin(t * 2.3) * k; Q.y += 0.06 * Math.sin(t * 2.0) * k; Q.kn += 0.10 * fold; Q.x += 0.7 * s * k * Math.cos(t * 1.2); break; }
    case 'facepalm': { const h = ss(0.35, 0.7, t) * k; Q.hp += -0.10 * bell(0, 0.16, 0.42, t) + 0.06 * h; Q.hy += 0.075 * Math.sin((t - 0.6) * 6.2) * ss(0.6, 0.9, t) * k; Q.p += 0.11 * h; Q.x -= 0.75 * s * k; both(Q.up, -0.5 * h); Q.fw[i] += 0.6 * k; break; }
    case 'surprise': { const d = Math.exp(-3.2 * Math.max(0, t - 0.16)); Q.p -= (0.05 + 0.10 * d) * k; both(Q.up, (0.55 + 1.0 * d) * k); Q.hp -= (0.02 + 0.05 * d) * k; Q.kn += 0.20 * d * k; Q.x -= 0.8 * s * k; Q.y += 0.07 * s * k; break; }
    case 'stretch': { const w = Math.sin(Math.PI * clamp((t - 0.35) / Math.max(0.8, q.len - 0.7))); Q.r += 0.13 * s * w * k; Q.p -= 0.05 * k; Q.up[i] += 3.0 * k; Q.up[1 - i] += 1.3 * k; Q.hr += 0.07 * s * w * k; Q.y += 0.07 * s * w * k; break; }
    case 'yawn': both(Q.up, 0.9 * k - 0.8 * bell(q.len * 0.62, q.len * 0.85, q.len, t)); Q.p += -0.05 * k + 0.09 * bell(q.len * 0.62, q.len * 0.86, q.len, t); Q.x -= 0.6 * s * k; Q.fw[i] += 0.4 * k; break;
    case 'shiver': Q.p += 0.10 * k; Q.kn += 0.30 * k; both(Q.up, 1.1 * k + 0.15 * Math.sin(t * 37) * k); both(Q.fw, 0.8 * k); Q.hp += 0.04 * k; Q.hy += 0.02 * Math.sin(t * 31) * k; break;
    case 'dance': { const b = q.act.beat ?? 0, c = Math.cos(Math.PI * (b - 0.14)), d = Math.cos(2 * Math.PI * b); Q.r -= 0.055 * c * k; Q.y += 0.20 * Math.cos(Math.PI * (b - 0.3)) * k; Q.p += (0.05 + 0.025 * d) * k; Q.up[0] += 0.5 * (0.5 - 0.5 * c) * k; Q.up[1] += 0.5 * (0.5 + 0.5 * c) * k; break; } // göğüs kalçanın ardından gelir, omuzlar sırayla kalkar
    case 'cheer': Q.p -= 0.05 * k; both(Q.up, 1.7 * k); Q.hp -= 0.08 * k; Q.r += 0.05 * Math.sin(t * 5.2) * k; break;
    default:
  }
}
/** Konuşan elin gövdesi: gösteren omuz öne gelir, göğüs az döner, vurguda gövde iner. e: jestin payı, s: el (1 sol, −1 sağ). */
export function joinTalk(Q, g, e, loud) {
  const s = g.side ? -1 : 1, i = g.side ? 1 : 0, two = g.type === 'heart' || g.type === 'plead' || g.type === 'shrug' || g.type === 'wide';
  if (g.type === 'idle') { if (g.kind === 'twist') { Q.y += 0.24 * Math.sin(g.d * 2.6) * e; Q.hy -= 0.10 * Math.sin(g.d * 2.6) * e; } else if (g.kind === 'neck') { Q.hp += 0.09 * e; Q.hr += 0.05 * s * e; Q.up[i] += 0.4 * e; Q.y += 0.05 * s * e; } else if (g.kind === 'cuff') { Q.hp += 0.16 * e; Q.p += 0.03 * e; Q.fw[i] += 0.4 * e; } else if (g.kind === 'hip') Q.x -= 0.5 * s * e; return; }
  const u = g.still ? 0.3 : 1; if (!two) { Q.y -= 0.075 * s * e * u; Q.r += 0.018 * s * e * u; Q.x += 0.25 * s * e * u; }
  Q.fw[i] += 0.55 * e * u; Q.up[i] += 0.22 * e * u; if (two) { Q.fw[1 - i] += 0.4 * e; Q.up[1 - i] += 0.2 * e; } Q.p += (0.012 + 0.030 * loud) * e * u;
}

// ── Yola çıkış ve duruş ──
/** Kişinin kalkış ve duruş ölçüleri: slow zamanı (yaşlı, iri, yorgun ağır; çocuk çabuk), amp gövdenin ne kadar savrulduğu (yeni yürüyen sallanır, yaşlı kendini tutar), sag durunca omuzların çöküşü. Saf. */
export function startOf(spec, who, mood) {
  const age = spec.age ?? 'adult', low = mood === 'sleepy' || mood === 'sad' || mood === 'shy', big = spec.build === 'heavy' || spec.build === 'sturdy';
  return { slow: ({ elder: 1.35, teen: 0.95, child: 0.82, toddler: 0.74 }[age] ?? 1) * (big ? 1.14 : 1) * (low ? 1.25 : mood === 'happy' || mood === 'angry' ? 0.9 : 1) / who.tempo, amp: ({ elder: 0.7, child: 1.15, toddler: 1.5 }[age] ?? 1) * (low ? 0.75 : mood === 'happy' ? 1.2 : mood === 'proud' ? 0.7 : 1) * who.size, sag: mood === 'sleepy' ? 1 : mood === 'sad' ? 0.6 : age === 'elder' ? 0.45 : 0 };
}
/**
 * Bir yürüyüşün gövdeye verdiği pay, t anında: önce ağırlık topuğa gider, gövde öne düşer ve adım onu yakalar; dururken geriye yaslanır, ayaklar durunca gövde ve kollar bir süre daha gider, sönerek oturur.
 * go, end: gövdenin yola çıktığı ve durduğu an, ramp: hızlanma süresi (sn), v: hızın payı (1 olağan), ph: son faz (hangi kol önde), run; out: ayakların durma süresi (sn), now: o anki faz, G: yürüyüş tarzı, few: bir iki adımlık yer değiştirme (kollar hiç sallanmamıştır); K: startOf. Döner: { lean (+ öne), head (+ aşağı), arm: [sol, sağ] (− öne), kn: dizler, carry: kalçanın ayakların önünde gitme payı, low: duran kişinin henüz inmemiş kollarının payı } ya da null.
 */
export function moveBody({ go, end, ramp, v, ph, now, run, out, G, few }, t, K) {
  const s = K.slow, a = t - go, b = t - end; if (a < -0.5 * s || b > 2.6 * s) return null;
  const A = K.amp * (0.45 + 0.55 * v) * (run ? 1.7 : 1), Tr = Math.max(0.3, ramp);
  let lean = A * (-0.045 * bell(-0.46 * s, -0.24 * s, 0.02, a) + 0.085 * bell(-0.20 * s, 0.14 * s, Tr + 0.15, a) - 0.075 * bell(-Tr - 0.1, -0.3 * Tr, 0.06, b)), head = A * (-0.035 * bell(-0.4 * s, -0.1 * s, 0.35 * s, a)), kn = A * (0.10 * bell(-0.34 * s, -0.10 * s, 0.1 * s, a)), arm = [0, 0];
  if (b > -out && !few) { // ayakların payı bitişte çabuk söner; gövdenin eğimi ve kolların salınımı onunla birlikte kesilmez, ağır ağır söner
    const off = (T) => 1 - ss(-out, T, b), left = off(0.42 * s) - off(0), th = Math.sin((b < 0 ? now : ph) - 0.35) * Math.min(G.arm, 0.95) * 0.62 * Math.min(1, v) * (run ? 0.6 : 1) * (1 - 0.3 * K.sag);
    lean += (G.lean + 0.05) * left; arm = [-th * left, th * left];
  }
  if (b > 0) {
    const w = 5.4 / s, z = 2.3 / s, d = (q, w1, z1) => (q > 0 ? Math.exp(-z1 * q) * Math.sin(w1 * q) * ss(0, 0.12, q) : 0), f = Math.cos(ph - 0.35) >= 0 ? 1 : -1; // gövde önce, baş ve kollar ardından: her biri kendi sarkacıyla
    lean += A * 0.062 * d(b, w, z) + 0.05 * K.sag * ss(0.2, 1.3 * s, b) * (1 - ss(1.5 * s, 2.6 * s, b)); head += A * 0.050 * d(b - 0.10 * s, w * 0.95, z); kn += A * 0.09 * bell(0, 0.16 * s, 0.6 * s, b);
    const q = A * d(b - 0.04, w * 1.12, z * 0.9); arm[0] += (-0.16 * f - 0.10) * q; arm[1] += (0.16 * f - 0.10) * q * 0.9;
  }
  return { lean, head, arm, kn, carry: ss(-0.14 * s, 0.34 * s, a) * (1 - ss(-out - 0.1, 0.42 * s, b)), low: b > -out && !run && !few ? 1 - ss(-out, 0.75 * s, b) : 0 };
}

// ── Boş duranın arada bir yaptığı şey ──
// 8 saniyelik dilimlerin üçte birinde, kimse konuşmuyorken ve kişinin işi yokken: enseye dokunur, kolunu düzeltir, elini beline koyar; çocuk olduğu yerde iki yana döner.
const BEAT = 8;
/** t anındaki boş el hareketi ya da null: { type: 'idle', kind, side, e, e2, d }. hush: [[başlangıç, bitiş], …] sahnedeki bütün replikler. */
export function fidget(a, t, kid, hush = []) {
  if (a.spec.stance || a.spec.aid) return null;
  const sd = a.self + 0.37, q = t / BEAT + hash2(sd, 5.5), k = Math.floor(q); if (hash2(sd + 1, k * 1.7) > 0.36) return null;
  const kinds = kid ? ['twist', 'neck', 'twist'] : ['neck', 'cuff', 'hip', hash2(sd, 9.1) < 0.5 ? 'cuff' : 'hip'], kind = kinds[Math.floor(hash2(sd + 2, k * 2.3) * kinds.length) % kinds.length], len = kind === 'hip' ? 4.4 : kind === 'twist' ? 3.2 : 3.4, t0 = (k - hash2(sd, 5.5)) * BEAT + (BEAT - len) * hash2(sd + 3, k * 0.9), t1 = t0 + len;
  if (t < t0 || t > t1) return null;
  const hit = (b0, b1) => b0 < t1 + 0.35 && b1 > t0 - 0.5;
  if (a.acts.some((x) => hit(x.t0, x.t1)) || a.moves.some((m) => hit(m.t0, m.t1)) || a.sits.some(([s]) => hit(s - 0.2, s + 1.2)) || (a.holds ?? []).some(([s]) => hit(s - 0.3, s + 0.6)) || (a.naps ?? []).some((b) => hit(b.t0, b.t1)) || (a.cuts ?? []).some((c) => hit(c, c + 0.8)) || hush.some(([s, e]) => hit(s, e))) return null;
  const env = (d) => ss(0, 0.95, t - t0 - d) * (1 - ss(len - 1.15, len - 0.12, t - t0 - d)); return { type: 'idle', kind, side: hash2(sd + 4, k) < 0.6 ? 1 : 0, e: env(0), e2: env(0.1), d: t - t0 };
}
