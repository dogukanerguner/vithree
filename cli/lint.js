// vithree lint <film…> — filmi izleyemeyen (çoğu zaman bir yapay zekâ olan) yazar için: örnek kareleri çizer, ölçer ve
// bulduklarını adım, zaman, kare ve tek satırlık bir çözüm önerisiyle listeler.
//
// Ölçümler tarayıcıda yapılır (src/kit/lint.js); buradaki kurallar yalnızca düz veri okur ve saftır: judge(ölçümler, çizelge) → bulgular.
import { signatureDiff } from '../src/kit/lint.js';
import { MOTION } from '../src/kit/motionlint.js';
import { judgeAd } from '../src/kit/lint-ads.js';

const AD_LIGHT = 'on the light stage raise "stage.grade.exposure" (1.3) or "stage.glow.power"; in a flat ad choose lighter "brand.colors.bg"';

const pct = (x) => `${Math.round(x * 100)}%`, sec = (t) => `${t.toFixed(1)} s`;
const quote = (s, n = 34) => `"${s.length > n ? `${s.slice(0, n - 1)}…` : s}"`;

// Eşikler: hazır filmlerin tamamı üzerinde ayarlandı (kusursuz karelerde susar, bilerek bozulmuş karelerde konuşur).
export const LIMITS = {
  lostWarn: 0.15, lostError: 0.35,       // ayrıntısı yanmış pay
  darkMean: 0.045, darkBlack: 0.8,       // ortalama parlaklık ve simsiyah pay (ikisi birden)
  dimHigh: 0.2, dimMean: 0.12,           // en parlak %5 bile bundan karanlıksa kare loştur (ışıklı bir yeri olan gece sahnesi değildir)
  flat: 0.12,                            // %2–%98 parlaklık açıklığı
  lamp: 0.12, // yüzün önünde asılı lambanın kapattığı pay
  textRatio: 2, textLarge: 1.6, textError: 1.25, // yazı karşıtlığı (ortanca parça); büyük yazı daha azıyla da okunur
  large: 0.045,                          // bu boydan (kadraj yüksekliğine oranla) büyük yazı
  tint: 0.4, textTinted: 1.35,           // rengi zemininkinden bu kadar ayrı yazı (turuncu üstünde beyaz) daha düşük oranla da okunur
  textWeak: 0.4,                         // okunmayan parçaların payı
  safe: 0.035,                           // kenar payı (kadrajın kısa kenarı değil, her yönün kendi oranı)
  faceCover: 0.3, faceLine: 0.08,        // başın, yazının altında kalan payı (altyazı ince bir şerittir: daha azı yeter)
  dead: 3, deadDiff: 0.12, deadMax: 1.6, // hareketsizlik: saniye ve özet farkı (0–255)
  tall: 0.7, uiTop: 0.92, uiBottom: 0.1, // dikey video (en/boy < 0,7): uygulamanın kendi düğme ve yazılarının durduğu üst ve alt şerit
  tiny: 0.019,                           // punto / kadrajın kısa kenarı (1080'de 22 piksel): telefonda okunmaz
  orphan: 0.5,                           // tek sözcüklük son satırın en uzun satıra oranı bundan küçükse yetim
  tag: 1.8,                              // konuşmacı etiketinin karşıtlığı
  onProduct: 0.35,                       // yazının ürünün üstüne gelen payı
  mark: 1.5, markTint: 0.22,            // logonun zemininden ayrılması (en ayrı %8): karşıtlık ve renk farkı
  strip: 0.008, sip: 0.62,               // yüzün keskin kenarlı yanık şeridi (kusursuz 6 filmde en çok 0,005) ve yerken yüzün görünen payı
  burnt: 0.4,                            // oyuncunun kendi piksellerinden yanmış olanların payı
  labelRead: 70, partIn: 0.8,            // etiketin okunduğu en büyük açı (°); makronun konusunun kadrajda kalması gereken payı
  labelEdge: 84,                         // etiketin ucunun kameraya açısı (°): 90 silüettir
  shotKeep: 0.9,                         // ekran görüntüsünün eninden ekranda kalan pay
  spine: 120, nape: 140, buried: 0.35, front: 0.16,  // grup çekimi: konuşanın ensesi (nape: konuştuğuna dönen doğal olarak yarı arkasını döner), iş yapanın sırtı (°), iş yapanın görünen payı, öndeki ağacın kapattığı pay
  back: 110, backArea: 0.015,            // ekranlı aygıtın arkası: açı (°) ve kadrajdaki alanı
  goneIn: 0.5, goneArea: 0.06,           // kadrajdan çıkan ürün: içeride kalan payı ve alanı (yakın çekim kadrajı doldurur, sayılmaz)
  frames: 180,                           // `--every` verilmediyse bakılan karelerin üst sınırı (uzun filmde aralık açılır)
  read: 24,                              // okuma hızı (harf/sn)
};

/**
 * Çizilecek kareler: her adımın %25, %50 ve %75'i ile her `every` saniyede bir kare. `every` verilmezse 1 saniyedir; kare sayısı LIMITS.frames'i aşacaksa
 * aralık açılır ve adımların yalnız ortasına bakılır: uzun bir filmin denetimi de dakikalar sürmesin.
 */
export function plan(T, every = null) {
  const full = frameList(T, every ?? 1);
  if (every != null || full.length <= LIMITS.frames) return full;
  const half = LIMITS.frames / 2, S = T.segments, skip = Math.max(1, Math.ceil(S.length / half)), len = T.frames / T.fps, set = new Set([0, T.frames - 1]), put = (t) => set.add(Math.min(T.frames - 1, Math.max(0, Math.round(t * T.fps))));
  S.forEach((s, i) => { if (i % skip === 0) put((s.t0 + s.t1) / 2); });
  for (let i = 0, n = LIMITS.frames - set.size; i < n; i++) put((len * (i + 0.5)) / n);
  return [...set].sort((a, b) => a - b);
}
function frameList(T, every) {
  const set = new Set(), last = T.frames - 1, put = (t) => set.add(Math.min(last, Math.max(0, Math.round(t * T.fps))));
  for (const s of T.segments) for (const k of [0.25, 0.5, 0.75]) put(s.t0 + (s.t1 - s.t0) * k);
  if (T.kind === 'promo') for (const s of T.segments) if (s.t0) put(s.t0 + 0.25); // sahne değişimi: dönen aygıtın arkası yalnız burada görünür
  for (let t = 0; t * T.fps <= last; t += every) put(t);
  return [...set].sort((a, b) => a - b);
}
export const shotAt = (T, t) => { let s = null; for (const x of T.shots) if (t >= x.t0 - 1e-6) s = x; return s; };
/** Bir karede ölçülecek oyuncular: çekimin adlandırdıkları (grup çekiminde herkes). */
export const subjectsAt = (T, t) => (shotAt(T, t)?.on ?? []).filter((n, i, a) => a.indexOf(n) === i);

