// İskeletli glTF oyuncu: senaryodaki eylemler modelin kendi animasyon kliplerine eşlenir.
// createModelActor({ model, clips, height }) → createCharacter ile aynı arayüz: { root, height, apply(pose) }.
import * as THREE from 'three';
import { loadModel, clamp } from 'vithree';
import { emoteBubble } from './character.js';

// Hazır modellerin klip eşlemeleri. Kendi modeliniz için cast'te `clips` verin.
export const MODEL_PRESETS = {
  robot: {
    url: '/models/RobotExpressive.glb', height: 2.1,
    clips: { idle: 'Idle', walk: 'Walking', run: 'Running', wave: 'Wave', jump: 'Jump', hop: 'Jump', surprise: 'Jump', cheer: 'ThumbsUp', dance: 'Dance', nod: 'Yes', shake: 'No', point: 'Punch', sit: 'Sitting', sad: 'No' },
    moods: { angry: 'Angry', wow: 'Surprised', sad: 'Sad' },
  },
  fox: { url: '/models/Fox.glb', height: 1.0, clips: { idle: 'Survey', walk: 'Walk', run: 'Run' }, moods: {} },
};
const ONCE = new Set(['jump', 'hop', 'surprise', 'sit']); // döngüye girmeyen, eylem boyunca bir kez oynayan klipler
// Klibi olmayan eylemler bütün gövdeyle oynanır (aşağıdaki apply): zıplama, dönme, eğilme, devrilme, titreme pozun kendisinden gelir;
// yalnız kol oynatan eylemlerde (clap, think, shrug, facepalm, point, hug, eat, give, throw, catch, wave) kol yoktur: gövde hafifçe
// öne uzanır, baş eğilir ve gövde esner ki eylem "hiçbir şey olmadı" gibi görünmesin. Balonlu eylemler (emote, surprise, sleep) balonunu gösterir.

