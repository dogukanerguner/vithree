// Node API (cli/api.js): seçeneklerin komut satırına çevrilmesi ve hata yolu. Render'ın kendisi tests/run.js'te ("Node API") sınanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { info, toArgs } from '../cli/api.js';

test('api: seçenekler komut satırına çevrilir; kendi alanları ve boş değerler geçmez', () => {
  assert.deepEqual(toArgs({ scale: 0.5, captions: true, out: 'out/a b.mp4', noCache: true, motionBlur: 8, frame: [20, 60], changed: false, as: undefined, vars: { a: 1 }, project: '/x', onProgress() {}, onLog() {}, signal: null, env: {} }),
    ['--scale', '0.5', '--captions', '--out', 'out/a b.mp4', '--no-cache', '--motion-blur', '8', '--frame', '20,60']);
  assert.deepEqual(toArgs(), []);
});

test('api: komutun hatası Error olarak gelir (ileti, çıkış kodu, çıktı)', async () => {
  await assert.rejects(() => info('no-such-film-anywhere'), (e) => { assert.equal(e.code, 1); assert.match(e.message, /^No film or composition is called "no-such-film-anywhere"/); assert.match(e.output, /✖/); return true; });
});
