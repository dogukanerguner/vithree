// İnsan oyuncunun gövdesi: yaşa göre oranlar, iskelet, pozdan kemiklere çözüm, elbiseler, eller ve ayakkabılar.
// Duruş (rest) uzayı: ayaklar y = 0'da, yüz +z'ye bakar, +x oyuncunun solu, kollar 46° açık (A duruşu). Uzunluklar boyun (H) oranıdır.
import * as THREE from 'three';
import { clamp, lerp, ss, smin, smax, ell, cone, rbox, grad, surfaceNets, mirrorMesh, skin, bindMesh, bone, qmul, qx, qy, qz, qinv, qrot, qslerp, qbasis, add, sub, dot, cross, norm, mix3, place, twoBone } from './person-sdf.js';
import { bipedGait, GAITS } from './motion.js';

const AGE = { child: { H: 1.5, heads: 4.7 }, teen: { H: 1.92, heads: 5.75 }, adult: { H: 2.2, heads: 6.25 }, elder: { H: 2.04, heads: 5.95 } };
export const AGES = Object.keys(AGE);
export const BUILDS = ['slim', 'average', 'sturdy', 'heavy'];
export const B = { P: 0, S: 1, C: 2, cL: 3, uL: 4, fL: 5, hL: 6, cR: 7, uR: 8, fR: 9, hR: 10, tL: 11, sL: 12, aL: 13, oL: 14, tR: 15, sR: 16, aR: 17, oR: 18 };
const NB = 19, ARM_A = 0.80;

/** Oranlar: yaş, cinsiyet, yapı ve boydan bütün ölçüler (sahne birimi). */
export function bodyDims({ age, sex, build = 'average', height }) {
  const A = AGE[age], ch = age === 'child', tn = age === 'teen', male = sex === 'male' && !ch, H = height ?? A.H * (age === 'adult' || age === 'elder' ? (male ? 1.03 : 0.965) : 1), k = ch ? 1 : tn ? 0.4 : 0;
  const w = { slim: 0.92, average: 1, sturdy: 1.1, heavy: 1.2 }[build], bel = (build === 'heavy' ? 1 : build === 'sturdy' ? 0.35 : 0) + (age === 'elder' && build !== 'slim' ? 0.22 : 0), old = age === 'elder' ? 0.90 : 1, hh = H / A.heads, s = (m, f, c) => lerp(male ? m : f, c, k) * H;
  const neckY = H - hh * lerp(male ? 1.165 : 1.19, 1.11, k), D = {
    H, hh, ch, male, k, bel, w, headY: H - 0.493 * hh, neckY,
    shX: s(0.089, 0.0725, 0.073) * lerp(1, w, 0.6), shY: neckY - H * lerp(0.060, 0.050, k), shR: s(0.031, 0.0245, 0.0265) * w,
    hipX: 0.046 * H * lerp(1, w, 0.5), hipY: H * lerp(0.505, 0.452, k), ankY: 0.052 * H,
    ua: H * lerp(0.162, 0.148, k), fa: H * lerp(0.138, 0.124, k), hand: H * lerp(male ? 0.104 : 0.097, 0.096, k),
    cw: s(0.088, 0.075, 0.080) * w, cd: s(0.063, 0.055, 0.061) * w, ww: s(0.079, 0.064, 0.077) * lerp(w, w * 1.12, bel), wd: s(0.058, 0.049, 0.062) * lerp(w, w * 1.15, bel), pw: s(0.083, 0.089, 0.080) * w, pd: s(0.064, 0.065, 0.063) * w,
    aR: [s(0.030, 0.025, 0.027) * w * old, s(0.023, 0.0195, 0.022) * w * old, s(0.0165, 0.0142, 0.0175) * lerp(1, w, 0.5)], lR: [s(0.043, 0.043, 0.040) * w * old, s(0.0275, 0.0255, 0.0275) * w, s(0.0285, 0.0270, 0.0275) * w * old, s(0.0175, 0.0158, 0.0185) * lerp(1, w, 0.5)],
    foot: H * lerp(male ? 0.146 : 0.136, 0.150, k), footW: H * lerp(male ? 0.0255 : 0.0225, 0.0265, k), stoop: age === 'elder' ? 0.27 : 0, idle: { arm: [0, 0], step: 0.012, turn: 0, ph: 0 },
  };
  D.leg = (D.hipY - D.ankY) / 2; D.wY = lerp(D.hipY, D.shY, 0.42); D.cY = lerp(D.hipY, D.shY, 0.74); D.hipW = D.hipX * 1.05;
  const dir = [Math.sin(ARM_A), -Math.cos(ARM_A), 0];
  D.sh = [D.shX, D.shY, -0.006 * H]; D.el = add(D.sh, dir, D.ua); D.wr = add(D.el, dir, D.fa); D.adir = dir;
  D.hip = [D.hipX, D.hipY, 0]; D.kn = [D.hipX, D.hipY - D.leg, 0.004 * H]; D.an = [D.hipX, D.ankY, -0.006 * H];
  return D;
}
/** Adım ölçüsü (planStride, bipedGait): gerçek bacağın yarısı; adım boyu böylece boyun ~0,4 katı olur. */
export const personLeg = (D, scale = 1) => ({ len: D.leg, hip: 0.036 * D.H, quad: false, scale });

const mir = (v) => [-v[0], v[1], v[2]], mirQ = (q) => [q[0], -q[1], -q[2], q[3]];
const RA = qz(ARM_A), RAi = qinv(RA); // duruştaki kolun dönüşü: −y → kol yönü

// ───────────────────────── İskeleti çözmek ─────────────────────────
const W_ = {}, G_ = { L: {}, R: {} };
/** Tutulan eşyanın ele göre ölçüsü: [yarı en, tutuş yüksekliği payı]. */
const HOLD_R = { ball: 0.24, gift: 0.27, cake: 0.24, apple: 0.13, carrot: 0.12, bone: 0.15, fish: 0.15, cup: 0.12 };
/**
 * Poz → kemikler (gövde uzayında) ve ek bilgiler. Saf. D: bodyDims, p: film.js'in pozu, st: { headR }.
 * Döner: { B: kemikler, head: { q, p }, fingers: [sol, sağ], y0, tilt, hold: eşya noktaları, legs }.
 */
