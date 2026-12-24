// AFTER DARK — yağmurlu bir gece şehri: tohumdan üretilen, hiçbiri ötekine benzemeyen binalar tek çizim çağrısında,
// pencereler ve tabelalar gölgelendiricide, ıslak asfaltta uzayan yansımalar, pus içinde ışık konileri, yağmur ve şimşek.
// Hiçbir dış dosya yok; her şey kare numarasından türetilir. Şehrin parçaları vithree/kit içindeki city.js'tedir.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
    noise(0, SECONDS).connect(filt('highpass', 900)).connect(filt('lowpass', 7000)).connect(rg).connect(out);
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
    const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const cabin = new THREE.BoxGeometry(1.56, 0.5, 2.4);                                   // camlar: yukarı doğru daralan kabin
    { const p = cabin.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.86, p.getY(i), p.getZ(i) * 0.62); cabin.translate(0, 0.39, -0.25); cabin.computeVertexNormals(); }
    const wheel = (x, z) => new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).rotateZ(Math.PI / 2).translate(x, -0.31, z);
    const carGeo = mergeGeometries([tint(box(1.78, 0.5, 4.3, 0, -0.1, 0), [1, 1, 1]), tint(cabin, [0.1, 0.11, 0.14]), tint(box(1.3, 0.04, 1.44, 0, 0.65, -0.25), [1, 1, 1]),
      ...[[-0.8, 1.35], [0.8, 1.35], [-0.8, -1.35], [0.8, -1.35]].map(([x, z]) => tint(wheel(x, z), [0.03, 0.03, 0.03]))]);
    const bodyMesh = new THREE.InstancedMesh(carGeo, new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.7, vertexColors: true }), CARS);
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
      if (!c.alongZ || c.off !== -1.5) return;
      for (let k = 0; k <= CUT_OUT - CUT_IN; k += 0.1) { const rel = mod(c.phase * LZ + c.dir * c.speed * (CUT_IN + k), LZ) + Z0 * CELL - lowZ(k); if (rel > -9 && rel < 14) { hidden.add(i); break; } }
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