/** Ölçümlerden bulgular. S: [kare ölçümü], T: çizelge, subs: altyazı ölçüleri. Döner: [{ level, code, where, time, frame, message, fix }]. Saf. */
export function judge(S, T, subs = []) {
  const out = [], segs = T.segments.length ? T.segments : [{ name: null, t0: 0, t1: T.frames / T.fps }], len = T.frames / T.fps;
  const add = (level, code, seg, frame, message, fix, text = null) => out.push({ ...(text && { text }), level, code, where: seg?.name ?? null, time: Math.round((frame / T.fps) * 100) / 100, frame, message, fix });
  const time = (s) => s.frame / T.fps, onCard = (t) => T.cards.some(([a, b]) => t >= a && t <= b), edge = (t) => t < 0.6 || t > len - 0.9;
  const at = (t) => segs.find((g) => t >= g.t0 - 1e-6 && t < g.t1 - 1e-6) ?? segs.at(-1);
  const swap = (s) => T.kind === 'promo' && segs.some((g) => g.t0 && time(s) >= g.t0 && time(s) < g.t0 + 0.3); // reklamda sahne değişiminin ilk anları: yazılar kayar, yalnız aygıtın arkasına bakılır
  const inSeg = segs.map((g) => S.filter((s) => at(time(s)) === g && !swap(s)));
  /** Bir bölümün ardışık örneklerinde süren kusuru bulur (tek örneklik anlar geçiş sayılır). worst: en kötü örneği seçen ölçü. */
  const lasting = (list, test, worst) => {
    let best = null, run = [];
    const close = () => { if (run.length && run.length >= Math.min(2, list.length) && (!best || run.length > best.length)) best = run; run = []; };
    for (const s of list) if (test(s)) run.push(s); else close();
    close();
    return best && { run: best, s: best.reduce((p, q) => (worst(q) > worst(p) ? q : p)) };
  };

  segs.forEach((g, gi) => {
    const all = inSeg[gi], clear = all.filter((s) => !onCard(time(s)) && !edge(time(s)));
    // ── Pozlama ──
    const burnt = lasting(clear, (s) => s.exposure.lost >= LIMITS.lostWarn, (s) => s.exposure.lost);
    if (burnt) add(burnt.s.exposure.lost >= LIMITS.lostError ? 'error' : 'warning', 'blown-out', g, burnt.s.frame, `${pct(burnt.s.exposure.lost)} of the frame is blown out: detail is lost in white`, T.kind === 'screenplay' ? 'add "exposure": "auto" to the film, or a number below 1 such as "exposure": 0.6' : T.kind === 'promo' ? 'on the light stage lower "stage.grade.exposure" (0.7) or "stage.glow.power"; in a flat ad choose darker "brand.colors.bg"' : 'add exposure: "auto" to the composition, or lower renderer.toneMappingExposure and the lights');
    const dark = lasting(clear.filter((s) => time(s) >= 1.2), (s) => isDark(s.exposure, T.kind !== 'code') && (T.kind !== 'promo' || s.exposure.high < LIMITS.dimHigh), /* ilk saniye: açılış; kodla yazılan karanlık bir açılış (uzay, gece) seçimdir, yalnız simsiyahı söylenir */ (s) => -s.exposure.mean);
    if (dark) add('warning', 'too-dark', g, dark.s.frame, `${darkText(dark.s.exposure)}`, T.kind === 'promo' ? AD_LIGHT : 'raise the lights or the exposure ("exposure": "auto" does it per shot); ignore this for a scene that is meant to be dark');
    const flat = !dark && lasting(clear, (s) => s.exposure.contrast < LIMITS.flat, (s) => -s.exposure.contrast);
    if (flat) add('warning', 'low-contrast', g, flat.s.frame, `the picture has almost no contrast: brightness spans ${pct(flat.s.exposure.contrast)} of the range`, 'separate the subject from the background with light or colour, or thin the fog');

    // ── Kamera ve kadraj ──
    const inside = lasting(all, (s) => !!s.inside && !onCard(time(s)), () => 0);
    if (inside) add('error', 'camera-inside', g, inside.s.frame, `the camera is inside ${inside.s.inside === 'an object' ? 'an object' : `"${inside.s.inside}"`}`, 'move the camera out: another "az" or a "zoom" above 1 on the shot, or move the object');
    const names = [...new Set(all.flatMap((s) => Object.keys(s.actors ?? {})))];
    for (const n of names) {
      const moving = (t) => T.moves.some((m) => m.who === n && t >= m.t0 - 0.1 && t <= m.t1 + 0.1), prop = T.props.includes(n);
      const list = clear.filter((s) => s.actors[n] && !s.transition), still = list.filter((s) => !moving(time(s))), shot = (s) => shotAt(T, time(s)) ?? { type: 'wide', on: [] };
      const F = (s) => s.actors[n], tight = (s) => ['close', 'medium'].includes(shot(s).type), front = (s) => shot(s).type === 'over' && shot(s).on[0] === n;
      const label = (s) => `${shot(s).type}${shot(s).named || tight(s) ? `:${shot(s).on.join(',')}` : ''} shot`;
      if (prop && !still.some((s) => shot(s).named)) continue; // adı verilmemiş eşya kadrajda olmak zorunda değil
      const gone = lasting(still, (s) => F(s).inFrame < 0.15 && !front(s), (s) => -F(s).inFrame);
      if (gone) { add('error', 'out-of-frame', g, gone.s.frame, `${n} is outside the frame in the ${label(gone.s)}`, `name who must be seen ("two:${n},…"), move ${n} closer with "at" or walk, or pull back with "zoom" above 1`); continue; }
      const cut = lasting(still, (s) => !front(s) && (F(s).headIn != null ? F(s).headIn < (tight(s) ? 0.7 : 0.8) : !tight(s) && F(s).inFrame < 0.6), (s) => -(F(s).headIn ?? F(s).inFrame));
      if (cut) add('warning', 'cropped', g, cut.s.frame, `${n}'s ${F(cut.s).headIn != null ? 'head' : 'body'} is cut by the edge of the frame in the ${label(cut.s)} (${pct(F(cut.s).headIn ?? F(cut.s).inFrame)} visible)`, 'use "zoom" above 1 on the shot, or keep the character nearer to the others');
      const off = (s) => /^(room (back|front|left|right)|hall|the (front|side) door)$/.test(F(s).by ?? F(s).piece ?? ''); // kapının ardındaki oyuncu: duvarın arkasında olması kusur değildir
      const hid = lasting(list, (s) => !front(s) && !off(s) && F(s).headSeen != null && F(s).headIn > 0.3 && F(s).headSeen < (tight(s) || shot(s).type === 'over' ? 0.6 : F(s).by && F(s).headSize > 0.09 ? 0.5 : 0.35), (s) => -F(s).headSeen);
      if (hid) {
        const f = F(hid.s), by = f.by ?? f.piece, hard = f.headSeen < 0.35 && (tight(hid.s) || shot(hid.s).type === 'over');
        add(hard ? 'error' : 'warning', 'occluded', g, hid.s.frame, `${n}'s face is ${pct(1 - f.headSeen)} hidden behind ${by ? `"${by}"` : 'the set'} in the ${label(hid.s)}`, `look from another side ("shot": { "type": "${shot(hid.s).type}", "on": ${JSON.stringify(shot(hid.s).on.length > 1 ? shot(hid.s).on : n)}, "az": 30 }) or move ${by ?? n}`);
      }
      const lamp = !hid && lasting(list, (s) => F(s).lamp > LIMITS.lamp && F(s).headIn > 0.6, (s) => F(s).lamp);
      if (lamp) add('warning', 'occluded', g, lamp.s.frame, `a hanging lamp sits right on ${n}'s head in the ${label(lamp.s)}`, `move ${n} a step to the side, or turn the camera with "az"`);
      const white = !burnt && lasting(list, (s) => F(s).burnt > LIMITS.burnt, (s) => F(s).burnt);
      if (white) add('warning', 'blown-out', g, white.s.frame, `${pct(F(white.s).burnt)} of ${n} is burnt to white against a darker set`, 'lower "exposure" (a number such as 0.6), or give the character a darker "color"');
      const skin = lasting(list, (s) => F(s).neon > LIMITS.strip, (s) => F(s).neon);
      if (skin) add('warning', 'burnt-skin', g, skin.s.frame, `a hard bright strip burns on the skin of ${n} (${(F(skin.s).neon * 100).toFixed(1)}% of the face)`, 'turn the camera or the character away from the low sun ("az"), choose another "time", or lower "exposure"');
      const bite = (s) => (T.eats ?? []).find((e) => e.who === n && e.what && time(s) >= e.t0 && time(s) <= e.t1), veil = lasting(list, (s) => bite(s) && F(s).by === bite(s).what && F(s).headSeen < LIMITS.sip, (s) => -F(s).headSeen);
      if (veil) add('warning', 'prop-over-face', g, veil.s.frame, `"${bite(veil.s).what}" covers ${pct(1 - F(veil.s).headSeen)} of ${n}'s face while ${n} eats or drinks`, 'look from the side ("az": 35 or -35), or give the prop a smaller "scale"');
      const talking = (s) => T.lines.some((l) => l.who === n && time(s) >= l.start && time(s) <= l.end);
      const away = lasting(list, (s) => shot(s).on[0] === n && (shot(s).type === 'close' ? F(s).turned > (talking(s) ? 80 : 95) : shot(s).type === 'medium' && talking(s) && F(s).turned > 80), (s) => F(s).turned); // konuşan, medium'da da profilden öteye dönmemeli
      if (away) add('warning', 'facing-away', g, away.s.frame, `${n} is turned ${Math.round(F(away.s).turned)}° away from the camera in the ${shot(away.s).type} shot`, `add "${n}": ["look", "camera"], or turn the camera with "az"`);
      // Grup çekiminde iş yapan oyuncu: seyirci yüzünü ve işini görmeli. Sırtı dönük yiyen, gülen ya da gövdesi bir ağacın arkasında kalan söylenir.
      const doing = (s) => (T.acts ?? []).find((x) => x.who === n && time(s) > x.t0 + 0.2 && time(s) < x.t1 - 0.1), broad = (s) => ['wide', 'high', 'two', 'full', 'low'].includes(shot(s).type);
      const spine = lasting(still, (s) => broad(s) && doing(s) && !talking(s) && F(s).inFrame > 0.5 && F(s).turned > LIMITS.spine, (s) => F(s).turned);
      if (spine) add('warning', 'facing-away', g, spine.s.frame, `${n} does "${doing(spine.s).type}" with the back to the camera (turned ${Math.round(F(spine.s).turned)}°) in the ${label(spine.s)}`, `add "${n}": ["look", "camera"] before it, drop the "then" of the walk, or turn the camera with "az"`);
      const mute = !spine && lasting(list, (s) => (broad(s) || shot(s).type === 'over') && !front(s) && T.lines.some((l) => l.who === n && !l.thing && time(s) >= l.start + 0.6 && time(s) <= l.end) && F(s).inFrame > 0.5 && F(s).turned > LIMITS.nape, (s) => F(s).turned); // konuşanın ensesi: sözün başında dönmekte olan ve eşyaya konuşan (dolaptaki pasta) sayılmaz
      if (mute) add('warning', 'facing-away', g, mute.s.frame, `${n} speaks with the back to the camera (turned ${Math.round(F(mute.s).turned)}°) in the ${label(mute.s)}`, `use "close:${n}" for the line, turn the camera with "az" (60 or -60), or write ["say", { "text": "…", "to": "camera" }]`);
      const buried = !hid && lasting(list, (s) => broad(s) && !off(s) && (doing(s) || talking(s) || moving(time(s))) && F(s).inFrame > 0.5 && F(s).seen < LIMITS.buried, (s) => -F(s).seen);
      if (buried) { const f = F(buried.s); add('warning', 'occluded', g, buried.s.frame, `${pct(1 - f.seen)} of ${n} is hidden behind ${f.front ? `"${f.front}"` : 'the set'} in the ${label(buried.s)}`, `look from another side with "az", or move ${f.front ?? n}`); }
      const small = lasting(still, (s) => tight(s) && shot(s).on[0] === n && F(s).headIn > 0.6 && F(s).headSize < (shot(s).type === 'close' ? 0.22 : 0.13) * Math.min(1, Math.max(0.6, T.width / T.height)), (s) => -F(s).headSize);
      if (small) add('warning', 'too-small', g, small.s.frame, `${n}'s head is only ${pct(F(small.s).headSize)} of the frame height in the ${label(small.s)}`, 'use "zoom" below 1, or a "close" shot');
    }

    // ── Çekimin kendisi: kimi dışarıda bıraktı, önünde ne duruyor ──
    for (const s of T.shots) if (s.t0 >= g.t0 - 1e-6 && s.t0 < g.t1 - 1e-6) {
      const f = Math.round(((s.t0 + s.t1) / 2) * T.fps);
      if (s.left?.length) add('warning', 'out-of-frame', g, f, `the ${s.type} shot has no room for everybody in this format: ${s.left.join(', ')} ${s.left.length > 1 ? 'are' : 'is'} left out`, 'put the characters closer together with "at", or show them in a shot of their own');
      if (s.front > LIMITS.front) add('warning', 'foreground', g, f, `a piece of the set stands in front of the camera and covers about ${pct(s.front)} of the ${s.type} shot`, 'turn the camera with "az", or move the characters away from the trees');
    }

    for (const s of T.titles ?? []) if (s.sign && s.t0 >= g.t0 - 1e-6 && s.t0 < g.t1 - 1e-6) add('warning', 'text-over-sign', g, Math.round(((s.t0 + s.t1) / 2) * T.fps), `the title ${quote(s.text)} lies over a board with writing on it (${pct(s.sign)} of the title), and the two texts run into each other`, 'keep "titleScrim" on, or turn the camera with "az"');

    // ── Reklam: ürün ve aygıt ──
    const every = S.filter((s) => at(time(s)) === g);
    for (const n of new Set(every.flatMap((s) => (s.products ?? []).map((p) => p.name)))) {
      const list = every.filter((s) => !edge(time(s))).map((s) => ({ s, frame: s.frame, p: (s.products ?? []).filter((p) => p.name === n).sort((p, q) => q.area - p.area)[0] })).filter((x) => x.p);
      const back = list.filter((x) => x.p.turned > LIMITS.back && x.p.area > LIMITS.backArea).sort((p, q) => q.p.turned - p.p.turned)[0];
      if (back) add('warning', 'device-back', g, back.frame, `the ${n} shows its blank back to the camera (turned ${Math.round(back.p.turned)}°)`, 'keep the same screen in neighbouring scenes, or make the scene longer so that the turn is quick; in code, keep the turn below 90°');
      const gone = lasting(list.filter((x) => !swap(x.s) && !x.s.products.some((p) => p.inFrame > LIMITS.goneIn && p.area > 0.02) /* yanındaki aygıt kadrajda: bu bilerek çekilmiştir */), (x) => x.p.inFrame > 0.02 && /* bütünüyle dışarıdaysa bilerek çekilmiştir */ x.p.inFrame < LIMITS.goneIn && x.p.area < LIMITS.goneArea, (x) => -x.p.inFrame);
      if (gone) add('warning', 'product-out-of-frame', g, gone.s.frame, `only ${pct(gone.s.p.inFrame)} of the ${n} is inside the frame`, 'shorten the text beside it, or use another "format" for this ad');
    }

    const shots = every.filter((s) => !edge(time(s))).flatMap((s) => (s.products ?? []).filter((p) => p.shot && p.shot.keep < LIMITS.shotKeep && p.area > 0.02).map((p) => ({ s, p: p.shot })));
    for (const file of new Set(shots.map((x) => x.p.file))) { const { s, p } = shots.find((x) => x.p.file === file); add('warning', 'screenshot-shape', g, s.frame, `${quote(p.file)}${p.size[0] ? ` is ${p.size[0]}×${p.size[1]}` : ''} and does not fit the ${p.device}: ${pct(1 - p.keep)} of its width is cut off`, `use a picture of ${p.want[0]}×${p.want[1]} (the same shape at any size; taller ones scroll): vithree capture <url> --device ${p.device === 'browser' ? 'laptop' : p.device}`, file); }
    if (g.part || LABELLED.includes(g.what)) {
      const cut = lasting(all.filter((s) => !edge(time(s))).map((s) => ({ s, frame: s.frame, p: (s.products ?? []).find((p) => p.label) })).filter((x) => x.p), (x) => (g.part && g.part !== 'label' ? x.p.label.split && x.p.label.angle < LIMITS.labelRead : x.p.label.angle > LIMITS.labelEdge || (g.part === 'label' && x.p.label.out)), (x) => x.p.label.angle);
      if (cut) add('warning', 'label-cut', g, cut.s.frame, `the label of the ${cut.s.p.name} is cut by the ${cut.s.p.label.angle > LIMITS.labelEdge ? 'edge of the product' : 'edge of the frame'}`, g.part && g.part !== 'label' ? 'show another "part" in this scene, or use a wider "format"' : 'use a shorter "label", or another "from" for this scene');
      const part = g.part && lasting(all.filter((s) => !edge(time(s))).map((s) => ({ s, frame: s.frame, p: (s.products ?? []).find((p) => p.places?.[g.part] != null) })).filter((x) => x.p), (x) => x.p.places[g.part] < LIMITS.partIn, (x) => -x.p.places[g.part]);
      if (part) add('warning', 'part-cut', g, part.s.frame, `the ${g.part} of the ${part.s.p.name} is what this scene shows, but only ${pct(part.s.p.places[g.part])} of it is inside the frame`, 'shorten the text of this scene, or use another "format"');
    }
    for (const what of new Set(every.flatMap((s) => (s.marks ?? []).map((m) => m.what)))) {
      const off = every.map((s) => ({ s, m: s.marks?.filter((m) => m.what === what).sort((p, q) => p.inside - q.inside)[0] })).filter((x) => x.m && x.m.inside < 1).sort((p, q) => p.m.inside - q.m.inside)[0];
      if (off) add('error', 'target-out-of-frame', g, off.s.frame, `the ${what} on the ${off.m.device} is ${off.m.inside > 0 ? 'partly ' : ''}outside the frame`, what === 'highlight' ? 'add a "zoom" on the same part, or make the "highlight" smaller' : what === 'callout target' ? 'point "at" a place nearer to the middle of the screen' : 'add a "zoom" that contains the place the cursor clicks, or remove the one that leaves it out');
    }
    const mark = lasting(all.filter((s) => !edge(time(s))).map((s) => ({ s, frame: s.frame, m: (s.parts ?? []).find((p) => p.kind === 'logo' && p.mark)?.mark })).filter((x) => x.m), (x) => x.m.ratio < LIMITS.mark && x.m.tint < LIMITS.markTint, (x) => -x.m.ratio);
    if (mark) add('warning', 'logo-contrast', g, mark.s.frame, `the logo almost disappears into the background: contrast ${mark.s.m.ratio.toFixed(1)}:1`, 'use a light (or dark) version of the logo, or change "brand.colors.bg"');

    // ── Yazılar: birbirinin, düğmenin, göstergenin ya da ürünün üstünde ──
    const pairs = new Map();
    for (const s of all.filter((x) => !edge(time(x)))) {
      const L = s.texts.filter((t) => t.kind === 'text'), put = (a, b, what) => { const k = `${a.text}|${what}`; if (!pairs.has(k)) pairs.set(k, { a, what, frames: [] }); pairs.get(k).frames.push(s.frame); };
      L.forEach((a, i) => {
        for (const b of L.slice(i + 1)) if (crosses(a.box, b.box, 0.3)) put(a, b, `the text ${quote(b.text)}`);
        for (const p of s.parts ?? []) if (p.kind !== 'product' && p.text !== a.text && !(p.text && a.on) && crosses(a.box, room(p.box, (a.box[3] - a.box[1]) * 0.2), 0.15)) put(a, p, `the ${p.kind}${p.text ? ` ${quote(p.text)}` : ''}`);
      });
    }
    for (const { a, what, frames } of pairs.values()) if (frames.length >= Math.min(2, all.length)) add('error', 'text-overlap', g, frames[0], `text ${quote(a.text)} runs into ${what}`, 'shorten the text of this scene, split it into two scenes, or use a "format" with more room', a.text);
    if (T.kind === 'promo') judgeAd(clear, (level, code, frame, message, fix) => add(level, code, g, frame, message, fix));
    if (T.kind === 'promo' && !MACRO.includes(g.what)) for (const text of new Set(all.flatMap((s) => s.texts.filter((t) => t.kind === 'text' && !t.on).map((t) => t.text)))) {
      const on = lasting(all.filter((s) => !edge(time(s))).map((s) => ({ s, frame: s.frame, t: s.texts.find((t) => t.kind === 'text' && t.text === text) })).filter((x) => x.t), (x) => x.t.over > LIMITS.onProduct, (x) => x.t.over);
      if (on) add('warning', 'text-over-product', g, on.s.frame, `text ${quote(text)} lies on the product: ${pct(on.s.t.over)} of it`, 'shorten the text, or give the scene a "callout" instead', text);
    }
    // Tek sözcükle biten yazı: aynı boyda, alt alta duran satırlar bir yazıdır.
    const last = all.filter((s) => !edge(time(s))).at(-1);
    for (const P of paragraphs(last?.texts ?? [])) {
      const end = P.at(-1), wide = Math.max(...P.map((t) => t.box[2] - t.box[0]));
      if (P.length > 1 && P.map((t) => t.text).join(' ').trim().split(/\s+/).length > 3 && !/\s/.test(end.text.trim()) && P.some((t) => /\s/.test(t.text.trim())) && end.box[2] - end.box[0] < wide * LIMITS.orphan) add('warning', 'text-orphan', g, last.frame, `${quote(P.map((t) => t.text).join(' / '), 60)} leaves one word alone on its last line`, 'reword it, or break the line yourself with \\n in the text', end.text);
    }

    // ── Yazılar ──
    for (const key of new Set(all.flatMap((s) => s.texts.map((t) => `${t.kind}|${t.text}`)))) {
      const own = all.filter((s) => !edge(time(s))).map((s) => ({ s, t: s.texts.find((t) => `${t.kind}|${t.text}` === key), frame: s.frame })).filter((x) => x.t), what = (x) => `${x.t.kind === 'subtitle' ? 'subtitle' : 'text'} ${quote(x.t.text)}`;
      if (!own.length) continue;
      if (own[0].t.kind === 'tag') { // konuşmacı etiketi: yalnız karşıtlık
        const dim = lasting(own, (x) => x.t.ratio != null && x.t.ratio < LIMITS.tag, (x) => -x.t.ratio);
        if (dim) add('warning', 'name-tag-contrast', g, dim.s.frame, `the name ${quote(dim.s.t.text)} in the subtitle is hard to read: contrast ${dim.s.t.ratio.toFixed(1)}:1 against its background`, 'give the character a lighter "labelColor", e.g. "labelColor": "#ffd98a", or hide names with "subtitles": { "speaker": false }', dim.s.t.text);
        continue;
      }
      const small = own.find((x) => x.t.size && (x.t.size * T.height) / Math.min(T.width, T.height) < LIMITS.tiny);
      if (small) add('warning', 'text-too-small', g, small.frame, `${what(small)} is ${Math.round(small.t.size * T.height)} px high in a ${T.width}×${T.height} video: too small on a phone`, 'shorten it so that it can be drawn larger', small.t.text);
      const ui = T.width / T.height < LIMITS.tall && lasting(own, (x) => x.t.box[3] > LIMITS.uiTop || x.t.box[1] < LIMITS.uiBottom, (x) => Math.max(x.t.box[3], 1 - x.t.box[1]));
      if (ui) add('warning', 'text-under-ui', g, ui.s.frame, `${what(ui.s)} is in the ${ui.s.t.box[3] > LIMITS.uiTop ? 'top' : 'bottom'} strip, where Reels, TikTok and Shorts draw their own buttons and captions`, ui.s.t.kind === 'subtitle' ? 'use "subtitles": { "position": "middle" }' : 'shorten the text of this scene so that the column ends higher', ui.s.t.text);
      const faint = lasting(own, (x) => x.t.ratio != null && (x.t.ratio < need(x.t) || x.t.weak > LIMITS.textWeak), (x) => -x.t.ratio);
      if (faint) { const t = faint.s.t, whole = t.ratio < need(t); add(t.ratio < LIMITS.textError ? 'error' : 'warning', 'text-contrast', g, faint.s.frame, `${what(faint.s)} is hard to read: contrast ${t.ratio.toFixed(1)}:1 against what is behind it${whole ? '' : `, and ${pct(t.weak)} of it is below 1.5:1`}`, t.kind === 'subtitle' ? 'turn the box back on, or give "subtitles" a "stroke" and a "shadow"' : T.kind === 'code' ? 'give textPlane a stroke, shadow or backdrop' : 'change the text or background colour, or keep "titleScrim" on', t.kind === 'text' ? quote(t.text) : null); }
      const off = lasting(own, (x) => { const [a, b, c, d] = x.t.box, m = x.t.on ? 0.01 : LIMITS.safe; return a < m || b < m || c > 1 - m || d > 1 - m; }, (x) => Math.max(-x.t.box[0], -x.t.box[1], x.t.box[2] - 1, x.t.box[3] - 1));
      if (off) { const b = off.s.t.box, cut = b[0] <= 0.001 || b[1] <= 0.001 || b[2] >= 0.999 || b[3] >= 0.999; add(cut ? 'error' : 'warning', 'text-safe-area', g, off.s.frame, `${what(off.s)} ${cut ? 'runs off the edge of the frame' : 'sits closer to the edge than the title-safe area'}`, 'shorten it, make it smaller, or split it in two'); }
      const face = lasting(own.filter((x) => !onCard(time(x.s))), (x) => (x.s.faces ?? []).some((f) => cover(x.t.box, f.box) > (x.t.kind === 'subtitle' ? LIMITS.faceLine : LIMITS.faceCover)), () => 0);
      if (face) { const f = face.s.s.faces.map((q) => [q.name, cover(face.s.t.box, q.box)]).sort((p, q) => q[1] - p[1])[0]; add('warning', 'text-over-face', g, face.s.frame, `${what(face.s)} covers ${pct(f[1])} of ${f[0]}'s face`, face.s.t.kind === 'subtitle' ? 'use "subtitles": { "position": "top" }, or a wider shot' : 'put the title on a "wide" shot'); }
    }
    for (const s of all) { // başlık ile altyazı üst üste
      const sub = s.texts.filter((t) => t.kind === 'subtitle'), txt = s.texts.filter((t) => t.kind === 'text');
      const hit = sub.flatMap((a) => txt.map((b) => [a, b])).find(([a, b]) => cover(a.box, b.box) > 0.15 || cover(b.box, a.box) > 0.15);
      if (hit) { add('warning', 'text-overlap', g, s.frame, `subtitle ${quote(hit[0].text)} overlaps the text ${quote(hit[1].text)}`, 'move one of them: "subtitles": { "position": … }, or speak the line in the next step'); break; }
    }
  });

  // ── Zamanlama ve içerik ──
  const segOf = (t) => at(t);
  // İç içe geçen oyuncular (bkz. film.js → findClashes): aynı ikili bir kez, en uzun anıyla bildirilir.
  const pairs = new Map(); for (const c of T.clashes ?? []) { const k = `${c.who}|${c.by}`; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push(c); }
  for (const list of pairs.values()) {
    const c = list.reduce((a, b) => (b.t1 - b.t0 > a.t1 - a.t0 ? b : a)), who = c.walking.length ? c.walking[0] : c.who, by = who === c.who ? c.by : c.who, stays = c.t1 - c.t0;
    const thing = T.moves.some((m) => m.who === by) || !/^(the|a) /.test(by) ? `"${by}"` : by;
    add('warning', 'intersect', segOf((c.t0 + c.t1) / 2), Math.round(((c.t0 + c.t1) / 2) * T.fps), `${who} ${c.walking.length ? 'walks through' : 'stands inside'} ${thing} for ${sec(stays)} (${sec(c.t0)} to ${sec(c.t1)})${list.length > 1 ? `, and ${list.length - 1} more time${list.length > 2 ? 's' : ''}` : ''}`, /^(the|a) /.test(by) ? `move ${who} away from it with "at" or another "to"` : `give them more room: another "at", or a "to" farther from ${by}`);
  }
  for (const l of T.lines) {
    const f = Math.round(l.start * T.fps);
    if (!l.last && l.end > l.stepEnd + 0.12) {
      const clash = T.lines.find((o) => o !== l && o.start > l.start + 0.05 && o.start < l.end - 0.1 && o.start >= l.stepEnd - 0.05);
      add(clash ? 'error' : 'warning', 'line-too-long', segOf(l.start), f, `${l.who}'s line ${quote(l.text)} takes ${sec(l.end - l.start)} but its step ends ${sec(l.end - l.stepEnd)} earlier${clash ? `, so ${clash.who} talks over it` : ''}`, 'remove "for" from the step (a step waits for its line), make it longer, or shorten the line');
    } else if (l.last && l.end > len - 0.2) add('error', 'line-cut', segOf(l.start), f, `${l.who}'s line ${quote(l.text)} is cut off by the end of the film`, 'remove "for" from the last step or raise "tail"');
  }
  const spoken = T.lines.filter((l) => l.text), dub = spoken.filter((l) => l.recorded), miss = spoken.filter((l) => !l.recorded);
  if (dub.length && miss.length) add('warning', 'missing-recording', segOf(miss[0].start), Math.round(miss[0].start * T.fps), `${miss.length} of ${spoken.length} lines have no recording and fall back to the synthesized voice: ${miss.slice(0, 3).map((l) => `${l.who} ${quote(l.text, 26)}`).join(', ')}${miss.length > 3 ? ', …' : ''}`, `record them: vithree voice ${T.id}`);
  for (const l of T.stale ?? []) { const at0 = T.lines.find((x) => x.text === l.text)?.start ?? 0; add('warning', 'stale-recording', segOf(at0), Math.round(at0 * T.fps), `${quote(l.text)} was edited after it was recorded: the old take still says ${quote(l.recorded ?? '')}`, `record it again: vithree voice ${T.id}`); }
  for (const e of T.eats ?? []) if (!e.what && e.miss) add('warning', 'uneaten', segOf(e.t0), Math.round(e.t0 * T.fps), `${e.who} eats, but holds nothing: "${e.miss}" lies out of reach and stays whole`, `let ${e.who} walk up to "${e.miss}" first, or "pick" it up`);
  const shownFor = (s) => (s.to - s.from - s.late) / T.fps;
  for (const s of subs) {
    const g = segOf(s.from / T.fps);
    if (!s.fits) add('error', 'subtitle-too-long', g, s.from, `subtitle ${quote(s.text)} does not fit: ${s.width} px wide, ${s.max} px available`, 'one word is wider than the subtitle: shorten it, or lower "size" in "subtitles"');
    if (s.hidden) add('error', 'subtitle-hidden', g, s.from, `subtitle ${quote(s.text)} is never shown: two other lines are on screen for its whole length`, 'let at most two characters speak at once');
    else if (s.late > T.fps * 0.75) add('warning', 'subtitle-late', g, s.from, `subtitle ${quote(s.text)} appears ${sec(s.late / T.fps)} late: two other lines are still on screen`, 'let at most two characters speak at once');
    else if (s.text.length / Math.max(0.1, shownFor(s)) > LIMITS.read) add('warning', 'subtitle-too-fast', g, s.from, `subtitle ${quote(s.text)} is on screen for ${sec(shownFor(s))}: ${Math.round(s.text.length / shownFor(s))} characters per second`, 'shorten the line or slow the voice down');
  }
  // Ölü an: art arda örnekler neredeyse aynı.
  let from = null, prev = null;
  const dead = (to) => { if (from != null && time(to) - time(from) >= LIMITS.dead) add('warning', 'dead-air', segOf(time(from)), from.frame, `nothing moves for ${sec(time(to) - time(from))} (${sec(time(from))} to ${sec(time(to))})`, 'cut it shorter, or add a camera push, an action or a new shot'); from = null; };
  for (const s of S) { if (prev) { const d = signatureDiff(prev.sig, s.sig); if (d.mean < LIMITS.deadDiff && d.max < LIMITS.deadMax) from ??= prev; else dead(prev); } prev = s; }
  if (prev) dead(prev);
  if (T.kind === 'screenplay' && S[0]?.frame === 0 && S[0].exposure.mean > 0.05) add('warning', 'first-frame', segs[0], 0, 'the first frame is not black: the film does not fade in', 'films fade in by themselves; check a custom "setup"');
  if (T.audio && T.audio.peak < 0.004) add('error', 'silent', null, 0, 'the soundtrack is silent', 'check the audio of the film: npm run audio <id>');
  else if (T.muted) add('note', 'no-audio', null, 0, 'the sound of a film over two minutes is not checked here: it takes minutes to make', `npm run audio ${T.id} -- --report`);
  else if (!T.audio) add('note', 'no-audio', null, 0, 'the film has no sound', 'fine for a muted loop; otherwise add an audio(ctx) function to the composition');

  // Aynı kusur art arda adımlarda sürüyorsa (tek uzun çekim) bir kez bildirilir.
  const rank = { error: 0, warning: 1, note: 2 }, kept = [];
  for (const i of out) {
    const same = kept.find((k) => k.code === i.code && (i.text && k.text ? k.level === i.level : k.message.replace(/[\d.]+/g, '#') === i.message.replace(/[\d.]+/g, '#')) && ['text-contrast', 'text-overlap', 'text-over-product', 'text-orphan', 'text-too-small', 'text-under-ui', 'name-tag-contrast', 'device-back', 'screenshot-shape', 'label-cut', 'part-cut', 'target-out-of-frame', 'logo-contrast', 'product-out-of-frame', 'text-safe-area', 'text-over-face', 'blown-out', 'too-dark', 'low-contrast', 'occluded', 'cropped', 'out-of-frame', 'camera-inside', 'too-small', 'facing-away'].includes(i.code));
    if (same) { (same.also ??= []).push(i.text && i.text !== same.text ? `${i.text}${i.where ? `, ${i.where}` : ''}` : i.where ?? sec(i.time)); if (rank[i.level] < rank[same.level]) same.level = i.level; } else kept.push(i);
  }
  return kept.sort((a, b) => rank[a.level] - rank[b.level] || a.frame - b.frame);
}
const need = (t) => (t.tint > LIMITS.tint ? LIMITS.textTinted : t.box[3] - t.box[1] >= LIMITS.large ? LIMITS.textLarge : LIMITS.textRatio);
/** Yazının ürünün önünde ya da ürünsüz durduğu sahne türleri. Işık sahnesinin yakın çekimleri (detail, splash, spray) burada değildir: orada yazının altında bir perde vardır, örtülen ürün sayılmaz. */
const LABELLED = ['hero', 'feature', 'stat', 'cta']; // ürünün bütünüyle göründüğü sahneler: etiketi okunur
const MACRO = ['text', 'quote', 'countdown', 'before-after', 'compare'];
/** Bir parçanın çevresinde yazının girmemesi gereken pay: değen yazı da üst üste binmiş gibi okunur. */
const room = ([a, b, c, d], m) => [a, b - m, c, d + m];
/** İki kutu gerçekten kesişiyor mu? v: kısa olanın yüksekliğinden kesişmesi gereken pay (alt alta satırların kuyrukları değebilir). */
const crosses = (a, b, v) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w > 0.03 * Math.min(a[2] - a[0], b[2] - b[0]) && h > v * Math.min(a[3] - a[1], b[3] - b[1]); };
/** Aynı boyda, satır aralığıyla alt alta duran yazılar → [[satır, …]]. */
function paragraphs(texts) {
  const rows = texts.filter((t) => t.kind === 'text' && t.size && !t.on).sort((a, b) => b.base - a.base), out = [];
  for (const t of rows) {
    const P = out.find((p) => { const q = p.at(-1), gap = (q.base - t.base) / t.size; return Math.abs(q.size / t.size - 1) < 0.03 && gap > 0.8 && gap < 1.55 && t.box[0] < q.box[2] && t.box[2] > q.box[0]; });
    if (P) P.push(t); else out.push([t]);
  }
  return out;
}
const isDark = (e, dim = true) => (e.mean < LIMITS.darkMean && e.black > LIMITS.darkBlack) || (dim && e.mean < LIMITS.dimMean && e.high < LIMITS.dimHigh);
const darkText = (e, what = 'picture') => (e.black > LIMITS.darkBlack ? `the ${what} is almost black: mean brightness ${pct(e.mean)}, ${pct(e.black)} pure black` : `the ${what} is very dark: mean brightness ${pct(e.mean)}, and nothing in it is brighter than ${pct(e.high)}`);
/** b kutusunun a tarafından örtülen payı. */
const cover = (a, b) => (Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))) / Math.max(1e-9, (b[2] - b[0]) * (b[3] - b[1]));

