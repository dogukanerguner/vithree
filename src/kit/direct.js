// Kendiliğinden yönetmenlik: hiç çekim yazılmamış senaryoya çekim seçer (film.js → compileOnce; "camera": "auto").
//
// Her adım bir vuruştur. Her vuruş için uygun çekimler çıkarılır ve puanlanır (fitOf): replik yakından ya da omuz üstünden, dokunma iki kişiyle, yürüyüş
// yandan, tepki yüzden okunur. Sonra bütün sahnenin en iyi kesme planı tek seferde aranır (devingen programlama): bir çekim birkaç vuruş sürebilir,
// kesmenin bir bedeli vardır, kısa çekim ve birbirine benzeyen iki çekim pahalıdır, süren bir hareketin ortasında kesilmez. Böylece "her adımda kes" ya da
// "hep geniş" yerine, değişen bir şey varsa kesen bir kurgu çıkar. Rastgelelik yoktur: aynı senaryo hep aynı planı verir.
import { clamp } from '../core/anim.js';

const CONTACT = new Set(['hug', 'give', 'take', 'throw', 'pat']);
const BODY = new Set(['jump', 'hop', 'spin', 'dance', 'cheer', 'fall', 'sleep', 'stretch', 'sit', 'stand', 'pick', 'put', 'drop', 'carry', 'hold', 'bow', 'show']);
const HAND = new Set(['wave', 'clap', 'shrug', 'point', 'facepalm', 'shiver', 'think', 'eat', 'drink', 'open', 'close']);
const LINE = new Set(['say', 'whisper']);

/** Eylem sınıfına göre çekimlerin değeri (0–1): oyuncu kadrajın öznesiyken. */
const FIT = {
  line: { close: 0.9, medium: 0.95, over: 1, two: 0.72, full: 0.55, track: 0.5, wide: 0.45 },
  contact: { close: 0.3, medium: 0.35, over: 0.3, two: 1, full: 0.9, track: 0.5, wide: 0.7 },
  body: { close: 0.1, medium: 0.5, over: 0.2, two: 0.8, full: 1, track: 0.5, wide: 0.72 },
  face: { close: 1, medium: 0.95, over: 0.7, two: 0.6, full: 0.38, track: 0.3, wide: 0.35 },
  hand: { close: 0.5, medium: 1, over: 0.5, two: 0.72, full: 0.72, track: 0.3, wide: 0.5 },
  walk: { close: 0.05, medium: 0.3, over: 0.1, two: 0.8, full: 0.85, track: 0.6, wide: 0.8 },
  trip: { close: 0, medium: 0.2, over: 0.1, two: 0.72, full: 0.75, track: 1, wide: 0.72 }, // uzun yürüyüş: kamera yanında gider
  door: { close: 0, medium: 0.3, over: 0, two: 0.6, full: 0.8, track: 0.3, wide: 1 },
};
const TIGHT = new Set(['close', 'medium', 'over']);
const CUT = 0.55, SHORT = 1.5, LONG = 6.5; // kesmenin bedeli; bir çekimin en az ve rahat en çok süresi (sn)

const classOf = (x) => (LINE.has(x.name) ? 'line' : CONTACT.has(x.name) ? 'contact' : x.name === 'walk' || x.name === 'run' ? (x.trip ? 'trip' : 'walk') : x.name === 'door' ? 'door' : BODY.has(x.name) ? 'body' : HAND.has(x.name) ? 'hand' : 'face');
const key = (s) => `${s.type}:${s.on.join(',')}`, sorted = (s) => [...s.on].sort().join();

/** Bir vuruşun aday çekimleri. */
function optionsOf(b) {
  const out = new Map(), add = (type, ...on) => { const s = { type, on }; out.set(key(s), s); };
  add('wide', ...b.folk);
  for (const x of b.acts) {
    if (!b.folk.includes(x.who)) { if (b.folk.includes(x.to)) { add('medium', x.to); add('close', x.to); } continue; } // görünmeyen biri konuşuyor: dinleyen çekilir
    const c = classOf(x), mate = x.to && b.folk.includes(x.to) ? x.to : null;
    if (c === 'trip') add('track', ...b.acts.filter((y) => y.trip === x.trip).map((y) => y.who));
    if (c !== 'line') add('full', x.who);
    if (c !== 'trip' && c !== 'walk' && c !== 'door' && c !== 'contact') { add('medium', x.who); add('close', x.who); }
    if (mate) add('two', x.who, mate);
    if (mate && c === 'line' && x.over) add('over', mate, x.who);
  }
  const seen = [...new Set(b.acts.filter((x) => b.folk.includes(x.who)).map((x) => x.who))];
  if (seen.length === 2) add('two', ...seen);
  return [...out.values()];
}

