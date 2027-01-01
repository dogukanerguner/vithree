import * as THREE from 'three';
import { renderAudio } from './audio.js';
import { createExposure } from './exposure.js';
import { setPixelScale } from './text.js';
import { readNow } from './readback.js';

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
 * Kompozisyonun ölçüleri çizilebilir mi? Değilse ne yazılması gerektiğini söyleyen ileti (yoksa null). Eskiden durationInFrames: 0 render'ı
 * sonsuza dek bekletiyor, fps: 0 ffmpeg'in ham hatasıyla bitiyor, width: 0 sessizce 2 piksele dönüyordu.
 */
function shapeProblem(comp) {
  const is = (v) => typeof v === 'number' && Number.isFinite(v), id = comp.id ? `"${comp.id}": ` : '';
  for (const k of ['width', 'height']) if (!is(comp[k]) || comp[k] < 2 || comp[k] > 16384) return `${id}${k} is ${comp[k]}; it must be a number of pixels from 2 to 16384 (1920 × 1080 is full HD)`;
  if (!is(comp.fps) || comp.fps <= 0 || comp.fps > 240) return `${id}fps is ${comp.fps}; it must be a number of frames per second above 0, up to 240 (30 is usual)`;
  if (!Number.isInteger(comp.durationInFrames) || comp.durationInFrames < 1) return `${id}durationInFrames is ${comp.durationInFrames}; it must be a whole number of frames, 1 or more (seconds × fps, rounded: Math.round(5 * ${comp.fps}))`;
  return null;
}

/**
 * Kompozisyonu bir canvas'a bağlar; hem stüdyo hem de render CLI'si bunu kullanır.
 * sound: renderAudio'nun yerine geçen işlev (render sekmeleri sesi bir kez üretip paylaşır, bkz. render-entry.js).
 */
export async function mount(comp, { canvas, scale = 1, sound = renderAudio } = {}) {
  const bad = shapeProblem(comp);
  if (bad) throw new Error(bad);
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const width = even(comp.width * scale);
  const height = even(comp.height * scale);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // kenar yumuşatma MSAA render hedeflerinde yapılır
    alpha: !!comp.alpha, // saydam arka plan (comp.alpha): tuval ön çarpımlı RGBA tutar; mov (ProRes 4444), webm (VP9) ve png saydamlığı taşır
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  if (comp.alpha) renderer.setClearColor(0x000000, 0);
  renderer.setSize(width, height, false);

  for (const reset of resets) reset();
  setPixelScale(scale); // ekran yazılarının dokuları çizilen çözünürlükte üretilir (4K'da keskin); yerleşim kompozisyonun kendi boyutunda kalır
  const audio = comp.audio ? await sound(comp) : null;
  const base = { width, height, fps: comp.fps, durationInFrames: comp.durationInFrames, bpm: comp.bpm ?? null };
  const api = await comp.setup({ ...base, renderer, audio });
  if (typeof api?.render !== 'function') throw new Error(`${comp.id ? `"${comp.id}": ` : ''}setup() must return an object with a render(ctx) function that draws one frame; it returned ${api === null ? 'null' : Array.isArray(api) ? 'an array' : typeof api === 'object' ? 'an object without render' : typeof api}`);
  /* Bir karede fırlayan hata hangi karede olduğunu söyler: "boom" yerine "frame 12: boom" (render, still, lint, sheet aynı yoldan geçer). */
  const tag = (frame, e) => { if (e instanceof Error && !e.vithreeFrame) { e.vithreeFrame = true; e.message = `frame ${frame}: ${e.message}`; } return e; };

  const makeCtx = (frame) => {
    const time = frame / comp.fps;
    const beat = comp.bpm ? (time * comp.bpm) / 60 : 0;
    return { ...base, frame, time, beat, bar: beat / 4, audio: audio ? audio.at(frame) : null };
  };

  const gl = renderer.getContext();
  const read = (out) => { renderer.setRenderTarget(null); return readNow(gl, width, height, out); };
  const prepare = api.prepare ? (frame) => api.prepare(makeCtx(frame)) : null;
  let meter = null; // ölçüm tamponu: yalnızca otomatik pozlamada ayrılır
  const exposure = createExposure(comp.exposure, base, { renderer, prepare, draw: (f) => api.render(makeCtx(f)), read: () => read((meter ??= new Uint8Array(width * height * 4))) });
  return {
    comp, renderer, audio, width, height, exposure, alpha: !!comp.alpha,
    hasPrepare: !!api.prepare,
    async prepareFrame(frame) { try { if (prepare && exposure) await exposure.prepare(frame); if (prepare) await prepare(frame); } catch (e) { throw tag(frame, e); } },
    renderFrame(frame) {
      try { exposure?.apply(frame); api.render(makeCtx(frame)); } catch (e) { throw tag(frame, e); }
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
