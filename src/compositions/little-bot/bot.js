// Bot: tamamen ilkel geometrilerden kurulmuş çizgi film robotu.
// Yüz bir canvas dokusudur; ifade (göz biçimi, kırpma, bakış, ağız) her karede yeniden çizilir.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, outline } from 'vithree';

const EYE = '#7ff4ff';

function drawFace(g, W, H, e) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0b1030';
  g.beginPath(); g.roundRect(0, 0, W, H, 70); g.fill();
  g.fillStyle = EYE; g.strokeStyle = EYE; g.lineCap = 'round';
  const lx = (e.lookX ?? 0) * 30, ly = (e.lookY ?? 0) * 22;
  const open = 1 - (e.blink ?? 0);
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 112 + lx, cy = 128 + ly;
    if (e.mood === 'happy') {
      g.lineWidth = 24;
      g.beginPath(); g.arc(cx, cy + 26, 44, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    } else if (e.mood === 'wow') {
      g.beginPath(); g.ellipse(cx, cy, 50, 54 * Math.max(open, 0.08), 0, 0, 7); g.fill();
      g.fillStyle = '#0b1030'; g.beginPath(); g.arc(cx + lx * 0.3, cy + ly * 0.3, 16, 0, 7); g.fill(); g.fillStyle = EYE;
    } else {
      const h = (e.mood === 'sad' ? 70 : 100) * Math.max(open, 0.08);
      g.beginPath(); g.roundRect(cx - 32, cy - h / 2, 64, h, 30); g.fill();
      if (e.mood === 'sad') {
        g.fillStyle = '#0b1030';
        g.beginPath(); g.moveTo(cx - s * 50, cy - 60); g.lineTo(cx + s * 50, cy - 60); g.lineTo(cx + s * 50, cy - 10); g.closePath(); g.fill();
        g.fillStyle = EYE;
      }
    }
  }
  const mx = W / 2 + lx * 0.5, m = e.mouth ?? 0;
  if (m > 0.08) {
    g.beginPath(); g.ellipse(mx, 246, 30 - m * 6, 6 + m * 30, 0, 0, 7); g.fill();
  } else {
    g.lineWidth = 12;
    g.beginPath();
    if (e.mood === 'sad') g.arc(mx, 276, 30, Math.PI * 1.2, Math.PI * 1.8);
    else if (e.mood === 'wow') g.ellipse(mx, 246, 14, 16, 0, 0, 7);
    else g.arc(mx, 222, 32, Math.PI * 0.18, Math.PI * 0.82);
    g.stroke();
  }
}

export function createBot({ aspect }) {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  const teal = toon(0x2ec4b6), white = toon(0xf6f2ea), orange = toon(0xff8a3d), dark = toon(0x3a3470);
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = rig) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  mesh(new THREE.CapsuleGeometry(0.4, 0.3, 8, 24), teal, 0, 0.8);
  mesh(new THREE.SphereGeometry(0.2, 24, 16), white, 0, 0.82, 0.27).scale.set(1, 1, 0.55);

  const head = new THREE.Group();
  head.position.set(0, 1.22, 0);
  rig.add(head);
  mesh(new RoundedBoxGeometry(1.2, 0.92, 0.96, 6, 0.32), white, 0, 0.5, 0, head);
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 24), orange, s * 0.64, 0.5, 0, head).rotation.z = Math.PI / 2;

  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 320;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.94, 0.59),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, color: new THREE.Color(1.35, 1.35, 1.35) }),
  );
  face.position.set(0, 0.5, 0.486);
  face.userData.noOutline = true;
  head.add(face);

  const antenna = new THREE.Group();
  antenna.position.set(0, 0.95, 0);
  head.add(antenna);
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), dark, 0, 0.16, 0, antenna);
  const bulbMat = toon(0xffb347, { emissive: 0xff8a3d, emissiveIntensity: 1.2 });
  mesh(new THREE.SphereGeometry(0.1, 20, 14), bulbMat, 0, 0.38, 0, antenna);

  const limb = (x, y, len, r, mat) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    rig.add(pivot);
    mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat, 0, -len / 2 - r * 0.4, 0, pivot);
    return pivot;
  };
  const armL = limb(0.5, 1.06, 0.3, 0.085, dark), armR = limb(-0.5, 1.06, 0.3, 0.085, dark);
  for (const a of [armL, armR]) mesh(new THREE.SphereGeometry(0.135, 20, 14), white, 0, -0.47, 0, a);
  const legL = limb(0.19, 0.5, 0.18, 0.1, dark), legR = limb(-0.19, 0.5, 0.18, 0.1, dark);
  for (const l of [legL, legR]) mesh(new RoundedBoxGeometry(0.27, 0.17, 0.4, 4, 0.08), orange, 0, -0.415, 0.07, l);

  outline(root, { aspect });

  return {
    root,
    /**
     * Pozu uygular. Hepsi isteğe bağlı:
     * { x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt,
     *   armL, armR (yana kaldırma, rad), swingL, swingR (öne-arkaya), walk: { phase, amount },
     *   antenna (rad), bulb (parlaklık), face: { mood, blink, lookX, lookY, mouth } }
     */
    apply(p) {
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0;
      root.position.set(p.x ?? 0, (p.y ?? 0) + Math.abs(Math.sin(ph)) * 0.07 * w, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s);
      rig.scale.set(inv, s, inv);
      rig.rotation.set(p.lean ?? 0, 0, (p.tilt ?? 0) + Math.sin(ph) * 0.05 * w);
      head.rotation.set(p.headPitch ?? 0, p.headYaw ?? 0, p.headTilt ?? 0);
      armL.rotation.set((p.swingL ?? 0) - Math.sin(ph) * 0.7 * w, 0, p.armL ?? 0.12);
      armR.rotation.set((p.swingR ?? 0) + Math.sin(ph) * 0.7 * w, 0, -(p.armR ?? 0.12));
      legL.rotation.x = Math.sin(ph) * 0.75 * w;
      legR.rotation.x = -Math.sin(ph) * 0.75 * w;
      antenna.rotation.z = p.antenna ?? 0;
      bulbMat.emissiveIntensity = p.bulb ?? 1.2;
      drawFace(g, canvas.width, canvas.height, p.face ?? {});
      tex.needsUpdate = true;
    },
  };
}
