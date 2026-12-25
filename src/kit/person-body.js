// İnsan oyuncunun gövdesi: yaşa göre oranlar, iskelet, pozdan kemiklere çözüm, elbiseler, eller ve ayakkabılar.
// Duruş (rest) uzayı: ayaklar y = 0'da, yüz +z'ye bakar, +x oyuncunun solu, kollar 46° açık (A duruşu). Uzunluklar boyun (H) oranıdır.
import * as THREE from 'three';
import { clamp, lerp, ss, smin, smax, ell, cone, rbox, surfaceNets, mirrorMesh, skin, bindMesh, bone, qmul, qx, qy, qz, qinv, qrot, qslerp, qbasis, add, sub, dot, cross, norm, mix3, place, twoBone } from './person-sdf.js';
import { bipedGait, GAITS } from './motion.js';

const AGE = { child: { H: 1.5, heads: 4.7 }, teen: { H: 1.92, heads: 5.75 }, adult: { H: 2.2, heads: 6.25 }, elder: { H: 2.08, heads: 6.1 } };
export const AGES = Object.keys(AGE);
export const BUILDS = ['slim', 'average', 'sturdy', 'heavy'];
export const B = { P: 0, S: 1, C: 2, cL: 3, uL: 4, fL: 5, hL: 6, cR: 7, uR: 8, fR: 9, hR: 10, tL: 11, sL: 12, aL: 13, oL: 14, tR: 15, sR: 16, aR: 17, oR: 18 };
const NB = 19, ARM_A = 0.80;

