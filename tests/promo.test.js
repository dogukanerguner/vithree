// Promo (reklam) derleyicisi sınaması.
import { promo, TEMPLATES, FORMATS } from 'vithree/kit';

export function run() {
  const base = { id: 'p', template: 'product-launch', brand: { name: 'X' }, product: { kind: 'can' }, headline: 'HELLO', features: [{ title: 'A' }, { title: 'B' }], cta: { title: 'Go', button: 'Buy' }, music: { bpm: 120 } };
  const wide = promo(base), reel = promo({ ...base, format: 'reel' });
  const b = wide.promo.blocks;
  let err = null;
  try { promo({ ...base, template: 'nope' }); } catch (e) { err = e.message.slice(0, 30); }
  // Kapalı sözlükler: bilinmeyen değer, bilinenlerin listesiyle birlikte hata verir.
  const fail = (o) => { try { promo({ ...base, ...o }); return ''; } catch (e) { return e.message; } };
  const vocab = [fail({ music: 'jazz' }), fail({ music: { style: 'jazz', bpm: 100 } }), fail({ music: { file: 'no-such-track.mp3' } }), fail({ shapeStyle: { family: 'cubes' } }), fail({ shapeStyle: { finish: 'chrome' } }), fail({ format: 'tall' })];
  const fine = [fail({ music: 'gentle' }), fail({ music: false }), fail({ music: { style: 'tense', bpm: 100 } }), fail({ shapeStyle: { family: 'soft', finish: 'matte' } }), fail({ design: 'neon' }), fail({ brand: { name: 'X', typeface: 'not-a-face' } })];
  return {
    types: b.map((x) => x.type),
    onBeat: b.every((x) => Math.abs((x.t1 - x.t0) / 0.5 - Math.round((x.t1 - x.t0) / 0.5)) < 1e-9),
    contiguous: b.every((x, i) => i === 0 || x.t0 === b[i - 1].t1),
    sizes: [[wide.width, wide.height], [reel.width, reel.height]],
    sameTiming: reel.durationInFrames === wide.durationInFrames,
    templates: Object.keys(TEMPLATES), formats: Object.keys(FORMATS), err, vocab, fine,
  };
}
