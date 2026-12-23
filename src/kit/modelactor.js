// İskeletli glTF oyuncu: senaryodaki eylemler modelin kendi animasyon kliplerine eşlenir.
// createModelActor({ model, clips, height }) → createCharacter ile aynı arayüz: { root, height, apply(pose) }.
import * as THREE from 'three';
import { loadModel } from 'vithree';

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
  return {
    root, height: M.size.y, model: M,
    apply(p) {
      root.visible = p.visible ?? true;
      const act = p.act && map[p.act.type] ? p.act : null;
      // Klibi olan eylemlerde yükseklik klipten gelir; olmayanlarda (spin, bow…) duruşun kendi hareketi kullanılır.
      root.position.set(p.x ?? 0, act ? 0 : (p.y ?? 0), p.z ?? 0);
      root.rotation.set(act ? 0 : (p.lean ?? 0) * 0.6, p.rotY ?? 0, act ? 0 : p.tilt ?? 0);
      const w = p.walk?.amount ?? 0, ph = p.walk?.phase ?? 0, gait = p.walk?.run && map.run ? map.run : map.walk, list = [];
      const k = act ? Math.min(1, p.act.env * 1.4) : 0, sit = Math.min(1, p.sit ?? 0);
      const base = (1 - k) * (1 - sit);
      if (map.idle) list.push([map.idle, p.time ?? 0, base * (gait ? 1 - w : 1)]);
      if (gait && w > 0) list.push([gait, (ph / (Math.PI * 2)) * dur(gait), base * w]);            // adımlar kat edilen yola bağlı: ayak kaymaz
      if (sit > 0 && map.sit) list.push([map.sit, Math.min(dur(map.sit) - 0.02, sit * dur(map.sit)), (1 - k) * sit]);
      if (act) { const c = map[act.type], d = dur(c); list.push([c, ONCE.has(act.type) ? Math.min(d - 0.02, act.u * d) : (p.time - act.t0), k]); }
      M.blend(list);
      // Yüz: ruh hali ve konuşma, modelde varsa şekil anahtarlarıyla.
      const mood = moodMap[p.face?.mood];
      for (const o of morphs) for (const [name, i] of Object.entries(o.morphTargetDictionary)) o.morphTargetInfluences[i] = name === mood ? 1 : 0;
    },
  };
}
