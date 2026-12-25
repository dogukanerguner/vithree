// Logo canlandırma: bir SVG ya da PNG logo beş biçimde gelir (draw, pop, spin, assemble, shine). Dosyanın türüne bakılmaz: logo bir kez
// tuvale çizilir, renk bölgelerine ayrılır; sınırları izlenir (draw) ve parçaları kesilir (assemble). Her kare l'nin saf işlevidir.
import * as THREE from 'three';
import { context2d, mulberry32, spring, Easing, clamp } from 'vithree';

export const LOGO_MOVES = ['draw', 'pop', 'spin', 'assemble', 'shine'];
const PX = 420, PAD = 1.7; // logonun uzun kenarı (piksel) ve parçaların uçuştuğu tuvalin payı

/** Renk bölgeleri: saydam olmayan pikseller yakın renklerine göre kümelenir, bitişik olanlar bir parçadır. → [{ mask, x0, y0, x1, y1, n, color }] */
function parts(data, W, H) {
  const lab = new Int32Array(W * H).fill(-1), at = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], out = [], stack = [];
  const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 60;
  for (let s = 0; s < W * H; s++) {
    if (lab[s] >= 0 || data[s * 4 + 3] < 128) continue;
    const c = at(s), id = out.length, P = { id, x0: W, y0: H, x1: 0, y1: 0, n: 0, color: c }; lab[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i - x) / W; P.n++; P.x0 = Math.min(P.x0, x); P.x1 = Math.max(P.x1, x); P.y0 = Math.min(P.y0, y); P.y1 = Math.max(P.y1, y);
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && lab[j] < 0 && data[j * 4 + 3] >= 128 && near(at(j), c)) { lab[j] = id; stack.push(j); }
    }
    out.push(P);
  }
  return { lab, list: out };
}
/** Bir parçanın sınır çizgileri (dış ve iç), piksel köşelerinde kapalı çokgenler olarak; en uzunu başta. */
function outlines(lab, id, W, H) {
  const In = (x, y) => x >= 0 && y >= 0 && x < W && y < H && lab[y * W + x] === id, next = new Map(), key = (x, y) => y * (W + 1) + x, add = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (In(x, y)) { if (!In(x, y - 1)) add(key(x, y), key(x + 1, y)); if (!In(x + 1, y)) add(key(x + 1, y), key(x + 1, y + 1)); if (!In(x, y + 1)) add(key(x + 1, y + 1), key(x, y + 1)); if (!In(x - 1, y)) add(key(x, y + 1), key(x, y)); }
  const loops = [];
  for (const start of [...next.keys()]) { let k = start; const L = []; while (next.get(k)?.length) { L.push([k % (W + 1), Math.floor(k / (W + 1))]); k = next.get(k).pop(); } if (L.length > 14) loops.push(L); }
  // Basamaklar yumuşatılır: komşu noktaların kayan ortalaması.
  return loops.map((L) => { const n = L.length, r = Math.min(3, Math.floor(n / 8)); return L.map((_, i) => { let x = 0, y = 0; for (let d = -r; d <= r; d++) { const p = L[(i + d + n) % n]; x += p[0]; y += p[1]; } return [x / (2 * r + 1), y / (2 * r + 1)]; }).filter((_, i) => i % 2 === 0); }).sort((a, b) => b.length - a.length);
}

/**
 * image: yüklü resim · h: boyu (üst katman birimi) · move: LOGO_MOVES'tan biri · accent: çizginin parlak ucu.
 * → { mesh, update(l, out) }; mesh.userData.width logonun kendi enidir (tuvalin payı sayılmaz).
 */