/** Oranlar: yaş, cinsiyet, yapı ve boydan bütün ölçüler (sahne birimi). */
export function bodyDims({ age, sex, build = 'average', height }) {
  const A = AGE[age], ch = age === 'child', tn = age === 'teen', male = sex === 'male' && !ch, H = height ?? A.H * (age === 'adult' || age === 'elder' ? (male ? 1.03 : 0.965) : 1), k = ch ? 1 : tn ? 0.4 : 0;
  const w = { slim: 0.92, average: 1, sturdy: 1.1, heavy: 1.2 }[build], bel = build === 'heavy' ? 1 : build === 'sturdy' ? 0.35 : 0, hh = H / A.heads, s = (m, f, c) => lerp(male ? m : f, c, k) * H;
  const neckY = H - hh * lerp(male ? 1.20 : 1.24, 1.13, k), D = {
    H, hh, ch, male, k, bel, w, headY: H - 0.493 * hh, neckY,
    shX: s(0.089, 0.0725, 0.073) * lerp(1, w, 0.6), shY: neckY - H * lerp(0.060, 0.050, k), shR: s(0.031, 0.0245, 0.0265) * w,
    hipX: 0.046 * H * lerp(1, w, 0.5), hipY: H * lerp(0.505, 0.452, k), ankY: 0.052 * H,
    ua: H * lerp(0.162, 0.148, k), fa: H * lerp(0.138, 0.124, k), hand: H * lerp(male ? 0.096 : 0.090, 0.090, k),
    cw: s(0.088, 0.075, 0.080) * w, cd: s(0.063, 0.055, 0.061) * w, ww: s(0.079, 0.064, 0.077) * lerp(w, w * 1.12, bel), wd: s(0.058, 0.049, 0.062) * lerp(w, w * 1.15, bel), pw: s(0.083, 0.089, 0.080) * w, pd: s(0.064, 0.065, 0.063) * w,
    aR: [s(0.030, 0.025, 0.027) * w, s(0.023, 0.0195, 0.022) * w, s(0.0165, 0.0142, 0.0175) * lerp(1, w, 0.5)], lR: [s(0.043, 0.043, 0.040) * w, s(0.0275, 0.0255, 0.0275) * w, s(0.0285, 0.0270, 0.0275) * w, s(0.0175, 0.0158, 0.0185) * lerp(1, w, 0.5)],
    foot: H * lerp(male ? 0.146 : 0.136, 0.150, k), footW: H * lerp(male ? 0.0255 : 0.0225, 0.0265, k), stoop: age === 'elder' ? 0.14 : 0,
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
  const wl = wk.lean ?? 0, lean = (p.lean ?? 0) - wl, sl = clamp(lean, -0.32, 0.75) + (aT === 'bow' ? lean * 0.9 : 0), rigX = lean - clamp(lean, -0.32, 0.75), st = clamp(p.tilt ?? 0, -0.26, 0.26), rigZ = (p.tilt ?? 0) - st, down = Math.max(Math.abs(Math.sin(rigX)), Math.abs(Math.sin(rigZ)));

  // ── Bacaklar ──
  let L = null, R = null, dl = 0, air = 0, stepYaw = 0, dyR = 0;
  const yaw = p.rotY ?? 0, ph = wk.phase ?? 0;
  if (w > 0 && wk.F != null) {
    W_.F = wk.F; W_.duty = wk.duty ?? 0.5; W_.lift = G.lift * w * hs * (1 + 0.55 * (wk.run ? 1 : 0)); W_.roll = G.roll * w; W_.hop = G.hop * w * hs * 0.8; W_.bounce = G.bounce; W_.crouch = G.crouch; W_.len = D.leg; W_.hip = 0.036 * H;
    bipedGait(ph, W_, G_); L = G_.L; R = G_.R; air = W_.hop * G_.air;
    dl = Math.atan2(Math.sin((wk.dir ?? 0) - yaw), Math.cos((wk.dir ?? 0) - yaw)) * Math.min(1, w * 3);
    stepYaw = clamp((L.d - R.d) / (2 * Math.max(0.05, wk.F))) * 1; stepYaw = ((L.d - R.d) / (2 * Math.max(0.05, wk.F))) * w; dyR = Math.sin(2 * Math.PI * (G_.sigma - 0.37)) * w;
  } else if (w > 0) { const d = Math.sin(ph) * 0.3 * w * hs; L = { d: -d, h: Math.max(0, Math.cos(ph)) * 0.08 * w * hs, rho: 0 }; R = { d, h: Math.max(0, -Math.cos(ph)) * 0.08 * w * hs, rho: 0 }; }
  const hx = 0.021 * H * wgt, sway = G.sway * 0.7 * hs * Math.cos(ph) * w, footOut = 0.13 * (1 - w) + 0.05, cs = Math.cos(dl), sn = Math.sin(dl);
  const foot = (g, s) => { // ayak: bilek yeri ve dönüşü. Topuk kalkıkken parmak kökünden, inerken topuktan döner
    const rho = (g?.rho ?? 0) * (1 - sit) + 0.5 * toes + (s > 0 ? 0.5 : 0.75) * tuck, h = (g?.h ?? 0) + tuck * 0.10 * H * (s > 0 ? 1 : 0.8), d = (g?.d ?? 0), pv = rho >= 0 ? [0, 0.012 * H, 0.062 * H] : [0, 0, -0.036 * H], a = qrot(qx(rho), sub([0, D.ankY, D.an[2]], pv));
    const stance = lerp(D.hipX * (1.06 - 0.42 * w), D.hipX * 1.3, sit), lx = s * stance, z0 = a[2] + pv[2] - tuck * 0.05 * H, y = a[1] + pv[1] + h, q = qmul(qy(dl + s * footOut), qx(rho));
    const px = lx * lerp(1, cs * cs + 0.4 * sn * sn, 1) + sn * (d + z0 * 0) + s * footOut * z0 * 0, pz = cs * d - lx * sn * 0.6 + z0;
    return { an: [px, y, pz], q, toe: rho > 0 ? -rho * clamp(1 - h / (0.03 * H)) : 0 };
  };
  const FL = foot(L, 1), FR = foot(R, -1), seatZ = -0.03 * H * sit;
  // Otururken: kalça yere iner, dizler bükülü, ayaklar önde.
  const seat = (f, s) => { f.an = mix3(f.an, [s * D.hipX * 1.75, D.ankY, 0.305 * H + (s > 0 ? 0.02 : -0.015) * H], sit); };
  seat(FL, 1); seat(FR, -1);
  const Lm = D.leg * 2 * 0.9965, px = hx + sway, lim = (f, s) => { const dx = f.an[0] - (px + s * D.hipX), dz = f.an[2]; return f.an[1] + Math.sqrt(Math.max(0.04 * H * H, Lm * Lm - dx * dx - dz * dz)); };
  let py = smin(Math.min(D.hipY + 0.04 * H * toes, D.hipY + 0.5 * H), smin(lim(FL, 1), lim(FR, -1), 0.008 * H), 0.004 * H) - (0.003 + 0.022 * (wk.run ? 1 : 0)) * H * w + 0.007 * H * dyR * G.bounce - G.crouch * w * hs - cr * H * 0.42 + air;
  const lift = tuck * 0.03 * H; py = lerp(py, 0.088 * H * D.w, sit) + lift * 0;
  const bk = clamp(sl, 0, 0.8); // öne eğilirken kalça geriye gider
  const pel = [px, py, seatZ - 0.10 * H * bk * (1 - sit) - 0.10 * H * cr * (1 - sit)];
  const roll = -0.05 * wgt - 1.2 * sway / hs * 0.5, pq = qmul(qy(-0.13 * stepYaw), qmul(qz(roll * -1 + (wk.bank ?? 0) * 0.5 + st * 0.3), qx(wl * 0.4 + sl * 0.42 + cr * 0.30 - 0.22 * sit - 0.02)));
  const set = (i, q, pos) => { bones[i].q = q; bones[i].p = pos; };
  set(B.P, pq, pel);
  // ── Omurga ──
  const chestYaw = 0.22 * stepYaw * Math.min(1, G.arm * 1.3), sq1 = qmul(pq, qmul(qy(chestYaw * 0.5), qmul(qz(-roll * 0.2 + st * 0.35 + 0.04 * wgt + (wk.bank ?? 0) * 0.25), qx(sl * 0.36 + wl * 0.3 + cr * 0.15 + 0.12 * sit + D.stoop * 0.5 + 0.02))));
  set(B.S, sq1, place(bones[B.P], bones[B.S].r));
  const laugh = aT === 'laugh' ? env * 0.06 * Math.sin(act.u * Math.PI * 14) : 0, cq = qmul(sq1, qmul(qy(chestYaw * 0.5), qmul(qz(-roll * 0.4 + st * 0.35 + 0.03 * wgt), qx(sl * 0.22 + wl * 0.2 + D.stoop * 0.5 - 0.012 * br + laugh))));
  set(B.C, cq, place(bones[B.S], bones[B.C].r));
  const C = bones[B.C], P0 = bones[B.P], cv = (v) => place(C, v), cd = (v) => qrot(cq, v);

  // ── Baş: yön pozdan (gövde uzayında) gelir; omurganın eğimi başta yarı yarıya söner ──
  const hf = S ? clamp(S.f[0] * 0.6 - S.y[0] * 0.5, -0.12, 0.12) : 0, headP = (p.headPitch ?? 0) * 0.92 + hf + G.head * w - wl * 0.3 + sl * 0.45 + (D.stoop ? 0.04 : 0);
  const hq = qmul(qy(p.headYaw ?? 0), qmul(qx(headP), qz((p.headTilt ?? 0) * 0.9 + st * 0.3 - 0.02 * wgt)));
  const nk = cv([0, D.neckY - 0.01 * H, -0.012 * H]), a0 = [0, D.headY - 0.30 * D.hh, -0.07 * D.hh], na = sub(a0, [0, D.neckY - 0.01 * H, -0.012 * H]), nq = qslerp(cq, hq, 0.5), hp = add(nk, qrot(nq, na));
  const head = { q: hq, p: add(hp, qrot(hq, sub([0, D.headY, 0], a0))) }, hv = (v) => add(head.p, qrot(hq, [v[0] * D.hh, v[1] * D.hh, v[2] * D.hh])); // baş birimindeki nokta

  // ── Kollar ──
  const lock = [Math.max(p.armLock ?? 0, p.armLockL ?? 0), Math.max(p.armLock ?? 0, p.armLockR ?? 0)], sA = Math.sin(ph - 0.35), paws = (G.paws ?? 0) * w, hold = p.hold, HR = HOLD_R[hold?.kind], fingers = [], hands = [];
  const af = S ? clamp(-S.f[1] * 1.1, -0.3, 0.3) : 0, as = S ? clamp(S.s[1] * 0.9, -0.2, 0.2) : 0, sleeps = aT === 'sleep' ? env : 0;
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, m = (v) => (i ? mir(v) : v), a = (i ? p.armR : p.armL) ?? 0.12, sw0 = (i ? p.swingR : p.swingL) ?? 0, lk = lock[i], hang = Math.max(0, 1 - Math.abs(a - 0.12) * 1.2 - Math.abs(sw0)) * (1 - lk), raise = ss(0.5, 1.5, a);
    const gaitS = -s * sA * Math.min(G.arm, 0.95) * 0.78 * w * (1 - lk), swg = sw0 + gaitS - 0.75 * paws * (1 - lk) + af * hang;
    const inward = clamp((0.08 - a) / 0.28) * clamp(-sw0 * 1.6), fwd = Math.max(0, -swg);
    let eb = 0.16 + 0.10 * (1 - w) * hang + (0.42 * fwd) * (aT === 'point' && i ? 0.05 : 1) + inward * 0.95 + (wk.run ? 1.15 : 0.12) * w * (1 - lk) + 0.9 * paws + 0.35 * raise * (1 - ss(2.0, 2.7, a)) - 0.25 * Math.max(0, gaitS) + 0.25 * cr;
    const sh = swg * (1 - 0.32 * inward) + 0.18 * eb * (wk.run ? w : 0) + (fwd ? 0.16 * fwd : 0), out = a * (hang > 0 ? lerp(1, 0.62, hang) : 1) + G.armOut * w * (1 - lk) * 0.6 + (0.02 + Math.max(0, s * as)) * hang + (D.bel * 0.10 + D.k * 0.03 + (D.armOut ?? 0)) * (1 - raise);
    const ce = Math.cos(out), dir = [Math.sin(out), -ce * Math.cos(sh), -ce * Math.sin(sh)];
    // Köprücük: kol kalkınca omuz da kalkar.
    const up = ss(0.9, 2.6, a) + 0.35 * ss(0.7, 2.0, fwd), shrug = aT === 'shrug' ? Math.sin(Math.PI * act.u) : 0, rise = 0.030 * H * up - 0.015 * H * (1 - ss(0.2, 1.0, a)) + 0.022 * H * shrug + 0.0025 * H * br - 0.006 * H * (p.face?.mood === 'sad' ? 1 : 0) + 0.01 * H * (aT === 'shiver' ? env : 0);
    const cb = bones[i ? B.cR : B.cL], uB = bones[i ? B.uR : B.uL], fB = bones[i ? B.fR : B.fL], hB = bones[i ? B.hR : B.hL], cl = qmul(cq, qz(s * rise / D.shX * 0.9));
    cb.q = cl; cb.p = cv(cb.r); const root = place(cb, uB.r);
    // İleri kinematik: dirsek öne (kalkmış kolda yukarı ve içe) bükülür.
    let bend = norm(mix3([-0.25 * (1 - raise) - 0.45 * inward, 0.12, 1], [-0.55, 0.85, 0.35], raise)); bend = norm(add(bend, dir, -dot(bend, dir)));
    const fd = add([dir[0] * Math.cos(eb), dir[1] * Math.cos(eb), dir[2] * Math.cos(eb)], bend, Math.sin(eb));
    let hand = add(add(root, cd(m(dir)), D.ua), cd(m(fd)), D.fa), pole = cd(m([-bend[0], -bend[1], -bend[2]])), palm = cd(m(norm(mix3(mix3([-1, 0, -0.15], [-0.35, 0, 1], raise), [-0.9, 0.35, -0.2], clamp(fwd))))), bendF = null;
    const g = { relax: 1, open: 0, grip: 0, point: 0 }, want = (kind, k) => { k = clamp(k); for (const n in g) g[n] *= 1 - k; g[kind] += k; };
    // Hedefe uzanan kol: t (gövde uzayı), dirseğin yönü pl, avuç pm, parmak yönü ff (yoksa ön kolu izler), k ağırlık.
    const reach = (t, k, pl, pm, ff) => { k = clamp(k); if (k <= 0) return; hand = mix3(hand, t, k); if (pl) pole = norm(mix3(pole, cd(m(pl)), k)); if (pm) palm = norm(mix3(palm, pm, k)); if (ff) bendF = { v: ff, k }; };
    if (sit > 0 && hang > 0) reach(add(cv(m([D.hipX * 2.0, D.hipY + 0.135 * H, 0.185 * H])), [0, 0, 0], 1), sit * hang * 0.9, [0.8, -0.6, -0.5], cd([0, -1, 0]));
    if (raise > 0.3) want('open', raise);
    if (inward > 0.3 && fwd > 1.1) want('open', 0.5);
    const both = Math.max(0, Math.min(-(p.swingL ?? 0), -(p.swingR ?? 0))), chestM = (x, y, z) => cv(m([x, y, z]));
    if (hold && !['balloon', 'umbrella', 'sign'].includes(hold.kind)) {
      const k = ss(0, 0.6, both + lk * 0.5), r = (HR ?? 0.2) * (hold.scale ?? 1), sm = r < 0.16, c0 = holdAt(D, hold.mode === 'carry' ? 'carry' : 'hands', both, r, aT === 'eat' ? env : 0, cv, hv);
      reach(add(c0, cd(m([sm ? r * 0.55 : r * 0.92, sm ? -0.02 * H : -r * 0.25, sm ? -0.01 * H : -r * 0.18]))), k, [0.75, -0.75, -0.35], cd(m([-1, 0.25, 0])), cd(m([-0.15, 0.25, 1]))); want('grip', k * 0.55); if (!sm) want('open', k * 0.4);
    } else if (hold && !i) { // balon, şemsiye, tabela: sol elde
      const t = leftAt(D, hold.kind, cv); reach(t, 1, [0.6, -0.9, -0.3], cd([-0.7, 0, 0.6]), cd([-0.1, 0.9, 0.5])); want('grip', 1);
    } else if (['throw', 'catch', 'give'].includes(aT)) { const k = ss(0.2, 0.7, both), c0 = holdAt(D, 'hands', both, 0.2, 0, cv, hv); reach(add(c0, cd(m([0.2, 0, -0.02]))), k, [0.75, -0.75, -0.35], cd(m([-1, 0.25, 0])), cd(m([-0.1, 0.35, 1]))); want('open', k); }
    if (env > 0) switch (aT) {
      case 'think': if (i) { reach(hv([-0.10, -0.62, 0.36]), env, [0.35, -1, 0.1], cd([0.45, 0.35, -0.8]), cd([0.25, 0.85, 0.25])); want('grip', env * 0.8); } else { reach(chestM(-0.045 * H, D.wY + 0.025 * H, D.wd + 0.055 * H), env, [0.9, -0.6, -0.2], cd([0, 0.2, -1]), cd([-1, 0.1, 0.1])); } break;
      case 'facepalm': if (i) { reach(hv([-0.20, -0.14, 0.56]), env, [0.55, -0.9, 0.35], qrot(hq, [0.15, 0, -1]), qrot(hq, [0.55, 0.85, -0.1])); want('open', env * 0.85); } break;
      case 'yawn': { const k = clamp((-(p.swingR ?? 0)) / 2); if (i) { reach(hv([-0.13, -0.42, 0.56]), k, [0.55, -0.9, 0.25], qrot(hq, [0.2, 0, -1]), qrot(hq, [0.5, 0.85, 0])); want('open', k * 0.8); } break; }
      case 'eat': if (!hold) { reach(hv([s * 0.16, -0.46, 0.56]), env, [0.7, -0.8, 0.1], cd(m([-0.6, 0.2, -0.7])), cd(m([-0.4, 0.8, 0]))); want('grip', env); } break;
      case 'clap': { const o = 0.5 + 0.5 * Math.cos(act.u * Math.PI * 6); reach(chestM(0.012 * H + 0.075 * H * o, D.cY - 0.005 * H, 0.185 * H), env, [0.8, -0.8, -0.2], cd(m([-1, 0, 0.05])), cd(m([-0.1, 0.72, 0.7]))); want('open', env); break; }
      case 'laugh': reach(chestM(0.045 * H, D.wY + (i ? 0.03 : -0.005) * H, D.wd + 0.045 * H), env, [0.9, -0.5, -0.2], cd(m([0, 0, -1])), cd(m([-0.95, -0.1, 0.2]))); want('open', env * 0.5); break;
      case 'shiver': { const r = 0.006 * H * Math.sin((p.time ?? 0) * 40); reach(chestM(-0.075 * H, D.cY + (i ? 0.005 : -0.028) * H + r, D.cd + (i ? 0.062 : 0.040) * H), env, [0.7, -0.9, 0.1], cd(m([0.15, 0, -1])), cd(m([-0.9, 0.35, -0.15]))); want('open', env * 0.5); break; }
      case 'hug': { // karşıdakinin sırtına uzanır; boyu kısaysa kollar aşağı iner
        const hg = act.hug ?? { d: 0.34 * H, h: H }, z = clamp(hg.d + 0.05 * H, 0.16 * H, 0.34 * H), y = clamp(hg.h * 0.56, D.wY + 0.02 * H, D.shY) + (i ? 0.03 : -0.03) * H, t0 = chestM(0.050 * H, y, z);
        reach(t0, env, [0.95, -0.35, -0.1], cd(m([-0.6, 0, -0.8])), cd(m([-0.8, 0.05, 0.6]))); want('open', env * 0.7); break; }
      case 'shrug': { const k = Math.sin(Math.PI * act.u); reach(chestM(D.shX + 0.085 * H, D.wY + 0.06 * H, 0.12 * H), k, [0.3, -1, -0.5], cd(m([0, 1, 0.15])), cd(m([0.75, 0.1, 0.65]))); want('open', k); break; }
      case 'wave': if (!i) { const o = Math.sin(act.u * Math.PI * 7); reach(chestM(D.shX + (0.085 + 0.045 * o) * H, D.shY + 0.165 * H, 0.055 * H), env, [0.9, -0.75, -0.1], cd([0.05, 0, 1]), cd([0.28 * o + 0.05, 1, 0.05])); want('open', env); } break;
      case 'point': if (i) want('point', env); break;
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
    const s = i ? -1 : 1, T = bones[i ? B.tR : B.tL], K = bones[i ? B.sR : B.sL], A = bones[i ? B.aR : B.aL], O = bones[i ? B.oR : B.oL], root = place(P0, T.r);
    const kn = twoBone(root, f.an, D.leg, D.leg, norm(mix3([Math.sin(dl) + s * (0.10 + 0.14 * cr), 0, Math.cos(dl)], [s * 0.28, 0.75, 0.6], sit)), 1);
    T.q = kn.up; T.p = root; K.q = kn.lo; K.p = kn.mid; A.q = f.q; A.p = kn.end; O.q = qmul(f.q, qx(f.toe)); O.p = place(A, O.r);
  }
  const drop = 0.115 * H * Math.abs(Math.sin(rigZ)) + 0.075 * H * Math.abs(Math.sin(rigX));
  return { head, fingers, hands, rigX, rigZ, raise: drop, down, cv, hv, chestQ: cq, wgt, sit, w };
}
/** Eşyanın iki el arasındaki yeri (gövde uzayı): both, kolların öne kalkışı (radyan). */
export function holdAt(D, mode, both, r, eat, cv, hv) {
  const H = D.H;
  if (mode === 'carry') return cv([0, D.wY + 0.07 * H, D.cd + r * 0.95 + 0.012 * H]);
  const a = clamp(both, 0.5, 2.6), R = D.ua + D.fa * 0.78, c = cv([0, D.shY - R * Math.cos(a) - 0.02 * H, Math.max(D.cd + r * 0.9, R * Math.sin(a))]);
  return eat > 0 ? mix3(c, hv([0, r < 0.16 ? -0.40 : -0.66, 0.46 + r * 0.5 / D.hh]), eat) : c;
}
export const leftAt = (D, kind, cv) => (kind === 'balloon' ? cv([D.shX + 0.05 * D.H, D.shY - 0.015 * D.H, 0.13 * D.H]) : cv([D.shX + 0.035 * D.H, D.cY - 0.02 * D.H, 0.165 * D.H]));

// ───────────────────────── İskelet ve ağırlıklar ─────────────────────────
export function skeleton(D) {
  const H = D.H, L = [], m = mir;
  L[B.P] = [0, D.hipY, 0]; L[B.S] = [0, lerp(D.hipY, D.wY, 0.75), -0.004 * H]; L[B.C] = [0, lerp(D.wY, D.cY, 0.45), -0.006 * H];
  L[B.cL] = [0.018 * H, D.shY + 0.004 * H, 0]; L[B.uL] = D.sh; L[B.fL] = D.el; L[B.hL] = D.wr; L[B.tL] = D.hip; L[B.sL] = [D.hipX, D.hipY - D.leg, 0]; L[B.aL] = [D.hipX, D.ankY, 0]; L[B.oL] = [D.hipX, 0.014 * H, 0.062 * H];
  for (const [a, b] of [[B.cL, B.cR], [B.uL, B.uR], [B.fL, B.fR], [B.hL, B.hR], [B.tL, B.tR], [B.sL, B.sR], [B.aL, B.aR], [B.oL, B.oR]]) L[b] = m(L[a]);
  return Array.from({ length: NB }, (_, i) => bone(L[i]));
}
/** Gövde, kol ve bacak ağırlıkları (duruş noktasından). part: 'top' | 'legs' */
const weights = (D, part, off = 0) => (x, y, z) => {
  const H = D.H, s = x >= 0 ? 0 : 4, ax = Math.abs(x), out = [];
  if (part === 'legs') {
    const leg = 1 - ss(D.hipY - 0.045 * H, D.hipY + 0.022 * H, y), side = ss(-0.012 * H, 0.012 * H, x), kn = 1 - ss(D.hipY - D.leg - 0.028 * H, D.hipY - D.leg + 0.028 * H, y), an = 1 - ss(D.ankY - 0.01 * H, D.ankY + 0.03 * H, y);
    const sp = ss(lerp(D.hipY, D.wY, 0.5), D.wY, y);
    out.push([B.P, (1 - leg) * (1 - sp)], [B.S, sp]);
    for (const [k, sd] of [[side, 0], [1 - side, 4]]) if (k > 0) out.push([B.tL + sd, leg * k * (1 - kn)], [B.sL + sd, leg * k * kn * (1 - an)], [B.aL + sd, leg * k * kn * an]);
    return out;
  }
  const dx = ax - D.sh[0], dy = y - D.sh[1], t = dx * D.adir[0] + dy * D.adir[1], n = dx * D.adir[1] - dy * D.adir[0], far = 0.05 * H * ss(0.15 * H, 0.19 * H, t), arm = ss(-0.004 * H, 0.062 * H, t) * ss(D.aR[0] + off + 0.020 * H + far, D.aR[0] + off + 0.003 * H + far, n) * ss(D.sh[0] - 0.03 * H, D.sh[0] + 0.012 * H, ax + Math.max(0, -dy) * 0.0);
  const fo = ss(D.ua - 0.03 * H, D.ua + 0.03 * H, t), ha = ss(D.ua + D.fa - 0.014 * H, D.ua + D.fa + 0.014 * H, t), cl = (1 - arm) * ss(0.02 * H, D.sh[0], ax) * ss(D.cY - 0.02 * H, D.shY, y) * 0.85, b = 1 - arm - cl;
  const s1 = ss(D.hipY + 0.01 * H, D.wY, y), s2 = ss(lerp(D.hipY, D.wY, 0.8), lerp(D.wY, D.cY, 0.75), y);
  out.push([B.P, b * (1 - s1)], [B.S, b * s1 * (1 - s2)], [B.C, b * s1 * s2], [B.cL + s, cl], [B.uL + s, arm * (1 - fo)], [B.fL + s, arm * fo * (1 - ha)], [B.hL + s, arm * fo * ha]);
  return out;
};

// ───────────────────────── Yontma: çıplak gövde ölçüsü üstüne giysiler ─────────────────────────
function torsoField(D, o0, straight = false) { // o: kumaşın payı
  const H = D.H, c = [0.010 * H, D.shY + 0.034 * H, -0.010 * H], e = add(D.sh, [0, 0, 0]);
  return (ax, y0, z) => {
    const o = straight ? o0 + 0.007 * H * ss(D.wY, D.hipY, y0) : o0, y = straight ? Math.max(y0, D.hipY + 0.012 * H) : y0; // üst giysi kalçadan aşağı düz iner
    let d = ell(ax, y - D.cY + 0.012 * H, z + 0.002 * H, D.cw + o, 0.128 * H + o, D.cd + o);
    d = smin(d, cone(ax, y, z, c, e, D.shR * 0.95 + o, D.shR * 0.80 + o * 0.9), 0.045 * H);
    d = smin(d, ell(ax, y - D.wY, z - 0.004 * H * (1 + 3 * D.bel), D.ww + o, 0.105 * H + o, D.wd + o), 0.06 * H);
    if (D.bel) d = smin(d, ell(ax, y - D.wY + 0.018 * H, z - 0.034 * H, 0.066 * H * D.bel + 0.01 * H + o, 0.062 * H + o, 0.046 * H * D.bel + o), 0.05 * H);
    d = smin(d, ell(ax, y - D.hipY - 0.016 * H, z + 0.003 * H, D.pw + o, 0.078 * H + o, D.pd + o), 0.05 * H);
    if (!D.male && D.k < 0.8) d = smin(d, ell(ax - 0.038 * H, y - D.cY - 0.002 * H, z - 0.048 * H, 0.032 * H + o, 0.032 * H + o, 0.026 * H * (1 - 0.6 * D.k) + o), 0.035 * H);
    return d;
  };
}
function armField(D, o, { to = 1, cuff = 0, puff = 0 } = {}) { // to: 0–1 (kolun ne kadarı; 1 bilek)
  const L = D.ua + D.fa, end = L * to, r = D.aR;
  return (ax, y, z) => {
    const dx = ax - D.sh[0], dy = y - D.sh[1], t = clamp((dx * D.adir[0] + dy * D.adir[1]) / L, 0, 1), px = dx - D.adir[0] * t * L, py = dy - D.adir[1] * t * L, pz = z - D.sh[2], n = Math.sqrt(px * px + py * py + pz * pz);
    const u = t * L / D.ua, R = u < 1 ? lerp(r[0], r[1], u) + 0.0035 * D.H * Math.sin(Math.PI * u) : lerp(r[1], r[2], (t * L - D.ua) / D.fa) + 0.0035 * D.H * Math.sin(Math.PI * clamp((t * L - D.ua) / D.fa * 1.4));
    let d = n - (R + o * (1 + puff * Math.sin(Math.PI * clamp(t / to))) + cuff * ss(end - 0.03 * D.H, end, t * L));
    return smax(d, dx * D.adir[0] + dy * D.adir[1] - end, 0.006 * D.H);
  };
}
function legField(D, o, { to = 0, flare = 0, split = 0.02 } = {}) { // to: paçanın yerden yüksekliği (oran)
  const r = D.lR, H = D.H;
  return (ax, y, z) => {
    const u = clamp((D.hipY - y) / D.leg, 0, 2), R = u < 1 ? lerp(r[0], r[1], ss(0, 1.05, u)) : lerp(r[1], r[3], ss(0.1, 1, u - 1)) + (r[2] - r[1] + 0.006 * H) * Math.sin(Math.PI * clamp((u - 1) * 1.5));
    const dx = ax - D.hipX, dz = z + 0.006 * H * Math.max(0, u - 1) + (u > 1 ? 0.004 * H * Math.sin(Math.PI * clamp((u - 1) * 1.5)) : 0), top = Math.max(0, y - D.hipY);
    let d = Math.sqrt(dx * dx + dz * dz + top * top) - R - o - flare * Math.max(0, u - 0.7) * H;
    d = smax(d, -(ax - split * 0.10 * H), 0.004 * H);
    return smax(d, to * H - y, 0.006 * H);
  };
}
const fold = (x, y, z, H) => { const a = x / H, b = y / H, c = z / H; return (Math.sin(b * 62 + Math.sin(a * 21 + c * 13) * 2.1) * 0.5 + Math.sin(b * 37 - a * 26 + c * 17) * 0.5); };

/** Ağa kumaş verisi ekler: aC (çevre, boy, kıvrım, ribana). */
function clothData(M, D, fn) { const n = M.ao.length, a = new Float32Array(n * 4); for (let v = 0; v < n; v++) a.set(fn(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]), v * 4); M.aC = a; return M; }
const RES = { high: 1, low: 1.5 };
/**
 * Üst giysi: gövde + kollar. o: { off (kumaş payı), hem (yerden, H oranı), sleeve 0–1, collar: 'crew'|'turtle'|'hood'|'shirt'|'coat'|'fur', puff, rib, fuzz }.
 */
