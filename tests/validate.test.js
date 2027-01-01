// Film denetimi (src/kit/validate.js), belgelerdeki JSON örnekleri, film kaydının ayrılığı ve npm paketinin içeriği: tarayıcısız bölümler.
// Kaydın tarayıcı yanı (bozuk dosya ötekini gizlemez): tests/run.js, "film kaydı".
import { test } from 'node:test';
import { applyVars } from '../src/core/vars.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileChecked, editDistance, explain, isPromo, nearest, validate } from '../src/kit/validate.js';
import { missingFromPack, packList } from '../scripts/check-pack.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), read = (p) => readFileSync(join(root, p), 'utf8');
const SCHEMA = { promo: JSON.parse(read('docs/promo.schema.json')), screenplay: JSON.parse(read('docs/screenplay.schema.json')) };
const problems = (spec, opt) => { const kind = isPromo(spec) ? 'promo' : 'screenplay'; return validate(spec, SCHEMA[kind], { names: spec.cast ? Object.keys(spec.cast) : null, ...opt }).map((e) => explain(e, kind, spec)); };
const cast = { mia: { kind: 'kid' }, bolt: { kind: 'robot' } };

test('öneri: en yakın sözcük', () => {
  assert.equal(editDistance('subtitle', 'title'), 3);
  assert.deepEqual(nearest('ctach', ['catch', 'fetch', 'reel']), ['catch']);
  assert.deepEqual(nearest('zzzzzz', ['catch', 'fetch']), []);
});

test('hazır filmler ve şablonlar kusursuz geçer', () => {
  for (const dir of ['films', 'templates']) for (const f of readdirSync(join(root, dir)).filter((f) => f.endsWith('.json'))) assert.deepEqual(problems(JSON.parse(read(`${dir}/${f}`))), [], `${dir}/${f}`);
});

