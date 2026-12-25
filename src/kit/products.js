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
import { createDevice, loadPicture, phoneScreen, DEVICE_KINDS, STATUS_BAR } from './devices.js';
import { glassMaterial, waterMaterial, liquidMaterial, metalMaterial, lacquerMaterial, foilLabel, createVessel, createDroplets, createBubbles } from './lightstage.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PRODUCT_KINDS = ['can', 'bottle', 'box', 'phone', 'watch', 'speaker', 'image', 'video', 'model', 'perfume', 'tumbler', 'jar', 'flacon', 'lipstick', 'serum', 'wine', 'coffee', 'earbuds', 'laptop', 'browser', 'desktop', 'tablet'];
/** Kapak ve metal parçaların hazır renkleri ("cap": "gold"); bir renk de yazılabilir. */
export const CAP_METALS = { gold: '#e7c697', silver: '#e2e5ea', rose: '#e9b9a6', copper: '#cf9166', steel: '#aab1bb', black: '#2a2a30' };
/**
 * Ürünün adlandırılmış yerleri: detay çekimi ("part") ve etiket ("at") bunlara bakar. `top`, `middle` ve `base` her türde vardır
 * (PRODUCT_ANY_PART); buradakiler türe özgüdür.
 */
export const PRODUCT_PARTS = { perfume: ['cap', 'label', 'liquid', 'glass'], tumbler: ['rim', 'ice', 'liquid'], jar: ['lid', 'label'], bottle: ['cap', 'neck', 'label', 'liquid'], can: ['tab', 'label'], watch: ['face', 'crown', 'strap'], speaker: ['ring', 'grille'], phone: ['screen'], laptop: ['screen'], browser: ['screen'], desktop: ['screen'], tablet: ['screen'], box: ['label'],
  flacon: ['atomiser', 'collar', 'label', 'liquid', 'facets'], lipstick: ['bullet', 'sleeve', 'cap', 'label'], serum: ['dropper', 'pipette', 'drop', 'label', 'liquid'], wine: ['capsule', 'neck', 'label', 'glass', 'liquid', 'stem'], coffee: ['steam', 'crema', 'handle', 'label', 'saucer'], earbuds: ['lid', 'buds', 'led', 'hinge'] };
export const PRODUCT_ANY_PART = ['top', 'middle', 'base'];
/** Püskürtme başlığı olan türler: "spray" sahnesi yalnız bunlarla çekilir. */
export const PRODUCT_SPRAY = ['flacon'];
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

/**
 * Silindire sarılan etiket: marka adı iki kez (ön ve arka), alt yazı, şerit. Işık sahnesinde (font verilir) markanın yazı karakteriyle basılır,
 * ad silindirin görünen yarısına sığar (maxW: çevrenin payı), süs daireleri çizilmez ve tuval etiketin gerçek oranındadır (h).
 */
function wrapLabel({ color, accent, ink = '#ffffff', label = 'BRAND', sub = '', stable, font = null, font2 = null, maxW = 0.4, h = 1024 }) {
  if (font) return canvasTex(2048, h, (g, W, H) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    g.fillStyle = accent; g.fillRect(0, H * 0.72, W, H * 0.022); g.fillRect(0, H * 0.76, W, H * 0.008);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
    for (const u of [0.25, 0.75]) {
      let px = H * 0.27;
      g.font = font(px); g.letterSpacing = '0px';
      const w = g.measureText(label).width;
      if (w > W * maxW) { px *= (W * maxW) / w; g.font = font(px); }
      g.fillText(label, W * u, H * 0.42);
      if (sub) { let ps = H * 0.062; g.letterSpacing = `${(ps * 0.22).toFixed(1)}px`; g.font = font2(ps); const ws = g.measureText(sub.toUpperCase()).width; if (ws > W * maxW) { ps *= (W * maxW) / ws; g.font = font2(ps); } g.fillText(sub.toUpperCase(), W * u, H * 0.87); }
    }
    g.letterSpacing = '0px';
  }, stable);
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