export function sculptTop(D, o, neckR, lod = 'high') {
  const H = D.H, off = o.off * H, T = torsoField(D, off, true), A = armField(D, off * 0.8 + (o.arm ?? 0) * H, { to: o.sleeve, puff: o.puff ?? 0, cuff: (o.cuff ?? 0) * H }), nb = D.neckY, hem = o.hem * H, nr = neckR + 0.004 * H, col = o.collar;
  const f = (x, y, z) => {
    const ax = Math.abs(x); let d = smin(smax(T(ax, y, z), hem - y, 0.007 * H), A(ax, y, z), (0.022 + off / H) * H); // etek ucu yalnız gövdeyi keser, kol uzun kalır
    d += (o.fold ?? 0.002) * H * fold(x, y, z, H) * (0.25 + 0.75 * Math.exp(-(((y - D.wY) / (0.07 * H)) ** 2)) + 0.6 * ss(D.sh[0], D.sh[0] + 0.05 * H, ax));
    if (o.quilt) d -= 0.0048 * H * Math.sqrt(Math.abs(Math.sin(Math.PI * (y - Math.max(0, ax - D.shX) * 0.8) / (0.050 * H))));
    const yy = y + 0.42 * z, rr = Math.sqrt(x * x + ((z + 0.012 * H) * 0.96) ** 2);
    if (col === 'turtle') d = smin(d, rbox(rr - nr - 0.004 * H, yy - nb - 0.020 * H, 0, 0.0085 * H, 0.032 * H, 1, 0.0085 * H), 0.012 * H);
    else if (col === 'crew') d = smin(d, Math.hypot(rr - nr - 0.006 * H, yy - nb - 0.006 * H) - 0.0085 * H, 0.008 * H);
    else if (col === 'shirt' || col === 'coat') { const k = col === 'coat' ? 1.35 : 1, op = ss(0.0, 0.03 * H, ax) * 1 + (z < 0 ? 1 : 0), h = 0.026 * H * k; d = smin(d, rbox(rr - nr - 0.008 * H * k - (yy - nb) * 0.12 - 0.006 * H * (yy < nb + h ? 1 : 0), yy - nb - h * 0.55, 0, 0.0065 * H * k, h, 1, 0.006 * H) + (1 - Math.min(1, op)) * 0.02 * H, 0.007 * H); }
    else if (col === 'hood' || col === 'fur') { const bk = ss(-0.05 * H, 0.03 * H, -z), t = Math.hypot(rr - nr - (0.014 + 0.020 * bk) * H, yy - nb + 0.002 * H - 0.004 * H * bk) - (0.0125 + 0.021 * bk) * H; d = smin(d, t, 0.010 * H); if (col === 'fur') d = smin(d, Math.hypot(rr - nr - (0.022 + 0.014 * bk) * H, yy - nb - (0.012 + 0.014 * bk) * H) - (0.017 + 0.007 * bk) * H - 0.0022 * H * fold(x * 2.2, y * 2.6, z * 2.2, H), 0.004 * H); }
    return d;
  };
  const ext = D.sh[0] + D.adir[0] * (D.ua + D.fa) * o.sleeve + 0.05 * H, M = surfaceNets(f, [-ext, Math.min(hem, D.sh[1] + D.adir[1] * (D.ua + D.fa) * o.sleeve - 0.045 * H) - 0.02 * H, -0.17 * H, ext, D.neckY + 0.09 * H, 0.19 * H], 0.0068 * H * RES[lod], { ao: 0.022 * H });
  bindMesh(M, weights(D, 'top', off));
  const L = D.ua + D.fa;
  clothData(M, D, (x, y, z) => {
    const ax = Math.abs(x), dx = ax - D.sh[0], dy = y - D.sh[1], t = dx * D.adir[0] + dy * D.adir[1], arm = t > 0.028 * H && ax > D.sh[0], el = Math.exp(-(((t - D.ua) / (0.045 * H)) ** 2)), fur = col === 'fur' && y > nb - 0.42 * z - 0.006 * H;
    const rib = fur || (arm && o.rib && t > L * o.sleeve - 0.026 * H) || (o.rib && !arm && y < hem + 0.028 * H) || (['crew', 'turtle'].includes(col) && y + 0.42 * z > nb + 0.001 * H && Math.hypot(x, z) < nr + 0.02 * H) ? 1 : 0;
    if (arm) { const nx = -dx * D.adir[1] + dy * D.adir[0]; return [Math.atan2(z - D.sh[2], nx) * D.aR[0] * 1.35, t, 0.35 + 0.8 * el, rib]; }
    return [Math.atan2(x, z) * D.cw, y, 0.25 + 0.55 * Math.exp(-(((y - D.wY) / (0.06 * H)) ** 2)), rib];
  });
  M.field = f; M.torso = (x, y, z) => T(Math.abs(x), y, z); return M;
}
/** Pantolon, şort, tayt. */
export function sculptLegs(D, o, lod = 'high') {
  const H = D.H, off = o.off * H, T = torsoField(D, off * 0.9), Lg = legField(D, off, { to: o.to, flare: o.flare ?? 0, split: 0.035 }), top = lerp(D.hipY, D.wY, 0.72), to = o.to * H;
  const f = (x, y, z) => { const ax = Math.abs(x), g = Lg(ax, y, z), hip = smax(T(ax, y, z), D.hipY - 0.035 * H - y, 0.03 * H); let d = smin(g, hip, 0.014 * H); d += (o.fold ?? 0.002) * H * fold(x, y, z, H) * (0.2 + 0.7 * Math.exp(-(((y - D.hipY + D.leg) / (0.06 * H)) ** 2)) + (o.stack ?? 0.9) * Math.exp(-(((y - to - 0.02 * H) / (0.05 * H)) ** 2)) + 0.4 * Math.exp(-(((y - D.hipY + 0.02 * H) / (0.04 * H)) ** 2))); return smax(d, y - top, 0.006 * H); };
  const M = surfaceNets(f, [-0.17 * H, to - 0.02 * H, -0.15 * H, 0.17 * H, top + 0.02 * H, 0.15 * H], 0.0072 * H * RES[lod], { ao: 0.022 * H });
  bindMesh(M, weights(D, 'legs'));
  return clothData(M, D, (x, y, z) => { const low = y < D.hipY - 0.02 * H; return [low ? Math.atan2(Math.abs(x) - D.hipX, z) * D.lR[1] * 1.3 : Math.atan2(x, z) * D.pw, y, 0.2 + 0.7 * Math.exp(-(((y - D.hipY + D.leg) / (0.05 * H)) ** 2)) + 0.6 * Math.exp(-(((y - to) / (0.05 * H)) ** 2)), o.rib && y < to + 0.026 * H ? 1 : 0]; });
}
/** Çıplak ya da çoraplı kol ve bacak teni. aIn: [kan rengi, oyuk]. */
export function sculptSkin(D, part, lod = 'high') {
  const H = D.H, F = part === 'arms' ? armField(D, 0, { to: 1 }) : legField(D, 0, { to: 0.03 }), f = part === 'arms' ? (x, y, z) => F(Math.abs(x), y, z) : (x, y, z) => smax(F(Math.abs(x), y, z), y - D.hipY + 0.02 * H, 0.004 * H);
  const e = D.wr[0] + 0.03 * H, M = surfaceNets(f, part === 'arms' ? [-e, D.wr[1] - 0.04 * H, -0.06 * H, e, D.shY + 0.05 * H, 0.05 * H] : [-0.12 * H, 0.01 * H, -0.08 * H, 0.12 * H, D.hipY, 0.08 * H], 0.0064 * H * RES[lod], { ao: 0.02 * H });
  return bindMesh(M, weights(D, part === 'arms' ? 'top' : 'legs'));
}

