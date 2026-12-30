// Hareketin kuralları: motionprobe.js'in kaydından (her karede eklemler ve kamera) bulgular. Saf: three.js yok, düz veri okur, düz veri döner; node'da
// sınanır. İletiler ve çözümler İngilizcedir (vithree lint yazar). Ölçüler ekrana göredir: kadraj yüksekliğinin payı — yakın çekimde küçük bir sıçrama
// göze batar, geniş çekimde batmaz.

import { viewChange, nearlySame, edgeCut } from './staging.js';

/** Eşikler. Ekran ölçüleri kadraj yüksekliğinin payı (1080'de 0,01 ≈ 11 piksel), süreler saniye, açılar derecedir. */
export const MOTION = {
  pop: 0.02, popRatio: 2.4,            // tek karede sıçrama: komşu karelerin hızından bu kadar fazla ve bu kadar katı
  popBody: 0.045,                       // ayrıca oyuncunun boyuna oranla (uzaktaki küçük kıpırtı sayılmaz)
  slide: 0.065, slideStep: 0.006,        // basan ayağın kayması: basış başına boya oranı ve ekranda kare başına
  camJerk: 0.007, camTurn: 0.45,        // kamera: hız değişimi (kare başına, uzaklığa oranla) ve dönüş hızı değişimi (derece)
  camEnd: 0.012,                        // çekim biterken süren kayma (kare başına, uzaklığa oranla)
  cut: 0.5,                             // en kısa çekim (sn)
  line: 14,                             // çizginin öte yanı: iki yanda da bundan uzak açılar (°)
  open: 0.3, openFor: 0.2, shut: 0.12, shutFor: 0.85, // dudak: susarken açık, konuşurken kapalı
  stare: 7,                             // kırpmadan ve bakış değişmeden (sn)
  dead: 3.5, deadMove: 0.00045,         // ölü an: saniye ve ekranda kare başına en büyük hareket
  stray: 0.7, strayFor: 0.7,            // kadraj kenarında yarım kalan, çekimin adlandırmadığı oyuncu: kesilme ölçüsü ve süre
  titled: 0.3, titledFor: 0.4,          // başlığın altında kalan baş: pay ve süre
  flash: 0.035, shimmer: 0.022,         // ardışık karelerde parlaklık sıçraması ve sabit yerlerde kaynaşan ince ayrıntı (0–1)
  adrift: 0.08,                         // el değiştirirken elsiz alınan yol (tutanın boyuna oranla)
  deep: 0.45, deepFor: 0.3,             // iç içe geçme: yarıçapın payı ve süre
};
const wrapDeg = (a) => ((a + 540) % 360) - 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), D2R = Math.PI / 180;
/** Ağzı kendiliğinden açan eylemler: konuşma sayılmaz. */
const MOUTHY = new Set(['laugh', 'yawn', 'eat', 'stretch', 'bark', 'meow', 'purr', 'growl', 'moo', 'oink', 'squeak', 'baa', 'chirp', 'surprise', 'cheer', 'sound']);

/** Eşyanın elde olması gereken eylemler. */
const HANDS = new Set(['give', 'take', 'pick', 'put']);

