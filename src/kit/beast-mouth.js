// Gerçekçi hayvanın ağız içi: dudak kıvrımı, diş eti, damak, yanak ve boğaz tek ve sık bir ağdır. Post ağının gözleri dudaktan iridir; ağzın içi köşe renkleriyle
// boyanınca kenar testere dişi, boğaz düz bir duvar oluyordu. Burada kenar alanların kesişiminden izlenir (beast-form.js → lipCurve), iç yüz kenardan boğaza halka halka iner.
// Ağ AÇIK ağızda kurulur, postla aynı kemiklerle ve yüz oynamalarıyla kapanır. Post kenarın içinde kalan parçalarını çizmez (beast-mat.js → vRim). Saf: three.js yok.
import { B, GAPE, lipCurve, clamp, lerp, ss, add, sub, dot, norm, cross, mix3 } from './beast-form.js';
import { lin, mul } from './beast-coat.js';

// aDir.w: gökyüzünü gören pay (oyuk gölgesi): içe indikçe söner, boğaz karanlıktır.
const ROLL = 6, DEEP = 16, SIDE = 44, SKIRT = 3; // SKIRT: dudaktan dışarı, postun altına giren halka (postla dudağın arasında arka plan görünmez); kıvrımın basamağı, içe inen halka, yarım kenarın noktası
/** Yüz oynamalarının payı (köşe, üst dudak); kaşlar ağıza değmez. Post ağı da bunu kullanır (beast.js). hc: kapalı ağızda baş birimi. */
export const lipMorph = (H, [x, y, z], up) => { const cz = H.hinge[1] + H.corner * Math.cos(H.alpha), cy = H.hinge[0] + H.corner * Math.sin(H.alpha), mw = (H.mw ?? 0.42) * 0.9, g = (d, s) => Math.exp(-((d / s) ** 2)); return [[x - mw, (y - cy) * 1.1, (z - cz) * 0.7], [(x - 0.18) * 0.8, y - lerp(cy, H.lip[0], ss(H.corner, H.reach, z)), (z - (H.corner + H.reach) * 0.5) * 0.55]].map((v, i) => (i ? up : 1) * g(Math.hypot(...v), i ? 0.26 : 0.42)); };

/**
 * Açılan ağzın alt köşeleri: gergin yanak onları içeri çeker, ağız yuvarlak bir U olur. Yontulan kenar köşede diktir; ardına kadar açılınca köşeler gerilip dikdörtgen çiziyordu.
 * Döner: [köşe ve yarıçap, tam açıklıktaki kayma] (gövde uzayı). Bütün ağlar aynı bükmeyi gölgelendiricide uygular (beast-mat.js → uMc): post ile dudak ayrılmaz, kapalı ağız değişmez.
 */
export function lipRound(D) {
  const H = D.head, hs = H.hs, L = lipCurve(H, SIDE); if (!L) return [[1, 0, 0, 1], [0, 0, 0]];
  const q = L.filter((v) => v.w > 0.85).reduce((a, b) => (b.p[0] > a.p[0] ? b : a)).p, w = q[0];
  return [[w * hs, D.hc[1] + q[1] * hs, D.hc[2] + q[2] * hs, w * 0.75 * hs], [-0.34 * w * hs, 0.10 * w * hs, 0.12 * w * hs]];
}

