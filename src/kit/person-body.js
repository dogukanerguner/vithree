// İnsan oyuncunun gövdesi: yaşa göre oranlar, iskelet, pozdan kemiklere çözüm, elbiseler, eller ve ayakkabılar.
// Duruş (rest) uzayı: ayaklar y = 0'da, yüz +z'ye bakar, +x oyuncunun solu, kollar 46° açık (A duruşu). Uzunluklar boyun (H) oranıdır.
import * as THREE from 'three';
import { clamp, lerp, ss, smin, smax, ell, cone, rbox, grad, surfaceNets, mirrorMesh, bindMesh, bone, qmul, qx, qy, qz, qinv, qrot, qslerp, qbasis, add, sub, dot, cross, norm, mix3, place, twoBone } from './person-sdf.js';
import { bipedGait, skipGait, GAITS } from './motion.js';
import { stepFrom } from './footwork.js';
import { actorOf, PLAIN, playOf, still as quietBody, joinBody, joinTalk } from './person-move.js';

const AGE = { toddler: { H: 1.12, heads: 3.6 }, child: { H: 1.5, heads: 4.7 }, teen: { H: 1.92, heads: 5.75 }, adult: { H: 2.2, heads: 6.25 }, elder: { H: 2.04, heads: 5.95 } };
export const AGES = Object.keys(AGE);
export const BUILDS = ['thin', 'slim', 'average', 'sturdy', 'heavy', 'large'];
export const B = { P: 0, S: 1, C: 2, cL: 3, uL: 4, fL: 5, hL: 6, cR: 7, uR: 8, fR: 9, hR: 10, tL: 11, sL: 12, aL: 13, oL: 14, tR: 15, sR: 16, aR: 17, oR: 18 };
const NB = 19, ARM_A = 0.80;

/** Oranlar: yaş, cinsiyet, yapı ve boydan bütün ölçüler (sahne birimi). */
export function bodyDims({ age, sex, build = 'average', height }) {
  const A = AGE[age], tod = age === 'toddler', ch = age === 'child' || tod, tn = age === 'teen', male = sex === 'male' && !ch, H = height ?? A.H * (age === 'adult' || age === 'elder' ? (male ? 1.03 : 0.965) : 1), k = ch ? 1 : tn ? 0.4 : 0;
  const w = { thin: 0.85, slim: 0.92, average: 1, sturdy: 1.1, heavy: 1.16, large: 1.27 }[build] * (tod ? 1.09 : 1), bel = ({ heavy: 1, sturdy: 0.35, large: 1.65 }[build] ?? 0) + (age === 'elder' && build !== 'slim' && build !== 'thin' ? 0.22 : 0) + (tod ? 0.45 : 0), old = age === 'elder' ? 0.90 : 1, hh = H / A.heads, s = (m, f, c) => lerp(male ? m : f, c, k) * H;
  const neckY = H - hh * (tod ? 1.045 : lerp(male ? 1.165 : 1.19, 1.11, k)), D = {
    H, hh, ch, male, k, bel, w, headY: H - 0.493 * hh, neckY,
    shX: s(0.089, 0.0725, 0.073) * lerp(1, w, 0.6), shY: neckY - H * (tod ? 0.040 : lerp(male ? 0.040 : 0.042, 0.036, k)), /* omuz eklemi çenenin boyun %5,5–6,5'i kadar altındadır (ölçü: çene 0,87 H, omuz 0,81 H); eskiden %8,5'ti: yaka omuz eğimine oturduğundan boyun yakın çekimde uzun görünüyordu */ shR: s(0.031, 0.0245, 0.0265) * w,
    hipX: s(0.054, 0.0565, tod ? 0.052 : 0.050) * lerp(1, w, 0.5), /* kalça eklemleri arası boyun %10,8'i (kadında %11,3, çocukta %10): dar eklemle ayaklar önden tek çizgiye basıyordu */ hipY: H * (tod ? 0.392 : lerp(0.505, 0.452, k)), ankY: 0.052 * H,
    ua: H * (tod ? 0.134 : lerp(0.162, 0.148, k)), fa: H * (tod ? 0.114 : lerp(0.138, 0.124, k)), hand: H * lerp(male ? 0.104 : 0.097, 0.096, k),
    cw: s(0.088, 0.075, 0.080) * w, cd: s(0.063, 0.055, 0.061) * w, ww: s(0.079, 0.064, 0.077) * lerp(w, w * 1.12, bel), wd: s(0.058, 0.049, 0.062) * lerp(w, w * 1.15, bel), pw: s(0.083, 0.089, 0.080) * w, pd: s(0.064, 0.065, 0.063) * w,
    aR: [s(0.030, 0.025, 0.027) * w * old, s(0.023, 0.0195, 0.022) * w * old, s(0.0165, 0.0142, 0.0175) * lerp(1, w, 0.5)], lR: [s(0.043, 0.043, 0.040) * w * old, s(0.0275, 0.0255, 0.0275) * w, s(0.0285, 0.0270, 0.0275) * w * old, s(0.0175, 0.0158, 0.0185) * lerp(1, w, 0.5)],
    foot: H * lerp(male ? 0.146 : 0.136, 0.150, k), footW: H * lerp(male ? 0.0255 : 0.0225, 0.0265, k), stoop: age === 'elder' ? 0.27 : 0, idle: { arm: [0, 0], step: 0.012, turn: 0, ph: 0, out: [0.03, 0.01, 0.2] },
  };
  D.leg = (D.hipY - D.ankY) / 2; D.tod = tod ? 1 : 0; /* yeni yürüyen: paytak yürür (geniş basar, kısa adım atar, kolları biraz açıktır) */ D.wY = lerp(D.hipY, D.shY, 0.42); D.cY = lerp(D.hipY, D.shY, 0.74); D.hipW = D.hipX * 0.9; D.thX = (0.046 * lerp(1, w, 0.5) + 0.0045) * H; /* uyluğun üst ucunun ekseni: eklem dışa alınınca kasık açılmasın diye uyluk üstte içeride kalır, dize doğru eklemin altına gelir */
  const dir = [Math.sin(ARM_A), -Math.cos(ARM_A), 0];
  D.sh = [D.shX, D.shY, -0.006 * H]; D.el = add(D.sh, dir, D.ua); D.wr = add(D.el, dir, D.fa); D.adir = dir;
  D.hip = [D.hipX, D.hipY, 0]; D.kn = [D.hipX, D.hipY - D.leg, 0.004 * H]; D.an = [D.hipX, D.ankY, -0.006 * H];
  return D;
}
/** Adım ölçüsü (planStride, bipedGait): gerçek bacağın yarısı; adım boyu böylece boyun ~0,4 katı olur. */
export const personLeg = (D, scale = 1) => ({ len: D.leg * (D.stoop ? 1.12 : D.tod ? 0.98 : 1.25) /* adım boyu basış anlarından ölçüldü: yetişkin 0,55 m / 138 adım·dk idi; gerçekte aynı hızda (1,27 m/sn) ~0,66 m / ~115. Tam o kadar uzatınca dizler bükük kalıyor (çökük yürüyüş): yarı yolda durur */, maxF: D.leg * (D.stoop ? 1.02 : D.tod ? 0.94 : 1.11), fly0: 0.75 /* tek adımın sınırı eskisi gibi: yakındaki hedefe atılan tek uzun adımda kalça çöküp bir karede geri fırlıyordu */, hip: 0.030 * D.H, quad: false, scale, ground: 0.10, fly: D.stoop ? 0.68 : D.tod ? 0.735 : 0.68 /* koşu ve sekme adımı eskisi kadar kalır */, speed: 1.5 * Math.min(1.12, D.leg / 0.48) ** 0.75 * (D.stoop ? 0.86 : D.tod ? 0.74 : 1), fast: 3.4 * Math.min(1, D.leg / 0.48) ** 0.75 * (D.stoop ? 0.85 : D.tod ? 0.74 : 1) /* koşu hızı: yürüyüş yavaşlayınca onunla yavaşlamaz (dakikada ~165 adım kalır) */ }); // speed: yürüme hızı (birim/sn) bacak boyuyla artar; çocuk yavaş ve az sık adımla, yaşlı ağır yürür. // yaşlının adımı kısadır

const mir = (v) => [-v[0], v[1], v[2]], mirQ = (q) => [q[0], -q[1], -q[2], q[3]];
const RA = qz(ARM_A), RAi = qinv(RA); // duruştaki kolun dönüşü: −y → kol yönü

// ───────────────────────── İskeleti çözmek ─────────────────────────
const OWN = new Set(['think', 'facepalm', 'yawn', 'clap', 'laugh', 'shiver', 'hug', 'shrug', 'point', 'wave', 'cheer', 'surprise', 'stretch']); // kolları baştan sona burada kurulan eylemler: film.js'in çizgi karakter kolları karışmaz
const ZERO2 = [0, 0], NONE = [], TWO = new Set(['clap', 'laugh', 'shiver', 'hug', 'shrug', 'think', 'surprise', 'catch', 'take', 'pick', 'put', 'throw', 'give', 'cheer', 'fall', 'stretch', 'dance', 'spin']); // iki elle oynanan eylemler: baston kola asılır
const ZW = 0.15, W_ = {}, G_ = { L: {}, R: {} }, REST_BODY = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], NO_FACE = {};
/**
 * Yürürken kalçanın yüksekliği: bir döngü (iki adım) boyunca bacakların yetiştiği sınır örneklenir, üstüne iki uyumlu (harmonik) yumuşak eğri oturtulur.
 * Sınırın kendisi basışta köşe yapar: diz bir karede açılıp kapanır. Eğri kişiye, adıma ve ayağın duruşuna (pose) bağlıdır. Son hesap saklanır
 * (D.rise): anahtar eğriyi belirleyen her değeri tam taşır, yani sonuç önce hangi pozun uygulandığına bağlı değildir (kare saf kalır).
 */
/** Havadaki bacağın gövdeyi ne kadar serbest bıraktığı: tam adımda bacak değmeden önce dümdüz uzanır; kısa, aceleci adımda eski sınır kalır (diz bir karede açılıp kapanmaz). */
const swingFree = (D, F, pace) => clamp((F / D.leg - 0.7) / 0.2) * (pace == null ? 1 : clamp((9.2 - pace * Math.min(1, D.leg / 0.48)) / 1.6)) * 0.03 * D.H; // pace: adımın hızı (radyan/sn); koşar gibi yürüyende de eski sınır. Kısa bacak aynı yolu daha sık adımla alır: eşik bacak boyuyla ölçeklenir, çocuğun olağan yürüyüşü "acele" sayılmaz
function hipCurve(D, W, foot, limit, pose) {
  const key = `${W.F}|${W.duty}|${W.roll}|${W.hop}|${W.lift}|${W.skew}|${W.bounce}|${W.crouch}|${W.len}|${W.hip}|${W.toe}|${W.heelOff}|${W.early}|${W.pace}|${W.run}|${pose}`; let c = D.rise?.key === key ? D.rise.c : null; if (c) return c;
  const N = 64 /* iki adım: duruşun şaşırtması bir ayağı önde tutar, iki adımın sınırı aynı değildir (yarım döngüyle çözülünce her ikinci adımda eğri gerçek sınırın 1 cm üstünde kalıyor, kalça tek karede ona iniyordu) */, E = new Array(N), g = { L: {}, R: {} }, fr = swingFree(D, W.F, W.pace); for (let i = 0; i < N; i++) { bipedGait((i / N) * 2 * Math.PI, W, g); const l = limit(foot(g.L, 1), 1), r = limit(foot(g.R, -1), -1); E[i] = W.duty >= 0.5 ? Math.min(g.L.stance ? l : l + fr, g.R.stance ? r : r + fr, D.hipY) : Math.min(l, r); }
  // Yürürken sınırı yalnız basan bacak koyar: havadaki bacak değmeden önce dümdüz uzanır, gövde onun üstüne iner (değişe doğru en çok `fall` hızıyla alçalır), ayak düz dizle değer.
  if (W.duty >= 0.5) { const fall = 0.0034 * D.H * Math.min(1, 7 / (W.pace ?? 7)) /* sık adımda (çocuk) bir kare çok örnek eder: düşüş hızı zamana göre sınırlı kalır */; for (let k = 0; k < 2; k++) for (let i = N - 1; i >= 0; i--) E[i] = Math.min(E[i], E[(i + 1) % N] + fall); /* yükseliş de sınırlıdır: arkadaki ayak kalkınca sınır bir örnekte açılıyor, kalça tek karede fırlıyordu (uzun adımlı march: diz sıçrar) */ for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) E[i] = Math.min(E[i], E[(i + N - 1) % N] + fall * 1.15); /* art arda iki dar çukur (öndeki ayak değmeden, arkadaki kalkarken) bir kareden dardır: kalça karelerde zikzak çizer, neredeyse düz bacağın dizi her birinde öne atar. Eğri, altından geçen parabollerin zarfına iner (zamana göre: bir kare ötede en çok 0,0018 H yükselir): çukurlar tek, yumuşak bir vadide birleşir */ }
  // Havada kısa bir an kalan yürüyüşte (zıplayan adım, basış payı < 0,5) sırt aynı zarfla yuvarlanır: arkadaki topuk kalkarken sınır açılıyor, bir kare sonra öne uzanan bacak indiriyordu; kalça tek kare 1 cm fırlıyor, neredeyse düz duran bacağın dizi öne atıyordu. Koşunun kalçası kendi dalgasını çizer.
  if (W.duty >= 0.5 || !W.run) { const spf = (N * (W.pace ?? 7)) / (60 * Math.PI) /* bir karedeki örnek */, kq = (0.0018 * D.H) / (spf * spf), E0 = E.slice(), R = Math.min(N >> 1, Math.ceil(spf * 4)); for (let i = 0; i < N; i++) for (let j = -R; j <= R; j++) E[i] = Math.min(E[i], E0[(i + j + N) % N] + kq * j * j); }
  // Sınırın köşesi (ayağın yere değdiği an) yuvarlanır; taşan pay yalnız köşenin çevresinde düşülür, eğri başka yerde sınıra yakın kalır: basan bacak geçişte dümdüz olur, diz yalnız yük binerken kırılır.
  // İki uyumlu eğri köşede taştığı için bütün eğriyi indiriyordu: iki diz de adım boyunca bükük, çökük bir yürüyüş.
  const blur = (A) => A.map((_, i) => (A[(i + N - 2) % N] + 4 * A[(i + N - 1) % N] + 6 * A[i] + 4 * A[(i + 1) % N] + A[(i + 2) % N]) / 16);
  const S = W.duty >= 0.5 ? E.map((v, i) => 0.25 * E[(i + N - 1) % N] + 0.5 * v + 0.25 * E[(i + 1) % N]) : blur(E), /* yürüyüşte köşe dar yuvarlanır: bacak düz iner, yük binerken dizi `dyR` kırar */ X = S.map((v, i) => Math.max(0, v - E[i])), Y = blur(X.map((_, i) => Math.max(X[(i + N - 1) % N], X[i], X[(i + 1) % N])));
  let over = 0; for (let i = 0; i < N; i++) over = Math.max(over, S[i] - Y[i] - E[i]); c = S.map((v, i) => v - Y[i] - over - (0.0001 + 0.0015 * D.k) * D.H); D.rise = { key, c, E }; return c;
}
/**
 * İnsanın tam adımı: ölçülmüş yürüyüşün (yan görünüş, düz zeminde rahat hız) diz ve uyluk eğrileri. Yay: bir bacağın döngüsü, 0 topuğun değdiği an, 0,6 parmağın kalktığı an.
 * Kalçanın yüksekliği basan bacağın dizinden, arkada kalan ayağın topuğu bacağın boyundan, havadaki ayağın yeri uyluk ile dizin açısından çıkar: üçü aynı eğriden geldiği için
 * birbirini çekmez. (Eskiden kalçayı iki bacağın sınırı, topuğu ayrı bir eğri belirliyordu: kalça basışta tek karede 2 cm çöküyor, iten diz 32° → 23° → 41° gidip geliyor,
 * bilek parmak kalkarken tek karede 9 cm geri sıçrıyordu.) Döner: { Y: kalçanın yüksekliği (yarım döngü), d, h, r: ayağın yeri ve eğimi (tam döngü) }.
 */
/** Salınımın biçimi: tam adımla çözülen tarzlar. knee: dizin en bükük hâli [yeri, derece], thigh: uyluğun en öne kalktığı hâl [yeri, derece], reach: basmadan önce dizin açıldığı yer. Uygun adımda uyluk yataya yakın kalkar, baldır altında sarkar. */
const STRIDES = new Map([[GAITS.walk, {}], [GAITS.march, { knee: [0.75, 92], thigh: [0.80, 68] }], [GAITS.stomp, { knee: [0.745, 80], thigh: [0.80, 46] }]]);
/** Yolun ilk ve son yarım salınımında ayağın kalkma payı (0–1). o: bacağın döngüdeki payı. */
function edgeSwing(ph, span, b, o) {
  const at = (x) => x / (2 * Math.PI) + b / 2 + o, q = at(ph), q0 = at(span[0]), q1 = at(span[1]), n0 = Math.floor(q0 + 1e-6), n1 = Math.floor(q1 + 1e-6); let k = 1;
  if (q0 - n0 >= b && q < n0 + 1) k *= ss(0, 0.9, (q - q0) / (n0 + 1 - q0)); if (q1 - n1 >= b && q > n1 + b) k *= 1 - ss(0.45, 1, (q - n1 - b) / (q1 - n1 - b)); return k;
}
const KNEE = [[0, 7], [0.05, 12], [0.11, 17], [0.16, 15.5], [0.22, 11], [0.30, 2.5], [0.38, 1], [0.45, 4], [0.50, 10], [0.54, 19], [0.57, 27]], OFF = 0.57 /* parmak kökünün yerden koptuğu an */, RAD = Math.PI / 180, NS = 120;
const spline = (P, x) => { let i = 0; while (i < P.length - 2 && x > P[i + 1][0]) i++; const sl = (j) => (j <= 0 ? (P[1][1] - P[0][1]) / (P[1][0] - P[0][0]) : j >= P.length - 1 ? (P[j][1] - P[j - 1][1]) / (P[j][0] - P[j - 1][0]) : (P[j + 1][1] - P[j - 1][1]) / (P[j + 1][0] - P[j - 1][0])), h = P[i + 1][0] - P[i][0]; return herm((x - P[i][0]) / h, P[i][1], sl(i) * h, P[i + 1][1], sl(i + 1) * h); };
const herm = (t, a, va, b, vb) => { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * va + (3 * t2 - 2 * t3) * b + (t3 - t2) * vb; };
const track = (N, x) => { let i = 0; while (i < N.length - 2 && x > N[i + 1][0]) i++; const h = N[i + 1][0] - N[i][0]; return herm((x - N[i][0]) / h, N[i][1], N[i][2] * h, N[i + 1][1], N[i + 1][2] * h); }; // düğüm: [yer, değer, eğim]
function strideOf(D, F, b, style = {}) {
  const key = `${F}|${b}|${style.knee ?? ''}`, memo = (D.strides ??= new Map()); let S = memo.get(key); if (S) return S; if (memo.size > 24) memo.clear();
  const H = D.H, l = D.leg, old = D.stoop ? 1 : 0, dx = 0.026 * H, zR = ZW * F, TOE = [0.012 * H, 0.062 * H], HEEL = [0, -0.036 * H], AN = [D.ankY, D.an[2]];
  const knee = (c) => (spline(KNEE, c) + old * (3 + 2 * Math.sin(Math.PI * Math.min(1, c / 0.5)))) * RAD, reach = (K) => Math.sqrt((2 * l * Math.cos(K / 2)) ** 2 - dx * dx), uc = (c) => (c < b ? (c / b) * 0.6 : 0.6 + ((c - b) / (1 - b)) * 0.4), cu = (u) => (u < 0.6 ? (u / 0.6) * b : b + ((u - 0.6) / 0.4) * (1 - b));
  const dOf = (u) => F * (1 - 2 * u / 0.6), flat = (u) => -0.34 * (1 - ss(0, 0.13, u)); /* topuk ~20° açıyla değer, tabanı döngünün ilk sekizde birinde iner */
  const ank = (d, h, r) => { const pv = r >= 0 ? TOE : HEEL, vy = AN[0] - pv[0], vz = AN[1] - pv[1], c = Math.cos(r), s = Math.sin(r); return [d + pv[1] + vy * s + vz * c, h + pv[0] + vy * c - vz * s]; }; // [z, y]
  const root = (u) => { const a = 2 * Math.PI * cu(u); const li = 0.052 * Math.cos(a - Math.PI * b + 0.55); return [zR + 0.095 * D.hipX * Math.cos(a), D.hipX * (li + 0.0125 * Math.cos(a - Math.PI * b)) - 0.5 * D.hipX * Math.abs(li)]; }; // kalça ekleminin leğene göre payı: leğenin dönüşü ve yana yatışı (solve ile aynı)
  // Kalçanın yüksekliği: basan bacağın dizinden; topuk kalktıktan sonrası öteki bacağın basışına yumuşak bağlanır, üç uyumlu eğriye oturur (köşesiz).
  const N = 48, E = [], yF = (u) => { const [z, y] = ank(dOf(u), 0, flat(u)), q = root(u), L = reach(knee(u)); return y + Math.sqrt(Math.max(0.1 * l * l, L * L - (z - q[0]) ** 2)) - q[1]; }, half = uc(0.5), u1 = 0.30, e = 0.004;
  for (let i = 0; i < N; i++) { const u = uc((i / N) * 0.5); E.push(u <= u1 ? yF(u) : track([[u1, yF(u1), Math.max((yF(u1) - yF(u1 - e)) / e, (1.3 * (yF(0) - yF(u1))) / (half - u1))], [half, yF(0) - 0.0015 * H, 0]], u)); }
  const co = [[0, 0], [0, 0], [0, 0], [0, 0]]; for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = (2 * Math.PI * i * k) / N, m = (k ? 2 : 1) / N; co[k][0] += m * E[i] * Math.cos(a); co[k][1] += m * E[i] * Math.sin(a); }
  const Yc = (c) => { let y = 0; for (let k = 0; k < 4; k++) y += co[k][0] * Math.cos(4 * Math.PI * c * k) + co[k][1] * Math.sin(4 * Math.PI * c * k); return y; };
  // Basan ayağın eğimi: önce topuktan iner; arkada kalınca topuk, dizin o andaki açısının istediği kadar kalkar (parmak kökü yerinde).
  const lift = (u) => { const q = root(u), ry = Yc(cu(u)) + q[1], Pz = dOf(u) + TOE[1] - q[0], Py = TOE[0] - ry, vy = AN[0] - TOE[0], vz = AN[1] - TOE[1], L = reach(knee(u)), A = Pz * vz + Py * vy, B2 = Pz * vy - Py * vz, R = Math.hypot(A, B2), m = (L * L - Pz * Pz - Py * Py - vy * vy - vz * vz) / 2; return Math.atan2(B2, A) + Math.acos(clamp(m / R, -1, 1)); };
  const rho = (u) => { const f = flat(u); if (u < 0.2) return f; const v = lift(u), k = 0.02; return f + (v + Math.sqrt(v * v + k * k)) / 2 * ss(0.2, 0.34, u); }; // köşesiz: max(0, v)
  const legAt = (u) => { const r = rho(u), [z, y] = ank(dOf(u), 0, r), q = root(u), ry = Yc(cu(u)) + q[1], vz = z - q[0], vy = ry - y, L = Math.min(Math.hypot(vz, vy), 1.9999 * l), K = 2 * Math.acos(L / (2 * l)); return { r, K, th: Math.atan2(vz, vy) + K / 2 }; };
  const T0 = legAt(OFF), Tm = legAt(OFF - 0.008), T1 = legAt(0), Tp = legAt(0.008), v = (a, b2, k) => (b2[k] - a[k]) / 0.008, pk = (D.stoop ? 53 : 60) * RAD;
  const hiK = style.knee, hiT = style.thigh, nK = hiK ? [[OFF, T0.K, clamp(v(Tm, T0, 'K'), 3, 6.5)], [hiK[0], hiK[1] * RAD, 0], [0.92, 0.42, -4.6], [0.99, Math.max(0.13, T1.K), 0], [1, T1.K, 0]] : [[OFF, T0.K, clamp(v(Tm, T0, 'K'), 3, 6.5)], [0.72, Math.max(pk, T0.K + 0.2), 0], [0.90, 0.33, -5.2], [0.975, Math.max(0.10, T1.K * 0.8), 0], [1, T1.K, 0.6]], nT = hiT ? [[OFF, T0.th, Math.max(1, v(Tm, T0, 'th'))], [hiT[0], hiT[1] * RAD, 0], [1, T1.th, -0.3]] : [[OFF, T0.th, Math.max(1, v(Tm, T0, 'th'))], [0.86, T1.th + 0.10, 0], [1, T1.th, -0.3]], nR = [[OFF, T0.r, clamp(v(Tm, T0, 'r'), 0, 6)], [0.615, T0.r + 0.09, 0], [0.80, 0.18, -4.2], [0.93, -0.32, -0.6], [1, -0.34, 0]];
  S = { Y: [], d: [], h: [], r: [] }; for (let i = 0; i < N; i++) S.Y.push(Yc((i / N) * 0.5));
  for (let i = 0; i < NS; i++) { const u = uc(i / NS); if (u < OFF) { S.d.push(dOf(u)); S.h.push(0); S.r.push(rho(u)); continue; }
    const K = track(nK, u), th = track(nT, u), r = track(nR, u), q = root(u), z = q[0] + l * (Math.sin(th) + Math.sin(th - K)), y0 = Yc(cu(u)) + q[1] - l * (Math.cos(th) + Math.cos(th - K)), toeY = y0 - D.ankY * Math.cos(r) + (r > 0 ? -0.090 * H * Math.sin(r) : 0.030 * H * Math.sin(r)) /* burnun ya da topuğun yerden yüksekliği */, need = 0.007 * H * Math.sin(Math.PI * clamp((u - OFF) / (1 - OFF))) - toeY, y = y0 + 0.5 * (need + Math.sqrt(need * need + 1.6e-5 * H * H)), [az, ay] = ank(0, 0, r); S.d.push(z - az); S.h.push(y - ay); S.r.push(r); }
  memo.set(key, S); return S;
}
const ringAt = (A, x) => { const n = A.length, u = (((x % 1) + 1) % 1) * n, i = Math.floor(u) % n, t = u - Math.floor(u), b = A[i], d = A[(i + 1) % n]; const a = A[(i + n - 1) % n], e = A[(i + 2) % n]; return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a))); };
const hipAt = (c, ph) => { const N = c.length, u = (((ph / (2 * Math.PI)) % 1) + 1) % 1 * N, i = Math.floor(u) % N, t = u - Math.floor(u), a = c[(i + N - 1) % N], b = c[i], d = c[(i + 1) % N], e = c[(i + 2) % N]; return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a))); }; // döngüyle dönen (2π) örnekler arasında yumuşak geçiş
/** Tutulan eşyanın yarı eni. HOLD_UP: tutma noktasının üstünde kalan boy (yarı ene oranla): büyük eşya yüzü örtmez. */
const HOLD_R = { ball: 0.30, gift: 0.30, cake: 0.34, book: 0.34, tray: 0.44, plate: 0.29, bowl: 0.24, toy: 0.16, apple: 0.13, carrot: 0.12, bone: 0.15, fish: 0.15, cup: 0.12 }, HOLD_UP = { cake: 1.2, gift: 1.45, tray: 0.2, plate: 0.2, bowl: 0.4, book: 0.7, toy: 1.6 }, FLAT = new Set(['cake', 'tray', 'plate', 'bowl']);
/**
 * Tek elle (sağ) kavranan küçük eşya. r: kavranan yerin yarıçapı, at: elin eşyanın ortasından uzaklığı (x), palm ve dir: avucun baktığı yön ve parmak yönü (göğüs uzayı, sağ el),
 * eat: yerken aynı ikili. Çubuk (havuç, kemik, balık) yumruğun içinden geçer, top avuçta durur, bardak yandan sarılır.
 */
