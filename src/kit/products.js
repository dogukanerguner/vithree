// Reklam ürünleri: createProduct({ kind, color, accent, label, sub, screens, url }) → { root, setScreen?(i) }
// Hepsi 1 birim yüksekliğe normalize edilir ve kendi merkezinde durur. Malzemeler PBR'dir
// (sahnede bir ortam haritası bekler; promo() bunu kurar).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const PRODUCT_KINDS = ['can', 'bottle', 'box', 'phone', 'image', 'model'];

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Silindire sarılan etiket: marka adı iki kez (ön ve arka), alt yazı, şerit. */
function wrapLabel({ color, accent, ink = '#ffffff', label = 'BRAND', sub = '' }) {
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
  });
}

function flatLabel({ color, accent, ink = '#ffffff', label = 'BRAND', sub = '' }) {
  return canvasTex(768, 1240, (g, W, H) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    g.fillStyle = accent; g.beginPath(); g.arc(W / 2, H * 0.36, W * 0.3, 0, 7); g.fill();
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 150; g.font = `900 ${px}px Inter, system-ui, sans-serif`;
    const w = g.measureText(label).width;
    if (w > W * 0.82) { px *= (W * 0.82) / w; g.font = `900 ${px}px Inter, system-ui, sans-serif`; }
    g.fillText(label, W / 2, H * 0.7);
    if (sub) { g.font = '700 44px Inter, system-ui, sans-serif'; g.fillText(sub.toUpperCase(), W / 2, H * 0.82); }
  });
}

/** Telefon ekranı: basit ama gerçekçi bir uygulama arayüzü çizer. screen: { title, value, items: [..], chart } */
function phoneScreen(s, accent) {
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
  });
}

export async function createProduct({ kind = 'can', color = '#ff7a1a', accent = '#ffd23f', ink, label = 'BRAND', sub = '', screens = [], url } = {}) {
  const root = new THREE.Group();
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); return m; };
  const metal = new THREE.MeshPhysicalMaterial({ color: '#d9dde6', metalness: 1, roughness: 0.22 });
  let setScreen = null, sway = false;

  if (kind === 'can') {
    const map = wrapLabel({ color, accent, ink, label, sub });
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
    mesh(new THREE.CylinderGeometry(0.229, 0.229, 0.36, 72, 1, true), new THREE.MeshPhysicalMaterial({ map: wrapLabel({ color: '#fbf7ef', accent, ink: ink ?? '#22203a', label, sub }), roughness: 0.6 }), 0, -0.17, 0);
  } else if (kind === 'box') {
    mesh(new RoundedBoxGeometry(0.62, 1, 0.3, 5, 0.03), new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.4 }));
    const mat = new THREE.MeshPhysicalMaterial({ map: flatLabel({ color, accent, ink, label, sub }), roughness: 0.45, clearcoat: 0.4 });
    mesh(new THREE.PlaneGeometry(0.6, 0.97), mat, 0, 0, 0.1512);
    mesh(new THREE.PlaneGeometry(0.6, 0.97), mat, 0, 0, -0.1512).rotation.y = Math.PI;
  } else if (kind === 'phone') {
    sway = true;
    mesh(new RoundedBoxGeometry(0.49, 1, 0.05, 6, 0.024), new THREE.MeshPhysicalMaterial({ color: '#15161c', metalness: 0.85, roughness: 0.28 }));
    const texs = (screens.length ? screens : [{ title: label, value: '', items: [] }]).map((s) => phoneScreen(s, accent));
    const screen = mesh(new THREE.PlaneGeometry(0.455, 0.96), new THREE.MeshBasicMaterial({ map: texs[0], transparent: true, toneMapped: false }), 0, 0, 0.0262);
    setScreen = (i) => { screen.material.map = texs[Math.max(0, Math.min(texs.length - 1, i))]; };
    mesh(new RoundedBoxGeometry(0.16, 0.16, 0.02, 4, 0.04), new THREE.MeshPhysicalMaterial({ color: '#0c0d11', metalness: 0.9, roughness: 0.2 }), -0.12, 0.34, -0.03);
  } else if (kind === 'image') {
    // Bir görsel (afiş, ürün fotoğrafı, kapak): köşeleri yuvarlatılmış, hafif kalınlığı olan bir kart.
    sway = true;
    const img = await new THREE.ImageLoader().loadAsync(url);
    const ar = img.width / img.height, h = ar > 1 ? 1 / ar : 1, w = h * ar;
    const map = canvasTex(Math.round(1024 * Math.min(1, ar)), Math.round(1024 * Math.min(1, 1 / ar)), (g, W, H) => { g.beginPath(); g.roundRect(0, 0, W, H, Math.min(W, H) * 0.045); g.clip(); g.drawImage(img, 0, 0, W, H); });
    mesh(new RoundedBoxGeometry(w, h, 0.03, 4, 0.014), new THREE.MeshPhysicalMaterial({ color: '#f4f1ea', roughness: 0.5 }));
    mesh(new THREE.PlaneGeometry(w * 0.985, h * 0.985), new THREE.MeshPhysicalMaterial({ map, transparent: true, roughness: 0.35, clearcoat: 0.5 }), 0, 0, 0.0156);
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
  return { root, kind, sway, setScreen };
}
