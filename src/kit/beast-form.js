// Gerçekçi hayvanın biçimi: türlerin ölçüleri, iskeletin duruş noktaları, yontma alanı (SDF), kemik ağırlıkları, tüyün yönü.
// Birim: omuz yüksekliği (cidago) = 1. Ayaklar y = 0'da, baş +z'ye bakar, +x hayvanın solu. Başın içi ayrı bir birimdedir (hs: kafatasının yarı eni).
// Ağız AÇIK yontulur ve kemikle kapanır: ağzın içi, dudak ve köşe böylece tek ve bütün bir yüzeydir. Saf: three.js yok, durum yok.
import { clamp, lerp, ss, gauss, smin, smax, ell, cone, grad, surfaceNets, occlusion, mirrorMesh, add, sub, dot, cross, norm, mix3 } from './person-sdf.js';

export const B = { P: 0, L: 1, C: 2, N1: 3, N2: 4, H: 5, J: 6, EL: 7, ER: 8, FL: 9, FR: 13, HL: 17, HR: 21, T: 25 };
export const NB = 30, NT = 5;
export const GAPE = 0.46; // ağzın yontulduğu açıklık (radyan)

/** Tohumlu olmayan, düzgün gürültü (kenarların kırılması, tüy yönünün dağılması). */
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), q = (t) => t * t * (3 - 2 * t), u = q(x - i), v = q(y - j), w = q(z - k);
  return lerp(lerp(lerp(h3(i, j, k), h3(i + 1, j, k), u), lerp(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), lerp(lerp(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), lerp(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}

// ───────────────────────── Türler ─────────────────────────
// tall: omuz yüksekliği, sahne birimi (yetişkin insan 2,2). Gövde noktaları [y, z]; bacak: [kök, dirsek/diz, bilek/topuk, parmak kökü] ve yarıçaplar.
// chest/belly/rump: [y, z, rx, ry, rz]. head: { c: [y, z], hs, … } (baş biriminde ölçüler: bkz. headClosed).
const CANID = {
  chest: [0.69, 0.20, 0.182, 0.245, 0.33], belly: [0.725, -0.20, 0.150, 0.182, 0.34], rump: [0.760, -0.49, 0.165, 0.185, 0.22], back: [0.885, 0.24, 0.90, -0.52, 0.055],
  neck: [[0.82, 0.34], [1.04, 0.55], 0.165, 0.140],
  front: { x: 0.105, p: [[0.665, 0.36], [0.47, 0.25], [0.175, 0.30], [0.045, 0.335]], r: [0.098, 0.062, 0.040, 0.040], mass: [0.72, 0.27, 0.075, 0.155, 0.13] },
  hind: { x: 0.105, p: [[0.755, -0.52], [0.490, -0.395], [0.245, -0.625], [0.045, -0.570]], r: [0.125, 0.066, 0.038, 0.040], mass: [0.650, -0.470, 0.090, 0.200, 0.160] },
  paw: { type: 'paw', r: 0.056, len: 1.32, toes: 1 },
  tail: { base: [0.835, -0.68], len: 0.9, r: [0.034, 0.05, 0.06, 0.055, 0.035, 0.012], hang: [-0.75, -0.55, -0.25, 0.0, 0.2] },
  head: {
    c: [1.140, 0.650], hs: 0.180,
    skull: [0.10, -0.12, 0.94, 0.86, 1.02], cheek: [0.50, -0.26, 0.20, 0.50], muzzle: [-0.18, 0.62, 0.46, -0.27, 1.46, 0.270], wide: 1.02, bridge: [0.36, 0.52, 0.30, -0.06, 1.42, 0.15], brow: [0.40, 0.40, 0.62, 0.17],
    nose: [-0.065, 1.700, 0.170, 0.125, 0.115], nosePad: 'round', jaw: [-0.54, 0.10, 0.32, -0.52, 1.28, 0.155], hinge: [-0.30, 0.02], lip: [-0.43, 1.61], corner: 0.78, chin: 0,
    eye: { p: [0.45, 0.17, 0.71], r: 0.195, dir: [0.46, 0.10, 0.88], w: 0.88, h: [0.72, 0.58], cant: 0.02, iris: 0.78, pupil: [0.40, 1], color: '#7a4a1c', rim: '#2a1a10', ring: 0.55 /* köpekte ve ayıda kapak kenarı ince ve kahverengidir: kalın siyah halka gözlük gibi okunur */ },
    ear: { type: 'prick', at: [0.52, 0.72, -0.18], len: 1.10, w: 0.40, out: 0.34, back: 0.10, turn: 0.40 }, teeth: 'fang',
  },
  fur: { trunk: 0.050, belly: 0.05, neck: 0.072, chest: 0.085, tail: 0.10, leg: 0.022, face: 0.020, cheek: 0.075, crown: 0.034, ear: 0.016, muzzle: 0.007 }, gait: {}, sit: 'dog', dens: 62,
};
const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? merge(a[k], b[k]) : b[k]; return o; };

const UNGULATE = merge(CANID, {
  front: { x: 0.10, p: [[0.63, 0.40], [0.51, 0.27], [0.265, 0.29], [0.075, 0.305]], r: [0.095, 0.058, 0.032, 0.026] }, hind: { x: 0.105, p: [[0.80, -0.50], [0.570, -0.385], [0.345, -0.585], [0.075, -0.540]], r: [0.122, 0.064, 0.032, 0.026] },
  paw: { type: 'hoof', r: 0.036, h: 0.075 }, sit: 'fold', head: { nosePad: false /* toynaklıların burnu yontudan gelir: yuvarlak deri ağı ineğin geniş pembe burnunda ve koyunun dar burnunda yerine oturmuyor (4K yakın çekimde bakıldı) */, teeth: 'flat' },
});

export const FORMS = {
  fox: merge(CANID, {
    tall: 0.60, gait: { nodA: 0.008,  sway: 1.3, nod: 0.8, lift: 0.6, bob: 0.5, blade: 0.7, steady: 0.8, flex: 0.36 }, headK: 0.65, shape: { len: 0.94, legs: 1.08 }, belly: [0.735, -0.20, 0.140, 0.165, 0.34], /* ince, uzun bacaklı, iri kuyruklu */ tail: { len: 1.04, r: [0.036, 0.070, 0.092, 0.090, 0.060, 0.016], hang: [-0.95, -0.55, -0.05, 0.22, 0.30] },
    head: { hs: 0.200, c: [1.135, 0.675], skull: [0.08, -0.12, 0.96, 0.82, 1.0], cheek: [0.56, -0.30, 0.16, 0.50], muzzle: [-0.20, 0.60, 0.42, -0.30, 1.56, 0.195], bridge: [0.36, 0.55, 0.30, -0.13, 1.58, 0.100], nose: [-0.150, 1.735, 0.155, 0.118, 0.110], jaw: [-0.54, 0.12, 0.29, -0.51, 1.38, 0.125], lip: [-0.42, 1.66], corner: 0.82,
      eye: { p: [0.450, 0.13, 0.70], r: 0.225, cant: 0.08, h: [0.72, 0.60], iris: 0.74, color: '#9a5a1a', pupil: [0.42, 0.72], rim: '#17100c', ring: 1 }, ear: { len: 1.32, w: 0.47, out: 0.33, at: [0.52, 0.66, -0.16] } },
    fur: { cheek: 0.095, chest: 0.10, tail: 0.125 },
  }),
  dog: merge(CANID, { tall: 0.74, headK: 0.71, gait: { nodA: 0.022,  lift: 0.7, bob: 0.6, blade: 0.45, steady: 0.75, flex: 0.30 }, shape: { len: 0.80, head: [0.07, -0.05], neck: [0.05, -0.04] } }), // kare gövde, düz sırt, baş yukarıda taşınır
  cat: merge(CANID, {
    tall: 0.40, gait: { nodA: 0.0,  sway: 1.7, nod: 0.55, lift: 0.5, bob: 0.36 /* uzayan adımla gövde boyun %2,1'i kadar inip çıkıyordu; kedi yürürken sırtı neredeyse düz gider */, blade: 1, steady: 0.95, flex: 0.44 } /* kedi omurgasıyla yürür: bel yana dalgalanır, baş neredeyse hiç sallanmaz */, headK: 0.70 /* 0,69 ve altında surprise filminin orta çekiminde baş kare boyunun %13'ünün altına iniyor (lint: too-small); bir sonraki adım çekimin başa göre kadrajlanmasını bekler */, shape: { len: 1.0, legs: 0.87 } /* kedi omuz yüksekliğinin bir buçuk katı uzundur, karnı yere bacak boyunun yarısı kadar yakındır: kısa gövde ve uzun bacak tay gibi okunur */, chest: [0.70, 0.20, 0.165, 0.205, 0.34], belly: [0.735, -0.22, 0.150, 0.160, 0.38], /* içe çekik bel */ rump: [0.76, -0.60, 0.160, 0.175, 0.22], back: [0.865, 0.24, 0.885, -0.62, 0.05], neck: [[0.80, 0.35], [0.98, 0.55], 0.155, 0.125], /* boyun çeneden ayrı okunur */
    front: { x: 0.10, r: [0.088, 0.054, 0.037, 0.037] }, hind: { p: [[0.755, -0.62], [0.480, -0.480], [0.225, -0.730], [0.045, -0.650]], r: [0.122, 0.064, 0.038, 0.037], mass: [0.640, -0.560, 0.09, 0.200, 0.165] }, paw: { r: 0.055, len: 1.12 }, /* ince bilek, küçük pati: kalın bilekli kedi peluş oyuncak gibi duruyordu */
    tail: { base: [0.83, -0.79], len: 1.12, r: [0.044, 0.040, 0.038, 0.036, 0.034, 0.018], hang: [0.55, 0.65, 0.40, -0.35, -0.75] },
    head: { hs: 0.236, c: [1.09, 0.655], /* yandan: kısa ama belirgin burun, alınla burun arasında basamak, göz yüzün ön kenarında değil gerisinde */ skull: [0.07, -0.12, 0.88, 0.90, 0.92], /* tepe yanaklardan dar: önden yüz yuvarlak top değil, aşağı doğru genişleyip çenede daralan üçgen */ cheek: [0.50, -0.27, 0.24, 0.44], muzzle: [-0.24, 0.50, 0.38, -0.30, 0.98, 0.205], wide: 1.25, bridge: [0.30, 0.46, 0.28, -0.10, 1.04, 0.115], brow: [0.40, 0.36, 0.50, 0.16], nose: [-0.145, 1.165, 0.098, 0.068, 0.062], jaw: [-0.52, 0.10, 0.28, -0.52, 0.92, 0.14], hinge: [-0.32, 0.02], lip: [-0.415, 1.14], corner: 0.68, mw: 0.30, nosePad: true,
      eye: { p: [0.42, 0.11, 0.62], r: 0.232, dir: [0.44, 0.06, 0.90], w: 0.88, h: [0.76, 0.62], cant: 0.05, iris: 0.80, pupil: [0.52, 0.42], color: '#93a63a', rim: '#2a1c14', ring: 0.5 /* kedide kapak kenarı ince bir çizgidir: kalın siyah halka gözü yapıştırılmış gösteriyordu */ }, ear: { len: 0.98, w: 0.50, out: 0.34, at: [0.50, 0.66, -0.10], turn: 0.30 }, pads: 1 },
    fur: { trunk: 0.036, belly: 0.05, neck: 0.045, chest: 0.055, tail: 0.040, leg: 0.022, cheek: 0.060, face: 0.022, crown: 0.026 }, dens: 56,
  }),
  bunny: merge(CANID, {
    tall: 0.32, headK: 0.73, chest: [0.55, 0.20, 0.205, 0.225, 0.27], belly: [0.56, -0.18, 0.255, 0.285, 0.36], rump: [0.55, -0.47, 0.265, 0.300, 0.28], back: [0.74, 0.16, 0.80, -0.34, 0.07], neck: [[0.72, 0.30], [0.88, 0.44], 0.165, 0.165],
    front: { x: 0.115, p: [[0.46, 0.33], [0.30, 0.20], [0.13, 0.29], [0.045, 0.325]], r: [0.088, 0.058, 0.046, 0.046], mass: [0.50, 0.26, 0.07, 0.13, 0.11] },
    hind: { x: 0.175, p: [[0.42, -0.47], [0.34, -0.17], [0.13, -0.55], [0.045, -0.235]], r: [0.165, 0.100, 0.050, 0.056], mass: [0.40, -0.36, 0.105, 0.225, 0.225] }, paw: { r: 0.062, len: 1.25 },
    tail: { base: [0.60, -0.77], len: 0.17, r: [0.05, 0.075, 0.085, 0.075, 0.05, 0.02], hang: [0.6, 0.5, 0.4, 0.2, 0] },
    head: { hs: 0.235, c: [1.02, 0.50], skull: [0.04, -0.10, 0.90, 0.88, 1.02], cheek: [0.42, -0.30, 0.34, 0.46], muzzle: [-0.16, 0.52, 0.44, -0.28, 0.98, 0.270], wide: 1.12, bridge: [0.34, 0.46, 0.36, -0.06, 1.02, 0.16], brow: [0.46, 0.34, 0.42, 0.16], nose: [-0.135, 1.225, 0.090, 0.055, 0.050], jaw: [-0.54, 0.14, 0.27, -0.56, 0.86, 0.140], hinge: [-0.34, 0.06], lip: [-0.475, 1.16], corner: 0.74, mw: 0.22,
      eye: { p: [0.60, 0.13, 0.46], r: 0.245, dir: [0.80, 0.08, 0.60], w: 0.86, h: [0.74, 0.62], cant: 0.06, iris: 0.93, pupil: [0.44, 1], color: '#6b3f20', rim: '#17100c', ring: 1 }, ear: { type: 'long', at: [0.34, 0.74, -0.30], len: 2.25, w: 0.33, out: 0.16, back: 0.28, turn: 0.35 }, teeth: 'buck', pads: 0.8 },
    fur: { trunk: 0.075, belly: 0.09, neck: 0.085, chest: 0.10, tail: 0.13, leg: 0.034, face: 0.030, cheek: 0.055, crown: 0.045, muzzle: 0.016, ear: 0.018 }, gait: { hop: true }, sit: 'bunny', dens: 46,
  }),
  mouse: merge(CANID, {
    tall: 0.17, headK: 0.9, shape: { len: 1.5, rigid: true } /* fare omuz yüksekliğinin iki katından uzundur: kısa gövdeli fare hamster gibi okunuyordu */, chest: [0.55, 0.16, 0.215, 0.235, 0.29], belly: [0.55, -0.22, 0.285, 0.300, 0.40], rump: [0.53, -0.54, 0.275, 0.285, 0.28], back: [0.76, 0.12, 0.80, -0.38, 0.06], neck: [[0.68, 0.30], [0.80, 0.46], 0.175, 0.185],
    front: { x: 0.125, p: [[0.42, 0.32], [0.29, 0.21], [0.115, 0.30], [0.036, 0.335]], r: [0.080, 0.046, 0.030, 0.030], mass: [0.45, 0.24, 0.06, 0.12, 0.10] },
    hind: { x: 0.185, p: [[0.38, -0.52], [0.29, -0.25], [0.105, -0.56], [0.036, -0.31]], r: [0.140, 0.075, 0.034, 0.040], mass: [0.36, -0.43, 0.10, 0.19, 0.19] }, paw: { r: 0.046, len: 1.5 },
    tail: { base: [0.44, -0.80], len: 1.55, r: [0.036, 0.030, 0.025, 0.020, 0.015, 0.009], hang: [-0.55, -0.12, 0.25, 0.42, 0.35], bare: 1 },
    head: { hs: 0.262, c: [0.905, 0.60], skull: [0.02, -0.10, 0.88, 0.80, 1.04], cheek: [0.42, -0.26, 0.26, 0.44], muzzle: [-0.16, 0.50, 0.42, -0.28, 1.30, 0.160], wide: 1.0, bridge: [0.28, 0.46, 0.34, -0.12, 1.32, 0.105], brow: [0.42, 0.32, 0.46, 0.14], nose: [-0.20, 1.47, 0.092, 0.080, 0.075], jaw: [-0.50, 0.14, 0.24, -0.52, 1.02, 0.100], hinge: [-0.32, 0.06], lip: [-0.395, 1.36] /* dudak çizgisi burnun altını keser; 4 yüzdelik aşağıdayken yalnız sıyırıyordu, ağzın kenarı oluşmuyordu */, corner: 0.80, mw: 0.20,
      eye: { p: [0.53, 0.14, 0.58], r: 0.240, dir: [0.72, 0.16, 0.68], w: 0.88, h: [0.80, 0.70], cant: 0.05, iris: 0.96, pupil: [0.70, 1], color: '#22130c', rim: '#17100c', ring: 1 }, ear: { type: 'round', at: [0.62, 0.62, -0.34], len: 1.12, w: 0.62, out: 0.62, back: 0.10, turn: 0.45 }, teeth: 'buck', pads: 0.5 },
    fur: { trunk: 0.060, belly: 0.06, neck: 0.06, chest: 0.065, tail: 0, leg: 0.022, face: 0.028, cheek: 0.045, crown: 0.036, ear: 0.006, muzzle: 0.014 }, gait: { scurry: true, nodA: 0.004, lift: 0.7, bob: 0.5, steady: 0.8 }, sit: 'bunny', dens: 44,
  }),
  bear: merge(CANID, {
    tall: 1.30, headK: 0.645, gait: { nodA: 0.03,  sway: 1.5, nod: 1.2, lift: 0.45, bob: 0.8, blade: 0.8, steady: 0.4, flex: 0.30, rock: 1.7 } /* ayı tabanına basar: pati yerden az kalkar, ağır gövde her adımda yana ve aşağı yukarı salınır, baş gövdeyle gider */, shape: { len: 1.04 }, chest: [0.64, 0.22, 0.300, 0.345, 0.38], belly: [0.625, -0.16, 0.300, 0.305, 0.40], rump: [0.660, -0.44, 0.275, 0.290, 0.28], back: [1.02, 0.16, 0.880, -0.40, 0.110], neck: [[0.78, 0.40], [0.90, 0.60], 0.250, 0.225],
    front: { x: 0.180, p: [[0.56, 0.38], [0.37, 0.27], [0.105, 0.31], [0.045, 0.355]], r: [0.155, 0.118, 0.092, 0.080], mass: [0.70, 0.26, 0.13, 0.24, 0.20] /* iri omuz */ },
    hind: { x: 0.172, p: [[0.60, -0.50], [0.345, -0.38], [0.110, -0.57], [0.045, -0.41]], r: [0.190, 0.135, 0.092, 0.080], mass: [0.55, -0.46, 0.11, 0.20, 0.17] }, paw: { r: 0.092, len: 1.2, claws: 1 },
    tail: { base: [0.74, -0.70], len: 0.10, r: [0.035, 0.04, 0.04, 0.035, 0.025, 0.012], hang: [-0.6, -0.6, -0.5, -0.4, -0.3] },
    head: { hs: 0.215, c: [0.960, 0.780], skull: [0.06, -0.12, 1.02, 0.90, 1.02], cheek: [0.56, -0.26, 0.12, 0.54], muzzle: [-0.20, 0.58, 0.46, -0.27, 1.32, 0.285], wide: 1.02, bridge: [0.30, 0.52, 0.34, -0.02, 1.32, 0.165], brow: [0.40, 0.36, 0.60, 0.19], nose: [-0.045, 1.55, 0.185, 0.130, 0.110], jaw: [-0.56, 0.10, 0.34, -0.55, 1.18, 0.170], lip: [-0.45, 1.50], corner: 0.76,
      eye: { p: [0.43, 0.14, 0.72], r: 0.180, dir: [0.42, 0.10, 0.90], w: 0.86, h: [0.68, 0.56], cant: 0.10, iris: 0.86, pupil: [0.40, 1], color: '#5a3216' }, ear: { type: 'round', at: [0.70, 0.62, -0.14], len: 0.62, w: 0.36, out: 0.55, back: 0.05, turn: 0.25 } },
    fur: { trunk: 0.075, belly: 0.09, neck: 0.085, chest: 0.09, tail: 0.05, leg: 0.052, face: 0.026, cheek: 0.080, crown: 0.045, ear: 0.032, muzzle: 0.010 }, dens: 60,
  }),
  pig: merge(UNGULATE, {
    tall: 0.80, headK: 0.655, gait: { flex: 0.13, nodA: 0.014,  sway: 0.8, nod: 0.9, lift: 0.5, bob: 0.4, blade: 0.3, steady: 0.5 } /* domuz kısa, sert adımlarla yürür: toynak az kalkar, sırt düz kalır */, shape: { len: 1.12 }, chest: [0.575, 0.20, 0.250, 0.300, 0.32], belly: [0.560, -0.10, 0.275, 0.315, 0.38], rump: [0.605, -0.37, 0.245, 0.280, 0.255], back: [0.850, 0.16, 0.845, -0.32, 0.120], neck: [[0.66, 0.36], [0.72, 0.52], 0.255, 0.225],
    front: { x: 0.140, p: [[0.45, 0.36], [0.325, 0.25], [0.155, 0.285], [0.060, 0.300]], r: [0.120, 0.080, 0.052, 0.046], mass: [0.50, 0.24, 0.09, 0.18, 0.14] }, hind: { x: 0.140, p: [[0.52, -0.40], [0.345, -0.300], [0.195, -0.475], [0.060, -0.435]], r: [0.160, 0.096, 0.052, 0.046], mass: [0.47, -0.37, 0.11, 0.20, 0.17] }, paw: { r: 0.052, h: 0.062 },
    tail: { base: [0.700, -0.600], len: 0.06, r: [0.020, 0.018, 0.016, 0.014, 0.012, 0.010], hang: [0.2, 0.2, 0.2, 0.2, 0.2], curl: 1, bare: 1, spiral: 1 },
    head: { hs: 0.215, c: [0.790, 0.700], skull: [0.10, -0.10, 0.98, 0.94, 0.98], cheek: [0.52, -0.38, 0.10, 0.60], muzzle: [-0.20, 0.50, 0.55, -0.20, 1.36, 0.315], wide: 1.0, bridge: [0.42, 0.40, 0.36, 0.02, 1.26, 0.18], brow: [0.42, 0.38, 0.52, 0.17], nose: [-0.14, 1.56, 0.345, 0.300, 0.085], jaw: [-0.64, 0.10, 0.38, -0.58, 1.31, 0.165] /* alt çene diskin hemen gerisinde biter: kısa çene burnun altında derin bir basamak bırakıyordu */, lip: [-0.50, 1.46], corner: 0.76, disc: 1,
      eye: { p: [0.54, 0.17, 0.62], r: 0.170, dir: [0.60, 0.10, 0.79], w: 0.86, h: [0.64, 0.50], cant: 0.08, iris: 0.86, pupil: [0.42, 1], color: '#5a3a26', rim: '#5a2a28' }, ear: { type: 'leaf', at: [0.60, 0.72, -0.10], len: 1.16, w: 0.52, out: 0.62, back: -0.78, turn: 0.55 } },
    fur: { trunk: 0.030, belly: 0.014, neck: 0.034, chest: 0.018, tail: 0, leg: 0.013, face: 0.010, cheek: 0.016, crown: 0.028, ear: 0.014, muzzle: 0.005 }, dens: 66, sparse: 0.62,
  }),
  sheep: merge(UNGULATE, {
    tall: 0.92, headK: 0.86, gait: { flex: 0.13, nodA: 0.03,  sway: 0.7, nod: 1.3, lift: 0.6, bob: 0.5, blade: 0.3, steady: 0.4, sink: 1.3 }, chest: [0.67, 0.18, 0.235, 0.270, 0.33], belly: [0.66, -0.16, 0.265, 0.275, 0.38], rump: [0.69, -0.46, 0.235, 0.255, 0.27], back: [0.855, 0.18, 0.855, -0.42, 0.10], neck: [[0.80, 0.34], [0.98, 0.54], 0.180, 0.140],
    front: { x: 0.115, r: [0.095, 0.056, 0.036, 0.030] }, hind: { x: 0.120, r: [0.120, 0.070, 0.034, 0.030] },
    tail: { base: [0.76, -0.70], len: 0.20, r: [0.045, 0.055, 0.055, 0.05, 0.04, 0.02], hang: [-1.0, -1.2, -1.3, -1.3, -1.3] },
    head: { hs: 0.150, c: [1.045, 0.64], skull: [0.12, -0.12, 0.90, 0.88, 1.0], cheek: [0.44, -0.24, 0.30, 0.46], muzzle: [-0.10, 0.62, 0.48, -0.34, 1.52, 0.280], wide: 0.92, bridge: [0.42, 0.52, 0.34, -0.08, 1.52, 0.19], nose: [-0.20, 1.735, 0.150, 0.085, 0.060], nosePad: 'cleft', jaw: [-0.52, 0.16, 0.28, -0.60, 1.38, 0.155], hinge: [-0.30, 0.06], lip: [-0.50, 1.66], corner: 0.98,
      eye: { p: [0.62, 0.16, 0.56], r: 0.225, dir: [0.80, 0.08, 0.60], w: 0.88, h: [0.66, 0.54], cant: 0.10, iris: 0.88, pupil: [0.20, 2.2], color: '#a8842f' }, ear: { type: 'leaf', at: [0.80, 0.36, -0.22], len: 1.05, w: 0.30, out: 1.62, back: 0.18, turn: 0.2 }, pads: 0.4 },
    fur: { trunk: 0.105, belly: 0.09, neck: 0.10, chest: 0.10, tail: 0.08, leg: 0.012, face: 0.012, cheek: 0.016, crown: 0.085, ear: 0.012, muzzle: 0.005 }, dens: 34, wool: 1,
  }),
  cow: merge(UNGULATE, {
    tall: 1.62, headK: 0.86, gait: { flex: 0.09, nodA: 0.05,  sway: 0.9, nod: 1.6, lift: 0.5, bob: 0.55, blade: 0.4, steady: 0.3, sink: 1.4 /* geyikteki gibi: ön toynak basışın uçlarında yere yetmiyor, geç basıp erken kalkıyordu */ } /* inek ağır yürür: toynak yerden az kalkar, baş her adımda öne arkaya gider */, chest: [0.645, 0.22, 0.225, 0.300, 0.38], belly: [0.610, -0.18, 0.275, 0.305, 0.46], rump: [0.715, -0.56, 0.225, 0.245, 0.26], back: [0.905, 0.24, 0.915, -0.62, 0.060], neck: [[0.76, 0.42], [0.92, 0.66], 0.205, 0.155],
    front: { x: 0.115, p: [[0.585, 0.42], [0.47, 0.30], [0.255, 0.33], [0.075, 0.34]], r: [0.100, 0.066, 0.040, 0.034], mass: [0.66, 0.30, 0.08, 0.20, 0.14] }, hind: { x: 0.125, p: [[0.75, -0.58], [0.535, -0.475], [0.325, -0.665], [0.075, -0.630]], r: [0.130, 0.082, 0.038, 0.034], mass: [0.66, -0.53, 0.08, 0.19, 0.16] }, paw: { r: 0.046, h: 0.075 },
    tail: { base: [0.885, -0.795], len: 0.66, r: [0.026, 0.020, 0.016, 0.015, 0.020, 0.012], hang: [-0.9, -1.5, -1.55, -1.55, -1.55], tuft: 1 },
    head: { hs: 0.138, c: [0.995, 0.810], skull: [0.14, -0.12, 0.96, 0.88, 0.98], cheek: [0.48, -0.24, 0.32, 0.50], muzzle: [-0.06, 0.68, 0.56, -0.34, 1.86, 0.375], wide: 1.05, bridge: [0.44, 0.56, 0.40, -0.02, 1.84, 0.27], brow: [0.50, 0.38, 0.50, 0.18], nose: [-0.24, 2.185, 0.300, 0.190, 0.095], nosePad: 'wide', jaw: [-0.54, 0.18, 0.32, -0.70, 1.72, 0.215], hinge: [-0.30, 0.06], lip: [-0.58, 2.10], corner: 1.24,
      eye: { p: [0.72, 0.20, 0.60], r: 0.235, dir: [0.80, 0.08, 0.60], w: 0.90, h: [0.70, 0.56], cant: 0.08, iris: 0.90, pupil: [0.22, 1.6], color: '#6a3c1a' }, ear: { type: 'leaf', at: [0.86, 0.42, -0.26], len: 1.18, w: 0.36, out: 1.50, back: 0.16, turn: 0.2 }, pads: 0.5, horns: 1 },
    fur: { trunk: 0.010, belly: 0.012, neck: 0.012, chest: 0.014, tail: 0.012, leg: 0.007, face: 0.010, cheek: 0.011, crown: 0.034, ear: 0.016, muzzle: 0.007 }, dens: 78,
  }),
  deer: merge(UNGULATE, {
    tall: 1.18, gait: { nodA: 0.045,  sway: 0.6, nod: 1.7, lift: 1, bob: 0.75, blade: 0.3, steady: 0.35, flex: 0.26, sink: 1.5 /* uzun ince bacak basışın sonunda yere yetmiyordu (toynak 2–5 mm havada, altı kare): omuz uçlarda daha çok iner */ } /* geyik başıyla yürür: her adımda boyun öne arkaya gider, sırt düz kalır */, headK: 0.88, shape: { len: 0.88, legs: 1.12, head: [0.04, -0.02] }, chest: [0.725, 0.20, 0.145, 0.205, 0.32], belly: [0.740, -0.18, 0.146, 0.178, 0.37], rump: [0.785, -0.50, 0.150, 0.178, 0.23], back: [0.885, 0.22, 0.895, -0.50, 0.045], neck: [[0.87, 0.36], [1.24, 0.58], 0.120, 0.080],
    front: { x: 0.080, p: [[0.665, 0.37], [0.545, 0.26], [0.300, 0.285], [0.070, 0.295]], r: [0.076, 0.044, 0.024, 0.020], mass: [0.72, 0.27, 0.055, 0.15, 0.115] }, hind: { x: 0.085, p: [[0.815, -0.50], [0.595, -0.390], [0.380, -0.590], [0.070, -0.550]], r: [0.112, 0.062, 0.025, 0.021], mass: [0.715, -0.46, 0.075, 0.185, 0.16] }, paw: { r: 0.029, h: 0.070 },
    tail: { base: [0.880, -0.70], len: 0.17, r: [0.020, 0.030, 0.034, 0.030, 0.020, 0.008], hang: [-0.8, -0.9, -1.0, -1.0, -1.0] },
    head: { hs: 0.130, c: [1.300, 0.635], skull: [0.10, -0.12, 0.90, 0.86, 1.02], cheek: [0.42, -0.24, 0.24, 0.44], muzzle: [-0.10, 0.62, 0.44, -0.28, 1.66, 0.215], wide: 0.95, bridge: [0.38, 0.52, 0.32, -0.06, 1.66, 0.14], brow: [0.46, 0.36, 0.50, 0.15], nose: [-0.170, 1.875, 0.165, 0.140, 0.095], nosePad: 'heart', jaw: [-0.48, 0.14, 0.24, -0.50, 1.46, 0.115], hinge: [-0.28, 0.04], lip: [-0.41, 1.78], corner: 1.00,
      eye: { p: [0.57, 0.16, 0.58], r: 0.230, dir: [0.76, 0.10, 0.64], w: 0.88, h: [0.72, 0.60], cant: 0.13, iris: 0.94, pupil: [0.22, 1.6], color: '#6e4420' }, ear: { type: 'leaf', at: [0.66, 0.56, -0.26], len: 1.62, w: 0.42, out: 0.98, back: 0.16, turn: 0.45 }, pads: 0.3 },
    fur: { trunk: 0.018, belly: 0.024, neck: 0.024, chest: 0.030, tail: 0.05, leg: 0.010, face: 0.010, cheek: 0.014, crown: 0.022, ear: 0.014, muzzle: 0.004 }, dens: 74,
  }),
};

/** Köpek burnu: küt, derin, alından basamakla ayrılan. l: uzunluk, w: kalınlık çarpanı. */
const BLUNT = (l = 1, w = 1) => { const z = (v) => 0.62 + (v - 0.62) * l; return { skull: [0.07, -0.12, 0.96, 0.83, 1.0], muzzle: [-0.20, 0.60, 0.50 * w, -0.250, z(1.38), 0.400 * w], bridge: [0.20, 0.62, 0.30 * w, -0.010, z(1.40), 0.240 * w], brow: [0.40, 0.42, 0.62, 0.20], nose: [0.020, z(1.700), 0.190 * lerp(1, w, 0.6), 0.140 * lerp(1, w, 0.6), 0.115], jaw: [-0.56, 0.10, 0.34, -0.560, z(1.26), 0.220 * w], lip: [-0.450, z(1.64)], corner: 0.80 * lerp(1, l, 0.5), cheek: [0.50, -0.28, 0.16, 0.52] }; };
// Köpek ve kedi cinsleri: biçimden sapmalar. Renkler beast-coat.js'tedir.
export const BREEDS = {
  dog: {
    // Burun küt ve derin, alından buruna belirgin bir basamak (stop); gözler tilkiden küçük.
    retriever: { tall: 0.76, neck: [[0.80, 0.34], [1.02, 0.56], 0.190, 0.165], chest: [0.660, 0.20, 0.192, 0.272, 0.33], fur: { trunk: 0.056, belly: 0.085, chest: 0.075, neck: 0.075, tail: 0.100, feather: 0.085, cheek: 0.050 }, head: { hs: 0.192, c: [1.115, 0.660], ear: { type: 'flop', len: 1.02, w: 0.50, at: [0.80, 0.42, -0.16], out: 2.52, back: 0.0 }, ...BLUNT(1.0) } },
    shepherd: { tall: 0.82, shape: { len: 0.86 }, rump: [0.725, -0.49, 0.165, 0.190, 0.22], back: [0.900, 0.24, 0.860, -0.52, 0.055], neck: [[0.82, 0.34], [1.04, 0.56], 0.185, 0.155], tail: { r: [0.04, 0.052, 0.062, 0.058, 0.042, 0.014], hang: [-1.0, -1.05, -0.75, -0.30, 0.05] }, fur: { trunk: 0.048, neck: 0.085, chest: 0.09, feather: 0.045 }, head: { hs: 0.184, ear: { len: 1.30, w: 0.44, out: 0.22, at: [0.50, 0.70, -0.20] }, ...BLUNT(1.12, 0.88) } },
    beagle: { sleek: 1, tall: 0.58, neck: [[0.79, 0.34], [1.00, 0.54], 0.170, 0.150], fur: { trunk: 0.018, belly: 0.02, neck: 0.022, chest: 0.024, tail: 0.030, leg: 0.014, cheek: 0.018, face: 0.012, crown: 0.014 }, tail: { len: 0.72, hang: [1.05, 1.0, 1.0, 1.1, 1.25], r: [0.036, 0.036, 0.034, 0.030, 0.024, 0.012] }, front: { r: [0.098, 0.064, 0.046, 0.046] }, hind: { r: [0.125, 0.070, 0.044, 0.044] }, head: { hs: 0.205, c: [1.085, 0.650], ear: { type: 'flop', len: 1.46, w: 0.54, at: [0.84, 0.26, -0.12], out: 2.62, back: 0 }, ...BLUNT(0.94, 0.96) } },
    husky: { tall: 0.80, neck: [[0.82, 0.34], [1.04, 0.55], 0.185, 0.160], fur: { trunk: 0.058, neck: 0.085, chest: 0.10, tail: 0.115, cheek: 0.085 }, tail: { len: 0.96, hang: [0.80, 1.45, 2.25, 2.95, 3.60], r: [0.040, 0.056, 0.062, 0.058, 0.042, 0.014], curl: 1 }, head: { hs: 0.186, c: [1.130, 0.645], ear: { len: 0.92, w: 0.42, out: 0.22 }, eye: { color: '#7fa9c4', cant: 0.12 }, ...BLUNT(0.96, 0.84) } },
    corgi: { tall: 0.48, headK: 0.81, shape: { len: 1, head: [0, 0], neck: [0, 0] }, chest: [0.555, 0.20, 0.215, 0.290, 0.37], belly: [0.560, -0.18, 0.200, 0.240, 0.42], rump: [0.590, -0.50, 0.195, 0.235, 0.26], back: [0.80, 0.24, 0.80, -0.46, 0.075], neck: [[0.76, 0.40], [1.02, 0.62], 0.200, 0.170], front: { x: 0.125, p: [[0.50, 0.42], [0.31, 0.29], [0.135, 0.345], [0.055, 0.375]], r: [0.120, 0.082, 0.058, 0.054], mass: [0.56, 0.30, 0.09, 0.18, 0.15] }, hind: { x: 0.125, p: [[0.54, -0.53], [0.335, -0.410], [0.180, -0.610], [0.055, -0.555]], r: [0.160, 0.100, 0.055, 0.054], mass: [0.48, -0.49, 0.09, 0.20, 0.17] }, paw: { r: 0.075 }, tail: { base: [0.70, -0.73], len: 0.14 }, head: { hs: 0.232, c: [1.150, 0.725], ear: { len: 1.24, w: 0.54, out: 0.38 }, ...BLUNT(0.96, 0.78) }, fur: { trunk: 0.050, chest: 0.10, cheek: 0.080, tail: 0.075 } },
    dalmatian: { sleek: 1, tall: 0.80, neck: [[0.82, 0.34], [1.05, 0.56], 0.165, 0.140], fur: { trunk: 0.013, belly: 0.013, neck: 0.015, chest: 0.016, tail: 0.016, leg: 0.010, cheek: 0.014, face: 0.009, crown: 0.012 }, tail: { len: 0.90, r: [0.034, 0.028, 0.022, 0.018, 0.013, 0.006], hang: [-0.75, -0.35, 0.1, 0.35, 0.5] }, head: { hs: 0.178, ear: { type: 'flop', len: 1.12, w: 0.48, at: [0.80, 0.42, -0.16], out: 2.52, back: 0 }, ...BLUNT(1.10, 0.96) } },
  },
  cat: {
    tabby: {}, ginger: {}, tuxedo: { sleek: 0.7, fur: { trunk: 0.024, belly: 0.030, neck: 0.028, chest: 0.032, tail: 0.028, cheek: 0.034, leg: 0.016 } }, black: { sleek: 0.7, fur: { trunk: 0.024, belly: 0.030, neck: 0.028, chest: 0.032, tail: 0.028, cheek: 0.034, leg: 0.016 }, head: { eye: { color: '#c9a52e' } } }, calico: {}, // tuxedo ve black kısa, sıkı tüylüdür
    siamese: { sleek: 1, chest: [0.72, 0.20, 0.145, 0.185, 0.34], belly: [0.745, -0.22, 0.130, 0.150, 0.38], rump: [0.775, -0.60, 0.145, 0.165, 0.22], neck: [[0.81, 0.35], [1.02, 0.57], 0.130, 0.115], tail: { r: [0.036, 0.030, 0.026, 0.023, 0.020, 0.011] }, front: { r: [0.082, 0.050, 0.038, 0.040] }, hind: { r: [0.115, 0.058, 0.037, 0.040] }, fur: { trunk: 0.020, cheek: 0.020, neck: 0.022, chest: 0.026, tail: 0.018, belly: 0.026 }, head: { hs: 0.205, c: [1.125, 0.665], skull: [0.06, -0.10, 0.90, 0.86, 0.94], cheek: [0.42, -0.28, 0.22, 0.42], muzzle: [-0.24, 0.52, 0.38, -0.31, 1.04, 0.190], bridge: [0.28, 0.50, 0.28, -0.12, 1.10, 0.105], nose: [-0.155, 1.215, 0.098, 0.068, 0.062], jaw: [-0.50, 0.12, 0.26, -0.52, 0.96, 0.125], lip: [-0.425, 1.18], corner: 0.70, ear: { len: 1.24, w: 0.58, out: 0.62, at: [0.60, 0.50, -0.10] }, eye: { color: '#5b95c8', cant: 0.20, r: 0.255 } } },
    persian: { tall: 0.36, chest: [0.66, 0.18, 0.190, 0.235, 0.32], belly: [0.665, -0.18, 0.185, 0.215, 0.36], rump: [0.72, -0.52, 0.185, 0.205, 0.22], fur: { trunk: 0.082, belly: 0.11, neck: 0.115, chest: 0.13, tail: 0.115, cheek: 0.115, crown: 0.040, leg: 0.040, feather: 0.05 }, tail: { len: 0.86 }, head: { hs: 0.250, c: [1.03, 0.625], skull: [0.08, -0.08, 1.02, 0.92, 0.88], cheek: [0.56, -0.26, 0.22, 0.52], muzzle: [-0.22, 0.44, 0.40, -0.28, 0.76, 0.240], bridge: [0.24, 0.46, 0.28, -0.04, 0.82, 0.115], nose: [-0.055, 0.985, 0.092, 0.062, 0.050], jaw: [-0.52, 0.08, 0.30, -0.52, 0.72, 0.160], lip: [-0.375, 0.96], corner: 0.56, ear: { len: 0.62, w: 0.42, out: 0.62, at: [0.66, 0.56, -0.10] }, eye: { r: 0.290, color: '#c07a24', p: [0.46, 0.10, 0.58] } } },
  },
};
export const BREED_NAMES = { dog: Object.keys(BREEDS.dog), cat: Object.keys(BREEDS.cat) };

/** Yavru: küçük gövde, iri baş ve göz, kısa burun, kısa bacak kalınlığına göre tombul. */
function young(F) {
  const H = F.head, m = H.corner, z = (v) => (v > 0.45 ? 0.45 + (v - 0.45) * 0.80 : v), pt = (a, k) => a.map((v, i) => (k.includes(i) ? z(v) : v)), fat = (q) => [q[0] - 0.01, q[1], q[2] * 1.06, q[3] * 1.05, q[4] * 0.92], leg = (L) => ({ ...L, r: L.r.map((v) => v * 1.14) });
  return { ...F, tall: F.tall * 0.56, chest: fat(F.chest), belly: fat(F.belly), front: leg(F.front), hind: leg(F.hind), tail: { ...F.tail, len: F.tail.len * 0.78 }, paw: { ...F.paw, r: F.paw.r * 1.14 }, young: true,
    head: { ...H, hs: H.hs * 1.30, c: [H.c[0] + 0.02, H.c[1] + 0.01], muzzle: pt(H.muzzle, [1, 4]), bridge: pt(H.bridge, [1, 4]), nose: pt(H.nose, [1]).map((v, i) => (i > 1 ? v * 0.92 : v)), jaw: pt(H.jaw, [1, 4]), lip: [H.lip[0], z(H.lip[1])], corner: 0.45 + (m - 0.45) * 0.85, eye: { ...H.eye, r: H.eye.r * 1.14 }, ear: { ...H.ear, len: H.ear.len * 0.86 } } };
}
/**
 * Oranlar: `shape: { len, legs, rigid, head: [dy, dz], neck: [dy, dz] }`. len: omuzdan kalçaya gövde boyu çarpanı (köpek omuz yüksekliği kadar uzundur, daha uzunu gelincik gibi okunur),
 * legs: bacak boyu çarpanı (gövde ve baş birlikte yükselir), head/neck: başın ve boynun taşınışı. Yüz ölçülerine dokunmaz.
 */
function proportion(F) {
  const s = F.shape; if (!s) return F;
  const z0 = F.front.p[0][1], k = s.len ?? 1, ys = F.front.p[0][0], dy = ys * ((s.legs ?? 1) - 1), Z = (z) => (z < z0 ? z0 + (z - z0) * k : z), yz = (p, a = 0, b = 0) => [p[0] + dy + a, Z(p[1]) + b], ell = (q) => [q[0] + dy, Z(q[1]), ...q.slice(2)];
  const leg = (L) => { const sh = Z(L.p[0][1]) - L.p[0][1]; return s.rigid ? { ...L, p: L.p.map((q) => [q[0] + dy * Math.min(1, Math.max(0, q[0] / ys)), q[1] + sh]), mass: [L.mass[0] + dy, L.mass[1] + sh, ...L.mass.slice(2)] } /* rigid: bacak biçimini korur, kalçasıyla birlikte kayar (farenin altına katlı bacağı gövdeyle uzayınca zikzak yapıyordu) */ : { ...L, p: L.p.map((q) => [q[0] + dy * Math.min(1, Math.max(0, q[0] / ys)), Z(q[1])]), mass: ell(L.mass) }; }, hd = s.head ?? [0, 0], nk = s.neck ?? [0, 0];
  return { ...F, chest: ell(F.chest), belly: [F.belly[0] + dy, Z(F.belly[1]), F.belly[2], F.belly[3], F.belly[4] * (1 + (k - 1) * 0.7)], rump: ell(F.rump), back: [F.back[0] + dy, F.back[1], F.back[2] + dy, Z(F.back[3]), F.back[4]],
    neck: [yz(F.neck[0]), yz(F.neck[1], nk[0], nk[1]), F.neck[2], F.neck[3]], front: leg(F.front), hind: leg(F.hind), tail: { ...F.tail, base: yz(F.tail.base) }, head: { ...F.head, c: yz(F.head.c, hd[0], hd[1]) } };
}
/** Türün (ve cinsin) ölçüleri; r(a, b): bireysel küçük farklar. Döner: iskelet noktaları eklenmiş ölçü nesnesi. */
export function beastDims(species, breed = null, r = null, eyeColor = null, cub = false) {
  const F0 = breed ? merge(FORMS[species], BREEDS[species][breed]) : FORMS[species], F1 = proportion(cub ? young(F0) : F0), hk = cub ? 1 : F1.headK ?? 1;
  // Yetişkinin başı (headK): yüz ölçüleri baş biriminde kaldığı için baş bütünüyle küçülür; boynun ucu başın ardından gelir, yüzdeki tüy de başla kısalır. Yavruda uygulanmaz: iri baş yavrunun işaretidir.
  const F = hk === 1 ? F1 : { ...F1, head: { ...F1.head, hs: F1.head.hs * hk }, neck: [F1.neck[0], [0, 1].map((i) => F1.neck[1][i] + (F1.head.c[i] - F1.neck[1][i]) * (1 - hk) * 0.6), F1.neck[2], F1.neck[3] * (0.5 + 0.5 * hk)], fur: { ...F1.fur, cheek: F1.fur.cheek * hk, face: F1.fur.face * hk, crown: F1.fur.crown * hk } }, D = { ...F, species, breed };
  if (r) { D.tall = F.tall * r(0.94, 1.07); D.head = { ...F.head, hs: F.head.hs * r(0.97, 1.05) }; D.tail = { ...F.tail, len: F.tail.len * r(0.92, 1.08) }; }
  D.head = { ...D.head, eye: { ...D.head.eye, dir: norm(D.head.eye.dir), ...(eyeColor && { color: eyeColor }) } };
  const v = (x, p) => [x, p[0], p[1]], leg = (L) => L.p.map((p, i) => v(L.x * [1, 1.04, 1, 1][i], p));
  D.F = leg(D.front); D.H = leg(D.hind);
  D.hc = v(0, D.head.c); D.n0 = v(0, D.neck[0]); D.n1 = v(0, D.neck[1]); D.hipM = v(0, D.hind.p[0]); D.shM = v(0, D.front.p[0]);
  // Kuyruk: kökten uca NT parça; açılar yatay-geriden ölçülür (+ yukarı).
  D.tj = [v(0, D.tail.base)]; const sl = D.tail.len / NT; for (let i = 0; i < NT; i++) { const a = D.tail.hang[i], q = D.tj[i]; D.tj.push([0, q[1] + Math.sin(a) * sl, q[2] - Math.cos(a) * sl]); }
  // Ağız: menteşe, dudak çizgisinin yönü.
  const H = D.head, [hy, hz] = H.hinge; H.alpha = Math.atan2(H.lip[0] - hy, H.lip[1] - hz); H.reach = Math.hypot(H.lip[0] - hy, H.lip[1] - hz);
  D.L = D.hipM[2] - D.shM[2];
  return D;
}

/** Yerde kapladığı yer ve adım ölçüsü (omuz birimi): film.js yol ve adım planı. */
export const beastSpan = (D) => { const H = D.head, zh = D.head.c[1], nose = zh + (H.nose[1] + H.nose[4]) * H.hs, tail = -D.hind.p[0][1] + 0.16, off = (zh + tail) * 0.45 - tail; return { root: -off, head: zh + off, nose: nose + off, tail: tail - off, headR: H.hs * 1.05, bodyR: D.belly[2] + D.fur.trunk * 0.6, leg: Math.min(D.H[0][1], D.F[0][1] * 1.1) }; }; // root: iskeletin z'si köke göre −off kadar kayar

// ───────────────────────── Yontma ─────────────────────────
const _a = [0, 0, 0];
/** Dirsekli bir uzvun parçaları: her parçaya uzaklık d[0…3]. */
function legParts(L, R, mass, paw, hoof, x, y, z, d) {
  const [a, b, c, e] = L;
  d[0] = Math.min(9, smin(cone(x, y, z, a, b, R[0], R[1]), ell(x - a[0] + 0.012, y - mass[0], z - mass[1], mass[2], mass[3], mass[4]), 0.06));
  d[1] = cone(x, y, z, b, c, R[1], R[2]);
  d[2] = cone(x, y, z, c, e, R[2], R[3]);
  if (hoof) { // tırnak: aşağı doğru genişleyen kesik koni, önden yarık
    const t = clamp((paw.h * 1.25 - y) / (paw.h * 1.25)), cz = e[2] + 0.35 * paw.r + 0.55 * paw.r * t, rr = lerp(R[3] * 1.12, paw.r * 1.16, t), dx = (x - e[0]) / 0.92, dz = (z - cz) / 1.18;
    let q = Math.hypot(dx, dz) - rr; q = smax(q, y - paw.h * 1.35, 0.02); q = Math.max(q, -y); d[3] = smax(q, -(Math.abs(x - e[0]) - 0.0035 + 0.5 * Math.max(0, cz - z + paw.r * 0.2)), 0.008);
    d[2] = smin(d[2], ell(x - e[0], y - e[1] - 0.012, z - e[2] + 0.01, R[3] * 1.22, R[3] * 1.3, R[3] * 1.35), 0.02);
  } else { // pati: tarak kütlesi, dört parmak, taban düz
    const r = paw.r, L2 = paw.len, u = (x - e[0]) / 1.04;
    let q = ell(u, y - r * 0.72, z - e[2] - r * 0.15 * L2, r * 0.98, r * 0.80, r * 1.10 * L2);
    for (const [tx, tz, tr] of [[-0.62, 0.72, 0.36], [-0.22, 1.00, 0.40], [0.22, 1.00, 0.40], [0.62, 0.72, 0.36]]) q = smin(q, ell(u - tx * r, y - r * 0.44, z - e[2] - (tz * L2 - 0.05) * r, r * tr, r * 0.46, r * tr * 1.35), r * 0.16);
    d[3] = smax(q, r * 0.05 - y, r * 0.25);
  }
  return d;
}
const segD = (x, y, z, A, C) => cone(x, y, z, A, C, 0, 0);

/** Kapalı ağızlı baş (baş birimi, x ≥ 0). */
function headClosed(H, x, y, z) {
  const [sy, sz, rx, ry, rz] = H.skull, [cx, cy, cz, cr] = H.cheek, [m0, mz0, mr0, m1, mz1, mr1] = H.muzzle, [b0, bz0, br0, b1, bz1, br1] = H.bridge, [ky, kz0, kr0, k1, kz1, kr1] = H.jaw, [wx, wy, wz, wr] = H.brow, W = H.wide;
  let d = ell(x, y - sy, z - sz, rx, ry, rz);
  d = smin(d, ell(x - cx, y - cy, z - cz, cr, cr * 0.94, cr * 1.06), 0.34);
  d = smin(d, cone(x / W, y, z, [0, m0, mz0], [0, m1, mz1], mr0, mr1), 0.26);
  d = smin(d, cone(x, y, z, [0, b0, bz0], [0, b1, bz1], br0, br1), 0.16);
  if (H.pads) d = smin(d, ell(x - 0.17, y - m1 - 0.03, z - mz1 - mr1 * 0.42, 0.21 * (0.7 + 0.3 * H.pads), 0.19, 0.20), 0.07); // bıyık yastıkları
  let j = cone(x, y, z, [cx * 0.55, ky, kz0], [0, k1, kz1], kr0, kr1); j = smin(j, cone(x, y, z, [0, ky - 0.02, kz0], [0, k1, kz1], kr0 * 0.8, kr1), 0.12);
  d = smin(d, j, 0.14);
  d = smin(d, ell(x - wx, y - wy, z - wz, wr * 1.3, wr * 0.8, wr), 0.20); // kaş kemeri
  const e = H.eye, ex = x - e.p[0], ey = y - e.p[1], ez = z - e.p[2], u = ex * e.dir[0] + ey * e.dir[1] + ez * e.dir[2];
  d = smax(d, -ell(ex - e.dir[0] * e.r * 1.28, ey - e.dir[1] * e.r * 1.28, ez - e.dir[2] * e.r * 1.28, e.r * 1.15, e.r * 0.72, e.r * 0.8), 0.12);
  const er = Math.sqrt(ex * ex + ey * ey + ez * ez); if (u > -e.r) d = smin(d, er - e.r * 1.05, 0.07); // göz küresini saran kapak
  // Burun ucu: deri, delikler
  const [ny, nz, nx, nh, nd] = H.nose; let n;
  if (H.disc) { n = smax(ell(x, y - ny, z - nz + 0.02, nx, nh, 0.34), z - nz - 0.05, 0.10); /* diskin kenarı yuvarlaktır: keskin kenar ağda basamaklanır */ n = smin(n, Math.hypot(Math.abs(Math.hypot(x / nx, (y - ny) / nh) - 0.93) * nh, z - nz + 0.01) - 0.05, 0.04); /* diskin kenar halkası yuvarlak kesitlidir: köşeli kesit ağda basamaklanır */ n = smax(n, -ell(x - 0.125, y - ny, z - nz - 0.05, 0.055, 0.085, 0.08), 0.03); }
  else if (typeof H.nosePad === 'string') n = ell(x, y - ny, z - nz, nx * 0.94, nh * 0.94, nd * 0.94); /* burun derisini kendi sık ağı çizer (beast.js): altında yalnız düz bir çekirdek kalır, kaba ağın burun delikleri ve kanatları üstünden köşe köşe çıkmaz */
  else { n = ell(x, y - ny, z - nz, nx, nh, nd); n = smin(n, ell(x - nx * 0.62, y - ny + nh * 0.12, z - nz + nd * 0.25, nx * 0.50, nh * 0.80, nd * 0.85), 0.03); n = smax(n, -ell(x - nx * 0.52, y - ny + nh * 0.05, z - nz - nd * 0.72, nx * 0.20, nh * 0.26, nd * 0.5), 0.03); n = smax(n, -ell(x - nx * 0.98, y - ny + nh * 0.35, z - nz - nd * 0.1, nx * 0.34, nh * 0.16, nd * 0.5), 0.03); }
  d = smin(d, n, 0.035);
  if (!H.disc && typeof H.nosePad !== 'string') d = smax(d, -cone(x, y, z, [0, ny - nh * 0.9, nz + nd * 0.45], [0, H.lip[0], H.lip[1] + 0.05], 0.014, 0.018), 0.04); // burun altı yarığı
  return d;
}
/** Ağzın açısı: baş noktası → { φ: dudak çizgisinin üstü (+), r, w: çene payı, u: ağız köşesinin önünde mi }. */
/** Dudak çizgisinin eğrisi (açı): burnun altında yukarı çıkar, bıyık yastığının altında iner; kedide 'w' çizgisi. */
export const LOWBOW = 0.25;
export const bowAt = (H, x, r) => { if (H.disc) return 0; const b = H.bow ?? (0.35 + 0.65 * (H.pads ?? 0)), t = Math.abs(x) / ((H.mw ?? 0.42) * 0.9 + 0.10), g = t - 0.62; return b * (0.085 * Math.exp(-t * t * 7) - 0.035 * Math.exp(-g * g * 7)) * ss(H.corner + 0.05, H.reach * 0.86, r) / Math.max(0.3, r); };
function jawAt(H, x, y, z, out) {
  const dy = y - H.hinge[0], dz = z - H.hinge[1], r = Math.hypot(dy, dz); let f = Math.atan2(dy, dz) - H.alpha; if (f < -Math.PI) f += 2 * Math.PI; f -= bowAt(H, x, r) * lerp(LOWBOW, 1, ss(-GAPE * 0.75, -GAPE * 0.25, f)); /* alt dudak neredeyse düzdür (yuvarlak bir U); üst dudak eğriyi taşır. */ /* dudak çizgisi düz değildir: burnun altında kalkar, yanlarda iner */
  const q = r - Math.max(0, x - (H.mw ?? 0.42)) * 1.5, near = Math.abs(f) < 1.7 ? 1 : 0, c = ss(H.corner - 0.35, H.corner, q) * near, span = Math.min(0.42, (H.reach - H.corner) * 0.62), u = ss(H.corner, H.corner + span, q) * near; // c: köşeye varış, u: köşenin önü (dudaklar ayrı)
  const hi = lerp(lerp(0.62, 0, c), -GAPE * 0.5 + 0.02, u), lo = lerp(lerp(-GAPE - 0.75, -GAPE, c), -GAPE * 0.5 - 0.02, u), k = clamp((f - lo) / (hi - lo));
  out.f = f; out.r = r; out.q = q; out.u = u; out.w = f < -2.2 || f > 2.2 ? 0 : (1 - lerp(k * k * (3 - 2 * k), k, c)) * ss(0.0, 0.3, r) * ss(-2.2, -1.7, f); return out;
}
const J = { f: 0, r: 0, q: 0, u: 0, w: 0 };
const toClosed = (H, y, z, j, o) => { const a = GAPE * j.w, c = Math.cos(a), s = Math.sin(a), dy = y - H.hinge[0], dz = z - H.hinge[1]; o[1] = H.hinge[0] + dy * c + dz * s; o[2] = H.hinge[1] + dz * c - dy * s; return o; };
/** Dudakların arasındaki boşluk (+: ağzın içi). Ağız köşesinde dudaklar bir noktada birleşir. */
const gapAt = (H, j) => Math.min(j.r * Math.sin(-j.f), j.r * Math.sin(j.f + GAPE), (j.q - H.corner) * 0.9) - 0.5 * H.corner * GAPE * (1 - ss(-0.05, Math.min(0.42, (H.reach - H.corner) * 0.62), j.q - H.corner));
/** Açık ağızlı baş (baş birimi, x ≥ 0). */
/** Alt çeneyi daraltan kesim (baş birimi, kapalı ağız uzayında z): dışı +. */
const chinCut = (H, x, cz, r, u, f = 0) => { const m = H.muzzle, wj = lerp(m[2], m[5], clamp((cz - m[1]) / (m[4] - m[1]))) * H.wide * (H.under ?? 0.80), rc = H.corner + 0.02, L1 = Math.max(0.1, H.reach * 0.965 - rc), e = Math.hypot(x / wj, Math.max(0, r - rc) / L1) - 1; return lerp(-1, e * wj, u) - 0.5 * ss(-GAPE - 0.10, -GAPE - 0.70, f); /* kesim çenenin altına doğru yumuşakça biter: alanın bittiği açıda basamak (çene altında soluk bir çıkıntı) kalmaz */ };
/** Ağzın iç yüzleri (aralık, damak ve dil yatağı oyukları) tek alan olarak: içi +. headField ile aynı ölçüler. */
const innerAt = (H, x, j, a, d0) => { let g = gapAt(H, j); if (j.u > 0.5) { const cz = H.hinge[1] + (H.corner + H.reach) * 0.5 * Math.cos(H.alpha), cy = H.hinge[0] + (H.corner + H.reach) * 0.5 * Math.sin(H.alpha), L = (H.reach - H.corner) * 0.5, low = j.f < -GAPE * 0.5; g = Math.max(g, Math.min(-d0 - SKIN, -ell(x, a[1] - cy, a[2] - cz + (low ? 0.16 : 0.10), H.muzzle[5] * H.wide * (low ? 0.40 : 0.62) + (low ? 0 : 0.04), low ? 0.075 : 0.085, L * (low ? 0.74 : 0.86)))); } return g; };
const SKIN = 0.05; // oyuklar dış yüze bundan fazla yaklaşmaz: ince çenede çenenin altı delinmez
function headField(H, x, y, z) {
  const j = jawAt(H, x, y, z, J), f = j.f, r = j.r, u = j.u; toClosed(H, y, z, j, _a); let d = headClosed(H, x, _a[1], _a[2]); const d0 = d;
  if (f < 0.25 && f > -GAPE - 0.25 && r > H.corner - 0.3) {
    d = smax(d, gapAt(H, j), 0.075); // yuvarlak dudak kenarı: keskin kenar ağda tırtıklanır
    const cz = H.hinge[1] + (H.corner + H.reach) * 0.5 * Math.cos(H.alpha), cy = H.hinge[0] + (H.corner + H.reach) * 0.5 * Math.sin(H.alpha), L = (H.reach - H.corner) * 0.5; // damak ve dil yatağı
    { const low = f < -GAPE * 0.5, o0 = low && u > 0 ? Math.max(d0, chinCut(H, x, _a[2], r, u, f)) : d0; /* daraltılmış çenenin yanı da dış yüzdür: dil yatağı ona da yaklaşmaz, ince duvar kalmaz */ if (u > 0.5) d = smax(d, Math.min(-o0 - SKIN, -ell(x, _a[1] - cy, _a[2] - cz + (low ? 0.16 : 0.10), H.muzzle[5] * H.wide * (low ? 0.40 : 0.62) + (low ? 0 : 0.04), low ? 0.075 : 0.085, L * (low ? 0.74 : 0.86))), 0.03); } // alt çenede dil yatağı dardır: kenarında kalın bir dudak kalır, ince duvar ağda parçalanmaz
  }
  if (f < -GAPE * 0.5 && f > -GAPE - 0.7 && r > H.corner - 0.3 && u > 0) d = smax(d, chinCut(H, x, _a[2], r, u, f), 0.09); // alt çene üst dudaktan dar ve kısadır: önden bakınca yuvarlak bir çene, düz bir tahta değil
  return d;
}

/** Kulağın t yerindeki (0 dip, 1 uç) kesiti: yayın yarıçapı, yarı açısı, ortasının öne uzaklığı ve duvarın yarı kalınlığı. */
function earArc(E, t) {
  const T = E.type; let w;
  if (T === 'prick') w = E.w * (0.80 + 0.40 * Math.sin(Math.min(1, t * 1.6) * 1.9) * (1 - t)) * Math.pow(1 - t, 0.72) + 0.03; else if (T === 'round') w = E.w * Math.sqrt(Math.max(0.03, 1 - Math.pow(Math.max(0, t * 1.42 - 0.42), 2.2))) /* uçta genişlik sıfıra inmez: ağda çentik açılmaz */ * (0.62 + 0.38 * ss(0, 0.4, t)); else if (T === 'long') w = E.w * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.10))) * Math.pow(Math.max(0, 1 - t), 0.36) + 0.02; else w = E.w * Math.sin(Math.PI * Math.pow(clamp(t * 0.94 + 0.05), 0.62)) + 0.04;
  // Kesit: öne açık yay. Yay kapandıkça kulak külah gibi derinleşir.
  // Dik kulakta yay iki yanda eşit kapanmaz: dış kenar dipte kıvrılır, iç kenar düz kalır. İki kenar da yarım çemberi aşarsa iç kenar öne dolanıp kulağın yanında ayrı bir çubuk gibi durur.
  const wide = T === 'prick' ? lerp(1.62, 1.12, t) : T === 'round' ? 1.15 : T === 'long' ? lerp(1.9, 1.35, t) : T === 'leaf' ? lerp(2.0, 0.95, t) : 0.75, R = w / Math.sin(Math.min(1.57, wide)) * (wide > 1.57 ? 0.9 : 1);
  return { R, wide, cn: R * (T === 'flop' ? 0.72 : 0.55), th: lerp(0.060, 0.034, t) * (T === 'flop' ? 1.45 : 1) };
}
/** Kulak (kulak birimi: t boyunca 0–1; kendi eksenlerinde u yana, v uca, n öne). */
function earField(E, u, v, n, cell = 0) { // cell: ağ gözü; duvar ondan ince olursa delinir
  const L = E.len, t = clamp(v / L, 0, 1), T = E.type, { R, wide, cn, th: th0 } = earArc(E, t), open = T === 'prick' && u < 0 ? lerp(1.05, 0.90, t) : wide, th = Math.max(th0, cell * 1.05);
  const a = Math.atan2(Math.abs(u), -(n - cn)), rr = Math.hypot(u, n - cn); // yayın ortası öndedir
  let d = a < open ? Math.abs(rr - R) - th : Math.hypot(Math.abs(u) - R * Math.sin(open), n - cn + R * Math.cos(open)) - th;
  d = Math.max(d * 0.85, (v - L) * 0.7, -v - (T === 'flop' ? 0.12 : 0.32));
  return d;
}
/** Kulağın eksenleri (baş biriminde, sol kulak): { o, X: yana, Y: uca, Z: öne }. */
export function earFrame(E) {
  const cs = Math.cos, sn = Math.sin, Y = norm([sn(E.out) * cs(E.back), cs(E.out) * cs(E.back), -sn(E.back)]);
  let Z = E.type === 'flop' ? norm([-0.95, -0.06, -0.30]) : norm([sn(E.turn), 0.10, cs(E.turn)]); Z = norm(add(Z, Y, -dot(Z, Y))); return { o: E.at, X: cross(Y, Z), Y, Z };
}

