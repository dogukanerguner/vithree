// Dört ayaklının patileri: yük taşıyan pati yerinden kıpırdamaz. Poz (beast.js, character.js) her karede patinin bulunmak istediği yeri verir; oturma, yemeğe eğilme, yerinde dönme,
// yürüyüşten duruşa geçme gibi üst üste binen paylar o yeri yerde sürükler. Burada o iz bütün sahne boyunca bir kez okunur ve ayak basışlarına çevrilir: pati ya basılı ve sabittir,
// ya da havadadır. Yerde sürüklenen yol, çapraz çiftlerin sırayla attığı küçük adımlar olur; konan pati baştan duracağı yere konar. Hepsi saftır: three.js yok, durum yok.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (x) => { const u = clamp(x); return u * u * (3 - 2 * u); };
export const FOOT_FPS = 30; // izin örnekleme sıklığı (sn başına); filmin kare hızından bağımsızdır
const DOWN = 0.006, BUMP = 0.014, DRIFT = 0.022, NEAR = 0.11, LEAP = 0.20; // boya oranla: yerde sayılan yükseklik, adım sayılmayan kalkış, kayma sayılan yol, konarken ya da kalkarken yutulan yol, tek adımın en uzunu
/**
 * Pati izinden basış planı. T: { n: örnek sayısı, P: n × 4 × [x, y, z] (sol arka, sol ön, sağ arka, sağ ön; zemine göre), free: örnek başına 1 ise pati serbesttir (görünmüyor, yuvarlanıyor) },
 * h: hayvanın boyu, slow: ağırlığı (1 hafif; ağır hayvan adımını uzun sürede atar). Döner: pati başına sıralı parçalar; zamanlar örnek sayısıdır:
 *   { k: 'on', a, b, p } basılı, { k: 'step', a, b, p, q, up } yerden yere adım, { k: 'air', a, b, d, e } yolundaki adım (d, e: kalktığı ve konduğu yerin izden farkı).
 */
