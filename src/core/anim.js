// Animasyon yardımcıları: hepsi saf fonksiyon — aynı girdi, aynı çıktı.
// Videonun her karesi f(frame) olduğu için burada durum (state) tutulmaz.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const fract = (x) => x - Math.floor(x);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const Easing = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inQuart: (t) => t * t * t * t,
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  inExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inOutExpo: (t) =>
    t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  outElastic: (t) =>
    t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
};

/**
 * Remotion tarzı çok parçalı interpolasyon.
 * interpolate(frame, [0, 30, 60], [0, 1, 0], { easing: Easing.outCubic })
 */
export function interpolate(x, input, output, { easing = Easing.linear, extrapolate = 'clamp' } = {}) {
  const n = input.length;
  if (extrapolate === 'clamp') {
    if (x <= input[0]) return output[0];
    if (x >= input[n - 1]) return output[n - 1];
  }
  let i = 0;
  while (i < n - 2 && x > input[i + 1]) i++;
  const t = (x - input[i]) / (input[i + 1] - input[i]);
  return lerp(output[i], output[i + 1], easing(extrapolate === 'clamp' ? clamp(t) : t));
}

/** Analitik sönümlü yay: simülasyon yok, doğrudan t anındaki değer. */
export function spring({ frame, fps, delay = 0, stiffness = 120, damping = 14, mass = 1, from = 0, to = 1 }) {
  const t = (frame - delay) / fps;
  if (t <= 0) return from;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  let x;
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    x = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  } else {
    x = 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }
  return from + (to - from) * x;
}

/** Bir zaman aralığının yerel bilgisi (Remotion'daki <Sequence> karşılığı). */
export function sequence(frame, from, duration) {
  const local = frame - from;
  return { local, active: local >= 0 && local < duration, progress: clamp(local / duration) };
}

/** Vuruştan sonra üstel sönen darbe: 1 → 0. */
export const beatPulse = (beat, decay = 5, every = 1) => Math.exp(-fract(beat / every) * every * decay);

/** Tohumlu rastgele sayı üreteci. Math.random() videoda yasak: kareler tekrarlanabilir olmalı. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hash1 = (n) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);

/** 1B yumuşak değer gürültüsü (kamera sarsıntısı vb. için). Sonuç [-1, 1]. */
export function noise1(x, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1(i + seed * 57.0), hash1(i + 1 + seed * 57.0), u) * 2 - 1;
}