// ───────────────────────── Ağlar ─────────────────────────
/**
 * Alanı ve kemik paylarını kurar. Döner: { field(x, y, z), bind(x, y, z) → [[kemik, pay]…], where(x, y, z) → bölge bilgisi (boya ve tüy için), head(p) → baş birimi }.
 */
export function sculpt(D) {
  const H = D.head, hs = H.hs, R = [D.front.r, D.hind.r], hoof = D.paw.type === 'hoof', nd = norm(sub(D.n1, D.n0)), nl = Math.hypot(...sub(D.n1, D.n0)), wool = D.wool ? 1 : 0, df = [0, 0, 0, 0], dh = [0, 0, 0, 0], [by0, bz0, by1, bz1, br] = D.back, NM = mix3(D.n1, D.hc, 0.12);
  const trunk = (x, y, z) => {
    const c = D.chest, b = D.belly, r = D.rump;
    let d = ell(x, y - c[0], z - c[1], c[2], c[3], c[4]); d = smin(d, ell(x, y - b[0], z - b[1], b[2], b[3], b[4]), 0.13); d = smin(d, ell(x, y - r[0], z - r[1], r[2], r[3], r[4]), 0.12);
    d = smin(d, cone(x, y, z, [0, by0 - br, bz0], [0, by1 - br, bz1], br, br), 0.10);
    if (wool) d -= 0.018 * noise(x * 13, y * 13, z * 13) + 0.010 * noise(x * 29, y * 29, z * 29);
    return d;
  };
  const neck = (x, y, z) => cone(x, y, z, D.n0, add(D.hc, [0, -0.25 * hs, -0.35 * hs]), D.neck[2], D.neck[3]) - (wool ? 0.012 * noise(x * 17, y * 17, z * 17) : 0);
  const tail = (x, y, z) => { let d = 9; for (let i = 0; i < NT; i++) d = smin(d, cone(x, y, z, D.tj[i], D.tj[i + 1], D.tail.r[i], D.tail.r[i + 1]), 0.018); return d; };
  const legs = (x, y, z) => { legParts(D.F, R[0], D.front.mass, D.paw, hoof, x, y, z, df); legParts(D.H, R[1], D.hind.mass, hoof ? D.paw : D.gait.hop || D.gait.scurry ? { ...D.paw, len: D.paw.len * 1.35 } : D.paw, hoof, x, y, z, dh); };
  const kl = 0.045, limb = (d) => smin(smin(smin(d[0], d[1], kl), d[2], 0.018), d[3], hoof ? 0.006 : 0.022);
  const headAt = (x, y, z) => headField(H, x / hs, (y - D.hc[1]) / hs, (z - D.hc[2]) / hs) * hs;
  // Bacaklar ayrı kapalı kütlelerdir (torso'nun içine girer): but ve omuz katlanınca karnın derisini çekmez. field: hepsinin yumuşak birleşimi (normal ve oyuk için).
  const legF = (x, y, z) => limb(legParts(D.F, R[0], D.front.mass, D.paw, hoof, x, y, z, df)), hindPaw = hoof ? D.paw : D.gait.hop || D.gait.scurry ? { ...D.paw, len: D.paw.len * 1.35 } : D.paw, legH = (x, y, z) => limb(legParts(D.H, R[1], D.hind.mass, hindPaw, hoof, x, y, z, dh));
  const field = (x0, y, z) => { const x = Math.abs(x0); legs(x, y, z); return smin(smin(torso(x, y, z), limb(df), 0.07), limb(dh), 0.085); };
  const rest = (x0, y, z) => { const x = Math.abs(x0); legs(x, y, z); return Math.min(trunk(x, y, z), limb(dh)); }; // kuyruğun dışında kalan gövde
  const torso = (x0, y, z) => {
    const x = Math.abs(x0);
    let d = trunk(x, y, z); d = smin(d, neck(x, y, z), 0.10); d = smin(d, tail(x, y, z), 0.035);
    if (Math.abs(z - D.hc[2]) < 3 * hs && y > D.hc[1] - 2 * hs) d = smin(d, headAt(x, y, z), 0.05);
    return d;
  };
  const tipN = (d) => Math.exp(-Math.max(-0.02, d) / 0.022);
  const chain = (ds, k, base, w, out) => { let m = Infinity, s = 0; for (const d of ds) m = Math.min(m, d); const e = ds.map((d) => Math.exp(-(d - m) / k)); for (const q of e) s += q; e.forEach((q, i) => out.push([base + i, (w * q) / s])); };
  const bind = (x0, y, z, part = 0) => { // part: 0 gövde, 1 ön bacak, 2 arka bacak
    const x = Math.abs(x0), out = []; legs(x, y, z);
    const dt = trunk(x, y, z), dn = neck(x, y, z), dl = tail(x, y, z), hd = Math.abs(z - D.hc[2]) < 3 * hs && y > D.hc[1] - 2 * hs ? headAt(x, y, z) : 9, a = part ? [9, 9, 9, part === 1 ? 0 : 9, part === 2 ? 0 : 9, 9] : [dt, dn, hd, 9, 9, dl], m = Math.min(...a), e = a.map((d) => Math.exp(-(d - m) / 0.020)), s = e.reduce((p, q) => p + q), [wt, wn, wh, wf, wk, wl] = e.map((q) => q / s);
    const zf = D.shM[2], zb = D.hipM[2], c = ss(lerp(zb, zf, 0.40), lerp(zb, zf, 0.86), z), p = 1 - ss(lerp(zb, zf, 0.06), lerp(zb, zf, 0.50), z); out.push([B.C, wt * c], [B.P, wt * p], [B.L, wt * Math.max(0, 1 - c - p)]);
    const t = dot(sub([x, y, z], D.n0), nd) / nl, n2 = ss(0.25, 0.85, t), nh = ss(0.80, 1.30, t), n0 = 1 - ss(-0.35, 0.25, t); out.push([B.C, wn * n0], [B.N1, wn * (1 - n0) * (1 - n2)], [B.N2, wn * (1 - n0) * n2 * (1 - nh)], [B.H, wn * (1 - n0) * n2 * nh]);
    if (wh > 1e-3) { const j = jawAt(H, x / hs, (y - D.hc[1]) / hs, (z - D.hc[2]) / hs, J); out.push([B.H, wh * (1 - j.w)], [B.J, wh * j.w]); }
    const sF = x0 >= 0 ? B.FL : B.FR, sH = x0 >= 0 ? B.HL : B.HR;
    // Kalça ve omuz: kökün çevresi gövdeyle kalır, dize doğru bacağa geçer. Dikiş yerinden oynamaz, but dönerken derisi esner.
    const limbW = (J, r, d3, base, w, trunkB) => { const v = sub(J[1], J[0]), u = dot(sub([x, y, z], J[0]), v) / dot(v, v), k = 1 - ss(-0.30, 0.85, u); out.push([trunkB, w * k]); chain([0, 1, 2].map((i) => segD(x, y, z, J[i], J[i + 1]) - r[i] * 0.4).concat(d3 + (hoof ? 0.004 : 0.010)), 0.024, base, w * (1 - k), out); };
    if (wf > 1e-3) limbW(D.F, R[0], df[3], sF, wf, B.C);
    if (wk > 1e-3) limbW(D.H, R[1], dh[3], sH, wk, B.P);
    if (wl > 1e-3) chain(Array.from({ length: NT }, (_, i) => segD(x, y, z, D.tj[i], D.tj[i + 1])), D.tail.len * 0.045, B.T, wl, out);
    const acc = new Map(); for (const [b, w] of out) acc.set(b, (acc.get(b) ?? 0) + w); return [...acc];
  };
  // Bölge: boya, tüy boyu ve yönü bununla seçilir. Ağırlıklar [gövde, boyun, baş, ön bacak, arka bacak, kuyruk].
  /** Dudak kenarına işaretli uzaklık (baş birimi): + dış yüz, − dudakların değen yüzü; ağzın dışında 9. */
  const _r = [0, 0, 0], JR = { f: 0, r: 0, q: 0, u: 0, w: 0 }, rimAt = (x, y, z) => { const hx = Math.abs(x) / hs, hy = (y - D.hc[1]) / hs, hz = (z - D.hc[2]) / hs, j = jawAt(H, hx, hy, hz, JR); if (!(j.f < 0.7 && j.f > -GAPE - 0.7 && j.r > H.corner - 0.3)) return 9; toClosed(H, hy, hz, j, _r); const d0 = headClosed(H, hx, _r[1], _r[2]); let o = d0; if (j.f < -GAPE * 0.5 && j.u > 0) o = Math.max(o, chinCut(H, hx, _r[2], j.r, j.u, j.f)); /* alt çenenin daraltılmış yanı da dış yüzdür */ return o - innerAt(H, hx, j, _r, o); };
  const where = (x0, y, z) => {
    const x = Math.abs(x0); legs(x, y, z); const hd = Math.abs(z - D.hc[2]) < 3 * hs && y > D.hc[1] - 2.2 * hs ? headAt(x, y, z) : 9, a = [trunk(x, y, z), neck(x, y, z), hd, limb(df), limb(dh), tail(x, y, z)], m = Math.min(...a), e = a.map((d) => Math.exp(-(d - m) / 0.030)), s = e.reduce((p, q) => p + q);
    const Q = { x, sx: x0, y, z, w: e.map((q) => q / s), toe: [df[3], dh[3]], legD: [df[2], dh[2]], t: 0, nk: dot(sub([x, y, z], D.n0), nd) / nl };
    if (Q.w[5] > 0.01) { let b = 9; for (let i = 0; i < NT; i++) { const A = D.tj[i], C = D.tj[i + 1], v = sub(C, A), u = clamp(dot(sub([x0, y, z], A), v) / dot(v, v)), q = Math.hypot(...sub(add(A, v, u), [x0, y, z])); if (q < b) { b = q; Q.t = (i + u) / NT; } } }
    const hy = (y - D.hc[1]) / hs, hz = (z - D.hc[2]) / hs, j = jawAt(H, x / hs, hy, hz, J); Q.h = [x / hs, hy, hz]; Q.jaw = j.w; toClosed(H, hy, hz, j, _a); Q.hc = [x / hs, _a[1], _a[2]];
    // Ağzın içi: kamanın iki yüzü. in: 0 dış, 1 iç; lip: kenara uzaklık.
    Q.in = 0; if (j.q > H.corner - 0.05 && j.f < 0.07 && j.f > -GAPE - 0.07 && Q.w[2] > 0.2) { const f = Math.min(Math.abs(j.f), Math.abs(j.f + GAPE)) * j.r, mid = j.f < 0 && j.f > -GAPE; Q.in = (mid || f < 0.06) && gapAt(H, j) > -0.045 ? 1 : mid ? (Math.abs(x / hs) < (H.mw ?? 0.42) * 0.8 ? 1 : -1) : 0; /* ortada kalan köşe derisi boğazdır: koyu */ if (Q.in < 1 && j.u > 0.5 && f < 0.16 && j.r < H.reach * 0.90 && Math.abs(x / hs) < H.muzzle[5] * H.wide * 0.62 + 0.05) Q.in = 1; } /* damak ve dil yatağı oyukları da ağzın içidir: kürk rengi almaz */ // −1: köşedeki deri, ağız kapanınca içeri katlanır
    Q.rim = rimAt(x, y, z); if (Q.rim < 8 && (Q.in >= 0 || j.u > 0.5)) Q.in = Q.rim < 0.007 ? 1 : 0; /* eşik, köşelerin oturduğu çizginin (0.015) içindedir: kenardaki köşelerin hepsi dış sayılır, sınır bir içeri bir dışarı oynamaz */ /* dudakların değen düz yüzünde rim ≈ 0'dır: işareti köşe köşe oynar, o yüz içeri sayılır */ /* köşe derisi (−1) yalnız köşededir: geniş ağızlı domuzda alt dudak boyunca serpilip kenarı testere dişi yapmaz */ // dudak kenarı tek bir düzgün eğridir (rim = 0): içi ve dışı ona göre ayrılır, köşe köşe değil
    return Q;
  };
  return { field, torso, rest, legF, legH, bind, where, rimAt, nd, NM, rim: (x, y, z) => { const r = rimAt(x, y, z); return r < 8 && JR.u > 0.15 ? (r - 0.015) * hs : 9; } }; /* köşeler iç-dış sınırının (where: rim = 0.015) üstüne oturur */ // köşede iki dudak kenarı birleşir: orada köşeler kenara çekilmez (çekilirse üçgenler büzülür, ışınsı çizgiler çıkar)
}

