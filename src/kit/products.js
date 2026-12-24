// Reklam ürünleri: createProduct({ kind, color, accent, label, sub, screens, url }) → { root, setScreen?(i), clips, ground? }
// Türler: can, bottle, box, phone, watch (akıllı saat), speaker (kumaş kaplı hoparlör), image, video, model ve gerçek
// malzemeli üçü: perfume (pahlı cam flakon, içinde sıvı), tumbler (buzlu içki bardağı), jar (lake kavanoz, metal kapak).
// stage: true → ürün ışık sahnesi (lightstage.js) için kurulur: ölçüler metredir, taban y = 0'da durur; can ve bottle
// gerçek metal ve cam olur, `condensation: true` yüzeyi buğuyla kaplar. Dönen `parts` ürünün adlandırılmış yerleridir.
// Hepsi 1 birim yüksekliğe normalize edilir ve kendi merkezinde durur. Malzemeler PBR'dir
// (sahnede bir ortam haritası bekler; promo() bunu kurar).
// Video: telefon ekranı ({ video }) ya da çerçeveli kart (kind: 'video') bir klibi doku olarak gösterir; kareyi
// oynatma değil arama belirler (bkz. core/clip.js). Dönen `clips` listesini çağıran taraf her kareden önce arar.
// Dekupe görsel: saydam arka planlı bir PNG/WebP/SVG kart yerine kesilmiş bir nesne gibi durur; `ground` grubu
// (alfa kanalından türetilen zemin gölgesi) ürünle birlikte dönmesin diye ayrı verilir.
import * as THREE from 'three';
import { loadClip, context2d, textPlane, mulberry32 } from 'vithree';
import { glassMaterial, liquidMaterial, metalMaterial, lacquerMaterial, foilLabel, createVessel, createDroplets, createBubbles } from './lightstage.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PRODUCT_KINDS = ['can', 'bottle', 'box', 'phone', 'watch', 'speaker', 'image', 'video', 'model', 'perfume', 'tumbler', 'jar'];
/** Kapak ve metal parçaların hazır renkleri ("cap": "gold"); bir renk de yazılabilir. */
export const CAP_METALS = { gold: '#e7c697', silver: '#e2e5ea', rose: '#e9b9a6', copper: '#cf9166', steel: '#aab1bb', black: '#2a2a30' };
/**
 * Ürünün adlandırılmış yerleri: detay çekimi ("part") ve etiket ("at") bunlara bakar. `top`, `middle` ve `base` her türde vardır
 * (PRODUCT_ANY_PART); buradakiler türe özgüdür.
 */
export const PRODUCT_PARTS = { perfume: ['cap', 'label', 'liquid', 'glass'], tumbler: ['rim', 'ice', 'liquid'], jar: ['lid', 'label'], bottle: ['cap', 'neck', 'label', 'liquid'], can: ['tab', 'label'], watch: ['face', 'crown', 'strap'], speaker: ['ring', 'grille'], phone: ['screen'], box: ['label'] };
export const PRODUCT_ANY_PART = ['top', 'middle', 'base'];
// Işık sahnesinde eski türlerin gerçek boyu (metre) ve birim ölçüdeki eni, derinliği.
const REAL = { box: [0.16, 0.62, 0.3], phone: [0.15, 0.49, 0.05], watch: [0.062, 0.42, 0.6], speaker: [0.15, 0.66, 0.66], image: [0.18, 0.8, 0.03], video: [0.18, 0.8, 0.03], model: [0.18, 0.8, 0.8] };

// stable: true → tuval yazılımsal çizilir (bkz. core/text.js → context2d): etiket ve ekran yazıları sayfa
// yüklemeleri arasında da aynı pikselleri verir (issue #10). promo() bunu her ürün için ister.
function canvasTex(w, h, draw, stable = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(context2d(c, stable), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Silindire sarılan etiket: marka adı iki kez (ön ve arka), alt yazı, şerit. */
function wrapLabel({ color, accent, ink = '#ffffff', label = 'BRAND', sub = '', stable }) {
  return canvasTex(2048, 1024, (g, W, H) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    g.fillStyle = accent; g.fillRect(0, H * 0.74, W, H * 0.05);
    g.globalAlpha = 0.16; g.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc((i / 9) * W + 90, H * (0.2 + 0.5 * ((i * 37) % 10) / 10), 40 + ((i * 53) % 70), 0, 7); g.fill(); }
    g.globalAlpha = 1;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
    for (const u of [0.25, 0.75]) {
      let px = 250;
      g.font = `900 ${px}px Inter, system-ui, sans-serif`;
      const w = g.measureText(label).width;
      if (w > W * 0.4) { px *= (W * 0.4) / w; g.font = `900 ${px}px Inter, system-ui, sans-serif`; }
      g.fillText(label, W * u, H * 0.44);
      if (sub) { g.font = '700 58px Inter, system-ui, sans-serif'; g.fillText(sub.toUpperCase(), W * u, H * 0.88); }
    }
  }, stable);
}

function flatLabel({ color, accent, ink = '#ffffff', label = 'BRAND', sub = '', stable }) {
  return canvasTex(768, 1240, (g, W, H) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    g.fillStyle = accent; g.beginPath(); g.arc(W / 2, H * 0.36, W * 0.3, 0, 7); g.fill();
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 150; g.font = `900 ${px}px Inter, system-ui, sans-serif`;
    const w = g.measureText(label).width;
    if (w > W * 0.82) { px *= (W * 0.82) / w; g.font = `900 ${px}px Inter, system-ui, sans-serif`; }
    g.fillText(label, W / 2, H * 0.7);
    if (sub) { g.font = '700 44px Inter, system-ui, sans-serif'; g.fillText(sub.toUpperCase(), W / 2, H * 0.82); }
  }, stable);
}

/** Telefon ekranı: basit ama gerçekçi bir uygulama arayüzü çizer. screen: { title, value, items: [..], chart } */
function phoneScreen(s, accent, stable) {
  return canvasTex(720, 1520, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = s.bg ?? '#0f1226'; g.beginPath(); g.roundRect(0, 0, W, H, 86); g.fill();
    g.save(); g.clip();
    const a = s.accent ?? accent;
    const grad = g.createLinearGradient(0, 0, W, 560); grad.addColorStop(0, a); grad.addColorStop(1, s.accent2 ?? '#7b5cff');
    g.fillStyle = grad; g.beginPath(); g.roundRect(40, 150, W - 80, 400, 48); g.fill();
    g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
    g.font = '700 40px Inter, system-ui, sans-serif'; g.globalAlpha = 0.85; g.fillText(s.title ?? 'Overview', 84, 232); g.globalAlpha = 1;
    g.font = '900 112px Inter, system-ui, sans-serif'; g.fillText(s.value ?? '', 84, 370);
    if (s.note) { g.font = '700 36px Inter, system-ui, sans-serif'; g.globalAlpha = 0.85; g.fillText(s.note, 84, 480); g.globalAlpha = 1; }
    g.fillStyle = '#ffffff'; g.font = '900 44px Inter, system-ui, sans-serif'; g.fillText(s.heading ?? 'Recent', 56, 650);
    let y = 730;
    if (s.chart) {
      const n = s.chart.length, bw = (W - 112) / n;
      s.chart.forEach((v, i) => { g.fillStyle = i === n - 1 ? a : 'rgba(255,255,255,0.16)'; g.beginPath(); g.roundRect(56 + i * bw + 10, y + 300 - v * 280, bw - 20, v * 280, 16); g.fill(); });
      y += 360;
    }
    for (const [i, it] of (s.items ?? []).entries()) {
      if (y > H - 190) break;
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.roundRect(40, y, W - 80, 132, 34); g.fill();
      g.fillStyle = [a, '#ffd23f', '#3fcfb4', '#ff7eb6'][i % 4]; g.beginPath(); g.arc(108, y + 66, 34, 0, 7); g.fill();
      g.fillStyle = '#ffffff'; g.font = '700 40px Inter, system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(it[0], 168, y + 66);
      g.textAlign = 'right'; g.globalAlpha = 0.8; g.fillText(it[1] ?? '', W - 76, y + 66); g.globalAlpha = 1; g.textAlign = 'left';
      y += 156;
    }
    g.fillStyle = '#000000'; g.beginPath(); g.roundRect(W / 2 - 110, 34, 220, 58, 29); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.roundRect(W / 2 - 130, H - 42, 260, 12, 6); g.fill();
    g.restore();
  }, stable);
}

