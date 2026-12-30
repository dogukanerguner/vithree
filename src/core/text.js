import * as THREE from 'three';
import opentype from 'opentype.js';
import { textLook, paintUnder } from './textlook.js';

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
/** Çizilen boyutun kompozisyonun kendi boyutuna oranı (yalnız büyütme: `--scale 2` → 2). Ekran yazılarının tuvalleri bu kadar sık pikselle çizilir; yerleşim aynı kalır. mount() ayarlar. */
export let pixelScale = 1;
export const setPixelScale = (k) => { pixelScale = Math.max(1, Math.min(4, Math.round((k || 1) * 4) / 4)); outputDensity.value = pixelScale; };
/** Aynı oran, gölgelendiriciler için ortak bir uniform nesnesi: piksel ölçülü her şey (en küçük tane boyu, kâğıt greni, nokta boyu) bununla çarpılır ki 4K kare 1080 karenin
 *  aynısı olsun, yalnız daha ayrıntılı. Kullanım: `uniforms: { uDensity: outputDensity }` (nesnenin kendisi verilir, kopyası değil). */
export const outputDensity = { value: 1 };
/** Şu an çizilen hedef için piksel çarpanı. Karenin kendisi ve onunla büyüyen hedefler (ayna, yarı çözünürlük geçişleri) için `outputDensity`; küçük sabit hedefler
 *  (pozlama ölçümünün 80×45'i) için 1: ölçüm her ölçekte aynı resmi görür, pozlama `--scale` ile oynamaz. Bir nesnenin onBeforeRender'ında çağrılır. */
const sizeV = new THREE.Vector2();
export const targetDensity = (renderer) => ((renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(sizeV).y) >= 200 * outputDensity.value ? outputDensity.value : 1);
export const context2d = (canvas, stable = true) => (stable ? canvas.getContext('2d', { willReadFrequently: true }) : canvas.getContext('2d'));

