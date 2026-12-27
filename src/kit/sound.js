// Hazır enstrümanlar, ses efektleri ve otomatik film müziği. Hepsi WebAudio ile sentezlenir.
//   const band = createBand(ctx);            // audio(ctx) içinde
//   band.marimba(t, 72); band.sfx.boing(t);  // tek tek çal
//   autoScore(band, { style: 'playful', bpm: 112, duration });   // ya da müziği kite bırak
//   band.sfx.bark(t); band.sfx.meow(t, 1.2);                     // hayvan sesleri de sentezdir
//
// Sinyal yolu:
//   enstrümanlar ─► music (düzey) ─┐
//   bas, ped ─► sc (kick'le çöker) ┤─► glue (hafif sıkıştırma) ─► musicLevel (replikte kısılır) ─► konuşma bandı çukuru ─┐
//   davullar ─► drums ─────────────┘                               ▲ dosyadan müzik de buraya girer                    │
//   replikler ─► voice ─► alt kesim + sıkıştırma ───────────────────────────────────────────────────────────────────────┤─► master
//   efektler ─► sfx ────────────────────────────────────────────────────────────────────────────────────────────────────┘
//   master ─► 30 Hz alt kesim ─► eğim EQ ─► 200 Hz üstünü genişlet (altı mono) ─► sınırlayıcı ─► yumuşak kırpıcı ─► çıkış
//
// Rastgelelik her zaman tohumludur (mulberry32): aynı grafik aynı örnekleri verir. Zamanlama ve vuruş şiddeti de
// tohumdan "insanlaştırılır"; Math.random yoktur.
import { mulberry32 } from 'vithree';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hashStr = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

const LONG = 60; // sn: bundan uzun filmin müziği ölçü ölçü yazılır (bkz. compose)
const SYNTH = 3.2; // sentetik sesin kayıtlı repliklerle aynı yükseklikte duyulması için (ölçülerek)

/**
 * Çıkış zinciri: eğim, genişletme, sınırlayıcı ve yumuşak kırpıcı. Döner: kanalların bağlandığı giriş düğümü.
 * Ayrı bir işlevdir çünkü paralel render'da (core/audio.js) kanallar kendi bağlamlarında zincirden önce üretilir, toplamları
 * son bir bağlamda bu zincirden geçer.
 */
function masterChain(ctx) {
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filt = (type, f, q = 1, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
  const comp = (threshold, knee, ratio, attack, release) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = threshold; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = attack; c.release.value = release; return c; };
  const shaper = (fn, oversample = '2x') => { const n = 2049, c = new Float32Array(n), w = ctx.createWaveShaper(); for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1); w.curve = c; w.oversample = oversample; return w; };
  // ── Çıkış zinciri ──
  // Yumuşak kırpıcı: 0,6'ya kadar doğrusal, üstü tanh ile 1'e yaklaşır. Girişi yarıya indirilir ki eğri ±2'ye kadar tanımlı olsun.
  const clip = shaper((x) => { const u = Math.abs(x) * 2; return Math.sign(x) * (u < 0.6 ? u : 0.6 + 0.4 * Math.tanh((u - 0.6) / 0.4)); }, '4x');
  clip.connect(ctx.destination);
  const limiter = comp(-10, 6, 12, 0.002, 0.11);
  limiter.connect(G(0.36, clip)); // 0,36 = 0,5 (kırpıcı girişi) × sınırlayıcının kendi telafi kazancının karşılığı
  // Genişletme: orta (L+R) olduğu gibi geçer, yan (L−R) 200 Hz'in üstünde büyütülür; altı tümüyle ortadadır (bas mono kalır).
  const merge = ctx.createChannelMerger(2), split = ctx.createChannelSplitter(2);
  const mid = G(0.5), side = G(0.5), sideHp = filt('highpass', 200, 0.707), sideHp2 = filt('highpass', 200, 0.707), sideOut = G(1.35);
  split.connect(mid, 0); split.connect(mid, 1); split.connect(side, 0); split.connect(G(-1, side), 1);
  side.connect(sideHp).connect(sideHp2).connect(sideOut);
  mid.connect(merge, 0, 0); sideOut.connect(merge, 0, 0); mid.connect(merge, 0, 1); sideOut.connect(G(-1)).connect(merge, 0, 1);
  merge.connect(limiter);
  // Eğim: alt ortadaki bulanıklığı biraz al, üste biraz hava ver. 30 Hz'in altı (DC dahil) atılır.
  const air = filt('highshelf', 6500, 1, 2.5), mud = filt('peaking', 260, 0.7, -2.5), rumble = filt('highpass', 30, 0.707);
  rumble.connect(mud).connect(air).connect(split);
  const master = G(0.6, rumble);
  master.channelCount = 2; master.channelCountMode = 'explicit'; // mono kaynaklar da iki kanala açılır: ayırıcı ikisini de bekler
  return master;
}

