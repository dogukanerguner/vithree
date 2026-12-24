// İskeletli glTF oyuncu: senaryodaki eylemler modelin kendi animasyon kliplerine eşlenir; klibi olmayan eylemler
// oynayan klibin üstüne kemik döndürerek oynanır (kollar, omurga, baş, kuyruk).
// createModelActor({ model, clips, height }) → createCharacter ile aynı arayüz: { root, height, apply(pose) }.
import * as THREE from 'three';
import { loadModel, clamp } from 'vithree';
import { emoteBubble } from './character.js';

// Hazır modellerin klip eşlemeleri. Kendi modeliniz için cast'te `clips` verin.
// quad: dört ayaklı (kol yok): el hareketleri baş, pati, zıplama ve kuyrukla anlatılır; eşya ağızda taşınır.
export const MODEL_PRESETS = {
  robot: {
    url: '/models/RobotExpressive.glb', height: 2.1,
    clips: { idle: 'Idle', walk: 'Walking', run: 'Running', wave: 'Wave', jump: 'Jump', hop: 'Jump', surprise: 'Jump', cheer: 'ThumbsUp', dance: 'Dance', nod: 'Yes', shake: 'No', sit: 'Sitting', fall: 'Death' },
    moods: { angry: 'Angry', wow: 'Surprised', sad: 'Sad' },
  },
  fox: { url: '/models/Fox.glb', height: 1.0, quad: true, clips: { idle: 'Survey', walk: 'Walk', run: 'Run' }, moods: {} },
};
const ONCE = new Set(['jump', 'hop', 'surprise', 'sit']); // döngüye girmeyen, eylem boyunca bir kez oynayan klipler
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (u) => Math.sin(Math.PI * clamp(u));

// ── Klipsiz eylemler ──
// İki ayaklı modelde kollar pozdan gelir (swingL/R: öne-arkaya, armL/R: yana; createCharacter ile aynı sayılar) ve modelin
// duruş pozuna göre uygulanır. Dirseği olan modelde bazı eylemler dirsek bükülmeden okunmaz: aşağıdaki tablo o eylemlerde
// kolu kendisi verir: [öne salınım, yana açılma, dirsek bükümü, ön kolun içe dönüşü] (radyan). Tabloda olmayan eylem pozun kollarını aynen kullanır.
const ARM_ACT = {
  think: (u, e) => ({ R: [-0.3 * e, -0.2 * e, 2.0 * e, 0.6 * e] }),                    // el çenede
  facepalm: (u, e) => ({ R: [-0.8 * e, -0.2 * e, 1.9 * e, 1.0 * e] }),                 // el yüzde
  point: (u, e) => ({ R: [-1.35 * e, 0.05 * e, 0.15 * e] }),                           // kol ileri uzanır (hedefe döner)
  shrug: (u) => { const s = bump(u), a = [-0.15 * s, 0.3 * s, 1.35 * s, -0.5 * s]; return { L: a, R: a }; }, // avuçlar yukarı ve dışa
  clap: (u, e) => { const o = 0.5 + 0.5 * Math.cos(u * Math.PI * 6), a = [-0.35 * e, -0.1 * e, 1.15 * e, (0.75 - 0.5 * o) * e]; return { L: a, R: a }; },
  wave: (u, e) => ({ L: [-0.2 * e, 1.5 * e, (0.9 + 0.45 * Math.sin(u * Math.PI * 7)) * e] }),
  cheer: (u, e) => { const a = [-0.3 * e, (2.3 + 0.2 * Math.sin(u * 30)) * e, 0.3 * e]; return { L: a, R: a }; },
  eat: (u, e, p) => { const c = 0.12 * Math.sin((p.time ?? 0) * 20) * e, a = [-0.6 * e, -0.15 * e, 2.0 * e + c, 0.8 * e]; return { L: a, R: a }; }, // eller ağızda
  laugh: (u, e) => { const a = [-0.15 * e, -0.1 * e, 1.25 * e, 0.8 * e]; return { L: a, R: a }; }, // eller karında
  sad: (u, e) => { const a = [0.1 * e, -0.08 * e, 0]; return { L: a, R: a }; },                    // kollar sarkar
  shiver: (u, e) => { const a = [-0.35 * e, -0.2 * e, 1.6 * e, 1.1 * e]; return { L: a, R: a }; }, // kollar göğüste kavuşur
};
// Pozdan gelen düz kol (createCharacter'ın dirseksiz kolu) dirsekli kola çevrilir: öne kalkışın yarısı omuzdan, yarısı dirsekten.
const ELBOW = 0.5;