test('her katmanda bilinmeyen alan, yeri ve en yakın adıyla söylenir', () => {
  const T = [
    [{ template: 'reel', taglin: 'x' }, /^Promo: unknown field "taglin" \(did you mean "tagline"\?/],
    [{ scenes: [{ type: 'text', lines: ['a'] }, { type: 'hero', subtitle: 'x' }] }, /^Promo, scene 2: unknown field "subtitle" \(did you mean "title"\?/],
    [{ template: 'sale', brand: { name: 'x', colors: { accnt: '#fff' } } }, /brand.*unknown field "accnt" \(did you mean "accent"\?/],
    [{ template: 'sale', product: { kind: 'can', colour: 'red' } }, /product.*unknown field "colour" \(did you mean "color"\?/],
    [{ tittle: 'x', cast, script: [] }, /^Screenplay: unknown field "tittle"/],
    [{ cast: { mia: { kind: 'kid', colour: 'red' } }, script: [] }, /mia.*unknown field "colour" \(did you mean "color"\?/],
    [{ cast, script: [{ mia: ['walk', { to: [1, 0], gat: 'sneak' }] }] }, /step 1.*unknown field "gat" \(did you mean "gait"\?/],
    [{ cast, set: { preset: 'night', wether: 'snow' }, script: [] }, /set.*unknown field "wether" \(did you mean "weather"\?/],
  ];
  for (const [spec, re] of T) { const p = problems(spec); assert.equal(p.length, 1, JSON.stringify(p)); assert.match(p[0], re); }
});

test('yanlış değer ve yanlış tür', () => {
  assert.match(problems({ template: 'sale', product: { kind: 'cann' } })[0], /"cann".*did you mean "can"\?/);
  assert.match(problems({ cast, set: 'nigth', script: [] })[0], /"nigth".*did you mean "night"\?/);
  assert.equal(problems({ cast, script: 'x' }).length, 1);
  assert.deepEqual(problems({ cast, script: [{ mia: [['mood', 'sad'], ['say', 'Hi']] }] }), []); // eylem listesi
});

test('sıra: önce bilinmeyen alan, sonra derleyicinin kendi iletisi, en son şema', () => {
  const run = (spec, compile) => compileChecked(spec, SCHEMA.promo, 'promo', compile);
  assert.throws(() => run({ template: 'reel', taglin: 'x' }, () => { throw new Error('derleyici'); }), /unknown field "taglin"/);
  assert.throws(() => run({ template: 'reel' }, () => { throw new Error('derleyici'); }), /derleyici/);
  assert.equal(run({ template: 'reel' }, () => 7), 7);
  // Bütün yanlışlar bir kerede: bilinmeyen alan, yanlış "stage" sözcüğünü gizlemez.
  assert.throws(() => run({ template: 'premium', stage: 'sofbox', taglin: 'x' }, () => 7), (e) => /"taglin"/.test(e.message) && /unknown stage "sofbox" \(did you mean "softbox"/.test(e.message));
});

test('belgelerdeki JSON örnekleri şemadan geçer', () => {
  let seen = 0; const bad = [];
  for (const doc of ['README.md', 'AGENTS.md', 'llms.txt', 'skills/vithree/SKILL.md', ...readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)]) {
    const text = read(doc);
    for (const m of text.matchAll(/^( *)```json\n([\s\S]*?)^\1```/gm)) {
      const at = `${doc}:${text.slice(0, m.index).split('\n').length}`, src = m[2].replace(/^\s*\/\/.*$/gm, '');
      const parse = (t) => { for (const s of [t, `{${t}}`, `[${t}]`]) try { return JSON.parse(s); } catch { /* parça olabilir */ } }, whole = parse(src);
      const pieces = whole !== undefined ? [whole] : src.split('\n').filter((l) => l.trim()).map((l) => parse(l.replace(/,\s*$/, ''))); // her satırı ayrı bir seçenek olan örnek
      for (let v of pieces) {
        if (v === undefined) { if (!/…|\.\.\./.test(src)) bad.push(`${at}: not valid JSON`); continue; }
        if (v && !Array.isArray(v) && typeof v === 'object' && v.vars) v = applyVars(v).spec; /* {{ad}} yerleri varsayılanlarla dolar, yükleyicideki gibi */
        // Tam film, filmin bir parçası ({ "music": … }), adımlar ya da sahneler.
        const guess = Array.isArray(v) ? [{ scenes: v }, { cast: actorsIn(v), script: v }] : [v, { template: 'reel', ...v }, { cast: actorsIn(v.script ?? []), script: [], ...v, ...(v.scenes && { script: undefined }) }, { cast: actorsIn([v]), script: [v] }, { scenes: [v] }, { cast: v, script: [] }];
        const best = guess.map((g) => problems(g)).sort((a, b) => a.length - b.length)[0];
        seen++; bad.push(...best.map((b) => `${at}: ${b.slice(0, 160)}`));
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(seen > 25, `${seen} örnek`);
});
/** Adımlardaki, şemanın bilmediği anahtarlar oyuncu adıdır. */
function actorsIn(steps) {
  const own = Object.keys(SCHEMA.screenplay.$defs.step.properties);
  return Object.fromEntries(steps.flatMap((s) => Object.keys(s ?? {})).filter((k) => !own.includes(k) && /^[a-z]\w*$/.test(k)).map((k) => [k, { kind: 'critter' }]));
}

test('npm paketi, belgelerin andığı her dosyayı taşır', () => {
  const { files } = packList();
  assert.deepEqual(missingFromPack(files).map((b) => `${b.doc} → ${b.path}: ${b.why}`), []);
  for (const f of ['AGENTS.md', 'src/registry.js', 'films/catch.json', 'films/asli.json', 'cli/help.js', 'docs/promo.schema.json']) assert.ok(files.has(f), f);
});

test('yardım: her komut kendi kullanımını ve bir örnek yazar, bilinmeyen komut en yakınını önerir', () => {
  const run = (...a) => { const r = spawnSync(process.execPath, [join(root, 'cli/vithree.js'), ...a], { encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr }; };
  const still = run('still', '--help'), make = run('new', 'x', '--help'), all = run('--help'), typo = run('rendr', 'x');
  assert.match(still.text, /Usage:\n  vithree still <film> \[--frame/); assert.match(still.text, /Example:\n  npx vithree still/); assert.equal(still.code, 0);
  assert.match(make.text, /--template/); assert.match(all.text, /AGENTS\.md/);
  assert.equal(typo.code, 1); assert.match(typo.text, /Unknown command "rendr"\. Did you mean "render"\?/);
});