export function createBand(ctx, { seed = 404, reverb: wet = 0.4 } = {}) {
  const sr = ctx.sampleRate;
  const rng = mulberry32(seed);                              // kompozisyonların da kullandığı genel üreteç
  const vr = mulberry32((seed ^ 0x5f3759df) >>> 0);          // efekt çeşitlemesi: yinelenen efekt her seferinde biraz başka
  const vary = (amt) => 1 + (vr() * 2 - 1) * amt;
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filt = (type, f, q = 1, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
  const pan = (p, to) => { const n = ctx.createStereoPanner(); n.pan.value = clamp(p, -1, 1); if (to) n.connect(to); return n; };
  const comp = (threshold, knee, ratio, attack, release) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = threshold; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = attack; c.release.value = release; return c; };
  const shaper = (fn, oversample = '2x') => { const n = 2049, c = new Float32Array(n), w = ctx.createWaveShaper(); for (let i = 0; i < n; i++) c[i] = fn((i / (n - 1)) * 2 - 1); w.curve = c; w.oversample = oversample; return w; };
  // Yalnızca bir kanal (ölçüm ve paralel render; bkz. renderAudio): öteki kanalların toplayıcısı hiçbir yere bağlanmaz. Çıkışa ulaşmayan
  // düğümleri ses işleyici hiç çalıştırmaz: susturulmuş kanal sıfır katkı verir ve sıfır süre tutar.
  const stem = (name, to) => (!ctx.vithreeStem || ctx.vithreeStem === name ? G(1, to) : G(0));

  // ── Çıkış zinciri ── (bkz. masterChain)
  // Paralel render (ctx.vithreePre): bu bağlam yalnız bir kanalı, zincirden önceki hâliyle verir; zincir sonra, toplamın üstünde kurulur.
  let master;
  if (ctx.vithreePre) { master = G(1, ctx.destination); master.channelCount = 2; master.channelCountMode = 'explicit'; ctx.vithreePre.bands = (ctx.vithreePre.bands ?? 0) + 1; ctx.vithreePre.finish = masterChain; }
  else master = masterChain(ctx);

  // ── Kanallar ──
  // Müzik: replik sırasında hem genel düzey hem de konuşma bandı (1–3 kHz) geri çekilir; müzik "dolu" kalır ama söze yer açar.
  const speechDip = filt('peaking', 1700, 0.7, 0);
  speechDip.connect(stem('music', master));
  const musicLevel = G(1, speechDip);                          // diyalog sırasında kısılır; dosyadan müzik de buraya bağlanır
  const glue = comp(-24, 14, 2.2, 0.03, 0.25);
  const tone = filt('lowpass', 20000, 0.5);                    // tarzın genel rengi (lofi: koyu); normalde açık
  const eqLow = filt('peaking', 210, 0.55, 0), eqHigh = filt('highshelf', 2600, 0.7, 0); // tarzın dengesi: alt orta ve üst (bkz. STYLES.eq)
  const score = G(1, musicLevel);                              // yalnızca üretilen müzik (salonuyla birlikte): müzik listesinde dosyaya yer açarken kısılır
  tone.connect(eqLow).connect(eqHigh).connect(glue); const even = G(1, score); glue.connect(G(0.8, even));     // even: tarzın yükseklik eşitlemesi (bkz. STYLES.db); salonu da kapsar
  const trim = G(1, tone);                                     // tarzlar aynı `level` ile aynı yükseklikte duyulsun (autoScore ayarlar)
  const music = G(1, trim);
  const sc = G(1, music);                                      // kick ile çöken kanal: bas ve pedler
  const drums = G(0.9, trim);
  const low = G(1, sc);                                        // bas: tek kanal, ortada
  const drive = shaper((x) => Math.tanh(1.8 * x) / Math.tanh(1.8));
  const bassIn = G(1); bassIn.connect(drive); drive.connect(G(0.8, low)); // hafif doyma: küçük hoparlörde de duyulan armonikler

  // Replikler: alt kesim ve hafif sıkıştırma. Sentetik ses de kayıt da buradan geçer.
  const voice = G(1), synthLow = filt('peaking', 220, 0.8, -4.5), synthMid = filt('peaking', 1300, 0.6, 3), synth = G(SYNTH, synthLow);                // synth: sentetik replikler; kısa damlalardan oluştukları için kayıtlardan alçak kalırlar, burada eşitlenir
  const voiceComp = comp(-26, 10, 3, 0.004, 0.14);
  synthLow.connect(synthMid).connect(voice); // sentetik sesin temel tonu (özellikle anlatıcı, 225 Hz) alt ortayı doldurup miksi boğuyordu: orası hafifçe kısılır, sözün anlaşıldığı bant (1–2 kHz) o kadar açılır
  voice.connect(filt('highpass', 95, 0.707)).connect(voiceComp); voiceComp.connect(G(0.62, stem('voice', master)));
  // Efektler: kuru ve yankılı yolların ikisi de sfx düzeyinden geçer.
  const sfxDuck = G(1, stem('sfx', master)), sfxBus = G(1, sfxDuck); // sfxDuck: söz sırasında efektler biraz geri çekilir (bkz. duckSfx)
  const fxDry = G(1, sfxBus);
  let impactHall = null;
  const hits = stem('sfx', master);                            // impact: sfx düzeyinden bağımsız (eskiden olduğu gibi)

  // ── Gürültü ve yankı ──
  const noiseBuf = ctx.createBuffer(1, sr * 2, sr);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1; }
  // Metal: zil ve hi-hat'in hammaddesi. Altı uyumsuz kare dalga (808 oranları) ve biraz gürültü.
  const metalBuf = ctx.createBuffer(1, sr * 2, sr);
  { const d = metalBuf.getChannelData(0), fs = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 7.1), r = mulberry32(seed + 17);
    for (let i = 0; i < d.length; i++) { let s = 0; for (const f of fs) s += ((i * f) / sr) % 1 < 0.5 ? 1 : -1; d[i] = (s / 6) * 0.7 + (r() * 2 - 1) * 0.3; } }
  // Yankı: sönümü frekansa bağlı (tizler önce söner) gürültü + birkaç erken yansıma; iki kanal birbirinden bağımsız.
  const irLen = Math.floor(sr * 2.6), ir = ctx.createBuffer(2, irLen, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c), pre = Math.floor(sr * 0.012); let lp = 0;
    for (let i = pre; i < irLen; i++) { const t = (i - pre) / sr, k = 0.18 + 0.75 * Math.exp(-t * 2.2); lp += ((rng() * 2 - 1) - lp) * k; d[i] = lp * Math.exp(-t * 3.1) * Math.min(1, t / 0.02 + 0.15); }
    for (let k = 0; k < 7; k++) { const i = Math.floor(sr * (0.006 + rng() * 0.055)); d[i] += (rng() < 0.5 ? -1 : 1) * (0.5 - k * 0.05); }
  }
  const hall = (to) => { const cv = ctx.createConvolver(); cv.buffer = ir; cv.connect(filt('highpass', 280, 0.707)).connect(filt('lowpass', 8500, 0.5)).connect(G(wet, to)); return G(1, cv); };
  const rev = hall(even);             // müziğin salonu: müzikle birlikte kısılır
  const fxWet = hall(sfxBus);          // efektlerin salonu
  voice.connect(G(0.1, hall(stem('voice', master))));
  // Gecikme (tempo bilinince kurulur: bkz. setTempo): sol noktalı sekizlik, sağ dörtlük, çapraz yankılar.
  // Geri besleme döngüsü yoktur; yankılar art arda dizilmiş gecikmelerdir. Döngüde WebAudio düğümleri bağlanma sırasıyla değil bellek
  // adresine göre çeker: hangisi önce çekilirse döngü 128 örnek kayar, aynı film iki render'da iki başka ses verirdi (fark 0,017'ye kadar).
  const delayIn = G(1); let delayBuilt = false;
  const setTempo = (beat) => {
    if (delayBuilt) return; delayBuilt = true;
    const fb = 0.32, left = G(1, pan(-0.6, music)), right = G(1, pan(0.6, music)), tone2 = filt('bandpass', 1500, 0.5);
    left.connect(G(0.3, rev)); delayIn.connect(tone2);
    for (let n = 0, from = tone2; n < 8; n++) { // sekizinci yankı -72 dB'dedir
      const d = ctx.createDelay(2); d.delayTime.value = beat * (n % 2 ? 1 : 0.75);
      from.connect(d); d.connect(n % 2 ? right : left); d.connect(from = G(fb));
    }
  };

  const osc = (type, f, t, dur, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.start(t); o.stop(t + dur); return o; };
  const noise = (t, dur, buf = noiseBuf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(t, rng() * 1.5); s.stop(t + dur); return s; };
  const TOP = sr * 0.42;                // bunun üstündeki kısmi sesler hiç kurulmaz: duyulmaz, üstelik osilatörün sınırına dayanır
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  // Kanal şeridi: enstrümanın sahnedeki yeri (pan), salon ve gecikme payı.
  const strip = (dest, p = 0, r = 0, d = 0) => { const g = G(1), pn = pan(p, dest); g.connect(pn); if (r) pn.connect(G(r, rev)); if (d) g.connect(G(d, delayIn)); return g; };
  const S = {
    marimba: strip(music, -0.35, 0.28), bell: strip(music, 0, 0.6), pizz: strip(music, 0.05, 0.18), pluck: strip(music, 0.45, 0.3, 0.16), keys: strip(music, -0.35, 0.3),
    lead: strip(music, 0.08, 0.3, 0.22), synth: strip(music, 0.45, 0.2, 0.2), horn: strip(music, -0.1, 0.55), spic: strip(music, 0, 0.4), riser: strip(music, 0, 0.5),
    snare: strip(drums, 0.04, 0.16), clap: strip(drums, -0.08, 0.3), hat: strip(drums, 0.4, 0.05), shaker: strip(drums, -0.5, 0.08), rim: strip(drums, 0.32, 0.2), tom: strip(drums, -0.2, 0.25), boom: strip(drums, 0, 0.5), crash: strip(drums, -0.15, 0.4),
  };
  let fxGain = 1;                      // band.play'in verdiği çarpan: o çağrıda kurulan efektlere uygulanır
  const fx = (p = 0, send = 0) => { const g = G(fxGain), pn = pan(p, fxDry); g.connect(pn); if (send) pn.connect(G(send, fxWet)); return g; };
  // Lofi: klavyenin perdesi bant gibi hafifçe dalgalanır (derinlik sent; autoScore açar).
  let wobbles = 0, wowBuf = null; const wow = G(0); { const l = ctx.createOscillator(); l.frequency.value = 0.55; l.connect(wow); l.start(0); const l2 = ctx.createOscillator(); l2.frequency.value = 3.1; l2.connect(G(0.25, wow)); l2.start(0); }

  // Karplus–Strong: gürültüyle doldurulan bir gecikme hattı her turda biraz yumuşar; telli çalgının tınısı böyle doğar.
  // Tampon bir kez hesaplanır (perde × çeşit), çalarken perde düzeltmesi playbackRate ile yapılır.
  const strings = new Map();
  const stringBuf = (m, variant, soft) => {
    const key = `${m}:${variant}:${soft}`;
    if (strings.has(key)) return strings.get(key);
    const f = hz(m), N = Math.max(2, Math.round(sr / f)), b = soft ? 0.5 : 0.32, secs = clamp(2.4 - (m - 36) * 0.035, 0.5, 2.4);
    const g = Math.pow(0.001, 1 / (f * secs * (soft ? 0.7 : 1))), len = Math.floor(sr * secs), buf = ctx.createBuffer(1, len, sr), out = buf.getChannelData(0);
    const r = mulberry32((m * 7919 + variant * 104729 + (soft ? 31 : 0) + seed) >>> 0), d = new Float32Array(N);
    let lp = 0, mean = 0; const pick = soft ? 0.35 : 0.7;
    for (let i = 0; i < N; i++) { lp += ((r() * 2 - 1) - lp) * pick; d[i] = lp; mean += lp; }
    mean /= N; let pk = 0; for (let i = 0; i < N; i++) { d[i] -= mean; pk = Math.max(pk, Math.abs(d[i])); }
    for (let i = 0; i < N; i++) d[i] /= pk || 1;
    for (let i = 0, p = 0; i < len; i++) { const q = p + 1 === N ? 0 : p + 1, x = d[p]; out[i] = x; d[p] = g * ((1 - b) * x + b * d[q]); p = q; }
    const v = { buf, rate: (f * (N + b)) / sr };
    strings.set(key, v);
    return v;
  };
  let pluckTurn = 0;
  const string = (dest, t, m, vel, { soft = false, hold = 0, bright = 1, level = 0.3 } = {}) => {
    const { buf, rate } = stringBuf(m, pluckTurn++ % 2, soft), s = ctx.createBufferSource(), g = G(0);
    s.buffer = buf; s.playbackRate.value = rate; s.start(t);
    const f = filt('lowpass', clamp(hz(m) * (4 + vel * 9) * bright, 400, 16000), 0.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * vel, t + 0.002);
    if (hold) { g.gain.setValueAtTime(level * vel, t + hold); g.gain.setTargetAtTime(0, t + hold, 0.035); s.stop(t + hold + 0.3); } // el teli susturur
    s.connect(f).connect(g).connect(dest);
  };

  // Ped ve yaylılar: her nota için sola ve sağa açılmış, hafif akortsuz testere dalgaları; süzgeç yavaşça nefes alır.
  const ens = (dest, t, notes, dur, level, bright, { attack = Math.min(0.6, dur * 0.3), release = 0.6, vib = 0, det = 10, send = 0.7, octave = 0, ring = false } = {}) => {
    const g = G(0), end = t + dur;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.setValueAtTime(level, Math.max(end - 0.3, t + attack + 0.01));
    if (ring) g.gain.exponentialRampToValueAtTime(level * 0.07, end + release - 0.15); // ring: bırakılan tel gibi üstel söner; son 0,15 sn'de sıfıra iner (osilatör duyulur düzeyde durmaz)
    g.gain.linearRampToValueAtTime(0.0001, end + release);
    const lfo = vib ? osc('sine', 5.3, t, dur + release + 0.1) : null, lg = vib ? G(0) : null;
    if (vib) { lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(vib, t + Math.min(0.5, dur * 0.5)); lfo.connect(lg); }
    for (const side of [-1, 1]) {
      const f = filt('lowpass', bright, 0.6);
      f.frequency.setValueAtTime(bright * 0.75, t); f.frequency.linearRampToValueAtTime(bright * 1.12, t + dur * 0.45); f.frequency.linearRampToValueAtTime(bright * 0.85, end + release);
      for (const m of notes) for (const d of side < 0 ? [-det, det * 0.35] : [det * 0.9, -det * 0.3]) { const o = osc('sawtooth', hz(m + octave), t, dur + release + 0.1, d); if (vib) lg.connect(o.detune); o.connect(f); }
      const p = pan(side * 0.65, g); f.connect(p);
      const hi = filt('bandpass', clamp(bright * 3.2, 2500, 7000), 0.5); f.connect(G(0, p)); for (const m of notes.slice(-2)) osc('sawtooth', hz(m + octave + 12), t, dur + release + 0.1, side * det).connect(hi); hi.connect(G(0.3, p)); // üstte ince bir parlaklık
    }
    g.connect(dest); if (send) g.connect(G(send, rev));
  };

  // Hayvan sesi: perdesi ve ünlü bantları (formant) zaman içinde kayan tek bir "ses teli".
  //   freq / form: [[u, Hz], …] (u ∈ [0, 1] sesin içindeki konum) · breath: nefes gürültüsü · trem: [Hz, derinlik 0–1] · vib: [Hz, cent]
  // İkinci bir bant (form × f2) ağız boşluğunu, perdenin yavaş ve düzensiz oynaması canlı bir gırtlağı taklit eder.
  // Her çağrı tohumdan biraz farklıdır (perde, süre, bant): art arda havlamalar birbirinin kopyası olmaz.
  const curve = (param, pts, t, dur, k = 1) => { param.setValueAtTime(pts[0][1] * k, t); for (const [u, f] of pts.slice(1)) param.exponentialRampToValueAtTime(f * k, t + u * dur); };
  const cry = (t, dur0, { wave = 'sawtooth', freq, form, q = 3, f2 = 2.5, level = 0.3, attack = 0.01, release = 0.06, breath = 0, trem, vib, pitch: p0 = 1, wet: w = 0.25, onset = 0 }) => {
    const pitch = p0 * vary(0.035), dur = dur0 * vary(0.07), fk = Math.sqrt(pitch) * vary(0.05); // küçük hayvanın ağzı da küçüktür: bant perdeyle birlikte (daha az) kayar
    const out = G(0, fx((vr() - 0.5) * 0.16, w)), end = t + dur, lv = level * vary(0.1);
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(lv, t + attack);
    out.gain.setValueAtTime(lv, Math.max(t + attack, end - release)); out.gain.exponentialRampToValueAtTime(0.0001, end);
    let dest = out;
    if (trem) { const tg = G(1 - trem[1] / 2, out); osc('sine', trem[0] * vary(0.06), t, dur + 0.05).connect(G(trem[1] / 2, tg.gain)); dest = tg; }
    const o = osc(wave, freq[0][1] * pitch, t, dur + 0.05);
    curve(o.frequency, freq, t, dur, pitch);
    if (vib) osc('sine', vib[0], t, dur + 0.05).connect(G(vib[1], o.detune));
    if (dur > 0.12) noise(t, dur + 0.05).connect(filt('lowpass', 14, 0.5)).connect(G(260, o.detune)); // gırtlak titremesi (±~20 sent)
    if (!form) { o.connect(dest); return; }
    const f = filt('bandpass', form[0][1], q), g2 = filt('bandpass', form[0][1] * f2, q * 1.4);
    curve(f.frequency, form, t, dur, fk); curve(g2.frequency, form, t, dur, fk * f2);
    o.connect(f); o.connect(g2); o.connect(G(0.18, dest)); f.connect(dest); g2.connect(G(0.3, dest));
    if (breath) { const n = noise(t, dur + 0.05); n.connect(G(breath, f)); n.connect(G(breath * 0.5, g2)); }
    if (onset) { const ng = G(0, dest); env(ng, t, 0.002, onset, 0.035); noise(t, 0.06).connect(filt('bandpass', form[0][1] * 1.6 * fk, 0.8)).connect(ng); } // patlamalı başlangıç (hav'ın "h"si)
  };

  const band = {
    ctx, rng, buses: { master, music, drums, voice, sfx: sfxBus, musicLevel, reverb: rev, score, synth },
    /** Müziğin yazılması renderAudio'ya bırakılır mı: replik ve vuruş yerleri belli olunca yazılır (bkz. flush). */
    deferred: Array.isArray(ctx.vithreeFlush), pending: [], speech: [], cues: [...(ctx.vithreeCues ?? [])], pump: 0.5,
    setTempo,
    // ── Ezgi çalgıları ──
    /** Marimba: temel ses + hızla sönen iki üst kısmi (≈4× ve ≈9,2×) + tokmağın tıkı. */
    marimba(t, m, vel = 1) {
      const f = hz(m), dec = clamp(0.3 + 90 / f, 0.32, 0.75), g = G(0, S.marimba); env(g, t, 0.003, 0.2 * vel, dec);
      osc('sine', f, t, dec + 0.1).connect(g);
      const h = G(0, g); env(h, t, 0.002, 0.3, 0.1); if (f * 3.94 < TOP) osc('sine', f * 3.94, t, 0.15).connect(h);
      const h2 = G(0, g); env(h2, t, 0.001, 0.12 * vel, 0.035); if (f * 9.2 < TOP) osc('sine', f * 9.2, t, 0.06).connect(h2);
      const c = G(0, S.marimba); env(c, t, 0.001, 0.035 * vel * vel, 0.012); noise(t, 0.03).connect(filt('bandpass', 2400, 0.8)).connect(c);
    },
    /** Çan (glockenspiel): uyumsuz kısmiler ayrı ayrı söner; iki hafif akortsuz temel ses parıltı verir. Nota perdesine göre sahneye yayılır. */
    bell(t, m, vel = 1, dest = S.bell) {
      const f = hz(m), p = pan((((m * 5) % 12) / 11 - 0.5) * 0.9), g = G(0, p); p.connect(dest);
      env(g, t, 0.002, 0.1 * vel, 1.3);
      osc('sine', f, t, 1.5, -3).connect(G(0.55, g)); osc('sine', f, t, 1.5, 4).connect(G(0.55, g));
      const a = G(0, g); env(a, t, 0.002, 0.32, 0.8); if (f * 2.76 < TOP) osc('sine', f * 2.76, t, 0.9).connect(a);
      const b = G(0, g); env(b, t, 0.001, 0.14 * vel, 0.35); if (f * 5.4 < TOP) osc('sine', f * 5.4, t, 0.4).connect(b);
      const c = G(0, g); env(c, t, 0.001, 0.05 * vel, 0.12); if (f * 8.93 < TOP) osc('sine', f * 8.93, t, 0.15).connect(c);
    },
    /** Pizzicato: çekilen tel (Karplus–Strong) ve altında kısa bir gövde. */
    pizz(t, m, vel = 1) {
      string(S.pizz, t, m, vel, { soft: true, level: 0.42, hold: 0.32 });
      const g = G(0, S.pizz); env(g, t, 0.004, 0.2 * vel, 0.2); osc('sine', hz(m), t, 0.25).connect(g);
    },
    /** Çekilen tel: gitar/arp. hold (sn) verilirse tel o anda susturulur; bright tınıyı açar. */
    pluck(t, m, vel = 1, { hold = 0, bright = 1, soft = false } = {}) { string(S.pluck, t, m, vel, { hold, bright, soft, level: 0.34 }); },
    /** Elektrikli piyano (FM): vuruşla parlayıp yumuşayan gövde + kısa bir "çubuk" tınısı. */
    keys(t, m, dur, vel = 1) {
      const f = hz(m), g = G(0, S.keys), end = t + dur, len = dur + 0.5, tau = clamp(1.3 - (m - 48) * 0.015, 0.4, 1.3);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.17 * vel, t + 0.004); g.gain.setTargetAtTime(0.17 * vel * 0.25, t + 0.004, tau); g.gain.setTargetAtTime(0, end, 0.07);
      const c = osc('sine', f, t, len), mod = osc('sine', f, t, len), mi = G(0);
      mi.gain.setValueAtTime(f * (1 + 2.6 * vel), t); mi.gain.setTargetAtTime(f * 0.45, t, 0.3);
      mod.connect(mi).connect(c.frequency); 
      if (!band.late) { wow.connect(c.detune); wow.connect(mod.detune); } else if (wobbles) { // ölçü ölçü yazılan müzikte ortak osilatör sökülüp takılamaz (evresi kayar): aynı dalga her notaya bir tampondan verilir
        if (!wowBuf) { const R = 3000, W = 2 * Math.PI, d = (wowBuf = ctx.createBuffer(1, Math.ceil((ctx.length / sr) * R) + R, R)).getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.sin((W * 0.55 * i) / R) + 0.25 * Math.sin((W * 3.1 * i) / R); }
        const w = ctx.createBufferSource(), wg = G(wobbles); w.buffer = wowBuf; w.connect(wg); w.start(t, t, len); wg.connect(c.detune); wg.connect(mod.detune);
      }
      c.connect(g);
      const tg = G(0, g); env(tg, t, 0.001, 0.45 * vel, 0.09); const tc = osc('sine', f * 2, t, 0.1), tm = osc('sine', Math.min(f * 14, TOP), t, 0.1); tm.connect(G(f * 1.5, tc.frequency)); tc.connect(tg);
    },
    /** Solo ses: kare + testere, vuruşla açılıp oturan süzgeç ve gecikmeli vibrato. */
    lead(t, m, dur, vel = 1) {
      const g = G(0, S.lead), len = dur + 0.25, f0 = hz(m);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1 * vel, t + 0.012);
      g.gain.linearRampToValueAtTime(0.075 * vel, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.18);
      const f = filt('lowpass', 2400, 2); f.frequency.setValueAtTime(clamp(f0 * (6 + 6 * vel), 1200, 9000), t); f.frequency.setTargetAtTime(clamp(f0 * 4.2, 1000, 5600), t, 0.09);
      const a = osc('square', f0, t, len, -5), b = osc('sawtooth', f0, t, len, 6), c = osc('triangle', f0 * 2, t, len);
      if (dur > 0.25) { const l = osc('sine', 5.6, t, len), lg = G(0); lg.gain.setValueAtTime(0, t + 0.15); lg.gain.linearRampToValueAtTime(11, t + 0.4); l.connect(lg); for (const o of [a, b, c]) lg.connect(o.detune); }
      a.connect(G(0.45, f)); b.connect(G(0.5, f)); c.connect(G(0.5, f)); f.connect(g);
    },
    /** Synth teli: iki testere, hızla kapanan süzgeç. bright 0–1 süzgecin ne kadar açıldığıdır. */
    synth(t, m, dur, vel = 1, bright = 0.6) {
      const g = G(0, S.synth), f0 = hz(m), f = filt('lowpass', 800, 3);
      env(g, t, 0.003, 0.09 * vel, dur + 0.12);
      f.frequency.setValueAtTime(clamp(f0 * (3 + 14 * bright * vel), 500, 12000), t); f.frequency.setTargetAtTime(clamp(f0 * 1.5, 300, 3000), t, 0.03 + dur * 0.25);
      osc('sawtooth', f0, t, dur + 0.2, -7).connect(f); osc('sawtooth', f0, t, dur + 0.2, 7).connect(f); osc('square', f0 / 2, t, dur + 0.2).connect(G(0.3, f)); f.connect(g);
    },
    /** Korno/bakır: süzgeci yavaşça açılan iki testere; uzun, geniş notalar için. */
    horn(t, m, dur, vel = 1) {
      const g = G(0, S.horn), f0 = hz(m), len = dur + 0.5, f = filt('lowpass', 300, 0.8);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * vel, t + 0.09); g.gain.setValueAtTime(0.11 * vel, t + Math.max(0.1, dur - 0.1)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.35);
      f.frequency.setValueAtTime(f0 * 1.2, t); f.frequency.linearRampToValueAtTime(clamp(f0 * (2.5 + 4 * vel), 500, 3600), t + Math.min(0.3, dur * 0.5)); f.frequency.linearRampToValueAtTime(f0 * 2.2, t + dur + 0.3);
      const a = osc('sawtooth', f0, t, len, -6), b = osc('sawtooth', f0, t, len, 5), l = osc('sine', 4.8, t, len), lg = G(0);
      lg.gain.setValueAtTime(0, t + 0.2); lg.gain.linearRampToValueAtTime(8, t + 0.6); l.connect(lg); lg.connect(a.detune); lg.connect(b.detune);
      a.connect(f); b.connect(f); f.connect(g);
    },
    /** Spiccato yaylı: yaydan seken kısa nota. Tizler solda, peslerin yeri sağda (orkestra oturuşu). */
    spic(t, m, vel = 1) {
      const p = pan(clamp((64 - m) / 28, -0.6, 0.6)), g = G(0, p), f0 = hz(m), f = filt('lowpass', clamp(f0 * (4 + 6 * vel), 800, 8000), 0.8);
      p.connect(S.spic);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.014); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      for (const d of [-9, 0, 8]) osc('sawtooth', f0, t, 0.3, d).connect(f);
      const n = G(0, g); env(n, t, 0.004, 0.25, 0.04); noise(t, 0.06).connect(filt('bandpass', 2600, 0.7)).connect(n); // yayın hışırtısı
      f.connect(g);
    },
    /** Bas: süzgeçli testere + sinüs; tek kanal, kick ile çöker. */
    bass(t, m, dur, vel = 1) {
      const f = filt('lowpass', 700, 2.5); f.frequency.setValueAtTime(1700, t); f.frequency.exponentialRampToValueAtTime(420, t + Math.max(0.05, dur));
      const g = G(0, bassIn); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.24 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.075 * vel, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.025);
      osc('sawtooth', hz(m), t, dur + 0.05).connect(f); osc('sine', hz(m), t, dur + 0.05).connect(G(0.55, g)); f.connect(g);
    },
    /** Alt bas: sinüs ve çok az ikinci armonik. glide (yarım ses) verilirse nota oradan kayarak gelir; release: sönme süresi (sn). */
    sub(t, m, dur, vel = 1, glide = 0, release = 0.06) {
      const g = G(0, bassIn), len = dur + release + 0.06, o = osc('sine', hz(m), t, len);
      if (glide) { o.frequency.setValueAtTime(hz(m + glide), t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.07); }
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1 * vel, t + 0.012); g.gain.setValueAtTime(0.1 * vel, t + Math.max(0.02, dur - 0.03)); g.gain.linearRampToValueAtTime(0.0001, t + dur + release);
      o.connect(g); osc('triangle', hz(m) * 2, t, len).connect(G(0.18, g));
    },
    /** Ped: notes'taki her nota için geniş, akortsuz testereler. level nota başına düzey, bright süzgecin açıklığı (Hz). */
    pad(t, notes, dur, level = 0.045, bright = 1600, opts) { ens(sc, t, notes, dur, level * 0.62, bright, opts); },
    /** Yaylı grubu: vibratolu, yavaş girişli ped. */
    strings(t, notes, dur, level = 0.04, bright = 1800, opts) { ens(music, t, notes, dur, level * 0.62, bright, { attack: Math.min(0.35, dur * 0.4), vib: 7, det: 7, send: 0.6, ...opts }); },
    // ── Davullar ──
    /** Kick: perdesi düşen gövde + kısa tık. tone: 'punch' | 'soft' | 'deep'. Bas ve pedleri de bir an çökertir (band.pump derinliği). */
    kick(t, vel = 1, tone = 'punch') {
      const [f0, f1, dec, clk] = tone === 'soft' ? [105, 46, 0.26, 0.05] : tone === 'deep' ? [130, 40, 0.5, 0.1] : [165, 47, 0.28, 0.3];
      const o = osc('sine', f0, t, dec + 0.15); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.1);
      const g = G(0, drums); env(g, t, 0.002, 0.8 * vel, dec); o.connect(g);
      const c = G(0, drums); env(c, t, 0.0005, clk * vel, 0.012); noise(t, 0.03).connect(filt('bandpass', 3200, 0.7)).connect(c);
      if (band.pump > 0) { sc.gain.setTargetAtTime(1 - band.pump * Math.min(1, vel), Math.max(0, t - 0.006), 0.004); sc.gain.setTargetAtTime(1, t + 0.035, 0.075); }
    },
    hat(t, vel = 1, open = false) {
      const g = G(0, S.hat); env(g, t, 0.001, 0.32 * vel, open ? 0.3 : 0.04 + 0.025 * vel);
      noise(t, open ? 0.4 : 0.12, metalBuf).connect(filt('highpass', 6400, 0.8)).connect(filt('peaking', 10000, 1.2, 4)).connect(g);
    },
    clap(t, vel = 1) {
      const g = G(0, S.clap); g.gain.setValueAtTime(0.0001, t);
      let dt = 0; for (const v of [0.45, 0.35, 0.55]) { g.gain.linearRampToValueAtTime(v * vel, t + dt + 0.001); g.gain.exponentialRampToValueAtTime(0.05 * vel, t + dt + 0.009); dt += 0.009 + rng() * 0.004; }
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.2);
      noise(t, 0.35).connect(filt('bandpass', 1500, 0.9)).connect(filt('highpass', 650, 0.7)).connect(g);
    },
    /** Trampet: iki kısa ton (kasnak) + bantlı gürültü (teller). */
    snare(t, vel = 1) {
      const g = G(0, S.snare); env(g, t, 0.001, 0.42 * vel, 0.15); noise(t, 0.22).connect(filt('highpass', 1400, 0.7)).connect(filt('lowpass', 9000, 0.6)).connect(g);
      const b = G(0, S.snare); env(b, t, 0.001, 0.3 * vel, 0.07);
      for (const [f, k] of [[190, 1], [333, 0.55]]) { const o = osc('triangle', f, t, 0.1); o.frequency.setValueAtTime(f * 1.35, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.025); o.connect(G(k, b)); }
    },
    shaker(t, vel = 1) { const t0 = Math.max(0, t - 0.012), g = G(0, S.shaker); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.2 * vel, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.062); noise(t0, 0.1).connect(filt('highpass', 5200, 0.9)).connect(g); },
    rim(t, vel = 1) { const g = G(0, S.rim); env(g, t, 0.0005, 0.22 * vel, 0.03); osc('triangle', 1720, t, 0.05).connect(g); osc('sine', 820, t, 0.05).connect(G(0.6, g)); noise(t, 0.02).connect(filt('highpass', 3000, 0.7)).connect(G(0.25, g)); },
    tom(t, m = 45, vel = 1) { const f = hz(m), o = osc('sine', f, t, 0.4); o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); const g = G(0, S.tom); env(g, t, 0.002, 0.5 * vel, 0.28); o.connect(g); const n = G(0, S.tom); env(n, t, 0.001, 0.08 * vel, 0.04); noise(t, 0.06).connect(filt('bandpass', 1800, 0.7)).connect(n); },
    /** Büyük davul (taiko/timpani arası): uzun, alçak gövde + derinin tokluğu. */
    boom(t, vel = 1) {
      const o = osc('sine', 82, t, 1.5); o.frequency.setValueAtTime(96, t); o.frequency.exponentialRampToValueAtTime(41, t + 0.5);
      const g = G(0, S.boom); env(g, t, 0.004, 0.8 * vel, 1.1); o.connect(g);
      const n = G(0, S.boom); env(n, t, 0.002, 0.5 * vel, 0.12); noise(t, 0.2).connect(filt('lowpass', 420, 0.7)).connect(n);
      const c = G(0, S.boom); env(c, t, 0.001, 0.12 * vel, 0.03); noise(t, 0.05).connect(filt('bandpass', 1500, 0.8)).connect(c);
    },
    crash(t, vel = 1) {
      const g = G(0, S.crash); env(g, t, 0.002, 0.2 * vel, 1.5);
      noise(t, 1.7, metalBuf).connect(filt('highpass', 4200, 0.6)).connect(g); noise(t, 1.7).connect(filt('bandpass', 7500, 0.5)).connect(G(0.5, g));
    },
    /** Yükseliş: t1'deki girişe doğru büyüyen, süzgeci açılan gürültü ve tırmanan bir ton. */
    riser(t0, t1, level = 0.12) {
      const d = t1 - t0, g = G(0, S.riser), f = filt('bandpass', 500, 1.6);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(level, t1 - 0.01); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.03);
      f.frequency.setValueAtTime(400, t0); f.frequency.exponentialRampToValueAtTime(6500, t1);
      noise(t0, d + 0.1).connect(f).connect(g);
      const o = osc('sawtooth', 220, t0, d + 0.05); o.frequency.setValueAtTime(196, t0); o.frequency.exponentialRampToValueAtTime(784, t1); o.connect(filt('lowpass', 1800, 1)).connect(G(0.12, g));
    },
    sfx: {
      /** Adım: topuğun tokluğu + tabanın sürtünmesi + kısa bir tık. */
      step(t, vel = 1) {
        const o = fx((vr() - 0.5) * 0.24, 0.06), k = vary(0.14), v = vel * vary(0.18);
        const b = G(0, o); env(b, t, 0.003, 0.2 * v, 0.07); const bo = osc('sine', 150 * k, t, 0.1); bo.frequency.setValueAtTime(150 * k, t); bo.frequency.exponentialRampToValueAtTime(72 * k, t + 0.06); bo.connect(b);
        const n = G(0, o); env(n, t, 0.002, 0.13 * v, 0.05 * vary(0.3)); noise(t, 0.12).connect(filt('bandpass', 460 * vary(0.25), 1.3)).connect(n);
        const c = G(0, o); env(c, t, 0.001, 0.05 * v, 0.012); noise(t, 0.03).connect(filt('bandpass', 2400 * vary(0.2), 0.8)).connect(c);
      },
      boing(t, f0 = 260, f1 = 640, dur = 0.34) {
        const k = vary(0.05), g = G(0, fx(0, 0.25)); env(g, t, 0.008, 0.2, dur);
        const lfo = osc('sine', 26 * vary(0.1), t, dur + 0.05), lg = G(18); lfo.connect(lg);
        for (const [mul, lv, type] of [[1, 1, 'sine'], [2, 0.22, 'sine'], [3.01, 0.08, 'triangle']]) { const o = osc(type, f0 * k * mul, t, dur + 0.05); o.frequency.setValueAtTime(f0 * k * mul, t); o.frequency.exponentialRampToValueAtTime(f1 * k * mul, t + dur); lg.connect(o.frequency); o.connect(G(lv, g)); }
        const c = G(0, g); env(c, t, 0.001, 0.25, 0.015); noise(t, 0.03).connect(filt('bandpass', 1200, 1)).connect(c);
      },
      thud(t, vel = 1) {
        const out = fx((vr() - 0.5) * 0.1, 0.1), k = vary(0.1), v = vel * vary(0.1);
        const o = osc('sine', 118 * k, t, 0.25); o.frequency.setValueAtTime(118 * k, t); o.frequency.exponentialRampToValueAtTime(50 * k, t + 0.12); const g = G(0, out); env(g, t, 0.002, 0.42 * v, 0.16); o.connect(g);
        const n = G(0, out); env(n, t, 0.001, 0.22 * v, 0.045); noise(t, 0.08).connect(filt('lowpass', 700 * vary(0.2), 0.7)).connect(n);
      },
      pop(t, f = 700, vel = 1) {
        const out = fx((vr() - 0.5) * 0.3, 0.25), k = vary(0.04);
        const o = osc('sine', f * k, t, 0.12); o.frequency.setValueAtTime(f * k * 0.5, t); o.frequency.exponentialRampToValueAtTime(f * k * 1.6, t + 0.05); const g = G(0, out); env(g, t, 0.002, 0.25 * vel, 0.08); o.connect(g);
        const n = G(0, out); env(n, t, 0.0005, 0.09 * vel, 0.014); noise(t, 0.03).connect(filt('bandpass', f * 3 * k, 0.9)).connect(n); // dudak patlaması
      },
      /** El çırpma: davuldaki alkışın kuru ve yakın hali (müzik kanalından bağımsız). */
      clap(t, vel = 1) {
        const g = G(0, fx((vr() - 0.5) * 0.2, 0.2)); g.gain.setValueAtTime(0.0001, t);
        let dt = 0; for (const v of [0.5, 0.35, 0.6]) { g.gain.linearRampToValueAtTime(v * vel, t + dt + 0.001); g.gain.exponentialRampToValueAtTime(0.05 * vel, t + dt + 0.008); dt += 0.008 + vr() * 0.005; }
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.12);
        noise(t, 0.25).connect(filt('bandpass', 1350 * vary(0.12), 0.9)).connect(filt('highpass', 550, 0.7)).connect(g);
      },
      /** Hışırtı: t1'e doğru büyüyen iki katman (dar ve tiz bir süpürme + altında geniş bir hava), soldan sağa (ya da tersine) geçer. */
      whoosh(t0, t1, level = 0.3, f0 = 400, f1 = 5000) {
        const d = Math.max(0.05, t1 - t0), dir = vr() < 0.5 ? -1 : 1, pn = pan(0, G(fxGain, fxDry)), g = G(0, pn), k = vary(0.08), top = Math.max(t1 - 0.03, t0 + 0.01);
        pn.pan.setValueAtTime(-0.55 * dir, t0); pn.pan.linearRampToValueAtTime(0.55 * dir, t1 + 0.1); pn.connect(G(0.35, fxWet));
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(level, top); g.gain.setTargetAtTime(0, top, 0.04);
        const f = filt('bandpass', f0, 1.4); f.frequency.setValueAtTime(f0 * k, t0); f.frequency.exponentialRampToValueAtTime(f1 * k, t1);
        noise(t0, d + 0.3).connect(f).connect(g);
        const a = filt('lowpass', 300, 0.6); a.frequency.setValueAtTime(Math.min(f0, f1) * 0.6, t0); a.frequency.exponentialRampToValueAtTime(Math.max(f0, f1) * 0.45, t1);
        noise(t0, d + 0.3).connect(filt('highpass', 150, 0.7)).connect(a).connect(G(0.45, g));
      },
      slide(t0, t1, f0, f1, level = 0.12) {
        const g = G(0, fx((vr() - 0.5) * 0.1, 0.35)), len = t1 - t0 + 0.05, k = vary(0.03); f0 *= k; f1 *= k * vary(0.03);
        g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, t0 + 0.05); g.gain.setValueAtTime(level, Math.max(t0 + 0.05, t1 - 0.05)); g.gain.linearRampToValueAtTime(0.0001, t1 + 0.03);
        for (const [mul, lv] of [[1, 1], [2, 0.16], [3, 0.05]]) { const o = osc('sine', f0 * mul, t0, len); o.frequency.setValueAtTime(f0 * mul, t0); o.frequency.exponentialRampToValueAtTime(f1 * mul, t1); o.connect(G(lv, g)); }
      },
      /** Çarpma: alt gövde + orta bantta yumruk + kısa tık + koyu bir kuyruk ve havada asılı ince bir toz. */
      impact(t, level = 1) {
        const dry = pan((vr() - 0.5) * 0.08, G(fxGain, hits)), k = vary(0.08); dry.connect(G(((0.5 * wet) / 0.4) * fxGain, impactHall ??= hall(hits)));
        const o = osc('sine', 80, t, 1.6); o.frequency.setValueAtTime(92 * k, t); o.frequency.exponentialRampToValueAtTime(34 * k, t + 0.9);
        const g = G(0, dry); env(g, t, 0.004, 0.7 * level, 1.3); o.connect(g);
        const p = G(0, dry); env(p, t, 0.002, 0.5 * level, 0.11); noise(t, 0.2).connect(filt('bandpass', 380 * k, 0.6)).connect(p);
        const c = G(0, dry); env(c, t, 0.0005, 0.16 * level, 0.02); noise(t, 0.04).connect(filt('bandpass', 2600, 0.7)).connect(c);
        const r = G(0, dry); env(r, t, 0.01, 0.2 * level, 0.9); noise(t, 1.2).connect(filt('lowpass', 520, 0.6)).connect(r);
        const d = G(0, dry); env(d, t, 0.004, 0.05 * level, 0.8); noise(t, 1).connect(filt('bandpass', 5200, 0.5)).connect(d);
        band.cues.push(t);
      },
      // ── Hayvan sesleri: osilatör ve gürültüden. pitch: 1 orta boy; küçük hayvan için > 1, iri hayvan için < 1. ──
      bark(t, pitch = 1, vel = 1) { cry(t, 0.17, { freq: [[0, 300], [0.25, 520], [1, 235]], form: [[0, 900], [0.3, 1500], [1, 780]], q: 2.2, f2: 2.2, level: 0.62 * vel, attack: 0.008, release: 0.09, breath: 0.5, pitch, onset: 0.5 }); },
      meow(t, pitch = 1, vel = 1, dur = 0.75) { cry(t, dur, { freq: [[0, 470], [0.25, 760], [0.7, 690], [1, 450]], form: [[0, 700], [0.3, 2400], [0.75, 1500], [1, 750]], q: 4, f2: 1.9, level: 0.5 * vel, attack: 0.07, release: 0.2, vib: [6, 22], breath: 0.06, pitch }); },
      purr(t, dur = 2, pitch = 1, vel = 1) { cry(t, dur, { freq: [[0, 54], [1, 50]], form: [[0, 230], [1, 210]], q: 1, level: 0.34 * vel, attack: 0.25, release: 0.4, breath: 0.35, trem: [25, 0.95], pitch, wet: 0.1 }); },
      growl(t, dur = 1.2, pitch = 1, vel = 1) { cry(t, dur, { freq: [[0, 86], [0.3, 94], [1, 70]], form: [[0, 430], [1, 350]], q: 1.4, level: 0.42 * vel, attack: 0.12, release: 0.3, breath: 0.3, trem: [33, 0.8], pitch, wet: 0.15 }); },
      moo(t, pitch = 1, vel = 1, dur = 1.2) { cry(t, dur, { freq: [[0, 122], [0.2, 152], [0.8, 142], [1, 104]], form: [[0, 300], [0.25, 540], [1, 330]], q: 3, level: 0.55 * vel, attack: 0.12, release: 0.3, vib: [5, 14], breath: 0.08, pitch }); },
      oink(t, pitch = 1, vel = 1) { cry(t, 0.16, { wave: 'square', freq: [[0, 235], [1, 165]], form: [[0, 1150], [1, 820]], q: 5, f2: 2, level: 0.4 * vel, attack: 0.01, release: 0.07, breath: 0.8, trem: [68, 0.85], pitch }); },
      squeak(t, pitch = 1, vel = 1) { cry(t, 0.08, { wave: 'sine', freq: [[0, 2100], [0.4, 3300], [1, 2500]], level: 0.2 * vel, attack: 0.006, release: 0.04, pitch }); },
      baa(t, pitch = 1, vel = 1, dur = 0.85) { cry(t, dur, { freq: [[0, 400], [0.15, 445], [1, 355]], form: [[0, 1300], [1, 1080]], q: 3, f2: 2.1, level: 0.42 * vel, attack: 0.05, release: 0.2, trem: [11, 0.7], breath: 0.1, pitch }); },
      chirp(t, pitch = 1, vel = 1) { cry(t, 0.09, { wave: 'sine', freq: [[0, 2600], [1, 4300]], level: 0.16 * vel, attack: 0.006, release: 0.05, pitch }); },
      /** Çiğneme: art arda iki üç kıtırtı ve çenenin hafif tokluğu. */
      munch(t, vel = 1) {
        const out = fx((vr() - 0.5) * 0.12, 0.05), n = 2 + Math.floor(vr() * 2);
        for (let i = 0, dt = 0; i < n; i++) { const g = G(0, out); env(g, t + dt, 0.003, 0.34 * vel * vary(0.25) * (1 - i * 0.22), 0.045); noise(t + dt, 0.08).connect(filt('bandpass', 1250 * vary(0.3), 1.4)).connect(g); dt += 0.022 + vr() * 0.02; }
        const og = G(0, out); env(og, t, 0.003, 0.16 * vel, 0.05); osc('sine', 150 * vary(0.1), t, 0.08).connect(og);
      },
      /** Kapı açılır: kolun tıkı, dilin tokluğu, menteşenin kısa gıcırtısı. */
      door(t, vel = 1) {
        const out = fx((vr() - 0.5) * 0.2, 0.15), k = vary(0.08);
        const c = G(0, out); env(c, t, 0.001, 0.2 * vel, 0.02); noise(t, 0.04).connect(filt('bandpass', 2100 * k, 1.2)).connect(c);
        const b = G(0, out); env(b, t + 0.02, 0.003, 0.13 * vel, 0.05); osc('sine', 190 * k, t + 0.02, 0.09).connect(b);
        const g = G(0, out), o = osc('sawtooth', 280 * k, t + 0.12, 0.5); o.frequency.setValueAtTime(260 * k, t + 0.12); o.frequency.linearRampToValueAtTime(380 * k, t + 0.55);
        g.gain.setValueAtTime(0.0001, t + 0.12); g.gain.linearRampToValueAtTime(0.03 * vel, t + 0.24); g.gain.linearRampToValueAtTime(0.0001, t + 0.58); o.connect(filt('bandpass', 950 * k, 3)).connect(g);
      },
      /** Kapı kapanır: kanadın kasaya vuruşu ve dilin tıkı. */
      shut(t, vel = 1) {
        const out = fx((vr() - 0.5) * 0.2, 0.2), k = vary(0.08);
        const o = osc('sine', 96 * k, t, 0.22); o.frequency.setValueAtTime(104 * k, t); o.frequency.exponentialRampToValueAtTime(58 * k, t + 0.1); const g = G(0, out); env(g, t, 0.003, 0.34 * vel, 0.13); o.connect(g);
        const n = G(0, out); env(n, t, 0.001, 0.2 * vel, 0.05); noise(t, 0.09).connect(filt('lowpass', 900 * k, 0.7)).connect(n);
        const c = G(0, out); env(c, t + 0.05, 0.001, 0.14 * vel, 0.018); noise(t + 0.05, 0.04).connect(filt('bandpass', 2300 * k, 1.2)).connect(c);
      },
      /** Buzdolabı açılır: contanın bırakışı, ardından motorun kısa ve alçak uğultusu. */
      fridge(t, vel = 1) {
        const out = fx((vr() - 0.5) * 0.2, 0.08), k = vary(0.06);
        const n = G(0, out); env(n, t, 0.004, 0.16 * vel, 0.07); noise(t, 0.12).connect(filt('lowpass', 1100 * k, 0.8)).connect(n);
        const o = osc('sine', 130 * k, t, 0.12); o.frequency.setValueAtTime(130 * k, t); o.frequency.exponentialRampToValueAtTime(82 * k, t + 0.08); const b = G(0, out); env(b, t, 0.003, 0.16 * vel, 0.07); o.connect(b);
        const h = G(0, out); h.gain.setValueAtTime(0.0001, t + 0.1); h.gain.linearRampToValueAtTime(0.022 * vel, t + 0.35); h.gain.linearRampToValueAtTime(0.0001, t + 1.3); osc('triangle', 100, t + 0.1, 1.25).connect(filt('lowpass', 320, 0.7)).connect(h);
      },
      sparkle(t, n = 10, span = 0.8) { const out = fx(0, 0.6); for (let i = 0; i < n; i++) band.bell(t + (i / n) * span + rng() * 0.03, 84 + [0, 4, 7, 12, 16, 19][Math.floor(rng() * 6)], Math.max(0.12, 0.5 - i * 0.03), out); },
    },
    /**
     * Bir efekti adıyla çalar (senaryodaki "sfx"): type efektin adı ya da çözülmüş bir AudioBuffer · gain çarpan (1 = olduğu
     * gibi) · len süresi olan efektlerin uzunluğu · pitch hayvan sesinin perdesi · hi: küçük zıplayış.
     */
    play(type, t, { gain = 1, len, pitch = 1, hi = false } = {}) {
      const fxs = band.sfx, before = fxGain;
      fxGain = gain;
      try {
        if (typeof type !== 'string') { const s = ctx.createBufferSource(); s.buffer = type; s.connect(G(gain, fxDry)); s.start(Math.max(0, t)); return; }
        if (!fxs[type]) throw new Error(`sound: unknown effect "${type}" (known: ${Object.keys(fxs).join(', ')})`);
        if (type === 'step') fxs.step(t, 0.8);
        else if (type === 'purr' || type === 'growl') fxs[type](t, len, pitch);
        else if (type === 'meow' || type === 'moo' || type === 'baa') fxs[type](t, pitch, 1, len);
        else if (type === 'bark' || type === 'oink' || type === 'squeak' || type === 'chirp') fxs[type](t, pitch);
        else if (type === 'boing') fxs.boing(t, hi ? 420 : 260, hi ? 760 : 640, hi ? 0.2 : 0.34);
        else if (type === 'clap') fxs.clap(t, 0.8);
        else if (type === 'whoosh') fxs.whoosh(t, t + (len ?? 0.6), 0.25);
        else if (type === 'sparkle') fxs.sparkle(t, 8, 0.6);
        else if (type === 'slide') fxs.slide(t, t + (len ?? 1), 520, 260, 0.1);
        else if (type === 'impact') fxs.impact(t, 0.8);
        else fxs[type](t);
      } finally { fxGain = before; }
    },
    /**
     * Verilen aralıklarda (sn) müziği kısar: diyalog öne çıksın. to: müziğin replik altında kaldığı düzey (1 = dokunma).
     * Birbirine 1,6 sn'den yakın replikler tek aralık sayılır: arada bir saniyeden kısa süren yükseliş pompalama gibi duyulur. Müzik `to`
     * düzeyine iner; konuşma bandı (1–3 kHz) bunun üstüne yarısı kadar daha çekilir. Otomatik müzik de bu aralıklarda ezgiyi susturur.
     * Aralığın üçüncü öğesi konuşanın sesidir ({ pitch, formant }, bkz. speech): kalın sesin sözü taşıyan üst sesleri zayıftır ve daha
     * alçakta durur; o konuşurken müzik biraz daha iner, çukur derinleşir ve o banda kayar. Sesi bilinmeyen (kayıtlı) replik ortadadır.
     */
    duckMusic(ranges, to = 0.5) {
      const merged = [];
      for (const [a, b, v] of [...ranges].sort((x, y) => x[0] - y[0])) { const last = merged[merged.length - 1], deep = v?.pitch ? clamp((330 - v.pitch) / 200, 0, 1) : 0.3; if (last && a - last[1] < 1.6) { last[1] = Math.max(last[1], b); last[2] = Math.max(last[2], deep); } else merged.push([a, b, deep]); }
      band.speech.push(...merged);
      if (to >= 1 || ctx.vithreeBare) return;
      const depth = 20 * Math.log10(Math.max(0.02, to));
      for (const [a, b, deep] of merged) {
        const t0 = Math.max(0, a - 0.3);
        musicLevel.gain.setTargetAtTime(to * (1 - 0.3 * deep), t0, 0.09); musicLevel.gain.setTargetAtTime(1, b + 0.05, 0.22);
        speechDip.frequency.setTargetAtTime(1700 - 700 * deep, t0, 0.03); speechDip.gain.setTargetAtTime(depth * (0.5 + 0.6 * deep), t0, 0.09); speechDip.gain.setTargetAtTime(0, b + 0.05, 0.22);
      }
    },
    /** Efektleri verilen aralıklarda (replikler) kısar: aynı adımdaki havlama ya da adım sesi sözü örtmesin. Çarpma (impact) kısılmaz. */
    duckSfx(ranges, to = 0.5) { for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) { sfxDuck.gain.setTargetAtTime(to, Math.max(0, a - 0.05), 0.03); sfxDuck.gain.setTargetAtTime(1, b + 0.02, 0.08); } },
    /** Bekleyen müziği yazar. renderAudio, audio() döndükten sonra çağırır; elle kurulan bağlamlarda autoScore hemen yazar. */
    flush() { return band.pending.splice(0).map((o) => compose(band, o)); },
    /** Müziğin rengi: üst sınır (Hz) ve bant dalgalanması (sent). autoScore lofi için kullanır. */
    color(t, lp = 20000, wobble = 0, gain = 1, [low = 0, high = 0] = [], db = 0) { wobbles = wobble; const lv = Math.pow(10, db / 20); const t0 = Math.max(0, t - 0.05); eqLow.gain.setTargetAtTime(low, t0, 0.05); eqHigh.gain.setTargetAtTime(high, t0, 0.05); tone.frequency.setTargetAtTime(lp, t0, 0.08); wow.gain.setTargetAtTime(wobble, t0, 0.2); if (t0 === 0) even.gain.setValueAtTime(lv, 0); else even.gain.setTargetAtTime(lv, t0, 0.05); if (t0 === 0) trim.gain.setValueAtTime(gain, 0); else trim.gain.setTargetAtTime(gain, t0, 0.05); },
    /** Plak cızırtısı: seyrek çıtırtılar ve hafif bir hışırtı. */
    vinyl(t0, t1, level = 0.05) {
      if (ctx.vithreeBare) return;
      const buf = ctx.createBuffer(2, sr * 4, sr), r = mulberry32(seed + 99);
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let lp = 0; for (let i = 0; i < d.length; i++) { lp += ((r() * 2 - 1) - lp) * 0.25; d[i] += lp * 0.12; if (r() < 9 / sr) { const a = Math.pow(r(), 3) * (r() < 0.5 ? -1 : 1); for (let k = 0; k < 6 && i + k < d.length; k++) d[i + k] += a * Math.exp(-k * 0.9); } } }
      const s = ctx.createBufferSource(), g = G(0, music); s.buffer = buf; s.loop = true;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(level, t0 + 0.4); g.gain.setValueAtTime(level, Math.max(t0 + 0.4, t1 - 0.5)); g.gain.linearRampToValueAtTime(0, t1);
      s.connect(filt('highpass', 700, 0.7)).connect(g); s.start(t0); s.stop(t1 + 0.05);
    },
  };
  if (band.deferred) ctx.vithreeFlush.push(() => band.flush());
  return band;
}