const MOVING = new Set(['pop', 'foot-slide', 'camera-jerk', 'jump-cut', 'line-cross', 'penetration', 'lip-sync', 'stare', 'bystander-cut', 'flicker', 'shimmer']);
/** Titremenin arandığı kareler: seyrek denetimde uzun çekimlerin ortasından üçer kare (en çok 14 çekim), yoğun denetimde her çekimin tamamı. Geçişler, başlık ve kartların belirdiği anlar dışarıda kalır. */
export function flickerRanges(T, cuts, dense = false) {
  const last = T.frames - Math.round(T.fps * 1.2), first = Math.round(T.fps * 0.6), near = Math.round(T.fps * 0.75);
  const R = cuts.map(([a, b, via], i) => [Math.max(first, a + (via ? near : 1)), Math.min(last, b - (cuts[i + 1]?.[2] ? near : 1))]).filter(([a, b]) => b - a >= 4);
  if (dense) return R;
  const skip = Math.max(1, Math.ceil(R.length / 14));
  return R.filter((_, i) => i % skip === 0).map(([a, b]) => { const m = (a + b) >> 1; return [m - 1, m + 1]; });
}
function flickers(L) {
  const out = [], times = (n) => (n > 1 ? ` (${n} times)` : ''), F = L.filter((x) => x.flash > MOTION.flash), G = L.filter((x) => x.shimmer > MOTION.shimmer);
  if (F.length) { const x = F.reduce((a, b) => (b.flash > a.flash ? b : a)); out.push({ level: 'warning', code: 'flicker', frame: x.frame, message: `the brightness of the picture jumps by ${pct(x.flash)} in one frame inside a shot${times(F.length)}`, fix: 'give the film a fixed "exposure" (a number), or check the lights of a custom set' }); }
  if (G.length) { const x = G.reduce((a, b) => (b.shimmer > a.shimmer ? b : a)); out.push({ level: 'warning', code: 'shimmer', frame: x.at, message: `fine detail shimmers from frame to frame (${(x.shimmer * 100).toFixed(1)}% on average)${times(G.length)}`, fix: 'use a coarser pattern on the wall or floor, a closer shot, or "dof": true to soften the background' }); }
  return out;
}
/** Hareket bulgularını ötekilere katar: adımın adı ve saniyesi yazılır, aynı adımda zaten söylenmiş kusur (ve karelerin yalanladığı ölü an) atılır. Saf. */
export function merge(issues, motion, S, T) {
  const out = [...issues], at = (t) => T.segments.find((g) => t >= g.t0 - 1e-6 && t < g.t1 - 1e-6) ?? T.segments.at(-1);
  for (const m of motion) {
    const time = Math.round((m.frame / T.fps) * 100) / 100, where = at(time)?.name ?? null;
    if (m.code === 'dead-air') { const near = S.filter((s) => s.sig && s.frame >= m.frame && s.frame <= m.frame + LIMITS.dead * T.fps); if (issues.some((i) => i.code === 'dead-air') || near.some((s, i) => i && signatureDiff(near[i - 1].sig, s.sig).mean >= LIMITS.deadDiff)) continue; }
    if (issues.some((i) => i.code === m.code && i.where === where)) continue;
    const { also, ...rest } = m; out.push({ ...rest, where, time, ...(also && { also }) });
  }
  const rank = { error: 0, warning: 1, note: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || a.frame - b.frame);
}

