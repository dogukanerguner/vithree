// Gerçekçi hayvanın postu: tür ve cinse göre renk düzeni, tüy boyu ve çıplak deri (burun, dudak, tırnak, kulak içi). Köşe köşe boyanır; saf hesap.
import * as THREE from 'three';
import { clamp, lerp, ss, noise, GAPE, bowAt, LOWBOW } from './beast-form.js';

const lin = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// main: gövde, back: sırt, belly: karın ve göğüs, sock: bacak ucu, face: yüzün altı, mark: leke/çizgi, tip: kuyruk ucu, ear: kulak arkası, inner: kulak içi, nose, lip, horn: tırnak
const BASE = { nose: '#141010', lip: '#1a100e', inner: '#c98f84', mouth: '#5a2027', horn: '#2a211c', whisker: '#e8e4dc' };
const PAL = {
  fox: { main: '#b5622f', back: '#8c4622', belly: '#efe6da', sock: '#1d1512', face: '#f4ede2', mark: '#2a1a12', tip: '#f6f1e8', ear: '#1b1412', inner: '#cbb6a4', whisker: '#1a1412' },
  bunny: { main: '#9a7f63', back: '#6f5842', belly: '#f1ebe2', face: '#d9cbb8', sock: '#b89f83', tip: '#fbf8f2', ear: '#8a7058', inner: '#d9a596', nose: '#c98a80', lip: '#a87268' },
  mouse: { main: '#8d8078', back: '#6b5f58', belly: '#e6ded6', face: '#cfc4ba', sock: '#dba79c', ear: '#a98d84', inner: '#e0a79c', nose: '#dc9488', lip: '#c08078', tail: '#cf9a90' },
  bear: { main: '#5e3d24', back: '#48301e', belly: '#5a3a24', face: '#a17a52', sock: '#33221a', ear: '#543620', inner: '#6e4c34' },
  pig: { main: '#e0a698', back: '#d6988a', belly: '#e8b4a6', face: '#e2a899', sock: '#d89a8c', ear: '#d89688', inner: '#cf8478', nose: '#d5887e', lip: '#b06a62', horn: '#5b463c', tail: '#dba092' },
  sheep: { main: '#e9e0cf', back: '#e2d8c4', belly: '#e6dcc9', face: '#3a322d', sock: '#332c28', ear: '#3a322d', inner: '#80625a', nose: '#241c1a', lip: '#1c1614' },
  cow: { main: '#ddd6cb', back: '#ddd6cb', belly: '#d9cfc4', face: '#ddd6cb', mark: '#231a17', sock: '#d8d0c6', /* beyaz, gün ışığında yanmayacak kadar koyu */ ear: '#231a17', inner: '#cf9d90', nose: '#c08e84', lip: '#8f625a', tail: '#efe9e0', horn: '#3a302a' },
  deer: { main: '#a9693a', back: '#7f4a28', belly: '#efe5d6', face: '#c49a72', mark: '#f4ead9', sock: '#8f5a34', tip: '#f8f3ea', ear: '#8a5936', inner: '#dcbfae', horn: '#1c1512' },
  retriever: { main: '#c8955a', back: '#b57f45', belly: '#ecd6b2', face: '#dcb688', sock: '#d2a670', tip: '#d8b27c', ear: '#a87238' },
  shepherd: { main: '#a8713e', back: '#2a211c', belly: '#c59a68', face: '#3b2c23', sock: '#b98450', tip: '#1e1714', ear: '#241b17' },
  beagle: { main: '#b0713c', back: '#211814', belly: '#f4eee4', face: '#f6f0e6', sock: '#f3ece1', tip: '#f8f3ea', ear: '#96592c' },
  husky: { main: '#6d7076', back: '#3a3c42', belly: '#f3f0ec', face: '#f6f3ee', sock: '#f0ece6', tip: '#e8e4de', ear: '#3a3c42' },
  corgi: { main: '#c67f3e', back: '#b0692e', belly: '#f7f1e7', face: '#f8f3ea', sock: '#f7f1e7', tip: '#f3e6d2', ear: '#b0692e' },
  dalmatian: { main: '#f2eee8', back: '#f2eee8', belly: '#f4f0ea', face: '#f2eee8', mark: '#1c1615', sock: '#f2eee8', ear: '#241c1a' },
  tabby: { main: '#8d7a62', back: '#6a5a47', belly: '#d9ccb8', face: '#e2d8c8', mark: '#2c241d', sock: '#a08d74', ear: '#7a6850', nose: '#a85f54' },
  ginger: { main: '#d08a48', back: '#b86f30', belly: '#f3e4cd', face: '#f6ead8', mark: '#a0561f', sock: '#e6bd8c', ear: '#c27a3a', nose: '#d08a7c' },
  tuxedo: { main: '#272325', back: '#201d1f', belly: '#f5f2ec', face: '#f5f2ec', sock: '#f3efe8', ear: '#1d1a1b', nose: '#2a2020' },
  siamese: { main: '#dccbb2', back: '#c8b396', belly: '#eee3d2', face: '#3a2a22', sock: '#3a2a22', tip: '#35261f', tail: '#4a362b' /* siamese'in kuyruğu baştan uca koyudur: yalnız ucu koyu kalınca incelen uçta küçük bir leke gibi duruyordu */, ear: '#33241d' },
  calico: { main: '#f3eee6', back: '#f3eee6', belly: '#f6f2ec', face: '#f6f2ec', mark: '#241c19', mark2: '#c87a36', sock: '#f3eee6', ear: '#c87a36', nose: '#d59488' },
  black: { main: '#3a3537', back: '#2e2a2c', belly: '#443e40', face: '#2e2a2c', sock: '#272425', ear: '#272425', inner: '#6a5450' },
  persian: { main: '#e9ddca', back: '#e2d2ba', belly: '#f5eee2', face: '#f4ecdf', sock: '#ece1cf', ear: '#dcc9ae', nose: '#c98f84' },
};