const STICK = { palm: [0, -0.70, 0.70], dir: [0.10, 0.70, 0.70], along: 0.58 };
/** Tek elde (sağ) tutulan eşyalar ve tutuşları. */
export const GRIP = {
  apple: { r: 0.205, at: 0, palm: [0.45, 0.55, 0.70], dir: [0.45, 0.75, -0.55], along: 0.62, eat: { palm: [0.50, 0.25, -0.85], dir: [0.45, 0.85, 0.50] } },
  carrot: { r: 0.078, at: -0.16, ...STICK }, bone: { r: 0.052, at: -0.09, ...STICK }, fish: { r: 0.125, at: -0.06, palm: [0.05, 0.92, -0.38], dir: [0.16, 0.28, 0.95], along: 0.56, eat: { palm: [0, 0.60, -0.80], dir: [0.15, 0.80, 0.58] } },
  cup: { r: 0.120, at: 0, up: -0.10 /* el bardağın gövdesini tutar: başparmak ağzına yatmaz */, top: false, palm: [1, 0, 0.10], dir: [-0.10, 0.12, 1], along: 0.60, eat: { palm: [0.98, 0.02, -0.20], dir: [0.20, 0.62, 0.76] } }, // içerken el bardağın yanında kalır: yüz ve bardak görünür, dirsek aşağıdadır
  // Yüzü tutana dönük duranlar arkadan; saplılar yandan; kulplular üstten kavranır. hold: elin yeri (H oranı: [x, göğse göre yükseklik, öne]).
  phone: { r: 0.016, curl: 0.80 /* yassı eşya yumruğa sıkılmaz: parmaklar arkasına yatar, uçları kenarı tutar */, at: 0, palm: [0.25, 0.42, -0.87], dir: [0.42, 0.82, 0.38], along: 0.62, hold: [-0.030, 0.000, 0.135] }, letter: { r: 0.010, curl: 0.70, at: -0.10, palm: [0.30, 0.42, -0.85], dir: [0.55, 0.74, 0.38], along: 0.66, hold: [-0.030, -0.010, 0.135] },
  key: { r: 0.018, at: 0, palm: [0.80, -0.55, 0.10], dir: [0.10, 0.20, 0.97], along: 0.62, hold: [-0.045, -0.030, 0.130] }, flower: { r: 0.022, at: 0, top: false, palm: [1, 0, 0.10], dir: [-0.10, 0.12, 1], along: 0.58, hold: [-0.030, -0.030, 0.115] }, bouquet: { r: 0.075, at: 0, top: false, palm: [1, 0, 0.10], dir: [-0.10, 0.12, 1], along: 0.58, hold: [-0.015, -0.050, 0.135] },
  bag: { r: 0.022, at: 0, palm: [1, -0.05, 0.05], dir: [0.05, -1, 0.05], along: 0.72, hold: [-0.10, -0.12, 0.10], hang: true }, lantern: { r: 0.014, at: 0, palm: [0.15, -0.97, 0.10], dir: [0.10, -0.12, 0.98], along: 0.60, hold: [-0.105, -0.075, 0.120] },
};
/** Kavranan eşyanın hedef yeri (gövde uzayı). */
const gripAt = (D, kind, mode, both, r, eat, cv, hv, scale, tip = 0, sit = 0) => {
  const G = GRIP[kind], O = G.hold, H = D.H; let k;
  if (mode === 'carry') k = cv([0, D.wY + 0.10 * H, D.cd + 0.13 * H]);
  else if (G.hang && sit < 0.5) k = [-(D.pw + 0.050 * H + (D.armOut ? 0.03 * H : 0)), D.hipY - 0.050 * H, 0.030 * H]; // çanta: kol yanda sarkar
  else if (O) k = cv([O[0] * H, D.cY + O[1] * H, D.cd + O[2] * H]);
  else { k = holdAt(D, 'hands', both, r, 0, cv, hv, kind); const o = cv([0, 0, 0]), q = cv([-0.045 * H, 0, 0]); k = k.map((v, i) => v + q[i] - o[i]); }
  if (eat <= 0) return k;
  const [my, mz] = D.mouth ?? [-0.30, 0.40], s = scale / D.hh, c = Math.cos(tip), n = Math.sin(tip);
  return mix3(k, kind === 'cup' ? hv([0, my - 0.008 - (0.17 * c - 0.128 * n) * s, mz - 0.012 + (0.17 * n + 0.128 * c) * s]) : hv([kind === 'carrot' || kind === 'fish' ? -0.20 * s : 0, -0.36, 0.47]), eat); // bardağın yakın kenarı dudaktadır; yatarken kenar yerinde kalır
};
/**
 * Poz → kemikler (gövde uzayında) ve ek bilgiler. Saf. D: bodyDims, p: film.js'in pozu, st: { headR }.
 * Döner: { B: kemikler, head: { q, p }, fingers: [sol, sağ], y0, tilt, hold: eşya noktaları, legs }.
 */
