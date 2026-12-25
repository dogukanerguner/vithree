// Hareket denetimi (src/kit/motionlint.js) ve kadraj karşılaştırması (staging.js): her kural için bir kusurlu, bir kusursuz yapay kayıt. Tarayıcı gerekmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeMotion, flickerOf, MOTION } from '../src/kit/motionlint.js';
import { edgeCut, nearlySame, viewChange } from '../src/kit/staging.js';
import { flickerRanges, merge } from '../cli/lint.js';
import { exposureOptions, gainPlan } from '../src/core/exposure.js';

const FPS = 30, NAMES = ['head', 'body', 'left hand', 'right hand', 'left heel', 'left toe', 'right heel', 'right toe'];
const BODY = [[0, 1.7, 0], [0, 1, 0], [0.45, 0.9, 0.1], [-0.45, 0.9, 0.1], [0.15, 0, -0.1], [0.15, 0, 0.15], [-0.15, 0, -0.1], [-0.15, 0, 0.15]];
/** Yapay oyuncu: at(f) → [x, z]; edit(f, noktalar): tek tek noktaları değiştirir. */
function actor(N, at = () => [0, 0], edit = null, more = {}) {
  const A = { kind: 'kid', prop: false, h: 2, r: 0.45, scale: 1, names: NAMES, feet: { left: [4, 5], right: [6, 7] }, P: new Float32Array(N * NAMES.length * 3), vis: new Uint8Array(N).fill(1), ground: new Float32Array(N), walk: new Float32Array(N), gait: new Array(N).fill(null), mouth: new Float32Array(N), blink: new Float32Array(N), gaze: new Float32Array(N * 2), act: new Array(N).fill(null), held: new Array(N).fill(null), ...more };
  for (let f = 0; f < N; f++) {
    const [x, z] = at(f), Q = BODY.map(([a, b, c]) => [a + x + Math.sin(f / 9) * 0.03, b, c + z]); edit?.(f, Q);
    Q.forEach((q, i) => A.P.set(q, (f * NAMES.length + i) * 3));
    if (f % 90 < 4) A.blink[f] = 1;
  }
  return A;
}
/** Yapay kayıt. eye(f) → [x, y, z], look: bakılan nokta (f) → [x, y, z]. */
function track(N, actors, { shots = [{ f0: 0, f1: N - 1, type: 'full', on: Object.keys(actors), scene: 0 }], eye = () => [0, 1.2, 8], look = () => [0, 1.1, 0], fov = 30 } = {}) {
  const cam = new Float32Array(N * 8);
  for (let f = 0; f < N; f++) { const e = eye(f), l = look(f), d = l.map((v, i) => v - e[i]), n = Math.hypot(...d); cam.set([...e, ...d.map((v) => v / n), fov, 0], f * 8); }
  return { fps: FPS, frames: N, aspect: 16 / 9, shots, cam, actors };
}
const codes = (M, T = {}) => [...new Set(judgeMotion(M, { lines: [], cards: [], ...T }).map((i) => i.code))].sort();

