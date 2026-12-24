// vithree lint <film…> — filmi izleyemeyen (çoğu zaman bir yapay zekâ olan) yazar için: örnek kareleri çizer, ölçer ve
// bulduklarını adım, zaman, kare ve tek satırlık bir çözüm önerisiyle listeler.
//
// Ölçümler tarayıcıda yapılır (src/kit/lint.js); buradaki kurallar yalnızca düz veri okur ve saftır: judge(ölçümler, çizelge) → bulgular.
import { signatureDiff } from '../src/kit/lint.js';

const pct = (x) => `${Math.round(x * 100)}%`, sec = (t) => `${t.toFixed(1)} s`;
const quote = (s, n = 34) => `"${s.length > n ? `${s.slice(0, n - 1)}…` : s}"`;

// Eşikler: hazır filmlerin tamamı üzerinde ayarlandı (kusursuz karelerde susar, bilerek bozulmuş karelerde konuşur).
export const LIMITS = {
  lostWarn: 0.15, lostError: 0.35,       // ayrıntısı yanmış pay
  darkMean: 0.045, darkBlack: 0.8,       // ortalama parlaklık ve simsiyah pay (ikisi birden)
  dimHigh: 0.2, dimMean: 0.12,           // en parlak %5 bile bundan karanlıksa kare loştur (ışıklı bir yeri olan gece sahnesi değildir)
  flat: 0.12,                            // %2–%98 parlaklık açıklığı
  textRatio: 2, textLarge: 1.6, textError: 1.25, // yazı karşıtlığı (ortanca parça); büyük yazı daha azıyla da okunur
  large: 0.045,                          // bu boydan (kadraj yüksekliğine oranla) büyük yazı
  tint: 0.4, textTinted: 1.35,           // rengi zemininkinden bu kadar ayrı yazı (turuncu üstünde beyaz) daha düşük oranla da okunur
  textWeak: 0.4,                         // okunmayan parçaların payı
  safe: 0.035,                           // kenar payı (kadrajın kısa kenarı değil, her yönün kendi oranı)
  faceCover: 0.3, faceLine: 0.08,        // başın, yazının altında kalan payı (altyazı ince bir şerittir: daha azı yeter)
  dead: 3, deadDiff: 0.12, deadMax: 1.6, // hareketsizlik: saniye ve özet farkı (0–255)
  read: 24,                              // okuma hızı (harf/sn)
};

