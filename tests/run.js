#!/usr/bin/env node
// Bütün sınamalar:  npm test
//   npm run test:fast                 ağır görüntü bölümleri olmadan
//   npm run test:node                 yalnız tarayıcı istemeyen dosyalar (tests/*.test.js içinden node:test kullananlar)
//   npm test -- --only orman,denetim  adı bu sözcüklerden birini içeren bölümler
//   npm test -- --shard 2/4           dört eşit parçanın ikincisi (CI); parçaların birleşimi bütün sınamalardır
//   npm test -- --list                bölümler, maliyetleri ve hangi parçada oldukları
// Bölüm eklemek: block('ad', maliyet, async () => { … check(…) … }). Maliyet, yazılımsal GL'de (CI) kabaca kaç saniye sürdüğüdür; parçalar buna
// göre dengelenir. { heavy: true }: sahne kuran, saniyeler süren bölüm; hızlı katmanda atlanır, Linux'ta her zaman çalışır.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { buildCachePlugin, pruneVersions, versionOf } from '../cli/cache.js';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { findChrome, softwareGL, SOFTWARE_GL_ARGS } from '../cli/chrome.js';
import { GL_REFUSED } from '../cli/lint.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), soft = softwareGL();
const { values: opt } = parseArgs({ options: { fast: { type: 'boolean' }, node: { type: 'boolean' }, only: { type: 'string' }, shard: { type: 'string' }, list: { type: 'boolean' } } });

const glBad = [];
let server, browser, page, port; // ilk tarayıcılı bölümden önce açılır (aşağıda, "Çalıştırma")
const blocks = [];
/**
 * Bir filmi art arda n taze sayfada açar, fn(arg) sonuçlarını döndürür. İlk sayfa sona kadar açık kalır ve sesini ötekilere verir (?audio=shared, render'daki
 * gibi): sınanan görüntüdür, sesin her üretimde aynı çıktığını "ses saflığı" sınar.
 */
const freshLoads = async (n, id, scale, fn, arg) => {
  const pages = [], out = [];
  for (let i = 0; i < n; i++) {
    const p = await browser.newPage(); pages.push(p);
    await p.goto(`http://127.0.0.1:${port}/render.html?comp=${id}&scale=${scale}${i ? '&audio=shared' : ''}`);
    out.push(await p.evaluate(fn, arg));
    if (i) await pages.pop().close();
  }
  await pages[0].close();
  return out;
};
/** Sayfa içinde: istenen kareler, bir dizi olarak. */
const stills = async (frames) => { await window.__vithree.ready; const out = []; for (const f of frames) out.push(await window.__vithree.still(f)); return out; };
// cost: bölümün CI'da (Linux, yazılım GL) ölçülen süresi, saniye. Parçalar (--shard) buna göre dengelenir: yeni ya da uzayan bir bölümün
// sayısı, koşunun özetindeki süresiyle güncellenir (GPU'lu makinedeki süre yanıltır: komut satırını başlatan bölümler CI'da 5-10 kat uzar).
const block = (name, cost, run, { heavy = false, node = false } = {}) => blocks.push({ name, cost, run, heavy, node });

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failed = 0, checks = 0;
const check = (name, got, want) => {
  const ok = eq(got, want);
  checks++; if (!ok) failed++;
  console.log(`${ok ? '✔' : '✖'} ${name}${ok ? '' : `\n    beklenen ${JSON.stringify(want)}\n    gelen    ${JSON.stringify(got)}`}`);
};

block('actor', 1, async () => {
const actor = await page.evaluate(async () => (await import('/tests/actor.test.js')).run());
// Çizilemeyen ölçüler kurulumdan önce, adıyla durur (0 kare render'ı sonsuza dek bekletiyordu, 0 fps ffmpeg'in ham hatasını basıyordu).
const shape = await page.evaluate(async () => {
  const { mount } = await import('/src/core/runtime.js'), ok = { width: 1920, height: 1080, fps: 30, durationInFrames: 10 }, out = [];
  for (const c of [{ width: 0 }, { height: NaN }, { fps: 0 }, { durationInFrames: 0 }, { durationInFrames: 10.5 }, { fps: '30' }]) out.push(await mount({ id: 'x', ...ok, ...c }, {}).then(() => 'mounted', (e) => e.message.split(';')[0]));
  const small = { id: 'x', width: 64, height: 36, fps: 30, durationInFrames: 10 }, canvas = () => document.createElement('canvas');
  out.push(await mount({ ...small, setup: () => undefined }, { canvas: canvas() }).then(() => 'mounted', (e) => e.message.split(';')[0]));
  const inst = await mount({ ...small, setup: () => ({ render: ({ frame }) => { if (frame === 3) throw new Error('boom'); } }) }, { canvas: canvas() });
  inst.renderFrame(2); try { inst.renderFrame(3); out.push('drawn'); } catch (e) { out.push(e.message); } inst.dispose();
  return out;
});
check('kompozisyon: bir karede fırlayan hata karesini söyler; render döndürmeyen setup açık hatadır', shape.splice(6), ['"x": setup() must return an object with a render(ctx) function that draws one frame', 'frame 3: boom']);
check('kompozisyon: çizilemeyen genişlik, kare hızı ve süre açık hatayla durur', shape, ['"x": width is 0', '"x": height is NaN', '"x": fps is 0', '"x": durationInFrames is 0', '"x": durationInFrames is 10.5', '"x": fps is 30']);
check('actor: klipler okunur', actor.clips, ['Move', 'Rise']);
check('actor: kare 15 → 0,5 sn', actor.f15, [2.5, 0, 0]);
check('actor: döngü + geçiş ortası harmanı', actor.f75, [1.25, 1, 0]);
check('actor: döngüsüz klip son pozda kalır', actor.f120, [0, 4, 0]);
check('actor: geriye atlama aynı pozu verir', actor.f15again, actor.f15);
});

block('yönetmen', 1, async () => {
// Çekimsiz film: çekimleri motor seçer (src/kit/direct.js). Tek bir çekim yazılınca eski kural geçerlidir.
const r = await page.evaluate(async () => {
  const { compileScript, film, poseOf } = await import('/src/kit/film.js'), out = {}, name = (s) => (typeof s.spec === 'string' ? s.spec : `${s.spec.type}:${[s.spec.on ?? []].flat().join(',')}`);
  const cast = { mia: { kind: 'kid' }, bolt: { kind: 'robot' } }, make = (script, o = {}) => compileScript({ cast, script, ...o }), shots = (C) => C.shots.map(name);
  const talk = [{ title: 'HELLO', for: 2 }, { mia: ['say', 'Bolt, have you seen my kite?'] }, { bolt: ['say', 'It flew over the hill today.'] }, { mia: [['mood', 'sad'], ['say', 'Oh no! It was a present.']] }, { bolt: 'think' }, { mia: ['hug', 'bolt'], for: 2.4 }, { title: 'THE END', for: 2 }];
  const T = make(talk), S = shots(T); out.talk = [S[0], S.at(-1), S.length >= 5, T.shots.every((s) => s.t1 - s.t >= 1.5), S.some((s) => s.startsWith('over:') || s.startsWith('close:')), T.shots.find((s) => T.actors.mia.acts.some((x) => x.type === 'hug' && x.t0 >= s.t - 1e-6 && x.t0 < s.t1)).spec.type, T.shots.every((s) => T.steps.some((q) => Math.abs(q.t - s.t) < 1e-6) || s === T.shots[0]), T.shots.every((s, i) => !i || name(s) !== S[i - 1])];
  out.pure = JSON.stringify(make(talk).shots) === JSON.stringify(T.shots); out.info = T.steps.map((s) => s.shot).filter(Boolean).length === S.length;
  out.hold = shots(make([{ for: 2 }, { for: 2 }, { for: 2 }])); // bir şey değişmiyorsa kesilmez
  out.manual = [shots(make(talk, { camera: 'manual' })), shots(make([{ shot: 'wide', for: 1 }, ...talk.slice(1, 3)]))];
  out.mixed = shots(make([{ for: 2 }, { shot: 'high', mia: 'jump', for: 2 }, { bolt: ['say', 'What a jump that was, my friend.'] }, { mia: ['say', 'Thank you, I practised all summer.'] }], { camera: 'auto' })).slice(0, 2);
  out.long = make([{ mia: ['walk', { to: [3, 0], for: 3 }], for: 1 }, { bolt: ['say', 'Wait for me, please!'] }, { bolt: 'wave' }]).shots.some((s) => Math.abs(s.t - 1.3) < 0.01); // süren yürüyüşün ortasında kesilmez
  const F = (o) => film({ id: 'x', music: false, cast, ...o }).screenplay.scenes.map((C) => C.shots.length > 1);
  { const four = { ivo: { kind: 'robot' }, pia: { kind: 'kid' }, kiwi: { kind: 'bird' }, moss: { kind: 'blob' } }, C = compileScript({ cast: four, script: [{ title: 'FOUR', for: 2 }, { ivo: ['say', 'Who wants to play?'] }, { pia: ['say', 'Me!'] }, { kiwi: ['say', 'Me too!'] }, { moss: 'jump' }, { title: 'END', for: 2 }] }), on = (who, t) => { const s = name(C.shots.findLast((q) => q.t <= t + 1e-6)); return s === 'wide' || s.split(':')[1].split(',').includes(who); }; out.seen = ['ivo', 'pia', 'kiwi'].every((n) => on(n, C.actors[n].lines[0].start)); }
  out.scenes = [F({ scenes: [{ script: talk }, { script: talk }] }), F({ scenes: [{ script: talk }, { script: [{ shot: 'wide', for: 1 }] }] }), F({ scenes: [{ camera: 'auto', script: talk }, { script: [{ shot: 'wide', for: 1 }] }] }), F({ size: [1080, 1920], script: talk })];
  try { make(talk, { camera: 'robot' }); } catch (e) { out.bad = e.message; }
  // Yeri yazılmayanlar: iki ayaklılar 1,5 arayla; burunları değecek hayvanlar daha açık; sahnede olmayan komşu itmez.
  const X = (c, script = [{ for: 1 }]) => { const C = compileScript({ cast: c, script }); return Object.values(C.actors).map((a) => a.start[0]); }, cow = { kind: 'animal', species: 'cow', style: 'real' };
  out.row = [X({ a: { kind: 'kid' }, b: { kind: 'blob' }, c: { kind: 'bird' } }), X({ a: { kind: 'kid', at: [1, 0] }, b: cow }), X({ a: { ...cow, hidden: true }, b: cow })];
  { const C = compileScript({ cast: { a: cow, b: cow }, script: [{ for: 1 }] }), a = C.actors.a, b = C.actors.b; out.cows = b.start[0] - a.start[0] > a.shape.nose + b.shape.nose + 0.2 && Math.abs(a.start[0] + b.start[0]) < 1e-9; }
  // Eli dolu sarılma: eşya iki başın çevresinden uzak, yanda.
  const hug = (kind, holder) => { const C = compileScript({ cast: { a: { kind: 'kid', at: [-0.8, 0] }, b: { kind: 'robot', at: [0.8, 0] }, p: { kind, heldBy: holder } }, script: [{ shot: 'wide', a: ['hug', 'b'], for: 2.4 }] }); let near = 9; for (let t = 0.3; t < 2.7; t += 1 / 30) { const p = poseOf(C, 'p', t), tall = kind === 'umbrella' || kind === 'sign'; for (const n of ['a', 'b']) { const q = poseOf(C, n, t), top = tall ? 0 : Math.max(0, 0.75 - p.y); if (t > 1.1 && t < 2) near = Math.min(near, Math.hypot(p.x - q.x, p.z - q.z) + (tall ? 0 : top)); } } const p = poseOf(C, 'p', 1.5), a = poseOf(C, 'a', 1.5), b = poseOf(C, 'b', 1.5); return { near, front: p.z > 0.2 && p.x > Math.min(a.x, b.x) - 0.5 && p.x < Math.max(a.x, b.x) + 0.5 }; };
  out.hug = ['ball', 'gift', 'umbrella', 'sign', 'balloon', 'book'].flatMap((k) => ['a', 'b'].map((w) => { const h = hug(k, w); return !h.front && h.near > 0.45 ? 'ok' : `${k}:${w}:${h.near.toFixed(2)}${h.front ? ' önde' : ''}`; }));
  // Derlenirken bulunan yanlışlar birlikte söylenir; birinin yol açtığı ikinci yanlış sayılmaz.
  const C2 = { mia: { kind: 'kid' }, rex: { kind: 'dog' }, ball: { kind: 'ball', heldBy: 'rex' }, cup: { kind: 'cup', heldBy: 'mia' }, gift: { kind: 'gift', at: [2, 0] } };
  const msg = (o) => { try { film({ id: 'x', music: false, cast: C2, ...o }); return []; } catch (e) { return e.message.split('\n  '); } };
  out.errors = [msg({ script: [{ mia: ['give', { prop: 'cup', to: 'rex' }] }, { rex: ['put', 'ball'] }, { mia: ['pick', 'gift'] }, { mia: ['sit', 'sofa'] }, { mia: ['door', 'open'] }] }), msg({ scenes: [{ script: [{ rex: ['put', 'cup'] }] }, { script: [{ mia: ['pick', 'gift'] }] }] }), msg({ script: [{ mia: ['pick', 'gift'] }] })].map((L) => L.map((l) => l.slice(0, 48)));
  return out;
});
check('yönetmen: geniş açılır ve kapanır, replikte yaklaşır, sarılma iki kişilik, kısa çekim ve ortadan kesme yok', r.talk, ['wide', 'wide', true, true, true, 'two', true, true]);
check('yönetmen: plan saf; info motorun çekimlerini gösterir; bir şey değişmiyorsa çekim sürer; hareketin ortasında kesilmez', [r.pure, r.info, r.hold, r.long], [true, true, ['wide'], false]);
check('yönetmen: kısa replikte de konuşan kadrajdadır', r.seen, true);
check('yönetmen: "manual" ve yazılmış tek çekim motoru kapatır; "auto" yazılmış çekimi korur', [r.manual, r.mixed], [[['wide'], ['wide']], ['wide', 'high']]);
check('yönetmen: karar film boyunca birdir, sahne kendi kararını verebilir, dikeyde de çalışır; bilinmeyen değer açık hata', [r.scenes, r.bad], [[[true, true], [false, false], [true, false], [true]], 'Screenplay: unknown camera "robot" (known: auto, manual)']);
check('yerleşim: yeri yazılmayan iki ayaklılar 1,5 arayla; büyük hayvanların burnu değmez; yeri yazılan ve sahnede olmayan komşu itmez', [r.row, r.cows], [[[-1.5, 0, 1.5], [1, 0.75], [-0.75, 0.75]], true]);
check('sarılma: eldeki eşya iki yüzün önünde ve başların içinde durmaz', [...new Set(r.hug)], ['ok']);
check('hatalar: derlemede bulunanlar bütün sahnelerden birlikte listelenir, zincirleme yanlış sayılmaz', r.errors, [['Screenplay, step 1: rex already holds "ball" whe', 'Screenplay, step 4: "sit" takes a seat only for ', 'Screenplay, step 5: mia finds no door to open: o'], ['Screenplay (scene 1), step 1: rex does not hold ', 'Screenplay (scene 2), step 1: mia already holds '], ['Screenplay, step 1: mia already holds "cup"; put']]);
});

block('senaryo', 1, async () => {
// Yeri yazılmamış küçük eşya mutfakta masada başlar; oyuncular yine ortalanır; masası olmayan yerde eski dizilim sürer.
{ const r = await page.evaluate(async () => { const { compileScript } = await import('/src/kit/film.js'), at = (set, cast) => { const C = compileScript({ voices: false, music: false, set, cast, script: [{ for: 1 }] }); return Object.keys(cast).map((n) => C.actors[n].start.map((v) => +v.toFixed(2))); }, cast = { a: { kind: 'person' }, b: { kind: 'person' }, pasta: { kind: 'cake' } };
  return [at({ preset: 'home', room: 'kitchen' }, cast), at('meadow', cast), at({ preset: 'home', room: 'kitchen' }, { ...cast, pasta: { kind: 'cake', at: [2, 1] } })]; });
check('yerleşim: yeri yazılmamış pasta mutfakta masada durur', r, [[[-0.75, 0], [0.75, 0], [0.44, -0.66]], [[-1.5, 0], [0, 0], [1.5, 0]], [[-1.5, 0], [0, 0], [2, 1]]]); }
// Yazılmamış çekim: tek kişilik çekim sürerken başkası oynarsa kamera ona geçer; yazılmış grup çekimi ve o kişinin kendi işi kesme getirmez.
{ const r = await page.evaluate(async () => { const { compileScript } = await import('/src/kit/film.js'), base = { voices: false, music: false, cast: { a: { kind: 'kid' }, b: { kind: 'bird' }, c: { kind: 'robot' }, p: { kind: 'ball' } } };
  const cuts = (...script) => compileScript({ ...base, script }).shots.map((s) => (typeof s.spec === 'string' ? s.spec : s.spec.type));
  return [cuts({ shot: 'close:a', a: ['say', 'Hi.'] }, { b: ['say', 'Oh!'] }, { a: ['say', 'Yes.'] }), cuts({ shot: 'close:a', for: 1 }, { b: ['pat', 'a'] }, { c: 'cheer', b: 'cheer' }, { a: 'wave', b: 'wave', c: 'wave' }),
    cuts({ shot: 'medium:a', for: 1 }, { b: 'jump' }), cuts({ shot: 'close:a', for: 1 }, { a: 'wave', b: 'wave' }, { b: ['mood', 'happy'], for: 1 }), cuts({ shot: 'two:a,b', for: 1 }, { c: 'jump' }), cuts({ shot: 'close:a', for: 1 }, { title: 'End', b: 'wave' })]; });
check('çekim: yazılmayınca kamera oynayana geçer', r, [['close:a', 'close:b', 'close:a'], ['close:a', 'two:b,a', 'two:b,c', 'wide'], ['medium:a', 'full:b'], ['close:a'], ['two:a,b'], ['close:a', 'wide']]); }
// Masadan eşya alan, sırtı seyirciye kalmasın diye işi bitince çekimin kamerasına üç çeyrek açılır; yazılmış bakış, konuşma ve tek kişilik çekim bunu değiştirir.
{ const r = await page.evaluate(async () => { const { compileScript, poseOf } = await import('/src/kit/film.js'), yaw = (k, last, extra = {}, q = {}) => { const C = compileScript({ voices: false, music: false, cast: { a: { kind: 'person', at: [0, 0] }, p: { kind: 'apple', at: [0.15, -0.9] }, ...q.cast }, script: [{ shot: q.shot ?? 'full:a', a: ['pick', 'p'], ...extra }, ...[last].flat()] }), S = C.steps[k], y = (t) => { const v = poseOf(C, 'a', t).rotY; return Math.round(Math.abs(Math.atan2(Math.sin(v), Math.cos(v))) * 57.3); }; return [y(S.t0 ?? S.t) , y(lerp(S))]; }, lerp = (S) => S.t + (S.t1 - S.t) * 0.8;
  const eat = { a: ['eat', 'p'] }, back = (v) => v[1] > 110, open = (v) => v[1] > 20 && v[1] < 60;
  const put = yaw(2, [eat, { a: ['put', 'p'] }, { a: 'laugh', for: 2 }]), after = yaw(3, [eat, { a: ['put', 'p'] }, { a: 'laugh', for: 2 }]);
  return { eat: open(yaw(1, eat)), laugh: open(yaw(1, { a: 'laugh', for: 2 })), idle: open(yaw(1, { for: 2.5 })), put: put[1] > 90, after: open(after), close: back(yaw(1, eat, {}, { shot: 'medium:a' })), look: back(yaw(2, [{ a: ['look', [0, -3]] }, eat])), angled: yaw(1, eat, {}, { shot: { type: 'full', on: 'a', az: 150 } })[1] > 90, same: JSON.stringify(yaw(1, eat)) === JSON.stringify(yaw(1, eat)) }; });
check('sahne: eşya alan seyirciye açılır; koyarken geri döner; yazılmış bakış, tek kişilik çekim ve çekimin açısı gözetilir', r, { eat: true, laugh: true, idle: true, put: true, after: true, close: true, look: true, angled: true, same: true }); }
const sp = await page.evaluate(async () => (await import('/tests/screenplay.test.js')).run());
check('screenplay: çekimler adım sürelerinden türetilir', sp.shots.slice(0, 1), [['wide', 0, 3]]);
check('screenplay: yürüyüş kendi süresince sürer', sp.move, [[2, 3, [1.7, 0]]]);
check('screenplay: replik önceki adım bitince başlar', sp.lineStartsAfterWalk, true);
check('screenplay: altyazı konuşmacı etiketiyle üretilir', sp.subtitle, ['B', 'Hi!']);
check('screenplay: adım en uzun eylem kadar sürer', [sp.lastStep, sp.waveLongerThanJump, sp.durationMatches], [0.85, true, true]);
check('screenplay: adım sesleri yürüyüşten üretilir', sp.steps, 4); // kısa yürüyüş: üç adım ve ayağı yanına getiren kapanış adımı
check('screenplay: hatalar adım numarasıyla bildirilir', sp.errors, ['Screenplay, step 2: unknown action "fl', 'Screenplay, step 1: "bob" is neither a', 'Screenplay, step 1: unknown shot "dron', 'Screenplay, step 1: "hat" is not in th']);
check('screenplay: kapı açılır, çıkan görünmez olur, giren dışarıda başlar; kapısız sette açık hata; açık başlayan kapı, hayvan, eli kolda', sp.door, { start: [[1, 0], [0, 0], true, [[0, 0]]], grip: true, pets: ['Screenplay, step 1: rex is an animal and the door is', 'Screenplay, step 1: rex is an animal and cannot clos', 'Screenplay: set.door: unknown state "ajar" (known: o', 'Screenplay: set.door: this set has no door that open', 'Screenplay: set.door: this room has no "back" door ('], moves: [[0, 1], [1, 1], [1, 0]], sfx: ['door', 'door', 'shut'], vis: [[1, 0], [0, 1]], starts: [false, true], errors: ['Screenplay, step 1: a finds no door to open:', 'Screenplay, step 1: a finds no door to open:', 'Screenplay, step 1: door needs what to do: [', 'Screenplay, step 1: door: this room has no "', 'Screenplay, step 2: a is in the room; "enter', 'Screenplay, step 2: a went out of the door a'] });
check('screenplay: buzdolabı açılır ve kapanır, el kulpta kalır, içindeki eşya alınır; dolapsız yerde açık hata', sp.fridge, { moves: [1, 0], kind: 'fridge', sfx: ['fridge', 'shut'], order: true, grip: true, swings: true, pure: true, mirror: [false, true, false], errors: ['Screenplay, step 1: unknown thing to open "frige" for a (known: fridge)', 'Screenplay, step 1: open needs what to open: ["open", "fridge"] (known: fridge)', 'Screenplay, step 1: to open a door write ["door", "open"]', 'Screenplay, step 1: a finds no fridge to open: only these rooms of the "home" set have one: kitchen, e.g. "set": { "preset": "home", "room": "kitchen" }', 'Screenplay, step 1: a finds no fridge to open: only these rooms of the "home" set have one: kitchen, e.g. "set": { "preset": "home", "room": "kitchen" }', 'Screenplay, step 1: rex is an animal and cannot open the fridge (no hand for the handle); let a person do it', 'Screenplay, step 1: "cake" is in the fridge and the fridge is closed; open it first: "a": ["open", "fridge"]', 'Screenplay: cake starts in the fridge, but this set has none; only these rooms of the "home" set have one: kitchen'] });
check('screenplay: fırlatılan eşya uçar ve yakalanır', [sp.throwPath, sp.catcherHolds, sp.sits], [[['a', 0], ['b', 0.7]], ['ball'], [1]]);
const jsonFilm = await page.evaluate(async () => { const { compositions } = await import('/src/compositions/index.js'); return compositions.catch?.durationInFrames > 100; });
check('json: films/ klasöründeki senaryo kompozisyona dönüşür', jsonFilm, true);
check('screenplay: sahneler art arda dizilir', sp.scenes, [2, 0, 1.3, true, 'fade']);
check('screenplay: ikinci sahnenin replikleri kendi zamanında', sp.lineInSecondScene, true);
check('screenplay: eşya elde başlar, sonra bırakılır', sp.props, [true, ['a', null]]);
const G = sp.gaze;
check('gaze: önce baş döner, sınırı aşan açıyı gövde alır', G.split, [[0, 0.3], [0.88, 0.62], [-0.88, -0.62], [0, 0.62], [-3.042, -0.2]]);
check('gaze: muhatap önceki/sonraki konuşmacı, en yakın oyuncu, açıkça verilen ya da kamera', [G.pick, G.soloToCamera], [['b', 'a', 'c', 'camera'], 'camera']);
check('gaze: konuşan muhatabına, dinleyen konuşana bakar', G.addressees, [true, true, true, true]);
check('gaze: aynı adımdaki açık look otomatik bakışı ezer', G.explicitWins, true);
check('gaze: gizli oyuncu dinlemez, sonradan gelen konuşmaya katılır', [G.hiddenNotListening, G.lateArrival], [true, true]);
check('gaze: dönüşler yumuşak, baş sınırı aşılmaz', G.smooth, [true, true]);
console.log('    en büyük kare-arası dönüş (rad, 60 kare/sn):', G.jump.map((x) => +x.toFixed(3)).join(' @ '));
check('gaze: kameraya konuşan kamera kayarken onu izler', G.camErr, [0, 0, 0]);
check('gaze: "gaze": false kapatır; poz saf', [G.off, G.pure], [true, true]);
});

block('reklam', 1, async () => {
// Bozuk ya da görsel olmayan dosya: tarayıcının "Event" nesnesi değil, dosyanın adını söyleyen ileti (küçük dosyalar data: adresiyle gelir, ad ayrıca verilir).
const badPic = await page.evaluate(async () => { const { loadImage, loadPicture } = await import('/src/kit/devices.js'), why = (p) => p.then(() => 'loaded', (e) => e.message.split(':')[0]); return [await why(loadImage('data:image/png;base64,AAAA', '/films/assets/bad%20one.png?import')), await why(loadPicture('data:image/svg+xml;charset=utf-8,<svg', { name: 'logo.svg' }))]; });
check('reklam: okunamayan görsel dosyası adıyla söylenir', badPic, ['could not read the image "bad one.png"', 'could not read the image "logo.svg"']);
// Metinle tarif edilen biçim (shape.js → cli/shape.js): sunucu betiği katı modele çevirir; parçalar adlarıyla, ölçü metreyle gelir.
const shaped = await page.evaluate(async () => { const { loadShape } = await import('/src/kit/shape.js'), r3 = (v) => v.map((x) => +x.toFixed(3));
  const s = await loadShape('body = cyl(0.03, 0.1, z0=0) | mat("glass", transmission=0.9)\ncap = cyl(0.02, 0.02, z0=0.1) | mat("gold", metallic=1)');
  const mats = []; s.scene.traverse((o) => { if (o.isMesh) mats.push([o.material.name, +(o.material.transmission ?? 0).toFixed(1), o.material.metalness, !!o.geometry.attributes.normal]); });
  const bad = await loadShape('a = box(1,1,1) | bevell(top_rim, 0.1)').then(() => 'built', (e) => e.message);
  return { size: r3(s.size), parts: s.parts, mats, bad }; });
check('reklam: betikle tarif edilen biçim metre ölçüsünde, parça adları ve malzemeleriyle gelir', [shaped.size, shaped.parts, shaped.mats], [[0.06, 0.12, 0.06], ['body', 'cap'], [['glass', 0.9, 0, true], ['gold', 0, 1, true]]]);
check('reklam: kurulamayan betik satırını ve düzeltilmiş hâlini söyler', /^the shape did not build: line 1: .*bevell.*fix: a = box\(1,1,1\) \| bevel\(top_rim, 0\.1\)$/.test(shaped.bad), true);
// Aynı betik senaryoda eşyadır (kind: shape): metre 1,3 birime çevrilir, `height` boyu doğrudan verir; çizgi filmde düz boya, gerçekçi sette betiğin malzemesi.
const shapeProp = await page.evaluate(async () => { const { loadShape, createProp, SHAPE_METRE } = await import('/src/kit/index.js'), code = 'body = cyl(0.03, 0.1, z0=0.5, at=(2,0,0)) | mat("gold", color=(0.9,0.7,0.2), metallic=1)', r3 = (x) => +x.toFixed(3);
  const mat = (p) => { let m; p.root.traverse((o) => { if (o.isMesh && o.material.color) m ??= o.material; }); return m; }, THREE = await import('/node_modules/three/build/three.module.js');
  const a = createProp({ kind: 'shape', model: await loadShape(code) }), b = createProp({ kind: 'shape', style: 'real', height: 0.9, scale: 2, model: await loadShape(code) }), box = new THREE.Box3().setFromObject(a.root);
  const none = (() => { try { createProp({ kind: 'shape' }); return 'built'; } catch (e) { return e.message; } })();
  return { a: [r3(a.height / SHAPE_METRE), r3(a.size / SHAPE_METRE), r3(a.grip / a.height), a.isProp], seat: [r3(box.min.y), r3((box.min.x + box.max.x) / 2)], toon: [mat(a).isMeshToonMaterial === true, mat(a).color.getHexString() === mat(b).color.getHexString()], real: [r3(b.height), mat(b).metalness], none }; });
check('senaryo eşyası: betikten kurulan biçim metre ölçüsünde, tabanı yerde ve ekseni ortada', [shapeProp.a, shapeProp.seat], [[0.1, 0.06, 0.5, true], [0, 0]]);
check('senaryo eşyası: çizgi filmde düz boya (renk aynı), gerçekçi sette betiğin metali; height boyu verir', [shapeProp.toon, shapeProp.real, shapeProp.none], [[true, true], [1.8, 1], 'A "shape" prop needs its solid: pass model: await loadShape(script)']);
const pr = await page.evaluate(async () => (await import('/tests/promo.test.js')).run());
check('promo: şablon blokları üretir', pr.types, ['hero', 'feature', 'feature', 'cta']);
check('promo: bloklar vuruşa oturur ve art arda dizilir', [pr.onBeat, pr.contiguous], [true, true]);
check('promo: aynı içerik her formatta aynı sürede', [pr.sizes, pr.sameTiming], [[[1920, 1080], [1080, 1920]], true]);
check('promo: bilinmeyen şablon açık hata verir', pr.err, 'Promo: unknown template "nope"');
check('promo: bilinmeyen müzik tarzı bilinenleri sayarak hata verir', pr.vocab.slice(0, 2), Array(2).fill('Promo: unknown music style "jazz" (known: playful, gentle, upbeat, sad, tense, cinematic, lofi, corporate, electronic; or false for silence, or { "file": "<track in films/music/>" })'));
check('promo: eksik müzik dosyası, bilinmeyen şekil ailesi, yüzey ve format hata verir', pr.vocab.slice(2).map((m) => m.slice(0, 34)), ['Promo: films/music/no-such-track.m', 'Promo: unknown shape family "cubes', 'Promo: unknown shape finish "chrom', 'Promo: unknown format "tall" (know']);
check('promo: bilinen değerler ve tohum olarak yazı karakteri kabul edilir', pr.fine, ['', '', '', '', '', '']);
check('promo: fon süsü yalnız adıyla yazılır, bilinmeyen ad bilinenleri sayar', pr.styles, ['', '', true]);
const DV = pr.devices;
check('reklam: website-launch, saas-demo, app-launch ve changelog sahneleri; her formatta derlenir', [DV.types, DV.formats], [['hero,demo,demo,cta', 'hero,demo,demo,cta', 'hero,demo,cta', 'release,demo,demo,cta'], []]);
check('reklam: imleç yarım vuruşa oturur, her tıklama sıradaki ekranı açar', DV.clicks, [2, true, 2, true]);
check('reklam: aygıt sahnesi hataları sahneyi ve bilinenleri söyler', DV.errors, ["Promo, scene 1: \"zoom\" must be a part of ","Promo, scene 1: \"highlight\": true lifts the par","Promo, scene 1: unknown transition \"spin\" (","Promo, scene 1: \"cursor\" must be [x, y], ","Promo, scene 1: \"scroll\" must be a place","Promo, scene 1: \"screen\" is 9, but","Promo, scene 1: a \"demo\" scene shows your product on a device: add","Promo, scene 1: release needs a \"version\"","Promo, scene 1: \"badges\" must be a list o","Promo, scene 1: a \"splash\" scene cannot be shown with a lapt"]);
const N = pr.news;
check('reklam: unboxing, comparison ve price-drop sahneleri; her formatta derlenir', [N.types, N.formats], [['unbox,feature,feature,cta', 'versus,cta', 'price,cta'], true]);
check('reklam: kutu vuruşta açılır; etiketli özellik ürünü gösterir', N.unbox, [true, true, [0.5, 0.3], '01']);
check('reklam: karşılaştırma satırları varsayılanlarla dolar, adlar ve zamanlama vuruşta', N.versus, [[[true, false], ['5 min', '5 days'], [true, true]], 'X', 'Others Inc', true, true, true]);
check('reklam: fiyat rozeti iki fiyattan hesaplanır; çizgi, dönüş ve oturma vuruşta ve sırayla', N.price, ['-23%', true, true, '-25%', null, 'SAVE 4']);
check('reklam: yeni sahnelerin hataları sahne (ve satır) numarasıyla bildirilir', N.errors, ['Promo, scene 1: unbox needs a "product" to take out of the b', 'Promo, scene 1: "box" must be an object ', 'Promo: comparison needs "rows": a list o', 'Promo, scene 1, row 2: a row needs a "label", ', 'Promo, scene 1, row 2: "them" must be true, fa', 'Promo, scene 1: price needs "price", like "$', 'Promo, scene 1: "timer" must be a clock ', 'Promo, scene 1: a "callout" points at the product,', 'Promo, scene 1: "at" must be [x, y] on t', 'Promo, scene 2: unknown type "boom" (k']);
check('reklam: bilinmeyen brand.pattern, eksik logo ve karşılaştırma görseli derlemede hata verir', N.late, ['Promo: unknown brand.pattern "nope" (known: dots, ri', true, 'Promo: unknown brand.pattern "hero:nope" (kn', 'Promo: unknown pattern family "weave" ', 'Promo: unknown icon "not-an-icon" in', 'Promo: brand.pattern must be a pattern', 'Promo, brand: films/assets/no-logo.svg not found', 'Promo: "brand" must be an obje', 'Promo, scene 1: films/assets/nope-a.png not found']);
check('reklam: model adresi, olmayan ekran numarası ve geçersiz renkler derlemede hata verir', N.late2, ['Promo, product: a "model" product needs "url": the a', 'Promo, scene 2: "screen" is 5, but the phone has 2 screens (0 to 1; the first is 0)', 'Promo, scene 1: "screen" is 1.5, but the phone has 1 screen (o', 'Promo, brand: "colors.accent" must be a colour like "#ffd23f", got "yelow"', 'Promo, brand: "colors.bg" must be a colo', 'Promo, brand: "colors.bg" must be one co', 'Promo, product: "color" must be a colour lik', 'Promo, scene 1: "box.lid" must be a colour l', 'Promo, product, screen 1: "bg" must be a col']);
check('reklam: şablonun verdiği ekran numarası sığdırılır; CSS renk adları ve model adresi kabul edilir', N.late2Fine, ['', '0,1,1,1,0', '', '', '', '']);
check('reklam: bilinen desenler, tohum, false ve marka kiti kabul edilir', N.patternsFine, ['', '', '', '', '', '']);
const SG = pr.stage;
check('reklam: premium ışık sahnesinde açılış, kahraman, makro, özellik, sıçrama ve çağrı üretir; her formatta aynı sürede', [SG.types, SG.formats], ['reveal,hero,detail,detail,feature,splash,cta', true]);
check('reklam: sahne blokları ve damlanın düşüşü vuruşta; makro çekim yerini ve odağın başladığı yeri taşır', SG.timing, [true, true, true, 'cap', 'glass']);
check('reklam: "stage" seçenekleri, sahnede bilinen sahneler ve gerçek malzemeli ürünler kabul edilir', SG.fine, ['', '', '', '', '']);
check('reklam: ışık sahnesinin hataları sahne numarasıyla ve bilinenlerin listesiyle bildirilir', SG.errors, ['Promo, stage: unknown rig "softbx" (know', 'Promo, stage: unknown floor "ice" (known', 'Promo, stage: unknown field "lights" (allowe', 'Promo, scene 1: the stage needs a "product" ', 'Promo, scene 3: unknown part "lid" on a perfume (known: cap, label, liquid, glass, top, middle, ', 'Promo, scene 3: detail needs "',
  'Promo, scene 2: a "versus" scene cannot be shot on the sta', 'Promo, scene 2: a "splash" scene is shot on the st', 'Promo, scene 1: "at": "cap" names a plac', 'Promo, scene 7: a "spray" scene needs a product with an atomiser (flaco', 'Promo, scene 1: a "spray" scene needs a product with an atomiser (', 'Promo, product: "twist" must be a', 'Promo, product: "shade" must be a', 'Promo, product: "open" must be a', 'Promo, product: "steam" must be t', 'Promo, product: "cap" must be ', 'Promo, product: "ice" must be ', 'Promo, product: "fill" must be']);
check('reklam: püskürtme sahnesi vuruşta basar; yalnız püskürtme başlığı olan ürünle çekilir', pr.kinds.spray, ['reveal,hero,spray,cta', true, true, 'flacon']);
check('reklam: yeni ürün türlerinin bütün yerleri ve seçenekleri kabul edilir', [pr.kinds.parts, pr.kinds.options], [[], []]);
const ids = await page.evaluate(async () => Object.keys((await import('/src/compositions/index.js')).compositions));
check('reklam: yalın fiyat, pour, enter ve logo nesnesi derlenir; hatalar uygun sahneyi önerir', pr.ads3, [['price', '$4.50', null], 'reveal,hero,pour,cta', '', '', 'unknown enter "zoom"', 'fit "type": "stat"', 'unknown "logo.animate" "fly"', 'it needs "product": { "kind": "tumbler" }']);
check('promo: şablonlar ve format türevleri kayıtlı', ['product-launch', 'product-launch-reel', 'product-launch-square', 'reel', 'app-promo', 'sale', 'testimonial', 'event', 'event-wide'].every((i) => ids.includes(i)), true);
});

block('desen ve üreteçler', 2, async () => {
const pt = await page.evaluate(async () => (await import('/tests/patterns.test.js')).run());
check('desen: aileler dolu (41 üreteç, 87 hero, 16 geo, ikonlar, paletler)', pt.counts, [41, 87, 16, true, true]);
check('desen: her üreteç çizer; aynı tohum aynı pikseller, başka tohum başka desen', [pt.drawn, pt.same, pt.seedChanges], [true, true, true]);
check('desen: SVG ve ikon aileleri çizilir; sayı tohumu kararlı ve çeşitli', [pt.svgDrawn, pt.seedPick], [true, [true, true]]);
check('palet: ad, dizin ve renk dizisi çözülür', pt.palettes, ['chromotome:saami', true, 'wada:120', '#111111', true]);
check('design: tohum kararlı, tohumlar ayrışır, kadro sayısı kadar kıyafet', pt.design, [true, true, 5]);
check('design: film stüdyoyu odaya çevirir; elle verilen renk korunur', pt.filmDesign, ['studio', true, true, true, '#123456', true]);
check('karakter: tohum kararlı, tohumlar ayrışır, boy değişir', pt.variety, [true, true, true, true]);
check('dekor: dünya tohumu kararlı ve çeşitli; oda döşenir; hiçbir zemin ışıma eşiğini aşmaz', pt.worlds, [true, true, true, true, []]);
check('design: kimlik sahneler arasında sabit, görünüm değişir', pt.identity, [true, true]);
check('yazı: ad ve tohum çözülür, bütün yazı karakterleri yüklenir', pt.type, ['400 100px "Bebas Neue"', true, true, true, true]);
check('promo: design tohumu kararlı; renk, şekil ailesi ve film üretir', pt.promoDesign, [true, 2, true, true]);
check('promo: countdown, before-after ve logo-sting blokları ve hataları', pt.templates, ['countdown,hero,cta', 3, 'compare,cta', 'logo', true, 'Promo, scene 1: "count" must b', 'Promo, scene 1: compare needs ']);
check('reklam: carousel ve feature-tour sahneleri; tek sayfalı carousel ve bilinmeyen marka hata verir; marka kiti yüklenir', pt.ads, ['slide,slide,cta', 'step,step,step,cta', 'Promo: carousel needs "i', 'Promo: brand kit "nope" ', true]);
check('karakter: bilinmeyen aksesuar ve şapka hata verir; oyuncu taşınamaz; yiyecek yenir', pt.extras, ['Character: unknown accessory', 'Character: unknown hat "fez"', 'Screenplay, step 1: a cannot', true]);
check('senaryo: eksik hug/throw, bilinmeyen ifade ve çekim türü adımıyla bildirilir', pt.guards, ['Screenplay, step 1: hug need', 'Screenplay, step 1: throw ne', 'Screenplay, step 1: unknown ', 'Screenplay, step 1: unknown ']);
check('hikâye: anlatım, kart, üç havlama; bilinmeyen sahne müziği ve efekt hata verir', pt.story, [1, true, 1, 3, true, 'Screenplay, step 1: un']);
check('hayvan: tohum kararlı, köpek kediden uzun, tasarım postu değiştirmez, bilinmeyen tür hata verir', pt.quad, [true, true, true, true, 'Character: unknown species']);
check('şehir: yerleşim tohumla kararlı ve çeşitli; şimşek zarfı saf', pt.city, [true, true, true, true, 0, true]);
check('orman: yerleşim tohumla kararlı, alan içinde, açıklıkta ağaç yok', pt.forest, [true, true, true, true, true, true]);
check('okyanus: dalga tablosu tohumlu, örnekleme saf, normal birim', pt.ocean, [true, true, true, true, true]);
check('set: hava dört türde zamana bağlı ve saf; bilinmeyen tür hata verir', pt.weather, [[true, true, true, true], 'Set: unknown weather "frog'], );
check('set: kumsal kurulur, deniz zamana bağlı ve saf', pt.beach, [true, true, true]);
check('eylem: clap üç ses verir, fall boş tarafa düşer, şemsiye ve tabela eşyadır', pt.acts, [3, 'right', true]);
check('desen: bilinmeyen adlar açık hata verir', pt.errors, ['Unknown pattern "nope" (', 'Unknown pattern "hero:no', 'Unknown palette "nope" (', 'Unknown icon "not-an-ico']);
});

// Stüdyonun doğrudan düzenleme mantığı (src/studio/edits.js, json-tools.js): saf fonksiyonlar, DOM yok.
// Parçalı klip (loadClip parts): dosya kaynağın yalnız bazı kare aralıklarını tutar; seek kaynağın zamanını alır.
block('parçalı klip', 3, async () => {
  const dir = join(root, 'out', 'test-clip'), file = join(dir, 'parts.mp4');
  mkdirSync(dir, { recursive: true });
  // 12 kare, her biri tek gri düzey (Y = 16 + 18·n): okunan parlaklık dosyadaki kare numarasını verir. Kaynağın 10–15 ve 40–45. kareleri sayılır.
  const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:s=64x64:r=30', '-vf', "geq=lum='16+18*N':cb=128:cr=128", '-frames:v', '12', '-c:v', 'libx264', '-g', '1', '-pix_fmt', 'yuv420p', file]);
  check('parçalı klip: sınama dosyası üretildi', made.status, 0);
  const r = await page.evaluate(async () => {
    const { loadClip } = await import('/src/core/clip.js'), url = '/out/test-clip/parts.mp4';
    const clip = await loadClip(url, { parts: [[10, 15], [40, 45]] });
    const g = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
    const shown = async (n) => { await clip.seek((n + 0.5) / 30); g.drawImage(clip.video, 0, 0, 8, 8); return Math.round(g.getImageData(4, 4, 1, 1).data[1] / 20.96); };
    const seen = []; for (const n of [10, 12, 15, 40, 41, 45, 11]) seen.push(await shown(n));
    const whole = await loadClip(url);
    return {
      seen, has: [9, 10, 15, 16, 39, 40, 45, 46].map((n) => clip.has(n)), frameAt: [clip.frameAt(41.5 / 30), whole.frameAt(13.5 / 30), whole.has(999)],
      short: await loadClip(url, { parts: [[10, 15], [40, 50]] }).then(() => 'loaded', (e) => e.message.replace(/^.*parts\.mp4 /, '')),
    };
  });
  check('parçalı klip: seek kaynağın karesini dosyadaki yerinden getirir (iki parça, sıra dışı istek dahil)', r.seen, [0, 2, 5, 6, 7, 11, 1]);
  check('parçalı klip: has() parçaların uçlarında doğru', r.has, [false, true, true, false, false, true, true, false]);
  check('parçalı klip: frameAt kaynağın karesi; parçasız klipte döner ve her kare vardır', r.frameAt, [41, 1, true]);
  check('parçalı klip: dosya parçaların toplamı kadar değilse yüklenmez', r.short, 'holds 12 frames, its parts add up to 17');
  rmSync(dir, { recursive: true, force: true });
});

block('stüdyo', 1, async () => {
const sd = await page.evaluate(async () => (await import('/tests/studio.test.js')).run());
check('stüdyo: setProp var olan değeri yerinde değiştirir, yoksa nesnenin yazımıyla ekler', sd.setProp, [[11], '    { "shot": "wide", "title": "HI", "for": 3.5 },', '    { "b": "wave", "for": 1.2 },', '    "c": {|      "kind": "kid",|      "at": [1, 2]|    },', '{ "x": { "at": [0, 0] } }', '    {   "b": ["say", "Bye."], "gap": 0.25   }']);
check('stüdyo: moveItemTo öğeyi taşır, ayraçları ve geri kalan metni korur', sd.move, [[0, 2, 3, 4, 1], [4, 0, 1, 2, 3], [12, 13, 14, 15], '{ "a": ["say",', '{   "b": [', '    { "a": ["say", "Hello there!"] }', null, null, true]);
check('stüdyo: sürüklenen adımın sonu seçilen kareye oturur (for, gap, son adım); yalnızca o satır değişir', sd.landed, Array(9).fill(true));
check('stüdyo: adımın süresi, beklemesi ve sahne sonu payı ayrılır; en kısa değerler', [sd.timing, sd.mins, sd.tails], [[0.5, 0, false, true, 1.2, true, null], [true, true, true, true], [0, 0.3, 0.7, 2]]);
check('stüdyo: saniye aşağı, koordinat ızgaraya yuvarlanır; geçersiz hedef null döner', [sd.secs, sd.retimeBad], [['1.2', '1.234', '1.999', '0.3', '0', '2', 0, 1.3, 1.5, -1.9], [null, null, null]]);
check('stüdyo: adım sahne içinde yeni sırasına taşınır; bırakma sırası orta noktalara göre', sd.reorder, ['shot,b,a,a,b', 'step 4 moved to 2', [12, 13, 14], null, 0, 2, 3]);
check('stüdyo: oyuncunun yerini yürüyüş hedefi, sahnenin ya da kadronun "at" değeri belirler', sd.targets, ['cast:cast.a.at', 'cast:cast.a.at', 'walk:script.2.a.1.to@2', 'walk:script.2.a.1.to@2', 'cast:cast.b.at', null, 'run:scenes.0.script.0.a.1.to@0', 'scene:scenes.1.cast.a.at', null, 'cast:cast.a.at:shared', 'cast:cast.b.at:shared']);
check('stüdyo: yer değişikliği yalnızca o alanı yazar ("at" yoksa eklenir, "then" korunur)', sd.restage, [[3], '    "a": { "kind": "critter", "at": [-1.25, 0.5] },', 'a to [-1.25, 0.5]', [13], '    { "a":  ["walk", { "to": [2.4, -0.3], "then": "b" }], "gap": 0.5 },', '    "b": { "kind": "robot", "at": [3, 0] },', '    "c": {|      "kind": "kid",|      "at": [0, 1.1]|    },', true, null]);
check('stüdyo: geri alma yığını yazıyı birleştirir, hareketleri ayrı tutar, ileri dalı siler', sd.history, [5, true, false, 'X', null, 'abc!', 'drag', 'abc', 'a', null, false, 'abc', 'X', 'drag', true, false, 'abc', false, 3]);
});

// Aynı sayfada yeniden kurulum: ikinci kurulum ilkiyle aynı pikselleri vermeli (stüdyo kompozisyon değiştirirken
// sayfayı yenilemez). Taze bir sayfada yapılır: ilk tur sayfanın gerçekten ilk kurulumlarıdır; ikinci tur, araya başka
// filmler girdikten sonra onlarla karşılaştırılır. Kontur malzemesi önbelleği kurulumlar arasında paylaşılırken
// sayfadaki ilk kurulum sonrakilerden birkaç kenar pikselinde ayrışıyordu (issue #7).
block('yeniden kurulum', 106, async () => {
const page2 = await browser.newPage();
await page2.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
const remount = await page2.evaluate(async () => {
  const { compositions } = await import('/src/compositions/index.js');
  const { mount, renderAudio } = await import('/src/core/index.js');
  const heard = new Map(), sound = async (comp) => heard.get(comp) ?? heard.set(comp, await renderAudio(comp)).get(comp); // ses bir kez üretilir: sınanan görüntüdür
  // countdown: yazısı en yoğun reklam (dev rakamlar, başlık, düğme, kutu etiketi).
  const films = [['first-hello', [150, 300]], ['beach-day', [120, 500]], ['fetch', [250]], ['countdown', [45, 140, 250]]];
  const shots = async () => {
    const out = [];
    for (const [id, frames] of films) {
      const canvas = document.createElement('canvas');
      const inst = await mount(compositions[id], { canvas, scale: 0.25, sound });
      for (const f of frames) { await inst.prepareFrame(f); inst.renderFrame(f); out.push([`${id}:${f}`, canvas.toDataURL()]); }
      inst.dispose();
      inst.renderer.forceContextLoss();
    }
    return out;
  };
  const first = await shots(), second = await shots();
  return first.filter(([, url], i) => url !== second[i][1]).map(([name]) => name);
});
await page2.close();
check('film: aynı sayfada yeniden kurulum aynı pikselleri verir', remount, []);
}, { heavy: true });

// Reklam yazıları sayfa yüklemeleri arasında da aynı olmalı (issue #10): GPU hızlandırmalı 2B tuvalde yazı kenarları
// yüklemeden yüklemeye ±1 oynuyordu; promo() yazılarını yazılımsal çizer. Her tur taze bir sayfadır.
block('reklam yüklemeleri: countdown', 39, async () => {
const loads = await freshLoads(4, 'countdown', 0.5, stills, [45, 140, 250]);
check('reklam: aynı kare her sayfa yüklemesinde aynı pikselleri verir', [45, 140, 250].filter((_, i) => loads.some((l) => l[i] !== loads[0][i])), []);
}, { heavy: true });
// Yeni şablonlar da öyle: kutu (kapak açıldıktan sonra: ışık, konfeti, etiketler), tablo (kazanan öne çıkmış), fiyat (rakam oturmuş, saat işliyor).
block('reklam yüklemeleri: unboxing, comparison, price-drop', 99, async () => {
const adLoads = {};
// Her şablondan iki kare (aynı sayfa yüklemesinde, ucuz) ve kare olmayan bir format (geniş tablo: yerleşimi ayrıdır).
for (const [id, f] of [['unboxing', [70, 200]], ['comparison', [215, 100]], ['price-drop', [120, 60]], ['comparison-wide', [215]]]) {
  adLoads[id] = (await freshLoads(3, id, 0.5, stills, f)).map((l) => l.join('|'));
}
check('reklam: unboxing, comparison ve price-drop her sayfa yüklemesinde aynı pikselleri verir', Object.keys(adLoads).filter((id) => adLoads[id].some((u) => u !== adLoads[id][0])), []);
}, { heavy: true });
// Işık sahnesindeki reklam da öyle (cam, sıvı, ayna zemin, alan derinliği, yazı). Ucuz tutulur: çeyrek boy, iki kare (camın
// ardındaki etikete makro; sıçrama), üç yükleme. Yazılımsal GL'de sahne kendiliğinden taslak kaliteye iner.
block('reklam yüklemeleri: premium', 38, async () => {
  const stageLoads = await freshLoads(3, 'premium-square', 0.25, stills, [230, 290]);
  check('reklam: premium (ışık sahnesi) her sayfa yüklemesinde aynı pikselleri verir', [230, 290].filter((_, i) => stageLoads.some((l) => l[i] !== stageLoads[0][i])), []);
  check('reklam: premium kareleri boş değil ve birbirinden farklı', [stageLoads[0].every((u) => u.length > 5000), new Set(stageLoads[0]).size], [true, 2]);
}, { heavy: true });
// Yazı düzeni: 25 karakterin her birinde, üç formatın sütun genişliğinde üst satır, iki satırlık başlık ve gövde birbirine değmez.
block('reklam yazıları', 6, async () => {
  const r = await page.evaluate(async () => {
    const [{ layoutLines, bigLines, enterOf, ENTERS }, K, { textLetters, textPlane, inkOf }, { sharpness, judgeAd }] = await Promise.all([import('/src/kit/adtext.js'), import('/src/kit/index.js'), import('/src/core/index.js'), import('/src/kit/lint-ads.js')]);
    const bad = [];
    for (const name of K.TYPEFACE_NAMES) {
      const f = K.typeface(name); await K.loadTypeface(f);
      for (const [format, W] of [['wide', 1.42], ['reel', 0.97], ['square', 1.72]]) {
        const row = (text, size, kind, font) => ({ obj: (kind === 'letters' ? textLetters : textPlane)(text, { font: font(200), size, stable: true }), size, kind, gap: kind === 'letters' ? 0.1 : 0.4 });
        const els = [row('ŞIMDI QG', 0.05, 'plane', f.title), row('Ångström jigs', 0.2, 'letters', f.title), row('Quietly glyph', 0.2, 'letters', f.title), row('Paragraph gap', 0.06, 'plane', f.text)];
        layoutLines(els, W);
        els.forEach((e, i) => { const n = els[i + 1]; if (!n) return; const low = e.y - e.obj.userData.ink[1] * e.k, top = n.y + n.obj.userData.ink[0] * n.k; if (!(low - top > 0.004)) bad.push(`${name} ${format} ${i}: ${(low - top).toFixed(3)}`); });
      }
    }
    const F = '900 200px Inter', big = bigLines(['We race it'], { width: (t) => t.length * 0.6, ink: (t) => inkOf(t, F, 1), W: 1, H: 1.7 }), found = [];
    judgeAd([{ frame: 9, ad: { lines: [{ text: 'A', box: [0, 0, 1, 0.1] }, { text: 'B', box: [0, 0.09, 1, 0.3] }], over: [0.1], detail: { part: 'ice', ratio: 0.1 } } }, { frame: 12, ad: { lines: [], over: [], detail: null } }], (level, code) => found.push(code));
    const px = new Uint8Array(64 * 4).map((_, i) => (((i >> 2) + (i >> 5)) % 2 ? 255 : 0));
    return { bad, big: [big.L.length > 1, big.L.every((l) => l.text.length * 0.6 * l.size <= 1.0001)], found, sharp: [sharpness(px, 8, 8, [0, 0, 8, 8]) > 1, sharpness(new Uint8Array(256).fill(90), 8, 8, [0, 0, 8, 8]) < 1e-9],
      enter: [enterOf({ enter: 'type', design: 'x' }), enterOf({ template: 'premium' }), enterOf({ design: 'x' }) === enterOf({ design: 'x' }), new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((d) => enterOf({ design: d }))).size > 2, ENTERS.length] };
  });
  check('reklam: 25 yazı karakterinin hiçbirinde satırlar birbirine değmez (geniş, dik, kare)', r.bad, []);
  check('reklam: büyük dizgi dar kadrajda sözcükleri böler ve genişliği aşmaz', r.big, [true, true]);
  check('reklam: giriş biçimi yazılandan, tasarımdan ya da şablondan gelir', r.enter, ['type', 'wave', true, true, 11]);
  check('denetim: değen satırlar, bulanık detay ve logonun üstündeki süs bulunur', [r.found, r.sharp], [['lines-touch', 'detail-out-of-focus', 'shape-over-logo'], [true, true]]);
});
// Girişler ve logo zamanın saf işlevidir: kareler hangi sırayla çizilirse çizilsin aynı pikseller çıkar. İçeceğin rengi dosyadaki turuncudur.
block('reklam saflığı: girişler, logo, dökme', 54, async () => {
  const run = async (id, order) => { const [l] = await freshLoads(1, id, 0.25, stills, order); return l; };
  const a = await run('tiny-engines', [50, 5, 130, 190, 50, 5, 190]); check('reklam: girişler ve toplanan logo geriye sarınca aynı pikselleri verir', [a[0] === a[4], a[1] === a[5], a[3] === a[6]], [true, true, true]);
  const c = await run('cold-pour-square', [60, 160, 60]); check('reklam: dökme sahnesi geriye sarınca aynı pikselleri verir', c[0] === c[2], true);
  const rgb = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const g = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }).getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(i.width * 0.42, i.height * 0.78, i.width * 0.12, i.height * 0.04).data, m = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) for (let q = 0; q < 3; q++) m[q] += d[k + q] / (d.length / 4); return m; }, c[1]);
  check('reklam: ışık sahnesinde #ff6a24 turuncu çıkar (kırmızı değil)', [rgb[0] > 190, rgb[1] > 60 && rgb[1] < 150, rgb[2] < 100] , [true, true, true]);
}, { heavy: true });
// Aygıtlar: tarayıcı penceresi ve dizüstü; ekran görüntüsü, imleç, vurgu ve kayan sayfa. Çeyrek boy, iki yükleme.
block('reklam yüklemeleri: aygıtlar', 66, async () => {
  const bad = [];
  for (const [id, f] of [['website-launch', [190, 330]], ['saas-demo-square', [160, 420]]]) {
    const l = await freshLoads(2, id, 0.25, stills, f);
    f.forEach((n, i) => { if (l[0][i] !== l[1][i] || l[0][i].length < 5000) bad.push(`${id} ${n}`); });
  }
  check('reklam: aygıtlar her sayfa yüklemesinde aynı pikselleri verir', bad, []);
}, { heavy: true });
block('reklam yüklemeleri: ASLI', 20, async () => {
  // Kesme cam, etiket ve püskürtülen sis: iki yükleme yeter.
  const sprayLoads = await freshLoads(2, 'asli-square', 0.25, stills, [225, 285]);
  check('reklam: ASLI (kesme cam ve sis) her sayfa yüklemesinde aynı pikselleri verir', [225, 285].filter((_, i) => sprayLoads[0][i] !== sprayLoads[1][i]), []);
}, { heavy: true });

// Film ve gösteri yazıları da öyle. Kök neden: GPU hızlandırmalı 2B tuvalde büyük harfler (ölçüm: 160 piksel kararlı, 170 ve
// üstü değil; Skia bu boydan sonra harfi GPU'da yol olarak çizer) yüklemeden yüklemeye ±1-2 oynar. Başlıklar 200-240 piksel
// yazılır, sonra küçültülür: karede birkaç piksellik 1-2 LSB fark kalır. Yazı tuvalleri artık yazılımsal çizilir
// (core/text.js → context2d). Sekmeler bilerek birlikte açılır: fark en çok o zaman çıkar.
const tabs = async (rounds, n, url, fn, arg) => {
  const out = [];
  for (let r = 0; r < rounds; r++) out.push(...await Promise.all(Array.from({ length: n }, async () => {
    const p = await browser.newPage();
    try { await p.goto(url); return await p.evaluate(fn, arg); } finally { await p.close(); }
  })));
  return out;
};
const differing = (names, runs) => names.filter((_, i) => runs.some((r) => r[i] !== runs[0][i]));
// 1) Tuvalin kendisi: başlık (textPlane, textLetters), alt başlık, altyazı, tabela ve duygu balonu. Ucuzdur ve en duyarlısıdır
//    (düzeltmeden önce her çalıştırmada yakalıyordu).
block('yazı tuvalleri', 4, async () => {
const textNames = ['textPlane 240px', 'textPlane 80px', 'textLetters 240px', 'altyazı', 'tabela', 'duygu balonu'];
const textRuns = await tabs(2, 4, `http://127.0.0.1:${port}/render.html?comp=hello&scale=0.1`, async () => {
  await window.__vithree.ready;
  const { textPlane, textLetters, Subtitles, loadFont } = await import('/src/core/index.js');
  for (const w of ['900', '700']) await loadFont('Inter', (await import(`/node_modules/@fontsource/inter/files/inter-latin-${w}-normal.woff?url`)).default, { weight: w });
  const { createProp, emoteBubble } = await import('/src/kit/index.js');
  const url = (o) => o.material.map.image.toDataURL();
  const subs = new Subtitles([{ from: 0, to: 10, text: 'Got it!', speaker: 'PLUM' }]);
  subs.update({ frame: 3 });
  const maps = [];
  createProp({ kind: 'sign', text: 'ICE CREAM' }).root.traverse((o) => { if (o.material?.map?.image?.toDataURL) maps.push(o.material.map.image.toDataURL()); });
  const held = [];
  emoteBubble({ add: (o) => held.push(o) })({ char: '!', k: 1 }, 0, 1, 0);
  return [
    url(textPlane('OPEN WATER', { font: '900 240px Inter' })), url(textPlane('a film written as a JSON file', { font: '700 80px Inter' })),
    textLetters('CATCH!', { font: '900 240px Inter' }).children.map(url).join(), subs.canvas.toDataURL(), maps[0] ?? null, url(held[0]),
  ];
});
check('yazı: tuvaller her sayfa yüklemesinde aynı pikselleri verir (birlikte açılan sekmeler)', [differing(textNames, textRuns), textRuns[0].every((u) => typeof u === 'string' && u.length > 1000)], [[], true]);
});
// 2) Bütün kare: bir gösteri (başlığı textPlane) ve bir senaryo filmi (başlık harfleri, tabela, altyazı). Yazılımsal GL'de
//    (CI) sahneleri kurmak pahalıdır: orada yalnızca film, iki sekme ve küçük kare; asıl bekçi yukarıdaki tuval sınamasıdır.
block('film yüklemeleri: open-water, beach-day', 27, async () => {
for (const [id, frames] of [['open-water', [30, 100]], ['beach-day', [45, 490]]].slice(soft ? 1 : 0)) {
  const runs = await tabs(1, soft ? 2 : 4, `http://127.0.0.1:${port}/render.html?comp=${id}&scale=${soft ? 0.25 : 0.5}`, async (fr) => {
    await window.__vithree.ready;
    const out = [];
    for (const f of fr) out.push(await window.__vithree.still(f));
    return out;
  }, frames);
  check(`film: ${id} her sayfa yüklemesinde aynı pikselleri verir (birlikte açılan sekmeler)`, differing(frames, runs), []);
}
}, { heavy: true });

// Ses de saf olmalı: aynı girdi her render'da bit bit aynı PCM'i verir (kodlamadan önce özetlenir). Yankılı tarzlar üç kez üretilir: yankının
// eski geri besleme döngüsü render'ların yaklaşık üçte birinde 128 örnek kayıyordu (bkz. kit/sound.js: setTempo).
block('ses saflığı', 36, async () => {
const same = await page.evaluate(async () => {
  const { compositions } = await import('/src/compositions/index.js'), { renderAudio, encodeWav } = await import('/src/core/audio.js'), { film, createBand, autoScore, MUSIC_STYLES } = await import('/src/kit/index.js');
  const digest = async (comp) => { const { buffer } = await renderAudio(comp), raw = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer.getChannelData(0))), wav = new Uint8Array(await crypto.subtle.digest('SHA-256', encodeWav(buffer))); return [...raw, ...wav].join(); };
  const steady = async (comp, times) => { const first = await digest(comp); for (let i = 1; i < times; i++) if (await digest(comp) !== first) return false; return true; };
  const comp = (seconds, audio) => ({ id: 'x', fps: 30, durationInFrames: seconds * 30, bpm: 112, audio });
  const styles = {}; for (const style of MUSIC_STYLES) styles[style] = await steady(comp(4, (ctx) => { autoScore(createBand(ctx), { style, bpm: 112, duration: 4 }); }), ['playful', 'upbeat', 'corporate', 'electronic', 'lofi'].includes(style) ? 3 : 2);
  const effects = await steady(comp(4, (ctx) => { const band = createBand(ctx); Object.keys(band.sfx).forEach((n, i) => band.play(n, 0.1 + i * 0.15, { gain: 0.6 })); }), 2);
  const talk = film({ id: 'speech', music: 'corporate', cast: { a: { kind: 'kid' }, b: { kind: 'robot' } }, script: [{ narrate: 'Once upon a time…' }, { a: ['say', 'Did you hear that?'], sfx: 'whoosh' }, { b: ['say', 'Every single sample!'] }, { b: 'jump' }] });
  return { styles, effects, spoken: talk.screenplay.scenes[0].actors.a.lines.length, speech: await steady(talk, 2), recorded: await steady(compositions.catch, 2) };
});
check('ses: her müzik tarzı her render\'da bit bit aynı', Object.entries(same.styles).filter(([, ok]) => !ok).map(([k]) => k), []);
check('ses: dokuz tarz sınandı', Object.keys(same.styles).length, 9);
check('ses: bütün efektler bit bit aynı', same.effects, true);
check('ses: konuşmalı film (sentetik ses, anlatıcı, müzik, efekt) ve kayıtlı replikli film bit bit aynı', [same.spoken, same.speech, same.recorded], [1, true, true]);
});

// Bir dakikadan uzun filmde ölçüler render sırasında yazılır ve çalınınca sökülür (ctx.suspend): örnekler yine bit bit aynı olmalı.
block('ses saflığı: uzun film', 20, async () => {
const same = await page.evaluate(async () => {
  const { renderAudio } = await import('/src/core/audio.js'), { createBand, autoScore } = await import('/src/kit/index.js'), out = [];
  for (let i = 0; i < 2; i++) { const { buffer } = await renderAudio({ id: 'x', fps: 30, durationInFrames: 62 * 30, bpm: 112, audio: (ctx) => { autoScore(createBand(ctx), { style: 'lofi', bpm: 112, duration: 62 }); } }, { raw: true }); out.push(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer.getChannelData(0))).join()); }
  return out[0] === out[1];
});
check('ses: ölçü ölçü yazılan uzun müzik bit bit aynı', same, true);
}, { heavy: true });

// Paralel ses (core/audio.js: renderAudio): müzik, söz ve efekt ayrı bağlamlarda üretilip toplanır. Tek bağlamdaki sesle aynı olmalı
// (fark yalnız toplama sırasından: -120 dB'nin altı), elle kurulan ses ise eski yoldan bit bit aynı çıkmalı.
block('ses: paralel üretim tek bağlamla aynı', 20, async () => {
const r = await page.evaluate(async () => {
  const { renderAudio } = await import('/src/core/audio.js'), { loadComposition } = await import('/src/registry.js');
  const comp = (await loadComposition('catch')).comp, a = await renderAudio(comp, { serial: true }), b = await renderAudio(comp);
  const db = (a, b) => { let sq = 0, sig = 0; for (let c = 0; c < 2; c++) { const x = a.buffer.getChannelData(c), y = b.buffer.getChannelData(c); for (let i = 0; i < x.length; i++) { const d = x[i] - y[i]; sq += d * d; sig += x[i] * x[i]; } } return sq ? Math.round(10 * Math.log10(sq / sig)) : -999; };
  const raw = db(await renderAudio(comp, { serial: true, raw: true }), await renderAudio(comp, { raw: true }));
  const hand = { id: 'x', fps: 30, durationInFrames: 60, audio: (ctx) => { for (const f of [220, 330, 440]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = 0.1; o.connect(g).connect(ctx.destination); o.start(0); } } };
  const h1 = (await renderAudio(hand, { serial: true })).buffer.getChannelData(0), h2 = (await renderAudio(hand)).buffer.getChannelData(0);
  return { db: db(a, b), raw, split: [a.split, b.split, (await renderAudio(hand)).split], lines: a.lines.length === b.lines.length && a.files.length === b.files.length, hand: h1.every((v, i) => v === h2[i]) };
});
check('ses: paralel yol yalnız kitin kurduğu seste kullanılır (tek bağlam, kit, elle)', r.split, [false, true, false]);
// Fark işlemciye bağlı: ARM'de -134 dB (toplama sırası), x86'da ham seste de -94 dB ölçüldü; nedeni belirlenmedi. İkisi de 16 bitlik sesin
// gürültü tabanında ya da altında; eşik, duyulur bir ayrılığı (yanlış kurulmuş grafik) yakalayacak yerde durur.
check('ses: paralel yolun ham sesi tek bağlamla aynı (dB; -999: bit bit aynı)', r.raw < -85 ? 'ok' : r.raw, 'ok');
check('ses: paralel yolun bitmiş sesi tek bağlamdan duyulur biçimde ayrılmaz (dB)', r.db < -85 ? 'ok' : r.db, 'ok');
check('ses: paralel yolda replikler ve dosyalar aynı', r.lines, true);
check('ses: elle kurulan ses eski yoldan, bit bit aynı', r.hand, true);
const stuck = await page.evaluate(async () => {
  const { loadComposition } = await import('/src/registry.js'), { renderAudio } = await import('/src/core/audio.js');
  const comp = (await loadComposition('catch')).comp, out = [];
  globalThis.vithreeAudioLimit = 0.001; // hiçbir üretim bu sürede bitmez: takılan ses işleyicinin yerine geçer
  try { for (const o of [{}, { serial: true }]) out.push(await renderAudio(comp, o).then(() => 'bitti', (e) => /did not finish in 0 s \(waiting for /.test(e.message))); } finally { delete globalThis.vithreeAudioLimit; }
  out.push((await renderAudio(comp)).split);
  return out;
});
check('ses: bitmeyen üretim beklemez, açık hata verir; sonraki üretim sağlam', stuck, [true, true, true]);
}, { heavy: true });

// Kodlayıcıya giden yuv420p (core/readback.js) tuvalin piksellerinden ffmpeg'in formülüyle hesaplananla aynı mı (en çok 1 düzey)?
block('kare okuma', 1, async () => {
const r = await page.evaluate(async () => {
  const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { createReader } = await import('/src/core/readback.js');
  const W = 64, H = 36, renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), preserveDrawingBuffer: true }); renderer.setSize(W, H, false);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 v; void main() { gl_FragColor = vec4(v, fract(v.x * 7.0 + v.y * 5.0), 1.0); }' }));
  quad.frustumCulled = false; renderer.render(quad, new THREE.Camera());
  const gl = renderer.getContext(), rgba = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  const reader = createReader(renderer, W, H), yuv = (await reader.finish(reader.start())).slice(), px = (x, row) => { const i = ((H - 1 - row) * W + x) * 4; return [rgba[i], rgba[i + 1], rgba[i + 2]]; }, luma = ([R, G, B]) => 0.2126 * R + 0.7152 * G + 0.0722 * B;
  let worst = 0; const see = (i, v) => { worst = Math.max(worst, Math.abs(yuv[i] - v)); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) see(y * W + x, 16 + (219 / 255) * luma(px(x, y)));
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) {
    const c = [0, 1, 2].map((k) => (px(2 * x, 2 * y)[k] + px(2 * x + 1, 2 * y)[k] + px(2 * x, 2 * y + 1)[k] + px(2 * x + 1, 2 * y + 1)[k]) / 4), l = luma(c), i = W * H + (y * W) / 2 + x;
    see(i, 128 + ((224 / 255) * (c[2] - l)) / 1.8556); see(i + (W * H) / 4, 128 + ((224 / 255) * (c[0] - l)) / 1.5748);
  }
  const odd = createReader(renderer, W - 2, H).format; renderer.dispose();
  return { format: reader.format, bytes: yuv.length === W * H * 1.5, close: worst < 1, odd };
});
check('okuma: yuv420p düzlemleri üstten alta, BT.709 sınırlı aralık; 4\'ün katı olmayan genişlik RGBA', [r.format, r.bytes, r.close, r.odd], ['yuv420p', true, true, 'rgba']);
});

// Beceriler: "skills" alanı her senaryoya takılır; kareler sıradan bağımsızdır, zamanı gelmemiş beceri görüntüyü değiştirmez, yanlış ad açık hatadır.
block('beceriler', 20, async () => {
  const r = await page.evaluate(async () => {
    const { film } = await import('/src/kit/film.js'), { mount } = await import('/src/core/runtime.js'), { createReader } = await import('/src/core/readback.js');
    const spec = (skills) => ({ id: 'sk', size: [160, 90], set: 'studio', cast: { bolt: { kind: 'robot', at: [-1, 0] }, ball: { kind: 'ball', at: [1, 0.6] } }, script: [{ shot: 'wide', for: 1 }, { mark: 'go', for: 6 }], ...(skills && { skills }) });
    const shoot = async (skills, frames) => { const inst = await mount(film(spec(skills)), { canvas: document.createElement('canvas') }), reader = createReader(inst.renderer, inst.width, inst.height, { alpha: false }), out = []; for (const f of frames) { inst.renderFrame(f); out.push((await reader.finish(reader.start())).slice()); } inst.dispose(); return out; };
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) n++; return n / a.length; }, bad = (s) => { try { film(spec(s)); return ''; } catch (e) { return e.message; } };
    const all = await shoot('all', [50, 20, 50]), late = await shoot({ planarReflection: { from: 'go' }, lighting: { rig: 'neon', from: 'go' } }, [15, 60]), none = await shoot(null, [15, 60]);
    const dry = (await shoot({ rain: { amount: 0.0001 } }, [40]))[0], wet = await shoot({ rain: { density: 3 } }, [40, 55]), wetLong = await shoot({ rain: { density: 3 } }, [156, 170]), half = (a, b, top) => { const n = a.length / 2; let s = 0; for (let i = top ? 0 : n; i < (top ? n : 2 * n); i++) if (Math.abs(a[i] - b[i]) > 3) s++; return s / n; };
    const spread = [...wet, ...wetLong].map((w) => [half(w, dry, true), half(w, dry, false)]);
    const one = async (k, v, frames = [40]) => { const a = await shoot({ [k]: v }, frames), b = none40[frames.join()] ??= await shoot(null, frames); return diff(a.at(-1), b.at(-1)); }, none40 = {};
    const fresh = {}; for (const [k, v, f] of [['fire', { at: [0, 0.8] }], ['lightning', { every: 2 }, [27]], ['aurora', true], ['snowCover', 1], ['caustics', 1], ['subsurface', { tint: '#ff3010' }], ['handheld', 'chase'], ['filmLook', 'vhs'], ['stylize', 'ink'], ['stylize', 'watercolor']]) fresh[`${k} ${typeof v === 'string' ? v : ''}`.trim()] = await one(k, v, f);
    { const lamp = { dynamicLight: { count: 4, radius: 1.4 } }, a = await shoot({ ...lamp, lensFlare: 1 }, [40]), b = await shoot(lamp, [40]); fresh.lensFlare = diff(a[0], b[0]); }
    // Kürkün altı: güneşin değmediği çene altındaki kıllar simsiyah değildir (ekranda çenenin altı / başın tepesi, parlaklık oranı).
    let belly; { const inst = await mount(film({ id: 'fur', size: [480, 270], music: false, voices: false, set: 'studio', skills: { furShells: { on: ['a', 'b'] } }, cast: { a: { kind: 'dog', style: 'toon', at: [-0.8, 0], facing: 1.1 }, b: { kind: 'animal', species: 'sheep', style: 'toon', at: [1, 0], facing: -0.8 } }, script: [{ shot: 'full', for: 1 }] }), { canvas: document.createElement('canvas') }), reader = createReader(inst.renderer, inst.width, inst.height, { alpha: false }); let sum = 0; for (const f of [10, 20, 28]) { /* hayvan dururken de başını oynatır: üç anın ortalaması */ inst.renderFrame(f); const px = (await reader.finish(reader.start())).slice(), mean = (x, y, w, h) => { let v = 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) v += px[j * inst.width + i] - 16; /* yuv420p: ilk düzlem parlaklıktır */ return v / (w * h); }; sum += mean(168, 145, 16, 8) / mean(140, 65, 40, 20); } belly = +(sum / 3).toFixed(3); inst.dispose(); }
    return { belly, fresh, spread, same: diff(all[0], all[2]), all: diff(all[2], (await shoot(null, [50]))[0]), before: diff(late[0], none[0]), after: diff(late[1], none[1]), bad: [bad({ blom: 1 }), bad({ rain: { from: 'nope' } }), bad({ materials: { on: { bal: 'gold' } } })] };
  });
  check('beceriler: kare, önce hangi karenin çizildiğine bakmaz', r.same < 0.001, true);
  check('beceriler: "all" görüntüyü değiştirir', r.all > 0.5, true);
  check('beceriler: "from" gelmeden görüntü aynıdır, gelince değişir', [r.before < 0.02, r.after > 0.15], [true, true]);
  check('beceriler: yağmur her anda karenin üst ve alt yarısına düşer', r.spread.every((p) => p.every((v) => v > 0.01)), true);
  check('beceriler: doğa olayları ve çizim biçimleri görüntüye işler', Object.entries(r.fresh).filter(([, v]) => !(v > 0.004)).map(([k, v]) => `${k}: ${v}`), []);
  // Ölçülen: düzeltmeyle kartta 0,374, yazılımsal GL'de 0,315; düzeltmesiz 0,250 ve 0,182. Sınır her birinde ikisinin ortasıdır.
  check(`beceriler: kürkün altı siyah değildir (çene altı / başın tepesi ${r.belly})`, r.belly > (process.env.VITHREE_GL === 'software' ? 0.25 : 0.31), true);
  check('beceriler: yanlış ad, işaret ve hedef açık hatadır', r.bad.map((m) => /did you mean "bloom"|no step has "mark": "nope"|did you mean "ball"/.test(m)), [true, true, true]);
});

// Saydam arka plan (kompozisyonda alpha: true): tuval ön çarpımlı RGBA tutar, okuyucu düz alfalı ve üstten alta verir; Stage hattı
// (bloom, rötuş, çıkış eğrisi) saydamlığı taşır. Dosyada: webm (VP9) ve mov (ProRes 4444) alfa düzlemiyle yazılır, mp4 açık hatadır.
block('saydam arka plan', 26, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { mount } = await import('/src/core/runtime.js'), { createReader } = await import('/src/core/readback.js'), { Stage } = await import('/src/core/stage.js');
    const W = 64, H = 36, shape = { width: W, height: H, fps: 30, durationInFrames: 4 };
    const things = () => {
      const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 10); camera.position.z = 5;
      const solid = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: '#ff0000' })); solid.position.set(-4, 1, 0); // sol üst: yukarıdan aşağı okunduğunu da sınar
      const half = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: '#00ff00', transparent: true, opacity: 0.5 })); half.position.set(4, -1, 0);
      const full = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: '#00ff00' })); // aynı yeşilin mat hali: yarı saydam olanın rengi bununla aynı çıkmalı
      scene.add(solid, half, full); return { scene, camera };
    };
    const shoot = async (comp) => {
      const inst = await mount(comp, { canvas: document.createElement('canvas') }), reader = createReader(inst.renderer, inst.width, inst.height, { alpha: inst.alpha });
      inst.renderFrame(2); const px = (await reader.finish(reader.start())).slice(), at = (x, y) => [...px.slice((y * W + x) * 4, (y * W + x) * 4 + 4)];
      const out = { format: reader.format, bytes: px.length, corner: at(1, 1), solid: at(16, 8), under: at(16, 30), half: at(48, 26), full: at(32, 18), alpha: inst.alpha }; inst.dispose(); return out;
    };
    const plain = await shoot({ id: 'a', ...shape, alpha: true, setup({ renderer }) { const { scene, camera } = things(); return { render() { renderer.render(scene, camera); } }; } });
    const staged = await shoot({ id: 'b', ...shape, alpha: true, setup({ renderer, width, height }) {
      const stage = new Stage({ renderer, width, height, bloom: { strength: 0 } }), { scene, camera } = things(); stage.add({ scene, camera, update() {} }, { from: 0, duration: 4 });
      return { render(ctx) { stage.fx.vignette = 0; stage.fx.grain = 0; stage.fx.aberration = 0; stage.render(ctx); } };
    } });
    const opaque = await shoot({ id: 'c', ...shape, setup({ renderer }) { const { scene, camera } = things(); return { render() { renderer.render(scene, camera); } }; } });
    return { plain, staged, opaque: [opaque.format, opaque.alpha] };
  });
  const near = (a, b, tol = 3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
  check('saydam: okuyucu düz alfalı RGBA verir, üstten alta; boş yer tam saydam, yarı saydam yüzeyin rengi tam', [r.plain.format, r.plain.bytes, r.plain.corner, near(r.plain.solid, [255, 0, 0, 255]), r.plain.under, near(r.plain.half, [0, 255, 0, 128])], ['rgba', 64 * 36 * 4, [0, 0, 0, 0], true, [0, 0, 0, 0], true]);
  check('saydam: Stage hattı saydamlığı taşır; yarı saydam yüzeyin rengi mat halininkiyle aynıdır (ton eğrisi kenarı açmaz)', [r.staged.corner[3], r.staged.solid[3], r.staged.under[3], Math.abs(r.staged.half[3] - 128) <= 3, near(r.staged.half.slice(0, 3), r.staged.full.slice(0, 3), 4), r.staged.full[3]], [0, 255, 0, true, true, 255]);
  check('saydam: alpha istemeyen kompozisyon eskisi gibi yuv420p okunur', r.opaque, ['yuv420p', false]);
  const dir = scratchProject('alpha');
  try {
    mkdirSync(join(dir, 'compositions'));
    writeFileSync(join(dir, 'compositions', 'glass.js'), `import * as THREE from 'three';\nimport { defineComposition } from 'vithree';\nexport default defineComposition({ id: 'glass', width: 64, height: 36, fps: 30, durationInFrames: 4, alpha: true,\n  setup({ renderer }) { const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 10); camera.position.z = 5;\n    const half = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: '#00ff00', transparent: true, opacity: 0.5 })); half.position.set(4, -1, 0); scene.add(half);\n    return { render() { renderer.render(scene, camera); } }; } });\n`);
    const run = (...args) => { const x = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), ...args], { encoding: 'utf8', timeout: 240000, killSignal: 'SIGKILL', env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache') } }); return { code: x.status, text: `${x.stdout}${x.stderr}` }; };
    const probe = (file) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt:stream_tags=alpha_mode', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim();
    /* video dosyasında renk matrisi açıkça verilir: eski ffmpeg (5.x) söylenmezse BT.601 sayar ve yeşil (20, 255, 8) okunur */
    const pixel = (file, x, y, ...dec) => { const raw = spawnSync('ffmpeg', ['-v', 'error', ...dec, '-i', file, '-frames:v', '1', '-vf', `${/\.png$/.test(file) ? '' : 'scale=in_color_matrix=bt709:in_range=tv,'}format=rgba`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 }).stdout; return [...raw.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)]; };
    const web = run('render', 'glass'), mov = run('render', 'glass', '--as', 'mov', '--motion-blur', '2'), mp4 = run('render', 'glass', '--as', 'mp4');
    const W = join(dir, 'out', 'glass.webm'), M = join(dir, 'out', 'glass.mov');
    check('saydam: adı verilmeyen çıktı webm (VP9, alfa düzlemli); mov ProRes 4444; mp4 nedenini söyleyen hata', [web.code, probe(W), mov.code, probe(M).replace(/p1[02]le/, 'p10le'), mp4.code, /transparent background and mp4 cannot hold one: use --as webm/.test(mp4.text)], [0, 'vp9,yuv420p,1', 0, 'prores,yuva444p10le', 1, true]);
    check('saydam: dosyalarda boş yer saydam, yarı saydam yüzey düz alfalı (webm; mov, hareket bulanıklığıyla)', [pixel(W, 1, 1, '-c:v', 'libvpx-vp9')[3], near(pixel(W, 48, 26, '-c:v', 'libvpx-vp9'), [0, 255, 0, 128], 6), pixel(M, 1, 1)[3], near(pixel(M, 48, 26), [0, 255, 0, 128], 6)], [0, true, 0, true]);
    // Reklamda "background": "transparent": fon düzlemi yoktur, ürün ve yazılar saydam zeminde kalır; ışık sahnesiyle birlikte ve başka bir değerle hatadır.
    const ad = { template: 'product-launch', background: 'transparent', brand: { name: 'Fizz' }, headline: 'Taste the sun', product: { kind: 'can' } };
    mkdirSync(join(dir, 'films')); writeFileSync(join(dir, 'films', 'ad.json'), JSON.stringify(ad));
    const shot = run('still', 'ad', '--frame', '45', '--scale', '0.1', '--out', 'out/ad.png'); // png: alfa kanalı dosyada
    const A = join(dir, 'out', 'ad.png'), raw = spawnSync('ffmpeg', ['-v', 'error', '-i', A, '-vf', 'format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 }).stdout; let solid = 0; for (let i = 3; i < raw.length; i += 4) if (raw[i] === 255) solid++;
    const said = await page.evaluate(async (ad) => { const { promo } = await import('/src/kit/promo.js'), why = (more) => { try { promo({ id: 'x', ...ad, ...more }); return 'accepted'; } catch (e) { return e.message; } }; return [why({ stage: true }), why({ background: 'blue' }), promo({ id: 'y', ...ad }).alpha]; }, ad);
    // Senaryoda: set yoktur (stüdyo ışığı, gölgeyi tutan zemin); stüdyodan başka bir setle birlikte hatadır.
    const play = await page.evaluate(async () => {
      const { film } = await import('/src/kit/film.js'), { mount } = await import('/src/core/runtime.js'), { createReader } = await import('/src/core/readback.js');
      const spec = { id: 'clear', background: 'transparent', size: [320, 180], cast: { mia: { kind: 'critter', at: [0, 0] } }, script: [{ shot: 'wide', mia: 'wave', for: 1 }] }, why = (more) => { try { film({ ...spec, ...more }); return 'accepted'; } catch (e) { return e.message; } };
      const inst = await mount(film(spec), { canvas: document.createElement('canvas'), sound: async () => null }), reader = createReader(inst.renderer, inst.width, inst.height, { alpha: inst.alpha });
      await inst.prepareFrame(20); inst.renderFrame(20); const px = (await reader.finish(reader.start())).slice(); let solid = 0, soft = 0; for (let i = 3; i < px.length; i += 4) { if (px[i] === 255) solid++; else if (px[i] > 40 && px[i] < 140) soft++; }
      inst.dispose(); return [inst.alpha, px[3], solid > 300, soft > 20, why({ set: 'meadow' }), why({ set: 'studio' }), why({ background: 'green' })];
    });
    check('saydam: senaryoda "background": "transparent" seti çıkarır; oyuncu mat, gölgesi yarı saydam, boş yer saydam; başka setle açık hata', [...play.slice(0, 4), /leaves the set out, and this film has "set": "meadow"/.test(play[4]), play[5], /the only value is "transparent"/.test(play[6])], [true, 0, true, true, true, 'accepted', true]);
    check('saydam: reklamda "background": "transparent" fonu çıkarır, ürün ve yazı kalır; ışık sahnesiyle ve başka değerle açık hata', [shot.code, raw[3], solid > 200 && solid < raw.length / 8, /a light stage has a floor and a backdrop/.test(said[0]), /the only value is "transparent"/.test(said[1]), said[2]], [0, 0, true, true, true, true]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Renk ayarı (fx.grade): mat (alfasız) kompozisyonda gerçekten uygulanır. three.js bağlamı her zaman alfa ile açtığı için Stage saydamlığı bağlamdan
// okurken her filmi saydam sanıyor, renk ayarını hiç uygulamıyordu. `rich`: gölge koyulaşır, renk doyar, renk tonu kaymaz, beyaz ve parlak uç yerinde kalır.
block('renk ayarı', 2, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { mount } = await import('/src/core/runtime.js'), { Stage, gradeOptions } = await import('/src/core/stage.js');
    const W = 64, H = 36, shape = { width: W, height: H, fps: 30, durationInFrames: 4 }, tones = ['#080808', '#3a3a3a', '#ffffff', '#c9a48e', '#7f9fc4', '#ff2020', '#e8e8e8', '#101c30', '#d8742c'];
    const shoot = async (grade, alpha = false) => {
      let seen = null;
      const inst = await mount({ id: `g${grade}${alpha}`, ...shape, ...(alpha && { alpha: true }), setup({ renderer, width, height }) {
        const stage = new Stage({ renderer, width, height, bloom: { strength: 0 } }), scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 10); camera.position.z = 5; seen = stage.alpha;
        tones.forEach((c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 9), new THREE.MeshBasicMaterial({ color: c })); m.position.x = -7 + 1.75 * i; scene.add(m); });
        stage.add({ scene, camera, update() {} }, { from: 0, duration: 4 });
        return { render(ctx) { Object.assign(stage.fx, { vignette: 0, grain: 0, aberration: 0, grade: gradeOptions(grade) }); stage.render(ctx); } };
      } }), gl = inst.renderer.getContext(), px = new Uint8Array(W * H * 4);
      inst.renderFrame(2); inst.renderer.setRenderTarget(null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); const out = tones.map((_, i) => [...px.slice((18 * W + 4 + 7 * i) * 4, (18 * W + 4 + 7 * i) * 4 + 3)]); inst.dispose(); return { out, seen };
    };
    return { nat: await shoot('natural'), rich: await shoot('rich'), vivid: await shoot('vivid'), clear: (await shoot('rich', true)).seen };
  });
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], sat = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(1, Math.max(...c)), hue = (c) => { const [r, g, b] = c, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b) || 1; return mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; };
  const N = r.nat.out, R = r.rich.out, V = r.vivid.out;
  check('renk ayarı: mat kompozisyonda Stage saydam değildir, alpha: true olanda saydamdır', [r.nat.seen, r.rich.seen, r.clear], [false, false, true]);
  check('renk ayarı: rich gölgeyi koyulaştırır (vivid daha çok), beyaz ve açık gri yerinde kalır', [lum(R[1]) < lum(N[1]) - 2, lum(R[7]) < lum(N[7]) - 1, lum(V[7]) < lum(R[7]), Math.abs(lum(R[2]) - lum(N[2])) <= 6, Math.abs(lum(R[6]) - lum(N[6])) <= 8, R[2].every((v) => v < 250) || N[2].some((v) => v >= 250)], [true, true, true, true, true, true]);
  check('renk ayarı: rich soluk rengi doyurur (ten, mavi), vivid daha çok; renk tonu kaymaz; zaten doygun turuncu ve kırmızı daha da doymaz, tavana yapışmaz', [sat(R[3]) > sat(N[3]) + 0.02, sat(R[4]) > sat(N[4]) + 0.02, sat(V[4]) > sat(R[4]), Math.abs(hue(R[3]) - hue(N[3])) < 0.12, Math.abs(hue(R[4]) - hue(N[4])) < 0.12, R[5][0] <= N[5][0] + 6, sat(R[8]) <= sat(N[8]) + 0.02], [true, true, true, true, true, true, true]);
  check('renk ayarı: eğri tekdüzedir (koyudan açığa sıra bozulmaz)', [lum(R[0]) < lum(R[1]), lum(R[1]) < lum(R[6]), lum(R[6]) < lum(R[2])], [true, true, true]);
});

// Odada oyuncunun ışığı (interior.js → fillKey, lampSoft, soft; worlds.js → yönlü dolgu): yumuşak ana ışık kaynağın yanında, kameranın 29°–52° açığında durur;
// kamera nereye giderse gitsin yüzün bir yanı aydınlık kalır. Akşam ve gece oran belirgin, gündüz düzdür; lambanın ve güneşin dizi her saatte tanımlıdır.
block('oda ışığı', 4, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { createHome } = await import('/src/kit/interior.js');
    const out = { ratio: {}, soft: {}, lamp: {}, bad: [] }, cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100), dir = new THREE.Vector3(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    for (const time of ['morning', 'day', 'evening', 'night']) {
      const w = createHome({ room: 'living', seed: 3, time, quality: 'draft' }, { width: 320, height: 180 });
      out.ratio[time] = w.fillKey; out.soft[time] = w.soft ? w.soft.length : 0; out.lamp[time] = w.lampSoft ? w.lampSoft.length : 0;
      for (const dist of [1.5, 7]) for (let i = 0; i < 12; i++) {
        const az = (i / 12) * Math.PI * 2 + 0.13, f = [0.4, 0, 0.3]; cam.position.set(f[0] + Math.sin(az) * dist, 1.5, f[2] + Math.cos(az) * dist); cam.lookAt(f[0], 1.4, f[2]); cam.updateMatrixWorld();
        dir.set(0, 0, 0); w.update(0, cam, { focus: f, fillDir: dir });
        const key = w.sun.position.clone().sub(w.sun.target.position), off = wrap(Math.atan2(dir.x, dir.z) - az), src = wrap(Math.atan2(key.x, key.z) - az);
        if (Math.abs(dir.length() - 1) > 1e-6 || dir.y > 0.56 + 1e-6 || Math.abs(off) < 0.5 - 1e-6 || Math.abs(off) > 0.9 + 1e-6 || (Math.abs(src) > 1e-3 && Math.abs(Math.abs(src) - Math.PI) > 1e-3 && Math.sign(off) !== Math.sign(src))) out.bad.push(`${time} ${dist} ${i}: ${off.toFixed(2)} / ${src.toFixed(2)} / y ${dir.y.toFixed(2)}`);
      }
      w.dispose?.();
    }
    return out;
  });
  check('oda ışığı: yumuşak ana ışık her kamerada kaynağın yanında, eksenden 29°–52° açıkta ve alçakta', r.bad, []);
  check('oda ışığı: oran akşam ve gece belirgin, sabah ve gündüz düz; hepsi 1\'den büyük', [r.ratio.evening > r.ratio.day, r.ratio.night > r.ratio.morning, Object.values(r.ratio).every((v) => v > 1)], [true, true, true]);
  check('oda ışığı: güneşli saatlerin hepsinde güneşin dizi, lambalı odada lambanın dizi tanımlı', [r.soft.morning, r.soft.day, r.soft.evening, r.lamp.night, r.lamp.evening], [4, 4, 4, 3, 3]);
  // Gölgelendirici: lamba döngüsüne diz ve sarma girer; yönlü ışığın yaması onunla birlikte çalışır.
  const g = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js');
    const canvas = document.createElement('canvas'), inst = await mount(film({ id: 'lamba', music: false, voices: false, size: [320, 180], set: { preset: 'home', room: 'living', seed: 3, time: 'evening', quality: 'draft' }, cast: { b: { kind: 'ball', at: [0, 0.5] } }, script: [{ shot: { type: 'wide', on: ['b'], zoom: 2 }, for: 1 }] }), { canvas });
    await inst.prepareFrame(12); inst.renderFrame(12);
    const progs = inst.renderer.info.programs.map((p) => p.cacheKey).filter((k) => k.includes('vithree-actor')), gl = inst.renderer.getContext(), ok = inst.renderer.info.programs.every((p) => gl.getProgramParameter(p.program, gl.LINK_STATUS));
    const out = { n: progs.length, lamp: progs.filter((k) => k.includes('|lamp')).length, sun: progs.filter((k) => k.includes('|sun0k')).length, ok };
    inst.dispose(); inst.renderer.forceContextLoss(); return out;
  });
  check('oda ışığı: oyuncu malzemeleri lamba ve güneş yamasıyla derlenir, hiçbir program bağlanmadan kalmaz', [g.n > 0, g.lamp === g.n || g.lamp > 0, g.sun > 0, g.ok], [true, true, true, true]);
});

// Ayın yeri çekime göre seçilir; kameranın dışına çıktığı duvarın ardında oda sürer.
block('ay ve odanın ucu', 3, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { createSet } = await import('/src/kit/sets.js'), { createHome } = await import('/src/kit/interior.js');
    const cam = (x, y, z, tx, ty, fov = 34) => { const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 1000); c.position.set(x, y, z); c.lookAt(tx, ty, 0); c.updateMatrixWorld(); return c; }, band = [-0.5, 0.55, 0.5, 0.85], cut = [], title = [], halo = []; let inside = 0;
    for (const seed of ['plum', 'cobalt', 'harbour', 'moss', 'ember', 'fern', 'dune', 'slate']) for (const c of [cam(0, 2.6, 10, 0, 1.1), cam(3, 1.6, 7, 0, 1.2)]) {
      const set = createSet({ preset: 'world', seed, time: 'night' }, { aspect: 16 / 9 }), at = set.moonFor([c], [band]), again = set.moonFor([c], [band]), D = 89, p = new THREE.Vector3(Math.sin(at[0]) * Math.cos(at[1]), Math.sin(at[1]), -Math.cos(at[0]) * Math.cos(at[1])).multiplyScalar(D);
      const v = p.clone().applyMatrix4(c.matrixWorldInverse), ry = (3.6 * at[2] / -v.z) * c.projectionMatrix.elements[5], rx = ry / c.aspect; v.applyMatrix4(c.projectionMatrix); const out = Math.abs(v.x) > 1 + rx || Math.abs(v.y) > 1 + ry, whole = Math.abs(v.x) < 1 - rx && Math.abs(v.y) < 1 - ry;
      if (!(out || whole) || at.join() !== again.join()) cut.push(seed); if (whole && v.x > band[0] - rx && v.x < band[2] + rx && v.y > band[1] - ry && v.y < band[3] + ry) title.push(seed); if (whole) inside++; if (!(at[2] >= 0.48 && at[2] <= 1) || (whole && v.y + 1.37 * ry > 1)) halo.push(seed);
    }
    const w = createHome({ room: 'living', seed: 3, time: 'evening', quality: 'draft' }, { width: 320, height: 180 }), seen = () => { const L = []; w.scene.traverse((o) => { if (o.visible && / beyond /.test(o.name)) L.push(o.name); }); return L.sort(); }, S = w.size, go = (x, z) => { const c = cam(x, 1.5, z, 0, 1.2); w.update(0, c, { focus: [0, 0, 0] }); return seen(); };
    return { cut, title, halo, inside, room: [go(0, S.zf - 2), go(0, S.zf + 2), go(0, S.zf - 2)] };
  });
  check('ay: bütünüyle kadrajda ya da bütünüyle dışındadır, başlığa değmez, sonucu saftır', [r.cut, r.title, r.inside > 3], [[], [], true]);
  check('ay: iç halesi üst kenarda kesilmez (yer yoksa ay küçülür, en çok yarı boya)', r.halo, []);
  check('oda: kamera ön duvarın dışındayken yan duvarlar ve tavan sürer, içerideyken çizilmez', r.room, [[], ['room ceil beyond front', 'room left beyond front', 'room right beyond front'], []]);
});

// Taslak filmin son hâlini göstermelidir: parlamanın yarıçapı pikselle ölçülüdür ve yarım boyda iki kat genişlerdi (sulu boyanın parlak kâğıdı bütün resmi yıkıyordu).
block('taslak ile tam boy aynı aydınlıkta', 12, async () => {
  const r = await page.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), C = film({ id: 'taslak', music: false, voices: false, size: [1280, 720], set: 'meadow', skills: { stylize: { style: 'watercolor' } }, cast: { b: { kind: 'ball', at: [0, 0.5] } }, script: [{ shot: 'wide', for: 1 }] });
    const mean = async (scale) => { const canvas = document.createElement('canvas'), inst = await mount(C, { canvas, scale }); await inst.prepareFrame(20); inst.renderFrame(20); const c = new OffscreenCanvas(160, 90).getContext('2d'); c.drawImage(canvas, 0, 0, 160, 90); const d = c.getImageData(0, 0, 160, 90).data; let s = 0; for (let i = 0; i < d.length; i++) if (i % 4 < 3) s += d[i]; const w = canvas.width; inst.dispose(); inst.renderer.forceContextLoss(); return [w, s / (160 * 90 * 3)]; };
    const a = await mean(1), b = await mean(0.5); return [a[0], b[0], +(b[1] - a[1]).toFixed(2), a[1] > 60];
  });
  check(`taslak: yarım boy kare tam boydakiyle aynı aydınlıktadır (255 üstünden fark ${r[2]}, en çok 4)`, [r[0], r[1], Math.abs(r[2]) <= 4, r[3]], [1280, 640, true, true]);
});

// Sayı olmayan piksel: kartta 0 çıkan normalize(0) yazılımsal GL'de NaN'dır; bir tek piksel parlama ve ortam ışığıyla bütün kareye yayılır. Ölçü bozuk bir gölgelendiricide
// sınanır, sonra ortam küpü çıkaran her yol (beceri, oda, ışın izleme) çizilir. Işın izlenen camın silueti eksi binlerce değer veriyordu: ham görüntünün tabanı da sorulur.
block('sayı olmayan piksel', 30, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { brokenPixels, countBroken } = await import('/src/core/finite.js'), out = {};
    const base = { music: false, voices: false, size: [320, 180] }, films = {
      parlak: { set: 'studio', skills: { materials: { on: { b: 'gold' } }, proceduralTexture: 'tiles', environmentMap: { sky: 'dusk', visible: true } }, cast: { b: { kind: 'ball', at: [0, 0.5] } } },
      oda: { set: { preset: 'home', room: 'living', seed: 3, time: 'day', quality: 'draft' }, cast: { b: { kind: 'ball', at: [0, 0.5] } } },
      cam: { set: 'studio', skills: { rayTracing: { balls: [{ at: [0, 1.6], r: 0.8 }, { at: [1.5, 1.2], r: 0.5 }] } }, size: [640, 360], cast: { b: { kind: 'ball', at: [0, 0.5] } } } };
    for (const [n, f] of Object.entries(films)) {
      const inst = await mount(film({ ...base, id: n, ...f, script: [{ shot: 'wide', for: 1 }] }), { canvas: document.createElement('canvas') }), R = inst.renderer; await inst.prepareFrame(15); inst.renderFrame(15);
      const rt = R.vithreeStage.rtA, half = new Uint16Array(rt.width * rt.height * 4); R.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, half); let low = 0; for (let i = 0; i < half.length; i++) if (i % 4 < 3) low = Math.min(low, THREE.DataUtils.fromHalfFloat(half[i]));
      out[n] = [brokenPixels(R), low > -2];
      if (n === 'parlak') { // ölçünün kendisi: yarısı 0/0 olan bir hedef
        const t = new THREE.WebGLRenderTarget(8, 4, { type: THREE.HalfFloatType }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { z: { value: 0 } }, vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }', fragmentShader: 'uniform float z; void main() { gl_FragColor = vec4(gl_FragCoord.x < 4.0 ? 1.0 / z : 0.5); }' }));
        R.setRenderTarget(t); R.render(q, new THREE.Camera()); R.setRenderTarget(null); out.olcu = [countBroken(R, t.texture), countBroken(R, null)];
        // Sayım GPU'da yapılır (16 × 16'lık hücreler): kenarda yarım kalan hücreler de sayılır. Hedefin okunuşu gl.readPixels'le aynı baytları verir.
        const { readNow } = await import('/src/core/readback.js'), odd = new THREE.WebGLRenderTarget(37, 21, { type: THREE.HalfFloatType }), bytes = new THREE.WebGLRenderTarget(37, 21), gl = R.getContext(), A = new Uint8Array(37 * 21 * 4), B = new Uint8Array(37 * 21 * 4);
        q.material = new THREE.ShaderMaterial({ uniforms: { z: { value: 0 } }, vertexShader: q.material.vertexShader, fragmentShader: 'uniform float z; void main() { vec2 p = floor(gl_FragCoord.xy); gl_FragColor = vec4(p / 40.0, mod(p.x * 7.0 + p.y * 3.0, 11.0) / 11.0, 1.0); if (mod(p.x + p.y * 2.0, 5.0) < 0.5) gl_FragColor.g = 1.0 / z; }' });
        R.setRenderTarget(odd); R.render(q, new THREE.Camera()); R.setRenderTarget(null); let want = 0; for (let y = 0; y < 21; y++) for (let x = 0; x < 37; x++) want += (x + y * 2) % 5 === 0 ? 1 : 0;
        q.material.uniforms.z.value = 1; R.setRenderTarget(bytes); R.render(q, new THREE.Camera()); R.setRenderTarget(bytes); gl.readPixels(0, 0, 37, 21, gl.RGBA, gl.UNSIGNED_BYTE, A); readNow(gl, 37, 21, B); R.setRenderTarget(null);
        out.hucre = [countBroken(R, odd.texture) === want, A.some(Boolean) && A.every((v, i) => v === B[i])];
        // Camın yansıtma payı her açıda 0 ile 1 arasındadır; siluette aradeğerlenen normal yüzünden açı eksiye de düşer.
        const { createRayTracer } = await import('/src/kit/skills/raytrace.js'), fres = createRayTracer({ cube: 8 }).material().fragmentShader.match(/float fres\(.*/)[0], wide = new THREE.WebGLRenderTarget(64, 2, { type: THREE.HalfFloatType }), px = new Uint16Array(512);
        q.material = new THREE.ShaderMaterial({ vertexShader: q.material.vertexShader, fragmentShader: `${fres} void main() { gl_FragColor = vec4(fres(gl_FragCoord.x / 32.0 - 1.0, gl_FragCoord.y < 1.0 ? 1.5 : 1.0 / 1.5)); }` });
        R.setRenderTarget(wide); R.render(q, new THREE.Camera()); R.readRenderTargetPixels(wide, 0, 0, 64, 2, px); R.setRenderTarget(null); const v = [...px].map(THREE.DataUtils.fromHalfFloat); out.pay = Math.min(...v) >= 0 && Math.max(...v) <= 1;
      }
      inst.dispose(); R.forceContextLoss();
    }
    return out;
  });
  const clean = [{ picture: 0, light: 0 }, true];
  check('bozuk piksel ölçüsü: sonsuz yazan yarıyı sayar, dokusuz sorulunca null verir', r.olcu, [16, null]);
  check('bozuk piksel ölçüsü: yarım hücreler de sayılır; okuma readPixels ile aynı baytları verir', r.hucre, [true, true]);
  check('ışın izleme: camın yansıtma payı ters açıda da 0 ile 1 arasında kalır', r.pay, true);
  check('parlak malzeme, oda ve ışın izlenen cam: görüntüde ve ortam ışığında sayı olmayan piksel yok, hiçbir ışık eksi değil', [r.parlak, r.oda, r.cam], [clean, clean, clean]);
});

// Serpilen ağaçlar (instancing) setin dilini konuşur: çizgi film çayırında cel malzeme, gövde ve o yerin yeşili; gündüz kara lekeler gibi durmaz, kullanıcının rengi geçerlidir.
block('serpilen ağaçlar', 2, async () => {
  const r = await page.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), out = {};
    const run = async (set, instancing) => { const inst = await mount(film({ id: 'w', music: false, voices: false, size: [320, 180], set, ...(instancing && { skills: { instancing } }), cast: { a: { kind: 'kid', at: [-6, 2] } }, script: [{ shot: 'wide', for: 1 }] }), { canvas: document.createElement('canvas') }), R = inst.renderer; await inst.prepareFrame(20); inst.renderFrame(20);
      const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(R.domElement, 0, 0); const px = x.getImageData(0, 0, 320, 180).data; let wood = null; R.vithreeStage._active.a.scene.scene.traverse((o) => { if (o.userData.skillPart === 'instancing' || (o.isInstancedMesh && o.count === 300 && !o.userData.isOutline)) wood ??= o; });
      const info = wood && [!!wood.material.isMeshToonMaterial, wood.children.length]; inst.dispose(); R.forceContextLoss(); return { px, info }; };
    for (const set of ['meadow', 'night']) { const A = await run(set, null), B = await run(set, { count: 300 }); let n = 0, s = 0, dark = 0; for (let i = 0; i < A.px.length; i += 4) { const d = Math.abs(A.px[i] - B.px[i]) + Math.abs(A.px[i + 1] - B.px[i + 1]) + Math.abs(A.px[i + 2] - B.px[i + 2]); if (d < 24) continue; const l = (B.px[i] + B.px[i + 1] + B.px[i + 2]) / 3; n++; s += l; if (l < 40) dark++; } out[set] = { info: B.info, n, mean: s / n, dark: dark / n }; }
    return out;
  });
  check('serpilen ağaçlar: çayırda cel malzeme, gövde ve kontur; ortalama parlak, kara piksel az', [r.meadow.info, r.meadow.n > 800, r.meadow.mean > 90, r.meadow.dark < 0.12], [[true, 2], true, true, true]);
});

// Pencerenin ardındaki ağaç: taç, havada asılı birkaç iri parça değil, dolu bir kümedir. Yalnız yapraklar çizilir; tacın ortasındaki dairede yaprakla örtülü pay ölçülür.
block('pencere bahçesi', 2, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { outsideMesh } = await import('/src/kit/interior-outside.js'), N = 160, R = new THREE.WebGLRenderer({ preserveDrawingBuffer: true }), out = []; R.setSize(N, N, false); R.setClearColor('#000000');
    for (const view of ['garden', 'street']) for (const draft of [false, true]) {
      const mesh = outsideMesh({ S: { hx: 4, zb: -3, zf: 3 }, view, time: 'day', wx: null, seed: 4, sides: [{ side: 'back', u: 0 }], panes: [{ p: [-20, -5, -3], U: [1, 0, 0], V: [0, 1, 0], n: [0, 0, 1], w: 40, h: 20 }], dir: [0.3, 0.7, 0.5], draft }), g = mesh.geometry, I = g.index.array, M = g.attributes.aMat.array, P = g.attributes.position.array, leaf = []; let x = 0, y = 0, n = 0;
      const near = view === 'garden' ? -7.2 : -12.9; for (let i = 0; i < I.length; i += 3) if (Math.round(M[I[i] * 4]) === 10) { leaf.push(I[i], I[i + 1], I[i + 2]); const [a, b, c] = P.subarray(I[i] * 3, I[i] * 3 + 3); if (b > 2.2 && Math.abs(c - near) < 2 && (view === 'garden' || Math.abs(a - 1.2) < 2.2)) { x += a; y += b; n++; } }
      g.setIndex(leaf); const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(114 / (2.3 - near), 1, 0.1, 100); scene.add(mesh); cam.position.set(x / n, y / n, 2.3); R.setRenderTarget(null); R.render(scene, cam); const gl = R.getContext(), px = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let on = 0, all = 0, green = 0; for (let j = 0; j < N * N; j++) { if (Math.hypot(j % N - N / 2, Math.floor(j / N) - N / 2) > N * 0.45) continue; all++; const [a, b, c] = px.subarray(j * 4, j * 4 + 3); if (a + b + c) { on++; if (b > a && b > c) green++; } } out.push([Math.round(100 * on / all), on ? Math.round(100 * green / on) : 0]); g.dispose(); }
    const err = R.getContext().getError(); R.dispose(); R.forceContextLoss(); return [out, err];
  });
  check('pencere: bahçede ve sokakta ağacın tacı dolu ve yeşildir, kırık parçalar gibi durmaz', [r[0].map(([on, green]) => on > 70 && green > 80), r[1]], [[true, true, true, true], 0]);
});

// Kartın reddettiği çizim: güneşsiz odada pencerenin ardı hiç çizilmiyordu (yüklenmemiş gölge dokusu). Her hava ve saatte kartın hatası sorulur.
block('reddedilen çizim', 8, async () => {
  const r = await page.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), out = {};
    for (const [n, set] of Object.entries({ day: { preset: 'home', time: 'day' }, rain: { preset: 'home', time: 'day', weather: 'rain' }, snow: { preset: 'home', room: 'cafe', time: 'evening', weather: 'snow' }, night: { preset: 'home', room: 'kitchen', time: 'night' }, street: { preset: 'street', time: 'evening', weather: 'rain' } })) {
      const inst = await mount(film({ id: 'red', music: false, voices: false, size: [320, 180], set: { ...set, quality: 'draft' }, cast: { a: { kind: 'kid' } }, script: [{ shot: 'wide', for: 1 }] }), { canvas: document.createElement('canvas') }), gl = inst.renderer.getContext();
      while (gl.getError()); let bad = 0; for (const f of [12, 24]) { await inst.prepareFrame(f); inst.renderFrame(f); while (gl.getError()) bad++; }
      out[n] = bad; inst.dispose(); gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return out;
  });
  check('pencerenin ardı her hava ve saatte çizilir: kart hiçbir çizimi reddetmez', r, { day: 0, rain: 0, snow: 0, night: 0, street: 0 });
});

// Yüzün ışığı, çizilen karede ölçülür (yakın çekim; baş kutusu lint'in ölçtüğüdür): iki yanağın parlaklık oranı (aydınlık / gölge) saate göre bir bandın içinde kalır.
// Oda ışığı sessizce düzleşirse (1'e inerse) ya da sertleşirse (yarım yüz kararırsa) burada görünür. Ormanda sisin yakın alanı (fog.near) ön planın siyahını korur.
block('yüz ışığı', 4, async () => {
  const r = await page.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js'), out = { cheek: {}, tone: {} };
    const lin = (v) => (v / 255) ** 2.2, lum = (p, k) => 0.2126 * lin(p[k]) + 0.7152 * lin(p[k + 1]) + 0.0722 * lin(p[k + 2]);
    const shoot = async (set, cast, script, f, fn) => {
      const inst = await mount(film({ id: 'yuz', music: false, voices: false, size: [640, 360], set, cast, script }), { canvas: document.createElement('canvas') }), probe = createProbe(inst), W = inst.width, H = inst.height;
      const F = await probe.frame(f, { subjects: Object.keys(cast) }), px = new Uint8Array(W * H * 4); await inst.prepareFrame(f); inst.renderFrame(f); inst.readPixels(px);
      const v = fn(F, px, W, H); probe.dispose(); inst.dispose(); inst.renderer.forceContextLoss(); return v;
    };
    const who = { kind: 'person', age: 'adult', sex: 'male', skin: '#d9a47e', hair: { style: 'buzz', color: '#2a1d14' }, at: [0.4, 0.5] };
    // Yanaklar: baş kutusunun eninin %28'i ve %72'si, boyunun alttan %36'sı (gözün altı, burnun yanı); kutunun eninin %10'u kadar bir karenin ortalaması.
    const cheeks = (F, px, W, H) => {
      const b = F.actors.a?.headBox; if (!b) return null;
      const at = (u) => { const cx = (b[0] + (b[2] - b[0]) * u) * W, cy = (b[1] + (b[3] - b[1]) * 0.36) * H, n = Math.max(2, Math.round((b[2] - b[0]) * W * 0.05)); let s = 0, c = 0, R = 0, G = 0; for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { const k = ((Math.round(cy) + y) * W + Math.round(cx) + x) * 4; s += lum(px, k); R += px[k]; G += px[k + 1]; c++; } return [s / c, R / Math.max(1, G)]; };
      const L = at(0.28), R = at(0.72); return [+(Math.max(L[0], R[0]) / Math.max(1e-4, Math.min(L[0], R[0]))).toFixed(2), +Math.max(L[1], R[1]).toFixed(2), +Math.max(L[0], R[0]).toFixed(3)];
    };
    const close = [{ shot: 'close:a', for: 1.5 }];
    for (const time of ['morning', 'day', 'evening', 'night']) out.cheek[time] = await shoot({ preset: 'home', room: 'living', seed: 3, time, quality: 'draft' }, { a: who }, close, 24, cheeks);
    for (const room of ['kitchen', 'library']) out.cheek[room] = await shoot({ preset: 'home', room, seed: 3, time: 'night', quality: 'draft' }, { a: who }, close, 24, cheeks);
    out.cheek.dusk = await shoot({ preset: 'forest', seed: 'moss', time: 'dusk', quality: 'draft' }, { a: who }, close, 24, cheeks);
    out.cheek.rain = await shoot({ preset: 'street', time: 'day', weather: 'rain', quality: 'draft' }, { a: who }, close, 24, cheeks);
    out.cheek.streetEvening = await shoot({ preset: 'street', time: 'evening', quality: 'draft' }, { a: who }, close, 24, cheeks);
    // Sisin yakın alanı: aynı ormanda yakın 0 (eski kural) ile 14 m; ölçü, karenin alt üçte birindeki (ön plan) en koyu %5'in parlaklığı ile üst yarının ortalaması.
    const air = (F, px, W, H) => { const lo = [], hi = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x += 2) { const l = lum(px, (y * W + x) * 4); if (y < H / 3) lo.push(l); else if (y > H / 2) hi.push(l); } lo.sort((a, b) => a - b); return [lo[Math.floor(lo.length * 0.05)], hi.reduce((a, b) => a + b, 0) / hi.length]; };
    const wood = (near) => shoot({ preset: 'forest', seed: 'moss', time: 'dawn', quality: 'draft', ...(near != null && { fog: { near } }) }, { b: { kind: 'ball', at: [0, 0.5] } }, [{ shot: 'wide', for: 1 }], 15, air);
    out.fog = { film: await wood(null), zero: await wood(0), far: await wood(14) };
    return out;
  });
  const C = r.cheek, within = (v, lo, hi) => !!v && v[0] >= lo && v[0] <= hi;
  // Bantlar: odada sabah ve gündüz 1,2–3,0 · akşam 1,4–3,2 · gece 1,25–3,2 (mutfak, kütüphane: 1,15–3,2); ormanda alacakaranlık 1,3–4,0; yağmurlu sokak 1,0–1,6.
  check('yüz ışığı: odada iki yanağın oranı her saatte bandın içinde (düz değil, yarım yüz karanlık değil)', [within(C.morning, 1.2, 3.0), within(C.day, 1.2, 3.0), within(C.evening, 1.4, 3.2), within(C.night, 1.25, 3.2), within(C.kitchen, 1.15, 3.2), within(C.library, 1.15, 3.2)], [true, true, true, true, true, true], JSON.stringify(C));
  check('yüz ışığı: dışarıda alçak güneş belirgin, kapalı hava düze yakın', [within(C.dusk, 1.3, 4.0), within(C.rain, 1.0, 1.6), C.rain[0] < C.dusk[0]], [true, true, true], JSON.stringify([C.dusk, C.rain, C.streetEvening]));
  check('yüz ışığı: ten ışığın rengine kapılmaz (aydınlık yanakta kırmızı / yeşil 1,3–1,85; lamba, akşam güneşi, ay)', Object.entries(C).filter(([, v]) => !v || v[1] < 1.3 || v[1] > 1.85).map(([k, v]) => `${k}: ${v?.[1]}`), []);
  check('sisin yakın alanı: film ormanında 14 m (ön planın en koyu %5\'i, yakın alansız sisin %90\'ından koyu); yazılmayınca da aynı', [r.fog.far[0] < 0.9 * r.fog.zero[0], r.fog.film[0] === r.fog.far[0], r.fog.film[1] === r.fog.far[1]], [true, true, true], JSON.stringify(r.fog));
});

// Belirlenimcilik: aynı kare iki kez (arada başka kare çizilerek) aynı pikselleri vermeli.
block('aynı kare', 1, async () => {
const same = await page.evaluate(async () => {
  await window.__vithree.ready;
  const a = await window.__vithree.still(40);
  await window.__vithree.still(7);
  return a === (await window.__vithree.still(40));
});
check('render: aynı kare → aynı pikseller', same, true);
});

// ───────────────────────── Seyirci oyuncuyu görür: grup çekiminde kamera (film kurulur, çekimlerin kamerası okunur) ─────────────────────────
block('seyirci kamerası', 4, async () => {
  const r = await page.evaluate(async () => {
    const { film } = await import('/src/kit/film.js'), { mount } = await import('/src/core/runtime.js'), out = {};
    const make = async (o, size = [360, 640]) => { const F = film({ id: 'seyirci', music: false, voices: false, size, set: 'meadow', ...o }), i = await mount(F, { canvas: document.createElement('canvas') }); return { C: F.screenplay.scenes[0], done: () => i.dispose() }; };
    // Koşup giden köpek: kameranın hızı kareden kareye ne kadar değişiyor (uzaklığa oranla, yüzde).
    const jerk = async (size) => { const { C, done } = await make({ cast: { mia: { kind: 'kid', at: [-1, 0] }, rex: { kind: 'dog', at: [0.6, 0.4] } }, script: [{ shot: 'two:mia,rex', for: 1 }, { rex: ['run', { to: [3.5, 0.6] }] }, { for: 1 }, { rex: ['run', { to: [-3, 1] }] }, { for: 1 }] }, size); let worst = 0;
      C.shots.forEach((s, k) => { const c = []; for (let f = Math.ceil(s.t * 30); f < s.t1 * 30 - 1e-6; f++) { const q = C.probe.at(k, f / 30); c.push([...q.position.toArray(), q.userData.focus]); } for (let i = 2; i < c.length - 1; i++) worst = Math.max(worst, Math.hypot(...[0, 1, 2].map((j) => c[i + 1][j] - 2 * c[i][j] + c[i - 1][j])) / c[i][3] * 100); }); done(); return worst; };
    out.jerk = [await jerk([360, 640]), await jerk([640, 360])];
    // Dikey genel çekim: dört kişi de (koşan da) kadrajda, önlerinde setin ağacı yok. Tek başına oynayan alınır: `full` duran bir kalabalıkta genişlemez.
    const four = { a: { kind: 'robot', at: [-3, 0] }, b: { kind: 'critter', at: [-1, 0.6] }, c: { kind: 'kid', at: [1, 0] }, d: { kind: 'dog', at: [3, 0.6] } }, { poseOf } = await import('/src/kit/film.js');
    const px = (C, k, t, n, h) => { const q = C.probe.at(k, t), P = poseOf(C, n, t); q.updateMatrixWorld(); return q.position.clone().set(P.x, h * C.heights[n], P.z).project(q); };
    { const { C, done } = await make({ set: 'night', cast: four, script: [{ shot: 'wide', for: 1.5 }, { shot: 'full', d: ['run', { to: [-3.5, 1.4] }] }, { shot: 'full', a: 'cheer', for: 1.5 }] });
      out.crowd = [0, 1].map((k) => { const s = C.shots[k]; return s.frame.on.length === 4 && [0.15, 0.5, 0.85].every((u) => Object.keys(four).every((n) => { const t = s.t + (s.t1 - s.t) * u; return Math.abs(px(C, k, t, n, 0.5).x) < 1; })); });
      out.clear = C.shots.slice(0, 2).every((s) => (s.frame.front ?? 0) < 0.1); out.solo = C.shots.at(-1).frame.on.length < 4; done(); }
    // Odanın öbür ucundaki eşya kişiyi kadrajdan atmaz; sığmayan genel çekim kimi bıraktığını denetime söyler.
    { const { C, done } = await make({ set: { preset: 'home', room: 'kitchen', seed: 'plum', quality: 'draft' }, cast: { a: { kind: 'person', seed: 'ana', at: [-1.6, 1.2] }, p: { kind: 'apple' }, q: { kind: 'cup' } }, script: [{ shot: 'wide', for: 1 }] }); const t = C.shots[0].t + 0.5; out.room = Math.abs(px(C, 0, t, 'a', 0.9).x) < 0.8; done(); }
    { const { C, done } = await make({ cast: { a: { kind: 'kid', at: [-9, 0] }, b: { kind: 'kid', at: [0, 0] }, c: { kind: 'kid', at: [9, 0] } }, script: [{ shot: 'wide', for: 1 }] }); out.left = C.shots[0].frame.left?.length > 0; done(); }
    // Sıkı üçlü: komşunun başı kadrajın kenarında kesilmez (ya içeridedir ya dışarıda).
    const trio = { a: { kind: 'robot', at: [-1, 0] }, b: { kind: 'critter', at: [0.1, 0.15] }, c: { kind: 'kid', at: [1.15, -0.05] } }, edge = (C, k, n, h) => { const s = C.shots[k]; return [0.2, 0.5, 0.8].filter((u) => { const x = Math.abs(px(C, k, s.t + (s.t1 - s.t) * u, n, h).x); return x > 0.86 && x < 1.1; }).length; };
    { const { C, done } = await make({ cast: trio, script: [{ shot: 'close:c', c: ['say', 'Tell us now, please!'] }, { shot: 'full:b', b: 'think' }] }, [640, 360]); out.trio = edge(C, 0, 'a', 0.75) + edge(C, 1, 'a', 0.5) + edge(C, 1, 'c', 0.5); done(); }
    { const { C, done } = await make({ cast: trio, script: [{ shot: 'full:b', b: 'think' }] }); out.tall = edge(C, 0, 'a', 0.5) + edge(C, 0, 'c', 0.5); done(); }
    return out;
  });
  check('dikey genel çekim: herkes kadrajda, önde ağaç yok; duran kalabalıkta `full` oynayanda kalır', [r.crowd, r.clear, r.solo], [[true, true], true, true]);
  check('dikey genel çekim: uzaktaki eşya kişiyi atmaz; sığmayan kişi denetime yazılır', [r.room, r.left], [true, true]);
  check('sıkı üçlü: komşu kenarda kesilmez (yatay ve dikey)', [r.trio, r.tall], [0, 0]);
  check('kamera: gruptan koşup giden hayvanı sarsılmadan izler (sınır: uzaklığın %0,35\'i; denetim 0,7\'de uyarır)', r.jerk.every((v) => v < 0.35), true); console.log(`    ${r.jerk.map((v) => v.toFixed(2)).join(' · ')}`);
});

// ───────────────────────── İskeletli model hareketleri · grup kadrajı · eşya tutarak yürüme ─────────────────────────
block('kadraj ve eşya tutma', 1, async () => {
  const g = await page.evaluate(async () => {
    const { compileScript, poseOf, fitGroup } = await import('/src/kit/film.js');
    const out = {};
    // Eşya tutan kollar yürürken kilitlenir: iki kol (hold, carry) ya da yalnız tutan kol (balon).
    const C = compileScript({ cast: { a: { kind: 'kid', at: [-3, 0] }, gift: { kind: 'gift', heldBy: 'a' }, b: { kind: 'kid', at: [-3, 1] }, bal: { kind: 'balloon', heldBy: 'b' }, c: { kind: 'kid', at: [-3, -1] } },
      script: [{ a: ['walk', { to: [3, 0] }], b: ['walk', { to: [3, 1] }], c: ['walk', { to: [3, -1] }] }, { a: ['carry', 'gift'] }, { a: ['run', { to: [-3, 0] }] }] });
    const t1 = C.steps[0].t + 1.5, t3 = C.steps[2].t + 0.6, A = poseOf(C, 'a', t1), B = poseOf(C, 'b', t1), N = poseOf(C, 'c', t1), A3 = poseOf(C, 'a', t3);
    out.locks = [A.walk.amount > 0.9, A.armLock, B.armLock ?? 0, B.armLockL, N.armLock ?? 0, N.armLockL ?? 0, A3.armLock];
    out.talk = (() => { const T = compileScript({ cast: { a: { kind: 'model' } }, script: [{ a: ['say', 'Hello there, friend.'] }, { for: 1 }] }); const st = T.steps[0]; return [poseOf(T, 'a', (st.t + st.t1) / 2).talk, poseOf(T, 'a', st.t1 + 0.9).talk ?? 0]; })();
    // Kadraj: sığan grup aynen kalır; sığmayan grupta herkes pay içinde kalır (yatay izdüşüm, kameraya yakınlık dahil).
    const tan = Math.tan((30 * Math.PI) / 360), fits = [];
    for (const n of [2, 5, 8]) for (const aspect of [16 / 9, 1, 9 / 16]) for (const az of [0, 0.6]) {
      const P = Array.from({ length: n }, (_, i) => ({ x: i * 1.5 - (n - 1) * 0.75, z: (i % 2) * 0.8, h: 2, r: 0.6 }));
      const cz = P.reduce((s, p) => s + p.z, 0) / n, T = tan * aspect * 0.94, d0 = 6;
      const f = fitGroup(P, 0, 1.1, cz, az, 0.09, d0, T), el = 0.09;
      const worst = Math.max(...P.flatMap((p) => [-1, 1].map((sd) => {
        const a = p.x * Math.cos(az) - (p.z - cz) * Math.sin(az) + sd * p.r - f.shift, depth = f.dist - ((p.x * Math.sin(az) + (p.z - cz) * Math.cos(az)) * Math.cos(el) + p.r);
        return Math.abs(a) / (depth * tan * aspect);
      })));
      fits.push(worst <= 0.9401 && f.dist >= d0);
    }
    out.fits = fits.every(Boolean);
    const roomy = fitGroup([{ x: -0.8, z: 0, h: 2, r: 0.6 }, { x: 0.8, z: 0, h: 2, r: 0.6 }], 0, 1.1, 0, 0, 0.09, 12, tan * (16 / 9) * 0.94);
    out.roomy = [roomy.dist, roomy.shift];
    // Balon tutan durup dönerken ve el sallarken: balon ipin ucunda gövdeyi yayla izler (hızı bir karede yön değiştirmez), sallanan el boş olandır.
    { const B = compileScript({ voices: false, music: false, cast: { bolt: { kind: 'robot', at: [2.2, 0] }, bal: { kind: 'balloon', heldBy: 'bolt' } }, script: [{ bolt: ['walk', { to: [0, 0.3] }] }, { bolt: 'wave', for: 2 }] }), w = B.steps[1], P = []; for (let t = w.t - 0.4; t < w.t + 0.6; t += 1 / 30) P.push(poseOf(B, 'bal', t)); let jerk = 0; for (let i = 2; i < P.length; i++) jerk = Math.max(jerk, Math.hypot(P[i].x - 2 * P[i - 1].x + P[i - 2].x, P[i].z - 2 * P[i - 1].z + P[i - 2].z)); const m = poseOf(B, 'bolt', w.t + 0.8); out.balloon = [jerk < 0.1, m.act?.arm, m.armR > 1, Math.abs(m.armL - 1.75) < 0.05]; }
    return out;
  });
  check('tutma: hold ve carry yürürken iki kolu, balon yalnız sol kolu kilitler; eli boş olan sallar', g.locks, [true, 1, 0, 1, 0, 0, 1]);
  check('tutma: balon tutan durup dönerken balon tek karede geri fırlamaz; el sallayan boş (sağ) elini kaldırır, balon eli yerinde kalır', g.balloon, [true, 'R', true, true]);
  check('model: konuşma zarfı replik boyunca 1, sonrasında 0', g.talk, [1, 0]);
  check('kadraj: 2, 5 ve 8 kişi her en-boyda (yatay, kare, dikey) ve yandan bakışta pay içinde kalır', g.fits, true);
  check('kadraj: zaten sığan grup aynen kalır', g.roomy, [12, 0]);
});

block('iskeletli model', 64, async () => {
  // İskeletli model: kemik katmanı kareler arasında birikmez (aynı kare, arada başka kareler çizilse de aynı pikseller) ve
  // sayfa yeniden yüklendiğinde de aynı çıkar. Kareler: yürüme, klipli el sallama, konuşma, klipsiz dans (tilki koşarken).
  const fr = [105, 148, 210, 440], keep = await browser.newPage();
  await keep.goto(`http://127.0.0.1:${port}/render.html?comp=robot-and-fox&scale=0.25`);
  const first = await keep.evaluate(stills, fr), back = (await keep.evaluate(stills, [...fr].reverse())).reverse(), p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=robot-and-fox&scale=0.25&audio=shared`);
  const fresh = await p.evaluate(stills, fr);
  await p.close(); await keep.close();
  check('model: aynı kare, arada başka kareler çizilse de aynı pikseller', [105, 148, 210, 440].filter((_, i) => first[i] !== back[i]), []);
  check('model: aynı kare her sayfa yüklemesinde aynı pikseller', [105, 148, 210, 440].filter((_, i) => first[i] !== fresh[i]), []);
}, { heavy: true });

// ───────────────────────── Işık sahnesi (lightstage): yerleşim, kapalı biçimli hareket, yeniden kurulum ─────────────────────────
block('ışık sahnesi', 1, async () => {
  const L = await page.evaluate(async () => {
    const K = await import('/src/kit/index.js');
    const out = {};
    // Kap: yüzey noktaları gövdenin üstünde, normaller birim ve dışa dönük; ön yüz +z'ye bakar.
    const v = K.createVessel({ width: 0.06, depth: 0.032, height: 0.08 }), [f0, f1] = v.faces.front;
    const pts = [0.03, 0.2, 0.41, 0.66, 0.9].map((u) => v.surface(u, 0.5));
    const mid = v.surface((f0 + f1) / 2, 0.5);
    out.vessel = [pts.every((s) => Math.abs(Math.hypot(...s.normal) - 1) < 1e-6 && s.normal[0] * s.position[0] + s.normal[2] * s.position[2] > 0), Math.abs(mid.position[2] - 0.016) < 1e-9 && mid.normal[2] > 0.999, v.level > v.base && v.level < v.height, v.inner.x < 0.03 && v.inner.z < 0.016];
    // Damlalar: tohumla kararlı, başka tohum başka yerleşim, hiçbiri üst üste binmez, hepsi yüzeyde.
    const place = (a, b) => v.surface(f0 + (f1 - f0) * a, b), opt = { place, count: 400, seed: 3, size: [0.0002, 0.0012] };
    const A = K.dropletLayout(opt), B = K.dropletLayout(opt), C = K.dropletLayout({ ...opt, seed: 4 });
    let overlap = 0, off = 0;
    for (let i = 0; i < A.count; i++) {
      if (Math.abs(A.data[i * 10 + 2] - 0.016) > 1e-6) off++;
      for (let j = i + 1; j < A.count; j++) if (Math.hypot(A.data[i * 10] - A.data[j * 10], A.data[i * 10 + 1] - A.data[j * 10 + 1], A.data[i * 10 + 2] - A.data[j * 10 + 2]) < A.data[i * 10 + 6] + A.data[j * 10 + 6]) overlap++;
    }
    out.layout = [A.count > 300, A.data.join() === B.data.join(), A.data.join() !== C.data.join(), overlap, off];
    // Koşucu: yol zamanla azalmaz, başlamadan önce 0; damlalar saf (araya başka zaman girse de aynı matrisler).
    const travel = Array.from({ length: 60 }, (_, i) => K.runnerTravel(i * 0.1, { start: 0.5, pace: 0.4, seed: 9 }));
    const dew = K.createDroplets({ ...opt, runners: 2 }), snap = () => Array.from(dew.instanceMatrix.array).join();
    dew.update(2.2); const d1 = snap(); dew.update(0.3); const d0 = snap(); dew.update(2.2);
    out.runner = [travel[0] === 0 && travel[4] === 0, travel.every((x, i) => !i || x >= travel[i - 1]), travel[59] > 0.8, d1 === snap(), d1 !== d0];
    // Kabarcıklar: kutunun içinde, saf.
    const bub = K.createBubbles({ bounds: v.inner, count: 30 });
    const inside = [0, 0.7, 3.1, 9.4].every((t) => bub.bubbles.every((_, i) => { const [x, y, z] = bub.at(i, t); return Math.abs(x) <= v.inner.x && Math.abs(z) <= v.inner.z && y >= v.inner.y0 && y <= v.inner.y1; }));
    out.bubbles = [inside, bub.at(3, 1.5).join() === bub.at(3, 1.5).join(), bub.at(3, 1.5).join() !== bub.at(3, 1.6).join()];
    // Sıçrama: çarpmadan önce taç yok, damla düşüyor; taç yükselip iner; damlacıklar kopmadan önce yok, yerçekimiyle düşer; durum tutulmaz.
    const sp = K.createSplash({ seed: 8 }), S = (t) => K.splashState(t), tip = sp.flights.findIndex((fl) => fl.tip);
    const pos = () => Array.from(sp.crown.geometry.attributes.position.array).join();
    sp.update(0.03); const c1 = pos(); sp.update(0.08); sp.update(0.03);
    const te = sp.flights[tip].ue * 0.1;
    out.splash = [S(-0.01).height === 0 && S(-0.01).dropY > 0.0028, S(0.03).height > S(0.005).height && S(0.03).height > S(0.095).height, S(0.06).radius > S(0.02).radius, c1 === pos(), sp.flight(tip, te - 0.001)[3] === 0 && sp.flight(tip, te + 0.01)[3] > 0, sp.ripple(0.02).length];
    // Bilinmeyen adlar açık hata verir.
    const err = (fn) => { try { fn(); return ''; } catch (e) { return e.message.slice(0, 34); } };
    out.errors = [err(() => K.metalMaterial({ finish: 'chrome' })), err(() => K.dropletLayout({})), err(() => K.createBubbles({}))];
    out.stable = K.stableShaders();
    // Eski izler yerinde durur, koşucular iner; damla biçimi örnek başına; sıvı kabın kutusunu bilir; cam içi yansıma ayrı program.
    const wet = K.createDroplets({ ...opt, runners: 1, trails: 2 });
    out.trails = [wet.runners.length, wet.runnerAt(1, 0.4) === wet.runnerAt(1, 7), wet.runnerAt(0, 0.4) > wet.runnerAt(0, 7), wet.count === wet.layout.count + 3 * 27, wet.geometry.attributes.aDrop.count === wet.count];
    const lu = v.liquid.material.userData.uniforms, free = K.liquidMaterial().userData.uniforms;
    out.liquid = [lu.uLiqHi.value.y === v.level && lu.uLiqLo.value.y === v.base && lu.uLiqHi.value.x === v.inner.x, 'uLiqLo' in free, K.glassMaterial().customProgramCacheKey() !== K.glassMaterial({ inner: 0.2 }).customProgramCacheKey()];
    // Taç: parmaklar tohumla kararlı, tohumlar ayrışır; düzensizlikte aralıklar ve boylar eşit değil, 0'da eşit.
    const fing = (o) => K.createSplash(o).fingers, gaps = (F) => F.map((f, i) => (F[(i + 1) % F.length].th - f.th + 2 * Math.PI) % (2 * Math.PI)), spread = (a) => Math.max(...a) - Math.min(...a);
    out.fingers = [JSON.stringify(fing({ seed: 8 })) === JSON.stringify(fing({ seed: 8 })), JSON.stringify(fing({ seed: 8 })) !== JSON.stringify(fing({ seed: 9 })), spread(gaps(fing({ seed: 8 }))) > 0.05, spread(fing({ seed: 8 }).map((f) => f.amp)) > 0.3, spread(gaps(fing({ seed: 8, irregular: 0 }))) < 1e-9 && spread(fing({ seed: 8, irregular: 0 }).map((f) => f.amp)) < 1e-9];
    out.materials = [K.glassMaterial().transmission, K.liquidMaterial().transmission, K.metalMaterial().anisotropy > 0, K.lacquerMaterial().clearcoat, Object.keys(K.LIGHT_RIGS).join(), Object.keys(K.LIGHTSTAGE_QUALITY).join()];
    return out;
  });
  check('ışık sahnesi: kabın yüzeyi (birim, dışa dönük normal; ön yüz +z), sıvı düzeyi ve iç kutu', L.vessel, [true, true, true, true]);
  check('ışık sahnesi: damla yerleşimi tohumla kararlı, tohumlar ayrışır, üst üste binme yok, hepsi yüzeyde', L.layout, [true, true, true, 0, 0]);
  check('ışık sahnesi: koşucu damla beklemeden sonra iner, yolu azalmaz; damlalar saf', L.runner, [true, true, true, true, true]);
  check('ışık sahnesi: kabarcıklar sıvının içinde kalır ve saf', L.bubbles, [true, true, true]);
  check('ışık sahnesi: sıçrama kapalı biçimli (taç yükselip iner, damlacık kopar, durum tutulmaz)', L.splash, [true, true, true, true, true, 4]);
  check('ışık sahnesi: bilinmeyen yüzey ve eksik seçenekler açık hata verir', L.errors, ['Light stage: unknown metal finish ', 'Droplets: "place(a, b)" is require', 'Bubbles: "bounds" { x, z, y0, y1 }']);
  check('ışık sahnesi: eski izler yerinde durur, koşucu iner; iz ve biçim örnekleri sayıca tam', L.trails, [3, true, true, true, true]);
  check('ışık sahnesi: kabın sıvısı kutusunu bilir (düzey, taban, iç genişlik), serbest sıvı bilmez; cam içi yansıma ayrı program', L.liquid, [true, false, true]);
  check('ışık sahnesi: taç parmakları tohumla kararlı ve düzensiz (aralık, boy); irregular 0 → eşit', L.fingers, [true, true, true, true, true]);
  check('ışık sahnesi: three.js iletim parçasında isinf/isnan kalmadı (bütün iletimli malzemeler sayfa yüklemeleri arasında bayt-özdeş)', L.stable, { transmission: true });
  check('ışık sahnesi: cam iletimli, sıvı opak, metal anizotropik, lake vernikli; düzenler ve nitelik düzeyleri', L.materials, [1, 0, true, 1, 'softbox,strips,bright', 'draft,standard,high']);
});

block('amber-light', 12, async () => {
  // Film: aynı kare, arada başka kareler çizilse de aynı; aynı sayfada yeniden kurulum ve taze sayfa da aynı pikselleri verir.
  // Yazılımsal GL'de (CI) her kurulum pahalıdır (ortam küpü, onlarca gölgelendirici, işlemcide iletim geçişleri): orada tek sayfa,
  // tek kurulum, küçük kare; yalnız "kare, araya başka kare girse de aynı" sınanır. Yeniden kurulum ve taze sayfa GPU'da sınanır.
  const frames = soft ? [300, 60] : [60, 300, 440];
  const shots = [];
  for (let i = 0; i < (soft ? 1 : 2); i++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
    shots.push(await p.evaluate(async (again, frames, scale, revisit) => {
      const { compositions } = await import('/src/compositions/index.js');
      const { mount } = await import('/src/core/index.js');
      const run = async (order) => {
        const canvas = document.createElement('canvas'), inst = await mount(compositions['amber-light'], { canvas, scale }), out = {};
        let back = null;
        for (const f of order) { await inst.prepareFrame(f); inst.renderFrame(f); out[f] = canvas.toDataURL(); }
        if (revisit) { await inst.prepareFrame(order[0]); inst.renderFrame(order[0]); back = canvas.toDataURL(); }
        inst.dispose(); inst.renderer.forceContextLoss();
        return [...frames.map((f) => out[f]), back];
      };
      const a = await run(frames);
      return again ? [a, await run([...frames].reverse())] : [a];
    }, i === 0 && !soft, frames, soft ? 0.125 : 0.25, soft));
    await p.close();
  }
  const first = shots[0][0].slice(0, frames.length);
  if (soft) check('amber-light: kare, araya başka kare girse de aynı pikselleri verir (yazılımsal GL: tek kurulum)', shots[0][0][frames.length] === first[0], true);
  else {
    const second = shots[0][1], fresh = shots[1][0];
    check('amber-light: yeniden kurulum (kareler ters sırayla) aynı pikselleri verir', frames.filter((_, i) => first[i] !== second[i]), []);
    check('amber-light: aynı kare her sayfa yüklemesinde aynı pikselleri verir', frames.filter((_, i) => first[i] !== fresh[i]), []);
  }
  check('amber-light: kareler boş değil ve birbirinden farklı', [first.every((u) => u.length > (soft ? 1500 : 5000)), new Set(first).size], [true, frames.length]);
}, { heavy: true });

// Gezegen: tarif ve yardımcılar saf ve tohumla kararlı; film aynı kareyi yeniden kurulumda ve taze sayfada aynı piksellerle verir.
block('gezegen', 1, async () => {
  const page2 = await browser.newPage();
  await page2.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const P = await page2.evaluate(async () => {
    const K = await import('/src/kit/index.js');
    const out = {}, J = (v) => JSON.stringify(v);
    const a = K.planetRecipe({ seed: 7 }), b = K.planetRecipe({ seed: 7 }), c = K.planetRecipe({ seed: 8 });
    out.recipe = [J(a) === J(b), J(a) !== J(c), a.type, K.planetRecipe({ seed: 'x', type: 'any' }).type === K.planetRecipe({ seed: 'x', type: 'any' }).type, K.planetRecipe({ seed: 3, type: 'gas' }).rings !== null];
    // Deniz düzeyi istenen kara oranını verir: küreye yayılmış örneklerin o kadarı suyun üstünde.
    let land = 0; const N = 1500;
    for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), t = i * 2.399963229728653; if (K.planetHeight([Math.cos(t) * r, y, Math.sin(t) * r], a) > 0) land++; }
    out.land = [Math.abs(land / N - a.terrain.land) < 0.04, K.planetHeight([0.3, 0.5, 0.2], a) === K.planetHeight([0.3, 0.5, 0.2], b), K.planetHeight([0.3, 0.5, 0.2], a) !== K.planetHeight([0.3, 0.5, 0.2], c)];
    // Güneş ufka indikçe kızarır ve söner; gezegenin gölgesinde hiç ışık kalmaz.
    const pole = K.planetRecipe({ seed: 7, magneticPole: [90, 0] }), giant = K.planetRecipe({ seed: 13, type: 'gas' });
    out.pole = [Math.abs(pole.magneticPole[1] - 1) < 1e-9, J({ ...pole, magneticPole: 0 }) === J({ ...a, magneticPole: 0 }), giant.clouds.storms.slice(1).every((s) => s.radius < giant.clouds.storms[0].radius / 2), giant.gas.bands.length > 18];
    const hi = K.sunTransmittance(1), lo = K.sunTransmittance(0.02), under = K.sunTransmittance(-0.3);
    out.sun = [hi[0] > 0.9 && hi[2] > 0.7, lo[0] > lo[1] && lo[1] > lo[2], lo[0] < hi[0], under.every((v) => v < 1e-6), K.sunTransmittance(-0.05, 0.064)[0] > 0.5];
    const s1 = K.starCatalog({ seed: 4, count: 500 }), s2 = K.starCatalog({ seed: 4, count: 500 }), s3 = K.starCatalog({ seed: 5, count: 500 });
    let unit = true; for (let i = 0; i < 500; i++) unit = unit && Math.abs(Math.hypot(s1[i * 7], s1[i * 7 + 1], s1[i * 7 + 2]) - 1) < 1e-4;
    out.stars = [s1.length, s1.join() === s2.join(), s1.join() !== s3.join(), unit];
    const m = a.moons[0];
    out.moon = [a.moons.length, Math.abs(Math.hypot(...K.moonPosition(m, 3)) - m.distance) < 1e-6, K.moonPosition(m, 3).join() === K.moonPosition(m, 3).join()];
    const err = (fn) => { try { fn(); return ''; } catch (e) { return e.message.slice(0, 30); } };
    out.errors = [err(() => K.planetRecipe({ type: 'lava' })), err(() => K.planetQuality(null, 'ultra')), err(() => K.createPlanet({}))];
    out.names = [Object.keys(K.PLANET_TYPES).join(), Object.keys(K.PLANET_QUALITY).join(), K.planetQuality(null, 'draft').clouds < K.planetQuality(null, 'high').clouds];
    return out;
  });
  await page2.close();
  check('gezegen: tarif tohumla kararlı, tohumlar ayrışır; tür tohumdan seçilebilir; gaz devinin halkası var', P.recipe, [true, true, 'terran', true, true]);
  check('gezegen: deniz düzeyi istenen kara oranını verir; yükseklik saf', P.land, [true, true, true]);
  check('gezegen: manyetik kutup seçilebilir ve dünyayı değiştirmez; gaz devinin ilk fırtınası en büyüğü, kuşakları çoktur', P.pole, [true, true, true, true]);
  check('gezegen: güneş ufukta kızarır ve söner, gölgede kaybolur, yörüngeden ufkun altında da görünür', P.sun, [true, true, true, true, true]);
  check('gezegen: yıldız kataloğu tohumla kararlı, yönler birim', P.stars, [3500, true, true, true]);
  check('gezegen: ay yörüngesinde, konumu saf', P.moon, [1, true, true]);
  check('gezegen: bilinmeyen tür, nitelik ve eksik renderer açık hata verir', P.errors, ['Planet: unknown type "lava" (k', 'Planet: unknown quality "ultra', 'Planet: "renderer" is required']);
  check('gezegen: türler ve nitelik düzeyleri', P.names, ['terran,desert,ice,gas', 'draft,standard,high', true]);
});

block('orbital-dawn', 10, async () => {
  // Film: yazılımsal GL'de (CI) tek sayfa, tek kurulum, küçük kare: "kare, araya başka kare girse de aynı". GPU'da yeniden kurulum ve taze sayfa da.
  const frames = soft ? [250, 60] : [60, 250];
  const shots = [];
  for (let i = 0; i < (soft ? 1 : 2); i++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
    shots.push(await p.evaluate(async (again, frames, scale, revisit) => {
      const { compositions } = await import('/src/compositions/index.js');
      const { mount } = await import('/src/core/index.js');
      const run = async (order) => {
        const canvas = document.createElement('canvas'), inst = await mount(compositions['orbital-dawn'], { canvas, scale }), out = {};
        let back = null;
        for (const f of order) { await inst.prepareFrame(f); inst.renderFrame(f); out[f] = canvas.toDataURL(); }
        if (revisit) { await inst.prepareFrame(order[0]); inst.renderFrame(order[0]); back = canvas.toDataURL(); }
        inst.dispose(); inst.renderer.forceContextLoss();
        return [...frames.map((f) => out[f]), back];
      };
      const a = await run(frames);
      return again ? [a, await run([...frames].reverse())] : [a];
    }, i === 0 && !soft, frames, soft ? 0.125 : 0.25, soft));
    await p.close();
  }
  const first = shots[0][0].slice(0, frames.length);
  if (soft) check('orbital-dawn: kare, araya başka kare girse de aynı pikselleri verir (yazılımsal GL: tek kurulum)', shots[0][0][frames.length] === first[0], true);
  else {
    check('orbital-dawn: yeniden kurulum (kareler ters sırayla) aynı pikselleri verir', frames.filter((_, i) => first[i] !== shots[0][1][i]), []);
    check('orbital-dawn: aynı kare her sayfa yüklemesinde aynı pikselleri verir', frames.filter((_, i) => first[i] !== shots[1][0][i]), []);
  }
  check('orbital-dawn: kareler boş değil ve birbirinden farklı', [first.every((u) => u.length > (soft ? 1200 : 5000)), new Set(first).size], [true, frames.length]);
}, { heavy: true });

// ───────────────────────── Canlandırma: ağız şekilleri · kaymayan ayak · hacmi koruyan ezilme · belirlenimcilik ─────────────────────────
block('canlandırma', 1, async () => {
  const an = await page.evaluate(async () => {
    const { compileScript, poseOf } = await import('/src/kit/film.js');
    const { createCharacter } = await import('/src/kit/character.js');
    const M = await import('/src/kit/motion.js');
    const sh = (T, u) => { const [o, w, t, g] = M.mouthShape(T, u * T.total); return { o, w, t, g }; };
    const out = {}, frac = (x) => x - Math.floor(x), r3 = (x) => +x.toFixed(3);
    // Ağız: aynı metin → aynı iz; girdi değişmez; şekiller harfe uyar (m kapalı, a açık, o yuvarlak, i geniş, f dişli); Türkçe harfler de eşlenir.
    const text = 'Mama, we flew so far!', before = text.slice(), tr = M.visemeTrack(text), tr2 = M.visemeTrack(text);
    out.pure = [text === before, JSON.stringify(tr.segs) === JSON.stringify(tr2.segs) && tr.total === tr2.total, JSON.stringify(sh(tr, 0.37)) === JSON.stringify(sh(tr2, 0.37))];
    const at = (s, x) => sh(M.visemeTrack(s), x), mid = (s) => at(s, 0.5);
    const m = mid('mmmmm'), a = mid('aaaaa'), o = mid('ooooo'), e = mid('eeeee'), f = mid('fffff');
    out.shapes = [m.o < 0.08, a.o > 0.7, o.w < -0.3, e.w > 0.3, f.t > 0.5, a.o > e.o];
    out.ends = [r3(at('Hello there.', -0.2).o), r3(at('Hello there.', 1.2).o)]; // replik kapalı ağızla başlar ve biter
    out.turkish = [mid('şşşşş').o > 0, mid('üüüüü').w < 0, mid('ııııı').o > 0.2, M.visemeTrack('Çok güzel, değil mi?').segs.length > 8];
    out.bounded = (() => { const T = M.visemeTrack('Why, hello! Is this the way to the moon?'); for (let i = 0; i <= 200; i++) { const s = sh(T, i / 200); if (!(s.o >= 0 && s.o <= 1 && Math.abs(s.w) <= 1 && Number.isFinite(s.t))) return false; } return true; })();
    out.smooth = (() => { const T = M.visemeTrack('Why, hello! Is this the way to the moon?'); let w = 0, p = sh(T, 0).o; for (let i = 1; i <= 400; i++) { const q = sh(T, i / 400).o; w = Math.max(w, Math.abs(q - p)); p = q; } return w < 0.2; })();

    // Kaymayan ayak: yerdeki ayağın dünya konumu (gövde yolu + bacağın öne-arkaya ofseti) bir karede en çok 4 mm oynar.
    const slide = (kind, opt = {}) => {
      const to = [3, 0.5], from = [-3, 0], C = compileScript({ voices: false, music: false, cast: { a: { kind, at: from, ...opt.cast } }, script: [{ a: [opt.run ? 'run' : 'walk', { to, ...(opt.gait && { gait: opt.gait }) }] }, { for: 1 }] });
      const st = C.steps[0], ang = Math.atan2(to[1] - from[1], to[0] - from[0]), sc = opt.cast?.scale ?? 1; let worst = 0, n = 0, prev = null, gait = null;
      for (let t = st.t; t <= st.t1 + 0.5; t += 1 / 60) {
        const p = poseOf(C, 'a', t), w = p.walk;
        if (!w || !(w.amount > 0.999) || !w.F) { prev = null; continue; }
        gait = w.quadGait ?? w.gait;
        const along = (p.x - from[0]) * Math.cos(ang) + (p.z - from[1]) * Math.sin(ang), feet = [];
        if (w.quadGait) { const Q = M.QUAD_GAITS[w.quadGait]; for (let i = 0; i < 4; i++) { const q = M.quadLeg(w.phase, i, Q, w.F); feet.push(q.stance ? along + q.d * sc : null); } }
        else { const W = { ...M.GAITS[w.gait], F: w.F, duty: w.duty }; for (const off of [0, 0.5]) { const c = frac(w.phase / (2 * Math.PI) + w.duty / 2 + off); feet.push(c < w.duty ? along + M.legPose(c, W).d * sc : null); } }
        if (prev) feet.forEach((v, i) => { if (v != null && prev[i] != null) { worst = Math.max(worst, Math.abs(v - prev[i])); n++; } });
        prev = feet;
      }
      return [gait, n > 20, worst < 0.004, r3(worst)];
    };
    out.slide = [slide('kid'), slide('blob'), slide('robot', { cast: { scale: 1.3 } }), slide('critter', { gait: 'sneak' }), slide('kid', { gait: 'skip' }), slide('bird', { run: true }), slide('dog'), slide('cat', { run: true }), slide('animal', { cast: { species: 'cow' } })];
    out.quadBySpeed = [6, 2.4, 0.9].map((secs) => { const C = compileScript({ voices: false, cast: { a: { kind: 'dog', at: [-3, 0] } }, script: [{ a: ['walk', { to: [3, 0], for: secs }] }] }); return poseOf(C, 'a', C.steps[0].t + secs / 2).walk.quadGait; });
    // Aynı şey kurulmuş iskelette: ayağın yere değen noktası (topuk, düz basışta taban, kalkarken parmak ucu) kareden kareye yerinde kalır (gövde o sırada ~30 mm/kare ilerler).
    // Bilek ölçülmez: ayak topuktan parmağa yuvarlanırken bilek öne gider; bileği sabit tutan yürüyüşte tabanın kendisi kayar (kare başına 23–35 mm).
    // bilek, duruştaki yüksekliğinin 20 mm'den fazla altına inmez (ayak yere gömülmez).
    const rigSlide = (kind, opt = {}) => {
      const from = [-3, 0], to = [3, 0.5], cast = { kind, at: from }, C = compileScript({ voices: false, music: false, cast: { a: cast }, script: [{ a: [opt.run ? 'run' : 'walk', { to, ...(opt.gait && { gait: opt.gait }) }] }, { for: 1 }] });
      const ch = createCharacter(cast), ankles = [], st = C.steps[0];
      ch.root.traverse((o) => { if (o.userData.ankle) ankles.push(o.userData.ankle); });
      const read = (t) => { ch.apply(poseOf(C, 'a', t)); ch.root.updateMatrixWorld(true); return ankles.map((a) => { const e = a.matrixWorld.elements, at = (z) => [0, 1, 2].map((k) => e[12 + k] - 0.17 * e[4 + k] + z * e[8 + k]); return [e[12], e[13], e[14], at(-0.13), at(0.27)]; }); };
      const rest = read(st.t - 0.05), floor = Math.min(...rest.map((a) => a[1]));
      let worst = 0, n = 0, low = 9, prev = null, pon = null, body = 0, px = null;
      for (let t = st.t; t <= st.t1; t += 1 / 60) {
        const p = poseOf(C, 'a', t), now = read(t);
        for (const a of now) low = Math.min(low, a[1]);
        if (!(p.walk?.amount > 0.999)) { prev = null; px = null; continue; }
        if (px != null) body = Math.max(body, Math.hypot(p.x - px[0], p.z - px[1]));
        const w = p.walk, on = [0, 0.5].map((off) => { const c = frac(w.phase / (2 * Math.PI) + w.duty / 2 + off) / w.duty; return c > 0.06 && c < 0.94 && Math.abs(p.rotY - poseOf(C, 'a', t - 1 / 60).rotY) < 0.004; }); // gövde dönerken (yola çıkış) ayak topuğunda döner: o kareler sayılmaz
        if (prev) now.forEach((a, i) => { if (on[i] && pon[i]) { const b = prev[i], tip = (f) => (f[3][1] < f[4][1] ? 3 : 4), move = (k) => Math.hypot(a[k][0] - b[k][0], a[k][2] - b[k][2]); worst = Math.max(worst, Math.min(move(tip(a)), move(tip(b)))); n++; } });
        prev = now; pon = on; px = [p.x, p.z];
      }
      return [ankles.length, n > 10, worst < body * 0.1, low > floor - 0.02, r3(worst), r3(body), r3(floor - low)];
    };
    out.rig = [rigSlide('kid'), rigSlide('critter', { gait: 'sneak' }), rigSlide('blob'), rigSlide('robot', { run: true }), rigSlide('kid', { gait: 'tired' })];
    // Eklemler: diz ve arka topuk eklemi doğru yöne kırılır, kemik boyu sabittir (çizgi film esnemesi yürürken en çok %4, koşarken %13), kareler arasında durum taşınmaz (aynı poz → aynı eklem).
    const joints = (cast, move) => {
      const C = compileScript({ voices: false, music: false, cast: { a: { at: [-3, 0], ...cast } }, script: [{ a: [move, { to: [3, 0] }] }, { a: 'sit', for: 1 }, { a: 'jump' }] }), ch = createCharacter(cast), J = Object.fromEntries(ch.root.userData.joints.map((j) => [j[0], j])), quad = !!J['left hock'];
      const at = (n) => { const j = J[n], e = j[1].matrixWorld.elements, p = j[2]; return [0, 1, 2].map((k) => e[12 + k] + p[0] * e[k] + p[1] * e[4 + k] + p[2] * e[8 + k]); }, d = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
      const pose = (t) => { ch.apply(poseOf(C, 'a', t)); ch.root.updateMatrixWorld(true); }, dirs = [], lens = [], end = C.steps.at(-1).t1;
      for (let t = C.steps[0].t; t < end; t += 1 / 30) {
        pose(t); const p = poseOf(C, 'a', t);
        for (const s of ['left', 'right']) {
          if (quad) { if (p.walk?.amount > 0.99) dirs.push(at(`${s} hock`)[0] < at(`${s} hind paw`)[0] + 0.02); } /* +x yönünde gider: topuk eklemi patinin gerisinde */
          else { const h = J[`${s} heel`], k = at(`${s} knee`), e = h[1].matrixWorld.elements, ank = [e[12], e[13], e[14]]; if (p.walk?.amount > 0.99) { lens.push(d(k, ank)); dirs.push(k[0] > (ank[0] + p.x) / 2 || ank[1] > k[1]); } /* diz, ayak bileğiyle kalçanın ortasından öndedir; ayak dizden yukarı katlanmışsa diz kirişin altındadır */ }
        }
      }
      const snap = () => JSON.stringify(Object.keys(J).map((n) => at(n).map((x) => +x.toFixed(6)))); pose(C.steps[0].t + 0.7); const a = snap(); pose(end - 0.2); pose(C.steps[0].t + 0.7);
      return [dirs.length > 20 && dirs.filter(Boolean).length / dirs.length > (quad ? 0.8 : 0.99), quad || Math.max(...lens) / Math.min(...lens) < (move === 'run' ? 1.13 : 1.04), snap() === a, r3(quad ? 0 : Math.max(...lens) / Math.min(...lens))];
    };
    out.joints = [joints({ kind: 'kid' }, 'walk'), joints({ kind: 'robot' }, 'run'), joints({ kind: 'bird' }, 'walk'), joints({ kind: 'dog' }, 'walk'), joints({ kind: 'animal', species: 'deer' }, 'run')];
    // Yürüyüş tam sayıda adımdır: geçiş pozunda başlar ve biter (faz π'nin katı).
    out.wholeSteps = ['kid', 'blob', 'dog'].map((kind) => { const C = compileScript({ voices: false, cast: { a: { kind, at: [-2, 0] } }, script: [{ a: ['walk', { to: [2.3, 0.4] }] }] }); const mv = C.actors?.a?.moves?.[0] ?? null; return mv ? [Number.isInteger(mv.steps), Math.abs(mv.turns / Math.PI - Math.round(mv.turns / Math.PI)) < 1e-9] : null; });
    // Yol: 0'dan 1'e, hiç geri gitmeden; tersi kendisini geri verir.
    out.travel = (() => { let ok = M.travel(0, 0.2, 0.1) === 0 && Math.abs(M.travel(1, 0.2, 0.1) - 1) < 1e-9, p = 0; for (let i = 1; i <= 100; i++) { const v = M.travel(i / 100, 0.2, 0.1); if (v < p - 1e-12) ok = false; p = v; } return [ok, Math.abs(M.travel(M.travelInv(0.37, 0.2, 0.1), 0.2, 0.1) - 0.37) < 1e-6]; })();

    // Ezilme hacmi korur: x·y·z = 1.
    out.volume = [0.55, 0.8, 1, 1.25, 1.6].map((s) => { const [x, y, z] = M.squashScale(s); return Math.abs(x * y * z - 1) < 1e-9 && y === s; });
    // Zıplayış: ezilme ve uzama var, ayak yerin altına inmez, sonunda dinlenme pozuna döner.
    out.jump = (() => { const C = compileScript({ voices: false, cast: { a: { kind: 'kid' } }, script: [{ a: 'jump' }, { for: 1.2 }] }); const st = C.steps[0]; let lo = 9, hi = 0, minY = 9, maxY = -9; for (let t = st.t - 0.1; t < st.t1 + 0.6; t += 1 / 60) { const p = poseOf(C, 'a', t), s = p.squash ?? 1; lo = Math.min(lo, s); hi = Math.max(hi, s); minY = Math.min(minY, p.y ?? 0); maxY = Math.max(maxY, p.y ?? 0); } const end = poseOf(C, 'a', st.t1 + 1.1); return [lo < 0.9, hi > 1.08, minY > -1e-6, maxY > 0.5, Math.abs((end.squash ?? 1) - 1) < 0.01]; })();

    // Belirlenimcilik: poz yalnız zamanın işlevidir (sıra, tekrar ve yeniden derleme sonucu değiştirmez); kurulum girdiyi değiştirmez.
    const spec = { cast: { a: { kind: 'critter', ears: 'bunny', tail: 'long', at: [-2, 0] }, b: { kind: 'dog', at: [2, 0] }, ball: { kind: 'ball', heldBy: 'a' } },
      script: [{ a: ['say', 'Do you want to play? Yes!'] }, { b: ['run', { to: [0, 0.6] }], a: ['whisper', 'No way…'] }, { a: ['throw', { prop: 'ball', to: 'b' }] }, { a: 'yawn', b: 'stretch' }, { a: ['walk', { to: [-3, 0], gait: 'tired' }] }] };
    const frozen = JSON.stringify(spec), C1 = compileScript(spec), C2 = compileScript(JSON.parse(frozen));
    const ts = Array.from({ length: 40 }, (_, i) => 0.2 + i * 0.37), snap = (C, t) => JSON.stringify(['a', 'b', 'ball'].map((n) => poseOf(C, n, t)));
    const fwd = ts.map((t) => snap(C1, t)), rev = [...ts].reverse().map((t) => snap(C1, t)).reverse(), other = ts.map((t) => snap(C2, t));
    out.deterministic = [JSON.stringify(spec) === frozen, fwd.every((s, i) => s === rev[i]), fwd.every((s, i) => s === other[i]), new Set(fwd).size > 30];
    out.finite = ts.every((t) => ['a', 'b', 'ball'].every((n) => { const p = poseOf(C1, n, t); return [p.x, p.y, p.z, p.rotY, p.squash ?? 1, p.face?.mouth ?? 0, ...(p.sec?.f ?? []), ...(p.sec?.y ?? []), ...(p.sec?.yaw ?? [])].every(Number.isFinite); }));
    // Göz kırpma zamanlayıcıyla değil oyunla gelir: plan derlemede çıkar, replik sonları ve bakış değişimleri kırpma getirir.
    out.blinks = (() => { const b = C1.actors?.a?.blinks; return b ? [b.length > 2, b.every((x, i) => i === 0 || x > b[i - 1])] : null; })();
    // Replikten jest: soru kaş kaldırır; dinleyen tepki verir. Yeni kelimeler bilinir, bilinmeyen yürüyüş tarzı sayılarak reddedilir.
    out.cues = [M.lineCues('Are you sure?').some((c) => c.type === 'ask'), M.lineCues('No! Stop!').some((c) => c.type === 'no'), M.lineCues('Yes, you can.').map((c) => c.type).filter((x) => x === 'yes' || x === 'you').length];
    out.acting = [(C1.actors?.a?.gest?.length ?? 0) > 0, (C1.actors?.b?.react?.length ?? 0) > 0];
    try { compileScript({ cast: { a: { kind: 'kid' } }, script: [{ a: ['walk', { to: [1, 0], gait: 'moonwalk' }] }] }); out.badGait = null; } catch (err) { out.badGait = err.message; }
    return out;
  });
  check('canlandırma: ağız izi saf (girdi değişmez, aynı metin → aynı iz ve şekil)', an.pure, [true, true, true]);
  check('canlandırma: ağız şekli harfe uyar (m kapalı, a açık, o yuvarlak, e geniş, f dişli)', an.shapes, [true, true, true, true, true, true]);
  check('canlandırma: replik kapalı ağızla başlar ve biter; Türkçe harfler eşlenir', [an.ends, an.turkish], [[0, 0], [true, true, true, true]]);
  check('canlandırma: ağız şekli sınırlar içinde ve sıçramasız', [an.bounded, an.smooth], [true, true]);
  check('canlandırma: yerdeki ayak kaymaz (kare başına < 4 mm)', an.slide.map((s) => s.slice(0, 3)), [['walk', true, true], ['walk', true, true], ['walk', true, true], ['sneak', true, true], ['skip', true, true], ['run', true, true], ['trot', true, true], ['gallop', true, true], ['trot', true, true]]);
  console.log('    en büyük ayak kayması (birim/kare):', an.slide.map((s) => `${s[0]} ${s[3]}`).join(' · '));
  check('canlandırma: iskelette de ayağın yere değen noktası yerinde kalır ve yerin altına inmez', an.rig.map((s) => s.slice(0, 4)), [[2, true, true, true], [2, true, true, true], [2, true, true, true], [2, true, true, true], [2, true, true, true]]);
  check('canlandırma: çizgi karakterin eklemleri: diz öne, topuk eklemi geriye kırılır; baldırın boyu sabittir; aynı poz aynı eklemleri verir', an.joints.map((j) => j.slice(0, 3)), Array(5).fill([true, true, true]));
  console.log('    baldırın en uzun/en kısa hali:', an.joints.map((j) => j[3]).join(' '));
  console.log('    iskelet: ayak kayması / gövde hızı (birim/kare), yerin altına iniş:', an.rig.map((s) => `${s[4]}/${s[5]} ↓${s[6]}`).join(' · '));
  check('canlandırma: dört ayaklı yürüyüşü hıza göre seçilir (yürüme, tırıs, dörtnal)', an.quadBySpeed, ['walk', 'trot', 'gallop']);
  check('canlandırma: yürüyüş tam adımdır; yol tekdüze ve tersinir', [an.wholeSteps, an.travel], [[[true, true], [true, true], [true, true]], [true, true]]);
  check('canlandırma: ezilme hacmi korur (x·y·z = 1)', an.volume, [true, true, true, true, true]);
  check('canlandırma: zıplayış ezilir, uzar, yerin altına inmez ve yerine oturur', an.jump, [true, true, true, true, true]);
  check('canlandırma: poz yalnız zamanın işlevi (sıra, tekrar, yeniden derleme aynı sonucu verir)', an.deterministic, [true, true, true, true]);
  check('canlandırma: pozlar sonlu sayılar; kırpma planı sıralı', [an.finite, an.blinks], [true, [true, true]]);
  check('canlandırma: replikten jest ve dinleyici tepkisi', [an.cues, an.acting], [[true, true, 2], [true, true]]);
  check('canlandırma: bilinmeyen yürüyüş tarzı bilinenleri sayarak hata verir', an.badGait, 'Screenplay, step 1: unknown gait "moonwalk" for a (known: bouncy, skip, shuffle, tired, sneak, march, stomp)');
  // Yere koyma: çizgi karakterin eli yere inmez, eşya değme anına kadar kendisi iner; bırakılırken tek karede sıçramaz (lint "pop" derdi).
  const laid = await page.evaluate(async () => {
    const { compileScript, poseOf, findClashes } = await import('/src/kit/film.js');
    const C = compileScript({ voices: false, cast: { mia: { kind: 'kid', at: [-0.7, 0.5] }, dog: { kind: 'dog', at: [-2.6, 0.6] }, cup: { kind: 'toy', at: [0, 0.6] }, ball: { kind: 'ball', at: [-2.0, 0.9] } }, script: [{ mia: ['pick', 'cup'], dog: ['pick', 'ball'] }, { mia: ['put', { prop: 'cup', at: [0.4, 0.8] }], dog: ['put', 'ball'] }, { for: 0.6 }] });
    const st = C.steps[1], put = C.actors.mia.acts.find((x) => x.type === 'put'), at = (n, t) => { const p = poseOf(C, n, t); return [p.x, p.y, p.z]; }, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // En büyük kare-arası yol, komşu karelerinkine oranla: sıçrama tek karede olur, akıcı iniş komşularıyla aynı hızdadır.
    const spike = (n) => { const v = []; for (let t = st.t; t < st.t1 + 0.4; t += 1 / 30) v.push(d(at(n, t), at(n, t + 1 / 30))); let worst = 0; for (let i = 1; i < v.length - 1; i++) if (v[i] > 0.05) worst = Math.max(worst, v[i] / Math.max(v[i - 1], v[i + 1], 1e-6)); return worst; };
    const justBefore = at('cup', put.tc - 1 / 60), after = at('cup', put.tc + 0.5);
    return { spike: [spike('cup') < 2.4, spike('ball') < 2.4], landed: [d(justBefore, [0.4, 0, 0.8]) < 0.05, d(after, [0.4, 0, 0.8]) < 1e-6], held: at('cup', put.t0)[1] > 0.5, clash: findClashes(C).length };
  });
  check('canlandırma: yere konan eşya ele bağlıyken iner, değme anında yerindedir; tek karede sıçramaz', [laid.spike, laid.landed, laid.held], [[true, true], [true, true], true]);
  check('canlandırma: eşyayı ağzıyla alan köpek onun "içinde duruyor" sayılmaz', laid.clash, 0);
  // Uzaktaki yere uzanılmaz, yürünür: gerçek bir yürüyüş planlanır, uzanma varınca başlar ve oyuncu orada kalır (yakındaki için yürüyüş yoktur).
  const far = await page.evaluate(async () => {
    const { compileScript, poseOf } = await import('/src/kit/film.js'), r2 = (x) => +x.toFixed(2);
    const run = (kind, at) => { const C = compileScript({ voices: false, cast: { a: { kind, ...(kind === 'person' && { seed: 'mia' }), at: [-0.7, 0.5] }, cup: { kind: 'toy', heldBy: 'a' } }, script: [{ a: ['put', { prop: 'cup', at }] }, { a: ['pick', 'cup'] }, { for: 0.5 }] });
      const a = C.actors.a, put = a.acts.find((x) => x.type === 'put'), pick = a.acts.find((x) => x.type === 'pick'), m = a.moves[0], end = poseOf(C, 'a', C.steps[2].t), gap = Math.hypot(at[0] - end.x, at[1] - end.z), cup = poseOf(C, 'cup', put.tc + 0.4);
      return { walks: a.moves.length, after: !m || put.t0 >= m.t1, near: gap > 0.2 && gap < 1.3, stays: a.moves.length <= 1 && pick.t0 >= put.t1 - 1e-6, down: [r2(cup.x), r2(cup.z)].join() === at.join(), inStep: put.t1 <= C.steps[1].t + 1e-6 }; };
    return { person: run('person', [1.9, 0.4]), kid: run('kid', [1.9, 0.4]), dog: run('dog', [1.9, 0.4]), close: run('person', [-0.3, 0.7]).walks + run('kid', [0.1, 0.8]).walks };
  });
  const walked = { walks: 1, after: true, near: true, stays: true, down: true, inStep: true };
  check('canlandırma: uzaktaki yere koymadan önce yürünür, uzanma varınca başlar, oyuncu orada kalır', [far.person, far.kid, far.dog], [walked, walked, walked]);
  check('canlandırma: yakındaki yere koymak için yürüyüş planlanmaz', far.close, 0);
});

// ─────────────── Orman: mevsimler, açıklıklar, gölgelendirme kancası ve yağış ───────────────
block('orman', 20, async () => {
  const fo = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three'));
    const { forestSeason, forestCover, forestHeight, createForest, createPrecipitation, FOREST_SEASONS, PRECIPITATION_KINDS } = await import('/src/kit/index.js');
    const err = (f) => { try { f(); return null; } catch (e) { return e.message; } }, out = {};
    const a = forestSeason('autumn'), w = forestSeason('winter'), m = forestSeason('autumn', 'winter', 0.5);
    out.season = [FOREST_SEASONS.length, w.snow, w.leaves, m.snow === (a.snow + w.snow) / 2, JSON.stringify(m) === JSON.stringify(forestSeason('autumn', 'winter', 0.5)), forestSeason('summer').leaves];
    out.clearing = [[0, 0], [30, 12], [44, -8]].map(([x, z]) => forestCover(x, z, { seed: 4, clearings: [[0, 0, 40, 20, 30]] }) === forestCover(x, z, { seed: 4, clearings: [{ x: 0, z: 0, rx: 40, rz: 20, deg: 30 }] }));
    out.errors = [err(() => forestSeason('monsoon')), err(() => createPrecipitation({ kind: 'frogs' }))];
    // Küçücük bir orman gerçekten çizilir: aynı kare aynı pikseller, kar kareyi aydınlatır, kanca zemini boyar.
    const W = 128, HH = 72, renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); renderer.setSize(W, HH, false);
    const uPaint = { value: 0 }, parts = [], opts = { renderer, width: W, height: HH, seed: 4, quality: 'draft', radius: 400, inner: 90, segments: 90, motes: 0, season: 'autumn' };
    const forest = createForest({ ...opts, clearings: [{ x: 0, z: 0, rx: 30, grass: { height: 0.2, density: 0.5 } }], clear: [[4, 4, 2]], onShade({ part, uniforms }) { parts.push(part); if (part === 'ground') { uniforms.uPaint = uPaint; return { pars: 'uniform float uPaint;', color: 'color = mix(color, vec3(1.0, 0.0, 0.0), uPaint);' }; } } });
    const snow = createPrecipitation({ kind: 'snow', forest, count: 400 }); forest.scene.add(snow);
    const camera = new THREE.PerspectiveCamera(50, W / HH, 0.25, 40000), gl = renderer.getContext();
    camera.position.set(0, forest.heightAt(0, 0) + 3, 0); camera.lookAt(20, forest.heightAt(0, 0), 20);
    const shot = (t, o) => { forest.update(t, camera, o); snow.update(t, camera, { amount: 0.5 }); renderer.setRenderTarget(null); renderer.render(forest.scene, camera); const p = new Uint8Array(W * HH * 4); gl.readPixels(0, 0, W, HH, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const mean = (p, c) => { let s = 0; for (let i = c; i < W * HH * 2; i += 4) s += p[i]; return s / (W * HH / 2); };        // alt yarı: zemin
    const p1 = shot(2, { season: 'autumn' }), p2 = shot(5, { season: 'winter' }), p3 = shot(2, { season: 'autumn' });
    uPaint.value = 1; const p4 = shot(2, { season: 'autumn' });
    out.pure = p1.every((v, i) => v === p3[i]); out.snowy = mean(p2, 2) > mean(p1, 2) + 25; out.painted = mean(p4, 0) - mean(p4, 1) > mean(p1, 0) - mean(p1, 1) + 15;
    // Yeni ışık seçenekleri çekimden çekime değişir ve iz bırakmaz: yansıyan ışık zemini aydınlatır, seyrek gölge ve güneş yönü sisi resmi değiştirir.
    const p5 = shot(2, { season: 'autumn', bounce: { gain: 3 } }), p6 = shot(2, { season: 'autumn', shadow: { thin: 1 }, fog: { tintSun: [3, 2, 1], mist: 0.03 } }), p7 = shot(2, { season: 'autumn' });
    out.light = [mean(p5, 0) > mean(p4, 0) + 4, p6.some((v, i) => Math.abs(v - p4[i]) > 8), p7.every((v, i) => v === p4[i])];
    // Yakın taç güneşe karşı da okunur: kameranın üstündeki dallarda yeşil, gövde renginden ayrılır (pay yalnız uzak panolara verilirken kara siluetti).
    camera.lookAt(12, forest.heightAt(0, 0) + 9, 12); const p8 = shot(2, { season: 'summer' }); let cr = 0, cn = 0; for (let i = 0; i < p8.length; i += 4) { const y = (p8[i] + p8[i + 1] + p8[i + 2]) / 3; if (y < 110) { cr += p8[i + 1] - (p8[i] + p8[i + 2]) / 2; cn++; } } out.crown = [cn, cr / cn];
    out.glError = gl.getError(); out.parts = [...new Set(parts)].join();
    const g0 = forest.grassAt(0, 0); out.grass = [{ height: +g0.height.toFixed(6), density: +g0.density.toFixed(6) }, forest.grassAt(4, 4).density, forest.grassAt(60, 0).height]; out.up = Math.abs(forest.normalAt(3, 9).length() - 1) < 1e-6 && forest.normalAt(3, 9).y > 0.5;
    out.height = Math.abs(forest.heightAt(10, 10) - forestHeight(10, 10, 4)) < 1;
    const plain = createForest({ ...opts, season: null, renderer: null }); out.plain = [plain.seasonal, err(() => plain.update(0, camera, { snow: 1 }))];
    out.badHook = err(() => createForest({ ...opts, renderer: null, onShade: () => ({ vertex: '' }) }));
    out.kinds = PRECIPITATION_KINDS.join();
    snow.dispose(); forest.dispose(); plain.dispose(); renderer.dispose();
    return out;
  });
  check('orman: mevsim sayıları karışır ve saf', fo.season, [4, 1, 0, true, true, 1]);
  check('orman: açıklığın dizi ve nesne biçimi aynı; ot ayarı ve temizlenen yer', [fo.clearing, fo.grass, fo.up, fo.height], [[true, true, true], [{ height: 0.2, density: 0.5 }, 0, 1], true, true]);
  check('orman: aynı kare aynı pikseller; kar zemini aydınlatır; GL hatası yok', [fo.pure, fo.snowy, fo.glError], [true, true, 0]);
  check('orman: bounce, shadow.thin ve fog.tintSun resmi değiştirir, sonraki karede iz bırakmaz', fo.light, [true, true, true]);
  check('orman: yakın taç güneşe karşı da yeşil okunur, kara siluet değildir', [fo.crown[0] > 1500, fo.crown[1] > 10.5], [true, true]);
  check('orman: onShade her parça için çağrılır ve zemini boyar; bilinmeyen anahtar hata verir', [fo.parts, fo.painted, fo.badHook], ['ground,bark,leaf,needle,fern,grass,rock,water', true, 'Forest, onShade("ground"): unknown key "vertex" (known: pars, color, light)']);
  check('orman: bilinmeyen mevsim ve yağış hata verir; mevsimsiz orman kar kabul etmez', [fo.errors, fo.plain], [['Forest: unknown season "monsoon" (known: spring, summer, autumn, winter)', 'Precipitation: unknown kind "frogs" (known: snow, rain, leaves, petals, pollen)'], [false, 'Forest: this forest was built without seasons; pass season (or snow, leaves, …) to createForest first']]);
});

// ─────────────── Göl kıyısı ve ormanın yeni sözcükleri: ağaç karışımı, kıyı, saat; aynı kare aynı pikseller ───────────────
block('göl ve orman sözcükleri', 49, async () => {
  const g = await page.evaluate(async () => {
    const { film, forestLayout, createWorld, FOREST_TREES, LAKE_TIMES, LAKE_SHORES } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { lakeLand } = await import('/src/kit/lake.js');
    const err = async (f) => { try { await f(); return null; } catch (e) { return e.message; } }, out = { words: [FOREST_TREES.join(), LAKE_TIMES.join(), LAKE_SHORES.join()] };
    // Karışım: iğne yapraklıların payı sözcükle değişir, yerleşim saftır.
    const share = (trees) => { const L = forestLayout({ seed: 4, inner: 160, radius: 0, trees }); let c = 0; for (let i = 0; i < L.count; i++) c += L.data[i * 8 + 6] < 3 ? 1 : 0; return JSON.stringify(Array.from(L.data.slice(0, 400))) + c; };
    out.mix = [share('broadleaf') !== share('conifer'), share('mixed') === share('mixed')];
    // Sahne her tohumda kurudur ve önünde su vardır; arazi saftır.
    out.shore = [1, 2, 7, 50, 313, 996].map((s) => { const L = lakeLand(s); let dry = true; for (let x = -6; x <= 6; x += 1.5) for (let z = -1.7; z <= 6; z += 1.1) if (L.height(x, z) < 0.05) dry = false; return dry && L.height(0, -14) < -0.3 && L.height(3, -60) < -5 && L.height(2, 2) === lakeLand(s).height(2, 2); });
    out.errors = [await err(() => forestLayout({ trees: 'palm' })), await err(() => createWorld({ preset: 'lake', time: 'noon' }, {})), await err(() => createWorld({ preset: 'lake', shore: 'pier' }, {}))];
    const run = async (set) => { const F = film({ id: 'w', music: false, size: [160, 90], set, cast: { a: { kind: 'kid', at: [0, 0] } }, script: [{ shot: 'wide', a: 'nod', for: 1 }] }), i = await mount(F, { canvas: document.createElement('canvas'), scale: 1 });
      const grab = async (f) => { await i.prepareFrame(f); i.renderFrame(f); const c = document.createElement('canvas'); c.width = 160; c.height = 90; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i.renderer.domElement, 0, 0); return x.getImageData(0, 0, 160, 90).data; };
      const A = await grab(20), o = await grab(6), B = await grab(20), r = [A.every((v, k) => v === B[k]), A.some((v, k) => v !== o[k]), A.reduce((s, v) => s + v, 0) / A.length > 70, i.renderer.getContext().getError()]; i.dispose(); i.renderer.forceContextLoss(); return r; };
    out.night = await run({ preset: 'lake', seed: 'moss', time: 'night', shore: 'boat', weather: 'rain', quality: 'draft' }); out.autumn = await run({ preset: 'forest', seed: 'moss', time: 'day', season: 'autumn', weather: 'leaves', path: true, quality: 'draft' });
    return out;
  });
  check('göl ve orman: sözcükler; ağaç karışımı yerleşimi değiştirir ve saftır', [g.words, g.mix], [['mixed,broadleaf,conifer', 'dawn,day,dusk,night', 'jetty,boat,wild'], [true, true]]);
  check('göl: altı tohumda da sahne kuru, önü su', g.shore, Array(6).fill(true));
  check('göl ve orman: yanlış sözcük doğru sözcükleri söyler', g.errors, ['Forest: unknown trees "palm" (known: mixed, broadleaf, conifer)', 'Set "lake": unknown time "noon" (known: dawn, day, dusk, night)', 'Set "lake": unknown shore "pier" (known: jetty, boat, wild)']);
  check('göl (gece, yağmur) ve orman (sonbahar, yaprak): aynı kare aynı pikseller, kare değişince resim değişir, GL hatası yok', [g.night, g.autumn], [[true, true, true, 0], [true, true, true, 0]]);
});

// ─────────────── Dünyalar: film() gerçekçi bir mekânda, kendi oyuncun ve yüz yüze konuşma ───────────────
block('dünyalar ve sahneleme', 38, async () => {
  const wo = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three'));
    const { film, mount } = { ...(await import('/src/kit/index.js')), ...(await import('/src/core/index.js')) };
    const { compileScript, poseOf, viewCost, createWorld, createModelActor, faceMorphs, worldSeed } = await import('/src/kit/index.js');
    const err = async (f) => { try { await f(); return null; } catch (e) { return e.message; } }, out = {};
    // Tepeli bir dünya, metre yerine çeyrek ölçek (unit): ayaklar yürürken ve dururken zemindedir, eşya kendi altındaki zeminde durur.
    const H = (x, z) => 0.2 * Math.sin(x * 1.8) * Math.cos(z * 1.4), calls = [];
    const world = () => { const scene = new THREE.Scene(); scene.background = new THREE.Color('#88aacc'); const s = new THREE.DirectionalLight('#ffffff', 2); s.position.set(2, 6, 4); scene.add(s);
      const g = new THREE.PlaneGeometry(20, 20, 160, 160).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i), p.getZ(i))); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#6a9a50' })));
      return { scene, heightAt: H, unit: 0.25, origin: [1, -2], obstacles: [[1, 0, 0.1, 3]], update: (t, cam, view) => calls.push(view.focus.length === 3 && cam.isCamera) }; };
    let S = null;
    const poses = [], dot = () => { const root = new THREE.Group(); root.add(new THREE.Mesh(new THREE.SphereGeometry(0.4))); return { root, height: 1, radius: 0.4, apply(q) { root.position.set(q.x, q.y, q.z); root.rotation.y = q.rotY; poses.push(q.walk?.amount ?? 0); } }; };
    const F = film({ id: 'w', music: false, size: [320, 180], world, cast: { a: { kind: 'kid', at: [-3, 0] }, d: { kind: 'dog', at: [2, 1] }, me: { actor: dot, at: [0, 1.5] }, ball: { kind: 'ball', at: [1, 2] } }, setup(c) { S = c; },
      script: [{ shot: 'wide', a: ['walk', { to: [1, -1] }], me: ['walk', { to: [-2, 2] }] }, { shot: 'two:a,d', a: ['say', 'Hi.'] }] });
    const canvas = document.createElement('canvas'), inst = await mount(F, { canvas, scale: 1 }), v = new THREE.Vector3(), gap = [];
    for (const f of [15, 30, 50, 80]) { await inst.prepareFrame(f); inst.renderFrame(f); for (const n of ['a', 'd', 'me', 'ball']) { S.chars[n].root.getWorldPosition(v); gap.push(Math.abs(v.y - H(v.x, v.z))); } }
    out.feet = Math.max(...gap) < 0.012; out.gap = +Math.max(...gap).toFixed(4); out.setup = [S.set.world != null, !!S.set.stage?.isObject3D, Math.abs(S.set.heightAt(2, 0) - (H(1.5, -2) - H(1, -2)) / 0.25) < 1e-9]; out.calls = calls.length > 3 && calls.every(Boolean); out.actor = Math.max(...poses) > 0.5;
    inst.dispose(); inst.renderer.forceContextLoss();
    // Kamera engelleri: gövde araya girince ya da kamera içindeyken ceza, açıkta sıfır.
    const W = { ground: () => 0, trunks: [{ x: 0, z: 4, r: 0.4, h: 9 }] }, me = [{ x: 0, z: 0, y: 0, h: 2, r: 0.5 }];
    out.view = [viewCost(W, { x: 0, y: 1.6, z: 9 }, me) > 1, viewCost(W, { x: 0, y: 1.6, z: 4 }, me) > 5, viewCost(W, { x: 7, y: 1.6, z: 6 }, me)];
    out.errors = [await err(() => createWorld('moon', {})), await err(() => createWorld({ preset: 'forest', time: 'noon' }, {})), await err(() => film({ world: 'forest', cast: { a: {} }, script: [{ a: 'nod' }] }))];
    // Göl: su, pozlama levhası ayna geçişinde de çarptığı için kararıyordu. Kıyıda su, karşı yamacın parlaklığından çok uzak değildir; aynı kare aynı pikseller.
    { const L = film({ id: 'l', music: false, size: [160, 90], set: { preset: 'lake', time: 'day' }, cast: { a: { kind: 'kid', at: [-1.5, 0] } }, script: [{ shot: 'wide', a: 'nod', for: 1 }] }), li = await mount(L, { canvas: document.createElement('canvas'), scale: 1 });
      const grab = async (f) => { await li.prepareFrame(f); li.renderFrame(f); const c = document.createElement('canvas'); c.width = li.renderer.domElement.width; c.height = li.renderer.domElement.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(li.renderer.domElement, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
      const A = await grab(20), B = (await grab(8), await grab(20)); let s = 0, n = 0; for (let y = Math.round(A.height * 0.34); y < A.height * 0.5; y++) for (let x = Math.round(A.width * 0.6); x < A.width * 0.95; x++) { const i = (y * A.width + x) * 4; s += (A.data[i] + A.data[i + 1] + A.data[i + 2]) / 3; n++; }
      out.lake = [A.data.every((v, i) => v === B.data[i]), Math.round(s / n)]; li.dispose(); li.renderer.forceContextLoss(); }
    out.seed = [worldSeed(7), worldSeed('moss') === worldSeed('moss'), worldSeed('moss') !== worldSeed('fern')];
    // Yüz yüze: konuşan ve dinleyen gövdeleriyle döner; face: false yalnız baş, true tam gövde; to bir açı olabilir; yürüyen önce hedefe döner.
    const cast = { a: { kind: 'kid', at: [-1.5, 0] }, b: { kind: 'kid', at: [1.5, 0] } }, say = (o) => { const C = compileScript({ lead: 0, cast, script: [{ a: ['say', { text: 'Hello there, my good friend.', ...o }] }] }), t = C.steps[0].t1 - 0.05, q = (n) => poseOf(C, n, t); return [q('a'), q('b')]; };
    const [A, B] = say({}), [A0] = say({ face: false }), [A1] = say({ face: true }), [Aa] = say({ to: -0.8, face: true });
    out.face = [A.rotY > 1.1, B.rotY < -1.1, Math.abs(A0.rotY) < 0.05 && A0.headYaw > 0.5, A1.rotY > A.rotY && Math.abs(A1.rotY - Math.PI / 2) < 0.12, Math.abs(Aa.rotY + 0.8) < 0.05];
    const M = compileScript({ cast, script: [{ a: ['walk', { to: [-1.5, -3], then: 'b' }], for: 2.5 }] }), m = M.actors.a.moves[0];
    let side = 0; for (let i = 1; i < 40; i++) { const t = m.t0 + ((m.t1 - m.t0) * i) / 40, p = poseOf(M, 'a', t), q = poseOf(M, 'a', t + 0.01), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) / 0.01; if (d > 0.5) side = Math.max(side, Math.abs(Math.sin(p.rotY) * dz - Math.cos(p.rotY) * dx) / 0.01 / d); }
    out.walk = side < 0.75; out.side = +side.toFixed(2);
    // Model: klip adları tahmin edilir, eksik klip dosyadakileri sayarak hata verir; ARKit ve Oculus anahtarları dudak izine bağlanır.
    const fox = await createModelActor({ url: '/models/Fox.glb', height: 1 }); out.clips = fox.clips;
    out.noClip = (await err(() => createModelActor({ url: '/models/RobotExpressive.glb', clips: { idle: 'Idel' } })))?.slice(0, 61);
    const say1 = (f) => ({ talk: 1, face: { mouth: 0.8, vis: { w: 0, t: 0, g: 0 }, blink: 0, ...f } }), ar = faceMorphs(['jawOpen', 'mouthPucker', 'eyeBlinkLeft', 'eyeBlink_R', 'Fat']), oc = faceMorphs(['viseme_aa', 'viseme_O', 'viseme_PP', 'viseme_sil']);
    const o1 = oc(say1({})), o2 = oc(say1({ vis: { w: -1, t: 0, g: 0 } })), o3 = oc(say1({ mouth: 0 }));
    out.morph = [ar(say1({})).jawOpen > 0.5, ar(say1({ blink: 1 })).eyeBlinkLeft, ar(say1({ blink: 1 })).eyeBlink_R, 'Fat' in ar(say1({})), o1.viseme_aa > 0.7 && o1.viseme_O === 0, o2.viseme_O > 0.7 && o2.viseme_aa === 0, o3.viseme_PP > 0.5 && o3.viseme_sil === 1, faceMorphs(['Angry'])];
    return out;
  });
  check('dünya: ayaklar ve eşyalar zemindedir (yürürken de), kurulum ve güncelleme sözleşmeye uyar, kendi oyuncun yürür', [wo.feet, wo.setup, wo.calls, wo.actor], [true, [true, true, true], true, true]);
  check('dünya: kamera engeli cezalandırılır, açık görüş sıfırdır', wo.view, [true, true, 0]);
  check(`dünya: gündüz gölün suyu göğü ve kıyıyı yansıtır (ortalama ${wo.lake[1]}), aynı kare aynı pikseller`, [wo.lake[0], wo.lake[1] > 40], [true, true]);
  check('dünya: bilinmeyen ad, saat ve yanlış tür hata verir; sözcük tohum kararlı', [wo.errors, wo.seed], [['Unknown world "moon" (known: forest, lake, home, street)', 'Set "forest": unknown time "noon" (known: dawn, day, dusk, night)', 'film: "world" must be a function (ctx) => world; in JSON use "set": { "preset": "forest" }'], [7, true, true]]);
  check('sahneleme: konuşanlar yüz yüze döner; face ve açı; yürüyen yan yan gitmez', [wo.face, wo.walk], [[true, true, true, true, true], true]);
  check('model: klipler adından bulunur, yanlış klip dosyadakileri sayar; ARKit ve Oculus anahtarları', [wo.clips, wo.noClip, wo.morph], [{ idle: 'Survey', walk: 'Walk', run: 'Run' }, 'Model "/models/RobotExpressive.glb": clip "Idel" for "idle" n', [true, 1, 1, false, true, true, true, null]]);
  console.log(`    zemine en büyük uzaklık ${wo.gap} · yan kayma payı ${wo.side}`);
});

block('odalar ve sokak', 113, async () => {
  const r = await page.evaluate(async (soft) => { // yazılımsal GL'de iki oda ve üç kare yeter
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), out = { bad: [] };
    const shoot = async (set, script, cast, frames) => {
      const canvas = document.createElement('canvas'), t0 = performance.now(), inst = await mount(film({ id: 'oda', music: false, voices: false, size: [320, 180], set, cast, script }), { canvas }), got = [];
      for (const f of frames) { await inst.prepareFrame(f); inst.renderFrame(f); got.push(canvas.toDataURL()); }
      inst.dispose(); inst.renderer.forceContextLoss(); return { got, ms: Math.round(performance.now() - t0) };
    };
    const cast = { b: { kind: 'ball', at: [0, 0.5] } }, script = [{ shot: { type: 'wide', on: ['b'], zoom: 2 }, for: 2 }];
    const home = { preset: 'home', room: 'living', seed: 3, time: 'evening', weather: 'rain', quality: 'draft' }, street = { preset: 'street', seed: 3, weather: 'rain', quality: 'draft' };
    const h = await shoot(home, script, cast, [30, 45, 30]), h2 = await shoot(home, script, cast, [30]), s = await shoot(street, script, cast, [30, 45, 30]);
    out.same = [h.got[0] === h.got[2], h.got[0] === h2.got[0], h.got[0] !== h.got[1], s.got[0] === s.got[2]]; out.ms = [h.ms, h2.ms, s.ms];
    // Sözleşme: her oda ve saat oturak, engel, yüzey verir; değerler sonludur
    const { createWorld, WORLD_NAMES } = await import('/src/kit/worlds.js'), { HOME_ROOMS } = await import('/src/kit/interior.js'), THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three'));
    const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') }), ctx = { renderer, width: 320, height: 180, aspect: 16 / 9, stage: { actors: [[0, 0]], cameras: [[0, 8]] } };
    for (const [preset, room] of [...HOME_ROOMS.filter((_, i) => !soft || i === 1 || i === 8).map((k) => ['home', k]), ['street']]) {
      const W = createWorld({ preset, ...(room ? { room } : {}), seed: 5, quality: 'draft' }, ctx), ok = W.scene && W.seats.length && W.obstacles.length && W.surfaces && Number.isFinite(W.heightAt?.(0, 0) ?? 0) && W.seats.every((q) => Number.isFinite(q.x + q.z));
      if (!ok) out.bad.push(room ?? preset); W.dispose?.();
    }
    out.names = WORLD_NAMES; const err = (o) => { try { createWorld(o, ctx); return ''; } catch (e) { return e.message; } };
    out.err = [err({ preset: 'home', room: 'garage' }), err({ preset: 'home', time: 'noon' })]; renderer.forceContextLoss();
    // Oturak: yürüyen kişi koltuğa bağlanır ve onun önünde durur; yürüyen mobilyanın içinden geçmez
    let S = null; const at = [], dot = () => { const root = new THREE.Group(); return { root, height: 1, radius: 0.3, apply(q) { root.position.set(q.x, q.y, q.z); at.push([q.x, q.z]); } }; };
    const inst = await mount(film({ id: 'otur', music: false, voices: false, size: [160, 90], set: { preset: 'home', seed: 3, quality: 'draft' }, setup(c) { S = c; }, cast: { a: { kind: 'person', seed: 1, at: [2.6, 1.4] }, me: { actor: dot, at: [-3, 0.6] }, elma: { kind: 'apple', heldBy: 'a' } },
      script: [{ shot: 'wide', a: ['walk', { to: [0.6, -1.4] }], me: ['walk', { to: [3, 0.4], for: 3 }], for: 3 }, { a: ['sit', 'sofa'], for: 2 }] }), { canvas: document.createElement('canvas') });
    for (let f = 12; f < 132; f += soft ? 55 : 10) { await inst.prepareFrame(f); inst.renderFrame(f); }
    await inst.prepareFrame(165); inst.renderFrame(165); // oturma, yürüyüş bitince başlar: yürüyüş hızı değişince sabit bir karede yolda yakalanıyordu, oturduğu ana bakılır
    const W = S.set.world, o0 = W.origin ?? [0, 0], seat = W.seats.filter((q) => q.kind === 'sofa').map((q) => Math.hypot(q.x - o0[0] - S.chars.a.root.position.x, q.z - o0[1] - S.chars.a.root.position.z));
    out.sofa = +Math.min(...seat).toFixed(2); out.inside = at.filter(([x, z]) => W.obstacles.some((T) => Math.hypot(T.x - o0[0] - x, T.z - o0[1] - z) < T.r)).length;
    { const h = S.chars.a.anchor('hands', { kind: 'apple', size: S.chars.elma.size }), e = S.chars.elma.root.getWorldPosition(new THREE.Vector3()); out.held = +Math.hypot(h.x - e.x, h.z - e.z).toFixed(3); } // düz mekânda da eşya gerçek eldedir
    inst.dispose(); inst.renderer.forceContextLoss();
    // Yatak: yanında uyuyan yatağa yatar, yorgan yalnız o yatarken görünür
    if (!soft) { let B = null; const n = await mount(film({ id: 'uyku', music: false, voices: false, size: [160, 90], set: { preset: 'home', room: 'bedroom', seed: 3, quality: 'draft' }, setup(c) { B = c; }, cast: { a: { kind: 'person', seed: 1, at: [0, 0] } }, script: [{ shot: 'wide', for: 0.5 }, { a: 'sleep', for: 4 }] }), { canvas: document.createElement('canvas') });
      const w = B.set.world, bed = w.seats.find((q) => q.lie).lie, o1 = w.origin ?? [0, 0]; out.beds = w.seats.filter((q) => q.lie).length > 0; for (const f of [112]) { await n.prepareFrame(f); n.renderFrame(f); } const p = B.chars.a.root.position; /* önce kenarına oturur, sonra yatar */ out.bed = [+Math.hypot(bed.x - o1[0] - p.x, bed.z - o1[1] - p.z).toFixed(2), +p.y.toFixed(2)]; n.dispose(); n.renderer.forceContextLoss(); }
    // Duvara dayalı tezgâha konan bardak duvarı geri itmez, tezgâhın üstünde durur
    if (!soft) { out.rest = []; for (const room of ['workshop', 'hallway', 'restaurant']) { let B = null; const put = async (at) => { const n = await mount(film({ id: 'bardak', music: false, voices: false, size: [160, 90], set: { preset: 'home', room, seed: 3, quality: 'draft' }, setup(c) { B = c; }, cast: { me: { actor: dot, at: [0, 1] }, cup: { kind: 'cup', at } }, script: [{ shot: 'wide', for: 1 }] }), { canvas: document.createElement('canvas') }); await n.prepareFrame(15); n.renderFrame(15); const w = B.set.world, o2 = w.origin ?? [0, 0], s = w.surfaces.filter((q) => !/sill/.test(q.name)).map((q) => [q.x - o2[0], q.z - o2[1], q.y])[0], y = B.chars.cup.root.getWorldPosition(new THREE.Vector3()).y; n.dispose(); n.renderer.forceContextLoss(); return [s, y]; }; const [s] = await put([0.6, 1]), [, y] = await put([s[0], s[1]]); out.rest.push(Math.abs(y - s[2]) < 0.03); } }
    // Hava ve saat evi değiştirmez: aynı tohumun engelleri ve oturakları aynı yerdedir
    if (!soft) { const place = (o) => { const W2 = createWorld({ preset: 'street', seed: 9, quality: 'draft', ...o }, ctx2), q = JSON.stringify(W2.seats.map((s) => [s.kind, +s.x.toFixed(3), +s.z.toFixed(3)])); W2.dispose?.(); return q; }, r2 = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') }), ctx2 = { ...ctx, renderer: r2 }; const dry = place({}); out.still = [place({ weather: 'snow' }) === dry, place({ weather: 'rain', time: 'night' }) === dry]; r2.forceContextLoss(); }
    return out;
  }, soft);
  if (r.bed) { // yalnız donanımda: yerleşim mantığıdır, piksele bakmaz
  check(`odalar: "sleep" yatağa yatar (${r.bed.join(' / ')} birim)`, [r.beds, r.bed[0] < 1.6, r.bed[1] > 0.3], [true, true, true]);
  check('odalar: duvara dayalı tezgâha konan eşya üstünde durur', r.rest.every(Boolean), true);
  check('sokak: hava ve saat dükkânların ve oturakların yerini değiştirmez', r.still, [true, true]);
  }
  check(`odalar ve sokak: aynı kare her sırada ve her kurulumda aynıdır (${r.ms.join(' / ')} ms)`, r.same, [true, true, true, true]);
  check('odalar ve sokak: her oda oturak, engel, yüzey ve zemin verir', [r.bad, r.names], [[], ['forest', 'lake', 'home', 'street']]);
  check(`odalar: "sit" koltuğa bağlanır (${r.sofa} birim), yürüyen mobilyanın içinden geçmez, eşya eldedir`, [r.sofa < 0.7, r.inside, r.held < 0.03], [true, 0, true]);
  check('odalar: bilinmeyen oda ve saat bilinenleri sayar', [/garage.*living, kitchen/.test(r.err[0]), /noon.*morning/.test(r.err[1])], [true, true]);
}, { heavy: true });

block('forest-friends', 57, async () => {
  // forest-friends, taslak ormanda ve küçük boyda: yeniden kurulum (kareler ters sırayla) ve ayrı sayfa yüklemeleri aynı pikselleri verir; beyaza yanan yer yok.
  // Yazılımsal GL'de (CI) tam orman dakikalar sürer: küçücük bir orman, tek kurulum, küçük kare, sessiz; aynı kare araya başka kare girdikten sonra bir daha çizilir.
  const runs = [];
  for (let i = 0; i < (soft ? 1 : 2); i++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
    runs.push(await p.evaluate(async (turns, soft) => {
      const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { default: json } = await import('/films/forest-friends.json');
      const F = film({ ...json, id: 'ff', set: { ...json.set, quality: 'draft', ...(soft && { radius: 400, inner: 60, segments: 90, motes: 0, rays: { steps: 4 }, shadow: { size: 256 } }) } }), out = [];
      if (soft) F.audio = null;
      for (let k = 0; k < turns; k++) {
        const canvas = document.createElement('canvas'), inst = await mount(F, { canvas, scale: soft ? 0.0625 : 0.125 }), got = {};
        for (const f of k ? [330, 60] : [60, 330]) {
          await inst.prepareFrame(f); inst.renderFrame(f); got[f] = canvas.toDataURL();
          if (!k) { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = c.getContext('2d'); g.drawImage(canvas, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let hot = 0, sum = 0; for (let j = 0; j < d.length; j += 4) { const l = (d[j] + d[j + 1] + d[j + 2]) / 3; sum += l; if (l > 250) hot++; } (got.light ??= []).push([hot / (d.length / 4) < 0.01, sum / (d.length / 4) > 35]); }
        }
        if (soft) { await inst.prepareFrame(60); inst.renderFrame(60); got.again = canvas.toDataURL(); }
        out.push(got); inst.dispose(); inst.renderer.forceContextLoss();
      }
      return out;
    }, i || soft ? 1 : 2, soft));
    await p.close();
  }
  const f1 = runs[0][0], same2 = (a, b) => a[60] === b[60] && a[330] === b[330];
  if (soft) check('forest-friends: kare, araya başka kare girse de aynı pikselleri verir (yazılımsal GL: tek kurulum)', [f1.again === f1[60], f1[60] !== f1[330]], [true, true]);
  else check('forest-friends: yeniden kurulum ve ayrı sayfa yüklemesi aynı pikselleri verir', [same2(f1, runs[0][1]), same2(f1, runs[1][0]), f1[60] !== f1[330]], [true, true, true]);
  check('forest-friends: pozlama ölçülü (beyaza yanmaz, karanlıkta kalmaz)', f1.light, [[true, true], [true, true]]);
}, { heavy: true });

// Geçiş karesi iki sahneyi birlikte çizer. Orman gölge haritasını kendi ön geçişinde çizer ve çizicinin genel gölge ayarını kapatır; ayar öteki
// sahnenin çizimini de kapatırsa onun gölgesi bir önce çizilen kareden kalır: kare, kendinden önce hangi karenin çizildiğine bağlı olur
// (çok sekmeli render'da sekmeden sekmeye, `--changed`de koşudan koşuya değişen pikseller).
block('geçiş karesi saf: önce hangi karenin çizildiğine bağlı değil', 72, async () => {
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const kinds = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js');
    const F = film({ id: 'tr', cast: { bo: { kind: 'robot', at: [-3, 0] } }, scenes: [
      { set: { preset: 'meadow' }, script: [{ shot: 'wide', bo: ['walk', { to: [3, 0] }] }] },
      { via: 'fade', set: { preset: 'forest', seed: 'moss', time: 'dawn', quality: 'draft', radius: 400, inner: 60, segments: 90, motes: 0, rays: { steps: 4 }, shadow: { size: 256 } }, script: [{ shot: 'wide', bo: ['say', 'Here.'] }] }] });
    F.audio = null;
    const canvas = document.createElement('canvas'), inst = await mount(F, { canvas, scale: 0.125 }), cut = Math.round(F.screenplay.scenes[1].start * F.fps), out = [];
    for (const T of [cut - 12, cut - 5, cut + 3]) { const got = new Set(); for (const b of [T - 25, T - 3, 0]) { await inst.prepareFrame(b); inst.renderFrame(b); await inst.prepareFrame(T); inst.renderFrame(T); got.add(canvas.toDataURL()); } out.push(got.size); }
    inst.dispose(); inst.renderer.forceContextLoss();
    return out;
  });
  await p.close();
  check('geçiş: kare üç ayrı kareden gelince de aynı pikseller (geçişten önce, içinde, sonra)', kinds, [1, 1, 1]);
}, { heavy: true });

// ── Aygıt ekranı ile yanık kare, tek kollu hareketin kolu, eksik görsel, reklamda yazım denetimi, başlık yazısı ──
block('denetim: ekran, kol, görsel ve alanlar', 11, async () => {
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const r = await p.evaluate(async () => {
    const { film, promo, TEMPLATES, compileScript, poseOf, createModelActor } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js'), { seededFace } = await import('/src/kit/titleface.js'), out = {};
    const err = (f) => { try { f(); return null; } catch (e) { return e.message; } };
    // Bembeyaz bir ekran yanık sayılmaz; aynı karenin ışığı gerçekten açılınca ekranın dışı yine yakalanır.
    const c = document.createElement('canvas'); c.width = 64; c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 40);
    const inst = await mount(promo({ id: 'w', music: false, format: 'square', shapes: false, brand: { name: 'X', colors: { bg: '#20304a' } }, product: { kind: 'browser', screens: [{ image: c.toDataURL() }] }, scenes: [{ type: 'demo', title: 'A', for: 3 }] }), { canvas: document.createElement('canvas'), scale: 0.25 }), probe = createProbe(inst);
    const E = await probe.exposure(60); out.screen = [E.white > 0.2, E.lost < 0.02];
    probe.dispose(); inst.dispose(); inst.renderer.forceContextLoss();
    const F = await mount(film({ id: 'b', music: false, voices: false, set: 'studio', size: [640, 360], exposure: 9, cast: { a: { kind: 'kid' } }, script: [{ shot: 'wide', for: 1 }] }), { canvas: document.createElement('canvas'), scale: 0.4 }), burnt = createProbe(F);
    out.burnt = (await burnt.exposure(20)).lost > 0.15;
    burnt.dispose(); F.dispose(); F.renderer.forceContextLoss();
    // Rigli modelde "düşün": el, seçilen kolun tarafındadır; öbür kol yerinde kalır.
    const C = compileScript({ cast: { a: { kind: 'model', model: 'robot' } }, script: [{ a: 'think' }] }), bot = await createModelActor({ model: 'robot' }), pose = { ...poseOf(C, 'a', 0.8), armL: 0.12, armR: 0.12, swingL: 0, swingR: 0 };
    const fores = {}; bot.root.traverse((o) => { const m = o.isBone && /^(?:LowerArm|ForeArm)[._]?([LR])$/i.exec(o.name); if (m) fores[m[1].toUpperCase()] = o; });
    const at = (act) => { bot.apply({ ...pose, act }); bot.root.updateMatrixWorld(true); return Object.fromEntries(['L', 'R'].map((s) => [s, fores[s].quaternion.toArray()])); };
    const none = at(null), moved = (arm) => { const q = at({ type: 'think', u: 0.5, env: 1, t0: 0, arm }); return ['L', 'R'].filter((s) => Math.max(...q[s].map((v, i) => Math.abs(v - none[s][i]))) > 0.2).join(); };
    out.arm = [moved(undefined), moved('R'), moved('L')];
    // Eksik görsel derlemede; reklamda yazım yanlışı JavaScript'ten de yakalanır, kullanıcının kendi şablonu kendi alanlarını okur.
    out.missing = [{ image: 'no.png' }, { frames: { idle: 'no-idle.png' } }, { video: 'no.webm' }].map((o) => err(() => compileScript({ cast: { a: { kind: 'cutout', ...o } }, script: [{ a: 'nod' }] })));
    TEMPLATES['own-test'] = (s) => [{ type: 'hero', title: s.myTitle }];
    out.fields = [err(() => promo({ template: 'sale', headlin: 'x', cta: { title: 'a' } }))?.slice(0, 62), err(() => promo({ id: 'own', template: 'own-test', myTitle: 'A' })), err(() => promo({ template: 'own-test', myTitle: 'A', brand: { nme: 'x' } }))?.slice(0, 40)];
    delete TEMPLATES['own-test'];
    const ids = (t) => new Set(Array.from({ length: 80 }, (_, i) => seededFace(i, [t]).id)), low = ids('Hello there'), caps = ids('HELLO THERE');
    out.faces = [low.has('pacifico') || low.has('caveat'), caps.has('pacifico') || caps.has('caveat'), caps.size > 5];
    return out;
  });
  await p.close();
  check('denetim: beyaz arayüz yanık sayılmaz, gerçekten yanan kare sayılır', [r.screen, r.burnt], [[true, true], true]);
  check('rigli model: tek kollu harekette filmin seçtiği kol oynar', r.arm, ['R', 'R', 'L']);
  check('kesme figür: eksik görsel derlemede bildirilir', r.missing, ['no.png', 'no-idle.png', 'no.webm'].map((f) => `Screenplay: cutout "a": films/assets/${f} not found`));
  check('reklam: bilinmeyen alan JavaScript yazımında da yakalanır, kendi şablonun alanları serbesttir', r.fields, ['Promo: unknown field "headlin" (did you mean "headline"? allow', null, 'Promo, brand: unknown field "nme" (did y']);
  check('başlık: büyük harfli başlığa tohumdan el yazısı düşmez', r.faces, [true, false, true]);
});

// ── Denetim (vithree lint), otomatik pozlama, altyazı ve yazı süsleri ──
block('denetim ve pozlama', 46, async () => {
  // Bilerek bozulmuş küçük bir film: 2. adımda yüz bir robotun arkasında (açı elle verildi: verilmese kamera yana kaçardı), 3. adımda kamera robotun içinde.
  const { judge, plan, subjectsAt } = await import('../cli/lint.js');
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const open = (spec, scale) => p.evaluate(async (spec, scale) => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js');
    window.inst = await mount(film({ music: false, ...spec }), { canvas: document.createElement('canvas'), scale }); window.probe = createProbe(window.inst);
    return { T: window.probe.timeline(), subs: await window.probe.subtitles() };
  }, spec, scale);
  const close = () => p.evaluate(() => { window.probe.dispose(); window.inst.dispose(); window.inst.renderer.forceContextLoss(); });
  const bad = { id: 'bad', set: 'studio', cast: { mia: { kind: 'kid', at: [0, 0] }, bolt: { kind: 'robot', at: [0.1, 1.6] } }, script: [{ shot: 'wide', for: 1 }, { shot: { type: 'close', on: 'mia', az: 0 }, for: 1.2 }, { shot: { type: 'close', on: 'bolt', zoom: 0.05 }, for: 1.2 }, { shot: 'close:mia', mia: ['say', 'This is one very long line that somebody wrote without ever thinking about how wide a subtitle can be.'] }] };
  const { T, subs } = await open(bad, 0.2), S = [];
  for (const f of plan(T).filter((f) => f / T.fps < 4)) S.push(await p.evaluate((f, who) => window.probe.frame(f, { subjects: who }), f, subjectsAt(T, f / T.fps)));
  await close();
  const found = judge(S, T, subs).filter((i) => i.level === 'error').map((i) => `${i.where} ${i.code}`);
  check('denetim: kapanan yüz ve içine giren kamera bulunur', ['step 2 occluded', 'step 3 camera-inside'].filter((c) => !found.includes(c)), []);

  // Derideki yanık şerit ve yüzü örten bardak: aynı ölçüm, değeri değiştirilerek.
  const tell = (over, eats = []) => judge(S.filter((s) => s.frame / T.fps < 1.3).map((s) => ({ ...s, actors: { ...s.actors, mia: { ...s.actors.mia, headSeen: 1, headIn: 1, neon: 0, ...over } } })), { ...T, eats }, []).map((i) => i.code).filter((c) => ['burnt-skin', 'prop-over-face'].includes(c)).join(), sip = [{ who: 'mia', t0: 0, t1: 3, what: 'cup', miss: null }];
  check('denetim: derideki yanık şerit ve yüzü örten bardak bildirilir, temiz yüz bildirilmez', [tell({}, sip), tell({ neon: 0.03 }), tell({ headSeen: 0.55, by: 'cup' }, sip)], ['', 'burnt-skin', 'prop-over-face']);
  if (!soft) { // yansıtan zeminli odada da oyuncular ölçülür (yansıma çizimi ikinci çekim sayılınca hiçbiri ölçülmüyordu)
    const { T: T2 } = await open({ id: 'parlak', voices: false, set: { preset: 'home', room: 'living', seed: 3 }, cast: { a: { kind: 'person', age: 'child', at: [0, 1] } }, script: [{ shot: 'full:a', for: 2 }] }, 0.15), s = await p.evaluate((f) => window.probe.frame(f, { subjects: ['a'] }), 40); await close();
    check('denetim: parlak zeminli odada oyuncu ölçülür', [T2.shots.length > 0, s.actors?.a?.inFrame > 0.8], [true, true]);
  }

  // Pozlama ve altyazı seçenekleri: sıra ve kurulum değişse de aynı piksel; otomatik pozlama karanlık filmi aydınlatır.
  const look = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount, textPlane } = await import('/src/core/index.js');
    const base = { id: 'x', music: false, set: { preset: 'studio', backdrop: '#20242c', ground: ['#1a1d24', '#1a1d24', '#1a1d24'] }, cast: { a: { kind: 'blob' } }, script: [{ shot: 'wide', a: ['say', 'Hello there.'], for: 2 }] };
    const shots = async (spec, frames) => {
      const canvas = document.createElement('canvas'), inst = await mount(film({ ...base, ...spec }), { canvas, scale: 0.125 }), out = {}, px = new Uint8Array(inst.width * inst.height * 4);
      for (const f of frames) { await inst.prepareFrame(f); inst.renderFrame(f); inst.readPixels(px); let sum = 0; for (let i = 0; i < px.length; i += 4) sum += px[i] + px[i + 1] + px[i + 2]; out[f] = [canvas.toDataURL(), sum / px.length]; }
      inst.dispose(); inst.renderer.forceContextLoss(); return out;
    };
    const plain = await shots({}, [40]), auto = await shots({ exposure: 'auto' }, [20, 40]), again = await shots({ exposure: 'auto' }, [40]), one = await shots({ exposure: 1 }, [40]);
    const sub = { subtitles: { position: 'top', box: false, uppercase: true } }, s1 = await shots(sub, [20, 40]), s2 = await shots(sub, [40]);
    const word = (o) => { const m = textPlane('Ab', { size: 1, ...o }), c = m.material.map.image; return [c.width, c.toDataURL()]; }, w0 = word({}), w1 = word({ stroke: true, shadow: true, backdrop: true }), w2 = word({ stroke: true, shadow: true, backdrop: true });
    return { same: auto[40][0] === again[40][0], off: plain[40][0] === one[40][0], brighter: auto[40][1] > plain[40][1] * 1.2, sub: [s1[40][0] === s2[40][0], s1[40][0] !== plain[40][0]], text: [w1[1] === w2[1], w1[1] !== w0[1]] };
  });
  await p.close();
  check('pozlama: auto kareden bağımsız sırada aynı pikselleri verir, 1 hiçbir şeyi değiştirmez, karanlık kare aydınlanır', [look.same, look.off, look.brighter], [true, true, true]);
  check('altyazı ve yazı süsleri: seçenekler görünür ve yeniden kurulunca aynıdır', [look.sub, look.text], [[true, true], [true, true]]);
});

// ───────────────────────── Ses akışı: ses listesi · müzik ve efekt ipuçları · replik kimliği ve işleme ─────────────────────────
// (Tarayıcı gerektirmeyen bölümler — kimlik eşleme, içe alma, WSOLA — tests/sound.test.js içindedir.)
block('ses akışı', 2, async () => {
  const warned = [], onWarn = (m) => { if (m.type() === 'warn') warned.push(m.text()); };
  page.on('console', onWarn);
  const a = await page.evaluate(async () => {
    const { renderAudio, encodeWav } = await import('/src/core/audio.js'), { film, compileScript, createBand } = await import('/src/kit/index.js');
    const out = {}, sr = 48000;
    const tone = (f, secs) => { const b = new AudioBuffer({ length: sr * secs, sampleRate: sr }), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = 0.4 * Math.sin((2 * Math.PI * f * i) / sr); const u = new Uint8Array(encodeWav(b)); let s = ''; for (const v of u) s += String.fromCharCode(v); return `data:audio/wav;base64,${btoa(s)}`; };
    const rms = (b, t0, t1) => { const d = b.getChannelData(0); let s = 0, n = 0; for (let i = Math.floor(t0 * sr); i < Math.floor(t1 * sr); i++, n++) s += d[i] * d[i]; return Math.sqrt(s / n); };
    const diff = (x, y) => { const p = x.getChannelData(0), q = y.getChannelData(0); let n = 0; for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) n++; return n; };
    const low = tone(220, 1), high = tone(700, 1);
    const comp = (audio, secs = 3) => ({ id: 'x', fps: 30, durationInFrames: secs * 30, audio });

    // Düz liste: yer, düzey, geçiş, döngü, söz altında kısılan müzik ve listedeki işlev.
    const one = comp([{ file: low, at: 1, gain: 0.5 }]), r1 = (await renderAudio(one, { raw: true })).buffer, r2 = (await renderAudio(one, { raw: true })).buffer;
    out.clip = [rms(r1, 0, 0.98) === 0, Math.abs(rms(r1, 1.1, 1.9) - 0.1414) < 0.002, rms(r1, 2.05, 2.9) === 0, diff(r1, r2)];
    const bed = comp([{ file: low, loop: true, gain: 0.5, fadeIn: 0.5 }, { file: high, at: 1.5, role: 'voice', id: 'e1', text: 'Hi' }]);
    const m = (await renderAudio(bed, { raw: true, stem: 'music' })).buffer, full = await renderAudio(bed);
    out.bed = [rms(m, 0, 0.1) < 0.02, Math.abs(rms(m, 0.6, 1.1) - 0.1414) < 0.003, rms(m, 1.8, 2.4) < 0.06, rms(m, 2.95, 3) < 0.02];
    out.lines = full.lines.map((l) => [l.id, l.text, l.start, l.end, l.recorded]);
    out.level = typeof full.at(50).level;
    let called = 0; await renderAudio(comp([{ file: low }, (ctx, info) => { called = info.duration; }], 1), { raw: true }); out.fn = called;
    out.bad = [];
    for (const list of [[{ file: 'nope.wav' }], [{ file: low, volume: 1 }], [{ file: low, role: 'choir' }]]) { try { await renderAudio(comp(list, 1)); out.bad.push(null); } catch (e) { out.bad.push(e.message.slice(0, 34)); } }

    // Kayıt işleme: pitch/tempo süreyi ve ağız zarfını değiştirir, sentetik ses de aynı ayara uyar; ses iki render'da aynıdır.
    const env = Array(61).fill(0.8), bank = { 'a|Hi there': { duration: 1, env, lead: 0, url: low } };
    const say = (o, voice) => compileScript({ cast: { a: { kind: 'kid', voice } }, voiceBank: bank, lineIds: { 'a|Hi there': 'a-1' }, script: [{ a: ['say', { text: 'Hi there', ...o }] }] }).actors.a.lines[0];
    const plain = say({}), fast = say({ tempo: 1.25, pitch: 3 }, { recording: { tempo: 2, pitch: 1 } });
    out.take = [plain.id, +(plain.end - plain.start).toFixed(3), +(fast.end - fast.start).toFixed(3)];
    const buf = await new OfflineAudioContext(1, 1, sr).decodeAudioData(await (await fetch(low)).arrayBuffer());
    const spoken = async (l) => (await renderAudio(comp((ctx) => l.render(ctx, ctx.destination, buf), 2), { raw: true })).buffer;
    const s1 = await spoken(fast), s2 = await spoken(fast), cross = (b, t0, t1) => { const d = b.getChannelData(0); let n = 0; for (let i = Math.floor(t0 * sr) + 1; i < t1 * sr; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n / (t1 - t0); };
    out.shift = [diff(s1, s2), Math.abs(cross(s1, fast.start + 0.08, fast.start + 0.32) - 220 * 2 ** (4 / 12)) < 12];
    try { say({ tempo: 9 }); out.badTempo = null; } catch (e) { out.badTempo = e.message; }

    // Filmde ipuçları: müzik listesi mark'lara bağlanır; efekt dosyası; kaydı olmayan replikler yalnız banka varken bildirilir.
    const F = film({ id: 'no-bank', cast: { a: { kind: 'kid' } }, music: [{ file: low, level: 1 }, { style: false, from: 'hush', to: 'on', fadeIn: 0.1, fadeOut: 0.1 }], sfx: [{ file: high, at: 'on', gain: 1 }], sfxLevel: 1,
      script: [{ for: 1 }, { mark: 'hush', for: 1 }, { mark: 'on', for: 1.2 }] });
    const k = F.screenplay.marks, fm = (await renderAudio(F, { raw: true, stem: 'music' })).buffer, fs = (await renderAudio(F, { raw: true, stem: 'sfx' })).buffer;
    out.cues = [rms(fm, 0.6, k.hush) > 0.05, rms(fm, k.hush + 0.25, k.on - 0.15) < 1e-3, rms(fm, k.on + 0.2, k.on + 0.8) > 0.05, rms(fs, 0, k.on - 0.05) < 1e-4, rms(fs, k.on + 0.1, k.on + 0.8) > 0.05];
    out.report = [F.screenplay.voices.bank, F.screenplay.voices.missing.length];
    const { compositions } = await import('/src/compositions/index.js'), V = compositions.catch.screenplay.voices;
    out.bank = [V.bank, V.lines.map((l) => l.id), V.missing.length, V.changed.length, V.unused.length];
    try { film({ id: 'q', cast: { a: { kind: 'kid' } }, script: [{ mark: 'x', for: 1 }], sfx: [{ type: 'pop', at: 'y' }] }); out.badMark = null; } catch (e) { out.badMark = e.message; }

    // Efektlerin tümü adıyla çalınır; hiçbir osilatör sınırın dışına çıkmaz (uyarılar aşağıda sayılır).
    await renderAudio(comp((ctx) => { const b = createBand(ctx); for (const [i, n] of Object.keys(b.sfx).entries()) b.play(n, 0.05 + i * 0.03, { gain: 0.5 }); for (let j = 60; j < 128; j += 4) { b.bell(0.5, j); b.keys(0.6, j, 0.1); b.marimba(0.7, j); } }, 1), { raw: true });
    return out;
  });
  page.off('console', onWarn);
  check('ses listesi: at, gain; önü ve arkası sessiz; aynı girdi aynı örnekler', a.clip, [true, true, true, 0]);
  check('ses listesi: döngü, fadeIn, söz altında kısılma, filmin sonunda sönme', a.bed, [true, true, true, true]);
  check('ses listesi: replikler, kare analizi ve listedeki işlev', [a.lines, a.level, a.fn], [[['e1', 'Hi', 1.5, 2.5, true]], 'number', 1]);
  check('ses listesi: olmayan dosya, bilinmeyen seçenek ve rol bildirilir', a.bad, ['Sound file "nope.wav" not found (l', 'audio[0]: unknown option "volume" (', 'audio[0]: unknown role "choir" (kno'].map((m) => m.slice(0, 34)));
  check('replik: kimlik ve işlenmiş kaydın süresi (1 sn / 1,25 / 2)', a.take, ['a-1', 1, 0.4]);
  check('replik: perde istenen kadar kayar ve iki render bit bit aynıdır', a.shift, [0, true]);
  check('replik: sınır dışı tempo bildirilir', a.badTempo, 'Screenplay, step 1: say: tempo must be a number from 0.5 to 2');
  check('ipuçları: müzik mark aralığında susar, efekt dosyası mark anında çalar', a.cues, [true, true, true, true, true]);
  check('ses bankası: bankası olmayan film uyarı vermez; eski banka kimlik kazanır', [a.report, a.bank], [[null, 0], ['catch', ['mango-1', 'plum-1', 'mango-2', 'plum-2'], 0, 0, 0]]);
  check('ipuçları: bilinmeyen mark bilinenleri sayarak hata verir', a.badMark, 'Screenplay: sfx cue 1: unknown mark "y" (known: x; seconds work too)');
  check('ses: hiçbir osilatör frekans sınırını aşmaz', warned.filter((w) => /outside nominal range/.test(w)), []);
});

// ───────────────────────── Sahneleme: yüzü bulan kamera · kaymayan ve dolaşan yürüyüş · kesme figür ─────────────────────────
block('sahneleme ve kesme figür', 17, async () => {
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const st = await p.evaluate(async () => {
    const { film, compileScript, poseOf } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js'), out = {};
    const look = async (spec, asks) => { // [an (sn), kim] → { yüzün kameradan açısı, görünen payı, baş kadrajda mı }
      const inst = await mount(film({ id: 's', music: false, voices: false, set: 'studio', size: [640, 360], ...spec }), { canvas: document.createElement('canvas'), scale: 0.4 }), probe = createProbe(inst), R = [];
      for (const [t, who] of asks) { const s = await probe.frame(Math.round(t * 30), { subjects: [who] }), F = s.actors?.[who] ?? s.facts?.[who]; R.push(F ? [Math.round(F.turned ?? 999), +(F.headSeen ?? 0).toFixed(2), +(F.headIn ?? 0).toFixed(2)] : Object.keys(s)); }
      probe.dispose(); inst.dispose(); inst.renderer.forceContextLoss(); return R;
    };
    // Hayvanın orta ve yakın çekimi: kameraya sırtı dönük dursa da yüzü görünür, baş kadrajın içinde ve (orta çekimde) üst yarısındadır; fareden ineğe her boyda.
    out.beasts = [];
    for (const [n, a] of Object.entries({ mouse: { kind: 'animal', species: 'mouse' }, cat: { kind: 'cat', breed: 'tabby' }, dog: { kind: 'dog', breed: 'retriever' }, deer: { kind: 'animal', species: 'deer' }, cow: { kind: 'animal', species: 'cow' } })) for (const fc of [1.57, 3.14]) for (const sh of ['medium', 'close']) {
      const inst = await mount(film({ id: 's', music: false, voices: false, set: 'studio', size: [640, 360], cast: { a: { ...a, style: 'real', at: [0, 0], facing: fc } }, script: [{ shot: `${sh}:a`, for: 2 }] }), { canvas: document.createElement('canvas'), scale: 0.4 }), probe = createProbe(inst), s = await probe.frame(30, { subjects: ['a'] }), F = s.actors?.a ?? s.facts?.a ?? {}, b = F.headBox ?? [0, 0, 0, 0];
      if (!(F.turned < 75 && F.headIn > 0.95 && F.headSize >= (sh === 'close' ? 0.22 : 0.15) && b[0] > 0.04 && b[2] < 0.96 && (sh === 'close' || (b[1] + b[3]) / 2 > 0.5))) out.beasts.push(`${n} ${fc} ${sh}: turned ${Math.round(F.turned)} in ${F.headIn} size ${(F.headSize ?? 0).toFixed(2)} box ${b.map((v) => v.toFixed(2))}`);
      probe.dispose(); inst.dispose(); inst.renderer.forceContextLoss();
    }
    // Arkasındakine dönen oyuncunun yakın çekimi yüzünü gösterir; omuz üstünde araya giren üçüncü kişi yüzü kapatmaz; zıplayış kadrajda kalır.
    out.close = await look({ cast: { a: { kind: 'kid', at: [0, 1] }, b: { kind: 'kid', at: [0.4, -3] } }, script: [{ shot: 'close:a', a: ['say', { text: 'Ten spirals and ten wishes.', to: 'b' }] }] }, [[1.4, 'a']]);
    out.over = await look({ cast: { a: { kind: 'kid', at: [2.6, 0] }, b: { kind: 'kid', at: [-2.4, 0] }, c: { kind: 'kid', at: [-0.8, 0] } }, script: [{ shot: 'over:a,b', b: ['say', 'Are you okay over there?'] }] }, [[1.2, 'b']]);
    out.jump = await look({ cast: { a: { kind: 'bird', at: [2.4, 0] }, b: { kind: 'kid', at: [-2, 0] } }, script: [{ shot: 'wide', a: ['jump', 2.4] }] }, [[0.8, 'a']]);
    out.lap = await look({ cast: { a: { kind: 'person', seed: 'ann', at: [-2.5, 0.2] }, rex: { kind: 'dog', breed: 'beagle', style: 'real', at: [0.2, 0], facing: 1.57 }, water: { kind: 'bowl', fill: 'water', at: [1.3, 0.1] } }, script: [{ shot: 'medium:rex', rex: ['drink', 'water'] }, { for: 0.5 }] }, [[1.7, 'rex'], [2.2, 'rex'], [2.85, 'rex']]);

    // Yürüyüş: lead 0 ya da eylemin hemen ardından; gövde yola dönmeden ayak yola çıkmaz. Yan hız / hız.
    const slide = (C, n) => { let worst = 0; for (const m of C.actors[n].moves) for (let t = m.t0; t < m.t1; t += 1 / 60) { const p = poseOf(C, n, t), q = poseOf(C, n, t + 1 / 60), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d > 0.004) worst = Math.max(worst, Math.abs(Math.cos(p.rotY) * dx - Math.sin(p.rotY) * dz) / d); } return worst; };
    const kid = { a: { kind: 'kid', at: [-2, 0] }, b: { kind: 'kid', at: [3, 1.5] } };
    const S = [{ lead: 0, cast: kid, script: [{ a: ['walk', { to: [2, 0] }] }] }, { cast: kid, script: [{ a: 'nod' }, { a: ['walk', { to: [-2, -3] }] }, { a: ['walk', { to: [2, -3] }] }] }, { lead: 0, cast: { a: { kind: 'dog', at: [0, 0] } }, script: [{ a: ['run', { to: [-4, -1] }] }] }].map((s) => slide(compileScript(s), 'a'));
    out.slide = S.map((v) => v < 0.35); out.slides = S.map((v) => +v.toFixed(2));

    // Engel: yoldaki oyuncunun ve dekorun çevresinden dolaşır; dolu hedef en yakın boş yere alınır ve bildirilir; süre yolun gerçek boyunu izler.
    const O = (extra, to = [3, 0]) => compileScript({ lead: 0, set: { preset: 'studio', props: extra }, cast: { a: { kind: 'kid', at: [-3, 0] }, c: { kind: 'kid', at: extra.length ? [0, 5] : [0, 0] } }, script: [{ a: ['walk', { to }] }] });
    const gap = (C, x, z) => { const m = C.actors.a.moves[0]; let g = 9; for (let t = m.t0; t <= m.t1; t += 1 / 60) { const p = poseOf(C, 'a', t); g = Math.min(g, Math.hypot(p.x - x, p.z - z)); } return g; };
    const person = O([]), rock = O([{ type: 'rock', at: [0, 0], scale: 1.5 }]), full = O([{ type: 'rock', at: [3, 0] }]), open = O([{ type: 'rock', at: [0, 6] }]), end = poseOf(rock, 'a', 99);
    out.avoid = [gap(person, 0, 0) > 0.6, gap(rock, 0, 0) > 0.8, Math.hypot(end.x - 3, end.z) < 1e-6, person.warnings.length, full.warnings.length, Math.hypot(full.actors.a.moves[0].to[0] - 3, full.actors.a.moves[0].to[1]) > 0.4, person.duration >= open.duration && person.duration < open.duration + 1.5]; /* dolanan yol biraz uzundur: süre yolun gerçek boyundan gelir, kimse hızlanmaz */
    out.warn = full.warnings[0]?.replace(/Moved to .*/, '');

    const bad = (c) => { try { compileScript({ cast: { a: { kind: 'cutout', ...c } }, script: [{ a: 'nod' }] }); return null; } catch (e) { return e.message; } };
    out.bad = [bad({}), bad({ image: 'x.png', frames: { talk: 1 } }), bad({ image: 'x.png', faces: 'up' })];
    return out;
  });
  // Kesme figür: test çizimi sayfada yapılır. Yeniden kurulum, ters sıra ve ayrı sayfa yüklemesi aynı pikselleri verir.
  const paper = async (frames) => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js');
    const art = (mouth) => { const c = document.createElement('canvas'); c.width = 60; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#c0392b'; g.fillRect(15, 45, 30, 50); g.fillStyle = '#f5cba7'; g.beginPath(); g.arc(30, 28, 20, 0, 7); g.fill(); g.fillStyle = '#222222'; g.fillRect(38, 22, 6, 6); if (mouth) g.fillRect(34, 36, 10, 8); return c.toDataURL(); };
    const spec = { id: 'cut', music: false, voices: false, size: [640, 360], set: 'studio', cast: { a: { kind: 'cutout', frames: { idle: art(0), talk: art(1) }, at: [-1.4, 0] }, b: { kind: 'kid', at: [1.6, 0] } }, script: [{ shot: 'wide', a: ['say', 'Hello, I am made of paper.'] }, { a: ['walk', { to: [-3, 0.5] }] }, { a: 'fall' }] };
    const shoot = async (list) => { const canvas = document.createElement('canvas'), inst = await mount(film(spec), { canvas, scale: 0.4 }), got = {}; for (const f of list) { await inst.prepareFrame(f); inst.renderFrame(f); got[f] = canvas.toDataURL(); } inst.dispose(); inst.renderer.forceContextLoss(); return got; };
    return shoot(frames);
  };
  const other = await browser.newPage();
  await other.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const c1 = await p.evaluate(paper, [20, 45, 80, 110]), c2 = await p.evaluate(paper, [110, 80, 45, 20]), c3 = await other.evaluate(paper, [80, 45]);
  const cut = [Object.keys(c1).every((k) => c1[k] === c2[k]), Object.keys(c3).every((k) => c1[k] === c3[k]), new Set(Object.values(c1)).size];
  await other.close(); await p.close();
  check(`kadraj: orta çekim, içen hayvanın yere inen başını izler (baş kadrajda: ${st.lap.map((v) => v[2]).join(' ')})`, st.lap.map((v) => v[2] > 0.95), [true, true, true]);
  check('sahneleme: hayvanın orta ve yakın çekimi yüzünü gösterir (yandan ve arkadan duran fare, kedi, köpek, geyik, inek: yüz kameradan en çok 75° dönük, baş kadrajda, orta çekimde üst yarıda ve karenin en az yüzde 15 kadarı)', st.beasts, []);
  check('sahneleme: yakın çekim yüzü bulur, omuz üstü yüzü açar, zıplayış kadrajda kalır', [st.close[0][0] < 60, st.over[0][1] > 0.75, st.jump[0][2] > 0.95], [true, true, true]);
  check('sahneleme: lead 0 ve eylemden hemen sonra yürüyüşte ayak yana kaymaz', st.slide, [true, true, true]);
  check('sahneleme: yürüyen engelin çevresinden dolaşır, dolu hedef yakına alınır, süre yolun boyunu izler', [st.avoid, st.warn], [[true, true, true, 0, 1, true, true], 'Screenplay, step 1: a cannot stand at [3, 0]: the rock is there. ']);
  check('kesme figür: yeniden kurulum, kare sırası ve ayrı sayfa yüklemesi aynı pikselleri verir; yanlış alanlar bildirilir', [cut, st.bad], [[true, true, 4], ['Screenplay: cutout "a": needs an "image" (or "frames", or a "video"): a file in films/assets/', 'Screenplay: cutout "a": frames.talk must be a file name or a list of file names (a row number needs "grid")', 'Screenplay: cutout "a": unknown "faces" "up" (known: right, left, front)']]);
  console.log(`    yüz açısı ${st.close[0][0]}° · omuz üstünde görünen yüz ${st.over[0][1]} · yan kayma ${st.slides.join(', ')}`);
});

// ───────────────────────── Oturak engeldir · eşyanın tek boyu · insan yanında doğal boylar · satırlı başlık · altyazı sayfaları ─────────────────────────
block('oturak, boylar, başlık satırları ve altyazı sayfaları', 6, async () => {
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const r = await p.evaluate(async () => {
    const { film, compileScript, poseOf, seatCircles, findClashes } = await import('/src/kit/index.js'), { mount, Subtitles } = await import('/src/core/index.js'), out = {};
    const nell = { kind: 'person', at: [-3, 0] }, cast = { nell, rusk: { kind: 'animal', species: 'fox', at: [3, 0.4] }, apple: { kind: 'apple' } };
    // Oturan önünden yaklaşır; başkasının yolu oturağın içinden geçmez.
    const C = compileScript({ lead: 0, set: 'meadow', cast, script: [{ nell: ['walk', { to: [0.5, 0] }] }, { nell: ['sit', 'log'] }, { rusk: ['walk', { to: [-3, -0.6] }] }, { nell: 'stand' }] });
    const O = C.seats.flatMap(seatCircles), inside = (n, a, b) => { let k = 0; for (let t = a; t < b; t += 1 / 30) { const q = poseOf(C, n, t); if (O.some((o) => Math.hypot(q.x - o.x, q.z - o.z) < o.r)) k++; } return k; };
    out.seat = [O.length > 0, inside('nell', 0, C.actors.nell.sits[0][0]), inside('rusk', 0, C.end), findClashes(C).length, C.steps[2].t - C.steps[1].t >= 1.5];
    out.scale = [C.actors.rusk.spec.scale, C.actors.apple.spec.scale, compileScript({ cast: { rusk: { ...cast.rusk, scale: 1 }, nell }, script: [{ rusk: 'nod' }] }).actors.rusk.spec.scale, compileScript({ cast: { rusk: cast.rusk }, script: [{ rusk: 'nod' }] }).actors.rusk.spec.scale ?? 1];
    // Denetim iç içe duranı bulur, yan yana duranı bulmaz.
    const pair = (d) => findClashes(compileScript({ set: 'meadow', cast: { a: { kind: 'kid', at: [0, 0] }, b: { kind: 'kid', at: [d, 0] } }, script: [{ a: 'nod', for: 2 }] })).map((c) => [c.who, c.by]);
    out.clash = [pair(0.3), pair(1.6)];
    // Tilki elmayı taşır, bırakır: dünya boyu değişmez.
    const inst = await mount(film({ id: 'x', music: false, voices: false, set: 'meadow', size: [320, 180], cast, script: [{ rusk: ['hold', 'apple'] }, { rusk: ['walk', { to: [1, 0] }] }, { rusk: ['drop', 'apple'], for: 1 }, { shot: 'wide', title: 'THE LAST\nAPPLE', for: 2 }] }), { canvas: document.createElement('canvas'), scale: 0.5 });
    const sizes = new Set(), G = inst.renderer, draw = G.render.bind(G);
    G.render = (s, c) => { s.traverseVisible((o) => { if (o.userData.actor === 'apple') { o.updateWorldMatrix(true, false); sizes.add(Math.hypot(...o.matrixWorld.elements.slice(0, 3)).toFixed(3)); } }); draw(s, c); };
    for (let f = 0; f < inst.comp.durationInFrames; f += 6) inst.renderFrame(f);
    out.sizes = sizes.size; inst.dispose(); inst.renderer.forceContextLoss();
    // Uzun anlatım: sayfalar sırayla, boşluksuz, konuşma bitene kadar; sığan satır aynen kalır.
    const text = 'Every autumn she walked to the log, and every autumn she brought two apples: one for herself, one for the friend who no longer came. This year she walked alone. '.repeat(3).trim();
    const L = new Subtitles([{ from: 0, to: 613, end: 600, text }, { from: 700, to: 760, text: 'Short.' }], { aspect: 16 / 9 }), P = L.lines.filter((l) => l.from < 700);
    out.pages = [P.length > 3, P.map((l) => l.text).join(' ') === text, P.every((l, i) => !i || l.from === P[i - 1].to), P.at(-1).to, P.every((l) => L.layout(l).fits && L.layout(l).rows.length <= 2), L.lines.at(-1).text];
    return out;
  });
  await p.close();
  check('oturak: oturan önünden gelir, başkasının yolu içinden geçmez, sit adımı oturacak kadar sürer', r.seat, [true, 0, 0, 0, true]);
  check('boylar: insan yanında tilki ve elma doğal boyda; scale geçer; insan yoksa 1', r.scale, [0.5, 0.28, 1, 1]);
  check('boylar: ağızda, yolda ve yerde elma aynı boyda; satırlı başlıklı film kurulur', r.sizes, 1);
  check('denetim: iç içe duran iki oyuncu bulunur, yan yana duran bulunmaz', r.clash, [[['a', 'b']], []]);
  check('altyazı: uzun anlatım konuşmayı izleyen iki satırlık sayfalara bölünür', r.pages, [true, true, true, 613, true, 'Short.']);
});

// ───────────────────────── İnsan (kind: person): her eylem · ayrı sayfa yüklemesinde aynı pikseller ─────────────────────────
block('eşlik: peşinden gitme ve okşama', 30, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film, compileScript } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { judgeMotion } = await import('/src/kit/motionlint.js'), { toonHead, findClashes } = await import('/src/kit/film.js');
    const out = { bad: [], motion: [] }, P = (age, x, o = {}) => ({ kind: 'person', age, at: [x, 0], ...o });
    const run = async (id, cast, script, fn) => {
      const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp), at = (n, k, f) => { const A = M.actors[n], i = (f * A.names.length + Math.max(0, A.names.indexOf(k))) * 3; return [A.P[i], A.P[i + 1], A.P[i + 2]]; };
      for (const x of judgeMotion(M)) if (x.code === 'pop' || x.code === 'foot-slide') out.motion.push(`${id} f${x.frame}: ${x.message}`);
      const v = fn({ C, M, at }); const R = inst.renderer; inst.dispose(); R.forceContextLoss(); return v;
    };
    // Peşinden gitme: köpek yürüyen insanın yanında kalır (aralık yürüyüşün ortasında ve sonunda), sonraki adımda da sürer; kendi eylemiyle biter.
    out.follow = await run('follow', { a: P('adult', -3), d: { kind: 'dog', at: [-3, 1] }, k: P('child', -3.6, { at: [-3.6, -1] }) }, [{ d: ['follow', 'a'], k: ['follow', { who: 'a', side: 'behind', gap: 1.2 }] }, { a: ['walk', { to: [1, 0] }] }, { a: ['walk', { to: [3, 1.5] }], d: ['say', 'Woof.'] }, { d: 'sit' }, { a: ['walk', { to: [0, 0] }] }], ({ C, M, at }) => {
      const gap = (n, f) => Math.hypot(at(n, 'hips', f)[0] - at('a', 'hips', f)[0], at(n, 'hips', f)[2] - at('a', 'hips', f)[2]), m = C.actors.a.moves, mid = (x) => Math.round(((x.t0 + x.t1) / 2) * M.fps), end = (x) => Math.round((x.t1 + 0.6) * M.fps), dm = C.actors.d.moves;
      return { moves: [dm.length, C.actors.k.moves.length], gaits: [dm[0].quadGait, C.actors.k.moves[0].run], dog: [gap('d', mid(m[0])), gap('d', end(m[0])), gap('d', mid(m[1])), gap('d', end(m[1]))].map((v) => +v.toFixed(2)), kid: [gap('k', mid(m[0])), gap('k', end(m[0]))].map((v) => +v.toFixed(2)), warn: C.warnings };
    });
    // Engel: lider bir eşyanın çevresinden dolanır, köpek yanında kalır. Zincir (a → b → c): üçü de yürür, sıra bozulmaz. Tez yürüyen yetişkinin yanında çocuk koşar adım gider.
    // Uzakta başlayan: önce yetişir (hiçbir karede koşu hızını aşmaz), sonra yerini alır.
    const hip = (x, n, f) => x.at(n, 'hips', f), gapOf = (x, n, m, f) => Math.hypot(hip(x, n, f)[0] - hip(x, m, f)[0], hip(x, n, f)[2] - hip(x, m, f)[2]), endOf = (x, n) => Math.round((Math.max(...x.C.actors[n].moves.map((q) => q.t1)) + 0.4) * x.M.fps), top = (x, n) => { let v = 0; for (let f = 1; f < x.M.frames; f++) v = Math.max(v, Math.hypot(hip(x, n, f)[0] - hip(x, n, f - 1)[0], hip(x, n, f)[2] - hip(x, n, f - 1)[2]) * x.M.fps); return v; };
    out.more = {
      detour: await run('follow-detour', { a: P('adult', -3), d: { kind: 'dog', at: [-3, 1] }, g: { kind: 'gift', at: [0, 0] } }, [{ d: ['follow', 'a'] }, { a: ['walk', { to: [3, 0] }] }], (x) => { const m = x.C.actors.a.moves[0], f = Math.round(((m.t0 + m.t1) / 2) * x.M.fps); return { path: m.path?.length > 2 || Math.abs(hip(x, 'a', f)[2]) > 0.3, mid: +gapOf(x, 'd', 'a', f).toFixed(2), end: +gapOf(x, 'd', 'a', endOf(x, 'd')).toFixed(2), warn: x.C.warnings }; }),
      chain: await run('follow-chain', { a: P('adult', -1), b: P('child', -2.4), c: { kind: 'dog', at: [-3.8, 0] } }, [{ c: ['follow', { who: 'b', side: 'behind' }], b: ['follow', { who: 'a', side: 'behind' }] }, { a: ['walk', { to: [3.5, 0.5] }] }], (x) => { const f = endOf(x, 'c'); return { moves: ['a', 'b', 'c'].map((n) => x.C.actors[n].moves.length), ab: +gapOf(x, 'b', 'a', f).toFixed(2), bc: +gapOf(x, 'c', 'b', f).toFixed(2), order: hip(x, 'a', f)[0] > hip(x, 'b', f)[0] && hip(x, 'b', f)[0] > hip(x, 'c', f)[0], warn: x.C.warnings }; }),
      brisk: await run('follow-brisk', { a: P('adult', -3), k: P('child', -3, { at: [-3, 1] }) }, [{ k: ['follow', 'a'] }, { a: ['walk', { to: [3, 0], for: 3.2 }] }], (x) => ({ run: !!x.C.actors.k.moves[0].run, lead: !!x.C.actors.a.moves[0].run, end: +gapOf(x, 'k', 'a', endOf(x, 'k')).toFixed(2) })),
      far: await run('follow-far', { a: P('adult', 0), k: P('child', -5, { at: [-5, 1.5] }) }, [{ k: ['follow', 'a'] }, { a: ['walk', { to: [2, 0] }] }], (x) => ({ top: +top(x, 'k').toFixed(2), late: x.C.actors.k.moves[0].t1 > x.C.actors.a.moves[0].t1 + 0.3, end: +gapOf(x, 'k', 'a', endOf(x, 'k')).toFixed(2) })),
    };
    // Okşama: el köpeğin başına, çocuğun başına, yetişkinin omzuna değer (elin en yakın anı, okşananın boyuna oranla).
    const touch = ({ C, M, at }, who, joint) => { const x = C.actors.a.acts.find((q) => q.type === 'pat'); let best = 9; for (let f = Math.round(x.tc * M.fps); f <= Math.round(x.tl * M.fps); f++) best = Math.min(best, Math.hypot(...at('a', 'right hand', f).map((v, i) => v - at(who, joint, f)[i]))); return [+(best / M.actors[who].h).toFixed(2), !!C.actors[who].pats?.length, x.n]; };
    out.pat = [await run('pat-dog', { a: P('adult', -2), d: { kind: 'dog', at: [0.5, 0.4] } }, [{ a: ['pat', 'd'] }, { for: 0.5 }], (x) => touch(x, 'd', 'head')), await run('pat-child', { a: P('adult', -1.5), k: P('child', 0.5) }, [{ a: ['pat', { who: 'k', for: 2 }] }, { for: 0.5 }], (x) => touch(x, 'k', 'head')), await run('pat-adult', { a: P('adult', -1.5), k: P('elder', 0.4) }, [{ a: ['pat', 'k'] }, { for: 0.5 }], (x) => touch(x, 'k', 'chest'))];
    // Oturan okşanan: el başın o andaki yerine iner. Çizgi karakter okşayan: eli de insanınki kadar yakına gelir. Oturan okşayan uzaktaysa önce kalkması söylenir.
    out.pat2 = [await run('pat-seated', { a: P('adult', -1.5), k: P('child', 0.5) }, [{ k: 'sit', for: 2 }, { a: ['pat', { who: 'k', for: 2 }] }, { for: 0.5 }], (x) => touch(x, 'k', 'head'))];
    out.seated = (() => { try { compileScript({ cast: { a: P('adult', 0), d: { kind: 'dog', at: [2.5, 0] } }, script: [{ a: 'sit', for: 2 }, { a: ['pat', 'd'] }] }); return null; } catch (e) { return e.message; } })();
    // Elin yüzeye uzaklığı: her değme karesinde elin (bilek ya da el topu) yeri, o karede değeceği yüzey noktasına ölçülür (okşayanın boyuna oranla). İnsan ve çizgi karakter aynı ölçüyle.
    const { poseOf } = await import('/src/kit/film.js');
    const surf = ({ C, M, at }) => { const x = C.actors.a.acts.find((q) => q.type === 'pat'); let worst = 0; for (let f = Math.round((x.tc + 0.05) * M.fps); f <= Math.round((x.tl - 0.05) * M.fps); f++) { const ps = poseOf(C, 'a', f / M.fps, 112, null), w = ps.patAt, h = at('a', ps.patHand ?? 'right hand', f); worst = Math.max(worst, Math.hypot(h[0] - w[0], h[1] - w[1], h[2] - w[2])); } return +(worst / M.actors.a.h).toFixed(3); };
    // Köpeğini okşayan çocuk onun içinde sayılmaz (dairesi boyuyla küçülür); gerçekten içinde duran yine bildirilir.
    out.kidDog = [await run('kid-beagle', { a: P('child', -1.5), d: { kind: 'dog', style: 'real', breed: 'beagle', at: [0, 0.8] } }, [{ a: ['pat', 'd'] }, { for: 0.5 }], ({ C }) => findClashes(C).length), await run('kid-in-beagle', { a: P('child', -0.2, { at: [-0.2, 0.85] }), d: { kind: 'dog', style: 'real', breed: 'beagle', at: [0, 0.8] } }, [{ for: 1.5 }], ({ C }) => findClashes(C).length > 0)];
    // Hayvanın çizildiği yere bakılır: kameraya bakan ineğin gövdesi başının arkasında değil, yanındadır. Gövdesinin içinde duran bildirilir, bir metre yanında duran bildirilmez. Uzaklık: kalça ile ineğin gövdesi arası, gövde yarıçapına göre.
    out.inCow = []; for (const at of [[-0.5, 0.8], [0.5, 0.2]]) out.inCow.push(await run('in-cow', { a: P('adult', at[0], { at }), d: { kind: 'animal', species: 'cow', style: 'real', at: [0, 0.8] } }, [{ for: 1.5 }], ({ C, at }) => { const h = at('a', 'hips', 25), b = at('d', 'body', 25); return [+(Math.hypot(h[0] - b[0], h[2] - b[2]) / C.actors.d.shape.bodyR).toFixed(2), findClashes(C).length > 0]; }));
    // İzleyenin lidere bakışı: lider arkadan gelirken (açı ±π'den geçer) baş tek karede öbür yana fırlamaz.
    out.glance = await run('glance', { a: P('child', -1.5, { at: [-1.5, 0.5] }), d: { kind: 'dog', style: 'real', breed: 'beagle', at: [0, 0.8] } }, [{ d: ['follow', 'a'] }, { a: ['walk', { to: [2, 0.5] }] }, { for: 0.5 }], ({ C, M }) => { let top = 0; for (let f = 1; f < Math.round(C.duration * M.fps); f++) top = Math.max(top, Math.abs(poseOf(C, 'd', f / M.fps, 112, null).headYaw - poseOf(C, 'd', (f - 1) / M.fps, 112, null).headYaw)); return +top.toFixed(2); });
    out.surf = [await run('surf-dog', { a: P('adult', -2), d: { kind: 'dog', style: 'real', breed: 'retriever', at: [0.5, 0.4] } }, [{ a: ['pat', 'd'] }, { for: 0.5 }], surf), await run('surf-child', { a: P('adult', -1.5), k: P('child', 0.5) }, [{ a: ['pat', { who: 'k', for: 2 }] }, { for: 0.5 }], surf), await run('surf-cat', { a: P('adult', -2), d: { kind: 'cat', style: 'real', breed: 'tabby', at: [0.5, 0.4] } }, [{ a: ['pat', 'd'] }, { for: 0.5 }], surf)];
    // Çizgi karakter okşayan: kısa, dirseksiz koluyla da eli yüzeydedir (gövdesi öne eğilir); gövdesi karşıdakinin içine girmez (kalçası, okşananın başından ve gövdesinden uzak).
    const apart = (x, who, joint) => { const q = x.C.actors.a.acts.find((y) => y.type === 'pat'), f = Math.round(((q.tc + q.tl) / 2) * x.M.fps), h = x.at('a', 'hips', f), o = x.at(who, joint, f); return +Math.hypot(h[0] - o[0], h[2] - o[2]).toFixed(2); };
    const headR = (x, n) => { const a = x.C.actors[n], sc = a.spec.scale ?? 1; return a.shape ? a.shape.headR ?? 0.3 * sc : a.spec.kind === 'person' ? 0.075 * x.M.actors[n].h : toonHead(a); }; /* çizgi karakterin baş yarı eni modelden ölçülür (film.js → toonHead) */
    const heads = (x) => { const q = x.C.actors.a.acts.find((y) => y.type === 'pat'); let best = 9; for (let f = Math.round(q.tc * x.M.fps); f <= Math.round(q.tl * x.M.fps); f++) { const h = x.at('a', 'head', f), o = x.at('d', 'head', f); best = Math.min(best, Math.hypot(h[0] - o[0], h[1] - o[1], h[2] - o[2])); } return +(best / (headR(x, 'a') + headR(x, 'd'))).toFixed(2); };
    out.toon = [];
    for (const [id, cast, who, joint] of [['surf-kid-dog', { a: { kind: 'kid', at: [-2, 0] }, d: { kind: 'dog', at: [0.5, 0.4] } }, 'd', 'head'], ['surf-robot-kid', { a: { kind: 'robot', at: [-2, 0] }, d: { kind: 'kid', at: [0.5, 0] } }, 'd', 'chest'], ['surf-blob-cat', { a: { kind: 'blob', at: [-2, 0.3] }, d: { kind: 'cat', at: [0.5, 0], facing: -1.57 } }, 'd', 'head'], ['surf-bird-critter', { a: { kind: 'bird', at: [2, 0.5] }, d: { kind: 'critter', at: [0, 0], scale: 0.7 } }, 'd', 'head'], ['surf-critter-retriever', { a: { kind: 'critter', at: [-2, 0] }, d: { kind: 'dog', style: 'real', breed: 'retriever', at: [0.5, 0.4] } }, 'd', 'head']])
      out.toon.push(await run(id, cast, [{ a: ['pat', 'd'] }, { for: 0.5 }], (x) => [surf(x), apart(x, who, joint), heads(x), `${headR(x, 'a').toFixed(2)}+${headR(x, 'd').toFixed(2)}`]));
    // Başlar da iç içe girmez: iki başın en yakın anındaki uzaklığı, yarıçapları toplamına oranla (hayvanın yarıçapı biçiminden, çizgi karakterinki türünden).
    out.seatedToon = await run('surf-kid-sits-dog', { a: { kind: 'kid', at: [0, 0] }, d: { kind: 'dog', at: [-1.25, 0.55], facing: 1.57 } }, [{ a: 'sit', for: 1.6 }, { a: ['pat', 'd'] }, { for: 0.5 }], (x) => [surf(x), heads(x), x.C.warnings.length]);
    out.seatedLeft = await run('surf-kid-sits-dog-left', { a: { kind: 'kid', at: [0, 0] }, d: { kind: 'dog', at: [1.3, 0.55], facing: -1.2 } }, [{ a: 'sit', for: 1.6 }, { a: ['pat', 'd'] }, { for: 0.5 }], (x) => [surf(x), heads(x), poseOf(x.C, 'a', x.C.actors.a.acts.find((q) => q.type === 'pat').tc + 0.3, 112, null).patHand]);
    const knee = (x) => { const A = x.C.actors.a.acts.find((q) => q.type === 'pat'), S = new Set(); let side = 0; for (let t = A.tc - 0.3; t <= A.tc + 0.6; t += 0.1) { const ps = poseOf(x.C, 'a', t, 112, null); if ((ps.kneel ?? 0) > 0.05) S.add(`${ps.kneelHalf ? ps.kneelFoot ?? 1 : 0}|${ps.patHand ?? 'right hand'}`); } const ps = poseOf(x.C, 'a', A.tc + 0.2, 112, null), d = poseOf(x.C, 'd', A.tc + 0.2, 112, null); return [surf(x), [...S].join(' '), +(ps.z - d.z).toFixed(2)]; };
    out.kneelAcross = await run('surf-kneel-across', { a: { kind: 'person', seed: 'ann', age: 'adult', at: [0, 0], facing: 1.57 }, d: { kind: 'cat', style: 'real', at: [0.7, 0.5], facing: 0 } }, [{ a: ['pat', 'd'] }, { for: 0.5 }], knee);
    out.kneelSide = await run('surf-kneel-side', { a: { kind: 'person', seed: 'mia', at: [0, 0], facing: 1.57 } /* yaşı yazılmamış kişi: ölçüleri tariften çözülür (eskiden çöküyordu) */, d: { kind: 'cat', style: 'real', at: [1.0, 0.3], facing: -1.57 } }, [{ a: ['pat', 'd'] }, { for: 0.5 }], knee);
    out.kneelSit = await run('surf-kneel-sit', { a: { kind: 'person', seed: 'mia', at: [0, 0], facing: 1.57 }, d: { kind: 'cat', style: 'real', at: [1.0, 0.3], facing: -1.57 } }, [{ d: 'sit', for: 1.2 }, { a: ['pat', 'd'] }, { for: 0.5 }], knee);
    // Kendiliğinden yaklaşma mobilyayı yerinden etmez: oturma odasında sehpadaki bardağa uzaktan `pick` yazılınca sehpa yerinde, bardak üstünde kalır; uyarı çıkmaz.
    out.table = await (async () => { const comp = film({ id: 'table-pick', music: false, voices: false, size: [320, 180], set: { preset: 'home', room: 'living', time: 'day', quality: 'draft' }, cast: { a: P('adult', -1.6, { at: [-1.6, -0.1] }), c: { kind: 'cup', at: [0, -1.0] } }, script: [{ a: ['pick', 'c'] }, { for: 0.4 }] }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], v = { y: +poseOf(C, 'c', 0.1, 112, null).y.toFixed(2), rest: +(C.restAt?.(0, -1.0) ?? 0).toFixed(2), warn: C.warnings.length, held: !!poseOf(C, 'a', C.actors.a.acts.at(-1).t1 + 0.2, 112, null).hold }; const R = inst.renderer; inst.dispose(); R.forceContextLoss(); return v; })();
    // Kovalayan ve izleyen hayvanların gövdeleri (burun, baş, gövde, sağrı daireleri) iç içe geçmez: yan yana koşu, geri dönen lider, yolların kesişmesi. Ölçü: derinlik / yarıçaplar toplamı, 15 kare/sn.
    { const { bodyCircles } = await import('/src/kit/film.js'), B = (k, at) => ({ ...(k === 'cat' || k === 'dog' ? { kind: k } : { kind: 'animal', species: k }), style: 'real', at }), T = { chase: [[-3, 0], [-5, 0.2], [{ for: 0.5 }, { a: ['run', { to: [3, 0] }], b: ['run', { to: [1.6, 0.1] }] }, { for: 1 }]], back: [[-2, 0], [-4.5, 0], [{ b: ['follow', { who: 'a', side: 'behind' }] }, { a: ['walk', { to: [2, 0] }] }, { a: ['walk', { to: [-2, 0.5] }] }, { for: 1 }]], cross: [[-3, 0], [0, -3], [{ for: 0.5 }, { a: ['run', { to: [3, 0] }], b: ['run', { to: [0, 3] }] }, { for: 1 }]] };
      out.apart = {}; for (const [id, [p0, p1, script]] of Object.entries(T)) for (const [x, y] of [['cat', 'dog'], ['dog', 'dog'], ['cat', 'mouse'], ['fox', 'cat']]) { const C = compileScript({ voices: false, music: false, set: 'studio', cast: { a: B(x, p0), b: B(y, p1) }, script }); let m = 0; for (let t = C.start; t < C.end; t += 1 / 15) for (const p of bodyCircles(C, 'a', t)) for (const q of bodyCircles(C, 'b', t)) m = Math.max(m, 1 - Math.hypot(p.x - q.x, p.z - q.z) / (p.r + q.r)); out.apart[`${id} ${x}-${y}`] = +m.toFixed(2); }
      const C = compileScript({ voices: false, music: false, set: 'studio', cast: { a: B('cat', [-3, 0]), b: B('dog', [-3, 2.5]) }, script: [{ a: ['walk', { to: [2, 0] }], b: ['walk', { to: [2, 2.5] }] }] }), m = ['a', 'b'].map((n) => C.actors[n].moves[0]); out.free = m.every((q) => q.t0 === q.t00 && q.t1 === q.t10 && !q.bow && q.to[0] === 2); }
    const bad = (script, cast = {}) => { try { const C = compileScript({ cast: { a: P('adult', 0), d: { kind: 'dog', at: [1, 0] }, o: { kind: 'ball', at: [2, 0] }, ...cast }, script }); return C.warnings?.[0] ?? null; } catch (e) { return e.message; } };
    out.bad = [bad([{ d: ['follow', 'd'] }]), bad([{ d: ['follow', 'o'] }]), bad([{ d: ['follow', 'a'] }]), bad([{ d: ['follow', { who: 'a', side: 'front' }] }]), bad([{ d: ['follow', 'a'], a: ['follow', 'd'] }]), bad([{ d: ['pat', 'a'] }]), bad([{ a: ['pat', 'o'] }]), bad([{ a: ['pat', 'zed'] }]), bad([{ a: ['pick', 'o'] }, { a: ['pat', 'd'] }])];
    return out;
  });
  await p.close();
  const F = r.follow, near = (v, lo, hi) => v >= lo && v <= hi;
  check('eşlik: köpek liderin iki yürüyüşüne de eşlik eder (tırısla), kendi eylemiyle bırakır; arkadan gelen çocuk üçüne de', [F.moves, F.gaits[0], F.warn], [[2, 3], 'trot', []]);
  check(`eşlik: yanındaki köpek ve arkadaki çocuk aralığını korur (köpek ${F.dog.join(' ')} · çocuk ${F.kid.join(' ')})`, [F.dog.every((v) => near(v, 0.7, 1.35)), F.kid.every((v) => near(v, 1.0, 1.6))], [true, true]);
  check(`okşama: el köpeğin başına, çocuğun başına, yetişkinin omzuna değer (${r.pat.map((x) => x[0]).join(' ')}); okşananda kanca, iki üç sıvazlama`, r.pat.map((x, i) => [x[0] < [0.45, 0.2, 0.3][i], x[1], x[2] >= 2 && x[2] <= 3]), [[true, true, true], [true, true, true], [true, true, true]]);
  const Q = r.more;
  check(`eşlik: lider engeli dolanır, köpek yanında kalır (${Q.detour.mid} ${Q.detour.end})`, [Q.detour.path, near(Q.detour.mid, 0.6, 1.6), near(Q.detour.end, 0.7, 1.35), Q.detour.warn], [true, true, true, []]);
  check(`eşlik: zincirde (a → b → c) üçü de yürür, sıra bozulmaz (${Q.chain.ab} ${Q.chain.bc})`, [Q.chain.moves, Q.chain.order, near(Q.chain.ab, 0.7, 1.7), near(Q.chain.bc, 0.6, 1.9), Q.chain.warn], [[1, 1, 1], true, true, true, []]);
  check(`eşlik: tez yürüyen yetişkinin yanında çocuk koşar adım gider, yetişkin yürür (aralık ${Q.brisk.end})`, [Q.brisk.run, Q.brisk.lead, near(Q.brisk.end, 0.5, 1.3)], [true, false, true]);
  check(`eşlik: uzakta başlayan önce yetişir, ışınlanmaz (en çok ${Q.far.top} birim/sn, aralık ${Q.far.end})`, [Q.far.top < 4.6, Q.far.late, near(Q.far.end, 0.5, 1.3)], [true, true, true]);
  check(`okşama: oturan çocuğun başına iner (${r.pat2[0][0]})`, r.pat2[0][0] < 0.2, true);
  check(`okşama: çizgi karakterin eli de yüzeydedir (çocuk → köpek, robot → çocuk, damla → kedi, kuş → yaratık, yaratık → gerçekçi köpek: ${r.toon.map((x) => x[0]).join(' ')} boy), gövdesi karşıdakinin dışındadır (${r.toon.map((x) => x[1]).join(' ')})`, r.toon.map((x) => x[0] < 0.03 && x[1] > 0.45), [true, true, true, true, true]);
  check(`okşama: çizgi karakterin başı karşıdakinin başına girmez (baş-baş uzaklığı / yarıçaplar toplamı: ${r.toon.map((x) => x[2]).join(' ')}; ölçülen yarı enler ${r.toon.map((x) => x[3]).join(' ')}); oturan çizgi karakter de yüzeye değer (${r.seatedToon.join(' ')})`, [...r.toon.map((x) => x[2] >= 1.08), r.seatedToon[0] < 0.03, r.seatedToon[1] >= 1.08], [true, true, true, true, true, true, true]);
  check(`okşama: diz çöken kişi ayağını hayvanın üstüne basmaz, kameraya yakın dizini kaldırmaz, eli yolda değişmez (el–yüzey, öndeki ayak|el, kişi−hayvan z: ${JSON.stringify(r.kneelAcross)} ${JSON.stringify(r.kneelSide)}; oturan kedi ${JSON.stringify(r.kneelSit)})`, [r.kneelAcross[0] < 0.03, r.kneelAcross[1], r.kneelSide[0] < 0.03, r.kneelSide[1].split('|').length, r.kneelSide[2] < 0, r.kneelSit[0] < 0.03], [true, '0|right hand', true, 2, true, true]);
  check(`okşama: oturan çizgi karakter öbür yanındaki hayvana da yetişir, eli yolda değişmez (el–yüzey ${r.seatedLeft[0]} boy, baş–baş ${r.seatedLeft[1]}, el: ${r.seatedLeft[2]})`, [r.seatedLeft[0] < 0.03, r.seatedLeft[1] >= 1.08, ['left hand', 'right hand'].includes(r.seatedLeft[2])], [true, true, true]);
  check('okşama: köpeğini okşayan çocuk onun içinde durmuş sayılmaz; köpeğin içinde duran çocuk yine bildirilir', r.kidDog, [0, true]);
  check(`iç içe geçme: hayvanın çizildiği gövdeye bakılır (kalça–gövde uzaklığı / gövde yarıçapı: ${r.inCow.map((x) => x[0]).join(' ')}): ineğin içindeki kişi bildirilir, yanındaki bildirilmez`, r.inCow.map((x) => [x[0] < 1, x[0] > 2, x[1]]), [[true, false, true], [false, true, false]]);
  check(`eşlik: arkadan gelen lidere bakan köpeğin başı tek karede taraf değiştirmez (en çok ${r.glance} rad/kare)`, r.glance < 0.3, true);
  check(`okşama: el, değme boyunca yüzeyde kalır (gerçekçi köpek, çocuk, gerçekçi kedi: ${r.surf.join(' ')} boy)`, r.surf.map((v) => v < 0.03), [true, true, true]);
  check(`sahneleme: kendiliğinden yaklaşan sehpayı yerinden etmez; bardağın altında sehpa var (yükseklik ${r.table.rest}) ve bardak alınır`, [r.table.rest > 0.3, r.table.warn, r.table.held], [true, 0, true]);
  check(`eşlik: kovalayan, izleyen ve yolları kesişen hayvanlar iç içe geçmez (${Object.values(r.apart).join(' ')}); birbirine değmeyenlerin yürüyüşü değişmez`, [Object.entries(r.apart).filter(([, v]) => v > 0.2), r.free], [[], true]);
  check('okşama: oturan, uzaktakini okşayamaz; önce kalkması söylenir', String(r.seated).replace(/^Screenplay, step \d: /, '').slice(0, 44), 'pat: a sits too far from d to reach. Stand u');
  check('eşlik ve okşama: yürüyüşlerde ve okşamada sıçrama ve ayak kayması yok', r.motion, []);
  check('eşlik ve okşama: kendini, eşyayı, birbirini izlemek, bilinmeyen yan, eli olmayan, eşya, bilinmeyen ad ve dolu el adıyla söylenir; yürümeyen lider uyarıdır', r.bad.map((m) => String(m).replace(/^Screenplay, step \d: /, '').slice(0, 34)),
    ['d cannot follow themselves; name a', 'd cannot follow "o" (a ball): a pr', 'd follows a, but a never walks in ', 'unknown side "front" for d to foll', 'd and a cannot follow each other; ', 'd (a dog) has no hand to pat with;', 'a cannot pat "o" (a ball): pat a c', 'unknown name "zed" for a to pat (k', 'a holds "o"; put it down before pa']);
});

block('insan', 19, async () => {
  const open = async () => { const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`); return p; };
  const p = await open();
  const r = await p.evaluate(async () => {
    const { createCharacter, compileScript, poseOf, personVariant } = await import('/src/kit/index.js'), out = {};
    // Her eylem derlenir ve sonlu bir poz ile sonlu köşeler verir.
    const a = createCharacter({ kind: 'person', age: 'child', quality: 'draft', hair: 'braids', dress: 'knee' }), need = { say: 'Hello there', whisper: 'Hush', walk: { to: [1, 0] }, run: { to: [1, 0] }, look: 'b', mood: 'happy', emote: '!', hold: 'o', carry: 'o', give: { prop: 'o', to: 'b' }, pick: 'o', take: { prop: 'h', from: 'b' }, put: { prop: 'o', at: [0.4, 0.8] }, drop: 'o', throw: { prop: 'o', to: 'b' }, hug: 'b', point: 'b', eat: 'f', drink: 'w', sound: 'bark', door: 'open', open: 'fridge', close: 'fridge', follow: 'b', pat: 'b' };
    let ACTIONS = []; try { compileScript({ cast: { a: {} }, script: [{ a: 'zzz' }] }); } catch (e) { ACTIONS = /known: ([^)]*)/.exec(e.message)[1].split(', '); }
    out.bad = ACTIONS.length > 45 ? [] : ['action list'];
    for (const act of ACTIONS) try {
      const before = ['give', 'drop', 'throw', 'put'].includes(act) ? [{ a: ['hold', 'o'], ...(act === 'give' && { b: ['put', { prop: 'h', at: [2, 0.8] }] }) }] : act === 'eat' ? [{ a: ['hold', 'f'] }] : act === 'drink' ? [{ a: ['hold', 'w'] }] : []; // eli dolu kişiye verilmez (derleme hatası): b önce kitabı bırakır
      const C = compileScript({ ...(['door', 'open', 'close'].includes(act) ? { set: { preset: 'home', room: 'kitchen' } } : {}), cast: { a: { kind: 'person', age: 'child' }, b: { kind: 'person', at: [2, 0] }, h: { kind: 'book', heldBy: 'b' }, o: { kind: 'ball', at: [0, 1] }, f: { kind: 'apple', at: [0, 1] }, w: { kind: 'cup', at: [0.5, 1] } }, script: [...before, { a: need[act] === undefined ? act : [act, need[act]] }, { a: 'nod' }] });
      a.apply({ ...poseOf(C, 'a', C.duration * 0.6), bake: true }); // bake: köşeler işlemcide de hesaplanır (çizimde gölgelendirici yapar)
      let ok = true; a.root.traverse((m) => { if (m.isMesh) { const q = m.geometry.attributes.position.array; for (let i = 0; i < q.length; i += 97) if (!Number.isFinite(q[i])) ok = false; } });
      const h = a.anchor('hands', { kind: 'ball', size: 0.5 }); if (!ok || !Number.isFinite(h.x + h.y + h.z)) out.bad.push(act);
    } catch (e) { out.bad.push(`${act}: ${e.message}`); }
    const err = (o) => { try { createCharacter({ kind: 'person', quality: 'draft', ...o }); return null; } catch (e) { return e.message; } };
    out.err = err({ hair: 'mohawk' }); out.skin = [/unknown skin "light"/.test(err({ skin: 'light' }) ?? ''), /unknown hair colour/.test(err({ hair: { color: 'blondish' } }) ?? ''), err({ skin: 'tan', hairColor: 'black' })];
    /* Atkının sarkan ucu 540 köşeli ağdır: her köşesi göğsün önünde, gövdeye yakın kalır. */
    out.scarf = [{}, { dress: 'knee' }, { dress: 'short' }, { dress: 'long', build: 'sturdy' }, { coat: 'coat' }, { top: 'hoodie' }, { age: 'child', dress: 'knee' }, { age: 'elder', build: 'heavy' }].flatMap((w) => { let c; try { c = createCharacter({ kind: 'person', quality: 'draft', accessories: ['scarf'], ...w }); } catch (e) { return [e.message]; } c.apply({ ...poseOf(compileScript({ cast: { a: { kind: 'person' } }, script: [{ for: 1 }] }), 'a', 0.5), rotY: 0, x: 0, z: 0 }); let n = 0, far = 0; c.root.traverse((o) => { const P = o.geometry?.attributes.position; if (P?.count !== 540) return; n++; for (let i = 0; i < 540; i++) far = Math.max(far, Math.abs(P.getZ(i)), Math.abs(P.getX(i))); }); return n === 1 && far < 1 ? [] : [`${JSON.stringify(w)}: ${n} ${far.toFixed(2)}`]; });
    { // Yeni gardırop, yaş, yapı, sakal ve araçlar: hepsi kurulur, köşeleri sonludur; bilinmeyen sözcük bilinenleri sayar
      const words = [{ age: 'toddler' }, { build: 'thin' }, { build: 'large' }, { top: 'polo' }, { top: 'uniform' }, { top: { style: 'hoodie', hood: true } }, { coat: { style: 'raincoat', hood: true }, shoes: 'wellies' }, { dress: 'midi', shoes: 'sandals' }, { shoes: 'barefoot', bottom: 'shorts' }, { apron: 'bib' }, { apron: 'waist' }, { aid: 'cane' }, { aid: 'wheelchair' },
        ...['crossed', 'hips', 'clasped', 'behind'].map((stance) => ({ stance })), ...['stubble', 'moustache', 'goatee', 'short', 'full', 'long'].map((beard) => ({ sex: 'male', face: { beard } }))], tall = {};
      out.wear = words.filter((w) => { const spec = { kind: 'person', quality: 'draft', ...w }, C = compileScript({ cast: { a: spec }, script: [{ a: ['walk', { to: [1, 0] }] }, { a: 'nod' }] }), c = createCharacter(spec); let ok = true; if (w.aid) tall[w.aid] = c.height;
        for (const t of [0.5, C.duration - 0.2]) { c.apply({ ...poseOf(C, 'a', t), bake: true }); c.root.updateMatrixWorld(true); c.root.traverse((m) => { if (m.isMesh) { const q = m.geometry.attributes.position.array; for (let i = 0; i < q.length; i += 31) if (!Number.isFinite(q[i])) ok = false; if (!m.matrixWorld.elements.every(Number.isFinite)) ok = false; } }); } return !ok; });
      out.low2 = tall.wheelchair < tall.cane * 0.85; out.words = [err({ aid: 'crutch' }), err({ apron: 'cape' }), err({ face: { beard: 'goat' } }), err({ stance: 'zen' })].map((m) => /known: /.test(m ?? ''));
      const steps = (aid) => compileScript({ cast: { a: { kind: 'person', aid } }, script: [{ a: ['walk', { to: [3, 0] }] }] }).sfx.filter((s) => /step/.test(s.type)).length; out.steps = [steps('cane') > 0, steps('wheelchair')];
    }
    { // Yeni ruh hâlleri, oturma yeri ve uyku: hepsi derlenir; oturan alçalır, yatan daha da alçalır
      const cast = { a: { kind: 'person', age: 'child' }, g: { kind: 'gift', at: [2, 0] } }, seat = (arg) => { const C = compileScript({ cast, script: [{ a: arg ? ['sit', arg] : 'sit', for: 2 }] }); poseOf(C, 'a', 1.5); return C.seats.map((s) => s.kind).join(); };
      out.seats = [seat(), seat('log'), seat('rock'), seat('ground')]; try { seat('throne'); out.noSeat = null; } catch (e) { out.noSeat = e.message; }
      out.moods = ['scared', 'sleepy', 'shy', 'proud', 'disgusted', 'curious'].filter((m) => { const C = compileScript({ cast, script: [{ a: ['mood', m], for: 1 }] }); a.apply({ ...poseOf(C, 'a', 0.9), bake: true }); let ok = true; a.root.traverse((o) => { if (o.isMesh && !Number.isFinite(o.geometry.attributes.position.array[0])) ok = false; }); return !ok; });
      const head = (act) => { const C = compileScript({ cast, script: [{ a: act, for: 4 }] }); a.apply({ ...poseOf(C, 'a', 3), bake: true }); a.root.updateMatrixWorld(true); let top = -9; a.root.traverse((o) => { if (o.isMesh && o.visible) { const q = o.geometry.attributes.position, v = a.root.position.clone(); for (let i = 0; i < q.count; i += 53) top = Math.max(top, v.fromBufferAttribute(q, i).applyMatrix4(o.matrixWorld).y); } }); return top; }; out.low = [head('nod'), head('sit'), head(['sleep', { for: 4 }])];
    }
    out.seed = JSON.stringify(personVariant(7)) === JSON.stringify(personVariant(7)) && JSON.stringify(personVariant(7)) !== JSON.stringify(personVariant(8));
    return out;
  });
  const shoot = async (frames) => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js');
    const spec = { id: 'person', music: false, voices: false, size: [480, 270], set: 'studio', cast: { a: { kind: 'person', seed: 1, at: [-0.7, 0] } }, script: [{ shot: 'medium:a', a: ['say', 'Hello, I am made of code.'] }, { a: 'wave' }] };
    const canvas = document.createElement('canvas'), inst = await mount(film(spec), { canvas, scale: 0.6 }), got = {};
    for (const f of frames) { await inst.prepareFrame(f); inst.renderFrame(f); got[f] = canvas.toDataURL(); } inst.dispose(); inst.renderer.forceContextLoss(); return got;
  };
  const q = await open(), s1 = await p.evaluate(shoot, [30, 80]), s2 = await q.evaluate(shoot, [80, 30]);
  await p.close(); await q.close();
  check('insan: her eylem derlenir, köşeler ve el yeri sonludur; tohum hep aynı kişiyi verir', [r.bad, r.seed], [[], true]);
  check('insan: oturma yeri seçilir, bilinmeyeni bilinenleri sayarak hata verir; yeni ruh hâlleri sonlu poz verir', [r.seats, r.noSeat?.includes('unknown seat "throne" for a (known: stool, chair, log, rock, ground'), r.moods], [['stool', 'log', 'rock', ''], true, []]);
  check('insan: oturan ayaktakinden, uyuyan oturandan alçaktadır', [r.low[0] > r.low[1] + 0.2, r.low[1] > r.low[2] + 0.2], [true, true]);
  check('insan: yeni giysi, yaş, yapı, duruş, sakal ve araçlar kurulur; bilinmeyenler bilinenleri sayar; tekerlekli sandalye alçaktır ve adım sesi çıkarmaz', [r.wear, r.words, r.low2, r.steps], [[], [true, true, true, true], true, [true, 0]]);
  check('insan: atkının ucu her giyside önde sarkar, hiçbir köşesi uzağa kaçmaz', r.scarf, []);
  check('insan: tanınmayan ten rengi sessizce beyaz olmaz, açık hata verir; CSS renk adı geçer', r.skin, [true, true, null]);
  check('insan: bilinmeyen saç biçimi bilinenleri sayarak hata verir', r.err?.startsWith('Character: unknown hair style "mohawk" for person (known: bald, buzz, short'), true);
  check('insan: ayrı sayfa yüklemesi ve ters kare sırası aynı pikselleri verir', [s1[30] === s2[30], s1[80] === s2[80], s1[30] !== s1[80]], [true, true, true]);
});

// ───────────────────────── Ayrıntılı hayvanlar (style: 'real') ─────────────────────────
block('hayvan', 21, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const r = await p.evaluate(async () => {
    const { createCharacter, compileScript, poseOf, quadShape, isBeast, film, ANIMAL_SPECIES } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), out = { bad: [] };
    const need = { say: 'Hello there', whisper: 'Hush', walk: { to: [1, 0] }, run: { to: [1, 0] }, look: 'b', mood: 'happy', emote: '!', hold: 'o', carry: 'o', give: { prop: 'o', to: 'b' }, pick: 'o', take: { prop: 'h', from: 'b' }, put: { prop: 'o', at: [0.4, 0.8] }, drop: 'o', throw: { prop: 'o', to: 'b' }, hug: 'b', point: 'b', eat: 'f', drink: 'w', sound: 'bark', door: 'enter', follow: 'b', pat: 'b' };
    let ACTIONS = []; try { compileScript({ cast: { a: {} }, script: [{ a: 'zzz' }] }); } catch (e) { ACTIONS = /known: ([^)]*)/.exec(e.message)[1].split(', '); }
    const bones = (c) => { const l = []; c.root.traverse((m) => { if (m.bones0) for (const b of m.bones0) l.push(...b.p); }); return l; };
    // Her eylem, tavşan (zıplayan) ve tilki (yürüyen) üzerinde derlenir ve sonlu kemikler verir.
    for (const species of ['fox', 'bunny']) { const spec = { kind: 'animal', species, style: 'real' }, a = createCharacter(spec);
      for (const act of ACTIONS) if (act !== 'open' && act !== 'close' && act !== 'pat') try { // hayvan buzdolabını açamaz, eli olmadığı için okşayamaz
        const before = ['give', 'drop', 'throw', 'put'].includes(act) ? [{ a: ['hold', 'o'], ...(act === 'give' && { b: ['put', { prop: 'h', at: [2, 0.8] }] }) }] : [], C = compileScript({ ...(act === 'door' ? { set: { preset: 'home', door: 'open' } } : {}), cast: { a: spec, b: { kind: 'kid', at: [2, 0] }, h: { kind: 'book', heldBy: 'b' }, o: { kind: 'ball', at: [0, 1] }, f: { kind: 'apple', at: [0, 1] }, w: { kind: 'bowl', fill: 'water', at: [0.8, 1] } }, script: [...before, { a: need[act] === undefined ? act : [act, need[act]] }, { a: 'nod' }] });
        a.apply(poseOf(C, 'a', C.duration * 0.6)); const b = bones(a), h = a.anchor('hands', { kind: 'ball', size: 0.5 }); if (b.length < 60 || !b.every(Number.isFinite) || !Number.isFinite(h.x + h.y + h.z)) out.bad.push(`${species} ${act}`);
      } catch (e) { out.bad.push(`${species} ${act}: ${e.message}`); }
    }
    out.shapes = ANIMAL_SPECIES.filter((species) => !Object.values(quadShape({ kind: 'animal', species, style: 'real' })).every(Number.isFinite)); out.is = [isBeast({ kind: 'dog', style: 'real' }), isBeast({ kind: 'dog' }), isBeast({ kind: 'kid', style: 'real' })];
    // Kuyruk kamçı gibi çakmaz: ucun gövdeye göre hız değişimi (kare başına, boy birimi), sıçrarken ve koşarken. İnce kuyruk kaba ağda da tek parçadır ve ince kulağın kenarı ağdan kopuk değildir.
    { const { jointsOf } = await import('/src/kit/motionprobe.js'), G = await import('/src/kit/beast-form.js'); out.whip = {};
      for (const [k, act] of [['cat', 'hop'], ['cat', 'jump'], ['mouse', 'hop'], ['mouse', 'jump'], ['cat', 'run'], ['dog', 'run']]) { const spec = { ...(k === 'mouse' ? { kind: 'animal', species: k } : { kind: k }), style: 'real', at: [0, 0] }, C = compileScript({ voices: false, music: false, set: 'studio', cast: { a: spec }, script: [{ for: 0.8 }, { a: act === 'run' ? ['run', { to: [3, 0] }] : act }, { for: 0.8 }] }), c = createCharacter({ ...C.actors.a.spec, quality: 'draft' }), J = jointsOf(c, spec), j = (n) => J.find((q) => q[0] === n), v = c.root.position.clone(), T = [];
        for (let f = 0; f < C.steps.at(-1).t1 * 30; f++) { c.apply(poseOf(C, 'a', f / 30, 112, null)); c.root.updateMatrixWorld(true); const [x, y] = ['tail', 'body'].map((n) => { const [, o, l] = j(n); l(v); return v.applyMatrix4(o.matrixWorld).toArray(); }); T.push(x.map((q, i) => (q - y[i]) / c.height)); }
        let m = 0; for (let f = 2; f < T.length; f++) m = Math.max(m, Math.hypot(...[0, 1, 2].map((i) => T[f][i] - 2 * T[f - 1][i] + T[f - 2][i]))); out.whip[`${k} ${act}`] = +m.toFixed(2); }
      const pieces = (M) => { const id = Int32Array.from({ length: M.ao.length }, (_, i) => i), root = (i) => { while (id[i] !== i) i = id[i] = id[id[i]]; return i; }; for (let i = 0; i < M.index.length; i += 3) { id[root(M.index[i])] = root(M.index[i + 1]); id[root(M.index[i + 2])] = root(M.index[i + 1]); } return new Set([...M.index].map(root)).size; };
      out.thin = []; for (const [sp, breed] of [['mouse'], ['cow'], ['cat', 'siamese']]) { const D = G.beastDims(sp, breed, null, null, false), M = G.meshes(D, G.sculpt(D), [0.044, 0.12 * D.head.hs]), end = D.tj.at(-1), reach = (Q) => { let m = 9; for (let i = 0; i < Q.pos.length; i += 3) m = Math.min(m, Math.hypot(Q.pos[i] - end[0], Q.pos[i + 1] - end[1], Q.pos[i + 2] - end[2])); return m; }; out.thin.push(!!M.tail && pieces(M.tail) === 1 && reach(M.tail) < 0.02 && pieces(M.body) === 1); }
      const D = G.beastDims('mouse', undefined, null, null, false), E = G.earMesh(D, 0.046); let sharp = 0; for (let i = 0; i < E.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => E.loc[E.index[i + k] * 3 + q])), n = G.cross(G.sub(b, a), G.sub(c, a)), l = Math.hypot(...n); if (l > 1e-6) { const s = [0, 1, 2].map((k) => [0, 1, 2].map((q) => E.nor[E.index[i + k] * 3 + q])); if (s.some((q) => !q.every(Number.isFinite))) sharp++; } } out.ear = [pieces(E), sharp]; }
    try { createCharacter({ kind: 'dog', breed: 'poodle', style: 'real' }); } catch (e) { out.err = e.message; }
    // Yürürken ve koşarken hiçbir patinin kemiği zeminin altına inmez.
    out.low = []; for (const species of ANIMAL_SPECIES) { const spec = { kind: 'animal', species, style: 'real', at: [-3, 0] }, a = createCharacter(spec), dip = () => { let y = 9; a.root.traverse((m) => { if (m.bones0 && m.parent !== a.root.userData.head) for (const i of [12, 16, 20, 24]) y = Math.min(y, m.bones0[i].p[1]); }); return y; }; // baş ağının kemikleri baş uzayındadır: sayılmaz
      for (const [act, sec] of [['walk', 3], ['run', 1.6]]) { const C = compileScript({ cast: { a: spec }, script: [{ a: [act, { to: [3, 0], for: sec }] }] }); let y = 9; for (let k = 6; k < 34; k++) { a.apply(poseOf(C, 'a', (C.duration * k) / 40)); y = Math.min(y, dip()); } if (!(y > 0)) out.low.push(`${species} ${act} ${y.toFixed(3)}`); } }
    // Hareketin sırası ve sürekliliği: motionprobe'un okuduğu pati noktalarıyla ölçülür (boy birimi, 30 kare/sn).
    { const { beastLife, beastGait } = await import('/src/kit/motion.js'), v = createCharacter({ kind: 'kid' }).root.position.clone();
      const run = (spec, script) => { const a = createCharacter(spec), C = compileScript({ voices: false, music: false, cast: { a: spec }, script }), J = a.root.userData.joints, F = []; for (let f = 0; f < C.end * 30; f++) { a.apply(poseOf(C, 'a', f / 30, 112, null)); a.root.updateMatrixWorld(true); F.push(Object.fromEntries(J.map((j) => { if (typeof j[2] === 'function') j[2](v); else v.set(...j[2]); v.applyMatrix4(j[1].matrixWorld); return [j[0], [v.x, v.y, v.z].map((q) => q / a.height)]; }))); } return F; };
      const real = (species, o) => ({ ...(species === 'dog' || species === 'cat' ? { kind: species } : { kind: 'animal', species }), style: 'real', facing: 1.57, ...o }), paws = ['left front paw', 'right front paw', 'left hind paw', 'right hind paw'], D3 = (p, q) => Math.hypot(...p.map((c, i) => c - q[i]));
      out.pops = []; for (const species of ['dog', 'cat', 'deer', 'cow', 'sheep']) { const F = run(real(species, { at: [-2, 0] }), [{ a: ['walk', { to: [2, 0], for: 3.2 }] }]); for (const k of paws) for (let f = 15; f < F.length - 25; f++) { const d = (g) => D3(F[g][k], F[g - 1][k]), n = Math.max(d(f - 1), d(f + 1)); if (d(f) > 0.045 && d(f) > n * 2.4) out.pops.push(`${species} ${k} ${f}`); } }
      // Ön patiyle yapılan eylemlerde, şahlanırken ve yürüyüş ters yöne koşuya dönerken hiçbir pati tek karede fırlamaz (çizgi ve gerçekçi).
      const snap = (F, f0, f1, lim) => paws.flatMap((k) => { const r = []; for (let f = Math.max(3, f0); f < Math.min(F.length - 3, f1); f++) { const d = (g) => D3(F[g][k], F[g - 1][k]), n = Math.max(d(f - 1), d(f + 1)); if (d(f) > lim && d(f) > n * 2) r.push(`${k} ${f} ${d(f).toFixed(2)}`); } return r; });
      out.snaps = []; for (const species of ['dog', 'cat', 'deer', 'cow']) for (const style of ['toon', 'real']) { const spec = real(species, { style, facing: 1.2 });
        for (const act of ['cheer', 'clap', 'wave', 'think', 'jump']) out.snaps.push(...snap(run(spec, [{ for: 0.4 }, { a: act }, { for: 0.8 }]), 3, 1e9, 0.07).map((x) => `${species} ${style} ${act}: ${x}`));
        if (style === 'toon') out.snaps.push(...snap(run({ ...spec, at: [-3, 0], facing: 1.5 }, [{ a: ['walk', { to: [1.5, 0], for: 2.2 }] }, { a: ['run', { to: [-3, 0], for: 1.4 }] }]), 60, 100, 0.07).map((x) => `${species} ${style} turn: ${x}`)); }
      // Yakalamanın bitişinde ön ayaklar yerde kalır: kolları yumuşatmak eylemin dışına taşıp kediyi iki kare şahlandırmaz.
      out.caught = ['toon', 'real'].map((style) => { const spec = real('cat', { style, at: [2, 0], facing: -1.57 }), a = createCharacter(spec), C = compileScript({ voices: false, music: false, cast: { k: { kind: 'kid', at: [-2, 0] }, a: spec, ball: { kind: 'ball', heldBy: 'k' } }, script: [{ for: 0.3 }, { k: ['throw', { prop: 'ball', to: 'a' }] }, { for: 1 }] }), x = C.actors.a.acts.find((q) => q.type === 'catch'), J = a.root.userData.joints.filter((j) => / front paw/.test(j[0])); let y = 0;
        for (let t = x.t1 - 0.02; t < x.t1 + 0.3; t += 1 / 60) { a.apply(poseOf(C, 'a', t, 112, null)); a.root.updateMatrixWorld(true); for (const j of J) { if (typeof j[2] === 'function') j[2](v); else v.set(...j[2]); y = Math.max(y, v.applyMatrix4(j[1].matrixWorld).y / a.height); } } return +y.toFixed(3); });
      // Küçük sıçramada baş, kendi çevresinde dönerken ve yere çökerken kuyruk tek karede fırlamaz. Hızlı dönüşte gövdenin açısı örnek sayısına bağlı değildir.
      const jolt = (F, k, lim) => { for (let f = 3; f < F.length - 3; f++) { const d = (g) => D3(F[g][k], F[g - 1][k]), n = Math.max(d(f - 1), d(f + 1)); if (d(f) > lim && d(f) > n * 2) return `${k} ${f} ${d(f).toFixed(2)}`; } return null; };
      out.jolts = []; for (const [species, style, act, k, lim] of [['dog', 'real', 'hop', 'head', 0.1], ['cat', 'real', 'hop', 'head', 0.1], ['cow', 'real', 'hop', 'head', 0.1], ['mouse', 'real', 'hop', 'head', 0.1], ['cow', 'toon', 'spin', 'tail', 0.06], ['dog', 'toon', 'spin', 'tail', 0.06], ['dog', 'real', 'sleep', 'tail', 0.06], ['cow', 'real', 'sit', 'tail', 0.06]]) { const j = jolt(run(real(species, { style, facing: 1.2 }), [{ for: 0.4 }, { a: act }, { for: 0.8 }]), k, lim); if (j) out.jolts.push(`${species} ${style} ${act}: ${j}`); }
      { const { quadCheat, quadCheatMean } = await import('/src/kit/motion.js'); let w = 0; for (const [a, b] of [[-0.6, 0.4], [1, 5], [-9, 4], [6.2, 6.21], [3, 3.4]]) { let m = 0; for (let i = 0; i < 4000; i++) m += quadCheat(a + ((b - a) * (i + 0.5)) / 4000) / 4000; w = Math.max(w, Math.abs(m - quadCheatMean(a, b))); } out.cheat = w < 2e-3; }
      // Kısa bacaklı tavşan havadayken arka patisi kalçasının altında kalır (diz ters dönmez).
      { const F = run(real('bunny', { facing: 1.57 }), [{ for: 0.4 }, { a: 'hop' }, { for: 0.4 }]); out.fold = Math.max(...F.map((q) => q['right hind paw'][1] - q.body[1])); }
      // Adımı kısa kesilen gerinme sıradaki eylem başlarken biter; birine dönük duran iri köpek küçüğün yüzüne bakar.
      { const C = compileScript({ voices: false, music: false, cast: { a: real('cat') }, script: [{ a: 'stretch', for: 1.5 }, { a: 'hop' }] }), [x, y] = C.actors.a.acts; out.cut = x.t1 <= y.t0 + 1e-6 && x.t1 > x.t0 + 1;
        const D = compileScript({ voices: false, music: false, cast: { a: real('dog', { at: [-2.6, 0] }), b: real('dog', { breed: 'beagle', at: [1, 0] }) }, script: [{ a: ['walk', { to: [-0.9, 0], then: 'b' }] }, { for: 1 }] }); D.heights = { a: 2, b: 1.45 }; out.down = poseOf(D, 'a', D.end - 0.1, 112, null).headPitch; }
      // Oturan hayvan sıçramadan önce ayağa kalkar.
      { const C = compileScript({ voices: false, music: false, cast: { a: real('dog') }, script: [{ a: 'sit' }, { for: 0.5 }, { a: 'jump' }, { for: 0.5 }] }), x = C.actors.a.acts.find((q) => q.type === 'jump'); out.rise = [C.actors.a.sits.at(-1)[1], C.actors.a.sits.at(-1)[0] < x.t0, x.t1 <= C.end]; }
      out.jump = ['dog', 'cat', 'cow'].map((species) => { const F = run(real(species), [{ for: 0.5 }, { a: 'jump' }, { for: 0.5 }]), up = F.map((q) => [Math.min(q[paws[0]][1], q[paws[1]][1]), Math.min(q[paws[2]][1], q[paws[3]][1])]), air = (i) => up.flatMap((q, f) => (q[i] > 0.06 ? [f] : [])); return air(0)[0] <= air(1)[0] && air(0).at(-1) <= air(1).at(-1) && air(1).length > 6; });
      out.life = ANIMAL_SPECIES.concat('dog', 'cat').every((s) => { const a = JSON.stringify(beastLife(s, 0.37, 12.3)); for (let t = 0; t < 40; t += 0.31) { const q = beastLife(s, 0.37, t); if (!(Math.abs(q.yaw) < 0.55 && Math.abs(q.pitch) < 0.2 && [q.sniff, q.lick, q.paw, q.slow, ...q.ear].every((x) => x >= 0 && x <= 1))) return false; } return JSON.stringify(beastLife(s, 0.37, 12.3)) === a && a !== JSON.stringify(beastLife(s, 0.71, 12.3)); });
      const land = (i, q) => ((-q.at[i] - q.duty / 2) % 1 + 1) % 1; out.order = ['dog', 'cat', 'cow', 'deer'].map((s) => { const q = beastGait(s, 'walk', 1.3, 0.75), l = [0, 1, 2, 3].map((i) => (land(i, q) - land(0, q) + 1) % 1); return l[1] < l[2] && l[2] < l[3]; }); }
    // Dudak çizgisi şekilden çıkar: kopuksuzdur ve geri dönmez (farede de).
    { const { beastDims, lipCurve, sculpt } = await import('/src/kit/beast-form.js'), { mouthMesh } = await import('/src/kit/beast-mouth.js'), LIP = [1.3, 1.5]; /* en uzun adım / ortalama; iki adım arasında en büyük dönüş (radyan): ağız köşesi gerçek bir köşedir (tavşanda 1,36; ağ onu sonradan yuvarlar), ama çizgi geri dönmez */ out.lips = []; out.noLip = []; out.badLip = []; out.gap = [];
      for (const s of ['dog', 'cat', ...ANIMAL_SPECIES]) { const L = lipCurve(beastDims(s).head); if (!L) { out.noLip.push(s); continue; }
        { const D = beastDims(s), S = sculpt(D), hs = D.head.hs, c = [0.1, 0.06, 0.05], M = mouthMesh(D, { lip: c, mouth: c, nose: c }, (q) => S.torso(q[0] * hs, D.hc[1] + q[1] * hs, D.hc[2] + q[2] * hs) / hs); let n = 0, bare = 0; for (let v = 0; v < M.dir.length / 4; v++) if (M.dir[v * 4] === 1) { n++; if (!(S.torso(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]) < 0)) bare++; } if (!n || bare) (out.gap ??= []).push(`${s} ${bare}/${n}`); }
        const P = L.map((q) => q.p), step = P.slice(1).map((q, k) => Math.hypot(...q.map((c, d) => c - P[k][d]))), mean = step.reduce((a, b) => a + b, 0) / step.length, turn = Math.max(...step.slice(1).map((d, k) => { const a = P[k + 1].map((c, i) => c - P[k][i]), b = P[k + 2].map((c, i) => c - P[k + 1][i]); return Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (d * step[k]))); }));
        out.lips.push(`${s} ${(Math.max(...step) / mean).toFixed(2)} ${turn.toFixed(2)}`); if (!P.flat().every(Number.isFinite) || Math.max(...step) > mean * LIP[0] || !(turn < LIP[1])) out.badLip.push(out.lips.at(-1)); }
    }
    // Gerçekçi eşya: her tür kurulur, ısırılır, ölçüsü çizgi film eşyasına yakındır.
    const { createProp, PROP_KINDS } = await import('/src/kit/index.js'); out.props = PROP_KINDS.filter((kind) => kind !== 'shape').filter((kind) => { const a = createProp({ kind }), b = createProp({ kind, style: 'real' }); for (const eaten of [0, 0.5, 1]) b.apply({ x: 0, z: 0, eaten }); return !(Math.abs(b.size / a.size - 1) < 0.25 && Math.abs(b.height / a.height - 1) < 0.3); });
    try { createProp({ kind: 'apple', style: 'photo' }); } catch (e) { out.propErr = e.message; }
    { const m = createCharacter({ kind: 'animal', species: 'fox', style: 'real' }), eye = m.lod.eye, h = m.anchor('mouth', { kind: 'apple', size: 0.1 }); m.apply({ x: 0, z: 0 }); m.root.updateMatrixWorld(true); out.mouth = h.exact === true && h.y < eye; }
    const shot = async (frames) => { const canvas = document.createElement('canvas'), inst = await mount(film({ id: 'h', music: false, voices: false, size: [480, 270], set: 'studio', cast: { a: { kind: 'dog', style: 'real', breed: 'beagle' } }, script: [{ shot: 'full:a', a: ['walk', { to: [1, 0] }] }, { a: 'sit' }] }), { canvas, scale: 0.5 }), got = {}; for (const f of frames) { await inst.prepareFrame(f); inst.renderFrame(f); got[f] = canvas.toDataURL(); } inst.dispose(); inst.renderer.forceContextLoss(); return got; };
    const s1 = await shot([20, 45]), s2 = await shot([45, 20]); out.same = [s1[20] === s2[20], s1[45] === s2[45], s1[20] !== s1[45]];
    return out;
  });
  await p.close();
  check('hayvan: her eylem derlenir, kemikler ve ağız yeri sonludur', r.bad, []);
  check('hayvan: her türün ölçüsü sonludur; isBeast yalnız dört ayaklı ve gerçekçi olana doğru der', [r.shapes, r.is], [[], [true, false, false]]);
  check('hayvan: bilinmeyen cins bilinenleri sayarak hata verir', /poodle.*retriever/.test(r.err ?? ''), true);
  check('hayvan: yürürken ve koşarken pati zemine girmez', r.low, []);
  check('hayvan: yürürken pati yerden birden fırlamaz (tek karelik sıçrama yok)', r.pops, []);
  check('hayvan: el sallarken, alkışlarken, şahlanırken, sıçrarken ve ters yöne koşuya dönerken pati tek karede fırlamaz', r.snaps, []);
  check(`hayvan: yakalama bitince ön ayaklar yerde kalır (en yüksek pati ${r.caught.join(', ')} boy)`, r.caught.every((y) => y < 0.06), true);
  check(`hayvan: sıçrarken ve koşarken kuyruk kamçı gibi çakmaz (${Object.values(r.whip).join(' ')} boy/kare²)`, Object.entries(r.whip).filter(([, v]) => v > 0.145), []);
  check('hayvan: ince kuyruk (fare, inek, siyam) kaba ağda da tek parçadır ve ucuna varır; farenin kulağı tek parçadır', [r.thin, r.ear], [[true, true, true], [1, 0]]);
  check('hayvan: küçük sıçramada baş, dönerken ve çökerken kuyruk tek karede fırlamaz', r.jolts, []);
  check('hayvan: dönen gövdenin açısı aralığın tam ortalamasıdır (örnekleme titremez)', r.cheat, true);
  check(`hayvan: sıçrayan tavşanın arka patisi gövdesinin altında kalır (${r.fold.toFixed(2)} boy)`, r.fold < -0.15, true);
  check('hayvan: kısa adımda kalan gerinme sıradaki eylemden önce biter', r.cut, true);
  check(`hayvan: küçüğe dönük duran iri köpek başını eğer (${r.down.toFixed(2)} rad)`, r.down > 0.1, true);
  check('hayvan: oturan hayvan sıçramadan önce kalkar, eylem adımın içinde biter', r.rise, [0, true, true]);
  check(`hayvan: dudak çizgisi her türde bulunur, kopuksuzdur ve geri dönmez (en uzun adım / ortalama, en büyük dönüş: ${r.lips.join(', ')})`, [r.badLip, r.noLip], [[], []]);
  check('hayvan: dudağın dış eteği her türde postun altına girer (arkası görünmez)', r.gap, []);
  check('hayvan: zıplarken önce ön ayaklar kalkar, önce ön ayaklar iner', r.jump, [true, true, true]);
  check('hayvan: boştaki davranış tohumun ve zamanın saf işlevidir, sınırları aşmaz', r.life, true);
  check('hayvan: yürüyüş yanal sıralıdır (sol arka, sol ön, sağ arka, sağ ön)', r.order, [true, true, true, true]);
  check('gerçekçi eşya: her tür kurulur ve ısırılır, boyu korunur; bilinmeyen stil hata verir', [r.props, /photo.*toon, real/.test(r.propErr ?? '')], [[], true]);
  check('hayvan: ağızdaki eşya gözlerin altında tutulur', r.mouth, true);
  check('hayvan: yeniden kurulum ve ters kare sırası aynı pikselleri verir', r.same, [true, true, true]);
});

// ───────────────────────── Film kaydı: her dosya ayrı yüklenir, ileti yalnız istenen filmindir ─────────────────────────
block('film kaydı', 2, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { loadComposition, problemText, readJSON } = await import('/src/registry.js'), text = async (id) => problemText(id, await loadComposition(id));
    const bad = (t) => { try { readJSON(t); return null; } catch (e) { return e.message; } };
    return { ok: (await loadComposition('catch')).comp?.id, format: (await loadComposition('product-launch-reel')).comp?.width, code: (await loadComposition('hello')).comp?.id, near: await text('ctach'),
      json: bad('{\n  "id": "x",\n  "cast": { "a": 1 "b": 2 }\n}'), twice: bad('{ "a": 1,\n  "a": 2 }') };
  });
  await p.goto(`http://127.0.0.1:${port}/render.html?comp=ctach`);
  const page = await p.evaluate(() => window.__vithree.ready.then(() => null, () => window.__vithree.problem.text));
  await p.close();
  check('kayıt: JSON film, formatı ve JavaScript kompozisyonu tek tek yüklenir', [r.ok, r.format, r.code], ['catch', 1080, 'hello']);
  check('kayıt: bilinmeyen ad en yakınını önerir, bütün adları dökmez', [/"ctach"\. Did you mean "catch"\? `vithree list` shows all \d+\.$/.test(r.near), page === r.near], [true, true]);
  check('kayıt: JSON yazım hatası satırı, sütunu ve satırın kendisini gösterir', /^line 3, column 20: [\s\S]*\n {4}3 \| {3}"cast": \{ "a": 1 "b": 2 \}\n[\s\S]*\^$/.test(r.json), true);
  check('kayıt: iki kez yazılmış anahtar söylenir', /^line 2, column 3: "a" is written twice/.test(r.twice), true);
});

// ───────────────────────── Hareketin kolu ve başlık bandı ─────────────────────────
block('içmek: çizgi karakter', 12, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { compileScript, poseOf } = await import('/src/kit/film.js'), out = {};
    for (const kind of ['kid', 'robot', 'critter', 'blob', 'bird', 'creature']) for (const verb of ['drink', 'eat']) {
      const C = compileScript({ cast: { a: { kind, at: [0, 0] }, c: { kind: 'cup', heldBy: 'a' } }, script: [{ a: [verb, 'c'] }, { for: 0.5 }] }), x = C.actors.a.acts.find((q) => q.type === 'eat');
      let top = -9, tip = 0, back = 0, arm = 0; const rest = poseOf(C, 'c', x.t0 - 0.05, 112, null).y;
      for (let t = x.t0; t <= x.t1; t += 1 / 30) { const c = poseOf(C, 'c', t, 112, null), a = poseOf(C, 'a', t, 112, null); top = Math.max(top, c.y); tip = Math.max(tip, c.tip?.a ?? 0); back = Math.min(back, a.headPitch ?? 0); arm = Math.min(arm, a.swingR ?? 0); }
      const end = poseOf(C, 'c', x.t1 + 0.3, 112, null).y;
      out[`${kind} ${verb}`] = [x.arg.cycles >= 1, top - rest > 0.25, tip > 0.3, back < -0.03, arm < -1.6, Math.abs(end - rest) < 0.05];
    }
    return out;
  });
  await p.close();
  const bad = Object.entries(r).filter(([, v]) => !v.every(Boolean)).map(([k, v]) => `${k}: ${v.map((b) => (b ? 1 : 0)).join('')}`);
  check('içmek: çizgi iki ayaklı bardağı ağzına kaldırır, yatırır, başını geriye atar, kolları bardakla kalkar, bardak yerine iner (yerken de)', bad, []);
});

block('içmek', 130, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
  const r = await p.evaluate(async () => {
    const { createCharacter, compileScript, poseOf, ANIMAL_SPECIES } = await import('/src/kit/index.js'), out = { bad: [], far: [], gap: {} };
    const err = (spec) => { try { compileScript(spec); return ''; } catch (e) { return e.message; } };
    // Her tür derlenir: dört ayaklı (çizgi ve gerçekçi) kaptan, iki ayaklı elindeki bardaktan içer.
    const quads = [{ kind: 'dog' }, { kind: 'cat' }, ...ANIMAL_SPECIES.map((species) => ({ kind: 'animal', species }))].flatMap((c) => [c, { ...c, style: 'real' }]);
    for (const c of quads) try {
      const C = compileScript({ cast: { a: { ...c, at: [0, 0.5] }, w: { kind: 'bowl', fill: 'water', at: [3, 0.6] } }, script: [{ a: ['drink', 'w'] }, { a: 'nod' }] }), x = C.actors.a.acts.find((q) => q.type === 'eat');
      if (!x?.drink || x.food !== 'w' || !x.arg.lick || !(x.t0 > 0.5) || !C.actors.a.moves.length) out.bad.push(`${c.kind} ${c.species ?? ''} ${c.style ?? 'toon'}: no walk or no lapping`);
      // Ağız suya değer: içmenin ortasında burun kabın üstündedir.
      const a = createCharacter(c), tm = (x.tc + x.t1 - 0.9) / 2, P = poseOf(C, 'a', tm); a.apply(P); a.root.updateMatrixWorld(true);
      const d = Math.hypot(3 - P.x, 0.6 - P.z), reach = C.actors.a.shape.nose; if (!(Math.abs(d - reach) < 0.34) || !(P.graze > 0.9)) out.far.push(`${c.kind} ${c.species ?? ''} ${c.style ?? 'toon'}: ${d.toFixed(2)} vs ${reach.toFixed(2)}, graze ${(P.graze ?? 0).toFixed(2)}`);
      if (c.style === 'real' && a.lod?.at) { const q = a.lod.at(P)[1], g = Math.hypot(q[0] - 3, q[2] - 0.6); out.gap[c.species ?? c.kind] = +g.toFixed(2); if (!(g < 0.45 && q[1] < 0.30)) /* sahne kurulmadan (uzanış ölçülmeden) iri hayvanda yarım kap kadar pay kalır */ out.far.push(`${c.species ?? c.kind} real nose ${g.toFixed(2)} away, ${q[1].toFixed(2)} high`); }
    } catch (e) { out.bad.push(`${c.kind} ${c.species ?? ''} ${c.style ?? 'toon'}: ${e.message}`); }
    for (const kind of ['robot', 'critter', 'blob', 'kid', 'bird', 'creature', 'person']) try {
      const C = compileScript({ cast: { a: { kind }, w: { kind: 'cup', at: [0.5, 0.8] } }, script: [{ a: ['pick', 'w'] }, { a: ['drink', { finish: true }] }, { a: 'nod' }] }), x = C.actors.a.acts.find((q) => q.type === 'eat'), a = createCharacter({ kind, ...(kind === 'person' && { quality: 'draft' }) });
      a.apply(poseOf(C, 'a', (x.t0 + x.t1) / 2)); if (!x.drink || x.what !== 'w' || !(C.actors.w.eaten === 1) || C.actors.a.holds.at(-1)[1] !== 'w') out.bad.push(`${kind}: cup not emptied or not kept`);
    } catch (e) { out.bad.push(`${kind}: ${e.message}`); }
    // En yakın kap seçilir; yanındaysa yürümez.
    { const C = compileScript({ cast: { a: { kind: 'dog', at: [0, 0.5] }, far: { kind: 'bowl', at: [4, 0.5] }, near: { kind: 'bowl', at: [0.9, 0.6] } }, script: [{ a: 'drink' }] }), x = C.actors.a.acts.find((q) => q.type === 'eat'); out.nearest = [x.food, C.actors.a.moves.length, x.t0 < 1]; }
    out.person = (() => { const C = compileScript({ cast: { a: { kind: 'person' }, w: { kind: 'cup', hot: true, at: [0.4, 0.6] } }, script: [{ a: ['pick', 'w'] }, { a: ['drink', 'w'] }] }), x = C.actors.a.acts.find((q) => q.type === 'eat'); return [x.arg.drink, x.arg.hot, x.arg.cycles >= 1]; })();
    out.eatStill = (() => { const C = compileScript({ cast: { a: { kind: 'dog', at: [0, 0.5] }, w: { kind: 'bowl', fill: 'milk', at: [0.9, 0.6] } }, script: [{ a: ['eat', { for: 2 }] }] }), x = C.actors.a.acts.find((q) => q.type === 'eat'); return [x.food, x.arg.lick, !x.drink]; })();
    // Göl setinde kap yoksa hayvan su çizgisine yürür; kabın suyu içtikçe iner ve her dil darbesi halka açar.
    out.lake = (() => { const C = compileScript({ set: { preset: 'lake', seed: 'moss' }, cast: { a: { kind: 'animal', species: 'deer', style: 'real', at: [1, 0] } }, script: [{ a: 'drink' }] }), x = C.actors.a.acts.find((q) => q.type === 'eat'); return [!!x.drink, x.at[1] < -2.5 && x.at[1] > -6, C.actors.a.moves.length >= 1, x.arg.lap]; })();
    out.water = (() => { const C = compileScript({ cast: { a: { kind: 'dog', at: [0, 0.5] }, w: { kind: 'bowl', fill: 'water', at: [0.9, 0.6] } }, script: [{ a: ['drink', { prop: 'w', for: 4 }] }, { a: ['drink', { prop: 'w', finish: true }] }] }), x = C.actors.a.acts.find((q) => q.type === 'eat'), e0 = poseOf(C, 'w', x.t1 + 0.05).eaten, lap = poseOf(C, 'w', (x.tc + x.t1) / 2).lap; return [e0 > 0.1 && e0 < 0.45, C.actors.w.eaten === 1, !!lap && lap.k > 0.9 && lap.ph >= 0 && lap.ph < 1, poseOf(C, 'w', 0.05).lap == null]; })();
    out.errs = [
      /add a bowl/.test(err({ cast: { a: { kind: 'dog' } }, script: [{ a: 'drink' }] })),
      /must hold a cup.*\["pick", "w"\]/.test(err({ cast: { a: { kind: 'kid' }, w: { kind: 'cup', at: [1, 1] } }, script: [{ a: 'drink' }] })),
      /cannot drink from "o"/.test(err({ cast: { a: { kind: 'dog' }, o: { kind: 'ball', at: [1, 1] } }, script: [{ a: ['drink', 'o'] }] })),
      /"zz" is not in the cast/.test(err({ cast: { a: { kind: 'dog' } }, script: [{ a: ['drink', 'zz'] }] })),
      /put it down/.test(err({ cast: { a: { kind: 'dog' }, o: { kind: 'ball', at: [0.5, 0.5] }, w: { kind: 'bowl', at: [1, 1] } }, script: [{ a: ['pick', 'o'] }, { a: 'drink' }] })),
    ];
    // Kaba kendiliğinden yaklaşan köpek bir buçuk metreyi dörtnala almaz: hızlanması ve durması süre alır, yürür ya da tırıs gider.
    { const W = compileScript({ voices: false, music: false, cast: { rex: { kind: 'dog', breed: 'retriever', style: 'real', at: [-0.4, 1], facing: 1.57 }, w: { kind: 'bowl', fill: 'water', at: [1.6, 1] } }, script: [{ rex: ['drink', { prop: 'w', for: 4 }] }] }), m = W.actors.rex.moves[0]; out.walkUp = [m.quadGait !== 'gallop', m.t1 - m.t0 > 1.1]; }
    // Yeme uzanışı: yandan yürüyüp duran gerçekçi hayvan, yanında ya da arkasında kalan elmaya döner; baş, gövde döndükten sonra iner ve burun elmanın yüzeyinde durur (yemenin durduğu sürenin tamamında).
    { const { film, eatBack } = await import('/src/kit/film.js'), { mount } = await import('/src/core/runtime.js'); out.reach = []; out.reach2 = [];
      for (const [name, cast, at] of [['dog', { kind: 'dog', breed: 'retriever' }, [-0.35, 0.8]], ['cat', { kind: 'cat', breed: 'tabby' }, [0.05, 0.35]], ['deer', { kind: 'animal', species: 'deer' }, [-0.35, 0.8]], ['cow', { kind: 'animal', species: 'cow' }, [0.25, 0.75]]]) { let S = null;
        const inst = await mount(film({ id: 'reach', music: false, voices: false, size: [160, 90], set: { preset: 'forest', seed: 'moss', quality: 'draft' }, setup(c) { S = c; }, cast: { p: { kind: 'person', seed: 'ann', at: [3, -1] }, a: { ...cast, style: 'real', at: [-2.4, 0.3], facing: 1.57 }, f: { kind: 'apple', at } }, script: [{ a: ['walk', { to: [0, 0.3] }] }, { a: ['eat', { for: 3 }] }, { for: 0.5 }] }), { canvas: document.createElement('canvas'), sound: async () => null });
        const C = S.screenplay, x = C.actors.a.acts.find((q) => q.type === 'eat'), hold = x.t1 - eatBack(x.t1 - x.t0, x.tc - x.t0); let far = 0; for (let t = x.tc + 0.1; t < hold - 0.02; t += 0.05) { const N = S.chars.a.lod.at(poseOf(C, 'a', t))[1]; far = Math.max(far, Math.hypot(N[0] - x.at[0], N[2] - x.at[1])); }
        if (!(far < 0.065) || !(hold - x.tc > 0.95)) out.reach.push(`${name}: ${Math.round(far * 1000)} mm, hold ${(hold - x.tc).toFixed(2)} s`); inst.dispose(); }
      // Aynısı öteki işlerde: yürüyüp varan ve yerinde duran hayvan, yanındaki ya da arkasındaki kaptan içer, yerdeki topu ağzıyla alır. Baş ancak gövde döndükten sonra iner.
      // Tür başına tek kurulum: her durum ayrı bir sahnedir (kurulum pahalıdır, sahneler aynı hayvanı paylaşır).
      const CASES = [false, true].flatMap((stand) => [['drink', [-0.35, 0.8]], ['drink', [-1, 0.4]], ['pick', [1, 0.35]], ['pick', [-1, 0.4]]].map(([type, at]) => ({ stand, type, at })));
      for (const [name, cast] of [['dog', { kind: 'dog' }], ['cow', { kind: 'animal', species: 'cow' }], ['mouse', { kind: 'animal', species: 'mouse' }]]) { let S = null;
        const comp = film({ id: 'reach2', music: false, voices: false, size: [160, 90], set: 'studio', setup(c) { S = c; }, cast: { a: { ...cast, style: 'real', facing: 1.57 }, ball: { kind: 'ball' }, bowl: { kind: 'bowl' } }, scenes: CASES.map(({ stand, type, at }) => ({ cast: { a: { at: [stand ? 0 : -2.4, 0.3] }, ball: type === 'pick' ? { at } : false, bowl: type === 'drink' ? { at } : false }, script: [stand ? { for: 0.5 } : { a: ['walk', { to: [0, 0.3] }] }, { a: [type, type === 'pick' ? 'ball' : { for: 3 }] }, { for: 0.5 }] })) }), inst = await mount(comp, { canvas: document.createElement('canvas'), sound: async () => null });
        const d = CASES.map(({ type }, i) => { const C = comp.screenplay.scenes[i], x = C.actors.a.acts.find((q) => q.type === (type === 'pick' ? 'pick' : 'eat')), end = type === 'pick' ? x.tc : x.t1 - eatBack(x.t1 - x.t0, x.tc - x.t0) - 0.02; let far = 0; for (let t = type === 'pick' ? x.tc : x.tc + 0.1; t <= end; t += 0.1) { const N = S.chars.a.lod.at(poseOf(C, 'a', t))[1]; far = Math.max(far, Math.hypot(N[0] - x.at[0], N[2] - x.at[1])); } return far; });
        CASES.forEach(({ stand, type, at }, i) => { const who = `${name} ${stand ? 'standing' : 'arriving'}`; if (type === 'drink' ? !(d[i] < 0.065) : at[0] < 0 && !(d[i] - d[i - 1] < 0.03)) out.reach2.push(`${who}, ${type} at ${at}: ${Math.round(d[i] * 1000)} mm${type === 'pick' ? ` (in front ${Math.round(d[i - 1] * 1000)})` : ''}`); }); const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } }
    return out;
  });
  await p.close();
  check('içmek: her tür derlenir; hayvan kaba yürür ve yalar, iki ayaklı bardağı boşaltır ama elinde tutar', r.bad, []);
  check('içmek: içerken ağız suyun üstündedir (çizgi ve gerçekçi)', r.far, []);
  check('içmek: kaba yaklaşan köpek kısa yolu dörtnala almaz (hızlanma ve durma süre alır)', r.walkUp, [true, true]);
  check('yeme: yandan gelip duran hayvanın burnu yanındaki ya da arkasındaki elmaya iner (köpek, kedi, geyik, inek; en çok 65 mm)', r.reach, []);
  check('ağızla uzanma: varan da duran da hayvan yanındaki ve arkasındaki kaba ve topa dönmeden başını indirmez (köpek, inek, fare)', r.reach2, []);
  check('içmek: göl kıyısında kapsız içilir (su çizgisine yürür); kabın suyu azar azar iner, finish boşaltır, dil darbesi halka açar', [r.lake, r.water], [[true, true, true, true], [true, true, true, true]]);
  check('içmek: en yakın kap seçilir, yanındaki kaba yürünmez', r.nearest, ['near', 0, true]);
  check('içmek: insan bardaktan yudumlar, sıcak bardak bilinir; eat kapla eskisi gibi çalışır', [r.person, r.eatStill], [[true, true, true], ['w', true, true]]);
  check('içmek: kap yoksa, bardak elde değilse, yanlış eşyada ve ağzı doluyken ne yapılacağını söyler', r.errs, [true, true, true, true, true]);
});

block('kameraya yakın kol ve başlık bandı', 6, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { poseOf, film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), THREE = await import('/node_modules/three/build/three.module.js');
    /** Filmi kurar, f karesini çizer; fn(sahne, kamera, C, t) sonucunu döndürür. */
    const shot = async (spec, at, fn) => {
      const comp = film({ id: 'x', music: false, voices: false, size: [320, 180], set: 'studio', ...spec }), inst = await mount(comp, { canvas: document.createElement('canvas') }), C = comp.screenplay.scenes[0], R = inst.renderer, draw = R.render;
      let cam = null, stage = null; R.render = function (s, c) { if (c.isPerspectiveCamera) { cam = c; stage = s; } return draw.call(R, s, c); };
      const f = at(C, comp.fps); await inst.prepareFrame(f); inst.renderFrame(f);
      const out = fn(stage, cam, C, f / comp.fps); R.render = draw; inst.dispose(); R.forceContextLoss(); return out;
    };
    const mid = (C, fps) => { const a = C.actors.a.acts[0]; return Math.round(((a.t0 + a.t1) / 2) * fps); };
    const arm = (az, act) => shot({ cast: { a: { kind: 'critter' } }, script: [{ shot: { type: 'medium', on: 'a', az }, a: act }] }, mid, (_, cam, C, t) => poseOf(C, 'a', t, 120, cam.userData.eye).act.arm);
    const strip = await shot({ size: [270, 480], cast: { a: { kind: 'kid' } }, script: [{ shot: 'wide', title: 'LATE FOR TEA', for: 3 }] }, () => 45, (_s, _c, C) => +C.titles[0].band[3].toFixed(3));
    // Başların tepesi (ekranda, −1…1) başlık ekrandayken.
    const heads = (title) => shot({ cast: { a: { kind: 'kid', at: [-1, 0], hat: 'party' }, b: { kind: 'robot', at: [0, 0] }, c: { kind: 'kid', at: [1, 0] } }, script: [{ shot: 'wide', ...(title && { title: 'HELLO', sub: 'a small film' }), for: 3 }] }, () => 45, (stage, cam) => {
      const tops = []; stage.traverse((o) => { const h = o.userData.head; if (!h) return; const b = new THREE.Box3().setFromObject(h), v = b.getCenter(new THREE.Vector3()); v.y = b.max.y; tops.push(v.project(cam).y); }); return Math.max(...tops);
    });
    return { strip, arms: [await arm(70, 'facepalm'), await arm(-70, 'facepalm'), await arm(0, 'facepalm'), await arm(70, 'think'), await arm(-70, 'wave')], bare: await heads(false), titled: await heads(true) };
  });
  await p.close();
  // Kamera oyuncunun soluna (+x) geçince sol kol, sağına geçince sağ kol; önden alışılmış kol.
  check('hareket: tek kollu hareket kameraya yakın kolla yapılır', r.arms, ['L', 'R', 'R', 'L', 'R']);
  check(`başlık: dikey videoda üç satırlık başlık, uygulamanın düğmelerinin durduğu üst şeride girmez (üst kenar ${r.strip})`, r.strip <= 0.84, true);
  check(`kadraj: başlık varken başlar başlık bandının altında (${r.bare.toFixed(2)} → ${r.titled.toFixed(2)})`, r.titled < 0.42, true);
});

block('hareket: sarılma, verme ve zamana bağlı ölçüm', 4, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { judgeMotion } = await import('/src/kit/motionlint.js'), { timelineOf } = await import('/src/kit/lint.js');
    const comp = film({ id: 'x', music: false, voices: false, size: [320, 180], set: 'studio', cast: { a: { kind: 'kid', at: [-0.95, 0] }, b: { kind: 'kid', at: [0.95, 0] }, ball: { kind: 'ball', at: [-1.2, 0.4] } }, script: [
      { shot: 'wide', a: ['hold', 'ball'] }, { a: ['give', { prop: 'ball', to: 'b' }] }, { b: ['drop', 'ball'] }, { shot: 'medium:a', a: ['hug', 'b'], for: 3 }, { shot: 'wide', title: 'THE END', for: 2 }] });
    const inst = await mount(comp, { canvas: document.createElement('canvas') }), C = comp.screenplay.scenes[0], M = sampleMotion(comp), T = timelineOf(comp, inst);
    const gap = (t) => { const f = Math.round(t * comp.fps), at = (n) => { const A = M.actors[n], o = f * A.names.length * 3; return [A.P[o], A.P[o + 2]]; }, [u, v] = [at('a'), at('b')]; return Math.hypot(u[0] - v[0], u[1] - v[1]); };
    const h = C.steps[3], out = { apart: gap(h.t), mid: gap(h.t + 1.5), late: gap(h.t + 2.7), codes: [...new Set(judgeMotion(M, T).map((i) => i.code))], pair: C.shots.find((s) => Math.abs(s.t - h.t) < 1e-6)?.frame.on.join(), end: ((x) => x.t + x.dur >= C.end)(C.titles.at(-1)) };
    const R = inst.renderer; inst.dispose(); R.forceContextLoss(); return out;
  });
  await p.close();
  check(`hareket: sarılanlar birbirine yaklaşır ve adımın sonuna kadar öyle kalır (${r.apart.toFixed(2)} → ${r.mid.toFixed(2)} → ${r.late.toFixed(2)})`, [r.mid < r.apart * 0.65, Math.abs(r.late - r.mid) < 0.1], [true, true]);
  check('hareket: alma, verme, bırakma ve sarılma sıçramasız, ayak kaymasız, kamera sarsılmadan', r.codes, []);
  check('kadraj: sarılanlardan birine çekilen yakın plan ikisini de alır; son başlık filmin sonuna kadar kalır', [r.pair, r.end], ['a,b', true]);
});

block('kadraj: tepki veren kişinin yüzü', 12, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film, poseOf } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), out = { bad: [], worst: {}, jerk: 0 };
    const ACTS = { laugh: ['laugh'], cheer: ['cheer'], surprise: ['surprise'], yawn: ['yawn'], shiver: ['shiver'], fall: ['fall'], sit: ['sit', 'chair'], sleep: ['sleep'] };
    for (const [name, act] of Object.entries(ACTS)) for (const sh of ['close', 'medium']) for (const who of [{ age: 'child', sex: 'female', seed: 'ela' }, { age: 'adult', sex: 'male', seed: 'omar' }]) {
      const comp = film({ id: 'react', music: false, voices: false, size: [320, 180], set: 'studio', cast: { a: { kind: 'person', ...who, at: [0, 0.3] } }, script: [{ shot: 'wide', for: 0.4 }, { shot: `${sh}:a`, a: act, ...(name === 'sit' || name === 'sleep' ? { for: 2.6 } : {}) }, { shot: 'wide', for: 0.3 }] }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp), S = M.shots.find((x) => x.type === sh || (x.on ?? []).length === 1 && x.f0 > 5) ?? M.shots[1];
      let lo = 9, pj = 0; const c = M.cam, asp = M.aspect;
      for (let f = S.f0 + 1; f < S.f1; f++) {
        const F = C.faceAt.a(poseOf(C, 'a', f / comp.fps, 112, null)), o = f * 8, d = [c[o + 3], c[o + 4], c[o + 5]], rl = Math.hypot(d[2], d[0]) || 1, rt = [-d[2] / rl, 0, d[0] / rl], up = [rt[1] * d[2] - rt[2] * d[1], rt[2] * d[0] - rt[0] * d[2], rt[0] * d[1] - rt[1] * d[0]], tn = Math.tan((c[o + 6] * Math.PI) / 360);
        for (const P of [F.eye, F.mouth]) { const v = [P[0] - c[o], P[1] - c[o + 1], P[2] - c[o + 2]], z = v[0] * d[0] + v[1] * d[1] + v[2] * d[2], x = (v[0] * rt[0] + v[2] * rt[2]) / z / (tn * asp), y = (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / z / tn; lo = Math.min(lo, 1 - Math.max(Math.abs(x), Math.abs(y))); }
        if (f > S.f0 + 2) { const a2 = Math.hypot(...[0, 1, 2].map((i) => c[o + 8 + i] - 2 * c[o + i] + c[o - 8 + i])) / Math.max(0.5, Math.hypot(F.eye[0] - c[o], F.eye[1] - c[o + 1], F.eye[2] - c[o + 2])); pj = Math.max(pj, a2); }
      }
      const key = `${name} ${sh} ${who.age}`; out.worst[key] = lo.toFixed(2); if (lo < 0.04) out.bad.push(`${key}: ${lo.toFixed(2)}`); out.jerk = Math.max(out.jerk, pj); out.worst[key] += ' j' + (pj * 100).toFixed(1);
      const R = inst.renderer; inst.dispose(); R.forceContextLoss();
    }
    return out;
  });
  await p.close();
  if (process.env.VITHREE_GAIT) console.log('  tepki kadrajı (yüzün kenara en az payı):', JSON.stringify(r.worst), 'ivme', r.jerk.toFixed(4));
  check(`kadraj: tepki boyunca gözler ve ağız kadrajda (laugh, cheer, surprise, yawn, shiver, fall, sit, sleep × close, medium × çocuk, yetişkin; kamera ivmesi ${(r.jerk * 100).toFixed(2)}%)`, [r.bad, r.jerk < 0.007], [[], true]);
});
block('hareket: insan sıçramasız oynar', 18, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { findPops } = await import('/src/kit/motionlint.js');
    const P = (age, x, o = {}) => ({ kind: 'person', age, at: [x, 0], ...o }), films = {
      say: [{ a: P('child', -0.5), b: P('adult', 0.6) }, [{ a: ['say', 'You there, look at me! One, two, stop!'] }, { shot: 'medium:a', a: [['mood', 'angry'], ['say', 'Hey! That is mine!']] }, { b: 'surprise', for: 1.2 }, { shot: 'medium:a', a: [['mood', 'happy'], ['say', 'There is enough for four.']] }]],
      hold: [{ a: P('adult', -0.4), o: { kind: 'balloon', at: [-0.8, 0.3] }, u: { kind: 'umbrella', at: [0.6, 0.3] } }, [{ a: ['hold', 'o'] }, { a: ['drop', 'o'] }, { a: ['hold', 'u'] }, { a: ['drop', 'u'] }]],
      give: [{ a: P('child', -1), b: P('elder', 1), o: { kind: 'apple', at: [-1.2, 0.3] } }, [{ a: ['hold', 'o'] }, { a: ['give', { prop: 'o', to: 'b' }] }]],
      seated: [{ a: P('adult', 0) }, [{ a: 'sit', for: 2 }, { a: 'laugh' }, { a: 'cheer' }]],
      skip: [{ a: P('elder', -1.5) }, [{ a: ['walk', { to: [1.5, 0], gait: 'skip' }] }]],
      kneel: [{ a: P('elder', -0.4), b: P('toddler', 0.4) }, [{ a: ['hug', 'b'], for: 2.5 }]],
      lap: [{ a: P('child', -0.4), b: P('elder', 0.4) }, [{ b: ['sit', 'chair'], for: 1.6 }, { a: ['hug', 'b'], for: 1.4 }]],
      dog: [{ a: P('child', -0.4), b: { kind: 'dog', at: [0.4, 0] } }, [{ a: ['hug', 'b'], for: 2.5 }]] }, out = { pops: [] };
    for (const [id, [cast, script]] of Object.entries(films)) {
      const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script: [{ shot: 'wide', for: 0.4 }, ...script] }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), M = sampleMotion(comp);
      for (const x of findPops(M)) out.pops.push(`${id}: ${x.who} ${x.joint} f${x.frame}`);
      if (id === 'seated') { const A = M.actors.a, n = A.names.length * 3, y = []; for (let f = Math.round(2.4 * comp.fps); f < M.frames - 6; f++) y.push(A.P[f * n + 4]); out.bounce = Math.max(...y) - Math.min(...y); } // gövde oturaktan havalanmaz
      const R = inst.renderer; inst.dispose(); R.forceContextLoss();
    }
    { // Yürüyüş döngüsünde diz eğrisi (bir bacağın basışından sonraki basışına): yük binerken az kırılır, duruş ortasında düze yakındır, arkada kalırken itişin sonuna dek uzun kalır, salınımda ~60° bükülür. Uygun adımda diz kalça hizasına kalkar, baldır altında sarkar.
      const { poseOf } = await import('/src/kit/index.js'); out.knee = {};
      for (const g of ['walk', 'march']) {
        let S = null; const comp = film({ id: 'knee' + g, music: false, voices: false, size: [320, 180], set: 'studio', cast: { a: { kind: 'person', age: 'adult', sex: 'female', seed: 'ada', at: [-5, 0.3] } }, script: [{ a: ['walk', { to: [5, 0.3], ...(g === 'march' ? { gait: 'march' } : {}) }] }, { for: 1 }], setup(c) { S = c; } }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], mv = C.actors.a.moves[0];
        const at = (t) => { const q = poseOf(C, 'a', t, 112, null); S.chars.a.apply(q); return q; }, tm = (mv.t0 + mv.t1) / 2, T = (2 * Math.PI * 0.1) / (at(tm + 0.1).walk.phase - at(tm).walk.phase), N = 120, K = []; for (let i = 0; i < 2 * N; i++) K.push(at(tm + (i / N) * T).knees[1] * 57.3);
        const w0 = at(tm).walk, c0 = (((w0.phase / (2 * Math.PI)) % 1) + 1) % 1, hs = Math.round(((((0.5 - w0.duty / 2 - c0) % 1) + 1) % 1) * N) % N; // sağ ayağın yere değdiği an (bkz. bipedGait)
        const k = (u) => K[hs + Math.round((u / 100) * N)], mx = (a, b) => { let m = 0; for (let u = a; u <= b; u++) m = Math.max(m, k(u)); return Math.round(m); };
        out.knee[g] = { strike: Math.round(k(0)), load: mx(4, 20), mid: mx(24, 44), late: mx(44, 50), swing: mx(60, 90), stepsPerMin: Math.round(120 / T), curve: [0, 10, 15, 20, 30, 40, 50, 60, 70, 73, 80, 90].map((u) => Math.round(k(u))), peakAt: (() => { let m = 0, at = 0; for (let u = 50; u <= 99; u++) if (k(u) > m) { m = k(u); at = u; } return at; })(), stride: +((at(tm + T).x - at(tm).x) / 2 / 2.123 * 1.68).toFixed(3), speed: +((at(tm + T).x - at(tm).x) / T / 2.123 * 1.68).toFixed(3), F: +at(tm).walk.F.toFixed(3), duty: +at(tm).walk.duty.toFixed(3), len: +(mv.t1 - mv.t0).toFixed(2) };
        const R = inst.renderer; inst.dispose(); R.forceContextLoss();
      }
    }
    return out;
  });
  await p.close();
  check('hareket: konuşma hareketi, alıp bırakma, verme, oturarak gülme, sekme ve sarılmalar sıçramasız', r.pops, []);
  { const w = r.knee.walk, m = r.knee.march; if (process.env.VITHREE_GAIT) console.log('  diz eğrisi %0,10,15,20,30,40,50,60,70,73,80,90:', w.curve.join(' '), '· tepe %' + w.peakAt, '· adım', w.stride, 'm · hız', w.speed, 'm/sn (1,68 m boya göre) · F', w.F, 'duty', w.duty, '10 birim', w.len, 'sn', '· march', m.curve.join(' ')); check(`hareket: yürüyen yetişkinin dizi (basış ${w.strike}°, yük ${w.load}°, duruş ortası ${w.mid}°, itişten önce ${w.late}°, salınım ${w.swing}° (tepe %${w.peakAt}), ${w.stepsPerMin} adım/dk; uygun adım: duruş ortası ${m.mid}°, salınım ${m.swing}°, ${m.stepsPerMin} adım/dk)`, [w.strike <= 9, w.load <= 22, w.mid <= 16, w.late <= 20, w.swing >= 55 && w.swing <= 66, w.stepsPerMin >= 108 && w.stepsPerMin <= 120, w.peakAt >= 68 && w.peakAt <= 78, w.curve[6] <= 18, m.mid <= 16, m.swing >= 85 && m.swing <= 120 /* baldır dizin altında sarkar: 137° iken topuk kalçaya vuruyordu */, m.stepsPerMin >= 105 && m.stepsPerMin <= 132], [true, true, true, true, true, true, true, true, true, true, true]); }
  check(`hareket: oturan kişi gülerken oturaktan havalanmaz (${r.bounce.toFixed(3)})`, r.bounce < 0.12, true);
});

block('hareket: kısa adım, uygun adım, sekme, duruş, dönüş, sıçrama ve dans', 22, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { compileScript, poseOf, createCharacter } = await import('/src/kit/index.js'), { jointsOf } = await import('/src/kit/motionprobe.js'), motion = await import('/src/kit/motion.js'), out = {}, PEOPLE = new Set(['adult', 'child', 'elder', 'teen', 'toddler']);
    // Oyuncunun her karesi: eklemler (boya oranla), dizler (derece), poz
    const play = (kind, script, { at = [0, 0], cast = {}, T } = {}) => {
      const C = compileScript({ voices: false, music: false, set: 'studio', cast: { a: { ...(PEOPLE.has(kind) ? { kind: 'person', age: kind } : { kind }), seed: 'ada', at }, ...cast }, script: [{ for: 0.8 }, ...script, { for: 1 }] }), a = C.actors.a, ch = createCharacter({ ...a.spec, ...(a.spec.kind === 'person' && { quality: 'draft' }) }), J = jointsOf(ch, a.spec), v = ch.root.position.clone(), F = [], N = Math.round((T ?? C.steps.at(-1).t1) * 30);
      for (let f = 0; f < N; f++) { const q = poseOf(C, 'a', f / 30, 112, null); ch.apply(q); ch.root.updateMatrixWorld(true); const o = { f, k: q.knees?.map((x) => x * 57.3), yaw: q.rotY, J: {} }; for (const [n, obj, l] of J) { if (typeof l === 'function') l(v); else v.set(...l); v.applyMatrix4(obj.matrixWorld); o.J[n] = [v.x / ch.height, v.y / ch.height, v.z / ch.height]; } { const h = J.find((q) => q[0] === 'head'), M = h && h[1].matrixWorld.clone().invert(); if (M && Array.isArray(h[2])) o.face = ['left hand', 'right hand'].map((n) => { v.set(...o.J[n]).multiplyScalar(ch.height).applyMatrix4(M); return (v.y - h[2][1]) / ch.height; }); } F.push(o); }
      return { F, a, ch };
    };
    const jerk = (F) => { let m = 0; for (let i = 2; i < F.length; i++) for (const s of [0, 1]) m = Math.max(m, Math.abs(F[i].k[s] - 2 * F[i - 1].k[s] + F[i - 2].k[s])); return Math.round(m); }, air = (o, y = 0.012) => ['left', 'right'].every((s) => Math.min(o.J[`${s} heel`][1], (o.J[`${s} ball`] ?? o.J[`${s} toe`])[1]) > y), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // 1. Yarım adımlık yer değiştirme: dizde tek karelik sıçrama yok, geriye yarım adım atan arkasını dönmez
    out.few = {}; for (const k of ['adult', 'child', 'elder']) out.few[k] = Math.max(...[[0.25, 0], [0.5, 0], [-0.3, 0.3], [0, 0.5], [0, -0.4]].map((to) => jerk(play(k, [{ a: ['walk', { to }] }]).F)));
    // Kısa adımda hiçbir eklem bir karede boyun %6,5'inden çok gitmez (insan ve çizgi karakter; yönler: öne, yana, geriye); hızlı sekmede dizin hızı bir karede sıçramaz
    { const far = (F, by) => { let m = 0; for (let i = 2; i < F.length; i++) for (const n in F[i].J) m = Math.max(m, by(F[i].J[n], F[i - 1].J[n], F[i - 2].J[n])); return +m.toFixed(3); }; out.short = {}; for (const k of ['adult', 'child', 'kid', 'robot', 'creature']) out.short[k] = Math.max(...[[0, 1], [0.97, -0.22], [0.55, 0.44], [0.43, -0.9]].map((to) => far(play(k, [{ a: ['walk', { to }] }]).F, dist)));
      out.fast = ['adult', 'child'].map((k) => { const { F } = play(k, [{ a: ['walk', { to: [2, 0], gait: 'skip', for: k === 'adult' ? 1.5 : 2 }] }], { at: [-2, 0], cast: {} }); let m = 0; for (let i = 2; i < F.length; i++) for (const s of ['left knee', 'right knee']) { const d = [0, 1, 2].map((c) => F[i].J[s][c] - F[i].J.hips[c] - 2 * (F[i - 1].J[s][c] - F[i - 1].J.hips[c]) + F[i - 2].J[s][c] - F[i - 2].J.hips[c]); m = Math.max(m, Math.hypot(...d)); } return +m.toFixed(3); }); }
    out.back = Math.max(...play('adult', [{ a: ['walk', { to: [0, -0.35] }] }]).F.map((o) => Math.abs(Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw)))));
    { const G = motion.stepGrid?.([{ ts: 1, te: 1.5, n: 2, side: 0 }, { ts: 3.1, te: 3.5, n: 1, side: 1 }]); out.grid = G && [G.few.map((m) => Math.round(G.slot(m.ts)) === m.s && ((m.s % 2) + 2) % 2 === m.side && Math.abs(G.slot(m.te) - m.s - m.n) < 1e-6), [0.2, 1.2, 2, 3.3, 5].every((t) => Math.abs(G.time(G.slot(t)) - t) < 1e-9)]; }
    // 2. Uygun adım ve tepinme
    out.march = {}; for (const [k, g] of [['adult', 'march'], ['child', 'march'], ['elder', 'march'], ['adult', 'stomp']]) out.march[`${k} ${g}`] = jerk(play(k, [{ a: ['walk', { to: [3, 0], gait: g }] }], { at: [-1, 0] }).F);
    // 3. Sekme: her adımda aynı ayak iki kez basar, arada iki ayak da havadadır
    out.skip = {}; for (const k of ['adult', 'child', 'kid', 'creature']) { const { F, a } = play(k, [{ a: ['walk', { to: [4, 0], gait: 'skip' }] }], { at: [-1, 0] }), m = a.moves[0], W = F.filter((o) => o.f / 30 > m.t0 + 0.1 && o.f / 30 < m.t1 - 0.1); let flights = 0; for (let i = 1; i < W.length; i++) if (air(W[i]) && !air(W[i - 1])) flights++; out.skip[k] = [Math.abs(flights - m.steps) <= 1, +(W.filter((o) => air(o)).length / W.length).toFixed(2), m.steps / (m.t1 - m.t0) * 60 < 110]; }
    { const q = motion.skipGait && [0, 1].map((n) => { const S = []; for (let i = 0; i < 60; i++) { const g = motion.skipGait((n + i / 60 - motion.HOP_A / 2) * Math.PI, { S: 1, len: 1, hop: 0.1, dip: 0.05 }, { L: {}, R: {} }); S.push(g.L.stance ? 'L' : g.R.stance ? 'R' : '-'); } return S.join('').replace(/(.)\1+/g, '$1'); }); out.hops = q; }
    // 4. Yüzünü avuçlama: el gözlerin önündedir (başın ortasının hizası), çenede ya da göğüste değil
    out.palm = {}; for (const k of ['blob', 'creature', 'bird', 'critter', 'kid', 'robot']) { const { F, a } = play(k, [{ a: 'facepalm' }]), x = a.acts[0], o = F[Math.round((x.t0 + x.t1) / 2 * 30)], y = Math.max(...o.face); out.palm[k] = +(-y).toFixed(3); } // başın kendi ekseninde: eğilen başla birlikte ölçülür
    // 5. Ayakta duran: bir bacak düz, öteki dizi kırık ve ayağı önde; ağırlık değişince yer değiştirirler
    out.idle = {}; for (const k of ['adult', 'child', 'teen']) { const { F } = play(k, [{ for: 12 }]), d = F.map((o) => o.k[0] - o.k[1]), z = F.map((o) => o.J['left ball'][2] - o.J['right ball'][2]); out.idle[k] = [F.filter((o, i) => Math.abs(d[i]) > 9).length / F.length > 0.75, Math.max(...d) > 9 && Math.min(...d) < -9, Math.max(...z) - Math.min(...z) > 0.03, jerk(F) < 12]; }
    // 6. Yaşlının geniş dönüşü: tepe hızı düşük, dizi sıçramaz
    { const turn = (k) => { const { F } = play(k, [{ a: ['look', 'b'], for: 2.4 }], { cast: { b: { kind: 'ball', at: [0.1, -3] } } }); let w = 0; for (let i = 1; i < F.length; i++) w = Math.max(w, Math.abs(Math.atan2(Math.sin(F[i].yaw - F[i - 1].yaw), Math.cos(F[i].yaw - F[i - 1].yaw)))); return [Math.round(w * 30 * 57.3), jerk(F)]; }; out.turn = { elder: turn('elder'), adult: turn('adult') }; }
    // 7. Sıçrama: çökme eylemden önce başlar, diz tek karede kırılmaz, yükseklik insan ölçüsünde
    out.leap = {}; for (const k of ['adult', 'child', 'elder']) for (const act of ['jump', 'hop']) { const { F, a } = play(k, [{ a: act }]), i0 = Math.round(a.acts[0].t0 * 30), hips = F.map((o) => o.J.hips[1]); let snap = 0; for (let i = 1; i <= i0 + 2; i++) snap = Math.max(snap, Math.abs(F[i].k[0] - F[i - 1].k[0])); out.leap[`${k} ${act}`] = [Math.round(snap), +(Math.max(...F.map((o) => Math.min(o.J['left heel'][1], o.J['right heel'][1])))).toFixed(2), +(hips[0] - Math.min(...hips.slice(0, i0 + 4))).toFixed(3)]; }
    // 8. Dans yerdedir: her karede bir ayak basar; el sallarken el başın yanındadır
    out.dance = {}; for (const k of ['adult', 'child', 'elder']) { const { F, a } = play(k, [{ a: ['dance', { for: 3 }] }]), x = a.acts[0], W = F.filter((o) => o.f / 30 > x.t0 && o.f / 30 < x.t1), e = W.map((o) => o.J['left ball'][1] > 0.006 ? 'R' : o.J['right ball'][1] > 0.006 ? 'L' : ''); out.dance[k] = [W.filter((o) => air(o, 0.02)).length, e.includes('L') && e.includes('R')]; }
    // 9. Sekmenin itişi: basan diz kalkışta açılır, boştaki diz kalçaya çıkar, kalça duruştan yükseğe çıkar
    out.push = {}; for (const k of ['adult', 'child']) { const { F, a } = play(k, [{ a: ['walk', { to: [4, 0], gait: 'skip' }] }], { at: [-1, 0] }), m = a.moves[0], W = F.filter((o) => o.f / 30 > m.t0 + 0.5 && o.f / 30 < m.t1 - 0.5), L = W.filter((o) => air(o)); out.push[k] = [Math.round(Math.min(...L.map((o) => Math.min(...o.k)))), +(Math.max(...W.map((o) => o.J.hips[1])) - F[0].J.hips[1]).toFixed(3)]; }
    // 10. Çizgi karakterler: dansta bir ayak hep yerdedir ve ikisi de adım atar; dönüşte bir ayak çekilidir; sıçramaya eylemden önce çöker; kısa adımda arkasını dönmez
    out.toon = {}; for (const k of ['kid', 'robot', 'critter', 'blob', 'bird', 'creature']) {
      const low = (o, s) => Math.min(o.J[`${s} heel`][1], o.J[`${s} toe`][1]), rest = (F, s) => low(F[0], s), up = (F, o, s) => low(o, s) - rest(F, s), inAct = ({ F, a }, e = 0) => F.filter((o) => o.f / 30 > a.acts[0].t0 + e && o.f / 30 < a.acts[0].t1 - e);
      const D = play(k, [{ a: ['dance', { for: 3 }] }]), W = inAct(D), S = play(k, [{ a: 'spin' }]), U = inAct(S, 0.3), H = play(k, [{ a: 'jump' }]), i0 = Math.round(H.a.acts[0].t0 * 30), B = play(k, [{ a: ['walk', { to: [0, -0.4] }] }]);
      out.toon[k] = [W.filter((o) => Math.min(up(D.F, o, 'left'), up(D.F, o, 'right')) > 0.02).length, ['left', 'right'].every((s) => Math.max(...W.map((o) => up(D.F, o, s))) > 0.015), +Math.max(...U.map((o) => Math.abs(up(S.F, o, 'left') - up(S.F, o, 'right')))).toFixed(3), +(H.F[0].J.head[1] - Math.min(...H.F.slice(0, i0 + 5).map((o) => o.J.head[1]))).toFixed(3), +Math.max(...B.F.map((o) => Math.abs(Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw))))).toFixed(2)];
    }
    // 11. Yan duran dansa adımlayarak döner (gövde tek karede dönmez), sonra eski yönüne bakar; yandan görünen el sallamada el başı örtmez
    { const side = { b: { kind: 'ball', at: [6, 0] } }, { F, a } = play('adult', [{ a: ['look', 'b'], for: 1.2 }, { a: ['dance', { for: 3 }] }, { for: 1 }], { cast: side }), x = a.acts.find((q) => q.type === 'dance'), at = (t) => F[Math.round(t * 30)].yaw; let w = 0; for (let i = 1; i < F.length; i++) w = Math.max(w, Math.abs(F[i].yaw - F[i - 1].yaw)); const T = F.slice(Math.round(x.t0 * 30), Math.round((x.t0 + 1) * 30)); out.face = [+at(x.t0).toFixed(2), +at((x.t0 + x.t1) / 2).toFixed(2), +F.at(-1).yaw.toFixed(2), +w.toFixed(2), ['left', 'right'].every((s) => Math.max(...T.map((o) => o.J[`${s} ball`][1])) > 0.012)]; }
    // Bir tam tur dönmüş (−2π) oyuncu el sallarken kameraya sırtını dönmez; konuşana bakan da dansta kameraya döner
    { const C = compileScript({ voices: false, music: false, set: 'studio', cast: { a: { kind: 'robot', at: [0, 0] }, b: { kind: 'person', age: 'child', at: [2, 0.5] } }, script: [{ for: 0.5 }, ...[1.57, 3.1, 4.6, 6.28].map((v) => ({ a: ['look', v], for: 0.9 })), { a: 'wave' }, { b: ['say', 'Me too! Me too!'] }, { b: 'cheer' }, { a: ['dance', { for: 3 }] }, { for: 0.5 }] }), A = C.actors.a.acts, at = (x) => { const y = poseOf(C, 'a', (x.t0 + x.t1) / 2, 112, null).rotY; return +Math.abs(Math.atan2(Math.sin(y), Math.cos(y))).toFixed(2); }; poseOf(C, 'b', C.actors.b.acts[0].t0 + 0.6, 112, null) /* sevinen insan: kameraya döner, hata vermez */; out.front = [...A.map(at), +Math.abs(poseOf(C, 'a', A[0].t0 - 0.05, 112, null).rotY).toFixed(1)]; }
    out.sideWave = {}; for (const k of ['child', 'elder']) { const { F, a } = play(k, [{ a: ['look', 'b'], for: 1.2 }, { a: 'wave' }], { cast: { b: { kind: 'ball', at: [6, 0] } } }), x = a.acts.find((q) => q.type === 'wave'), W = F.filter((o) => o.f / 30 > x.t0 + 0.5 && o.f / 30 < x.t1 - 0.4); out.sideWave[k] = +Math.min(...W.map((o) => { const h = o.J['left hand'][1] > o.J['right hand'][1] ? o.J['left hand'] : o.J['right hand']; return Math.abs(h[0] - o.J.head[0]); })).toFixed(3); }
    // 12. Geriye adımda ayak parmak köküne iner, topuk bir karede kalkmaz; yürümeye yeni başlayanın dört adımlık yolu da sıçramaz
    out.behind = { adult: jerk(play('adult', [{ a: ['walk', { to: [0, -1] }] }]).F), child: jerk(play('child', [{ a: ['walk', { to: [0, -0.6] }] }]).F), toddler: jerk(play('toddler', [{ a: ['walk', { to: [1, 0] }] }]).F) };
    // 13. Sıçrarken diz ne kalkışta ne inişte tek karede kırılır
    out.jumpKnee = {}; for (const k of ['adult', 'child', 'elder']) for (const act of ['jump', 'hop']) out.jumpKnee[`${k} ${act}`] = jerk(play(k, [{ a: act }]).F);
    const accel = (F, n) => { let m = 0; for (let i = 2; i < F.length; i++) m = Math.max(m, Math.hypot(...[0, 1, 2].map((q) => F[i].J[n][q] - 2 * F[i - 1].J[n][q] + F[i - 2].J[n][q]))); return +m.toFixed(3); };
    // 14. Çizgi karakter arkasına dönerken ayak ucu savrulmaz, uzun kısa-adımda dizi fırlamaz
    out.whip = {}; for (const k of ['kid', 'blob', 'bird', 'creature']) { const T = play(k, [{ a: ['look', 'b'], for: 1.8 }, { a: ['look', 'camera'], for: 1.8 }], { cast: { b: { kind: 'ball', at: [0, -3] } } }).F, W = play(k, [{ a: ['walk', { to: [1.7, 0] }] }]).F; out.whip[k] = [Math.max(accel(T, 'left toe'), accel(T, 'right toe')), Math.max(accel(W, 'left knee'), accel(W, 'right knee'))]; }
    // 15. Uzun yürüyüşün hemen ardından kısa yürüyüş: ağırlık bir karede öteki bacağa atlamaz; eşya verirken de
    { const maxStep = (C, n) => { let m = 0; for (let f = 1; f < C.steps.at(-1).t1 * 30; f++) m = Math.max(m, Math.abs((poseOf(C, n, f / 30, 112, null).weight ?? 0) - (poseOf(C, n, (f - 1) / 30, 112, null).weight ?? 0))); return +m.toFixed(2); }; out.weight = [];
      for (const seed of ['mia', 'ada', 'tom', 'bo']) { const P = (at) => ({ kind: 'person', age: 'adult', seed, at }), b = { voices: false, music: false, set: 'studio' };
        out.weight.push(maxStep(compileScript({ ...b, cast: { a: P([-3.2, 0.4]) }, script: [{ for: 1 }, { a: ['walk', { to: [0.6, 0.4] }] }, { a: ['walk', { to: [2.6, 0.9] }] }, { for: 1 }] }), 'a'), maxStep(compileScript({ ...b, cast: { a: P([-0.8, 0]), c: P([0.8, 0]), bone: { kind: 'bone', heldBy: 'a' } }, script: [{ for: 2 }, { a: ['give', { prop: 'bone', to: 'c' }] }, { for: 1 }] }), 'a')); } }
    // 16. Sekme, hızlı yolda da basan ayağı kaydırmaz: adım bacağa sığmıyorsa yere değme kısalır
    out.planted = {}; { const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { footSlides } = await import('/src/kit/motionlint.js');
      for (const o of [{ kind: 'person', age: 'child' }, { kind: 'person', age: 'toddler' }, { kind: 'kid' }]) { const comp = film({ id: 'x', music: false, voices: false, size: [640, 360], set: 'studio', cast: { a: { ...o, seed: 'ada', at: [-2.5, 0] } }, script: [{ shot: 'wide', for: 0.5 }, { a: ['walk', { to: [2.8, 0], gait: 'skip', for: 2.4 }] }, { for: 0.5 }] }); const inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }); out.planted[o.age ?? o.kind] = +Math.max(...footSlides(sampleMotion(comp)).filter((q) => q.gait === 'skip').map((q) => q.slide)).toFixed(3); inst.dispose?.(); } }
    out.wave = {}; for (const k of ['adult', 'child']) { const { F, a } = play(k, [{ a: 'wave' }]), x = a.acts[0], W = F.filter((o) => o.f / 30 > x.t0 + 0.5 && o.f / 30 < x.t1 - 0.3); out.wave[k] = +Math.min(...W.map((o) => { const h = o.J['left hand'][1] > o.J['right hand'][1] ? o.J['left hand'] : o.J['right hand']; return Math.abs(h[0] - o.J.head[0]); })).toFixed(3); }
    return out;
  });
  await p.close();
  check(`hareket: kısa yer değiştirmede hiçbir eklem fırlamaz (boy/kare: ${Object.entries(r.short).map(([k, v]) => `${k} ${v}`).join(', ')})`, Object.entries(r.short).filter(([, v]) => v > 0.065), []);
  check(`hareket: hızlı sekmede diz tek karede kilitlenip kırılmaz (${r.fast.join(', ')} boy/kare²)`, r.fast.filter((v) => v > 0.1), []);
  const all = (o, f) => Object.entries(o).filter(([, v]) => !f(v)).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  if (process.env.VITHREE_GAIT) console.log(JSON.stringify(r, null, 1));
  check(`hareket: kısa yer değiştirmede diz sıçramaz (${Object.values(r.few).join(', ')}°)`, all(r.few, (v) => v <= 20), []);
  check(`hareket: geriye yarım adım atan arkasını dönmez (${r.back.toFixed(2)} rad)`, r.back < 0.8, true);
  check('hareket: adım takvimi kısa hareketlerin içine oturur, doğru ayakla başlar ve tersi alınır', r.grid, [[true, true], true]);
  check(`hareket: uygun adımda ve tepinmede diz sıçramaz (${Object.values(r.march).join(', ')}°)`, all(r.march, (v) => v <= 24), []);
  check('hareket: sekmede aynı ayak iki kez basar', r.hops, ['L-L', 'R-R']);
  check(`hareket: sekme her adımda bir kez havalanır (${Object.values(r.skip).map((v) => v[1]).join(', ')})`, all(r.skip, (v) => v[0] && v[1] > 0.12 && v[1] < 0.6 && v[2]), []);
  check(`hareket: yüzünü avuçlayan elini gözlerine götürür (baş ortasından aşağı ${Object.values(r.palm).join(', ')} boy)`, all(r.palm, (v) => v < 0.05), []);
  check('hareket: duran kişi tek bacağa basar, boştaki ayak öndedir, ağırlık değişir', all(r.idle, (v) => v.every(Boolean)), []);
  check(`hareket: yaşlının arkasına dönüşü ağırdır (tepe ${r.turn.elder[0]}°/sn, yetişkin ${r.turn.adult[0]}°/sn)`, [r.turn.elder[0] < 210, r.turn.adult[0] < 360, r.turn.elder[1] <= 12], [true, true, true]);
  check(`hareket: insanın sıçraması (${Object.entries(r.leap).map(([k, v]) => `${k} ${v[1]}`).join(', ')} boy)`, all(r.leap, ([snap, up, dip]) => snap <= 24 && up > 0.02 && up < 0.55 && dip > 0.02), []);
  check('hareket: insan dans ederken yerdedir ve ayak değiştirir', all(r.dance, (v) => v[0] === 0 && v[1]), []);
  check(`hareket: el sallarken el yüzün önüne gelmez (${Object.values(r.wave).join(', ')} boy)`, all(r.wave, (v) => v > 0.115), []);
  check(`hareket: sekmede itiş bacağı açılır, kalça duruştan yükselir (diz ${Object.values(r.push).map((v) => v[0]).join(', ')}°)`, all(r.push, (v) => v[0] <= 28 && v[1] > 0.03), []);
  check('hareket: çizgi karakter dansta yerdedir ve adım atar, dönüşte bir ayağını çeker, sıçramaya önceden çöker, kısa adımda arkasını dönmez', all(r.toon, (v) => v[0] === 0 && v[1] && v[2] > 0.03 && v[3] > 0.05 && v[4] < 0.9), []);
  check(`hareket: dansa adımlayarak döner, sonra eski yönüne bakar (${r.face.slice(0, 4).join(', ')} rad)`, [r.face[0] > 0.5, Math.abs(r.face[1]) < 0.25, r.face[2] > 0.5, r.face[3] < 0.2, r.face[4]], [true, true, true, true, true]);
  check(`hareket: tam tur dönmüş olan da el sallarken ve dansta kameraya bakar (${r.front.join(', ')} rad)`, [r.front[0] < 0.4, r.front[1] < 0.25, r.front[2] > 5], [true, true, true]);
  check(`hareket: yandan görünen el sallamada el başı örtmez (${Object.values(r.sideWave).join(', ')} boy)`, all(r.sideWave, (v) => v > 0.09), []);
  check(`hareket: geriye adımda ve küçük çocuğun kısa yürüyüşünde diz sıçramaz (${Object.values(r.behind).join(', ')}°)`, all(r.behind, (v) => v <= 15), []);
  check(`hareket: sıçrarken diz kalkışta ve inişte kırılmaz (${Object.values(r.jumpKnee).join(', ')}°)`, all(r.jumpKnee, (v) => v <= 17), []);
  check(`hareket: çizgi karakter dönerken ayak ucu savrulmaz, uzun adımda dizi fırlamaz (${Object.values(r.whip).join(' · ')} boy)`, all(r.whip, (v) => v[0] < 0.08 && v[1] < 0.09), []);
  check(`hareket: ağırlık bir karede bacak değiştirmez (${r.weight.join(', ')})`, r.weight.every((v) => v < 0.2), true);
  check(`hareket: hızlı sekmede basan ayak kaymaz (${Object.values(r.planted).join(', ')} boy)`, all(r.planted, (v) => v < 0.055), []);
});

block('hareket: insanın alışkanlığı, kolun inişi, kalkarken ağırlık ve boştaki eller', 6, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film, poseOf } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { findPops } = await import('/src/kit/motionlint.js'), V = await import('/src/kit/person-move.js');
    const out = { pops: [] }, shoot = async (id, cast, script) => { let S = null; const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script, setup(c) { S = c; } }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), M = sampleMotion(comp); for (const x of findPops(M)) out.pops.push(`${id} ${x.who} ${x.joint} ${x.frame}`); return { M, C: comp.screenplay.scenes[0], S, end: () => { const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } }; };
    const at = (M, n, j, f) => { const A = M.actors[n], o = (f * A.names.length + A.names.indexOf(j)) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]]; }, P = (age, x, o = {}) => ({ kind: 'person', age, at: [x, 0], ...o });
    { const a = V.personaOf(11), b = V.personaOf(12); out.persona = [JSON.stringify(a) === JSON.stringify(V.personaOf(11)), JSON.stringify(a) !== JSON.stringify(b), a.arm[0] !== a.arm[1]]; }
    { // birbirini kovalayan hareketler ve kısa yürüyüşler: kol biten hareketten sıradakine akar
      const acts = ['wave', 'think', 'cheer', 'surprise', 'stretch', 'facepalm', 'shrug', 'point', 'clap'], X = await shoot('acts', { a: P('adult', -1, { seed: 'ada' }), b: P('elder', 1, { seed: 'tom' }) }, [{ shot: 'wide', for: 0.4 }, ...acts.map((x) => ({ a: x, b: x })), { a: ['walk', { to: [-0.6, 0] }], b: ['walk', { to: [1.5, 0] }] }, { for: 0.5 }]), w = X.C.actors.a.acts[0], f = Math.round(w.t1 * 30), rest = at(X.M, 'a', 'left hand', 3)[1]; out.tail = +(at(X.M, 'a', 'left hand', f)[1] - rest).toFixed(3); X.end(); }
    { // oturaktan kalkan: kalça oturaktan ayrılırken gövdenin ağırlığı ayakların üstündedir
      const X = await shoot('rise', { a: P('adult', 0, { seed: 'ada', facing: 0 }) }, [{ shot: 'wide', a: ['sit', 'stool'], for: 2 }, { a: 'stand' }, { for: 1 }]), M = X.M; let n = 0; for (let f = 45; f < M.frames; f++) { const s = poseOf(X.C, 'a', f / 30, 112, null).sit ?? 0; if (s < 0.75 && f > 60) { n = f; break; } }
      const z = (j) => at(M, 'a', j, n)[2]; out.com = +((0.62 * z('chest') + 0.26 * z('hips') + 0.12 * z('head') - (z('left heel') + z('right heel')) / 2) / M.actors.a.h).toFixed(3); X.end(); }
    { // birisi konuşurken kimse ensesini kaşımaz; sessizlikte arada bir kıpırdar
      const X = await shoot('idle', { a: P('adult', -1), b: P('adult', 1), c: P('child', 2) }, [{ shot: 'wide', for: 0.4 }, { a: ['say', 'We could walk to the old house by the lake and stay there until the evening comes.'] }, { for: 40 }]), l = X.C.actors.a.lines[0]; let talk = 0, quiet = 0;
      for (let t = 0.2; t < X.C.end - 0.5; t += 0.1) for (const n of ['a', 'b', 'c']) { const g = poseOf(X.C, n, t, 112, null).mind?.gest?.some((q) => q.type === 'idle' && q.e > 0.05); if (g) { if (t > l.start && t < l.end) talk++; else quiet++; } } const all = (X.C.end - l.end) * 30; out.idle = [talk, +(quiet / all).toFixed(3)]; X.end(); }
    return out;
  });
  await p.close();
  check('hareket: alışkanlık tohumdan gelir, iki kol eşit değildir', r.persona, [true, true, true]);
  check('hareket: art arda hareketlerde ve kısa yürüyüşte sıçrama yok', r.pops, []);
  check(`hareket: el sallayanın kolu hareket bitince düşmez, iner (${r.tail})`, r.tail > 0.1, true);
  check(`hareket: kalkarken ağırlık ayakların üstünde (topuktan ${r.com} boy önde)`, r.com > -0.01 && r.com < 0.16, true);
  check(`hareket: boştaki eller birisi konuşurken durur, sessizlikte arada bir kıpırdar (sürenin %${Math.round(r.idle[1] * 100)}'i)`, [r.idle[0], r.idle[1] > 0.02 && r.idle[1] < 0.3], [0, true]);
});

block('kamera dili: izleme, savurma, netlik kaydırma', 3, async () => {
  check('kamera: savurma ses verir, yürüyen olmayan izleme uyarılır, focus hataları adıyla', (await page.evaluate(async () => (await import('/tests/screenplay.test.js')).run())).camera, {
    whoosh: [[1.8, 0.4]], via: [null, 'whip'], warn: [0, 1, 'Screenplay, step 1: nobody of a walks during this track shot'],
    errors: ['unknown name "zed" in "focus" (known: ', '"focus" takes one name, or two differe', '"focusAt" needs "focus": ["mia", "bo"]', '"focusAt" is the second of the shot at'], fine: null,
  });
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { cameraFaults, project } = await import('/src/kit/motionlint.js');
    const spec = (dof) => ({ id: 'kd', music: false, voices: false, size: [320, 180], set: 'studio', ...(dof != null && { dof }), cast: { a: { kind: 'kid', at: [-3, 0.5] }, b: { kind: 'robot', at: [2.6, -2.4] } }, script: [
      { shot: 'wide', for: 1 }, { shot: 'track:a', a: ['walk', { to: [1, 0.5], for: 3 }] }, { shot: { type: 'two', focus: ['a', 'b'] }, for: 3 }, { shot: 'close:b', via: 'whip', for: 1.2 }] });
    const comp = film(spec()), canvas = document.createElement('canvas'), inst = await mount(comp, { canvas, scale: 0.5 }), st = inst.renderer.vithreeStage, C = comp.screenplay.scenes[0], M = sampleMotion(comp), out = {};
    const w = C.actors.a.moves[0], fps = M.fps, A = M.actors.a, n = A.names.length * 3, k = A.names.indexOf('body') < 0 ? 0 : A.names.indexOf('body'), X = [], S = [];
    for (let f = Math.round((w.t0 + 0.6) * fps); f < (w.t1 - 0.6) * fps; f++) { const i = f * n + k * 3, q = project(M, f, A.P[i], A.P[i + 1], A.P[i + 2]); X.push(q.x ?? q[0]); S.push(Math.hypot(M.cam[f * 8] - A.P[i], M.cam[f * 8 + 2] - A.P[i + 2])); }
    out.track = [Math.max(...X) - Math.min(...X), (Math.max(...S) - Math.min(...S)) / S[0], Math.abs(M.cam[Math.round((w.t1 - 0.1) * fps) * 8] - M.cam[Math.round(w.t0 * fps) * 8])];
    out.faults = cameraFaults(M).map((x) => x.kind);
    const buf = new Uint8Array(inst.width * inst.height * 4), at = async (t) => { const f = Math.round(t * fps); await inst.prepareFrame(f); inst.renderFrame(f); inst.readPixels(buf); return { dof: st.fx.dof && { ...st.fx.dof }, px: buf.slice() }; }, diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };
    const T = C.shots[2], d0 = (await at(T.t + 0.5)).dof, mid = await at(T.t + 1.5), d1 = (await at(T.t1 - 0.4)).dof, wide = (await at(0.8)).dof;
    out.rack = [d1.focus - d0.focus, mid.dof.focus > d0.focus + 0.3 && mid.dof.focus < d1.focus - 0.3, wide];
    const cut = C.shots[3].t, whip = await at(cut), before = await at(cut - 0.4), after = await at(cut + 0.4), again = await at(cut), mid2 = await at(T.t + 1.5);
    // savurma: yatay iz. Ortadaki karede komşu sütunların farkı, iki yandaki karelerinkinden çok küçüktür.
    const edges = (P) => { let d = 0; const W = inst.width, H = inst.height; for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) d += Math.abs(P[(y * W + x) * 4 + 1] - P[(y * W + x - 1) * 4 + 1]); return d / W / H; };
    out.whip = edges(whip.px) / Math.min(edges(before.px), edges(after.px)); out.pure = [diff(whip.px, again.px), diff(mid.px, mid2.px)];
    const R = inst.renderer; inst.dispose(); R.forceContextLoss();
    const off = await mount(film(spec(false)), { canvas: document.createElement('canvas'), scale: 0.25 }); off.renderFrame(Math.round((T.t + 1) * fps)); out.off = off.renderer.vithreeStage.fx.dof; const Q = off.renderer; off.dispose(); Q.forceContextLoss();
    return out;
  });
  await p.close();
  check(`kamera: izleme yürüyenle gider, kadraj sabit (ekranda ${r.track[0].toFixed(3)}, uzaklıkta %${(r.track[1] * 100).toFixed(1)}, yol ${r.track[2].toFixed(1)})`, [r.track[0] < 0.08, r.track[1] < 0.06, r.track[2] > 3], [true, true, true]);
  check('kamera: yeni hareketler kamera denetimine takılmaz', r.faults, []);
  check(`kamera: netlik öndekinden arkadakine kayar (${r.rack[0].toFixed(2)} birim); geniş çekim net; "dof": false kapatır`, [r.rack[0] > 1.5, r.rack[1], r.rack[2], r.off], [true, true, null, null]);
  check(`kamera: savurma yatay izdir (${r.whip.toFixed(2)}); kareler saf`, [r.whip < 0.6, r.pure], [true, [0, 0]]);
});

block('temas: el, eşya, yemek ve dikey kadraj', 64, async () => {
  const { formatId } = await import('../cli/format.js'), { judge } = await import('../cli/lint.js'), said = (fn) => { try { return fn(); } catch (e) { return e.message.slice(0, 34); } };
  check('biçim: --format ikinci boyu bulur, olmayanı söyler', [said(() => formatId('late-for-tea', 'reel', [root])), said(() => formatId('late-for-tea', 'wide', [root])), said(() => formatId('late-for-tea', 'square', [root])), said(() => formatId('nope', 'reel', [root]))], ['late-for-tea-reel', 'late-for-tea', '"late-for-tea" has no "square" for', '--format works with a film from a ']);
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { findPops, adrift, project } = await import('/src/kit/motionlint.js'), { timelineOf } = await import('/src/kit/lint.js');
    const out = { pops: [], air: [], far: [], shut: [] }, P = (age, x, o = {}) => ({ kind: 'person', age, at: [x, 0], ...o });
    const run = async (id, cast, script, o, fn) => {
      const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script, ...o }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp), at = (n, k, f) => { const A = M.actors[n], i = (f * A.names.length + Math.max(0, A.names.indexOf(k))) * 3; return [A.P[i], A.P[i + 1], A.P[i + 2]]; };
      for (const x of findPops(M)) out.pops.push(`${id}: ${x.who} ${x.joint} f${x.frame}`); for (const x of adrift(M)) out.air.push(`${id}: ${x.who} f${x.frame}`);
      const v = fn?.({ comp, inst, C, M, at }); const R = inst.renderer; inst.dispose(); R.forceContextLoss(); return v;
    };
    const near = ({ M, at, n = 'o', who, f }) => { const q = at(n, 0, f), B = M.actors[who]; return Math.min(...['left hand', 'right hand'].map((k) => Math.hypot(...at(who, k, f).map((v, i) => v - q[i])))) / B.h; };
    // Alma, verme (oturana), koyma: eşya hep bir eldedir. Aynı kayıtta eşya yerinden oynatılınca denetim bunu bulur.
    await run('pass', { a: P('child', -0.8), b: P('elder', 0.8), o: { kind: 'cup', at: [-1.2, 0.5] } }, [{ b: ['sit', 'chair'], for: 1.4 }, { a: ['pick', 'o'] }, { a: ['give', { prop: 'o', to: 'b' }] }, { a: ['take', 'o'] }, { a: ['put', { prop: 'o', at: [-1.2, 0.5] }] }], {}, ({ M, C }) => {
      const x = C.actors.a.acts.find((q) => q.type === 'give'), A = M.actors.o, f0 = Math.round(x.t0 * M.fps) + 2, was = A.P.slice(), k = A.names.length * 3; for (let f = f0; f < f0 + 12; f++) for (let i = 1; i < k; i += 3) A.P[f * k + i] += (f - f0) * 0.12; out.caught = adrift(M).length > 0; A.P.set(was);
    });
    // Yeni eşyaların her biri elde durur.
    for (const kind of ['book', 'phone', 'plate', 'tray', 'letter', 'key', 'flower', 'bouquet', 'bag', 'lantern', 'toy', 'bowl']) { const d = await run(kind, { a: P('adult', 0), o: { kind, at: [0.4, 0.5] } }, [{ a: ['pick', 'o'] }, { for: 0.5 }], {}, (x) => near({ ...x, who: 'a', f: x.M.frames - 4 })); if (d > 0.24) out.far.push(`${kind} ${d.toFixed(2)}`); }
    // Yerdeki yemek ısırılır; ulaşılamayan bildirilir.
    out.eats = await run('eat', { d: { kind: 'dog', at: [0, 0] }, c: { kind: 'cake', at: [0.9, 0.3] }, e: { kind: 'cat', at: [-3, 0] }, z: { kind: 'fish', at: [-1.4, 1.6] } }, [{ d: ['eat', { for: 2 }] }, { e: ['eat', { for: 1.5 }] }], {}, ({ comp, inst }) => timelineOf(comp, inst).eats.map((x) => [x.who, x.what, x.miss]));
    // Elleri dolu olan alamaz.
    const full = (act) => { try { film({ id: 'x', set: 'studio', cast: { a: P('adult', 0), u: { kind: 'cup' }, v: { kind: 'book' } }, script: [{ a: ['pick', 'u'] }, { a: act }] }); return ''; } catch (e) { return e.message; } }; out.full = /already holds "u"/.test(full(['pick', 'v'])); { let m = ''; try { film({ id: 'x', set: 'studio', cast: { a: P('adult', -0.6), b: P('adult', 0.6), u: { kind: 'cup' }, v: { kind: 'book', heldBy: 'b' } }, script: [{ a: ['pick', 'u'] }, { a: ['give', { prop: 'u', to: 'b' }] }] }); } catch (e) { m = e.message; } out.full &&= /step 2: b already holds "v".*put it down first/.test(m); } // eli dolu kişiye verme: adı ve çaresi yazan derleme hatası
    // Bukleler tepede halka gibi kalkmaz: en yüksek tel başın üst sınırını aşmaz (baş birimi).
    const { createPerson } = await import('/src/kit/person.js'); out.crown = 0; for (const age of ['child', 'adult']) for (const seed of [1, 2, 3]) createPerson({ kind: 'person', age, seed, hair: { style: 'curly' } }).root.traverse((m) => { const g = m.geometry?.attributes; if (g?.aHang) for (let i = 0; i < g.aRest.count; i++) out.crown = Math.max(out.crown, g.aRest.getY(i)); });
    // Uyku, sonraki kendi eylemine kadar sürer; `for` verilen en az o kadar.
    out.sleep = await run('sleep', { a: P('adult', 0), b: P('child', 2) }, [{ a: ['sleep', { for: 3 }] }, { b: ['say', 'Good night.'] }, { a: 'stand' }], {}, ({ C }) => { const x = C.actors.a.acts.find((q) => q.type === 'sleep'); return x.t1 - x.t0 > 3 && x.t1 > C.steps[2].t - 0.1 && x.t1 < C.steps[2].t + 1.4; });
    // Masada oturanın elleri masanın üstündedir; dikey kadrajda kamera odanın içinde, konuşanın başı karededir.
    const room = { preset: 'home', room: 'kitchen', seed: 'plum', quality: 'draft' }, talk = [{ shot: 'wide', a: ['sit', 'chair'], b: ['sit', 'chair'], for: 2 }, { a: ['say', 'Is it still raining?'] }, { b: ['say', 'It never stopped.'] }, { shot: 'full:a,b', a: ['say', 'Then we wait.'] }], who = { a: P('adult', -1.6, { at: [-1.6, 0.4] }), b: P('child', 1.6, { at: [1.6, 0.4] }) };
    out.table = await run('table', who, talk.slice(0, 1), { set: room }, ({ C, at }) => { const s = C.actors.a.seats?.[0], f = 55, h = Math.min(at('a', 'left hand', f)[1], at('a', 'right hand', f)[1]); return [!!s?.table, h > 0.85 && h < 1.25]; });
    for (const [id, size] of [['reel', [180, 320]], ['square', [240, 240]]]) await run(id, who, talk, { set: room, size }, ({ C, M, at }) => {
      const B = C.box; if (!C.recut || !B) out.shut.push(`${id}: not recomposed`);
      for (const s of C.steps.slice(1)) { const f = Math.round((s.t + 0.6) * M.fps), c = M.cam.subarray(f * 8, f * 8 + 3), n = C.actors.a.lines.some((l) => l.start < s.t + 0.6 && l.start > s.t - 0.2) ? 'a' : 'b', q = project(M, f, ...at(n, 'head', f)); if (c[0] < B.x0 - 0.1 || c[0] > B.x1 + 0.1 || c[2] < B.z0 - 0.1 || c[2] > B.z1 + 0.1 || c[1] > 3.4) out.shut.push(`${id} f${f}: camera outside the room`); if (!q || Math.abs(q.x) > M.aspect / 2 || Math.abs(q.y) > 0.5) out.shut.push(`${id} f${f}: ${n} is not in the frame`); }
    });
    return out;
  });
  await p.close();
  check('temas: alma, verme, geri alma ve koyma sıçramasız; eşya boşlukta yol almaz', [r.pops, r.air], [[], []]);
  check('temas: boşlukta giden eşyayı denetim bulur', r.caught, true);
  check('temas: yeni eşyaların her biri eldedir', r.far, []);
  check('temas: yerdeki yemek yenir, uzaktaki bildirilir', r.eats, [['d', 'c', null], ['e', null, 'z']]);
  check('temas: eli dolu olan ikinci eşyayı alamaz; uyku sonraki eyleme kadar sürer', [r.full, r.sleep], [true, true]);
  check(`temas: bukleler tepede ayağa kalkmaz (${r.crown.toFixed(3)})`, r.crown > 0.5 && r.crown < 0.615, true);
  check('temas: masada oturanın elleri masanın üstündedir', r.table, [true, true]);
  check('biçim: dikey ve kare kadrajda kamera odanın içinde, konuşan karede', r.shut, []);
  const T = { fps: 30, frames: 90, width: 1920, height: 1080, segments: [{ scene: 1, step: 1, t0: 0, t1: 3 }], shots: [{ t0: 0, t1: 3, type: 'wide', on: ['d'] }], lines: [], cards: [], moves: [], eats: [{ who: 'd', t0: 0.5, t1: 2, what: null, miss: 'c' }], props: [], clashes: [], kind: 'screenplay' };
  check('denetim: yenmeyen yemek bildirilir', judge([], T).filter((i) => i.code === 'uneaten').length, 1);
});

// Uzun başlık (veriyle gelen ad, dik kadrajda uzun cümle) okunmayacak kadar küçülmez: dengeli satırlara bölünür. Kısa ve elle bölünmüş başlığa dokunulmaz.
block('gündelik: yerden alma, koyma, verme, sarılma, oturma, okşama ve peşinden gitme', 24, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { findPops, penetrations } = await import('/src/kit/motionlint.js'), { compileScript, poseOf, bodyCircles } = await import('/src/kit/film.js');
    const out = { pick: {}, put: {}, take: {}, hug: {}, lean: {}, knee: {}, pat: {}, land: {}, apart: {}, spin: {}, pops: [] };
    const run = async (id, cast, script, fn) => {
      const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp), at = (n, k, f) => { const A = M.actors[n], i = (f * A.names.length + Math.max(0, A.names.indexOf(k))) * 3; return [A.P[i], A.P[i + 1], A.P[i + 2]]; };
      for (const x of findPops(M)) out.pops.push(`${id}: ${x.who} ${x.joint} f${x.frame}`); fn({ C, M, at }); const R = inst.renderer; inst.dispose(); R.forceContextLoss();
    };
    // İki elin eşyanın yüzeyine uzaklığı (uzak olanı), tutanın boyuna oranla
    const reach = ({ C, M, at }, who, t) => { const f = Math.round(t * 30), q = poseOf(C, 'o', f / 30, 112, null), c = [q.x, q.y + C.grips.o, q.z]; return +Math.max(...['left hand', 'right hand'].map((k) => Math.max(0, Math.hypot(...at(who, k, f).map((v, i) => v - c[i])) - C.propR.o) / M.actors[who].h)).toFixed(3); };
    for (const kind of ['kid', 'robot', 'bird']) await run(`pick-${kind}`, { a: { kind, at: [0, 0] }, o: { kind: 'toy', at: [0.1, 0.75] } }, [{ for: 0.4 }, { a: ['pick', 'o'] }, { for: 0.3 }, { a: ['put', { prop: 'o', at: [0.1, 0.75] }] }, { a: 'sit', for: 1 }, { for: 0.3 }], (x) => {
      const [k, u] = ['pick', 'put'].map((y) => x.C.actors.a.acts.find((q) => q.type === y)); out.pick[kind] = Math.max(reach(x, 'a', k.tc), reach(x, 'a', k.tc + 0.1)); out.put[kind] = Math.max(reach(x, 'a', u.tc), reach(x, 'a', u.tc - 0.1));
      const s = x.C.actors.a.sits[0][0]; let m = 0; for (let t = s; t < s + 0.7; t += 1 / 30) m = Math.max(m, poseOf(x.C, 'a', t, 112, null).lean); out.lean[kind] = [+m.toFixed(2), +poseOf(x.C, 'a', s + 0.9, 112, null).lean.toFixed(2)]; });
    // Boyları farklı iki kişi: alanın elleri eşyaya değer; uzun olanın eli kısanın yüzünde değil gövdesindedir. İnsandan alınan eşya konurken sıçramaz.
    for (const [x, sx, y, sy] of [['kid', 1, 'robot', 0.7], ['critter', 1.2, 'blob', 0.8], ['person', 1, 'kid', 1]]) { const d = 0.36 * (sx + sy) + 0.15; await run(`give-${x}-${y}`, { a: { kind: x, scale: sx, at: [-d, 0], ...(x === 'person' && { age: 'adult' }) }, b: { kind: y, scale: sy, at: [d, 0] }, o: { kind: 'toy', heldBy: 'a' } }, [{ for: 0.4 }, { a: ['give', { to: 'b', prop: 'o' }] }, { for: 0.4 }, { b: ['put', { prop: 'o', at: [d + 0.1, 0.8] }] }, { a: ['hug', 'b'], for: 1.4 }], (q) => {
      const t = q.C.actors.b.acts.find((v) => v.type === 'take'), h = q.C.actors.a.acts.find((v) => v.type === 'hug'); if (x !== 'person') { out.take[`${x}-${y}`] = reach(q, 'b', t.tc); out.hug[`${x}-${y}`] = +(q.at('a', 'right hand', Math.round((h.t0 + h.t1) * 15))[1] / q.M.actors.b.h).toFixed(2); } }); }
    out.pops = out.pops.filter((v) => / o /.test(v));
    // İnsan yerdeki eşyaya tek dizinin üstüne iner
    for (const age of ['adult', 'child']) await run(`knee-${age}`, { a: { kind: 'person', age, at: [0, 0] }, o: { kind: 'cup', at: [0.5, 0] } }, [{ a: ['pick', 'o'] }, { for: 0.3 }], (x) => { const f = Math.round(x.C.actors.a.acts[0].tc * 30), [u, v] = ['left knee', 'right knee'].map((k) => x.at('a', k, f)[1] / x.M.actors.a.h); out.knee[age] = [+Math.max(u, v).toFixed(2), +Math.min(u, v).toFixed(2)]; });
    // Çocuk iri köpeği okşar: gövdesi köpeğinkinden ayrıdır, eli başının içinden geçmez
    for (const age of ['toddler', 'child']) for (const sd of [1, -1]) await run(`pat-${age}`, { a: { kind: 'person', age, seed: 'lily', at: [-0.75 * sd, 0] }, d: { kind: 'dog', breed: 'retriever', style: 'real', at: [0.75 * sd, 0] } }, [{ a: ['pat', 'd'] }], ({ C, M }) => { const x = C.actors.a.acts.find((q) => q.type === 'pat'), t = (x.tc + x.tl) / 2, P = poseOf(C, 'a', t, 112, null), Q = poseOf(C, 'd', t, 112, null), S = C.actors.d.shape, s = Math.sin(Q.rotY), c = Math.cos(Q.rotY), dx = P.x - Q.x, dz = P.z - Q.z, u = Math.max(-S.tail, Math.min(S.head, dx * s + dz * c)); out.pat[`${age} ${sd}`] = [+(Math.hypot(dx - s * u, dz - c * u) - S.bodyR).toFixed(2), penetrations(M).length]; });
    // Hızlı sekmede ayak yere yavaşlayarak değer (boy/kare)
    for (const age of ['adult', 'child']) await run(`skip-${age}`, { a: { kind: 'person', age, seed: 'ada', at: [-2.25, 0] } }, [{ for: 0.6 }, { a: ['walk', { to: [2.25, 0], gait: 'skip', for: 1.3 }] }, { for: 0.8 }], ({ M }) => { const A = M.actors.a; let m = 0; for (const s of ['left', 'right']) { const low = (f) => Math.min(...A.feet[s].map((i) => A.P[(f * A.names.length + i) * 3 + 1])), g = Math.min(...Array.from({ length: M.frames }, (_, f) => low(f))); for (let f = 4; f < M.frames - 1; f++) if (low(f) - g < 0.008 * A.h && low(f - 1) - g > 0.008 * A.h) m = Math.max(m, (low(f - 1) - low(f)) / A.h); } out.land[age] = +m.toFixed(3); });
    // Aynı liderin peşindeki iki hayvan ve inekler iç içe geçmez; kimse olduğu yerde tam tur dönmez (rad/kare)
    { const B = (k, at) => ({ ...(k === 'person' ? { kind: k } : k === 'cow' ? { kind: 'animal', species: k, style: 'real' } : { kind: k, style: 'real' }), at }), F = (n) => ({ who: n, side: 'behind' }), T = {
      two: [[['person', -2, 0], ['dog', -4.5, -0.8], ['cat', -4.5, 0.9]], [{ b: ['follow', F('a')], c: ['follow', F('a')] }, { a: ['walk', { to: [2, 0] }] }, { a: ['walk', { to: [-2, 0.5] }] }, { for: 1 }]],
      cows: [[['cow', -2, 0], ['cow', -6, 0]], [{ b: ['follow', F('a')] }, { a: ['walk', { to: [2, 0] }] }, { a: ['walk', { to: [-2, 0.5] }] }, { for: 1 }]],
      herd: [[['cow', -2, 0], ['person', -4.5, 1.5]], [{ b: ['follow', 'a'] }, { a: ['walk', { to: [2, 0] }] }, { a: ['walk', { to: [-2, 0.5] }] }, { for: 1 }]],
      turn: [[['dog', -3, 0]], [{ a: ['run', { to: [3, 0] }] }, { a: ['run', { to: [-3, 0] }] }, { for: 0.6 }]] };
      for (const [id, [who, script]] of Object.entries(T)) { const N = ['a', 'b', 'c'].slice(0, who.length), C = compileScript({ voices: false, music: false, set: 'studio', cast: Object.fromEntries(N.map((n, i) => [n, B(who[i][0], who[i].slice(1))])), script }); let m = 0, y = 0; for (let t = C.start; t < C.end; t += 1 / 15) for (const u of N) for (const v of N) if (u < v) for (const g of bodyCircles(C, u, t)) for (const q of bodyCircles(C, v, t)) m = Math.max(m, 1 - Math.hypot(g.x - q.x, g.z - q.z) / (g.r + q.r));
        for (const n of N) { let b = null; for (let f = Math.ceil(C.start * 30); f < C.end * 30; f++) { const a = poseOf(C, n, f / 30, 112, null).rotY; if (b != null) y = Math.max(y, Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))); b = a; } } out.apart[id] = +m.toFixed(2); out.spin[id] = +y.toFixed(2); } }
    return out;
  });
  await p.close();
  const bad = (o, ok) => Object.entries(o).filter(([, v]) => !ok(v)).map(([k, v]) => `${k}: ${v}`), list = (o) => Object.values(o).map((v) => [v].flat().join('/')).join(', ');
  check(`gündelik: çizgi karakterin elleri yerden aldığı ve koyduğu eşyaya değer (${list(r.pick)}; ${list(r.put)} boy)`, [bad(r.pick, (v) => v < 0.08), bad(r.put, (v) => v < 0.09)], [[], []]);
  check(`gündelik: çizgi karakter öne eğilerek oturur, oturunca doğrulur (${list(r.lean)} rad)`, bad(r.lean, ([m, e]) => m > 0.35 && Math.abs(e) < 0.15), []);
  check(`gündelik: boyları farklıyken alanın elleri eşyaya yetişir, sarılan yüze değil gövdeye dokunur (${list(r.take)}; ${list(r.hug)} boy); eşya sıçramaz`, [r.take['kid-robot'] < 0.18, r.take['critter-blob'] < 0.2 /* kolu kısadır, uzanırken uzar */, r.hug['kid-robot'] < 0.60, r.hug['critter-blob'] < 0.66, r.pops], [true, true, true, true, []]);
  check(`gündelik: insan yerdeki eşyaya tek dizinin üstüne iner (dizler ${list(r.knee)} boy)`, bad(r.knee, ([u, d]) => u - d > 0.1 && d < 0.09), []);
  check(`okşama: çocuk iri köpeğin içine girmez, eli başından geçmez (gövde payı/geçme: ${list(r.pat)})`, bad(r.pat, ([d, n]) => d > 0.08 && n === 0), []);
  check(`hareket: hızlı sekmede ayak yere çarpmaz (${list(r.land)} boy/kare)`, bad(r.land, (v) => v < 0.045), []);
  check(`eşlik: aynı liderin peşindekiler ve inekler iç içe geçmez, kimse yerinde savrulmaz (${list(r.apart)}; ${list(r.spin)} rad/kare)`, [bad(r.apart, (v) => v < 0.2), bad(r.spin, (v) => v < 0.42)], [[], []]);
});

// Adım planı, kısa kol, sarılmanın çözülmesi, uzun gövdenin gerçek yeri ve yan yana oynayanların zamanı: her biri bir zamanlar gözle görülen bir kusurdu (ayak kayar, dirsek savrulur, okşayan ineğin içinden geçer).
block('hareket: adım yerinde durur, kol yetişir, kimse kimsenin içinden geçmez', 10, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { compileScript } = await import('/src/kit/film.js');
    const out = { jump: {}, slide: {}, near: {}, reach: {}, echo: [] };
    const run = async (id, cast, script, fn, set = 'studio') => { const comp = film({ id, music: false, voices: false, size: [320, 180], set, cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp); try { fn(M, C); } finally { const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } };
    const at = (A, f, i) => { const o = (f * A.names.length + i) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]]; }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    // Bir karelik sıçrama: eklemin o karedeki yolu, komşu karelerin uzun olanından ne kadar çok (boya oranla)
    const jump = (A, re, f0 = 2, f1 = A.vis.length - 2) => { let m = 0; A.names.forEach((n, i) => { if (!re.test(n)) return; for (let f = Math.max(2, f0); f < Math.min(f1, A.vis.length - 2); f++) { if (![-2, -1, 0, 1].every((d) => A.vis[f + d])) continue; const v = [-1, 0, 1].map((d) => far(at(A, f + d - 1, i), at(A, f + d, i))); m = Math.max(m, (v[1] - Math.max(v[0], v[2])) / A.h); } }); return +m.toFixed(3); };
    // Kayma: yerdeki ayağın bir basışta aldığı en uzun yol (boya oranla)
    const slide = (A) => { let worst = 0; const mid = Math.max(A.names.indexOf('hips'), A.names.indexOf('body')); for (const pts of Object.values(A.feet)) { const low = (f) => pts.reduce((a, i) => (at(A, f, i)[1] < at(A, f, a)[1] - 1e-4 ? i : a), pts[0]); let base = Infinity, sum = 0; for (let f = 0; f < A.vis.length; f++) base = Math.min(base, at(A, f, low(f))[1] - A.ground[f]); for (let f = 1; f < A.vis.length; f++) { const a = low(f - 1), b = low(f), on = [[f - 1, a], [f, b]].every(([g, i]) => at(A, g, i)[1] - A.ground[g] - base < 0.007 * A.h); m = Math.min(...[a, b].map((i) => flat(at(A, f - 1, i), at(A, f, i)))), go = flat(at(A, f - 1, mid), at(A, f, mid)); sum = on && A.vis[f] && A.vis[f - 1] && (go < 0.004 * A.h || m < 1.1 * go /* gövdeden hızlı giden ayak kaymaz, alçaktan savrulur */) ? sum + m : 0; worst = Math.max(worst, sum / A.h); } } return +worst.toFixed(3); };
    const P = (age, seed, at) => ({ kind: 'person', age, seed, at }), home = { preset: 'home', room: 'living', seed: 'plum', time: 'day' };
    for (const [id, a] of [['person', P('adult', 'ada', [0.3, 0.6])], ['kid', { kind: 'kid', at: [0.3, 0.6] }]]) await run(`door-${id}`, { a }, [{ shot: 'wide', a: ['door', 'enter'] }, { a: ['walk', { to: [0, 0.6] }] }, { for: 0.3 }, { a: ['door', 'exit'] }], (M) => { out.jump[`door-${id}`] = jump(M.actors.a, /heel|toe|ball|knee/); out.slide[`door-${id}`] = slide(M.actors.a); }, home);
    await run('hug', { a: P('adult', 'ada', [-1, 0]), b: P('child', 'lily', [1, 0]), o: { kind: 'letter', heldBy: 'a' } }, [{ for: 0.4 }, { a: ['hug', 'b'], for: 2 }, { for: 0.6 }], (M) => { out.jump.hug = jump(M.actors.a, /elbow/); });
    await run('pick', { a: { kind: 'animal', species: 'deer', style: 'real', at: [0, 0] }, o: { kind: 'toy', at: [0.6, 0.5] } }, [{ for: 0.5 }, { a: ['pick', 'o'] }, { for: 0.4 }, { a: ['walk', { to: [-1.2, 0.2] }] }], (M, C) => { const x = C.actors.a.acts[0]; out.jump.pick = jump(M.actors.a, /paw/, Math.round(x.t0 * 30), Math.round(x.t1 * 30)); });
    await run('skip', { a: { kind: 'blob', at: [2.5, 0], facing: -1.2 } }, [{ for: 0.6 }, { a: ['walk', { to: [-2, 0], gait: 'skip', for: 1.3 }] }, { for: 0.4 }], (M) => { out.slide.skip = slide(M.actors.a); });
    // Okşadıktan hemen sonra yürüyenler ve yan yana durup dönenler: kişi, hayvanın ön ve arka patilerinin arasındaki eksenden uzakta kalır (birim)
    for (const [id, script] of [['pat', [{ for: 0.5 }, { a: ['pat', 'b'] }, { a: ['walk', { to: [-2, 0.3] }], b: ['walk', { to: [-0.3, 0.8] }] }, { for: 0.6 }]], ['meet', [{ for: 0.5 }, { a: ['walk', { to: [-0.3, 0.1] }], b: ['walk', { to: [0.3, 0] }] }, { for: 0.8 }, { b: ['look', 'camera'] }, { for: 0.8 }]]]) await run(`near-${id}`, { a: P('adult', 'ada', [-1.2, 0]), b: { kind: 'animal', species: 'cow', style: 'real', at: [1.2, 0] } }, script, (M) => { const A = M.actors.a, B = M.actors.b, hip = A.names.indexOf('hips'), paw = (f, k) => { const u = at(B, f, B.names.indexOf(`left ${k} paw`)), v = at(B, f, B.names.indexOf(`right ${k} paw`)); return [(u[0] + v[0]) / 2, 0, (u[2] + v[2]) / 2]; }; let m = 9; for (let f = 0; f < M.frames; f++) { const u = paw(f, 'front'), v = paw(f, 'hind'), q = at(A, f, hip); for (let k = 0; k <= 10; k++) m = Math.min(m, flat(q, u.map((c, i) => c + ((v[i] - c) * k) / 10))); } out.near[id] = +m.toFixed(2); });
    // Kısa kollu damla: elinin okşadığı ya da sarıldığı gövdenin yüzeyine uzaklığı (birim)
    { const THREE = await import('/node_modules/three/build/three.module.js'); for (const [id, a, b, act, who] of [['okşama', 'blob', 'kid', 'pat', 'a'], ['sarılma', 'kid', 'blob', 'hug', 'b']]) { const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast: { a: { kind: a, at: [-1, 0] }, b: { kind: b, at: [1, 0] } }, script: [{ for: 0.3 }, { a: [act, 'b'], for: 2 }] }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], x = C.actors[who].acts.find((q) => q.type === act), t = (x.t0 + x.t1) / 2, v = new THREE.Vector3(), H = new THREE.Vector3(); C.probe.at(C.shots.findLastIndex((q) => q.t <= t + 1e-6), t); C.probe.chars[who].root.updateWorldMatrix(true, true); C.probe.chars[who].root.userData.joints.find((q) => q[0] === 'right hand')[1].getWorldPosition(H); let m = 9; const o = C.probe.chars[who === 'a' ? 'b' : 'a'].root; o.updateWorldMatrix(true, true); o.traverse((q) => { const g = q.isMesh && q.visible && q.geometry?.attributes?.position; if (g) for (let i = 0; i < g.count; i++) m = Math.min(m, q.getVertexPosition(i, v).applyMatrix4(q.matrixWorld).distanceTo(H)); }); out.reach[id] = +m.toFixed(3); const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } }
    { const two = (x) => compileScript({ voices: false, music: false, cast: { a: { kind: 'kid', at: [-1, 0] }, b: { kind: 'kid', at: [1, 0] } }, script: [{ a: x, b: x }, { for: 1 }] }), one = (x) => compileScript({ voices: false, music: false, cast: { a: { kind: 'kid', at: [-1, 0] }, b: { kind: 'kid', at: [1, 0] } }, script: [{ a: x }, { for: 1 }] }); for (const x of ['cheer', 'jump', 'laugh']) { const C = two(x), [u, v] = ['a', 'b'].map((n) => C.actors[n].acts[0]); out.echo.push(v.t0 - u.t0 > 0.03 && v.t0 - u.t0 < 0.2 && Math.abs(u.t1 - v.t1) < 1e-9 && Math.abs(C.end - one(x).end) < 1e-9); } }
    return out;
  });
  await p.close();
  const bad = (o, ok) => Object.entries(o).filter(([, v]) => !ok(v)).map(([k, v]) => `${k}: ${v}`), list = (o) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ');
  check(`hareket: kapıda diz ve ayak, sarılmada dirsek, yerden almada pati bir karede sıçramaz (${list(r.jump)} boy)`, bad(r.jump, (v) => v < 0.075), []);
  check(`hareket: eşikten geçen ve hızlı sekmeye kalkan ayak yerde kaymaz (${list(r.slide)} boy)`, bad(r.slide, (v) => v < 0.12), []);
  check(`hareket: okşadığı ineğin içinden geçmez, yanında dönen ineğin içinde kalmaz (${list(r.near)} birim)`, bad(r.near, (v) => v > 0.38), []);
  check(`hareket: kısa kollu damlanın eli okşadığına ve sarıldığına varır (${list(r.reach)} birim)`, bad(r.reach, (v) => v < 0.11), []);
  check('hareket: aynı eylemi yapan iki oyuncu birkaç kare arayla başlar, birlikte biter; film uzamaz', r.echo, [true, true, true]);
});

// İki ayaklının adımı (footwork.js → planSteps): yerinde dönen, kısa yol giden ve sarılan kişi ile çizgi çocuk basan ayağını kaydırmaz, hiçbir eklem tek karede sıçramaz;
// ineği okşayanın yüzü hayvanın başının ardında kalmaz, eli tüyün üstündedir.
block('hareket: insanın ve çizgi karakterin basan ayağı kaymaz; iri hayvanı okşayanın yüzü görünür', 14, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { poseOf } = await import('/src/kit/film.js'), { planSteps, stepsAt } = await import('/src/kit/footwork.js'), { startOf, moveBody, PLAIN } = await import('/src/kit/person-move.js');
    const out = { slide: {}, pop: {}, pat: {}, go: {}, jolt: {}, toe: 1, plan: null };
    const run = async (id, cast, script, fn) => { const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp); try { fn(M, C); } finally { const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } };
    const at = (A, f, i) => { const o = (f * A.names.length + i) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]]; }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // Yerde alınan yolun en uzunu; herhangi bir eklemin tek karede komşu karelerin 1,6 katını aşan yolu (boya oranla)
    const slide = (A) => { let m = 0; for (const L of Object.values(A.feet)) for (const i of L) { let low = 1e9, sum = 0; for (let f = 0; f < A.vis.length; f++) low = Math.min(low, at(A, f, i)[1] - A.ground[f]); for (let f = 1; f < A.vis.length; f++) { const a = at(A, f - 1, i), b = at(A, f, i), on = Math.max(a[1] - A.ground[f - 1], b[1] - A.ground[f]) - Math.max(0, low) < 0.007 * A.h; if (on) m = Math.max(m, (sum += Math.hypot(a[0] - b[0], a[2] - b[2])) / A.h); else sum = 0; } } return +m.toFixed(3); };
    const pop = (A) => { let m = 0; A.names.forEach((n, i) => { for (let f = 3; f < A.vis.length - 2; f++) { const v = [-1, 0, 1].map((d) => far(at(A, f + d - 1, i), at(A, f + d, i))); m = Math.max(m, (v[1] - 1.6 * Math.max(v[0], v[2])) / A.h); } }); return +m.toFixed(3); };
    const P = (age, seed, at, o = {}) => ({ kind: 'person', age, seed, at, ...o }), g = { for: 0.4 }, turn = [g, { a: ['look', [-3, 0]], for: 1.1 }, { a: ['walk', { to: [1.6, 0] }] }, { a: ['walk', { to: [0.6, 0.6] }] }, { for: 0.6 }], keep = (id, n = ['a']) => (M) => { out.slide[id] = Math.max(...n.map((k) => slide(M.actors[k]))); out.pop[id] = Math.max(...n.map((k) => pop(M.actors[k]))); };
    for (const [id, who] of [['elder', P('elder', 'nana', [0, 0])], ['child', P('child', 'tim', [0, 0])], ['kid', { kind: 'kid', at: [0, 0] }]]) await run(`steps-${id}`, { a: who }, turn, keep(id));
    await run('steps-hug', { a: P('adult', 'lily', [-0.9, 0]), b: P('child', 'tim', [0.9, 0]) }, [g, { a: ['hug', 'b'], for: 2 }, { for: 0.6 }], keep('hug', ['a', 'b']));
    // Neşeli yürüyüşte (ayak döngünün yarısından az basar) ve yerinde dönüşün adımında kalça bir karede fırlayıp düşmez, duran bacağın dizi öne atmaz. knee: tek karelik yolun komşu karelere oranı, hip: kalça yüksekliğinin ikinci farkı (boy); toe: çizgi karakterin yuvarlanan ayağının parmak ucu geriye kayar mı
    const jolt = (id) => (M) => { const A = M.actors.a, n = (k) => A.names.indexOf(k), y = (f) => at(A, f, n('hips'))[1] / A.h; let knee = 0, hip = 0; for (let f = 3; f < M.frames - 2; f++) { hip = Math.max(hip, Math.abs(y(f + 1) - 2 * y(f) + y(f - 1))); for (const i of [n('left knee'), n('right knee')]) { const v = [0, 1, 2].map((d) => far(at(A, f + d - 2, i), at(A, f + d - 1, i)) / A.h); if (v[1] > 0.045) knee = Math.max(knee, v[1] / Math.max(v[0], v[2])); } } out.jolt[id] = [+knee.toFixed(2), +hip.toFixed(4)]; }, glad = (to) => [{ for: 0.5, a: ['mood', 'happy'] }, { a: ['walk', { to }] }, { for: 0.6 }];
    await run('glad-toward', { a: P('teen', 'zoe', [-2.5, 0.5]) }, glad([-1, 2.2]), jolt('toward')); await run('glad-across', { a: P('teen', 'zoe', [-2.5, 0.5]) }, glad([2.5, 0.5]), jolt('across')); await run('turn-toddler', { a: P('toddler', 'bo', [0, 0]) }, [{ for: 0.5 }, { a: ['look', [-3, 0]], for: 1.2 }, { a: ['look', [3, 0]], for: 1.4 }, { a: ['look', 'camera'], for: 1.2 }, { a: ['look', [0, -3]], for: 1.4 }, { a: ['look', [3, 1]], for: 1.4 }], jolt('turn'));
    await run('roll-bird', { a: { kind: 'bird', at: [-2, 0] } }, [{ for: 0.5 }, { a: ['walk', { to: [1.5, 0] }] }, { for: 0.4 }], (M) => { const A = M.actors.a; let back = 0; for (const s of ['left', 'right']) { const i = A.names.indexOf(`${s} toe`), j = A.names.indexOf(`${s} heel`); let b = 0; for (let f = 1; f < M.frames; f++) { const q = at(A, f, i), d = (at(A, f - 1, i)[0] - q[0]) / A.h; if (q[1] - A.ground[f] < 0.01 * A.h && at(A, f, j)[1] - A.ground[f] > 0.02 * A.h) back = Math.max(back, (b += Math.max(0, d))); else b = 0; } } out.toe = +back.toFixed(4); });
    // Konuşan: aynı repliği aynı yerden söyleyen iki kişi aynı eli aynı anda oynatmaz (ellerin göğse göre yolu, kare kare ortalama fark); kısa etekli çocuğun sarkan eli eteğin dışındadır (kalçadan yana uzaklık, boy)
    { const T = []; for (const [id, who] of [['a', P('adult', 'lily', [0, 0])], ['b', P('adult', 'omar', [0, 0])], ['c', P('toddler', 'mo', [0, 0], { dress: 'short' })]]) await run(`talk-${id}`, { a: who }, [{ for: 0.5 }, { a: ['say', 'Yesterday I found a strange letter under the kitchen table.'] }], (M) => { const A = M.actors.a, n = (k) => A.names.indexOf(k), L = []; for (let f = 24; f < 110; f++) L.push(['left hand', 'right hand'].flatMap((k) => at(A, f, n(k)).map((v, j) => (v - at(A, f, n('chest'))[j]) / A.h))); T.push(L); if (id === 'c') out.hem = +Math.min(...['left hand', 'right hand'].map((k) => Math.abs(at(A, 8, n(k))[0] - at(A, 8, n('hips'))[0]) / A.h)).toFixed(3); });
      out.alike = +(T[0].reduce((s, v, f) => s + Math.hypot(...v.map((x, j) => x - T[1][f][j])), 0) / T[0].length).toFixed(3); }
    // Yola çıkış ve duruş: kalçanın hızı iki karede ne kadar değişir (boy/sn); durduktan sonra 0,3 sn içinde ellerin aldığı yol (boy)
    for (const [id, who] of [['adult', P('adult', 'lily', [-2, 0], { facing: 1.57 })], ['toddler', P('toddler', 'bo', [-2, 0], { facing: 1.57 })]]) await run(`start-${id}`, { a: who }, [{ a: ['look', [6, 0]], for: 0.9 }, { a: ['walk', { to: [id === 'adult' ? 1 : -0.6, 0] }] }, { a: ['look', [9, 0]], for: 1 }], (M, C) => {
      const A = M.actors.a, m = C.actors.a.moves[0], h = A.names.indexOf('hips'), v = (f) => ((at(A, f + 1, h)[0] - at(A, f - 1, h)[0]) * 15) / A.h; let step = 0; for (const [f0, f1] of [[m.t0 * 30 - 8, m.t0 * 30 + 12], [m.t1 * 30 - 12, m.t1 * 30 + 6]]) for (let f = Math.round(f0); f < f1; f++) step = Math.max(step, Math.abs(v(f + 2) - v(f)));
      let arm = 0; for (let f = Math.round(m.t1 * 30); f < m.t1 * 30 + 9; f++) { const H = A.names.indexOf('left hand'), K = A.names.indexOf('chest'), q = (g) => at(A, g, H).map((v, d) => v - at(A, g, K)[d]); arm += far(q(f), q(f - 1)) / A.h; } /* göğse göre: gövdenin kendi kayması kolun gecikmesi sayılmaz */ out.go[id] = [+step.toFixed(2), +arm.toFixed(3)]; });
    { const K = (age, mood) => startOf({ age }, PLAIN, mood), B = (k, t) => moveBody({ go: 1, end: 3, ramp: 0.5, v: 1, ph: 0, now: 0, out: 0.24, G: { arm: 0.62, lean: 0.07 } }, t, k), peak = (k) => { let b = 0, w = 0; for (let t = 3; t < 5; t += 0.02) { const q = -(B(k, t)?.head ?? 0) /* baş, gövdeden sonra öne düşer */; if (q < w) { w = q; b = t - 3; } } return +b.toFixed(2); }; const a = K('adult'), e = K('elder'), b = K('toddler');
      out.own = [B(a, 0.8).lean < -0.01, B(a, 1.25).lean > 0.03, peak(b) < peak(a) && peak(a) < peak(e), peak(a) < peak(K('adult', 'sleepy')), B(a, 0.2) === null && B(a, 6) === null, [B(a, 0.55), B(a, 5.5)].every((q) => !q || Math.abs(q.lean) < 1e-3)]; }
    // İnek ve geyik: kameradan bakınca (önden) iki baş okşarken ve sonrasında üst üste gelmez; el başın yüzeyindedir (uzaklıklar baş enine oranla)
    for (const [species, age] of [['cow', 'adult'], ['cow', 'child'], ['deer', 'adult']]) await run(`pat-${age}-${species}`, { a: P(age, 'lily', [-1.6, 0]), b: { kind: 'animal', species, style: 'real', at: [0.9, 0] } }, [{ b: ['look', [-3, 0]], for: 0.6 }, { a: ['pat', { who: 'b', for: 2 }] }, { for: 0.4 }], (M, C) => {
      const x = C.actors.a.acts.find((q) => q.type === 'pat'), A = M.actors.a, B = M.actors.b, hd = A.names.indexOf('head'), bd = B.names.indexOf('head'); let apart = 9, hand = 0; for (let f = Math.round(x.tc * 30); f < M.frames; f++) { const u = at(A, f, hd), v = at(B, f, bd); apart = Math.min(apart, Math.hypot(u[0] - v[0], u[1] - v[1]) / B.head); if (f > (x.tc + 0.3) * 30 && f < (x.t1 - 0.8) * 30) hand = Math.max(hand, Math.min(...['left hand', 'right hand'].map((k) => far(at(A, f, A.names.indexOf(k)), v))) / B.head); }
      out.pat[`${age}-${species}`] = [+apart.toFixed(2), +hand.toFixed(2)]; });
    // Plan: yerinde dönen gövdenin izi adımlara bölünür; basan ayak sabittir, iki ayak birden kalkmaz, sonunda ikisi de yerindedir
    { const n = 100, W = new Float32Array(n * 8); for (let f = 0; f < n; f++) { const y = 1.6 * Math.min(1, Math.max(0, (f - 30) / 24)); for (let i = 0; i < 2; i++) { const s = i ? -0.06 : 0.06, o = (f * 2 + i) * 4; W[o] = s * Math.cos(y); W[o + 2] = -s * Math.sin(y); W[o + 3] = y; } } const F = planSteps({ n, P: W, free: new Uint8Array(n) }, 1); let bad = 0, both = 0, up = 0; for (let f = 1; f < n; f++) { const a = stepsAt(F, f - 1), b = stepsAt(F, f); if (b[0].y > 0.002 && b[1].y > 0.002) both++; for (let i = 0; i < 2; i++) { up = Math.max(up, b[i].y); if (a[i].v < 0 && b[i].v < 0 && Math.hypot(a[i].x - b[i].x, a[i].z - b[i].z) + Math.abs(a[i].yaw - b[i].yaw) > 1e-3) bad++; } } out.plan = [bad, both, up > 0.012, stepsAt(F, n - 1).every((q) => Math.abs(q.yaw - 1.6) < 0.5)]; }
    return out;
  });
  await p.close(); const show = (o) => Object.entries(o).map(([k, v]) => `${k} ${[v].flat().join('/')}`).join(', ');
  check(`hareket: basan ayak kaymaz: dönerken, yola çıkarken, dururken ve sarılırken (${show(r.slide)} boy)`, Object.values(r.slide).every((v) => v < 0.035), true);
  check(`hareket: adım atan eklem tek karede sıçramaz (${show(r.pop)} boy)`, Object.values(r.pop).every((v) => v < 0.06), true);
  check(`hareket: neşeli yürüyenin ve dönenin kalçası bir karede fırlamaz, duran dizi öne atmaz (diz oranı/kalça: ${show(r.jolt)})`, [r.jolt.toward[0] < 2.7, r.jolt.across[1] < 0.033, r.jolt.turn[1] < 0.0155], [true, true, true]);
  check(`hareket: çizgi karakterin yuvarlanan ayağının parmak ucu geri kaymaz (${r.toe} boy)`, r.toe < 0.009, true);
  check('hareket: yerinde dönüş adımlara bölünür; iki ayak birden kalkmaz', r.plan, [0, 0, true, true]);
  check(`hareket: insan yola yumuşak çıkar, yumuşak durur; durunca kolları hemen donmaz (hız farkı/el yolu: ${show(r.go)})`, [r.go.adult[0] < 0.24, r.go.toddler[0] < 0.2, r.go.adult[1] > 0.038, r.go.toddler[1] > 0.018], [true, true, true, true]);
  check('hareket: kalkıştan önce geri yaslanır, sonra öne düşer; yaşlı ağır, yeni yürüyen çabuk, yorgun adam geç durulur', r.own, [true, true, true, true, true, true]);
  check(`konuşma: iki kişi aynı sözü aynı ellerle söylemez (${r.alike} boy); elbiselinin sarkan eli eteğinin içinde değildir (${r.hem} boy)`, [r.alike > 0.045, r.hem > 0.17], [true, true]);
  check(`okşama: ineği ve geyiği okşayan, yüzünü hayvanın başının ardında saklamaz, eli tüye değer (${show(r.pat)})`, Object.values(r.pat).every(([apart, hand]) => apart > 1.3 && hand < 1.05), true);
});

// Yerinde dönüş (ayağın kökünde), ezilen ve sinsi yürüyen çizgi karakterin ayağı, kısa adımdan sonra kalça, kişinin kendi ağırlık değiştirme anları ve bütün gövdeyle oynanan jestler (toon-act.js, person-move.js).
block('hareket: dönen ayağının kökünde döner, jestler bütün gövdeyle oynanır, herkes kendi anında ağırlık değiştirir', 7, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { compileScript, poseOf } = await import('/src/kit/film.js'), { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), out = { spin: {}, hips: 0, body: {}, fall: {}, heel: 0, own: [] };
    const P = (age, seed, at, o = {}) => ({ kind: 'person', age, seed, at, ...o }), at = (A, f, n) => { const o = (f * A.names.length + A.names.indexOf(n)) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]].map((v) => v / A.h); }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const run = async (id, cast, script, fn) => { const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp); try { fn(M, C); } finally { const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } };
    const slide = (A) => { let m = 0; for (const L of Object.values(A.feet)) for (const i of L) { const n = A.names[i]; let low = 1e9, sum = 0; for (let f = 0; f < A.vis.length; f++) low = Math.min(low, at(A, f, n)[1] - A.ground[f] / A.h); for (let f = 1; f < A.vis.length; f++) { const a = at(A, f - 1, n), b = at(A, f, n); if (Math.max(a[1] - A.ground[f - 1] / A.h, b[1] - A.ground[f] / A.h) - Math.max(0, low) < 0.007) m = Math.max(m, (sum += Math.hypot(a[0] - b[0], a[2] - b[2]))); else sum = 0; } } return +m.toFixed(3); };
    const all = (a, L) => ({ ...Object.fromEntries(L.map((n) => [n, a])) }), K = { kid: { kind: 'kid', at: [-3, 0] }, robot: { kind: 'robot', at: [-1, 0] }, man: P('adult', 'omar', [1, 0]), gran: P('elder', 'nana', [3, 0]) }, N = Object.keys(K);
    await run('spin', K, [{ for: 0.5 }, all('spin', N), { for: 0.8 }], (M) => { for (const n of N) out.spin[n] = slide(M.actors[n]); });
    await run('few', { a: P('child', 'tim', [-1.5, 0]) }, [{ for: 0.5 }, ...[[-0.9, 0.4], [-0.9, 2], [0.4, 2.2], [0.1, 1.9], [1.5, 0]].map((to) => ({ a: ['walk', { to }] })), { for: 0.5 }], (M) => { const A = M.actors.a; let m = 0; for (let f = 3; f < M.frames - 2; f++) { const v = [-1, 0, 1].map((d) => far(at(A, f + d - 1, 'hips'), at(A, f + d, 'hips'))); m = Math.max(m, v[1] - 1.6 * Math.max(v[0], v[2])); } out.hips = +m.toFixed(4); });
    // Jest sürerken göğsün ve kalçanın aldığı yol (boy), duran hâliyle karşılaştırmaya gerek kalmadan: yalnız kolları oynayanın gövdesi durur
    const path = (A, n, f0, f1) => { let m = 0; for (let f = f0 + 1; f < f1; f++) m += far(at(A, f, n), at(A, f - 1, n)); return m; }, G = ['clap', 'wave', 'shrug', 'facepalm'];
    await run('acts', K, [{ for: 0.6 }, ...G.flatMap((a) => [all(a, N), { for: 0.3 }]), all('cheer', N), { for: 0.4 }, all(['fall', 'left'], N), { for: 0.5 }], (M, C) => {
      for (const g of G) { const x = C.actors.man.acts.find((q) => q.type === g), f0 = Math.round(x.t0 * 30), f1 = Math.round(x.t1 * 30); out.body[g] = ['kid', 'robot', 'man', 'gran'].map((n) => +path(M.actors[n], 'chest', f0, f1).toFixed(3)); }
      const c = C.actors.gran.acts.find((q) => q.type === 'cheer'), A = M.actors.gran; for (let f = Math.round(c.t0 * 30); f < c.t1 * 30; f++) out.heel = Math.max(out.heel, Math.min(...Object.values(A.feet).flat().map((i) => at(A, f, A.names[i])[1]))); out.heel = +out.heel.toFixed(3);
      for (const n of N) { const B = M.actors[n], x = C.actors[n].acts.find((q) => q.type === 'fall'); const side = (f) => at(B, f, 'head')[0] - at(B, f, 'hips')[0], s0 = side(Math.round(x.t0 * 30)), end = Math.round((x.t0 + 0.17 * (x.t1 - x.t0)) * 30) + 4, down = Math.sign(side(end) - s0); let back = 0, bend = 0; for (let f = Math.round(x.t0 * 30); f < x.t1 * 30; f++) { if (f < end) back = Math.max(back, -down * (side(f) - s0)); for (const s of ['left', 'right']) { const h = at(B, f, 'hips'), k = at(B, f, `${s} knee`), t = at(B, f, `${s} heel`); bend = Math.max(bend, 1 - far(h, t) / (far(h, k) + far(k, t))); } } out.fall[n] = [+back.toFixed(3), +bend.toFixed(3)]; } });
    // Ağırlık: kişi kadronun neresinde olursa olsun aynı anlarda, iki kişi ayrı anlarda
    const W = (cast, n) => { const C = compileScript({ voices: false, music: false, set: 'studio', cast, script: [{ for: 14 }] }); return Array.from({ length: 130 }, (_, i) => poseOf(C, n, i / 10 + 0.5, 112, null).weight); }, diff = (a, b) => +(a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length).toFixed(3), X = { kind: 'ball', at: [3, 1] }, mia = P('adult', 'mia', [0, 0]), one = W({ mia }, 'mia');
    out.own = [diff(one, W({ x: P('adult', 'x', [3, 0]), ball: X, mia }, 'mia')), ...['omar', 'ada', 'zoe'].map((n) => diff(one, W({ [n]: P('adult', n, [0, 0]) }, n))), diff(W({ kid: { kind: 'kid', at: [0, 0] } }, 'kid'), W({ bolt: { kind: 'robot', at: [0, 0] } }, 'bolt'))];
    return out;
  });
  await p.close(); const show = (o) => Object.entries(o).map(([k, v]) => `${k} ${[v].flat().join('/')}`).join(', ');
  check(`hareket: yerinde dönen, ayağının kökünde döner: parmak ucu yeri süpürmez (${show(r.spin)} boy)`, Object.values(r.spin).every((v) => v < 0.05), true);
  check(`hareket: kısa adımdan hemen sonra yürüyenin kalçası bir karede yana sıçramaz (${r.hips} boy)`, r.hips < 0.015, true);
  const sum = (i) => +Object.values(r.body).reduce((s, v) => s + v[i], 0).toFixed(3); check(`jestler: el çırpan, el sallayan, omuz silken ve yüzünü kapatan insanın gövdesi de oynar (yetişkin ${sum(2)}, yaşlı ${sum(3)} boy)`, [sum(2) > 0.28, sum(3) > 0.24], [true, true]);
  check(`jestler: düşen insan tahta gibi devrilmez, dizleri bükülür; sevinen yaşlı yerden kopmaz (${show(r.fall)}; topuk ${r.heel} boy)`, [r.fall.man[1] > 0.45, r.fall.gran[1] > 0.45, r.heel < 0.05], [true, true, true]);
  check(`hareket: ağırlık değiştirme anları kişinindir: kadrodaki yeriyle değişmez, başkasınınkine benzemez (${r.own.join(', ')})`, [r.own[0] === 0, r.own.slice(1).every((v) => v > 0.3)], [true, true]);
});

// Dört ayaklının patileri, yan yana duran hayvanların zamanı ve insanla teması: yük taşıyan pati kıpırdamaz, oturuşta, yemekten dönüşte ve sıçrayıştan inerken adım atılır (footwork.js);
// elma uzatan ineğin burnunun içinde durmaz; okşayan geldiği yandan öbürüne hayvanın içinden geçmez.
block('hareket: hayvanın basan patisi kaymaz, yan yana hayvanlar ayrı kıpırdar, insanla temas başın içinden geçmez', 10, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), { poseOf, bodyCircles } = await import('/src/kit/film.js'), { planFeet, footsAt } = await import('/src/kit/footwork.js');
    const out = { slide: {}, pop: {}, sync: {}, near: {}, plan: null };
    const run = async (id, cast, script, fn) => { const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0], M = sampleMotion(comp); try { fn(M, C); } finally { const R = inst.renderer; inst.dispose(); R.forceContextLoss(); } };
    const at = (A, f, i) => { const o = (f * A.names.length + i) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]]; }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    // Yerde alınan yolun en uzunu ve tek karede atlayan pati: o karenin yolu komşularının 1,6 katını ne kadar aşıyor (boya oranla)
    const slide = (A) => { let m = 0; for (const [i] of Object.values(A.feet)) { let low = 1e9, sum = 0; for (let f = 0; f < A.vis.length; f++) low = Math.min(low, at(A, f, i)[1] - A.ground[f]); for (let f = 1; f < A.vis.length; f++) { const a = at(A, f - 1, i), b = at(A, f, i), on = Math.max(a[1] - A.ground[f - 1], b[1] - A.ground[f]) - Math.max(0, low) < 0.007 * A.h; if (on) m = Math.max(m, (sum += flat(a, b)) / A.h); else sum = 0; } } return +m.toFixed(3); };
    const pop = (A) => { let m = 0; for (const [i] of Object.values(A.feet)) for (let f = 3; f < A.vis.length - 2; f++) { const v = [-1, 0, 1].map((d) => far(at(A, f + d - 1, i), at(A, f + d, i))); m = Math.max(m, (v[1] - 1.6 * Math.max(v[0], v[2])) / A.h); } return +m.toFixed(3); };
    const S = (species) => ({ kind: 'animal', species, style: 'real' }), T = { dog: { kind: 'dog' }, cat: { kind: 'cat', style: 'real' }, cow: S('cow'), mouse: S('mouse'), bunny: S('bunny') }, g = { for: 0.4 };
    for (const [id, cast, script] of [['dog', { f: { kind: 'apple', at: [0.7, 0.9] } }, [g, { a: ['eat', 'f'] }, { for: 0.6 }]], ['cat', {}, [g, { a: 'sit', for: 1.2 }]], ['cow', { f: { kind: 'apple', at: [0.7, 0.9] } }, [g, { a: ['eat', 'f'] }, { for: 0.6 }]], ['mouse', { f: { kind: 'apple', at: [0.7, 0.9] } }, [g, { a: ['eat', 'f'] }, { for: 0.6 }]], ['bunny', {}, [g, { a: ['run', { to: [2, 0] }] }, { for: 0.5 }]]])
      await run(`feet-${id}`, { a: { ...T[id], at: [id === 'bunny' ? -2 : 0, 0] }, ...cast }, script, (M) => { out.slide[id] = slide(M.actors.a); out.pop[id] = pop(M.actors.a); });
    // Yan yana iki köpek: kulakların gövdeye göre izi aynı değildir
    for (const [id, style] of [['real', 'real'], ['toon', 'toon']]) await run(`sync-${id}`, { a: { kind: 'dog', style, at: [-1.4, 0] }, b: { kind: 'dog', style, at: [1.4, 0] } }, [{ for: 4 }], (M) => {
      const E = ['a', 'b'].map((n) => { const A = M.actors[n], i = A.names.indexOf('left ear'), b = A.names.indexOf('body'); return Array.from({ length: 90 }, (_, f) => { const e = at(A, f + 20, i), q = at(A, f + 20, b); return e.map((v, k) => (v - q[k]) / A.h); }); }), mean = E.map((L) => [0, 1, 2].map((k) => L.reduce((s, v) => s + v[k], 0) / L.length)), D = E.map((L, j) => L.map((v) => v.map((x, k) => x - mean[j][k])));
      let apart = 0, own = 0; D[0].forEach((v, f) => { apart += Math.hypot(...v.map((x, k) => x - D[1][f][k])); own += Math.hypot(...v) + Math.hypot(...D[1][f]); }); out.sync[id] = [+(apart / own).toFixed(2), +(own / 180).toFixed(4)]; });
    const P = (at) => ({ kind: 'person', age: 'adult', seed: 'lily', at });
    // Burnunun dibindeki ineğe elma: önce geri çekilir; eşya geçerken ve sonrasında gövdeler ayrıdır, el başın dışındadır
    await run('give-cow', { a: P([-0.9, 0]), b: { ...S('cow'), at: [0.54, 0] }, o: { kind: 'apple', heldBy: 'a' } }, [{ for: 0.3 }, { a: ['give', { to: 'b', prop: 'o' }] }, { for: 0.8 }], (M, C) => {
      const x = C.actors.a.acts.find((q) => q.type === 'give'), A = M.actors.a, B = M.actors.b, h = A.names.indexOf('right hand'); let hand = 9, body = 0; for (let f = Math.round(x.t0 * 30); f < M.frames; f++) { hand = Math.min(hand, far(at(A, f, h), at(B, f, 0)) / B.head); for (const u of bodyCircles(C, 'a', f / 30)) for (const v of bodyCircles(C, 'b', f / 30)) body = Math.max(body, 1 - Math.hypot(u.x - v.x, u.z - v.z) / (u.r + v.r)); }
      out.near.give = [+hand.toFixed(2), +body.toFixed(2)]; });
    // Ayıyı okşayan vardığı yanda kalır; geyiğin başına inen el yanağından geçmez
    await run('pat-bear', { a: P([0, 2]), b: { ...S('bear'), at: [0.6, 0] } }, [{ b: ['look', [-3, 0]], for: 0.6 }, { a: ['pat', 'b'] }], (M, C) => { const x = C.actors.a.acts.find((q) => q.type === 'pat'), q = (t) => { const p = poseOf(C, 'a', t, 112, null); return [p.x, p.z]; }, u = q(x.t0), v = q(x.tc); out.near.bear = +Math.hypot(u[0] - v[0], u[1] - v[1]).toFixed(2); });
    await run('pat-deer', { a: P([-2, 0]), b: { ...S('deer'), at: [0.6, 0] } }, [{ b: ['look', [-3, 0]], for: 0.6 }, { a: ['pat', 'b'] }], (M, C) => { const x = C.actors.a.acts.find((q) => q.type === 'pat'), A = M.actors.a, B = M.actors.b, h = A.names.indexOf('right hand'); let m = 9; for (let f = Math.round(x.t0 * 30); f < x.tc * 30 - 1; f++) m = Math.min(m, far(at(A, f, h), at(B, f, 0)) / B.head); out.near.deer = +m.toFixed(2); });
    // Plan: yerde sürüklenen iz adıma döner, kalkmayan pati bastığı yerde sabittir
    { const n = 90, W = new Float32Array(n * 12); for (let f = 0; f < n; f++) for (let i = 0; i < 4; i++) W[(f * 4 + i) * 3] = 0.3 * Math.min(1, Math.max(0, (f - 30) / 20)); const F = planFeet({ n, P: W, free: new Uint8Array(n) }, 1); let bad = 0, up = 0, both = 0; for (let f = 1; f < n; f++) { const a = footsAt(F, f - 1), b = footsAt(F, f); let air = 0; for (let i = 0; i < 4; i++) { if (b[i].y > 0.008) air++; up = Math.max(up, b[i].y); if (!a[i].y && !b[i].y && Math.abs(a[i].x - b[i].x) > 1e-3) bad++; } both = Math.max(both, air); } out.plan = [bad, up > 0.02, both <= 3, footsAt(F, n - 1).every((q) => Math.abs(q.x - 0.3) < 0.02)]; }
    return out;
  });
  await p.close(); const show = (o) => Object.entries(o).map(([k, v]) => `${k} ${[v].flat().join('/')}`).join(', ');
  check(`hareket: hayvanın yük taşıyan patisi yerinde durur: otururken, yemekten dönerken, koşarken (${show(r.slide)} boy)`, Object.values(r.slide).every((v) => v < 0.05), true);
  check(`hareket: hayvanın patisi tek karede yer değiştirmez (${show(r.pop)} boy)`, Object.entries(r.pop).every(([k, v]) => v < (k === 'mouse' ? 0.065 /* farenin adımı dört karedir */ : 0.03)), true);
  check('hareket: sürüklenen pati adım atar; basan pati sabittir, dördü birden kalkmaz, sonunda yerindedir', r.plan, [0, true, true, true]);
  check(`hareket: yan yana iki köpek aynı anda kıpırdamaz (${show(r.sync)})`, Object.values(r.sync).every(([d, own]) => d > 0.3 && own > 0.0005), true);
  check(`temas: ineğe elma veren önce yer açar, eli başının içinde değildir; okşayan ayının içinden geçmez, el geyiğin başına tepeden iner (${show(r.near)})`, [r.near.give[0] > 0.9, r.near.give[1] < 0.05, r.near.bear < 0.6, r.near.deer > 0.58 /* el, indirilen başın tüyüne değer: 0,62–0,73; eskiden yanağındaydı */], [true, true, true, true]);
});

block('hareket: insanın yüzü, jesti ve tepkisi; yatan çizgi karakterin kolu, koşan kısa bacağın dizi', 8, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { compileScript, poseOf } = await import('/src/kit/film.js'), { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { sampleMotion } = await import('/src/kit/motionprobe.js'), out = { see: {}, own: {}, lie: {}, knee: {}, hand: {}, cup: {} };
    const P = (age, seed, at, o = {}) => ({ kind: 'person', age, seed, at, ...o }), at = (A, f, n) => { const o = (f * A.names.length + A.names.indexOf(n)) * 3; return [A.P[o], A.P[o + 1], A.P[o + 2]].map((v) => v / A.h); }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const run = async (id, cast, script) => { const comp = film({ id, music: false, voices: false, size: [320, 180], set: 'studio', cast, script }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), M = sampleMotion(comp), R = inst.renderer; inst.dispose(); R.forceContextLoss(); return M; };
    const mind = (C, n, t) => poseOf(C, n, t).mind;
    // Tepki: düşeni, bağıranı, sevineni ve eşya vereni görenler kendi gecikmeleriyle bakar; yazılmış eylem, bakış ve ruh hali önce gelir
    const four = (s, o = {}) => compileScript({ cast: { a: P('adult', 'omar', [-1.5, 0], o), f: P('child', 'tim', [0, 0]), b: P('adult', 'mark', [1.4, 0]), g: { kind: 'apple', heldBy: 'b' }, e: P('elder', 'rosa', [2.6, 0]) }, script: [{ for: 0.5, shot: 'wide' }, ...s] });
    const kinds = (C, n) => C.actors[n].react.filter((x) => ['startle', 'glad', 'notice'].includes(x.type)), first = (C, n) => kinds(C, n)[0];
    for (const [id, s] of Object.entries({ fall: { f: 'fall', for: 3 }, shout: { f: ['say', 'STOP that now!!'], for: 2 }, cheer: { f: 'cheer', for: 3 }, give: { b: ['give', { prop: 'g', to: 'e' }], for: 2 } })) { const C = four([s]); out.see[id] = [first(C, 'a')?.type ?? '-', id === 'give' ? first(C, 'b')?.type ?? '-' : first(C, 'f')?.type ?? '-']; if (id === 'fall') { const q = first(C, 'a'), w = first(C, 'e'); out.delay = q && w ? +Math.abs(q.t0 - w.t0).toFixed(3) : 0; out.brow = q ? +(mind(C, 'a', q.t0 + 0.2).face[3] - mind(C, 'a', q.t0 - 0.05).face[3]).toFixed(2) : 0; out.turn = +Math.abs(poseOf(C, 'a', 2).rotY + poseOf(C, 'a', 2).headYaw).toFixed(2); } }
    { const C = four([{ f: 'fall', a: 'wave', for: 3 }]); out.own.act = kinds(C, 'a').filter((x) => x.t0 < 2).length; const D = four([{ f: 'fall', a: ['mood', 'happy'], for: 3 }]); out.own.mood = kinds(D, 'a').length; const E = four([{ f: 'fall', a: ['look', [-6, 0]], for: 3 }]); out.own.look = +(poseOf(E, 'a', 2).rotY + poseOf(E, 'a', 2).headYaw).toFixed(2); }
    // Ruh hali: utangaç gözünü kaçırır, uykulunun başı düşer; yüz yavaş gevşer (üzgün kaş, mutluya dönerken yarım saniyede yolun yarısındadır)
    { const C = compileScript({ cast: { a: P('adult', 'omar', [0, 0], { mood: 'shy' }), b: P('child', 'tim', [1.5, 0], { mood: 'sleepy' }) }, script: [{ for: 9, shot: 'wide' }] }); let away = 0, lo = 9, hi = -9; for (let t = 1; t < 9; t += 0.1) { away += Math.abs(mind(C, 'a', t).gaze[0]) > 0.15 ? 1 : 0; const h = mind(C, 'b', t).head[0]; lo = Math.min(lo, h); hi = Math.max(hi, h); } out.shy = +(away / 80).toFixed(2); out.nod = +(hi - lo).toFixed(2); }
    { const C = compileScript({ cast: { a: P('adult', 'omar', [0, 0], { mood: 'sad' }) }, script: [{ for: 2, shot: 'wide' }, { a: ['mood', 'normal'], for: 3 }] }), b = (t) => mind(C, 'a', t).face[2]; out.leave = +((b(2.35) - b(4.5)) / (b(1.9) - b(4.5))).toFixed(2); }
    // Esneyen el ağzı, yüzünü avuçlayan gözleri örter; sağ elinde bardak tutan yüzüne boş elini götürür
    for (const age of ['adult', 'child', 'elder']) { const M = await run(`yawn-${age}`, { a: P(age, 'omar', [0, 0]) }, [{ for: 0.5, shot: 'wide' }, { a: ['yawn', { for: 2 }] }, { a: ['facepalm', { for: 2 }] }]), A = M.actors.a, x = (t) => far(at(A, Math.round(t * 30), 'left elbow'), at(A, Math.round(t * 30), 'right elbow')); out.hand[age] = +(x(1.5) - x(3.6)).toFixed(3); }
    { const M = await run('cup', { a: P('adult', 'lily', [0, 0]), g: { kind: 'cup', heldBy: 'a' } }, [{ for: 0.5, shot: 'wide' }, { a: ['yawn', { for: 2 }] }, { a: ['facepalm', { for: 2 }] }]), A = M.actors.a, d = (t) => +far(at(A, Math.round(t * 30), 'right hand'), at(A, Math.round(t * 30), 'head')).toFixed(3); out.cup = { yawn: d(1.5), facepalm: d(3.6) }; }
    for (const kind of ['kid', 'robot', 'blob', 'bird']) { const M = await run(`lie-${kind}`, { a: { kind, at: [0, 0] } }, [{ for: 0.5, shot: 'wide' }, { a: ['fall', 'left'] }, { for: 0.3 }]), A = M.actors.a; let low = 9; for (let f = 15; f < M.frames; f++) for (const n of ['right hand', 'right elbow']) low = Math.min(low, at(A, f, n)[1] * A.h); out.lie[kind] = +low.toFixed(3); }
    for (const kind of ['bird', 'critter']) { const M = await run(`run-${kind}`, { a: { kind, at: [-3, 0] } }, [{ for: 0.5, shot: 'wide' }, { a: ['run', { to: [-0.5, 0] }] }, { for: 0.4 }]), A = M.actors.a; let m = 0; for (const n of ['left knee', 'right knee']) for (let f = 3; f < M.frames - 2; f++) { const v = [-1, 0, 1].map((d) => far(at(A, f + d - 1, n), at(A, f + d, n))); m = Math.max(m, v[1] - 1.6 * Math.max(v[0], v[2])); } out.knee[kind] = +m.toFixed(3); }
    return out;
  });
  await p.close();
  const show = (o) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ');
  check('hareket: düşeni, bağıranı, sevineni ve eşya vereni gören tepki verir; yapan vermez', r.see, { fall: ['startle', '-'], shout: ['startle', '-'], cheer: ['glad', '-'], give: ['notice', '-'] });
  check(`hareket: her tanık kendi gecikmesiyle irkilir (${r.delay} sn), kaşı kalkar (${r.brow}) ve düşene döner (${r.turn} rad)`, [r.delay > 0.03, r.brow > 0.3, r.turn > 0.6], [true, true, true]);
  check(`hareket: yazılan eylem, ruh hali ve bakış tepkiden önce gelir (${show(r.own)})`, [r.own.act, r.own.mood, r.own.look < -0.6], [0, 0, true]);
  check(`hareket: utangaç gözünü kaçırır (sürenin %${Math.round(r.shy * 100)}'i), uykulunun başı düşer (${r.nod} rad), üzgün kaş ağır gevşer (${r.leave})`, [r.shy > 0.4, r.nod > 0.12, r.leave > 0.45], [true, true, true]);
  check(`hareket: esneyen dirseklerini açar, yüzünü avuçlayan açmaz (${show(r.hand)} boy)`, Object.values(r.hand).every((v) => v > 0.06), true);
  check(`hareket: bardak tutan el esnerken ve yüzünü avuçlarken yüze gitmez (${show(r.cup)} boy)`, Object.values(r.cup).every((v) => v > 0.22), true);
  check(`hareket: yan yatan çizgi karakterin alttaki kolu yerin üstündedir (${show(r.lie)} birim)`, Object.values(r.lie).every((v) => v > 0.03), true);
  check(`hareket: koşan kısa bacağın dizi bir karede fırlamaz (${show(r.knee)} boy)`, Object.values(r.knee).every((v) => v < 0.06), true);
});

block('sahneleme: konuşanın yüzü, yataktaki, tavan, aynı masa ve yakalanan eşya', 80, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film, poseOf } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), deg = (v) => Math.abs(Math.atan2(Math.sin(v), Math.cos(v))) * 180 / Math.PI, out = {};
    const P = (age, seed, at, more) => ({ kind: 'person', age, seed, at, ...more }), home = (room, seed) => ({ preset: 'home', room, seed, time: 'evening', quality: 'draft' });
    const run = async (spec, use) => { const comp = film({ id: 'yeni', music: false, voices: false, size: [320, 180], ...spec }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0]; const at = (k, t) => C.probe.at(k, t).position.clone(), away = (n, k, t) => { const c = at(k, t), q = poseOf(C, n, t, 112, { ...c }); return Math.round(deg(q.rotY + q.headYaw - Math.atan2(c.x - q.x, c.z - q.z))); }; const v = use(C, at, away); const R = inst.renderer; inst.dispose(); R.forceContextLoss(); return v; };
    const mid = (s, u = 0.5) => s.t + (s.t1 - s.t) * u;
    // Önde durup arkadakiyle konuşan ve arkadakini dinlerken düşünen
    out.talk = await run({ set: home('kitchen', 'plum'), cast: { a: P('adult', 'omar', [0.6, 1.1]), b: P('adult', 'lily', [-0.2, -1.2]) }, script: [{ shot: 'two:a,b', a: ['say', 'You read the news at the table every day.'] }] }, (C, at, away) => away('a', 0, mid(C.shots[0])));
    out.think = await run({ set: 'studio', cast: { a: P('child', 'ela', [0.4, 0.6]), b: P('adult', 'lily', [0, -1.4]) }, script: [{ shot: 'medium:b', b: ['say', 'Why do things fall down?'] }, { shot: 'two:a,b', a: 'think' }] }, (C, at, away) => away('a', 1, mid(C.shots[1])));
    // Oturanın arkasında duran: omuz üstü çekim onun ensesini değil yüzünü gösterir
    out.over = await run({ set: home('cafe', 'plum'), cast: { b: P('adult', 'lily', [1.4, -0.2]), a: P('adult', 'omar', [-1.5, 0.1]) }, script: [{ shot: 'wide', b: ['sit', 'chair'], for: 2 }, { shot: 'over:a,b', b: ['say', 'You are late. Ten years late.'] }] }, (C, at, away) => away('b', 1, mid(C.shots[1], 0.7)));
    // Yatakta uyuyan: yakın çekim başucunun önünden, boydan çekim yukarıdan
    out.bed = await run({ set: home('bedroom', 'plum'), cast: { a: P('child', 'ela', [1.3, -0.6]) }, script: [{ shot: 'wide', a: 'sleep', for: 2.5 }, { shot: 'close:a', for: 1 }, { shot: 'full:a', for: 1 }] }, (C, at) => { const b = C.beds[0], foot = (k) => { const c = at(k, mid(C.shots[k])); return [(c.x - b.x) * Math.sin(b.yaw) + (c.z - b.z) * Math.cos(b.yaw) + b.l / 2, c.y]; }; return [foot(1)[0], foot(2)[1]].map((v) => +v.toFixed(2)); });
    out.top = await run({ size: [180, 320], set: home('cafe', 'plum'), cast: { a: P('adult', 'omar', [-2.4, 0.4]), b: P('adult', 'lily', [2.2, 0.2]), c: P('child', 'ela', [0, -0.8]) }, script: [{ shot: { type: 'high', on: ['a', 'b', 'c'] }, for: 1.2 }] }, (C, at) => +at(0, mid(C.shots[0])).y.toFixed(2));
    // Oturan birinin yanına yürüyen, otururken onun masasını seçer
    out.table = await run({ set: home('cafe', 'plum'), cast: { a: P('adult', 'lily', [1.4, -0.2]), b: P('adult', 'omar', [-3, 1.6]) }, script: [{ shot: 'wide', a: ['sit', 'chair'], for: 1.6 }, { b: ['walk', { to: [-0.1, -0.2], then: 'a' }] }, { b: ['sit', 'chair'] }] }, (C) => { const s = ['a', 'b'].map((n) => [...C.actors[n].bound.values()].at(-1)); return +Math.hypot(s[0].x - s[1].x, s[0].z - s[1].z).toFixed(2); });
    // Arkasından geçileni izleyen oturan: baş bir karede öteki omza atlamaz. Yakalanan anahtar: kollar bir karede kapanmaz
    out.turn = await run({ set: 'studio', cast: { b: P('adult', 'lily', [0, 0.6]), a: P('adult', 'omar', [-1.2, -1]) }, script: [{ shot: 'wide', b: ['sit', 'chair'], for: 2 }, { b: ['look', 'a'], for: 0.6 }, { a: ['walk', { to: [1.2, -1], for: 2.4 }] }, { for: 0.5 }] }, (C) => { let m = 0, l = null; for (let f = 60; f < C.end * 30 - 1; f++) { const q = poseOf(C, 'b', f / 30, 112, null); if (l != null) m = Math.max(m, Math.abs(q.headYaw - l)); l = q.headYaw; } return +m.toFixed(2); });
    out.grab = await run({ set: 'studio', cast: { a: { kind: 'robot', at: [-1.3, 0] }, b: { kind: 'robot', at: [1.3, 0] }, k: { kind: 'key', heldBy: 'a' } }, script: [{ shot: 'wide', a: ['throw', { prop: 'k', to: 'b' }] }, { for: 0.6 }] }, (C) => { let m = 0, l = null; for (let f = 12; f < C.end * 30 - 1; f++) { const q = poseOf(C, 'b', f / 30, 112, null); if (l != null) m = Math.max(m, Math.abs(q.armL - l)); l = q.armL; } return +m.toFixed(2); });
    try { film({ id: 'x', cast: { a: { kind: 'person', hood: true } }, script: [{ for: 1 }] }); out.hood = 'yok'; } catch (e) { out.hood = e.message; }
    return out;
  });
  await p.close();
  if (process.env.VITHREE_GAIT) console.log('  ', JSON.stringify(r));
  check(`sahneleme: arkadakiyle konuşan kameraya sırtını dönmez (${r.talk}°), dinlerken tepki veren yüzünü gösterir (${r.think}°)`, [r.talk < 110, r.think < 70], [true, true]);
  check(`sahneleme: arkasında durulan oturanın sözünde yüzü görünür (${r.over}°)`, r.over < 45, true);
  check(`sahneleme: yataktaki yakın çekimde başucunun önünden (${r.bed[0]} birim), boydan çekimde yukarıdan (${r.bed[1]}) görünür`, [r.bed[0] > 0.2, r.bed[1] > 1.9], [true, true]);
  check(`sahneleme: kamera odada tavanın altında kalır (${r.top})`, r.top < 3.4, true);
  check(`sahneleme: oturan birinin yanına yürüyen onun masasına oturur (${r.table} birim)`, r.table < 1.9, true);
  check(`sahneleme: oturanın başı (${r.turn} rad) ve yakalayanın kolu (${r.grab} rad) bir karede sıçramaz`, [r.turn < 0.5, r.grab < 0.35], [true, true]);
  check('sahneleme: giysiye ait alan kişiye yazılınca yeri söylenir', /belongs to a garment/.test(r.hood), true);

  // Denetim: açısı elle verilmiş çekimde sırtı dönük konuşan
  const { judge } = await import('../cli/lint.js'), q = await browser.newPage(); await q.goto(`http://127.0.0.1:${port}/render.html`);
  const L = await q.evaluate(async () => { const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js'); const inst = await mount(film({ id: 'sirt', music: false, voices: false, size: [320, 180], set: 'studio', cast: { a: { kind: 'kid', at: [0.9, 1] }, b: { kind: 'kid', at: [0, -1.2] } }, script: [{ shot: { type: 'two', on: ['a', 'b'], az: 0 }, a: ['say', 'You read the news at the table every single day.'] }] }), { canvas: document.createElement('canvas'), scale: 0.3 }), probe = createProbe(inst), T = probe.timeline(), S = []; for (let f = 18; f < 66; f += 6) S.push(await probe.frame(f, { subjects: ['a', 'b'] })); return { T, S }; });
  await q.close(); const said = judge(L.S, L.T, []).filter((i) => i.code === 'facing-away').map((i) => /speaks with the back/.test(i.message ?? i.text ?? JSON.stringify(i)));
  check('denetim: grup çekiminde sırtı dönük konuşan bildirilir', said, [true]);
});

block('sahneleme: kalabalık, aks çizgisi ve tek karelik sıçramalar', 38, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film, poseOf } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), out = {}, V = (await import('/node_modules/three/build/three.module.js').catch(() => import('three'))).Vector3;
    const P = (age, seed, at, more) => ({ kind: 'person', age, seed, at, ...more }), home = (room, seed) => ({ preset: 'home', room, seed, time: 'evening', quality: 'draft' });
    const run = async (spec, use) => { const comp = film({ id: 'kalabalik', music: false, voices: false, size: [320, 180], ...spec }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.25 }), C = comp.screenplay.scenes[0]; const v = use(C, (k, t) => C.probe.at(k, t)); const R = inst.renderer; inst.dispose(); R.dispose(); R.forceContextLoss(); return v; };
    const mid = (s, u = 0.5) => s.t + (s.t1 - s.t) * u, xOf = (C, cam, n, t) => { const q = poseOf(C, n, t); return new V(q.x, 1.4, q.z).project(cam).x; }, apart = (C, cam, a, b, t) => +(Math.abs(xOf(C, cam, a, t) - xOf(C, cam, b, t))).toFixed(2);
    // En çok bir karede alınan yol, iki yanındaki karelere göre (eklem ya da eşyanın tepesi)
    const snap = (L) => { let m = 0; for (let i = 1; i < L.length - 2; i++) { const d = (j) => L[j + 1].distanceTo(L[j]); m = Math.max(m, d(i) - Math.max(d(i - 1), d(i + 1))); } return +m.toFixed(3); };
    const kid = (at) => ({ kind: 'kid', at });
    // Biri ötekinin tam önünde: kamera yana geçer. Açı yazılıysa kamera yerindedir, önde ya da arkada duran bir adımdan az açılır
    out.turn = await run({ set: 'meadow', cast: { a: kid([1, 1.6]), b: { kind: 'critter', ears: 'bear', at: [1.6, 1.3] }, c: kid([0.3, 1.5]), d: { kind: 'bird', at: [3.4, 0] } }, script: [{ shot: 'two:a,b', for: 1.5 }, { shot: 'wide', for: 1.5 }] }, (C, at) => [0, 1].map((k) => { const t = mid(C.shots[k]); return apart(C, at(k, t), 'a', 'b', t); }));
    out.aside = await run({ set: 'studio', cast: { a: kid([0, 1]), b: kid([0.1, -0.7]), c: kid([2, 0]) }, script: [{ shot: { type: 'wide', az: 0 }, for: 1.5 }] }, (C, at) => { const t = mid(C.shots[0]); return [apart(C, at(0, t), 'a', 'b', t), Math.max(...[['a', 0, 1], ['b', 0.1, -0.7], ['c', 2, 0]].map(([n, x, z]) => { const q = poseOf(C, n, t); return +Math.hypot(q.x - x, q.z - z).toFixed(2); }))]; });
    // Aks çizgisi: ilk çekim bir yandan; ikincisi aynı yanda kalır
    out.line = await run({ set: 'studio', cast: { a: kid([-1, 1]), b: kid([1, -1]) }, script: [{ shot: { type: 'two', on: ['a', 'b'], az: -62 }, a: ['say', 'Where were you?'] }, { shot: 'two:b,a', b: ['say', 'I was right here.'] }] }, (C, at) => [0, 1].map((k) => { const c = at(k, mid(C.shots[k])).position; return +((c.x + c.z) / Math.hypot(c.x, c.z)).toFixed(2); }));
    const track = (C, at, n, j, t0, t1) => { const L = [], root = C.probe.chars[n].root, J = j ? root.userData.joints.find((q) => q[0] === j) : null; for (let f = Math.ceil(t0 * 30); f < t1 * 30; f++) { const k = Math.max(0, C.shots.findLastIndex((s) => s.t <= f / 30)); at(k, f / 30); L.push(J ? J[1].localToWorld(((v) => (Array.isArray(J[2]) ? v.set(...J[2]) : (J[2](v), v)))(new V())) : root.children.length ? root.localToWorld(new V(0, 0.4, 0)) : new V()); } return L; };
    // Kalkan köpeğin kuyruğu, elden ele geçen çiçeğin başı, yere konan telefon, sırtı dönük sarılanın başı
    out.tail = await run({ set: home('bedroom', 'moon'), cast: { d: { kind: 'dog', breed: 'beagle', at: [0.2, 0.6] }, a: P('adult', 'omar', [-1.8, 0.4]) }, script: [{ shot: 'wide', d: 'sleep', for: 2.5 }, { for: 1.5 }] }, (C, at) => snap(track(C, at, 'd', 'tail', 1.6, C.end - 0.3)));
    out.flower = await run({ set: 'studio', cast: { a: P('child', 'ela', [0.8, 0.2]), b: P('adult', 'omar', [-0.4, 0]), f: { kind: 'flower', heldBy: 'a' } }, script: [{ shot: 'two:a,b', a: ['give', { prop: 'f', to: 'b' }] }, { for: 0.6 }] }, (C, at) => snap(track(C, at, 'f', null, 0.3, C.end - 0.3)));
    out.hug = 0; for (const z of [0.6, 1, 1.4, 1.8]) { const C = film({ id: 'sarilma', music: false, voices: false, set: 'studio', cast: { b: kid([-0.3, z]), a: kid([-1, 1.2]) }, script: [{ shot: 'wide', a: ['run', { to: [1, 1.6], then: [3, 1.6] }] }, { b: ['hug', 'a'], for: 2.4 }, { for: 0.8 }] }).screenplay.scenes[0]; for (const n of ['a', 'b']) { let l = null; for (let f = 3; f < C.end * 30 - 1; f++) { const v = poseOf(C, n, f / 30, 112, null).headYaw; if (l != null) out.hug = Math.max(out.hug, +Math.abs(v - l).toFixed(2)); l = v; } } }
    return out;
  });
  await p.close();
  if (process.env.VITHREE_GAIT) console.log('  ', JSON.stringify(r));
  check(`sahneleme: ikili ve geniş çekimde omuz omuza duran iki kişi ayrı görünür (başların arası ${r.turn} yarım kadraj)`, r.turn.every((v) => v > 0.23), true);
  check(`sahneleme: açı yazılıysa kamera yerinde kalır, arkada kalan bir adımdan az yana açılır (${r.aside})`, [r.aside[0] > 0.15, r.aside[1] > 0.1 && r.aside[1] <= 0.55], [true, true]);
  check(`sahneleme: konuşan iki kişinin çizgisi geçilmez (${r.line})`, r.line[0] < -0.1 && r.line[1] < -0.1, true);
  check(`hareket: kalkan köpeğin kuyruğu (${r.tail}), el değiştiren çiçeğin başı (${r.flower}) ve sarılanın başı (${r.hug} rad) bir karede sıçramaz`, [r.tail < 0.035, r.flower < 0.25, r.hug < 0.8], [true, true, true]);
});

block('sahneleme: yatanın yüzü ayakucundan görünür, kamera bunun için kadrajı bozmaz', 70, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film, poseOf } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js'), out = { seen: [] };
    const P = (age, seed, at, more) => ({ kind: 'person', age, seed, at, ...more }), home = (room, seed) => ({ preset: 'home', room, seed, time: 'day', quality: 'draft' });
    const run = async (spec, use) => { const comp = film({ id: 'yatan', music: false, voices: false, size: [960, 540] /* baş birkaç noktadan çok olsun: küçük tuvalde yazılım GL onu ölçemiyor */, ...spec }), inst = await mount(comp, { canvas: document.createElement('canvas'), scale: 0.5 }), C = comp.screenplay.scenes[0]; const v = await use(C, inst, comp); const R = inst.renderer; inst.dispose(); R.dispose(); R.forceContextLoss(); return v; };
    // Hastanede yaşlı, yatak odasında çocuk uyur; ötekiler ayaktadır. Geniş çekim ayakucundan bakar: yüzün görünen payı, kameranın eğimi ve merceği, ayaktakilerin ayağı
    for (const [room, age, at] of [['hospital', 'elder', [-0.6, 0.2]], ['bedroom', 'child', [-0.6, 0.2]]]) out.seen.push(await run({ set: home(room, 'mint'), cast: { g: P(age, 'omar', at), n: P('adult', 'ada', [-2.3, 0.9]), m: P('child', 'lily', [2.2, 1]) }, script: [{ shot: 'full:g', g: 'sleep', for: 3 }, { shot: 'wide', m: ['walk', { to: [1.5, 1] }] }, { for: 1 }] }, async (C, inst) => {
      const k = C.shots.length - 1, s = C.shots[k], t = s.t1 - 0.5, c = C.probe.at(k, t); c.updateMatrixWorld(); const pitch = -Math.asin(c.getWorldDirection(c.position.clone()).y) * 180 / Math.PI, fov = c.fov, feet = Math.min(...['n', 'm'].map((n) => { const q = poseOf(C, n, t); return c.position.clone().set(q.x, 0, q.z).project(c).y; }));
      const pr = createProbe(inst), F = await pr.frame(Math.round(t * 30), { subjects: ['g', 'n', 'm'] }); pr.dispose(); return [F.actors.g.headSeen ?? 0, pitch, fov, feet].map((v) => +v.toFixed(2)); }));
    // Yatakta uyanan doğrulurken kolu savrulmaz: dirseğin ve elin bir karedeki en uzun yolu (boya oranla)
    { const { sampleMotion } = await import('/src/kit/motionprobe.js'); out.wake = await run({ set: home('hospital', 'mint'), cast: { g: P('elder', 'omar', [-0.6, 0.2]) }, script: [{ shot: 'wide', g: 'sleep', for: 3 }, { for: 1 }, { g: ['say', 'Good morning.'] }] }, (C, inst, comp) => { const M = sampleMotion(comp), A = M.actors.g, n = A.names.length; let m = 0; A.names.forEach((q, i) => { if (/elbow|hand/.test(q)) for (let f = 3; f < A.vis.length - 2; f++) { const d = (g) => Math.hypot(...[0, 1, 2].map((c) => A.P[(g * n + i) * 3 + c] - A.P[((g - 1) * n + i) * 3 + c])); m = Math.max(m, (d(f) - Math.max(d(f - 1), d(f + 1))) / A.h); } }); return +m.toFixed(3); }); }
    return out;
  });
  await p.close();
  if (process.env.VITHREE_GAIT) console.log('  ', JSON.stringify(r));
  check(`hareket: yatakta uyanıp doğrulanın kolu bir karede savrulmaz (${r.wake} boy)`, r.wake < 0.045, true);
  check(`sahneleme: yatakta uyuyanın başı geniş çekimde görünür (hastane ${r.seen[0][0]}, yatak odası ${r.seen[1][0]})`, r.seen.map((q) => q[0] > 0.45), [true, true]);
  check(`sahneleme: uyuyan için kamera yükselip açılmaz, kimsenin ayağı kesilmez (eğim ${r.seen.map((q) => q[1])}°, açı ${r.seen.map((q) => q[2])}°, ayak ${r.seen.map((q) => q[3])})`, r.seen.map((q) => [q[1] < 18, q[2] < 42, q[3] > -1]), [[true, true, true], [true, true, true]]);
});

block('başlık, lamba ve karanlık: yazılı levha önünde koyu bant, alnın önünden çekilen lamba, duvardan ayrılan oyuncu', 75, async () => {
  const p = await browser.newPage(); await p.goto(`http://127.0.0.1:${port}/render.html`);
  const r = await p.evaluate(async () => {
    const { film } = await import('/src/kit/index.js'), { mount } = await import('/src/core/index.js'), { createProbe } = await import('/src/kit/lint.js'), out = {};
    const P = (age, seed, at, more) => ({ kind: 'person', age, seed, at, ...more }), home = (room, seed) => ({ preset: 'home', room, seed, time: 'evening', quality: 'draft' });
    const run = async (spec, use) => {
      const comp = film({ id: 'levha', music: false, voices: false, size: [640, 360], ...spec }), canvas = document.createElement('canvas'), inst = await mount(comp, { canvas, scale: 0.25 }), C = comp.screenplay.scenes[0], c2 = document.createElement('canvas'); let W, H, px;
      const draw = async (t) => { await inst.renderFrame(Math.round(t * 30)); W = c2.width = canvas.width; H = c2.height = canvas.height; const g = c2.getContext('2d'); g.drawImage(canvas, 0, 0); px = g.getImageData(0, 0, W, H).data; };
      const luma = (x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = Math.floor(y0 * H); y < y1 * H; y++) for (let x = Math.floor(x0 * W); x < x1 * W; x++) { const k = (y * W + x) * 4; s += px[k] * 0.2126 + px[k + 1] * 0.7152 + px[k + 2] * 0.0722; n++; } return +(s / n).toFixed(1); };
      const v = await use({ C, draw, luma, inst }); const R = inst.renderer; inst.dispose(); R.dispose(); R.forceContextLoss(); return v;
    };
    // Kara tahtanın önünde başlık: başlıklı ve başlıksız kare, başlığın yanında
    const B = await run({ set: home('classroom', 'moss'), cast: { a: P('adult', 'ada', [0, -0.8]) }, script: [{ shot: { type: 'wide', az: 0 }, title: 'HI', for: 1.6 }, { for: 1 }] }, async ({ C, draw, luma }) => { const T = C.titles[0], y = 0.5 - (T.band[1] + T.band[3]) / 4, L = []; for (const t of [T.t + T.dur * 0.6, C.end - 0.4]) { await draw(t); L.push(luma(0.25, y - 0.02, 0.42, y + 0.02)); } return [...L, +(C.probe.written?.(T) ?? 0).toFixed(2)]; });
    out.band = +(B[0] / B[1]).toFixed(2); out.sign = B[2];
    // Koyu tasarım, neon ışık: bant parlamaz; oyuncular duvardan ayrılır, duvar karanlık kalır
    const dark = { design: { seed: 'vault', place: 'room' }, skills: { lighting: 'neon' }, cast: { a: { kind: 'robot', color: '#6b7a3a', at: [0, 0] } } };
    out.glare = await run({ ...dark, script: [{ shot: 'wide', title: 'HI', for: 1.6 }] }, async ({ C, draw, luma }) => { const T = C.titles[0], y = 0.5 - (T.band[1] + T.band[3]) / 4; await draw(T.t + T.dur * 0.6); return luma(0.05, y - 0.02, 0.3, y + 0.02); });
    out.dark = await run({ ...dark, script: [{ shot: { type: 'medium', on: 'a', az: 0 }, for: 1.2 }] }, async ({ draw, luma }) => { await draw(0.9); return [luma(0.46, 0.72, 0.54, 0.92), luma(0.02, 0.05, 0.12, 0.3)]; });
    // Yanan lamba başın hemen ardında, tepesinde: kamera çekilir; lint ölçüsü de bunu görür
const room = { set: home('restaurant', 'rose'), cast: { a: P('adult', 'ada', [-0.6, 0.2]), b: P('adult', 'omar', [0.6, 0.2]), c: P('adult', 'lily', [2.4, 0.8]) } };
    out.lamp = await run({ ...room, script: [{ shot: 'two:a,b', b: ['look', 'c'], for: 1 }, { shot: 'medium:b', b: ['say', 'That is true.'] }] }, ({ C }) => { const k = 1, s = C.shots[k], cam = C.probe.at(k, s.t + (s.t1 - s.t) * 0.5); cam.updateMatrixWorld(); const q = C.probe.chars.b.root.position.clone(); q.set(0.6, 2.2, 0.2).project(cam); const x = q.x, y = q.y; return +Math.min(...[[-2.7, 2.4, -0.9], [2.7, 2.4, -0.9], [0, 2.4, -1]].map((l) => { q.set(...l).project(cam); return q.z > 1 ? 9 : Math.hypot((q.x - x) * 1.78, q.y - y); })).toFixed(2); });
const { lampOver } = await import('/src/kit/lint.js'), { PerspectiveCamera } = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), eye = new PerspectiveCamera(30, 16 / 9, 0.1, 50); eye.position.set(0, 1.7, 3); eye.updateMatrixWorld();
    out.seen = lampOver ? [[0, 1.75, -1, 0.24, 0.26, 1], [0, 1.75, -1, 0.24, 0.26, 0], [0, 1.72, 1.5, 0.1, 0.2, 0], [0.9, 1.75, -1, 0.24, 0.26, 1]].map((l) => +lampOver(eye, { x0: -0.1, x1: 0.1, y0: -0.2, y1: 0.2, far: 3 }, [l], 16 / 9, 1).toFixed(2)) : []; // ardında yanan, ardında sönük, önünde sönük, yanda
    return out;
  });
  await p.close();
  if (process.env.VITHREE_GAIT) console.log('  ', JSON.stringify(r));
  check(`başlık: yazılı levhanın önünde bant levhayı karartır (başlıksız karenin ${r.band} katı; başlığın ${r.sign} payı levhada)`, [r.band < 0.75, r.sign > 0.1], [true, true]);
  check(`başlık: koyu tasarımda bant gölge olarak kalır, parlamaz (parlaklık ${r.glare})`, r.glare < 20, true);
  check(`ışık: koyu tasarımda neon altında oyuncu duvardan ayrılır (${r.dark[0]}), duvar karanlık kalır (${r.dark[1]})`, [r.dark[0] > 52, r.dark[1] < 20], [true, true]);
  check(`sahneleme: yanan lamba konuşanın başının üstüne binmez (uzaklık ${r.lamp} yarım kadraj); denetim yanan lambayı başın ardında da, sönüğü yalnız önünde sayar (${r.seen})`, [r.lamp > 0.6, r.seen.map((v) => v > 0.12)], [true, [true, false, true, false]]);
});

block('başlık: uzun başlık satırlara bölünür', 1, async () => {
  const got = await page.evaluate(async () => {
    const { film } = await import('/src/kit/index.js');
    const titles = (size, list) => { const c = film({ id: `wrap-${size[0]}`, size, set: 'studio', cast: { mia: { kind: 'critter', at: [0, 0] } }, script: [...list.map((title) => ({ shot: 'wide', title, for: 1 })), { card: { title: 'Meanwhile, somewhere far away from the meadow' }, for: 1 }] }); const C = c.screenplay.scenes[0]; return [...C.titles.map((T) => T.text), C.cards[0].title]; };
    const LIST = ['THE END', 'Hi Maximilian Alexander von Hohenzollern-Sigmaringen the Third!', 'One\ntwo three four five six seven eight nine', 'Supercalifragilisticexpialidocious', 'A very long welcome for everybody here'];
    return { wide: titles([1920, 1080], LIST), reel: titles([1080, 1920], LIST) };
  });
  check('başlık: yatay kadrajda kısa başlık tek satır, uzun başlık dengeli satırlar; elle bölünen ve tek sözcük aynen', got.wide, ['THE END', 'Hi Maximilian Alexander von\nHohenzollern-Sigmaringen\nthe Third!', 'One\ntwo three four five six seven eight nine', 'Supercalifragilisticexpialidocious', 'A very long welcome\nfor everybody here', 'Meanwhile,\nsomewhere far away\nfrom the meadow']);
  check('başlık: dik kadrajda daha erken bölünür; kart da', [got.reel[0], got.reel[4].split('\n').length, got.reel[4].replace(/\n/g, ' '), got.reel[5].split('\n').length > 1], ['THE END', 4, 'A very long welcome for everybody here', true]);
});

// Sınamanın kendi proje klasörü, deponun out/ klasöründe: Windows'ta geçici klasörün yolu kısaltılmış addır (RUNNER~1) ve başka sürücüdedir;
// Vite öyle bir yoldaki film dosyasını sunamaz. out/ git'e girmez.
const scratchProject = (name) => { mkdirSync(resolve(root, 'out'), { recursive: true }); return mkdtempSync(resolve(root, 'out', `test-${name}-`)); };

// Aynı anda başlayan süreçler bağımlılıkları sırayla paketler (cli/deps-lock.js). Burada kilidin kendisi sınanır, tarayıcı açılmaz (sekiz Chrome zayıf bir
// CI makinesinde sayfayı yükleyemiyordu): altı süreç aynı kilidi ister, kilidin içinde geçen aralıklar üst üste binmez; sahibi ölmüş kilit devralınır.
block('bağımlılık kilidi: süreçler sırayla girer', 60, async () => {
  const dir = scratchProject('deps-lock'), key = `test-${process.pid}-${Date.now()}`, lib = JSON.stringify(pathToFileURL(resolve(root, 'cli/deps-lock.js')).href);
  try {
    const code = `import { lockDeps } from ${lib}; import { appendFileSync } from 'node:fs'; const [key, log, i] = process.argv.slice(2); const release = await lockDeps(key); const a = Date.now(); await new Promise((r) => setTimeout(r, 150)); appendFileSync(log, i + ' ' + a + ' ' + Date.now() + '\\n'); release();`;
    writeFileSync(join(dir, 'hold.mjs'), code);
    const one = (i, k = key) => new Promise((done) => { const c = spawn(process.execPath, [join(dir, 'hold.mjs'), k, join(dir, 'log.txt'), String(i)], { stdio: 'inherit' }); c.on('close', done); });
    const codes = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => one(i)));
    const spans = readFileSync(join(dir, 'log.txt'), 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)).sort((p, q) => p[1] - q[1]);
    check('kilit: altı süreç de biter', codes, [0, 0, 0, 0, 0, 0]);
    check('kilit: altısı da kilide girdi', spans.length, 6);
    check('kilit: içerideki aralıklar üst üste binmez', spans.every((sp, i) => !i || sp[1] >= spans[i - 1][2]), true);
    // Sahibi ölmüş kilit: bitmiş bir sürecin pid'iyle elle kurulur, yeni süreç beklemeden devralır.
    const { lockDeps } = await import('../cli/deps-lock.js'), { tmpdir } = await import('node:os');
    const dead = spawnSync(process.execPath, ['-e', '']).pid, k2 = `${key}-dead`, lock = join(tmpdir(), `vithree-deps-${createHash('sha1').update(k2).digest('hex').slice(0, 12)}.lock`);
    mkdirSync(lock); writeFileSync(join(lock, 'pid'), String(dead));
    const t0 = Date.now(), release = await lockDeps(k2, { wait: 20000 }), took = Date.now() - t0, mine = readFileSync(join(lock, 'pid'), 'utf8');
    release();
    check('kilit: ölü sahibin kilidi devralınır', [mine, took < 5000, existsSync(lock)], [String(process.pid), true, false]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Kalıcı bellek: sürüm sunucu kurulurken okunur; çalışma sırasında kaynak değişirse hesaplananlar saklanmaz.
block('kalıcı bellek: kaynak değişince bayat kayıt kalmaz', 5, async () => {
  const dir = scratchProject('cache-version'), pkg = join(dir, 'pkg'), cache = join(dir, 'cache'), was = process.env.VITHREE_CACHE_DIR;
  try {
    mkdirSync(join(pkg, 'src'), { recursive: true }); mkdirSync(join(pkg, 'films', 'assets'), { recursive: true });
    writeFileSync(join(pkg, 'src', 'a.js'), 'export const a = 1;'); writeFileSync(join(pkg, 'package.json'), '{}');
    process.env.VITHREE_CACHE_DIR = cache;
    const plug = () => { let h; buildCachePlugin({ root: pkg, project: pkg }).configureServer({ middlewares: { use: (_, f) => { h = f; } } }); return h; };
    const call = (h, method, body) => new Promise((done) => { const req = new EventEmitter(); req.url = '/?id=film'; req.method = method; const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, end(b) { done({ status: this.statusCode, headers: this.headers, body: b }); } }; h(req, res); if (method === 'POST') { req.emit('data', Buffer.from(body)); req.emit('end'); } });
    const v1 = versionOf(pkg), h1 = plug();
    await call(h1, 'POST', 'one');
    check('bellek sürümü: kaynak değişmeden yazılan saklanır', (await call(h1, 'GET')).body?.toString(), 'one');
    const h2 = plug(); /* ikinci çalışma başladı, sonra kaynak değişti */
    writeFileSync(join(pkg, 'src', 'a.js'), 'export const a = 2;'); const later = new Date(Date.now() + 5000); utimesSync(join(pkg, 'src', 'a.js'), later, later);
    const v2 = versionOf(pkg);
    check('bellek sürümü: kaynak değişince sürüm değişir', v1 !== v2, true);
    const w = await call(h2, 'POST', 'old-code');
    check('bellek sürümü: çalışma sırasında kaynak değiştiyse yazılmaz', [w.headers['x-vithree-cache'], existsSync(join(cache, v2, 'film.bin'))], ['stale', false]);
    { const old = new Date(Date.now() - 60 * 60e3); utimesSync(join(cache, v1), old, old); } // bir saattir kullanılmıyor
    check('bellek sürümü: yeni sürüm eski belleği okumaz, eskiyeni siler', [(await call(plug(), 'GET')).status, readdirSync(cache).join()], [204, v2]);
    writeFileSync(join(pkg, 'films', 'assets', 'p.png'), 'x');
    { // aynı node_modules'ı paylaşan çalışma ağaçları: kullanımdaki komşu sürüm kalır, eskiyen gider
      const base = join(pkg, 'versions'), age = { mine: 0, near: 5, old: 90, b: 6, c: 7, d: 8 }; for (const [n, m] of Object.entries(age)) { const p = join(base, n), at = new Date(Date.now() - m * 60e3); mkdirSync(p, { recursive: true }); utimesSync(p, at, at); }
      pruneVersions(base, 'mine'); check('bellek: yeni kullanılmış komşu sürüm silinmez, eskiyen ve fazlası silinir', readdirSync(base).sort(), ['b', 'c', 'mine', 'near']); rmSync(base, { recursive: true, force: true });
    }
    check('bellek sürümü: değişen resim sürümü değiştirir', versionOf(pkg) !== v2, true);
  } finally { if (was == null) delete process.env.VITHREE_CACHE_DIR; else process.env.VITHREE_CACHE_DIR = was; rmSync(dir, { recursive: true, force: true }); }
});

// Kalıcı kurulum belleği (cli/cache.js, src/core/cache.js): bellek kapalıyken, ilk kez dolarken ve diskten okunurken aynı baytlar çizilmelidir.
// Yürüyen bir insan (kalça eğrisi), bir hayvan, pişirilen oda ışığı, çözülen çekimler ve pozlama: saklanan her tür bu filmde vardır.
block('kalıcı bellek: kapalı, soğuk ve sıcak aynı kare', 250, async () => {
  const dir = scratchProject('cache'), film = { set: { preset: 'home', room: 'living', seed: 'plum', time: 'evening' }, cast: { ada: { kind: 'person', age: 'elder', sex: 'male', hair: { style: 'crop', color: '#dcd8d2' }, at: [-1.5, 0.6] }, rex: { kind: 'dog', at: [1.6, 0.9] } }, script: [{ shot: 'wide', ada: ['walk', { to: [0.4, 0.6] }] }, { shot: { type: 'close', on: 'ada', az: 80 }, ada: ['say', 'Hello there.'] }] }; // kısa saç ve yandan yakın çekim: kulak (işlemcide pozlanan parça) görünür
  try {
    mkdirSync(join(dir, 'films')); writeFileSync(join(dir, 'films', 'cache-check.json'), JSON.stringify(film));
    const shot = (name, env, scale = '0.5') => { const r = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), 'still', 'cache-check', '--frame', '25,70', '--scale', scale, '--debug', '--out', join(dir, `${name}-%d.png`)], { encoding: 'utf8', env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache'), ...env } }); return { text: r.stdout + r.stderr, code: r.status, bytes: [25, 70].map((f) => { try { return createHash('sha1').update(readFileSync(join(dir, `${name}-${f}.png`))).digest('hex'); } catch { return null; } }) }; };
    const off = shot('off', { VITHREE_CACHE: 'off' }), cold = shot('cold', {}), warm = shot('warm', {}), other = shot('other', {}, '0.25');
    if (off.code || cold.code || warm.code) console.log(off.text, cold.text, warm.text);
    check('bellek: üç koşu da kare üretir', [off, cold, warm].map((r) => r.code === 0 && r.bytes.every(Boolean)), [true, true, true]);
    // GPU'da kareler bit bit aynıdır. Yazılım GL (CI) bellek kapalıyken de aynı kareyi koşudan koşuya yan yana birkaç pikselde farklı yuvarlar (sekiz koşunun 28 çiftinden 15-19'u;
    // 7 bileşene kadar, 3/255; bir kez 2 bileşen, 7/255). Ayıran, farkın büyüklüğü değil kaç bileşende olduğudur: bellekten yanlış gelen bir ağ, ışık ya da pozlama binlercesini değiştirir.
    const raw = (name, f) => spawnSync('ffmpeg', ['-v', 'error', '-i', join(dir, `${name}-${f}.png`), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }).stdout;
    const drift = (name, bytes) => [25, 70].map((f, i) => { if (bytes[i] && bytes[i] === off.bytes[i]) return 'aynı'; const p = raw(name, f), q = raw('off', f); if (!p?.length || p.length !== q?.length) return 'boyut farklı'; let n = 0, m = 0; for (let j = 0; j < p.length; j++) { const d = Math.abs(p[j] - q[j]); if (d) { n++; m = Math.max(m, d); } } return process.env.VITHREE_GL === 'software' && n <= 24 && m <= 16 ? 'aynı' : `${n} bileşen, en çok ${m}/255`; });
    check('bellek: soğuk koşu kapalı koşuyla aynı kareyi çizer', drift('cold', cold.bytes), ['aynı', 'aynı']);
    check('bellek: sıcak koşu kapalı koşuyla aynı kareyi çizer', drift('warm', warm.bytes), ['aynı', 'aynı']);
    check('bellek: kapalıyken hiçbir şey saklanmaz, soğukta kurulur, sıcakta okunur', [/build cache/.test(off.text), /meshes 0 read, \d+ built/.test(cold.text) && /shots 0 read, 2 built/.test(cold.text), /meshes \d+ read ·/.test(warm.text) && /shots 2 read/.test(warm.text) && !/built/.test(warm.text.split('build cache')[1] ?? 'built')], [false, true, true]);
    check('bellek: başka boyda çizen komut pozlamayı okumaz, kendi ölçer (yoksa önce lint açılan film başka ışıkla çizilir)', [/exposures 2 read/.test(warm.text), /exposures 0 read, 2 built/.test(other.text), /shots 2 read/.test(other.text)], [true, true, true]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, { heavy: true });

// Yüzü örten var mı? Çekim yerleştirme yalnız evet/hayır sorar (any) ve çok örnekli ağlarda ışının değmediği örneği atlar: yanıt, bütün ağları sırayla sınayanla hep aynıdır.
block('yüzü örten sınaması', 10, async () => {
  const r = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three')), { faceHit } = await import('/src/kit/lint.js'), { mulberry32 } = await import('/src/core/index.js');
    const rnd = mulberry32(7), v = (k) => new THREE.Vector3((rnd() - 0.5) * k, (rnd() - 0.5) * k, (rnd() - 0.5) * k), root = new THREE.Group(), own = new THREE.Group(), mat = new THREE.MeshBasicMaterial(); root.add(own);
    const crowd = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.4, 7), mat, 60), m = new THREE.Matrix4(), scatter = () => { for (let i = 0; i < 60; i++) crowd.setMatrixAt(i, m.compose(v(9), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, 0)), new THREE.Vector3(0.4 + rnd(), 0.4 + rnd(), 0.4 + rnd()))); crowd.instanceMatrix.needsUpdate = true; crowd.computeBoundingSphere(); };
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat), face = new THREE.Mesh(new THREE.SphereGeometry(0.6), mat); scatter(); box.position.set(2, 1, 0); wall.position.set(-2, 0, 1); own.add(face); root.add(wall, box, crowd);
    let wrong = 0, yes = 0;
    for (let i = 0; i < 400; i++) {
      if (i === 150) { crowd.position.set(0.7, 0.2, -0.4); crowd.rotation.y = 1; } if (i === 280) scatter(); // ağ ve örnekler yer değiştirir: saklanan küreler yenilenir
      root.updateMatrixWorld(true); const eye = v(16), to = v(2), back = i % 2 === 0, list = [face, wall, box, crowd], a = !!faceHit(eye, to, list, own, back), b = !!faceHit(eye, to, list, own, back, true); if (a !== b) wrong++; if (a) yes++;
    }
    return [wrong, yes > 40 && yes < 360];
  });
  check('yüzü örten: kısa yol 400 ışında uzun yolla aynı yanıtı verir (ikisi de sık sık evet ve hayır der)', r, [0, true]);
});

// Çöken sekme: render durmaz. Elindeki kareler yeniden çizilir, yerine yeni sekme açılır; video çökmesiz render'la kare kare aynıdır.
// Art arda çöküşte (bellek yetmiyor) açık bir hatayla durur, yarım dosya bırakmaz.
block('render: çöken sekmeden sonra sürer; takılan sekmede durur', 240, async () => {
  const dir = scratchProject('crash');
  try {
    mkdirSync(join(dir, 'films')); writeFileSync(join(dir, 'films', 'walk.json'), JSON.stringify({ set: 'studio', cast: { mia: { kind: 'critter', at: [-3, 0] } }, script: [{ shot: 'wide', mia: ['walk', { to: [3, 0] }] }, { mia: ['say', 'Made it.'] }] }));
    const run = (env, ...args) => { const r = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), 'render', 'walk', '--scale', '0.25', '--concurrency', '1', '--stall', '60', '--debug', '--frames', '0-59' /* yazılım GL'de kare 1 s'den uzun sürer (Windows CI): 60 kare yeter */, ...args], { encoding: 'utf8', env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache'), ...env }, timeout: 240000, killSignal: 'SIGKILL' }); const text = (r.stdout ?? '') + (r.stderr ?? ''); if (r.status === null) console.log(`  (${r.signal ?? r.error?.code})`); if (r.status === null || (r.status !== 0 && !('VITHREE_CRASH_AT' in env && env.VITHREE_CRASH_AT.includes(',')))) console.log(`  (takıldı, 240 s) ${JSON.stringify(env)} ${args.join(' ')}\n${text.slice(-2500)}`); return { code: r.status, text }; };
    const frames = (file) => spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v', '-f', 'framemd5', '-'], { encoding: 'utf8' }).stdout.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').at(-1).trim());
    const clean = run({}, '--out', 'out/clean.mp4'), hit = run({ VITHREE_CRASH_AT: '20' }, '--out', 'out/hit.mp4');
    const a = frames(join(dir, 'out', 'clean.mp4')), b = frames(join(dir, 'out', 'hit.mp4'));
    check('çöküş: render biter ve kareleri yeniden çizdiğini söyler', [clean.code, hit.code, /a browser tab stopped while drawing/.test(hit.text), /stopped while drawing/.test(clean.text)], [0, 0, true, false]);
    check('çöküş: video çökmesiz render ile kare kare aynı', [a.length > 30, a.length === b.length, a.every((h, i) => h === b[i])], [true, true, true]);
    const many = run({ VITHREE_CRASH_AT: '10,20,30,40' }, '--out', 'out/many.mp4');
    if (many.code !== 1 || !/stopped 4 times/.test(many.text)) console.log(many.text.slice(-1500));
    check('çöküş: art arda dört çöküşte açık hata, yarım dosya yok', [many.code, /stopped 4 times while drawing/.test(many.text), /--concurrency 1, or a smaller --scale/.test(many.text), readdirSync(join(dir, 'out')).filter((f) => f.startsWith('many')).length], [1, true, true, 0]);
    // Takılan sekme: çökmez, bağlantısı da kapanmaz. Beklenen kare --stall saniyede gelmezse render o kareyi söyleyip durur.
    mkdirSync(join(dir, 'compositions')); writeFileSync(join(dir, 'compositions', 'stuck.js'), `import * as THREE from 'three';
import { defineComposition } from 'vithree';
export default defineComposition({ id: 'stuck', width: 320, height: 180, fps: 30, durationInFrames: 60,
  setup({ renderer, width, height }) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    return { render({ frame }) { if (frame === 40) for (;;) {} renderer.render(scene, camera); }, dispose() {} };
  } });
`);
    const t0 = Date.now(), r = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), 'render', 'stuck', '--stall', '8'], { encoding: 'utf8', timeout: 120000, env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache') } }), text = r.stdout + r.stderr;
    if (!/no frame arrived/.test(text)) console.log(text.slice(-1500));
    check('takılma: sonsuz döngüye giren kare render\'ı sonsuza kadar bekletmez', [r.status, /no frame arrived in 8 s \(waiting for frame \d+/.test(text), /stopped while drawing/.test(text), Date.now() - t0 < 100000, readdirSync(join(dir, 'out')).filter((f) => f.startsWith('stuck')).length], [1, true, false, true, 0]);
    // Durdurma (Ctrl+C): kodlama sürerken gelen SIGINT'te süreç ne olduğunu söyler, yarım dosya ve kodlayıcı kalmaz. Takılan kare beklenirken
    // gönderilir (zamanlamaya bağlı değil). Windows'ta alt sürece SIGINT gönderilemez (kill süreci doğrudan sonlandırır): orada atlanır.
    if (process.platform !== 'win32') {
      const halt = await new Promise((done) => {
        const child = spawn(process.execPath, [resolve(root, 'cli/vithree.js'), 'render', 'stuck', '--stall', '90'], { env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache') } });
        let text = '', sent = false; child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { text += d; });
        const poll = setInterval(() => { if (!sent && existsSync(join(dir, 'out', 'stuck.rendering.mp4'))) { sent = true; setTimeout(() => child.kill('SIGINT'), 1500); } }, 200), cap = setTimeout(() => child.kill('SIGKILL'), 80000);
        child.on('close', (code) => { clearInterval(poll); clearTimeout(cap); done({ code, text, sent }); });
      });
      if (halt.code !== 130) console.log(halt.text.slice(-1500));
      check('durdurma: SIGINT ne olduğunu söyler, yarım dosya bırakmaz', [halt.sent, halt.code, /■ stopped: the film was not finished, no file was written/.test(halt.text), /ffmpeg|Error/.test(halt.text), readdirSync(join(dir, 'out')).filter((f) => f.startsWith('stuck.'))], [true, 130, true, false, []]);
    }
    const st = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), 'still', 'stuck', '--frame', '10,40', '--stall', '8'], { encoding: 'utf8', timeout: 120000, env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache') } });
    check('takılma: still de takılan karede durur, öncekini yazmış olur', [st.status, /frame 40 did not come back in 8 s/.test(st.stdout + st.stderr), readdirSync(join(dir, 'out')).includes('stuck-10.png')], [1, true, true]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, { heavy: true });

// Saflık denetimi, uçtan uca: kareler arasında değer tutan bir kod kompozisyonunu `lint` yakalar; saf olanda bulgu yoktur.
block('lint: saf olmayan kompozisyon yakalanır', 3, async () => {
  const dir = scratchProject('pure');
  const body = (step) => `import * as THREE from 'three';
import { defineComposition } from 'vithree';
export default defineComposition({ id: 'ID', width: 320, height: 180, fps: 30, durationInFrames: 60,
  setup({ renderer, width, height }) {
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#203040');
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100); camera.position.set(0, 0, 6);
    const cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ color: '#ffd060' })); scene.add(cube);
    return { render({ frame }) { ${step} renderer.render(scene, camera); }, dispose() {} };
  } });
`;
  try {
    mkdirSync(join(dir, 'compositions'));
    writeFileSync(join(dir, 'compositions', 'kept.js'), body('cube.rotation.y += 0.3; /* kareler arasında tutulan değer */').replace('ID', 'kept'));
    writeFileSync(join(dir, 'compositions', 'clean.js'), body('cube.rotation.y = frame * 0.3;').replace('ID', 'clean'));
    const run = (...args) => { const r = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), ...args], { encoding: 'utf8', env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache') } }); return { code: r.status, text: r.stdout + r.stderr }; };
    const kept = run('lint', 'kept'), clean = run('lint', 'clean');
    check('lint: kareler arasında değer tutan kompozisyon [impure] hatası verir', [kept.code, /\[impure\]/.test(kept.text), /pure function of ctx\.frame/.test(kept.text)], [1, true, true]);
    check('lint: saf kompozisyonda [impure] yok', /\[impure\]/.test(clean.text), false);
    check('lint: saflık bulgusu tek satırdır (öteki kareler "also")', (kept.text.match(/\[impure\]/g) ?? []).length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, { heavy: true });

// Veriyle sürülen film, uçtan uca: komut satırındaki değerler sayfaya ulaşır, filmi değiştirir; satır başına bir video çıkar.
block('değişkenler: --set ve --data filmi değiştirir', 700, async () => {
  const dir = scratchProject('vars');
  const film = { vars: { name: 'friend', hold: 0.5 }, set: 'studio', cast: { mia: { kind: 'critter', at: [0, 0] } }, script: [{ shot: 'wide', title: 'Hi {{name}}!', for: '{{hold}}' }] };
  const promo = { template: 'product-launch', vars: { product: 'Thing' }, brand: { name: '{{product}} Co' }, headline: 'Meet {{product}}', product: { kind: 'phone' } };
  try {
    mkdirSync(join(dir, 'films')); writeFileSync(join(dir, 'films', 'hello.json'), JSON.stringify(film)); writeFileSync(join(dir, 'films', 'ad.json'), JSON.stringify(promo));
    writeFileSync(join(dir, 'people.csv'), 'name,hold,note\nAda,1,x\n"Bo, Jr",,y\n');
    const run = (...args) => { const r = spawnSync(process.execPath, [resolve(root, 'cli/vithree.js'), ...args], { encoding: 'utf8', env: { ...process.env, VITHREE_PROJECT: dir, VITHREE_CACHE_DIR: join(dir, 'cache') } }); return { code: r.status, text: r.stdout + r.stderr }; };
    const info = (...args) => { const r = run('info', 'hello', '--json', ...args); try { const j = JSON.parse(r.text); return [j.frames, j.steps[0].label]; } catch { return r.text.trim().split('\n').at(-1); } };
    const plain = info(), ada = info('--set', 'name=Ada', '--set', 'hold=2');
    check('değişkenler: varsayılanlarla derlenir', [plain[1].includes('Hi friend!'), plain[0] > 0], [true, true]);
    check('değişkenler: --set yazıyı ve süreyi değiştirir', [ada[1].includes('Hi Ada!'), ada[0] - plain[0]], [true, 45]);
    check('değişkenler: yeri olmayan ad açık hata', /no \{\{nmae\}\} \(did you mean name\?\)/.test(String(info('--set', 'nmae=Ada'))), true);
    check('değişkenler: info filmin aldığı değerleri söyler', (() => { try { return JSON.parse(run('info', 'hello', '--json', '--set', 'name=Ada').text).vars; } catch (e) { return String(e); } })(), { defaults: { name: 'friend', hold: 0.5 }, values: { name: 'Ada', hold: 0.5 } });
    const ad = run('info', 'ad', '--set', 'product=Kettle');
    check('değişkenler: reklamda da geçerli', [ad.code, /Meet Kettle/.test(ad.text)], [0, true]);
    const many = run('render', 'hello', '--data', 'people.csv', '--scale', '0.2', '--loudness', 'off', '--jobs', '2');
    if (many.code) console.log(many.text);
    check('değişkenler: --data satır başına bir video yazar', [many.code, readdirSync(join(dir, 'out')).filter((f) => !f.startsWith('.')).sort(), /2 of 2 videos rendered/.test(many.text)], [0, ['hello-ada.mp4', 'hello-bo-jr.mp4'], true]);
    // --resume: girdisi aynı kalan ve dosyası duran video atlanır (tarayıcı hiç açılmaz). Eksik olanın yapılması ayrı bir render ister (CI'da 2 dakika): kaydın kendisi birim sınamasındadır (tests/options.test.js).
    const again = run('render', 'hello', '--data', 'people.csv', '--scale', '0.2', '--loudness', 'off', '--jobs', '2', '--resume');
    check('değişkenler: --resume yapılmış videoları atlar', [again.code, /2 of 2 videos are already made/.test(again.text), /all 2 videos are up to date/.test(again.text)], [0, true, true]);
    // --changed, uçtan uca: ilk koşu filmi ve parmak izini yazar, film değişince ikinci koşu yalnız değişen kareleri çizip dosyaya ekler.
    // (Aralıkları kendi bulur; bir ara `--frames` bekleyip "✖ --frames undefined" ile duruyordu ve hiçbir sınama görmüyordu.)
    const ch = () => run('render', 'hello', '--scale', '0.2', '--loudness', 'off', '--changed', '--out', 'out/ch.mp4');
    const first = ch(); writeFileSync(join(dir, 'films', 'hello.json'), JSON.stringify({ ...film, script: [{ ...film.script[0], title: 'Hey {{name}}!' }] }));
    const second = ch(); writeFileSync(join(dir, 'films', 'hello.json'), JSON.stringify(film));
    if (first.code || second.code) console.log(first.text, second.text);
    check('render --changed: değişen kareleri bulur ve dosyaya ekler', [first.code, second.code, /\d+ of \d+ frames changed/.test(second.text), /✖/.test(second.text)], [0, 0, true, false]);
    const api = await import('../cli/api.js'); let ticks = 0;
    const made = await api.render('hello', { project: dir, vars: { name: 'Zed' }, scale: 0.2, loudness: 'off', out: 'out/api.mp4', env: { VITHREE_CACHE_DIR: join(dir, 'cache') }, onProgress: (p) => { ticks += p.frames > 0 && p.frame <= p.frames ? 1 : 0; } }).catch((e) => ({ file: String(e.message) }));
    check('Node API: render dosyayı yazar, ilerlemeyi bildirir, geçici dosya bırakmaz', [made.file?.replace(/\\/g, '/').endsWith('/out/api.mp4'), ticks > 0, readdirSync(join(dir, 'out')).filter((f) => f.includes('.rendering.'))], [true, true, []]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, { heavy: true });

// ───────────────────────── Tarayıcı istemeyen dosyalar ─────────────────────────
const files = readdirSync(resolve(root, 'tests')).filter((f) => f.endsWith('.test.js')), nodeFiles = files.filter((f) => /from 'node:test'/.test(readFileSync(resolve(root, 'tests', f), 'utf8')));
for (const f of nodeFiles) block(`node: ${f}`, 1, () => {
  const r = spawnSync(process.execPath, ['--test', resolve(root, 'tests', f)], { encoding: 'utf8' });
  if (r.status) console.log(r.stdout, r.stderr);
  check(`tests/${f}`, r.status, 0);
}, { node: true });
block('node: bütün sınama dosyaları çağrılıyor', 0, () => {
  const text = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  check('tests/*.test.js: node:test kullanmayan her dosya burada bir bölümden çağrılır', files.filter((f) => !nodeFiles.includes(f) && !text.includes(`import('/tests/${f}')`)), []);
}, { node: true });

// ───────────────────────── Çalıştırma ─────────────────────────
// Parçalar: en pahalı bölüm, o ana kadar en boş parçaya. Bölüm listesi aynı oldukça dağılım da aynıdır.
const [part, parts] = (opt.shard ?? '1/1').split('/').map(Number);
if (!(part >= 1 && part <= parts)) throw new Error('--shard must be like 1/3');
const load = Array(parts).fill(0);
for (const b of [...blocks].sort((x, y) => y.cost - x.cost)) { const i = load.indexOf(Math.min(...load)); load[i] += b.cost; b.shard = i + 1; }
const words = opt.only?.toLocaleLowerCase('tr').split(',').map((w) => w.trim());
const todo = blocks.filter((b) => b.shard === part && !(opt.fast && b.heavy) && (!opt.node || b.node) && (!words || words.some((w) => b.name.toLocaleLowerCase('tr').includes(w))));
if (opt.list) { for (const b of blocks) console.log(`${todo.includes(b) ? '•' : ' '} ${String(b.cost).padStart(3)} s  ${b.shard}/${parts}  ${b.name}${b.heavy ? '  (heavy)' : ''}${b.node ? '  (node)' : ''}`); process.exit(0); }
if (!todo.length) { console.error('No test block matches (see: npm test -- --list)'); process.exit(1); }

if (todo.some((b) => !b.node)) {
  server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
  await server.listen(); port = server.httpServer.address().port;
  // GPU'suz makinelerde (CI) yazılımsal GL. protocolTimeout 0: puppeteer'ın 3 dakikalık sınırı yavaş makinede uzun süren tek bir evaluate'i
  // hata sayıyordu; takılan işi CI'nin kendi süre sınırı keser.
  browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 0, args: soft ? [...SOFTWARE_GL_ARGS, '--ignore-gpu-blocklist'] : [] });
  // Kartın reddettiği çizim (GL_INVALID_…) karede eksik parça demektir ve hiçbir ölçü bunu söylemez: her sayfada dinlenir, bölümü düşürür.
  const fresh = browser.newPage.bind(browser); browser.newPage = async (...a) => { const p = await fresh(...a); p.on('console', (m) => GL_REFUSED.test(m.text()) && glBad.push(m.text())); return p; };
  page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/render.html?comp=hello&scale=0.25`);
}
const times = [], began = Date.now();
for (const b of todo) {
  const t = Date.now(), f = failed;
  console.log(`\n▸ ${b.name}`);
  // Takılan bölüm: 5 dakikada bitmediyse sayfanın nerede beklediği yazılır (yanıt vermiyorsa o da); CI'de iptal edilen işin günlüğünde başka iz kalmıyor.
  const slowAt = b.node ? null : setTimeout(async () => { const at = page ? await Promise.race([page.evaluate(() => JSON.stringify(globalThis.__vithreeAudio ?? null)).catch((e) => `hata: ${e.message}`), new Promise((r) => setTimeout(r, 8000, 'sayfa yanıt vermiyor'))]) : '-'; console.log(`  (5 dakikadır sürüyor) ses: ${at}`); }, 300000);
  slowAt?.unref?.();
  try { await b.run(); } catch (e) { failed++; console.log(`✖ ${b.name}: ${e.stack ?? e}`); } // bir bölümün çökmesi ötekileri durdurmaz
  clearTimeout(slowAt);
  if (glBad.length) { failed++; console.log(`✖ ${b.name}: ekran kartı ${glBad.length} çizimi reddetti: ${glBad[0].slice(0, 200)}`); glBad.length = 0; }
  times.push([(Date.now() - t) / 1000, b, failed > f]);
  console.log(`  ${times.at(-1)[0].toFixed(1)} s`);
}
await browser?.close();
await server?.close();

const slow = [...times].sort((a, b) => b[0] - a[0]).slice(0, 10), bad = times.filter((t) => t[2]).map(([, b]) => b.name);
console.log(`\n${checks} checks in ${todo.length} of ${blocks.length} blocks, ${((Date.now() - began) / 1000).toFixed(0)} s · ${failed ? `${failed} failed: ${bad.join(' · ')}` : 'all passed'}\nSlowest:`);
for (const [s, b] of slow) console.log(`  ${s.toFixed(1).padStart(6)} s  ${b.name}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${process.platform}${opt.shard ? `, part ${opt.shard}` : ''}: ${checks} checks, ${failed} failed\n\n| s | block |\n| ---: | --- |\n${slow.map(([s, b, x]) => `| ${s.toFixed(1)} | ${b.name}${x ? ' ✖' : ''} |`).join('\n')}\n`);
process.exit(failed ? 1 : 0);
