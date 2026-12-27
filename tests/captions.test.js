// Altyazı dosyaları (cli/captions.js): sayfalama, zamanlar, SubRip ve WebVTT yazımı. Tarayıcı gerekmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { captionKinds, cues, toSRT, toVTT } from '../cli/captions.js';

const LINES = [
  { t0: 1, t1: 2.45, end: 2, text: 'Ready?', speaker: 'MANGO' },
  { t0: 2.2, t1: 4, end: 3.5, text: 'Got   it!', speaker: 'PLUM' },
  { t0: 5, t1: 15.45, end: 15, text: 'Once upon a time a small grey dog lived at the far end of a meadow, and every single morning he barked at the sun, the clouds, the postman and a very patient cat.', speaker: null, italic: true },
];

test('altyazı: tür seçimi', () => {
  assert.deepEqual(captionKinds(true), ['srt']);
  assert.deepEqual(captionKinds('VTT'), ['vtt']);
  assert.deepEqual(captionKinds('both'), ['srt', 'vtt']);
  assert.deepEqual(captionKinds('srt,vtt,srt'), ['srt', 'vtt']);
  assert.throws(() => captionKinds('ass'), /unknown kind "ass"/);
});

test('altyazı: kısa satır tek, uzun satır sayfalara bölünür; hiçbiri üst üste binmez', () => {
  const C = cues(LINES);
  assert.equal(C[0].rows.join(' '), 'Ready?');
  assert.equal(C[0].t1, 2.2, 'sonraki başlarken önceki biter');
  assert.equal(C[1].rows.join(' '), 'Got it!', 'boşluklar sadeleşir');
  const pages = C.slice(2);
  assert.ok(pages.length >= 2, 'uzun anlatım birden çok sayfa');
  assert.equal(pages.map((p) => p.rows.join(' ')).join(' '), LINES[2].text, 'hiçbir sözcük kaybolmaz, sırası değişmez');
  for (const p of pages) { assert.ok(p.rows.length <= 2); for (const r of p.rows) assert.ok(r.length <= 42, r); }
  assert.equal(pages[0].t0, 5); assert.equal(pages.at(-1).t1, 15.45);
  for (let i = 1; i < C.length; i++) assert.ok(C[i].t0 >= C[i - 1].t1 - 1e-9, 'art arda');
  for (const p of pages.slice(0, -1)) assert.ok(p.t1 - p.t0 > 1, 'her sayfa okunacak kadar kalır');
});

test('altyazı: iki sıra dengelenir, sözcük bölünmez', () => {
  const [c] = cues([{ t0: 0, t1: 3, end: 3, text: 'I think we should have brought a much bigger umbrella' }]);
  assert.equal(c.rows.length, 2);
  assert.ok(Math.abs(c.rows[0].length - c.rows[1].length) <= 8, c.rows.join(' | '));
  const [long] = cues([{ t0: 0, t1: 2, end: 2, text: 'Supercalifragilisticexpialidociousandthensomemoreletters ok' }]);
  assert.equal(long.rows[0], 'Supercalifragilisticexpialidociousandthensomemoreletters');
});

test('altyazı: kesitte zamanlar kesitin başından sayılır, dışarıda kalan atılır', () => {
  const C = cues(LINES, { from: 2, to: 4.5 });
  assert.deepEqual(C.map((c) => [c.rows.join(' '), +c.t0.toFixed(3), +c.t1.toFixed(3)]), [['Ready?', 0, 0.2], ['Got it!', 0.2, 2]]);
  assert.deepEqual(cues([]), []);
  assert.deepEqual(cues(null), []);
});

test('altyazı: SubRip ve WebVTT yazımı', () => {
  const C = cues(LINES.slice(0, 2).concat({ t0: 3661.5, t1: 3663, end: 3663, text: 'Tom & <Jerry>', speaker: 'A<B', italic: true }));
  const srt = toSRT(C), vtt = toVTT(C);
  assert.ok(srt.startsWith('1\n00:00:01,000 --> 00:00:02,200\nReady?\n\n2\n00:00:02,200 --> 00:00:04,000\nGot it!\n'));
  assert.ok(srt.includes('3\n01:01:01,500 --> 01:01:03,000\n<i>Tom & <Jerry></i>\n'));
  assert.ok(vtt.startsWith('WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.200\n<v MANGO>Ready?\n'));
  assert.ok(vtt.includes('<v A&lt;B><i>Tom &amp; &lt;Jerry&gt;</i>'), 'WebVTT özel harfleri kaçar');
  assert.ok(!/-->.*\n\n/.test(srt), 'boş altyazı yok');
});
