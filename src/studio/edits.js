// Doğrudan düzenleme hareketlerinin saf mantığı: zaman çizelgesinde bir adımı uzatıp kısaltmak, sırasını değiştirmek,
// sahnede bir oyuncuyu sürükleyip yerini değiştirmek. Her hareket film JSON'unun METNİ üzerinde tek bir küçük değişikliktir
// (json-tools.js): dokunulmayan yerlerin yazımı ve anahtar sırası aynen kalır. DOM'a dokunmaz; stüdyo da sınamalar da
// aynı fonksiyonları kullanır. Geri alma yığını (createHistory) da buradadır.
import { parse, nodeAt, moveItemTo, setProp } from './json-tools.js';

// Derleyicinin varsayılanları (src/kit/film.js): filmin sonundaki pay ve ara sahnelerin sonundaki pay (sn).
export const TAIL = { film: 1.2, scene: 0.3 };

/** Saniye yazımı: milisaniyeye AŞAĞI yuvarlanır — adımın bitişi seçilen kareyi geçmesin (bkz. retimeValue). */
export const secs = (v) => String(+(Math.floor(Math.max(0, v) * 1000 + 1e-4) / 1000).toFixed(3));
/** Zemin koordinatı: ızgaraya oturtulur (varsayılan 0,1 birim); -0 yazılmaz. */
export const coord = (v, grid = 0.1) => +(Math.round(v / grid) * grid).toFixed(2) || 0;

/** Sahnenin (0'dan başlar) adım dizisinin belgedeki yolu. */
export const scriptPath = (value, scene) => (Array.isArray(value?.scenes) ? ['scenes', scene, 'script'] : ['script']);
const scriptOf = (value, scene) => (Array.isArray(value?.scenes) ? value.scenes[scene]?.script : value?.script);

/**
 * Bir adımın zaman çizelgesindeki bloğunun nelerden oluştuğu. Derleyicide adım `dur` (en uzun eylem, ya da yazılıysa `for`)
 * kadar sürer, ardından `gap` kadar beklenir; sahnenin son adımının bloğu sahne sonu payını (tail) da içerir.
 * seg: { scene, index } 0'dan başlar; t0, t1 bloğun başı ve sonu (sn).
 * Dönen: { own, gap, tail, hasFor, minFor, minGap } — minFor / minGap: bloğun sonunun inebileceği en erken kare.
 */
export function stepTiming(value, { scene, index, t0, t1 }, fps) {
  const multi = Array.isArray(value?.scenes), script = scriptOf(value, scene), step = script?.[index];
  if (!step || typeof step !== 'object' || Array.isArray(step)) return null;
  const last = index === script.length - 1;
  const tail = !last ? 0 : !multi || scene === value.scenes.length - 1 ? value.tail ?? TAIL.film : value.scenes[scene].tail ?? TAIL.scene;
  const gap = typeof step.gap === 'number' ? step.gap : 0, own = Math.max(0, t1 - t0 - gap - tail);
  return { own, gap, tail, hasFor: step.for != null,
    minFor: Math.ceil((t0 + gap + tail) * fps + 0.5), // `for` en az yarım kare
    minGap: Math.ceil((t1 - gap) * fps - 1e-6) }; // `gap` en az 0
}

/**
 * Bloğun sonu `frame` karesine çekilince yazılacak değer (sn). key 'for': adımın kendi süresi (gap ve pay aynen kalır);
 * key 'gap': adımdan sonraki bekleme. Aşağı yuvarlandığı için sonraki adım tam o karede başlar.
 */
export function retimeValue(timing, key, frame, fps, t1) {
  const d = frame / fps - t1;
  return +secs(key === 'gap' ? timing.gap + d : timing.own + d);
}

const fail = () => null;
/** Adımın `for` ya da `gap` değerini yazar. path: adımın belgedeki yolu. Dönen: { text, focus, label } | null. */
export function retimeStep(text, path, key, seconds) {
  const doc = parse(text), node = doc.ok ? nodeAt(doc.root, path) : null;
  if (node?.type !== 'object' || (key !== 'for' && key !== 'gap')) return fail();
  return { ...setProp(text, node, key, secs(seconds)), label: `step ${path.at(-1) + 1} · ${key} ${secs(seconds)} s` };
}

/** Adımı kendi sahnesinin içinde `to` sırasına taşır. arrPath: adım dizisinin yolu. */
export function reorderStep(text, arrPath, from, to) {
  const doc = parse(text), arr = doc.ok ? nodeAt(doc.root, arrPath) : null;
  if (arr?.type !== 'array') return fail();
  const r = moveItemTo(text, arr, from, to);
  return r && { ...r, label: `step ${from + 1} moved to ${to + 1}` };
}