test('hareket: kusursuz kayıtta ses çıkmaz', () => {
  assert.deepEqual(codes(track(120, { a: actor(120), b: actor(120, () => [1.8, 0]) })), []);
});
test('pop: tek karelik sıçrama bulunur, hızlı ama düzgün hareket ve kesme bulunmaz', () => {
  const snap = actor(90, undefined, (f, Q) => { if (f >= 40) Q[2][1] += 0.5; }), fast = actor(90, undefined, (f, Q) => { Q[2][1] += Math.sin(f / 4) * 0.5; });
  const M = track(90, { a: snap }), hit = judgeMotion(M).find((i) => i.code === 'pop');
  assert.equal(hit.frame, 40); assert.match(hit.message, /a's left hand/);
  assert.deepEqual(codes(track(90, { a: fast })), []);
  const jump = actor(90, (f) => [f < 45 ? -1 : 1, 0]), cut = [{ f0: 0, f1: 44, type: 'full', on: ['a'], scene: 0 }, { f0: 45, f1: 89, type: 'close', on: ['a'], scene: 0 }];
  assert.ok(!codes(track(90, { a: jump }, { shots: cut })).includes('pop'));
  assert.ok(!codes(M, { cards: [[0.5, 2.5]] }).includes('pop'), 'kartın arkasında');
});
test('foot-slide: basan ayak gövdeyle sürüklenirse bulunur, yerinde kalırsa bulunmaz', () => {
  const N = 90, at = (f) => [f * 0.03 - 1.3, 0], walk = { walk: new Float32Array(N).fill(1), gait: new Array(N).fill('walk') };
  const planted = (slip) => actor(N, at, (f, Q) => { const S = 20; for (const [g, idx] of [[0, [4, 5]], [1, [6, 7]]]) { const c = f + g * (S / 2), k = Math.floor(c / S), u = (c % S) / S, x0 = at(k * S - (g * S) / 2 + S / 4)[0], x1 = at((k + 1) * S - (g * S) / 2 + S / 4)[0], up = u > 0.5, x = up ? x0 + (x1 - x0) * (u - 0.5) * 2 : x0 + slip * u; for (const i of idx) { Q[i][0] = x + BODY[i][0]; Q[i][1] = up ? 0.12 : 0; } } }, walk);
  assert.ok(codes(track(N, { a: planted(0.4) }, { eye: () => [0, 1.2, 5] })).includes('foot-slide'));
  assert.ok(!codes(track(N, { a: planted(0) }, { eye: () => [0, 1.2, 5] })).includes('foot-slide'));
});
test('camera-jerk, jump-cut, line-cross', () => {
  const a = actor(120), b = actor(120, () => [1.8, 0]), one = [{ f0: 0, f1: 119, type: 'full', on: ['a'], scene: 0 }];
  assert.deepEqual(codes(track(120, { a }, { shots: one, eye: (f) => [f < 60 ? 0 : (f - 60) * 0.12, 1.2, 8] })), ['camera-jerk']);
  assert.deepEqual(codes(track(120, { a }, { shots: one, eye: (f) => { const u = Math.min(1, Math.max(0, (f - 20) / 80)); return [u * u * u * (u * (u * 6 - 15) + 10) * 2, 1.2, 8]; } })), []);
  const two = (e1, e2, on = ['a'], len = 60) => track(120, { a, b }, { shots: [{ f0: 0, f1: len - 1, type: 'full', on, scene: 0 }, { f0: len, f1: 119, type: 'close', on, scene: 0 }], eye: (f) => (f < len ? e1 : e2), look: () => [0.9, 1.1, 0] });
  assert.deepEqual(codes(two([0, 1.2, 8], [0.6, 1.2, 7.6], ['a', 'b'])), ['jump-cut']);
  assert.deepEqual(codes(two([0, 1.2, 8], [0.4, 1.4, 4], ['a', 'b'])), []);
  assert.ok(codes(two([0, 1.2, 8], [0.4, 1.4, 4], ['a', 'b'], 8)).includes('camera-jerk'), 'çok kısa çekim');
  const lines = [{ who: 'a', text: 'hi', start: 0.1, end: 0.2 }, { who: 'b', text: 'hi', start: 2.2, end: 2.3 }];
  assert.ok(codes(two([0, 1.2, 8], [0, 1.2, -8], ['a', 'b']), { lines }).includes('line-cross'));
  assert.ok(!codes(two([0, 1.2, 8], [3, 1.4, 4], ['a', 'b']), { lines }).includes('line-cross'));
});
test('lip-sync, stare, dead-air, penetration', () => {
  const N = 300, talk = [{ who: 'a', text: 'Hello there, how are you?', start: 1, end: 4 }], mouth = (on) => Float32Array.from({ length: N }, (_, f) => (on(f / FPS) ? 0.5 + 0.15 * Math.sin(f) : 0));
  assert.ok(codes(track(N, { a: actor(N, undefined, null, { mouth: mouth((t) => t > 6 && t < 7) }) })).includes('lip-sync'), 'susarken açık');
  assert.ok(codes(track(N, { a: actor(N) }), { lines: talk }).includes('lip-sync'), 'konuşurken kapalı');
  assert.deepEqual(codes(track(N, { a: actor(N, undefined, null, { mouth: mouth((t) => t > 1 && t < 4) }) }), { lines: talk }), []);
  const blind = actor(N); blind.blink.fill(0); assert.deepEqual(codes(track(N, { a: blind })), ['stare']);
  const still = actor(N); for (let f = 1; f < N; f++) still.P.copyWithin(f * NAMES.length * 3, 0, NAMES.length * 3); assert.deepEqual(codes(track(N, { a: still })), ['dead-air']);
  const poke = (x, act) => track(N, { a: actor(N, undefined, (f, Q) => { if (f > 60 && f < 120) Q[2] = [x, 1.65, 0]; else if (f >= 45 && f <= 135) { const u = f <= 60 ? (f - 45) / 15 : (135 - f) / 15; Q[2] = Q[2].map((v, i) => v + ([x, 1.65, 0][i] - v) * u); } }, act && { act: new Array(N).fill('hug') }), b: actor(N, () => [1.8, 0]) });
  assert.ok(codes(poke(1.8)).includes('penetration')); assert.ok(!codes(poke(1.0)).includes('penetration')); assert.ok(!codes(poke(1.8, true)).includes('penetration'), 'sarılma');
});
test('bystander-cut ve başlığın örttüğü baş', () => {
  const N = 90, M = (x, on = ['a']) => track(N, { a: actor(N), b: actor(N, () => [x, 0]) }, { shots: [{ f0: 0, f1: N - 1, type: 'medium', on, scene: 0 }] }), edge = 8 * Math.tan(Math.PI / 12) * (16 / 9);
  assert.deepEqual(codes(M(edge)), ['bystander-cut']);
  assert.deepEqual([codes(M(edge + 1.5)), codes(M(edge - 1.5)), codes(M(edge, ['a', 'b']))], [[], [], []]);
  const titles = (y) => ({ titles: [{ t0: 0, t1: 3, text: 'HELLO', band: [-0.5, y, 0.5, y + 0.3] }] });
  assert.deepEqual([codes(M(9), titles(0.2)), codes(M(9), titles(0.65))], [['text-over-face'], []]);
});
test('titreme: parlaklık sıçraması ve kaynaşan ayrıntı bulunur, kayma ve kararma bulunmaz', () => {
  const W = 64, H = 48, im = (g) => Float32Array.from({ length: W * H }, (_, i) => g(i % W, Math.floor(i / W))), run = (g) => flickerOf(...[0, 1, 2].map((f) => im((x, y) => g(f, x, y))), W, H);
  assert.ok(run((f) => 0.4 + (f === 1 ? 0.1 : 0)).flash > MOTION.flash);
  assert.ok(run((f) => 0.6 - f * 0.05).flash < 0.001);
  assert.ok(run((f, x, y) => 0.4 + ((x + y + f) % 2) * 0.15).shimmer > MOTION.shimmer);
  assert.ok(run((f, x) => 0.4 + 0.2 * Math.sin((x + f) / 6)).shimmer < 0.003);
  const T = { frames: 300, fps: 30 };
  assert.deepEqual(flickerRanges(T, [[0, 99, false], [100, 299, false]]), [[57, 59], [181, 183]]);
});
test('kadrajlar: benzerlik ve kenar', () => {
  const V = (x, z) => ({ eye: [x, 1, z], dir: [-x / Math.hypot(x, z), 0, -z / Math.hypot(x, z)], fov: 30, at: [0, 1, 0] });
  assert.ok(nearlySame(viewChange(V(0, 8), V(0.8, 7.6)))); assert.ok(!nearlySame(viewChange(V(0, 8), V(0, 5)))); assert.ok(!nearlySame(viewChange(V(0, 8), V(5, 6))));
  assert.deepEqual([edgeCut(0, -0.5, 0.5, 0.2), edgeCut(1, -0.5, 0.5, 0.2), edgeCut(1.4, -0.5, 0.5, 0.2)], [0, 1, 0]);
  assert.ok(edgeCut(0, -0.8, 1.2, 0.2) > 0.5, 'başı üst kenarda kesik');
});
test('bulgular birleşirken adım yazılır, aynı adımda söylenmiş kusur yinelenmez', () => {
  const T = { fps: 30, segments: [{ name: 'step 1', t0: 0, t1: 2 }, { name: 'step 2', t0: 2, t1: 4 }] }, m = (code, frame) => ({ level: 'warning', code, frame, message: 'x', fix: 'y' });
  const out = merge([{ ...m('text-over-face', 70), where: 'step 2' }], [m('text-over-face', 80), m('pop', 30)], [], T);
  assert.deepEqual(out.map((i) => [i.code, i.where, i.frame]), [['pop', 'step 1', 30], ['text-over-face', 'step 2', 70]]);
});
test('otomatik pozlama: karanlık dekorun önündeki parlak oyuncu yakılmaz', () => {
  const gain = (clip) => { const g = gainPlan(0, { fps: 30, durationInFrames: 1 }, exposureOptions('auto'), new Map()); let s = g.next(); while (!s.done) { const k = s.value[1]; s = g.next({ mean: Math.min(1, 0.12 * k), clip: clip(k) }); } return s.value; };
  assert.ok(gain(() => 0) > 1.8); const held = gain((k) => (k > 1.2 ? 0.1 : 0)); assert.ok(held > 1.1 && held <= 1.21, String(held));
});
