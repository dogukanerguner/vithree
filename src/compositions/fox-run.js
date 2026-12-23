// THE RUN — iskelet animasyonlu bir tilki, yordamsal manzarada göl kıyısı boyunca koşar.
// glTF animasyonu kare numarasından sürülür; kamera üç çekimde tilkiyi izler.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import { defineComposition, Stage, loadFont, loadModel, createOverlay, textPlane, smoothstep, clamp } from 'vithree';
import { createBand, autoScore, createLandscape, terrainHeight, fade } from 'vithree/kit';

const FPS = 30, SECONDS = 20, SPEED = 7.2;

// Kıyı çizgisi: her z için suyun bittiği x. Tilki bu çizginin hemen üstündeki kumda koşar.
function shorePath() {
  const raw = [];
  for (let z = 235; z >= 20; z -= 8) {
    let x = 0, low = 1e9;
    for (let i = -90; i <= 90; i += 2) { const h = terrainHeight(i, z); if (h < low) { low = h; x = i; } }  // gölün en derin yeri
    if (low > -0.5) continue;
    while (x < 160 && terrainHeight(x, z) < 0.9) x += 0.25;                                                // oradan doğu kıyısına
    raw.push([x, z]);
  }
  const pts = raw.map(([, z], i) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) if (raw[i + k]) { s += raw[i + k][0]; n++; } return new THREE.Vector3(s / n, 0, z); });
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
}

