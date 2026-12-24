// Stüdyonun doğrudan düzenleme mantığı (tarayıcıda çalışır ama DOM'a dokunmaz): metni koruyan dönüşümler,
// adım süresinin kareye oturması (gerçek derleyiciyle), sıra değiştirme, oyuncunun yerini hangi alanın belirlediği, geri alma yığını.
import { compileScript } from 'vithree/kit';
import { parse, nodeAt, setProp, moveItemTo } from '../src/studio/json-tools.js';
import { secs, coord, stepTiming, retimeValue, retimeStep, reorderStep, dropIndex, stageTarget, restage, createHistory } from '../src/studio/edits.js';

const TEXT = `{
  "cast": {
    "a": { "kind": "critter", "at": [-2, 0] },
    "b": { "kind": "robot" },
    "c": {
      "kind": "kid"
    },
    "g": { "kind": "gift" }
  },
  "script": [
    { "shot": "wide", "title": "HI", "for": 2 },
    { "a": ["say", "Hello there!"] },
    { "a":  ["walk", { "to": [1, 0], "then": "b" }], "gap": 0.5 },
    { "b": "wave" },
    {   "b": ["say", "Bye."]   }
  ]
}
`;
const changed = (a, b) => { const A = a.split('\n'), B = b.split('\n'), out = []; for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) out.push(i + 1); return out; };
const frameAt = (t, fps) => Math.ceil(t * fps - 1e-6);

