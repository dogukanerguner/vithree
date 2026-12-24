import * as THREE from 'three';
import opentype from 'opentype.js';

/** Bir web fontunu hem canvas (2B yazı) hem de opentype (3B yazı) için yükler. */
export async function loadFont(family, url, descriptors = {}) {
  const data = await (await fetch(url)).arrayBuffer();
  const face = new FontFace(family, data.slice(0), descriptors);
  await face.load();
  document.fonts.add(face);
  let outline = null;
  try {
    outline = opentype.parse(data);
  } catch {
    /* woff2 vb.: yalnızca 2B kullanılabilir */
  }
  return { family, outline };
}

const fontPx = (font) => parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)[1]);

/**
 * 2B tuval bağlamı. stable: true (varsayılan) → yazılımsal çizim (`willReadFrequently`). GPU hızlandırmalı tuvalde yazı
 * sayfa yüklemeleri arasında aynı pikselleri vermez (issue #10): büyük harfler (ölçüm: 160 piksel kararlı, 170 ve üstü
 * değil; Skia bu boydan sonra harfi GPU'da yol olarak çizer) her yüklemede ±1-2 oynar (200 pikselde 250 yüklemede 86 ayrı
 * sonuç). Küçük yazı, yollar ve gradyanlar ölçümlerde kararlıydı. Yazılımsal çizim her yüklemede aynı pikselleri verir.
 * Bayrak yalnızca tuvalin İLK getContext çağrısında dikkate alınır. stable: false eski (GPU) yoludur; render'da kullanmayın.
 */
export const context2d = (canvas, stable = true) => (stable ? canvas.getContext('2d', { willReadFrequently: true }) : canvas.getContext('2d'));

function drawText(str, { font, letterSpacing = 0, stable = true }) {
  const px = fontPx(font);
  const canvas = document.createElement('canvas');
  let c = context2d(canvas, stable);
  c.font = font;
  c.letterSpacing = `${letterSpacing * px}px`;
  const w = Math.ceil(c.measureText(str).width);
  const pad = Math.ceil(px * 0.25);
  canvas.width = w + pad * 2;
  canvas.height = Math.ceil(px * 1.5);
  c = context2d(canvas, stable);
  c.font = font;
  c.letterSpacing = `${letterSpacing * px}px`;
  c.fillStyle = '#fff';
  c.textBaseline = 'alphabetic';
  c.fillText(str, pad, px * 1.1);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, px, w, pad, canvas };
}

/**
 * Canvas dokulu düz yazı. size = dünya biriminde 1em yüksekliği.
 * intensity > 1 → HDR; bloom ile parlar.
 * stable (varsayılan true): yazı yazılımsal çizilir; pikseller sayfa yüklemeleri arasında da aynıdır (bkz. context2d).
 */
export function textPlane(str, { font = '900 160px Inter', size = 1, color = '#ffffff', intensity = 1, letterSpacing = 0, align = 'center', hud = false, stable = true } = {}) {
  const { tex, px, w, pad, canvas } = drawText(str, { font, letterSpacing, stable });
  const k = size / px;
  const geo = new THREE.PlaneGeometry(canvas.width * k, canvas.height * k);
  const width = w * k;
  // Orijin: taban çizgisi; x hizası 'align' ile.
  const ax = align === 'left' ? width / 2 : align === 'right' ? -width / 2 : 0;
  geo.translate(ax, (px * 1.1 - canvas.height / 2) * k, 0);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(color).multiplyScalar(intensity),
    transparent: true,
    depthWrite: false,
    depthTest: !hud,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  if (hud) mesh.renderOrder = 1000;
  mesh.userData.width = width;
  mesh.userData.pad = pad * k;
  return mesh;
}

/** Harf harf canlandırılabilen yazı: her harf ayrı mesh, userData.i sırası. */
export function textLetters(str, opts = {}) {
  const { font = '900 160px Inter', size = 1, letterSpacing = 0, align = 'center' } = opts;
  const px = fontPx(font);
  const c = document.createElement('canvas').getContext('2d');
  c.font = font;
  c.letterSpacing = `${letterSpacing * px}px`;
  const total = (c.measureText(str).width / px) * size;
  const group = new THREE.Group();
  const x0 = align === 'left' ? 0 : align === 'right' ? -total : -total / 2;
  let i = 0;
  for (let n = 0; n < str.length; n++) {
    const ch = str[n];
    if (ch === ' ') continue;
    const before = (c.measureText(str.slice(0, n)).width / px) * size;
    const m = textPlane(ch, { ...opts, align: 'left' });
    m.position.x = x0 + before;
    m.userData.i = i++;
    m.userData.x0 = m.position.x;
    group.add(m);
  }
  group.userData.width = total;
  group.userData.count = i;
  return group;
}

