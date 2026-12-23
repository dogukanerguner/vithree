// Senaryo derleyicisi sınaması (tarayıcıda çalışır).
import { compileScript, film } from 'vithree/kit';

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
  };
}