/** Rengi elle yazılan alanlar (screenplay) türün düzenindeki yerlerine geçer. Çizgi film boyaları gerçek ışıkta solmasın diye biraz koyulur. */
export function palette(D, spec = {}) {
  const own = PAL[D.breed] ?? PAL[D.species] ?? {}, P = { ...BASE, ...own }, tone = (c) => `#${(() => { const k = new THREE.Color(c); k.setRGB(k.r ** 1.12 * 0.92, k.g ** 1.12 * 0.92, k.b ** 1.12 * 0.92); return k; })().getHexString()}`, dark = (c) => `#${new THREE.Color(c).multiplyScalar(0.62).getHexString()}`;
  if (own.nose && !own.lip) P.lip = `#${new THREE.Color(own.nose).multiplyScalar(D.species === 'bunny' ? 0.40 /* tavşanın aralık ağzında alt dudak geniş, soluk pembe bir şerit oluyordu */ : 0.74).getHexString()}`; // pembe burunlunun dudağı da pembedir (sarman, tekir): beyaz ağız çevresinde kapkara bir şerit durmaz
  if (spec.color) { P.main = tone(spec.color); if (!['cow', 'dalmatian', 'calico', 'pig', 'sheep'].includes(D.breed ?? D.species)) P.back = dark(P.main); else P.back = P.main; if (!spec.earColor && !['fox', 'cow', 'sheep', 'dalmatian'].includes(D.breed ?? D.species)) P.ear = P.back; }
  for (const [k, to] of [['bellyColor', ['belly', 'face', 'tip']], ['markColor', ['mark']], ['limbColor', ['sock']], ['pawColor', ['sock']], ['earColor', ['ear']], ['tailColor', ['tail']], ['snoutColor', ['face']], ['headColor', ['head']]]) if (spec[k]) for (const t of to) P[t] = tone(spec[k]);
  const o = {}; for (const k in P) o[k] = lin(P[k]); o.breed = D.breed ?? D.species; o.seed = 0; for (const ch of String(spec.seed ?? 0)) o.seed = (o.seed * 31 + ch.charCodeAt(0)) % 997; return o;
}

