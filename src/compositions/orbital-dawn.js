// ORBITAL DAWN — alçak yörüngeden bir gün doğumu. Gece yüzünde kıyılara ve nehirlere dizilmiş şehir ışıkları, fırtına hücrelerinde şimşek,
// ufukta kıvrılan kutup ışığı; atmosferin mavi-turuncu yayı kalınlaşır, güneş bir kırınım yıldızı olarak ufku yarar ve geceye uyum sağlamış
// kamerayı bir an kör eder; ışık bulut tepelerinin üstünden koşar. Sonra alacakaranlık çizgisinin gündüz yanında, uzun gölgeli bulut
// kulelerinin üstünde süzülüş; sonunda geri çekilip dörtte üçü aydınlık bütün gezegen, gece kenarının ardından çıkan ay ve arkada Samanyolu.
// Hiçbir dış dosya yok; her şey kare numarasından türetilir. Parçalar vithree/kit içindeki planet.js'tedir.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import { defineComposition, Stage, loadFont, createOverlay, textPlane, smoothstep, clamp, mulberry32 } from 'vithree';
import { createBand, createPlanet, fade } from 'vithree/kit';

const FPS = 30, SECONDS = 16;
const CUT1 = 6.6, CUT2 = 11.0;                 // çekim sınırları (saniye): gece ve gün doğumu → alacakaranlık üstünde süzülüş → bütün gezegen
const RAD = Math.PI / 180, DAY = 600;
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);

// Gezegen kendi ekseninde durur (kuzey +y); yerler enlem ve boylamla seçilir. t anında gezegenin dönmüş hâliyle dünya yönü:
const geo = (lat, lon, t = 0) => V(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD)).applyAxisAngle(Y, (t / DAY) * 2 * Math.PI);

// 1. çekimin yeri: tohum 7 dünyasında, manyetik kutbun (81° K, 282° D) güneyindeki kıtanın üstünden doğuya uçuş. Kıtanın iki kıyısı ve
// nehir boyları ışıklıdır; kutup ışığı ovali kuzey ufkundadır. Güneş, uçuş yönünde ufkun altındadır.
const A0 = 121, RATE = 3.2;                    // çekimin başında güneşe açı (derece) ve saniyede kat edilen açı
const DAWN = 3.5;                              // güneşin ufku yardığı an (saniye): 410 km'den ufuk 20° aşağıdadır → açı 110°'nin altına inince
const P0 = geo(42, 268, 3), EAST = V(-Math.sin(268 * RAD), 0, Math.cos(268 * RAD)).applyAxisAngle(Y, (3 / DAY) * 2 * Math.PI);
const HEAD = EAST.clone().applyAxisAngle(P0, 14 * RAD);                                  // rota: doğunun biraz kuzeyi
const AMID = A0 - RATE * 3;
// Güneş ve yörünge düzlemi. S: güneşe doğru; E: yörünge düzleminde S'ye dik; N: düzlemin normali.
const S = P0.clone().multiplyScalar(Math.cos(AMID * RAD)).addScaledVector(HEAD, Math.sin(AMID * RAD)).normalize();
const E = P0.clone().addScaledVector(S, -P0.dot(S)).normalize(), N = new THREE.Vector3().crossVectors(S, E).normalize();
const ALT = 0.064;                             // yörünge yüksekliği (gezegen yarıçapı): yaklaşık 410 km
// Yörüngedeki konum: a, güneş yönünden ölçülen açı (90°'nin üstü gece yüzü). turn: yörünge düzleminin güneş ekseni çevresinde dönüşü.
const orbit = (a, alt = ALT, turn = 0) => S.clone().multiplyScalar(Math.cos(a * RAD)).addScaledVector(E.clone().applyAxisAngle(S, turn * RAD), Math.sin(a * RAD)).multiplyScalar(1 + alt);
const ahead = (a, turn = 0) => S.clone().multiplyScalar(Math.sin(a * RAD)).addScaledVector(E.clone().applyAxisAngle(S, turn * RAD), -Math.cos(a * RAD));   // a azalırken gidilen yön
const TURN2 = 357;                             // 2. çekimin yörünge düzlemi (derece): alacakaranlık çizgisi boyunca hangi yerin üstünde süzülüneceği
// 3. çekim: günün başka bir saatinde bütün gezegen. Kamera ve güneş gezegenin kendi yerlerine göre seçilir (geo): kızıl bir kıta, iki
// siklon ve pırıltı aydınlık yarıda; şehirler terminatörün gece yanında. PHASE: güneş–gezegen–kamera açısı.
// SPIN3 gezegeni ve kamerayı birlikte döndürür: yüz aynı kalır, arkadaki gökyüzü değişir (Samanyolu kadraja girsin).
const LAT3 = 18, LON3 = 268, PHASE = 74, FOV3 = 30;
const azimuth = (v) => Math.atan2(v.z, v.x) / RAD, SPIN3 = azimuth(geo(LAT3, LON3, CUT2)) - azimuth(HEAD) - 180;
const geo3 = (lat, lon) => geo(lat, lon, CUT2).applyAxisAngle(Y, SPIN3 * RAD), D3 = geo3(LAT3, LON3), S3 = geo3(6, LON3 + PHASE);
const UP3 = new THREE.Vector3().crossVectors(S3, D3).normalize(); if (UP3.y < 0) UP3.negate(); UP3.applyAxisAngle(D3, -12 * RAD);
const RIGHT3 = new THREE.Vector3().crossVectors(D3.clone().negate(), UP3).normalize();
const sunAt = (t) => (t < CUT2 ? S : S3).toArray();
// Samanyolu: çekirdeği son çekimde gezegenin sağındaki boşlukta, düzlemi ilk çekimde ufkun üstünden yükselir. İki yön düzlemi belirler.
const CORE = D3.clone().negate().addScaledVector(RIGHT3, 0.3).addScaledVector(UP3, -0.2).normalize();
const RISE = HEAD.clone().addScaledVector(P0, 0.15).applyAxisAngle(P0, -22 * RAD).normalize();
const GAL = (() => { const n = new THREE.Vector3().crossVectors(RISE, CORE).normalize(); return new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(CORE, n, new THREE.Vector3().crossVectors(CORE, n))); })();

