// Hikâye: her karakterin pozu ve her kameranın konumu, kare numarasının saf fonksiyonudur.
//   0–4 sn   gezegen          4–10  yürüyüş, yıldızı fark ediş     10–16 zıplayıp yetişememe
//   16–20    yıldız uyanır    20–24 iniş ve tanışma                 24–36 dans     36–40 kapanış
import * as THREE from 'three';
import { track, steps, pulseAt, Easing, smoothstep, clamp, fract, noise1, lerp, beatPulse } from 'vithree';
import { createWorld, R } from './world.js';
import { createBot } from './bot.js';
import { createStar } from './star.js';
import { mouthOf, FPS } from './dialogue.js';

const PI = Math.PI;
const WALK_ANGLE = 2.4;
const SKY = [3.0, 6.2, 1.0]; // yıldızın gökteki yeri
const LAND = [1.25, 0.66, 0.3]; // indiği yer
const DIVE = 1140, TOUCH = 1260, DANCE = 1440, FINALE = 2160;
const JUMPS = [[660, 1.0], [750, 1.3], [840, 1.65]];

const planetAngle = track([[0, 0], [430, WALK_ANGLE * 0.93, Easing.linear], [480, WALK_ANGLE, Easing.outQuad]]);

// ── Bot ──────────────────────────────────────────────────────────────
const botRotY = track([[0, PI / 2], [468, PI / 2], [500, 1.2], [872, 1.2], [894, -0.95], [1199, -0.95], [1200, 0.25, 'hold'], [1262, 0.25], [1296, 0.5], [FINALE, 0.5], [FINALE + 40, 0.1]]);
const botHeadPitch = track([[0, 0], [478, 0], [504, -0.5], [872, -0.5], [896, 0.32], [1199, 0.32], [1228, 0.32], [1242, -0.55], [1264, -0.55], [1280, 0], [2400, 0]]);
const botX = track([[0, 0], [1262, 0], [1296, -0.85], [2400, -0.85]], { easing: Easing.outCubic });
const botMood = steps([[0, 'normal'], [486, 'wow'], [600, 'normal'], [872, 'sad'], [1236, 'wow'], [1330, 'happy']]);
const botLookY = track([[0, 0], [480, 0], [500, -0.8], [872, -0.8], [894, 0.5], [1230, 0.5], [1242, -0.9], [1264, -0.9], [1280, 0], [2400, 0]]);
const botLookX = track([[0, 0], [1262, 0], [1290, 0.75], [DANCE - 20, 0.75], [DANCE, 0], [2400, 0]]);

function botPose(f, beat) {
  const t = f / FPS;
  const p = { x: botX(f), y: 0, squash: 1, rotY: botRotY(f), headPitch: botHeadPitch(f), armL: 0.12, armR: 0.12 };
  p.walk = { phase: planetAngle(f) * R * 4, amount: 1 - smoothstep(440, 482, f) };
  p.face = { mood: botMood(f), lookX: botLookX(f), lookY: botLookY(f), blink: f % 170 < 9 ? Math.sin(((f % 170) / 9) * PI) : 0, mouth: mouthOf('bot', t) };
  p.antenna = 0.18 * Math.sin(t * 2.6);
  if (p.walk.amount > 0.5) p.face.mood = 'happy';

  // Zıplamalar: çömel → havalan → kon.
  for (const [j, h] of JUMPS) {
    const u = (f - (j + 10)) / 38;
    p.squash *= 1 - 0.26 * pulseAt(f, j, 13) - 0.2 * pulseAt(f, j + 46, 12);
    if (u > 0 && u < 1) {
      p.y += h * 4 * u * (1 - u);
      p.squash *= 1 + 0.16 * Math.sin(u * PI);
      p.armL = 0.12 + 2.75 * Math.sin(u * PI);
      p.headPitch -= 0.15 * Math.sin(u * PI);
      p.antenna -= 0.5 * Math.cos(u * PI);
    }
  }
  // Hayal kırıklığı.
  const slump = smoothstep(872, 900, f) * (1 - smoothstep(1228, 1240, f));
  p.lean = 0.2 * slump;
  p.squash *= 1 - 0.06 * slump;
  // Yıldız yanına inince irkilme.
  const startle = pulseAt(f, 1262, 28);
  p.y += 0.6 * startle;
  p.squash *= 1 + 0.2 * startle - 0.2 * pulseAt(f, 1288, 10);
  if (startle > 0) p.armL = p.armR = 0.12 + 1.6 * startle;
  // "Hi!!" derken el sallama.
  const wave = smoothstep(1344, 1356, f) * (1 - smoothstep(1400, 1414, f));
  if (wave > 0) p.armL = lerp(0.12, 2.45 + 0.32 * Math.sin(t * 24), wave);

  if (f >= DANCE && f < FINALE) {
    const hop = Math.sin(fract(beat) * PI), side = Math.floor(beat) % 2 ? 1 : -1;
    const lag = Math.sin(fract(beat - 0.18) * PI);
    p.y += 0.34 * hop;
    p.squash *= 0.88 + 0.24 * hop;
    p.tilt = side * 0.17 * hop;
    p.headTilt = side * 0.14 * hop;
    p.armL = 0.35 + (side > 0 ? 2.3 : 0.5) * hop;
    p.armR = 0.35 + (side < 0 ? 2.3 : 0.5) * hop;
    p.antenna = -side * 0.55 * lag;
    p.bulb = 1.2 + 2.5 * beatPulse(beat, 5);
    p.face.mouth = Math.max(p.face.mouth, 0.5 * hop);
    if (Math.floor(beat) % 8 === 7) p.rotY += 2 * PI * Easing.inOutCubic(fract(beat)); // iki ölçüde bir dönüş
  } else if (f >= FINALE) {
    const k = f - FINALE;
    const up = Easing.outBack(clamp(k / 14));
    p.y += 0.5 * pulseAt(f, FINALE, 26);
    p.armL = lerp(0.3, 2.6, up) + (k > 60 ? 0.3 * Math.sin(t * 9) : 0);
    p.armR = lerp(0.3, 2.6, up) * (1 - smoothstep(50, 75, k)) + 0.2;
    p.squash *= 1 + 0.15 * pulseAt(f, FINALE, 20);
  }
  return p;
}

