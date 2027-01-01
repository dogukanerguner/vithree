// `vithree lint`, otomatik pozlama, yazı süsleri ve parça yenileme: tarayıcısız bölümler. Ölçümler bilerek bozulmuş yapay
// görüntülerle, kurallar bilerek kusurlu çizelgelerle sınanır. Tarayıcıda çalışan bölüm: tests/run.js, "denetim".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exposureStats, lostDetail, signature, signatureDiff, markContrast, textContrast } from '../src/kit/lint.js';
import { broken, impure, refused, GL_REFUSED, judge, plan, pureFrames, report, stillWarning } from '../cli/lint.js';
import { exposureOptions, gainPlan } from '../src/core/exposure.js';
import { subtitleOptions, textLook, wrapWords } from '../src/core/textlook.js';
import { checkSpliceable, probeVideo, readSidecar, spliceVideo, sameSound, toKeyframes, toRanges, writeSidecar } from '../cli/splice.js';

const W = 160, H = 90;
/** f(x, y) → gri ya da [r, g, b]. */
const image = (f) => { const px = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = [f(x, y)].flat(), k = (y * W + x) * 4; px[k] = v[0]; px[k + 1] = v[1] ?? v[0]; px[k + 2] = v[2] ?? v[0]; px[k + 3] = 255; } return px; };
const ramp = (x) => Math.round((x / (W - 1)) * 200) + 20;

test('reklam: sahnedeki yazı, ekran görüntüsünün biçimi, kesik etiket, kaybolan logo', () => {
  const run = (what, edit, part) => { const T = { id: 't', kind: 'promo', fps: 30, frames: 180, width: 1080, height: 1080, segments: [{ name: 'scene 1', t0: 0, t1: 6, what, ...(part && { part }) }], shots: [], lines: [], cards: [], moves: [], props: [], audio: { peak: 1 } };
    return judge(plan(T).map((frame) => ({ frame, exposure: { lost: 0, mean: 0.4, black: 0, contrast: 0.8, high: 0.9 }, sig: [frame * 5], texts: [], parts: [], products: [], faces: [], actors: {}, ...edit })), T).map((i) => i.code); };
  const text = [{ kind: 'text', text: 'Wide awake', over: 0.8, ratio: 9, tint: 1, weak: 0, box: [0.2, 0.7, 0.8, 0.8] }], bottle = (o) => ({ products: [{ name: 'bottle', inFrame: 1, area: 0.3, ...o }] });
  for (const what of ['detail', 'splash', 'hero']) assert.deepEqual(run(what, { texts: text }), ['text-over-product'], what);
  assert.deepEqual(run('hero', bottle({ shot: { device: 'phone', file: 'a.png', size: [1080, 1080], keep: 0.47, want: [1170, 2469] } })), ['screenshot-shape']);
  assert.deepEqual(run('hero', bottle({ label: { angle: 100, out: false } })), ['label-cut']);
  assert.deepEqual([run('hero', bottle({ label: { angle: 50, out: false } })), run('detail', bottle({ label: { angle: 100, out: true } }), 'cap')], [[], []]);
  assert.deepEqual(run('detail', bottle({ label: { angle: 50, out: true } }), 'label'), ['label-cut']);
  assert.deepEqual(run('detail', bottle({ label: { angle: 20, out: true, split: true } }), 'cap'), ['label-cut']);
  assert.deepEqual([run('detail', bottle({ places: { cap: 0.5 } }), 'cap'), run('detail', bottle({ places: { cap: 0.9 } }), 'cap')], [['part-cut'], []]);
  const mark = (inside) => ({ marks: [{ what: 'cursor target', device: 'browser', inside }] });
  assert.deepEqual([run('demo', mark(0)), run('demo', mark(1))], [['target-out-of-frame'], []]);
  const teal = [15, 107, 107], logo = image((x, y) => (Math.hypot(x - 80, y - 45) < 20 ? [18, 112, 111] : teal)), gold = image((x, y) => (Math.hypot(x - 80, y - 45) < 20 ? (y > 45 ? [255, 213, 138] : teal) : teal)), mask = image((x, y) => (Math.hypot(x - 80, y - 45) < 20 ? 255 : 0));
  assert.deepEqual(run('cta', { parts: [{ kind: 'logo', box: [0.4, 0.4, 0.6, 0.6], mark: markContrast(logo, mask, W, H) }] }), ['logo-contrast']);
  assert.deepEqual(run('cta', { parts: [{ kind: 'logo', box: [0.4, 0.4, 0.6, 0.6], mark: markContrast(gold, mask, W, H) }] }), []);
});

