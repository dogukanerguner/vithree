// Reklam yazıları: satırların gerçek harf ölçüleriyle dizilmesi, adlandırılmış girişler ("enter") ve kadrajı dolduran büyük dizgi ("big").
// Hepsi zamanın saf işlevidir; promo.js kullanır.
import * as THREE from 'three';
import { spring, Easing, clamp, mulberry32 } from 'vithree';

/** Yazının sahneye giriş biçimleri. wave: harfler dalga dalga yükselir (eski görünüm). */
export const ENTERS = ['wave', 'rise', 'slide', 'wipe', 'mask-reveal', 'type', 'scale-pop', 'blur-in', 'split-letters', 'glitch', 'kinetic'];
// Şablonun kendi seçimi; "enter" ya da "design" yazılmazsa geçerlidir.
const BY_TEMPLATE = { 'product-launch': 'wave', reel: 'kinetic', 'app-promo': 'rise', testimonial: 'blur-in', event: 'slide', sale: 'scale-pop', countdown: 'glitch', 'before-after': 'wipe', 'logo-sting': 'split-letters', carousel: 'rise', 'feature-tour': 'mask-reveal', unboxing: 'scale-pop', comparison: 'slide', 'price-drop': 'mask-reveal', premium: 'wave' };
const hash = (v) => { let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };
/** Reklamın girişi: yazılan → tasarım tohumundan → şablondan → markanın adından (iki marka aynı biçimde kıpırdamasın). */
export function enterOf({ enter, design, template, scenes, brand }) {
  if (enter) return enter;
  const pick = (seed) => ENTERS[Math.floor(mulberry32(hash(seed) ^ 0x5bd1e995)() * ENTERS.length)];
  if (design != null && design !== false) return pick(`d${design}`);
  if (!scenes && BY_TEMPLATE[template ?? 'product-launch']) return BY_TEMPLATE[template ?? 'product-launch'];
  return pick(`${brand?.name ?? ''}/${brand?.typeface ?? ''}`);
}

// ─────────────────────────────────────────── Dizgi ───────────────────────────────────────────

const isText = (e) => !!e.obj.userData.ink && !['button', 'bar'].includes(e.kind);
/**
 * Öğeleri alt alta dizer: e.y (taban çizgisi ya da kutunun ortası) ve toplam yükseklik. Aralıklar tasarımdaki gibidir (size, gap), ama
 * iki satırın MÜREKKEBİ hiçbir yazı karakterinde birbirine değmez: harflerin gerçek üst ve alt sınırı ölçülür, eksik kalan pay eklenir.
 * Genişliğe sığdırılan satır, küçülmüş boyuyla yer kaplar.
 */
export function layoutLines(els, maxW = Infinity) {
  let y = 0, prev = null, row = false;
  // Bir başlığın satırları aynı boyda kalır: en geniş satır sığmıyorsa hepsi birlikte küçülür.
  const fits = els.map((e) => (isText(e) ? Math.min(1, maxW / (e.obj.userData.width || 1)) : 1)), title = (a, b) => a && b && a.kind === b.kind && ['letters', 'words'].includes(a.kind) && a.size === b.size;
  for (let i = 1; i < els.length; i++) if (title(els[i - 1], els[i])) fits[i] = Math.min(fits[i], fits[i - 1]);
  for (let i = els.length - 2; i >= 0; i--) if (title(els[i], els[i + 1])) fits[i] = Math.min(fits[i], fits[i + 1]);
  els.forEach((e, i) => { e.k = isText(e) ? fits[i] : null; });
  for (const e of els) {
    if (e.tight != null) { // büyük dizgi: satırlar mürekkep sınırından mürekkep sınırına dizilir
      const [up, dn] = e.obj.userData.ink.map((v) => v * (e.k ?? 1)); e.y = y - up; e.top = y; e.low = e.y - dn; e.fitted = 0; y = e.low - e.tight; prev = { low: e.low, s: e.size, text: true, big: true, kind: e.kind }; row = false; continue;
    }
    const k = e.k ?? 1, s = (e.fitted = e.size * k), box = !isText(e), [up, dn] = box ? [0, 0] : e.obj.userData.ink.map((v) => v * k);
    let base = box ? y - s / 2 : y - s * 0.86, top = box ? y : base + up;
    if (prev && !row) {
      const pair = prev.big && e.kind === prev.kind && Math.abs(prev.s - s) < s * 0.35, need = pair ? 0.07 * s : Math.max(0.018, 0.32 * Math.min(...[prev.text && prev.s, !box && s].filter(Boolean), 0.12)), d = need - (prev.low - top);
      if (d > 0) { y -= d; base -= d; top -= d; }
    }
    e.y = base; prev = { low: box ? y - s : base - dn, s: s || prev?.s || 0, text: !box, big: ['letters', 'words'].includes(e.kind), kind: e.kind };
    row = box && !s; // yan yana dizilen rozetler: hepsi sonuncunun çizgisindedir
    e.top = top; e.low = prev.low;
    y -= s * (1 + e.gap);
  }
  const last = els.at(-1);
  return last ? Math.max(-(y + last.fitted * last.gap), -last.low) : 0;
}