export function solve(D, p, bones) {
  const H = D.H, wk = p.walk ?? {}, w = wk.amount ?? 0, sit = clamp(p.sit ?? 0), G = GAITS[wk.gait] ?? (wk.run ? GAITS.run : GAITS.walk), S = p.sec, M = p.mind, bd = M?.body ?? REST_BODY, mk = (1 - 0.55 * w) * (D.stoop ? 0.72 : 1), br = (p.breath ?? 0) + (M?.breath ?? 0), who = D.who ?? PLAIN, act = p.act, env = act?.env ?? 0, aT = act?.type, hs = H / 2.2;
  // Oynanan hareketler (person-move.js): biten hareketin kolu inerken sıradaki başlar. Gövde, omuz, ağırlık ve baş harekete katılır.
  const lie0 = clamp(p.lie ?? 0), tail = D.aid === 'cane' ? 0 : 1, plays = []; for (const x of tail && p.after ? [p.after, act] : [act]) if (x && OWN.has(x.type) && x.type !== 'hug') plays.push(playOf(x, p.time ?? 0, who, tail));
  const armSide = (q) => (D.aid === 'cane' ? 1 : (q.arm ? q.arm === 'L' : q.type === 'wave') ? 1 : -1), Q = quietBody(), playK = plays.reduce((v, q) => Math.max(v, q.K[0]), 0), busyEnv = (act && !OWN.has(aT)) || aT === 'hug' ? Math.max(env, playK) : playK; if (plays.length) { const me = actorOf(who, clamp(D.k ?? 0), D.stoop ? 1 : 0, M?.mood); for (const q of plays) joinBody(Q, q, armSide(q), me); }
  { const hd = p.hold ? clamp(p.hold.k ?? 1) : 0, fr = (1 - Math.max(hd, clamp(p.armLock ?? 0), clamp(p.armLockL ?? 0))) * (1 - busyEnv) * (1 - lie0) * (1 - 0.6 * w); if (M && fr > 0) for (const g of M.gest) joinTalk(Q, D.aid === 'cane' ? { ...g, side: 0 } : g, g.e * fr, M.loud ?? 0); }
  const wgt = clamp((p.weight ?? 0) * bd[10] + (Q.x + Q.st * Math.tanh(4 * (p.weight ?? 0))) * (1 - w), -1.25, 1.25) * (1 - sit);
  const sq = p.squash ?? 1, hugs = aT === 'hug' && act.hug ? env * (1 - sit) : 0, hgS = act?.hug?.side ?? 1, letGo = aT === 'give' || aT === 'put' ? 1 - ss(0.66, 0.99, act.u) : 1, M1 = act?.reach, hg = aT === 'hug' ? act.hug : null, kn = Math.max((p.kneel ?? 0) * (1 - sit), hg?.kneel ? ss(0.10, 0.42, act.u) * (1 - ss(0.70, 0.96, act.u)) * (1 - sit) : 0), hr = (hg?.h ?? H) / (H * lerp(1, 0.755, kn)), hugK = aT === 'hug' ? env : 0, bow = (p.stoop ?? 0) + (hg?.neck ? 0.55 * hugs * ss(0.75, 0.35, hg.neck[1] / H) : Math.max(hugs * (hg?.kneel ? 0.5 * ss(0.90, 0.62, hr) : ss(0.92, 0.66, hr)), hugs * (hg?.sat ?? 0) * (0.30 + 0.55 * ss(1, 0.72, hr)))), up2 = hugs * ss(1.15, 1.55, hr) * (hg?.toon ? 0.4 : 1), cr = 0.24 * (bd[5] * mk + Q.kn) * (1 - sit) + 0.34 * bow * (1 - 0.6 * (hg?.sat ?? 0)) + (p.crouch ?? 0) * 0.42 + clamp(1 - sq, 0, 0.4) * 0.75, tuck = (p.tuck ?? 0) * (1 - sit), toes = (p.toes ?? 0) * (1 - sit);
  // Büyük eğilmeler (düşme) bütün gövdeyi devirir; küçükler omurgaya dağılır.
  const wl = wk.lean ?? 0, lean = (p.lean ?? 0) - wl, sl = clamp(lean, -0.32, 0.75) + (aT === 'bow' ? lean * 0.9 : 0), rigX = lean - clamp(lean, -0.32, 0.75), st = clamp(p.tilt ?? 0, -0.26, 0.26), rigZ = (p.tilt ?? 0) - st + (1.40 - (p.rise ?? 0)) * ss(0.30, 1, clamp(p.lie ?? 0)), down = Math.max(Math.abs(Math.sin(rigX)), Math.abs(Math.sin(rigZ)));

  // ── Bacaklar ──
  let skipQ = 0, nat = 0, natY = 0, L = null, R = null, dl = 0, dls = 0, air = 0, stepYaw = 0, dyR = 0, list = 0;
  const yaw = p.rotY ?? 0, ph = wk.phase ?? 0;
  if (w > 0 && wk.F != null) {
    W_.F = wk.F; W_.duty = wk.duty ?? 0.5; W_.lift = G.lift * (G === GAITS.march ? 2.1 : 1) /* uygun adım: uyluk yataya yakın kalkar */ * w * ss(0.1, 0.7, w) * hs * (1 + 0.55 * (wk.run ? 1 : 0)) * (D.stoop ? 0.75 : 1); W_.roll = (G.roll >= 0 ? Math.max(G.roll, 0.5) : G.roll) /* üzgün ve yorgun insan da topuktan basıp parmaktan kalkar, yalnız azıcık: düz tabanla sürüyünce bacak yetmiyor, diz adım boyunca 30–50° bükük kalıyordu */ * w; W_.skew = wk.run ? 0.5 : 1.9; W_.hop = G.hop * w * hs * (D.stoop ? 0.35 : 0.8); W_.bounce = G.bounce; W_.crouch = G.crouch; W_.len = D.leg; W_.hip = 0.036 * H; W_.pace = wk.pace; W_.run = !!wk.run; { const k = (1 - (wk.soft ?? 0)) * clamp((wk.F / D.leg - 0.5) / 0.3); W_.toe = 0.5 + 0.35 * k; W_.heelOff = 0.7 - 0.15 * k; W_.early = wk.run ? 0 : k; if (G === GAITS.run) { W_.toe = 2.0; W_.heelOff = 0.45; } /* koşan, parmak ucundan iter: arkadaki ayağın topuğu çok kalkar, kalça itişte çökmez */ } /* tam adımda topuk erken ve çok kalkar; yer düzelten küçük adımda eskisi gibi */
    bipedGait(ph, W_, G_); L = G_.L; R = G_.R; air = W_.hop * G_.air;
    const style = STRIDES.get(G); // tam adımda döngü ölçülmüş insan eğrilerinden gelir (strideOf); küçük adımda, yola çıkarken ve dururken eski döngüye söner
    nat = style && !wk.feet && !(D.tod && G === GAITS.walk) && W_.duty >= 0.5 ? (G === GAITS.walk ? W_.early : (1 - (wk.soft ?? 0)) * clamp((wk.F / D.leg - 0.15) / 0.2)) * (G === GAITS.walk ? ss(0.35, 1, w) : ss(0, 0.5, w)) * (1 - sit) * (wk.span ? clamp((wk.span[1] - wk.span[0]) / Math.PI - 2) : 1) : 0;
    if (nat > 0) { const S = strideOf(D, wk.F, W_.duty, style), c = ph / (2 * Math.PI) + W_.duty / 2; for (const [g, o] of [[L, 0], [R, 0.5]]) { g.d = lerp(g.d, ringAt(S.d, c + o), nat); g.h = lerp(g.h, ringAt(S.h, c + o), nat); g.rho = lerp(g.rho, ringAt(S.r, c + o), nat); } natY = ringAt(S.Y, 2 * c); }
    if (G === GAITS.skip && !wk.feet) { const h = (D.stoop ? 0.028 : 0.064 + 0.018 * D.k) * H; skipQ = ss(1.25, 1.7, ((wk.F / W_.duty) * (wk.over ?? 1)) / (2 * D.leg)) /* hızlı sekme: adım bacağın bir buçuk katını aşar */; nat = ss(0, 0.5, w) * (1 - sit); skipGait(ph, { S: (wk.F / W_.duty) * (wk.over ?? 1), len: 2 * D.leg, hop: h, dip: 0.027 * H, ext: (D.stoop ? 0.012 : 0.024) * H * (1 - skipQ * clamp(wk.span ? (wk.span[1] - wk.span[0]) / Math.PI - 1 : 1) /* tek adımda tam yükselir */) /* kısa basışta kalça o kadar yükselmez: itiş bir buçuk karede diz kilitletmesin */, span: wk.span, soft: skipQ }, G_); natY = D.hipY - 0.006 * H + G_.dy; air = 0; skipQ *= nat; }
    else if (wk.span && !wk.feet) for (const [g, o] of [[L, 0], [R, 0.5]]) { const k = edgeSwing(ph, wk.span, W_.duty, o); if (!g.stance) { g.h *= k; g.rho *= k; g.d *= k; } } // yola çıkarken havadaki ayak yerden kalkar, varışta yere iner (döngü salınımın ortasında başlar ve biter: ayak bir karede tepede beliriyordu)
    if (wk.feet) { L = wk.feet.L; R = wk.feet.R; air = 0; } // yerinden atılan tek adım (sokulma): ayakların yeri döngüden değil, açık adım planından gelir (film.js → stepFeet)
    { const raw = Math.atan2(Math.sin((wk.dir ?? 0) - yaw), Math.cos((wk.dir ?? 0) - yaw)), al = wk.feet ? 0 : 1 - ss(0.35, 0.9, Math.abs(raw)); dl = raw * al * Math.min(1, w * 5); dls = raw * (1 - al); } // dls: yana adım (okşarken sokulma). Ayaklar ve dizler gövdenin baktığı yönde, duruş genişliği yerinde kalır; yalnız adımın yolu yana gider. Yürüyüş sönerken yön sönmez: basan ayak yerinde dönüp topuğu sıçramaz
    stepYaw = clamp((L.d - R.d) / (2 * Math.max(0.05, wk.F))) * 1; { const x = clamp((L.d - R.d) / (2 * Math.max(0.05, wk.F)), -1, 1); stepYaw = x * (1.5 - 0.5 * x * x) * w * clamp(wk.F / (0.5 * D.leg)); } /* uçta yumuşak döner (köşe yok); yerinde dönüşün küçük adımında kalça savrulmaz */ if (nat > 0) stepYaw = lerp(stepYaw, Math.cos(ph + Math.PI * W_.duty), nat); if (G === GAITS.skip) stepYaw = Math.sin(ph) * 1.1 * w; list = (G === GAITS.walk && !D.tod ? 0.064 : 0.052 + 0.045 * D.tod) * Math.cos(ph + 0.55) * w * clamp(G.sway / 0.035, 0.5, 1.5) * clamp(wk.F / (0.5 * D.leg)) * (D.stoop ? 0.7 : 1); /* leğen, havadaki bacağın yanına düşer (en çok yük bindikten hemen sonra) */ dyR = -((wk.run || wk.feet ? 1.7 : 0.6) + (wk.run || wk.feet /* yerinden atılan tek adımın döngüsü yok */ ? 0 : 0.3 /* 3,74 idi: adım uzayınca yük binerken diz 35° kırılıyordu (gerçekte ~18°) */ * clamp(2 * G.roll - 1) /* topuktan basıp yuvarlanan tarzlarda */ / (Math.max(0.5, G.bounce) * (1 + 0.5 * D.k)))) /* yük binerken diz ~12° kırılır, basış ortasında yeniden uzar (dümdüz bacakla basıp geçmez); pay yaylanan tarzda ve çocukta büyümez */ * ss(0.03, 0.24, G_.sigma) * (1 - ss(0.24, 0.58, G_.sigma)) * w; /* yük binerken diz kırılır: ayak düz dizle değer, gövde değişten hemen sonra en alttadır */
  } else if (w > 0) { const d = Math.sin(ph) * 0.3 * w * hs; L = { d: -d, h: Math.max(0, Math.cos(ph)) * 0.08 * w * hs, rho: 0 }; R = { d, h: Math.max(0, -Math.cos(ph)) * 0.08 * w * hs, rho: 0 }; }
  // Kısa yer değiştirme (film.js → planFew): ayakların yeri takvimden gelir. fs: ayağın duruştaki yerinden kayması [yana, öne], fk: havadaki ayağın yüksekliği (0–1), fe: adımın payı.
  const fewW = (1 - sit) * (wk.feet ? 1 : 1 - w), fs = wk.turn?.s?.map((v) => [v[0] * fewW, v[1] * fewW]), fk = fs ? [0, 1].map((i) => { const u = wk.turn.u[i]; return u < 0 ? 0 : fewW * clamp(wk.turn.m[i] / (0.16 * H)) * Math.pow(Math.sin(Math.PI * u), 1.3) * (1.25 - 0.5 * u); }) : [0, 0], fe = fs ? ss(0, 0.16 * H, Math.max(Math.hypot(...fs[0]), Math.hypot(...fs[1]))) : 0, fw = fs ? clamp((fs[0][1] - fs[1][1]) / (0.36 * H), -1, 1) : 0;
  if (fs) stepYaw += 0.8 * fw;
  const gv = p.groove ?? 0, pvt = p.pivot ?? 0 /* gv: dansta ayak yana açılır, pvt: tek ayakta dönüşte boştaki ayak bilekte çekilidir, basan ayak eksene gelir */;
  const id = D.idle, tm = p.time ?? 0, still = (1 - w) * (1 - sit), sway1 = Math.sin(tm * 0.83 + id.ph) + 0.6 * Math.sin(tm * 1.37 + id.ph * 2.3), wvP = plays.find((q) => q.type === 'wave'), wvS = wvP ? armSide(wvP) : 1, wvE = wvP ? wvP.b : 0, wv = wvE * (1 - sit), wvO = wvE * (wvP ? Math.sin(wvP.tau / wvP.len * Math.PI * 7 - 0.9) : 0), /* el sallayan: ağırlık öteki ayağa geçer, o omuz yükselir, gövde elin gidiş gelişine az gecikmeyle eşlik eder (kol tek başına sallanmaz) */ hx = 0.041 * H * wgt * (1 + 0.35 * gv) * (1 - 0.8 * pvt) - wvS * 0.016 * H * wv + 0.0016 * H * (1 + 0.8 * D.k) * sway1 * still, sway = G.sway * who.sway * (0.85 + 1.2 * D.tod) * hs * Math.cos(ph) * Math.max(ss(0, 0.6, w), 1.1 * (wk.pre ?? 0) * (1 - sit)) * (1 + 2.4 * w * (1 - w)), /* pre: film, adımdan az önce haber verir */ /* ilk adımdan önce (ve son adımdan sonra) ağırlık basan ayağa geçer: yana kayma ayağın kalkmasından önce gelir */ footOut = 0.10 * (1 - w) + 0.10 + 0.12 * D.tod /* yürürken ayak ucu ~6° dışa bakar */, cs = Math.cos(dl), sn = Math.sin(dl);
  // Yürüyüş izi: yürüyen, ayaklarını kalça eklemlerinin altına değil orta çizgiye yakın basar (iki ray üstünde yürümez). Ayak, duruş genişliğinden ize yalnız
  // havadayken geçer (ilk kalkışında içe, son adımında dışa): yerdeki ayak yana kaymaz. Küçük çocuk, yaşlı, göbekli ve sallanan yürüyüş geniş basar; koşan daha dar.
  const narK = wk.span && wk.F != null && !wk.feet && G !== GAITS.skip ? (wk.run ? 0.42 : 0.30) * (1 - D.tod) * (D.stoop ? 0.6 : 1) * (1 - 0.45 * clamp(D.bel)) * clamp(1.5 - G.sway / 0.07, 0.35, 1) * clamp(wk.F / (0.3 * D.leg)) : 0;
  const narrow = (s) => { if (!narK) return 0; const b = wk.duty ?? 0.5 /* W_ ortak karalama: yürüyüş ağırlığı 0 iken yazılmaz, bir önce çözülen bedenin değeri kalır (kare, çizim sırasına bağlı olurdu) */, o = b / 2 + (s > 0 ? 0 : 0.5), T2 = 2 * Math.PI, q = ph / T2 + o, q0 = wk.span[0] / T2 + o, qn = wk.span[1] / T2 + o, f0 = q0 - Math.floor(q0 + 1e-6), fn = qn - Math.floor(qn + 1e-6), st0 = f0 < b - 1e-6, stn = fn < b - 1e-6;
    const a0 = st0 ? Math.floor(q0 + 1e-6) + b : q0, a1 = Math.floor(q0 + 1e-6) + 1, e1 = stn ? Math.floor(qn + 1e-6) : qn, e0 = stn ? e1 - (1 - b) : Math.floor(qn + 1e-6) + b;
    return Math.min(a1 > a0 + 1e-6 ? ss(a0, a1, q) : 1, e1 > e0 + 1e-6 ? 1 - ss(e0, e1, q) : 1); };
  /* Boştaki ayak (rahat duruş): ağırlık öteki bacağa geçince yerden az kalkıp öne ve dışa basar, diz gevşer; ağırlık dönmeden önce yerine gelir. Yer değiştirirken havadadır, yerde kaymaz. */
  const ease = (1 - kn) * (1 - sit) * (1 - tuck) * (1 - clamp(p.lie ?? 0)) * (1 - w) * (p.loose ?? 1), looseOf = (s) => { const q = clamp((-s * clamp((p.weight ?? 0) * bd[10], -1, 1) - 0.06 * (1 - gv)) / (0.56 + 0.40 * gv)); return q * q * (3 - 2 * q) * ease; }, LO = [looseOf(1), looseOf(-1)];
  const natK = narK && G === GAITS.walk && !D.tod ? clamp((wk.F / D.leg - 0.5) / 0.3) * (1 - (wk.soft ?? 0)) * clamp((wk.span[1] - wk.span[0]) / Math.PI - 2) : 0, tn = wk.turn, tw = clamp(1 - 4 * w) ** 2, /* yürüyüş başlarken dönüş adımı yarıda kalır: ayak kalkmaz, basarken döner; yoksa iki ayak birden kalkar ve diz sıçrar */ cv0 = clamp(wk.curve ?? 0, -2.5, 2.5) * w, fewRho = (i) => { const u = wk.turn.u[i], back = ss(0.05 * H, 0.26 * H, -fs[i][1]); return 0.85 * back * (u < 0 ? 1 : 1 - ss(0.25, 0.6, u) * (1 - ss(0.62, 1, u)) /* geriye basan ayak parmak köküne iner, topuğu sonra gelir */) - (u < 0 ? 0 : 0.28 * clamp(wk.turn.m[i] / (0.3 * H)) * Math.sin(Math.PI * clamp((u - 0.35) / 0.65)) * ss(-0.1 * H, 0.15 * H, fs[i][1])) * fewW; }, /* geride kalan ayağın topuğu kalkar, öne basan ayak topuğuyla iner */ foot0 = (g, s, w1 = w, ex = 0, lo = LO[s > 0 ? 0 : 1]) => { // ayak: bilek yeri ve dönüşü. Topuk kalkıkken parmak kökünden, inerken topuktan döner. ex: topuğun ek kalkışı (aşağıda, arkadaki bacağın dizi için)
    const rho = (g?.rho ?? 0) * (1 - sit) + ex + (tn ? 0.12 * tn.k[s > 0 ? 0 : 1] * (1 - sit) * tw : 0) + 0.5 * toes + (s > 0 ? 0.5 : 0.75) * tuck + (fs ? fewRho(s > 0 ? 0 : 1) : 0), h = (g?.h ?? 0) + 0.034 * H * Math.max(0.5, G.lift / 0.1) ** 0.6 * fk[s > 0 ? 0 : 1] + tuck * 0.10 * H * (s > 0 ? 1 : 0.8) + (0.044 + 0.012 * gv) * H * lo * (1 - lo) * (1 + 0.4 * D.k) + 0.13 * H * lo * pvt, d = lo * lerp(id.out[0], 0.01, Math.max(gv, pvt)) * H - 0.03 * H * lo * pvt + (g?.d ?? 0) + s * id.step * H * (1 + 0.3 * still) * (wk.F != null ? 1 - sit : still) * (natK ? 1 - natK * narrow(s) : 1) /* duruşun ayak şaşırtması yerdeki ayağı kaydırmasın diye yalnız havadayken söner ve son adımda geri gelir: yürürken bir bacağı uzun, ötekini kısa bırakıyordu (bir diz 4°, öteki 26°) */, tk = tn ? tn.k[s > 0 ? 0 : 1] * (1 - sit) * tw : 0, td = tn ? tn.d[s > 0 ? 0 : 1] * (1 - sit) * (wk.feet ? 1 : 1 - w) : 0, pv = rho >= 0 ? [0, 0.012 * H, 0.062 * H] : [0, 0, -0.036 * H], a = qrot(qx(rho), sub([0, D.ankY, D.an[2]], pv));
    const stance = lerp(D.hipX * (1.06 + who.wide - (D.stoop ? 0.04 : 0.07) * w1 - narK * narrow(s) + D.tod * (0.16 + 0.30 * w1)) * (1 - 0.8 * pvt) + lo * (id.out[1] + 0.055 * gv) * H, D.thX * 1.18, sit), lx = s * stance, z0 = a[2] + pv[2] - tuck * 0.05 * H, y = a[1] + pv[1] + h + 0.006 * H * tk, /* dönerken ayak yerden az kalkar: parmak kökünde döner, diz ~25° bükülür */ bend = cv0 * d, tf = Math.abs(td) < 0.45 ? td : Math.sign(td) * (0.45 + 0.35 * Math.tanh((Math.abs(td) - 0.45) / 0.35)), q = qmul(qy(dl + bend + tf + s * (footOut + who.toe[s > 0 ? 0 : 1] + 0.10 * s * id.turn * still + lo * id.out[2])), qx(rho));
    // Yol kıvrılıyorsa basan ayak yayın üstünde kalır (bend): gövde dönerken yerde kaymaz. Ayakta dönüşte (td) ayak bastığı yönde kalır, sırayla kalkar.
    const gd = dls || wk.feet ? (g?.d ?? 0) : 0, sl2 = lx + 0.5 * bend * d, fw = d - gd - lx * Math.sin(bend), x0 = sl2 * (cs * cs + 0.4 * sn * sn) + sn * fw + (gd && !wk.feet ? Math.sin(dl + dls) * gd : 0), zz = cs * fw - lx * sn * 0.6 + z0 + (gd && !wk.feet ? Math.cos(dl + dls) * gd : 0), gx = wk.feet ? Math.sin(dls) * gd : 0, gz = wk.feet ? Math.cos(dls) * gd : 0 /* açık planlı adımın yolu dünyadadır: ayağın gövdeye göre dönüklüğüyle (td) birlikte dönmez */, ct = Math.cos(td), stn = Math.sin(td), bl = 0.075 * H, psi = dl + bend + tf + s * (footOut + who.toe[s > 0 ? 0 : 1] + 0.10 * s * id.turn * still + lo * id.out[2]), mv = fs ? fs[s > 0 ? 0 : 1] : ZERO2, px = mv[0] + gx + x0 * ct + zz * stn + bl * (stn - Math.sin(tf)), pz = mv[1] + gz + zz * ct - x0 * stn + bl * (ct - Math.cos(tf)); /* basan ayak gövdenin ardında ~45°'den çok kalmaz: parmak kökü yerinde durur, topuk onun çevresinde döner (pivot) */
    return { an: [px, y, pz], q, psi, pv, rho, yaw: tf + bend, toe: rho > 0 ? -rho * clamp(1 - h / (0.03 * H)) : 0 };
  };
  // Basış planı (footwork.js → planSteps; film.js verir): yük taşıyan ayak yerde sabittir. ground: ayağın plansız tabanı [x, y, z, yön]; move: plandaki yere katı taşıma (adımda topuk önce kalkar, sonra iner).
  const PL = p.plan ?? null, mvd = [null, null], ground = (f) => { const e = add(f.an, qrot(f.q, sub(f.pv, [0, D.ankY, D.an[2]]))), c = Math.cos(f.psi), s = Math.sin(f.psi); return [e[0] - s * f.pv[2], e[1] - f.pv[1], e[2] - c * f.pv[2], f.psi]; }, move = (f, i) => {
    const m = mvd[i]; if (!m) return f; const r = qrot(qy(m.yaw), sub(f.an, [m.o[0], 0, m.o[2]])); f.an = [m.o[0] + m.x + r[0], r[1] + m.y, m.o[2] + m.z + r[2]]; f.q = qmul(qy(m.yaw), f.q); f.yaw += clamp(m.yaw, -0.5, 0.5);
    if (m.rx) { const t = m.rx > 0 ? 0.062 * H : -0.036 * H, v = [0, -D.ankY, t - D.an[2]], e = add(f.an, qrot(f.q, v)); f.q = qmul(f.q, qx(m.rx)); f.an = sub(e, qrot(f.q, v)); } return f; };
  const foot = (g, s, w1, ex) => move(foot0(g, s, w1, ex), s > 0 ? 0 : 1);
  const lie = clamp(p.lie ?? 0), seatH = p.seat != null ? p.seat : null, FL = foot0(L, 1), FR = foot0(R, -1), gr = seatH == null ? 1 : clamp(p.bedded ?? 0), seatZ = -0.03 * H * sit * gr, hipSit = lerp((seatH ?? 0) + 0.060 * H * D.w, 0.088 * H * D.w, gr); // gr: yerde oturma payı (yatağın kenarından uzanırken 0 → 1). // seat: oturağın yüksekliği (gövde birimi); yoksa yere oturur
  const kHalf = p.kneelHalf ? p.kneelFoot ?? 1 : 0; // tek dizde öne basan ayak: 1 sol, -1 sağ (hayvanın durmadığı yan; film.js → kneelFoot), 0: iki diz yerde
  if (kn > 0) for (const [f, s, k] of [[FL, 1, ss(0.15, 0.85, kn)], [FR, -1, ss(0, 0.70, kn)]]) { // diz çökme: ayaklar sırayla geriye alınır, dizler yere iner
    f.pv = [0, 0.012 * H, 0.062 * H]; if (!(kHalf && s === kHalf)) f.psi *= 1 - k; /* plan, çöken ayağı parmak kökünden izler */
    if (kHalf && s === kHalf) { f.an = add(mix3(f.an, [s * Math.max(D.thX * 1.35, (p.kneelOut ?? 0) * H) /* ayak, aldığı eşyanın yanına basar */, f.an[1], 0.80 * D.leg], k), [0, 0.03 * H * Math.sin(Math.PI * k), 0]); continue; } // tek diz: sol ayak öne basar, dizi havada kalır; yalnız sağ diz yere iner
    f.an = add(mix3(f.an, [s * D.thX * 1.14, 0.072 * H /* ayak ucu yere basar: 0,05 idi, parmak kökü zemine gömülüyordu */, -0.96 * D.leg], k), [0, 0.03 * H * Math.sin(Math.PI * k), 0]); f.q = qslerp(f.q, qx(1.25), k); f.toe = lerp(f.toe, -1.1, k); }
  // Otururken: kalça yere iner, dizler bükülü, ayaklar önde.
  const seat = (f, s) => { f.an = mix3(f.an, mix3([s * D.thX * 1.32, Math.max(D.ankY, hipSit - D.leg * 1.06), D.leg * 0.93 + (s > 0 ? 0.022 : -0.030) * H], [s * D.thX * lerp(1.6, s > 0 ? 0.137 : 1.09, lie), D.ankY, (0.305 - 0.05 * lie + (s > 0 ? 0.02 : -0.015) * (1 + 2 * lie)) * H * (p.narrow ? 1 - 0.30 * lie : 1)], gr), sit); };
  seat(FL, 1); seat(FR, -1);
  const soles = [ground(FL), ground(FR)], lean2 = [0, 0]; if (PL) {
    for (const [i, f] of [FL, FR].entries()) if (PL[i]) { const q = PL[i], m = stepFrom(soles[i], q, 0.62 * D.leg + 4 * (q.on ?? 0)); if (!m.x && !m.z && !m.yaw && !m.y) continue; m.o = soles[i]; m.rx = q.v > 0 && kn < 0.05 ? (0.10 + 0.45 * q.far) * Math.sin(Math.PI * q.v) ** 2 * (1 - ss(0.30, 0.68, q.v)) /* topuk iki üç karede kalkar: kısa adımda (6-7 kare) hepsi ilk karede olunca diz öne atıyordu */ - 0.20 * q.far * ss(0.45, 0.75, q.v) * (1 - ss(0.78, 1, q.v)) : 0; mvd[i] = m; move(f, i); }
    const on = PL[1]?.on ? 1 : 0, sp = PL[on]?.on ?? 0, M0 = mvd[on]; if (sp > 0 && M0) { const m = mvd[1 - on] ??= { x: 0, z: 0, yaw: 0, y: 0, rx: 0, o: soles[1 - on] }, f = on ? FL : FR; f.an[0] += sp * M0.x; f.an[2] += sp * M0.z; m.x += sp * M0.x; m.z += sp * M0.z; } // parmak kökünde dönen: bütün gövde o ayağın üstüne geçer, çekili ayak gövdeyle gelir
    // Denge: gövde ayakların üstündedir. Basılı ayaklar geride kalmışsa kalça da biraz geride kalır; bir ayak kalkarken (az önce başlayarak) yük basan ayağın üstüne geçer.
    const up = 1 - 0.8 * sit; for (const k of [0, 1]) { const a = k ? 'z' : 'x', j = k ? 2 : 0, c = (FL.an[j] + FR.an[j]) / 2; lean2[k] = up * (lerp(0.42, 0.9, kn) * ((mvd[0]?.[a] ?? 0) + (mvd[1]?.[a] ?? 0)) / 2 + 0.46 * ((PL[1]?.w ?? 0) * (FL.an[j] - c) + (PL[0]?.w ?? 0) * (FR.an[j] - c))); if (sp > 0 && M0) lean2[k] = lerp(lean2[k], M0[a] + (k ? 0.030 * H : 0) /* ağırlık parmak kökünün üstüne */, sp); }
  }
  const zF = wk.F != null ? (G === GAITS.run ? 0.30 : ZW) * wk.F : 0, /* koşan, gövdesinin az önüne basar ve çok arkasından iter */ zW = (wk.carry == null ? zF * w : Math.max(wk.carry * ZW, wk.feet ? zF * w : 0)) * (1 - sit) + lean2[1], /* carry: kalça da yola yumuşak çıkar, yumuşak durur (film.js → moveBody) */ /* yürürken gövde ayakların ortasında değil, biraz önündedir: öndeki ayak yakına basar (diz düz), arkadaki topuğu kalkarak uzanır */ Lm = D.leg * 2 * lerp(lerp(0.9982, 0.9992, w * (1 - sit)), 0.9998, still * (D.stoop ? 0 : 1)), /* rahat duranın dizi neredeyse düzdür (2-5°) */ sk = 1 - 0.85 * still * (D.stoop ? 0 : 1), px = hx + sway + lean2[0] + (tn ? 0.009 * H * (tn.k[1] - tn.k[0]) * (1 - sit) * tw : 0) + 0.012 * H * (fk[1] - fk[0]), /* ayakta dönerken de ağırlık basan ayağa geçer */ swFree = wk.F != null && (wk.duty ?? 0.5) >= 0.5 && sit <= 0, heelUp = (g) => (swFree && !wk.feet /* yerinden atılan tek adımda ayaklar açık plandan gelir */ && g?.stance && g.rho > 0 && kn <= 0 && !tuck && !toes ? 0.4 * clamp(g.rho / 0.5) * clamp((9.5 - (wk.pace ?? 7)) / 2) : 0) /* arkada kalan ayak parmak ucuna kadar kalkabilir (~70°): kalçanın sınırını o hâl koyar. Yoksa çift destek boyunca arkadaki bacağın boyu kalçayı aşağıda tutuyor, öndeki diz yük binerken 30° kırılıyordu */, lim = (f, s, g) => { const e = heelUp(g) * w; if (e > 0) f = foot(g, s, w, e); const dx = f.an[0] - (px + s * D.hipX), dz = f.an[2] - zW; return (swFree && g?.stance === false ? swingFree(D, wk.F, wk.pace) : 0) /* yürürken havadaki bacak gövdeyi indirmez: dümdüz uzanır */ + f.an[1] + Math.sqrt(Math.max(0.04 * H * H, Lm * Lm - dx * dx - dz * dz)); };
  const walkY = w > 0 && wk.F != null ? hipAt(hipCurve(D, W_, (g, s) => foot0(g, s, 1, heelUp(g)), (f, s) => { const dx = f.an[0] - s * D.hipX, dz = f.an[2] - zF; return f.an[1] + Math.sqrt(Math.max(0.04 * H * H, Lm * Lm - dx * dx - dz * dz)); }, `${sit}|${tuck}|${toes}|${still}|${dl}|${dls}|${cv0}|${footOut}|${tn ? [tn.k, tn.d] : ''}|${seatH}|${lie}|${kn}|${narK ? [narK * narrow(1), narK * narrow(-1), natK] : ''}`) /* anahtar, ayağın yerini belirleyen her şeyi taşır: eksik kalan (yürüyüş izi) eğriyi ilk hesaplandığı karenin değeriyle bırakıyor, kare çizim sırasına bağlı çıkıyordu */, ph) : 0;
  /* Planın adımında (footwork.js) ayak yerden kalkınca o bacağın sınırı kalçadan bir karede kalkar, konunca bir karede geri gelir: uzağa basan ayağın aşağıda tuttuğu kalça fırlayıp düşüyor, öteki diz kilitlenip kırılıyordu. Sınır, ayak yerdeymiş gibi hesaplanır ve adım boyunca yumuşakça açılıp kapanır. */
  const limS = (f, s, g) => { const l = lim(f, s, g), i = s > 0 ? 0 : 1, m = mvd[i], v = m ? PL[i].v : -1; if (!(v > 0 && v < 1) || sit > 0 || kn > 0 || tuck) return l; const { y, rx } = m; m.y = m.rx = 0; const l0 = lim(foot(g, s), s, null); m.y = y; m.rx = rx; const top = Math.min(l, D.hipY); return l0 < top ? lerp(l0, top, Math.sin(Math.PI * v) ** 2) : l; };
  let py = smin(Math.min(D.hipY + 0.04 * H * toes, D.hipY + 0.5 * H) + (walkY ? (Math.min(D.hipY, walkY) - D.hipY) * w : 0) + 0.004 * H * dyR * G.bounce * (1 + 0.5 * D.k), smin(limS(FL, 1, L), limS(FR, -1, R), 0.004 * H * (1 - 0.7 * w) * sk + 0.03 * H * fe), 0.003 * H * (1 - 0.7 * w) * sk + 0.02 * H * fe) - (0.0003 + 0.020 * (wk.run ? 1 : 0)) * H * w - G.crouch * (G.paws ? 1 : 0.25) /* üzgün ve yorgun yürüyüşün çöküşü insanda azdır (basan diz 31–51° ölçülüyordu, sürekli bükük); gizlice yürüyen çömelik kalır */ * w * hs - cr * H * 0.42 + air - (0.0001 + (D.stoop ? 0.0042 : 0)) * H * still; // ayakta duranın dizi kırık değildir (yaşlınınki biraz)
  if (G === GAITS.run && w > 0 && wk.F != null && sit <= 0) { /* koşu: kalça düzgün bir dalga çizer (basışın ortasında en altta, havada en üstte); bacaklar yetmediği yerde yumuşakça iner. Havadaki ayak sınırlamaz */ const tgt = D.hipY - 2 * D.leg * (0.016 + 0.042 * Math.cos(2 * ph + 0.7)), /* basış ortasında diz ~37° */ lf = (f, s, g) => lim(f, s, null) - 0.007 * H /* iterken diz kilitlenmez (~20°) */ + 5 * (g?.stance === false ? g.h ?? 0 : 0); py = lerp(py, smin(tgt, smin(lf(FL, 1, L), lf(FR, -1, R), 0.006 * H), 0.006 * H) - cr * H * 0.42, w); }
  if (nat > 0) py = lerp(py, natY - cr * H * 0.42, nat);
  py -= 0.5 * D.hipX * Math.abs(Math.sin(list)) * (1 - sit); if (kn > 0) py = lerp(py, D.leg + 0.030 * H * D.w, kn);
  py = lerp(py, hipSit, sit);
  const bk = clamp(sl, 0, 0.8); // öne eğilirken kalça geriye gider
  const pel = [px + 0.012 * H * hugs * hgS * (hg?.neck ? 0 : 1), py, zW + seatZ - (D.stoop ? 0.020 * H * still : 0) - 0.10 * H * bk * (1 - sit) - 0.10 * H * cr * (1 - sit) + (seatH == null ? 0 : (p.sitDown ? 0.25 : 1) * 0.42 * D.leg * 6.75 * sit * sit * (1 - sit) * (1 - lie)) /* kalkan önce öne kayar: kalça yükselmeden ağırlık ayakların üstüne gelir */];
  const wf = ((G === GAITS.march ? 0.050 : 0.066) + (D.stoop ? 0.075 : 0)) * w * (1 - sit) * (G === GAITS.run ? 0 : 1) * clamp((wk.F ?? 0) / (0.3 * D.leg)); // yürüyen kişinin gövdesi kalçadan birkaç derece öne eğilir (ölçülen: kalça–göğüs çizgisi 0,2° idi, yaşlıda −3,4°: geriye yatık yürüyordu); adım küçüldükçe söner
  const rk = G === GAITS.run ? w * (1 - sit) : 0, /* koşan öne eğilir (omuzlar kalçanın önünde, ~15°) */ sitB = (p.sitLean != null ? 1.6 * p.sitLean : lerp(4 * sit * (1 - sit), 6.75 * sit * sit * (1 - sit), 0.6) * (p.sitDown ? 1.3 : 1)) * (1 - lie), /* sitLean: oturağa inip kalkarken gövde ~30° öne eğilir (film.js → resting) */ /* eğilme, kalçanın alçak olduğu yarıda en çoktur: kalkan önce eğilir sonra yükselir, oturan inerken eğik kalır ve yerleşince doğrulur; oturan daha çok eğilir */ /* otururken ve kalkarken gövde önce öne eğilir: ağırlık ayakların üstüne gelir */ roll = -0.165 * wgt /* kontrapost: boştaki bacağın kalçası düşer, omuzlar ters yöne eğilir */ - 0.84 * sway / hs * 0.5, pq = qmul(qy(-0.095 * stepYaw + clamp(0.35 * (FL.yaw + FR.yaw) / 2, -0.35, 0.35)), qmul(qz(roll * -1 + list + (wk.bank ?? 0) * 0.5 + st * 0.3), qx(wl * 0.4 + wf + sl * 0.42 + cr * 0.30 - (seatH == null ? 0.22 : 0.10) * sit + 0.26 * sitB + 0.06 * rk - 0.02 + (D.stoop ? -0.02 : 0))));
  const set = (i, q, pos) => { bones[i].q = q; bones[i].p = pos; };
  set(B.P, pq, pel);
  // ── Omurga ──
  // Oturan dimdik durmaz: beli yuvarlanır, birkaç saniyede bir öne gelir ya da arkasına bırakır (kişiye göre). Zamanın saf işlevi.
  const sitS = sit * (1 - lie) * (1 - 0.5 * clamp(bd[1] * 8)) * (0.085 + who.sit * 0.6 + 0.030 * Math.sin(tm * 0.41 + id.ph) + 0.018 * Math.sin(tm * 0.93 + 2 * id.ph));
  const gc = ph + Math.PI * (wk.duty ?? 0.5), wn = w * (1 - sit) * clamp((wk.F ?? 0) / (0.4 * D.leg)) * (1 - (wk.soft ?? 0)), bobP = wn * (G === GAITS.run ? 0.034 : 0.022) * Math.cos(2 * gc - 0.7), /* gövde adım başına bir kez öne düşer (ayak değince) ve doğrulur */ twB = wn * 0.030 * Math.cos(gc - 0.5), chestYaw = who.yaw * (0.125 + 0.105 * Math.min(1, G.arm * 1.3)) * (G === GAITS.walk ? 0.84 : 1) /* omuzlar ~4° döner, kolu omuz değil sarkaç taşır */ * stepYaw * (1 - 0.3 * clamp(D.bel)) * (1 + 0.25 * D.k) * (D.stoop ? 0.8 : 1), /* iri gövde az, çocuk çok döner */ /* omuzlar kalçanın tersine döner: kol, karşı bacakla öne gider */ tld = (wk.lead ?? 0) * (1 - sit), /* ayakta dönerken omuzlar kalçanın önünde gider */ sq1 = qmul(pq, qmul(qy(chestYaw * 0.5 + 0.45 * tld + 0.35 * Q.y), qmul(qz(-0.10 * hugs * hgS * (hg?.neck ? 0 : 1) + 0.4 * Q.r + roll * 0.2 - list * 0.6 + st * 0.35 - 0.105 * wgt + (wk.bank ?? 0) * 0.25), qx(sl * 0.36 + wl * 0.3 + cr * 0.15 + 0.12 * sit + 0.20 * sitB + 0.06 * rk + D.stoop * 0.16 + 0.02 + 0.03 * Math.min(1.3, D.bel ?? 0) /* göbekli kişi geriye yaslanıp karnını öne vermez: göğsü karnının üstünde durur */ + 0.24 * bd[0] * mk + 0.40 * bow + 0.40 * Q.p + 0.5 * bobP + sitS * 0.6))));
  set(B.S, sq1, place(bones[B.P], bones[B.S].r));
  const cq = qmul(sq1, qmul(qy(chestYaw * 0.5 + 0.45 * tld + 0.65 * Q.y + twB + 0.035 * wgt + 0.012 * Math.sin(tm * 0.61 + id.ph) * still + wvS * 0.03 * wvO), qmul(qz(-0.10 * hugs * hgS * (hg?.neck ? 0 : 1) + 0.6 * Q.r + roll * 0.4 - list * 1.15 /* omuz kuşağı kalçanın tersine yatar (basan bacağın omzu düşer, ~2°): önden bakınca omuzlar cetvel gibi düz gitmez; baş düz kalır */ + st * 0.35 - 0.06 * wgt + wvS * (0.07 * wvE + 0.024 * wvO)), qx(sl * 0.22 + wl * 0.2 + 0.14 * sitB + 0.04 * rk + D.stoop * 0.66 /* yaşlının kamburu sırtın üstündedir (kifoz): bel dik kalır, ağırlık ayakların üstünde */ - 0.032 * br + 0.60 * Q.p + 0.5 * bobP + sitS * 0.8 - who.chest * (1 - 0.6 * D.k) + (0.52 * bd[0] - bd[1]) * mk + 0.34 * bow))));
  set(B.C, cq, place(bones[B.S], bones[B.C].r));
  const C = bones[B.C], P0 = bones[B.P], cv = (v) => place(C, v), cd = (v) => qrot(cq, v);

  // ── Baş: yön pozdan (gövde uzayında) gelir; omurganın eğimi başta yarı yarıya söner ──
  const hf = S ? clamp(S.f[0] * 0.6 - S.y[0] * 0.5, -0.12, 0.12) : 0, headP = ((p.headPitch ?? 0) + bd[6] * (D.stoop ? 0.6 : 0.85) + (M?.head[0] ?? 0)) * 0.92 + hf + G.head * w - wl * 0.3 + sl * 0.45 + (D.stoop ? 0.05 : 0) + Q.hp - 0.55 * bobP + 0.014 * wn * Math.cos(2 * gc - 2.0) + wn * 0.020 * Math.sin(ph * 0.23 + id.ph) - 0.012 * br + 0.10 * sitB; /* yürürken baş dengelenir ama donmaz: gövde düşerken çene az kalkar, bakış ağır ağır gezinir */
  // Başın yana yatışı toplanarak gelir (ruh hâli + soru + jest + düşünme): hepsi üst üste binince boyun kırılmış görünür. 0,16 radyana kadar aynen, ötesi yumuşakça 0,23'de doyar.
  const tiltSum = (p.headTilt ?? 0) + (M?.head[2] ?? 0) + Q.hr + 0.022 * wn * Math.cos(gc - 1.1) * who.sway, tiltAbs = Math.abs(tiltSum), headT = Math.sign(tiltSum) * (tiltAbs <= 0.16 ? tiltAbs : 0.16 + 0.07 * Math.tanh((tiltAbs - 0.16) / 0.07));
  const hq = qmul(qy((p.headYaw ?? 0) + (M?.head[1] ?? 0) + Q.hy + 0.25 * Q.y + 0.028 * wn * Math.cos(gc - 0.9) + 0.045 * wn * Math.sin(ph * 0.17 + 2 * id.ph) + hgS * (0.30 * hugs + 0.45 * up2)), qmul(qx(headP), qz(headT * 0.9 + st * 0.3 + 0.03 * wgt)));
  const nk = cv([0, D.neckY - 0.01 * H, -0.012 * H]), a0 = [0, D.headY - 0.30 * D.hh, -0.07 * D.hh], na = sub(a0, [0, D.neckY - 0.01 * H, -0.012 * H]), nq = qslerp(cq, hq, 0.5), hp = add(add(add(nk, qrot(nq, na)), qrot(cq, [0, -0.10 * Math.abs(bd[4]) * H, (0.32 * bd[4] + who.neck) * H])), [-0.32 * sway * (1 - sit), 0, 0]); /* baş, kalçanın yana gidişinin üçte birini boyunda söndürür: gövdeyle tek parça sallanmaz */
  const head = { q: hq, p: add(hp, qrot(hq, sub([0, D.headY, 0], a0))) }, hv = (v) => add(head.p, qrot(hq, [v[0] * D.hh, v[1] * D.hh, v[2] * D.hh])); // baş birimindeki nokta

  // ── Bacaklar: iki kemik (oturan kollar uyluğa dayanır, o yüzden kollardan önce) ──
  const LK = [FL, FR].map((f, i) => { const s = i ? -1 : 1, root = place(P0, bones[i ? B.tR : B.tL].r); /* havadaki bacak tam açılmaz: hedef uzaktaysa diz yumuşakça ~6°'de durur, ayak inerken (h → 0) tam yerine gelir; değişte diz bir karede açılıp kapanmaz */ const g = i ? R : L, f0 = nat > 0 ? { ...f } : null; if (nat < 1 && swFree && g?.stance != null && g.rho > 0 && kn <= 0 && !tuck && !toes) { /* arkada kalan bacak: topuk kalkarken diz düzgünce bükülür (parmak kalkarken ~38°). Kalça yükselince bacak gerilip diz açılıp kapanmasın diye topuk gerektiği kadar daha kalkar */ const u = clamp(g.rho / Math.max(0.05, W_.roll * W_.toe)), Kt = 0.66 * u * u /* diz, topuk kalkarken hemen değil itişin sonunda bükülür (döngünün %40'ında 28° ölçülüyordu; gerçekte ~5°, %60'ta ~40°): arkadaki bacak uzun kalır, topuk yükselir */ * w * clamp((W_.toe - 0.5) / 0.35) * (g.stance ? 1 : clamp(1 - (g.h ?? 0) / (0.035 * H))) /* kalktıktan sonraki ilk karelerde de */, dT = 2 * D.leg * Math.cos(Kt / 2), dist = (e) => { const F2 = foot(g, s, w, e); return [Math.hypot(...sub(F2.an, root)), F2]; }; if (Kt > 0 && dist(0)[0] > dT) { let lo = 0, hi = Math.max(0, Math.min(0.55, 1.3 - g.rho, ((dist(0)[0] - dT) / D.leg) * 6 * Math.min(1, (6.5 / (wk.pace ?? 6.5)) ** 2) /* sık adımda (bir adım ~10 kare) bacağın fazlası parmak kalkmadan önceki tek karede birden büyür: kazanç tempoyla düşer, topuk o karede sıçramaz */)) /* topuğun kalkışı bacağın fazlasıyla orantılı sınırlanır: topuk kalkarken bilek bacağa neredeyse dik gider, küçük bir fazla için topuk bir karede sonuna kadar kalkıyordu (bilek 8 cm sıçrıyordu) */, F2 = null; for (let n = 0; n < 10; n++) { const m = (lo + hi) / 2, r = dist(m); if (r[0] > dT) lo = m; else hi = m; F2 = r[1]; } if (F2) Object.assign(f, dist(hi)[1]); }  else if (g.stance) { /* tersi: kalça alçalırken (çift desteğe doğru) topuk erken kalkınca bacağa boşluk kalıyor, arkadaki diz duruşun sonunda 28–44° bükülüyordu (gerçekte %40'ta ~5°, %50'de ~12°, parmak kalkarken ~40°). Topuk, dizin o andaki payı kadar kalkar: bacak uzun kalır, diz itişin sonunda bükülür */ const Ka = lerp(1.2, lerp(Math.max(0.10 + 0.55 * u * u * u, Kt + 0.03), 0.85, ss(0.84, 0.96, u)), w * clamp((W_.toe - 0.5) / 0.35) * clamp((9.5 - (wk.pace ?? 7)) / 2) /* çok sık adımda (dakikada 180: bir adım 10 kare) pay bir iki karede açılıp kapanır, topuk ve diz sıçrar: dakikada ~143 adıma kadar (7,5 rad/sn) tam, 180'den sonra (9,5) hiç */ /* parmak kalkmadan önce pay bütünüyle açılır: ayak kalkarken topuk sıçramaz, salınımdaki dize karışmaz */) /* pay, adım küçüldükçe ve yürüyüş sönerken sürekli açılır (1,2 rad: sınır yok); topuğu kaldıran paydan hep büyüktür, ikisi çekişmez */, dA = 2 * D.leg * Math.cos(Ka / 2); if (dist(0)[0] < dA) { let lo = -Math.min(g.rho * (1 - sit), ((dA - dist(0)[0]) / D.leg) * 6) /* yukarıdaki gibi eksikle orantılı: küçük bir eksik için topuk bir karede inip kalkmaz */, hi = 0; if (dist(lo)[0] < dA) hi = lo; else for (let n = 0; n < 10; n++) { const m = (lo + hi) / 2; if (dist(m)[0] < dA) hi = m; else lo = m; } Object.assign(f, dist(hi)[1]); } } } if (f0) { f.an = mix3(f.an, f0.an, nat); f.q = qslerp(f.q, f0.q, nat); f.toe = lerp(f.toe, f0.toe, nat); } let an = f.an; if ((swFree || (G === GAITS.run && wk.F != null && sit <= 0)) && g?.stance === false) { const v = sub(f.an, root), d = Math.hypot(...v), M = 2 * D.leg, a0 = 0.988 * M, top = 0.9985 * M; if (d > a0) { const d1 = a0 + (top - a0) * (1 - Math.exp(-(d - a0) / (top - a0))), k = G === GAITS.run ? w : clamp((g.h ?? 0) / (0.012 * H)); /* koşuda iten bacak yerden koparken de kilitlenmez */ an = add(root, v, lerp(lerp(Math.min(d, Lm), d1, k), d, nat) / d); } } if (skipQ > 0 && g?.stance === false) { /* hızlı sekmede ayak gövdeden hızla uzaklaşıp döner: diz bir karede kilitlenip 50° kırılıyordu. Havadaki bacak tam açılmaz (diz ~25°'de durur), kopar kopmaz değil yükseldikçe */ const v = sub(an, root), d = Math.hypot(...v), M = 2 * D.leg, a0 = 0.90 * M, top = 0.975 * M; if (d > a0) an = add(root, v, lerp(d, a0 + (top - a0) * (1 - Math.exp(-(d - a0) / (top - a0))), skipQ * ss(0, 0.05 * H, g.h)) / d); }
    return { root, ...twoBone(root, an, D.leg, D.leg, norm(mix3([Math.sin(dl + 0.7 * f.yaw) + s * (0.10 + 0.14 * cr), 0, Math.cos(dl + 0.7 * f.yaw)], mix3([s * 0.12, 0.45, 1], [s * 0.28 * (1 - lie), lerp(0.75, 0.35, lie), 0.6 + 0.3 * lie], gr), sit)), 1, lerp(0.008, 0.0015, nat) /* 0,02 idi: yumuşak doyma tam uzanmış bacağı %0,74 kısaltıyor, diz ayakta dururken ve adımın her yerinde en az 14° bükük kalıyordu (ölçüldü: duran kişide 15,7° / 13,0°). 0,005'te taban ~7° */) }; });
  p.knees = LK.map((k) => { const u = sub(k.root, k.mid), v = sub(k.end, k.mid); return Math.PI - Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1), -1, 1)); }); // ölçüm çıktısı: dizlerin bükümü (radyan; 0 düz). Sınama yürüyüş döngüsündeki diz eğrisini buradan okur; pozu değiştirmez
  // ── Kollar ──
  const lock = [Math.max(p.armLock ?? 0, p.armLockL ?? 0), Math.max(p.armLock ?? 0, p.armLockR ?? 0)], sA = Math.sin(ph - (G === GAITS.skip ? -0.10 : 0.35)) * (G === GAITS.skip ? 1.35 : 1), paws = (G.paws ?? 0) * w, hold = p.hold, HR = HOLD_R[hold?.kind], fingers = [], hands = [], one = hold && GRIP[hold.kind], held = one ? { kind: hold.kind, p: null } : null, hk = hold ? (aT === 'give' || aT === 'put' ? Math.max(clamp(hold.k ?? 1), ss(0, 0.3, act.u)) : clamp(hold.k ?? 1)) : 0, busyK = Math.max(hk * letGo, clamp(p.armLock ?? 0), clamp(p.armLockL ?? 0)); // hk: tutuşun yerleşmesi; verirken bırakmayı letGo yapar
  const af = S ? clamp(-S.f[1] * 1.1, -0.3, 0.3) : 0, as = S ? clamp(S.s[1] * 0.9, -0.2, 0.2) : 0, sleeps = aT === 'sleep' ? env : 0, free = (1 - busyK) * (1 - busyEnv) * (1 - lie), calm = free * (1 - w) * (1 - 0.75 * sit), idl = M?.idle ?? NO_FACE, G2 = M && free > 0 ? M.gest : [], amp = (D.stoop ? 0.84 : 1 + 0.08 * D.k) * who.size, dunno = G2.reduce((v, g) => (g.type === 'shrug' ? Math.max(v, g.e) : v), 0);
  const tip = 0.46 * (act?.eat?.tip ?? 0), cane = D.aid === 'cane' ? { k: 0, grip: null, tip: null } : null, solo = !!cane; // bastonlu: sağ el bastonda kalır, hareketleri sol el yapar
  for (const i of [0, 1]) {
    const gest = solo ? !i : +!!i === (act?.arm ? (act.arm === 'R' ? 1 : 0) : aT === 'wave' ? 0 : 1), gm = (v) => (i ? v : mir(v)); // gest: tek kollu hareketi yapan kol (çekime göre kameraya yakın olan); gm: sağ kol için yazılan yerin aynası
    const own = OWN.has(aT) ? 1 - (one && !i ? 0 : hold && i && ['balloon', 'umbrella', 'sign'].includes(hold.kind) ? 0 : busyK) : 0; // boş el, öteki el doluyken de hareketi baştan sona burada oynar
    const a0 = lerp(0.12, (i ? p.armR : p.armL) ?? 0.12, letGo * (1 - own)), idle = one && !i ? (M1 ? 1 : ss(1.3, 0.12, a0)) * hk : 0; // tek elle tutarken öteki kol iner
    const s = i ? -1 : 1, m = (v) => (i ? mir(v) : v), a = lerp(a0, 0.12, idle), sw0 = ((i ? p.swingR : p.swingL) ?? 0) * (1 - own) * (1 - (one && !i ? hk : 0)) * letGo, lk = lock[i] * (1 - idle), hang = Math.max(0, 1 - Math.abs(a - 0.12) * 1.2 - Math.abs(sw0)) * (1 - lk), raise = ss(0.5, 1.5, a);
    const gaitK = who.arm[i] * (wk.F != null ? clamp(wk.F / (0.45 * D.leg), 0.25, 1) * (wk.span ? clamp((wk.span[1] - wk.span[0]) / (3 * Math.PI), 0.3, 1) : 1) : 1) /* bir iki kısa adımda kol sallanmaz: bilek bir karede savruluyordu */ * (1 + 0.07 * Math.sin(ph * 0.29 + 2.4 * i + id.ph)) /* iki kol eşit, her adım aynı değildir */ * (D.stoop ? 0.66 : D.tod ? 0.5 : 1 + 0.12 * D.k) * w * (1 - lk) * (1 - 0.75 * (wk.soft ?? 0)), gaitS0 = -s * sA * Math.min(G.arm, 0.95) * (G === GAITS.walk ? 0.68 : 0.62) * gaitK, gaitS = gaitS0 > 0 ? gaitS0 * (wk.run || G.hop ? lerp(1, 0.72, clamp((G.arm - 0.9) / 0.3)) : 1 /* uygun adımda arkaya giden kol da tam sallanır */) : gaitS0, /* kol omuzdan sarkaç gibi sallanır: olağan yürüyüşte arkaya da öne gittiği kadar gider (gövdeye göre ~22°; el kalçanın arkasına geçer). Abartılı tarzlarda (zıplayan, asker) arka yarı kısa kalır */ swg = sw0 + gaitS + 0.30 * s * fw * who.arm[i] * (1 - lk) - ((G === GAITS.walk ? 0.085 : 0.01) + 0.09 * clamp((G.arm - 0.9) / 0.3)) /* neşeli yürüyüşte (arm 0,9) iki kol da serbest sarkaçtır, yalnız daha geniş: öndeki kol dirsekten kırık, sabit bir "tokalaşma" pozunda kalıyor, arkadaki sarkıyordu. Biçimli salınım asker adımıyla koşuya kalır */ * Math.min(1, G.arm / 0.62) * gaitK /* salınımın ortası omzun hemen önündedir; öne gidişi dirsek tamamlar (eb) */ - (D.stoop ? 0.24 * w * (1 - lk) * Math.min(1, G.arm / 0.62) : 0) /* kambur duranın omuzları öne düşer: kolları kalçanın arkasında değil önünde sallanır */ - 0.75 * paws * (1 - lk) + af * hang;
    const gaitL = -s * Math.sin(ph - 0.95) * Math.min(G.arm, 0.95) * 0.68 * gaitK /* dirsek omzun ardından gelir */, gaitV = -s * Math.cos(ph - 0.35) * gaitK * clamp(G.arm / 0.62) * (wk.run ? 0.4 : 1) /* salınımın hızı: el bilekten geride kalır */, inward = clamp((0.08 - a) / 0.28) * clamp(-sw0 * 1.6), fwd = Math.max(0, -swg);
    let eb = 0.16 + (p.elbow?.[i] ?? 0) + (0.26 + 1.0 * id.arm[i] + 0.08 * s * wgt) * (1 - w) * hang /* duran kişinin dirseği 15–35° kırıktır: kol dümdüz inmez */ + ((0.42 + (0.40 + 0.45 * clamp((G.arm - 0.9) / 0.3) - (G === GAITS.walk ? 0.24 : 0)) * w * (1 - lk) * (wk.run ? 0 : 1)) * fwd) /* abartılı salınımda (neşeli, asker) öne giden kol dümdüz uzanmaz: dirsek daha çok kırılır */ * (aT === 'point' && gest ? 0.05 : 1) /* yürürken öne giden kolun dirseği biraz daha bükülür, arkaya giden açılır */ + inward * 0.95 + ((wk.run ? 1.15 : 0.12) * w + (wk.run ? 0 : 1.05 * D.tod * Math.max(w, wk.arms ?? 0)) /* yeni yürüyen dengesini kollarıyla tutar: dirsekler kırık, eller bel hizasında, yanda; durunca kollar ağır ağır iner */) * (1 - lk) + 0.30 * Math.max(0, -gaitL) * (wk.run ? 0.3 : 1) + 0.9 * paws + 0.35 * raise * (1 - ss(2.0, 2.7, a)) - 0.25 * Math.max(0, gaitS) + 0.25 * cr + bd[8] * hang * (1 - 0.5 * w) + 0.05 * hang * Math.sin(tm * 0.47 + id.ph + 2 * i) * (1 - w);
    if (aT === 'cheer') { const r = ss(0.3, 2.0, a); eb += 0.85 * 4 * r * (1 - r) + 0.42 * r; } // sevinen, kollarını dirsekten bükerek kaldırır: yolda dümdüz T duruşundan geçmez, tepede dirsek hafif kırık kalır
    const sh = swg * (1 - 0.32 * inward) + Math.max(0.05, 0.11 + 0.9 * id.arm[i] + 0.06 * s * wgt) * hang * (1 - w) * (1 - sit) /* duran kişinin iki kolu aynı asılmaz: biri biraz önde, dirseği daha kırık; ağırlık değişince yer değiştirirler */ + 0.18 * eb * (wk.run ? w : 0) + (fwd ? 0.16 * fwd : 0), out = a * (hang > 0 ? lerp(1, 0.62, hang) : 1) + (G.armOut * w + 0.72 * D.tod * Math.max(w, wk.arms ?? 0)) * (1 - lk) * 0.6 + (0.045 - 0.02 * s * wgt + 0.055 * w /* yürürken kol kalçaya sürtmez */ + Math.max(0, s * as)) * hang + (D.bel * 0.10 + D.k * 0.03 + (D.armOut ?? 0)) * (1 - raise) + bd[7] * hang;
    const ce = Math.cos(out); let dir = [Math.sin(out), -ce * Math.cos(sh), -ce * Math.sin(sh)];
    // Gevşek kol yerçekimiyle asılır: gövde öne eğilse (yaşlının kamburu), omuzlar yana yatsa da (kontrapost) üst kol dünyada düşeye yakın kalır, gövdeyle birlikte geriye ya da yana açılmaz.
    // Açıklık yalnız kolun gövdenin yanından geçmesine yetecek kadardır (göbek, kalın yapı, etek); iki kol aynı asılmaz (kişiye özgü fark + ağırlığın bindiği yan).
    const gk = hang * (1 - w) * (1 - sit) * (1 - lie);
    if (gk > 0) { const ow = 0.035 + D.bel * 0.12 + D.k * 0.03 + (D.armOut ?? 0) * 0.75 + bd[7] + 0.25 * Math.max(0, id.arm[i]), zb = 0.11 - 0.55 * id.arm[i] - 0.05 * s * wgt /* üst kol biraz geride: bükük dirsekle el uyluğun yanına, ön kenarına gelir */, co = Math.cos(ow), gl = qrot(qinv(cq), [s * Math.sin(ow), -co * Math.cos(zb), -co * Math.sin(zb)]); dir = norm(mix3(dir, i ? mir(gl) : gl, gk)); }
    // Köprücük: kol kalkınca omuz da kalkar.
    const up = ss(0.9, 2.6, a) + 0.35 * ss(0.7, 2.0, fwd), shrug = Math.max(plays.reduce((v, q) => (q.type === 'shrug' ? Math.max(v, q.b) : v), 0), dunno * free), rise = 0.030 * H * up - 0.015 * H * (1 - ss(0.2, 1.0, a)) + 0.022 * H * shrug + 0.0060 * H * br + 0.017 * H * Q.up[i] + (bd[2] > 0 ? 0.017 : 0.011) * H * bd[2] * (1 - 0.3 * w) ;
    const cb = bones[i ? B.cR : B.cL], uB = bones[i ? B.uR : B.uL], fB = bones[i ? B.fR : B.fL], hB = bones[i ? B.hR : B.hL], cl = qmul(cq, qmul(qy(-s * (0.20 * bd[3] + 0.17 * Q.fw[i] - 0.16 * gaitS * (1 - 0.4 * D.k))) /* sallanan ve uzanan kolun omzu da öne gelir */, qz(s * rise / D.shX * 0.9)));
    cb.q = cl; cb.p = cv(cb.r); const root = place(cb, uB.r);
    // İleri kinematik: dirsek öne (kalkmış kolda yukarı ve içe) bükülür.
    let bend = norm(mix3([-(0.25 + 0.38 * hang * (1 - w)) * (1 - raise) - 0.45 * inward, 0.12, 1], [-0.55, 0.85, 0.35], raise)); bend = norm(add(bend, dir, -dot(bend, dir)));
    const fd = add([dir[0] * Math.cos(eb), dir[1] * Math.cos(eb), dir[2] * Math.cos(eb)], bend, Math.sin(eb));
    const chestM = (x, y, z) => cv(m([x, y, z])); let hand = add(add(root, cd(m(dir)), D.ua), cd(m(fd)), D.fa), pole = cd(m([-bend[0], -bend[1], -bend[2]])), palm = cd(m(norm(mix3(mix3([-1, 0, -0.15 - (2.2 * id.arm[i] + 0.18 * s * wgt) * hang * (1 - w)], [-0.35, 0, 1], raise), [-0.9, 0.35, -0.2], clamp(fwd))))), st = null;
    let wrapA = 1.5; const g = { relax: 1, rest: 0, open: 0, grip: 0, point: 0, wrap: 0, pinch: 0, count: 0 }, want = (kind, k) => { k = clamp(k); for (const n in g) g[n] *= 1 - k; g[kind] += k; };
    // Kolun bir duruşu: üst kol, ön kol ve elin dönüşü. Duruşlar arasında eklemler döner (qslerp), yerler karışmaz: dirsek yarı yolda taraf değiştirmez, el yay çizer.
    const frame = (dirv, pm) => { const Y = [-dirv[0], -dirv[1], -dirv[2]]; let X = [-s * pm[0], -s * pm[1], -s * pm[2]]; X = norm(add(X, Y, -dot(X, Y))); return qbasis(X, Y, cross(X, Y)); };
    const fit = (v, fd) => { const c = dot(v, fd); if (c > 0.32) return v; const o = norm(add(v, fd, -c)); return add([fd[0] * 0.32, fd[1] * 0.32, fd[2] * 0.32], o, 0.9474); }; // bilek en çok ~70° bükülür
    const armTo = (t, pl, pm, ff, soft = 0) => { const q = twoBone(root, t, D.ua, D.fa, pl, -1, soft), fd = norm(sub(q.end, q.mid)); return { up: q.up, lo: q.lo, hq: frame(ff ? fit(norm(ff), fd) : fd, pm) }; };
    const handAt = () => add(add(root, qrot(st.up, [0, -1, 0]), D.ua), qrot(st.lo, [0, -1, 0]), D.fa);
    // Hedefe uzanan kol: t (gövde uzayı), dirseğin yönü pl, avuç pm, parmak yönü ff (yoksa ön kolu izler), k ağırlık.
    // Konuşan elin karışımı: bilek omuzun çevresinde yay çizer, dirsek kendi yanından gelir, el ön kola göre döner. Üst ve ön kolun dönüşleri ayrı ayrı karışırsa yol 180°'ye yaklaşır ve
    // "kısa yol" bir karede taraf değiştirir: el savrulur.
    const plane = (q) => { const mid = qrot(q.up, [0, -1, 0]).map((v) => v * D.ua), end = add(mid, qrot(q.lo, [0, -1, 0]), D.fa), L = Math.hypot(...end) || 1e-6, d = end.map((v) => v / L), pl = norm(add(mid, d, -dot(mid, d))), z = twoBone(root, add(root, end), D.ua, D.fa, pl, -1); return { d, L, pl, up: qmul(qinv(z.up), q.up) }; };
    // El ve ön kolun burulması yönlerle karışır: iki duruş arası 180°'ye varınca kuaterniyonun "kısa yolu" bir karede taraf değiştiriyordu (enseye giden elin parmakları sıçrıyordu).
    const turnHand = (a, b, k, fd) => { const dn = [0, -1, 0], X = [-s, 0, 0]; return frame(fit(steer(qrot(a, dn), qrot(b, dn), k, fd), fd), steer(qrot(a, X), qrot(b, X), k, cd([-s * 0.6, 0, 0.8]))); };
    const flexOf = (L) => Math.acos(clamp((L * L - D.ua * D.ua - D.fa * D.fa) / (2 * D.ua * D.fa), -1, 1)), flex = (th) => Math.sqrt(D.ua * D.ua + D.fa * D.fa + 2 * D.ua * D.fa * Math.cos(th)); // uzunluk değil dirsek açısı karışır: düz koldan başlarken uzunluğun karekökü dirseği bir karede fırlatıyordu
    let joint = false; const mixArm = (a, b, k) => { if (k <= 0) return a; if (k >= 1) return b; const A = plane(a), Z = plane(b), th = Math.acos(clamp(dot(A.d, Z.d), -1, 1)), sn = Math.sin(th), d = th < 1e-3 ? norm(mix3(A.d, Z.d, k)) : add(A.d.map((v) => (v * Math.sin((1 - k) * th)) / sn), Z.d, Math.sin(k * th) / sn), z = twoBone(root, add(root, d, flex(lerp(flexOf(A.L), flexOf(Z.L), k))), D.ua, D.fa, norm(mix3(A.pl, Z.pl, k)), -1), fd = qrot(z.lo, [0, -1, 0]), lo = frame(fd, steer(qrot(a.lo, [-s, 0, 0]), qrot(b.lo, [-s, 0, 0]), k, cd([-s * 0.6, 0, 0.8]))); return { up: qmul(z.up, qslerp(A.up, Z.up, k)), lo, hq: turnHand(a.hq, b.hq, k, fd) }; };
    // İki kol duruşu arasında yol: üst kolun, ön kolun, parmakların ve avucun yönü ayrı ağırlıkla karışır (a, b, c). Kuaterniyonlar karışınca sarkan ve kalkmış kolun arası 180°'ye varıyor,
    // "kısa yol" bir karede taraf değiştiriyordu. Uzak yönler arasında kol gövdenin önünden geçer (yanından ya da içinden değil).
    const steer = (u, v, k, B) => { const q = ss(0.35, -0.60, dot(u, v)) * 4 * k * (1 - k); return norm(add(mix3(u, v, k), B, 0.9 * q)); }, axis = (q, v) => qrot(q, v);
    const blend = (z, a, b, c) => {
      if (a <= 0 && b <= 0 && c <= 0) return; if (a >= 1 && b >= 1 && c >= 1) { st = { up: z.up, lo: z.lo, hq: z.hq }; return; }
      const dn = [0, -1, 0], X = [-s, 0, 0], fo = cd([s * 0.25, -0.1, 0.95]), U = steer(axis(st.up, dn), axis(z.up, dn), a, cd([s * 0.45, 0, 0.85])), F = steer(axis(st.lo, dn), axis(z.lo, dn), b, fo), G = steer(axis(st.hq, dn), axis(z.hq, dn), c, fo), P = steer(axis(st.hq, X), axis(z.hq, X), c, cd(X)), e = add(U.map((v) => v * D.ua), F, D.fa), l = Math.hypot(...e) || 1e-6, ed = e.map((v) => v / l);
      let pl = add(U, ed, -dot(U, ed)); { const p0 = mix3(axis(st.up, [0, 0, -1]), axis(z.up, [0, 0, -1]), a), h = Math.hypot(...pl), w2 = 0.12 * Math.exp(-((h / 0.10) ** 2)); pl = add(pl, add(p0, ed, -dot(p0, ed)), w2); } /* dirsek düze yakınken yönü son bilinen yöndür */
      const q = twoBone(root, add(root, e), D.ua, D.fa, norm(pl), -1); st = { up: q.up, lo: q.lo, hq: frame(fit(G, F), P) };
    };
    const reach = (t, k, pl, pm, ff, soft) => { k = clamp(k); if (k <= 0) return; const q = armTo(t, cd(m(pl)), pm, ff, soft); if (joint) { st = mixArm(st, q, k); return; } blend(q, k, k, k); };
    if (hang > 0 && sit < 1) { // sarkan el uyluğa girmez: yana itilir
      const r0 = Math.hypot(...sub(hand, root)), K = LK[i], c = add(hand, [0, -0.045 * H, 0.01 * H]), ab = sub(K.mid, K.root), q = clamp(dot(sub(c, K.root), ab) / dot(ab, ab)), R = lerp(D.lR[0], D.lR[1], q) + 0.022 * H /* elin yarı kalınlığı ve ince bir pay: el uyluğun hemen yanında asılır */, dz = c[2] - K.root[2] - ab[2] * q, dx = s * (c[0] - K.root[0] - ab[0] * q) + (D.hipX - D.thX + 0.0045 * H) * (1 - q), need = R * Math.max(0, 1 - (dz / R) ** 2 / 1.44) - dx; // daireye yakın, kenarında dik değil: diz bükülürken el sıçramaz
      if (need > -0.02 * H) hand = add(hand, [s, 0, 0], (need > 0.02 * H ? need : (need + 0.02 * H) ** 2 / (0.08 * H)) * hang * (1 - sit));
      if (D.hem) { const [y0, x0, y1, x1] = D.hem, y = c[1] - pel[1] + D.hipY, hu = clamp((y0 - y) / (y0 - y1)), X = D.hemX, hj = hu * 19, h0 = Math.min(18, Math.floor(hj)), w = (X ? lerp(X[h0], X[h0 + 1], hj - h0) : lerp(x0, x1, hu)) * ss(y1 - 0.05 * H, y1, y), out = w + (X ? 0.030 : 0.026) * H - s * (hand[0] - pel[0]); if (out > 0) hand = add(hand, [s, 0, 0], out * (X ? 1.15 : 1) * hang * (1 - sit)); } // paltonun, elbisenin ve eteğin de dışında kalır
      { const v = sub(hand, root), l = Math.hypot(...v) || 1; hand = add(root, v, lerp(1, r0 / l, hang)); } // yana itilen el omuzdan aynı uzaklıkta kalır: kol omuzdan açılır, dirsek düzleşmez
    }
    { const dv = 0.24 * gaitV * hang, f0 = norm(sub(hand, add(root, cd(m(dir)), D.ua))); st = armTo(hand, pole, palm, Math.abs(dv) > 1e-4 ? add(f0, cd([0, 0.15, -1]), -dv) : null); } // sallanan kolda el bilekten geride kalır
    if (sit > 0) { // oturan el dizin üstünde
      // Oturan kişinin iki eli aynı durmaz, hep aynı yerde de kalmaz: 6,7 sn'lik dilimlerde (kişiye göre kayık) bir el kucağa iner, öteki uylukta ya da kolçakta dinlenir; yer değişimi 1,2 sn sürer. Zamanın saf işlevi.
      const hs1 = (j, o) => { const h = Math.sin((j + 1) * 12.9898 + id.ph * 78.233 + o * 37.719) * 43758.5453; return h - Math.floor(h); }, qs = tm / 6.7 + id.ph * 0.31, ks = Math.floor(qs), us = ss(0, 1.2, (qs - ks) * 6.7 - 1.5 * hs1(ks, 9)), mixS = (f) => lerp(f(ks - 1), f(ks), us);
      const floor0 = seatH == null, lapOf = (j) => { const h = hs1(j, 0); return (h < 0.4 ? 0 : h < 0.8 ? 1 : -1) === i ? 1 : 0; }, armOf = (j) => (p.armrest && !lapOf(j) && hs1(j, 1 + i) < 0.65 ? 1 : 0), push = floor0 ? 0 : ss(0, 1.25, sitB) /* inip kalkarken iki el de iter */, lapT = mixS(lapOf) * (1 - push), armT = Math.max(mixS(armOf), p.armrest ? push : 0);
      const K = LK[i], floor = seatH == null, q = floor ? 0.62 : lerp(mixS((j) => 0.32 + 0.20 * hs1(j, 3 + i)), 0.74 - 0.05 * i, push) /* kalkan, avucunu dizinin üstüne basıp iter */, ax = norm(sub(K.mid, K.root)), nm = norm(add([0, 1, 0], ax, -ax[1])), R = lerp(D.lR[0], D.lR[1], q) + (0.019 + (D.armOut ? 0.012 : 0)) * H, k = ss(0, 0.9, sit + 0.7 * sitB) * (1 - ss(0, 1.5, Math.abs(a - 0.12) + Math.abs(sw0))) * (1 - lk) * (1 - lie), /* otururken ve kalkarken eller önce dize gider: kalkan kişi dizinden iter */ lap = floor ? 0 : Math.max(Math.max(id.lap ?? 0, idl.shy ?? 0, 0.8 * (idl.scared ?? 0)) * (1 - push), p.desk ? 0 : lapT);
      joint = true; /* el dize kısa yoldan, dirsek düzlemini koruyarak gider */ reach(add(add(mix3(K.root, K.mid, q), nm, R), [s, 0, 0], 0.004 * H), k, [0.8, -0.5, -0.6], [-nm[0], -nm[1], -nm[2]], add(add(ax, nm, -0.05), [-s, 0, 0], floor ? 0.25 : 0.10), 0.16 * (1 - ss(0.5, 1, sit)) /* ayaktayken diz kolun boyundan uzaktadır: kol dümdüz gerilip birden kırılmaz */); joint = false; want('rest', k * 0.6); /* parmaklar dizde dümdüz yapışmaz: gevşek kıvrık kalır */
      if (p.desk && !floor) { const dk = k * ss(0.75, 1, sit), y = p.desk.y + 0.0125 * H, z = Math.max(p.desk.z + 0.055 * H, D.cd + 0.10 * H); reach([s * (i ? 0.075 : 0.060) * H, y + 0.002 * H, z + (i ? 0.012 : 0) * H], dk, [0.95, -0.35, -0.55], [0, -1, 0], [-s * 0.55, -0.04, 0.83]); want('rest', dk * 0.95); } // masada oturan: eller masanın üstünde
      if (lap > 0) { const c = mix3(mix3(LK[0].root, LK[0].mid, 0.36), mix3(LK[1].root, LK[1].mid, 0.36), 0.5); reach(add(c, [s * 0.036 * H, D.lR[0] * 0.80 + (0.016 + 0.017 * i) * H, 0.004 * H * i]), k * lap, [0.95, -0.4, -0.4], norm([-s * 0.15, i ? -1 : 1, i ? -0.25 : -0.2]), norm([-s, i ? -0.10 : -0.05, 0.42])); want('rest', k * lap * 0.6); }
      if (p.armrest && !floor && !p.desk && armT > 0) { const ak = k * armT * ss(lerp(0.75, 0.40, push), lerp(1, 0.75, push), sit); reach([s * p.armrest.x, seatH + p.armrest.y + 0.013 * H, 0.085 * H + 0.02 * H * hs1(ks, 5 + i)], ak, [0.95, -0.35, -0.55], [0, -1, 0], norm([-s * 0.12, -0.06, 1])); want('rest', ak * 0.5); } // kolçaklı koltuk: el kolçağın üstünde
    }
    if (lie > 0) { joint = true; /* yatan doğrulurken kol en kısa yoldan, omzun çevresinde gider: yönler ayrı karışınca el yüzün önünden yana bir karede savruluyordu */ if (i) reach(hv([-0.30, -0.42, 0.20]), lie, [0.2, -0.9, 0.6], qrot(hq, [0.9, 0.3, -0.1]), qrot(hq, [0.2, 0.8, 0.5])); else reach(chestM(-0.03 * H, D.cY - 0.03 * H, 0.17 * H), lie, [0.7, -0.7, 0.2], cd(m([-0.6, 0, -0.6])), cd(m([-0.6, 0.2, 0.7]))); joint = false; }
    g.live = 1 + 0.40 * w * (1 - sit) /* sallanan kolun parmakları daha kıvrıktır */ + 0.12 * Math.sin(tm * 0.61 + id.ph + 2.1 * i) + 0.07 * Math.sin(tm * 1.7 + 3 * i) + 2.2 * id.arm[i] * hang; /* iki elin parmakları aynı kıvrılmaz */ g.N = 0;
    if (bd[9] > 0) want('grip', 0.92 * bd[9] * hang * free);
    if (calm > 0 && M) { // ruh halinin duran elleri
      const q = (m) => (idl[m] ?? 0) * calm * hang; let k;
      if ((k = q('proud')) > 0) { reach(place(P0, [s * (D.pw + 0.016 * H + (D.armOut ? 0.02 * H : 0)), D.hipY + 0.052 * H, 0.006 * H]), k, [1, 0.05, -0.45], cd(m([-0.9, -0.3, -0.25])), cd(m([-0.35, -0.55, 0.75]))); want('grip', k * 0.75); }
      if ((k = q('shy')) > 0) { reach(place(P0, [s * 0.010 * H, D.hipY + (0.036 + 0.010 * i) * H, D.pd + (0.050 - 0.012 * i + 0.030 * D.bel) * H + (D.armOut ? 0.03 * H : 0)]), k, [0.95, -0.4, -0.3], cd(m([-0.25, 0.15, -0.95])), cd(m([-0.75, -0.65, 0.1]))); want('grip', k * 0.35); }
      if ((k = q('scared')) > 0) { const r = 0.0022 * H * Math.sin(tm * 38 + i); reach(chestM(0.026 * H, D.shY - (0.040 - 0.008 * i) * H + r, D.cd + 0.062 * H), k, [0.55, -1, 0], cd(m([-0.75, 0, -0.65])), cd(m([-0.35, 0.9, 0.25]))); want('grip', k * 0.7); }
      if ((k = q('disgusted') * 0.85) > 0) { reach(chestM(D.shX * 1.05, D.cY + (0.026 - 0.012 * i) * H, 0.155 * H), k, [0.9, -0.8, -0.3], cd(m([0, 0.1, 1])), cd(m([0.15, 1, 0.1]))); want('open', k * 0.75); }
      if ((k = q('wow') * 0.7) > 0) { reach(chestM(D.shX + 0.060 * H, D.wY + 0.070 * H, 0.130 * H), k, [0.7, -0.9, -0.4], cd(m([-0.4, -0.5, 0.7])), cd(m([0.25, 0.45, 0.85]))); want('open', k); }
    }
    if (id.stance && M && free > 0) { // seçilmiş duruş (kadroda `stance`): eller boşken ve ruh hali elleri kullanmıyorken
      const k = free * (1 - w) * hang * (id.stance === 'crossed' ? 1 : 1 - sit) * clamp(1 - (idl.proud ?? 0) - (idl.shy ?? 0) - (idl.scared ?? 0) - (idl.disgusted ?? 0) - (idl.wow ?? 0)), F = D.cd + (D.male || D.k > 0.8 ? 0 : 0.012 * H) + D.bel * 0.012 * H;
      if (k > 0) switch (id.stance) {
        case 'crossed': reach(chestM((i ? -0.036 : -0.050) * H, D.wY + (i ? 0.088 : 0.066) * H, F + (i ? 0.058 : 0.028) * H), k, [0.85, -0.8, 0.1], cd(m(i ? [-0.15, -0.25, -1] : [0.1, 0, -1])), cd(m(i ? [-0.80, 0.42, -0.40] : [-0.95, 0.10, -0.30]))); want('rest', k * 0.8); break;
        case 'hips': reach(place(P0, [s * (D.pw + 0.016 * H + (D.armOut ? 0.02 * H : 0)), D.hipY + 0.052 * H, 0.006 * H]), k, [1, 0.05, -0.45], cd(m([-0.9, -0.3, -0.25])), cd(m([-0.35, -0.55, 0.75]))); want('grip', k * 0.6); break;
        case 'clasped': reach(place(P0, [s * 0.022 * H, D.hipY + (0.044 + 0.012 * i) * H, D.pd + (0.050 - 0.010 * i + 0.030 * D.bel) * H + (D.armOut ? 0.03 * H : 0)]), k, [0.95, -0.4, -0.3], cd(m([-0.35, 0.25, -0.9])), cd(m([-0.80, -0.55, 0.15]))); want('grip', k * 0.45); break;
        case 'behind': reach(place(P0, [s * 0.020 * H, D.hipY + (0.030 + 0.014 * i) * H, -D.pd - (0.040 + (D.armOut ? 0.025 : 0)) * H]), k, [0.9, -0.2, -0.7], cd(m([0, 0.2, i ? 1 : -1])), cd(m([-0.75, -0.65, -0.05]))); want('grip', k * 0.4); break;
        default:
      }
    }
    // Hareketin kolları (person-move.js → playOf). go: hedefe üç ayrı ağırlıkla gider: üst kol, ön kol, el. Büyük yollar göğsün önündeki bir ara duruştan geçer (via): kol yandan T gibi açılmaz.
    const perform = (q) => {
      const my = solo ? !i : (armSide(q) > 0) === !i, sm = who.size, c = cd, t = q.tau, mu = (q.type === 'cheer' || q.type === 'stretch' || q.type === 'surprise' ? 1 - busyK : 1) * (1 - lie), K = q.K.map((v) => v * mu); if (K[0] <= 0 && K[1] <= 0 && K[2] <= 0) return;
      const go = (tg, pl, pm, ff, k = K) => { const z = armTo(tg, cd(m(pl)), pm, ff); blend(z, clamp(k[0]), clamp(k[1]), clamp(k[2])); };
      const via = (x = 0.030, y = -0.020, z = 0.165) => { go(chestM(D.shX + x * H, D.cY + y * H, z * H), [0.6, -1, -0.35], c(m([-0.75, 0.1, 0.4])), c(m([-0.05, 0.65, 0.75])), K.map((v) => ss(0, 0.66, v))); return K.map((v) => ss(0.40, 1, v)); }, dr = (a, f, o = 0) => a * H * Math.sin(t * f + o + id.ph); // dr: tutuşta elin küçük gezinmesi
      switch (q.type) {
        case 'think': if (my) { const tap = Math.max(0, Math.sin(t * 5.5)) ** 6 * ss(0.7, 1, t); go(add(hv(m([0.12, -0.80, 0.38])), c([0, 0.004 * H * tap, 0.004 * H * tap])), [0.35, -1, 0.1], c(m([-0.45, 0.35, -0.8])), c(m([-0.25 + 0.12 * tap, 0.85, 0.05]))); want('grip', K[2] * 0.72); } else { go(chestM(-0.045 * H, D.wY + 0.022 * H, D.wd + (0.055 + 0.03 * D.bel) * H), [0.9, -0.6, -0.2], c(m([0, 0.2, -1])), c(m([-1, 0.1, 0.1]))); want('rest', K[2] * 0.7); } break;
        case 'facepalm': if (my) { const k = via(0.010, 0.010, 0.170); go(hv(m([0.20, -0.14, 0.56])), [0.55, -0.9, 0.35], qrot(hq, m([-0.15, 0, -1])), qrot(hq, m([-0.55, 0.85, -0.1])), k); want('open', K[2] * 0.75); } break;
        case 'yawn': if (my) { const k = via(0, 0, 0.160); go(hv(m([0.17, -0.60, 0.60])), [0.95, -0.35, 0.15], qrot(hq, m([-0.15, 0, -1])), qrot(hq, m([-0.92, 0.34, 0.05])), k); want('open', K[2] * 0.35); } /* el ağzı yandan örter: parmakları yukarı bakınca gözleri de kapatıyor, yüzünü avuçlayandan ayrılmıyordu */ else if (!solo) { const o = ss(0.10 * q.len, 0.42 * q.len, t) * (1 - ss(0.62 * q.len, 0.86 * q.len, t)) * (1 - busyK), K1 = K.map((v) => Math.min(v, o)), e1 = K1.map((v) => ss(0, 0.66, v)); go(chestM(D.shX + 0.060 * H, D.cY + 0.010 * H, 0.100 * H), [1, -0.6, -0.35], c(m([-0.75, 0.1, 0.4])), c(m([0.05, 0.8, 0.6])), e1); go(chestM(D.shX + 0.072 * H, D.shY + (0.040 + 0.014 * D.k + (D.stoop ? 0.016 : 0)) * H, (D.stoop ? -0.010 : 0.022) * H), [1, 0.15, -0.45], c(m([-0.2, 0.1, 1])), c(m([-0.45, 0.88, -0.05])), K1.map((v) => ss(0.35, 1, v))); want('grip', K1[2] * 0.85); } /* öteki kol dirsekten açılıp gerinir */ break;
        case 'clap': { // alkış: avuçlar eğik bir düzlemde karşılaşır (sol alttan, sağ üstten), parmaklar çaprazdır; eller o düzleme dik açılıp kapanır. Avuçlar düzlemin iki yanında kaldığı için parmaklar iç içe geçmez; dua eden eller gibi dik ve simetrik durmaz
          const o = 0.5 + 0.5 * Math.cos(Math.min(1, t / q.len) * Math.PI * 6), dd = (0.011 + (i ? 0.140 : 0.105) * o) * H /* üstteki el vurur, alttaki daha az oynar */, fd2 = c(m(i ? [-0.22, 0.2, 0.85] : [0.42, 0.75, 0.5]));
          go(add(chestM(0.90 * dd, D.cY + 0.026 * H + (i ? 0.42 : -0.42) * dd, 0.195 * H), fd2, -0.5 * D.hand), [1, -0.5, -0.2], c(m(i ? [-0.85, -0.5, -0.1] : [-0.85, 0.5, 0.1])), fd2); want('open', K[2]); break; }
        case 'laugh': if (my) { go(chestM(0.020 * H, D.wY + 0.012 * H, D.wd + (0.042 + 0.03 * D.bel) * H), [1, -0.15, -0.35], c(m([0, 0, -1])), c(m([-0.95, -0.1, 0.2]))); want('open', K[2] * 0.4); } /* bir el karnında, öteki göğsüne gider ya da uyluğuna iner */ else if (who.side > 0) { go(chestM(0.012 * H, D.cY + 0.006 * H, D.cd + 0.034 * H), [0.9, -0.55, -0.1], c(m([0.1, 0, -1])), c(m([-0.90, 0.36, 0.12]))); want('open', K[2] * 0.4); } else if (sit < 0.5) { const T2 = LK[i], ax = norm(sub(T2.mid, T2.root)); go(add(add(T2.root, ax, 0.42 * D.leg), [s * 0.006 * H, 0, D.lR[0] + 0.012 * H]), [0.9, 0.1, -0.7], [0, -0.1, -1], add(ax, [-s * 0.35, 0, 0.1])); want('rest', K[2] * 0.7); } break;
        case 'shiver': { const jr = 0.005 * H * Math.sin((p.time ?? 0) * 40), rub = 0.010 * H * Math.sin(t * 7.5 + 2.4 * i); go(chestM(-0.050 * H, D.cY + (i ? 0.004 : -0.026) * H + jr + rub, D.cd + (i ? 0.066 : 0.034) * H), [0.7, -0.9, 0.1], c(m([-0.25, 0, -1])), c(m([-0.72, 0.48, -0.50]))); want('rest', K[2] * 0.8); break; }
        case 'shrug': { const e = my ? 1 : 0.86; go(chestM(D.shX + (my ? 0.096 : 0.084) * sm * H, D.wY + (my ? 0.084 : 0.058) * H + dr(0.002, 3), (my ? 0.112 : 0.100) * H), [0.3, -1, -0.5], c(m([0, 1, 0.15])), c(m([0.75, 0.02, 0.65])), K.map((v) => v * e)); want('open', K[2]); break; }
        case 'wave': if (my) { const f = Math.PI * 7 / q.len, sz = sm * (1 - 0.35 * ss(0.4, 1, t / q.len)), o = Math.sin(t * f) * sz, o2 = Math.sin(t * f - 1.1) * sz, k = via(0.055, 0.010, 0.140); /* bilek ön kolun ardından gelir ve ondan çok savrulur: el tahta gibi sallanmaz */ const sy = Math.sin(yaw) * (i ? 1 : -1), pf = ss(0.80, 0.97, sy), tq = ss(0.15, 0.45, sy) * (1 - pf) /* üç çeyrek: el dışa ve biraz geriye açılır */; /* yandan görünen kişi kameraya yakın koluyla sallar: el başın önüne (yüzün baktığı yana) çıkar, yoksa başı örter; salınım da o doğrultuda görünür */ go(chestM(D.shX + (lerp(0.122 + 0.022 * D.k + (0.034 + (D.stoop ? 0.012 : 0)) * tq, 0.050, pf) + 0.036 * o * (1 - 0.5 * pf)) * H /* içe salınırken de başın yanında kalır: alnının önüne gelince selam duruyor gibiydi */, D.shY + (0.145 + 0.02 * (sm - 1) + 0.006 * Math.cos(2 * t * f) - 0.02 * pf) * H, (lerp(0.060 - 0.065 * tq, 0.215 + 0.02 * D.k, pf) - 0.036 * o * pf) * H), [0.9, -0.75, -0.1], c(m([0.05, 0.12 * o2, 1])), c(m([0.44 * o2 + 0.15, 1, 0.05])), k); want('open', K[2] * 0.9); } break;
        case 'point': if (my) { const u = t / q.len, jab = Math.sin(Math.PI * ss(0.12, 0.5, u)); /* kol uzanır, parmak hedefe bir kez vurur gibi ilerleyip yerleşir: dirsek dik açıda donup kalmaz */ go(chestM(D.shX + 0.092 * H + dr(0.002, 1.7), D.shY - 0.014 * H + dr(0.003, 2.1), (0.262 + 0.020 * jab) * H), [0.6, -0.9, -0.1], c(m([-0.35, -0.9, 0.1])), c(m([lerp(0.15, 0.85, ss(0.5, 1, Math.cos(yaw))), 0.20, 1]))); want('point', K[2]); } break; // işaret eden el yana açılır ve parmağı biraz kalkar: karşıdan bakınca parmak görünür, yumru kalmaz
        case 'surprise': { // irkilme: iki el göğsün önüne açılır, biri ağza ya da göğse gider, öteki alçakta kalır
          const st2 = ss(0.35, 0.9, t); if (my) go(mix3(chestM(D.shX + 0.046 * H, D.shY + 0.006 * H, 0.140 * H), chestM(0.006 * H, D.shY - 0.030 * H, D.cd + 0.042 * H), st2), [0.8, -0.9, -0.1], c(m(norm(mix3([-0.2, 0.1, 1], [0.05, 0, -1], st2)))), c(m(norm(mix3([0.05, 1, 0.15], [-0.80, 0.55, 0.15], st2))))); else go(chestM(D.shX + (0.078 - 0.022 * st2) * H, D.cY + (0.034 - 0.058 * st2) * H, (0.150 - 0.016 * st2) * H), [0.7, -0.95, -0.3], c(m([-0.1, 0.1, 1])), c(m([0.22, 0.95, 0.35]))); want('open', K[2] * (my ? lerp(1, 0.45, st2) : 1 - 0.25 * st2)); break; }
        case 'cheer': { // yumruklar göğsün önünden yukarı fırlar; çökerken dirsekler kırılır; iki kol aynı yükseklikte değildir
          const k = via(0.020, 0.010, 0.140), dip = clamp((p.crouch ?? 0) * 1.6), hi = my ? 0.262 : 0.225; go(chestM(D.shX + ((my ? 0.045 : 0.080) + 0.012 * Math.sin(t * 7 + 2 * i)) * H, D.shY + (hi * lerp(1, 0.92, D.k) - 0.090 * dip) * H, (0.035 + 0.030 * dip) * H), [1, -0.35, -0.25], c(m([-0.45, 0, 0.9])), c(m([0.10, 1, 0.08])), k); want('grip', K[2] * (my ? 0.95 : 0.55)); break; }
        case 'stretch': { // gerinme: bir kol yukarı uzanır, öteki dirsekten kırık, yumruğu başın yanında; gövde kısa kolun yanına yatar
          const k = via(0.015, 0.020, 0.140), wob = 0.002 * H * Math.sin(t * 29 + i) * ss(0.6, 0.9, t); if (my) go(chestM(D.shX + 0.030 * H, D.shY + (0.268 + 0.012 * D.k) * H * (1 - 0.06 * D.k) + wob, 0.020 * H), [1, 0.1, -0.5], c(m([-0.7, 0, 0.7])), c(m([-0.05, 1, -0.10])), k); else go(chestM(D.shX + 0.035 * H, D.shY + 0.052 * H + wob, 0.040 * H), [1, 0.35, -0.4], c(m([-0.2, 0.1, 1])), c(m([-0.55, 0.8, -0.05])), k); want(my ? 'open' : 'grip', K[2] * 0.85); break; }
        default:
      }
    };
    joint = true; for (const q of solo && i ? NONE : G2) { // konuşan eller (person-act.js → planOf)
      const me = solo || i === q.side, e = (me ? q.e : q.e2 ?? q.e) * (!me && (q.type === 'ask' || q.type === 'bang') ? [0.85, 0, 0.45][q.form ?? 0] : !me && (q.type === 'wide' || q.type === 'shrug') ? 0.88 : 1) /* iki kol simetrik kalkmaz: öteki geç, alçak ya da hiç */ * free * (1 - 0.6 * w), big = e, F = (x, y, z) => chestM(x * H, y + 0.012 * H * (q.hit ?? 0), z * H * amp), beat = (M.loud ?? 0) * 0.036 * H; if (e <= 0) continue;
      switch (q.type) {
        case 'talk': { // sırayla biçimden biçime geçer; hepsi önce tam ağırlıkla kurulur, sonra e kadarı duran kola karışır
          const st0 = { up: st.up, lo: st.lo, hq: st.hq }, g0 = { ...g }, X = D.shX / H, bt = q.still ? 0 : beat, back = (k) => { st = mixArm(st, st0, k); for (const n in CURL) g[n] = lerp(g[n], g0[n], k); };
          for (const f of q.forms) {
            const k = me ? f.k : f.k2, fl = (q.still ? 0.15 : 1) * who.size, pq2 = id.ph + 1.4 * i, sw = fl * (0.013 * Math.sin(q.d * 1.7 + pq2) + 0.006 * Math.sin(q.d * 3.1 + 2 * pq2)), /* sözün içinde el havada donmaz: vurgular arasında küçük, kişiye özgü bir yol çizer */ sy = fl * H * (0.012 * Math.sin(q.d * 2.3 + 1.7 * pq2) + 0.006 * Math.sin(q.d * 3.7 + pq2)), sz = fl * 0.014 * Math.sin(q.d * 1.9 + 2.3 * pq2);
            if (!me && f.form !== 'offer' && f.form !== 'frame' && f.form !== 'clasp' && f.form !== 'chin') { back(k); continue; } // tek elle konuşurken öteki kol iner
            switch (f.form) {
              case 'palm': reach(F(X + 0.026 + sw, D.wY + 0.074 * H - bt + sy, 0.155 + 0.5 * bt / H + sz), k, [0.7, -0.95, -0.4], cd(m([-0.40, 0.88, 0.12])), cd(m([0.04, 0.12, 1]))); want('open', k * 0.45); break;
              case 'offer': reach(F(X + (me ? 0.020 : 0.004) + sw, D.wY + (me ? 0.078 : 0.050) * H - (me ? 1 : 0.45) * bt + sy, (me ? 0.158 : 0.122) + sz), k, [0.65, -0.95, -0.4], cd(m([-0.45, 0.85, 0.12])), cd(m([0.10, 0.12, 1]))); want('open', k * (me ? 0.5 : 0.3)); break;
              case 'chop': reach(F(X * 0.78 + sw, D.wY + 0.098 * H - 1.6 * bt + sy, 0.162 + sz), k, [0.75, -0.9, -0.35], cd(m([-1, 0.05, 0.05])), cd(m([-0.06, 0.18, 1]))); want('open', k * 0.35); break;
              case 'pinch': reach(F(X * 0.82 + sw, D.cY - 0.010 * H - 1.1 * bt + sy, 0.150 + sz), k, [0.7, -0.95, -0.2], cd(m([-0.60, -0.15, 0.65])), cd(m([-0.20, 0.62, 0.75]))); want('pinch', k); break;
              case 'frame': reach(F(X * 0.72 + 0.6 * sw, D.wY + (me ? 0.090 : 0.066) * H + (me ? -1 : 0.5) * bt + sy, (me ? 0.152 : 0.136) + sz), k, [0.85, -0.8, -0.35], cd(m([-1, 0.18, 0])), cd(m([-0.10, 0.22, 1]))); want('open', k * 0.3); break;
              case 'sweep': reach(F(X * 0.55 + 0.085 * ss(0.15, 1.0, f.d) + 0.5 * sw, D.wY + 0.070 * H - 0.7 * bt + sy, 0.158 + sz), k, [0.8, -0.8, -0.4], cd(m([-0.10, -1, 0.10])), cd(m([0.15 + 0.35 * ss(0.15, 1.0, f.d), 0.02, 1]))); want('open', k * 0.45); break;
              case 'clasp': reach(chestM((q.still ? 0.020 : 0.018) * H + (q.still ? 0 : s * 0.008 * H * Math.sin(q.d * 1.7 + id.ph)) /* kavuşmuş eller birlikte gezinir */, D.wY + ((q.still ? -0.022 : 0.016) + 0.012 * i) * H - 1.1 * bt + (q.still ? 0 : 0.009 * H * Math.sin(q.d * 2.3 + id.ph)), D.wd + (0.056 - 0.010 * i + 0.030 * D.bel) * H + (D.armOut ? 0.03 * H : 0)), k, [0.95, -0.45, -0.3], cd(m([-0.35, 0.25, -0.9])), cd(m([-0.85, -0.10, 0.25]))); want('grip', k * 0.42); break;
              case 'tick': reach(F(X * 0.86 + sw, D.cY + 0.004 * H - 1.2 * bt + sy, 0.150 + sz), k, [0.7, -0.95, -0.2], cd(m([-0.90, -0.1, 0.30])), cd(m([-0.02, 0.80, 0.60]))); want('point', k); break;
              case 'chin': if (me) { reach(hv(m([0.13, -0.80, 0.36])), k, [0.35, -1, 0.1], cd(m([-0.45, 0.35, -0.8])), cd(m([-0.25, 0.85, 0.05]))); want('grip', k * 0.7); } else { reach(chestM(-0.030 * H, D.wY + 0.020 * H, D.wd + (0.036 + 0.03 * D.bel) * H + (D.armOut ? 0.03 * H : 0)), k, [0.9, -0.6, -0.2], cd(m([0, 0.35, -1])), cd(m([-0.95, 0.05, 0.05]))); want('rest', k * 0.8); } break; // bir el çenede, öteki kol gövdenin önünde ona destek
              default: back(k); // dinlenme
            }
          }
          st = mixArm(st0, st, e); for (const n in CURL) g[n] = lerp(g0[n], g[n], e); break; }
        case 'idle': { // person-move.js → fidget
          if (q.kind === 'neck') { if (me) { reach(chestM(D.shX + 0.090 * H, D.shY + 0.004 * H, 0.085 * H), ss(0, 0.55, e), [0.6, -1, 0.1], cd(m([-0.95, 0, 0.25])), cd(m([-0.35, 0.75, -0.35]))); reach(hv(m([0.46, -0.66, -0.46 + 0.03 * Math.sin(q.d * 7) * ss(0.7, 0.9, q.d)])), ss(0.35, 1, e), [0.75, -0.7, 0.45], cd(m([-0.75, 0, 0.6])), cd(m([-0.45, 0.35, -0.80]))); want('rest', e * 0.8); } }
          else if (q.kind === 'cuff') { const y = D.wY + 0.006 * H, z = D.wd + (0.075 + 0.03 * D.bel) * H; if (me) reach(chestM(-0.030 * H, y + (0.022 + 0.004 * Math.sin(q.d * 8)) * H, z + 0.022 * H), e, [0.9, -0.7, -0.2], cd(m([-0.1, -0.75, -0.65])), cd(m([-0.95, -0.15, 0.1]))); else reach(chestM(0.002 * H, y, z), e, [0.9, -0.8, -0.3], cd(m([0, -0.45, -0.9])), cd(m([-0.95, 0.05, 0.25]))); want(me ? 'pinch' : 'rest', e * 0.7); }
          else if (q.kind === 'hip') { if (me) { reach(place(P0, [s * (D.pw + 0.016 * H + (D.armOut ? 0.02 * H : 0)), D.hipY + 0.052 * H, 0.006 * H]), e * (1 - sit), [1, 0.05, -0.45], cd(m([-0.9, -0.3, -0.25])), cd(m([-0.35, -0.55, 0.75]))); want('grip', e * 0.6 * (1 - sit)); } }
          break; }
        case 'ask': { const k = big; reach(F(D.shX / H + 0.045, D.wY + 0.072 * H, 0.150), k, [0.5, -1, -0.4], cd(m([-0.12, 1, 0.1])), cd(m([0.38, 0.10, 1]))); want('open', k * 0.75); break; }
        case 'bang': { const an = M.mood === 'angry'; reach(F(D.shX / H + 0.012, D.cY - (an ? 0.030 : 0.012) * H - 1.6 * beat, 0.165), big, [0.8, -0.8, -0.3], cd(m([-1, 0.12, an ? -0.1 : 0.2])), cd(m([0.05, 0.42, 1]))); want(an ? 'grip' : 'open', e * (an ? 0.95 : 0.7)); break; }
        case 'you': if (me) { reach(F(D.shX / H * 0.6, D.cY - 0.022 * H, 0.215), big, [0.55, -0.95, -0.2], cd(m([-0.5, 0.85, 0.1])), cd(m([-0.08, 0.16, 1]))); want('open', e * 0.65); } break;
        case 'point': if (me) { reach(F(D.shX / H * 0.9, D.cY + 0.022 * H, 0.245), big, [0.6, -0.9, -0.2], cd(m([-0.6, -0.8, 0])), cd(m([0.02, 0.10, 1]))); want('point', e); } break;
        case 'me': if (me) { reach(chestM(-0.004 * H, D.cY + 0.004 * H, D.cd + 0.034 * H), e, [0.9, -0.55, -0.1], cd(m([0.1, 0, -1])), cd(m([-0.92, 0.32, 0.12]))); want('open', e * 0.4); } break;
        case 'heart': reach(chestM(0.006 * H, D.cY + (me ? 0.012 : -0.010) * H, D.cd + (me ? 0.032 : 0.046) * H), e, [0.9, -0.55, -0.1], cd(m([0.1, 0, -1])), cd(m([-0.90, 0.38, 0.10]))); want('open', e * 0.45); break;
        case 'plead': reach(chestM(0.0125 * H, D.cY - 0.012 * H, 0.135 * H), e, [0.9, -0.7, -0.1], cd(m([-1, 0, 0])), cd(m([-0.02, 0.88, 0.45]))); want('open', e * 0.6); break;
        case 'stop': if (me) { reach(F(D.shX / H + 0.014 + 0.022 * Math.sin(q.d * 10.5) * ss(0.2, 0.4, q.d), D.cY + 0.030 * H, 0.180), big, [0.8, -0.85, -0.2], cd(m([0, 0.15, 1])), cd(m([0.05, 1, 0.12]))); want('open', e * 0.8); } break;
        case 'shrug': reach(chestM(D.shX + 0.078 * H, D.wY + 0.070 * H, 0.115 * H), e, [0.3, -1, -0.5], cd(m([0, 1, 0.15])), cd(m([0.75, 0.1, 0.65]))); want('open', e * 0.85); break;
        case 'wide': reach(F(D.shX / H * 0.7 + 0.15 * ss(0.05, 0.6, q.d), D.cY - 0.005 * H, 0.150), big, [0.6, -0.9, -0.4], cd(m([-0.75, 0.15, 0.6])), cd(m([0.45, 0.55, 0.65]))); want('open', e * 0.9); break;
        case 'small': if (me) { reach(F(D.shX / H * 0.7, D.cY + 0.030 * H, 0.155), big, [0.7, -0.9, -0.1], cd(m([-0.55, -0.1, 0.7])), cd(m([-0.25, 0.75, 0.60]))); want('pinch', e); } break;
        case 'think': if (me) { reach(hv(m([0.13, -0.80, 0.36])), e, [0.35, -1, 0.1], cd(m([-0.45, 0.35, -0.8])), cd(m([-0.25, 0.85, 0.05]))); want('grip', e * 0.75); } break;
        case 'wave': if (me) { const o = Math.sin(q.d * 13); reach(chestM(D.shX + (0.112 + 0.020 * D.k + 0.036 * o) * H, D.shY + (0.110 + 0.03 * D.k) * H, 0.065 * H), e, [0.9, -0.75, -0.1], cd(m([0.05, 0, 1])), cd(m([0.28 * o + 0.05, 1, 0.05]))); want('open', e * 0.85); } break;
        case 'count': if (me) { reach(chestM(D.shX + 0.052 * H, D.shY + 0.006 * H, 0.130 * H), e, [0.7, -0.95, -0.2], cd(m([-0.15, 0, 1])), cd(m([-0.02, 1, 0.05]))); want('count', e); g.N = q.n; } break;
        default:
      }
    }
    joint = false; if (aT === 'pat' && act.pat && (solo || act.pat.left ? !i : i)) { // okşama: avuç aşağı, parmaklar ileri; el karşıdakinin başında (film.js → patTo)
      const q = act.pat, f = norm([q.p[0] - s * D.shX, -0.30 * Math.hypot(q.p[0] - s * D.shX, q.p[2]), q.p[2]]);
      reach(add(q.p, f, -0.5 * D.hand), q.k, [0.7, -0.55, -0.45], norm([0, -1, 0.12]), f); want('open', q.k * 0.55); want('rest', q.k * 0.45);
    }
    if (p.wheel && p.wheel.w > 0) { // tekerlekli sandalye: el çemberi üstten kavrar, öne iter, bırakıp geri döner
      const W = D.chair, ph1 = (p.wheel.ph * W.push) % 1, on = ph1 < 0.52, u = on ? ph1 / 0.52 : (ph1 - 0.52) / 0.48, th = on ? lerp(-0.42, 0.92, u) : lerp(0.92, -0.42, ss(0, 1, u)), out = on ? 0 : 0.020 * H * Math.sin(Math.PI * u), k = p.wheel.w * (hold ? 0 : 1) * (1 - lk) * (gest || env <= 0 ? 1 - env : 1), rr = W.r * 0.93 + 0.012 * H + (on ? 0 : 0.012 * H * Math.sin(Math.PI * u)), tan = [0, -Math.sin(th), Math.cos(th)];
      reach(add([s * (W.x + 0.022 * H + out), W.r + rr * Math.cos(th), W.z + rr * Math.sin(th)], tan, -0.035 * H), k, [0.8, 0.1, -0.9], [-s * 0.55, -Math.cos(th) * 0.85, -Math.sin(th) * 0.85], add([-s * 0.10, 0, 0], tan, 0.9)); want(on ? 'grip' : 'rest', k * (on ? 0.7 : 0.8));
    }
    if (cane && i) { // baston: kol yanında, avuç sapın üstünde; öteki ayakla birlikte ileri gider. El başka işteyse baston koldan sarkar
      const busy = Math.max(hold ? 1 : 0, ss(0, 0.5, Math.abs(a - 0.12) + Math.abs(sw0)), lk, lie, TWO.has(aT) ? env : 0), z = (L?.d ?? 0) * w, k = cane.k = 1 - busy, U = D.hand / 0.1, r = 0.0078 * H;
      const g0 = mix3([pel[0] * 0.5 - (D.shX + 0.034 * H + D.bel * 0.012 * H), 0.408 * H, 0.060 * H + 0.50 * z], [-D.hipX * 1.55, Math.max(0.40 * H, hipSit + 0.075 * H), D.leg * 1.05], sit), dir1 = norm(mix3([0.12, -1, 0.22], [0.10, -0.55, 0.85], sit)), pm = [0.96, 0.10, -0.20], pn = norm(add(pm, dir1, -dot(pm, dir1)));
      reach(add(add(g0, dir1, -0.56 * D.hand), pn, -(0.012 * U + r)), k, [0.55, -0.35, -1], pm, dir1); want('grip', k); cane.tip = mix3([g0[0] - 0.012 * H, 0.7 * (L?.h ?? 0) * w, 0.066 * H + 0.92 * z], [g0[0] - 0.03 * H, 0, g0[2] + 0.055 * H], sit); cane.r = r;
    }
    if (raise > 0.3 && !(cane && i)) want('open', raise);
    if (inward > 0.3 && fwd > 1.1) want('open', 0.5);
    const both = Math.max(0, Math.min(-(p.swingL ?? 0), -(p.swingR ?? 0)));
    if (!M1 && (aT === 'catch' || aT === 'take' || (!hold && (aT === 'throw' || aT === 'give')))) { const k = ss(0.2, 0.7, both) * letGo * (one && !i ? 1 - hk : 1), c0 = holdAt(D, 'hands', both, 0.2, 0, cv, hv); reach(add(c0, cd(m([0.2, 0, -0.02]))), k, [0.75, -0.75, -0.35], cd(m([-1, 0.25, 0])), cd(m([-0.1, 0.35, 1]))); want('open', k); }
    if (one) { if (i) {
      const k = (M1 ? 1 : ss(0, 0.6, Math.max(0, -(p.swingR ?? 0)) + lk * 0.5)) * letGo * hk, sc = hold.scale ?? 1, dn = M1?.down && one.top !== false ? M1.k : 0, eat = aT === 'eat' ? act.eat?.r ?? env : 0, r = one.r * sc, U = D.hand / 0.1, c1 = meetAt(D, act, gripAt(D, hold.kind, hold.mode, both, r, eat, cv, hv, sc, tip, sit)), pm = cd(norm(mix3(mix3(one.palm, one.eat?.palm ?? one.palm, eat), [0.25, -1, 0.10], dn))), fd1 = cd(norm(mix3(mix3(one.dir, one.eat?.dir ?? one.dir, eat), [0.10, -0.45, 0.9], dn))), pn = norm(add(pm, fd1, -dot(pm, fd1)));
      if (sit > 0) { const lapY = Math.max(LK[1].root[1], LK[1].mid[1]) + D.lR[0] + 0.012 * H + r; c1[1] = lerp(c1[1], Math.max(c1[1], lapY), sit * (1 - eat) * (1 - lie) * (1 - clamp(M1?.k ?? 0))); } // oturan: eşya uyluğun içine gömülmez, üstünde durur
      reach(add(add(add(c1, cd([one.at * sc, (one.up ?? 0) * D.hand, 0])), fd1, -one.along * D.hand), pn, -(0.013 * U + r)), k, [0.6, -1, -0.35], pm, fd1); want('wrap', k); if (M1?.loose) want('open', k * M1.loose); wrapA = one.curl ?? clamp(0.0535 * U / (r + 0.0085 * U), 0.5, 2.6); held.k = k;
    } } else if (hold && !['balloon', 'umbrella', 'sign'].includes(hold.kind)) {
      const k = (M1 ? 1 : ss(0, 0.6, both + lk * 0.5)) * letGo * hk, r = Math.min((HR ?? 0.2) * (hold.scale ?? 1), 0.19 * H), U = D.hand / 0.1, c0 = add(meetAt(D, act, holdAt(D, hold.mode === 'carry' ? 'carry' : 'hands', both, r, aT === 'eat' ? act.eat?.r ?? env : 0, cv, hv, hold.kind)), [0, -0.060 * H * (hold.read ?? 0), 0.035 * H * (hold.read ?? 0)]) /* okurken kitap kucağa doğru iner (film.js → hold.read) */;
      const plate = FLAT.has(hold.kind) && hold.mode !== 'carry' ? 1 - (M1?.down ? M1.k : 0) : 0;
      if (plate < 1 && hold.kind === 'gift') { reach(add(c0, cd(m([r * 0.60, -r * 0.93 - 0.012 * U, -0.42 * D.hand]))), k, [0.75, -0.75, -0.35], cd(m([-0.22, 1, 0])), cd(m([-0.22, 0.05, 1]))); want('open', k * 0.45); want('rest', k * 0.55); } /* kutu iki avucun üstünde taşınır: eller altındadır, parmaklar öne uzanır */ else if (plate < 1) { reach(add(c0, cd(m([r * 0.97 + 0.012 * U, -r * 0.22, -0.60 * D.hand]))), k, [0.75, -0.75, -0.35], cd(m([-1, 0.25, 0])), cd(m([-0.15, 0.25, 1]))); if (hold.kind === 'gift') want('open', k * 0.9); else { want('wrap', k); wrapA = clamp(0.0535 * U / (r + 0.0085 * U), 0.4, 2.6); } }
      if (plate > 0) { reach(add(c0, cd(m([r * 0.62, -0.040 * H, -r * 0.42]))), k * plate, [0.75, -0.85, -0.2], cd(m([0.1, 1, 0])), cd(m([-0.35, 0.05, 1]))); want('open', k * plate * 0.75); } // tabak alttan, açık avuçla taşınır
    } else if (hold && !i) { // balon, şemsiye, tabela: sol elde
      const t = add(meetAt(D, act, leftAt(D, hold.kind, cv, spareOf(act))), cd([0.10 * D.hand, 0, -0.45 * D.hand])); reach(t, hk * letGo, [0.6, -0.9, -0.3], cd([-1, 0, -0.18]), cd([-0.18, 0.12, 1])); want('grip', hk * letGo); // sap yumruğun içinden geçer: başparmak üstte
    }
    for (const q of plays) perform(q); // önce biten hareketin inen kolu, sonra sürenin
    if (env > 0) switch (aT) {
      case 'eat': if (!hold) { reach(hv([s * 0.16, -0.46, 0.56]), env, [0.7, -0.8, 0.1], cd(m([-0.6, 0.2, -0.7])), cd(m([-0.4, 0.8, 0]))); want('grip', env); } break;
      case 'hug': { // karşıdakinin sırtına uzanır; boyu kısaysa kollar aşağı iner
        // Bir kol karşıdakinin omzunun üstünden, öteki altından dolanır; eller sırtın ortasında buluşur. act.hug: { d: aradaki uzaklık, h: karşıdakinin boyu, side } (person-act.js → hugGap)
        const G = hg ?? { d: 0.16 * H, h: H }, over = (i ? 1 : -1) * hgS > 0; if (G.spare && !i) break; // balon, şemsiye ya da tabela tutan kol sarılmaz
        if (G.neck) { // hayvan: iki kol boyna dolanır, biri üstten öteki alttan
          const N = G.neck, l = Math.hypot(N[0], N[2]) || 1, v = [N[0] / l, 0, N[2] / l], w = [v[2], 0, -v[0]], hi = over ? 1 : -1, t0 = add(add([N[0], N[1] + hi * G.r * 0.35, N[2]], v, G.r * 0.75), w, s * G.r * 0.55); reach(t0, env, [0.9, -0.55, -0.2], add([-v[0] * 0.75, over ? -0.55 : 0.35, -v[2] * 0.75], w, -s * 0.35), add([v[0] * 0.55, over ? -0.10 : 0.10, v[2] * 0.55], w, -s * 0.80)); want('rest', env * 0.7); break; }
        if (G.toon) { reach([s * G.toon * 0.95, clamp(G.h * 0.36, 0.30 * H, D.shY - 0.05 * H), G.d - 0.02 * H], env, [1, -0.35, -0.1], [-s * 0.95, 0, 0.2], [-s * 0.35, over ? 0.12 : -0.05, 0.93]); want('open', env * 0.55); break; } // yuvarlak gövdeli çizgi karakter: eller yanlarından sarar
        const up = up2 / Math.max(env, 1e-3), hy = pel[1] - D.hipY, z = clamp(G.d + lerp(0.098, 0.03, up) * G.h, 0.13 * H, 0.52 * H), y = clamp(G.h * (over ? 0.71 : 0.60), 0.24 * H, D.shY + 0.02 * H + hy); // y ve z yerden ölçülür: çöken ya da eğilen de sırtın ortasını bulur
        reach([s * lerp(over ? 0.004 : 0.036, 0.098, up) * G.h, y, z], env, [1, over ? 0.05 : -0.55, 0], cd(m([lerp(-0.25, -0.95, up), 0, lerp(-0.95, -0.2, up)])), cd(m([lerp(-0.95, -0.35, up), over ? -0.25 : 0.20, lerp(0.10, 0.9, up)]))); want('open', env * 0.55); break; }
      case 'door': if (gest && act.door?.bar) { // dik kulp (buzdolabı): avuç kulpa yandan yaslanır, parmaklar arkasından dolanır (film.js → doorHand)
        const T = act.door.p, k = act.door.k, r = act.door.r, U = D.hand / 0.1, f = norm([T[0] - root[0], 0, T[2] - root[2]]), pn = [-s * f[2], 0, s * f[0]], o = r + 0.013 * U; reach([T[0] - f[0] * 0.60 * D.hand - pn[0] * o, T[1], T[2] - f[2] * 0.60 * D.hand - pn[2] * o], k, [0.6, -1, -0.35], pn, f); want('wrap', k); wrapA = clamp(0.0535 * U / (r + 0.0085 * U), 0.5, 2.6); break; }
        if (gest && act.door) { // topuz: avuç üstten kavrar, bilek topuzun gerisindedir; kanat dönerken el topuzla gider (film.js → doorHand)
        const T = act.door.p, k = act.door.k, r = act.door.r, U = D.hand / 0.1, f = norm([T[0] - root[0], 0, T[2] - root[2]]); reach([T[0] - f[0] * 0.62 * D.hand, T[1] + r + 0.013 * U, T[2] - f[2] * 0.62 * D.hand], k, [0.6, -1, -0.35], [0, -1, 0], f); want('wrap', k); wrapA = clamp(0.0535 * U / (r + 0.0085 * U), 0.5, 2.6); } break;
      case 'sad': case 'sleep': break;
      default:
    }
    if (wk.run || G.arm > 1) want('grip', 0.65 * w * (1 - lk));
    if (paws) want('grip', paws * 0.5);
    // Dirsek ve bilek
    const mid = add(root, qrot(st.up, [0, -1, 0]), D.ua), end = handAt(), fdir = qrot(st.lo, [0, -1, 0]), hQ = st.hq; palm = qrot(hQ, [-s, 0, 0]);
    uB.q = qmul(st.up, i ? RA : RAi); uB.p = root; uB.r = i ? mir(D.sh) : D.sh;
    // El istenen yöne döner; ön kol bu dönüşün yarısını üstlenir.
    const fQ = qslerp(st.lo, frame(fdir, palm), 0.55);
    fB.q = qmul(fQ, i ? RA : RAi); fB.p = mid; hB.q = qmul(hQ, i ? RA : RAi); hB.p = end;
    g.A = wrapA; fingers[i] = g; hands[i] = { p: end, q: hQ, palm };
    if (cane && i) { const U = D.hand / 0.1; cane.grip = add(add(end, qrot(hQ, [0, -1, 0]), 0.56 * D.hand), qrot(hQ, [1, 0, 0]), 0.012 * U + cane.r); cane.hook = add(mix3(mid, end, 0.55), [0, -D.aR[2] * 1.6 - 0.004 * H, 0]); cane.fwd = qrot(hQ, [0, 0, 1]); }
    if (one && i) { const sc = hold.scale ?? 1; held.p = add(add(add(end, qrot(hQ, [0, -1, 0]), one.along * D.hand), qrot(hQ, [1, 0, 0]), 0.013 * D.hand / 0.1 + one.r * sc), cd([-one.at * sc, -(one.up ?? 0) * D.hand, 0])); }
  }
  // ── Bacak kemikleri ──
  for (const [f, i] of [[FL, 0], [FR, 1]]) {
    const T = bones[i ? B.tR : B.tL], K = bones[i ? B.sR : B.sL], A = bones[i ? B.aR : B.aL], O = bones[i ? B.oR : B.oL], kn = LK[i], root = kn.root;
    T.q = kn.up; T.p = root; K.q = kn.lo; K.p = kn.mid; A.q = f.q; A.p = kn.end; O.q = qmul(f.q, qx(f.toe)); O.p = place(A, O.r);
  }
  const drop = 0.115 * H * Math.abs(Math.sin(rigZ)) + 0.075 * H * Math.abs(Math.sin(rigX));
  return { head, fingers, hands, held, tip, cane, pelvis: P0, rigX, rigZ, raise: drop, down, cv, hv, chestQ: cq, wgt, sit, w, soles, loose: lie > 0.02 || tuck > 0.05 || down > 0.06 };
}
/** Tek elle tutulan eşyanın yeri: el onu kavramışsa elin gerçek yerinden, yoksa (bırakılırken) hedefinden. Tek elle tutulmuyorsa null. */
export function gripPoint(D, last, info, mode, both, eat, scale) {
  const g = GRIP[info.kind]; if (!g) return null;
  const c = gripAt(D, info.kind, mode, both, g.r * scale, eat, last.cv, last.hv, scale, last.tip, last.sit); const c2 = meetAt(D, last.p?.act, c); return last.held?.kind === info.kind && last.held.p ? mix3(c2, last.held.p, last.held.k) : c2;
}
/** Eşyanın iki el arasındaki yeri (gövde uzayı): both, kolların öne kalkışı (radyan). */
export function holdAt(D, mode, both, r, eat, cv, hv, kind) {
  const H = D.H;
  if (mode === 'carry') return cv([0, D.wY + 0.07 * H, D.cd + r * 0.95 + 0.012 * H]);
  const a = clamp(both, 0.5, 2.6), R = D.ua + D.fa * 0.78, up = HOLD_UP[kind] ?? 0.95, small = !!GRIP[kind], top = D.shY + 0.012 * H - r * (small ? 0.6 : up), c = cv([0, a < 1.7 ? Math.min(top, D.shY - R * Math.cos(a) - 0.02 * H) : D.shY - R * Math.cos(a) - 0.02 * H, Math.max(D.cd + r * 0.9, R * Math.sin(a))]);
  return eat > 0 ? mix3(c, hv([0, small ? -0.40 : Math.min(-0.66, -0.36 - up * r / D.hh), 0.46 + r * 0.5 / D.hh]), eat) : c;
}
/** Uzanırken elin hedefi: act.reach = { p: nokta (gövde uzayı), k } (film.js → reachTo). Veren ile alan aynı noktada buluşur, eşya havada kaymaz. */
export const meetAt = (D, act, c) => (act?.reach ? mix3(c, act.reach.p, act.reach.k) : c);
export const leftAt = (D, kind, cv, spare = null) => {
  let x = D.shX + 0.075 * D.H, z = (kind === 'balloon' ? 0.11 : 0.125) * D.H; const y = kind === 'balloon' ? D.shY - 0.035 * D.H : D.cY - 0.03 * D.H;
  if (spare) { const to = spare.back ? [D.shX + 0.06 * D.H, -0.19 * D.H] : [D.shX + 0.15 * D.H, 0.02 * D.H], a = Math.atan2(z, x), b = Math.atan2(to[1], to[0]), r = Math.hypot(x, z) + (Math.hypot(...to) - Math.hypot(x, z)) * spare.k, v = a + (b - a) * spare.k; x = Math.cos(v) * r; z = Math.sin(v) * r; } // gövdenin yanından dolanır
  return cv([x, y, z]);
};
/** Sarılırken tek elde taşınan eşyanın yana alınma payı: { back: arkaya mı, k: 0–1 } ya da null. */
export const spareOf = (act) => (act?.type === 'hug' && act.hug?.spare ? { back: act.hug.spare.back, k: act.env ?? 0 } : null);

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
    const leg = 1 - ss(D.hipY - 0.045 * H, D.hipY + 0.022 * H, y), side = ss(-(0.012 + 0.020 * D.tod) * H, (0.012 + 0.020 * D.tod) * H, x) /* yeni yürüyende gövde dar, adım geniştir: iki uyluk arasındaki geçiş yumuşak olmazsa etek ortadan basamak yapar */, kn = 1 - ss(D.hipY - D.leg - 0.028 * H, D.hipY - D.leg + 0.028 * H, y), an = 1 - ss(D.ankY - 0.01 * H, D.ankY + 0.03 * H, y);
    const sp = ss(lerp(D.hipY, D.wY, 0.5), D.wY, y);
    out.push([B.P, (1 - leg) * (1 - sp)], [B.S, sp]);
    for (const [k, sd] of [[side, 0], [1 - side, 4]]) if (k > 0) out.push([B.tL + sd, leg * k * (1 - kn)], [B.sL + sd, leg * k * kn * (1 - an)], [B.aL + sd, leg * k * kn * an]);
    return out;
  }
  const dx = ax - D.sh[0], dy = y - D.sh[1], t = dx * D.adir[0] + dy * D.adir[1], n = dx * D.adir[1] - dy * D.adir[0], far = 0.05 * H * ss(0.15 * H, 0.19 * H, t), arm = (part === 'bust' ? 0 : 1) /* büst kola bağlanmaz: omzun iç yanındaki noktaları kol kalkınca omuz ekleminin çevresinde aşağı dönüp göğsün kumaşından çıkıyordu (ten rengi leke) */ * ss(-0.004 * H, 0.062 * H, t) * (fields ? ss(-0.010 * H, 0.014 * H, fields[0](ax, y, z) - fields[1](ax, y, z)) : part === 'armskin' ? lerp(ss(D.aR[0] + off + 0.020 * H + far, D.aR[0] + off + 0.003 * H + far, n), 1, ss(0.03 * H, 0.07 * H, t)) /* kolun teni omuzdan öteye bütünüyle kola bağlıdır: kalın kolda iç yandaki noktalar (eksenden aR'den uzak) gövdeye bağlanıyor, kol kalkınca yerinde kalıp göğsün kumaşından ten rengi leke olarak çıkıyordu */ : ss(D.aR[0] + off + 0.020 * H + far, D.aR[0] + off + 0.003 * H + far, n)) * ss(D.sh[0] - 0.03 * H, D.sh[0] + 0.012 * H, ax + Math.max(0, -dy) * 0.0);
  const fo = ss(D.ua - 0.03 * H, D.ua + 0.03 * H, t), ha = ss(D.ua + D.fa - 0.014 * H, D.ua + D.fa + 0.014 * H, t), cl = (part === 'bust' ? 0.35 : 1) * (1 - arm) * ss(0.02 * H, D.sh[0], ax) * ss(D.cY - 0.02 * H, D.shY, y) * 0.85, b = 1 - arm - cl;
  const s1 = ss(D.hipY + 0.01 * H, D.wY, y), s2 = ss(lerp(D.hipY, D.wY, 0.8), lerp(D.wY, D.cY, 0.75), y);
  const leg = (1 - ss(D.hipY - 0.045 * H, D.hipY + 0.022 * H, y)) * (1 - 0.15 * D.tod), side = ss(-(0.012 + 0.020 * D.tod) * H, (0.012 + 0.020 * D.tod) * H, x) /* yeni yürüyende gövde dar, adım geniştir: iki uyluk arasındaki geçiş yumuşak olmazsa etek ortadan basamak yapar */, pv = b * (1 - s1); // üst giysinin kalçadan aşağı inen eteği, altındaki pantolonla aynı ağırlıkla uyluğa bağlanır: adımda ve otururken pantolon etekten dışarı taşmaz
  out.push([B.P, pv * (1 - leg)], [B.tL, pv * leg * side], [B.tR, pv * leg * (1 - side)], [B.S, b * s1 * (1 - s2)], [B.C, b * s1 * s2], [B.cL + s, cl], [B.uL + s, arm * (1 - fo)], [B.fL + s, arm * fo * (1 - ha)], [B.hL + s, arm * fo * ha]);
  return out;
};