// ───────────────────────── Armoni ─────────────────────────
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUAL = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], dim: [0, 3, 6], m7b5: [0, 3, 6, 10],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], 6: [0, 4, 7, 9], 9: [0, 4, 10, 14], m9: [0, 3, 10, 14], maj9: [0, 4, 11, 14],
};
const pcOf = (s) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? 11 : 0)) % 12;
const chords = new Map();
/** 'Am7', 'G/B', 'Fmaj7' → { sym, root, bass, iv: [yarım ses aralıkları], pcs: [perde sınıfları] }. */
function parseChord(sym) {
  if (chords.has(sym)) return chords.get(sym);
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(sym);
  if (!m || !QUAL[m[2]]) throw new Error(`sound: unknown chord "${sym}"`);
  const root = pcOf(m[1]), iv = QUAL[m[2]], c = { sym, root, bass: m[3] ? pcOf(m[3]) : root, iv, pcs: iv.map((i) => (root + i) % 12) };
  chords.set(sym, c);
  return c;
}
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
/** Akorun üstünde çalınabilecek perde sınıfları: tonun dizisi; akorun dizide olmayan sesi komşusunun yerine geçer. */
function chordScale(ch, key, mode) {
  const sc = new Set(SCALE[mode].map((d) => (d + key) % 12));
  ch.iv.forEach((iv, i) => {
    const p = ch.pcs[i];
    if (sc.has(p)) return;
    const raised = iv % 12 === 4 || iv % 12 === 11, gone = (p + (raised ? 11 : 1)) % 12; // yükseltilmiş ses alt komşusunun, alçaltılmış ses üst komşusunun yerini alır
    if (!ch.pcs.includes(gone)) sc.delete(gone);
    sc.add(p);
  });
  return sc;
}
/** Ses yürütme: akorun seslerini [lo, hi] aralığına, bir önceki dizilişe en az hareketle yerleştirir. */
function voicing(ch, prev, lo = 53, hi = 72) {
  const opts = ch.pcs.slice(0, 4).map((p) => { const o = []; for (let m = lo; m <= hi; m++) if (m % 12 === p) o.push(m); return o; });
  let best = null, bestCost = Infinity;
  const walk = (i, acc) => {
    if (i === opts.length) {
      const v = [...acc].sort((a, b) => a - b); let cost = 0;
      if (prev) for (const n of v) cost += Math.min(...prev.map((p) => Math.abs(p - n)));
      else cost += Math.abs(v[0] - (lo + 4)) * 0.5;
      const span = v[v.length - 1] - v[0];
      cost += Math.max(0, span - 12) * 1.5 + Math.max(0, 5 - span) * 2;
      for (let k = 1; k < v.length; k++) if (v[k] - v[k - 1] < 2) cost += 3; // küçük ikili: bulanık
      if (cost < bestCost) { bestCost = cost; best = v; }
      return;
    }
    for (const m of opts[i]) walk(i + 1, [...acc, m]);
  };
  walk(0, []);
  return best;
}
const inRange = (pc, lo) => lo + ((((pc - lo) % 12) + 12) % 12); // perde sınıfının lo'dan başlayan oktavdaki notası