// ───────────────────────── Eller ─────────────────────────
// El duruşu: bilek (0,0,0), parmaklar −y, avuç −x (sol el), başparmak +z. Kemikler: 0 el, sonra parmak başına 3.
const FING = [[0.030, 0.94, 0.0112], [0.0095, 1.0, 0.0116], [-0.0105, 0.94, 0.0110], [-0.0290, 0.76, 0.0098]]; // [z, boy, yarıçap] (işaret → serçe), el boyu 0,1·H ölçeğinde
export function sculptHand(D, puff = 0) {
  const h = D.hand, u = h / 0.1, pal = 0.47 * h, J = [bone([0, 0, 0])], kid = 1 + 0.14 * D.k, th = [[-0.004 * u, -0.020 * u, 0.024 * u], [-0.010 * u, -0.041 * u, 0.0405 * u], [-0.0125 * u, -0.0605 * u, 0.0490 * u], [-0.0130 * u, -0.0790 * u, 0.0535 * u]];
  const F = FING.map(([z, l, r]) => { const y0 = -pal + Math.abs(z) * 0.18 * u * 1, L = 0.50 * h * l, zz = z * u * 0.86, seg = [0, 0.44, 0.74, 1].map((t) => [-0.002 * u - 0.004 * u * t * t, y0 - L * t, zz * (1 + 0.10 * t)]); return { seg, r: r * 0.80 * u * kid + puff }; });
  for (const f of F) for (let k = 0; k < 3; k++) J.push(bone(f.seg[k]));
  for (let k = 0; k < 3; k++) J.push(bone(th[k]));
  const finger = (f, x, y, z) => Math.min(cone(x, y, z, f.seg[0], f.seg[1], f.r * 1.04, f.r * 0.97), cone(x, y, z, f.seg[1], f.seg[2], f.r * 0.98, f.r * 0.92), cone(x, y, z, f.seg[2], f.seg[3], f.r * 0.92, f.r * 0.80));
  const wr = D.aR[2] + puff;
  const field = (x, y, z) => {
    let d = rbox(x + 0.001 * u, y + pal * 0.56, z - 0.0005 * u, 0.0118 * u * kid + puff, pal * 0.53, 0.0375 * u + puff * 0.6, 0.0112 * u * kid);
    d = smin(d, ell(x + 0.007 * u, y + pal * 0.50, z - 0.020 * u, 0.0125 * u + puff, 0.024 * u, 0.0165 * u + puff), 0.012 * u);
    d = smin(d, cone(x, y, z, [0, 0.030 * u, 0], [0, -0.012 * u, 0], wr, wr * 0.96), 0.016 * u);
    let g = 1e9; for (const f of F) g = smin(g, finger(f, x, y, z), 0.0022 * u);
    d = smin(d, g, 0.0085 * u);
    const r = 0.0108 * u * kid + puff, t = Math.min(cone(x, y, z, th[0], th[1], r * 1.35, r * 1.05), cone(x, y, z, th[1], th[2], r * 1.05, r * 0.98), cone(x, y, z, th[2], th[3], r * 0.98, r * 0.80));
    return smax(smin(d, t, 0.012 * u), y - 0.026 * u, 0.004 * u);
  };
  const M = surfaceNets(field, [-0.045 * u, -1.12 * h, -0.052 * u, 0.035 * u, 0.035 * u, 0.075 * u], 0.0030 * u, { ao: 0.007 * u });
  bindMesh(M, (x, y, z) => {
    let best = -1, bd = 1e9, second = 1e9; F.forEach((f, i) => { const d = finger(f, x, y, z); if (d < bd) { second = bd; bd = d; best = i; } else if (d < second) second = d; });
    const td = Math.min(cone(x, y, z, th[0], th[1], 0.012 * u, 0.011 * u), cone(x, y, z, th[1], th[3], 0.010 * u, 0.008 * u)), thumb = td < bd && z > 0.014 * u;
    if (thumb) { const a = norm(sub(th[3], th[0])), t = dot(sub([x, y, z], th[0]), a), l1 = Math.hypot(...sub(th[1], th[0])), l2 = l1 + Math.hypot(...sub(th[2], th[1])), k0 = ss(-0.004 * u, 0.016 * u, t) * ss(0.014 * u, 0.024 * u, z), k1 = ss(l1 - 0.006 * u, l1 + 0.006 * u, t), k2 = ss(l2 - 0.005 * u, l2 + 0.005 * u, t); return [[0, 1 - k0], [13, k0 * (1 - k1)], [14, k0 * k1 * (1 - k2)], [15, k0 * k1 * k2]]; }
    const f = F[best], b = 1 + best * 3, k0 = ss(f.seg[0][1] + 0.007 * u, f.seg[0][1] - 0.006 * u, y), k1 = ss(f.seg[1][1] + 0.005 * u, f.seg[1][1] - 0.005 * u, y), k2 = ss(f.seg[2][1] + 0.0045 * u, f.seg[2][1] - 0.0045 * u, y);
    return [[0, 1 - k0], [b, k0 * (1 - k1)], [b + 1, k0 * k1 * (1 - k2)], [b + 2, k0 * k1 * k2]];
  });
  const n = M.ao.length, a = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) { const x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2]; let k = 0, nail = 0; F.forEach((f) => { for (const [q, amt] of [[0, 0.5], [1, 0.45], [2, 0.3]]) if (x > 0) k = Math.max(k, amt * Math.exp(-(((y - f.seg[q][1]) / (0.0045 * u)) ** 2 + ((z - f.seg[q][2]) / (0.007 * u)) ** 2))); k = Math.max(k, 0.6 * Math.exp(-(((y - f.seg[3][1]) / (0.009 * u)) ** 2 + ((z - f.seg[3][2]) / (0.007 * u)) ** 2))); const ny = (y - f.seg[3][1] - 0.001 * u) / (0.0075 * u), nz = (z - f.seg[3][2]) / (f.r * 0.72); if (x > f.r * 0.25 && ny * ny + nz * nz < 1) nail = 1; }); a[v * 2] = nail ? 1.95 : k; a[v * 2 + 1] = M.ao[v]; }
  M.aIn = a;
  return { mesh: M, bones: J, len: h };
}
const CURL = { relax: [0.20, 0.30, 0.20, 0.35, -0.10], open: [0.02, 0.06, 0.04, 0.05, 0.30], grip: [0.95, 1.15, 0.75, 0.45, -0.55], point: [1.25, 1.45, 0.9, 0.7, -0.75] };
/** Parmakları büker: g: { relax, open, grip, point } ağırlıkları. s: 1 sol, −1 sağ (yalnız kapanma yönü). */
export function curlHand(hand, g, spread = 0) {
  const J = hand.bones; let c = [0, 0, 0, 0, 0]; for (const n in CURL) c = c.map((v, i) => v + CURL[n][i] * g[n]);
  J[0].q = [0, 0, 0, 1]; J[0].p = [0, 0, 0];
  for (let f = 0; f < 4; f++) {
    const pt = f === 0 ? g.point : 0, k = (1 - pt) * (1 + 0.10 * f * (g.relax + 0.4 * g.grip)), sp = (1.5 - f) * -(0.055 * g.open + 0.03 * g.relax + spread); let q = qx(-sp), pr = J[0];
    for (let b = 0; b < 3; b++) { const j = J[1 + f * 3 + b]; q = qmul(q, qz(-(c[b] * k + 0.03))); j.p = place(pr, j.r); j.q = q; pr = j; }
  }
  let q = qmul(qx(0.10 - 0.35 * c[4]), qmul(qy(0.75 * Math.max(0, -c[4])), qz(-0.10 - 0.5 * Math.max(0, -c[4]))));
  for (let b = 0; b < 3; b++) { const j = J[13 + b], pr = b ? J[12 + b] : J[0]; j.p = place(pr, j.r); if (b) q = qmul(q, qmul(qx(-0.28 * c[3]), qz(-0.55 * c[3]))); j.q = q; }
}

