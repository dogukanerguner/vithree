// Parametrik çizgi film karakteri. Tek iskelet, çok görünüm:
//   createCharacter({ kind: 'robot' | 'critter' | 'blob', color, accent, ears, scale })
// Bütün türler aynı poz arayüzünü paylaşır; bu yüzden her eylem (yürü, zıpla, el salla…) hepsinde çalışır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPattern } from './patterns.js';
import { toon, outline } from 'vithree';

const INK = '#2b1b3a';

function drawScreenFace(g, W, H, e, eye) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0b1030';
  g.beginPath(); g.roundRect(0, 0, W, H, 70); g.fill();
  g.fillStyle = g.strokeStyle = eye; g.lineCap = 'round';
  const lx = (e.lookX ?? 0) * 30, ly = (e.lookY ?? 0) * 22, open = 1 - (e.blink ?? 0);
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 112 + lx, cy = 128 + ly;
    if (e.mood === 'happy') { g.lineWidth = 24; g.beginPath(); g.arc(cx, cy + 26, 44, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    else if (e.mood === 'wow') {
      g.beginPath(); g.ellipse(cx, cy, 50, 54 * Math.max(open, 0.08), 0, 0, 7); g.fill();
      g.fillStyle = '#0b1030'; g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill(); g.fillStyle = eye;
    } else {
      const h = (e.mood === 'sad' ? 70 : 100) * Math.max(open, 0.08);
      g.beginPath(); g.roundRect(cx - 32, cy - h / 2, 64, h, 30); g.fill();
      if (e.mood === 'sad' || e.mood === 'angry') {
        const d = e.mood === 'sad' ? s : -s;
        g.fillStyle = '#0b1030';
        g.beginPath(); g.moveTo(cx - d * 50, cy - 62); g.lineTo(cx + d * 50, cy - 62); g.lineTo(cx + d * 50, cy - 8); g.closePath(); g.fill();
        g.fillStyle = eye;
      }
    }
  }
  mouth(g, W / 2 + lx * 0.5, 246, e, 1.5);
}

function drawSkinFace(g, W, H, e) {
  g.clearRect(0, 0, W, H);
  const lx = (e.lookX ?? 0) * 22, ly = (e.lookY ?? 0) * 16, open = 1 - (e.blink ?? 0);
  g.fillStyle = 'rgba(255, 110, 150, 0.5)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(W / 2 + s * 150, 196, 34, 22, 0, 0, 7); g.fill(); }
  g.fillStyle = g.strokeStyle = INK; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const cx = W / 2 + s * 92 + lx, cy = 138 + ly;
    if (e.mood === 'happy' || open < 0.15) {
      g.lineWidth = 15; g.beginPath();
      if (e.mood === 'happy') g.arc(cx, cy + 16, 30, Math.PI * 1.15, Math.PI * 1.85); else g.arc(cx, cy - 16, 30, Math.PI * 0.2, Math.PI * 0.8);
      g.stroke();
    } else {
      const big = e.mood === 'wow' ? 1.3 : 1;
      g.beginPath(); g.ellipse(cx, cy, 27 * big, 38 * big * open, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + 9, cy - 13 * open, 10 * big, 0, 7); g.fill(); g.fillStyle = INK;
      if (e.mood === 'sad' || e.mood === 'angry') {
        const d = e.mood === 'sad' ? 1 : -1;
        g.lineWidth = 12; g.beginPath(); g.moveTo(cx - s * 36, cy - 58 - d * 14); g.lineTo(cx + s * 30, cy - 58 + d * 14); g.stroke();
      }
    }
  }
  if (!e.beak) mouth(g, W / 2 + lx * 0.6, 222, e, 1.15); // gagalı türlerde ağzı gaga oynatır
}

function mouth(g, x, y, e, k) {
  const m = e.mouth ?? 0;
  if (m > 0.08) { g.beginPath(); g.ellipse(x, y, (20 - m * 4) * k, (4 + m * 20) * k, 0, 0, 7); g.fill(); return; }
  g.lineWidth = 8 * k; g.beginPath();
  if (e.mood === 'sad' || e.mood === 'angry') g.arc(x, y + 20 * k, 20 * k, Math.PI * 1.2, Math.PI * 1.8);
  else if (e.mood === 'wow') g.ellipse(x, y, 9 * k, 11 * k, 0, 0, 7);
  else g.arc(x, y - 16 * k, 22 * k, Math.PI * 0.18, Math.PI * 0.82);
  g.stroke();
}