test('pozlama ölçümü: normal, yanmış, karanlık ve düz kare', () => {
  const ok = exposureStats(image(ramp)), white = exposureStats(image(() => 255)), dark = exposureStats(image((x) => (x < 5 ? 40 : 2))), flat = exposureStats(image(() => 128));
  assert.ok(ok.white === 0 && ok.black === 0 && ok.contrast > 0.6 && Math.abs(ok.mean - 0.47) < 0.02);
  assert.equal(white.white, 1);
  assert.ok(dark.black > 0.95 && dark.mean < 0.02);
  assert.equal(flat.contrast, 0);
  assert.equal(stillWarning({ ...ok, lost: 0 }), null);
  assert.match(stillWarning({ ...white, lost: 0.4 }), /40% of the frame is blown out/);
  assert.match(stillWarning({ ...dark, lost: 0 }), /almost black/);
  assert.match(stillWarning({ ...flat, lost: 0 }), /no contrast/);
});

test('yanma: ayrıntısı kaybolan yer sayılır, düz beyaz kâğıt sayılmaz', () => {
  const white = image(() => 255);
  assert.equal(lostDetail(white, image(() => 120), W, H), 0);                              // kâğıt: kısılınca düz gri
  assert.ok(lostDetail(white, image((x, y) => 80 + ((x * 7 + y * 13) % 60)), W, H) > 0.9); // altından doku çıkıyor
  assert.ok(lostDetail(white, white, W, H) > 0.9);                                         // kısılınca bile beyaz
});

test('yazı karşıtlığı: okunan, solan ve konturla kurtarılan yazı', () => {
  const glyph = (x, y) => y > 40 && y < 52 && x > 30 && x < 130 && x % 10 < 4, near = (x, y) => [-2, -1, 0, 1, 2].some((i) => [-2, -1, 0, 1, 2].some((j) => glyph(x + i, y + j)));
  const mask = image((x, y) => (glyph(x, y) ? 255 : 0)), ratio = (ink, paper, line = paper) => textContrast(image((x, y) => (glyph(x, y) ? ink : near(x, y) ? line : paper)), mask, W, H).ratio;
  assert.ok(ratio(255, 20) > 10);
  assert.ok(ratio(255, 235) < 1.25);
  assert.ok(ratio(255, 235, 10) > 10);
  assert.equal(textContrast(mask, image(() => 0), W, H), null);
});

test('özet: aynı kare sıfır, kayan kare sıfırdan büyük fark verir', () => {
  const a = signature(image(ramp), W, H), b = signature(image((x) => ramp((x + 20) % W)), W, H);
  assert.equal(signatureDiff(a, a).mean, 0);
  assert.ok(signatureDiff(a, b).mean > 5);
});

// ── Kurallar: 6 saniyelik iki adımlı bir film; her sınama bir kusur eker ──
const actor = (o) => ({ inFrame: 1, headIn: 1, headSeen: 1, headSize: 0.4, turned: 0, by: null, ...o });
const timeline = (o) => ({ id: 't', fps: 30, frames: 180, width: 1920, height: 1080, kind: 'screenplay', segments: [{ name: 'step 1', t0: 0, t1: 3 }, { name: 'step 2', t0: 3, t1: 6 }], shots: [{ t0: 0, t1: 3, type: 'wide', on: ['a', 'b'] }, { t0: 3, t1: 6, type: 'close', on: ['a'], named: true }], lines: [], cards: [], moves: [], props: [], audio: { peak: 0.8, rms: 0.1 }, ...o });
const samples = (T, edit = () => ({})) => plan(T).map((f, i) => { const t = f / 30, close = t >= 3; return { frame: f, exposure: { mean: f ? 0.5 : 0, white: 0, black: f ? 0 : 1, contrast: 0.7, high: 0.9, lost: 0 }, sig: [i * 9, 0, 0], texts: [], faces: [], actors: close ? { a: actor() } : { a: actor({ headSize: 0.1 }), b: actor({ headSize: 0.1 }) }, transition: false, inside: null, ...edit(t, close) }; });
const codes = (edit, t = {}, subs = []) => { const T = timeline(t); return judge(samples(T, edit), T, subs).map((i) => `${i.level} ${i.code} ${i.where}`); };
const light = (o) => ({ exposure: { mean: 0.5, white: 0, black: 0, contrast: 0.7, high: 0.9, lost: 0, ...o } });

