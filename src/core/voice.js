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

const QUANTUM = 128, GROUP = 14; // WebAudio'nun işlem adımı (örnek) · bir ön render parçasındaki harf sayısı
const ready = new WeakMap();     // bağlam → Map(replik → AudioBuffer ya da null)

/**
 * Sentetik replikleri filmin grafiğinden önce, kısa parçalar hâlinde ayrı bağlamlarda render eder (renderAudio çağırır). Her harf dört
 * düğümdür ve düğümler bütün film boyunca işlenir: binlerce harf tek grafikte harf × süre kadar iş demektir. Parça parça işin
 * büyüklüğü yalnız harf sayısıyla artar. Parçalar 128 örneklik adıma hizalanır: örnekler tek grafiktekiyle (son bit dışında) aynıdır.
 */
export async function bakeSpeech(ctx, lines, { silent = false } = {}) {
  const sr = ctx.sampleRate, made = new Map(), jobs = [];
  for (const l of lines) {
    if (!l.notes) continue;
    if (silent) { made.set(l, null); continue; } // ölçüm: konuşma kanalı kapalı
    const from = Math.floor((l.start * sr) / QUANTUM) * QUANTUM, len = Math.ceil((l.end + 0.2) * sr) - from, out = { at: from / sr, data: new Float32Array(len), from, parts: [] };
    made.set(l, out);
    for (let i = 0; i < l.notes.length; i += GROUP) jobs.push({ l, out, i, notes: l.notes.slice(i, i + GROUP) });
  }
  const work = async () => {
    for (let j; (j = jobs.shift());) {
      const a = Math.floor((j.notes[0].t * sr) / QUANTUM) * QUANTUM, z = j.notes.at(-1), n = Math.ceil((z.t + z.dur + 0.03) * sr) - a, C = new OfflineAudioContext(1, n, sr);
      j.l.play(C, C.destination, j.notes, a / sr);
      j.out.parts.push({ i: j.i, a, d: (await C.startRendering()).getChannelData(0) });
    }
  };
  await Promise.all(Array.from({ length: 8 }, work));
  for (const [l, o] of made) if (o) {
    for (const { a, d } of o.parts.sort((p, q) => p.i - q.i)) for (let i = 0, k = a - o.from; i < d.length && k < o.data.length; i++, k++) o.data[k] += d[i];
    const buffer = ctx.createBuffer(1, o.data.length, sr); buffer.copyToChannel(o.data, 0); made.set(l, { at: o.at, buffer });
  }
  ready.set(ctx, made);
}

const VOWELS = 'aeıioöuüAEIİOÖUÜ';

export function speech(text, { at = 0, pitch = 320, rate = 13, wave = 'triangle', gain = 0.22, spread = 7, formant: body = 1 } = {}) {
  const step = 1 / rate;
  // Kalın sesin sözü taşıyan üst sesleri (300 Hz – 4 kHz) bu dalga biçimlerinde çok zayıftır: perde indikçe ünlü bandı açılır, ham ton kısılır.
  const chest = Math.min(1, Math.max(0, (250 - pitch) / 130)), lift = Math.pow(10, (12 * chest) / 20), body0 = 0.35 * (1 - 0.35 * chest);
  const soft = Math.pow(10, (-3 * Math.min(1, Math.max(0, (pitch - 450) / 350))) / 20); // çok ince ses (kuş) kulağın en duyarlı bandına düşer: aynı kazançla ötekilerden 3 dB gür duyulur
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
    text, start: at, end, notes, voice: { pitch, formant: body },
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
      const done = ready.get(ctx);
      if (!done?.has(this)) return this.play(ctx, dest, notes);
      const b = done.get(this);
      if (!b) return;
      const s = ctx.createBufferSource(); s.buffer = b.buffer; s.connect(dest); s.start(b.at);
    },
    /** list'teki harfleri bağlama yazar; from: bağlamın başladığı an (sn). */
    play(ctx, dest, list, from = 0) {
      for (const n0 of list) {
        const n = from ? { ...n0, t: n0.t - from } : n0, o = ctx.createOscillator();
        o.type = wave;
        o.frequency.setValueAtTime(n.f * 1.04, n.t);
        o.frequency.exponentialRampToValueAtTime(n.f * 0.97, n.t + n.dur);
        const formant = ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.value = (n.vowel ? 1100 + (n.semis + spread / 2) * 160 : 2200) * body;
        formant.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, n.t);
        g.gain.linearRampToValueAtTime(gain * lift * soft * (n.vowel ? 1 : 0.6), n.t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, n.t + n.dur);
        const dry = ctx.createGain();
        dry.gain.value = body0 / lift; // formantın altına biraz ham ton: daha "oyuncak" bir ses
        o.connect(formant).connect(g).connect(dest);
        o.connect(dry).connect(g);
        o.start(n.t);
        o.stop(n.t + n.dur + 0.02);
      }
    },
  };
}