/** Gövde ve baş ağları. cell: [gövde, baş] hücre boyu (omuz birimi). Boyunda iki ağ aynı yüzeyde biraz üst üste biner. */
export function meshes(D, S, [cb, ch]) {
  const hs = D.head.hs, sideP = (x, y, z) => dot(sub([x, y, z], S.NM), S.nd), band = 0.05, H = D.head;
  const keep = (M, test) => { const map = new Int32Array(M.ao.length).fill(-1), P = [], N = [], A = [], I = []; for (let i = 0; i < M.index.length; i += 3) { const t = [0, 1, 2].map((k) => M.index[i + k]); if (!t.every((v) => test(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]))) continue; for (const v of t) { if (map[v] < 0) { map[v] = A.length; P.push(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]); N.push(M.nor[v * 3], M.nor[v * 3 + 1], M.nor[v * 3 + 2]); A.push(M.ao[v]); } I.push(map[v]); } } return { pos: new Float32Array(P), nor: new Float32Array(N), ao: new Float32Array(A), index: new Uint32Array(I) }; };
  const tz = Math.min(...D.tj.map((p) => p[2])), ty = Math.max(...D.tj.map((p) => p[1])), rx = Math.max(D.chest[2], D.belly[2], D.rump[2], D.front.x + D.paw.r * 1.2, D.hind.x + D.hind.r[0]) + (D.wool ? 0.09 : 0.05), tm = Math.max(...D.tail.r) + 0.03;
  const zE = H.nose[1] * hs + D.hc[2], top = Math.max(D.back[0], D.back[2], ty + tm, D.hc[1]) + 0.08;
  const thin = thinTail(D, cb), onTail = (x, y, z) => { for (let i = NT - 1; i >= 0; i--) { const A = D.tj[i], v = sub(D.tj[i + 1], A), e = clamp(dot(sub([x, y, z], A), v) / dot(v, v)); if (Math.hypot(...sub(add(A, v, e), [x, y, z])) < D.tail.r[i] + cb * 1.2) return S.rest(x, y, z) > cb * 0.3; } return false; }; /* borudan örülecek kuyruğun yüzey ağındaki kırıntıları atılır */
  const body = keep(surfaceNets(S.torso, [-rx, -0.03, Math.min(tz - tm, D.H[2][2] - 0.1), rx, top, Math.max(D.chest[1] + D.chest[4], D.F[3][2] + 0.14, D.hc[2] + 1.0 * hs /* gövdenin ağı çenenin altında dikiş düzlemine kadar sürer: ızgara baş merkezinde bitince başı ileride taşıyan köpeğin boğazında iki ağın arasında yarık kalıyordu */) + 0.05], cb, { ao: 0.05 }), (x, y, z) => { if (thin && onTail(x, y, z)) return false; const q = sideP(x, y, z); return q < band && !(q > Math.min(band, -band * 0.4 + ch + cb) /* çenenin altındaki kutuda gövde, başın ağının başladığı yerden bir göz ötede biter: kutunun tamamı atılınca dikiş düzleminin gövde yanında kalan boğaz parçasını iki ağ da örtmüyordu */ && y > D.hc[1] - 1.1 * hs && z > D.hc[2] + 0.4 * hs); });
  const hw = Math.max((H.skull[2] + 0.35) * hs, Math.max(D.neck[2], D.neck[3]) + 0.045 + (D.wool ? 0.03 : 0)); // kalın boyunlu hayvanda (domuz, ayı, inek) boyun baştan geniştir: ızgara başın eninde bitince yanağın arkasında, arkası görünen bir delik kalıyordu
  const hr = hw - 0.02, hb = [-hw, Math.min(D.hc[1] - 1.75 * hs, S.NM[1] - hr * S.nd[2]), Math.min(D.hc[2] - 1.6 * hs, S.NM[2] - hr * S.nd[1]), hw, D.hc[1] + 1.25 * hs, zE + 0.32 * hs];
  // Ağız çevresinde ağ sıklaşır: örnekleme ızgarası üç eksende ağza doğru büzülür (göz ağzın ortasında yarıdan küçük). Dudak kenarı ve rengi kaba gözle testere dişi yapar.
  const WA = ch < 0.06 * hs ? 0.56 : 0 /* yalnız en sık ağda: uzaktan görünen kaba ağlar düz ızgarayla kurulur */, rm = (H.corner + H.reach) * 0.5 + 0.08, wc = [0, D.hc[1] + (H.hinge[0] + rm * Math.sin(H.alpha - GAPE * 0.5)) * hs, D.hc[2] + (H.hinge[1] + rm * Math.cos(H.alpha - GAPE * 0.5)) * hs], ww = [0.42 * hs, 0.40 * hs, 0.46 * hs];
  const wG = (t, w) => t - WA * w * Math.tanh(t / w), wInv = (t, w) => { let u = t + WA * w * Math.tanh(t / w); for (let i = 0; i < 12; i++) { const th = Math.tanh(u / w); u -= (u - WA * w * th - t) / (1 - WA * (1 - th * th)); } return u; }, W = (i, u) => wc[i] + wG(u - wc[i], ww[i]);
  const rawH = surfaceNets((u, v, w) => S.torso(W(0, u), W(1, v), W(2, w)), hb.map((v, i) => wc[i % 3] + wInv(v - wc[i % 3], ww[i % 3])), ch, { ao: 0.13 * hs });
  { const g3 = [0, 0, 0]; for (let v = 0; v < rawH.ao.length; v++) { const x = W(0, rawH.pos[v * 3]), y = W(1, rawH.pos[v * 3 + 1]), z = W(2, rawH.pos[v * 3 + 2]); rawH.pos[v * 3] = x; rawH.pos[v * 3 + 1] = y; rawH.pos[v * 3 + 2] = z; for (let i = 0; i < 3; i++) { const th = Math.tanh(([x, y, z][i] - wc[i]) / ww[i]); g3[i] = rawH.nor[v * 3 + i] / (1 - WA * (1 - th * th)); } /* ızgaradaki eğim → gerçek uzaydaki eğim: alanı yeniden ölçmeden */ const l = Math.hypot(g3[0], g3[1], g3[2]) || 1; rawH.nor[v * 3] = g3[0] / l; rawH.nor[v * 3 + 1] = g3[1] / l; rawH.nor[v * 3 + 2] = g3[2] / l; } }
  const head = keep(rawH, (x, y, z) => sideP(x, y, z) > -band * 0.4 && !(y < D.F[0][1] && z < D.chest[1] + D.chest[4] && y < D.hc[1] - 1.5 * hs));
  const limbs = [[S.legF, D.F, D.front, 1], [S.legH, D.H, D.hind, 2]].flatMap(([f, J, L, part]) => {
    const m = L.mass, zs = J.map((p) => p[2]), w = Math.max(m[2], D.paw.r * 1.3, L.r[0]) + 0.02, M = surfaceNets(f, [L.x - w, -0.03, Math.min(...zs, m[1] - m[4]) - L.r[0] * 0.9 - 0.02, L.x * 1.04 + w, Math.max(J[0][1] + L.r[0], m[0] + m[3]) + 0.03, Math.max(...zs, m[1] + m[4]) + Math.max(L.r[0] * 0.8, D.paw.r * D.paw.len * 2.4 || D.paw.r * 2.4) + 0.02], cb * 0.86, { ao: 0.05 }); M.part = part; return [M, { ...mirrorMesh(M), part }];
  });
  const g = [0, 0, 0]; for (const M of [body, ...limbs]) for (let v = 0; v < M.ao.length; v++) { // birleşme yerinde normal ve oyuk ortak alandan: dikiş görünmez
    const x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2], d = S.field(x, y, z), k = ss(M.part ? -0.05 : -0.10, -0.022, d) * ss(0.03, 0.0, d); if (k > 0.01) { grad(S.field, x, y, z, 0.012, g); const lift = d < -0.001 ? -d * ss(-0.036, -0.024, d) : 0; for (let i = 0; i < 3; i++) M.pos[v * 3 + i] += g[i] * lift; const n = norm([0, 1, 2].map((i) => lerp(M.nor[v * 3 + i], g[i], k))); M.nor.set(n, v * 3); M.ao[v] = lerp(M.ao[v], Math.max(0.8, occlusion(S.field, x, y, z, n, 0.05)), 0.7); }
  }
  snap(head, S.torso, ch * 0.12, ch * 0.5, (x, y, z) => z > D.hc[2] + 0.15 * hs && y < D.hc[1] + 0.1 * hs); // ağız kenarı: ağ köşeleri alanın sıfırına oturur, dudak çizgisi zikzak yapmaz
  rimSnap(head, S, ch); // dudak kenarına yakın köşeler kenarın üstüne oturur: kenar bir köşe dizisidir
  return { body, limbs, head, tail: thin ? tailTube(D, S, cb) : null };
}
/** Ağ köşelerini alanın sıfır yüzeyine çeker (yüzey ağı köşeyi hücre içinde ortalar: keskin kenarda zikzak yapar). */
function snap(M, f, e, max, test) { const g = [0, 0, 0]; for (let v = 0; v < M.ao.length; v++) { let x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2]; if (test && !test(x, y, z)) continue; let moved = 0; for (let it = 0; it < 3; it++) { const d = f(x, y, z); grad(f, x, y, z, e, g); const k = clamp(d, -max * 0.5, max * 0.5); x -= g[0] * k; y -= g[1] * k; z -= g[2] * k; moved += Math.abs(k); if (moved > max) break; } M.pos[v * 3] = x; M.pos[v * 3 + 1] = y; M.pos[v * 3 + 2] = z; grad(f, x, y, z, e, g); M.nor[v * 3] = g[0]; M.nor[v * 3 + 1] = g[1]; M.nor[v * 3 + 2] = g[2]; } return M; }
/** Dudak kenarına (S.rim = 0) yakın köşeleri yüzey boyunca kenarın üstüne kaydırır. */
function rimSnap(M, S, cell) { const n = [0, 0, 0], e = cell * 0.1, f = S.rim; for (let v = 0; v < M.ao.length; v++) { let x = M.pos[v * 3], y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2], s = f(x, y, z); if (s < 8) { const u = s / cell; if (u > -0.4 && u < 2.5) M.ao[v] = lerp(0.62, M.ao[v], ss(0.4, 2.5, u)); else if (u > -2 && u <= -0.4) M.ao[v] = Math.min(M.ao[v], 0.62); if (Math.abs(u) < 1.2) { grad(S.torso, x, y, z, cell * 0.7, n); const k = ss(1.2, 0.6, Math.abs(u)); for (let i = 0; i < 3; i++) n[i] = lerp(M.nor[v * 3 + i], n[i], k); const m = Math.hypot(n[0], n[1], n[2]) || 1; M.nor[v * 3] = n[0] / m; M.nor[v * 3 + 1] = n[1] / m; M.nor[v * 3 + 2] = n[2] / m; } /* kenarın iki yanında normal geniş adımla ölçülür: keskin kıvrımda bir köşe yukarı bir köşe içeri bakmaz */ } /* dudak kenarında köşe başına ölçülen oyuk gölgesi bir açık bir koyu çıkar (tüysüz domuzda testere dişi): kenar boyunca tek değer */ if (Math.abs(s) > cell * 0.48) continue; const x0 = x, y0 = y, z0 = z; let ok = true;
    for (let it = 0; it < 4 && ok; it++) { const a = f(x + e, y, z), b = f(x - e, y, z), c = f(x, y + e, z), d = f(x, y - e, z), g = f(x, y, z + e), h = f(x, y, z - e); if (Math.max(a, b, c, d, g, h) > 8) { ok = false; break; } let gx = (a - b) / (2 * e), gy = (c - d) / (2 * e), gz = (g - h) / (2 * e); grad(S.torso, x, y, z, e, n); const k = gx * n[0] + gy * n[1] + gz * n[2]; gx -= n[0] * k; gy -= n[1] * k; gz -= n[2] * k; const m = gx * gx + gy * gy + gz * gz; if (m < 0.05) break; const st = clamp(s / m, -cell * 0.4, cell * 0.4); x -= gx * st; y -= gy * st; z -= gz * st; const dd = S.torso(x, y, z); grad(S.torso, x, y, z, e, n); x -= n[0] * dd; y -= n[1] * dd; z -= n[2] * dd; s = f(x, y, z); if (s > 8) ok = false; }
    if (!ok || Math.hypot(x - x0, y - y0, z - z0) > cell * 0.8) continue; M.pos[v * 3] = x; M.pos[v * 3 + 1] = y; M.pos[v * 3 + 2] = z; grad(S.torso, x, y, z, cell * 0.7, n); M.nor[v * 3] = n[0]; M.nor[v * 3 + 1] = n[1]; M.nor[v * 3 + 2] = n[2]; } return M; }