// Dört ayaklı modelde aynı eylemler: baş, boyun, ön pati, zıplama ve kuyruk. Döner (hepsi isteğe bağlı):
// { pitch, roll, yaw: baş (radyan) · neck: boyun öne-aşağı · wag: kuyruk sallama genliği · wagHz · droop: kuyruk aşağı(+)/yukarı(−)
//   paw: sağ ön pati kalkışı (0–1) · hop: zıplama yüksekliği · crouch: ön tarafın alçalması (0–1) }
const QUAD_ACT = {
  wave: (u, e) => ({ paw: e, pawWag: Math.sin(u * Math.PI * 7), wag: 0.5 * e, roll: 0.12 * e }),
  point: (u, e) => ({ paw: 0.8 * e, neck: -0.12 * e, pitch: -0.1 * e, droop: -0.5 * e }),         // av köpeği duruşu: pati kalkık, kuyruk dik
  clap: (u, e) => ({ hop: 0.16 * Math.abs(Math.cos(u * Math.PI * 3)) * e, wag: 0.9 * e, wagHz: 5 }), // şaklamalarda yere basar
  cheer: (u, e) => ({ wag: 1.0 * e, wagHz: 5, pitch: -0.25 * e, droop: -0.4 * e }),
  shrug: (u) => { const s = bump(u); return { roll: 0.3 * s, pitch: -0.1 * s, hop: 0.05 * s, droop: 0.2 * s }; },
  facepalm: (u, e) => ({ neck: 0.5 * e, pitch: 0.45 * e, yaw: 0.22 * Math.sin(u * Math.PI * 4) * e, droop: 0.6 * e, crouch: 0.5 * e }),
  think: (u, e) => ({ roll: 0.32 * e, pitch: -0.22 * e, wag: 0.25 * e, wagHz: 0.9 }),
  hug: (u, e) => ({ neck: 0.25 * e, roll: 0.3 * e, wag: 0.8 * e, wagHz: 4 }),
  eat: (u, e, p) => ({ neck: (p.act.held ? 0.15 : 0.75) * e, pitch: (p.act.held ? 0.1 : 0.5) * e + 0.12 * Math.sin((p.time ?? 0) * 20) * e, crouch: (p.act.held ? 0 : 0.7) * e, wag: 0.2 * e }),
  give: (u) => ({ neck: 0.3 * bump(u), pitch: -0.25 * bump(u) }),
  throw: (u) => ({ neck: 0.35 * bump(u * 1.6) - 0.35 * bump((u - 0.375) / 0.4), pitch: 0.3 * bump(u * 1.6) - 0.55 * bump((u - 0.375) / 0.4) }), // baş savurur
  catch: (u) => ({ pitch: -0.4 * bump(u), hop: 0.12 * bump(u) }),
  laugh: (u, e) => ({ wag: 0.8 * e, wagHz: 5, roll: 0.1 * Math.sin(u * Math.PI * 7) * e }),
  sad: (u, e) => ({ neck: 0.35 * e, pitch: 0.2 * e, droop: 0.8 * e, crouch: 0.35 * e }),
  bow: (u) => ({ crouch: bump(u), neck: 0.3 * bump(u), droop: -0.5 * bump(u) }),               // oyun selamı: ön taraf yerde, kuyruk havada
  sleep: (u, e) => ({ neck: 0.55 * e, pitch: 0.3 * e, droop: 0.7 * e, crouch: 0.8 * e }),
  shiver: (u, e) => ({ droop: 0.8 * e, neck: 0.2 * e, crouch: 0.25 * e }),
  nod: () => ({}), shake: () => ({}),
  dance: (u, e, p) => ({ wag: 0.9 * e, wagHz: 3, roll: 0.15 * Math.sin((p.time ?? 0) * 5.9) * e }),
  surprise: (u, e) => ({ pitch: -0.3 * e, droop: -0.7 * e }),
  jump: (u, e) => ({ droop: -0.4 * e }), hop: (u, e) => ({ droop: -0.4 * e }),
  bark: (u, e) => ({ wag: 0.4 * e, wagHz: 4 }), growl: (u, e) => ({ neck: 0.25 * e, droop: 0.3 * e, crouch: 0.3 * e }),
};

