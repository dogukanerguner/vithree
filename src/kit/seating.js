// Mekânın kendi oturakları (sofa, sandalye, yatak, bank): senaryodaki `sit`, en yakın boş oturağa bağlanır. Saf: three.js kullanmaz.
// Oturan insanın ayakları oturağın önündedir (personSeat → back); masadaki sandalyeye yandan geçilir. Önceki yürüyüş o noktada biter; yürüyüş
// yoksa oyuncu sahneye oradan başlar. Plan yeniden çıkarılabilir: eski yerler önce geri konur.
import { personSeat } from './person.js';

/** Mekânın oturak sözcükleri (`["sit", "sofa"]`): mekânda yoksa oyuncunun arkasına konur. */
export const ROOM_SEATS = ['sofa', 'armchair', 'bench', 'bed'];
const REACH = 1.7; // söylenmemiş oturak bu uzaklığa kadar aranır (birim)

/** C: derlenmiş sahne, seats: [{ kind, x, z, h, yaw, id, front, table? }]; front: oturma noktasından minderin ön kenarına. a.bound: Map(oturma olayı → oturak). Döner: statics (oturağın kendi engeli sahibine açık). */
export function bindSeats(C, seats = [], statics = []) {
  for (const n of C.names) {
    const a = C.actors[n], S = a.unbound; a.bound = null;
    if (S) { a.start = [...S.start]; a.moves.forEach((m, i) => { m.goal = [...S.moves[i][0]]; m.src = [...S.moves[i][1]]; }); a.sits.forEach((s, i) => { s[0] = S.sits[i]; }); }
  }
  C.beds = seats.filter((s) => s.lie).map((s) => s.lie); if (!seats.length) return statics;
  const taken = [], own = new Map(), beds = seats.filter((s) => s.lie);
  if (beds.length) for (const n of C.names) { // yatağın yakınında uyuyan önce kenarına oturur: kendi oturma ve kalkma olayları bir kez eklenir
    const a = C.actors[n]; if (a.spec.kind !== 'person' || a.bedded) continue; a.bedded = true;
    for (const x of a.acts) if (x.type === 'sleep' && !x.edge) {
      const last = a.sits.findLast(([s]) => s <= x.t0 + 0.05); if (last?.[1]) { x.edge = false; continue; }
      const i = a.moves.findLastIndex((m) => m.t1 <= x.t0 + 0.05), at = i < 0 ? a.start : a.moves[i].goal; if (!beds.some((s) => Math.min(Math.hypot(s.x - at[0], s.z - at[1]), Math.hypot(s.lie.x - at[0], s.lie.z - at[1])) < 2.6)) continue;
      const up = a.sits.some(([s, v]) => !v && s > x.t0 && s < x.t1 + 0.1), on = [x.t0, 1, 'bed'], off = [x.t1 - 0.6, 0, null]; x.edge = true; a.sits.push(on, ...(x.t1 < C.end - 0.05 && !up ? [off] : [])); a.sits.sort((p, q) => p[0] - q[0]); a.unbound = null;
    }
  }
  for (const n of C.names) {
    const a = C.actors[n]; if (a.spec.kind !== 'person' || !a.sits.some(([, v, on]) => v && on !== 'ground' && !C.actors[on])) continue;
    a.unbound ??= { start: [...a.start], moves: a.moves.map((m) => [[...m.goal], [...(m.src ?? m.from)]]), sits: a.sits.map((s) => s[0]) };
    a.moves.forEach((m) => { m.src ??= [...m.from]; }); a.bound = new Map();
    const Q = (a.seatDims ??= personSeat(a.spec)); let last = null;
    for (const ev of a.sits) {
      const [t0, v, on] = ev; if (!v || on === 'ground' || C.actors[on]) continue;
      const i = a.moves.findLastIndex((m) => m.t1 <= t0 + 0.05), at = i < 0 ? a.start : a.moves[i].goal, t1 = Math.min(a.sits.find(([s, w]) => !w && s > t0)?.[0] ?? C.end, a.moves[i + 1]?.t0 ?? C.end) + 0.8;
      if (last && last.i === i) { if (last.seat) a.bound.set(ev, last.seat); continue; }
      let best = null, cost = on ? Infinity : REACH;
      // Oturan birinin yanına yürümüş olan, onun masasına oturur: yazılan nokta (yanına gelinen yer) tezgâhın içine düşebilir, oradan en yakın sandalye odanın öbür ucundaydı.
      const end = i < 0 ? null : a.moves[i].end, mate = end?.kind === 'actor' ? C.actors[end.value] : null, host = mate?.bound ? [...mate.bound].findLast(([e]) => e[0] <= t0)?.[1] : null;
      for (const s of seats) {
        if ((on && s.kind !== on && !(on === 'sofa' && s.kind === 'armchair')) || taken.some((q) => q.id === s.id && q.t0 < t1 && q.t1 > t0)) continue;
        // Kısa bacaklı öne kayar: dizleri minderin önünde bükülür. Ayakta durulan yer kaymış oturma noktasına göredir: derin koltukta (ve çocukta)
        // kaymamış noktadan ölçülünce minderin içinde kalıyor, oyuncu koltuğun içine yürüyüp orada dönüyordu.
        const k = Math.max(0, s.front - Q.back * 0.52), to = { ...s, x: s.x + Math.sin(s.yaw) * k, z: s.z + Math.cos(s.yaw) * k }, f = feet(to, Q), d = Math.min(Math.hypot(f[0] - at[0], f[1] - at[1]), Math.hypot(s.x - at[0], s.z - at[1]), host ? Math.hypot(s.x - host.x, s.z - host.z) * 0.5 : Infinity) + (on && s.kind !== on ? 100 : 0);
        if (d < cost) { cost = d; best = { ...to, feet: f }; }
      }
      last = { i, seat: best }; if (!best) continue;
      taken.push({ id: best.id, t0, t1 }); a.bound.set(ev, best); own.set(best.id, { own: n, feet: best.feet });
      if (i < 0) { a.start = [...best.feet]; if (t0 < C.start + 0.6) ev[0] = C.start - 1; } else a.moves[i].goal = [...best.feet]; // sahnenin başında oturan, baştan oturur
      if (a.moves[i + 1]) a.moves[i + 1].src = [...best.feet];
    }
  }
  return own.size ? statics.map((o) => (own.has(o.seat) ? { ...o, ...own.get(o.seat) } : o)) : statics;
}
/** Oturmadan önce ayakta durulan yer. */
function feet(s, Q) {
  const f = [Math.sin(s.yaw), Math.cos(s.yaw)];
  if (!s.table) return [s.x + f[0] * Q.back, s.z + f[1] * Q.back];
  const k = -f[0] >= 0 ? 1 : -1; return [s.x + f[1] * 0.66 * k + f[0] * 0.05, s.z - f[0] * 0.66 * k + f[1] * 0.05]; // kameraya yakın yanından
}