/** Halkalardan kapalı ağ: rows satır, her satır n nokta (P: düz dizi). Uçlar büzülür ya da gövdenin içinde kalır. Normaller üçgenlerden, oyuk gölgesi alandan (f) gelir. */
function loft(P, rows, n, f, ao, { point = false, flip = false } = {}) {
  const I = [], nor = new Float32Array(P.length), pos = new Float32Array(P), A = new Float32Array(rows * n), v = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + ((i + 1) % n), c = a + n, d = b + n; if (flip) I.push(a, d, b, a, c, d); else I.push(a, b, d, a, d, c); }
  for (let i = 0; i < I.length; i += 3) { const a = v(I[i]), q = cross(sub(v(I[i + 1]), a), sub(v(I[i + 2]), a)); for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) nor[I[i + k] * 3 + c] += q[c]; }
  if (point) { const last = (rows - 1) * n, tip = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) tip[c] += nor[(last + i) * 3 + c]; for (let i = 0; i < n; i++) nor.set(tip, (last + i) * 3); } /* uçta bütün noktalar aynı yerdedir: tek normal */
  for (let i = 0; i < rows * n; i++) { const q = norm([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]]); nor.set(q, i * 3); A[i] = f ? occlusion(f, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], q, ao) : 1; }
  return { pos, nor, ao: A, index: new Uint32Array(I) };
}
/**
 * Çıplak ince kulak (fare): duvar ağın gözünden ince olduğu için yüzey ağı kenarını testere dişi gibi yontuyordu. Aynı kesit (earArc) burada satır satır doğrudan örülür: dış yüz, yuvarlak kenar, iç yüz, yuvarlak kenar.
 */