export function solve(D, p, bones) {
  const H = D.H, wk = p.walk ?? {}, w = wk.amount ?? 0, sit = clamp(p.sit ?? 0), G = GAITS[wk.gait] ?? (wk.run ? GAITS.run : GAITS.walk), S = p.sec, br = p.breath ?? 0, wgt = (p.weight ?? 0) * (1 - sit), act = p.act, env = act?.env ?? 0, aT = act?.type, hs = H / 2.2;
  const sq = p.squash ?? 1, cr = (p.crouch ?? 0) * 0.42 + clamp(1 - sq, 0, 0.4) * 0.75, tuck = (p.tuck ?? 0) * (1 - sit), toes = (p.toes ?? 0) * (1 - sit);
  // Büyük eğilmeler (düşme) bütün gövdeyi devirir; küçükler omurgaya dağılır.
  const wl = wk.lean ?? 0, lean = (p.lean ?? 0) - wl, sl = clamp(lean, -0.32, 0.75) + (aT === 'bow' ? lean * 0.9 : 0), rigX = lean - clamp(lean, -0.32, 0.75), st = clamp(p.tilt ?? 0, -0.26, 0.26), rigZ = (p.tilt ?? 0) - st + 1.40 * ss(0.30, 1, clamp(p.lie ?? 0)), down = Math.max(Math.abs(Math.sin(rigX)), Math.abs(Math.sin(rigZ)));

  // ── Bacaklar ──
  let L = null, R = null, dl = 0, air = 0, stepYaw = 0, dyR = 0;
  const yaw = p.rotY ?? 0, ph = wk.phase ?? 0;
  if (w > 0 && wk.F != null) {
    W_.F = wk.F; W_.duty = wk.duty ?? 0.5; W_.lift = G.lift * w * hs * (1 + 0.55 * (wk.run ? 1 : 0)); W_.roll = G.roll * w; W_.hop = G.hop * w * hs * 0.8; W_.bounce = G.bounce; W_.crouch = G.crouch; W_.len = D.leg; W_.hip = 0.036 * H;
    bipedGait(ph, W_, G_); L = G_.L; R = G_.R; air = W_.hop * G_.air;
    dl = Math.atan2(Math.sin((wk.dir ?? 0) - yaw), Math.cos((wk.dir ?? 0) - yaw)) * Math.min(1, w * 3);
    stepYaw = clamp((L.d - R.d) / (2 * Math.max(0.05, wk.F))) * 1; stepYaw = ((L.d - R.d) / (2 * Math.max(0.05, wk.F))) * w; dyR = Math.sin(2 * Math.PI * (G_.sigma - 0.37)) * w;
  } else if (w > 0) { const d = Math.sin(ph) * 0.3 * w * hs; L = { d: -d, h: Math.max(0, Math.cos(ph)) * 0.08 * w * hs, rho: 0 }; R = { d, h: Math.max(0, -Math.cos(ph)) * 0.08 * w * hs, rho: 0 }; }
  const id = D.idle, tm = p.time ?? 0, still = (1 - w) * (1 - sit), sway1 = Math.sin(tm * 0.83 + id.ph) + 0.6 * Math.sin(tm * 1.37 + id.ph * 2.3), hx = 0.026 * H * wgt + 0.0016 * H * sway1 * still, sway = G.sway * 0.7 * hs * Math.cos(ph) * w, footOut = 0.15 * (1 - w) + 0.05, cs = Math.cos(dl), sn = Math.sin(dl);
  const foot = (g, s) => { // ayak: bilek yeri ve dönüşü. Topuk kalkıkken parmak kökünden, inerken topuktan döner
    const rho = (g?.rho ?? 0) * (1 - sit) + 0.5 * toes + (s > 0 ? 0.5 : 0.75) * tuck, h = (g?.h ?? 0) + tuck * 0.10 * H * (s > 0 ? 1 : 0.8), d = (g?.d ?? 0) + s * id.step * H * still, pv = rho >= 0 ? [0, 0.012 * H, 0.062 * H] : [0, 0, -0.036 * H], a = qrot(qx(rho), sub([0, D.ankY, D.an[2]], pv));
    const stance = lerp(D.hipX * (1.06 - 0.42 * w), D.hipX * 1.3, sit), lx = s * stance, z0 = a[2] + pv[2] - tuck * 0.05 * H, y = a[1] + pv[1] + h, q = qmul(qy(dl + s * (footOut + 0.07 * s * id.turn * still)), qx(rho));
    const px = lx * lerp(1, cs * cs + 0.4 * sn * sn, 1) + sn * (d + z0 * 0) + s * footOut * z0 * 0, pz = cs * d - lx * sn * 0.6 + z0;
    return { an: [px, y, pz], q, toe: rho > 0 ? -rho * clamp(1 - h / (0.03 * H)) : 0 };
  };
  const lie = clamp(p.lie ?? 0), seatH = p.seat != null ? p.seat : null, FL = foot(L, 1), FR = foot(R, -1), seatZ = seatH == null ? -0.03 * H * sit : 0, hipSit = seatH == null ? 0.088 * H * D.w : seatH + 0.060 * H * D.w; // seat: oturağın yüksekliği (gövde birimi); yoksa yere oturur
  // Otururken: kalça yere iner, dizler bükülü, ayaklar önde.
  const seat = (f, s) => { f.an = mix3(f.an, seatH == null ? [s * D.hipX * lerp(1.75, s > 0 ? 0.15 : 1.2, lie), D.ankY, (0.305 - 0.05 * lie + (s > 0 ? 0.02 : -0.015) * (1 + 2 * lie)) * H] : [s * D.hipX * 1.45, Math.max(D.ankY, hipSit - D.leg * 1.06), D.leg * 0.93 + (s > 0 ? 0.022 : -0.030) * H], sit); };
  seat(FL, 1); seat(FR, -1);
  const Lm = D.leg * 2 * 0.9965, px = hx + sway, lim = (f, s) => { const dx = f.an[0] - (px + s * D.hipX), dz = f.an[2]; return f.an[1] + Math.sqrt(Math.max(0.04 * H * H, Lm * Lm - dx * dx - dz * dz)); };
  let py = smin(Math.min(D.hipY + 0.04 * H * toes, D.hipY + 0.5 * H), smin(lim(FL, 1), lim(FR, -1), 0.008 * H), 0.004 * H) - (0.003 + 0.022 * (wk.run ? 1 : 0)) * H * w + 0.007 * H * dyR * G.bounce - G.crouch * w * hs - cr * H * 0.42 + air - (0.0055 + (D.stoop ? 0.006 : 0)) * H * still;
  const lift = tuck * 0.03 * H; py = lerp(py, hipSit, sit) + lift * 0;
  const bk = clamp(sl, 0, 0.8); // öne eğilirken kalça geriye gider
  const pel = [px, py, seatZ - (D.stoop ? 0.020 * H * still : 0) - 0.10 * H * bk * (1 - sit) - 0.10 * H * cr * (1 - sit)];
  const roll = -0.072 * wgt - 1.2 * sway / hs * 0.5, pq = qmul(qy(-0.13 * stepYaw), qmul(qz(roll * -1 + (wk.bank ?? 0) * 0.5 + st * 0.3), qx(wl * 0.4 + sl * 0.42 + cr * 0.30 - (seatH == null ? 0.22 : 0.10) * sit - 0.02 + (D.stoop ? 0.05 : 0))));
  const set = (i, q, pos) => { bones[i].q = q; bones[i].p = pos; };
  set(B.P, pq, pel);
  // ── Omurga ──
  const chestYaw = 0.22 * stepYaw * Math.min(1, G.arm * 1.3), sq1 = qmul(pq, qmul(qy(chestYaw * 0.5), qmul(qz(roll * 0.2 + st * 0.35 - 0.066 * wgt + (wk.bank ?? 0) * 0.25), qx(sl * 0.36 + wl * 0.3 + cr * 0.15 + 0.12 * sit + D.stoop * 0.5 + 0.02))));
  set(B.S, sq1, place(bones[B.P], bones[B.S].r));
  const laugh = aT === 'laugh' ? env * 0.06 * Math.sin(act.u * Math.PI * 14) : 0, cq = qmul(sq1, qmul(qy(chestYaw * 0.5 + 0.035 * wgt + 0.012 * Math.sin(tm * 0.61 + id.ph) * still), qmul(qz(roll * 0.4 + st * 0.35 - 0.014 * wgt), qx(sl * 0.22 + wl * 0.2 + D.stoop * 0.5 - 0.012 * br + laugh))));
  set(B.C, cq, place(bones[B.S], bones[B.C].r));
  const C = bones[B.C], P0 = bones[B.P], cv = (v) => place(C, v), cd = (v) => qrot(cq, v);

  // ── Baş: yön pozdan (gövde uzayında) gelir; omurganın eğimi başta yarı yarıya söner ──
  const hf = S ? clamp(S.f[0] * 0.6 - S.y[0] * 0.5, -0.12, 0.12) : 0, headP = (p.headPitch ?? 0) * 0.92 + hf + G.head * w - wl * 0.3 + sl * 0.45 + (D.stoop ? 0.05 : 0);
  const hq = qmul(qy(p.headYaw ?? 0), qmul(qx(headP), qz((p.headTilt ?? 0) * 0.9 + st * 0.3 - 0.02 * wgt)));
  const nk = cv([0, D.neckY - 0.01 * H, -0.012 * H]), a0 = [0, D.headY - 0.30 * D.hh, -0.07 * D.hh], na = sub(a0, [0, D.neckY - 0.01 * H, -0.012 * H]), nq = qslerp(cq, hq, 0.5), hp = add(nk, qrot(nq, na));
  const head = { q: hq, p: add(hp, qrot(hq, sub([0, D.headY, 0], a0))) }, hv = (v) => add(head.p, qrot(hq, [v[0] * D.hh, v[1] * D.hh, v[2] * D.hh])); // baş birimindeki nokta

  // ── Bacaklar: iki kemik (oturan kollar uyluğa dayanır, o yüzden kollardan önce) ──
  const LK = [FL, FR].map((f, i) => { const s = i ? -1 : 1, root = place(P0, bones[i ? B.tR : B.tL].r); return { root, ...twoBone(root, f.an, D.leg, D.leg, norm(mix3([Math.sin(dl) + s * (0.10 + 0.14 * cr), 0, Math.cos(dl)], seatH == null ? [s * 0.28 * (1 - lie), lerp(0.75, 0.35, lie), 0.6 + 0.3 * lie] : [s * 0.12, 0.45, 1], sit)), 1) }; });
  // ── Kollar ──
  const lock = [Math.max(p.armLock ?? 0, p.armLockL ?? 0), Math.max(p.armLock ?? 0, p.armLockR ?? 0)], sA = Math.sin(ph - 0.35), paws = (G.paws ?? 0) * w, hold = p.hold, HR = HOLD_R[hold?.kind], fingers = [], hands = [];
  const af = S ? clamp(-S.f[1] * 1.1, -0.3, 0.3) : 0, as = S ? clamp(S.s[1] * 0.9, -0.2, 0.2) : 0, sleeps = aT === 'sleep' ? env : 0;
  for (const i of [0, 1]) {
    const gest = +!!i === (act?.arm ? (act.arm === 'R' ? 1 : 0) : aT === 'wave' ? 0 : 1), gm = (v) => (i ? v : mir(v)); // gest: tek kollu hareketi yapan kol (çekime göre kameraya yakın olan); gm: sağ kol için yazılan yerin aynası
    const s = i ? -1 : 1, m = (v) => (i ? mir(v) : v), a = (i ? p.armR : p.armL) ?? 0.12, sw0 = (i ? p.swingR : p.swingL) ?? 0, lk = lock[i], hang = Math.max(0, 1 - Math.abs(a - 0.12) * 1.2 - Math.abs(sw0)) * (1 - lk), raise = ss(0.5, 1.5, a);
    const gaitS = -s * sA * Math.min(G.arm, 0.95) * 0.78 * w * (1 - lk), swg = sw0 + gaitS - 0.75 * paws * (1 - lk) + af * hang;
    const inward = clamp((0.08 - a) / 0.28) * clamp(-sw0 * 1.6), fwd = Math.max(0, -swg);
    let eb = 0.16 + (0.20 + id.arm[i] + 0.05 * s * wgt) * (1 - w) * hang + (0.42 * fwd) * (aT === 'point' && gest ? 0.05 : 1) + inward * 0.95 + (wk.run ? 1.15 : 0.12) * w * (1 - lk) + 0.9 * paws + 0.35 * raise * (1 - ss(2.0, 2.7, a)) - 0.25 * Math.max(0, gaitS) + 0.25 * cr;
    const sh = swg * (1 - 0.32 * inward) + 0.11 * hang * (1 - w) * (1 - sit) + 0.18 * eb * (wk.run ? w : 0) + (fwd ? 0.16 * fwd : 0), out = a * (hang > 0 ? lerp(1, 0.62, hang) : 1) + G.armOut * w * (1 - lk) * 0.6 + (0.045 - 0.02 * s * wgt + 0.05 * w * 0 + Math.max(0, s * as)) * hang + (D.bel * 0.10 + D.k * 0.03 + (D.armOut ?? 0)) * (1 - raise);
    const ce = Math.cos(out), dir = [Math.sin(out), -ce * Math.cos(sh), -ce * Math.sin(sh)];
    // Köprücük: kol kalkınca omuz da kalkar.
    const up = ss(0.9, 2.6, a) + 0.35 * ss(0.7, 2.0, fwd), shrug = aT === 'shrug' ? Math.sin(Math.PI * act.u) : 0, rise = 0.030 * H * up - 0.015 * H * (1 - ss(0.2, 1.0, a)) + 0.022 * H * shrug + 0.0025 * H * br - 0.006 * H * (p.face?.mood === 'sad' ? 1 : 0) + 0.01 * H * (aT === 'shiver' ? env : 0);
    const cb = bones[i ? B.cR : B.cL], uB = bones[i ? B.uR : B.uL], fB = bones[i ? B.fR : B.fL], hB = bones[i ? B.hR : B.hL], cl = qmul(cq, qz(s * rise / D.shX * 0.9));
    cb.q = cl; cb.p = cv(cb.r); const root = place(cb, uB.r);
    // İleri kinematik: dirsek öne (kalkmış kolda yukarı ve içe) bükülür.
    let bend = norm(mix3([-(0.25 + 0.38 * hang * (1 - w)) * (1 - raise) - 0.45 * inward, 0.12, 1], [-0.55, 0.85, 0.35], raise)); bend = norm(add(bend, dir, -dot(bend, dir)));
    const fd = add([dir[0] * Math.cos(eb), dir[1] * Math.cos(eb), dir[2] * Math.cos(eb)], bend, Math.sin(eb));
    const chestM = (x, y, z) => cv(m([x, y, z])); let hand = add(add(root, cd(m(dir)), D.ua), cd(m(fd)), D.fa), pole = cd(m([-bend[0], -bend[1], -bend[2]])), palm = cd(m(norm(mix3(mix3([-1, 0, -0.15], [-0.35, 0, 1], raise), [-0.9, 0.35, -0.2], clamp(fwd))))), bendF = null;
    const g = { relax: 1, open: 0, grip: 0, point: 0 }, want = (kind, k) => { k = clamp(k); for (const n in g) g[n] *= 1 - k; g[kind] += k; };
    // Hedefe uzanan kol: t (gövde uzayı), dirseğin yönü pl, avuç pm, parmak yönü ff (yoksa ön kolu izler), k ağırlık.
    const reach = (t, k, pl, pm, ff) => { k = clamp(k); if (k <= 0) return; hand = mix3(hand, t, k); if (pl) pole = norm(mix3(pole, cd(m(pl)), k)); if (pm) palm = norm(mix3(palm, pm, k)); if (ff) bendF = { v: ff, k }; };
    if (sit > 0 && hang > 0) { const K = LK[i], th = add(mix3(K.root, K.mid, seatH == null ? 0.78 : 0.70 - 0.10 * i), [0, D.lR[1] + 0.022 * H, 0]); reach(th, sit * hang * (1 - lie), [0.9, -0.5, -0.5], [0, -1, 0], norm([-0.25 * s, -0.12, 1])); }
    if (lie > 0) { if (i) reach(hv([-0.30, -0.42, 0.20]), lie, [0.2, -0.9, 0.6], qrot(hq, [0.9, 0.3, -0.1]), qrot(hq, [0.2, 0.8, 0.5])); else reach(chestM(-0.03 * H, D.cY - 0.03 * H, 0.17 * H), lie, [0.7, -0.7, 0.2], cd(m([-0.6, 0, -0.6])), cd(m([-0.6, 0.2, 0.7]))); }
    if (hang > 0 && sit < 1) { // sarkan el uyluğa girmez: yana itilir
      const K = LK[i], c = add(hand, [0, -0.045 * H, 0.01 * H]), ab = sub(K.mid, K.root), q = clamp(dot(sub(c, K.root), ab) / dot(ab, ab)), R = lerp(D.lR[0], D.lR[1], q) + 0.030 * H, dz = c[2] - K.root[2] - ab[2] * q, dx = s * (c[0] - K.root[0] - ab[0] * q), need = Math.sqrt(Math.max(0, R * R - dz * dz)) - dx;
      if (need > -0.02 * H) hand = add(hand, [s, 0, 0], (need > 0.02 * H ? need : (need + 0.02 * H) ** 2 / (0.08 * H)) * hang * (1 - sit));
    }
    if (raise > 0.3) want('open', raise);
    if (inward > 0.3 && fwd > 1.1) want('open', 0.5);
    const both = Math.max(0, Math.min(-(p.swingL ?? 0), -(p.swingR ?? 0)));
    if (hold && !['balloon', 'umbrella', 'sign'].includes(hold.kind)) {
      const k = ss(0, 0.6, both + lk * 0.5), r = (HR ?? 0.2) * (hold.scale ?? 1), sm = r < 0.16, c0 = holdAt(D, hold.mode === 'carry' ? 'carry' : 'hands', both, r, aT === 'eat' ? env : 0, cv, hv);
      reach(add(c0, cd(m([sm ? r * 0.55 : r * 0.92, sm ? -0.02 * H : -r * 0.25, sm ? -0.01 * H : -r * 0.18]))), k, [0.75, -0.75, -0.35], cd(m([-1, 0.25, 0])), cd(m([-0.15, 0.25, 1]))); want('grip', k * 0.55); if (!sm) want('open', k * 0.4);
    } else if (hold && !i) { // balon, şemsiye, tabela: sol elde
      const t = leftAt(D, hold.kind, cv); reach(t, 1, [0.6, -0.9, -0.3], cd([-0.7, 0, 0.6]), cd([-0.1, 0.9, 0.5])); want('grip', 1);
    } else if (['throw', 'catch', 'give'].includes(aT)) { const k = ss(0.2, 0.7, both), c0 = holdAt(D, 'hands', both, 0.2, 0, cv, hv); reach(add(c0, cd(m([0.2, 0, -0.02]))), k, [0.75, -0.75, -0.35], cd(m([-1, 0.25, 0])), cd(m([-0.1, 0.35, 1]))); want('open', k); }
    if (env > 0) switch (aT) {
      case 'think': if (gest) { reach(hv(gm([-0.10, -0.62, 0.36])), env, [0.35, -1, 0.1], cd(gm([0.45, 0.35, -0.8])), cd(gm([0.25, 0.85, 0.25]))); want('grip', env * 0.8); } else { reach(chestM(-0.045 * H, D.wY + 0.025 * H, D.wd + 0.055 * H), env, [0.9, -0.6, -0.2], cd([0, 0.2, -1]), cd(m([-1, 0.1, 0.1]))); } break;
      case 'facepalm': if (gest) { reach(hv(gm([-0.20, -0.14, 0.56])), env, [0.55, -0.9, 0.35], qrot(hq, gm([0.15, 0, -1])), qrot(hq, gm([0.55, 0.85, -0.1]))); want('open', env * 0.85); } break;
      case 'yawn': { const k = clamp(-sw0 / 2); if (gest) { reach(hv(gm([-0.13, -0.42, 0.56])), k, [0.55, -0.9, 0.25], qrot(hq, gm([0.2, 0, -1])), qrot(hq, gm([0.5, 0.85, 0]))); want('open', k * 0.8); } break; }
      case 'eat': if (!hold) { reach(hv([s * 0.16, -0.46, 0.56]), env, [0.7, -0.8, 0.1], cd(m([-0.6, 0.2, -0.7])), cd(m([-0.4, 0.8, 0]))); want('grip', env); } break;
      case 'clap': { const o = 0.5 + 0.5 * Math.cos(act.u * Math.PI * 6); reach(chestM(0.012 * H + 0.075 * H * o, D.cY - 0.005 * H, 0.185 * H), env, [0.8, -0.8, -0.2], cd(m([-1, 0, 0.05])), cd(m([-0.1, 0.72, 0.7]))); want('open', env); break; }
      case 'laugh': reach(chestM(0.045 * H, D.wY + (i ? 0.03 : -0.005) * H, D.wd + 0.045 * H), env, [0.9, -0.5, -0.2], cd(m([0, 0, -1])), cd(m([-0.95, -0.1, 0.2]))); want('open', env * 0.5); break;
      case 'shiver': { const r = 0.006 * H * Math.sin((p.time ?? 0) * 40); reach(chestM(-0.075 * H, D.cY + (i ? 0.005 : -0.028) * H + r, D.cd + (i ? 0.062 : 0.040) * H), env, [0.7, -0.9, 0.1], cd(m([0.15, 0, -1])), cd(m([-0.9, 0.35, -0.15]))); want('open', env * 0.5); break; }
      case 'hug': { // karşıdakinin sırtına uzanır; boyu kısaysa kollar aşağı iner
        const hg = act.hug ?? { d: 0.34 * H, h: H }, z = clamp(hg.d + 0.05 * H, 0.16 * H, 0.34 * H), y = clamp(hg.h * 0.56, D.wY + 0.02 * H, D.shY) + (i ? 0.03 : -0.03) * H, t0 = chestM(0.050 * H, y, z);
        reach(t0, env, [0.95, -0.35, -0.1], cd(m([-0.6, 0, -0.8])), cd(m([-0.8, 0.05, 0.6]))); want('open', env * 0.7); break; }
      case 'shrug': { const k = Math.sin(Math.PI * act.u); reach(chestM(D.shX + 0.085 * H, D.wY + 0.06 * H, 0.12 * H), k, [0.3, -1, -0.5], cd(m([0, 1, 0.15])), cd(m([0.75, 0.1, 0.65]))); want('open', k); break; }
      case 'wave': if (gest) { const o = Math.sin(act.u * Math.PI * 7); reach(chestM(D.shX + (0.085 + 0.045 * o) * H, D.shY + 0.165 * H, 0.055 * H), env, [0.9, -0.75, -0.1], cd(m([0.05, 0, 1])), cd(m([0.28 * o + 0.05, 1, 0.05]))); want('open', env); } break;
      case 'point': if (gest) want('point', env); break;
      case 'surprise': want('open', env); break;
      case 'sad': case 'sleep': break;
      default:
    }
    if (wk.run || G.arm > 1) want('grip', 0.65 * w * (1 - lk));
    if (paws) want('grip', paws * 0.5);
    // Dirsek ve bilek
    const k = twoBone(root, hand, D.ua, D.fa, pole, -1), fdir = norm(sub(k.end, k.mid));
    uB.q = qmul(k.up, i ? RA : RAi); uB.p = root; uB.r = i ? mir(D.sh) : D.sh;
    // El: parmaklar ön kolu izler (ya da istenen yöne), avuç istenen yöne döner; ön kol bu dönüşün yarısını üstlenir.
    let fv = fdir; if (bendF) { let v = norm(mix3(fdir, norm(bendF.v), bendF.k)); const cc = dot(v, fdir); if (cc < 0.35) v = norm(mix3(fdir, v, 0.65)); fv = v; }
    const frame = (dirv, pm) => { const Y = [-dirv[0], -dirv[1], -dirv[2]]; let X = [-s * pm[0], -s * pm[1], -s * pm[2]]; X = norm(add(X, Y, -dot(X, Y))); return qbasis(X, Y, cross(X, Y)); };
    const hQ = frame(fv, palm), fQ = qslerp(k.lo, frame(fdir, palm), 0.55);
    fB.q = qmul(fQ, i ? RA : RAi); fB.p = k.mid; hB.q = qmul(hQ, i ? RA : RAi); hB.p = k.end;
    fingers[i] = g; hands[i] = { p: k.end, q: hQ, palm, dir: fv };
  }
  // ── Bacak kemikleri ──
  for (const [f, i] of [[FL, 0], [FR, 1]]) {
    const T = bones[i ? B.tR : B.tL], K = bones[i ? B.sR : B.sL], A = bones[i ? B.aR : B.aL], O = bones[i ? B.oR : B.oL], kn = LK[i], root = kn.root;
    T.q = kn.up; T.p = root; K.q = kn.lo; K.p = kn.mid; A.q = f.q; A.p = kn.end; O.q = qmul(f.q, qx(f.toe)); O.p = place(A, O.r);
  }
  const drop = 0.115 * H * Math.abs(Math.sin(rigZ)) + 0.075 * H * Math.abs(Math.sin(rigX));
  return { head, fingers, hands, rigX, rigZ, raise: drop, down, cv, hv, chestQ: cq, wgt, sit, w };
}
/** Eşyanın iki el arasındaki yeri (gövde uzayı): both, kolların öne kalkışı (radyan). */
export function holdAt(D, mode, both, r, eat, cv, hv) {
  const H = D.H;
  if (mode === 'carry') return cv([0, D.wY + 0.07 * H, D.cd + r * 0.95 + 0.012 * H]);
  const a = clamp(both, 0.5, 2.6), R = D.ua + D.fa * 0.78, top = D.shY + 0.012 * H - r * (r < 0.16 ? 0.6 : 0.95), c = cv([0, a < 1.7 ? Math.min(top, D.shY - R * Math.cos(a) - 0.02 * H) : D.shY - R * Math.cos(a) - 0.02 * H, Math.max(D.cd + r * 0.9, R * Math.sin(a))]);
  return eat > 0 ? mix3(c, hv([0, r < 0.16 ? -0.40 : -0.66, 0.46 + r * 0.5 / D.hh]), eat) : c;
}
export const leftAt = (D, kind, cv) => (kind === 'balloon' ? cv([D.shX + 0.075 * D.H, D.shY - 0.035 * D.H, 0.11 * D.H]) : cv([D.shX + 0.075 * D.H, D.cY - 0.03 * D.H, 0.125 * D.H]));