// ───────────────────────── Tarzlar ─────────────────────────
// A ve B: dört ölçülük akor yürüyüşleri (ölçüde iki akor: 'Dm7 G7'); cad: son ölçünün akoru; end: kapanış akoru.
// rh: ezginin ritim kalıpları ([16'lık konum, uzunluk]); swing: 0,5 düz, 0,6 belirgin sallantı (su: sallanan birim, 16'lık ya da 8'lik).
// db: ölçülen yükseklik farkı (30 sn, 112 vuruş; hepsi -22,4 LUFS çevresinde: scripts/audio-report.mjs --styles).
// trim: tarzlar aynı `level` ile aynı yükseklikte duyulsun diye ölçülerek bulunmuş düzeltme.
const RH = {
  bounce: [[[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]], [[0, 3], [3, 3], [6, 2], [8, 4], [12, 2], [14, 2]], [[0, 4], [4, 2], [6, 2], [8, 4], [12, 4]], [[2, 2], [4, 2], [6, 2], [8, 4], [14, 2]]],
  sparse: [[[0, 8], [8, 4], [12, 4]], [[4, 4], [8, 8]], [[0, 6], [6, 2], [8, 8]], [[0, 4], [8, 8]]],
  long: [[[0, 8], [8, 8]], [[0, 12], [12, 4]], [[0, 6], [6, 6], [12, 4]], [[4, 12]]],
  drive: [[[0, 2], [2, 2], [4, 2], [6, 2], [8, 4], [12, 4]], [[0, 4], [4, 2], [6, 4], [10, 2], [12, 4]], [[0, 3], [3, 3], [6, 4], [10, 2], [12, 4]], [[0, 2], [2, 4], [6, 2], [8, 2], [10, 2], [12, 4]]],
  lazy: [[[2, 4], [6, 2], [8, 6]], [[0, 3], [3, 5], [10, 6]], [[4, 2], [6, 2], [8, 8]], [[0, 6], [8, 3], [11, 5]]],
};
const STYLES = {
  playful: { key: 0, mode: 'major', A: ['C', 'Am7', 'Dm7', 'G7'], B: ['F', 'C/E', 'Dm7', 'G7sus4 G7'], cad: 'G7', end: 'C6', rh: 'bounce', swing: 0.55, su: 2, pump: 0.15, center: 74, trim: 1.2, db: 0.8 },
  gentle: { key: 0, mode: 'major', A: ['Fmaj7', 'Cadd9/E', 'G6', 'Am7'], B: ['Dm7', 'Am7', 'Fmaj7', 'Gsus4 G'], cad: 'Gsus4', end: 'Cadd9', rh: 'sparse', swing: 0.5, su: 2, pump: 0, center: 79, trim: 1.0, db: 2.6, eq: [-4, 7] },
  upbeat: { key: 0, mode: 'major', A: ['C', 'G', 'Am7', 'F'], B: ['Am7', 'F', 'C/E', 'G'], cad: 'G', end: 'C', rh: 'drive', swing: 0.5, su: 1, pump: 0.55, center: 74, trim: 0.82, db: -1.9, eq: [-1.5, 0] },
  sad: { key: 9, mode: 'minor', A: ['Am', 'Fmaj7', 'Dm7', 'E7'], B: ['Dm7', 'G', 'Cmaj7', 'E7'], cad: 'E7', end: 'Amadd9', rh: 'long', swing: 0.5, su: 2, pump: 0, center: 69, trim: 1.0, db: 1.9, eq: [-4, 8] },
  tense: { key: 2, mode: 'minor', A: ['Dm', 'Eb/D', 'Dm', 'C#dim/D'], B: ['Bb', 'Gm', 'Em7b5', 'A7'], cad: 'A7', end: 'Dm', rh: 'sparse', swing: 0.5, su: 2, pump: 0.2, center: 74, trim: 1.17, db: 0.1 },
  cinematic: { key: 2, mode: 'minor', A: ['Dm', 'Bb', 'F', 'C'], B: ['Gm', 'Bb', 'Dm/A', 'Asus4 A'], cad: 'A', end: 'Dm', rh: 'long', swing: 0.5, su: 2, pump: 0.2, center: 69, trim: 1.08, db: -0.8 },
  lofi: { key: 0, mode: 'major', A: ['Dm9', 'G7', 'Cmaj7', 'Am7'], B: ['Fmaj7', 'Em7', 'Dm9', 'G7sus4'], cad: 'G7', end: 'Cmaj9', rh: 'lazy', swing: 0.6, su: 1, pump: 0.3, center: 74, trim: 1.03, db: 0.8, lp: 6500, wobble: 9, eq: [-2, 3] },
  corporate: { key: 0, mode: 'major', A: ['C', 'G/B', 'Am7', 'Fadd9'], B: ['F', 'Am7', 'Dm7', 'Gsus4 G'], cad: 'Gsus4 G', end: 'Cadd9', rh: 'bounce', swing: 0.5, su: 1, pump: 0.3, center: 76, trim: 0.84, db: -0.7, eq: [-1.5, 1.5] },
  electronic: { key: 9, mode: 'minor', A: ['Am', 'F', 'C', 'G'], B: ['F', 'G', 'Am', 'Em7'], cad: 'G', end: 'Am', rh: 'drive', swing: 0.5, su: 1, pump: 0.7, center: 72, trim: 0.92, db: -1, eq: [-2.5, 0] },
};
/** Otomatik müziğin tarzları. */
export const MUSIC_STYLES = Object.keys(STYLES);

