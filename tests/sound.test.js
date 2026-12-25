// Ses ve seslendirme: replik kimlikleri, ses bankasına içe alma, kayıt işleme ve müzik/efekt ipuçları. Tarayıcı gerekmez
// (tarayıcıda çalışan bölümler: tests/run.js, "ses akışı").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectLines, resolveVoices, similarity } from '../src/kit/voicelines.js';
import { musicCues, sfxCues } from '../src/kit/soundcues.js';
import { recorded, shiftVoice, speech } from '../src/core/voice.js';
import { importVoices, voice } from '../cli/voice.js';
import { balance, clicks, holes, pumping, tail } from '../cli/audio-listen.js';

const STYLES = ['playful', 'gentle', 'tense'];
const script = (...lines) => [lines.map(([who, text]) => ({ [who]: ['say', text] }))];
const ids = (V) => V.lines.map((l) => l.id);

// 16 bit tek kanal wav: başta ve sonda sessizlik, ortada sinüs.
function wav(path, { f = 220, secs = 0.8, lead = 0.4, tail = 0.5, level = 0.1, rate = 22050 } = {}) {
  const n = Math.round((lead + secs + tail) * rate), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / rate - lead; b.writeInt16LE(t >= 0 && t < secs ? Math.round(Math.sin(2 * Math.PI * f * t) * level * 32767) : 0, 44 + i * 2); }
  writeFileSync(path, b);
}
// Sıfır geçişlerinden temel perde.
const pitchOf = (x, rate) => { const a = Math.floor(x.length * 0.3), b = Math.floor(x.length * 0.7); let c = 0; for (let i = a; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) c++; return c / ((b - a) / rate); };

test('kimlik: elle verilen kalır, türetilen sırayla gelir; aynı kimlik iki repliğe verilemez', () => {
  const V = resolveVoices(collectLines(script(['pip', 'Hello!'], ['bolt', { text: 'Hi.', id: 'e2' }], ['pip', 'Bye!']), ['pip', 'bolt']), {});
  assert.deepEqual(ids(V), ['pip-1', 'e2', 'pip-2']);
  assert.throws(() => collectLines(script(['pip', { text: 'A', id: 'x' }], ['pip', { text: 'B', id: 'x' }]), ['pip']), /"x" is used twice/);
  assert.throws(() => collectLines(script(['pip', { text: 'A', id: 'a b' }]), ['pip']), /line id/);
});

test('kimlik: kayıttan sonra araya replik girse ve metin düzeltilse de değişmez', () => {
  const bank = { 'pip|Hello there!': { id: 'pip-1', file: 'a.mp3' }, 'pip|See you tomorow.': { id: 'pip-2', file: 'b.mp3' } };
  const V = resolveVoices(collectLines(script(['pip', 'Wait for me!'], ['pip', 'Hello there!'], ['pip', 'See you tomorrow.']), ['pip']), bank);
  assert.deepEqual(ids(V), ['pip-3', 'pip-1', 'pip-2']);
  assert.deepEqual(V.lines.map((l) => l.take?.file ?? null), [null, 'a.mp3', 'b.mp3']);
  assert.deepEqual(V.missing, [{ id: 'pip-3', speaker: 'pip', text: 'Wait for me!' }]);
  assert.deepEqual(V.changed.map((l) => [l.id, l.recorded]), [['pip-2', 'See you tomorow.']]);
});

test('kimlik: elle verilen kimlik metin tümüyle değişse de kaydı bulur; eski banka (yalnız konuşmacı|metin) çalışır', () => {
  const given = resolveVoices(collectLines(script(['pip', { text: 'Something else entirely', id: 'e1' }]), ['pip']), { 'pip|Hello!#e1': { id: 'e1', speaker: 'pip', text: 'Hello!', file: 'a.mp3' } });
  assert.equal(given.lines[0].take.file, 'a.mp3');
  assert.equal(given.changed.length, 1);
  const old = resolveVoices(collectLines(script(['pip', 'Hello!'], ['pip', 'New words here']), ['pip']), { 'pip|Hello!': { file: 'a.mp3' }, 'pip|A forgotten sentence': { file: 'c.mp3' } });
  assert.equal(old.lines[0].take.file, 'a.mp3');
  assert.deepEqual([old.missing.map((l) => l.id), old.unused.map((l) => l.text)], [['pip-2'], ['A forgotten sentence']]);
  assert.ok(similarity('Ready?', 'ready!') === 1 && similarity('Yes', 'No way') < 0.5);
});

