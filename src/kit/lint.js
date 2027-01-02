// `vithree lint` ve `vithree still` uyarısının tarayıcı yanı: çizilmiş bir karenin ölçümleri.
// İki bölüm: (1) yalnız piksel dizisi alan saf ölçümler (node'da da çalışır), (2) sahneyi inceleyen sonda (createProbe).
// Sonda filmin çizimini değiştirmez: ölçüm geçişleri kendi hedefine çizilir, dokunulan her alan geri konur.
import { flickerOf, MOTION } from './motionlint.js';
import { SOLO } from './staging.js';
import * as THREE from 'three';
import { brokenPixels } from '../core/finite.js';
import { readNow } from '../core/readback.js';

// ───────────────────────── Saf ölçümler ─────────────────────────
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const lumLin = (px, i) => 0.2126 * LIN[px[i]] + 0.7152 * LIN[px[i + 1]] + 0.0722 * LIN[px[i + 2]];
const WHITE = 242, PALE = 225, BLACK = 6; // ton eşleme 255'e ulaşmadan yatışır: yanmış yer çoğu zaman 242–253 arasında kalır

/** Parlaklık dağılımı. px: RGBA baytları. Döner: { mean, white, black, contrast, high } — hepsi 0–1 (contrast: %2 ile %98 arasındaki açıklık; high: en parlak %5'in başladığı değer). */
export function exposureStats(px) {
  const hist = new Uint32Array(256), n = px.length / 4;
  let white = 0, black = 0, sum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2], y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (y >= WHITE && r >= PALE && g >= PALE && b >= PALE) white++;
    if (r <= BLACK && g <= BLACK && b <= BLACK) black++;
    sum += y; hist[Math.round(y)]++;
  }
  const at = (q) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= q * n) return v; } return 255; };
  return { mean: sum / n / 255, white: white / n, black: black / n, contrast: (at(0.98) - at(0.02)) / 255, high: at(0.95) / 255 };
}

/**
 * Beyaza yanmış yerlerde ayrıntı kaybolmuş mu? a: kare, b: aynı kare dörtte bir pozlamayla. Döner: karenin, ayrıntısı kaybolmuş payı (0–1).
 * Düz beyaz bir duvar ya da kâğıt pozlama kısılınca tek düze gri olur (kayıp yok); yanmış bir gökyüzü ya da yüzey ya hâlâ beyazdır
 * ya da altından doku çıkar. skip: aynı boyda maske (RGBA, kırmızı kanal): aygıt ekranlarının pikselleri sayılmaz, çünkü ekran kendi
 * ışığını verir ve pozlamadan etkilenmez; açık renkli bir arayüz yanık değildir. Pay yine karenin tamamına bölünür.
 */
export function lostDetail(a, b, w, h, tile = Math.max(4, Math.round(h / 34)), skip = null) {
  let lost = 0;
  for (let y = 0; y + tile <= h; y += tile) for (let x = 0; x + tile <= w; x += tile) {
    let clipped = 0, lo = 255, hi = 0, sum = 0;
    for (let j = 0; j < tile; j++) for (let i = 0; i < tile; i++) {
      const k = ((y + j) * w + x + i) * 4;
      if (skip && skip[k] > 127) continue;
      if (a[k] < PALE || a[k + 1] < PALE || a[k + 2] < PALE || 0.2126 * a[k] + 0.7152 * a[k + 1] + 0.0722 * a[k + 2] < WHITE) continue;
      const v = 0.2126 * b[k] + 0.7152 * b[k + 1] + 0.0722 * b[k + 2];
      clipped++; sum += v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    if (clipped > tile * tile * 0.5 && (hi - lo > 5 || sum / clipped > 190)) lost += clipped;
  }
  return lost / (w * h);
}

/** Karenin küçük özeti (cols × rows hücrenin RGB ortalaması): ölü anları bulmak için. */
/** Karenin piksel özeti (FNV-1a, dört baytta bir sözcük): iki çizimin aynı olup olmadığı. */
export function pixelHash(px) {
  const u = new Uint32Array(px.buffer, px.byteOffset, px.byteLength >> 2); let h = 2166136261;
  for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
  return h >>> 0;
}
export function signature(px, w, h, cols = 48, rows = 27) {
  const out = new Float32Array(cols * rows * 3), cnt = new Uint32Array(cols * rows);
  for (let y = 0; y < h; y++) { const cy = Math.floor((y * rows) / h) * cols; for (let x = 0; x < w; x++) { const c = cy + Math.floor((x * cols) / w), k = (y * w + x) * 4; out[c * 3] += px[k]; out[c * 3 + 1] += px[k + 1]; out[c * 3 + 2] += px[k + 2]; cnt[c]++; } }
  for (let c = 0; c < cnt.length; c++) for (let i = 0; i < 3; i++) out[c * 3 + i] = Math.round((out[c * 3 + i] / Math.max(1, cnt[c])) * 100) / 100;
  return Array.from(out);
}
/** İki özet arasındaki fark: { mean, max } (0–255). */
export function signatureDiff(a, b) {
  let sum = 0, max = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > max) max = d; }
  return { mean: sum / a.length, max };
}

/**
 * Yazının arkasındaki zeminle karşıtlığı (WCAG oranı, 1–21). px: kare, mask: aynı boyda yalnız harflerin maskesi (RGBA, kırmızı kanal).
 * Harflerin rengi, harflerin hemen çevresindeki halkayla karşılaştırılır (kontur ve gölge halkaya girer: yazıyı onlar okutuyorsa oran yüksektir).
 * Yazı, boyu eninde parçalara bölünür: yazının yarısı kaybolmuşsa ortalama bunu gizlemesin.
 * tint: harf ile zeminin en ayrı renk kanalındaki fark (0–1); turuncu üstünde beyaz, parlaklığı yakın olsa da renginden okunur.
 * Döner: null (harf yok) ya da { ratio: ortanca parça, tint, weak: oranı 1,5'in altındaki parçaların payı, box: [x0, y0, x1, y1] 0–1, sol alttan }.
 */
export function textContrast(px, mask, w, h, ring = Math.max(2, Math.round(h / 180))) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[(y * w + x) * 4] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const size = Math.max(6, y1 - y0 + 1), n = Math.max(1, Math.round((x1 - x0 + 1) / size)), cells = [];
  const near = (x, y) => { for (let r = 1; r <= ring; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && mask[(Y * w + X) * 4] > 200) return true; } return false; };
  for (let c = 0; c < n; c++) {
    const a = Math.floor(x0 + (c * (x1 - x0 + 1)) / n), b = Math.floor(x0 + ((c + 1) * (x1 - x0 + 1)) / n);
    let gs = 0, gn = 0, bs = 0, bn = 0; const ink = [0, 0, 0], paper = [0, 0, 0];
    for (let y = Math.max(0, y0 - ring); y <= Math.min(h - 1, y1 + ring); y++) for (let x = a; x < b; x++) {
      const k = (y * w + x) * 4, m = mask[k];
      if (m > 200) { gs += lumLin(px, k); gn++; for (let q = 0; q < 3; q++) ink[q] += px[k + q]; } else if (m < 12 && near(x, y)) { bs += lumLin(px, k); bn++; for (let q = 0; q < 3; q++) paper[q] += px[k + q]; }
    }
    if (gn < 4 || bn < 4) continue;
    const g = gs / gn, r = bs / bn;
    cells.push([(Math.max(g, r) + 0.05) / (Math.min(g, r) + 0.05), Math.max(...ink.map((v, q) => Math.abs(v / gn - paper[q] / bn))) / 255]);
  }
  const box = [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
  if (!cells.length) return { ratio: null, weak: 0, box };
  const tints = cells.map((c) => c[1]).sort((p, q) => p - q), tint = tints[tints.length >> 1];
  cells.sort((p, q) => p[0] - q[0]);
  return { ratio: cells[cells.length >> 1][0], tint, weak: cells.filter(([r, d]) => r < (d > 0.4 ? 1.3 : 1.5)).length / cells.length, box };
}