test('kurallar: kusursuz film susar', () => assert.deepEqual(codes(), []));
test('kurallar: pozlama', () => {
  assert.deepEqual(codes((t) => (t >= 3 ? light({ lost: 0.4, white: 0.5 }) : {})), ['error blown-out step 2']);
  assert.deepEqual(codes((t) => (t >= 3 ? light({ mean: 0.01, black: 0.97, high: 0.02 }) : {})), ['warning too-dark step 2']);
  assert.deepEqual(codes((t) => (t >= 3 ? light({ contrast: 0.03 }) : {})), ['warning low-contrast step 2']);
  assert.deepEqual(codes((t) => (Math.abs(t - 4) < 0.1 ? light({ lost: 0.9 }) : {})), []); // tek örneklik parlama kusur değil
});
test('kurallar: kadraj', () => {
  const close = (o, extra = {}) => codes((t, c) => (c ? { actors: { a: actor(o) }, ...extra } : {}));
  assert.deepEqual(close({ headSeen: 0.05, by: 'b' }), ['error occluded step 2']);
  assert.deepEqual(close({ inFrame: 0.02, headIn: 0 }), ['error out-of-frame step 2']);
  assert.deepEqual(close({ headIn: 0.5 }), ['warning cropped step 2']);
  assert.deepEqual(close({ turned: 150 }), ['warning facing-away step 2']);
  assert.deepEqual(close({ headSize: 0.08 }), ['warning too-small step 2']);
  assert.deepEqual(close({}, { inside: 'b' }), ['error camera-inside step 2']);
});
test('kurallar: grup çekiminde oyuncu ve işi görünür', () => {
  const wide = (o, t = {}) => codes((_, c) => (c ? {} : { actors: { a: actor({ headSize: 0.1, seen: 1, ...o }), b: actor({ headSize: 0.1, seen: 1 }) } }), t), acts = [{ who: 'a', type: 'eat', t0: 0.5, t1: 3 }];
  assert.deepEqual(wide({ turned: 170 }, { acts }), ['warning facing-away step 1']); // sırtı dönük yiyor
  assert.deepEqual(wide({ turned: 170 }), []); // iş yapmıyorsa sırtı dönük durabilir
  assert.deepEqual(wide({ turned: 95 }, { acts }), []); // profil görünür
  assert.deepEqual(wide({ seen: 0.2, front: 'b' }, { acts }), ['warning occluded step 1']); // başı görünse de gövdesi örtülü
  assert.deepEqual(wide({ seen: 0.2 }), []);
  const shots = (o) => codes(() => ({}), { shots: [{ t0: 0, t1: 3, type: 'wide', on: ['a', 'b'], ...o }, { t0: 3, t1: 6, type: 'close', on: ['a'], named: true }] });
  assert.deepEqual(shots({ left: ['c'] }), ['warning out-of-frame step 1']);
  assert.deepEqual(shots({ front: 0.3 }), ['warning foreground step 1']);
  assert.deepEqual(shots({ front: 0.1 }), []);
});
test('kurallar: reklamın yerleşimi', () => {
  const ad = { kind: 'promo', shots: [], width: 1080, height: 1920, segments: [{ name: 'scene 1', t0: 0, t1: 3, what: 'feature' }, { name: 'scene 2', t0: 3, t1: 6, what: 'cta' }] };
  const line = (text, base, o) => ({ kind: 'text', text, ratio: 9, weak: 0, size: 0.03, base, box: [0.2, base, 0.8, base + 0.025], ...o });
  const run = (texts, o = {}) => codes((t) => (t < 3 ? { actors: {}, texts, parts: [], products: [], ...o } : { actors: {} }), ad), bar = { kind: 'progress bar', text: null, box: [0.24, 0.396, 0.76, 0.404] };
  assert.deepEqual(run([line('Miss a day.', 0.5), line('Keep your count.', 0.46)], { parts: [bar] }), []);
  assert.deepEqual(run([line('Keep your count.', 0.39)], { parts: [bar] }), ['error text-overlap scene 1']);
  assert.deepEqual(run([line('Keep your count.', 0.5), line('One mark a day', 0.51, { size: 0.05 })]), ['error text-overlap scene 1']);
  assert.deepEqual(run([line('Did it? Tap', 0.5), line('it.', 0.46, { box: [0.45, 0.46, 0.55, 0.485] })]), ['warning text-orphan scene 1']);
  assert.deepEqual(run([line('tally.example', 0.05)]), ['warning text-under-ui scene 1']);
  assert.deepEqual(run([line('tiny print here', 0.5, { size: 0.008 })]), ['warning text-too-small scene 1']);
  assert.deepEqual(run([line('On the can', 0.5, { over: 0.8 })]), ['warning text-over-product scene 1']);
  assert.deepEqual(run([], { products: [{ name: 'phone', inFrame: 1, area: 0.1, turned: 160 }] }), ['warning device-back scene 1']);
  assert.deepEqual(run([], { products: [{ name: 'can', inFrame: 0.2, area: 0.03 }] }), ['warning product-out-of-frame scene 1']);
  assert.deepEqual(run([], { products: [{ name: 'can', inFrame: 0.3, area: 0.6 }] }), []); // yakın çekim
  assert.deepEqual(codes((t) => (t < 3 ? { texts: [{ kind: 'tag', text: 'OTTO', ratio: 1.3, weak: 1, box: [0.3, 0.1, 0.4, 0.14] }] } : {})), ['warning name-tag-contrast step 1']);
});
test('kurallar: yazılar', () => {
  const text = (o, faces = []) => codes((t) => (t < 3 ? { texts: [{ kind: 'text', text: 'TITLE', ratio: 9, weak: 0, box: [0.3, 0.7, 0.7, 0.85], ...o }], faces } : {}));
  assert.deepEqual(text({}), []);
  assert.deepEqual(text({ ratio: 1.1 }), ['error text-contrast step 1']);
  assert.deepEqual(text({ ratio: 1.8 }), []);                                    // büyük yazı
  assert.deepEqual(text({ ratio: 1.8, box: [0.3, 0.7, 0.7, 0.73] }), ['warning text-contrast step 1']); // küçük yazı
  assert.deepEqual(text({ box: [0, 0.7, 1, 0.85] }), ['error text-safe-area step 1']);
  assert.deepEqual(text({}, [{ name: 'a', box: [0.4, 0.65, 0.6, 0.9] }]), ['warning text-over-face step 1']);
  assert.deepEqual(text({ kind: 'subtitle', box: [0.2, 0.5, 0.8, 0.54] }, [{ name: 'a', box: [0.35, 0.3, 0.65, 0.72] }]), ['warning text-over-face step 1']); // ince şerit
  assert.deepEqual(text({ ratio: 1.45, tint: 0.6 }), []);                         // turuncu üstünde beyaz
});
test('kurallar: replikler, altyazı, ses ve ölü an', () => {
  const line = (o) => ({ who: 'a', text: 'Hello.', start: 0.5, end: 1.5, stepEnd: 3, last: false, recorded: false, ...o }), sub = (o) => ({ text: 'Hello.', from: 15, to: 45, fits: true, width: 1, max: 2, late: 0, hidden: false, styled: false, ...o });
  assert.deepEqual(codes(undefined, { lines: [line({ end: 4 }), line({ who: 'b', start: 3.1, end: 4.5, stepEnd: 6 })] }), ['error line-too-long step 1']);
  assert.deepEqual(codes(undefined, { lines: [line({ start: 4, end: 5.95, stepEnd: 6, last: true })] }), ['error line-cut step 2']);
  assert.deepEqual(codes(undefined, { lines: [line({ recorded: true }), line({ start: 3.2, end: 4, stepEnd: 6 })] }), ['warning missing-recording step 2']);
  assert.deepEqual(codes(undefined, { lines: [line({ recorded: true })], stale: [{ id: 'a-1', text: 'Hello.', recorded: 'Hi.' }] }), ['warning stale-recording step 1']);
  assert.deepEqual(codes(undefined, {}, [sub({ fits: false, width: 3000, max: 1600 })]), ['error subtitle-too-long step 1']);
  assert.deepEqual(codes(undefined, {}, [sub({ hidden: true })]), ['error subtitle-hidden step 1']);
  assert.deepEqual(codes(undefined, {}, [sub({ text: 'x'.repeat(60) })]), ['warning subtitle-too-fast step 1']);
  assert.deepEqual(codes(undefined, { audio: { peak: 0, rms: 0 } }), ['error silent null']);
  assert.deepEqual(codes(undefined, { audio: null }), ['note no-audio null']);
  assert.deepEqual(codes(() => ({ sig: [1, 1, 1] })), ['warning dead-air step 1']);
});
test('döküm: adım, zaman, kare, kod ve çözüm', () => {
  const T = timeline(), issues = judge(samples(T, (t) => (t >= 3 ? light({ lost: 0.4 }) : {})), T), text = report({ id: 't', issues, errors: 1, warnings: 0, sampled: 9, seconds: 6 });
  assert.match(text, /^t: 1 error, 0 warnings/); assert.match(text, /✖ step 2 · \d\.\d s · frame \d+ {2}\[blown-out\]/); assert.match(text, /→ add "exposure": "auto"/);
});