test('işleme: pitch ve tempo belirlenimci; perde ve süre istenen kadar değişir', () => {
  const sr = 48000, x = Float32Array.from({ length: sr }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / sr) * 0.5);
  const a = shiftVoice(x, sr, { pitch: 5, tempo: 1.25 }), b = shiftVoice(x, sr, { pitch: 5, tempo: 1.25 });
  assert.deepEqual(a, b);
  assert.equal(a.length, Math.round(sr / 1.25));
  assert.ok(Math.abs(pitchOf(a, sr) - 200 * 2 ** (5 / 12)) < 6, `pitch ${pitchOf(a, sr)}`);
  assert.ok(Math.abs(pitchOf(shiftVoice(x, sr, { tempo: 0.8 }), sr) - 200) < 5);
  assert.deepEqual(shiftVoice(x, sr), x);
  const l = recorded('Hi', { at: 1, duration: 2, env: Array(121).fill(1), tempo: 2 });
  assert.equal(l.end, 2);
  assert.ok(l.mouth(1.5) > 0.9 && l.mouth(2.1) === 0);
  assert.equal(speech('Hello').text, 'Hello');
});

test('müzik listesi: mark adları, örtme ve geçişler', () => {
  const at = { marks: { storm: 10, calm: 20 }, duration: 40, styles: STYLES };
  const P = musicCues([{ style: 'gentle', bpm: 120 }, { file: 'storm.mp3', from: 'storm', to: 'calm', fadeIn: 1, fadeOut: 2, level: 1 }], at);
  const val = (curve, t) => { const i = curve.findIndex(([x]) => x >= t - 1e-6), [t1, v1] = curve[i], [t0, v0] = curve[Math.max(0, i - 1)]; return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0); };
  assert.equal(P.bpm, 120);
  assert.deepEqual([5, 15, 30].map((t) => Math.round(val(P.score, t))), [1, 0, 1]);
  assert.deepEqual([P.files[0].t0, P.files[0].t1], [10, 20]);
  assert.ok(Math.abs(val(P.files[0].gain, 15) - 1) < 1e-6 && val(P.files[0].gain, 10) === 0 && val(P.files[0].gain, 20) < 1e-6);
  for (const t of [10.5, 19]) assert.ok(Math.abs(val(P.files[0].gain, t) ** 2 + val(P.score, t) ** 2 - 1) < 0.02, 'eşit güçlü geçiş');
  assert.deepEqual(P.sections, [{ at: 0, style: 'gentle' }, { at: 12, style: false }, { at: 18, style: 'gentle' }]);
  assert.deepEqual(musicCues(['playful', { style: 'tense', from: 'storm', to: 'calm' }], at).sections.map((s) => s.style), ['playful', 'tense', 'playful']);
  assert.throws(() => musicCues([{ style: 'gentle', from: 'strom' }], at), /unknown mark "strom" \(known: storm, calm/);
  assert.throws(() => musicCues([{ style: 'gentel' }], at), /unknown music "gentel"/);
  assert.throws(() => musicCues([{ style: 'gentle', bpm: 90 }, { style: 'tense', bpm: 100 }], at), /one tempo/);
  assert.throws(() => musicCues([{ style: 'gentle', from: 'calm', to: 'storm' }], at), /must come after/);
});

test('efekt listesi: at mark adı ya da saniye; bilinmeyen tür ve eksik at bildirilir', () => {
  const at = { marks: { bang: 4 }, duration: 10, known: ['pop', 'impact'] };
  assert.deepEqual(sfxCues([{ type: 'impact', at: 'bang', gain: 0.5 }, { file: 'bell.wav', at: 2, delay: 0.5 }], at), [{ t: 4, type: 'impact', file: null, gain: 0.5 }, { t: 2.5, type: null, file: 'bell.wav', gain: 1 }]);
  assert.throws(() => sfxCues([{ type: 'boom', at: 1 }], at), /unknown sfx "boom"/);
  assert.throws(() => sfxCues([{ type: 'pop' }], at), /needs "at"/);
});

