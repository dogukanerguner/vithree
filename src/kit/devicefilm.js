// Aygıtlı reklamların yönetmeni: hangi ekran ne zaman görünür, sayfa nereye kayar, imleç ne zaman tıklar, kamera neye yaklaşır.
// promo.js ürün bir aygıtsa (devices.js) bunu kullanır; hem klasik reklamda (aygıt hareket eder) hem ışık sahnesinde (kamera hareket eder).
// Bir duruş: { f: aygıtta bakılan nokta, x, y: onun ekrandaki yeri (yarım ekran yüksekliği birimi), S: ölçek, ry, rx: dönüş }.
// Her şey zamanın saf işlevidir: durumlar kurulumda sahne sahne hesaplanır, at(time) yalnızca aralarında geçiş yapar.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, spring, Easing } from 'vithree';
import { SCREEN_TRANSITIONS, frameDevice } from './devices.js';

/** Aygıtlı reklamda kullanılabilen sahneler. */
export const DEVICE_SCENES = ['hero', 'demo', 'feature', 'step', 'stat', 'text', 'quote', 'release', 'logo', 'compare', 'versus', 'countdown', 'cta'];
const HIDDEN = ['text', 'quote', 'release', 'logo', 'versus', 'countdown'], unseen = (b) => HIDDEN.includes(b.type) || (b.type === 'compare' && !!b.before.image); // yalnız yazı: aygıt kadrajdan çıkar
const io = (u) => Easing.inOutCubic(clamp(u)), isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const MOVE = 0.95, SWITCH = 0.6; // sahneler arası kamera hareketi, ekran geçişi (sn)

/**
 * "demo" sahnesinin alanlarını denetler ve zamanlar (derlemede; at: hata iletisinin başı). Döner: { region, box, moves, shows }.
 * moves: imlecin durakları { t, at, click } · shows: ekran değişimleri { t, i } (t mutlak saniye).
 */
export function timeDemo(b, { at, t0, dur, beat, count }) {
  const unit = (v) => typeof v === 'number' && v >= 0 && v <= 1, rect = (v, name) => { if (!Array.isArray(v) || v.length !== 4 || !v.every(unit) || !(v[2] > 0 && v[3] > 0) || v[0] + v[2] > 1.005 || v[1] + v[3] > 1.005) throw new Error(`${at}: "${name}" must be a part of the picture as [x, y, width, height], each from 0 to 1 (0, 0 is the top-left corner), like [0.5, 0.2, 0.4, 0.3], got ${JSON.stringify(v)}`); return v; };
  const region = b.zoom != null ? rect(b.zoom, 'zoom') : null, box = b.highlight === false ? null : Array.isArray(b.highlight) ? rect(b.highlight, 'highlight') : b.highlight != null && b.highlight !== true ? rect(b.highlight, 'highlight') : count < 2 && (b.cursor == null || b.cursor === false) ? region : null; // tıklanan ya da değişen ekranda bölge kendiliğinden kalkmaz
  if (b.highlight === true && !region) throw new Error(`${at}: "highlight": true lifts the part you "zoom" into; without a zoom write the part itself, like "highlight": [0.5, 0.2, 0.4, 0.3]`);
  if (b.transition != null && !SCREEN_TRANSITIONS.includes(b.transition)) throw new Error(`${at}: unknown transition ${JSON.stringify(b.transition)} (known: ${SCREEN_TRANSITIONS.join(', ')})`);
  if (b.scroll != null) checkScroll(b.scroll, at);
  // İmleç: bir nokta, bir durak ya da duraklar. Duraklar sahneye yayılır ve yarım vuruşa oturur.
  const stops = b.cursor == null || b.cursor === false ? [] : (Array.isArray(b.cursor) && typeof b.cursor[0] !== 'number' ? b.cursor : [b.cursor]).map((c) => (Array.isArray(c) ? { at: c, click: true } : c));
  for (const c of stops) if (!isObj(c) || !Array.isArray(c.at) || c.at.length !== 2 || !c.at.every(unit)) throw new Error(`${at}: "cursor" must be [x, y], { "at": [x, y], "click": true } or a list of those, each number from 0 to 1, got ${JSON.stringify(b.cursor)}`);
  const half = beat / 2, snap = (t) => t0 + Math.round((t - t0) / half) * half, first = Math.min(1.25, dur * 0.42), lastT = Math.max(first, dur - 1.25);
  const moves = stops.map((c, i) => ({ t: snap(t0 + (stops.length > 1 ? lerp(first, lastT, i / (stops.length - 1)) : first)), at: c.at, click: c.click !== false }));
  // Ekranlar: ilki sahneyle gelir; ötekiler tıklamalarla, tıklama yetmiyorsa sahneye eşit aralıklarla (vuruşta).
  const clicks = moves.filter((m) => m.click), n = count, shows = [];
  for (let i = 1; i < n; i++) shows.push({ t: clicks[i - 1] ? clicks[i - 1].t + 0.1 : snap(t0 + (dur * i) / n), k: i });
  return { region, box, moves, shows };
}
export function checkScroll(v, at) {
  const unit = (x) => typeof x === 'number' && x >= 0 && x <= 1;
  if (unit(v)) return v;
  if (!isObj(v) || (v.from != null && !unit(v.from)) || (v.to != null && !unit(v.to))) throw new Error(`${at}: "scroll" must be a place on the page from 0 (top) to 1 (bottom), or { "from": 0, "to": 1 }, got ${JSON.stringify(v)}`);
  if (v.ease != null && !(v.ease in Easing)) throw new Error(`${at}: unknown ease ${JSON.stringify(v.ease)} (known: ${Object.keys(Easing).join(', ')})`);
  return v;
}

