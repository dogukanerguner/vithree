// Veriyle sürülen filmler: {{ad}} yerlerinin doldurulması (src/core/vars.js) ve komut satırı yanı (cli/vars.js). Tarayıcı gerekmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyVars } from '../src/core/vars.js';
import { dataNote, filmVars, parseCSV, readData, readVars, rowNames, withoutOptions } from '../cli/vars.js';

const FILM = { $schema: '../docs/screenplay.schema.json', vars: { name: 'friend', hold: 0.6, tags: ['a'], on: true }, cast: { mia: { kind: 'critter', accessories: '{{tags}}' } }, script: [{ title: 'Hi {{name}}!', for: '{{hold}}', dof: '{{ on }}' }, { mia: ['say', '{{name}}, {{ name }}.'] }] };

test('değişkenler: varsayılanlarla dolar, "vars" alanı çıkar, tür korunur', () => {
  const { spec, used } = applyVars(FILM);
  assert.equal('vars' in spec, false);
  assert.equal(spec.script[0].title, 'Hi friend!');
  assert.equal(spec.script[0].for, 0.6, 'metnin tamamı yer ise sayı sayı kalır');
  assert.equal(spec.script[0].dof, true);
  assert.deepEqual(spec.cast.mia.accessories, ['a']);
  assert.equal(spec.script[1].mia[1], 'friend, friend.');
  assert.deepEqual(used.sort(), ['hold', 'name', 'on', 'tags']);
  assert.equal(FILM.script[0].title, 'Hi {{name}}!', 'girdi değişmez');
  assert.equal(spec.$schema, FILM.$schema);
});

test('değişkenler: dışarıdan gelen metin varsayılanın türüne çevrilir', () => {
  const { spec } = applyVars(FILM, { values: { name: '007', hold: '2', tags: '["glasses","bow"]', on: 'false' }, strict: true });
  assert.equal(spec.script[0].title, 'Hi 007!', 'varsayılanı metin olan değer metin kalır');
  assert.equal(spec.script[0].for, 2);
  assert.equal(spec.script[0].dof, false);
  assert.deepEqual(spec.cast.mia.accessories, ['glasses', 'bow']);
  assert.throws(() => applyVars(FILM, { values: { hold: 'long' } }), /"hold" must be a number/);
  assert.throws(() => applyVars(FILM, { values: { on: 'maybe' } }), /true or false/);
  assert.throws(() => applyVars(FILM, { values: { tags: 'a,b' } }), /must be JSON/);
});

test('değişkenler: değersiz yer ve yeri olmayan ad açık hata verir; liste satırında fazla sütun serbesttir', () => {
  assert.throws(() => applyVars({ script: [{ title: '{{nmae}} {{name}}' }], vars: { name: 'x' } }), /\{\{nmae\}\} has no value \(did you mean \{\{name\}\}\?\)/);
  assert.throws(() => applyVars({ script: [{ title: '{{who}}' }] }), /--set who=/);
  assert.throws(() => applyVars(FILM, { values: { nmae: 'Ada' }, strict: true }), /no \{\{nmae\}\} \(did you mean name\?\)/);
  assert.equal(applyVars(FILM, { values: { name: 'Ada', email: 'a@example.com' }, strict: false }).spec.script[0].title, 'Hi Ada!');
  assert.throws(() => applyVars({ vars: ['a'] }), /"vars" must be an object/);
});

test('değişkenler: yer yoksa film aynen döner (aynı nesne)', () => {
  const plain = { cast: {}, script: [{ title: 'Hi' }] };
  assert.equal(applyVars(plain).spec, plain);
  const nested = applyVars({ vars: { a: 1 }, scenes: [{ vars: 'kept', title: '{{a}}' }] }).spec;
  assert.deepEqual(nested, { scenes: [{ vars: 'kept', title: 1 }] }, 'yalnız en üstteki "vars" çıkar');
});