export default defineComposition({
  id: 'fox-run', width: 1920, height: 1080, fps: FPS, bpm: 126, durationInFrames: FPS * SECONDS,

  audio(ctx) {
    const band = createBand(ctx);
    autoScore(band, { style: 'upbeat', bpm: 126, duration: SECONDS, level: 0.6 });
  },

  async setup({ renderer, width, height }) {
    await loadFont('Inter', interBlack, { weight: '900' });
    const aspect = width / height;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const stage = new Stage({ renderer, width, height, bloom: { strength: 0.2, radius: 0.7, threshold: 1.0 } });
    renderer.toneMappingExposure = 0.42;

    const land = createLandscape({ renderer, aspect }), scene = land.scene;
    Object.assign(land.sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60 });   // gölgeyi tilkinin çevresine topla
    land.sun.shadow.camera.updateProjectionMatrix();
    land.sun.shadow.normalBias = 0.15;
    land.terrain.castShadow = false;   // alçak güneşte arazi kendine gölge düşürünce benek yapar; burada yalnızca gölge alır

    const fox = await loadModel('/models/Fox.glb', { height: 1.25 });
    scene.add(fox.root);
    const path = shorePath(), length = path.getLength();
    const F = new THREE.Vector3(), A = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3(), look = new THREE.Vector3();

    // Tilkinin t anındaki yeri ve yönü; kameralar da bunu kullanır.
    const place = (t) => {
      const s = clamp((6 + t * SPEED) / length, 0, 0.995);
      path.getPointAt(s, F); path.getPointAt(Math.min(1, s + 0.004), A);
      tan.subVectors(A, F).setY(0).normalize(); side.set(tan.z, 0, -tan.x);                 // side: göle doğru (−x tarafı)
      if (side.x > 0) side.negate();
      F.y = Math.max(terrainHeight(F.x, F.z), 0.12); A.y = Math.max(terrainHeight(A.x, A.z), 0.12);
    };
    // Temas gölgesi: alçak güneşte gerçek gölge çok soluk kalır; tilki zemine otursun diye altına yumuşak bir leke.
    const shade = (g, alpha) => { const n = g.attributes.position.count, c = new Float32Array(n * 4); for (let i = 0; i < n; i++) c.set([0.02, 0.015, 0.015, alpha(i)], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g; };
    const blobMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false });
    const blob = new THREE.Group();                                                           // çekirdek + sönen halka (karışım doğrusal ışıkta: alfa yüksek tutulur)
    blob.add(new THREE.Mesh(shade(new THREE.CircleGeometry(0.5, 40), (i) => (i === 0 ? 0.96 : 0.86)), blobMat),
      new THREE.Mesh(shade(new THREE.RingGeometry(0.5, 1, 40, 1), (i) => (i < 41 ? 0.86 : 0)), blobMat));
    blob.children.forEach((m) => { m.renderOrder = 2; });
    blob.scale.set(0.62, 1.25, 1);
    scene.add(blob);
    const up = new THREE.Vector3(), zAxis = new THREE.Vector3(0, 0, 1), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

    const pose = (t, u) => {
      place(t);
      const e = 0.4, hx = terrainHeight(F.x + e, F.z) - terrainHeight(F.x - e, F.z), hz = terrainHeight(F.x, F.z + e) - terrainHeight(F.x, F.z - e);
      up.set(-hx, 2 * e, -hz).normalize();
      blob.position.copy(F).addScaledVector(up, 0.06);
      qa.setFromUnitVectors(zAxis, up); qb.setFromAxisAngle(zAxis, -Math.atan2(tan.x, tan.z));   // zemine yatır, gövde boyunca uzat
      blob.quaternion.copy(qa).multiply(qb);
      fox.root.position.copy(F);
      fox.root.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
      fox.root.rotateX(-Math.atan2(A.y - F.y, F.distanceTo(A)) * 0.6);                        // eğime uy
      fox.pose('Run', t * 1.08);
      land.update(t, 0.2 + 0.32 * u, F);
    };
    const shot = (from, to, fov, aim) => {
      const camera = new THREE.PerspectiveCamera(fov, aspect, 0.3, 30000);
      stage.add({ scene, camera, update({ globalFrame: f }) {
        const t = f / FPS, k = clamp((t - from) / (to - from));
        pose(t, t / SECONDS);
        aim(camera, k, t);
        camera.position.y = Math.max(camera.position.y, terrainHeight(camera.position.x, camera.position.z) + 0.5, 0.45);
        camera.lookAt(look);
        // Odak tilkide: yakın çekimlerde arka plan yumuşar, vinç yükselirken netlik bütün vadiye yayılır.
        const fd = camera.position.distanceTo(F);
        stage.fx.dof = { focus: fd, range: fd * 1.6, max: to === SECONDS ? 9 * (1 - smoothstep(0, 0.5, k)) : 10 };
      } }, { from: Math.round(from * FPS), duration: Math.round((to - from) * FPS) });
    };
    // 1 · Gölün üstünden yan takip
    shot(0, 6.5, 30, (cam, k) => { cam.position.copy(F).addScaledVector(side, 15 - 3 * k).addScaledVector(tan, 5 - 2 * k); cam.position.y = 1.3 + 0.6 * k; look.copy(F).addScaledVector(tan, 1.6); look.y += 0.75; });
    // 2 · Önden, yere yakın
    shot(6.5, 11.5, 26, (cam, k) => { cam.position.copy(F).addScaledVector(tan, 8.5 - 1.5 * k).addScaledVector(side, 2.2 - 3.4 * k); cam.position.y = F.y + 0.55; look.copy(F); look.y += 0.7; });
    // 3 · Arkadan yükselen vinç: vadi açılır
    shot(11.5, SECONDS, 38, (cam, k) => { const e = fade(k); cam.position.copy(F).addScaledVector(tan, -(7 + 30 * e)).addScaledVector(side, 3 + 10 * e); cam.position.y = F.y + 1.6 + 26 * e; look.copy(F).addScaledVector(tan, 4 + 12 * e); look.y += 0.6 + 2 * e; });

    const overlay = createOverlay(aspect);
    stage.overlay = overlay;
    const title = overlay.add(textPlane('THE RUN', { font: '900 200px Inter', size: 0.16, letterSpacing: 0.4, depthTest: false, hud: true }));
    title.position.y = 0.62;

    return {
      render(ctx) {
        const f = ctx.frame;
        title.material.opacity = smoothstep(15, 40, f) * (1 - smoothstep(100, 130, f));
        stage.fx.aberration = 0.0006; stage.fx.vignette = 0.5; stage.fx.grain = 0.012; stage.fx.bloom = 0.06;
        stage.fx.fade = Math.min(1, f / 24) * clamp((FPS * SECONDS - 2 - f) / 30);
        stage.render(ctx);
      },
    };
  },
});