/**
 * Klipleri kare numarasından örnekler ve ağırlıklarıyla harmanlar: sample([[klip, zaman, ağırlık], …]).
 * AnimationMixer yerine kullanılır, çünkü mikser değeri değişmeyen kanalı yazmaz ve ağırlığı 1'in altında kalan kanalı
 * tamponunda kalmış eski değerin üstünden duruş pozuyla karıştırır: sonuç, son hanelerde daha önce hangi karelerin
 * çizildiğine bağlı kalır (aynı kare tek pikselde 1 LSB oynar). Burada her kanal her karede sıfırdan hesaplanır ve yazılır:
 * önce sırayla kliplerin ağırlıklı ortalaması, ağırlık toplamı 1'den azsa kalanı modelin duruş pozu.
 */
function clipSampler(M) {
  const props = new Map(), clips = {};
  for (const [name, clip] of Object.entries(M.clips)) {
    clips[name] = [];
    for (const tr of clip.tracks) {
      let P = props.get(tr.name);
      if (P === undefined) {
        const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(tr.name), target = THREE.PropertyBinding.findNode(M.scene, nodeName)?.[propertyName];
        P = target ? { target, quat: !!target.isQuaternion, list: Array.isArray(target), rest: Array.isArray(target) ? [...target] : target.toArray(), acc: [], w: 0 } : null;
        props.set(tr.name, P);
      }
      if (P) clips[name].push({ P, ip: tr.createInterpolant(new Float64Array(tr.getValueSize())) });
    }
  }
  const all = [...props.values()].filter(Boolean);
  const mix = (P, v, t) => { if (P.quat) THREE.Quaternion.slerpFlat(P.acc, 0, P.acc, 0, v, 0, t); else for (let i = 0; i < P.rest.length; i++) P.acc[i] += (v[i] - P.acc[i]) * t; };
  const sample = (list) => {
    for (const P of all) P.w = 0;
    for (const [name, time, weight = 1] of list) {
      if (!(weight > 0)) continue;
      const d = M.clips[name].duration, t = ((time % d) + d) % d;
      for (const { P, ip } of clips[name]) {
        const v = ip.evaluate(t);
        if (P.w === 0) { for (let i = 0; i < P.rest.length; i++) P.acc[i] = v[i]; P.w = weight; } else { P.w += weight; mix(P, v, weight / P.w); }
      }
    }
    for (const P of all) {
      if (P.w === 0) for (let i = 0; i < P.rest.length; i++) P.acc[i] = P.rest[i];
      else if (P.w < 1) mix(P, P.rest, 1 - P.w);
      if (P.list) for (let i = 0; i < P.rest.length; i++) P.target[i] = P.acc[i]; else P.target.fromArray(P.acc);
    }
  };
  sample.writes = (target) => all.some((P) => P.target === target);
  return sample;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export async function createModelActor({ model = 'robot', url, clips, moods, height, scale = 1, quad } = {}) {
  const preset = MODEL_PRESETS[model];
  if (!preset && !url) throw new Error(`Unknown model "${model}" (known: ${Object.keys(MODEL_PRESETS).join(', ')}; or give "url" and "clips")`);
  const M = await loadModel(url ?? preset.url, { height: (height ?? preset?.height ?? 1.6) * scale });
  const map = { ...preset?.clips, ...clips }, moodMap = { ...preset?.moods, ...moods }, isQuad = quad ?? preset?.quad ?? false;
  for (const [k, v] of Object.entries(map)) if (!M.clips[v]) throw new Error(`Model "${model}": clip "${v}" for "${k}" not found (known: ${M.names.join(', ')})`);
  const root = new THREE.Group();
  root.add(M.root);
  const morphs = [];
  M.scene.traverse((o) => { if (o.morphTargetDictionary) morphs.push(o); });
  const dur = (name) => M.clips[name].duration;

  // ── Kemikler: adlarından bulunur (yoksa o hareket atlanır). Yönler kemiğin kendi eksenlerine değil, oyuncunun
  // kök uzayına göre verilir (x: sol, y: yukarı, z: ileri): modelden modele değişen kemik eksenleri işi bozmaz.
  const bones = [];
  M.scene.traverse((o) => { if (o.isBone) bones.push(o); });
  const find = (re, not) => bones.find((b) => re.test(b.name) && !(not && not.test(b.name))) ?? null;
  const childBone = (b) => b?.children.find((c) => c.isBone) ?? null;
  // Bakış için baş (yoksa boyun) kemiği. Kemik yoksa bakışın baş payı bütün gövdeyi döndürür.
  const headBone = find(/head/i, /end|top/i) ?? find(/neck/i);
  const neck = headBone && /neck/i.test(headBone.parent?.name ?? '') && headBone.parent.isBone ? headBone.parent : null;
  const spine = find(/spine|abdomen|chest|torso/i, /end/i);
  const tail = bones.filter((b) => /tail/i.test(b.name) && !/end/i.test(b.name));
  // Kök uzayında dönüş: kemikten köke kadar olan zincirin dönüşü (ölçek karışmaz).
  const _p = new THREE.Quaternion(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), _a = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
  const parentQ = (bone, out) => { out.identity(); for (let o = bone.parent; o && o !== root; o = o.parent) out.premultiply(o.quaternion); return out; };
  /** Kemiği, kök uzayındaki q dönüşü kadar çevirir (o anki duruşunun üstüne): b' = P⁻¹ · q · P · b. */
  const turn = (bone, q) => { parentQ(bone, _p); bone.quaternion.premultiply(_t.copy(_p).invert().multiply(q).multiply(_p)); };
  const turnAxis = (bone, axis, angle) => { if (bone && angle) turn(bone, _a.setFromAxisAngle(axis, angle)); };
  // Kollar (dört ayaklıda ön bacaklar): üst kol, dirsekten sonraki kemik ve el. Sol/sağ, kemiğin kök uzayındaki yerinden anlaşılır.
  root.updateMatrixWorld(true);
  const sideX = (b) => b.getWorldPosition(_v).x;
  const uppers = bones.filter((b) => /upper_?arm|(left|right)_?arm$|^arm/i.test(b.name) && !/fore|lower|end/i.test(b.name)).sort((a, b) => sideX(b) - sideX(a));
  const arm = (b) => { const fore = childBone(b), hand = childBone(fore); return b && fore ? { upper: b, fore, hand: hand ?? fore, refU: parentQ(b, new THREE.Quaternion()).multiply(b.quaternion), refF: fore.quaternion.clone() } : null; };
  const arms = uppers.length >= 2 && sideX(uppers[0]) > sideX(uppers.at(-1)) ? { L: arm(uppers[0]), R: arm(uppers.at(-1)) } : { L: null, R: null };
  const hasArms = !isQuad && !!(arms.L && arms.R);

  // Klipler burada örneklenir (bkz. clipSampler): her kare, klibin dokunduğu bütün kanallar baştan yazılır. Elle döndürülen
  // kemiklerden hiçbir klibin yazmadığı olanlar da her karenin başında duruş pozuna döner: kareler arasında birikim olmaz.
  const sample = clipSampler(M);
  const driven = [...new Set([headBone, neck, spine, ...tail, arms.L?.upper, arms.L?.fore, arms.R?.upper, arms.R?.fore].filter(Boolean))].filter((b) => !sample.writes(b.quaternion));
  const bind = driven.map((b) => b.quaternion.clone());

  const bubble = emoteBubble(root);
  const qTurn = new THREE.Quaternion(), qParent = new THREE.Quaternion();
  const gripAt = { x: 0, y: 0, z: 0 };
  return {
    root, height: M.size.y, radius: M.size.x / 2, model: M, quad: isQuad,
    /**
     * Eşyanın tutulacağı nokta (dünya uzayında): iki ayaklıda iki elin ortası ('hands'), dört ayaklıda ağzın önü ('mouth')
     * ya da sırt ('back'). Kemik yoksa null (eşya yaklaşık yerinde durur). apply'dan sonra çağrılır.
     */
    anchor(mode = 'hands') {
      root.updateMatrixWorld(true);
      if (mode === 'hands') {
        if (!hasArms) return null;
        arms.L.hand.getWorldPosition(_v); arms.R.hand.getWorldPosition(_w);
        return { x: (_v.x + _w.x) / 2, y: (_v.y + _w.y) / 2, z: (_v.z + _w.z) / 2, rotY: root.rotation.y, size: Infinity };
      }
      if (mode === 'back') {
        if (!spine) return null;
        spine.getWorldPosition(_v);
        return { x: _v.x, y: _v.y + M.size.y * 0.16, z: _v.z, rotY: root.rotation.y, size: M.size.x * 1.6 };
      }
      if (!headBone) return null;
      headBone.getWorldPosition(_v);
      const yaw = root.rotation.y + gripAt.yaw, f = M.size.z * 0.2;
      return { x: _v.x + Math.sin(yaw) * f, y: _v.y - M.size.y * 0.06 + gripAt.y, z: _v.z + Math.cos(yaw) * f, rotY: yaw, size: M.size.y * 0.3 };
    },
    apply(p) {
      for (let i = 0; i < driven.length; i++) driven[i].quaternion.copy(bind[i]);
      root.visible = p.visible ?? true;
      const type = p.act?.type, act = p.act && map[type] ? p.act : null, u = p.act?.u ?? 0;
      // Klibi olan eylemlerde yükseklik klipten gelir; olmayanlarda (spin, bow…) duruşun kendi hareketi kullanılır.
      // Klipsiz eylem (free): gövdeyi poz, kolları ve kuyruğu aşağıdaki kemik katmanı oynatır.
      const free = p.act && !act ? p.act.env : 0, lean = p.lean ?? 0, tilt = p.tilt ?? 0, mouth = p.face?.mouth ?? 0, talk = p.talk ?? 0;
      const Q = isQuad && free ? QUAD_ACT[type]?.(u, p.act.env, p) ?? {} : {};
      // Kolu ve kuyruğu olmayan modelde kol eylemleri gövdeyle sezdirilir. g: kolların ne kadar kalktığı (0–1) → öne uzanma ve esneme.
      const g = hasArms || isQuad ? 0 : free * clamp(Math.max(-(p.swingL ?? 0), -(p.swingR ?? 0), (p.armL ?? 0.12) - 0.12, (p.armR ?? 0.12) - 0.12, 0) / 1.5);
      // Devrilme: yana ya da sırtüstü tam yatar ve yere gömülmesin diye yarı eni (ya da derinliği) kadar kalkar.
      const back = Math.max(0, -lean - 0.3) * 1.25, lift = act ? 0 : Math.abs(Math.sin(tilt)) * M.size.x * 0.36 + Math.sin(Math.min(1.5, back)) * M.size.z * 0.42;
      // Öne eğilme: omurgası olan iki ayaklıda belden (ayaklar yerde kalır), yoksa bütün gövdeyle. Dört ayaklıda ön taraf alçalır.
      const bend = hasArms && spine && free ? Math.max(0, lean) : 0, crouch = Q.crouch ?? 0;
      root.position.set(p.x ?? 0, act ? 0 : (p.y ?? 0) + lift + (Q.hop ?? 0), p.z ?? 0);
      const look = p.headYaw ?? 0;
      root.rotation.set(act ? 0 : (lean - bend) * 0.6 - back + 0.12 * g + crouch * 0.2, (p.rotY ?? 0) + (headBone ? 0 : look), act ? 0 : tilt);
      // Esneme ve (oturma klibi yoksa) çömelme: yalnız klipsiz eylemde ve oturmada; klipli oyun aynen kalır. Konuşurken gövde hafifçe esner.
      const sq = 1 + ((p.squash ?? 1) - 1) * free + 0.05 * g * Math.sin(u * Math.PI * 6) - (map.sit ? 0 : 0.14 * Math.min(1, p.sit ?? 0)) + (act ? 0 : 0.012 * mouth);
      root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0, gait = p.walk?.run && map.run ? map.run : map.walk, list = [];
      const k = act ? Math.min(1, p.act.env * 1.4) : 0, sit = Math.min(1, p.sit ?? 0);
      const base = (1 - k) * (1 - sit);
      if (map.idle) list.push([map.idle, p.time ?? 0, base * (gait ? 1 - w : 1)]);
      if (gait && w > 0) list.push([gait, (ph / (Math.PI * 2)) * dur(gait), base * w]);            // adımlar kat edilen yola bağlı: ayak kaymaz
      if (sit > 0 && map.sit) list.push([map.sit, Math.min(dur(map.sit) - 0.02, sit * dur(map.sit)), (1 - k) * sit]);
      if (act) {
        const c = map[type], d = dur(c);
        // fall: klip düşüşte bir kez oynar, yerde son karesinde bekler, kalkarken geriye sarılır (zamanın kapalı fonksiyonu).
        const at = type === 'fall' ? (d - 0.02) * smooth(0, 0.3, u) * (1 - smooth(0.74, 0.98, u)) : ONCE.has(type) ? Math.min(d - 0.02, u * d) : (p.time - p.act.t0);
        list.push([c, at, k]);
      }
      sample(list);

      // ── Kemik katmanı (klibin üstüne) ──
      const quiet = act ? 1 - k : 1; // klipli eylem sürerken baş ve gövde eklemeleri klibe bırakılır
      if (bend) turnAxis(spine, X, bend * 1.2);
      if (hasArms) {
        const G = act ? null : ARM_ACT[type]?.(u, p.act.env, p);
        // Konuşurken eller hafifçe eşlik eder (yürürken ve eşya tutarken değil).
        const beat = talk * (1 - w) * (p.act ? 1 - p.act.env : 1), by = 0.5 + 0.5 * Math.sin((p.time ?? 0) * 3.1);
        for (const s of ['L', 'R']) {
          const A = arms[s], sign = s === 'L' ? 1 : -1, lock = Math.max(p.armLock ?? 0, p[`armLock${s}`] ?? 0);
          let [swing, out, elbow, twist = 0] = G?.[s] ?? [(G ? 0 : p[`swing${s}`] ?? 0), G ? 0 : (p[`arm${s}`] ?? 0.12) - 0.12, 0];
          const posed = lock || !G?.[s];
          if (lock) { swing = p[`swing${s}`] ?? 0; out = (p[`arm${s}`] ?? 0.12) - 0.12; elbow = 0; twist = 0.3 * lock; }
          if (posed && swing < 0) { elbow += -swing * ELBOW; swing *= 1 - ELBOW; }
          if (lock && type === 'eat') { elbow += 0.9 * p.act.env; out -= 0.2 * p.act.env; }
          else if (!lock && beat) { const b = beat * (s === 'R' ? by : 1 - by); swing += -0.28 * b; elbow += (0.75 + 0.25 * mouth) * b; }
          const kk = act ? lock : Math.max(lock, clamp(Math.max(Math.abs(swing), Math.abs(out), Math.abs(elbow)) / 0.3));
          if (kk < 1e-4) continue;
          // Üst kol: duruş pozundaki yönü, kök uzayında (önce yana, sonra öne) döndürülür; ağırlığı kadar klibin yerine geçer.
          _q.setFromAxisAngle(X, swing).multiply(_a.setFromAxisAngle(Z, sign * out));
          if (type === 'point' && !act) _q.premultiply(_a.setFromAxisAngle(Y, look * p.act.env)); // işaret eden kol bakılan yere uzanır
          parentQ(A.upper, _p);
          A.upper.quaternion.slerp(_t.copy(_p).invert().multiply(_q).multiply(A.refU), kk);
          A.fore.quaternion.slerp(A.refF, kk);
          if (elbow) { _w.copy(X).applyAxisAngle(Y, -sign * twist).applyQuaternion(_q); turn(A.fore, _a.setFromAxisAngle(_w, -elbow)); } // dirsek: kolla birlikte dönen yan eksen; twist ön kolu gövdeye doğru çevirir
        }
      }
      // Dört ayaklı: boyun, ön pati, kuyruk. Kuyruk ruh haline de uyar (mutlu: sallar, üzgün: sarkar).
      let hPitch = (p.headPitch ?? 0) * 0.8, hRoll = (p.headTilt ?? 0) * free, hYaw = look;
      if (isQuad) {
        const mood = p.face?.mood, tm = p.time ?? 0;
        const wag = (Q.wag ?? 0) + (mood === 'happy' ? 0.45 : 0) * (1 - free) + 0.3 * talk, hz = Q.wagHz ?? 3.2;
        const droop = (Q.droop ?? 0) + (mood === 'sad' ? 0.5 : mood === 'angry' ? -0.35 : 0) * (1 - free);
        tail.forEach((b, i) => { turnAxis(b, Y, wag * 0.42 * Math.sin(tm * hz * Math.PI * 2 - i * 0.7)); turnAxis(b, X, droop * (i ? 0.25 : 0.5)); });
        turnAxis(neck ?? spine, X, (Q.neck ?? 0) + crouch * 0.1);
        if (Q.paw && arms.R) { // sağ ön pati: omuzdan öne kalkar, bilekten bükülür
          turnAxis(arms.R.upper, X, -0.95 * Q.paw);
          turnAxis(arms.R.fore, X, (0.9 + 0.3 * (Q.pawWag ?? 0)) * Q.paw);
        }
        if (crouch) for (const s of ['L', 'R']) if (arms[s]) { turnAxis(arms[s].upper, X, -0.5 * crouch); turnAxis(arms[s].fore, X, 0.45 * crouch); } // ön bacaklar öne uzanır
        hPitch += Q.pitch ?? 0; hRoll += Q.roll ?? 0; hYaw += Q.yaw ?? 0;
        hRoll *= 1.6; // küçük baş: eğilme belirgin olsun
      }
      // Konuşma: modelde ağız yoksa baş sesle birlikte sallanır (hece hece), hafifçe yana da oynar.
      hPitch += quiet * (0.2 * mouth - 0.06 * talk); hRoll += quiet * talk * 0.07 * Math.sin((p.time ?? 0) * 4.3);
      gripAt.yaw = hYaw; gripAt.y = -Math.sin(hPitch) * M.size.z * 0.2;
      if (headBone && (hYaw || hPitch || hRoll)) {
        // Baş kemiğini dünya ekseninde döndür: kemiğin kendi eksenleri modele göre değişir.
        root.updateMatrixWorld(true);
        headBone.parent.getWorldQuaternion(qParent);
        const yawQ = new THREE.Quaternion().setFromAxisAngle(Y, hYaw);
        const sideAxis = X.clone().applyAxisAngle(Y, (p.rotY ?? 0) + hYaw);
        qTurn.setFromAxisAngle(sideAxis, hPitch).multiply(yawQ);
        if (hRoll) qTurn.premultiply(new THREE.Quaternion().setFromAxisAngle(Z.clone().applyAxisAngle(Y, (p.rotY ?? 0) + hYaw), hRoll));
        headBone.quaternion.premultiply(qParent.clone().invert().multiply(qTurn).multiply(qParent)); // Pw⁻¹ · Q · Pw
      }
      // Yüz: ruh hali, modelde varsa şekil anahtarlarıyla.
      const mood = moodMap[p.face?.mood];
      for (const o of morphs) for (const [name, i] of Object.entries(o.morphTargetDictionary)) o.morphTargetInfluences[i] = name === mood ? 1 : 0;
      bubble(p.emote, M.size.x * 0.3, M.size.y / (root.scale.y || 1), 0);
    },
  };
}