/** Ağız içi ağı ya da null (kenarı düzgün izlenemeyen küçük ağız: fare). Köşe dizileri beast.js'teki postla aynı adları taşır. */
export function mouthMesh(D, P, skin) {
  const H = D.head, hs = H.hs, half = lipCurve(H, SIDE); if (!half) return null; for (let it = 0; it < 6; it++) { const c = half.map((q) => q.p); for (let i = 1; i < half.length - 1; i++) half[i].p = mix3(c[i], mix3(c[i - 1], c[i + 1], 0.5), 0.6); for (const [i, j] of [[0, 1], [half.length - 1, half.length - 2]]) half[i].p = [0, lerp(c[i][1], c[j][1], 0.6), lerp(c[i][2], c[j][2], 0.6)]; /* aynadaki komşusuyla birlikte: orta nokta sivrilmez */ } /* kenarın köşeye girişindeki kırıklar yumuşar */
  const loop = [...half, ...half.slice(1, -1).reverse().map((q) => ({ p: [-q.p[0], q.p[1], q.p[2]], out: [-q.out[0], q.out[1], q.out[2]], w: q.w }))], n = loop.length, cat = D.species === 'cat', R0 = (D.sparse || H.nosePad === false ? 0.030 : cat ? 0.024 : 0.040) * (H.reach / 1.5) ** 0.5;
  const at = (r, f) => [H.hinge[0] + r * Math.sin(H.alpha + f), H.hinge[1] + r * Math.cos(H.alpha + f)], mid = [0, ...at(H.corner * 0.9, -GAPE * 0.5)], end = [0, ...at(H.corner * 0.16, -GAPE * 0.5)];
  const pos = [], nor = [], col = [], idx = [], wgt = [], face = [], dir = [], index = [], lip = mix3(mul(P.lip, 0.75), lin('#55453e'), P.lip[0] < 0.05 ? 0.45 : 0) /* koyu dudak kömür değil, koyu kahverengi-gridir */, pink = lin(cat ? '#d98a8c' : '#c06a70'), deepC = mul(P.mouth, 0.16), gum = cat || P.nose[0] > 0.2 ? mul(pink, 0.72) : mix3(lip, pink, 0.38);
  const put = (p, N, len, c, w, m, dep, sk = 0) => { pos.push(D.hc[0] + p[0] * hs, D.hc[1] + p[1] * hs, D.hc[2] + p[2] * hs); nor.push(...N); col.push(...c, len); idx.push(B.H, B.J, 0, 0); wgt.push(1 - w, w, 0, 0); face.push(...m, 0, 0); dir.push(sk, 0, 0, dep); };
  const rings = SKIRT + ROLL + 1 + DEEP;
  for (let i = 0; i < n; i++) {
    const q = loop[i], a = loop[(i + n - 1) % n].p, b = loop[(i + 1) % n].p, T = norm(sub(b, a)), s = q.p[0] < 0 ? -1 : 1; let N1 = norm(add(q.out, T, -dot(q.out, T))), N2 = norm(cross(T, N1)); if (dot(N2, sub(q.p, mid)) < 0) N2 = N2.map((v) => -v); // N1 dış yüzün dışı, N2 ağızdan uzağa
    const an = GAPE * q.w, cs = Math.cos(an), sn = Math.sin(an), y0 = q.p[1] - H.hinge[0], z0 = q.p[2] - H.hinge[1], m = lipMorph(H, [Math.abs(q.p[0]), H.hinge[0] + y0 * cs + z0 * sn, H.hinge[1] + z0 * cs - y0 * sn], q.w < 0.5 ? 1 : 0);
    // Kalınlık: önde ince, köşeye doğru geniş ve gevşek.
    const back = ss(0.95, 0.15, (Math.hypot(y0, z0) - H.corner) / (H.reach - H.corner)), fat = R0 * lerp(0.42, 0.95, back) * (1 - 0.35 * (1 - Math.abs(2 * q.w - 1))) /* köşenin tam ucunda ince: kapanınca düğüm olmaz */;
    for (let k = SKIRT; k > 0; k--) { const e = k / SKIRT; let p = add(q.p, N2, fat * 0.7 + lerp(0.045, 0.14, back) * e); const aim = -0.006 - 0.022 * e; let best = p, bv = Infinity; for (let it = 0; it < 16; it++) { const o = 0.006, v = skin(p), r = Math.abs(v - aim) + (v > aim / 2 ? 1 : 0); if (r < bv) { bv = r; best = p; } if (r < 1e-3) break; let g = [0, 1, 2].map((c) => { const t = [...p], u = [...p]; t[c] += o; u[c] -= o; return (skin(t) - skin(u)) / (2 * o); }); if (dot(g, g) < 0.05) g = [0, 1, 2].map((c) => { const t = [...p]; t[c] += 0.01; return (skin(t) - v) / 0.01; }); /* dudak yarığının tam ortasında iki yanlı eğim sıfırlanır */ const l = dot(g, g); if (l < 0.02) break; p = add(p, g, -clamp((v - aim) / l, -0.06, 0.06) * (it < 4 ? 1 : 0.5)); } p = best; /* ağız köşesinin kıvrımında tam adım bir yandan öbürüne sıçrar: adım yarılanır, en iyi yer tutulur */ /* gerçek derinin biraz altı: yanağın ve boynun kütlesi başın derisini dışarı çeker, dudak çizgisi ise yalnız başın şeklinden izlenir; ayıda aradan göl görünüyordu */ put(p, N1, 0, mul(lip, 0.8), q.w, m, 0.55, e); /* sk: kapanan ağızda etek geri çekilir (beast-mat.js) */ }
    for (let k = 0; k <= ROLL; k++) { const th = lerp(-0.25, 1.05, k / ROLL) * Math.PI, N = norm(add(N2.map((v) => v * Math.cos(th)), N1, Math.sin(th))); put(q.p, N, fat * hs, mix3(lip, mul(lip, 0.55), ss(0.5, 1, k / ROLL)), q.w, m, lerp(1, 0.55, ss(0.4, 1, k / ROLL))); } // dudağın yuvarlak kıvrımı: yarıçapı aCol.a'dadır
    const tr = H.corner * 0.34, tf = lerp(0.10, -GAPE - 0.16, q.w), th = [q.p[0] * 0.62, ...at(tr, tf)], up = 1 - q.w, web = 1 - Math.abs(2 * q.w - 1);
    for (let k = 1; k <= DEEP; k++) { const e = k / DEEP, d = e ** 1.25, g = Math.sin(Math.PI * Math.min(1, d * 1.15) ** 0.75), c0 = mix3(q.p, th, d), p = k === DEEP ? [0, end[1], end[2]] : [c0[0] - s * 0.03 * g * web, c0[1] + (0.10 * up * (1 - web) - 0.02 * q.w) * g, c0[2]];
      const ridge = up * (1 - web) * (0.5 + 0.5 * Math.cos(d * 46)) * ss(0.10, 0.22, d) * ss(0.62, 0.45, d), c = mix3(mix3(mix3(mul(lip, 0.5), gum, ss(0.02, 0.10, d)), mul(pink, lerp(0.62, 0.85, up * (1 - web))), ss(0.10, 0.24, d)), deepC, ss(0.30, 0.90, d + 0.08 * web)); put(p, [0, 0, 0], 0, mul(c, 1 - 0.28 * ridge), q.w, m.map((v) => v * (1 - d) ** 2), lerp(0.75, 0.05, ss(0, 0.85, d + 0.10 * web))); }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < rings - 1; k++) { const a = i * rings + k, b = ((i + 1) % n) * rings + k; index.push(a, a + 1, b, b, a + 1, b + 1); }
  // İç yüzün normali üçgenlerden; yönü ağzın ortasına bakar.
  const acc = new Float32Array(pos.length); for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [0, 1, 2].map((j) => index[t + j] * 3), v = (o) => [pos[o], pos[o + 1], pos[o + 2]], N = cross(sub(v(b), v(a)), sub(v(c), v(a))); for (const o of [a, b, c]) for (let j = 0; j < 3; j++) acc[o + j] += N[j]; }
  let side = 0; const M0 = [D.hc[0], D.hc[1] + mid[1] * hs, D.hc[2] + mid[2] * hs]; for (let v = 0; v < pos.length / 3; v++) if (col[v * 4 + 3] === 0) side += Math.sign(dot([acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]], sub(M0, [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]))); const sg = side < 0 ? -1 : 1; if (sg < 0) for (let t = 0; t < index.length; t += 3) { const a = index[t]; index[t] = index[t + 1]; index[t + 1] = a; }
  for (let v = 0; v < pos.length / 3; v++) if (col[v * 4 + 3] === 0) { const N = norm([sg * acc[v * 3], sg * acc[v * 3 + 1], sg * acc[v * 3 + 2]]); nor[v * 3] = N[0]; nor[v * 3 + 1] = N[1]; nor[v * 3 + 2] = N[2]; }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(col), idx: new Uint8Array(idx), wgt: new Float32Array(wgt), face: new Float32Array(face), dir: new Float32Array(dir), index: new Uint32Array(index), n, rings };
}