export async function createModelActor({ model = 'robot', url, clips, moods, height, scale = 1 } = {}) {
  const preset = MODEL_PRESETS[model];
  if (!preset && !url) throw new Error(`Unknown model "${model}" (known: ${Object.keys(MODEL_PRESETS).join(', ')}; or give "url" and "clips")`);
  const M = await loadModel(url ?? preset.url, { height: (height ?? preset?.height ?? 1.6) * scale });
  const map = { ...preset?.clips, ...clips }, moodMap = { ...preset?.moods, ...moods };
  for (const [k, v] of Object.entries(map)) if (!M.clips[v]) throw new Error(`Model "${model}": clip "${v}" for "${k}" not found (known: ${M.names.join(', ')})`);
  const root = new THREE.Group();
  root.add(M.root);
  const morphs = [];
  M.scene.traverse((o) => { if (o.morphTargetDictionary) morphs.push(o); });
  const dur = (name) => M.clips[name].duration;
  // Bakış için baş (yoksa boyun) kemiği. Kemik yoksa bakışın baş payı bütün gövdeyi döndürür.
  let headBone = null;
  M.scene.traverse((o) => { if (o.isBone && !headBone && /head/i.test(o.name) && !/end|top/i.test(o.name)) headBone = o; });
  if (!headBone) M.scene.traverse((o) => { if (o.isBone && !headBone && /neck/i.test(o.name)) headBone = o; });
  const bubble = emoteBubble(root), FWD = new THREE.Vector3(0, 0, 1);
  const rest = headBone?.quaternion.clone(), qTurn = new THREE.Quaternion(), qParent = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
  return {
    root, height: M.size.y, model: M,
    apply(p) {
      root.visible = p.visible ?? true;
      const act = p.act && map[p.act.type] ? p.act : null;
      // Klibi olan eylemlerde yükseklik klipten gelir; olmayanlarda (spin, bow…) duruşun kendi hareketi kullanılır.
      // Klipsiz eylem (free): kollar yerine gövde konuşur. g: kolların ne kadar kalktığı (0–1) → öne uzanma ve esneme.
      const free = p.act && !act ? p.act.env : 0, lean = p.lean ?? 0, tilt = p.tilt ?? 0;
      const g = free * clamp(Math.max(-(p.swingL ?? 0), -(p.swingR ?? 0), (p.armL ?? 0.12) - 0.12, (p.armR ?? 0.12) - 0.12, 0) / 1.5);
      // Devrilme: yana ya da sırtüstü tam yatar ve yere gömülmesin diye yarı eni (ya da derinliği) kadar kalkar.
      const back = Math.max(0, -lean - 0.3) * 1.25, lift = act ? 0 : Math.abs(Math.sin(tilt)) * M.size.x * 0.36 + Math.sin(Math.min(1.5, back)) * M.size.z * 0.42;
      root.position.set(p.x ?? 0, act ? 0 : (p.y ?? 0) + lift, p.z ?? 0);
      const look = p.headYaw ?? 0;
      root.rotation.set(act ? 0 : lean * 0.6 - back + 0.12 * g, (p.rotY ?? 0) + (headBone ? 0 : look), act ? 0 : tilt);
      // Esneme ve (oturma klibi yoksa) çömelme: yalnız klipsiz eylemde ve oturmada; klipli oyun aynen kalır.
      const sq = 1 + ((p.squash ?? 1) - 1) * free + 0.05 * g * Math.sin((p.act?.u ?? 0) * Math.PI * 6) - (map.sit ? 0 : 0.14 * Math.min(1, p.sit ?? 0));
      root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      if (headBone) headBone.quaternion.copy(rest); // klip bu kemiği yazmasa da dönüş birikmesin: her kare aynı yerden başla
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0, gait = p.walk?.run && map.run ? map.run : map.walk, list = [];
      const k = act ? Math.min(1, p.act.env * 1.4) : 0, sit = Math.min(1, p.sit ?? 0);
      const base = (1 - k) * (1 - sit);
      if (map.idle) list.push([map.idle, p.time ?? 0, base * (gait ? 1 - w : 1)]);
      if (gait && w > 0) list.push([gait, (ph / (Math.PI * 2)) * dur(gait), base * w]);            // adımlar kat edilen yola bağlı: ayak kaymaz
      if (sit > 0 && map.sit) list.push([map.sit, Math.min(dur(map.sit) - 0.02, sit * dur(map.sit)), (1 - k) * sit]);
      if (act) { const c = map[act.type], d = dur(c); list.push([c, ONCE.has(act.type) ? Math.min(d - 0.02, act.u * d) : (p.time - act.t0), k]); }
      M.blend(list);
      const roll = (p.headTilt ?? 0) * free; // baş yana eğilmesi yalnız klipsiz eylemde (think, sleep, shrug…)
      if (headBone && (look || p.headPitch || roll)) {
        // Baş kemiğini dünya ekseninde döndür: kemiğin kendi eksenleri modele göre değişir.
        root.updateMatrixWorld(true);
        headBone.parent.getWorldQuaternion(qParent);
        const yawQ = new THREE.Quaternion().setFromAxisAngle(UP, look);
        const sideAxis = RIGHT.clone().applyAxisAngle(UP, (p.rotY ?? 0) + look);
        qTurn.setFromAxisAngle(sideAxis, (p.headPitch ?? 0) * 0.8).multiply(yawQ);
        if (roll) qTurn.premultiply(new THREE.Quaternion().setFromAxisAngle(FWD.clone().applyAxisAngle(UP, (p.rotY ?? 0) + look), roll));
        headBone.quaternion.premultiply(qParent.clone().invert().multiply(qTurn).multiply(qParent)); // Pw⁻¹ · Q · Pw
      }
      // Yüz: ruh hali ve konuşma, modelde varsa şekil anahtarlarıyla.
      const mood = moodMap[p.face?.mood];
      for (const o of morphs) for (const [name, i] of Object.entries(o.morphTargetDictionary)) o.morphTargetInfluences[i] = name === mood ? 1 : 0;
      bubble(p.emote, M.size.x * 0.3, M.size.y / (root.scale.y || 1), 0);
    },
  };
}