// ───────────────────────── İskelet ve ağırlıklar ─────────────────────────
export function skeleton(D) {
  const H = D.H, L = [], m = mir;
  L[B.P] = [0, D.hipY, 0]; L[B.S] = [0, lerp(D.hipY, D.wY, 0.75), -0.004 * H]; L[B.C] = [0, lerp(D.wY, D.cY, 0.45), -0.006 * H];
  L[B.cL] = [0.018 * H, D.shY + 0.004 * H, 0]; L[B.uL] = D.sh; L[B.fL] = D.el; L[B.hL] = D.wr; L[B.tL] = D.hip; L[B.sL] = [D.hipX, D.hipY - D.leg, 0]; L[B.aL] = [D.hipX, D.ankY, 0]; L[B.oL] = [D.hipX, 0.014 * H, 0.062 * H];
  for (const [a, b] of [[B.cL, B.cR], [B.uL, B.uR], [B.fL, B.fR], [B.hL, B.hR], [B.tL, B.tR], [B.sL, B.sR], [B.aL, B.aR], [B.oL, B.oR]]) L[b] = m(L[a]);
  return Array.from({ length: NB }, (_, i) => bone(L[i]));
}
/** Gövde, kol ve bacak ağırlıkları (duruş noktasından). part: 'top' | 'legs' */
const weights = (D, part, off = 0, fields = null) => (x, y, z) => {
  const H = D.H, s = x >= 0 ? 0 : 4, ax = Math.abs(x), out = [];
  if (part === 'legs') {
    const leg = 1 - ss(D.hipY - 0.045 * H, D.hipY + 0.022 * H, y), side = ss(-0.012 * H, 0.012 * H, x), kn = 1 - ss(D.hipY - D.leg - 0.028 * H, D.hipY - D.leg + 0.028 * H, y), an = 1 - ss(D.ankY - 0.01 * H, D.ankY + 0.03 * H, y);
    const sp = ss(lerp(D.hipY, D.wY, 0.5), D.wY, y);
    out.push([B.P, (1 - leg) * (1 - sp)], [B.S, sp]);
    for (const [k, sd] of [[side, 0], [1 - side, 4]]) if (k > 0) out.push([B.tL + sd, leg * k * (1 - kn)], [B.sL + sd, leg * k * kn * (1 - an)], [B.aL + sd, leg * k * kn * an]);
    return out;
  }
  const dx = ax - D.sh[0], dy = y - D.sh[1], t = dx * D.adir[0] + dy * D.adir[1], n = dx * D.adir[1] - dy * D.adir[0], far = 0.05 * H * ss(0.15 * H, 0.19 * H, t), arm = ss(-0.004 * H, 0.062 * H, t) * (fields ? ss(-0.010 * H, 0.014 * H, fields[0](ax, y, z) - fields[1](ax, y, z)) : ss(D.aR[0] + off + 0.020 * H + far, D.aR[0] + off + 0.003 * H + far, n)) * ss(D.sh[0] - 0.03 * H, D.sh[0] + 0.012 * H, ax + Math.max(0, -dy) * 0.0);
  const fo = ss(D.ua - 0.03 * H, D.ua + 0.03 * H, t), ha = ss(D.ua + D.fa - 0.014 * H, D.ua + D.fa + 0.014 * H, t), cl = (1 - arm) * ss(0.02 * H, D.sh[0], ax) * ss(D.cY - 0.02 * H, D.shY, y) * 0.85, b = 1 - arm - cl;
  const s1 = ss(D.hipY + 0.01 * H, D.wY, y), s2 = ss(lerp(D.hipY, D.wY, 0.8), lerp(D.wY, D.cY, 0.75), y);
  out.push([B.P, b * (1 - s1)], [B.S, b * s1 * (1 - s2)], [B.C, b * s1 * s2], [B.cL + s, cl], [B.uL + s, arm * (1 - fo)], [B.fL + s, arm * fo * (1 - ha)], [B.hL + s, arm * fo * ha]);
  return out;
};