/** Çizilecek kareler: her adımın %25, %50 ve %75'i ile her `every` saniyede bir kare. */
export function plan(T, every = 1) {
  const set = new Set(), last = T.frames - 1, put = (t) => set.add(Math.min(last, Math.max(0, Math.round(t * T.fps))));
  for (const s of T.segments) for (const k of [0.25, 0.5, 0.75]) put(s.t0 + (s.t1 - s.t0) * k);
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
  const inSeg = segs.map((g) => S.filter((s) => at(time(s)) === g));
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
    if (burnt) add(burnt.s.exposure.lost >= LIMITS.lostError ? 'error' : 'warning', 'blown-out', g, burnt.s.frame, `${pct(burnt.s.exposure.lost)} of the frame is blown out: detail is lost in white`, T.kind === 'screenplay' ? 'add "exposure": "auto" to the film, or a number below 1 such as "exposure": 0.6' : 'add exposure: "auto" to the composition, or lower renderer.toneMappingExposure and the lights');
    const dark = lasting(clear.filter((s) => time(s) >= 1.2), (s) => isDark(s.exposure, T.kind !== 'code'), /* ilk saniye: açılış; kodla yazılan karanlık bir açılış (uzay, gece) seçimdir, yalnız simsiyahı söylenir */ (s) => -s.exposure.mean);
    if (dark) add('warning', 'too-dark', g, dark.s.frame, `${darkText(dark.s.exposure)}`, 'raise the lights or the exposure ("exposure": "auto" does it per shot); ignore this for a scene that is meant to be dark');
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
      const hid = lasting(list, (s) => !front(s) && F(s).headSeen != null && F(s).headIn > 0.3 && F(s).headSeen < (tight(s) || shot(s).type === 'over' ? 0.6 : 0.35), (s) => -F(s).headSeen);
      if (hid) {
        const f = F(hid.s), by = f.by ?? f.piece, hard = f.headSeen < 0.35 && (tight(hid.s) || shot(hid.s).type === 'over');
        add(hard ? 'error' : 'warning', 'occluded', g, hid.s.frame, `${n}'s face is ${pct(1 - f.headSeen)} hidden behind ${by ? `"${by}"` : 'the set'} in the ${label(hid.s)}`, `look from another side ("shot": { "type": "${shot(hid.s).type}", "on": ${JSON.stringify(shot(hid.s).on.length > 1 ? shot(hid.s).on : n)}, "az": 30 }) or move ${by ?? n}`);
      }
      const talking = (s) => T.lines.some((l) => l.who === n && time(s) >= l.start && time(s) <= l.end);
      const away = lasting(list, (s) => shot(s).type === 'close' && shot(s).on[0] === n && F(s).turned > (talking(s) ? 80 : 95), (s) => F(s).turned);
      if (away) add('warning', 'facing-away', g, away.s.frame, `${n} is turned ${Math.round(F(away.s).turned)}° away from the camera in the close shot`, `add "${n}": ["look", "camera"], or turn the camera with "az"`);
      const small = lasting(still, (s) => tight(s) && shot(s).on[0] === n && F(s).headIn > 0.6 && F(s).headSize < (shot(s).type === 'close' ? 0.22 : 0.13), (s) => -F(s).headSize);
      if (small) add('warning', 'too-small', g, small.s.frame, `${n}'s head is only ${pct(F(small.s).headSize)} of the frame height in the ${label(small.s)}`, 'use "zoom" below 1, or a "close" shot');
    }

    // ── Yazılar ──
    for (const key of new Set(all.flatMap((s) => s.texts.map((t) => `${t.kind}|${t.text}`)))) {
      const own = all.filter((s) => !edge(time(s))).map((s) => ({ s, t: s.texts.find((t) => `${t.kind}|${t.text}` === key), frame: s.frame })).filter((x) => x.t), what = (x) => `${x.t.kind === 'subtitle' ? 'subtitle' : 'text'} ${quote(x.t.text)}`;
      if (!own.length) continue;
      const faint = lasting(own, (x) => x.t.ratio != null && (x.t.ratio < need(x.t) || x.t.weak > LIMITS.textWeak), (x) => -x.t.ratio);
      if (faint) { const t = faint.s.t, whole = t.ratio < need(t); add(t.ratio < LIMITS.textError ? 'error' : 'warning', 'text-contrast', g, faint.s.frame, `${what(faint.s)} is hard to read: contrast ${t.ratio.toFixed(1)}:1 against what is behind it${whole ? '' : `, and ${pct(t.weak)} of it is below 1.5:1`}`, t.kind === 'subtitle' ? 'turn the box back on, or give "subtitles" a "stroke" and a "shadow"' : T.kind === 'code' ? 'give textPlane a stroke, shadow or backdrop' : 'change the text or background colour, or keep "titleScrim" on', t.kind === 'text' ? quote(t.text) : null); }
      const off = lasting(own, (x) => { const [a, b, c, d] = x.t.box; return a < LIMITS.safe || b < LIMITS.safe || c > 1 - LIMITS.safe || d > 1 - LIMITS.safe; }, (x) => Math.max(-x.t.box[0], -x.t.box[1], x.t.box[2] - 1, x.t.box[3] - 1));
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
  const shownFor = (s) => (s.to - s.from - s.late) / T.fps;
  for (const s of subs) {
    const g = segOf(s.from / T.fps);
    if (!s.fits) add('error', 'subtitle-too-long', g, s.from, `subtitle ${quote(s.text)} does not fit: ${s.width} px wide, ${s.max} px available`, s.styled ? 'raise "maxLines", lower "size", or split the line in two' : 'add "subtitles": { "maxLines": 2 } to the film, or split the line in two');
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
  else if (!T.audio) add('note', 'no-audio', null, 0, 'the film has no sound', 'fine for a muted loop; otherwise add an audio(ctx) function to the composition');

  // Aynı kusur art arda adımlarda sürüyorsa (tek uzun çekim) bir kez bildirilir.
  const rank = { error: 0, warning: 1, note: 2 }, kept = [];
  for (const i of out) {
    const same = kept.find((k) => k.code === i.code && (i.text && k.text ? k.level === i.level : k.message.replace(/[\d.]+/g, '#') === i.message.replace(/[\d.]+/g, '#')) && ['text-contrast', 'text-safe-area', 'text-over-face', 'blown-out', 'too-dark', 'low-contrast', 'occluded', 'cropped', 'out-of-frame', 'camera-inside', 'too-small', 'facing-away'].includes(i.code));
    if (same) { (same.also ??= []).push(i.text && i.text !== same.text ? `${i.text}${i.where ? `, ${i.where}` : ''}` : i.where ?? sec(i.time)); if (rank[i.level] < rank[same.level]) same.level = i.level; } else kept.push(i);
  }
  return kept.sort((a, b) => rank[a.level] - rank[b.level] || a.frame - b.frame);
}
const need = (t) => (t.tint > LIMITS.tint ? LIMITS.textTinted : t.box[3] - t.box[1] >= LIMITS.large ? LIMITS.textLarge : LIMITS.textRatio);
const isDark = (e, dim = true) => (e.mean < LIMITS.darkMean && e.black > LIMITS.darkBlack) || (dim && e.mean < LIMITS.dimMean && e.high < LIMITS.dimHigh);
const darkText = (e, what = 'picture') => (e.black > LIMITS.darkBlack ? `the ${what} is almost black: mean brightness ${pct(e.mean)}, ${pct(e.black)} pure black` : `the ${what} is very dark: mean brightness ${pct(e.mean)}, and nothing in it is brighter than ${pct(e.high)}`);
/** b kutusunun a tarafından örtülen payı. */
const cover = (a, b) => (Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))) / Math.max(1e-9, (b[2] - b[0]) * (b[3] - b[1]));