const hTop = { fox: 0.25, siamese: 0.24, bear: 0.22, husky: 0.36, beagle: 0.30 }; // arka bacakta çorap topuktan başlar: katlanan baldır buttan koyu görünmez
/** Uzayda seyrek, düzensiz benekler (Dalmaçyalı): (u, v, q) hücre biriminde. */
function spotAt(u, v, q, r0) {
  let s = 0; for (let i = 0; i < 8; i++) { const a = Math.floor(u - 0.5) + (i & 1), d = Math.floor(v - 0.5) + ((i >> 1) & 1), e = Math.floor(q - 0.5) + (i >> 2), h = (o) => { const t = Math.sin(a * 127.1 + d * 311.7 + e * 74.7 + o) * 43758.5453; return t - Math.floor(t); }; s = Math.max(s, ss(0.10, 0.0, Math.hypot(u - a - 0.5 - (h(0) - 0.5) * 0.7, v - d - 0.5 - (h(3) - 0.5) * 0.7, q - e - 0.5 - (h(7) - 0.5) * 0.7) - r0 * (0.4 + 0.9 * h(11)))); } return s;
}
const FACE = { fox: 'mask', husky: 'mask', corgi: 'mask', beagle: 'mask', tuxedo: 'mask', deer: 'muzzle', bear: 'muzzle', shepherd: 'muzzle', retriever: 'muzzle', bunny: 'muzzle', mouse: 'muzzle', tabby: 'muzzle', ginger: 'muzzle', siamese: 'point', sheep: 'all', persian: 'muzzle', calico: 'mask' };
/**
 * Bir köşenin postu. Q: sculpt().where çıktısı, n: normal. Döner: [r, g, b, tüy boyu (omuz birimi; eksi: çıplak parlak deri)].
 */
