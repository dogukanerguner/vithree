import * as THREE from 'three';
import { renderAudio } from './audio.js';
import { createExposure } from './exposure.js';

/**
 * Bir kompozisyon tanımlar.
 * {
 *   id, width, height, fps, durationInFrames, bpm?,
 *   audio?(offlineCtx, info)        → WebAudio grafiğini kurar (isteğe bağlı)
 *   exposure?  'auto' | sayı | { auto, target, min, max, speed } → pozlama (bkz. exposure.js; yoksa hiçbir şey değişmez)
 *   setup({ renderer, width, height, fps, audio, ... }) → { render(ctx), prepare?(ctx) }
 *   prepare(ctx) eşzamansız olabilir: çizimden önce beklenir (video kareleri gibi).
 * }
 * render(ctx) saf olmalı: aynı ctx.frame her zaman aynı pikselleri üretir.
 */
export function defineComposition(comp) {
  for (const k of ['id', 'width', 'height', 'fps', 'durationInFrames', 'setup'])
    if (comp[k] == null) throw new Error(`vithree: kompozisyonda "${k}" eksik`);
  return comp;
}

const resets = new Set();
/**
 * Modül düzeyindeki bir önbelleği kuruluma bağlar: verilen işlev her mount() öncesinde çağrılır.
 * three.js nesnesi (malzeme, geometri, doku) saklayan her önbellek bunu kullanmalı; yoksa ikinci kurulum
 * ilkinden farklı kimlik sırası, dolayısıyla farklı çizim sırası ve farklı pikseller üretir.
 */
export function perMount(reset) {
  resets.add(reset);
}

/**
 * Kompozisyonu bir canvas'a bağlar; hem stüdyo hem de render CLI'si bunu kullanır.
 * sound: renderAudio'nun yerine geçen işlev (render sekmeleri sesi bir kez üretip paylaşır, bkz. render-entry.js).
 */
export async function mount(comp, { canvas, scale = 1, sound = renderAudio } = {}) {
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const width = even(comp.width * scale);
  const height = even(comp.height * scale);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // kenar yumuşatma MSAA render hedeflerinde yapılır
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);

  for (const reset of resets) reset();
  const audio = comp.audio ? await sound(comp) : null;
  const base = { width, height, fps: comp.fps, durationInFrames: comp.durationInFrames, bpm: comp.bpm ?? null };
  const api = await comp.setup({ ...base, renderer, audio });

  const makeCtx = (frame) => {
    const time = frame / comp.fps;
    const beat = comp.bpm ? (time * comp.bpm) / 60 : 0;
    return { ...base, frame, time, beat, bar: beat / 4, audio: audio ? audio.at(frame) : null };
  };

  const gl = renderer.getContext();
  const read = (out) => { renderer.setRenderTarget(null); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out); return out; };
  const prepare = api.prepare ? (frame) => api.prepare(makeCtx(frame)) : null;
  let meter = null; // ölçüm tamponu: yalnızca otomatik pozlamada ayrılır
  const exposure = createExposure(comp.exposure, base, { renderer, prepare, draw: (f) => api.render(makeCtx(f)), read: () => read((meter ??= new Uint8Array(width * height * 4))) });
  return {
    comp, renderer, audio, width, height, exposure,
    hasPrepare: !!api.prepare,
    async prepareFrame(frame) { if (prepare && exposure) await exposure.prepare(frame); if (prepare) await prepare(frame); },
    renderFrame(frame) {
      exposure?.apply(frame);
      api.render(makeCtx(frame));
    },
    /** Son çizilen karenin ham RGBA pikselleri (alttan üste; ffmpeg tarafında vflip). */
    readPixels(out) {
      return read(out);
    },
    dispose() {
      api.dispose?.();
      renderer.dispose();
    },
  };
}
