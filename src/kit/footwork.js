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
