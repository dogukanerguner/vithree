// Desen, palet ve tasarım sınaması (tarayıcıda çalışır).
import { createPattern, patternsReady, palette, design, film, variant, createCharacter, createSet, worldPreset, luma, typeface, loadTypeface, oceanWaves, createOcean, forestLayout, forestHeight, forestCover, cityLayout, lightningFlash, promo, promoDesign, TYPEFACE_NAMES, MAKER_NAMES, HERO_NAMES, GEO_NAMES, ICON_NAMES, PALETTE_COUNT } from 'vithree/kit';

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
  const tri = (root) => { let n = 0; root.traverse((o) => { if (o.isMesh) n++; }); return n; };
  const va = variant('creature', 5), vb = variant('creature', 5), vc = variant('creature', 6);
  const ch = createCharacter({ kind: 'kid', seed: 3, hair: 'bun' }), plain = createCharacter({ kind: 'kid' });
  const w1 = worldPreset('harbour'), w2 = worldPreset('harbour'), worlds = new Set(Array.from({ length: 30 }, (_, i) => { const w = worldPreset(i).world; return `${w.time}|${w.climate}|${w.trees.join()}|${w.horizon}`; }));
  const room = createSet({ preset: 'studio', wall: 3, floor: 'checker', furnish: 9 }), bare = createSet({ preset: 'studio', wall: 3, floor: 'checker' }), world = createSet({ preset: 'world', seed: 4 });
  ch.apply({}); plain.apply({});
  const two = film({ id: 't2', music: false, design: 'a', cast: { a: { kind: 'kid' } }, scenes: [{ design: 'a', script: [{ a: 'wave' }] }, { design: 'b', script: [{ a: 'wave' }] }] }).screenplay.scenes;
  const tf = typeface('bebas'), fonts = await loadTypeface(typeface('abril')).then((l) => l.length, (e) => e.message);
  const allFaces = await Promise.all(TYPEFACE_NAMES.map((n) => loadTypeface(typeface(n)).then(() => true, () => n)));
  const pd = promoDesign('neon'), ad = promo({ id: 'pd', template: 'product-launch', design: 'neon', brand: { name: 'X' }, product: { kind: 'can' }, headline: 'HI', features: [{ title: 'A' }], cta: { title: 'Go' } });
  const beach = createSet('beach'), nb = (() => { let n = 0; beach.scene.traverse((o) => { if (o.isMesh) n++; }); return n; })();
  beach.update(1); const z1 = beach.scene.children.map((c) => c.position.z).join(); beach.update(2); const z2 = beach.scene.children.map((c) => c.position.z).join(); beach.update(1);
  const acts = film({ id: 'ta', music: false, cast: { a: { kind: 'kid', at: [-1, 0] }, b: { kind: 'robot', at: [1, 0] }, u: { kind: 'umbrella', heldBy: 'a' }, s: { kind: 'sign', text: 'HI', heldBy: 'b' } }, script: [{ a: 'clap', b: 'fall' }, { a: 'laugh', b: 'think' }, { a: 'shrug', b: 'shiver' }, { a: 'facepalm' }] }).screenplay.scenes[0];
  const wx = ['rain', 'snow', 'leaves', 'petals'].map((w) => { const st = createSet({ preset: 'meadow', weather: w }), im = st.scene.children.find((c) => c.isInstancedMesh && c.name === 'weather'); st.update(1); const a1 = im.instanceMatrix.array.slice(0, 64).join(); st.update(2); const a2 = im.instanceMatrix.array.slice(0, 64).join(); st.update(1); return a1 !== a2 && a1 === im.instanceMatrix.array.slice(0, 64).join(); });
  let wxErr = ''; try { createSet({ preset: 'meadow', weather: 'frogs' }); } catch (e) { wxErr = e.message.slice(0, 26); }
  const B = (o) => promo({ id: 'tp', music: { bpm: 120 }, brand: { name: 'X' }, ...o }), types = (c) => c.promo.blocks.map((b) => b.type);
  const cd = B({ template: 'countdown', count: 3, headline: 'V', product: { kind: 'can' }, cta: { title: 'Go' } }), ba = B({ template: 'before-after', product: { kind: 'box' }, before: { title: 'a' }, after: { title: 'b' }, cta: { title: 'Go' } }), ls = B({ template: 'logo-sting', tagline: 't' });
  const perr = (o) => { try { B(o); return ''; } catch (e) { return e.message.slice(0, 30); } };
  const oc = createOcean({}), s1 = oc.sample(10, 5, 2), y1 = s1.y, nl = Math.hypot(s1.normal.x, s1.normal.y, s1.normal.z);
  const qd = film({ id: 'tq', music: false, design: 'a', cast: { k: { kind: 'kid' }, d: { kind: 'dog' } }, script: [{ d: 'sit', k: 'sit' }] }).screenplay.scenes[0];
  let spErr = ''; try { createCharacter({ kind: 'animal', species: 'x' }); } catch (e) { spErr = e.message.slice(0, 26); }
  const quad = [JSON.stringify(variant('animal', 3)) === JSON.stringify(variant('animal', 3)), JSON.stringify(variant('animal', 3)) !== JSON.stringify(variant('animal', 4)), createCharacter({ kind: 'dog' }).height > createCharacter({ kind: 'cat' }).height, qd.actors.d.spec.color == null, spErr];
  const st = film({ id: 'ts', music: false, cast: { rex: { kind: 'dog' }, k: { kind: 'kid', at: [2, 0] } }, script: [{ narrate: 'Once.' }, { card: 'LATER', for: 1 }, { rex: ['bark', 3] }, { k: ['mood', 'happy'] }] }).screenplay.scenes[0];
  const serr = (o) => { try { film({ id: 'te', music: false, cast: { a: { kind: 'kid' } }, ...o }); return ''; } catch (e) { return e.message.slice(0, 22); } };
  const story = [st.narration.length, st.subtitles[0].italic === true, st.cards.length, st.sfx.filter((x) => x.type === 'cry').length, serr({ scenes: [{ script: [{ a: 'wave' }] }, { music: 'jazz', script: [{ a: 'wave' }] }] }).length > 0, serr({ script: [{ a: 'wave', sfx: 'nope' }] })];
  const c5 = cityLayout({ seed: 5 }), c6 = cityLayout({ seed: 6 });
  const kerr = (o) => { try { B(o); return ''; } catch (e) { return e.message.slice(0, 24); } };
  const ads = [types(B({ template: 'carousel', items: [{ title: 'a' }, { title: 'b' }], cta: { title: 'Go' } })).join(), types(B({ template: 'feature-tour', steps: [{ title: 'a' }, { title: 'b' }, { title: 'c' }], cta: { title: 'Go' } })).join(),
    kerr({ template: 'carousel', items: [{ title: 'a' }] }), kerr({ brand: 'nope', template: 'logo-sting', tagline: 't' }), promo({ id: 'bk', brand: 'sprout', template: 'logo-sting', tagline: 't' }).promo.blocks.length > 0];
  const serr2 = (script) => { try { film({ id: 'te2', music: false, cast: { a: { kind: 'kid' }, b: { kind: 'kid', at: [2, 0] } }, script }); return ''; } catch (e) { return e.message.slice(0, 28); } };
  const guards = [serr2([{ a: 'hug' }]), serr2([{ a: 'throw' }]), serr2([{ a: ['mood', 'zesty'] }]), serr2([{ shot: { type: 'birdseye' }, a: 'wave' }])];
  const cerr = (f) => { try { f(); return ''; } catch (e) { return e.message.slice(0, 28); } };
  const food = film({ id: 'tf', music: false, cast: { k: { kind: 'kid' }, d: { kind: 'dog', at: [2, 0] }, apple: { kind: 'apple', heldBy: 'k' } }, script: [{ k: 'eat' }, { k: ['eat', { finish: true }] }] }).screenplay.scenes[0];
  const extras = [cerr(() => createCharacter({ kind: 'kid', accessories: ['monocle'] })), cerr(() => createCharacter({ kind: 'dog', hat: 'fez' })), serr2([{ a: ['carry', 'b'] }]), food.duration > 0];
  const fl = forestLayout({ seed: 4, radius: 600, inner: 200 }), fl2 = forestLayout({ seed: 4, radius: 600, inner: 200 }), fl3 = forestLayout({ seed: 5, radius: 600, inner: 200 });
  let flOk = fl.data.length === fl.count * 8 && fl.dynamic > 0 && fl.dynamic < fl.count;
  for (let i = 0; i < fl.count; i++) { const o = i * 8, sp = fl.data[o + 5]; if (!(fl.data[o + 3] > 0) || (sp !== 0 && sp !== 1) || Math.hypot(fl.data[o], fl.data[o + 2]) > 601) flOk = false; }
  const cov = forestCover(0, 0, { seed: 4, clearings: [[0, 0, 40]] });
  const forest = [fl.count > 100, flOk, fl.data.every((v, i) => v === fl2.data[i]), fl.count !== fl3.count || fl.data.some((v, i) => v !== fl3.data[i]), cov < 0.05, Number.isFinite(forestHeight(12, -30, 4)) && forestHeight(12, -30, 4) === forestHeight(12, -30, 4)];
  return {
    forest,
    ads, guards, extras,
    story,
    quad,
    city: [JSON.stringify(c5.parts) === JSON.stringify(cityLayout({ seed: 5 }).parts), JSON.stringify(c5.parts) !== JSON.stringify(c6.parts), c5.parts.every((p) => p.h > 0), new Set(c5.parts.map((p) => p.kind)).size >= 5, lightningFlash(-1), lightningFlash(5) < 0.01],
    ocean: [JSON.stringify(oceanWaves({ seed: 3 })) === JSON.stringify(oceanWaves({ seed: 3 })), JSON.stringify(oceanWaves({ seed: 3 })) !== JSON.stringify(oceanWaves({ seed: 4 })), oc.sample(10, 5, 2).y === y1, oc.sample(10, 5, 3).y !== y1, Math.abs(nl - 1) < 1e-3],
    templates: [types(cd).join(), cd.promo.blocks[0].t1 - cd.promo.blocks[0].t0, types(ba).join(), types(ls).join(), ls.durationInFrames / ls.fps > 3 && ls.durationInFrames / ls.fps < 5, perr({ template: 'countdown', count: 0 }), perr({ template: 'before-after', before: { title: 'a' } })],
    weather: [wx, wxErr],
    beach: [nb > 40, z1 !== z2, z1 === beach.scene.children.map((c) => c.position.z).join()],
    acts: [acts.sfx.filter((x) => x.type === 'clap').length, acts.actors.b.acts[0].arg, acts.actors.u.isProp && acts.actors.s.isProp],
    type: [tf.title(100), typeface(5).id === typeface(5).id, new Set(Array.from({ length: 40 }, (_, i) => typeface(i).id)).size > 12, fonts >= 2, allFaces.every((x) => x === true) || allFaces.filter((x) => x !== true)],
    promoDesign: [JSON.stringify(pd) === JSON.stringify(promoDesign('neon')), pd.colors.bg.length, !!pd.shapes.family, ad.durationInFrames > 0],
    variety: [JSON.stringify(va) === JSON.stringify(vb), JSON.stringify(va) !== JSON.stringify(vc), ch.height > 0.5 && ch.height !== plain.height, tri(ch.root) > 10],
    worlds: [JSON.stringify(w1.world) === JSON.stringify(w2.world), worlds.size > 20, tri(world.scene) > 40, tri(room.scene) > tri(bare.scene) + 10,
      ['harbour', 'dune', ...Array.from({ length: 60 }, (_, i) => i)].filter((s) => { const w = worldPreset(s), [x, y, z] = w.sun[2]; return (Math.max(...w.ground.map(luma)) * (w.hemi[2] + (w.sun[1] * y) / Math.hypot(x, y, z))) / Math.PI > 0.92; })],
    identity: [two[0].actors.a.spec.seed === two[1].actors.a.spec.seed, two[0].actors.a.spec.color !== two[1].actors.a.spec.color || two[0].set.preset !== two[1].set.preset],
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
