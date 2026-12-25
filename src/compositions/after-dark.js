// AFTER DARK — yağmurlu bir gece şehri: tohumdan üretilen, hiçbiri ötekine benzemeyen binalar tek çizim çağrısında,
// pencereler ve tabelalar gölgelendiricide, ıslak asfaltta uzayan yansımalar, pus içinde ışık konileri, yağmur ve şimşek.
// Hiçbir dış dosya yok; her şey kare numarasından türetilir. Şehrin parçaları vithree/kit içindeki city.js'tedir.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, autoScore, createCity, createRain, createLightCones, createStormSky, createLightning, lightningFlash, CITY_FX_LAYER } from 'vithree/kit';

const FPS = 30, SECONDS = 27.5;
const FLIGHT = 21.5;                         // uçuşun süresi; araya giren sokak planı uçuşu durdurur
const CUT_IN = 15, CUT_OUT = 21;             // sokak seviyesindeki plan (saniye)
const STRIKE_1 = 17.6, STRIKE_2 = 25.0;      // şimşekler (saniye)
const CELL = 30, X0 = -14, X1 = 14, Z0 = -42, Z1 = 5;
const DENSITY = 0.002, FOG = '#2b2342';

const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export default defineComposition({
  id: 'after-dark', width: 1920, height: 1080, fps: FPS, bpm: 96, durationInFrames: Math.round(FPS * SECONDS),

  audio(ctx) {
    const band = createBand(ctx);
    autoScore(band, { style: 'upbeat', bpm: 96, duration: SECONDS, level: 0.5 });
    // Yağmur: süzülmüş gürültü. Gök gürültüsü: şimşekten biraz sonra gelen, kalınlaşarak sönen bir uğultu.
    const R = mulberry32(31), buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    const noise = (t, dur, off = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(t, off); s.stop(t + dur); return s; };
    const filt = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const out = band.buses.master;
    const rg = ctx.createGain(); rg.gain.setValueAtTime(0, 0); rg.gain.linearRampToValueAtTime(0.07, 1.5); rg.gain.setValueAtTime(0.07, CUT_IN - 0.05);
    rg.gain.linearRampToValueAtTime(0.16, CUT_IN + 0.05); rg.gain.setValueAtTime(0.16, CUT_OUT - 0.05); rg.gain.linearRampToValueAtTime(0.07, CUT_OUT + 0.05);   // sokakta yağmur yakın
    rg.gain.setValueAtTime(0.07, SECONDS - 1.5); rg.gain.linearRampToValueAtTime(0, SECONDS);
    noise(0, SECONDS).connect(filt('highpass', 900)).connect(filt('lowpass', 2600, 0.5)).connect(rg).connect(out);
    for (const [t, level] of [[STRIKE_1 + 0.5, 0.55], [STRIKE_2 + 1.3, 0.32]]) {
      const g = ctx.createGain(), lp = filt('lowpass', 420, 0.5);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.06); g.gain.exponentialRampToValueAtTime(level * 0.35, t + 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + 4.5);
      lp.frequency.setValueAtTime(520, t); lp.frequency.exponentialRampToValueAtTime(70, t + 3.5);
      noise(t, 4.6, 1.3).connect(lp).connect(g).connect(out);
    }
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.65, threshold: 1.0 } });
    renderer.toneMappingExposure = 0.8;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(FOG, DENSITY);
    scene.add(new THREE.HemisphereLight('#3a4a8a', '#1a1020', 0.55));
    const moon = new THREE.DirectionalLight('#8fa8ff', 0.35);
    moon.position.set(-0.5, 0.8, 0.4);
    const bolt = new THREE.DirectionalLight('#c4d4ff', 0);                                // şimşeğin ışığı
    scene.add(moon, bolt);

    // ── Şehir, gökyüzü, yağmur ──
    const sky = createStormSky();
    const city = createCity({ seed: 5, cols: [X0, X1], rows: [Z0, Z1], cell: CELL, width, height, fog: FOG, density: DENSITY, span: SECONDS });
    const lampGrid = { cell: CELL, x: city.grid.lampX, z: city.grid.lampZ, y: city.grid.lampY };
    const rain = createRain({ height, density: DENSITY, lamps: lampGrid });
    const rainFar = createRain({ count: 9000, box: [320, 200, 320], length: 5, width: 0.09, opacity: 0.3, height, density: DENSITY * 0.5, seed: 23 });   // havadan bakınca görünen perde
    const strike1 = createLightning({ seed: 3, from: [40, 520, -1640], to: [-14, 0, -1560], width: 5 });
    const strike2 = createLightning({ seed: 12, from: [-260, 560, -1820], to: [-170, 0, -1700], width: 6, branches: 7 });
    scene.add(sky, city.group, rain, rainFar, strike1, strike2);
    const B = city.buildings;

    // ── Trafik: her araç bir gövde, iki far, iki stop lambası; konum yalnızca zamana bağlı ──
    const CARS = 900, LZ = (Z1 - Z0) * CELL, LX = (X1 - X0) * CELL, O = new THREE.Object3D();
    const cars = Array.from({ length: CARS }, (_, i) => {
      const alongZ = hash(i, 1) < 0.68, lane = hash(i, 2) < 0.5 ? 1.5 : 3.6, dir = hash(i, 3) < 0.5 ? 1 : -1;
      const main = alongZ && hash(i, 4) < 0.22;                                    // ana cadde daha kalabalık
      const street = main ? 0 : Math.round((alongZ ? X0 + hash(i, 5) * (X1 - X0) : Z0 + hash(i, 5) * (Z1 - Z0)));
      return { alongZ, off: street * CELL + lane * dir, dir, speed: 9 + 9 * hash(i, 6), phase: hash(i, 7) };
    });
    // Aynı şeritteki araçlar aynı hızda, sırayla gider: hiçbiri ötekinin içinden geçmez.
    const lanes = new Map(); cars.forEach((c) => { const k = `${c.alongZ}/${c.off}`; if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(c); });
    for (const q of lanes.values()) { q.sort((a, b) => a.phase - b.phase); const p0 = q[0].phase, v = q[0].speed; q.forEach((c, i) => { c.speed = v; c.phase = p0 + (i + 0.45 * c.phase) / q.length; }); }
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    // Gövde kesit kesit örülür: her durakta [z, alt, üst, yarı en]; kesit yuvarlatılmış bir kutudur. pinch: üst kenar içeri yatar.
    const loft = (st, pinch, c) => {
      const ring = [[-1, 0.12], [-1, 0.62], [-0.965, 0.84], [-0.86, 0.97], [-0.5, 1], [0.5, 1], [0.86, 0.97], [0.965, 0.84], [1, 0.62], [1, 0.12], [0.9, 0], [-0.9, 0]], M = ring.length, pos = [], idx = [];
      st.forEach(([z, lo, hi, w]) => ring.forEach(([u, v]) => pos.push(u * w * (1 - pinch * v), lo + (hi - lo) * v, z)));
      for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < M; k++) { const p = i * M + k, q = i * M + (k + 1) % M; idx.push(p, p + M, q, q, p + M, q + M); }
      for (const e of [0, st.length - 1]) for (let k = 1; k < M - 1; k++) idx.push(e * M, e * M + (e ? k + 1 : k), e * M + (e ? k : k + 1));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return tint(g, c);
    };
    const hull = loft([[-2.17, -0.28, 0.1, 0.74], [-2.08, -0.36, 0.2, 0.84], [-1.5, -0.4, 0.23, 0.9], [-0.6, -0.42, 0.2, 0.91], [0.7, -0.42, 0.19, 0.91], [1.45, -0.4, 0.14, 0.9], [1.95, -0.38, 0.05, 0.85], [2.15, -0.3, -0.04, 0.75]], 0.05, [1, 1, 1]);
    const glass = loft([[-1.75, 0.17, 0.2, 0.72], [-1.05, 0.17, 0.6, 0.76], [-0.3, 0.17, 0.66, 0.78], [0.25, 0.17, 0.62, 0.78], [1.05, 0.13, 0.17, 0.72]], 0.17, [0.05, 0.055, 0.07]);
    const roof = loft([[-1.1, 0.58, 0.625, 0.6], [-0.3, 0.63, 0.69, 0.63], [0.3, 0.58, 0.645, 0.62]], 0.03, [1, 1, 1]);
    const pillar = (x, z0, y0, z1, y1) => { const g = new THREE.BoxGeometry(0.05, Math.hypot(z1 - z0, y1 - y0), 0.07); g.rotateX(Math.atan2(z1 - z0, y1 - y0)); g.applyMatrix4(new THREE.Matrix4().makeShear(-Math.sign(x) * 0.16, 0, 0, 0, 0, 0)); return tint(g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2), [0.7, 0.7, 0.7]); };
    const wheels = [[-0.83, 1.32], [0.83, 1.32], [-0.83, -1.32], [0.83, -1.32]].flatMap(([x, z]) => [
      tint(new THREE.CylinderGeometry(0.41, 0.41, 0.12, 16).rotateZ(Math.PI / 2).translate(x * 1.03, -0.27, z), [0.012, 0.012, 0.012]),   // davlumbazın karanlığı
      tint(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16).rotateZ(Math.PI / 2).translate(x, -0.32, z), [0.03, 0.03, 0.03]), tint(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 7).rotateZ(Math.PI / 2).translate(x, -0.32, z), [0.75, 0.75, 0.78])]);
    const carGeo = mergeGeometries([hull, glass, roof, ...[-1, 1].flatMap((s) => [pillar(s * 0.65, 0.98, 0.17, 0.27, 0.63), pillar(s * 0.63, -1.7, 0.2, -1.05, 0.6), pillar(s * 0.705, -0.35, 0.17, -0.35, 0.65), tint(box(0.16, 0.1, 0.1, s * 0.95, 0.27, 0.62), [0.8, 0.8, 0.8])]),
      tint(box(1.05, 0.13, 0.06, 0, -0.17, 2.13), [0.05, 0.05, 0.05]), tint(box(1.5, 0.12, 0.1, 0, -0.32, 2.08), [0.06, 0.06, 0.06]), tint(box(0.46, 0.11, 0.03, 0, -0.1, -2.18), [2.2, 2.2, 2.1]), tint(box(1.5, 0.14, 0.1, 0, -0.3, -2.1), [0.06, 0.06, 0.06]), ...wheels].map((g) => (g.index ? g : mergeVertices(g))));
    // Boya ve cam geceyi yansıtır: ufkun sokak ışığı, tepeden kayan lamba şeridi, sıyıran açıda parlayan kenar.
    const carMat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.7, vertexColors: true });
    carMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 cv = normalize(vViewPosition), cn = normalize(vNormal), cr = inverseTransformDirection(reflect(-cv, cn), viewMatrix); float fr = 0.06 + 0.94 * pow(1.0 - max(dot(cv, cn), 0.0), 4.0), shine = smoothstep(0.02, 0.06, max(vColor.r, vColor.b));
          vec3 ce = mix(vec3(0.30, 0.17, 0.15), vec3(0.02, 0.02, 0.05), smoothstep(-0.05, 0.45, cr.y)) * smoothstep(-0.5, 0.0, cr.y) + vec3(1.0, 0.62, 0.32) * 1.3 * exp(-pow((cr.y - 0.62) / 0.07, 2.0)) + vec3(0.75, 0.55, 0.9) * 0.4 * exp(-pow((cr.y - 0.14) / 0.05, 2.0)) * step(0.35, abs(cr.x));
          totalEmissiveRadiance += ce * (fr * 0.9 + 0.09 * smoothstep(0.0, 0.4, vColor.r)) * shine; }`);
    };
    const bodyMesh = new THREE.InstancedMesh(carGeo, carMat, CARS);
    const headMesh = new THREE.InstancedMesh(mergeGeometries([box(0.34, 0.11, 0.06, -0.6, 0, 0), box(0.34, 0.11, 0.06, 0.6, 0, 0)]), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.2, 6.6) }), CARS);
    const tailMesh = new THREE.InstancedMesh(mergeGeometries([box(0.42, 0.1, 0.06, -0.6, 0, 0), box(0.42, 0.1, 0.06, 0.6, 0, 0), box(1.5, 0.03, 0.06, 0, 0, 0)]), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.2, 0.1) }), CARS);
    const paint = ['#0b0c11', '#15171d', '#2a2d35', '#3a0d10', '#0c1a33', '#4a4d55', '#101510', '#55501a'];
    cars.forEach((c, i) => bodyMesh.setColorAt(i, new THREE.Color(paint[Math.floor(hash(i, 8) * paint.length)])));
    bodyMesh.frustumCulled = headMesh.frustumCulled = tailMesh.frustumCulled = false;
    const beams = createLightCones([], { count: CARS, density: DENSITY, far: 220 });               // farların pus içindeki hüzmesi
    scene.add(bodyMesh, headMesh, tailMesh, beams);
    const mod = (a, n) => ((a % n) + n) % n;
    const traffic = (t, hide) => {
      cars.forEach((c, i) => {
        const L = c.alongZ ? LZ : LX, s = mod(c.phase * L + c.dir * c.speed * t, L) + (c.alongZ ? Z0 : X0) * CELL;
        const x = c.alongZ ? c.off : s, z = c.alongZ ? s : c.off;
        const on = hide?.has(i) ? 0 : 1;
        O.rotation.set(0, c.alongZ ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2), 0); O.scale.setScalar(on);
        O.position.set(x, 0.65, z); O.updateMatrix(); bodyMesh.setMatrixAt(i, O.matrix);
        const dx = c.alongZ ? 0 : c.dir, dz = c.alongZ ? c.dir : 0;
        O.position.set(x + dx * 2.16, 0.62, z + dz * 2.16); O.updateMatrix(); headMesh.setMatrixAt(i, O.matrix);
        O.position.set(x - dx * 2.16, 0.74, z - dz * 2.16); O.updateMatrix(); tailMesh.setMatrixAt(i, O.matrix);
        beams.setCone(i, { position: [x + dx * 1.6, 0.66, z + dz * 1.6], direction: [dx, -0.035, dz], length: 15, radius: 3.4, flat: 0.3, color: '#fff0d2', intensity: 0.45 * on });
      });
      O.rotation.set(0, 0, 0);
      bodyMesh.instanceMatrix.needsUpdate = headMesh.instanceMatrix.needsUpdate = tailMesh.instanceMatrix.needsUpdate = true;
    };

    // ── Projektörler: ana caddeye yakın üç yüksek çatıdan bulutları tarayan hüzmeler ──
    const roofs = B.filter((b) => b.h > 90 && Math.abs(b.x) > 40 && Math.abs(b.x) < 260 && b.z < -300 && b.z > -1100).sort((a, b) => b.h - a.h).filter((b, i) => i % 5 === 0).slice(0, 4);
    const search = createLightCones([], { count: roofs.length, density: DENSITY * 0.4 });
    scene.add(search);
    const sweep = (t) => roofs.forEach((b, i) => {
      const yaw = i * 2.1 + Math.sin(t * 0.32 + i * 1.7) * 1.1, tilt = 0.42 + 0.12 * Math.sin(t * 0.21 + i);
      search.setCone(i, { position: [b.x, b.h + 2, b.z], direction: [Math.cos(yaw) * Math.sin(tilt), Math.cos(tilt), Math.sin(yaw) * Math.sin(tilt)], length: 520, radius: 15, color: '#cfe0ff', intensity: 0.7 });
    });

    // ── Kameralar: şehrin üstünden ana caddeye dalış, kanyonda alçak uçuş, sonda yükseliş; arada asfalt seviyesinde bir plan ──
    const fly = new THREE.PerspectiveCamera(46, aspect, 0.5, 9000), low = new THREE.PerspectiveCamera(54, aspect, 0.1, 9000);
    fly.layers.enable(CITY_FX_LAYER); low.layers.enable(CITY_FX_LAYER);
    const path = new THREE.CatmullRomCurve3([[70, 250, 360], [24, 200, 210], [2, 135, 70], [0, 52, -90], [-1.2, 11, -250], [1.2, 6.5, -400], [-0.6, 7.5, -540], [0, 16, -670], [0, 70, -800], [0, 190, -930]].map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
    const P = new THREE.Vector3(), T = new THREE.Vector3();

    // Sahnenin tamamı zamandan türetilir; üç plan aynı sahneyi farklı kameralarla çeker.
    const world = (t, cam) => {
      const e1 = lightningFlash(t - STRIKE_1), e2 = lightningFlash(t - STRIKE_2), flash = Math.max(e1, e2 * 0.7);
      strike1.strike(t - STRIKE_1); strike2.strike(t - STRIKE_2);
      bolt.intensity = flash * 7; bolt.position.set(e2 > e1 ? -0.4 : 0.15, 0.7, -1);
      traffic(t, cam === low ? hidden : null); sweep(t);
      city.update(t, { flash });
      rain.update(t, { flash }); rainFar.update(t, { flash });
      beams.update(t); search.update(t);
      sky.update(t, { flash, dir: e2 > e1 ? [-170 - cam.position.x, 300, -1700 - cam.position.z] : [0, 300, -1000] });
      stage.fx.flash = flash * 0.05;
    };
    const flight = (cam, tau) => {
      const u = tau / FLIGHT, s = clamp(u * u * (3 - 2 * u) * 0.45 + u * 0.55, 0, 1);
      path.getPointAt(s, P); path.getPointAt(Math.min(1, s + 0.075), T);
      cam.position.copy(P);
      T.y -= 10 * (1 - smoothstep(0.25, 0.45, u)) + 70 * smoothstep(0.8, 1, u);   // başta şehre, sonda ufka bak
      cam.lookAt(T);
      cam.rotateZ(Math.sin(u * Math.PI * 2.4) * 0.05);
    };
    stage.add({ scene, camera: fly, update({ globalFrame: f }) { const t = f / FPS; flight(fly, t); world(t, fly); } }, { from: 0, duration: FPS * CUT_IN });
    // Sokak planında kameranın yanından geçip kadrajı karartacak araçlar (arkadan gelen iç şerit) o plan boyunca gizlenir.
    const Z_LOW = -478, lowZ = (k) => Z_LOW - 1.5 * k;
    const hidden = new Set();
    cars.forEach((c, i) => {
      if (!c.alongZ || Math.abs(c.off) !== 1.5) return;
      const near = c.off < 0 ? [-9, 14] : [-3.4, 3.4];                                  // karşıdan gelen, ancak kameranın dibinden geçecekse gizlenir
      for (let k = 0; k <= CUT_OUT - CUT_IN; k += 0.1) { const rel = mod(c.phase * LZ + c.dir * c.speed * (CUT_IN + k), LZ) + Z0 * CELL - lowZ(k); if (rel > near[0] && rel < near[1]) { hidden.add(i); break; } }
    });
    stage.add({ scene, camera: low, update({ globalFrame: f }) {
      const t = f / FPS, k = t - CUT_IN;                                          // asfaltın hemen üstünde, şeritlerin arasında yavaş bir kaydırma
      low.position.set(0.25 + 0.1 * Math.sin(k * 0.7), 0.42 + 0.03 * k, lowZ(k));
      low.lookAt(0.6, 3.4 + 0.25 * k, lowZ(k) - 30);
      world(t, low);
    } }, { from: FPS * CUT_IN, duration: FPS * (CUT_OUT - CUT_IN) });
    stage.add({ scene, camera: fly, update({ globalFrame: f }) { const t = f / FPS; flight(fly, t - (CUT_OUT - CUT_IN)); world(t, fly); } }, { from: FPS * CUT_OUT, duration: FPS * (SECONDS - CUT_OUT) });

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('AFTER DARK', { font: '900 200px Inter', size: 0.2, letterSpacing: 0.34, ...hud }));
    const sub = overlay.add(textPlane(`${B.length.toLocaleString('en-US')} buildings · no two alike · no assets`, { font: '700 80px Inter', size: 0.05, letterSpacing: 0.18, ...hud }));
    title.position.y = 0.3; sub.position.y = 0.12;

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(18, 48, f) * (1 - smoothstep(115, 145, f));
        sub.material.opacity = smoothstep(40, 70, f) * (1 - smoothstep(115, 145, f)) * 0.85;
        stage.fx.aberration = 0.0009; stage.fx.vignette = 0.6; stage.fx.grain = 0.014; stage.fx.bloom = 0.3;
        stage.fx.fade = Math.min(1, f / 30) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
    };
  },
});