/** Bir noktanın bir karedeki ekran yeri: [x, y] (kadraj yüksekliği = 1, orta 0) ve uzaklık başına ölçek k (dünya birimi → kadraj payı). Arkadaysa null. */
export function project(M, f, x, y, z) {
  const o = f * 8, c = M.cam, fx = c[o + 3], fy = c[o + 4], fz = c[o + 5], dx = x - c[o], dy = y - c[o + 1], dz = z - c[o + 2], d = dx * fx + dy * fy + dz * fz;
  if (d < 0.05) return null;
  const hl = Math.hypot(fx, fz) || 1e-6, rx = -fz / hl, rz = fx / hl, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy, k = 1 / (2 * d * Math.tan((c[o + 6] * D2R) / 2));
  return { x: (dx * rx + dz * rz) * k, y: (dx * ux + dy * uy + dz * uz) * k, k, d };
}
const inside = (M, q, m = 0.06) => !!q && Math.abs(q.y) < 0.5 + m && Math.abs(q.x) < M.aspect / 2 + m;
const P3 = (A, f, i) => { const o = (f * A.names.length + i) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Ardışık doğru kareler: [[başlangıç, bitiş], …]. gap: bu kadar karelik boşluk koparmaz. */
export function runs(n, test, from = 0, gap = 0) {
  const out = []; let a = -1, last = -1;
  for (let f = from; f < n; f++) if (test(f)) { if (a < 0) a = f; last = f; } else if (a >= 0 && f - last > gap) { out.push([a, last]); a = -1; }
  if (a >= 0) out.push([a, last]);
  return out;
}

/** Tam ekran kart her şeyi örtüyor mu? T.cards: [[ilk, son saniye]] (sonuna çözülme payı eklidir). */
const under = (M, T, f) => (T.cards ?? []).some(([a, b]) => f / M.fps > a + 0.3 && f / M.fps < b - 0.35);
/** Tek karelik sıçramalar: eklem, kök ya da eşya. Döner: [{ who, joint, frame, size (ekran payı), units }] — kare ve oyuncu başına en büyüğü. */
export function findPops(M, T = {}) {
  const out = [];
  for (const [n, A] of Object.entries(M.actors)) for (const S of M.shots) {
    let run = null;
    for (let f = S.f0 + 1; f <= S.f1; f++) {
      if (!A.vis[f] || !A.vis[f - 1] || under(M, T, f)) continue;
      let best = null;
      for (let i = 0; i < A.names.length; i++) {
        const a = P3(A, f - 1, i), b = P3(A, f, i), v = dist(a, b);
        if (v < A.h * MOTION.popBody) continue;
        const near = Math.max(f - 1 > S.f0 && A.vis[f - 2] ? dist(P3(A, f - 2, i), a) : 0, f < S.f1 && A.vis[f + 1] ? dist(b, P3(A, f + 1, i)) : f === S.f1 ? v : 0);
        if (v < near * MOTION.popRatio) continue;
        const q = project(M, f, ...b); if (!inside(M, q)) continue;
        const size = (v - near) * q.k;
        if (size > MOTION.pop && (!best || size > best.size)) best = { who: n, joint: A.names[i], frame: f, size, units: v };
      }
      if (best) { if (run && f - run.frame <= 3) { if (best.size > run.size) Object.assign(run, best); } else out.push((run = best)); }
    }
  }
  return out;
}

/**
 * Basan ayağın kayması. Ayak yerdeyken (tabanın en alçak noktası zeminde) o noktanın dünyadaki yolu ölçülür. Döner: [{ who, gait, frame, slide: basış başına
 * boya oranla ortalama kayma, worst: kare başına en büyük ekran payı, steps }] — yürüyüş başına bir kayıt.
 */
export function footSlides(M) {
  const out = [];
  for (const [n, A] of Object.entries(M.actors)) {
    const feet = Object.entries(A.feet), mid = Math.max(0, A.names.findIndex((k) => k === 'body' || k === 'hips')); if (!feet.length) continue;
    for (const [a, b] of runs(M.frames, (f) => A.walk[f] > 0.02 && A.vis[f])) {
      let sum = 0, steps = 0, worst = 0, at = a, total = 0, frames = 0;
      for (const [, pts] of feet) {
        let len = 0, on = false, max = 0, was = -1;
        for (let f = a + 1; f <= b; f++) {
          const low = (g) => { let y = Infinity, i = pts[0]; for (const p of pts) { const h = P3(A, g, p)[1]; if (h < y - 1e-4) { y = h; i = p; } } return [y - A.ground[g], i]; };
          const [y0, i0] = low(f - 1), [y1, i1] = low(f), down = y0 < A.h * 0.02 && y1 < A.h * 0.02;
          if (down) {
            // Topuktan parmağa geçerken değen nokta değişir: iki noktadan az kayanı sayılır.
            // Gövdeden hızlı giden ayak havadadır, yalnız alçaktan geçiyordur (ayak sürüme): kayma sayılmaz.
            const m = Math.min(...[...new Set([i0, i1])].map((i) => { const p = P3(A, f - 1, i), q = P3(A, f, i); return Math.hypot(q[0] - p[0], q[2] - p[2]); }));
            const B = P3(A, f, mid), C = P3(A, f - 1, mid); if (m > Math.hypot(B[0] - C[0], B[2] - C[2]) * 1.1 + 1e-3) { if (on) { sum += len; steps++; len = 0; on = false; } continue; }
            len += m; total += m; frames++; const q = project(M, f, ...P3(A, f, i1)); if (inside(M, q) && m * q.k > max) { max = m * q.k; was = f; } on = true;
          } else if (on) { sum += len; steps++; len = 0; on = false; }
        }
        if (on) { sum += len; steps++; }
        if (max > worst) { worst = max; at = was; }
      }
      if (steps) out.push({ who: n, gait: A.gait[Math.round((a + b) / 2)] ?? A.gait[a], frame: at, from: a, to: b, slide: sum / steps / A.h, worst, steps, perFrame: total / Math.max(1, frames) });
    }
  }
  return out;
}

/** Kamera: çekim içindeki sıçramalar, çekim biterken süren hareket, kısa çekimler, sıçramalı kesmeler ve çizginin geçilmesi. */
export function cameraFaults(M, T = {}) {
  const out = [], c = M.cam, pos = (f) => [c[f * 8], c[f * 8 + 1], c[f * 8 + 2]], dir = (f) => [c[f * 8 + 3], c[f * 8 + 4], c[f * 8 + 5]];
  const angle = (a, b) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) / D2R;
  const centre = (S, f) => { const on = (S.on ?? []).filter((n) => M.actors[n]?.vis[f]); if (!on.length) return null; const p = [0, 0, 0]; for (const n of on) { const q = P3(M.actors[n], f, 0); for (let i = 0; i < 3; i++) p[i] += q[i] / on.length; } return p; };
  const talked = (a, b, t0, t1) => (T.lines ?? []).some((l) => l.who === a && l.start < t1 && l.end > t0) && (T.lines ?? []).some((l) => l.who === b && l.start < t1 && l.end > t0);
  M.shots.forEach((S, k) => {
    const len = (S.f1 - S.f0 + 1) / M.fps, m = Math.round((S.f0 + S.f1) / 2), mid = centre(S, m), far = mid ? Math.max(0.5, dist(pos(m), mid)) : 5;
    const next = M.shots[k + 1]; // süzülerek bağlanan çekimin (glide) başında kesme yoktur
    if (len < MOTION.cut && S.f1 < M.frames - 1 && !S.glide && !next?.glide) out.push({ kind: 'short', frame: S.f0, len });
    let worst = null;
    for (let f = S.f0 + 2; f < S.f1; f++) {
      if (c[f * 8 + 7] || c[(f - 1) * 8 + 7] || c[(f + 1) * 8 + 7]) continue; // istenmiş sarsıntı
      const p = [pos(f - 1), pos(f), pos(f + 1)], a = Math.hypot(...[0, 1, 2].map((i) => p[2][i] - 2 * p[1][i] + p[0][i])) / far;
      const d = [dir(f - 1), dir(f), dir(f + 1)], w = Math.hypot(...[0, 1, 2].map((i) => d[2][i] - 2 * d[1][i] + d[0][i])) / D2R, z = Math.abs(c[(f + 1) * 8 + 6] - 2 * c[f * 8 + 6] + c[(f - 1) * 8 + 6]);
      const e = Math.max(a / MOTION.camJerk, w / MOTION.camTurn, z / 0.5);
      if (e > 1 && (!worst || e > worst.size)) worst = { kind: 'jerk', frame: f, size: e, move: a, turn: w };
    }
    if (worst) out.push(worst);
    // Çekim biterken hâlâ hızla giden kamera (itiş gibi yavaş kaymalar sayılmaz).
    if (S.f1 - S.f0 > 8 && S.f1 < M.frames - 2 && !next?.glide && next?.via !== 'whip' && !S.orbit) { const v = dist(pos(S.f1), pos(S.f1 - 2)) / 2 / far, w = angle(dir(S.f1), dir(S.f1 - 2)) / 2, walking = (S.on ?? []).some((n) => M.actors[n]?.walk?.[S.f1] > 0.5 || M.actors[n]?.walk?.[S.f1 - 12] > 0.5); if ((v > MOTION.camEnd || w > 0.5) && !walking) out.push({ kind: 'cut-moving', frame: S.f1, move: v, turn: w }); }
    const B = M.shots[k + 1];
    if (!B || B.scene !== S.scene || B.via) return;
    if (under(M, T, B.f0)) return; // kesme kartın arkasındadır
    const f = S.f1, g = B.f0, shared = (S.on ?? []).filter((n) => (B.on ?? []).includes(n)), same = shared.length && shared.length === (S.on ?? []).length && shared.length === (B.on ?? []).length;
    if (same) {
      const p = centre(S, f), q = centre(B, g);
      if (p && q) {
        const v = viewChange({ eye: pos(f), dir: dir(f), fov: c[f * 8 + 6], at: p }, { eye: pos(g), dir: dir(g), fov: c[g * 8 + 6], at: q });
        if (nearlySame(v) && !(v.angle < 0.8 && v.size < 1.015 && v.move < 0.015)) out.push({ kind: 'jump-cut', frame: g, angle: v.angle, size: v.size, on: shared });
      }
    }
    // 180° kuralı: art arda iki çekimde konuşan iki kişinin çizgisinin öteki yanına geçilmiş mi?
    const t0 = S.f0 / M.fps, t1 = (B.f1 + 1) / M.fps, cast = Object.keys(M.actors).filter((n) => !M.actors[n].prop && M.actors[n].vis[f] && M.actors[n].vis[g]);
    for (let i = 0; i < cast.length; i++) for (let j = i + 1; j < cast.length; j++) {
      const a = cast[i], b = cast[j];
      if (!talked(a, b, t0 - 2, t1 + 2) || ![a, b].some((n) => (S.on ?? []).includes(n)) || ![a, b].some((n) => (B.on ?? []).includes(n)) || (S.on ?? []).length > 2 || (B.on ?? []).length > 2) continue;
      const sideOf = (h) => { const p = P3(M.actors[a], h, 0), q = P3(M.actors[b], h, 0), e = pos(h), mx = (p[0] + q[0]) / 2, mz = (p[2] + q[2]) / 2; return wrapDeg((Math.atan2(e[0] - mx, e[2] - mz) - Math.atan2(q[0] - p[0], q[2] - p[2])) / D2R); };
      const s = sideOf(f), u = sideOf(g), clear = (v) => Math.min(Math.abs(v), 180 - Math.abs(v)) > MOTION.line;
      if (clear(s) && clear(u) && Math.sign(s) !== Math.sign(u)) out.push({ kind: 'line', frame: g, a, b });
    }
  });
  return out;
}