export function planFeet(T, h, slow = 1) {
  const { n } = T, free = brief(T.free), P = soften({ ...T, free }, h), X = (k, i) => [P[(k * 4 + i) * 3], P[(k * 4 + i) * 3 + 2]], Y = (k, i) => P[(k * 4 + i) * 3 + 1], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / h;
  const feet = [0, 1, 2, 3].map((i) => {
    const on = new Uint8Array(n); for (let k = 0; k < n; k++) on[k] = !free[k] && Y(k, i) < DOWN * h ? 1 : 0;
    for (let k = 1; k < n; k++) if (!on[k] && on[k - 1]) { let e = k, top = 0, off = false; while (e < n && !on[e]) { top = Math.max(top, Y(e, i)); off ||= !!free[e]; e++; } if (e < n && !off && top < BUMP * h) for (let j = k; j < e; j++) on[j] = 1; k = e; } // pati kalkmadı, yalnız kıpırdadı
    const runs = []; for (let k = 0; k < n; k++) if (on[k]) { let b = k; while (b + 1 < n && on[b + 1]) b++; runs.push({ a: k, b, moves: [] }); k = b; }
    for (const R of runs) { // yerdeyken alınan yollar: [başı, sonu]
      let p = X(R.a, i);
      for (let k = R.a + 1; k <= R.b; k++) if (far(X(k, i), p) > DRIFT) {
        let s = k; while (s > R.a && far(X(s, i), p) > 0.15 * DRIFT) s--;
        let e = k; for (; e < Math.min(R.b, s + 27); e++) { const q = X(e, i); let still = true; for (let j = e + 1; j <= Math.min(R.b, e + 6) && still; j++) still = far(X(j, i), q) < 0.4 * DRIFT; if (still) break; }
        R.moves.push({ i, s, e }); p = X(e, i); k = e;
      }
      R.p = X(R.a, i); R.air0 = R.a > 0 && !free[R.a - 1]; R.air1 = R.b < n - 1 && !free[R.b + 1];
      const m0 = R.moves[0]; if (m0 && R.air0 && m0.s - R.a < 3) { const len = far(X(m0.e, i), X(R.a, i)), brief = R.air1 && R.b - m0.e < 3; if (brief && R.b - R.a < 10) { R.p = X(Math.round((R.a + R.b) / 2), i); if (R.moves.length === 1) R.moves = []; } else if (len < NEAR && !brief) { R.p = X(m0.e, i); R.moves.shift(); } } // konduktan sonra sürüklenecek pati baştan oraya konar
      const m1 = R.moves.at(-1); if (m1 && R.air1 && R.b - m1.e < 3 && far(X(m1.e, i), X(m1.s, i)) < NEAR) R.moves.pop(); // kalkmadan önce sürüklenecek pati kalkana kadar yerinde kalır
    }
    return runs;
  });
  // Aynı anda sürüklenen patiler birlikte adımlar: çapraz çiftler sırayla (sol arka + sağ ön, sağ arka + sol ön); daha uzun yolu olan çift önce kalkar.
  const all = feet.flatMap((R, i) => R.flatMap((r) => r.moves.map((m) => Object.assign(m, { r, i, len: far(X(m.e, i), X(m.s, i)) })))).sort((a, b) => a.s - b.s), sets = [];
  for (const m of all) { const S = sets.at(-1); if (S && m.s < S.e - 2) { S.list.push(m); S.e = Math.max(S.e, m.e); } else sets.push({ s: m.s, e: m.e, list: [m] }); }
  const pair = (i) => (i === 0 || i === 3 ? 0 : 1), D0 = FOOT_FPS * 0.19 * Math.sqrt(slow);
  for (const S of sets) {
    const len = Math.max(...S.list.map((m) => m.len)), two = new Set(S.list.map((m) => pair(m.i))).size > 1, steps = Math.max(1, Math.min(Math.max(Math.ceil(len / LEAP - 0.2), Math.round((S.e - S.s) / (FOOT_FPS * 0.9))), Math.floor((S.e - S.s + 8) / (two ? 1.7 : 1.1) / 4.5) /* sıçrayıştan dönerek inen: süreye sığan kadar adım */));
    const D = Math.max(4.5, Math.min(D0 * (1 + 0.9 * Math.min(1, len / steps / LEAP)), (S.e - S.s + 8) / steps / (two ? 1.7 : 1.1))); // gövde çabuk dönüyorsa adımlar da çabuktur
    const sum = [0, 1].map((g) => S.list.reduce((a, m) => a + (pair(m.i) === g ? m.len : 0), 0)), first = sum[1] > sum[0] * 1.05 ? 1 : 0, need = steps * D * (two ? 1.7 : 1.1), more = Math.max(0, need - (S.e - S.s));
    const s = S.s - 0.35 * more, c = (S.e - S.s + more) / steps;
    for (const m of S.list) {
      m.steps = []; const lag = m.i % 2 ? 1 : 0; // ön pati, çaprazındaki arka patiden bir an sonra kalkar
      for (let j = 0; j < steps; j++) { const late = two && pair(m.i) !== first, a = s + j * c + (late ? Math.max(0, c - D) : two ? 0 : (c - D) / 2) + lag, last = j === steps - 1, q = X(last ? m.e : Math.round(clamp(a + D + (c - D) / 2, m.s, m.e)), m.i); let w = 0; while (a + D + w < m.e && far(X(Math.round(clamp(a + D + w, m.s, m.e)), m.i), q) > 0.08) w++; m.steps.push({ a: a + w, b: a + D + w, q }); } // w: gövdesi oraya yetişmeden basan pati bacağın ucundan sürüklenirdi
      const over = (m.len < DRIFT * 1.3 ? [] : m.steps); if (!over.length) m.steps = [m.steps.at(-1)];
    }
  }
  const fix = new Float32Array(n * 12); let any = false; for (let j = 0; j < fix.length; j++) { fix[j] = P[j] - T.P[j]; if (fix[j]) any = true; }
  const plan = feet.map((runs, i) => {
    const out = []; let end = null; // end: son basışın [anı, yeri]
    for (const R of runs) {
      let p = R.p, t = R.a, early = false; const d = (k, q) => { const x = X(k, i); return [q[0] - x[0], q[1] - x[1]]; };
      if (R.air0) out.push({ k: 'air', a: end ? end[0] : R.a - 6, b: R.a, d: end ? end[1] : [0, 0], e: d(R.a, p), early: !!end?.[2] });
      for (const m of R.moves) for (const q of m.steps) { if (early) break;
        const len = far(p, q.q); if (len < 0.004) continue;
        const a = Math.max(t, q.a), lim = R.b - (R.air1 ? 3 : 0), b = Math.min(lim, Math.max(q.b, a + 0.8 * (q.b - q.a))); if (b - a < 4) { if (!R.air1 && b > t) { out.push({ k: 'on', a: t, b: a, p }, { k: 'step', a, b: Math.max(a + 1, b), p, q: q.q, up: 0 }); t = Math.max(a + 1, b); p = q.q; } else if (R.air1 && len > 0.12) { early = true; t = Math.max(t, Math.min(a, R.b)); } continue; } // adıma yer yok: kalkana kadar yerinde kalır; yol uzunsa erken kalkar
        out.push({ k: 'on', a: t, b: a, p }, { k: 'step', a, b, p, q: q.q, up: h * clamp(0.022 + 0.16 * len, 0.026, 0.065) / Math.sqrt(slow) }); t = b; p = q.q;
      }
      const up = early ? t : R.b; out.push({ k: 'on', a: early ? Math.max(R.a, out.at(-1)?.b ?? R.a) : t, b: up, p }); end = R.air1 ? [up, d(Math.round(up), p), early] : null;
      if (R.air1 && !runs.some((r) => r.a > R.b)) out.push({ k: 'air', a: R.b, b: R.b + 6, d: end[1], e: [0, 0] });
    }
    // Yolu düzgün akmayan kısa salınış (yürüyüş bir adımın ortasından başlarken ya da biterken pati bir iki karede yerine atlar) baştan sona tek adım olur, gerekirse biraz erken kalkıp geç konar.
    for (let j = 1; j < out.length - 1; j++) { const A = out[j], U = out[j - 1], V = out[j + 1]; if (A.k !== 'air' || U.k !== 'on' || V.k !== 'on' || U.b !== A.a || V.a !== A.b) continue;
      const len = far(U.p, V.p), dur = A.b - A.a; if (len < 0.03 || len > 1.2) continue; let top = 0, hi = 0; for (let k = Math.ceil(A.a) + 1; k <= A.b; k++) { top = Math.max(top, far(X(k, i), X(k - 1, i))); hi = Math.max(hi, Y(k, i) / h); }
      const need = clamp(4.5 + 5 * len, 5, 8); if (!A.early && (hi > 0.06 /* gerçek salınış */ || (top * dur < 3 * len && (dur > 3 || len < 0.1)))) continue;
      const g = Math.max(0, need - dur) / 2, a = Math.max(U.a + 0.4 * (U.b - U.a), A.a - g), b = Math.min(V.b - 0.4 * (V.b - V.a), A.b + g); U.b = a; V.a = b; out[j] = { k: 'step', a, b, p: U.p, q: V.p, up: h * (A.early ? 0.055 : Math.max(0, clamp(0.022 + 0.16 * len, 0.026, 0.065) - hi)) };
    }
    return out;
  });
  plan.fix = any ? fix : null; plan.n = n; return plan;
}
/** Üç örnekten kısa serbestlik (yatıştan yürüyüşe geçerken tek kare) planı bölmez. */
function brief(free) { const F = Uint8Array.from(free), n = F.length; for (let k = 0; k < n; k++) if (F[k]) { let b = k; while (b + 1 < n && F[b + 1]) b++; if (b - k < 3) F.fill(0, k, b + 1); k = b; } return F; }
/**
 * İzin pürüzleri: üst üste binen paylar (dönüşün adımı ile yürüyüşün adımı, sıçrayıştan inerken başlayan yol) patiyi tek karede başka yere atabilir. Öyle bir karenin çevresinde iz zamanda
 * yumuşatılır (patinin yolu birkaç kareye yayılır); zemine batan pati zemine çıkar. Döner: düzeltilmiş iz (T.P'ye dokunmaz).
 */
