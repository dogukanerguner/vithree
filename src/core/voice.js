// Koddan konuşma: "animalese" tarzı sentetik ses. Her harf kısa bir ses damlasıdır;
// perde harfe göre değişir. Zamanlama önceden bilindiği için dudak senkronu ses analizi
// gerektirmez: speech() ağız açıklığını veren saf bir mouth(t) fonksiyonu döndürür.
//
//   const line = speech('Hello there!', { at: 2.5, pitch: 420 });
//   line.render(audioCtx, destination);   // audio() içinde
//   face.mouth = line.mouth(ctx.time);    // render() içinde
//
// Tını: pitch (temel perde), wave (dalga biçimi), spread (harfler arası perde aralığı, yarım ses) ve
// formant (ünlü bandının çarpanı: 1'in altı daha iri, üstü daha ufak bir gövde gibi duyulur).

const VOWELS = 'aeıioöuüAEIİOÖUÜ';

export function speech(text, { at = 0, pitch = 320, rate = 13, wave = 'triangle', gain = 0.22, spread = 7, formant: body = 1 } = {}) {
  const step = 1 / rate;
  const notes = [], marks = [];
  const trimmed = text.trimEnd();
  let t = at;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') { marks.push([t, 0]); t += step * 0.6; continue; }
    if ('.,!?…'.includes(ch)) { marks.push([t, 0]); t += step * (ch === ',' ? 1.2 : 1.6); continue; }
    const vowel = VOWELS.includes(ch);
    const semis = ((ch.toLowerCase().charCodeAt(0) * 7) % spread) - spread / 2;
    const bend = trimmed.endsWith('?') ? (i / text.length) * 4 : trimmed.endsWith('!') ? 2 - (i / text.length) * 2 : 0;
    notes.push({ t, f: pitch * Math.pow(2, (semis + bend) / 12), dur: step * (vowel ? 1.05 : 0.8), vowel, semis });
    marks.push([t, vowel ? 1 : 0.35]);
    t += step;
  }
  marks.push([t, 0]);
  const end = t;

  return {
    text, start: at, end,
    /** Ağız açıklığı ∈ [0, 1]. */
    mouth(time) {
      if (time < at || time > end) return 0;
      let open = 0;
      for (const [mt, v] of marks) {
        const d = time - mt;
        if (d >= 0 && d < step) open = Math.max(open, v * Math.pow(1 - d / step, 0.6));
      }
      return open;
    },
    /** Sesi bir (Offline)AudioContext'e yazar. */
    render(ctx, dest) {
      for (const n of notes) {
        const o = ctx.createOscillator();
        o.type = wave;
        o.frequency.setValueAtTime(n.f * 1.04, n.t);
        o.frequency.exponentialRampToValueAtTime(n.f * 0.97, n.t + n.dur);
        const formant = ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.value = (n.vowel ? 1100 + (n.semis + spread / 2) * 160 : 2200) * body;
        formant.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, n.t);
        g.gain.linearRampToValueAtTime(gain * (n.vowel ? 1 : 0.6), n.t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, n.t + n.dur);
        const dry = ctx.createGain();
        dry.gain.value = 0.35; // formantın altına biraz ham ton: daha "oyuncak" bir ses
        o.connect(formant).connect(g).connect(dest);
        o.connect(dry).connect(g);
        o.start(n.t);
        o.stop(n.t + n.dur + 0.02);
      }
    },
  };
}

/**
 * Kayıtlı replik: speech() ile aynı arayüz, ama ses bir dosyadan gelir.
 * env: kaydın 60 Hz ağız açıklığı zarfı (vithree voice komutu üretir), lead: kaydın başındaki sessizlik (sn).
 */
export function recorded(text, { at = 0, duration, env, lead = 0, file, gain = 1 }) {
  return {
    text, start: at, end: at + duration, file,
    mouth(time) {
      const x = (time - at) * 60;
      if (x < 0 || x >= env.length - 1) return 0;
      const i = Math.floor(x), v = env[i] + (env[i + 1] - env[i]) * (x - i);
      return Math.min(1, v * 1.25);
    },
    render(ctx, dest, buffer) {
      if (!buffer) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer;
      g.gain.value = gain;
      src.connect(g).connect(dest);
      src.start(at, lead, duration + 0.15);
    },
  };
}