/**
 * Kaydın perdesini ve hızını değiştirir (tek kanal). pitch: yarım ses (+4: yetişkin kaydından çocuk sesi; tını da birlikte
 * incelir) · tempo: hız çarpanı (1,1 = yüzde 10 hızlı). Süre yalnızca tempo'ya bağlıdır: çıktı uzunluğu = girdi / tempo.
 * Yöntem: dalga biçimine göre hizalanan örtüşmeli pencerelerle (WSOLA) süre uzatılır, sonra yeniden örneklenir. Rastgelelik
 * ve durum yoktur: aynı girdi aynı örnekleri verir.
 */
export function shiftVoice(x, sampleRate, { pitch = 0, tempo = 1 } = {}) {
  if (!pitch && tempo === 1) return Float32Array.from(x);
  const ratio = Math.pow(2, pitch / 12), stretch = ratio / tempo, outLen = Math.max(1, Math.round(x.length / tempo));
  let y = x;
  if (Math.abs(stretch - 1) > 1e-6) {
    const hop = Math.round(sampleRate * 0.014), win = hop * 2, seek = Math.round(sampleRate * 0.009), len = Math.ceil(x.length * stretch) + win;
    const w = new Float32Array(win); for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);
    const at = (i) => (i >= 0 && i < x.length ? x[i] : 0);
    y = new Float32Array(len + win);
    let prev = 0;
    for (let f = 0; f * hop < len; f++) {
      const aim = Math.round((f * hop) / stretch);
      let pos = aim;
      if (f) { // önceki pencerenin doğal devamına en çok benzeyen yeri bul (önce seyrek, sonra ince arama)
        const ref = prev + hop;
        const score = (p, step) => { let c = 0, e = 1e-9; for (let i = 0; i < hop; i += step) { const v = at(p + i); c += v * at(ref + i); e += v * v; } return c / Math.sqrt(e); };
        let best = -Infinity;
        for (let d = -seek; d <= seek; d += 6) { const s = score(aim + d, 6); if (s > best) { best = s; pos = aim + d; } }
        const mid = pos; best = -Infinity;
        for (let d = -6; d <= 6; d++) { const s = score(mid + d, 2); if (s > best) { best = s; pos = mid + d; } }
      }
      for (let i = 0; i < win; i++) y[f * hop + i] += at(pos + i) * (f || i >= hop ? w[i] : 1);
      prev = pos;
    }
  }
  const out = new Float32Array(outLen), get = (i) => (i >= 0 && i < y.length ? y[i] : 0);
  for (let i = 0; i < outLen; i++) { // Catmull–Rom ara değerleme
    const p = i * ratio, k = Math.floor(p), u = p - k, a = get(k - 1), b = get(k), c = get(k + 1), d = get(k + 2);
    out[i] = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  }
  return out;
}

/**
 * Kayıtlı replik: speech() ile aynı arayüz, ama ses bir dosyadan gelir.
 * env: kaydın 60 Hz ağız açıklığı zarfı (vithree voice komutu üretir), lead: kaydın başındaki sessizlik (sn).
 * pitch (yarım ses) ve tempo (çarpan) kaydı işler: bkz. shiftVoice; replik süresi ve ağız zarfı tempo'ya uyar.
 */
export function recorded(text, { at = 0, duration, env, lead = 0, file, gain = 1, pitch = 0, tempo = 1 }) {
  return {
    text, start: at, end: at + duration / tempo, file,
    mouth(time) {
      const x = (time - at) * 60 * tempo;
      if (x < 0 || x >= env.length - 1) return 0;
      const i = Math.floor(x), v = env[i] + (env[i + 1] - env[i]) * (x - i);
      return Math.min(1, v * 1.25);
    },
    render(ctx, dest, buffer) {
      if (!buffer) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g).connect(dest);
      if (!pitch && tempo === 1) { src.buffer = buffer; src.start(at, lead, duration + 0.15); return; }
      const sr = buffer.sampleRate, a = Math.floor(lead * sr), b = Math.min(buffer.length, Math.ceil((lead + duration + 0.15) * sr)), mono = new Float32Array(Math.max(1, b - a));
      for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = a; i < b; i++) mono[i - a] += d[i] / buffer.numberOfChannels; }
      const y = shiftVoice(mono, sr, { pitch, tempo }), out = ctx.createBuffer(1, y.length, sr);
      out.copyToChannel(y, 0);
      src.buffer = out; src.start(at);
    },
  };
}