/**
 * devices: [asıl, eşlik eden?] · project(pose, p) → [x, y] · dive: yalnız yazı sahnesinde aygıt aşağı mı iner (klasik) yoksa yana mı kaçar (ışık sahnesi).
 * Önce her blok için frame(b, …) çağrılır (yazılar yerleşirken), sonra compile(); ardından apply(time) aygıtları o ana getirir ve duruşu döndürür.
 */
export function createDirector({ blocks, devices, aspect, fps, project, stage = false, wipe = null }) { // wipe(b, time) → önce/sonra çizgisinin ekrandaki x'i
  const rig = new THREE.Group(), [main, mate] = devices, wide = aspect > 1.25;
  for (const d of devices) rig.add(d.root);
  // İkili duruş: küçük aygıt önde, büyük olan arkasında ve yanında.
  if (mate) {
    const small = main.height <= mate.height ? main : mate, big = small === main ? mate : main;
    small.root.position.set(-(big.width * 0.5 - small.width * 0.1), 0, 0.05); big.root.position.set(small.width * 0.34, 0, -0.03); big.root.rotation.y = -0.1; small.root.rotation.y = 0.12;
  }
  for (const d of devices) { d.home = d.root.position.clone(); d.root.updateMatrix(); }
  const P3 = (d, p) => p.clone().applyMatrix4(d.root.matrix), cornersOf = (list) => list.flatMap((d) => d.corners.map((p) => P3(d, p)));
  const deviceOf = (b) => (b.device && mate && b.device !== main.kind ? mate : main), duo = (b) => !!mate && (b.type === 'hero' || b.type === 'cta' || b.type === 'stat');

  const windowed = (d) => wide && d.kind === 'browser';

  // ── Ekran ve kaydırma çizelgesi: bloklar sırayla gezilir, her aygıtın son hâli bir sonrakine geçer ──
  const track = new Map(devices.map((d) => [d, [{ t: -9, i: 0, mode: 'push' }]])), rolls = new Map(devices.map((d) => [d, []])), endScroll = new Map(devices.map((d) => [d, 0]));
  for (const b of blocks) {
    if (unseen(b)) continue;
    const d = deviceOf(b), T = track.get(d), cur = T.at(-1).i, ids = b.type === 'compare' ? [b.before.screen ?? cur, b.after.screen ?? b.before.screen ?? cur] : b.shown ?? [b.screen ?? cur], last = ids.at(-1), mode = b.transition ?? (!d.touch && b.moves?.some((m) => m.click) ? 'fade' : 'push'), // imleçle tıklanan bilgisayar ekranı yerinde değişir
      D = b.t1 - b.t0;
    if (ids[0] !== cur) T.push({ t: b.t0 + (b === blocks[0] ? -9 : 0.12), i: ids[0], mode });
    if (b.type === 'compare') { if (last !== ids[0]) T.push({ t: b.tw, i: last, mode: 'wipe', b }); } else ids.slice(1).forEach((i, k) => T.push({ t: b.shows[k].t, i, mode }));
    const prev = ids[0] === cur ? endScroll.get(d) : 0, want = b.region ?? b.box, high = b.region && windowed(d) ? 0.06 + b.region[3] / d.pages[last].f / 2 : undefined, // geniş kadrajda bölge pencerenin üstüne yakın durur: çubuk kadrajda kalırken yakınlaşılabilir
      spec = b.scroll ?? d.specs[last]?.scroll ?? (want ? d.scrollTo(last, want[1] + want[3] / 2, high) : b.type === 'hero' || b.type === 'cta' || last !== cur ? 0 : prev);
    // Sahneye yazılan tek sayı bir yolculuktur: sayfa, durduğu yerden (yeni ekranda baştan) oraya sahne boyunca kayar. Yaklaşılan ya da vurgulanan yer varsa sayfa orada durur.
    const travel = typeof b.scroll === 'number' && !want, start = ids[0] === cur && ids.length === 1 ? prev : 0;
    const from = isObj(spec) ? spec.from ?? 0 : travel ? start : spec, to = isObj(spec) ? spec.to ?? 1 : spec, ease = Easing[(isObj(spec) && spec.ease) || 'inOutSine'];
    rolls.get(d).push({ t0: b.t0, prev: ids[0] === cur ? prev : from, at: (time) => lerp(from, to, ease(clamp((time - b.t0 - 0.4) / Math.max(0.3, D - 0.8)))) });
    endScroll.set(d, to); b.scrollEnd = to; b.last = last;
  }
  const scrollAt = (d, time) => { const L = rolls.get(d); let k = L.length - 1; while (k > 0 && time < L[k].t0) k--; if (!L[k]) return 0; const R = L[k], v = R.at(time); return lerp(R.prev, v, k || R.prev !== v ? io((time - R.t0) / MOVE) : 1); };

  const poses = new Map();
  /** Bir bloğun kadrajı: zone yazıdan kalan alan, edge yazının durduğu kenar. Döner: ulaşılan ölçek (iki yandan hangisi iyi, ona bakılır). */
  const solve = (b, zone, edge, o = {}) => {
    const d = deviceOf(b), both = duo(b), list = both ? devices : [d], corners = cornersOf(list), box = b.region;
    let region = null;
    if (box) { const g = 0.03, a = d.toView(b.last, [box[0], box[1]], b.scrollEnd), z = d.toView(b.last, [box[0] + box[2], box[1] + box[3]], b.scrollEnd), c = clamp; region = [[a[0], a[1]], [z[0], a[1]], [z[0], z[1]], [a[0], z[1]]].map(([u, v], i) => P3(d, d.view(c(u + (i === 0 || i === 3 ? -g : g) * (z[0] - a[0])), c(v + (i < 2 ? -g : g) * (z[1] - a[1])), 0.02))); }
    const lean = d.tilt * (region ? 0.92 : 0.62), S = (ry, rx, k = 1) => { const p = frameDevice({ project, corners, region, zone, edge, frame: aspect, ry, rx: rx + lean, bleed: o.bleed ?? 0, maxZoom: o.maxZoom ?? 3, roof: region && windowed(d) ? 0.93 : null }); p.S *= k; return p; };
    const [r0, r1] = o.ry ?? [0.1, 0.04], [x0, x1] = o.rx ?? [0.05, 0.03];
    return { a: S(r0, x0, region ? 0.95 : 0.975), b: S(r1, x1) };
  };
  const frame = (b, zone, edge, o) => { const p = solve(b, zone, edge, o); poses.set(b, p); b.zone = zone; return p; };
  const mixPose = (A, B, k) => ({ f: A.f.clone().lerp(B.f, k), x: lerp(A.x, B.x, k), y: lerp(A.y, B.y, k), S: Math.exp(lerp(Math.log(A.S), Math.log(B.S), k)), ry: lerp(A.ry, B.ry, k), rx: lerp(A.rx, B.rx, k) });

  const hidden = blocks.map(unseen), firstShown = blocks.findIndex((_, i) => !hidden[i]), tOpen = blocks[firstShown]?.t0 ?? 0;
  const inside = (i, time) => {
    let j = i; if (hidden[i]) { j = i; while (j >= 0 && hidden[j]) j--; if (j < 0) j = firstShown; }
    const b = blocks[j], P = poses.get(b), u = clamp((time - b.t0) / (b.t1 - b.t0)), p = mixPose(P.a, P.b, 1 - (1 - u) ** 1.7);
    return hidden[i] && !stage ? { ...p, y: p.y - 2.7, rx: p.rx + 0.3 } : p;
  };
  const poseAt = (time) => {
    let i = blocks.findIndex((b) => time < b.t1); if (i < 0) i = blocks.length - 1;
    const local = time - blocks[i].t0, p = inside(i, time);
    if (!i) { if (stage || hidden[0]) return p; const s = spring({ frame: local * fps - 2, fps, stiffness: 46, damping: 12 }); return { ...p, y: p.y - 1.5 * (1 - s), rx: p.rx + (main.kind === 'laptop' ? 0 : 0.55) * (1 - s) }; }
    if (local >= MOVE) return p;
    const q = inside(i - 1, time), k = hidden[i - 1] && !hidden[i] && !stage ? 1 - (1 - clamp(local / MOVE)) ** 3 /* kadraja giriş hemen başlar, yumuşak durur */ : io(local / MOVE), m = mixPose(q, p, k);
    // Uzak iki yer arasında kamera hafifçe geri çekilir, sonra yeniden yaklaşır.
    if (!hidden[i] && !hidden[i - 1]) m.S *= 1 - 0.16 * Math.sin(Math.PI * k) * clamp(q.f.distanceTo(p.f) / (main.screen.width * 0.5));
    return m;
  };
  /** Bir aygıtın kadrajdan çekilme payı: 0 yerinde, 1 dışarıda. */
  const awayAt = (d, time) => { const off = (i) => (hidden[i] ? (stage ? 1 : 0) : mate && !duo(blocks[i]) && deviceOf(blocks[i]) !== d ? 1 : 0); let i = blocks.findIndex((b) => time < b.t1); if (i < 0) i = blocks.length - 1; return i ? lerp(off(i - 1), off(i), io((time - blocks[i].t0) / MOVE)) : off(0); };

  const apply = (time) => {
    let i = blocks.findIndex((b) => time < b.t1); if (i < 0) i = blocks.length - 1;
    const b = blocks[i], pose = poseAt(time), unit = 1 / pose.S, l = time - tOpen;
    for (const d of devices) {
      const away = awayAt(d, time), dir = wide && b.edge === 'right' ? -1 : d === main && mate ? -1 : 1;
      d.root.visible = away < 0.999; d.root.position.copy(d.home); d.root.position.x += dir * away * unit * (aspect * 2 + 0.6);
      // Dizüstü ilk göründüğü sahnede açılır. Tarayıcı sayfasıyla birlikte gelir: boş beyaz pencere ilk karede bozuk görünür.
      let power = 1;
      if (d.kind === 'laptop') { d.open(l < 3 ? Easing.inOutCubic(clamp((l - 0.45) / 1.15)) : 1); power = smoothstep(1.15, 1.6, l); }
      const T = track.get(d); let k = T.length - 1; while (k > 0 && time < T[k].t) k--;
      const sc = scrollAt(d, time); let mix = k ? io((time - T[k].t) / SWITCH) : 1, line = null;
      const prevEnd = k ? (rolls.get(d).findLast((r) => r.t0 <= T[k].t - 0.2)?.at(T[k].t) ?? 0) : 0;
      if (T[k].mode === 'wipe') { // çizgi ekranın neresinde: ekranın üst ve alt kenarı kadraja izdüşürülür
        const x = wipe(T[k].b, time), at = (v) => { const [x0] = project(pose, P3(d, d.view(0, v))), [x1] = project(pose, P3(d, d.view(1, v))); return (x - x0) / (x1 - x0); };
        line = [at(0), at(1)]; mix = Math.min(...line) >= 1 ? 1 : 0.5;
      }
      d.show({ a: T[Math.max(0, k - 1)].i, b: T[k].i, mix, mode: T[k].mode, scrollA: prevEnd, scrollB: sc, power, wipe: line });
      d.sheen(0.32 - pose.ry * 1.6 + 0.05 * Math.sin(time * 0.6), 0.01 + 0.022 * Math.min(1, d.average.g * 1.4)); // koyu ekranda yansıma daha hafif
      // Vurgu: kamera varınca bölge kalkar, sahne bitmeden yerine oturur.
      const own = deviceOf(b) === d && !hidden[i], hb = own ? b.box : null, first = b.moves?.[0]?.t ?? Infinity, up = hb ? spring({ frame: (time - b.t0 - 0.8) * fps, fps, stiffness: 130, damping: 17 }) * (1 - io((time - b.t1 + 0.42) / 0.36)) * (time > b.t0 + 0.8 ? 1 : 0) : 0;
      if (hb) { const p = d.toView(b.last, [hb[0], hb[1]], sc), q = d.toView(b.last, [hb[0] + hb[2], hb[1] + hb[3]], sc); d.highlight([...p, ...q], mix >= 1 ? up : 0); } else d.highlight(null);
      // İmleç: ilk durağa ekranın içinden gelir (önceki sahnede de varsa kaldığı yerden), duraklar arasında yay çizerek gider.
      const M = own ? b.moves : null;
      if (M?.length) {
        const before = blocks[i - 1], from = before?.moves?.length && deviceOf(before) === d ? before.moves.at(-1).at : [lerp(M[0].at[0], 0.5, 0.75), Math.min(0.96, M[0].at[1] + 0.3)];
        let p = from, press = 0, ring = -1;
        for (const [n, m] of M.entries()) {
          const a = n ? M[n - 1].at : from, lead = Math.min(0.75, n ? (m.t - M[n - 1].t) * 0.8 : 0.75), k2 = io((time - m.t + lead) / lead);
          if (k2 > 0) p = [lerp(a[0], m.at[0], k2), lerp(a[1], m.at[1], k2) - 0.05 * Math.sin(Math.PI * k2)];
          const x = time - m.t; if (m.click && x > -0.08 && x < 0.6) { press = Math.exp(-(((x - 0.02) / 0.07) ** 2)); ring = x / 0.55; }
        }
        const seen = d.touch ? smoothstep(first - 0.45, first - 0.1, time) * (1 - smoothstep(M.at(-1).t + 0.35, M.at(-1).t + 0.6, time)) : smoothstep(b.t0 + 0.2, b.t0 + 0.45, time) * (1 - smoothstep(b.t1 - 0.3, b.t1 - 0.08, time));
        d.cursor(p, { size: unit * (d.touch ? 0.13 : 0.125), alpha: seen, press, ring });
      } else d.cursor(null);
    }
    // vithree lint: bu sahnede gösterilen yerler (imlecin durakları, vurgu, etiketin değdiği nokta); kamera varınca kadrajda olmalılar.
    const marks = [], d0 = deviceOf(b), on = (u, v) => P3(d0, d0.view(...d0.toView(b.last, [u, v], scrollAt(d0, time))));
    if (!hidden[i] && time - b.t0 > MOVE) {
      for (const m of b.moves ?? []) if (time <= m.t + 0.1) marks.push({ what: 'cursor target', points: [on(...m.at)] });
      if (b.box) { const [x, y, w, h] = b.box; marks.push({ what: 'highlight', points: [on(x, y), on(x + w, y), on(x, y + h), on(x + w, y + h)] }); }
      if (b.callout && Array.isArray(b.at)) marks.push({ what: 'callout target', points: [on(...b.at)] });
    }
    rig.userData.lint = { kind: 'marks', device: d0.kind, marks };
    return { pose, block: b, index: i };
  };
  /** Ekrandaki video: bu anda görünen klibin saniyesi, görünmüyorsa null. */
  const clipTime = (d, screen, start, time) => { const T = track.get(d); let k = T.length - 1; while (k > 0 && time < T[k].t) k--; const e = T[k].i === screen ? T[k] : k && T[k - 1].i === screen && time < T[k].t + SWITCH ? T[k - 1] : null; return e ? Math.max(0, time - Math.max(0, e.t)) + start : null; };
  /** Görüntüdeki [x, y] noktasının rig içindeki yeri (etiket buraya değer). */
  const spot = (b, at, time) => { const d = deviceOf(b), [u, v] = d.toView(b.last, at, scrollAt(d, time)); return P3(d, d.view(u, clamp(v), 0.004)); };
  return { rig, solve, frame, apply, spot, clipTime, deviceOf, duo, hidden: unseen, main, mate };
}
