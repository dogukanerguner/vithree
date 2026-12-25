// Showreel'in müziği: tamamı WebAudio düğümleriyle, kodla sentezlenir (örnek dosya yok).
// 120 BPM · La minör · 16 ölçü = 32 sn.
//   0–2  giriş (pad + yükseliş)      2–10  drop (Am F C G ×2)
//   10–12 kırılma (trampet rulosu)   12–15 final (Am F G)   15 son vuruş
import { mulberry32 } from 'vithree';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function buildMusic(ctx, { bpm }) {
  const beat = 60 / bpm, bar = beat * 4, s16 = beat / 4;
  const rng = mulberry32(1337);
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };

  // ── Master zinciri ────────────────────────────────────────────────
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9; limiter.ratio.value = 6; limiter.attack.value = 0.003; limiter.release.value = 0.12; limiter.knee.value = 6;
  limiter.connect(ctx.destination);
  const rumble = ctx.createBiquadFilter(); rumble.type = 'highpass'; rumble.frequency.value = 25; rumble.connect(limiter); // duyulmayan en alt ve DC kayması atılır: sınırlayıcının başına boşuna yük olmasın
  const master = G(0.85, rumble);
  const drums = G(1, master);
  const duck = G(1, master); // kick'e göre "pompalanan" müzik yolu
  const music = G(1, duck);

  // Tohumlu beyaz gürültü + yapay yankı (impulse response).
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; }
  const irLen = Math.floor(ctx.sampleRate * 3.2);
  const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < irLen; i++) d[i] = (rng() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
  }
  const reverb = ctx.createConvolver(); reverb.buffer = ir;
  const revHp = ctx.createBiquadFilter(); revHp.type = 'highpass'; revHp.frequency.value = 280;
  reverb.connect(revHp).connect(G(0.5, duck));
  const rev = G(1, reverb);

  const delay = ctx.createDelay(2); delay.delayTime.value = beat * 0.75;
  const fbLp = ctx.createBiquadFilter(); fbLp.type = 'lowpass'; fbLp.frequency.value = 3200;
  delay.connect(fbLp).connect(G(0.42, delay));
  delay.connect(G(0.55, music));
  delay.connect(G(0.25, rev));
  const dly = G(1, delay);

  const noise = (t, dur) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, rng() * 1.5); s.stop(t + dur); return s; };
  const filt = (type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const env = (g, t, a, peak, d, sustain = 0.0001) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
  };
  const osc = (type, f, t, dur, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.start(t); o.stop(t + dur); return o; };

  // ── Enstrümanlar ──────────────────────────────────────────────────
  function kick(t, vel = 1) {
    const o = osc('sine', 150, t, 0.5);
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    const g = G(0, drums); env(g, t, 0.002, 1.0 * vel, 0.4); o.connect(g);
    const n = noise(t, 0.03), ng = G(0, drums); env(ng, t, 0.001, 0.25 * vel, 0.02); n.connect(filt('highpass', 3000)).connect(ng);
    duck.gain.setValueAtTime(1, t);
    duck.gain.linearRampToValueAtTime(0.28, t + 0.012);
    duck.gain.linearRampToValueAtTime(1, t + 0.3);
  }
  function hat(t, vel = 1, open = false) {
    const n = noise(t, open ? 0.3 : 0.06), g = G(0, drums);
    env(g, t, 0.001, 0.16 * vel, open ? 0.22 : 0.035);
    n.connect(filt('highpass', 8500)).connect(g);
  }
  function clap(t, vel = 1) {
    const g = G(0, drums), n = noise(t, 0.4);
    g.gain.setValueAtTime(0.0001, t);
    for (const [dt, v] of [[0, 0.5], [0.011, 0.4], [0.022, 0.6]]) {
      g.gain.linearRampToValueAtTime(v * vel, t + dt + 0.001);
      g.gain.exponentialRampToValueAtTime(0.05 * vel, t + dt + 0.01);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    n.connect(filt('bandpass', 1500, 0.9)).connect(g);
    g.connect(G(0.35, rev));
  }
  function snare(t, vel = 1) {
    const g = G(0, drums), n = noise(t, 0.2); env(g, t, 0.001, 0.4 * vel, 0.11);
    n.connect(filt('bandpass', 2300, 0.7)).connect(g);
    const o = osc('triangle', 190, t, 0.12), og = G(0, drums); env(og, t, 0.001, 0.3 * vel, 0.07); o.connect(og);
    g.connect(G(0.2, rev));
  }
  function bass(t, m, dur) {
    const f = filt('lowpass', 900, 5);
    f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(200, t + dur);
    const g = G(0, music); env(g, t, 0.004, 0.5, dur * 0.95, 0.12);
    osc('sawtooth', hz(m), t, dur + 0.05).connect(f);
    osc('square', hz(m + 12), t, dur + 0.05).connect(G(0.3, f));
    osc('sine', hz(m), t, dur + 0.05).connect(G(0.7, g));
    f.connect(g);
  }
  function pluck(t, m, vel = 1, cutoff = 3600) {
    const f = filt('lowpass', cutoff, 6);
    f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.2);
    const g = G(0); env(g, t, 0.003, 0.13 * vel, 0.2);
    osc('sawtooth', hz(m), t, 0.3, -6).connect(f); osc('square', hz(m), t, 0.3, 7).connect(G(0.5, f));
    f.connect(g); g.connect(music); g.connect(G(0.5, dly)); g.connect(G(0.2, rev));
  }
  function pad(t, notes, dur, level = 0.05, bright = 1400) {
    const f = filt('lowpass', bright * 0.45, 0.7);
    f.frequency.setValueAtTime(bright * 0.45, t); f.frequency.linearRampToValueAtTime(bright, t + dur * 0.7);
    const g = G(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.5, dur * 0.3));
    g.gain.setValueAtTime(level, t + dur - 0.25); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.5);
    for (const m of notes) for (const d of [-11, 0, 9]) osc('sawtooth', hz(m), t, dur + 0.6, d).connect(f);
    f.connect(g); g.connect(music); g.connect(G(0.7, rev));
  }
  function lead(t, m, dur, vel = 1) {
    const o1 = osc('sawtooth', hz(m), t, dur + 0.3, 5), o2 = osc('triangle', hz(m + 12), t, dur + 0.3, -4);
    const lfo = osc('sine', 5.5, t, dur + 0.3), lg = G(7); lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    const f = filt('lowpass', 3000, 2);
    f.frequency.setValueAtTime(1200, t); f.frequency.linearRampToValueAtTime(4200, t + 0.06); f.frequency.exponentialRampToValueAtTime(1800, t + dur);
    const g = G(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.14 * vel, t + 0.015);
    g.gain.linearRampToValueAtTime(0.11 * vel, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
    o1.connect(f); o2.connect(G(0.6, f)); f.connect(g);
    g.connect(music); g.connect(G(0.45, dly)); g.connect(G(0.4, rev));
  }
  function riser(t0, t1, level = 0.3) {
    const n = noise(t0, t1 - t0 + 0.05), f = filt('bandpass', 300, 1.6), g = G(0, master);
    f.frequency.setValueAtTime(250, t0); f.frequency.exponentialRampToValueAtTime(9000, t1);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(level, t1); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.04);
    n.connect(f).connect(g); g.connect(G(0.3, rev));
  }
  function impact(t, level = 1) {
    const o = osc('sine', 70, t, 2.2); o.frequency.setValueAtTime(82, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.4);
    const g = G(0, master); env(g, t, 0.004, 0.75 * level, 1.9); o.connect(g);
    const n = noise(t, 2.4), ng = G(0, master); env(ng, t, 0.002, 0.3 * level, 1.8);
    n.connect(filt('highpass', 4500)).connect(ng); ng.connect(G(0.6, rev));
  }

  // ── Düzenleme ─────────────────────────────────────────────────────
  const CH = {
    Am: { bass: 33, pad: [57, 60, 64, 71], arp: [69, 72, 76, 81] },
    F: { bass: 29, pad: [53, 57, 60, 67], arp: [65, 69, 72, 77] },
    C: { bass: 36, pad: [55, 60, 64, 67], arp: [64, 67, 72, 76] },
    G: { bass: 31, pad: [55, 59, 62, 69], arp: [62, 67, 71, 74] },
  };
  const ARP = [0, 1, 2, 3, 1, 2, 3, 2];
  const prog = ['Am', 'F', 'Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'Am', 'F', 'G', 'Am'];

  const drumBar = (t, { fill = false, openHat = false } = {}) => {
    for (let b = 0; b < 4; b++) {
      if (!(fill && b === 3)) kick(t + b * beat);
      if (b % 2 === 1) clap(t + b * beat);
      hat(t + b * beat + beat / 2, 1, openHat && b === 3);
      hat(t + b * beat + s16, 0.3); hat(t + b * beat + 3 * s16, 0.4);
    }
    if (fill) for (let i = 0; i < 4; i++) snare(t + 3 * beat + i * s16, 0.5 + i * 0.15);
  };
  const bassBar = (t, ch) => { for (let i = 0; i < 8; i++) bass(t + i * beat / 2 + (i % 2 ? 0 : 0), CH[ch].bass + (i === 7 ? 12 : 0), beat / 2 - 0.02); };
  const arpBar = (t, ch, vel = 1, cutoff = 3600) => { for (let i = 0; i < 16; i++) pluck(t + i * s16, CH[ch].arp[ARP[i % 8]], vel * (i % 4 === 0 ? 1 : 0.75), cutoff); };

  // Giriş
  impact(0, 0.55);
  pad(0, CH.Am.pad, bar, 0.05, 900);
  pad(bar, CH.F.pad, bar, 0.06, 2400);
  for (let i = 0; i < 8; i++) pluck(i * beat / 2, CH.Am.arp[ARP[i]], 0.25 + i * 0.05, 1400 + i * 150);
  for (let i = 0; i < 16; i++) pluck(bar + i * s16, CH.F.arp[ARP[i % 8]], 0.5 + i * 0.03, 2000 + i * 120);
  riser(bar, 2 * bar, 0.3);
  for (let i = 0; i < 8; i++) snare(bar + 2 * beat + i * s16, 0.25 + i * 0.07);

  // Drop
  impact(2 * bar);
  for (let b = 2; b < 10; b++) {
    const t = b * bar, ch = prog[b];
    drumBar(t, { fill: b === 9, openHat: b % 2 === 1 });
    bassBar(t, ch);
    arpBar(t, ch);
    pad(t, CH[ch].pad, bar, 0.045, 1800);
  }
  const L = (b, notes, vel) => notes.forEach(([p, m, d]) => lead(b * bar + p * beat, m, d * beat * 0.92, vel));
  L(6, [[0, 76, 1], [1, 81, 1], [2, 79, 0.5], [2.5, 76, 1], [3.5, 72, 0.5]], 0.8);
  L(7, [[0, 72, 1], [1, 77, 1], [2, 76, 0.5], [2.5, 72, 1], [3.5, 69, 0.5]], 0.8);
  L(8, [[0, 76, 1], [1, 79, 1], [2, 84, 0.5], [2.5, 79, 1], [3.5, 76, 0.5]], 0.8);
  L(9, [[0, 74, 1], [1, 79, 1], [2, 83, 1]], 0.8);

  // Kırılma
  impact(10 * bar, 0.7);
  pad(10 * bar, CH.Am.pad, bar, 0.07, 1200);
  pad(11 * bar, CH.F.pad, bar, 0.08, 3600);
  arpBar(10 * bar, 'Am', 0.6, 1500);
  arpBar(11 * bar, 'F', 0.9, 3000);
  L(10, [[0, 81, 2], [2, 76, 2]], 0.55);
  L(11, [[0, 77, 2], [2, 81, 1.5]], 0.6);
  riser(10.5 * bar, 12 * bar, 0.42);
  for (let i = 0; i < 4; i++) snare(11 * bar + i * beat / 2, 0.35 + i * 0.05);
  for (let i = 0; i < 4; i++) snare(11 * bar + 2 * beat + i * s16, 0.55 + i * 0.05);
  for (let i = 0; i < 8; i++) snare(11 * bar + 3 * beat + i * s16 / 2, 0.7 + i * 0.04);

  // Final
  impact(12 * bar, 1.1);
  for (let b = 12; b < 15; b++) {
    const t = b * bar, ch = prog[b];
    drumBar(t, { fill: b === 14, openHat: true });
    bassBar(t, ch);
    arpBar(t, ch, 1.05, 4200);
    pad(t, CH[ch].pad, bar, 0.05, 2600);
  }
  L(12, [[0, 76, 1], [1, 81, 1], [2, 79, 0.5], [2.5, 76, 1], [3.5, 72, 0.5]], 1);
  L(13, [[0, 72, 1], [1, 77, 1], [2, 76, 0.5], [2.5, 72, 1], [3.5, 69, 0.5]], 1);
  L(14, [[0, 74, 1], [1, 79, 1], [2, 83, 1], [3, 86, 1]], 1);

  // Son vuruş: La minör, uzun kuyruk.
  const end = 15 * bar;
  impact(end, 1.2);
  kick(end);
  pad(end, [45, 57, 60, 64, 69, 76], 1.1, 0.07, 3200);
  lead(end, 81, 1.2, 0.9);
  pluck(end, 69, 1.2); pluck(end + s16, 76, 0.9); pluck(end + 2 * s16, 81, 0.8); pluck(end + 3 * s16, 88, 0.7);
}
