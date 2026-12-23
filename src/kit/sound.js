// Hazır enstrümanlar, ses efektleri ve otomatik film müziği. Hepsi WebAudio ile sentezlenir.
//   const band = createBand(ctx);            // audio(ctx) içinde
//   band.marimba(t, 72); band.sfx.boing(t);  // tek tek çal
//   autoScore(band, { style: 'playful', bpm: 112, duration });   // ya da müziği kite bırak
import { mulberry32 } from 'vithree';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createBand(ctx, { seed = 404, reverb: wet = 0.4 } = {}) {
  const rng = mulberry32(seed);
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8; limiter.ratio.value = 5; limiter.attack.value = 0.003; limiter.release.value = 0.14;
  limiter.connect(ctx.destination);
  const master = G(0.85, limiter);
  const musicLevel = G(1, master); // diyalog sırasında kısılır
  const duck = G(1, musicLevel);   // kick ile pompalanır
  const music = G(1, duck);
  const drums = G(0.9, musicLevel);
  const voice = G(1, master);
  const sfxBus = G(1, master);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; }
  const irLen = Math.floor(ctx.sampleRate * 2.4);
  const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < irLen; i++) d[i] = (rng() * 2 - 1) * Math.pow(1 - i / irLen, 3); }
  const reverb = ctx.createConvolver(); reverb.buffer = ir;
  const revHp = ctx.createBiquadFilter(); revHp.type = 'highpass'; revHp.frequency.value = 350;
  reverb.connect(revHp).connect(G(wet, master));
  const rev = G(1, reverb);
  voice.connect(G(0.12, rev));

  const osc = (type, f, t, dur) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(t + dur); return o; };
  const noise = (t, dur) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, rng() * 1.5); s.stop(t + dur); return s; };
  const filt = (type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };

  const band = {
    ctx, rng, buses: { master, music, drums, voice, sfx: sfxBus, musicLevel, reverb: rev },
    marimba(t, m, vel = 1) {
      const g = G(0); env(g, t, 0.003, 0.2 * vel, 0.38);
      osc('sine', hz(m), t, 0.5).connect(g);
      const h = G(0); env(h, t, 0.002, 0.07 * vel, 0.09); osc('sine', hz(m) * 4, t, 0.15).connect(h); h.connect(g);
      g.connect(music); g.connect(G(0.3, rev));
    },
    bell(t, m, vel = 1) {
      const g = G(0); env(g, t, 0.002, 0.11 * vel, 1.3);
      osc('sine', hz(m), t, 1.5).connect(g);
      osc('sine', hz(m) * 2.76, t, 1.5).connect(G(0.3, g));
      osc('sine', hz(m) * 5.4, t, 0.6).connect(G(0.12, g));
      g.connect(music); g.connect(G(0.8, rev));
    },
    pizz(t, m, vel = 1) {
      const f = filt('lowpass', 900, 2); f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(250, t + 0.2);
      const g = G(0, music); env(g, t, 0.004, 0.4 * vel, 0.24);
      osc('triangle', hz(m), t, 0.3).connect(f); osc('sine', hz(m), t, 0.3).connect(G(0.6, g)); f.connect(g);
    },
    bass(t, m, dur) {
      const f = filt('lowpass', 700, 4); f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
      const g = G(0, music); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42, t + 0.006); g.gain.exponentialRampToValueAtTime(0.1, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02);
      osc('sawtooth', hz(m), t, dur + 0.05).connect(f); osc('sine', hz(m), t, dur + 0.05).connect(G(0.8, g)); f.connect(g);
    },
    pad(t, notes, dur, level = 0.045, bright = 1600) {
      const f = filt('lowpass', bright, 0.6);
      const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.6, dur * 0.3));
      g.gain.setValueAtTime(level, t + Math.max(dur - 0.3, 0.31)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
      for (const m of notes) for (const d of [-9, 8]) { const o = osc('sawtooth', hz(m), t, dur + 0.7); o.detune.value = d; o.connect(f); }
      f.connect(g); g.connect(music); g.connect(G(0.7, rev));
    },
    lead(t, m, dur, vel = 1) {
      const g = G(0);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 * vel, t + 0.012);
      g.gain.linearRampToValueAtTime(0.09 * vel, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
      const f = filt('lowpass', 3200, 1.5);
      osc('square', hz(m), t, dur + 0.25).connect(G(0.5, f)); osc('triangle', hz(m + 12), t, dur + 0.25).connect(f);
      f.connect(g); g.connect(music); g.connect(G(0.35, rev));
    },
    kick(t, vel = 1) {
      const o = osc('sine', 150, t, 0.45); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
      const g = G(0, drums); env(g, t, 0.002, 0.95 * vel, 0.36); o.connect(g);
      duck.gain.setValueAtTime(1, t); duck.gain.linearRampToValueAtTime(0.5, t + 0.012); duck.gain.linearRampToValueAtTime(1, t + 0.26);
    },
    hat(t, vel = 1, open = false) { const g = G(0, drums); env(g, t, 0.001, 0.13 * vel, open ? 0.2 : 0.035); noise(t, 0.3).connect(filt('highpass', 8500)).connect(g); },
    clap(t, vel = 1) {
      const g = G(0, drums); g.gain.setValueAtTime(0.0001, t);
      for (const [dt, v] of [[0, 0.45], [0.011, 0.35], [0.022, 0.55]]) { g.gain.linearRampToValueAtTime(v * vel, t + dt + 0.001); g.gain.exponentialRampToValueAtTime(0.05 * vel, t + dt + 0.01); }
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      noise(t, 0.3).connect(filt('bandpass', 1600, 0.9)).connect(g); g.connect(G(0.3, rev));
    },
    snare(t, vel = 1) { const g = G(0, drums); env(g, t, 0.001, 0.36 * vel, 0.1); noise(t, 0.2).connect(filt('bandpass', 2400, 0.7)).connect(g); },
    sfx: {
      step(t, vel = 1) { const g = G(0, sfxBus); env(g, t, 0.002, 0.1 * vel, 0.05); noise(t, 0.1).connect(filt('bandpass', 420, 1.5)).connect(g); const og = G(0, sfxBus); env(og, t, 0.002, 0.14 * vel, 0.05); osc('sine', 120, t, 0.08).connect(og); },
      boing(t, f0 = 260, f1 = 640, dur = 0.34) {
        const o = osc('sine', f0, t, dur + 0.05); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const lfo = osc('sine', 26, t, dur + 0.05), lg = G(18); lfo.connect(lg).connect(o.frequency);
        const g = G(0, sfxBus); env(g, t, 0.01, 0.22, dur); o.connect(g); g.connect(G(0.3, rev));
      },
      thud(t, vel = 1) { const o = osc('sine', 110, t, 0.2); o.frequency.exponentialRampToValueAtTime(50, t + 0.12); const g = G(0, sfxBus); env(g, t, 0.002, 0.4 * vel, 0.14); o.connect(g); },
      pop(t, f = 700, vel = 1) { const o = osc('sine', f, t, 0.12); o.frequency.setValueAtTime(f * 0.5, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.05); const g = G(0, sfxBus); env(g, t, 0.002, 0.25 * vel, 0.08); o.connect(g); g.connect(G(0.3, rev)); },
      whoosh(t0, t1, level = 0.3, f0 = 400, f1 = 5000) {
        const f = filt('bandpass', f0, 1.4); f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t1);
        const g = G(0, sfxBus); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(level, Math.max(t1 - 0.03, t0 + 0.01)); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.05);
        noise(t0, t1 - t0 + 0.1).connect(f).connect(g); g.connect(G(0.4, rev));
      },
      slide(t0, t1, f0, f1, level = 0.12) {
        const o = osc('sine', f0, t0, t1 - t0 + 0.05); o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t1);
        const g = G(0, sfxBus); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, t0 + 0.05); g.gain.setValueAtTime(level, t1 - 0.05); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.03);
        o.connect(g); g.connect(G(0.4, rev));
      },
      impact(t, level = 1) {
        const o = osc('sine', 80, t, 1.6); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.9);
        const g = G(0, master); env(g, t, 0.004, 0.7 * level, 1.3); o.connect(g);
        const ng = G(0, master); env(ng, t, 0.002, 0.22 * level, 1.2); noise(t, 1.6).connect(filt('highpass', 5000)).connect(ng); ng.connect(G(0.6, rev));
      },
      sparkle(t, n = 10, span = 0.8) { for (let i = 0; i < n; i++) band.bell(t + (i / n) * span + rng() * 0.03, 84 + [0, 4, 7, 12, 16, 19][Math.floor(rng() * 6)], 0.5 - i * 0.03); },
    },
    /** Verilen aralıklarda (sn) müziği kısar: diyalog öne çıksın. */
    duckMusic(ranges, to = 0.5) {
      const g = musicLevel.gain;
      for (const [a, b] of ranges) {
        g.setValueAtTime(1, Math.max(0, a - 0.2)); g.linearRampToValueAtTime(to, Math.max(0.01, a));
        g.setValueAtTime(to, b); g.linearRampToValueAtTime(1, b + 0.35);
      }
    },
  };
  return band;
}

