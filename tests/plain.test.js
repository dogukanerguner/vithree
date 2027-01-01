// İlk kez film yazanın yolu: kısa yazımlar (src/kit/plain.js), komut satırının anlayışı (cli/words.js, vithree new) ve hepsini bir kerede söyleyen hatalar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HAIR_COLORS, NATURE_COLORS, natureColors } from '../src/kit/color-words.js';
import { plain, unusedFields } from '../src/kit/plain.js';
import { compileChecked, isPromo, validate } from '../src/kit/validate.js';
import { ffmpegHelp, filmArg, filmArgs, goodFrame, slug, unknownCommand } from '../cli/words.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), read = (p) => readFileSync(join(root, p), 'utf8');
const SCHEMA = { promo: JSON.parse(read('docs/promo.schema.json')), screenplay: JSON.parse(read('docs/screenplay.schema.json')) };
const kindOf = (s) => (isPromo(s) ? 'promo' : 'screenplay'), open = (s, opt) => plain(s, SCHEMA[kindOf(s)], kindOf(s), opt);
const left = (s) => validate(s, SCHEMA[kindOf(s)], { names: s.cast ? Object.keys(s.cast) : null });
const cast = { mia: { kind: 'kid', at: [-2, 0] }, rex: { kind: 'dog', at: [2, 0] }, ball: { kind: 'ball', at: [0, 1] } };
/** Tek adımlı filmin o adımı, çevrildikten sonra; çevrilen film şemadan geçmelidir. */
const step = (s, more = {}) => { const r = open({ cast, script: [s], ...more }); assert.deepEqual(left(r.spec), [], JSON.stringify(r.spec)); return r.spec.script[0]; };

test('geçerli film olduğu gibi kalır: aynı nesne, not yok', () => {
  for (const dir of ['films', 'templates']) for (const f of readdirSync(join(root, dir)).filter((f) => f.endsWith('.json'))) { const s = JSON.parse(read(`${dir}/${f}`)), r = open(s); assert.equal(r.spec, s, f); assert.deepEqual(r.notes, [], f); }
});

test('eylemlerin kısa yazımları', () => {
  assert.deepEqual(step({ mia: 'Hello there!' }).mia, ['say', 'Hello there!']);
  assert.deepEqual(step({ mia: 'Merhaba Ömer' }).mia, ['say', 'Merhaba Ömer']);
  assert.deepEqual(step({ mia: { say: 'Hi' } }).mia, ['say', 'Hi']);
  assert.deepEqual(step({ mia: { action: 'walk', to: [1, 0] } }).mia, ['walk', { to: [1, 0] }]);
  assert.deepEqual(step({ mia: { say: 'Oh no.', mood: 'sad' } }).mia, [['mood', 'sad'], ['say', 'Oh no.']]);
  assert.deepEqual(step({ mia: ['walk', [1, 0]] }).mia, ['walk', { to: [1, 0] }]);
  assert.deepEqual(step({ mia: ['walk', 'rex'] }).mia, ['walk', { to: [0.5, 0], then: 'rex' }], 'yanına kadar, ona dönük');
  assert.deepEqual(step({ mia: ['throw', 'ball'] }).mia, ['throw', { prop: 'ball', to: 'rex' }]);
  assert.deepEqual(step({ mia: 'smile' }).mia, ['mood', 'happy']);
  assert.deepEqual(step({ mia: ['pet', 'rex'] }).mia, ['pat', 'rex']);
  assert.deepEqual(step({ mia: ['wave', 2] }).mia, ['wave', { for: 2 }]);
  assert.deepEqual(step({ speaker: 'mia', line: 'Hi' }), { mia: ['say', 'Hi'] });
  assert.deepEqual(step({ mia: ['say', 'Oh.'], mood: 'sad' }).mia, [['mood', 'sad'], ['say', 'Oh.']]);
  assert.equal(step({ shot: 'closeup', mia: 'wave' }).shot, 'close:mia');
  assert.equal(step({ shot: 'wide', for: '3s' }).for, 3);
  assert.equal(step({ shot: 'wide', duration: 3 }).for, 3);
});