/** Ağız: replik yokken açık, replik sürerken kapalı. T.lines: [{ who, text, start, end, recorded }]. */
export function lipFaults(M, T) {
  const out = [];
  for (const [n, A] of Object.entries(M.actors)) {
    if (A.prop || A.kind === 'model' || A.kind === 'cutout') continue;
    const L = (T.lines ?? []).filter((l) => l.who === n), talking = (t, pad) => L.some((l) => t > l.start - pad && t < l.end + pad);
    const jaws = A.names.includes('left front paw'); // hayvan mutluyken solur, ağzında eşya taşır: açık ağzı kusur değildir
    if (!jaws) for (const [a, b] of runs(M.frames, (f) => A.vis[f] && A.mouth[f] > MOTION.open && !MOUTHY.has(A.act[f]) && !talking(f / M.fps, 0.12))) if ((b - a + 1) / M.fps > MOTION.openFor) out.push({ kind: 'open', who: n, frame: a, len: (b - a + 1) / M.fps });
    for (const l of L) {
      const f0 = Math.ceil((l.start + 0.1) * M.fps), f1 = Math.min(M.frames - 1, Math.floor((l.end - 0.1) * M.fps));
      if (l.recorded || f1 - f0 < 4) continue; // kayıtta oyuncunun esi olabilir
      for (const [a, b] of runs(f1 + 1, (f) => A.mouth[f] < MOTION.shut, f0)) if ((b - a + 1) / M.fps > MOTION.shutFor) { out.push({ kind: 'shut', who: n, frame: a, len: (b - a + 1) / M.fps, text: l.text }); break; }
    }
  }
  return out;
}