export async function createProduct({ kind = 'can', color: color0, accent = '#ffd23f', ink, label = 'BRAND', logo = null, sub = '', screens = [], url, fps = 30, loop = true, cutout, shadow, glow, stable = true, stage = false, ...real } = {}) {
  const color = color0 ?? '#ff7a1a';
  // Aygıtlar (devices.js): karusel sayfası gibi yerlerde duran bir nesne olarak, 1 birim yükseklikte. Hareketli kullanımı promo() yönetir.
  if (DEVICE_KINDS.includes(kind) && kind !== 'phone') {
    const d = await createDevice({ ...real, kind, color: color0, accent, label, screens, url, fps, stable, stage }), wrap = new THREE.Group(), k = 1 / Math.max(d.height, d.width * 0.8);
    d.root.scale.setScalar(k); d.root.position.y = (-d.height * k) / 2; wrap.add(d.root);
    return { root: wrap, kind, sway: true, setScreen: (i) => d.show({ a: Math.max(0, Math.min(d.pages.length - 1, i)) }), clips: d.clips, flat: false, ground: null, setLift: null, front: 0, real: null };
  }
  // Gerçek malzemeli türler (ve ışık sahnesinde can ile bottle) metre ölçüsünde kurulur. Sahne dışında 1 birime getirilip ortalanır.
  if (REAL_BUILD[kind] && (stage || !LEGACY.includes(kind))) {
    const P = REAL_BUILD[kind]({ color: color0, accent, ink, label, sub, stable, ...real }), root = new THREE.Group();
    const dews = P.dew && real.condensation ? P.dew(real.detail ?? 1) : [];
    for (const d of dews) P.group.add(d);
    root.add(P.group);
    if (!stage) { const k = 1 / Math.max(P.height, P.width * 0.8); P.group.scale.setScalar(k); P.group.position.y = (-P.height * k) / 2; }
    const update = (time) => { for (const d of dews) d.update(time); for (const u of P.updaters ?? []) u(time); };
    return { root, kind, sway: false, setScreen: null, clips: [], flat: false, ground: null, setLift: null, front: 0, update, press: P.press ?? null, real: stage ? withAnyParts(P) : null };
  }
  const root = new THREE.Group();
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); return m; };
  const metal = new THREE.MeshPhysicalMaterial({ color: '#d9dde6', metalness: 1, roughness: 0.22 });
  let setScreen = null, sway = false, flat = false, ground = null, setLift = null;
  const clips = []; // { clip, screen? }: screen verilmişse yalnızca o telefon ekranı görünürken aranır

  // Arka yüz: geçişte ürün dönerken markanın rengi ve logosu (yoksa adı) görünür, boş bir levha değil.
  const backFace = async (w, h, z, r, mat) => {
    const mark = logo ? await loadPicture(logo, { stable, px: 512 }).catch(() => null) : null, q = 1520 / Math.max(w, h);
    const map = canvasTex(Math.round(w * q), Math.round(h * q), (g, W, H) => {
      const c = new THREE.Color(accent), m = Math.min(W, H), light = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b > 0.4, gr = g.createLinearGradient(0, 0, W, H);
      gr.addColorStop(0, accent); gr.addColorStop(1, `#${c.clone().multiplyScalar(0.55).getHexString()}`);
      g.clearRect(0, 0, W, H); g.fillStyle = gr; g.beginPath(); g.roundRect(0, 0, W, H, r * q); g.fill();
      if (mark) { const k = (m * 0.42) / Math.max(mark.width, mark.height); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(W / 2, H / 2, m * 0.33, 0, 7); g.fill(); g.drawImage(mark, W / 2 - (mark.width * k) / 2, H / 2 - (mark.height * k) / 2, mark.width * k, mark.height * k); }
      else if (label) { const px = m * 0.18; g.fillStyle = light ? '#14121c' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${px}px Inter, system-ui, sans-serif`; g.font = `900 ${px * Math.min(1, (m * 0.78) / g.measureText(label).width)}px Inter, system-ui, sans-serif`; g.fillText(label, W / 2, H / 2); }
    }, stable);
    mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ map, transparent: true, ...mat }), 0, 0, z).rotation.y = Math.PI;
  };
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
        const img = await loadPicture(s.image, { stable, px: 1080 }), ar = img.width / img.height, T = 720 / 1520;
        const map = canvasTex(1080, 2280, (g, W, H) => {
          g.fillStyle = s.bg ?? '#0f1226'; g.beginPath(); g.roundRect(0, 0, W, H, 129); g.fill();
          g.save(); g.clip(); g.imageSmoothingQuality = 'high';
          if (s.bar) { // çentiğin payı sayfanın üst rengiyle dolar, sayfa altında başlar (`vithree capture --device phone`)
            const y = Math.round(H * STATUS_BAR);
            g.drawImage(img, 0, 0, img.width, 1, 0, 0, W, y + 1); g.drawImage(img, 0, y, W, W / ar);
          } else { const w = ar > T ? H * ar : W, h = ar > T ? H : W / ar; g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); }
          if (s.chrome !== false) { g.scale(W / 720, W / 720); phoneChrome(g, 720, 1520); }
          g.restore();
        }, stable);
        mats.push(new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
      } else mats.push(new THREE.MeshBasicMaterial({ map: phoneScreen(s, accent, stable), transparent: true, toneMapped: false }));
    }
    const screen = mesh(new THREE.PlaneGeometry(SW, SH), mats[0], 0, 0, 0.0262);
    screen.userData.lint = { kind: 'screen' }; // kendi ışığını verir: denetim onu yanmış saymaz
    // Video ekranında çentik ayrı bir katmandır (video dokusuna çizilemez).
    const chrome = clips.length ? mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: canvasTex(720, 1520, (g, W, H) => { g.clearRect(0, 0, W, H); phoneChrome(g, W, H); }, stable), transparent: true, toneMapped: false }), 0, 0, 0.0268) : null;
    if (chrome) chrome.renderOrder = 1;
    setScreen = (i) => { const k = Math.max(0, Math.min(mats.length - 1, i)); screen.material = mats[k]; if (chrome) chrome.visible = !!list[k].video && list[k].chrome !== false; };
    setScreen(0);
    mesh(new RoundedBoxGeometry(0.16, 0.16, 0.02, 4, 0.04), new THREE.MeshPhysicalMaterial({ color: '#0c0d11', metalness: 0.9, roughness: 0.2 }), -0.12, 0.34, -0.03);
    await backFace(0.47, 0.98, -0.0258, 62 / 1520 * 0.98, { metalness: 0.2, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 });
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
    if (stage) {
      // Işık sahnesinde makrosu çekilir: tırtıllı kenar, pahlı ve içe çekik yüz, saten metal (ayna gibi düz bir disk softbox'ı bembeyaz yansıtır).
      const crown = new THREE.Group(), side = metalMaterial({ color: '#8b8f98', finish: 'satin', roughness: 0.34 }), cap = metalMaterial({ color: '#6d7078', finish: 'brushed', roughness: 0.5, repeat: [4, 1], seed: 15 });
      crown.add(new THREE.Mesh(knurled(0.029, 0.0022, 44, -0.012, 0.012), side), new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0295, 0.0114], [0.0262, 0.0158], [0.0236, 0.0158], [0.0226, 0.0142], [0.0001, 0.0132]]), 72), cap), new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 32), side));
      crown.children[2].position.y = -0.014;
      crown.position.set(0.217, 0.09, zf); crown.rotation.z = -Math.PI / 2;
      root.add(crown);
    } else mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 24), metal, 0.212, 0.09, zf).rotation.z = Math.PI / 2;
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
      await backFace(w * 0.985, h * 0.985, -0.0156, Math.min(w, h) * 0.045, { roughness: 0.4, clearcoat: 0.5 });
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
    await backFace(w * 0.985, h * 0.985, -0.0156, Math.min(w, h) * 0.045, { roughness: 0.4, clearcoat: 0.5 });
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
  const at = (x, y, z) => [x * h, (y - y0) * h, z * h], U = { watch: { face: { at: at(0, 0, 0.36), r: 0.3 * h, az: -14, el: 4 }, crown: { at: at(0.22, 0.09, 0.29), r: 0.13 * h, az: 40, el: 9, exp: 0.95, strip: 0.3 }, strap: { at: at(0, -0.4, 0.12), r: 0.22 * h, az: 20, el: 4 } },
    speaker: { ring: { at: at(0, 0.49, 0), r: 0.3 * h, az: 20, el: 34 }, grille: { at: at(0, -0.02, 0.335), r: 0.26 * h, az: -18, el: 4 } }, phone: { screen: { at: at(0, 0.1, 0.027), r: 0.24 * h, az: -16, el: 3 } }, box: { label: { at: at(0, 0.1, 0.152), r: 0.24 * h, az: -16, el: 3 } } };
  return { ...out, root: wrap, sway: false, flat: false, ground: null, real: withAnyParts({ height: (box.max.y - y0) * h || h, width: uw * h, depth: ud * h, parts: U[kind] ?? {} }) };
}

// ─────────────────────────────────────────── Gerçek malzemeli ürünler (ölçüler metre) ───────────────────────────────────────────

const LEGACY = ['can', 'bottle']; // ışık sahnesi dışında eski (çizgi film) hâlleriyle kalan türler
const V2 = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
const mix1 = (a, b, t) => a + (b - a) * t;
const hexMix = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
/** Kabın camı: aydınlık düzende (bright) kenarı koyu çizilir, yoksa beyaz fonda erir. */
const glassOf = (bright, o) => glassMaterial({ ...o, ...(bright ? { edge: 0.82 } : {}) });
/** Beyaz seramik ve plastik ışığın hepsini geri vermez: açık renkler, sahnede kâğıt gibi yanmasın diye biraz kısılır (koyular aynı kalır). */
const matte = (hex) => { const c = new THREE.Color(hex); return `#${c.multiplyScalar(1 - 0.34 * Math.min(1, Math.max(c.r, c.g, c.b))).getHexString()}`; };
const capColor = (cap, fallback) => (cap == null ? fallback : CAP_METALS[cap] ?? cap);
/** Kapak metali: siyah eloksallıdır, ötekiler fırçalı. */
const capMetal = (cap, o = {}) => metalMaterial({ color: capColor(cap, CAP_METALS.gold), finish: cap === 'black' ? 'anodised' : 'brushed', ...o });

/** `top`, `middle`, `base`: her ürünün kutusundan türetilir; türe özgü yerler bunların üstüne yazılır. */
function withAnyParts(P) {
  // pin: etiketin okunu yazının üstünden geçirmemek için işaret noktası gövdenin kenarına (eksenden bu kadar yana) alınır.
  const { height: H, depth: D } = P, r = Math.max(H, P.width) * 0.3;
  return { ...P, parts: { top: { at: [0, H * 0.97, 0], r, az: 24, el: 16 }, middle: { at: [0, H * 0.5, D / 2], r, az: -16, el: 3 }, base: { at: [0, H * 0.08, D / 2], r: r * 0.85, az: 18, el: 3 }, ...P.parts, ...(P.parts?.label ? { label: { pin: P.width * 0.46, ...P.parts.label } } : {}) } };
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

/** Kesme camın on iki yüzü: önde ve arkada geniş birer yüz (etiketin durduğu), aralarında dar olanlar. Değerler yüz normallerinin açısı. */
const CUT = [0, 40, 65, 90, 115, 140, 180, 220, 245, 270, 295, 320].map((d) => (d * Math.PI) / 180);
/**
 * Kesme cam gövde (kristal flakon). rows: [[iç teğet yarıçapı, y, kaydırma], …], tabandan ağza. kaydırma 0: gövdenin köşeleri; 1: köşeler
 * bir yüzün ortasına döner. Kaydırması farklı iki sıranın arası üçgen yüzlerle örülür (pırlanta kesim). Yüz normalleri düzdür, ama dönel
 * normale biraz yaklaştırılır (pillow): düz bir levha softbox'ı tek parça gri bir karo gibi yansıtır, hafif bombeli yüz ise ışığı geçişli.
 */
function cutGlass(rows, pillow = 0.3) {
  const N = CUT.length, TAU = Math.PI * 2, pos = [], nor = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
  const vert = (row, i) => {
    const [r, y, shift] = row, k = ((i % N) + N) % N, wrap = Math.floor(i / N) * TAU, p0 = CUT[k] + wrap, p1 = (k + 1 < N ? CUT[k + 1] : CUT[0] + TAU) + wrap;
    const th = shift ? p1 : (p0 + p1) / 2, rr = shift ? r : r / Math.cos((p1 - p0) / 2);
    return [Math.sin(th) * rr, y, Math.cos(th) * rr];
  };
  const tri = (A, B, C, flat = false) => {
    a.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]); n.crossVectors(a, b);
    if (n.lengthSq() < 1e-18) return;
    n.normalize();
    const m = [0, 1, 2].map((k) => (A[k] + B[k] + C[k]) / 3), size = Math.sqrt(a.length() * b.length());
    for (const P of [A, B, C]) { pos.push(...P); q.set(P[0], 0, P[2]); if (flat || q.lengthSq() < 1e-12) q.copy(n); else { const c = Math.sqrt(Math.max(0, 1 - n.y * n.y)); q.normalize().multiplyScalar(c); q.y = n.y; q.lerp(n, 1 - pillow); q.x += (0.5 * pillow * (P[0] - m[0])) / size; q.y += (1.3 * pillow * (P[1] - m[1])) / size; q.z += (0.5 * pillow * (P[2] - m[2])) / size; q.normalize(); } nor.push(q.x, q.y, q.z); }
  };
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < N; i++) {
    const lo = rows[j], hi = rows[j + 1], A = vert(lo, i), B = vert(lo, i + 1), C = vert(hi, i), D = vert(hi, i + 1);
    if (!lo[2] === !hi[2]) { tri(A, B, D); tri(A, D, C); } else if (hi[2]) { tri(A, B, C); tri(B, D, C); } else { tri(A, B, D); tri(A, D, C); }
  }
  for (const [row, up] of [[rows[0], false], [rows.at(-1), true]]) for (let i = 0; i < N; i++) { const A = vert(row, i), B = vert(row, i + 1), O = [0, row[1], 0]; if (up) tri(O, A, B, true); else tri(O, B, A, true); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/**
 * Camın üstündeki buğu damlasının suyu. Damla, ardını iletim tamponundan görür; tamponda camın kırdığı görüntü değil sahnenin kendisi
 * vardır. İnce bir su merceği olarak bırakılırsa damlanın içindeki görüntü çevresindeki camınkinden piksellerce kayık kalır: yaldız yazı
 * kemirilmiş, sıvının kenarı tırtıklı ve (yarım ölçekte) bloklu görünür. Bu yüzden damla, altındaki camın kalınlığı, indisi ve rengiyle
 * kırar; kırılma normali de camın normaline çekilir (lens: damlanın kendi merceğinden kalan pay). Damla parlamasıyla okunur.
 */
function dewOnGlass({ thickness, ior = 1.52, tint = null, tintDistance = 0.05, lens = 0.1 }) {
  const m = waterMaterial({ thickness, ior, ...(tint ? { tint, tintDistance } : {}) }), inner = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    inner?.(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vDewBase;\nvoid main() {').replace('#include <defaultnormal_vertex>', /* glsl */ `#include <defaultnormal_vertex>
      vDewBase = vec3(0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        vDewBase = mat3(instanceMatrix) * vDewBase;
      #endif
      vDewBase = normalize(normalMatrix * vDewBase);`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vDewBase;\nvoid main() {')
      .replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment.replace(/vec3 n = (\w+)\( normal, viewMatrix \);/, (_, fn) => `vec3 n = ${fn}( normalize( mix( normalize( vDewBase ), normal, ${lens.toFixed(3)} ) ), viewMatrix );`));
  };
  m.customProgramCacheKey = () => `${key}-dew${lens.toFixed(3)}`;
  return m;
}

/** Dönel yüzeyde buğu: ön taraftaki `arc` radyanlık yay, y0…y1 arası. */
const turnedDew = (rAt, y0, y1, o = {}) => (detail) => [createDroplets({
  // cut: kesme cam gövde (damla yüzün düzlemine oturur) · x: gövdenin ekseni (yan yana iki parçalı ürünlerde)
  place: (a, b) => { const th = (a - 0.5) * (o.arc ?? 4.2), y = mix1(y0, y1, b), tn = o.cut ? CUT.reduce((m, c) => (Math.cos(th - c) > Math.cos(th - m) ? c : m), 0) : th, r = rAt(y) / Math.cos(th - tn); return { position: [(o.x ?? 0) + Math.sin(th) * r, y, Math.cos(th) * r], normal: [Math.sin(tn), 0, Math.cos(tn)] }; },
  count: Math.round((o.count ?? 2600) * detail), seed: o.seed ?? 4, size: o.size ?? [0.00014, 0.0013], bias: 5, runners: o.runners ?? 3, runner: { pace: 0.3, start: [0.5, 0.85], size: (o.size?.[1] ?? 0.0013) * 1.3 }, density: o.density, ...(o.glass ? { material: dewOnGlass(o.glass) } : {}),
})];

/**
 * Berrak buz. Sıvı gibi opak çizilir ve kendi kırılmasını hesaplar (iletimli nesneler birbirini göremez: bardağın camı buzu iletim
 * tamponunda görür). liquidMaterial'ın kutu izlemesinin üstüne şunları ekler:
 *   · su çizgisi: yüzeyin altındaki kısım, kameraya kadar aradaki içkinin içinden görünür (bardağın silindirinde gerçek yol, Beer–Lambert);
 *     buzdan çıkan ışın da yüzeyin altındaysa arkadaki içkiden geçer. Yüzeyin üstü berrak ve ıslaktır; çizgide ince bir menisküs.
 *   · içindeki çatlaklar (ince, eğri tabakalar: ışığı yakalayınca parlar) ve çekirdekte hapsolmuş hava kabarcıkları: bakış ışını buzun
 *     içinde örneklenir, desen küpe yapışıktır (yerel koordinat), tohumdan gelir.
 * Derinliği kameraya doğru çekilir (sıvının ön yüzünün önünde çizilir). vessel: { level, base, radius, absorb: Vector3 } (kap ölçüsünde).
 */
function iceMaterial({ size, toVessel, vessel, seed = 0, tint = '#e9f3f7' }) {
  const m = liquidMaterial({ color: tint, distance: 0.06, ior: 1.31, lens: 0.15, blur: 0.32, gain: 1.15, roughness: 0.035, bounds: { x: size[0] / 2, z: size[2] / 2, y0: -size[1] / 2, y1: size[1] / 2 }, pillow: 0.1 });
  const inner = m.onBeforeCompile, U = { uIceToVessel: { value: toVessel }, uIceVessel: { value: new THREE.Vector4(vessel.level, vessel.base, vessel.radius, seed) }, uIceLiq: { value: vessel.absorb }, uIceSize: { value: new THREE.Vector3(...size) }, uIcePull: { value: 0.075 } };
  m.onBeforeCompile = (shader, renderer) => {
    inner(shader, renderer);
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float uIcePull;\nvoid main() {').replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      { float bd = length(mvPosition.xyz); vec4 bp = projectionMatrix * vec4(mvPosition.xyz * max(0.0, 1.0 - uIcePull * length(modelMatrix[0].xyz) / bd), 1.0); gl_Position.z = bp.z / bp.w * gl_Position.w; }`);
    const emit = 'totalEmissiveRadiance += lcol * (1.0 - lfin) * uLiqGain;', free = 'float lfree = mix(0.06, 1.0, smoothstep(0.5, 0.9, normalize(vLiqN).y));';
    const entry = 'lN = normalize(vLiqN);';
    if (!shader.fragmentShader.includes(emit) || !shader.fragmentShader.includes(free) || !shader.fragmentShader.includes(entry)) throw new Error('Ice: liquidMaterial changed its shader; update iceMaterial in products.js');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', /* glsl */ `uniform mat4 uIceToVessel; uniform vec4 uIceVessel; uniform vec3 uIceLiq, uIceSize;
        float iceHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float iceNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(iceHash(i), iceHash(i + vec3(1, 0, 0)), f.x), mix(iceHash(i + vec3(0, 1, 0)), iceHash(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(iceHash(i + vec3(0, 0, 1)), iceHash(i + vec3(1, 0, 1)), f.x), mix(iceHash(i + vec3(0, 1, 1)), iceHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        // p'den d yönünde içkinin içinde kalınan yol: silindir cidarı, yüzey ya da dip.
        float iceLiquidPath(vec3 p, vec3 d) {
          float t = 0.2;
          if (d.y > 1e-5) t = (uIceVessel.x - p.y) / d.y; else if (d.y < -1e-5) t = (uIceVessel.y - p.y) / d.y;
          float a = dot(d.xz, d.xz), b = dot(p.xz, d.xz), c = dot(p.xz, p.xz) - uIceVessel.z * uIceVessel.z, h = b * b - a * c;
          if (a > 1e-8 && h > 0.0) t = min(t, (-b + sqrt(h)) / a);
          return clamp(t, 0.0, 0.2);
        }
        void main() {`)
      // Erimiş yüzey: giriş normali alçak frekanslı bir gürültüyle dalgalanır; kutunun iç yansımaları düzgün çerçeveler çizmez.
      .replace(entry, /* glsl */ `lN = normalize(vLiqN); { vec3 wq = vLiqPos / uIceSize * 5.0 + uIceVessel.w * 3.7; lN = normalize(lN + 0.2 * (vec3(iceNoise(wq), iceNoise(wq + 17.3), iceNoise(wq + 41.9)) - 0.5) + 0.07 * (vec3(iceNoise(wq * 4.0), iceNoise(wq * 4.0 + 7.1), iceNoise(wq * 4.0 + 23.0)) - 0.5)); }`)
      .replace(emit, /* glsl */ `{
          vec3 ie = (uIceToVessel * vec4(vLiqPos, 1.0)).xyz, ix = (uIceToVessel * vec4(lp, 1.0)).xyz;
          vec3 iv = normalize(mat3(uIceToVessel) * lI), io = normalize(mat3(uIceToVessel) * lout);
          // Arkadaki içki: buzdan yüzeyin altında çıkan ışın bardağın cidarına kadar içkiden geçer.
          if (ix.y < uIceVessel.x) lcol *= exp(-uIceLiq * iceLiquidPath(ix, io));
          // Çatlaklar ve kabarcıklar: giriş–çıkış doğrusunun ince tabakalarla kesişimi (örnekleme yok: örnek aralığı buzda damar damar
          // çizgi bırakır). Küpün yerel uzayı, -0.5…0.5.
          float sheets = 0.0, bubbles = 0.0, sd = uIceVessel.w;
          vec3 ia = vLiqPos / uIceSize, ib = lp / uIceSize;
          for (int k = 0; k < 3; k++) {
            float fk = float(k) + sd * 3.0;
            vec3 pn = normalize(vec3(iceHash(vec3(fk, 1.3, 2.1)), iceHash(vec3(fk, 5.2, 0.7)) * 0.7, iceHash(vec3(fk, 9.4, 4.4))) - vec3(0.5, 0.2, 0.5));
            float po = (iceHash(vec3(fk, 2.2, 8.8)) - 0.5) * 0.5, d0 = dot(ia, pn) - po, d1 = dot(ib, pn) - po;
            if (d0 * d1 < 0.0) {
              // Kırık: kenarı gürültüyle kesilen, içi ipeksi bir tabaka; kenarında ince parlak çizgi.
              vec3 c = mix(ia, ib, d0 / (d0 - d1)); float m = iceNoise(c * 2.6 + fk * 5.0) + 0.16 * iceNoise(c * 11.0 + fk);
              sheets += smoothstep(0.6, 0.64, m) * (0.5 + 1.3 * iceNoise(c * vec3(26.0, 9.0, 26.0) + fk)) + 1.1 * smoothstep(0.018, 0.0, abs(m - 0.615));
            }
          }
          for (int k = 0; k < 4; k++) {
            float fk = float(k), po = mod(fk, 2.0) < 0.5 ? -0.1 : 0.12; vec3 pn = k < 2 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
            float d0 = dot(ia, pn) - po, d1 = dot(ib, pn) - po;
            if (d0 * d1 < 0.0) {
              vec3 c = mix(ia, ib, d0 / (d0 - d1)); vec2 g = vec2(k < 2 ? c.x : c.z, c.y) * vec2(24.0, 15.0) + fk * 3.7 + sd, f = fract(g) - 0.5; float h = iceHash(vec3(floor(g), fk + sd));
              float core = smoothstep(0.34, 0.05, length(c.xz)) * smoothstep(0.44, 0.15, abs(c.y));
              bubbles += core * step(0.66, h) * smoothstep(0.12 + 0.3 * h, 0.05, length(f)) * 2.0;
            }
          }
          vec3 isky = textureLod(envMap, envMapRotation * normalize(vec3(lw.x * 0.4, 1.0, lw.z * 0.4)), roughnessToMip(0.55)).rgb * envMapIntensity;
          isky = isky / (1.0 + isky / 1.6);
          lcol = lcol / (1.0 + lcol / 1.5);                                   // buzun ardındaki softbox: parlak ama patlamaz
          float iveil = clamp(0.16 * sheets + 0.2 * bubbles, 0.0, 0.8);
          lcol = lcol * (1.0 - 0.5 * iveil) + isky * (0.055 * sheets + 0.1 * bubbles) * (0.35 + 0.65 * ltr);
          // Gövde: buz, tepeden ve alttaki içkiden gelen ışığı biraz saçar; karanlık fonun önünde kapkara cam gibi durmaz.
          lcol += isky * mix(vec3(0.02), 0.055 * exp(-uIceLiq * 0.012), smoothstep(0.002, -0.004, ie.y - uIceVessel.x)) * (1.0 - exp(-lpath * 60.0));
          // Öndeki içki ve su çizgisi.
          float ibelow = smoothstep(0.0004, -0.0004, ie.y - uIceVessel.x);
          lcol *= mix(vec3(1.0), exp(-uIceLiq * iceLiquidPath(ie, -iv)), ibelow);
          lcol *= 1.0 - 0.4 * exp(-pow((ie.y - uIceVessel.x + 0.0005) / 0.0007, 2.0));
        }
        ${emit}`)
      .replace(free, /* glsl */ `float lfree = mix(0.1, 1.0, smoothstep(-0.0004, 0.0004, (uIceToVessel * vec4(vLiqPos, 1.0)).y - uIceVessel.x));`);
  };
  m.customProgramCacheKey = () => 'vithree-ice-clear';
  return m;
}

/**
 * Gazlı içkinin kabarcıkları. Üç tür, hepsi tek örneklenmiş ağda ve zamanın saf işlevi:
 *   · diziler: dipteki ve cidardaki çekirdeklenme noktalarından eşit aralıkla kopan, yükseldikçe büyüyüp hızlanan ve hafifçe salınan kabarcıklar;
 *   · cama tutunanlar: iç cidarda duran küçük kabarcıklar; bir kısmı yavaşça büyür, kopar ve yeniden belirir;
 *   · yüzeyde, cidarın dibinde toplanan halka.
 * rAt(y): kabın İÇ yarıçapı · y0, y1: dip ve yüzey.
 */
function fizz({ rAt, y0, y1, detail = 1, color, seed = 6 }) {
  const R = mulberry32(seed), H = y1 - y0, S = [], C = [], T = [], TAU = Math.PI * 2;
  for (let i = 0, n = Math.round(11 * detail) + 3; i < n; i++) {
    const wall = R() < 0.45, th = R() * TAU, ys = wall ? y0 + H * 0.6 * R() : y0, rr = wall ? rAt(ys) - 0.0006 : rAt(y0) * 0.85 * Math.sqrt(R()), v = 0.028 + 0.03 * R(), every = 0.14 + 0.22 * R();
    S.push({ x: Math.sin(th) * rr, z: Math.cos(th) * rr, ys, v, every, n: Math.ceil((y1 - ys) / v / every) + 1, ph: R() * 9, r: 0.00022 + 0.00028 * R(), f: 5 + 6 * R(), p: R() * TAU });
  }
  for (let i = 0, n = Math.round(150 * detail); i < n; i++) { const y = y0 + H * (0.02 + 0.96 * R()), th = R() * TAU; C.push({ th, y, r: 0.00014 + 0.00042 * R() ** 2, life: R() < 0.3 ? 2.5 + 5 * R() : 0, ph: R() }); }
  for (let i = 0, n = Math.round(70 * detail); i < n; i++) T.push({ th: R() * TAU, r: 0.00016 + 0.0004 * R() ** 2, in: R() * 0.0011, ph: R() * TAU });
  const count = S.reduce((a, q) => a + q.n, 0) + C.length + T.length;
  // Kabarcık: içi hava (indis < 1), kenarı parlak; karanlık fonda da seçilsin diye kendi renginde hafifçe ışır.
  const mesh = createBubbles({ bounds: { x: rAt(y1), z: rAt(y1), y0, y1 }, count, seed, material: liquidMaterial({ color, distance: 0.01, thickness: 0.001, ior: 0.75, lens: 1, blur: 0.02, gain: 1.7, roughness: 0.04, emissive: color, emissiveIntensity: 0.1 }) }), M = new THREE.Matrix4();
  const put = (i, x, y, z, r) => { const q = Math.hypot(x, z), lim = Math.max(1e-5, rAt(y) - r), k = q > lim ? lim / q : 1; M.makeScale(r, r, r).setPosition(x * k, y, z * k); mesh.setMatrixAt(i, M); };
  mesh.update = (time) => {
    let i = 0;
    for (const q of S) for (let j = 0; j < q.n; j++) {
      const age = (((time + q.ph + j * q.every) % (q.n * q.every)) + q.n * q.every) % (q.n * q.every), y = q.ys + q.v * age * (1 + 0.35 * age), u = (y - q.ys) / (y1 - q.ys), w = 0.0012 * u;
      put(i++, q.x + w * Math.sin(age * q.f + q.p + j), Math.min(y, y1), q.z + w * Math.cos(age * q.f * 0.8 + q.p + j * 2), y < y1 ? q.r * (0.7 + 1.1 * u) * Math.min(1, age / 0.08) : 0);
    }
    for (const c of C) { const u = c.life ? (((time / c.life + c.ph) % 1) + 1) % 1 : 1, r = c.r * (c.life ? (u < 0.92 ? 0.35 + 0.65 * (u / 0.92) : 0) : 1), q = rAt(c.y) - r * 0.6; put(i++, Math.sin(c.th) * q, c.y, Math.cos(c.th) * q, r); }
    for (const t of T) { const r = t.r * (0.9 + 0.1 * Math.sin(time * 1.7 + t.ph)), q = rAt(y1) - r * 0.7 - t.in; put(i++, Math.sin(t.th) * q, y1 - r * 0.25, Math.cos(t.th) * q, r); }
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.update(0);
  return mesh;
}

const REAL_BUILD = {
  // Parfüm: kalın tabanlı pahlı cam flakon, içinde sıvı; fırçalı metal kapak, tırtıllı bilezik, camın içinde yaldız ad.
  perfume({ bright = false, color, liquid, glass, cap, label, sub, fill = 0.82, font = (px) => `900 ${px}px Inter`, font2 = (px) => `700 ${px}px Inter`, ink }) {
    const tint = glass && glass !== true ? { tint: glass, tintDistance: 0.03 } : {}, liq = liquid ?? color ?? '#f4b352';
    const bottle = createVessel({ glass: glassOf(bright, { thickness: 0.006, ior: 1.52, dispersion: 0, ...tint }), pillow: 0.3, fill, liquid: { color: liq, distance: 0.04, lens: 0.5, gain: 1.3, blur: 0, edge: 5 } });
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
      parts: { cap: { at: [0, H + 0.019, R * 0.6], r: 0.021, az: 32, el: 6, exp: 0.7, strip: 0.5 }, label: { at: [0, 0.036, D], r: 0.02, az: -16, el: 2 }, liquid: { at: [0.006, 0.05, D], r: 0.027, az: 22, el: 1 }, glass: { at: [W, 0.052, D], r: 0.022, az: 50, el: 5 } },
      dew: (detail) => [
        createDroplets({ place: (a, b) => bottle.surface(mix1(f1, f0, a), 0.04 + 0.95 * b), count: Math.round(3200 * detail), seed: 4, size: [0.0001, 0.001], bias: 6, density: onLabel, runners: 4, runner: { pace: 0.3, start: [0.5, 0.85], size: 0.0015 }, material: dewOnGlass({ thickness: 0.006, ...tint }) }),
        createDroplets({ place: (a, b) => bottle.surface(a < 0.5 ? mix1(f0, bottle.faces.right[0], a * 2) : mix1(bottle.faces.left[1], f1, (a - 0.5) * 2), 0.04 + 0.95 * b), count: Math.round(700 * detail), seed: 9, size: [0.00012, 0.001], bias: 5, material: dewOnGlass({ thickness: 0.006, ...tint }) }),
      ],
    };
  },

  // Bardak: kalın tabanlı içki bardağı; içinde sıvı, buz ve (istenirse) yükselen kabarcıklar.
  tumbler({ bright = false, color, liquid, glass, fill = 0.56, ice = true, bubbles = false, detail = 1 }) {
    const liq = liquid ?? color ?? '#c8731a', H = 0.088, wall = 0.0028, base = 0.015, g = new THREE.Group(), updaters = [];
    const outer = [[0.031, 0], [0.0348, 0.0012], [0.0362, 0.005], [0.0405, H]];
    const V = turnedVessel({ outer, wall, base, fill, open: true, top: H - 0.01, glass: glassOf(bright, { thickness: 0.007, ior: 1.52, ...(glass && glass !== true ? { tint: glass, tintDistance: 0.04 } : {}) }), liquid: liquidMaterial({ color: liq, distance: 0.085, thickness: 0.07, lens: 0.8, blur: 0.16, gain: 1.25, edge: 3, ...body(liq) }) });
    if (V.liquid) g.add(V.liquid);
    const n = ice === true ? 3 : Math.max(0, Math.min(5, Number(ice) || 0)), R = mulberry32(31), iceAt = [0, V.level, 0];
    if (n && V.liquid) {
      // Buz: berrak küpler, yüzer (onda biri yüzeyin üstünde), her biri kendi eğiminde; içki cidarla aralarını doldurur.
      const k = (v) => -Math.log(Math.max(1e-4, v)) / 0.085, lc = new THREE.Color(liq), vessel = { level: V.level, base, radius: V.inner.x / 0.66, absorb: new THREE.Vector3(k(lc.r), k(lc.g), k(lc.b)) }, s = 0.0245;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.5 + R() * 0.7, rr = n > 1 ? 0.0155 + R() * 0.003 : 0, size = [s * (0.94 + R() * 0.14), s * (0.84 + R() * 0.16), s * (0.92 + R() * 0.16)], m = new THREE.Mesh(new RoundedBoxGeometry(size[0], size[1], size[2], 5, s * 0.11));
        m.position.set(Math.sin(a) * rr, V.level - size[1] * (0.34 + 0.08 * R()), Math.cos(a) * rr); m.rotation.set(R() * 0.5 - 0.25, R() * 3, R() * 0.5 - 0.25);
        m.updateMatrix();
        m.material = iceMaterial({ size, toVessel: m.matrix.clone(), vessel, seed: i + 1 });
        g.add(m);
        if (!i) iceAt.splice(0, 3, m.position.x, V.level + 0.003, m.position.z);
      }
    }
    if (bubbles && V.liquid) { const b = fizz({ rAt: (y) => V.rAt(y) - wall - 0.0003, y0: base + 0.0006, y1: V.level - 0.0004, detail, color: hexMix(liq, '#ffffff', 0.6) }); g.add(b); updaters.push(b.update); }
    g.add(V.glass);
    return {
      group: g, height: H, width: 0.081, depth: 0.081, liquid: liq, updaters,
      parts: { rim: { at: [0, H, 0.03], r: 0.03, az: 26, el: 16, exp: 0.7, strip: 0.3 }, ice: { at: iceAt, r: 0.03, az: -20, el: 20, exp: 0.85, strip: 0.3 }, liquid: { at: [0, mix1(base, V.level, 0.55), 0.038], r: 0.03, az: 18, el: 2 } },
      dew: turnedDew(V.rAt, 0.02, H - 0.006, { count: 2200, seed: 7, glass: { thickness: 0.007, ...(glass && glass !== true ? { tint: glass, tintDistance: 0.04 } : {}) } }),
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
    return { group: g, height: y0 + CH, width: 2 * RL, depth: 2 * RL, parts: { lid: { at: [0, y0 + CH, RL * 0.5], r: 0.03, az: 24, el: 20, exp: 0.26, strip: 0.08 }, label: { at: [0, 0.018, R], r: 0.024, az: -14, el: 3 } }, dew: turnedDew(() => R, 0.004, Hb - 0.004, { count: 1500, seed: 3, size: [0.00012, 0.001] }) };
  },

  // Şişe (ışık sahnesinde): renkli gerçek cam, içinde sıvı, kâğıt etiket ve metal kapak. color: camın rengi.
  bottle({ bright = false, color, liquid, glass, cap, accent, ink, label, sub, stable, fill = 0.86, font, font2 }) {
    const tint = glass && glass !== true ? glass : color ?? '#6b3f12', liq = liquid ?? '#e9a521', H = 0.2, wall = 0.003, g = new THREE.Group();
    const outer = [[0.026, 0], [0.0292, 0.0022], [0.03, 0.01], [0.03, 0.104], [0.0288, 0.118], [0.0235, 0.136], [0.0168, 0.154], [0.0136, 0.172], [0.013, 0.19], [0.0143, 0.193], [0.0143, 0.198], [0.012, H]];
    const V = turnedVessel({ outer, wall, base: 0.006, fill, top: 0.172, glass: glassOf(bright, { thickness: 0.007, ior: 1.52, tint, tintDistance: 0.02 }), liquid: liquidMaterial({ color: liq, distance: 0.05, thickness: 0.054, lens: 0.85, blur: 0.03, gain: 1.2, edge: 3, ...body(liq) }) });
    if (V.liquid) g.add(V.liquid);
    g.add(V.glass);
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.0303, 0.0303, 0.062, 96, 1, true), new THREE.MeshPhysicalMaterial({ map: wrapLabel({ color: '#ddd5c4', accent: accent ?? '#c9a45c', ink: ink ?? '#1f1d2b', label, sub, stable, font, font2, maxW: 0.27, h: 668 }), roughness: 0.62 }));
    paper.position.y = 0.062; paper.rotation.y = -Math.PI / 2; // etiketin ön yazısı +z'ye baksın
    const crown = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(0.0152, 0.0072, 0.0018)), 96), capMetal(cap ?? accent, { repeat: [4, 1], seed: 9 }));
    crown.position.y = H - 0.005;
    g.add(paper, crown, new THREE.Mesh(knurled(0.0154, 0.0005, 21, H - 0.0062, H - 0.0036), capMetal(cap ?? accent, { seed: 9 })));
    return {
      group: g, height: H + 0.0022, width: 0.06, depth: 0.06, liquid: liq,
      parts: { cap: { at: [0, H, 0.012], r: 0.022, az: 28, el: 10, exp: 0.4, strip: 0.2 }, neck: { at: [0, 0.15, 0.018], r: 0.034, az: 30, el: 3 }, label: { at: [0, 0.062, 0.03], r: 0.036, az: -16, el: 2 }, liquid: { at: [0, 0.118, 0.028], r: 0.03, az: 20, el: 1 } },
      dew: (detail) => [...turnedDew(V.rAt, 0.1, 0.186, { count: 1700, seed: 4, glass: { thickness: 0.007, tint, tintDistance: 0.02 } })(detail), ...turnedDew(V.rAt, 0.006, 0.03, { count: 500, seed: 8, runners: 0, glass: { thickness: 0.007, tint, tintDistance: 0.02 } })(detail)],
    };
  },

  // Kutu içecek (ışık sahnesinde): baskılı alüminyum gövde, tornalı metal üst ve alt, açma halkası.
  can({ color, accent, ink, label, sub, stable, font, font2 }) {
    const R = 0.033, H = 0.1225, g = new THREE.Group(), alu = metalMaterial({ color: '#dfe3ea', finish: 'brushed', repeat: [6, 2], seed: 3 }), y0 = 0.011, y1 = 0.108;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, y1 - y0, 96, 1, true), new THREE.MeshPhysicalMaterial({ map: wrapLabel({ color: color ?? '#ff7a1a', accent, ink, label, sub, stable, font, font2, maxW: 0.27, h: 960 }), metalness: 0.5, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.16 }));
    body.position.y = (y0 + y1) / 2; body.rotation.y = -Math.PI / 2;
    g.add(body, new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0.003], [0.021, 0.003], [0.0235, 0], [0.026, 0.0006], [R, y0]]), 96), alu),
      new THREE.Mesh(new THREE.LatheGeometry(V2([[R, y1], [0.0318, 0.1135], [0.0272, 0.1198], [0.0272, H - 0.0008], [0.0266, H], [0.026, H - 0.0008], [0.0254, H - 0.005], [0.0247, H - 0.0062], [0.0236, H - 0.0062], [0.0229, H - 0.0044], [0.0001, H - 0.0044]]), 96), alu));
    // Açma halkası: parmak deliği, perçin ve altındaki açılma çizgisi.
    const tabMat = metalMaterial({ color: '#d5d9e0', finish: 'satin', roughness: 0.3 }), yl = H - 0.0044, sh = new THREE.Shape(), tw = 0.0062, t0 = -0.0065, t1 = 0.0155;
    sh.moveTo(-tw * 0.72, t0); sh.quadraticCurveTo(0, t0 - 0.0028, tw * 0.72, t0); sh.bezierCurveTo(tw * 1.05, t0 + 0.004, tw, t1 - 0.008, tw * 0.94, t1 - 0.0046); sh.bezierCurveTo(tw * 0.86, t1 + 0.0004, -tw * 0.86, t1 + 0.0004, -tw * 0.94, t1 - 0.0046); sh.bezierCurveTo(-tw, t1 - 0.008, -tw * 1.05, t0 + 0.004, -tw * 0.72, t0);
    const eye = new THREE.Path(); eye.absellipse(0, 0.0094, 0.0039, 0.0036, 0, Math.PI * 2, true); sh.holes.push(eye);
    const tab = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.0007, bevelEnabled: true, bevelThickness: 0.00035, bevelSize: 0.00035, bevelSegments: 4, curveSegments: 28 }), tabMat);
    tab.rotation.x = Math.PI / 2; tab.position.set(0, yl + 0.0019, 0);
    const rivet = new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0026, 0], [0.0026, 0.0021], [0.0021, 0.0026], [0.0001, 0.0026]]), 40), tabMat); rivet.position.y = yl;
    const score = new THREE.Mesh(new THREE.TorusGeometry(0.0082, 0.00022, 8, 72), tabMat); score.rotation.x = Math.PI / 2; score.scale.set(1, 0.92, 1); score.position.set(0, yl + 0.0001, -0.0112);
    g.add(tab, rivet, score);
    return { group: g, height: H, width: 2 * R, depth: 2 * R, parts: { tab: { at: [0, H, 0.006], r: 0.029, az: 24, el: 30, exp: 0.18, strip: 0.06 }, label: { at: [0, 0.06, R], r: 0.04, az: -16, el: 2 } }, dew: turnedDew(() => R, y0 + 0.002, y1 - 0.002, { count: 1500, seed: 4, size: [0.0003, 0.0021], bias: 3.4 }) };
  },
  // Flakon: kesme cam (on iki yüz, omuzda ve dipte üçgen fasetler), içinde açık renkli sıvı; metal bilezik ve püskürtme başlığı.
  // Yazı geniş ön yüzün ardında, camın içinde durur; altında ve üstünde ince yaldız çizgiler. press(k): başlık k kadar (0…1) basılır.
  flacon({ bright = false, color, liquid, glass, cap, label, sub, ink, fill = 0.8, font = (px) => `900 ${px}px Inter`, font2 = (px) => `700 ${px}px Inter` }) {
    const liq = liquid ?? color ?? '#f3b9c4', H = 0.066, wall = 0.003, RA = 0.0296, base = 0.009, g = new THREE.Group(), tint = glass && glass !== true ? { tint: glass, tintDistance: 0.04 } : {};
    const body0 = new THREE.Mesh(cutGlass([[0.0185, 0, 1], [0.0215, 0.0016, 1], [RA, 0.0125, 0], [RA, 0.0365, 0], [0.0218, 0.0508, 1], [0.0098, 0.0592, 0], [0.0092, H, 0]]), glassOf(bright, { thickness: 0.006, ior: 1.52, ...tint }));
    body0.renderOrder = 1;
    // Sıvı: cidarın içinde dönel bir hacim; düzeyi en çok omzun başına kadar.
    const y1 = mix1(base, 0.0405, fill), rL = (y) => (y < 0.0365 ? RA : mix1(RA, 0.0218, (y - 0.0365) / 0.0143)) - wall, L = [[0.0001, base], [rL(base) - 0.006, base], [rL(base) - 0.0018, base + 0.0014], [rL(base), base + 0.005]];
    for (let i = 1; i <= 10; i++) { const y = mix1(base + 0.005, y1, i / 10); if (y1 > base + 0.006) L.push([rL(y), y]); }
    L.push([rL(y1), y1 + 0.0008], [rL(y1) - 0.0008, y1 + 0.0003], [rL(y1) * 0.6, y1], [0.0001, y1]);
    if (fill > 0) g.add(new THREE.Mesh(new THREE.LatheGeometry(V2(L), 96), liquidMaterial({ color: liq, distance: 0.06, thickness: 0.05, lens: 0.75, blur: 0.12, gain: 1.25, edge: 3, specularIntensity: 0.3, ...body(liq) })));
    g.add(body0);
    const metal = capColor(cap, CAP_METALS.rose), polished = metalMaterial({ color: hexMix(metal, '#ffffff', 0.25), finish: 'polished' }), yc = H - 0.002, ya = H + 0.0095, AR = 0.0082, AH = 0.0105, head = new THREE.Group();
    const at = (m, y) => { m.position.y = y; return m; };
    g.add(at(new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(0.0112, 0.0065, 0.0012)), 96), capMetal(cap ?? 'rose', { repeat: [5, 1], seed: 4 })), yc),
      new THREE.Mesh(knurled(0.0098, 0.0004, 44, H + 0.0045, H + 0.0072), polished),
      at(new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 48), polished), H + 0.0085), head);
    const disc = at(new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0], [AR - 0.0035, 0]]), 64), polished), ya + AH - 0.00045), yn = ya + AH * 0.56;
    // Püskürtme ağzı: başlığın önünde küçük bir halka ve koyu delik.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0016, 0.00045, 10, 32), polished), hole = new THREE.Mesh(new THREE.CircleGeometry(0.0012, 24), new THREE.MeshStandardMaterial({ color: '#0c0a0a', roughness: 0.6 }));
    ring.position.set(0, yn, AR + 0.0001); hole.position.set(0, yn, AR + 0.00025);
    head.add(at(new THREE.Mesh(new THREE.LatheGeometry(V2([...capProfile(AR, AH, 0.0014).slice(0, -1), [AR - 0.003, AH], [AR - 0.0034, AH - 0.0005], [0.0001, AH - 0.0005]]), 96), capMetal(cap ?? 'rose', { repeat: [4, 1.4], seed: 12 })), ya), disc, ring, hole);
    const foil = { color: ink ?? hexMix(metal, '#ffffff', 0.45) }, zf = RA - 0.0005, wmax = 0.0184;
    if (label) { const m = foilLabel(String(label), { font: font(150), size: 0.0068, letterSpacing: 0.22, ...foil }); m.scale.setScalar(Math.min(1, wmax / m.userData.width)); m.position.set(0.0068 * 0.11 * m.scale.x, 0.0268, zf); g.add(m); }
    if (sub) { const m = foilLabel(String(sub).toUpperCase(), { font: font2(90), size: 0.0027, letterSpacing: 0.1, ...foil }); m.scale.setScalar(Math.min(1, wmax / m.userData.width)); m.position.set(0.0027 * 0.05 * m.scale.x, 0.0207, zf); g.add(m); }
    const hair = new THREE.MeshPhysicalMaterial({ color: foil.color, metalness: 0.4, roughness: 0.5 });
    for (const y of [0.0338, 0.0174]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.0165, 0.00028), hair); m.position.set(0, y, zf); g.add(m); }
    return {
      group: g, height: ya + AH, width: 0.061, depth: 0.061, liquid: liq, press: (k) => { head.position.y = -0.0021 * k; }, spray: { at: [0, yn, AR + 0.0004], dir: [0, 0.04, 1] },
      parts: { atomiser: { at: [0, yn, AR], r: 0.017, az: 26, el: 8, exp: 0.6 }, collar: { at: [0, H + 0.003, 0.011], r: 0.02, az: -28, el: 10, exp: 0.6 }, label: { at: [0, 0.026, 0.0282], r: 0.019, az: -9, el: 2 }, liquid: { at: [0.004, 0.028, 0.028], r: 0.03, az: 20, el: 1 }, facets: { at: [0.014, 0.041, 0.02], r: 0.023, az: 32, el: 7, exp: 0.62, strip: 0.3, env: [16, -2] } },
      dew: turnedDew(() => RA, 0.0145, 0.0355, { count: 2000, seed: 5, cut: true, arc: 3.6, glass: { thickness: 0.006, ...tint } }),
    };
  },

  // Ruj: lake gövde, içinden yükselen metal kovan ve eğik kesimli ruj; kapağı yanında durur. Ruj aralıktır; ilk iki saniyede dönerek tam çıkar.
  lipstick({ color, shade, cap, label, ink, twist = 1, font = (px) => `900 ${px}px Inter` }) {
    const bodyCol = color ?? '#15131a', tone = shade ?? '#b3122d', g = new THREE.Group(), tube = new THREE.Group(), R = 0.0098, HB = 0.036, RS = 0.0084, RB = 0.0066, tw = Math.min(1, Math.max(0, twist)), x0 = -0.013;
    const lac = lacquerMaterial({ color: bodyCol, roughness: 0.38, clearcoatRoughness: 0.04 }), gold = capMetal(cap, { repeat: [5, 2], seed: 6 }), polished = metalMaterial({ color: hexMix(capColor(cap, CAP_METALS.gold), '#ffffff', 0.25), finish: 'polished' });
    tube.add(new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(R, HB, 0.0012)), 96), lac));
    const band = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(R + 0.0002, 0.0032, 0.0006)), 96), polished); band.position.y = HB - 0.0006;
    // Kovan ve ruj birlikte yükselir (twist: 0 içeride, 1 tam dışarıda).
    const inner = new THREE.Group(), sleeve = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(RS, 0.03, 0.0008)), 96), gold);
    sleeve.position.y = HB - 0.016;
    // Ruj: yuvarlatılmış silindir; tepe, bir yana doğru eğik kesilir (klasik "damla" uç).
    const BH = 0.021, pts = [[0.0001, 0], [RB, 0], [RB, BH - 0.0022]];
    for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; pts.push([RB - 0.0022 + 0.0022 * Math.cos(a), BH - 0.0022 + 0.0022 * Math.sin(a)]); }
    pts.push([0.0001, BH]);
    const bg = new THREE.LatheGeometry(V2(pts), 72), bp = bg.attributes.position;
    for (let i = 0; i < bp.count; i++) { const y = bp.getY(i), t = Math.max(0, (y - BH * 0.42) / (BH * 0.58)); bp.setY(i, y - t * t * (bp.getX(i) + RB) * 0.62); }
    bg.computeVertexNormals();
    const bullet = new THREE.Mesh(bg, new THREE.MeshPhysicalMaterial({ color: tone, roughness: 0.34, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(hexMix(tone, '#ffffff', 0.4)), clearcoat: 0.25, clearcoatRoughness: 0.3 }));
    bullet.position.y = HB + 0.012;
    inner.add(sleeve, bullet);
    tube.add(band, inner);
    tube.position.x = x0;
    // Kapak: gövdeyle aynı lake, yanında ayakta.
    const lid = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(R + 0.0006, 0.041, 0.0013)), 96), lac), xc = 0.017;
    lid.position.set(xc, 0, 0.004);
    const lidBand = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(R + 0.0008, 0.0026, 0.0005)), 96), polished); lidBand.position.set(xc, 0.0004, 0.004);
    g.add(tube, lid, lidBand);
    if (label) { const m = curvedLabel(String(label), { radius: R + 0.0008, y: 0.024, maxArc: 1.5, font: font(150), size: 0.0034, letterSpacing: 0.3, color: ink ?? hexMix(capColor(cap, CAP_METALS.gold), '#ffffff', 0.2) }); m.position.x = xc; m.position.z = 0.004; g.add(m); }
    const top = HB + 0.012 + BH - 0.036 * (1 - tw);
    return {
      group: g, height: Math.max(top, 0.041), width: 0.052, depth: 0.024, updaters: [(time) => { const u = Math.min(1, Math.max(0, (time + 0.5) / 2.2)), e = 0.45 + 0.55 * u * u * (3 - 2 * u); inner.position.y = -0.036 * (1 - e * tw); inner.rotation.y = (1 - e) * -2.2; }],
      parts: { bullet: { at: [x0, top - 0.008, RB], r: 0.016, az: 24, el: 8 }, sleeve: { at: [x0, HB + 0.006, RS], r: 0.016, az: -26, el: 6, exp: 0.6 }, cap: { at: [xc, 0.03, 0.014], r: 0.022, az: 20, el: 6, exp: 0.6, strip: 0.3 }, label: { at: [xc, 0.025, 0.0145], r: 0.016, az: 8, el: 2, exp: 0.7, pin: R + 0.0006 } },
    };
  },

  // Serum: damlalıklı cam şişe. Damlalık (kauçuk başlık, bilezik, içinde serum olan cam pipet) şişenin üstünde asılı durur;
  // pipetin ucunda bir damla yavaşça büyür.
  serum({ bright = false, color, liquid, glass, cap, label, sub, ink, fill = 0.72, font = (px) => `900 ${px}px Inter`, font2 = (px) => `700 ${px}px Inter` }) {
    const liq = liquid ?? color ?? '#e9a93a', g = new THREE.Group(), R = 0.019, H = 0.068, wall = 0.0024, tint = glass && glass !== true ? { tint: glass, tintDistance: 0.03 } : {};
    const outer = [[0.016, 0], [0.0183, 0.001], [R, 0.004], [R, 0.047], [0.0178, 0.0525], [0.0118, 0.0585], [0.0088, 0.061], [0.0088, H]];
    const V = turnedVessel({ outer, wall, base: 0.005, fill, top: 0.05, glass: glassOf(bright, { thickness: 0.005, ior: 1.52, ...tint }), liquid: liquidMaterial({ color: liq, distance: 0.05, thickness: 0.03, lens: 0.55, blur: 0.14, gain: 1.4, edge: 3, ...body(liq) }) });
    if (V.liquid) g.add(V.liquid);
    g.add(V.glass);
    // Ağızdaki vida dişi (damlalık çıkınca görünür).
    for (const y of [H - 0.0052, H - 0.0032, H - 0.0012]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.0088, 0.00045, 8, 64), V.glass.material); t.rotation.x = Math.PI / 2; t.position.y = y; t.renderOrder = 1; g.add(t); }
    const foil = { color: ink ?? '#f4ead8' };
    if (label) g.add(curvedLabel(String(label), { radius: R - 0.0004, y: 0.029, maxArc: 1.08, font: font(150), size: 0.0052, letterSpacing: 0.2, ...foil }));
    if (sub) g.add(curvedLabel(String(sub).toUpperCase(), { radius: R - 0.0004, y: 0.0232, maxArc: 1.0, font: font2(90), size: 0.0018, letterSpacing: 0.3, ...foil }));
    // Damlalık
    const D = new THREE.Group(), tipY = H + 0.0075, PL = 0.038, PR = 0.0031, yc = tipY + PL, capCol = capColor(cap, CAP_METALS.black);
    const pipe = new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0], [0.0012, 0], [0.0021, 0.0035], [PR, 0.009], [PR, PL]]), 48), glassMaterial({ thickness: 0.0016, ior: 1.5 }));
    pipe.position.y = tipY; pipe.renderOrder = 1;
    const inPipe = new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0.0006], [0.0008, 0.0006], [0.0015, 0.0038], [PR - 0.0009, 0.0092], [PR - 0.0009, PL * 0.58], [0.0001, PL * 0.58]]), 32), liquidMaterial({ color: liq, distance: 0.012, thickness: 0.005, lens: 0.9, blur: 0.02, gain: 1.4, ...body(liq) }));
    inPipe.position.y = tipY;
    const collar = new THREE.Mesh(new THREE.LatheGeometry(V2(capProfile(0.0105, 0.0115, 0.0012)), 96), cap && cap !== 'black' ? capMetal(cap, { repeat: [5, 1.5], seed: 8 }) : lacquerMaterial({ color: capCol, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.25 }));
    collar.position.y = yc;
    const ribs = new THREE.Mesh(knurled(0.0106, 0.00045, 36, yc + 0.0012, yc + 0.0102), collar.material);
    // Kauçuk başlık: mat, hafif kadifemsi.
    const bulbPts = [[0.0062, 0], [0.0068, 0.002], [0.0072, 0.008], [0.0068, 0.014], [0.0052, 0.0185], [0.0026, 0.0207], [0.0001, 0.0212]];
    const bulb = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2(bulbPts)).getPoints(40), 64), new THREE.MeshPhysicalMaterial({ color: hexMix(capCol, '#2a2a2e', 0.5), roughness: 0.78, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color('#8a8a92') }));
    bulb.position.y = yc + 0.0112;
    // Damla: pipetin ucunda asılı; büyür, kopmaya yaklaşınca uzar, sonra yeniden küçük başlar (2,4 sn'lik döngü).
    const dropPts = [[0.0001, 0], [0.0009, 0.0002], [0.00165, 0.0012], [0.0017, 0.0022], [0.0012, 0.0034], [0.0007, 0.0043], [0.0005, 0.005]];
    const drop = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2(dropPts)).getPoints(24), 32), liquidMaterial({ color: liq, distance: 0.012, thickness: 0.003, lens: 1, blur: 0.02, gain: 1.5, roughness: 0.03, ...body(liq) }));
    D.add(inPipe, pipe, collar, ribs, bulb, drop);
    g.add(D);
    const top = yc + 0.0112 + 0.0212;
    return {
      group: g, height: top, width: 2 * R, depth: 2 * R, liquid: liq,
      updaters: [(time) => { const u = ((time / 2.4) % 1 + 1) % 1, s = 0.55 + 0.5 * Math.min(1, u / 0.85), l = 1 + 0.5 * Math.max(0, (u - 0.7) / 0.3) ** 2; drop.scale.set(s, s * l, s); drop.position.y = tipY - 0.0049 * s * l; }],
      parts: { dropper: { at: [0, yc + 0.016, 0.007], r: 0.022, az: 24, el: 6, exp: 0.9 }, pipette: { at: [0, tipY + 0.018, PR], r: 0.021, az: -22, el: 3 }, drop: { at: [0, tipY - 0.001, 0.002], r: 0.014, az: 18, el: 2 }, label: { at: [0, 0.027, R], r: 0.021, az: -8, el: 2 }, liquid: { at: [0.004, 0.034, R], r: 0.026, az: 22, el: 1 } },
      dew: turnedDew(V.rAt, 0.006, 0.047, { count: 1500, seed: 6, glass: { thickness: 0.005, ...tint } }),
    };
  },

  // Şarap: koyu camdan şişe, boynunda metal folyo kapsül, kâğıt etiket; yanında içi dolu saplı kadeh.
  wine({ bright = false, color, liquid, glass, cap, accent, ink, label, sub, stable, fill = 0.42, font = (px) => `900 ${px}px Inter`, font2 = (px) => `700 ${px}px Inter` }) {
    const tint = color ?? '#1f3a1e', liq = liquid ?? '#8c1230', g = new THREE.Group(), B = new THREE.Group(), H = 0.3, wall = 0.0032, RB = 0.0375, withGlass = glass !== false, xb = withGlass ? -0.034 : 0, xg = 0.05;
    const outer = [[0.031, 0], [0.036, 0.002], [RB, 0.008], [RB, 0.178], [0.0355, 0.192], [0.027, 0.208], [0.0175, 0.222], [0.0142, 0.236], [0.0138, 0.286], [0.0152, 0.289], [0.0152, 0.296], [0.0135, H]];
    const VB = turnedVessel({ outer, wall, base: 0.012, fill: 0.92, top: 0.24, glass: glassOf(bright, { thickness: 0.008, ior: 1.52, tint, tintDistance: 0.012 }), liquid: liquidMaterial({ color: liq, distance: 0.02, thickness: 0.066, lens: 0.85, blur: 0.04, gain: 1.1, edge: 3, ...body(liq) }) });
    if (VB.liquid) B.add(VB.liquid);
    B.add(VB.glass);
    // Kapsül: boynu saran saten metal folyo; altında ince bir bilezik çizgisi, tepesinde kabartma halka.
    const capCol = capColor(cap, '#7a1626'), foilMat = metalMaterial({ color: capCol, finish: 'satin', roughness: 0.36 }), y0 = 0.238;
    const capsule = new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0148, y0], [0.0146, 0.285], [0.016, 0.2885], [0.016, 0.2968], [0.0146, H + 0.0012], [0.0001, H + 0.0012]]), 96), foilMat);
    const stripe = new THREE.Mesh(new THREE.LatheGeometry(V2([[0.01495, y0 + 0.006], [0.0149, y0 + 0.0085]]), 96), metalMaterial({ color: hexMix(capColor(accent, CAP_METALS.gold), '#ffffff', 0.1), finish: 'polished', roughness: 0.2 }));
    B.add(capsule, stripe);
    // Etiket: krem kâğıt, ince çerçeve, serifli ad, altında tür ve küçük bir arma çizgisi.
    const paperCol = '#efe7d6', inkCol = ink ?? '#231a16', gold = capColor(accent, '#b08a3c'), LW = 1100, LH = 900, arc = 1.9, lh = 0.092;
    const map = canvasTex(LW, LH, (c, W, Hh) => {
      c.fillStyle = paperCol; c.fillRect(0, 0, W, Hh);
      c.strokeStyle = gold; c.lineWidth = 6; c.strokeRect(46, 46, W - 92, Hh - 92); c.lineWidth = 2; c.strokeRect(62, 62, W - 124, Hh - 124);
      c.fillStyle = capCol; c.beginPath(); c.arc(W / 2, 205, 62, 0, 7); c.fill();
      c.fillStyle = paperCol; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = font(64); c.fillText(String(label ?? 'V').slice(0, 1), W / 2, 210);
      c.fillStyle = inkCol; let px = 170; c.font = font(px); c.letterSpacing = '14px';
      const w = c.measureText(String(label ?? '')).width; if (w > W * 0.76) { px *= (W * 0.76) / w; c.font = font(px); }
      c.fillText(String(label ?? ''), W / 2 + 7, 420);
      c.fillStyle = gold; c.fillRect(W / 2 - 110, 540, 220, 4);
      c.fillStyle = inkCol; c.letterSpacing = '10px';
      if (sub) { c.font = font2(44); c.fillText(String(sub).toUpperCase(), W / 2 + 5, 630); }
      c.font = font2(30); c.globalAlpha = 0.7; c.fillText('ESTATE BOTTLED · 750 ML', W / 2 + 5, 760);
    }, stable);
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(RB + 0.0004, RB + 0.0004, lh, 96, 1, true, -arc / 2, arc), new THREE.MeshPhysicalMaterial({ map, roughness: 0.72 }));
    paper.position.y = 0.094;
    B.add(paper);
    B.position.x = xb;
    g.add(B);
    // Kadeh: ayak, ince sap, lale biçimli gövde; içinde şarap.
    let level = 0;
    if (withGlass) {
      const G = new THREE.Group(), gw = 0.0013, yb = 0.092, HG = 0.205;
      const go = [[0.034, 0], [0.0345, 0.0012], [0.02, 0.0034], [0.0052, 0.0075], [0.0036, 0.02], [0.0036, 0.078], [0.0075, 0.087], [0.019, yb + 0.003], [0.0325, 0.108], [0.0405, 0.13], [0.0415, 0.15], [0.0385, 0.178], [0.0345, HG]];
      const rG = (y) => { let i = 0; while (i < go.length - 2 && y > go[i + 1][1]) i++; const [r0, a0] = go[i], [r1, a1] = go[i + 1]; return mix1(r0, r1, Math.min(1, Math.max(0, (y - a0) / (a1 - a0 || 1)))); };
      const pts = [[0.0001, 0], ...go, [go.at(-1)[0] - gw * 0.5, HG + 0.0004], [go.at(-1)[0] - gw, HG]];
      for (let i = 1; i <= 14; i++) { const y = mix1(HG, yb + 0.004, i / 14); pts.push([rG(y) - gw, y]); }
      pts.push([0.008, yb + 0.0012], [0.0001, yb + 0.0008]);
      const cup = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2(pts)).getPoints(220), 96), glassOf(bright, { thickness: 0.003, ior: 1.52 }));
      cup.renderOrder = 1;
      level = mix1(yb + 0.004, HG - 0.02, fill);
      const L = [[0.0001, yb + 0.0016], [0.0075, yb + 0.002]];
      for (let i = 1; i <= 14; i++) { const y = mix1(yb + 0.0045, level, i / 14); L.push([rG(y) - gw - 0.0003, y]); }
      const rl = rG(level) - gw - 0.0003;
      L.push([rl, level + 0.0008], [rl - 0.0008, level + 0.0003], [rl * 0.6, level], [0.0001, level]);
      const wine = new THREE.Mesh(new THREE.LatheGeometry(V2(L), 96), liquidMaterial({ color: liq, distance: 0.06, thickness: 0.07, lens: 0.7, blur: 0.1, gain: 1.7, edge: 3, ...body(liq) }));
      G.add(wine, cup);
      G.position.set(xg, 0, 0.012);
      g.add(G);
    }
    return {
      group: g, height: H + 0.0012, width: withGlass ? 0.165 : 2 * RB, depth: withGlass ? 0.095 : 2 * RB, liquid: liq,
      parts: { capsule: { at: [xb, 0.272, 0.014], r: 0.04, az: 26, el: 6, exp: 0.7 }, neck: { at: [xb, 0.215, 0.024], r: 0.05, az: -24, el: 3 }, label: { at: [xb, 0.096, RB], r: 0.055, az: -12, el: 2, pin: RB },
        ...(withGlass ? { glass: { at: [xg, 0.15, 0.05], r: 0.058, az: 14, el: 3 }, liquid: { at: [xg, level - 0.012, 0.05], r: 0.04, az: 22, el: 6 }, stem: { at: [xg, 0.045, 0.016], r: 0.045, az: -18, el: 4 } } : { glass: { at: [xb, 0.19, 0.03], r: 0.05, az: 30, el: 4 }, liquid: { at: [xb, 0.16, RB], r: 0.04, az: 20, el: 2 }, stem: { at: [xb, 0.02, RB], r: 0.04, az: -18, el: 4 } }) },
      dew: turnedDew(VB.rAt, 0.145, 0.232, { count: 1500, seed: 4, x: xb, glass: { thickness: 0.008, tint, tintDistance: 0.012 } }),
    };
  },

  // Kahve: tabağında sırlı seramik fincan, içinde kremalı kahve; üstünden duman yükselir (zamanın saf işlevi, hacimli görünen gürültü).
  coffee({ color, liquid, ink, label, steam = true, font = (px) => `900 ${px}px Inter`, stable }) {
    const cupCol = color ?? '#f1ede6', liq = liquid ?? '#2a1408', g = new THREE.Group(), RT = 0.041, HC = 0.062, y0 = 0.009, updaters = [];
    const glaze = lacquerMaterial({ color: matte(cupCol), roughness: 0.4, clearcoat: 0.85, clearcoatRoughness: 0.08 });
    // Tabak
    g.add(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2([[0.0001, 0.002], [0.026, 0.002], [0.03, 0.0035], [0.05, 0.0075], [0.066, 0.0125], [0.0675, 0.0138], [0.066, 0.0148], [0.05, 0.0102], [0.03, 0.0062], [0.026, 0.0052], [0.0001, 0.0052]])).getPoints(90), 128), glaze));
    g.add(new THREE.Mesh(new THREE.LatheGeometry(V2([[0.0001, 0], [0.0275, 0], [0.0288, 0.0008], [0.0292, 0.0034]]), 96), glaze));
    // Fincan: dıştan dudak, içten çukur.
    const out = [[0.0001, y0], [0.02, y0], [0.0235, y0 + 0.0015], [0.027, y0 + 0.008], [0.034, y0 + 0.03], [0.0395, y0 + 0.05], [RT, y0 + HC]], rO = (y) => { let i = 1; while (i < out.length - 2 && y > out[i + 1][1]) i++; const [r0, a0] = out[i], [r1, a1] = out[i + 1]; return mix1(r0, r1, Math.min(1, Math.max(0, (y - a0) / (a1 - a0 || 1)))); };
    const cw = 0.0026, yt = y0 + HC, level = yt - 0.011, cp = [...out, [RT - cw * 0.5, yt + 0.0007], [RT - cw, yt]];
    for (let i = 1; i <= 10; i++) { const y = mix1(yt, y0 + 0.008, i / 10); cp.push([rO(y) - cw, y]); }
    cp.push([0.014, y0 + 0.004], [0.0001, y0 + 0.0036]);
    g.add(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2(cp)).getPoints(160), 128), glaze));
    const foot = new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.0014, 10, 64), glaze); foot.rotation.x = Math.PI / 2; foot.position.y = y0 - 0.0008; g.add(foot);
    // Kulp: iki ucu da gövdeye gömülen bir boru, sağda.
    const hx = (y) => rO(y) - 0.0016, hy = [y0 + 0.05, y0 + 0.017], V3 = (x, y) => new THREE.Vector3(x, y, 0);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(hx(hy[0]), hy[0]), V3(RT + 0.008, hy[0] + 0.0015), V3(RT + 0.0178, hy[0] - 0.007), V3(RT + 0.0165, hy[0] - 0.0185), V3(RT + 0.0045, hy[1] + 0.0045), V3(hx(hy[1]), hy[1])]), 72, 0.0034, 20), glaze);
    g.add(handle);
    // Kahve yüzeyi: koyu, ayna gibi; kenarda krema halkası ve birkaç kabarcık (tohumlu).
    const rl = rO(level) - cw - 0.0002, cremaCol = '#b9793d';
    const top = canvasTex(512, 512, (c, W) => {
      const R = mulberry32(17), cx = W / 2, rg = c.createRadialGradient(cx, cx, 0, cx, cx, cx);
      rg.addColorStop(0, liq); rg.addColorStop(0.62, hexMix(liq, cremaCol, 0.2)); rg.addColorStop(0.84, hexMix(liq, cremaCol, 0.75)); rg.addColorStop(0.97, cremaCol); rg.addColorStop(1, hexMix(cremaCol, '#000000', 0.3));
      c.fillStyle = rg; c.fillRect(0, 0, W, W);
      for (let i = 0; i < 70; i++) { const a = R() * 7, r = cx * (0.7 + 0.28 * Math.sqrt(R())), s = 1.5 + 5 * R() * R(); c.fillStyle = hexMix(cremaCol, '#fff1d8', 0.3 + 0.5 * R()); c.globalAlpha = 0.5; c.beginPath(); c.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, s, 0, 7); c.fill(); }
      // Kremanın dokusu: kenardan içe doğru seyrelen binlerce minik leke, akış yönünde uzamış (kaplan deseni).
      for (let i = 0; i < 5200; i++) {
        const a = R() * Math.PI * 2, u = Math.sqrt(R()), k = 0.5 + 0.5 * Math.sin(a * 5 + u * 9 + 1.7 * Math.sin(a * 3)), r = cx * u;
        c.fillStyle = R() < 0.62 ? hexMix(cremaCol, '#fff1d8', 0.22 * R()) : hexMix(liq, cremaCol, 0.3); c.globalAlpha = 0.16 * (0.12 + 0.88 * u ** 2.2) * (0.4 + 0.6 * k);
        c.save(); c.translate(cx + Math.cos(a) * r, cx + Math.sin(a) * r); c.rotate(a + Math.PI / 2 + 0.5); c.scale(3.4, 1); c.beginPath(); c.arc(0, 0, 1.2 + 3 * R(), 0, 7); c.fill(); c.restore();
      }
      c.globalAlpha = 1;
    }, stable);
    const surf = new THREE.Mesh(new THREE.CircleGeometry(rl, 96), new THREE.MeshPhysicalMaterial({ map: top, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 }));
    surf.rotation.x = -Math.PI / 2; surf.position.y = level;
    g.add(surf);
    if (label) { const m = curvedLabel(String(label), { radius: rO(y0 + 0.036) + 0.0003, y: y0 + 0.031, maxArc: 1.1, font: font(150), size: 0.0078, letterSpacing: 0.2, color: ink ?? '#2a211c', roughness: 0.6, metalness: 0 }); g.add(m); }
    // Duman: kameraya dönen iki perde; yoğunluk yukarı akan gürültüden gelir, kenarlarda ve tepede erir.
    if (steam) {
      const U = { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffffff') } }, SH = 0.13, SW = 0.085;
      for (const [k, off] of [[0, 0], [1, 5.3]]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 24), new THREE.ShaderMaterial({
          uniforms: { ...U, uSeed: { value: off }, uSize: { value: new THREE.Vector2(SW * (k ? 0.8 : 1), SH * (k ? 0.85 : 1)) } }, transparent: true, depthWrite: false,
          vertexShader: /* glsl */ `uniform vec2 uSize; varying vec2 vUv;
            void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, position.y * uSize.y, 0.0, 1.0); mv.x += position.x * uSize.x * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * mv; }`,
          fragmentShader: /* glsl */ `uniform float uTime, uSeed; uniform vec3 uColor; varying vec2 vUv;
            float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
            float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
            float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + 7.7; a *= 0.5; } return s / 0.9375; }
            void main() {
              float y = vUv.y, t = uTime * 0.22 + uSeed;
              // Sütun yukarı çıktıkça salınır ve genişler; iki ince kol birbirine dolanır.
              float sway = 0.16 * y * sin(y * 5.0 - t * 2.6 + uSeed) + 0.1 * (fbm(vec2(y * 2.2 - t * 1.5, uSeed)) - 0.5);
              float x = (vUv.x - 0.5 - sway) / (0.1 + 0.32 * y);
              float warp = fbm(vec2(x * 1.4 + uSeed, y * 3.0 - t * 2.2));
              float wisps = fbm(vec2(x * 2.4 + 3.0 * warp, y * 4.5 - t * 3.4 + uSeed * 2.0));
              float d = smoothstep(0.34, 0.8, wisps) * exp(-x * x * 2.6);
              d *= smoothstep(0.0, 0.14, y) * pow(1.0 - y, 1.3);
              gl_FragColor = vec4(uColor, clamp(d * 0.62, 0.0, 1.0));
            }`,
        }));
        m.geometry.translate(0, 0.5, 0);
        m.position.set(k ? 0.006 : -0.004, level + 0.002, k ? -0.004 : 0.003); m.renderOrder = 40 + k; m.frustumCulled = false;
        g.add(m);
      }
      updaters.push((time) => { U.uTime.value = time; });
    }
    return {
      group: g, height: yt, width: 0.135, depth: 0.135, updaters,
      parts: { steam: { at: [0, yt + 0.035, 0], r: 0.06, az: -14, el: 6, exp: 0.9, strip: 0.2 }, crema: { at: [0, level, 0.006], r: 0.042, az: 18, el: 38, exp: 0.75, strip: 0.2 }, handle: { at: [0.049, y0 + 0.036, 0.004], r: 0.034, az: 30, el: 10, exp: 0.7 }, label: { at: [0, y0 + 0.033, 0.034], r: 0.036, az: -10, el: 4, exp: 0.8, pin: 0.035 }, saucer: { at: [0.02, 0.01, 0.055], r: 0.04, az: 24, el: 14, exp: 0.7 } },
    };
  },

  // Kulaklık kutusu: saten plastik, arkadan menteşeli kapak aralık durur; içinde iki kulaklık, önde durum ışığı (yavaşça soluk alır).
  earbuds({ color, accent, ink, label, open = 0.65, font = (px) => `900 ${px}px Inter` }) {
    const body = color ?? '#e6e4df', g = new THREE.Group(), W = 0.062, H = 0.05, D = 0.026, seam = H * 0.6 - H / 2, updaters = [];
    const satin = new THREE.MeshPhysicalMaterial({ color: matte(body), roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.35, sheen: 0.3, sheenRoughness: 0.5 });
    const light = new THREE.Color(body).getHSL({}).l > 0.4, inside = new THREE.MeshPhysicalMaterial({ color: hexMix(body, light ? '#000000' : '#ffffff', 0.14), roughness: 0.6 });
    // Kutu: aynı yuvarlatılmış gövde dikişten iki parçaya ayrılır (köşeler dikişe sıkıştırılır: kesit düz bir yüz olur).
    // Kutunun kendi yumuşak normalleri korunur; yalnız dikişte kalan düz yüz yukarıya (ya da aşağıya) bakar.
    const half = (lid) => {
      const geo = new RoundedBoxGeometry(W, H, D, 10, 0.0125), p = geo.attributes.position, nn = geo.attributes.normal, s = seam + (lid ? 0.0003 : -0.0003), over = (i) => (lid ? p.getY(i) <= s : p.getY(i) >= s);
      for (let i = 0; i < p.count; i += 3) { const cap = over(i) && over(i + 1) && over(i + 2); for (let k = i; k < i + 3; k++) { if (cap) nn.setXYZ(k, 0, lid ? -1 : 1, 0); if (over(k)) p.setY(k, s); } }
      return new THREE.Mesh(geo, satin);
    };
    const base = half(false), lid = new THREE.Group(), lidMesh = half(true), y0 = H / 2;
    // Kapak menteşe ekseninde (arka kenar, dikiş hizası) döner.
    lidMesh.position.set(0, -seam, D / 2); lid.add(lidMesh); lid.position.set(0, y0 + seam, -D / 2);
    lid.rotation.x = -open * 1.75;
    base.position.y = y0;
    const plate = (m) => { const s = new THREE.Shape(), w = W / 2 - 0.004, d = D / 2 - 0.004, r = 0.009; s.moveTo(-w + r, -d); s.lineTo(w - r, -d); s.quadraticCurveTo(w, -d, w, -d + r); s.lineTo(w, d - r); s.quadraticCurveTo(w, d, w - r, d); s.lineTo(-w + r, d); s.quadraticCurveTo(-w, d, -w, d - r); s.lineTo(-w, -d + r); s.quadraticCurveTo(-w, -d, -w + r, -d); const q = new THREE.Mesh(new THREE.ShapeGeometry(s, 8), m); q.rotation.x = -Math.PI / 2; return q; };
    const floorIn = plate(inside); floorIn.position.y = y0 + seam - 0.0001;
    const roofIn = plate(inside); roofIn.rotation.x = Math.PI / 2; roofIn.position.set(0, 0.0001, D / 2); lid.add(roofIn);
    g.add(base, lid, floorIn);
    // Menteşe: arkada kısa bir metal mil.
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, W * 0.42, 20), metalMaterial({ color: '#c9ccd2', finish: 'polished', roughness: 0.2 }));
    hinge.rotation.z = Math.PI / 2; hinge.position.set(0, y0 + seam, -D / 2 - 0.0004);
    g.add(hinge);
    // Kulaklıklar: yuvalarında, sapları içeride; dış yüzleri öne bakar: parlak kabuk, üstünde ince bir mikrofon yarığı, içe dönük silikon uç.
    const gloss = new THREE.MeshPhysicalMaterial({ color: matte(body), roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.1 }), dark = new THREE.MeshStandardMaterial({ color: '#17171b', roughness: 0.6, metalness: 0.3 }), rubber = new THREE.MeshPhysicalMaterial({ color: hexMix(body, light ? '#000000' : '#ffffff', 0.22), roughness: 0.55 });
    const stemMetal = metalMaterial({ color: '#c9ccd2', finish: 'polished', roughness: 0.2 });
    for (const s of [-1, 1]) {
      const bud = new THREE.Group();
      // Kabuk: aşağıda sapa incelen damla biçimi (tek parça torna, önden arkaya basık).
      const shell = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2([[0.0034, -0.012], [0.0035, -0.004], [0.0038, 0.001], [0.0056, 0.0052], [0.0072, 0.0098], [0.0066, 0.0142], [0.004, 0.0171], [0.0001, 0.0179]])).getPoints(64), 64), gloss);
      shell.scale.z = 0.84;
      const tip = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2([[0.0028, 0], [0.0052, 0.0006], [0.0054, 0.0022], [0.0042, 0.0046], [0.0024, 0.0058], [0.0001, 0.0059]])).getPoints(32), 48), rubber);
      tip.position.set(-s * 0.0038, 0.0112, -0.0024); tip.rotation.set(-0.7, 0, s * 1.05);
      const slot = new THREE.Mesh(new THREE.CapsuleGeometry(0.00055, 0.0042, 6, 16), dark); slot.position.set(s * 0.0008, 0.0072, 0.00545); slot.rotation.x = 0.24; slot.scale.z = 0.5;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.00362, 0.00362, 0.0007, 40), stemMetal); ring.position.y = 0.0012; ring.scale.z = 0.86;
      bud.add(shell, tip, slot, ring);
      bud.position.set(s * 0.0135, y0 + seam + 0.0005, 0.0005); bud.rotation.set(0, s * 0.35, s * 0.07);
      g.add(bud);
    }
    // Durum ışığı: önde küçük bir nokta.
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 20), new THREE.MeshBasicMaterial({ color: accent ?? '#7dffb0' }));
    led.position.set(0, y0 + seam - 0.0085, D / 2 + 0.00012);
    g.add(led);
    updaters.push((time) => { led.material.color.set(accent ?? '#7dffb0').multiplyScalar(1.2 + 1.3 * (0.5 + 0.5 * Math.sin(time * 2.2))); });
    if (label) { const m = foilLabel(String(label), { font: font(150), size: 0.0042, letterSpacing: 0.28, color: ink ?? hexMix(body, light ? '#000000' : '#ffffff', 0.45), roughness: 0.5, metalness: 0.2 }); m.scale.setScalar(Math.min(1, 0.034 / m.userData.width)); m.position.set(0.0042 * 0.14 * m.scale.x, y0 - 0.013, D / 2 + 0.00012); g.add(m); }
    const topY = y0 + seam + Math.sin(open * 1.75) * D + Math.cos(open * 1.75) * (H / 2 - seam);
    return {
      group: g, height: Math.max(H, topY), width: W, depth: D + 0.02, updaters,
      parts: { lid: { at: [0, y0 + seam + 0.012, -0.008], r: 0.03, az: 30, el: 16, exp: 0.7 }, buds: { at: [0, y0 + seam + 0.011, 0.002], r: 0.022, az: -18, el: 22, exp: 0.75 }, led: { at: [0, y0 + seam - 0.0085, D / 2], r: 0.02, az: 16, el: 4, exp: 0.7 }, hinge: { at: [W / 2 - 0.004, y0 + seam, -D / 2 + 0.004], r: 0.022, az: 62, el: 14, exp: 0.7 } },
    };
  },
};
