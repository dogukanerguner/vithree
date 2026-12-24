// Sahnede doğrudan düzenleme: önizlemede bir oyuncuya tıklayınca seçilir, zeminde sürükleyince o adımda durduğu yer değişir.
// Stüdyo, filmin sahnesine ve kamerasına çizim çağrısından ulaşır (tapViews: renderer.render'a verilen sahne ve kamera
// yakalanır; kompozisyona dokunulmaz). Seçim: oyuncuların köklerine ışın gönderilir; ışın boşa giderse oyuncunun ekrandaki
// kutusuna (zemindeki yeri, boyu ve yarı eni kameradan izdüşürülerek) bakılır. Sürükleme: imleçten çıkan ışının zemin
// düzlemini (y = 0) kestiği nokta. Değeri bu modül yazmaz: düzenleyici modeli (edit-panel.js → edits.js) yazar.
import * as THREE from 'three';
import { poseOf } from 'vithree/kit';
import { segmentAt } from './timeline.js';
import { coord, targetText } from './edits.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LIMIT = 30; // sürüklenen yer bu kareden dışarı çıkmaz (birim)

/** Çizim çağrılarını dinler: son karede kullanılan (sahne, perspektif kamera) çiftleri. clear() her kareden önce çağrılır. */
export function tapViews(renderer) {
  const views = [], render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    if (camera?.isPerspectiveCamera && !views.some((v) => v.camera === camera)) views.push({ scene, camera });
    return render(scene, camera);
  };
  return { views, clear() { views.length = 0; } };
}

/**
 * @param {{ host: HTMLElement,
 *           state: () => { inst: any, comp: any, model: any, frame: number, canvas: HTMLCanvasElement | null, playing: boolean, views: any[] },
 *           edit: { can: () => string | null, stageTarget: (k: number, actor: string) => any, restage: (k: number, actor: string, pos: number[]) => boolean } }} o
 */