// ── Yıldız ───────────────────────────────────────────────────────────
function starPos(f) {
  if (f < DIVE) {
    const lift = 0.55 * Easing.outCubic(clamp((f - 1108) / 30));
    return [SKY[0], SKY[1] + 0.12 * Math.sin(f / 40) + lift, SKY[2]];
  }
  if (f < TOUCH) {
    const u = Easing.inQuad((f - DIVE) / (TOUCH - DIVE)), v = 1 - u;
    const P0 = [SKY[0], SKY[1] + 0.55, SKY[2]], P1 = [4.6, 3.2, 2.2];
    return [0, 1, 2].map((i) => v * v * P0[i] + 2 * v * u * P1[i] + u * u * LAND[i]);
  }
  return [LAND[0], LAND[1] + 0.8 * pulseAt(f, TOUCH + 2, 32) + 0.25 * pulseAt(f, TOUCH + 34, 20), LAND[2]];
}
const starMood = steps([[0, 'normal'], [1070, 'happy'], [1104, 'normal'], [TOUCH, 'happy'], [1306, 'normal'], [DANCE, 'happy']]);
const starBlink = track([[0, 1], [992, 1], [1002, 0], [2400, 0]]);
const starLookX = track([[0, 0], [1004, 0], [1024, -0.8], [DIVE, -0.8], [TOUCH, -0.8], [DANCE - 20, -0.8], [DANCE, 0], [2400, 0]]);
const starLookY = track([[0, 0], [1004, 0], [1024, 0.9], [DIVE, 0.9], [TOUCH, 0], [2400, 0]]);

function starPose(f, beat) {
  const t = f / FPS;
  const [x, y, z] = starPos(f);
  const p = { x, y, z, squash: 1, scale: 1, rotZ: 0.1 * Math.sin(t * 1.3), glow: 1 + 0.25 * Math.sin(t * 2), light: 0 };
  p.face = { mood: starMood(f), blink: Math.max(starBlink(f), f > 1010 && f % 190 < 8 ? 1 : 0), lookX: starLookX(f), lookY: starLookY(f), mouth: mouthOf('star', t) };
  p.rotZ += 0.25 * Math.sin(t * 16) * smoothstep(1064, 1074, f) * (1 - smoothstep(1096, 1106, f)); // kıkırdama
  p.squash *= 1 - 0.28 * pulseAt(f, 1100, 24); // dalış öncesi gerilme
  if (f >= DIVE && f < TOUCH) {
    const u = (f - DIVE) / (TOUCH - DIVE);
    p.rotZ = -4 * PI * Easing.inQuad(u);
    p.squash = 1 + 0.25 * u;
    p.glow = 1.4;
    p.light = 4 * u;
  }
  if (f >= TOUCH) {
    p.squash *= 1 - 0.45 * pulseAt(f, TOUCH - 3, 12) - 0.18 * pulseAt(f, TOUCH + 31, 9);
    p.light = 4;
    p.glow = 1.1 + 0.8 * Math.exp(-(f - TOUCH) / 20);
  }
  if (f >= DANCE && f < FINALE) {
    const b = beat + 0.5, hop = Math.sin(fract(b) * PI), side = Math.floor(b) % 2 ? 1 : -1;
    p.y += 0.42 * hop;
    p.squash *= 0.86 + 0.26 * hop;
    p.rotZ = side * 0.38 * hop;
    p.glow = 1.1 + 1.0 * beatPulse(beat, 5);
    p.light = 3.5 + 3 * beatPulse(beat, 5);
    p.face.mouth = Math.max(p.face.mouth, 0.45 * hop);
    if (Math.floor(beat) % 8 === 3) p.rotY = 2 * PI * Easing.inOutCubic(fract(beat));
  } else if (f >= FINALE) {
    p.y += 0.7 * pulseAt(f, FINALE, 30);
    p.rotZ = 0.2 * Math.sin(t * 5);
    p.glow = 1.3 + 1.2 * Math.exp(-(f - FINALE) / 25);
    p.light = 4;
  }
  return p;
}