export function coat(D, P, Q, n) {
  const F = D.fur, H = D.head, [wt, wn, wh, wf, wk, wl] = Q.w, S = P.seed, b = P.breed, { x, y, z } = Q, N = (k, o = 0) => noise(x * k + o + S, y * k + 7.3, z * k + o * 2), wob = (N(9) - 0.5) + 0.5 * (N(23, 3) - 0.5), leg = wf + wk;
  // Gövde: sırttan karna geçiş; göğüs ve boğaz karın rengindedir.
  const under = ss(0.05, 0.62, -n[1] + wob * 0.5) * wt, front = ss(0.35, 0.80, n[2] * 0.9 - n[1] * 0.35 + wob * 0.35) * (wt * ss(D.chest[1], D.chest[1] + D.chest[4], z + 0.1) + wn), dors = ss(0.35, 0.95, n[1] + wob * 0.35) * (wt + wn * 0.8 + leg * ss(0.5, 0.66, y));
  let c = mix(P.main, P.back, dors); c = mix(c, P.belly, clamp(under + front));
  let l = F.trunk; l = lerp(l, F.belly, under); l = lerp(l, F.neck, wn); l = lerp(l, F.chest, front);
  const spots = (k, t, col, o = 0) => { const s = ss(t, t + 0.035, noise(Q.sx * k + S * 1.3 + o, y * k + 2, z * k + o)); c = mix(c, col, s); return s; };
  if (b === 'shepherd') c = mix(c, P.back, ss(0.60, 0.68, y - 0.10 * ss(0.1, 0.35, z) + wob * 0.12) * (wt + 0.75 * wn * ss(0.1, -0.5, n[2]) + wk * ss(0.68, 0.74, y)));
  if (b === 'beagle') c = mix(c, P.back, ss(0.70, 0.76, y + wob * 0.06) * wt * (1 - under));
  if (b === 'husky') c = mix(c, P.belly, ss(0.70, 0.60, y + wob * 0.10) * wt);
  if (b === 'corgi') c = mix(c, P.belly, wn * ss(-0.1, 0.4, n[2]));
  if (b === 'deer') { // benek dizileri: sırt boyunca
    const u = z * 13 + (Math.floor(y * 15) % 2) * 0.5, v = y * 15, du = u - Math.floor(u) - 0.5 + 0.25 * (noise(Math.floor(u) + S, Math.floor(v), 1) - 0.5), dv = v - Math.floor(v) - 0.5 + 0.25 * (noise(Math.floor(v), Math.floor(u) + S, 2) - 0.5); c = mix(c, P.mark, ss(0.27, 0.17, Math.hypot(du, dv)) * wt * (1 - under) * ss(0.62, 0.70, y) * ss(0.985, 0.90, Math.abs(n[1])));
    c = mix(c, P.tip, wt * ss(-0.70, -0.86, n[2]) * 0.9);
  }
  if (b === 'tabby' || b === 'ginger') { // uskumru deseni: omurgadan inen ince, yer yer kopan çizgiler; sırt boyunca koyu bir şerit. Çizgi aşağı indikçe incelir ve solar
    const down = ss(D.back[0] - 0.02, D.back[0] - 0.30, y), brk = ss(0.34, 0.50, noise(x * 9 + 3, y * 8 + S, z * 9)), s = ss(lerp(0.10, 0.45, down), lerp(0.55, 0.95, down), Math.sin(z * 53 + 3.6 * noise(x * 5, y * 6 + S, z * 4) + y * 7)) * lerp(1, 0.70 * brk + 0.12, down) * (wt + 0.5 * wn) * (1 - under), sp = ss(0.055, 0.022, x) * ss(0.55, 0.9, n[1]) * wt; c = mix(c, P.mark, Math.max(s * 0.78, sp * 0.8)); }
  if (b === 'cow' || b === 'calico') { const wx = 0.5 * (N(7, 4) - 0.5) + 0.18 * (N(17, 8) - 0.5), sp = (k, t, col, o) => { c = mix(c, col, ss(t, t + 0.03, noise(Q.sx * k + S * 1.3 + o + wx, y * k + 2 + wx, z * k * 0.9 + o - wx))); }; sp(3.6, 0.53, P.mark, 0); if (P.mark2) sp(4.4, 0.56, P.mark2, 11); }
  const dots = (k, r0) => { c = mix(c, P.mark, spotAt(Q.sx * k + 40 + S, y * k + 9, z * k + 40, r0)); };
  if (b === 'dalmatian') dots(9, 0.34);
  // Kuyruk
  if (wl > 0.01) {
    let t = mix(P.tail ?? P.main, P.tail ?? P.back, ss(0.2, 0.9, n[1] + wob) * 0.8); if (P.tip) t = mix(t, P.tip, b === 'deer' ? ss(0.2, -0.3, n[1] + wob * 0.5) : ss(0.66, 0.74, Q.t + wob * 0.16));
    if (b === 'tabby' || b === 'ginger') t = mix(t, P.mark, ss(0.1, 0.5, Math.sin(Q.t * 40)) * 0.8); if (D.tail.tuft) t = mix(t, P.mark ?? P.back, ss(0.74, 0.84, Q.t)); if (b === 'cow') t = mix(t, P.mark, ss(0.76, 0.86, Q.t));
    c = mix(c, t, wl); l = lerp(l, D.tail.bare ? -0.4 : D.tail.tuft ? lerp(F.tail, 0.085, ss(0.68, 0.86, Q.t)) : F.tail * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.12 + Q.t * 0.86))) * (F.feather > 0.08 ? lerp(1.5, 0.6, ss(-0.5, 0.6, n[1])) : 1), ss(0.25, 0.75, wl));
  }
  // Bacaklar: aşağı doğru kısalan tüy, çorap, pati
  if (leg > 0.01) {
    const top = D.breed === 'corgi' ? 0.24 : b === 'beagle' ? 0.42 : b === 'husky' ? 0.5 : b === 'sheep' ? 0.42 : b === 'tuxedo' ? 0.13 : b === 'mouse' ? 0.09 : b === 'bunny' ? 0.16 : 0.44, tp = lerp(top, hTop[b] ?? top, wk / (leg || 1)), low = ss(tp + 0.07, tp - 0.09, y + wob * 0.10) * leg, soft = ['bunny', 'mouse', 'retriever', 'tabby', 'ginger', 'persian', 'pig'].includes(b) ? 0.75 : 1;
    c = mix(c, P.sock, low * soft); l = lerp(l, lerp(F.leg, F.trunk, ss(0.40, 0.66, y)), leg); if (F.feather) l = Math.max(l, F.feather * leg * ss(0.25, 0.8, -n[2]) * ss(0.12, 0.30, y) * ss(0.80, 0.55, y)); if (b === 'tabby' || b === 'ginger') c = mix(c, P.mark, 0.62 * leg * ss(0.30, 0.80, Math.sin(y * 50 + 2.4 * noise(x * 8, y * 6 + S, z * 8) + z * 5)) * ss(0.13, 0.19, y) * ss(-0.35, 0.35, n[0] * (Math.sign(Q.sx) || 1) + 0.25)) /* bacakta halkalar: dışta belirgin, içte silik */; if (b === 'sheep') l = lerp(l, F.leg, ss(0.50, 0.42, y) * leg); if (b === 'cow') { const s = ss(0.56, 0.60, noise(Q.sx * 3.1 + S * 1.3, y * 3.1 + 2, z * 3.1)); c = mix(c, P.mark, s * leg * ss(0.35, 0.5, y)); } if (b === 'dalmatian') dots(9, 0.34);
    if (D.paw.type === 'hoof') { if (y < D.paw.h * 1.12 && leg > 0.5) { c = mix(P.horn, mul(P.horn, 2.0), 0.5 * y / D.paw.h); l = -0.6; } } else { if (D.species === 'mouse' && y < 0.10) { c = P.sock; l = Math.min(l, 0.002); } if (n[1] < -0.72 && y < 0.03) { c = P.nose; l = -0.25; } }
  }
  if (wh > 0.01) { const f = head(D, P, Q.in > 0 && wh <= 0.5 ? { ...Q, in: 0, rim: 9 } /* çenenin altında, boğazda baş ağırlığı az olan köşeler ağız kamasının uzantısına düşer ama dış yüzdür: ağız içinin rengini alıp tüyünü koruyunca çene altında koyu kırmızı tüy çizgileri oluyordu (ayı). Çenenin dış rengini alırlar */ : Q, n, N, wob), k = ss(0.05, 0.7, wh); c = mix(c, f.c, k); l = f.l < 0 ? (wh > 0.5 ? f.l : l) : lerp(l, f.l, k); }
  const v = 0.90 + 0.20 * N(6, 5); return [c[0] * v, c[1] * v, c[2] * v, l];
}

