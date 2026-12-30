// Sahne eşyaları. Karakterlerle aynı arayüz: createProp({ kind }) → { root, height, apply(pose) }.
// Kadroya `kind: 'ball' | 'gift' | 'balloon'` ile eklenir; oyuncular 'hold', 'carry', 'give', 'drop' ile kullanır.
// Yiyecekler (FOOD_KINDS) `eat` ile ısırık ısırık azalır: poz.eaten (0–1) kalan miktarı belirler, kareler arasında durum tutulmaz.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, outline } from 'vithree';
import { createPattern } from './patterns.js';
import { buildRealProp } from './props-real.js';
import { MORE_KINDS, buildMore, createSteam } from './props-more.js';

export const PROP_KINDS = ['ball', 'gift', 'balloon', 'umbrella', 'sign', 'apple', 'carrot', 'bone', 'fish', 'cake', 'cup', 'book', 'phone', 'plate', 'tray', 'letter', 'key', 'flower', 'bouquet', 'bag', 'lantern', 'toy', 'bowl', 'shape'];
/** Yenebilen eşyalar: `eat` bunlardan ısırık alır. */
export const FOOD_KINDS = ['apple', 'carrot', 'bone', 'fish', 'cake', 'cup', 'bowl'];
const FOOD_COLORS = { apple: ['#e5383b', '#6ddc7a'], carrot: ['#ff8a3d', '#58b368'], bone: ['#f6f2ea', '#e3dccd'], fish: ['#5fb7e5', '#ffd23f'], cake: ['#ff9ec2', '#d8d2e6'], cup: ['#6f8cff', '#ff5d73'] };