const KINDS = {
  robot: { head: 'box', face: 'screen', ears: 'bolts', topper: 'antenna', bodyR: 0.4, bodyH: 0.3, headY: 1.22, shoulder: 0.5 },
  critter: { head: 'ball', face: 'skin', ears: 'bunny', topper: null, bodyR: 0.37, bodyH: 0.26, headY: 1.16, shoulder: 0.45, headR: 0.58 },
  blob: { head: 'ball', face: 'skin', ears: 'none', topper: 'sprout', bodyR: 0.3, bodyH: 0.08, headY: 0.88, shoulder: 0.4, headR: 0.62, legLen: 0.1, armLen: 0.16, belly: false },
  // Çocuk: ten rengi kafa, saç, tişört (color) ve pantolon (limbColor).
  kid: { head: 'ball', face: 'skin', ears: 'human', topper: null, bodyR: 0.29, bodyH: 0.3, headY: 1.24, shoulder: 0.37, headR: 0.5, legLen: 0.32, armLen: 0.34, belly: false, skin: '#f3c7a1', sleeves: true, hair: 'short' },
  // Kuş: gaga konuşurken açılır, kollar kanattır.
  bird: { head: 'ball', face: 'skin', ears: 'none', topper: 'tuft', bodyR: 0.36, bodyH: 0.12, headY: 0.97, shoulder: 0.36, headR: 0.5, legLen: 0.14, armLen: 0.2, belly: true, wings: true, beak: true },
};
export const CHARACTER_KINDS = Object.keys(KINDS);