// Telefon ekranının çentiği ve alt çizgisi: görsel ve video ekranlarının üstüne çizilir.
function phoneChrome(g, W, H) {
  g.fillStyle = '#000000'; g.beginPath(); g.roundRect(W / 2 - 110, 34, 220, 58, 29); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.roundRect(W / 2 - 130, H - 42, 260, 12, 6); g.fill();
}

/** Köşeleri yuvarlatılmış maske (alphaMap): video dokusunun kendi alfası olmadığı için köşeleri bu keser. */
function roundMask(W, H, r, stable) {
  const t = canvasTex(W, H, (g) => { g.fillStyle = '#000000'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(0, 0, W, H, r); g.fill(); }, stable);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Dokuyu hedef en-boy oranını dolduracak şekilde kırpar (CSS "cover"). */
function cover(tex, ar, target) {
  if (ar > target) { tex.repeat.set(target / ar, 1); tex.offset.set((1 - target / ar) / 2, 0); } else { tex.repeat.set(1, ar / target); tex.offset.set(0, (1 - ar / target) / 2); }
  return tex;
}

/** Görselin alfa kanalı: saydam piksellerin oranı ve dolu kısmın kutusu (0..1, y aşağı doğru). */
function alphaInfo(img) {
  const N = 96, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;
  let clear = 0, x0 = N, x1 = -1, y0 = N, y1 = -1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (d[(y * N + x) * 4 + 3] < 40) { clear++; continue; }
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? { clear: 1, box: [0, 0, 1, 1] } : { clear: clear / (N * N), box: [x0 / N, y0 / N, (x1 + 1) / N, (y1 + 1) / N] };
}

/** Görselin silueti tek renge boyanmış hâli (gölge ve ışıltı bundan bulanıklaştırılarak üretilir). */
function silhouette(img, W, H, color, stable) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = context2d(c, stable);
  g.drawImage(img, 0, 0, W, H);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, W, H);
  return c;
}