// ───────────────────────── Yontma: çıplak gövde ölçüsü üstüne giysiler ─────────────────────────
function torsoField(D, o0, straight = false) { // o: kumaşın payı. e: omuz ekleminin yeri (kol kalkınca köprücükle yükselir)
  const H = D.H, c = [0.010 * H, D.shY + 0.030 * H, -0.012 * H], fem = D.male || D.k >= 0.8 ? 0 : 1 - 0.55 * D.k, cl = straight ? 1 : 0, yHip = D.wY + 0.055 * H, yBel = D.wY + 0.112 * H; // bu yüksekliklerin üstünde kalça ve göbek yüzeyi etkilemez: hesaplanmaz
  return (ax, y0, z, e = D.sh) => {
    const o = straight ? o0 + 0.005 * H * ss(D.wY, D.hipY, y0) : o0, y = straight ? Math.max(y0, D.hipY + 0.012 * H) : y0; // üst giysi kalçadan aşağı düz iner
    let d = ell(ax, y - D.cY + 0.010 * H, z + 0.002 * H, D.cw + o, 0.128 * H + o, D.cd + o);
    d = smin(d, cone(ax, y, z, c, e, D.shR * 0.92 + o, D.shR * 0.74 + o * 0.8), 0.045 * H);
    d = smin(d, ell(ax, y - D.wY, z - 0.004 * H * (1 + 3 * D.bel), D.ww + o, 0.105 * H + o, D.wd + o), 0.06 * H);
    if (D.bel && y < yBel) d = smin(d, ell(ax, y - D.wY + 0.018 * H, z - 0.034 * H, 0.066 * H * D.bel + 0.01 * H + o, 0.062 * H + o, 0.046 * H * D.bel + o), 0.05 * H);
    if (y < yHip) d = smin(d, ell(ax, y - D.hipY - 0.016 * H, z + 0.003 * H, D.pw + o, 0.078 * H + o, D.pd + o), 0.05 * H);
    if (fem) { // göğüs: iki yumuşak kütle; kumaş aralarını doldurur ve altından düz iner
      d = smin(d, ell(ax - 0.034 * H, y - D.cY + 0.006 * H, z - 0.040 * H, 0.036 * H + o, 0.036 * H + o, 0.029 * H * fem + o), 0.045 * H);
      if (cl) d = smin(d, ell(ax, y - D.cY + 0.014 * H, z - 0.034 * H, 0.050 * H + o, 0.040 * H + o, 0.028 * H * fem + o), 0.05 * H);
    }
    return d;
  };
}
// Yön taşıyan birleşim: torsoField ile aynı biçimler, uzaklığın yanında türevi de verir (kare başına çalışan omuz düzeltmesi için: dört ölçü yerine bir).
let gD = 0, gX = 0, gY = 0, gZ = 0;
const join = (v, x, y, z, k) => { const m = Math.max(k - Math.abs(gD - v), 0) / k, w = v < gD ? 1 - m * 0.5 : m * 0.5; gD = Math.min(gD, v) - m * m * k * 0.25; gX += (x - gX) * w; gY += (y - gY) * w; gZ += (z - gZ) * w; };
const joinEll = (x, y, z, rx, ry, rz, k) => { const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f) || 1e-9; join((k0 * (k0 - 1)) / k1, d / k1, e / k1, f / k1, k); };
function torsoGrad(D, o0) {
  const H = D.H, c0 = 0.010 * H, c1 = D.shY + 0.030 * H, c2 = -0.012 * H, fem = D.male || D.k >= 0.8 ? 0 : 1 - 0.55 * D.k, yHip = D.wY + 0.055 * H, yBel = D.wY + 0.112 * H, ra = D.shR * 0.92, rb = D.shR * 0.74;
  return (ax, y0, z, e) => {
    const o = o0 + 0.005 * H * ss(D.wY, D.hipY, y0), y = Math.max(y0, D.hipY + 0.012 * H);
    gD = 1e9; gX = gY = gZ = 0; joinEll(ax, y - D.cY + 0.010 * H, z + 0.002 * H, D.cw + o, 0.128 * H + o, D.cd + o, 1e-6);
    { const bx = e[0] - c0, by = e[1] - c1, bz = e[2] - c2, px = ax - c0, py = y - c1, pz = z - c2, t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)), dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, r0 = ra + o; join(l - (r0 + (rb + o * 0.8 - r0) * t), dx / l, dy / l, dz / l, 0.045 * H); }
    joinEll(ax, y - D.wY, z - 0.004 * H * (1 + 3 * D.bel), D.ww + o, 0.105 * H + o, D.wd + o, 0.06 * H);
    if (D.bel && y < yBel) joinEll(ax, y - D.wY + 0.018 * H, z - 0.034 * H, 0.066 * H * D.bel + 0.01 * H + o, 0.062 * H + o, 0.046 * H * D.bel + o, 0.05 * H);
    if (y < yHip) joinEll(ax, y - D.hipY - 0.016 * H, z + 0.003 * H, D.pw + o, 0.078 * H + o, D.pd + o, 0.05 * H);
    if (fem) { joinEll(ax - 0.034 * H, y - D.cY + 0.006 * H, z - 0.040 * H, 0.036 * H + o, 0.036 * H + o, 0.029 * H * fem + o, 0.045 * H); joinEll(ax, y - D.cY + 0.014 * H, z - 0.034 * H, 0.050 * H + o, 0.040 * H + o, 0.028 * H * fem + o, 0.05 * H); }
    return gD;
  };
}
function armField(D, o, { to = 1, cuff = 0, puff = 0, blouse = 0 } = {}) { // to: 0–1 (kolun ne kadarı; 1 bilek), blouse: ribananın üstünde toplanan kumaş
  const L = D.ua + D.fa, end = L * to, r = D.aR, H = D.H;
  return (ax, y, z) => {
    const dx = ax - D.sh[0], dy = y - D.sh[1], tr = dx * D.adir[0] + dy * D.adir[1], t = clamp(tr / L, 0, 1), px = dx - D.adir[0] * t * L, py = dy - D.adir[1] * t * L, pz = z - D.sh[2], n = Math.sqrt(px * px + py * py + pz * pz);
    const u = t * L / D.ua, w = clamp((t * L - D.ua) / D.fa), R = u < 1 ? lerp(r[0], r[1], ss(0, 1.1, u)) + 0.0045 * H * Math.sin(Math.PI * clamp(u * 1.25)) : lerp(r[1], r[2], w ** 0.9) + 0.0052 * H * Math.sin(Math.PI * clamp(w * 1.35)); // pazı ve ön kol dolgunluğu, ince bilek
    let d = n - (R + o * (1 + puff * Math.sin(Math.PI * clamp(t / to))) + cuff * ss(end - 0.03 * H, end, t * L) + (blouse ? blouse * (gauss(tr - end + 0.046 * H, 0.022 * H) - 0.55 * ss(end - 0.030 * H, end - 0.020 * H, tr)) : 0));
    return smax(d, tr - end, 0.006 * H);
  };
}
function legField(D, o, { to = 0, flare = 0, split = 0.02, drape = 0 } = {}) { // to: paçanın yerden yüksekliği (oran), drape: kumaşın baldırı örtüp düz inmesi (0 tayt … 1 bol)
  const r = D.lR, H = D.H;
  return (ax, y, z) => {
    const u = clamp((D.hipY - y) / D.leg, 0, 2), low = clamp(u - 1), R = u < 1 ? lerp(r[0], r[1], ss(0, 1.08, u)) : lerp(r[1], r[3], ss(0.18, 1, low)) + (r[2] - r[1] + 0.0065 * H) * Math.sin(Math.PI * clamp(low * 1.45)) * (1 - 0.6 * drape);
    const calf = Math.sin(Math.PI * clamp(low * 1.45)), dx = ax - D.hipX - 0.0045 * H * (1 - ss(0, 0.9, u)), dz = z - 0.004 * H * Math.exp(-(((u - 0.45) / 0.4) ** 2)) + 0.010 * H * ss(1, 2, u) + 0.006 * H * calf * (1 - 0.7 * drape), top = Math.max(0, y - D.hipY); // uyluk öne, baldır arkaya dolgun; bilek geride
    const kz = dz > 0 ? 1.04 : 0.98; // önden arkaya hafif yassı değil: diz önde belirgin
    let d = Math.sqrt(dx * dx + dz * dz * kz + top * top) - Math.max(R, drape * lerp(r[1], r[1] * 0.92, low) * ss(0.85, 1.15, u)) - lerp(o, Math.min(o, 0.0052 * H), ss(-0.055 * H, -0.010 * H, y - D.hipY)) - flare * Math.max(0, u - 0.7) * H;
    d = smin(d, ell(dx, y - D.hipY + D.leg, dz - r[1] * 0.40, r[1] * 0.62 + o, 0.022 * H + o, r[1] * 0.68 + o), 0.014 * H); // diz kapağı
    d = smax(d, -(ax - split * 0.10 * H), 0.004 * H);
    return smax(d, to * H - y, 0.006 * H);
  };
}
const gauss = (x, s) => Math.exp(-(x * x) / (s * s));
const fold = (x, y, z, H) => { const a = x / H, b = y / H, c = z / H; return (Math.sin(b * 62 + Math.sin(a * 21 + c * 13) * 2.1) * 0.5 + Math.sin(b * 37 - a * 26 + c * 17) * 0.5); };

/**
 * Kumaş koordinatı: her bölge (gövde, sol kol, sağ kol …) kendi eksenine sarılır; bölgelerin ve sarımın dikişinde köşe çoğaltılır,
 * böylece doku üçgenin içinde bir bölgeden ötekine kaymaz. uv: [bölge → (x, y, z) → [u, v]], per: bölgenin çevresi, extra: (x, y, z) → [kıvrım, ribana].
 */