/** Betikle tarif edilen eşyada (kind: shape) bir metre bu kadar sahne birimidir: 1,7 m'lik yetişkin 2,2 birimdir. */
export const SHAPE_METRE = 1.3;
export function createProp({ kind = 'ball', color, accent, pattern, scale = 1, aspect = 16 / 9, text = '', ink, style, fill, lit, hot = false, model = null, height: tall = null } = {}) {
  if (style != null && style !== 'toon' && style !== 'real') throw new Error(`Unknown prop style "${style}" (known: toon, real)`);
  if (!PROP_KINDS.includes(kind)) throw new Error(`Unknown prop kind "${kind}" (known: ${PROP_KINDS.join(', ')})`);
  if (fill != null && !['kibble', 'water', 'milk', 'empty'].includes(fill)) throw new Error(`Unknown fill "${fill}" (known: kibble, water, milk, empty)`);
  const given = { fill, lit, color, accent, text, ink }; // yazılmamış renk gerçekçi eşyada malzemenin kendi rengidir
  color ??= FOOD_COLORS[kind]?.[0] ?? '#ff5d73'; accent ??= FOOD_COLORS[kind]?.[1] ?? '#ffd23f';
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
  // size: taşıyana sığdırmak için genişlik; grip: ağızda taşınırken tutulan noktanın (ortanın) yüksekliği.
  let height = 0.6, spinner = null, size = 0.6, grip = 0.3, bite = null, open = null, steam = null;
  const cream = '#fff3d6';
  if (kind === 'shape') {
    // Betikten kurulmuş katı (shape.js → loadShape): film.js yükleyip `model` olarak verir. Tabanı yere, ekseni ortaya oturtulur.
    if (!model?.scene) throw new Error('A "shape" prop needs its solid: pass model: await loadShape(script)');
    const [sx, sy, sz] = model.size, k = tall != null ? tall / Math.max(sy, 1e-6) : SHAPE_METRE, c = new THREE.Box3().setFromObject(model.scene).getCenter(new THREE.Vector3());
    model.scene.scale.setScalar(k); model.scene.position.set(-c.x * k, (sy / 2 - c.y) * k, -c.z * k);
    body.add(model.scene);
    // Çizgi film setinde betiğin malzemeleri düz boyaya döner (renk kalır, cam yarı saydam olur); gerçekçi sette olduğu gibi kalır.
    model.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      if (style === 'real') { o.userData.noOutline = true; return; }
      const m = o.material, glass = m.transmission > 0.3;
      o.material = toon(`#${m.color.getHexString()}`, glass ? { transparent: true, opacity: 0.45 } : {}); m.dispose();
    });
    height = sy * k; size = Math.max(sx, sz) * k; grip = height / 2;
  } else if (MORE_KINDS.includes(kind)) { const R = buildMore(kind, given, body, style === 'real'); height = R.height; size = R.size; grip = R.grip; bite = R.bite ?? null; open = R.open ?? null; }
  else if (style === 'real') { // insanın yanında: gerçek malzemeler (props-real.js); film.js bunu hayvanlarla aynı kurala göre seçer
    const R = buildRealProp(kind, given, body, skin && ((rx, ry) => skin(rx, ry).map));
    height = R.height; size = R.size; grip = R.grip; spinner = R.spinner ?? null; bite = R.bite ?? null;
  } else if (kind === 'ball') {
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
  } else if (kind === 'apple') {
    // Elma: her ısırıkta bir dilim eksilir (kapalı dilimler: içi görünür, kontur bozulmaz); sonunda koçan kalır.
    const R = 0.21, N = 6, wedges = [], mSkin = main(2, 1), mFlesh = toon(cream), prof = [];
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; prof.push(new THREE.Vector2(Math.sin(a) * R * (1 + 0.1 * Math.sin(a)), -Math.cos(a) * R * 0.92)); }
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group(); g.position.y = R * 0.92; g.rotation.y = (i / N) * Math.PI * 2 + 0.5; body.add(g);
      const w = new THREE.Mesh(new THREE.LatheGeometry(prof, 6, 0, (Math.PI * 2) / N), mSkin); w.castShadow = true; g.add(w);
      for (const sd of [0, 1]) { const f = new THREE.Mesh(new THREE.CircleGeometry(R * 0.93, 14, -Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ color: cream, side: THREE.DoubleSide })); f.scale.set(1.04, 0.95, 1); f.rotation.y = -Math.PI / 2 + (sd ? (Math.PI * 2) / N : 0); f.userData.noOutline = true; g.add(f); }
      wedges.push(g);
    }
    add(new THREE.CapsuleGeometry(0.035, R * 1.2, 4, 10), mFlesh, 0, R * 0.92, 0);
    add(new THREE.CylinderGeometry(0.012, 0.016, 0.1, 6), toon('#6b4a2b'), 0.01, R * 1.9, 0).rotation.z = -0.25;
    const leaf = add(new THREE.SphereGeometry(0.07, 12, 8), toon(accent), 0.07, R * 1.95, 0); leaf.scale.set(1.2, 0.3, 0.6); leaf.rotation.z = 0.4;
    height = R * 2.1; size = R * 2; grip = R * 0.92;
    // Öndeki (kameraya bakan) dilimler önce gider: ısırık görünür.
    const order = wedges.map((w, i) => [Math.cos(Math.PI / N + w.rotation.y), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    bite = (e) => { const gone = Math.round(e * (N - 1)); order.forEach((i, k) => { wedges[i].visible = k >= gone; }); };
  } else if (kind === 'carrot') {
    // Havuç: yan yatar; ucu +x'tedir. Isırıklar uçtan başlar, parça parça kısalır.
    const L = 0.6, N = 4, segs = [], g = new THREE.Group(); g.position.y = 0.1; g.rotation.z = -Math.PI / 2; body.add(g);
    for (let i = 0; i < N; i++) { const r0 = 0.1 - 0.075 * (i / N), r1 = 0.1 - 0.075 * ((i + 1) / N), m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, L / N, 14), main(1, 1)); m.position.y = -L / 2 + (i + 0.5) * (L / N); m.castShadow = true; g.add(m); segs.push(m); }
    for (const a of [-0.5, 0, 0.5]) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 8), toon(accent)); lf.position.set(Math.sin(a) * 0.08, -L / 2 - 0.08, 0); lf.rotation.z = Math.PI + a; lf.castShadow = true; g.add(lf); }
    const cut = new THREE.Mesh(new THREE.CircleGeometry(1, 14), new THREE.MeshBasicMaterial({ color: '#ffc48a' })); cut.rotation.x = -Math.PI / 2; cut.userData.noOutline = true; cut.visible = false; g.add(cut);
    height = 0.2; size = L; grip = 0.1;
    bite = (e) => { const gone = Math.round(e * (N - 1)); segs.forEach((m, i) => { m.visible = i < N - gone; }); cut.visible = gone > 0; const r = 0.1 - 0.075 * ((N - gone) / N); cut.scale.setScalar(r * 0.8); cut.position.y = -L / 2 + (N - gone) * (L / N) + 0.002; g.position.x = (gone * (L / N)) / 2; };
  } else if (kind === 'bone') {
    // Kemik: yenmez, kemirilir; her ısırıkta biraz küçülür.
    const g = new THREE.Group(); g.position.y = 0.1; body.add(g);
    const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.36, 6, 12), main(1, 1)); sh.rotation.z = Math.PI / 2; sh.castShadow = true; g.add(sh);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), main(1, 1)); k.position.set(sx * 0.23, 0, sz * 0.055); k.castShadow = true; g.add(k); }
    height = 0.2; size = 0.62; grip = 0.1;
    bite = (e) => { g.scale.setScalar(1 - 0.45 * e); };
  } else if (kind === 'fish') {
    // Balık: yan yatar, başı +x'te. Baştan yenir: gövde boğumları eksilir, sonunda kuyruk kalır.
    const g = new THREE.Group(); g.position.y = 0.13; body.add(g);
    const parts = [[0.2, 0.13, 0.9], [0.05, 0.15, 1], [-0.1, 0.125, 1]].map(([x, r, sx]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), main(2, 1)); m.position.x = x; m.scale.set(1.25 * sx, 0.85, 0.5); m.castShadow = true; g.add(m); return m; });
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.2, 4), toon(accent)); tail.position.x = -0.3; tail.rotation.z = -Math.PI / 2; tail.scale.z = 0.3; tail.castShadow = true; g.add(tail);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 4), toon(accent)); fin.position.set(0.03, 0.13, 0); fin.scale.z = 0.3; g.add(fin);
    const eyes = [-1, 1].map((sd) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), toon('#2b1b3a')); m.position.set(0.27, 0.03, sd * 0.05); m.userData.noOutline = true; g.add(m); return m; });
    height = 0.28; size = 0.66; grip = 0.13;
    bite = (e) => { const gone = Math.round(e * 2); parts.forEach((m, i) => { m.visible = i >= gone; }); for (const m of eyes) m.visible = gone === 0; fin.visible = gone < 2; g.position.x = gone * 0.08; };
  } else if (kind === 'cake') {
    // Pasta: altı dilim; her ısırıkta bir dilim gider. Dilimler kapalı gövdelerdir (kesik yüzü dolu görünür).
    const R = 0.3, Hc = 0.24, N = 6, slices = [], th = (Math.PI * 2) / N;
    const pie = (r, h) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, r, 0, th, false); sh.lineTo(0, 0); const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 8 }); g.rotateX(-Math.PI / 2); return g; };
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group(); g.rotation.y = i * th + 0.3; body.add(g);
      const b = new THREE.Mesh(pie(R, Hc), toon('#eec07a')); b.castShadow = true; g.add(b);
      const ic = new THREE.Mesh(pie(R * 1.03, 0.07), main(1, 1)); ic.position.y = Hc; ic.castShadow = true; g.add(ic);
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), toon('#e5383b')); ch.position.set(Math.cos(th / 2) * R * 0.66, Hc + 0.1, -Math.sin(th / 2) * R * 0.66); g.add(ch);
      slices.push(g);
    }
    add(new THREE.CylinderGeometry(R * 1.2, R * 1.2, 0.025, 24), toon(accent), 0, 0.0125, 0);
    for (const g of slices) g.position.y = 0.025;
    height = Hc + 0.2; size = R * 2.4; grip = 0.02;
    const order = slices.map((g, i) => [-Math.sin(th / 2 + g.rotation.y), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]); // önce öndeki dilimler
    bite = (e) => { const gone = Math.round(e * N); order.forEach((i, k) => { slices[i].visible = k >= gone; }); };
  } else if (kind === 'cup') {
    // Bardak: içilir; her yudumda içecek alçalır ve pipet biraz daha çıkar. Kalın çeperli döner gövde: içi görünür.
    const Hc = 0.34, pts = [[0.1, 0], [0.135, Hc], [0.115, Hc], [0.085, 0.03], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y));
    add(new THREE.LatheGeometry(pts, 22), main(2, 1), 0, 0, 0);
    add(new THREE.CylinderGeometry(0.105, 0.1, 0.03, 18), main(2, 1), 0, 0.015, 0).userData.noOutline = true;
    const drink = add(new THREE.CylinderGeometry(1, 1, 0.01, 20), toon(accent), 0, 0, 0); drink.userData.noOutline = true; drink.castShadow = false;
    const straw = add(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 8), toon(accent), 0.035, 0.27, 0); straw.rotation.z = -0.22;
    height = 0.5; size = 0.3; grip = 0.17;
    bite = (e) => { const y = 0.05 + (Hc - 0.09) * (1 - e); drink.position.y = y; drink.scale.set(0.085 + (0.03 * (y - 0.03)) / (Hc - 0.03), 1, 0.085 + (0.03 * (y - 0.03)) / (Hc - 0.03)); drink.visible = e < 0.98; };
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
    const lines = String(text || '!').split('\n').slice(0, 3), px = 120, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); // yazılımsal çizim: bkz. core/text.js → context2d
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
    height = 1.6; size = 0.72; grip = 0;
  }
  if (hot && (kind === 'cup' || kind === 'bowl')) { steam = createSteam(kind === 'cup' ? 0.32 : 0.12, 0.12); body.add(steam.group); }
  if (style !== 'real') outline(root, { aspect });
  bite?.(0);
  return {
    root, kind, isProp: true, height: height * scale, size: size * scale, grip: grip * scale,
    apply(p) {
      root.visible = p.visible ?? true;
      root.scale.setScalar(scale * (p.scale ?? 1)); // p.scale: dört ayaklının ağzına ya da sırtına sığdırma oranı
      bite?.(p.eaten ?? 0, p.lap ?? null);
      root.position.set(p.x ?? 0, (p.y ?? 0) * 1, p.z ?? 0);
      root.rotation.set(0, p.rotY ?? 0, 0); if (p.tip?.a) root.quaternion.premultiply(_q.setFromAxisAngle(_v.set(Math.cos(p.tip.yaw), 0, -Math.sin(p.tip.yaw)), -p.tip.a)); // tip: tutanın yan ekseni çevresinde ona doğru yatma
      open?.(p.open ?? 0); steam?.update(p.time ?? 0);
      const s = p.squash ?? 1, inv = 1 / Math.sqrt(s);
      body.scale.set(inv, s, inv);
      if (spinner) spinner.rotation.x = (p.walk?.phase ?? 0) * 0.9;
      if (kind === 'umbrella') body.rotation.z = 0.05 * Math.sin((p.time ?? 0) * 1.1);
      if (kind === 'balloon') { body.rotation.z = 0.12 * Math.sin((p.time ?? 0) * 1.3 + 1); body.rotation.x = 0.08 * Math.sin((p.time ?? 0) * 0.9); }
    },
  };
}
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
