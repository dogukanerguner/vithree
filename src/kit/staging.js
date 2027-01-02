// Sahneleme matematiği: yürüyüş yolları (engel çevresinden dolaşma, yay çizerek yola çıkma, boş yer bulma) ve çekim ölçümleri.
// Hepsi saf fonksiyondur: three.js yok, durum yok, rastgelelik yok. Aynı senaryo her zaman aynı yolu verir.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ───────────────────────── Yol ─────────────────────────
// Engel: { x, z, r, name? } (r: yürüyenin yarı eni içindedir: yolun merkez çizgisi bu dairenin dışında kalır).
// wet(x, z): basılamayan yer (su) — isteğe bağlı.

/** Doğru parçası [a, b] bütün engellerin dışında mı? */
function clearLine(ax, az, bx, bz, obs, wet) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  for (const o of obs) {
    const u = l2 ? clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2) : 0;
    if (Math.hypot(ax + dx * u - o.x, az + dz * u - o.z) < o.r - 1e-6) return false;
  }
  if (wet) for (let i = 1, n = Math.max(1, Math.ceil(Math.sqrt(l2) / 0.2)); i <= n; i++) if (wet(ax + (dx * i) / n, az + (dz * i) / n)) return false;
  return true;
}
const clearChain = (P, obs, wet) => { for (let i = 1; i < P.length; i++) if (!clearLine(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1], obs, wet)) return false; return true; };

/** Basılabilen en yakın yer: nokta boşsa kendisi; değilse halka halka aranır, eşit uzaklıkta geldiği yöne (from) yakın olan seçilir. Bulunamazsa null. */
export function freeSpot([x, z], from, obs, wet, reach = 6) {
  const ok = (px, pz) => !(wet?.(px, pz)) && obs.every((o) => Math.hypot(px - o.x, pz - o.z) >= o.r - 1e-6);
  if (ok(x, z)) return [x, z];
  for (let r = 0.1; r <= reach; r += 0.1) {
    let best = null, bd = Infinity;
    for (let k = 0; k < 32; k++) {
      const px = x + Math.sin((k / 32) * Math.PI * 2) * r, pz = z + Math.cos((k / 32) * Math.PI * 2) * r;
      if (!ok(px, pz)) continue;
      const d = Math.hypot(px - from[0], pz - from[1]);
      if (d < bd - 1e-9) { bd = d; best = [Math.round(px * 100) / 100, Math.round(pz * 100) / 100]; }
    }
    if (best) return best;
  }
  return null;
}