function unwrap(M, sysOf, uv, per, extra) {
  const n = M.ao.length, sys = new Uint8Array(n), I = M.index, from = [], S = [], C = [], W = [], key = new Map(), idx = new Uint32Array(I.length), P = M.pos;
  for (let v = 0; v < n; v++) sys[v] = sysOf(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  for (let t = 0; t < I.length; t += 3) {
    const a = sys[I[t]], b = sys[I[t + 1]], c = sys[I[t + 2]], s = a === b || a === c ? a : b; let u0 = null;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k], q = uv[s](P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); let w = 0;
      if (u0 === null) u0 = q[0]; else if (per[s]) w = q[0] - u0 > per[s] / 2 ? -1 : q[0] - u0 < -per[s] / 2 ? 1 : 0;
      const id = v * 16 + s * 3 + w + 1; let m = key.get(id);
      if (m === undefined) { m = from.length; key.set(id, m); from.push(v); S.push(s); W.push(w * per[s]); C.push(q[0] + w * per[s], q[1], ...extra(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])); }
      idx[t + k] = m;
    }
  }
  const m = from.length, take = (a, k, T) => { const o = new T(m * k); for (let i = 0; i < m; i++) for (let q = 0; q < k; q++) o[i * k + q] = a[from[i] * k + q]; return o; };
  M.pos = take(M.pos, 3, Float32Array); M.nor = take(M.nor, 3, Float32Array); M.ao = take(M.ao, 1, Float32Array); M.idx = take(M.idx, 4, Uint8Array); M.wgt = take(M.wgt, 4, Float32Array);
  M.index = idx; M.aC = new Float32Array(C); M.sys = new Uint8Array(S); M.from = new Uint32Array(from); M.sys0 = sys; M.wrap = new Float32Array(W); return M;
}
// Yaka deliği: [yanlarda boyundan açıklık, ön-arka yarıçap] (H oranı)
const NECK_HOLE = { tee: [0.0155, 0.0455], crew: [0.0120, 0.0430], shirt: [0.0065, 0.0420], coat: [0.0095, 0.0445] };
const holeOf = (D, col, neckR) => { const N = NECK_HOLE[col]; if (!N) return null; const R = neckR + 0.004 * D.H + N[0] * D.H, kz = R / (N[1] * D.H), zc = 0.0035 * D.H; return { R, kz, zc, d: (x, z) => Math.sqrt(x * x + ((z + zc) * kz) ** 2) - R }; };
/** Yaka: deliğin çevresinde süpürülen şerit (tişört, kazak) ya da devrik gömlek/palto yakası. */
export function sculptCollar(D, o, neckR) {
  const H = D.H, hole = holeOf(D, o.collar, neckR); if (!hole) return null;
  const T = torsoField(D, o.off * H, true), { R, kz, zc } = hole, fold = o.collar === 'shirt' || o.collar === 'coat', k = o.collar === 'coat' ? 1.45 : 1, gap = fold ? 0.30 * (o.collar === 'coat' ? 1.5 : 1) : 0, NA = fold ? 72 : 84, g = [0, 0, 0], f3 = (x, y, z) => T(Math.abs(x), y, z), P = [], N = [], C = [], I = [], A = [];
  const at = (a) => { const x = Math.sin(a) * R, z = Math.cos(a) * R / kz - zc; let y = D.neckY + 0.03 * H; for (let i = 0; i < 160; i++) { const d = f3(x, y, z); y -= d * 1.1; if (Math.abs(d) < 1e-5) break; } return [x, y, z]; };
  let arc = 0, prev = null, len = 0;
  for (let i = 0; i <= NA; i++) {
    const a = lerp(gap, 2 * Math.PI - gap, i / NA), p = at(a), q = at(a + 0.02), t = norm(sub(q, p)), front = ss(0.9, gap, Math.min(a, 2 * Math.PI - a)); if (prev) arc += Math.hypot(...sub(p, prev)); prev = p;
    let S; // kesit: [nokta, normal, v]
    if (fold) {
      const up = norm([-0.10 * Math.sin(a), 1, -0.22]), out = norm(add([Math.sin(a), 0, Math.cos(a)], up, -dot([Math.sin(a), 0, Math.cos(a)], up))), L = [[0.000, -0.006], [0.0010, 0.012], [0.0030, 0.0205 - 0.004 * front], [0.0068, 0.0205 - 0.004 * front], [0.0105, 0.012 - 0.003 * front], [0.0140 + 0.003 * front, -0.001 - 0.014 * front]].map(([x, y]) => [x * k * H, y * k * H]), th = 0.0011 * H * k, side = (s) => L.map((c, j) => { const b = L[Math.max(0, j - 1)], e = L[Math.min(L.length - 1, j + 1)], l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, n = [-(e[1] - b[1]) / l * s, (e[0] - b[0]) / l * s]; return [c[0] + n[0] * th, c[1] + n[1] * th, n]; });
      S = [...side(1), ...side(-1).reverse()].map(([x, y, n]) => [add(add(p, out, x), up, y), norm(add([out[0] * n[0], out[1] * n[0], out[2] * n[0]], up, n[1])), y]);
    } else {
      grad(f3, ...p, 0.004 * H, g); const n = norm(add([...g], t, -dot(g, t))), s = norm(cross(t, n)), w = (o.collar === 'crew' ? 0.0125 : 0.0078) * H, th = (o.collar === 'crew' ? 0.0046 : 0.0020) * H, c = add(add(p, s, w * 0.36), n, th * 0.35);
      S = Array.from({ length: 14 }, (_, j) => { const b = (j / 14) * 2 * Math.PI, cb = Math.cos(b), sb = Math.sin(b), e = (v) => Math.sign(v) * Math.abs(v) ** 0.7; return [add(add(c, s, e(cb) * w * 0.5), n, e(sb) * th), norm(add([s[0] * cb * th / w * 2, s[1] * cb * th / w * 2, s[2] * cb * th / w * 2], n, sb)), cb * w * 0.5]; });
    }
    len = S.length; for (const [q2, n, v] of S) { P.push(...q2); N.push(...n); C.push(arc, v, 0.1, fold ? 0 : 1); A.push(1); }
  }
  for (let i = 0; i < NA; i++) for (let j = 0; j < len; j++) { const a = i * len + j, b = i * len + ((j + 1) % len), c = a + len, d = b + len; I.push(a, c, b, b, c, d); }
  if (fold) for (const [r, fl] of [[0, 1], [NA, 0]]) for (let j = 0; j < len / 2 - 1; j++) { const a = r * len + j, b = a + 1, c = r * len + len - 1 - j, d = c - 1; if (fl) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
  const M = { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A), aC: new Float32Array(C) }; // sarımın yönü normale uydurulur
  let bad = 0; for (let t = 0; t < I.length; t += 3) { const v = (q) => [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]], a = v(I[t]), n = cross(sub(v(I[t + 1]), a), sub(v(I[t + 2]), a)), m = I[t] * 3; bad += dot(n, [N[m], N[m + 1], N[m + 2]]) < 0 ? 1 : -1; }
  if (bad > 0) for (let t = 0; t < I.length; t += 3) { M.index[t + 1] = I[t + 2]; M.index[t + 2] = I[t + 1]; }
  return bindMesh(M, weights(D, 'top'));
}
const RES = { high: 1, low: 1.5 };
/**
 * Üst giysi: gövde + kollar. o: { off (kumaş payı), hem (yerden, H oranı), sleeve 0–1, collar: 'tee'|'crew'|'turtle'|'hood'|'shirt'|'coat'|'fur', puff, rib, fuzz }.
 */
export function sculptTop(D, o, neckR, lod = 'high') {
  const H = D.H, off = o.off * H, T = torsoField(D, off, true), A = armField(D, off * 0.72 + (o.arm ?? 0) * H, { to: o.sleeve, puff: o.puff ?? 0, cuff: (o.cuff ?? 0) * H, blouse: o.rib ? 0.0045 * H : 0 }), nb = D.neckY, hem = o.hem * H, nr = neckR + 0.004 * H, col = o.collar, K = (0.022 + off / H) * H;
  const hole = holeOf(D, col, neckR);
  const f = (x, y, z) => {
    const ax = Math.abs(x), tt = T(ax, y, z), aa = A(ax, y, z); let d = smin(smax(tt, hem - y, 0.007 * H), aa, K); // etek ucu yalnız gövdeyi keser, kol uzun kalır
    d += (o.fold ?? 0.002) * H * fold(x, y, z, H) * (0.10 + 0.8 * Math.exp(-(((y - D.wY) / (0.07 * H)) ** 2)) + 0.5 * ss(D.sh[0] + 0.03 * H, D.sh[0] + 0.08 * H, ax));
    if (o.rib) d += 0.004 * H * (ss(hem + 0.034 * H, hem + 0.022 * H, y) - gauss(y - hem - 0.045 * H, 0.018 * H)) * ss(-0.002 * H, 0.012 * H, aa - tt); // etek ribanası toplar, üstünde kumaş taşar
    if (o.quilt) d -= 0.0048 * H * Math.sqrt(Math.abs(Math.sin(Math.PI * (y - Math.max(0, ax - D.shX) * 0.8) / (0.050 * H))));
    const yy = y + 0.42 * z, rr = Math.sqrt(x * x + ((z + 0.012 * H) * 0.96) ** 2);
    if (hole && y > D.shY - 0.055 * H) d = smax(d, -hole.d(x, z) - 0.0028 * H, 0.002 * H); // yakanın kendisi ayrı süpürülür (sculptCollar)
    if (col === 'turtle') d = smin(d, rbox(rr - nr - 0.004 * H, yy - nb - 0.020 * H, 0, 0.0085 * H, 0.032 * H, 1, 0.0085 * H), 0.012 * H);
    else if (col === 'hood') { const bk = ss(-0.02 * H, 0.05 * H, -z), t = Math.hypot(rr - nr - (0.010 + 0.022 * bk) * H, (yy - nb - 0.002 * H + 0.012 * H * bk) * lerp(1, 0.72, bk)) - (0.0095 + 0.0175 * bk) * H; d = smin(d, t, 0.012 * H); if (z > 0) { const px = ax - 0.030 * H, py = y - hem - 0.072 * H; d -= 0.0040 * H * ss(0.004 * H, 0, Math.max(ax - 0.062 * H + 0.55 * Math.max(0, py), Math.abs(py) - 0.036 * H)); } } // başlık sırta yatar; önde kanguru cep
    else if (col === 'fur') { const bk = ss(-0.05 * H, 0.03 * H, -z), t = Math.hypot(rr - nr - (0.012 + 0.018 * bk) * H, yy - nb + 0.002 * H) - (0.0115 + 0.018 * bk) * H; d = smin(d, t, 0.010 * H); d = smin(d, Math.hypot(rr - nr - (0.020 + 0.014 * bk) * H, yy - nb - (0.010 + 0.014 * bk) * H) - (0.015 + 0.007 * bk) * H - 0.0022 * H * fold(x * 2.2, y * 2.6, z * 2.2, H), 0.004 * H); }
    return d;
  };
  const ext = D.sh[0] + D.adir[0] * (D.ua + D.fa) * o.sleeve + 0.05 * H, M = surfaceNets(f, [-ext, Math.min(hem, D.sh[1] + D.adir[1] * (D.ua + D.fa) * o.sleeve - 0.045 * H) - 0.02 * H, -0.17 * H, ext, D.neckY + 0.09 * H, 0.19 * H], 0.0068 * H * RES[lod], { ao: 0.022 * H });
  bindMesh(M, weights(D, 'top', off, [T, A]));
  const L = D.ua + D.fa, along = (ax, y) => (ax - D.sh[0]) * D.adir[0] + (y - D.sh[1]) * D.adir[1], isArm = (ax, y, z) => along(ax, y) > 0.020 * H && ax > D.sh[0] - 0.004 * H && A(ax, y, z) < T(ax, y, z), wr = D.cw, ar = D.aR[0] * 1.35;
  const uvT = (x, y, z) => [Math.atan2(x, z) * wr, y], uvA = (x, y, z) => { const ax = Math.abs(x), dx = ax - D.sh[0], dy = y - D.sh[1]; return [Math.atan2(z - D.sh[2], -dx * D.adir[1] + dy * D.adir[0]) * ar, along(ax, y)]; };
  const ribAt = (x, y, z) => { const ax = Math.abs(x), arm = isArm(ax, y, z); return (col === 'fur' && y > nb - 0.42 * z - 0.006 * H) || (arm && o.rib && along(ax, y) > L * o.sleeve - 0.024 * H) || (o.rib && !arm && y < hem + 0.026 * H) || (col === 'turtle' && y + 0.42 * z > nb + 0.001 * H && Math.hypot(x, z) < nr + 0.02 * H) ? 1 : 0; };
  unwrap(M, (x, y, z) => (isArm(Math.abs(x), y, z) ? (x > 0 ? 1 : 2) : 0), [uvT, uvA, uvA], [2 * Math.PI * wr, 2 * Math.PI * ar, 2 * Math.PI * ar], (x, y, z) => {
    const ax = Math.abs(x), t = along(ax, y), arm = isArm(ax, y, z);
    return [arm ? 0.22 + 0.9 * Math.exp(-(((t - D.ua) / (0.040 * H)) ** 2)) + 0.6 * Math.exp(-(((t - L * o.sleeve + 0.03 * H) / (0.035 * H)) ** 2)) + 0.6 * gauss(t, 0.05 * H) : 0.12 + 0.55 * Math.exp(-(((y - D.wY) / (0.06 * H)) ** 2)) + 0.8 * gauss(Math.hypot(ax - D.sh[0], y - D.sh[1] + 0.055 * H), 0.045 * H), ribAt(x, y, z)];
  });
  M.field = f; M.torso = (x, y, z) => T(Math.abs(x), y, z); M.shoulder = shoulderRig(M, D, T, torsoGrad(D, off), A, K, uvT, uvA, along); return M;
}

/**
 * Omuz: kemik giydirmesi koltuk altını çeker ve omzu şişirir. Giydirilen köşeler, o anki duruşun yumuşak alanına (göğüs + üst kol) oturtulur;
 * kumaş koordinatı da köşenin yeni yerinden okunur, böylece örgü kol kalkınca sünmez. Döner: (konum, normal, koordinat, kemikler) → yerinde düzeltir. Saf.
 */