function soften({ n, P: P0, free }, h) {
  const P = Float32Array.from(P0), at = (k, i) => (k * 4 + i) * 3, len = (k, i) => Math.hypot(P[at(k, i)] - P[at(k - 1, i)], P[at(k, i) + 1] - P[at(k - 1, i) + 1], P[at(k, i) + 2] - P[at(k - 1, i) + 2]);
  for (let k = 0; k < n; k++) if (!free[k]) for (let i = 0; i < 4; i++) if (P[at(k, i) + 1] < 0) P[at(k, i) + 1] = 0;
  for (let i = 0; i < 4; i++) for (let round = 0; round < 3; round++) {
    const hits = []; for (let k = 2; k < n - 1; k++) { const v = len(k, i); if (v > 0.012 * h && v < 0.6 * h /* ışınlanma (sahneye giren) yumuşatılmaz */ && v - 1.6 * Math.max(len(k - 1, i), len(k + 1, i)) > 0.008 * h) hits.push(k); }
    if (!hits.length) break;
    for (const k of hits) { const a = Math.max(1, k - 7), b = Math.min(n - 2, k + 6); let ok = true; for (let j = a - 1; j <= b + 1; j++) if (free[j]) ok = false; if (!ok) continue; let Q = P.slice(at(a - 1, 0), at(b + 2, 0)); for (let it = 0; it < 6; it++) { const q = Q.slice(); for (let j = 1; j <= b - a + 1; j++) for (let c = 0; c < 3; c++) { const o = at(j, i) + c; q[o] = (Q[o - 12] + 2 * Q[o] + Q[o + 12]) / 4; } Q = q; } for (let j = a; j <= b; j++) for (let c = 0; c < 3; c++) P[at(j, i) + c] = Q[at(j - a + 1, i) + c]; }
  }
  return P;
}
/** Planın s anındaki (örnek birimi) kaydı: pati başına null (iz olduğu gibi) ya da { k: sabit yerin payı, x, z: o yer, dx, dz: ize eklenen fark, y: kalkış, u: kalkışın payı (0–1: bilek ve parmaklar) }. Saf. */
export function footsAt(plan, s) {
  const F = plan.fix, k0 = clamp(Math.floor(s), 0, plan.n - 2), kf = clamp(s - k0), fx = (i, c) => { const o = (k0 * 4 + i) * 3 + c; return F[o] + (F[o + 12] - F[o]) * kf; };
  const got = plan.map((L) => {
    let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].b < s) lo = m + 1; else hi = m; }
    const q = L[lo]; if (!q || q.a > s) return null;
    if (q.k === 'on') return { k: 1, x: q.p[0], z: q.p[1], dx: 0, dz: 0, y: 0, u: 0 };
    const v = clamp((s - q.a) / (q.b - q.a));
    if (q.k === 'air') { const e = ease(v); return { k: 0, x: 0, z: 0, dx: q.d[0] + (q.e[0] - q.d[0]) * e, dz: q.d[1] + (q.e[1] - q.d[1]) * e, y: 0, u: 0 }; }
    const e = ease((v - 0.06) / 0.88), u = Math.sin(Math.PI * Math.pow(v, 0.85)) ** 1.4; return { k: 1, x: q.p[0] + (q.q[0] - q.p[0]) * e, z: q.p[1] + (q.q[1] - q.p[1]) * e, dx: 0, dz: 0, y: q.up * u, u: q.up ? u * Math.min(1, q.up / 0.03) : 0 };
  });
  return F ? got.map((q, i) => { const x = fx(i, 0), y = fx(i, 1), z = fx(i, 2); return x || y || z ? (q ? { ...q, dx: q.dx + x, dz: q.dz + z, y: q.y + y } : { k: 0, x: 0, z: 0, dx: x, dz: z, y, u: 0 }) : q; }) : got;
}
/** Patinin istediği yerden (dünya: w = [x, y, z]) planın verdiği yere taşınması; bacağın yetişemeyeceği kadar uzağa (max) götürmez. w'yi yazar. Saf. */
export function footTo(w, q, max) {
  const x = q.k ? q.x : w[0] + q.dx, z = q.k ? q.z : w[2] + q.dz, dx = x - w[0], dz = z - w[2], d = Math.hypot(dx, dz), c = d > 1e-9 ? (max * Math.tanh(d / max)) / d : 1, c1 = d < 0.6 * max ? 1 : Math.max(c, (0.6 * max + 0.4 * max * Math.tanh((d - 0.6 * max) / (0.4 * max))) / d);
  w[0] += dx * c1; w[2] += dz * c1; w[1] += q.y; return w;
}