// ───────────────────────── Yontma: çıplak gövde ölçüsü üstüne giysiler ─────────────────────────
function torsoField(D, o0, straight = false) { // o: kumaşın payı. e: omuz ekleminin yeri (kol kalkınca köprücükle yükselir)
  const H = D.H, c = [0.010 * H, D.shY + 0.030 * H, -0.012 * H], fem = D.male || D.k >= 0.8 ? 0 : 1 - 0.55 * D.k, cl = straight ? 1 : 0, yHip = D.wY + 0.055 * H, yBel = D.wY + 0.112 * H; // bu yüksekliklerin üstünde kalça ve göbek yüzeyi etkilemez: hesaplanmaz
  return (ax, y0, z, e = D.sh) => {
    const o = straight ? o0 + 0.005 * H * ss(D.wY, D.hipY, y0) : o0, y = straight ? Math.max(y0, D.hipY + 0.012 * H) : y0; // üst giysi kalçadan aşağı düz iner
    let d = ell(ax, y - D.cY + 0.010 * H, z + 0.002 * H, D.cw + o, 0.128 * H + o, D.cd + o);
    d = smin(d, cone(ax, y, z, c, e, D.shR * 0.92 + o * 0.7, D.shR * 0.74 + o * 0.35), 0.045 * H);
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
function armField(D, o, { to = 1, cuff = 0, puff = 0, blouse = 0 } = {}) { // to: 0–1 (kolun ne kadarı; 1 bilek), blouse: ribananın üstünde toplanan kumaş
  const L = D.ua + D.fa, end = L * to, r = D.aR, H = D.H;
  return (ax, y, z) => {
    const dx = ax - D.sh[0], dy = y - D.sh[1], tr = dx * D.adir[0] + dy * D.adir[1], t = clamp(tr / L, 0, 1), px = dx - D.adir[0] * t * L, py = dy - D.adir[1] * t * L, pz = z - D.sh[2], n = Math.sqrt(px * px + py * py + pz * pz);
    const u = t * L / D.ua, w = clamp((t * L - D.ua) / D.fa), R = u < 1 ? lerp(r[0], r[1], ss(0, 1.1, u)) + 0.0045 * H * Math.sin(Math.PI * clamp(u * 1.25)) : lerp(r[1], r[2], w ** 0.9) + 0.0052 * H * Math.sin(Math.PI * clamp(w * 1.35)); // pazı ve ön kol dolgunluğu, ince bilek
    let d = n - (R + o * (0.62 + 0.38 * ss(0.10, 0.45, t)) * (1 + puff * Math.sin(Math.PI * clamp(t / to))) + cuff * ss(end - 0.03 * H, end, t * L) + (blouse ? blouse * (gauss(tr - end + 0.046 * H, 0.022 * H) - 0.55 * ss(end - 0.030 * H, end - 0.020 * H, tr)) : 0));
    return smax(d, tr - end, 0.006 * H);
  };
}
function legField(D, o, { to = 0, flare = 0, split = 0.02, drape = 0 } = {}) { // to: paçanın yerden yüksekliği (oran), drape: kumaşın baldırı örtüp düz inmesi (0 tayt … 1 bol)
  const r = D.lR, H = D.H;
  return (ax, y, z) => {
    const u = clamp((D.hipY - y) / D.leg, 0, 2), low = clamp(u - 1), R = u < 1 ? lerp(r[0], r[1], ss(0, 1.08, u)) : lerp(r[1], r[3], ss(0.18, 1, low)) + (r[2] - r[1] + 0.0065 * H) * Math.sin(Math.PI * clamp(low * 1.45)) * (1 - 0.6 * drape);
    const calf = Math.sin(Math.PI * clamp(low * 1.45)), dx = ax - D.hipX - (D.thX - D.hipX) * (1 - ss(0, 0.9, u)), dz = z - 0.004 * H * Math.exp(-(((u - 0.45) / 0.4) ** 2)) + 0.010 * H * ss(1, 2, u) + 0.006 * H * calf * (1 - 0.7 * drape), top = Math.max(0, y - D.hipY); // uyluk öne, baldır arkaya dolgun; bilek geride
    const kz = dz > 0 ? 1.04 : 0.98; // önden arkaya hafif yassı değil: diz önde belirgin
    let d = Math.sqrt(dx * dx + dz * dz * kz + top * top) - Math.max(R, drape * lerp(r[1], r[1] * 0.92, low) * ss(0.85, 1.15, u)) - lerp(o, Math.min(o, 0.0052 * H), ss(-0.055 * H, -0.010 * H, y - D.hipY)) - flare * Math.max(0, u - 0.7) * H;
    d = smin(d, ell(dx, y - D.hipY + D.leg, dz - r[1] * 0.40, r[1] * 0.62 + o, 0.022 * H + o, r[1] * 0.68 + o), 0.014 * H); // diz kapağı
    d = smax(d, -(ax - split * 0.10 * H), 0.004 * H);
    return smax(d, to * H - y, 0.006 * H);
  };
}
const gauss = (x, s) => Math.exp(-(x * x) / (s * s));
const fold = (x, y, z, H) => { const a = x / H, b = y / H, c = z / H; return Math.sin(b * 36 + a * 11 + Math.sin(a * 17 + c * 23) * 1.3) * 0.6 + Math.sin(b * 23 - a * 27 + c * 19) * 0.4; };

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
      const up = norm([-0.10 * Math.sin(a), 1, -0.22]), out = norm(add([Math.sin(a), 0, Math.cos(a)], up, -dot([Math.sin(a), 0, Math.cos(a)], up))), L = [[0.000, -0.006], [0.0010, 0.012], [0.0030, 0.0205 - 0.004 * front], [0.0068, 0.0205 - 0.004 * front], [0.0110 + 0.002 * front, 0.013 - 0.003 * front], [0.0150 + 0.006 * front, 0.0 - 0.0140 * front]].map(([x, y]) => [x * k * H, y * k * H]), th = 0.0016 * H * k, side = (s) => L.map((c, j) => { const b = L[Math.max(0, j - 1)], e = L[Math.min(L.length - 1, j + 1)], l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, n = [-(e[1] - b[1]) / l * s, (e[0] - b[0]) / l * s]; return [c[0] + n[0] * th, c[1] + n[1] * th, n]; });
      const A1 = side(1), B1 = side(-1).reverse(), rim = (a, b, c) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = [m[0] - c[0], m[1] - c[1]], l = Math.hypot(...d) || 1, n = [d[0] / l, d[1] / l]; return [m[0] + n[0] * th * 0.8, m[1] + n[1] * th * 0.8, n]; };
      S = [...A1, rim(A1[A1.length - 1], B1[0], L[L.length - 2]), ...B1].map(([x, y, n]) => [add(add(p, out, x), up, y), norm(add([out[0] * n[0], out[1] * n[0], out[2] * n[0]], up, n[1])), y]);
    } else {
      grad(f3, ...p, 0.004 * H, g); const n = norm(add([...g], t, -dot(g, t))), s = norm(cross(t, n)), w = (o.collar === 'crew' ? 0.0125 : 0.0098) * H, th = (o.collar === 'crew' ? 0.0046 : 0.0020) * H, c = add(add(p, s, w * (o.collar === 'crew' ? 0.36 : 0.26)), n, th * (o.collar === 'crew' ? 0.35 : 0.6));
      S = Array.from({ length: 14 }, (_, j) => { const b = (j / 14) * 2 * Math.PI, cb = Math.cos(b), sb = Math.sin(b), e = (v) => Math.sign(v) * Math.abs(v) ** 0.7; return [add(add(c, s, e(cb) * w * 0.5), n, e(sb) * th), norm(add([s[0] * cb * th / w * 2, s[1] * cb * th / w * 2, s[2] * cb * th / w * 2], n, sb)), cb * w * 0.5]; });
    }
    len = S.length; for (const [q2, n, v] of S) { P.push(...q2); N.push(...n); C.push(arc, v, 0.1, fold ? 0 : 1); A.push(1); }
  }
  for (let i = 0; i < NA; i++) for (let j = 0; j < len; j++) { const a = i * len + j, b = i * len + ((j + 1) % len), c = a + len, d = b + len; I.push(a, c, b, b, c, d); }
  if (fold) for (const [r, fl] of [[0, 1], [NA, 0]]) { // uçların kapağı kendi köşeleriyle: normali yana bakar, dokusu tek çizgiye çökmez
    const e = P.length / 3, V = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], o0 = r * len, n = norm(sub(V(o0), V((r ? NA - 1 : 1) * len))), m = (len - 1) / 2;
    for (let j = 0; j < len; j++) { const q = o0 + j; P.push(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]); N.push(...n); C.push(C[q * 4] + (j > m ? 1 : -1) * 0.0016 * H, C[q * 4 + 1], 0.1, 0); A.push(1); }
    for (let j = 0; j < m; j++) { const a = e + j, b = a + 1, c = e + len - 1 - j, d = c - 1; if (b === d) { if (fl) I.push(a, b, c); else I.push(a, c, b); } else if (fl) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
  }
  const bandAt = I.length; if (fold) { // öndeki açıklıkta yakanın ayağı: kumaşın kesilmiş kenarını saran ince bant, iki ucu devrik yakanın altına girer
    const NB3 = 26, a1 = gap + 0.20, base = P.length / 3, K = 10; for (let i = 0; i <= NB3; i++) {
      const a = lerp(-a1, a1, i / NB3), p = at(a), q = at(a + 0.02), t = norm(sub(q, p)); grad(f3, ...p, 0.004 * H, g); const n = norm(add([...g], t, -dot(g, t))), s = norm(cross(t, n)), w = 0.0120 * k * H, th = 0.0026 * k * H, c = add(add(p, s, w * 0.26), n, th * 0.45);
      for (let j = 0; j < K; j++) { const b = (j / K) * 2 * Math.PI, cb = Math.cos(b), sb = Math.sin(b), e = (v) => Math.sign(v) * Math.abs(v) ** 0.7; P.push(...add(add(c, s, e(cb) * w * 0.5), n, e(sb) * th)); N.push(...norm(add([s[0] * cb * 0.5, s[1] * cb * 0.5, s[2] * cb * 0.5], n, sb))); C.push(a * R, cb * w * 0.5, 0.1, 0); A.push(1); }
      if (i < NB3) for (let j = 0; j < K; j++) { const a2 = base + i * K + j, b2 = base + i * K + ((j + 1) % K); I.push(a2, a2 + K, b2, b2, a2 + K, b2 + K); }
    }
  }
  const lineAt = I.length, NL = 56, l0 = P.length / 3; for (let i = 0; i <= NL; i++) { // astar: delikten bakınca giysinin içi görünür, arkası değil
    const a = (i / NL) * 2 * Math.PI, p = at(a), n = norm([-Math.sin(a), 0.25, -Math.cos(a)]); for (let j = 0; j < 3; j++) { P.push(p[0] * (1 - 0.02 * j), p[1] - 0.034 * H * j, p[2] - 0.02 * j * (p[2] + zc)); N.push(...n); C.push(a * R, -0.034 * H * j, 0.1, 0); A.push([0.75, 0.4, 0.2][j]); }
    if (i < NL) for (let j = 0; j < 2; j++) { const q = l0 + i * 3 + j; I.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
  }
  const M = { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A), aC: new Float32Array(C) }; // sarımın yönü normale uydurulur
  const orient = (from, to) => { let bad = 0; for (let t = from; t < to; t += 3) { const v = (q) => [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]], a = v(I[t]), n = cross(sub(v(I[t + 1]), a), sub(v(I[t + 2]), a)), m = I[t] * 3; bad += dot(n, [N[m], N[m + 1], N[m + 2]]) < 0 ? 1 : -1; }
    if (bad > 0) for (let t = from; t < to; t += 3) { M.index[t + 1] = I[t + 2]; M.index[t + 2] = I[t + 1]; } };
  orient(0, bandAt); if (bandAt < lineAt) orient(bandAt, lineAt); orient(lineAt, I.length); // yaka ile bant ayrı sarılır
  return bindMesh(M, weights(D, 'top'));
}
const RES = { high: 1, low: 1.5 };
/**
 * Üst giysi: gövde + kollar. o: { off (kumaş payı), hem (yerden, H oranı), sleeve 0–1, collar: 'tee'|'crew'|'turtle'|'hood'|'shirt'|'coat'|'fur', puff, rib, fuzz }.
 */