/**
 * Kadrajı dolduran dizgi: her satır kendi genişliğince büyür. width(str) → 1 em'lik genişlik. Uzun ince kadrajda satırlar sözcüklere bölünür:
 * bütün bölmeler denenir, kadrajı en çok dolduran seçilir. → [{ text, size }]
 */
export function bigLines(lines, { width, ink, W, H, maxSize = 1.3 }) {
  const split = (line, k) => { // k parçaya olabildiğince eşit genişlikte böl
    const w = line.split(' '); if (k >= w.length) return w;
    let best = null; const go = (from, left, acc) => { if (left === 1) { const L = [...acc, w.slice(from).join(' ')], m = Math.max(...L.map(width)); if (!best || m < best.m) best = { m, L }; return; } for (let i = from + 1; i <= w.length - left + 1; i++) go(i, left - 1, [...acc, w.slice(from, i).join(' ')]); };
    go(0, k, []); return best.L;
  };
  let best = null;
  for (let k = 1; k <= 5; k++) {
    const L = lines.flatMap((l) => split(l, k)), free = L.map((t) => Math.min(maxSize, W / Math.max(0.2, width(t)))), size = free.map((v) => Math.min(v, Math.min(...free) * 1.7)) /* kısa bir sözcük ötekileri ezmez */, high = L.map((t, i) => { const [a, b] = ink(t); return (a + b) * size[i]; }), gap = 0.055 * (H / 2), total = high.reduce((a, b) => a + b, 0) + gap * (L.length - 1), q = Math.min(1, H / total);
    const area = L.reduce((s, t, i) => s + high[i] * width(t) * size[i], 0) * q * q; // kaplanan alan
    if (!best || area > best.area * 1.04) best = { area, L: L.map((text, i) => ({ text, size: size[i] * q })), gap: gap * q };
    if (L.every((t) => !t.includes(' '))) break;
  }
  return best;
}

// ─────────────────────────────────────────── Girişler ───────────────────────────────────────────