const CELL = 0.25;
/** Izgarada en kısa yol (A*). Döner: köşe noktaları ya da null. Yalnız düz yol kapalıysa çağrılır. */
function search(from, to, obs, wet) {
  const pad = 2 + Math.max(0, ...obs.map((o) => o.r)) * 2;
  for (const grow of [1, 2.5]) {
    const x0 = Math.min(from[0], to[0]) - pad * grow, z0 = Math.min(from[1], to[1]) - pad * grow;
    const nx = Math.ceil((Math.max(from[0], to[0]) + pad * grow - x0) / CELL) + 1, nz = Math.ceil((Math.max(from[1], to[1]) + pad * grow - z0) / CELL) + 1;
    if (nx * nz > 90000) continue;
    const free = new Int8Array(nx * nz), g = new Float64Array(nx * nz).fill(Infinity), back = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz);
    const at = (p) => clamp(Math.round((p[0] - x0) / CELL), 0, nx - 1) + nx * clamp(Math.round((p[1] - z0) / CELL), 0, nz - 1);
    const s = at(from), e = at(to), px = (i) => x0 + (i % nx) * CELL, pz = (i) => z0 + Math.floor(i / nx) * CELL;
    const open = (i) => { if (!free[i]) { const x = px(i), z = pz(i); free[i] = i === s || i === e || (!wet?.(x, z) && obs.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + 0.06)) ? 1 : -1; } return free[i] > 0; };
    // İkili yığın: [öncelik, sıra, hücre]; eşit öncelikte önce eklenen gelir (sonuç hep aynı).
    const heap = []; let order = 0;
    const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    const push = (v) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && less(heap[c], heap[m])) m = c; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
    g[s] = 0; push([0, order++, s]);
    while (heap.length) {
      const i = pop()[2];
      if (done[i]) continue;
      done[i] = 1;
      if (i === e) { const P = [to]; for (let k = back[e]; k !== -1 && k !== s; k = back[k]) P.push([px(k), pz(k)]); P.push(from); return P.reverse(); }
      const cx = i % nx, cz = Math.floor(i / nx);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || cx + dx < 0 || cx + dx >= nx || cz + dz < 0 || cz + dz >= nz) continue;
        const j = i + dx + dz * nx;
        if (done[j] || !open(j)) continue;
        const c = g[i] + Math.hypot(dx, dz);
        if (c < g[j] - 1e-9) { g[j] = c; back[j] = i; push([c + Math.hypot(px(j) - px(e), pz(j) - pz(e)) / CELL, order++, j]); }
      }
    }
  }
  return null;
}
/** Gereksiz köşeleri atar: her noktadan görülebilen en uzak noktaya düz gidilir. */
function pull(P, obs, wet) {
  const out = [P[0]];
  for (let i = 0; i < P.length - 1;) { let j = P.length - 1; while (j > i + 1 && !clearLine(P[i][0], P[i][1], P[j][0], P[j][1], obs, wet)) j--; out.push(P[j]); i = j; }
  return out;
}
/** Köşeleri yuvarlar (köşe kesme); uçlar yerinde kalır. */
function round(P) {
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const [a, b, c] = [P[i - 1], P[i], P[i + 1]], ka = i === 1 ? 0.5 : 0.25, kc = i === P.length - 2 ? 0.5 : 0.25;
    out.push([b[0] + (a[0] - b[0]) * ka, b[1] + (a[1] - b[1]) * ka], [b[0] + (c[0] - b[0]) * kc, b[1] + (c[1] - b[1]) * kc]);
  }
  out.push(P.at(-1));
  return out;
}

function sampled(P, to, arc = false, blocked = false) {
  // Eşit aralıklı örnekleme: yolun oranından noktaya tek bölmeyle ulaşılır.
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = S.at(-1), n = Math.max(8, Math.ceil(len / 0.1)), X = new Array(n + 1), Z = new Array(n + 1);
  for (let i = 0, k = 1; i <= n; i++) {
    const s = (len * i) / n; while (k < P.length - 1 && S[k] < s) k++;
    const u = S[k] > S[k - 1] ? clamp((s - S[k - 1]) / (S[k] - S[k - 1])) : 0;
    X[i] = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * u; Z[i] = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * u;
  }
  X[n] = to[0]; Z[n] = to[1];
  return { X, Z, n, len, straight: false, arc, blocked };
}
/**
 * Yolu yana eğer (yol verme): uçları ve uçlardaki yönü aynı kalır, ortası side kadar yana açılır (+ gidiş yönünün soluna). obs ve wet'e değiyorsa null. Saf.
 */
export function bowPath(p, side, { obs = [], wet = null } = {}) {
  const N = Math.max(12, Math.ceil(p.len / 0.15)), Q = [], at = [0, 0];
  for (let i = 0; i <= N; i++) { const u = i / N, h = pathHeading(p, u), k = side * Math.sin(Math.PI * u) ** 2; pathAt(p, u, at); Q.push([at[0] + Math.cos(h) * k, at[1] - Math.sin(h) * k]); }
  const a = Q[0], b = Q[N], near = obs.map((o) => ({ ...o, r: Math.min(o.r, Math.hypot(o.x - a[0], o.z - a[1]) - 0.02, Math.hypot(o.x - b[0], o.z - b[1]) - 0.02) })).filter((o) => o.r > 0.02);
  return clearChain(Q, near, wet) ? sampled(Q, b, true, p.blocked) : null;
}
/**
 * Bir yürüyüşün yolu. from, to: [x, z]; obs: engeller; wet(x, z): basılamayan yer; heading: yola çıkarken gövdenin yönü; flip: geniş dönüş öteki yandan.
 * Yol açıksa düzdür; kapalıysa engellerin çevresinden dolaşır. Dönüş büyükse yola bir yayla çıkılır: oyuncu dönüşün bir kısmını yürürken tamamlar.
 * Döner: { X, Z: eşit aralıklı noktalar, n: parça sayısı, len, straight, blocked: yol bulunamadı mı }.
 */