export function sculptTop(D, o, neckR, lod = 'high') {
  const H = D.H, off = o.off * H, T = torsoField(D, off, true), A = armField(D, off * 0.72 + (o.arm ?? 0) * H, { to: o.sleeve, puff: o.puff ?? 0, cuff: (o.cuff ?? 0) * H, blouse: o.rib ? 0.0045 * H : 0 }), nb = D.neckY, hem = o.hem * H, nr = neckR + 0.004 * H, col = o.collar, K = (0.020 + 0.35 * off / H) * H;
  const hole = holeOf(D, col, neckR), lapel = col === 'shirt' || col === 'coat', cut = () => (lapel ? 0.0045 : 0.0028) * H; // kenar yakanın altında kalır; önde onu ince bir bant örter (sculptCollar)
  const hipTop = D.hipY + 0.095 * H, Lh = legField(D, Math.max(0.0095 * H, off * 0.8), { to: 0.1, split: 0.035 }), Hip = (ax, y, z) => Lh(ax, y, z) + 0.03 * H * ss(D.hipY + 0.045 * H, hipTop, y); // etek ucu pantolonun kalçasını örter, içinden geçmez
  const along = (ax, y) => (ax - D.sh[0]) * D.adir[0] + (y - D.sh[1]) * D.adir[1];
  const chinGap = Math.max(0, nb + 0.052 * H - 0.42 * (nr + 0.010 * H) - (H - D.hh - 0.034 * H)); // boğazlı yakanın önü çenenin altında biter: ağız açılınca ve baş eğilince çene örgüyü delmez
  const f = (x, y, z) => {
    const ax = Math.abs(x), tt = T(ax, y, z), aa = A(ax, y, z); const hp = y < hipTop ? Math.min(tt, Hip(ax, y, z)) : tt; let d = smin(smax(hp, hem - y, 0.007 * H), aa, K); // etek ucu yalnız gövdeyi keser, kol uzun kalır
    d += (o.fold ?? 0.002) * H * fold(x, y, z, H) * (0.10 + 0.8 * Math.exp(-(((y - D.wY) / (0.07 * H)) ** 2)) + 0.5 * ss(D.sh[0] + 0.03 * H, D.sh[0] + 0.08 * H, ax));
    if (o.rib) d += 0.004 * H * (ss(hem + 0.034 * H, hem + 0.022 * H, y) - gauss(y - hem - 0.045 * H, 0.018 * H)) * ss(-0.002 * H, 0.012 * H, aa - tt); // etek ribanası toplar, üstünde kumaş taşar
    if (o.quilt) { const q = aa < tt ? along(ax, y) : y; d -= 0.0052 * H * Math.sqrt(Math.sin(Math.PI * q / (0.050 * H)) ** 2 + 0.02) * (1 - 0.8 * gauss(aa - tt, 0.012 * H)); } // dikiş arası dolgunluk; gövde ile kolun buluştuğu yerde söner
    const yy = y + 0.42 * z, rr = Math.sqrt(x * x + ((z + 0.012 * H) * 0.96) ** 2);
    if (col === 'turtle') d = smin(d, rbox(rr - nr - 0.004 * H, yy + chinGap * ss(-0.045 * H, 0.045 * H, z) - nb - 0.020 * H, 0, 0.0085 * H, 0.032 * H, 1, 0.0085 * H), 0.012 * H);
    else if (col === 'hood') { const bk = ss(-0.02 * H, 0.05 * H, -z) * (o.up ? 0.12 : 1), t = Math.hypot(rr - nr - (0.010 + 0.022 * bk) * H, (yy - nb - 0.002 * H + 0.012 * H * bk) * lerp(1, 0.72, bk)) - (0.0095 + 0.0175 * bk) * H; d = smin(d, t, 0.012 * H); if (z > 0 && o.pouch) { const px = ax - 0.030 * H, py = y - hem - 0.072 * H; d -= 0.0040 * H * ss(0.004 * H, 0, Math.max(ax - 0.062 * H + 0.55 * Math.max(0, py), Math.abs(py) - 0.036 * H)); } } // başlık sırta yatar; önde kanguru cep
    if (o.pocket && z > 0) { const px = Math.abs(ax - 0.041 * H) - 0.0195 * H, py = y - D.cY - 0.004 * H, m = Math.max(px, Math.abs(py) - 0.023 * H); d -= 0.0026 * H * ss(0.003 * H, -0.002 * H, m) + 0.0022 * H * ss(0.003 * H, -0.002 * H, m) * ss(0.007 * H, 0.011 * H, py); } // göğüs cepleri, kapakları daha kalın
    if (col === 'fur') d = smin(d, rbox(rr - nr - 0.006 * H, yy - nb - 0.004 * H, 0, 0.0075 * H, 0.022 * H, 1, 0.0075 * H), 0.012 * H); // kürkün altındaki dik yaka (sculptFur)
    return d;
  };
  const ext = D.sh[0] + D.adir[0] * (D.ua + D.fa) * o.sleeve + 0.05 * H, M = surfaceNets(f, [-ext, Math.min(hem, D.sh[1] + D.adir[1] * (D.ua + D.fa) * o.sleeve - 0.045 * H) - 0.02 * H, -0.17 * H, ext, D.neckY + 0.09 * H, 0.19 * H], 0.0068 * H * RES[lod], { ao: 0.022 * H });
  if (hole) clipMesh(M, (x, y, z) => (y > D.shY - 0.13 * H ? hole.d(x, z) + cut() : 1)); // yaka deliği: üçgenler eğrinin tam üstünde kesilir, ızgaranın dişi kalmaz; kenarı yaka örter (sculptCollar)
  bindMesh(M, weights(D, 'top', off, [T, A]));
  const L = D.ua + D.fa, isArm = (ax, y, z) => along(ax, y) > 0.020 * H && ax > D.sh[0] - 0.004 * H && A(ax, y, z) < T(ax, y, z), wr = D.cw, ar = D.aR[0] * 1.35;
  const uvT = (x, y, z) => [Math.atan2(x, z) * wr, y], uvA = (x, y, z) => { const ax = Math.abs(x), dx = ax - D.sh[0], dy = y - D.sh[1]; return [Math.atan2(z - D.sh[2], -dx * D.adir[1] + dy * D.adir[0]) * ar, along(ax, y)]; };
  const band = (d) => clamp(0.5 + d / (0.016 * H)), ribAt = (x, y, z) => { // ribanaya olan uzaklık: 0,5 sınırdır; gölgelendirici onu pikselde keser, sınır üçgenlerin dişini almaz
    const ax = Math.abs(x), arm = isArm(ax, y, z); if (!o.rib) return 0;
    return Math.max(arm ? band(along(ax, y) - L * o.sleeve + 0.024 * H) : band(hem + 0.026 * H - y), col === 'turtle' && !arm ? Math.min(band(y + 0.42 * z - nb - 0.001 * H), band(nr + 0.02 * H - Math.hypot(x, z))) : 0); };
  unwrap(M, (x, y, z) => (isArm(Math.abs(x), y, z) ? (x > 0 ? 1 : 2) : 0), [uvT, uvA, uvA], [2 * Math.PI * wr, 2 * Math.PI * ar, 2 * Math.PI * ar], (x, y, z) => {
    const ax = Math.abs(x), t = along(ax, y), arm = isArm(ax, y, z);
    return [arm ? 0.22 + 0.9 * Math.exp(-(((t - D.ua) / (0.040 * H)) ** 2)) + 0.6 * Math.exp(-(((t - L * o.sleeve + 0.03 * H) / (0.035 * H)) ** 2)) + 0.6 * gauss(t, 0.05 * H) : 0.12 + 0.55 * Math.exp(-(((y - D.wY) / (0.06 * H)) ** 2)) + 0.8 * gauss(Math.hypot(ax - D.sh[0], y - D.sh[1] + 0.055 * H), 0.045 * H), ribAt(x, y, z)];
  });
  M.field = f; M.torso = (x, y, z) => T(Math.abs(x), y, z); M.shoulder = shoulderData(M, D, T, A, K, along, off, [off * 0.72 + (o.arm ?? 0) * H, o.sleeve, o.puff ?? 0, (o.cuff ?? 0) * H, o.rib ? 0.0045 * H : 0]); return M;
}