export function run() {
  const out = {};
  const doc = parse(TEXT), V = doc.value;

  // ── setProp: var olan değer yerinde değişir; yoksa nesnenin kendi yazımıyla eklenir ──
  const sp = (path, key, val) => setProp(TEXT, nodeAt(doc.root, path), key, val).text;
  out.setProp = [
    changed(TEXT, sp(['script', 0], 'for', '3.5')), sp(['script', 0], 'for', '3.5').split('\n')[10],
    sp(['script', 3], 'for', '1.2').split('\n')[13],
    sp(['cast', 'c'], 'at', '[1, 2]').split('\n').slice(4, 8).join('|'),
    setProp('{ "x": {} }', nodeAt(parse('{ "x": {} }').root, ['x']), 'at', '[0, 0]').text,
    sp(['script', 4], 'gap', '0.25').split('\n')[14],
  ];

  // ── moveItemTo: öğeler yer değiştirir, ayraçlar ve geri kalan metin aynen kalır ──
  const arr = nodeAt(doc.root, ['script']);
  const order = (text) => JSON.parse(text).script.map((s) => Object.keys(s)[0] + (s.title ?? s.gap ?? (Array.isArray(Object.values(s)[0]) ? Object.values(s)[0][1]?.[0] ?? '' : '')));
  const fwd = moveItemTo(TEXT, arr, 1, 4), back = moveItemTo(TEXT, arr, 4, 0);
  out.move = [
    JSON.parse(fwd.text).script.map((s) => V.script.indexOf(V.script.find((o) => JSON.stringify(o) === JSON.stringify(s)))),
    JSON.parse(back.text).script.map((s) => V.script.indexOf(V.script.find((o) => JSON.stringify(o) === JSON.stringify(s)))),
    changed(TEXT, fwd.text), fwd.text.slice(fwd.focus, fwd.focus + 14), back.text.slice(back.focus, back.focus + 10),
    fwd.text.split('\n')[14], // sona gelen öğe virgülsüz; özgün iç boşlukları korunur
    moveItemTo(TEXT, arr, 2, 2), moveItemTo(TEXT, arr, 2, 9),
    moveItemTo(moveItemTo(TEXT, arr, 1, 4).text, nodeAt(parse(fwd.text).root, ['script']), 4, 1).text === TEXT,
  ];
  void order;

  // ── Süre: bloğun sonu seçilen kareye oturur (gerçek derleyiciyle doğrulanır) ──
  const fps = 30, compile = (text) => compileScript({ ...JSON.parse(text), lead: 0.3, tail: 1.2 });
  const C = compile(TEXT), seg = (k) => ({ scene: 0, index: k, t0: C.steps[k].t, t1: C.steps[k].t1 });
  const landed = [];
  for (const [k, key, d] of [[1, 'for', 9], [1, 'for', -11], [2, 'for', 7], [2, 'gap', 13], [2, 'gap', -4], [3, 'gap', 5], [0, 'for', -20], [4, 'for', 10], [4, 'gap', 6]]) {
    const s = seg(k), T = stepTiming(V, s, fps), F = frameAt(s.t1, fps) + d, val = retimeValue(T, key, F, fps, s.t1);
    const r = retimeStep(TEXT, ['script', k], key, val), C2 = compile(r.text);
    // Sonraki adım (son adımda filmin sonu) tam F karesinde; bu adımın başı ve öncekiler yerinde; yalnızca o satır değişti.
    landed.push(frameAt(C2.steps[k].t1, fps) === F && C2.steps[k].t === s.t0 && changed(TEXT, r.text).length === 1 && changed(TEXT, r.text)[0] === 11 + k);
  }
  out.landed = landed;
  const T2 = stepTiming(V, seg(2), fps), T4 = stepTiming(V, seg(4), fps);
  out.timing = [T2.gap, T2.tail, T2.hasFor, +T2.own.toFixed(3) === +(C.steps[2].t1 - C.steps[2].t - 0.5).toFixed(3), T4.tail, stepTiming(V, seg(0), fps).hasFor, stepTiming(V, { scene: 0, index: 9, t0: 0, t1: 1 }, fps)];
  // En kısa: `for` yarım kareden kısa olamaz, `gap` sıfırın altına inemez.
  out.mins = [retimeValue(T2, 'gap', T2.minGap, fps, C.steps[2].t1) >= 0, retimeValue(T2, 'gap', T2.minGap - 1, fps, C.steps[2].t1) === 0, retimeValue(T2, 'for', T2.minFor, fps, C.steps[2].t1) > 0, retimeValue(T2, 'for', T2.minFor, fps, C.steps[2].t1) <= 1.5 / fps + 0.001];
  // Çok sahneli film: ara sahnenin son adımı sahne sonu payını (0,3) taşır.
  const multi = { cast: { a: {} }, scenes: [{ script: [{ a: 'wave' }, { a: 'nod' }] }, { tail: 0.7, script: [{ a: 'jump' }] }, { script: [{ a: 'bow' }] }], tail: 2 };
  out.tails = [stepTiming(multi, { scene: 0, index: 0, t0: 0, t1: 1 }, fps).tail, stepTiming(multi, { scene: 0, index: 1, t0: 0, t1: 1 }, fps).tail, stepTiming(multi, { scene: 1, index: 0, t0: 0, t1: 1 }, fps).tail, stepTiming(multi, { scene: 2, index: 0, t0: 0, t1: 3 }, fps).tail];
  out.secs = [secs(1.2), secs(1.23456), secs(1.9999), secs(0.1 + 0.2), secs(-1), secs(2), coord(-0.04), coord(1.26), coord(1.26, 0.5), coord(-1.949999)];
  out.retimeBad = [retimeStep(TEXT, ['script', 9], 'for', 1), retimeStep(TEXT, ['script', 1], 'shot', 1), retimeStep('{ nope', ['script', 1], 'for', 1)];

  // ── Sıra ──
  const ro = reorderStep(TEXT, ['script'], 3, 1);
  out.reorder = [JSON.parse(ro.text).script.map((s) => Object.keys(s)[0]).join(), ro.label, changed(TEXT, ro.text), reorderStep(TEXT, ['cast'], 0, 1), dropIndex([1, 3, 5], 0.5), dropIndex([1, 3, 5], 3.1), dropIndex([1, 3, 5], 99)];

  // ── Sahne: oyuncunun o adımdaki yerini hangi alan belirliyor ──
  const tg = (v, s, k, n) => { const t = stageTarget(v, s, k, n); return t && `${t.kind}:${t.obj.join('.')}.${t.key}${t.step != null ? `@${t.step}` : ''}${t.shared ? ':shared' : ''}`; };
  const M = { cast: { a: { at: [0, 0] }, b: {} }, scenes: [{ script: [{ a: ['run', { to: [2, 0] }] }] }, { cast: { a: { at: [1, 1] }, b: false }, script: [{ a: 'wave' }] }, { cast: { a: { hidden: true } }, script: [{ a: 'wave' }] }] };
  out.targets = [tg(V, 0, 0, 'a'), tg(V, 0, 1, 'a'), tg(V, 0, 2, 'a'), tg(V, 0, 4, 'a'), tg(V, 0, 4, 'b'), tg(V, 0, 0, 'zed'),
    tg(M, 0, 0, 'a'), tg(M, 1, 0, 'a'), tg(M, 1, 0, 'b'), tg(M, 2, 0, 'a'), tg(M, 0, 0, 'b')];
  const r1 = restage(TEXT, 0, 0, 'a', [-1.25, 0.5]), r2 = restage(TEXT, 0, 3, 'a', [2.4, -0.3]), r3 = restage(TEXT, 0, 0, 'b', [3, 0]), r4 = restage(TEXT, 0, 0, 'c', [-0, 1.1]);
  out.restage = [
    changed(TEXT, r1.text), r1.text.split('\n')[2], r1.label,
    changed(TEXT, r2.text), r2.text.split('\n')[12],
    r3.text.split('\n')[3],
    r4.text.split('\n').slice(4, 8).join('|'),
    [r1, r2, r3, r4].every((r) => parse(r.text).ok), restage(TEXT, 0, 0, 'zed', [0, 0]),
  ];

  // ── Geri alma yığını ──
  const H = createHistory({ window: 800 });
  H.reset('a');
  H.record('ab', { merge: true, now: 100 }); H.record('abc', { merge: true, now: 300 }); // tek girdi: art arda yazı
  H.record('abc!', { merge: true, now: 2000 }); // aradan zaman geçti: yeni girdi
  H.record('X', { label: 'drag' }); // hareket: ayrı girdi
  H.record('Xy', { merge: true, now: 2100 }); // hareketten sonra yazı: hareketle birleşmez
  const walk = [];
  walk.push(H.size, H.canUndo, H.canRedo);
  let u = H.undo(); walk.push(u.text, u.label);
  u = H.undo(); walk.push(u.text, u.label);
  u = H.undo(); walk.push(u.text);
  u = H.undo(); walk.push(u.text, H.undo(), H.canUndo);
  u = H.redo(); walk.push(u.text); u = H.redo(); u = H.redo(); walk.push(u.text, u.label, H.canRedo);
  H.undo(); H.undo();
  H.record('abcZ', { merge: true, now: 2150 }); // geri aldıktan sonra yazı: ileri dal silinir, üstüne birleşmez
  walk.push(H.canRedo, H.undo().text, H.record('abc'), H.size);
  out.history = walk;
  return out;
}
