// İnsan oyuncunun başı: uzaklık alanından yontulmuş yüz, göz, kapak, kaş, ağız, diş, dil ve kulak.
// Birim: baş boyu (çeneden tepeye 1). Başlangıç: başın ortası; +y yukarı, +z yüzün baktığı yön, +x oyuncunun solu.
// Yüz tek bir ağdır; her karede pozdan yeniden bükülür (apply): çene menteşeden döner, dudak ağız biçimine, kaş ve yanak ifadeye uyar.
// Göz kapağı geometri değil eğridir: ten, göz küresini saran bir yüzeydir ve açıklığı gölgelendiricide kesilir (person-mat.js).
import * as THREE from 'three';
import { clamp, lerp, ss, gauss, smin, smax, ell, cone, grad, occlusion, surfaceNets, mirrorMesh, scoped } from './person-sdf.js';
/* Eşiğin hemen üstünde sıfır eğimle başlar: burun-dudak kıvrımı konuşurken eşiği her geçişte bir karede belirip kaybolmaz. */
const softKnee = (f) => f * ss(0, 0.25, f);
import { skinTone, skinHeadMaterial, skinBodyMaterial, eyeMaterial, glintMaterial, teethMaterial, tongueMaterial, cavityMaterial, hairMaterial, lidCurve } from './person-mat.js';
import { PosedMesh, createHeadRig, depthOf } from './person-pose.js';
import { MOOD } from './person-act.js';

/** Yaşa ve cinsiyete göre yüz ölçüleri; tohum küçük kişisel farklar ekler. */
export function faceShape({ age, sex, build, face = {} }, r) {
  const tod = age === 'toddler', child = age === 'child' || tod, teen = age === 'teen', elder = age === 'elder', male = sex === 'male' && !child, k = child ? 1 : teen ? 0.45 : 0;
  const F = {
    child: k, elder, male,
    eyeX: lerp(0.150, 0.163, k) + r(-0.004, 0.005), eyeY: lerp(-0.012, -0.062, k), eyeR: lerp(0.094, 0.104, k), eyeW: (lerp(0.0745, 0.0815, k) + r(-0.002, 0.003)) * (male ? 0.95 : 1), eyeH: (lerp(0.0395, 0.048, k) + r(-0.002, 0.003)) * (male ? 0.88 : 1) * (elder ? 0.86 : 1), cant: r(-0.001, 0.008) - (elder ? 0.005 : 0),
    skullW: lerp(0.352, 0.376, k), skullD: lerp(0.418, 0.412, k), skullH: lerp(0.375, 0.375, k),
    cheek: lerp(0.118, 0.133, k) + r(-0.006, 0.008), cheekY: lerp(-0.150, -0.190, k), jawW: lerp(male ? 0.192 : 0.158, 0.150, k) + r(-0.008, 0.008), jawR: lerp(male ? 0.086 : 0.076, 0.088, k), jawY: lerp(-0.268, -0.262, k), chinR: lerp(male ? 0.088 : 0.069, 0.080, k), chinZ: lerp(male ? 0.262 : 0.250, 0.235, k), chinY: lerp(-0.418, -0.425, k),
    noseY: lerp(-0.172, -0.198, k), noseZ: lerp(male ? 0.450 : 0.432, 0.412, k) + r(-0.006, 0.01), noseR: lerp(male ? 0.041 : 0.034, 0.036, k) + r(-0.003, 0.004), noseW: lerp(male ? 0.050 : 0.042, 0.041, k) + r(-0.003, 0.004), bridge: lerp(male ? 0.350 : 0.335, 0.306, k), up: lerp(0.0, 0.000, k) + r(-0.004, 0.008),
    mouthY: lerp(-0.288, -0.312, k), mouthW: lerp(0.098, 0.082, k) + r(-0.004, 0.006), lipU: lerp(male ? 0.017 : 0.024, 0.020, k) + r(-0.002, 0.004), lipL: lerp(male ? 0.026 : 0.034, 0.030, k) + r(-0.002, 0.004), lipZ: lerp(0.352, 0.334, k),
    ridge: male ? 1 : 0.2, browY: lerp(0.098, 0.082, k) + (male ? -0.012 : 0) + r(-0.004, 0.006), browArch: (male ? 0.008 : 0.019) + r(-0.003, 0.006), browT: (male ? 0.0215 : child ? 0.0145 : 0.0155) + r(-0.002, 0.003), neckR: lerp(male ? 0.216 : 0.180, 0.152, k),
  };
  // Kişisel farklar: yaş büyüdükçe yüz keskinleşir; ergen erkek dar çeneli ve incedir, yaşlının burnu ve kulağı uzar, dudağı incelir, çene hattı sarkar.
  const v = (a) => r(-a, a) * (1 - 0.45 * k);
  F.jawW += v(0.020); F.chinR += v(0.010); F.chinY += v(0.013); F.chinZ += v(0.012); F.cheek += v(0.010); F.cheekY += v(0.014); F.skullW += v(0.009); F.skullH += v(0.010); F.eyeX += v(0.005); F.eyeW += v(0.004); F.eyeH += v(0.0055); F.cant += v(0.007); F.noseY += v(0.011); F.noseZ += v(0.014); F.noseW += v(0.006); F.bridge += v(0.012); F.mouthW += v(0.009); F.mouthY += v(0.007); F.browT += v(0.0035); F.browArch += v(0.007); F.browY += v(0.005);
  if (male && teen) { F.jawW -= 0.016; F.chinR -= 0.008; F.browT -= 0.004; F.ridge = 0.35; F.neckR -= 0.018; F.noseR -= 0.002; }
  else if (male) { F.jawW += 0.010; F.jawR += 0.006; F.chinR += 0.005; F.eyeH *= 0.94; }
  if (elder) { F.noseR += 0.003; F.noseW += 0.004; F.noseY -= 0.007; F.up -= 0.004; F.lipU *= 0.72; F.lipL *= 0.80; F.cheek -= 0.008; F.browT *= male ? 1.05 : 0.85; F.eyeX -= 0.002; F.jowl = 1; }
  if (tod) { F.cheek += 0.026; F.cheekY -= 0.018; F.jawW += 0.026; F.jawR += 0.018; F.jawY -= 0.012; F.chinR += 0.006; F.chinY += 0.028; F.eyeY -= 0.036; F.browY -= 0.034; F.noseY -= 0.022; F.noseZ -= 0.022; F.noseR *= 0.92; F.noseW *= 0.92; F.bridge -= 0.018; F.mouthY -= 0.012; F.mouthW *= 0.88; F.eyeX += 0.004; F.eyeW *= 1.08; F.eyeH *= 1.10; F.eyeR *= 1.05; F.browT *= 0.8; } // bebek yüzü: dolgun yanak, küçük burun ve çene, alçak gözler
  const fat = { thin: -0.7, large: 1 }[build] ?? 0; if (fat) { F.cheek += 0.016 * fat; F.jawW += 0.024 * fat; F.jawR += 0.012 * fat; F.chinR += 0.010 * fat; F.neckR += (fat > 0 ? 0.034 : 0.020) * fat; } // yüz gövdeye uyar
  if (face.eyeSize) { F.eyeW *= face.eyeSize; F.eyeH *= face.eyeSize; F.eyeR *= 0.5 + 0.5 * face.eyeSize; }
  if (face.nose === 'small') { F.noseR *= 0.86; F.noseW *= 0.86; F.noseZ -= 0.012; } else if (face.nose === 'big') { F.noseR *= 1.2; F.noseW *= 1.18; F.noseZ += 0.02; } else if (face.nose === 'long') { F.noseY -= 0.014; F.noseZ += 0.022; F.up -= 0.012; }
  if (face.lips === 'thin') { F.lipU *= 0.7; F.lipL *= 0.75; } else if (face.lips === 'full') { F.lipU *= 1.35; F.lipL *= 1.25; }
  return F;
}

// Saç çizgisi: alından enseye açı başına yükseklik (8 düğüm, 0…π).
export const HAIRLINE = [0.325, 0.318, 0.205, 0.015, -0.055, -0.19, -0.265, -0.275];

