// İki ayaklı çizgi karakterin oyunculuğu: kol hareketine gövdenin katılması (hazırlık, doruk, toparlanma) ve devrilme.
// film.js → poseBase her karede çağırır. Saf: yalnız eylemin zamanına ve oyuncunun kendi ölçülerine (ownActing) bağlıdır. İnsanınki: person-move.js → joinBody.
import { hash2 } from './motion.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, bell = (a, b, c, x) => ss(a, b, x) * (1 - ss(b, c, x)), lerp = (a, b, t) => a + (b - a) * t;

/** Ruh halinin harekete verdiği büyüklük: üzgün, uykulu ve utangaç küçük oynar; mutlu ve şaşkın büyük. */
export const MOOD_SIZE = { happy: 1.15, wow: 1.1, angry: 1.1, proud: 1.05, sad: 0.7, sleepy: 0.68, shy: 0.72, scared: 0.85, disgusted: 0.9 };
/** Oyuncunun kendine özgü ölçüleri: size hareketinin büyüklüğü, side hangi yana yattığı, ph salınımlarının fazı. own: film.js'teki a.own. */
export const ownActing = (own, mood) => ({ size: (0.84 + 0.34 * hash2(own, 8.3)) * (MOOD_SIZE[mood] ?? 1), side: hash2(own, 2.9) < 0.5 ? -1 : 1, ph: 6.28 * hash2(own, 4.1) });
/** Gövdesi burada oynanan eylemler. surprise, cheer ve dance'in gövdesi film.js'tedir. */
export const TOON_ACTS = new Set(['wave', 'clap', 'think', 'shrug', 'facepalm', 'laugh', 'shiver', 'yawn', 'stretch']);

/**
 * Eylemin gövdesi p'ye eklenir. tau: eylemin başından beri geçen süre, len: süresi (sn), o: ownActing, s: oynayan kol (1 sol, −1 sağ), up: ayakta olma payı.
 * tilt + sağa (−x), weight + sol bacağa; chest: göğsün leğene göre dönmesi.
 */
export function toonBody(p, type, tau, len, o, s, up) {
  const g = o.size, u = clamp(tau / len), k = ss(0.04, Math.min(0.42, 0.34 * len), tau) * (1 - ss(len - Math.min(0.46, 0.34 * len), len, tau)), A = Math.min(1, len / 1.1), w = bell(0, 0.13 * A, 0.34 * A, tau), r = bell(len - 0.46 * A, len - 0.20 * A, len, tau), d = o.side;
  const press = (v) => { p.squash *= 1 - v * (0.35 + 0.65 * up); }, load = (x, e) => { p.weight = lerp(p.weight ?? 0, clamp(x, -1, 1), e * up); };
  switch (type) {
    case 'wave': { const q = Math.sin(u * Math.PI * 7 - 0.7); press(g * (0.065 * w - 0.02 * k + 0.022 * q * k + 0.035 * r)); load(-0.85 * s, k); p.tilt += s * g * (-0.05 * w + (0.075 + 0.035 * q) * k); p.chest = (p.chest ?? 0) - 0.14 * s * g * k; p.headTilt -= 0.05 * s * g * q * k; p.headPitch += 0.07 * g * (w + r) - 0.05 * k; break; }
    case 'clap': { const hit = (0.5 - 0.5 * Math.cos(u * Math.PI * 6)) ** 2, sw = Math.sin(u * Math.PI * 3 + 0.4) * d; press(g * (0.05 * w + (0.055 * hit - 0.02) * k + 0.03 * r)); load(0.8 * sw, k); p.lean += g * (-0.05 * w + (0.05 + 0.06 * hit) * k); p.tilt -= 0.07 * g * sw * k; p.headPitch += g * (0.09 * hit - 0.06) * k; p.headTilt -= 0.08 * g * sw * k; break; }
    case 'think': { // ağırlık bir kalçaya çöker; düşünce ortada yön değiştirir, sonunda baş "buldum" diye kalkar
      const f = ss(0.44, 0.58, u), aha = bell(len - 0.62 * A, len - 0.34 * A, len, tau); load(-s * lerp(0.95, -0.55, f), k); p.tilt += s * g * (lerp(0.095, -0.045, f) + 0.014 * Math.sin(tau * 1.9 + o.ph)) * k; p.lean += g * (0.05 * k - 0.09 * aha); p.headTilt += s * 0.20 * g * f * k; p.headYaw += s * 0.12 * g * (f - 0.5) * k; p.headPitch += g * (0.07 * w - 0.05 * f * k - 0.10 * aha); press(g * (0.03 * w + 0.03 * k - 0.05 * aha)); break; }
    case 'shrug': { const h = bell(0.10, 0.42 * len, len - 0.10, tau); press(g * (0.085 * w - 0.05 * h + 0.07 * r)); load(0.8 * d, k); p.tilt -= 0.085 * d * g * h; p.lean += g * (0.07 * w - 0.07 * h + 0.05 * r); p.headPitch += g * (0.06 * h + 0.07 * r); p.headYaw += 0.10 * g * Math.sin(tau * 7.5) * h * (o.ph > 3.1 ? 1 : 0.35); break; }
    case 'facepalm': { const b = bell(0, 0.16 * A, 0.42 * A, tau), h = ss(0.28, 0.62, tau) * (1 - ss(len - 0.5, len, tau)); p.headPitch += g * (-0.20 * b) - 0.08 * r; p.lean += g * (-0.09 * b + 0.13 * h); press(g * (-0.035 * b + 0.065 * h + 0.03 * bell(0.55 * len, 0.66 * len, 0.8 * len, tau))); load(-0.8 * s, k); p.tilt += 0.05 * s * g * h; p.headYaw += 0.05 * Math.sin((tau - 0.6) * 6.2) * h; break; }
    case 'laugh': { const b = bell(0, 0.20, 0.62, tau), h = ss(0.34, 0.8, tau) * (1 - ss(len - 0.5, len, tau)), sw = Math.sin(tau * 3.1 + 0.3 * o.ph) * d; p.lean += g * (-0.09 * b + 0.17 * h); p.headPitch += g * (-0.05 * b + 0.10 * h); p.tilt -= 0.06 * g * sw * k; p.headTilt -= 0.06 * g * sw * k; press(0.03 * g * h); break; }
    case 'shiver': { const z = 0.45 + 0.55 * Math.sin(tau * 4.6 + o.ph) ** 2, q = Math.sin(t46(tau)) * z; p.lean += g * 0.12 * k; press(g * (0.085 * k + 0.02 * z * k)); load(0.75 * Math.sin(tau * 4.3 + o.ph), k); p.tilt += g * (0.035 * Math.sin(tau * 4.3 + o.ph) + 0.010 * q) * k; p.headYaw += 0.022 * q * k; p.headPitch += 0.05 * g * k; break; }
    case 'yawn': { const h = bell(0.08, 0.45 * len, 0.84 * len, tau), b = bell(0.66 * len, 0.84 * len, len, tau); p.lean += g * (0.05 * w - 0.10 * h + 0.11 * b); p.tilt += 0.06 * s * g * h; load(-0.75 * s, k); press(g * (0.03 * w - 0.03 * h + 0.06 * b)); p.headPitch += 0.10 * g * b; break; }
    case 'stretch': { const h = ss(0.16 * len, 0.34 * len, tau) * (1 - ss(0.62 * len, 0.9 * len, tau)), c = Math.cos(Math.PI * clamp((u - 0.28) / 0.36)); p.tilt += 0.15 * d * g * c * h; p.headTilt += 0.08 * d * g * c * h; p.chest = (p.chest ?? 0) + 0.12 * d * g * c * h; press(g * (0.08 * bell(0, 0.10 * len, 0.26 * len, tau) + 0.075 * bell(0.72 * len, 0.87 * len, len, tau))); p.lean += g * (0.08 * bell(0, 0.10 * len, 0.26 * len, tau) + 0.07 * bell(0.72 * len, 0.87 * len, len, tau)); break; }
    default:
  }
}
const t46 = (tau) => tau * 41;