/**
 * Filmin süresine göre fon müziği üretir. style: MUSIC_STYLES'tan biri.
 * Müzik bir biçim izler: seyrek bir giriş, A ve B bölümleri (AABA), bölüm sonlarında geçişler, son ölçüde kadans ve
 * kapanış akoru. Ezgi tohumdan üretilen bir motifin yinelenip çeşitlenmesidir; akorlar ses yürütmeyle bağlanır.
 * sections: [{ at: sn, style }] — tarz film içinde değişebilir (sahne başına müzik). Değişim en yakın ölçü çizgisine
 * oturur; `style: false` o bölümü sessiz bırakır. cues: [sn…] vurgulanacak anlar (kesmeler); ölçü çizgisine denk gelen
 * kesmeden önce geçiş çalınır. seed: aynı tarzın başka bir çeşidi.
 * renderAudio içinde müzik, audio() bittikten sonra yazılır: replikler (duckMusic) ve çarpmalar bilindiği için ezgi
 * replik sırasında susar. Dönen değer (ertelenmişse band.flush()'ın döndürdüğü): { bars, bar, form, chords, melody }.
 */
export function autoScore(band, opts) {
  const level = opts.level ?? 1;
  band.buses.music.gain.value = level;
  band.buses.drums.gain.value = 0.9 * level;
  if (band.deferred) { band.pending.push(opts); return null; }
  return compose(band, opts);
}