export function createCharacter({ kind = 'robot', color = '#2ec4b6', accent = '#ff8a3d', headColor, skin, limbColor = '#3a3470', eye = '#7ff4ff', ears, hair, hairColor = '#5a3825', hat, hatColor, pattern, scale = 1, aspect = 16 / 9 } = {}) {
  const K = KINDS[kind] ?? KINDS.robot;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);
  root.scale.setScalar(scale);
  const mBody = toon(color), mHead = toon(headColor ?? skin ?? K.skin ?? (K.head === 'box' ? '#f6f2ea' : color)), mAccent = toon(accent), mLimb = toon(limbColor), mWhite = toon('#f6f2ea');
  if (pattern != null && pattern !== false) {
    // Kumaş: gövde (ve kollu türlerde kollar) desenle kaplanır. Renk verilmezse gövde rengi ve vurgu rengi kullanılır.
    const p = typeof pattern === 'object' && !Array.isArray(pattern) ? pattern : { use: pattern };
    const pat = createPattern({ colors: p.palette == null ? [color, accent] : undefined, ...p });
    mBody.map = pat.use(Math.max(1, Math.round(1.9 / (p.scale ?? 0.6))), (1.3 / (p.scale ?? 0.6)) * pat.aspect);
    mBody.color.set('#ffffff');
  }
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = rig) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const legLen = K.legLen ?? 0.18, hip = 0.32 + legLen;
  const bodyY = hip + K.bodyR * 0.7 + K.bodyH / 2;
  mesh(new THREE.CapsuleGeometry(K.bodyR, K.bodyH, 8, 24), mBody, 0, bodyY);
  if (K.belly ?? true) mesh(new THREE.SphereGeometry(0.2, 24, 16), mWhite, 0, bodyY + 0.02, K.bodyR * 0.68).scale.set(1, 1, 0.55);
  if (K.wings) mesh(new THREE.ConeGeometry(0.13, 0.36, 12), mBody, 0, bodyY - 0.08, -K.bodyR - 0.08).rotation.x = -1.15; // kuyruk

  const head = new THREE.Group();
  head.position.set(0, K.headY, 0);
  rig.add(head);
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 320;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  let face, headTop;
  if (K.head === 'box') {
    mesh(new RoundedBoxGeometry(1.2, 0.92, 0.96, 6, 0.32), mHead, 0, 0.5, 0, head);
    face = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.59), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, color: new THREE.Color(1.35, 1.35, 1.35) }));
    face.position.set(0, 0.5, 0.486);
    head.add(face);
    headTop = 0.95;
  } else {
    const r = K.headR;
    const skull = mesh(new THREE.SphereGeometry(r, 40, 28), mHead, 0, 0.46, 0, head);
    skull.scale.set(1.08, 0.94, 0.96);
    // Yüz: kafanın önüne oturan küre parçası (düz plaka gibi havada durmaz).
    face = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.012, 32, 20, Math.PI / 2 - 0.86, 1.72, Math.PI / 2 - 0.62, 1.12),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    skull.add(face);
    headTop = 0.46 + r * 0.9;
  }
  face.userData.noOutline = true;

  // Gaga: üst parça sabit, alt parça konuşurken açılır.
  let beakLow = null;
  if (K.beak) {
    const r = K.headR, bz = r * 0.9, by = 0.46 - r * 0.2;
    const up = mesh(new THREE.ConeGeometry(0.13, 0.3, 14), mAccent, 0, by + 0.02, bz + 0.1, head); up.rotation.x = Math.PI / 2; up.scale.set(1.15, 1, 0.6);
    beakLow = new THREE.Group(); beakLow.position.set(0, by - 0.03, bz - 0.02); head.add(beakLow);
    const lo = mesh(new THREE.ConeGeometry(0.11, 0.24, 14), mAccent, 0, 0, 0.1, beakLow); lo.rotation.x = Math.PI / 2; lo.scale.set(1.1, 1, 0.45);
  }

  // Saç: kafatasını saran küre parçaları; alın açıkta kalsın diye arkaya yatırılır.
  const hairKind = hair ?? K.hair ?? 'none';
  if (hairKind !== 'none' && K.head === 'ball') {
    const r = K.headR, mHair = toon(hairColor), hg = new THREE.Group();
    hg.position.set(0, 0.46, 0); hg.scale.set(1.08, 0.94, 0.96); head.add(hg);
    const cap = (theta, tilt) => { const m = mesh(new THREE.SphereGeometry(r * 1.05, 36, 22, 0, Math.PI * 2, 0, theta), mHair, 0, 0, 0, hg); m.rotation.x = tilt; return m; };
    if (hairKind === 'bob' || hairKind === 'long') cap(Math.PI * (hairKind === 'long' ? 0.8 : 0.66), -0.78); else cap(Math.PI * 0.5, -0.42);
    if (hairKind === 'spiky') for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, c = mesh(new THREE.ConeGeometry(0.11, 0.3, 8), mHair, Math.sin(a) * r * 0.5, r * 0.92, Math.cos(a) * r * 0.5 - 0.08, hg); c.rotation.set(Math.cos(a) * 0.5 - 0.2, 0, -Math.sin(a) * 0.5); }
    if (hairKind === 'bun') mesh(new THREE.SphereGeometry(r * 0.36, 20, 14), mHair, 0, r * 1.12, -r * 0.3, hg);
    if (hairKind === 'pigtails') for (const sd of [-1, 1]) mesh(new THREE.SphereGeometry(r * 0.3, 20, 14), mHair, sd * r * 1.08, r * 0.1, -r * 0.15, hg).scale.set(0.85, 1.25, 0.85);
  }

  const earKind = ears ?? K.ears;
  for (const s of [-1, 1]) {
    if (earKind === 'bolts') mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 24), mAccent, s * 0.64, 0.5, 0, head).rotation.z = Math.PI / 2;
    if (earKind === 'bunny') { const e = mesh(new THREE.CapsuleGeometry(0.1, 0.46, 6, 14), mHead, s * 0.26, headTop + 0.22, -0.05, head); e.rotation.z = -s * 0.16; e.userData.ear = s; }
    if (earKind === 'bear') mesh(new THREE.SphereGeometry(0.19, 20, 14), mHead, s * 0.44, headTop - 0.08, -0.04, head);
    if (earKind === 'human') mesh(new THREE.SphereGeometry(0.1, 16, 12), mHead, s * K.headR * 1.04, 0.42, 0, head).scale.set(0.55, 1, 0.8);
    if (earKind === 'cat') { const e = mesh(new THREE.SphereGeometry(0.2, 16, 12), mHead, s * 0.36, headTop - 0.02, -0.04, head); e.scale.set(0.75, 1.25, 0.5); e.rotation.z = -s * 0.35; }
  }
  const topper = new THREE.Group();
  topper.position.set(0, headTop, 0);
  head.add(topper);
  let bulbMat = null;
  // Şapka: her türe takılabilir; takılıysa türün kendi tepe süsü çizilmez.
  if (hat) {
    const mHat = toon(hatColor ?? accent), w = K.head === 'box' ? 0.5 : K.headR * 0.86, hg = new THREE.Group();
    hg.position.set(0, headTop - (K.head === 'box' ? 0.03 : K.headR * 0.22), 0); head.add(hg);
    if (hat === 'party') { mesh(new THREE.ConeGeometry(w * 0.5, 0.6, 20), mHat, 0, 0.3, 0, hg); mesh(new THREE.SphereGeometry(0.07, 14, 10), mWhite, 0, 0.62, 0, hg); }
    if (hat === 'cap') { mesh(new THREE.SphereGeometry(w, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), mHat, 0, -0.02, 0, hg).scale.set(1.08, 0.8, 1); mesh(new THREE.CylinderGeometry(w * 0.72, w * 0.72, 0.04, 24), mHat, 0, 0, w * 0.75, hg).scale.set(1, 1, 0.9); }
    if (hat === 'beanie') { mesh(new THREE.SphereGeometry(w * 1.06, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), mHat, 0, -0.05, 0, hg); mesh(new THREE.SphereGeometry(0.1, 14, 10), mWhite, 0, w * 1.04, 0, hg); }
    if (hat === 'crown') { mesh(new THREE.CylinderGeometry(w * 0.62, w * 0.58, 0.16, 24, 1, true), toon(hatColor ?? '#ffd23f'), 0, 0.08, 0, hg); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; mesh(new THREE.ConeGeometry(0.07, 0.18, 8), toon(hatColor ?? '#ffd23f'), Math.sin(a) * w * 0.6, 0.24, Math.cos(a) * w * 0.6, hg); } }
    if (hat === 'top') { mesh(new THREE.CylinderGeometry(w * 0.55, w * 0.55, 0.46, 24), mHat, 0, 0.26, 0, hg); mesh(new THREE.CylinderGeometry(w * 0.9, w * 0.9, 0.04, 28), mHat, 0, 0.04, 0, hg); }
  } else if (K.topper === 'tuft') {
    for (const sd of [-1, 0, 1]) { const f = mesh(new THREE.CapsuleGeometry(0.035, 0.16, 4, 8), mBody, sd * 0.07, 0.06, 0, topper); f.rotation.z = -sd * 0.45; }
  } else if (K.topper === 'antenna') {
    mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), mLimb, 0, 0.16, 0, topper);
    bulbMat = toon(accent, { emissive: accent, emissiveIntensity: 1.2 });
    mesh(new THREE.SphereGeometry(0.1, 20, 14), bulbMat, 0, 0.38, 0, topper);
  } else if (K.topper === 'sprout') {
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), toon('#3fa873'), 0, 0.08, 0, topper);
    for (const s of [-1, 1]) { const leaf = mesh(new THREE.SphereGeometry(0.11, 16, 12), toon('#6ddc7a'), s * 0.1, 0.2, 0, topper); leaf.scale.set(1.2, 0.45, 0.7); leaf.rotation.z = s * 0.5; }
  }

  const limb = (x, y, len, r, mat) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    rig.add(pivot);
    pivot.userData.limb = mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat, 0, -len / 2 - r * 0.4, 0, pivot);
    return pivot;
  };
  const armLen = K.armLen ?? 0.3, shoulderY = bodyY + K.bodyH / 2 + K.bodyR * 0.3;
  const mArm = K.sleeves || K.wings ? mBody : mLimb;
  const armL = limb(K.shoulder, shoulderY, armLen, 0.085, mArm), armR = limb(-K.shoulder, shoulderY, armLen, 0.085, mArm);
  if (K.wings) for (const a of [armL, armR]) a.userData.limb.scale.set(0.85, 1.35, 2.9); // kanat: yassı ve geniş
  else for (const a of [armL, armR]) mesh(new THREE.SphereGeometry(0.135, 20, 14), K.head === 'box' ? mWhite : mHead, 0, -armLen - 0.17, 0, a);
  const legL = limb(0.19, hip, legLen, 0.1, mLimb), legR = limb(-0.19, hip, legLen, 0.1, mLimb);
  for (const l of [legL, legR]) mesh(new RoundedBoxGeometry(0.27, 0.17, 0.4, 4, 0.08), mAccent, 0, -legLen - 0.235, 0.07, l);

  // Duygu balonu (!, ?, ♥, ♪ …)
  const ec = document.createElement('canvas');
  ec.width = ec.height = 160;
  const eg = ec.getContext('2d');
  const etex = new THREE.CanvasTexture(ec);
  etex.colorSpace = THREE.SRGBColorSpace;
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: etex, depthTest: false, depthWrite: false, toneMapped: false }));
  bubble.renderOrder = 900;
  bubble.visible = false;
  root.add(bubble);
  let shown = null;
  const height = K.headY + headTop + 0.1;

  outline(root, { aspect });
  const draw = K.face === 'screen' ? (e) => drawScreenFace(g, 512, 320, e, eye) : (e) => drawSkinFace(g, 512, 320, e);

  return {
    root, kind, height: height * scale,
    /**
     * { x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt, armL, armR, swingL, swingR,
     *   walk: { phase, amount }, topper, bulb, visible,
     *   face: { mood: 'normal'|'happy'|'sad'|'wow'|'angry', blink, lookX, lookY, mouth },
     *   emote: { char, k } }
     */
    apply(p) {
      root.visible = p.visible ?? true;
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0;
      root.position.set(p.x ?? 0, ((p.y ?? 0) + Math.abs(Math.sin(ph)) * 0.07 * w) * scale, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s);
      rig.scale.set(inv, s, inv);
      rig.rotation.set(p.lean ?? 0, 0, (p.tilt ?? 0) + Math.sin(ph) * 0.05 * w);
      head.rotation.set(p.headPitch ?? 0, p.headYaw ?? 0, p.headTilt ?? 0);
      armL.rotation.set((p.swingL ?? 0) - Math.sin(ph) * 0.7 * w, 0, p.armL ?? 0.12);
      armR.rotation.set((p.swingR ?? 0) + Math.sin(ph) * 0.7 * w, 0, -(p.armR ?? 0.12));
      const sit = p.sit ?? 0; // otururken bacaklar öne uzanır
      legL.rotation.x = Math.sin(ph) * 0.75 * w - 1.45 * sit;
      legR.rotation.x = -Math.sin(ph) * 0.75 * w - 1.45 * sit;
      topper.rotation.z = p.topper ?? 0;
      if (bulbMat) bulbMat.emissiveIntensity = p.bulb ?? 1.2;
      draw(K.beak ? { ...p.face, beak: true } : p.face ?? {});
      if (beakLow) beakLow.rotation.x = (p.face?.mouth ?? 0) * 0.55;
      tex.needsUpdate = true;

      const em = p.emote;
      bubble.visible = !!em && em.k > 0.01;
      if (bubble.visible) {
        if (shown !== em.char) {
          shown = em.char;
          eg.clearRect(0, 0, 160, 160);
          eg.fillStyle = '#ffffff'; eg.strokeStyle = INK; eg.lineWidth = 7;
          eg.beginPath(); eg.arc(80, 74, 62, 0, 7); eg.fill(); eg.stroke();
          eg.beginPath(); eg.moveTo(58, 128); eg.lineTo(70, 156); eg.lineTo(92, 132); eg.fill(); eg.stroke();
          eg.fillStyle = '#ffffff'; eg.fillRect(60, 118, 32, 12);
          eg.fillStyle = em.char === '♥' ? '#ff4d7a' : em.char === 'z' ? '#5b8cff' : em.char === '♪' ? '#7b5cff' : em.char === '!' ? '#ff6b35' : INK;
          eg.font = '900 84px Inter, system-ui, sans-serif'; eg.textAlign = 'center'; eg.textBaseline = 'middle';
          eg.fillText(em.char, 80, 78);
          etex.needsUpdate = true;
        }
        bubble.position.set(0.55, height + 0.35 + em.k * 0.12, 0);
        bubble.scale.setScalar(0.85 * em.k);
      }
    },
  };
}