export function walkPath(from, to, { obs = [], wet = null, heading = null, flip = false } = {}) {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (d < 1e-6) return { X: [from[0], to[0]], Z: [from[1], to[1]], n: 1, len: 0, straight: true, blocked: false };
  // Başlangıçta ya da varışta zaten dibinde durulan engel, o kadarcık küçülür.
  const near = obs.map((o) => ({ ...o, r: Math.min(o.r, Math.hypot(o.x - from[0], o.z - from[1]) - 0.02, Math.hypot(o.x - to[0], o.z - to[1]) - 0.02) })).filter((o) => o.r > 0.02);
  let P = [from, to], blocked = false;
  if (!clearLine(...from, ...to, near, wet)) {
    const raw = search(from, to, near, wet);
    if (!raw) blocked = true;
    else { P = pull(raw, near, wet); for (let k = 0; k < 3; k++) { const Q = round(P); if (!clearChain(Q, near, wet)) break; P = Q; } }
  }
  let arc = false;
  if (heading != null) {
    // Yay: ilk parça, gövdenin yönüyle gidilecek yön arasında bir doğrultuyla başlar.
    const [a, b] = P, l = Math.hypot(b[0] - a[0], b[1] - a[1]), th = Math.atan2(b[0] - a[0], b[1] - a[1]), turn = wrap(th - heading);
    if (Math.abs(turn) > 0.7 && l > 1.1) {
      const t0 = th - Math.sign(turn) * (flip && Math.abs(turn) > 2.1 ? -1 : 1) * Math.min(0.42, Math.abs(turn) * 0.26), L = Math.min(l, 2.6), h = L * 0.36, e = [a[0] + Math.sin(th) * L, a[1] + Math.cos(th) * L], Q = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14, v = 1 - u, b0 = v * v * v, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b3 = u * u * u;
        Q.push([b0 * a[0] + b1 * (a[0] + Math.sin(t0) * h) + b2 * (e[0] - Math.sin(th) * h) + b3 * e[0], b0 * a[1] + b1 * (a[1] + Math.cos(t0) * h) + b2 * (e[1] - Math.cos(th) * h) + b3 * e[1]]);
      }
      if (clearChain(Q, near, wet)) { P = [...Q, ...P.slice(L >= l - 1e-6 ? 2 : 1)]; arc = true; }
    }
  }
  if (P.length === 2) return { X: [from[0], to[0]], Z: [from[1], to[1]], n: 1, len: d, straight: true, blocked };
  return sampled(P, to, arc, blocked);
}
/** Yolun e oranındaki (0–1) nokta: [x, z]. */
export function pathAt(p, e, out = [0, 0]) {
  const q = clamp(e) * p.n, i = Math.min(p.n - 1, Math.floor(q)), u = q - i;
  out[0] = p.X[i] + (p.X[i + 1] - p.X[i]) * u; out[1] = p.Z[i] + (p.Z[i + 1] - p.Z[i]) * u;
  return out;
}
const _a = [0, 0], _b = [0, 0];
/** Yolun e oranındaki yönü (radyan; 0: +z). ±0,16 birimlik kirişten okunur: köşelerde yumuşak döner. p.chord: uzun gövdelinin kirişi (gövdesi yolun kavisine uzanır, köşede burnu tek karede savrulmaz). */
export function pathHeading(p, e) {
  if (p.straight) return Math.atan2(p.X[1] - p.X[0], p.Z[1] - p.Z[0]);
  const w = Math.min(0.5, (p.chord ?? 0.16) / Math.max(0.01, p.len));
  let lo = e - w, hi = e + w; if (lo < 0) { hi -= lo; lo = 0; hi = Math.min(1, 2 * w); } if (hi > 1) { lo = Math.max(0, 1 - 2 * w); hi = 1; }
  pathAt(p, lo, _a); pathAt(p, hi, _b);
  return Math.atan2(_b[0] - _a[0], _b[1] - _a[1]);
}