/**
 * Omuz düzeltmesinin köşe verisi (hesap gölgelendiricidedir: person-pose.js). Köşe başına: [düzeltmenin payı, duruştaki alan değeri, omzun altı, bayraklar].
 * off, K, arm: gölgelendiricinin aynı alanı kurduğu sayılar.
 */
function shoulderData(M, D, T, A, K, along, off, arm4) {
  const H = D.H, n = M.ao.length, data = new Float32Array(n * 4), P = M.pos;
  for (let v = 0; v < n; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], ax = Math.abs(x), arm = M.sys0[M.from[v]] > 0, d = Math.hypot(ax - D.sh[0], y - D.sh[1], z * 0.8);
    const r = arm ? 1 - ss(0.080 * H, 0.125 * H, along(ax, y)) : (1 - ss(0.12 * H, 0.185 * H, d)) * ss(lerp(D.hipY, D.wY, 0.95), lerp(D.wY, D.cY, 0.75), y) * ss(0.036 * H, 0.062 * H, ax);
    if (r > 0.012) data.set([r, smin(T(ax, y, z), A(ax, y, z), K), ss(-0.012 * H, 0.012 * H, (ax - D.sh[0]) * D.adir[1] - (y - D.sh[1]) * D.adir[0]), (x < 0 ? 4 : 0) + (arm ? 2 : 0) + (M.sys[v] > 0 ? 1 : 0)], v * 4);
  }
  return { data, off, K, arm: arm4 };
}
/** Ağı h ≥ 0 tarafında bırakır; sınırdaki üçgenler kesilir, yeni köşeler sınırın üstündedir. */
function clipMesh(M, h) {
  const P = [...M.pos], N = [...M.nor], A = [...M.ao], I = [], n = A.length, hv = new Float32Array(n), cutAt = new Map(); for (let v = 0; v < n; v++) hv[v] = h(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  const mid = (a, b) => { const k = Math.min(a, b) * n + Math.max(a, b); let v = cutAt.get(k); if (v != null) return v; let lo = 0, hi = 1; const at = (t, S) => [0, 1, 2].map((q) => lerp(S[a * 3 + q], S[b * 3 + q], t)), sa = hv[a] < 0; // a ile b sınırın iki yanındadır
    for (let q = 0; q < 14; q++) { const t = (lo + hi) / 2; if ((h(...at(t, P)) < 0) === sa) lo = t; else hi = t; } v = A.length; P.push(...at(lo, P)); N.push(...norm(at(lo, N))); A.push(lerp(A[a], A[b], lo)); cutAt.set(k, v); return v; };
  for (let t = 0; t < M.index.length; t += 3) { const T3 = [M.index[t], M.index[t + 1], M.index[t + 2]], inn = T3.filter((v) => hv[v] >= 0).length; if (inn === 3) { I.push(...T3); continue; } if (!inn) continue;
    while (inn === 1 ? hv[T3[0]] < 0 : hv[T3[0]] >= 0) T3.push(T3.shift()); const [a, b, c] = T3, p = mid(a, b), q = mid(a, c); if (inn === 1) I.push(a, p, q); else I.push(p, b, c, p, c, q); }
  const map = new Int32Array(A.length).fill(-1), out = []; for (let i = 0; i < I.length; i++) { const v = I[i]; if (map[v] < 0) { map[v] = out.length; out.push(v); } I[i] = map[v]; } // kullanılmayan köşe kalmaz
  M.pos = new Float32Array(out.flatMap((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]])); M.nor = new Float32Array(out.flatMap((v) => [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]])); M.ao = new Float32Array(out.map((v) => A[v])); M.index = new Uint32Array(I); return M;
}
/** Kürk yaka: boynu saran yumuşak simit ve üstünden dışa, aşağı akan yüzlerce kısa tutam. */
export function sculptFur(D, neckR, rnd) {
  const H = D.H, nr = neckR + 0.004 * H, nb = D.neckY, ring = (a) => { const bk = ss(0.05, -0.75, Math.cos(a)); return { bk, R: nr + (0.021 + 0.013 * bk) * H, r: (0.0165 + 0.0075 * bk) * H, y: nb + (0.002 + 0.012 * bk) * H }; }, z0 = -0.012 * H;
  const at = (a, b, k) => { const q = ring(a), rr = q.R + Math.cos(b) * q.r * k, z = Math.cos(a) * rr / 0.96 + z0; return [Math.sin(a) * rr, q.y - 0.42 * z + Math.sin(b) * q.r * k * 1.15, z]; };
  const P = [], N = [], I = [], C = [], A = [], NA = 72, NB2 = 14, vert = (p, n, u, v, ao) => { P.push(...p); N.push(...n); C.push(u, v, 0.1, 0); A.push(ao); return A.length - 1; }, dirAt = (a, b) => norm(sub(at(a, b, 1.2), at(a, b, 0.8)));
  for (let i = 0; i < NA; i++) for (let j = 0; j < NB2; j++) { const a = (i / NA) * 2 * Math.PI, b = (j / NB2) * 2 * Math.PI; vert(at(a, b, 0.92), dirAt(a, b), a * 0.1 * H, b * 0.02 * H, 0.45); }
  for (let i = 0; i < NA; i++) for (let j = 0; j < NB2; j++) { const a = i * NB2 + j, b = ((i + 1) % NA) * NB2 + j, c = i * NB2 + ((j + 1) % NB2), d = ((i + 1) % NA) * NB2 + ((j + 1) % NB2); I.push(a, b, c, b, d, c); }
  const GA = Math.PI * (3 - Math.sqrt(5)), NT = 1500;
  for (let i = 0; i < NT; i++) { // tutam: üç kenarlı, ucu sivri, hafif kıvrık
    const a = (i / NT) * 2 * Math.PI * 34, b = -1.95 + (i * GA % 6.2832) / 6.2832 * 3.9, n = dirAt(a, b), p = at(a, b, 0.86), t = norm(sub(at(a + 0.02, b, 1), at(a, b, 1))), flow = norm(add(add(add([0, 0, 0], n, 0.8), [Math.sin(a), 0, Math.cos(a)], 0.35 * rnd(0.6, 1.3)), add([0, -0.55 * rnd(0.5, 1.4), 0], t, rnd(-0.5, 0.5)))), len = rnd(0.012, 0.0195) * H, w = rnd(0.0024, 0.0036) * H, X = norm(cross(flow, n)), Y = cross(X, flow), rows = [];
    for (const [k, ww, ao] of [[0, 1, 0.35], [0.5, 0.85, 0.75]]) { const c = add(add(p, flow, len * k), [0, -1, 0], len * 0.22 * k * k), row = []; for (let q = 0; q < 3; q++) { const g = (q / 3) * 2 * Math.PI, o = add(add([0, 0, 0], X, Math.cos(g)), Y, Math.sin(g) * 0.6); row.push(vert(add(c, o, w * ww), norm(add(norm(o), n, 1.1)), a * 0.1 * H, k * 0.02 * H, ao)); } rows.push(row); }
    const tip = vert(add(add(p, flow, len), [0, -1, 0], len * 0.22), norm(add(flow, n, 0.8)), a * 0.1 * H, 0.02 * H, 1);
    for (let q = 0; q < 3; q++) { const e = (q + 1) % 3; I.push(rows[0][q], rows[1][q], rows[0][e], rows[0][e], rows[1][q], rows[1][e], rows[1][q], tip, rows[1][e]); }
  }
  const M = { pos: new Float32Array(P), nor: new Float32Array(N), index: new Uint32Array(I), ao: new Float32Array(A), aC: new Float32Array(C) };
  return bindMesh(M, () => [[B.C, 1]]);
}
/** Pantolon, şort, tayt. */
export function sculptLegs(D, o, lod = 'high') {
  const H = D.H, off = o.off * H, T = torsoField(D, Math.min(off * 0.9, 0.0052 * H)), Lg = legField(D, off, { to: o.to, flare: o.flare ?? 0, split: 0.035, drape: o.drape ?? 0 }), top = lerp(D.hipY, D.wY, 0.72), to = o.to * H;
  const f = (x, y, z) => { const ax = Math.abs(x), g = Lg(ax, y, z), hip = smax(T(ax, y, z), D.hipY - (0.035 + 0.016 * gauss(ax, 0.022 * H)) * H - y, 0.03 * H) /* ağ: iki bacağın arasında biraz aşağı iner, yoksa üst giysinin arka eteği bacak arasından görünür */; let d = smin(g, hip, 0.014 * H); d += (o.fold ?? 0.002) * H * fold(x, y, z, H) * (0.12 + 0.6 * Math.exp(-(((y - D.hipY + D.leg) / (0.05 * H)) ** 2)) + (o.stack ?? 0.9) * 1.3 * Math.exp(-(((y - to - 0.022 * H) / (0.034 * H)) ** 2)) + 0.4 * Math.exp(-(((y - D.hipY + 0.02 * H) / (0.04 * H)) ** 2))); if (o.under) d += (0.011 + 0.008 * D.tod) * H * ss(o.under * H - 0.004 * H, o.under * H + 0.022 * H, y); return smax(d, y - top, 0.006 * H); }; // under: üst giysinin etek ucu; onun altında pantolon incelir, otururken dışarı taşmaz
  const M = surfaceNets(f, [-0.17 * H, to - 0.02 * H, -0.15 * H, 0.17 * H, top + 0.02 * H, 0.15 * H], 0.0072 * H * RES[lod], { ao: 0.022 * H });
  bindMesh(M, weights(D, 'legs'));
  const r1 = D.lR[1] * 1.3, uvL = (x, y, z) => [Math.atan2(Math.abs(x) - D.hipX, z + 0.006 * H) * r1, y];
  return unwrap(M, (x, y) => (y < D.hipY - 0.02 * H ? (x > 0 ? 1 : 2) : 0), [(x, y, z) => [Math.atan2(x, z) * D.pw, y], uvL, uvL], [2 * Math.PI * D.pw, 2 * Math.PI * r1, 2 * Math.PI * r1], (x, y) => [0.12 + 0.7 * Math.exp(-(((y - D.hipY + D.leg) / (0.045 * H)) ** 2)) + 0.8 * Math.exp(-(((y - to) / (0.045 * H)) ** 2)) + 0.5 * gauss(y - D.hipY + 0.03 * H, 0.035 * H), o.rib && y < to + 0.026 * H ? 1 : 0]);
}
/** Açık yakanın içinde görünen boyun dibi ve köprücük kemikleri. */
export function sculptBust(D, neckR, lod = 'high', cover = null, collar = 'tee') { // cover: üst giysinin kesilmemiş alanı; yakanın dışında ten kumaşın altında kalır
  const hole = holeOf(D, collar, neckR);
  const H = D.H, T = torsoField(D, 0), R = neckR + 0.034 * H, a = [0, D.neckY + 0.02 * H, -0.010 * H], b = [0, D.shY - 0.01 * H, -0.012 * H];
  const f = (x, y, z) => { const ax = Math.abs(x); let d = smin(T(ax, y, z), cone(x, y, z, a, b, neckR * 0.985, neckR * 1.08), 0.032 * H); d = smin(d, cone(ax, y, z, [0.012 * H, D.shY + 0.012 * H, D.cd * 0.62], [0.070 * H, D.shY + 0.026 * H, 0.004 * H], 0.0045 * H, 0.004 * H), 0.010 * H); if (cover) d = Math.max(d, cover(x, y, z) + 0.0065 * H - 0.03 * H * ss(0.001 * H, -0.008 * H, hole.d(x, z))); d += 0.012 * H * ss(D.neckY - 0.036 * H, D.neckY - 0.008 * H, y); /* büst, başın boynunun içinde kalır ve ancak yakanın hizasında dışarı çıkar (başın boynu oraya kadar iner: person.js → neck.end): iki ağın kesiştiği kenar boynun ortasında değil omuz eğiminin başladığı yerdedir */ if (hole) d = smax(d, hole.d(x, z) - 0.024 * H, 0.004 * H); /* büst yalnız yakanın açıklığında ve kenarının hemen altında vardır: omuza ve koltuk altına uzanan kısmı kol kalkınca köprücükle yükselip kumaşın dışına çıkıyor, göğüste ten rengi leke oluyordu (çocukta gövde kısa: büstün alt köşesi koltuk altındaydı) */ return smax(smax(d, y - D.neckY - 0.006 * H, 0.004 * H), Math.hypot(x, z - 0.006 * H) - R, 0.004 * H); };
  return bindMesh(surfaceNets(f, [-0.062 * H, D.neckY - 0.085 * H, -0.075 * H, 0.062 * H, D.neckY + 0.012 * H, 0.085 * H], 0.0064 * H * RES[lod], { ao: 0.02 * H }), weights(D, 'bust'));
}
/** Çıplak ya da çoraplı kol ve bacak teni. aIn: [kan rengi, oyuk]. */
export function sculptSkin(D, part, lod = 'high', from = 0) { // from: kolun giysiyle örtülü kısmı (H oranı) yontulmaz
  const H = D.H, F = part === 'arms' ? armField(D, 0, { to: 1 }) : legField(D, 0, { to: 0.03 }), f = part === 'arms' ? (x, y, z) => smax(F(Math.abs(x), y, z), from ? from * H - (Math.abs(x) - D.sh[0]) * D.adir[0] - (y - D.sh[1]) * D.adir[1] : -1, 0.003 * H) : (x, y, z) => smax(F(Math.abs(x), y, z), y - D.hipY + 0.02 * H, 0.004 * H);
  const e = D.wr[0] + 0.03 * H, M = surfaceNets(f, part === 'arms' ? [-e, D.wr[1] - 0.04 * H, -0.06 * H, e, D.shY + 0.05 * H, 0.05 * H] : [-0.12 * H, 0.01 * H, -0.08 * H, 0.12 * H, D.hipY, 0.08 * H], 0.0064 * H * RES[lod], { ao: 0.02 * H });
  return bindMesh(M, weights(D, part === 'arms' ? 'armskin' : 'legs'));
}