const FAR = 99, FULL = [-FAR, FAR, -FAR, FAR];
/** Malzemeye kırpma penceresi (üst katman birimi), bulanıklık ve kenar yumuşaklığı ekler. */
function revealable(mat) {
  if (mat.userData.reveal) return mat.userData.reveal;
  const U = (mat.userData.reveal = { uClip: { value: new THREE.Vector4(...FULL) }, uSoft: { value: 0.002 }, uBlurPx: { value: 0 } });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vOverlay;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n vOverlay = (modelMatrix * vec4(transformed, 1.0)).xy;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec4 uClip; uniform float uSoft, uBlurPx; varying vec2 vOverlay;\nvoid main() {').replace('#include <map_fragment>', /* glsl */ `
      #ifdef USE_MAP
        vec4 tx = texture2D(map, vMapUv);
        if (uBlurPx > 0.5) {
          vec2 px = uBlurPx / vec2(textureSize(map, 0)); vec4 sum = tx; float w = 1.0;
          for (int i = 1; i < 40; i++) { float f = float(i), r = sqrt(f / 39.0), g = exp(-2.2 * r * r); vec2 o = vec2(cos(f * 2.39996), sin(f * 2.39996)) * r * px; sum += texture2D(map, clamp(vMapUv + o, 0.0, 1.0)) * g; w += g; }
          tx = sum / w;
        }
        diffuseColor *= tx;
      #endif
      diffuseColor.a *= smoothstep(uClip.x - uSoft, uClip.x + uSoft, vOverlay.x) * smoothstep(uClip.y + uSoft, uClip.y - uSoft, vOverlay.x) * smoothstep(uClip.z - uSoft, uClip.z + uSoft, vOverlay.y) * smoothstep(uClip.w + uSoft, uClip.w - uSoft, vOverlay.y);`);
  };
  mat.customProgramCacheKey = () => 'vithree-ad-reveal';
  return U;
}
const NEEDS = ['wipe', 'mask-reveal', 'blur-in'];

/** Yazıların arasındaki zaman: kaç harf ya da sözcük birlikte gelir. dur: sahnenin süresi. */
const typeRate = (letters, dur) => Math.max(17, letters / Math.max(0.4, dur * 0.42)), wordStep = (n, beat, dur) => Math.min(beat / 2, (dur * 0.42) / Math.max(1, n));
/** Başlığın yerine oturması için geçen süre: altındaki satır ondan önce gelmez. */
export function settleTime(name, { letters, words, lines, beat, dur }) {
  if (name === 'type') return Math.min(1.3, letters / typeRate(letters, dur));
  if (name === 'kinetic') return Math.min(1.3, words * wordStep(words, beat, dur));
  if (name === 'wave') return Math.min(0.9, (letters / Math.max(1, lines)) * 0.028 + 0.1 + (lines - 1) * 0.1);
  return Math.min(0.6, 0.16 + lines * 0.07);
}

/** Öğeyi girişe hazırlar: harflerin sözcükleri ve yerleri bir kez ölçülür. group: { letters, words } başlığın toplamı; lo, wo: bu satırdan öncekiler. */
export function prepareEnter(it, name, { line = 0, lo = 0, wo = 0, group = null, accent = '#ffffff' } = {}) {
  const obj = it.obj, em = obj.userData.em ?? obj.children[0]?.userData.em ?? 0.1, kids = obj.isMesh ? null : obj.children.filter((m) => m.userData.i != null);
  it.enter = name; it.line = line; it.em = em; it.lo = lo; it.wo = wo; it.group = group;
  if (kids) {
    const text = obj.userData.text ?? '', map = []; let w = -1, gap = true;
    if (it.kind === 'letters') for (const ch of text) { if (ch === ' ') { gap = true; continue; } if (gap) { w++; gap = false; } map.push(w); }
    const units = kids.map((m) => ({ m, i: m.userData.i, w: it.kind === 'letters' ? map[m.userData.i] ?? 0 : m.userData.i, x: m.position.x, wide: m.userData.width ?? 0 }));
    for (const u of units) { const g = units.filter((v) => v.w === u.w), a = Math.min(...g.map((v) => v.x)), b = Math.max(...g.map((v) => v.x + v.wide)); u.cx = (a + b) / 2; }
    it.units = units;
    const xs = units.map((u) => u.x), end = Math.max(...units.map((u) => u.x + u.wide)); it.mid = (Math.min(...xs) + end) / 2;
  }
  if (NEEDS.includes(name)) for (const m of kids ?? [obj]) revealable(m.material);
  if (name === 'type' && kids && line === 0 && group) { it.caret = new THREE.Mesh(new THREE.PlaneGeometry(em * 0.07, em * 0.82), new THREE.MeshBasicMaterial({ color: accent, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); it.caret.renderOrder = 1001; }
  return it;
}

const rnd = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/**
 * Yazının l anındaki hâli (l: girişinden beri saniye; out: sahne sonundaki sönme 1 → 0). Başlıklar (letters, words) harf harf ya da sözcük
 * sözcük, küçük satırlar (plane) bütün olarak gelir. Döner: false → bu giriş öğeye uygulanmaz (eski yol çizer).
 */
export function animateEnter(it, l, out, { fps, beat, frame, dur, shift: dx = 0 }) { // shift: karusel kayması
  const name = it.enter, obj = it.obj, U = it.units, big = !!U, em = it.em, a0 = clamp((l + 0.045) / 0.13) * out, ease = Easing.outExpo ?? Easing.outCubic;
  if (!name || name === 'wave' || (!big && ['type', 'scale-pop', 'split-letters', 'kinetic', 'glitch'].includes(name))) return false;
  const e = ease(clamp(l / 0.62)), mats = U ? U.map((u) => u.m) : [obj], x0 = it.x, lift = (1 - out) * 0.05;
  obj.position.x = x0 + dx; obj.position.y = it.y + lift; obj.scale.setScalar(it.s);
  if (U) for (const u of U) { u.m.position.x = u.x; u.m.position.y = 0; u.m.scale.setScalar(1); }
  const fade = (o) => { for (const m of mats) m.material.opacity = o; };
  if (name === 'rise') { obj.position.y -= (1 - e) * (big ? 0.55 * em : 0.06); fade(a0); }
  else if (name === 'slide') { obj.position.x = x0 + dx + (it.line % 2 ? 1 : -1) * (1 - e) * (big ? 0.55 : 0.22); fade(a0); }
  else if (name === 'wipe' || name === 'mask-reveal' || name === 'blur-in') {
    const R = mats.map((m) => m.material.userData.reveal), set = (clip, soft, blur = 0) => { for (const r of R) { r.uClip.value.set(...clip); r.uSoft.value = soft; r.uBlurPx.value = blur; } }, w = (obj.userData.width ?? 0.5) * it.s, left = obj.position.x - (it.align === 'left' ? 0 : w / 2);
    if (l > 0.95 && out >= 1) set(FULL, 0.002);
    else if (name === 'wipe') { set([-FAR, left - 0.06 + (w + 0.16) * Easing.inOutCubic(clamp((l + 0.08) / 0.6)), -FAR, FAR], 0.03); }
    else if (name === 'mask-reveal') {
      const ink = obj.userData.ink ?? [em, em * 0.25], H = (ink[0] + ink[1]) * 1.12, floor = it.y - (ink[1] + 0.012) * it.s;
      set([-FAR, FAR, floor, FAR], 0.003);
      if (U) for (const u of U) u.m.position.y = -H * (1 - ease(clamp((l + 0.05 - (u.i / Math.max(8, U.length)) * 0.22) / 0.55))); else obj.position.y -= H * it.s * (1 - ease(clamp((l + 0.05) / 0.5)));
    } else { const q = 1 - clamp((l + 0.04) / 0.55), px = mats[0].material.map?.image?.height / 1.5 || 200; set(FULL, 0.002, q * q * px * 0.24); obj.scale.setScalar(it.s * (1 + 0.07 * q * q)); }
    fade(name === 'blur-in' ? clamp((l + 0.06) / 0.4) * out : out);
  } else if (name === 'type') {
    const rate = typeRate(it.group.letters, dur), n = (l + 0.06) * rate - it.lo; let head = null;
    for (const u of U) { const on = u.i < n; u.m.material.opacity = on ? out : 0; if (on) head = u; }
    if (it.master?.caret) { const c = it.master.caret, mine = n > 0 && (n <= U.length || it.last); if (mine && head) { c.position.set(obj.position.x + (head.x + head.wide + em * 0.09) * it.s, obj.position.y + em * 0.33 * it.s, 0); c.scale.setScalar(it.s); c.material.opacity = out * (n > U.length + 2 ? (Math.floor((l * 2.2) % 2) ? 0 : 1) : 1) * (l > dur * 0.72 ? 0 : 1); c.visible = true; } }
  } else if (name === 'scale-pop') {
    for (const u of U) { const s = spring({ frame: (l + 0.03 - (it.wo + u.w) * 0.07) * fps, fps, stiffness: 260, damping: 15 }), k = Math.max(1e-4, 0.35 + 0.65 * s); u.m.scale.setScalar(k); u.m.position.x = u.cx + (u.x - u.cx) * k; u.m.position.y = (1 - k) * em * 0.35; u.m.material.opacity = clamp(s * 2.4) * out; }
  } else if (name === 'split-letters') {
    for (const u of U) { u.m.position.x = it.mid + (u.x - it.mid) * (1 + 0.95 * (1 - e)); u.m.material.opacity = clamp((l + 0.04) / 0.3) * out; }
  } else if (name === 'glitch') {
    const q = Math.floor(frame / 2), again = l > dur * 0.62 && l < dur * 0.62 + 0.13 ? 0.35 : 0, amp = Math.max(1 - clamp(l / 0.42), again), shift = amp > 0 ? (rnd(q, it.line) - 0.5) * 0.3 * amp : 0;
    obj.position.x = x0 + dx + shift;
    for (const u of U) { const r = rnd(q + 3, u.i + 17 * it.line); u.m.position.x = u.x + (r - 0.5) * 0.5 * em * amp * (r > 0.55 ? 1 : 0.15); u.m.position.y = (rnd(q, u.i + 5) - 0.5) * 0.55 * em * amp * (r > 0.7 ? 1 : 0); u.m.scale.set(1 + 0.5 * amp * (r - 0.5), 1 + (r > 0.8 ? 0.6 * amp : 0), 1); u.m.material.opacity = (rnd(q + 9, u.i) < 0.4 * amp ? 0.25 : 1) * clamp((l + 0.06) / 0.08) * out; }
  } else if (name === 'kinetic') {
    const step = wordStep(it.group.words, beat, dur);
    for (const u of U) { const t = l + 0.05 - (it.wo + u.w) * step, k = 1 + 1.1 * (1 - ease(clamp(t / 0.3))); u.m.scale.setScalar(k); u.m.position.x = u.cx + (u.x - u.cx) * k; u.m.position.y = -(k - 1) * em * 0.35; u.m.material.opacity = clamp(t / 0.07) * out; }
  }
  return true;
}