function earSheet(E, cell) {
  const T = E.type, rows = Math.max(12, Math.round(E.len / cell * 1.2)), m = Math.max(10, Math.round(E.w * 3.6 / cell)), P = [];
  for (let r = 0; r <= rows; r++) {
    const q = r / rows, v = lerp(-(T === 'flop' ? 0.12 : 0.32), E.len, 1 - (1 - q) ** 1.7), t = clamp(v / E.len), { R, wide, cn, th } = earArc(E, t), oL = T === 'prick' ? lerp(1.05, 0.90, t) : wide, end = Math.sqrt(Math.max(0, 1 - clamp((q - 0.86) / 0.14) ** 2)), h = th * end, e0 = T === 'round' ? 1 - Math.pow(Math.max(0, t * 1.42 - 0.42), 2.2) : 1, sq = Math.sqrt(Math.max(1e-4, e0) / Math.max(0.03, e0)) /* earArc'ın tepede bıraktığı en küçük genişlik burada kapanır: tepe yuvarlaktır */, K = R * sq, at = (a, d) => P.push((K + d) * Math.sin(a), v, cn - R + K - (K + d) * Math.cos(a));
    for (let i = 0; i <= m; i++) at(lerp(-oL, wide, i / m), h);
    for (let i = 1; i < 4; i++) { const b = (Math.PI * i) / 4; at(wide + (h * Math.sin(b)) / Math.max(K, 0.05), h * Math.cos(b)); }
    for (let i = m; i >= 0; i--) at(lerp(-oL, wide, i / m), -h);
    for (let i = 3; i > 0; i--) { const b = (Math.PI * i) / 4; at(-oL - (h * Math.sin(b)) / Math.max(K, 0.05), h * Math.cos(b)); }
  }
  const n = 2 * (m + 1) + 6; return loft(P, rows + 1, n, (u, v, w) => earField(E, u, v, w), 0.14, { flip: true });
}
/** İnce kuyruk bu ağ gözüyle parçalanır mı (ucu dışında en ince yeri gözden ince)? Öyleyse yüzey ağından değil, kuyruğun eğrisi boyunca örülen borudan gelir. */
export const thinTail = (D, cell) => !D.tail.spiral && Math.min(...D.tail.r.slice(1, -1)) < cell * 0.95;
function tailTube(D, S, cell) {
  const in0 = mix3(D.tj[0], [0, D.rump[0], D.rump[1]], 0.34) /* kök gövdenin içinden başlar */, C = (i) => (i < 0 ? in0 : D.tj[Math.min(i, NT)]), n = 10, rows = NT * 9, P = []; let X = [1, 0, 0];
  const at = (s) => { if (s < 0) return mix3(D.tj[0], in0, Math.min(1, -s / 0.1)); const q = clamp(s, 0, 1) * NT, i = Math.min(NT - 1, Math.floor(q)), u = q - i, a = C(i - 1), b = C(i), c = C(i + 1), d = C(i + 2); return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)); };
  for (let r = 0; r <= rows; r++) { const s = lerp(-0.1, 1, r / rows), p = at(s), T = norm(sub(at(s + 0.01), at(s - 0.01))), q = Math.max(0, s) * NT, i = Math.min(NT - 1, Math.floor(q)), e = clamp((s - 0.97) / 0.03), R = lerp(D.tail.r[i], D.tail.r[i + 1], q - i) * Math.sqrt(1 - e * e); X = norm(sub(X, T.map((v) => v * dot(X, T)))); const Y = cross(T, X);
    for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n, c = Math.cos(a) * R, d = Math.sin(a) * R; P.push(p[0] + X[0] * c + Y[0] * d, p[1] + X[1] * c + Y[1] * d, p[2] + X[2] * c + Y[2] * d); } }
  return loft(P, rows + 1, n, S.torso, 0.05, { point: true });
}
/** Kulak ağı (sol), duruş uzayında. */
export function earMesh(D, cell) {
  const E = D.head.ear, f = earFrame(E), hs = D.head.hs, w = E.w * 1.5 + 0.1, bare = (D.fur.ear ?? 1) < 0.01, M = bare ? earSheet(E, cell) : surfaceNets((u, v, n) => earField(E, u, v, n, cell), [-w, -0.36, -0.75, w, E.len + 0.12, 0.8], cell, { ao: 0.14 }); if (!bare) snap(M, (u, v, n) => earField(E, u, v, n, cell), cell * 0.25, cell * 0.9);
  const n = M.ao.length, loc = new Float32Array(n * 3); loc.set(M.pos);
  for (let i = 0; i < n * 3; i += 3) { const [u, v, q] = [M.pos[i], M.pos[i + 1], M.pos[i + 2]], [a, b, c] = [M.nor[i], M.nor[i + 1], M.nor[i + 2]]; for (let k = 0; k < 3; k++) { M.pos[i + k] = (f.o[k] + f.X[k] * u + f.Y[k] * v + f.Z[k] * q) * hs + D.hc[k]; M.nor[i + k] = f.X[k] * a + f.Y[k] * b + f.Z[k] * c; } }
  return { ...M, loc };
}