function shoulderRig(M, D, T, TG, A, K, uvT, uvA, along) {
  const H = D.H, n = M.ao.length, list = [], P = M.pos, twins = new Map(); // dikişte çoğaltılan köşeler aynı yere gider: tek kez hesaplanır
  for (let v = 0; v < n; v++) {
    const tw = twins.get(M.from[v]); if (tw !== undefined) { if (tw) tw.push(v); continue; } twins.set(M.from[v], null);
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], ax = Math.abs(x), arm = M.sys0[M.from[v]] > 0, d = Math.hypot(ax - D.sh[0], y - D.sh[1], z * 0.8);
    const r = arm ? 1 - ss(0.080 * H, 0.125 * H, along(ax, y)) : (1 - ss(0.12 * H, 0.185 * H, d)) * ss(lerp(D.hipY, D.wY, 0.95), lerp(D.wY, D.cY, 0.75), y) * ss(0.036 * H, 0.062 * H, ax);
    const all = [v]; if (r > 0.012) twins.set(M.from[v], all); if (r > 0.012) list.push([all, r, smin(T(ax, y, z), A(ax, y, z), K), x < 0 ? 1 : 0, arm, ss(-0.012 * H, 0.012 * H, (ax - D.sh[0]) * D.adir[1] - (y - D.sh[1]) * D.adir[0])]);
  }
  const g = [0, 0, 0];
  return (pos, nor, aC, bones, far) => {
    const C = bones[B.C], ci = qinv(C.q);
    const S = [0, 1].map((s) => { const U = bones[s ? B.uR : B.uL], sg = s ? -1 : 1, j = qrot(ci, sub(U.p, C.p)), q = qmul(qinv(U.q), C.q), a = qrot(q, [1, 0, 0]), b = qrot(q, [0, 1, 0]), c = qrot(q, [0, 0, 1]), o = add(qrot(qinv(U.q), sub(C.p, U.p)), U.r); return { sg, e: [sg * (j[0] + C.r[0]), j[1] + C.r[1], j[2] + C.r[2]], a, b, c, o }; });
    const X = qrot(ci, [1, 0, 0]), Y = qrot(ci, [0, 1, 0]), Z = qrot(ci, [0, 0, 1]); // gövde → göğüs
    for (const [all, r, iso, si, arm, under] of list) {
      const { sg, e, a, b, c, o } = S[si], i = all[0] * 3, px = pos[i] - C.p[0], py = pos[i + 1] - C.p[1], pz = pos[i + 2] - C.p[2];
      let x = X[0] * px + Y[0] * py + Z[0] * pz, y = X[1] * px + Y[1] * py + Z[1] * pz, z = X[2] * px + Y[2] * py + Z[2] * pz; const x0 = x, y0 = y, z0 = z; // C.r'ye göre
      let ta = 0, aa = 0;
      for (let it = 0, last = 1; it < 3; it++) { // yön, köşe çok yürümediyse yeniden hesaplanmaz: ikinci adım tek ölçüyle düzeltir
        const tx = x + C.r[0], ux = sg * (a[0] * x + b[0] * y + c[0] * z + o[0]), uy = a[1] * x + b[1] * y + c[1] * z + o[1], uz = a[2] * x + b[2] * y + c[2] * z + o[2], turn = last > 0.004 * H;
        ta = (turn ? TG : T)(Math.abs(tx), y + C.r[1], z + C.r[2], e); aa = A(ux, uy, uz); const f0 = smin(ta, aa, K), oth = arm ? ta : aa; let m = f0 - iso;
        if (turn) { // kolun yönü: ekseninden dışa
          const dx = ux - D.sh[0], dy = uy - D.sh[1], q = clamp(dx * D.adir[0] + dy * D.adir[1], 0, D.ua + D.fa), rx = dx - D.adir[0] * q, ry = dy - D.adir[1] * q, rz = uz - D.sh[2], n = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-9, vx = sg * rx / n, vy = ry / n, vz = rz / n;
          if (tx < 0) gX = -gX; join(aa, vx * a[0] + vy * a[1] + vz * a[2], vx * b[0] + vy * b[1] + vz * b[2], vx * c[0] + vy * c[1] + vz * c[2], K); g[0] = gX; g[1] = gY; g[2] = gZ; const l = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l; }
        if (m < 0) m = lerp(m, lerp(0.005 * H, m, ss(-0.010 * H, -0.001 * H, oth - iso)), under); // koltuk altında öteki uzvun içinde kalan köşe gizlidir: dışarı itilmez, biraz içeri çekilir; omzun üstü hep yüzeye çıkar
        m = clamp(m, -0.05 * H, 0.05 * H) * 0.9; x -= g[0] * m; y -= g[1] * m; z -= g[2] * m;
        last = Math.abs(m); if (last < 6e-4 * H || far) break;
      }
      x = x0 + (x - x0) * r; y = y0 + (y - y0) * r; z = z0 + (z - z0) * r;
      pos[i] = X[0] * x + X[1] * y + X[2] * z + C.p[0]; pos[i + 1] = Y[0] * x + Y[1] * y + Y[2] * z + C.p[1]; pos[i + 2] = Z[0] * x + Z[1] * y + Z[2] * z + C.p[2]; // göğüs → gövde: devriği
      let nx = lerp(nor[i], X[0] * g[0] + X[1] * g[1] + X[2] * g[2], r), ny = lerp(nor[i + 1], Y[0] * g[0] + Y[1] * g[1] + Y[2] * g[2], r), nz = lerp(nor[i + 2], Z[0] * g[0] + Z[1] * g[1] + Z[2] * g[2], r); const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nor[i] = nx / l; nor[i + 1] = ny / l; nor[i + 2] = nz / l;
      // Kumaş koordinatı: köşenin yeni yerinden
      for (const v of all) {
      const arm = M.sys[v] > 0; for (let q = 0; q < 3; q++) { pos[v * 3 + q] = pos[i + q]; nor[v * 3 + q] = nor[i + q]; }
      const uv = arm ? uvA(sg * (a[0] * x + b[0] * y + c[0] * z + o[0]), a[1] * x + b[1] * y + c[1] * z + o[1], a[2] * x + b[2] * y + c[2] * z + o[2]) : uvT(x + C.r[0], y + C.r[1], z + C.r[2]), R0 = M.aC[v * 4], per = 2 * Math.PI * (arm ? D.aR[0] * 1.35 : D.cw);
      let u = uv[0] + M.wrap[v]; u -= Math.round((u - R0) / per) * per; // sarım dikişinde taraf değiştirmez
      aC[v * 4] = lerp(R0, u, r); aC[v * 4 + 1] = lerp(M.aC[v * 4 + 1], uv[1], r);
      }
    }
  };
}
/** Pantolon, şort, tayt. */
export function sculptLegs(D, o, lod = 'high') {
  const H = D.H, off = o.off * H, T = torsoField(D, Math.min(off * 0.9, 0.0052 * H)), Lg = legField(D, off, { to: o.to, flare: o.flare ?? 0, split: 0.035, drape: o.drape ?? 0 }), top = lerp(D.hipY, D.wY, 0.72), to = o.to * H;
  const f = (x, y, z) => { const ax = Math.abs(x), g = Lg(ax, y, z), hip = smax(T(ax, y, z), D.hipY - 0.035 * H - y, 0.03 * H); let d = smin(g, hip, 0.014 * H); d += (o.fold ?? 0.002) * H * fold(x, y, z, H) * (0.12 + 0.6 * Math.exp(-(((y - D.hipY + D.leg) / (0.05 * H)) ** 2)) + (o.stack ?? 0.9) * 1.3 * Math.exp(-(((y - to - 0.022 * H) / (0.034 * H)) ** 2)) + 0.4 * Math.exp(-(((y - D.hipY + 0.02 * H) / (0.04 * H)) ** 2))); return smax(d, y - top, 0.006 * H); };
  const M = surfaceNets(f, [-0.17 * H, to - 0.02 * H, -0.15 * H, 0.17 * H, top + 0.02 * H, 0.15 * H], 0.0072 * H * RES[lod], { ao: 0.022 * H });
  bindMesh(M, weights(D, 'legs'));
  const r1 = D.lR[1] * 1.3, uvL = (x, y, z) => [Math.atan2(Math.abs(x) - D.hipX, z + 0.006 * H) * r1, y];
  return unwrap(M, (x, y) => (y < D.hipY - 0.02 * H ? (x > 0 ? 1 : 2) : 0), [(x, y, z) => [Math.atan2(x, z) * D.pw, y], uvL, uvL], [2 * Math.PI * D.pw, 2 * Math.PI * r1, 2 * Math.PI * r1], (x, y) => [0.12 + 0.7 * Math.exp(-(((y - D.hipY + D.leg) / (0.045 * H)) ** 2)) + 0.8 * Math.exp(-(((y - to) / (0.045 * H)) ** 2)) + 0.5 * gauss(y - D.hipY + 0.03 * H, 0.035 * H), o.rib && y < to + 0.026 * H ? 1 : 0]);
}
/** Açık yakanın içinde görünen boyun dibi ve köprücük kemikleri. */
export function sculptBust(D, neckR, lod = 'high') {
  const H = D.H, T = torsoField(D, 0), R = neckR + 0.034 * H, a = [0, D.neckY + 0.02 * H, -0.010 * H], b = [0, D.shY - 0.01 * H, -0.012 * H];
  const f = (x, y, z) => { const ax = Math.abs(x); let d = smin(T(ax, y, z), cone(x, y, z, a, b, neckR * 0.985, neckR * 1.08), 0.032 * H); d = smin(d, cone(ax, y, z, [0.012 * H, D.shY + 0.012 * H, D.cd * 0.62], [0.070 * H, D.shY + 0.026 * H, 0.004 * H], 0.0045 * H, 0.004 * H), 0.010 * H); return smax(smax(d, y - D.neckY - 0.006 * H, 0.004 * H), Math.hypot(x, z - 0.006 * H) - R, 0.004 * H); };
  return bindMesh(surfaceNets(f, [-0.062 * H, D.neckY - 0.085 * H, -0.075 * H, 0.062 * H, D.neckY + 0.012 * H, 0.085 * H], 0.0064 * H * RES[lod], { ao: 0.02 * H }), weights(D, 'top'));
}
/** Çıplak ya da çoraplı kol ve bacak teni. aIn: [kan rengi, oyuk]. */
export function sculptSkin(D, part, lod = 'high', from = 0) { // from: kolun giysiyle örtülü kısmı (H oranı) yontulmaz
  const H = D.H, F = part === 'arms' ? armField(D, 0, { to: 1 }) : legField(D, 0, { to: 0.03 }), f = part === 'arms' ? (x, y, z) => smax(F(Math.abs(x), y, z), from ? from * H - (Math.abs(x) - D.sh[0]) * D.adir[0] - (y - D.sh[1]) * D.adir[1] : -1, 0.003 * H) : (x, y, z) => smax(F(Math.abs(x), y, z), y - D.hipY + 0.02 * H, 0.004 * H);
  const e = D.wr[0] + 0.03 * H, M = surfaceNets(f, part === 'arms' ? [-e, D.wr[1] - 0.04 * H, -0.06 * H, e, D.shY + 0.05 * H, 0.05 * H] : [-0.12 * H, 0.01 * H, -0.08 * H, 0.12 * H, D.hipY, 0.08 * H], 0.0064 * H * RES[lod], { ao: 0.02 * H });
  return bindMesh(M, weights(D, part === 'arms' ? 'top' : 'legs'));
}