/** Donuk bakış: çekimde yüzü görünen oyuncu uzun süre ne kırpar ne bakışını değiştirir. */
export function stares(M) {
  const out = [];
  for (const [n, A] of Object.entries(M.actors)) {
    if (A.prop || A.kind === 'model' || A.kind === 'cutout') continue;
    let last = 0; const close = (f) => { if ((f - last) / M.fps > MOTION.stare) out.push({ who: n, frame: last, len: (f - last) / M.fps }); last = f; };
    for (let f = 1; f < M.frames; f++) if (!A.vis[f] || A.act[f] === 'sleep' || A.blink[f] > 0.5 || Math.hypot(A.gaze[f * 2] - A.gaze[Math.max(0, f - 6) * 2], A.gaze[f * 2 + 1] - A.gaze[Math.max(0, f - 6) * 2 + 1]) > 0.05) close(f);
    close(M.frames - 1);
  }
  return out;
}

/** Ölü an: ekranda hiçbir eklem ve kamera kıpırdamıyor. Konuşma, kart ve başlık sürerken sayılmaz. */
export function deadSpans(M, T = {}) {
  const busy = (t) => (T.lines ?? []).some((l) => t > l.start - 0.2 && t < l.end + 0.2) || (T.cards ?? []).some(([a, b]) => t >= a && t <= b);
  const moved = (f) => { let m = 0; for (const A of Object.values(M.actors)) if (A.vis[f] && A.vis[f - 1]) for (let i = 0; i < A.names.length; i++) { const p = project(M, f - 1, ...P3(A, f - 1, i)), q = project(M, f, ...P3(A, f, i)); if (inside(M, q, 0) && p) m = Math.max(m, Math.hypot(q.x - p.x, q.y - p.y)); } return m; };
  const cut = new Set(M.shots.map((s) => s.f0));
  return runs(M.frames, (f) => !cut.has(f) && !busy(f / M.fps) && moved(f) < MOTION.deadMove, 1).filter(([a, b]) => (b - a) / M.fps > MOTION.dead).map(([a, b]) => ({ frame: a, len: (b - a) / M.fps }));
}