test('anlamı tek olmayan yazıma dokunulmaz: hata olarak kalır', () => {
  for (const s of [{ mia: 'wave hand' }, { mia: 'wvae' }, { mia: ['fly'] }, { text: 'Hello' }, { mia: ['throw', 'rex'] }]) { const film = { cast, script: [s] }, r = open(film); assert.equal(r.spec, film, JSON.stringify(s)); assert.ok(left(film).length); }
  const many = { cast: { ...cast, tom: { kind: 'kid' } }, script: [{ mia: ['throw', 'ball'] }] }; assert.equal(open(many).spec, many, 'iki aday: kime atılacağı bilinmez');
});

test('kadro, set ve film alanları', () => {
  const r = open({ title: 'Lost', set: 'cafe', music: 'happy', weather: 'rain', format: 'vertical', cast: [{ name: 'ann', kind: 'woman', age: 30 }, { name: 'ted', kind: 'boy', hair: 'long red' }, { name: 'bo', kind: 'golden retriever' }, { name: 'bun', kind: 'rabbit' }], script: [{ ann: 'Hello there!' }] });
  assert.deepEqual(left(r.spec), []);
  assert.deepEqual(r.spec.set, { preset: 'home', room: 'cafe', weather: 'rain' }); assert.equal(r.spec.music, 'playful'); assert.deepEqual(r.spec.formats, ['reel']); assert.equal(r.spec.script[0].title, 'Lost');
  assert.deepEqual(r.spec.cast, { ann: { kind: 'person', sex: 'female', age: 'adult' }, ted: { kind: 'person', sex: 'male', age: 'child', hair: { style: 'long', color: '#a5482a' } }, bo: { kind: 'dog', breed: 'retriever' }, bun: { kind: 'animal', species: 'bunny' } });
  assert.equal(open({ set: 'meadow', cast: { ted: { kind: 'boy' } }, script: [] }).spec.cast.ted.kind, 'kid', 'çizgi film setinde çocuk');
  assert.deepEqual(open({ cast: { mia: { kind: 'kid' } }, props: { b: { kind: 'ball' } }, script: [] }).spec.cast.b, { kind: 'ball' });
});