// ───────────────────────── İki ayaklılar ─────────────────────────
// Aynı düşünce, iki ayak ve ayağın yönüyle: iz, tabanın yerdeki yeri ve baktığı yöndür (ayak topukta ya da parmak kökünde yuvarlanırken ikisi de kıpırdamaz). Ayaklar sırayla kalkar:
// biri havadayken öteki yük taşır ve yerinden oynamaz; döngüsü havada olan (yürüyen, koşan, sıçrayan) ayağa dokunulmaz, yalnız konduğu yer ile kalktığı yer basışa uydurulur.
const SPIN = 0.04, TURN = 0.055, HOLD_E = 0.026; // ayağın bir radyan dönmesinin yol karşılığı (boy); basılı ayağın gövdesinden geri kalabileceği yol: ötesinde adım atılır
/**
 * T: { n, P: n × 2 × [x, y, z, yön] (sol, sağ; y zemine göre), free, pivot: örnek başına ayağın üstünde dönme payı (+ sol, − sağ ayak; yoksa dönen yok), ball: bilekten parmak köküne uzaklık (dünya) }, h: boy, slow: adımın ağırlığı (1 yetişkin; yaşlı ve iri > 1, çocuk < 1), seed: 0–1 (kimin hangi ayağı önce).
 * Döner: ayak başına sıralı parçalar (planFeet gibi; yerler [x, z, yön]). Saf.
 */
