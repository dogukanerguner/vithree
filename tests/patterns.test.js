// Desen, palet ve tasarım sınaması (tarayıcıda çalışır).
import { createPattern, patternsReady, palette, design, film, MAKER_NAMES, HERO_NAMES, GEO_NAMES, ICON_NAMES, PALETTE_COUNT } from 'vithree/kit';

const sum = (canvas) => { const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (Math.imul(h, 31) + d[i]) >>> 0; return h; };

export async function run() {
  const all = MAKER_NAMES.map((n) => createPattern({ use: n, seed: 3, size: 128 }));
  const a = createPattern({ use: 'kilim', seed: 5, size: 128 }), b = createPattern({ use: 'kilim', seed: 5, size: 128 }), c = createPattern({ use: 'kilim', seed: 6, size: 128 });
  const svg = [createPattern({ use: 'hero:topography', size: 128 }), createPattern({ use: 'geo:hexagons', size: 128 }), createPattern({ use: 'icon:star,heart', size: 128 })];
  const blank = sum(createPattern({ use: 'dots', colors: ['#808080', '#808080'], size: 128 }).canvas);
  const before = svg.map((p) => sum(p.canvas));
  await patternsReady();
  const err = (f) => { try { f(); return null; } catch (e) { return e.message.slice(0, 24); } };
  const f = film({ id: 't', music: false, design: 'fiesta', cast: { a: { kind: 'kid' }, b: { kind: 'robot', color: '#123456' } }, script: [{ a: 'wave' }] }).screenplay.scenes[0];
  return {
    counts: [MAKER_NAMES.length, HERO_NAMES.length, GEO_NAMES.length, ICON_NAMES.length > 1000, PALETTE_COUNT > 1500],
    drawn: all.every((p) => new Set(p.canvas.getContext('2d').getImageData(0, 0, 128, 128).data).size > 3),
    same: sum(a.canvas) === sum(b.canvas), seedChanges: sum(a.canvas) !== sum(c.canvas),
    svgDrawn: svg.every((p, i) => sum(p.canvas) !== before[i] || sum(p.canvas) !== blank),
    seedPick: [createPattern(4821, { size: 64 }).id === createPattern(4821, { size: 64 }).id, new Set(Array.from({ length: 40 }, (_, i) => createPattern(i, { size: 32 }).id)).size > 20],
    palettes: [palette('saami').id, palette('nice:3').colors.length > 2, palette('wada:120').id, palette(['#111111', '#eeeeee']).background, palette(7).id === palette(7).id],
    design: [design('fiesta').wall.use === design('fiesta').wall.use, design('fiesta').backdrop !== design('other').backdrop || design('fiesta').wall.use !== design('other').wall.use, design(3, { cast: 5 }).cast.length],
    filmDesign: [f.set.preset, !!f.set.wall, !!f.set.floor, !!f.actors.a.spec.color, f.actors.b.spec.color, f.actors.b.spec.pattern === undefined],
    errors: [err(() => createPattern('nope')), err(() => createPattern('hero:nope')), err(() => palette('nope')), err(() => createPattern('icon:not-an-icon'))],
  };
}
