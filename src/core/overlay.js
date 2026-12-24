// Ekran katmanı: sahnelerin üstüne çizilen 2B düzlem (başlık, altyazı, jenerik).
// Koordinatlar: y ∈ [-1, 1], x ∈ [-aspect, aspect]. stage.overlay = overlay ile bağlanır.
import * as THREE from 'three';
import { clamp, smoothstep } from './anim.js';
import { context2d } from './text.js';

export function createOverlay(aspect) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, -10, 10);
  const updaters = [];
  return {
    scene, camera, aspect,
    add(obj, update) { scene.add(obj); if (update) updaters.push(update); return obj; },
    update(ctx) { for (const u of updaters) u(ctx); },
  };
}

/**
 * Altyazı satırlarını iki sıraya yerleştirir. Saf: yalnızca satırlara ve fps'e bakar.
 * Her satır başladığı anda boş olan en alt sıraya girer (0: alt, 1: üst) ve bitene kadar orada kalır.
 * Önceki satırın kısa kuyruğuna denk gelen satır (replikler arasındaki olağan devir, ≤ 0,5 sn) üst sıraya çıkmaz;
 * alt sıranın boşalmasını bekler. İki sıra da doluysa satır, ilk boşalan sırayı bekler.
 * Döner: satırlarla aynı sırada [{ row, show }] (show: görünmeye başladığı kare; row -1: hiç görünmez).
 */
function planRows(lines, fps) {
  const handoff = Math.round(fps * 0.5), free = [-Infinity, -Infinity], plan = new Array(lines.length);
  const order = lines.map((_, i) => i).sort((a, b) => lines[a].from - lines[b].from || a - b);
  for (const i of order) {
    const l = lines[i];
    let row = free[0] <= l.from || free[0] - l.from <= handoff ? 0 : free[1] <= l.from ? 1 : free[0] <= free[1] ? 0 : 1;
    const show = Math.max(l.from, free[row]);
    if (show >= l.to) row = -1; else free[row] = l.to;
    plan[i] = { row, show };
  }
  return plan;
}

/**
 * Altyazılar. lines: [{ from, to, text, speaker?, color?, italic? }] (kare cinsinden).
 * italic: anlatıcı satırı — eğik yazılır, metin `color` rengini alır.
 * Yazı canvas'a çizilir; satır değişince yeniden boyanır.
 * Üst üste binen satırlar (anlatıcı + replik, aynı anda konuşan iki oyuncu) iki sıra hâlinde gösterilir: bkz. planRows.
 */
export class Subtitles extends THREE.Mesh {
  constructor(lines, { aspect = 16 / 9, y = -0.76, font = '700 62px Inter', height = 0.3, style = {} } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 200;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    super(
      new THREE.PlaneGeometry(height * 8, height),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    Object.assign(this, { lines, canvas, tex, font: style.font ?? font, style, current: null, rowHeight: height, upper: null, plan: null, planFps: null });
    this.position.set(0, y, 0);
    this.renderOrder = 2000;
  }
  paint(line, canvas = this.canvas) {
    const g = context2d(canvas), { width: W, height: H } = canvas; // yazılımsal çizim: her sayfa yüklemesinde aynı pikseller
    g.clearRect(0, 0, W, H);
    if (!line) return;
    g.font = line.italic ? `italic ${this.font}` : this.font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const label = line.speaker ? `${line.speaker}:  ` : '';
    const w = g.measureText(label + line.text).width + 90;
    const st = this.style;
    g.fillStyle = st.bg ?? 'rgba(10, 8, 28, 0.78)';
    g.beginPath(); g.roundRect(W / 2 - w / 2, H / 2 - 58, w, 116, st.radius ?? 58); g.fill();
    if (st.border) { g.lineWidth = st.borderWidth ?? 4; g.strokeStyle = st.border; g.stroke(); }
    g.textAlign = 'left';
    let x = W / 2 - (w - 90) / 2;
    if (label) { g.fillStyle = st.label ?? line.color ?? '#5fd4ff'; g.fillText(label, x, H / 2 + 3); x += g.measureText(label).width; }
    g.fillStyle = line.italic ? line.textColor ?? st.text ?? '#ffffff' : st.text ?? '#ffffff';
    g.fillText(line.text, x, H / 2 + 3);
  }
  /** Üst sıra: yalnızca gerektiğinde kurulan ikinci bir levha (bu nesnenin çocuğu; kendi tuvali ve dokusu vardır). */
  upperRow() {
    if (this.upper) return this.upper;
    const canvas = document.createElement('canvas');
    canvas.width = this.canvas.width; canvas.height = this.canvas.height;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    mesh.renderOrder = this.renderOrder;
    mesh.visible = false;
    this.add(mesh);
    return (this.upper = { mesh, canvas, tex, current: null });
  }
  update({ frame, fps = 30 }) {
    if (!this.plan || this.planFps !== fps) { this.plan = planRows(this.lines, fps); this.planFps = fps; }
    const at = (row) => { const i = this.lines.findIndex((l, k) => this.plan[k].row === row && frame >= this.plan[k].show && frame < l.to); return i < 0 ? null : this.lines[i]; };
    const fade = (l) => smoothstep(0, 6, frame - l.from) * (1 - smoothstep(-8, 0, frame - l.to));
    const line = at(0), above = at(1);
    if (line !== this.current) { this.current = line; this.paint(line); this.tex.needsUpdate = true; }
    this.visible = !!(line || above);
    let s = 1;
    if (line) {
      const a = fade(line);
      this.material.opacity = clamp(a);
      this.scale.setScalar((s = 0.94 + 0.06 * a));
    } else if (above) { this.material.opacity = 0; this.scale.setScalar(1); } // alt sıra boş: yalnız üst sıra çizilir
    if (above || this.upper) {
      const U = this.upperRow();
      if (above !== U.current) { U.current = above; this.paint(above, U.canvas); U.tex.needsUpdate = true; }
      U.mesh.visible = !!above;
      if (above) {
        // Üst sıra kendi ölçeğiyle belirir; alt sıranın ölçeği ona bulaşmasın diye bölünür.
        const a = fade(above);
        U.mesh.material.opacity = clamp(a);
        U.mesh.scale.setScalar((0.94 + 0.06 * a) / s);
        U.mesh.position.y = (this.rowHeight * 0.66) / s;
      }
    }
  }
}