export async function createProduct({ kind = 'can', color: color0, accent = '#ffd23f', ink, label = 'BRAND', sub = '', screens = [], url, fps = 30, loop = true, cutout, shadow, glow, stable = true, stage = false, ...real } = {}) {
  const color = color0 ?? '#ff7a1a';
  // Gerçek malzemeli türler (ve ışık sahnesinde can ile bottle) metre ölçüsünde kurulur. Sahne dışında 1 birime getirilip ortalanır.
  if (REAL_BUILD[kind] && (stage || !LEGACY.includes(kind))) {
    const P = REAL_BUILD[kind]({ color: color0, accent, ink, label, sub, stable, ...real }), root = new THREE.Group();
    const dews = P.dew && real.condensation ? P.dew(real.detail ?? 1) : [];
    for (const d of dews) P.group.add(d);
    root.add(P.group);
    if (!stage) { const k = 1 / Math.max(P.height, P.width * 0.8); P.group.scale.setScalar(k); P.group.position.y = (-P.height * k) / 2; }
    const update = (time) => { for (const d of dews) d.update(time); for (const u of P.updaters ?? []) u(time); };
    return { root, kind, sway: false, setScreen: null, clips: [], flat: false, ground: null, setLift: null, front: 0, update, real: stage ? withAnyParts(P) : null };
  }
  const root = new THREE.Group();
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); return m; };
  const metal = new THREE.MeshPhysicalMaterial({ color: '#d9dde6', metalness: 1, roughness: 0.22 });
  let setScreen = null, sway = false, flat = false, ground = null, setLift = null;
  const clips = []; // { clip, screen? }: screen verilmişse yalnızca o telefon ekranı görünürken aranır

  if (kind === 'can') {
    const map = wrapLabel({ color, accent, ink, label, sub, stable });
    mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.86, 72, 1, true), new THREE.MeshPhysicalMaterial({ map, metalness: 0.75, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 }));
    for (const s of [-1, 1]) {
      mesh(new THREE.CylinderGeometry(s > 0 ? 0.235 : 0.25, s > 0 ? 0.27 : 0.27, 0.05, 72), metal, 0, s * 0.455, 0).scale.y = s;
      mesh(new THREE.TorusGeometry(0.235, 0.014, 10, 72), metal, 0, s * 0.485, 0).rotation.x = Math.PI / 2;
    }
    mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.012, 72), metal, 0, 0.474, 0);
    mesh(new RoundedBoxGeometry(0.07, 0.012, 0.13, 3, 0.005), metal, 0, 0.486, 0.06);
  } else if (kind === 'bottle') {
    const pts = [[0, -0.5], [0.2, -0.5], [0.225, -0.47], [0.225, 0.1], [0.21, 0.18], [0.1, 0.29], [0.09, 0.4], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y));
    mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(60), 72), new THREE.MeshPhysicalMaterial({ color, roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 }));
    mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.13, 48), new THREE.MeshPhysicalMaterial({ color: accent, metalness: 0.9, roughness: 0.25 }), 0, 0.435, 0);
    mesh(new THREE.CylinderGeometry(0.229, 0.229, 0.36, 72, 1, true), new THREE.MeshPhysicalMaterial({ map: wrapLabel({ color: '#fbf7ef', accent, ink: ink ?? '#22203a', label, sub, stable }), roughness: 0.6 }), 0, -0.17, 0);
  } else if (kind === 'box') {
    mesh(new RoundedBoxGeometry(0.62, 1, 0.3, 5, 0.03), new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.4 }));
    const mat = new THREE.MeshPhysicalMaterial({ map: flatLabel({ color, accent, ink, label, sub, stable }), roughness: 0.45, clearcoat: 0.4 });
    mesh(new THREE.PlaneGeometry(0.6, 0.97), mat, 0, 0, 0.1512);
    mesh(new THREE.PlaneGeometry(0.6, 0.97), mat, 0, 0, -0.1512).rotation.y = Math.PI;
  } else if (kind === 'phone') {
    sway = true;
    mesh(new RoundedBoxGeometry(0.49, 1, 0.05, 6, 0.024), new THREE.MeshPhysicalMaterial({ color: '#15161c', metalness: 0.85, roughness: 0.28 }));
    // Ekranlar: çizilen arayüz ({ title, value, … }), bir görsel ({ image }) ya da bir video ({ video }).
    const SW = 0.455, SH = 0.96, list = screens.length ? screens : [{ title: label, value: '', items: [] }];
    let mask = null;
    const mats = [];
    for (const [i, s] of list.entries()) {
      if (s.video) {
        const clip = await loadClip(s.video, { fps, loop: s.loop ?? true });
        mask ??= roundMask(360, 760, 43, stable);
        clips.push({ clip, screen: i, start: s.start ?? 0 });
        mats.push(new THREE.MeshBasicMaterial({ map: cover(clip.texture, clip.aspect, SW / SH), alphaMap: mask, transparent: true, toneMapped: false }));
      } else if (s.image) {
        const img = await new THREE.ImageLoader().loadAsync(s.image), ar = img.width / img.height, T = 720 / 1520;
        const map = canvasTex(720, 1520, (g, W, H) => {
          g.fillStyle = s.bg ?? '#0f1226'; g.beginPath(); g.roundRect(0, 0, W, H, 86); g.fill();
          g.save(); g.clip();
          const w = ar > T ? H * ar : W, h = ar > T ? H : W / ar;
          g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
          if (s.chrome !== false) phoneChrome(g, W, H);
          g.restore();
        }, stable);
        mats.push(new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
      } else mats.push(new THREE.MeshBasicMaterial({ map: phoneScreen(s, accent, stable), transparent: true, toneMapped: false }));
    }
    const screen = mesh(new THREE.PlaneGeometry(SW, SH), mats[0], 0, 0, 0.0262);
    // Video ekranında çentik ayrı bir katmandır (video dokusuna çizilemez).
    const chrome = clips.length ? mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: canvasTex(720, 1520, (g, W, H) => { g.clearRect(0, 0, W, H); phoneChrome(g, W, H); }, stable), transparent: true, toneMapped: false }), 0, 0, 0.0268) : null;
    if (chrome) chrome.renderOrder = 1;
    setScreen = (i) => { const k = Math.max(0, Math.min(mats.length - 1, i)); screen.material = mats[k]; if (chrome) chrome.visible = !!list[k].video && list[k].chrome !== false; };
    setScreen(0);
    mesh(new RoundedBoxGeometry(0.16, 0.16, 0.02, 4, 0.04), new THREE.MeshPhysicalMaterial({ color: '#0c0d11', metalness: 0.9, roughness: 0.2 }), -0.12, 0.34, -0.03);
  } else if (kind === 'watch') {
    // Akıllı saat: kapalı kordonunun üstünde durur (vitrin duruşu); kadranı çizilir. color: kordon, accent: kadran halkaları.
    sway = true;
    const strap = new THREE.MeshPhysicalMaterial({ color, roughness: 0.62, sheen: 0.4, sheenRoughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.6 });
    const caseMat = new THREE.MeshPhysicalMaterial({ color: '#2a2b33', metalness: 0.95, roughness: 0.24 });
    // Kordon: ince bir bandın (yuvarlatılmış dikdörtgen kesit) eksen çevresinde döndürülmesi; sonra elipse çekilir.
    const R = 0.36, hw = 0.115, th = 0.016, prof = [[R - th, -hw + 0.02], [R - th, hw - 0.02], [R - th * 0.4, hw], [R + th * 0.4, hw], [R + th, hw - 0.02], [R + th, -hw + 0.02], [R + th * 0.4, -hw], [R - th * 0.4, -hw], [R - th, -hw + 0.02]].map(([x, y]) => new THREE.Vector2(x, y));
    const band = mesh(new THREE.LatheGeometry(prof, 96), strap);
    band.rotation.z = Math.PI / 2;
    band.scale.set(1.3, 1, 0.78); // döndükten sonra: y yarıçapı 0,47 · z yarıçapı 0,28
    const zf = R * 0.78;
    mesh(new RoundedBoxGeometry(0.4, 0.47, 0.1, 6, 0.045), caseMat, 0, 0, zf);
    mesh(new RoundedBoxGeometry(0.365, 0.435, 0.02, 4, 0.01), new THREE.MeshPhysicalMaterial({ color: '#050507', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }), 0, 0, zf + 0.043);
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 24), metal, 0.212, 0.09, zf).rotation.z = Math.PI / 2;
    mesh(new RoundedBoxGeometry(0.014, 0.1, 0.03, 3, 0.006), caseMat, 0.203, -0.07, zf);
    // Kadran: saat, üç etkinlik halkası, küçük bir satır.
    const face = canvasTex(640, 760, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#08090d'; g.beginPath(); g.roundRect(0, 0, W, H, 150); g.fill();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff';
      g.font = '900 170px Inter, system-ui, sans-serif'; g.fillText(sub && /^\d{1,2}:\d\d$/.test(sub) ? sub : '10:09', W / 2, 190);
      g.lineCap = 'round'; g.lineWidth = 40;
      [[accent, 0.82], ['#ffffff', 0.6], [color, 0.44]].forEach(([c, f], i) => {
        const r = 205 - i * 54;
        g.globalAlpha = 0.2; g.strokeStyle = c; g.beginPath(); g.arc(W / 2, 480, r, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1; g.beginPath(); g.arc(W / 2, 480, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); g.stroke();
      });
      g.font = '700 32px Inter, system-ui, sans-serif'; g.globalAlpha = 0.7; g.fillStyle = '#ffffff'; g.fillText(String(label).toUpperCase(), W / 2, 708); g.globalAlpha = 1;
    }, stable);
    mesh(new THREE.PlaneGeometry(0.33, 0.39), new THREE.MeshBasicMaterial({ map: face, transparent: true, toneMapped: false }), 0, 0, zf + 0.0535);
    root.scale.setScalar(1 / 0.96);
  } else if (kind === 'speaker') {
    // Akıllı hoparlör: örgü kumaş ızgara (renk + kabartma dokusu), üstte parlak dokunmatik yüzey ve ışıklı halka,
    // altta mat taban ve vurgu çizgisi, önde küçük bir marka plakası. color: kumaş, accent: ışık.
    const base = new THREE.Color(color), dark = base.clone().multiplyScalar(0.42), tint = (k) => `#${base.clone().lerp(new THREE.Color('#ffffff'), k).getHexString()}`;
    // Örgü: çapraz dizilmiş ilmekler; her ilmeğin üstü açık, arası koyu (gözenek). Aynı desen kabartma olarak da kullanılır.
    const knit = (bump) => canvasTex(256, 256, (g, W) => {
      const n = 16, c = W / n;
      g.fillStyle = bump ? '#303030' : '#7a7a7a'; g.fillRect(0, 0, W, W);
      for (let y = -1; y <= n; y++) for (let x = -1; x <= n; x++) {
        const cx = (x + (y & 1 ? 0.5 : 0)) * c + c / 2, cy = y * c + c / 2, r = g.createRadialGradient(cx - c * 0.1, cy - c * 0.14, 0, cx, cy, c * 0.5);
        r.addColorStop(0, '#ffffff'); r.addColorStop(0.6, bump ? '#b0b0b0' : '#e2e2e2'); r.addColorStop(1, bump ? '#303030' : '#7a7a7a');
        g.fillStyle = r; g.beginPath(); g.ellipse(cx, cy, c * 0.47, c * 0.4, 0, 0, 7); g.fill();
      }
    }, stable);
    const cloth = knit(false), bump = knit(true);
    for (const t of [cloth, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 4.4); }
    bump.colorSpace = THREE.NoColorSpace;
    const fabric = new THREE.MeshPhysicalMaterial({ color: tint(0.06), map: cloth, bumpMap: bump, bumpScale: 1.1, roughness: 0.95, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(tint(0.3)), envMapIntensity: 0.7 });
    const shell = new THREE.MeshPhysicalMaterial({ color: dark, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#0b0c10', roughness: 0.32, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.45 });
    const lit = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
    const lathe = (pts, mat, seg = 96) => mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getSpacedPoints(60), seg), mat);
    // Gövde: omuzları yuvarlak, tabana doğru hafifçe daralan kumaş.
    lathe([[0.292, -0.405], [0.318, -0.385], [0.33, -0.3], [0.332, 0.1], [0.326, 0.3], [0.305, 0.405], [0.262, 0.452]], fabric);
    // Taban: kumaşın bittiği yerde vurgu çizgisi, altında içe çekilmiş mat taban ve kauçuk ayak.
    lathe([[0.292, -0.4], [0.3, -0.415], [0.3, -0.45], [0.286, -0.475], [0.24, -0.482], [0, -0.482]], shell);
    mesh(new THREE.TorusGeometry(0.299, 0.0055, 10, 96), lit, 0, -0.408, 0).rotation.x = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.235, 0.225, 0.02, 64), new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.95 }), 0, -0.49, 0);
    // Üst: kumaşı çevreleyen ince çerçeve, içinde parlak dokunmatik yüzey; ışık halkası ve dokunmatik simgeler.
    lathe([[0.262, 0.45], [0.27, 0.462], [0.262, 0.474], [0.246, 0.478]], shell, 96);
    mesh(new THREE.CylinderGeometry(0.248, 0.248, 0.014, 96), glass, 0, 0.471, 0);
    mesh(new THREE.TorusGeometry(0.205, 0.0075, 12, 96), lit, 0, 0.479, 0).rotation.x = Math.PI / 2;
    const top = canvasTex(512, 512, (g, W) => {
      g.clearRect(0, 0, W, W);
      // Halkanın ışıması
      const R = W * 0.5 * (0.205 / 0.248), halo = g.createRadialGradient(W / 2, W / 2, R * 0.72, W / 2, W / 2, R * 1.2);
      halo.addColorStop(0, 'rgba(0,0,0,0)'); halo.addColorStop(0.58, accent); halo.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.5; g.fillStyle = halo; g.fillRect(0, 0, W, W); g.globalAlpha = 1;
      // Simgeler: − · oynat/duraklat · + ve iki mikrofon deliği
      g.strokeStyle = g.fillStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 11; g.lineCap = 'round';
      const y = W / 2, d = W * 0.2, q = 17;
      g.beginPath(); g.moveTo(W / 2 - d - q, y); g.lineTo(W / 2 - d + q, y); g.moveTo(W / 2 + d - q, y); g.lineTo(W / 2 + d + q, y); g.moveTo(W / 2 + d, y - q); g.lineTo(W / 2 + d, y + q); g.stroke();
      g.beginPath(); g.moveTo(W / 2 - 15, y - 20); g.lineTo(W / 2 + 19, y); g.lineTo(W / 2 - 15, y + 20); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.4)';
      for (const dy of [-1, 1]) { g.beginPath(); g.arc(W / 2, y + dy * W * 0.2, 5, 0, 7); g.fill(); }
    }, stable);
    const icons = mesh(new THREE.CircleGeometry(0.248, 64), new THREE.MeshBasicMaterial({ map: top, transparent: true, depthWrite: false, toneMapped: false }), 0, 0.4795, 0);
    icons.rotation.x = -Math.PI / 2;
    // Marka plakası: önde, gövdenin eğrisine oturan küçük bir plaka (ince çerçeve + ad).
    const tag = canvasTex(512, 160, (g, W, H) => {
      g.clearRect(0, 0, W, H);
      g.fillStyle = 'rgba(8,9,14,0.5)'; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, H / 2 - 5); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 4; g.stroke();
      g.fillStyle = ink ?? '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let px = 76; g.font = `900 ${px}px Inter, system-ui, sans-serif`;
      const w = g.measureText(label).width;
      if (w > W * 0.74) { px *= (W * 0.74) / w; g.font = `900 ${px}px Inter, system-ui, sans-serif`; }
      g.fillText(label, W / 2, H / 2 + px * 0.04);
    }, stable);
    const th = 0.8, pr = 0.3335;
    mesh(new THREE.CylinderGeometry(pr, pr, (pr * th * 160) / 512, 32, 1, true, -th / 2, th), new THREE.MeshBasicMaterial({ map: tag, transparent: true, depthWrite: false, toneMapped: false }), 0, -0.2, 0);
  } else if (kind === 'image') {
    // Bir görsel (afiş, ürün fotoğrafı, kapak): köşeleri yuvarlatılmış, hafif kalınlığı olan bir kart.
    sway = true;
    const img = await new THREE.ImageLoader().loadAsync(url);
    const ar = img.width / img.height, h = ar > 1 ? 1 / ar : 1, w = h * ar, info = alphaInfo(img);
    if (cutout ?? info.clear > 0.06) {
      // Dekupe görsel (saydam arka planlı ürün fotoğrafı): kart yok; nesne zeminden biraz yukarıda süzülür,
      // altına alfa kanalından türetilen yumuşak bir temas gölgesi düşer. İstenirse vurgu renginde kenar ışıltısı.
      flat = true;
      const [bx0, by0, bx1, by1] = info.box, cw = (bx1 - bx0) * w, ch = (by1 - by0) * h, k = 1 / Math.max(ch, cw * 0.8);
      const cx = ((bx0 + bx1) / 2 - 0.5) * w, cy = (0.5 - (by0 + by1) / 2) * h; // dolu kısmın merkezi (görsel merkezine göre)
      const W = Math.round(1024 * Math.min(1, ar)), H = Math.round(1024 * Math.min(1, 1 / ar));
      const sprite = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvasTex(W, H, (g) => g.drawImage(img, 0, 0, W, H), stable), transparent: true, depthWrite: false, toneMapped: false }), -cx, -cy, 0);
      sprite.renderOrder = 2;
      if (glow) {
        // Işıltı: siluetin bulanık, vurgu renginde bir kopyası, nesnenin hemen arkasında.
        const P = 0.16, map = canvasTex(512, Math.round(512 / ar), (g, GW, GH) => { const sil = silhouette(img, GW, GH, typeof glow === 'string' ? glow : accent, stable); g.filter = `blur(${Math.round(GW * 0.035)}px)`; for (let n = 0; n < 2; n++) g.drawImage(sil, GW * P, GH * P, GW * (1 - 2 * P), GH * (1 - 2 * P)); }, stable);
        const m = mesh(new THREE.PlaneGeometry(w / (1 - 2 * P), h / (1 - 2 * P)), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.85 }), -cx, -cy, -0.03);
        m.renderOrder = 1;
      }
      root.scale.setScalar(k);
      if (shadow !== false) {
        // Zemin gölgesi: siluet dikeyde ezilip bulanıklaştırılır (nesnenin biçimini taşır) + geniş, yumuşak bir elips.
        ground = new THREE.Group();
        const GW = 512, GH = 192, sw = cw * 1.7, sh = sw * (GH / GW), sil = silhouette(img, 256, Math.round(256 / ar), '#000000', stable);
        const map = canvasTex(GW, GH, (g) => {
          const rg = g.createRadialGradient(GW / 2, GH / 2, 0, GW / 2, GH / 2, GW / 2);
          rg.addColorStop(0, 'rgba(0,0,0,0.5)'); rg.addColorStop(0.45, 'rgba(0,0,0,0.2)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
          g.save(); g.translate(0, GH / 2); g.scale(1, (GH * 0.62) / GW); g.translate(0, -GH / 2); g.fillStyle = rg; g.fillRect(0, GH / 2 - GW / 2, GW, GW); g.restore();
          // Siluetin dolu kısmı, baş aşağı ve basık: taban gölgenin üst kenarına, tepe öne (aşağı) düşer.
          const dw = GW / 1.7, dh = GH * 0.42, sx = bx0 * sil.width, sy = by0 * sil.height, sW = (bx1 - bx0) * sil.width, sH = (by1 - by0) * sil.height;
          g.filter = `blur(${Math.round(GW * 0.018)}px)`;
          g.globalAlpha = 0.75;
          g.translate(GW / 2, GH * 0.4); g.scale(1, -1);
          g.drawImage(sil, sx, sy, sW, sH, -dw / 2, -dh, dw, dh);
        }, stable);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
        const base = typeof shadow === 'number' ? shadow : 0.7;
        m.position.set(0, (-ch / 2 - sh * 0.04) * k, -0.02);
        m.scale.setScalar(k);
        m.renderOrder = 0;
        ground.add(m);
        // lift 0 → 1: nesne yükseldikçe gölge açılır ve hafifçe genişler.
        setLift = (u) => { m.material.opacity = base * (1 - 0.3 * u); m.scale.set(k * (1 + 0.1 * u), k * (1 + 0.1 * u), 1); };
        setLift(0);
      }
    } else {
      const map = canvasTex(Math.round(1024 * Math.min(1, ar)), Math.round(1024 * Math.min(1, 1 / ar)), (g, W, H) => { g.beginPath(); g.roundRect(0, 0, W, H, Math.min(W, H) * 0.045); g.clip(); g.drawImage(img, 0, 0, W, H); }, stable);
      mesh(new RoundedBoxGeometry(w, h, 0.03, 4, 0.014), new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.5 }));
      mesh(new THREE.PlaneGeometry(w * 0.985, h * 0.985), new THREE.MeshPhysicalMaterial({ map, transparent: true, roughness: 0.35, clearcoat: 0.5 }), 0, 0, 0.0156);
      root.scale.setScalar(1 / Math.max(h, w * 0.8));
    }
  } else if (kind === 'video') {
    // Bir video klibi, görsel kartı gibi çerçeveli: ekran kaydı, ürün çekimi, başka bir filmin render'ı.
    sway = true;
    const clip = await loadClip(url, { fps, loop }), ar = clip.aspect, h = ar > 1 ? 1 / ar : 1, w = h * ar;
    clips.push({ clip, start: 0 });
    mesh(new RoundedBoxGeometry(w, h, 0.03, 4, 0.014), new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.5 }));
    const MW = Math.round(512 * Math.min(1, ar)), MH = Math.round(512 * Math.min(1, 1 / ar));
    mesh(new THREE.PlaneGeometry(w * 0.985, h * 0.985), new THREE.MeshBasicMaterial({ map: clip.texture, alphaMap: roundMask(MW, MH, Math.min(MW, MH) * 0.045, stable), transparent: true, toneMapped: false }), 0, 0, 0.0156);
    root.scale.setScalar(1 / Math.max(h, w * 0.8));
  } else if (kind === 'model') {
    // Kendi ürününüz: bir glTF/GLB dosyası. Kutusu ölçülüp 1 birim yüksekliğe getirilir.
    const gltf = await new GLTFLoader().loadAsync(url);
    const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const k = 1 / Math.max(size.y, size.x * 0.8, 1e-6);
    gltf.scene.position.set(-c.x * k, -c.y * k, -c.z * k);
    gltf.scene.scale.setScalar(k);
    root.add(gltf.scene);
  } else throw new Error(`Unknown product kind "${kind}" (known: ${PRODUCT_KINDS.join(', ')})`);
  // front: ön yüzün z'si (etiketler oraya izdüşürülür: telefon ekranı, saat kadranı).
  const out = { root, kind, sway, setScreen, clips, flat, ground, setLift, front: kind === 'phone' ? 0.027 : kind === 'watch' ? 0.34 : 0 };
  if (!stage) return out;
  // Işık sahnesi: birim boydaki ürün gerçek boyuna getirilir ve zemine oturtulur (taban y = 0).
  const [h, uw, ud] = REAL[kind] ?? REAL.model, wrap = new THREE.Group(), box = new THREE.Box3().setFromObject(root), y0 = Number.isFinite(box.min.y) ? box.min.y : -0.5;
  root.scale.multiplyScalar(h); root.position.y = -y0 * h;
  wrap.add(root);
  const at = (x, y, z) => [x * h, (y - y0) * h, z * h], U = { watch: { face: { at: at(0, 0, 0.36), r: 0.3 * h, az: -14, el: 4 }, crown: { at: at(0.23, 0.09, 0.3), r: 0.16 * h, az: 38, el: 8 }, strap: { at: at(0, -0.4, 0.12), r: 0.22 * h, az: 20, el: 4 } },
    speaker: { ring: { at: at(0, 0.49, 0), r: 0.3 * h, az: 20, el: 34 }, grille: { at: at(0, -0.02, 0.335), r: 0.26 * h, az: -18, el: 4 } }, phone: { screen: { at: at(0, 0.1, 0.027), r: 0.24 * h, az: -16, el: 3 } }, box: { label: { at: at(0, 0.1, 0.152), r: 0.24 * h, az: -16, el: 3 } } };
  return { ...out, root: wrap, sway: false, flat: false, ground: null, real: withAnyParts({ height: (box.max.y - y0) * h || h, width: uw * h, depth: ud * h, parts: U[kind] ?? {} }) };
}

