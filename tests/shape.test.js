// Biçim betikleri (cli/shape.js): Sculta'nın bulunması, kurulan GLB, hata iletileri.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findShapeEngine, shapeBuilder } from '../cli/shape.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('biçim: aynı betik aynı baytları verir; GLB parçaları ve malzemeleri taşır', async () => {
  const build = shapeBuilder([root]), code = 'body = cyl(0.03, 0.1) | mat("steel", metallic=1, roughness=0.3)\nlid = box(0.02, 0.02, 0.01, z0=0.05)';
  const a = await build(code), b = await shapeBuilder([root])(code);
  assert.equal(a.subarray(0, 4).toString('latin1'), 'glTF');
  assert.ok(a.equals(b), 'iki ayrı kurulum aynı dosyayı yazar');
  assert.equal(await build(code), a, 'aynı betik bir sunucuda bir kez kurulur');
  const json = JSON.parse(a.subarray(20, 20 + a.readUInt32LE(12)).toString('utf8'));
  assert.deepEqual(json.nodes.map((n) => n.name), ['body', 'lid']);
  assert.equal(json.materials[0].name, 'steel');
  assert.equal(json.materials[0].pbrMetallicRoughness.metallicFactor, 1);
});

test('biçim: kurulamayan betik satırıyla ve düzeltilmiş hâliyle söylenir', async () => {
  await assert.rejects(shapeBuilder([root])('a = box(1,1,1) | bevell(top_rim, 0.1)'), (e) => e.status === 422 && /^the shape did not build: line 1: .*did you mean 'bevel'.*fix: a = box/.test(e.message));
});

test('biçim: Sculta kurulu değilse ne kurulacağı söylenir', async () => {
  const empty = mkdtempSync(join(tmpdir(), 'vithree-shape-'));
  try {
    assert.equal(findShapeEngine([empty]), null);
    assert.match(findShapeEngine([empty, root]), /sculta-3d/);
    await assert.rejects(shapeBuilder([empty])('a = box(1,1,1)'), (e) => e.status === 501 && /is not installed here: run "npm install sculta-3d"/.test(e.message));
  } finally { rmSync(empty, { recursive: true, force: true }); }
});