test('içe alma: wav klasörü → banka; sessizlik kırpılır, düzeyler eşitlenir, --only ve düzeltilen metin', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'vithree-voice-')), from = join(root, 'takes'), log = console.log, said = [];
  mkdirSync(from);
  console.log = (s) => said.push(s);
  try {
    const film = (...lines) => async () => { const V = resolveVoices(collectLines(script(...lines), ['pip', 'bolt']), {}); return { actors: ['pip', 'bolt'].map((name) => ({ name, kind: 'kid', voice: null })), lines: V.lines.map(({ id, key, speaker, text, given }) => ({ id, key, speaker, text, given })) }; };
    const three = film(['pip', 'Hello there!'], ['bolt', { text: 'Hi.', id: 'e2' }], ['pip', 'Bye now!']);
    wav(join(from, 'pip-1.wav'), { level: 0.02 }); wav(join(from, 'take-07.wav'), { level: 0.6, secs: 1.2 }); wav(join(from, 'stray.wav'));
    writeFileSync(join(from, 'index.json'), JSON.stringify({ e2: 'take-07.wav' }));
    await importVoices({ root, folder: from, id: 'demo', opt: {}, readScreenplay: three });
    const read = () => JSON.parse(readFileSync(join(root, 'films/voices/demo/manifest.json'), 'utf8')), M = read(), a = M.lines['pip|Hello there!'], b = M.lines['bolt|Hi.#e2'];
    assert.deepEqual([M.provider, a.id, b.id, a.by], ['import', 'pip-1', 'e2', 'import']);
    assert.ok(Math.abs(a.duration - 0.8) < 0.1 && Math.abs(b.duration - 1.2) < 0.1, `${a.duration} ${b.duration}`);
    assert.ok(a.lead < 0.12 && a.env.length > 40);
    const peak = (f) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', join(root, 'films/voices/demo', f), '-f', 'f32le', '-ac', '1', '-'], { maxBuffer: 1 << 26 }).stdout, x = new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + (r.length & ~3))); return x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
    assert.ok(Math.abs(20 * Math.log10(peak(a.file) / peak(b.file))) < 1, 'düzeyler eşit');
    assert.ok(said.some((s) => /stray\.wav matches no line id/.test(s)) && said.some((s) => /1 line has no recording: pip-2 "Bye now!"/.test(s)));

    // Metindeki yazım düzeltmesi kaydı düşürmez; yeniden kaydedilince eskisinin yerine geçer.
    const fixed = film(['pip', 'Hello there, you!'], ['bolt', { text: 'Hi.', id: 'e2' }]);
    assert.equal(resolveVoices((await fixed()).lines.map((l) => ({ ...l, id: l.given ? l.id : null })), M.lines).lines[0].take?.file ?? null, null); // çok değişti
    const typo = film(['pip', 'Hello, there'], ['bolt', { text: 'Hi.', id: 'e2' }]);
    await importVoices({ root, folder: from, id: 'demo', opt: { only: 'pip-1' }, readScreenplay: typo });
    const N = read();
    assert.deepEqual(Object.keys(N.lines).sort(), ['bolt|Hi.#e2', 'pip|Hello, there']);
    assert.equal(readdirSync(join(root, 'films/voices/demo')).filter((f) => f.endsWith('.mp3')).length, 2);
    await assert.rejects(importVoices({ root, folder: from, id: 'demo', opt: { only: 'e9' }, readScreenplay: typo }), /No line with the id "e9" \(known: pip-1, e2\)/);
    said.length = 0;
    await voice({ root, id: 'demo', opt: { list: true }, readScreenplay: three });
    assert.ok(said.some((s) => /pip-1 .*text changed/.test(s)) && said.some((s) => /3 lines, 2 recorded/.test(s)), said.join('\n'));
  } finally { console.log = log; rmSync(root, { recursive: true, force: true }); }
});

// ───────────────────────── Dinleme (cli/audio-listen.js): kusur bulunur, temiz ses suçlanmaz ─────────────────────────
const track = (f, secs = 3, sr = 48000) => { const n = secs * sr, L = Float32Array.from({ length: n }, (_, i) => f(i / sr, i)); return { L, R: L.slice(), n, sr }; };
const tone = (t) => 0.3 * Math.sin(2 * Math.PI * 220 * t) + 0.1 * Math.sin(2 * Math.PI * 1330 * t);

test('dinleme: kesilen dalga tık sayılır; temiz ton, gürültülü vuruş ve testere dişi sayılmaz', () => {
  const cut = clicks(track((t) => (t < 1.2345 ? tone(t) : 0)));
  assert.equal(cut.length, 1);
  assert.ok(Math.abs(cut[0].t - 1.2345) < 0.001);
  assert.deepEqual(clicks(track(tone)), []);
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 1073741823.5) - 1;
  assert.deepEqual(clicks(track((t) => (t % 0.5 < 0.2 && t > 0.4 ? 0.4 * rnd() * Math.min(1, (t % 0.5) / 0.001) * Math.exp(-(t % 0.5) * 20) : 0))), []);
  assert.deepEqual(clicks(track((t) => 0.3 * (2 * ((t * 55) % 1) - 1))), []);
});

test('dinleme: ortadaki boşluk, sol/sağ farkı, kesilen kapanış ve pompalama', () => {
  const k = (f, secs = 10) => Float64Array.from({ length: secs * 50 }, (_, i) => f(i / 50)), loud = 10 ** ((-14 + 0.691) / 10);
  assert.deepEqual(holes(k((t) => (t > 4 && t < 7 ? 1e-9 : loud)), -14).length, 1);
  assert.deepEqual(holes(k((t) => (t < 1 || t > 9 ? 1e-9 : loud)), -14), []); // baş ve son boşluk değildir
  const half = track(tone); half.R = half.R.map((v) => v / 2);
  assert.ok(Math.abs(balance(half).all - 6) < 0.1);
  assert.ok(tail(k(() => loud), -14) > -1 && tail(k((t) => (t > 9 ? loud / 1000 : loud)), -14) < -20);
  const duck = (t, a, b) => (t > a && t < b ? 0.1 : 1), free = k(() => loud);
  assert.equal(pumping(k((t) => loud * duck(t, 2, 4) * duck(t, 4.6, 6)), free).blips.length, 1); // 0,6 sn'lik yükseliş
  assert.equal(pumping(k((t) => loud * duck(t, 2, 4) * duck(t, 7, 8)), free).blips.length, 0);
});