/** Sürüklenen bloğun bırakılacağı sıra: orta noktası imleçten önce kalan (kendisi dışındaki) adımların sayısı. */
export const dropIndex = (mids, t) => mids.filter((m) => m < t).length;

/**
 * Oyuncunun o adımdaki yerini hangi alan belirliyor? O adımda ya da ondan önce (aynı sahnede) bir `walk` / `run` varsa onun
 * `to` değeri; yoksa sahnenin kendi kadro girdisindeki `at`; o da yoksa kadrodaki `at` (yazılmamışsa eklenir).
 * scene, step 0'dan başlar. Dönen: { kind: 'walk' | 'run' | 'scene' | 'cast', obj: yol, key, step?, shared? } | null.
 */
export function stageTarget(value, scene, step, actor) {
  const base = value?.cast?.[actor];
  if (!base || typeof base !== 'object') return null;
  const script = scriptOf(value, scene), sp = scriptPath(value, scene);
  if (!Array.isArray(script)) return null;
  for (let j = Math.min(step, script.length - 1); j >= 0; j--) {
    const a = script[j]?.[actor];
    if (Array.isArray(a) && (a[0] === 'walk' || a[0] === 'run') && Array.isArray(a[1]?.to)) return { kind: a[0], obj: [...sp, j, actor, 1], key: 'to', step: j };
  }
  const multi = Array.isArray(value.scenes), over = multi ? value.scenes[scene]?.cast?.[actor] : undefined;
  if (over === false) return null; // bu sahnede yok
  if (over && typeof over === 'object' && over.at != null) return { kind: 'scene', obj: ['scenes', scene, 'cast', actor], key: 'at' };
  return { kind: 'cast', obj: ['cast', actor], key: 'at', shared: multi };
}

/** Hedefin kısa anlatımı (arayüzde, sürüklerken). */
export const targetText = (tg, scene) => (!tg ? '' : tg.kind === 'walk' || tg.kind === 'run' ? `${tg.kind} target in step ${tg.step + 1}`
  : tg.kind === 'scene' ? `start position in scene ${scene + 1}` : tg.shared ? 'start position (cast, every scene)' : 'start position (cast)');

/** Oyuncunun yerini yazar: pos [x, z]. Dönen: { text, focus, label, target } | null. */
export function restage(text, scene, step, actor, pos) {
  const doc = parse(text);
  if (!doc.ok) return fail();
  const tg = stageTarget(doc.value, scene, step, actor), node = tg ? nodeAt(doc.root, tg.obj) : null;
  if (node?.type !== 'object') return fail();
  const at = `[${coord(pos[0], 0.01)}, ${coord(pos[1], 0.01)}]`;
  return { ...setProp(text, node, tg.key, at), label: `${actor} to ${at}`, target: tg };
}

/**
 * Geri alma yığını: metnin anlık görüntüleri. Yazarken art arda gelen değişiklikler tek girdide birleşir (merge);
 * hazır düzenlemeler ve sürüklemeler her biri ayrı bir girdidir. Saat dışarıdan verilir (now): saf kalır.
 */
export function createHistory({ limit = 300, window: span = 800 } = {}) {
  let stack = [], at = -1, open = false;
  return {
    reset(text) { stack = [{ text, label: null, time: 0, caret: 0 }]; at = 0; open = false; },
    /** Metin değiştiyse kaydeder. Dönen: kaydedildi mi. */
    record(text, { label = null, merge = false, now = 0, caret = null } = {}) {
      if (at < 0) { this.reset(text); return false; }
      if (stack[at].text === text) return false;
      if (merge && open && at === stack.length - 1 && at > 0 && now - stack[at].time < span) Object.assign(stack[at], { text, time: now, caret });
      else {
        stack.length = at + 1;
        stack.push({ text, label, time: now, caret });
        if (stack.length > limit) stack.shift();
        at = stack.length - 1;
      }
      open = merge;
      return true;
    },
    /** Bir önceki metin: { text, caret, label } (label: geri alınan değişikliğin adı) ya da null. */
    undo() { if (at <= 0) return null; open = false; const undone = stack[at]; at--; return { text: stack[at].text, caret: stack[at].caret, label: undone.label }; },
    redo() { if (at < 0 || at >= stack.length - 1) return null; open = false; at++; return { text: stack[at].text, caret: stack[at].caret, label: stack[at].label }; },
    get canUndo() { return at > 0; },
    get canRedo() { return at >= 0 && at < stack.length - 1; },
    get size() { return stack.length; },
  };
}