export function createStageEdit({ host, state, edit }) {
  const layer = document.createElement('div');
  layer.className = 'st-layer';
  layer.innerHTML = '<svg aria-hidden="true"></svg><div class="st-label" hidden></div>';
  host.appendChild(layer);
  const svg = layer.querySelector('svg'), label = layer.querySelector('.st-label');
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v = new THREE.Vector3(), ndc = new THREE.Vector2();
  let selected = null, hovered = null, drag = null, pending = null; // pending: yazıldı, film yeniden kurulana dek hayalet kalır

  /** O karedeki sahne: derlenmiş senaryo, pozlar ve sahneyi çizen kamera. Film değilse ya da oynuyorsa null. */
  function context() {
    const st = state();
    if (!st.inst || !st.canvas || st.playing || st.model?.kind !== 'film' || !st.views?.length) return null;
    const k = Math.max(0, segmentAt(st.model, st.frame)), seg = st.model.segments[k], C = seg && st.comp.screenplay?.scenes[seg.scene - 1];
    if (!C) return null;
    const t = st.frame / st.model.fps, poses = {}, roots = {};
    for (const n of C.names) { try { poses[n] = poseOf(C, n, t, st.comp.bpm); } catch { /* bu oyuncu seçilemez */ } }
    // Elde tutulan, uçan ya da bırakılmış eşyanın yeri başkasından türer: sürüklenmez. Görünmeyen oyuncu da.
    const free = C.names.filter((n) => poses[n]?.visible && !C.actors[n].attach.some((e) => e.t <= t));
    // Sahneyi çizen kamera: oyuncu köklerini en çok taşıyan sahne (geçişte iki sahne birden çizilir).
    let view = null, best = -1;
    for (const w of st.views) {
      const found = {};
      for (const n of free) { const p = poses[n], o = w.scene.children.findLast((c) => c.visible && Math.abs(c.position.x - p.x) < 1e-4 && Math.abs(c.position.z - p.z) < 1e-4); if (o) found[n] = o; }
      const score = Object.keys(found).length;
      if (score > best) { best = score; view = w; Object.keys(roots).forEach((n) => delete roots[n]); Object.assign(roots, found); }
    }
    if (!view) return null;
    return { st, k, seg, C, t, poses, free, roots, camera: view.camera, rect: st.canvas.getBoundingClientRect() };
  }

  const size = (ctx, n) => ({ r: ctx.C.radii?.[n] ?? 0.5, h: ctx.C.heights?.[n] ?? 1.8 });
  /** Dünya noktası → tuval üzerindeki piksel (CSS). Kameranın arkasındaysa null. */
  function toScreen(camera, rect, x, y, z) {
    v.set(x, y, z).project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return [(v.x * 0.5 + 0.5) * rect.width, (-v.y * 0.5 + 0.5) * rect.height];
  }
  const aim = (camera, rect, e) => { ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1)); ray.camera = camera; ray.setFromCamera(ndc, camera); };
  /** İmlecin zemindeki yeri (y = 0); ufka ya da gökyüzüne bakıyorsa null. */
  function groundAt(camera, rect, e) {
    aim(camera, rect, e);
    const hit = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return hit && hit.distanceTo(camera.position) < 400 ? hit : null;
  }
  /** Oyuncunun ekrandaki kutusu: ayak, baş ve iki yanı (kameraya dik) izdüşürülür. */
  function boxOf(ctx, n) {
    const p = ctx.poses[n], { r, h } = size(ctx, n), cam = ctx.camera;
    const rx = cam.matrixWorld.elements[0], rz = cam.matrixWorld.elements[2], len = Math.hypot(rx, rz) || 1, ux = rx / len, uz = rz / len; // kameranın sağı, zeminde
    const pts = [[p.x - ux * r, 0, p.z - uz * r], [p.x + ux * r, 0, p.z + uz * r], [p.x - ux * r, h, p.z - uz * r], [p.x + ux * r, h, p.z + uz * r]].map((q) => toScreen(cam, ctx.rect, ...q));
    if (pts.some((q) => !q)) return null;
    return { x0: Math.min(...pts.map((q) => q[0])), x1: Math.max(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), y1: Math.max(...pts.map((q) => q[1])), d: Math.hypot(p.x - cam.position.x, p.z - cam.position.z) };
  }
  /** İmlecin altındaki oyuncu. exact: önce ağlara ışın (tıklamada); üzerinde gezinirken yalnızca kutular (ucuz). */
  function pick(ctx, e, exact) {
    const x = e.clientX - ctx.rect.left, y = e.clientY - ctx.rect.top;
    if (exact) {
      try {
        aim(ctx.camera, ctx.rect, e);
        const owner = new Map(Object.entries(ctx.roots).map(([n, o]) => [o, n]));
        for (const hit of ray.intersectObjects([...owner.keys()], true)) {
          let o = hit.object, shown = true, name = null;
          for (; o; o = o.parent) { if (!o.visible) shown = false; if (owner.has(o)) { name = owner.get(o); break; } }
          if (!shown || !name) continue;
          // Kök yanlış eşleşmiş olabilir (aynı noktada duran bir dekor): vuruş oyuncunun kendi hacminde olmalı.
          const p = ctx.poses[name], { r, h } = size(ctx, name);
          if (Math.hypot(hit.point.x - p.x, hit.point.z - p.z) <= r + 0.7 && hit.point.y <= h + 0.7) return name;
        }
      } catch { /* ışın atılamayan bir ağ: kutulara düşülür */ }
    }
    let best = null, bd = Infinity;
    for (const n of ctx.free) { const b = boxOf(ctx, n); if (b && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && b.d < bd) { bd = b.d; best = n; } }
    return best;
  }

  // ── Çizim: zeminde halka (seçili, üzerinde gezinilen, sürüklenen), ad ve [x, z] etiketi ──
  let low = 0; // son çizilen halkanın en alt noktası (etiket onun altına konur)
  function ring(ctx, camera, x, z, r, cls) {
    const pts = [];
    let y1 = 0;
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, q = toScreen(camera, ctx.rect, x + Math.cos(a) * r, 0.02, z + Math.sin(a) * r); if (!q) return ''; y1 = Math.max(y1, q[1]); pts.push(`${q[0].toFixed(1)},${q[1].toFixed(1)}`); }
    low = y1;
    return `<polygon class="${cls}" points="${pts.join(' ')}" />`;
  }
  const fmt = (pos) => `[${pos[0]}, ${pos[1]}]`;
  function draw() {
    const ctx = context(), st = state();
    layer.hidden = !ctx;
    if (st.canvas) st.canvas.title = st.inst && st.model && st.model.kind !== 'film' ? edit.can() ?? '' : '';
    if (!ctx) { svg.innerHTML = ''; label.hidden = true; if (st.canvas) st.canvas.style.cursor = ''; return; }
    const hostRect = host.getBoundingClientRect(), R = ctx.rect;
    Object.assign(layer.style, { left: `${R.left - hostRect.left}px`, top: `${R.top - hostRect.top}px`, width: `${R.width}px`, height: `${R.height}px` });
    svg.setAttribute('viewBox', `0 0 ${R.width} ${R.height}`);
    const g = drag?.live ? drag : pending;
    if (selected && !ctx.free.includes(selected) && !g) selected = null;
    let html = '', tag = null;
    if (hovered && hovered !== selected && ctx.free.includes(hovered) && !g) { const p = ctx.poses[hovered]; html += ring(ctx, ctx.camera, p.x, p.z, size(ctx, hovered).r + 0.12, 'hover'); }
    if (g) {
      const cam = g.camera, r = g.r + 0.12, a = toScreen(cam, R, g.from[0], 0.02, g.from[1]), b = toScreen(cam, R, g.pos[0], 0.02, g.pos[1]);
      html += ring(ctx, cam, g.from[0], g.from[1], r, 'from') + ring(ctx, cam, g.pos[0], g.pos[1], r, 'ghost');
      if (a && b) html += `<line class="path" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" /><circle class="dot" cx="${b[0]}" cy="${b[1]}" r="3.5" />`;
      if (b) tag = { at: [b[0], Math.max(b[1], low)], html: `<b>${esc(g.name)}</b> ${esc(fmt(g.pos))}<span>${esc(g.note)}</span>` };
    } else if (selected) {
      const p = ctx.poses[selected], at = toScreen(ctx.camera, R, p.x, 0.02, p.z), tg = edit.stageTarget(ctx.k, selected), why = drag?.blocked ?? null;
      html += ring(ctx, ctx.camera, p.x, p.z, size(ctx, selected).r + 0.12, 'sel');
      if (at) tag = { at: [at[0], Math.max(at[1], low)], html: `<b>${esc(selected)}</b> ${esc(fmt([coord(p.x, 0.01), coord(p.z, 0.01)]))}<span>${esc(why ?? (tg ? `drag to move · ${targetText(tg, ctx.seg.scene - 1)}` : 'cannot be moved here'))}</span>`, warn: !!why };
    }
    svg.innerHTML = html;
    label.hidden = !tag;
    if (tag) {
      label.innerHTML = tag.html; label.classList.toggle('warn', !!tag.warn);
      const w = label.offsetWidth, h = label.offsetHeight;
      label.style.left = `${Math.max(4, Math.min(R.width - w - 4, tag.at[0] - w / 2))}px`;
      label.style.top = `${Math.max(4, Math.min(R.height - h - 4, tag.at[1] + 8))}px`;
    }
    st.canvas.style.cursor = drag?.live ? 'grabbing' : hovered || (drag && !drag.blocked) ? 'grab' : '';
  }

  // ── Fare ──
  const onCanvas = (e) => e.target === state().canvas;
  const onKey = (e) => {
    if (e.key !== 'Escape' || !drag) return;
    e.preventDefault(); e.stopPropagation();
    drag = null; removeEventListener('keydown', onKey, true); draw();
  };
  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !onCanvas(e)) return;
    const ctx = context();
    if (!ctx) return;
    pending = null;
    const name = pick(ctx, e, true);
    selected = name; hovered = name;
    if (name) {
      const p = ctx.poses[name], camera = ctx.camera.clone(), hit = groundAt(camera, ctx.rect, e);
      // Tutulan nokta oyuncunun ayağı olmayabilir (başından tutulur): fark sürükleme boyunca korunur, oyuncu sıçramaz.
      drag = { name, k: ctx.k, x: e.clientX, y: e.clientY, camera, rect: ctx.rect, r: size(ctx, name).r, from: [coord(p.x, 0.01), coord(p.z, 0.01)], pos: [coord(p.x, 0.01), coord(p.z, 0.01)],
        off: hit && Math.hypot(hit.x - p.x, hit.z - p.z) < 6 ? [p.x - hit.x, p.z - hit.z] : null, live: false, blocked: null, note: '' };
      e.target.setPointerCapture(e.pointerId);
      addEventListener('keydown', onKey, true);
      e.preventDefault();
    }
    draw();
  });
  let raf = 0;
  host.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (raf) return;
      raf = requestAnimationFrame(() => { // üzerinde gezinme: karede bir kez
        raf = 0;
        const ctx = onCanvas(e) ? context() : null, name = ctx ? pick(ctx, e, false) : null;
        if (name !== hovered) { hovered = name; draw(); }
      });
      return;
    }
    if (!drag.live && !drag.blocked && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3) {
      const why = edit.can(), tg = why ? null : edit.stageTarget(drag.k, drag.name);
      if (why || !tg) { drag.blocked = why ?? `${drag.name} cannot be moved in this scene`; draw(); return; }
      drag.live = true; drag.note = targetText(tg, state().model.segments[drag.k].scene - 1);
    }
    if (!drag.live) return;
    const hit = groundAt(drag.camera, drag.rect, e);
    if (hit) {
      // Ayağından tutulmadıysa ilk andaki fark korunur; ızgara 0,1 birim (shift: 0,5).
      const grid = e.shiftKey ? 0.5 : 0.1, off = drag.off ?? (drag.off = [drag.from[0] - hit.x, drag.from[1] - hit.z]);
      drag.pos = [coord(Math.max(-LIMIT, Math.min(LIMIT, hit.x + off[0])), grid), coord(Math.max(-LIMIT, Math.min(LIMIT, hit.z + off[1])), grid)];
    }
    draw();
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    removeEventListener('keydown', onKey, true);
    if (d.live && e.type !== 'pointercancel' && (d.pos[0] !== d.from[0] || d.pos[1] !== d.from[1])) {
      if (edit.restage(d.k, d.name, d.pos)) pending = d; // film yeniden kurulana dek hayalet yerinde kalır
    }
    draw();
  };
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', end);
  host.addEventListener('pointerleave', () => { if (!drag && hovered) { hovered = null; draw(); } });
  const ro = new ResizeObserver(() => draw());
  ro.observe(host);

  return {
    /** Kare çizildi (ya da oynatma durumu değişti): katman o kareye göre yeniden çizilir, bekleyen hayalet silinir. fresh: film yeniden kuruldu. */
    refresh({ fresh = false } = {}) { pending = null; if (drag && (fresh || state().playing)) { drag = null; removeEventListener('keydown', onKey, true); } draw(); },
    get selected() { return selected; },
    select(name) { selected = name; draw(); },
  };
}