/**
 * Saflık için yeniden çizilecek kareler: örneklerden eşit aralıklı en çok altısı ve iki sahnenin birlikte çizildiği geçiş karelerinden en çok altısı
 * (bir sahnenin hâli ötekinin çizimine en kolay orada karışır). Her biri ilk seferkinden başka bir karenin hemen ardından çizilir (`before`):
 * ilk seferde önünde bir önceki örnek vardı, şimdi o ikisinin ortasındaki, hiç ölçülmemiş kare (yakın ama başka bir hâl). Yalnız sırayı ters
 * çevirmek yetmez: bayat kalan bir hâl ikinci çizimde de aynen yinelenir (ormanın, geçişte öteki sahnenin gölgesini eski karede bırakan hatası
 * böyle gizleniyordu).
 */
export function pureFrames(S, n = 6) {
  const pick = new Set(); for (let i = 0; i < n; i++) pick.add(Math.round(((S.length - 1) * (i + 0.5)) / n));
  const mixed = S.map((s, i) => (s?.transition ? i : -1)).filter((i) => i >= 0); for (let i = 0, m = Math.min(n, mixed.length); i < m; i++) pick.add(mixed[Math.round(((mixed.length - 1) * i) / Math.max(1, m - 1))]);
  const mid = (a, b) => (a && b && Math.abs(a.frame - b.frame) > 1 ? Math.round((a.frame + b.frame) / 2) : null);
  return [...pick].filter((i) => S[i]?.hash != null).sort((a, b) => b - a).map((i) => ({ ...S[i], before: mid(S[i - 1], S[i]) ?? mid(S[i], S[i + 1]) ?? (S[i - 2] ?? S[i + 1])?.frame ?? null }));
}
/** İlk çizimle yeniden çizim farklıysa: kare, kendinden önce çizilene bağlı. Birkaç kare de olsa tek bulgu (ilk kare; ötekiler `also`). */
export function impure(first, redo, T) {
  const bad = first.map((s, i) => ({ s, r: redo[i] })).filter(({ s, r }) => r && r.hash !== s.hash).sort((a, b) => a.s.frame - b.s.frame);
  if (!bad.length) return [];
  const { s, r } = bad[0], time = Math.round((s.frame / T.fps) * 100) / 100, d = s.sig && r.sig ? signatureDiff(s.sig, r.sig) : null;
  return [{ level: 'error', code: 'impure', frame: s.frame, time, where: T.segments.find((g) => time >= g.t0 - 1e-6 && time < g.t1 - 1e-6)?.name ?? null,
    message: `frame ${s.frame} is drawn differently the second time${d && d.max >= 0.02 ? '' : ' (a small difference)'}: the picture depends on which frame was drawn before it`,
    fix: T.kind === 'code' ? 'make render(ctx) a pure function of ctx.frame: no Math.random(), no clock, nothing kept from the frame before' : 'this is a fault in vithree, not in the film: the render can differ from run to run; report it with the film',
    ...(bad.length > 1 && { also: bad.slice(1).map((b) => `frame ${b.s.frame}`) }) }];
}