// ───────────────────────── Eller ─────────────────────────
// El duruşu: bilek (0,0,0), parmaklar −y, avuç −x (sol el), başparmak +z. Kemikler: 0 el, sonra parmak başına 3.
const FING = [[0.0222, 0.92, 0.0089], [0.0076, 1.0, 0.0092], [-0.0070, 0.94, 0.0088], [-0.0205, 0.76, 0.0077]]; // [z, boy, yarıçap] (işaret → serçe), el boyu 0,1·H ölçeğinde
export function sculptHand(D, puff = 0) {
  const h = D.hand, u = h / 0.1, pal = 0.48 * h, J = [bone([0, 0, 0])], kid = 1 + 0.12 * D.k, th = [[-0.005 * u, -0.012 * u, 0.016 * u], [-0.012 * u, -0.033 * u, 0.0305 * u], [-0.0150 * u, -0.0545 * u, 0.0385 * u], [-0.0155 * u, -0.0735 * u, 0.0425 * u]];
  const F = FING.map(([z, l, r]) => { const y0 = -pal + Math.abs(z) * 0.18 * u * 1, L = 0.535 * h * l, zz = z * u, seg = [0, 0.44, 0.74, 1].map((t) => [-0.002 * u - 0.004 * u * t * t, y0 - L * t, zz * (1 + 0.08 * t)]); return { seg, r: r * 0.86 * u * kid + puff }; });
  for (const f of F) for (let k = 0; k < 3; k++) J.push(bone(f.seg[k]));
  for (let k = 0; k < 3; k++) J.push(bone(th[k]));
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], finger = (f, x, y, z) => { const [a, b, c, e] = f.seg, r = f.r, m = f.m ??= [mid(a, b), mid(b, c)]; return Math.min(cone(x, y, z, a, m[0], r * 1.08, r * 0.93), cone(x, y, z, m[0], b, r * 0.93, r * 1.0), cone(x, y, z, b, m[1], r * 1.0, r * 0.88), cone(x, y, z, m[1], c, r * 0.88, r * 0.92), cone(x, y, z, c, e, r * 0.92, r * 0.72)); }; // boğumlar kalın, araları ince
  const wr = D.aR[2] + puff;
  const field = (x, y, z) => {
    const pw = lerp(0.0225, 0.0288, ss(-0.1 * pal, -0.9 * pal, y)) * u * (0.6 + 0.4 * kid); let d = rbox(x - 0.002 * u + 0.05 * Math.abs(z), y + pal * 0.54, z - 0.0008 * u, 0.0106 * u * kid + puff, pal * 0.54, pw + puff * 0.6, 0.0100 * u * kid);
    d = smin(d, ell(x + 0.007 * u, y + pal * 0.46, z - 0.015 * u, 0.0110 * u + puff, 0.022 * u, 0.0130 * u + puff), 0.012 * u); d = smin(d, ell(x + 0.006 * u, y + pal * 0.42, z + 0.016 * u, 0.0095 * u + puff, 0.024 * u, 0.0100 * u + puff), 0.010 * u);
    d = smin(d, cone(x, y, z, [0, 0.030 * u, 0], [0, -0.012 * u, 0], wr, wr * 0.96), 0.016 * u);
    let g = 1e9; for (const f of F) g = smin(g, finger(f, x, y, z), 0.0008 * u);
    d = smin(d, g, 0.0060 * u);
    const r = 0.0091 * u * kid + puff, t = Math.min(cone(x, y, z, th[0], th[1], r * 1.35, r * 1.05), cone(x, y, z, th[1], th[2], r * 1.05, r * 0.98), cone(x, y, z, th[2], th[3], r * 0.98, r * 0.80));
    return smax(smin(d, t, 0.012 * u), y - 0.026 * u, 0.004 * u);
  };
  const M = surfaceNets(field, [-0.040 * u, -1.12 * h, -0.044 * u, 0.032 * u, 0.035 * u, 0.062 * u], 0.0026 * u, { ao: 0.007 * u });
  bindMesh(M, (x, y, z) => {
    let best = -1, bd = 1e9, second = 1e9; F.forEach((f, i) => { const d = finger(f, x, y, z); if (d < bd) { second = bd; bd = d; best = i; } else if (d < second) second = d; });
    const td = Math.min(cone(x, y, z, th[0], th[1], 0.011 * u, 0.010 * u), cone(x, y, z, th[1], th[3], 0.009 * u, 0.007 * u)), kt = ss(-0.0035 * u, 0.0035 * u, bd - td) * ss(0.008 * u, 0.014 * u, z), TH = [];
    if (kt > 0) { const a = norm(sub(th[3], th[0])), t = dot(sub([x, y, z], th[0]), a), l1 = Math.hypot(...sub(th[1], th[0])), l2 = l1 + Math.hypot(...sub(th[2], th[1])), k0 = ss(-0.004 * u, 0.016 * u, t) * ss(0.010 * u, 0.019 * u, z), k1 = ss(l1 - 0.006 * u, l1 + 0.006 * u, t), k2 = ss(l2 - 0.005 * u, l2 + 0.005 * u, t); TH.push([0, kt * (1 - k0)], [13, kt * k0 * (1 - k1)], [14, kt * k0 * k1 * (1 - k2)], [15, kt * k0 * k1 * k2]); if (kt > 0.999) return TH; }
    const f = F[best], b = 1 + best * 3, k0 = ss(f.seg[0][1] + 0.007 * u, f.seg[0][1] - 0.006 * u, y), k1 = ss(f.seg[1][1] + 0.005 * u, f.seg[1][1] - 0.005 * u, y), k2 = ss(f.seg[2][1] + 0.0045 * u, f.seg[2][1] - 0.0045 * u, y);
    const kf = 1 - kt; return [[0, kf * (1 - k0) + (TH[0]?.[1] ?? 0)], ...TH.slice(1), [b, kf * k0 * (1 - k1)], [b + 1, kf * k0 * k1 * (1 - k2)], [b + 2, kf * k0 * k1 * k2]];
  });
  const n = M.ao.length, a = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) { const x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2]; let k = 0, nail = 0; F.forEach((f) => { for (const [q, amt] of [[0, 0.5], [1, 0.45], [2, 0.3]]) if (x > 0) k = Math.max(k, amt * Math.exp(-(((y - f.seg[q][1]) / (0.0045 * u)) ** 2 + ((z - f.seg[q][2]) / (0.007 * u)) ** 2))); k = Math.max(k, 0.6 * Math.exp(-(((y - f.seg[3][1]) / (0.009 * u)) ** 2 + ((z - f.seg[3][2]) / (0.007 * u)) ** 2))); const ny = (y - f.seg[3][1] - 0.001 * u) / (0.0075 * u), nz = (z - f.seg[3][2]) / (f.r * 0.72); if (x > f.r * 0.25 && ny * ny + nz * nz < 1) nail = 1; }); a[v * 2] = nail ? 1.95 : k; a[v * 2 + 1] = M.ao[v]; }
  M.aIn = a;
  return { mesh: M, bones: J, len: h };
}
const CURL = { relax: [0.30, 0.44, 0.26, 0.35, -0.12], open: [0.02, 0.06, 0.04, 0.05, 0.30], grip: [0.95, 1.15, 0.75, 0.45, -0.55], point: [1.25, 1.45, 0.9, 0.7, -0.75] };
/** Parmakları büker: g: { relax, open, grip, point } ağırlıkları. s: 1 sol, −1 sağ (yalnız kapanma yönü). */
export function curlHand(hand, g, spread = 0) {
  const J = hand.bones; let c = [0, 0, 0, 0, 0]; for (const n in CURL) c = c.map((v, i) => v + CURL[n][i] * g[n]);
  J[0].q = [0, 0, 0, 1]; J[0].p = [0, 0, 0];
  for (let f = 0; f < 4; f++) {
    const pt = f === 0 ? g.point : 0, k = (1 - pt) * (1 + (0.17 * f - 0.12) * (g.relax + 0.4 * g.grip)), sp = (1.5 - f) * -(0.055 * g.open + 0.03 * g.relax + spread); let q = qx(-sp), pr = J[0];
    for (let b = 0; b < 3; b++) { const j = J[1 + f * 3 + b]; q = qmul(q, qz(-(c[b] * k + 0.03))); j.p = place(pr, j.r); j.q = q; pr = j; }
  }
  let q = qmul(qx(0.10 - 0.35 * c[4]), qmul(qy(0.75 * Math.max(0, -c[4])), qz(-0.10 - 0.5 * Math.max(0, -c[4]))));
  for (let b = 0; b < 3; b++) { const j = J[13 + b], pr = b ? J[12 + b] : J[0]; j.p = place(pr, j.r); if (b) q = qmul(q, qmul(qx(-0.28 * c[3]), qz(-0.55 * c[3]))); j.q = q; }
}

// ───────────────────────── Ayakkabılar ─────────────────────────
export const SHOES = ['sneakers', 'boots', 'shoes', 'slippers'];
export function sculptShoe(D, style = 'sneakers') {
  const H = D.H, L = D.foot, w = D.footW, boot = style === 'boots', dress = style === 'shoes', slip = style === 'slippers', z0 = -0.335 * L, z1 = 0.665 * L, zc = (z0 + z1) / 2, hl = (z1 - z0) / 2, sole = (boot ? 0.016 : dress ? 0.0075 : slip ? 0.007 : 0.0125) * H, collar = (boot ? 0.135 : slip ? 0.030 : 0.047) * H, r = D.lR[3];
  const plan = (z) => { const u = (z - z0) / (2 * hl), e = Math.min(1, Math.abs(2 * u - 1)); return w * lerp(0.80, 1.06, ss(0.15, 0.70, u)) * (1 - (dress ? 0.24 : 0.10) * ss(0.70, 1, u)) * Math.pow(Math.max(1e-4, 1 - Math.pow(e, u > 0.5 ? (dress ? 3.2 : 3.8) : 5)), 0.42); }; // taban izi: topuk dar, parmak kökü geniş, uçlar yuvarlak
  const crest = (z) => { const u = (z - z0) / (2 * hl); return sole + H * (lerp(slip ? 0.024 : 0.043, dress ? 0.021 : 0.026, ss(0.30, 0.74, u)) * (1 - 0.34 * ss(0.80, 1, u))); }; // yanal kesitin tepesi: bilekten burna iner
  const laces = style === 'sneakers' || boot ? [0.40, 0.475, 0.55, 0.625].map((u) => lerp(z0, z1, u)) : [];
  const f = (x, y, z) => {
    const cx = 0.16 * w * ss(0.35, 1, (z - z0) / (2 * hl)), X = x + cx - 0.10 * w, zz = clamp(z, z0 + 0.004 * H, z1 - 0.004 * H), ww = plan(zz), hh = crest(zz), end = Math.max(0, Math.abs(z - zc) - hl + 0.004 * H);
    const up = Math.pow(Math.pow(Math.abs(X) / ww, 2.5) + Math.pow(Math.max(0, y) / hh, 2.5), 0.4); let d = Math.hypot(Math.max(0, (up - 1) * Math.min(ww, hh)), end) + Math.min(0, (up - 1) * Math.min(ww, hh));
    if (!slip) d = smin(d, smax(cone(x, y, z, [0, 0.030 * H, D.an[2] - 0.002 * H], [0, collar + 0.02 * H, D.an[2] - 0.001 * H], r + 0.0085 * H, r + (boot ? 0.0145 : 0.0065) * H), y - collar - (boot ? 0 : 0.10 * (D.an[2] - z)), 0.005 * H), 0.018 * H);
    if (boot) d += 0.0016 * H * Math.sin(y / H * 210 + Math.sin(x / H * 60)) * gauss(y - 0.062 * H, 0.020 * H) * ss(-0.02 * H, 0.03 * H, z);
    if (!slip && !dress) d = smin(d, cone(x, y, z, [0, crest(0.30 * L) - 0.001 * H, 0.30 * L], [0, 0.050 * H, 0.030 * H], w * 0.42, w * 0.40) + w * 0.40 - 0.0030 * H, 0.004 * H); // dil
    for (const lz of laces) { const ly = Math.max(crest(lz), lerp(0.050 * H, crest(0.30 * L), clamp((lz - 0.030 * H) / (0.30 * L - 0.030 * H)))) + 0.0018 * H; d = Math.min(d, cone(Math.abs(x + cx - 0.10 * w), y, z, [0, ly, lz], [w * 0.46, ly - 0.0065 * H, lz - 0.004 * H], 0.0023 * H, 0.0023 * H)); }
    const pw = plan(clamp(z, z0 + 0.002 * H, z1 - 0.002 * H)) * 1.0 + 0.0022 * H, so = smax(smax(Math.abs(X) - pw, Math.abs(z - zc) - hl - 0.002 * H, 0.003 * H), y - sole, 0.0022 * H), arch = dress || boot ? smax(so, sole * 0.45 - y + 0.02 * H * (1 - ss(0.24, 0.30, Math.abs((z - z0) / (2 * hl) - 0.42) + 0.12)), 0.002 * H) : so;
    return smax(Math.min(smax(d, sole * 0.8 - y, 0.002 * H), dress || boot ? Math.min(arch, so + (((z - z0) / (2 * hl)) > 0.28 && ((z - z0) / (2 * hl)) < 0.44 ? 0.0 : 0)) : so), -y, 0.0015 * H);
  };
  const M = surfaceNets(f, [-0.06 * H, -0.01 * H, z0 - 0.02 * H, 0.06 * H, collar + 0.03 * H, z1 + 0.02 * H], 0.0036 * H, { ao: 0.012 * H });
  const lace = (x, y, z) => laces.some((lz) => Math.abs(z - lz + 0.002 * H) < 0.0042 * H && Math.abs(x) < w * 0.50) && y > crest(z) + 0.0008 * H && y > 0.024 * H;
  const flag = new Float32Array(M.ao.length); for (let v = 0; v < flag.length; v++) flag[v] = M.pos[v * 3 + 1] < sole * 1.04 || (style === 'sneakers' && lace(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2])) ? 1 : 0;
  for (let v = 0; v < M.pos.length; v += 3) M.pos[v] += D.hipX;
  bindMesh(M, (x, y, z) => { const t = ss(0.045 * H, 0.080 * H, z), s = ss(D.ankY - 0.004 * H, D.ankY + 0.05 * H, y); return [[B.aL, (1 - t) * (1 - s)], [B.oL, t], [B.sL, (1 - t) * s]]; });
  const n = M.ao.length; M.aC = new Float32Array(n * 4); for (let v = 0; v < n; v++) M.aC.set([Math.atan2(M.pos[v * 3] - D.hipX, M.pos[v * 3 + 2]) * 0.04 * H, M.pos[v * 3 + 1] + M.pos[v * 3 + 2], 0.05 + 0.35 * Math.exp(-(((M.pos[v * 3 + 2] - 0.055 * H) / (0.018 * H)) ** 2)), flag[v]], v * 4);
  return M;
}
/** Sol ayakkabı/el ağırlıklarını sağ kemiklere taşır. */
export const toRight = (M) => { const R = mirrorMesh(M); R.idx = M.idx.map((b) => (b >= 3 && b <= 6 ? b + 4 : b >= 11 && b <= 14 ? b + 4 : b)); return R; };

