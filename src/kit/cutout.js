// Kesme figür: düz bir çizim (saydam zeminli PNG, WebP, SVG ya da WebM) senaryoda oyuncu olur. Kâğıt bebek gibi hep kameraya bakar
// (yalnız yatay döner), yürürken sekerek kayar, konuşurken ağız karesine geçer ya da hafifçe uzayıp kısalır, geri dönerken aynalanır.
//   { "kind": "cutout", "image": "girl.png" }
//   { "kind": "cutout", "frames": { "idle": "girl.png", "talk": ["girl-a.png", "girl-o.png"], "walk": ["w1.png", "w2.png"] } }
//   { "kind": "cutout", "image": "sheet.png", "grid": [4, 3], "frames": { "idle": 0, "talk": 1, "walk": 2 } }      ← sıra (satır) numaraları
//   { "kind": "cutout", "video": "girl.webm" }
// createCutout(spec) → createCharacter ile aynı arayüz: { root, height, radius, apply(pose) } ve videoda prepare(time).
import * as THREE from 'three';
import { loadClip, clamp } from 'vithree';
import { emoteBubble } from './character.js';

const ASSETS = { ...import.meta.glob('@project/films/assets/*', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/assets/*', { eager: true, query: '?url', import: 'default' }) };
const CLIPS = ['idle', 'talk', 'walk'];
const TALK_FROM = 0.14; // ağız bu açıklıktan sonra konuşma karesine geçer
const MAX = 2048;       // görselin uzun kenarı (piksel): fazlası küçültülür
export const CUTOUT_FACES = ['right', 'left', 'front'];

/** Kadrodaki bir kesme figürün alanlarını denetler; derlemede çağrılır. Yanlışsa anlaşılır bir hata fırlatır. */
export function checkCutout(c, name) {
  const bad = (m) => { throw new Error(`Screenplay: cutout "${name}": ${m}`); }, file = (v) => typeof v === 'string' && v !== '';
  if (c.video != null && (c.image != null || c.frames != null)) bad('use either "video" or "image"/"frames", not both');
  if (c.video == null && c.image == null && c.frames == null) bad('needs an "image" (or "frames", or a "video"): a file in films/assets/');
  for (const k of ['image', 'video']) if (c[k] != null && !file(c[k])) bad(`"${k}" must be a file name in films/assets/`);
  if (c.faces != null && !CUTOUT_FACES.includes(c.faces)) bad(`unknown "faces" "${c.faces}" (known: ${CUTOUT_FACES.join(', ')})`);
  for (const k of ['height', 'fps']) if (c[k] != null && !(c[k] > 0)) bad(`"${k}" must be a positive number`);
  if (c.grid != null && !(Array.isArray(c.grid) && c.grid.length === 2 && c.grid.every((n) => Number.isInteger(n) && n > 0))) bad('"grid" must be [columns, rows]');
  if (c.grid && c.image == null) bad('"grid" needs an "image" (the sprite sheet)');
  if (c.frames != null) {
    if (typeof c.frames !== 'object' || Array.isArray(c.frames)) bad('"frames" must be an object: { idle, talk, walk }');
    for (const [k, v] of Object.entries(c.frames)) {
      if (!CLIPS.includes(k)) bad(`unknown frames "${k}" (known: ${CLIPS.join(', ')})`);
      if (c.grid) { if (!(Number.isInteger(v) && v >= 0 && v < c.grid[1])) bad(`frames.${k} must be a row number from 0 to ${c.grid[1] - 1}`); } else if (!(file(v) || (Array.isArray(v) && v.length && v.every(file)))) bad(`frames.${k} must be a file name or a list of file names (a row number needs "grid")`);
    }
    if (c.image == null && c.frames.idle == null) bad('needs an "image" or "frames.idle"');
  }
  // Eksik dosya derlemede söylenir: info, lint ve list de still ile aynı iletiyi verir.
  for (const f of [c.image, c.video, ...(c.grid ? [] : Object.values(c.frames ?? {}).flat())]) if (f != null) urlOf(f, name);
}
const urlOf = (name, who) => {
  if (/^(https?:|\/|data:|blob:)/.test(name)) return name;
  for (const k in ASSETS) if (k.endsWith(`/films/assets/${name}`)) return ASSETS[k];
  throw new Error(`Screenplay: cutout "${who}": films/assets/${name} not found`);
};

const readback = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
/** Görseli okur: { w, h, px } (RGBA). SVG'nin ölçüsü yoksa 1024 piksel yüksekliğinde çizilir. */
async function loadPixels(name, who) {
  const img = new Image(), url = urlOf(name, who); img.crossOrigin = 'anonymous';
  // onload: img.decode() arka plandaki sekmede hiç dönmez, render ise birkaç sekmeyle çalışır.
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error(`Screenplay: cutout "${who}": could not read the image "${name}"`)); img.src = url; });
  const W = img.naturalWidth || 1024, H = img.naturalHeight || 1024, k = Math.min(1, MAX / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k)), g = readback(w, h);
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
  return { w, h, px: g.getImageData(0, 0, w, h).data };
}
/** Dolu piksellerin kutusu [x0, y0, x1, y1) (içine katılır); boşsa null. */
function bounds({ w, h, px }, box, [cx, cy, cw, ch] = [0, 0, w, h]) {
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (px[((cy + y) * w + cx + x) * 4 + 3] > 100) { box ??= [x, y, x + 1, y + 1]; if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x >= box[2]) box[2] = x + 1; if (y >= box[3]) box[3] = y + 1; }
  return box;
}
/** Görselin bir parçasını dokuya çevirir. Saydam piksellerin rengi yanlarındaki dolu piksellerden taşırılır: kenarda koyu ya da beyaz hale kalmaz. */
function cellTexture({ w, px }, x0, y0, cw, ch) {
  const pad = 2, W = cw + pad * 2, H = ch + pad * 2, out = new Uint8Array(W * H * 4), full = new Uint8Array(W * H);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const s = ((y0 + y) * w + x0 + x) * 4, i = (H - 1 - y - pad) * W + x + pad, d = i * 4; out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2]; out[d + 3] = px[s + 3]; full[i] = px[s + 3] > 24 ? 1 : 0; }
  let edge = []; for (let i = 0; i < full.length; i++) if (full[i]) edge.push(i);
  for (let pass = 0; pass < 12 && edge.length; pass++) { // halka halka dışa taşır
    const next = [];
    for (const i of edge) { const x = i % W, y = (i / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, j = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || full[j]) continue; full[j] = 1; out[j * 4] = out[i * 4]; out[j * 4 + 1] = out[i * 4 + 1]; out[j * 4 + 2] = out[i * 4 + 2]; next.push(j); } }
    edge = next;
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return { tex: t, w: W, h: H, alpha: (u, v) => out[(Math.min(H - 1, Math.max(0, (v * H) | 0)) * W + Math.min(W - 1, Math.max(0, (u * W) | 0))) * 4 + 3] };
}

