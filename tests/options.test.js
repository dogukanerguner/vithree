// Komut satırı seçeneklerinin denetimi (cli/options.js) ve --frames aralıkları (cli/splice.js → frameRanges).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBatch, treeStamp } from '../cli/batch.js';
import { checkFrames, checkOptions } from '../cli/options.js';
import { frameRanges } from '../cli/splice.js';
import { tabsFor } from '../cli/tabs.js';

test('seçenekler: yanlış yazılan seçenek doğrusuyla birlikte söylenir; doğru olanlar geçer', () => {
  assert.throws(() => checkOptions('render', { sclae: '3' }), /render: there is no option --sclae \(did you mean --scale\?\)/);
  assert.throws(() => checkOptions('still', { zzzzzz: true }), /still: there is no option --zzzzzz; vithree still --help lists them/);
  assert.doesNotThrow(() => checkOptions('render', { scale: '0.5', crf: '23', preset: 'medium', 'motion-blur': true, 'no-cache': true, out: 'out/a.mp4', set: 'name=Ada', loudness: 'off', stall: '0', concurrency: '2', frames: '0-9', debug: true }));
  assert.doesNotThrow(() => checkOptions('sheet', { every: '0.5', cols: '4', width: '320' }));
  assert.doesNotThrow(() => checkOptions('capture', { whatever: true }), 'başka komutların seçenekleri denetlenmez');
});

test('seçenekler: anlamsız değer ne yazılacağını söyleyen iletiyle durur', () => {
  for (const [opt, re] of [
    [{ scale: 'abc' }, /--scale abc must be a number above 0/], [{ scale: '0' }, /--scale 0 must/], [{ scale: true }, /--scale must/], [{ scale: '9' }, /up to 4/],
    [{ crf: '999' }, /--crf 999 must/], [{ preset: 'zippy' }, /--preset zippy must be an x264 preset: ultrafast/], [{ concurrency: '0' }, /--concurrency 0 must/],
    [{ stall: 'abc' }, /--stall abc must/], [{ loudness: 'loud' }, /--loudness loud must/], [{ every: '0' }, /--every 0 must/], [{ frame: '-5' }, /--frame -5 must be a frame number/],
    [{ frame: 'abc' }, /--frame abc must/], [{ fps: '60' }, /--fps sets the frame rate of a gif/],
  ]) assert.throws(() => checkOptions('render', opt), re);
  assert.doesNotThrow(() => checkOptions('render', { fps: '12', as: 'gif' }));
  assert.doesNotThrow(() => checkOptions('render', { fps: '12', out: 'out/a.GIF' }));
  assert.doesNotThrow(() => checkOptions('still', { frame: '30, 90,180' }));
  assert.doesNotThrow(() => checkOptions('render', { loudness: '-16' }));
});

test('seçenekler: still film dışındaki kareyi çizmez', () => {
  assert.throws(() => checkFrames([10, 900, 731], 731), /--frame 900,731 is outside the film: it has 731 frames, 0 to 730/);
  assert.doesNotThrow(() => checkFrames([0, 730], 731));
});

test('--frames: aralık, tek kare, liste; ters ve film dışı aralık hatadır, sondan taşan aralık filmin sonunda biter', () => {
  assert.deepEqual(frameRanges('90-240'), [[90, 240]]);
  assert.deepEqual(frameRanges('90'), [[90, 90]]);
  assert.deepEqual(frameRanges(' 5 - 9 ', 100), [[5, 9]]);
  assert.deepEqual(frameRanges('700-900', 731), [[700, 730]]);
  assert.deepEqual(frameRanges('1-2,8-9', null, { many: true }), [[1, 2], [8, 9]]);
  assert.throws(() => frameRanges('50-10'), /--frames 50-10: the first frame comes after the last; did you mean 10-50\?/);
  assert.throws(() => frameRanges('900-950', 731), /the film has 731 frames, 0 to 730/);
  assert.throws(() => frameRanges('700-900', 731, { clamp: false }), /the film has 731 frames/);
  assert.throws(() => frameRanges('abc'), /write frame numbers/);
  assert.throws(() => frameRanges(true), /^Error: --frames: write the frames to draw/);
  assert.throws(() => frameRanges('1-2,8-9'), /one range at a time/);
});

test('seçenekler: değer almayan seçenek filmin adını yutmaz', () => {
  assert.throws(() => checkOptions('render', { resume: 'hello' }), /render: --resume hello takes no value; write it after the film/);
  assert.throws(() => checkOptions('render', { changed: 'hello' }), /--changed hello takes no value/);
  assert.doesNotThrow(() => checkOptions('render', { resume: true, changed: true }));
});