// ───────────────────────── Etek (elbise, etek, palto eteği) ─────────────────────────
// Halka ağı: üst sıra bele bağlıdır; alt sıralar yerçekimiyle sarkar, bacaklar içeriden iter, gecikmeyle savrulur. Kapalı biçimli.
export function createSkirt(D, { y0, y1, flare, pleats = 0, top, thick = 0.004, full = 0.028 }) { // full: belden hemen sonraki dolgunluk (palto düz iner)
  const H = D.H, NA = 84, NR = 22, n = NA * NR * 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rest = new Float32Array(n * 3), aC = new Float32Array(n * 4), ao = new Float32Array(n), I = [], R0 = new Float32Array(NA), rr = new Float32Array(NA * NR), tmp = new Float32Array(NA * NR);
  const ys = (j) => lerp(y0, y1, j / (NR - 2)) * H;
  for (let i = 0; i < NA; i++) { const a = (i / NA) * 2 * Math.PI, sx = Math.sin(a), cz = Math.cos(a); let r = 0.3 * H; for (let q = 0; q < 40; q++) { const d = top(sx * r, y0 * H, cz * r); r -= d; if (Math.abs(d) < 1e-5) break; } R0[i] = r + 0.002 * H; }
  const len = (y0 - y1) * H, prof = (i, t) => { const a = (i / NA) * 2 * Math.PI; return R0[i] + (flare * H) * (0.25 * t + 0.75 * t * t) * (1 - 0.18 * Math.abs(Math.cos(a))) + full * H * ss(0, 0.35, t) + ss(0.12, 1, t) * H * (pleats ? 0.008 * Math.sin(a * pleats) : 0.007 * Math.sin(a * 9 + 1.3 * Math.sin(a * 2)) + 0.004 * Math.sin(a * 17)); };
  for (let s = 0; s < 2; s++) for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
    const v = (s * NR + j) * NA + i, t = Math.min(1, j / (NR - 2)), a = (i / NA) * 2 * Math.PI, r = prof(i, t) - (s ? thick * H : 0);
    rest.set([Math.sin(a) * r, ys(Math.min(j, NR - 2)), Math.cos(a) * r], v * 3); aC.set([(a > Math.PI ? a - 2 * Math.PI : a) * 0.12 * H, ys(Math.min(j, NR - 2)), 0.05, 0], v * 4); ao[v] = s ? lerp(0.15, 0.6, t) : 0.92 + 0.08 * Math.sin(a * 9);
    if (j < NR - 1) { const k = (i + 1) % NA, p = (s * NR + j) * NA, A = p + i, Bq = p + k, C = A + NA, E = Bq + NA; if (s) I.push(A, Bq, C, Bq, E, C); else I.push(A, C, Bq, Bq, C, E); }
  }
  for (let i = 0; i < NA; i++) { const k = (i + 1) % NA, a = (NR - 1) * NA; I.push(a + i, a + NR * NA + i, a + k, a + k, a + NR * NA + i, a + NR * NA + k); }
  const index = new Uint32Array(I);
  function update(bones, p, w) {
    const P = bones[B.P], S = p.sec, c0 = place(P, [0, y0 * H, 0]), up = norm(mix3(qrot(P.q, [0, 1, 0]), [0, 1, 0], 0.35)), fwd = qrot(P.q, [0, 0, 1]), yw = Math.atan2(fwd[0], fwd[2]);
    const fx = S ? clamp(-S.f[1] * 0.9, -0.22, 0.22) : 0, fs = S ? clamp(-S.s[1] * 0.9, -0.2, 0.2) : 0, tw = S ? clamp(-S.yaw[1] * 0.35, -0.5, 0.5) : 0, fl = S ? clamp(Math.abs(S.yaw[1]) * 0.09 - S.y[1] * 0.16, -0.02, 0.2) : 0, tm = p.time ?? 0;
    const caps = []; for (const s of [0, 4]) { const T = bones[B.tL + s], K = bones[B.sL + s], A = bones[B.aL + s]; caps.push([T.p, K.p, D.lR[0] + 0.014 * H, D.lR[1] + 0.031 * H], [K.p, A.p, D.lR[1] + 0.031 * H, D.lR[3] + 0.024 * H]); }
    const floor = 0.014 * H, cen = new Array(NR);
    for (let j = 0; j < NR; j++) { // sıraların merkezi: belden aşağı sarkar
      const t = Math.min(1, j / (NR - 2)), d = len * t, q = t * t; cen[j] = [c0[0] + lerp(-up[0] * d, 0, 0.45 * t) + (fs * Math.cos(yw) + fx * Math.sin(yw)) * q * len * 1.2, Math.max(floor + 0.002 * H * (NR - j), c0[1] - d * lerp(up[1], 1, 0.3 * t)), c0[2] + lerp(-up[2] * d, 0, 0.45 * t) + (fx * Math.cos(yw) - fs * Math.sin(yw)) * q * len * 1.2];
      for (let i = 0; i < NA; i++) {
        const a = (i / NA) * 2 * Math.PI + yw + tw * q; let r = prof(i, t) * (1 + fl * q) + 0.0035 * H * q * Math.sin(tm * 2.1 + i * 0.5 + j * 0.3) * (0.4 + w);
        const dx = Math.sin(a), dz = Math.cos(a), cx = cen[j][0], cy = cen[j][1], cz = cen[j][2];
        if (j > 0) for (const [A, E, ra, rb] of caps) { // bacak kapsülünden çıkış uzaklığı (yatay ışın)
          for (let q2 = 0; q2 < 3; q2++) { const x = cx + dx * r, z = cz + dz * r, bx = E[0] - A[0], by = E[1] - A[1], bz = E[2] - A[2], px = x - A[0], pyy = cy - A[1], pz = z - A[2], k = clamp((px * bx + pyy * by + pz * bz) / (bx * bx + by * by + bz * bz)), ex = px - bx * k, ey = pyy - by * k, ez = pz - bz * k, R = lerp(ra, rb, k), al = ex * dx + ez * dz, o2 = ex * ex + ey * ey + ez * ez - al * al; if (o2 >= R * R) break; const out = -al + Math.sqrt(R * R - o2); if (out <= 0) { if (al > 0.0) break; } r += Math.max(0, out); if (out < 1e-4) break; }
        }
        rr[j * NA + i] = r;
      }
    }
    for (let pass = 0; pass < 3; pass++) { // itilen yer çevresine yayılır: kumaş tek noktada sivrilmez
      tmp.set(rr); for (let j = 1; j < NR; j++) for (let i = 0; i < NA; i++) { const o = j * NA, m = 0.25 * (tmp[o + ((i + 1) % NA)] + tmp[o + ((i + NA - 1) % NA)] + tmp[o - NA + i] + tmp[(j < NR - 1 ? o + NA : o) + i]); rr[o + i] = Math.max(tmp[o + i], m) * 0.7 + 0.3 * m; }
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
      const t = Math.min(1, j / (NR - 2)), a = (i / NA) * 2 * Math.PI + yw + tw * t * t, r = rr[j * NA + i], v = j * NA + i, tlt = (1 - 0.65 * t), sx = Math.sin(a), sz = Math.cos(a), y = cen[j][1] - (sx * up[0] + sz * up[2]) * r / Math.max(0.3, up[1]) * tlt;
      for (const [s, dr] of [[0, 0], [1, thick * H]]) { const o = (s * NR * NA + v) * 3; pos[o] = cen[j][0] + sx * (r - dr); pos[o + 1] = Math.max(floor, y); pos[o + 2] = cen[j][2] + sz * (r - dr); }
    }
    for (let j = 0; j < 9; j++) { // üst sıralar gövdeyle birlikte bükülür: belde aralık kalmaz
      const t = j / (NR - 2), k = 1 - ss(0.04, 0.36, t), y = ys(j), w1 = ss(D.hipY + 0.01 * H, D.wY, y); if (k <= 0) continue;
      for (let i = 0; i < NA; i++) for (const s of [0, 1]) { const o = ((s * NR + j) * NA + i) * 3, v = [rest[o], rest[o + 1], rest[o + 2]], a = mix3(place(P, v), place(bones[B.S], v), w1); for (let q = 0; q < 3; q++) pos[o + q] = lerp(pos[o + q], a[q], k); }
    }
    const tk = [0, 1, 2].map((q) => bones[B.sL].p[q] - bones[B.tL].p[q]), seat = 1 - ss(0.6, 0.9, Math.abs(tk[1]) / Math.hypot(...tk)); if (seat > 0) for (let v = NA; v < NR * NA; v++) for (const [A, E, ra, rb] of caps) { // oturunca uyluk yataydır: yatay ışın üstünü örtmez, kumaş bacaktan dik çıkarılır
      const o = v * 3, bx = E[0] - A[0], by = E[1] - A[1], bz = E[2] - A[2], k = clamp(((pos[o] - A[0]) * bx + (pos[o + 1] - A[1]) * by + (pos[o + 2] - A[2]) * bz) / (bx * bx + by * by + bz * bz)), ex = pos[o] - A[0] - bx * k, ey = pos[o + 1] - A[1] - by * k, ez = pos[o + 2] - A[2] - bz * k, l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, m = (lerp(ra, rb, k) - l) * seat; if (m <= 0) continue;
      for (const q of [o, o + NR * NA * 3]) { pos[q] += (ex / l) * m; pos[q + 1] += (ey / l) * m; pos[q + 2] += (ez / l) * m; }
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const jj = Math.min(j, NR - 2), v = j * NA + i, a = ((jj) * NA + ((i + 1) % NA)) * 3, b = (jj * NA + ((i + NA - 1) % NA)) * 3, c = (Math.max(0, jj - 1) * NA + i) * 3, d = (Math.min(NR - 2, jj + 1) * NA + i) * 3, ux = pos[a] - pos[b], uy = pos[a + 1] - pos[b + 1], uz = pos[a + 2] - pos[b + 2], vx = pos[c] - pos[d], vy = pos[c + 1] - pos[d + 1], vz = pos[c + 2] - pos[d + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = -Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; nor[v * 3] = -x; nor[v * 3 + 1] = -y; nor[v * 3 + 2] = -z; const o = (NR * NA + v) * 3; nor[o] = x; nor[o + 1] = y; nor[o + 2] = z; }
  }
  return { pos, nor, rest, aC, ao, index, update, R0 };
}

/** Ağ verisinden three.js geometrisi: konum ve normal her karede yazılır. */
export function toGeometry(M, extra = {}) {
  const g = new THREE.BufferGeometry(), dyn = (a) => new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(new Float32Array(M.pos))); g.setAttribute('normal', dyn(new Float32Array(M.nor))); g.setIndex(new THREE.BufferAttribute(M.index, 1));
  g.setAttribute('aRest', new THREE.BufferAttribute(M.rest ?? M.pos, 3));
  if (M.aC) { g.setAttribute('aC', new THREE.BufferAttribute(M.shoulder ? M.aC.slice() : M.aC, 4).setUsage(M.shoulder ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage)); g.setAttribute('aAO', new THREE.BufferAttribute(M.ao, 1)); }
  if (!M.aC) { const n = M.ao.length, a = M.aIn ?? new Float32Array(n * 2); if (!M.aIn) for (let i = 0; i < n; i++) a[i * 2 + 1] = M.ao[i]; g.setAttribute('aIn', new THREE.BufferAttribute(a, 2)); }
  for (const [k, [a, n]] of Object.entries(extra)) g.setAttribute(k, new THREE.BufferAttribute(a, n));
  return g;
}
export const reskin = (g, M, bones, far = false) => { skin(M, bones, g.attributes.position.array, g.attributes.normal.array); if (M.shoulder) { M.shoulder(g.attributes.position.array, g.attributes.normal.array, g.attributes.aC.array, bones, far); g.attributes.aC.needsUpdate = true; } g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; };
export { mir, mirQ, norm, qmul, qrot, qslerp, qinv, place, sub, add };