/** Yüz ve boyun alanı. neck: boynun gövdeye giden yolu (baş biriminde): { a, b, r, extra(x, y, z) }. */
export function headField(F, neck) {
  const eyeZ = 0.345 + (F.ridge > 0.5 ? -0.004 : 0) - F.eyeR - 0.004;
  F.eyeZ = eyeZ;
  // Çene kemiği iki parçadır: kulağın altından köşeye inen kol ve köşeden çene ucuna giden gövde. Köşe (G) tek bir top değil, bir açıdır.
  const gr = F.jawR * 0.80, G = [F.jawW + F.jawR * 0.20, F.jawY - F.jawR * 0.26, 0.012], RA = [G[0] + 0.018, -0.105, -0.045], CH = [F.male ? 0.028 : 0.020, F.chinY + 0.012, F.chinZ - 0.045];
  // Çene altı: çene ucundan boynun önüne giden taban. Yoksa çene boynun üstüne geçirilmiş bir kabuk gibi durur.
  const UJ0 = [0, -0.385, 0.035], UJ1 = [0, F.chinY + 0.004, F.chinZ - 0.085], ujR = F.chinR * 0.86;
  // Ense: kafatasının tabanından boynun arkasına inen kütle (boyun başa bir çubuk gibi saplanmaz) ve boynun kulak altına çıkan yanları.
  const nr = neck.r, NP0 = [0, -0.14, -0.20], NP1 = [0, neck.b[1] + 0.08, neck.b[2] - 0.29 * nr], npR = 0.105 + 0.25 * nr;
  // Değişmeyen uçlar bir kez kurulur; alan milyonlarca kez sorulur (yüz ışınları, saçın ızgarası).
  const BR0 = [0.055, 0.092, 0.312], BR1 = [0.215, 0.080, 0.245], tipZ = F.noseZ - F.noseR, tipY = F.noseY + 0.028 + F.up, NS0 = [0, 0.045 + F.eyeY * 0.4, F.bridge - 0.026], NS1 = [0, tipY + 0.012, tipZ - 0.004], SP0 = [0, tipY - 0.012, tipZ + 0.004], SP1 = [0, F.noseY - 0.024, 0.335], W = F.mouthW;
  // Üst kapağın oluğu yaşa ve cinsiyete göre derinleşir: çocukta dolgun ve sığ, erkekte ve yaşlıda derin.
  const suK = lerp(F.male ? 1 : 0.72, 0, F.child) + (F.elder ? 0.35 : 0), suR = 0.006 + 0.010 * suK, suY = F.eyeY + F.eyeH + 0.036, suZ = eyeZ + F.eyeR + suR + lerp(0.010, -0.003, Math.min(1, suK)), SU0 = [F.eyeX - 0.062, suY - 0.004, suZ], SU1 = [F.eyeX + 0.078, suY - 0.012, suZ - 0.037];
  const ck = 0.06 * F.child; // çocukta yanak, çiğneme kası ve çene altı tek bir dolgun yüzeyde erir: ayrı ayrı topaklar kalmaz
  return (x0, y, z) => {
    const x = Math.abs(x0);
    let d = ell(x, y - 0.118, z + 0.045, F.skullW, F.skullH, F.skullD);                                      // kafatası
    d = smin(d, ell(x, y + 0.1, z - 0.085, 0.292, 0.33, 0.268), 0.10);                                          // yüz kütlesi
    // Kaşın üstünde ve başın arka yarısında yüzün ayrıntıları yüzeyden harman genişliğinden uzaktır: sonucu değiştirmezler, hesaplanmazlar.
    const front = z > 0.05;
    if (y > 0.22 && !neck.extra) return front ? smin(d, cone(x, y, z, BR0, BR1, 0.026 + 0.008 * F.ridge, 0.022), 0.055 - 0.012 * F.ridge) : d;
    d = smin(d, ell(x - 0.165, y - F.cheekY, z - 0.185, F.cheek, F.cheek * 0.92, F.cheek * 0.98), 0.09 + ck);        // yanak
    d = smin(d, smin(cone(x, y, z, RA, G, gr * 0.90, gr), cone(x, y, z, G, CH, gr, F.chinR * 1.02), 0.03), 0.11);     // çene hattı
    d = smin(d, ell(x - G[0] + 0.030, y - F.jawY - 0.010, z - 0.105, 0.088, 0.120, 0.130), 0.07 + ck);                // çiğneme kası ve yanak altı: elmacıkla çene hattı arasındaki oluğu doldurur
    d = smin(d, ell(x - 0.100, y - F.chinY - 0.072, z - F.chinZ + 0.075, 0.078, 0.082, 0.088), 0.07 + ck);           // ağız köşesinin altı: çene ucu ile yanak arasında çukur kalmaz
    if (y < -0.25) d = smin(d, cone(x, y, z, UJ0, UJ1, 0.088, ujR), 0.07);                                      // çene altı
    d = smin(d, ell(x, y - F.chinY, z - F.chinZ, F.chinR * 1.15, F.chinR, F.chinR), 0.05);                      // çene ucu
    d = smin(d, ell(x, y - F.mouthY - 0.004, z - 0.235, 0.128, 0.098, 0.102), 0.06);                            // ağız tümseği
    if (front) {
    d = smin(d, cone(x, y, z, BR0, BR1, 0.026 + 0.008 * F.ridge, 0.022), 0.055 - 0.012 * F.ridge);              // kaş kemeri
    const ex = x - F.eyeX, ey = y - F.eyeY;
    d = smax(d, -ell(ex + 0.004, ey + 0.004, z - 0.372, 0.112, 0.062, 0.062), 0.055);                           // göz çukuru
    if (suK > 0.05) d = smax(d, -cone(x, y, z, SU0, SU1, suR, suR * 0.9), 0.034);                                               // kaşla üst kapak arasındaki oluk: kapak kaşın altından ayrı bir biçim olarak çıkar
    d = smin(d, Math.sqrt(ex * ex + ey * ey + (z - eyeZ) ** 2) - F.eyeR - 0.0045, 0.024);                        // göz küresini saran kapak
    let n = cone(x, y, z, NS0, NS1, 0.026, F.noseR * 0.86);                                                     // burun sırtı
    n = smin(n, ell(x, y - tipY, z - tipZ, F.noseR * 1.05, F.noseR * 0.92, F.noseR), 0.022);
    n = smin(n, ell(x - F.noseW, y - F.noseY - 0.004 - F.up * 0.4, z - tipZ + 0.046, 0.0235, 0.026, 0.036), 0.032);     // kanatlar
    n = smin(n, cone(x, y, z, SP0, SP1, 0.011, 0.012), 0.014);                                                  // ara bölme
    d = smin(d, n, 0.032);
    d = smax(d, -ell(x - 0.0205, y - F.noseY + 0.0315, z - tipZ + 0.031, 0.0110 - 0.005 * F.child, 0.011 - 0.005 * F.child, 0.016), 0.010); // burun delikleri: burnun altındadır ve geriye bakar, önden iki koyu oyuk gibi görünmez
    const my = F.mouthY + 0.010 * Math.min(1, (x / W) ** 2);
    // Dudaklar diş kavsini sarar: ortadan köşeye düz bir çizgi değil, bir yay. Koniler düz eksenlidir; z, yayla kiriş arasındaki fark kadar kaydırılarak ölçülür.
    // (Düz eksen iki yanı ortada bir omurga gibi birleştiriyordu: ağız açılınca alt dudağın kenarı V oluyordu.)
    const lt = Math.min(1, x / (W * 0.94)), zl = z - 0.042 * lt * (1 - lt);
    let up = cone(x, y, zl, [0.017, my + F.lipU * 0.44, F.lipZ - 0.006], [W * 0.96, my + 0.001, F.lipZ - 0.062], F.lipU * 0.92, 0.0045);
    up = smin(up, ell(x, y - my - F.lipU * 0.34, z - F.lipZ + 0.0035, 0.016, F.lipU * 0.74, 0.018), 0.012);
    const lo = cone(x, y, zl, [0.0, my - F.lipL * 0.50, F.lipZ - 0.013], [W * 0.90, my - 0.004, F.lipZ - 0.060], F.lipL * 0.80, 0.0045);
    d = smin(d, up, 0.014); d = smin(d, lo, 0.016);
    d = smax(d, -cone(x, y, zl, [0, my, F.lipZ + 0.026], [W * 1.02, my, F.lipZ - 0.036], 0.0135, 0.006), 0.009);              // dudak arası
    d = smax(d, -cone(x, y, z, [0, my + F.lipU + 0.014, F.lipZ + 0.013], [0, F.noseY - 0.034, 0.366], 0.008, 0.005), 0.016); // burun altı oluğu
    d = smax(d, -ell(x, y - my + F.lipL + 0.031, z - F.lipZ - 0.030, 0.062, 0.017, 0.036), 0.032);                          // çene çukuru
    if (F.elder) { // oluklar yuvarlak diplidir: ekseni yüzeyin önünde duran ince bir boru oyar (yüzeydeki sıfır yarıçaplı eksen keskin bir çizik bırakıyordu)
      d = smax(d, -cone(x, y, z, [0.070, F.noseY - 0.012, 0.378], [0.134, my - 0.050, 0.318], 0.010, 0.009), 0.030);                 // burundan ağza inen oluk
      d = smax(d, -cone(x, y, z, [W + 0.020, my - 0.022, 0.338], [0.110, my - 0.074, 0.310], 0.0075, 0.0055), 0.030);                // ağız köşesinden çeneye
      d = smax(d, -cone(x, y, z, [F.eyeX - 0.06, F.eyeY - 0.092, 0.359], [F.eyeX + 0.062, F.eyeY - 0.086, 0.325], 0.010, 0.009), 0.022); // göz torbası
    }
    }
    if (F.elder) d = smin(d, ell(x - F.jawW * 0.80, y - F.chinY - 0.052, z - 0.150, 0.042, 0.034, 0.060), 0.085);                  // sarkan çene hattı
    let k = cone(x, y, z, neck.a, neck.b, nr, nr * 1.04);
    if (y < 0.05 && !front) k = smin(k, cone(x, y, z, NP0, NP1, npR, 0.72 * nr), 0.06);                         // ense
    if (neck.extra) k = smin(k, neck.extra(x0, y, z), 0.12);
    return smin(d, k, 0.085);
  };
}