// ───────────────────────── Eller ─────────────────────────
// El duruşu: bilek (0,0,0), parmaklar −y, avuç −x (sol el), başparmak +z. Kemikler: 0 el, sonra parmak başına 3.
const FING = [[0.0222, 0.92, 0.0089], [0.0076, 1.0, 0.0092], [-0.0070, 0.94, 0.0088], [-0.0205, 0.76, 0.0077]]; // [z, boy, yarıçap] (işaret → serçe), el boyu 0,1·H ölçeğinde
export function sculptHand(D, puff = 0) {
  const h = D.hand, u = h / 0.1, pal = 0.48 * h, J = [bone([0, 0, 0])], kid = 1 + 0.12 * D.k, K = clamp(D.k), zs = lerp(0.86, 1, K) /* yetişkinin avucu dardır, parmakları incedir ve birbirinden ayrı durur; çocuğun eli tombul kalır */, fr = lerp(0.70, 1, K), th = [[-0.005 * u, -0.012 * u, 0.016 * u], [-0.012 * u, -0.033 * u, 0.0305 * u], [-0.0150 * u, -0.0545 * u, 0.0385 * u], [-0.0155 * u, -0.0735 * u, 0.0425 * u]];
  const F = FING.map(([z, l, r]) => { const y0 = -pal + Math.abs(z) * 0.18 * u * 1, L = 0.535 * h * l, zz = z * u * zs, seg = [0, 0.44, 0.74, 1].map((t) => [-0.002 * u - 0.004 * u * t * t, y0 - L * t, zz * (1 + 0.08 * t)]); return { seg, r: r * 0.86 * u * kid * fr + puff }; });
  for (const f of F) for (let k = 0; k < 3; k++) J.push(bone(f.seg[k]));
  for (let k = 0; k < 3; k++) J.push(bone(th[k]));
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], finger = (f, x, y, z) => { const [a, b, c, e] = f.seg, r = f.r, m = f.m ??= [mid(a, b), mid(b, c)]; return Math.min(cone(x, y, z, a, m[0], r * 1.08, r * 0.93), cone(x, y, z, m[0], b, r * 0.93, r * 1.0), cone(x, y, z, b, m[1], r * 1.0, r * 0.88), cone(x, y, z, m[1], c, r * 0.88, r * 0.90), cone(x, y, z, c, e, r * 0.90, r * lerp(0.62, 0.72, K))); }; // boğumlar kalın, araları ince
  const wr = D.aR[2] + puff;
  const field = (x, y, z) => {
    const pw = lerp(0.0225, 0.0288, ss(-0.1 * pal, -0.9 * pal, y)) * u * (0.6 + 0.4 * kid) * zs; let d = rbox(x - 0.002 * u + 0.05 * Math.abs(z), y + pal * 0.54, z - 0.0008 * u, lerp(0.0086, 0.0106, K) * u * kid + puff, pal * 0.54, pw + puff * 0.6, 0.0100 * u * kid);
    d = smin(d, ell(x + 0.007 * u, y + pal * 0.46, z - 0.015 * u * zs, lerp(0.0092, 0.0110, K) * u + puff, 0.022 * u, 0.0130 * u * zs + puff), 0.012 * u); d = smin(d, ell(x + 0.006 * u, y + pal * 0.42, z + 0.016 * u * zs, lerp(0.0080, 0.0095, K) * u + puff, 0.024 * u, 0.0100 * u + puff), 0.010 * u);
    d = smin(d, cone(x, y, z, [0, 0.030 * u, 0], [0, -0.012 * u, 0], wr, wr * 0.96), 0.016 * u);
    let g = 1e9; for (const f of F) g = smin(g, finger(f, x, y, z), 0.0008 * u);
    d = smin(d, g, lerp(0.0042, 0.0060, K) * u);
    const r = 0.0091 * u * kid * lerp(0.80, 1, K) + puff, t = Math.min(cone(x, y, z, th[0], th[1], r * lerp(1.5, 1.35, K), r * 1.05), cone(x, y, z, th[1], th[2], r * 1.05, r * 0.98), cone(x, y, z, th[2], th[3], r * 0.98, r * 0.80));
    return smax(smin(d, t, 0.012 * u), y - 0.014 * u, 0.004 * u);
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
const CURL = { relax: [0.24, 0.36, 0.22, 0.35, -0.12], open: [0.06, 0.17, 0.12, 0.08, 0.28], rest: [0.13, 0.26, 0.17, 0.12, 0.12], grip: [0.95, 1.15, 0.75, 0.45, -0.55], point: [1.25, 1.45, 0.9, 0.7, -0.75], count: [1.25, 1.45, 0.9, 0.7, -0.75], pinch: [0.72, 0.80, 0.42, 0.50, -0.42] };
/** Parmakları büker: g: { relax, open, grip, point } ağırlıkları. s: 1 sol, −1 sağ (yalnız kapanma yönü). */
const arc = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b), l = Math.hypot(...c, w); return [c[0] / l, c[1] / l, c[2] / l, w / l]; };
// Kapalı yumrukta başparmağın eklem yerleri (el birimi): kıvrılan parmakların önünden geçer.
const THUMB = [[-0.026, -0.034, 0.024], [-0.041, -0.048, 0.012], [-0.043, -0.052, -0.007]], TREST = [[-0.005, -0.012, 0.016], [-0.012, -0.033, 0.0305], [-0.0150, -0.0545, 0.0385], [-0.0155, -0.0735, 0.0425]];
const FIST = THUMB.map((t, k) => arc(norm(sub(TREST[k + 1], TREST[k])), norm(sub(t, k ? THUMB[k - 1] : TREST[0]))));
export function curlHand(hand, g, spread = 0) {
  const J = hand.bones; let c = [0, 0, 0, 0, 0]; for (const n in CURL) if (g[n]) c = c.map((v, i) => v + CURL[n][i] * g[n]);
  const A = g.A ?? 1.5, W = g.wrap ?? 0, shut = ss(1.2, 2.4, A); if (W > 0) c = c.map((v, i) => v + [0.36 * A, 0.36 * A, 0.28 * A, 0.15 + 0.30 * shut + 0.26 * Math.min(A, 1.6) * (1 - shut), -0.60][i] * W); /* başparmak da eşyanın eğrisine sarılır: dümdüz uzanıp bardağın ağzına yatmaz */ // eşyayı saran parmaklar: bükülme yarıçapa göre
  J[0].q = [0, 0, 0, 1]; J[0].p = [0, 0, 0];
  for (let f = 0; f < 4; f++) {
    const pt = (f === 0 ? g.point : 0) + (f < g.N ? g.count : 0), k = (1 - pt) * (1 + (0.11 * f - 0.02) * (g.relax + 0.4 * g.rest + 0.4 * g.grip) /* işaret parmağı ötekilerden az ama onlarla birlikte kıvrılır: sarkan elde dümdüz uzanıp bir yeri göstermez */ + (0.30 * f - 0.35) * g.open - 0.22 * f * g.pinch) * lerp(1, (g.live ?? 1) + 0.05 * Math.sin(5 * f + 9 * (g.live ?? 1)), g.relax), sp = (1.5 - f) * -(0.055 * g.open + 0.03 * g.relax + 0.035 * g.rest + spread); let q = qx(-sp), pr = J[0];
    for (let b = 0; b < 3; b++) { const j = J[1 + f * 3 + b]; q = qmul(q, qz(-(c[b] * k + 0.03))); j.p = place(pr, j.r); j.q = q; pr = j; }
  }
  const wr = clamp((g.grip + g.point + (g.N > 4 ? 0 : g.count) + W * (0.8 * shut + 0.62 * (1 - shut)) - 0.4) / 0.6); /* geniş eşyayı saran elde başparmak yukarı dikilmez: parmakların karşısına, eşyanın yanına yatar */ // kapalı yumrukta başparmak kıvrılan parmakların önüne yatar
  let q = qmul(qx(0.10 - 0.35 * c[4] + 0.40 * clamp((g.relax ?? 0) + 0.6 * (g.rest ?? 0))) /* gevşek elde başparmak işaret parmağının yanına yatar: öne doğru açılıp dikilmez */, qmul(qy(0.75 * Math.max(0, -c[4])), qz(-0.10 - 0.5 * Math.max(0, -c[4]))));
  for (let b = 0; b < 3; b++) { const j = J[13 + b], pr = b ? J[12 + b] : J[0]; j.p = place(pr, j.r); if (b) q = qmul(q, qmul(qx(-0.28 * c[3]), qz(-0.55 * c[3]))); j.q = wr > 0 ? qslerp(q, FIST[b], wr) : q; }
}