// Manyetik kutup, ilk çekimin sağ ilerisinde: kutup ışığı ovalinin yakın yayı ufkun üstünde boydan boya asılı durur.
const MAG = (() => { const p = orbit(A0 - RATE * 2, 0), d = ahead(A0 - RATE * 2).applyAxisAngle(p, -62 * RAD), m = p.clone().multiplyScalar(Math.cos(41 * RAD)).addScaledVector(d, Math.sin(41 * RAD)); m.applyAxisAngle(Y, -(2 / DAY) * 2 * Math.PI); return [Math.asin(m.y) / RAD, Math.atan2(m.z, m.x) / RAD]; })();

// Kameranın t anındaki yeri: saf işlev (pozlama geçmiş anları da buradan ölçer).
function place(camera, t) {
  let fov, roll = 0;
  const P = camera.position, up = new THREE.Vector3(), look = new THREE.Vector3();
  if (t < CUT1) {
    // 1 · Gece yüzü: ufka doğru uçuş. Güneş tam karşıdan doğar; kutup ışığı solda (kuzeyde).
    const a = A0 - RATE * t, f = ahead(a);
    P.copy(orbit(a)); up.copy(P).normalize();
    look.copy(f).applyAxisAngle(N, -lerp(27, 24, t / CUT1) * RAD).applyAxisAngle(up, -lerp(15, 10, t / CUT1) * RAD); fov = 54; roll = 0.02 * Math.sin(t * 0.5) + 0.03;
  } else if (t < CUT2) {
    // 2 · Alacakaranlık çizgisinin gündüz yanı: alçak güneş, uzun bulut gölgeleri, okyanusta pırıltı yolu.
    const u = (t - CUT1) / (CUT2 - CUT1), a = lerp(84.5, 78.0, u);
    P.copy(orbit(a, ALT, TURN2)); up.copy(P).normalize();
    // Bakış güneşin azimutuna döner (biraz yanından): pırıltı yolu kadrajın içinde kalır.
    const fwd = S.clone().addScaledVector(up, -S.dot(up)).normalize(), right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    look.copy(fwd).applyAxisAngle(right, -lerp(32, 29, u) * RAD).applyAxisAngle(up, lerp(-13, -8, u) * RAD); fov = 44; roll = -0.03 + 0.01 * Math.sin(t * 0.6);
  } else {
    // 3 · Geri çekiliş: bütün gezegen kadrajın solunda büyük durur; gece kenarının ardından ay doğar.
    const u = (t - CUT2) / (SECONDS - CUT2), e = 1 - Math.pow(1 - u, 2.4), dist = lerp(2.1, 4.25, e);
    P.copy(D3).multiplyScalar(dist); up.copy(UP3);
    look.copy(P).negate().addScaledVector(RIGHT3, lerp(0.42, 0.74, e)).addScaledVector(UP3, lerp(-0.1, 0.0, e)).normalize(); fov = FOV3;
  }
  camera.fov = fov; camera.up.copy(up); camera.updateProjectionMatrix();
  camera.lookAt(look.add(P)); camera.rotateZ(roll); camera.updateMatrixWorld();
  return camera;
}
// Ay gezegenin arkasında, uzaktadır: kamera çekildikçe gezegenin gece kenarı onu açar.
const MOON = D3.clone().multiplyScalar(-13).addScaledVector(RIGHT3, 6.3).addScaledVector(UP3, 2.25);
const MOONLIGHT = D3.clone().multiplyScalar(0.62).addScaledVector(RIGHT3, 0.7).addScaledVector(UP3, 0.35).toArray();   // gece yarısını sağ üstten yalayan ışık
const moonAt = (t) => MOON.clone().addScaledVector(RIGHT3, 0.08 * (t - CUT2)).toArray();

