// Gerçekçi kasaba sokağı: "set": { "preset": "street", "seed": …, "time": …, "weather": … }. Karşıda dükkânlı evler ve aralarından geriye uzanan bir ara sokak
// (sonunda kilise kulesi, tepeler, gök), önünde kaldırım; oyuncular parke taşlı meydandadır, yol iki yana sürer. Parçalar: street-props.js · güvercin, damla,
// duman: street-life.js · ışık ve malzeme odanınkiyle aynıdır (interior-bake.js, interior-mat.js). Sözleşme: worlds.js.
import * as THREE from 'three';
import { mulberry32 } from 'vithree';
import { Kit, mat, clamp, lerp } from './interior-kit.js';
import { bakeLight } from './interior-bake.js';
import { roomMaterial, floorMirror, ROOM_NOISE } from './interior-mat.js';
import { assemble, roomLights, softwareGL, captureRoom, drawAtlas, HOME_TIMES } from './interior.js';
import { createPrecipitation } from './precipitation.js';
import * as F from './interior-furniture.js';
import * as P from './street-props.js';
import { roofMap, crewMap, droplets, dripList, splashList, brollyList, fountainList, smoke, pigeons } from './street-life.js';

const { tint, wood } = F, { KERB, ART } = P, RAD = Math.PI / 180;
const EDGE = -4.15, FRONT = -7.2, BACK = 17, SIDE = 17, NEAR = 5.6, X = 56; // kaldırımın kenarı; evlerin yüzü; kameranın arkasındaki sıra; meydanın yarı eni; meydanın dışında karşı sıranın yüzü; sokağın yarı boyu
// soft: oyuncuya düşen güneşin yumuşaklığı [beyaza yaklaşma, güç payı] (bkz. worlds.js): alçak turuncu güneş yüzde sert kenarlı turuncu bir leke bırakmasın.
// sun: [yükseklik°, sağdan öne sapma°, renk, güç] · zenith, low: gök renkleri · e: göğün ışığı · lit: yanan pencere payı · haze: uzaklık pusu · ratio: yönlü dolgunun oranı (bkz. worlds.js → fillKey) · side: yüz çekiminde ana ışığın yana inme payı (bkz. update) · key: pozlama hedefi; derzlerin ortalaması ölçümde de karedeki gibi göründüğünden beri (interior-mat.js, kaldırım taşı) %6,5 yüksektir: 1080 kare eski parlaklığındadır
const TIMES = {
  morning: { sun: [27, 40, '#ffd49a', 7.4], zenith: '#6a9ad2', low: '#f8dcb8', e: 1.75, lit: 0, key: 0.245, face: 0.63, fill: ['#fff0df', 0.4], ratio: 2.4, soft: [0.3, 0.8], haze: 0.011 },
  day: { sun: [44, 48, '#ffe6bc', 8.6], zenith: '#4a8ad2', low: '#dbe8ee', e: 1.8, lit: 0, key: 0.277, face: 0.67, fill: ['#fff4e6', 0.4], ratio: 2.0, soft: [0.15, 0.9], haze: 0.005 },
  evening: { sun: [13, 26, '#ffae6c', 5.8], zenith: '#6f88b8', low: '#ffcda0', e: 1.4, lit: 0.4, key: 0.170, face: 0.56, fill: ['#ffe6cf', 0.4], ratio: 3.0, side: 1, soft: [0.5, 0.58], haze: 0.010 },
  night: { sun: null, zenith: '#0c1a44', low: '#28447e', e: 0.17, lit: 0.55, key: 0.0905, face: 0.48, fill: ['#ffe4c8', 0.36], ratio: 3.4, haze: 0.006 },
};
const HOUR = { morning: 8, day: 1, evening: 6, night: 9 };