/** Açık bir render sayfasında (render.html?comp=…) denetimi çalıştırır. Döner: { id, frames, issues, errors, warnings }. */
export async function lintPage(page, { every = 1, onProgress } = {}) {
  const { T, subs } = await page.evaluate(() => window.__vithree.lintStart());
  const frames = plan(T, every), S = [];
  for (const f of frames) {
    S.push(await page.evaluate((f, subjects) => window.__vithree.lintFrame(f, subjects), f, subjectsAt(T, f / T.fps)));
    onProgress?.(S.length, frames.length);
  }
  const issues = judge(S, T, subs);
  return { id: T.id, kind: T.kind, seconds: Math.round((T.frames / T.fps) * 100) / 100, sampled: frames.length, errors: issues.filter((i) => i.level === 'error').length, warnings: issues.filter((i) => i.level === 'warning').length, issues, samples: S };
}

/** Bulguların okunur dökümü. */
export function report(r) {
  const mark = { error: '✖', warning: '▲', note: '·' }, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = r.issues.map((i) => `  ${mark[i.level]} ${i.where ? `${i.where} · ` : ''}${sec(i.time)} · frame ${i.frame}  [${i.code}]\n      ${i.message}${i.also ? ` (also ${i.also.slice(0, 4).join('; ')}${i.also.length > 4 ? `; +${i.also.length - 4}` : ''})` : ''}\n      → ${i.fix}`);
  return `${r.id}: ${r.errors || r.warnings ? `${many(r.errors, 'error')}, ${many(r.warnings, 'warning')}` : 'no problems found'} (${r.sampled} frames looked at, ${r.seconds} s)${lines.length ? `\n${lines.join('\n')}` : ''}`;
}

/** `vithree still` için tek satırlık pozlama uyarısı; sorun yoksa null. */
export function stillWarning(s) {
  if (s.lost >= LIMITS.lostWarn) return `${pct(s.lost)} of the frame is blown out: detail is lost in white (try "exposure": "auto")`;
  if (isDark(s)) return `${darkText(s, 'frame')} (films fade in and out; otherwise raise the light or the exposure)`;
  if (s.contrast < LIMITS.flat) return `the frame has almost no contrast: brightness spans ${pct(s.contrast)} of the range`;
  return null;
}