/** Sayı olmayan ya da sonsuz pikseller (src/core/finite.js): tek bulgu; en bozuk kare, ötekiler `also`. Ortam ışığındaki bir tek piksel bile bütün oyuncuları ağartır. */
export function broken(S, T) {
  const bad = S.filter((s) => s.broken && s.broken.picture + s.broken.light > 0).sort((a, b) => b.broken.picture + b.broken.light - a.broken.picture - a.broken.light || a.frame - b.frame);
  if (!bad.length) return [];
  const { frame, broken: { picture, light } } = bad[0], time = Math.round((frame / T.fps) * 100) / 100, many = (n) => `${n} pixel${n === 1 ? '' : 's'}`;
  return [{ level: 'error', code: 'not-finite', frame, time, where: T.segments.find((g) => time >= g.t0 - 1e-6 && time < g.t1 - 1e-6)?.name ?? null,
    message: `a shader gives numbers that are not finite (${[picture && `${many(picture)} of the picture`, light && `${many(light)} of the light from the surroundings`].filter(Boolean).join(', ')}): they turn white or black, and the glow and the reflections spread them`,
    fix: T.kind === 'code' ? 'look in your own shaders for a division by zero, normalize() of a zero vector, or sqrt, log and pow of a negative number; keep the value in range with max()' : 'this is a fault in vithree, not in the film; report it with the film',
    ...(bad.length > 1 && { also: bad.slice(1).map((s) => `frame ${s.frame}`) }) }];
}

