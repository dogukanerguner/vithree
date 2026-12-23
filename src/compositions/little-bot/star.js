// Yıldız: yuvarlatılmış beş köşeli şekilden extrude edilmiş, yüzü canvas dokusu olan karakter.
import * as THREE from 'three';
import { toon, outline, smoothNormals } from 'vithree';

function starShape(outer, inner, round) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? inner : outer;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  // Köşeleri kuadratik eğrilerle yuvarlat.
  const shape = new THREE.Shape();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
    const k = i % 2 ? round * 0.6 : round;
    const a = p.clone().lerp(prev, k), b = p.clone().lerp(next, k);
    if (i === 0) shape.moveTo(a.x, a.y); else shape.lineTo(a.x, a.y);
    shape.quadraticCurveTo(p.x, p.y, b.x, b.y);
  }
  shape.closePath();
  return shape;
}

function drawFace(g, W, H, e) {
  g.clearRect(0, 0, W, H);
  const lx = (e.lookX ?? 0) * 16, ly = (e.lookY ?? 0) * 12;
  const open = 1 - (e.blink ?? 0);
  g.fillStyle = 'rgba(255, 120, 150, 0.55)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 96, 150, 26, 16, 0, 0, 7); g.fill(); }
  g.fillStyle = g.strokeStyle = '#3a1d0a'; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 58 + lx, cy = 108 + ly;
    if (e.mood === 'happy' || open < 0.15) {
      g.lineWidth = 11;
      g.beginPath();
      if (e.mood === 'happy') g.arc(cx, cy + 12, 22, Math.PI * 1.15, Math.PI * 1.85);
      else g.arc(cx, cy - 12, 22, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
    } else {
      g.beginPath(); g.ellipse(cx, cy, 19, 27 * open, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + 6, cy - 9 * open, 7, 0, 7); g.fill(); g.fillStyle = '#3a1d0a';
    }
  }
  const m = e.mouth ?? 0, mx = W / 2 + lx * 0.6;
  if (m > 0.08) { g.beginPath(); g.ellipse(mx, 166, 18 - m * 4, 5 + m * 18, 0, 0, 7); g.fill(); }
  else { g.lineWidth = 9; g.beginPath(); g.arc(mx, 150, 20, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); }
}

export function createStar({ aspect }) {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  const geo = smoothNormals(
    new THREE.ExtrudeGeometry(starShape(0.62, 0.36, 0.32), { depth: 0.14, bevelEnabled: true, bevelSize: 0.13, bevelThickness: 0.13, bevelSegments: 6, curveSegments: 10 }).translate(0, 0, -0.07),
    1e-3,
  );
  const mat = toon(0xffd23f, { emissive: 0xffa514, emissiveIntensity: 0.55 });
  const body = new THREE.Mesh(geo, mat);
  body.castShadow = true;
  rig.add(body);

  const canvas = document.createElement('canvas');
  canvas.width = 320; canvas.height = 256;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.64), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  face.position.set(0, -0.05, 0.215);
  face.userData.noOutline = true;
  rig.add(face);

  // Hale: kameraya dönük yumuşak ışık lekesi.
  const hc = document.createElement('canvas');
  hc.width = hc.height = 128;
  const hg = hc.getContext('2d');
  const grad = hg.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,230,150,0.9)'); grad.addColorStop(0.35, 'rgba(255,200,90,0.28)'); grad.addColorStop(1, 'rgba(255,180,60,0)');
  hg.fillStyle = grad; hg.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hc), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.scale.setScalar(4.2);
  halo.position.z = -0.3;
  root.add(halo);

  // Işık yıldızın içinde değil, biraz üstünde ve önünde durur: ters-kare düşüş yakın yüzeyleri patlatmasın.
  const light = new THREE.PointLight(0xffc860, 0, 16, 1.6);
  light.position.set(0, 2.1, 1.3);
  root.add(light);
  outline(root, { aspect, thickness: 0.004, color: 0x7a3d05 });

  return {
    root,
    /** { x, y, z, rotZ, rotY, scale, squash, glow, light, face: { mood, blink, lookX, lookY, mouth } } */
    /** Yıldızı (yalnızca yatayda) kameraya döndürür. */
    face(camera) {
      root.rotation.y = Math.atan2(camera.position.x - root.position.x, camera.position.z - root.position.z);
    },
    apply(p) {
      root.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s), k = p.scale ?? 1;
      rig.scale.set(inv * k, s * k, k);
      rig.rotation.set(0, p.rotY ?? 0, p.rotZ ?? 0);
      const glow = p.glow ?? 1;
      mat.emissiveIntensity = 0.22 + glow * 0.16;
      halo.material.opacity = Math.min(0.42, 0.24 * glow);
      halo.scale.setScalar(2.7 + glow * 0.8);
      light.intensity = p.light ?? 0;
      drawFace(g, canvas.width, canvas.height, p.face ?? {});
      tex.needsUpdate = true;
    },
  };
}