function skyDome({ T, wet, cold, sun, seed }) {
  const c = (h) => new THREE.Color(h), g = wet ? 0.92 : cold ? 0.8 : 0, m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uZ: { value: c(T.zenith) }, uL: { value: c(T.low) }, uSun: { value: new THREE.Vector3(...(sun ?? [0.3, 0.5, -0.8])).normalize() }, uSunC: { value: c(T.sun?.[2] ?? '#c8d4f0') }, uDull: { value: g }, uSnowy: { value: cold ? 1 : 0 }, uNight: { value: T.sun ? 0 : 1 }, uK: { value: T.e }, uSeed: { value: (seed % 37) + 0.3 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position * 300.0 + cameraPosition, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uZ, uL, uSun, uSunC; uniform float uDull, uNight, uK, uSeed, uTime, uSnowy; ${ROOM_NOISE}
      float cl(vec2 p) { return 0.55 * fbm2(p) + 0.30 * fbm2(p * 2.7 + 4.0) + 0.15 * fbm2(p * 7.1 + 9.0); }
      void main() { vec3 d = normalize(vD); float y = max(d.y, 0.0), s = max(dot(d, uSun), 0.0); vec3 k = mix(uL, uZ, pow(y, 0.55)); k += uSunC * (0.35 * pow(s, 12.0) + 0.12 * pow(s, 3.0)) * (1.0 - uNight) * (1.0 - uDull);
        vec2 p = d.xz / (y + 0.16) * 0.95 + uSeed + vec2(uTime * 0.006, 0.0); float n = cl(p), n2 = cl(p + uSun.xz * 0.16), a = smoothstep(0.47, 0.66, n) * smoothstep(0.02, 0.16, d.y); float sh = clamp(0.5 + (n - n2) * 5.0, 0.0, 1.0); vec3 c = mix(mix(uZ, uL, 0.55) * 0.80, mix(uL, uSunC, 0.7) * 1.12, sh); k = mix(k, c, a * (1.0 - 0.75 * uNight) * (1.0 - uDull));
        vec3 g = vec3(dot(mix(uZ, uL, 0.6), vec3(0.33))) * vec3(0.92, 0.98, 1.06) * (0.78 + 0.45 * n); k = mix(k, g, uDull);
        if (uNight > 0.0) { vec3 q = d * 90.0; float r = h31(floor(q)); k += step(0.994, r) * smoothstep(0.5, 0.1, length(fract(q) - 0.5)) * 1.1 * (1.0 - uDull) * (1.0 - a); }
        // Tepeler: çatıların ardında üç kat ufuk çizgisi, uzaklaştıkça göğe karışır
        float az = atan(d.x, -d.z); vec3 far0 = mix(mix(uL, uZ, 0.25), vec3(dot(uL, vec3(0.33))), uDull); for (int i = 0; i < 3; i++) { float fi = float(i), hx = az * (5.0 + fi * 3.0) + uSeed * 1.7 + fi * 11.0, hh = 0.120 - 0.034 * fi + (0.085 - 0.018 * fi) * (vn2(vec2(hx, fi)) - 0.35) + 0.010 * vn2(vec2(hx * 6.0, fi)) + 0.0035 * fi * vn2(vec2(hx * 46.0, 3.0)); float w = max(fwidth(d.y), 1e-4) * 1.2, in1 = smoothstep(hh + w, hh - w, d.y); vec3 g = mix(vec3(0.19, 0.27, 0.12), vec3(0.34, 0.37, 0.20), vn2(vec2(hx * 9.0, d.y * 120.0))) * (0.55 + 0.6 * vn2(vec2(hx * 30.0, d.y * 260.0))) * dot(uL, vec3(0.4)); g = mix(g, vec3(0.80, 0.86, 0.94) * dot(uL, vec3(0.33)), 0.75 * uSnowy); k = mix(k, mix(g * mix(vec3(1.0), uSunC, 0.5), far0, 0.74 - 0.22 * fi + 0.12 * uDull), in1); }
        gl_FragColor = vec4(k * uK * (uNight > 0.0 ? 5.0 : 1.0), 1.0); }` });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), m); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.noOutline = true; return mesh; // opakların en sonunda, en uzak derinlikte: pahalı gökyüzü yalnız açıkta kalan pikselde çizilir
}


/** Sokak dünyası (bkz. worlds.js). */
export function createStreet({ seed = 1, time = 'day', weather = null, quality = 'high', exposure = null, key, fill, outline = false } = {}, ctx) {
  time = { dawn: 'morning', dusk: 'evening' }[time] ?? time; const T = TIMES[time]; if (!T) throw new Error(`Set "street": unknown time "${time}" (known: ${HOME_TIMES.join(', ')})`);
  const { renderer, width = 1920, height = 1080 } = ctx, draft = quality === 'draft' || (quality === 'auto' && softwareGL(renderer)), wx = weather ? (typeof weather === 'object' ? weather : { type: weather }) : null, wet = wx?.type === 'rain', cold = wx?.type === 'snow', breeze = clamp(0.8 + (wx?.wind ?? 0) * 0.5 + (wet ? 0.4 : 0), 0, 2.2);
  const K = new Kit(seed + 400), acts = ctx.stage?.actors?.length ? ctx.stage.actors : [[-2, 0], [2, 0]], stand = acts.filter((p) => !(ctx.stage?.free ?? []).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02)), cams = ctx.stage?.cameras ?? [], on = T.lit > 0 || wet, lit = Math.max(T.lit, wet ? 0.28 : 0);
  const room = (x, z, r) => !stand.some(([a, b]) => Math.hypot(a - x, b - z) < r + 0.35), open = (x, z, r) => room(x, z, r + 0.8) && !cams.some(([a, b]) => Math.hypot(a - x, b - z) < r + 1.6); // oyuncudan ve kameradan uzak yer
  const x0 = clamp(Math.min(...acts.map((p) => p[0])), -6, 0), x1 = clamp(Math.max(...acts.map((p) => p[0])), 0, 6); // oyunun eni: ortası boş kalır
  const green = K.pick(['#6c9c42', '#7da544', '#5f9446']), side = K.chance(0.5) ? -1 : 1, lw = 4.0, lx = side * K.rnd(4.9, 5.7), signs = [], o = { on, lit, snow: cold, green };
  const outside = (mid, w, shop) => { signs.push([K.world(0, 0, 0)[0], Math.min(w - 0.5, 3.4) / 2]); const wx0 = K.world(0, 0, 0)[0]; K.at([0, KERB, 0], 0, () => { const C = { wood: '#8a5a38', dark: '#4a3020', accent: K.pick(P.PAINTS), fabric2: '#e2cfa6', metal: '#c8a868' }, eat = ['CAFÉ', 'TEA HOUSE', 'BAKERY'].includes(shop);
    if (eat && Math.abs(wx0) > 2.6 && Math.abs(wx0) < 14) K.at([Math.sign(wx0) * 0.7, 0, 1.3], 0, () => { F.table(K, C, { w: 0.85, d: 0.85, h: 0.90, round: true, name: 'the café table' }); for (const s of [-1, 1]) K.at([s * 0.98, 0, 0], -s * Math.PI / 2, () => F.chair(K, { ...C, wood: C.accent }, { color: '#7a4a2c', slim: true })); if (!cold && !wet) K.aside(() => { K.at([-0.15, 0.90, 0.05], 0, () => F.mug(K, C)); K.at([0.16, 0.90, -0.08], 0, () => F.vase(K, C, { h: 0.16 })); }); });
    else if (eat) K.at([(wx0 >= 0 ? -1 : 1) * 1.6, 0, 0.95], 0.3, () => P.sandwichBoard(K));
    else for (let i = 0; i < 4; i++) K.at([-w * 0.22 + i * 0.52 - 0.4, 0, 0.55 + 0.22 * (i % 2)], 0, () => { if (shop === 'GROCER') { K.box([0, 0, 0], [0.5, 0.36, 0.42], wood('#a87c4c'), { r: 0.01 }); K.at([0, 0.36, 0], 0, () => P.crate(K, i), 0.58); } else P.flowerPot(K, C, cold ? '#5a6a4a' : green); K.block([0, 0], [0.44, 0.44], 0.7, 'the shop display'); }); }); };
  const shops = K.shuffle(P.SHOPS); let si = 0; const near = (wx0) => (Math.abs(wx0) < 10 ? 2 : Math.abs(wx0) < 16 ? 1 : 0);
  K.group('back', () => { // karşı sıra: ara sokağın iki yanında; dükkânlar ortadan dışa doğru dizilir
    K.at([0, 0, FRONT], 0, () => { for (const [a, b] of [[-X, lx - lw / 2], [lx + lw / 2, X]]) P.row(K, a, b, { ...o, outside }, (mid, w, i) => { const n = near(mid), shop = n === 2 && (Math.abs(mid) < 9 || K.chance(0.6)) ? shops[si++ % shops.length] : null; return { near: n, shop, ...(Math.min(Math.abs(a - mid + w / 2), Math.abs(b - mid - w / 2)) < 0.1 && n ? { floors: 2 } : {}) }; }); });
    const L = 40; for (const s of [-1, 1]) K.at([lx + s * lw / 2, 0, FRONT - L / 2], -s * Math.PI / 2, () => P.row(K, -L / 2, L / 2, o, (mid) => ({ near: Math.abs(K.world(mid, 0, 0)[2]) < 14 ? 1 : 0, floors: mid * s < -L / 2 + 6 ? 3 : undefined })));
    K.at([lx, 0, FRONT - L], 0, () => P.row(K, -6, 6, o, () => ({ near: 0, floors: 2 }))); K.at([lx + side * 0.6, 0, FRONT - L - 8], 0, () => P.church(K));
    for (const [z, h] of [[-3.2, 4.0], [-9.5, 4.6]]) if (K.chance(0.8) && !wet && !cold) K.at([lx, 0, FRONT + z], 0, () => K.aside(() => P.washing(K, [-lw / 2, h, 0], [lw / 2, h - 0.15, 0.2]))); K.at([lx - side * (lw / 2 - 0.42), KERB, FRONT - 6.4], 0, () => P.planter(K, green, cold)); K.loose(() => { for (const z of [-8, -20]) K.at([lx + side * (lw / 2 - 0.3), 0, FRONT + z], 0, () => P.lampPost(K, 0, 0, on)); });
  });
  K.group('front', () => { const far = (a, b) => P.row(K, a, b, o, () => ({ near: 0 })); K.at([0, 0, BACK], Math.PI, () => P.row(K, -SIDE, SIDE, o, () => ({ near: 0 }))); K.at([-SIDE, 0, (NEAR + BACK) / 2], Math.PI / 2, () => far(-(BACK - NEAR) / 2, (BACK - NEAR) / 2)); K.at([SIDE, 0, (NEAR + BACK) / 2], -Math.PI / 2, () => far(-(BACK - NEAR) / 2, (BACK - NEAR) / 2)); });
  for (const s of [-1, 1]) K.group(s < 0 ? 'left' : 'right', () => { K.at([s * (SIDE + X) / 2, 0, NEAR], Math.PI, () => P.row(K, -(X - SIDE) / 2, (X - SIDE) / 2, o, () => ({ near: 0 }))); K.at([s * (X + 1), 0, (FRONT + NEAR) / 2], -s * Math.PI / 2, () => P.row(K, -8, 8, o, () => ({ near: 0, floors: 3 }))); });

  // Yer: parke taşı, bordür, kaldırım, ara sokak
  const st = draft ? 0.8 : 0.36, cob = '#c2b19a', slab = '#c9bda8', pave = (a, z, w, h, y, m, step) => K.panel({ o: [a, y, z], U: [1, 0, 0], V: [0, 0, -1], w, h, m, step, caster: false }); K.group('floor', () => { pave(-SIDE - 1, BACK, SIDE * 2 + 2, BACK - EDGE, 0, mat('paving', cob, { p: 1, rough: 0.72 }), st); K.isFine = true; for (const a of [-X - 1, SIDE]) pave(a, NEAR, X - SIDE + 1, NEAR - EDGE, 0, mat('paving', cob, { p: 1, rough: 0.72 }), 1.6); K.isFine = false; });
  K.group('core', () => { for (const [a, b, q] of [[-SIDE, lx - lw / 2 + 0.3, 1], [lx + lw / 2 - 0.3, SIDE, 1], [-X - 1, -SIDE, 4], [SIDE, X + 1, 4]]) { pave(a, EDGE - 0.2, b - a, EDGE - 0.2 - FRONT, KERB, mat('paving', slab, { rough: 0.72 }), st * 0.8 * q); const n = Math.round((b - a) / (1.1 * q)); for (let i = 0; i < n; i++) K.box([a + ((b - a) * (i + 0.5)) / n, -0.02, EDGE - 0.1], [(b - a) / n - 0.012, KERB + 0.022, 0.22], mat('paving', tint('#b9b0a1', K.rnd(0.92, 1.06)), { rough: 0.8 }), { r: 0.022, seg: 2, solid: false }); }
    pave(lx - lw / 2 + 0.3, EDGE + 0.02, lw - 0.6, EDGE - FRONT + 0.02, KERB + 0.003, mat('paving', cob, { p: 1, rough: 0.72 }), st); pave(lx - lw / 2, FRONT, lw, 40, KERB + 0.003, mat('paving', cob, { p: 1, rough: 0.72 }), 0.6); K.box([lx, -0.03, EDGE - 0.02], [lw - 0.6, KERB + 0.02, 0.12], mat('paving', '#aea595', { rough: 0.8 }), { r: 0.05, seg: 2, solid: false });
    pave(-SIDE, BACK, SIDE * 2, 2.4, KERB, mat('paving', slab), 1.2); for (const s of [-1, 1]) K.panel({ o: [s < 0 ? -X : SIDE - 1.6, KERB, NEAR], U: [1, 0, 0], V: [0, 0, -1], w: X - SIDE + 1.6, h: 1.4, m: mat('paving', slab), step: 1.6, caster: false }); });

  // Ön sıra: hiçbir şey konuşanların arkasında dikilmez; lamba ve ağaç, kameradan bakınca tabelanın önüne düşmez
  const zf = EDGE - 0.60, blocked = [[lx, lw / 2 + 0.2]], signHit = (x, r) => signs.some(([m, h]) => Math.abs(x * 1.19 - m) < h + r), taken = [];
  const spot = (from, dir, half, { sign = 0.12, z = zf } = {}) => { for (let x = from, k = 0; k < 60; k++, x += dir * 0.2) if (!blocked.some(([m, h]) => Math.abs(x - m) < h + half) && !taken.some(([m, h]) => Math.abs(x - m) < h + half + 0.15) && room(x, z, half + 0.3) && !(sign && Math.abs(x) < 10 && signHit(x, sign))) { taken.push([x, half]); return x; } return null; };
  K.group('core', () => {
    const C = {}, L0 = Math.min(-3.3, x0 - 1.5), R0 = Math.max(3.3, x1 + 1.5);
    for (const [from, dir] of [[L0, -1], [R0, 1]]) { const x = spot(from, dir, 0.22, { sign: 0.05 }); if (x != null) P.lampPost(K, x, zf + 0.14, on); }
    for (const [from, dir] of [[L0 - 1.2, -1], [R0 + 1.2, 1]]) { const x = spot(from, dir, 0.5, { sign: 0.1 }); if (x != null) P.tree(K, x, zf, { color: green, h: K.rnd(5.0, 5.8), n: cold ? 0 : draft ? 900 : 3800 }); }
    for (const [from, dir] of [[L0 - 0.4, -1], [R0 + 0.4, 1]]) { const x = spot(from, dir, 0.95, { sign: 0 }); if (x != null) K.at([x, KERB, zf - 0.14], 0, () => F.bench(K, C, { w: 1.7 })); }
    { const x = spot(-side * 6.5, -side, 1.0, { sign: 0, z: FRONT + 0.62 }); if (x != null && Math.abs(x) < 15) P.bicycle(K, C, x, FRONT + 0.62, K.chance(0.5) ? 0 : Math.PI); }
    for (const x of [-13.6, 13.6]) P.tree(K, x, zf, { color: green, h: K.rnd(5.0, 6.0), n: cold ? 0 : draft ? 500 : 1700 }); for (const x of [-12, 12, -20, 20, -30, 30]) P.lampPost(K, x, zf + 0.12, on); K.at([side * 10.8, KERB, zf], 0, () => P.postbox(K));
    for (const x of [-12.2, 12.2]) P.tree(K, x, 9.4, { color: green, y: 0.01, n: cold ? 0 : draft ? 400 : 1200 });
    // Meydanın iki yanı: çeşme, pazar tezgâhı ya da saksı kümesi
    const two = K.shuffle(['fountain', 'stall', 'planters']); [[-1, 0], [1, 1]].forEach(([s, i]) => { const what = two[i], r = what === 'planters' ? 1.2 : 1.9; for (let d = 9.2; d < 14.5; d += 0.6) { const z = [0.4, 2.2, -1.2, 4.0].find((q) => open(s * d, q, r)); if (z == null) continue; K.at([s * d, 0, z], what === 'stall' ? -s * 0.9 : 0, () => { if (what === 'fountain') P.fountain(K, cold); else if (what === 'stall') P.stall(K, on); else { for (const [a, b] of [[0, 0], [1.1, 0.5], [0.2, 1.2]]) K.at([a * s, 0, b], a, () => P.planter(K, green, cold)); } }); break; } });
    // Yerdeki ayrıntılar: rögar, ızgara, seksek, yapraklar
    const flat = (x, z, w, h, uv, ry = 0, p = 0) => K.at([x, 0.006, z], ry, () => K.loose(() => K.decal([0, 0, 0], [w, h], uv, { rx: -Math.PI / 2, rough: 0.7, p })), 1); flat(-side * K.rnd(2.2, 3.4), K.rnd(1.4, 2.4), 0.72, 0.72, ART.manhole, K.rnd(3), 2); for (const x of [-7.6, -side * 1.6, 8.2]) flat(x, EDGE + 0.32, 0.62, 0.42, ART.drain, 0, 2);
    if (K.chance(0.6) && !cold && !wet) { const x = side * Math.max(4.4, (side > 0 ? x1 : -x0) + 2.6); flat(x, 0.9, 3.0, 3.0, ART.hopscotch, side * 1.25); }
    if (!cold) K.aside(() => P.litter(K, [[-5.5, -3.4, 2.4, 26], [5.5, -3.4, 2.4, 26], [0, 0.5, 8, 34], [-9, 3, 3, 16], [9, 3, 3, 16]], (x, z) => Math.abs(z - EDGE) > 0.3, (x, z) => (z < EDGE ? KERB : 0)));
    if (K.chance(0.6) && !wet) K.aside(() => { const y = 4.35; P.bunting(K, [-9.5, y + 0.3, FRONT + 0.2], [-1.2, y, zf + 0.6], 0.42); P.bunting(K, [-1.2, y, zf + 0.6], [9.5, y + 0.3, FRONT + 0.2], 0.45); });
    if (!wet) K.aside(() => { const s = signs.filter(([m]) => Math.abs(m) < 9)[0]; if (s) K.at([s[0] + (K.chance(0.5) ? 0.9 : -0.9), 0.64, FRONT + 0.10], K.rnd(-0.5, 0.5), () => P.catSit(K)); });
  });

  const sunny = T.sun && !wet && !cold, sunSide = K.chance(0.5) ? -1 : 1, el = (sunny ? T.sun[0] : 55) * RAD, yaw = (sunny ? T.sun[1] : 60) * RAD, dir = [sunSide * Math.cos(el) * Math.cos(yaw), Math.sin(el), Math.cos(el) * Math.sin(yaw)], sc = sunny ? new THREE.Color(T.sun[2]).multiplyScalar(T.sun[3]).toArray() : null;
  // Kadraj dışındaki ağaçların gölgesi: meydanın ön köşelerine düşer, oyuncuların üstüne düşmez
  if (sunny && !draft) for (const [gx, gz, r] of [[-6.4, 2.6, 2.6], [6.2, 3.0, 2.3], [-1.5, 5.6, 2.2]]) { if (!room(gx, gz, r)) continue; const cy = 7, k = cy / dir[1], c = [gx + dir[0] * k, cy, gz + dir[2] * k], Q = [], I = []; K.fork(() => { for (let i = 0; i < 420; i++) { const h = 1 - (2 * i + 1) / 420, a = i * 2.39996, q = Math.sqrt(1 - h * h) * (0.35 + 0.65 * K.rnd()), p = [c[0] + Math.cos(a) * q * r, cy + h * 1.2, c[2] + Math.sin(a) * q * r], t = K.rnd(6.28), s = 0.13, b = Q.length / 3; for (const [u, v] of [[-1, 0], [0, 0.6], [1, 0], [0, -0.6]]) Q.push(p[0] + (Math.cos(t) * u - Math.sin(t) * v) * s, p[1] + K.rnd(-0.06, 0.06), p[2] + (Math.sin(t) * u + Math.cos(t) * v) * s); I.push(b, b + 1, b + 2, b, b + 2, b + 3); } }); K.casters.push([Q, I]); }
  const z0 = new THREE.Color(T.zenith), l0 = new THREE.Color(T.low), gray = wet ? 0.50 : cold ? 0.95 : 0, lum = (z0.r + z0.g + z0.b + l0.r + l0.g + l0.b) / 6, night = T.sun ? 1 : 5, sky = (x, y) => { const k = Math.pow(Math.max(0, y), 0.55), g = [0.92, 0.98, 1.06]; return y < -0.02 ? [0, 0, 0] : ['r', 'g', 'b'].map((c, i) => (gray ? lerp(lerp(l0[c], z0[c], k), lum * g[i] * (time === 'evening' ? [0.72, 0.92, 1.35][i] : 1), 0.85) * (gray + 0.25) * (time === 'evening' ? 0.45 : 1) : lerp(l0[c], z0[c], k)) * T.e * night); };
  const bake = bakeLight({ boxes: K.boxes, panels: K.panels, lamps: K.lamps, sun: sunny ? { dir, color: sc } : null, sky, skyKey: [T.zenith, T.low, T.e, !!T.sun, wet, cold, time], bounds: [-13, 0, FRONT - 12, 13, 9, 11], detail: draft ? 0.34 : 0.52, cell: draft ? 2.8 : 2.05, bounces: draft ? 2 : 3, dim: 0.012 });
  const mid = [0, 1.7, 1], mean = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]].map((n) => bake.at(...mid, ...n)).reduce((s, e) => s + (0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2]) / 5, 0);
  P.setClock(HOUR[time]); const dull = T.e * (wet ? (time === 'evening' ? 0.26 : 0.42) : cold ? 0.9 : 1), hz = wet || cold ? (time === 'evening' ? [0.66, 0.88, 1.3] : [0.92, 0.98, 1.06]).map((v) => lum * v) : [lerp(l0.r, z0.r, 0.25), lerp(l0.g, z0.g, 0.25), lerp(l0.b, z0.b, 0.25)];
  const scene = new THREE.Scene(), dome = skyDome({ T: { ...T, e: dull }, wet, cold, sun: sunny ? dir : null, seed }), atlas = drawAtlas(P.SIGNS, seed, P.ROWS), lights = roomLights({ scene, sun: sunny ? { color: T.sun[2], power: T.sun[3], dir } : null, draft, reach: 15, sunMap: 4096 });
  const { material, uniforms: U } = roomMaterial({ atlas, sun: sunny, box: [[-300, -300, -300], [300, 300, 300], [0, 0, 0]], mean, wet: wet ? 1 : 0, rain: wet ? 1 : 0, snow: cold ? clamp(wx.amount ?? 1, 0.3, 1) : 0, wind: breeze, zebra: [lx, EDGE + 0.45, 1.25, 7.5], haze: [...hz.map((v) => v * dull * (T.sun ? 0.9 : 4)), T.haze * (wet ? 3.2 : cold ? 4 : 1)] }); scene.add(dome); const guess = clamp((T.key * 2.4) / Math.max(mean, 1e-3), 0.05, 6), glow = T.sun ? 1.15 : 0.95; U.uGlow.value = glow / guess;
  const meshes = assemble({ K, scene, material, bake }), roofs = renderer && wx ? roofMap(renderer, [meshes.back, meshes.core], [-14, -13, 28, 20]) : null; for (const [i, k] of ['core', 'front', 'left', 'right', 'back', 'floor'].entries()) if (meshes[k]) meshes[k].renderOrder = 0.5 + i * 0.5; /* önden arkaya: oyuncular, ön sıra, evler, yer; örtülen piksel boyanmaz */ if (roofs) { U.uRoof.value = roofs.texture; U.uRoofB.value.copy(roofs.box); }
  const bulbs = K.lamps.filter((l) => l.p[1] > 3).sort((a, b) => Math.hypot(a.p[0], a.p[2]) - Math.hypot(b.p[0], b.p[2])); for (const l of on ? bulbs.slice(0, 2) : []) { const q = new THREE.PointLight(new THREE.Color(...l.color), l.power * 0.8, 0, 2); q.position.set(...l.p); scene.add(q); }
  // Kıpırdayanlar
  const lift = (x, z) => KERB * clamp((EDGE + 0.12 - z) / 0.24), life = [], R = mulberry32((seed * 31 + 7) >>> 0), pale = new THREE.Color().setScalar(clamp(mean * 1.5, 0.05, 2)), add = (m) => { scene.add(m); life.push(m); return m; }, heavy = wet ? clamp(wx.amount ?? 1, 0.2, 1.5) : 0;
  const crowd = renderer && wx && ['rain', 'snow'].includes(wx.type) && !draft ? crewMap(renderer, scene) : null, fall = wx && wx.type ? createPrecipitation({ kind: wx.type, seed, focus: cold ? 7 : 9, light: pale, wind: [90, clamp(0.3 + (wx.wind ?? 0), 0, 2)], roofs: roofs && [roofs, crowd ?? roofs], ...(cold && { size: [0.005, 0.017], sway: 0.34, aperture: 0.006 }), ...(draft && { count: cold ? 9000 : 6000 }) }) : null; if (fall) fall.userData.noOutline = true;
  if (wet && !draft) { const segs = K.drips.filter(([a, b]) => Math.max(Math.abs(a[0]), Math.abs(b[0])) < 14 && a[2] < 0 && a[2] > -9 && a[1] < 4), d = add(droplets([...dripList(segs, R, 4 + 3 * heavy), ...splashList([-9, -6, 9, 5], R, Math.round(620 * heavy), lift)], { light: pale, seed, gain: 1.25, opacity: 0.6, streak: 1 / 55 })); d.material.uniforms.uRoof.value = roofs.texture; d.material.uniforms.uRoofB.value = roofs.box; }
  const brollies = wet && !draft ? [0, 1, 2].map((i) => { const b = add(droplets(brollyList(mulberry32((seed * 13 + i * 7 + 3) >>> 0)), { light: pale, seed: seed + i, gain: 1.25, opacity: 0.6, streak: 1 / 55 })); b.userData.brolly = true; return b; }) : []; /* taşınan şemsiyelerin kenarından damlayan su (en çok üç şemsiye); yeri film verir: view.brollies = [[x, y, z, yarıçap], …] */
  for (const [kind, p] of K.moving) if (kind === 'fountain' && !draft) add(droplets(fountainList(p, R), { light: pale, seed, opacity: 0.55, streak: 1 / 40 })); if (!wet && !draft) { const S = K.moving.filter(([k, p]) => k === 'smoke' && Math.abs(p[0]) < 16).map(([, p]) => p).filter((_, i) => (i + seed) % 3 === 0).slice(0, 4); if (S.length) add(smoke(S, { light: pale.clone().multiplyScalar(0.9), wind: [0.5, 0.1] })); }
  let birds = null; if (!wet && !cold && T.sun && !draft) { const list = [[side * 3.4, -2.9], [-side * 3.6, -2.9], [side * 5.2, -1.6], [-side * 5.6, 0.6], [-side * 7.2, -2.4], [side * 7.6, -2.2], [side * 8, 1.6]].filter(([x, z]) => room(x, z, 1.3)); if (list.length > 1) { birds = pigeons({ spots: [list[0], list.at(-1)], seed, material, ground: lift, light: (g) => { bake.paint(g); } }); scene.add(birds); birds.update(0); } }
  const show = (v) => { for (const m of life) m.visible = v; if (birds) birds.visible = v; }; show(false); const drop = renderer ? captureRoom(renderer, scene, mid, 256) : () => {}; show(true); if (fall) scene.add(fall);
  const rt = renderer && !draft && wet ? floorMirror(renderer, meshes.floor, U, { width, height, scale: 0.34, strength: 0.95, hide: [fall, ...life].filter(Boolean) }) : null, kd = new THREE.Vector3(), ks = new THREE.Vector3();
  const out = (c) => ({ front: c.z > BACK - 1 || (c.z > NEAR && Math.abs(c.x) > SIDE - 0.5), left: c.z > NEAR - 0.3 && c.x < -SIDE, right: c.z > NEAR - 0.3 && c.x > SIDE, back: c.z < FRONT && Math.abs(c.x - lx) > lw / 2 });
  const wall = Array.from({ length: 25 }, (_, i) => ({ x: (i - 12) * 1.5, z: FRONT - 0.75, r: 0.95, h: 9, name: 'the house front' })).filter((q) => Math.abs(q.x - lx) > lw / 2 + 0.6);
  return {
    scene, sun: lights.key, origin: [0, 0], unit: 1, heightAt: lift, exposure, key: key ?? T.key * (wet ? (time === 'evening' ? 0.68 : 0.85) : 1), fill: fill ?? T.fill, face: fill ? null : T.face, soft: wet ? null : T.soft, fillKey: wet ? 1.25 : cold ? 1.35 : T.ratio, keyAmbient: true, ambKnee: time === 'night' ? 0.45 * T.face : 0, fillTint: time === 'night' && on && !fill ? ['#ffd29a', 0.4] : null /* gece dolgusu lambanın rengini taşır */, outline, weather: null, seed, near: 0.15, far: 700,
    obstacles: [...K.obstacles.map((q) => ({ ...q, gone: null })), ...wall], seats: K.seats.map((s) => ({ ...s, h: s.h - lift(s.x, s.z) })), surfaces: K.surfaces, crewLayers: [3, 4], looseKind: 'bench',
    placeSeat(s, parent) { const Q = new Kit(seed + 61); Q.at([s.x, lift(s.x, s.z), s.z], s.yaw, () => { if (s.kind === 'chair') F.chair(Q, { wood: '#7a4a2c' }, { h: s.h, slim: true }); else if (s.kind === 'stool') F.stoolTall(Q, { wood: '#8a5a38' }); else F.bench(Q, {}, { w: 1.3 }); }); const g = new THREE.Group(); g.name = `the ${s.kind}`; for (const q of Object.values(Q.geometries())) { bake.paint(q); const m = new THREE.Mesh(q, material); m.castShadow = m.receiveShadow = true; m.layers.enable(3); m.layers.enable(4); m.userData.noOutline = true; g.add(m); } parent.add(g); return g; },
    update(t, camera, view) {
      const v = out(camera.position), f = view.focus, E = view.exposure ?? guess; for (const k of Object.keys(v)) if (meshes[k]) meshes[k].visible = !v[k]; U.uTime.value = dome.material.uniforms.uTime.value = t; U.uGlow.value = glow / E;
      brollies.forEach((b, i) => { const q = view?.brollies?.[i]; b.visible = !!q; if (q) b.material.uniforms.uAt.value.set(q[0], q[1], q[2], q[3]); });
      for (const m of life) { m.material.uniforms.uTime.value = t; if (m.material.uniforms.uH) m.material.uniforms.uH.value = height; } birds?.update(t);
      if (fall) { const d = Math.hypot(camera.position.x - f[0], camera.position.z - f[2]); crowd?.update(f[0], f[2]); fall.update(t, camera, { amount: clamp(wx.amount ?? 0.8, 0, 1), near: d < 5.2 ? [d + 0.15, 0.35] : [d * 0.62, 0.6] }); }
      if (on && !T.sun && bulbs.length) {
        /* Gece ana ışığın yönü bütün kaynakların ağırlıklı toplamıdır (güç / uzaklık²): sokak lambaları ve vitrinlerin içindeki lambalar. Yalnız en yakın direk seçilirken
           aydınlık bir vitrinin önünde duran oyuncu ışığı yine uzaktaki direkten alıyordu, iki direğin ortasında da yön birden sıçrıyordu; toplam yürürken kesintisiz döner. */
        kd.set(0, 0, 0); for (const l of K.lamps) { const dx = l.p[0] - f[0], dy = Math.max(l.p[1] - 1.5, 0.2), dz = l.p[2] - f[2], d2 = dx * dx + dy * dy + dz * dz, w = l.power / Math.max(d2, 1) / Math.sqrt(d2); kd.x += dx * w; kd.y += dy * w; kd.z += dz * w; }
        const kh = Math.hypot(kd.x, kd.z); if (kh < 1e-6) kd.set(0, 1, -0.4); else { kd.multiplyScalar(1 / kh); kd.y = clamp(kd.y, 0.45, 1.6); } } else {
        kd.set(-dir[0] * 0.45, 1.5, 0.75).normalize();
        /* Yüz çekiminde (yakın, orta) ana ışık tepeden değil yandan gelir (TIMES.side; akşam: oyuncu evlerin gölgesindedir, tepeden gelen gök ışığı yüzü düz bırakır).
           Kaynak dünyada sabittir: güneşin karşısındaki aydınlık duvardan seken ışık. Kameraya göre açısı 34°–63° arasında tutulur (yüzün bir yanı hep aydınlık);
           kaynak tam arkadaysa eksene iner, kamera dönerken sıçramaz. Geniş çekimde hiçbir şey değişmez: ölçü başın kadrajdaki boyudur (%7'nin altında 0, %17'nin üstünde tam). */
        const cx = camera.position.x - f[0], cz = camera.position.z - f[2], dC = Math.hypot(cx, cz), q0 = clamp((0.25 / Math.max(1e-3, 2 * dC * Math.tan((camera.fov ?? 40) * RAD / 2)) - 0.07) / 0.1), near = (T.side ?? 0) * q0 * q0 * (3 - 2 * q0);
        if (near > 0 && dC > 1e-3) {
          const ac = Math.atan2(cx, cz), d0 = Math.atan2(-dir[0], 0.45) - ac, d = Math.atan2(Math.sin(d0), Math.cos(d0)), a = ac + (d < 0 ? -1 : 1) * clamp(Math.abs(d), 0.6, 1.1) * (1 - clamp((Math.abs(d) - 2.6) / 0.54));
          kd.lerp(ks.set(Math.sin(a) * 0.82, 0.57, Math.cos(a) * 0.82), near).normalize();
        }
      } kd.normalize();
      /* Gece yüzün yumuşak ana ışığı (yönlü dolgu) gerçek ana ışıkla aynı yandan gelir: en yakın sokak lambası. Yazılmazsa dolgu hep kameranın solundan gelir ve lamba
         sağdaysa ikisi birbirini siler (düz, çamurlu yüz). Yönü kameraya göre 34°–63° açıkta tutulur: yüzün bir yanı aydınlık kalır; kaynak tam arkadaysa eksene iner. */
      if (view.fillDir && on && !T.sun && bulbs.length) {
        const cx = camera.position.x - f[0], cz = camera.position.z - f[2];
        if (Math.hypot(kd.x, kd.z) > 1e-4 && Math.hypot(cx, cz) > 1e-3) { const ac = Math.atan2(cx, cz), d0 = Math.atan2(kd.x, kd.z) - ac, d = Math.atan2(Math.sin(d0), Math.cos(d0)), a = ac + (d < 0 ? -1 : 1) * clamp(Math.abs(d), 0.6, 1.1) * (1 - clamp((Math.abs(d) - 2.6) / 0.54)); view.fillDir.set(Math.sin(a) * 0.84, 0.54, Math.cos(a) * 0.84); }
      }
      const e = bake.at(clamp(f[0], -12, 12), 1.7, clamp(f[2], FRONT + 1, 10), kd.x, kd.y, kd.z), q = Math.max(...e, 1e-4); lights.key.color.setRGB(e[0] / q, e[1] / q, e[2] / q); lights.key.intensity = q * Math.PI * 0.6; lights.key.target.position.set(f[0], 0.9, f[2]); lights.key.position.copy(kd).multiplyScalar(11).add(lights.key.target.position); lights.key.target.updateMatrixWorld(); lights.key.updateMatrixWorld();
    },
    dispose() { drop(); rt?.dispose(); atlas.dispose(); roofs?.dispose(); crowd?.dispose(); }, stats: { ...bake.stats, mean, vertices: Object.values(meshes).reduce((s, m) => s + m.geometry.attributes.position.count, 0) }, bakeAt: bake.at,
  };
}