const COLS = 132, UP = 66, LOW = 20, NECK = 20;
/**
 * Başı kurar. spec: faceShape'in çıktısı + renkler. Döner: { group (baş), apply(state), U, mats, F, field, scalp }.
 * neck.bones: boyun köşelerinin gövdeyle harmanı için apply'a verilen dönüşüm (bkz. person.js).
 */
export function createHead(F, { hh, neck, colors, scalp = 1, line = HAIRLINE, crown = 9, lashes = 1, makeup = 0, freckles = 0, stubble = 0, wrinkles = 0, brow = 1, ears = true }) {
  const f = headField(F, neck), group = new THREE.Group(), C0 = [0, -0.08, -0.03], c = (s) => new THREE.Color(s);
  const skinC = skinTone(colors.skin), dark = 1 - clamp((skinC.r + skinC.g + skinC.b) / 1.5);
  const U = {
    uNightK: { value: 0 }, uSkin: { value: skinC }, uLip: { value: colors.lips ? c(colors.lips) : skinC.clone().multiply(new THREE.Color(0.86, 0.43, 0.44)).lerp(new THREE.Color(0.42, 0.10, 0.10), 0.18 * (1 - dark)) }, uBrowC: { value: c(colors.brow) }, uHairC: { value: c(colors.hair).multiplyScalar(0.72) }, uEyeC: { value: c(colors.eyes) },
    uLid: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uFace: { value: new THREE.Vector4(F.eyeX, F.eyeY, F.eyeW, F.noseY + 0.02) }, uMouthP: { value: new THREE.Vector4(F.mouthW, F.mouthY, F.lipU * 1.12, F.lipL * 1.12) },
    uBrow: { value: new THREE.Vector4(0.058, F.browY, F.browArch, F.browT) }, uBrow2: { value: new THREE.Vector4(0.176, 0.020, brow, 0) }, uMarks: { value: new THREE.Vector4(freckles, wrinkles, 0.0225, F.child) }, uCheek: { value: new THREE.Vector3(0.172, F.cheekY + 0.012, lerp(0.26, 0.55, F.child) * (1 - 0.5 * dark)) },
    uHairline: { value: line }, uCrown: { value: crown }, uScalp: { value: scalp }, uHH: { value: hh }, uLashK: { value: 0.55 + 0.5 * lashes }, uMakeup: { value: makeup }, uStubble: { value: stubble },
    uExp: { value: new THREE.Vector4() }, uOpen: { value: 0 }, uGaze: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] }, uIris: { value: new THREE.Vector2(lerp(0.44, 0.475, F.child), 0.4) }, uGlint: { value: 1.15 }, uNose: { value: new THREE.Vector3(0.0205, F.noseY - 0.0315, F.noseZ - F.noseR - 0.031) },
  };

  // ── Yüz ağı: başın ortasından (boyunda eksenden) atılan ışınların yüzeye değdiği noktalar. Bir satır ağız çizgisine oturur ve orada yarılır. ──
  const ray = (oy, el, az) => { // dıştan içe yürür: en dıştaki yüzey
    const ce = Math.cos(el), dx = Math.sin(az) * ce, dy = Math.sin(el), dz = Math.cos(az) * ce;
    let r = 1.25;
    for (let i = 0; i < 90; i++) { const d = f(dx * r, oy + dy * r, C0[2] + dz * r); r -= d * 0.82; if (Math.abs(d) < 2e-5 || r < 0.01) break; }
    r = Math.max(0.01, r); return [dx * r, oy + dy * r, C0[2] + dz * r];
  };
  const oM = F.mouthY + 0.105, lipY = (x) => F.mouthY + 0.010 * Math.min(1, (x / F.mouthW) ** 2);
  const rows = UP + 1 + LOW + NECK + 1, nMain = rows * COLS, RAD = Math.PI / 180;
  const azs = Array.from({ length: COLS }, (_, i) => { const u = (i / COLS) * 2 - 1; return Math.PI * (0.27 * u + 0.73 * u * u * u); });
  const [rest] = scoped('face', () => { const rest = new Float32Array(nMain * 3); // ışın yürüyüşü pahalıdır: kalıcı bellekten gelir (bkz. person-sdf.js → scoped)
  for (let i = 0; i < COLS; i++) {
    const az = azs[i];
    let lo = -70 * RAD, hi = 5 * RAD;
    for (let q = 0; q < 24; q++) { const m = (lo + hi) / 2, p = ray(oM, m, az); if (p[1] < lipY(p[0])) lo = m; else hi = m; }
    const e0 = (lo + hi) / 2, eB = lerp(-62, -30, ss(0.1, 1, (1 - Math.cos(az)) / 2)) * RAD, pB = ray(oM, eB, az), rB = Math.hypot(pB[0], pB[2] - C0[2]);
    for (let j = 0; j < rows; j++) {
      let p;
      if (j <= UP) { const t = 1 - j / UP; p = ray(lerp(oM, C0[1], ss(0, 0.4, t)), lerp(e0, Math.PI / 2, 0.52 * t + 0.48 * t ** 2.6), az); }
      else if (j <= UP + 1 + LOW) { const t = (j - UP - 1) / LOW; p = ray(oM, lerp(e0, eB, 0.62 * t + 0.38 * t * t), az); }
      else { const t = (j - UP - 1 - LOW) / NECK; const el = lerp(eB, 0, t); p = ray(lerp(pB[1], neck.end, t) - rB * Math.tan(el), el, az); }
      if (j === UP || j === UP + 1) { if (Math.abs(p[0]) < F.mouthW * 1.3) p[1] = lipY(p[0]); }
      rest.set(p, (j * COLS + i) * 3);
    }
  }
  // Burun: merkezden atılan ışın burnun altını ve delikleri sıyırarak görür; oraya az ve düzensiz köşe düşer, 4K'da basamak olur.
  // Burun çevresindeki köşeler yüzey üzerinde gevşetilir: her köşe dört komşusunun ortasına kayar ve alanın eğimi boyunca yüzeye geri oturur.
  // Izgara aynı kalır (ek yeri yok); köşeler burnun altına, kanatların kıvrımına ve deliklere eşit aralıkla yayılır.
  { const g = [0, 0, 0], NM = new Float32Array(nMain), ids = []; for (let j = 1; j < UP - 1; j++) for (let i = 0; i < COLS; i++) { const v = j * COLS + i, x = Math.abs(rest[v * 3]), y = rest[v * 3 + 1], z = rest[v * 3 + 2], m = ss(0.135, 0.095, x) * ss(F.mouthY + 0.034, F.mouthY + 0.058, y) * ss(F.eyeY + 0.075, F.eyeY + 0.025, y) * ss(0.22, 0.28, z); if (m > 1e-3) { NM[v] = m; ids.push(v); } }
    const nx = new Float32Array(ids.length * 3), GN = new Float32Array(ids.length * 3); // GN: yüzey yönü. Turlarda ağın kendi normali (komşulardan, bedava), son turda alanın eğimi (pahalı, bir kez)
    for (let it = 0; it < 10; it++) {
      ids.forEach((v, a) => { const i = v % COLS, l = v - i + (i + COLS - 1) % COLS, r = v - i + (i + 1) % COLS, u = v - COLS, d = v + COLS, m = NM[v] * 0.85; for (let c = 0; c < 3; c++) nx[a * 3 + c] = lerp(rest[v * 3 + c], (rest[l * 3 + c] + rest[r * 3 + c] + rest[u * 3 + c] + rest[d * 3 + c]) / 4, m);
        if (i >= COLS / 2 && it < 9) { const ax = rest[r * 3] - rest[l * 3], ay = rest[r * 3 + 1] - rest[l * 3 + 1], az = rest[r * 3 + 2] - rest[l * 3 + 2], bx = rest[u * 3] - rest[d * 3], by = rest[u * 3 + 1] - rest[d * 3 + 1], bz = rest[u * 3 + 2] - rest[d * 3 + 2]; let X = ay * bz - az * by, Y = az * bx - ax * bz, Z = ax * by - ay * bx; const L = (X * rest[v * 3] + Y * (rest[v * 3 + 1] - C0[1]) + Z * rest[v * 3 + 2] < 0 ? -1 : 1) / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); GN[a * 3] = X * L; GN[a * 3 + 1] = Y * L; GN[a * 3 + 2] = Z * L; } });
      // Yüz iki yana simetriktir: alan yalnız bir yarı için sorulur, öteki yarı aynasıdır (alan sorgusu bu işin bütün maliyetidir).
      ids.forEach((v, a) => { const i = v % COLS; if (i < COLS / 2) return; let x = nx[a * 3], y = nx[a * 3 + 1], z = nx[a * 3 + 2]; for (let q = 0, last = it === 9, Q = last ? 5 : 1; q < Q; q++) { const d = f(x, y, z); if (Math.abs(d) < 2e-5) break; if (last && (q === 0 || q === 2)) { grad(f, x, y, z, 0.0015, g); GN[a * 3] = g[0]; GN[a * 3 + 1] = g[1]; GN[a * 3 + 2] = g[2]; } const st = clamp(d, -0.012, 0.012); x -= GN[a * 3] * st; y -= GN[a * 3 + 1] * st; z -= GN[a * 3 + 2] * st; }
        if (i === COLS / 2) x = 0; rest[v * 3] = x; rest[v * 3 + 1] = y; rest[v * 3 + 2] = z; const w = v - i + (COLS - i) % COLS; if (w !== v) { rest[w * 3] = -x; rest[w * 3 + 1] = y; rest[w * 3 + 2] = z; } });
    }
    for (const v of ids) { const i = v % COLS, w = v - i + (COLS - i) % COLS; if (i > 0 && i < COLS / 2) { const X = (rest[v * 3] - rest[w * 3]) / 2, Y = (rest[v * 3 + 1] + rest[w * 3 + 1]) / 2, Z = (rest[v * 3 + 2] + rest[w * 3 + 2]) / 2; rest[v * 3] = X; rest[w * 3] = -X; rest[v * 3 + 1] = rest[w * 3 + 1] = Y; rest[v * 3 + 2] = rest[w * 3 + 2] = Z; } else if (i === COLS / 2) rest[v * 3] = 0; } // iki yan bit bit aynı kalır
  }
  return [rest]; });
  // Ağız şeridi: yarığın içine kıvrılan iç dudak (üst ve alt ayrı).
  const mouthCols = []; for (let i = 0; i < COLS; i++) if (Math.abs(rest[(UP * COLS + i) * 3]) < F.mouthW * 1.02 && Math.cos(azs[i]) > 0) mouthCols.push(i);
  const INR = 4, nIn = mouthCols.length * INR * 2, nV = nMain + nIn, R = new Float32Array(nV * 3), aIn = new Float32Array(nV * 2), inner = [];
  R.set(rest);
  mouthCols.forEach((i, a) => { for (const s of [0, 1]) for (let k = 0; k < INR; k++) { const v = nMain + (a * 2 + s) * INR + k, e = (UP + s) * COLS + i, u = ((k + 1) / INR) ** 1.6 /* halkalar önde sık: dudağın iç yüzü birkaç milimetrede ağız içi rengine döner, açık ağızda dil gibi parlak bir lob kalmaz */; R.set([rest[e * 3] * (1 - 0.06 * u), rest[e * 3 + 1] + (s ? -0.11 * u ** 1.2 /* alt yüz dudağın hemen ardında dik iner: ağız tabanı (dil, alt dişler) açıkta kalır */ : 0.026 * u * u + 0.040 * u ** 4), rest[e * 3 + 2] - 0.078 * u - 0.080 * u ** 4], v * 3); inner.push([v, e, u, s]); aIn[v * 2] = a === 0 || a === mouthCols.length - 1 ? 1 : 0.10 + 0.9 * ss(0.02, 0.3, u) /* köşe sütunu baştan koyu: yan kapağın kenarı kırmızı bir çizgi olarak görünüyordu */; aIn[v * 2 + 1] = a === 0 || a === mouthCols.length - 1 ? 0.2 : 1 - 0.8 * u ** 0.6; /* derine doğru kararır: kesenin dibi ve yanları ışık almaz */ } });
  const I = [], quad = (a, b, d, e) => I.push(a, d, b, b, d, e);
  for (let j = 0; j < rows - 1; j++) { if (j === UP) continue; for (let i = 0; i < COLS; i++) { const n = (i + 1) % COLS; quad(j * COLS + i, j * COLS + n, (j + 1) * COLS + i, (j + 1) * COLS + n); } }
  for (let a = 0; a < mouthCols.length - 1; a++) for (const s of [0, 1]) for (let k = 0; k < INR; k++) {
    const id = (aa, kk) => (kk < 0 ? (UP + s) * COLS + mouthCols[aa] : nMain + (aa * 2 + s) * INR + kk), p = id(a, k - 1), q = id(a + 1, k - 1), r = id(a, k), t = id(a + 1, k);
    if (s === 0) quad(p, q, r, t); else quad(r, t, p, q);
  }
  // Ağız kapalı bir kesedir: dudağın iç yüzü geride genişler, dibi ve iki yanı kapanır. Açık kalınca bakış köşeden girip başın içine uzanan boynu ve yakayı görüyordu (ağzın köşesinde ten ve giysi rengi).
  { const iv = (a, s, k) => (k < 0 ? (UP + s) * COLS + mouthCols[a] : nMain + (a * 2 + s) * INR + k), L = mouthCols.length - 1;
    for (let a = 0; a < L; a++) quad(iv(a, 0, INR - 1), iv(a + 1, 0, INR - 1), iv(a, 1, INR - 1), iv(a + 1, 1, INR - 1));
    for (const a of [0, L]) for (let k = 0; k < INR; k++) { const p = iv(a, 0, k - 1), q = iv(a, 0, k), r = iv(a, 1, k - 1), t = iv(a, 1, k); I.push(p, q, r, q, t, r, p, r, q, q, r, t); } }
  const g3 = [0, 0, 0];
  { const [shade] = scoped('face-ao', () => { const A = new Float32Array(nMain);
  for (let v = 0; v < nMain; v++) { const x = R[v * 3], y = R[v * 3 + 1], z = R[v * 3 + 2]; grad(f, x, y, z, 0.004, g3); const o = occlusion(f, x, y, z, g3, 0.03); A[v] = lerp(o, 1, 0.62 * gauss(x, 0.05) * ss(F.mouthY, F.mouthY + 0.02, y) * ss(F.noseY + 0.01, F.noseY - 0.03, y) * ss(0.2, 0.3, z)); }
    return [A]; }); for (let v = 0; v < nMain; v++) { const x = R[v * 3], y = R[v * 3 + 1]; aIn[v * 2 + 1] = lerp(shade[v], 1, R[v * 3 + 2] > 0 ? 0.97 * gauss(y - F.mouthY, 0.022) * ss(1.2, 0.95, Math.abs(x) / F.mouthW) : 0); } /* dudakların birbirine değdiği çizgi kapalı ağızla ölçülür: ağız açılınca o gölge üst dudağın alt kenarında kirli bir bant olarak kalıyordu (çocukta bıyık gibi) */ }
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), index = new Uint32Array(I);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aRest', new THREE.BufferAttribute(R, 3)); geo.setAttribute('aIn', new THREE.BufferAttribute(aIn, 2)); geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-0.6, -1.2, -0.7), new THREE.Vector3(0.6, 0.7, 0.7)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.2, 0), 1.3);
  const face = new THREE.Group(); face.scale.setScalar(hh); group.add(face); // baş birimi → sahne birimi
  const put = (g, m, shadow = true, bake = null) => { const o = bake ? new PosedMesh(g, m, bake) : new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false; o.userData.noOutline = true; face.add(o); return o; };
  const mBody = skinBodyMaterial(U);

  // ── Bükme ağırlıkları: duruştan bir kez hesaplanır ──
  const W = new Float32Array(nMain * 12), N9 = new Float32Array(nMain), RD = new Float32Array(nMain), /* RD: büzülen ağzı yuvarlar (üst dudakta +, altta −; ortada ve köşede sıfır) */ HX = [-0.135, -0.055], JS = [0.020, 0.034]; // çene menteşesi (y, z) ve kayması: ağız açılırken eklem öne ve aşağı kayar (yalnız dönen çene, ucunu boyna gömer)
  for (let v = 0; v < nMain; v++) {
    const x = R[v * 3], y = R[v * 3 + 1], z = R[v * 3 + 2], ax = Math.abs(x), low = v >= (UP + 1) * COLS, w = v * 12, lx = ax / F.mouthW, dy = lipY(x) - y, front = ss(-0.02, 0.16, z), under = ss(-1.0, -0.62, y);
    const open = lx < 1 ? (1 - lx * lx) ** 0.72 : 0; /* badem: köşeye incelerek kapanır; yarım elips köşede dik bir kenar ve bir boşluk bırakıyordu */
    const jw = ss(-0.10, 0.12, dy + 0.02 * front) * ss(-0.12, 0.13, z + 0.1 * ss(-0.36, -0.44, y)) * lerp(ss(-0.62, -0.47, y), 1, front * ss(-0.55, -0.45, y)) * lerp(1, ss(0.03, 0.21, z), ss(-0.445, -0.505, y)); /* çene altı: çene ucuyla iner, boyna doğru söner (yoksa açık ağızda boyunda bir raf oluşur) */
    W[w] = lerp(jw, low ? 1 : -0.06 * gauss(dy, 0.05), open * front * (low ? ss(-0.62, -0.47, y) : gauss(Math.min(0, dy), 0.16))); // çene
    const m = gauss(ax, F.mouthW * 1.55) * gauss(dy, 0.085) * front;
    W[w + 1] = m;                                                                             // ağız bölgesi (genişleme, büzülme)
    const cx = (ax - F.mouthW) / 0.060, cy = dy / 0.060; W[w + 2] = Math.exp(-(cx * cx + cy * cy)) * front;           // ağız köşesi
    W[w + 3] = Math.exp(-(((ax - 0.185) / 0.095) ** 2 + ((y - F.cheekY - 0.01) / 0.080) ** 2)) * front * ss(F.eyeY - 0.045, F.eyeY - 0.105, y);                       // elmacık
    W[w + 4] = low ? 0 : gauss(dy, 0.040) * front * open;                             // üst dudak
    W[w + 5] = low ? gauss(dy, 0.048) * front * open : 0;                             // alt dudak
    const by = ss(F.eyeY + 0.040, F.browY, y) * ss(0.30, F.browY + 0.03, y) * ss(0.02, 0.15, z);
    W[w + 6] = by * gauss(ax - 0.055, 0.085); W[w + 7] = by * gauss(ax - 0.215, 0.105);          // kaşın iç ve dış ucu
    W[w + 8] = ss(-0.50, -0.78, y);                                                            // boyun: aşağıda gövdeye bağlı
    W[w + 9] = gauss(ax, 0.05) * gauss(y - F.noseY, 0.05) * front;                              // burun kanatları (gülümserken yayılır)
    W[w + 10] = Math.sign(x); W[w + 11] = under;
    if (lx < 1) { const b = 4 * lx * (1 - lx); RD[v] = (low ? -1 : 1) * b * b * gauss(dy, 0.045) * front; } // büzülünce ağız baklava değil O olur: dudağın yan ortaları açılır
    N9[v] = front * (gauss(ax - 0.040, 0.034) * gauss(y - F.noseY - 0.022, 0.050) + 0.55 * gauss(ax - 0.085, 0.045) * gauss(y - F.noseY + 0.030, 0.045)) * (low && !(lx >= 1 && v < (UP + 2) * COLS) ? 0 : 1); // burun kanadı ve yanı: tiksinince yukarı toplanır. Ağzın dışında dudak çizgisinin iki satırı aynı noktadır: ağırlıkları da aynı olmalı, yoksa köşeden yana kıl gibi bir yarık açılır
  }

  // Çizimde yüzü gölgelendirici büker (person-pose.js → HEAD_VERT): ızgara dokusu ve köşenin ızgaradaki yeri.
  const tex = new Float32Array(nMain * 16), grid = new Float32Array(nV * 4);
  for (let v = 0; v < nMain; v++) { const w = v * 12, j = Math.floor(v / COLS), i = v % COLS, a = (j === UP || j === UP + 1) && (Math.abs(R[(UP * COLS + i) * 3]) >= F.mouthW || Math.cos(azs[i]) < 0) ? 1 : 0; tex.set([R[v * 3], R[v * 3 + 1], R[v * 3 + 2], W[w + 10], ...W.subarray(w, w + 10), N9[v], RD[v]], v * 16); grid.set([i, j, j > UP ? 1 : 0, a], v * 4); } // a: ağız çizgisinin dışında iki satır aynı noktadadır, normalleri kaynaşır
  mouthCols.forEach((i, a) => { for (const s of [0, 1]) for (let k = 0; k < INR; k++) grid.set([i, s ? UP - k : UP + 1 + k, s, 0], (nMain + (a * 2 + s) * INR + k) * 4); });
  const rig = createHeadRig(tex, COLS, rows, UP, [mouthCols[0], mouthCols[mouthCols.length - 1]], [F.noseW + 0.022, F.noseY + 0.004, F.mouthW + 0.030, F.mouthY - 0.016, 1 - 0.4 * F.child]), pose = { kind: 'head', uniforms: rig.uniforms }; let now = null;
  geo.setAttribute('aGrid', new THREE.BufferAttribute(grid, 4)); const bake = () => { if (now) bend(...now); }, skinMesh = put(geo, skinHeadMaterial(U, pose), true, bake); skinMesh.userData.skin = true; skinMesh.customDepthMaterial = depthOf('head', rig.uniforms);

  // ── Gözler, dişler, dil, kirpikler, kulaklar ──
  const eyeG = (rad) => { const s = new THREE.SphereGeometry(1, 40, 28), n = s.attributes.position.count, P = new Float32Array(n * 6), N = new Float32Array(n * 6), S = new Float32Array(n * 2), ix = []; for (const [k, sd] of [[0, 1], [1, -1]]) { for (let i = 0; i < n; i++) { const o = (k * n + i) * 3; for (let a = 0; a < 3; a++) { const q = s.attributes.position.array[i * 3 + a]; N[o + a] = q; P[o + a] = q * rad + [sd * F.eyeX, F.eyeY, F.eyeZ][a]; } S[k * n + i] = sd; } for (const q of s.index.array) ix.push(q + k * n); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(), 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 3)); g.setAttribute('aSide', new THREE.BufferAttribute(S, 1)); g.setIndex(ix); return g; };
  put(eyeG(F.eyeR), eyeMaterial(U), false);
  const glint = put(eyeG(F.eyeR + 0.0012), glintMaterial(U), false); glint.receiveShadow = false; glint.renderOrder = 1;

  const lipLine = mouthCols.map((i) => [rest[(UP * COLS + i) * 3], rest[(UP * COLS + i) * 3 + 2]]).sort((a, b) => a[0] - b[0]), lipAt = (x) => { let k = 1; while (k < lipLine.length - 1 && lipLine[k][0] < x) k++; const [a, b] = [lipLine[k - 1], lipLine[k]]; return lerp(a[1], b[1], clamp((x - a[0]) / Math.max(1e-6, b[0] - a[0]))); }, lip0 = lipAt(0);
  const arch = (y0, yEdge, w, z0, curve, thick, rise, milk = 0) => { // diş kavsi: önde yuvarlanan kesintisiz şerit; aT: [diş sırası, parlaklık]. rise: kesen kenar yanlarda dudağın ardına çekilir (yoksa yan dişler köpek dişi gibi sırıtır)
    const N = milk ? 120 : 40, P = [], T = [], X = []; for (let i = 0; i <= N; i++) { const u = (i / N) * 2 - 1, x = Math.sin(u * 1.25) / Math.sin(1.25) * w, z = z0 + (lipAt(x) - lip0) * 0.80 - curve * u ** 4, gp = Math.abs((((u * 5) % 1) + 1) % 1 - 0.5) * 2, y1 = yEdge + rise * u * u + milk * Math.sign(y0 - yEdge) * (0.0030 * ss(0.25, 1, gp) ** 2 + 0.012 * ss(0.80, 1, gp)) /* süt dişi: kesen kenarı yuvarlak, aralarında boşluk (kenar diş arasında diş etine doğru çekilir) */; const gm = lerp(y1, y0, 0.52) + 0.0035 * Math.abs(Math.sin(u * 5 * Math.PI)) * Math.sign(y1 - y0); for (const [y, dz, b] of [[y0, -0.004, -0.55], [gm, 0.002, -1], [gm, 0.001, 0.62], [lerp(gm, y1, 0.55), 0.004, 0.90], [y1, 0, 1], [y1, -thick, 0.5]]) { P.push(x, y, z + dz); T.push((u * 5) + 100.0, b * lerp(1, 0.30, Math.abs(u) ** 2.2) * (1 - 0.94 * ss(b < 0 ? 0.50 : 0.78, b < 0 ? 0.85 : 1, Math.abs(u))) /* kavsin ucu karanlıkta kaybolur: geniş açık ağızda diş etinin ucu köşede kırmızı bir çizgi olarak görünüyordu */); } if (i < N) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a + 6; X.push(...(yEdge < y0 ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(X); g.computeVertexNormals(); return g; };
  const mTeeth = teethMaterial(), my = F.mouthY, tz = F.lipZ - 0.036;
  const upT = put(arch(my + 0.050, my - 0.012 + 0.006 * F.child /* süt dişi kısadır */, F.mouthW * 0.90, tz - 0.004, 0.046, 0.018, 0.015, F.child > 0.5 ? 1 : 0) /* uçlar köşeden içeride ve geride: yandan-alttan bakışta dişin ucu dudak köşesinin önüne çıkıyordu */, mTeeth, false);
  const jaw = new THREE.Group(); jaw.position.set(0, HX[0], HX[1]); face.add(jaw);
  const low = put(arch(my - 0.085, my - 0.017, F.mouthW * 0.80, tz - 0.020, 0.018, 0.016, -0.026, F.child > 0.5 ? 1 : 0) /* kesen kenar alt dudağın hemen ardında: dudak inince (E, İ, geniş A) görünür */, mTeeth, false); jaw.add(low); low.position.set(0, -HX[0], -HX[1]);
  const tongueG = new THREE.SphereGeometry(1, 32, 20); { const a = tongueG.attributes.position; for (let i = 0; i < a.count; i++) { const z = a.getZ(i), f = z > 0 && z < 0.999 ? (1 - z ** 4) ** 0.25 / Math.sqrt(1 - z * z) : 1 /* ucu küt: sırt uca kadar yüksek kalır */, x = a.getX(i) * f, y = a.getY(i) * f; a.setX(i, x); a.setY(i, y > 0 ? y * (1 - 0.20 * Math.exp(-((x / 0.20) ** 2)) * ss(-0.9, 0.2, z)) : y * 0.55); } tongueG.computeVertexNormals(); } /* dilin ortasında boyuna hafif oluk, altı yassı */
  const tongue = put(tongueG, tongueMaterial(), false); tongue.name = 'tongue'; tongue.scale.set(F.mouthW * 0.60, 0.024, 0.085);
  const cavity = put(new THREE.SphereGeometry(1, 28, 20), cavityMaterial(), false); cavity.receiveShadow = false; cavity.visible = false; /* ağız kapalı bir kese olduğundan beri boşluk küresi gereksiz: kesenin içinde kalan yüzü kesenin duvarından farklı parlıyor, köşede çizgi ve yıldız gibi lekeler bırakıyordu */
  { // yüzün iç yüzü: ağız köşesinden dışarısı görünmez. Alttan bakan kamerada (kahkaha) bakış ağızdan girip elmacıktan ve şakaktan çıkar: iç yüz tepeye kadar örtülür
    const g = new THREE.BufferGeometry(), low = 0.40, ix = []; for (const k of ['position', 'normal', 'aGrid']) g.setAttribute(k, geo.attributes[k]);
    for (let i = 0; i < I.length; i += 3) if (I[i] < nMain && R[I[i] * 3 + 1] < low && R[I[i + 1] * 3 + 1] < low && R[I[i + 2] * 3 + 1] < low) ix.push /* çene altı ve boyun da: alttan bakan kamerada bakış ağız köşesinden girip boyundan çıkıyor, köşede giysinin rengi beneklerle görünüyordu */(I[i], I[i + 1], I[i + 2]);
    g.setIndex(ix); g.boundingSphere = geo.boundingSphere; put(g, cavityMaterial(pose), false, bake).receiveShadow = false;
  }

  // Kirpik: üst kapak eğrisi boyunca dizilen, ucu incelen kıvrık teller; her karede kapakla birlikte yeniden kurulur.
  const NL = Math.round(38 + 22 * lashes), LS = 5, /* ince ve sık tel: 4K'da tarak dişi gibi üçgenler değil, kirpik */ lp = new Float32Array(NL * 2 * LS * 2 * 3), lgeo = new THREE.BufferGeometry(), lix = [];
  for (let i = 0; i < NL * 2; i++) for (let k = 0; k < LS - 1; k++) { const a = (i * LS + k) * 2; lix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  lgeo.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage)); lgeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(lp.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); lgeo.setIndex(lix); lgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  const lash = put(lgeo, new THREE.MeshStandardMaterial({ color: '#0d0808', roughness: 0.7, envMapIntensity: 0.15, side: THREE.DoubleSide }), false); lash.visible = lashes > 0.05; lash.receiveShadow = false;

  const earGroup = new THREE.Group(), earSide = ray(0, (F.eyeY - 0.035) / 0.36, Math.PI / 2 + 0.14)[0], earAt = [earSide - 0.008, F.eyeY - 0.045, -0.065]; face.add(earGroup);
  if (ears) {
    const ef = (x, y, z) => { // sol kulak: kepçe, kıvrım (heliks), çukur ve meme. x dışa, y yukarı, z öne
      let d = ell(x - 0.012 - 0.10 * Math.max(0, -z), y, z + 0.012, 0.022, 0.098, 0.062);
      const a = Math.atan2(y - 0.01, z + 0.012), rr = Math.sqrt(((y - 0.012) / 0.086) ** 2 + ((z + 0.014) / 0.054) ** 2);
      const rim = Math.sqrt(((rr - 1) * 0.066) ** 2 + (x - 0.026 - 0.14 * Math.max(0, -z)) ** 2) - 0.0115; if (!(a > -1.4 && a < -0.35)) d = smin(d, rim, 0.010);
      d = smax(d, -ell(x - 0.043, y + 0.004, z - 0.002, 0.021, 0.050, 0.030), 0.012);
      d = smin(d, ell(x - 0.018, y + 0.088, z - 0.010, 0.014, 0.024, 0.020), 0.018);
      return smin(d, ell(x - 0.020, y + 0.016, z - 0.040, 0.012, 0.018, 0.010), 0.010); };
    const L = surfaceNets(ef, [-0.05, -0.14, -0.12, 0.085, 0.14, 0.09], 0.0062, { ao: 0.016 });
    const o3 = new THREE.Object3D(), p3 = new THREE.Vector3(), two = [L, mirrorMesh(L)], n = L.ao.length, P = new Float32Array(n * 6), N = new Float32Array(n * 6), Q = new Float32Array(n * 6), a = new Float32Array(n * 4), ix = new Uint32Array(L.index.length * 2);
    two.forEach((m, k) => { // iki kulak tek ağdır: yerleri köşelere işlenir
      const s = k ? -1 : 1, side = earSide; o3.position.set(s * (side - 0.022), F.eyeY - 0.045, -0.065); o3.rotation.set(0.12, s * -0.30, 0) /* kepçe baştan 20-25° açılır: önden bakınca kulak görünür, baş yumurta gibi durmaz */; o3.scale.setScalar(lerp(F.elder ? 1.14 : 1, 1.08, F.child)); o3.updateMatrix();
      for (let v = 0; v < n; v++) { const i = k * n + v; p3.fromArray(m.pos, v * 3).applyMatrix4(o3.matrix).toArray(P, i * 3); p3.fromArray(m.nor, v * 3).applyQuaternion(o3.quaternion).toArray(N, i * 3); a[i * 2] = 0.55; a[i * 2 + 1] = m.ao[v]; } Q.set(m.pos, k * n * 3); m.index.forEach((e, q) => { ix[k * L.index.length + q] = e + k * n; });
    });
    const g = new THREE.BufferGeometry(); for (const [k, q, w] of [['position', P, 3], ['normal', N, 3], ['aRest', Q, 3], ['aIn', a, 2]]) g.setAttribute(k, new THREE.BufferAttribute(q, w)); g.setIndex(new THREE.BufferAttribute(ix, 1)); earGroup.add(put(g, mBody));
  }

  // ── İfade: sayılar → köşeler ──
  const lidS = [[0, 0], [0, 0]], blush0 = U.uCheek.value.z;
  function lid(sd, X, v) { const k = sd > 0 ? 0 : 1, L = U.uLid.value[k]; return lidCurve(X, v ? -L.y : L.x, v ? -L.z : L.z, L.w); }
  /** Yüzü işlemcide büker: yalnız köşeleri okuyanlar için (çekim yerleştirme, denetim). HEAD_VERT ile aynı hesap; normal hesaplanmaz. */
  // Kıvrımın çizgisi: burun kanadının dışından ağız köşesinin dışına; çene açılınca alt ucu aşağı uzar. HWARP'taki hFold ile aynı hesap.
  const FOLD = [F.noseW + 0.022, F.noseY + 0.004, F.mouthW + 0.030, F.mouthY - 0.016], FOLDK = 1 - 0.4 * F.child; /* çocuğun yanağı dolgundur: kıvrımı sığ */
  function foldAt(ax, y, z, J) { const ex = FOLD[2] - FOLD[0], ey = FOLD[3] - 0.10 * J - FOLD[1], px = ax - FOLD[0], py = y - FOLD[1], l2 = ex * ex + ey * ey, t = clamp((px * ex + py * ey) / l2), dx = px - ex * t, dy = py - ey * t, d = (py * ex - px * ey) / Math.sqrt(l2), fm = ss(0.12, 0.20, z), tp = 0.45 + 0.55 * Math.sin(Math.PI * t), e = (d - 0.026) / 0.022; return [Math.exp(-(dx * dx + dy * dy) / (0.012 * 0.012)) * tp * fm, Math.exp(-e * e) * tp * fm * Math.exp(-((dx * dx + dy * dy) - d * d) / (0.03 * 0.03))]; }
  // Alt dudağın orta noktası (üst kenarı) verilen ifadede nerede: dil ve alt dişler ona göre yerleşir. bend() ile aynı hesabın tek köşelik, orta çizgideki hâli.
  const LM = (UP + 1) * COLS + mouthCols.reduce((b, i) => Math.abs(R[((UP + 1) * COLS + i) * 3]) < Math.abs(R[((UP + 1) * COLS + b) * 3]) ? i : b, mouthCols[0]);
  function lipLow(s, J) {
    const w = LM * 12, pucker = Math.max(0, -s.wide), wide = Math.max(0, s.wide), wm = W[w + 1], wl = W[w + 5], wc = W[w + 2], up = Math.max(0, s.smile), dn = Math.max(0, -s.smile); let y = R[LM * 3 + 1], z = R[LM * 3 + 2];
    z += wm * (0.038 * pucker - 0.010 * wide) + wm * 0.012 * s.pout; y += wl * (0.008 * s.fv + 0.007 * s.press + 0.006 * s.pout - 0.024 * s.lower); z += wl * (-0.028 * s.fv - 0.007 * s.press + 0.012 * s.pout + 0.008 * pucker);
    y += wc * (0.031 * up - 0.036 * dn); z -= wc * (0.016 * up + 0.004 * dn);
    const wj = W[w] * J, c1 = Math.cos(wj), s1 = Math.sin(wj), dy = y - HX[0], dz = z - HX[1];
    return [HX[0] + dy * c1 - dz * s1 - JS[0] * wj, HX[1] + dz * c1 + dy * s1 + JS[1] * wj];
  }
  function bend(s, neckXf) {
    const J = s.jaw * 0.40, cj = Math.cos(J), sj = Math.sin(J), pucker = Math.max(0, -s.wide), wide = Math.max(0, s.wide), nose = s.nose ?? 0, ab = s.askewBrow ?? 0, jx = s.jawX ?? 0, fold = (s.fold ?? 0) * FOLDK;
    for (let v = 0; v < nMain; v++) {
      const w = v * 12, i = v * 3, sx = W[w + 10];
      let x = R[i], y = R[i + 1], z = R[i + 2];
      if (fold > 1e-3 && z > 0.12) { const [gz, bl] = foldAt(Math.abs(x), y, z, J); z += fold * (0.008 * bl - 0.008 * gz); y += fold * 0.004 * bl; } /* burun-dudak kıvrımı: oluk içeri, yanak tarafı dışarı */
      const wm = W[w + 1], wc = W[w + 2], wk = W[w + 3], wu = W[w + 4], wl = W[w + 5];
      if (wm > 1e-3) { const q = wm * (0.24 * wide - 0.40 * pucker); x += x * q; z += wm * (0.038 * pucker - 0.010 * wide) + wm * 0.012 * s.pout; }
      if (wu > 1e-3) { y += wu * (0.017 * s.upper - 0.006 * s.press + 0.006 * s.fv); z += wu * (-0.006 * s.press + 0.010 * pucker); }
      if (wl > 1e-3) { y += wl * (0.008 * s.fv + 0.007 * s.press + 0.006 * s.pout - 0.024 * s.lower); z += wl * (-0.028 * s.fv - 0.007 * s.press + 0.012 * s.pout + 0.008 * pucker); }
      if (RD[v] !== 0) y += RD[v] * 0.006 * pucker;
      const sm = s.smile + sx * (s.askew ?? 0), up = Math.max(0, sm), dn = Math.max(0, -sm);
      if (wc > 1e-3) { x += sx * wc * (0.029 * up - 0.002 * dn); y += wc * (0.031 * up - 0.036 * dn); z -= wc * (0.016 * up + 0.004 * dn); }
      if (wk > 1e-3) { y += wk * (0.032 * s.cheek - 0.020 * J); z += wk * (0.021 * s.cheek - 0.024 * J); x += sx * wk * 0.008 * s.cheek; } /* açılan çene yanağı aşağı çeker ve içeri çökertir */
      const bi = W[w + 6], bo = W[w + 7];
      if (bi > 1e-3 || bo > 1e-3) { y += bi * 0.027 * (s.browIn + sx * ab * 0.5) + bo * 0.029 * (s.browOut + sx * ab); x -= sx * bi * 0.012 * s.frown * Math.min(1, Math.abs(x) * 22); z += bi * 0.007 * s.frown; }
      if (W[w + 9] > 1e-3) x += x * W[w + 9] * (0.22 * up + 0.16 * nose);
      if (N9[v] > 1e-3) { y += N9[v] * 0.017 * nose; z += N9[v] * 0.006 * nose; }
      const wj = W[w] * J;
      if (wj > 1e-5 || wj < -1e-5) { const c1 = W[w] === 1 ? cj : Math.cos(wj), s1 = W[w] === 1 ? sj : Math.sin(wj), dy = y - HX[0], dz = z - HX[1]; y = HX[0] + dy * c1 - dz * s1 - JS[0] * wj; z = HX[1] + dz * c1 + dy * s1 + JS[1] * wj; x *= 1 - 0.10 * Math.abs(wj) * (1 - W[w + 1]); }
      x += W[w] * 0.022 * jx;
      if (W[w + 8] > 1e-4 && neckXf) { const k = W[w + 8], t = neckXf(x, y, z); x = lerp(x, t[0], k); y = lerp(y, t[1], k); z = lerp(z, t[2], k); }
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
    }
    for (const [v, e, u, sd] of inner) { const i = v * 3, j = e * 3; pos[i] = pos[j] * (1 - 0.06 * u); pos[i + 1] = pos[j + 1] + (sd ? -0.11 * u ** 1.2 : 0.026 * u * u + 0.040 * u ** 4); pos[i + 2] = pos[j + 2] - 0.078 * u - 0.080 * u ** 4; }
    geo.attributes.position.needsUpdate = true; geo.boundingBox = null;
  }
  /**
   * s: { jaw 0–1, wide −1…1, teeth 0–1, tongue 0–1, smile −1…1, press, pout, upper, cheek, browIn, browOut, frown, lidU [sol, sağ] ek açıklık, lidL, blink [sol, sağ], gaze: [x, y] radyan, conv, pupil,
   *      neckQ, neckP: boynun baş uzayındaki dönüşü }
   */
  function apply(s, neckXf, baked = false) {
    const J = s.jaw * 0.40; now = [s, neckXf]; rig.set(s, J, neckXf); if (baked) bend(s, neckXf);
    // Çene, dil ve ağız boşluğu
    jaw.rotation.x = J; jaw.position.set(0, HX[0] - JS[0] * J - 0.012 * Math.max(0, s.smile) * (1 - clamp(s.lower * 1.6)) * (1 - clamp(s.jaw * 2.2)) + 0.012 * clamp((s.jaw - 0.25) * 3) /* geniş açık ağızda (kahkaha) alt dişlerin kenarı dudağın üstünden görünür */, HX[1] + JS[1] * J); /* gülümsemede alt dişler dudağın ardında kalır: iki sıra diş birden sırıtmaz; dudak inince (konuşma) görünür */ const part = clamp(s.jaw * 5 + (s.upper + s.lower) * 0.8); upT.position.set(0, 0.010 * Math.max(0, s.smile) + 0.010 * (1 - part), -0.022 * (1 - part)); mTeeth.color.set('#cfc5b5').multiplyScalar(lerp(0.55, 1, part)); // kapalı ağızda diş geri çekilir: dudağın içinden geçmez
    const jy = Math.sin(J) * 0.40;
    tongue.position.set(0, my - 0.052 - jy * 0.70 + s.tongue * (0.008 + 0.34 * jy) * Math.min(1, jy * 30), tz - 0.112 + 0.006 * s.tongue); /* dil ağız tabanında yatar, ucu alt dişlerin hemen ardında, sırtı diş kenarının biraz üstünde: açık ağızda her zaman görünür */ const ll = lipLow(s, J), opn = clamp(jy * 14); tongue.position.y = Math.max(tongue.position.y, lerp(tongue.position.y, Math.min(ll[0] + 0.002 + 0.034 * clamp(s.smile) /* kahkahada dil kabarır */, my - 0.034 - jy * 0.42), opn)); tongue.position.z = lerp(tongue.position.z, ll[1] - 0.171 + 0.006 * s.tongue, opn); /* dil ünsüzlerinde (L, T, D, N, TH) dil ağzın içinde kalkar: öne gelip aralığı pembe doldurmaz, dudak hizasını geçmez */ /* çene dönünce dudak ve alt dişler geri çekilir: dil de onlarla gider, ucu alt dişlerin ardında kalır */ /* kahkahada alt dudak dişleri örter: dilin sırtı dudağın üstünden görünecek kadar yüksekte durur, ama açıklığın ortasını geçmez */ { const op = clamp(s.jaw * 2.4 + (s.upper + s.lower) * 0.5); tongue.material.userData.open.value = op; U.uOpen.value = op; } /* L ve TH: dilin ucu dişlerin arasına kadar kalkar ve öne gelir, görünür */ const th = clamp(s.thrust ?? 0); tongue.position.y = lerp(tongue.position.y, my - 0.017 - jy * 0.40, th); tongue.position.z += 0.016 * th * th; /* öne çıkış ucun düzleşmesinden sonra gelir: yarı kalkık uç alt dişlerin üstünden geçerken diş dilin içinden görünmez */ /* ucu dişlerin arasında, dudağın iç kenarında kalır: dudaktan dışarı sarkmaz */ tongue.scale.y = 0.024 * (1 - 0.35 * th); /* TH: dil düzleşir, ucu iki diş sırasının arasından dudağa kadar çıkar; L: üst dişlerin ardına değer */ tongue.rotation.x = lerp(0.22 * (1 - opn) + J * 0.3 - 0.3 * s.tongue, J * 0.3, clamp(th * 2.5)); { const q = Math.max(0, -s.wide) * (1 - th); tongue.scale.x = F.mouthW * 0.60 * (1 - 0.30 * q) * (1 - 0.22 * th); tongue.position.z -= 0.052 * q; tongue.position.y -= 0.006 * q; } /* büzülen dudak öne gelir ama dil onunla gelmez: ağız tabanında geride kalır, açıklığın ortasında pembe bir top gibi durmaz */ // büzülen ağızda dil de daralır: yandan dudak kenarından taşmaz
    cavity.position.set(0, my - 0.010 - jy * 0.5, tz - 0.115 - jy * 0.42); cavity.scale.set(F.mouthW * 1.18, 0.066 + jy * 0.58, 0.112); // çene geriye döner: boşluk da geri çekilir, yoksa çeneden taşar
    // Göz: bakış, kapaklar
    for (const k of [0, 1]) {
      const sd = k ? -1 : 1, b = clamp(s.blink[k]), gx = s.gaze[0] - sd * s.conv, gy = s.gaze[1], cg = Math.cos(gy);
      U.uGaze.value[k].set(Math.sin(gx) * cg, Math.sin(gy), Math.cos(gx) * cg);
      const hU = Math.max(0.004, F.eyeH * (1 + s.lidU[k]) + 0.030 * Math.max(-0.45, Math.min(0.3, gy)) * (1 - 2 * clamp(s.lidU[k], 0, 0.45))), hL = Math.max(0.002, F.eyeH * 0.70 * (1 - s.lidL) - 0.008 * gy);
      U.uLid.value[k].set(lerp(hU, -hL * 0.62, b), lerp(hL, hL * 0.62, b), (-0.16 - 0.30 * sd * Math.sin(gx)) * (1 - b) /* kapağın tepesi korneanın kabarıklığını izler: yana bakınca o yana kayar */, F.cant + (s.cant ?? 0) * (1 - b));
    }
    U.uIris.value.y = 0.40 * s.pupil; const up = Math.max(0, s.smile); U.uExp.value.set(clamp(s.frown * 0.8 + Math.max(0, -s.browIn) * 0.35), clamp((s.browIn + s.browOut) * 0.45 - 0.12), clamp(s.nose ?? 0), clamp(up * 0.8 + s.cheek * 0.2)); U.uCheek.value.z = blush0 * (1 + 1.1 * (s.blush ?? 0));
    if (lash.visible) lashesAt();
  }
  function lashesAt() {
    const r = F.eyeR + 0.0055, len = 0.013 + 0.015 * lashes; let o = 0;
    for (const sd of [1, -1]) for (let i = 0; i < NL; i++) {
      const u = i / (NL - 1), X = lerp(-0.72, 1.0, u), ex = X * F.eyeW, ey = lid(sd, X, 0) + 0.0006, z0 = Math.sqrt(Math.max(1e-4, r * r - ex * ex - ey * ey));
      const L = len * (0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.72))) * (0.62 + 0.52 * ((i * 0.618) % 1)), fan = lerp(-0.35, 0.95, u) + 0.26 * (((i * 0.381) % 1) - 0.5), up = 0.62 + clamp((ey - 0.004) / 0.04, -0.9, 0.3) * 0.85;
      for (let k = 0; k < LS; k++) { const t = k / (LS - 1), a = up * (0.12 + 1.05 * t) , px = sd * (F.eyeX + ex + Math.sin(fan) * L * t * 0.75), py = F.eyeY + ey + L * t * Math.sin(a) * 0.95, pz = F.eyeZ + z0 + L * t * Math.cos(a) * 0.72, w = 0.0021 * (1 - t) ** 0.8 * (0.60 + 0.50 * lashes) * (0.8 + 0.5 * ((i * 0.7548) % 1));
        lp[o++] = px - w; lp[o++] = py; lp[o++] = pz; lp[o++] = px + w; lp[o++] = py; lp[o++] = pz; }
    }
    lgeo.attributes.position.needsUpdate = true; lgeo.boundingBox = null;
  }
  /** Kafa derisi: yön (baş merkezinden) → yüzey noktası. Saç kökleri buradan alınır. */
  const scalpAt = (az, el) => { const ce = Math.cos(el), dx = Math.sin(az) * ce, dy = Math.sin(el), dz = Math.cos(az) * ce; let r = 0.8; for (let i = 0; i < 40; i++) { const d = ell(dx * r, dy * r, dz * r, F.skullW, F.skullH, F.skullD); r -= d; if (Math.abs(d) < 1e-5) break; } return [dx * r, 0.118 + dy * r, -0.045 + dz * r]; };
  return { group, face, U, F, field: f, scalpAt, apply, mBody, skinMesh, rig, mesh: { R, W, I, nMain, cols: COLS, lip: UP }, lidS, ears: earGroup, earAt };
}