// ───────────────────────── Ayakkabılar ─────────────────────────
export const SHOES = ['sneakers', 'boots', 'shoes', 'slippers'];
export function sculptShoe(D, style = 'sneakers') {
  const H = D.H, L = D.foot, w = D.footW, z0 = -0.30 * L, z1 = 0.70 * L, sole = (style === 'boots' ? 0.017 : 0.014) * H, shaft = style === 'boots' ? 0.135 * H : style === 'slippers' ? 0 : 0.064 * H, an = [0, D.ankY, D.an[2]];
  const f = (x, y, z) => {
    const u = clamp((z - z0) / (z1 - z0)), ww = w * (0.80 + 0.34 * ss(0.25, 0.72, u) - 0.10 * ss(0.8, 1, u)), cx = 0.10 * w * ss(0.4, 1, u);
    let d = rbox(x + cx * 0.4, y - 0.022 * H, z - (z0 + z1) / 2, ww, 0.022 * H, (z1 - z0) / 2, Math.min(ww, 0.9 * w) * 0.9); d = smax(d, -y, 0.004 * H);
    d = smin(d, ell(x, y - 0.024 * H, z - lerp(z0, z1, 0.75), w * 0.92, 0.022 * H, 0.30 * L), 0.016 * H);
    d = smin(d, cone(x, y, z, [0, 0.056 * H, 0.008 * H], [0, 0.034 * H, 0.52 * L], D.lR[3] * 1.05 + 0.005 * H, w * 0.62), 0.020 * H);
    if (shaft) d = smin(d, smax(cone(x, y, z, [0, 0.03 * H, an[2]], [0, shaft + 0.02 * H, an[2]], D.lR[3] + 0.011 * H, D.lR[3] + (style === 'boots' ? 0.017 : 0.010) * H), y - shaft, 0.006 * H), 0.016 * H);
    const so = smax(rbox(x + cx * 0.4, y - sole * 0.5, z - (z0 + z1) / 2, ww * 1.05, sole * 0.55, (z1 - z0) / 2 * 1.02, sole * 0.5), Math.hypot(Math.max(0, Math.abs(x + cx * 0.4) - ww * 0.35) / (ww * 0.7), Math.max(0, Math.abs(z - (z0 + z1) / 2) - (z1 - z0) * 0.30) / ((z1 - z0) * 0.21)) * w - w, 0.004 * H);
    return smax(smin(d, so, 0.0015 * H), -y, 0.002 * H);
  };
  const M = surfaceNets(f, [-0.06 * H, -0.01 * H, z0 - 0.02 * H, 0.06 * H, Math.max(shaft, 0.07 * H) + 0.02 * H, z1 + 0.02 * H], 0.0040 * H, { ao: 0.014 * H });
  for (let v = 0; v < M.pos.length; v += 3) M.pos[v] += D.hipX;
  bindMesh(M, (x, y, z) => { const t = ss(0.045 * H, 0.080 * H, z), s = ss(D.ankY - 0.004 * H, D.ankY + 0.05 * H, y); return [[B.aL, (1 - t) * (1 - s)], [B.oL, t], [B.sL, (1 - t) * s]]; });
  clothData(M, D, (x, y, z) => [Math.atan2(x - D.hipX, z) * 0.04 * H, y + z, 0.10 + 0.5 * Math.exp(-(((z - 0.055 * H) / (0.02 * H)) ** 2)), y < sole * 1.06 ? 1 : 0]);
  return M;
}
/** Sol ayakkabı/el ağırlıklarını sağ kemiklere taşır. */
export const toRight = (M) => { const R = mirrorMesh(M); R.idx = M.idx.map((b) => (b >= 3 && b <= 6 ? b + 4 : b >= 11 && b <= 14 ? b + 4 : b)); return R; };