function head(D, P, Q, n, N, wob) {
  const H = D.head, F = D.fur, b = P.breed, [x, y, z] = Q.hc, e = H.eye, [ny, nz, nx, nh, nd] = H.nose, lipY = H.hinge[0] + (z - H.hinge[1]) * Math.tan(H.alpha), mz = H.muzzle, along = ss(0.55, mz[4] * 0.92, z);
  let c = P.head ?? mix(P.main, P.back, ss(0.3, 0.95, n[1] + wob * 0.4) * 0.8), l = lerp(F.face, F.crown, ss(0.35, 0.75, y)); const kind = FACE[b], cheek = ss(0.36, 0.62, x) * ss(0.55, 0.05, z) * ss(0.35, -0.1, y);
  l = lerp(l, F.cheek, cheek); l = lerp(l, F.muzzle, along); l = lerp(l, F.neck, ss(-0.35, -0.85, z) * 0.8);
  if (b === 'calico' || b === 'cow') { const s = ss(0.50, 0.55, noise(Q.sx * 3.4 + P.seed + 4, 3, Q.z * 2.0 + 1)); c = mix(c, P.mark, b === 'cow' ? ss(0.24, 0.29, x + wob * 0.10) * ss(1.12, 1.02, z + wob * 0.2) : s * ss(0.0, 0.2, y)); if (P.mark2) c = mix(c, P.mark2, ss(0.05, 0.15, -Q.sx / H.hs) * ss(-0.1, 0.1, y)); }
  if (b === 'dalmatian') c = mix(c, P.mark, spotAt((Q.sx / H.hs) * 2.7 + 40, y * 2.7 + 9, z * 2.7 + 40, 0.27));
  if (kind === 'all') { c = mix(P.face, P.main, ss(0.52, 0.70, y + wob * 0.2) * ss(0.45, 0.2, z)); }
  if (kind === 'mask') { // ağzın çevresi ve yanaklar açık renk; sınır gözün altından geçer
    const line = lerp(-0.02 - 0.10 * ss(0.4, 0.9, z), mz[3] + 0.16, along); let w = ss(line + 0.07, line - 0.07, y + wob * 0.12 - 0.22 * ss(0.5, 0.9, x) * ss(0.3, -0.2, z)); if (b === 'tuxedo') w *= ss(1.0, 0.6, x);
    if (b === 'husky') { w = Math.max(w, ss(0.34, 0.24, Math.hypot(x - 0.36, (y - 0.42) * 1.4)), ss(0.05, 0.02, x) * 0.0); w = Math.max(w, ss(0.62, 0.52, Math.hypot(x - 0.55, y - 0.02, z - 0.62))); }
    if (b === 'corgi' || b === 'beagle' || b === 'calico') w = Math.max(w, ss(0.17, 0.10, x + wob * 0.05 + 0.10 * ss(0.4, 0.8, y))); c = mix(c, P.face, w);
    if (b === 'fox') { const a = clamp((z - 0.95) / 0.62), d = Math.hypot(x - lerp(0.40, 0.17, a), y - lerp(0.02, -0.20, a)); c = mix(c, P.mark, 0.75 * ss(0.10, 0.03, d + wob * 0.03) * ss(0.86, 1.0, z) * ss(1.62, 1.4, z)); }
  }
  if (kind === 'muzzle') { const w = b === 'shepherd' ? ss(0.45, 0.80, z + 0.5 * -Math.max(0, y)) : ss(0.62, 0.95, z - 0.6 * Math.max(0, y) + wob * 0.2) * 0.9; c = mix(c, P.face, Math.max(w, ss(-0.28, -0.42, y + wob * 0.15) * (b === 'shepherd' ? 0 : 0.9))); if (b === 'deer') { c = mix(c, P.belly, ss(0.20, 0.06, Math.abs(Math.hypot(x - e.p[0], y - e.p[1], z - e.p[2]) - e.r * 1.35)) * 0.22); c = mix(c, P.mark, ss(-0.02, -0.10, y - mz[3]) * along); c = mix(c, P.nose, 0.7 * ss(0.30, 0.14, Math.hypot(x, y - ny, (z - nz) * 0.8))); } }
  if (kind === 'point') c = mix(c, P.face, ss(0.98, 0.62, Math.hypot(x, y + 0.05, (z - 0.95) * 0.9) + wob * 0.2) * 0.92);
  if (b === 'tabby' || b === 'ginger') { const m = ss(0.2, 0.7, Math.sin(x * 21 + 0.6)) * ss(0.38, 0.55, y) * ss(-0.5, 0.0, z), k = ss(0.35, 0.75, Math.sin(y * 20 - x * 6)) * ss(0.55, 0.75, x) * ss(0.9, 0.2, z); c = mix(c, P.mark, Math.max(m, k) * 0.8); }
  // Göz çevresi kısa tüylüdür.
  const de = Math.hypot(x - e.p[0], y - e.p[1], z - e.p[2]) / e.r; l = lerp(Math.min(l, F.muzzle * 0.9 + 0.001), l, ss(1.02, 1.75, de));
  // Çıplak yerler: burun, dudak, ağız içi.
  const dn = H.disc ? Math.max(Math.hypot(x / (nx * 1.06), (y - ny) / (nh * 1.06)) - 1, (nz - 0.10 - z) * 6) : Math.hypot(x / (nx * 1.08), (y - ny) / (nh * 1.05), (z - nz) / (nd * 1.1)) - 1, r = Math.hypot(y - H.hinge[0], z - H.hinge[1]), f = Math.atan2(y - H.hinge[0], z - H.hinge[1]) - H.alpha - bowAt(H, x, Math.hypot(y - H.hinge[0], z - H.hinge[1])) * (Q.jaw > 0.5 ? LOWBOW : 1), q = r - Math.max(0, x - (H.mw ?? 0.42)) * 1.5;
  if (D.species === 'cow') { const pk = Math.max(ss(1.5, 0.25, dn) * 0.62, Q.jaw > 0.5 ? ss(mz[4] * 0.62, mz[4] * 0.95, z) * 0.5 : 0); c = mix(c, mul(P.nose, 1.05), pk); l *= 1 - 0.6 * pk; } // ineğin burun çevresi ve çene ucu pembe deridir: kürke yumuşak geçer, düz beyaz kalmaz
  if (dn < 0.45 && H.nosePad === 'heart') l *= ss(0.20, 0.45, dn); /* burun aynası kendi ağıdır (beast.js): altındaki yumru ağız ucunun renginde ve tüysüz kalır, aynanın kenarından koyu çıkıntı görünmez */ else if (dn < 0.45) { const nc = mul(P.nose, 0.9 + 0.5 * ss(0.2, 0.9, n[1])); if (dn < 0.07) return H.nosePad && !H.disc ? { c: mul(P.nose, 0.85), l: -0.25 } /* burun derisi kendi ağıyla üstte durur (beast.js): altında kalan kaba ağ parlamaz, kenarından köşe köşe ışımaz */ : { c: nc, l: -1 }; c = mix(c, mix(nc, c, 0.25), ss(0.40, 0.10, dn)); l *= ss(0.20, 0.45, dn); } // burun derisi kürke bir ağ gözünden geniş bir kuşakta geçer: sınır köşe köşe kırılmaz, tüy buruna doğru kısalıp biter
  if (['cow', 'sheep', 'deer', 'pig'].includes(D.species)) { const k = D.species === 'cow' ? 0.75 : 0.1; l *= ss(mz[4] * 1.12, mz[4] * 0.8, z) * (1 - k) + k; } // ineğin yüzü çıplak kalmaz: düz beyaz deri plastik gibi parlar
  if (Q.in < 0) l = Math.min(l, F.muzzle * 0.6);
  if (Q.in === 0 && q > H.corner - 0.04 && r < H.reach * 0.97 && n[0] * (Math.sign(Q.sx) || 1) < 0.30 /* yana, dışarı bakan yüz dudağın dış derisidir: o dış yüzde kalır (domuzda kara bir bıyık, ayıda tırtıklı geniş bir ağız çizgisi oluyordu) */) { /* dudakların birbirine bakan düz yüzleri (üst dudağın altı, alt dudağın üstü): kenardan uzak kısmı dış yüz sayılıp kürk renginde kalıyordu. Esneyen kedide (baş geriye yatar, damağa alttan bakılır) damak oyuğunun iki yanında düz, açık gri iki duvar olarak görünüyordu. Ağız kapalıyken birbirine değer, görünmez: dudak derisidir, koyu ve tüysüz */ const hf = Math.atan2(Q.h[1] - H.hinge[0], Q.h[2] - H.hinge[1]) - H.alpha, lowJ = Q.jaw > 0.5, aL = lowJ ? H.alpha - GAPE : H.alpha, face = (n[1] * Math.cos(aL) - n[2] * Math.sin(aL)) * (lowJ ? 1 : -1); if ((face > 0.70 && Math.abs(lowJ ? hf + GAPE : hf) * r < 0.10) || (hf < -0.03 && hf > -GAPE + 0.03) /* iki dudak düzleminin arasında, köşenin önünde kalan her yüz ağız boşluğuna bakar */) { Q.in = 1; Q.cheek = hf < -0.05 && hf > -GAPE + 0.05 ? 1 : 0; } }
  if (Q.in > 0) { const R = (() => { const deep = ss(H.reach * 0.95, H.corner, r); if (Q.cheek) return { c: mix(mix(mul(P.mouth, 1.5), lin('#b0606a'), 0.35), mul(P.mouth, 0.16), ss(0.0, 0.85, deep)), l: -0.55 }; /* yanak içi: önde koyu pembe, geride boğaz karanlığı */ const hf = Math.atan2(Q.h[1] - H.hinge[0], Q.h[2] - H.hinge[1]) - H.alpha, pl = Math.min(Math.abs(hf), Math.abs(hf + GAPE)) * r; if (pl < 0.05 || r > H.reach * 0.88 || Math.abs(x) > mz[5] * H.wide * 0.60) return /* dudağın yuvarlak kenarı da koyudur: pembe diş eti yalnız içerideki oyuktadır, kenarda köşe köşe damlamaz */ { c: mix(mul(P.lip, 0.42), mul(P.mouth, 0.7), 0.20 * deep) /* üst dudağın sarkan iç yüzü (ayıda çenenin iki yanında) dışarıdan görünür: köşeye doğru ağız kırmızısına dönünce kürkün arasında koyu kırmızı çizgiler oluyordu; dudak derisi köşede de koyudur */, l: -0.55 }; /* dudakların birbirine değen yüzü: koyu, mat */ return { c: mix(mix(mul(P.mouth, 1.7), lin('#b0606a'), 0.6), mul(P.mouth, 0.14), ss(0.05, 0.9, deep)), l: -0.55 }; })(); if (Q.rim < 8) R.c = mix(R.c, mix(mul(P.lip, 0.40), [0.03, 0.02, 0.02], 0.6), ss(-0.13, -0.02, Q.rim)); return R; } // önde pembe damak ve diş eti, arkada koyu boğaz; dudağın kenarı içeriden de koyudur
  const cat = D.species === 'cat' /* kedinin dudağı ince ve açık renklidir: geniş koyu bant bıyık yastıklarının altında kara bir hilal oluyordu */, lip = q > H.corner - 0.06 && Q.in === 0 ? ss(H.disc ? 0.075 : cat ? 0.07 : 0.115, H.disc ? 0.018 : 0.0 /* dar bant: ağzın içine bağlı köşeler artık dudak halkasındadır (beast.js), çeneyi karartan geniş bant gerekmez */ /* tüysüz domuzda kenara oturmayan köşeler (kenardan yarım göz uzakta) de kenar kadar koyudur: yoksa iç yüze uzanan üçgenleri soluk diken gibi görünür */, Q.rim < 8 ? Math.max(0, Q.rim) : Math.abs(f) * r) : 0; if (lip > 0) { c = mix(c, mix(mul(c, 0.42), mix(mul(P.lip, 0.45), [0.035, 0.022, 0.022], 0.55), 0.35 + 0.65 * ss(0.5, 1, lip)), lip * lip * (H.disc ? 0.70 : cat ? 0.55 : 0.95)); /* bant iki ağ gözünden geniştir: köşe renkleri testere dişi yapmaz */ /* ince koyu dudak çizgisi */ { const lf = Q.rim < 8 ? ss(Q.jaw > 0.5 ? 0.04 : 0.075, 0.0, Math.max(0, Q.rim)) : lip; /* alt dudağın altında tüy kenara kadar gelir: çıplak soluk bant kalmaz */ l *= (1 - lf) * (1 - lf); } } /* dudakta kadife: tüy kenara doğru sıfıra iner */ // yumuşak geçiş: köşe renkleriyle ince çizgi tırtıklı çıkar, çizgiyi kıvrımın gölgesi verir
  if (Q.rim < 8 && q < H.corner + 0.30) l = Math.min(l, lerp(F.muzzle * 0.3, Math.max(l, F.muzzle), ss(0.02, 0.24, Q.rim) * 0.999 + 0.001)); /* ağız köşesinin derisinde tüy kısadır: uzun yanak tüyü (ayı) açılan ağzın önünde saçak gibi sarkıyordu */
  { const near = Q.rim < 8 ? ss(0.22, 0.06, Q.rim) : 1, k = Q.in === 0 ? ss(0.11, 0.0, Math.abs(q - H.corner + 0.02)) * ss(0.085, 0.0, Math.abs(f) * r) * near : 0, kk = Q.in === 0 ? ss(0.17, 0.05, Math.abs(q - H.corner + 0.02)) * ss(0.15, 0.05, Math.abs(f) * r) * near : 0; l = Math.min(l, lerp(l, F.muzzle * 0.3, kk)); /* köşenin çevresinde tüy kısadır: açık ağzın üstüne tek tek kıl sarkmaz */ if (k > 0) { c = mix(c, [0.03, 0.02, 0.02], (cat ? 0.5 : 0.85) * k); l *= 1 - k; } } // ağız köşesi: dudakların birleştiği yerde koyu, belirgin bir kıvrım
  return { c, l };
}