/**
 * Bir işaretin (logo) arkasındaki zeminden ayrılıp ayrılmadığı. Logonun kendi levhası zeminle aynı renkte olabilir, içindeki işaret okunur:
 * bu yüzden ortalama değil, zeminden ayrılan piksellerin payı ölçülür. Döner: null ya da { ratio: en ayrı %8'in başladığı karşıtlık, tint, box }.
 */
export function markContrast(px, mask, w, h, ring = Math.max(2, Math.round(h / 120))) {
  let x0 = w, x1 = -1, y0 = h, y1 = -1; const paper = [0, 0, 0]; let n = 0, lum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[(y * w + x) * 4] > 127) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  for (let y = Math.max(0, y0 - ring); y <= Math.min(h - 1, y1 + ring); y++) for (let x = Math.max(0, x0 - ring); x <= Math.min(w - 1, x1 + ring); x++) {
    if (y >= y0 && y <= y1 && x >= x0 && x <= x1) continue;
    const k = (y * w + x) * 4; lum += lumLin(px, k); n++; for (let q = 0; q < 3; q++) paper[q] += px[k + q];
  }
  if (!n) return null;
  const back = lum / n, R = [], D = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = (y * w + x) * 4; if (mask[k] <= 200) continue; const g = lumLin(px, k); R.push((Math.max(g, back) + 0.05) / (Math.min(g, back) + 0.05)); D.push(Math.max(...paper.map((v, q) => Math.abs(px[k + q] - v / n))) / 255); }
  if (R.length < 12) return null;
  const top = (l) => l.sort((p, q) => q - p)[Math.floor(l.length * 0.08)];
  return { ratio: top(R), tint: top(D), box: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] };
}

// ───────────────────────── Sonda: sahneye bakan ölçümler ─────────────────────────
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
const _ray = new THREE.Raycaster(), _hits = [];
const _pb = new THREE.Vector3(), _pd = new THREE.Vector3();
/** Ekrandaki dikdörtgen [x0, y0, x1, y1] ve kameraya uzaklık (bakış yönünde); arkada kalan null. */
export function plateOf(cam, dir, x, z, r, y0, y1, aspect) {
  const T = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), far = (x - cam.position.x) * dir.x + ((y0 + y1) / 2 - cam.position.y) * dir.y + (z - cam.position.z) * dir.z; if (far < 0.3) return null;
  const a = _pb.set(x, y0, z).project(cam), ax = a.x, ay = a.y, b = _pb.set(x, y1, z).project(cam), w = r / (far * T * aspect), m = (ax + b.x) / 2;
  return { x0: m - w, x1: m + w, y0: Math.min(ay, b.y), y1: Math.max(ay, b.y), far };
}
/** Asılı lambaların bir başın dikdörtgenini (plate) örten payı (0–1). back: yanan lambanın başın ardında, tepesine değecek kadar yakın durması da sayılır. Denetim de buna bakar (lint.js). */
export function lampOver(cam, f, lamps, aspect, back = 0) {
  cam.getWorldDirection(_pd); let m = 0; const w = f.x1 - f.x0, h = f.y1 - f.y0, part = (l, x0, x1, y0, y1) => (Math.max(0, Math.min(x1, l.x1) - Math.max(x0, l.x0)) * Math.max(0, Math.min(y1, l.y1) - Math.max(y0, l.y0))) / (w * h);
  for (const [x, y, z, r, k, on] of lamps) { const l = plateOf(cam, _pd, x, z, r, y, y + k, aspect); if (!l) continue; if (l.far < f.far - 0.2) m = Math.max(m, part(l, f.x0, f.x1, f.y0, f.y1)); else if (back && on) m = Math.max(m, part(l, f.x0, f.x1, f.y0 + h * 0.3, f.y1 + h * 0.25) * back); }
  return m;
}
/**
 * Kamerayla (eye) bir nokta (yüz) arasındaki ilk katı: kendi gövdesi (own) sayılmaz. Döner: ağ ya da null. meshes: sınanacak ağlar.
 * back: noktadan kameraya da bakılır — yalnız o yönden görülen kapalı bir katı varsa kamera onun içinde ya da arkasındadır.
 * any: hangisi olduğu değil, yalnız engel olup olmadığı sorulur: bulunan ilk katıda durulur (çekim yerleştirme binlerce kez sorar).
 * Sayılmayacak ağlar ışın atılmadan elenir: ışın yüze gider, üçgeni en çok olan ağ da yüzün kendisidir.
 * Çekim yerleştirme (film.js → composeShot) ve denetim (blocker) aynı işlevi kullanır.
 */
export function faceHit(eye, point, meshes, own, back = false, any = false) {
  const mine = (o) => { for (let p = o; p; p = p.parent) if (p === own) return true; return false; }, d = eye.distanceTo(point), list = meshes.filter((o) => !mine(o));
  const first = (from, to, flat) => {
    _ray.set(from, _w2.copy(to).sub(from).normalize()); _ray.near = 0.02; _ray.far = d; const L = flat ? list : list.filter((o) => o.geometry.type !== 'PlaneGeometry'); _hits.length = 0;
    if (!any) return _ray.intersectObjects(L, false, _hits)[0]?.object ?? null;
    for (const o of L) if (o.isInstancedMesh && o.raycast === THREE.InstancedMesh.prototype.raycast ? crowdHit(o) : _ray.intersectObject(o, false, _hits).length) return o;
    return null;
  };
  return first(eye, point, true) ?? (back ? first(point, eye, false) : null);
}
/* Çok örnekli ağ (ağaç, çiçek, taş) ışının yolunda mı? three her ışında her örneğin matrisini yeniden kurar. Burada örneklerin dünyadaki küreleri bir kez hesaplanıp saklanır
   (ağ ya da örnekler yer değiştirince yenilenir); ışının değmediği örnek atlanır, kalanı three'nin kendi üçgen sınamasından geçer: sonuç aynıdır. */
