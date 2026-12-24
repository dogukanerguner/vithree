// AMBER LIGHT — uydurma bir parfümün makro reklam çekimi: buğulu camda süzülen damlalar, pahlı camın ve fırçalanmış kapağın
// üstünden geçen şerit ışık, ıslak zemine düşen damlanın donup çevresinde dönülen tacı ve adın göründüğü temiz kahraman karesi.
// Hiçbir dış dosya yok: softbox ortamı, cam, sıvı, damlalar ve sıçrama vithree/kit içindeki lightstage.js'ten gelir; her şey kare
// numarasından türetilir. Ölçü birimi metredir (şişe 11 cm).
import * as THREE from 'three';
import cinzel from '@fontsource/cinzel/files/cinzel-latin-500-normal.woff?url';
import cormorant from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, lerp, mulberry32, Easing } from 'vithree';
import {
  createBand, createLightStage, createVessel, createDroplets, createBubbles, createSplash, createMotes, filmGrade, lensBlur,
  glassMaterial, metalMaterial, foilLabel,
} from 'vithree/kit';

const FPS = 30, CUT1 = 114, CUT2 = 216, CUT3 = 357, END = 495;   // çekim sınırları (kare): buğu → kapak → sıçrama → kahraman
const SPLASH = [-0.016, 0.088];                                    // damlanın düştüğü yer (x, z): şişenin önünde
const IMPACT = CUT2 + 22;                                          // damlanın zemine değdiği kare
const ease = Easing.inOutCubic;

// Sıçramanın zamanı (ms, çarpmaya göre): düşüş ağır çekimde, taç tepedeyken neredeyse durur, sonra çözülür.
const TAU_KEYS = [[0, -19], [22, 0], [40, 19], [52, 25.5], [104, 30.5], [116, 41], [141, 104]];
function tauAt(local) {
  // Parçalı doğrusal eğri, ±3 karelik pencereyle yumuşatılır: hız kesintisiz değişir, yine de yalnız kare numarasına bağlıdır.
  const lin = (x) => { let i = 0; while (i < TAU_KEYS.length - 2 && x > TAU_KEYS[i + 1][0]) i++; const [a, va] = TAU_KEYS[i], [b, vb] = TAU_KEYS[i + 1]; return va + (vb - va) * clamp((x - a) / (b - a)); };
  let s = 0;
  for (let k = -3; k <= 3; k++) s += lin(local + k);
  return s / 7 / 1000;
}