export function createLogoMotion(image, { h, move = 'pop', accent = '#ffffff', fps = 30, seed = 5 }) {
  const ar = image.width / image.height || 1, w = ar * h, S = Math.max(1, Math.max(ar, 1 / ar)) , H0 = Math.round(ar >= 1 ? PX / ar : PX), W0 = Math.round(ar >= 1 ? PX : PX * ar), Q = 2, pad = ['assemble'].includes(move) ? PAD : 1.12;
  const src = document.createElement('canvas'); src.width = W0 * Q; src.height = H0 * Q; const sg = context2d(src, true); sg.imageSmoothingQuality = 'high'; sg.drawImage(image, 0, 0, src.width, src.height);
  const c = document.createElement('canvas'); c.width = Math.round(W0 * Q * pad); c.height = Math.round(H0 * Q * pad); const g = context2d(c, true), ox = (c.width - src.width) / 2, oy = (c.height - src.height) / 2;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * pad, h * pad), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); mesh.renderOrder = 1000; mesh.userData.width = w; mesh.userData.lint = { kind: 'logo', inner: (1 - 1 / pad) / 2 };
  let strokes = [], pieces = [];
  if (move === 'draw' || move === 'assemble') {
    const sm = document.createElement('canvas'); sm.width = W0; sm.height = H0; const mg = context2d(sm, true); mg.drawImage(src, 0, 0, W0, H0);
    const { lab, list } = parts(mg.getImageData(0, 0, W0, H0).data, W0, H0), big = list.filter((p) => p.n > W0 * H0 * 0.0012).sort((a, b) => b.n - a.n).slice(0, 26);
    if (move === 'draw') for (const p of big) for (const L of outlines(lab, p.id, W0, H0).slice(0, 8)) { const len = [0]; for (let i = 1; i <= L.length; i++) { const a = L[i - 1], b = L[i % L.length]; len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const lum = p.color[0] * 0.3 + p.color[1] * 0.59 + p.color[2] * 0.11; strokes.push({ L, len, total: len.at(-1), color: lum < 26 ? '#8a8a96' : `rgb(${p.color.join(',')})` }); }
    if (move === 'assemble') {
      const R = mulberry32(seed), make = (draw, cx, cy) => { const k = document.createElement('canvas'); k.width = src.width; k.height = src.height; draw(context2d(k, true)); const a = R() * Math.PI * 2; pieces.push({ k, cx, cy, dx: Math.cos(a) * (0.35 + 0.35 * R()), dy: Math.sin(a) * (0.35 + 0.35 * R()), rot: (R() - 0.5) * 3.4 }); };
      if (big.length > 1) {
        // Küçük kalıntılar (kenar yumuşatma pikselleri) en yakın büyük parçayla gider: parça kendi alanından biraz taşan bir maskeyle kesilir.
        const owner = new Map(big.map((p, i) => [p.id, i])), own = new Int16Array(W0 * H0).fill(-1); let front = [];
        for (let i = 0; i < own.length; i++) { const o = owner.get(lab[i]); if (o != null) { own[i] = o; front.push(i); } }
        while (front.length) { const nx = []; for (const i of front) { const x = i % W0, y = (i - x) / W0; for (const j of [x > 0 ? i - 1 : -1, x < W0 - 1 ? i + 1 : -1, y > 0 ? i - W0 : -1, y < H0 - 1 ? i + W0 : -1]) if (j >= 0 && own[j] < 0) { own[j] = own[i]; nx.push(j); } } front = nx; }
        big.forEach((p, n) => make((q) => { const m = document.createElement('canvas'); m.width = W0; m.height = H0; const mq = context2d(m, true), id = mq.createImageData(W0, H0); for (let i = 0; i < own.length; i++) if (own[i] === n) id.data[i * 4 + 3] = 255; mq.putImageData(id, 0, 0); q.imageSmoothingEnabled = false; q.drawImage(m, 0, 0, src.width, src.height); q.imageSmoothingEnabled = true; q.globalCompositeOperation = 'source-in'; q.drawImage(src, 0, 0); }, ((p.x0 + p.x1) / 2) * Q, ((p.y0 + p.y1) / 2) * Q));
      } else { const nx = ar > 1.6 ? 6 : 4, ny = ar < 0.62 ? 6 : 4; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = Math.round((x * src.width) / nx), b = Math.round((y * src.height) / ny), tw = Math.round(((x + 1) * src.width) / nx) - a, th = Math.round(((y + 1) * src.height) / ny) - b; make((q) => q.drawImage(src, a, b, tw, th, a, b, tw, th), a + tw / 2, b + th / 2); } }
    }
  }
  const clear = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height); };
  let key = null; // aynı görüntü yeniden çizilmez; çizilen yalnız l'ye bağlıdır
  const once = (k, fn) => { if (k === key) return; key = k; clear(); fn(); tex.needsUpdate = true; };
  const whole = () => once('whole', () => g.drawImage(src, ox, oy));
  const update = (l, out = 1) => {
    let sx = 1, sy = 1, rot = 0, a = clamp((l + 0.05) / 0.1);
    if (move === 'pop') { whole(); const s = spring({ frame: (l + 0.03) * fps, fps, stiffness: 210, damping: 11 }); sx = sy = Math.max(1e-4, 0.3 + 0.7 * s); }
    else if (move === 'spin') { whole(); const e = Easing.outCubic(clamp(l / 1.05)), s = 0.4 + 0.6 * e; sx = s * Math.max(0.02, Math.abs(Math.cos((1 - e) * Math.PI * 3))); sy = s; }
    else if (move === 'draw') {
      const D = 1.15, fill = clamp((l - D * 0.72) / 0.45);
      if (fill >= 1) whole(); else once(l, () => {
        g.lineJoin = g.lineCap = 'round'; g.lineWidth = 7;
        strokes.forEach((s, n) => {
          const d0 = strokes.length > 1 ? (n / (strokes.length - 1)) * 0.3 : 0, u = Easing.inOutCubic(clamp((l + 0.06 - d0) / (D * 0.75))) * s.total; if (u <= 0) return;
          const P = (i) => [ox + s.L[i % s.L.length][0] * Q, oy + s.L[i % s.L.length][1] * Q]; g.globalAlpha = 1 - fill * 0.999; g.strokeStyle = s.color; g.beginPath(); g.moveTo(...P(0)); let i = 1; for (; i < s.len.length && s.len[i] <= u; i++) g.lineTo(...P(i)); g.stroke();
          if (u < s.total) { const [x, y] = P(Math.max(0, i - 1)); g.fillStyle = accent; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
        });
        g.globalAlpha = fill; g.drawImage(src, ox, oy); g.globalAlpha = 1;
      });
      a = 1; const p = l - D; if (p > 0) sx = sy = 1 + 0.06 * Math.exp(-p * 7) * Math.sin(p * 18);
    } else if (move === 'assemble') {
      const D = 0.75, N = pieces.length, lag = 0.42; if (l >= D + lag + 0.05) whole(); else once(l, () => pieces.forEach((p, n) => { const e = (Easing.outExpo ?? Easing.outCubic)(clamp((l + 0.05 - (N > 1 ? n / (N - 1) : 0) * lag) / D)), k = 1 - e; if (e <= 0) return; g.setTransform(1, 0, 0, 1, 0, 0); g.translate(ox + p.cx + p.dx * k * src.width * 0.9, oy + p.cy + p.dy * k * src.height * 0.9); g.rotate(p.rot * k); g.scale(1 + 0.5 * k, 1 + 0.5 * k); g.globalAlpha = clamp(e * 2.5); g.drawImage(p.k, -p.cx, -p.cy); }));
      a = 1; const q = l - D - lag; if (q > 0) sx = sy = 1 + 0.05 * Math.exp(-q * 8) * Math.sin(q * 20);
    } else {
      const s = Easing.outCubic(clamp((l + 0.05) / 0.4)), u = (l - 0.35) / 0.85; sx = sy = 0.9 + 0.1 * s; a = s;
      if (u <= 0 || u >= 1) whole(); else once(l, () => { g.drawImage(src, ox, oy); g.globalCompositeOperation = 'source-atop'; const L = src.width + src.height, x = ox - src.height * 0.6 + (L * 1.1) * Easing.inOutCubic(clamp(u)), gr = g.createLinearGradient(x - L * 0.11, 0, x + L * 0.11, L * 0.09); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.88)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; });
    }
    mesh.rotation.z = rot; mesh.scale.set(sx, sy, 1); mesh.material.opacity = a * out;
  };
  return { mesh, update, pieces: pieces.length, strokes: strokes.length };
}