/** Tüyün yatış yönü (duruş uzayı, yüzeye izdüşürülmüş, boyu ≤ 1). Q: where() çıktısı. */
export function flow(D, Q, n) {
  const [wt, wn, wh, wf, wk, wl] = Q.w, s = Math.sign(Q.sx) || 1, o = [0, 0, 0], put = (v, w) => { o[0] += v[0] * w; o[1] += v[1] * w; o[2] += v[2] * w; };
  put([s * 0.12, -0.42 - 0.5 * ss(0.1, 0.4, Q.z), -1], wt); put([s * 0.15, -0.95, -0.55], wn); { const up = ss(0.42, 0.62, Q.y); put([s * 0.1 * up, -1, lerp(-0.12, -0.8, up)], wf); put([s * 0.1 * up, lerp(-1, -0.75, up), lerp(-0.30, -1, up)], wk); }
  if (wl > 0.01) { const a = clamp(Q.t * NT - 0.5, 0, NT - 1), i = Math.min(NT - 2, Math.floor(a)), sg = (i) => norm(sub(D.tj[i + 1], D.tj[i])); put(mix3(sg(i), sg(i + 1), a - i), wl * 1.2); }
  if (wh > 0.01) { const [x, y, z] = Q.h, e = D.head.eye.p, d = [x - e[0], y - e[1], z - e[2]], l = Math.hypot(...d) || 1, near = Math.exp(-((l / (D.head.eye.r * 2.2)) ** 2)), low = ss(0.15, -0.45, y); // yanlara ve geriye; göz çevresinde gözden dışarı
    put([s * (0.35 + 0.55 * low * ss(1.0, 0.3, z)), 0.25 - 1.15 * low, -1], wh * (1 - 0.7 * near)); put([s * d[0] / l, d[1] / l, d[2] / l], wh * near * 0.7); }
  const k = dot(o, n), t = [o[0] - n[0] * k, o[1] - n[1] * k, o[2] - n[2] * k], l = Math.hypot(...t); return l < 1e-4 ? [0, 0, 0] : t.map((v) => v / Math.max(l, 0.45));
}
export { clamp, lerp, ss, gauss, dot, add, sub, norm, cross, mix3, grad };