// ── Otomatik pozlama: 1. saniyede kesme olan bir film; parlaklık = taban × kazanç ──
const gainAt = (frame, luma, o, memo = new Map()) => { const g = gainPlan(frame, { fps: 30, durationInFrames: 300 }, exposureOptions(o), memo); let s = g.next(); while (!s.done) s = g.next(Math.min(1, luma(s.value[0]) * s.value[1])); return s.value; };
test('pozlama: hedefe gider, sınırda durur, kesmeyi bulur ve sıradan bağımsızdır', () => {
  assert.equal(exposureOptions(undefined), null); assert.equal(exposureOptions(1), null); assert.deepEqual(exposureOptions(0.5), { fixed: 0.5 });
  assert.throws(() => exposureOptions({ taget: 1 }), /unknown option "taget"/); assert.throws(() => exposureOptions('bright'), /must be "auto"/);
  assert.ok(Math.abs(gainAt(15, () => 0.84, 'auto') - 0.5) < 0.06);
  assert.equal(gainAt(15, () => 0.05, 'auto'), 2);
  assert.equal(gainAt(15, () => 0.05, { max: 1 }), 1);
  assert.equal(gainAt(15, () => 0, 'auto'), 1); // siyah kare ölçülmez
  const cut = (f) => (f < 47 ? 0.84 : 0.21), memo = new Map(), order = [200, 47, 10, 46, 59, 31].map((f) => [f, gainAt(f, cut, 'auto', memo)]);
  for (const [f, g] of order) assert.equal(g, gainAt(f, cut, 'auto'), `kare ${f} sıraya bağlı`);
  const G = Object.fromEntries(order); assert.ok(G[46] < 0.55 && G[47] > 1.8, `kesme: ${G[46]} → ${G[47]}`);
});

