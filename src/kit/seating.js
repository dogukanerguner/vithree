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
  if (!seats.length) return statics;
  const taken = [], own = new Map();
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
      for (const s of seats) {
        if ((on && s.kind !== on && !(on === 'sofa' && s.kind === 'armchair')) || taken.some((q) => q.id === s.id && q.t0 < t1 && q.t1 > t0)) continue;
        const f = feet(s, Q), d = Math.min(Math.hypot(f[0] - at[0], f[1] - at[1]), Math.hypot(s.x - at[0], s.z - at[1])) + (on && s.kind !== on ? 100 : 0);
        if (d < cost) { cost = d; const k = Math.max(0, s.front - Q.back * 0.52); best = { ...s, x: s.x + Math.sin(s.yaw) * k, z: s.z + Math.cos(s.yaw) * k, feet: f }; } // kısa bacaklı öne kayar: dizleri minderin önünde bükülür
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
