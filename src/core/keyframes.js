// Keyframe izleri: bir değeri (sayı ya da sayı dizisi) kareler arasında canlandırır.
//   const y = track([[0, 0], [30, 2, Easing.outCubic], [60, 0, Easing.inCubic]]);
//   y(45) → 1.x
// Her anahtarın üçüncü öğesi, O ANAHTARA VARAN parçanın yumuşatmasıdır. 'hold' = sıçrama.
import { Easing, lerp } from './anim.js';

export function track(keys, { easing = Easing.inOutCubic } = {}) {
  const ks = keys.map(([f, v, e]) => ({ f, v, e: e ?? easing })).sort((a, b) => a.f - b.f);
  const isArr = Array.isArray(ks[0].v);
  return (frame) => {
    if (frame <= ks[0].f) return ks[0].v;
    const last = ks[ks.length - 1];
    if (frame >= last.f) return last.v;
    let i = 0;
    while (ks[i + 1].f <= frame) i++;
    const a = ks[i], b = ks[i + 1];
    if (b.e === 'hold') return a.v;
    const t = b.e((frame - a.f) / (b.f - a.f));
    return isArr ? a.v.map((x, k) => lerp(x, b.v[k], t)) : lerp(a.v, b.v, t);
  };
}

/** Ayrık değerler (ifade adı, kamera adı…): karedeki geçerli anahtarın değerini döner. */
export function steps(keys) {
  const ks = [...keys].sort((a, b) => a[0] - b[0]);
  return (frame) => {
    let v = ks[0][1];
    for (const [f, val] of ks) if (frame >= f) v = val;
    return v;
  };
}

/** Tek seferlik darbe: `at` karesinden sonra 0→1→0 (süre: `len`). Sıçrama, irkilme vb. için. */
export const pulseAt = (frame, at, len) => {
  const t = (frame - at) / len;
  return t <= 0 || t >= 1 ? 0 : Math.sin(t * Math.PI);
};