test('değişkenler: --set, --vars ve alt süreç değerleri', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vithree-vars-'));
  try {
    writeFileSync(join(dir, 'p.json'), JSON.stringify({ name: 'Bo', n: 3 })); writeFileSync(join(dir, 'list.json'), '[1]');
    const at = (f) => join(dir, f);
    assert.equal(readVars(['render', 'x', '--scale', '0.5'], at, {}), null);
    assert.deepEqual(readVars(['render', 'x', '--vars', 'p.json', '--set', 'name=Ada', '--set=city=New York=NY'], at, {}), { values: { name: 'Ada', n: 3, city: 'New York=NY' }, strict: true });
    assert.throws(() => readVars(['--set', 'name'], at, {}), /--set needs name=value/);
    assert.throws(() => readVars(['--set'], at, {}), /got nothing/);
    assert.throws(() => readVars(['--vars', 'none.json'], at, {}), /no such file/);
    assert.throws(() => readVars(['--vars', 'list.json'], at, {}), /use --data/);
    assert.deepEqual(readVars(['--set', 'a=b'], at, { VITHREE_VARS: '{"values":{"k":"v"},"strict":false}' }), { values: { k: 'v' }, strict: false });
    assert.deepEqual(withoutOptions(['render', 'x', '--data', 'a.csv', '--set', 'a=b', '--scale', '0.5', '--vars=p.json', '--captions', '--set=c=d'], ['data', 'set', 'vars']), ['render', 'x', '--scale', '0.5', '--captions']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('değişkenler: CSV okuma ve dosya adları', () => {
  assert.deepEqual(parseCSV('\uFEFFname,city\r\nAda,"London, UK"\r\n\r\n"Bo ""B"" Li","two\nrows"\nCy,\n'), [{ name: 'Ada', city: 'London, UK' }, { name: 'Bo "B" Li', city: 'two\nrows' }, { name: 'Cy', city: '' }]);
  assert.deepEqual(parseCSV('name;price\nTea;4,50\n'), [{ name: 'Tea', price: '4,50' }]);
  assert.deepEqual(parseCSV('a\tb\n1\t2'), [{ a: '1', b: '2' }]);
  assert.deepEqual(parseCSV(''), []);
  assert.throws(() => parseCSV('a,b\n"x,1\n'), /never closed/);
  assert.throws(() => parseCSV('a,a\n1,2\n'), /twice/);
  assert.deepEqual(rowNames([{ name: 'Ada Lovelace' }, { name: 'İzmir Çay' }, { name: 'Ada Lovelace' }, { name: '' }, { id: 7, name: 'x' }]), ['ada-lovelace', 'izmir-cay', 'ada-lovelace-2', '4', '7']);
  // Tablo programlarının bıraktığı, yalnız ayırıcılardan oluşan satır video değildir; ayrışmayan harfler dosya adında kaybolmaz.
  assert.deepEqual(parseCSV('name,city\r\nAda,Paris\r\n,\r\n , \r\nBo,\r\n'), [{ name: 'Ada', city: 'Paris' }, { name: 'Bo', city: '' }]);
  assert.deepEqual(rowNames([{ name: 'Çağrı Öz' }, { name: 'Łukasz Straße' }, { name: 'Søren' }]), ['cagri-oz', 'lukasz-strasse', 'soren']);
  // Sütunlar ile filmin {{yer}}leri: tam örtüşme sessizdir, hiç örtüşmeme uyarıdır, kısmi örtüşme ne dolduğunu söyler.
  assert.equal(dataNote([{ name: 'Ada', city: 'Paris' }], ['name', 'city'], 'p.csv'), null);
  assert.equal(dataNote([{ name: 'Ada' }], null, 'p.csv'), null);
  assert.match(dataNote([{ nmae: 'Ada' }], ['name'], 'p.csv'), /^⚠ --data p\.csv: none of its columns \(nmae\) is a \{\{place\}\} of the film \(\{\{name\}\}\): every video will be the same$/);
  assert.match(dataNote([{ nmae: 'Ada' }], [], 'p.csv'), /it has none: write "vars"/);
  assert.equal(dataNote([{ name: 'Ada', town: 'x', mail: 'y' }], ['name', 'city'], 'p.csv'), '▸ --data p.csv: fills {{name}}; {{city}} keeps its default; columns "town", "mail" are not in the film');
  const dir = mkdtempSync(join(tmpdir(), 'vithree-data-'));
  try {
    mkdirSync(join(dir, 'films')); writeFileSync(join(dir, 'films', 'hi.json'), '{ "vars": { "name": "friend" }, "formats": ["wide", "reel"], "script": [{ "title": "Hi {{name}} from {{ city }}" }] }');
    assert.deepEqual([filmVars('hi', [dir]), filmVars('hi-reel', [dir]), filmVars('code-film', [dir])], [['name', 'city'], ['name', 'city'], null]);
    writeFileSync(join(dir, 'a.json'), '[{"name":"Ada"}]'); writeFileSync(join(dir, 'b.json'), '{"name":"Ada"}'); writeFileSync(join(dir, 'c.csv'), 'name\n');
    assert.deepEqual(readData(join(dir, 'a.json')), [{ name: 'Ada' }]);
    assert.throws(() => readData(join(dir, 'b.json'), 'b.json'), /--data b.json: must be a list of objects/);
    assert.throws(() => readData(join(dir, 'c.csv'), 'c.csv'), /no rows/);
    assert.throws(() => readData(join(dir, 'none.csv'), 'none.csv'), /no such file/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
