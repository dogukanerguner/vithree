// Reklam denetimi (vithree lint): yazı satırlarının birbirine değmesi, süslerin logonun üstüne gelmesi, detay planında adı verilen parçanın net olması.
// probeAd sayfada, judgeAd Node'da çalışır; lint.js ve cli/lint.js yalnızca bu ikisini çağırır.
import * as THREE from 'three';

export const AD_LIMITS = { gap: 0.004, sharp: 0.3, texture: 0.0012, logo: 0.08 };
const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
/** Bir bölgenin ayrıntısı: komşu pikseller arasındaki farkın ortalaması (parlaklık, 0…1). box: [x0, y0, x1, y1] piksel, alttan yukarı. */
export function sharpness(px, w, h, [x0, y0, x1, y1]) {
  x0 = Math.max(1, Math.round(x0)); y0 = Math.max(1, Math.round(y0)); x1 = Math.min(w - 2, Math.round(x1)); y1 = Math.min(h - 2, Math.round(y1));
  const L = (x, y) => { const i = (y * w + x) * 4; return (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; };
  let s = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { s += Math.abs(4 * L(x, y) - L(x - 1, y) - L(x + 1, y) - L(x, y - 1) - L(x, y + 1)); n++; }
  return n ? s / n : 0;
}

/** seen: karede çizilen sahneler ({ scene, camera }); render(): aynı kareyi yeniden çizer, px'e okur. Döner: { lines, over, detail }. */
export async function probeAd({ comp, seen, width: W, height: H, frame, render }) {
  const out = { lines: [], over: [], detail: null }, v = new THREE.Vector3();
  let logo = null; const floats = [];
  for (const { scene, camera } of seen) scene.traverse((o) => {
    if (o.userData.adLine && camera.isOrthographicCamera && shown(o)) {
      const mats = (o.isMesh ? [o] : o.children).map((m) => m.material?.opacity ?? 0), a = Math.min(...mats);
      if (a > 0.7) { const [x0, x1, y0, y1] = o.userData.adLine; out.lines.push({ text: o.userData.adText ?? '', box: [x0 + o.position.x, y0 + o.position.y, x1 + o.position.x, y1 + o.position.y].map((n) => +n.toFixed(4)) }); }
    }
    if (o.userData.adLogo && shown(o) && camera.isOrthographicCamera && o.material.opacity > 0.5) { const w = o.geometry.parameters.width * o.scale.x, h = o.scale.y; logo = [o.position.x - w / 2, o.position.y - h / 2, o.position.x + w / 2, o.position.y + h / 2]; }
    if (o.userData.adFloats && camera.isPerspectiveCamera) for (const m of o.children) if (m.visible && m.scale.x > 1e-3) { m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere(); const r = m.geometry.boundingSphere.radius * m.scale.x, c = v.setFromMatrixPosition(m.matrixWorld), d = -c.clone().applyMatrix4(camera.matrixWorldInverse).z, k = 1 / (d * Math.tan((camera.fov * Math.PI) / 360)); c.project(camera); floats.push([c.x * (W / H), c.y, r * k * 0.8]); }
  });
  if (logo) for (const [x, y, r] of floats) { const dx = Math.max(logo[0] - x, 0, x - logo[2]), dy = Math.max(logo[1] - y, 0, y - logo[3]), into = r - Math.hypot(dx, dy); if (into > 0.01) out.over.push(+into.toFixed(3)); }
  // Netlik: aynı kare mercek bulanıklığı olmadan da çizilir; parçanın çevresindeki ayrıntının ne kadarı kalmış?
  const live = comp.promo?.live, t = frame / comp.fps, b = comp.promo?.blocks.findLast((x) => t >= x.t0);
  if (live?.spot && b?.type === 'detail' && b.part) {
    const u = (t - b.t0) / (b.t1 - b.t0);
    if (u > 0.45 && u < 0.92) {
      const [x, y, r] = live.spot(b.part), box = [((x / (W / H) + 1) / 2) * W - r * H / 2, ((y + 1) / 2) * H - r * H / 2, ((x / (W / H) + 1) / 2) * W + r * H / 2, ((y + 1) / 2) * H + r * H / 2], a = sharpness(await render(), W, H, box);
      live.flat = true; const c = sharpness(await render(), W, H, box); live.flat = false;
      out.detail = { part: b.part, ratio: c > AD_LIMITS.texture ? +(a / c).toFixed(3) : 1 };
    }
  }
  return out;
}

const cut = (s) => (s.length > 28 ? `${s.slice(0, 27)}…` : s);
/** Bir sahnenin ölçümleri → bulgular. frames: [{ frame, ad }]; add(düzey, kod, kare, ileti, çözüm). */
export function judgeAd(frames, add) {
  let touch = null, blur = null, over = null;
  for (const { frame, ad } of frames) {
    if (!ad) continue;
    ad.lines.forEach((a, i) => ad.lines.slice(i + 1).forEach((b) => {
      const w = Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), gap = Math.max(a.box[1], b.box[1]) - Math.min(a.box[3], b.box[3]);
      if (w > 0.02 && gap < AD_LIMITS.gap && (!touch || gap < touch.gap)) touch = { gap, a, b, frame };
    }));
    if (ad.detail && ad.detail.ratio < AD_LIMITS.sharp && (!blur || ad.detail.ratio < blur.ratio)) blur = { ...ad.detail, frame };
    if (ad.over.length && Math.max(...ad.over) > (over?.into ?? AD_LIMITS.logo * 0.25)) over = { into: Math.max(...ad.over), frame };
  }
  if (touch) add('warning', 'lines-touch', touch.frame, `the lines "${cut(touch.a.text)}" and "${cut(touch.b.text)}" touch each other`, 'shorten the longer line, break it with \\n, or choose another "typeface"');
  if (blur) add('warning', 'detail-out-of-focus', blur.frame, `the detail shot of "${blur.part}" is out of focus: ${Math.round(blur.ratio * 100)}% of its detail is left`, 'lower "stage.dof" (0.4), leave "from" off, or give the scene more time with "for"');
  if (over) add('warning', 'shape-over-logo', over.frame, 'a floating shape covers the logo in the corner', 'write fewer "shapes" (a number such as 5), or another "seed"');
}
