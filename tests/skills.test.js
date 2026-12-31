// Beceriler: "skills" alanının denetimi, açılıp kapanma zamanları, katalog ile belgelerin aynı hizada oluşu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKILLS, SKILL_IDS, AUTO_SKILLS } from '../src/kit/skills/catalog.js';
import { validate } from '../src/kit/validate.js';

const schema = (n) => JSON.parse(readFileSync(new URL(`../docs/${n}.schema.json`, import.meta.url)));

test('katalog: 33 beceri, tek tek adlı, ana niteliği tanımlı', () => {
  assert.equal(SKILL_IDS.length, 33); assert.equal(new Set(SKILL_IDS).size, 33);
  for (const s of SKILLS) assert.ok(s.options[s.main], `${s.id}: ${s.main}`);
  for (const id of AUTO_SKILLS) assert.ok(SKILL_IDS.includes(id));
});
test('şema: örnekler geçer, yanlış ad ve yanlış değer yakalanır', () => {
  const S = schema('screenplay'), film = (skills) => validate({ cast: { a: { kind: 'robot' } }, script: [{ a: 'wave' }], skills }, S, { names: ['a'] });
  for (const ok of ['auto', 'all', true, ['bloom', 'rain'], { bloom: 0.2, rain: { density: 2, from: 'x', ramp: 1 }, materials: { on: { a: 'gold' } }, lighting: 'neon' }]) assert.deepEqual(film(ok), [], JSON.stringify(ok));
  for (const bad of ['sparkle', ['blom'], { blom: 1 }, { rain: { densty: 1 } }, { lighting: 'disco' }]) assert.ok(film(bad).length, JSON.stringify(bad));
  assert.deepEqual(validate({ template: 'reel', skills: 'auto' }, schema('promo')).filter((e) => e.path?.[0] === 'skills'), []);
});
test('belge: docs/skills.md her beceriyi anlatır', () => { const d = readFileSync(new URL('../docs/skills.md', import.meta.url), 'utf8'); for (const id of SKILL_IDS) assert.ok(d.includes(`\`${id}\``), id); });
test('vithree/kit: iki modül aynı adı dışa vermez (export * çakışan adı sessizce düşürür)', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), seen = {}, twice = [];
  const names = (src) => [...src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const walk = (dir, file) => { const src = read(dir + file); for (const n of names(src)) (seen[n] ??= []).push(file); for (const [, f] of src.matchAll(/^export \* from '\.\/([^']+)'/gm)) { const at = f.lastIndexOf('/') + 1; walk(dir + f.slice(0, at), f.slice(at)); } };
  walk('../src/kit/', 'index.js'); for (const [n, f] of Object.entries(seen)) if (f.length > 1) twice.push(`${n}: ${f.join(', ')}`);
  assert.ok(Object.keys(seen).length > 100); assert.deepEqual(twice, []);
});