// Tırtıllı bilezik: yarıçapı açıyla dalgalanan kısa bir halka.
function knurled(r0, depth, ridges, y0, y1) {
  const M = ridges * 6, rows = [[y0, -0.0006], [y0 + 0.0005, 0], [y1 - 0.0005, 0], [y1, -0.0006]], pos = [], uv = [], idx = [];
  rows.forEach(([y, inset], j) => {
    for (let i = 0; i <= M; i++) {
      const th = (i / M) * Math.PI * 2, tri = Math.abs(((i / 6) % 1) - 0.5) * 2, r = r0 + inset + depth * (1 - tri) * (inset ? 0.3 : 1);
      pos.push(Math.cos(th) * r, y, Math.sin(th) * r); uv.push(i / M, j / 3);
    }
    if (j) for (let i = 0; i < M; i++) { const a = (j - 1) * (M + 1) + i, b = a + M + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export default defineComposition({
  id: 'amber-light', width: 1920, height: 1080, fps: FPS, bpm: 60, durationInFrames: END,

  audio(ctx) {
    const band = createBand(ctx, { seed: 77, reverb: 0.62 }), T = END / FPS, t3 = CUT3 / FPS, hit = IMPACT / FPS;
    // Uzun, koyu akorlar: re minör → si bemol → kahraman karesinde fa majöre açılır.
    band.pad(0, [38, 50, 57, 60, 64], CUT2 / FPS - 0.3, 0.05, 900);
    band.pad(CUT2 / FPS - 0.2, [34, 46, 53, 57, 62], (CUT3 - CUT2) / FPS - 0.2, 0.045, 700);
    band.pad(t3 - 0.1, [41, 53, 57, 60, 64, 69], T - t3 - 0.9, 0.06, 2200);
    // Alt ses: alçak bir sinüs, sıçramaya doğru kabarır.
    const sub = ctx.createOscillator(), sg = ctx.createGain(); sub.type = 'sine'; sub.frequency.value = 36.7;
    sg.gain.setValueAtTime(0.0001, 0); sg.gain.linearRampToValueAtTime(0.16, 2); sg.gain.linearRampToValueAtTime(0.3, hit); sg.gain.linearRampToValueAtTime(0.1, t3 + 1); sg.gain.linearRampToValueAtTime(0.0001, T - 0.2);
    sub.connect(sg).connect(band.buses.master); sub.start(0); sub.stop(T);
    // Damlalar: seyrek, yüksek çanlar.
    const r = mulberry32(19), scale = [74, 77, 81, 84, 86, 89];
    for (let t = 0.5; t < CUT1 / FPS - 0.2; t += 0.32 + 0.5 * r()) band.bell(t, scale[Math.floor(r() * scale.length)], 0.22 + 0.2 * r());
    for (let t = CUT1 / FPS + 0.3; t < CUT2 / FPS - 0.4; t += 0.7 + 0.6 * r()) band.bell(t, scale[Math.floor(r() * 4)] - 12, 0.3);
    band.sfx.whoosh(CUT1 / FPS + 0.5, CUT1 / FPS + 2.3, 0.1, 500, 3800);                  // şerit ışık kapağın üstünden geçer
    // Sıçrama: düşen damlanın ıslığı, çarpma, donan anın uzun yankısı, çözülürken geri dönen hava.
    band.sfx.slide(hit - 0.55, hit, 1500, 420, 0.05);
    band.sfx.impact(hit, 0.85); band.sfx.pop(hit, 520, 1.2); band.sfx.pop(hit + 0.07, 880, 0.6);
    band.bell(hit + 0.02, 62, 0.9); band.bell(hit + 0.5, 69, 0.4); band.bell(hit + 1.4, 74, 0.3); band.bell(hit + 2.2, 77, 0.22);
    band.sfx.whoosh(t3 - 1.5, t3 - 0.1, 0.16, 300, 5200);
    // Ad: parıltı ve kapanış akoru.
    band.sfx.sparkle(t3 + 1.3, 9, 1.1);
    [65, 69, 72, 76].forEach((m, i) => band.bell(t3 + 1.2 + i * 0.16, m, 0.55));
    band.bell(T - 1.9, 77, 0.4);
  },

  async setup({ renderer, width, height }) {
    await loadFont('Cinzel', cinzel, { weight: '500' });
    await loadFont('Cormorant Garamond', cormorant, { weight: '500', style: 'italic' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.22, radius: 0.7, threshold: 1.0 } });
    renderer.toneMappingExposure = 1.0;
    const lens = lensBlur(stage, { taps: 128 });
    const grade = filmGrade(stage, { contrast: 1.08, saturation: 1.04, shadows: '#eef2ff', highlights: '#fff6ea', rolloff: [0.8, 2.1] });

    const studio = createLightStage({
      renderer, width, height, rig: 'softbox', floor: { kind: 'wet', puddle: 0.46 },
      backdrop: { horizon: '#0d0a08', top: '#020202', glow: '#ffb27a', glowPower: 1.5, glowAt: [180, 3], glowSize: [7, 4.5] }, shadow: { size: 0.22, height: 0.05 },
    });
    const scene = studio.scene, detail = studio.quality.detail;
    const camera = new THREE.PerspectiveCamera(24, aspect, 0.01, 90);

    // ── Flakon: kalın tabanlı pahlı cam, içinde kehribar sıvı ──
    const bottle = createVessel({ studio, glass: glassMaterial({ thickness: 0.006, ior: 1.52, dispersion: 0.25, inner: 0.08 }), pillow: 0.3, liquid: { color: '#f2a23e', distance: 0.03, lens: 0.8, gain: 1.15, blur: 0.0, scatter: 0.07 } });
    scene.add(bottle.group);
    const D = 0.016, H = bottle.height;
    const gold = metalMaterial({ color: '#e7c697', finish: 'brushed', repeat: [5, 2.4], seed: 11 });
    const polished = metalMaterial({ color: '#f0d4a6', finish: 'polished' });
    const R = 0.0128, CH = 0.027, bv = 0.0011, e = 0.00012;
    const cap = new THREE.Mesh(new THREE.LatheGeometry([[0.0001, 0], [R - bv - e, 0], [R - bv, 0], [R, bv], [R, bv + e], [R, CH - bv - e], [R, CH - bv], [R - bv, CH], [R - bv - e, CH], [R - 0.0036, CH], [R - 0.0041, CH - 0.0006], [0.0001, CH - 0.0006]].map(([x, y]) => new THREE.Vector2(x, y)), 128), gold);
    cap.position.y = H + 0.0062;
    const collar = new THREE.Mesh(knurled(0.0112, 0.00045, 56, H + 0.0018, H + 0.0062), polished);
    const disc = new THREE.Mesh(new THREE.LatheGeometry([[0.0001, 0], [R - 0.0042, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 96), polished);
    disc.position.y = H + 0.0062 + CH - 0.00055;
    bottle.group.add(cap, collar, disc);
    const name = foilLabel('VEYRA', { font: '500 150px Cinzel', size: 0.0068, letterSpacing: 0.34 });
    const line = foilLabel('EAU DE PARFUM', { font: '500 90px Cinzel', size: 0.00185, letterSpacing: 0.5 });
    name.position.set(0.0011, 0.0375, D - 0.0003); line.position.set(0.0004, 0.0322, D - 0.0003);   // camın içinde: tek görüntü, damlalar da kırar
    bottle.group.add(name, line);

    // ── Buğu: ön yüzde koşucularla, yan yüzlerde ve pahlarda durgun ──
    const [f0, f1] = bottle.faces.front, onLabel = (a, b) => (Math.abs(a - 0.5) < 0.36 && b > 0.36 && b < 0.6 ? 0.3 : 1);
    const dew = createDroplets({ place: (a, b) => bottle.surface(lerp(f1, f0, a), 0.04 + 0.95 * b), count: Math.round(3200 * detail), seed: 4, size: [0.0001, 0.001], bias: 6, density: onLabel, runners: 4, trails: 5, segments: 20, runner: { pace: 0.3, start: [0.5, 0.85], size: 0.0015 } });
    const sides = createDroplets({ place: (a, b) => bottle.surface(a < 0.5 ? lerp(f0, bottle.faces.right[0], a * 2) : lerp(bottle.faces.left[1], f1, (a - 0.5) * 2), 0.04 + 0.95 * b), count: Math.round(700 * detail), seed: 9, size: [0.00012, 0.001], bias: 5 });
    bottle.group.add(dew, sides);
    const bubbles = createBubbles({ bounds: bottle.inner, count: Math.round(70 * detail), seed: 6, size: [0.00016, 0.00055], speed: [0.004, 0.013] });
    bottle.group.add(bubbles);

    // ── Sıçrama, toz, şerit ışık ──
    const splash = createSplash({ seed: 8, radius: 0.017, height: 0.0135, lobes: 15, tint: '#f2a23e', tintDistance: 0.03, thickness: 0.0045 });
    splash.group.position.set(SPLASH[0], 0, SPLASH[1]);
    scene.add(splash.group);
    const motes = createMotes({ count: Math.round(520 * detail), seed: 5, bounds: [[-0.3, 0, -0.25], [0.3, 0.32, 0.3]], beam: { from: [-0.55, 0.5, 0.45], to: [0.05, 0.02, -0.05], radius: 0.1 }, height, color: '#ffe9cf' });
    scene.add(motes); studio.exclude(motes);
    const strip = studio.strip({ size: [0.03, 0.42], color: '#ffe9cc', power: 0 });

    // ── Yazılar ──
    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('VEYRA', { font: '500 220px Cinzel', size: 0.3, letterSpacing: 0.3, color: '#f3e4cc', ...hud }));
    const sub = overlay.add(textPlane('eau de parfum', { font: 'italic 500 120px "Cormorant Garamond"', size: 0.105, letterSpacing: 0.06, color: '#e8cfa6', ...hud }));
    const tag = overlay.add(textPlane('N° 07  ·  THE AMBER HOUR', { font: '500 60px Cinzel', size: 0.034, letterSpacing: 0.42, color: '#cdb793', ...hud }));
    title.position.set(0.78, 0.0, 0); sub.position.set(0.76, -0.19, 0); tag.position.set(0.77, -0.34, 0);

    const P = new THREE.Vector3(), T = new THREE.Vector3();
    let focus = 0.2, range = 0.1, blur = 10;

    stage.add({
      scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS;
        let fov = 24, roll = 0, env = 0, tau = -1, stripPower = 0, moteGain = 0.5, glow = { at: [180, 3], size: [7, 4.5], power: 1.5 };
        if (f < CUT1) {
          // 1 · Cama sıyırarak bakış: buğu damlaları, aralarından süzülen koşucular; odak yakından uzağa çekilir.
          const u = f / CUT1, k = ease(u);
          P.set(lerp(0.074, 0.064, u), lerp(0.046, 0.056, k), lerp(0.047, 0.041, u)); T.set(-0.012, lerp(0.043, 0.052, k), D);
          focus = lerp(0.045, 0.078, ease(clamp((u - 0.3) / 0.5))); range = 0.03; blur = 30; fov = 22; env = lerp(-12, 2, u);
          glow = { at: [247, 1], size: [14, 8], power: 1.25 };
        } else if (f < CUT2) {
          // 2 · Pahın önünden kapağa yükseliş: sıvıda kabarcıklar, şerit ışık pahın ve fırçalı metalin üstünden geçer.
          const u = (f - CUT1) / (CUT2 - CUT1), k = ease(u), az = lerp(44, 30, u) * Math.PI / 180;
          P.set(Math.sin(az) * 0.17, lerp(0.066, 0.1, k), Math.cos(az) * 0.17); T.set(0, lerp(0.064, 0.094, k), 0);
          focus = 0.17 - lerp(0.02, 0.0128, k); range = 0.04; blur = 11; fov = 24; env = lerp(24, -20, u);
          const a = lerp(96, 14, ease(clamp((u - 0.08) / 0.8))) * Math.PI / 180;
          strip.position.set(Math.sin(a) * 0.3, lerp(0.05, 0.11, k), Math.cos(a) * 0.3); strip.lookAt(0, lerp(0.05, 0.1, k), 0);
          stripPower = 1.2 * Math.sin(Math.PI * clamp((u - 0.05) / 0.9));
          glow = { at: [180 + lerp(44, 30, u), 6], size: [20, 12], power: 0.55 };
        } else if (f < CUT3) {
          // 3 · Zemin hizasında: damla düşer, taç yükselir, zaman durur; kamera tacın çevresinde döner, sonra taç çözülür.
          const local = f - CUT2, u = local / (CUT3 - CUT2);
          tau = tauAt(local);
          const deg = lerp(1, 29, ease(clamp((local - 6) / 124))), a = deg * Math.PI / 180, rad = lerp(0.125, 0.105, ease(u)), h = lerp(0.03, 0.021, ease(u));
          P.set(SPLASH[0] + Math.sin(a) * rad, h, SPLASH[1] + Math.cos(a) * rad); T.set(SPLASH[0], lerp(0.012, 0.008, u), SPLASH[1]);
          focus = P.distanceTo(T); range = 0.085; blur = 13; fov = 26; env = lerp(40, 5, u); moteGain = 0.9;
          glow = { at: [180 + deg, 2.5], size: [17, 6], power: 1.0 };        // karşı ışık: taç ve damlacıklar içinden ışır
        } else {
          // 4 · Kahraman karesi: geri çekilip durulur, ad belirir.
          const u = (f - CUT3) / (END - CUT3), k = Easing.outCubic(u);
          P.set(lerp(-0.075, -0.035, k), lerp(0.034, 0.05, k), lerp(0.33, 0.47, k)); T.set(lerp(0.01, 0.047, k), lerp(0.05, 0.052, k), 0);
          focus = P.distanceTo(new THREE.Vector3(0, 0.05, 0)); range = 0.5; blur = 5; fov = 22; env = lerp(-16, 4, k);
          glow = { at: [lerp(168, 175.7, k), 2.5], size: [11, 6.5], power: 0.85 }; moteGain = 1.1;
          tau = 0.2;
        }
        camera.fov = fov; camera.updateProjectionMatrix();
        camera.position.copy(P); camera.lookAt(T); camera.rotateZ(roll);
        strip.intensity = stripPower; strip.visible = stripPower > 0.01;
        dew.update(t); bubbles.update(t); splash.update(tau);
        motes.update(t, camera, { focus, range: range * 1.5, bokeh: blur, gain: moteGain });
        lens.set(camera, { focus, range, max: blur });
        studio.update(camera, {
          time: t, envRotation: env, glow,
          ripples: tau > 0 && tau < 0.19 ? [splash.ripple(tau, 1.1)] : [],
          caustic: { at: [0.012, -0.012], radius: 0.026, length: 0.11, angle: 132 + env, power: 1.2, color: '#ff9a3a' },
        });
      },
    }, { from: 0, duration: END });

    return {
      render(ctx) {
        const f = ctx.frame;
        const a = smoothstep(CUT3 + 34, CUT3 + 70, f) * (1 - smoothstep(END - 26, END - 8, f));
        title.material.opacity = a; sub.material.opacity = smoothstep(CUT3 + 50, CUT3 + 84, f) * (1 - smoothstep(END - 26, END - 8, f)) * 0.95;
        tag.material.opacity = smoothstep(CUT3 + 64, CUT3 + 98, f) * (1 - smoothstep(END - 26, END - 8, f)) * 0.8;
        stage.fx.aberration = 0.0005; stage.fx.vignette = 0.62; stage.fx.grain = 0.014; stage.fx.bloom = 0.13;
        let cut = 1;
        for (const c of [CUT1, CUT2, CUT3]) cut *= 0.25 + 0.75 * smoothstep(0, 4, Math.abs(f - c + 0.5));
        stage.fx.fade = Math.min(1, f / 20) * clamp((END - 2 - f) / 24) * cut;
        grade.set({ exposure: 1 });
        stage.render(ctx);
      },
    };
  },
});