// ───────────────────────── Ayakkabılar ─────────────────────────
export const SHOES = ['sneakers', 'boots', 'shoes', 'slippers', 'sandals', 'wellies', 'barefoot'];
export function sculptShoe(D, style = 'sneakers') {
  const well = style === 'wellies', H = D.H, L = D.foot, w = D.footW, boot = style === 'boots' || well, dress = style === 'shoes', slip = style === 'slippers', z0 = -0.335 * L, z1 = 0.665 * L, zc = (z0 + z1) / 2, hl = (z1 - z0) / 2, sole = (boot ? 0.016 : dress ? 0.0075 : slip ? 0.007 : 0.0125) * H, collar = (well ? Math.min(0.205, (D.hipY - D.leg) / H - 0.045) : boot ? 0.135 : slip ? 0.030 : 0.047) * H, r = D.lR[3];
  const plan = (z) => { const u = (z - z0) / (2 * hl), e = Math.min(1, Math.abs(2 * u - 1)); return w * lerp(0.80, 1.06, ss(0.15, 0.70, u)) * (1 - (dress ? 0.24 : 0.10) * ss(0.70, 1, u)) * Math.pow(Math.max(1e-4, 1 - Math.pow(e, u > 0.5 ? (dress ? 3.2 : 3.8) : 5)), 0.42); }; // taban izi: topuk dar, parmak kökü geniş, uçlar yuvarlak
  const crest = (z) => { const u = (z - z0) / (2 * hl); return sole + H * (lerp(slip ? 0.024 : 0.043, dress ? 0.021 : 0.026, ss(0.30, 0.74, u)) * (1 - 0.34 * ss(0.80, 1, u))); }; // yanal kesitin tepesi: bilekten burna iner
  const laces = style === 'sneakers' || style === 'boots' ? [0.40, 0.475, 0.55, 0.625].map((u) => lerp(z0, z1, u)) : [];
  const f = (x, y, z) => {
    const cx = 0.16 * w * ss(0.35, 1, (z - z0) / (2 * hl)), X = x + cx - 0.10 * w, zz = clamp(z, z0 + 0.004 * H, z1 - 0.004 * H), ww = plan(zz), hh = crest(zz), end = Math.max(0, Math.abs(z - zc) - hl + 0.004 * H);
    const up = Math.pow(Math.pow(Math.abs(X) / ww, 2.5) + Math.pow(Math.max(0, y) / hh, 2.5), 0.4); let d = Math.hypot(Math.max(0, (up - 1) * Math.min(ww, hh)), end) + Math.min(0, (up - 1) * Math.min(ww, hh));
    if (!slip) d = smin(d, smax(cone(x, y, z, [0, 0.030 * H, D.an[2] - 0.002 * H], [0, collar + 0.02 * H, D.an[2] - 0.001 * H], r + 0.0085 * H, r + (well ? 0.0215 : boot ? 0.0145 : 0.0065) * H), y - collar - (boot ? 0 : 0.10 * (D.an[2] - z)), 0.005 * H), 0.018 * H);
    if (well) d -= 0.0022 * H * gauss(y - collar + 0.006 * H, 0.006 * H); else if (boot) d += 0.0016 * H * Math.sin(y / H * 210 + Math.sin(x / H * 60)) * gauss(y - 0.062 * H, 0.020 * H) * ss(-0.02 * H, 0.03 * H, z);
    if (!slip && !dress && !well) d = smin(d, cone(x, y, z, [0, crest(0.30 * L) - 0.001 * H, 0.30 * L], [0, 0.050 * H, 0.030 * H], w * 0.42, w * 0.40) + w * 0.40 - 0.0030 * H, 0.004 * H); // dil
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
const footWeights = (D) => (x, y, z) => { const H = D.H, t = ss(0.045 * H, 0.080 * H, z), s = ss(D.ankY - 0.004 * H, D.ankY + 0.05 * H, y); return [[B.aL, (1 - t) * (1 - s)], [B.oL, t], [B.sL, (1 - t) * s]]; };
/** Çıplak ayağın alanı (sol ayak, merkezi x = 0): topuk, kemer, tarak ve beş parmak. up: tabanın yerden yüksekliği (sandalet). */
function footField(D, up = 0) {
  const H = D.H, L = D.foot, w = D.footW, r = D.lR[3], z0 = -0.335 * L, toes = [[-0.62, 0.625, 0.0088], [-0.17, 0.640, 0.0070], [0.18, 0.605, 0.0064], [0.50, 0.560, 0.0060], [0.78, 0.500, 0.0056]].map(([x, z, q]) => ({ a: [x * w * 0.92, 0.0135 * H + up, 0.40 * L - 0.10 * L * Math.max(0, x)], b: [x * w * 1.02, q * H + up, z * L - q * H], r: q * H }));
  const f = (x, y, z) => {
    let d = ell(x, y - 0.019 * H - up, z - z0 - 0.026 * H, 0.0185 * H * (w / (0.0225 * H)) ** 0.5, 0.0195 * H, 0.026 * H);
    d = smin(d, cone(x, y, z, [0, 0.036 * H + up, 0.004 * H], [0.03 * w, 0.0165 * H + up, 0.34 * L], 0.0205 * H, 0.0130 * H), 0.016 * H);
    d = smin(d, ell(x - 0.02 * w, y - 0.0125 * H - up, z - 0.36 * L, w * 0.98, 0.0135 * H, 0.030 * H), 0.012 * H);
    d = smin(d, cone(x, y, z, [0, 0.040 * H, D.an[2] - 0.002 * H], [0, 0.085 * H, D.an[2] - 0.001 * H], r * 1.02, r), 0.016 * H);
    d = smin(d, ell(Math.abs(x) - r * 0.72, y - D.ankY - 0.002 * H, z - D.an[2], 0.0085 * H, 0.0095 * H, 0.0095 * H), 0.008 * H); // bilek kemikleri
    let g = 1e9; for (const t of toes) g = smin(g, cone(x, y, z, t.a, t.b, t.r * 0.95, t.r), 0.0008 * H);
    return smax(smax(smin(d, g, 0.005 * H), up - y, 0.002 * H), y - 0.080 * H, 0.003 * H);
  };
  f.toes = toes; return f;
}
/** Çıplak ayak (ten). */
export function sculptFoot(D, up = 0) {
  const H = D.H, L = D.foot, f = footField(D, up), M = surfaceNets(f, [-0.045 * H, -0.004 * H, -0.36 * L - 0.01 * H, 0.045 * H, 0.09 * H, 0.70 * L], 0.0028 * H, { ao: 0.010 * H }), n = M.ao.length, a = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) { const x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2]; let k = 0.25 * ss(0.012 * H + up, up, y), nail = 0; for (const t of f.toes) { k = Math.max(k, 0.55 * Math.exp(-(((z - t.b[2]) ** 2 + (x - t.b[0]) ** 2) / (t.r * 1.3) ** 2))); const nx = (x - t.b[0]) / (t.r * 0.70), nz = (z - t.b[2] - t.r * 0.10) / (t.r * 0.72); if (y > t.b[1] + t.r * 0.35 && nx * nx + nz * nz < 1) nail = 1; } a[v * 2] = nail ? 1.95 : k; a[v * 2 + 1] = M.ao[v]; M.pos[v * 3] += D.hipX; }
  M.aIn = a; return bindMesh(M, footWeights(D));
}
export const SANDAL_UP = 0.0095;
/** Sandalet: ayak izi biçiminde taban, tarağın üstünden iki, bilekten bir kayış. Kayışlar ayağın kendi yüzeyini izler. */
export function sculptSandal(D) {
  const H = D.H, L = D.foot, w = D.footW, up = SANDAL_UP * H, F = footField(D, up), z0 = -0.355 * L, z1 = 0.675 * L, zc = (z0 + z1) / 2, hl = (z1 - z0) / 2;
  const plan = (z) => { const u = (z - z0) / (2 * hl), e = Math.min(1, Math.abs(2 * u - 1)); return w * lerp(0.92, 1.20, ss(0.15, 0.70, u)) * Math.pow(Math.max(1e-4, 1 - Math.pow(e, 4)), 0.42); };
  const f = (x, y, z) => {
    const so = smax(smax(Math.abs(x - 0.03 * w) - plan(clamp(z, z0 + 0.002 * H, z1 - 0.002 * H)), Math.abs(z - zc) - hl, 0.004 * H), Math.abs(y - up * 0.5) - up * 0.5, 0.002 * H), sh = Math.abs(F(x, y, z) - 0.0012 * H) - 0.0016 * H, on = up * 0.6 - y;
    const strap = Math.min(smax(sh, Math.abs(z - 0.33 * L + 0.3 * (y - up)) - 0.0085 * H, 0.0014 * H), smax(sh, Math.abs(z - 0.13 * L + 0.55 * (y - up)) - 0.0075 * H, 0.0014 * H), smax(sh, Math.abs(y - 0.058 * H + 0.25 * z) - 0.0062 * H, 0.0014 * H), smax(sh, Math.max(Math.abs(z + 0.022 * H) - 0.006 * H, y - 0.060 * H), 0.0014 * H));
    return Math.min(so, Math.max(strap, on));
  };
  const M = surfaceNets(f, [-0.05 * H, -0.004 * H, z0 - 0.01 * H, 0.05 * H, 0.085 * H, z1 + 0.01 * H], 0.0026 * H, { ao: 0.010 * H }), n = M.ao.length; M.aC = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) { const x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2]; M.aC.set([x, z, 0.05, y < up * 0.55 ? 1 : 0], v * 4); M.pos[v * 3] += D.hipX; }
  return bindMesh(M, footWeights(D));
}
/** Sol ayakkabı/el ağırlıklarını sağ kemiklere taşır. */
export const toRight = (M) => { const R = mirrorMesh(M); R.idx = M.idx.map((b) => (b >= 3 && b <= 6 ? b + 4 : b >= 11 && b <= 14 ? b + 4 : b)); return R; };

// ───────────────────────── Etek (elbise, etek, palto eteği) ─────────────────────────
// Halka ağı: üst sıra bele bağlıdır; alt sıralar yerçekimiyle sarkar, bacaklar içeriden iter, gecikmeyle savrulur. Kapalı biçimli.
export function createSkirt(D, { y0, y1, flare, pleats = 0, top, thick = 0.004, full = 0.028, sector = 0, over = null, pad = 0 }) { // sector: yalnız önde ±bu açı çizilir (önlük); over: altındaki etek (üstünden geçilir), pad: bacaktan ek açıklık
  // full: belden hemen sonraki dolgunluk (palto düz iner)
  const H = D.H, NA = 84, NR = 22, n = NA * NR * 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rest = new Float32Array(n * 3), aC = new Float32Array(n * 4), ao = new Float32Array(n), I = [], R0 = new Float32Array(NA), rr = new Float32Array(NA * NR), tmp = new Float32Array(NA * NR);
  const ys = (j) => lerp(y0, y1, j / (NR - 2)) * H;
  for (let i = 0; i < NA; i++) { const a = (i / NA) * 2 * Math.PI, sx = Math.sin(a), cz = Math.cos(a); let r = 0.3 * H; for (let q = 0; q < 40; q++) { const d = top(sx * r, y0 * H, cz * r); r -= d; if (Math.abs(d) < 1e-5) break; } R0[i] = r + 0.002 * H; }
  const len = (y0 - y1) * H, under = over && ((i, t) => { const y = lerp(y0, y1, t) * H, q = clamp((over.y0 * H - y) / ((over.y0 - over.y1) * H)) * (NR - 2), j = Math.min(NR - 3, Math.floor(q)), R = (j) => Math.hypot(over.rest[(j * NA + i) * 3], over.rest[(j * NA + i) * 3 + 2]); return lerp(R(j), R(j + 1), q - j) + 0.006 * H; }), prof0 = (i, t) => { const a = (i / NA) * 2 * Math.PI; return R0[i] + (flare * H) * (0.25 * t + 0.75 * t * t) * (1 - 0.18 * Math.abs(Math.cos(a))) + full * H * ss(0, 0.35, t) + ss(0.12, 1, t) * H * (pleats ? 0.008 * Math.sin(a * pleats) : 0.007 * Math.sin(a * 9 + 1.3 * Math.sin(a * 2)) + 0.004 * Math.sin(a * 17)); };
  const prof = under ? (i, t) => Math.max(prof0(i, t), under(i, t)) : prof0, off = (i) => { const a = (i % NA) / NA * 2 * Math.PI; return sector > 0 && Math.min(a, 2 * Math.PI - a) > sector; }; // sektörün dışı çizilmez
  for (let s = 0; s < 2; s++) for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
    const v = (s * NR + j) * NA + i, t = Math.min(1, j / (NR - 2)), a = (i / NA) * 2 * Math.PI, r = prof(i, t) - (s ? thick * H : 0);
    rest.set([Math.sin(a) * r, ys(Math.min(j, NR - 2)), Math.cos(a) * r], v * 3); aC.set([(a > Math.PI ? a - 2 * Math.PI : a) * 0.12 * H, ys(Math.min(j, NR - 2)), 0.05, 0], v * 4); ao[v] = s ? lerp(0.15, 0.6, t) : 0.92 + 0.08 * Math.sin(a * 9);
    if (j < NR - 1 && !off(i) && !off(i + 1)) { const k = (i + 1) % NA, p = (s * NR + j) * NA, A = p + i, Bq = p + k, C = A + NA, E = Bq + NA; if (s) I.push(A, Bq, C, Bq, E, C); else I.push(A, C, Bq, Bq, C, E); }
  }
  for (let i = 0; i < NA; i++) { if (off(i) || off(i + 1)) continue; const k = (i + 1) % NA, a = (NR - 1) * NA; I.push(a + i, a + NR * NA + i, a + k, a + k, a + NR * NA + i, a + NR * NA + k); }
  const index = new Uint32Array(I), shape = new Float64Array(NR * NA), SN = new Float64Array(NA), CS = new Float64Array(NA), sx = new Float64Array(NR * NA), sz = new Float64Array(NR * NA), cap = new Float64Array(32); // duruştaki kesit ve açılar bir kez hesaplanır
  for (let i = 0; i < NA; i++) { const a = (i / NA) * 2 * Math.PI; SN[i] = Math.sin(a); CS[i] = Math.cos(a); for (let j = 0; j < NR; j++) shape[j * NA + i] = prof(i, Math.min(1, j / (NR - 2))); }
  function update(bones, p, w) {
    const P = bones[B.P], S = p.sec, c0 = place(P, [0, y0 * H, 0]), up = norm(mix3(qrot(P.q, [0, 1, 0]), [0, 1, 0], 0.35)), fwd = qrot(P.q, [0, 0, 1]), yw = Math.atan2(fwd[0], fwd[2]);
    const fx = S ? clamp(-S.f[1] * 0.9, -0.22, 0.22) : 0, fs = S ? clamp(-S.s[1] * 0.9, -0.2, 0.2) : 0, tw = S ? clamp(-S.yaw[1] * 0.35, -0.5, 0.5) : 0, fl = S ? clamp(Math.abs(S.yaw[1]) * 0.09 - S.y[1] * 0.16, -0.02, 0.2) : 0, tm = p.time ?? 0;
    const caps = []; for (const s of [0, 4]) { const T = bones[B.tL + s], K = bones[B.sL + s], A = bones[B.aL + s]; const pd = pad * H; caps.push([T.p, K.p, D.lR[0] + 0.014 * H + pd, D.lR[1] + 0.031 * H + pd], [K.p, A.p, D.lR[1] + 0.031 * H + pd, D.lR[3] + 0.024 * H + pd]); }
    caps.forEach(([A, E, ra, rb], c) => { const o = c * 8, bx = E[0] - A[0], by = E[1] - A[1], bz = E[2] - A[2]; cap.set([A[0], A[1], A[2], bx, by, bz, bx * bx + by * by + bz * bz, 0], o); });
    const floor = 0.014 * H, cen = new Array(NR);
    for (let j = 0; j < NR; j++) { // sıraların merkezi: belden aşağı sarkar
      const t = Math.min(1, j / (NR - 2)), d = len * t, q = t * t; cen[j] = [c0[0] + lerp(-up[0] * d, 0, 0.45 * t) + (fs * Math.cos(yw) + fx * Math.sin(yw)) * q * len * 1.2, Math.max(floor + 0.002 * H * (NR - j), c0[1] - d * lerp(up[1], 1, 0.3 * t)), c0[2] + lerp(-up[2] * d, 0, 0.45 * t) + (fx * Math.cos(yw) - fs * Math.sin(yw)) * q * len * 1.2];
      const cx = cen[j][0], cy = cen[j][1], cz = cen[j][2], sa = Math.sin(yw + tw * q), ca = Math.cos(yw + tw * q);
      for (let i = 0; i < NA; i++) {
        const v = j * NA + i, dx = SN[i] * ca + CS[i] * sa, dz = CS[i] * ca - SN[i] * sa; let r = shape[v] * (1 + fl * q) + 0.0035 * H * q * Math.sin(tm * 2.1 + i * 0.5 + j * 0.3) * (0.4 + w); sx[v] = dx; sz[v] = dz;
        if (j > 0) for (let c = 0; c < 4; c++) { // bacak kapsülünden çıkış uzaklığı (yatay ışın)
          const o = c * 8, bx = cap[o + 3], by = cap[o + 4], bz = cap[o + 5], ra = caps[c][2], rb = caps[c][3], pyy = cy - cap[o + 1];
          for (let q2 = 0; q2 < 3; q2++) { const px = cx + dx * r - cap[o], pz = cz + dz * r - cap[o + 2], k = clamp((px * bx + pyy * by + pz * bz) / cap[o + 6]), ex = px - bx * k, ey = pyy - by * k, ez = pz - bz * k, R = ra + (rb - ra) * k, al = ex * dx + ez * dz, o2 = ex * ex + ey * ey + ez * ez - al * al; if (o2 >= R * R) break; const out = -al + Math.sqrt(R * R - o2); if (out <= 0) { if (al > 0) break; } else r += out; if (out < 1e-4) break; }
        }
        rr[v] = r;
      }
    }
    for (let pass = 0; pass < 3; pass++) { // itilen yer çevresine yayılır: kumaş tek noktada sivrilmez
      tmp.set(rr); for (let j = 1; j < NR; j++) for (let i = 0; i < NA; i++) { const o = j * NA, m = 0.25 * (tmp[o + ((i + 1) % NA)] + tmp[o + ((i + NA - 1) % NA)] + tmp[o - NA + i] + tmp[(j < NR - 1 ? o + NA : o) + i]); rr[o + i] = Math.max(tmp[o + i], m) * 0.7 + 0.3 * m; }
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
      const t = Math.min(1, j / (NR - 2)), v = j * NA + i, r = rr[v], y = Math.max(floor, cen[j][1] - (sx[v] * up[0] + sz[v] * up[2]) * r / Math.max(0.3, up[1]) * (1 - 0.65 * t)), c = cen[j];
      for (let s = 0; s < 2; s++) { const o = (s * NR * NA + v) * 3, d = r - s * thick * H; pos[o] = c[0] + sx[v] * d; pos[o + 1] = y; pos[o + 2] = c[2] + sz[v] * d; }
    }
    for (let j = 0; j < 9; j++) { // üst sıralar gövdeyle birlikte bükülür: belde aralık kalmaz
      const t = j / (NR - 2), k = 1 - ss(0.04, 0.36, t), y = ys(j), w1 = ss(D.hipY + 0.01 * H, D.wY, y); if (k <= 0) continue;
      const at = (v) => mix3(place(P, v), place(bones[B.S], v), w1), T0 = at([0, 0, 0]), X = sub(at([1, 0, 0]), T0), Y = sub(at([0, 1, 0]), T0), Z = sub(at([0, 0, 1]), T0); // iki kemiğin harmanı bu sırada tek bir doğrusal dönüşümdür
      for (let s = 0; s < 2; s++) for (let i = 0, o = (s * NR + j) * NA * 3; i < NA; i++, o += 3) { const x = rest[o], y = rest[o + 1], z = rest[o + 2]; for (let q = 0; q < 3; q++) pos[o + q] = lerp(pos[o + q], X[q] * x + Y[q] * y + Z[q] * z + T0[q], k); }
    }
    const flat = (s) => { const k = [0, 1, 2].map((q) => bones[B.sL + s].p[q] - bones[B.tL + s].p[q]); return 1 - ss(0.6, 0.9, Math.abs(k[1]) / Math.hypot(...k)); }, seat = Math.max(flat(0), flat(4)) * (1 - ss(0.25, 0.7, (p.walk?.amount ?? 0)) * (1 - clamp(p.sit ?? 0))), out = Math.min(1, seat * 3), NO = NR * NA * 3; // out: bacaktan çıkarma payı, oturuşun başında tamamlanır (yarım itilen kumaşı diz deler)
    if (seat > 0) {
      // Oturunca uyluk yataydır: yatay ışın üstünü örtmez, kumaş bacaktan dik çıkarılır. Uyluğun üst yarısında yön yukarıya döner (kumaş yana kayıp
      // bacağı açıkta bırakmaz, kucağa serilir); geçiş yumuşaktır, yoksa uyluğun yanında kumaş yırtılır. Bükülen diz kapağı kapsülden taşar: dizin
      // çevresinde bir küre daha vardır, ayak geri çekildikçe (dar açı) büyür.
      const knee = [0, 4].map((s) => { const K = bones[B.sL + s].p, a = sub(bones[B.tL + s].p, K), b = sub(bones[B.aL + s].p, K), cs = clamp((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1), -1, 1); return clamp(0.7071 / Math.max(0.3, Math.sqrt((1 - cs) / 2)), 1, 1.45); }); // 0.7071 / sin(θ/2): θ dizin iç açısı
      const E = [0, 0, 0], exit = (x, y, z) => { // noktayı bacakların dışına taşıyan kayma (E)
        E[0] = E[1] = E[2] = 0;
        for (let c = 0; c < 4; c++) {
          const u = c * 8, ax = x + E[0] - cap[u], ay = y + E[1] - cap[u + 1], az = z + E[2] - cap[u + 2];
          if (c % 2) { const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1, m = caps[c][2] * knee[c >> 1] - l; if (m > 0) { E[0] += (ax / l) * m; E[1] += (ay / l) * m; E[2] += (az / l) * m; continue; } }
          const bx = cap[u + 3], by = cap[u + 4], bz = cap[u + 5], k = clamp((ax * bx + ay * by + az * bz) / cap[u + 6]), ex = ax - bx * k, ey = ay - by * k, ez = az - bz * k, l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, R = lerp(caps[c][2], caps[c][3], k); if (l >= R) continue;
          let dx = ex / l, dy = ey / l, dz = ez / l;
          if (c % 2 === 0 && k < 1) { const w = ss(-0.75 * R, 0.1 * R, ey), il = 1 / Math.sqrt(cap[u + 6]), ux = -by * il * bx * il, uy = 1 - by * il * by * il, uz = -by * il * bz * il; dx = lerp(dx, ux, w); dy = lerp(dy, uy, w); dz = lerp(dz, uz, w); const n = Math.hypot(dx, dy, dz) || 1; dx /= n; dy /= n; dz /= n; } // yukarı yönün eksene dik bileşeni
          const eb = ex * dx + ey * dy + ez * dz, t = -eb + Math.sqrt(Math.max(0, eb * eb - (l * l - R * R)));
          E[0] += dx * t; E[1] += dy * t; E[2] += dz * t;
        }
        return E;
      };
      const push = () => { for (let v = NA; v < NR * NA; v++) { const o = v * 3, e = exit(pos[o], pos[o + 1], pos[o + 2]); if (e[0] || e[1] || e[2]) for (let q = 0; q < 3; q++) { pos[o + q] += e[q] * out; pos[o + NO + q] += e[q] * out; } } };
      // Yalnız köşeler dışarı çıkar: belden dizin önüne atlayan tek bir şerit uyluğun içinden geçer, diz kumaşı deler. Her sütun kendi boyunca eşit
      // aralıklarla yeniden dizilir ve yine dışarı itilir: sıralar uyluğun üstüne yayılır, kumaş kucağa serilir.
      const M = NR - 1, col = new Float64Array(M * 3), L = new Float64Array(M);
      push();
      for (let it = 0; it < 3; it++) {
        for (let i = 0; i < NA; i++) {
          for (let j = 0; j < M; j++) { const o = (j * NA + i) * 3; col[j * 3] = pos[o]; col[j * 3 + 1] = pos[o + 1]; col[j * 3 + 2] = pos[o + 2]; L[j] = j ? L[j - 1] + Math.hypot(col[j * 3] - col[j * 3 - 3], col[j * 3 + 1] - col[j * 3 - 2], col[j * 3 + 2] - col[j * 3 - 1]) : 0; }
          for (let j = 1, a = 0; j < M - 1; j++) {
            const at = (L[M - 1] * j) / (M - 1); while (a < M - 2 && L[a + 1] < at) a++;
            const f = clamp((at - L[a]) / Math.max(1e-9, L[a + 1] - L[a])), o = (j * NA + i) * 3;
            for (let q = 0; q < 3; q++) { const d = (lerp(col[a * 3 + q], col[a * 3 + 3 + q], f) - col[j * 3 + q]) * seat; pos[o + q] += d; pos[o + NO + q] += d; }
          }
        }
        push();
      }
      // Köşeleri dışarıda olan bir yüzün ortası yine de bacağa girebilir (diz küresi): yüzün ortası sınanır, dört köşesi birlikte çıkar.
      for (let it = 0; it < 2; it++) for (let j = 1; j < M - 1; j++) for (let i = 0; i < NA; i++) {
        const Q = [j * NA + i, j * NA + ((i + 1) % NA), (j + 1) * NA + i, (j + 1) * NA + ((i + 1) % NA)], e = exit((pos[Q[0] * 3] + pos[Q[1] * 3] + pos[Q[2] * 3] + pos[Q[3] * 3]) / 4, (pos[Q[0] * 3 + 1] + pos[Q[1] * 3 + 1] + pos[Q[2] * 3 + 1] + pos[Q[3] * 3 + 1]) / 4, (pos[Q[0] * 3 + 2] + pos[Q[1] * 3 + 2] + pos[Q[2] * 3 + 2] + pos[Q[3] * 3 + 2]) / 4);
        if (e[0] || e[1] || e[2]) for (const v of Q) for (let q = 0; q < 3; q++) { pos[v * 3 + q] += e[q] * out; pos[v * 3 + NO + q] += e[q] * out; }
      }
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const jj = Math.min(j, NR - 2), v = j * NA + i, a = ((jj) * NA + ((i + 1) % NA)) * 3, b = (jj * NA + ((i + NA - 1) % NA)) * 3, c = (Math.max(0, jj - 1) * NA + i) * 3, d = (Math.min(NR - 2, jj + 1) * NA + i) * 3, ux = pos[a] - pos[b], uy = pos[a + 1] - pos[b + 1], uz = pos[a + 2] - pos[b + 2], vx = pos[c] - pos[d], vy = pos[c + 1] - pos[d + 1], vz = pos[c + 2] - pos[d + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = -Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; nor[v * 3] = -x; nor[v * 3 + 1] = -y; nor[v * 3 + 2] = -z; const o = (NR * NA + v) * 3; nor[o] = x; nor[o + 1] = y; nor[o + 2] = z; }
    if (seat > 0) for (let o = 0; o < NO; o++) pos[o + NO] = lerp(pos[o + NO], pos[o] - nor[o] * thick * H, seat); // kucakta kumaş yatar: iç yüz merkeze doğru değil, yüzeyin altına çekilir (yoksa iki yüz çakışır, koyu üçgenler çıkar)
  }
  return { pos, nor, rest, aC, ao, index, update, R0, y0, y1 };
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
export { mir, mirQ, norm, qmul, qrot, qslerp, qinv, place, sub, add };