/**
 * Devrilme (iki ayaklı herkes): önce öteki yana sendeler ve kolları savrulur; dizler çözülür, gövde hızlanarak yere iner (u = 0,17: sesin anı), bir kez seker;
 * yerde dizleri kırık, gevşek yatar; kalkarken önce bacaklarını toplar, çömelerek doğrulur, sallanıp durur. side: 1 sağına (−x), −1 soluna, 0 sırtüstü.
 */
export function topple(p, u, len, side, o, human) {
  const hit = 0.17, a = clamp(u / hit), down = u < hit ? a * a * (1.2 - 0.2 * a) : 1, T = (u - hit) * len, bounce = T > 0 ? 0.11 * Math.sin(T * 9) ** 2 * Math.exp(-6 * T) : 0, up = ss(0.70, 0.95, u), k = down * (1 - up) - bounce * (1 - up), sway = bell(0, 0.055, 0.12, u), back = u > 0.9 ? Math.sin(((u - 0.9) / 0.1) * Math.PI) * 0.05 * o.size : 0;
  const g = o.size, rise = bell(0.66, 0.80, 0.985, u), buckle = bell(0.03, 0.13, 0.26, u), lie = ss(0.15, 0.29, u) * (1 - ss(0.70, 0.86, u)), th = (human ? 1.5 : 1.5) * k - 0.10 * g * sway - back;
  if (side) p.tilt += th * side; else p.lean -= 0.97 * th;
  p.crouch = Math.max(p.crouch ?? 0, (human ? 0.85 : 0.5) * buckle, (human ? 1.25 : 0.9) * rise, (human ? 1.15 : 0) * lie); if (human) p.tuck = Math.max(p.tuck ?? 0, 0.55 * lie); /* bir bacak ötekinden çok bükülür */ p.headPitch += 0.16 * rise + (side ? 0.10 : 0.22) * lie; p.headTilt -= side * (0.22 * buckle - 0.10 * lie) + 0;
  if (p.armLock > 0) return void (p.walk.amount *= 1 - clamp(k)); // elindekini bırakmaz
  const fl = bell(0, 0.09, 0.27, u), lo = side > 0 ? 'R' : 'L', hi = side > 0 ? 'L' : 'R', rest = 0.12; // lo: altta kalan kol
  if (side) { p[`arm${lo}`] = rest + 1.25 * fl + (human ? 1.45 : 0.45) * lie + 0.5 * rise; p[`arm${hi}`] = rest + 1.9 * fl + 0.30 * lie + 0.35 * rise; p[`swing${hi}`] = -0.75 * lie - 0.3 * rise; p[`swing${lo}`] = -(human ? 0.55 : 1.15) * lie - 0.5 * rise; /* çizgi karakterin kısa, düz kolu yere değil, gövdenin önüne uzanır */ } else { p.armL = rest + 1.5 * fl + (0.95 + 0.25 * o.side) * lie + 0.4 * rise; p.armR = rest + 1.5 * fl + (0.95 - 0.25 * o.side) * lie + 0.4 * rise; p.swingL = p.swingR = -0.5 * fl - 0.6 * rise; }
  p.squash *= 1 - 0.13 * bell(hit, hit + 0.05, hit + 0.16, u) * (human ? 0 : 1); p.walk.amount *= 1 - clamp(k); p.weight = (p.weight ?? 0) * (1 - ss(0, 0.05, u) * (1 - ss(0.95, 1, u)));
}
