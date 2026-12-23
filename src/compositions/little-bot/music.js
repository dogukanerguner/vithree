// "Little Bot" film müziği + ses efektleri + replikler. Hepsi WebAudio ile sentezlenir.
// 120 BPM · Do majör · 20 ölçü = 40 sn.
import { mulberry32 } from 'vithree';
import { LINES } from './dialogue.js';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function buildAudio(ctx, { bpm }) {
  const beat = 60 / bpm, bar = beat * 4, s16 = beat / 4;
  const rng = mulberry32(404);
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8; limiter.ratio.value = 5; limiter.attack.value = 0.003; limiter.release.value = 0.14;
  limiter.connect(ctx.destination);
  const master = G(0.85, limiter);
  const duck = G(1, master);
  const music = G(1, duck);
  const drums = G(0.9, master);
  const voice = G(1, master);
  const sfx = G(1, master);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; }
  const irLen = Math.floor(ctx.sampleRate * 2.4);
  const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < irLen; i++) d[i] = (rng() * 2 - 1) * Math.pow(1 - i / irLen, 3); }
  const reverb = ctx.createConvolver(); reverb.buffer = ir;
  const revHp = ctx.createBiquadFilter(); revHp.type = 'highpass'; revHp.frequency.value = 350;
  reverb.connect(revHp).connect(G(0.45, master));
  const rev = G(1, reverb);
  voice.connect(G(0.12, rev));

  const osc = (type, f, t, dur) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(t + dur); return o; };
  const noise = (t, dur) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, rng() * 1.5); s.stop(t + dur); return s; };
  const filt = (type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };

  // ── Enstrümanlar ──
  function marimba(t, m, vel = 1, to = music) {
    const g = G(0); env(g, t, 0.003, 0.2 * vel, 0.38);
    osc('sine', hz(m), t, 0.5).connect(g);
    const h = G(0); env(h, t, 0.002, 0.07 * vel, 0.09); osc('sine', hz(m) * 4, t, 0.15).connect(h); h.connect(g);
    g.connect(to); g.connect(G(0.3, rev));
  }
  function bell(t, m, vel = 1) {
    const g = G(0); env(g, t, 0.002, 0.11 * vel, 1.3);
    osc('sine', hz(m), t, 1.5).connect(g);
    osc('sine', hz(m) * 2.76, t, 1.5).connect(G(0.3, g));
    osc('sine', hz(m) * 5.4, t, 0.6).connect(G(0.12, g));
    g.connect(music); g.connect(G(0.8, rev));
  }
  function pizz(t, m, vel = 1) {
    const f = filt('lowpass', 900, 2); f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(250, t + 0.2);
    const g = G(0, music); env(g, t, 0.004, 0.4 * vel, 0.24);
    osc('triangle', hz(m), t, 0.3).connect(f); osc('sine', hz(m), t, 0.3).connect(G(0.6, g)); f.connect(g);
  }
  function bass(t, m, dur) {
    const f = filt('lowpass', 700, 4); f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
    const g = G(0, music); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42, t + 0.006); g.gain.exponentialRampToValueAtTime(0.1, t + dur);  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
    osc('sawtooth', hz(m), t, dur + 0.05).connect(f); osc('sine', hz(m), t, dur + 0.05).connect(G(0.8, g)); f.connect(g);
  }
  function pad(t, notes, dur, level = 0.045, bright = 1600) {
    const f = filt('lowpass', bright, 0.6);
    const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.6, dur * 0.3));
    g.gain.setValueAtTime(level, t + dur - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    for (const m of notes) for (const d of [-9, 8]) { const o = osc('sawtooth', hz(m), t, dur + 0.7); o.detune.value = d; o.connect(f); }
    f.connect(g); g.connect(music); g.connect(G(0.7, rev));
  }
  function lead(t, m, dur, vel = 1) {
    const g = G(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 * vel, t + 0.012);
    g.gain.linearRampToValueAtTime(0.09 * vel, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
    const f = filt('lowpass', 3200, 1.5);
    osc('square', hz(m), t, dur + 0.25).connect(G(0.5, f)); osc('triangle', hz(m + 12), t, dur + 0.25).connect(f);
    f.connect(g); g.connect(music); g.connect(G(0.35, rev));
    marimba(t, m + 12, 0.5 * vel);
  }
  function kick(t, vel = 1) {
    const o = osc('sine', 150, t, 0.45); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    const g = G(0, drums); env(g, t, 0.002, 0.95 * vel, 0.36); o.connect(g);
    duck.gain.setValueAtTime(1, t); duck.gain.linearRampToValueAtTime(0.4, t + 0.012); duck.gain.linearRampToValueAtTime(1, t + 0.26);
  }
  function hat(t, vel = 1, open = false) { const g = G(0, drums); env(g, t, 0.001, 0.13 * vel, open ? 0.2 : 0.035); noise(t, 0.3).connect(filt('highpass', 8500)).connect(g); }
  function clap(t, vel = 1) {
    const g = G(0, drums); g.gain.setValueAtTime(0.0001, t);
    for (const [dt, v] of [[0, 0.45], [0.011, 0.35], [0.022, 0.55]]) { g.gain.linearRampToValueAtTime(v * vel, t + dt + 0.001); g.gain.exponentialRampToValueAtTime(0.05 * vel, t + dt + 0.01); }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    noise(t, 0.3).connect(filt('bandpass', 1600, 0.9)).connect(g); g.connect(G(0.3, rev));
  }
  function snare(t, vel = 1) { const g = G(0, drums); env(g, t, 0.001, 0.36 * vel, 0.1); noise(t, 0.2).connect(filt('bandpass', 2400, 0.7)).connect(g); }

  // ── Ses efektleri ──
  function step(t, vel = 1) { const g = G(0, sfx); env(g, t, 0.002, 0.1 * vel, 0.05); noise(t, 0.1).connect(filt('bandpass', 420, 1.5)).connect(g); const o = osc('sine', 120, t, 0.08); const og = G(0, sfx); env(og, t, 0.002, 0.14 * vel, 0.05); o.connect(og); }
  function boing(t, f0, f1, dur = 0.34) {
    const o = osc('sine', f0, t, dur + 0.05); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const lfo = osc('sine', 26, t, dur + 0.05), lg = G(18); lfo.connect(lg).connect(o.frequency);
    const g = G(0, sfx); env(g, t, 0.01, 0.22, dur); o.connect(g); g.connect(G(0.3, rev));
  }
  function thud(t, vel = 1) { const o = osc('sine', 110, t, 0.2); o.frequency.exponentialRampToValueAtTime(50, t + 0.12); const g = G(0, sfx); env(g, t, 0.002, 0.4 * vel, 0.14); o.connect(g); }
  function whoosh(t0, t1, level = 0.3, f0 = 400, f1 = 5000) {
    const f = filt('bandpass', f0, 1.4); f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t1);
    const g = G(0, sfx); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(level, t1 - 0.03); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.05);
    noise(t0, t1 - t0 + 0.1).connect(f).connect(g); g.connect(G(0.4, rev));
  }
  function slideWhistle(t0, t1, f0, f1, level = 0.12) {
    const o = osc('sine', f0, t0, t1 - t0 + 0.05); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t1);
    const g = G(0, sfx); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, t0 + 0.05); g.gain.setValueAtTime(level, t1 - 0.05); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.03);
    o.connect(g); g.connect(G(0.4, rev));
  }
  function impact(t, level = 1) {
    const o = osc('sine', 80, t, 1.6); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.9);
    const g = G(0, master); env(g, t, 0.004, 0.7 * level, 1.3); o.connect(g);
    const ng = G(0, master); env(ng, t, 0.002, 0.22 * level, 1.2); noise(t, 1.6).connect(filt('highpass', 5000)).connect(ng); ng.connect(G(0.6, rev));
  }
  function sparkle(t, n = 10, span = 0.8) { for (let i = 0; i < n; i++) bell(t + (i / n) * span + rng() * 0.03, 84 + [0, 4, 7, 12, 16, 19][Math.floor(rng() * 6)], 0.5 - i * 0.03); }

  // ── Düzenleme ──
  const CH = { C: { b: 36, p: [60, 64, 67, 74] }, G: { b: 31, p: [59, 62, 67, 74] }, Am: { b: 33, p: [57, 60, 64, 72] }, F: { b: 29, p: [57, 60, 65, 72] } };

  // 0–4 sn: açılış — pad ve müzik kutusu.
  pad(0, CH.C.p, bar, 0.05, 1100);
  pad(bar, CH.F.p, bar, 0.05, 1500);
  [84, 79, 76, 72, 76, 79, 84, 88].forEach((m, i) => bell(0.3 + i * beat * 0.5, m, 0.6));
  [81, 77, 72, 77, 81, 84, 81, 77].forEach((m, i) => bell(bar + i * beat * 0.5, m, 0.6));

  // 4–8 sn: yürüyüş teması.
  const walkTune = [[72, 76, 79, 76, 72, 76, 79, 84], [74, 77, 81, 77, 79, 77, 74, 71]];
  for (let b = 2; b < 4; b++) {
    for (let i = 0; i < 4; i++) { pizz(b * bar + i * beat, i % 2 ? 43 : 48, 0.9); hat(b * bar + i * beat + beat / 2, 0.5); }
    walkTune[b - 2].forEach((m, i) => marimba(b * bar + i * beat * 0.5, m, 0.9));
  }
  for (let t = 0.1; t < 7.7; t += Math.PI / 6) step(t, t < 4 ? 0.35 : 0.9);
  marimba(4 * bar, 72); marimba(4 * bar, 76); marimba(4 * bar, 84);
  pad(4 * bar, CH.C.p, bar, 0.045, 2400);
  sparkle(8.15, 6, 0.5); // yıldızı fark ediş

  // 10–16 sn: zıplamalar.
  pad(5 * bar, CH.F.p, bar, 0.035, 1400);
  pad(6 * bar, CH.G.p, bar, 0.04, 1800);
  [[11.0, 260, 620], [12.5, 280, 760], [14.0, 300, 930]].forEach(([t, f0, f1], i) => {
    boing(t + 0.14, f0, f1, 0.36);
    thud(t + 0.82, 0.8 + i * 0.1);
    [60, 64, 67].forEach((m, k) => marimba(t + 0.16 + k * 0.09, m + i * 2 + 12, 0.8));
  });
  slideWhistle(14.75, 15.75, 520, 250, 0.1); // hayal kırıklığı
  pizz(14.8, 45, 0.9); pizz(15.3, 41, 0.9);
  pad(7 * bar, CH.Am.p, bar, 0.04, 900);

  // 16–20 sn: yıldız uyanır.
  pad(8 * bar, CH.C.p, bar, 0.045, 2600);
  pad(9 * bar, CH.F.p, bar, 0.05, 3200);
  [72, 76, 79, 84, 88, 84, 79, 76, 77, 81, 84, 89].forEach((m, i) => bell(8 * bar + i * beat / 3 * 1.0, m, 0.45));
  sparkle(16.75, 5, 0.3);
  whoosh(18.4, 19.0, 0.12, 300, 1500); // gerilme
  slideWhistle(19.0, 20.95, 1500, 320, 0.09); // dalış
  whoosh(19.3, 21.0, 0.4, 500, 7000);

  // 21 sn: iniş.
  impact(21.0, 1.0);
  sparkle(21.02, 14, 1.1);
  boing(21.08, 420, 300, 0.25);
  pad(10.5 * bar, CH.C.p, 3 * beat * 2, 0.04, 2000);
  for (let i = 0; i < 4; i++) snare(11 * bar + 3 * beat + i * s16, 0.5 + i * 0.12);
  for (let i = 0; i < 4; i++) snare(11 * bar + 2 * beat + i * beat / 2, 0.3 + i * 0.05);
  whoosh(23.2, 24.0, 0.3, 400, 9000);

  // 24–36 sn: dans!
  const prog = ['C', 'G', 'Am', 'F', 'C', 'G'];
  const tune = [
    [[0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 1], [2, 79, 0.5], [2.5, 76, 0.5], [3, 79, 1]],
    [[0, 74, 0.5], [0.5, 79, 0.5], [1, 83, 1], [2, 79, 0.5], [2.5, 74, 0.5], [3, 79, 1]],
    [[0, 72, 0.5], [0.5, 76, 0.5], [1, 81, 1], [2, 76, 0.5], [2.5, 72, 0.5], [3, 76, 1]],
    [[0, 72, 0.5], [0.5, 77, 0.5], [1, 81, 1], [2, 84, 1], [3, 83, 0.5], [3.5, 81, 0.5]],
    [[0, 76, 0.5], [0.5, 79, 0.5], [1, 84, 1], [2, 88, 0.5], [2.5, 84, 0.5], [3, 79, 1]],
    [[0, 74, 0.5], [0.5, 79, 0.5], [1, 83, 1], [2, 86, 1], [3, 88, 1]],
  ];
  impact(12 * bar, 0.9);
  for (let k = 0; k < 6; k++) {
    const t = (12 + k) * bar, ch = CH[prog[k]];
    for (let b = 0; b < 4; b++) {
      if (!(k === 5 && b === 3)) kick(t + b * beat);
      if (b % 2) clap(t + b * beat);
      hat(t + b * beat + beat / 2, 1, k % 2 === 1 && b === 3);
      hat(t + b * beat + s16, 0.3); hat(t + b * beat + 3 * s16, 0.4);
    }
    for (let i = 0; i < 8; i++) bass(t + i * beat / 2, ch.b + (i % 2 ? 12 : 0), beat / 2 - 0.03);
    for (let i = 0; i < 16; i++) marimba(t + i * s16, ch.p[[0, 1, 2, 3, 2, 1, 2, 3][i % 8]] + 12, i % 4 === 0 ? 0.55 : 0.35);
    pad(t, ch.p, bar, 0.035, 2200);
    tune[k].forEach(([p, m, d]) => lead(t + p * beat, m, d * beat * 0.9, 1));
    if (k === 5) for (let i = 0; i < 4; i++) snare(t + 3 * beat + i * s16, 0.5 + i * 0.14);
  }

  // 36–40 sn: final akoru ve müzik kutusu.
  const end = 18 * bar;
  impact(end, 1.0); kick(end);
  pad(end, [48, 60, 64, 67, 72, 74], 2.2, 0.06, 3000);
  lead(end, 84, 1.0, 1);
  sparkle(end + 0.02, 12, 1.2);
  [84, 79, 76, 79, 84, 88, 91, 96].forEach((m, i) => bell(end + 1.2 + i * 0.22, m, 0.5 - i * 0.03));

  for (const l of LINES) l.render(ctx, voice);
}