const _crowds = new WeakMap(), _one = new THREE.Mesh(), _ball = new THREE.Sphere();
function crowdHit(o) {
  if (!o.layers.test(_ray.layers)) return false;
  if (o.boundingSphere === null) o.computeBoundingSphere();
  if (!_ray.ray.intersectsSphere(_ball.copy(o.boundingSphere).applyMatrix4(o.matrixWorld))) return false;
  const e = o.matrixWorld.elements, g = o.geometry; let c = _crowds.get(o);
  if (!c || c.g !== g || c.n !== o.count || c.v !== o.instanceMatrix.version || c.e.some((x, i) => x !== e[i])) {
    if (g.boundingSphere === null) g.computeBoundingSphere();
    c = { g, n: o.count, v: o.instanceMatrix.version, e: e.slice(), s: new Float64Array(o.count * 4) }; _crowds.set(o, c);
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _one.matrix); _ball.copy(g.boundingSphere).applyMatrix4(_one.matrixWorld.multiplyMatrices(o.matrixWorld, _one.matrix)); c.s.set([_ball.center.x, _ball.center.y, _ball.center.z, _ball.radius * 1.001 + 1e-6], i * 4); }
  }
  const { origin: a, direction: d } = _ray.ray, S = c.s; _one.geometry = g; _one.material = o.material;
  for (let i = 0; i < S.length; i += 4) {
    const x = S[i] - a.x, y = S[i + 1] - a.y, z = S[i + 2] - a.z, r = S[i + 3], k = x * d.x + y * d.y + z * d.z;
    if (k < -r || k - r > _ray.far || x * x + y * y + z * z - k * k > r * r) continue;
    o.getMatrixAt(i / 4, _one.matrix); _one.matrixWorld.multiplyMatrices(o.matrixWorld, _one.matrix); _hits.length = 0; _one.raycast(_ray, _hits);
    if (_hits.length) return true;
  }
  return false;
}
const _w2 = new THREE.Vector3();
const visibleNow = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** inst: mount() sonucu. Döner: { frame(f) → ölçümler, exposure(f) → yalnız pozlama, timeline(), dispose() }. */
export function createProbe(inst) {
  const { renderer: R, comp, width: W, height: H } = inst, draw = R.render;
  let calls = null, deep = 0;
  // Parlak zeminin ve suyun yansıması aynı sahneyi kendi kamerasıyla çizer: çekim sayılmaz (sayılınca her kare "geçiş" sanılır, kimse ölçülmezdi).
  R.render = function (scene, camera) { if (calls && scene.isScene && !deep && !scene.userData.mirror) calls.push({ scene, camera }); deep++; try { return draw.call(R, scene, camera); } finally { deep--; } };
  const target = () => new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, samples: 0 });
  let rt = null;
  const px = new Uint8Array(W * H * 4), px2 = new Uint8Array(W * H * 4), buf = new Uint8Array(W * H * 4);
  const flats = new Map(); // kodlu düz renkler: `${kod}|${yüz}` → malzeme
  const masks = new WeakMap();

  /** Sahneyi kendi hedefimize çizer ve okur; çizicinin durumu geri konur. */
  function pass(scene, camera, out) {
    rt ??= target();
    const prev = R.getRenderTarget(), auto = R.autoClear, bg = scene.background, clear = R.getClearColor(new THREE.Color()), alpha = R.getClearAlpha();
    if (out.solo) scene.background = null;
    R.setRenderTarget(rt); R.autoClear = true; R.setClearColor(0x000000, 0); R.clear();
    draw.call(R, scene, camera);
    R.setRenderTarget(rt); readNow(R.getContext(), W, H, out.buf);
    scene.background = bg; R.setClearColor(clear, alpha); R.autoClear = auto; R.setRenderTarget(prev);
  }
  async function shoot(f) {
    await inst.prepareFrame(f);
    calls = [];
    inst.renderFrame(f);
    const seen = calls; calls = null;
    return seen;
  }

  /** Karenin pozlaması; belirgin beyaz varsa kare dörtte bir pozlamayla yeniden çizilip ayrıntı kaybı ölçülür. */
  async function exposure(f, drawn = null) {
    const seen = drawn ?? await shoot(f);
    inst.readPixels(px);
    const s = exposureStats(px);
    s.lost = 0;
    if (s.white > 0.12) {
      const st = R.vithreeStage, host = st ?? R, key = st ? 'gain' : 'toneMappingExposure', desc = Object.getOwnPropertyDescriptor(host, key);
      const shot = (k, out) => {
        Object.defineProperty(host, key, { configurable: true, get: () => (desc.get ? desc.get.call(host) : desc.value) * k, set: (v) => { if (desc.set) desc.set.call(host, v); else desc.value = v; } });
        const was = st?.metering; if (st) st.metering = true;
        inst.renderFrame(f); inst.readPixels(out);
        if (st) st.metering = was;
        Object.defineProperty(host, key, desc);
      };
      shot(1, buf); shot(0.25, px2);
      const own = buf.slice(), lit = screens(seen); // maske geçişi buf'a yazar
      s.lost = lostDetail(own, px2, W, H, undefined, lit);
      inst.renderFrame(f); // sahne ve tuval yeniden bu karenin asıl hâlinde
    }
    return s;
  }

  /** Karedeki aygıt ekranlarının maskesi (devices.js ve products.js ekran levhalarını userData.lint = { kind: 'screen' } ile tanıtır); ekran yoksa null. */
  function screens(seen) {
    const done = new Set(), out = [];
    for (const { scene, camera } of seen) {
      if (!camera.isPerspectiveCamera || done.has(scene) || Math.abs(camera.aspect - W / H) > 0.05) continue;
      done.add(scene);
      const list = [];
      scene.traverseVisible((o) => { if (o.isMesh && o.userData.lint?.kind === 'screen') list.push([o, o.material, o.layers.mask]); });
      if (list.length) out.push({ scene, camera, list });
    }
    if (!out.length) return null;
    const mask = new Uint8Array(W * H * 4);
    for (const { scene, camera, list } of out) {
      const was = camera.layers.mask;
      for (const [o] of list) { o.material = flat(255, 255, 255, THREE.DoubleSide); o.layers.enable(LAYER); }
      camera.layers.set(LAYER);
      try { pass(scene, camera, { buf, solo: true }); } finally { camera.layers.mask = was; for (const [o, m, l] of list) { o.material = m; o.layers.mask = l; } }
      for (let i = 0; i < mask.length; i += 4) if (buf[i] > 127) mask[i] = 255;
    }
    return mask;
  }

  // ── Yazılar ──
  /** Çizilen sahnelerdeki okunacak yazılar: üst katman ve kameraya sabit (derinlik sınaması kapalı) yazılar. */
  function texts(seen, parts = null, shades = null) {
    const found = [];
    for (const { scene, camera } of seen) {
      const visit = (o) => {
        if (!o.visible) return;
        // Üst katmanın yazı olmayan parçaları (düğme, gösterge, logo) kendilerini userData.lint = { kind } ile tanıtır (bkz. promo.js).
        const tag = o.userData.lint?.kind;
        if (tag === 'shade') { // yazının altındaki perde: bütünüyle örttüğü yerde ürün görünmez
          const box = shades && camera.isOrthographicCamera && o.material.opacity > 0.97 && boxOf(o, camera), [a, b, c, d] = o.userData.lint.solid ?? [0, 0, 1, 1];
          if (box) { const w = box[2] - box[0], h = box[3] - box[1]; shades.push([box[0] + a * w, box[1] + b * h, box[0] + c * w, box[1] + d * h]); }
          return;
        }
        if (parts && tag && !['screen', 'label', 'marks', 'big'].includes(tag) && camera.isOrthographicCamera) { const box = boxOf(o, camera), I = o.userData.lint.inner; if (box && I) { const w = box[2] - box[0], h = box[3] - box[1]; box.splice(0, 4, box[0] + I * w, box[1] + I * h, box[2] - I * w, box[3] - I * h); } /* logonun tuval payı sayılmaz */ if (box) parts.set(o, { kind: tag, text: o.userData.text ?? null, box, ...(tag === 'logo' && o.isMesh && o.material.opacity > 0.95 && { mark: measureMark(o, camera) }) }); }
        if (o.isSubtitles) {
          if (o.current && o.material.opacity > 0.95) found.push({ kind: 'subtitle', text: o.current.text, camera, meshes: [o], map: () => o.glyphs(o.current), key: o.current });
          const U = o.upper;
          if (U?.mesh.visible && U.current && U.mesh.material.opacity > 0.95) found.push({ kind: 'subtitle', text: U.current.text, camera, meshes: [U.mesh], map: () => o.glyphs(U.current), key: U.current });
          return;
        }
        if (typeof o.userData.text === 'string' && o.userData.text.trim()) {
          const meshes = o.isMesh ? [o] : o.children.filter((m) => typeof m.userData.text === 'string');
          const settled = meshes.length && meshes.every((m) => m.visible && m.material.opacity > 0.95);
          if (settled && (camera.isOrthographicCamera || !meshes[0].material.depthTest)) found.push({ kind: 'text', text: o.userData.text, camera, meshes, root: o, on: o.userData.lint?.kind ?? null });
          return;
        }
        for (const c of o.children) visit(c);
      };
      visit(scene);
    }
    // Aynı yazı iki kez çizilmişse (altına kaydırılmış gölge kopyası) üstteki sayılır.
    const top = new Map();
    for (const t of found) top.set(`${t.kind}|${t.text}`, t);
    return [...top.values()];
  }
  /** Logonun zemininden ayrılması: dokusunun dolu yeri beyaz bir siluet olarak basılır, karedeki pikselleri çevresiyle karşılaştırılır. */
  function measureMark(o, camera) {
    const img = o.material.map?.image;
    if (!img?.width) return null;
    if (!marks.has(o)) {
      const c = document.createElement('canvas'), k = Math.min(1, 512 / Math.max(img.width, img.height)); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      marks.set(o, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    }
    const S = new THREE.Scene(), m = new THREE.Mesh(o.geometry, marks.get(o));
    m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.matrixWorld.copy(o.matrixWorld); m.frustumCulled = false; S.matrixWorldAutoUpdate = false; S.add(m);
    pass(S, camera, { buf });
    return markContrast(px, buf, W, H);
  }
  const marks = new WeakMap();
  /** Bir üst katman parçasının ekrandaki kutusu [x0, y0, x1, y1] (0–1, sol alttan); görünmüyorsa null. */
  function boxOf(root, camera) {
    const b = [9, 9, -9, -9];
    root.updateWorldMatrix(true, true);
    root.traverseVisible((o) => {
      if (!o.isMesh || o.material.opacity < 0.25) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const { min, max } = o.geometry.boundingBox;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) { _v.set(x, y, 0).applyMatrix4(o.matrixWorld).project(camera); const X = (_v.x + 1) / 2, Y = (_v.y + 1) / 2; b[0] = Math.min(b[0], X); b[1] = Math.min(b[1], Y); b[2] = Math.max(b[2], X); b[3] = Math.max(b[3], Y); }
    });
    return b[2] > b[0] ? b : null;
  }
  /** Konuşmacı etiketinin (MANGO:) karşıtlığı: etiketin rengi oyuncunundur, levhada okunmayabilir. Etiket yoksa null. */
  const tags = new WeakMap();
  function measureTag(t) {
    const o = t.meshes[0].isSubtitles ? t.meshes[0] : t.meshes[0].parent, line = t.key;
    if (!line?.speaker || !o?.isSubtitles || (o.styled && o.styled.speaker === false)) return null;
    if (!tags.has(line)) { // yalnız etiket: levha ve replik saydam çizilir
      const canvas = document.createElement('canvas'), S = o.styled, st = o.style, none = 'rgba(0, 0, 0, 0)';
      canvas.hi = o.canvas.hi; canvas.width = o.canvas.width; canvas.height = o.canvas.height;
      const look = { bg: none, text: none, label: '#ffffff' };
      if (S) { const keep = { ...S }; Object.assign(S, { style: look, color: none, box: false, stroke: null, shadow: null }); try { o.paint(line, canvas); } finally { Object.assign(S, keep); } }
      else { o.style = look; try { o.paint({ ...line, textColor: none }, canvas); } finally { o.style = st; } }
      tags.set(line, { canvas, key: {} });
    }
    const { canvas, key } = tags.get(line), r = measureText({ ...t, kind: 'tag', text: line.speaker, map: () => canvas, key });
    return r;
  }
  function maskOf(mesh, map, key = mesh) {
    if (masks.has(key)) return masks.get(key);
    let tex = mesh.material.map;
    const canvas = map ? map() : mesh.userData.glyphs?.();
    if (canvas) { tex = new THREE.CanvasTexture(canvas); }
    masks.set(key, tex);
    return tex;
  }
  function measureText(t) {
    const S = new THREE.Scene(), made = [];
    for (const m of t.meshes) {
      const mat = new THREE.MeshBasicMaterial({ map: maskOf(m, t.map, t.key), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const c = new THREE.Mesh(m.geometry, mat);
      c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; c.matrixWorld.copy(m.matrixWorld); c.frustumCulled = false;
      S.add(c); made.push(mat);
    }
    S.matrixWorldAutoUpdate = false;
    pass(S, t.camera, { buf });
    for (const m of made) m.dispose();
    const r = textContrast(px, buf, W, H);
    if (!r) return null;
    // Punto ve taban çizgisi (kadraj yüksekliğine oranla): çok küçük yazıyı, alt alta satırları ve tek sözcüklük son satırı bulmak için.
    const o = t.root, m = t.meshes[0], em = m.userData.em;
    let size = null, base = null;
    if (o && em && t.camera.isOrthographicCamera) { m.getWorldScale(_w); size = (em * _w.y * t.camera.zoom) / (t.camera.top - t.camera.bottom); o.getWorldPosition(_v).project(t.camera); base = (_v.y + 1) / 2; }
    return { kind: t.kind, text: t.text, ...(t.on && { on: t.on }), ...(size && { size, base }), ...r };
  }

  /**
   * Reklamın ürünleri ve aygıtları: kadrajın içindeki pay, ekrandaki alan, ön yüzünün kameraya açısı ve yazıların altında kalan pay.
   * texts: karede ölçülen yazılar (her birine `over`: kutusunun ürünün üstüne gelen payı yazılır). shades: örten perdelerin kutuları; altlarındaki ürün görünmez.
   * label: etiketin kenarının kameraya açısı (90°: silüet) ve kadrajda mı; shot: ekranda gösterilen görüntü, ekrandan enliyse kırpılan payı ve beklenen boyu.
   */
  const FACED = new Set(['phone', 'tablet', 'laptop', 'desktop', 'browser', 'watch']); // ekranı olan: arkası gösterilmez
  function products(scene, camera, texts, shades = []) {
    const list = [];
    scene.traverseVisible((o) => { if (o.userData.lint?.kind === 'product') list.push({ root: o, head: null, name: o.userData.lint.name }); });
    if (!list.length) return [];
    const undo = encode(list, true), out = [];
    try {
      const cam = camera.clone(); camera.updateWorldMatrix(true, false);
      camera.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale); cam.parent = null; cam.layers.set(LAYER);
      const count = (each) => { pass(scene, cam, { buf, solo: true }); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = code(buf, (y * W + x) * 4); if (c >= 0) each(c, x, y); } };
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))); cam.updateProjectionMatrix();
      const all = list.map(() => 0), inside = list.map(() => 0);
      count((c, x, y) => { all[c]++; if (Math.abs((x + 0.5) / W * 2 - 1) <= 0.5 && Math.abs((y + 0.5) / H * 2 - 1) <= 0.5) inside[c]++; });
      cam.fov = camera.fov; cam.updateProjectionMatrix();
      const under = texts.map(() => 0);
      count((c, x, y) => texts.forEach((t, i) => { const [a, b, d, e] = t.box, X = (x + 0.5) / W, Y = (y + 0.5) / H; if (shades.some((s) => X >= s[0] && X <= s[2] && Y >= s[1] && Y <= s[3])) return; if (X >= a && X < d && Y >= b && Y < e) under[i]++; }));
      texts.forEach((t, i) => { const [a, b, c, d] = t.box; t.over = Math.min(1, under[i] / Math.max(1, (c - a) * W * (d - b) * H)); });
      list.forEach((p, i) => {
        const P = { name: p.name, inFrame: all[i] ? inside[i] / all[i] : 0, area: (inside[i] * 4) / (W * H) };
        if (FACED.has(p.name)) { p.root.getWorldQuaternion(_q); _v.set(0, 0, 1).applyQuaternion(_q); p.root.getWorldPosition(_w); P.turned = THREE.MathUtils.radToDeg(_v.angleTo(_w2.copy(cam.position).sub(_w))); }
        p.root.traverseVisible((o) => {
          const L = o.userData.lint;
          if (L?.kind === 'screen' && L.shot && (!P.shot || L.shot.keep < P.shot.keep)) P.shot = { device: L.device, ...L.shot };
          if (L?.kind !== 'label' || !(L.half > 0)) return;
          const edge = (s) => { // etiketin bir ucu: yüzeyin orada baktığı yön ile kameranın arasındaki açı
            _v.set(0, 0, 1); if (!L.flat) _v.applyAxisAngle(o.up, s * L.half); const n = _v.clone().transformDirection(o.matrixWorld), q = (L.flat ? new THREE.Vector3(L.at[0] + s * L.half, L.at[1], L.at[2]) : new THREE.Vector3(L.at[0] + _v.x * L.at[2], L.at[1], _v.z * L.at[2])).applyMatrix4(o.matrixWorld);
            const angle = THREE.MathUtils.radToDeg(n.angleTo(_w2.copy(cam.position).sub(q))); q.project(cam);
            return { angle, x: q.x, y: q.y, out: Math.abs(q.x) > 1 || Math.abs(q.y) > 1 };
          }, ends = [edge(-1), edge(1)];
          P.label = { angle: Math.max(ends[0].angle, ends[1].angle), out: ends[0].out || ends[1].out, split: Math.abs(ends[0].y) <= 1 && Math.abs(ends[1].y) <= 1 && Math.min(ends[0].x, ends[1].x) < 1 && Math.max(ends[0].x, ends[1].x) > -1 && (ends[0].out || ends[1].out) }; // split: bir parçası kadrajda, bir parçası dışarıda
        });
        const PL = p.root.userData.lint.places;
        if (PL) { // ürünün adlandırılmış yerleri: kadrajda kalan payları (yerin çevresindeki kare, ekrana paralel)
          P.places = {}; p.root.updateWorldMatrix(true, false);
          for (const k in PL) {
            const c = _v.set(...PL[k].at).applyMatrix4(p.root.matrixWorld), r = PL[k].r * 0.7, d = _w2.copy(c).sub(cam.position).dot(_w.set(0, 0, -1).applyQuaternion(cam.quaternion)); c.project(cam);
            const ry = r / (d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))), rx = ry / camera.aspect, span = (m, q) => Math.max(0, Math.min(1, m + q) - Math.max(-1, m - q)) / (2 * q);
            P.places[k] = Math.round(span(c.x, rx) * span(c.y, ry) * 100) / 100;
          }
        }
        if (all[i]) out.push(P);
      });
    } finally { undo(); }
    return out;
  }

  // ── Oyuncular ──
  const flat = (r, g, b, side) => {
    const k = `${r}|${g}|${b}|${side}`;
    if (!flats.has(k)) flats.set(k, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.LinearSRGBColorSpace), side, fog: false, toneMapped: false }));
    return flats.get(k);
  };
  /** Kesme figür (alphaTest'li doku): kodu yalnız çizimin dolu yerine yazar; saydam köşesi kimseyi örtmez. */
  const holed = (r, one) => {
    const k = `cut|${r}`;
    if (!flats.has(k)) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r / 255, 0, 1, THREE.LinearSRGBColorSpace), side: THREE.DoubleSide, fog: false, toneMapped: false, alphaTest: 0.5, map: one.map }); m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'if ( texture2D( map, vMapUv ).a < 0.5 ) discard;'); }; m.customProgramCacheKey = () => 'vithree-lint-cut'; flats.set(k, m); }
    const m = flats.get(k); m.map = one.map; return m;
  };
  const LAYER = 30;
  /** Oyuncuları düz renk kodlarına boyar: kırmızı = sıra, yeşil = baş mı, mavi = 255. Döner: geri alma işlevi. */
  function encode(list, shop = false) { // shop: reklam ürünü; gölge ve ışıma levhaları (derinliğe yazmayan saydamlar) üründen sayılmaz
    const undo = [];
    list.forEach(({ root, head }, i) => {
      root.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        let inHead = false;
        for (let p = o; p && p !== root.parent; p = p.parent) if (p === head) { inHead = true; break; }
        const was = o.material, layers = o.layers.mask, one = Array.isArray(was) ? was[0] : was;
        if (one.transparent && (one.opacity < 0.5 || (shop && (one.depthWrite === false || one.blending === THREE.AdditiveBlending)))) return;
        o.material = one.alphaTest > 0 && one.map ? holed((i + 1) * 12, one) : flat((i + 1) * 12, inHead ? (o.userData.skin ? 255 : 252) : 0, 255, one.side);
        o.layers.enable(LAYER);
        undo.push(() => { o.material = was; o.layers.mask = layers; });
      });
    });
    return () => undo.forEach((u) => u());
  }
  const code = (b, k) => (b[k + 2] > 250 && b[k + 3] > 250 && b[k] % 12 === 0 && b[k] ? b[k] / 12 - 1 : -1);

  /** Kadrajdaki oyuncular: görünen, örtülen ve taşan paylar. subjects: ölçülecek adlar. */
  function actors(scene, camera, subjects) {
    const list = [];
    scene.traverse((o) => { if (o.userData.actor && visibleNow(o)) list.push({ name: o.userData.actor, root: o, head: o.userData.head ?? null, bone: !!o.userData.head?.isBone }); });
    const wanted = list.filter((a) => subjects.includes(a.name));
    if (!wanted.length || list.length > 20) return { facts: {}, faces: [] };
    const undo = encode(list), facts = {}, faces = [];
    try {
      // Sis perdesi, ışık huzmesi, toz: derinliğe yazmayan saydam yüzeyler yüzü örtmez ama kod rengini bozar; bu geçişte çizilmezler.
      const veils = [];
      scene.traverseVisible((o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && m.transparent && (m.depthWrite === false || m.blending === THREE.AdditiveBlending)) { veils.push([o, o.layers.mask]); o.layers.mask = 0; } });
      pass(scene, camera, { buf: px2 });               // sahnenin tamamı: oyuncunun gerçekten görünen pikselleri
      for (const [o, m] of veils) o.layers.mask = m;
      const wideCam = camera.clone();                    // iki kat geniş açı: kadrajın dışında kalan parça da sayılır
      wideCam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
      wideCam.layers.set(LAYER); wideCam.updateProjectionMatrix();
      camera.updateWorldMatrix(true, false);
      camera.matrixWorld.decompose(wideCam.position, wideCam.quaternion, wideCam.scale); wideCam.parent = null;
      const eye = wideCam.position.clone();
      for (const a of wanted) {
        const id = list.indexOf(a), saved = new Map();
        for (const b of list) if (b !== a) b.root.traverse((o) => { if (o.isMesh) { saved.set(o, o.layers.mask); o.layers.disable(LAYER); } });
        pass(scene, wideCam, { buf, solo: true });
        for (const [o, m] of saved) o.layers.mask = m;
        // Kemikli modelde baş ayrı bir ağ değildir: baş, kemiğin çevresindeki kutudur.
        let boneBox = null;
        if (a.bone) {
          a.head.getWorldPosition(_v); const r = new THREE.Box3().setFromObject(a.root).getSize(_w).y * 0.14, d = _v.distanceTo(eye);
          _v.project(camera); const ry = r / (d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))), rx = ry / camera.aspect;
          boneBox = [_v.x - rx, _v.y - ry, _v.x + rx, _v.y + ry];
        }
        const tally = (b, k2) => { // k2: kameranın açı katsayısı (geniş geçişte 2)
          const T = { all: 0, inside: 0, head: 0, headIn: 0, bx0: 9, by0: 9, bx1: -9, by1: -9, x0: 9, y0: 9, x1: -9, y1: -9 };
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const k = (y * W + x) * 4;
            if (code(b, k) !== id) continue;
            const nx = ((x + 0.5) / W * 2 - 1) * k2, ny = ((y + 0.5) / H * 2 - 1) * k2, inside = Math.abs(nx) <= 1 && Math.abs(ny) <= 1;
            const head = a.bone ? nx >= boneBox[0] && nx <= boneBox[2] && ny >= boneBox[1] && ny <= boneBox[3] : b[k + 1] > 250;
            T.all++; if (inside) { T.inside++; T.bx0 = Math.min(T.bx0, nx); T.bx1 = Math.max(T.bx1, nx); T.by0 = Math.min(T.by0, ny); T.by1 = Math.max(T.by1, ny); }
            if (head) { T.head++; if (inside) T.headIn++; T.x0 = Math.min(T.x0, nx); T.x1 = Math.max(T.x1, nx); T.y0 = Math.min(T.y0, ny); T.y1 = Math.max(T.y1, ny); }
          }
          return T;
        };
        const solo = tally(buf, 2), seen = tally(px2, 1), area = 4; // geniş geçişte bir piksel, dört kat alan demektir
        let own = 0, white = 0; for (let k = 0; k < px2.length; k += 4) if (code(px2, k) === id) { own++; if (px[k] > 240 && px[k + 1] > 240 && px[k + 2] > 240) white++; }
        const F = { inFrame: solo.all ? solo.inside / solo.all : 0, seen: solo.inside ? Math.min(1, seen.all / (solo.inside * area)) : 0, size: solo.inside * area / (W * H) };
        if (solo.inside > 12 && F.seen < 0.5) { // gövdenin çoğu örtülü: kutusundaki en çok piksel kimin
          const hit = new Map(), at = (v, n) => Math.max(0, Math.min(n, Math.round(((v + 1) / 2) * n)));
          for (let y = at(solo.by0, H); y < at(solo.by1, H); y++) for (let x = at(solo.bx0, W); x < at(solo.bx1, W); x++) { const c = code(px2, (y * W + x) * 4); if (c >= 0 && c !== id) hit.set(c, (hit.get(c) ?? 0) + 1); }
          const most = [...hit].sort((p, q) => q[1] - p[1])[0]; F.front = most && most[1] > (solo.inside * area - seen.all) * 0.5 ? list[most[0]].name : null;
        }
        if (solo.head > 6) {
          F.headIn = solo.headIn / solo.head; F.headSeen = solo.headIn ? Math.min(1, seen.head / (solo.headIn * area)) : 0; F.headSize = (solo.y1 - solo.y0) / 2;
          const box = [(solo.x0 + 1) / 2, (solo.y0 + 1) / 2, (solo.x1 + 1) / 2, (solo.y1 + 1) / 2];
          F.headBox = box;
          if (scene.userData.hung?.length && camera.isPerspectiveCamera) { a.head.getWorldPosition(_w); camera.getWorldDirection(_v); const m = lampOver(camera, { x0: box[0] * 2 - 1, x1: box[2] * 2 - 1, y0: box[1] * 2 - 1, y1: box[3] * 2 - 1, far: _w.sub(eye).dot(_v) }, scene.userData.hung, camera.aspect, F.headSize > 0.2 ? 1 : 0); if (m > 0.02) F.lamp = m; } // yüzün önünde ya da başın hemen ardında asılı duran lamba
          if (F.headSeen > 0.3) faces.push({ name: a.name, box });
          // Yüz: başın baktığı yön ile kameranın yönü arasındaki yatay açı.
          if (!a.bone) {
            a.head.getWorldQuaternion(_q); _v.set(0, 0, 1).applyQuaternion(_q); a.head.getWorldPosition(_w);
            const fl = Math.hypot(_v.x, _v.z), dx = eye.x - _w.x, dz = eye.z - _w.z, dl = Math.hypot(dx, dz);
            if (fl > 0.3 && dl > 1e-3) F.turned = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, (_v.x * dx + _v.z * dz) / (fl * dl)))));
          }
          // Örten kim? Baş kutusunun içindeki öteki oyuncu pikselleri; yoksa dekor.
          if (F.headSeen < 0.7) {
            const hit = new Map();
            for (let y = Math.max(0, Math.floor(box[1] * H)); y < Math.min(H, box[3] * H); y++) for (let x = Math.max(0, Math.floor(box[0] * W)); x < Math.min(W, box[2] * W); x++) { const c = code(px2, (y * W + x) * 4); if (c >= 0 && c !== id) hit.set(c, (hit.get(c) ?? 0) + 1); }
            const most = [...hit].sort((p, q) => q[1] - p[1])[0], hidden = solo.headIn * area - seen.head;
            F.by = most && most[1] > hidden * 0.35 ? list[most[0]].name : null;
            if (!F.by) F.piece = blocker(scene, eye, a);
          }
        }
        if (own > W * H * 0.004) F.burnt = white / own; // yanmış pikselleri
        if (a.root.userData.person && seen.head > W * H * 0.004) { // yüzde alçak güneşin bıraktığı yanık şerit: doygun turuncu, kenarı keskin (sıcak odanın yumuşak ışığı değil)
          const on = (k) => px2[k + 1] > 253 && code(px2, k) === id, sat = (k) => (px[k] - px[k + 2]) / Math.max(1, px[k]), step = Math.max(2, Math.round(H / 180)); let n = 0, hot = 0;
          for (let y = 0; y < H; y++) for (let x = step; x < W - step; x++) { const k = (y * W + x) * 4; if (!on(k)) continue; n++; if (px[k] > 200 && sat(k) > 0.62 && [-step, step].some((d) => on(k + d * 4) && sat(k) - sat(k + d * 4) > 0.2)) hot++; }
          if (n > W * H * 0.002) F.neon = hot / n;
        }
        facts[a.name] = F;
      }
    } finally { undo(); }
    return { facts, faces };
  }
  /** Kamerayla baş arasındaki ilk dekor parçasının adı (yalnız iletide gösterilir; bulunamazsa null). */
  function blocker(scene, eye, a) {
    try {
      a.head.getWorldPosition(_w);
      const list = []; scene.traverseVisible((o) => { if (o.isMesh && (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) < 3e5) list.push(o); });
      for (let p = faceHit(eye, _w.clone(), list, a.root); p && p !== scene; p = p.parent) if (p.name || p.userData.name) return p.name || p.userData.name;
    } catch { /* ad bulunamadı: ileti "dekor" der */ }
    return null;
  }

  /** Kamera bir katının içinde mi? Kutusu kamerayı içeren ağlarda üç yöne ışın atılır: hepsinde tek sayıda kesişim → içeride. */
  function cameraInside(scene, camera) {
    camera.getWorldPosition(_v);
    const eye = _v.clone(), probe = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), box = new THREE.Box3(), size = new THREE.Vector3(), dirs = [[0.31, 0.93, 0.2], [-0.77, 0.12, 0.63], [0.52, -0.21, -0.83]].map((d) => new THREE.Vector3(...d).normalize());
    let found = null;
    scene.traverseVisible((o) => {
      if (found || !o.isMesh || o.isSkinnedMesh || !o.geometry?.attributes.position) return;
      const g = o.geometry, tris = (g.index?.count ?? g.attributes.position.count) / 3, mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (tris > 2e5 || tris < 4 || !mat || mat.side === THREE.BackSide || mat.transparent || mat.depthWrite === false) return; // gök kubbe, sis, cam
      if (o.isInstancedMesh && (o.count > 3000 || o.count * tris > 4e6)) return;
      if (!g.boundingBox) g.computeBoundingBox();
      if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); box.copy(o.boundingBox); } else box.copy(g.boundingBox);
      box.applyMatrix4(o.matrixWorld);
      if (!box.containsPoint(eye) || Math.max(...box.getSize(size).toArray()) > 60) return;
      const was = o.material; o.material = probe;
      try {
        if (dirs.every((d) => { const h = new THREE.Raycaster(eye, d).intersectObject(o, false); const pts = h.filter((x, i) => !i || x.distance - h[i - 1].distance > 1e-5); return pts.length % 2 === 1; })) found = o.name || (() => { for (let p = o; p; p = p.parent) if (p.userData.actor) return p.userData.actor; return 'an object'; })();
      } finally { o.material = was; }
    });
    probe.dispose();
    return found;
  }

  return {
    exposure,
    /** Bir karenin bütün ölçümleri. subjects: çekimin oyuncuları (senaryo). */
    async frame(f, { subjects = [] } = {}) {
      let seen = await shoot(f);
      const F = { frame: f, exposure: await exposure(f, seen) };
      F.broken = brokenPixels(R); // ton eşlemeden önceki görüntüde ve ortam küplerinde sayı olmayan pikseller
      F.sig = signature(px, W, H);
      F.hash = pixelHash(px);
      const worlds = [...new Map(seen.filter((c) => c.camera.isPerspectiveCamera).map((c) => [c.camera.uuid, c])).values()];
      const parts = new Map(), shades = [], found = texts(seen, parts, shades);
      F.texts = found.flatMap((t) => [measureText(t), t.kind === 'subtitle' ? measureTag(t) : null]).filter(Boolean);
      F.parts = [...parts.values()];
      if (comp.promo) F.ad = await (await import('./lint-ads.js')).probeAd({ comp, seen, width: W, height: H, frame: f, render: async () => { await shoot(f); inst.readPixels(buf); return buf; } });
      const shop = comp.promo && worlds.findLast((c) => { let hit = false; c.scene.traverseVisible((o) => { if (o.userData.lint?.kind === 'product') hit = true; }); return hit && Math.abs(c.camera.aspect - W / H) < 0.05; });
      F.marks = []; // aygıtın gösterilen yerleri (bkz. devicefilm.js → apply): kadrajda kalan nokta payı
      if (shop) shop.scene.traverseVisible((o) => { const L = o.userData.lint; if (L?.kind === 'marks') for (const m of L.marks) F.marks.push({ what: m.what, device: L.device, inside: m.points.filter((p) => { _v.copy(p).applyMatrix4(o.matrixWorld).project(shop.camera); return Math.abs(_v.x) <= 1 && Math.abs(_v.y) <= 1; }).length / m.points.length }); });
      F.products = shop ? products(shop.scene, shop.camera, F.texts, shades) : [];
      const staged = worlds.filter((c) => { let hit = false; c.scene.traverse((o) => { if (o.userData.actor) hit = true; }); return hit; });
      F.transition = staged.length > 1;
      F.actors = {}; F.faces = [];
      if (staged.length === 1 && subjects.length) { const r = actors(staged[0].scene, staged[0].camera, subjects); F.actors = r.facts; F.faces = r.faces; }
      const main = staged[0] ?? worlds.at(-1);
      F.inside = main && !F.transition ? cameraInside(main.scene, main.camera) : null;
      return F;
    },
    /**
     * Saflık: [önce, kare] çiftleri sırayla çizilir; ölçülen ikincisidir. Döner: [{ frame, hash, sig }]. Bir kare, kendinden önce hangisi çizilirse çizilsin aynı
     * pikselleri vermelidir (çok sekmeli render kareleri sekmelere dağıtır, `--changed` yalnız değişen kareleri çizer).
     */
    async pure(frames) {
      const out = [];
      for (const [before, f] of frames) { if (before != null) await shoot(before); await shoot(f); inst.readPixels(px); out.push({ frame: f, hash: pixelHash(px), sig: signature(px, W, H) }); }
      return out;
    },
    /** Titreme: [ilk, son] aralıklarında ardışık kareler çizilir. Döner: [{ frame, flash, shimmer }] — aralık başına en kötü iki değer (dense: her kare). */
    async flicker(ranges, dense = false) {
      const out = [];
      for (const [f0, f1] of ranges) {
        const L = [], best = { frame: f0, flash: 0, shimmer: 0, at: f0 };
        for (let f = f0; f <= f1; f++) {
          await inst.prepareFrame(f); inst.renderFrame(f); inst.readPixels(buf);
          const g = L.length > 2 ? L.shift() : new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = (0.2126 * buf[i * 4] + 0.7152 * buf[i * 4 + 1] + 0.0722 * buf[i * 4 + 2]) / 255; L.push(g);
          if (L.length < 3) continue;
          const r = flickerOf(L[0], L[1], L[2], W, H); if (r.flash > best.flash) { best.flash = r.flash; best.frame = f - 1; } if (r.shimmer > best.shimmer) { best.shimmer = r.shimmer; best.at = f - 1; }
          if (dense && r.flash > MOTION.flash) out.push({ frame: f - 1, flash: r.flash, shimmer: 0, at: f - 1 });
        }
        if (!dense || best.flash <= MOTION.flash) out.push(best);
      }
      return out;
    },
    /** Altyazı levhasının ölçüleri: her satır sığıyor mu, hiç görünmeyen ya da geç çıkan satır var mı? Kareden bağımsızdır. */
    async subtitles() {
      const out = [], subs = new Set();
      for (const { scene } of await shoot(0)) scene.traverse((o) => { if (o.isSubtitles) subs.add(o); });
      for (const s of subs) s.lines.forEach((l, i) => {
        const L = s.layout(l), p = s.plan?.[i];
        out.push({ text: l.text, from: l.from, to: l.to, fits: L.fits, width: Math.round(L.width), max: Math.round(L.max), shrink: L.shrink ?? 1, hidden: p?.row === -1, late: p && p.row >= 0 ? p.show - l.from : 0, styled: !!s.styled });
      });
      return out;
    },
    timeline: () => timelineOf(comp, inst),
    dispose() { R.render = draw; rt?.dispose(); for (const m of flats.values()) m.dispose(); },
  };
}

