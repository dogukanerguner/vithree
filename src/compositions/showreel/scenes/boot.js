// Sahne 1 — "Boot": videoyu üreten kodun kendisi ekranda yazılır.
import * as THREE from 'three';
import { interpolate, Easing, mulberry32, fract, noise1 } from 'vithree';
import { makeBackdrop, FPS } from '../shared.js';

const K = '#ff5fa2', S = '#a5ff8f', I = '#e8ebff', F = '#5fd4ff', P = '#7f88b8', N = '#ffc65f', M = '#566090';
const CODE = [
  [[M, '// showreel.js — this video is this file']],
  [[K, 'import'], [P, ' * '], [K, 'as'], [I, ' THREE '], [K, 'from'], [S, " 'three'"]],
  [[K, 'import'], [P, ' { '], [I, 'defineComposition'], [P, ' } '], [K, 'from'], [S, " 'vithree'"]],
  [],
  [[K, 'export default '], [F, 'defineComposition'], [P, '({']],
  [[I, '  fps'], [P, ': '], [N, '60'], [P, ', '], [I, 'width'], [P, ': '], [N, '1920'], [P, ', '], [I, 'height'], [P, ': '], [N, '1080'], [P, ',']],
  [[I, '  audio'], [P, ': ('], [I, 'ctx'], [P, ') => '], [F, 'synth'], [P, '('], [I, 'ctx'], [P, '),'], [M, '      // music is code too']],
  [[I, '  setup'], [P, ': ({ '], [I, 'renderer'], [P, ' }) => ({']],
  [[I, '    render'], [P, ': ({ '], [I, 'frame'], [P, ', '], [I, 'beat'], [P, ' }) => '], [F, 'draw'], [P, '('], [I, 'frame'], [P, ', '], [I, 'beat'], [P, '),']],
  [[P, '  }),']],
  [[P, '})']],
];
const TOTAL = CODE.reduce((n, line) => n + line.reduce((m, [, t]) => m + t.length, 0) + 1, 0);
const CMD = '$ npx vithree render showreel';

export function createBoot({ width, height }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 1000);
  scene.add(makeBackdrop({ top: [0.015, 0.02, 0.07], bottom: [0.0, 0.0, 0.012], glow: [0.05, 0.02, 0.12], glowPow: 5 }));

  const W = 1920, H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 5.4),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) }),
  );
  scene.add(screen);

  // Havada süzülen toz.
  const rand = mulberry32(11);
  const n = 2500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(rand() - 0.5) * 30, (rand() - 0.5) * 16, (rand() - 0.5) * 24 - 2], i * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: new THREE.Color(0.5, 0.8, 2.2), size: 0.035, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  scene.add(dust);

  function draw(frame, beat) {
    g.clearRect(0, 0, W, H);
    // Pencere
    g.fillStyle = 'rgba(9, 11, 26, 0.9)';
    g.strokeStyle = 'rgba(120, 150, 255, 0.55)';
    g.lineWidth = 3;
    g.beginPath(); g.roundRect(6, 6, W - 12, H - 12, 28); g.fill(); g.stroke();
    g.fillStyle = 'rgba(120, 150, 255, 0.10)';
    g.beginPath(); g.roundRect(6, 6, W - 12, 78, [28, 28, 0, 0]); g.fill();
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(58 + i * 40, 45, 12, 0, 7); g.fill(); });
    g.font = '500 30px "JetBrains Mono"';
    g.fillStyle = '#8f9ad0';
    g.fillText('showreel.js', 200, 56);

    // Kod
    const size = 43, lh = 68, x0 = 150, y0 = 180;
    g.font = `500 ${size}px "JetBrains Mono"`;
    const cw = g.measureText('M').width;
    let budget = Math.floor(interpolate(frame, [10, 172], [0, TOTAL], { easing: Easing.inOutQuad }));
    let cx = x0, cy = y0;
    CODE.forEach((line, li) => {
      if (budget < 0) return;
      g.fillStyle = '#3d4570';
      g.fillText(String(li + 1).padStart(2, ' '), 56, y0 + li * lh);
      let x = x0;
      for (const [color, text] of line) {
        if (budget <= 0) break;
        const part = text.slice(0, budget);
        g.fillStyle = color;
        g.fillText(part, x, y0 + li * lh);
        x += part.length * cw;
        budget -= part.length;
      }
      cx = x; cy = y0 + li * lh;
      budget -= 1;
    });

    // Terminal satırı
    const typed = Math.floor(interpolate(frame, [182, 214], [0, CMD.length]));
    const ty = H - 78;
    if (frame > 176) {
      g.fillStyle = 'rgba(95, 212, 255, 0.10)';
      g.beginPath(); g.roundRect(40, ty - 58, W - 80, 88, 16); g.fill();
      g.fillStyle = '#5fd4ff';
      g.fillText(CMD.slice(0, typed), 80, ty);
      cx = 80 + typed * cw; cy = ty;
    }
    if (fract(beat * 2) < 0.6 || (frame > 10 && frame < 214)) {
      g.fillStyle = '#ffffff';
      g.fillRect(cx + 4, cy - size + 6, cw * 0.9, size + 4);
    }
    tex.needsUpdate = true;
  }

  return {
    scene, camera,
    update({ frame, beat }) {
      draw(frame, beat);
      const t = frame / FPS;
      const p = interpolate(frame, [0, 200], [0, 1], { easing: Easing.outCubic });
      const push = interpolate(frame, [205, 246], [0, 1], { easing: Easing.inExpo, extrapolate: 'extend' });
      const ang = -0.55 + p * 0.5;
      const dist = 11.5 - p * 2.2 - push * 7.5;
      camera.position.set(Math.sin(ang) * dist + noise1(t * 0.7, 1) * 0.08, 0.9 - p * 0.9 + noise1(t * 0.6, 2) * 0.06 - push * 1.2, Math.cos(ang) * dist);
      camera.lookAt(push * -1.5, -push * 1.9, 0);
      screen.rotation.y = 0.05 * Math.sin(t * 0.7);
      dust.rotation.y = t * 0.03;
      dust.position.y = t * 0.12;
    },
  };
}