/**
 * Uzuvların ve eşyaların bir gövdenin içinden geçmesi. Gövde, başla kalçanın arasındaki kürelerdir (yaklaşık; yalnız derin geçiş sayılır). Sarılma ve
 * elinde tuttuğu eşya sayılmaz. Döner: [{ who, what, into, frame, len }].
 */
export function penetrations(M) {
  const out = [], list = Object.entries(M.actors), idx = (A, k) => A.names.indexOf(k);
  const core = (A, f) => { const h = P3(A, f, 0), b = P3(A, f, Math.max(0, idx(A, 'body') >= 0 ? idx(A, 'body') : idx(A, 'chest'))), quad = idx(A, 'left front paw') >= 0, person = A.kind === 'person', r = person ? A.h * 0.075 : quad ? A.h * 0.17 : A.h * 0.15; return [[...h, person ? A.h * 0.07 : quad ? Math.min(A.h * 0.24, A.head ?? Infinity) /* baş küresi başın kendi eninden büyük olamaz: yetişkin oranlı hayvanda boya oranlı küre ağızdaki eşyayı ve okşayan eli de içine alıyordu */ : A.h * 0.22], [...b, r]]; };
  const tips = (A) => ['left hand', 'right hand', 'left front paw', 'right front paw'].map((k) => idx(A, k)).filter((i) => i >= 0);
  const deep = (p, B, f, k = MOTION.deep) => core(B, f).some((c) => dist(p, c) < c[3] * (1 - k));
  const note = (who, what, into, test) => { for (const [a, b] of runs(M.frames, test, 0, 1)) if ((b - a + 1) / M.fps >= MOTION.deepFor) { out.push({ who, what, into, frame: Math.round((a + b) / 2), len: (b - a + 1) / M.fps }); } };
  for (const [n, A] of list) {
    if (A.kind === 'cutout' || A.kind === 'model') continue;
    for (const [m, B] of list) {
      if (B.prop || B.kind === 'cutout' || B.kind === 'model') continue;
      if (A.prop) { note(n, null, m, (f) => A.vis[f] && B.vis[f] && deep(P3(A, f, 0), B, f, 0.35)); continue; }
      if (n === m) continue;
      for (const i of tips(A)) note(n, A.names[i], m, (f) => A.vis[f] && B.vis[f] && A.act[f] !== 'hug' && B.act[f] !== 'hug' && deep(P3(A, f, i), B, f));
    }
  }
  return out;
}

