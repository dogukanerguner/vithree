// Senaryo derleyicisi sınaması (tarayıcıda çalışır).
import { compileScript, film, splitGaze, pickAddressee, poseOf, GAZE } from 'vithree/kit';

export function run() {
  const C = compileScript({
    lead: 0, tail: 1,
    cast: { a: { kind: 'critter', at: [0, 0] }, b: { kind: 'robot', at: [3, 0] } },
    script: [
      { shot: 'wide', for: 2 },
      { a: ['walk', { to: [1.7, 0], for: 1 }] },
      { shot: 'close:b', b: ['say', 'Hi!'], a: ['look', 'b'] },
      { a: 'jump', b: 'wave' },
    ],
  });
  const two = film({
    id: 't', music: false, lead: 0,
    cast: { a: { kind: 'critter' }, g: { kind: 'gift' } },
    scenes: [
      { set: 'studio', script: [{ a: ['hold', 'g'], for: 1 }] },
      { set: 'night', cast: { g: { heldBy: 'a' } }, script: [{ a: ['say', 'Hi'] }, { a: ['drop', 'g'] }] },
    ],
  }).screenplay;
  const s2 = two.scenes[1];
  const err = (script) => { try { compileScript({ cast: { a: { kind: 'critter' } }, script }); return null; } catch (e) { return e.message; } };
  const errors = [err([{ a: 'wave' }, { a: 'fly' }]), err([{ bob: 'wave' }]), err([{ shot: 'drone' }]), err([{ a: ['hold', 'hat'] }])].map((m) => m?.slice(0, 38));
  const thrown = compileScript({ lead: 0, cast: { a: { kind: 'critter' }, b: { kind: 'blob' }, ball: { kind: 'ball', heldBy: 'a' } }, script: [{ a: ['throw', { prop: 'ball', to: 'b' }] }, { b: 'sit' }] });
  const say = C.actors.b.lines[0];
  return {
    shots: C.shots.map((s) => [s.spec, +s.t.toFixed(3), +s.t1.toFixed(3)]),
    move: C.actors.a.moves.map((m) => [m.t0, m.t1, m.to]),
    lineStartsAfterWalk: say.start >= 3 && say.start < 3.2,
    subtitle: [C.subtitles[0].speaker, C.subtitles[0].text],
    lastStep: +(C.actors.a.acts[0].t1 - C.actors.a.acts[0].t0).toFixed(2),
    waveLongerThanJump: C.actors.b.acts[0].t1 > C.actors.a.acts[0].t1,
    durationMatches: Math.abs(C.duration - (C.actors.b.acts[0].t1 + 1)) < 1e-9,
    scenes: [two.scenes.length, two.scenes[0].start, +two.scenes[0].end.toFixed(2), s2.start === two.scenes[0].end, s2.via],
    lineInSecondScene: s2.actors.a.lines[0].start > s2.start,
    props: [s2.actors.g.isProp, s2.actors.g.attach.map((e) => e.to)],
    errors,
    throwPath: thrown.actors.ball.attach.map((e) => [e.to, e.flight ?? 0]),
    catcherHolds: thrown.actors.b.holds.map((h) => h[1]),
    sits: thrown.actors.b.sits.map((x) => x[1]),
    steps: C.sfx.filter((s) => s.type === 'step').length,
    gaze: gaze(),
  };
}