// ───────────────────────── Etek (elbise, etek, palto eteği) ─────────────────────────
// Halka ağı: üst sıra bele bağlıdır; alt sıralar yerçekimiyle sarkar, bacaklar içeriden iter, gecikmeyle savrulur. Kapalı biçimli.
export function createSkirt(D, { y0, y1, flare, pleats = 0, top, thick = 0.004 }) {
  const H = D.H, NA = 84, NR = 22, n = NA * NR * 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rest = new Float32Array(n * 3), aC = new Float32Array(n * 4), ao = new Float32Array(n), I = [], R0 = new Float32Array(NA), rr = new Float32Array(NA * NR), tmp = new Float32Array(NA * NR);
  const ys = (j) => lerp(y0, y1, j / (NR - 2)) * H;
  for (let i = 0; i < NA; i++) { const a = (i / NA) * 2 * Math.PI, sx = Math.sin(a), cz = Math.cos(a); let r = 0.3 * H; for (let q = 0; q < 40; q++) { const d = top(sx * r, y0 * H, cz * r); r -= d; if (Math.abs(d) < 1e-5) break; } R0[i] = r + 0.002 * H; }
  const len = (y0 - y1) * H, prof = (i, t) => { const a = (i / NA) * 2 * Math.PI; return R0[i] + (flare * H) * (0.25 * t + 0.75 * t * t) * (1 - 0.18 * Math.abs(Math.cos(a))) + 0.028 * H * ss(0, 0.35, t) + ss(0.12, 1, t) * H * (pleats ? 0.008 * Math.sin(a * pleats) : 0.007 * Math.sin(a * 9 + 1.3 * Math.sin(a * 2)) + 0.004 * Math.sin(a * 17)); };
  for (let s = 0; s < 2; s++) for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
    const v = (s * NR + j) * NA + i, t = Math.min(1, j / (NR - 2)), a = (i / NA) * 2 * Math.PI, r = prof(i, t) - (s ? thick * H : 0);
    rest.set([Math.sin(a) * r, ys(Math.min(j, NR - 2)), Math.cos(a) * r], v * 3); aC.set([(a > Math.PI ? a - 2 * Math.PI : a) * 0.12 * H, ys(Math.min(j, NR - 2)), 0.25, 0], v * 4); ao[v] = s ? lerp(0.15, 0.6, t) : 0.92 + 0.08 * Math.sin(a * 9);
    if (j < NR - 1) { const k = (i + 1) % NA, p = (s * NR + j) * NA, A = p + i, Bq = p + k, C = A + NA, E = Bq + NA; if (s) I.push(A, Bq, C, Bq, E, C); else I.push(A, C, Bq, Bq, C, E); }
  }
  for (let i = 0; i < NA; i++) { const k = (i + 1) % NA, a = (NR - 1) * NA; I.push(a + i, a + NR * NA + i, a + k, a + k, a + NR * NA + i, a + NR * NA + k); }
  const index = new Uint32Array(I);
  function update(bones, p, w) {
    const P = bones[B.P], S = p.sec, c0 = place(P, [0, y0 * H, 0]), up = norm(mix3(qrot(P.q, [0, 1, 0]), [0, 1, 0], 0.35)), fwd = qrot(P.q, [0, 0, 1]), yw = Math.atan2(fwd[0], fwd[2]);
    const fx = S ? clamp(-S.f[1] * 0.9, -0.22, 0.22) : 0, fs = S ? clamp(-S.s[1] * 0.9, -0.2, 0.2) : 0, tw = S ? clamp(-S.yaw[1] * 0.35, -0.5, 0.5) : 0, fl = S ? clamp(Math.abs(S.yaw[1]) * 0.09 - S.y[1] * 0.16, -0.02, 0.2) : 0, tm = p.time ?? 0;
    const caps = []; for (const s of [0, 4]) { const T = bones[B.tL + s], K = bones[B.sL + s], A = bones[B.aL + s]; caps.push([T.p, K.p, D.lR[0] + 0.012 * H, D.lR[1] + 0.016 * H], [K.p, A.p, D.lR[1] + 0.016 * H, D.lR[3] + 0.022 * H]); }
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
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const jj = Math.min(j, NR - 2), v = j * NA + i, a = ((jj) * NA + ((i + 1) % NA)) * 3, b = (jj * NA + ((i + NA - 1) % NA)) * 3, c = (Math.max(0, jj - 1) * NA + i) * 3, d = (Math.min(NR - 2, jj + 1) * NA + i) * 3, ux = pos[a] - pos[b], uy = pos[a + 1] - pos[b + 1], uz = pos[a + 2] - pos[b + 2], vx = pos[c] - pos[d], vy = pos[c + 1] - pos[d + 1], vz = pos[c + 2] - pos[d + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = -Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; nor[v * 3] = -x; nor[v * 3 + 1] = -y; nor[v * 3 + 2] = -z; const o = (NR * NA + v) * 3; nor[o] = x; nor[o + 1] = y; nor[o + 2] = z; }
  }
  return { pos, nor, rest, aC, ao, index, update, R0 };
}