/**
 * Elden ele geçerken havada yol alan eşya: verme, alma, koyma sırasında eşya hareket ediyor ama hiçbir el ya da ağız onunla birlikte gitmiyor. Atılan ve
 * düşen eşya sayılmaz. Döner: [{ who, by, frame, len, far: elsiz alınan yol, tutanın boyuna oranla }].
 */
export function adrift(M) {
  const out = [], tips = Object.values(M.actors).filter((A) => !A.prop && A.names.includes('head')).map((A) => [A, ['head', 'left hand', 'right hand'].map((k) => A.names.indexOf(k)).filter((i) => i >= 0)]);
  for (const [n, A] of Object.entries(M.actors)) {
    if (!A.prop || !A.held) continue;
    const alone = (f) => { // bu karede elsiz alınan yol (boya oranla)
      const h = A.held[f], B = h && M.actors[h]; if (!B?.act || !f || A.held[f - 1] == null || !A.vis[f] || !A.vis[f - 1] || !HANDS.has(B.act[f])) return 0;
      const p = P3(A, f - 1, 0), q = P3(A, f, 0), v = dist(p, q); if (v < B.h * 0.006 || (B.kind !== 'person' && (B.act[f] === 'pick' || B.act[f] === 'put'))) return 0; let d = v, near = 9; // çizgi karakter yerdeki eşyayı küçük bir hoplayışla alır ve bırakır
      for (const [C, I] of tips) if (C.vis[f]) for (const i of I) { const a = P3(C, f - 1, i), b = P3(C, f, i); near = Math.min(near, dist(q, b)); if (dist(q, b) < C.h * 0.45) d = Math.min(d, Math.hypot(q[0] - p[0] - b[0] + a[0], q[1] - p[1] - b[1] + a[1], q[2] - p[2] - b[2] + a[2])); }
      return d > v * 0.55 && near > B.h * (B.names.includes('left hand') ? (B.kind === 'person' ? 0.1 : 0.3) : 0.65) + A.h * 0.25 ? d / B.h : 0; // avucun içinde dönmek sayılmaz; çizgi karakter eşyayı kollarının önünde, hayvan burnunun ucunda tutar
    };
    for (const [a, b] of runs(M.frames, (f) => alone(f) > 0, 1, 1)) { let far = 0; for (let f = a; f <= b; f++) far += alone(f); if (far > MOTION.adrift) out.push({ who: n, by: A.held[a], frame: Math.round((a + b) / 2), len: (b - a + 1) / M.fps, far }); }
  }
  return out;
}

/** Çekimin adlandırmadığı ama kenarında yarım kalan oyuncular ve üst kenarın kestiği başlar. Döner: [{ who, frame, len, shot }]. */
export function strays(M) {
  const out = [];
  for (const S of M.shots) for (const [n, A] of Object.entries(M.actors)) {
    if (A.prop || S.type === 'wide' || S.type === 'track' || (S.on ?? []).includes(n)) continue;
    if (S.on?.length && S.on.every((m) => (M.actors[m]?.h ?? 9) < A.h * 0.6)) continue; // yerdeki bir hayvanın çekiminde ayakta duranın yalnız bacakları görünür: olağan
    const i = Math.max(0, A.names.findIndex((k) => k === 'body' || k === 'hips'));
    const cut = (f) => { if (!A.vis[f] || A.walk[f] > 0.3) return 0; const [x, , z] = P3(A, f, i), a = project(M, f, x, A.ground[f], z), b = project(M, f, x, A.ground[f] + A.h, z); return a && b ? edgeCut((a.x * 2) / M.aspect, a.y * 2, b.y * 2, (A.r * 2 * b.k) / M.aspect) : 0; };
    for (const [a, b] of runs(S.f1 + 1, (f) => cut(f) >= MOTION.stray, S.f0, 2)) if ((b - a + 1) / M.fps >= MOTION.strayFor) { out.push({ who: n, frame: Math.round((a + b) / 2), len: (b - a + 1) / M.fps, shot: S }); break; }
  }
  return out;
}
/** Başlığın üstüne bindiği başlar. T.titles: [{ t0, t1, text, band: [x0, y0, x1, y1] }] (−1…1). Döner: [{ who, text, frame, len }]. */
export function titledHeads(M, T = {}) {
  const out = [];
  for (const L of T.titles ?? []) for (const [n, A] of Object.entries(M.actors)) {
    const i = A.names.indexOf('head'); if (A.prop || i < 0 || !L.band) continue;
    const r = A.h * (A.kind === 'person' ? 0.062 : A.names.includes('left front paw') ? 0.12 : 0.16), up = A.kind === 'person' ? 0 : r * 0.6;
    const under = (f) => { if (!A.vis[f]) return false; const [x, y, z] = P3(A, f, i), q = project(M, f, x, y + up, z); if (!q) return false; const X = (q.x * 2) / M.aspect, Y = q.y * 2, rx = (r * q.k * 2) / M.aspect, ry = r * q.k * 2; return (Math.max(0, Math.min(X + rx, L.band[2]) - Math.max(X - rx, L.band[0])) * Math.max(0, Math.min(Y + ry, L.band[3]) - Math.max(Y - ry, L.band[1]))) / (4 * rx * ry) > MOTION.titled; };
    const from = Math.max(0, Math.round((L.t0 + 0.4) * M.fps)), to = Math.min(M.frames, Math.round((L.t1 - 0.3) * M.fps));
    const R = runs(to, under, from).filter(([a, b]) => (b - a + 1) / M.fps >= MOTION.titledFor)[0];
    if (R) out.push({ who: n, text: L.text, frame: Math.round((R[0] + R[1]) / 2), len: (R[1] - R[0] + 1) / M.fps });
  }
  return out;
}