/** opentype taslağından gerçek 3B (extrude) yazı: her harf, kendi merkezinde dönebilen ayrı bir mesh. */
export function text3d(fontHandle, str, material, { size = 1, depth = 0.25, bevel = 0.02, curveSegments = 8, letterSpacing = 0 } = {}) {
  const font = fontHandle.outline;
  if (!font) throw new Error('text3d: the font has no outline data (use woff/ttf/otf)');
  const ccw = font.outlinesFormat !== 'truetype';
  const group = new THREE.Group();
  const scale = size / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(str);
  let x = 0, i = 0;
  glyphs.forEach((g, n) => {
    const adv = g.advanceWidth * scale;
    const path = g.getPath(0, 0, size);
    if (path.commands.length) {
      const sp = new THREE.ShapePath();
      for (const cmd of path.commands) {
        if (cmd.type === 'M') sp.moveTo(cmd.x, -cmd.y);
        else if (cmd.type === 'L') sp.lineTo(cmd.x, -cmd.y);
        else if (cmd.type === 'Q') sp.quadraticCurveTo(cmd.x1, -cmd.y1, cmd.x, -cmd.y);
        else if (cmd.type === 'C') sp.bezierCurveTo(cmd.x1, -cmd.y1, cmd.x2, -cmd.y2, cmd.x, -cmd.y);
      }
      const geo = new THREE.ExtrudeGeometry(sp.toShapes(ccw), {
        depth, curveSegments, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3,
      });
      geo.translate(-adv / 2, 0, -depth / 2);
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.x = x + adv / 2;
      mesh.userData.i = i++;
      mesh.userData.x0 = mesh.position.x;
      group.add(mesh);
    }
    x += adv + letterSpacing * size;
    if (glyphs[n + 1]) x += font.getKerningValue(g, glyphs[n + 1]) * scale;
  });
  for (const m of group.children) {
    m.position.x -= x / 2;
    m.userData.x0 = m.position.x;
  }
  group.userData.width = x;
  group.userData.count = i;
  return group;
}

/** Bir yazının içini dolduran rastgele noktalar (parçacık hedefleri için). Dönen değerler: x∈[-0.5,0.5]·en-boy oranlı. */
export function sampleTextPoints(str, count, rand, { font = '900 200px Inter', letterSpacing = 0, stable = true } = {}) {
  const { canvas, tex } = drawText(str, { font, letterSpacing, stable });
  tex.dispose();
  const { width: W, height: H } = canvas;
  const data = context2d(canvas, stable).getImageData(0, 0, W, H).data;
  const filled = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 128) filled.push(x, y);
  let minX = W, maxX = 0, minY = H, maxY = 0;
  for (let i = 0; i < filled.length; i += 2) {
    minX = Math.min(minX, filled[i]); maxX = Math.max(maxX, filled[i]);
    minY = Math.min(minY, filled[i + 1]); maxY = Math.max(maxY, filled[i + 1]);
  }
  const w = maxX - minX, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const out = new Float32Array(count * 2);
  const n = filled.length / 2;
  for (let i = 0; i < count; i++) {
    const k = Math.floor(rand() * n) * 2;
    out[i * 2] = (filled[k] + rand() - cx) / w;
    out[i * 2 + 1] = -(filled[k + 1] + rand() - cy) / w;
  }
  return { points: out, aspect: (maxY - minY) / w };
}

/**
 * Kameraya sabitlenmiş 2B katman. Koordinatlar: y ∈ [-1, 1], x ∈ [-aspect, aspect].
 * Kamera sahneye eklenmiş olmalı (scene.add(camera)).
 */
export class Hud extends THREE.Group {
  constructor(camera, distance = 10) {
    super();
    this.camera = camera;
    this.distance = distance;
    camera.add(this);
    this.sync();
  }
  sync() {
    const s = this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.position.set(0, 0, -this.distance);
    this.scale.setScalar(s);
  }
}