/** Ağ verisinden three.js geometrisi: konum ve normal her karede yazılır. */
export function toGeometry(M, extra = {}) {
  const g = new THREE.BufferGeometry(), dyn = (a) => new THREE.BufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(new Float32Array(M.pos))); g.setAttribute('normal', dyn(new Float32Array(M.nor))); g.setIndex(new THREE.BufferAttribute(M.index, 1));
  g.setAttribute('aRest', new THREE.BufferAttribute(M.rest ?? M.pos, 3));
  if (M.aC) { g.setAttribute('aC', new THREE.BufferAttribute(M.aC, 4)); g.setAttribute('aAO', new THREE.BufferAttribute(M.ao, 1)); }
  if (!M.aC) { const n = M.ao.length, a = M.aIn ?? new Float32Array(n * 2); if (!M.aIn) for (let i = 0; i < n; i++) a[i * 2 + 1] = M.ao[i]; g.setAttribute('aIn', new THREE.BufferAttribute(a, 2)); }
  for (const [k, [a, n]] of Object.entries(extra)) g.setAttribute(k, new THREE.BufferAttribute(a, n));
  return g;
}
export const reskin = (g, M, bones) => { skin(M, bones, g.attributes.position.array, g.attributes.normal.array); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; };
export { mir, mirQ, norm, qmul, qrot, qslerp, qinv, place, sub, add };