/**
 * Ardışık üç karenin (parlaklık, 0–1, aynı boyda) titremesi. flash: bütün karenin parlaklığının sıçraması; shimmer: çevresi durduğu hâlde kaynaşan ince
 * ayrıntı (yaprak, tüy, saç): bloğun ortalaması değişmezken piksellerin gidip gelmesi. İkisi de ikinci farktır: düzgün hareket ve kararma sayılmaz. Saf.
 */
export function flickerOf(a, b, c, w, h, cell = 8) {
  let ma = 0, mb = 0, mc = 0, sum = 0, cells = 0;
  for (let y = 0; y + cell <= h; y += cell) for (let x = 0; x + cell <= w; x += cell) {
    let A = 0, B = 0, C = 0, e = 0;
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) { const k = (y + j) * w + x + i, p = a[k], q = b[k], r = c[k]; A += p; B += q; C += r; const back = (q - p) * (r - q); if (back < 0) e += Math.min(Math.abs(q - p), Math.abs(r - q)); }
    ma += A; mb += B; mc += C; const n = cell * cell; if (Math.abs(B - A) / n < 0.02 && Math.abs(C - B) / n < 0.02) sum += e / n; cells++;
  }
  const n = Math.max(1, cells * cell * cell); return { flash: Math.abs(mb * 2 - ma - mc) / 2 / n, shimmer: sum / Math.max(1, cells) };
}

const sec = (t) => `${t.toFixed(1)} s`, px = (x) => `${Math.round(x * 1080)} px`;
/**
 * Bütün hareket kuralları. M: sampleMotion'ın kaydı, T: çizelge (lint.js → timelineOf). Döner: [{ level, code, frame, message, fix, strip: [ilk, son kare] }].
 * Aynı kusur (aynı kişi, aynı kod) bir kez, en kötü anıyla bildirilir.
 */