/** Kulak: loc kulak birimindeki yer [yan, uç, ön], nz: yüzeyin öne bakışı. */
export function earCoat(D, P, loc, nl) {
  const E = D.head.ear, t = clamp(loc[1] / E.len), hang = E.type === 'flop', rim = E.type === 'prick' ? ss(0.45, 0.95, loc[2] / E.w) * ss(0.62, 0.22, t) : 0, inn = hang ? 0 : (E.type === 'prick' ? ss(0.30, 0.70, nl) /* dik kulağın kenar kalınlığı dış renktedir: iç renk ve açık saçak yalnız öne bakan yüzdedir, yoksa arkadan bakınca iç kenar soluk bir çubuk gibi okunur */ : ss(0.05, 0.55, nl)) * (1 - 0.9 * rim), edge = ss(0.75, 1.0, Math.abs(loc[0]) / E.w), F = D.fur, w = noise(loc[0] * 7, loc[1] * 7, 3 + P.seed) - 0.5;
  let c = P.ear; if (P.breed === 'fox') c = mix(P.main, P.ear, ss(0.10, 0.45, t + w * 0.2)); if (P.breed === 'corgi' || P.breed === 'deer' || P.breed === 'bunny') c = mix(c, P.back, ss(0.8, 1, t)); if (P.breed === 'dalmatian') c = mix(P.main, P.ear, ss(0.5, 0.56, w + 0.5));
  const fringe = ss(0.35, 0.9, Math.abs(loc[0]) / E.w) * (1 - ss(0.5, 0.95, t)), ic = mix(mul(P.inner, 0.55 + 0.45 * t), ['pig', 'mouse', 'cow'].includes(P.breed) ? P.inner : P.belly, fringe * (E.type === 'prick' ? 0.45 : 0.75));
  const sh = D.species === 'mouse' ? (0.62 + 0.38 * ss(0.0, 0.7, t)) * (1 - 0.22 * ss(0.55, 1.0, Math.abs(loc[0]) / E.w) ) * (0.94 + 0.12 * noise(loc[0] * 23, loc[1] * 23, 5)) : 1; /* çıplak kulak: dibi koyu, kenarı gölgeli; düz pembe disk değil */
  return [...mul(mix(c, ic, inn), sh), D.species === 'mouse' ? 0.0011 : lerp(hang ? (F.ear * 1.3 + 0.22 * F.cheek) * ss(-0.05, 0.3, t) + 0.006 : F.ear, D.species === 'mouse' ? 0 : F.ear * (0.5 + 1.3 * fringe), inn) * (1 - 0.35 * edge * (hang ? 0 : 1))];
}
export { lin, mix, mul };