test('toplu üretim kaydı: aynı girdi ve duran dosya atlanır', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vithree-batch-'));
  try {
    const b = openBatch(dir), d1 = b.digest(['1.0', 'hello', '{}', { name: 'Ada' }, ['--scale', '0.5']]), d2 = b.digest(['1.0', 'hello', '{}', { name: 'Ada' }, ['--scale', '1']]);
    assert.notEqual(d1, d2);
    assert.equal(b.done('hello-ada', d1), null); // kayıt yok
    mkdirSync(join(dir, 'out')); writeFileSync(join(dir, 'out', 'hello-ada.mp4'), 'x'); writeFileSync(join(dir, 'out', 'empty.mp4'), '');
    b.record('hello-ada', d1, join(dir, 'out', 'hello-ada.mp4')); b.record('empty', d1, join(dir, 'out', 'empty.mp4'));
    const c = openBatch(dir); // yeni süreç: kayıt diskten okunur
    assert.equal(c.done('hello-ada', d1), 'out/hello-ada.mp4');
    assert.equal(c.done('hello-ada', d2), null); // seçenek değişti
    assert.equal(c.done('empty', d1), null); // yarım kalmış, boş dosya
    rmSync(join(dir, 'out', 'hello-ada.mp4'));
    assert.equal(c.done('hello-ada', d1), null); // dosya silinmiş
    // Klasör özeti: dosya değişince değişir; sayılmayan dosya (öteki filmler) değiştirmez; olmayan klasör boştur.
    mkdirSync(join(dir, 'films', 'assets'), { recursive: true }); writeFileSync(join(dir, 'films', 'assets', 'a.png'), 'one'); writeFileSync(join(dir, 'films', 'x.json'), '{}');
    const top = (r) => !r.includes('/') && r.endsWith('.json'), s1 = treeStamp(join(dir, 'films'), top);
    writeFileSync(join(dir, 'films', 'x.json'), '{ "more": 1 }');
    assert.equal(treeStamp(join(dir, 'films'), top), s1);
    writeFileSync(join(dir, 'films', 'assets', 'a.png'), 'other picture');
    assert.notEqual(treeStamp(join(dir, 'films'), top), s1);
    assert.equal(treeStamp(join(dir, 'nowhere')), '');
    writeFileSync(join(dir, 'out', '.vithree-batch.json'), '{ broken');
    assert.equal(openBatch(dir).done('hello-ada', d1), null); // bozuk kayıt hata değildir
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('renk ayarı: ad, false ve sayılar okunur; yanlış değer yerini ve geçerli sözcükleri söyler', async () => {
  const { gradeOptions, GRADES } = await import('../src/core/stage.js');
  assert.deepEqual(gradeOptions(undefined, 'rich'), GRADES.rich);
  assert.equal(gradeOptions(undefined), null);
  assert.equal(gradeOptions(false, 'rich'), null);
  assert.equal(gradeOptions('natural', 'rich'), null);
  assert.deepEqual(gradeOptions({ saturation: 1.1 }), { saturation: 1.1, contrast: 1 });
  assert.throws(() => gradeOptions('vivd', 'rich', 'Screenplay: grade'), /Screenplay: grade: unknown grade "vivd" \(allowed: natural, soft, rich, vivid/);
  assert.throws(() => gradeOptions({ contrast: 9 }, 'rich', 'Screenplay: grade'), /grade\.contrast must be a number from 0\.2 to 2\.5/);
  assert.throws(() => gradeOptions({ gamma: 1 }), /unknown field "gamma"/);
});

test('sekme sayısı: GPU ya da kodlayıcı boğuyorsa tek sekme, JavaScript ağırsa artar, kısa işte artmaz', () => {
  assert.equal(tabsFor({ cpu: 2, gpu: 4 }, 3000, 2000), 1);                    // çizgi film: kodlayıcı boğar
  assert.equal(tabsFor({ cpu: 9, gpu: 23 }, 3000, 4000), 1);                   // gerçekçi oda: GPU boğar
  assert.equal(tabsFor({ cpu: 9, gpu: 110 }, 3000, 4000, 3840 * 2160), 1);     // aynısı 4K'da
  assert.equal(tabsFor({ cpu: 40, gpu: 400 }, 3000, 9000), 1);                 // yazılım GL
  assert.equal(tabsFor({ cpu: 14, gpu: 5 }, 3000, 2000), 2);                   // JavaScript'i ağır film
  assert.equal(tabsFor({ cpu: 90, gpu: 5 }, 3000, 2000), 4);                   // en çok dört
  assert.equal(tabsFor({ cpu: 90, gpu: 5 }, 10, 2000), 1);                     // ikinci sekme ısınmadan iş biter
});