/** Çekimin bir vuruşa uygunluğu (0–1,3). Çekim vuruşta oynayanı göstermiyorsa değeri sıfırın altındadır. */
function fitOf(s, b) {
  if (b.title) return s.type === 'wide' ? 1.6 : s.type === 'two' || s.type === 'full' ? 0.5 : 0;
  if (!b.acts.length) return s.type === 'wide' && b.narrate ? 0.65 : 0.5; // bir şey olmuyorsa çekim sürer
  let sum = 0, all = 0;
  for (const x of b.acts) {
    const c = classOf(x), w = c === 'line' ? 2 : x.small ? 0.7 : 1, main = s.type === 'over' ? s.on[1] === x.who : s.on.includes(x.who);
    let v = main ? FIT[c][s.type] : s.type === 'over' && s.on[0] === x.who ? 0.25 : !b.folk.includes(x.who) ? (s.on.includes(x.to) ? 0.8 : 0.3) : x.small ? 0.04 : c === 'line' ? -1.2 : x.to && s.on.includes(x.to) && s.type !== 'close' ? 0 : -0.3; // oynayan kadrajda değilse: kısa da olsa kaçırılmaz, hele konuşan
    if (main && x.quad && s.type === 'close') v -= 0.3; // çizgi hayvanın yakın çekiminde burnu kadrajın kenarına dayanır
    if (main && c === 'contact' && x.to && !s.on.includes(x.to)) v = 0.1;
    if (main && c === 'contact' && x.far && s.type === 'wide') v += 0.15;
    if (main && c === 'line') {
      if (s.type === 'close') v += Math.min(0.2, 0.05 * x.turn) + (x.warm ? 0.16 : 0); // konuşma ilerledikçe ve duygulandıkça yaklaşılır
      if (s.type === 'two' && x.turn === 0) v += 0.2; // konuşmanın başı ikisini gösterir
      if (s.type === 'over' && s.on[0] !== x.to) v = 0.3;
      if (x.to === 'camera' && s.type !== 'wide') v += 0.06;
    }
    sum += v * w; all += w;
  }
  if (s.type === 'wide' && b.acts.length > 2) sum += 0.3 * all; // kalabalık iş
  return sum / all;
}

/** İki çekim arasındaki kesmenin ek bedeli: benzer kadrajlar arasında kesme hata gibi durur. */
function joinCost(p, s, b, sizeOf) {
  let c = CUT + (b.rush ? 2 : 0) - (b.via ? 1 : 0);
  if (sorted(p) === sorted(s) || (p.type === 'wide' && s.on.length === p.on.length)) {
    const r = sizeOf(p, b.t) / sizeOf(s, b.t);
    if (p.type === 'over' && s.type === 'over') c -= 0.15; // omuzlar değişir: açı / karşı açı
    else if (p.type === 'over' || s.type === 'over') c += 0; // açı değişir
    else if (Math.max(r, 1 / r) < 1.3) c += 1.2; else if (TIGHT.has(p.type) && TIGHT.has(s.type)) c += r > 1 ? 0.3 : 0.6;
  }
  if (TIGHT.has(p.type) && TIGHT.has(s.type) && p.on.at(-1) === s.on.at(-1) && p.type !== s.type && (p.type === 'over' || s.type === 'over')) c += 0.5; // aynı yüz, aynı yön
  return c;
}

/**
 * Sahnenin çekimleri. beats: [{ t, t1, title, card, narrate, via, rush (süren hareketin ortası), forced (yazılmış çekim), folk: [görünenler], acts: [{ who, name, to, … }] }]
 * sizeOf(çekim, t): kadrajın kabaca yüksekliği (birim). last: filmin son sahnesi mi. Döner: [{ i: vuruş, type, on } | { i, forced }]. Saf.
 */
export function directShots(beats, { end, last = true, sizeOf }) {
  const N = beats.length, opens = beats.findIndex((b) => b.card == null), best = [[{ v: 0, s: null, prev: null, i: 0 }]];
  const choices = beats.map((b) => (b.forced ? [b.forced] : optionsOf(b)));
  const gain = (s, j) => {
    const b = beats[j]; if (b.card != null) return 0;
    let v = fitOf(s, b) * clamp(b.t1 - b.t, 0.8, 3.2);
    if (s.type === 'wide') { if (j === opens) v += 2; else if (beats[j - 1]?.card != null) v += 0.8; if (last && j === N - 1 && N >= 4) v += 1.6; }
    return v;
  };
  for (let j = 0; j < N; j++) { // best[j + 1]: ilk j + 1 vuruşun, son çekimine göre en iyi planları
    const at = new Map();
    for (let i = j, held = 0; i >= 0; i--) { // son çekim i. vuruşta başlar, j. vuruşta biter
      if (i < j && (beats[i + 1].forced || beats[i].card != null)) break; // yazılmış çekim ve kart yeni çekim açar
      const L = (j + 1 < N ? beats[j + 1].t : end) - beats[i].t; held = L;
      const pool = beats[i].forced || i === j ? choices[i] : [...choices[i], ...choices[i + 1]];
      for (const s of pool) {
        let v = 0; for (let k = i; k <= j; k++) v += gain(s, k);
        if (!beats[j].card) { if (held < SHORT && N > 1) v -= 2.5 * (SHORT - held); if (held > LONG) v -= 0.35 * (held - LONG); }
        for (const p of best[i]) {
          if (p.s && key(p.s) === key(s) && !beats[i].forced && beats[i - 1].card == null) continue; // aynı çekim: kesme değil, süren çekimdir
          const w = p.v + v - (p.s && beats[i - 1].card == null ? joinCost(p.s, s, beats[i], sizeOf) : 0), k = key(s), old = at.get(k);
          if (!old || w > old.v + 1e-9) at.set(k, { v: w, s, prev: p, i });
        }
      }
    }
    best.push([...at.values()]);
  }
  let e = best[N].reduce((a, b) => (b.v > a.v + 1e-9 ? b : a)); const out = [];
  for (; e?.s; e = e.prev) out.unshift({ i: e.i, ...e.s });
  return out;
}