/** Kompozisyonun denetim için düz veri özeti: bölümler (adım / sahne), çekimler, replikler, kartlar, ses. */
export function timelineOf(comp, inst = {}) {
  const stale = (comp.screenplay?.voices?.changed ?? []).map((l) => ({ id: l.id, text: l.text, recorded: l.recorded }));
  const T = { id: comp.id, stale, fps: comp.fps, frames: comp.durationInFrames, width: comp.width, height: comp.height, kind: 'code', segments: [], shots: [], lines: [], cards: [], moves: [], acts: [], eats: [], props: [], clashes: [], audio: null };
  const sp = comp.screenplay;
  if (sp?.steps) {
    T.kind = 'screenplay';
    const many = sp.scenes.length > 1;
    T.segments = sp.steps.map((s) => ({ name: many ? `scene ${s.scene}, step ${s.index}` : `step ${s.index}`, t0: s.t, t1: s.t1, what: s.label }));
    T.props = Object.keys(sp.scenes[0].actors).filter((n) => sp.scenes[0].actors[n].isProp);
    for (const C of sp.scenes) {
      for (const s of C.shots) T.shots.push({ t0: s.t, t1: s.t1, type: s.frame?.type ?? 'wide', on: s.frame?.on ?? [], named: typeof s.spec === 'string' ? s.spec.includes(':') : !!s.spec?.on, ...(s.frame?.left?.length && { left: s.frame.left }), ...(s.frame?.front > 0 && { front: s.frame.front }) });
      for (const c of C.titles ?? []) if (c.band) (T.titles ??= []).push({ t0: c.t, t1: c.t + c.dur, text: c.text, band: c.band, ...(c.sign && { sign: c.sign }) });
      for (const c of C.cards) T.cards.push([c.t0 ?? c.t, c.t + c.dur + 0.4]);
      const step = (t) => C.steps.find((s) => t >= s.t - 1e-6 && t < s.t1 - 1e-6) ?? C.steps.at(-1);
      const add = (who, l, t) => { const s = step(t); T.lines.push({ who, text: l.text ?? '', start: l.start, end: l.end, stepEnd: s.t1, last: s === C.steps.at(-1), recorded: !!l.file, thing: !!C.actors[C.talks?.find((q) => q.line === l)?.to]?.isProp }); };
      for (const n of C.names) { const a = C.actors[n]; for (const l of a.lines) add(n, l, l.start - 0.05); for (const m of a.moves) T.moves.push({ who: n, t0: m.t0, t1: m.t1 }); for (const x of a.acts) if (SOLO.has(x.type) && x.type !== 'surprise' /* arkadaki bir şeye şaşırılır */ && x.t1 - x.t0 > 0.5) T.acts.push({ who: n, type: x.type === 'eat' && x.arg?.drink ? 'drink' : x.type, t0: x.t0, t1: x.t1 }); for (const x of a.acts) if (x.type === 'eat') T.eats.push({ who: n, t0: x.t0, t1: x.t1, what: x.what ?? null, miss: x.miss ?? null }); }
      for (const l of C.narration ?? []) add('narrator', l, l.start - 0.05);
    }
    T.clashes = sp.clashes?.() ?? [];
    // Replik metni altyazıda durur; ses nesnesi onu taşımayabilir.
    const subs = sp.scenes.flatMap((C) => C.subtitles);
    for (const l of T.lines) if (!l.text) l.text = subs.find((s) => Math.abs(s.t0 - l.start) < 0.2)?.text ?? '';
  } else if (comp.promo?.blocks) {
    T.kind = 'promo';
    T.segments = comp.promo.blocks.map((b, i, B) => ({ name: `scene ${i + 1}`, t0: b.t0, t1: i === B.length - 1 ? comp.durationInFrames / comp.fps : b.t1, what: b.type, ...(b.part && { part: b.part }) }));
  }
  T.muted = !!inst.muted; // ses bilerek üretilmedi (uzun film)
  const buf = inst.audio?.buffer;
  if (buf) {
    let peak = 0, sum = 0, n = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 7) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += v * v; n++; } }
    T.audio = { peak, rms: Math.sqrt(sum / Math.max(1, n)) };
  }
  return T;
}