export function judgeMotion(M, T = {}) {
  const out = [], add = (code, frame, message, fix, more = {}) => out.push({ level: 'warning', code, frame, message, fix, ...more }), times = (n) => (n > 1 ? ` (${n} times)` : '');
  const group = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.values()]; };
  for (const L of group(findPops(M, T), (p) => p.who)) {
    const p = L.reduce((a, b) => (b.size > a.size ? b : a)), A = M.actors[p.who], root = p.joint === 'body' || p.joint === 'grip';
    add('pop', p.frame, `${p.who}${A.prop || root ? '' : `'s ${p.joint}`} jumps ${px(p.size)} in one frame${times(L.length)}`, A.prop ? `give the hand-over its own step, or a longer "for" on it` : `put the two actions in separate steps with a "gap", or make the step longer`, { also: L.length > 1 ? L.filter((x) => x !== p).map((x) => sec(x.frame / M.fps)) : undefined });
  }
  for (const L of group(footSlides(M).filter((s) => s.slide > MOTION.slide && s.worst > MOTION.slideStep), (s) => `${s.who}|${s.gait}`)) {
    const s = L.reduce((a, b) => (b.slide > a.slide ? b : a));
    add('foot-slide', s.frame, `${s.who}'s feet slide over the ground in the ${s.gait}: ${Math.round(s.slide * 100)}% of the body height per step`, 'give the walk a longer "for", or a nearer "to"');
  }
  const cam = cameraFaults(M, T);
  for (const c of cam) {
    if (c.kind === 'short') add('camera-jerk', c.frame, `this shot lasts only ${sec(c.len)}`, 'remove the "shot" of this step, or make the step longer with "for"');
    else if (c.kind === 'jerk') add('camera-jerk', c.frame, `the camera jerks inside the shot (${c.turn > c.move / MOTION.camJerk * MOTION.camTurn ? `its turn changes by ${c.turn.toFixed(1)}° in one frame` : `its speed changes by ${(c.move * 100).toFixed(1)}% of the distance in one frame`})`, 'start a new "shot" when the move begins, or use a "wide" shot for it');
    else if (c.kind === 'cut-moving') add('camera-jerk', c.frame, 'the shot is cut while the camera is still moving fast', 'let the walk end before the next "shot"');
    else if (c.kind === 'jump-cut') add('jump-cut', c.frame, `the cut keeps nearly the same view of ${c.on.join(', ')}: ${Math.round(c.angle)}° and ${Math.round((c.size - 1) * 100)}% in size`, 'remove this "shot", or change its type, "zoom" or "az" clearly (30° or more)');
    else add('line-cross', c.frame, `the camera crosses the line between ${c.a} and ${c.b}: they swap sides of the screen`, 'keep the camera on one side: change "az" (or "side" of the "over" shot), or cut to a "wide" shot in between');
  }
  for (const L of group(penetrations(M), (p) => `${p.who}|${p.into}`)) { const p = L.reduce((a, b) => (b.len > a.len ? b : a)); add('penetration', p.frame, `${p.what ? `${p.who}'s ${p.what}` : p.who} goes through ${p.into} for ${sec(p.len)}`, `give them more room: move ${p.into} or ${p.who} with "at" or "to"`); }
  for (const L of group(adrift(M), (p) => p.who)) { const p = L.reduce((x, y) => (y.far > x.far ? y : x)); add('prop-in-air', p.frame, `${p.who} crosses open air for ${sec(p.len)}: it moves to ${p.by} and no hand moves with it`, `use "give", "take", "pick" or "put" in a step of its own, and stand the two about 0.7 apart`); }
  for (const L of group(lipFaults(M, T), (p) => `${p.who}|${p.kind}`)) { const p = L[0]; add('lip-sync', p.frame, p.kind === 'open' ? `${p.who}'s mouth stays open for ${sec(p.len)} with nothing to say` : `${p.who}'s mouth is closed for ${sec(p.len)} while the line "${String(p.text).slice(0, 30)}" is spoken`, p.kind === 'open' ? 'change the mood, or give the character a line' : 'write the line with the letters that are spoken'); }
  for (const L of group(stares(M), (p) => p.who)) { const p = L[0]; add('stare', p.frame, `${p.who} neither blinks nor looks elsewhere for ${sec(p.len)}`, `add a "look", a "mood" or a "nod" for ${p.who}`); }
  for (const L of group(strays(M), (p) => p.who)) { const p = L[0]; add('bystander-cut', p.frame, `${p.who} is cut by the edge of the frame for ${sec(p.len)} in the ${p.shot.type} shot of ${(p.shot.on ?? []).join(', ')}`, `name ${p.who} in the shot too, turn the camera with "az", or move ${p.who} away with "at"`, { also: L.length > 1 ? L.slice(1).map((x) => sec(x.frame / M.fps)) : undefined }); }
  for (const p of titledHeads(M, T)) add('text-over-face', p.frame, `the title "${String(p.text).replace(/\n/g, ' ').slice(0, 34)}" covers the head of ${p.who} for ${sec(p.len)}`, 'put the title on a "wide" shot');
  for (const d of deadSpans(M, T)) add('dead-air', d.frame, `nothing moves for ${sec(d.len)} (${sec(d.frame / M.fps)} to ${sec(d.frame / M.fps + d.len)})`, 'cut it shorter, or add a camera push, an action or a new shot');
  return out.sort((a, b) => a.frame - b.frame);
}