/** Ekran kartının reddettiği çizim: konsola yazılır, kare ise eksik parçayla sessizce çıkar. */
export const GL_REFUSED = /GL_INVALID_|GL ERROR/;
/** Reddedilen çizim varsa tek bulgu: ilk görüldüğü kare ve kartın sözü. */
export function refused(texts, frame, T) {
  if (!texts?.length) return [];
  const time = Math.round((frame / T.fps) * 100) / 100;
  return [{ level: 'error', code: 'gpu', frame, time, where: T.segments.find((g) => time >= g.t0 - 1e-6 && time < g.t1 - 1e-6)?.name ?? null,
    message: `the graphics card refused to draw part of the picture: ${texts[0].replace(/^\[\.WebGL-\w+\]\s*/, '').slice(0, 160)}`,
    fix: T.kind === 'code' ? 'something in this frame is missing: check the textures and uniforms of your own shaders' : 'this is a fault in vithree, not in the film: something in this frame is missing; report it with the film' }];
}

/** Açık bir render sayfasında (render.html?comp=…) denetimi çalıştırır. Döner: { id, frames, issues, errors, warnings }. */
export async function lintPage(page, { every = null, motion: dense = false, onStrip = null, onProgress, guard = (p) => p, crash = null } = {}) { // guard(söz, ne): dönmeyen kareyi bekletmez (bkz. vithree.js → within)
  const alive = (p) => (crash ? Promise.race([p, crash]) : p); // çöken sekmenin çağrısı hiç dönmez
  const t0 = Date.now(), { T, subs, motion = [], cuts = [] } = await alive(page.evaluate(() => window.__vithree.lintStart())), t1 = Date.now();
  const frames = plan(T, every), S = []; let glAt = null;
  for (const f of frames) {
    S.push(await guard(page.evaluate((f, subjects) => window.__vithree.lintFrame(f, subjects), f, subjectsAt(T, f / T.fps)), `frame ${f}`));
    if (glAt == null && page.vithreeGL?.length) glAt = f;
    onProgress?.(S.length, frames.length);
  }
  const t2 = Date.now();
  const flick = cuts.length ? await alive(page.evaluate((r, d) => window.__vithree.lintFlicker(r, d), flickerRanges(T, cuts, dense), dense)) : [];
  const t3 = Date.now();
  // Saflık: en çok on iki örnek kare, başka bir karenin ardından yeniden çizilir; pikseller ilk çizimdekiyle aynı olmalı.
  const again = pureFrames(S), redo = again.length > 1 ? await alive(page.evaluate((f) => window.__vithree.lintPure(f), again.map((s) => [s.before, s.frame]))) : [];
  const t4 = Date.now();
  const issues = merge([...judge(S, T, subs), ...impure(again, redo, T), ...broken(S, T), ...refused(page.vithreeGL, glAt ?? frames[0] ?? 0, T)], [...motion, ...flickers(flick)], S, T);
  if (dense && onStrip) { // her bulgunun art arda kareleri tek görselde
    let n = 0; for (const i of issues) if (MOVING.has(i.code) && n++ < 24) i.strip = await onStrip(i, await page.evaluate((o) => window.__vithree.strip(o), { frame: i.frame, label: `${T.id} · ${i.code} · ${sec(i.time)} · ${i.message}` }));
  }
  return { times: { motion: t1 - t0, frames: t2 - t1, flicker: t3 - t2, pure: t4 - t3 }, id: T.id, kind: T.kind, seconds: Math.round((T.frames / T.fps) * 100) / 100, sampled: frames.length, ...(every == null && frameList(T, 1).length > frames.length && { spaced: Math.round((T.frames / T.fps / frames.length) * 10) / 10 }), errors: issues.filter((i) => i.level === 'error').length, warnings: issues.filter((i) => i.level === 'warning').length, issues, samples: S, ...(flick.length && { flicker: flick }) };
}