const PROGS = {
  playful: [[48, [60, 64, 67, 72]], [43, [59, 62, 67, 71]], [45, [57, 60, 64, 69]], [41, [57, 60, 65, 69]]],
  gentle: [[41, [57, 60, 65, 72]], [48, [55, 60, 64, 72]], [43, [55, 59, 62, 71]], [45, [57, 60, 64, 69]]],
  upbeat: [[36, [60, 64, 67, 74]], [31, [59, 62, 67, 74]], [33, [57, 60, 64, 72]], [29, [57, 60, 65, 72]]],
};

/**
 * Filmin süresine göre fon müziği üretir. style: 'playful' | 'gentle' | 'upbeat'.
 * Melodi tohumlu rastgelelikle akor seslerinden seçilir; son ölçüde kapanış akoru çalar.
 */
export function autoScore(band, { style = 'playful', bpm = 112, duration, level = 1 }) {
  const beat = 60 / bpm, bar = beat * 4, prog = PROGS[style] ?? PROGS.playful, rng = band.rng;
  band.buses.music.gain.value = level;
  band.buses.drums.gain.value = 0.9 * level;
  const bars = Math.max(1, Math.floor((duration - 1.6) / bar));
  let last = 2;
  for (let k = 0; k < bars; k++) {
    const t = k * bar, [root, ch] = prog[k % prog.length], fill = k % 4 === 3;
    if (style === 'gentle') {
      band.pad(t, ch, bar, 0.05, 1300);
      for (let i = 0; i < 8; i++) if (i % 2 === 0 || rng() < 0.45) band.bell(t + i * beat / 2, ch[(i * 3 + k) % 4] + 12, 0.42);
      continue;
    }
    for (let b = 0; b < 4; b++) {
      if (style === 'playful') {
        band.pizz(t + b * beat, root + (b % 2 ? 7 : 0) + 0, 0.85);
        band.hat(t + b * beat + beat / 2, 0.45);
      } else {
        band.kick(t + b * beat);
        if (b % 2) band.clap(t + b * beat, 0.8);
        band.hat(t + b * beat + beat / 2, 0.9, fill && b === 3);
        band.hat(t + b * beat + beat / 4, 0.3);
        band.bass(t + b * beat, root, beat / 2 - 0.03); band.bass(t + b * beat + beat / 2, root + 12, beat / 2 - 0.03);
      }
    }
    if (style === 'upbeat') band.pad(t, ch, bar, 0.03, 2200);
    // Melodi: akor sesleri arasında küçük adımlarla gezen sekizlikler.
    for (let i = 0; i < 8; i++) {
      if (i % 2 === 1 && rng() < 0.3) continue;
      last = Math.max(0, Math.min(3, last + Math.floor(rng() * 3) - 1));
      const m = ch[last] + 12 + (rng() < 0.12 ? 12 : 0);
      band.marimba(t + i * beat / 2, m, i % 4 === 0 ? 0.9 : 0.6);
      if (style === 'upbeat' && i % 2 === 0) band.lead(t + i * beat / 2, m, beat * 0.45, 0.7);
    }
  }
  const end = bars * bar, [root, ch] = prog[0];
  band.pad(end, [root, ...ch], Math.max(0.8, duration - end - 0.6), 0.055, 2600);
  ch.forEach((m, i) => band.bell(end + i * 0.12, m + 12, 0.6));
  if (style !== 'gentle') band.pizz(end, root, 1);
}