function compose(band, { style = 'playful', bpm = 112, duration, sections = null, cues = null, seed = 0 }) {
  const beat = 60 / bpm, bar = beat * 4, s16 = beat / 4;
  band.setTempo(beat);
  const bars = Math.max(1, Math.floor((duration - 1.6) / bar)), end = bars * bar;
  const cuts = (sections ?? []).map((s) => [Math.round(s.at / bar), s.style]);
  const styleAt = (k) => { let st = style; for (const [b, v] of cuts) if (k >= b) st = v; return st && STYLES[st] ? st : st ? 'playful' : false; };
  const r = mulberry32((hashStr(style) ^ Math.imul(seed + 1, 2654435761) ^ Math.round(bpm * 100)) >>> 0), hr = mulberry32((hashStr(style) + 977 + seed) >>> 0);
  const jit = (amt = 1) => (hr() + hr() + hr() - 1.5) * 0.009 * amt;          // zamanlama: ±~13 ms, çoğu ±5 ms içinde
  const hv = (v, amt = 1) => v * (1 + (hr() + hr() - 1) * 0.16 * amt);        // vuruş şiddeti
  const pick = (a) => a[Math.floor(r() * a.length)];
  const talk = (t0, t1) => { let s = 0; for (const [a, b] of band.speech) s += Math.max(0, Math.min(b, t1) - Math.max(a, t0)); return s / (t1 - t0); };

  // ── Biçim: her ölçünün tarzı, bölümü, akorları ──
  const P = [];
  for (let k = 0, run = 0; k < bars; k++) {
    const st = styleAt(k);
    if (!st) { P.push(null); run = 0; continue; }
    if (k && styleAt(k - 1) !== st) run = 0;
    let len = 1; while (k - run + len < bars && styleAt(k - run + len) === st) len++; // bu tarzın kesintisiz ölçü sayısı
    const S = STYLES[st], intro = k - run === 0 ? (len >= 12 ? 2 : len >= 6 ? 1 : 0) : 0, i = run - intro;
    const blk = i < 0 ? 'A' : 'AABA'[Math.floor(i / 4) % 4], ph = ((i % 4) + 4) % 4, last = k === bars - 1, turn = !last && styleAt(k + 1) !== st;
    P.push({ k, st, S, sec: i < 0 ? 'intro' : blk, ph, i, block: Math.floor(Math.max(0, i) / 4), last, turn, sym: last && bars > 1 ? S.cad : S[blk][ph], first: run === 0, fill: false, crash: false, accents: [] });
    run++;
  }
  // Kesmeler: ölçü çizgisine denk gelen, önceki ölçüye geçiş ve yeni ölçüye zil getirir; ölçü içindeki vurgulanır.
  for (const c of [...band.cues, ...(cues ?? [])]) {
    if (c < 0.2 || c > end - 0.05) continue;
    const g = Math.round(c / (beat / 2)) * (beat / 2), onGrid = Math.abs(g - c) < 0.07, t = onGrid ? g : c, k = Math.floor(t / bar + 1e-6);
    if (!P[k]) continue;
    if (onGrid && Math.abs(t - k * bar) < 1e-6) { P[k].crash = true; if (P[k - 1]) P[k - 1].fill = true; } else if (!P[k].accents.some((a) => Math.abs(a - t) < beat * 0.9)) P[k].accents.push(t);
  }
  for (const p of P) if (p) { if ((p.ph === 3 && p.i >= 0) || p.turn || p.last) p.fill = true; if (p.i >= 0 && p.ph === 0) p.crash = true; }

  const plan = { bars, bar, form: P.map((p) => (p ? p.sec : '-')), chords: [], melody: [] };
  let prevVo = null, motif = null, motifKey = '', lastNote = null, vinylFrom = null;
  const newMotif = (S, lift) => {
    const mk = () => { const rh = pick(RH[S.rh]); let d = 0; return rh.map(([pos, len], i) => { if (i) d = clamp(d + pick([-2, -1, -1, 1, 1, 2, 3, -3]), -4, 5); return { pos, len, d: d + lift }; }); };
    const a = mk(), b = r() < 0.5 ? mk() : a.map((n, i) => ({ ...n, d: i >= a.length - 2 ? n.d + pick([-2, -1, 1, 2]) : n.d }));
    return { a, b, tail: [{ ...a[0] }, { pos: a.length > 1 ? Math.max(4, a[1].pos) : 8, len: 8, d: 0, rest: true }] };
  };

  // Her tarzın ezgi sesi (B: B bölümünde üstüne bir çalgı daha biner).
  const sing = {
    playful: (tt, m, d, v, B) => { band.marimba(tt, m, v); if (B) band.bell(tt, m + 12, v * 0.35); },
    gentle: (tt, m, d, v) => band.bell(tt, m, v),
    sad: (tt, m, d, v) => band.horn(tt, m, d, v * 0.65),
    cinematic: (tt, m, d, v, B) => { band.horn(tt, m - 12, d, v); if (B) band.horn(tt, m, d, v * 0.6); },
    lofi: (tt, m, d, v) => band.pluck(tt, m, v, { soft: true }),
    corporate: (tt, m, d, v) => band.bell(tt, m, v * 0.8),
    electronic: (tt, m, d, v) => band.lead(tt, m, d, v),
    upbeat: (tt, m, d, v, B) => { band.lead(tt, m, d, v * 0.8); if (B) band.bell(tt, m + 12, v * 0.4); },
  };
  // Uzun filmde ölçüler, çalınmalarından az önce yazılır (renderAudio → ctx.vithreeLate): yoksa binlerce nota, film boyunca, susarken
  // bile işlenir ve süre filmin uzunluğunun karesiyle artar. Yazılış sırası aynıdır, müzik değişmez.
  const late = band.ctx.vithreeLate && duration > LONG ? band.ctx.vithreeLate : null;
  band.late = !!late;
  const write = (p) => {
    if (!p) { plan.chords.push(null); return; }
    const { k, S, st } = p, t = k * bar, e = p.sec === 'intro' ? 0.35 : p.sec === 'B' ? 1 : p.block === 0 ? 0.7 : 0.9;
    band.pump = S.pump;
    if (p.first) { band.color(t, S.lp ?? 20000, S.wobble ?? 0, S.trim, S.eq, S.db); if (st === 'lofi' && !late) vinylFrom = t; }
    const sw = (pos) => { const u = S.su, pair = Math.floor(pos / (2 * u)), w = pos - pair * 2 * u; return pair * 2 * u + (w < u ? w * 2 * S.swing : 2 * u * S.swing + (w - u) * 2 * (1 - S.swing)); };
    const at = (pos, j = 1) => Math.max(0, t + sw(pos) * s16 + (j ? jit(j) : 0));
    // Akorlar: ölçüde bir ya da iki tane. segs: [{ ch, vo, sc, from, to (16'lık) }]
    const syms = p.sym.split(' '), segs = syms.map((sym, i) => { const ch = parseChord(sym), vo = voicing(ch, prevVo); prevVo = vo; return { ch, vo, from: (i * 16) / syms.length, to: ((i + 1) * 16) / syms.length, sc: chordScale(ch, S.key, S.mode) }; });
    plan.chords.push(p.sym);
    const seg = (pos) => segs.find((s) => pos < s.to) ?? segs[segs.length - 1];
    const { ch, vo } = segs[0], root = inRange(ch.bass, 36), nextSym = P[k + 1]?.sym.split(' ')[0] ?? S.end, nextRoot = inRange(parseChord(nextSym).bass, 36);
    const approach = nextRoot === root ? root + 7 : nextRoot > root ? nextRoot - 1 : nextRoot + 1; // sonraki köke yarım sesle yaklaş
    const quiet = talk(t, t + bar) > 0.3;
    const drum = (pat, fn, vel = 1, j = 0.5) => { for (let i = 0; i < 16; i++) { const c = pat[i]; if (!c || c === '-') continue; fn(at(i, j), hv(vel * (c === 'X' ? 1.2 : c === 'o' ? 0.4 : 0.85))); } };
    const crashIn = () => { if (p.crash && e > 0.5) band.crash(at(0, 0.3), 0.55 + 0.25 * e); };
    const roll = (fn, from = 12, vel = 0.5) => { for (let i = from; i < 16; i++) fn(at(i, 0.6), hv(vel * (0.5 + (0.5 * (i - from + 1)) / (16 - from)))); };

    // Ezgi: blok başında yeni motif (A ve B ayrı); ölçüler a · a · b · kapanış diye ilerler.
    const mk = `${st}:${p.sec}:${p.block}`;
    if (!motif || (p.ph === 0 && mk !== motifKey) || p.first) { motif = newMotif(S, p.sec === 'B' ? 2 : 0); motifKey = mk; }
    const melody = ({ center = S.center, vel = 0.8, legato = 0.9 } = {}) => {
      if (quiet || p.sec === 'intro') { lastNote = null; return; }
      const notes = p.last || p.ph === 3 ? motif.tail : p.ph === 2 ? motif.b : motif.a;
      for (const n of notes) {
        const sg = seg(n.pos), pool = []; for (let m = center - 10; m <= center + 14; m++) if (sg.sc.has(m % 12)) pool.push(m);
        const tones = pool.filter((m) => sg.ch.pcs.includes(m % 12)), near = (list, x) => list.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
        const anchor = near(tones, center + (p.ph === 2 ? 2 : 0)); let m = pool[clamp(pool.indexOf(anchor) + n.d, 0, pool.length - 1)];
        const pcs = sg.ch.pcs, isTone = pcs.includes(m % 12), avoid = pcs.includes((m + 11) % 12) || !pcs.includes((m + 10) % 12); // akor sesinin yarım ses üstü ya da hiçbir akor sesine tam ses komşu değil
        if (n.rest) m = near(tones, lastNote ?? center);                                  // kapanış: en yakın akor sesi, uzun
        else if (n.pos % 8 === 0 || n.len >= 6 || (!isTone && n.len > 2 && avoid)) m = near(tones, m); // güçlü zaman ve uzun notalar: akor sesi (ya da 9'lu/6'lı gibi yumuşak bir gerilim)
        const len = n.rest && !p.last ? 8 : n.len, v = vel * (n.pos % 8 === 0 ? 1 : n.pos % 4 === 0 ? 0.88 : 0.76);
        sing[st](at(n.pos, 1.2), m, len * s16 * legato, hv(v), p.sec === 'B');
        plan.melody.push({ bar: k, pos: n.pos, m, chord: sg.ch.sym, tone: sg.ch.pcs.includes(m % 12), inScale: sg.sc.has(m % 12) });
        lastNote = m;
      }
    };
    const arp = (fn, order, step = 2, vel = 0.5, oct = 12) => { for (let i = 0; i * step < 16; i++) { const o = order[i % order.length]; if (o == null) continue; const v = seg(i * step).vo; fn(at(i * step, 0.8), v[o % v.length] + oct + (o >= v.length ? 12 : 0), hv(vel * (i % 4 === 0 ? 1.15 : i % 2 ? 0.75 : 0.95)), i); } };
    const stab = (fn, positions, vel, spread = 0.012) => { for (const pos of positions) { const v = seg(pos).vo, t0 = at(pos, 0.7); v.forEach((m, i) => fn(t0 + i * spread * (0.6 + hr() * 0.8), m, hv(vel), pos)); } };

    if (st === 'playful') {
      // Zıplayan pizzicato bas, ters zamanlarda tel akorları, marimbada ezgi, hafif bir çalkalayıcı.
      const walk = p.fill ? [[0, root], [4, root + 7], [8, root + (ch.iv[1] ?? 4)], [12, approach], [14, approach + (nextRoot > root ? -1 : 1)]] : [[0, root], [4, root + 7], [8, root], [12, root + 7]];
      for (const [pos, m] of walk) band.pizz(at(pos, 0.6), m > 47 ? m : m + 12, hv(pos % 8 === 0 ? 0.85 : 0.7));
      for (const pos of [2, 6, 10, 14]) { const v = seg(pos).vo, t0 = at(pos, 0.8); v.slice(-3).forEach((m, i) => band.pluck(t0 + i * 0.006, m + 12, hv(e > 0.5 ? 0.4 : 0.3), { hold: 0.09, soft: true })); }
      if (e > 0.5) { drum('X-------x-------', (tt, v) => band.kick(tt, v * 0.5, 'soft')); drum('x-o-X-o-x-o-X-o-', band.shaker, 0.8); drum(p.fill ? '----x-------x-xx' : '----x-------x---', band.rim, 0.6); }
      else drum('--x---x---x---x-', band.shaker, 0.6);
      if (e > 0.5) for (const s of segs) band.pad(t + s.from * s16, s.vo, (s.to - s.from) * s16, 0.022, 1800); // altta ince bir sıcaklık
      melody();
      if (quiet && e > 0.5) band.marimba(at(0), seg(0).vo[1] + 12, 0.45);
      if (p.fill && !quiet && e > 0.5) { const pool = [...seg(15).sc].map((x) => inRange(x, 72)).sort((a, b) => a - b); for (let i = 0; i < 4; i++) band.marimba(at(12 + i, 0.6), pool[(i + 3) % pool.length] + (i > 2 ? 12 : 0), hv(0.5 + i * 0.08)); }
      if (p.crash) [0, 1, 2].forEach((i) => band.bell(at(0) + i * 0.07, vo[i % vo.length] + 24, 0.3));
    } else if (st === 'gentle') {
      // Yaylı pedi, elektrikli piyanoda kırık akorlar, üstte seyrek çan ezgisi, altta yumuşak bir bas.
      for (const s of segs) band.pad(t + s.from * s16, s.vo, (s.to - s.from) * s16, 0.028, 1900);
      const order = p.sec === 'intro' ? [0, null, 2, null, 1, null, 3, null] : pick([[0, 2, 1, 3, 2, 1, 3, 2], [0, 1, 2, 3, 2, 1, 2, 3], [0, 2, 3, 1, 2, 3, 1, 2]]);
      arp((tt, m, v, i) => { if (i % 2 === 0 || hr() < 0.8) band.keys(tt, m, s16 * 5, v); }, order, 2, 0.52, 0);
      if (e > 0.5) band.sub(at(0, 0.4), root, bar * 0.92, 0.34);
      melody({ vel: 0.75 });
      if (p.fill && e > 0.5 && !quiet) vo.forEach((m, i) => band.bell(at(12 + i, 0.8), m + 24, 0.3 + i * 0.04));
    } else if (st === 'sad') {
      // Koyu yaylılar, ağır kırık akorlar, altta bas; ezgi tek bir yaylı sesi gibi uzun notalarla.
      for (const s of segs) band.strings(t + s.from * s16, [inRange(s.ch.bass, 43), ...s.vo], (s.to - s.from) * s16, 0.022, 1500);
      for (const [pos, o, v] of [[0, 0, 0.5], [4, 1, 0.38], [6, 2, 0.4], [8, 3, 0.45], [12, 1, 0.36], ...(hr() < 0.5 ? [[14, 2, 0.3]] : [])]) { const vv = seg(pos).vo; band.keys(at(pos, 1.3), vv[o % vv.length], s16 * 7, hv(v * 1.25)); }
      if (e > 0.5) band.sub(at(0, 0.4), root, bar * 0.9, 0.38);
      melody({ vel: 0.8, legato: 1 });
      if (p.sec === 'B' && p.ph % 2 === 0 && !quiet) band.bell(at(0, 1), vo[vo.length - 1] + 12, 0.4);
    } else if (st === 'tense') {
      // Alçak, ısrarlı bir nabız (3+3+2), altında uğultu, saat gibi tıklayan zil; blok başlarında derin bir vuruş.
      for (const s of segs) band.strings(t + s.from * s16, s.vo, (s.to - s.from) * s16, 0.036, 1100);
      band.sub(at(0, 0.3), inRange(ch.bass, 31), bar * 0.96, 0.3);
      const dense = p.sec === 'B';
      for (let i = 0; i < 16; i += dense ? 1 : 2) { const acc = i === 0 || i === 6 || i === 12; if (dense && i % 2 && !acc && hr() < 0.35) continue; band.pizz(at(i, 0.5), root + 12 + (i === 14 ? 1 : 0), hv(acc ? 0.75 : i % 2 ? 0.3 : 0.45)); }
      drum('x---x---x---x---', band.hat, 0.5);
      if (dense) drum('X--x------------', (tt, v) => band.kick(tt, v * 0.6, 'deep'));
      if (p.crash) band.boom(at(0, 0.3), 0.5);
      if (!quiet && hr() < 0.6) band.bell(at(4 * (1 + Math.floor(hr() * 3)), 1), vo[Math.floor(hr() * vo.length)] + 12, 0.4);
      if (p.fill && e > 0.5) band.riser(t + bar * 0.5, t + bar, 0.07);
    } else if (st === 'cinematic') {
      // Spiccato yaylı ostinatosu, uzun bakırlar, büyük davullar; B'de hepsi büyür.
      const step = bpm < 104 ? 1 : 2, pat = [0, 2, 1, 2, 0, 2, 1, 3];
      for (let i = 0; i * step < 16; i++) { const v = seg(i * step).vo, acc = i % 8 === 0 || i % 8 === 3 || i % 8 === 6; band.spic(at(i * step, 0.6), v[pat[i % 8] % v.length], hv((acc ? 0.95 : 0.55) * (0.6 + 0.4 * e))); if (e > 0.8 && acc) band.spic(at(i * step, 0.6), v[0] - 12, hv(0.7)); }
      for (const s of segs) { band.strings(t + s.from * s16, s.vo.map((m) => m + 12), (s.to - s.from) * s16, 0.02 + 0.014 * e, 2600); if (e > 0.5) band.pad(t + s.from * s16, [inRange(s.ch.bass, 36), inRange(s.ch.bass, 36) + 7], (s.to - s.from) * s16, 0.06, 520, { det: 6, send: 0.3 }); }
      if (e > 0.5) band.sub(at(0, 0.3), inRange(ch.bass, 31), bar * 0.95, 0.3);
      melody({ vel: 0.85, legato: 1 });
      if (e > 0.5) { band.boom(at(0, 0.3), p.ph === 0 ? 0.9 : 0.55); if (p.sec === 'B') { drum('------x-X---x-x-', (tt, v) => band.tom(tt, 41, v * 0.8)); drum('---x-------x----', (tt, v) => band.tom(tt, 48, v * 0.5)); } }
      crashIn();
      if (p.fill && e > 0.5) { band.riser(t + bar * 0.5, t + bar, 0.08); roll((tt, v) => band.tom(tt, 43, v), 12, 0.7); }
    } else if (st === 'lofi') {
      // Elektrikli piyanoda yedili akorlar, tozlu davullar, yuvarlak bir bas; ezgi seyrek bir tel.
      const half = bpm >= 104;
      stab((tt, m, v) => band.keys(tt, m, s16 * 9, v), [0], 0.62, 0.018);
      if (hr() < 0.7) stab((tt, m, v) => band.keys(tt, m, s16 * 4, v), [half ? 10 : pick([6, 10, 11])], 0.3, 0.014);
      if (e > 0.5) {
        const kp = half ? pick(['X---------x-----', 'X-----x---x-----']) : pick(['X------x--X-----', 'X--x------X--x--', 'X---------Xx----']);
        drum(kp, (tt, v) => band.kick(tt, v * 0.65, 'soft'), 1, 0.7);
        drum(half ? '--------X-------' : '----X-------X---', (tt, v) => { band.snare(tt + 0.008, v * 0.45); band.rim(tt + 0.008, v * 0.35); }, 1, 0.8);
        for (let i = 0; i < 16; i += half ? 4 : 2) { band.hat(at(i, 0.9), hv(i % (half ? 8 : 4) ? 0.5 : 0.32)); if (hr() < 0.3) band.hat(at(i + (half ? 2 : 1), 0.9), hv(0.2)); }
        for (let i = 0; i < 16; i++) if (kp[i] !== '-') band.sub(at(i, 0.6), root, s16 * (i === 0 ? 7 : 3), kp[i] === 'X' ? 0.4 : 0.3, i ? 0 : 2);
      }
      if (p.sec === 'B' || p.block % 2 === 1) melody({ vel: 0.7 });
      if (p.fill && e > 0.5) { band.snare(at(14, 0.8), 0.3); band.hat(at(14, 0.8), 0.4, true); }
    } else if (st === 'corporate') {
      // Susturulmuş gitar sekizlikleri (gecikmeli), piyano akorları, sade davul; katmanlar bölüm bölüm eklenir.
      const pat = [0, 0, 2, 0, 1, 0, 2, 1];
      for (let i = 0; i < 8; i++) { const v = seg(i * 2).vo, acc = i === 0 || i === 3 || i === 6; band.pluck(at(i * 2, 0.7), v[pat[i] % v.length] + (i % 4 === 2 ? 12 : 0), hv(acc ? 0.7 : 0.48), { hold: 0.11, bright: 0.9 }); }
      stab((tt, m, v) => band.keys(tt, m, s16 * 12, v), segs.map((s) => s.from), 0.34, 0.01);
      for (const s of segs) band.pad(t + s.from * s16, s.vo, (s.to - s.from) * s16, 0.028, 1500);
      if (e > 0.5) {
        for (let i = 0; i < 8; i++) band.bass(at(i * 2, 0.5), i === 7 && p.fill ? approach : inRange(seg(i * 2).ch.bass, 36), s16 * 1.7, hv(i % 2 ? 0.45 : 0.6));
        drum(p.sec === 'B' ? 'X---X---X---X---' : 'X-------X-----x-', (tt, v) => band.kick(tt, v * 0.75, 'soft'));
        if (e > 0.75) drum('----X-------X---', (tt, v) => band.clap(tt, v * 0.5));
        drum('x-o-x-o-x-o-x-o-', band.shaker, 0.7);
        if (p.sec === 'B') drum('--x---x---x---x-', (tt, v) => band.hat(tt, v * 0.5));
      } else band.sub(at(0, 0.3), root, bar * 0.9, 0.36);
      if (e > 0.75) melody({ vel: 0.75 });
      crashIn();
      if (p.fill && e > 0.5) band.riser(t + bar * 0.5, t + bar, 0.05);
    } else if (st === 'electronic') {
      // Dört vuruşta kick, onunla çöken geniş akorlar, 16'lık arpej, ters zamanda açık zil; B bölümü "drop".
      for (const s of segs) band.pad(t + s.from * s16, s.vo, (s.to - s.from) * s16, 0.03 + 0.012 * e, e > 0.5 ? 2600 + 900 * e : 1100);
      arp((tt, m, v) => band.synth(tt, m, s16 * 0.9, v, 0.25 + 0.5 * e), [0, 1, 2, 3, 2, 1, 4, 2], 1, 0.5, 12);
      if (e > 0.5) {
        drum(p.fill && p.sec !== 'B' ? 'X---X---X-------' : 'X---X---X---X---', (tt, v) => band.kick(tt, v, 'punch'), 1, 0.25);
        drum('----X-------X---', (tt, v) => { band.clap(tt, v * 0.7); band.snare(tt, v * 0.35); }, 1, 0.5);
        drum('--X---X---X---X-', (tt, v) => band.hat(tt, v * 0.7, true)); if (e > 0.8) drum('x-ooxo-ox-ooxo-o', (tt, v) => band.hat(tt, v * 0.5));
        for (const pos of [2, 6, 10, 14]) band.bass(at(pos, 0.4), inRange(seg(pos).ch.bass, 36), s16 * 1.6, hv(0.65));
        band.sub(at(0, 0.2), inRange(ch.bass, 33), bar * 0.97, 0.28);
      }
      if (p.sec === 'B') melody({ vel: 0.85 });
      crashIn();
      if (p.fill && e > 0.5) { band.riser(t + (p.sec === 'B' ? bar * 0.5 : 0), t + bar, 0.09); roll((tt, v) => band.snare(tt, v), p.sec === 'B' ? 12 : 8, 0.6); }
    } else {
      // upbeat: dört vuruşta kick, 2 ve 4'te alkış, sekizlik bas, tel arpeji, solo seste ezgi.
      for (const s of segs) band.pad(t + s.from * s16, s.vo, (s.to - s.from) * s16, 0.04, e > 0.5 ? 3200 : 1400);
      arp((tt, m, v) => band.pluck(tt, m, v, { bright: 0.5 + 0.6 * e }), pick([[0, 2, 1, 2, 3, 2, 1, 2], [0, 1, 2, 3, 2, 3, 1, 2]]), e > 0.8 ? 1 : 2, 0.5, 12);
      if (e > 0.5) {
        drum(hr() < 0.3 ? 'X---X---X---X-x-' : 'X---X---X---X---', (tt, v) => band.kick(tt, v), 1, 0.25);
        drum('----X-------X---', (tt, v) => { band.clap(tt, v * 0.75); band.snare(tt, v * 0.4); }, 1, 0.5);
        for (let i = 0; i < 16; i++) { const off = i % 4 === 2; if (i % 2 === 0 || hr() < 0.25) band.hat(at(i, 0.6), hv(off ? 0.8 : i % 2 ? 0.25 : 0.45), p.fill && i === 14); }
        for (let i = 0; i < 8; i++) { const b = inRange(seg(i * 2).ch.bass, 36); band.bass(at(i * 2, 0.4), i === 7 && p.fill ? approach : b + (i % 2 ? 12 : 0), s16 * 1.7, hv(i % 2 ? 0.7 : 0.9)); }
      }
      melody({ vel: 0.85 });
      crashIn();
      if (p.fill && e > 0.5) { roll((tt, v) => band.snare(tt, v), 12, 0.55); band.riser(t + bar * 0.5, t + bar, 0.06); }
    }
    // Ölçü içindeki kesmeler: zilli bir vurgu (davulsuz tarzlarda çan ya da büyük davul).
    for (const a of p.accents) { if (st === 'gentle' || st === 'sad') band.bell(a, vo[vo.length - 1] + 12, 0.45); else if (st === 'tense' || st === 'cinematic') band.boom(a, 0.5); else if (e > 0.5) { band.crash(a, 0.35); band.kick(a, 0.8, st === 'upbeat' || st === 'electronic' ? 'punch' : 'soft'); } }
    if (vinylFrom != null && (p.turn || p.last)) { band.vinyl(vinylFrom, p.last ? duration - 0.1 : t + bar, 0.035); vinylFrom = null; }
  };
  P.forEach((p, k) => {
    if (!late) { write(p); return; }
    const t = k * bar - bar - 0.5, vinyl = p?.first && p.st === 'lofi';
    let z = k; while (vinyl && P[z] && !P[z].turn && !P[z].last) z++;
    const crackle = () => vinyl && band.vinyl(k * bar, P[z]?.last ? duration - 0.1 : (z + 1) * bar, 0.035);
    if (k < 2) { write(p); crackle(); } else { late(t, () => write(p), true); late(t, crackle); }
  });

  // ── Kapanış: son ölçüdeki kadansın çözüldüğü akor, çalgılar susarken çınlar ──
  const closing = styleAt(bars);
  const finale = () => {
    const S = STYLES[closing], ch = parseChord(S.end), vo = voicing(ch, prevVo), hold = Math.max(0.8, duration - end - 0.6), root = inRange(ch.bass, 36);
    const held = hold * 0.55, fade = { release: Math.max(0.6, duration - end - held - 0.05), ring: true }; // kapanış akoru filmin sonuna dek yavaşça söner: son karede kesilmez
    band.pump = 0; plan.chords.push(S.end);
    if (lastNote != null && sing[closing]) { // ezgi de çözülür: son notaya en yakın kök ya da üçlü
      const m = [ch.pcs[0], ch.pcs[1]].flatMap((pc) => [inRange(pc, lastNote - 6), inRange(pc, lastNote - 6) - 12]).reduce((a, b) => (Math.abs(b - lastNote) < Math.abs(a - lastNote) ? b : a));
      sing[closing](end, m, Math.min(hold, 1.4), 0.8, false);
      plan.melody.push({ bar: bars, pos: 0, m, chord: ch.sym, tone: true, inScale: true });
    }
    if (closing === 'sad' || closing === 'tense' || closing === 'cinematic') band.strings(end, [root + 12, ...vo], held, 0.04, closing === 'cinematic' ? 2000 : 1100, fade);
    else band.pad(end, [root + 12, ...vo], held, 0.05, closing === 'lofi' ? 1400 : 2400, fade);
    band.sub(end, root, Math.min(held, 0.9), 0.45, 0, 0.6);
    if (closing === 'cinematic' || closing === 'tense') { band.boom(end, 1); if (closing === 'cinematic') { band.crash(end, 0.7); vo.forEach((m) => band.horn(end, m, hold * 0.8, 0.7)); } }
    else if (closing === 'upbeat' || closing === 'electronic') { band.kick(end, 1); band.crash(end, 0.7); vo.forEach((m, i) => band.pluck(end + i * 0.012, m + 12, 0.6)); }
    else if (closing === 'lofi' || closing === 'sad' || closing === 'corporate') { vo.forEach((m, i) => band.keys(end + i * 0.035, m, hold, 0.5)); if (closing === 'corporate') { band.kick(end, 0.7, 'soft'); band.crash(end, 0.4); } }
    else if (closing === 'playful') { band.pizz(end, root + 12, 1); vo.forEach((m, i) => band.marimba(end + i * 0.05, m + 12, 0.7)); }
    if (closing === 'gentle' || closing === 'playful' || closing === 'corporate') vo.forEach((m, i) => band.bell(end + 0.1 + i * 0.12, m + 12, 0.55));
  };
  if (closing) { if (late) late(end - bar - 0.4, finale); else finale(); }
  return plan;
}