// ── Film ─────────────────────────────────────────────────────────────
export function createFilm({ width, height, aspect }) {
  const world = createWorld({ aspect, finalAngle: WALK_ANGLE });
  const bot = createBot({ aspect });
  const star = createStar({ aspect });
  world.scene.add(bot.root, star.root);
  const col = new THREE.Color();

  function update(f, beat) {
    const t = f / FPS;
    world.planet.rotation.z = planetAngle(f);
    bot.apply(botPose(f, beat));
    star.apply(starPose(f, beat));

    const dancing = f >= DANCE && f < FINALE;
    const kick = dancing ? beatPulse(beat, 5) : 0;
    for (const d of world.decor) {
      const s = d.userData.scale;
      d.scale.set(s * (1 - 0.05 * kick), s * (1 + 0.14 * kick + 0.02 * Math.sin(t * 1.5 + d.userData.phase)), s * (1 - 0.05 * kick));
    }

    // Kuyruk: yıldızın geçmiş konumları (yol fonksiyonu geçmişe doğru örneklenir).
    const tp = world.trail.geometry.attributes.position, tc = world.trail.geometry.attributes.color;
    const trailOn = smoothstep(DIVE - 4, DIVE + 10, f) * (1 - smoothstep(TOUCH, TOUCH + 22, f));
    for (let i = 0; i < tp.count; i++) {
      const [x, y, z] = starPos(Math.max(DIVE, f - i * 0.75));
      const k = (1 - i / tp.count) ** 2 * trailOn;
      tp.setXYZ(i, x + noise1(i * 3.1 + t * 9, 1) * 0.1 * (i / tp.count), y + noise1(i * 2.7 + t * 9, 2) * 0.1, z);
      tc.setXYZ(i, 2.2 * k, 1.6 * k, 0.6 * k);
    }
    tp.needsUpdate = tc.needsUpdate = true;
    world.trail.visible = trailOn > 0;

    // İniş: kıvılcımlar (balistik, kapalı form) + şok halkası.
    const bt = (f - TOUCH) / FPS;
    world.burst.visible = world.shock.visible = bt >= 0 && bt < 1.6;
    if (world.burst.visible) {
      const bp = world.burst.geometry.attributes.position, bc = world.burst.geometry.attributes.color;
      const fade = (1 - bt / 1.6) ** 1.5;
      world.burstSeed.forEach((s, i) => {
        bp.setXYZ(i, LAND[0] + s.vx * bt * 0.7, Math.max(0.03, 0.1 + s.vy * bt - 6.5 * bt * bt), LAND[2] + s.vz * bt * 0.7);
        col.setHSL(0.08 + s.hue * 0.1, 1, 0.6).multiplyScalar(2.4 * fade);
        bc.setXYZ(i, col.r, col.g, col.b);
      });
      bp.needsUpdate = bc.needsUpdate = true;
      const e = Easing.outCubic(clamp(bt / 0.8));
      world.shock.position.set(LAND[0], 0.06, LAND[2]);
      world.shock.scale.setScalar(0.3 + e * 4.2);
      world.shock.material.opacity = (1 - e) * 0.9;
    }

    // Konfeti.
    const conf = smoothstep(DANCE, DANCE + 30, f) * (1 - smoothstep(FINALE + 150, FINALE + 220, f));
    world.confetti.visible = conf > 0;
    if (conf > 0) {
      const cp = world.confetti.geometry.attributes.position;
      world.confSeed.forEach((s, i) => {
        const fall = fract((t * s.sp * 0.5 + s.off) / 9) * 9;
        const a = s.a + Math.sin(t * 1.3 + s.ph) * 0.15;
        cp.setXYZ(i, Math.cos(a) * s.r, 8.5 - fall, Math.sin(a) * s.r);
      });
      cp.needsUpdate = true;
      world.confetti.material.opacity = conf;
    }
  }

  // Çekimler: aynı dünyaya bakan farklı kameralar. set(yerel kare, kamera, bağlam)
  const look = new THREE.Vector3();
  const shot = (from, duration, fov, set, transition = null) => {
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 1000);
    return {
      from, duration, transition,
      scene: {
        scene: world.scene, camera,
        update(ctx) {
          update(ctx.globalFrame, ctx.beat);
          set(ctx.frame, camera, ctx);
          star.face(camera);
          camera.updateProjectionMatrix();
        },
      },
    };
  };
  const aim = (cam, px, py, pz, lx, ly, lz) => { cam.position.set(px, py, pz); cam.lookAt(look.set(lx, ly, lz)); };
  const shake = (cam, t, amt) => { cam.position.x += noise1(t * 28, 1) * amt; cam.position.y += noise1(t * 28, 2) * amt; };

  const shots = [
    // A — gezegene yaklaşma
    shot(0, 240, 38, (f, cam) => {
      const p = Easing.inOutCubic(clamp(f / 250));
      aim(cam, lerp(-6, 3.5, p), lerp(9, 2.6, p), lerp(40, 13.5, p), 0, lerp(-3.5, -0.6, p), 0);
    }),
    // B — yürüyüş, 3/4 önden takip
    shot(240, 360, 34, (f, cam) => {
      const p = Easing.inOutSine(clamp(f / 360));
      aim(cam, lerp(5.2, 3.6, p), lerp(1.7, 1.25, p), lerp(6.4, 4.8, p), lerp(0.2, 0.5, p), lerp(0.95, 1.35, p), 0);
    }, { type: 'fade', frames: 24 }),
    // C — alçak açı: bot ve gökteki yıldız
    shot(600, 360, 50, (f, cam) => {
      const p = clamp(f / 360);
      const sad = Easing.inOutCubic(clamp((f - 266) / 34)); // hayal kırıklığında bota iner
      aim(cam, -3.5 + p * 0.3 - sad * 0.1, 0.45 + sad * 0.85, 3.1 - p * 0.2 + sad * 0.2, lerp(0.7, 0, sad), lerp(2.7, 1.2, sad), lerp(0.3, 0, sad));
    }),
    // D — yıldız yakın plan
    shot(960, 240, 30, (f, cam) => {
      const p = Easing.outCubic(clamp(f / 240));
      const dive = smoothstep(185, 215, f);
      aim(cam, SKY[0] - 0.9, SKY[1] - 0.5, SKY[2] + 4.6 - p * 0.9, SKY[0] + 0.1, SKY[1] + 0.1 - dive * 0.9, SKY[2]);
    }),
    // E — iniş ve tanışma
    shot(1200, 240, 34, (f, cam, ctx) => {
      const p = Easing.inOutSine(clamp(f / 240));
      aim(cam, 0.3, 1.55, 8.4 - p * 1.3, 0.25, 1.25, 0);
      shake(cam, ctx.time, 0.16 * Math.exp(-Math.max(0, f - 60) / 9) * (f >= 60 ? 1 : 0));
    }),
    // F1 — dans, geniş yörünge
    shot(1440, 240, 36, (f, cam, ctx) => {
      const a = -0.55 + (f / 240) * 1.0;
      const d = 8.6 - (f / 240) * 1.2 - beatPulse(ctx.beat, 6) * 0.12;
      aim(cam, Math.sin(a) * d + 0.2, 2.0, Math.cos(a) * d, 0.2, 1.15, 0);
    }),
    // F2 — bot yakın, alçak açı
    shot(1680, 120, 40, (f, cam) => aim(cam, -3.0 + f * 0.003, 0.6, 3.5, -0.75, 1.2, 0)),
    // F3 — yıldız yakın
    shot(1800, 120, 36, (f, cam) => aim(cam, 3.3 - f * 0.003, 0.8, 3.9, 1.25, 1.0, 0.3)),
    // F4 — yüksek geniş plan, sonra uzaklaşma ve kapanış
    shot(1920, 480, 36, (f, cam) => {
      const a = -0.35 + (f / 480) * 0.7;
      const out = Easing.inOutCubic(clamp((f - 230) / 220));
      const d = lerp(lerp(9, 11.5, clamp(f / 240)), 30, out);
      aim(cam, Math.sin(a) * d, lerp(lerp(2.6, 4.2, clamp(f / 240)), 8, out), Math.cos(a) * d, 0, lerp(1.0, -7.0, out), 0);
    }),
  ];
  return { world, shots, marks: { TOUCH, DANCE, FINALE } };
}
