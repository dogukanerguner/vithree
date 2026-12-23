// Promo (reklam) derleyicisi sınaması.
import { promo, TEMPLATES, FORMATS } from 'vithree/kit';

export function run() {
  const base = { id: 'p', template: 'product-launch', brand: { name: 'X' }, product: { kind: 'can' }, headline: 'HELLO', features: [{ title: 'A' }, { title: 'B' }], cta: { title: 'Go', button: 'Buy' }, music: { bpm: 120 } };
  const wide = promo(base), reel = promo({ ...base, format: 'reel' });
  const b = wide.promo.blocks;
  let err = null;
  try { promo({ ...base, template: 'nope' }); } catch (e) { err = e.message.slice(0, 30); }
  return {
    types: b.map((x) => x.type),
    onBeat: b.every((x) => Math.abs((x.t1 - x.t0) / 0.5 - Math.round((x.t1 - x.t0) / 0.5)) < 1e-9),
    contiguous: b.every((x, i) => i === 0 || x.t0 === b[i - 1].t1),
    sizes: [[wide.width, wide.height], [reel.width, reel.height]],
    sameTiming: reel.durationInFrames === wide.durationInFrames,
    templates: Object.keys(TEMPLATES), formats: Object.keys(FORMATS), err,
  };
}
