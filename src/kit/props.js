// Sahne eşyaları. Karakterlerle aynı arayüz: createProp({ kind }) → { root, height, apply(pose) }.
// Kadroya `kind: 'ball' | 'gift' | 'balloon'` ile eklenir; oyuncular 'hold', 'give', 'drop' ile kullanır.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, outline } from 'vithree';
import { createPattern } from './patterns.js';

export const PROP_KINDS = ['ball', 'gift', 'balloon', 'umbrella', 'sign'];

export function createProp({ kind = 'ball', color = '#ff5d73', accent = '#ffd23f', pattern, scale = 1, aspect = 16 / 9, text = '', ink } = {}) {
  if (!PROP_KINDS.includes(kind)) throw new Error(`Unknown prop kind "${kind}" (known: ${PROP_KINDS.join(', ')})`);
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(scale);
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; body.add(m); return m; };
  // Desenli eşya: top, kutu ve balonun ana yüzeyi desenle kaplanır.
  let skin = null;
  if (pattern != null && pattern !== false) {
    const p = typeof pattern === 'object' && !Array.isArray(pattern) ? pattern : { use: pattern };
    const pat = createPattern({ colors: p.palette == null ? [color, accent] : undefined, ...p });
    skin = (rx, ry) => toon('#ffffff', { map: pat.use(rx, ry * pat.aspect) });
  }
  const main = (rx = 2, ry = 1, extra) => (skin ? Object.assign(skin(rx, ry), extra) : toon(color, extra));
  let height = 0.6, spinner = null;
  if (kind === 'ball') {
    spinner = new THREE.Group();
    spinner.position.y = 0.3;
    body.add(spinner);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 20), main(4, 2));
    ball.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 40), toon(accent));
    band.userData.noOutline = true;
    spinner.add(ball, band);
  } else if (kind === 'gift') {
    add(new RoundedBoxGeometry(0.56, 0.46, 0.56, 4, 0.06), main(2, 2), 0, 0.23, 0);
    add(new RoundedBoxGeometry(0.6, 0.12, 0.6, 4, 0.04), main(2, 2), 0, 0.5, 0);
    add(new THREE.BoxGeometry(0.12, 0.585, 0.61), toon(accent), 0, 0.285, 0).userData.noOutline = true;
    add(new THREE.BoxGeometry(0.61, 0.585, 0.12), toon(accent), 0, 0.285, 0).userData.noOutline = true;
    for (const s of [-1, 1]) { const b = add(new THREE.SphereGeometry(0.12, 16, 12), toon(accent), s * 0.11, 0.62, 0); b.scale.set(1, 0.6, 0.7); b.rotation.z = s * 0.5; }
    height = 0.75;
  } else if (kind === 'umbrella') {
    // Şemsiye: kök, sapın alt ucudur (el). Sekiz dilimli kubbe iki renkle sırayla boyanır.
    const H = 1.32, R = 0.78;
    add(new THREE.CylinderGeometry(0.02, 0.02, H, 8), toon('#5a4a6a'), 0, H / 2, 0);
    add(new THREE.TorusGeometry(0.07, 0.022, 8, 14, Math.PI), toon('#5a4a6a'), 0.07, 0.0, 0).rotation.z = Math.PI;
    for (let i = 0; i < 8; i++) {
      const g = new THREE.SphereGeometry(R, 6, 10, (i / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI * 0.42);
      const m = add(g, i % 2 ? toon(accent, { side: THREE.DoubleSide }) : Object.assign(main(1, 1), { side: THREE.DoubleSide }), 0, H - R * 0.62, 0);
      m.scale.y = 0.62;
    }
    add(new THREE.SphereGeometry(0.045, 12, 8), toon(accent), 0, H + 0.03, 0);
    height = H + 0.1;
  } else if (kind === 'sign') {
    // Tabela: çubuğun ucunda yazılı levha. Yazı tuvale çizilir; iki yüzü de okunur.
    const lines = String(text || '!').split('\n').slice(0, 3), px = 120, c = document.createElement('canvas'), g = c.getContext('2d');
    g.font = `900 ${px}px Inter, system-ui, sans-serif`;
    const tw = Math.max(...lines.map((l) => g.measureText(l).width)), W = Math.ceil(Math.max(tw + px * 0.9, px * 2.4)), Hc = Math.ceil(px * (lines.length * 1.15 + 0.7));
    c.width = W; c.height = Hc;
    g.fillStyle = color; g.fillRect(0, 0, W, Hc);
    g.strokeStyle = accent; g.lineWidth = px * 0.14; g.strokeRect(px * 0.07, px * 0.07, W - px * 0.14, Hc - px * 0.14);
    g.font = `900 ${px}px Inter, system-ui, sans-serif`; g.fillStyle = ink ?? '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, W / 2, Hc / 2 + (i - (lines.length - 1) / 2) * px * 1.15 + px * 0.04));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const bh = 0.62, bw = Math.min(1.7, (bh * W) / Hc), by = 1.25 + bh / 2;
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 8), toon('#c9a36a'), 0, 0.65, 0);
    add(new RoundedBoxGeometry(bw + 0.06, bh + 0.06, 0.05, 3, 0.02), toon(accent), 0, by, 0);
    for (const s of [1, -1]) { const f = add(new THREE.PlaneGeometry(bw, bh), toon('#ffffff', { map: tex }), 0, by, s * 0.027); f.rotation.y = s > 0 ? 0 : Math.PI; f.userData.noOutline = true; f.castShadow = false; }
    height = by + bh / 2;
  } else {
    // Balon: kök, ipin ucudur; gövde yukarıda süzülür.
    const b = add(new THREE.SphereGeometry(0.36, 32, 22), skin ? main(4, 2) : toon(color, { emissive: color, emissiveIntensity: 0.12 }), 0, 1.15, 0);
    b.scale.set(1, 1.18, 1);
    add(new THREE.ConeGeometry(0.06, 0.09, 10), toon(color), 0, 0.71, 0);
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.68, 5), toon('#fff6e0'), 0, 0.34, 0).userData.noOutline = true;
    height = 1.6;
  }
  outline(root, { aspect });
  return {
    root, kind, isProp: true, height: height * scale,
    apply(p) {
      root.visible = p.visible ?? true;
      root.position.set(p.x ?? 0, (p.y ?? 0) * 1, p.z ?? 0);
      root.rotation.y = p.rotY ?? 0;
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s);
      body.scale.set(inv, s, inv);
      if (spinner) spinner.rotation.x = (p.walk?.phase ?? 0) * 0.9;
      if (kind === 'umbrella') body.rotation.z = 0.05 * Math.sin((p.time ?? 0) * 1.1);
      if (kind === 'balloon') { body.rotation.z = 0.12 * Math.sin((p.time ?? 0) * 1.3 + 1); body.rotation.x = 0.08 * Math.sin((p.time ?? 0) * 0.9); }
    },
  };
}
