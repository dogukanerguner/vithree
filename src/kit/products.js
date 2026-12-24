// Reklam ürünleri: createProduct({ kind, color, accent, label, sub, screens, url }) → { root, setScreen?(i), clips, ground? }
// Türler: can, bottle, box, phone, watch (akıllı saat), speaker (kumaş kaplı hoparlör), image, video, model.
// Hepsi 1 birim yüksekliğe normalize edilir ve kendi merkezinde durur. Malzemeler PBR'dir
// (sahnede bir ortam haritası bekler; promo() bunu kurar).
// Video: telefon ekranı ({ video }) ya da çerçeveli kart (kind: 'video') bir klibi doku olarak gösterir; kareyi
// oynatma değil arama belirler (bkz. core/clip.js). Dönen `clips` listesini çağıran taraf her kareden önce arar.
// Dekupe görsel: saydam arka planlı bir PNG/WebP/SVG kart yerine kesilmiş bir nesne gibi durur; `ground` grubu
// (alfa kanalından türetilen zemin gölgesi) ürünle birlikte dönmesin diye ayrı verilir.
import * as THREE from 'three';
import { loadClip, context2d } from 'vithree';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PRODUCT_KINDS = ['can', 'bottle', 'box', 'phone', 'watch', 'speaker', 'image', 'video', 'model'];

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

export async function createProduct({ kind = 'can', color = '#ff7a1a', accent = '#ffd23f', ink, label = 'BRAND', sub = '', screens = [], url, fps = 30, loop = true, cutout, shadow, glow, stable = true } = {}) {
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
  return { root, kind, sway, setScreen, clips, flat, ground, setLift, front: kind === 'phone' ? 0.027 : kind === 'watch' ? 0.34 : 0 };
}