function drawText(str, { font, letterSpacing = 0, stable = true, hi = 1 }) { // hi: tuval kaç kat sık pikselli (ölçüler eski birimde kalır; bkz. pixelScale)
  const px = fontPx(font);
  const canvas = document.createElement('canvas');
  let c = context2d(canvas, stable);
  c.font = font;
  c.letterSpacing = `${letterSpacing * px}px`;
  const w = Math.ceil(c.measureText(str).width);
  const pad = Math.ceil(px * 0.25);
  canvas.width = Math.round((w + pad * 2) * hi);
  canvas.height = Math.round(Math.ceil(px * 1.5) * hi);
  c = context2d(canvas, stable);
  if (hi !== 1) c.setTransform(hi, 0, 0, hi, 0, 0);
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

let inkRuler = null;
/** Yazının gerçek harf sınırları: taban çizgisinin üstünde ve altında kalan mürekkep, `size` biriminde → [yukarı, aşağı]. */
export function inkOf(str, font, size = 1) {
  inkRuler ??= context2d(document.createElement('canvas'), true);
  inkRuler.font = font;
  const m = inkRuler.measureText(str), k = size / fontPx(font);
  return [m.actualBoundingBoxAscent * k, m.actualBoundingBoxDescent * k];
}

/** Süslerin yazının çevresinde istediği pay (em). */
const lookPad = ({ stroke, shadow, backdrop }) => Math.max(0.25, (stroke?.width ?? 0) / 2 + 0.05, shadow ? shadow.blur * 1.5 + Math.max(Math.abs(shadow.x), Math.abs(shadow.y)) + (stroke?.width ?? 0) / 2 : 0, backdrop ? backdrop.padding + 0.05 : 0);

/** Süslü yazının tuvali. fill: false → yalnızca alt katman (gölge, kontur); str boşsa yalnızca zemin (genişliği w). */
function drawStyled(str, { font, letterSpacing = 0, stable = true, color = '#ffffff', fill = true, look, w: wide, hi = 1 }) {
  const px = fontPx(font), canvas = document.createElement('canvas'), B = look.backdrop;
  const set = (c) => { c.font = font; c.letterSpacing = `${letterSpacing * px}px`; c.textBaseline = 'alphabetic'; };
  let c = context2d(canvas, stable);
  set(c);
  const w = wide ?? Math.ceil(c.measureText(str).width), pad = Math.ceil(px * lookPad(look)), top = pad + Math.ceil(px * 0.85);
  const CW = w + pad * 2;
  canvas.width = Math.round(CW * hi);
  canvas.height = Math.round((top + Math.ceil(px * 0.15) + pad) * hi);
  c = context2d(canvas, stable);
  if (hi !== 1) c.setTransform(hi, 0, 0, hi, 0, 0);
  set(c);
  if (B) {
    const p = B.padding * px, y0 = top - px * 0.85 - p + px * 0.06, h = px * 1.0 + p * 2 - px * 0.12, x0 = B.shape === 'band' ? 0 : pad - p, bw = B.shape === 'band' ? CW : w + p * 2;
    c.globalAlpha = B.opacity; c.fillStyle = B.color;
    c.beginPath(); c.roundRect(x0, y0, bw, h, B.radius != null ? B.radius * px : B.shape === 'band' ? 0 : h / 2); c.fill();
    c.globalAlpha = 1;
  }
  if (str) {
    paintUnder(c, str, pad, top, px, look);
    if (fill) { c.fillStyle = color; c.fillText(str, pad, top); }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, px, w, pad, canvas, base: top };
}

/**
 * Canvas dokulu düz yazı. size = dünya biriminde 1em yüksekliği.
 * intensity > 1 → HDR; bloom ile parlar.
 * stable (varsayılan true): yazı yazılımsal çizilir; pikseller sayfa yüklemeleri arasında da aynıdır (bkz. context2d).
 * stroke, shadow, backdrop: okunurluk süsleri (bkz. textLook); hiçbiri yoksa eski yol, aynı pikseller.
 */
export function textPlane(str, { font = '900 160px Inter', size = 1, color = '#ffffff', intensity = 1, letterSpacing = 0, align = 'center', hud = false, stable = true, stroke, shadow, backdrop, under = null } = {}) {
  const hi = pixelScale > 1 ? Math.max(1, Math.min(pixelScale, 640 / fontPx(font))) : 1; // 4K: harfler daha sık pikselle çizilir (zaten iri çizilen yazı büyütülmez); ölçüler ve yerleşim değişmez
  const look = under ?? { stroke: textLook('stroke', stroke), shadow: textLook('shadow', shadow), backdrop: textLook('backdrop', backdrop) };
  const styled = !!(look.stroke || look.shadow || look.backdrop);
  const { tex, px, w, pad, canvas, base } = styled ? drawStyled(str, { font, letterSpacing, stable, look, color: new THREE.Color(color).getStyle(), fill: !under, w: under?.w, hi }) : drawText(str, { font, letterSpacing, stable, hi });
  const k = size / px, CH = canvas.height / hi;
  const geo = new THREE.PlaneGeometry((canvas.width / hi) * k, CH * k);
  const width = w * k;
  // Orijin: taban çizgisi; x hizası 'align' ile.
  const ax = align === 'left' ? width / 2 : align === 'right' ? -width / 2 : 0;
  geo.translate(ax, ((base ?? px * 1.1) - CH / 2) * k, 0);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(styled ? '#ffffff' : color).multiplyScalar(intensity), // süslü yazıda renk tuvaldedir
    transparent: true,
    depthWrite: false,
    depthTest: !hud,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  if (hud) mesh.renderOrder = 1000;
  mesh.userData.width = width;
  mesh.userData.em = size;
  mesh.userData.pad = pad * k;
  mesh.userData.adText = str;
  if (str) mesh.userData.ink = inkOf(str, font, size); // [tabandan yukarı, tabandan aşağı]: harflerin gerçek sınırı
  // Denetim (vithree lint) için: ne yazdığı ve yalnız harflerin maskesi. Çizimi etkilemez.
  if (!under) {
    mesh.userData.text = str;
    if (styled) mesh.userData.glyphs = () => {
      const m = document.createElement('canvas'); m.width = canvas.width; m.height = canvas.height;
      const c = context2d(m, stable); if (hi !== 1) c.setTransform(hi, 0, 0, hi, 0, 0); c.font = font; c.letterSpacing = `${letterSpacing * px}px`; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.fillText(str, pad, base);
      return m;
    };
  }
  return mesh;
}

/**
 * Harf harf canlandırılabilen yazı: her harf ayrı mesh, userData.i sırası.
 * stroke ve shadow her harfin altına ayrı bir levha olarak girer (komşu harfin üstüne binmez) ve harfin saydamlığını izler.
 * backdrop yazının tamamının arkasına tek bir levhadır: grubun son çocuğu, ilk harfle birlikte (userData.i = 0) canlanır.
 */
export function textLetters(str, opts = {}) {
  const { font = '900 160px Inter', size = 1, letterSpacing = 0, align = 'center', stroke, shadow, backdrop, ...rest } = opts;
  const look = { stroke: textLook('stroke', stroke), shadow: textLook('shadow', shadow), backdrop: null }, B = textLook('backdrop', backdrop);
  const px = fontPx(font);
  const c = document.createElement('canvas').getContext('2d');
  c.font = font;
  c.letterSpacing = `${letterSpacing * px}px`;
  const total = (c.measureText(str).width / px) * size;
  const group = new THREE.Group(), plain = { ...rest, font, size, letterSpacing };
  const x0 = align === 'left' ? 0 : align === 'right' ? -total : -total / 2;
  let i = 0;
  for (let n = 0; n < str.length; n++) {
    const ch = str[n];
    if (ch === ' ') continue;
    const before = (c.measureText(str.slice(0, n)).width / px) * size;
    const m = textPlane(ch, { ...plain, align: 'left' });
    if (look.stroke || look.shadow) {
      const u = textPlane(ch, { ...plain, align: 'left', intensity: 1, under: look });
      u.renderOrder = m.renderOrder - 1;
      u.onBeforeRender = () => { u.material.opacity = m.material.opacity; };
      m.add(u);
    }
    m.position.x = x0 + before;
    m.userData.i = i++;
    m.userData.x0 = m.position.x;
    group.add(m);
  }
  if (B) {
    const b = textPlane('', { ...plain, align: 'left', intensity: 1, under: { stroke: null, shadow: null, backdrop: B, w: Math.ceil((total / size) * px) } });
    b.renderOrder -= 2;
    b.position.x = x0;
    Object.assign(b.userData, { i: 0, x0, backdrop: true });
    group.add(b);
  }
  group.userData.width = total;
  group.userData.count = i;
  group.userData.text = str;
  group.userData.em = size;
  group.userData.ink = inkOf(str, font, size);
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