/** Uyku (`sleep`) yatağın yanındaysa yatağa bağlanır: b.bed = { x, z, h, id, side } ayak tabanının yeri; b.yaw başı yastığa getirir. at(t) → oyuncunun yeri. */
export function bindBeds(C, a, at) {
  if (a.spec.kind !== 'person' || !C.beds?.length) return;
  const Q = (a.seatDims ??= personSeat(a.spec));
  for (const b of a.naps) {
    const p = at(b.t0 + 0.01), bed = C.beds.map((q) => [Math.hypot(q.x - p.x, q.z - p.z), q]).filter(([d]) => d < 2.6).sort((u, v) => u[0] - v[0])[0]?.[1]; if (!bed) continue;
    const s = Math.sin(bed.yaw), c = Math.cos(bed.yaw), half = bed.w < 1.4 ? 0 : 0.24 * bed.w, used = C.names.flatMap((n) => (C.actors[n] === a ? [] : C.actors[n].naps ?? [])).filter((q) => q.bed?.id === bed.id && q.t0 < b.t1 && q.t1 > b.t0).map((q) => q.bed.side);
    let side = half ? 1 : 0; /* sağ yarı: bükülen dizler yatağın ortasına gelir */ if (used.includes(side)) side = -side; const u = side ? side * half : 0.07, rise = bed.rise ?? 0, v = -bed.l / 2 + 0.38 + Q.len * (rise ? 0.48 * Math.cos(rise) : 0.48), lift = bed.hinge == null ? 0 : Math.max(0, bed.hinge - v) * Math.tan(rise) + 0.06; // yastıktan ayak yönüne; kalkık döşekte kalça da eğimin üstündedir
    b.yaw = bed.yaw - Math.PI / 2; b.bed = { x: bed.x + u * c + v * s, z: bed.z - u * s + v * c, h: bed.h - 0.055 * Q.H + lift, rise, id: bed.id, side };
  }
}
/** O anda yatakta yatanlar: örtüyü mekân bunlardan çizer. [{ id, side, k, len }] */
export const napsAt = (C, t) => C.names.flatMap((n) => { const a = C.actors[n]; return (a.naps ?? []).filter((b) => b.bed && t > b.t0 && t < b.t1).map((b) => { const r = Math.min(1.1, (b.t1 - b.t0) * 0.35); return { id: b.bed.id, side: b.bed.side, len: a.seatDims.len * 0.58, k: Math.min(b.in ? (t - b.t0) / r : 1, b.out ? (b.t1 - t) / r : 1, 1) }; }); });