// ───────────────────────── Çekim ─────────────────────────
/** Açıların ağırlıklı ortalaması: { angle, sure: 0–1 (hepsi aynı yönde mi) }. */
export function meanAngle(list) {
  let s = 0, c = 0, w = 0;
  for (const [a, k] of list) { s += Math.sin(a) * k; c += Math.cos(a) * k; w += k; }
  return { angle: Math.atan2(s, c), sure: w ? Math.hypot(s, c) / w : 0 };
}
const FACE = 0.66, THREE_QUARTER = 0.6; // radyan: yüzün kameradan bu kadarına kadar dönük olması yüzü okutur; fazlasında kamera dolaşır
/**
 * Tek kişilik çekimin yön açısı: base (alışılmış açı) yüzü zaten gösteriyorsa odur; göstermiyorsa kamera yüzün üç çeyrek önüne geçer.
 * face: yüzün yönü; line: konuşulan kişinin yönü (yoksa null). Kamera hep konuşma çizgisinin seyirci (+z) yanında kalır; çizgi
 * derinlemesineyse +x yanında. reach: yüzün base'e göre en çok ne kadar dönük kalabileceği. Böylece karşılıklı çekimlerde oyuncular yer değiştirmiş görünmez (180° kuralı).
 */
export function faceAzimuth(face, base, line = null, reach = FACE) {
  if (Math.abs(wrap(face - base)) <= reach) return base;
  const A = wrap(face - THREE_QUARTER), B = wrap(face + THREE_QUARTER);
  if (line != null) {
    let nx = Math.cos(line), nz = -Math.sin(line); // çizginin dikmesi
    if (Math.abs(nz) > 0.2 ? nz < 0 : nx < 0) { nx = -nx; nz = -nz; }
    const dot = (a) => Math.sin(a) * nx + Math.cos(a) * nz;
    return dot(A) >= dot(B) ? A : B;
  }
  return Math.abs(A) <= Math.abs(B) ? A : B;
}

// ───────────────────────── Kadrajların benzerliği ─────────────────────────
/** Sıçramalı kesme: aynı kişilerin art arda iki çekiminde açı farkı (°), büyüklük oranı ve kadrajda yer değişimi (kadraj yüksekliği = 1) bunların hepsinden küçükse kesme bir hata gibi görünür. */
export const JUMP_CUT = { angle: 22, size: 1.22, move: 0.22 };
/** İki kameranın aynı noktaya bakışı arasındaki fark. A, B: { eye: [x, y, z], dir: [x, y, z] (birim), fov, at: [x, y, z] }. Döner: { angle, size, move }; nokta kameranın arkasındaysa null. Saf. */
export function viewChange(A, B) {
  const R = [A, B].map(({ eye, dir, fov, at }) => {
    const v = at.map((q, i) => q - eye[i]), n = Math.hypot(...v), d = v.reduce((s, q, i) => s + q * dir[i], 0); if (d < 0.05) return null;
    const hl = Math.hypot(dir[0], dir[2]) || 1e-6, rx = -dir[2] / hl, rz = dir[0] / hl, k = 1 / (2 * d * Math.tan((fov * Math.PI) / 360));
    return { v: v.map((q) => q / n), k, x: (v[0] * rx + v[2] * rz) * k, y: (-v[0] * rz * dir[1] + v[1] * (rz * dir[0] - rx * dir[2]) + v[2] * rx * dir[1]) * k };
  }), [a, b] = R; if (!a || !b) return null;
  return { angle: (Math.acos(clamp(a.v.reduce((s, q, i) => s + q * b.v[i], 0), -1, 1)) * 180) / Math.PI, size: Math.max(a.k / b.k, b.k / a.k), move: Math.hypot(a.x - b.x, a.y - b.y) };
}
export const nearlySame = (v) => !!v && v.angle < JUMP_CUT.angle && v.size < JUMP_CUT.size && v.move < JUMP_CUT.move;