test('yazı seçenekleri: varsayılan, renk, nesne ve anlaşılır hatalar', () => {
  assert.equal(textLook('stroke', undefined), null); assert.equal(textLook('stroke', '#123').color, '#123'); assert.equal(textLook('shadow', { blur: 1 }).y, 0.05);
  assert.throws(() => textLook('stroke', { size: 1 }), /unknown stroke option "size"/); assert.throws(() => textLook('backdrop', { shape: 'star' }), /known: pill, band/);
  assert.equal(subtitleOptions(true), null); assert.equal(subtitleOptions(false), null);
  assert.throws(() => subtitleOptions({ colour: 'red' }), /unknown option "colour"/); assert.throws(() => subtitleOptions({ position: 'left' }), /position must be/); assert.throws(() => subtitleOptions({ maxLines: 9 }), /maxLines/);
  assert.deepEqual(wrapWords('one two three four', 9, (s) => s.length), ['one two', 'three', 'four']);
  assert.deepEqual(wrapWords('one two', 7, (s) => s.length, 5), ['one', 'two']);
});

test('ekleme: aralıklar anahtar karelere genişler', () => {
  assert.deepEqual(toKeyframes([[35, 40]], [0, 30, 60], 90), [[30, 59]]);
  assert.deepEqual(toKeyframes([[70, 71], [5, 5], [31, 31]], [0, 30, 60], 90), [[0, 89]]);
  assert.ok(sameSound([0.1, 0.2], [0.10001, 0.2]) && sameSound(null, null)); assert.ok(!sameSound([0.1], [0.12]) && !sameSound(null, [0.1]));
  assert.deepEqual(toRanges([1, 2, 3, 9, 10], 1), [[1, 3], [9, 10]]);
  assert.throws(() => checkSpliceable('a.mp4', { codec: 'h264', pix: 'yuv420p', width: 64, height: 36, fps: 30, frames: 90 }, { width: 64, height: 36, fps: 30, durationInFrames: 91 }), /The length changed/);
});
test('ekleme: aralık yenilenir, öteki kareler ve ses bit bit aynı kalır', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vithree splice ')), at = (n) => join(dir, n);
  const ff = (...a) => { const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const sums = (f) => ff('-i', f, '-map', '0:v', '-f', 'framemd5', '-').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').at(-1).trim()), sound = (f) => ff('-i', f, '-map', '0:a', '-c', 'copy', '-f', 'md5', '-');
  const x264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30'];
  try {
    ff('-f', 'lavfi', '-i', 'testsrc=s=64x36:r=30:d=3', '-f', 'lavfi', '-i', 'sine=d=3', ...x264, '-c:a', 'aac', '-t', '3', at('old.mp4'));
    ff('-f', 'lavfi', '-i', 'color=red:s=64x36:r=30:d=1', ...x264, at('new.mp4'));
    const before = sums(at('old.mp4')), voice = sound(at('old.mp4')), video = probeVideo(at('old.mp4'));
    assert.deepEqual([video.frames, video.keys, video.hasAudio], [90, [0, 30, 60], true]);
    spliceVideo({ file: at('old.mp4'), out: at('old.mp4'), video, parts: [{ from: 30, to: 59, file: at('new.mp4') }], audio: 'keep' });
    const after = sums(at('old.mp4'));
    assert.deepEqual(after.map((s, i) => s === before[i]), before.map((_, i) => i < 30 || i > 59));
    assert.equal(sound(at('old.mp4')), voice);
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('.vithree-splice')), []);
    // Yan dosya yalnızca yanındaki mp4 değişmediyse geçerlidir.
    writeSidecar(at('old.mp4'), { frames: ['a'] }); assert.deepEqual(readSidecar(at('old.mp4')).frames, ['a']);
    writeFileSync(at('old.mp4'), 'x'); assert.equal(readSidecar(at('old.mp4')), null); assert.ok(existsSync(at('old.mp4')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('yanık payı: aygıt ekranının pikselleri sayılmaz, ekranın dışındaki yanık yine sayılır', () => {
  const a = image((x) => (x < W / 2 ? 255 : 90)), still = image((x) => (x < W / 2 ? 255 : 30)), screen = image((x) => (x < W / 2 ? 255 : 0));
  assert.ok(lostDetail(a, still, W, H) > 0.4);
  assert.equal(lostDetail(a, still, W, H, undefined, screen), 0);
  const all = image(() => 255);
  assert.ok(lostDetail(all, all, W, H, undefined, screen) > 0.4);
});

test('uzun film: bakılan kare sayısı sınırlı; --every verilirse sınır yok', () => {
  const T = { id: 't', kind: 'screenplay', fps: 30, frames: 355 * 30, segments: Array.from({ length: 4 }, (_, i) => ({ t0: i * 88, t1: i * 88 + 88 })) };
  assert.ok(plan(T).length <= 180 && plan(T).length > 120, String(plan(T).length));
  assert.ok(plan(T, 1).length > 350);
  const many = { ...T, segments: Array.from({ length: 700 }, (_, i) => ({ t0: i * 0.5, t1: i * 0.5 + 0.5 })) };
  assert.ok(plan(many).length <= 182, String(plan(many).length));
});

test('ekran kartının reddettiği çizim tek hatadır; olağan uyarı sayılmaz', () => {
  const T = { id: 't', kind: 'screenplay', fps: 30, frames: 300, segments: [{ name: 'a', t0: 0, t1: 5 }, { name: 'b', t0: 5, t1: 10 }] }, line = '[.WebGL-0x114] GL_INVALID_OPERATION: glDrawElements: Mismatch between texture format and sampler type.';
  assert.ok(GL_REFUSED.test(line)); assert.ok(!GL_REFUSED.test('THREE.WebGLProgram: gradient instruction used in a loop')); assert.deepEqual(refused([], 0, T), []);
  const [issue, ...rest] = refused([line, line], 180, T); assert.equal(rest.length, 0); assert.equal(issue.code, 'gpu'); assert.equal(issue.level, 'error'); assert.equal(issue.where, 'b');
  assert.match(issue.message, /refused to draw part of the picture: GL_INVALID_OPERATION/); assert.match(issue.fix, /fault in vithree/);
});

test('saflık: yeniden çizilen kare farklıysa tek hata; aynıysa bulgu yok', () => {
  const T = { id: 't', kind: 'code', fps: 30, frames: 300, segments: [{ name: 'a', t0: 0, t1: 5 }, { name: 'b', t0: 5, t1: 10 }] };
  const S = Array.from({ length: 40 }, (_, i) => ({ frame: i * 7, hash: 1000 + i }));
  const pick = pureFrames(S);
  assert.equal(pick.length, 6);
  assert.deepEqual(pick.map((s) => s.frame), [...pick.map((s) => s.frame)].sort((a, b) => b - a), 'ters sırayla');
  assert.deepEqual(impure(pick, pick.map((s) => ({ frame: s.frame, hash: s.hash })), T), []);
  const redo = pick.map((s, i) => ({ frame: s.frame, hash: i === 1 || i === 4 ? s.hash + 1 : s.hash }));
  const [issue, ...rest] = impure(pick, redo, T);
  assert.equal(rest.length, 0);
  assert.equal(issue.code, 'impure'); assert.equal(issue.level, 'error');
  assert.equal(issue.frame, pick[4].frame, 'ilk bozuk kare');
  assert.deepEqual(issue.also, [`frame ${pick[1].frame}`]);
  assert.match(issue.fix, /pure function of ctx\.frame/);
  assert.match(impure(pick, redo, { ...T, kind: 'screenplay' })[0].fix, /fault in vithree/);
  assert.deepEqual(pureFrames([{ frame: 0 }]), [], 'özeti olmayan örnek (eski sayfa) yeniden çizilmez');
  for (const x of pick) { const i = S.findIndex((y) => y.frame === x.frame); assert.equal(x.before, Math.round((S[i - 1].frame + x.frame) / 2), 'önce: bir önceki örnekle arasındaki, ölçülmemiş kare'); }
  const withCut = S.map((x, i) => ({ ...x, transition: i === 3 || i === 4 || i === 30 }));
  assert.deepEqual(pureFrames(withCut).map((x) => x.frame).filter((f) => [21, 28, 210].includes(f)), [210, 28, 21], 'geçiş kareleri de çizilir');
});

test('not-finite: en bozuk kare tek bulgudur, ötekiler also; sağlam kare ve ölçüsüz kare bulgu vermez', () => {
  const T = { kind: 'screenplay', fps: 30, frames: 90, segments: [{ name: 'step 1', t0: 0, t1: 3 }] }, S = [{ frame: 10, broken: { picture: 0, light: 0 } }, { frame: 20, broken: { picture: 1, light: 0 } }, { frame: 40, broken: { picture: 12, light: 3 } }, { frame: 50 }];
  assert.deepEqual(broken(S.filter((s) => s.frame !== 20 && s.frame !== 40), T), []);
  const [x, ...rest] = broken(S, T); assert.equal(rest.length, 0);
  assert.equal(x.code, 'not-finite'); assert.equal(x.level, 'error'); assert.equal(x.frame, 40); assert.equal(x.where, 'step 1'); assert.deepEqual(x.also, ['frame 20']);
  assert.match(x.message, /12 pixels of the picture, 3 pixels of the light/); assert.match(x.fix, /fault in vithree/); assert.match(broken(S, { ...T, kind: 'code' })[0].fix, /normalize\(\)/);
});