const SHUT = new Set(['sleep', 'yawn', 'laugh', 'stretch', 'facepalm', 'purr', 'meow', 'moo', 'baa']);
/**
 * Pozdaki yüz → createHead'in ifade sayıları. Saf. p.mind (person-act.js) varsa yüz oradan gelir: şiddetli ruh hali, konuşma, vurgu, göz.
 * Yoksa (oyuncu elle oynatılıyorsa) p.face yeter: mood, from, k, mouth, vis, blink, brow, lookX/Y, pupil.
 */
export function faceState(p, extra = {}) {
  const f = p.face ?? {}, M = p.mind; let m;
  if (M) m = M.face; else { const A = MOOD[f.mood] ?? MOOD.normal, B = f.from ? MOOD[f.from] ?? MOOD.normal : A, k = f.from ? f.k ?? 1 : 1; m = A.map((v, i) => lerp(B[i], v, k)); if (f.brow) { const { raise, slant } = f.brow; m[2] = raise * 0.85 + Math.max(0, slant) * 0.85 - Math.max(0, -slant) * 0.70; m[3] = raise * 0.85 - Math.max(0, slant) * 0.40 + Math.max(0, -slant) * 0.18; } }
  const [smile, cheek, bIn, bOut, frown, lidU, lidL, jaw, wide, upper, press, pout, cant, nose, low, askew, askewBrow, blush] = m;
  // Ağız: konuşurken dudak biçimi sesten, köşeler ruh halinden gelir. Eylemin açtığı ağız (esneme, kahkaha, çiğneme) f.mouth'ta kalır.
  const say = M?.say, v = f.vis ?? { w: 0, t: 0, g: 0 }, o = say ? clamp(say.open * say.vol) : clamp(f.mouth ?? 0), on = say ? say.on : clamp((p.talk ?? 0) + o * 3), w = say ? say.wide : v.w ?? 0, t = say ? say.teeth : v.t ?? 0, g = say ? say.tongue : v.g ?? 0;
  const seal = say ? say.seal * on : clamp(1 - o * 9) * on * 0.55, fv = say ? say.fv * on : on * clamp(t * 1.6 - 0.7) * clamp(1 - o * 3.2), shut = 1 - 0.94 * Math.max(seal, 0.80 * fv), mood = 1 - 0.55 * on;
  // Gözler faltaşı gibi açıkken (wow, scared, surprise) kendiliğinden kırpma olmaz: yarı kapalı kapak sersem gösterir. Gözü bilerek kapatan eylemler kırpar.
  const own = f.blink ?? 0, forced = SHUT.has(p.act?.type) || (p.act && own > 0.5), stare = forced ? 0 : ss(0.12, 0.28, lidU), lids = forced ? own : M ? M.blink : own;
  const jw = Math.max(jaw * lerp(1, 0.45, on), o * 0.80 + 0.10 * on * o) * lerp(1, shut, on);
  // Yanak ağzı izler: köşeler kalkınca (gülüş) ve ağız yana gerilince (E, İ) elmacık kalkar, alt kapak sıkışır. Ruh halinin kendi yanağı bundan azsa bu geçerli olur.
  const thr = ss(0.55, 1, g * on * clamp((t - 0.3) * 5) * clamp(1.6 - o * 3)) * lerp(0.4, 1, ss(0.62, 0.9, say ? say.vol : 1)) /* TH ince ve kısa bir dokunuştur: yalnız tepe anında (yarım–bir kare) görünür, vurgusuz hecede (The) neredeyse hiç */ /* TH: dil dişlerin arasına çıkar; ona yer açmak için dişler ve dudaklar aralanır */, wd = clamp(wide * mood + w * on * (w < 0 ? 1.75 : 0.85), -1.15, 1.1), sm = smile * lerp(1, smile > 0 ? 0.62 : 0.80, on) - on * (0.14 + 0.42 * o * (1 - 0.6 * clamp(smile))), ck = Math.max(cheek * lerp(1, 0.7, on), 0.55 * Math.max(0, sm) + 0.22 * Math.max(0, wd) * on);
  return {
    jaw: clamp(Math.max(jw, 0.20 * thr)), wide: wd, smile: sm, cheek: ck, fold: softKnee(clamp((0.95 * Math.max(0, sm) + 0.25 * ck + 0.45 * clamp(jw) - 0.15) / 0.85)) /* dinlenen yüzde (hafif gülümseme dahil) kıvrım yok: ağız köşesinin yanında topak kalmaz */, thrust: thr, nose, askew: askew * lerp(1, 0.6, on), askewBrow, blush, cant, jawX: askew * 0.35 * (1 - on),
    upper: (upper * mood + 0.55 * t * on + 0.25 * o) * lerp(1, 1 - seal, on) + 0.25 * thr, lower: (0.40 * o + 0.45 * t * on * clamp(o * 3) + low * mood) * lerp(1, 1 - seal, on) + 0.35 * thr, fv, tongue: g * on, press: press * (1 - on) + 0.85 * seal, pout: pout * mood + 0.9 * on * Math.max(0, -w),
    browIn: bIn, browOut: bOut, frown, lidU: [lidU, lidU], lidL: clamp(Math.max(lidL, 0.55 * ck + Math.min(0, lidL)) + 0.08 * o, -0.4, 0.85), blink: [clamp(lids) * (1 - stare), clamp(lids) * (1 - stare)],
    gaze: [clamp((f.lookX ?? 0) + (M?.gaze[0] ?? 0), -1, 1) * 0.42, -clamp((f.lookY ?? 0) + (M?.gaze[1] ?? 0), -1, 1) * 0.30], conv: 0.025, pupil: f.pupil ?? 1, ...extra,
  };
}