/**
 * Kadraj kenarının kestiği figür: 0 (tümüyle içeride ya da dışarıda) … 1 (yarısı kesik). x: ortası, y0/y1: ayağı ve tepesi, rx: yarı eni; hepsi −1…1
 * ekran biriminde. Kenarda yarım kalan gövde, tek başına bir burun ve üst kenarın kestiği baş sayılır; alttan kesilen bacaklar sayılmaz. Saf.
 */
export function edgeCut(x, y0, y1, rx) {
  rx = Math.max(1e-4, rx * 0.8);
  if (Math.abs(x) - rx >= 1 || y0 > 1 || y1 < -1) return 0;
  const seen = clamp((1 - Math.abs(x) + rx) / (2 * rx)), side = seen > 0.93 || seen < 0.03 ? 0 : seen < 0.65 ? 1 : (0.93 - seen) / 0.28;
  return Math.max(side, seen > 0.03 && y1 > 1.03 && y1 + (y0 - y1) * 0.6 < 1 ? 0.8 : 0);
}

// ───────────────────────── Kalabalık ─────────────────────────
/**
 * Birbirinin önünde duranlar. F: [{ far: kameraya uzaklık, rects: [{ x0, x1, y0, y1, head?, far? }] }] (ekran birimi). Her figürün başının ve gövdesinin kendinden
 * yakındaki figürlerce örtülen payı: [{ head, body }] (0–1). Başlar elips, gövdeler dikdörtgen sayılır; kadrajın dışında kalan nokta sayılmaz. Saf.
 */
export function crowdCover(F) {
  const inside = (r, x, y) => (r.head ? ((2 * x - r.x0 - r.x1) / (r.x1 - r.x0)) ** 2 + ((2 * y - r.y0 - r.y1) / (r.y1 - r.y0)) ** 2 < 1 : x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
  return F.map((f, i) => {
    const N = { head: [0, 0], body: [0, 0] };
    for (const r of f.rects) {
      const far = r.far ?? f.far, near = F.flatMap((g, j) => (j === i ? [] : g.rects.filter((q) => (q.far ?? g.far) < far - 0.05 && q.x1 > r.x0 && q.x0 < r.x1 && q.y1 > r.y0 && q.y0 < r.y1))), T = N[r.head ? 'head' : 'body'], area = (r.x1 - r.x0) * (r.y1 - r.y0) / 16;
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        const x = r.x0 + ((a + 0.5) / 4) * (r.x1 - r.x0), y = r.y0 + ((b + 0.5) / 4) * (r.y1 - r.y0); if (Math.abs(x) > 1 || Math.abs(y) > 1 || (r.head && !inside(r, x, y))) continue;
        T[1] += area; if (near.some((q) => inside(q, x, y))) T[0] += area;
      }
    }
    return { head: N.head[1] ? N.head[0] / N.head[1] : 0, body: N.body[1] ? N.body[0] / N.body[1] : 0 };
  });
}
/** Örtülen bir figürün çekime verdiği zarar (0: olağan kat kat durma … 1,5: yüzü ve gövdesi görünmüyor). Omuzların bir parçası örtülebilir; yüz örtülmez. */
export const crowdCost = ({ head, body }) => clamp((head - 0.05) / 0.4) + 0.5 * clamp((body - 0.25) / 0.45);

/** Oyuncunun tek başına, seyirciye oynadığı eylemler: sırtı dönük yapılırsa görünmezler (film.js → planOpen, denetim → facing-away). */
export const SOLO = new Set(['eat', 'laugh', 'clap', 'think', 'shrug', 'cheer', 'facepalm', 'yawn', 'stretch', 'wave', 'bow', 'nod', 'shake', 'shiver', 'surprise', 'emote', 'sad', 'jump', 'hop']);