// Otomatik bakış: kim kime bakar, baş/gövde payı, yumuşaklık ve kamera takibi.
function gaze() {
  const r = (x) => +x.toFixed(3);
  const split = [splitGaze(0.3, 0), splitGaze(1.5, 0), splitGaze(-1.5, 0.2), splitGaze(1.5, 0, { body: 0 }), splitGaze(Math.PI - 0.1, -Math.PI + 0.1)].map((s) => [r(s.yaw), r(s.head)]);
  const cast = { a: { kind: 'critter', at: [-1.5, 0] }, b: { kind: 'robot', at: [1.5, 0] }, c: { kind: 'kid', at: [0, 0], hidden: true }, ball: { kind: 'ball', at: [0, 1] } };
  const C = compileScript({ lead: 0, cast, script: [
    { a: ['say', 'Hello there, friend.'] },
    { b: ['say', 'Hello to you too.'] },
    { a: 'wave', for: 0.6 },
    { a: ['say', { text: 'And hello, everyone.', to: 'camera' }] },
    { b: ['say', 'Look at that!'], a: ['look', [0, 3]] },
    { c: 'show', for: 0.2 },
    { c: ['say', { text: 'Me?', to: 'a' }] },
  ] });
  const T = C.steps.map((s) => (s.t + s.t1) / 2); // her adımın ortası
  const talks = [{ who: 'a', t0: 0, t1: 1 }, { who: 'b', t0: 1.2, t1: 2 }, { who: 'b', t0: 30, t1: 31 }, { who: 'a', t0: 40, t1: 41, to: 'camera' }];
  const solo = compileScript({ lead: 0, cast: { m: { kind: 'kid' }, n: { kind: 'bird', at: [20, 0] } }, script: [{ m: ['say', 'Just me.'] }] });
  const facing = (n, t, cam) => { const p = poseOf(C, n, t, 112, cam); return p.rotY + p.headYaw; };
  const toward = (n, m, t) => { const p = poseOf(C, n, t), q = poseOf(C, m, t); return Math.sign(Math.atan2(q.x - p.x, q.z - p.z)) === Math.sign(facing(n, t)) && Math.abs(facing(n, t)) > 0.8; };
  // Yumuşaklık: 60 kare/sn'de bir kareden ötekine baş+gövde açısı sıçramaz; baş hiç sınırı aşmaz.
  let jump = 0, headMax = 0, at = 0;
  for (let f = 1; f < C.end * 60; f++) {
    const t = f / 60;
    for (const n of ['a', 'b']) { const d = Math.abs(facing(n, t) - facing(n, t - 1 / 60)); if (d > jump) { jump = d; at = t; } headMax = Math.max(headMax, Math.abs(poseOf(C, n, t).headYaw)); }
  }
  // Kameraya konuşan, kamera kayarken onu izler.
  const camErr = [-3, 0, 4].map((x) => { const cam = { x, y: 1.5, z: 6 }, p = poseOf(C, 'a', T[3], 112, cam); return r(Math.abs(p.rotY + p.headYaw - Math.atan2(cam.x - p.x, cam.z - p.z))); });
  const off = compileScript({ lead: 0, gaze: false, cast, script: [{ a: ['say', 'Hello there, friend.'] }] });
  return {
    split,
    pick: talks.map((_, i) => pickAddressee(talks, i, C.actors)),
    soloToCamera: pickAddressee([{ who: 'm', t0: 0, t1: 1 }], 0, solo.actors),
    addressees: [toward('a', 'b', T[0]), toward('b', 'a', T[1]), toward('a', 'b', T[1]), toward('b', 'a', T[3])],
    explicitWins: r(poseOf(C, 'a', T[4]).rotY + poseOf(C, 'a', T[4]).headYaw) === r(Math.atan2(1.5, 3) * 0.32 + Math.max(-0.45, Math.min(0.45, Math.atan2(1.5, 3) * 0.68))),
    hiddenNotListening: !C.actors.c.gaze || C.actors.c.gaze[0].t >= C.steps[5].t,
    lateArrival: toward('c', 'a', T[6]),
    smooth: [jump < 0.07, headMax <= GAZE.head + 1e-9], jump: [jump, at],
    camErr,
    off: off.actors.a.gaze === undefined && poseOf(off, 'a', 0.5).rotY === 0,
    pure: JSON.stringify(poseOf(C, 'b', T[1])) === JSON.stringify(poseOf(C, 'b', T[1])),
  };
}
