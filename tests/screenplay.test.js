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
    fridge: (() => { // buzdolabı: yanına gidilir, kanat dönerken el kulptadır; içindeki eşya kapak açıkken alınır; dolapsız yerde açık hata
      const set = { preset: 'home', room: 'kitchen', seed: 'plum' }, cast = { a: { kind: 'person', at: [0, 1] }, rex: { kind: 'dog', at: [2, 1] }, cake: { kind: 'cake', at: 'fridge' } }, base = { lead: 0, tail: 0, voices: false, music: false, set, cast };
      const F = compileScript({ ...base, script: [{ a: ['open', 'fridge'] }, { a: ['pick', 'cake'] }, { a: ['close', 'fridge'] }] }), bad = (script, over) => { try { compileScript({ ...base, script, ...over }); return null; } catch (e) { return e.message; } };
      const [m0, m1] = F.doorMoves, H = [0.02, 0.3, 0.6, 0.88].map((d) => poseOf(F, 'a', m0.t0 + d)), d = F.doors[m0.door], w = H.map((p) => { const [x, , z] = p.act.door.p, c = Math.cos(p.rotY), q = Math.sin(p.rotY); return [p.x + x * c + z * q, p.z - x * q + z * c]; }), path = w.map((v) => Math.hypot(v[0] - w[0][0], v[1] - w[0][1]));
      return {
        moves: F.doorMoves.map((m) => m.to), kind: d.kind, sfx: F.sfx.filter((e) => ['fridge', 'shut'].includes(e.type)).map((e) => e.type), order: m1.t0 > m0.t1,
        grip: H.every((p) => p.act.door.k > 0.99 && p.act.door.bar && Math.hypot(p.act.door.p[0], p.act.door.p[2]) < 0.8), swings: path[1] < path[2] && path[2] < path[3] && path[3] > 0.7,
        pure: JSON.stringify(poseOf(F, 'a', m0.t0 + 0.3)) === JSON.stringify(H[1]), mirror: [0, 1, 2].map((k) => compileScript({ ...base, set: { ...set, seed: [1, 2, 10][k] }, script: [{ a: ['open', 'fridge'] }] }).doors.at(-1).x > 0),
        errors: [bad([{ a: ['open', 'frige'] }]), bad([{ a: 'open' }]), bad([{ a: ['open', 'door'] }]), bad([{ a: ['open', 'fridge'] }], { set: { preset: 'home', room: 'living' }, cast: { a: cast.a } }), bad([{ a: ['open', 'fridge'] }], { set: 'meadow', cast: { a: cast.a } }), bad([{ rex: ['open', 'fridge'] }]), bad([{ a: ['pick', 'cake'] }]), bad([{ a: 'wave' }], { set: 'meadow' })],
      };
    })(),
    camera: (() => { // izleme, savurma, netlik kaydırma: derleme kuralları
      const cast = { a: { kind: 'kid', at: [-3, 0] }, b: { kind: 'kid', at: [2, -2] } }, make = (script) => compileScript({ lead: 0, tail: 0, cast, script }), bad = (shot) => { try { make([{ shot, for: 1 }]); return null; } catch (e) { return e.message; } };
      const W = make([{ shot: 'track:a', a: ['walk', { to: [1, 0], for: 2 }] }, { shot: 'close:b', via: 'whip', for: 1 }]), idle = make([{ shot: 'track:a', for: 1 }, { shot: 'track', b: ['walk', { to: [1, 0] }] }]);
      return { whoosh: W.sfx.filter((s) => s.type === 'whoosh').map((s) => [+s.t.toFixed(2), s.len]), via: W.shots.map((s) => s.via), warn: [W.warnings.length, idle.warnings.length, idle.warnings[0]?.slice(0, 60)], errors: [bad({ type: 'two', focus: ['a', 'zed'] }), bad({ type: 'two', focus: ['a', 'a'] }), bad({ type: 'two', focusAt: 1 }), bad({ type: 'two', focus: ['a', 'b'], focusAt: -1 })].map((m) => m?.slice(20, 58)), fine: bad({ type: 'two', focus: 'b' }) };
    })(),
    door: (() => { // kapı: açılır, kapanır, çıkan görünmez olur, giren dışarıda başlar; kapısız sette açık bir hata
      const home = { preset: 'home', room: 'hallway', seed: 3 }, cast = { a: { kind: 'person', seed: 'a', at: [0, 0.5] }, b: { kind: 'person', seed: 'b' } };
      const D = compileScript({ lead: 0, tail: 0, voices: false, music: false, set: home, cast, script: [{ a: ['door', 'open'] }, { b: ['door', 'enter'] }, { a: ['door', { do: 'exit', which: 'side' }] }, { a: ['say', 'Bye!'] }] });
      const bad = (set, script) => { try { compileScript({ set, cast, script }); return null; } catch (e) { return e.message; } };
      // sahne açık kapıyla başlar; hayvan yalnız açık kapıdan geçer, kola uzanamaz; el kanat dönerken koldadır (eylem dönüşü kapsar)
      const pets = { a: cast.a, rex: { kind: 'dog' } }, open = { ...home, door: { front: 'open' } }, E = compileScript({ lead: 0, tail: 0, voices: false, music: false, set: open, cast: pets, script: [{ rex: ['door', 'enter'] }, { a: ['door', 'close'] }] });
      const act = E.actors.a.acts.find((x) => x.type === 'door'), mv = E.doorMoves[0], badPet = (set, script) => { try { compileScript({ set, cast: pets, script }); return null; } catch (e) { return e.message; } };
      return {
        start: [E.doorInit, D.doorInit, E.actors.rex.doorStart === true, E.doorMoves.map((m) => [m.door, m.to])], grip: act.arg.ts === mv.t0 && act.t0 < mv.t0 && act.t1 >= mv.t1,
        pets: [badPet(home, [{ rex: ['door', 'enter'] }]), badPet(open, [{ rex: ['door', 'close'] }]), badPet({ ...home, door: 'ajar' }, [{ a: 'wave' }]), badPet({ preset: 'home', room: 'attic', door: 'open' }, [{ a: 'wave' }]), badPet({ ...home, door: { back: 'open' } }, [{ a: 'wave' }])].map((m) => m?.slice(0, 52)),
        moves: D.doorMoves.map((m) => [m.door, m.to]), sfx: D.sfx.filter((e) => e.type === 'door' || e.type === 'shut').map((e) => e.type),
        vis: [D.actors.a.vis.map(([, v]) => v), D.actors.b.vis.map(([, v]) => v)], starts: [!!D.actors.a.doorStart, !!D.actors.b.doorStart],
        errors: [bad('meadow', [{ a: ['door', 'open'] }]), bad({ preset: 'home', room: 'attic' }, [{ a: ['door', 'open'] }]), bad(home, [{ a: ['door', 'lock'] }]), bad({ preset: 'home', room: 'living' }, [{ a: ['door', { do: 'open', which: 'front' }] }]), bad(home, [{ a: 'wave' }, { a: ['door', 'enter'] }]), bad(home, [{ a: ['door', 'exit'] }, { a: 'wave' }])].map((m) => m?.slice(0, 44)),
      };
    })(),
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
    explicitWins: Math.abs(poseOf(C, 'a', T[4]).rotY + poseOf(C, 'a', T[4]).headYaw - Math.atan2(1.5, 3)) < 0.1,
    hiddenNotListening: !C.actors.c.gaze || C.actors.c.gaze[0].t >= C.steps[5].t,
    lateArrival: toward('c', 'a', T[6]),
    smooth: [jump < 0.07, headMax <= GAZE.head + 1e-9], jump: [jump, at],
    camErr,
    off: off.actors.a.gaze === undefined && poseOf(off, 'a', 0.5).rotY === 0,
    pure: JSON.stringify(poseOf(C, 'b', T[1])) === JSON.stringify(poseOf(C, 'b', T[1])),
  };
}
