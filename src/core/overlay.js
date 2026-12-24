// Ekran katmanı: sahnelerin üstüne çizilen 2B düzlem (başlık, altyazı, jenerik).
// Koordinatlar: y ∈ [-1, 1], x ∈ [-aspect, aspect]. stage.overlay = overlay ile bağlanır.
import * as THREE from 'three';
import { clamp, smoothstep } from './anim.js';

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
 * Altyazılar. lines: [{ from, to, text, speaker?, color?, italic? }] (kare cinsinden).
 * italic: anlatıcı satırı — eğik yazılır, metin `color` rengini alır.
 * Yazı canvas'a çizilir; satır değişince yeniden boyanır.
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
    Object.assign(this, { lines, canvas, tex, font: style.font ?? font, style, current: null });
    this.position.set(0, y, 0);
    this.renderOrder = 2000;
  }
  paint(line) {
    const g = this.canvas.getContext('2d'), { width: W, height: H } = this.canvas;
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
  update({ frame }) {
    const line = this.lines.find((l) => frame >= l.from && frame < l.to) ?? null;
    if (line !== this.current) { this.current = line; this.paint(line); this.tex.needsUpdate = true; }
    this.visible = !!line;
    if (line) {
      const a = smoothstep(0, 6, frame - line.from) * (1 - smoothstep(-8, 0, frame - line.to));
      this.material.opacity = clamp(a);
      this.scale.setScalar(0.94 + 0.06 * a);
    }
  }
}