/** Görsellerden kareler: { idle: [hücre], talk, walk }. Bütün kareler ortak bir kutudan kesilir: kareden kareye geçerken figür zıplamaz. */
async function loadCells(spec, who) {
  const list = {}, F = spec.frames ?? {}, cache = new Map(), pic = async (n) => { if (!cache.has(n)) cache.set(n, await loadPixels(n, who)); return cache.get(n); };
  if (spec.grid) {
    const S = await pic(spec.image), [cols, rows] = spec.grid, cw = Math.floor(S.w / cols), ch = Math.floor(S.h / rows);
    for (const k of CLIPS) { const row = F[k] ?? (k === 'idle' ? 0 : null); if (row == null) continue; list[k] = []; for (let i = 0; i < cols; i++) { const at = [i * cw, row * ch, cw, ch]; if (bounds(S, null, at)) list[k].push([S, at]); } } // satırın boş hücreleri atlanır
  } else for (const k of CLIPS) { const v = F[k] ?? (k === 'idle' ? spec.image : null); if (v == null) continue; list[k] = []; for (const n of [].concat(v)) { const S = await pic(n); list[k].push([S, [0, 0, S.w, S.h]]); } }
  const all = Object.values(list).flat(), [, first] = all[0] ?? [];
  if (!first) throw new Error(`Screenplay: cutout "${who}": the image is empty`);
  let box = null;
  for (const [S, at] of all) { if (at[2] !== first[2] || at[3] !== first[3]) throw new Error(`Screenplay: cutout "${who}": all frames must have the same size (${first[2]}×${first[3]} and ${at[2]}×${at[3]})`); box = bounds(S, box, at); }
  if (!box) throw new Error(`Screenplay: cutout "${who}": the image is fully transparent`);
  const cells = new Map(), cell = ([S, at]) => { const k = `${[...cache.values()].indexOf(S)}|${at}`; if (!cells.has(k)) cells.set(k, cellTexture(S, at[0] + box[0], at[1] + box[1], box[2] - box[0], box[3] - box[1])); return cells.get(k); };
  return Object.fromEntries(CLIPS.filter((k) => list[k]?.length).map((k) => [k, list[k].map(cell)]));
}
/** Video: kareyi filmin zamanı seçer. Figürün kutusu, klibe yayılmış karelerden bir kez ölçülür. */
async function loadVideo(spec, who) {
  const clip = await loadClip(urlOf(spec.video, who), { fps: spec.fps ?? 30 }), k = Math.min(1, 512 / Math.max(clip.width, clip.height)), w = Math.round(clip.width * k), h = Math.round(clip.height * k), g = readback(w, h), sum = new Uint8Array(w * h);
  for (let i = 0; i < 8; i++) { await clip.seek((Math.floor((i * clip.frames) / 8) + 0.01) / (spec.fps ?? 30)); g.clearRect(0, 0, w, h); g.drawImage(clip.video, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data; for (let j = 0; j < sum.length; j++) sum[j] = Math.max(sum[j], d[j * 4 + 3]); }
  await clip.seek(0);
  const px = new Uint8Array(w * h * 4); for (let j = 0; j < sum.length; j++) px[j * 4 + 3] = sum[j];
  const [x0, y0, x1, y1] = bounds({ w, h, px }, null) ?? [0, 0, w, h];
  clip.texture.repeat.set((x1 - x0) / w, (y1 - y0) / h); clip.texture.offset.set(x0 / w, 1 - y1 / h);
  return { clip, cell: { tex: clip.texture, w: (x1 - x0) / k, h: (y1 - y0) / k, alpha: (u, v) => sum[clamp(y1 - 1 - ((v * (y1 - y0)) | 0), 0, h - 1) * w + clamp((x0 + u * (x1 - x0)) | 0, 0, w - 1)] } };
}

const _s = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion();
/**
 * spec: cast alanları. sun: gölge veren ışık (yoksa null). contact: ayak altına yumuşak gölge konsun mu (dünyada bunu ve ışıktan bağımsız parlaklığı dünya verir).
 * apply(p): p.eye kameranın yeri (oyuncunun uzayında); p.flip −1…1 (1: çizildiği gibi, −1: aynalı).
 */
export async function createCutout(spec, { name = 'cutout', sun = null, contact = true } = {}) {
  checkCutout(spec, name);
  const V = spec.video != null ? await loadVideo(spec, name) : null, clips = V ? { idle: [V.cell] } : await loadCells(spec, name);
  const first = clips.idle[0], H = spec.height ?? 2, Wd = (H * first.w) / first.h, scale = spec.scale ?? 1, fps = spec.fps ?? 8;
  const root = new THREE.Group(), turn = new THREE.Group(), body = new THREE.Group(), shade = new THREE.Group();
  root.add(turn, shade); turn.add(body);
  const geo = new THREE.PlaneGeometry(Wd, H); geo.translate(0, H / 2, 0);
  // Normal hafifçe yukarı bakar: figür, ışık nereden gelirse gelsin kâğıt gibi düz ve dengeli aydınlanır.
  const N = geo.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 0.66, 0.75);
  // Çizgi film malzemesi, yumuşak basamakla: öteki oyuncularla aynı ışığı görür (dünyanın ortam haritası onu yakmaz).
  const ramp = new THREE.DataTexture(new Uint8Array([140, 170, 200, 228, 255]), 5, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.LinearFilter; ramp.needsUpdate = true;
  const mat = new THREE.MeshToonMaterial({ map: first.tex, gradientMap: ramp, emissive: '#ffffff', emissiveMap: first.tex, emissiveIntensity: contact ? spec.glow ?? 0.22 : 0, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.alphaToCoverage = true;
  // Gölge araması güneşe doğru kaydırılır: figür kendi gölge levhasının gölgesinde kalmaz, ama ağacın gölgesine girince kararır.
  const uPush = { value: new THREE.Vector3() };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPush = uPush;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uPush;').replace('#include <shadowmap_vertex>', '#if defined( USE_SHADOWMAP )\nworldPosition.xyz += uPush;\n#endif\n#include <shadowmap_vertex>');
    // Çift yüzlü levhada arka yüzün normali çevrilir; aynalanan figür de ön yüz gibi aydınlanır.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );');
  };
  mat.customProgramCacheKey = () => 'vithree-cutout';
  let cell = first;
  const hit = (mesh) => { mesh.raycast = (ray, list) => { const from = list.length; THREE.Mesh.prototype.raycast.call(mesh, ray, list); for (let i = list.length - 1; i >= from; i--) if (list[i].uv && cell.alpha(list[i].uv.x, list[i].uv.y) < 128) list.splice(i, 1); }; return mesh; };
  const face = hit(new THREE.Mesh(geo, mat)); face.receiveShadow = true; face.userData.noOutline = true; body.add(face);
  // Gölge levhası: güneşe dönük durur ve yalnız gölge haritasına çizilir; gölge, figürün biçimindedir.
  const castMat = new THREE.MeshBasicMaterial({ map: first.tex, alphaTest: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0, colorWrite: false, depthWrite: false });
  const casterTurn = new THREE.Group(), caster = new THREE.Mesh(geo, castMat);
  caster.castShadow = spec.shadow !== false; caster.userData.noOutline = true; caster.raycast = () => {}; casterTurn.add(caster); if (spec.shadow !== false) root.add(casterTurn);
  let blob = null;
  if (contact && spec.shadow !== false) {
    const g = readback(64, 64), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    blob = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(g.canvas), color: '#120a24', transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    blob.scale.set(Wd * 0.5, 1, Wd * 0.22); blob.renderOrder = 2; blob.userData.noOutline = true; blob.raycast = () => {}; shade.add(blob);
  }
  const head = new THREE.Bone(); head.position.y = H * (spec.headAt ?? 0.84); body.add(head);
  root.userData.head = head;     // vithree lint ve çekim yerleştirme: yüzün yeri
  root.userData.cutout = true;
  const bubble = emoteBubble(root);
  const pick = (c) => { if (c === cell) return; cell = c; mat.map = mat.emissiveMap = castMat.map = c.tex; };

  return {
    root, kind: 'cutout', height: H * scale, radius: clamp((Wd * scale) / 2, 0.2, 3), clips: Object.fromEntries(Object.entries(clips).map(([k, v]) => [k, v.length])),
    /** Videonun `time` anındaki karesini hazırlar; çizimden önce beklenir. */
    prepare: V ? (time) => V.clip.seek(time * (spec.speed ?? 1)) : null,
    apply(p) {
      root.visible = p.visible ?? true;
      if (!root.visible) return;
      const t = p.time ?? 0, w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0, mouth = p.face?.mouth ?? 0, sit = p.sit ?? 0, y = Math.max(0, (p.y ?? 0) + 0.3 * sit) * scale;
      root.position.set(p.x ?? 0, 0, p.z ?? 0); root.scale.setScalar(scale);
      // Kare: yürürken adım, konuşurken ağız, değilse duruş.
      const C = V ? null : w > 0.35 && clips.walk ? 'walk' : mouth > TALK_FROM && clips.talk ? 'talk' : 'idle';
      if (C) { const L = clips[C], n = L.length, i = C === 'walk' ? Math.floor((ph / (Math.PI * 2)) * n + 1e-6) : C === 'talk' ? Math.floor(clamp((mouth - TALK_FROM) / 0.7, 0, 0.999) * n) : Math.floor(t * fps + 1e-4); pick(L[((i % n) + n) % n]); }
      const flip = p.flip ?? 1, act = p.act?.type, dir = Math.sign(flip) * (spec.faces === 'left' ? -1 : 1);
      // Kâğıt bebek: dönüş (spin) kendi ekseninde, devrilme ve eğilme resim düzleminde olur.
      const e = p.eye, yaw = e ? Math.atan2(e.x - (p.x ?? 0), e.z - (p.z ?? 0)) : 0, stride = V || clips.walk ? 0.4 : 1, bob = Math.abs(Math.sin(ph)) * w * stride;
      const tilt = clamp((p.tilt ?? 0) - dir * (p.lean ?? 0) * (act === 'fall' ? 1 : 0.55), -1.55, 1.55) + (p.headTilt ?? 0) * 0.3 + Math.sin(ph) * 0.07 * w * stride + (act === 'shake' ? (p.headYaw ?? 0) * 0.2 : 0);
      const sq = clamp((p.squash ?? 1) * (1 + 0.008 * (p.breath ?? 0) + (clips.talk || V ? 0.012 : 0.07) * mouth) * (1 - 0.24 * sit) * (1 - 0.12 * Math.max(0, act === 'nod' || act === 'bow' || act === 'sad' || act === 'facepalm' ? p.headPitch ?? 0 : 0)), 0.4, 1.8);
      const spin = act === 'spin' ? Math.cos(Math.PI * 2 * (p.act.u * p.act.u * (3 - 2 * p.act.u))) : 1, turnX = flip * spin, sx = (Math.abs(turnX) < 0.06 ? 0.06 * (turnX < 0 ? -1 : 1) : turnX) / Math.sqrt(sq);
      turn.position.y = (y + 0.09 * bob + Math.abs(Math.sin(tilt)) * Wd * 0.42 * scale * (Math.abs(tilt) > 0.5 ? 1 : 0.25)) / scale;
      turn.rotation.y = yaw; body.rotation.z = tilt; body.scale.set(sx, sq, 1);
      // Güneşin yönü figürün üst grubunda okunur (dünyada zemin eğimi ve ölçek de vardır).
      if (sun) {
        sun.getWorldPosition(_s).sub(sun.target.getWorldPosition(_t)).normalize();
        const k = Wd * scale * 0.75 * (root.parent ? _t.setFromMatrixScale(root.parent.matrixWorld).x : 1); uPush.value.copy(_s).multiplyScalar(k + 0.05);
        if (root.parent) _s.applyQuaternion(root.parent.getWorldQuaternion(_q).invert());
        casterTurn.rotation.y = Math.atan2(_s.x, _s.z);
      } else casterTurn.rotation.y = yaw;
      // Gölge de aynalanır: güneş arkadaysa levhanın öbür yüzü görünür.
      const back = Math.cos(casterTurn.rotation.y - yaw) < 0 ? -1 : 1;
      casterTurn.position.y = turn.position.y; caster.rotation.z = tilt * back; caster.scale.set(sx * back, sq, 1);
      if (blob) { const k = 1 - clamp(y / 1.4); shade.rotation.y = yaw; blob.position.y = 0.025; blob.visible = k > 0.01; blob.material.opacity = 0.42 * k * (typeof spec.shadow === 'number' ? spec.shadow : 1); }
      bubble(p.emote, 0, turn.position.y + H * sq * Math.cos(Math.min(1.5, Math.abs(tilt))), 0);
    },
  };
}