test('reklam: düz yazılar, şablon ve marka adı; şablonun göstermediği alan', () => {
  const r = open({ template: 'product-ad', brand: 'Luna Coffee', product: 'mug', features: ['Fresh'], cta: 'Visit us' }, { templates: ['product-launch'], brands: ['sprout'] });
  assert.deepEqual(r.spec, { template: 'product-launch', brand: { name: 'Luna Coffee' }, product: { kind: 'coffee' }, features: [{ title: 'Fresh' }], cta: { title: 'Visit us' } });
  assert.equal(open({ template: 'sale', brand: 'sprout' }, { brands: ['sprout'] }).notes.length, 0);
  const T = { a: (s) => [s.headline], b: (s) => [s.price, s.headline] };
  assert.match(unusedFields({ template: 'a', price: '$4', headline: 'x' }, T).join(), /"price" is not shown by the template "a" \(b shows it/);
  assert.deepEqual(unusedFields({ template: 'b', price: '$4' }, T), []);
});

test('["eat", "apple"]: filmde tek yiyecek varsa anlaşılır, ikisi varsa dokunulmaz', () => {
  const eat = (...foods) => plain({ cast: { f: { kind: 'dog' }, ...Object.fromEntries(foods.map((k) => [k, { kind: k }])) }, script: [{ f: ['eat', 'apple'] }] }, SCHEMA.screenplay, 'screenplay').spec.script[0].f;
  assert.equal(eat('apple'), 'eat'); assert.deepEqual(eat('apple', 'cake'), ['eat', 'apple']);
});

test('kadroda olmayan bütün adlar bir kerede söylenir; derlenen filme karışılmaz', () => {
  const film = { cast: { mia: { kind: 'kid' } }, script: [{ shot: 'close:mai' }, { mia: ['look', 'up'] }, { mia: ['hug', 'tom'] }] };
  assert.throws(() => compileChecked(film, SCHEMA.screenplay, 'screenplay', () => { throw new Error('Screenplay, step 1: x'); }), (e) => /look at "up"/.test(e.message) && /hug "tom"/.test(e.message) && e.message.split('\n').length === 3);
  assert.equal(compileChecked(film, SCHEMA.screenplay, 'screenplay', () => 7), 7);
});

test('komut satırı: film yolu, yanlış komut, kısa seçenek, çıktı dosyası', () => {
  assert.equal(filmArg('films/party.json'), 'party'); assert.equal(filmArg('./films/party.json'), 'party'); assert.equal(filmArg('party.json'), 'party'); assert.equal(filmArg('C:\\x\\films\\party.json'), 'party'); assert.equal(filmArg('party'), 'party'); assert.equal(filmArg('src/compositions/party/index.js'), 'src/compositions/party/index.js');
  const opt = {}; assert.deepEqual(filmArgs('still', ['still', 'party', '30'], opt), ['still', 'party']); assert.equal(opt.frame, '30');
  assert.throws(() => filmArgs('render', ['render', 'party', '-o'], {}), /write --out/);
  assert.throws(() => filmArgs('render', ['render', 'party', 'a.mp4'], {}), /--out out\/a\.mp4/);
  assert.match(unknownCommand('preview', ['dev', 'render']), /Did you mean "dev"/); assert.match(unknownCommand('party', ['render'], (id) => id === 'party'), /vithree render party/);
  assert.equal(slug("Ela'nın Doğum Günü!"), 'elanin-dogum-gunu'); assert.equal(slug('my-film'), 'my-film'); assert.equal(slug('!!!'), '');
  assert.match(ffmpegHelp('darwin'), /brew install ffmpeg/); assert.match(ffmpegHelp('win32'), /winget/);
});

test('still: kare verilmezse filmin ortasındaki adımın ortası', () => {
  assert.deepEqual(goodFrame([[0.3, 2], [2, 4], [4, 4], [4, 6]], 180, 30), { frame: 90, index: 2 });
  assert.deepEqual(goodFrame([], 100, 30), { frame: 50, index: null });
});

test('vithree new ve info --fix', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vithree-new-')), run = (...a) => { const r = spawnSync(process.execPath, [join(root, 'cli/vithree.js'), ...a], { encoding: 'utf8', cwd: dir, env: { ...process.env, VITHREE_PROJECT: dir } }); return { code: r.status, text: r.stdout + r.stderr }; };
  try {
    assert.equal(run('new', 'My Party', '--format', 'vertical').code, 0);
    const film = JSON.parse(readFileSync(join(dir, 'films/my-party.json'), 'utf8')); assert.deepEqual(film.formats, ['reel']); assert.equal(film.script[0].title, 'MY PARTY'); assert.deepEqual(left(film), []);
    assert.ok(readFileSync(join(dir, 'films/my-party.json'), 'utf8').split('\n').length < 22, 'bir adım bir satır');
    assert.match(run('new', 'my-party').text, /already exists/); assert.match(run('new', 'x', '--set', 'beach').text, /no option --set/); assert.match(run('new', 'x', '--template', 'reel', '--format', 'huge').text, /--format must be/);
    assert.equal(run('new', 'inner', '--code').code, 0); assert.ok(readdirSync(join(dir, 'compositions')).includes('inner'));
    assert.match(run('render').text, /needs the name of a film: vithree render my-party/); assert.match(run('version').text, /^vithree \d+\.\d+/);
    mkdirSync(join(dir, 'films'), { recursive: true }); writeFileSync(join(dir, 'films/talk.json'), JSON.stringify({ cast, script: [{ mia: 'Hello there!' }] }));
    assert.match(run('info', 'films/talk.json', '--fix').text, /written out in full/); assert.deepEqual(JSON.parse(readFileSync(join(dir, 'films/talk.json'), 'utf8')).script[0].mia, ['say', 'Hello there!']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('renk adları: "brown" kahverengidir, saçınki ayrıdır; adı geçmeyen renge ve nesneye dokunulmaz', () => {
  const same = { kind: 'dog', color: '#a52a2a', accent: 'brown', at: [0, 0] };
  assert.equal(natureColors(same), same);
  const c = natureColors({ kind: 'person', color: 'Brown', coat: { style: 'coat', color: 'brown' }, hair: { style: 'bob', color: 'brown' }, hairColor: 'ginger', name: 'brown' });
  assert.deepEqual([c.color, c.coat, c.hair.color, c.hairColor, c.name], [NATURE_COLORS.brown, { style: 'coat', color: NATURE_COLORS.brown }, HAIR_COLORS.brown, HAIR_COLORS.ginger, 'brown']);
});