// ─────────────────────────────────────────── Gerçek malzemeli ürünler (ölçüler metre) ───────────────────────────────────────────

const LEGACY = ['can', 'bottle']; // ışık sahnesi dışında eski (çizgi film) hâlleriyle kalan türler
const V2 = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
const mix1 = (a, b, t) => a + (b - a) * t;
const hexMix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
const capColor = (cap, fallback) => (cap == null ? fallback : CAP_METALS[cap] ?? cap);
/** Kapak metali: siyah eloksallıdır, ötekiler fırçalı. */
const capMetal = (cap, o = {}) => metalMaterial({ color: capColor(cap, CAP_METALS.gold), finish: cap === 'black' ? 'anodised' : 'brushed', ...o });

/** `top`, `middle`, `base`: her ürünün kutusundan türetilir; türe özgü yerler bunların üstüne yazılır. */
function withAnyParts(P) {
  const { height: H, depth: D } = P, r = Math.max(H, P.width) * 0.3;
  return { ...P, parts: { top: { at: [0, H * 0.97, 0], r, az: 24, el: 16 }, middle: { at: [0, H * 0.5, D / 2], r, az: -16, el: 3 }, base: { at: [0, H * 0.08, D / 2], r: r * 0.85, az: 18, el: 3 }, ...P.parts } };
}