export function planSteps(T, h, slow = 1, seed = 0) {
  const { n } = T, free = brief(T.free), P = Float32Array.from(T.P); let any = false;
  for (let i = 0; i < 2; i++) for (let k = 1; k < n; k++) { const o = (k * 2 + i) * 4; P[o + 3] = P[o - 5] + Math.atan2(Math.sin(P[o + 3] - P[o - 5]), Math.cos(P[o + 3] - P[o - 5])); } // yön sarmasız
  const Zs = T.pivot && [T.pivot, T.pivot.map((v) => -v)], ball = T.ball ?? 0, X = (k, i) => { const o = (Math.max(0, Math.min(n - 1, k)) * 2 + i) * 4; return [P[o], P[o + 2], P[o + 3]]; }, Y = (k, i) => P[(k * 2 + i) * 4 + 1], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / h + TURN * Math.abs(a[2] - b[2]), lat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / h;
  const runs = [0, 1].map((i) => {
    const on = new Uint8Array(n), out = []; for (let k = 0; k < n; k++) on[k] = !free[k] && Y(k, i) < DOWN * h ? 1 : 0;
    for (let k = 1; k < n; k++) if (!on[k] && on[k - 1]) { let e = k, top = 0, off = false; while (e < n && !on[e]) { top = Math.max(top, Y(e, i)); off ||= !!free[e]; e++; } if (e < n && !off && (top < BUMP * h || (top < 0.022 * h && lat(X(e, i), X(k - 1, i)) < 0.14))) for (let j = k; j < e; j++) on[j] = 1; k = e; } // ayak kalkmadı ya da yerinde dönüşün alçak adımı: sıralı adımı plan atar
    for (let k = 1; k < n; k++) if (on[k] && lat(X(k, i), X(k - 1, i)) > 0.018) { let b = k, e = k; while (b > 1 && on[b - 1] && lat(X(b - 1, i), X(b - 2, i)) > 0.005) b--; while (e < n - 1 && on[e + 1] && lat(X(e + 1, i), X(e, i)) > 0.005) e++; if (lat(X(e, i), X(b - 1, i)) > NEAR) on.fill(0, b, e + 1); k = e; } // yere sürterek giden gerçek salınış (yola çıkarken ve dururken): havada sayılır, plan onu kaldırır (low)
    const Z = Zs?.[i]; if (Z) for (let k = 0; k < n; k++) if (Z[k] > SPIN) on[k] = 0; // üstünde dönülen ayak: basışı burada bölünür, arası 'turn' parçasıdır (yerden kalkmaz)
    for (let k = 0; k < n; k++) if (on[k]) { let b = k; while (b + 1 < n && on[b + 1]) b++; out.push({ a: k, b }); k = b; }
    if (Z) for (const [j, R] of out.entries()) if (j && R.a - out[j - 1].b > 2 && Z[R.a - 1] > SPIN && Z[out[j - 1].b + 1] > SPIN) { R.spin = out[j - 1]; R.spin.out = true; R.i = i; }
    for (const R of out) { R.air0 = R.a > 0 && !free[R.a - 1]; R.air1 = R.b < n - 1 && !free[R.b + 1]; R.steps = []; }
    return out;
  });
  const settled = (i, k, b) => { const q = X(k, i); for (let j = k + 1; j <= Math.min(b, k + 6); j++) if (far(X(j, i), q) > 0.35 * HOLD_E) return false; return true; }; // iz burada durulmuş mu
  for (const i of [0, 1]) for (const R of runs[i]) { if (R.spin) { R.t = R.a; continue; } // konan ayak baştan duracağı yere konar
    let c = R.a; if (R.air0 && R.b - R.a < 10) c = Math.round((R.a + R.b) / 2); else if (R.air0) { const lim = Math.min(R.b, R.a + 12); while (c < lim && !settled(i, c, R.b)) c++; if (lat(X(c, i), X(R.a, i)) > NEAR) c = R.a; } R.p = X(c, i); R.t = R.a;
  }
  const airs = [0, 1].map((i) => { const L = []; let e = 0; for (const R of runs[i]) { if (R.a > e && !R.spin) L.push([e, R.a]); e = R.b; } if (e < n - 1) L.push([e, n]); return L; }); // ayağın kendi döngüsünde havada olduğu aralıklar
  const at = [0, 0], D0 = FOOT_FPS * 0.27 * Math.sqrt(slow); let last = seed < 0.5 ? 1 : 0, guard = 0;
  /* Parmak kökünde dönen ayağın konduğu yer: parmak kökü dönmeden önceki yerindedir, yön gövdeninkidir. */
  const pivoted = (R) => { const o = R.spin.p, q = X(R.a, R.i)[2], c = [o[0] + ball * Math.sin(o[2]), o[1] + ball * Math.cos(o[2])]; R.c = c; return [c[0] - ball * Math.sin(q), c[1] - ball * Math.cos(q), q]; };
  /** i. ayağın sıradaki adımı: { s: izin ayaktan ayrılmaya başladığı an, e: izin durulduğu an, len } ya da null. */
  const next = (i, from) => {
    for (; at[i] < runs[i].length; at[i]++) {
      const R = runs[i][at[i]]; if (R.spin && !R.p) R.p = pivoted(R); let k = Math.max(R.t, from);
      for (; k <= R.b; k++) if (far(X(k, i), R.p) > HOLD_E) {
        let s = k; while (s > R.t && far(X(s, i), R.p) > 0.2 * HOLD_E && !(k - s > 1 && far(X(s, i), X(Math.max(R.t, s - 5), i)) < 0.1 * HOLD_E)) s--; /* izin durduğu yerden geriye gidilmez: adım, asıl hareketle başlar */ let e = k; while (e < R.b && e < k + 40 && !settled(i, e, R.b)) e++;
        if (e < R.b && far(X(e, i), R.p) < 0.5 * HOLD_E && k - s < 20) { k = e; continue; } // gidip gelen: yerine dönüyor
        if (R.air1 && R.b - s < 5 * Math.sqrt(slow)) break; // birazdan zaten kalkacak: kalkana kadar yerinde kalır
        return { R, i, s, k, e, len: far(X(e, i), R.p) };
      }
    }
    return null;
  };
  let t = 0; while (guard++ < 4000) {
    const A = next(0, 0), B2 = next(1, 0); if (!A && !B2) break; let M = !A ? B2 : !B2 ? A : Math.abs(A.s - B2.s) < 4 ? (Math.abs(A.len - B2.len) > 0.03 ? (A.len > B2.len ? A : B2) : last ? A : B2) : A.s < B2.s ? A : B2; const O = M === A ? B2 : A, i = M.i, R = M.R;
    const both = O && O.s < M.e + 2 ? 1 : 0, quick = M.e - M.s <= 16 * Math.sqrt(slow) && !both; // izin kendi adımı (kısa ve tek): süresi korunur
    const end = R.air1 ? R.b - 3 : R.b < n - 1 ? R.b : n + 40 /* sahne biterken adım sıkıştırılmaz */; let D = quick ? clamp(M.e - M.s, 0.9 * D0, 2.4 * D0) : D0 * (1 + 0.5 * clamp(M.len / 0.3)), a = quick ? (M.s + M.e - D) / 2 : M.s - both * 0.45 * D; a = Math.max(a, R.t + (R.t > R.a || R.air0 ? 2 : 0), t, 0);
    for (const [u, v] of airs[1 - i]) if (a < v + 1 && a + D > u - 1) a = Math.max(Math.min(a, v + 1), v + 1 - clamp(0.9 * D0 - (end - v - 1), 0, 0.5 * (v - u))); // öteki ayak havadayken bu ayak yük taşır; çok çabuk dönüşte öteki konarken kalkar
    if (a + 0.55 * D > end) { if (R.air1 || R.b < n - 1) { R.t = R.b + 1; at[i]++; if (!R.air1) R.cut = true; continue; } } D = Math.min(D, Math.max(4, end - a));
    const c = Math.round(Math.min(R.b, Math.max(a + D, Math.min(M.e, a + D + (both ? 1.7 * D : 0.8 * D) + 2)))), q = X(c, i), len = lat(q, R.p); // gövde yürümeyi sürdürüyorsa basacağı sürenin ortasına göre basar
    R.steps.push({ a, b: a + D, p: R.p, q, len, turn: q[2] - R.p[2] }); R.p0 ??= R.p; R.p = q; R.t = Math.ceil(a + D); t = a + D - 0.5; last = i;
  }
  const plan = runs.map((L, i) => {
    const out = []; let end = null; const d = (k, q) => { const x = X(k, i); return [q[0] - x[0], q[1] - x[1], q[2] - x[2]]; };
    for (const R of L) {
      if (R.spin && !R.p) R.p = pivoted(R);
      if (!R.spin && end && R.air0 && R.air1 && R.b - R.a < 4 && !R.steps.length && R !== L.at(-1)) continue; // iki salınışın arasında yere yalnız değip geçen ayak: döngüsüne dokunulmaz
      let p = R.p0 ?? R.p, t = R.a; if (R.spin) { const Z = Zs[i], A = R.spin.b, y0 = R.spin.p[2], yaw = Float32Array.from({ length: R.a - A + 1 }, (_, j) => { const g = ease((Z[A + j] - SPIN) / 0.5), y = X(A + j, i)[2]; return j > (R.a - A) / 2 ? y : y0 + (y - y0) * g; }); out.push({ k: 'turn', a: A, b: R.a, c: R.c, ball, yaw, w: Z.slice(A, R.a + 1) }); any = true; }
      else if (R.air0) out.push({ k: 'air', a: end ? end[0] : Math.max(0, R.a - 6), b: R.a, d: end ? end[1] : [0, 0, 0], e: d(R.a, p) });
      for (const S of R.steps) { const u = clamp(S.len / 0.3 + Math.abs(S.turn) / 2.5) * clamp((S.b - S.a) / 8, 0.3, 1); /* çok çabuk adımda topuk kalkmaz */ out.push({ k: 'on', a: t, b: S.a, p }, { k: 'step', a: S.a, b: S.b, p: S.p, q: S.q, up: h * clamp(0.011 + 0.15 * S.len + 0.012 * Math.abs(S.turn), 0.013, 0.045) / Math.sqrt(slow), far: u }); t = S.b; p = S.q; }
      out.push({ k: 'on', a: t, b: Math.max(t, R.b), p }); end = R.air1 ? [R.b, d(R.b, p)] : null; if (R.steps.length) any = true;
      if (R.out) continue; if (R.air1 ? R === L.at(-1) : R.b < n - 1) out.push({ k: 'air', a: R.b, b: R.b + 7, d: d(R.b, p), e: [0, 0, 0], off: true }); // serbest kalan ayak (çöken, yatan) kendi yoluna yumuşak döner
    }
    for (const A of out) if (A.k === 'air' && !A.off) { const o = X(A.a, i), q = X(A.b, i); A.low = h * 0.020 * clamp((Math.hypot(q[0] - o[0], q[1] - o[1]) / h - 0.03) / 0.12) * clamp((A.b - A.a) / 5); } // yere sürterek geçen salınış (yola çıkarken ve dururken döngü ayağı kaldırmaz) en az bu kadar yükselir
    return out;
  });
  plan.n = n; plan.any = any; return plan;
}
/** Planın s anındaki kaydı (örnek birimi): ayak başına null ya da { k: sabit yerin payı, x, z, yaw, dx, dz, dyaw: ize eklenen fark, y: kalkış, v: adımın payı (0–1; yerdeyken -1), far: adımın büyüklüğü }. Saf. */
export function stepsAt(plan, s) {
  return plan.map((L) => {
    const got = stepOf(L, s); if (!got) return null; let w = 0; // w: bu ayak kalkarken yükün ötekine geçen payı; ayak kalkmadan az önce başlar, konduktan sonra söner
    for (const q of L) { if (q.a > s + 12) break; if (q.k !== 'step' || q.b < s - 8) continue; const D = q.b - q.a, v = (s - (q.a + q.b) / 2) / Math.max(D, 8) + 0.5; w = Math.max(w, ease((v + 0.55) / 0.7) * (1 - ease((v - 0.65) / 0.65)) * (0.55 + 0.45 * q.far) * Math.min(1, D / 8)); } // sıkışık adımda gövde o kadar çabuk ve o kadar çok kaymaz
    got.w = w; return got;
  });
}
function stepOf(L, s) {
    
    let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].b < s) lo = m + 1; else hi = m; }
    const q = L[lo]; if (!q || q.a > s) return null; if (q.k === 'on') return { k: 1, x: q.p[0], z: q.p[1], yaw: q.p[2], y: 0, v: -1, far: 0 };
    const v = clamp((s - q.a) / (q.b - q.a)); if (q.k === 'turn') { const u = s - q.a, j = Math.min(q.yaw.length - 2, Math.floor(u)), f = u - j, yaw = q.yaw[j] + (q.yaw[j + 1] - q.yaw[j]) * f; return { k: 1, x: q.c[0] - q.ball * Math.sin(yaw), z: q.c[1] - q.ball * Math.cos(yaw), yaw, y: 0, v: -1, far: 0, on: clamp(q.w[j] + (q.w[j + 1] - q.w[j]) * f) }; } // parmak kökünde dönüş: kök yerinde, topuk çevresinde; on: gövdenin bu ayağın üstüne geçme payı
    if (q.k === 'air') { const e = ease(v), m = (j) => q.d[j] + (q.e[j] - q.d[j]) * e; return { k: 0, dx: m(0), dz: m(1), dyaw: m(2), y: 0, low: (q.low ?? 0) * Math.sin(Math.PI * v) ** 0.8, v: -1, far: 0 }; }
    const e = ease((v - 0.10) / 0.82), m = (j) => q.p[j] + (q.q[j] - q.p[j]) * e; return { k: 1, x: m(0), z: m(1), yaw: m(2), y: q.up * Math.sin(Math.PI * Math.pow(v, 0.9)) ** 1.05, v, far: q.far };
}
/** Plan kaydını gövde uzayına taşır (x, z, ry: kökün yeri ve yönü, u: gövde biriminin dünyadaki boyu). Saf. */
export function stepsIn(Q, x, z, ry, u) {
  const c = Math.cos(ry), s = Math.sin(ry), r = (a, b) => [(a * c - b * s) / u, (a * s + b * c) / u];
  return Q.map((q) => { if (!q) return null; const [a, b] = q.k ? r(q.x - x, q.z - z) : r(q.dx, q.dz); return { ...q, x: a, z: b, yaw: q.k ? q.yaw - ry : q.dyaw, y: q.y / u, low: (q.low ?? 0) / u }; });
}
/** Gövde uzayındaki tabandan (o = [x, y, z, yön]) plandaki yere giden fark: { x, z, yaw, y }. Bacağın yetişemeyeceği kadar uzağa (max) götürmez. Saf. */
export function stepFrom(o, q, max) {
  let x = q.k ? q.x - o[0] : q.x, z = q.k ? q.z - o[2] : q.z, yaw = q.k ? q.yaw - o[3] : q.yaw; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); const d = Math.hypot(x, z), c = d > 0.6 * max ? (0.6 * max + 0.4 * max * Math.tanh((d - 0.6 * max) / (0.4 * max))) / d : 1;
  return { x: x * c, z: z * c, yaw: 0.9 * Math.tanh(yaw / 0.9), y: q.y + (q.low ? Math.max(0, q.low - Math.max(0, o[1])) : 0) };
}