export default defineComposition({
  id: 'orbital-dawn', width: 1920, height: 1080, fps: FPS, bpm: 60, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx, { seed: 17, reverb: 0.75 });
    band.buses.music.gain.value = 0.9;
    // Derin, geniş bir uğultu: iki alçak sinüs ve yavaşça açılan bir akor; gün doğumunda majöre döner.
    const drone = (f, level, t0, t1, wob) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const l = ctx.createOscillator(); l.frequency.value = wob; const lg = ctx.createGain(); lg.gain.value = f * 0.004; l.connect(lg).connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, t0 + 2.2); g.gain.setValueAtTime(level, t1 - 2); g.gain.linearRampToValueAtTime(0.0001, t1);
      o.connect(g).connect(band.buses.music); g.connect(band.buses.reverb); o.start(t0); l.start(t0); o.stop(t1 + 0.1); l.stop(t1 + 0.1);
    };
    drone(36.71, 0.34, 0, SECONDS, 0.11); drone(55.0, 0.2, 0, SECONDS, 0.07); drone(73.42, 0.1, 0.5, SECONDS, 0.13); drone(110.0, 0.045, DAWN - 1.3, SECONDS, 0.05);
    band.pad(0.3, [38, 45, 53], DAWN - 0.5, 0.03, 520);
    band.pad(DAWN - 1.9, [50, 57, 64, 69], CUT1 - DAWN + 1.7, 0.03, 1500);
    band.pad(CUT1 - 0.2, [38, 50, 57, 62, 66], CUT2 - CUT1, 0.05, 2100);
    band.pad(CUT2 - 0.2, [38, 50, 57, 62, 66, 69], SECONDS - CUT2 - 0.8, 0.055, 2600);
    // Gün doğumuna doğru yükselen hava: süzülmüş gürültü, kesimde açılıp söner.
    const rng = mulberry32(23), buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, b = 0; i < d.length; i++) { b = 0.98 * b + 0.02 * (rng() * 2 - 1); d[i] = b * 7 * Math.min(1, i / 2000, (d.length - i) / 2000); }
    const air = (type, f0, f1, level, t0, tp, t1) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = 0.5; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, tp);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(level, tp); g.gain.linearRampToValueAtTime(0.0001, t1);
      src.connect(f).connect(g).connect(band.buses.sfx); g.connect(band.buses.reverb); src.start(t0); src.stop(t1 + 0.1);
    };
    air('lowpass', 120, 260, 0.22, 0, 3, SECONDS); air('bandpass', 300, 2600, 0.16, DAWN - 2.7, DAWN - 0.2, DAWN + 2.3); air('highpass', 5000, 7000, 0.02, DAWN - 1.3, DAWN, DAWN + 3.2);
    // Işık: gün doğumunda ve başlıkta çanlar.
    [[DAWN - 1.05, 74, 0.5], [DAWN - 0.8, 81, 0.42], [DAWN - 0.5, 86, 0.36], [DAWN - 0.1, 78, 0.3], [DAWN + 0.9, 69, 0.24], [DAWN + 1.9, 74, 0.2], [CUT1 + 0.1, 62, 0.5], [CUT1 + 0.1, 74, 0.4], [CUT1 + 1.6, 81, 0.25], [CUT1 + 3.0, 78, 0.22],
      [CUT2, 50, 0.6], [CUT2, 62, 0.5], [CUT2 + 0.25, 69, 0.4], [CUT2 + 0.5, 74, 0.36], [CUT2 + 0.75, 78, 0.3], [CUT2 + 2.4, 81, 0.22], [CUT2 + 3.4, 86, 0.16]].forEach(([t, m, v]) => band.bell(t, m, v));
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    await loadFont('Inter', interBold, { weight: '700' });
    const aspect = width / height;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.3, radius: 0.8, threshold: 1.0 } });
    renderer.toneMappingExposure = 1;

    const planet = createPlanet({
      renderer, width, height, seed: 7, sun: S.toArray(), axis: [0, 1, 0], spin: 0, day: DAY,
      moons: [{ radius: 0.27, seed: 5 }], magneticPole: MAG, stars: { count: 32000, brightness: 0.8, tilt: [GAL.x / RAD, GAL.y / RAD, GAL.z / RAD] },
    });
    const scene = planet.scene, camera = new THREE.PerspectiveCamera(40, aspect, 0.01, 100), probe = camera.clone();

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const hud = { depthTest: false, hud: true };
    const title = overlay.add(textPlane('ORBITAL DAWN', { font: '900 200px Inter', size: 0.11, letterSpacing: 0.34, ...hud }));
    const sub = overlay.add(textPlane('every cloud computed from the frame number', { font: '700 80px Inter', size: 0.038, letterSpacing: 0.18, ...hud }));
    title.position.set(0.95, 0.04, 0); sub.position.set(0.95, -0.09, 0);

    // Pozlama: ölçüm geriye doğru 1,3 saniyenin ortalamasıdır (çekimin başını aşmadan); göz gibi gecikerek uyum sağlar. Güneş ufku
    // yardığında kamera hâlâ geceye ayarlıdır: parlama bir an kadrajı kaplar, sonra pozlama iner ama gece yüzünü ezecek kadar değil.
    const exposureAt = (t) => {
      const t0 = t < CUT1 ? 0 : t < CUT2 ? CUT1 : CUT2; let s = 0, w = 0;
      for (let k = 0; k < 10; k++) { const tk = Math.max(t0, t - k * 0.13), wk = 1 - k / 11; s += Math.log(planet.exposure(place(probe, tk), { sun: sunAt(tk), max: 15, min: 0.8, sunWeight: 0.035 })) * wk; w += wk; }
      return Math.exp(s / w);
    };

    stage.add({
      scene, camera,
      update({ globalFrame: f }) {
        const t = f / FPS;
        const exposure = exposureAt(t);
        place(camera, t);
        // Son çekimde pozlama gündüz yüzüne göredir; yıldızlar ve Samanyolu uzun pozlamadaki gibi ayrıca güçlendirilir.
        planet.update(t, camera, { sun: sunAt(t), rotation: (t / DAY) * 2 * Math.PI + (t < CUT2 ? 0 : SPIN3 * RAD), exposure, moons: [t < CUT2 ? [0, 0, -60] : moonAt(t)], auroraTime: t * 1.6, stars: t < CUT2 ? 1 : 12, cities: t < CUT2 ? 1.7 : 42, night: t < CUT2 ? lerp(2, 5, smoothstep(DAWN, DAWN + 1.5, t)) : 3,
          // Gece yarısı kadrajın üçte biridir: uzun pozlamada ay ışığı bulutları seçtirir, kenarda hava ışıması çizilir.
          airglow: t < CUT2 ? 1 : 11, moonlight: t < CUT2 ? null : { from: MOONLIGHT, level: 0.095 } });
      },
    }, { from: 0, duration: FPS * SECONDS });

    return {
      render(ctx) {
        const f = ctx.frame, T0 = CUT2 * FPS + 54;
        title.material.opacity = smoothstep(T0, T0 + 36, f) * (1 - smoothstep(FPS * SECONDS - 34, FPS * SECONDS - 12, f));
        sub.material.opacity = smoothstep(T0 + 22, T0 + 54, f) * (1 - smoothstep(FPS * SECONDS - 34, FPS * SECONDS - 12, f)) * 0.85;
        stage.fx.aberration = f < CUT2 * FPS ? 0.0004 : 0.0002; stage.fx.vignette = 0.45; stage.fx.grain = 0.012; stage.fx.bloom = f < CUT2 * FPS ? 0.3 : 0.5;
        stage.fx.fade = Math.min(1, f / 30) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
      dispose() { planet.dispose(); },
    };
  },
});