/** Bir silindire sarılı yaldız yazı (etiket): `foilLabel` ile aynı malzeme, yazı yazılımsal çizilir. Ortası +z'ye bakar. */
function curvedLabel(text, { radius, y, maxArc = 1.5, color, ...opts }) {
  const flat = foilLabel(text, { ...opts, ...(color ? { color } : {}) }), w0 = flat.userData.width, g = flat.geometry.parameters, k = Math.min(1, (maxArc * radius) / w0), w = w0 * k, h = g.height * k;
  const geo = new THREE.CylinderGeometry(radius, radius, h, 64, 1, true, -(g.width * k) / (2 * radius), (g.width * k) / radius);
  flat.geometry.dispose();
  const m = new THREE.Mesh(geo, flat.material);
  m.position.y = y; m.userData.width = w;
  return m;
}

/** Sıvının kendi rengi (saçılma yerine): fon sıvının soğurduğu renkteyse (mavi ışık, kehribar içki) sıvı simsiyah kalmasın. */
const body = (liq) => ({ emissive: liq, emissiveIntensity: 0.07 });

/** Tırtıllı bilezik: yarıçapı açıyla dalgalanan kısa bir halka. */
function knurled(r0, depth, ridges, y0, y1) {
  const M = ridges * 6, rows = [[y0, -0.0006], [y0 + 0.0005, 0], [y1 - 0.0005, 0], [y1, -0.0006]], pos = [], uv = [], idx = [];
  rows.forEach(([y, inset], j) => {
    for (let i = 0; i <= M; i++) {
      const th = (i / M) * Math.PI * 2, tri = Math.abs(((i / 6) % 1) - 0.5) * 2, r = r0 + inset + depth * (1 - tri) * (inset ? 0.3 : 1);
      pos.push(Math.cos(th) * r, y, Math.sin(th) * r); uv.push(i / M, j / 3);
    }
    if (j) for (let i = 0; i < M; i++) { const a = (j - 1) * (M + 1) + i, b = a + M + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Kapak: pahlı kenarlı torna silindir (alt yüzü y = 0). */
const capProfile = (R, CH, bv = 0.0011, e = 0.00012) => [[0.0001, 0], [R - bv - e, 0], [R - bv, 0], [R, bv], [R, bv + e], [R, CH - bv - e], [R, CH - bv], [R - bv, CH], [R - bv - e, CH], [0.0001, CH]];

/**
 * Dönel cam kap ve içindeki sıvı. outer: dış profil [[yarıçap, y], …], tabandan ağza. open: ağzı açık (bardak: iç cidar da örülür).
 * Sıvı opaktır ve kendi kırılmasını hesaplar (bkz. lightstage.js → liquidMaterial); cam onu iletim tamponunda görür.
 * → { glass, liquid, level, rAt(y), inner: { x, z, y0, y1 } }
 */
function turnedVessel({ outer, wall, base, fill, open = false, glass, liquid, top = null }) {
  const rAt = (y) => { let i = 0; while (i < outer.length - 2 && y > outer[i + 1][1]) i++; const [r0, y0] = outer[i], [r1, y1] = outer[i + 1]; return mix1(r0, r1, Math.min(1, Math.max(0, (y - y0) / (y1 - y0 || 1)))); };
  const H = outer.at(-1)[1], pts = [[0.0001, outer[0][1]], ...outer];
  if (open) {
    const R = outer.at(-1)[0];
    pts.push([R - wall * 0.3, H + wall * 0.22], [R - wall * 0.7, H + wall * 0.22], [R - wall, H]);
    for (let i = 1; i <= 8; i++) { const y = mix1(H, base + 0.003, i / 8); pts.push([rAt(y) - wall, y]); }
    pts.push([rAt(base) - wall - 0.0025, base], [0.0001, base]);
  } else pts.push([0.0001, H]);
  const glassMesh = new THREE.Mesh(new THREE.LatheGeometry(V2(pts), 96), glass);
  glassMesh.renderOrder = 1;
  const yTop = top ?? H - wall * 2, level = mix1(base, yTop, fill), g = 0.00025, ri = (y) => Math.max(0.0005, rAt(y) - wall - g), L = [[0.0001, base + g], [ri(base) - 0.0025, base + g]];
  for (let i = 0; i <= 14; i++) { const y = mix1(base + 0.003, level, i / 14); L.push([ri(y), y]); }
  const rl = ri(level);
  L.push([rl, level + 0.0009], [rl - 0.0007, level + 0.0004], [rl - 0.002, level + 0.0001], [rl * 0.6, level], [0.0001, level]);
  const liquidMesh = fill > 0 ? new THREE.Mesh(new THREE.LatheGeometry(V2(L), 96), liquid) : null;
  return { glass: glassMesh, liquid: liquidMesh, level, rAt, inner: { x: rl * 0.66, z: rl * 0.66, y0: base + 0.002, y1: level - 0.001 } };
}

/** Dönel yüzeyde buğu: ön taraftaki `arc` radyanlık yay, y0…y1 arası. */
const turnedDew = (rAt, y0, y1, o = {}) => (detail) => [createDroplets({
  place: (a, b) => { const th = (a - 0.5) * (o.arc ?? 4.2), y = mix1(y0, y1, b), r = rAt(y); return { position: [Math.sin(th) * r, y, Math.cos(th) * r], normal: [Math.sin(th), 0, Math.cos(th)] }; },
  count: Math.round((o.count ?? 2600) * detail), seed: o.seed ?? 4, size: o.size ?? [0.00014, 0.0013], bias: 5, runners: o.runners ?? 3, runner: { pace: 0.3, start: [0.5, 0.85], size: (o.size?.[1] ?? 0.0013) * 1.3 }, density: o.density,
})];

/** Sıvının içinden görünen opak, kırıcı parça (buz): derinliği kameraya doğru çekilir, sıvının ön yüzünün önünde çizilir. */
function pulled(material, pull, key) {
  const inner = material.onBeforeCompile, u = { value: pull };
  material.onBeforeCompile = (shader, renderer) => {
    inner?.(shader, renderer);
    shader.uniforms.uPull = u;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float uPull;\nvoid main() {').replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      { float bd = length(mvPosition.xyz); vec4 bp = projectionMatrix * vec4(mvPosition.xyz * max(0.0, 1.0 - uPull / bd), 1.0); gl_Position.z = bp.z / bp.w * gl_Position.w; }`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

const REAL_BUILD = {
  // Parfüm: kalın tabanlı pahlı cam flakon, içinde sıvı; fırçalı metal kapak, tırtıllı bilezik, camın içinde yaldız ad.
  perfume({ color, liquid, glass, cap, label, sub, fill = 0.82, font = (px) => `900 ${px}px Inter`, font2 = (px) => `700 ${px}px Inter`, ink }) {
    const tint = glass && glass !== true ? { tint: glass, tintDistance: 0.03 } : {}, liq = liquid ?? color ?? '#f4b352';
    const bottle = createVessel({ glass: glassMaterial({ thickness: 0.006, ior: 1.52, dispersion: 0, ...tint }), pillow: 0.3, fill, liquid: { color: liq, distance: 0.04, lens: 0.5, gain: 1.3, blur: 0, edge: 5 } });
    const W = 0.029, D = 0.016, H = bottle.height, R = 0.0128, CH = 0.027, g = bottle.group;
    const top = new THREE.Mesh(new THREE.LatheGeometry(V2([...capProfile(R, CH).slice(0, -1), [R - 0.0036, CH], [R - 0.0041, CH - 0.0006], [0.0001, CH - 0.0006]]), 128), capMetal(cap, { repeat: [5, 2.4], seed: 11 }));
    top.position.y = H + 0.0062;
    const polished = metalMaterial({ color: hexMix(capColor(cap, CAP_METALS.gold), '#ffffff', 0.25), finish: 'polished' });
    const disc = new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0], [R - 0.0042, 0]]), 96), polished);
    disc.position.y = H + 0.0062 + CH - 0.00055;
    g.add(top, new THREE.Mesh(knurled(0.0112, 0.00045, 56, H + 0.0018, H + 0.0062), polished), disc);
    // Yazı camın İÇİNDE durur: cam onu iletim tamponundan kırarak gösterir (öne konursa iki kez görünür).
    const foil = ink ? { color: ink } : {};
    if (label) { const m = foilLabel(String(label), { font: font(150), size: 0.0068, letterSpacing: 0.3, ...foil }); m.scale.setScalar(Math.min(1, 0.04 / m.userData.width)); m.position.set(0.0068 * 0.15 * m.scale.x, 0.0375, D - 0.0003); g.add(m); }
    if (sub) { const m = foilLabel(String(sub).toUpperCase(), { font: font2(90), size: 0.00185, letterSpacing: 0.5, ...foil }); m.scale.setScalar(Math.min(1, 0.04 / m.userData.width)); m.position.set(0.00185 * 0.25 * m.scale.x, 0.0322, D - 0.0003); g.add(m); }
    const [f0, f1] = bottle.faces.front, onLabel = (a, b) => (Math.abs(a - 0.5) < 0.36 && b > 0.36 && b < 0.6 ? 0.3 : 1);
    return {
      group: g, height: H + 0.0062 + CH, width: 2 * W, depth: 2 * D, liquid: liq,
      parts: { cap: { at: [0, H + 0.019, R * 0.6], r: 0.021, az: 32, el: 6 }, label: { at: [0, 0.036, D], r: 0.02, az: -16, el: 2 }, liquid: { at: [0.006, 0.05, D], r: 0.027, az: 22, el: 1 }, glass: { at: [W, 0.052, D], r: 0.022, az: 50, el: 5 } },
      dew: (detail) => [
        createDroplets({ place: (a, b) => bottle.surface(mix1(f1, f0, a), 0.04 + 0.95 * b), count: Math.round(3200 * detail), seed: 4, size: [0.0001, 0.001], bias: 6, density: onLabel, runners: 4, runner: { pace: 0.3, start: [0.5, 0.85], size: 0.0015 } }),
        createDroplets({ place: (a, b) => bottle.surface(a < 0.5 ? mix1(f0, bottle.faces.right[0], a * 2) : mix1(bottle.faces.left[1], f1, (a - 0.5) * 2), 0.04 + 0.95 * b), count: Math.round(700 * detail), seed: 9, size: [0.00012, 0.001], bias: 5 }),
      ],
    };
  },

  // Bardak: kalın tabanlı içki bardağı; içinde sıvı, buz ve (istenirse) yükselen kabarcıklar.
  tumbler({ color, liquid, glass, fill = 0.56, ice = true, bubbles = false, detail = 1 }) {
    const liq = liquid ?? color ?? '#c8731a', H = 0.088, wall = 0.0028, base = 0.015, g = new THREE.Group(), updaters = [];
    const outer = [[0.031, 0], [0.0348, 0.0012], [0.0362, 0.005], [0.0405, H]];
    const V = turnedVessel({ outer, wall, base, fill, open: true, top: H - 0.01, glass: glassMaterial({ thickness: 0.007, ior: 1.52, ...(glass && glass !== true ? { tint: glass, tintDistance: 0.04 } : {}) }), liquid: liquidMaterial({ color: liq, distance: 0.05, thickness: 0.07, lens: 0.85, blur: 0.04, gain: 1.25, edge: 3, ...body(liq) }) });
    if (V.liquid) g.add(V.liquid);
    const n = ice === true ? 3 : Math.max(0, Math.min(5, Number(ice) || 0)), R = mulberry32(31), iceAt = [0, V.level, 0];
    if (n && V.liquid) {
      // Buz: sıvının rengini hafifçe alan, bulanık kırılmalı küpler; yarısı yüzeyin üstünde.
      const mat = pulled(liquidMaterial({ color: hexMix(liq, '#ffffff', 0.5), distance: 0.04, thickness: 0.024, ior: 1.31, lens: 0.9, blur: 0.32, gain: 1.3, roughness: 0.06, emissive: hexMix(liq, '#ffffff', 0.4), emissiveIntensity: 0.022 }), 0.085, 'vithree-ice'), s = 0.0235;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R() * 0.9, rr = n > 1 ? 0.0135 + R() * 0.004 : 0, m = new THREE.Mesh(new RoundedBoxGeometry(s, s * (0.86 + R() * 0.2), s * (0.9 + R() * 0.2), 4, s * 0.16), mat);
        m.position.set(Math.sin(a) * rr, V.level - s * (0.12 + 0.2 * R()), Math.cos(a) * rr); m.rotation.set(R() * 0.7 - 0.35, R() * 3, R() * 0.7 - 0.35);
        g.add(m);
        if (!i) iceAt.splice(0, 3, m.position.x, V.level + 0.004, m.position.z);
      }
    }
    if (bubbles && V.liquid) { const b = createBubbles({ bounds: V.inner, count: Math.round(90 * detail), seed: 6, size: [0.0002, 0.0007], speed: [0.008, 0.024], color: hexMix(liq, '#ffffff', 0.6) }); g.add(b); updaters.push(b.update); }
    g.add(V.glass);
    return {
      group: g, height: H, width: 0.081, depth: 0.081, liquid: liq, updaters,
      parts: { rim: { at: [0, H, 0.03], r: 0.03, az: 26, el: 16 }, ice: { at: iceAt, r: 0.03, az: -20, el: 20 }, liquid: { at: [0, mix1(base, V.level, 0.55), 0.038], r: 0.03, az: 18, el: 2 } },
      dew: turnedDew(V.rAt, 0.02, H - 0.006, { count: 2200, seed: 7 }),
    };
  },

  // Kavanoz: lake gövde, tornadan çıkmış fırçalı metal kapak, gövdede yaldız ad.
  jar({ color, cap, label, sub, ink, font = (px) => `900 ${px}px Inter`, font2 = (px) => `700 ${px}px Inter` }) {
    const R = 0.034, Hb = 0.037, RL = R + 0.0012, CH = 0.021, y0 = Hb - 0.003, g = new THREE.Group(), body = color ?? '#1d2a44';
    g.add(new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0], [R - 0.004, 0], [R - 0.0012, 0.0008], [R, 0.0034], [R, Hb - 0.002], [R - 0.0012, Hb], [0.0001, Hb]]), 128), lacquerMaterial({ color: body, roughness: 0.42 })));
    const lid = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(RL, CH, 0.0016)), 128), capMetal(cap, { repeat: [7, 2], seed: 5 }));
    lid.position.y = y0;
    g.add(lid, new THREE.Mesh(knurled(RL + 0.0001, 0.00035, 96, y0 - 0.0016, y0), metalMaterial({ color: hexMix(capColor(cap, CAP_METALS.gold), '#ffffff', 0.25), finish: 'polished' })));
    const foil = { color: ink ?? hexMix(capColor(cap, CAP_METALS.gold), '#ffffff', 0.2) };
    if (label) g.add(curvedLabel(String(label), { radius: R + 0.00012, y: sub ? 0.021 : 0.018, maxArc: 1.3, font: font(150), size: 0.0085, letterSpacing: 0.22, ...foil }));
    if (sub) g.add(curvedLabel(String(sub).toUpperCase(), { radius: R + 0.00012, y: 0.0115, maxArc: 1.3, font: font2(90), size: 0.0024, letterSpacing: 0.4, ...foil }));
    return { group: g, height: y0 + CH, width: 2 * RL, depth: 2 * RL, parts: { lid: { at: [0, y0 + CH, RL * 0.5], r: 0.03, az: 24, el: 20 }, label: { at: [0, 0.018, R], r: 0.024, az: -14, el: 3 } }, dew: turnedDew(() => R, 0.004, Hb - 0.004, { count: 1500, seed: 3, size: [0.00012, 0.001] }) };
  },

  // Şişe (ışık sahnesinde): renkli gerçek cam, içinde sıvı, kâğıt etiket ve metal kapak. color: camın rengi.
  bottle({ color, liquid, glass, cap, accent, ink, label, sub, stable, fill = 0.86 }) {
    const tint = glass && glass !== true ? glass : color ?? '#6b3f12', liq = liquid ?? '#e9a521', H = 0.2, wall = 0.003, g = new THREE.Group();
    const outer = [[0.026, 0], [0.0292, 0.0022], [0.03, 0.01], [0.03, 0.104], [0.0288, 0.118], [0.0235, 0.136], [0.0168, 0.154], [0.0136, 0.172], [0.013, 0.19], [0.0143, 0.193], [0.0143, 0.198], [0.012, H]];
    const V = turnedVessel({ outer, wall, base: 0.006, fill, top: 0.172, glass: glassMaterial({ thickness: 0.007, ior: 1.52, tint, tintDistance: 0.02 }), liquid: liquidMaterial({ color: liq, distance: 0.05, thickness: 0.054, lens: 0.85, blur: 0.03, gain: 1.2, edge: 3, ...body(liq) }) });
    if (V.liquid) g.add(V.liquid);
    g.add(V.glass);
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.0303, 0.0303, 0.062, 96, 1, true), new THREE.MeshPhysicalMaterial({ map: wrapLabel({ color: '#ddd5c4', accent: accent ?? '#c9a45c', ink: ink ?? '#1f1d2b', label, sub, stable }), roughness: 0.62 }));
    paper.position.y = 0.062; paper.rotation.y = -Math.PI / 2; // etiketin ön yazısı +z'ye baksın
    const crown = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(0.0152, 0.0072, 0.0018)), 96), capMetal(cap ?? accent, { repeat: [4, 1], seed: 9 }));
    crown.position.y = H - 0.005;
    g.add(paper, crown, new THREE.Mesh(knurled(0.0154, 0.0005, 21, H - 0.0062, H - 0.0036), capMetal(cap ?? accent, { seed: 9 })));
    return {
      group: g, height: H + 0.0022, width: 0.06, depth: 0.06, liquid: liq,
      parts: { cap: { at: [0, H, 0.012], r: 0.022, az: 28, el: 10 }, neck: { at: [0, 0.15, 0.018], r: 0.034, az: 30, el: 3 }, label: { at: [0, 0.062, 0.03], r: 0.036, az: -16, el: 2 }, liquid: { at: [0, 0.118, 0.028], r: 0.03, az: 20, el: 1 } },
      dew: (detail) => [...turnedDew(V.rAt, 0.1, 0.186, { count: 1700, seed: 4 })(detail), ...turnedDew(V.rAt, 0.006, 0.03, { count: 500, seed: 8, runners: 0 })(detail)],
    };
  },

  // Kutu içecek (ışık sahnesinde): baskılı alüminyum gövde, tornalı metal üst ve alt, açma halkası.
  can({ color, accent, ink, label, sub, stable }) {
    const R = 0.033, H = 0.1225, g = new THREE.Group(), alu = metalMaterial({ color: '#dfe3ea', finish: 'brushed', repeat: [6, 2], seed: 3 }), y0 = 0.011, y1 = 0.108;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, y1 - y0, 96, 1, true), new THREE.MeshPhysicalMaterial({ map: wrapLabel({ color: color ?? '#ff7a1a', accent, ink, label, sub, stable }), metalness: 0.8, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.18 }));
    body.position.y = (y0 + y1) / 2; body.rotation.y = -Math.PI / 2;
    g.add(body, new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0.003], [0.021, 0.003], [0.0235, 0], [0.026, 0.0006], [R, y0]]), 96), alu),
      new THREE.Mesh(new THREE.LatheGeometry(V2([[R, y1], [0.0318, 0.1135], [0.0272, 0.1198], [0.0272, H - 0.0008], [0.0266, H], [0.026, H - 0.0008], [0.0256, H - 0.004], [0.0001, H - 0.004]]), 96), alu));
    const tab = new THREE.Mesh(new RoundedBoxGeometry(0.0105, 0.0011, 0.02, 3, 0.0005), metalMaterial({ color: '#e6e9ee', finish: 'polished', roughness: 0.16 }));
    tab.position.set(0, H - 0.0032, 0.008);
    g.add(tab);
    return { group: g, height: H, width: 2 * R, depth: 2 * R, parts: { tab: { at: [0, H, 0.012], r: 0.032, az: 22, el: 26 }, label: { at: [0, 0.06, R], r: 0.04, az: -16, el: 2 } }, dew: turnedDew(() => R, y0 + 0.002, y1 - 0.002, { count: 3000, seed: 4, size: [0.00016, 0.0015] }) };
  },
};