// ───────────────────────── Ağzın kenarı ─────────────────────────
/** Ağız kenarının iki alanı (baş birimi, x ≥ 0): [dış yüze uzaklık, aralığa uzaklık]; kenar ikisinin de sıfır olduğu eğridir. */
const JL = { f: 0, r: 0, q: 0, u: 0, w: 0 }, lipAt = (H, x, y, z, o = [0, 0]) => { const ax = Math.abs(x), j = jawAt(H, ax, y, z, JL), c = toClosed(H, y, z, j, [0, 0, 0]); o[0] = headClosed(H, ax, c[1], c[2]); if (j.f < -GAPE * 0.5 && j.u > 0) o[0] = Math.max(o[0], chinCut(H, ax, c[2], j.r, j.u, j.f)); o[1] = gapAt(H, j); return o; };
/**
 * Açık yontulmuş ağzın dudak kenarı: üst dudağın ortasından sol köşeyi dolanıp alt dudağın ortasına varan eğri (baş birimi), eşit aralıklı n + 1 nokta. Döner: [{ p, out: dışarı yön, w: çene payı }].
 * Alanların kesişimi adım adım izlenir: kenar ağın gözlerinden bağımsız, pürüzsüz bir çizgidir.
 */
export function lipCurve(H, n = 40) {
  const e = 0.004, grads = (p) => { const g = [[0, 0, 0], [0, 0, 0]]; for (let i = 0; i < 3; i++) { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; const A = lipAt(H, ...a, [0, 0]), C = lipAt(H, ...b, [0, 0]); for (const k of [0, 1]) g[k][i] = (A[k] - C[k]) / (2 * e); } return g; };
  const fix = (p, x0 = null) => { for (let it = 0; it < 8; it++) { const v = lipAt(H, ...p, [0, 0]), g = grads(p); if (x0 != null) g[0][0] = g[1][0] = 0; const a = dot(g[0], g[0]), b = dot(g[0], g[1]), c = dot(g[1], g[1]), det = a * c - b * b; if (Math.abs(det) < 1e-6) break; const s = clamp((c * v[0] - b * v[1]) / det, -0.05, 0.05), t = clamp((a * v[1] - b * v[0]) / det, -0.05, 0.05); p = p.map((q, i) => q - g[0][i] * s - g[1][i] * t); if (x0 != null) p[0] = x0; } return p; };
  const at = (f, r) => [0, H.hinge[0] + r * Math.sin(H.alpha + f), H.hinge[1] + r * Math.cos(H.alpha + f)], front = (f) => { let r = H.reach * 1.3; while (r > H.corner + 0.2 && lipAt(H, ...at(f, r))[0] > 0) r -= 0.01; /* dıştan içe: bıyık yastıklarının arasındaki çukur ön sanılmaz (fare) */ return fix(at(f, r), 0); };
  const start = front(-0.03), end = front(-GAPE + 0.03), pts = [start]; let p = start, d = [1, 0, 0];
  for (let i = 0; i < 600; i++) { const g = grads(p); let t = norm(cross(g[0], g[1])); if (dot(t, d) < 0) t = t.map((v) => -v); d = norm(add(d, sub(t, d), 0.6)); const q = fix(add(p, d, 0.02)), m = sub(q, p); if (Math.hypot(...m) > 1e-4) d = norm(add(d, norm(m), 0.5)); p = q; if (p[0] <= 0.012 && i > 12) break; pts.push(p); }
  pts.push(end); const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(...sub(pts[i], pts[i - 1]))); const out = []; let k = 0;
  for (let i = 0; i <= n; i++) { const s = (i / n) * L.at(-1); while (k < L.length - 2 && L[k + 1] < s) k++; const q = mix3(pts[k], pts[k + 1], (s - L[k]) / Math.max(1e-6, L[k + 1] - L[k])); out.push({ p: q, out: norm(grads(q)[0]), w: jawAt(H, q[0], q[1], q[2], JL).w }); }
  /* düzgün bir kenar üst dudaktan köşeye, oradan alt dudağa varır; burnun altında kendi üstüne kapanan eğri ağız değildir */ const side = out[Math.round(n / 2)]; return side.p[0] < 0.12 ? null : out;
}
