// Senaryo derleyicisi sınaması (tarayıcıda çalışır).
import { compileScript } from 'vithree/kit';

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
  const say = C.actors.b.lines[0];
  return {
    shots: C.shots.map((s) => [s.spec, +s.t.toFixed(3), +s.t1.toFixed(3)]),
    move: C.actors.a.moves.map((m) => [m.t0, m.t1, m.to]),
    lineStartsAfterWalk: say.start >= 3 && say.start < 3.2,
    subtitle: [C.subtitles[0].speaker, C.subtitles[0].text],
    lastStep: +(C.actors.a.acts[0].t1 - C.actors.a.acts[0].t0).toFixed(2),
    waveLongerThanJump: C.actors.b.acts[0].t1 > C.actors.a.acts[0].t1,
    durationMatches: Math.abs(C.duration - (C.actors.b.acts[0].t1 + 1)) < 1e-9,
    steps: C.sfx.filter((s) => s.type === 'step').length,
  };
}