/** Bulguların okunur dökümü. */
export function report(r) {
  const mark = { error: '✖', warning: '▲', note: '·' }, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = r.issues.map((i) => `  ${mark[i.level]} ${i.where ? `${i.where} · ` : ''}${sec(i.time)} · frame ${i.frame}  [${i.code}]\n      ${i.message}${i.also ? ` (also ${i.also.slice(0, 4).join('; ')}${i.also.length > 4 ? `; +${i.also.length - 4}` : ''})` : ''}\n      → ${i.fix}${i.strip ? `\n      ▦ ${i.strip}` : ''}`);
  return `${r.id}: ${r.errors || r.warnings ? `${many(r.errors, 'error')}, ${many(r.warnings, 'warning')}` : 'no problems found'} (${r.sampled} frames looked at, ${r.seconds} s${r.spaced ? `; a long film: about one frame every ${r.spaced} s, use --every 1 to look at more` : ''})${lines.length ? `\n${lines.join('\n')}` : ''}`;
}

/** `vithree still` için tek satırlık pozlama uyarısı; sorun yoksa null. */
export function stillWarning(s) {
  if (s.lost >= LIMITS.lostWarn) return `${pct(s.lost)} of the frame is blown out: detail is lost in white (try "exposure": "auto")`;
  if (isDark(s)) return `${darkText(s, 'frame')} (films fade in and out; otherwise raise the light or the exposure)`;
  if (s.contrast < LIMITS.flat) return `the frame has almost no contrast: brightness spans ${pct(s.contrast)} of the range`;
  return null;
}
