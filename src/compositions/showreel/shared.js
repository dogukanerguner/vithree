// Showreel sahnelerinin ortak parçaları: arka plan, altyazı, renkler.
import * as THREE from 'three';
import { Hud, textLetters, textPlane, spring, smoothstep, clamp, skyDome } from 'vithree';

export const FPS = 60;
export const BEAT = 30; // 120 BPM @ 60fps → vuruş başına 30 kare
export const BAR = 120;

export const C = {
  cyan: new THREE.Color(0.2, 0.85, 1.0),
  magenta: new THREE.Color(1.0, 0.22, 0.62),
  violet: new THREE.Color(0.5, 0.3, 1.0),
  amber: new THREE.Color(1.0, 0.62, 0.2),
  ink: new THREE.Color(0.012, 0.014, 0.035),
};

export const makeBackdrop = skyDome;

/** Sol altta harf harf giren başlık + mono alt satır. Kameraya sabit (HUD). */
export class Caption {
  constructor(camera, { title, sub, aspect, color = '#ffffff', accent = C.cyan, start = 14 }) {
    this.hud = new Hud(camera, 4);
    this.start = start;
    const x = -aspect + 0.16;
    this.bar = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0),
      new THREE.MeshBasicMaterial({ color: accent.clone().multiplyScalar(1.6), transparent: true, depthTest: false, toneMapped: false }),
    );
    this.bar.renderOrder = 1000;
    this.bar.position.set(x, -0.4, 0);
    this.hud.add(this.bar);
    if (title) {
      this.title = textLetters(title, { font: '900 220px Inter', size: 0.26, color, intensity: 0.96, letterSpacing: -0.02, align: 'left', hud: true });
      this.title.position.set(x - 0.012, -0.68, 0);
      this.hud.add(this.title);
    }
    if (sub) {
      this.sub = textPlane(sub, { font: '500 72px "JetBrains Mono"', size: 0.06, color: '#dbe2ff', intensity: 1.0, align: 'left', hud: true });
      this.sub.position.set(x, -0.81, 0);
      this.hud.add(this.sub);
    }
  }
  update(frame, duration) {
    this.hud.sync();
    const out = 1 - smoothstep(duration - 26, duration - 10, frame);
    const f = frame - this.start;
    const barIn = spring({ frame: f, fps: FPS, stiffness: 160, damping: 20 });
    this.bar.scale.set(Math.max(0.0001, barIn * 0.22), 0.012, 1);
    this.bar.material.opacity = out * clamp(barIn * 2);
    if (this.title)
      for (const m of this.title.children) {
        const s = spring({ frame: f - 4 - m.userData.i * 2.2, fps: FPS, stiffness: 190, damping: 17 });
        m.position.y = (s - 1) * 0.16;
        m.material.opacity = clamp(s * 1.6) * out;
      }
    if (this.sub) {
      const s = spring({ frame: f - 26, fps: FPS, stiffness: 140, damping: 22 });
      this.sub.position.x = this.bar.position.x + (s - 1) * 0.1;
      this.sub.material.opacity = clamp(s * 1.3) * out;
    }
  }
}
